from easybiz.core.errors import DomainError
from easybiz.modules.payroll import formula
from easybiz.modules.payroll.enums import ComponentMethod
from easybiz.modules.payroll.models import PayComponent

# Names the formula namespace reserves (pay constants + the employee attributes the engine exposes).
# A component code may not collide with these, so formula names resolve unambiguously.
RESERVED_NAMES = {
    "divisor_days",
    "hours_per_day",
    "days_in_service",
    "grade",
    "worker_type",
    "work_province",
    "status",
}


class PayrollError(DomainError):
    """A payroll domain-rule violation (maps to its HTTP status via the API handler)."""

    def __init__(self, message: str, status: int = 422) -> None:
        super().__init__(message, status)


def component_deps(method: str, config: dict, codes: set[str]) -> set[str]:
    """The other component codes a component depends on (for cycle detection / ordering)."""
    if method == ComponentMethod.PERCENT:
        return set(config.get("of", [])) & codes
    if method == ComponentMethod.FORMULA:
        return formula.variables(config.get("formula", "")) & codes
    return set()


def validate_component(code: str, method: str, config: dict) -> None:
    """Reject a component whose code is reserved or whose dependencies form a cycle across components."""
    if code in RESERVED_NAMES:
        raise PayrollError(f"component code {code!r} is a reserved name")
    codes = set(PayComponent.objects.values_list("code", flat=True)) | {code}
    deps = {c.code: component_deps(c.method, c.config, codes) for c in PayComponent.objects.all()}
    deps[code] = component_deps(method, config, codes)
    formula.topological_order(deps)  # raises FormulaError on a cycle
