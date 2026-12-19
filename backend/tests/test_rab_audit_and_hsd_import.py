"""Tests for Deterministic RAB Completeness Auditor & Local Store HSD Importer."""

from __future__ import annotations

import base64
from decimal import Decimal
from io import BytesIO

from fastapi.testclient import TestClient
from openpyxl import Workbook, load_workbook

from app.main import app


def test_rab_auditor_flags_missing_companions_and_rewards_complete_rab() -> None:
    client = TestClient(app)

    # Incomplete RAB: structural concrete + masonry only (missing rebar, formwork, plaster, skim, paint)
    r_inc = client.post(
        "/api/v1/m1/audit-rab",
        json={
            "project_name": "RAB Belum Lengkap",
            "region_id": "dki_jakarta",
            "items": [
                {"ahsp_code": "A.4.1.1.8", "volume": 10},
                {"ahsp_code": "A.4.4.1.9", "volume": 80},
            ],
            "overhead_pct": 10,
            "ppn_pct": 11,
        },
    )
    assert r_inc.status_code == 200
    inc = r_inc.json()
    assert inc["engine_metadata"]["llm_math_used"] is False
    ids = {f["finding_id"] for f in inc["findings"]}
    assert "missing_rebar" in ids
    assert "missing_formwork" in ids
    assert "missing_plaster" in ids
    assert inc["critical_count"] >= 2
    assert inc["score"] < 60

    # Complete RAB with all companion items
    r_ok = client.post(
        "/api/v1/m1/audit-rab",
        json={
            "project_name": "RAB Lengkap",
            "region_id": "dki_jakarta",
            "items": [
                {"ahsp_code": "A.2.2.1.4", "volume": 24},
                {"ahsp_code": "A.4.1.1.8", "volume": 10},
                {"ahsp_code": "A.4.1.1.17", "volume": 1200},
                {"ahsp_code": "A.4.1.1.22", "volume": 60},
                {"ahsp_code": "A.4.4.1.9", "volume": 80},
                {"ahsp_code": "A.4.4.2.4", "volume": 160},
                {"ahsp_code": "A.4.4.2.27", "volume": 160},
                {"ahsp_code": "A.4.7.1.10", "volume": 160},
            ],
            "overhead_pct": 10,
            "ppn_pct": 11,
        },
    )
    assert r_ok.status_code == 200
    ok = r_ok.json()
    assert ok["critical_count"] == 0
    assert ok["warning_count"] == 0
    assert ok["score"] >= 85
    assert ok["grade"] == "Siap Tender"


def test_hsd_template_and_csv_xlsx_import() -> None:
    client = TestClient(app)

    r_tpl = client.get("/api/v1/m1/hsd-template-xlsx")
    assert r_tpl.status_code == 200
    assert (
        r_tpl.headers["content-type"]
        == "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
    )
    wb_tpl = load_workbook(BytesIO(r_tpl.content), data_only=True)
    ws_tpl = wb_tpl.active
    # Header on row 4 + 86 resources (rows 5..90)
    data_rows = [r for r in ws_tpl.iter_rows(min_row=5, values_only=True) if r[0]]
    assert len(data_rows) == 86

    # CSV import test (mix of filled and blank rows + Indonesian format)
    csv_text = (
        "Kode_HSD,Jenis,Nama_Sumber_Daya,Satuan,Harga_Baseline_Jakarta,Harga_Toko_Lokal\n"
        "M.01,bahan,Semen Portland (PC),kg,1550,1705\n"
        "M.12,bahan,Besi Beton Polos / Ulir,kg,14500,15.500\n"
        "M.05,bahan,Pasir Pasang,m3,320000,\n"
        "X.99,bahan,Tidak Dikenal,kg,1000,2000\n"
    )
    b64_csv = base64.b64encode(csv_text.encode("utf-8")).decode("ascii")
    r_csv = client.post(
        "/api/v1/m1/import-hsd",
        json={"filename": "hsd_toko_bandung.csv", "content_base64": b64_csv},
    )
    assert r_csv.status_code == 200
    res_csv = r_csv.json()
    assert res_csv["matched_count"] == 2
    assert res_csv["skipped_count"] == 1
    assert len(res_csv["unmatched_rows"]) == 1
    assert Decimal(res_csv["price_overrides"]["M.01"]) == Decimal("1705.00")
    assert Decimal(res_csv["price_overrides"]["M.12"]) == Decimal("15500.00")
    semen = next(x for x in res_csv["matched_lines"] if x["resource_id"] == "M.01")
    assert Decimal(semen["delta_pct"]) == Decimal("10.00")

    # XLSX import test
    wb = Workbook()
    ws = wb.active
    ws.append(["Kode_HSD", "Jenis", "Nama_Sumber_Daya", "Satuan", "Harga_Baseline_Jakarta", "Harga_Toko_Lokal"])
    ws.append(["M.61", "bahan", "Genteng Beton Flat", "buah", 11500, 12500])
    buf = BytesIO()
    wb.save(buf)
    b64_xlsx = base64.b64encode(buf.getvalue()).decode("ascii")
    r_xlsx = client.post(
        "/api/v1/m1/import-hsd",
        json={"filename": "hsd_genteng.xlsx", "content_base64": b64_xlsx},
    )
    assert r_xlsx.status_code == 200
    res_xlsx = r_xlsx.json()
    assert res_xlsx["matched_count"] == 1
    assert Decimal(res_xlsx["price_overrides"]["M.61"]) == Decimal("12500.00")
