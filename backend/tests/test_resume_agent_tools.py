"""The resume agent's tool runtime, proposal checks and the chat endpoint."""

import asyncio
import json

import pytest
from fastapi.testclient import TestClient
from sqlalchemy.ext.asyncio import async_sessionmaker, create_async_engine

from agents.resume.skills.validators import fact_integrity, net_shrink, no_new_numbers
from agents.runtime import Tool, ToolResult, run_agent
from features.resumes import service as resume_service
from features.resumes.tools import check_proposal
from infrastructure.database import sql
from integrations.model_providers.providers import ToolsUnsupported
from main import app


def scripted(*turns):
    """A fake model that plays one scripted reply per call and records what it saw."""
    seen = []

    async def stream(messages, tools):
        seen.append([dict(m) for m in messages])
        turn = turns[len(seen) - 1]
        if turn.get("text"):
            yield {"type": "text", "content": turn["text"]}
        if turn.get("calls"):
            yield {"type": "tool_calls", "calls": [
                {"id": f"c{len(seen)}_{i}", "name": name, "arguments": json.dumps(args, ensure_ascii=False)}
                for i, (name, args) in enumerate(turn["calls"])
            ]}

    stream.seen = seen
    return stream


async def collect(gen):
    return [event async for event in gen]


def test_loop_runs_tools_and_feeds_results_back():
    async def echo(args):
        return ToolResult({"echo": args["x"]}, f"收到 {args['x']}")

    tool = Tool("echo", "回声", "", {"type": "object"}, echo)
    model = scripted({"text": "我先看看。", "calls": [("echo", {"x": 1})]}, {"text": "好了。"})
    messages = [{"role": "user", "content": "hi"}]
    events = asyncio.run(collect(run_agent(model, messages, [tool])))

    kinds = [e["event"] for e in events]
    assert kinds == ["message_delta", "tool_start", "tool_end", "message_delta", "message_delta"]
    assert events[1]["data"]["title"] == "回声"
    assert events[2]["data"] == {"id": "c1_0", "ok": True, "summary": "收到 1"}
    tool_message = model.seen[1][-1]
    assert tool_message["role"] == "tool" and json.loads(tool_message["content"]) == {"echo": 1}


def test_loop_reports_bad_calls_to_the_model_and_stops_on_ends_turn():
    async def wait(args):
        return ToolResult({}, "等待用户", ends_turn=True)

    model = scripted(
        {"calls": [("missing", {})]},
        {"calls": [("wait", {})]},
        {"text": "不该被调用"},
    )
    events = asyncio.run(collect(run_agent(model, [], [Tool("wait", "等待", "", {}, wait)])))
    ends = [e["data"] for e in events if e["event"] == "tool_end"]
    assert ends[0]["ok"] is False and ends[1]["ok"] is True
    assert len(model.seen) == 2


def test_loop_stops_at_step_limit():
    async def noop(args):
        return ToolResult({}, "ok")

    model = scripted(*[{"calls": [("noop", {})]}] * 3)
    events = asyncio.run(collect(run_agent(model, [], [Tool("noop", "空", "", {}, noop)], max_steps=2)))
    assert "上限" in events[-1]["data"]["content"]


DOC = {
    "basics": {"name": "示例用户", "email": "a@example.com"},
    "experiences": [{
        "id": "e1", "company": "示例公司", "role": "后端实习生",
        "startDate": "2025-07", "endDate": "2025-09",
        "bullets": ["负责订单服务的接口开发与维护工作", "把接口延迟降低了 30%"],
    }],
}


def proposal(*patches):
    return {"title": "精简", "rationale": "r", "patches": list(patches)}


def test_proposal_is_dry_run_before_the_user_sees_it():
    stale = proposal({"op": "replace", "path": "/experiences/0/bullets/0", "before": "别的内容", "after": "x"})
    assert "read_resume" in check_proposal(DOC, stale, ["experiences"], [])[0]

    missing_before = proposal({"op": "replace", "path": "/experiences/0/bullets/0", "after": "x"})
    assert "before" in check_proposal(DOC, missing_before, ["experiences"], [])[0]

    wrong_root = proposal({"op": "replace", "path": "/basics/name", "before": "示例用户", "after": "x"})
    assert "不允许" in check_proposal(DOC, wrong_root, ["experiences"], [])[0]

    out_of_range = proposal({"op": "remove", "path": "/experiences/5", "before": {}})
    assert check_proposal(DOC, out_of_range, ["experiences"], [])


def test_compression_validators():
    checks = [fact_integrity, no_new_numbers, net_shrink]
    good = proposal({
        "op": "replace", "path": "/experiences/0/bullets/0",
        "before": "负责订单服务的接口开发与维护工作", "after": "开发订单服务接口",
    })
    assert check_proposal(DOC, good, ["experiences"], checks) == []

    invented = proposal({
        "op": "replace", "path": "/experiences/0/bullets/0",
        "before": "负责订单服务的接口开发与维护工作", "after": "支撑 50 万日活",
    })
    assert any("50" in p for p in check_proposal(DOC, invented, ["experiences"], checks))

    retitled = proposal({"op": "replace", "path": "/experiences/0/role", "before": "后端实习生", "after": "后端"})
    assert any("role" in p for p in check_proposal(DOC, retitled, ["experiences"], checks))

    longer = proposal({
        "op": "replace", "path": "/experiences/0/bullets/0",
        "before": "负责订单服务的接口开发与维护工作", "after": "负责订单服务的接口开发、维护与线上问题排查工作",
    })
    assert any("没有变少" in p for p in check_proposal(DOC, longer, ["experiences"], checks))


@pytest.fixture
def client(tmp_path, monkeypatch):
    monkeypatch.chdir(tmp_path)
    engine = create_async_engine("sqlite+aiosqlite:///:memory:")
    monkeypatch.setattr(sql, "engine", engine)
    monkeypatch.setattr(sql, "sessions", async_sessionmaker(engine, expire_on_commit=False))
    monkeypatch.setenv("AI_CONSENT", "false")
    monkeypatch.setattr(resume_service, "supports_tools", lambda: True)
    with TestClient(app) as c:
        yield c


def targeted_session(client):
    job = client.post("/api/jobs/import", json={
        "title": "后端工程师", "company": "示例", "description": "要求 Python",
    }).json()
    sid = client.post("/api/workspace/drafts", json={
        "text": "姓名：示例用户\n技能：Python、SQL、Excel", "job_id": job["id"],
    }).json()["id"]
    return "/api/resume-agent/sessions/" + sid


def sse(response):
    events = []
    for block in response.text.strip().split("\n\n"):
        kind = block.split("\n")[0].removeprefix("event: ")
        events.append((kind, json.loads(block.split("\n")[1].removeprefix("data: "))))
    return events


def test_chat_turn_shows_tool_cards_and_retries_a_rejected_proposal(client, monkeypatch):
    base = targeted_session(client)
    skills = client.get(base).json()["resume_document"]["skills"]
    model = scripted(
        {"text": "我先读一下技能。", "calls": [("read_resume", {"sections": ["skills"]})]},
        {"calls": [("propose_patches", proposal({"op": "replace", "path": "/skills", "before": ["错的"], "after": ["Python"]}))]},
        {"calls": [("propose_patches", proposal({"op": "replace", "path": "/skills", "before": skills, "after": ["Python", "SQL"]}))]},
    )
    monkeypatch.setattr(resume_service, "stream_chat_tools", model)

    events = sse(client.post(base + "/chat/stream", json={"message": "帮我精简技能"}))
    kinds = [k for k, _ in events]
    assert kinds.count("tool_start") == 3 and kinds[-1] == "done"
    ends = [d for k, d in events if k == "tool_end"]
    assert [e["ok"] for e in ends] == [True, False, True]
    assert "read_resume" in json.loads(model.seen[2][-1]["content"])["problems"][0]
    proposal_event = next(d for k, d in events if k == "proposal")

    reply = client.get(base).json()["messages"][-1]
    assert reply["content"] == "我先读一下技能。"
    assert [t["state"] for t in reply["tools"]] == ["done", "error", "done"]
    assert reply["proposals"][0]["id"] == proposal_event["id"]

    applied = client.post(f"{base}/proposals/{proposal_event['id']}/apply", json={}).json()
    assert applied["resume_document"]["skills"] == ["Python", "SQL"]


def test_chat_falls_back_to_text_protocol_when_tools_are_refused(client, monkeypatch):
    base = targeted_session(client)

    async def refuse(messages, tools):
        raise ToolsUnsupported("HTTP 400")
        yield  # pragma: no cover

    async def legacy(messages):
        yield "先说说你的目标岗位。"

    monkeypatch.setattr(resume_service, "stream_chat_tools", refuse)
    monkeypatch.setattr(resume_service, "stream_chat", legacy)
    events = sse(client.post(base + "/chat/stream", json={"message": "帮我看看"}))
    assert events[0] == ("message_delta", {"content": "先说说你的目标岗位。"})
    messages = client.get(base).json()["messages"]
    assert [m["role"] for m in messages[-2:]] == ["user", "assistant"]
    assert messages[-1]["tools"] == []
