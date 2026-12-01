from collections.abc import Iterable

from easybiz.core.api.types import Ref
from easybiz.core.users.models import User


def ref(obj) -> Ref:
    """An {id, label} reference to an in-schema object."""
    return Ref(id=str(obj.pk), label=obj.display_label)


def label_users(user_ids: Iterable) -> dict[str, str]:
    """Map user ids to display labels in one query; unknown ids are absent."""
    ids = {str(uid) for uid in user_ids}
    return {str(u.id): u.display_label for u in User.objects.filter(id__in=ids)}
