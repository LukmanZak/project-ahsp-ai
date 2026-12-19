"""Deterministic Berita Acara Opname & Kemajuan Pekerjaan (MC-0N) PDF Exporter.

Generates an official Indonesian A4 Portrait payment certificate & progress report
with EVM summary strip, itemized opname table, DP/Retensi/PPN billing waterfall,
and a 3-party signature block (Kontraktor, Konsultan Pengawas, Pemilik Proyek).
"""

from __future__ import annotations

from datetime import datetime, timedelta, timezone
from decimal import Decimal

from fpdf import FPDF

from app.modules.m1_ahsp.calculator import fmt_idr
from app.modules.m1_ahsp.pdf_exporter import _latin1_safe
from app.modules.m4_opname.schemas import OpnameAnalysisResponse


class _OpnamePDF(FPDF):
    def __init__(self, doc_no: str, company_name: str, mc_label: str) -> None:
        super().__init__(orientation="P", unit="mm", format="A4")
        self.doc_no = _latin1_safe(doc_no)
        self.company_name = _latin1_safe(company_name)
        self.mc_label = _latin1_safe(mc_label)
        self.set_auto_page_break(auto=True, margin=17)

    def footer(self) -> None:
        self.set_y(-12.5)
        self.set_draw_color(226, 232, 240)
        self.line(14, self.get_y(), 196, self.get_y())
        self.ln(2)
        self.set_font("Helvetica", "", 7.5)
        self.set_text_color(100, 116, 139)
        self.cell(
            135,
            4.5,
            _latin1_safe(
                f"{self.company_name} | {self.doc_no} | Berita Acara {self.mc_label} (Zero LLM Math)"
            ),
            align="L",
        )
        self.cell(0, 4.5, f"Halaman {self.page_no()}/{{nb}}", align="R")


def build_opname_pdf(
    opname: OpnameAnalysisResponse,
    company_name: str = "PT Konstruksi Presisi Nusantara",
    client_name: str = "Pemilik Proyek",
    contract_number: str = "SPK/2026/001",
    site_location: str = "",
    contractor_signer: str = "Ir. Budi Santoso",
    supervisor_signer: str = "CV Konsultan Pengawas Mandiri",
    owner_signer: str = "Pemilik Proyek / PPK",
    notes: str = "",
) -> bytes:
    """Builds an A4 Portrait Berita Acara Opname & EVM PDF."""
    now_wib = datetime.now(timezone(timedelta(hours=7)))
    date_str = now_wib.strftime("%d %b %Y")
    mc_label = f"MC-{opname.period_no:02d}"
    doc_no = f"BA-OPN/{now_wib.strftime('%Y%m%d')}/{abs(hash(opname.project_name)) % 9000 + 1000}"

    pdf = _OpnamePDF(doc_no=doc_no, company_name=company_name, mc_label=mc_label)
    pdf.alias_nb_pages()
    pdf.add_page()

    # Header bar
    pdf.set_fill_color(15, 17, 21)
    pdf.rect(14, 11, 8, 8, style="F")
    pdf.set_fill_color(37, 99, 235)
    pdf.rect(14, 11, 3, 8, style="F")

    pdf.set_xy(25, 10.5)
    pdf.set_font("Helvetica", "B", 13)
    pdf.set_text_color(15, 17, 21)
    pdf.cell(92, 5.8, _latin1_safe(company_name[:38]), ln=0)

    pdf.set_font("Helvetica", "B", 11)
    pdf.set_text_color(37, 99, 235)
    pdf.cell(0, 5.8, _latin1_safe(f"BERITA ACARA OPNAME ({mc_label})"), align="R", ln=1)

    pdf.set_x(25)
    pdf.set_font("Helvetica", "", 8.0)
    pdf.set_text_color(100, 116, 139)
    pdf.cell(92, 4.3, "Laporan Kemajuan Fisik, Evaluasi EVM & Tagihan Termin", ln=0)
    pdf.cell(0, 4.3, _latin1_safe(f"No: {doc_no} | Tgl: {date_str}"), align="R", ln=1)

    pdf.ln(3)
    pdf.set_draw_color(226, 232, 240)
    pdf.line(14, pdf.get_y(), 196, pdf.get_y())
    pdf.ln(3)

    # Metadata block
    y_meta = pdf.get_y()
    pdf.set_fill_color(248, 250, 252)
    pdf.set_draw_color(226, 232, 240)
    pdf.rect(14, y_meta, 182, 21, style="FD")

    pdf.set_xy(17, y_meta + 2.2)
    pdf.set_font("Helvetica", "B", 7.2)
    pdf.set_text_color(100, 116, 139)
    pdf.cell(96, 3.8, "PEKERJAAN / PROYEK", ln=0)
    pdf.cell(0, 3.8, "NOMOR KONTRAK & PERIODE OPNAME", ln=1)

    pdf.set_x(17)
    pdf.set_font("Helvetica", "B", 9.6)
    pdf.set_text_color(15, 17, 21)
    pdf.cell(96, 5.2, _latin1_safe(opname.project_name[:46]), ln=0)
    pdf.cell(0, 5.2, _latin1_safe(f"{contract_number[:24]}  |  {mc_label} (Mg {opname.report_week}/{opname.total_weeks})"), ln=1)

    pdf.set_x(17)
    pdf.set_font("Helvetica", "", 8.0)
    pdf.set_text_color(71, 85, 105)
    loc = site_location.strip() or opname.region_name
    pdf.cell(96, 4.8, _latin1_safe(f"Lokasi: {loc[:44]}"), ln=0)
    pdf.cell(0, 4.8, _latin1_safe(f"Pemberi Tugas: {client_name[:34]}"), ln=1)

    pdf.set_y(y_meta + 24.5)

    # EVM KPI Strip (4 boxes x 44 mm + 3 gaps of 2 mm = 182 mm)
    e = opname.evm
    spi_col = (21, 128, 61) if e.spi >= Decimal("0.95") else (185, 28, 28)
    cpi_col = (21, 128, 61) if e.cpi >= Decimal("0.97") else (185, 28, 28)
    kpis = [
        ("FISIK AKTUAL / RENCANA", f"{e.actual_pct:.2f}% / {e.planned_pct:.2f}%", f"Deviasi: {e.progress_deviation_pct:+.2f}%", (37, 99, 235)),
        ("INDEKS JADWAL (SPI)", f"{e.spi:.3f}", f"{e.schedule_status} (Est. {e.forecast_completion_weeks} mg)", spi_col),
        ("INDEKS BIAYA (CPI)", f"{e.cpi:.3f}", f"{e.cost_status} | EAC {fmt_idr(e.eac)}", cpi_col),
        ("PRESTASI (EV) vs BIAYA (AC)", fmt_idr(e.ev), f"AC: {fmt_idr(e.ac)}", (15, 17, 21)),
    ]
    ky = pdf.get_y()
    for i, (t, v, s, rgb) in enumerate(kpis):
        kx = 14 + i * 46
        pdf.set_fill_color(248, 250, 252)
        pdf.set_draw_color(226, 232, 240)
        pdf.rect(kx, ky, 44, 15.5, style="FD")
        pdf.set_xy(kx + 2, ky + 1.5)
        pdf.set_font("Helvetica", "B", 6.0)
        pdf.set_text_color(100, 116, 139)
        pdf.cell(40, 3.0, _latin1_safe(t), ln=1)
        pdf.set_x(kx + 2)
        pdf.set_font("Helvetica", "B", 8.8)
        pdf.set_text_color(*rgb)
        pdf.cell(40, 5.2, _latin1_safe(v), ln=1)
        pdf.set_x(kx + 2)
        pdf.set_font("Helvetica", "", 5.9)
        pdf.set_text_color(100, 116, 139)
        pdf.cell(40, 3.5, _latin1_safe(s[:30]), ln=1)

    pdf.set_y(ky + 19.0)

    # Itemized Opname Table (182 mm)
    cols = [8, 17, 57, 15, 15, 14, 14, 14, 28]
    hdrs = ["No", "Kode", "Uraian Pekerjaan", "Bobot%", "Renc%", "Lalu%", "Kini%", "Delta%", "Prestasi (EV)"]
    alns = ["C", "L", "L", "R", "R", "R", "R", "R", "R"]

    def _draw_hdr() -> None:
        pdf.set_fill_color(15, 17, 21)
        pdf.set_text_color(255, 255, 255)
        pdf.set_font("Helvetica", "B", 7.1)
        for w, h, a in zip(cols, hdrs, alns):
            pdf.cell(w, 6.2, h, align=a, fill=True)
        pdf.ln()

    _draw_hdr()

    for idx, line in enumerate(opname.item_lines, start=1):
        if pdf.get_y() > 265:
            pdf.add_page()
            _draw_hdr()
        pdf.set_fill_color(248, 250, 252) if idx % 2 == 0 else pdf.set_fill_color(255, 255, 255)
        pdf.set_draw_color(226, 232, 240)
        pdf.set_font("Helvetica", "", 6.9)
        pdf.set_text_color(30, 41, 59)
        pdf.cell(cols[0], 5.6, str(idx), border="B", align="C", fill=True)
        pdf.cell(cols[1], 5.6, _latin1_safe(line.ahsp_code), border="B", align="L", fill=True)
        pdf.cell(cols[2], 5.6, _latin1_safe(line.ahsp_name[:38]), border="B", align="L", fill=True)
        pdf.cell(cols[3], 5.6, f"{line.weight_pct:.2f}", border="B", align="R", fill=True)
        pdf.cell(cols[4], 5.6, f"{line.planned_pct:.1f}", border="B", align="R", fill=True)
        pdf.cell(cols[5], 5.6, f"{line.prev_pct:.1f}", border="B", align="R", fill=True)
        pdf.set_font("Helvetica", "B", 6.9)
        pdf.set_text_color(37, 99, 235)
        pdf.cell(cols[6], 5.6, f"{line.actual_pct:.1f}", border="B", align="R", fill=True)
        pdf.set_text_color(21, 128, 61)
        pdf.cell(cols[7], 5.6, f"+{line.delta_pct:.1f}", border="B", align="R", fill=True)
        pdf.set_text_color(15, 17, 21)
        pdf.cell(cols[8], 5.6, _latin1_safe(fmt_idr(line.ev_value)), border="B", align="R", fill=True)
        pdf.ln()

    # Totals row
    pdf.set_fill_color(239, 246, 255)
    pdf.set_text_color(15, 17, 21)
    pdf.set_font("Helvetica", "B", 7.3)
    pdf.cell(sum(cols[:3]), 6.0, "TOTAL PRESTASI KUMULATIF (EV)", border="TB", align="R", fill=True)
    pdf.cell(cols[3], 6.0, "100.00", border="TB", align="R", fill=True)
    pdf.cell(cols[4], 6.0, f"{e.planned_pct:.1f}", border="TB", align="R", fill=True)
    pdf.cell(cols[5], 6.0, "-", border="TB", align="R", fill=True)
    pdf.set_text_color(37, 99, 235)
    pdf.cell(cols[6], 6.0, f"{e.actual_pct:.1f}", border="TB", align="R", fill=True)
    pdf.cell(cols[7], 6.0, "-", border="TB", align="R", fill=True)
    pdf.set_text_color(15, 17, 21)
    pdf.cell(cols[8], 6.0, _latin1_safe(fmt_idr(e.ev)), border="TB", align="R", fill=True)
    pdf.ln(5.5)

    # Billing Certificate + Alerts side by side
    if pdf.get_y() > 195:
        pdf.add_page()
    yb = pdf.get_y()

    # Left: Alerts & Notes
    pdf.set_xy(14, yb)
    pdf.set_font("Helvetica", "B", 8.0)
    pdf.set_text_color(15, 17, 21)
    pdf.cell(82, 4.8, "CATATAN & STATUS EVALUASI LAPANGAN", ln=1)
    pdf.set_font("Helvetica", "", 7.0)
    pdf.set_text_color(71, 85, 105)
    note_lines = [f"- {a}" for a in opname.alerts]
    if notes.strip():
        note_lines.append(f"- Catatan: {notes.strip()}")
    pdf.set_x(14)
    pdf.multi_cell(82, 4.0, _latin1_safe("\n".join(note_lines)))

    # Right: Official Payment Certificate Box
    b = opname.billing
    bx = 100
    bw = 96
    pdf.set_fill_color(248, 250, 252)
    pdf.set_draw_color(203, 213, 225)
    pdf.rect(bx, yb, bw, 46, style="FD")

    pdf.set_xy(bx + 3, yb + 2.2)
    pdf.set_font("Helvetica", "B", 7.8)
    pdf.set_text_color(37, 99, 235)
    pdf.cell(bw - 6, 4.5, _latin1_safe(f"SERTIFIKAT PEMBAYARAN TERMIN ({mc_label})"), ln=1)

    cert_rows = [
        ("Prestasi Kumulatif (EV)", fmt_idr(b.cumulative_gross_value), False),
        ("Dikurangi: Prestasi Lalu", f"- {fmt_idr(b.previous_gross_value)}", False),
        ("Prestasi Bruto Periode Ini", fmt_idr(b.period_gross_value), True),
        (f"Potongan Pengembalian DP ({b.dp_pct:.1f}%)", f"- {fmt_idr(b.dp_deduction_amount)}", False),
        (f"Potongan Retensi ({b.retention_pct:.1f}%)", f"- {fmt_idr(b.retention_amount)}", False),
        ("Tagihan Netto (Excl. PPN)", fmt_idr(b.net_billable_before_ppn), True),
        (f"PPN ({b.ppn_pct:.1f}%)", fmt_idr(b.ppn_amount), False),
    ]
    for lbl, val, bold in cert_rows:
        pdf.set_x(bx + 3)
        pdf.set_font("Helvetica", "B" if bold else "", 7.1)
        pdf.set_text_color(15, 17, 21) if bold else pdf.set_text_color(71, 85, 105)
        pdf.cell(52, 4.2, _latin1_safe(lbl), align="L")
        pdf.cell(38, 4.2, _latin1_safe(val), align="R", ln=1)

    pdf.set_xy(bx, yb + 37.0)
    pdf.set_fill_color(15, 17, 21)
    pdf.set_text_color(255, 255, 255)
    pdf.set_font("Helvetica", "B", 8.2)
    pdf.cell(48, 9.0, "  TOTAL DIBAYARKAN", align="L", fill=True)
    pdf.cell(48, 9.0, _latin1_safe(f"{fmt_idr(b.total_payable_this_period)}  "), align="R", fill=True)

    # 3-party signature block
    sig_y = max(pdf.get_y() + 14, yb + 56)
    if sig_y > 250:
        pdf.add_page()
        sig_y = pdf.get_y() + 4
    pdf.set_y(sig_y)
    pdf.set_font("Helvetica", "", 7.5)
    pdf.set_text_color(71, 85, 105)
    pdf.cell(60.6, 4.5, "Diajukan Oleh (Kontraktor),", align="C")
    pdf.cell(60.6, 4.5, "Diperiksa Oleh (Pengawas / MK),", align="C")
    pdf.cell(60.6, 4.5, "Disetujui Oleh (Pemilik / PPK),", align="C", ln=1)

    pdf.ln(16)
    pdf.set_font("Helvetica", "B", 7.6)
    pdf.set_text_color(15, 17, 21)
    pdf.cell(60.6, 4.5, _latin1_safe(f"( {contractor_signer[:24]} )"), align="C")
    pdf.cell(60.6, 4.5, _latin1_safe(f"( {supervisor_signer[:24]} )"), align="C")
    pdf.cell(60.6, 4.5, _latin1_safe(f"( {owner_signer[:24]} )"), align="C", ln=1)

    pdf.set_font("Helvetica", "", 6.8)
    pdf.set_text_color(100, 116, 139)
    pdf.cell(60.6, 4.0, _latin1_safe(company_name[:28]), align="C")
    pdf.cell(60.6, 4.0, "Konsultan Pengawas", align="C")
    pdf.cell(60.6, 4.0, _latin1_safe(client_name[:28]), align="C", ln=1)

    raw = pdf.output(dest="S")
    return bytes(raw) if isinstance(raw, (bytes, bytearray)) else raw.encode("latin-1")
