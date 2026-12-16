# AHSP.ai — Modul 1: Hybrid RAG AHSP PUPR + Deterministic Estimator

> **Core Engineering Thesis:** *Never let an LLM guess construction numbers.*
> AI/RAG is strictly scoped to natural-language intent parsing and **Permen PUPR AHSP** coefficient retrieval, while **100% of monetary arithmetic** is computed deterministically via Python `decimal.Decimal` — fully unit-tested and exportable as a **formula-live Excel (`.xlsx`) RAB**.

## Architecture

```mermaid
flowchart LR
    UI["React + TS Split-Screen UI"] --> API["FastAPI /api/v1/m1"]
    API --> Parser["Intent Parser (Gemini Structured Output / Offline Fallback)"]
    Parser --> RAG["Hybrid RAG: BM25 + Vector + RRF (k=60)"]
    KB[("SQLite + 48 Curated AHSP PUPR + HSD")] --> RAG
    RAG -->|"Cited Coefficients + Scores"| Calc["Python Decimal Engine (ROUND_HALF_UP)"]
    Calc --> Trace["Audit Trail + JSON Trace"]
    Calc --> Excel["openpyxl 3-Sheet Live-Formula .xlsx"]
```

## Key Engineering Highlights (Modul 1)

- **Hybrid RAG with Transparent Scoring:** Combines construction-aware **BM25** (preserving codes like `A.4.1.1.8`, mixes `1:4`, concrete grades `K-250`) + **Semantic Vector Cosine** (Gemini `gemini-embedding-001` with local `.npz` cache, or zero-key TF-IDF n-gram fallback) fused via **Reciprocal Rank Fusion (RRF)**.
- **Automated RAG Evaluation Benchmark (`pytest`):** Evaluated on 16 realistic Indonesian QS queries (`Recall@1 = 1.000`, `Recall@3 = 1.000`, `MRR = 1.000`).
- **Zero-LLM-Math Deterministic Engine:** Uses `decimal.Decimal(ROUND_HALF_UP)` with inline Regional HSD overrides, configurable Overhead/Profit & PPN, and bit-for-bit repeatability tests.
- **Formula-Live Excel Export (`.xlsx`):** Generates 3 interlinked sheets (`Rekapitulasi_RAB` → `Analisa_AHS` → `Daftar_HSD`) where editing a single material price in Excel automatically recalculates the entire RAB.
- **Modular Foundation:** Isolated `/api/v1/m1` and `/api/v1/m2` backend routers and React workspace shell ready to host **Modul 3 and 4**.

## Key Engineering Highlights (Modul 2 — Rekap Material, Tenaga & RAP/PO)

- **Resource Aggregation & Traceability:** Aggregates every material (`bahan`), labor (`tenaga`), and equipment (`peralatan`) component across all Modul 1 RAB items using exact `decimal.Decimal` arithmetic (`/api/v1/m2/analyze`), with expandable per-work-item contribution sources.
- **Market Unit Conversion & Waste Factor:** Applies configurable material waste (`default_material_waste_pct` + per-resource overrides) and rounds up (`ROUND_CEILING`) to real Indonesian construction procurement units (e.g., `sak` 40/50 kg for cement, `lonjor` 12 m for Ø8/Ø10/Ø12 rebar, `dus` 1.44 m² for 60×60 granite, `m³ hebel`, and 8-hour equipment rental days).
- **RAB vs RAP Margin & Workforce Sizing:** Compares contract RAB (excl. PPN) against net & whole-pack RAP expenditure, supports global negotiation discount and per-item supplier price overrides, and sizes daily worker headcounts for a target duration.
- **Live-Formula RAP/PO Excel Export (`.xlsx`):** Generates 3 interlinked sheets (`Ringkasan_RAP_vs_RAB` → `Daftar_Belanja_Material` → `Rekap_Tenaga_Alat`) with `ROUNDUP`, `ROUND`, `SUM`, and editable yellow inputs (`/api/v1/m2/export-xlsx`).

## Quick Start (Windows PowerShell)

### 1. Backend (FastAPI — Python 3.11)
```powershell
cd backend
# Optional: copy .env.example to .env and add GEMINI_API_KEY (works offline without key too)
.\.venv\Scripts\uvicorn app.main:app --reload --port 8000
```

### 2. Frontend (React + Vite + Tailwind)
```powershell
cd frontend
npm run dev
```
Open `http://localhost:5173`.

### 3. Run Automated Tests & RAG Benchmark
```powershell
cd backend
.\.venv\Scripts\pytest -v -s
```

## Deploy to Vercel (Multi-Service — 1 URL)

This repo is configured using **Vercel Services** ([vercel.json](vercel.json)) with 2 services (`backend` FastAPI + `frontend` Vite) under a single Vercel URL:

1. Push `f:\Content\apps\ahsp-ai-estimator` to a GitHub repository.
2. In **Vercel** → **Add New Project** → import the repository (leave Root Directory as `.`).
3. Add **Environment Variables** in Vercel Project Settings:
   - `GEMINI_API_KEY` *(optional — works in Zero-Key Offline mode if omitted)*
   - `GEMINI_CHAT_MODEL` = `gemini-3.5-flash-lite`
   - `GEMINI_EMBED_MODEL` = `gemini-embedding-001`
   - `GEMINI_DECISION_MODEL` = `gemini-decision-1`
4. Click **Deploy**. `/api/(.*)` routes to the `backend` FastAPI service and `/(.*)` routes to the `frontend` Vite service.
