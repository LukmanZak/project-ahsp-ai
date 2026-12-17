"""Hybrid RAG Engine for AHSP PUPR Retrieval.

Combines:
1. BM25 Lexical Search (construction-aware tokenization for codes like A.4.1.1.8, K-250, 1:4)
2. Semantic Vector Search (Gemini dense embeddings with local .npz cache, or local
   character+word n-gram TF-IDF cosine vectors in Zero-Key Offline Mode)
3. Reciprocal Rank Fusion (RRF, k=60) + Exact AHSP Code Boost

Returns full RetrievalEvidence so both users and reviewers can inspect exact scores.
"""

from __future__ import annotations

import hashlib
import math
import os
import re
from collections import Counter
from pathlib import Path
from typing import Any

import numpy as np
from rank_bm25 import BM25Okapi

from app.core.config import settings
from app.core.database import AHSPRepository
from app.core.llm_client import LLMClient
from app.modules.m1_ahsp.schemas import (
    AHSPItem,
    AHSPSearchHit,
    MatchDecision,
    RetrievalEvidence,
)

RRF_K = 60

# Construction-domain stopwords (lightweight Indonesian filler words)
STOPWORDS = {
    "dan",
    "yang",
    "dengan",
    "untuk",
    "dari",
    "pada",
    "atau",
    "di",
    "ke",
    "pekerjaan",
    "pembuatan",
    "pemasangan",
    "pasang",
    "instalasi",
    "buat",
    "1",
}


def tokenize_construction(text: str) -> list[str]:
    """Domain-aware tokenizer preserving AHSP codes (A.4.1.1.8), mixes (1:4), and grades (K-250)."""
    lowered = text.lower()
    # Normalize Indonesian decimal commas (e.g. "3x2,5" -> "3x2.5") so fractions don't split into stray digits
    lowered = re.sub(r"(\d),(\d)", r"\1.\2", lowered)
    # Normalize mortar mix ratios like "1sp : 4pp" -> "1:4"
    lowered = re.sub(r"\b(\d+)\s*sp\s*:\s*(\d+)\s*pp\b", r"\1:\2 \1sp:\2pp", lowered)
    # Normalize "1 : 4" -> "1:4"
    lowered = re.sub(r"\b(\d+)\s*:\s*(\d+)\b", r"\1:\2", lowered)
    # Normalize "k 250" -> "k-250"
    lowered = re.sub(r"\bk\s*[- ]\s*(\d{3})\b", r"k-\1 k\1", lowered)
    # Normalize "k250" -> also include "k-250"
    lowered = re.sub(r"\bk(\d{3})\b", r"k\1 k-\1", lowered)
    # Normalize "10 cm" / "15 mm" -> also compact form
    lowered = re.sub(r"\b(\d+)\s*(cm|mm|m)\b", r"\1\2 \1 \2", lowered)

    # Extract AHSP codes, ratios, dimensions (60x60 / 3x2.5), fractions (1/2), and words
    raw_tokens = re.findall(
        r"[a-z]\.\d+(?:\.\d+)+|\d+:\d+|\d+x\d+(?:\.\d+)?|\d+/\d+|k-\d+|[a-z0-9']+",
        lowered,
    )
    tokens: list[str] = []
    for tok in raw_tokens:
        clean = tok.strip("'")
        if not clean or clean in STOPWORDS:
            continue
        tokens.append(clean)
    return tokens or raw_tokens


def _extract_char_ngrams(text: str, n_min: int = 3, n_max: int = 4) -> list[str]:
    norm = re.sub(r"[^a-z0-9:.-]+", " ", text.lower()).strip()
    grams: list[str] = []
    for word in norm.split():
        if len(word) < n_min:
            grams.append(word)
            continue
        padded = f"^{word}$"
        for n in range(n_min, n_max + 1):
            for i in range(len(padded) - n + 1):
                grams.append(padded[i : i + n])
    return grams


class LocalTfidfVectorizer:
    """Zero-dependency L2-normalized hybrid word + char n-gram TF-IDF vectorizer."""

    def __init__(self, documents: list[str]) -> None:
        self.vocab: dict[str, int] = {}
        self.idf: np.ndarray = np.array([], dtype=np.float32)
        self.doc_matrix: np.ndarray = np.zeros((0, 0), dtype=np.float32)
        self._fit(documents)

    @staticmethod
    def _features(text: str) -> list[str]:
        words = tokenize_construction(text)
        # Weight domain tokens higher than char n-grams
        return words + words + _extract_char_ngrams(text, 3, 4)

    def _fit(self, documents: list[str]) -> None:
        doc_feats = [self._features(d) for d in documents]
        df: Counter[str] = Counter()
        for feats in doc_feats:
            for f in set(feats):
                df[f] += 1

        self.vocab = {term: idx for idx, term in enumerate(sorted(df.keys()))}
        n_docs = len(documents)
        self.idf = np.array(
            [math.log((1 + n_docs) / (1 + df[t])) + 1.0 for t in sorted(df.keys())],
            dtype=np.float32,
        )
        self.doc_matrix = np.vstack([self.transform(d) for d in documents])

    def transform(self, text: str) -> np.ndarray:
        vec = np.zeros(len(self.vocab), dtype=np.float32)
        feats = self._features(text)
        if not feats:
            return vec
        counts = Counter(feats)
        for term, cnt in counts.items():
            idx = self.vocab.get(term)
            if idx is not None:
                vec[idx] = (1.0 + math.log(cnt)) * self.idf[idx]
        norm = float(np.linalg.norm(vec))
        if norm > 0:
            vec /= norm
        return vec


class HybridRAGEngine:
    def __init__(
        self,
        repository: AHSPRepository,
        llm_client: LLMClient | None = None,
        cache_path: Path | None = None,
    ) -> None:
        self.repository = repository
        self.llm_client = llm_client or LLMClient()
        self.cache_path = cache_path or settings.embeddings_cache_path

        self._raw_items: list[dict[str, Any]] = self.repository.list_ahsp_items()
        self.items: list[AHSPItem] = [AHSPItem.model_validate(x) for x in self._raw_items]
        self._documents: list[str] = [self._build_document_text(item) for item in self.items]

        # Branch 1: BM25 Lexical Index
        self._tokenized_docs: list[list[str]] = [
            tokenize_construction(doc) for doc in self._documents
        ]
        self._bm25 = BM25Okapi(self._tokenized_docs)

        # Branch 2: Semantic Vector Index (Gemini Dense Embeddings w/ cache OR Local TF-IDF)
        self._local_vectorizer = LocalTfidfVectorizer(self._documents)
        self._dense_matrix: np.ndarray | None = None
        self.retrieval_mode: str = "hybrid_local_bm25_tfidf"
        self._init_dense_index()

    @staticmethod
    def _build_document_text(item: AHSPItem) -> str:
        aliases_text = " | ".join(item.aliases)
        comp_names = ", ".join(c.name for c in item.components)
        return (
            f"{item.code} {item.category} {item.name} "
            f"satuan {item.unit} {aliases_text} "
            f"komponen: {comp_names}"
        )

    def _corpus_fingerprint(self) -> str:
        joined = "\n".join(self._documents).encode("utf-8")
        return hashlib.sha256(joined).hexdigest()[:16]

    def _init_dense_index(self) -> None:
        if not self.llm_client.is_live_gemini:
            return

        fp = self._corpus_fingerprint()
        tmp_cache = Path("/tmp/.embeddings_cache.npz")
        for candidate_cache in (self.cache_path, tmp_cache):
            if candidate_cache.exists():
                try:
                    cached = np.load(str(candidate_cache), allow_pickle=False)
                    if str(cached["fingerprint"].item()) == fp and len(cached["vectors"]) == len(
                        self._documents
                    ):
                        self._dense_matrix = cached["vectors"].astype(np.float32)
                        self.retrieval_mode = f"hybrid_gemini_bm25 ({self.llm_client.embed_model})"
                        return
                except Exception:
                    pass

        vectors = self.llm_client.embed_texts(self._documents)
        if vectors is not None and len(vectors) == len(self._documents):
            self._dense_matrix = vectors
            self.retrieval_mode = f"hybrid_gemini_bm25 ({self.llm_client.embed_model})"
            write_target = tmp_cache if os.environ.get("VERCEL") else self.cache_path
            try:
                write_target.parent.mkdir(parents=True, exist_ok=True)
                np.savez(
                    str(write_target),
                    fingerprint=np.array(fp),
                    vectors=vectors,
                )
            except Exception:
                pass

    def search(
        self,
        query: str,
        top_k: int = 5,
        category: str | None = None,
    ) -> list[AHSPSearchHit]:
        if not self.items:
            return []

        q_tokens = tokenize_construction(query)
        q_lower = query.lower().strip()

        # 1) BM25 scores
        bm25_raw = np.array(self._bm25.get_scores(q_tokens), dtype=np.float64)
        bm25_max = float(bm25_raw.max()) if bm25_raw.size and bm25_raw.max() > 0 else 1.0
        bm25_norm = bm25_raw / bm25_max

        # 2) Vector cosine similarity scores
        active_mode = self.retrieval_mode
        vector_scores: np.ndarray
        if self._dense_matrix is not None:
            q_vec = self.llm_client.embed_texts([query])
            if q_vec is not None and len(q_vec) == 1:
                vector_scores = np.clip(self._dense_matrix @ q_vec[0], 0.0, 1.0).astype(
                    np.float64
                )
            else:
                q_local = self._local_vectorizer.transform(query)
                vector_scores = np.clip(
                    self._local_vectorizer.doc_matrix @ q_local, 0.0, 1.0
                ).astype(np.float64)
                active_mode = "hybrid_local_bm25_tfidf"
        else:
            q_local = self._local_vectorizer.transform(query)
            vector_scores = np.clip(
                self._local_vectorizer.doc_matrix @ q_local, 0.0, 1.0
            ).astype(np.float64)

        # Compute 1-based rankings for RRF
        bm25_order = np.argsort(-bm25_raw)
        vec_order = np.argsort(-vector_scores)
        bm25_ranks = {int(idx): rank + 1 for rank, idx in enumerate(bm25_order)}
        vec_ranks = {int(idx): rank + 1 for rank, idx in enumerate(vec_order)}

        # Combine via Reciprocal Rank Fusion + Exact AHSP code boost
        scored_candidates: list[tuple[float, int, float]] = []
        for idx, item in enumerate(self.items):
            if category and item.category.lower() != category.lower():
                continue

            b_rank = bm25_ranks[idx]
            v_rank = vec_ranks[idx]
            rrf = (1.0 / (RRF_K + b_rank)) + (1.0 / (RRF_K + v_rank))

            # Exact AHSP code boost (e.g. user searches "A.4.1.1.8")
            code_lower = item.code.lower()
            exact_boost = 0.0
            if code_lower == q_lower or code_lower in q_lower:
                exact_boost = 0.05

            final_score = rrf + exact_boost
            scored_candidates.append((final_score, idx, exact_boost))

        scored_candidates.sort(key=lambda x: (-x[0], -bm25_raw[x[1]], -vector_scores[x[1]]))
        top_candidates = scored_candidates[:top_k]

        q_token_set = set(q_tokens)
        q_token_count = max(1, len(q_token_set))
        hits: list[AHSPSearchHit] = []
        for rank_idx, (final_score, doc_idx, exact_boost) in enumerate(top_candidates, start=1):
            item = self.items[doc_idx]
            doc_token_set = set(self._tokenized_docs[doc_idx])
            matched = sorted(q_token_set.intersection(doc_token_set))
            token_cov = round(len(matched) / q_token_count, 4)

            evidence = RetrievalEvidence(
                rank=rank_idx,
                bm25_score=round(float(bm25_norm[doc_idx]), 4),
                bm25_raw_score=round(float(bm25_raw[doc_idx]), 4),
                bm25_rank=bm25_ranks[doc_idx],
                vector_score=round(float(vector_scores[doc_idx]), 4),
                vector_rank=vec_ranks[doc_idx],
                rrf_score=round(float(final_score), 6),
                exact_code_boost=round(float(exact_boost), 4),
                token_coverage=token_cov,
                matched_tokens=matched,
                retrieval_mode=active_mode,
            )
            hits.append(AHSPSearchHit(item=item, evidence=evidence))

        return hits

    def evaluate_match(
        self, work_query: str, hits: list[AHSPSearchHit]
    ) -> tuple[AHSPSearchHit | None, list[AHSPSearchHit], MatchDecision]:
        """2-Tier Cascading Confidence Gate (Decision Gate -> LLM Verifier in Grey Zone).

        Tier 1 (0 ms, 0 tokens):
          - High-confidence match -> pass straight to Deterministic Calculator.
          - Very low confidence (out-of-domain) -> reject immediately without LLM cost.
        Tier 2 (Grey Zone only):
          - Calls `llm_client.verify_retrieval_match()` (using GEMINI_DECISION_MODEL
            with resilient fallback to GEMINI_CHAT_MODEL) to judge semantic fit.
          - In offline mode (no API key), flags `needs_review` for Human-in-the-Loop.
        """
        if not hits:
            return (
                None,
                [],
                MatchDecision(
                    status="rejected",
                    tier="tier1_deterministic_reject",
                    model_used="deterministic_gate",
                    reason="Katalog AHSP kosong atau tidak ada kandidat.",
                ),
            )

        top = hits[0]
        ev = top.evidence
        is_dense = self._dense_matrix is not None

        # Tier 1A: Deterministic High-Confidence Pass
        vec_pass_min = 0.66 if is_dense else 0.42
        if ev.exact_code_boost > 0 or (
            ev.token_coverage >= 0.60
            and ev.bm25_raw_score >= 5.0
            and ev.vector_score >= vec_pass_min
        ):
            reason = (
                f"Cocok persis kode standar {top.item.code}."
                if ev.exact_code_boost > 0
                else (
                    f"Lolos Tier-1 Gate (cakupan token {int(ev.token_coverage * 100)}%, "
                    f"BM25={ev.bm25_raw_score:.1f}, Vector={ev.vector_score:.2f})."
                )
            )
            return (
                top,
                hits[1:],
                MatchDecision(
                    status="verified",
                    tier="tier1_deterministic_pass",
                    model_used="deterministic_gate",
                    reason=reason,
                ),
            )

        # Tier 1B: Deterministic Out-of-Domain Rejection
        vec_reject_max = 0.52 if is_dense else 0.23
        non_numeric_matches = [t for t in ev.matched_tokens if not t.isdigit()]
        if ev.exact_code_boost == 0 and (
            (len(non_numeric_matches) == 0 and ev.vector_score < vec_pass_min)
            or (
                ev.token_coverage <= 0.25
                and ev.vector_score < vec_reject_max
                and (ev.bm25_raw_score < 3.0 or len(non_numeric_matches) <= 1)
            )
        ):
            return (
                None,
                hits[:3],
                MatchDecision(
                    status="rejected",
                    tier="tier1_deterministic_reject",
                    model_used="deterministic_gate",
                    reason=(
                        f"Ditolak Tier-1 Gate (di luar cakupan {len(self.items)} item AHSP PUPR: "
                        f"cakupan token {int(ev.token_coverage * 100)}%, "
                        f"BM25={ev.bm25_raw_score:.1f}, Vector={ev.vector_score:.2f})."
                    ),
                ),
            )

        # Tier 2: Grey-Zone Semantic Verification via LLM (or HITL offline fallback)
        cand_payload = [
            {
                "code": h.item.code,
                "category": h.item.category,
                "name": h.item.name,
                "unit": h.item.unit,
            }
            for h in hits[:3]
        ]
        verdict = self.llm_client.verify_retrieval_match(work_query, cand_payload)

        if verdict is not None:
            if verdict["match_valid"]:
                chosen_code = verdict.get("selected_code")
                chosen_hit = next(
                    (h for h in hits if h.item.code == chosen_code), top
                )
                others = [h for h in hits if h.item.code != chosen_hit.item.code]
                return (
                    chosen_hit,
                    others,
                    MatchDecision(
                        status="verified",
                        tier="tier2_llm_verifier",
                        model_used=verdict["model_used"],
                        reason=verdict["reason"],
                    ),
                )
            return (
                None,
                hits[:3],
                MatchDecision(
                    status="rejected",
                    tier="tier2_llm_verifier",
                    model_used=verdict["model_used"],
                    reason=verdict["reason"],
                ),
            )

        # Offline Grey-Zone Fallback -> Human-in-the-Loop
        return (
            top,
            hits[1:],
            MatchDecision(
                status="needs_review",
                tier="tier2_offline_hitl",
                model_used="offline_hitl",
                reason=(
                    f"Berada di zona abu-abu (cakupan {int(ev.token_coverage * 100)}%, "
                    f"BM25={ev.bm25_raw_score:.1f}, Vector={ev.vector_score:.2f}) — "
                    "konfirmasi manual atau pilih kandidat lain."
                ),
            ),
        )
