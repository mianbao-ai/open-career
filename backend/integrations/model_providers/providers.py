"""OpenAI-compatible services. Only the local server reads provider secrets."""

import json
import os
import tempfile
from pathlib import Path
from typing import Literal
from urllib.parse import urlsplit

import httpx
from fastapi import APIRouter, HTTPException
from pydantic import BaseModel, ConfigDict, Field

from . import voice_models

router = APIRouter(prefix="/api")
FILE = Path("data/providers.json")


class Config(BaseModel):
    model_config = ConfigDict(
        extra="forbid", str_strip_whitespace=True, str_max_length=2000
    )
    base: str = ""
    key: str = ""
    model: str = ""
    stt_engine: str = "api"
    tts_engine: str = "api"
    stt_base: str = ""
    stt_model: str = ""
    stt_key: str = ""
    tts_base: str = ""
    tts_model: str = ""
    tts_voice: str = ""
    tts_key: str = ""
    consent: bool = False
    clear: list[str] = Field(default_factory=list)


def current():
    if FILE.exists():
        return Config.model_validate_json(FILE.read_text(encoding="utf8"))
    return Config(
        **{
            field: os.getenv(
                ("AI_" if field in {"base", "key", "model", "consent"} else "")
                + field.upper(),
                "api" if field.endswith("_engine") else "",
            )
            for field in Config.model_fields
            if field != "clear" and field != "consent"
        },
        consent=os.getenv("AI_CONSENT", "").lower() in ("true", "1", "yes"),
    )


def settings():
    config = current()
    if not config.consent:
        return {k: "" for k in Config.model_fields}
    return config.model_dump()


@router.get("/settings")
def public_config():
    data = current().model_dump(exclude={"clear"})
    for key in ("key", "stt_key", "tts_key"):
        data[key + "_set"] = bool(data.pop(key))
    for kind in ("stt", "tts"):
        engine = data[kind + "_engine"]
        data[kind + "_ready"] = (
            bool(data[kind + "_base"] and data[kind + "_model"])
            if engine == "api"
            else voice_models.ready(kind, engine)
        )
    return data


def service_url(value: str) -> str:
    url = value.strip().rstrip("/")
    if url:
        try:
            parts = urlsplit(url)
            if (
                not parts.hostname
                or parts.scheme not in ("http", "https")
                or parts.username is not None
                or parts.query
                or parts.fragment
                or "\\" in url
                or any(c.isspace() or not c.isprintable() for c in url)
            ):
                raise ValueError
            _ = parts.port
        except ValueError:
            raise HTTPException(
                422, "请填写完整的模型服务地址，例如 http://localhost:11434/v1"
            )
    return url


class Discovery(BaseModel):
    model_config = ConfigDict(
        extra="forbid", str_strip_whitespace=True, str_max_length=2000
    )
    service: Literal["chat", "stt", "tts"]
    base: str
    key: str = ""
    use_saved_key: bool = False


@router.post("/settings/models")
async def discover(body: Discovery):
    base = service_url(body.base)
    if not base:
        raise HTTPException(422, "请先填写服务地址。")
    key = body.key
    if not key and body.use_saved_key:
        prefix = "" if body.service == "chat" else body.service + "_"
        saved = current()
        if base != service_url(getattr(saved, prefix + "base")):
            raise HTTPException(409, "服务地址已变更，请重新填写密钥。")
        key = getattr(saved, prefix + "key")
    headers = {"Authorization": "Bearer " + key} if key else {}
    try:
        async with httpx.AsyncClient(timeout=10, follow_redirects=False) as client:
            async with client.stream("GET", base + "/models", headers=headers) as res:
                if res.status_code in (401, 403):
                    raise HTTPException(502, "请检查 API 密钥和模型列表访问权限。")
                if res.status_code in (404, 405):
                    raise HTTPException(502, "服务不支持列出模型，请手动填写。")
                res.raise_for_status()
                raw = bytearray()
                async for chunk in res.aiter_bytes():
                    if len(raw) + len(chunk) > 4_000_000:
                        raise ValueError
                    raw.extend(chunk)
        data = json.loads(raw)
    except httpx.HTTPError as exc:
        raise HTTPException(502, "无法获取模型，请检查服务地址或手动填写。") from exc
    except (ValueError, RecursionError) as exc:
        raise HTTPException(502, "模型列表格式异常，请手动填写。") from exc
    if isinstance(data, dict):
        data = data.get("data", data.get("models"))
    if not isinstance(data, list):
        raise HTTPException(502, "未找到模型列表，请手动填写。")
    ids = {}
    for item in data:
        value = (item.get("id") or item.get("name")) if isinstance(item, dict) else item
        if (
            isinstance(value, str)
            and value.strip()
            and len(value) <= 2000
            and value.isprintable()
        ):
            ids[value.strip()] = None
    return {"models": list(ids)}


class Probe(BaseModel):
    model_config = ConfigDict(
        extra="forbid", str_strip_whitespace=True, str_max_length=2000
    )
    base: str
    key: str = ""
    model: str
    use_saved_key: bool = False


@router.post("/settings/test")
async def probe(body: Probe):
    """Send one tiny chat request so first-run setup knows the model answers."""
    base = service_url(body.base)
    if not base or not body.model:
        raise HTTPException(422, "请填写服务地址和模型名称。")
    key = body.key
    if not key and body.use_saved_key:
        saved = current()
        if base != service_url(saved.base):
            raise HTTPException(409, "服务地址已变更，请重新填写密钥。")
        key = saved.key
    headers = {"Authorization": "Bearer " + key} if key else {}
    payload = {
        "model": body.model,
        "messages": [{"role": "user", "content": "ping"}],
        "max_tokens": 1,
        "stream": False,
    }
    try:
        async with httpx.AsyncClient(timeout=30, follow_redirects=False) as client:
            res = await client.post(
                base + "/chat/completions", json=payload, headers=headers
            )
    except httpx.HTTPError as exc:
        raise HTTPException(502, "连接不上模型服务，请检查服务地址。") from exc
    if res.status_code in (401, 403):
        raise HTTPException(502, "API 密钥无效或没有权限。")
    if res.status_code == 404:
        raise HTTPException(502, "找不到这个模型或接口，请检查地址是否以 /v1 结尾。")
    if res.status_code != 200:
        raise HTTPException(
            502, f"模型服务返回 HTTP {res.status_code}，请检查模型名称。"
        )
    return {"ok": True}


@router.put("/settings")
def save(config: Config):
    for kind in ("stt", "tts"):
        engine = getattr(config, kind + "_engine")
        if engine != "api" and not voice_models.ready(kind, engine):
            raise HTTPException(422, "请先安装对应的本机语音模型。")
    prev = current()
    for prefix in ("", "stt_", "tts_"):
        name = prefix + "base"
        url = service_url(getattr(config, name))
        setattr(config, name, url)
        key = prefix + "key"
        if key in config.clear:
            setattr(config, key, "")
        elif not getattr(config, key) and url == getattr(prev, name):
            setattr(config, key, getattr(prev, key))
    with tempfile.NamedTemporaryFile(
        "w", dir=FILE.parent, delete=False, encoding="utf8"
    ) as tmp:
        tmp.write(config.model_dump_json(exclude={"clear"}))
    os.replace(tmp.name, FILE)
    return public_config()


async def stream_chat(messages, stream=True):
    cfg = settings()
    if not cfg["base"] or not cfg["model"]:
        raise ValueError("请在模型设置中填写对话服务并启用 AI。")
    headers = {"Authorization": "Bearer " + cfg["key"]} if cfg["key"] else {}
    body = {"model": cfg["model"], "messages": messages, "stream": stream}
    async with httpx.AsyncClient(timeout=120) as client:
        async with client.stream(
            "POST",
            cfg["base"].rstrip("/") + "/chat/completions",
            json=body,
            headers=headers,
        ) as res:
            if res.status_code != 200:
                raise ValueError(
                    f"对话服务返回 HTTP {res.status_code}，请检查地址、密钥和模型。"
                )
            if not stream or "application/json" in res.headers.get("content-type", ""):
                yield json.loads(await res.aread())["choices"][0]["message"]["content"]
                return
            received = False
            async for line in res.aiter_lines():
                if not line.startswith("data:"):
                    continue
                raw = line[5:].strip()
                if raw == "[DONE]":
                    break
                choices = json.loads(raw).get("choices")
                if choices and (text := choices[0].get("delta", {}).get("content")):
                    received = True
                    yield text
            if not received:
                raise ValueError("模型未返回内容，请检查是否支持流式对话。")


class ToolsUnsupported(Exception):
    """The configured chat service refused a request that carried tool definitions."""


# Services that refused tools once are not offered tools again until restart.
_NO_TOOLS: set[tuple[str, str]] = set()


def supports_tools() -> bool:
    cfg = settings()
    return (cfg["base"], cfg["model"]) not in _NO_TOOLS


def _merge_tool_delta(calls: dict, deltas) -> None:
    for delta in deltas or []:
        index = delta.get("index", len(calls))
        call = calls.setdefault(index, {"id": "", "name": "", "arguments": ""})
        call["id"] = delta.get("id") or call["id"]
        function = delta.get("function") or {}
        call["name"] += function.get("name") or ""
        call["arguments"] += function.get("arguments") or ""


async def stream_chat_tools(messages, tools):
    """Stream one OpenAI-compatible turn that may call tools.

    Yields {"type": "text", "content": str} while the model writes, then one
    {"type": "tool_calls", "calls": [{"id", "name", "arguments"}]} if it called
    any tool. Raises ToolsUnsupported when the service rejects tool definitions.
    """
    cfg = settings()
    if not cfg["base"] or not cfg["model"]:
        raise ValueError("请在模型设置中填写对话服务并启用 AI。")
    headers = {"Authorization": "Bearer " + cfg["key"]} if cfg["key"] else {}
    body = {"model": cfg["model"], "messages": messages, "stream": True, "tools": tools}
    calls: dict[int, dict] = {}
    async with httpx.AsyncClient(timeout=120) as client:
        async with client.stream(
            "POST",
            cfg["base"].rstrip("/") + "/chat/completions",
            json=body,
            headers=headers,
        ) as res:
            if res.status_code in (400, 404, 422, 501):
                _NO_TOOLS.add((cfg["base"], cfg["model"]))
                raise ToolsUnsupported(f"HTTP {res.status_code}")
            if res.status_code != 200:
                raise ValueError(
                    f"对话服务返回 HTTP {res.status_code}，请检查地址、密钥和模型。"
                )
            if "application/json" in res.headers.get("content-type", ""):
                message = json.loads(await res.aread())["choices"][0]["message"]
                if message.get("content"):
                    yield {"type": "text", "content": message["content"]}
                for index, call in enumerate(message.get("tool_calls") or []):
                    _merge_tool_delta(calls, [{**call, "index": index}])
            else:
                async for line in res.aiter_lines():
                    if not line.startswith("data:"):
                        continue
                    raw = line[5:].strip()
                    if raw == "[DONE]":
                        break
                    choices = json.loads(raw).get("choices")
                    if not choices:
                        continue
                    delta = choices[0].get("delta") or {}
                    if text := delta.get("content"):
                        yield {"type": "text", "content": text}
                    _merge_tool_delta(calls, delta.get("tool_calls"))
    if calls:
        yield {
            "type": "tool_calls",
            "calls": [
                {**call, "id": call["id"] or f"call_{index}"}
                for index, call in sorted(calls.items())
                if call["name"]
            ],
        }


async def complete(system: str, prompt: str) -> str:
    messages = [
        {"role": "system", "content": system},
        {"role": "user", "content": prompt},
    ]
    return "".join([text async for text in stream_chat(messages, stream=False)])
