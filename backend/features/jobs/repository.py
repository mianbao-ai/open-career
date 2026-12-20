"""Vacancy catalogue and full-text index. No subscription or applicant state."""

import hashlib

from fastapi import HTTPException

from core.clock import now
from features.matching.skills import keywords
from infrastructure.database import vacancies
from infrastructure.database.vacancies import connect

META = "company title city kind url degree salary deadline published industry department category".split()


def init():
    vacancies.DB.parent.mkdir(parents=True, exist_ok=True)
    with connect() as con:
        con.executescript("""
            PRAGMA journal_mode=WAL;
            CREATE TABLE IF NOT EXISTS jobs(
                rid INTEGER PRIMARY KEY, id TEXT UNIQUE NOT NULL, source TEXT, company TEXT, title TEXT, city TEXT,
                kind TEXT, url TEXT, degree TEXT, salary TEXT, deadline TEXT, published TEXT,
                industry TEXT, department TEXT, category TEXT, updated TEXT, added TEXT,
                keywords TEXT, active INTEGER DEFAULT 1,
                detailed INTEGER DEFAULT 0, has_body INTEGER
            );
            CREATE INDEX IF NOT EXISTS by_source ON jobs(source,active);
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
            f"SELECT j.rid,j.id,j.source,{','.join('j.' + field for field in META)},"
            "j.updated,j.added,j.keywords,j.active,j.detailed,j.has_body,t.description "
            "FROM jobs j JOIN job_text t ON j.rowid=t.rowid WHERE j.id=?",
            (id,),
        ).fetchone()
    if not row:
        raise HTTPException(404, "岗位不存在")
    return dict(row)
