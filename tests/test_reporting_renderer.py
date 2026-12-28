import pytest

from easybiz.core.reporting.errors import ReportingError
from easybiz.core.reporting.renderer import html_to_pdf, render_html


def test_render_html_substitutes_and_autoescapes():
    out = render_html("Hi {{ name }} — {{ raw }}", {"name": "Ada", "raw": "<b>x</b>"})
    assert "Hi Ada" in out
    assert "&lt;b&gt;x&lt;/b&gt;" in out  # data is escaped — no template/HTML injection from values
    assert "<b>x</b>" not in out


def test_html_to_pdf_returns_pdf_bytes():
    data = html_to_pdf("<h1>Payslip</h1><table><tr><td>Basic</td><td>100000</td></tr></table>")
    assert data.startswith(b"%PDF")
    assert len(data) > 100


def test_html_to_pdf_raises_on_bad_input():
    with pytest.raises(ReportingError):
        html_to_pdf(123)  # type: ignore[arg-type] — a non-str breaks the renderer, surfaced as ReportingError
