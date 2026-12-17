"""Tests for SSE streaming chat copilot and multi-turn operations (/api/v1/m1/chat-stream)."""

from __future__ import annotations

import json
from decimal import Decimal

from fastapi.testclient import TestClient

from app.main import app


def _parse_sse(raw_text: str) -> list[tuple[str, dict]]:
    events: list[tuple[str, dict]] = []
    for block in raw_text.strip().split("\n\n"):
        if not block.strip():
            continue
        ev_name = "message"
        data_lines: list[str] = []
        for line in block.splitlines():
            if line.startswith("event:"):
                ev_name = line[len("event:") :].strip()
            elif line.startswith("data:"):
                data_lines.append(line[len("data:") :].strip())
        if data_lines:
            events.append((ev_name, json.loads("\n".join(data_lines))))
    return events


def test_chat_stream_replace_with_traces_and_ood_guardrail() -> None:
    client = TestClient(app)
    resp = client.post(
        "/api/v1/m1/chat-stream",
        json={
            "message": "Cor beton K-250 10 m3 dan pasangan bata merah 1:4 40 m2 dan instalasi panel surya 5 kwp",
            "region_id": "dki_jakarta",
        },
    )
    assert resp.status_code == 200
    assert resp.headers["content-type"].startswith("text/event-stream")

    events = _parse_sse(resp.text)
    names = [e[0] for e in events]
    assert "trace" in names
    assert "result" in names
    assert names[-1] == "done"

    trace_steps = [p["step"] for ev, p in events if ev == "trace"]
    assert "thinking" in trace_steps
    assert "vfs" in trace_steps
    assert "rag" in trace_steps
    assert "guardrail" in trace_steps
    assert "calc" in trace_steps

    result = next(p for ev, p in events if ev == "result")
    assert result["action"] == "replace"
    assert result["engine_metadata"]["llm_math_used"] is False
    assert len(result["lines"]) == 3
    assert result["lines"][2]["decision"]["status"] == "rejected"
    assert Decimal(result["grand_total"]) > Decimal("0")


def test_chat_stream_multiturn_append_swap_region_remove() -> None:
    client = TestClient(app)

    base_items = [
        {"ahsp_code": "A.2.3.1.1", "volume": "15", "query_text": "galian tanah 1m"},
        {"ahsp_code": "A.4.4.1.9", "volume": "80", "query_text": "pasangan bata merah 1:4"},
    ]

    # 1. Append
    r_app = client.post(
        "/api/v1/m1/chat-stream",
        json={
            "message": "tambahkan instalasi titik lampu 10 titik",
            "region_id": "dki_jakarta",
            "current_items": base_items,
        },
    )
    assert r_app.status_code == 200
    res_app = next(p for ev, p in _parse_sse(r_app.text) if ev == "result")
    assert res_app["action"] == "append"
    assert len(res_app["lines"]) == 3
    assert res_app["lines"][2]["selected_hit"]["item"]["code"] == "A.5.1.1.1"

    # 2. Swap bata merah -> hebel
    r_swap = client.post(
        "/api/v1/m1/chat-stream",
        json={
            "message": "ganti bata merah jadi hebel 10 cm",
            "region_id": "dki_jakarta",
            "current_items": base_items,
        },
    )
    assert r_swap.status_code == 200
    res_swap = next(p for ev, p in _parse_sse(r_swap.text) if ev == "result")
    assert res_swap["action"] == "swap"
    codes_after_swap = [ln["selected_hit"]["item"]["code"] for ln in res_swap["lines"]]
    assert "A.4.4.1.25" in codes_after_swap
    assert "A.4.4.1.9" not in codes_after_swap

    # 3. Region switch -> IKN
    r_reg = client.post(
        "/api/v1/m1/chat-stream",
        json={
            "message": "pindah lokasi ke IKN",
            "region_id": "dki_jakarta",
            "current_items": base_items,
        },
    )
    assert r_reg.status_code == 200
    res_reg = next(p for ev, p in _parse_sse(r_reg.text) if ev == "result")
    assert res_reg["action"] == "region"
    assert res_reg["region_id"] == "kalimantan_ikn"

    # 4. Remove galian tanah
    r_rem = client.post(
        "/api/v1/m1/chat-stream",
        json={
            "message": "hapus galian tanah",
            "region_id": "dki_jakarta",
            "current_items": base_items,
        },
    )
    assert r_rem.status_code == 200
    res_rem = next(p for ev, p in _parse_sse(r_rem.text) if ev == "result")
    assert res_rem["action"] == "remove"
    assert len(res_rem["lines"]) == 1
    assert res_rem["lines"][0]["selected_hit"]["item"]["code"] == "A.4.4.1.9"
