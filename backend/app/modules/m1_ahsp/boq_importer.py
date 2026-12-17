"""BoQ (.xlsx / .csv) Importer & Template Builder for Modul 1.

Parses user-uploaded Bill of Quantities spreadsheets without any LLM arithmetic.
Supports flexible Indonesian/English column headers and generates a clean .xlsx template.
"""

from __future__ import annotations

import csv
from decimal import Decimal, InvalidOperation
from io import BytesIO, StringIO
from typing import Any

from openpyxl import Workbook, load_workbook
from openpyxl.styles import Alignment, Font, PatternFill


def _norm_header(val: object) -> str:
    return str(val or "").strip().lower().replace("_", " ").replace("-", " ")


def _parse_decimal_qty(raw: object) -> Decimal:
    if raw is None:
        return Decimal("1")
    if isinstance(raw, (int, float, Decimal)):
        try:
            d = Decimal(str(raw))
            return d if d > 0 else Decimal("1")
        except InvalidOperation:
            return Decimal("1")
    text = str(raw).strip()
    if not text:
        return Decimal("1")
    # Handle Indonesian comma decimals vs thousand separators
    if "," in text and "." in text:
        if text.rfind(",") > text.rfind("."):
            text = text.replace(".", "").replace(",", ".")
        else:
            text = text.replace(",", "")
    elif "," in text:
        text = text.replace(",", ".")
    try:
        d = Decimal(text)
        return d if d > 0 else Decimal("1")
    except InvalidOperation:
        return Decimal("1")


def _extract_row_fields(row_map: dict[str, Any]) -> dict[str, Any] | None:
    code = ""
    query = ""
    volume = Decimal("1")
    unit: str | None = None

    for key, val in row_map.items():
        h = _norm_header(key)
        if not h:
            continue
        if any(k in h for k in ("kode", "ahsp", "code")):
            code = str(val or "").strip()
        elif any(k in h for k in ("uraian", "pekerjaan", "deskripsi", "nama", "item", "work", "desc")):
            query = str(val or "").strip()
        elif any(k in h for k in ("vol", "qty", "jumlah", "kuantitas", "quantity")):
            volume = _parse_decimal_qty(val)
        elif any(k in h for k in ("sat", "unit")):
            u = str(val or "").strip()
            unit = u or None

    if not query and not code:
        return None
    return {
        "ahsp_code": code,
        "work_query": query or code,
        "volume": volume,
        "unit": unit,
    }


def parse_boq_bytes(filename: str, raw_bytes: bytes) -> list[dict[str, Any]]:
    """Parses .xlsx or .csv BoQ bytes into normalized work items."""
    fname = filename.lower().strip()
    rows_out: list[dict[str, Any]] = []

    if fname.endswith(".csv"):
        text = raw_bytes.decode("utf-8-sig", errors="replace")
        lines = [ln for ln in text.splitlines() if ln.strip()]
        if not lines:
            return []
        sample = "\n".join(lines[:5])
        try:
            dialect = csv.Sniffer().sniff(sample, delimiters=",;\t")
        except csv.Error:
            dialect = csv.excel
        reader = csv.DictReader(StringIO("\n".join(lines)), dialect=dialect)
        for row in reader:
            extracted = _extract_row_fields(row)
            if extracted:
                rows_out.append(extracted)
        return rows_out

    if fname.endswith(".xlsx") or fname.endswith(".xlsm"):
        wb = load_workbook(BytesIO(raw_bytes), data_only=True, read_only=True)
        ws = wb.active
        if ws is None:
            return []

        header_idx: dict[int, str] = {}
        for row in ws.iter_rows(values_only=True):
            cells = [c for c in row]
            if not any(c is not None and str(c).strip() for c in cells):
                continue
            if not header_idx:
                joined = " ".join(_norm_header(c) for c in cells if c is not None)
                if any(k in joined for k in ("uraian", "pekerjaan", "kode", "ahsp", "volume", "vol", "item")):
                    header_idx = {idx: str(c or "") for idx, c in enumerate(cells)}
                    continue
                # No explicit header detected -> assume [Uraian, Volume, Satuan] or [Kode, Uraian, Volume, Satuan]
                header_idx = {0: "uraian", 1: "volume", 2: "satuan"}

            row_map = {
                header_idx[idx]: cells[idx] if idx < len(cells) else None
                for idx in header_idx
            }
            extracted = _extract_row_fields(row_map)
            if extracted:
                rows_out.append(extracted)
        return rows_out

    raise ValueError("Format file tidak didukung. Gunakan file .xlsx atau .csv.")


def build_boq_template_xlsx() -> bytes:
    """Generates a clean downloadable BoQ Excel template with sample rows."""
    wb = Workbook()
    ws = wb.active
    ws.title = "Template_BoQ"

    headers = ["Kode_AHSP (Opsional)", "Uraian_Pekerjaan", "Volume", "Satuan"]
    ws.append(headers)

    header_fill = PatternFill("solid", fgColor="0F1115")
    header_font = Font(name="Calibri", size=11, bold=True, color="FFFFFF")
    for col_idx in range(1, 5):
        cell = ws.cell(row=1, column=col_idx)
        cell.fill = header_fill
        cell.font = header_font
        cell.alignment = Alignment(horizontal="center", vertical="center")
    ws.row_dimensions[1].height = 24

    samples = [
        ["A.2.3.1.1", "Galian tanah pondasi sedalam 1 meter", 16.5, "m3"],
        ["", "Cor beton struktur K-250", 12, "m3"],
        ["", "Pasangan dinding bata merah 1:4", 95, "m2"],
        ["", "Instalasi titik lampu kabel NYM", 14, "titik"],
        ["", "Pasang kloset duduk monoblok", 2, "unit"],
    ]
    for s in samples:
        ws.append(s)

    ws.column_dimensions["A"].width = 22
    ws.column_dimensions["B"].width = 44
    ws.column_dimensions["C"].width = 14
    ws.column_dimensions["D"].width = 14

    out = BytesIO()
    wb.save(out)
    return out.getvalue()
