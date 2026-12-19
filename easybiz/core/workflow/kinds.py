from easybiz.core.notifications.kinds import NotificationKind, register_kind

register_kind(
    NotificationKind(
        key="core.workflow.task_assigned",
        title_template="Approval needed: {{ request_type }}",
        label="Approval tasks",
        body_template="{{ number }} needs your approval ({{ step }}).",
        allowed_channels=frozenset({"in_app", "email"}),
        default_channels=frozenset({"in_app"}),
    )
)

register_kind(
    NotificationKind(
        key="core.workflow.decided",
        title_template="Request {{ status }}: {{ request_type }}",
        label="Approval outcomes",
        body_template="{{ number }} was {{ status }}.",
        allowed_channels=frozenset({"in_app", "email"}),
        default_channels=frozenset({"in_app"}),
    )
)
