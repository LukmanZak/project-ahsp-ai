"""Deterministic Purchase Order (PO) PDF Exporter for Modul 2 (RAP & Belanja).

Generates an A4 Purchase Order / Rekap Belanja Material PDF from exact Decimal
RAPAnalysisResponse data (Zero LLM Math).
"""

from __future__ import annotations

from datetime import datetime, timedelta, timezone

from fpdf import FPDF

from app.modules.m1_ahsp.calculator import fmt_coef, fmt_idr
from app.modules.m1_ahsp.pdf_exporter import _latin1_safe
from app.modules.m2_rap.schemas import RAPAnalysisResponse


class _PurchaseOrderPDF(FPDF):
    def __init__(self, doc_no: str, company_name: str) -> None:
        super().__init__(orientation="P", unit="mm", format="A4")
        self.doc_no = _latin1_safe(doc_no)
        self.company_name = _latin1_safe(company_name)
        self.set_auto_page_break(auto=True, margin=18)

    def footer(self) -> None:
        self.set_y(-13)
        self.set_draw_color(226, 232, 240)
        self.line(14, self.get_y(), 196, self.get_y())
        self.ln(2)
        self.set_font("Helvetica", "", 8)
        self.set_text_color(100, 116, 139)
        self.cell(
            120,
            5,
            _latin1_safe(f"{self.company_name} | {self.doc_no} | Modul 2 RAP/PO"),
            align="L",
        )
        self.cell(0, 5, f"Halaman {self.page_no()}/{{nb}}", align="R")


def _fmt_num(val: object) -> str:
    s = fmt_coef(val).rstrip("0").rstrip(".")
    return s or "0"


def build_po_pdf(
    rap: RAPAnalysisResponse,
    company_name: str = "PT Konstruksi Presisi Nusantara",
    supplier_name: str = "TB / Supplier Bahan Bangunan",
    delivery_address: str = "Lokasi Proyek",
    notes: str = "",
) -> bytes:
    """Builds a clean Purchase Order (PO) PDF from deterministic Modul 2 RAP analysis."""
    now_wib = datetime.now(timezone(timedelta(hours=7)))
    date_str = now_wib.strftime("%d %b %Y")
    doc_no = f"PO/{now_wib.strftime('%Y%m%d')}/{abs(hash(rap.project_name)) % 9000 + 1000}"

    pdf = _PurchaseOrderPDF(doc_no=doc_no, company_name=company_name)
    pdf.alias_nb_pages()
    pdf.add_page()

    # Header
    pdf.set_fill_color(15, 17, 21)
    pdf.rect(14, 12, 8, 8, style="F")
    pdf.set_fill_color(37, 99, 235)
    pdf.rect(14, 12, 3, 8, style="F")

    pdf.set_xy(25, 11.5)
    pdf.set_font("Helvetica", "B", 14)
    pdf.set_text_color(15, 17, 21)
    pdf.cell(105, 6, _latin1_safe(company_name), ln=0)

    pdf.set_font("Helvetica", "B", 12)
    pdf.set_text_color(37, 99, 235)
    pdf.cell(0, 6, "PURCHASE ORDER (PO)", align="R", ln=1)

    pdf.set_x(25)
    pdf.set_font("Helvetica", "", 8.5)
    pdf.set_text_color(100, 116, 139)
    pdf.cell(105, 4.5, "Daftar Pengadaan Material Terkonversi Satuan Pasar (RAP)", ln=0)
    pdf.cell(0, 4.5, _latin1_safe(f"No: {doc_no} | Tgl: {date_str}"), align="R", ln=1)

    pdf.ln(4)
    pdf.set_draw_color(226, 232, 240)
    pdf.line(14, pdf.get_y(), 196, pdf.get_y())
    pdf.ln(4)

    # Metadata
    y_meta = pdf.get_y()
    pdf.set_fill_color(248, 250, 252)
    pdf.set_draw_color(226, 232, 240)
    pdf.rect(14, y_meta, 182, 22, style="FD")

    pdf.set_xy(18, y_meta + 2.5)
    pdf.set_font("Helvetica", "B", 8)
    pdf.set_text_color(100, 116, 139)
    pdf.cell(90, 4, "PROYEK & ALAMAT KIRIM", ln=0)
    pdf.cell(0, 4, "KEPADA SUPPLIER / PARAMETER BELANJA", ln=1)

    pdf.set_x(18)
    pdf.set_font("Helvetica", "B", 10)
    pdf.set_text_color(15, 17, 21)
    pdf.cell(90, 5.5, _latin1_safe(rap.project_name[:44]), ln=0)
    pdf.cell(0, 5.5, _latin1_safe(supplier_name[:42]), ln=1)

    pdf.set_x(18)
    pdf.set_font("Helvetica", "", 8.3)
    pdf.set_text_color(71, 85, 105)
    pdf.cell(90, 5, _latin1_safe(f"Kirim ke: {delivery_address[:45]}"), ln=0)
    pdf.cell(
        0,
        5,
        _latin1_safe(
            f"Waste {rap.default_material_waste_pct}% | Diskon {rap.rap_discount_pct}% | Semen {rap.cement_bag_kg}kg | Besi Dia.{rap.rebar_diameter_mm}"
        ),
        ln=1,
    )
    pdf.set_y(y_meta + 26)

    # Material PO Table
    col_w = [10, 15, 57, 20, 26, 24, 30]  # 182 mm

    def _draw_mat_header() -> None:
        pdf.set_fill_color(15, 17, 21)
        pdf.set_text_color(255, 255, 255)
        pdf.set_font("Helvetica", "B", 8)
        headers = ["No", "Kode", "Nama Material", "Qty Order", "Satuan Belanja", "Harga Satuan", "Subtotal Order"]
        aligns = ["C", "L", "L", "R", "L", "R", "R"]
        for w, h, a in zip(col_w, headers, aligns):
            pdf.cell(w, 7, h, align=a, fill=True)
        pdf.ln()

    _draw_mat_header()

    for idx, line in enumerate(rap.bahan_lines, start=1):
        if pdf.get_y() > 265:
            pdf.add_page()
            _draw_mat_header()
        # Unit price per market pack
        pack_unit_price = line.rap_unit_price * line.pack_size
        pdf.set_font("Helvetica", "", 8)
        pdf.set_text_color(51, 65, 85)
        pdf.set_draw_color(226, 232, 240)
        pdf.cell(col_w[0], 6.4, str(idx), border="B", align="C")
        pdf.cell(col_w[1], 6.4, _latin1_safe(line.resource_id), border="B", align="L")
        pdf.cell(col_w[2], 6.4, _latin1_safe(line.name[:34]), border="B", align="L")
        pdf.set_font("Helvetica", "B", 8)
        pdf.set_text_color(15, 17, 21)
        pdf.cell(col_w[3], 6.4, _latin1_safe(_fmt_num(line.market_pack_qty)), border="B", align="R")
        pdf.set_font("Helvetica", "", 7.8)
        pdf.set_text_color(71, 85, 105)
        pdf.cell(col_w[4], 6.4, _latin1_safe(line.market_unit[:18]), border="B", align="L")
        pdf.cell(col_w[5], 6.4, _latin1_safe(fmt_idr(pack_unit_price)), border="B", align="R")
        pdf.set_font("Helvetica", "B", 8)
        pdf.set_text_color(15, 17, 21)
        pdf.cell(col_w[6], 6.4, _latin1_safe(fmt_idr(line.rap_order_cost)), border="B", align="R")
        pdf.ln()

    # Summary block
    if pdf.get_y() > 220:
        pdf.add_page()
    pdf.ln(5)
    y_sum = pdf.get_y()

    # Left: Workforce & Notes
    pdf.set_xy(14, y_sum)
    pdf.set_font("Helvetica", "B", 8.5)
    pdf.set_text_color(15, 17, 21)
    pdf.cell(100, 5, "Ringkasan Tenaga Kerja & Catatan PO:", ln=1)
    pdf.set_font("Helvetica", "", 8)
    pdf.set_text_color(71, 85, 105)
    workforce_note = (
        f"- Total kebutuhan tenaga kerja: {_fmt_num(rap.total_labor_rounded_oh)} OH "
        f"(estimasi {rap.recommended_total_crew} pekerja untuk {rap.target_duration_days} hari).\n"
        f"- Anggaran Tenaga: {fmt_idr(rap.rap_tenaga_order)} | Peralatan: {fmt_idr(rap.rap_peralatan_order)}.\n"
    )
    if notes.strip():
        workforce_note += f"- Catatan: {notes.strip()}"
    pdf.multi_cell(102, 4.3, _latin1_safe(workforce_note))

    # Right: PO & Margin Card
    pdf.set_xy(120, y_sum)
    pdf.set_fill_color(248, 250, 252)
    pdf.set_draw_color(203, 213, 225)
    pdf.rect(120, y_sum, 76, 29, style="FD")

    pdf.set_xy(123, y_sum + 2.5)
    pdf.set_font("Helvetica", "", 8.2)
    pdf.set_text_color(71, 85, 105)
    pdf.cell(35, 5, "Total PO Material", align="L")
    pdf.set_font("Helvetica", "B", 8.5)
    pdf.set_text_color(15, 17, 21)
    pdf.cell(35, 5, _latin1_safe(fmt_idr(rap.rap_bahan_order)), align="R", ln=1)

    pdf.set_x(123)
    pdf.set_font("Helvetica", "", 8.2)
    pdf.set_text_color(71, 85, 105)
    pdf.cell(35, 5, "Total RAP Proyek", align="L")
    pdf.set_font("Helvetica", "B", 8.5)
    pdf.set_text_color(15, 17, 21)
    pdf.cell(35, 5, _latin1_safe(fmt_idr(rap.rap_total_order)), align="R", ln=1)

    pdf.set_x(123)
    pdf.set_font("Helvetica", "", 8.2)
    pdf.set_text_color(71, 85, 105)
    pdf.cell(35, 5, "Kontrak RAB (Excl.)", align="L")
    pdf.set_font("Helvetica", "", 8.2)
    pdf.set_text_color(15, 17, 21)
    pdf.cell(35, 5, _latin1_safe(fmt_idr(rap.rab_before_tax)), align="R", ln=1)

    pdf.set_xy(120, y_sum + 19.5)
    pdf.set_fill_color(15, 17, 21)
    pdf.set_text_color(255, 255, 255)
    pdf.set_font("Helvetica", "B", 8.8)
    pdf.cell(36, 9.5, "  PROYEKSI MARGIN", align="L", fill=True)
    pdf.cell(
        40,
        9.5,
        _latin1_safe(f"{fmt_idr(rap.projected_gross_margin)} ({rap.projected_margin_pct}%)  "),
        align="R",
        fill=True,
    )

    # Signature
    pdf.set_y(max(pdf.get_y() + 14, y_sum + 38))
    if pdf.get_y() > 255:
        pdf.add_page()
    pdf.set_font("Helvetica", "", 8.5)
    pdf.set_text_color(71, 85, 105)
    pdf.cell(90, 5, "Dipesan Oleh (Purchasing / PM),", align="C")
    pdf.cell(90, 5, _latin1_safe(f"Diterima Supplier ({supplier_name[:24]}),"), align="C", ln=1)
    pdf.ln(14)
    pdf.set_font("Helvetica", "B", 8.5)
    pdf.set_text_color(15, 17, 21)
    pdf.cell(90, 5, _latin1_safe(f"( {company_name[:28]} )"), align="C")
    pdf.cell(90, 5, "( ........................................ )", align="C", ln=1)

    raw = pdf.output(dest="S")
    return bytes(raw) if isinstance(raw, (bytes, bytearray)) else raw.encode("latin-1")
