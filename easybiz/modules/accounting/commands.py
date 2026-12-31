"""Write entry-points for accounting; the event posting engine lives in `posting`."""

from easybiz.modules.accounting.posting import post, replay  # noqa: F401 (re-export)
