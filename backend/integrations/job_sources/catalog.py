"""Curated official vacancy channels in the jobsearchradar personal-search index."""

import re

GROUPS = {
    "互联网大厂": {
        "bytedance": "字节跳动",
        "alibaba": "阿里巴巴",
        "beisen-huolala": "货拉拉",
        "beisen-hellobike": "哈啰",
    },
    "AI 公司": {
        "beisen-sugon": "中科曙光",
        "beisen-ubtrobot": "优必选",
        "beisen-seyond": "图达通",
        "beisen-roborock": "石头科技",
        "beisen-iflytek": "科大讯飞",
        "beisen-mthreads": "摩尔线程",
        "beisen-intellif": "云天励飞",
        "beisen-kunlunxin1": "昆仑芯",
        "beisen-tsingmicro": "清微智能",
        "beisen-pudutech": "普渡机器人",
        "beisen-linkhou": "灵猴机器人",
        "beisen-ldrobot": "乐动机器人",
        "beisen-dmrobot": "戴盟机器人",
        "beisen-jaka": "节卡机器人",
        "beisen-siasun": "新松机器人",
    },
    "央国企": {
        "beisen-jxepdipowerchina": "中国电建江西院",
        "beisen-sph": "上海医药",
        "beisen-baicgroup": "北汽集团",
        "beisen-bhidi": "中国电建北京院",
        "beisen-weichai": "潍柴动力",
        "beisen-hdec": "中国电建华东院",
        "beisen-xiangyu": "象屿集团",
        "hotjob-124ff0": "中国铁建",
        "hotjob-f11c21": "中国中化",
        "hotjob-74bd36": "上海电气",
        "beisen-picc": "中国人保",
        "beisen-ccccltd": "中国交建",
        "beisen-chinalife": "中国人寿",
        "beisen-cntp": "中国太平",
        "beisen-sinotrans": "中国外运",
        "beisen-cmhk": "招商局集团",
        "beisen-genertec": "通用技术集团",
        "beisen-cnnc": "中核集团",
    },
}
CATALOG = {k: (name, g) for g, pool in GROUPS.items() for k, name in pool.items()}
HOTJOB = {
    "hotjob-124ff0": "wecruit.hotjob.cn/SU6125b2ce0dcad4106f124ff0",
    "hotjob-f11c21": "sinochem.hotjob.cn/SU610b91ee0dcad4106ff11c21",
    "hotjob-74bd36": "wecruit.hotjob.cn/SU60de8350bef57c519874bd36",
}


def direct(source, url):
    if source not in CATALOG or not url.startswith("https://"):
        return False
    path = url[8:]
    if source.startswith("beisen-"):
        return bool(
            re.fullmatch(
                re.escape(source[7:])
                + r"\.zhiye\.com/(campus|social|intern)/detail\?jobAdId=[0-9a-f-]{36}",
                path,
            )
        )
    if source in HOTJOB:
        return bool(
            re.fullmatch(
                re.escape(HOTJOB[source])
                + r"/pb/posDetail\.html\?postId=[a-f0-9]{24}&postType=[A-Za-z]+",
                path,
            )
        )
    patterns = {
        "alibaba": r"campus-talent\.alibaba\.com/campus/position/\d+",
        "bytedance": r"jobs\.bytedance\.com/campus/position/\d+/detail",
    }
    return bool(source in patterns and re.fullmatch(patterns[source], path))
