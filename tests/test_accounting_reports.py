import io
from datetime import date
from decimal import Decimal

from django_tenants.utils import tenant_context
from openpyxl import load_workbook

from easybiz.core.reporting import datasets as ds
from easybiz.core.reporting.renderer import rows_to_xlsx
from easybiz.modules.accounting import commands

PERMS = {"accounting.read"}
ON = date(2026, 6, 1)


def _posted_capital(co):
    """Post Dr Salary expense 1000 / Cr Share capital 1000 so statements have data."""
    e = commands.create_journal(co.id, ON, [
        {"account_code": "5000", "debit": "1000"},
        {"account_code": "3000", "credit": "1000"},
    ], actor_id=None)
    commands.submit_journal(e.id, actor_id=None)
    commands.approve_journal(e.id, actor_id="00000000-0000-0000-0000-000000000001")
    commands.post_journal(e.id, actor_id="00000000-0000-0000-0000-000000000002")


def _setup():
    co = commands.create_company("MAIN", "Main Co", actor_id=None)
    commands.create_period(co.id, 2026, date(2026, 1, 1), date(2026, 12, 31), actor_id=None)
    _posted_capital(co)
    return co


def test_trial_balance_balances_and_statements(synced, provision):
    tenant = provision(slug="rep1", modules=("accounting",))
    with tenant_context(tenant):
        _setup()
        _cols, tb = ds.run_dataset("accounting.trial_balance", {}, perms=PERMS)
        assert sum(Decimal(r["debit"]) for r in tb) == sum(Decimal(r["credit"]) for r in tb)
        _c, pnl = ds.run_dataset("accounting.profit_and_loss", {}, perms=PERMS)
        assert {r["account_code"] for r in pnl} == {"5000"}  # only income/expense
        _c, bs = ds.run_dataset("accounting.balance_sheet", {}, perms=PERMS)
        assert {r["account_code"] for r in bs} == {"3000"}  # only asset/liability/equity
        _c, gl = ds.run_dataset("accounting.general_ledger", {}, perms=PERMS)
        assert len(gl) == 2 and {r["account_code"] for r in gl} == {"5000", "3000"}


def test_xlsx_export_produces_a_workbook(synced, provision):
    tenant = provision(slug="rep2", modules=("accounting",))
    with tenant_context(tenant):
        _setup()
        cols, rows = ds.run_dataset("accounting.trial_balance", {}, perms=PERMS)
        data = rows_to_xlsx(cols, rows, sheet_name="trial_balance")
        assert data[:2] == b"PK"  # xlsx is a zip container
        wb = load_workbook(io.BytesIO(data))
        ws = wb.active
        assert [c.value for c in ws[1]] == [c.label for c in cols]  # header row
        assert ws.max_row == len(rows) + 1
