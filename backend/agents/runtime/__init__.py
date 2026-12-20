"""A small tool-calling runtime shared by Open Career agents.

The runtime never touches the database: features build the tools they own
and hand them in, so `agents` keeps depending on nothing in `features`.
"""

from .events import done, message_delta, tool_end, tool_start
from .loop import run_agent
from .tools import Tool, ToolInputError, ToolResult

__all__ = [
    "Tool",
    "ToolInputError",
    "ToolResult",
    "done",
    "message_delta",
    "run_agent",
    "tool_end",
    "tool_start",
]
