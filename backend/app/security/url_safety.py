"""SSRF protection utilities for validating user-supplied URLs."""

import ipaddress
import socket
from urllib.parse import urlparse


class UnsafeURLError(ValueError):
    """Raised when a URL fails SSRF safety checks."""


_ALLOWED_SCHEMES = {"http", "https"}
_BLOCKED_HOSTNAMES = {"localhost", "metadata.google.internal", "169.254.169.254"}


def _is_forbidden_ip(ip_str: str) -> bool:
    ip_obj = ipaddress.ip_address(ip_str)
    return (
        ip_obj.is_private
        or ip_obj.is_loopback
        or ip_obj.is_link_local
        or ip_obj.is_multicast
        or ip_obj.is_reserved
        or ip_obj.is_unspecified
    )


def validate_public_http_url(raw_url: str, resolve_dns: bool = True) -> str:
    """Validate that a URL is public HTTP/HTTPS and does not target private/internal hosts."""
    parsed = urlparse(raw_url.strip())
    if parsed.scheme.lower() not in _ALLOWED_SCHEMES:
        raise UnsafeURLError("Only http and https URLs are permitted.")
    if not parsed.hostname:
        raise UnsafeURLError("URL must include a valid hostname.")

    hostname = parsed.hostname.lower().rstrip(".")
    if hostname in _BLOCKED_HOSTNAMES or hostname.endswith(".local") or hostname.endswith(".internal"):
        raise UnsafeURLError("Internal or metadata hostnames are not permitted.")

    # Direct IP literal check (parse separately so UnsafeURLError is never caught by ValueError)
    ip_obj = None
    try:
        ip_obj = ipaddress.ip_address(hostname)
    except ValueError:
        ip_obj = None

    if ip_obj is not None:
        if _is_forbidden_ip(hostname):
            raise UnsafeURLError("Private, loopback, or reserved IP addresses are not permitted.")
        return raw_url.strip()

    if resolve_dns:
        try:
            addr_info = socket.getaddrinfo(hostname, None)
        except socket.gaierror as exc:
            raise UnsafeURLError(f"Could not resolve hostname: {hostname}") from exc

        for entry in addr_info:
            resolved_ip = entry[4][0]
            if _is_forbidden_ip(resolved_ip):
                raise UnsafeURLError("Resolved IP belongs to a private or restricted network.")

    return raw_url.strip()
