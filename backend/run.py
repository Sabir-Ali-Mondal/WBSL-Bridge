"""Start the WBSL backend over HTTPS (required for the phone camera page).

    python -m backend.run
    python -m backend.run --reload
    python -m backend.run --force-cert     # after changing network
"""
import argparse
import os


if __name__ == "__main__":
    ap = argparse.ArgumentParser()
    ap.add_argument("--reload", action="store_true")
    ap.add_argument("--host")
    ap.add_argument("--port", type=int)
    ap.add_argument("--force-cert", action="store_true")
    args = ap.parse_args()

    if args.host:
        os.environ["WBSL_BACKEND_HOST"] = args.host
    if args.port is not None:
        os.environ["WBSL_BACKEND_PORT"] = str(args.port)

    from backend.config import (
        BACKEND_HOST,
        BACKEND_PORT,
        BACKEND_SCHEME,
        PHONE_PUBLIC_BASE_URL,
    )
    from backend.lan_cert import ensure_cert, primary_ip

    tls_options = {}
    if BACKEND_SCHEME == "https":
        cert, key = ensure_cert(force=args.force_cert)
        tls_options = {
            "ssl_certfile": str(cert),
            "ssl_keyfile": str(key),
        }
    elif args.force_cert:
        raise ValueError("--force-cert requires WBSL_BACKEND_SCHEME=https.")

    local_base_url = f"{BACKEND_SCHEME}://{primary_ip()}:{BACKEND_PORT}"
    base_url = PHONE_PUBLIC_BASE_URL or local_base_url
    print(f"[WBSL] phone page : {base_url}/phone")
    print(f"[WBSL] PC health  : {local_base_url}/api/system/health")

    import uvicorn

    uvicorn.run(
        "backend.main:app",
        host=BACKEND_HOST,
        port=BACKEND_PORT,
        reload=args.reload,
        **tls_options,
    )
