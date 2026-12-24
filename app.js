const $ = (id) => document.getElementById(id);
let data = null, round = 0, picks = [], diagnosis = null;
const won = (n) => Math.round(n / 10000).toLocaleString("ko-KR") + "만 원";
const BASE_FEE = { testprep: 650000, english: 380000, math: 420000, tutoring: 550000, childcare: 450000, art: 220000, studycafe: 150000 };

async function load() {
  try {
    const r = await fetch("/api/snapshot");
    if (!r.ok) throw new Error(r.status);
    data = await r.json();
    $("week").textContent = data.week_start + " 측정 주";
    $("mode").textContent = data.mode === "live"
      ? "GenRank.com API 응답으로 지역·카테고리를 갱신했습니다."
      : "2026-12-24에 분석한 GenRank.com 데이터로 보여줍니다.";
    const sel = $("region");
    for (const reg of data.regions) {
      const o = document.createElement("option");
      o.value = reg.slug; o.textContent = reg.name;
      if (reg.slug === "seoul-yangcheon") o.selected = true;
      sel.appendChild(o);
    }
  } catch (e) {
    $("mode").textContent = "데이터를 읽지 못했습니다. 서버를 켠 뒤 다시 열어 주세요.";
  }
}

function current() {
  const region = data.regions.find(r => r.slug === $("region").value);
  const concern = data.concerns[$("concern").value];
  return { region, concern, age: Number($("age").value), budget: Number($("budget").value) };
}

async function diagnose() {
  if (!data) return;
  const { region, concern } = current();
  const has = region.leaves.includes(concern.key);
  const box = $("diagnosis");
  box.hidden = false;
  const leaders = concern.national_leaders.map(l =>
    `<a href="https://www.genrank.com/ko-kr/e/${encodeURIComponent(l.slug)}">${l.name}</a>`).join(", ");
  let html = "";
  if (has) {
    html = `<p><strong>${region.name}에는 ${concern.label} 지역 질문이 있습니다.</strong>
      전국 84개 지역 중 ${concern.regional_regions}곳에만 있는 질문입니다.
      <a href="https://www.genrank.com/ko-kr/c/${concern.key}/r/${region.slug}">GenRank.com 지역 페이지</a> ·
      <a href="https://www.genrank.com/ko-kr/q/${concern.key}--${region.slug}">질문 페이지</a></p>
      <p id="regional-entities">지역 답변에서 이름이 나온 곳을 읽는 중입니다.</p>`;
  } else {
    html = `<p><strong>${region.name}에는 ${concern.label} 지역 질문이 없습니다.</strong>
      전국 84개 지역 중 이 질문이 있는 곳은 ${concern.regional_regions}곳뿐이고,
      서울 25개 구 중에서는 ${concern.seoul_districts}곳입니다.</p>
      <p>그래서 AI에게 물으면 우리 동네 답이 아니라 전국 답이 옵니다.
      전국 답변에서 이름이 가장 많이 나온 곳은 ${leaders}입니다.
      <a href="https://www.genrank.com/ko-kr/c/${concern.key}">GenRank.com 카테고리 페이지</a></p>
      <p>묻지 않았는데 강남·대치·목동이 나오는 비율은 교육 답변 전체에서 31.9%였습니다.</p>`;
  }
  box.innerHTML = html;
  diagnosis = { region, concern, has };
  if (has) {
    try {
      const r = await fetch(`/api/regional?leaf=${encodeURIComponent(concern.key)}&region=${encodeURIComponent(region.slug)}`);
      const d = await r.json();
      const el = $("regional-entities");
      if (el && d.entities && d.entities.length) {
        el.innerHTML = "지역 답변에서 이름이 나온 곳: " +
          d.entities.map(e => `${e.name} (${e.mentions}회)`).join(", ") +
          `<br><small>질문: ${d.question || ""} · 출처: GenRank.com</small>`;
      } else if (el) {
        el.textContent = "지역 답변을 지금 읽지 못했습니다. 위 지역 페이지에서 확인할 수 있습니다.";
      }
    } catch (e) { /* 지역 페이지 링크로 대체 */ }
  }
  round = 0; picks = [];
  $("ledger-body").innerHTML = "";
  $("ending").hidden = true;
  renderRound();
  $("game").scrollIntoView({ behavior: "smooth" });
}

function ageFactor(age) { return age <= 7 ? 0.8 : age <= 10 ? 1 : age <= 13 ? 1.25 : 1.5; }

function choicesFor() {
  const { region, concern, age, budget } = current();
  const base = BASE_FEE[$("concern").value] * ageFactor(age);
  const seoul = region.slug.startsWith("seoul-");
  const commuteMin = seoul ? 40 : 90;
  const rounds = [
    { q: "첫 번째 선택. 지금 어디에서 시작합니까?", options: [
      { title: `${region.name}에서 버티기`, desc: diagnosis && diagnosis.has ? "지역 데이터가 있는 동네 선택지부터 상담한다." : "지역 데이터가 없으니 직접 발품으로 확인한다.",
        money: base, hours: 4, giveUp: "전국 유명 브랜드의 간판", env: 1 },
      { title: "온라인·인강으로 시작하기", desc: "통학 없이 전국 강의를 듣는다. 또래는 화면 밖에 있다.",
        money: base * 0.45, hours: 8, giveUp: "같은 반 친구와 선생님의 눈", env: 0 },
      { title: "과외 플랫폼으로 맞추기", desc: "아이 수준에 맞춘 1대1. 가격은 상담해야 안다.",
        money: base * 1.3, hours: 2, giveUp: "또래와 경쟁하는 분위기", env: 0 },
    ]},
    { q: "두 번째 선택. 옆집 아이가 강남으로 간다고 합니다.", options: [
      { title: "강남·목동으로 통학하기", desc: `편도 약 ${commuteMin}분 가정. 아이 시간과 부모 저녁이 함께 간다.`,
        money: base * 1.6 + 120000, hours: commuteMin * 2 * 12 / 60, giveUp: "아이의 저녁과 부모의 시간", env: 2 },
      { title: "학군지로 이사하기", desc: "보증금 차액의 기회비용까지 장부에 적는다. 연 4% 가정.",
        money: base * 1.4 + 30000000 * 0.04 / 12, hours: 6, giveUp: "익숙한 동네와 친구, 보증금의 다른 쓰임", env: 2 },
      { title: "동네에서 서당 만들기", desc: "독서 모임, 또래 스터디, 도서관 루틴을 부모가 설계한다.",
        money: base * 0.5, hours: 16, giveUp: "부모의 주말과 설계 노동", env: 1 },
    ]},
    { q: "세 번째 선택. 1년이 지났습니다. 계속합니까?", options: [
      { title: "같은 속도로 유지하기", desc: "지금 비용을 12개월 더 낸다.",
        money: 0, hours: 0, giveUp: "다른 미래를 상상할 여유", env: 1, keep: true },
      { title: "절반으로 줄이기", desc: "과목을 줄이고 아이 시간을 되찾는다.",
        money: -base * 0.5, hours: -4, giveUp: "선행 속도와 불안의 해소", env: 0 },
      { title: "멈추고 다시 묻기", desc: "아이에게 직접 묻고, 한 학기 쉬며 관찰한다.",
        money: -base, hours: 4, giveUp: "남들보다 뒤처질지도 모른다는 감각", env: 1 },
    ]},
  ];
  return rounds[round];
}

function renderRound() {
  const r = choicesFor();
  $("game").hidden = false;
  $("ledger").hidden = picks.length === 0;
  $("round").textContent = `${round + 1}번째 선택 / 3`;
  $("question").textContent = r.q;
  const box = $("choices"); box.innerHTML = "";
  for (const o of r.options) {
    const b = document.createElement("button");
    b.className = "choice"; b.type = "button";
    const moneyTxt = o.keep ? "지금 월 비용 유지" : `월 ${o.money >= 0 ? "+" : "−"}${won(Math.abs(o.money))}`;
    b.innerHTML = `<strong>${o.title}</strong><span>${o.desc}</span><span>${moneyTxt} · 월 ${o.hours >= 0 ? "+" : "−"}${Math.abs(o.hours).toFixed(0)}시간 · 포기: ${o.giveUp}</span>`;
    b.onclick = () => pick(o);
    box.appendChild(b);
  }
}

function totals() {
  return {
    money: picks.reduce((s, p) => s + p.money, 0),
    hours: picks.reduce((s, p) => s + p.hours, 0),
    env: picks.reduce((s, p) => s + p.env, 0),
  };
}

function pick(o) {
  picks.push(o);
  const tr = document.createElement("tr");
  tr.innerHTML = `<td>${o.title}</td><td>${o.keep ? "유지" : (o.money >= 0 ? "+" : "−") + won(Math.abs(o.money))}</td><td>${o.hours >= 0 ? "+" : "−"}${Math.abs(o.hours).toFixed(0)}시간</td><td>${o.giveUp}</td>`;
  $("ledger-body").appendChild(tr);
  const t = totals();
  $("total-money").textContent = won(t.money) + " / 월";
  $("total-time").textContent = t.hours.toFixed(0) + "시간 / 월";
  $("total-note").textContent = `연 ${won(t.money * 12)}`;
  round++;
  if (round < 3) renderRound(); else ending();
}

const CHECKS = [
  "월 수강료와 교재비·셔틀비를 숫자로 받았는가 (가격을 말한 AI 답변 9.9%)",
  "환불 규정과 중도 해지 조건을 문서로 받았는가 (환불을 말한 답변 14.5%)",
  "통학 동선을 아이와 함께 실제로 걸어 봤는가 (통학을 말한 답변 17.9%)",
  "같은 반 또래 분위기를 수업 참관으로 봤는가 (또래를 말한 답변 12.8%)",
  "레벨테스트 결과를 점수가 아니라 다음 단계로 설명 들었는가",
  "우리 동네 선택지와 비교한 표를 만들었는가",
];

function ending() {
  $("game").hidden = true; $("ending").hidden = false;
  const { region, concern, age, budget } = current();
  const t = totals();
  const over = t.money > budget;
  let title, body;
  if (over && t.hours >= 24) {
    title = "돈도 시간도 예산을 넘었습니다";
    body = `월 ${won(t.money)}, 월 ${t.hours.toFixed(0)}시간. 예산 ${won(budget)}을 넘고 아이 저녁까지 장부에 들어갔습니다. 강남으로 가는 비용은 보이지만, 이 속도를 몇 년 유지할 수 있는지가 진짜 질문입니다.`;
  } else if (over) {
    title = "예산보다 비싼 선택입니다";
    body = `월 ${won(t.money)}로 예산 ${won(budget)}을 ${won(t.money - budget)} 넘습니다. 연으로 보면 ${won(t.money * 12)}입니다. 포기하는 것이 눈에 보이는 선택이니, 무엇을 줄일지 정하면 지속할 수 있습니다.`;
  } else if (t.env >= 4) {
    title = "환경을 산 선택입니다";
    body = `월 ${won(t.money)}, 연 ${won(t.money * 12)}. 예산 안에서 또래와 분위기를 사는 쪽을 골랐습니다. 서당은 주소가 아니라 사람이지만, 그 사람을 만나는 데는 값이 듭니다.`;
  } else {
    title = "동네에서 서당을 만드는 선택입니다";
    body = `월 ${won(t.money)}, 연 ${won(t.money * 12)}. 가지 않는 비용은 보이지 않지만, 부모 시간 월 ${t.hours.toFixed(0)}시간이 그 값을 대신 냅니다. 아이 옆에 어떤 어른과 또래를 둘 것인가가 핵심입니다.`;
  }
  $("ending-title").textContent = title;
  $("ending-body").textContent =
    `${region.name}에서 ${age}세 아이의 ${concern.label} 고민으로 세 번 골랐습니다. ` + body +
    ` AI 답변 546개 중 31.9%가 묻지 않은 강남을 말했고, 가격을 말한 답변은 9.9%뿐이었습니다.`;
  const ul = $("checklist"); ul.innerHTML = "";
  CHECKS.forEach((c, i) => {
    const li = document.createElement("li");
    li.innerHTML = `<label><input type="checkbox" id="check-${i}"> ${c}</label>`;
    ul.appendChild(li);
  });
  ul.onchange = () => {
    const done = ul.querySelectorAll("input:checked").length;
    $("check-progress").textContent = `${done} / ${CHECKS.length} 확인했습니다.`;
  };
  $("ending").scrollIntoView({ behavior: "smooth" });
}

$("diagnose").onclick = diagnose;
$("again").onclick = () => location.reload();
$("copy").onclick = async () => {
  await navigator.clipboard.writeText($("ending-title").textContent + "\n" + $("ending-body").textContent + "\n출처: GenRank.com");
  $("copied").textContent = "복사했습니다. 블로그나 SNS에 붙여 넣을 수 있습니다.";
};
$("ics").onclick = () => {
  const d = new Date(Date.now() + 7 * 86400000);
  const stamp = d.toISOString().replace(/[-:]/g, "").split(".")[0] + "Z";
  const ics = ["BEGIN:VCALENDAR", "VERSION:2.0", "BEGIN:VEVENT", "UID:genrank-" + Date.now(),
    "DTSTAMP:" + stamp, "DTSTART:" + stamp,
    "SUMMARY:학원 상담 - 가격·환불·통학·또래 확인",
    "DESCRIPTION:AI가 말하지 않은 것 확인: " + CHECKS.join(" / "),
    "END:VEVENT", "END:VCALENDAR"].join("\r\n");
  const a = document.createElement("a");
  a.href = URL.createObjectURL(new Blob([ics], { type: "text/calendar" }));
  a.download = "학원상담_체크리스트.ics"; a.click();
};
$("share-card").onclick = () => {
  const c = $("card"), ctx = c.getContext("2d");
  ctx.fillStyle = "#f7f2e9"; ctx.fillRect(0, 0, 1200, 630);
  ctx.fillStyle = "#8a3324"; ctx.font = "700 34px sans-serif";
  ctx.fillText("묻지 않은 강남", 70, 100);
  ctx.fillStyle = "#1d1a16"; ctx.font = "700 64px sans-serif";
  ctx.fillText($("ending-title").textContent, 70, 200);
  ctx.font = "34px sans-serif";
  const t = totals();
  ctx.fillText(`월 ${won(t.money)} · 연 ${won(t.money * 12)} · 월 ${t.hours.toFixed(0)}시간`, 70, 300);
  ctx.fillText("AI 답변 31.9%는 묻지 않은 강남을 말했다", 70, 380);
  ctx.fillText("가격을 말한 답변은 9.9%뿐이었다", 70, 440);
  ctx.font = "28px sans-serif"; ctx.fillStyle = "#5c5347";
  ctx.fillText("출처: GenRank.com · 2026-12-20 측정 주", 70, 550);
  const a = document.createElement("a");
  a.href = c.toDataURL("image/png"); a.download = "묻지않은강남_공유카드.png"; a.click();
  $("copied").textContent = "공유 카드 이미지를 만들었습니다.";
};
load();
