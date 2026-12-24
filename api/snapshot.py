"""Vercel serverless: GET /api/snapshot (GENRANK_API_KEY는 서버 환경변수)."""
import json, sys
from http.server import BaseHTTPRequestHandler
from pathlib import Path
sys.path.insert(0, str(Path(__file__).parent.parent))
from server import snapshot

class handler(BaseHTTPRequestHandler):
    def do_GET(self):
        body = json.dumps(snapshot(), ensure_ascii=False).encode()
        self.send_response(200)
        self.send_header("Content-Type", "application/json; charset=utf-8")
        self.send_header("Cache-Control", "public, max-age=3600")
        self.end_headers()
        self.wfile.write(body)
    def log_message(self, *a):
        pass
