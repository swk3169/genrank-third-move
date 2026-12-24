#!/usr/bin/env python3
"""묻지 않은 강남 - 로컬 서버와 주소별 첫 HTML 렌더링.

핵심 발견(질문에는 강남 0번, 답변 31.9%가 강남·대치·목동)은
GenRank.com API의 교육 질문 전수와 답변 원문을 분석해 만든다.
GENRANK_API_KEY가 있으면 서버가 카테고리·지역·질문·답변 원문을
API로 다시 읽어 발견 수치를 재계산하고, 지역 질문 답변(/api/regional)도
실시간으로 읽는다. 키가 없거나 API가 실패하면 마지막으로 분석한
data/discovery.json 스냅샷으로 동작한다. 키는 서버 환경변수에만 둔다.

주소별 화면(/map, /r/{지역}/{고민}, /r/{지역}, /c/{고민})은 서버가
제목·설명·공유 그림·canonical과 본문 요약을 첫 HTML에 넣어 내려준다.
검색엔진과 AI 검색이 자바스크립트 없이도 지역·고민별 내용을 읽을 수 있다.
"""
import collections, html, json, os, re, time, urllib.parse, urllib.request
from datetime import datetime, timedelta, timezone
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path

ROOT = Path(__file__).parent
API = "https://www.genrank.com/api/v2"
SITE = "https://genrank-third-move.vercel.app"
KST = timezone(timedelta(hours=9))
_CACHE = {"until": 0, "data": None}

CONCERN_ORDER = ["testprep", "english", "math", "tutoring", "childcare", "art", "studycafe"]


def _get(key, path, params):
    url = f"{API}{path}?" + urllib.parse.urlencode(params)
    req = urllib.request.Request(url, headers={"Authorization": f"Bearer {key}"})
    with urllib.request.urlopen(req, timeout=15) as r:
        return json.load(r)


def _discovery():
    return json.loads((ROOT / "data/discovery.json").read_text(encoding="utf-8"))


def cache_seconds(now=None):
    """다음 주 측정이 나올 때까지 응답을 저장해 두고 쓴다.

    측정은 일요일에 이뤄지므로, 캐시는 다음 월요일 00:00(KST)에 만료된다.
    최소 1시간, 최대 7일로 묶어 API 한도를 아낀다.
    """
    now = now or datetime.now(KST)
    days = (7 - now.weekday()) % 7  # 다음 월요일까지
    expiry = (now + timedelta(days=days)).replace(hour=0, minute=0, second=0, microsecond=0)
    if expiry <= now:
        expiry += timedelta(days=7)
    return max(3600, min(7 * 86400, int((expiry - now).total_seconds())))


def analyze_answers(results):
    """질문·답변 원문에서 발견 수치를 계산한다. build_data.py와 같은 규칙."""
    latest = max(r["week_start"] for r in results)
    current = [r for r in results if r.get("week_start") == latest]
    answers = [x["response_text"] for r in current
               for x in r.get("responses", []) if x.get("response_text")]

    def count(pat):
        return sum(1 for a in answers if re.search(pat, a))

    def pct(n):
        return round(n / len(answers) * 100, 1) if answers else 0

    gangnam, price = count(r"강남|대치|목동"), count(r"\d[\d,]*\s*(만원|원)")
    refund = count(r"환불|계약|위약")
    commute = count(r"통학|거리|교통|버스|지하철")
    peers = count(r"또래|친구|분위기")
    shuttle = count(r"셔틀|차량\s*운행")
    # 더 깊은 발견: 입시 질문일수록, 강남을 말할수록 가격을 덜 말한다.
    testprep = [r for r in current
                if re.search(r"입시|수능|내신|고등", r["question"]["text"])]
    tp_answers = [x["response_text"] for r in testprep
                  for x in r.get("responses", []) if x.get("response_text")]
    tp_gangnam = sum(1 for a in tp_answers if re.search(r"강남|대치|목동", a))
    g_answers = [a for a in answers if re.search(r"강남|대치|목동", a)]
    ng_answers = [a for a in answers if not re.search(r"강남|대치|목동", a)]
    price_pat = r"\d[\d,]*\s*(만원|원)"
    by_model = {}
    for r in current:
        for x in r.get("responses", []):
            if x.get("response_text") and x.get("model_id"):
                by_model.setdefault(x["model_id"], []).append(x["response_text"])
    model_pcts = [round(sum(1 for a in v if re.search(r"강남|대치|목동", a))
                        / len(v) * 100, 1) for v in by_model.values() if v]
    stats = {
        "education_questions": len(current), "education_answers": len(answers),
        "models": 6,
        "questions_mentioning_gangnam": sum(
            1 for r in current if re.search(r"강남|대치|목동", r["question"]["text"])),
        "answers_mentioning_gangnam": gangnam, "gangnam_pct": pct(gangnam),
        "answers_with_price": price, "price_pct": pct(price),
        "answers_with_refund": refund, "refund_pct": pct(refund),
        "answers_with_commute": commute, "commute_pct": pct(commute),
        "answers_with_peers": peers, "peers_pct": pct(peers),
        "testprep_questions": len(testprep),
        "testprep_answers": len(tp_answers),
        "testprep_gangnam_pct": round(tp_gangnam / len(tp_answers) * 100, 1)
        if tp_answers else 0,
        "gangnam_answers_price_pct": round(
            sum(1 for a in g_answers if re.search(price_pat, a))
            / len(g_answers) * 100, 1) if g_answers else 0,
        "non_gangnam_answers_price_pct": round(
            sum(1 for a in ng_answers if re.search(price_pat, a))
            / len(ng_answers) * 100, 1) if ng_answers else 0,
        "answers_with_shuttle": shuttle, "shuttle_pct": pct(shuttle),
        "model_gangnam_min_pct": min(model_pcts) if model_pcts else 0,
        "model_gangnam_max_pct": max(model_pcts) if model_pcts else 0,
        "gangnam_only_pct": pct(count(r"강남")),
        "daechi_pct": pct(count(r"대치")), "mokdong_pct": pct(count(r"목동")),
        "regions_total": 84, "seoul_districts_total": 25,
        "note": f"{latest} 측정 주, 교육 서비스 전국 질문 {len(current)}개에 대한 "
                f"AI 답변 {len(answers)}개를 직접 분석했다.",
    }
    return latest, stats


def _live_snapshot(key, base):
    """API 응답으로 핵심 결과를 다시 만든다. 스냅샷 값을 그대로 쓰지 않는다."""
    cats = _get(key, "/categories", {"language": "ko", "limit": 1000})["categories"]
    regs = _get(key, "/regions", {"language": "ko"})["regions"]
    questions = _get(key, "/categories/services-education/questions",
                     {"language": "ko", "limit": 200})["questions"]
    slugs = [q["slug"] for q in questions]
    results = []
    for i in range(0, len(slugs), 50):
        d = _get(key, "/questions/results",
                 {"language": "ko", "slugs": ",".join(slugs[i:i + 50])})
        results.extend(d.get("results", []))
    if not results:
        raise ValueError("질문 결과가 비어 있습니다")
    latest, stats = analyze_answers(results)
    data = json.loads(json.dumps(base, ensure_ascii=False))
    catmap = {c["key"]: c for c in cats}
    for concern in data["concerns"].values():
        c = catmap.get(concern["key"])
        if c and c.get("leaders"):
            concern["national_leaders"] = [
                {"name": l["name"], "slug": l["slug"], "score": round(l["score"], 1)}
                for l in c["leaders"]]
        concern["regional_regions"] = sum(
            1 for r in regs if any(l["key"] == concern["key"] and l["published"]
                                   for l in r["leaves"]))
        concern["seoul_districts"] = sum(
            1 for r in regs if r["slug"].startswith("seoul-")
            and any(l["key"] == concern["key"] and l["published"] for l in r["leaves"]))
    data["regions"] = [
        {"slug": r["slug"], "name": r["name_ko"], "level": r["level"],
         "leaves": [l["key"] for l in r["leaves"] if l["published"]]}
        for r in regs]
    stats["regions_total"] = len(regs)
    data["stats"] = stats
    data["week_start"] = latest
    data["measured_at"] = datetime.now(KST).strftime("%Y-%m-%d")
    data["mode"] = "live"
    return data


def snapshot():
    if _CACHE["data"] and time.time() < _CACHE["until"]:
        return _CACHE["data"]
    data = _discovery()
    key = os.environ.get("GENRANK_API_KEY", "").strip()
    if not key:
        data["mode"] = "snapshot"
        return data
    try:
        data = _live_snapshot(key, data)
        _CACHE.update(until=time.time() + cache_seconds(), data=data)
        return data
    except Exception as e:
        data["mode"] = "snapshot"
        data["error"] = f"API를 읽지 못해 저장해 둔 측정 결과로 보여줍니다: {type(e).__name__}"
        return data


def regional(leaf, region):
    """지역 질문 답변에서 이름이 나온 곳. 키가 없으면 분석 예시를 쓴다."""
    base = _discovery()
    known_leaves = {c["key"] for c in base["concerns"].values()}
    known_regions = {r["slug"] for r in base["regions"]}
    if leaf not in known_leaves or region not in known_regions:
        return {"mode": "snapshot", "question": "", "entities": [],
                "error": "알 수 없는 지역이나 고민입니다."}
    slug = f"{leaf}--{region}"
    key = os.environ.get("GENRANK_API_KEY", "").strip()
    if key:
        try:
            d = _get(key, "/questions/results", {"language": "ko", "slugs": slug})
            results = d.get("results") or []
            if results:
                r = results[0]
                counter = collections.Counter()
                slugs = {}
                for resp in r.get("responses", []):
                    for e in resp.get("entities", []):
                        counter[e["name"]] += 1
                        if e.get("slug"):
                            slugs[e["name"]] = e["slug"]
                return {"mode": "live", "question": r["question"]["text"],
                        "week_start": r.get("week_start"),
                        "entities": [{"name": n, "mentions": m,
                                      **({"slug": slugs[n]} if n in slugs else {})}
                                     for n, m in counter.most_common(8)]}
        except Exception:
            pass
    example = base.get("regional_examples", {}).get(slug)
    if example:
        return {"mode": "snapshot", "week_start": base["week_start"], **example}
    return {"mode": "snapshot", "week_start": base["week_start"],
            "question": "", "entities": []}


# --- 주소별 첫 HTML -------------------------------------------------------

def _esc(s):
    return html.escape(str(s), quote=True)


def _leaders_html(concern):
    items = "".join(
        f'<li><a href="https://www.genrank.com/ko-kr/e/{urllib.parse.quote(l["slug"])}">'
        f'{_esc(l["name"])}</a></li>' for l in concern["national_leaders"])
    return f"<p>대신 자주 나오는 이름</p><ul>{items}</ul>"


def _page_meta(path, data):
    """(제목, 설명, canonical 경로, 본문 요약 HTML) 또는 None(없는 주소)."""
    stats, week = data["stats"], data["week_start"]
    source = (f'<p>출처: GenRank.com · {_esc(week)} 측정 주 · '
              f'교육 질문 {stats["education_questions"]}개, AI 답변 '
              f'{stats["education_answers"]}개 분석</p>')
    parts = [p for p in path.split("/") if p]
    regions = {r["slug"]: r for r in data["regions"]}
    concerns = data["concerns"]

    if parts == ["map"]:
        rows = "".join(
            f'<li><a href="/c/{k}">{_esc(concerns[k]["label"])}</a>: AI 답변에 나오는 지역 '
            f'{concerns[k]["regional_regions"]}곳, 서울 25개 구 중 '
            f'{concerns[k]["seoul_districts"]}곳</li>' for k in CONCERN_ORDER)
        return ("지도에서 보기 — 묻지 않은 강남",
                "입시학원은 전국 84곳 중 대구 1곳만 AI 답변에 나오고 서울 25개 구는 0곳이에요. "
                "고민별로 AI 답변에 나오는 지역을 지도에서 확인하세요. 출처: GenRank.com",
                "/map",
                f"<h2>파란 동네만 AI 답변에 나와요</h2><ul>{rows}</ul>{source}")
    if len(parts) == 2 and parts[0] == "c" and parts[1] in concerns:
        c = concerns[parts[1]]
        return (f'{c["label"]}, AI 답변에 우리 동네가 나올까요? — 묻지 않은 강남',
                f'{c["label"]} AI 답변에 나오는 지역은 전국 84곳 중 {c["regional_regions"]}곳, '
                f'서울 25개 구 중 {c["seoul_districts"]}곳이에요. 동네를 고르면 바로 '
                f'바로 나와요. 출처: GenRank.com',
                f'/c/{parts[1]}',
                f'<h2>{_esc(c["label"])}, 어느 동네가 AI 답변에 나올까요?</h2>'
                f'<p>AI 답변에 나오는 지역은 전국 84곳 중 {c["regional_regions"]}곳, '
                f'서울 25개 구 중 {c["seoul_districts"]}곳이에요.</p>'
                f'{_leaders_html(c)}'
                f'<p><a href="https://www.genrank.com/ko-kr/c/{c["key"]}">'
                f'GenRank.com {_esc(c["label"])} 카테고리 보기</a></p>{source}')
    if len(parts) in (2, 3) and parts[0] == "r" and parts[1] in regions:
        reg = regions[parts[1]]
        if len(parts) == 2:
            rows = "".join(
                f'<li><a href="/r/{reg["slug"]}/{k}">{_esc(reg["name"])} '
                f'{_esc(concerns[k]["label"])}</a>: '
                f'{"AI 답변에 나와요" if concerns[k]["key"] in reg["leaves"] else "AI 답변에 안 나와요"}'
                f'</li>' for k in CONCERN_ORDER)
            return (f'{reg["name"]} 학원, AI 답변에 우리 동네가 나올까요? — 묻지 않은 강남',
                    f'{reg["name"]}에서 AI 답변에 우리 동네가 나오는 고민과 안 나오는 고민을 '
                    f'확인하세요. 출처: GenRank.com',
                    f'/r/{reg["slug"]}',
                    f'<h2>{_esc(reg["name"])}, AI 답변에 우리 동네가 나올까요?</h2>'
                    f'<ul>{rows}</ul>{source}')
        if parts[2] in concerns:
            c = concerns[parts[2]]
            has = c["key"] in reg["leaves"]
            verdict = "AI 답변에 우리 동네가 나와요" if has else "AI 답변에 우리 동네가 없어요"
            links = (f'<p><a href="https://www.genrank.com/ko-kr/c/{c["key"]}">'
                     f'GenRank.com {_esc(c["label"])} 카테고리 보기</a>')
            if has:
                links += (f' · <a href="https://www.genrank.com/ko-kr/c/{c["key"]}/r/{reg["slug"]}">'
                          f'우리 동네 학원 보기</a> · '
                          f'<a href="https://www.genrank.com/ko-kr/q/{c["key"]}--{reg["slug"]}">'
                          f'AI에게 물은 질문 보기</a>')
            links += "</p>"
            return (f'{reg["name"]} {c["label"]} — {verdict} | 묻지 않은 강남',
                    f'{reg["name"]} {c["label"]}, {verdict}. AI 답변에 나오는 지역은 전국 84곳 중 '
                    f'{c["regional_regions"]}곳이에요. 한 달 돈과 시간, 상담 전에 확인할 것까지 '
                    f'한눈에 보여드려요. 출처: GenRank.com',
                    f'/r/{reg["slug"]}/{parts[2]}',
                    f'<h2>{_esc(reg["name"])} {_esc(c["label"])}, {_esc(verdict)}</h2>'
                    f'<p>AI 답변에 나오는 지역은 전국 84곳 중 {c["regional_regions"]}곳, '
                    f'서울 25개 구 중 {c["seoul_districts"]}곳이에요. '
                    f'강남을 묻지 않은 교육 질문 {stats["education_questions"]}개에 대한 '
                    f'AI 답변 {stats["education_answers"]}개 중 {stats["gangnam_pct"]}%가 '
                    f'강남·대치·목동을 말했고, 가격 숫자를 말한 답변은 {stats["price_pct"]}%뿐이었어요. '
                    f'입시 질문 답변만 보면 {stats.get("testprep_gangnam_pct", 0)}%가 강남을 말했고, '
                    f'어떤 AI에 묻느냐에 따라 강남 언급은 {stats.get("model_gangnam_min_pct", 0)}%에서 '
                    f'{stats.get("model_gangnam_max_pct", 0)}%까지 갈렸어요.</p>'
                    f'{_leaders_html(c)}{links}{source}')
    return None


def render_page(path):
    """주소별 첫 HTML. 없는 주소면 (404, 안내 HTML)."""
    data = _discovery()
    meta = _page_meta(path, data)
    shell = (ROOT / "index.html").read_text(encoding="utf-8")
    if meta is None:
        body = ('<!doctype html><html lang="ko"><head><meta charset="utf-8">'
                '<meta name="viewport" content="width=device-width, initial-scale=1">'
                '<title>찾는 동네가 없어요 — 묻지 않은 강남</title></head><body>'
                '<p>찾는 동네나 고민이 없어요.</p>'
                '<p><a href="/">처음 화면으로 가기</a> · <a href="/map">지도에서 보기</a></p>'
                '<p>출처: GenRank.com</p></body></html>')
        return 404, body
    title, desc, canonical_path, summary = meta
    url = SITE + canonical_path
    shell = re.sub(r"<title>.*?</title>", f"<title>{_esc(title)}</title>", shell, count=1)
    shell = re.sub(r'(<meta name="description" content=")[^"]*(")',
                   lambda m: m.group(1) + _esc(desc) + m.group(2), shell, count=1)
    shell = re.sub(r'(<meta property="og:title" content=")[^"]*(")',
                   lambda m: m.group(1) + _esc(title) + m.group(2), shell, count=1)
    shell = re.sub(r'(<meta property="og:description" content=")[^"]*(")',
                   lambda m: m.group(1) + _esc(desc) + m.group(2), shell, count=1)
    shell = re.sub(r'(<meta property="og:url" content=")[^"]*(")',
                   lambda m: m.group(1) + _esc(url) + m.group(2), shell, count=1)
    shell = re.sub(r'(<link rel="canonical" id="canonical" href=")[^"]*(")',
                   lambda m: m.group(1) + _esc(url) + m.group(2), shell, count=1)
    ssr = (f'<section class="ssr-summary" id="ssr-summary">{summary}'
           f'<p><a href="/">우리 동네도 그런지 보기</a></p></section>')
    shell = shell.replace("<main>", "<main>\n" + ssr, 1)
    return 200, shell

def sitemap_xml():
    """지역·고민 주소 전부를 데이터에서 생성한다(정적 파일과 어긋나지 않게)."""
    data = _discovery()
    base = "https://genrank-third-move.vercel.app"
    urls = ["/", "/map"] + [f"/c/{k}" for k in data["concerns"]]
    urls += [f"/r/{r['slug']}" for r in data["regions"]]
    urls += [f"/r/{r['slug']}/{k}" for r in data["regions"] for k in data["concerns"]]
    body = "".join(f"<url><loc>{base}{u}</loc></url>" for u in urls)
    return ('<?xml version="1.0" encoding="UTF-8"?>'
            '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">'
            + body + "</urlset>")


class Handler(SimpleHTTPRequestHandler):
    def __init__(self, *a, **kw):
        super().__init__(*a, directory=str(ROOT), **kw)

    def _send(self, status, body, content_type, cache=None):
        raw = body.encode("utf-8") if isinstance(body, str) else body
        self.send_response(status)
        self.send_header("Content-Type", content_type)
        self.send_header("Content-Length", str(len(raw)))
        self.send_header("X-Content-Type-Options", "nosniff")
        if cache:
            self.send_header("Cache-Control", cache)
        self.end_headers()
        self.wfile.write(raw)

    def do_GET(self):
        parsed = urllib.parse.urlparse(self.path)
        if parsed.path == "/api/snapshot":
            return self._send(200, json.dumps(snapshot(), ensure_ascii=False),
                              "application/json; charset=utf-8",
                              f"public, s-maxage={cache_seconds()}, stale-while-revalidate=86400")
        if parsed.path == "/api/regional":
            q = urllib.parse.parse_qs(parsed.query)
            return self._send(200, json.dumps(
                regional(q.get("leaf", [""])[0], q.get("region", [""])[0]),
                ensure_ascii=False), "application/json; charset=utf-8",
                f"public, s-maxage={cache_seconds()}, stale-while-revalidate=86400")
        if parsed.path == "/sitemap.xml":
            return self._send(200, sitemap_xml(), "application/xml; charset=utf-8",
                              "public, s-maxage=3600, stale-while-revalidate=86400")
        if parsed.path == "/map" or parsed.path.startswith(("/r/", "/c/")):
            status, body = render_page(parsed.path)
            return self._send(status, body, "text/html; charset=utf-8",
                              "public, s-maxage=3600, stale-while-revalidate=86400")
        super().do_GET()

    def log_message(self, fmt, *args):
        print(fmt % args)


if __name__ == "__main__":
    port = int(os.environ.get("PORT", "8765"))
    print(f"묻지 않은 강남: http://127.0.0.1:{port}")
    ThreadingHTTPServer(("127.0.0.1", port), Handler).serve_forever()
