"""Unit and API tests for Modul 3 (Jadwal Kerja, Kurva-S & Cashflow)."""

from __future__ import annotations

from decimal import Decimal
from io import BytesIO

import pytest
from fastapi.testclient import TestClient
from openpyxl import load_workbook

from app.core.database import AHSPRepository
from app.main import app
from app.modules.m1_ahsp.schemas import BatchCalculationItem
from app.modules.m3_schedule.calculator import ScheduleCalculator
from app.modules.m3_schedule.excel_exporter import build_schedule_excel
from app.modules.m3_schedule.schemas import (
    ScheduleAnalysisRequest,
    StageOverride,
    TerminMilestone,
)


@pytest.fixture(scope="module")
def m3_calc() -> ScheduleCalculator:
    return ScheduleCalculator(AHSPRepository())


def test_schedule_determinism_weights_sum_to_100_and_working_capital(
    m3_calc: ScheduleCalculator,
) -> None:
    items = [
        BatchCalculationItem(ahsp_code="A.2.2.1.4", volume=Decimal("28")),
        BatchCalculationItem(ahsp_code="A.2.3.1.1", volume=Decimal("16")),
        BatchCalculationItem(ahsp_code="A.3.2.1.2", volume=Decimal("14")),
        BatchCalculationItem(ahsp_code="A.4.1.1.8", volume=Decimal("10")),
        BatchCalculationItem(ahsp_code="A.4.4.1.9", volume=Decimal("95")),
        BatchCalculationItem(ahsp_code="A.5.1.1.1", volume=Decimal("12")),
        BatchCalculationItem(ahsp_code="A.4.7.1.11", volume=Decimal("120")),
    ]
    req = ScheduleAnalysisRequest(
        project_name="Uji Kurva-S Rumah 45",
        region_id="dki_jakarta",
        items=items,
        total_weeks=12,
        material_lead_weeks=1,
    )
    res1 = m3_calc.analyze(req)
    res2 = m3_calc.analyze(req)

    assert res1.model_dump() == res2.model_dump()
    assert res1.engine_metadata.deterministic is True
    assert res1.engine_metadata.llm_math_used is False

    # Sum of stage weights and weekly weights must equal exactly 100.00%
    stage_sum = sum((s.weight_pct for s in res1.stages), Decimal("0"))
    weekly_sum = sum((w.weekly_weight_pct for w in res1.weekly_timeline), Decimal("0"))
    assert stage_sum == Decimal("100.00")
    assert weekly_sum == Decimal("100.00")
    assert res1.weekly_timeline[-1].cumulative_weight_pct == Decimal("100.00")

    # Total cash-in from default 100% termins matches rab_before_tax (modulo <=0.05 rounding)
    total_cash_in = sum((w.cash_in_termin for w in res1.weekly_timeline), Decimal("0"))
    assert abs(total_cash_in - res1.rab_before_tax) <= Decimal("0.10")

    # Back-loaded termin scenario should trigger working capital need > 0
    backloaded = m3_calc.analyze(
        ScheduleAnalysisRequest(
            project_name="Termin Akhir",
            items=items,
            total_weeks=8,
            termin_schedule=[
                TerminMilestone(label="Pelunasan Akhir", week=8, pct_of_contract=Decimal("100")),
            ],
            stage_overrides=[
                StageOverride(stage_id="struktur", start_week=2, duration_weeks=3),
            ],
        )
    )
    assert backloaded.min_cash_balance < Decimal("0")
    assert backloaded.working_capital_needed == abs(backloaded.min_cash_balance)


def test_m3_excel_contains_live_kurvas_and_cashflow_formulas(
    m3_calc: ScheduleCalculator,
) -> None:
    sched = m3_calc.analyze(
        ScheduleAnalysisRequest(
            project_name="Proyek Kurva-S Excel",
            items=[
                BatchCalculationItem(ahsp_code="A.4.1.1.8", volume=Decimal("10")),
                BatchCalculationItem(ahsp_code="A.4.4.1.9", volume=Decimal("60")),
            ],
            total_weeks=6,
        )
    )
    xlsx_bytes = build_schedule_excel(sched)
    wb = load_workbook(BytesIO(xlsx_bytes), data_only=False)
    assert wb.sheetnames == ["Kurva_S_Gantt", "Proyeksi_Cashflow"]

    ws1 = wb["Kurva_S_Gantt"]
    s1_formulas = [
        str(c.value)
        for row in ws1.iter_rows()
        for c in row
        if isinstance(c.value, str) and c.value.startswith("=")
    ]
    assert any("ROUND(" in f for f in s1_formulas)
    assert any(f.startswith("=SUM(") for f in s1_formulas)

    ws2 = wb["Proyeksi_Cashflow"]
    assert str(ws2["F5"].value) == "=D5+E5"
    assert str(ws2["G5"].value) == "=C5-F5"
    assert str(ws2["H5"].value) == "=G5"
    assert str(ws2["H6"].value) == "=H5+G6"


def test_m3_api_endpoints_smoke() -> None:
    client = TestClient(app)
    r_root = client.get("/")
    assert r_root.status_code == 200
    assert "m3_schedule" in r_root.json()["active_modules"]

    r_health = client.get("/api/v1/m3/health")
    assert r_health.status_code == 200
    assert r_health.json()["module"] == "m3_schedule"
    assert r_health.json()["catalog_items"] >= 66

    payload = {
        "project_name": "Uji API M3",
        "region_id": "dki_jakarta",
        "items": [
            {"ahsp_code": "A.4.1.1.8", "volume": 8},
            {"ahsp_code": "A.4.4.1.9", "volume": 50},
            {"ahsp_code": "A.5.1.1.1", "volume": 10},
        ],
        "total_weeks": 10,
        "material_lead_weeks": 1,
    }
    r_an = client.post("/api/v1/m3/analyze", json=payload)
    assert r_an.status_code == 200
    body = r_an.json()
    assert len(body["weekly_timeline"]) == 10
    assert Decimal(body["weekly_timeline"][-1]["cumulative_weight_pct"]) == Decimal("100.00")

    r_xlsx = client.post("/api/v1/m3/export-xlsx", json=payload)
    assert r_xlsx.status_code == 200
    assert (
        r_xlsx.headers["content-type"]
        == "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
    )
    assert len(r_xlsx.content) > 4000

    pdf_payload = {
        **payload,
        "company_name": "PT Karya Presisi — Studio",
        "client_name": "Bpk. Andi Wijaya",
        "project_manager": "Ir. Budi Santoso",
        "notes": "Jadwal mengacu SPK rev.1 ±10 mg.",
    }
    r_pdf = client.post("/api/v1/m3/export-pdf", json=pdf_payload)
    assert r_pdf.status_code == 200
    assert r_pdf.headers["content-type"] == "application/pdf"
    assert r_pdf.content.startswith(b"%PDF-")
    assert len(r_pdf.content) > 2000
