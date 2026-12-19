"""Deterministic PDF Exporter for Modul 3 (Jadwal Kerja / Gantt, Kurva-S & Cashflow).

Generates a crisp A4 Landscape engineering schedule document using `fpdf2`,
including a vector-drawn Gantt chart overlaid with the cumulative S-Curve polyline,
stage breakdown table, weekly cashflow table, audit notes, and signature block.
"""

from __future__ import annotations

from datetime import datetime, timedelta, timezone
from decimal import Decimal

from fpdf import FPDF

from app.modules.m1_ahsp.calculator import fmt_idr
from app.modules.m1_ahsp.pdf_exporter import _latin1_safe
from app.modules.m3_schedule.schemas import ScheduleAnalysisResponse


class _SchedulePDF(FPDF):
    def __init__(self, doc_no: str, company_name: str) -> None:
        super().__init__(orientation="L", unit="mm", format="A4")
        self.doc_no = _latin1_safe(doc_no)
        self.company_name = _latin1_safe(company_name)
        self.set_auto_page_break(auto=True, margin=14)

    def footer(self) -> None:
        self.set_y(-10.5)
        self.set_draw_color(226, 232, 240)
        self.line(12, self.get_y(), 285, self.get_y())
        self.ln(1.5)
        self.set_font("Helvetica", "", 7.5)
        self.set_text_color(100, 116, 139)
        self.cell(
            180,
            4.5,
            _latin1_safe(
                f"{self.company_name} | {self.doc_no} | Modul 3 Kurva-S & Cashflow (Zero LLM Math)"
            ),
            align="L",
        )
        self.cell(0, 4.5, f"Halaman {self.page_no()}/{{nb}}", align="R")


def _compact_idr(value: Decimal) -> str:
    abs_v = abs(value)
    sign = "-" if value < 0 else ""
    if abs_v >= Decimal("1000000000"):
        return f"{sign}{float(abs_v / Decimal('1000000000')):.2f} M"
    if abs_v >= Decimal("1000000"):
        return f"{sign}{float(abs_v / Decimal('1000000')):.1f} jt"
    if abs_v >= Decimal("1000"):
        return f"{sign}{int(round(float(abs_v / Decimal('1000'))))} rb"
    return f"{sign}{int(round(float(abs_v)))}"


def _draw_gantt_kurvas_chart(
    pdf: FPDF,
    sched: ScheduleAnalysisResponse,
    x: float,
    y: float,
    w: float,
    h: float,
) -> None:
    """Draws a crisp vector Gantt chart overlaid with the 0%-100% cumulative Kurva-S."""
    label_w = 60.0
    right_axis_w = 12.0
    header_h = 6.5
    footer_label_h = 5.5
    plot_x = x + label_w
    plot_w = w - label_w - right_axis_w
    plot_y = y + header_h
    plot_h = h - header_h - footer_label_h

    n_weeks = max(1, sched.total_weeks)
    col_w = plot_w / n_weeks

    # Outer frame
    pdf.set_fill_color(255, 255, 255)
    pdf.set_draw_color(203, 213, 225)
    pdf.set_line_width(0.25)
    pdf.rect(x, y, w, h, style="FD")

    # Header bar
    pdf.set_fill_color(15, 17, 21)
    pdf.rect(x, y, w, header_h, style="F")
    pdf.set_xy(x + 2, y + 1.1)
    pdf.set_font("Helvetica", "B", 7.2)
    pdf.set_text_color(255, 255, 255)
    pdf.cell(label_w - 3, 4.3, "TAHAPAN PEKERJAAN (GANTT)", align="L")

    # Week header labels
    step_label = 1 if n_weeks <= 20 else (2 if n_weeks <= 36 else 4)
    pdf.set_font("Helvetica", "B", 6.2)
    for wk in range(1, n_weeks + 1):
        wx = plot_x + (wk - 1) * col_w
        if wk == 1 or wk == n_weeks or (wk - 1) % step_label == 0:
            pdf.set_xy(wx, y + 1.2)
            pdf.cell(col_w, 4.1, f"M{wk}", align="C")

    pdf.set_xy(plot_x + plot_w, y + 1.2)
    pdf.cell(right_axis_w, 4.1, "% Kum", align="C")

    # Horizontal percentage gridlines (0, 25, 50, 75, 100%)
    pdf.set_draw_color(226, 232, 240)
    pdf.set_line_width(0.18)
    for pct in (0, 25, 50, 75, 100):
        gy = plot_y + plot_h * (1.0 - pct / 100.0)
        pdf.line(plot_x, gy, plot_x + plot_w, gy)
        pdf.set_xy(plot_x + plot_w + 0.5, gy - 1.8)
        pdf.set_font("Helvetica", "", 5.8)
        pdf.set_text_color(100, 116, 139)
        pdf.cell(right_axis_w - 1, 3.6, f"{pct}%", align="L")

    # Vertical week gridlines
    pdf.set_draw_color(238, 242, 246)
    for wk in range(n_weeks + 1):
        wx = plot_x + wk * col_w
        pdf.line(wx, plot_y, wx, plot_y + plot_h)

    # Gantt stage rows
    stages = sched.stages
    n_stages = max(1, len(stages))
    row_h = plot_h / n_stages

    for idx, st in enumerate(stages):
        ry = plot_y + idx * row_h
        if idx % 2 == 1:
            pdf.set_fill_color(248, 250, 252)
            pdf.rect(x + 0.2, ry, label_w - 0.2, row_h, style="F")

        # Subtle row separator
        pdf.set_draw_color(241, 245, 249)
        pdf.set_line_width(0.15)
        pdf.line(x, ry + row_h, plot_x, ry + row_h)

        # Label + weight
        pdf.set_xy(x + 2, ry + max(0.3, (row_h - 3.6) / 2))
        pdf.set_font("Helvetica", "", 6.3)
        pdf.set_text_color(30, 41, 59)
        lbl = f"{st.order}. {st.stage_label}"
        pdf.cell(label_w - 15, 3.6, _latin1_safe(lbl[:28]), align="L")
        pdf.set_font("Helvetica", "B", 6.0)
        pdf.set_text_color(100, 116, 139)
        pdf.cell(12, 3.6, f"{st.weight_pct:.1f}%", align="R")

        # Gantt bar
        bar_x = plot_x + (st.start_week - 1) * col_w + 0.4
        bar_w = max(1.2, st.duration_weeks * col_w - 0.8)
        bar_h = min(4.2, max(2.0, row_h * 0.56))
        bar_y = ry + (row_h - bar_h) / 2
        pdf.set_fill_color(148, 163, 184)
        pdf.set_draw_color(100, 116, 139)
        pdf.set_line_width(0.12)
        pdf.rect(bar_x, bar_y, bar_w, bar_h, style="FD")

    # Separator between label column and chart plot
    pdf.set_draw_color(203, 213, 225)
    pdf.set_line_width(0.25)
    pdf.line(plot_x, y + header_h, plot_x, plot_y + plot_h)

    # Plot cumulative Kurva-S polyline
    points: list[tuple[float, float, Decimal]] = [
        (plot_x, plot_y + plot_h, Decimal("0.00"))
    ]
    for pt in sched.weekly_timeline:
        px = plot_x + pt.week * col_w
        pct_f = min(100.0, max(0.0, float(pt.cumulative_weight_pct)))
        py = plot_y + plot_h * (1.0 - pct_f / 100.0)
        points.append((px, py, pt.cumulative_weight_pct))

    pdf.set_draw_color(37, 99, 235)
    pdf.set_line_width(0.75)
    for i in range(len(points) - 1):
        pdf.line(points[i][0], points[i][1], points[i + 1][0], points[i + 1][1])

    # Dots and percentage labels on S-curve
    pdf.set_fill_color(37, 99, 235)
    pdf.set_draw_color(255, 255, 255)
    pdf.set_line_width(0.2)
    label_every = 1 if n_weeks <= 14 else (2 if n_weeks <= 28 else 4)
    for idx, (px, py, pct) in enumerate(points[1:], start=1):
        pdf.circle(px - 0.8, py - 0.8, 1.6, style="FD")
        if idx == n_weeks or idx % label_every == 0:
            pdf.set_font("Helvetica", "B", 5.5)
            pdf.set_text_color(37, 99, 235)
            ly = py - 4.0 if pct < Decimal("92") else py + 1.4
            lx = min(plot_x + plot_w - 8.5, max(plot_x + 0.5, px - 4.5))
            pdf.set_xy(lx, ly)
            pdf.cell(9, 3.0, f"{float(pct):.0f}%", align="C")

    # Legend row inside footer strip
    fy = plot_y + plot_h + 1.0
    pdf.set_fill_color(148, 163, 184)
    pdf.rect(x + 3, fy + 1.0, 6, 2.2, style="F")
    pdf.set_xy(x + 10.5, fy)
    pdf.set_font("Helvetica", "", 6.0)
    pdf.set_text_color(71, 85, 105)
    pdf.cell(40, 4, "Durasi Tahapan (Gantt)", align="L")

    pdf.set_draw_color(37, 99, 235)
    pdf.set_line_width(0.75)
    pdf.line(x + 52, fy + 2.1, x + 59, fy + 2.1)
    pdf.set_xy(x + 61, fy)
    pdf.cell(65, 4, "Kurva-S Rencana Kumulatif (Bobot 100.00%)", align="L")

    # Bottom week labels
    pdf.set_font("Helvetica", "", 5.8)
    pdf.set_text_color(100, 116, 139)
    for wk in range(1, n_weeks + 1):
        if wk == 1 or wk == n_weeks or (wk - 1) % step_label == 0:
            wx = plot_x + (wk - 1) * col_w
            pdf.set_xy(wx, fy)
            pdf.cell(col_w, 4, f"Mg {wk}", align="C")


def build_schedule_pdf(
    sched: ScheduleAnalysisResponse,
    company_name: str = "PT Konstruksi Presisi Nusantara",
    client_name: str = "Pemilik Proyek",
    project_manager: str = "Ir. Budi Santoso",
    notes: str = "",
) -> bytes:
    """Builds a crisp A4 Landscape Gantt, Kurva-S & Cashflow PDF."""
    now_wib = datetime.now(timezone(timedelta(hours=7)))
    date_str = now_wib.strftime("%d %b %Y")
    doc_no = f"KS/{now_wib.strftime('%Y%m%d')}/{abs(hash(sched.project_name)) % 9000 + 1000}"

    pdf = _SchedulePDF(doc_no=doc_no, company_name=company_name)
    pdf.alias_nb_pages()

    # ==================== PAGE 1: GANTT + KURVA-S + STAGE TABLE ====================
    pdf.add_page()

    # Header bar
    pdf.set_fill_color(15, 17, 21)
    pdf.rect(12, 10, 8, 8, style="F")
    pdf.set_fill_color(37, 99, 235)
    pdf.rect(12, 10, 3, 8, style="F")

    pdf.set_xy(23, 9.5)
    pdf.set_font("Helvetica", "B", 13.5)
    pdf.set_text_color(15, 17, 21)
    pdf.cell(145, 5.8, _latin1_safe(company_name), ln=0)

    pdf.set_font("Helvetica", "B", 12)
    pdf.set_text_color(37, 99, 235)
    pdf.cell(0, 5.8, "JADWAL KERJA (GANTT) & KURVA-S", align="R", ln=1)

    pdf.set_x(23)
    pdf.set_font("Helvetica", "", 8.0)
    pdf.set_text_color(100, 116, 139)
    pdf.cell(
        145,
        4.2,
        _latin1_safe(
            f"Proyek: {sched.project_name[:58]} | Klien: {client_name[:32]} | Lokasi: {sched.region_name}"
        ),
        ln=0,
    )
    pdf.cell(0, 4.2, _latin1_safe(f"No: {doc_no} | Tgl: {date_str}"), align="R", ln=1)

    pdf.ln(2.5)
    pdf.set_draw_color(226, 232, 240)
    pdf.line(12, pdf.get_y(), 285, pdf.get_y())
    pdf.ln(3)

    # 5 KPI Cards (total 273 mm with 4 gaps of 3 mm -> 52.2 mm each)
    kpis = [
        ("KONTRAK RAB (EXCL.)", fmt_idr(sched.rab_before_tax), f"Incl. PPN: {_compact_idr(sched.rab_grand_total)}", (15, 17, 21)),
        ("TOTAL BELANJA RAP", fmt_idr(sched.rap_total_order), "Material + Upah + Alat", (15, 17, 21)),
        ("DURASI & LEAD MATERIAL", f"{sched.total_weeks} Minggu", f"Lead belanja: {sched.material_lead_weeks} minggu", (37, 99, 235)),
        ("PUNCAK BELANJA MINGGUAN", fmt_idr(sched.peak_weekly_outflow), f"Terjadi di Minggu {sched.peak_week}", (15, 17, 21)),
        (
            "MODAL KERJA MINIMUM",
            fmt_idr(sched.working_capital_needed),
            f"Saldo min Mg {sched.min_cash_week}: {_compact_idr(sched.min_cash_balance)}",
            (180, 83, 9) if sched.working_capital_needed > Decimal("0") else (21, 128, 61),
        ),
    ]
    kpi_y = pdf.get_y()
    kpi_w = 52.2
    gap = 3.0
    for i, (title, val, sub, val_rgb) in enumerate(kpis):
        kx = 12 + i * (kpi_w + gap)
        pdf.set_fill_color(248, 250, 252)
        pdf.set_draw_color(226, 232, 240)
        pdf.set_line_width(0.2)
        pdf.rect(kx, kpi_y, kpi_w, 16.5, style="FD")
        pdf.set_xy(kx + 2.5, kpi_y + 1.8)
        pdf.set_font("Helvetica", "B", 6.2)
        pdf.set_text_color(100, 116, 139)
        pdf.cell(kpi_w - 5, 3.2, _latin1_safe(title), ln=1)
        pdf.set_x(kx + 2.5)
        pdf.set_font("Helvetica", "B", 9.3)
        pdf.set_text_color(*val_rgb)
        pdf.cell(kpi_w - 5, 5.5, _latin1_safe(val), ln=1)
        pdf.set_x(kx + 2.5)
        pdf.set_font("Helvetica", "", 6.2)
        pdf.set_text_color(100, 116, 139)
        pdf.cell(kpi_w - 5, 3.5, _latin1_safe(sub), ln=1)

    pdf.set_y(kpi_y + 20)

    # Vector Gantt + Kurva-S chart
    chart_h = 74.0
    _draw_gantt_kurvas_chart(pdf, sched, x=12, y=pdf.get_y(), w=273, h=chart_h)
    pdf.set_y(pdf.get_y() + chart_h + 4.5)

    # Compact Stage Breakdown Table (273 mm)
    st_cols = [10, 78, 28, 22, 45, 45, 45]
    st_headers = [
        "No",
        "Tahapan Pekerjaan",
        "Jadwal (Mg)",
        "Bobot %",
        "Nilai RAB (Excl.)",
        "RAP Material",
        "RAP Tenaga & Alat",
    ]
    st_aligns = ["C", "L", "C", "R", "R", "R", "R"]

    def _draw_stage_hdr() -> None:
        pdf.set_fill_color(15, 17, 21)
        pdf.set_text_color(255, 255, 255)
        pdf.set_font("Helvetica", "B", 7.3)
        for cw, ch, al in zip(st_cols, st_headers, st_aligns):
            pdf.cell(cw, 6.0, ch, align=al, fill=True)
        pdf.ln()

    _draw_stage_hdr()
    sum_w = Decimal("0.00")
    sum_rab = Decimal("0.00")
    sum_mat = Decimal("0.00")
    sum_le = Decimal("0.00")

    for idx, st in enumerate(sched.stages, start=1):
        if pdf.get_y() > 186:
            pdf.add_page()
            _draw_stage_hdr()
        if idx % 2 == 0:
            pdf.set_fill_color(248, 250, 252)
        else:
            pdf.set_fill_color(255, 255, 255)
        pdf.set_draw_color(226, 232, 240)
        pdf.set_text_color(30, 41, 59)
        pdf.set_font("Helvetica", "", 7.2)
        pdf.cell(st_cols[0], 5.3, str(idx), border="B", align="C", fill=True)
        pdf.cell(st_cols[1], 5.3, _latin1_safe(f"{st.stage_label} ({st.item_count} item)"[:46]), border="B", align="L", fill=True)
        pdf.cell(st_cols[2], 5.3, f"Mg {st.start_week} - {st.end_week}", border="B", align="C", fill=True)
        pdf.set_font("Helvetica", "B", 7.2)
        pdf.set_text_color(37, 99, 235)
        pdf.cell(st_cols[3], 5.3, f"{st.weight_pct:.2f}%", border="B", align="R", fill=True)
        pdf.set_text_color(15, 17, 21)
        pdf.cell(st_cols[4], 5.3, _latin1_safe(fmt_idr(st.rab_cost)), border="B", align="R", fill=True)
        pdf.set_font("Helvetica", "", 7.2)
        pdf.set_text_color(51, 65, 85)
        pdf.cell(st_cols[5], 5.3, _latin1_safe(fmt_idr(st.rap_material_cost)), border="B", align="R", fill=True)
        pdf.cell(st_cols[6], 5.3, _latin1_safe(fmt_idr(st.rap_labor_equip_cost)), border="B", align="R", fill=True)
        pdf.ln()
        sum_w += st.weight_pct
        sum_rab += st.rab_cost
        sum_mat += st.rap_material_cost
        sum_le += st.rap_labor_equip_cost

    # Total row
    pdf.set_fill_color(239, 246, 255)
    pdf.set_text_color(15, 17, 21)
    pdf.set_font("Helvetica", "B", 7.5)
    pdf.cell(st_cols[0] + st_cols[1] + st_cols[2], 6.0, "TOTAL PROYEK", border="TB", align="R", fill=True)
    pdf.set_text_color(37, 99, 235)
    pdf.cell(st_cols[3], 6.0, f"{sum_w:.2f}%", border="TB", align="R", fill=True)
    pdf.set_text_color(15, 17, 21)
    pdf.cell(st_cols[4], 6.0, _latin1_safe(fmt_idr(sum_rab)), border="TB", align="R", fill=True)
    pdf.cell(st_cols[5], 6.0, _latin1_safe(fmt_idr(sum_mat)), border="TB", align="R", fill=True)
    pdf.cell(st_cols[6], 6.0, _latin1_safe(fmt_idr(sum_le)), border="TB", align="R", fill=True)
    pdf.ln()

    # ==================== PAGE 2: WEEKLY CASHFLOW & SIGNATURES ====================
    pdf.add_page()
    pdf.set_font("Helvetica", "B", 11.5)
    pdf.set_text_color(15, 17, 21)
    pdf.cell(180, 6, "PROYEKSI CASHFLOW MINGGUAN & JADWAL TERMIN", ln=0)
    pdf.set_font("Helvetica", "", 8)
    pdf.set_text_color(100, 116, 139)
    pdf.cell(0, 6, _latin1_safe(f"No: {doc_no} | {sched.project_name[:44]}"), align="R", ln=1)
    pdf.ln(2)

    cf_cols = [17, 17, 20, 32, 46, 34, 34, 36, 37]  # sum = 273 mm
    cf_headers = [
        "Minggu",
        "Bobot %",
        "Kumulatif %",
        "Kas Masuk Termin",
        "Keterangan Termin",
        "Belanja Material",
        "Upah & Alat",
        "Net Cashflow",
        "Saldo Kumulatif",
    ]
    cf_aligns = ["C", "R", "R", "R", "L", "R", "R", "R", "R"]

    def _draw_cf_hdr() -> None:
        pdf.set_fill_color(15, 17, 21)
        pdf.set_text_color(255, 255, 255)
        pdf.set_font("Helvetica", "B", 7.1)
        for cw, ch, al in zip(cf_cols, cf_headers, cf_aligns):
            pdf.cell(cw, 6.2, ch, align=al, fill=True)
        pdf.ln()

    _draw_cf_hdr()

    tot_in = Decimal("0.00")
    tot_mat = Decimal("0.00")
    tot_le = Decimal("0.00")
    tot_net = Decimal("0.00")

    for pt in sched.weekly_timeline:
        if pdf.get_y() > 184:
            pdf.add_page()
            _draw_cf_hdr()

        has_termin = pt.cash_in_termin > Decimal("0")
        if has_termin:
            pdf.set_fill_color(239, 246, 255)
        else:
            pdf.set_fill_color(255, 255, 255) if pt.week % 2 == 1 else pdf.set_fill_color(248, 250, 252)

        pdf.set_draw_color(226, 232, 240)
        pdf.set_font("Helvetica", "B" if has_termin else "", 7.0)
        pdf.set_text_color(15, 17, 21)
        pdf.cell(cf_cols[0], 5.4, f"Mg {pt.week}", border="B", align="C", fill=True)
        pdf.set_font("Helvetica", "", 7.0)
        pdf.cell(cf_cols[1], 5.4, f"{pt.weekly_weight_pct:.2f}%", border="B", align="R", fill=True)
        pdf.set_font("Helvetica", "B", 7.0)
        pdf.set_text_color(37, 99, 235)
        pdf.cell(cf_cols[2], 5.4, f"{pt.cumulative_weight_pct:.2f}%", border="B", align="R", fill=True)

        pdf.set_text_color(21, 128, 61) if has_termin else pdf.set_text_color(148, 163, 184)
        pdf.cell(
            cf_cols[3],
            5.4,
            _latin1_safe(fmt_idr(pt.cash_in_termin)) if has_termin else "-",
            border="B",
            align="R",
            fill=True,
        )
        pdf.set_font("Helvetica", "", 6.4)
        pdf.set_text_color(51, 65, 85)
        pdf.cell(
            cf_cols[4],
            5.4,
            _latin1_safe((pt.termin_label or "-")[:32]),
            border="B",
            align="L",
            fill=True,
        )
        pdf.set_font("Helvetica", "", 7.0)
        pdf.cell(cf_cols[5], 5.4, _latin1_safe(fmt_idr(pt.cash_out_material)), border="B", align="R", fill=True)
        pdf.cell(cf_cols[6], 5.4, _latin1_safe(fmt_idr(pt.cash_out_labor_equip)), border="B", align="R", fill=True)

        pdf.set_font("Helvetica", "B", 7.0)
        pdf.set_text_color(21, 128, 61) if pt.net_cashflow >= Decimal("0") else pdf.set_text_color(100, 116, 139)
        net_prefix = "+" if pt.net_cashflow > Decimal("0") else ""
        pdf.cell(cf_cols[7], 5.4, _latin1_safe(f"{net_prefix}{fmt_idr(pt.net_cashflow)}"), border="B", align="R", fill=True)

        pdf.set_text_color(185, 28, 28) if pt.cumulative_cashflow < Decimal("0") else pdf.set_text_color(15, 17, 21)
        pdf.cell(cf_cols[8], 5.4, _latin1_safe(fmt_idr(pt.cumulative_cashflow)), border="B", align="R", fill=True)
        pdf.ln()

        tot_in += pt.cash_in_termin
        tot_mat += pt.cash_out_material
        tot_le += pt.cash_out_labor_equip
        tot_net += pt.net_cashflow

    # Total Cashflow Row
    pdf.set_fill_color(15, 17, 21)
    pdf.set_text_color(255, 255, 255)
    pdf.set_font("Helvetica", "B", 7.3)
    pdf.cell(cf_cols[0] + cf_cols[1] + cf_cols[2], 6.2, "TOTAL", align="R", fill=True)
    pdf.cell(cf_cols[3], 6.2, _latin1_safe(fmt_idr(tot_in)), align="R", fill=True)
    pdf.cell(cf_cols[4], 6.2, "", align="L", fill=True)
    pdf.cell(cf_cols[5], 6.2, _latin1_safe(fmt_idr(tot_mat)), align="R", fill=True)
    pdf.cell(cf_cols[6], 6.2, _latin1_safe(fmt_idr(tot_le)), align="R", fill=True)
    pdf.cell(cf_cols[7], 6.2, _latin1_safe(fmt_idr(tot_net)), align="R", fill=True)
    pdf.cell(cf_cols[8], 6.2, _latin1_safe(fmt_idr(sched.ending_cash_balance)), align="R", fill=True)
    pdf.ln(7)

    # Audit Notes + Custom Notes + Signatures
    if pdf.get_y() > 142:
        pdf.add_page()

    y_bot = pdf.get_y()
    pdf.set_fill_color(248, 250, 252)
    pdf.set_draw_color(226, 232, 240)
    pdf.rect(12, y_bot, 152, 40, style="FD")
    pdf.set_xy(15, y_bot + 2.5)
    pdf.set_font("Helvetica", "B", 8.0)
    pdf.set_text_color(15, 17, 21)
    pdf.cell(146, 4.5, "RINGKASAN AUDIT DETERMINISTIK & CATATAN", ln=1)
    pdf.set_font("Helvetica", "", 7.1)
    pdf.set_text_color(71, 85, 105)
    lines = list(sched.audit_log)
    if notes.strip():
        lines.append(f"Catatan: {notes.strip()}")
    pdf.set_x(15)
    pdf.multi_cell(146, 4.1, _latin1_safe("\n".join(f"- {ln}" for ln in lines)))

    # 2-column Signature Block
    sig_x = 172
    pdf.set_fill_color(255, 255, 255)
    pdf.set_draw_color(226, 232, 240)
    pdf.rect(sig_x, y_bot, 113, 40, style="FD")

    pdf.set_xy(sig_x, y_bot + 3.5)
    pdf.set_font("Helvetica", "", 7.8)
    pdf.set_text_color(71, 85, 105)
    pdf.cell(56.5, 4.5, "Disusun Oleh (Project Manager),", align="C")
    pdf.cell(56.5, 4.5, "Disetujui Oleh (Pemilik Proyek),", align="C", ln=1)

    pdf.set_xy(sig_x, y_bot + 28.0)
    pdf.set_font("Helvetica", "B", 8.0)
    pdf.set_text_color(15, 17, 21)
    pdf.cell(56.5, 4.5, _latin1_safe(f"( {project_manager[:24]} )"), align="C")
    pdf.cell(56.5, 4.5, _latin1_safe(f"( {client_name[:24]} )"), align="C", ln=1)

    pdf.set_xy(sig_x, y_bot + 32.5)
    pdf.set_font("Helvetica", "", 6.8)
    pdf.set_text_color(100, 116, 139)
    pdf.cell(56.5, 4.0, _latin1_safe(company_name[:30]), align="C")
    pdf.cell(56.5, 4.0, "Klien / PPK", align="C", ln=1)

    raw = pdf.output(dest="S")
    return bytes(raw) if isinstance(raw, (bytes, bytearray)) else raw.encode("latin-1")
