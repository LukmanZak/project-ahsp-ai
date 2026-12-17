"""Pydantic v2 contracts for Modul 2 (Rekap Material, Tenaga & RAP/PO)."""

from __future__ import annotations

from decimal import Decimal
from typing import Literal

from pydantic import BaseModel, Field

from app.modules.m1_ahsp.schemas import (
    BatchCalculationItem,
    EngineMetadata,
    ResourceType,
)


class ProcurementRule(BaseModel):
    resource_id: str
    market_unit: str
    pack_size: Decimal
    conversion_note: str


class ResourceSourceContribution(BaseModel):
    ahsp_code: str
    ahsp_name: str
    category: str
    work_unit: str
    work_volume: Decimal
    coefficient: Decimal
    contributed_qty: Decimal


class RAPResourceLine(BaseModel):
    resource_id: str
    type: ResourceType
    name: str
    base_unit: str

    raw_quantity: Decimal
    waste_pct: Decimal
    qty_with_waste: Decimal

    market_unit: str
    pack_size: Decimal
    conversion_note: str
    market_pack_qty: Decimal
    equivalent_order_qty: Decimal

    rab_unit_price: Decimal
    rap_unit_price: Decimal
    is_rap_price_overridden: bool = False
    is_waste_overridden: bool = False

    rab_net_cost: Decimal
    rap_net_cost: Decimal
    rap_order_cost: Decimal

    sources: list[ResourceSourceContribution]


class WorkforceCrewEstimate(BaseModel):
    resource_id: str
    name: str
    total_oh: Decimal
    rounded_oh: Decimal
    recommended_workers: int
    rap_order_cost: Decimal


class CostComposition(BaseModel):
    tenaga_pct: Decimal
    bahan_pct: Decimal
    peralatan_pct: Decimal


class RAPAnalysisRequest(BaseModel):
    project_name: str = Field(default="Estimasi RAB Proyek", max_length=120)
    region_id: str = Field(default="dki_jakarta")
    items: list[BatchCalculationItem] = Field(..., min_length=1)
    overhead_pct: Decimal = Field(default=Decimal("10.0"), ge=Decimal("0"), le=Decimal("50"))
    ppn_pct: Decimal = Field(default=Decimal("11.0"), ge=Decimal("0"), le=Decimal("25"))
    price_overrides: dict[str, Decimal] = Field(default_factory=dict)

    default_material_waste_pct: Decimal = Field(
        default=Decimal("5.0"), ge=Decimal("0"), le=Decimal("30")
    )
    waste_overrides: dict[str, Decimal] = Field(default_factory=dict)
    rap_discount_pct: Decimal = Field(
        default=Decimal("0.0"), ge=Decimal("-30"), le=Decimal("50")
    )
    rap_price_overrides: dict[str, Decimal] = Field(default_factory=dict)

    cement_bag_kg: Literal[40, 50] = 50
    rebar_diameter_mm: Literal[8, 10, 12] = 10
    target_duration_days: int = Field(default=60, ge=1, le=1000)


class RAPAnalysisResponse(BaseModel):
    project_name: str
    region_id: str
    region_name: str
    ikk_multiplier: Decimal
    overhead_pct: Decimal
    ppn_pct: Decimal

    default_material_waste_pct: Decimal
    rap_discount_pct: Decimal
    cement_bag_kg: int
    rebar_diameter_mm: int
    target_duration_days: int

    bahan_lines: list[RAPResourceLine]
    tenaga_lines: list[RAPResourceLine]
    peralatan_lines: list[RAPResourceLine]

    rab_direct_cost: Decimal
    rab_before_tax: Decimal
    rab_ppn: Decimal
    rab_grand_total: Decimal

    rap_bahan_net: Decimal
    rap_tenaga_net: Decimal
    rap_peralatan_net: Decimal
    rap_total_net: Decimal

    rap_bahan_order: Decimal
    rap_tenaga_order: Decimal
    rap_peralatan_order: Decimal
    rap_total_order: Decimal

    projected_gross_margin: Decimal
    projected_margin_pct: Decimal
    projected_net_margin: Decimal
    projected_net_margin_pct: Decimal

    cost_composition: CostComposition

    total_labor_oh: Decimal
    total_labor_rounded_oh: Decimal
    recommended_total_crew: int
    workforce_breakdown: list[WorkforceCrewEstimate]

    audit_log: list[str]
    engine_metadata: EngineMetadata = Field(
        default_factory=lambda: EngineMetadata(formula_version="AHSP-PUPR-RAP-v1")
    )


class POPDFRequest(RAPAnalysisRequest):
    company_name: str = Field(default="PT Konstruksi Presisi Nusantara", max_length=120)
    supplier_name: str = Field(default="TB / Supplier Bahan Bangunan", max_length=120)
    delivery_address: str = Field(default="Lokasi Proyek", max_length=200)
    notes: str = Field(default="", max_length=1500)
