"""100% Deterministic RAB Completeness & Sanity Auditor (Zero LLM Math).

Inspects a computed `BatchCalculationResponse` against Indonesian civil/QS
engineering checklists to catch missing companion items (e.g. structural
concrete without rebar/formwork, masonry without plaster/skim/paint, wet area
without waterproofing, electrical points without MCB/grounding) and volume
ratio anomalies.
"""

from __future__ import annotations

from decimal import Decimal
from typing import Any

from app.modules.m1_ahsp.calculator import round_money
from app.modules.m1_ahsp.schemas import (
    BatchCalculationResponse,
    EngineMetadata,
    RABAuditFinding,
    RABAuditResponse,
)

STRUCTURAL_CONCRETE_CODES = {
    "A.4.1.1.5",
    "A.4.1.1.6",
    "A.4.1.1.7",
    "A.4.1.1.8",
    "A.4.1.1.9",
    "A.4.1.1.10",
    "A.4.1.1.11",
}
REBAR_CODES = {"A.4.1.1.17", "A.4.1.1.18"}
FORMWORK_CODES = {"A.4.1.1.20", "A.4.1.1.21", "A.4.1.1.22", "A.4.1.1.23", "A.4.1.1.24"}


def _make_finding(
    finding_id: str,
    severity: str,
    category: str,
    title: str,
    description: str,
    catalog_map: dict[str, dict[str, Any]],
    rec_code: str | None = None,
    rec_vol: Decimal | None = None,
    rec_reason: str = "",
) -> RABAuditFinding:
    rec_name = None
    if rec_code and rec_code in catalog_map:
        rec_name = catalog_map[rec_code]["name"]
    elif rec_code:
        rec_code = None
        rec_vol = None
    return RABAuditFinding(
        finding_id=finding_id,
        severity=severity,
        category=category,
        title=title,
        description=description,
        recommended_ahsp_code=rec_code,
        recommended_ahsp_name=rec_name,
        recommended_volume=round_money(rec_vol) if rec_vol is not None else None,
        recommendation_reason=rec_reason,
    )


def audit_rab_batch(
    batch: BatchCalculationResponse,
    catalog_map: dict[str, dict[str, Any]],
) -> RABAuditResponse:
    """Runs deterministic completeness & anomaly checks on a Modul 1 RAB batch."""
    findings: list[RABAuditFinding] = []
    codes = {r.ahsp_code.upper() for r in batch.results}

    def _sum_vol(pred: Any) -> Decimal:
        return sum((r.volume for r in batch.results if pred(r)), Decimal("0"))

    concrete_vol = _sum_vol(
        lambda r: r.ahsp_code.upper() in STRUCTURAL_CONCRETE_CODES
        or (
            "beton" in r.category.lower()
            and any(k in r.ahsp_name.lower() for k in ("k-175", "k-200", "k-225", "k-250", "k-275", "k-300", "k-350", "k225", "k250", "k300"))
        )
    )
    has_rebar = any(
        c in REBAR_CODES for c in codes
    ) or any("pembesian" in r.ahsp_name.lower() or "besi beton" in r.ahsp_name.lower() for r in batch.results)
    has_formwork = any(
        c in FORMWORK_CODES for c in codes
    ) or any("bekisting" in r.ahsp_name.lower() for r in batch.results)

    # 1. Structural concrete without rebar
    if concrete_vol > Decimal("0") and not has_rebar:
        rec_v = round_money(concrete_vol * Decimal("120"))
        findings.append(
            _make_finding(
                "missing_rebar",
                "critical",
                "Struktur Beton",
                "Beton struktur tanpa pekerjaan pembesian",
                f"Terdeteksi {concrete_vol:.2f} m3 beton struktur, namun belum ada item pembesian/penulangan baja.",
                catalog_map,
                rec_code="A.4.1.1.17",
                rec_vol=rec_v,
                rec_reason=f"Asumsi rasio standar rumah/gedung ~120 kg besi per m3 beton ({rec_v} kg).",
            )
        )

    # 2. Structural concrete without formwork
    if concrete_vol > Decimal("0") and not has_formwork:
        rec_v = round_money(concrete_vol * Decimal("6"))
        findings.append(
            _make_finding(
                "missing_formwork",
                "critical",
                "Struktur Beton",
                "Beton struktur tanpa bekisting (cetakan)",
                f"Terdeteksi {concrete_vol:.2f} m3 beton struktur, namun belum ada item pemasangan bekisting.",
                catalog_map,
                rec_code="A.4.1.1.22",
                rec_vol=rec_v,
                rec_reason=f"Estimasi awal ~6 m2 bekisting per m3 beton ({rec_v} m2).",
            )
        )

    # Masonry, plaster, skim, painting checks
    wall_vol = _sum_vol(
        lambda r: r.ahsp_code.upper().startswith("A.4.4.1.")
        and "roster" not in r.ahsp_name.lower()
        and "krawangan" not in r.ahsp_name.lower()
    )
    plester_vol = _sum_vol(lambda r: "plesteran" in r.ahsp_name.lower() or r.ahsp_code.upper().startswith("A.4.4.2.") and "acian" not in r.ahsp_name.lower())
    acian_vol = _sum_vol(lambda r: "acian" in r.ahsp_name.lower())
    has_paint = any(r.ahsp_code.upper().startswith("A.4.7.1.") and "waterproof" not in r.ahsp_name.lower() for r in batch.results)

    # 3. Wall masonry without plaster
    if wall_vol > Decimal("0") and plester_vol <= Decimal("0"):
        rec_v = round_money(wall_vol * Decimal("2"))
        findings.append(
            _make_finding(
                "missing_plaster",
                "warning",
                "Dinding & Finishing",
                "Pasangan dinding tanpa plesteran",
                f"Ada {wall_vol:.2f} m2 pasangan dinding, namun item plesteran belum tercantum.",
                catalog_map,
                rec_code="A.4.4.2.4",
                rec_vol=rec_v,
                rec_reason=f"Dua sisi dinding = 2 x {wall_vol:.2f} = {rec_v} m2.",
            )
        )
    # 5. Plaster ratio anomaly (< 1.2x wall area)
    elif wall_vol > Decimal("0") and plester_vol < (wall_vol * Decimal("1.2")):
        findings.append(
            _make_finding(
                "low_plaster_ratio",
                "warning",
                "Dinding & Finishing",
                "Volume plesteran lebih kecil dari 1,2x luas dinding",
                f"Luas dinding {wall_vol:.2f} m2 vs plesteran {plester_vol:.2f} m2. Pastikan sisi dalam & luar dinding tidak terlewat.",
                catalog_map,
            )
        )

    # 4. Plaster without acian
    if plester_vol > Decimal("0") and acian_vol <= Decimal("0"):
        findings.append(
            _make_finding(
                "missing_acian",
                "warning",
                "Dinding & Finishing",
                "Plesteran dinding tanpa acian semen",
                f"Ada {plester_vol:.2f} m2 plesteran, tetapi belum ada pekerjaan acian penghalus.",
                catalog_map,
                rec_code="A.4.4.2.27",
                rec_vol=plester_vol,
                rec_reason=f"Samakan dengan luas plesteran ({plester_vol:.2f} m2).",
            )
        )

    # 6. Wall/acian without painting
    if (wall_vol > Decimal("0") or acian_vol > Decimal("0")) and not has_paint:
        paint_rec = acian_vol if acian_vol > Decimal("0") else round_money(wall_vol * Decimal("2"))
        findings.append(
            _make_finding(
                "missing_paint",
                "warning",
                "Dinding & Finishing",
                "Dinding belum memiliki item pengecatan",
                "Pasangan dinding/acian sudah ada, tetapi belum termasuk pekerjaan pengecatan tembok.",
                catalog_map,
                rec_code="A.4.7.1.10",
                rec_vol=paint_rec,
                rec_reason=f"Estimasi luas cat mengikuti bidang dinding/acian ({paint_rec:.2f} m2).",
            )
        )

    # 7. Wet area / sanitair without waterproofing
    has_sanitair = any(
        "plumbing" in r.category.lower() or "sanitair" in r.category.lower()
        for r in batch.results
    )
    has_waterproofing = any(
        "waterproof" in r.ahsp_name.lower() or r.ahsp_code.upper() == "A.4.7.1.20"
        for r in batch.results
    )
    if has_sanitair and not has_waterproofing:
        findings.append(
            _make_finding(
                "missing_waterproofing",
                "warning",
                "Area Basah & Sanitair",
                "Pekerjaan sanitair/plumbing tanpa waterproofing",
                "Proyek memiliki pekerjaan kamar mandi/plumbing, disarankan menambahkan waterproofing untuk mencegah kebocoran.",
                catalog_map,
                rec_code="A.4.7.1.20",
                rec_vol=Decimal("12.00"),
                rec_reason="Estimasi minimum 1 kamar mandi (~12 m2 lantai + dinding area basah).",
            )
        )

    # 8. Roof frame without covering / covering without ridge cap
    roof_frame_vol = _sum_vol(lambda r: r.ahsp_code.upper() == "A.4.2.1.21" or "rangka atap" in r.ahsp_name.lower())
    roof_cover_vol = _sum_vol(
        lambda r: r.ahsp_code.upper().startswith("A.4.5.2.")
        and r.ahsp_code.upper() not in {"A.4.5.2.36", "A.4.5.2.40", "A.4.5.2.42"}
    )
    has_nok = any(r.ahsp_code.upper() == "A.4.5.2.36" or "nok" in r.ahsp_name.lower() or "bubungan" in r.ahsp_name.lower() for r in batch.results)

    if roof_frame_vol > Decimal("0") and roof_cover_vol <= Decimal("0"):
        findings.append(
            _make_finding(
                "missing_roof_cover",
                "warning",
                "Pekerjaan Atap",
                "Rangka atap tanpa penutup genteng",
                f"Terdeteksi {roof_frame_vol:.2f} m2 rangka atap baja ringan tanpa material penutup atap.",
                catalog_map,
                rec_code="A.4.5.2.32",
                rec_vol=roof_frame_vol,
                rec_reason=f"Samakan dengan luas rangka atap ({roof_frame_vol:.2f} m2).",
            )
        )
    elif roof_cover_vol > Decimal("0") and not has_nok:
        nok_est = max(Decimal("6.00"), round_money(roof_cover_vol * Decimal("0.15")))
        findings.append(
            _make_finding(
                "missing_roof_nok",
                "info",
                "Pekerjaan Atap",
                "Penutup atap tanpa nok / bubungan",
                "Genteng sudah tercantum, tetapi nok/bubungan atap belum dimasukkan.",
                catalog_map,
                rec_code="A.4.5.2.36",
                rec_vol=nok_est,
                rec_reason=f"Estimasi panjang nok ~15% dari luas atap ({nok_est} m').",
            )
        )

    # 9. Electrical points without MCB / grounding
    has_elec_points = any(
        r.ahsp_code.upper() in {"A.5.1.1.1", "A.5.1.1.2", "A.5.1.1.6"}
        for r in batch.results
    )
    has_mcb = "A.5.1.1.4" in codes
    has_grounding = "A.5.1.1.5" in codes
    if has_elec_points and not has_mcb:
        findings.append(
            _make_finding(
                "missing_mcb",
                "warning",
                "Elektrikal",
                "Titik instalasi listrik tanpa Box MCB",
                "Instalasi titik lampu/stop kontak terdeteksi tanpa panel pengaman Box MCB.",
                catalog_map,
                rec_code="A.5.1.1.4",
                rec_vol=Decimal("1.00"),
                rec_reason="Minimal 1 unit Box MCB 4-6 Group per hunian/lantai.",
            )
        )
    if has_elec_points and not has_grounding:
        findings.append(
            _make_finding(
                "missing_grounding",
                "info",
                "Elektrikal",
                "Instalasi listrik tanpa sistem grounding (arde)",
                "Disarankan menambahkan pentanahan/grounding untuk keamanan instalasi sesuai PUIL.",
                catalog_map,
                rec_code="A.5.1.1.5",
                rec_vol=Decimal("1.00"),
                rec_reason="1 set grounding rod tembaga + kabel BC.",
            )
        )

    # 10. Preparation work missing on >= 4 items
    has_prep = any("persiapan" in r.category.lower() for r in batch.results)
    if len(batch.results) >= 4 and not has_prep:
        findings.append(
            _make_finding(
                "missing_prep",
                "info",
                "Persiapan Proyek",
                "Belum ada pekerjaan persiapan / bouwplank",
                "RAB memiliki >= 4 item pekerjaan, pertimbangkan menambahkan pengukuran & bouwplank.",
                catalog_map,
                rec_code="A.2.2.1.4",
                rec_vol=Decimal("24.00"),
                rec_reason="Estimasi keliling bouwplank awal ~24 m'.",
            )
        )

    # 11. Pareto concentration & overhead/PPN sanity check
    total_bt = batch.total_before_tax
    if total_bt > Decimal("0") and len(batch.results) >= 3:
        top_item = max(batch.results, key=lambda r: r.total_before_tax)
        share_pct = round_money((top_item.total_before_tax / total_bt) * Decimal("100"))
        if share_pct > Decimal("40.00"):
            findings.append(
                _make_finding(
                    "pareto_concentration",
                    "info",
                    "Kewajaran Biaya",
                    f"Konsentrasi biaya tinggi ({share_pct}% pada 1 item)",
                    f"Item '{top_item.ahsp_name}' menyumbang {share_pct}% dari total RAB. Periksa kembali volumenya sebelum tender.",
                    catalog_map,
                )
            )

    if batch.overhead_pct < Decimal("5"):
        findings.append(
            _make_finding(
                "low_overhead",
                "info",
                "Margin & Pajak",
                f"Overhead & profit rendah ({batch.overhead_pct}%)",
                "Standar jasa kontraktor umumnya 10%–15% untuk menutup risiko biaya tak terduga & operasional.",
                catalog_map,
            )
        )

    critical_count = sum(1 for f in findings if f.severity == "critical")
    warning_count = sum(1 for f in findings if f.severity == "warning")
    info_count = sum(1 for f in findings if f.severity == "info")

    score = 100 - (critical_count * 22) - (warning_count * 10) - (info_count * 3)
    score = max(15, min(100, score))

    if score >= 85:
        grade = "Siap Tender"
        summary = "Struktur item RAB sudah lengkap dan wajar menurut ceklis teknis standar."
    elif score >= 60:
        grade = "Perlu Review"
        summary = f"Ditemukan {critical_count} temuan kritis & {warning_count} peringatan yang sebaiknya dilengkapi."
    else:
        grade = "Kurang Lengkap"
        summary = f"Terdapat {critical_count} item struktur/penting yang belum masuk. Lengkapi sebelum kirim penawaran."

    return RABAuditResponse(
        project_name=batch.project_name,
        total_items_checked=len(batch.results),
        score=score,
        grade=grade,
        critical_count=critical_count,
        warning_count=warning_count,
        info_count=info_count,
        summary=summary,
        findings=findings,
        engine_metadata=EngineMetadata(formula_version="AHSP-PUPR-AUDIT-v1"),
    )
