import ast
import operator
from decimal import Decimal, DivisionByZero, InvalidOperation

from easybiz.core.errors import DomainError

_BINOPS = {ast.Add: operator.add, ast.Sub: operator.sub, ast.Mult: operator.mul, ast.Div: operator.truediv}

_FUNCS = {"min", "max", "round"}


class FormulaError(DomainError):
    """A pay formula is invalid or cannot be evaluated (maps to its HTTP status via the handler)."""

    def __init__(self, message: str) -> None:
        super().__init__(message, 422)


def _dec(value) -> Decimal:
    if isinstance(value, Decimal):
        return value
    if isinstance(value, bool):  # guard: bools are ints, not valid pay values
        raise FormulaError("boolean is not a number")
    if isinstance(value, (int, float, str)):
        return Decimal(str(value))
    raise FormulaError(f"value is not a number: {value!r}")


def _eval_name(node, namespace: dict) -> Decimal:
    if node.id not in namespace:
        raise FormulaError(f"unknown name: {node.id}")
    return _dec(namespace[node.id])


def _eval_unaryop(node, namespace: dict) -> Decimal:
    if not isinstance(node.op, (ast.UAdd, ast.USub)):
        raise FormulaError(f"disallowed operator: {type(node.op).__name__}")
    value = _eval(node.operand, namespace)
    return value if isinstance(node.op, ast.UAdd) else -value


def _eval_binop(node, namespace: dict) -> Decimal:
    op = _BINOPS.get(type(node.op))
    if op is None:
        raise FormulaError(f"disallowed operator: {type(node.op).__name__}")
    try:
        return op(_eval(node.left, namespace), _eval(node.right, namespace))
    except (DivisionByZero, InvalidOperation) as exc:
        raise FormulaError("division by zero") from exc


def _eval_call(node, namespace: dict) -> Decimal:
    if not (isinstance(node.func, ast.Name) and node.func.id in _FUNCS):
        raise FormulaError("disallowed function call")
    if node.keywords:
        raise FormulaError(f"{node.func.id}() takes no keyword arguments")
    args = [_eval(a, namespace) for a in node.args]
    if node.func.id == "round":
        if len(args) not in (1, 2):
            raise FormulaError("round() takes 1 or 2 arguments")
        ndigits = int(args[1]) if len(args) == 2 else 0
        if not -28 <= ndigits <= 28:
            raise FormulaError("round() ndigits out of range")
        return _dec(round(args[0], ndigits))
    if not args:
        raise FormulaError(f"{node.func.id}() needs at least one argument")
    return min(args) if node.func.id == "min" else max(args)


_HANDLERS = {
    ast.Expression: lambda node, ns: _eval(node.body, ns),
    ast.Constant: lambda node, ns: _dec(node.value),
    ast.Name: _eval_name,
    ast.UnaryOp: _eval_unaryop,
    ast.BinOp: _eval_binop,
    ast.Call: _eval_call,
}


def _eval(node, namespace: dict) -> Decimal:
    handler = _HANDLERS.get(type(node))
    if handler is None:
        raise FormulaError(f"disallowed expression: {type(node).__name__}")
    return handler(node, namespace)


def evaluate(expr: str, namespace: dict) -> Decimal:
    """Evaluate a pay formula over ``namespace`` (Decimal values) — a safe whitelist, never ``eval``."""
    try:
        tree = ast.parse(expr, mode="eval")
    except SyntaxError as exc:
        raise FormulaError(f"invalid formula syntax: {expr!r}") from exc
    try:
        return _eval(tree, namespace)
    except FormulaError:
        raise
    except (ArithmeticError, ValueError, TypeError) as exc:
        # A non-numeric value (e.g. a string employee attribute) or an out-of-range
        # operation reached arithmetic — surface it as a FormulaError, never a raw crash.
        raise FormulaError(f"formula cannot be evaluated: {expr!r}") from exc


def variables(expr: str) -> set[str]:
    """The names a formula references (excluding the whitelisted functions)."""
    try:
        tree = ast.parse(expr, mode="eval")
    except SyntaxError as exc:
        raise FormulaError(f"invalid formula syntax: {expr!r}") from exc
    return {n.id for n in ast.walk(tree) if isinstance(n, ast.Name)} - _FUNCS


def topological_order(deps: dict[str, set[str]]) -> list[str]:
    """Order nodes so dependencies come first; raise FormulaError on a cycle. Edges point to
    prerequisites (``deps[a]`` = what ``a`` depends on); unknown deps are ignored (resolved elsewhere)."""
    nodes = list(deps)
    known = set(nodes)
    state: dict[str, int] = {}  # 0 = visiting, 1 = done
    order: list[str] = []

    def visit(node: str, stack: tuple[str, ...]) -> None:
        if state.get(node) == 1:
            return
        if state.get(node) == 0:
            cycle = " -> ".join(stack[stack.index(node):] + (node,))
            raise FormulaError(f"circular component reference: {cycle}")
        state[node] = 0
        for dep in deps.get(node, set()):
            if dep in known:
                visit(dep, stack + (node,))
        state[node] = 1
        order.append(node)

    for node in nodes:
        visit(node, ())
    return order
