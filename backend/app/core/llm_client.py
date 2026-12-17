"""LLM & Embedding provider abstraction.

Uses Google Gemini (`google-genai`) when GEMINI_API_KEY is configured, and
falls back cleanly to deterministic offline NLP (rule-based multi-item parser
and local TF-IDF semantic vectors) when no API key is present.
"""

from __future__ import annotations

import json
import re
from typing import Any

import numpy as np

from app.core.config import settings


class LLMClient:
    def __init__(self, api_key: str | None = None) -> None:
        self.api_key = (api_key if api_key is not None else settings.gemini_api_key).strip()
        self.chat_model = settings.gemini_chat_model
        self.embed_model = settings.gemini_embed_model
        self.decision_model = settings.gemini_decision_model
        self._client = None
        if self.api_key:
            try:
                from google import genai  # type: ignore

                self._client = genai.Client(api_key=self.api_key)
            except Exception:
                self._client = None

    @property
    def is_live_gemini(self) -> bool:
        return self._client is not None

    def embed_texts(self, texts: list[str]) -> np.ndarray | None:
        """Returns L2-normalized dense embeddings via Gemini, or None in offline mode."""
        if not self._client or not texts:
            return None
        try:
            response = self._client.models.embed_content(
                model=self.embed_model,
                contents=texts,
            )
            vectors = np.array([e.values for e in response.embeddings], dtype=np.float32)
            norms = np.linalg.norm(vectors, axis=1, keepdims=True)
            norms[norms == 0] = 1.0
            return vectors / norms
        except Exception:
            return None

    def parse_work_requests(self, prompt: str) -> tuple[list[dict[str, Any]], str]:
        """Extracts structured work items [{work_query, volume, unit}] from natural language.

        STRICT ARCHITECTURAL RULE: The LLM is explicitly forbidden from calculating
        prices, coefficients, or totals. It only extracts user intent & quantities.
        """
        if self._client:
            try:
                system_instruction = (
                    "Anda adalah parser permintaan estimasi konstruksi (AHSP PUPR). "
                    "Ekstrak daftar item pekerjaan beserta volume dan satuannya dari kalimat user. "
                    "ATURAN MUTLAK: JANGAN pernah menghitung harga, menebak koefisien, atau mengeluarkan total biaya. "
                    "Kembalikan HANYA JSON array valid dengan format: "
                    '[{"work_query": "<nama/deskripsi pekerjaan>", "volume": <angka desimal>, "unit": "<m3|m2|m\'|kg|buah|titik|unit|set|null>"}]. '
                    "Jika user tidak menyebut volume, isi volume dengan 1.0."
                )
                resp = self._client.models.generate_content(
                    model=self.chat_model,
                    contents=f"{system_instruction}\n\nInput user:\n{prompt}",
                    config={"response_mime_type": "application/json", "temperature": 0.0},
                )
                parsed = json.loads(resp.text)
                if isinstance(parsed, list) and parsed:
                    normalized = []
                    for row in parsed:
                        q = str(row.get("work_query", "")).strip()
                        if not q:
                            continue
                        vol = float(row.get("volume", 1.0) or 1.0)
                        unit = row.get("unit")
                        normalized.append(
                            {"work_query": q, "volume": max(vol, 0.001), "unit": unit}
                        )
                    if normalized:
                        return normalized, f"gemini_structured_output ({self.chat_model})"
            except Exception:
                pass

        return self._offline_parse_work_requests(prompt), "offline_rule_parser"

    def verify_retrieval_match(
        self, work_query: str, candidates: list[dict[str, Any]]
    ) -> dict[str, Any] | None:
        """Tier-2 Semantic Verifier for grey-zone RAG matches (Zero LLM Math).

        Tries `self.decision_model` first; if the model endpoint fails (e.g. 404
        NOT_FOUND), falls back cleanly to `self.chat_model`. Returns None offline.
        """
        if not self._client or not candidates:
            return None

        cand_lines = "\n".join(
            f"- {c['code']} | {c['category']} | {c['name']} (satuan: {c['unit']})"
            for c in candidates
        )
        valid_codes = {str(c["code"]).upper(): str(c["code"]) for c in candidates}

        prompt = (
            "Anda adalah Semantic Retrieval Judge untuk standar pekerjaan konstruksi AHSP PUPR.\n"
            "Tugas Anda HANYA menentukan apakah permintaan pekerjaan user cocok secara teknis dengan salah satu kandidat AHSP di bawah ini.\n"
            "ATURAN MUTLAK:\n"
            "- JANGAN pernah menghitung harga atau angka.\n"
            "- Jika pekerjaan user berada di luar domain kandidat (mis. aspal hotmix vs beton cor, lift, panel surya, AC, elektronik), wajib jawab match_valid=false.\n"
            "- Jika masih merujuk pekerjaan yang sama secara teknis (mis. istilah proyek 'dak rumah' -> atap/pelat beton jika relevan), pilih kode yang paling tepat.\n"
            'Kembalikan HANYA JSON valid: {"match_valid": true/false, "selected_code": "<kode atau null>", "reason": "<alasan singkat bahasa Indonesia>"}\n\n'
            f"Permintaan user: {work_query}\n\n"
            f"Kandidat AHSP:\n{cand_lines}"
        )

        models_to_try = [self.decision_model]
        if self.chat_model and self.chat_model != self.decision_model:
            models_to_try.append(self.chat_model)

        for idx, model_name in enumerate(models_to_try):
            try:
                resp = self._client.models.generate_content(
                    model=model_name,
                    contents=prompt,
                    config={"response_mime_type": "application/json", "temperature": 0.0},
                )
                parsed = json.loads(resp.text)
                if not isinstance(parsed, dict):
                    continue

                match_valid = bool(parsed.get("match_valid", False))
                raw_code = parsed.get("selected_code")
                selected_code: str | None = None
                if match_valid:
                    if isinstance(raw_code, str) and raw_code.strip().upper() in valid_codes:
                        selected_code = valid_codes[raw_code.strip().upper()]
                    else:
                        selected_code = candidates[0]["code"]

                reason = str(parsed.get("reason", "")).strip() or (
                    "Terverifikasi cocok oleh semantic verifier."
                    if match_valid
                    else "Ditolak oleh semantic verifier karena di luar cakupan kandidat AHSP."
                )
                model_label = (
                    model_name
                    if idx == 0
                    else f"{model_name} (fallback from {self.decision_model})"
                )
                return {
                    "match_valid": match_valid,
                    "selected_code": selected_code,
                    "reason": reason,
                    "model_used": model_label,
                }
            except Exception:
                continue

        return None

    @staticmethod
    def _offline_parse_work_requests(prompt: str) -> list[dict[str, Any]]:
        """Deterministic rule-based parser for Bahasa Indonesia construction prompts."""
        cleaned = prompt.strip()
        # Remove polite lead-in phrases
        cleaned = re.sub(
            r"^(tolong\s+)?(hitungkan|hitung|estimasi|estimasikan|buatkan\s+rab|cari|berapa\s+biaya)\s*",
            "",
            cleaned,
            flags=re.IGNORECASE,
        ).strip()

        # Split compound requests on 'dan', '+', ';', newlines, or comma before a new item
        raw_parts = re.split(r"\s*(?:\n|;|\+|\bdan\b|\bserta\b)\s*", cleaned, flags=re.IGNORECASE)
        items: list[dict[str, Any]] = []

        # Unit patterns: m3, m2, m', meter lari, kg, bh, buah, titik, unit, set, ls
        qty_pattern = re.compile(
            r"(?:(?:sebanyak|seluas|sepanjang|volume|vol\.?|luas|berat|jumlah)\s*)?"
            r"(\d+(?:[.,]\d+)?)\s*"
            r"(m3|m³|kubik|m2|m²|meter\s+persegi|m'|m1|ml|meter\s+lari|kg|kilogram|bh|buah|titik|unit|set|ls)\b",
            flags=re.IGNORECASE,
        )

        unit_norm_map = {
            "m3": "m3",
            "m³": "m3",
            "kubik": "m3",
            "m2": "m2",
            "m²": "m2",
            "meter persegi": "m2",
            "m'": "m'",
            "m1": "m'",
            "ml": "m'",
            "meter lari": "m'",
            "kg": "kg",
            "kilogram": "kg",
            "bh": "buah",
            "buah": "buah",
            "titik": "titik",
            "unit": "unit",
            "set": "set",
            "ls": "ls",
        }

        for part in raw_parts:
            segment = part.strip(" ,.")
            if not segment:
                continue

            match = qty_pattern.search(segment)
            volume = 1.0
            unit: str | None = None
            work_query = segment

            if match:
                num_str = match.group(1).replace(",", ".")
                try:
                    volume = max(float(num_str), 0.001)
                except ValueError:
                    volume = 1.0
                raw_unit = re.sub(r"\s+", " ", match.group(2).lower().strip())
                unit = unit_norm_map.get(raw_unit, raw_unit)
                # Strip quantity phrase from query for cleaner retrieval
                work_query = (segment[: match.start()] + " " + segment[match.end() :]).strip(" ,.-")

            # Clean residual filler words at edges
            work_query = re.sub(
                r"\b(sebanyak|seluas|sepanjang|volume|vol|luas|berat|dengan\s+volume)\b",
                "",
                work_query,
                flags=re.IGNORECASE,
            )
            work_query = re.sub(r"\s+", " ", work_query).strip(" ,.-")
            if not work_query:
                work_query = segment

            items.append({"work_query": work_query, "volume": volume, "unit": unit})

        if not items and prompt.strip():
            items.append({"work_query": prompt.strip(), "volume": 1.0, "unit": None})

        return items
