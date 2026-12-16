import hashlib
import tempfile
import uuid
from collections.abc import Iterator
from datetime import date

from django.conf import settings
from django.core.files import File as DjangoFile
from django.core.files.storage import storages
from django.db import connection

from easybiz.core.errors import DomainError
from easybiz.core.files.enums import FileStatus
from easybiz.core.files.models import File


class FileError(DomainError):
    """An invalid file operation (too large, disallowed type, or missing)."""


def _storage_for_current_tenant():
    """The single storage choke point. One shared backend today; per-tenant resolution lands here
    later (read the tenant's config, build the backend) with no caller change. Resolved lazily, so
    `open()`'s iterator must be consumed while the tenant's connection context is still active."""
    return storages["files"]


def store(
    stream,
    *,
    name: str,
    mime: str,
    owner_module: str,
    owner_type: str,
    owner_id=None,
    created_by=None,
) -> File:
    """Stream `stream` into the tenant's `files` store under `tenants/<schema>/<yyyy>/<uuid>`,
    computing sha256 + size over the chunks, and record the metadata. Rejects a disallowed MIME or
    an over-size stream with `FileError` before any row is written."""
    allow = settings.EASYBIZ_FILES_MIME_ALLOW
    if allow and mime not in allow:
        raise FileError(f"file type {mime!r} not allowed", 415)

    max_bytes = settings.EASYBIZ_FILES_MAX_BYTES
    digest = hashlib.sha256()
    size = 0
    # Spool to disk past 1 MiB so large files never sit wholly in memory.
    spool = tempfile.SpooledTemporaryFile(max_size=1024 * 1024)
    try:
        for chunk in stream.chunks():
            size += len(chunk)
            if size > max_bytes:
                raise FileError("file is too large", 413)
            digest.update(chunk)
            spool.write(chunk)
        spool.seek(0)
        key = f"tenants/{connection.schema_name}/{date.today().year}/{uuid.uuid4()}"
        stored_key = _storage_for_current_tenant().save(key, DjangoFile(spool, name=name))
    finally:
        spool.close()

    return File.objects.create(
        storage_key=stored_key,
        name=name,
        size=size,
        mime=mime,
        sha256=digest.hexdigest(),
        owner_module=owner_module,
        owner_type=owner_type,
        owner_id=owner_id,
        status=FileStatus.AVAILABLE.value,
        created_by=created_by,
    )


def get(file_id) -> File | None:
    return File.objects.filter(id=file_id).first()


def open(file_id) -> tuple[File, Iterator[bytes]]:
    """The file row plus a chunk iterator streaming its bytes back. Raises `FileError(404)` if the
    file is missing or soft-deleted."""
    file = get(file_id)
    if file is None or file.status != FileStatus.AVAILABLE.value:
        raise FileError("file not found", 404)
    return file, _iter_chunks(file.storage_key)


def _iter_chunks(storage_key: str) -> Iterator[bytes]:
    handle = _storage_for_current_tenant().open(storage_key)
    try:
        for chunk in handle.chunks():
            yield chunk
    finally:
        handle.close()


def soft_delete(file_id) -> None:
    File.objects.filter(id=file_id).update(status=FileStatus.DELETED.value)
