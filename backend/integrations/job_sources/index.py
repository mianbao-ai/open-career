"""Personal, read-only local search of jobsearchradar's published data release.

See https://github.com/lijiaqi-AI-Product-Manager/job_radar/blob/main/docs/DATA-LICENSE.md
The source documents remain third-party content. Do not redistribute them.
"""

import base64
import gzip
import hashlib
import json
import lzma
import re
import sqlite3
import tempfile
from collections import Counter
from datetime import date, datetime, timedelta
from pathlib import Path
from urllib.request import Request, urlopen
from zoneinfo import ZoneInfo

from .catalog import CATALOG, direct
from .sources import UA, enrich

ROOT = Path("data/openjobs")
REPO = "lijiaqi-AI-Product-Manager/job_radar"
BASE = f"https://github.com/{REPO}/releases/download/data-latest/"
API = f"https://api.github.com/repos/{REPO}/releases/tags/data-latest"
CHINA = set(
    """北京 上海 深圳 杭州 全国 长春 成都 广州 合肥 重庆 天津 西安 武汉 南京 苏州 郑州 沈阳 青岛 太原 香港 德阳 昆明 长沙 济南 南通 宁波 石家庄 台州 无锡 福州 哈尔滨 贵阳 泉州 厦门 佛山 乌鲁木齐 兰州 大连 南昌 洛阳 常州 嘉兴 呼和浩特 连云港 廊坊 东莞 海口 乐山 镇江 银川 烟台 葫芦岛 南宁 金华 温州 宿迁 珠海 惠州 扬州 自贡 汉中 荆州 绍兴 三门峡 徐州 舟山 湖州 雄安新区 芜湖 中山 咸阳 莆田 临沂 盐城 焦作 盘锦 保定 泰州 桂林 九江 韶关 马鞍山 齐齐哈尔 沧州 邯郸 福清 唐山 南平 赣州 宁德 丽水 大同 潍坊 阳江 淄博 鞍山 广元 淮安 驻马店 株洲 东营 南安 柳州 湛江 榆林 泰安 威海 黄冈 益阳 武威 宝鸡 吉林 宜昌 绵阳 大庆 宜宾 西宁 承德 张家口 长治 滁州 宜春 龙岩 秦皇岛 东阳 海宁 包头 襄阳 阜阳 淮南 汕头 安庆 鹰潭 赣州 上饶 茂名 济宁 张家港 盐城 新乡 常德 江门 岳阳 北海 厦门 澳门 台北 高雄 三亚 珠海 昆山 义乌 拉萨 克拉玛依 唐山 赣州 安阳 洛阳 鄂尔多斯 吉安 汕尾 日照 桂林 吉林 扬州 江阴 黄石 绵阳 宿州 漳州 顺德 抚顺 韶关 佳木斯 赤峰 揭阳 汉中 鄂州 肇庆 南阳 张家界 保山 衡阳 晋中 秦皇岛 西双版纳 芜湖 乌鲁木齐市 河北 山西 辽宁 吉林 黑龙江 江苏 浙江 安徽 福建 江西 山东 河南 湖北 湖南 广东 海南 四川 贵州 云南 陕西 甘肃 青海 台湾 内蒙古 广西 西藏 宁夏 新疆 中国 中国大陆 国内""".split()
)
INDUSTRY = {"互联网大厂": "互联网", "AI 公司": "人工智能", "央国企": "综合"}
DEAD = re.compile(
    r"(?:报名|网申|投递|应聘|申请|招聘)(?:时间|日期)?(?:截止(?:时间|日期)?|截至|时间[为：:]?(?:自?即日起)?至|期至)[为至是：:\s]*(20\d\d)[年./-](\d{1,2})[月./-](\d{1,2})"
)


def closing(text):
    values = set()
    for x in DEAD.findall(re.sub(r"\s+", "", text)):
        try:
            values.add(date(*map(int, x)).isoformat())
        except ValueError:
            continue
    return next(iter(values)) if len(values) == 1 else ""


def safe_text(t):
    return re.sub(
        r"[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[a-zA-Z]{2,}|(?<!\d)1[3-9]\d{9}(?!\d)",
        "[联系方式见原文]",
        t or "",
    ).strip()


def verify(path, spec):
    if not path.is_file() or path.stat().st_size != spec["size"]:
        return False
    with path.open("rb") as file:
        return hashlib.file_digest(file, "sha256").hexdigest() == spec["sha256"]


def manifest(meta):
    m = json.loads(
        base64.b64decode(
            re.search(r"jobradar-snapshot:([A-Za-z0-9+/=]+)-->", meta["body"])[1],
            validate=True,
        )
    )
    if (
        m["version"] != 1
        or m["variants"]["text_stream"]["source_sha256"]
        != m["files"]["jd_text.db.gz"]["sha256"]
    ):
        raise ValueError("索引与正文版本不一致")
    return m


def prepare(offline=False):
    ROOT.mkdir(mode=0o700, parents=True, exist_ok=True)
    if offline:
        m = manifest(json.loads((ROOT / "release.json").read_text()))
    else:
        with urlopen(Request(API, headers={"User-Agent": UA}), timeout=35) as f:
            meta = json.loads(f.read(5_000_000))
        m = manifest(meta)
    files = {
        "jobs.db.gz": m["files"]["jobs.db.gz"],
        "jd_text.rows.jsonl.xz": m["variants"]["text_stream"],
    }
    # Stage both immutable assets before replacing the last successful pair.
    with tempfile.TemporaryDirectory(dir=ROOT) as tmp:
        tmp = Path(tmp)
        for name, spec in files.items():
            if verify(ROOT / name, spec):
                continue
            if offline or not re.fullmatch(
                r"[a-f0-9]{20}-" + re.escape(name), spec["asset"]
            ):
                raise ValueError("缺少完整的快照文件")
            if not 0 < spec["size"] <= 400_000_000:
                raise ValueError("数据包超过上限")
            with (
                urlopen(
                    Request(BASE + spec["asset"], headers={"User-Agent": UA}),
                    timeout=90,
                ) as f,
                (tmp / name).open("wb") as out,
            ):
                while block := f.read(1024 * 512):
                    out.write(block)
                    if out.tell() > spec["size"]:
                        raise ValueError("文件大小异常")
            if not verify(tmp / name, spec):
                raise ValueError("快照 SHA-256 校验失败")
        for path in tmp.iterdir():
            path.replace(ROOT / path.name)
        if not offline:
            (ROOT / "release.json").write_text(json.dumps(meta))
        with gzip.open(ROOT / "jobs.db.gz") as src, (tmp / "jobs.db").open("wb") as dst:
            while block := src.read(1048576):
                dst.write(block)
                if dst.tell() > 1_500_000_000:
                    raise ValueError("索引过大")
        (tmp / "jobs.db").replace(ROOT / "jobs.db")
    return m["generation"]


def texts(ids):
    # Only keep descriptions referenced by selected positions in the final database.
    with lzma.open(ROOT / "jd_text.rows.jsonl.xz", "rt", encoding="utf-8") as f:
        tag, version, n, m = json.loads(next(f))
        if (tag, version) != ("jobradar-text-stream", 1) or n > 1000000 or m > 2000000:
            raise ValueError("无法识别正文流")
        blocks = {}
        seen = 0
        for line in f:
            item = json.loads(line)
            if item[0] == "b":
                blocks[item[1]] = item[2]
            elif item[0] == "r":
                seen += 1
                if item[1] in ids:
                    parts = blocks[item[2]]
                    yield (
                        item[1],
                        safe_text("\n\n".join(v for v in parts if v)),
                        str(item[3] or "")[:10],
                    )
            elif item[0] == "end" and item[1:] == [len(blocks), seen] == [n, m]:
                return
        raise ValueError("职位正文流不完整")


def select(row, today):
    src = row["source_id"]
    title = row["title"].strip()
    if not direct(src, row["url"]) or not title:
        return
    if re.search(
        "招聘公告|储备简历|简历投递入口|人才库入库|人才储备库|招聘简章|测试岗位|测试职位|校招公告",
        title,
    ):
        return
    name, group = CATALOG[src]
    cities = [x for x in json.loads(row["cities"]) if x.rstrip("省市") in CHINA]
    if not cities:
        return
    pub = row["publish_at"] or ""
    end = row["apply_end"] or ""
    if end:
        try:
            end = date.fromisoformat(end).isoformat()
        except ValueError:
            end = ""
    if end and end < today.isoformat():
        return
    if end and end > (today + timedelta(days=730)).isoformat():
        end = ""
    if pub and (
        pub > today.isoformat()
        or (not end and pub < (today - timedelta(days=365)).isoformat())
    ):
        return
    if row["grad_year"] and row["grad_year"] < today.year:
        return
    if (
        not end
        and not pub
        and row["first_seen"][:10] < (today - timedelta(days=120)).isoformat()
    ):
        return
    j = enrich(
        {
            "title": title,
            "company": name,
            "group": group,
            "city": " / ".join(dict.fromkeys(cities)),
            "kind": {"campus": "校招", "intern": "实习", "social": "社招"}[
                row["recruit_type"]
            ],
            "url": row["url"],
            "department": row["department"] or "",
            "published": pub,
            "observed": row["last_seen"],
            "channel": src,
            "deadline": end,
            "deadlineSource": "索引投递结束字段" if end else "",
            "degree": row["degree_min"] or "",
            "year": str(row["grad_year"])[-2:] + "届" if row["grad_year"] else "",
            "batch": row["batch"] or "",
            "type": "央国企" if group == "央国企" else "",
            "industry": INDUSTRY[group],
        }
    )
    return j


def load(offline=False):
    generation = prepare(offline)
    today = datetime.now(ZoneInfo("Asia/Shanghai")).date()
    con = sqlite3.connect(f"file:{ROOT}/jobs.db?mode=ro&immutable=1", uri=True)
    con.row_factory = sqlite3.Row
    con.execute("PRAGMA trusted_schema=OFF")
    jobs = {}
    counts = Counter()
    try:
        query = (
            "select * from job where closed_at is null and miss_count=0 and last_seen>=? and source_id in ("
            + ",".join("?" for _ in CATALOG)
            + ")"
        )
        for row in con.execute(
            query, ((today - timedelta(days=2)).isoformat(), *CATALOG)
        ):
            counts[row["source_id"]] += 1
            if item := select(row, today):
                jobs[row["id"]] = item
    finally:
        con.close()
        (ROOT / "jobs.db").unlink(missing_ok=True)
    if not jobs:
        raise ValueError("未发现最近三日的匹配索引，保留本机已有结果")
    for key, text, obs in texts(jobs):
        j = jobs[key]
        j.update(description=text[:5500], bodyObserved=obs)
        end = closing(text)
        if (
            end
            and not j["deadline"]
            and end <= (today + timedelta(days=730)).isoformat()
        ):
            j.update(deadline=end, deadlineSource="正文明确截止日")
    final = []
    seen = set()
    for j in jobs.values():
        if j["deadline"] and j["deadline"] < today.isoformat():
            continue
        key = (
            j["company"],
            j["title"],
            j["department"],
            j["city"],
            j["kind"],
            j["description"][:250],
        )
        if key in seen:
            continue
        seen.add(key)
        final.append(j)
    print(
        "个人检索索引",
        generation,
        len(counts),
        "个渠道",
        sum(counts.values()),
        "条候选",
        len(final),
        "条入选",
        flush=True,
    )
    return (
        sorted(final, key=lambda j: j["published"], reverse=True),
        sum(counts.values()),
        sum(counts.values()),
    )
