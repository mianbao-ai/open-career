import asyncio
import json

import httpx
import pytest
from fastapi import FastAPI
from fastapi.testclient import TestClient

from . import room, session, voice
from .api import init, router

SETUP = {
    "job_id": "backend",
    "title": "API developer",
    "company": "Demo",
    "jd": "负责接口可靠性与性能优化。",
    "resume": "搭建了订单系统，使用数据库索引减少查询延迟。",
    "resume_title": "API 版",
    "count": 3,
}


@pytest.fixture()
def client(tmp_path, monkeypatch):
    monkeypatch.setattr(session, "DB", tmp_path / "interviews.sqlite")
    init()
    app = FastAPI()
    app.include_router(router)
    return TestClient(app, base_url="http://testserver/api/interviews/")


def test_manual_and_automatic(client):
    start = client.post("", json=SETUP).json()
    assert "订单系统" in start["questions"][1] and "可靠性" in start["questions"][2]
    key = start["id"]

    def turn(index, action, text=""):
        return client.post(
            f"{key}/turn", json={"index": index, "action": action, "text": text}
        )

    first = turn(0, "next", "答案保留")
    assert first.json()["index"] == 1
    assert turn(0, "next").status_code == 409
    second = turn(1, "answer", "我做了压测。").json()
    reply = client.post(f"{key}/decide?version={second['version']}").json()
    assert reply["turns"][-1]["role"] == "interviewer"
    assert reply["index"] == 1
    response = turn(1, "answer", "使用 Locust。").json()
    assert (
        client.post(f"{key}/decide?version={response['version']}").json()["index"] == 2
    )
    result = turn(2, "next").json()
    assert result["finished"]
    assert "第 3 题" in result["report"]
    assert client.get(key).json()["turns"][0]["text"] == "答案保留"
    assert client.get("").json()[0]["finished"]
    assert client.delete(key).is_success
    assert client.get(key).status_code == 404


def test_late_result_cannot_advance_twice(client, monkeypatch):
    async def scenario():
        async def slow(system, prompt):
            room.commit(s["id"], room.Command(index=0, action="next"))
            await asyncio.sleep(0)
            return "NEXT"

        monkeypatch.setattr(room, "complete", slow)
        s = session.load(client.post("", json=SETUP).json()["id"])
        s["ai"] = True
        session.save(s)
        s = room.commit(s["id"], room.Command(index=0, action="answer", text="压测"))
        result = await room.decide(s["id"], s["version"])
        assert result["index"] == 1 and len(result["turns"]) == 1

    asyncio.run(scenario())


def test_ai_snapshot(client, monkeypatch):
    async def model(system, prompt):
        assert "订单系统" in prompt and "可靠性" in prompt
        if "复盘" in system:
            assert "进行压测" in prompt
            return "测量结果与基线对比。"
        return json.dumps(["请介绍你的经历。", "如何优化接口？", "如何选择索引？"])

    monkeypatch.setattr(session, "complete", model)
    s = client.post("", json={**SETUP, "ai": True}).json()
    assert s["generator"] == "ai"
    key = s["id"]
    assert client.post(
        f"{key}/turn", json={"index": 0, "action": "finish", "text": "进行压测"}
    ).is_success
    result = client.post(f"{key}/review").json()
    assert result["reviewed"] and "基线" in result["report"]


def test_separate_services(client, monkeypatch):
    def handle(request):
        if request.url.host == "stt.example":
            assert "authorization" not in request.headers
            assert request.url.path == "/v1/audio/transcriptions"
            assert b"RIFF" in request.content and b"WAVE" in request.content
            return httpx.Response(200, json={"text": "第一题回答"})
        assert request.url.host == "tts.example"
        assert request.headers["authorization"] == "Bearer test"
        assert request.url.path == "/v1/audio/speech"
        assert json.loads(request.content)["input"] == "问题"
        return httpx.Response(200, content=b"test-audio")

    original = httpx.AsyncClient
    monkeypatch.setattr(
        voice,
        "settings",
        lambda: {
            "stt_base": "http://stt.example/v1",
            "stt_model": "asr",
            "tts_base": "https://tts.example/v1",
            "tts_model": "speak",
            "tts_key": "test",
        },
    )
    monkeypatch.setattr(
        httpx,
        "AsyncClient",
        lambda **kw: original(transport=httpx.MockTransport(handle), **kw),
    )
    assert (
        client.post("transcribe", content=b"\x01\x03" * 1600).json()["text"]
        == "第一题回答"
    )
    assert client.post("speech", json={"text": "问题"}).content == b"test-audio"


def test_spoken_advance(client):
    key = client.post("", json=SETUP).json()["id"]

    def say(index, text):
        return client.post(
            f"{key}/turn", json={"index": index, "action": "answer", "text": text}
        ).json()

    kept = say(0, "优化了索引。请进入下一题吧。")
    assert kept["index"] == 1 and kept["turns"][0]["text"] == "优化了索引"
    assert say(1, "下一题的思路也类似。")["index"] == 1
    assert say(1, "换个问题。")["index"] == 2
    result = say(2, "Next question please.")
    assert result["finished"] and len(result["turns"]) == 2
