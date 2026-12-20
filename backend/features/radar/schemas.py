from typing import Literal

from pydantic import BaseModel, ConfigDict, Field


class Rule(BaseModel):
    model_config = ConfigDict(str_strip_whitespace=True, extra="forbid")
    name: str = Field(min_length=1, max_length=60)
    q: str = Field("", max_length=160, pattern=r"^[^\x00]*$")
    city: str = Field("", max_length=60)
    kind: Literal["", "校招", "社招", "实习"] = ""
    source: str = ""
    hours: Literal[1, 6, 12, 24] = 24
