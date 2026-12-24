"""Vercel serverless: GET /api/regional?leaf=&region= (GENRANK_API_KEY는 서버 환경변수)."""
import json, sys, urllib.parse
from http.server import BaseHTTPRequestHandler
from pathlib import Path
sys.path.insert(0, str(Path(__file__).parent.parent))
from server import cache_seconds, regional

class handler(BaseHTTPRequestHandler):
    def do_GET(self):
        q = urllib.parse.parse_qs(urllib.parse.urlparse(self.path).query)
        body = json.dumps(regional(q.get("leaf", [""])[0], q.get("region", [""])[0]),
                          ensure_ascii=False).encode()
        self.send_response(200)
        self.send_header("Content-Type", "application/json; charset=utf-8")
        self.send_header("Cache-Control", f"public, s-maxage={cache_seconds()}, stale-while-revalidate=86400")
        self.end_headers()
        if self.command != "HEAD":
            self.wfile.write(body)
    def do_HEAD(self):
        self.do_GET()
    def log_message(self, *a):
        pass
