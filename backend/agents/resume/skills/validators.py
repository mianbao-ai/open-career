"""Checks a proposal must pass before the user sees it.

Each validator compares the document before and after a dry run of the
proposal and returns problems in plain Chinese, which go back to the model.
"""

import re
from typing import Any, Callable, Dict, Iterable, List

Validator = Callable[[Dict[str, Any], Dict[str, Any], List[Dict[str, Any]]], List[str]]

# Facts a rewrite may drop with its entry but must never alter.
PROTECTED_FIELDS = (
    "school", "major", "degree", "gpa", "advisor", "company", "organization",
    "role", "name", "title", "issuer", "startDate", "endDate", "date",
)
CONTACT_FIELDS = ("name", "phone", "email", "gender", "location")
ENTRY_SECTIONS = ("education", "experiences", "projects", "research", "awards", "volunteering")


def _text(value: Any) -> Iterable[str]:
    if isinstance(value, str):
        yield value
    elif isinstance(value, dict):
        for key, item in value.items():
            if key not in ("id", "photo"):
                yield from _text(item)
    elif isinstance(value, list):
        for item in value:
            yield from _text(item)


def _content_text(doc: Dict[str, Any]) -> str:
    keys = [k for k in doc if k not in ("goal", "vacancy", "templateId", "sectionOrder", "formatting", "version", "updatedAt")]
    return "\n".join(t for k in keys for t in _text(doc.get(k)))


def fact_integrity(before: Dict[str, Any], after: Dict[str, Any], patches: List[Dict[str, Any]]) -> List[str]:
    """Contacts, dates, schools, employers and titles stay exactly as they were."""
    problems = []
    for field in CONTACT_FIELDS:
        if (before.get("basics") or {}).get(field) != (after.get("basics") or {}).get(field):
            problems.append(f"不能修改联系信息 basics.{field}")
    for section in ENTRY_SECTIONS:
        kept = {item.get("id"): item for item in after.get(section) or [] if isinstance(item, dict) and item.get("id")}
        for item in before.get(section) or []:
            if not isinstance(item, dict) or item.get("id") not in kept:
                continue
            for field in PROTECTED_FIELDS:
                if field in item and kept[item["id"]].get(field) != item.get(field):
                    problems.append(f"不能修改 {section} 中「{item.get(field)}」的 {field}")
    return problems


def no_new_numbers(before: Dict[str, Any], after: Dict[str, Any], patches: List[Dict[str, Any]]) -> List[str]:
    """A compression may only reuse figures already in the resume."""
    known = set(re.findall(r"\d+(?:\.\d+)?", _content_text(before)))
    added = sorted(set(re.findall(r"\d+(?:\.\d+)?", _content_text(after))) - known)
    return [f"出现了简历中没有的数字：{'、'.join(added[:5])}，不能编造指标"] if added else []


def net_shrink(before: Dict[str, Any], after: Dict[str, Any], patches: List[Dict[str, Any]]) -> List[str]:
    """Compressing must leave less text on the page than before."""
    if len(_content_text(after)) >= len(_content_text(before)):
        return ["修改后内容没有变少，达不到压缩篇幅的目的"]
    return []


VALIDATORS: Dict[str, Validator] = {
    "fact_integrity": fact_integrity,
    "no_new_numbers": no_new_numbers,
    "net_shrink": net_shrink,
}
