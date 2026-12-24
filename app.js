const $ = (id) => document.getElementById(id);
const ssr = $("ssr-summary"); if (ssr) ssr.remove();
let data = null, diagnosis = null, scenarioKey = "local";
const state = { region: null, concernKey: null, age: null, budget: null };
const won = (n) => Math.round(n / 10000).toLocaleString("ko-KR") + "만 원";
/* 비용 근거: 통계청·교육부 2024년 초중고 사교육비 조사.
   참여학생 월평균 59.2만, 초등 50.4·중등 62.8·고등 77.2,
   학원수강 52.6·개인과외 43.9·인터넷 14.0, 서울 67.3 vs 전국 47.4 */
const AGE_BASE = { 7: 504000, 8: 504000, 11: 504000, 14: 628000, 17: 772000 };
const DEFAULT_BASE = 592000;
const CONCERN_FACTOR = { testprep: 1.1, english: 0.75, math: 0.8, tutoring: 0.74, childcare: 0.76, art: 0.45, studycafe: 0.3 };
const SEOUL_RATIO = 673000 / 474000;
const CONCERNS = [
  ["testprep", "입시학원", "중·고등 입시 준비"],
  ["english", "영어학원", "영어 실력과 습관"],
  ["math", "수학학원", "수학 선행과 복습"],
  ["tutoring", "과외", "우리 아이에게 맞춘 1대1"],
  ["childcare", "어린이집·유치원", "어린아이 돌봄과 교육"],
  ["art", "미술학원", "미술과 창의력"],
  ["studycafe", "스터디카페", "혼자 공부할 자리"],
];
const AGES = [[7, "7세 이하"], [8, "초등 저학년"], [11, "초등 고학년"], [14, "중학생"], [17, "고등학생"]];
const BUDGETS = [[200000, "20만 원 이하"], [500000, "50만 원쯤"], [1000000, "100만 원쯤"], [2000000, "200만 원 이상"]];
const POPULAR = ["seoul-yangcheon", "seoul-gangnam", "seoul-seocho", "seoul-songpa",
  "gg-bundang", "gg-suwon", "busan-haeundae", "daegu-suseong"];
const CHECKS_BY_CONCERN = {
  childcare: ["월 보육료와 특별활동비를 숫자로 받았나요?","등하원 시간과 연장 돌봄 조건을 확인했나요?","아이와 함께 교실과 놀이 공간을 봤나요?","선생님 한 분이 몇 명을 보는지 들었나요?","그만둘 때 환불 조건을 문서로 받았나요?","우리 동네 다른 곳과 비교해봤나요?"],
  studycafe: ["한 달 이용료와 시간권 가격을 숫자로 받았나요?","밤늦게까지 안전하게 오갈 수 있나요?","좌석과 소음, 화장실 상태를 직접 봤나요?","환불과 기간 연장 조건을 확인했나요?","시험 기간에도 자리가 있는지 물어봤나요?","우리 동네 다른 곳과 비교해봤나요?"],
};
function checks() { return CHECKS_BY_CONCERN[state.concernKey] || CHECKS; }
const CHECKS = [
  "월 수강료, 교재비, 셔틀비를 숫자로 받았나요?",
  "환불 규정과 그만둘 때 조건을 문서로 받았나요?",
  "아이와 함께 학원까지 실제로 걸어봤나요?",
  "수업을 참관해서 친구들 분위기를 봤나요?",
  "레벨테스트 결과를 다음 단계까지 설명 들었나요?",
  "우리 동네 다른 곳과 비교해봤나요?",
];

const FLOW = ["hero", "region", "concern", "result"];
let screen = "hero", mapReturn = "hero", mapConcern = "testprep";
function show(name) {
  screen = name;
  document.querySelectorAll(".screen").forEach(s => s.classList.toggle("active", s.id === "screen-" + name));
  const i = FLOW.indexOf(name);
  $("back").hidden = name === "hero";
  $("progress").hidden = i <= 0;
  if (i > 0) $("progress-bar").style.width = (i / (FLOW.length - 1) * 100) + "%";
  window.scrollTo({ top: 0 });
}
$("back").onclick = () => {
  if (screen === "map") { show(mapReturn); return; }
  const i = FLOW.indexOf(screen); if (i > 0) show(FLOW[i - 1]);
};
function openMap(from) {
  if (!data) return;
  mapReturn = from;
  if (state.concernKey) mapConcern = state.concernKey;
  renderMap();
  show("map");
}
$("map-open-hero").onclick = () => openMap("hero");
$("map-open-region").onclick = () => openMap("region");
$("map-open-result").onclick = () => openMap("result");
$("map-list").onclick = () => show("region");
$("start").onclick = () => show(state.region ? "concern" : "region");
$("retry").onclick = () => load();

function resultUrl() {
  if (!state.region || !state.concernKey) return location.origin + "/";
  const q = new URLSearchParams();
  if (state.age) q.set("age", state.age);
  if (state.budget) q.set("budget", state.budget);
  if (scenarioKey !== "local") q.set("way", scenarioKey);
  const qs = q.toString();
  return `${location.origin}/r/${state.region.slug}/${state.concernKey}` + (qs ? "?" + qs : "");
}
function syncUrl() {
  if (state.region && state.concernKey) history.replaceState(null, "", resultUrl());
  const c = $("canonical");
  if (c && state.region && state.concernKey)
    c.href = `${location.origin}/r/${state.region.slug}/${state.concernKey}`;
}
async function fetchJson(url, ms = 12000) {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), ms);
  try {
    const r = await fetch(url, { signal: ctrl.signal });
    if (!r.ok) throw new Error(r.status);
    return await r.json();
  } finally { clearTimeout(timer); }
}
function nextMeasureText() {
  const d = new Date(); d.setDate(d.getDate() + ((7 - d.getDay()) % 7 || 7));
  return `다음 측정은 일요일(${d.getMonth() + 1}월 ${d.getDate()}일)에 나와요. ` +
    "그 뒤에 다시 보면 우리 동네 답이 생겼는지 알 수 있어요.";
}

async function load() {
  $("start").disabled = true;
  $("start").textContent = "동네 정보를 불러오고 있어요…";
  $("retry").hidden = true; $("mode").textContent = "";
  try {
    data = await fetchJson("/api/snapshot");
    $("week").textContent = data.week_start + " 측정 주";
    $("map-week").textContent = data.week_start + " 측정 주";
    renderRegions(""); renderConcerns(); renderRefine(); renderChecks();
    $("start").disabled = false;
    $("map-open-hero").disabled = false;
    $("start").textContent = "우리 동네 확인하기";
    showSaved();
    applyRoute();
  } catch (e) {
    $("start").textContent = "잠시 뒤 다시 열어주세요";
    $("retry").hidden = false;
    $("mode").textContent = "데이터를 읽지 못했어요. 인터넷 연결을 확인해 주세요.";
  }
}

function applyRoute() {
  const parts = location.pathname.split("/").filter(Boolean);
  const q = new URLSearchParams(location.search);
  if (AGES.some(([v]) => v === Number(q.get("age")))) state.age = Number(q.get("age"));
  if (BUDGETS.some(([v]) => v === Number(q.get("budget")))) state.budget = Number(q.get("budget"));
  if (["local", "gangnam", "online", "make"].includes(q.get("way"))) scenarioKey = q.get("way");
  let regionSlug = null, concernKey = null;
  if (parts[0] === "r") { regionSlug = parts[1]; concernKey = parts[2]; }
  if (parts[0] === "c") concernKey = parts[1];
  if (regionSlug) state.region = data.regions.find(r => r.slug === regionSlug) || null;
  if (concernKey && data.concerns[concernKey]) state.concernKey = concernKey;
  if (parts[0] === "map") { openMap("hero"); return; }
  if (state.region && state.concernKey) { renderResult(); show("result"); }
  else if (state.region) { updateConcernTitle(); show("concern"); }
  else if (state.concernKey) show("region");
}

function showSaved() {
  try {
    const saved = JSON.parse(localStorage.getItem("gangnam-last") || "null");
    if (!saved || !data.regions.some(r => r.slug === saved.region)) return;
    const b = $("saved");
    b.textContent = `지난번 결과 다시 보기 · ${saved.regionName} ${saved.concernLabel}`;
    b.hidden = false;
    b.onclick = () => { location.href = `/r/${saved.region}/${saved.concern}`; };
  } catch (e) { /* 저장 공간을 쓸 수 없어도 계속 진행 */ }
}
function pickRegion(reg) {
  state.region = reg;
  if (state.concernKey) { renderResult(); show("result"); }
  else { updateConcernTitle(); show("concern"); }
}
function updateConcernTitle() {
  if (state.region) $("concern-title").innerHTML = `${state.region.name}에서<br>가장 고민되는 학원은요?`;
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

/* 지도 보기: 외부 지도 API 없이 한국 윤곽 SVG 위에 지역 84곳 점을 찍는다.
   좌표는 각 지역 중심의 대략적인 위도·경도다. */
const COORDS = {
  busan:[35.18,129.08], chungbuk:[36.80,127.70], chungnam:[36.50,126.80],
  daegu:[35.87,128.60], daejeon:[36.35,127.38], gangwon:[37.80,128.20],
  gwangju:[35.16,126.85], gyeongbuk:[36.50,128.90], gyeonggi:[37.40,127.20],
  gyeongnam:[35.30,128.30], incheon:[37.46,126.70], jeju:[33.38,126.55],
  jeonbuk:[35.80,127.15], jeonnam:[34.90,126.90], sejong:[36.48,127.29],
  seoul:[37.57,126.98], ulsan:[35.54,129.31],
  asan:[36.79,127.00], "busan-haeundae":[35.16,129.16], "busan-seomyeon":[35.16,129.05],
  changwon:[35.23,128.68], cheonan:[36.81,127.15], cheongju:[36.64,127.49],
  chuncheon:[37.88,127.73], "daegu-suseong":[35.86,128.63], "daejeon-dunsan":[36.36,127.33],
  gangneung:[37.75,128.88], "gg-ansan":[37.32,126.83], "gg-anyang":[37.39,126.95],
  "gg-bucheon":[37.50,126.77], "gg-bundang":[37.38,127.12], "gg-dongtan":[37.20,127.07],
  "gg-gimpo":[37.62,126.72], "gg-gunpo":[37.36,126.93], "gg-guri":[37.59,127.13],
  "gg-gwangmyeong":[37.48,126.86], "gg-hanam":[37.54,127.21], "gg-ilsan":[37.66,126.83],
  "gg-namyangju":[37.64,127.22], "gg-paju":[37.76,126.78], "gg-pyeongtaek":[36.99,127.11],
  "gg-siheung":[37.38,126.80], "gg-suwon":[37.26,127.03], "gg-uijeongbu":[37.74,127.05],
  "gg-yongin":[37.24,127.18], gimhae:[35.23,128.89], gumi:[36.12,128.34],
  "gwangju-sangmu":[35.15,126.89], iksan:[35.95,126.95], "incheon-bupyeong":[37.51,126.72],
  "incheon-songdo":[37.41,126.68], jeonju:[35.82,127.15], jinju:[35.18,128.11],
  mokpo:[34.81,126.39], pohang:[36.02,129.37], suncheon:[34.95,127.49],
  wonju:[37.34,127.92], yangsan:[35.34,129.04], yeosu:[34.76,127.66],
  "seoul-dobong":[37.67,127.05], "seoul-dongdaemun":[37.57,127.04],
  "seoul-dongjak":[37.51,126.94], "seoul-eunpyeong":[37.60,126.93],
  "seoul-gangbuk":[37.64,127.01], "seoul-gangdong":[37.53,127.12],
  "seoul-gangnam":[37.50,127.05], "seoul-gangseo":[37.55,126.85],
  "seoul-geumcheon":[37.46,126.90], "seoul-guro":[37.50,126.89],
  "seoul-gwanak":[37.48,126.95], "seoul-gwangjin":[37.54,127.08],
  "seoul-jongno":[37.57,126.98], "seoul-jung":[37.56,127.00],
  "seoul-jungnang":[37.61,127.09], "seoul-mapo":[37.56,126.91],
  "seoul-nowon":[37.65,127.08], "seoul-seocho":[37.48,127.03],
  "seoul-seodaemun":[37.58,126.94], "seoul-seongbuk":[37.59,127.02],
  "seoul-seongdong":[37.56,127.04], "seoul-songpa":[37.51,127.11],
  "seoul-yangcheon":[37.52,126.87], "seoul-yeongdeungpo":[37.53,126.90],
  "seoul-yongsan":[37.53,126.97],
};
const KOREA_OUTLINE = [
  [126.60,38.30],[127.00,38.60],[127.90,38.55],[128.35,38.30],[128.60,38.15],
  [128.90,37.70],[129.05,37.30],[129.35,36.90],[129.40,36.40],[129.25,35.90],
  [129.15,35.50],[129.05,35.15],[128.75,34.95],[128.35,34.85],[127.95,34.75],
  [127.60,34.65],[127.20,34.55],[126.85,34.60],[126.45,34.75],[126.35,35.05],
  [126.55,35.45],[126.45,35.90],[126.65,36.35],[126.35,36.75],[126.45,37.05],
  [126.30,37.35],[126.55,37.75],[126.60,38.30],
];
function projectMain(lat, lng) {
  return [62 + (lng - 126.0) / 3.7 * 238, 16 + (38.75 - lat) / 5.55 * 392];
}
function projectSeoul(lat, lng) {
  return [36 + (lng - 126.80) / 0.38 * 288, 26 + (37.72 - lat) / 0.31 * 208];
}
function mapDot(reg, x, y, r, concern) {
  const has = reg.leaves.includes(concern.key);
  const label = `${reg.name} ${concern.label}, 동네 답 ${has ? "있어요" : "없어요"}`;
  return `<g class="map-dot ${has ? "has" : "none"}" data-slug="${reg.slug}" role="button" tabindex="0" aria-label="${label}">` +
    `<circle class="hit" cx="${x.toFixed(1)}" cy="${y.toFixed(1)}" r="15"></circle>` +
    `<circle class="pin" cx="${x.toFixed(1)}" cy="${y.toFixed(1)}" r="${r}"></circle>` +
    `<title>${label}</title></g>`;
}
function renderMap() {
  const concern = data.concerns[mapConcern];
  const chips = $("map-concerns"); chips.innerHTML = "";
  for (const [key, label] of CONCERNS) {
    const b = document.createElement("button");
    b.className = "chip" + (key === mapConcern ? " selected" : "");
    b.type = "button"; b.textContent = label;
    b.setAttribute("role", "tab");
    b.setAttribute("aria-selected", key === mapConcern ? "true" : "false");
    b.onclick = () => { mapConcern = key; renderMap(); };
    chips.appendChild(b);
  }
  const total = data.regions.length;
  $("map-title").innerHTML = concern.regional_regions <= 3
    ? `${concern.label} 동네 답은<br>거의 없어요`
    : `${concern.label} 동네 답,<br>어디에 있을까요?`;
  $("map-message").textContent =
    `전국 ${total}곳 중 ${concern.regional_regions}곳에만 동네 답이 있어요. ` +
    `서울 25개 구는 ${concern.seoul_districts}곳이에요. 파란 점을 눌러보세요.`;
  $("map-source-link").href = `https://www.genrank.com/ko-kr/c/${concern.key}`;
  $("map-seoul-label").textContent =
    `서울 25개 구 크게 보기 · 동네 답 ${concern.seoul_districts}곳`;

  const outline = KOREA_OUTLINE.map(([lng, lat]) => projectMain(lat, lng).map(v => v.toFixed(1)).join(",")).join(" ");
  const [jx, jy] = projectMain(33.38, 126.55);
  const main = data.regions.filter(r => !r.slug.startsWith("seoul-") && r.slug !== "seoul");
  const seoulSido = data.regions.find(r => r.slug === "seoul");
  let dots = [...main].sort((a,b)=>a.leaves.includes(concern.key)-b.leaves.includes(concern.key)).map(reg => {
    const c = COORDS[reg.slug]; if (!c) return "";
    const [x, y] = projectMain(c[0], c[1]);
    return mapDot(reg, x, y, reg.level === "sido" ? 6 : 4.5, concern);
  }).join("");
  if (seoulSido) {
    const [x, y] = projectMain(37.57, 126.98);
    dots += mapDot(seoulSido, x, y, 8, concern) +
      `<text class="map-label" x="${(x - 34).toFixed(1)}" y="${(y - 12).toFixed(1)}">서울은 아래 크게</text>`;
  }
  const daegu = data.regions.find(r => r.slug === "daegu");
  if (mapConcern === "testprep" && daegu) {
    const [x, y] = projectMain(35.87, 128.60);
    dots += `<text class="map-label strong" x="${(x + 13).toFixed(1)}" y="${(y - 9).toFixed(1)}">대구만 있어요</text>`;
  }
  $("map-main").innerHTML =
    `<svg viewBox="0 0 360 424" role="img" aria-label="전국 지도, ${concern.label} 동네 답이 있는 지역 표시">` +
    `<polygon class="land" points="${outline}"></polygon>` +
    `<ellipse class="land" cx="${jx.toFixed(1)}" cy="${jy.toFixed(1)}" rx="26" ry="11"></ellipse>` +
    dots + `</svg>`;

  const gu = data.regions.filter(r => r.slug.startsWith("seoul-"));
  const guDots = [...gu].sort((a,b)=>a.leaves.includes(concern.key)-b.leaves.includes(concern.key)).map(reg => {
    const c = COORDS[reg.slug]; if (!c) return "";
    const [x, y] = projectSeoul(c[0], c[1]);
    return mapDot(reg, x, y, 9, concern);
  }).join("");
  $("map-seoul").innerHTML =
    `<svg viewBox="0 0 360 260" role="img" aria-label="서울 25개 구 지도, ${concern.label} 동네 답이 있는 구 표시">` +
    `<rect class="land" x="18" y="10" width="324" height="240" rx="28"></rect>` +
    `<path class="river" d="M18 168 C 110 140, 210 182, 342 138" fill="none"></path>` +
    `<text class="map-label" x="292" y="166">한강</text>` + guDots + `</svg>`;

  document.querySelectorAll(".map-dot").forEach(el => {
    const go = () => {
      const reg = data.regions.find(r => r.slug === el.dataset.slug);
      if (!reg) return;
      state.concernKey = mapConcern;
      pickRegion(reg);
    };
    el.addEventListener("click", go);
    el.addEventListener("keydown", (e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); go(); } });
  });
}

function optionButton(title, desc, onclick) {
  const b = document.createElement("button");
  b.className = "option"; b.type = "button";
  b.innerHTML = `<strong>${title}</strong>` + (desc ? `<span>${desc}</span>` : "");
  b.onclick = onclick;
  return b;
}
function renderConcerns() {
  const c = $("concern-options"); c.innerHTML = "";
  for (const [key, label, desc] of CONCERNS) {
    c.appendChild(optionButton(label, desc, () => {
      state.concernKey = key; renderResult(); show("result");
    }));
  }
}
function chipRow(el, items, current, onclick) {
  el.innerHTML = "";
  for (const [value, label] of items) {
    const b = document.createElement("button");
    b.className = "chip" + (current === value ? " selected" : "");
    b.type = "button"; b.textContent = label;
    b.setAttribute("aria-pressed", current === value ? "true" : "false");
    b.onclick = () => onclick(current === value ? null : value);
    el.appendChild(b);
  }
}
function renderRefine() {
  chipRow($("age-chips"), AGES, state.age, (v) => { state.age = v; renderResult(false); });
  chipRow($("budget-chips"), BUDGETS, state.budget, (v) => { state.budget = v; renderResult(false); });
}
function checkKey() {
  return state.region && state.concernKey
    ? `gangnam-checks-${state.region.slug}-${state.concernKey}` : null;
}
function renderChecks() {
  const box = $("checklist"); box.innerHTML = "";
  let saved = [];
  try { saved = JSON.parse(localStorage.getItem(checkKey() || "") || "[]"); } catch (e) {}
  checks().forEach((c, i) => {
    const label = document.createElement("label");
    label.className = "check" + (saved.includes(i) ? " done" : "");
    label.innerHTML = `<input type="checkbox"${saved.includes(i) ? " checked" : ""}><span>${c}</span>`;
    label.querySelector("input").onchange = (e) => {
      label.classList.toggle("done", e.target.checked);
      const doneIdx = [...box.querySelectorAll("input")]
        .map((el, j) => el.checked ? j : -1).filter(j => j >= 0);
      $("check-progress").textContent = doneIdx.length
        ? `${doneIdx.length} / ${checks().length} 확인했어요.` : "";
      try { if (checkKey()) localStorage.setItem(checkKey(), JSON.stringify(doneIdx)); } catch (err) {}
    };
    box.appendChild(label);
  });
  const done = box.querySelectorAll("input:checked").length;
  $("check-progress").textContent = done ? `${done} / ${checks().length} 확인했어요.` : "";
}

function baseFee() {
  const base = state.age ? AGE_BASE[state.age] : DEFAULT_BASE;
  return base * (CONCERN_FACTOR[state.concernKey] || 1);
}
function scenarios() {
  const { region } = state;
  const base = baseFee();
  const seoul = region.slug.startsWith("seoul-");
  const commuteMin = seoul ? 40 : 90;
  return [
    { key: "local", tab: "동네에서 찾기", label: "동네에서 찾으면 한 달에",
      money: base, hours: 4,
      rows: [["학원비 (통계 기준 계산)", base], ["부모 시간", "한 달 4시간"]],
      giveUp: "유명한 브랜드 간판",
      body: diagnosis && diagnosis.has
        ? "동네 답이 있으니 가까운 곳부터 상담해 보세요. 그래도 가격은 AI가 말해주지 않으니 숫자로 받아야 해요."
        : "동네 답이 없으니 직접 발품으로 확인해야 해요. 유명한 이름보다 우리 아이에게 맞는 곳이 먼저예요." },
    { key: "gangnam", tab: "강남으로 다니기", label: "강남·목동으로 다니면 한 달에",
      money: base * SEOUL_RATIO + 120000, hours: commuteMin * 2 * 12 / 60,
      rows: [["학원비 (서울 평균 비율 반영)", base * SEOUL_RATIO], ["교통비 (가정)", 120000],
             ["아이 통학 시간", `편도 약 ${commuteMin}분`]],
      giveUp: "아이의 저녁 시간",
      body: "친구와 분위기를 사는 선택이에요. 다만 아이 저녁과 부모 시간이 함께 가요. 이 속도를 몇 년 유지할 수 있는지가 진짜 질문이에요." },
    { key: "online", tab: "온라인으로 시작", label: "온라인으로 시작하면 한 달에",
      money: 140000 * (state.age && state.age >= 14 ? 1.3 : 1), hours: 8,
      rows: [["인터넷 강의 (통계 평균 14만 원 기준)", 140000 * (state.age && state.age >= 14 ? 1.3 : 1)],
             ["부모 확인 시간", "한 달 8시간"]],
      giveUp: "같은 반 친구와 선생님 눈",
      body: "가장 싸게 시작할 수 있어요. 대신 친구는 화면 밖에 있어요. 아이가 혼자 앉아 있는 힘을 길러야 해요." },
    { key: "make", tab: "동네에서 만들기", label: "동네에서 모임을 만들면 한 달에",
      money: base * 0.5, hours: 16,
      rows: [["학원비 절반 + 모임 비용 (계산)", base * 0.5], ["부모 시간", "한 달 16시간"]],
      giveUp: "부모의 주말 시간",
      body: "강남으로 가지 않는 대신 부모 시간이 들어가요. 독서 모임, 친구 스터디, 도서관 습관. 아이 옆에 어떤 친구와 어른을 둘 것인가가 핵심이에요." },
  ];
}
function currentScenario() {
  return scenarios().find(s => s.key === scenarioKey) || scenarios()[0];
}

function aiPrompt() {
  const region = state.region, concern = data.concerns[state.concernKey];
  const age = AGES.find(([v]) => v === state.age);
  const budget = BUDGETS.find(([v]) => v === state.budget);
  const who = age ? `${age[1]} 아이가 다닐 ` : "";
  const money = budget ? `한 달 교육비는 ${budget[1]}까지 생각하고 있어요. ` : "";
  const nearGangnam = ["seoul-gangnam", "seoul-seocho", "seoul-yangcheon"].includes(region.slug);
  const scope = nearGangnam
    ? `${region.name} 안에서 실제로 다닐 수 있는 곳만 추천해 주세요.`
    : `강남·대치·목동 학원은 빼고, ${region.name} 안에서 실제로 다닐 수 있는 곳만 추천해 주세요.`;
  return `${region.name}에서 ${who}${concern.label}를 찾고 있어요. ${money}` + scope + `\n` +
    `각 곳마다 월 수강료와 교재비·셔틀비, 집에서 걸리는 시간, 환불 조건, 반 친구들 분위기를 숫자와 근거로 알려주세요. ` +
    `모르는 정보는 모른다고 말하고, 상담에서 확인할 질문도 함께 적어주세요.`;
}
function evidenceBars() {
  const s = data.stats;
  const rows = [
    ["강남·대치·목동을 말한 답변", s.gangnam_pct, ""],
    ["가격 숫자를 말한 답변", s.price_pct, "price"],
  ];
  if (state.concernKey === "testprep" && s.testprep_gangnam_pct)
    rows.unshift(["입시 답변에서 강남을 말한 비율", s.testprep_gangnam_pct, ""]);
  return `<div class="evidence-bars" aria-label="답변 분석 근거">` + rows.map(([label, pct, cls]) =>
    `<div class="evidence-row"><span>${label}</span><b>${pct}%</b>` +
    `<span class="evidence-track"><i class="${cls}" style="width:${Math.min(100, pct)}%"></i></span></div>`).join("") + `</div>`;
}
function renderResult(scroll = true) {
  const region = state.region;
  const concern = data.concerns[state.concernKey];
  const has = region.leaves.includes(concern.key);
  diagnosis = { region, concern, has };
  const deepLine = state.concernKey === "testprep" && data.stats.testprep_gangnam_pct
    ? `<p>입시 질문만 보면 AI 답변 10개 중 6개(${data.stats.testprep_gangnam_pct}%)가 강남·대치·목동을 말했어요. 어떤 AI에 묻느냐에 따라서도 ${data.stats.model_gangnam_min_pct}%에서 ${data.stats.model_gangnam_max_pct}%까지 갈렸어요.</p>`
    : "";
  document.title = `${region.name} ${concern.label} — 묻지 않은 강남`;
  const leaders = concern.national_leaders.map(l =>
    `<a href="https://www.genrank.com/ko-kr/e/${encodeURIComponent(l.slug)}">${l.name}</a>`).join("");
  $("diagnosis-card").innerHTML = has
    ? `<div class="diag-card">
        <span class="badge">좋은 소식이에요</span>
        <h2>${region.name} ${concern.label},<br>AI가 동네 답을 해요</h2>
        <p>전국 84개 지역 중 ${concern.regional_regions}곳에만 있는 동네 답이에요. 그래도 가격은 거의 말해주지 않으니 상담에서 숫자로 확인하세요.</p>${deepLine}${evidenceBars()}
        <p id="regional-entities">동네 답변에서 이름이 나온 곳을 읽고 있어요.</p>
        <p class="links"><a href="https://www.genrank.com/ko-kr/c/${concern.key}/r/${region.slug}">동네 페이지 보기</a> ·
        <a href="https://www.genrank.com/ko-kr/q/${concern.key}--${region.slug}">질문 페이지 보기</a></p>
        <p>출처: GenRank.com · ${data.week_start} 측정 주</p></div>`
    : `<div class="diag-card">
        <span class="badge">우리 동네 답이 없어요</span>
        <h2>${region.name} ${concern.label},<br>AI는 전국 답을 해요</h2>
        <p>동네 답이 있는 곳은 전국 84개 지역 중 ${concern.regional_regions}곳뿐이에요. 그래서 물어보면 우리 동네가 아니라 유명한 곳 이름이 나와요.</p>${deepLine}${evidenceBars()}
        <p>전국 답변에서 이름이 많이 나온 곳</p>
        <div class="leaders">${leaders}</div>
        <p class="links"><a href="https://www.genrank.com/ko-kr/c/${concern.key}">카테고리 페이지 보기</a></p>
        <p>출처: GenRank.com · ${data.week_start} 측정 주</p></div>`;
  if (has) loadRegional(concern, region);

  const tabs = $("scenario-tabs"); tabs.innerHTML = "";
  for (const s of scenarios()) {
    const b = document.createElement("button");
    b.className = "scenario-tab" + (s.key === scenarioKey ? " selected" : "");
    b.type = "button"; b.textContent = s.tab;
    b.setAttribute("role", "tab");
    b.setAttribute("aria-selected", s.key === scenarioKey ? "true" : "false");
    b.onclick = () => { scenarioKey = s.key; renderResult(false); };
    tabs.appendChild(b);
  }
  const s = currentScenario();
  $("scenario-label").textContent = s.label;
  $("result-money").textContent = "약 " + won(s.money);
  $("result-sub").textContent = `1년이면 ${won(s.money * 12)} · 시간은 한 달 ${s.hours.toFixed(0)}시간쯤`;
  $("ledger-rows").innerHTML = s.rows.map(([k, v]) =>
    `<div class="ledger-row"><span>${k}</span><b>${typeof v === "number" ? won(v) : v}</b></div>`).join("") +
    `<div class="ledger-row"><span>대신 포기하는 것</span><b>${s.giveUp}</b></div>`;
  $("ending-body").textContent = s.body;
  const mismatch = (state.concernKey === "testprep" && state.age === 7) ||
    (state.concernKey === "childcare" && state.age >= 14);
  $("budget-note").textContent = [
    mismatch ? "고른 나이와 고민이 보통 조합과 달라요. 금액은 참고만 해주세요." : "",
    state.budget ? (s.money > state.budget
        ? `예산 ${won(state.budget)}보다 한 달 ${won(s.money - state.budget)} 더 들어요.`
        : `예산 ${won(state.budget)} 안에 들어요.`) : "",
  ].filter(Boolean).join(" ");
  $("ai-prompt").textContent = aiPrompt();
  renderRefine();
  renderChecks();
  $("naver-map").href = "https://map.naver.com/p/search/" +
    encodeURIComponent(`${region.name} ${concern.label}`);
  $("naver-map").textContent = `네이버 지도에서 ${region.name} ${concern.label} 찾기`;
  $("data-mode").textContent = data.mode === "live"
    ? "이번 주 측정을 GenRank.com API로 다시 읽어 계산했어요. 다음 측정이 나오면 자동으로 갱신돼요."
    : "저장해 둔 측정 결과로 보여주고 있어요. 측정 주는 위에 적어 두었어요.";
  $("next-measure").textContent = nextMeasureText();
  try {
    localStorage.setItem("gangnam-last", JSON.stringify({
      region: region.slug, regionName: region.name,
      concern: state.concernKey, concernLabel: concern.label, week: data.week_start }));
  } catch (e) { /* 저장 실패해도 결과는 그대로 */ }
  drawCard(s);
  syncUrl();
  if (scroll) window.scrollTo({ top: 0 });
}

async function loadRegional(concern, region) {
  try {
    const d = await fetchJson(`/api/regional?leaf=${encodeURIComponent(concern.key)}&region=${encodeURIComponent(region.slug)}`);
    const el = $("regional-entities");
    if (!el) return;
    if (d.entities && d.entities.length) {
      el.innerHTML = "동네 답변에서 이름이 나온 곳<br><strong>" +
        d.entities.map(e => e.slug
          ? `<a href="https://www.genrank.com/ko-kr/e/${encodeURIComponent(e.slug)}">${e.name}</a>`
          : e.name).join(", ") + "</strong>" +
        (d.week_start ? `<br>출처: GenRank.com · ${d.week_start} 측정 주` : "");
    } else el.textContent = "동네 페이지에서 직접 확인할 수 있어요.";
  } catch (e) {
    const el = $("regional-entities");
    if (el) el.textContent = "동네 페이지에서 직접 확인할 수 있어요.";
  }
}

function wrap(ctx, text, x, y, maxWidth, lineHeight) {
  let line = "";
  for (const ch of text) {
    if (ctx.measureText(line + ch).width > maxWidth && line) {
      ctx.fillText(line, x, y); y += lineHeight; line = ch;
    } else line += ch;
  }
  if (line) { ctx.fillText(line, x, y); y += lineHeight; }
  return y;
}
function drawCard(s) {
  const c = $("card"), ctx = c.getContext("2d");
  const region = state.region, concern = data.concerns[state.concernKey];
  ctx.fillStyle = "#ffffff"; ctx.fillRect(0, 0, 1080, 1080);
  ctx.fillStyle = "#0f766e"; ctx.fillRect(0, 0, 1080, 18);
  ctx.textAlign = "left";
  ctx.fillStyle = "#0f766e"; ctx.font = "700 40px sans-serif";
  ctx.fillText("묻지 않은 강남", 80, 120);
  ctx.fillStyle = "#191f28"; ctx.font = "800 62px sans-serif";
  let y = wrap(ctx, diagnosis.has
    ? `${region.name} ${concern.label}, AI가 동네 답을 해요`
    : `${region.name} ${concern.label}, AI 답변은 전국 답으로 가요`, 80, 220, 920, 78);
  ctx.fillStyle = "#6b7684"; ctx.font = "500 38px sans-serif";
  ctx.fillText(s.label, 80, y + 50);
  ctx.fillStyle = "#191f28"; ctx.font = "800 150px sans-serif";
  ctx.fillText(won(s.money), 76, y + 205);
  ctx.fillStyle = "#6b7684"; ctx.font = "500 40px sans-serif";
  ctx.fillText(`1년이면 ${won(s.money * 12)} · 시간은 한 달 ${s.hours.toFixed(0)}시간쯤`, 80, y + 275);
  ctx.fillStyle = "#f2f4f6";
  ctx.beginPath(); ctx.roundRect(80, 830, 920, 130, 28); ctx.fill();
  ctx.fillStyle = "#191f28"; ctx.font = "600 36px sans-serif";
  ctx.fillText("AI 답변 10개 중 3개는 묻지 않은 강남을 말했어요", 120, 885);
  ctx.fillText("가격을 말한 답변은 10개 중 1개뿐이었어요", 120, 935);
  ctx.fillStyle = "#8b95a1"; ctx.font = "500 30px sans-serif";
  ctx.fillText("출처: GenRank.com · 2026-12-20 측정 주", 80, 1025);
}
function cardBlob() {
  return new Promise(res => $("card").toBlob(res, "image/png"));
}
$("share-card").onclick = async () => {
  const blob = await cardBlob();
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob); a.download = "묻지않은강남_결과카드.png"; a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 4000);
  $("copied").textContent = "이미지를 저장했어요.";
};
$("share-native").onclick = async () => {
  const blob = await cardBlob();
  const file = new File([blob], "묻지않은강남_결과카드.png", { type: "image/png" });
  const text = `${state.region.name} ${data.concerns[state.concernKey].label} 결과 카드예요. ${resultUrl()}`;
  try {
    if (navigator.canShare && navigator.canShare({ files: [file] })) {
      await navigator.share({ files: [file], title: "묻지 않은 강남", text });
    } else if (navigator.share) {
      await navigator.share({ title: "묻지 않은 강남", text, url: resultUrl() });
    } else {
      await copyText(resultUrl(), "결과 링크를 복사했어요. 카톡에 붙여 넣어 보내세요.");
    }
  } catch (e) { /* 사용자가 취소함 */ }
};
async function copyText(text, okMsg) {
  try {
    await navigator.clipboard.writeText(text);
    $("copied").textContent = okMsg;
  } catch (e) {
    const ta = document.createElement("textarea");
    ta.value = text; document.body.appendChild(ta); ta.select();
    try { document.execCommand("copy"); $("copied").textContent = okMsg; }
    catch (err) { $("copied").textContent = "복사가 안 됐어요. 주소창의 링크를 길게 눌러 복사해 주세요."; }
    ta.remove();
  }
}
$("copy").onclick = () => copyText(resultUrl(),
  "결과 링크를 복사했어요. 카톡에 붙여 넣어 보내세요.");
$("copy-prompt").onclick = () => copyText(aiPrompt(),
  "AI에게 물어볼 문장을 복사했어요. 쓰던 AI에 붙여 넣어 보세요.");
$("copy-questions").onclick = () => copyText(
  `${state.region.name} ${data.concerns[state.concernKey].label} 상담 전에 확인할 것\n` +
  checks().map((c, i) => `${i + 1}. ${c}`).join("\n") +
  `\n결과 카드: ${resultUrl()}`,
  "상담 질문을 복사했어요. 메모장이나 카톡에 붙여 넣어 두세요.");
$("ics").onclick = () => {
  const d = new Date(Date.now() + 7 * 86400000);
  const stamp = d.toISOString().replace(/[-:]/g, "").split(".")[0] + "Z";
  const monday = new Date(); monday.setDate(monday.getDate() + ((8 - monday.getDay()) % 7 || 7));
  monday.setHours(9, 0, 0, 0);
  const stamp2 = monday.toISOString().replace(/[-:]/g, "").split(".")[0] + "Z";
  const ics = ["BEGIN:VCALENDAR", "VERSION:2.0", "BEGIN:VEVENT", "UID:genrank-" + Date.now(),
    "DTSTAMP:" + stamp, "DTSTART:" + stamp,
    "SUMMARY:학원 상담 - 가격·환불·통학·또래 확인",
    "DESCRIPTION:AI가 말하지 않은 것 확인: " + checks().join(" / "),
    "END:VEVENT", "BEGIN:VEVENT", "UID:genrank-recheck-" + Date.now(),
    "DTSTAMP:" + stamp, "DTSTART:" + stamp2,
    "SUMMARY:묻지 않은 강남 - 다음 측정에서 우리 동네 답이 생겼는지 다시 보기",
    "DESCRIPTION:" + resultUrl(),
    "END:VEVENT", "END:VCALENDAR"].join("\r\n");
  const a = document.createElement("a");
  a.href = URL.createObjectURL(new Blob([ics], { type: "text/calendar" }));
  a.download = "학원상담_체크리스트.ics"; a.click();
};
$("again").onclick = () => {
  state.region = null; state.concernKey = null; scenarioKey = "local";
  history.replaceState(null, "", "/");
  show("region");
};
load();
