"""Compose vacancy summaries, applicant state and optional inbox filters in one snapshot."""

from typing import Literal

from fastapi import APIRouter
from pydantic import Field

from features.jobs.queries import JobQuery, matching_jobs
from features.jobs.repository import META
from features.matching.skills import keywords
from features.radar import repository as radar
from infrastructure.database.vacancies import connect

router = APIRouter(tags=["jobs"])


class Search(JobQuery):
    mode: Literal["search", "saved", "applications"] = "search"
    stage: str = ""
    resume: str = Field("", max_length=100000)
    page: int = Field(1, ge=1, le=1000000)
    limit: int = Field(20, ge=1, le=100)
    radar_id: int | None = Field(None, gt=0)
    unread: bool = False


class Inbox(Search):
    mode: Literal["search"] = "search"
    dismissed: bool = False


@router.post("/api/jobs/search")
def search(s: Search):
    return _page(s, inbox=s.radar_id is not None)


@router.post("/api/radar/inbox")
def opportunities(s: Inbox):
    return _page(s, inbox=True, dismissed=s.dismissed)


def _page(s, *, inbox, dismissed=False):
    where, params = matching_jobs(s, active=s.mode == "search")
    if s.stage:
        where += " AND a.stage=?"
        params.append(s.stage)
    if s.mode == "saved":
        where += " AND a.saved=1"
    elif s.mode == "applications":
        where += " AND a.stage!=''"
    order = "coalesce(nullif(j.published,''),j.added) DESC"
    if s.mode == "applications":
        order = "a.tracked DESC"
    skills = keywords(s.resume)
    with connect() as con:
        con.execute("BEGIN")
        sql = " FROM jobs j LEFT JOIN applications a ON a.job_id=j.id "
        extra = ""
        if inbox:
            join, args = radar.inbox(con, s.radar_id, dismissed)
            sql += join
            params = [*args, *params]
            extra = ",inbox.unread,inbox.subscriptions"
            order = "inbox.discovered DESC, " + order
        sql += " WHERE " + where
        if inbox:
            counts = con.execute("SELECT count(*),coalesce(sum(inbox.unread),0)" + sql, params).fetchone()
            if s.unread:
                sql += " AND inbox.unread=1"
            total = counts[1] if s.unread else counts[0]
        else:
            total = con.execute("SELECT count(*)" + sql, params).fetchone()[0]
        score = "0"
        if skills:
            con.create_function("hits", 1, lambda v: len(skills.intersection(v.split())))
            score = "hits(j.keywords)"
            order = "hits DESC, " + order
        rows = con.execute(
            f"SELECT j.id,j.source,{','.join(META)},j.updated,coalesce(a.stage,'') AS stage,"
            f"coalesce(a.saved,0) AS saved,j.active,j.keywords,j.has_body,{score} AS hits"
            + extra + sql + f" ORDER BY {order}, j.rowid DESC LIMIT ? OFFSET ?",
            (*params, s.limit, (s.page - 1) * s.limit),
        )
        items = [dict(r, matched=sorted(skills.intersection(r["keywords"].split()))) for r in rows]
        count = con.execute("SELECT count(*) FROM jobs").fetchone()[0]
        result = dict(items=items, total=total, count=count, skills=sorted(skills))
        if inbox:
            result.update(all=counts[0], unread=counts[1])
        return result
