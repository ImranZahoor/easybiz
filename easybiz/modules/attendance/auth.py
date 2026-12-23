from dataclasses import dataclass
from uuid import UUID

from easybiz.core.iam import service as iam
from easybiz.modules.attendance.models import Device

INGEST_PERMISSION = "attendance.punch.ingest"


@dataclass(frozen=True)
class DevicePrincipal:
    device_id: UUID
    key_id: UUID


class DeviceApiKeyAuth:
    """Authenticate a per-device API key (`Authorization: ApiKey <prefix>.<secret>`) for punch
    ingest. The key must carry `attendance.punch.ingest` and map to an active Device."""

    permission = INGEST_PERMISSION

    def __call__(self, request):
        header = request.headers.get("Authorization", "")
        if not header.startswith("ApiKey "):
            return None
        key = iam.authenticate_api_key(header[7:])
        if key is None or not iam.has_permission(set(key.permissions), self.permission):
            return None
        device = Device.objects.filter(api_key_id=key.id, active=True).first()
        if device is None:
            return None
        return DevicePrincipal(device_id=device.id, key_id=key.id)


device_auth = DeviceApiKeyAuth()
