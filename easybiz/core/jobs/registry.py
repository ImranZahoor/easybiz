from collections.abc import Callable

_REGISTRY: dict[str, Callable] = {}


def register_job(job_type: str, fn: Callable) -> None:
    _REGISTRY[job_type] = fn


def get_job(job_type: str) -> Callable | None:
    return _REGISTRY.get(job_type)
