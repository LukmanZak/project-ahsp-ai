"""FastAPI router for Modul 2 (/api/v1/m2/*)."""

from __future__ import annotations

from functools import lru_cache

from fastapi import APIRouter, HTTPException, Query
from fastapi.responses import Response

from app.core.config import settings
from app.core.database import AHSPRepository
from app.modules.m2_rap.calculator import RAPCalculator
from app.modules.m2_rap.excel_exporter import build_rap_excel
from app.modules.m2_rap.pdf_exporter import build_po_pdf
from app.modules.m2_rap.procurement import list_all_procurement_rules
from app.modules.m2_rap.schemas import (
    POPDFRequest,
    ProcurementRule,
    RAPAnalysisRequest,
    RAPAnalysisResponse,
)

router = APIRouter(
    prefix="/api/v1/m2",
    tags=["Modul 2 — Rekap Material, Tenaga & RAP/PO"],
)


@lru_cache(maxsize=1)
def get_m2_services() -> tuple[AHSPRepository, RAPCalculator]:
    repo = AHSPRepository()
    calc = RAPCalculator(repository=repo)
    return repo, calc


@router.get("/health")
def health_check() -> dict:
    repo, _ = get_m2_services()
    return {
        "status": "ok",
        "module": "m2_rap",
        "version": settings.app_version,
        "hsd_resources": len(repo.list_hsd()),
        "deterministic": True,
        "llm_math_used": False,
    }


@router.get("/procurement-rules", response_model=list[ProcurementRule])
def get_procurement_rules(
    cement_bag_kg: int = Query(default=50, ge=40, le=50),
    rebar_diameter_mm: int = Query(default=10, ge=8, le=12),
) -> list[ProcurementRule]:
    bag_kg = 40 if cement_bag_kg == 40 else 50
    rebar_mm = rebar_diameter_mm if rebar_diameter_mm in (8, 10, 12) else 10
    return list_all_procurement_rules(cement_bag_kg=bag_kg, rebar_diameter_mm=rebar_mm)


@router.post("/analyze", response_model=RAPAnalysisResponse)
def analyze_rap(req: RAPAnalysisRequest) -> RAPAnalysisResponse:
    _, calc = get_m2_services()
    try:
        return calc.analyze(req)
    except ValueError as exc:
        raise HTTPException(status_code=404, detail=str(exc)) from exc


@router.post("/export-xlsx")
def export_rap_xlsx(req: RAPAnalysisRequest) -> Response:
    _, calc = get_m2_services()
    try:
        rap = calc.analyze(req)
    except ValueError as exc:
        raise HTTPException(status_code=404, detail=str(exc)) from exc

    xlsx_bytes = build_rap_excel(rap)
    safe_name = "".join(
        c if (c.isascii() and c.isalnum()) or c in ("-", "_") else "_" for c in req.project_name
    )[:40]
    filename = f"RAP_PO_{safe_name or 'AHSP'}_{rap.region_id}.xlsx"

    return Response(
        content=xlsx_bytes,
        media_type="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
        headers={"Content-Disposition": f'attachment; filename="{filename}"'},
    )


@router.post("/export-pdf")
def export_rap_pdf(req: POPDFRequest) -> Response:
    _, calc = get_m2_services()
    try:
        rap = calc.analyze(req)
    except ValueError as exc:
        raise HTTPException(status_code=404, detail=str(exc)) from exc

    pdf_bytes = build_po_pdf(
        rap=rap,
        company_name=req.company_name,
        supplier_name=req.supplier_name,
        delivery_address=req.delivery_address,
        notes=req.notes,
    )
    safe_name = "".join(
        c if (c.isascii() and c.isalnum()) or c in ("-", "_") else "_" for c in req.project_name
    )[:40]
    filename = f"PO_Material_{safe_name or 'AHSP'}_{rap.region_id}.pdf"
    return Response(
        content=pdf_bytes,
        media_type="application/pdf",
        headers={"Content-Disposition": f'attachment; filename="{filename}"'},
    )
