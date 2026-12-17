"""Streaming Multi-Turn Copilot Orchestrator for Modul 1 (/api/v1/m1/chat-stream).

Emits transparent Thinking, Virtual Knowledge (VFS), Hybrid RAG, Decision Gate,
and Deterministic Decimal Calculation trace events via Server-Sent Events (SSE).
All monetary arithmetic remains 100% deterministic via Python Decimal (Zero LLM Math).
"""

from __future__ import annotations

import re
import time
from collections.abc import Iterator
from decimal import Decimal
from typing import Any

from app.core.database import AHSPRepository
from app.core.llm_client import LLMClient
from app.modules.m1_ahsp.calculator import (
    DeterministicCalculator,
    check_unit_mismatch,
    fmt_idr,
    round_money,
)
from app.modules.m1_ahsp.rag_engine import HybridRAGEngine
from app.modules.m1_ahsp.schemas import (
    AHSPItem,
    AHSPSearchHit,
    AgentTraceStep,
    ChatEstimateRequest,
    EngineMetadata,
    MatchDecision,
    ParsedWorkLine,
    RetrievalEvidence,
)

REGION_ALIASES: list[tuple[list[str], str]] = [
    (["jakarta", "dki", "jkt"], "dki_jakarta"),
    (["banten", "tangerang", "serang"], "banten"),
    (["jawa barat", "jabar", "bandung", "bogor", "bekasi", "depok"], "jawa_barat"),
    (["jawa tengah", "jateng", "semarang", "solo"], "jawa_tengah"),
    (["jogja", "yogyakarta", "diy"], "di_yogyakarta"),
    (["jawa timur", "jatim", "surabaya", "malang"], "jawa_timur"),
    (["bali", "denpasar"], "bali"),
    (["lombok", "ntb", "mataram"], "ntb_lombok"),
    (["sumatera utara", "sumut", "medan"], "sumatera_utara"),
    (["sumatera barat", "sumbar", "padang"], "sumatera_barat"),
    (["sumatera selatan", "sumsel", "palembang"], "sumatera_selatan"),
    (["batam", "riau", "kepri"], "riau_batam"),
    (["kalimantan selatan", "kalsel", "banjarmasin"], "kalimantan_selatan"),
    (["ikn", "nusantara", "kalimantan timur", "kaltim", "balikpapan", "samarinda"], "kalimantan_ikn"),
    (["sulawesi selatan", "sulsel", "makassar"], "sulawesi_selatan"),
    (["papua", "jayapura"], "papua"),
]


def _slug(text: str) -> str:
    s = re.sub(r"[^a-z0-9]+", "_", text.lower()).strip("_")
    return s or "umum"


def _emit_trace(
    traces: list[dict[str, Any]],
    step: str,
    title: str,
    detail: str,
    path: str | None = None,
    status: str = "done",
    t0: float | None = None,
) -> tuple[str, dict[str, Any]]:
    ms = int((time.perf_counter() - t0) * 1000) if t0 is not None else 0
    payload = AgentTraceStep(
        step=step,  # type: ignore[arg-type]
        title=title,
        detail=detail,
        path=path,
        status=status,  # type: ignore[arg-type]
        ms=max(0, ms),
    ).model_dump(mode="json")
    traces.append(payload)
    return ("trace", payload)


def _make_line_from_code(
    ahsp_code: str,
    volume: Decimal,
    query_text: str,
    region_id: str,
    req: ChatEstimateRequest,
    repo: AHSPRepository,
    calc: DeterministicCalculator,
    mode_tag: str = "active_rab_context",
) -> ParsedWorkLine | None:
    raw = repo.get_ahsp_by_code(ahsp_code)
    if not raw:
        return None
    item = AHSPItem.model_validate(raw)
    hit = AHSPSearchHit(
        item=item,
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
            matched_tokens=[item.code.lower()],
            retrieval_mode=mode_tag,
        ),
    )
    decision = MatchDecision(
        status="verified",
        tier="tier1_deterministic_pass",
        model_used=mode_tag,
        reason=f"Menggunakan standar {item.code} ({item.name}).",
    )
    calc_res = calc.calculate_item(
        ahsp_code=item.code,
        volume=volume,
        region_id=region_id,
        overhead_pct=req.overhead_pct,
        ppn_pct=req.ppn_pct,
        price_overrides=req.price_overrides,
    )
    return ParsedWorkLine(
        work_query=query_text or item.name,
        volume=volume,
        detected_unit=item.unit,
        unit_warning=None,
        decision=decision,
        selected_hit=hit,
        alternative_hits=[],
        calculation=calc_res,
    )


def _match_region_from_text(text: str) -> str | None:
    low = text.lower()
    for aliases, rid in REGION_ALIASES:
        for alias in aliases:
            if re.search(rf"\b{re.escape(alias)}\b", low):
                return rid
    return None


def _totals(lines: list[ParsedWorkLine], ppn_pct: Decimal) -> tuple[Decimal, Decimal, Decimal]:
    total_before_tax = round_money(
        sum(
            (ln.calculation.total_before_tax for ln in lines if ln.calculation is not None),
            Decimal("0"),
        )
    )
    total_ppn = round_money(total_before_tax * (ppn_pct / Decimal("100")))
    grand_total = round_money(total_before_tax + total_ppn)
    return total_before_tax, total_ppn, grand_total


def _build_result_payload(
    *,
    action: str,
    reply: str,
    region: dict[str, Any],
    parser_mode: str,
    retrieval_mode: str,
    lines: list[ParsedWorkLine],
    ppn_pct: Decimal,
    traces: list[dict[str, Any]],
) -> dict[str, Any]:
    total_before_tax, total_ppn, grand_total = _totals(lines, ppn_pct)
    return {
        "action": action,
        "reply": reply,
        "region_id": region["region_id"],
        "region_name": region["name"],
        "parser_mode": parser_mode,
        "retrieval_mode": retrieval_mode,
        "lines": [ln.model_dump(mode="json") for ln in lines],
        "total_before_tax": str(total_before_tax),
        "total_ppn": str(total_ppn),
        "grand_total": str(grand_total),
        "traces": traces,
        "engine_metadata": EngineMetadata().model_dump(mode="json"),
    }


def stream_chat_estimate(
    req: ChatEstimateRequest,
    repo: AHSPRepository,
    llm: LLMClient,
    rag: HybridRAGEngine,
    calc: DeterministicCalculator,
) -> Iterator[tuple[str, dict[str, Any]]]:
    """Yields SSE tuples ('trace'|'result'|'done', payload) with zero LLM math."""
    t_start = time.perf_counter()
    msg = req.message.strip()
    low = msg.lower()
    traces: list[dict[str, Any]] = []
    has_active = len(req.current_items) > 0 and req.mode != "replace"

    region = repo.get_region(req.region_id)

    # ------------------------------------------------------------
    # 1) Multi-turn Intent: Change Region (e.g. "Pindah lokasi ke IKN")
    # ------------------------------------------------------------
    has_numbers = bool(re.search(r"\d", msg))
    region_intent = bool(
        re.search(
            r"\b(pindah|ubah|ganti|pakai|set)\b.*\b(wilayah|lokasi|daerah|harga|ikk|kota|provinsi)\b"
            r"|^(pindah|lokasi|wilayah)\s+(ke\s+)?",
            low,
        )
    )
    matched_rid = _match_region_from_text(msg)
    if has_active and matched_rid and (region_intent or not has_numbers):
        t0 = time.perf_counter()
        yield _emit_trace(
            traces,
            "thinking",
            "Memahami niat revisi wilayah",
            f"Mengalihkan indeks kemahalan konstruksi (IKK) untuk {len(req.current_items)} item aktif.",
            t0=t0,
        )
        new_region = repo.get_region(matched_rid)
        yield _emit_trace(
            traces,
            "vfs",
            "Membaca tabel IKK wilayah",
            f"Memuat {new_region['name']} (IKK {new_region['ikk_multiplier']}×).",
            path=f"/vfs/regions/{new_region['region_id']}.json",
            t0=t0,
        )

        old_lines = [
            ln
            for it in req.current_items
            if (
                ln := _make_line_from_code(
                    it.ahsp_code, it.volume, it.query_text, region["region_id"], req, repo, calc
                )
            )
            is not None
        ]
        _, _, old_grand = _totals(old_lines, req.ppn_pct)

        new_lines = [
            ln
            for it in req.current_items
            if (
                ln := _make_line_from_code(
                    it.ahsp_code, it.volume, it.query_text, new_region["region_id"], req, repo, calc
                )
            )
            is not None
        ]
        _, _, new_grand = _totals(new_lines, req.ppn_pct)
        diff = round_money(new_grand - old_grand)
        diff_label = f"+{fmt_idr(diff)}" if diff >= 0 else fmt_idr(diff)

        yield _emit_trace(
            traces,
            "calc",
            "Hitung ulang RAB wilayah baru",
            f"{len(new_lines)} item dihitung ulang via Python Decimal · Total {fmt_idr(new_grand)}.",
            t0=t0,
        )

        reply = (
            f"Lokasi harga dipindahkan ke **{new_region['name']}** (IKK {new_region['ikk_multiplier']}×). "
            f"Total RAB menjadi **{fmt_idr(new_grand)}** ({diff_label} vs sebelumnya)."
        )
        yield (
            "result",
            _build_result_payload(
                action="region",
                reply=reply,
                region=new_region,
                parser_mode="copilot_region_switch",
                retrieval_mode=rag.retrieval_mode,
                lines=new_lines,
                ppn_pct=req.ppn_pct,
                traces=traces,
            ),
        )
        yield ("done", {"elapsed_ms": int((time.perf_counter() - t_start) * 1000)})
        return

    # ------------------------------------------------------------
    # 2) Multi-turn Intent: Remove Item (e.g. "Hapus galian tanah")
    # ------------------------------------------------------------
    rem_match = re.match(r"^(?:hapus|buang|hilangkan|remove)\s+(.+)$", low)
    if has_active and rem_match:
        target_kw = rem_match.group(1).strip()
        kw_tokens = [t for t in re.split(r"\s+", target_kw) if len(t) >= 2]
        t0 = time.perf_counter()
        yield _emit_trace(
            traces,
            "thinking",
            "Mencari item untuk dihapus",
            f'Mencocokkan "{target_kw}" pada {len(req.current_items)} item RAB aktif.',
            t0=t0,
        )

        kept: list[ParsedWorkLine] = []
        removed_names: list[str] = []
        for it in req.current_items:
            raw_item = repo.get_ahsp_by_code(it.ahsp_code)
            hay = " ".join(
                [
                    it.ahsp_code.lower(),
                    it.query_text.lower(),
                    str(raw_item["name"]).lower() if raw_item else "",
                    str(raw_item["category"]).lower() if raw_item else "",
                ]
            )
            if kw_tokens and all(tok in hay for tok in kw_tokens):
                removed_names.append(raw_item["name"] if raw_item else it.ahsp_code)
                continue
            ln = _make_line_from_code(
                it.ahsp_code, it.volume, it.query_text, region["region_id"], req, repo, calc
            )
            if ln:
                kept.append(ln)

        if not removed_names and kw_tokens:
            # Fallback: any token match
            kept = []
            for it in req.current_items:
                raw_item = repo.get_ahsp_by_code(it.ahsp_code)
                hay = " ".join(
                    [
                        it.ahsp_code.lower(),
                        it.query_text.lower(),
                        str(raw_item["name"]).lower() if raw_item else "",
                    ]
                )
                if any(tok in hay for tok in kw_tokens):
                    removed_names.append(raw_item["name"] if raw_item else it.ahsp_code)
                    continue
                ln = _make_line_from_code(
                    it.ahsp_code, it.volume, it.query_text, region["region_id"], req, repo, calc
                )
                if ln:
                    kept.append(ln)

        _, _, new_grand = _totals(kept, req.ppn_pct)
        yield _emit_trace(
            traces,
            "calc",
            "Rekalkulasi sisa pekerjaan",
            f"Menghapus {len(removed_names)} item · Sisa {len(kept)} item · Total {fmt_idr(new_grand)}.",
            t0=t0,
        )
        reply = (
            f"Menghapus **{len(removed_names)} item** ({', '.join(removed_names[:2])}). "
            f"Total RAB sekarang **{fmt_idr(new_grand)}**."
            if removed_names
            else f'Tidak menemukan item yang cocok dengan "{target_kw}" di RAB aktif.'
        )
        yield (
            "result",
            _build_result_payload(
                action="remove",
                reply=reply,
                region=region,
                parser_mode="copilot_remove_item",
                retrieval_mode=rag.retrieval_mode,
                lines=kept,
                ppn_pct=req.ppn_pct,
                traces=traces,
            ),
        )
        yield ("done", {"elapsed_ms": int((time.perf_counter() - t_start) * 1000)})
        return

    # ------------------------------------------------------------
    # 3) Multi-turn Intent: Swap Specification ("Ganti bata merah jadi hebel")
    # ------------------------------------------------------------
    swap_match = re.match(
        r"^(?:ganti|ubah|tukar)\s+(.+?)\s+(?:jadi|ke|dengan|menjadi)\s+(.+)$",
        low,
    )
    if has_active and swap_match:
        old_kw = swap_match.group(1).strip()
        new_query = swap_match.group(2).strip()
        old_tokens = [t for t in re.split(r"\s+", old_kw) if len(t) >= 2]
        t0 = time.perf_counter()

        yield _emit_trace(
            traces,
            "thinking",
            "Menganalisa penggantian spesifikasi",
            f'Mencari "{old_kw}" di RAB aktif lalu mencari standar AHSP "{new_query}".',
            t0=t0,
        )

        hits = rag.search(query=new_query, top_k=3)
        chosen_hit, alt_hits, decision = rag.evaluate_match(new_query, hits)

        if chosen_hit is not None:
            ev = chosen_hit.evidence
            yield _emit_trace(
                traces,
                "rag",
                f"Kandidat baru: {chosen_hit.item.code}",
                f"{chosen_hit.item.name} · BM25 {int(ev.bm25_score * 100)}% · Vec {ev.vector_score:.2f}",
                path=f"/vfs/ahsp/{_slug(chosen_hit.item.category)}/{chosen_hit.item.code}.ahs",
                t0=t0,
            )

        old_lines = [
            ln
            for it in req.current_items
            if (
                ln := _make_line_from_code(
                    it.ahsp_code, it.volume, it.query_text, region["region_id"], req, repo, calc
                )
            )
            is not None
        ]
        _, _, old_grand = _totals(old_lines, req.ppn_pct)

        updated_lines: list[ParsedWorkLine] = []
        swapped_count = 0
        for it in req.current_items:
            raw_item = repo.get_ahsp_by_code(it.ahsp_code)
            hay = " ".join(
                [
                    it.ahsp_code.lower(),
                    it.query_text.lower(),
                    str(raw_item["name"]).lower() if raw_item else "",
                    str(raw_item["category"]).lower() if raw_item else "",
                ]
            )
            is_match = bool(old_tokens) and all(tok in hay for tok in old_tokens)
            if not is_match and old_tokens:
                is_match = any(tok in hay for tok in old_tokens)

            if is_match and chosen_hit is not None:
                swapped_count += 1
                calc_res = calc.calculate_item(
                    ahsp_code=chosen_hit.item.code,
                    volume=it.volume,
                    region_id=region["region_id"],
                    overhead_pct=req.overhead_pct,
                    ppn_pct=req.ppn_pct,
                    price_overrides=req.price_overrides,
                )
                updated_lines.append(
                    ParsedWorkLine(
                        work_query=new_query,
                        volume=it.volume,
                        detected_unit=chosen_hit.item.unit,
                        unit_warning=None,
                        decision=decision,
                        selected_hit=chosen_hit,
                        alternative_hits=alt_hits,
                        calculation=calc_res,
                    )
                )
            else:
                ln = _make_line_from_code(
                    it.ahsp_code, it.volume, it.query_text, region["region_id"], req, repo, calc
                )
                if ln:
                    updated_lines.append(ln)

        _, _, new_grand = _totals(updated_lines, req.ppn_pct)
        diff = round_money(new_grand - old_grand)
        diff_text = (
            f"hemat **{fmt_idr(abs(diff))}**"
            if diff < 0
            else f"selisih **+{fmt_idr(diff)}**"
        )
        yield _emit_trace(
            traces,
            "calc",
            "Hitung ulang spesifikasi baru",
            f"{swapped_count} item diperbarui · Total {fmt_idr(new_grand)} (Zero LLM Math).",
            t0=t0,
        )

        if chosen_hit is None:
            reply = f'Standar AHSP untuk "{new_query}" ditolak oleh guardrail katalog.'
        elif swapped_count == 0:
            reply = f'Item "{old_kw}" belum ditemukan di RAB aktif.'
        else:
            reply = (
                f"Mengganti spesifikasi ke **{chosen_hit.item.code} ({chosen_hit.item.name})** "
                f"dengan volume tetap. Total RAB sekarang **{fmt_idr(new_grand)}** ({diff_text})."
            )

        yield (
            "result",
            _build_result_payload(
                action="swap",
                reply=reply,
                region=region,
                parser_mode="copilot_spec_swap",
                retrieval_mode=rag.retrieval_mode,
                lines=updated_lines,
                ppn_pct=req.ppn_pct,
                traces=traces,
            ),
        )
        yield ("done", {"elapsed_ms": int((time.perf_counter() - t_start) * 1000)})
        return

    # ------------------------------------------------------------
    # 4) Append OR Replace (Parse -> VFS -> Hybrid RAG -> Gate -> Decimal Calc)
    # ------------------------------------------------------------
    is_append = has_active and (
        req.mode == "append"
        or bool(re.match(r"^(?:tambah|tambahkan|plus|sekalian|masukkan|add)\b", low))
    )
    cleaned_prompt = re.sub(
        r"^(?:tambah|tambahkan|plus|sekalian|masukkan|add)\s+",
        "",
        msg,
        flags=re.IGNORECASE,
    ).strip() if is_append else msg

    t0 = time.perf_counter()
    parsed_items, parser_mode = llm.parse_work_requests(cleaned_prompt or msg)
    yield _emit_trace(
        traces,
        "thinking",
        "Memecah permintaan pekerjaan",
        f"Mengekstrak {len(parsed_items)} item pekerjaan & volume ({parser_mode}).",
        t0=t0,
    )

    yield _emit_trace(
        traces,
        "vfs",
        "Memuat Virtual Knowledge Base",
        f"Mengakses {len(rag.items)} standar AHSP PUPR & HSD {region['name']}.",
        path=f"/vfs/pupr_2022/ahsp_catalog.db + /vfs/hsd/{region['region_id']}.json",
        t0=t0,
    )

    new_lines: list[ParsedWorkLine] = []
    verified_cnt = 0
    review_cnt = 0
    rejected_cnt = 0

    for entry in parsed_items:
        t_item = time.perf_counter()
        work_query = entry["work_query"]
        volume = Decimal(str(entry["volume"]))
        detected_unit = entry.get("unit")
        hits = rag.search(query=work_query, top_k=3)
        if not hits:
            rejected_cnt += 1
            continue

        chosen_hit, alt_hits, decision = rag.evaluate_match(work_query, hits)
        if chosen_hit is None:
            rejected_cnt += 1
            yield _emit_trace(
                traces,
                "guardrail",
                f'Ditolak: "{work_query}"',
                decision.reason,
                path="/vfs/guardrail/out_of_domain",
                status="warn",
                t0=t_item,
            )
            new_lines.append(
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

        if decision.status == "needs_review":
            review_cnt += 1
        else:
            verified_cnt += 1

        ev = chosen_hit.evidence
        yield _emit_trace(
            traces,
            "rag",
            f"{chosen_hit.item.code} · {work_query}",
            f"BM25 {int(ev.bm25_score * 100)}% · Vec {ev.vector_score:.2f} · RRF {ev.rrf_score:.4f}",
            path=f"/vfs/ahsp/{_slug(chosen_hit.item.category)}/{chosen_hit.item.code}.ahs",
            status="warn" if decision.status == "needs_review" else "done",
            t0=t_item,
        )

        unit_warning = check_unit_mismatch(detected_unit, chosen_hit.item.unit)
        calc_res = calc.calculate_item(
            ahsp_code=chosen_hit.item.code,
            volume=volume,
            region_id=region["region_id"],
            overhead_pct=req.overhead_pct,
            ppn_pct=req.ppn_pct,
            price_overrides=req.price_overrides,
        )
        new_lines.append(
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

    yield _emit_trace(
        traces,
        "guardrail",
        "Verifikasi 2-Tier Decision Gate",
        f"{verified_cnt} terverifikasi · {review_cnt} perlu cek · {rejected_cnt} ditolak out-of-domain.",
        status="warn" if rejected_cnt > 0 or review_cnt > 0 else "done",
        t0=t0,
    )

    combined_lines: list[ParsedWorkLine] = []
    if is_append:
        for it in req.current_items:
            ln = _make_line_from_code(
                it.ahsp_code, it.volume, it.query_text, region["region_id"], req, repo, calc
            )
            if ln:
                combined_lines.append(ln)
    combined_lines.extend(new_lines)

    accepted_count = sum(1 for ln in combined_lines if ln.selected_hit is not None)
    _, _, grand_total = _totals(combined_lines, req.ppn_pct)

    yield _emit_trace(
        traces,
        "calc",
        "Eksekusi Python Decimal Engine",
        f"{accepted_count} item dihitung presisi ({region['name']}) · Total {fmt_idr(grand_total)}.",
        t0=t0,
    )

    if is_append:
        added_valid = sum(1 for ln in new_lines if ln.selected_hit is not None)
        reply = (
            f"Menambahkan **{added_valid} item** ke RAB aktif ({region['name']}). "
            f"Total keseluruhan sekarang **{fmt_idr(grand_total)}**."
        )
    else:
        reply = (
            f"Selesai menyusun **{accepted_count} item pekerjaan** untuk **{region['name']}** "
            f"dengan total RAB **{fmt_idr(grand_total)}**."
        )
    if rejected_cnt > 0:
        reply += f" ({rejected_cnt} item di luar katalog AHSP ditolak guardrail.)"

    yield (
        "result",
        _build_result_payload(
            action="append" if is_append else "replace",
            reply=reply,
            region=region,
            parser_mode=parser_mode,
            retrieval_mode=rag.retrieval_mode,
            lines=combined_lines,
            ppn_pct=req.ppn_pct,
            traces=traces,
        ),
    )
    yield ("done", {"elapsed_ms": int((time.perf_counter() - t_start) * 1000)})
