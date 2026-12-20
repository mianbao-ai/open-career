"""Stream events, in the {"event", "data"} shape the SSE endpoints already send."""

from typing import Any, Dict

Event = Dict[str, Any]


def message_delta(content: str) -> Event:
    return {"event": "message_delta", "data": {"content": content}}


def tool_start(call_id: str, name: str, title: str, args: Dict[str, Any]) -> Event:
    return {"event": "tool_start", "data": {"id": call_id, "name": name, "title": title, "args": args}}


def tool_end(call_id: str, ok: bool, summary: str) -> Event:
    return {"event": "tool_end", "data": {"id": call_id, "ok": ok, "summary": summary}}


def done() -> Event:
    return {"event": "done", "data": {}}
