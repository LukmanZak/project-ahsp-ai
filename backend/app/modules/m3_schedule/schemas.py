"""Pydantic v2 contracts for Modul 3 (Jadwal Kerja, Kurva-S & Proyeksi Cashflow)."""

from __future__ import annotations

from decimal import Decimal

from pydantic import BaseModel, Field

from app.modules.m1_ahsp.schemas import BatchCalculationItem, EngineMetadata


class StageOverride(BaseModel):
    stage_id: str
    start_week: int = Field(ge=1, le=104)
    duration_weeks: int = Field(ge=1, le=104)


class TerminMilestone(BaseModel):
    label: str = Field(..., min_length=1, max_length=60)
    week: int = Field(ge=1, le=104)
    pct_of_contract: Decimal = Field(ge=Decimal("0"), le=Decimal("100"))


class ScheduleAnalysisRequest(BaseModel):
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


class ScheduledWorkItem(BaseModel):
    ahsp_code: str
    ahsp_name: str
    category: str
    volume: Decimal
    unit: str
    rab_cost: Decimal
    weight_pct: Decimal


class ScheduledStage(BaseModel):
    stage_id: str
    stage_label: str
    order: int
    start_week: int
    duration_weeks: int
    end_week: int
    item_count: int
    rab_cost: Decimal
    rap_material_cost: Decimal
    rap_labor_equip_cost: Decimal
    weight_pct: Decimal
    items: list[ScheduledWorkItem]
    weekly_weights: list[Decimal]


class WeeklyCashflowPoint(BaseModel):
    week: int
    weekly_weight_pct: Decimal
    cumulative_weight_pct: Decimal
    weekly_rab_value: Decimal
    cash_in_termin: Decimal
    termin_label: str | None = None
    cash_out_material: Decimal
    cash_out_labor_equip: Decimal
    total_cash_out: Decimal
    net_cashflow: Decimal
    cumulative_cashflow: Decimal


class ScheduleAnalysisResponse(BaseModel):
    project_name: str
    region_id: str
    region_name: str
    total_weeks: int
    material_lead_weeks: int
    rab_before_tax: Decimal
    rab_grand_total: Decimal
    rap_total_order: Decimal

    stages: list[ScheduledStage]
    termin_schedule: list[TerminMilestone]
    weekly_timeline: list[WeeklyCashflowPoint]

    peak_weekly_outflow: Decimal
    peak_week: int
    min_cash_balance: Decimal
    min_cash_week: int
    working_capital_needed: Decimal
    ending_cash_balance: Decimal

    audit_log: list[str]
    engine_metadata: EngineMetadata = Field(
        default_factory=lambda: EngineMetadata(formula_version="AHSP-PUPR-SCHED-v1")
    )


class SchedulePDFRequest(ScheduleAnalysisRequest):
    company_name: str = Field(default="PT Konstruksi Presisi Nusantara", max_length=120)
    client_name: str = Field(default="Pemilik Proyek", max_length=120)
    project_manager: str = Field(default="Ir. Budi Santoso", max_length=120)
    notes: str = Field(default="", max_length=1500)
