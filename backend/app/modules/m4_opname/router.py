"""FastAPI router for Modul 4 (/api/v1/m4/*)."""

from __future__ import annotations

from functools import lru_cache

from fastapi import APIRouter, HTTPException
from fastapi.responses import Response

from app.core.config import settings
from app.core.database import AHSPRepository
from app.modules.m4_opname.calculator import OpnameEVMCalculator
from app.modules.m4_opname.excel_exporter import build_opname_excel
from app.modules.m4_opname.pdf_exporter import build_opname_pdf
from app.modules.m4_opname.schemas import (
    OpnameAnalysisRequest,
    OpnameAnalysisResponse,
    OpnamePDFRequest,
    OpnameSimulatePresetRequest,
    OpnameSimulatePresetResponse,
)

router = APIRouter(
    prefix="/api/v1/m4",
    tags=["Modul 4 — Opname Progres Lapangan & EVM"],
)


@lru_cache(maxsize=1)
def get_m4_services() -> tuple[AHSPRepository, OpnameEVMCalculator]:
    repo = AHSPRepository()
    calc = OpnameEVMCalculator(repository=repo)
    return repo, calc


@router.get("/health")
def health_check() -> dict:
    repo, _ = get_m4_services()
    return {
        "status": "ok",
        "module": "m4_opname",
        "version": settings.app_version,
        "catalog_items": len(repo.list_ahsp_items()),
        "deterministic": True,
        "llm_math_used": False,
    }


@router.post("/analyze", response_model=OpnameAnalysisResponse)
def analyze_opname(req: OpnameAnalysisRequest) -> OpnameAnalysisResponse:
    _, calc = get_m4_services()
    try:
        return calc.analyze(req)
    except ValueError as exc:
        raise HTTPException(status_code=404, detail=str(exc)) from exc


@router.post("/simulate-preset", response_model=OpnameSimulatePresetResponse)
def simulate_opname_preset(req: OpnameSimulatePresetRequest) -> OpnameSimulatePresetResponse:
    _, calc = get_m4_services()
    try:
        return calc.simulate_preset(req)
    except ValueError as exc:
        raise HTTPException(status_code=404, detail=str(exc)) from exc


@router.post("/export-xlsx")
def export_opname_xlsx(req: OpnameAnalysisRequest) -> Response:
    _, calc = get_m4_services()
    try:
        opname = calc.analyze(req)
    except ValueError as exc:
        raise HTTPException(status_code=404, detail=str(exc)) from exc

    xlsx_bytes = build_opname_excel(opname)
    safe_name = "".join(
        c if (c.isascii() and c.isalnum()) or c in ("-", "_") else "_" for c in req.project_name
    )[:40]
    filename = f"Opname_EVM_MC{opname.period_no:02d}_{safe_name or 'AHSP'}.xlsx"
    return Response(
        content=xlsx_bytes,
        media_type="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
        headers={"Content-Disposition": f'attachment; filename="{filename}"'},
    )


@router.post("/export-pdf")
def export_opname_pdf(req: OpnamePDFRequest) -> Response:
    _, calc = get_m4_services()
    try:
        opname = calc.analyze(req)
    except ValueError as exc:
        raise HTTPException(status_code=404, detail=str(exc)) from exc

    pdf_bytes = build_opname_pdf(
        opname=opname,
        company_name=req.company_name,
        client_name=req.client_name,
        contract_number=req.contract_number,
        site_location=req.site_location,
        contractor_signer=req.contractor_signer,
        supervisor_signer=req.supervisor_signer,
        owner_signer=req.owner_signer,
        notes=req.notes,
    )
    safe_name = "".join(
        c if (c.isascii() and c.isalnum()) or c in ("-", "_") else "_" for c in req.project_name
    )[:40]
    filename = f"BeritaAcara_MC{opname.period_no:02d}_{safe_name or 'AHSP'}.pdf"
    return Response(
        content=pdf_bytes,
        media_type="application/pdf",
        headers={"Content-Disposition": f'attachment; filename="{filename}"'},
    )
