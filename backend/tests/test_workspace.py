"""Integration tests never use an existing career database or model key."""

from io import BytesIO

from docx import Document
from fastapi.testclient import TestClient
from pypdf import PdfReader
import pytest
from sqlalchemy.ext.asyncio import create_async_engine, async_sessionmaker

from infrastructure.database import sql
from main import app
import providers


@pytest.fixture
def client(tmp_path, monkeypatch):
    monkeypatch.chdir(tmp_path)
    engine = create_async_engine("sqlite+aiosqlite:///:memory:")
    monkeypatch.setattr(sql, "engine", engine)
    monkeypatch.setattr(
        sql, "sessions", async_sessionmaker(engine, expire_on_commit=False)
    )
    monkeypatch.setenv("AI_CONSENT", "false")
    with TestClient(app) as c:
        yield c


def test_new_copy_and_export(client):
    create = "/api/workspace/drafts"
    job = client.post(
        "/api/jobs/import",
        json={
            "title": "平台工程师",
            "company": "示例",
            "description": "要求 Kubernetes, Python",
        },
    ).json()
    base = client.post(
        create,
        json={"text": "姓名：示例用户\n技能：Python、SQL\n项目经历：本地搜索引擎"},
    ).json()["id"]
    copy = client.post(create, json={"copy_id": base, "job_id": job["id"]}).json()["id"]
    summaries = client.get(create).json()
    assert {v["id"]: v["canInterview"] for v in summaries} == {base: False, copy: True}
    assert client.get(f"{create}/{base}").json()["job"] is None
    view = client.get(f"{create}/{copy}").json()
    assert view["job"]["description"] == job["description"]
    assert "Python" in view["skills"] and "Kubernetes" not in view["text"]
    editor = "/api/resume-agent/sessions/" + copy
    doc = client.get(editor).json()["resume_document"]
    assert doc["basics"]["name"] == "示例用户"
    patch = {
        "base_version": doc["version"],
        "patches": [
            {
                "id": "p",
                "op": "replace",
                "path": "/selfEvaluation",
                "after": "参与性能优化",
            }
        ],
    }
    assert client.patch(editor + "/document", json=patch).status_code == 200
    assert client.patch(editor + "/document", json=patch).status_code == 409
    assert "性能优化" not in client.get(f"{create}/{base}").json()["text"]
    word = client.post(editor + "/export/docx").content
    assert "性能优化" in "\n".join(p.text for p in Document(BytesIO(word)).paragraphs)
    pdf = client.post(editor + "/export/pdf").content
    assert len(PdfReader(BytesIO(pdf)).pages) == 1
    for name, content in (
        ("a.docx", word),
        ("a.pdf", pdf),
        ("a.txt", "示例用户".encode()),
    ):
        parsed = client.post("/api/workspace/extract", files={"file": (name, content)})
        assert "示例用户" in parsed.json()["text"].replace(" ", "")
    assert client.delete(f"{create}/{copy}").is_success
    assert client.get(editor).status_code == 404


def test_settings_consent_and_origin(client):
    endpoint = "/api/settings"
    payload = {
        "key": "local-fixture",
        "base": "http://localhost:10101/v1",
        "model": "fixture",
    }
    response = client.put(endpoint, json=payload)
    assert "local-fixture" not in response.text
    assert not providers.settings()["base"]
    payload.pop("key")
    client.put(endpoint, json={**payload, "consent": True})
    assert providers.settings()["key"] == "local-fixture"
    client.put(
        endpoint, json={**payload, "base": "https://example.org/v1", "consent": True}
    )
    assert not providers.settings()["key"]
    assert (
        client.get(endpoint, headers={"Origin": "https://example.org"}).status_code
        == 403
    )
