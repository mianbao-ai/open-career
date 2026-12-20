"""Public listing metadata only. Never request login, private endpoints or applications."""

import html
import re
import time
from datetime import date
from urllib.parse import urlsplit
from urllib.robotparser import RobotFileParser

import httpx
from bs4 import BeautifulSoup

NK = "https://career.nankai.edu.cn"
GH = "https://boards-api.greenhouse.io"
LV = "https://api.lever.co"
UA = "JobRadarLocal/1.0 (personal vacancy index)"
BOARDS = {
    "riotgames": ("拳头游戏 Riot Games", "游戏"),
    "duolingo": ("多邻国 Duolingo", "教育科技"),
    "janestreet": ("Jane Street", "金融"),
    "jumptrading": ("Jump Trading", "金融"),
    "imc": ("IMC Trading", "金融"),
    "canonical": ("Canonical", "软件技术"),
    "okx": ("OKX", "金融科技"),
    "weride": ("文远知行 WeRide", "自动驾驶"),
}
SOURCES = {
    "campus": "南开大学 · 招聘信息",
    "intern": "南开大学 · 实习信息",
    **{k: v[0] for k, v in BOARDS.items()},
}
CITIES = dict(
    zip(
        "shanghai beijing tianjin shenzhen guangzhou suzhou hangzhou chengdu nanjing wuhan zhuhai chongqing xiamen qingdao changsha dongguan dalian ningbo shenyang hefei jinan kunming fuzhou taipei macau".split(),
        "上海 北京 天津 深圳 广州 苏州 杭州 成都 南京 武汉 珠海 重庆 厦门 青岛 长沙 东莞 大连 宁波 沈阳 合肥 济南 昆明 福州 台北 澳门".split(),
    )
)
CITIES.update(
    {"hong kong": "香港", "hongkong": "香港", "xi’an": "西安", "xi'an": "西安"}
)


def valid(url):
    try:
        p = urlsplit(url)
        return (
            p.scheme == "https"
            and p.hostname
            and "." in p.hostname
            and not p.username
            and not re.search(r"[\s\\]", url)
            and p.path not in ("", "/")
        )
    except ValueError:
        return False


def region(place):
    loc = [v for k, v in CITIES.items() if k in place.lower() or v in place]
    return " / ".join(dict.fromkeys(loc)) or (
        "中国" if re.search(r"\bChina\b|中国", place, re.IGNORECASE) else ""
    )


def enrich(j):
    title = j["title"]
    text = j["company"] + " " + title
    m = re.search(r"20(2[5-9]|3\d)\s*届|\b20(2[5-9])\b", title)
    j["year"] = j.get("year") or (
        next(x for x in m.groups() if x) + "届"
        if m
        and (
            "届" in m.group()
            or j["kind"] != "社招"
            and re.search(
                "graduate|intern|校园招聘|校招|应届|秋招|春招", title, re.IGNORECASE
            )
        )
        else ""
    )
    j["batch"] = j.get("batch") or next(
        (b for b in ["秋招补录", "春招", "秋招", "暑期实习", "日常实习"] if b in title),
        j["kind"],
    )
    j["category"] = next(
        (
            v
            for k, v in [
                (
                    "算法|机器学习|大模型|machine learning|research|\\bAI\\b",
                    "算法与研究",
                ),
                ("产品|product", "产品"),
                ("开发|工程师|engineer|技术|编程|软件|研发", "研发技术"),
                ("数据|data", "数据"),
                ("设计|design|artist|art ", "设计"),
                ("运营|operation", "运营"),
                ("营销|销售|市场|marketing|sales", "市场销售"),
                ("金融|投资|财务|交易|trad(er|ing)|quant", "金融财务"),
                ("管理|管培|人力", "综合管理"),
            ]
            if re.search(k, title, re.IGNORECASE)
        ),
        "其他",
    )
    j["industry"] = j.get("industry") or next(
        (
            v
            for k, v in [
                ("银行|证券|基金|保险|投资|期货|金融", "金融"),
                ("大学|教育|学校|中学", "教育"),
                ("医药|制药|生物|医院|医疗", "生物医药"),
                ("软件|信息技术|互联网|网络科技", "软件技术"),
                ("能源|电力|石油", "能源"),
                ("汽车|机械|工业|制造", "制造业"),
            ]
            if re.search(k, text)
        ),
        "",
    )
    for k in "type degree salary deadline description published apply experience size".split():
        j.setdefault(k, "")
    return j


def parse_nk(b, kind):
    for a in b.select('.title1 a[href^="/correcruit/content/id/"]'):
        li = a.find_parent("li")
        if (
            not re.fullmatch(r"/correcruit/content/id/\d+\.html", a["href"])
            or not li
            or not li.select_one(".company a")
        ):
            continue
        company = li.select_one(".company a").text.strip().strip("【】")
        parts = [
            s.strip()
            for s in li.select_one(".company")
            .get_text(strip=True)
            .split("】")[-1]
            .split("/")
            if s.strip()
        ]
        city = " / ".join(
            p.removesuffix("市").removesuffix("省")
            for p in parts
            if re.search(r"(市|省|自治区|特别行政区|全国|海外)$", p)
        )
        degree = next(
            (s for s in ["大专", "本科", "硕士", "博士"] if any(s in p for p in parts)),
            "",
        )
        day = (
            li.select_one(".year").text.strip().replace(".", "-")
            + "-"
            + li.select_one(".day").text.strip().zfill(2)
        )
        yield enrich(
            {
                "title": a.get_text(strip=True),
                "company": company,
                "kind": kind,
                "city": city,
                "degree": degree,
                "salary": next((p for p in parts if "元" in p), ""),
                "published": day,
                "url": NK + a["href"],
                "description": " / ".join(parts),
            }
        )


class Reader:
    def __init__(self, client):
        self.c = client
        self.rules = {}
        self.last = {}

    def read(self, url):
        host = urlsplit(url).netloc
        if host not in self.rules:
            x = self.c.get("https://" + host + "/robots.txt")
            policy = RobotFileParser()
            if x.status_code != 404:
                x.raise_for_status()
            policy.parse(x.text.splitlines() if x.status_code != 404 else [])
            self.rules[host] = policy
            self.last[host] = time.monotonic()
        policy = self.rules[host]
        if not policy.can_fetch(UA, url):
            raise ValueError("站点禁止访问")
        pause = max(
            3 if host == urlsplit(NK).netloc else 1.2, policy.crawl_delay(UA) or 0
        )
        time.sleep(max(0, self.last[host] + pause - time.monotonic()))
        self.last[host] = time.monotonic()
        r = self.c.get(url)
        r.raise_for_status()
        return r

    def collect(self, key, full):
        if key in ("campus", "intern"):
            prefix = NK + "/correcruit/index" + ("/type/2" if key == "intern" else "")
            rows = []
            for p in range(1, 51 if full else 4):
                r = self.read(prefix + ("/p/" + str(p) if p > 1 else "") + ".html")
                b = BeautifulSoup(r.content, "html.parser")
                batch = list(parse_nk(b, "实习" if key == "intern" else "校招"))
                if not batch:
                    raise ValueError("未找到公告，停止采集")
                if p == 1:
                    pages = max(
                        [
                            int(x.text)
                            for x in b.select('a[href*="/p/"]')
                            if x.text.strip().isdigit()
                        ]
                        + [1]
                    )
                    cap = pages * len(batch)
                rows.extend(batch)
                if p >= pages:
                    break
            return rows, cap, len(rows)
        lever = key == "weride"
        url = (
            LV + "/v0/postings/weride?mode=json"
            if lever
            else GH + "/v1/boards/" + key + "/jobs?content=true"
        )
        raw = self.read(url).json()
        data = raw if lever else raw["jobs"]
        rows = []
        for d in data:
            loc = (
                d["categories"].get("location", "") if lever else d["location"]["name"]
            )
            city = region(loc + " " + d["text"]) if lever else region(loc)
            link = d["hostedUrl"] if lever else d["absolute_url"]
            if not city or not valid(link):
                continue
            title = d["text"] if lever else d["title"]
            kind = (
                "实习"
                if re.search(r"\bintern(ship)?s?\b|实习", title, re.IGNORECASE)
                else "校招"
                if re.search(
                    "graduate|new grad|campus|university|校招|应届|early career",
                    title,
                    re.IGNORECASE,
                )
                else "社招"
            )
            body = (
                d.get("descriptionPlain", "")
                if lever
                else BeautifulSoup(
                    html.unescape(d.get("content") or ""), "html.parser"
                ).get_text(" ", strip=True)
            )
            rows.append(
                enrich(
                    {
                        "title": title,
                        "company": BOARDS[key][0],
                        "kind": kind,
                        "city": city,
                        "industry": BOARDS[key][1],
                        "url": link,
                        "published": (d.get("first_published") or "")[:10],
                        "description": body[:2600],
                        "apply": d.get("applyUrl", "") if lever else "",
                        "type": "外企/合资" if key not in ("weride", "okx") else "",
                    }
                )
            )
        return rows, len(rows), len(data)


def client():
    return httpx.Client(
        headers={"User-Agent": UA}, timeout=25, transport=httpx.HTTPTransport(retries=1)
    )


def detail(url, reader=None):
    if not re.fullmatch(re.escape(NK) + r"/correcruit/content/id/\d+\.html", url):
        raise ValueError("非高校公告")
    if reader is None:
        with client() as c:
            return detail(url, Reader(c))
    b = BeautifulSoup(reader.read(url).content, "html.parser")
    block = b.select_one(".zpnr")
    if not block:
        raise ValueError("未找到公开正文，请打开原文")
    body = block.get_text(" ", strip=True)
    intro = " ".join(x.get_text(" ", strip=True) for x in b.select(".zpxx"))
    link = re.search(r"职位投递网址链接[：:]\s*(https://[^\s，。]+)", intro)
    dates = set()
    for m in re.finditer(
        r"(?:截止(?:时间|日期)?[至为：:\s]*|报名时间[^。；]{0,40}?至)(20\d\d)[年./-](\d{1,2})[月./-](\d{1,2})",
        body,
    ):
        try:
            dates.add(date(*map(int, m.groups())).isoformat())
        except ValueError:
            pass
    # Keep recruiting facts, omit personal contact details from stored snippets.
    body = re.sub(
        r"[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[a-zA-Z]{2,}|(?<!\d)1[3-9]\d{9}(?!\d)",
        "[联系方式见原文]",
        body,
    )
    return {
        "description": body[:3500],
        "apply": link[1] if link and valid(link[1]) else "",
        "deadline": dates.pop() if len(dates) == 1 else "",
    }
