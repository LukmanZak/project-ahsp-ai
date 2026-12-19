"""100% Deterministic Opname Progres Lapangan, EVM & Berita Acara Engine (Zero LLM Math).

Reuses Modul 3 `ScheduleCalculator` so planned weights and S-Curve match Modul 3
to the exact cent. All earned value indices (PV, EV, AC, SV, CV, SPI, CPI, EAC,
ETC, VAC, TCPI) and Berita Acara payment certificate deductions (DP, Retensi,
PPN) are calculated strictly using Python `decimal.Decimal`.
"""

from __future__ import annotations

import math
from decimal import ROUND_HALF_UP, Decimal

from app.core.database import AHSPRepository
from app.modules.m1_ahsp.calculator import fmt_idr, round_money
from app.modules.m1_ahsp.schemas import EngineMetadata
from app.modules.m3_schedule.calculator import ScheduleCalculator
from app.modules.m3_schedule.schemas import ScheduleAnalysisRequest
from app.modules.m4_opname.schemas import (
    BeritaAcaraBilling,
    EVMMetrics,
    ItemProgressEntry,
    OpnameAnalysisRequest,
    OpnameAnalysisResponse,
    OpnameItemLine,
    OpnameSimulatePresetRequest,
    OpnameSimulatePresetResponse,
    OpnameStageSummary,
    SCurveComparisonPoint,
)

HUNDRED = Decimal("100")
ZERO = Decimal("0.00")


def _clamp_pct(val: Decimal) -> Decimal:
    return round_money(max(Decimal("0"), min(HUNDRED, val)))


def _round_idx(val: Decimal) -> Decimal:
    return val.quantize(Decimal("0.001"), rounding=ROUND_HALF_UP)


def _stage_planned_pct(weekly_weights: list[Decimal], stage_weight_pct: Decimal, week: int, start_week: int, end_week: int) -> Decimal:
    if week >= end_week:
        return HUNDRED.quantize(Decimal("0.01"))
    if week < start_week:
        return ZERO
    if stage_weight_pct <= Decimal("0"):
        return HUNDRED.quantize(Decimal("0.01"))
    cum = sum(weekly_weights[:week], Decimal("0"))
    return _clamp_pct((cum / stage_weight_pct) * HUNDRED)


def _field_note_for(stage_id: str, preset: str, actual_pct: Decimal) -> str:
    if actual_pct <= Decimal("0"):
        return "Belum dimulai — menunggu tahapan sebelumnya."
    if actual_pct >= HUNDRED:
        if preset == "delayed_overbudget":
            return "Selesai 100%, terjadi lembur & selisih harga material."
        return "Selesai 100%, lulus ceklis mutu pengawas lapangan."
    notes_map: dict[str, dict[str, str]] = {
        "on_track": {
            "persiapan": "Bouwplank & pembersihan lahan sesuai gambar kerja.",
            "tanah": "Galian sesuai elevasi, buangan tanah sebagian terangkut.",
            "pondasi": "Pasangan batu kali & lantai kerja berjalan sesuai target.",
            "struktur": "Cor sebagian selesai, lulus uji slump 10 cm.",
            "dinding": "Pasangan dinding elevasi 1/2–3/4 tinggi, lurus waterpass.",
            "atap": "Fabrikasi & pemasangan rangka atap berjalan lancar.",
            "mep": "Sparing pipa & conduit tertanam sebelum plesteran.",
            "pintu_jendela": "Kusen terpasang sebagian, menunggu daun pintu.",
            "finishing": "Plesteran & acian berjalan rapi per zona ruangan.",
            "eksterior": "Area luar disiapkan untuk paving & drainase.",
        },
        "delayed_overbudget": {
            "persiapan": "Tertahan akses armada angkut material di lokasi.",
            "tanah": "Tergenang hujan 3 hari, perlu pompa dewatering tambahan.",
            "pondasi": "Pengiriman batu belah terlambat 4 hari dari vendor.",
            "struktur": "Antri besi ulir & lembur pengecoran malam.",
            "dinding": "Kekurangan tukang batu, produktivitas turun 20%.",
            "atap": "Revisi detail kemiringan kuda-kuda baja ringan.",
            "mep": "Material kabel/pipa naik harga di pasar lokal.",
            "pintu_jendela": "Menunggu pabrikasi profil kusen aluminium.",
            "finishing": "Area basah belum kering, acian tertunda.",
            "eksterior": "Tertunda menunggu pembongkaran perancah.",
        },
        "ahead_efficient": {
            "persiapan": "Mobilisasi cepat, selesai lebih awal dari rencana.",
            "tanah": "Cuaca cerah & alat bantu optimal, progres melampaui target.",
            "pondasi": "Pengiriman material tepat waktu, zero rework.",
            "struktur": "Bekisting knockdown efisien, hemat biaya sewa.",
            "dinding": "Tim borongan solid, hasil rapi di atas jadwal.",
            "atap": "Rangka pre-cut pabrikasi mempercepat pemasangan.",
            "mep": "Koordinasi jalur instalasi paralel bersama struktur.",
            "pintu_jendela": "Kusen & kaca terpasang lebih cepat, zero defect.",
            "finishing": "Pekerjaan paralel lantai & plafon berjalan efisien.",
            "eksterior": "Finishing eksterior cepat & hemat material.",
        },
    }
    return notes_map.get(preset, notes_map["on_track"]).get(
        stage_id, "Progres terverifikasi pengawas di lapangan."
    )


class OpnameEVMCalculator:
    def __init__(self, repository: AHSPRepository) -> None:
        self.repository = repository
        self.m3_calc = ScheduleCalculator(repository)

    def simulate_preset(self, req: OpnameSimulatePresetRequest) -> OpnameSimulatePresetResponse:
        sched = self.m3_calc.analyze(
            ScheduleAnalysisRequest(
                project_name=req.project_name,
                region_id=req.region_id,
                items=req.items,
                overhead_pct=req.overhead_pct,
                ppn_pct=req.ppn_pct,
                price_overrides=req.price_overrides,
                total_weeks=req.total_weeks,
                stage_overrides=req.stage_overrides,
                default_material_waste_pct=req.default_material_waste_pct,
                rap_discount_pct=req.rap_discount_pct,
                material_lead_weeks=req.material_lead_weeks,
            )
        )
        eff_week = min(req.report_week, sched.total_weeks)
        prev_week = max(0, eff_week - 2)

        if req.preset == "on_track":
            progress_mult = Decimal("0.98")
            cost_mult = Decimal("1.00")
            preset_label = "Sesuai Jadwal"
            summary_note = (
                f"Simulasi realistis Minggu {eff_week}: fisik mendekati rencana "
                "(SPI ~0.98) dan biaya terkendali sesuai anggaran (CPI ~1.00)."
            )
        elif req.preset == "delayed_overbudget":
            progress_mult = Decimal("0.78")
            cost_mult = Decimal("1.16")
            preset_label = "Terlambat & Over-Budget"
            summary_note = (
                f"Simulasi krisis Minggu {eff_week}: deviasi fisik negatif (risiko SCM) "
                "dan pembengkakan biaya lembur/material (CPI < 0.90)."
            )
        else:
            progress_mult = Decimal("1.12")
            cost_mult = Decimal("0.92")
            preset_label = "Cepat & Hemat"
            summary_note = (
                f"Simulasi unggul Minggu {eff_week}: pekerjaan lebih cepat dari rencana "
                "(SPI > 1.05) dengan efisiensi biaya lapangan (CPI > 1.05)."
            )

        entries: list[ItemProgressEntry] = []
        total_ev = Decimal("0.00")

        for st in sched.stages:
            planned_now = _stage_planned_pct(
                st.weekly_weights, st.weight_pct, eff_week, st.start_week, st.end_week
            )
            planned_prev = (
                _stage_planned_pct(
                    st.weekly_weights, st.weight_pct, prev_week, st.start_week, st.end_week
                )
                if prev_week > 0
                else ZERO
            )
            for idx, it in enumerate(st.items):
                # Slight deterministic variation per item so table looks organic
                item_jitter = Decimal(str((idx % 3 - 1) * 0.03))
                if planned_now <= Decimal("0"):
                    act_pct = ZERO
                elif planned_now >= HUNDRED and req.preset != "delayed_overbudget":
                    act_pct = HUNDRED.quantize(Decimal("0.01"))
                else:
                    act_pct = _clamp_pct(planned_now * (progress_mult + item_jitter))

                prev_pct = _clamp_pct(min(act_pct, planned_prev * progress_mult * Decimal("0.92")))
                if act_pct > Decimal("0") and prev_pct == act_pct and eff_week > 1:
                    prev_pct = _clamp_pct(act_pct - Decimal("8.00"))

                total_ev += round_money(it.rab_cost * (act_pct / HUNDRED))

                photo_tag = (
                    f"OPN_M{eff_week:02d}_{st.stage_id.upper()}.jpg"
                    if act_pct > Decimal("0")
                    else ""
                )
                entries.append(
                    ItemProgressEntry(
                        ahsp_code=it.ahsp_code,
                        prev_pct=prev_pct,
                        actual_pct=act_pct,
                        field_note=_field_note_for(st.stage_id, req.preset, act_pct),
                        photo_label=photo_tag,
                    )
                )

        # Simulated actual cost relative to EV (so CPI ~= 1 / cost_mult)
        simulated_ac = round_money(total_ev * cost_mult) if total_ev > Decimal("0") else ZERO
        period_no = max(1, math.ceil(eff_week / 4))

        return OpnameSimulatePresetResponse(
            report_week=eff_week,
            period_no=period_no,
            preset=req.preset,
            preset_label=preset_label,
            summary_note=summary_note,
            progress_entries=entries,
            actual_cost_spent=simulated_ac,
        )

    def analyze(self, req: OpnameAnalysisRequest) -> OpnameAnalysisResponse:
        sched = self.m3_calc.analyze(
            ScheduleAnalysisRequest(
                project_name=req.project_name,
                region_id=req.region_id,
                items=req.items,
                overhead_pct=req.overhead_pct,
                ppn_pct=req.ppn_pct,
                price_overrides=req.price_overrides,
                total_weeks=req.total_weeks,
                stage_overrides=req.stage_overrides,
                termin_schedule=req.termin_schedule,
                default_material_waste_pct=req.default_material_waste_pct,
                rap_discount_pct=req.rap_discount_pct,
                material_lead_weeks=req.material_lead_weeks,
            )
        )

        eff_week = min(req.report_week, sched.total_weeks)
        bac = sched.rab_before_tax
        rap_bac = sched.rap_total_order
        rap_ratio = (rap_bac / bac) if bac > Decimal("0") else Decimal("1")

        entry_map: dict[str, ItemProgressEntry] = {
            e.ahsp_code.strip().upper(): e for e in req.progress_entries
        }

        # First pass: compute per-item planned, prev, actual, PV, EV, prev_EV
        item_lines: list[OpnameItemLine] = []
        raw_items_meta: list[dict] = []

        for st in sched.stages:
            st_planned = _stage_planned_pct(
                st.weekly_weights, st.weight_pct, eff_week, st.start_week, st.end_week
            )
            for it in st.items:
                entry = entry_map.get(it.ahsp_code.strip().upper())
                actual_pct = _clamp_pct(entry.actual_pct) if entry else ZERO
                prev_pct = _clamp_pct(entry.prev_pct) if entry else ZERO
                if prev_pct > actual_pct:
                    prev_pct = actual_pct
                delta_pct = round_money(actual_pct - prev_pct)
                deviation_pct = round_money(actual_pct - st_planned)

                pv_val = round_money(it.rab_cost * (st_planned / HUNDRED))
                ev_val = round_money(it.rab_cost * (actual_pct / HUNDRED))
                prev_ev_val = round_money(it.rab_cost * (prev_pct / HUNDRED))

                raw_items_meta.append(
                    {
                        "stage": st,
                        "item": it,
                        "planned_pct": st_planned,
                        "prev_pct": prev_pct,
                        "actual_pct": actual_pct,
                        "delta_pct": delta_pct,
                        "deviation_pct": deviation_pct,
                        "pv_val": pv_val,
                        "ev_val": ev_val,
                        "prev_ev_val": prev_ev_val,
                        "ac_override": entry.actual_cost_override if entry else None,
                        "field_note": entry.field_note if entry else "",
                        "photo_label": entry.photo_label if entry else "",
                    }
                )

        # Allocate AC deterministically across items
        has_any_override = any(m["ac_override"] is not None for m in raw_items_meta)
        ac_mode_note: str
        if has_any_override:
            for m in raw_items_meta:
                if m["ac_override"] is not None:
                    m["ac_val"] = round_money(m["ac_override"])
                    m["is_ac_overridden"] = True
                else:
                    m["ac_val"] = round_money(m["ev_val"] * rap_ratio)
                    m["is_ac_overridden"] = False
            ac_mode_note = "AC dihitung dari override biaya aktual per item (sisa proporsional RAP)."
        elif req.actual_cost_spent is not None and raw_items_meta:
            target_ac = round_money(req.actual_cost_spent)
            total_ev_base = sum((m["ev_val"] for m in raw_items_meta), Decimal("0"))
            total_rab_base = sum((m["item"].rab_cost for m in raw_items_meta), Decimal("0"))
            use_ev = total_ev_base > Decimal("0")
            denom = total_ev_base if use_ev else max(Decimal("0.01"), total_rab_base)

            allocated = ZERO
            for m in raw_items_meta:
                basis = m["ev_val"] if use_ev else m["item"].rab_cost
                share = round_money(target_ac * (basis / denom))
                m["ac_val"] = share
                m["is_ac_overridden"] = False
                allocated += share

            diff = round_money(target_ac - allocated)
            if diff != Decimal("0"):
                largest = max(
                    raw_items_meta,
                    key=lambda m: m["ev_val"] if use_ev else m["item"].rab_cost,
                )
                largest["ac_val"] = round_money(largest["ac_val"] + diff)
            ac_mode_note = f"Total AC {fmt_idr(target_ac)} dialokasikan proporsional ke tiap item."
        else:
            for m in raw_items_meta:
                m["ac_val"] = round_money(m["ev_val"] * rap_ratio)
                m["is_ac_overridden"] = False
            ac_mode_note = (
                "AC tidak diisi manual -> memakai baseline RAP proporsional terhadap EV."
            )

        # Build item lines & stage summaries
        stage_buckets: dict[str, list[dict]] = {}
        for m in raw_items_meta:
            it = m["item"]
            st = m["stage"]
            item_lines.append(
                OpnameItemLine(
                    ahsp_code=it.ahsp_code,
                    ahsp_name=it.ahsp_name,
                    category=it.category,
                    stage_id=st.stage_id,
                    stage_label=st.stage_label,
                    volume=it.volume,
                    unit=it.unit,
                    rab_cost=it.rab_cost,
                    weight_pct=it.weight_pct,
                    planned_pct=m["planned_pct"],
                    prev_pct=m["prev_pct"],
                    actual_pct=m["actual_pct"],
                    delta_pct=m["delta_pct"],
                    deviation_pct=m["deviation_pct"],
                    pv_value=m["pv_val"],
                    prev_ev_value=m["prev_ev_val"],
                    ev_value=m["ev_val"],
                    ac_value=m["ac_val"],
                    is_ac_overridden=m["is_ac_overridden"],
                    field_note=m["field_note"],
                    photo_label=m["photo_label"],
                )
            )
            stage_buckets.setdefault(st.stage_id, []).append(m)

        stage_summaries: list[OpnameStageSummary] = []
        for st in sched.stages:
            rows = stage_buckets.get(st.stage_id, [])
            st_pv = round_money(sum((r["pv_val"] for r in rows), Decimal("0")))
            st_ev = round_money(sum((r["ev_val"] for r in rows), Decimal("0")))
            st_ac = round_money(sum((r["ac_val"] for r in rows), Decimal("0")))
            st_plan_pct = _clamp_pct((st_pv / st.rab_cost) * HUNDRED) if st.rab_cost > Decimal("0") else ZERO
            st_act_pct = _clamp_pct((st_ev / st.rab_cost) * HUNDRED) if st.rab_cost > Decimal("0") else ZERO
            stage_summaries.append(
                OpnameStageSummary(
                    stage_id=st.stage_id,
                    stage_label=st.stage_label,
                    start_week=st.start_week,
                    end_week=st.end_week,
                    rab_cost=st.rab_cost,
                    weight_pct=st.weight_pct,
                    planned_pct=st_plan_pct,
                    actual_pct=st_act_pct,
                    deviation_pct=round_money(st_act_pct - st_plan_pct),
                    pv_value=st_pv,
                    ev_value=st_ev,
                    ac_value=st_ac,
                )
            )

        # Aggregate EVM metrics
        pv = round_money(sum((x.pv_value for x in item_lines), Decimal("0")))
        ev = round_money(sum((x.ev_value for x in item_lines), Decimal("0")))
        ac = round_money(sum((x.ac_value for x in item_lines), Decimal("0")))
        prev_ev_total = round_money(sum((x.prev_ev_value for x in item_lines), Decimal("0")))

        planned_pct = _clamp_pct((pv / bac) * HUNDRED) if bac > Decimal("0") else ZERO
        actual_pct = _clamp_pct((ev / bac) * HUNDRED) if bac > Decimal("0") else ZERO
        progress_dev = round_money(actual_pct - planned_pct)

        sv = round_money(ev - pv)
        cv = round_money(ev - ac)
        spi = _round_idx(ev / pv) if pv > Decimal("0") else Decimal("1.000")
        cpi = _round_idx(ev / ac) if ac > Decimal("0") else Decimal("1.000")

        eac = round_money(bac / cpi) if cpi > Decimal("0") else bac
        etc = max(ZERO, round_money(eac - ac))
        vac = round_money(bac - eac)
        tcpi = (
            _round_idx((bac - ev) / (bac - ac))
            if (bac - ac) > Decimal("0")
            else Decimal("0.000")
        )
        forecast_weeks = (
            max(eff_week, int(math.ceil(float(sched.total_weeks) / float(spi))))
            if spi > Decimal("0.1")
            else sched.total_weeks * 2
        )

        if spi >= Decimal("1.03"):
            schedule_status = "Lebih Cepat"
        elif spi >= Decimal("0.95"):
            schedule_status = "Sesuai Jadwal"
        elif spi >= Decimal("0.85"):
            schedule_status = "Perlu Perhatian"
        else:
            schedule_status = "Terlambat Kritis"

        if cpi >= Decimal("1.03"):
            cost_status = "Hemat Biaya"
        elif cpi >= Decimal("0.97"):
            cost_status = "Sesuai Anggaran"
        elif cpi >= Decimal("0.90"):
            cost_status = "Over-Budget"
        else:
            cost_status = "Kritis Biaya"

        evm = EVMMetrics(
            bac=bac,
            rap_bac=rap_bac,
            pv=pv,
            ev=ev,
            ac=ac,
            planned_pct=planned_pct,
            actual_pct=actual_pct,
            progress_deviation_pct=progress_dev,
            sv=sv,
            cv=cv,
            spi=spi,
            cpi=cpi,
            eac=eac,
            etc=etc,
            vac=vac,
            tcpi=tcpi,
            forecast_completion_weeks=forecast_weeks,
            schedule_status=schedule_status,
            cost_status=cost_status,
        )

        # Berita Acara Pembayaran / Tagihan Termin
        period_gross = max(ZERO, round_money(ev - prev_ev_total))
        dp_deduction = round_money(period_gross * (req.dp_pct / HUNDRED))
        retention_amt = round_money(period_gross * (req.retention_pct / HUNDRED))
        net_before_ppn = max(ZERO, round_money(period_gross - dp_deduction - retention_amt))
        ppn_amt = round_money(net_before_ppn * (req.ppn_pct / HUNDRED))
        total_payable = round_money(net_before_ppn + ppn_amt)

        billing = BeritaAcaraBilling(
            period_no=req.period_no,
            report_week=eff_week,
            cumulative_gross_value=ev,
            previous_gross_value=prev_ev_total,
            period_gross_value=period_gross,
            dp_pct=round_money(req.dp_pct),
            dp_deduction_amount=dp_deduction,
            retention_pct=round_money(req.retention_pct),
            retention_amount=retention_amt,
            net_billable_before_ppn=net_before_ppn,
            ppn_pct=round_money(req.ppn_pct),
            ppn_amount=ppn_amt,
            total_payable_this_period=total_payable,
        )

        # S-Curve comparison series aligned to M3 weekly_timeline
        planned_at_report = (
            sched.weekly_timeline[eff_week - 1].cumulative_weight_pct
            if eff_week >= 1 and sched.weekly_timeline
            else Decimal("0.00")
        )
        s_curve: list[SCurveComparisonPoint] = []
        for pt in sched.weekly_timeline:
            pv_cum = round_money(bac * (pt.cumulative_weight_pct / HUNDRED))
            if pt.week < eff_week:
                shape_ratio = (
                    (pt.cumulative_weight_pct / planned_at_report)
                    if planned_at_report > Decimal("0")
                    else Decimal(pt.week) / Decimal(max(1, eff_week))
                )
                act_pct_w = _clamp_pct(actual_pct * shape_ratio)
                ev_cum_w = round_money(ev * shape_ratio)
                ac_cum_w = round_money(ac * shape_ratio)
                s_curve.append(
                    SCurveComparisonPoint(
                        week=pt.week,
                        planned_weekly_pct=pt.weekly_weight_pct,
                        planned_cum_pct=pt.cumulative_weight_pct,
                        pv_cum=pv_cum,
                        actual_cum_pct=act_pct_w,
                        ev_cum=ev_cum_w,
                        ac_cum=ac_cum_w,
                    )
                )
            elif pt.week == eff_week:
                s_curve.append(
                    SCurveComparisonPoint(
                        week=pt.week,
                        planned_weekly_pct=pt.weekly_weight_pct,
                        planned_cum_pct=pt.cumulative_weight_pct,
                        pv_cum=pv_cum,
                        actual_cum_pct=actual_pct,
                        ev_cum=ev,
                        ac_cum=ac,
                    )
                )
            else:
                s_curve.append(
                    SCurveComparisonPoint(
                        week=pt.week,
                        planned_weekly_pct=pt.weekly_weight_pct,
                        planned_cum_pct=pt.cumulative_weight_pct,
                        pv_cum=pv_cum,
                        actual_cum_pct=None,
                        ev_cum=None,
                        ac_cum=None,
                    )
                )

        # Engineering & PUPR contractual alerts
        alerts: list[str] = []
        if progress_dev <= Decimal("-10.00"):
            alerts.append(
                f"PERINGATAN SCM (Show Cause Meeting): Deviasi fisik {progress_dev}% "
                "(<= -10.00%) — wajib rapat pembuktian & rencana percepatan sesuai standar PUPR."
            )
        elif progress_dev <= Decimal("-5.00"):
            alerts.append(
                f"Deviasi jadwal {progress_dev}%: pantau produktivitas tenaga kerja dan ketersediaan material."
            )
        if spi < Decimal("0.90"):
            alerts.append(
                f"Indeks Jadwal SPI = {spi} (< 0.90): estimasi selesai mundur ke Minggu {forecast_weeks} "
                f"(dari rencana {sched.total_weeks} minggu)."
            )
        if cpi < Decimal("0.95"):
            alerts.append(
                f"Indeks Biaya CPI = {cpi} (< 0.95): proyeksi biaya akhir (EAC) membengkak menjadi "
                f"{fmt_idr(eac)} (defisit VAC {fmt_idr(vac)})."
            )
        if vac < Decimal("0"):
            alerts.append(
                f"Proyeksi selisih biaya akhir negatif (VAC = {fmt_idr(vac)}): "
                f"diperlukan efisiensi TCPI = {tcpi} untuk selesai sesuai BAC."
            )
        if not alerts:
            alerts.append(
                f"Kinerja proyek sehat di Minggu {eff_week}: SPI {spi} ({schedule_status}) & "
                f"CPI {cpi} ({cost_status})."
            )

        audit_log = [
            f"Laporan Opname MC-{req.period_no:02d} pada Minggu {eff_week} dari {sched.total_weeks} minggu.",
            f"BAC (Kontrak Excl. PPN): {fmt_idr(bac)} | RAP Baseline: {fmt_idr(rap_bac)}.",
            f"PV = {fmt_idr(pv)} ({planned_pct}%) | EV = {fmt_idr(ev)} ({actual_pct}%) | AC = {fmt_idr(ac)}.",
            ac_mode_note,
            f"SV = EV - PV = {fmt_idr(sv)} | CV = EV - AC = {fmt_idr(cv)}.",
            f"SPI = EV/PV = {spi} | CPI = EV/AC = {cpi} | EAC = BAC/CPI = {fmt_idr(eac)} | VAC = {fmt_idr(vac)}.",
            (
                f"Berita Acara: Bruto periode ini {fmt_idr(period_gross)} "
                f"- DP ({req.dp_pct}%) {fmt_idr(dp_deduction)} "
                f"- Retensi ({req.retention_pct}%) {fmt_idr(retention_amt)} "
                f"+ PPN ({req.ppn_pct}%) {fmt_idr(ppn_amt)} = {fmt_idr(total_payable)}."
            ),
        ]

        return OpnameAnalysisResponse(
            project_name=req.project_name,
            region_id=sched.region_id,
            region_name=sched.region_name,
            total_weeks=sched.total_weeks,
            report_week=eff_week,
            period_no=req.period_no,
            evm=evm,
            billing=billing,
            stages=stage_summaries,
            item_lines=item_lines,
            s_curve_comparison=s_curve,
            alerts=alerts,
            audit_log=audit_log,
            engine_metadata=EngineMetadata(formula_version="AHSP-PUPR-OPNAME-EVM-v1"),
        )
