from easybiz.core.testing import run_module_contract_checks


def test_module_satisfies_contract():
    assert run_module_contract_checks("attendance") == []
