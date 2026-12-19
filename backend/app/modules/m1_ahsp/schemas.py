"""Pydantic v2 contracts for Modul 1 (AHSP RAG + Deterministic Calculator)."""

from __future__ import annotations

from decimal import Decimal
from typing import Literal

from pydantic import BaseModel, Field


ResourceType = Literal["tenaga", "bahan", "peralatan"]


class RegionPreset(BaseModel):
    region_id: str
    name: str
    ikk_multiplier: Decimal
    notes: str


class HSDResource(BaseModel):
    resource_id: str
    type: ResourceType
    name: str
    unit: str
    unit_price: Decimal


class AHSPComponent(BaseModel):
    type: ResourceType
    resource_id: str
    name: str
    unit: str
    coefficient: Decimal


class AHSPItem(BaseModel):
    code: str
    category: str
    name: str
    unit: str
    regulation_ref: str
    aliases: list[str] = Field(default_factory=list)
    components: list[AHSPComponent]


class RetrievalEvidence(BaseModel):
    rank: int
    bm25_score: float
    bm25_raw_score: float = 0.0
    bm25_rank: int
    vector_score: float
    vector_rank: int
    rrf_score: float
    exact_code_boost: float = 0.0
    token_coverage: float = 0.0
    matched_tokens: list[str] = Field(default_factory=list)
    retrieval_mode: str


class MatchDecision(BaseModel):
    status: Literal["verified", "needs_review", "rejected"]
    tier: Literal[
        "tier1_deterministic_pass",
        "tier1_deterministic_reject",
        "tier2_llm_verifier",
        "tier2_offline_hitl",
    ]
    model_used: str
    reason: str


class AHSPSearchHit(BaseModel):
    item: AHSPItem
    evidence: RetrievalEvidence


class SearchRequest(BaseModel):
    query: str = Field(..., min_length=1, max_length=500)
    top_k: int = Field(default=5, ge=1, le=50)
    category: str | None = None


class SearchResponse(BaseModel):
    query: str
    retrieval_mode: str
    total_catalog_items: int
    hits: list[AHSPSearchHit]


class CalculationLineItem(BaseModel):
    type: ResourceType
    resource_id: str
    name: str
    unit: str
    coefficient: Decimal
    unit_price: Decimal
    is_overridden: bool = False
    subtotal: Decimal
    formula_str: str


class EngineMetadata(BaseModel):
    deterministic: bool = True
    llm_math_used: bool = False
    arithmetic_precision: str = "decimal.Decimal (ROUND_HALF_UP)"
    formula_version: str = "AHSP-PUPR-v1"


class SingleCalculationRequest(BaseModel):
    ahsp_code: str
    volume: Decimal = Field(default=Decimal("1"), gt=Decimal("0"))
    region_id: str = Field(default="dki_jakarta")
    overhead_pct: Decimal = Field(default=Decimal("10.0"), ge=Decimal("0"), le=Decimal("50"))
    ppn_pct: Decimal = Field(default=Decimal("11.0"), ge=Decimal("0"), le=Decimal("25"))
    price_overrides: dict[str, Decimal] = Field(default_factory=dict)


class CalculationResult(BaseModel):
    ahsp_code: str
    ahsp_name: str
    category: str
    unit: str
    regulation_ref: str
    region_id: str
    region_name: str
    ikk_multiplier: Decimal
    volume: Decimal
    overhead_pct: Decimal
    ppn_pct: Decimal

    tenaga_items: list[CalculationLineItem]
    bahan_items: list[CalculationLineItem]
    peralatan_items: list[CalculationLineItem]

    subtotal_tenaga: Decimal
    subtotal_bahan: Decimal
    subtotal_peralatan: Decimal
    direct_cost: Decimal
    overhead_profit_amount: Decimal
    unit_price_hsp: Decimal
    total_before_tax: Decimal
    ppn_amount: Decimal
    grand_total: Decimal

    formula_audit_log: list[str]
    engine_metadata: EngineMetadata = Field(default_factory=EngineMetadata)


class BatchCalculationItem(BaseModel):
    ahsp_code: str
    volume: Decimal = Field(default=Decimal("1"), gt=Decimal("0"))


class BatchCalculationRequest(BaseModel):
    project_name: str = Field(default="Estimasi RAB Proyek")
    region_id: str = Field(default="dki_jakarta")
    items: list[BatchCalculationItem] = Field(..., min_length=1)
    overhead_pct: Decimal = Field(default=Decimal("10.0"), ge=Decimal("0"), le=Decimal("50"))
    ppn_pct: Decimal = Field(default=Decimal("11.0"), ge=Decimal("0"), le=Decimal("25"))
    price_overrides: dict[str, Decimal] = Field(default_factory=dict)


class BatchCalculationResponse(BaseModel):
    project_name: str
    region_id: str
    region_name: str
    ikk_multiplier: Decimal
    overhead_pct: Decimal
    ppn_pct: Decimal
    results: list[CalculationResult]
    total_before_tax: Decimal
    total_ppn: Decimal
    grand_total: Decimal
    engine_metadata: EngineMetadata = Field(default_factory=EngineMetadata)


class NaturalLanguageEstimateRequest(BaseModel):
    prompt: str = Field(..., min_length=2, max_length=2000)
    region_id: str = Field(default="dki_jakarta")
    top_k: int = Field(default=3, ge=1, le=10)
    overhead_pct: Decimal = Field(default=Decimal("10.0"), ge=Decimal("0"), le=Decimal("50"))
    ppn_pct: Decimal = Field(default=Decimal("11.0"), ge=Decimal("0"), le=Decimal("25"))
    price_overrides: dict[str, Decimal] = Field(default_factory=dict)


class ParsedWorkLine(BaseModel):
    work_query: str
    volume: Decimal
    detected_unit: str | None = None
    unit_warning: str | None = None
    decision: MatchDecision
    selected_hit: AHSPSearchHit | None = None
    alternative_hits: list[AHSPSearchHit] = Field(default_factory=list)
    calculation: CalculationResult | None = None


class NaturalLanguageEstimateResponse(BaseModel):
    prompt: str
    region_id: str
    region_name: str
    parser_mode: str
    retrieval_mode: str
    lines: list[ParsedWorkLine]
    total_before_tax: Decimal
    total_ppn: Decimal
    grand_total: Decimal
    architecture_guarantee: str = (
        "AI/RAG strictly used for intent parsing and AHSP coefficient retrieval; "
        "all monetary arithmetic computed deterministically via Python Decimal."
    )
    engine_metadata: EngineMetadata = Field(default_factory=EngineMetadata)


class SavedProjectItem(BaseModel):
    ahsp_code: str
    volume: Decimal = Field(gt=Decimal("0"))
    query_text: str = ""


class SaveProjectRequest(BaseModel):
    project_id: str | None = None
    project_name: str = Field(..., min_length=1, max_length=120)
    region_id: str = Field(default="dki_jakarta")
    overhead_pct: Decimal = Field(default=Decimal("10.0"), ge=Decimal("0"), le=Decimal("50"))
    ppn_pct: Decimal = Field(default=Decimal("11.0"), ge=Decimal("0"), le=Decimal("25"))
    prompt: str = ""
    items: list[SavedProjectItem] = Field(..., min_length=1)
    price_overrides: dict[str, Decimal] = Field(default_factory=dict)


class SavedProjectRecord(BaseModel):
    project_id: str
    project_name: str
    region_id: str
    overhead_pct: Decimal
    ppn_pct: Decimal
    prompt: str
    items: list[SavedProjectItem]
    price_overrides: dict[str, Decimal]
    grand_total: Decimal
    created_at: str
    updated_at: str


class RABProposalPDFRequest(BatchCalculationRequest):
    company_name: str = Field(default="PT Konstruksi Presisi Nusantara", max_length=120)
    client_name: str = Field(default="Pemilik Proyek", max_length=120)
    valid_days: int = Field(default=14, ge=1, le=365)
    notes: str = Field(default="", max_length=1500)


class BoQImportRequest(BaseModel):
    filename: str = Field(..., min_length=1, max_length=255)
    content_base64: str = Field(..., min_length=4)
    region_id: str = Field(default="dki_jakarta")
    overhead_pct: Decimal = Field(default=Decimal("10.0"), ge=Decimal("0"), le=Decimal("50"))
    ppn_pct: Decimal = Field(default=Decimal("11.0"), ge=Decimal("0"), le=Decimal("25"))
    price_overrides: dict[str, Decimal] = Field(default_factory=dict)


class BoQImportResponse(NaturalLanguageEstimateResponse):
    filename: str
    rows_read: int
    matched_count: int
    rejected_count: int


class ScenarioInput(BatchCalculationRequest):
    label: str = Field(default="Skenario A", min_length=1, max_length=80)


class ScenarioCompareRequest(BaseModel):
    scenario_a: ScenarioInput
    scenario_b: ScenarioInput


class CategoryDiff(BaseModel):
    category: str
    cost_a: Decimal
    cost_b: Decimal
    delta: Decimal
    delta_pct: Decimal


class ScenarioCompareResponse(BaseModel):
    label_a: str
    label_b: str
    batch_a: BatchCalculationResponse
    batch_b: BatchCalculationResponse
    delta_before_tax: Decimal
    delta_grand_total: Decimal
    delta_pct: Decimal
    cheaper_scenario: str
    category_diffs: list[CategoryDiff]
    engine_metadata: EngineMetadata = Field(default_factory=EngineMetadata)


class ActiveWorkItem(BaseModel):
    ahsp_code: str
    volume: Decimal = Field(gt=Decimal("0"))
    query_text: str = ""


class ChatEstimateRequest(BaseModel):
    message: str = Field(..., min_length=1, max_length=2000)
    region_id: str = Field(default="dki_jakarta")
    overhead_pct: Decimal = Field(default=Decimal("10.0"), ge=Decimal("0"), le=Decimal("50"))
    ppn_pct: Decimal = Field(default=Decimal("11.0"), ge=Decimal("0"), le=Decimal("25"))
    price_overrides: dict[str, Decimal] = Field(default_factory=dict)
    current_items: list[ActiveWorkItem] = Field(default_factory=list)
    mode: Literal["auto", "replace", "append"] = "auto"


class AgentTraceStep(BaseModel):
    step: Literal["thinking", "vfs", "rag", "guardrail", "calc"]
    title: str
    detail: str
    path: str | None = None
    status: Literal["done", "warn"] = "done"
    ms: int = 0


class RABAuditFinding(BaseModel):
    finding_id: str
    severity: Literal["critical", "warning", "info"]
    category: str
    title: str
    description: str
    recommended_ahsp_code: str | None = None
    recommended_ahsp_name: str | None = None
    recommended_volume: Decimal | None = None
    recommendation_reason: str = ""


class RABAuditResponse(BaseModel):
    project_name: str
    total_items_checked: int
    score: int = Field(ge=0, le=100)
    grade: str
    critical_count: int
    warning_count: int
    info_count: int
    summary: str
    findings: list[RABAuditFinding]
    engine_metadata: EngineMetadata = Field(
        default_factory=lambda: EngineMetadata(formula_version="AHSP-PUPR-AUDIT-v1")
    )


class HSDImportRequest(BaseModel):
    filename: str = Field(..., min_length=1, max_length=180)
    content_base64: str = Field(..., min_length=4)


class HSDImportLine(BaseModel):
    resource_id: str
    resource_type: str
    name: str
    unit: str
    baseline_price: Decimal
    local_price: Decimal
    delta_amount: Decimal
    delta_pct: Decimal


class HSDImportResponse(BaseModel):
    filename: str
    rows_read: int
    matched_count: int
    skipped_count: int
    unmatched_rows: list[str]
    matched_lines: list[HSDImportLine]
    price_overrides: dict[str, Decimal]
    engine_metadata: EngineMetadata = Field(
        default_factory=lambda: EngineMetadata(formula_version="AHSP-PUPR-HSD-IMPORT-v1")
    )
