from pydantic import BaseModel, Field

STAGES = ("待投递", "已投递", "笔试", "面试", "录用", "未通过", "已撤回")


class Tracking(BaseModel):
    saved: bool | None = None
    stage: str | None = None
    notes: str | None = Field(None, max_length=5000)
