"""FastAPI router for Modul 1 (/api/v1/m1/*)."""

from __future__ import annotations

from decimal import Decimal
from functools import lru_cache

from fastapi import APIRouter, HTTPException
from fastapi.responses import Response

from app.core.config import settings
from app.core.database import AHSPRepository
from app.core.llm_client import LLMClient
from app.modules.m1_ahsp.calculator import (
    DeterministicCalculator,
    check_unit_mismatch,
    round_money,
)
from app.modules.m1_ahsp.excel_exporter import build_rab_excel
from app.modules.m1_ahsp.rag_engine import HybridRAGEngine
from app.modules.m1_ahsp.schemas import (
    AHSPItem,
    BatchCalculationItem,
    BatchCalculationRequest,
    BatchCalculationResponse,
    CalculationResult,
    EngineMetadata,
    HSDResource,
    NaturalLanguageEstimateRequest,
    NaturalLanguageEstimateResponse,
    ParsedWorkLine,
    RegionPreset,
    SavedProjectRecord,
    SaveProjectRequest,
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
            "queries": 16,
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
    safe_name = "".join(c if c.isalnum() or c in ("-", "_") else "_" for c in req.project_name)[:40]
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
