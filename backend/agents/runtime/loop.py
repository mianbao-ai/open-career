"""Run a model with tools until it answers, waits for the user or runs out of steps."""

import json
from typing import Any, AsyncIterator, Callable, Dict, List

from loguru import logger

from .events import Event, message_delta, tool_end, tool_start
from .tools import Tool, ToolInputError, ToolResult

# stream(messages, tool_schemas) yields {"type": "text"} and {"type": "tool_calls"} chunks.
ModelStream = Callable[[List[Dict[str, Any]], List[Dict[str, Any]]], AsyncIterator[Dict[str, Any]]]

STEP_LIMIT_NOTE = "（这一轮的步骤已达上限，先停在这里。你可以回复“继续”让我接着做。）"


def _parse_args(raw: str) -> Dict[str, Any]:
    try:
        args = json.loads(raw or "{}")
    except json.JSONDecodeError as exc:
        raise ToolInputError(f"参数不是合法 JSON：{exc.msg}") from exc
    if not isinstance(args, dict):
        raise ToolInputError("参数必须是 JSON 对象")
    return args


async def _call(tool: Tool | None, name: str, args: Dict[str, Any]) -> ToolResult:
    if tool is None:
        return ToolResult({"error": f"没有名为 {name} 的工具"}, "工具不存在", ok=False)
    try:
        return await tool.run(args)
    except ToolInputError as exc:
        return ToolResult({"error": str(exc)}, f"参数有误：{exc}", ok=False)
    except Exception:
        logger.exception("Tool {} failed", name)
        return ToolResult({"error": "工具内部出错，请换一种方式继续"}, "工具出错", ok=False)


async def run_agent(
    stream: ModelStream,
    messages: List[Dict[str, Any]],
    tools: List[Tool],
    max_steps: int = 6,
) -> AsyncIterator[Event]:
    """Yield stream events for one user turn. `messages` is extended in place."""
    by_name = {tool.name: tool for tool in tools}
    schemas = [tool.schema() for tool in tools]
    wrote_text = False
    for _ in range(max_steps):
        text = ""
        calls: List[Dict[str, Any]] = []
        async for chunk in stream(messages, schemas):
            if chunk["type"] == "text" and chunk["content"]:
                if not text and wrote_text:
                    yield message_delta("\n\n")
                text += chunk["content"]
                wrote_text = True
                yield message_delta(chunk["content"])
            elif chunk["type"] == "tool_calls":
                calls = chunk["calls"]
        if not calls:
            messages.append({"role": "assistant", "content": text})
            return
        messages.append({
            "role": "assistant",
            "content": text or None,
            "tool_calls": [
                {"id": c["id"], "type": "function", "function": {"name": c["name"], "arguments": c["arguments"] or "{}"}}
                for c in calls
            ],
        })
        ends_turn = False
        for call in calls:
            tool = by_name.get(call["name"])
            try:
                args = _parse_args(call["arguments"])
            except ToolInputError as exc:
                args, result = {}, ToolResult({"error": str(exc)}, "参数有误", ok=False)
            else:
                result = None
            yield tool_start(call["id"], call["name"], tool.title if tool else call["name"], args)
            if result is None:
                result = await _call(tool, call["name"], args)
            for event in result.events:
                yield event
            yield tool_end(call["id"], result.ok, result.summary)
            messages.append({
                "role": "tool",
                "tool_call_id": call["id"],
                "content": json.dumps(result.content, ensure_ascii=False),
            })
            ends_turn = ends_turn or result.ends_turn
        if ends_turn:
            return
    yield message_delta(("\n\n" if wrote_text else "") + STEP_LIMIT_NOTE)
