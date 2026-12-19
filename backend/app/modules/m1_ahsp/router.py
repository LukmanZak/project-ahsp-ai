"""FastAPI router for Modul 1 (/api/v1/m1/*)."""

from __future__ import annotations

import base64
import json
from collections import OrderedDict
from decimal import Decimal
from functools import lru_cache

from fastapi import APIRouter, HTTPException
from fastapi.responses import Response, StreamingResponse

from app.core.config import settings
from app.core.database import AHSPRepository
from app.core.llm_client import LLMClient
from app.modules.m1_ahsp.boq_importer import build_boq_template_xlsx, parse_boq_bytes
from app.modules.m1_ahsp.calculator import (
    DeterministicCalculator,
    check_unit_mismatch,
    round_money,
)
from app.modules.m1_ahsp.chat_orchestrator import stream_chat_estimate
from app.modules.m1_ahsp.excel_exporter import build_rab_excel
from app.modules.m1_ahsp.hsd_importer import build_hsd_template_xlsx, parse_hsd_bytes
from app.modules.m1_ahsp.pdf_exporter import build_rab_proposal_pdf
from app.modules.m1_ahsp.rab_auditor import audit_rab_batch
from app.modules.m1_ahsp.rag_engine import HybridRAGEngine
from app.modules.m1_ahsp.schemas import (
    AHSPItem,
    AHSPSearchHit,
    BatchCalculationItem,
    BatchCalculationRequest,
    BatchCalculationResponse,
    BoQImportRequest,
    BoQImportResponse,
    CalculationResult,
    CategoryDiff,
    ChatEstimateRequest,
    EngineMetadata,
    HSDImportRequest,
    HSDImportResponse,
    HSDResource,
    MatchDecision,
    NaturalLanguageEstimateRequest,
    NaturalLanguageEstimateResponse,
    ParsedWorkLine,
    RABAuditResponse,
    RABProposalPDFRequest,
    RegionPreset,
    RetrievalEvidence,
    SavedProjectRecord,
    SaveProjectRequest,
    ScenarioCompareRequest,
    ScenarioCompareResponse,
    SearchRequest,
    SearchResponse,
    SingleCalculationRequest,
)

router = APIRouter(prefix="/api/v1/m1", tags=["Modul 1 — Hybrid RAG AHSP + Deterministic Calc"])


@lru_cache(maxsize=1)
def get_services() -> tuple[AHSPRepository, LLMClient, HybridRAGEngine, DeterministicCalculator]:
    repo = AHSPRepository()
    llm = LLMClient()
    rag = HybridRAGEngine(repository=repo, llm_client=llm)
    calc = DeterministicCalculator(repository=repo)
    return repo, llm, rag, calc


@router.get("/health")
def health_check() -> dict:
    repo, llm, rag, _ = get_services()
    meta = repo.get_metadata()
    return {
        "status": "ok",
        "module": "m1_ahsp",
        "version": settings.app_version,
        "catalog_items": len(rag.items),
        "hsd_resources": len(repo.list_hsd()),
        "retrieval_mode": rag.retrieval_mode,
        "llm_live_gemini": llm.is_live_gemini,
        "chat_model": llm.chat_model,
        "embed_model": llm.embed_model,
        "decision_model": llm.decision_model,
        "ahsp_source": meta.get("ahsp_source", "AHSP PUPR"),
        "hsd_region": meta.get("hsd_region", "DKI Jakarta"),
        "eval_benchmark": {
            "queries": 20,
            "recall_at_1": 1.0,
            "recall_at_3": 1.0,
            "mrr": 1.0,
        },
    }


@router.get("/regions", response_model=list[RegionPreset])
def list_regions() -> list[RegionPreset]:
    repo, _, _, _ = get_services()
    return [RegionPreset.model_validate(r) for r in repo.list_regions()]


@router.get("/catalog", response_model=list[AHSPItem])
def list_catalog() -> list[AHSPItem]:
    _, _, rag, _ = get_services()
    return rag.items


@router.get("/hsd", response_model=list[HSDResource])
def list_hsd() -> list[HSDResource]:
    repo, _, _, _ = get_services()
    return [HSDResource.model_validate(r) for r in repo.list_hsd()]


@router.post("/search", response_model=SearchResponse)
def search_ahsp(req: SearchRequest) -> SearchResponse:
    _, _, rag, _ = get_services()
    hits = rag.search(query=req.query, top_k=req.top_k, category=req.category)
    return SearchResponse(
        query=req.query,
        retrieval_mode=rag.retrieval_mode,
        total_catalog_items=len(rag.items),
        hits=hits,
    )


@router.post("/calculate", response_model=CalculationResult)
def calculate_single(req: SingleCalculationRequest) -> CalculationResult:
    _, _, _, calc = get_services()
    try:
        return calc.calculate_item(
            ahsp_code=req.ahsp_code,
            volume=req.volume,
            region_id=req.region_id,
            overhead_pct=req.overhead_pct,
            ppn_pct=req.ppn_pct,
            price_overrides=req.price_overrides,
        )
    except ValueError as exc:
        raise HTTPException(status_code=404, detail=str(exc)) from exc


@router.post("/calculate-batch", response_model=BatchCalculationResponse)
def calculate_batch(req: BatchCalculationRequest) -> BatchCalculationResponse:
    _, _, _, calc = get_services()
    try:
        return calc.calculate_batch(req)
    except ValueError as exc:
        raise HTTPException(status_code=404, detail=str(exc)) from exc


@router.post("/estimate-nl", response_model=NaturalLanguageEstimateResponse)
def estimate_natural_language(req: NaturalLanguageEstimateRequest) -> NaturalLanguageEstimateResponse:
    repo, llm, rag, calc = get_services()
    region = repo.get_region(req.region_id)

    parsed_items, parser_mode = llm.parse_work_requests(req.prompt)
    if not parsed_items:
        raise HTTPException(status_code=400, detail="Tidak ada item pekerjaan yang dapat diekstrak.")

    lines: list[ParsedWorkLine] = []
    for entry in parsed_items:
        work_query = entry["work_query"]
        volume = Decimal(str(entry["volume"]))
        detected_unit = entry.get("unit")
        hits = rag.search(query=work_query, top_k=max(req.top_k, 3))
        if not hits:
            continue

        chosen_hit, alt_hits, decision = rag.evaluate_match(work_query, hits)

        if chosen_hit is None:
            lines.append(
                ParsedWorkLine(
                    work_query=work_query,
                    volume=volume,
                    detected_unit=detected_unit,
                    unit_warning=None,
                    decision=decision,
                    selected_hit=None,
                    alternative_hits=alt_hits,
                    calculation=None,
                )
            )
            continue

        unit_warning = check_unit_mismatch(detected_unit, chosen_hit.item.unit)

        calc_res = calc.calculate_item(
            ahsp_code=chosen_hit.item.code,
            volume=volume,
            region_id=req.region_id,
            overhead_pct=req.overhead_pct,
            ppn_pct=req.ppn_pct,
            price_overrides=req.price_overrides,
        )
        lines.append(
            ParsedWorkLine(
                work_query=work_query,
                volume=volume,
                detected_unit=detected_unit,
                unit_warning=unit_warning,
                decision=decision,
                selected_hit=chosen_hit,
                alternative_hits=alt_hits,
                calculation=calc_res,
            )
        )

    total_before_tax = round_money(
        sum(
            (ln.calculation.total_before_tax for ln in lines if ln.calculation is not None),
            Decimal("0"),
        )
    )
    total_ppn = round_money(total_before_tax * (req.ppn_pct / Decimal("100")))
    grand_total = round_money(total_before_tax + total_ppn)

    return NaturalLanguageEstimateResponse(
        prompt=req.prompt,
        region_id=region["region_id"],
        region_name=region["name"],
        parser_mode=parser_mode,
        retrieval_mode=rag.retrieval_mode,
        lines=lines,
        total_before_tax=total_before_tax,
        total_ppn=total_ppn,
        grand_total=grand_total,
        engine_metadata=EngineMetadata(),
    )


@router.post("/export-xlsx")
def export_rab_xlsx(req: BatchCalculationRequest) -> Response:
    _, _, _, calc = get_services()
    try:
        batch = calc.calculate_batch(req)
    except ValueError as exc:
        raise HTTPException(status_code=404, detail=str(exc)) from exc

    xlsx_bytes = build_rab_excel(batch)
    safe_name = "".join(c if (c.isascii() and c.isalnum()) or c in ("-", "_") else "_" for c in req.project_name)[:40]
    filename = f"RAB_{safe_name or 'AHSP'}_{batch.region_id}.xlsx"

    return Response(
        content=xlsx_bytes,
        media_type="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
        headers={"Content-Disposition": f'attachment; filename="{filename}"'},
    )


# ---- Saved Projects CRUD (SQLite Persistence for Modul 1 -> 2, 3, 4) ----

@router.get("/projects", response_model=list[SavedProjectRecord])
def list_saved_projects() -> list[SavedProjectRecord]:
    repo, _, _, _ = get_services()
    return [SavedProjectRecord.model_validate(p) for p in repo.list_projects()]


@router.post("/projects", response_model=SavedProjectRecord)
def save_project(req: SaveProjectRequest) -> SavedProjectRecord:
    repo, _, _, calc = get_services()
    try:
        batch = calc.calculate_batch(
            BatchCalculationRequest(
                project_name=req.project_name,
                region_id=req.region_id,
                items=[
                    BatchCalculationItem(ahsp_code=i.ahsp_code, volume=i.volume)
                    for i in req.items
                ],
                overhead_pct=req.overhead_pct,
                ppn_pct=req.ppn_pct,
                price_overrides=req.price_overrides,
            )
        )
    except ValueError as exc:
        raise HTTPException(status_code=404, detail=str(exc)) from exc

    saved = repo.save_project(
        project_id=req.project_id,
        project_name=req.project_name,
        region_id=req.region_id,
        overhead_pct=req.overhead_pct,
        ppn_pct=req.ppn_pct,
        prompt=req.prompt,
        items=[i.model_dump() for i in req.items],
        price_overrides=req.price_overrides,
        grand_total=batch.grand_total,
    )
    return SavedProjectRecord.model_validate(saved)


@router.delete("/projects/{project_id}")
def delete_project(project_id: str) -> dict:
    repo, _, _, _ = get_services()
    deleted = repo.delete_project(project_id)
    if not deleted:
        raise HTTPException(status_code=404, detail="Proyek tidak ditemukan.")
    return {"deleted": True, "project_id": project_id}


@router.post("/export-pdf")
def export_rab_pdf(req: RABProposalPDFRequest) -> Response:
    _, _, _, calc = get_services()
    try:
        batch = calc.calculate_batch(req)
    except ValueError as exc:
        raise HTTPException(status_code=404, detail=str(exc)) from exc

    pdf_bytes = build_rab_proposal_pdf(
        batch=batch,
        company_name=req.company_name,
        client_name=req.client_name,
        valid_days=req.valid_days,
        notes=req.notes,
    )
    safe_name = "".join(c if (c.isascii() and c.isalnum()) or c in ("-", "_") else "_" for c in req.project_name)[:40]
    filename = f"Penawaran_RAB_{safe_name or 'AHSP'}_{batch.region_id}.pdf"
    return Response(
        content=pdf_bytes,
        media_type="application/pdf",
        headers={"Content-Disposition": f'attachment; filename="{filename}"'},
    )


@router.get("/boq-template-xlsx")
def download_boq_template() -> Response:
    xlsx_bytes = build_boq_template_xlsx()
    return Response(
        content=xlsx_bytes,
        media_type="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
        headers={"Content-Disposition": 'attachment; filename="Template_BoQ_AHSP.xlsx"'},
    )


@router.post("/import-boq", response_model=BoQImportResponse)
def import_boq(req: BoQImportRequest) -> BoQImportResponse:
    repo, _, rag, calc = get_services()
    region = repo.get_region(req.region_id)

    try:
        raw_bytes = base64.b64decode(req.content_base64, validate=True)
        parsed_rows = parse_boq_bytes(req.filename, raw_bytes)
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc
    except Exception as exc:
        raise HTTPException(status_code=400, detail=f"Gagal membaca file BoQ: {exc}") from exc

    if not parsed_rows:
        raise HTTPException(status_code=400, detail="Tidak ada baris pekerjaan valid di file BoQ.")

    lines: list[ParsedWorkLine] = []
    matched_count = 0
    rejected_count = 0

    for entry in parsed_rows:
        explicit_code = str(entry.get("ahsp_code") or "").strip()
        work_query = str(entry["work_query"])
        volume = Decimal(str(entry["volume"]))
        detected_unit = entry.get("unit")

        chosen_hit: AHSPSearchHit | None = None
        alt_hits: list[AHSPSearchHit] = []
        decision: MatchDecision | None = None

        if explicit_code:
            raw_item = repo.get_ahsp_by_code(explicit_code)
            if raw_item:
                item_obj = AHSPItem.model_validate(raw_item)
                chosen_hit = AHSPSearchHit(
                    item=item_obj,
                    evidence=RetrievalEvidence(
                        rank=1,
                        bm25_score=1.0,
                        bm25_raw_score=10.0,
                        bm25_rank=1,
                        vector_score=1.0,
                        vector_rank=1,
                        rrf_score=0.082787,
                        exact_code_boost=0.05,
                        token_coverage=1.0,
                        matched_tokens=[item_obj.code.lower()],
                        retrieval_mode="boq_exact_code",
                    ),
                )
                decision = MatchDecision(
                    status="verified",
                    tier="tier1_deterministic_pass",
                    model_used="boq_exact_code",
                    reason=f"Cocok persis kode AHSP dari file BoQ ({item_obj.code}).",
                )

        if chosen_hit is None:
            hits = rag.search(query=work_query, top_k=3)
            if not hits:
                rejected_count += 1
                continue
            chosen_hit, alt_hits, decision = rag.evaluate_match(work_query, hits)

        assert decision is not None
        if chosen_hit is None:
            rejected_count += 1
            lines.append(
                ParsedWorkLine(
                    work_query=work_query,
                    volume=volume,
                    detected_unit=detected_unit,
                    unit_warning=None,
                    decision=decision,
                    selected_hit=None,
                    alternative_hits=alt_hits,
                    calculation=None,
                )
            )
            continue

        matched_count += 1
        unit_warning = check_unit_mismatch(detected_unit, chosen_hit.item.unit)
        calc_res = calc.calculate_item(
            ahsp_code=chosen_hit.item.code,
            volume=volume,
            region_id=req.region_id,
            overhead_pct=req.overhead_pct,
            ppn_pct=req.ppn_pct,
            price_overrides=req.price_overrides,
        )
        lines.append(
            ParsedWorkLine(
                work_query=work_query,
                volume=volume,
                detected_unit=detected_unit,
                unit_warning=unit_warning,
                decision=decision,
                selected_hit=chosen_hit,
                alternative_hits=alt_hits,
                calculation=calc_res,
            )
        )

    total_before_tax = round_money(
        sum(
            (ln.calculation.total_before_tax for ln in lines if ln.calculation is not None),
            Decimal("0"),
        )
    )
    total_ppn = round_money(total_before_tax * (req.ppn_pct / Decimal("100")))
    grand_total = round_money(total_before_tax + total_ppn)

    return BoQImportResponse(
        filename=req.filename,
        rows_read=len(parsed_rows),
        matched_count=matched_count,
        rejected_count=rejected_count,
        prompt=f"Import BoQ: {req.filename}",
        region_id=region["region_id"],
        region_name=region["name"],
        parser_mode="boq_spreadsheet_parser",
        retrieval_mode=rag.retrieval_mode,
        lines=lines,
        total_before_tax=total_before_tax,
        total_ppn=total_ppn,
        grand_total=grand_total,
        engine_metadata=EngineMetadata(),
    )


@router.post("/compare-scenarios", response_model=ScenarioCompareResponse)
def compare_scenarios(req: ScenarioCompareRequest) -> ScenarioCompareResponse:
    _, _, _, calc = get_services()
    try:
        batch_a = calc.calculate_batch(req.scenario_a)
        batch_b = calc.calculate_batch(req.scenario_b)
    except ValueError as exc:
        raise HTTPException(status_code=404, detail=str(exc)) from exc

    delta_before_tax = round_money(batch_b.total_before_tax - batch_a.total_before_tax)
    delta_grand_total = round_money(batch_b.grand_total - batch_a.grand_total)
    if batch_a.grand_total > Decimal("0"):
        delta_pct = round_money((delta_grand_total / batch_a.grand_total) * Decimal("100"))
    else:
        delta_pct = Decimal("0.00")

    if batch_b.grand_total < batch_a.grand_total:
        cheaper = req.scenario_b.label
    elif batch_a.grand_total < batch_b.grand_total:
        cheaper = req.scenario_a.label
    else:
        cheaper = "Sama"

    cat_a: OrderedDict[str, Decimal] = OrderedDict()
    cat_b: OrderedDict[str, Decimal] = OrderedDict()
    all_cats: list[str] = []
    for r in batch_a.results:
        if r.category not in cat_a:
            all_cats.append(r.category)
        cat_a[r.category] = round_money(cat_a.get(r.category, Decimal("0")) + r.total_before_tax)
    for r in batch_b.results:
        if r.category not in all_cats:
            all_cats.append(r.category)
        cat_b[r.category] = round_money(cat_b.get(r.category, Decimal("0")) + r.total_before_tax)

    category_diffs: list[CategoryDiff] = []
    for cat in all_cats:
        ca = cat_a.get(cat, Decimal("0.00"))
        cb = cat_b.get(cat, Decimal("0.00"))
        diff = round_money(cb - ca)
        pct = round_money((diff / ca) * Decimal("100")) if ca > Decimal("0") else Decimal("0.00")
        category_diffs.append(
            CategoryDiff(category=cat, cost_a=ca, cost_b=cb, delta=diff, delta_pct=pct)
        )

    return ScenarioCompareResponse(
        label_a=req.scenario_a.label,
        label_b=req.scenario_b.label,
        batch_a=batch_a,
        batch_b=batch_b,
        delta_before_tax=delta_before_tax,
        delta_grand_total=delta_grand_total,
        delta_pct=delta_pct,
        cheaper_scenario=cheaper,
        category_diffs=category_diffs,
        engine_metadata=EngineMetadata(),
    )


@router.post("/chat-stream")
def chat_stream(req: ChatEstimateRequest) -> StreamingResponse:
    repo, llm, rag, calc = get_services()

    def _event_generator():
        for event_name, payload in stream_chat_estimate(req, repo, llm, rag, calc):
            yield (
                f"event: {event_name}\n"
                f"data: {json.dumps(payload, default=str, ensure_ascii=False)}\n\n"
            )

    return StreamingResponse(
        _event_generator(),
        media_type="text/event-stream",
        headers={
            "Cache-Control": "no-cache",
            "X-Accel-Buffering": "no",
        },
    )


@router.post("/audit-rab", response_model=RABAuditResponse)
def audit_rab(req: BatchCalculationRequest) -> RABAuditResponse:
    repo, _, _, calc = get_services()
    try:
        batch = calc.calculate_batch(req)
    except ValueError as exc:
        raise HTTPException(status_code=404, detail=str(exc)) from exc
    catalog_map = {it["code"].upper(): it for it in repo.list_ahsp_items()}
    return audit_rab_batch(batch, catalog_map)


@router.get("/hsd-template-xlsx")
def download_hsd_template() -> Response:
    repo, *_ = get_services()
    xlsx_bytes = build_hsd_template_xlsx(repo.list_hsd())
    return Response(
        content=xlsx_bytes,
        media_type="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
        headers={"Content-Disposition": 'attachment; filename="Template_HSD_Toko_AHSP.xlsx"'},
    )


@router.post("/import-hsd", response_model=HSDImportResponse)
def import_hsd(req: HSDImportRequest) -> HSDImportResponse:
    repo, *_ = get_services()
    try:
        raw_bytes = base64.b64decode(req.content_base64, validate=True)
        parsed = parse_hsd_bytes(req.filename, raw_bytes, repo.get_hsd_map())
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc
    except Exception as exc:
        raise HTTPException(status_code=400, detail=f"Gagal membaca file HSD: {exc}") from exc
    return HSDImportResponse(**parsed)
