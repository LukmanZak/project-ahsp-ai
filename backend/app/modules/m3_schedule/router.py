"""FastAPI router for Modul 3 (/api/v1/m3/*)."""

from __future__ import annotations

from functools import lru_cache

from fastapi import APIRouter, HTTPException
from fastapi.responses import Response

from app.core.config import settings
from app.core.database import AHSPRepository
from app.modules.m3_schedule.calculator import ScheduleCalculator
from app.modules.m3_schedule.excel_exporter import build_schedule_excel
from app.modules.m3_schedule.pdf_exporter import build_schedule_pdf
from app.modules.m3_schedule.schemas import (
    ScheduleAnalysisRequest,
    ScheduleAnalysisResponse,
    SchedulePDFRequest,
)

router = APIRouter(
    prefix="/api/v1/m3",
    tags=["Modul 3 — Jadwal Kerja (Gantt), Kurva-S & Cashflow"],
)


@lru_cache(maxsize=1)
def get_m3_services() -> tuple[AHSPRepository, ScheduleCalculator]:
    repo = AHSPRepository()
    calc = ScheduleCalculator(repository=repo)
    return repo, calc


@router.get("/health")
def health_check() -> dict:
    repo, _ = get_m3_services()
    return {
        "status": "ok",
        "module": "m3_schedule",
        "version": settings.app_version,
        "catalog_items": len(repo.list_ahsp_items()),
        "deterministic": True,
        "llm_math_used": False,
    }


@router.post("/analyze", response_model=ScheduleAnalysisResponse)
def analyze_schedule(req: ScheduleAnalysisRequest) -> ScheduleAnalysisResponse:
    _, calc = get_m3_services()
    try:
        return calc.analyze(req)
    except ValueError as exc:
        raise HTTPException(status_code=404, detail=str(exc)) from exc


@router.post("/export-xlsx")
def export_schedule_xlsx(req: ScheduleAnalysisRequest) -> Response:
    _, calc = get_m3_services()
    try:
        sched = calc.analyze(req)
    except ValueError as exc:
        raise HTTPException(status_code=404, detail=str(exc)) from exc

    xlsx_bytes = build_schedule_excel(sched)
    safe_name = "".join(
        c if (c.isascii() and c.isalnum()) or c in ("-", "_") else "_" for c in req.project_name
    )[:40]
    filename = f"KurvaS_Cashflow_{safe_name or 'AHSP'}_{sched.region_id}.xlsx"
    return Response(
        content=xlsx_bytes,
        media_type="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
        headers={"Content-Disposition": f'attachment; filename="{filename}"'},
    )


@router.post("/export-pdf")
def export_schedule_pdf(req: SchedulePDFRequest) -> Response:
    _, calc = get_m3_services()
    try:
        sched = calc.analyze(req)
    except ValueError as exc:
        raise HTTPException(status_code=404, detail=str(exc)) from exc

    pdf_bytes = build_schedule_pdf(
        sched=sched,
        company_name=req.company_name,
        client_name=req.client_name,
        project_manager=req.project_manager,
        notes=req.notes,
    )
    safe_name = "".join(
        c if (c.isascii() and c.isalnum()) or c in ("-", "_") else "_" for c in req.project_name
    )[:40]
    filename = f"KurvaS_Gantt_{safe_name or 'AHSP'}_{sched.region_id}.pdf"
    return Response(
        content=pdf_bytes,
        media_type="application/pdf",
        headers={"Content-Disposition": f'attachment; filename="{filename}"'},
    )
