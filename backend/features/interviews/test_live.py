"""Real WebSocket message ordering, with synthetic PCM and no provider calls."""

import asyncio
from threading import Event

import httpx
import pytest
from fastapi import FastAPI, Response, WebSocketDisconnect
from fastapi.testclient import TestClient

from integrations.model_providers import providers

from . import session, voice
from .api import init, router

ORIGIN = {"origin": "http://testserver"}
CONFIG = {
    "consent": True,
    "stt_base": "http://local.test/v1",
    "stt_model": "recognizer",
    "tts_base": "http://local.test/v1",
    "tts_model": "speaker",
}


@pytest.fixture
def room(tmp_path, monkeypatch):
    monkeypatch.setattr(session, "DB", tmp_path / "sessions.sqlite")
    monkeypatch.setattr(providers, "FILE", tmp_path / "settings.json")
    init()
    session.save({"id": "live", "finished": False})
    providers.save(providers.Config(**CONFIG))
    app = FastAPI()
    app.include_router(router)
    with TestClient(app) as client:
        yield client, "/api/interviews/live/live"


def test_reject_untrusted_or_inactive(room):
    client, url = room

    def rejected(path, origin):
        with (
            pytest.raises(WebSocketDisconnect),
            client.websocket_connect(path, headers=origin),
        ):
            pytest.fail("invalid handshake accepted")

    rejected(url, {"origin": "https://foreign.example"})
    rejected(url.replace("/live/live", "/missing/live"), ORIGIN)
    with client.websocket_connect(url, headers=ORIGIN) as ws:
        assert ws.receive_json()["type"] == "ready"
        ws.send_json({"type": "start", "id": 1})
        ws.send_bytes(b"ab" * 1000)
        providers.save(providers.Config())
        ws.send_json({"type": "end", "id": 1})
        with pytest.raises(WebSocketDisconnect):
            ws.receive_json()
    rejected(url, ORIGIN)
    providers.save(providers.Config(**CONFIG))
    session.save({"id": "live", "finished": True})
    rejected(url, ORIGIN)


def test_duplex_interrupt_and_single_api_transcription(room, monkeypatch):
    client, url = room
    cancelled = Event()
    started = Event()
    audio = b"\x01\x02" * 32000
    requests = []

    async def synthesize(cfg, text):
        if text.startswith("请介绍"):
            return Response(b"first")
        if text.startswith("你的贡献"):
            started.set()
            try:
                await asyncio.sleep(5)
            finally:
                cancelled.set()
        return Response(b"next")

    async def recognize(cfg, service, path, **kwargs):
        assert service == "stt"
        requests.append(kwargs["files"]["file"][1])
        return httpx.Response(200, json={"text": "回答"})

    monkeypatch.setattr(voice, "synthesize", synthesize)
    monkeypatch.setattr(voice, "audio_request", recognize)
    with client.websocket_connect(url, headers=ORIGIN) as ws:
        assert ws.receive_json()["type"] == "ready"
        ws.send_json(
            {"type": "speak", "id": 1, "text": "请介绍一个相关的项目。你的贡献是什么？"}
        )
        assert ws.receive_bytes() == (1).to_bytes(4, "big") + b"first"
        assert started.wait(2)
        ws.send_json({"type": "start", "id": 2})
        for i in range(0, len(audio), 1280):
            ws.send_bytes(audio[i : i + 1280])
        ws.send_json({"type": "end", "id": 2})
        assert ws.receive_json() == {"type": "final", "id": 2, "text": "回答"}
        assert not cancelled.is_set()
        ws.send_json({"type": "stop", "id": 1})
        assert cancelled.wait(2)
        ws.send_json({"type": "speak", "id": 3, "text": "下一题"})
        assert ws.receive_bytes() == (3).to_bytes(4, "big") + b"next"
        assert ws.receive_json() == {"type": "done", "id": 3}
    assert len(requests) == 1 and requests[0].endswith(audio)


def test_temporary_captions_and_long_turn(room, monkeypatch):
    client, url = room
    monkeypatch.setattr(providers.voice_models, "ready", lambda *args: True)
    providers.save(providers.Config(**CONFIG, stt_engine="sensevoice"))
    seen = []

    async def infer(kind, engine, pcm):
        seen.append(pcm)
        return ["开头", "完整前半句", "末句"][len(seen) - 1]

    monkeypatch.setattr(voice, "infer", infer)
    clip = b"\x02\x03" * 16000
    with client.websocket_connect(url, headers=ORIGIN) as ws:
        assert ws.receive_json()["type"] == "ready"
        ws.send_json({"type": "start", "id": 42})
        ws.send_bytes(clip)
        assert ws.receive_json() == {"type": "partial", "id": 42, "text": "开头"}
        ws.send_bytes(clip * 9)
        assert ws.receive_json() == {"type": "partial", "id": 42, "text": "完整前半句"}
        ws.send_bytes(clip[:500])
        ws.send_json({"type": "end", "id": 42})
        assert ws.receive_json() == {
            "type": "final",
            "id": 42,
            "text": "完整前半句 末句",
        }
    assert seen[1] + seen[2] == clip * 10 + clip[:500]
    assert session.load("live") == {"id": "live", "finished": False}
