"""100% Deterministic AHSP Calculation Engine (Zero LLM Math).

Uses Python's `decimal.Decimal` with explicit `ROUND_HALF_UP` rounding so every
single monetary figure is bit-for-bit repeatable, auditable, and free of IEEE-754
floating-point drift. Supports deterministic Regional IKK multipliers.
"""

from __future__ import annotations

from decimal import Decimal, ROUND_HALF_UP

from app.core.database import AHSPRepository
from app.modules.m1_ahsp.schemas import (
    AHSPItem,
    BatchCalculationRequest,
    BatchCalculationResponse,
    CalculationLineItem,
    CalculationResult,
    EngineMetadata,
)

TWO_DP = Decimal("0.01")
HUNDRED = Decimal("100")


def round_money(value: Decimal) -> Decimal:
    return value.quantize(TWO_DP, rounding=ROUND_HALF_UP)


def fmt_idr(value: Decimal) -> str:
    """Formats Decimal as Indonesian Rupiah string (e.g., Rp 1.250.500,00)."""
    q = round_money(value)
    sign = "-" if q < 0 else ""
    q = abs(q)
    whole, frac = f"{q:.2f}".split(".")
    whole_grouped = f"{int(whole):,}".replace(",", ".")
    return f"{sign}Rp {whole_grouped},{frac}"


def fmt_coef(value: Decimal) -> str:
    """Clean coefficient formatting preserving up to 4 significant decimals."""
    normalized = format(value.normalize(), "f")
    if "." not in normalized:
        return f"{normalized}.000"
    dec_part = normalized.split(".")[1]
    if len(dec_part) < 3:
        return f"{value:.3f}"
    return normalized


def check_unit_mismatch(detected_unit: str | None, standard_unit: str) -> str | None:
    """Domain guardrail: warns user if prompt unit differs from AHSP PUPR standard unit."""
    if not detected_unit:
        return None
    alias_map = {
        "³": "3",
        "²": "2",
    }
    norm_det = detected_unit.strip().lower()
    norm_std = standard_unit.strip().lower()
    for k, v in alias_map.items():
        norm_det = norm_det.replace(k, v)
        norm_std = norm_std.replace(k, v)
    unit_canon = {"bh": "buah", "m1": "m'", "ml": "m'", "ttk": "titik"}
    norm_det = unit_canon.get(norm_det, norm_det)
    norm_std = unit_canon.get(norm_std, norm_std)
    if norm_det != norm_std:
        return (
            f"Perhatian satuan: input terdeteksi '{detected_unit}', "
            f"tetapi standar AHSP ini menggunakan '{standard_unit}'. Pastikan angka volume sesuai."
        )
    return None


class DeterministicCalculator:
    def __init__(self, repository: AHSPRepository) -> None:
        self.repository = repository

    def calculate_item(
        self,
        ahsp_code: str,
        volume: Decimal = Decimal("1"),
        region_id: str = "dki_jakarta",
        overhead_pct: Decimal = Decimal("10.0"),
        ppn_pct: Decimal = Decimal("11.0"),
        price_overrides: dict[str, Decimal] | None = None,
    ) -> CalculationResult:
        raw_item = self.repository.get_ahsp_by_code(ahsp_code)
        if not raw_item:
            raise ValueError(f"Kode AHSP '{ahsp_code}' tidak ditemukan di katalog.")

        region = self.repository.get_region(region_id)
        ikk = Decimal(str(region["ikk_multiplier"]))

        item = AHSPItem.model_validate(raw_item)
        hsd_map = self.repository.get_hsd_map()
        overrides = price_overrides or {}

        tenaga_lines: list[CalculationLineItem] = []
        bahan_lines: list[CalculationLineItem] = []
        peralatan_lines: list[CalculationLineItem] = []

        for comp in item.components:
            res = hsd_map.get(comp.resource_id)
            if not res and comp.resource_id not in overrides:
                raise ValueError(
                    f"Resource ID '{comp.resource_id}' ({comp.name}) belum memiliki HSD."
                )

            is_overridden = comp.resource_id in overrides
            if is_overridden:
                unit_price = round_money(Decimal(str(overrides[comp.resource_id])))
            else:
                unit_price = round_money(res["unit_price"] * ikk)

            coef = Decimal(str(comp.coefficient))
            line_subtotal = round_money(coef * unit_price)

            formula_str = (
                f"{fmt_coef(coef)} {comp.unit} × {fmt_idr(unit_price)} = {fmt_idr(line_subtotal)}"
            )

            line_obj = CalculationLineItem(
                type=comp.type,
                resource_id=comp.resource_id,
                name=comp.name,
                unit=comp.unit,
                coefficient=coef,
                unit_price=unit_price,
                is_overridden=is_overridden,
                subtotal=line_subtotal,
                formula_str=formula_str,
            )

            if comp.type == "tenaga":
                tenaga_lines.append(line_obj)
            elif comp.type == "bahan":
                bahan_lines.append(line_obj)
            else:
                peralatan_lines.append(line_obj)

        subtotal_tenaga = round_money(sum((x.subtotal for x in tenaga_lines), Decimal("0")))
        subtotal_bahan = round_money(sum((x.subtotal for x in bahan_lines), Decimal("0")))
        subtotal_peralatan = round_money(sum((x.subtotal for x in peralatan_lines), Decimal("0")))

        direct_cost = round_money(subtotal_tenaga + subtotal_bahan + subtotal_peralatan)
        overhead_profit_amount = round_money(direct_cost * (overhead_pct / HUNDRED))
        unit_price_hsp = round_money(direct_cost + overhead_profit_amount)

        vol = Decimal(str(volume))
        total_before_tax = round_money(unit_price_hsp * vol)
        ppn_amount = round_money(total_before_tax * (ppn_pct / HUNDRED))
        grand_total = round_money(total_before_tax + ppn_amount)

        audit_log = [
            f"Wilayah HSD: {region['name']} (Indeks IKK = {ikk}×)",
            f"A. Jumlah Harga Tenaga Kerja = {fmt_idr(subtotal_tenaga)}",
            f"B. Jumlah Harga Bahan = {fmt_idr(subtotal_bahan)}",
            f"C. Jumlah Harga Peralatan = {fmt_idr(subtotal_peralatan)}",
            f"D. Jumlah Harga Langsung (A + B + C) = {fmt_idr(direct_cost)}",
            f"E. Biaya Umum & Keuntungan ({overhead_pct}% × D) = {fmt_idr(overhead_profit_amount)}",
            f"F. Harga Satuan Pekerjaan / HSP (D + E) = {fmt_idr(unit_price_hsp)} / {item.unit}",
            f"G. Jumlah Harga Pekerjaan ({vol} {item.unit} × F) = {fmt_idr(total_before_tax)}",
            f"H. PPN ({ppn_pct}% × G) = {fmt_idr(ppn_amount)}",
            f"I. Total Estimasi Termasuk PPN (G + H) = {fmt_idr(grand_total)}",
        ]

        return CalculationResult(
            ahsp_code=item.code,
            ahsp_name=item.name,
            category=item.category,
            unit=item.unit,
            regulation_ref=item.regulation_ref,
            region_id=region["region_id"],
            region_name=region["name"],
            ikk_multiplier=ikk,
            volume=vol,
            overhead_pct=overhead_pct,
            ppn_pct=ppn_pct,
            tenaga_items=tenaga_lines,
            bahan_items=bahan_lines,
            peralatan_items=peralatan_lines,
            subtotal_tenaga=subtotal_tenaga,
            subtotal_bahan=subtotal_bahan,
            subtotal_peralatan=subtotal_peralatan,
            direct_cost=direct_cost,
            overhead_profit_amount=overhead_profit_amount,
            unit_price_hsp=unit_price_hsp,
            total_before_tax=total_before_tax,
            ppn_amount=ppn_amount,
            grand_total=grand_total,
            formula_audit_log=audit_log,
            engine_metadata=EngineMetadata(),
        )

    def calculate_batch(self, req: BatchCalculationRequest) -> BatchCalculationResponse:
        region = self.repository.get_region(req.region_id)
        results = [
            self.calculate_item(
                ahsp_code=entry.ahsp_code,
                volume=entry.volume,
                region_id=req.region_id,
                overhead_pct=req.overhead_pct,
                ppn_pct=req.ppn_pct,
                price_overrides=req.price_overrides,
            )
            for entry in req.items
        ]
        total_before_tax = round_money(sum((r.total_before_tax for r in results), Decimal("0")))
        total_ppn = round_money(total_before_tax * (req.ppn_pct / HUNDRED))
        grand_total = round_money(total_before_tax + total_ppn)

        return BatchCalculationResponse(
            project_name=req.project_name,
            region_id=region["region_id"],
            region_name=region["name"],
            ikk_multiplier=Decimal(str(region["ikk_multiplier"])),
            overhead_pct=req.overhead_pct,
            ppn_pct=req.ppn_pct,
            results=results,
            total_before_tax=total_before_tax,
            total_ppn=total_ppn,
            grand_total=grand_total,
            engine_metadata=EngineMetadata(),
        )
