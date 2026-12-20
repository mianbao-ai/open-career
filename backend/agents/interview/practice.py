"""Offline interview prompts, evidence selection and feedback."""

import json
import re


def lines(text):
    return [
        s.strip(" •，、-1234567890.：")[:58]
        for s in re.split(r"[\n。；;]+", text)
        if len(s.strip()) >= 4 and not re.search(r"@|\d{11}", s)
    ]


def terms(text):
    """Compare Latin words and overlapping Chinese bigrams in one pass."""
    text = text.lower()
    return set(re.findall(r"[a-z][a-z0-9+#]+", text)) | set(
        re.findall(r"(?=([\u4e00-\u9fff]{2}))", text)
    )


def practice_questions(data):
    jd = lines(data.jd) or [data.jd[:58]]
    experience = lines(data.resume) or ["最相关的项目"]
    skills = terms(data.jd)
    highlight = max(experience, key=lambda s: len(terms(s) & skills))
    if data.language == "en":
        # Keep prompts speakable even when job and resume are written in Chinese.
        skills_en = sorted(
            set(re.findall(r"[a-zA-Z][a-zA-Z0-9+#]{1,}", data.jd)),
            key=lambda x: (-len(x), x),
        )
        experience_terms = terms(highlight)
        skill = next((s for s in skills_en if s.lower() in experience_terms), None)
        role = data.title if data.title.isascii() else "this position"
        focus = skill or "a skill required for this role"
        return [
            f"Please introduce yourself and explain why you are a good fit for {role}.",
            f"Tell me about a project on your resume where you used {focus}. What did you contribute?",
            "Which job requirement was the hardest to meet, and how did you prepare for it?",
            "How would you set your priorities in your first month on the job?",
            "How did you measure your project's success, and what would you change now?",
            "What collaboration challenges do you expect in this role?",
            "Tell me about a time you had to balance quality and a tight deadline.",
            "Which skill in the job description would you improve first? How would you track progress?",
        ][: data.count]
    return [
        f"请结合简历介绍自己，说明你为什么适合{data.company}的{data.title}岗位。",
        f"你的简历提到了「{highlight}」。请谈谈你个人的贡献和结果。",
        f"对于「{jd[0]}」这项岗位要求，你能举一个具体例子说明自己的准备吗？",
        f"如果入职后要负责「{jd[1 % len(jd)]}」，你会怎样安排第一个月的工作？",
        f"回顾「{highlight}」，你如何衡量效果？如果重来一次，会改变什么？",
        f"围绕「{jd[-1]}」，你预期会遇到什么协作难点？",
        f"{data.title}通常需要在时间与质量间取舍。请结合一次真实经历谈谈你的判断。",
        "对照这份 JD，你最想补齐哪项能力？你准备如何验证进步？",
    ][: data.count]


def context(data):
    return json.dumps(
        {k: data[k][:10000] for k in ("company", "title", "jd", "resume")},
        ensure_ascii=False,
    )


def local_report(session):
    answered = {t["index"] for t in session["turns"] if t["role"] == "candidate"}
    total = len(session["questions"])
    review = [str(i + 1) for i in range(total) if i not in answered]
    result = [f"共 {total} 题，记录到 {len(answered)} 题回答。"]
    if review:
        result.append("建议补练第 " + "、".join(review) + " 题。")
    for i in sorted(answered):
        answer = " ".join(
            t["text"]
            for t in session["turns"]
            if t["index"] == i and t["role"] == "candidate"
        )
        tip = (
            "复核数字的统计口径和基线，并区分团队成果与个人贡献。"
            if re.search(r"\d", answer)
            else "尝试用可核实的结果或反馈说明效果。"
        )
        result.append(f"第 {i + 1} 题 · {len(answer)} 字。{tip}")
    return "\n".join(result)
