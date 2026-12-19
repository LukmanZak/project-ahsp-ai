"""Deterministic Local Store HSD Importer & Excel Template Generator (Zero LLM Math).

Allows contractors to export the full baseline HSD catalog to Excel, fill in
local building-store (Toko Bangunan) unit prices, and re-import `.xlsx` or `.csv`
into Modul 1 `price_overrides` with exact Decimal delta calculations.
"""

from __future__ import annotations

import csv
import re
from decimal import Decimal, InvalidOperation
from io import BytesIO, StringIO
from typing import Any

from openpyxl import Workbook, load_workbook
from openpyxl.styles import Alignment, Border, Font, PatternFill, Side
from openpyxl.utils import get_column_letter

from app.modules.m1_ahsp.calculator import round_money

NAVY = "0F1115"
BLUE = "2563EB"
LIGHT_YELLOW = "FEFCE8"
ALT_BG = "F8FAFC"
BORDER_COLOR = "CBD5E1"
THIN_BORDER = Border(
    left=Side(style="thin", color=BORDER_COLOR),
    right=Side(style="thin", color=BORDER_COLOR),
    top=Side(style="thin", color=BORDER_COLOR),
    bottom=Side(style="thin", color=BORDER_COLOR),
)


def _norm(text: str) -> str:
    return re.sub(r"[^a-z0-9]+", " ", text.lower()).strip()


def _parse_decimal_price(raw: Any) -> Decimal | None:
    if raw is None:
        return None
    if isinstance(raw, (int, float, Decimal)):
        val = Decimal(str(raw))
        return val if val > Decimal("0") else None
    s = str(raw).strip()
    if not s or s in {"-", "—"}:
        return None
    # Strip Rp prefix and spaces
    s = re.sub(r"(?i)rp\.?\s*", "", s).replace(" ", "")
    # Handle Indonesian thousand dot format like "1.250.000" or "72.500,50"
    if "," in s and "." in s:
        if s.rfind(",") > s.rfind("."):
            s = s.replace(".", "").replace(",", ".")
        else:
            s = s.replace(",", "")
    elif "." in s and re.fullmatch(r"\d{1,3}(\.\d{3})+", s):
        s = s.replace(".", "")
    elif "," in s and re.fullmatch(r"\d+,\d{1,2}", s):
        s = s.replace(",", ".")
    elif "," in s:
        s = s.replace(",", "")
    try:
        val = Decimal(s)
        return val if val > Decimal("0") else None
    except InvalidOperation:
        return None


def build_hsd_template_xlsx(hsd_list: list[dict[str, Any]]) -> bytes:
    """Generates a styled Excel template containing all baseline HSD resources."""
    wb = Workbook()
    ws = wb.active
    ws.title = "Template_HSD_Toko"
    ws.views.sheetView[0].showGridLines = True

    ws["A1"] = "TEMPLATE HARGA SATUAN DASAR (HSD) TOKO LOKAL — AHSP.ai"
    ws["A1"].font = Font(name="Calibri", size=13, bold=True, color=NAVY)
    ws["A2"] = (
        "Isi kolom 'Harga_Toko_Lokal' (warna kuning) hanya untuk material/upah yang ingin "
        "dioverride. Baris kosong akan tetap menggunakan harga referensi Jakarta x IKK wilayah."
    )
    ws["A2"].font = Font(name="Calibri", size=9.5, italic=True, color="475569")

    headers = [
        "Kode_HSD",
        "Jenis",
        "Nama_Sumber_Daya",
        "Satuan",
        "Harga_Baseline_Jakarta",
        "Harga_Toko_Lokal",
        "Catatan_Toko",
    ]
    for col_idx, h in enumerate(headers, start=1):
        cell = ws.cell(row=4, column=col_idx, value=h)
        cell.fill = PatternFill("solid", fgColor=BLUE if col_idx == 6 else NAVY)
        cell.font = Font(name="Calibri", size=10, bold=True, color="FFFFFF")
        cell.border = THIN_BORDER
        cell.alignment = Alignment(horizontal="center", vertical="center")
    ws.row_dimensions[4].height = 24

    for idx, res in enumerate(hsd_list):
        r = 5 + idx
        alt_fill = PatternFill("solid", fgColor=ALT_BG) if idx % 2 == 1 else None
        vals = [
            res["resource_id"],
            res["type"],
            res["name"],
            res["unit"],
            float(res["unit_price"]),
            None,
            "",
        ]
        for c, v in enumerate(vals, start=1):
            cell = ws.cell(row=r, column=c, value=v)
            cell.border = THIN_BORDER
            cell.font = Font(name="Calibri", size=10, bold=(c == 1), color=NAVY if c == 1 else "1E293B")
            if c == 6:
                cell.fill = PatternFill("solid", fgColor=LIGHT_YELLOW)
                cell.number_format = "#,##0"
                cell.alignment = Alignment(horizontal="right", vertical="center")
            elif c == 5:
                if alt_fill:
                    cell.fill = alt_fill
                cell.number_format = "#,##0"
                cell.alignment = Alignment(horizontal="right", vertical="center")
            elif c in (1, 2, 4):
                if alt_fill:
                    cell.fill = alt_fill
                cell.alignment = Alignment(horizontal="center", vertical="center")
            else:
                if alt_fill:
                    cell.fill = alt_fill
                cell.alignment = Alignment(horizontal="left", vertical="center")

    widths = [12, 12, 44, 10, 22, 20, 24]
    for i, w in enumerate(widths, start=1):
        ws.column_dimensions[get_column_letter(i)].width = w

    buf = BytesIO()
    wb.save(buf)
    return buf.getvalue()


def _extract_rows_from_bytes(filename: str, raw_bytes: bytes) -> list[list[Any]]:
    low = filename.lower()
    if low.endswith(".csv"):
        text = raw_bytes.decode("utf-8-sig", errors="replace")
        # Auto-detect delimiter (; vs ,)
        sample = text[:1024]
        delim = ";" if sample.count(";") > sample.count(",") else ","
        reader = csv.reader(StringIO(text), delimiter=delim)
        return [list(row) for row in reader if any(str(c).strip() for c in row)]
    if low.endswith(".xlsx"):
        wb = load_workbook(BytesIO(raw_bytes), data_only=True, read_only=True)
        ws = wb.active
        rows = []
        for row in ws.iter_rows(values_only=True):
            if any(c is not None and str(c).strip() for c in row):
                rows.append(list(row))
        wb.close()
        return rows
    raise ValueError("Format file tidak didukung. Gunakan file .xlsx atau .csv.")


def parse_hsd_bytes(
    filename: str,
    raw_bytes: bytes,
    hsd_map: dict[str, dict[str, Any]],
) -> dict[str, Any]:
    """Parses uploaded HSD `.xlsx` or `.csv` into verified Decimal price overrides."""
    rows = _extract_rows_from_bytes(filename, raw_bytes)
    if not rows:
        raise ValueError("File HSD kosong atau tidak memiliki baris data.")

    # Locate header row (first row containing code/nama/harga keywords)
    header_idx = 0
    col_code: int | None = None
    col_name: int | None = None
    col_local: int | None = None
    col_fallback_price: int | None = None

    for i, row in enumerate(rows[:10]):
        normed = [_norm(str(c or "")) for c in row]
        if any(k in " ".join(normed) for k in ("kode", "resource", "nama", "harga")):
            header_idx = i
            for j, h in enumerate(normed):
                if col_code is None and any(k in h for k in ("kode", "resource id", "id")):
                    col_code = j
                elif col_name is None and any(k in h for k in ("nama", "uraian", "material", "item")):
                    col_name = j
                elif col_local is None and any(k in h for k in ("toko", "lokal", "override", "custom", "baru", "aktual")):
                    col_local = j
                elif col_fallback_price is None and "harga" in h and "baseline" not in h and "jakarta" not in h:
                    col_fallback_price = j
            break

    price_col = col_local if col_local is not None else col_fallback_price
    if price_col is None:
        # Assume standard template position index 5 if enough columns, else last column
        price_col = 5 if len(rows[header_idx]) >= 6 else len(rows[header_idx]) - 1
    if col_code is None:
        col_code = 0

    name_lookup: dict[str, str] = {_norm(v["name"]): k for k, v in hsd_map.items()}
    matched_lines: list[dict[str, Any]] = []
    price_overrides: dict[str, Decimal] = {}
    unmatched_rows: list[str] = []
    skipped_count = 0
    rows_read = 0

    for row in rows[header_idx + 1 :]:
        if price_col >= len(row):
            skipped_count += 1
            continue
        rows_read += 1
        local_price = _parse_decimal_price(row[price_col])
        if local_price is None:
            skipped_count += 1
            continue

        raw_code = str(row[col_code]).strip().upper() if col_code < len(row) and row[col_code] is not None else ""
        raw_name = str(row[col_name]).strip() if col_name is not None and col_name < len(row) and row[col_name] is not None else ""

        matched_id = raw_code if raw_code in hsd_map else None
        if not matched_id and raw_name:
            matched_id = name_lookup.get(_norm(raw_name))

        if not matched_id:
            unmatched_rows.append(raw_code or raw_name or f"Baris ke-{rows_read}")
            continue

        base = hsd_map[matched_id]
        baseline_price = Decimal(str(base["unit_price"]))
        local_r = round_money(local_price)
        delta_amt = round_money(local_r - baseline_price)
        delta_pct = (
            round_money((delta_amt / baseline_price) * Decimal("100"))
            if baseline_price > Decimal("0")
            else Decimal("0.00")
        )
        price_overrides[matched_id] = local_r
        matched_lines.append(
            {
                "resource_id": matched_id,
                "resource_type": base["type"],
                "name": base["name"],
                "unit": base["unit"],
                "baseline_price": baseline_price,
                "local_price": local_r,
                "delta_amount": delta_amt,
                "delta_pct": delta_pct,
            }
        )

    return {
        "filename": filename,
        "rows_read": rows_read,
        "matched_count": len(matched_lines),
        "skipped_count": skipped_count,
        "unmatched_rows": unmatched_rows[:20],
        "matched_lines": matched_lines,
        "price_overrides": price_overrides,
    }
