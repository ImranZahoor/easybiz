from __future__ import annotations

import ipaddress
import socket
from urllib.parse import urlparse

from easybiz.core.errors import DomainError


def validate_webhook_url(url: str) -> None:
    """Reject non-https URLs and any host that resolves to a non-public address (SSRF guard).
    Called at save time and again at send time (hostnames can rebind)."""
    parsed = urlparse(url)
    if parsed.scheme != "https" or not parsed.hostname:
        raise DomainError("webhook url must be https with a host", 400)
    try:
        infos = socket.getaddrinfo(parsed.hostname, parsed.port or 443, proto=socket.IPPROTO_TCP)
    except socket.gaierror as exc:
        raise DomainError("webhook host does not resolve", 400) from exc
    for info in infos:
        ip = ipaddress.ip_address(info[4][0])
        if (
            ip.is_loopback
            or ip.is_private
            or ip.is_link_local
            or ip.is_reserved
            or ip.is_unspecified
            or ip.is_multicast
        ):
            raise DomainError("webhook host resolves to a non-public address", 400)
