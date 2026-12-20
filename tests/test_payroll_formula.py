from decimal import Decimal

import pytest

from easybiz.modules.payroll.formula import FormulaError, evaluate, topological_order, variables


def test_arithmetic_is_exact_decimal():
    ns = {"basic": Decimal("50000"), "rate": Decimal("0.1")}
    assert evaluate("basic * rate + 500", ns) == Decimal("5500.0")
    assert evaluate("(basic + 1000) / 2", ns) == Decimal("25500")
    assert evaluate("-basic + basic", ns) == Decimal("0")


def test_division_keeps_full_precision():
    assert evaluate("1 / 3", {}) == Decimal("1") / Decimal("3")


def test_whitelisted_functions():
    ns = {"a": Decimal("3"), "b": Decimal("7")}
    assert evaluate("min(a, b)", ns) == Decimal("3")
    assert evaluate("max(a, b, 10)", ns) == Decimal("10")
    assert evaluate("round(10.126, 2)", {}) == Decimal("10.13")


def test_unknown_name_raises():
    with pytest.raises(FormulaError):
        evaluate("basic * 2", {})


def test_disallowed_node_raises():
    with pytest.raises(FormulaError):
        evaluate("__import__('os').system('x')", {})
    with pytest.raises(FormulaError):
        evaluate("basic ** 2", {"basic": Decimal("2")})


def test_division_by_zero_raises():
    with pytest.raises(FormulaError):
        evaluate("basic / 0", {"basic": Decimal("1")})


def test_variables_extracted_excluding_functions():
    assert variables("basic * rate + round(x, 2)") == {"basic", "rate", "x"}


def test_topological_order_sorts_dependencies():
    order = topological_order({"gross": {"basic", "hra"}, "hra": {"basic"}, "basic": set()})
    assert order.index("basic") < order.index("hra") < order.index("gross")


def test_topological_order_detects_cycle():
    with pytest.raises(FormulaError):
        topological_order({"a": {"b"}, "b": {"a"}})


def test_non_numeric_value_raises_formula_error_not_crash():
    # A string employee attribute (e.g. grade) used in arithmetic must raise FormulaError.
    with pytest.raises(FormulaError):
        evaluate("basic * grade", {"basic": Decimal("1000"), "grade": "A1"})


def test_round_out_of_range_raises_formula_error():
    with pytest.raises(FormulaError):
        evaluate("round(1, 999999999)", {})
    with pytest.raises(FormulaError):
        evaluate("round(1, 100000000000000000000)", {})
