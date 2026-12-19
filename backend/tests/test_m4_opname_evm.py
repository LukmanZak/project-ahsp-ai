"""Unit and API tests for Modul 4 (Opname Progres Lapangan, EVM & Berita Acara)."""

from __future__ import annotations

from decimal import Decimal
from io import BytesIO

import pytest
from fastapi.testclient import TestClient
from openpyxl import load_workbook

from app.core.database import AHSPRepository
from app.main import app
from app.modules.m1_ahsp.schemas import BatchCalculationItem
from app.modules.m4_opname.calculator import OpnameEVMCalculator
from app.modules.m4_opname.excel_exporter import build_opname_excel
from app.modules.m4_opname.schemas import (
    ItemProgressEntry,
    OpnameAnalysisRequest,
    OpnameSimulatePresetRequest,
)


@pytest.fixture(scope="module")
def m4_calc() -> OpnameEVMCalculator:
    return OpnameEVMCalculator(AHSPRepository())


def test_m4_deterministic_evm_and_billing_math(m4_calc: OpnameEVMCalculator) -> None:
    items = [
        BatchCalculationItem(ahsp_code="A.2.3.1.1", volume=Decimal("16")),
        BatchCalculationItem(ahsp_code="A.3.2.1.2", volume=Decimal("14")),
        BatchCalculationItem(ahsp_code="A.4.1.1.8", volume=Decimal("10")),
        BatchCalculationItem(ahsp_code="A.4.4.1.9", volume=Decimal("80")),
    ]
    req = OpnameAnalysisRequest(
        project_name="Uji EVM Rumah 45",
        region_id="dki_jakarta",
        items=items,
        total_weeks=12,
        report_week=6,
        period_no=2,
        dp_pct=Decimal("20.0"),
        retention_pct=Decimal("5.0"),
        ppn_pct=Decimal("11.0"),
        actual_cost_spent=Decimal("50000000"),
        progress_entries=[
            ItemProgressEntry(ahsp_code="A.2.3.1.1", prev_pct=Decimal("80"), actual_pct=Decimal("100")),
            ItemProgressEntry(ahsp_code="A.3.2.1.2", prev_pct=Decimal("40"), actual_pct=Decimal("100")),
            ItemProgressEntry(ahsp_code="A.4.1.1.8", prev_pct=Decimal("20"), actual_pct=Decimal("60")),
            ItemProgressEntry(ahsp_code="A.4.4.1.9", prev_pct=Decimal("0"), actual_pct=Decimal("25")),
        ],
    )
    res1 = m4_calc.analyze(req)
    res2 = m4_calc.analyze(req)
    assert res1.model_dump() == res2.model_dump()
    assert res1.engine_metadata.deterministic is True
    assert res1.engine_metadata.llm_math_used is False

    e = res1.evm
    assert e.ac == Decimal("50000000.00")
    assert e.sv == e.ev - e.pv
    assert e.cv == e.ev - e.ac
    assert e.etc == max(Decimal("0.00"), e.eac - e.ac)
    assert e.vac == e.bac - e.eac
    assert res1.s_curve_comparison[5].actual_cum_pct == e.actual_pct
    assert res1.s_curve_comparison[6].actual_cum_pct is None

    # Berita Acara Payment Certificate exact Decimal check
    b = res1.billing
    assert b.cumulative_gross_value == e.ev
    assert b.period_gross_value == (b.cumulative_gross_value - b.previous_gross_value)
    expected_dp = (b.period_gross_value * Decimal("0.20")).quantize(Decimal("0.01"))
    expected_ret = (b.period_gross_value * Decimal("0.05")).quantize(Decimal("0.01"))
    expected_net = b.period_gross_value - expected_dp - expected_ret
    expected_ppn = (expected_net * Decimal("0.11")).quantize(Decimal("0.01"))
    assert b.dp_deduction_amount == expected_dp
    assert b.retention_amount == expected_ret
    assert b.net_billable_before_ppn == expected_net
    assert b.ppn_amount == expected_ppn
    assert b.total_payable_this_period == expected_net + expected_ppn


def test_m4_excel_live_formulas(m4_calc: OpnameEVMCalculator) -> None:
    opname = m4_calc.analyze(
        OpnameAnalysisRequest(
            project_name="Proyek Opname Excel",
            items=[
                BatchCalculationItem(ahsp_code="A.4.1.1.8", volume=Decimal("10")),
                BatchCalculationItem(ahsp_code="A.4.4.1.9", volume=Decimal("60")),
            ],
            total_weeks=10,
            report_week=5,
            progress_entries=[
                ItemProgressEntry(ahsp_code="A.4.1.1.8", prev_pct=Decimal("20"), actual_pct=Decimal("70")),
                ItemProgressEntry(ahsp_code="A.4.4.1.9", prev_pct=Decimal("0"), actual_pct=Decimal("30")),
            ],
        )
    )
    xlsx_bytes = build_opname_excel(opname)
    wb = load_workbook(BytesIO(xlsx_bytes), data_only=False)
    assert wb.sheetnames == [
        "Ringkasan_EVM_BA",
        "Opname_Per_Item",
        "Kurva_S_Rencana_vs_Aktual",
    ]
    ws_sum = wb["Ringkasan_EVM_BA"]
    assert str(ws_sum["C11"].value) == "=C9-C8"
    assert str(ws_sum["C12"].value) == "=C9-C10"
    assert str(ws_sum["C29"].value) == "=C27+C28"


def test_m4_api_presets_excel_and_pdf_smoke() -> None:
    client = TestClient(app)

    r_root = client.get("/")
    assert r_root.status_code == 200
    assert "m4_opname" in r_root.json()["active_modules"]

    r_health = client.get("/api/v1/m4/health")
    assert r_health.status_code == 200
    assert r_health.json()["module"] == "m4_opname"
    assert r_health.json()["catalog_items"] >= 80

    base_items = [
        {"ahsp_code": "A.2.3.1.1", "volume": 15},
        {"ahsp_code": "A.4.1.1.8", "volume": 10},
        {"ahsp_code": "A.4.4.1.9", "volume": 65},
    ]

    for preset in ("on_track", "delayed_overbudget", "ahead_efficient"):
        r_sim = client.post(
            "/api/v1/m4/simulate-preset",
            json={
                "project_name": "Uji Simulasi M4",
                "items": base_items,
                "total_weeks": 12,
                "report_week": 6,
                "preset": preset,
            },
        )
        assert r_sim.status_code == 200
        sim = r_sim.json()
        assert len(sim["progress_entries"]) == 3

        an_payload = {
            "project_name": "Uji Simulasi M4",
            "items": base_items,
            "total_weeks": 12,
            "report_week": sim["report_week"],
            "period_no": sim["period_no"],
            "progress_entries": sim["progress_entries"],
            "actual_cost_spent": sim["actual_cost_spent"],
        }
        r_an = client.post("/api/v1/m4/analyze", json=an_payload)
        assert r_an.status_code == 200
        body = r_an.json()
        if preset == "delayed_overbudget":
            assert Decimal(body["evm"]["spi"]) < Decimal("0.90")
            assert Decimal(body["evm"]["cpi"]) < Decimal("0.95")
            assert any("SCM" in a or "Show Cause" in a for a in body["alerts"])
        if preset == "ahead_efficient":
            assert Decimal(body["evm"]["spi"]) > Decimal("1.00")
            assert Decimal(body["evm"]["cpi"]) > Decimal("1.00")

    # Export Excel & PDF
    r_xlsx = client.post("/api/v1/m4/export-xlsx", json=an_payload)
    assert r_xlsx.status_code == 200
    assert (
        r_xlsx.headers["content-type"]
        == "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
    )
    assert len(r_xlsx.content) > 4000

    r_pdf = client.post(
        "/api/v1/m4/export-pdf",
        json={
            **an_payload,
            "company_name": "PT Konstruksi Presisi Nusantara",
            "client_name": "Bpk. Andi Wijaya",
            "contract_number": "SPK/2026/045",
        },
    )
    assert r_pdf.status_code == 200
    assert r_pdf.headers["content-type"] == "application/pdf"
    assert r_pdf.content.startswith(b"%PDF-")
    assert len(r_pdf.content) > 2000
