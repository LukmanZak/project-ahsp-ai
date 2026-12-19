# AHSP.ai — Platform Estimasi RAB, RAP/PO & Kurva-S Deterministik

> **Core Engineering Thesis:** *Never let an LLM guess construction numbers.*
> AI/RAG is strictly scoped to natural-language intent parsing and **Permen PUPR AHSP** coefficient retrieval, while **100% of monetary, procurement, and schedule arithmetic** is computed deterministically via Python `decimal.Decimal` — fully unit-tested and exportable as **formula-live Excel (`.xlsx`)** and **ready-to-send PDF**.

## Architecture

```mermaid
flowchart LR
    UI["Clean Alder-Inspired React + 3D Hero UI"] --> API["FastAPI /api/v1/m1 · m2 · m3 · m4"]
    API --> Parser["Intent Parser & BoQ/HSD (.xlsx/.csv) Importer"]
    Parser --> RAG["Hybrid RAG: BM25 + Vector + RRF (k=60)"]
    KB[("SQLite + 80 Curated AHSP PUPR + 86 HSD + 16 Wilayah IKK")] --> RAG
    RAG -->|"Cited Coefficients + Scores"| Calc["Python Decimal Engine (ROUND_HALF_UP)"]
    Calc --> M1["Modul 1: RAB, Audit Kelengkapan, Komparasi, PDF & Excel"]
    Calc --> M2["Modul 2: RAP/PO Satuan Toko, Waste, PDF PO & Excel"]
    Calc --> M3["Modul 3: Gantt, Kurva-S 100%, Termin, PDF & Excel"]
    Calc --> M4["Modul 4: Opname Progres, EVM (SPI/CPI/EAC) & Berita Acara"]
```

## Key Engineering Highlights

- **Modul 1 — Hybrid RAG AHSP, BoQ/HSD Import, Audit & Value Engineering:** Combines construction-aware **BM25** + **Semantic Vector Cosine** fused via **RRF** across **80 AHSP PUPR items** (including Atap, MEP Elektrikal, Plumbing/Sanitair, Pintu/Jendela, Eksterior/Waterproofing, **Pembongkaran**, and **Besi & Baja**) and **16 regional IKK presets**. Supports `.xlsx`/`.csv` BoQ import, **Local Store HSD Import**, deterministic **RAB Completeness Auditor** (`/api/v1/m1/audit-rab`), side-by-side Scenario Comparison, PDF Client Quotation (`/api/v1/m1/export-pdf`), `.ahsp.json` project portability, and 3-sheet live-formula Excel export.
- **Automated RAG Evaluation Benchmark (`pytest`):** Evaluated on 20 realistic Indonesian QS queries (`Recall@1 = 1.000`, `Recall@3 = 1.000`, `MRR = 1.000`) plus strict Tier-1/Tier-2 out-of-domain abstention.
- **Modul 2 — Rekap Material, Tenaga & RAP/PO:** Aggregates all **86 HSD resources** across RAB items, applies waste factors and `ROUND_CEILING` market packaging (`sak`, `lonjor`, `dus`, `roll`, `pail`, `batang`), computes RAB vs RAP margins, and exports 3-sheet live-formula Excel plus A4 Purchase Order PDF (`/api/v1/m2/export-pdf`).
- **Modul 3 — Jadwal Kerja (Gantt), Kurva-S & Proyeksi Cashflow:** Maps work items into 10 sequential construction stages, guarantees exact `100.00%` `Decimal` S-curve weights, models material lead-time outflows vs contractor termin inflows, computes minimum Working Capital Needed, and exports 2-sheet live-formula Excel (`/api/v1/m3/export-xlsx`) plus A4 Landscape **Gantt + Kurva-S PDF** (`/api/v1/m3/export-pdf`).
- **Modul 4 — Opname Progres Lapangan, EVM & Berita Acara:** Tracks weekly field progress (`prev_pct`, `actual_pct`, field notes, photo evidence) with 3 one-click simulation presets (`Sesuai Jadwal`, `Terlambat & Over-Budget`, `Cepat & Hemat`), computes exact `Decimal` **Earned Value Management** (`PV`, `EV`, `AC`, `SV`, `CV`, `SPI`, `CPI`, `EAC`, `ETC`, `VAC`, `TCPI`) plus **SCM alerts**, generates official **Berita Acara Payment Certificates (DP, Retensi, PPN)**, and exports live-formula Excel (`/api/v1/m4/export-xlsx`) and A4 **Berita Acara PDF** (`/api/v1/m4/export-pdf`).
- **Interactive 3D Overview Hero & Studio:** Clean white architectural UI featuring an embedded interactive Three.js 3D house model synchronized directly with the active RAB items.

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
