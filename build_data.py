#!/usr/bin/env python3
"""GenRank.com API로 data/discovery.json을 다시 만든다.

사용: GENRANK_API_KEY=... python3 build_data.py
교육 서비스 질문 전수와 답변 원문을 분석해 강남 언급·가격 누락 비율을
계산하고, 지역 지수에서 고민별 지역 질문 유무를 센다.
키는 환경변수로만 받고 파일에 남기지 않는다.
"""
import json, os, re, sys, time, urllib.request, urllib.parse, collections
from pathlib import Path

API = "https://www.genrank.com/api/v2"
ROOT = Path(__file__).parent
CONCERNS = {
    "english": ("영어학원", "services-education-english"),
    "math": ("수학학원", "services-education-math"),
    "testprep": ("입시학원", "services-education-test-prep"),
    "tutoring": ("과외", "services-education-tutoring"),
    "art": ("미술학원", "services-education-art"),
    "childcare": ("어린이집·유치원", "services-care-childcare"),
    "studycafe": ("스터디카페", "places-study-cafes"),
}

def get(key, path, params):
    url = f"{API}{path}?" + urllib.parse.urlencode(params)
    req = urllib.request.Request(url, headers={"Authorization": f"Bearer {key}"})
    with urllib.request.urlopen(req, timeout=30) as r:
        return json.load(r)

def main():
    key = os.environ.get("GENRANK_API_KEY", "").strip()
    if not key:
        sys.exit("GENRANK_API_KEY 환경변수가 필요합니다")
    cats = get(key, "/categories", {"language": "ko", "limit": 1000})["categories"]
    regs = get(key, "/regions", {"language": "ko"})["regions"]
    questions = get(key, "/categories/services-education/questions",
                    {"language": "ko", "limit": 200})["questions"]
    slugs = [q["slug"] for q in questions]
    results = []
    for i in range(0, len(slugs), 50):
        d = get(key, "/questions/results",
                {"language": "ko", "slugs": ",".join(slugs[i:i + 50])})
        results.extend(d.get("results", []))
        time.sleep(2)
    latest = max(r["week_start"] for r in results)
    current = [r for r in results if r.get("week_start") == latest]
    answers = [x["response_text"] for r in current
               for x in r.get("responses", []) if x.get("response_text")]
    def count(pat):
        return sum(1 for a in answers if re.search(pat, a))
    def pct(n):
        return round(n / len(answers) * 100, 1) if answers else 0
    gangnam = count(r"강남|대치|목동")
    price = count(r"\d[\d,]*\s*(만원|원)")
    refund = count(r"환불|계약|위약")
    commute = count(r"통학|거리|교통|버스|지하철")
    peers = count(r"또래|친구|분위기")
    catmap = {c["key"]: c for c in cats}
    concerns = {}
    for name, (label, leaf) in CONCERNS.items():
        c = catmap[leaf]
        concerns[name] = {
            "label": label, "key": leaf,
            "national_leaders": [{"name": l["name"], "slug": l["slug"],
                                  "score": round(l["score"], 1)} for l in c["leaders"]],
            "regional_regions": sum(1 for r in regs
                if any(l["key"] == leaf and l["published"] for l in r["leaves"])),
            "seoul_districts": sum(1 for r in regs if r["slug"].startswith("seoul-")
                and any(l["key"] == leaf and l["published"] for l in r["leaves"])),
        }
    discovery = {
        "source": "GenRank.com", "week_start": latest,
        "methodology_version": "7.2", "measured_at": time.strftime("%Y-%m-%d"),
        "stats": {
            "education_questions": len(current), "education_answers": len(answers),
            "models": 6, "questions_mentioning_gangnam": sum(1 for r in current if re.search(r"강남|대치|목동", r["question"]["text"])),
            "answers_mentioning_gangnam": gangnam, "gangnam_pct": pct(gangnam),
            "answers_with_price": price, "price_pct": pct(price),
            "answers_with_refund": refund, "refund_pct": pct(refund),
            "answers_with_commute": commute, "commute_pct": pct(commute),
            "answers_with_peers": peers, "peers_pct": pct(peers),
            "regions_total": len(regs), "seoul_districts_total": 25,
            "note": f"{latest} 측정 주, 교육 서비스 전국 질문 {len(current)}개에 대한 "
                    f"AI 답변 {len(answers)}개를 직접 분석했다.",
        },
        "concerns": concerns,
        "regions": [{"slug": r["slug"], "name": r["name_ko"], "level": r["level"],
                     "leaves": [l["key"] for l in r["leaves"] if l["published"]]}
                    for r in regs],
        "regional_examples": (json.loads((ROOT / "data/discovery.json").read_text(encoding="utf-8")).get("regional_examples", {}) if (ROOT / "data/discovery.json").exists() else {}),
    }
    (ROOT / "data/discovery.json").write_text(
        json.dumps(discovery, ensure_ascii=False, indent=1), encoding="utf-8")
    print(f"질문 {len(current)} 답변 {len(answers)} 강남 {gangnam}({pct(gangnam)}%) 가격 {price}({pct(price)}%)")

if __name__ == "__main__":
    main()
