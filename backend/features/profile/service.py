"""A derived profile, not another copy of the user's resume."""

from features.matching.skills import keywords
from features.memory.projects import project_evidence


def _values(item):
    if isinstance(item, dict):
        return " ".join(
            _values(v) for k, v in item.items() if k not in {"id", "photo", "contactOrder"}
        )
    if isinstance(item, list):
        return "\n".join(map(_values, item))
    return str(item or "")


def candidate_profile(doc):
    # Target JD and vacancy metadata are not evidence of candidate experience.
    text = "\n".join(
        _values(doc[k]).strip() for k in doc["sectionOrder"]
        if doc.get(k) and k not in {"goal", "vacancy"}
    ).strip()
    return {"text": text, "skills": sorted(keywords(text)), "projects": project_evidence(doc)}
