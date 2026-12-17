"""Tests for M1/M2 PDF Exporters, BoQ Importer (.xlsx/.csv), and Scenario Comparison."""

from __future__ import annotations

import base64
from decimal import Decimal
from io import BytesIO

from fastapi.testclient import TestClient
from openpyxl import Workbook

from app.main import app


def test_pdf_exports_for_m1_proposal_and_m2_po() -> None:
    client = TestClient(app)

    m1_payload = {
        "project_name": "Rumah Minimalis — Tipe 45 ± 2m²",
        "region_id": "dki_jakarta",
        "items": [
            {"ahsp_code": "A.4.1.1.8", "volume": 10},
            {"ahsp_code": "A.5.1.1.1", "volume": 12},
            {"ahsp_code": "A.5.1.1.19", "volume": 2},
        ],
        "overhead_pct": 10,
        "ppn_pct": 11,
        "company_name": "PT Karya Presisi — Studio",
        "client_name": "Bpk. Andi Wijaya",
        "valid_days": 14,
        "notes": "Harga mengikat ±14 hari · Dia. besi Ø10 mm.",
    }
    r_pdf_m1 = client.post("/api/v1/m1/export-pdf", json=m1_payload)
    assert r_pdf_m1.status_code == 200
    assert r_pdf_m1.headers["content-type"] == "application/pdf"
    assert r_pdf_m1.content.startswith(b"%PDF-")
    assert len(r_pdf_m1.content) > 1500

    m2_payload = {
        "project_name": "Rumah Minimalis — Tipe 45",
        "region_id": "dki_jakarta",
        "items": [
            {"ahsp_code": "A.4.1.1.8", "volume": 10},
            {"ahsp_code": "A.4.4.1.9", "volume": 60},
        ],
        "cement_bag_kg": 50,
        "rebar_diameter_mm": 10,
        "company_name": "PT Karya Presisi",
        "supplier_name": "TB Sumber Makmur",
        "delivery_address": "Jl. Kemang Raya No. 12 — Jakarta",
    }
    r_pdf_m2 = client.post("/api/v1/m2/export-pdf", json=m2_payload)
    assert r_pdf_m2.status_code == 200
    assert r_pdf_m2.headers["content-type"] == "application/pdf"
    assert r_pdf_m2.content.startswith(b"%PDF-")
    assert len(r_pdf_m2.content) > 1500


def test_boq_template_and_xlsx_csv_import() -> None:
    client = TestClient(app)

    r_tpl = client.get("/api/v1/m1/boq-template-xlsx")
    assert r_tpl.status_code == 200
    assert (
        r_tpl.headers["content-type"]
        == "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
    )
    assert len(r_tpl.content) > 3000

    # Test CSV BoQ import
    csv_text = (
        "Kode_AHSP,Uraian_Pekerjaan,Volume,Satuan\n"
        "A.4.1.1.8,Cor beton K-250,10,m3\n"
        ",Pasangan dinding bata merah 1:4,50,m2\n"
        ",Instalasi panel surya 5 kwp,1,unit\n"
    )
    b64_csv = base64.b64encode(csv_text.encode("utf-8")).decode("ascii")
    r_csv = client.post(
        "/api/v1/m1/import-boq",
        json={"filename": "boq_uji.csv", "content_base64": b64_csv},
    )
    assert r_csv.status_code == 200
    data_csv = r_csv.json()
    assert data_csv["rows_read"] == 3
    assert data_csv["matched_count"] == 2
    assert data_csv["rejected_count"] == 1
    assert Decimal(data_csv["grand_total"]) > Decimal("0")

    # Test XLSX BoQ import
    wb = Workbook()
    ws = wb.active
    ws.append(["Kode", "Uraian", "Volume", "Satuan"])
    ws.append(["", "Instalasi titik lampu kabel NYM", 8, "titik"])
    ws.append(["A.5.1.1.19", "Kloset duduk monoblok", 2, "unit"])
    buf = BytesIO()
    wb.save(buf)
    b64_xlsx = base64.b64encode(buf.getvalue()).decode("ascii")

    r_xlsx = client.post(
        "/api/v1/m1/import-boq",
        json={"filename": "boq_uji.xlsx", "content_base64": b64_xlsx},
    )
    assert r_xlsx.status_code == 200
    data_xlsx = r_xlsx.json()
    assert data_xlsx["rows_read"] == 2
    assert data_xlsx["matched_count"] == 2
    assert data_xlsx["lines"][0]["selected_hit"]["item"]["code"] == "A.5.1.1.1"
    assert data_xlsx["lines"][1]["selected_hit"]["item"]["code"] == "A.5.1.1.19"


def test_scenario_comparison_deterministic_delta() -> None:
    client = TestClient(app)
    payload = {
        "scenario_a": {
            "label": "Bata Merah + Granit",
            "project_name": "Skenario A",
            "region_id": "dki_jakarta",
            "items": [
                {"ahsp_code": "A.4.4.1.9", "volume": 100},
                {"ahsp_code": "A.4.4.3.36", "volume": 45},
            ],
            "overhead_pct": 10,
            "ppn_pct": 11,
        },
        "scenario_b": {
            "label": "Hebel + Keramik 40x40",
            "project_name": "Skenario B",
            "region_id": "dki_jakarta",
            "items": [
                {"ahsp_code": "A.4.4.1.25", "volume": 100},
                {"ahsp_code": "A.4.4.3.35", "volume": 45},
            ],
            "overhead_pct": 10,
            "ppn_pct": 11,
        },
    }
    r = client.post("/api/v1/m1/compare-scenarios", json=payload)
    assert r.status_code == 200
    res = r.json()
    assert res["engine_metadata"]["llm_math_used"] is False
    gt_a = Decimal(res["batch_a"]["grand_total"])
    gt_b = Decimal(res["batch_b"]["grand_total"])
    assert Decimal(res["delta_grand_total"]) == (gt_b - gt_a).quantize(Decimal("0.01"))
    assert res["cheaper_scenario"] == "Hebel + Keramik 40x40"
    assert len(res["category_diffs"]) == 2
