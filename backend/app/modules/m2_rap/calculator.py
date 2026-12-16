"""100% Deterministic Modul 2 RAP / Material & Workforce Aggregation Engine (Zero LLM Math).

Aggregates every material, labor, and equipment line across Modul 1 RAB items using
Python `decimal.Decimal`, applies waste factors, rounds up to market purchase units,
and compares real procurement expenditure (RAP) against contract RAB.
"""

from __future__ import annotations

from decimal import Decimal, ROUND_CEILING, ROUND_HALF_UP
from typing import Any

from app.core.database import AHSPRepository
from app.modules.m1_ahsp.calculator import (
    DeterministicCalculator,
    fmt_coef,
    fmt_idr,
    round_money,
)
from app.modules.m1_ahsp.schemas import BatchCalculationRequest, EngineMetadata
from app.modules.m2_rap.procurement import get_procurement_rule
from app.modules.m2_rap.schemas import (
    CostComposition,
    RAPAnalysisRequest,
    RAPAnalysisResponse,
    RAPResourceLine,
    ResourceSourceContribution,
    WorkforceCrewEstimate,
)

FOUR_DP = Decimal("0.0001")
TWO_DP = Decimal("0.01")
HUNDRED = Decimal("100")


def round_qty(value: Decimal) -> Decimal:
    return value.quantize(FOUR_DP, rounding=ROUND_HALF_UP)


def round_pct(value: Decimal) -> Decimal:
    return value.quantize(TWO_DP, rounding=ROUND_HALF_UP)


class RAPCalculator:
    def __init__(self, repository: AHSPRepository) -> None:
        self.repository = repository
        self.m1_calc = DeterministicCalculator(repository)

    def analyze(self, req: RAPAnalysisRequest) -> RAPAnalysisResponse:
        batch = self.m1_calc.calculate_batch(
            BatchCalculationRequest(
                project_name=req.project_name,
                region_id=req.region_id,
                items=req.items,
                overhead_pct=req.overhead_pct,
                ppn_pct=req.ppn_pct,
                price_overrides=req.price_overrides,
            )
        )

        # Aggregate raw component quantities per resource_id across all work items
        buckets: dict[str, dict[str, Any]] = {}
        rab_direct_cost = Decimal("0")

        for res in batch.results:
            rab_direct_cost += round_money(res.direct_cost * res.volume)
            all_lines = res.tenaga_items + res.bahan_items + res.peralatan_items
            for line in all_lines:
                contributed = line.coefficient * res.volume
                bucket = buckets.get(line.resource_id)
                src = ResourceSourceContribution(
                    ahsp_code=res.ahsp_code,
                    ahsp_name=res.ahsp_name,
                    category=res.category,
                    work_unit=res.unit,
                    work_volume=res.volume,
                    coefficient=line.coefficient,
                    contributed_qty=round_qty(contributed),
                )
                if bucket is None:
                    buckets[line.resource_id] = {
                        "resource_id": line.resource_id,
                        "type": line.type,
                        "name": line.name,
                        "base_unit": line.unit,
                        "rab_unit_price": line.unit_price,
                        "raw_quantity": contributed,
                        "sources": [src],
                    }
                else:
                    bucket["raw_quantity"] += contributed
                    bucket["sources"].append(src)

        rab_direct_cost = round_money(rab_direct_cost)
        discount_factor = Decimal("1") - (req.rap_discount_pct / HUNDRED)

        bahan_lines: list[RAPResourceLine] = []
        tenaga_lines: list[RAPResourceLine] = []
        peralatan_lines: list[RAPResourceLine] = []

        for rid, b in buckets.items():
            rtype = b["type"]
            raw_qty = round_qty(b["raw_quantity"])
            rab_unit_price: Decimal = b["rab_unit_price"]

            is_waste_overridden = rid in req.waste_overrides
            if is_waste_overridden:
                waste_pct = round_pct(Decimal(str(req.waste_overrides[rid])))
            elif rtype == "bahan":
                waste_pct = round_pct(req.default_material_waste_pct)
            else:
                waste_pct = Decimal("0.00")

            qty_with_waste = round_qty(raw_qty * (Decimal("1") + (waste_pct / HUNDRED)))

            rule = get_procurement_rule(
                resource_id=rid,
                base_unit=b["base_unit"],
                resource_type=rtype,
                cement_bag_kg=req.cement_bag_kg,
                rebar_diameter_mm=req.rebar_diameter_mm,
            )

            if qty_with_waste > Decimal("0"):
                packs_ceil = (qty_with_waste / rule.pack_size).to_integral_value(
                    rounding=ROUND_CEILING
                )
                market_pack_qty = max(Decimal("1"), packs_ceil)
            else:
                market_pack_qty = Decimal("0")

            equivalent_order_qty = round_qty(market_pack_qty * rule.pack_size)

            is_rap_price_overridden = rid in req.rap_price_overrides
            if is_rap_price_overridden:
                rap_unit_price = round_money(Decimal(str(req.rap_price_overrides[rid])))
            else:
                rap_unit_price = round_money(rab_unit_price * discount_factor)

            rab_net_cost = round_money(raw_qty * rab_unit_price)
            rap_net_cost = round_money(qty_with_waste * rap_unit_price)
            rap_order_cost = round_money(equivalent_order_qty * rap_unit_price)

            line_obj = RAPResourceLine(
                resource_id=rid,
                type=rtype,
                name=b["name"],
                base_unit=b["base_unit"],
                raw_quantity=raw_qty,
                waste_pct=waste_pct,
                qty_with_waste=qty_with_waste,
                market_unit=rule.market_unit,
                pack_size=rule.pack_size,
                conversion_note=rule.conversion_note,
                market_pack_qty=market_pack_qty,
                equivalent_order_qty=equivalent_order_qty,
                rab_unit_price=rab_unit_price,
                rap_unit_price=rap_unit_price,
                is_rap_price_overridden=is_rap_price_overridden,
                is_waste_overridden=is_waste_overridden,
                rab_net_cost=rab_net_cost,
                rap_net_cost=rap_net_cost,
                rap_order_cost=rap_order_cost,
                sources=b["sources"],
            )

            if rtype == "bahan":
                bahan_lines.append(line_obj)
            elif rtype == "tenaga":
                tenaga_lines.append(line_obj)
            else:
                peralatan_lines.append(line_obj)

        # Sort highest procurement spend first within each category
        bahan_lines.sort(key=lambda x: (-x.rap_order_cost, x.resource_id))
        tenaga_lines.sort(key=lambda x: (-x.rap_order_cost, x.resource_id))
        peralatan_lines.sort(key=lambda x: (-x.rap_order_cost, x.resource_id))

        rap_bahan_net = round_money(sum((x.rap_net_cost for x in bahan_lines), Decimal("0")))
        rap_tenaga_net = round_money(sum((x.rap_net_cost for x in tenaga_lines), Decimal("0")))
        rap_peralatan_net = round_money(sum((x.rap_net_cost for x in peralatan_lines), Decimal("0")))
        rap_total_net = round_money(rap_bahan_net + rap_tenaga_net + rap_peralatan_net)

        rap_bahan_order = round_money(sum((x.rap_order_cost for x in bahan_lines), Decimal("0")))
        rap_tenaga_order = round_money(sum((x.rap_order_cost for x in tenaga_lines), Decimal("0")))
        rap_peralatan_order = round_money(
            sum((x.rap_order_cost for x in peralatan_lines), Decimal("0"))
        )
        rap_total_order = round_money(rap_bahan_order + rap_tenaga_order + rap_peralatan_order)

        rab_before_tax = batch.total_before_tax
        projected_gross_margin = round_money(rab_before_tax - rap_total_order)
        projected_net_margin = round_money(rab_before_tax - rap_total_net)

        if rab_before_tax > Decimal("0"):
            projected_margin_pct = round_pct((projected_gross_margin / rab_before_tax) * HUNDRED)
            projected_net_margin_pct = round_pct((projected_net_margin / rab_before_tax) * HUNDRED)
        else:
            projected_margin_pct = Decimal("0.00")
            projected_net_margin_pct = Decimal("0.00")

        if rap_total_order > Decimal("0"):
            tenaga_pct = round_pct((rap_tenaga_order / rap_total_order) * HUNDRED)
            bahan_pct = round_pct((rap_bahan_order / rap_total_order) * HUNDRED)
            peralatan_pct = round_pct(HUNDRED - tenaga_pct - bahan_pct)
        else:
            tenaga_pct = Decimal("0.00")
            bahan_pct = Decimal("0.00")
            peralatan_pct = Decimal("0.00")

        duration_dec = Decimal(str(req.target_duration_days))
        workforce_breakdown: list[WorkforceCrewEstimate] = []
        total_labor_oh = Decimal("0")
        total_labor_rounded_oh = Decimal("0")
        recommended_total_crew = 0

        for tl in tenaga_lines:
            total_labor_oh += tl.raw_quantity
            total_labor_rounded_oh += tl.market_pack_qty
            crew_count = int(
                (tl.market_pack_qty / duration_dec).to_integral_value(rounding=ROUND_CEILING)
            )
            if tl.market_pack_qty > Decimal("0") and crew_count < 1:
                crew_count = 1
            recommended_total_crew += crew_count
            workforce_breakdown.append(
                WorkforceCrewEstimate(
                    resource_id=tl.resource_id,
                    name=tl.name,
                    total_oh=tl.raw_quantity,
                    rounded_oh=tl.market_pack_qty,
                    recommended_workers=crew_count,
                    rap_order_cost=tl.rap_order_cost,
                )
            )

        total_labor_oh = round_qty(total_labor_oh)

        audit_log = [
            f"Proyek: {batch.project_name} | Wilayah: {batch.region_name} (IKK {batch.ikk_multiplier}×)",
            f"Parameter RAP: Waste Bahan Default = {req.default_material_waste_pct}%, Negosiasi/Diskon RAP = {req.rap_discount_pct}%, Semen = {req.cement_bag_kg} kg/sak, Besi = Ø{req.rebar_diameter_mm} mm (12 m)",
            f"A. Nilai Kontrak RAB (Sebelum PPN {req.ppn_pct}%) = {fmt_idr(rab_before_tax)}",
            f"B. Total RAB Termasuk PPN = {fmt_idr(batch.grand_total)}",
            f"C. Biaya Langsung Teoritis RAB (Tanpa OH/Profit & Waste) = {fmt_idr(rab_direct_cost)}",
            f"D. RAP Net (Qty + Waste × Harga RAP) = {fmt_idr(rap_total_net)}",
            f"E. RAP Belanja PO (Pembulatan Kemasan Pasar): Bahan {fmt_idr(rap_bahan_order)} + Tenaga {fmt_idr(rap_tenaga_order)} + Alat {fmt_idr(rap_peralatan_order)} = {fmt_idr(rap_total_order)}",
            f"F. Proyeksi Margin Kotor Pelaksanaan (A - E) = {fmt_idr(projected_gross_margin)} ({projected_margin_pct}% dari RAB)",
            f"G. Total Kebutuhan Tenaga = {fmt_coef(total_labor_oh)} OH (dibulatkan {int(total_labor_rounded_oh)} OH) → estimasi {recommended_total_crew} personil/hari untuk durasi {req.target_duration_days} hari",
        ]

        return RAPAnalysisResponse(
            project_name=batch.project_name,
            region_id=batch.region_id,
            region_name=batch.region_name,
            ikk_multiplier=batch.ikk_multiplier,
            overhead_pct=batch.overhead_pct,
            ppn_pct=batch.ppn_pct,
            default_material_waste_pct=req.default_material_waste_pct,
            rap_discount_pct=req.rap_discount_pct,
            cement_bag_kg=req.cement_bag_kg,
            rebar_diameter_mm=req.rebar_diameter_mm,
            target_duration_days=req.target_duration_days,
            bahan_lines=bahan_lines,
            tenaga_lines=tenaga_lines,
            peralatan_lines=peralatan_lines,
            rab_direct_cost=rab_direct_cost,
            rab_before_tax=rab_before_tax,
            rab_ppn=batch.total_ppn,
            rab_grand_total=batch.grand_total,
            rap_bahan_net=rap_bahan_net,
            rap_tenaga_net=rap_tenaga_net,
            rap_peralatan_net=rap_peralatan_net,
            rap_total_net=rap_total_net,
            rap_bahan_order=rap_bahan_order,
            rap_tenaga_order=rap_tenaga_order,
            rap_peralatan_order=rap_peralatan_order,
            rap_total_order=rap_total_order,
            projected_gross_margin=projected_gross_margin,
            projected_margin_pct=projected_margin_pct,
            projected_net_margin=projected_net_margin,
            projected_net_margin_pct=projected_net_margin_pct,
            cost_composition=CostComposition(
                tenaga_pct=tenaga_pct,
                bahan_pct=bahan_pct,
                peralatan_pct=peralatan_pct,
            ),
            total_labor_oh=total_labor_oh,
            total_labor_rounded_oh=total_labor_rounded_oh,
            recommended_total_crew=recommended_total_crew,
            workforce_breakdown=workforce_breakdown,
            audit_log=audit_log,
            engine_metadata=EngineMetadata(formula_version="AHSP-PUPR-RAP-v1"),
        )
