"""Run against a temporary database, with no external calls."""

from io import BytesIO

import pytest
from fastapi import FastAPI
from fastapi.testclient import TestClient
from openpyxl import Workbook

from jobs import init, router, sources, store


@pytest.fixture
def client(tmp_path, monkeypatch):
    monkeypatch.setattr(store, "DB", tmp_path / "jobs.sqlite")
    init()
    app = FastAPI()
    app.include_router(router)
    with TestClient(app) as http:
        yield http


def test_import_search_track(client):
    fields = {
        "company": "测试公司",
        "title": "后端工程师",
        "city": "上海",
        "description": "熟悉 Python 和 Linux",
    }
    res = client.post("/api/jobs/import", json=fields)
    assert res.status_code == 200
    item = res.json()
    assert not item["saved"] and item["description"] == fields["description"]
    detail = "/api/jobs/" + item["id"]
    assert client.get(detail).json()["title"] == fields["title"]
    results = client.post(
        "/api/jobs/search",
        json={"q": "PYTHON 工程师", "city": "上海", "resume": "熟悉 Python"},
    ).json()
    assert results["total"] == 1
    assert results["items"][0]["matched"] == ["Python"]
    assert "description" not in results["items"][0]
    assert not client.post(
        "/api/jobs/search", json={"q": "后端 上海", "city": "武汉"}
    ).json()["total"]
    assert client.post("/api/jobs/search", json={"q": "后端 上海"}).json()["total"] == 1
    assert not client.post("/api/jobs/search", json={"q": '" OR "'}).json()["total"]
    assert client.patch(
        detail, json={"saved": True, "stage": "面试", "notes": "下午"}
    ).is_success
    assert client.get(detail).json()["notes"] == "下午"
    for mode in ("saved", "applications"):
        assert client.post("/api/jobs/search", json={"mode": mode}).json()["total"] == 1
    assert client.patch(detail, json={"stage": "", "saved": False}).is_success
    assert (
        client.post("/api/jobs/search", json={"mode": "applications"}).json()["total"]
        == 0
    )
    assert (
        client.post(
            "/api/jobs/import", json={**fields, "url": "javascript:alert(1)"}
        ).status_code
        == 422
    )
    assert client.post(detail + "/read").status_code == 400
    assert client.get("/api/jobs/invalid-id").status_code == 404


@pytest.mark.parametrize("format", ["csv", "xlsx"])
def test_file(client, format):
    rows = [
        ["企业名称", "岗位", "JD"],
        ["甲", "研发", "Python"],
        ["乙", "设计", "Figma"],
    ]
    if format == "xlsx":
        wb = Workbook()
        for row in rows:
            wb.active.append(row)
        buffer = BytesIO()
        wb.save(buffer)
        content = buffer.getvalue()
    else:
        content = "\n".join(",".join(r) for r in rows).encode("utf-8-sig")
    payload = {"file": ("jobs." + format, content)}
    assert client.post("/api/jobs/file", files=payload).json() == {"received": 2}
    assert client.post("/api/jobs/file", files=payload).json() == {"received": 2}
    search = {"resume": "Python", "limit": 1}
    result = client.post("/api/jobs/search", json=search).json()
    assert result["total"] == 2
    assert result["items"][0]["company"] == "甲"
    result = client.post("/api/jobs/search", json={**search, "page": 2}).json()
    assert result["items"][0]["company"] == "乙"


def test_source_update(client, monkeypatch):
    source = "canonical"
    items = [
        {
            "url": "https://example.org/jobs/1",
            "company": "样例",
            "title": "工程师",
            "description": "Linux",
        }
    ]
    monkeypatch.setattr(
        sources.Reader, "collect", lambda self, key, full: (items, 1, 1)
    )
    sync = "/api/jobs/sync?source=" + source
    assert client.post(sync).status_code == 202
    key = client.post("/api/jobs/search", json={"q": "linux"}).json()["items"][0]["id"]
    detail = "/api/jobs/" + key
    assert client.patch(detail, json={"stage": "已投递"}).is_success
    items[0]["description"] = "Docker"
    assert client.post(sync).status_code == 202
    assert client.get(detail).json()["stage"] == "已投递"
    assert client.post("/api/jobs/search", json={"q": "linux"}).json()["total"] == 0
    assert client.post("/api/jobs/search", json={"q": "Docker"}).json()["total"] == 1
    items.clear()
    assert client.post(sync).status_code == 202
    assert client.get("/api/jobs/sources").json()["logs"][0]["error"]
    assert client.get(detail).json()["active"]
