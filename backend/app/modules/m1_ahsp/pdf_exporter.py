"""Deterministic PDF Proposal Exporter for Modul 1 (RAB Penawaran Klien).

Generates a clean, modern construction quotation PDF using `fpdf2` from exact
Decimal calculation outputs (Zero LLM Math).
"""

from __future__ import annotations

from collections import OrderedDict
from datetime import datetime, timedelta, timezone
from decimal import Decimal

from fpdf import FPDF

from app.modules.m1_ahsp.calculator import fmt_coef, fmt_idr, round_money
from app.modules.m1_ahsp.schemas import BatchCalculationResponse, CalculationResult


def _latin1_safe(text: object) -> str:
    """Sanitize Unicode punctuation/units so built-in Helvetica never crashes."""
    s = str(text or "")
    replacements = {
        "—": "-",
        "–": "-",
        "×": "x",
        "±": "+/-",
        "Ø": "Dia.",
        "ø": "dia.",
        "²": "2",
        "³": "3",
        "•": "-",
        "→": "->",
        "·": "-",
        "“": '"',
        "”": '"',
        "‘": "'",
        "’": "'",
        "…": "...",
    }
    for src, dst in replacements.items():
        s = s.replace(src, dst)
    return s.encode("latin-1", errors="replace").decode("latin-1")


class _ProposalPDF(FPDF):
    def __init__(self, doc_number: str, company_name: str) -> None:
        super().__init__(orientation="P", unit="mm", format="A4")
        self.doc_number = _latin1_safe(doc_number)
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
            _latin1_safe(f"{self.company_name} | {self.doc_number} | Zero LLM Math (Decimal)"),
            align="L",
        )
        self.cell(0, 5, f"Halaman {self.page_no()}/{{nb}}", align="R")


def build_rab_proposal_pdf(
    batch: BatchCalculationResponse,
    company_name: str = "PT Konstruksi Presisi Nusantara",
    client_name: str = "Pemilik Proyek",
    valid_days: int = 14,
    notes: str = "",
) -> bytes:
    """Builds a clean A4 quotation PDF from deterministic Modul 1 batch output."""
    now_wib = datetime.now(timezone(timedelta(hours=7)))
    date_str = now_wib.strftime("%d %b %Y")
    valid_str = (now_wib + timedelta(days=max(1, valid_days))).strftime("%d %b %Y")
    doc_no = f"RAB/{now_wib.strftime('%Y%m%d')}/{abs(hash(batch.project_name)) % 9000 + 1000}"

    pdf = _ProposalPDF(doc_number=doc_no, company_name=company_name)
    pdf.alias_nb_pages()
    pdf.add_page()

    # Header bar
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
    pdf.cell(0, 6, "PENAWARAN HARGA (RAB)", align="R", ln=1)

    pdf.set_x(25)
    pdf.set_font("Helvetica", "", 8.5)
    pdf.set_text_color(100, 116, 139)
    pdf.cell(105, 4.5, "Rencana Anggaran Biaya Berbasis AHSP PUPR (Deterministik)", ln=0)
    pdf.cell(0, 4.5, _latin1_safe(f"No: {doc_no} | Tgl: {date_str}"), align="R", ln=1)

    pdf.ln(4)
    pdf.set_draw_color(226, 232, 240)
    pdf.line(14, pdf.get_y(), 196, pdf.get_y())
    pdf.ln(4)

    # Project & Client metadata box
    y_meta = pdf.get_y()
    pdf.set_fill_color(248, 250, 252)
    pdf.set_draw_color(226, 232, 240)
    pdf.rect(14, y_meta, 182, 22, style="FD")

    pdf.set_xy(18, y_meta + 2.5)
    pdf.set_font("Helvetica", "B", 8)
    pdf.set_text_color(100, 116, 139)
    pdf.cell(90, 4, "PROYEK & LOKASI", ln=0)
    pdf.cell(0, 4, "KEPADA / KLIEN & PARAMETER", ln=1)

    pdf.set_x(18)
    pdf.set_font("Helvetica", "B", 10)
    pdf.set_text_color(15, 17, 21)
    pdf.cell(90, 5.5, _latin1_safe(batch.project_name[:46]), ln=0)
    pdf.cell(0, 5.5, _latin1_safe(client_name[:42]), ln=1)

    pdf.set_x(18)
    pdf.set_font("Helvetica", "", 8.5)
    pdf.set_text_color(71, 85, 105)
    pdf.cell(
        90,
        5,
        _latin1_safe(f"Wilayah HSD: {batch.region_name} (IKK {batch.ikk_multiplier}x)"),
        ln=0,
    )
    pdf.cell(
        0,
        5,
        _latin1_safe(
            f"Overhead {batch.overhead_pct}% | PPN {batch.ppn_pct}% | Berlaku s.d. {valid_str}"
        ),
        ln=1,
    )

    pdf.set_y(y_meta + 26)

    # Group items by category preserving order
    grouped: OrderedDict[str, list[CalculationResult]] = OrderedDict()
    for res in batch.results:
        grouped.setdefault(res.category, []).append(res)

    col_w = [10, 22, 68, 17, 13, 25, 27]  # Sum = 182 mm

    def _draw_table_header() -> None:
        pdf.set_fill_color(15, 17, 21)
        pdf.set_text_color(255, 255, 255)
        pdf.set_font("Helvetica", "B", 8)
        headers = ["No", "Kode AHSP", "Uraian Pekerjaan", "Volume", "Sat.", "Harga Satuan", "Jumlah Harga"]
        aligns = ["C", "L", "L", "R", "C", "R", "R"]
        for w, h, a in zip(col_w, headers, aligns):
            pdf.cell(w, 7, h, border=0, align=a, fill=True)
        pdf.ln()

    _draw_table_header()

    roman = ["I", "II", "III", "IV", "V", "VI", "VII", "VIII", "IX", "X", "XI", "XII", "XIII", "XIV"]
    for cat_idx, (cat_name, items) in enumerate(grouped.items()):
        if pdf.get_y() > 258:
            pdf.add_page()
            _draw_table_header()

        cat_label = roman[cat_idx] if cat_idx < len(roman) else str(cat_idx + 1)
        cat_sum = round_money(sum((x.total_before_tax for x in items), Decimal("0")))

        # Category banner row
        pdf.set_fill_color(241, 245, 249)
        pdf.set_text_color(15, 17, 21)
        pdf.set_font("Helvetica", "B", 8.2)
        pdf.cell(sum(col_w[:-1]), 6.2, _latin1_safe(f"  {cat_label}. {cat_name.upper()}"), border="TB", fill=True)
        pdf.cell(col_w[-1], 6.2, _latin1_safe(fmt_idr(cat_sum)), border="TB", align="R", fill=True)
        pdf.ln()

        for row_idx, item in enumerate(items, start=1):
            if pdf.get_y() > 265:
                pdf.add_page()
                _draw_table_header()

            name_text = _latin1_safe(item.ahsp_name)
            if len(name_text) > 78:
                name_text = name_text[:75] + "..."
            row_h = 6.2 if len(name_text) <= 44 else 9.5

            pdf.set_font("Helvetica", "", 8)
            pdf.set_text_color(51, 65, 85)
            y0 = pdf.get_y()
            x0 = 14.0

            pdf.set_xy(x0, y0)
            pdf.cell(col_w[0], row_h, str(row_idx), border="B", align="C")
            pdf.cell(col_w[1], row_h, _latin1_safe(item.ahsp_code), border="B", align="L")

            # Multi-line uraian
            x_desc = pdf.get_x()
            pdf.set_xy(x_desc, y0 + 1.0)
            pdf.multi_cell(col_w[2], 3.9, name_text, border=0, align="L")
            pdf.set_draw_color(226, 232, 240)
            pdf.line(x_desc, y0 + row_h, x_desc + col_w[2], y0 + row_h)

            pdf.set_xy(x_desc + col_w[2], y0)
            pdf.cell(col_w[3], row_h, _latin1_safe(fmt_coef(item.volume).rstrip("0").rstrip(".") or "0"), border="B", align="R")
            pdf.cell(col_w[4], row_h, _latin1_safe(item.unit), border="B", align="C")
            pdf.cell(col_w[5], row_h, _latin1_safe(fmt_idr(item.unit_price_hsp)), border="B", align="R")
            pdf.set_font("Helvetica", "B", 8)
            pdf.set_text_color(15, 17, 21)
            pdf.cell(col_w[6], row_h, _latin1_safe(fmt_idr(item.total_before_tax)), border="B", align="R")
            pdf.set_y(y0 + row_h)

    # Totals Summary Block
    if pdf.get_y() > 228:
        pdf.add_page()
    pdf.ln(5)
    y_tot = pdf.get_y()

    # Left: Terms / Notes
    pdf.set_xy(14, y_tot)
    pdf.set_font("Helvetica", "B", 8.5)
    pdf.set_text_color(15, 17, 21)
    pdf.cell(100, 5, "Catatan & Ketentuan Penawaran:", ln=1)
    pdf.set_font("Helvetica", "", 8)
    pdf.set_text_color(71, 85, 105)
    default_notes = (
        notes.strip()
        or "1. Perhitungan mengacu pada koefisien standar AHSP PUPR.\n"
        "2. Harga belum termasuk perizinan khusus di luar lingkup kerja.\n"
        f"3. Penawaran berlaku selama {valid_days} hari kalender sejak tanggal terbit."
    )
    pdf.multi_cell(102, 4.3, _latin1_safe(default_notes))

    # Right: Summary Card
    pdf.set_xy(120, y_tot)
    pdf.set_fill_color(248, 250, 252)
    pdf.set_draw_color(203, 213, 225)
    pdf.rect(120, y_tot, 76, 25, style="FD")

    pdf.set_xy(123, y_tot + 2.5)
    pdf.set_font("Helvetica", "", 8.5)
    pdf.set_text_color(71, 85, 105)
    pdf.cell(34, 5.5, "Subtotal RAB", align="L")
    pdf.set_font("Helvetica", "B", 8.5)
    pdf.set_text_color(15, 17, 21)
    pdf.cell(36, 5.5, _latin1_safe(fmt_idr(batch.total_before_tax)), align="R", ln=1)

    pdf.set_x(123)
    pdf.set_font("Helvetica", "", 8.5)
    pdf.set_text_color(71, 85, 105)
    pdf.cell(34, 5.5, _latin1_safe(f"PPN ({batch.ppn_pct}%)"), align="L")
    pdf.set_font("Helvetica", "B", 8.5)
    pdf.set_text_color(15, 17, 21)
    pdf.cell(36, 5.5, _latin1_safe(fmt_idr(batch.total_ppn)), align="R", ln=1)

    pdf.set_xy(120, y_tot + 15.5)
    pdf.set_fill_color(15, 17, 21)
    pdf.set_text_color(255, 255, 255)
    pdf.set_font("Helvetica", "B", 9.2)
    pdf.cell(35, 9.5, "  GRAND TOTAL", align="L", fill=True)
    pdf.cell(41, 9.5, _latin1_safe(fmt_idr(batch.grand_total) + "  "), align="R", fill=True)

    # Signature Block
    pdf.set_y(max(pdf.get_y() + 14, y_tot + 34))
    if pdf.get_y() > 255:
        pdf.add_page()
    y_sig = pdf.get_y()
    pdf.set_font("Helvetica", "", 8.5)
    pdf.set_text_color(71, 85, 105)
    pdf.set_xy(14, y_sig)
    pdf.cell(90, 5, "Disetujui Oleh,", align="C")
    pdf.cell(90, 5, _latin1_safe(f"Hormat Kami, {company_name}"), align="C", ln=1)
    pdf.ln(14)
    pdf.set_font("Helvetica", "B", 8.5)
    pdf.set_text_color(15, 17, 21)
    pdf.cell(90, 5, _latin1_safe(f"( {client_name} )"), align="C")
    pdf.cell(90, 5, "( Estimator / Project Manager )", align="C", ln=1)

    raw = pdf.output(dest="S")
    return bytes(raw) if isinstance(raw, (bytes, bytearray)) else raw.encode("latin-1")
