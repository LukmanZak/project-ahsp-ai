"""FastAPI Application Entrypoint.

Structured modularly so future Modul 2, 3, and 4 routers can be mounted cleanly
alongside Modul 1 without touching M1 logic.
"""

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware

from app.core.config import settings
from app.modules.m1_ahsp.router import router as m1_router

app = FastAPI(
    title=settings.app_name,
    version=settings.app_version,
    description=(
        "Platform Estimasi Konstruksi Berbasis AI — Modul 1: Hybrid RAG AHSP PUPR "
        "+ Kalkulator Deterministik (Zero LLM Math) + Export Excel Ber-Formula."
    ),
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=settings.cors_origin_list,
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

# Mount Modul 1
app.include_router(m1_router)

# Reserved mount points for upcoming modules:
# app.include_router(m2_router)  # Modul 2
# app.include_router(m3_router)  # Modul 3
# app.include_router(m4_router)  # Modul 4


@app.get("/")
def root() -> dict:
    return {
        "service": settings.app_name,
        "version": settings.app_version,
        "active_modules": ["m1_ahsp"],
        "planned_modules": ["m2_upcoming", "m3_upcoming", "m4_upcoming"],
        "docs_url": "/docs",
    }
