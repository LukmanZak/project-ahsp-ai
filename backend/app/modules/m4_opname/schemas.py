"""Pydantic v2 contracts for Modul 4 (Opname Progres Lapangan & EVM)."""

from __future__ import annotations

from decimal import Decimal
from typing import Literal

from pydantic import BaseModel, Field

from app.modules.m1_ahsp.schemas import BatchCalculationItem, EngineMetadata
from app.modules.m3_schedule.schemas import StageOverride, TerminMilestone


class ItemProgressEntry(BaseModel):
    ahsp_code: str
    prev_pct: Decimal = Field(default=Decimal("0"), ge=Decimal("0"), le=Decimal("100"))
    actual_pct: Decimal = Field(default=Decimal("0"), ge=Decimal("0"), le=Decimal("100"))
    actual_cost_override: Decimal | None = Field(default=None, ge=Decimal("0"))
    field_note: str = Field(default="", max_length=240)
    photo_label: str = Field(default="", max_length=120)


class OpnameAnalysisRequest(BaseModel):
    project_name: str = Field(default="Estimasi RAB Proyek", max_length=120)
    region_id: str = Field(default="dki_jakarta")
    items: list[BatchCalculationItem] = Field(..., min_length=1)
    overhead_pct: Decimal = Field(default=Decimal("10.0"), ge=Decimal("0"), le=Decimal("50"))
    ppn_pct: Decimal = Field(default=Decimal("11.0"), ge=Decimal("0"), le=Decimal("25"))
    price_overrides: dict[str, Decimal] = Field(default_factory=dict)

    total_weeks: int = Field(default=12, ge=2, le=104)
    stage_overrides: list[StageOverride] = Field(default_factory=list)
    termin_schedule: list[TerminMilestone] = Field(default_factory=list)
    default_material_waste_pct: Decimal = Field(
        default=Decimal("5.0"), ge=Decimal("0"), le=Decimal("30")
    )
    rap_discount_pct: Decimal = Field(
        default=Decimal("0.0"), ge=Decimal("-30"), le=Decimal("50")
    )
    material_lead_weeks: int = Field(default=1, ge=0, le=2)

    report_week: int = Field(default=6, ge=1, le=104)
    period_no: int = Field(default=1, ge=1, le=60)
    progress_entries: list[ItemProgressEntry] = Field(default_factory=list)
    actual_cost_spent: Decimal | None = Field(default=None, ge=Decimal("0"))
    dp_pct: Decimal = Field(default=Decimal("20.0"), ge=Decimal("0"), le=Decimal("50"))
    retention_pct: Decimal = Field(default=Decimal("5.0"), ge=Decimal("0"), le=Decimal("20"))


class OpnameItemLine(BaseModel):
    ahsp_code: str
    ahsp_name: str
    category: str
    stage_id: str
    stage_label: str
    volume: Decimal
    unit: str
    rab_cost: Decimal
    weight_pct: Decimal
    planned_pct: Decimal
    prev_pct: Decimal
    actual_pct: Decimal
    delta_pct: Decimal
    deviation_pct: Decimal
    pv_value: Decimal
    prev_ev_value: Decimal
    ev_value: Decimal
    ac_value: Decimal
    is_ac_overridden: bool
    field_note: str
    photo_label: str


class OpnameStageSummary(BaseModel):
    stage_id: str
    stage_label: str
    start_week: int
    end_week: int
    rab_cost: Decimal
    weight_pct: Decimal
    planned_pct: Decimal
    actual_pct: Decimal
    deviation_pct: Decimal
    pv_value: Decimal
    ev_value: Decimal
    ac_value: Decimal


class SCurveComparisonPoint(BaseModel):
    week: int
    planned_weekly_pct: Decimal
    planned_cum_pct: Decimal
    pv_cum: Decimal
    actual_cum_pct: Decimal | None = None
    ev_cum: Decimal | None = None
    ac_cum: Decimal | None = None


class EVMMetrics(BaseModel):
    bac: Decimal
    rap_bac: Decimal
    pv: Decimal
    ev: Decimal
    ac: Decimal
    planned_pct: Decimal
    actual_pct: Decimal
    progress_deviation_pct: Decimal
    sv: Decimal
    cv: Decimal
    spi: Decimal
    cpi: Decimal
    eac: Decimal
    etc: Decimal
    vac: Decimal
    tcpi: Decimal
    forecast_completion_weeks: int
    schedule_status: str
    cost_status: str


class BeritaAcaraBilling(BaseModel):
    period_no: int
    report_week: int
    cumulative_gross_value: Decimal
    previous_gross_value: Decimal
    period_gross_value: Decimal
    dp_pct: Decimal
    dp_deduction_amount: Decimal
    retention_pct: Decimal
    retention_amount: Decimal
    net_billable_before_ppn: Decimal
    ppn_pct: Decimal
    ppn_amount: Decimal
    total_payable_this_period: Decimal


class OpnameAnalysisResponse(BaseModel):
    project_name: str
    region_id: str
    region_name: str
    total_weeks: int
    report_week: int
    period_no: int
    evm: EVMMetrics
    billing: BeritaAcaraBilling
    stages: list[OpnameStageSummary]
    item_lines: list[OpnameItemLine]
    s_curve_comparison: list[SCurveComparisonPoint]
    alerts: list[str]
    audit_log: list[str]
    engine_metadata: EngineMetadata = Field(
        default_factory=lambda: EngineMetadata(formula_version="AHSP-PUPR-OPNAME-EVM-v1")
    )


class OpnameSimulatePresetRequest(BaseModel):
    project_name: str = Field(default="Estimasi RAB Proyek", max_length=120)
    region_id: str = Field(default="dki_jakarta")
    items: list[BatchCalculationItem] = Field(..., min_length=1)
    overhead_pct: Decimal = Field(default=Decimal("10.0"), ge=Decimal("0"), le=Decimal("50"))
    ppn_pct: Decimal = Field(default=Decimal("11.0"), ge=Decimal("0"), le=Decimal("25"))
    price_overrides: dict[str, Decimal] = Field(default_factory=dict)
    total_weeks: int = Field(default=12, ge=2, le=104)
    stage_overrides: list[StageOverride] = Field(default_factory=list)
    default_material_waste_pct: Decimal = Field(
        default=Decimal("5.0"), ge=Decimal("0"), le=Decimal("30")
    )
    rap_discount_pct: Decimal = Field(
        default=Decimal("0.0"), ge=Decimal("-30"), le=Decimal("50")
    )
    material_lead_weeks: int = Field(default=1, ge=0, le=2)
    report_week: int = Field(default=6, ge=1, le=104)
    preset: Literal["on_track", "delayed_overbudget", "ahead_efficient"] = "on_track"


class OpnameSimulatePresetResponse(BaseModel):
    report_week: int
    period_no: int
    preset: str
    preset_label: str
    summary_note: str
    progress_entries: list[ItemProgressEntry]
    actual_cost_spent: Decimal


class OpnamePDFRequest(OpnameAnalysisRequest):
    company_name: str = Field(default="PT Konstruksi Presisi Nusantara", max_length=120)
    client_name: str = Field(default="Pemilik Proyek", max_length=120)
    contract_number: str = Field(default="SPK/2026/001", max_length=80)
    site_location: str = Field(default="", max_length=160)
    contractor_signer: str = Field(default="Ir. Budi Santoso", max_length=120)
    supervisor_signer: str = Field(default="CV Konsultan Pengawas Mandiri", max_length=120)
    owner_signer: str = Field(default="Pemilik Proyek / PPK", max_length=120)
    notes: str = Field(default="", max_length=1500)
