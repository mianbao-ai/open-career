"""Local job discovery and application tracking."""

import csv
import io
from datetime import date
from threading import Lock
from zipfile import ZipFile

from fastapi import APIRouter, BackgroundTasks, HTTPException, UploadFile
from openpyxl import load_workbook
from pydantic import BaseModel, ConfigDict, Field

from .collectors import index, soe, sources
from .store import STAGES, connect, get_job, init, now, persist, search

__all__ = ["get_job", "init", "router"]
router = APIRouter(prefix="/api/jobs", tags=["jobs"])
router.post("/search")(search)
SOURCES = {"cn_index": "国内企业 · 公开索引", **soe.SOURCES, **sources.SOURCES}
_sync = Lock()
_running = ""


class Listing(BaseModel):
    model_config = ConfigDict(str_strip_whitespace=True, str_max_length=500)
    company: str = Field(min_length=1, max_length=150)
    title: str = Field(min_length=1, max_length=240)
    description: str = Field(default="", max_length=30000)
    url: str = Field(default="", max_length=3000)
    city: str = ""
    kind: str = "社招"
    deadline: str = ""
    salary: str = ""
    degree: str = ""
    industry: str = ""

    def normalized(self):
        row = self.model_dump()
        if self.url and not sources.valid(self.url):
            raise ValueError("请使用具体的 HTTPS 岗位链接")
        if not self.description and not self.url:
            raise ValueError("请提供 JD 或岗位原文链接")
        if self.kind not in {"实习", "校招", "社招"}:
            raise ValueError("类型可填实习、校招或社招")
        if self.deadline:
            row["deadline"] = date.fromisoformat(self.deadline[:10]).isoformat()
        return sources.enrich(row)


@router.post("/import")
def add(item: Listing):
    try:
        row = item.normalized()
    except ValueError as exc:
        raise HTTPException(422, str(exc)) from exc
    with connect() as con:
        key = persist(con, "manual", [row]).pop()
    return get_job(key)


HEADERS = {
    "企业名称": "company",
    "公司": "company",
    "招聘岗位": "title",
    "岗位": "title",
    "岗位链接": "url",
    "类型": "kind",
    "工作地区": "city",
    "城市": "city",
    "薪资": "salary",
    "学历": "degree",
    "截止日期": "deadline",
    "行业": "industry",
    "描述": "description",
    "JD": "description",
}


@router.post("/file")
def import_file(file: UploadFile):
    raw = file.file.read(5_000_001)
    if len(raw) > 5_000_000:
        raise HTTPException(413, "文件不能超过 5 MB")
    workbook = None
    line = 1
    try:
        if (file.filename or "").lower().endswith(".xlsx"):
            with ZipFile(io.BytesIO(raw)) as archive:
                if sum(i.file_size for i in archive.infolist()) > 32_000_000:
                    raise ValueError("文件过大")
            workbook = load_workbook(io.BytesIO(raw), read_only=True, data_only=True)
            rows = workbook.active.iter_rows(values_only=True, max_col=40)
        else:
            rows = csv.reader(io.StringIO(raw.decode("utf-8-sig")))
        labels = [str(name).strip() for name in next(rows)]
        keys = [HEADERS.get(name, name) for name in labels]
        data = []
        for line, values in enumerate(rows, 2):
            if line > 2001:
                raise HTTPException(413, "一次最多导入 2,000 行")
            cells = {
                k: str(v).strip()
                for k, v in zip(keys, values)
                if v is not None and str(v).strip()
            }
            if cells:
                data.append(Listing(**cells).normalized())
        if not data:
            raise HTTPException(422, "未找到岗位记录")
    except HTTPException:
        raise
    except Exception as exc:
        raise HTTPException(
            422, f"请检查文件格式和第 {line} 行的企业、岗位、JD 或 HTTPS 链接"
        ) from exc
    finally:
        if workbook:
            workbook.close()
    with connect() as con:
        return {"received": len(persist(con, "manual", data))}


@router.get("/sources")
def status():
    with connect() as con:
        logs = [dict(r) for r in con.execute("SELECT * FROM syncs")]
    return {
        "sources": SOURCES,
        "stages": STAGES,
        "logs": logs,
        "running": _running,
        "busy": _sync.locked(),
    }


def _refresh(key: str, full: bool):
    global _running
    try:
        with sources.client() as http:
            reader = sources.Reader(http)
            for source in [key] if key else SOURCES:
                _running = source
                received = 0
                error = ""
                try:
                    complete = True
                    if source == "cn_index":
                        rows, _, _ = index.load()
                        with connect() as con:
                            old = con.execute(
                                "SELECT count(*) FROM jobs WHERE source=? AND active=1",
                                (source,),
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
                except Exception as exc:  # noqa: BLE001 - isolate failures per public feed
                    error = str(exc)[:150] or type(exc).__name__
                with connect() as con:
                    con.execute(
                        "INSERT OR REPLACE INTO syncs VALUES(?,?,?,?)",
                        (source, now(), received, error),
                    )
    finally:
        _running = ""
        _sync.release()


@router.post("/sync", status_code=202)
def sync(background: BackgroundTasks, source: str = "", full: bool = False):
    if source and source not in SOURCES:
        raise HTTPException(404, "未知来源")
    if not _sync.acquire(False):
        raise HTTPException(409, "正在更新，请稍候")
    background.add_task(_refresh, source, full)
    return {"busy": True}


@router.get("/{id}")
def detail(id: str):
    return get_job(id)


@router.post("/{id}/read")
def read_source(id: str):
    job = get_job(id)
    if job["source"] not in (*soe.SOURCES, "campus", "intern"):
        raise HTTPException(400, "请查看原文")
    if not _sync.acquire(False):
        raise HTTPException(409, "正在更新，请稍后读取")
    try:
        with sources.client() as http:
            reader = sources.Reader(http)
            if job["source"] in soe.SOURCES:
                job.update(soe.detail(job, reader))
            else:
                job.update(sources.detail(job["url"], reader))
        with connect() as con:
            persist(con, job["source"], [job], detailed=True)
        return get_job(id)
    except Exception as exc:
        raise HTTPException(502, "未读到正文，请打开原文查看") from exc
    finally:
        _sync.release()


class Tracking(BaseModel):
    saved: bool | None = None
    stage: str | None = None
    notes: str | None = Field(None, max_length=5000)


@router.patch("/{id}")
def track(id: str, patch: Tracking):
    fields = patch.model_dump(exclude_none=True)
    if not fields or (patch.stage and patch.stage not in STAGES):
        raise HTTPException(422, "请选择投递状态")
    if patch.stage is not None or patch.notes is not None:
        fields["tracked"] = now()
    assignments = ", ".join(k + "=?" for k in fields)
    with connect() as con:
        con.execute(f"UPDATE jobs SET {assignments} WHERE id=?", (*fields.values(), id))
    return get_job(id)
