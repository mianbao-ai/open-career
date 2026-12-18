"""Indexed vacancy summaries, private notes and local keyword overlap."""

import hashlib
import re
import sqlite3
from contextlib import contextmanager
from datetime import datetime
from pathlib import Path
from typing import Literal
from zoneinfo import ZoneInfo

from fastapi import HTTPException
from pydantic import BaseModel, Field

DB = Path("data/jobs.sqlite")
STAGES = ("待投递", "已投递", "笔试", "面试", "录用", "未通过", "已撤回")
META = "company title city kind url degree salary deadline published industry department category".split()
SKILLS = """Python Java JavaScript TypeScript SQL Linux C++ C# Golang Go Rust C PHP Scala Kotlin Swift R MATLAB
MySQL PostgreSQL Redis Kafka Hadoop Spark Flink TensorFlow PyTorch CUDA Docker Kubernetes AWS
React Vue Angular Node.js Spring HTML CSS Git NLP LLM RAG AI Figma Sketch Photoshop Excel PowerPoint Tableau
人工智能 机器学习 深度学习 计算机视觉 自然语言处理 算法 推荐系统 数据结构 数据分析 数据库 数据仓库
数据挖掘 数据可视化 大模型 模型训练 模型推理 量化 统计学 分布式 高并发 云计算 网络安全
前端 后端 测试 嵌入式 单片机 自动化 机器人 机械设计 电气 通信工程 集成电路
项目管理 产品设计 产品经理 需求分析 用户研究 用户增长 交互设计 平面设计 视觉设计 用户体验
市场营销 品牌推广 内容运营 新媒体 电商 直播 文案 视频剪辑 销售 客户管理 商务拓展
供应链 物流 采购 财务 会计 审计 金融 风控 法务 人力资源 招聘 教育 教学 英语 日语""".split()
_BY_NAME = {name.lower(): name for name in SKILLS}
_PATTERN = re.compile(
    r"(?<![a-z0-9])(?:"
    + "|".join(re.escape(k) for k in _BY_NAME if k.isascii())
    + r")(?![a-z0-9+#])|"
    + "|".join(k for k in _BY_NAME if not k.isascii())
)


def keywords(text: str) -> set[str]:
    return {_BY_NAME[k] for k in _PATTERN.findall(text.lower())}


def now():
    return datetime.now(ZoneInfo("Asia/Shanghai")).isoformat(timespec="seconds")


@contextmanager
def connect():
    con = sqlite3.connect(DB, timeout=15)
    con.row_factory = sqlite3.Row
    try:
        with con:
            yield con
    finally:
        con.close()


def init():
    DB.parent.mkdir(parents=True, exist_ok=True)
    with connect() as con:
        con.executescript("""
            PRAGMA journal_mode=WAL;
            CREATE TABLE IF NOT EXISTS jobs(
                rid INTEGER PRIMARY KEY, id TEXT UNIQUE NOT NULL, source TEXT, company TEXT, title TEXT, city TEXT,
                kind TEXT, url TEXT, degree TEXT, salary TEXT, deadline TEXT, published TEXT,
                industry TEXT, department TEXT, category TEXT, updated TEXT, added TEXT,
                keywords TEXT, active INTEGER DEFAULT 1, saved INTEGER DEFAULT 0,
                stage TEXT DEFAULT '', notes TEXT DEFAULT '', tracked TEXT DEFAULT '',
                detailed INTEGER DEFAULT 0, has_body INTEGER
            );
            CREATE INDEX IF NOT EXISTS by_source ON jobs(source,active);
            CREATE INDEX IF NOT EXISTS by_saved ON jobs(saved);
            CREATE INDEX IF NOT EXISTS by_stage ON jobs(stage);
            CREATE INDEX IF NOT EXISTS by_kind ON jobs(kind);
            CREATE VIRTUAL TABLE IF NOT EXISTS job_text USING fts5(
                title, company, city, department, description, tokenize='trigram'
            );
            CREATE TABLE IF NOT EXISTS syncs(
                source TEXT PRIMARY KEY, finished TEXT, received INTEGER, error TEXT
            );
        """)


def persist(con, source, rows, *, complete=False, detailed=False):
    stamp = now()
    ids = set()
    for row in rows:
        identity = row.get("url") or "\n".join(
            row[k] for k in ("company", "title", "description")
        )
        # Keep user-provided descriptions independent of the next source refresh.
        key = hashlib.sha256(f"{source}:{identity}".encode()).hexdigest()[:24]
        if key in ids:
            continue
        ids.add(key)
        body = row.get("description") or ""
        old = con.execute(
            """SELECT j.rowid AS rid, j.detailed, j.title, j.company, j.city,
                      j.department, j.keywords, t.description
               FROM jobs j JOIN job_text t ON t.rowid=j.rowid WHERE j.id=?""",
            (key,),
        ).fetchone()
        if old and old["detailed"] and not detailed and source != "manual":
            con.execute("UPDATE jobs SET active=1, updated=? WHERE id=?", (stamp, key))
            continue
        fields = {k: str(row.get(k) or "") for k in META}
        # Avoid rewriting the FTS index and rescanning the full JD on every refresh.
        unchanged = (
            old
            and old["description"] == body
            and all(
                old[k] == fields[k] for k in ("title", "company", "city", "department")
            )
        )
        tags = (
            old["keywords"]
            if unchanged
            else " ".join(sorted(keywords(fields["title"] + " " + body)))
        )
        fields.update(
            updated=stamp,
            keywords=tags,
            detailed=int(detailed),
            has_body=len(body) >= 30,
        )
        if old:
            rid = old["rid"]
            updates = ",".join(k + "=?" for k in fields)
            con.execute(
                f"UPDATE jobs SET active=1,{updates} WHERE rowid=?",
                (*fields.values(), rid),
            )
            if unchanged:
                continue
            con.execute("DELETE FROM job_text WHERE rowid=?", (rid,))
        else:
            con.execute(
                f"INSERT INTO jobs(id,source,added,{','.join(fields)}) VALUES(?,?,?,{','.join('?' for _ in fields)})",
                (key, source, stamp, *fields.values()),
            )
            rid = con.execute("SELECT last_insert_rowid()").fetchone()[0]
        con.execute(
            "INSERT INTO job_text(rowid,title,company,city,department,description) VALUES(?,?,?,?,?,?)",
            (
                rid,
                fields["title"],
                fields["company"],
                fields["city"],
                fields["department"],
                body,
            ),
        )
    if complete and ids:
        stale = [
            (r[0],)
            for r in con.execute(
                "SELECT id FROM jobs WHERE source=? AND active=1", (source,)
            )
            if r[0] not in ids
        ]
        con.executemany("UPDATE jobs SET active=0 WHERE id=?", stale)
    return ids


def get_job(id: str):
    with connect() as con:
        row = con.execute(
            "SELECT j.*, t.description FROM jobs j JOIN job_text t ON j.rowid=t.rowid WHERE j.id=?",
            (id,),
        ).fetchone()
    if not row:
        raise HTTPException(404, "岗位不存在")
    return dict(row)


class Search(BaseModel):
    q: str = Field("", max_length=160, pattern=r"^[^\x00]*$")
    city: str = Field("", max_length=60)
    kind: str = ""
    stage: str = ""
    source: str = ""
    mode: Literal["search", "saved", "applications"] = "search"
    resume: str = Field("", max_length=100000)
    page: int = Field(1, ge=1, le=1000000)
    limit: int = Field(20, ge=1, le=100)
    body: bool = False
    dated: bool = False


def search(s: Search):
    terms = s.q.split()
    if len(terms) > 12:
        raise HTTPException(422, "一次最多搜索 12 个关键词")
    indexed = [x for x in terms if len(x) >= 3]
    where, params = [], []
    if indexed:
        where.append("j.rowid IN (SELECT rowid FROM job_text WHERE job_text MATCH ?)")
        params.append(" AND ".join('"' + x.replace('"', '""') + '"' for x in indexed))
    # SQLite trigrams do not index short city names or two-character Chinese terms.
    short = [x for x in terms if len(x) < 3]
    if short:
        checks = " AND ".join(
            "instr(lower(title || ' ' || company || ' ' || city || ' ' || department || ' ' || description),?)"
            for _ in short
        )
        where.append(f"j.rowid IN (SELECT rowid FROM job_text WHERE {checks})")
        params.extend(x.lower() for x in short)
    if s.city.strip():
        where.append("instr(lower(city),?)")
        params.append(s.city.strip().lower())
    for col, val in (("kind", s.kind), ("source", s.source), ("stage", s.stage)):
        if val:
            where.append(col + "=?")
            params.append(val)
    if s.body:
        where.append("has_body=1")
    if s.dated:
        where.append("deadline!=''")
    if s.mode == "search":
        where.append("active=1 AND (deadline='' OR deadline>=?)")
        params.append(now()[:10])
    elif s.mode == "saved":
        where.append("saved=1")
    else:
        where.append("stage!=''")
    sql = " FROM jobs j WHERE " + " AND ".join(where)
    skills = keywords(s.resume)
    order = (
        "tracked DESC"
        if s.mode == "applications"
        else "coalesce(nullif(published,''),added) DESC"
    )
    with connect() as con:
        con.execute("BEGIN")
        total = con.execute("SELECT count(*)" + sql, params).fetchone()[0]
        score = "0"
        if skills:
            con.create_function(
                "hits", 1, lambda v: len(skills.intersection(v.split()))
            )
            score = "hits(keywords)"
            order = "hits DESC, " + order
        rows = con.execute(
            f"SELECT id,source,{','.join(META)},updated,stage,saved,active,keywords,has_body,{score} AS hits"
            + sql
            + f" ORDER BY {order}, j.rowid DESC LIMIT ? OFFSET ?",
            (*params, s.limit, (s.page - 1) * s.limit),
        )
        items = [
            dict(r, matched=sorted(skills.intersection(r["keywords"].split())))
            for r in rows
        ]
        count = con.execute("SELECT count(*) FROM jobs").fetchone()[0]
        return {
            "items": items,
            "total": total,
            "count": count,
            "skills": sorted(skills),
        }
