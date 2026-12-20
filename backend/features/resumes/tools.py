"""Tools the resume agent may call. They read and validate this session's data.

Nothing here writes the resume: a proposal is stored as pending and only
changes the document when the user accepts it.
"""

from copy import deepcopy
from typing import Any, Awaitable, Callable, Dict, List, Optional

from agents.runtime import Tool, ToolInputError, ToolResult
from agents.resume.skills.validators import Validator

from .patching import ALLOWED_ROOTS, PatchError, apply_patches

READABLE = ("basics", "education", "experiences", "projects", "research", "awards", "skills",
            "selfEvaluation", "languages", "courses", "strengths", "volunteering", "interests",
            "industryExpertise", "custom")
SECTION_NAMES = {
    "basics": "基本信息", "education": "教育经历", "experiences": "工作/实习经历", "projects": "项目经历",
    "research": "科研经历", "awards": "获奖", "skills": "技能", "selfEvaluation": "自我评价",
    "languages": "语言", "courses": "课程", "strengths": "优势", "volunteering": "志愿经历",
    "interests": "兴趣", "industryExpertise": "行业经验", "custom": "自定义模块",
}
CONTENT_ROOTS = sorted(ALLOWED_ROOTS - {"templateId", "sectionOrder", "formatting"})

SaveProposal = Callable[[Dict[str, Any]], Awaitable[Dict[str, Any]]]
NormalizeQuestions = Callable[[Any], Optional[List[Dict[str, Any]]]]


def _section(doc: Dict[str, Any], key: str) -> Any:
    value = deepcopy(doc.get(key))
    if key == "basics" and isinstance(value, dict):
        value["photo"] = bool(value.get("photo"))
    return value


def check_proposal(
    document: Dict[str, Any],
    proposal: Dict[str, Any],
    allowed_roots: List[str],
    validators: List[Validator],
) -> List[str]:
    """Dry-run a proposal on a copy of the document and list every problem."""
    patches = proposal.get("patches")
    if not str(proposal.get("title") or "").strip():
        return ["缺少 title"]
    if not isinstance(patches, list) or not patches:
        return ["patches 不能为空"]
    problems = []
    for index, patch in enumerate(patches):
        if not isinstance(patch, dict):
            return [f"第 {index + 1} 处修改不是对象"]
        path = str(patch.get("path") or "")
        root = path.strip("/").split("/")[0]
        if root not in allowed_roots:
            problems.append(f"{path or '(空路径)'}：不允许修改 {root or '该位置'}")
        if patch.get("op") in ("replace", "remove") and patch.get("before") is None:
            problems.append(f"{path}：replace/remove 必须带 before，先用 read_resume 读取原文")
    if problems:
        return problems
    try:
        after = apply_patches(document, patches)
    except (PatchError, KeyError, IndexError, ValueError, TypeError) as exc:
        message = str(exc)
        if "stale" in message:
            message = "before 与当前简历不一致，请用 read_resume 重新读取后原样复制"
        return [f"无法应用：{message}"]
    for validator in validators:
        problems.extend(validator(document, after, patches))
    return problems


def build_resume_tools(
    document: Dict[str, Any],
    page_count: Optional[int],
    save_proposal: SaveProposal,
    normalize_questions: NormalizeQuestions,
    validators: List[Validator],
    allowed_roots: Optional[List[str]] = None,
) -> Dict[str, Tool]:
    roots = allowed_roots or CONTENT_ROOTS

    async def read_resume(args: Dict[str, Any]) -> ToolResult:
        sections = args.get("sections") or list(READABLE)
        if not isinstance(sections, list) or any(s not in READABLE for s in sections):
            raise ToolInputError(f"sections 只能取：{', '.join(READABLE)}")
        content = {key: _section(document, key) for key in sections if document.get(key) not in (None, [], "")}
        label = "全部内容" if len(sections) == len(READABLE) else "、".join(SECTION_NAMES[s] for s in sections)
        return ToolResult(content, f"读取了{label}")

    async def measure_pages(args: Dict[str, Any]) -> ToolResult:
        if page_count is None:
            return ToolResult({"pages": None, "note": "前端还没有测出页数"}, "暂时没有页数")
        return ToolResult(
            {"pages": page_count, "source": "前端按当前模板实测"},
            f"当前 {page_count} 页",
        )

    async def propose_patches(args: Dict[str, Any]) -> ToolResult:
        problems = check_proposal(document, args, roots, validators)
        if problems:
            return ToolResult(
                {"accepted": False, "problems": problems},
                f"校验未通过：{len(problems)} 个问题，正在修正",
                ok=False,
            )
        proposal = await save_proposal(args)
        count = len(proposal.get("patches") or [])
        return ToolResult(
            {"accepted": True, "note": "提案已展示给用户，等待用户确认"},
            f"提交了 {count} 处修改，等待你确认",
            ends_turn=True,
            events=[{"event": "proposal", "data": proposal}],
        )

    async def ask_user(args: Dict[str, Any]) -> ToolResult:
        questions = normalize_questions(args)
        if not questions:
            raise ToolInputError("每道题需要 title 和至少 2 个 options")
        return ToolResult(
            {"shown": True, "note": "选择题已展示，等待用户回答"},
            f"向你提了 {len(questions)} 个问题",
            ends_turn=True,
            events=[{"event": "question", "data": {"questions": questions}}],
        )

    patch_schema = {
        "type": "object",
        "properties": {
            "id": {"type": "string"},
            "op": {"type": "string", "enum": ["replace", "remove", "add"]},
            "path": {"type": "string", "description": "JSON Pointer，例如 /projects/0/bullets/1"},
            "before": {"description": "当前值，从 read_resume 原样复制；add 时省略"},
            "after": {"description": "replace 的新值"},
            "value": {"description": "add 的新值"},
        },
        "required": ["op", "path"],
    }
    return {
        "read_resume": Tool(
            "read_resume", "读取简历",
            "读取当前简历的指定模块，返回 JSON。修改前必须先读取。",
            {"type": "object", "properties": {"sections": {
                "type": "array", "items": {"type": "string", "enum": list(READABLE)},
                "description": "要读取的模块，省略则读取全部",
            }}},
            read_resume,
        ),
        "measure_pages": Tool(
            "measure_pages", "测量页数",
            "返回简历按当前模板排版后的页数。",
            {"type": "object", "properties": {}},
            measure_pages,
        ),
        "propose_patches": Tool(
            "propose_patches", "提交修改",
            "提交一组简历修改，经过自动校验后展示给用户确认。校验不通过会返回问题列表。",
            {
                "type": "object",
                "properties": {
                    "title": {"type": "string", "description": "一句话描述本次修改"},
                    "rationale": {"type": "string", "description": "为什么这样改"},
                    "patches": {"type": "array", "items": patch_schema},
                    "risk_notes": {"type": "array", "items": {"type": "string"}, "description": "需要用户核实的事项"},
                },
                "required": ["title", "rationale", "patches"],
            },
            propose_patches,
        ),
        "ask_user": Tool(
            "ask_user", "向你提问",
            "向用户展示 1–3 道选择题卡片，并结束本轮等待回答。",
            {
                "type": "object",
                "properties": {"questions": {"type": "array", "items": {
                    "type": "object",
                    "properties": {
                        "id": {"type": "string"},
                        "title": {"type": "string"},
                        "allow_other": {"type": "boolean"},
                        "options": {"type": "array", "items": {
                            "type": "object",
                            "properties": {
                                "id": {"type": "string"},
                                "label": {"type": "string"},
                                "description": {"type": "string"},
                                "recommended": {"type": "boolean"},
                            },
                            "required": ["label"],
                        }},
                    },
                    "required": ["title", "options"],
                }}},
                "required": ["questions"],
            },
            ask_user,
        ),
    }
