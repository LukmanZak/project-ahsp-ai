"""Tests verifying generated Excel (.xlsx) contains live Excel formulas, not hardcoded numbers."""

from decimal import Decimal
from io import BytesIO

from fastapi.testclient import TestClient
from openpyxl import load_workbook

from app.core.database import AHSPRepository
from app.main import app
from app.modules.m1_ahsp.calculator import DeterministicCalculator
from app.modules.m1_ahsp.excel_exporter import build_rab_excel
from app.modules.m1_ahsp.schemas import BatchCalculationItem, BatchCalculationRequest


def test_excel_workbook_contains_live_formulas() -> None:
    repo = AHSPRepository()
    calc = DeterministicCalculator(repo)

    batch = calc.calculate_batch(
        BatchCalculationRequest(
            project_name="Proyek Gedung Uji",
            items=[
                BatchCalculationItem(ahsp_code="A.4.1.1.8", volume=Decimal("12.5")),
                BatchCalculationItem(ahsp_code="A.4.4.1.9", volume=Decimal("45")),
            ],
            overhead_pct=Decimal("10"),
            ppn_pct=Decimal("11"),
        )
    )

    xlsx_bytes = build_rab_excel(batch)
    wb = load_workbook(BytesIO(xlsx_bytes), data_only=False)

    assert wb.sheetnames == ["Rekapitulasi_RAB", "Analisa_AHS", "Daftar_HSD"]

    ws_rekap = wb["Rekapitulasi_RAB"]
    # Row 5 and Row 6 must reference Analisa_AHS HSP and compute ROUND(E*F, 2)
    assert str(ws_rekap["F5"].value).startswith("=Analisa_AHS!G")
    assert str(ws_rekap["G5"].value).startswith("=ROUND(E5*F5")
    assert str(ws_rekap["F6"].value).startswith("=Analisa_AHS!G")
    assert str(ws_rekap["G6"].value).startswith("=ROUND(E6*F6")

    # Subtotal, PPN, Grand Total must all be live formulas
    assert str(ws_rekap["G7"].value) == "=SUM(G5:G6)"
    assert str(ws_rekap["G8"].value).startswith("=ROUND(G7*")
    assert str(ws_rekap["G9"].value) == "=G7+G8"

    # Analisa_AHS must reference Daftar_HSD!E...
    ws_ahs = wb["Analisa_AHS"]
    ahs_formulas = [
        str(cell.value)
        for row in ws_ahs.iter_rows()
        for cell in row
        if isinstance(cell.value, str) and cell.value.startswith("=")
    ]
    assert any(f.startswith("=Daftar_HSD!E") for f in ahs_formulas)
    assert any(f.startswith("=SUM(") for f in ahs_formulas)


def test_api_end_to_end_smoke() -> None:
    client = TestClient(app)

    r_health = client.get("/api/v1/m1/health")
    assert r_health.status_code == 200
    assert r_health.json()["catalog_items"] >= 40

    r_nl = client.post(
        "/api/v1/m1/estimate-nl",
        json={
            "prompt": "Hitung cor beton K-250 12.5 m3 dan pasangan bata merah 1:4 45 m2",
            "overhead_pct": 10,
            "ppn_pct": 11,
        },
    )
    assert r_nl.status_code == 200
    body = r_nl.json()
    assert len(body["lines"]) == 2
    assert body["lines"][0]["selected_hit"]["item"]["code"] == "A.4.1.1.8"
    assert body["lines"][1]["selected_hit"]["item"]["code"] == "A.4.4.1.9"
    assert body["engine_metadata"]["llm_math_used"] is False

    r_xlsx = client.post(
        "/api/v1/m1/export-xlsx",
        json={
            "project_name": "Demo LinkedIn",
            "items": [{"ahsp_code": "A.4.1.1.8", "volume": 12.5}],
            "overhead_pct": 10,
            "ppn_pct": 11,
        },
    )
    assert r_xlsx.status_code == 200
    assert (
        r_xlsx.headers["content-type"]
        == "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
    )
    assert len(r_xlsx.content) > 4000


def test_regional_ikk_and_unit_mismatch_and_project_persistence() -> None:
    client = TestClient(app)

    # 1. Regional IKK scaling
    r_jkt = client.post(
        "/api/v1/m1/calculate",
        json={"ahsp_code": "A.4.1.1.8", "volume": 10, "region_id": "dki_jakarta"},
    )
    r_ikn = client.post(
        "/api/v1/m1/calculate",
        json={"ahsp_code": "A.4.1.1.8", "volume": 10, "region_id": "kalimantan_ikn"},
    )
    r_jateng = client.post(
        "/api/v1/m1/calculate",
        json={"ahsp_code": "A.4.1.1.8", "volume": 10, "region_id": "jawa_tengah"},
    )
    assert r_jkt.status_code == 200 and r_ikn.status_code == 200 and r_jateng.status_code == 200
    assert Decimal(r_ikn.json()["grand_total"]) > Decimal(r_jkt.json()["grand_total"])
    assert Decimal(r_jkt.json()["grand_total"]) > Decimal(r_jateng.json()["grand_total"])

    # 2. Unit mismatch guardrail (Beton is m3, user types m2)
    r_guard = client.post(
        "/api/v1/m1/estimate-nl",
        json={"prompt": "Cor beton K-250 seluas 12 m2", "region_id": "dki_jakarta"},
    )
    assert r_guard.status_code == 200
    line0 = r_guard.json()["lines"][0]
    assert line0["unit_warning"] is not None
    assert "m2" in line0["unit_warning"] and "m3" in line0["unit_warning"]

    # 3. SQLite Project Persistence CRUD
    r_save = client.post(
        "/api/v1/m1/projects",
        json={
            "project_name": "Uji Simpan Proyek IKN",
            "region_id": "kalimantan_ikn",
            "overhead_pct": 10,
            "ppn_pct": 11,
            "prompt": "Cor beton K-250 10 m3",
            "items": [{"ahsp_code": "A.4.1.1.8", "volume": 10, "query_text": "Cor beton K-250"}],
            "price_overrides": {},
        },
    )
    assert r_save.status_code == 200
    pid = r_save.json()["project_id"]

    r_list = client.get("/api/v1/m1/projects")
    assert r_list.status_code == 200
    assert any(p["project_id"] == pid for p in r_list.json())

    r_del = client.delete(f"/api/v1/m1/projects/{pid}")
    assert r_del.status_code == 200
    assert r_del.json()["deleted"] is True

