"""Reusable vacancy filters for active searches and tracked historical jobs."""

from fastapi import HTTPException
from pydantic import BaseModel, Field

from core.clock import now


class JobQuery(BaseModel):
    q: str = Field("", max_length=160, pattern=r"^[^\x00]*$")
    city: str = Field("", max_length=60)
    kind: str = ""
    source: str = ""
    body: bool = False
    dated: bool = False


def matching_jobs(s: JobQuery, *, active=True):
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
    for col, val in (("kind", s.kind), ("source", s.source)):
        if val:
            where.append(col + "=?")
            params.append(val)
    if s.body:
        where.append("has_body=1")
    if s.dated:
        where.append("deadline!=''")
    if active:
        where.append("active=1 AND (deadline='' OR deadline>=?)")
        params.append(now()[:10])
    return " AND ".join(where) or "1", params
