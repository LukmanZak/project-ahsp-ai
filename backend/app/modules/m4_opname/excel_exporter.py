"""Formula-Live Excel Exporter for Modul 4 (Opname Progres, EVM & Berita Acara).

Generates a 3-sheet `.xlsx` workbook with live Excel formulas and an embedded
Kurva-S Rencana vs Aktual LineChart:
  1. Ringkasan_EVM_BA (EVM KPI formulas + Berita Acara billing formulas)
  2. Opname_Per_Item (Itemized progress, PV, EV, AC, deviations + SUM totals)
  3. Kurva_S_Rencana_vs_Aktual (Weekly comparison table + embedded LineChart)
"""

from __future__ import annotations

from io import BytesIO

from openpyxl import Workbook
from openpyxl.chart import LineChart, Reference
from openpyxl.styles import Alignment, Border, Font, PatternFill, Side
from openpyxl.utils import get_column_letter

from app.modules.m4_opname.schemas import OpnameAnalysisResponse

NAVY = "0F1115"
BLUE = "2563EB"
LIGHT_BLUE = "EFF6FF"
SLATE_BG = "F8FAFC"
BORDER_COLOR = "CBD5E1"
WHITE = "FFFFFF"

THIN_BORDER = Border(
    left=Side(style="thin", color=BORDER_COLOR),
    right=Side(style="thin", color=BORDER_COLOR),
    top=Side(style="thin", color=BORDER_COLOR),
    bottom=Side(style="thin", color=BORDER_COLOR),
)
HDR_FILL = PatternFill("solid", fgColor=NAVY)
SUB_FILL = PatternFill("solid", fgColor=LIGHT_BLUE)
ALT_FILL = PatternFill("solid", fgColor=SLATE_BG)
HDR_FONT = Font(name="Calibri", size=10, bold=True, color=WHITE)
TITLE_FONT = Font(name="Calibri", size=14, bold=True, color=NAVY)
SECTION_FONT = Font(name="Calibri", size=11, bold=True, color=BLUE)
BOLD_FONT = Font(name="Calibri", size=10, bold=True, color=NAVY)
BODY_FONT = Font(name="Calibri", size=10, color="1E293B")
IDR_FMT = '#,##0'
PCT_FMT = '0.00"%"'
IDX_FMT = '0.000'


def build_opname_excel(opname: OpnameAnalysisResponse) -> bytes:
    """Builds a formula-live 3-sheet Opname & EVM Excel workbook."""
    wb = Workbook()

    # ==================== SHEET 2 FIRST TO KNOW ROW NUMBERS ====================
    ws_items = wb.create_sheet(title="Opname_Per_Item")
    ws_items.views.sheetView[0].showGridLines = True

    ws_items["A1"] = f"OPNAME PROGRES PEKERJAAN — {opname.project_name}"
    ws_items["A1"].font = TITLE_FONT
    ws_items["A2"] = (
        f"Periode: MC-{opname.period_no:02d} | Minggu Pelaporan: {opname.report_week}/{opname.total_weeks} | "
        f"Wilayah: {opname.region_name}"
    )
    ws_items["A2"].font = Font(name="Calibri", size=9.5, italic=True, color="475569")

    item_headers = [
        "No",
        "Kode AHSP",
        "Uraian Pekerjaan",
        "Tahapan",
        "Volume",
        "Satuan",
        "Nilai RAB (Rp)",
        "Bobot (%)",
        "Rencana (%)",
        "Lalu (%)",
        "Saat Ini (%)",
        "Delta (%)",
        "Deviasi (%)",
        "PV (Rp)",
        "EV Lalu (Rp)",
        "EV Kini (Rp)",
        "AC (Rp)",
        "Catatan Lapangan",
        "Foto Bukti",
    ]
    hdr_row = 4
    for col_idx, text in enumerate(item_headers, start=1):
        cell = ws_items.cell(row=hdr_row, column=col_idx, value=text)
        cell.fill = HDR_FILL
        cell.font = HDR_FONT
        cell.border = THIN_BORDER
        cell.alignment = Alignment(horizontal="center", vertical="center", wrap_text=True)
    ws_items.row_dimensions[hdr_row].height = 28

    first_item_row = 5
    for idx, line in enumerate(opname.item_lines):
        r = first_item_row + idx
        fill = ALT_FILL if idx % 2 == 1 else None
        vals = [
            idx + 1,
            line.ahsp_code,
            line.ahsp_name,
            line.stage_label,
            float(line.volume),
            line.unit,
            float(line.rab_cost),
            float(line.weight_pct),
            float(line.planned_pct),
            float(line.prev_pct),
            float(line.actual_pct),
            f"=K{r}-J{r}",
            f"=K{r}-I{r}",
            f"=ROUND(G{r}*I{r}/100,2)",
            f"=ROUND(G{r}*J{r}/100,2)",
            f"=ROUND(G{r}*K{r}/100,2)",
            float(line.ac_value),
            line.field_note,
            line.photo_label,
        ]
        for c, v in enumerate(vals, start=1):
            cell = ws_items.cell(row=r, column=c, value=v)
            cell.font = BODY_FONT
            cell.border = THIN_BORDER
            if fill:
                cell.fill = fill
            if c in (7, 14, 15, 16, 17):
                cell.number_format = IDR_FMT
                cell.alignment = Alignment(horizontal="right", vertical="center")
            elif c in (8, 9, 10, 11, 12, 13):
                cell.number_format = PCT_FMT
                cell.alignment = Alignment(horizontal="right", vertical="center")
            elif c == 5:
                cell.number_format = "#,##0.00"
                cell.alignment = Alignment(horizontal="right", vertical="center")
            elif c in (1, 6):
                cell.alignment = Alignment(horizontal="center", vertical="center")
            else:
                cell.alignment = Alignment(horizontal="left", vertical="center")

    last_item_row = first_item_row + max(0, len(opname.item_lines) - 1)
    tot_row = last_item_row + 1
    ws_items.cell(row=tot_row, column=1, value="").fill = SUB_FILL
    ws_items.merge_cells(start_row=tot_row, start_column=1, end_row=tot_row, end_column=6)
    lbl = ws_items.cell(row=tot_row, column=1, value="TOTAL PROYEK")
    lbl.font = BOLD_FONT
    lbl.alignment = Alignment(horizontal="right", vertical="center")

    sum_cols = {
        7: IDR_FMT,
        8: PCT_FMT,
        14: IDR_FMT,
        15: IDR_FMT,
        16: IDR_FMT,
        17: IDR_FMT,
    }
    for c in range(1, 20):
        cell = ws_items.cell(row=tot_row, column=c)
        cell.fill = SUB_FILL
        cell.border = THIN_BORDER
        cell.font = BOLD_FONT
    for c, fmt in sum_cols.items():
        cl = get_column_letter(c)
        cell = ws_items.cell(
            row=tot_row,
            column=c,
            value=f"=SUM({cl}{first_item_row}:{cl}{last_item_row})",
        )
        cell.number_format = fmt
        cell.alignment = Alignment(horizontal="right", vertical="center")

    item_widths = [5, 13, 36, 22, 10, 8, 17, 10, 11, 10, 11, 10, 11, 16, 16, 16, 16, 30, 22]
    for i, w in enumerate(item_widths, start=1):
        ws_items.column_dimensions[get_column_letter(i)].width = w

    # ==================== SHEET 1: RINGKASAN EVM & BERITA ACARA ====================
    ws_sum = wb.active
    ws_sum.title = "Ringkasan_EVM_BA"
    ws_sum.views.sheetView[0].showGridLines = True

    ws_sum["A1"] = f"RINGKASAN EARNED VALUE (EVM) & BERITA ACARA OPNAME"
    ws_sum["A1"].font = TITLE_FONT
    ws_sum["A2"] = (
        f"Proyek: {opname.project_name} | MC-{opname.period_no:02d} | "
        f"Minggu {opname.report_week}/{opname.total_weeks} | Lokasi: {opname.region_name}"
    )
    ws_sum["A2"].font = Font(name="Calibri", size=10, italic=True, color="475569")

    # Section A: EVM Metrics
    ws_sum["A4"] = "A. INDIKATOR EARNED VALUE MANAGEMENT (EVM)"
    ws_sum["A4"].font = SECTION_FONT
    for c, h in enumerate(["Indikator", "Kode", "Nilai (Live Formula)", "Keterangan"], start=1):
        cell = ws_sum.cell(row=5, column=c, value=h)
        cell.fill = HDR_FILL
        cell.font = HDR_FONT
        cell.border = THIN_BORDER
        cell.alignment = Alignment(horizontal="center" if c == 2 else "left", vertical="center")

    evm_rows = [
        ("Budget at Completion (Kontrak Excl. PPN)", "BAC", f"=Opname_Per_Item!G{tot_row}", IDR_FMT, "Total nilai kontrak RAB"),
        ("Baseline Biaya Pelaksanaan (RAP)", "RAP", float(opname.evm.rap_bac), IDR_FMT, "Target biaya belanja Modul 2"),
        ("Planned Value (Nilai Rencana)", "PV", f"=Opname_Per_Item!N{tot_row}", IDR_FMT, f"Target Minggu {opname.report_week}"),
        ("Earned Value (Nilai Hasil)", "EV", f"=Opname_Per_Item!P{tot_row}", IDR_FMT, "Prestasi fisik x bobot kontrak"),
        ("Actual Cost (Biaya Aktual)", "AC", f"=Opname_Per_Item!Q{tot_row}", IDR_FMT, "Realisasi biaya lapangan"),
        ("Schedule Variance (EV - PV)", "SV", "=C9-C8", IDR_FMT, "Positif = lebih cepat"),
        ("Cost Variance (EV - AC)", "CV", "=C9-C10", IDR_FMT, "Positif = hemat biaya"),
        ("Schedule Performance Index (EV / PV)", "SPI", "=IF(C8>0,C9/C8,1)", IDX_FMT, opname.evm.schedule_status),
        ("Cost Performance Index (EV / AC)", "CPI", "=IF(C10>0,C9/C10,1)", IDX_FMT, opname.evm.cost_status),
        ("Estimate at Completion (BAC / CPI)", "EAC", "=IF(C14>0,C6/C14,C6)", IDR_FMT, "Proyeksi total biaya akhir"),
        ("Estimate to Complete (EAC - AC)", "ETC", "=MAX(0,C15-C10)", IDR_FMT, "Sisa biaya hingga selesai"),
        ("Variance at Completion (BAC - EAC)", "VAC", "=C6-C15", IDR_FMT, "Proyeksi selisih anggaran akhir"),
        ("To-Complete Performance Index", "TCPI", "=IF((C6-C10)>0,(C6-C9)/(C6-C10),0)", IDX_FMT, "Efisiensi dibutuhkan agar sesuai BAC"),
    ]
    for i, (name, code, val, fmt, note) in enumerate(evm_rows, start=6):
        c1 = ws_sum.cell(row=i, column=1, value=name)
        c2 = ws_sum.cell(row=i, column=2, value=code)
        c3 = ws_sum.cell(row=i, column=3, value=val)
        c4 = ws_sum.cell(row=i, column=4, value=note)
        for cell in (c1, c2, c3, c4):
            cell.border = THIN_BORDER
            cell.font = BODY_FONT
            if i % 2 == 1:
                cell.fill = ALT_FILL
        c2.alignment = Alignment(horizontal="center", vertical="center")
        c2.font = BOLD_FONT
        c3.number_format = fmt
        c3.font = BOLD_FONT
        c3.alignment = Alignment(horizontal="right", vertical="center")

    # Section B: Berita Acara Payment Certificate
    ws_sum["A20"] = f"B. PERHITUNGAN BERITA ACARA OPNAME & TAGIHAN TERMIN (MC-{opname.period_no:02d})"
    ws_sum["A20"].font = SECTION_FONT
    for c, h in enumerate(["Komponen Tagihan", "Tarif", "Jumlah (Rp)", "Keterangan"], start=1):
        cell = ws_sum.cell(row=21, column=c, value=h)
        cell.fill = HDR_FILL
        cell.font = HDR_FONT
        cell.border = THIN_BORDER
        cell.alignment = Alignment(horizontal="center" if c == 2 else "left", vertical="center")

    ba_rows = [
        ("Prestasi Fisik Kumulatif Saat Ini (EV)", "", f"=Opname_Per_Item!P{tot_row}", IDR_FMT, f"Minggu {opname.report_week}"),
        ("Dikurangi: Prestasi Kumulatif Sebelumnya", "", f"=Opname_Per_Item!O{tot_row}", IDR_FMT, "Opname periode lalu"),
        ("Nilai Bruto Prestasi Periode Ini", "", "=MAX(0,C22-C23)", IDR_FMT, "Dasar tagihan bruto"),
        ("Potongan Pengembalian Uang Muka (DP)", float(opname.billing.dp_pct), "=ROUND(C24*B25/100,2)", IDR_FMT, "Pengurangan DP proporsional"),
        ("Potongan Retensi Pemeliharaan", float(opname.billing.retention_pct), "=ROUND(C24*B26/100,2)", IDR_FMT, "Ditahan hingga akhir masa pemeliharaan"),
        ("Tagihan Netto (Sebelum PPN)", "", "=MAX(0,C24-C25-C26)", IDR_FMT, "DPP Tagihan"),
        ("PPN", float(opname.billing.ppn_pct), "=ROUND(C27*B28/100,2)", IDR_FMT, "Pajak Pertambahan Nilai"),
        ("TOTAL DIBAYARKAN PERIODE INI", "", "=C27+C28", IDR_FMT, "Nilai akhir Berita Acara Pembayaran"),
    ]
    for i, (name, pct, val, fmt, note) in enumerate(ba_rows, start=22):
        c1 = ws_sum.cell(row=i, column=1, value=name)
        c2 = ws_sum.cell(row=i, column=2, value=pct if pct != "" else "")
        c3 = ws_sum.cell(row=i, column=3, value=val)
        c4 = ws_sum.cell(row=i, column=4, value=note)
        is_total = i == 29
        for cell in (c1, c2, c3, c4):
            cell.border = THIN_BORDER
            cell.font = BOLD_FONT if is_total else BODY_FONT
            if is_total:
                cell.fill = SUB_FILL
        if pct != "":
            c2.number_format = PCT_FMT
            c2.alignment = Alignment(horizontal="center", vertical="center")
        c3.number_format = fmt
        c3.alignment = Alignment(horizontal="right", vertical="center")

    ws_sum.column_dimensions["A"].width = 44
    ws_sum.column_dimensions["B"].width = 12
    ws_sum.column_dimensions["C"].width = 24
    ws_sum.column_dimensions["D"].width = 36

    # ==================== SHEET 3: KURVA-S RENCANA VS AKTUAL ====================
    ws_sc = wb.create_sheet(title="Kurva_S_Rencana_vs_Aktual")
    ws_sc.views.sheetView[0].showGridLines = True
    ws_sc["A1"] = f"KURVA-S RENCANA VS AKTUAL — {opname.project_name}"
    ws_sc["A1"].font = TITLE_FONT

    sc_headers = ["Minggu", "Rencana Kum. (%)", "Aktual Kum. (%)", "PV Kum. (Rp)", "EV Kum. (Rp)", "AC Kum. (Rp)"]
    for c, h in enumerate(sc_headers, start=1):
        cell = ws_sc.cell(row=3, column=c, value=h)
        cell.fill = HDR_FILL
        cell.font = HDR_FONT
        cell.border = THIN_BORDER
        cell.alignment = Alignment(horizontal="center", vertical="center")

    for idx, pt in enumerate(opname.s_curve_comparison):
        r = 4 + idx
        ws_sc.cell(row=r, column=1, value=f"Mg {pt.week}").alignment = Alignment(horizontal="center")
        c_plan = ws_sc.cell(row=r, column=2, value=float(pt.planned_cum_pct))
        c_plan.number_format = PCT_FMT
        c_act = ws_sc.cell(row=r, column=3, value=float(pt.actual_cum_pct) if pt.actual_cum_pct is not None else None)
        c_act.number_format = PCT_FMT
        c_pv = ws_sc.cell(row=r, column=4, value=float(pt.pv_cum))
        c_pv.number_format = IDR_FMT
        c_ev = ws_sc.cell(row=r, column=5, value=float(pt.ev_cum) if pt.ev_cum is not None else None)
        c_ev.number_format = IDR_FMT
        c_ac = ws_sc.cell(row=r, column=6, value=float(pt.ac_cum) if pt.ac_cum is not None else None)
        c_ac.number_format = IDR_FMT
        for c in range(1, 7):
            ws_sc.cell(row=r, column=c).border = THIN_BORDER
            ws_sc.cell(row=r, column=c).font = BODY_FONT

    last_sc_row = 3 + len(opname.s_curve_comparison)
    if last_sc_row >= 4:
        chart = LineChart()
        chart.title = "Kurva-S Rencana vs Aktual (%)"
        chart.style = 2
        chart.y_axis.title = "Kumulatif (%)"
        chart.y_axis.scaling.min = 0
        chart.y_axis.scaling.max = 105
        chart.x_axis.title = "Minggu"
        data_ref = Reference(ws_sc, min_col=2, max_col=3, min_row=3, max_row=last_sc_row)
        cats_ref = Reference(ws_sc, min_col=1, min_row=4, max_row=last_sc_row)
        chart.add_data(data_ref, titles_from_data=True)
        chart.set_categories(cats_ref)
        chart.width = 22
        chart.height = 11
        if len(chart.series) >= 2:
            chart.series[0].graphicalProperties.line.solidFill = "64748B"
            chart.series[1].graphicalProperties.line.solidFill = BLUE
        ws_sc.add_chart(chart, "H3")

    for i, w in enumerate([11, 17, 17, 18, 18, 18], start=1):
        ws_sc.column_dimensions[get_column_letter(i)].width = w

    buf = BytesIO()
    wb.save(buf)
    return buf.getvalue()
