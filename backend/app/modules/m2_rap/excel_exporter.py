"""Formula-Live Excel (.xlsx) Exporter for Modul 2 (RAP & Material PO).

Generates a 3-sheet interlinked Indonesian construction procurement workbook:
  1. Ringkasan_RAP_vs_RAB    — Executive RAB vs RAP margin & cost breakdown linked to Sheets 2 & 3
  2. Daftar_Belanja_Material — Live waste, ROUNDUP market-pack PO qty, and editable RAP unit prices
  3. Rekap_Tenaga_Alat       — Workforce HOK + daily crew sizing and equipment rental days
"""

from __future__ import annotations

from io import BytesIO

from openpyxl import Workbook
from openpyxl.styles import Alignment, Border, Font, PatternFill, Side
from openpyxl.utils import get_column_letter

from app.modules.m2_rap.schemas import RAPAnalysisResponse

IDR_FORMAT = "#,##0.00"
QTY_FORMAT = "#,##0.0000"
PACK_FORMAT = "#,##0"
PCT_FORMAT = "0.00%"

HEADER_FILL = PatternFill("solid", fgColor="0F172A")
SUBHEADER_FILL = PatternFill("solid", fgColor="1E293B")
SECTION_FILL = PatternFill("solid", fgColor="E2E8F0")
ACCENT_FILL = PatternFill("solid", fgColor="DBEAFE")
TOTAL_FILL = PatternFill("solid", fgColor="DCFCE7")
EDITABLE_FILL = PatternFill("solid", fgColor="FEF9C3")

THIN_SIDE = Side(style="thin", color="CBD5E1")
MED_BOTTOM = Side(style="medium", color="0F172A")
BORDER_ALL = Border(left=THIN_SIDE, right=THIN_SIDE, top=THIN_SIDE, bottom=THIN_SIDE)
BORDER_TOTAL = Border(left=THIN_SIDE, right=THIN_SIDE, top=THIN_SIDE, bottom=MED_BOTTOM)


def build_rap_excel(rap: RAPAnalysisResponse) -> bytes:
    wb = Workbook()
    ws_summary = wb.active
    ws_summary.title = "Ringkasan_RAP_vs_RAB"
    ws_mat = wb.create_sheet("Daftar_Belanja_Material")
    ws_lab = wb.create_sheet("Rekap_Tenaga_Alat")

    # ------------------------------------------------------------------
    # Sheet 2: Daftar_Belanja_Material
    # ------------------------------------------------------------------
    ws_mat["A1"] = "DAFTAR KEBUTUHAN & BELANJA MATERIAL PROYEK (PO)"
    ws_mat["A1"].font = Font(name="Calibri", size=14, bold=True, color="0F172A")
    ws_mat["A2"] = (
        f"Proyek: {rap.project_name} | Wilayah: {rap.region_name} (IKK {rap.ikk_multiplier}x) | "
        "Kolom kuning (Waste % & Harga Beli RAP) dapat diedit langsung di Excel"
    )
    ws_mat["A2"].font = Font(name="Calibri", size=10, italic=True, color="475569")

    mat_headers = [
        "Kode",
        "Uraian Bahan / Material",
        "Satuan AHSP",
        "Qty Teoritis",
        "Waste (%)",
        "Qty + Waste",
        "Isi Kemasan",
        "Satuan Beli (PO)",
        "Qty Beli (PO)",
        "Qty Setara Beli",
        "Harga RAB (Rp)",
        "Harga Beli RAP (Rp)",
        "Biaya Net RAP (Rp)",
        "Total Belanja PO (Rp)",
    ]
    for col_idx, h in enumerate(mat_headers, start=1):
        cell = ws_mat.cell(row=4, column=col_idx, value=h)
        cell.font = Font(name="Calibri", size=10, bold=True, color="FFFFFF")
        cell.fill = HEADER_FILL
        cell.alignment = Alignment(horizontal="center", vertical="center", wrap_text=True)
        cell.border = BORDER_ALL
    ws_mat.row_dimensions[4].height = 28

    mat_start_row = 5
    curr_mat_row = mat_start_row
    for line in rap.bahan_lines:
        row_values = [
            line.resource_id,
            line.name,
            line.base_unit,
            float(line.raw_quantity),
            float(line.waste_pct) / 100.0,
            f"=ROUND(D{curr_mat_row}*(1+E{curr_mat_row}),4)",
            float(line.pack_size),
            line.market_unit,
            f"=IF(F{curr_mat_row}>0,MAX(1,ROUNDUP(F{curr_mat_row}/G{curr_mat_row},0)),0)",
            f"=ROUND(I{curr_mat_row}*G{curr_mat_row},4)",
            float(line.rab_unit_price),
            float(line.rap_unit_price),
            f"=ROUND(F{curr_mat_row}*L{curr_mat_row},2)",
            f"=ROUND(J{curr_mat_row}*L{curr_mat_row},2)",
        ]
        for col_idx, val in enumerate(row_values, start=1):
            c = ws_mat.cell(row=curr_mat_row, column=col_idx, value=val)
            c.border = BORDER_ALL
            c.font = Font(name="Calibri", size=10)
            if col_idx in (1, 3, 8):
                c.alignment = Alignment(horizontal="center", vertical="center")
            elif col_idx in (4, 6, 7, 10):
                c.number_format = QTY_FORMAT
                c.alignment = Alignment(horizontal="right", vertical="center")
            elif col_idx == 5:
                c.number_format = PCT_FORMAT
                c.alignment = Alignment(horizontal="right", vertical="center")
                c.fill = EDITABLE_FILL
            elif col_idx == 9:
                c.number_format = PACK_FORMAT
                c.alignment = Alignment(horizontal="right", vertical="center")
                c.font = Font(name="Calibri", size=10, bold=True, color="1D4ED8")
                c.fill = ACCENT_FILL
            elif col_idx in (11, 12, 13, 14):
                c.number_format = IDR_FORMAT
                c.alignment = Alignment(horizontal="right", vertical="center")
                if col_idx == 12:
                    c.fill = EDITABLE_FILL
                if col_idx == 14:
                    c.font = Font(name="Calibri", size=10, bold=True)
        curr_mat_row += 1

    mat_total_row = curr_mat_row
    ws_mat.cell(row=mat_total_row, column=2, value="TOTAL BELANJA MATERIAL (PO)")
    has_mat = len(rap.bahan_lines) > 0
    ws_mat.cell(
        row=mat_total_row,
        column=13,
        value=f"=SUM(M{mat_start_row}:M{curr_mat_row - 1})" if has_mat else 0,
    )
    ws_mat.cell(
        row=mat_total_row,
        column=14,
        value=f"=SUM(N{mat_start_row}:N{curr_mat_row - 1})" if has_mat else 0,
    )
    for col_idx in range(1, 15):
        c = ws_mat.cell(row=mat_total_row, column=col_idx)
        c.fill = TOTAL_FILL
        c.border = BORDER_TOTAL
        c.font = Font(name="Calibri", size=10, bold=True, color="0F172A")
        if col_idx in (13, 14):
            c.number_format = IDR_FORMAT
            c.alignment = Alignment(horizontal="right", vertical="center")

    # ------------------------------------------------------------------
    # Sheet 3: Rekap_Tenaga_Alat
    # ------------------------------------------------------------------
    ws_lab["A1"] = "REKAP KEBUTUHAN TENAGA KERJA (HOK) & SEWA PERALATAN"
    ws_lab["A1"].font = Font(name="Calibri", size=14, bold=True, color="0F172A")
    ws_lab["A2"] = f"Proyek: {rap.project_name} | Wilayah: {rap.region_name}"
    ws_lab["A2"].font = Font(name="Calibri", size=10, italic=True, color="475569")

    ws_lab["A3"] = "Target Durasi Pelaksanaan (Hari Kerja):"
    ws_lab["A3"].font = Font(name="Calibri", size=10, bold=True)
    ws_lab["C3"] = int(rap.target_duration_days)
    ws_lab["C3"].fill = EDITABLE_FILL
    ws_lab["C3"].border = BORDER_ALL
    ws_lab["C3"].alignment = Alignment(horizontal="center")
    ws_lab["C3"].font = Font(name="Calibri", size=10, bold=True)

    # Section A: Tenaga Kerja
    ws_lab["A5"] = "A. KEBUTUHAN TENAGA KERJA"
    ws_lab["A5"].font = Font(name="Calibri", size=11, bold=True, color="0F172A")

    lab_headers = [
        "Kode",
        "Jenis Tenaga Kerja",
        "Satuan",
        "Total OH Teoritis",
        "Pembulatan Anggaran (OH)",
        "Estimasi Personil / Hari",
        "Upah RAB (Rp/OH)",
        "Upah RAP (Rp/OH)",
        "Biaya Net (Rp)",
        "Anggaran Upah RAP (Rp)",
    ]
    for col_idx, h in enumerate(lab_headers, start=1):
        c = ws_lab.cell(row=6, column=col_idx, value=h)
        c.font = Font(name="Calibri", size=10, bold=True, color="FFFFFF")
        c.fill = SUBHEADER_FILL
        c.alignment = Alignment(horizontal="center", vertical="center", wrap_text=True)
        c.border = BORDER_ALL
    ws_lab.row_dimensions[6].height = 26

    lab_start_row = 7
    curr_lab_row = lab_start_row
    for line in rap.tenaga_lines:
        vals = [
            line.resource_id,
            line.name,
            line.base_unit,
            float(line.raw_quantity),
            f"=IF(D{curr_lab_row}>0,MAX(1,ROUNDUP(D{curr_lab_row},0)),0)",
            f"=IF(E{curr_lab_row}>0,MAX(1,ROUNDUP(E{curr_lab_row}/$C$3,0)),0)",
            float(line.rab_unit_price),
            float(line.rap_unit_price),
            f"=ROUND(D{curr_lab_row}*H{curr_lab_row},2)",
            f"=ROUND(E{curr_lab_row}*H{curr_lab_row},2)",
        ]
        for col_idx, val in enumerate(vals, start=1):
            c = ws_lab.cell(row=curr_lab_row, column=col_idx, value=val)
            c.border = BORDER_ALL
            c.font = Font(name="Calibri", size=10)
            if col_idx in (1, 3):
                c.alignment = Alignment(horizontal="center", vertical="center")
            elif col_idx == 4:
                c.number_format = QTY_FORMAT
                c.alignment = Alignment(horizontal="right", vertical="center")
            elif col_idx in (5, 6):
                c.number_format = PACK_FORMAT
                c.alignment = Alignment(horizontal="right", vertical="center")
                if col_idx == 6:
                    c.fill = ACCENT_FILL
                    c.font = Font(name="Calibri", size=10, bold=True, color="1D4ED8")
            elif col_idx in (7, 8, 9, 10):
                c.number_format = IDR_FORMAT
                c.alignment = Alignment(horizontal="right", vertical="center")
                if col_idx == 8:
                    c.fill = EDITABLE_FILL
        curr_lab_row += 1

    lab_total_row = curr_lab_row
    has_lab = len(rap.tenaga_lines) > 0
    ws_lab.cell(row=lab_total_row, column=2, value="SUBTOTAL ANGGARAN TENAGA KERJA")
    ws_lab.cell(
        row=lab_total_row,
        column=4,
        value=f"=SUM(D{lab_start_row}:D{curr_lab_row - 1})" if has_lab else 0,
    )
    ws_lab.cell(
        row=lab_total_row,
        column=5,
        value=f"=SUM(E{lab_start_row}:E{curr_lab_row - 1})" if has_lab else 0,
    )
    ws_lab.cell(
        row=lab_total_row,
        column=6,
        value=f"=SUM(F{lab_start_row}:F{curr_lab_row - 1})" if has_lab else 0,
    )
    ws_lab.cell(
        row=lab_total_row,
        column=9,
        value=f"=SUM(I{lab_start_row}:I{curr_lab_row - 1})" if has_lab else 0,
    )
    ws_lab.cell(
        row=lab_total_row,
        column=10,
        value=f"=SUM(J{lab_start_row}:J{curr_lab_row - 1})" if has_lab else 0,
    )
    for col_idx in range(1, 11):
        c = ws_lab.cell(row=lab_total_row, column=col_idx)
        c.fill = TOTAL_FILL
        c.border = BORDER_TOTAL
        c.font = Font(name="Calibri", size=10, bold=True)
        if col_idx == 4:
            c.number_format = QTY_FORMAT
        elif col_idx in (5, 6):
            c.number_format = PACK_FORMAT
        elif col_idx in (9, 10):
            c.number_format = IDR_FORMAT

    # Section B: Sewa Peralatan
    eq_title_row = lab_total_row + 2
    ws_lab.cell(row=eq_title_row, column=1, value="B. KEBUTUHAN SEWA PERALATAN").font = Font(
        name="Calibri", size=11, bold=True, color="0F172A"
    )
    eq_header_row = eq_title_row + 1
    eq_headers = [
        "Kode",
        "Uraian Peralatan",
        "Satuan AHSP",
        "Qty Teoritis",
        "Satuan Sewa",
        "Konversi / Satuan Sewa",
        "Qty Sewa (PO)",
        "Qty Setara Sewa",
        "Tarif RAP (Rp/Satuan AHSP)",
        "Anggaran Peralatan RAP (Rp)",
    ]
    for col_idx, h in enumerate(eq_headers, start=1):
        c = ws_lab.cell(row=eq_header_row, column=col_idx, value=h)
        c.font = Font(name="Calibri", size=10, bold=True, color="FFFFFF")
        c.fill = SUBHEADER_FILL
        c.alignment = Alignment(horizontal="center", vertical="center", wrap_text=True)
        c.border = BORDER_ALL
    ws_lab.row_dimensions[eq_header_row].height = 26

    eq_start_row = eq_header_row + 1
    curr_eq_row = eq_start_row
    for line in rap.peralatan_lines:
        vals = [
            line.resource_id,
            line.name,
            line.base_unit,
            float(line.raw_quantity),
            line.market_unit,
            float(line.pack_size),
            f"=IF(D{curr_eq_row}>0,MAX(1,ROUNDUP(D{curr_eq_row}/F{curr_eq_row},0)),0)",
            f"=ROUND(G{curr_eq_row}*F{curr_eq_row},4)",
            float(line.rap_unit_price),
            f"=ROUND(H{curr_eq_row}*I{curr_eq_row},2)",
        ]
        for col_idx, val in enumerate(vals, start=1):
            c = ws_lab.cell(row=curr_eq_row, column=col_idx, value=val)
            c.border = BORDER_ALL
            c.font = Font(name="Calibri", size=10)
            if col_idx in (1, 3, 5):
                c.alignment = Alignment(horizontal="center", vertical="center")
            elif col_idx in (4, 6, 8):
                c.number_format = QTY_FORMAT
                c.alignment = Alignment(horizontal="right", vertical="center")
            elif col_idx == 7:
                c.number_format = PACK_FORMAT
                c.alignment = Alignment(horizontal="right", vertical="center")
                c.fill = ACCENT_FILL
            elif col_idx in (9, 10):
                c.number_format = IDR_FORMAT
                c.alignment = Alignment(horizontal="right", vertical="center")
                if col_idx == 9:
                    c.fill = EDITABLE_FILL
        curr_eq_row += 1

    eq_total_row = curr_eq_row
    has_eq = len(rap.peralatan_lines) > 0
    ws_lab.cell(row=eq_total_row, column=2, value="SUBTOTAL SEWA PERALATAN")
    ws_lab.cell(
        row=eq_total_row,
        column=10,
        value=f"=SUM(J{eq_start_row}:J{curr_eq_row - 1})" if has_eq else 0,
    )
    for col_idx in range(1, 11):
        c = ws_lab.cell(row=eq_total_row, column=col_idx)
        c.fill = TOTAL_FILL
        c.border = BORDER_TOTAL
        c.font = Font(name="Calibri", size=10, bold=True)
        if col_idx == 10:
            c.number_format = IDR_FORMAT

    # ------------------------------------------------------------------
    # Sheet 1: Ringkasan_RAP_vs_RAB (Cross-sheet live links)
    # ------------------------------------------------------------------
    ws_summary["A1"] = "RINGKASAN RENCANA ANGGARAN PELAKSANAAN (RAP) vs RAB"
    ws_summary["A1"].font = Font(name="Calibri", size=14, bold=True, color="0F172A")
    ws_summary["A2"] = (
        f"Proyek: {rap.project_name} | Wilayah: {rap.region_name} (IKK {rap.ikk_multiplier}x) | "
        f"Waste Default: {rap.default_material_waste_pct}% | Semen {rap.cement_bag_kg} kg | Besi Ø{rap.rebar_diameter_mm} mm"
    )
    ws_summary["A2"].font = Font(name="Calibri", size=10, italic=True, color="475569")

    sum_headers = ["Komponen Anggaran", "Keterangan", "Nilai (Rp)", "Porsi / Margin (%)"]
    for col_idx, h in enumerate(sum_headers, start=1):
        c = ws_summary.cell(row=4, column=col_idx, value=h)
        c.font = Font(name="Calibri", size=10, bold=True, color="FFFFFF")
        c.fill = HEADER_FILL
        c.alignment = Alignment(horizontal="center", vertical="center")
        c.border = BORDER_ALL

    summary_rows = [
        ("1. Nilai Kontrak RAB (Sebelum PPN)", "Total RAB Modul 1 (termasuk Overhead & Profit)", float(rap.rab_before_tax), None, False, False),
        ("2. PPN RAB", f"PPN {rap.ppn_pct}%", float(rap.rab_ppn), None, False, False),
        ("3. Nilai Kontrak RAB (Termasuk PPN)", "Grand Total Kontrak", "=C5+C6", None, True, False),
        ("4. RAP Belanja Material (PO)", "Link ke Daftar_Belanja_Material (termasuk waste & pembulatan kemasan)", f"=Daftar_Belanja_Material!N{mat_total_row}", "=IF(C12>0,C8/C12,0)", False, False),
        ("5. RAP Anggaran Tenaga Kerja", "Link ke Rekap_Tenaga_Alat (OH dibulatkan)", f"=Rekap_Tenaga_Alat!J{lab_total_row}", "=IF(C12>0,C9/C12,0)", False, False),
        ("6. RAP Sewa Peralatan", "Link ke Rekap_Tenaga_Alat (hari sewa)", f"=Rekap_Tenaga_Alat!J{eq_total_row}", "=IF(C12>0,C10/C12,0)", False, False),
        ("7. RAP Net Material (Qty + Waste, Non-Bulat)", "Biaya teoritis sebelum pembulatan kemasan pasar", f"=Daftar_Belanja_Material!M{mat_total_row}", None, False, False),
        ("8. TOTAL RAP BELANJA PROYEK (PO)", "Total Belanja Material + Tenaga + Peralatan", "=C8+C9+C10", "=IF(C12>0,1,0)", True, False),
        ("9. PROYEKSI MARGIN KOTOR (RAB - RAP PO)", "Selisih Nilai Kontrak (excl. PPN) dikurangi Total RAP PO", "=C5-C12", "=IF(C5>0,C13/C5,0)", True, True),
    ]

    for idx, (label, note, val_formula, pct_formula, is_bold, is_highlight) in enumerate(
        summary_rows, start=5
    ):
        c1 = ws_summary.cell(row=idx, column=1, value=label)
        c2 = ws_summary.cell(row=idx, column=2, value=note)
        c3 = ws_summary.cell(row=idx, column=3, value=val_formula)
        c4 = ws_summary.cell(row=idx, column=4, value=pct_formula)

        for col_idx, c in enumerate((c1, c2, c3, c4), start=1):
            c.border = BORDER_TOTAL if is_bold else BORDER_ALL
            c.font = Font(name="Calibri", size=10, bold=is_bold)
            if is_highlight:
                c.fill = TOTAL_FILL
            elif is_bold:
                c.fill = SECTION_FILL
            if col_idx == 3:
                c.number_format = IDR_FORMAT
                c.alignment = Alignment(horizontal="right", vertical="center")
            elif col_idx == 4 and pct_formula is not None:
                c.number_format = PCT_FORMAT
                c.alignment = Alignment(horizontal="right", vertical="center")

    # Auto-adjust column widths across all 3 sheets
    for ws, min_w in ((ws_summary, 16), (ws_mat, 12), (ws_lab, 12)):
        for col in ws.columns:
            max_len = 0
            col_letter = get_column_letter(col[0].column)
            for cell in col:
                if cell.row <= 2:
                    continue
                val_str = str(cell.value or "")
                if val_str.startswith("="):
                    val_str = "Rp 999.999.999,00"
                max_len = max(max_len, len(val_str))
            ws.column_dimensions[col_letter].width = max(min_w, min(max_len + 4, 42))

    buf = BytesIO()
    wb.save(buf)
    buf.seek(0)
    return buf.getvalue()
