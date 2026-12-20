"""Shared public feed refresh. Callers hold the single workspace collection lock."""

from threading import Lock

from core.clock import now
from infrastructure.database.vacancies import connect
from integrations.job_sources import index, soe, sources
from .repository import persist

SOURCES = {"cn_index": "国内企业 · 公开索引", **soe.SOURCES, **sources.SOURCES}
DETAIL_SOURCES = {*soe.SOURCES, "campus", "intern"}
lock = Lock()
running = ""


def fetch_detail(job):
    with sources.client() as http:
        reader = sources.Reader(http)
        if job["source"] in soe.SOURCES:
            job.update(soe.detail(job, reader))
        else:
            job.update(sources.detail(job["url"], reader))
    with connect() as con:
        persist(con, job["source"], [job], detailed=True)


def refresh_selected(key: str, full: bool):
    # The request reserves the lock before acknowledging the background task.
    try:
        with sources.client() as http:
            reader = sources.Reader(http)
            for source in [key] if key else SOURCES:
                refresh(reader, source, full)
    finally:
        lock.release()


def refresh_one(source: str) -> str | None:
    if source not in SOURCES:
        return "来源已不可用"
    if not lock.acquire(False):
        return None
    try:
        with sources.client() as http:
            return refresh(sources.Reader(http), source)
    finally:
        lock.release()


def refresh(reader, source: str, full: bool = False) -> str:
    global running
    running = source
    received = 0
    error = ""
    try:
        complete = True
        if source == "cn_index":
            rows, _, _ = index.load()
            with connect() as con:
                old = con.execute(
                    "SELECT count(*) FROM jobs WHERE source=? AND active=1", (source,)
                ).fetchone()[0]
            if len(rows) < old * 0.6:
                raise ValueError("索引数量异常")
        elif source in soe.SOURCES:
            rows, cap, scanned = soe.collect(reader, source, full)
            complete = full and scanned >= cap
        else:
            rows, cap, scanned = reader.collect(source, full)
            if source in ("campus", "intern"):
                complete = full and scanned >= cap
        if not rows or not all(sources.valid(r["url"]) for r in rows):
            raise ValueError("未读到有效岗位")
        with connect() as con:
            received = len(persist(con, source, rows, complete=complete))
    except Exception as exc:  # Isolate failures per public feed.
        error = str(exc)[:150] or type(exc).__name__
    finally:
        running = ""
    with connect() as con:
        con.execute(
            "INSERT OR REPLACE INTO syncs VALUES(?,?,?,?)",
            (source, now(), received, error),
        )
    return error
