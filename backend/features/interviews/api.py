from fastapi import APIRouter, HTTPException

from .live import live
from .local_voice import close_worker
from .room import Command, commit, decide
from .session import Setup, history, init, load, remove, review, start
from .voice import speech, transcribe

__all__ = ["close_worker", "init", "router"]
router = APIRouter(prefix="/api/interviews", tags=["interviews"])
router.add_api_websocket_route("/{key}/live", live)
router.add_api_route("/speech", speech, methods=["POST"])
router.add_api_route("/transcribe", transcribe, methods=["POST"])


@router.get("")
async def sessions():
    return history()


@router.post("")
async def create(body: Setup):
    return await start(body)


@router.get("/{key}")
async def get(key: str):
    return load(key)


@router.delete("/{key}")
async def delete(key: str):
    remove(key)
    return {"ok": True}


@router.post("/{key}/turn")
async def turn(key: str, body: Command):
    return commit(key, body)


@router.post("/{key}/decide")
async def reply(key: str, version: int):
    return await decide(key, version)


@router.post("/{key}/review")
async def report(key: str):
    session = load(key)
    if not session["finished"]:
        raise HTTPException(409, "面试结束后可生成报告。")
    return await review(session)
