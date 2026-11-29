"""Start the WBSL backend over HTTPS (required for the phone camera page).

    python -m backend.run
    python -m backend.run --reload
    python -m backend.run --force-cert     # after changing network
"""
import argparse

from backend.lan_cert import ensure_cert, primary_ip

if __name__ == "__main__":
    ap = argparse.ArgumentParser()
    ap.add_argument("--reload", action="store_true")
    ap.add_argument("--port", type=int, default=8200)
    ap.add_argument("--force-cert", action="store_true")
    a = ap.parse_args()

    cert, key = ensure_cert(force=a.force_cert)
    print(f"[WBSL] phone page : https://{primary_ip()}:{a.port}/phone")
    print(f"[WBSL] PC health  : https://localhost:{a.port}/api/system/health")

    import uvicorn
    uvicorn.run(
        "backend.main:app",
        host="0.0.0.0",
        port=a.port,
        ssl_certfile=str(cert),
        ssl_keyfile=str(key),
        reload=a.reload,
    )
