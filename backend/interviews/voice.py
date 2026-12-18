"""Separate OpenAI-compatible audio services. Never persist or log microphone data."""

import io
import wave

import httpx
from fastapi import HTTPException, Request, Response
from pydantic import BaseModel, Field

from providers import settings


async def audio_request(service, path, **fields):
    cfg = settings()
    base = cfg.get(service + "_base", "").rstrip("/")
    key = cfg.get(service + "_key", "")
    if not base or not cfg.get(service + "_model"):
        raise HTTPException(400, f"请先在设置中配置 {service.upper()} 服务")
    headers = {"Authorization": "Bearer " + key} if key else {}
    try:
        async with httpx.AsyncClient(timeout=35) as client:
            result = await client.post(
                f"{base}/audio/{path}", headers=headers, **fields
            )
            result.raise_for_status()
            return result
    except httpx.HTTPError as exc:
        raise HTTPException(
            502, f"{service.upper()} 请求失败，请检查服务地址、模型和密钥。"
        ) from exc


async def transcribe(request: Request):
    data = bytearray()
    async for chunk in request.stream():
        data.extend(chunk)
        if len(data) > 20_000_000:
            raise HTTPException(413, "语音过长，请分段回答。")
    if not data or len(data) % 2:
        raise HTTPException(400, "录音无效")
    wav = io.BytesIO()
    with wave.open(wav, "wb") as out:
        out.setparams((1, 2, 16000, 0, "NONE", "NONE"))
        out.writeframes(data)
    result = await audio_request(
        "stt",
        "transcriptions",
        files={"file": ("answer.wav", wav.getvalue(), "audio/wav")},
        data={"model": settings().get("stt_model"), "response_format": "json"},
    )
    try:
        text = result.json()["text"].strip()
    except (ValueError, AttributeError, KeyError, TypeError):
        text = ""
    if not text:
        raise HTTPException(502, "没有识别到回答，请再说一遍。")
    return {"text": text}


class Speech(BaseModel):
    text: str = Field(min_length=1, max_length=1200)


async def speech(body: Speech):
    cfg = settings()
    result = await audio_request(
        "tts",
        "speech",
        json={
            "model": cfg.get("tts_model"),
            "input": body.text,
            "voice": cfg.get("tts_voice") or "alloy",
            "response_format": "mp3",
        },
    )
    return Response(
        content=result.content,
        media_type="audio/mpeg",
        headers={"Cache-Control": "no-store"},
    )
