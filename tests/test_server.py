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
    assert "og:image" in html and "두 가지만 고르면" in html
    assert (root / "og.png").stat().st_size > 10000
    assert "/r/" in (root / "sitemap.xml").read_text(encoding="utf-8")
    assert "rewrites" in (root / "vercel.json").read_text(encoding="utf-8")
    js = (root / "app.js").read_text(encoding="utf-8")
    assert "2024년 초중고 사교육비 조사" in js or "통계청" in html

def test_map_view():
    root = Path(__file__).parent.parent
    html = (root / "index.html").read_text(encoding="utf-8")
    js = (root / "app.js").read_text(encoding="utf-8")
    assert 'id="screen-map"' in html and "지도에서 보기" in html
    assert "서울 25개 구" in html and "대구만 있어요" in js
    d = server.snapshot()
    for reg in d["regions"]:
        assert reg["slug"] in js, reg["slug"]
    assert "/map" in (root / "vercel.json").read_text(encoding="utf-8")
