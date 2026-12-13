"""Formula-Live Excel (.xlsx) RAB Exporter using openpyxl.

Generates a 3-sheet professional Indonesian Construction RAB workbook:
  1. Rekapitulasi_RAB — Live cross-sheet links to Analisa_AHS + SUM & PPN formulas
  2. Analisa_AHS      — Full AHSP PUPR breakdowns with live links to Daftar_HSD
  3. Daftar_HSD       — Editable resource unit prices (editing here cascades everywhere!)
"""

from __future__ import annotations

from decimal import Decimal
from io import BytesIO

from openpyxl import Workbook
from openpyxl.styles import Alignment, Border, Font, PatternFill, Side
from openpyxl.utils import get_column_letter

from app.modules.m1_ahsp.schemas import BatchCalculationResponse

IDR_FORMAT = '#,##0.00'
COEF_FORMAT = '0.0000'
VOL_FORMAT = '#,##0.00'

HEADER_FILL = PatternFill("solid", fgColor="0F172A")
SUBHEADER_FILL = PatternFill("solid", fgColor="1E293B")
SECTION_FILL = PatternFill("solid", fgColor="E2E8F0")
ACCENT_FILL = PatternFill("solid", fgColor="DBEAFE")
TOTAL_FILL = PatternFill("solid", fgColor="DCFCE7")

THIN_SIDE = Side(style="thin", color="CBD5E1")
MED_BOTTOM = Side(style="medium", color="0F172A")
BORDER_ALL = Border(left=THIN_SIDE, right=THIN_SIDE, top=THIN_SIDE, bottom=THIN_SIDE)
BORDER_TOTAL = Border(left=THIN_SIDE, right=THIN_SIDE, top=THIN_SIDE, bottom=MED_BOTTOM)


def build_rab_excel(batch: BatchCalculationResponse) -> bytes:
    wb = Workbook()
    ws_rekap = wb.active
    ws_rekap.title = "Rekapitulasi_RAB"
    ws_ahs = wb.create_sheet("Analisa_AHS")
    ws_hsd = wb.create_sheet("Daftar_HSD")

    # ------------------------------------------------------------------
    # Sheet 3: Daftar_HSD (collect unique resources used across batch)
    # ------------------------------------------------------------------
    ws_hsd["A1"] = "DAFTAR HARGA SATUAN DASAR (HSD)"
    ws_hsd["A1"].font = Font(name="Calibri", size=14, bold=True, color="0F172A")
    ws_hsd["A2"] = f"Proyek: {batch.project_name} | Wilayah: {batch.region_name} (IKK {batch.ikk_multiplier}x) | Ubah harga di kolom E untuk re-kalkulasi otomatis"
    ws_hsd["A2"].font = Font(name="Calibri", size=10, italic=True, color="475569")

    hsd_headers = ["Kode", "Kategori", "Uraian Sumber Daya", "Satuan", "Harga Satuan (Rp)"]
    for col_idx, h in enumerate(hsd_headers, start=1):
        cell = ws_hsd.cell(row=4, column=col_idx, value=h)
        cell.font = Font(name="Calibri", size=10, bold=True, color="FFFFFF")
        cell.fill = HEADER_FILL
        cell.alignment = Alignment(horizontal="center", vertical="center")
        cell.border = BORDER_ALL

    unique_resources: dict[str, tuple[str, str, str, Decimal]] = {}
    for res in batch.results:
        for line in res.tenaga_items + res.bahan_items + res.peralatan_items:
            if line.resource_id not in unique_resources:
                unique_resources[line.resource_id] = (
                    line.type.upper(),
                    line.name,
                    line.unit,
                    line.unit_price,
                )

    hsd_row_map: dict[str, int] = {}
    curr_hsd_row = 5
    for res_id in sorted(unique_resources.keys()):
        r_type, r_name, r_unit, r_price = unique_resources[res_id]
        hsd_row_map[res_id] = curr_hsd_row
        values = [res_id, r_type, r_name, r_unit, float(r_price)]
        for col_idx, val in enumerate(values, start=1):
            c = ws_hsd.cell(row=curr_hsd_row, column=col_idx, value=val)
            c.border = BORDER_ALL
            c.font = Font(name="Calibri", size=10)
            if col_idx in (1, 2, 4):
                c.alignment = Alignment(horizontal="center")
            elif col_idx == 5:
                c.number_format = IDR_FORMAT
                c.alignment = Alignment(horizontal="right")
                c.fill = PatternFill("solid", fgColor="FEF9C3")  # Editable highlight
        curr_hsd_row += 1

    # ------------------------------------------------------------------
    # Sheet 2: Analisa_AHS (live links to Daftar_HSD)
    # ------------------------------------------------------------------
    ws_ahs["A1"] = "ANALISA HARGA SATUAN PEKERJAAN (AHSP PUPR — DETERMINISTIC)"
    ws_ahs["A1"].font = Font(name="Calibri", size=14, bold=True, color="0F172A")
    ws_ahs["A2"] = f"Proyek: {batch.project_name} | Overhead & Profit: {batch.overhead_pct}%"
    ws_ahs["A2"].font = Font(name="Calibri", size=10, italic=True, color="475569")

    ahs_hsp_rows: dict[int, int] = {}  # index in batch.results -> HSP row number in Analisa_AHS
    curr_ahs_row = 4
    overhead_rate = float(batch.overhead_pct / Decimal("100"))

    for item_idx, res in enumerate(batch.results):
        # Item banner
        ws_ahs.merge_cells(start_row=curr_ahs_row, start_column=1, end_row=curr_ahs_row, end_column=7)
        banner = ws_ahs.cell(
            row=curr_ahs_row,
            column=1,
            value=f"[{res.ahsp_code}] {res.ahsp_name} (per 1 {res.unit}) — {res.regulation_ref}",
        )
        banner.font = Font(name="Calibri", size=11, bold=True, color="FFFFFF")
        banner.fill = SUBHEADER_FILL
        banner.alignment = Alignment(horizontal="left", vertical="center")
        curr_ahs_row += 1

        # Table header
        ahs_cols = [
            "No",
            "Uraian Komponen",
            "Kode",
            "Satuan",
            "Koefisien",
            "Harga Satuan (Rp)",
            "Jumlah Harga (Rp)",
        ]
        for col_idx, h in enumerate(ahs_cols, start=1):
            c = ws_ahs.cell(row=curr_ahs_row, column=col_idx, value=h)
            c.font = Font(name="Calibri", size=10, bold=True, color="FFFFFF")
            c.fill = HEADER_FILL
            c.alignment = Alignment(horizontal="center")
            c.border = BORDER_ALL
        curr_ahs_row += 1

        section_subtotal_rows: list[int] = []
        sections = [
            ("A", "TENAGA KERJA", res.tenaga_items),
            ("B", "BAHAN / MATERIAL", res.bahan_items),
            ("C", "PERALATAN", res.peralatan_items),
        ]

        for sec_code, sec_title, lines in sections:
            ws_ahs.merge_cells(start_row=curr_ahs_row, start_column=2, end_row=curr_ahs_row, end_column=7)
            c_code = ws_ahs.cell(row=curr_ahs_row, column=1, value=sec_code)
            c_title = ws_ahs.cell(row=curr_ahs_row, column=2, value=sec_title)
            for col_i in range(1, 8):
                cell = ws_ahs.cell(row=curr_ahs_row, column=col_i)
                cell.fill = SECTION_FILL
                cell.font = Font(name="Calibri", size=10, bold=True)
                cell.border = BORDER_ALL
            c_code.alignment = Alignment(horizontal="center")
            curr_ahs_row += 1

            start_line_row = curr_ahs_row
            for line_num, line in enumerate(lines, start=1):
                hsd_row = hsd_row_map[line.resource_id]
                row_vals = [
                    line_num,
                    line.name,
                    line.resource_id,
                    line.unit,
                    float(line.coefficient),
                    f"=Daftar_HSD!E{hsd_row}",
                    f"=ROUND(E{curr_ahs_row}*F{curr_ahs_row}, 2)",
                ]
                for col_idx, val in enumerate(row_vals, start=1):
                    c = ws_ahs.cell(row=curr_ahs_row, column=col_idx, value=val)
                    c.font = Font(name="Calibri", size=10)
                    c.border = BORDER_ALL
                    if col_idx in (1, 3, 4):
                        c.alignment = Alignment(horizontal="center")
                    elif col_idx == 5:
                        c.number_format = COEF_FORMAT
                        c.alignment = Alignment(horizontal="right")
                    elif col_idx in (6, 7):
                        c.number_format = IDR_FORMAT
                        c.alignment = Alignment(horizontal="right")
                curr_ahs_row += 1

            end_line_row = curr_ahs_row - 1

            # Section subtotal row
            ws_ahs.merge_cells(start_row=curr_ahs_row, start_column=1, end_row=curr_ahs_row, end_column=6)
            sub_lbl = ws_ahs.cell(row=curr_ahs_row, column=1, value=f"JUMLAH HARGA {sec_title} ({sec_code})")
            sub_lbl.alignment = Alignment(horizontal="right")
            sub_formula = f"=SUM(G{start_line_row}:G{end_line_row})" if lines else "=0"
            sub_val = ws_ahs.cell(row=curr_ahs_row, column=7, value=sub_formula)
            for col_i in range(1, 8):
                cell = ws_ahs.cell(row=curr_ahs_row, column=col_i)
                cell.font = Font(name="Calibri", size=10, bold=True)
                cell.border = BORDER_ALL
            sub_val.number_format = IDR_FORMAT
            sub_val.alignment = Alignment(horizontal="right")
            section_subtotal_rows.append(curr_ahs_row)
            curr_ahs_row += 1

        # D. Direct cost (A + B + C)
        row_d = curr_ahs_row
        ws_ahs.merge_cells(start_row=row_d, start_column=1, end_row=row_d, end_column=6)
        ws_ahs.cell(row=row_d, column=1, value="D. Jumlah Harga Tenaga, Bahan dan Peralatan (A + B + C)").alignment = Alignment(horizontal="right")
        c_d = ws_ahs.cell(
            row=row_d,
            column=7,
            value=f"=G{section_subtotal_rows[0]}+G{section_subtotal_rows[1]}+G{section_subtotal_rows[2]}",
        )
        for col_i in range(1, 8):
            cell = ws_ahs.cell(row=row_d, column=col_i)
            cell.font = Font(name="Calibri", size=10, bold=True)
            cell.fill = ACCENT_FILL
            cell.border = BORDER_ALL
        c_d.number_format = IDR_FORMAT
        c_d.alignment = Alignment(horizontal="right")
        curr_ahs_row += 1

        # E. Overhead & Profit
        row_e = curr_ahs_row
        ws_ahs.merge_cells(start_row=row_e, start_column=1, end_row=row_e, end_column=6)
        ws_ahs.cell(row=row_e, column=1, value=f"E. Biaya Umum & Keuntungan ({batch.overhead_pct}% × D)").alignment = Alignment(horizontal="right")
        c_e = ws_ahs.cell(row=row_e, column=7, value=f"=ROUND(G{row_d}*{overhead_rate}, 2)")
        for col_i in range(1, 8):
            cell = ws_ahs.cell(row=row_e, column=col_i)
            cell.font = Font(name="Calibri", size=10)
            cell.border = BORDER_ALL
        c_e.number_format = IDR_FORMAT
        c_e.alignment = Alignment(horizontal="right")
        curr_ahs_row += 1

        # F. Unit Price HSP (D + E)
        row_f = curr_ahs_row
        ws_ahs.merge_cells(start_row=row_f, start_column=1, end_row=row_f, end_column=6)
        ws_ahs.cell(row=row_f, column=1, value=f"F. HARGA SATUAN PEKERJAAN / HSP (D + E) per 1 {res.unit}").alignment = Alignment(horizontal="right")
        c_f = ws_ahs.cell(row=row_f, column=7, value=f"=G{row_d}+G{row_e}")
        for col_i in range(1, 8):
            cell = ws_ahs.cell(row=row_f, column=col_i)
            cell.font = Font(name="Calibri", size=10, bold=True, color="065F46")
            cell.fill = TOTAL_FILL
            cell.border = BORDER_TOTAL
        c_f.number_format = IDR_FORMAT
        c_f.alignment = Alignment(horizontal="right")

        ahs_hsp_rows[item_idx] = row_f
        curr_ahs_row += 2

    # ------------------------------------------------------------------
    # Sheet 1: Rekapitulasi_RAB (links directly to Analisa_AHS HSP rows)
    # ------------------------------------------------------------------
    ws_rekap["A1"] = "REKAPITULASI RENCANA ANGGARAN BIAYA (RAB)"
    ws_rekap["A1"].font = Font(name="Calibri", size=15, bold=True, color="0F172A")
    ws_rekap["A2"] = f"Proyek: {batch.project_name} | Wilayah: {batch.region_name} (IKK {batch.ikk_multiplier}x) | Deterministic AHSP Engine"
    ws_rekap["A2"].font = Font(name="Calibri", size=10, italic=True, color="475569")

    rekap_headers = [
        "No",
        "Kode AHSP",
        "Uraian Pekerjaan",
        "Satuan",
        "Volume",
        "Harga Satuan (Rp)",
        "Jumlah Harga (Rp)",
    ]
    for col_idx, h in enumerate(rekap_headers, start=1):
        c = ws_rekap.cell(row=4, column=col_idx, value=h)
        c.font = Font(name="Calibri", size=10, bold=True, color="FFFFFF")
        c.fill = HEADER_FILL
        c.alignment = Alignment(horizontal="center", vertical="center")
        c.border = BORDER_ALL

    start_rekap_row = 5
    curr_rekap_row = start_rekap_row
    for item_idx, res in enumerate(batch.results):
        hsp_row = ahs_hsp_rows[item_idx]
        vals = [
            item_idx + 1,
            res.ahsp_code,
            res.ahsp_name,
            res.unit,
            float(res.volume),
            f"=Analisa_AHS!G{hsp_row}",
            f"=ROUND(E{curr_rekap_row}*F{curr_rekap_row}, 2)",
        ]
        for col_idx, val in enumerate(vals, start=1):
            c = ws_rekap.cell(row=curr_rekap_row, column=col_idx, value=val)
            c.font = Font(name="Calibri", size=10)
            c.border = BORDER_ALL
            if col_idx in (1, 2, 4):
                c.alignment = Alignment(horizontal="center")
            elif col_idx == 5:
                c.number_format = VOL_FORMAT
                c.alignment = Alignment(horizontal="right")
                c.fill = PatternFill("solid", fgColor="FEF9C3")  # Editable volume highlight
            elif col_idx in (6, 7):
                c.number_format = IDR_FORMAT
                c.alignment = Alignment(horizontal="right")
        curr_rekap_row += 1

    end_rekap_row = curr_rekap_row - 1

    # Subtotal before PPN
    row_sub = curr_rekap_row
    ws_rekap.merge_cells(start_row=row_sub, start_column=1, end_row=row_sub, end_column=6)
    ws_rekap.cell(row=row_sub, column=1, value="JUMLAH HARGA PEKERJAAN (SEBELUM PPN)").alignment = Alignment(horizontal="right")
    c_sub = ws_rekap.cell(row=row_sub, column=7, value=f"=SUM(G{start_rekap_row}:G{end_rekap_row})")
    for col_i in range(1, 8):
        cell = ws_rekap.cell(row=row_sub, column=col_i)
        cell.font = Font(name="Calibri", size=10, bold=True)
        cell.fill = ACCENT_FILL
        cell.border = BORDER_ALL
    c_sub.number_format = IDR_FORMAT
    c_sub.alignment = Alignment(horizontal="right")

    # PPN
    row_ppn = row_sub + 1
    ppn_rate = float(batch.ppn_pct / Decimal("100"))
    ws_rekap.merge_cells(start_row=row_ppn, start_column=1, end_row=row_ppn, end_column=6)
    ws_rekap.cell(row=row_ppn, column=1, value=f"PPN ({batch.ppn_pct}%)").alignment = Alignment(horizontal="right")
    c_ppn = ws_rekap.cell(row=row_ppn, column=7, value=f"=ROUND(G{row_sub}*{ppn_rate}, 2)")
    for col_i in range(1, 8):
        cell = ws_rekap.cell(row=row_ppn, column=col_i)
        cell.font = Font(name="Calibri", size=10)
        cell.border = BORDER_ALL
    c_ppn.number_format = IDR_FORMAT
    c_ppn.alignment = Alignment(horizontal="right")

    # Grand Total
    row_grand = row_ppn + 1
    ws_rekap.merge_cells(start_row=row_grand, start_column=1, end_row=row_grand, end_column=6)
    ws_rekap.cell(row=row_grand, column=1, value="GRAND TOTAL ESTIMASI RAB (TERMASUK PPN)").alignment = Alignment(horizontal="right")
    c_grand = ws_rekap.cell(row=row_grand, column=7, value=f"=G{row_sub}+G{row_ppn}")
    for col_i in range(1, 8):
        cell = ws_rekap.cell(row=row_grand, column=col_i)
        cell.font = Font(name="Calibri", size=11, bold=True, color="065F46")
        cell.fill = TOTAL_FILL
        cell.border = BORDER_TOTAL
    c_grand.number_format = IDR_FORMAT
    c_grand.alignment = Alignment(horizontal="right")

    # Column widths for clean presentation
    rekap_widths = {1: 6, 2: 14, 3: 54, 4: 10, 5: 12, 6: 22, 7: 24}
    for col_idx, w in rekap_widths.items():
        ws_rekap.column_dimensions[get_column_letter(col_idx)].width = w

    ahs_widths = {1: 6, 2: 46, 3: 10, 4: 10, 5: 14, 6: 20, 7: 22}
    for col_idx, w in ahs_widths.items():
        ws_ahs.column_dimensions[get_column_letter(col_idx)].width = w

    hsd_widths = {1: 10, 2: 14, 3: 44, 4: 10, 5: 22}
    for col_idx, w in hsd_widths.items():
        ws_hsd.column_dimensions[get_column_letter(col_idx)].width = w

    buf = BytesIO()
    wb.save(buf)
    buf.seek(0)
    return buf.getvalue()
