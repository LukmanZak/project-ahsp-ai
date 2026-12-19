"""100% Deterministic Schedule, S-Curve (Kurva-S) & Cashflow Engine (Zero LLM Math).

Maps Modul 1 RAB items into sequential Indonesian construction stages, computes
exact Decimal weights summing to 100.00%, projects RAP material lead-time
outflows vs labor/equipment weekly outflows, and simulates contractor termin
cashflows and working capital requirements.
"""

from __future__ import annotations

import math
from decimal import Decimal
from typing import Any

from app.core.database import AHSPRepository
from app.modules.m1_ahsp.calculator import DeterministicCalculator, fmt_idr, round_money
from app.modules.m1_ahsp.schemas import BatchCalculationRequest, CalculationResult
from app.modules.m2_rap.calculator import RAPCalculator
from app.modules.m2_rap.schemas import RAPAnalysisRequest
from app.modules.m3_schedule.schemas import (
    EngineMetadata,
    ScheduleAnalysisRequest,
    ScheduleAnalysisResponse,
    ScheduledStage,
    ScheduledWorkItem,
    StageOverride,
    TerminMilestone,
    WeeklyCashflowPoint,
)

HUNDRED = Decimal("100")

# Sequential construction stages with default normalized [start_frac, end_frac] across total_weeks
STAGE_CATALOG: list[tuple[str, str, int, float, float]] = [
    ("persiapan", "Persiapan & Pengukuran", 1, 0.00, 0.14),
    ("tanah", "Pekerjaan Tanah & Galian", 2, 0.06, 0.24),
    ("pondasi", "Pondasi & Lantai Kerja", 3, 0.14, 0.36),
    ("struktur", "Struktur Beton & Pembesian", 4, 0.24, 0.58),
    ("dinding", "Pasangan Dinding", 5, 0.40, 0.68),
    ("atap", "Rangka & Penutup Atap", 6, 0.55, 0.78),
    ("mep", "Elektrikal, Plumbing & Sanitair", 7, 0.58, 0.88),
    ("pintu_jendela", "Kusen, Pintu & Jendela", 8, 0.68, 0.90),
    ("finishing", "Plesteran, Lantai, Plafon & Cat", 9, 0.64, 0.96),
    ("eksterior", "Eksterior, Paving & Waterproofing", 10, 0.80, 1.00),
]

STAGE_META = {
    sid: (label, order, s_frac, e_frac)
    for sid, label, order, s_frac, e_frac in STAGE_CATALOG
}


def map_item_to_stage(category: str, name: str) -> str:
    c = category.lower()
    n = name.lower()
    if "persiapan" in c or "pembongkaran" in c:
        return "persiapan"
    if "tanah" in c:
        return "tanah"
    if "pondasi" in c:
        return "pondasi"
    if "beton" in c or "baja" in c or "besi" in c:
        return "struktur"
    if "dinding" in c:
        return "dinding"
    if "atap" in c:
        return "atap"
    if "elektrikal" in c or "plumbing" in c or "sanitair" in c:
        return "mep"
    if "pintu" in c or "jendela" in c:
        return "pintu_jendela"
    if "eksterior" in c or "waterproofing" in c or "paving" in n or "drainase" in n:
        return "eksterior"
    return "finishing"


def default_termins(total_weeks: int) -> list[TerminMilestone]:
    w1 = 1
    w2 = max(2, round(total_weeks * 0.30))
    w3 = max(w2 + 1, round(total_weeks * 0.60)) if total_weeks >= 4 else total_weeks
    w4 = max(w3 + 1, round(total_weeks * 0.85)) if total_weeks >= 5 else total_weeks
    w2 = min(w2, total_weeks)
    w3 = min(w3, total_weeks)
    w4 = min(w4, total_weeks)
    return [
        TerminMilestone(label="DP Kontrak", week=w1, pct_of_contract=Decimal("20.00")),
        TerminMilestone(label="Termin 1 (30%)", week=w2, pct_of_contract=Decimal("25.00")),
        TerminMilestone(label="Termin 2 (65%)", week=w3, pct_of_contract=Decimal("25.00")),
        TerminMilestone(label="Termin 3 (95%)", week=w4, pct_of_contract=Decimal("25.00")),
        TerminMilestone(label="Retensi (100%)", week=total_weeks, pct_of_contract=Decimal("5.00")),
    ]


def _bell_weights(duration: int) -> list[Decimal]:
    """Deterministic trapezoid/bell distribution across `duration` weeks summing to 1.0000."""
    if duration <= 1:
        return [Decimal("1")]
    if duration == 2:
        return [Decimal("0.5"), Decimal("0.5")]
    raw: list[Decimal] = []
    mid = (duration - 1) / 2.0
    for i in range(duration):
        dist = abs(i - mid) / max(1.0, mid)
        # Peak ~ 1.4, edge ~ 0.6
        raw.append(Decimal(str(round(1.4 - 0.8 * dist, 4))))
    total = sum(raw, Decimal("0"))
    return [r / total for r in raw]


def _distribute_amount(total_amount: Decimal, ratios: list[Decimal]) -> list[Decimal]:
    """Splits a monetary Decimal across weeks with exact remainder on peak week."""
    if not ratios:
        return []
    shares = [round_money(total_amount * r) for r in ratios]
    diff = round_money(total_amount - sum(shares, Decimal("0")))
    if diff != Decimal("0"):
        peak_idx = max(range(len(ratios)), key=lambda i: ratios[i])
        shares[peak_idx] = round_money(shares[peak_idx] + diff)
    return shares


class ScheduleCalculator:
    def __init__(self, repository: AHSPRepository) -> None:
        self.repository = repository
        self.m1_calc = DeterministicCalculator(repository)
        self.m2_calc = RAPCalculator(repository)

    def analyze(self, req: ScheduleAnalysisRequest) -> ScheduleAnalysisResponse:
        total_weeks = req.total_weeks

        m1_batch = self.m1_calc.calculate_batch(
            BatchCalculationRequest(
                project_name=req.project_name,
                region_id=req.region_id,
                items=req.items,
                overhead_pct=req.overhead_pct,
                ppn_pct=req.ppn_pct,
                price_overrides=req.price_overrides,
            )
        )
        m2_rap = self.m2_calc.analyze(
            RAPAnalysisRequest(
                project_name=req.project_name,
                region_id=req.region_id,
                items=req.items,
                overhead_pct=req.overhead_pct,
                ppn_pct=req.ppn_pct,
                price_overrides=req.price_overrides,
                default_material_waste_pct=req.default_material_waste_pct,
                rap_discount_pct=req.rap_discount_pct,
            )
        )

        # Compute exact RAP material vs labor+equipment factor relative to direct cost
        # so stage-level RAP outflows sum cleanly to m2_rap.rap_total_order
        total_direct = max(Decimal("0.01"), m1_batch.results[0].direct_cost * Decimal("0") + sum((r.direct_cost * r.volume for r in m1_batch.results), Decimal("0")))
        rap_mat_total = m2_rap.rap_bahan_order
        rap_le_total = round_money(m2_rap.rap_tenaga_order + m2_rap.rap_peralatan_order)

        # Group CalculationResult items into sequential stages
        grouped: dict[str, list[CalculationResult]] = {}
        for res in m1_batch.results:
            sid = map_item_to_stage(res.category, res.ahsp_name)
            grouped.setdefault(sid, []).append(res)

        override_map: dict[str, StageOverride] = {o.stage_id: o for o in req.stage_overrides}

        active_stage_ids = [sid for sid, *_ in STAGE_CATALOG if sid in grouped]
        total_rab_before_tax = m1_batch.total_before_tax

        # Preliminary stage raw direct material & labor/equip totals for proportional RAP split
        stage_direct_mat: dict[str, Decimal] = {}
        stage_direct_le: dict[str, Decimal] = {}
        for sid in active_stage_ids:
            mat_d = Decimal("0")
            le_d = Decimal("0")
            for r in grouped[sid]:
                mat_d += r.subtotal_bahan * r.volume
                le_d += (r.subtotal_tenaga + r.subtotal_peralatan) * r.volume
            stage_direct_mat[sid] = mat_d
            stage_direct_le[sid] = le_d

        sum_direct_mat = sum(stage_direct_mat.values(), Decimal("0"))
        sum_direct_le = sum(stage_direct_le.values(), Decimal("0"))

        # Allocate exact RAP material & labor+equip per stage with residual adjustment on largest stage
        stage_rap_mat: dict[str, Decimal] = {}
        stage_rap_le: dict[str, Decimal] = {}
        for sid in active_stage_ids:
            if sum_direct_mat > Decimal("0"):
                stage_rap_mat[sid] = round_money(rap_mat_total * (stage_direct_mat[sid] / sum_direct_mat))
            else:
                stage_rap_mat[sid] = Decimal("0.00")
            if sum_direct_le > Decimal("0"):
                stage_rap_le[sid] = round_money(rap_le_total * (stage_direct_le[sid] / sum_direct_le))
            else:
                stage_rap_le[sid] = Decimal("0.00")

        if active_stage_ids:
            max_mat_sid = max(active_stage_ids, key=lambda s: stage_direct_mat[s])
            diff_mat = round_money(rap_mat_total - sum(stage_rap_mat.values(), Decimal("0")))
            stage_rap_mat[max_mat_sid] = round_money(stage_rap_mat[max_mat_sid] + diff_mat)

            max_le_sid = max(active_stage_ids, key=lambda s: stage_direct_le[s])
            diff_le = round_money(rap_le_total - sum(stage_rap_le.values(), Decimal("0")))
            stage_rap_le[max_le_sid] = round_money(stage_rap_le[max_le_sid] + diff_le)

        # Build scheduled stages & weekly matrices
        stages_out: list[ScheduledStage] = []
        weekly_weight_raw = [Decimal("0")] * total_weeks
        weekly_rab_val = [Decimal("0.00")] * total_weeks
        weekly_cash_out_mat = [Decimal("0.00")] * total_weeks
        weekly_cash_out_le = [Decimal("0.00")] * total_weeks

        for sid in active_stage_ids:
            label, order, s_frac, e_frac = STAGE_META[sid]
            items_in_stage = grouped[sid]

            if sid in override_map:
                ov = override_map[sid]
                start_w = min(total_weeks, max(1, ov.start_week))
                dur_w = min(total_weeks - start_w + 1, max(1, ov.duration_weeks))
            else:
                start_w = max(1, min(total_weeks, int(math.floor(s_frac * total_weeks)) + 1))
                end_default = max(start_w, min(total_weeks, int(math.ceil(e_frac * total_weeks))))
                dur_w = max(1, end_default - start_w + 1)

            end_w = start_w + dur_w - 1
            stage_rab_cost = round_money(sum((r.total_before_tax for r in items_in_stage), Decimal("0")))
            stage_weight_pct = (
                round_money((stage_rab_cost / total_rab_before_tax) * HUNDRED)
                if total_rab_before_tax > Decimal("0")
                else Decimal("0.00")
            )

            sched_items = [
                ScheduledWorkItem(
                    ahsp_code=r.ahsp_code,
                    ahsp_name=r.ahsp_name,
                    category=r.category,
                    volume=r.volume,
                    unit=r.unit,
                    rab_cost=r.total_before_tax,
                    weight_pct=(
                        round_money((r.total_before_tax / total_rab_before_tax) * HUNDRED)
                        if total_rab_before_tax > Decimal("0")
                        else Decimal("0.00")
                    ),
                )
                for r in items_in_stage
            ]

            ratios = _bell_weights(dur_w)
            stage_weekly_weights = [Decimal("0.00")] * total_weeks
            stage_mat_shares = _distribute_amount(stage_rap_mat[sid], ratios)
            stage_le_shares = _distribute_amount(stage_rap_le[sid], ratios)
            stage_rab_shares = _distribute_amount(stage_rab_cost, ratios)

            for offset, ratio in enumerate(ratios):
                w_idx = (start_w - 1) + offset
                w_pct = round_money(stage_weight_pct * ratio)
                stage_weekly_weights[w_idx] = w_pct
                weekly_weight_raw[w_idx] = round_money(weekly_weight_raw[w_idx] + w_pct)
                weekly_rab_val[w_idx] = round_money(weekly_rab_val[w_idx] + stage_rab_shares[offset])

                # Material purchased `material_lead_weeks` earlier (clamped to week 1 -> idx 0)
                mat_idx = max(0, w_idx - req.material_lead_weeks)
                weekly_cash_out_mat[mat_idx] = round_money(
                    weekly_cash_out_mat[mat_idx] + stage_mat_shares[offset]
                )
                weekly_cash_out_le[w_idx] = round_money(
                    weekly_cash_out_le[w_idx] + stage_le_shares[offset]
                )

            stages_out.append(
                ScheduledStage(
                    stage_id=sid,
                    stage_label=label,
                    order=order,
                    start_week=start_w,
                    duration_weeks=dur_w,
                    end_week=end_w,
                    item_count=len(items_in_stage),
                    rab_cost=stage_rab_cost,
                    rap_material_cost=stage_rap_mat[sid],
                    rap_labor_equip_cost=stage_rap_le[sid],
                    weight_pct=stage_weight_pct,
                    items=sched_items,
                    weekly_weights=stage_weekly_weights,
                )
            )

        # Ensure exact 100.00% sum across all stages and weekly timeline
        sum_stage_weights = round_money(sum((s.weight_pct for s in stages_out), Decimal("0")))
        if stages_out and sum_stage_weights != HUNDRED and total_rab_before_tax > Decimal("0"):
            delta_sw = round_money(HUNDRED - sum_stage_weights)
            max_stage = max(stages_out, key=lambda s: s.rab_cost)
            max_stage.weight_pct = round_money(max_stage.weight_pct + delta_sw)

        sum_weekly_weights = round_money(sum(weekly_weight_raw, Decimal("0")))
        if weekly_weight_raw and sum_weekly_weights != HUNDRED and total_rab_before_tax > Decimal("0"):
            delta_ww = round_money(HUNDRED - sum_weekly_weights)
            peak_w_idx = max(range(total_weeks), key=lambda i: weekly_weight_raw[i])
            weekly_weight_raw[peak_w_idx] = round_money(weekly_weight_raw[peak_w_idx] + delta_ww)

        # Termin milestones
        termins = req.termin_schedule if req.termin_schedule else default_termins(total_weeks)
        cash_in_by_week = [Decimal("0.00")] * total_weeks
        termin_labels_by_week: dict[int, list[str]] = {}
        for tm in termins:
            w_clamped = min(total_weeks, max(1, tm.week))
            amount = round_money(total_rab_before_tax * (tm.pct_of_contract / HUNDRED))
            cash_in_by_week[w_clamped - 1] = round_money(cash_in_by_week[w_clamped - 1] + amount)
            termin_labels_by_week.setdefault(w_clamped, []).append(
                f"{tm.label} ({tm.pct_of_contract}%)"
            )

        # Assemble weekly timeline
        timeline: list[WeeklyCashflowPoint] = []
        cum_weight = Decimal("0.00")
        cum_cash = Decimal("0.00")
        peak_out = Decimal("0.00")
        peak_week = 1
        min_cash = Decimal("999999999999")
        min_cash_week = 1

        for idx in range(total_weeks):
            week_no = idx + 1
            w_pct = weekly_weight_raw[idx]
            cum_weight = round_money(cum_weight + w_pct)
            if week_no == total_weeks and total_rab_before_tax > Decimal("0"):
                cum_weight = HUNDRED

            c_in = cash_in_by_week[idx]
            c_mat = weekly_cash_out_mat[idx]
            c_le = weekly_cash_out_le[idx]
            c_out = round_money(c_mat + c_le)
            net = round_money(c_in - c_out)
            cum_cash = round_money(cum_cash + net)

            if c_out > peak_out:
                peak_out = c_out
                peak_week = week_no
            if cum_cash < min_cash:
                min_cash = cum_cash
                min_cash_week = week_no

            labels = termin_labels_by_week.get(week_no)
            timeline.append(
                WeeklyCashflowPoint(
                    week=week_no,
                    weekly_weight_pct=w_pct,
                    cumulative_weight_pct=cum_weight,
                    weekly_rab_value=weekly_rab_val[idx],
                    cash_in_termin=c_in,
                    termin_label=" + ".join(labels) if labels else None,
                    cash_out_material=c_mat,
                    cash_out_labor_equip=c_le,
                    total_cash_out=c_out,
                    net_cashflow=net,
                    cumulative_cashflow=cum_cash,
                )
            )

        if not timeline:
            min_cash = Decimal("0.00")

        working_capital = round_money(abs(min_cash)) if min_cash < Decimal("0") else Decimal("0.00")
        ending_balance = timeline[-1].cumulative_cashflow if timeline else Decimal("0.00")

        audit_log = [
            f"Durasi proyek: {total_weeks} minggu ({len(stages_out)} tahapan aktif), lead time belanja material {req.material_lead_weeks} minggu.",
            f"Nilai Kontrak RAB (Excl. PPN): {fmt_idr(total_rab_before_tax)} | Total Belanja RAP: {fmt_idr(m2_rap.rap_total_order)}.",
            f"Puncak belanja mingguan terjadi di Minggu {peak_week}: {fmt_idr(peak_out)}.",
            (
                f"Saldo kas minimum di Minggu {min_cash_week}: {fmt_idr(min_cash)} -> Modal kerja cadangan yang dibutuhkan: {fmt_idr(working_capital)}."
                if working_capital > Decimal("0")
                else f"Cashflow selalu positif sepanjang {total_weeks} minggu (modal kerja tambahan Rp 0,00)."
            ),
            f"Proyeksi saldo kas akhir di Minggu {total_weeks}: {fmt_idr(ending_balance)}.",
        ]

        return ScheduleAnalysisResponse(
            project_name=req.project_name,
            region_id=m1_batch.region_id,
            region_name=m1_batch.region_name,
            total_weeks=total_weeks,
            material_lead_weeks=req.material_lead_weeks,
            rab_before_tax=total_rab_before_tax,
            rab_grand_total=m1_batch.grand_total,
            rap_total_order=m2_rap.rap_total_order,
            stages=stages_out,
            termin_schedule=termins,
            weekly_timeline=timeline,
            peak_weekly_outflow=peak_out,
            peak_week=peak_week,
            min_cash_balance=min_cash,
            min_cash_week=min_cash_week,
            working_capital_needed=working_capital,
            ending_cash_balance=ending_balance,
            audit_log=audit_log,
            engine_metadata=EngineMetadata(),
        )
