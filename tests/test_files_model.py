from django_tenants.utils import tenant_context

from easybiz.core.files.models import File


def test_file_row_roundtrips_in_tenant_schema(synced, provision):
    tenant = provision(slug="filesm", modules=())
    with tenant_context(tenant):
        created = File.objects.create(
            storage_key="tenants/t_filesm/2026/abc",
            name="doc.pdf",
            size=123,
            mime="application/pdf",
            sha256="a" * 64,
            owner_module="hr",
            owner_type="document",
            status="available",
        )
        got = File.objects.get(id=created.id)
    assert got.name == "doc.pdf"
    assert got.owner_module == "hr" and got.owner_type == "document"
    assert got.status == "available" and got.size == 123
