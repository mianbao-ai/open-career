"""Offline checks for model installation, privacy and mixed API/local operation."""

import hashlib
import io
import tarfile
from contextlib import contextmanager
from dataclasses import replace

import httpx
from fastapi import FastAPI
from fastapi.testclient import TestClient
import pytest

from features.interviews import api as interviews, session as sessions, voice
from integrations.model_providers import providers, voice_models as models


@pytest.fixture
def client(tmp_path, monkeypatch):
    monkeypatch.setattr(providers, "FILE", tmp_path / "settings.json")
    monkeypatch.setattr(models, "ROOT", tmp_path / "models")
    monkeypatch.setattr(models, "_errors", {})
    monkeypatch.setattr(models, "_progress", {})
    app = FastAPI()
    for router in [providers.router, models.router, interviews.router]:
        app.include_router(router)
    return TestClient(app)


def test_download_rejects_corruption_then_retries(client, monkeypatch):
    data = io.BytesIO()
    model = models.MODELS["sensevoice"]
    with tarfile.open(fileobj=data, mode="w:bz2") as archive:
        for filename in ("tokens.txt", "model.int8.onnx", "test_wavs/sample.wav"):
            item = tarfile.TarInfo(model.archive + "/" + filename)
            item.size = 3
            archive.addfile(item, io.BytesIO(b"abc"))
    blob = data.getvalue()
    monkeypatch.setitem(
        models.MODELS,
        "sensevoice",
        replace(model, size=len(blob), sha256=hashlib.sha256(blob).hexdigest()),
    )
    attempts = iter([b"x" * len(blob), blob])

    @contextmanager
    def download(method, url, **kwargs):
        yield httpx.Response(
            200, request=httpx.Request(method, url), content=next(attempts)
        )

    monkeypatch.setattr(httpx, "stream", download)
    url = "/api/voice/models"
    assert client.post(url + "/unknown/install").status_code == 404
    install = url + "/sensevoice/install"
    assert client.post(install).status_code == 202
    assert client.get(url).json()[0]["status"] == "error"
    assert not model.path.exists()
    assert client.post(install).status_code == 202
    assert client.post(install).status_code == 202
    assert client.get(url).json()[0]["status"] == "ready"
    assert not (model.path / "test_wavs").exists()


def test_local_selection_cannot_leak_audio_to_saved_api(client, monkeypatch):
    url = "/api/settings"
    config = dict(
        stt_base="http://stt.example/v1",
        stt_model="test",
        stt_key="test-secret",
        tts_base="http://tts.example/v1",
        tts_model="test",
    )
    assert client.put(url, json=config).json()["stt_engine"] == "api"
    del config["stt_key"]
    config.update(stt_engine="sensevoice")
    assert client.put(url, json=config).status_code == 422
    model = models.MODELS["sensevoice"]
    model.path.mkdir(parents=True)
    for name in ("tokens.txt", *model.files):
        (model.path / name).write_bytes(b"test")
    assert (
        client.put(url, json={**config, "tts_engine": "sensevoice"}).status_code == 422
    )
    public = client.put(url, json=config).json()
    assert public["stt_ready"] and public["tts_ready"] and public["stt_key_set"]
    assert "stt_key" not in public
    pcm = b"\x01\x02" * 1600

    async def local(kind, key, payload):
        assert (kind, key, payload) == ("stt", "sensevoice", pcm)
        return "测试"

    async def remote(cfg, kind, path, **fields):
        assert kind == "tts"
        return httpx.Response(200, content=b"audio")

    transcribe = "/api/interviews/transcribe"
    assert client.post(transcribe, content=pcm).status_code == 400
    assert client.put(url, json={**config, "consent": True}).is_success
    monkeypatch.setattr(voice, "audio_request", remote)
    with monkeypatch.context() as patch:
        patch.setattr(voice, "infer", local)
        assert client.post(transcribe, content=pcm).json()["text"] == "测试"
        assert (
            client.post("/api/interviews/speech", json={"text": "问题"}).content
            == b"audio"
        )
    (model.path / "tokens.txt").unlink()
    assert not client.get(url).json()["stt_ready"]
    assert client.post(transcribe, content=pcm).status_code == 400


def test_english_practice_without_chat(client, tmp_path, monkeypatch):
    monkeypatch.setattr(sessions, "DB", tmp_path / "sessions.sqlite")
    interviews.init()
    data = dict(
        title="工程师",
        job_id="test",
        company="示例",
        jd="Python 开发",
        resume_title="测试",
        resume="Python 项目",
        language="en",
        count=3,
    )
    session = client.post("/api/interviews", json=data).json()
    assert "Python" in session["questions"][1]
    assert all(q.isascii() for q in session["questions"])
    path = "/api/interviews/" + session["id"]
    turn = client.post(
        path + "/turn", json={"index": 0, "action": "answer", "text": "I wrote tests."}
    ).json()
    followup = client.post(path + "/decide?version=" + str(turn["version"])).json()
    assert "measure" in followup["turns"][-1]["text"]
