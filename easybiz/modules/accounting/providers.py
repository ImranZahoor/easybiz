from __future__ import annotations

from uuid import UUID

from easybiz.core.contracts import LedgerPosting
from easybiz.core.kernel import capabilities
from easybiz.modules.accounting import posting


class LedgerPostingService:
    def post(self, event: str, payload: dict, *, actor_id: UUID) -> str | None:
        return posting.post(event, payload, actor_id=actor_id)


capabilities.register(LedgerPosting, LedgerPostingService(), "accounting", version="1.0.0")
