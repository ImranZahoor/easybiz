from easybiz.core import contracts


def test_worked_time_provider_contract():
    c = contracts.WorkedTimeProvider
    assert c.__contract_version__ == "1.2.0"
    for m in ("worked_days", "worked_hours", "overtime_hours", "approved_overtime_hours",
              "late_count", "unpaid_absence_days"):
        assert hasattr(c, m)


def test_ingest_adaptor_contract():
    c = contracts.IngestAdaptor
    assert c.__contract_version__ == "1.0.0"
    assert hasattr(c, "normalize")
