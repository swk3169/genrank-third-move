"""Vercel serverless: sitemap.xml을 데이터에서 생성한다."""
import sys
from http.server import BaseHTTPRequestHandler
from pathlib import Path
sys.path.insert(0, str(Path(__file__).parent.parent))
from server import sitemap_xml


class handler(BaseHTTPRequestHandler):
    def do_GET(self):
        raw = sitemap_xml().encode("utf-8")
        self.send_response(200)
        self.send_header("Content-Type", "application/xml; charset=utf-8")
        self.send_header("Content-Length", str(len(raw)))
        self.send_header("X-Content-Type-Options", "nosniff")
        self.send_header("Cache-Control",
                         "public, s-maxage=3600, stale-while-revalidate=86400")
        self.end_headers()
        if self.command != "HEAD":
            self.wfile.write(raw)

    def do_HEAD(self):
        self.do_GET()
    def log_message(self, *a):
        pass
