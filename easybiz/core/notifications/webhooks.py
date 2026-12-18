from __future__ import annotations

import ipaddress
import socket
from urllib.parse import urlparse

from easybiz.core.errors import DomainError


def _is_public(ip: ipaddress.IPv4Address | ipaddress.IPv6Address) -> bool:
    mapped = getattr(ip, "ipv4_mapped", None)
    if mapped is not None:
        ip = mapped
    return not (
        ip.is_loopback
        or ip.is_private
        or ip.is_link_local
        or ip.is_reserved
        or ip.is_unspecified
        or ip.is_multicast
    )


def validate_webhook_url(url: str) -> str:
    """Reject non-https / non-443 / non-public URLs and return the **vetted resolved IP** to pin for
    the connection — so the send connects to exactly the address we validated (no DNS-rebinding gap)."""
    parsed = urlparse(url)
    if parsed.scheme != "https" or not parsed.hostname:
        raise DomainError("webhook url must be https with a host", 400)
    if parsed.port not in (None, 443):
        raise DomainError("webhook url must use port 443", 400)
    try:
        infos = socket.getaddrinfo(parsed.hostname, 443, proto=socket.IPPROTO_TCP)
    except socket.gaierror as exc:
        raise DomainError("webhook host does not resolve", 400) from exc
    pinned = None
    for info in infos:
        ip = ipaddress.ip_address(info[4][0])
        if not _is_public(ip):
            raise DomainError("webhook host resolves to a non-public address", 400)
        if pinned is None:
            pinned = str(ip)
    if pinned is None:
        raise DomainError("webhook host does not resolve", 400)
    return pinned
