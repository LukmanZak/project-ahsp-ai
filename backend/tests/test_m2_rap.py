"""Unit and API tests for Modul 2 (Rekap Material, Tenaga & RAP/PO)."""

from __future__ import annotations

from decimal import Decimal
from io import BytesIO

import pytest
from fastapi.testclient import TestClient
from openpyxl import load_workbook

from app.core.database import AHSPRepository
from app.main import app
from app.modules.m1_ahsp.calculator import DeterministicCalculator
from app.modules.m1_ahsp.schemas import BatchCalculationItem, BatchCalculationRequest
from app.modules.m2_rap.calculator import RAPCalculator
from app.modules.m2_rap.excel_exporter import build_rap_excel
from app.modules.m2_rap.procurement import list_all_procurement_rules
from app.modules.m2_rap.schemas import RAPAnalysisRequest


@pytest.fixture(scope="module")
def repo() -> AHSPRepository:
    return AHSPRepository()


@pytest.fixture(scope="module")
def m1_calc(repo: AHSPRepository) -> DeterministicCalculator:
    return DeterministicCalculator(repo)


@pytest.fixture(scope="module")
def m2_calc(repo: AHSPRepository) -> RAPCalculator:
    return RAPCalculator(repo)


def test_deterministic_aggregation_and_zero_llm_math(
    m1_calc: DeterministicCalculator,
    m2_calc: RAPCalculator,
) -> None:
    items = [
        BatchCalculationItem(ahsp_code="A.4.1.1.8", volume=Decimal("10")),
        BatchCalculationItem(ahsp_code="A.4.4.1.9", volume=Decimal("50")),
    ]
    req = RAPAnalysisRequest(
        project_name="Uji Agregasi RAP",
        region_id="dki_jakarta",
        items=items,
        default_material_waste_pct=Decimal("5.0"),
        cement_bag_kg=50,
        rebar_diameter_mm=10,
    )
    res1 = m2_calc.analyze(req)
    res2 = m2_calc.analyze(req)
    assert res1.model_dump() == res2.model_dump()
    assert res1.engine_metadata.deterministic is True
    assert res1.engine_metadata.llm_math_used is False

    # Verify RAB consistency against Modul 1
    m1_batch = m1_calc.calculate_batch(
        BatchCalculationRequest(project_name="Uji Agregasi RAP", items=items)
    )
    assert res1.rab_before_tax == m1_batch.total_before_tax
    assert res1.rab_ppn == m1_batch.total_ppn
    assert res1.rab_grand_total == m1_batch.grand_total
    assert res1.projected_gross_margin == res1.rab_before_tax - res1.rap_total_order

    # M.01 Semen Portland: A.4.1.1.8 (384 * 10 = 3840) + A.4.4.1.9 (11.5 * 50 = 575) = 4415 kg
    semen = next(x for x in res1.bahan_lines if x.resource_id == "M.01")
    assert semen.raw_quantity == Decimal("4415.0000")
    assert semen.waste_pct == Decimal("5.00")
    # 4415 * 1.05 = 4635.7500 kg -> ceil(4635.75 / 50) = 93 sak
    assert semen.qty_with_waste == Decimal("4635.7500")
    assert semen.market_pack_qty == Decimal("93")
    assert semen.equivalent_order_qty == Decimal("4650.0000")
    assert len(semen.sources) == 2

    # L.01 Pekerja: A.4.1.1.8 (1.65 * 10 = 16.5) + A.4.4.1.9 (0.3 * 50 = 15) = 31.5 OH
    pekerja = next(x for x in res1.tenaga_lines if x.resource_id == "L.01")
    assert pekerja.raw_quantity == Decimal("31.5000")
    assert pekerja.waste_pct == Decimal("0.00")
    assert pekerja.market_pack_qty == Decimal("32")


def test_cement_bag_rebar_diameter_and_overrides(m2_calc: RAPCalculator) -> None:
    items = [
        BatchCalculationItem(ahsp_code="A.4.1.1.8", volume=Decimal("10")),
        BatchCalculationItem(ahsp_code="A.4.1.1.17", volume=Decimal("100")),
    ]
    res_50_d10 = m2_calc.analyze(
        RAPAnalysisRequest(
            items=items,
            cement_bag_kg=50,
            rebar_diameter_mm=10,
            default_material_waste_pct=Decimal("5.0"),
        )
    )
    res_40_d8 = m2_calc.analyze(
        RAPAnalysisRequest(
            items=items,
            cement_bag_kg=40,
            rebar_diameter_mm=8,
            default_material_waste_pct=Decimal("5.0"),
            waste_overrides={"M.01": Decimal("10.0")},
            rap_price_overrides={"M.01": Decimal("1400")},
        )
    )

    semen_50 = next(x for x in res_50_d10.bahan_lines if x.resource_id == "M.01")
    semen_40 = next(x for x in res_40_d8.bahan_lines if x.resource_id == "M.01")
    assert semen_40.waste_pct == Decimal("10.00")
    assert semen_40.is_waste_overridden is True
    assert semen_40.is_rap_price_overridden is True
    assert semen_40.rap_unit_price == Decimal("1400.00")
    assert semen_40.market_pack_qty > semen_50.market_pack_qty

    besi_10 = next(x for x in res_50_d10.bahan_lines if x.resource_id == "M.12")
    besi_8 = next(x for x in res_40_d8.bahan_lines if x.resource_id == "M.12")
    assert "Ø10" in besi_10.market_unit
    assert "Ø8" in besi_8.market_unit
    assert besi_8.market_pack_qty > besi_10.market_pack_qty


def test_all_hsd_resources_have_valid_procurement_rules(repo: AHSPRepository) -> None:
    hsd = repo.list_hsd()
    rules = {r.resource_id: r for r in list_all_procurement_rules()}
    assert len(hsd) == 86
    assert len(rules) == len(hsd)
    for res in hsd:
        assert res["resource_id"] in rules
        assert rules[res["resource_id"]].pack_size > Decimal("0")


def test_excel_workbook_live_formulas_and_no_equipment_guard(m2_calc: RAPCalculator) -> None:
    # Project with only masonry work (no peralatan lines)
    rap_no_eq = m2_calc.analyze(
        RAPAnalysisRequest(
            project_name="Pasangan Dinding Uji",
            items=[BatchCalculationItem(ahsp_code="A.4.4.1.9", volume=Decimal("30"))],
        )
    )
    assert len(rap_no_eq.peralatan_lines) == 0

    xlsx_bytes = build_rap_excel(rap_no_eq)
    wb = load_workbook(BytesIO(xlsx_bytes), data_only=False)
    assert wb.sheetnames == [
        "Ringkasan_RAP_vs_RAB",
        "Daftar_Belanja_Material",
        "Rekap_Tenaga_Alat",
    ]

    ws_sum = wb["Ringkasan_RAP_vs_RAB"]
    assert str(ws_sum["C8"].value).startswith("=Daftar_Belanja_Material!N")
    assert str(ws_sum["C9"].value).startswith("=Rekap_Tenaga_Alat!J")
    assert str(ws_sum["C10"].value).startswith("=Rekap_Tenaga_Alat!J")
    assert str(ws_sum["C12"].value) == "=C8+C9+C10"
    assert str(ws_sum["C13"].value) == "=C5-C12"

    ws_mat = wb["Daftar_Belanja_Material"]
    mat_formulas = [
        str(cell.value)
        for row in ws_mat.iter_rows()
        for cell in row
        if isinstance(cell.value, str) and cell.value.startswith("=")
    ]
    assert any("ROUNDUP(" in f for f in mat_formulas)
    assert any(f.startswith("=SUM(") for f in mat_formulas)


def test_m2_api_end_to_end_smoke() -> None:
    client = TestClient(app)

    r_root = client.get("/")
    assert r_root.status_code == 200
    assert "m2_rap" in r_root.json()["active_modules"]

    r_health = client.get("/api/v1/m2/health")
    assert r_health.status_code == 200
    assert r_health.json()["module"] == "m2_rap"
    assert r_health.json()["llm_math_used"] is False

    r_rules = client.get("/api/v1/m2/procurement-rules?cement_bag_kg=40&rebar_diameter_mm=12")
    assert r_rules.status_code == 200
    rules = r_rules.json()
    assert len(rules) == 86
    assert any(r["resource_id"] == "M.01" and "40 kg" in r["market_unit"] for r in rules)

    payload = {
        "project_name": "Rumah Uji M2",
        "region_id": "dki_jakarta",
        "items": [
            {"ahsp_code": "A.4.1.1.8", "volume": 10},
            {"ahsp_code": "A.4.4.1.9", "volume": 50},
        ],
        "overhead_pct": 10,
        "ppn_pct": 11,
        "default_material_waste_pct": 5,
        "rap_discount_pct": 3,
        "cement_bag_kg": 50,
        "rebar_diameter_mm": 10,
        "target_duration_days": 45,
    }

    r_analyze = client.post("/api/v1/m2/analyze", json=payload)
    assert r_analyze.status_code == 200
    data = r_analyze.json()
    assert data["engine_metadata"]["llm_math_used"] is False
    assert Decimal(data["rap_total_order"]) > Decimal("0")
    assert Decimal(data["projected_gross_margin"]) > Decimal("0")

    r_xlsx = client.post("/api/v1/m2/export-xlsx", json=payload)
    assert r_xlsx.status_code == 200
    assert (
        r_xlsx.headers["content-type"]
        == "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
    )
    assert len(r_xlsx.content) > 4000
