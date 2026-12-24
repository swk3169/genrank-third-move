const $ = (id) => document.getElementById(id);
let data = null, round = 0, picks = [], diagnosis = null;
const state = { region: null, concernKey: null, age: 10, budget: 500000 };
const won = (n) => Math.round(n / 10000).toLocaleString("ko-KR") + "만 원";
const BASE_FEE = { testprep: 650000, english: 380000, math: 420000, tutoring: 550000, childcare: 450000, art: 220000, studycafe: 150000 };
const CONCERNS = [
  ["testprep", "입시학원", "중·고등 입시 준비"],
  ["english", "영어학원", "영어 실력과 습관"],
  ["math", "수학학원", "수학 선행과 복습"],
  ["tutoring", "과외", "우리 아이에게 맞춘 1대1"],
  ["childcare", "어린이집·유치원", "어린아이 돌봄과 교육"],
  ["art", "미술학원", "미술과 창의력"],
  ["studycafe", "스터디카페", "혼자 공부할 자리"],
];
const AGES = [
  [7, "7세 이하", "유치원·어린이집"],
  [8, "초등 저학년", "1~3학년쯤"],
  [11, "초등 고학년", "4~6학년쯤"],
  [14, "중학생", ""],
  [17, "고등학생", ""],
];
const BUDGETS = [
  [200000, "20만 원 이하", "부담 없이 시작하고 싶어요"],
  [500000, "50만 원쯤", "보통 학원 한두 곳"],
  [1000000, "100만 원쯤", "여러 과목도 가능해요"],
  [2000000, "200만 원 이상", "환경에 투자할 수 있어요"],
];
const POPULAR = ["seoul-yangcheon", "seoul-gangnam", "seoul-seocho", "seoul-songpa",
  "gg-bundang", "gg-suwon", "busan-haeundae", "daegu-suseong"];

/* 화면 이동 */
const FLOW = ["hero", "region", "concern", "age", "budget", "diagnosis", "game", "result"];
let screen = "hero";
function show(name) {
  screen = name;
  document.querySelectorAll(".screen").forEach(s => s.classList.toggle("active", s.id === "screen-" + name));
  const i = FLOW.indexOf(name);
  $("back").hidden = i === 0;
  $("progress").hidden = i === 0;
  $("progress-bar").style.width = (i / (FLOW.length - 1) * 100) + "%";
  window.scrollTo({ top: 0 });
}
$("back").onclick = () => {
  const i = FLOW.indexOf(screen);
  if (screen === "game" && round > 0) { round--; picks.pop(); renderRound(); return; }
  if (i > 0) show(FLOW[i - 1]);
};
$("start").onclick = () => show("region");

async function load() {
  try {
    const r = await fetch("/api/snapshot");
    if (!r.ok) throw new Error(r.status);
    data = await r.json();
    $("week").textContent = data.week_start + " 측정 주";
    $("mode").textContent = data.mode === "live" ? "" : "";
    renderRegions("");
    renderOptions();
  } catch (e) {
    $("mode").textContent = "데이터를 읽지 못했어요. 잠시 뒤 다시 열어주세요.";
  }
}

function pickRegion(reg) {
  state.region = reg;
  show("concern");
}
function renderRegions(q) {
  const pop = $("region-popular"); pop.innerHTML = "";
  for (const slug of POPULAR) {
    const reg = data.regions.find(r => r.slug === slug);
    if (!reg) continue;
    const b = document.createElement("button");
    b.className = "chip"; b.type = "button"; b.textContent = reg.name;
    b.onclick = () => pickRegion(reg);
    pop.appendChild(b);
  }
  const list = $("region-list"); list.innerHTML = "";
  const sorted = [...data.regions].sort((a, b) => a.name.localeCompare(b.name, "ko"));
  for (const reg of sorted) {
    if (q && !reg.name.includes(q)) continue;
    const b = document.createElement("button");
    b.className = "row"; b.type = "button"; b.textContent = reg.name;
    b.onclick = () => pickRegion(reg);
    list.appendChild(b);
  }
  if (!list.children.length) list.innerHTML = '<p class="sub">찾는 동네가 없어요. 가까운 큰 지역을 골라주세요.</p>';
}
$("region-search").addEventListener("input", (e) => data && renderRegions(e.target.value.trim()));

function optionButton(title, desc, meta, onclick) {
  const b = document.createElement("button");
  b.className = "option"; b.type = "button";
  b.innerHTML = `<strong>${title}</strong>` +
    (desc ? `<span>${desc}</span>` : "") +
    (meta ? `<span class="meta">${meta}</span>` : "");
  b.onclick = onclick;
  return b;
}
function renderOptions() {
  const c = $("concern-options"); c.innerHTML = "";
  for (const [key, label, desc] of CONCERNS) {
    c.appendChild(optionButton(label, desc, "", () => { state.concernKey = key; show("age"); }));
  }
  const a = $("age-options"); a.innerHTML = "";
  for (const [age, label, desc] of AGES) {
    a.appendChild(optionButton(label, desc, "", () => { state.age = age; show("budget"); }));
  }
  const b = $("budget-options"); b.innerHTML = "";
  for (const [budget, label, desc] of BUDGETS) {
    b.appendChild(optionButton(label, desc, "", () => { state.budget = budget; diagnose(); }));
  }
}

function current() {
  return { region: state.region, concern: data.concerns[state.concernKey], age: state.age, budget: state.budget };
}

async function diagnose() {
  if (!data || !state.region) return;
  const { region, concern } = current();
  const has = region.leaves.includes(concern.key);
  diagnosis = { region, concern, has };
  const leaders = concern.national_leaders.map(l =>
    `<a href="https://www.genrank.com/ko-kr/e/${encodeURIComponent(l.slug)}">${l.name}</a>`).join("");
  let html;
  if (has) {
    html = `<div class="diag-card">
      <span class="badge">우리 동네 답이 있어요</span>
      <h2>${region.name} ${concern.label},<br>AI가 동네 답을 해요</h2>
      <p>전국 84개 지역 중 ${concern.regional_regions}곳에만 있는 지역 질문이에요.</p>
      <p id="regional-entities">동네 답변에서 이름이 나온 곳을 읽고 있어요.</p>
      <p class="links"><a href="https://www.genrank.com/ko-kr/c/${concern.key}/r/${region.slug}">동네 페이지 보기</a> ·
      <a href="https://www.genrank.com/ko-kr/q/${concern.key}--${region.slug}">질문 페이지 보기</a></p>
      <p>출처: GenRank.com</p></div>`;
  } else {
    html = `<div class="diag-card">
      <span class="badge">우리 동네 답이 없어요</span>
      <h2>${region.name} ${concern.label},<br>AI는 전국 답을 해요</h2>
      <p>이 질문에 동네 답이 있는 곳은 전국 84개 지역 중 ${concern.regional_regions}곳뿐이에요. 그래서 물어보면 우리 동네가 아니라 유명한 곳 이름이 나와요.</p>
      <p>전국 답변에서 이름이 많이 나온 곳</p>
      <div class="leaders">${leaders}</div>
      <p class="links"><a href="https://www.genrank.com/ko-kr/c/${concern.key}">카테고리 페이지 보기</a></p>
      <p>출처: GenRank.com</p></div>`;
  }
  $("diagnosis-card").innerHTML = html;
  show("diagnosis");
  if (has) {
    try {
      const r = await fetch(`/api/regional?leaf=${encodeURIComponent(concern.key)}&region=${encodeURIComponent(region.slug)}`);
      const d = await r.json();
      const el = $("regional-entities");
      if (el && d.entities && d.entities.length) {
        el.innerHTML = "동네 답변에서 이름이 나온 곳<br><strong>" +
          d.entities.map(e => `${e.name}`).join(", ") + "</strong>";
      } else if (el) {
        el.textContent = "동네 페이지에서 직접 확인할 수 있어요.";
      }
    } catch (e) { /* 링크로 대체 */ }
  }
}
$("to-game").onclick = () => { round = 0; picks = []; show("game"); renderRound(); };

function ageFactor(age) { return age <= 7 ? 0.8 : age <= 10 ? 1 : age <= 13 ? 1.25 : 1.5; }

function choicesFor() {
  const { region, concern, age } = current();
  const base = BASE_FEE[state.concernKey] * ageFactor(age);
  const seoul = region.slug.startsWith("seoul-");
  const commuteMin = seoul ? 40 : 90;
  const rounds = [
    { q: "어디서 시작할까요?", options: [
      { title: `${region.name}에서 찾기`, desc: diagnosis && diagnosis.has ? "동네 답이 있으니 가까운 곳부터 상담해요." : "동네 답이 없으니 직접 발품으로 확인해요.",
        money: base, hours: 4, giveUp: "유명한 브랜드 간판", env: 1 },
      { title: "온라인 강의로 시작하기", desc: "집에서 전국 강의를 들어요. 친구는 화면 밖에 있어요.",
        money: base * 0.45, hours: 8, giveUp: "같은 반 친구와 선생님 눈", env: 0 },
      { title: "과외로 맞추기", desc: "우리 아이 수준에 딱 맞춘 1대1이에요.",
        money: base * 1.3, hours: 2, giveUp: "친구들과 경쟁하는 분위기", env: 0 },
    ]},
    { q: "옆집 아이가 강남으로 간대요.\n어떻게 할까요?", options: [
      { title: "강남·목동으로 다니기", desc: `편도 약 ${commuteMin}분이에요. 아이 저녁과 부모 시간이 함께 가요.`,
        money: base * 1.6 + 120000, hours: commuteMin * 2 * 12 / 60, giveUp: "아이의 저녁 시간", env: 2 },
      { title: "학군지로 이사하기", desc: "집값 차이까지 돈으로 계산해요.",
        money: base * 1.4 + 30000000 * 0.04 / 12, hours: 6, giveUp: "익숙한 동네와 친구", env: 2 },
      { title: "동네에서 모임 만들기", desc: "독서 모임, 친구 스터디, 도서관 습관을 부모가 만들어요.",
        money: base * 0.5, hours: 16, giveUp: "부모의 주말 시간", env: 1 },
    ]},
    { q: "1년이 지났어요.\n계속할까요?", options: [
      { title: "지금처럼 계속하기", desc: "지금 비용을 1년 더 내요.",
        money: 0, hours: 0, giveUp: "다른 선택을 상상할 여유", env: 1, keep: true },
      { title: "절반으로 줄이기", desc: "과목을 줄이고 아이 시간을 되찾아요.",
        money: -base * 0.5, hours: -4, giveUp: "빠른 선행 속도", env: 0 },
      { title: "잠시 멈추고 아이에게 묻기", desc: "한 학기 쉬면서 아이를 살펴봐요.",
        money: -base, hours: 4, giveUp: "뒤처질지도 모른다는 불안", env: 1 },
    ]},
  ];
  return rounds[round];
}

function renderRound() {
  const r = choicesFor();
  $("round-label").textContent = `선택 ${round + 1} / 3`;
  $("question").innerHTML = r.q.replace("\n", "<br>");
  const box = $("choices"); box.innerHTML = "";
  for (const o of r.options) {
    const moneyTxt = o.keep ? "지금 비용 그대로" : `한 달 ${o.money >= 0 ? "+" : "−"}${won(Math.abs(o.money))}`;
    const timeTxt = o.hours === 0 ? "" : ` · 시간 ${o.hours >= 0 ? "+" : "−"}${Math.abs(o.hours).toFixed(0)}시간`;
    box.appendChild(optionButton(o.title, o.desc, moneyTxt + timeTxt, () => pick(o)));
  }
  window.scrollTo({ top: 0 });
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
  round++;
  if (round < 3) renderRound(); else ending();
}

const CHECKS = [
  "월 수강료, 교재비, 셔틀비를 숫자로 받았나요?",
  "환불 규정과 그만둘 때 조건을 문서로 받았나요?",
  "아이와 함께 학원까지 실제로 걸어봤나요?",
  "수업을 참관해서 친구들 분위기를 봤나요?",
  "레벨테스트 결과를 다음 단계까지 설명 들었나요?",
  "우리 동네 다른 곳과 비교해봤나요?",
];

function ending() {
  const { region, concern, budget } = current();
  const t = totals();
  const over = t.money > budget;
  let title, body;
  if (over && t.hours >= 24) {
    title = "돈도 시간도\n예산을 넘었어요";
    body = `예산 ${won(budget)}을 넘고, 아이 저녁 시간까지 쓰고 있어요. 이 속도를 몇 년 유지할 수 있는지가 진짜 질문이에요.`;
  } else if (over) {
    title = "예산보다\n비싼 선택이에요";
    body = `예산보다 한 달 ${won(t.money - budget)} 더 들어요. 무엇을 줄일지 정하면 오래 유지할 수 있어요.`;
  } else if (t.env >= 4) {
    title = "환경을 산\n선택이에요";
    body = "예산 안에서 친구와 분위기를 사는 쪽을 골랐어요. 좋은 환경은 주소가 아니라 사람이지만, 그 사람을 만나는 데는 값이 들어요.";
  } else {
    title = "동네에서 만드는\n선택이에요";
    body = `강남으로 가지 않는 대신 부모 시간이 한 달 ${t.hours.toFixed(0)}시간 들어가요. 아이 옆에 어떤 친구와 어른을 둘 것인가가 핵심이에요.`;
  }
  $("ending-title").innerHTML = title.replace("\n", "<br>");
  $("result-money").textContent = won(t.money);
  $("result-sub").textContent = `1년이면 ${won(t.money * 12)} · 시간은 한 달 ${t.hours.toFixed(0)}시간`;
  $("ledger-rows").innerHTML = picks.map(p =>
    `<div class="ledger-row"><span>${p.title}<small>포기하는 것: ${p.giveUp}</small></span>` +
    `<b>${p.keep ? "유지" : (p.money >= 0 ? "+" : "−") + won(Math.abs(p.money))}</b></div>`).join("");
  $("ending-body").textContent =
    `${region.name}에서 ${concern.label} 고민으로 세 번 골랐어요. ` + body +
    " AI 답변 31.9%는 묻지 않은 강남을 말했고, 가격을 말한 답변은 9.9%뿐이었어요.";
  const box = $("checklist"); box.innerHTML = "";
  CHECKS.forEach((c) => {
    const label = document.createElement("label");
    label.className = "check";
    label.innerHTML = `<input type="checkbox"><span>${c}</span>`;
    label.querySelector("input").onchange = (e) => {
      label.classList.toggle("done", e.target.checked);
      const done = box.querySelectorAll("input:checked").length;
      $("check-progress").textContent = done ? `${done} / ${CHECKS.length} 확인했어요.` : "";
    };
    box.appendChild(label);
  });
  $("check-progress").textContent = "";
  show("result");
}

$("again").onclick = () => location.reload();
$("copy").onclick = async () => {
  await navigator.clipboard.writeText(
    $("ending-title").innerText + "\n한 달 " + $("result-money").textContent + "\n" +
    $("ending-body").textContent + "\n출처: GenRank.com");
  $("copied").textContent = "복사했어요. 블로그나 SNS에 붙여 넣을 수 있어요.";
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
  ctx.fillStyle = "#ffffff"; ctx.fillRect(0, 0, 1200, 630);
  ctx.fillStyle = "#3182f6"; ctx.font = "700 36px sans-serif";
  ctx.fillText("묻지 않은 강남", 80, 110);
  ctx.fillStyle = "#191f28"; ctx.font = "800 68px sans-serif";
  ctx.fillText($("ending-title").innerText.replace("\n", " "), 80, 220);
  ctx.font = "40px sans-serif";
  const t = totals();
  ctx.fillText(`한 달 ${won(t.money)} · 1년 ${won(t.money * 12)}`, 80, 330);
  ctx.fillStyle = "#6b7684"; ctx.font = "34px sans-serif";
  ctx.fillText("AI 답변 31.9%는 묻지 않은 강남을 말했다", 80, 430);
  ctx.fillText("가격을 말한 답변은 9.9%뿐이었다", 80, 490);
  ctx.font = "28px sans-serif";
  ctx.fillText("출처: GenRank.com · 2026-12-20 측정 주", 80, 565);
  const a = document.createElement("a");
  a.href = c.toDataURL("image/png"); a.download = "묻지않은강남_공유카드.png"; a.click();
  $("copied").textContent = "공유 카드를 만들었어요.";
};
load();
