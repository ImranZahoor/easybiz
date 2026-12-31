from __future__ import annotations

from uuid import UUID


def post(event: str, payload: dict, *, actor_id: UUID) -> str | None:
    """Post a journal from an event via its PostingRule; see Task 7 for the full engine."""
    raise NotImplementedError("posting engine lands in Task 7")
