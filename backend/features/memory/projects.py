"""Extract local evidence from projects in an explicitly selected resume."""

from features.matching.skills import keywords


def project_evidence(doc):
    if "projects" not in doc.get("sectionOrder", []):
        return []
    evidence = []
    for project in doc.get("projects") or []:
        if not isinstance(project, dict):
            continue
        parts = []
        for key in ("name", "role", "techStack", "bullets"):
            value = project.get(key)
            parts.extend(value if isinstance(value, list) else [value])
        skills = sorted(keywords(" ".join(p for p in parts if isinstance(p, str))))
        if skills:
            evidence.append({"name": project.get("name") or "项目经历", "skills": skills})
    return evidence
