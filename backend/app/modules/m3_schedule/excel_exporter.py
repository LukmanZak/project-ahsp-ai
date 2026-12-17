"""Live-Formula Excel Exporter for Modul 3 (Kurva-S, Gantt & Proyeksi Cashflow).

Produces 2 interlinked sheets with native Excel formulas (`SUM`, `ROUND`, `MIN`, `IF`,
and cumulative Kurva-S formula chains) plus an embedded openpyxl LineChart.
"""

from __future__ import annotations

from io import BytesIO

from openpyxl import Workbook
from openpyxl.chart import LineChart, Reference
from openpyxl.styles import Alignment, Border, Font, PatternFill, Side
from openpyxl.utils import get_column_letter

from app.modules.m3_schedule.schemas import ScheduleAnalysisResponse

DARK_FILL = PatternFill("solid", fgColor="0F1115")
SUB_FILL = PatternFill("solid", fgColor="F1F5F9")
ACCENT_FILL = PatternFill("solid", fgColor="EFF6FF")
BAR_FILL = PatternFill("solid", fgColor="DBEAFE")
HEADER_FONT = Font(name="Calibri", size=10, bold=True, color="FFFFFF")
BOLD_FONT = Font(name="Calibri", size=10, bold=True, color="0F172A")
BODY_FONT = Font(name="Calibri", size=10, color="1E293B")
THIN_BORDER = Border(
    left=Side(style="thin", color="E2E8F0"),
    right=Side(style="thin", color="E2E8F0"),
    top=Side(style="thin", color="E2E8F0"),
    bottom=Side(style="thin", color="E2E8F0"),
)
IDR_FMT = '#,##0;(#,##0);"-"'
PCT_FMT = "0.00"


def build_schedule_excel(sched: ScheduleAnalysisResponse) -> bytes:
    """Builds a 2-sheet live-formula Kurva-S & Cashflow workbook."""
    wb = Workbook()

    # ==========================================================
    # Sheet 1: Kurva_S_Gantt
    # ==========================================================
    ws1 = wb.active
    ws1.title = "Kurva_S_Gantt"
    ws1.views.sheetView[0].showGridLines = True

    ws1["A1"] = f"JADWAL KERJA (GANTT) & KURVA-S — {sched.project_name}"
    ws1["A1"].font = Font(name="Calibri", size=13, bold=True, color="0F1115")
    ws1["A2"] = f"Wilayah: {sched.region_name} | Durasi: {sched.total_weeks} Minggu | Zero LLM Math"
    ws1["A2"].font = Font(name="Calibri", size=10, color="64748B")

    headers = ["No", "Tahapan Pekerjaan", "Mulai", "Durasi", "Nilai RAB (Rp)", "Bobot (%)"]
    for w in range(1, sched.total_weeks + 1):
        headers.append(f"M{w}")

    header_row = 4
    for col_idx, text in enumerate(headers, start=1):
        cell = ws1.cell(row=header_row, column=col_idx, value=text)
        cell.fill = DARK_FILL
        cell.font = HEADER_FONT
        cell.alignment = Alignment(horizontal="center" if col_idx != 2 else "left", vertical="center")
        cell.border = THIN_BORDER
    ws1.row_dimensions[header_row].height = 24

    first_stage_row = 5
    n_stages = len(sched.stages)
    last_stage_row = first_stage_row + max(0, n_stages - 1)
    total_row = last_stage_row + 1
    cum_row = total_row + 1

    for idx, st in enumerate(sched.stages):
        r = first_stage_row + idx
        ws1.cell(row=r, column=1, value=idx + 1).alignment = Alignment(horizontal="center")
        ws1.cell(row=r, column=2, value=st.stage_label)
        ws1.cell(row=r, column=3, value=st.start_week).alignment = Alignment(horizontal="center")
        ws1.cell(row=r, column=4, value=st.duration_weeks).alignment = Alignment(horizontal="center")
        c_rab = ws1.cell(row=r, column=5, value=float(st.rab_cost))
        c_rab.number_format = IDR_FMT

        # Live formula for stage weight %
        c_wt = ws1.cell(
            row=r,
            column=6,
            value=f"=IF($E${total_row}>0,ROUND(E{r}/$E${total_row}*100,2),0)",
        )
        c_wt.number_format = PCT_FMT

        for w_idx in range(sched.total_weeks):
            col = 7 + w_idx
            w_val = float(st.weekly_weights[w_idx])
            cell_w = ws1.cell(row=r, column=col, value=w_val if w_val > 0 else 0)
            cell_w.number_format = PCT_FMT
            cell_w.alignment = Alignment(horizontal="right")
            if st.start_week <= (w_idx + 1) <= st.end_week:
                cell_w.fill = BAR_FILL

        for c in range(1, 7 + sched.total_weeks):
            ws1.cell(row=r, column=c).font = BODY_FONT
            ws1.cell(row=r, column=c).border = THIN_BORDER

    # Total weekly progress row
    ws1.cell(row=total_row, column=2, value="TOTAL PROGRES MINGGUAN (%)").font = BOLD_FONT
    ws1.cell(row=total_row, column=5, value=f"=SUM(E{first_stage_row}:E{last_stage_row})").number_format = IDR_FMT
    ws1.cell(row=total_row, column=6, value=f"=SUM(F{first_stage_row}:F{last_stage_row})").number_format = PCT_FMT
    for w_idx in range(sched.total_weeks):
        col = 7 + w_idx
        col_ltr = get_column_letter(col)
        c_tot = ws1.cell(
            row=total_row,
            column=col,
            value=f"=SUM({col_ltr}{first_stage_row}:{col_ltr}{last_stage_row})",
        )
        c_tot.number_format = PCT_FMT

    for c in range(1, 7 + sched.total_weeks):
        cell = ws1.cell(row=total_row, column=c)
        cell.fill = SUB_FILL
        cell.font = BOLD_FONT
        cell.border = THIN_BORDER

    # Cumulative S-Curve row
    ws1.cell(row=cum_row, column=2, value="KURVA-S KUMULATIF (%)").font = BOLD_FONT
    for w_idx in range(sched.total_weeks):
        col = 7 + w_idx
        col_ltr = get_column_letter(col)
        if w_idx == 0:
            formula = f"={col_ltr}{total_row}"
        else:
            prev_ltr = get_column_letter(col - 1)
            formula = f"={prev_ltr}{cum_row}+{col_ltr}{total_row}"
        c_cum = ws1.cell(row=cum_row, column=col, value=formula)
        c_cum.number_format = PCT_FMT

    for c in range(1, 7 + sched.total_weeks):
        cell = ws1.cell(row=cum_row, column=c)
        cell.fill = ACCENT_FILL
        cell.font = BOLD_FONT
        cell.border = THIN_BORDER

    ws1.column_dimensions["A"].width = 5
    ws1.column_dimensions["B"].width = 34
    ws1.column_dimensions["C"].width = 8
    ws1.column_dimensions["D"].width = 8
    ws1.column_dimensions["E"].width = 18
    ws1.column_dimensions["F"].width = 11
    for w_idx in range(sched.total_weeks):
        ws1.column_dimensions[get_column_letter(7 + w_idx)].width = 8.5

    # Embedded Kurva-S Chart
    if sched.total_weeks >= 2:
        chart = LineChart()
        chart.title = "Kurva-S Rencana Progres Kumulatif (%)"
        chart.y_axis.title = "Progres (%)"
        chart.x_axis.title = "Minggu"
        chart.height = 10
        chart.width = 22
        data_ref = Reference(
            ws1,
            min_col=7,
            max_col=6 + sched.total_weeks,
            min_row=cum_row,
            max_row=cum_row,
        )
        cats_ref = Reference(
            ws1,
            min_col=7,
            max_col=6 + sched.total_weeks,
            min_row=header_row,
            max_row=header_row,
        )
        chart.add_data(data_ref, from_rows=True, titles_from_data=False)
        chart.set_categories(cats_ref)
        chart.legend = None
        ws1.add_chart(chart, f"B{cum_row + 2}")

    # ==========================================================
    # Sheet 2: Proyeksi_Cashflow
    # ==========================================================
    ws2 = wb.create_sheet("Proyeksi_Cashflow")
    ws2.views.sheetView[0].showGridLines = True

    ws2["A1"] = f"PROYEKSI CASHFLOW & MODAL KERJA — {sched.project_name}"
    ws2["A1"].font = Font(name="Calibri", size=13, bold=True, color="0F1115")
    ws2["A2"] = f"Lead Time Belanja Material: {sched.material_lead_weeks} Minggu | Kontrak RAB (Excl. PPN): Rp {sched.rab_before_tax:,.2f}"
    ws2["A2"].font = Font(name="Calibri", size=10, color="64748B")

    cf_headers = [
        "Minggu",
        "Keterangan Termin",
        "Cash In (Termin)",
        "Cash Out Material",
        "Cash Out Tenaga & Alat",
        "Total Cash Out",
        "Net Cashflow",
        "Saldo Kas Kumulatif",
    ]
    for col_idx, text in enumerate(cf_headers, start=1):
        cell = ws2.cell(row=4, column=col_idx, value=text)
        cell.fill = DARK_FILL
        cell.font = HEADER_FONT
        cell.alignment = Alignment(horizontal="center" if col_idx in (1,) else "left", vertical="center")
        cell.border = THIN_BORDER
    ws2.row_dimensions[4].height = 24

    first_cf_row = 5
    for idx, pt in enumerate(sched.weekly_timeline):
        r = first_cf_row + idx
        ws2.cell(row=r, column=1, value=f"Minggu {pt.week}").alignment = Alignment(horizontal="center")
        ws2.cell(row=r, column=2, value=pt.termin_label or "-")
        ws2.cell(row=r, column=3, value=float(pt.cash_in_termin)).number_format = IDR_FMT
        ws2.cell(row=r, column=4, value=float(pt.cash_out_material)).number_format = IDR_FMT
        ws2.cell(row=r, column=5, value=float(pt.cash_out_labor_equip)).number_format = IDR_FMT
        ws2.cell(row=r, column=6, value=f"=D{r}+E{r}").number_format = IDR_FMT
        ws2.cell(row=r, column=7, value=f"=C{r}-F{r}").number_format = IDR_FMT
        if idx == 0:
            ws2.cell(row=r, column=8, value=f"=G{r}").number_format = IDR_FMT
        else:
            ws2.cell(row=r, column=8, value=f"=H{r-1}+G{r}").number_format = IDR_FMT

        for c in range(1, 9):
            ws2.cell(row=r, column=c).font = BODY_FONT
            ws2.cell(row=r, column=c).border = THIN_BORDER

    last_cf_row = first_cf_row + max(0, len(sched.weekly_timeline) - 1)
    tot_cf_row = last_cf_row + 1
    ws2.cell(row=tot_cf_row, column=1, value="TOTAL")
    ws2.cell(row=tot_cf_row, column=3, value=f"=SUM(C{first_cf_row}:C{last_cf_row})").number_format = IDR_FMT
    ws2.cell(row=tot_cf_row, column=4, value=f"=SUM(D{first_cf_row}:D{last_cf_row})").number_format = IDR_FMT
    ws2.cell(row=tot_cf_row, column=5, value=f"=SUM(E{first_cf_row}:E{last_cf_row})").number_format = IDR_FMT
    ws2.cell(row=tot_cf_row, column=6, value=f"=SUM(F{first_cf_row}:F{last_cf_row})").number_format = IDR_FMT
    ws2.cell(row=tot_cf_row, column=7, value=f"=SUM(G{first_cf_row}:G{last_cf_row})").number_format = IDR_FMT
    ws2.cell(row=tot_cf_row, column=8, value=f"=H{last_cf_row}").number_format = IDR_FMT

    for c in range(1, 9):
        cell = ws2.cell(row=tot_cf_row, column=c)
        cell.fill = SUB_FILL
        cell.font = BOLD_FONT
        cell.border = THIN_BORDER

    # Working capital KPI summary rows
    kpi_row = tot_cf_row + 2
    ws2.cell(row=kpi_row, column=2, value="Saldo Kas Minimum (Defisit Maksimal)").font = BOLD_FONT
    c_min = ws2.cell(row=kpi_row, column=3, value=f"=MIN(H{first_cf_row}:H{last_cf_row})")
    c_min.number_format = IDR_FMT
    c_min.font = BOLD_FONT

    ws2.cell(row=kpi_row + 1, column=2, value="Modal Kerja Cadangan Dibutuhkan").font = BOLD_FONT
    c_wc = ws2.cell(row=kpi_row + 1, column=3, value=f"=IF(C{kpi_row}<0,ABS(C{kpi_row}),0)")
    c_wc.number_format = IDR_FMT
    c_wc.font = BOLD_FONT

    widths = [12, 28, 19, 19, 21, 19, 18, 21]
    for idx, w in enumerate(widths, start=1):
        ws2.column_dimensions[get_column_letter(idx)].width = w

    out = BytesIO()
    wb.save(out)
    return out.getvalue()
