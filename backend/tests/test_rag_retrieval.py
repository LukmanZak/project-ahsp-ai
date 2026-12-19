"""Automated RAG Retrieval Benchmark Suite (Recall@1, Recall@3, MRR).

Evaluates Hybrid RAG (BM25 + Semantic Vector + RRF + Exact Code Boost) on 16
realistic Indonesian civil engineering / QS queries.
"""

import pytest

from app.core.database import AHSPRepository
from app.core.llm_client import LLMClient
from app.modules.m1_ahsp.rag_engine import HybridRAGEngine


GOLDEN_EVAL_SET: list[tuple[str, str]] = [
    ("A.4.1.1.8", "A.4.1.1.8"),
    ("cor beton K-250", "A.4.1.1.8"),
    ("pengecoran beton struktur K225", "A.4.1.1.7"),
    ("beton mutu tinggi K-300", "A.4.1.1.10"),
    ("lantai kerja beton K-100", "A.4.1.1.1"),
    ("pasangan dinding bata merah 1:4", "A.4.4.1.9"),
    ("pasang hebel 10 cm pakai mortar thinbed", "A.4.4.1.25"),
    ("plesteran tembok 1:4 tebal 15mm", "A.4.4.2.4"),
    ("acian semen dinding", "A.4.4.2.27"),
    ("galian tanah biasa sedalam 1 meter", "A.2.3.1.1"),
    ("urugan pasir bawah pondasi", "A.2.3.1.11"),
    ("pondasi batu kali 1:4", "A.3.2.1.2"),
    ("pasang lantai granit 60x60", "A.4.4.3.36"),
    ("cat dinding eksterior weathershield", "A.4.7.1.11"),
    ("plafon gypsum 9mm rangka hollow", "A.4.5.1.7"),
    ("rangka atap baja ringan canal C75", "A.4.2.1.21"),
    ("instalasi titik lampu kabel NYM", "A.5.1.1.1"),
    ("pasang kloset duduk monoblok keramik", "A.5.1.1.19"),
    ("kusen pintu jendela aluminium 4 inch", "A.4.2.1.11"),
    ("waterproofing dak beton coating elastomer", "A.4.7.1.20"),
]


@pytest.fixture(scope="module")
def offline_rag() -> HybridRAGEngine:
    repo = AHSPRepository()
    # Force deterministic offline mode for reproducible CI benchmark
    llm = LLMClient(api_key="")
    return HybridRAGEngine(repository=repo, llm_client=llm)


def test_rag_golden_benchmark_metrics(offline_rag: HybridRAGEngine) -> None:
    hits_at_1 = 0
    hits_at_3 = 0
    reciprocal_ranks: list[float] = []

    for query, expected_code in GOLDEN_EVAL_SET:
        hits = offline_rag.search(query=query, top_k=5)
        codes = [h.item.code for h in hits]
        if codes and codes[0] == expected_code:
            hits_at_1 += 1
        if expected_code in codes[:3]:
            hits_at_3 += 1
            rank = codes.index(expected_code) + 1
            reciprocal_ranks.append(1.0 / rank)
        else:
            reciprocal_ranks.append(0.0)

    n = len(GOLDEN_EVAL_SET)
    recall_at_1 = hits_at_1 / n
    recall_at_3 = hits_at_3 / n
    mrr = sum(reciprocal_ranks) / n

    print(
        f"\n[RAG EVAL] Queries={n} | Recall@1={recall_at_1:.3f} | Recall@3={recall_at_3:.3f} | MRR={mrr:.3f}"
    )

    assert recall_at_3 >= 0.90, f"Recall@3 too low: {recall_at_3:.3f}"
    assert recall_at_1 >= 0.85, f"Recall@1 too low: {recall_at_1:.3f}"
    assert mrr >= 0.90, f"MRR too low: {mrr:.3f}"


def test_offline_nl_parser_splits_multi_item_prompt() -> None:
    llm = LLMClient(api_key="")
    parsed, mode = llm.parse_work_requests(
        "Tolong hitung cor beton K-250 sebanyak 12,5 m3 dan pasangan bata merah 1:4 seluas 45 m2"
    )
    assert mode == "offline_rule_parser"
    assert len(parsed) == 2
    assert parsed[0]["volume"] == 12.5
    assert parsed[0]["unit"] == "m3"
    assert "k-250" in parsed[0]["work_query"].lower()
    assert parsed[1]["volume"] == 45.0
    assert parsed[1]["unit"] == "m2"
    assert "bata merah" in parsed[1]["work_query"].lower()


def test_tier1_pass_and_out_of_domain_rejection(offline_rag: HybridRAGEngine) -> None:
    # Tier-1 Pass on exact code & high-confidence domain query
    for valid_q in ["A.4.1.1.8", "cor beton K-250", "pasangan dinding bata merah 1:4"]:
        hits = offline_rag.search(valid_q, top_k=3)
        chosen, _, decision = offline_rag.evaluate_match(valid_q, hits)
        assert chosen is not None
        assert decision.status == "verified"
        assert decision.tier == "tier1_deterministic_pass"

    # Tier-1 Reject on out-of-domain queries
    for ood_q in ["instalasi panel surya 5 kwp", "pemasangan AC split 2 PK"]:
        hits = offline_rag.search(ood_q, top_k=3)
        chosen, alts, decision = offline_rag.evaluate_match(ood_q, hits)
        assert chosen is None
        assert len(alts) <= 3
        assert decision.status == "rejected"
        assert decision.tier == "tier1_deterministic_reject"


def test_tier2_grey_zone_offline_and_mocked_llm_fallback(
    offline_rag: HybridRAGEngine,
) -> None:
    grey_q = "bikin dak atap rumah"
    hits = offline_rag.search(grey_q, top_k=3)
    chosen, _, offline_dec = offline_rag.evaluate_match(grey_q, hits)
    assert chosen is not None
    assert offline_dec.status == "needs_review"
    assert offline_dec.tier == "tier2_offline_hitl"

    # Test mocked LLMClient verifying decision_model is tried before chat_model fallback
    class _FakeModels:
        def __init__(self) -> None:
            self.called_models: list[str] = []

        def generate_content(self, model: str, contents: str, config: dict):  # type: ignore[no-untyped-def]
            self.called_models.append(model)
            if model == "gemini-decision-1":
                raise RuntimeError("404 NOT_FOUND")
            return type(
                "_Resp",
                (),
                {
                    "text": '{"match_valid": true, "selected_code": "A.4.1.1.8", "reason": "Dak rumah mengacu ke pengecoran pelat beton bertulang K-250."}'
                },
            )()

    fake_llm = LLMClient(api_key="")
    fake_models = _FakeModels()
    fake_llm._client = type("_FakeClient", (), {"models": fake_models})()
    fake_llm.decision_model = "gemini-decision-1"
    fake_llm.chat_model = "gemini-3.5-flash-lite"

    rag_with_verifier = HybridRAGEngine(repository=offline_rag.repository, llm_client=fake_llm)
    chosen2, _, llm_dec = rag_with_verifier.evaluate_match(grey_q, hits)
    assert fake_models.called_models == ["gemini-decision-1", "gemini-3.5-flash-lite"]
    assert chosen2 is not None
    assert llm_dec.status == "verified"
    assert llm_dec.tier == "tier2_llm_verifier"
    assert "fallback from gemini-decision-1" in llm_dec.model_used


def test_api_estimate_nl_excludes_rejected_items_from_total() -> None:
    from decimal import Decimal
    from fastapi.testclient import TestClient
    from app.main import app

    client = TestClient(app)
    r_valid_only = client.post(
        "/api/v1/m1/estimate-nl",
        json={"prompt": "Cor beton K-250 10 m3"},
    )
    r_mixed = client.post(
        "/api/v1/m1/estimate-nl",
        json={"prompt": "Cor beton K-250 10 m3 dan instalasi panel surya 5 kwp"},
    )
    assert r_valid_only.status_code == 200 and r_mixed.status_code == 200

    body_mixed = r_mixed.json()
    assert len(body_mixed["lines"]) == 2
    assert body_mixed["lines"][0]["decision"]["status"] in ("verified", "needs_review")
    assert body_mixed["lines"][1]["decision"]["status"] == "rejected"
    assert body_mixed["lines"][1]["calculation"] is None
    assert body_mixed["lines"][1]["selected_hit"] is None
    assert Decimal(body_mixed["grand_total"]) == Decimal(r_valid_only.json()["grand_total"])


def test_expanded_catalog_new_categories_retrieval(offline_rag: HybridRAGEngine) -> None:
    new_queries = [
        ("pasang atap genteng beton flat", "A.4.5.2.1"),
        ("atap upvc alderon double layer", "A.4.5.2.38"),
        ("sistem grounding arde tembaga", "A.5.1.1.5"),
        ("pembongkaran beton bertulang jackhammer", "A.2.2.1.13"),
        ("konstruksi baja profil WF H-Beam", "A.4.2.1.1"),
        ("pintu kamar mandi pvc lengkap kusen", "A.4.6.1.8"),
    ]
    for query, expected in new_queries:
        hits = offline_rag.search(query, top_k=3)
        codes = [h.item.code for h in hits]
        assert expected in codes, f"Expected {expected} in top-3 for '{query}', got {codes}"
