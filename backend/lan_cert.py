"""Self-signed TLS certificate covering configured names and current LAN IPs.
Regenerated automatically when the PC's IP changes (e.g. new hotspot)."""
from __future__ import annotations

import datetime as _dt
import ipaddress
import os
import socket
from pathlib import Path

from backend.config import CERT_DNS_NAMES, CERT_STATIC_IPS, LAN_PROBE_HOST, LAN_PROBE_PORT

CERT_DIR = Path(
    os.environ.get(
        "WBSL_CERT_DIR",
        str(Path(__file__).resolve().parent / "data" / "certs"),
    )
)
CERT_FILE = CERT_DIR / "lan.pem"
KEY_FILE = CERT_DIR / "lan-key.pem"


def local_ipv4s() -> list[str]:
    ips: set[str] = set(CERT_STATIC_IPS)
    try:
        s = socket.socket(socket.AF_INET, socket.SOCK_DGRAM)
        s.settimeout(0.2)
        s.connect((LAN_PROBE_HOST, LAN_PROBE_PORT))
        ips.add(s.getsockname()[0])
        s.close()
    except Exception:
        pass
    try:
        for info in socket.getaddrinfo(socket.gethostname(), None, socket.AF_INET):
            ips.add(info[4][0])
    except Exception:
        pass
    return sorted(ips)


def primary_ip() -> str:
    lan = [
        address
        for address in local_ipv4s()
        if not ipaddress.ip_address(address).is_loopback
    ]
    if lan:
        return lan[0]
    return next(
        (address for address in CERT_STATIC_IPS if ipaddress.ip_address(address).is_loopback),
        CERT_STATIC_IPS[0],
    )


def _existing_sans() -> set[str]:
    if not CERT_FILE.exists():
        return set()
    try:
        from cryptography import x509
        cert = x509.load_pem_x509_certificate(CERT_FILE.read_bytes())
        ext = cert.extensions.get_extension_for_class(x509.SubjectAlternativeName)
        names = set(ext.value.get_values_for_type(x509.DNSName))
        names |= {str(ip) for ip in ext.value.get_values_for_type(x509.IPAddress)}
        return names
    except Exception:
        return set()


def ensure_cert(force: bool = False) -> tuple[Path, Path]:
    from cryptography import x509
    from cryptography.x509.oid import NameOID
    from cryptography.hazmat.primitives import hashes, serialization
    from cryptography.hazmat.primitives.asymmetric import rsa

    ips = local_ipv4s()
    if (not force and CERT_FILE.exists() and KEY_FILE.exists()
            and set(ips) <= _existing_sans()):
        return CERT_FILE, KEY_FILE

    CERT_DIR.mkdir(parents=True, exist_ok=True)
    key = rsa.generate_private_key(public_exponent=65537, key_size=2048)
    name = x509.Name([x509.NameAttribute(NameOID.COMMON_NAME, "WBSL Bridge LAN")])
    now = _dt.datetime.now(_dt.timezone.utc)
    san = [x509.DNSName(name) for name in CERT_DNS_NAMES] + [
        x509.IPAddress(ipaddress.ip_address(i)) for i in ips
    ]
    cert = (
        x509.CertificateBuilder()
        .subject_name(name)
        .issuer_name(name)
        .public_key(key.public_key())
        .serial_number(x509.random_serial_number())
        .not_valid_before(now - _dt.timedelta(minutes=5))
        .not_valid_after(now + _dt.timedelta(days=825))
        .add_extension(x509.SubjectAlternativeName(san), critical=False)
        .add_extension(x509.BasicConstraints(ca=False, path_length=None), critical=True)
        .sign(key, hashes.SHA256())
    )
    KEY_FILE.write_bytes(key.private_bytes(
        serialization.Encoding.PEM,
        serialization.PrivateFormat.TraditionalOpenSSL,
        serialization.NoEncryption(),
    ))
    CERT_FILE.write_bytes(cert.public_bytes(serialization.Encoding.PEM))
    print(f"[TLS] certificate ready for: {', '.join(ips)}")
    return CERT_FILE, KEY_FILE
