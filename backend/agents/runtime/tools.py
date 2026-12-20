"""The contract between the runtime and the tools a feature provides."""

from dataclasses import dataclass, field
from typing import Any, Awaitable, Callable, Dict, List

from .events import Event


class ToolInputError(ValueError):
    """The model called a tool with arguments the tool cannot use.

    The message goes back to the model so it can correct itself.
    """


@dataclass
class ToolResult:
    content: Any
    """JSON-serializable result returned to the model."""
    summary: str
    """One short line for the user's tool card."""
    ok: bool = True
    ends_turn: bool = False
    """Stop the loop after this call, e.g. once a card waits for the user."""
    events: List[Event] = field(default_factory=list)
    """Extra stream events, such as a proposal or a question card."""


@dataclass(frozen=True)
class Tool:
    name: str
    title: str
    """What the card says while the tool runs, e.g. 读取简历."""
    description: str
    parameters: Dict[str, Any]
    run: Callable[[Dict[str, Any]], Awaitable[ToolResult]]

    def schema(self) -> Dict[str, Any]:
        return {
            "type": "function",
            "function": {
                "name": self.name,
                "description": self.description,
                "parameters": self.parameters,
            },
        }
