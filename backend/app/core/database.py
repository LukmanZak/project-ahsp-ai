"""SQLite-backed AHSP, HSD, Regional IKK, and Saved Projects Repository.

Stores structured tables that Modul 1, 2, 3, and 4 share seamlessly.
"""

from __future__ import annotations

import json
import sqlite3
import uuid
from datetime import datetime, timezone
from decimal import Decimal
from pathlib import Path
from typing import Any

from app.core.config import settings

# Indeks Kemahalan Konstruksi (IKK) referensi BPS / PUPR relatif terhadap DKI Jakarta = 1.00
REGIONAL_PRESETS: list[dict[str, Any]] = [
    {"region_id": "dki_jakarta", "name": "DKI Jakarta (Baseline)", "ikk_multiplier": "1.00", "notes": "Referensi baseline 1.00x"},
    {"region_id": "banten", "name": "Banten / Tangerang", "ikk_multiplier": "0.97", "notes": "IKK ~0.97x relatif Jakarta"},
    {"region_id": "jawa_barat", "name": "Jawa Barat / Bandung", "ikk_multiplier": "0.93", "notes": "IKK ~0.93x relatif Jakarta"},
    {"region_id": "jawa_tengah", "name": "Jawa Tengah / Semarang", "ikk_multiplier": "0.86", "notes": "IKK ~0.86x relatif Jakarta"},
    {"region_id": "di_yogyakarta", "name": "DI Yogyakarta", "ikk_multiplier": "0.87", "notes": "IKK ~0.87x relatif Jakarta"},
    {"region_id": "jawa_timur", "name": "Jawa Timur / Surabaya", "ikk_multiplier": "0.94", "notes": "IKK ~0.94x relatif Jakarta"},
    {"region_id": "bali", "name": "Bali / Denpasar", "ikk_multiplier": "1.03", "notes": "IKK ~1.03x relatif Jakarta"},
    {"region_id": "ntb_lombok", "name": "NTB / Mataram & Lombok", "ikk_multiplier": "0.99", "notes": "IKK ~0.99x relatif Jakarta"},
    {"region_id": "sumatera_utara", "name": "Sumatera Utara / Medan", "ikk_multiplier": "0.96", "notes": "IKK ~0.96x relatif Jakarta"},
    {"region_id": "sumatera_barat", "name": "Sumatera Barat / Padang", "ikk_multiplier": "0.95", "notes": "IKK ~0.95x relatif Jakarta"},
    {"region_id": "sumatera_selatan", "name": "Sumatera Selatan / Palembang", "ikk_multiplier": "0.96", "notes": "IKK ~0.96x relatif Jakarta"},
    {"region_id": "riau_batam", "name": "Kep. Riau / Batam", "ikk_multiplier": "1.06", "notes": "IKK ~1.06x relatif Jakarta"},
    {"region_id": "kalimantan_selatan", "name": "Kalimantan Selatan / Banjarmasin", "ikk_multiplier": "1.04", "notes": "IKK ~1.04x relatif Jakarta"},
    {"region_id": "kalimantan_ikn", "name": "Kalimantan Timur / IKN", "ikk_multiplier": "1.18", "notes": "IKK ~1.18x relatif Jakarta"},
    {"region_id": "sulawesi_selatan", "name": "Sulawesi Selatan / Makassar", "ikk_multiplier": "0.98", "notes": "IKK ~0.98x relatif Jakarta"},
    {"region_id": "papua", "name": "Papua / Jayapura", "ikk_multiplier": "1.42", "notes": "IKK ~1.42x relatif Jakarta"},
]


class AHSPRepository:
    def __init__(
        self,
        db_path: Path | None = None,
        ahsp_json_path: Path | None = None,
        hsd_json_path: Path | None = None,
    ) -> None:
        self.db_path = db_path or settings.sqlite_db_path
        self.ahsp_json_path = ahsp_json_path or settings.ahsp_json_path
        self.hsd_json_path = hsd_json_path or settings.hsd_json_path
        self._init_and_seed()

    def _connect(self) -> sqlite3.Connection:
        self.db_path.parent.mkdir(parents=True, exist_ok=True)
        conn = sqlite3.connect(str(self.db_path))
        conn.row_factory = sqlite3.Row
        return conn

    def _init_and_seed(self) -> None:
        with self._connect() as conn:
            conn.executescript(
                """
                CREATE TABLE IF NOT EXISTS metadata (
                    key TEXT PRIMARY KEY,
                    value TEXT NOT NULL
                );

                CREATE TABLE IF NOT EXISTS hsd_resources (
                    resource_id TEXT PRIMARY KEY,
                    resource_type TEXT NOT NULL,
                    name TEXT NOT NULL,
                    unit TEXT NOT NULL,
                    unit_price TEXT NOT NULL
                );

                CREATE TABLE IF NOT EXISTS ahsp_items (
                    code TEXT PRIMARY KEY,
                    category TEXT NOT NULL,
                    name TEXT NOT NULL,
                    unit TEXT NOT NULL,
                    regulation_ref TEXT NOT NULL,
                    aliases_json TEXT NOT NULL,
                    components_json TEXT NOT NULL
                );

                CREATE TABLE IF NOT EXISTS saved_projects (
                    project_id TEXT PRIMARY KEY,
                    project_name TEXT NOT NULL,
                    region_id TEXT NOT NULL,
                    overhead_pct TEXT NOT NULL,
                    ppn_pct TEXT NOT NULL,
                    prompt TEXT NOT NULL DEFAULT '',
                    items_json TEXT NOT NULL,
                    price_overrides_json TEXT NOT NULL,
                    grand_total TEXT NOT NULL,
                    created_at TEXT NOT NULL,
                    updated_at TEXT NOT NULL
                );
                """
            )

            ahsp_data = json.loads(self.ahsp_json_path.read_text(encoding="utf-8"))
            hsd_data = json.loads(self.hsd_json_path.read_text(encoding="utf-8"))

            conn.execute(
                "INSERT OR REPLACE INTO metadata (key, value) VALUES (?, ?)",
                ("ahsp_source", ahsp_data.get("metadata", {}).get("source", "AHSP PUPR")),
            )
            conn.execute(
                "INSERT OR REPLACE INTO metadata (key, value) VALUES (?, ?)",
                ("hsd_region", hsd_data.get("region", "DKI Jakarta")),
            )

            conn.execute("DELETE FROM hsd_resources")
            conn.executemany(
                """
                INSERT INTO hsd_resources (resource_id, resource_type, name, unit, unit_price)
                VALUES (?, ?, ?, ?, ?)
                """,
                [
                    (
                        r["resource_id"],
                        r["type"],
                        r["name"],
                        r["unit"],
                        str(r["unit_price"]),
                    )
                    for r in hsd_data["resources"]
                ],
            )

            conn.execute("DELETE FROM ahsp_items")
            conn.executemany(
                """
                INSERT INTO ahsp_items
                    (code, category, name, unit, regulation_ref, aliases_json, components_json)
                VALUES (?, ?, ?, ?, ?, ?, ?)
                """,
                [
                    (
                        item["code"],
                        item["category"],
                        item["name"],
                        item["unit"],
                        item["regulation_ref"],
                        json.dumps(item.get("aliases", []), ensure_ascii=False),
                        json.dumps(item["components"], ensure_ascii=False),
                    )
                    for item in ahsp_data["items"]
                ],
            )
            conn.commit()

    def get_metadata(self) -> dict[str, str]:
        with self._connect() as conn:
            rows = conn.execute("SELECT key, value FROM metadata").fetchall()
            return {r["key"]: r["value"] for r in rows}

    def list_regions(self) -> list[dict[str, Any]]:
        return [
            {
                "region_id": r["region_id"],
                "name": r["name"],
                "ikk_multiplier": Decimal(r["ikk_multiplier"]),
                "notes": r["notes"],
            }
            for r in REGIONAL_PRESETS
        ]

    def get_region(self, region_id: str | None) -> dict[str, Any]:
        target = (region_id or "dki_jakarta").strip().lower()
        for r in self.list_regions():
            if r["region_id"] == target:
                return r
        return self.list_regions()[0]

    def list_hsd(self) -> list[dict[str, Any]]:
        with self._connect() as conn:
            rows = conn.execute(
                "SELECT resource_id, resource_type, name, unit, unit_price FROM hsd_resources ORDER BY resource_id"
            ).fetchall()
            return [
                {
                    "resource_id": r["resource_id"],
                    "type": r["resource_type"],
                    "name": r["name"],
                    "unit": r["unit"],
                    "unit_price": Decimal(r["unit_price"]),
                }
                for r in rows
            ]

    def get_hsd_map(self) -> dict[str, dict[str, Any]]:
        return {r["resource_id"]: r for r in self.list_hsd()}

    def list_ahsp_items(self) -> list[dict[str, Any]]:
        with self._connect() as conn:
            rows = conn.execute(
                "SELECT code, category, name, unit, regulation_ref, aliases_json, components_json FROM ahsp_items ORDER BY category, code"
            ).fetchall()
            return [self._row_to_ahsp(r) for r in rows]

    def get_ahsp_by_code(self, code: str) -> dict[str, Any] | None:
        with self._connect() as conn:
            row = conn.execute(
                "SELECT code, category, name, unit, regulation_ref, aliases_json, components_json FROM ahsp_items WHERE UPPER(code) = UPPER(?)",
                (code.strip(),),
            ).fetchone()
            return self._row_to_ahsp(row) if row else None

    # ---- Saved RAB Projects (Shared Persistence for Modul 1 -> 2, 3, 4) ----

    def save_project(
        self,
        project_name: str,
        region_id: str,
        overhead_pct: Decimal,
        ppn_pct: Decimal,
        prompt: str,
        items: list[dict[str, Any]],
        price_overrides: dict[str, Decimal],
        grand_total: Decimal,
        project_id: str | None = None,
    ) -> dict[str, Any]:
        now = datetime.now(timezone.utc).isoformat()
        pid = project_id or str(uuid.uuid4())[:8]
        overrides_str = {k: str(v) for k, v in price_overrides.items()}
        items_str = [
            {
                "ahsp_code": str(it["ahsp_code"]),
                "volume": str(it["volume"]),
                "query_text": str(it.get("query_text", "")),
            }
            for it in items
        ]

        with self._connect() as conn:
            existing = conn.execute(
                "SELECT created_at FROM saved_projects WHERE project_id = ?", (pid,)
            ).fetchone()
            created_at = existing["created_at"] if existing else now

            conn.execute(
                """
                INSERT OR REPLACE INTO saved_projects
                    (project_id, project_name, region_id, overhead_pct, ppn_pct, prompt,
                     items_json, price_overrides_json, grand_total, created_at, updated_at)
                VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
                """,
                (
                    pid,
                    project_name,
                    region_id,
                    str(overhead_pct),
                    str(ppn_pct),
                    prompt,
                    json.dumps(items_str, ensure_ascii=False),
                    json.dumps(overrides_str, ensure_ascii=False),
                    str(grand_total),
                    created_at,
                    now,
                ),
            )
            conn.commit()
        return self.get_project(pid)  # type: ignore[return-value]

    def list_projects(self) -> list[dict[str, Any]]:
        with self._connect() as conn:
            rows = conn.execute(
                "SELECT * FROM saved_projects ORDER BY updated_at DESC LIMIT 30"
            ).fetchall()
            return [self._row_to_project(r) for r in rows]

    def get_project(self, project_id: str) -> dict[str, Any] | None:
        with self._connect() as conn:
            row = conn.execute(
                "SELECT * FROM saved_projects WHERE project_id = ?", (project_id,)
            ).fetchone()
            return self._row_to_project(row) if row else None

    def delete_project(self, project_id: str) -> bool:
        with self._connect() as conn:
            cur = conn.execute(
                "DELETE FROM saved_projects WHERE project_id = ?", (project_id,)
            )
            conn.commit()
            return cur.rowcount > 0

    @staticmethod
    def _row_to_ahsp(row: sqlite3.Row) -> dict[str, Any]:
        return {
            "code": row["code"],
            "category": row["category"],
            "name": row["name"],
            "unit": row["unit"],
            "regulation_ref": row["regulation_ref"],
            "aliases": json.loads(row["aliases_json"]),
            "components": json.loads(row["components_json"]),
        }

    @staticmethod
    def _row_to_project(row: sqlite3.Row) -> dict[str, Any]:
        raw_items = json.loads(row["items_json"])
        raw_overrides = json.loads(row["price_overrides_json"])
        return {
            "project_id": row["project_id"],
            "project_name": row["project_name"],
            "region_id": row["region_id"],
            "overhead_pct": Decimal(row["overhead_pct"]),
            "ppn_pct": Decimal(row["ppn_pct"]),
            "prompt": row["prompt"],
            "items": [
                {
                    "ahsp_code": it["ahsp_code"],
                    "volume": Decimal(it["volume"]),
                    "query_text": it.get("query_text", ""),
                }
                for it in raw_items
            ],
            "price_overrides": {k: Decimal(v) for k, v in raw_overrides.items()},
            "grand_total": Decimal(row["grand_total"]),
            "created_at": row["created_at"],
            "updated_at": row["updated_at"],
        }
