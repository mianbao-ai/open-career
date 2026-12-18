"""Official SOE job listings: public HTML, robots-aware Reader, no login/API.

China Telecom robots.txt returns 404. Its publicly linked privacyPolicy page
currently returns the site's error page; the public list/detail HTML exposes no
anti-copy/crawling terms. We collect factual listing metadata and link back.
Guopin is deliberately excluded: its user agreement section 5 disallows reuse.
"""

import re
from urllib.parse import urlencode, urljoin, urlsplit

from bs4 import BeautifulSoup

from .index import closing, safe_text
from .sources import enrich

BASE = "https://job.chinatelecom.com.cn"
SOURCES = {
    "soe_telecom_campus": "中国电信 · 官方校园招聘",
    "soe_telecom_intern": "中国电信 · 官方实习招聘",
}
PATHS = {
    "soe_telecom_campus": ("campus", "校招"),
    "soe_telecom_intern": ("interns", "实习"),
}


def parse_list(markup, kind):
    b = BeautifulSoup(markup, "html.parser")
    rows = []
    for a in b.select('a[href*="webPosition210!getOnePosition?"]'):
        tr = a.find_parent("tr")
        cells = tr.find_all("td", recursive=False) if tr else []
        if len(cells) != 6:
            continue

        def full(cell):
            titled = cell.select_one("[title]")
            return (
                cell.get("title")
                or (titled.get("title") if titled else "")
                or cell.get_text(" ", strip=True)
            ).strip()

        title, category, company, count, city, published = [full(c) for c in cells]
        link = urljoin(BASE, a["href"])
        if (
            not link.startswith(
                BASE + "/wt/TELE/web/index/webPosition210!getOnePosition?postIdEnc="
            )
            or not title
            or not company
        ):
            continue
        # This site is the domestic China Telecom recruitment portal. Exclude
        # explicit overseas listings rather than relabeling their location.
        if re.search(
            "海外|境外|Hong Kong|Macao|Singapore|America|Europe|澳大利亚|新加坡|美国|欧洲|香港|澳门|台湾",
            city,
            re.IGNORECASE,
        ):
            continue
        rows.append(
            enrich(
                {
                    "title": title,
                    "company": company,
                    "city": city,
                    "kind": kind,
                    "type": "央国企",
                    "group": "央国企",
                    "industry": "通信",
                    "published": published,
                    "url": link,
                    "description": "职位类别：" + category + "；招聘人数：" + count,
                    "deadline": "",
                }
            )
        )
    total = re.search(r"共\s*(\d+)\s*条记录", b.get_text(" ", strip=True))
    form = b.select_one("form#pageform")
    params = (
        {
            x["name"]: x.get("value", "")
            for x in form.select("input[name]")
            if x.get("type") == "hidden"
        }
        if form
        else {}
    )
    next_a = next(
        (a for a in b.select("a[href]") if a.get_text(strip=True) == "下一页"), None
    )
    target = None
    if next_a:
        m = re.fullmatch(
            r"javascript:changePage\('([^']+)',(\d+),(\d+)\);", next_a["href"]
        )
        if m:
            # The exact public GET form's next-page action and hidden fields.
            params["pc.currentPage"] = m[2]
            params["pc.rowSize"] = m[3]
            candidate = urljoin(BASE, m[1])
            if (
                urlsplit(candidate).netloc == urlsplit(BASE).netloc
                and urlsplit(candidate).path
                == "/wt/TELE/web/index/webPosition210!getPostListByConditionShowPic"
            ):
                target = candidate + "&" + urlencode(params)
    return rows, int(total[1]) if total else len(rows), target


def _collect_telecom(reader, key, full=False):
    if key not in PATHS:
        raise ValueError("未知央国企来源")
    path, kind = PATHS[key]
    url = BASE + "/wt/TELE/web/index/" + path
    rows, seen, scanned, cap = [], set(), 0, 0
    for page in range(1, 501 if full else 4):
        markup = reader.read(url).content
        batch, cap, next_url = parse_list(markup, kind)
        if not batch and cap:
            raise ValueError("未找到具体岗位，停止采集")
        scanned += len(
            BeautifulSoup(markup, "html.parser").select(
                'a[href*="webPosition210!getOnePosition?"]'
            )
        )
        for row in batch:
            if row["url"] not in seen:
                seen.add(row["url"])
                rows.append(row)
        if not next_url or page * 10 >= cap:
            break
        if next_url == url:
            raise ValueError("分页未前进，停止采集")
        url = next_url
    return rows, cap, scanned


def parse_detail(markup, row):
    """Add a short public job excerpt and explicitly disclosed qualifications."""
    b = BeautifulSoup(markup, "html.parser")
    paragraphs = b.select(".position_content > p") or b.select(".right.r > div.box")
    text = "\n".join(p.get_text(" ", strip=True) for p in paragraphs)
    if text:
        row["description"] = safe_text(text)[:1500]
    for label in b.select(".position_basic_title"):
        if "学历" in "".join(label.get_text().split()):
            row["degree"] = (
                label.parent.get_text(" ", strip=True).split("：", 1)[-1].strip()
            )
    # Never infer a closing date from publication year or application schedules.
    if end := closing(text):
        row.update(deadline=end, deadlineSource="正文明确截止日")
    return enrich(row)


def collect(reader, key, full=False):
    rows, cap, scanned = _collect_telecom(reader, key, full)
    # A bounded sample adds qualification context without multiplying full-list
    # request volume by thousands. Every request still uses Reader.read.
    for row in rows[: 10 if full else 0]:
        parse_detail(reader.read(row["url"]).content, row)
    return rows, cap, scanned


def detail(row, reader):
    url = row["url"]
    if not url.startswith(
        BASE + "/wt/TELE/web/index/webPosition210!getOnePosition?postIdEnc="
    ):
        raise ValueError("非中国电信官方岗位链接")
    data = parse_detail(reader.read(url).content, dict(row))
    if len(data["description"]) < 30:
        raise ValueError("未获取到岗位正文")
    return {
        k: data.get(k, "")
        for k in ("description", "degree", "deadline", "deadlineSource")
    }
