from easybiz.core.iam import service as iam

INGEST_PERMISSION = "attendance.punch.ingest"


def issue_device_key(device, *, tenant, actor_id, actor_perms):
    """Mint a per-device API key carrying only the punch-ingest permission; stores it on the device.
    Returns (key, one-time secret) — the secret is shown once and never stored in clear."""
    key, secret = iam.create_api_key(
        tenant, name=f"device:{device.code}", permissions=[INGEST_PERMISSION],
        creator_id=actor_id, creator_perms=actor_perms, scope="write",
    )
    device.api_key_id = key.id
    device.save(update_fields=["api_key_id"])
    return key, secret


def revoke_device_key(device, *, actor_id):
    """Revoke the device's current key (if any) and detach it."""
    if device.api_key_id is not None:
        iam.revoke_api_key(device.api_key_id, actor_id=actor_id)
        device.api_key_id = None
        device.save(update_fields=["api_key_id"])
