"""Run against a temporary database, with no external calls."""

from io import BytesIO

import pytest
from fastapi import FastAPI
from fastapi.testclient import TestClient
from openpyxl import Workbook

from core.lifespan import init_vacancies as init
from core.routes import vacancies as router
from features.jobs import feeds
from features.radar import service as radar
from infrastructure.database import vacancies as store
from integrations.job_sources import sources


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


RADARS = "/api/jobs/radars"


def test_radar_lifecycle(client, monkeypatch):
    def add(title, **extra):
        data = dict(company="示例", title=title, city="杭州", description="Python")
        return client.post("/api/jobs/import", json={**data, **extra}).json()["id"]

    def current():
        return client.get(RADARS).json()[0]

    first = add("后端开发")
    add("后端开发实习", kind="实习")
    add("后端架构", city="上海")
    add("后端运维", deadline="2020-02-01")
    rule = dict(name="杭州后端", q="后端 python", city="杭州", kind="社招", hours=6)
    for invalid in ({"hours": 0}, {"source": "invalid"}, {"q": "a " * 13}):
        assert client.post(RADARS, json={**rule, **invalid}).status_code == 422
    key = client.post(RADARS, json=rule).json()["id"]
    path = f"{RADARS}/{key}"
    assert current()["pending"]
    assert radar.run_due() == 0
    initial = current()
    assert initial["last_new"] == initial["unread"] == 1
    assert radar.run_due() == 60
    assert client.patch(f"/api/jobs/{first}", json={"saved": True, "stage": "面试"}).is_success
    add("后端工程师")
    # Simulate a restart after missing the due time, without waiting six hours.
    init()
    monkeypatch.setattr(radar, "now", lambda: initial["next_run"])
    radar.run_due()
    assert current()["unread"] == 2 and current()["last_new"] == 1
    assert client.post(path + "/read?batch=1").is_success
    assert current()["unread"] == 1
    items = client.post("/api/jobs/search", json={"radar_id": key}).json()["items"]
    assert [job["unread"] for job in items] == [1, 0]
    assert items[1]["id"] == first
    query = {"radar_id": key, "unread": True}
    results = client.post("/api/jobs/search", json=query).json()
    assert results["total"] == 1 and results["items"][0]["title"] == "后端工程师"
    assert client.patch(path + "?enabled=false").is_success
    assert not current()["next_run"] and radar.run_due() == 60
    assert client.post(path + "/scan").status_code == 202
    radar.run_due()
    assert current()["last_new"] == 0 and not current()["enabled"] and not current()["next_run"]
    assert client.put(path, json={**rule, "city": "上海"}).is_success
    assert current()["unread"] == 0
    assert client.patch(path + "?enabled=true").is_success
    radar.run_due()
    assert current()["unread"] == 1
    assert client.post("/api/jobs/search", json=query).json()["items"][0]["city"] == "上海"
    assert client.delete(path).is_success
    assert client.get(RADARS).json() == []
    assert client.post("/api/jobs/search", json=query).status_code == 404
    job = client.get(f"/api/jobs/{first}").json()
    assert job["saved"] and job["stage"] == "面试"


def test_radar_refresh_once_and_preserve_on_failure(client, monkeypatch):
    calls = []
    rows = [{"company": "示例", "title": "系统开发", "url": "https://example.org/1"}]

    def collect(self, key, full):
        calls.append(key)
        return rows, len(rows), len(rows)

    monkeypatch.setattr(sources.Reader, "collect", collect)
    for q in ["系统", "开发"]:
        client.post(RADARS, json={"name": q, "q": q, "source": "canonical"}).raise_for_status()
    with feeds.lock:
        assert radar.run_due() == 3 and not calls
    radar.run_due()
    assert calls == ["canonical"]
    for row in client.get(RADARS).json():
        assert row["last_new"] == 1
        client.post(f"{RADARS}/{row['id']}/scan").raise_for_status()
    rows.clear()
    radar.run_due()
    assert calls == ["canonical", "canonical"]
    for row in client.get(RADARS).json():
        assert row["error"] and row["unread"] == 1 and not row["pending"]


def test_upgrade_preserves_old_tracking_and_radar(client):
    job = client.post('/api/jobs/import', json={
        'company': '测试', 'title': '产品经理', 'description': '设计产品',
    }).json()['id']
    # Recreate the previous storage layout using only a disposable test database.
    with store.connect() as con:
        con.executescript("""
            DROP TABLE applications;
            ALTER TABLE jobs ADD COLUMN saved INTEGER DEFAULT 0;
            ALTER TABLE jobs ADD COLUMN stage TEXT DEFAULT '';
            ALTER TABLE jobs ADD COLUMN notes TEXT DEFAULT '';
            ALTER TABLE jobs ADD COLUMN tracked TEXT DEFAULT '';
            UPDATE jobs SET saved=1,stage='面试',notes='第一次面试',tracked='2026-01-01';
            DROP TABLE radar_hits;
            CREATE TABLE radar_hits(radar_id INTEGER, job_id TEXT, first_batch INTEGER,
                latest_batch INTEGER, PRIMARY KEY(radar_id, job_id)) WITHOUT ROWID;
            INSERT INTO radars(name,q,city,kind,source,hours,next_run,batch)
                VALUES('产品','产品','','','',24,'',1);
        """)
        con.execute('INSERT INTO radar_hits VALUES(1,?,1,1)', (job,))
    init()
    path = '/api/jobs/' + job
    old = client.get(path).json()
    assert old['stage'] == '面试' and old['notes'] == '第一次面试' and old['saved']
    assert client.post('/api/radar/inbox', json={}).json()['unread'] == 1
    client.patch(path, json={'saved': False, 'stage': '录用', 'notes': '确认时间'}).raise_for_status()
    init()
    current = client.get(path).json()
    assert not current['saved'] and current['stage'] == '录用' and current['notes'] == '确认时间'
    for mode, count in [('saved', 0), ('applications', 1)]:
        assert client.post('/api/jobs/search', json={'mode': mode}).json()['total'] == count


def test_radar_inbox(client):
    def inbox(**params):
        response = client.post('/api/radar/inbox', json=params)
        response.raise_for_status()
        return response.json()

    subscriptions = '/api/radar/subscriptions'
    for q in ['Python', '后端']:
        client.post(subscriptions, json={'name': q, 'q': q}).raise_for_status()
    for title in ['后端工程师', '开发工程师']:
        client.post('/api/jobs/import', json={
            'company': '示例', 'title': title, 'description': 'Python SQL',
        }).raise_for_status()
    radar.run_due()
    page = inbox(limit=1, resume='Python')
    assert page['total'] == page['unread'] == 2
    assert page['items'][0]['matched'] == ['Python']
    shared = inbox(radar_id=2)['items'][0]['id']
    item = next(j for j in inbox()['items'] if j['id'] == shared)
    assert set(item['subscriptions'].split(' · ')) == {'后端', 'Python'}
    feedback = subscriptions + '/opportunities/' + shared
    client.patch(feedback).raise_for_status()
    assert inbox(unread=True)['total'] == 1 and inbox(radar_id=2)['unread'] == 0
    client.patch(feedback + '?dismissed=true').raise_for_status()
    assert inbox()['total'] == 1 and inbox(dismissed=True)['total'] == 1
    assert client.post('/api/jobs/search', json={}).json()['total'] == 2
    client.patch(feedback + '?dismissed=false').raise_for_status()
    assert inbox()['total'] == 2 and inbox(dismissed=True)['total'] == 0
    client.post(subscriptions + '/read', json={'1': 1, '2': 1}).raise_for_status()
    assert inbox()['unread'] == 0
    assert client.patch(subscriptions + '/opportunities/missing').status_code == 404
