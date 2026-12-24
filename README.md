# 묻지 않은 강남

AI에게 학원을 물으면 왜 강남이 나올까. 교육 질문 91개에는 강남이 한 번도 나오지 않는데, AI 답변 546개 중 31.9%가 강남·대치·목동을 말한다. 가격 숫자를 말하는 답변은 9.9%뿐이다. 입시학원 지역 질문이 있는 지역은 전국 84곳 중 대구 1곳뿐이고 서울 25개 구는 0곳이다.

동네와 고민 딱 두 가지만 고르면 맞춤형 결과 카드가 한 번에 나온다. AI가 우리 동네를 아는지, 선택지별(동네에서 찾기·강남으로 다니기·온라인·동네에서 만들기) 한 달 돈과 시간이 얼마인지 보여주고, AI가 말하지 않은 것(가격·환불·통학·또래) 체크리스트와 결과 화면에 바로 보이는 공유 카드 미리보기·상담 일정 파일로 이어진다. 나이·예산은 결과 안에서 선택으로 바꿔 볼 수 있다.

출처: GenRank.com · 2026-12-20 측정 주 · 방법론 v7.2

## 실행

```bash
python3 server.py
# http://127.0.0.1:8765
```

## 데이터와 GenRank.com API

- `data/discovery.json`: 2026-12-24에 API로 분석한 발견 수치. `build_data.py`로 재생성한다 (`GENRANK_API_KEY=... python3 build_data.py`).
- 쓴 경로: `GET /api/v2/categories`, `/regions`, `/categories/services-education/questions`, `/questions/results` (답변 원문 분석), 지역 질문 `/questions/results?slugs={leaf}--{region}`.
- `GENRANK_API_KEY` 환경변수가 있으면 서버가 카테고리·지역을 API로 갱신하고 지역 답변을 실시간으로 읽는다. 없으면 분석 스냅샷으로 동작한다.
- 키는 서버에만 두고 브라우저와 저장소에 넣지 않는다.
- 화면에 "출처: GenRank.com"과 측정 주를 표시하고, 카테고리·지역·질문·업체 페이지로 링크한다.
- AI 추천 순위는 품질·판매 순위가 아니다.

## 주소와 공유

- 지역·고민별 주소: `/r/{지역}/{고민}` (예: `/r/seoul-yangcheon/testprep`), 고민만 `/c/{고민}`, 지역만 `/r/{지역}`. 결과 링크에는 나이·예산·선택지가 쿼리로 붙는다.
- 공유 미리보기 이미지 `og.png`, `sitemap.xml`(지역·고민 조합 680개), `robots.txt`.
- 비용 계산 근거: 통계청·교육부 「2024년 초중고 사교육비 조사」(참여학생 월평균 59.2만 원 등). 교통비·부모 시간은 가정임을 화면에 표시한다.

## 배포

Vercel serverless 구조다. 정적 파일(index.html·app.js·style.css)과 `api/snapshot.py`·`api/regional.py` 함수가 함께 배포된다. 배포 프로젝트 환경변수에 `GENRANK_API_KEY`를 넣어야 실제 API 응답으로 동작한다.

## 쓴 도구 (AI 코딩 도구 사용 범위)

- 도구: Muse (AI 코딩 도구)
- AI가 한 범위: 데이터 분석, 아이디어 구체화, 기획안·README 문구, HTML/CSS/JavaScript/Python 코드 작성, GenRank.com API 연동 코드, 테스트 작성
- 사람이 한 범위: 주제와 방향 결정(맹모삼천지교·기회비용), 참가 등록·본인 인증, API 키 발급, 공개·제출 승인
