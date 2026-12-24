"""Vercel serverless: 주소별 첫 HTML(/map, /r/..., /c/...).

검색엔진과 AI 검색이 자바스크립트 없이도 지역·고민별 제목·설명·본문을
읽을 수 있게 서버가 렌더링한다. 실제 결과 카드는 app.js가 이어서 그린다.
"""
import sys, urllib.parse
from http.server import BaseHTTPRequestHandler
from pathlib import Path
sys.path.insert(0, str(Path(__file__).parent.parent))
from server import render_page


class handler(BaseHTTPRequestHandler):
    def do_GET(self):
        q = urllib.parse.parse_qs(urllib.parse.urlparse(self.path).query)
        path = q.get("path", ["/"])[0]
        status, body = render_page(path)
        raw = body.encode("utf-8")
        self.send_response(status)
        self.send_header("Content-Type", "text/html; charset=utf-8")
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
