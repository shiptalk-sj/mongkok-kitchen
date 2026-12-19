#!/usr/bin/env python3
"""
Lightweight Zero-Dependency Local Server for Apple-Style Kitchen Web Dashboard
- Serves static files from the project root
- Dynamically scans ./photos/ via GET /api/photos so dropping any image into photos/ works automatically
- Binds to 0.0.0.0 so an iPad on the same Wi-Fi network can connect directly
"""

import argparse
import http.server
import json
import os
import re
import socket
import socketserver
import ssl
import subprocess
import urllib.parse

PORT = int(os.environ.get("PORT", "8080"))
BASE_DIR = os.path.dirname(os.path.abspath(__file__))
PHOTOS_DIR = os.path.join(BASE_DIR, "photos")
CERTS_DIR = os.path.join(BASE_DIR, ".certs")
ALLOWED_EXTS = {".jpg", ".jpeg", ".png", ".gif", ".webp", ".svg"}


def get_local_ip():
    try:
        s = socket.socket(socket.AF_INET, socket.SOCK_DGRAM)
        s.connect(("8.8.8.8", 80))
        ip = s.getsockname()[0]
        s.close()
        if ip and not ip.startswith("127."):
            return ip
    except Exception:
        pass
    try:
        out = subprocess.check_output(["ifconfig"], text=True, stderr=subprocess.DEVNULL)
        for m in re.finditer(r"inet\s+(\d+\.\d+\.\d+\.\d+)", out):
            ip = m.group(1)
            if not ip.startswith("127.") and not ip.startswith("169.254."):
                return ip
    except Exception:
        pass
    return "127.0.0.1"


def scan_photos():
    if not os.path.isdir(PHOTOS_DIR):
        return []
    entries = []
    for name in sorted(os.listdir(PHOTOS_DIR)):
        if name.startswith("."):
            continue
        ext = os.path.splitext(name)[1].lower()
        if ext in ALLOWED_EXTS:
            encoded = urllib.parse.quote(name)
            entries.append("photos/" + encoded)
    return entries


class DashboardHandler(http.server.SimpleHTTPRequestHandler):
    def __init__(self, *args, **kwargs):
        super().__init__(*args, directory=BASE_DIR, **kwargs)

    def end_headers(self):
        self.send_header("Cache-Control", "no-store, no-cache, must-revalidate, max-age=0")
        self.send_header("Pragma", "no-cache")
        self.send_header("Expires", "0")
        super().end_headers()

    def do_GET(self):
        parsed = urllib.parse.urlparse(self.path)
        if parsed.path == "/api/photos":
            payload = json.dumps({"photos": scan_photos()}, ensure_ascii=False).encode("utf-8")
            self.send_response(200)
            self.send_header("Content-Type", "application/json; charset=utf-8")
            self.send_header("Content-Length", str(len(payload)))
            self.end_headers()
            self.wfile.write(payload)
            return
        super().do_GET()

    def log_message(self, format, *args):
        # Clean concise log format
        print("[Dashboard]", self.address_string(), format % args, flush=True)


class ReusableTCPServer(socketserver.ThreadingMixIn, socketserver.TCPServer):
    allow_reuse_address = True
    daemon_threads = True


def ensure_self_signed_cert(local_ip):
    os.makedirs(CERTS_DIR, exist_ok=True)
    cert_path = os.path.join(CERTS_DIR, "cert.pem")
    key_path = os.path.join(CERTS_DIR, "key.pem")
    if os.path.exists(cert_path) and os.path.exists(key_path):
        return cert_path, key_path
    cmd = [
        "openssl", "req", "-x509", "-newkey", "rsa:2048",
        "-keyout", key_path, "-out", cert_path,
        "-days", "365", "-nodes",
        "-subj", f"/CN={local_ip}",
        "-addext", f"subjectAltName=IP:{local_ip},DNS:localhost,IP:127.0.0.1",
    ]
    subprocess.check_call(cmd, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
    return cert_path, key_path


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description="Kitchen Dashboard Server")
    parser.add_argument("--port", type=int, default=PORT, help="Port to listen on (default: 8080)")
    parser.add_argument("--https", action="store_true", help="Enable local self-signed HTTPS (for iPadOS 15 Safari voice mic)")
    args = parser.parse_args()

    local_ip = get_local_ip()
    scheme = "https" if args.https else "http"
    with ReusableTCPServer(("0.0.0.0", args.port), DashboardHandler) as httpd:
        if args.https:
            cert_path, key_path = ensure_self_signed_cert(local_ip)
            ctx = ssl.SSLContext(ssl.PROTOCOL_TLS_SERVER)
            ctx.load_cert_chain(certfile=cert_path, keyfile=key_path)
            httpd.socket = ctx.wrap_socket(httpd.socket, server_side=True)
        print("Kitchen Dashboard running on:", flush=True)
        print(f"  Local:   {scheme}://localhost:{args.port}", flush=True)
        print(f"  Network: {scheme}://{local_ip}:{args.port}", flush=True)
        try:
            httpd.serve_forever()
        except KeyboardInterrupt:
            print("\nServer stopped.")
