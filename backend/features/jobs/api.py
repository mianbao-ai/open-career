"""Listing imports and source operations."""

from fastapi import APIRouter, BackgroundTasks, HTTPException, UploadFile

from features.applications.repository import status as status_for_job
from features.applications.schemas import STAGES
from infrastructure.database.vacancies import connect
from . import feeds
from .imports import Listing, parse_file
from .repository import get_job, persist

router = APIRouter(prefix="/api/jobs", tags=["jobs"])


@router.post("/import")
def add(item: Listing):
    try:
        row = item.normalized()
    except ValueError as exc:
        raise HTTPException(422, str(exc)) from exc
    with connect() as con:
        key = persist(con, "manual", [row]).pop()
    return detail(key)


@router.post("/file")
def import_file(file: UploadFile):
    data = parse_file(file)
    with connect() as con:
        return {"received": len(persist(con, "manual", data))}


@router.get("/sources")
def status():
    with connect() as con:
        logs = [dict(r) for r in con.execute("SELECT * FROM syncs")]
    return {
        "sources": feeds.SOURCES,
        "stages": STAGES,
        "logs": logs,
        "running": feeds.running,
        "busy": feeds.lock.locked(),
    }


@router.post("/sync", status_code=202)
def sync(background: BackgroundTasks, source: str = "", full: bool = False):
    if source and source not in feeds.SOURCES:
        raise HTTPException(404, "未知来源")
    if not feeds.lock.acquire(False):
        raise HTTPException(409, "正在更新，请稍候")
    background.add_task(feeds.refresh_selected, source, full)
    return {"busy": True}


@router.get("/{id}")
def detail(id: str):
    return {**get_job(id), **status_for_job(id)}


@router.post("/{id}/read")
def read_source(id: str):
    job = get_job(id)
    if job["source"] not in feeds.DETAIL_SOURCES:
        raise HTTPException(400, "请查看原文")
    if not feeds.lock.acquire(False):
        raise HTTPException(409, "正在更新，请稍后读取")
    try:
        feeds.fetch_detail(job)
    except Exception as exc:
        raise HTTPException(502, "未读到正文，请打开原文查看") from exc
    finally:
        feeds.lock.release()
    return detail(id)
