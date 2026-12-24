import sys
from pathlib import Path
sys.path.insert(0, str(Path(__file__).parent.parent))
import server

def test_discovery_snapshot():
    d = server.snapshot()
    assert d["source"] == "GenRank.com"
    s = d["stats"]
    assert s["education_questions"] == 91
    assert s["education_answers"] == 546
    assert s["answers_mentioning_gangnam"] == 174
    assert s["gangnam_pct"] == 31.9
    assert s["price_pct"] == 9.9
    assert s["testprep_gangnam_pct"] == 60.3
    assert s["gangnam_answers_price_pct"] == 6.3
    assert s["model_gangnam_min_pct"] == 9.9
    assert s["model_gangnam_max_pct"] == 46.2
    assert s["shuttle_pct"] == 2.0
    assert d["concerns"]["testprep"]["regional_regions"] == 1
    assert d["concerns"]["testprep"]["seoul_districts"] == 0
    assert len(d["regions"]) == 84

def test_regional_example():
    d = server.regional("services-education-english", "seoul-yangcheon")
    assert d["entities"], d
    assert "목동" in d["question"]

def test_no_key_in_files():
    root = Path(__file__).parent.parent
    for p in root.rglob("*"):
        if p.is_file() and ".git" not in p.parts and p.suffix in {".py", ".js", ".html", ".md", ".json", ".css"}:
            assert "grk" + "_" not in p.read_text(encoding="utf-8", errors="ignore"), p

def test_share_and_seo_assets():
    root = Path(__file__).parent.parent
    html = (root / "index.html").read_text(encoding="utf-8")
    assert 'class="share-preview"' in html and "hidden" not in html.split('id="card"')[1].split(">")[0]
    assert "og:image" in html and "딱 두 번만 누르면" in html
    assert (root / "og.png").stat().st_size > 10000
    assert "/r/" in (root / "sitemap.xml").read_text(encoding="utf-8")
    assert "rewrites" in (root / "vercel.json").read_text(encoding="utf-8")
    js = (root / "app.js").read_text(encoding="utf-8")
    assert "2024년 초중고 사교육비 조사" in js or "통계청" in html

def test_map_view():
    root = Path(__file__).parent.parent
    html = (root / "index.html").read_text(encoding="utf-8")
    js = (root / "app.js").read_text(encoding="utf-8")
    assert 'id="screen-map"' in html and "지도로 한눈에 보기" in html
    assert "서울 25개 구" in html and "대구만 파래요" in js
    d = server.snapshot()
    for reg in d["regions"]:
        assert reg["slug"] in js, reg["slug"]
    assert "/map" in (root / "vercel.json").read_text(encoding="utf-8")

def test_ssr_pages_have_own_meta_and_body():
    status, body = server.render_page("/r/seoul-yangcheon/testprep")
    assert status == 200
    assert "<title>양천구 입시학원" in body
    assert 'rel="canonical" id="canonical" href="https://genrank-third-move.vercel.app/r/seoul-yangcheon/testprep"' in body
    assert "AI 답변에 우리 동네가 없어요" in body and "출처: GenRank.com" in body
    assert "genrank.com/ko-kr/c/services-education-test-prep" in body
    status, body = server.render_page("/r/daegu/testprep")
    assert status == 200 and "AI 답변에 우리 동네가 나와요" in body
    assert "genrank.com/ko-kr/q/services-education-test-prep--daegu" in body
    status, body = server.render_page("/map")
    assert status == 200 and "서울 25개 구 중 0곳" in body
    status, body = server.render_page("/c/english")
    assert status == 200 and "영어학원" in body and "54곳" in body
    status, _ = server.render_page("/r/nope/testprep")
    assert status == 404
    status, _ = server.render_page("/r/seoul-yangcheon/nope")
    assert status == 404

def test_cache_until_next_measurement():
    from datetime import datetime
    # 2026-12-24 목요일 -> 다음 월요일 12-28 00:00 KST까지
    secs = server.cache_seconds(datetime(2026, 12, 24, 12, 0, tzinfo=server.KST))
    assert secs == 3 * 86400 + 12 * 3600, secs
    assert 3600 <= server.cache_seconds() <= 7 * 86400

def test_analyze_answers_recomputes_discovery():
    results = [
        {"week_start": "2026-12-20", "question": {"text": "영어학원 추천해 줘"},
         "responses": [{"response_text": "강남 대치 학원이 좋아요. 월 50만원입니다."},
                       {"response_text": "동네 학원을 보세요."}]},
        {"week_start": "2026-12-13", "question": {"text": "옛 질문"},
         "responses": [{"response_text": "강남"}]},
    ]
    week, stats = server.analyze_answers(results)
    assert week == "2026-12-20"
    assert stats["education_questions"] == 1 and stats["education_answers"] == 2
    assert stats["questions_mentioning_gangnam"] == 0
    assert stats["answers_mentioning_gangnam"] == 1 and stats["gangnam_pct"] == 50.0
    assert stats["answers_with_price"] == 1

def test_regional_rejects_unknown_slug():
    d = server.regional("nope", "seoul-yangcheon")
    assert d["entities"] == [] and "error" in d

def test_next_actions_and_return_reason_in_app():
    root = Path(__file__).parent.parent
    html = (root / "index.html").read_text(encoding="utf-8")
    js = (root / "app.js").read_text(encoding="utf-8")
    assert "0번" in html and "174번" in html
    assert "네이버 지도에서" in html and "상담할 때 물어볼 것 복사하기" in html
    assert "gangnam-last" in js and "지난번에 본" in js
    assert "다음 측정은 일요일" in js
    assert "/map</loc>" in (root / "sitemap.xml").read_text(encoding="utf-8")
    assert "api/page" in (root / "vercel.json").read_text(encoding="utf-8")

def test_ai_prompt_and_evidence_bars():
    root = Path(__file__).parent.parent
    html = (root / "index.html").read_text(encoding="utf-8")
    js = (root / "app.js").read_text(encoding="utf-8")
    assert "이렇게 다시 물으면" in html and 'id="copy-prompt"' in html
    assert "강남·대치·목동 학원은 빼고" in js
    assert "월 수강료와 교재비·셔틀비" in js and "모르는 정보는 모른다고" in js
    assert "evidenceBars" in js and "입시 답변에서 강남을 말한 비율" in js

def test_app_js_ids_exist_in_html():
    import re
    root = Path(__file__).parent.parent
    html = (root / "index.html").read_text(encoding="utf-8")
    js = (root / "app.js").read_text(encoding="utf-8")
    dynamic = {"regional-entities", "ssr-summary"}  # JS/SSR이 만드는 요소
    for el_id in sorted(set(re.findall(r'\$\("([^"]+)"\)', js)) - dynamic):
        assert f'id="{el_id}"' in html, el_id
    assert "CHECKS_BY_CONCERN" in js and "nearGangnam" in js
    assert "AI는 우리 동네를 몰라요" not in js

def test_sitemap_generated_from_data():
    xml = server.sitemap_xml()
    assert xml.count("<url>") == 681
    assert "/map</loc>" in xml and "/r/seoul-yangcheon/testprep</loc>" in xml


def test_mom_copy_is_immediate():
    root = Path(__file__).parent.parent
    html = (root / "index.html").read_text(encoding="utf-8")
    js = (root / "app.js").read_text(encoding="utf-8")
    assert "강남 학원," in html and "물어본 적 없죠?" in html
    assert "우리 동네도 그런지 보기" in js
    assert "AI 답변에 우리 동네가 없어요" in js
    for jargon in ["동네 답", "전국 답", "결과 카드"]:
        assert jargon not in html and jargon not in js
