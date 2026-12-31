from easybiz.core.numbering import service as numbering

_NUMBER_SEQUENCES = [
    {"doc_type": "journal", "format": "JV-{YYYY}-{SEQ}", "padding": 5, "reset_period": "yearly", "gapless": True},
]


def seed_defaults():
    """Idempotent defaults for a freshly enabled accounting tenant."""
    numbering.register_defaults(_NUMBER_SEQUENCES)
