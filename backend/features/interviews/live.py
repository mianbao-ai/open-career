"""Duplex audio for one active interview. Only the turn API commits answers."""

import asyncio
import json
import re
from dataclasses import dataclass, field

from fastapi import HTTPException, WebSocket, WebSocketDisconnect

from integrations.model_providers import providers

from . import session, voice

SECOND = 16_000 * 2  # mono PCM16
MAX_BYTES = 20_000_000


def phrases(text: str):
    """Deliver the first clause early, without cutting a decimal or an English word."""
    pending = ""
    for piece in re.split(r"(?<=[。！？；，!?;\n])|(?<=[.,])(?=\s)", text):
        pending += piece
        if len(pending.strip()) >= (35 if pending.isascii() else 10):
            yield pending.strip()
            pending = ""
    if pending.strip():
        yield pending.strip()


@dataclass
class Clip:
    id: int
    pcm: bytearray = field(default_factory=bytearray)
    total: int = 0
    preview_at: int = SECOND
    prefix: str = ""
    last: str = ""

    async def preview(self, socket, engine):
        # Decode only the unsettled tail. Settle an older prefix at a quiet
        # 100 ms interval so work per second stays bounded on long answers.
        settle = len(self.pcm) >= 10 * SECOND
        limit = len(self.pcm)
        if settle:

            def energy(i):
                samples = memoryview(self.pcm)[i : i + SECOND // 10].cast("h")
                return sum(x * x for x in samples)

            quiet = min(range(8 * SECOND, 10 * SECOND, SECOND // 10), key=energy)
            limit = quiet + SECOND // 20
        try:
            text = await voice.infer("stt", engine, bytes(self.pcm[:limit]))
        except HTTPException:
            # A failed preview must never consume audio or block the final result.
            return
        if not text:
            return
        partial = (self.prefix + text).strip()
        if settle:
            self.prefix = partial + " "
            del self.pcm[:limit]
        if partial != self.last:
            self.last = partial
            await socket.send_json({"type": "partial", "id": self.id, "text": partial})

    async def finish(self, socket, cfg):
        if self.prefix:
            tail = await voice.infer("stt", cfg["stt_engine"], bytes(self.pcm))
            text = (self.prefix + tail).strip()
        else:
            result = await voice.recognize(cfg, bytes(self.pcm))
            text = result["text"]
        await socket.send_json({"type": "final", "id": self.id, "text": text})


class LiveAudio:
    def __init__(self, socket: WebSocket, key: str):
        self.socket = socket
        self.key = key
        self.config = providers.settings()
        self.clip = None
        self.preview = None
        self.speaking = None
        self.jobs = {}

    def check(self):
        if not self.config.get("consent") or providers.settings() != self.config:
            raise HTTPException(403, "语音设置已变更，请重新连接。")
        if session.load(self.key)["finished"]:
            raise HTTPException(409, "面试已结束。")

    async def error(self, token, message):
        await self.socket.send_json({"type": "error", "id": token, "message": message})

    def launch(self, token, fn, *args):
        async def run():
            try:
                await fn(*args)
            except HTTPException as exc:
                await self.error(token, exc.detail)
            except (WebSocketDisconnect, OSError):
                pass
            except (TypeError, ValueError, RuntimeError):
                await self.error(token, "语音处理失败，请检查配置后重试。")

        def retire(task):
            # Cancellation may precede run() on a fast interrupt.
            if self.jobs.get(token) is task:
                del self.jobs[token]
                if self.speaking == token:
                    self.speaking = None

        task = asyncio.create_task(run())
        task.add_done_callback(retire)
        self.jobs[token] = task
        return task

    async def speak(self, token: int, text: str):
        for phrase in phrases(text):
            self.check()
            audio = await voice.synthesize(self.config, phrase)
            await self.socket.send_bytes(token.to_bytes(4, "big") + audio.body)
        await self.socket.send_json({"type": "done", "id": token})

    async def frame(self, data: bytes):
        clip = self.clip
        if clip is None:
            raise ValueError
        if not data or len(data) % 2 or clip.total + len(data) > MAX_BYTES:
            if self.preview:
                self.preview.cancel()
            self.clip = None
            await self.error(clip.id, "语音片段无效或过长，请分段回答。")
            return
        clip.pcm.extend(data)
        clip.total += len(data)
        if (
            self.config["stt_engine"] != "api"
            and clip.total >= clip.preview_at
            and (not self.preview or self.preview.done())
        ):
            clip.preview_at = clip.total + SECOND
            self.preview = self.launch(
                clip.id, clip.preview, self.socket, self.config["stt_engine"]
            )

    async def control(self, payload):
        if not isinstance(payload, dict):
            raise TypeError
        kind, token = payload.get("type"), payload.get("id")
        if type(token) is not int or not 0 <= token < 2**32:
            raise ValueError
        if kind == "stop":
            if token == self.speaking and token in self.jobs:
                self.jobs[token].cancel()
            return
        self.check()
        if kind == "end" and self.clip and token == self.clip.id:
            clip, self.clip = self.clip, None
            if self.preview:
                self.preview.cancel()
                await asyncio.gather(self.preview, return_exceptions=True)
                self.preview = None
            self.launch(token, clip.finish, self.socket, self.config)
            return
        if (
            token in self.jobs
            or len(self.jobs) >= 5
            or (self.clip and token == self.clip.id)
        ):
            await self.error(token, "语音请求重复或正在处理，请稍后重试。")
            return
        if kind == "start" and self.clip is None:
            self.clip = Clip(token)
        elif kind == "speak":
            text = payload.get("text")
            if not isinstance(text, str) or not text.strip() or len(text) > 1200:
                await self.error(token, "朗读文本无效或过长。")
                return
            if self.speaking in self.jobs:
                self.jobs[self.speaking].cancel()
            self.speaking = token
            self.launch(token, self.speak, token, text)
        else:
            await self.error(token, "语音指令与当前状态不符。")

    async def run(self):
        await self.socket.send_json({"type": "ready"})
        try:
            while True:
                msg = await self.socket.receive()
                if msg["type"] == "websocket.disconnect":
                    break
                if msg.get("bytes") is not None:
                    await self.frame(msg["bytes"])
                else:
                    await self.control(json.loads(msg["text"]))
        except WebSocketDisconnect:
            pass
        except (TypeError, ValueError, RecursionError, HTTPException):
            await self.socket.close(code=1008)
        finally:
            tasks = list(self.jobs.values())
            for task in tasks:
                task.cancel()
            await asyncio.gather(*tasks, return_exceptions=True)


async def live(socket: WebSocket, key: str):
    # The HTTP middleware does not cover WebSocket upgrades.
    host = socket.headers.get("host")
    scheme = "https" if socket.url.scheme == "wss" else "http"
    if not host or socket.headers.get("origin") != f"{scheme}://{host}":
        await socket.close(code=1008)
        return
    audio = LiveAudio(socket, key)
    try:
        audio.check()
        cfg = providers.public_config()
        if not cfg["stt_ready"] or not cfg["tts_ready"]:
            raise HTTPException(400)
    except HTTPException:
        await socket.close(code=1008)
        return
    await socket.accept()
    await audio.run()
