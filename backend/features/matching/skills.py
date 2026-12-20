"""Deterministic skill extraction shared by vacancy indexing and candidate profiles."""

import re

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
