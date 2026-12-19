"""FastAPI Application Entrypoint.

Structured modularly so future Modul 2, 3, and 4 routers can be mounted cleanly
alongside Modul 1 without touching M1 logic.
"""

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware

from app.core.config import settings
from app.modules.m1_ahsp.router import router as m1_router
from app.modules.m2_rap.router import router as m2_router
from app.modules.m3_schedule.router import router as m3_router
from app.modules.m4_opname.router import router as m4_router

app = FastAPI(
    title=settings.app_name,
    version=settings.app_version,
    description=(
        "Platform Estimasi Konstruksi Berbasis AI — Modul 1: Hybrid RAG AHSP PUPR "
        "+ Modul 2: Rekap Material, Tenaga & RAP/PO + Modul 3: Jadwal, Kurva-S & Cashflow "
        "+ Modul 4: Opname Progres Lapangan & EVM (Zero LLM Math)."
    ),
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=settings.cors_origin_list,
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

# Mount Modul 1, 2, 3 & 4
app.include_router(m1_router)
app.include_router(m2_router)
app.include_router(m3_router)
app.include_router(m4_router)


@app.get("/")
def root() -> dict:
    return {
        "service": settings.app_name,
        "version": settings.app_version,
        "active_modules": ["m1_ahsp", "m2_rap", "m3_schedule", "m4_opname"],
        "planned_modules": [],
        "docs_url": "/docs",
    }
