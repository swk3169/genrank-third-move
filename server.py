#!/usr/bin/env python3
"""묻지 않은 강남 - 로컬 서버.

data/discovery.json은 2026-12-24에 GenRank.com API로 분석한 발견 수치다.
GENRANK_API_KEY가 있으면 서버가 카테고리·지역을 API로 갱신하고,
지역 질문 답변(/api/regional)을 실시간으로 읽는다.
API 키는 서버 환경변수에만 두고 브라우저에 보내지 않는다.
"""
import json, os, time, urllib.request, urllib.parse, collections
from http.server import ThreadingHTTPServer, SimpleHTTPRequestHandler
from pathlib import Path

ROOT = Path(__file__).parent
_CACHE = {"at": 0, "data": None}
API = "https://www.genrank.com/api/v2"

def _get(key, path, params):
    url = f"{API}{path}?" + urllib.parse.urlencode(params)
    req = urllib.request.Request(url, headers={"Authorization": f"Bearer {key}"})
    with urllib.request.urlopen(req, timeout=15) as r:
        return json.load(r)

def _discovery():
    return json.loads((ROOT / "data/discovery.json").read_text(encoding="utf-8"))

def snapshot():
    data = _discovery()
    key = os.environ.get("GENRANK_API_KEY", "").strip()
    if not key:
        data["mode"] = "snapshot"
        return data
    if _CACHE["data"] and time.time() - _CACHE["at"] < 3600:
        return _CACHE["data"]
    try:
        cats = _get(key, "/categories", {"language": "ko", "limit": 1000})["categories"]
        regs = _get(key, "/regions", {"language": "ko"})["regions"]
        catmap = {c["key"]: c for c in cats}
        for concern in data["concerns"].values():
            c = catmap.get(concern["key"])
            if c and c.get("leaders"):
                concern["national_leaders"] = [
                    {"name": l["name"], "slug": l["slug"], "score": round(l["score"], 1)}
                    for l in c["leaders"]]
            concern["regional_regions"] = sum(
                1 for r in regs if any(l["key"] == concern["key"] and l["published"] for l in r["leaves"]))
            concern["seoul_districts"] = sum(
                1 for r in regs if r["slug"].startswith("seoul-")
                and any(l["key"] == concern["key"] and l["published"] for l in r["leaves"]))
        data["regions"] = [
            {"slug": r["slug"], "name": r["name_ko"], "level": r["level"],
             "leaves": [l["key"] for l in r["leaves"] if l["published"]]}
            for r in regs]
        data["mode"] = "live"
        _CACHE.update(at=time.time(), data=data)
        return data
    except Exception as e:
        data["mode"] = "snapshot"
        data["error"] = f"API를 읽지 못해 분석 스냅샷으로 보여줍니다: {e}"
        return data

def regional(leaf, region):
    """지역 질문 답변에서 이름이 나온 곳. 키가 없으면 분석 예시를 쓴다."""
    slug = f"{leaf}--{region}"
    key = os.environ.get("GENRANK_API_KEY", "").strip()
    if key:
        try:
            d = _get(key, "/questions/results", {"language": "ko", "slugs": slug})
            results = d.get("results") or []
            if results:
                r = results[0]
                counter = collections.Counter()
                for resp in r.get("responses", []):
                    for e in resp.get("entities", []):
                        counter[e["name"]] += 1
                return {"mode": "live", "question": r["question"]["text"],
                        "week_start": r.get("week_start"),
                        "entities": [{"name": n, "mentions": m} for n, m in counter.most_common(8)]}
        except Exception:
            pass
    example = _discovery().get("regional_examples", {}).get(slug)
    if example:
        return {"mode": "snapshot", **example}
    return {"mode": "snapshot", "question": "", "entities": []}

class Handler(SimpleHTTPRequestHandler):
    def __init__(self, *a, **kw):
        super().__init__(*a, directory=str(ROOT), **kw)
    def _json(self, obj):
        body = json.dumps(obj, ensure_ascii=False).encode()
        self.send_response(200)
        self.send_header("Content-Type", "application/json; charset=utf-8")
        self.send_header("Content-Length", str(len(body)))
        self.end_headers()
        self.wfile.write(body)
    def do_GET(self):
        parsed = urllib.parse.urlparse(self.path)
        if parsed.path == "/api/snapshot":
            return self._json(snapshot())
        if parsed.path == "/api/regional":
            q = urllib.parse.parse_qs(parsed.query)
            return self._json(regional(q.get("leaf", [""])[0], q.get("region", [""])[0]))
        if parsed.path.startswith(("/r/", "/c/")) or parsed.path == "/map":
            self.path = "/index.html"
        super().do_GET()
    def log_message(self, fmt, *args):
        print(fmt % args)

if __name__ == "__main__":
    port = int(os.environ.get("PORT", "8765"))
    print(f"묻지 않은 강남: http://127.0.0.1:{port}")
    ThreadingHTTPServer(("127.0.0.1", port), Handler).serve_forever()
