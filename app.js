const SCHOOL = { officeCode: "C10", schoolCode: "7150107", name: "부산중앙고등학교" };

const ENDPOINT = "https://open.neis.go.kr/hub/mealServiceDietInfo";
const KEY_STORAGE_NAME = "jungang-meals.neis-api-key";
const ALLERGY_STORAGE_NAME = "jungang-meals.allergies";
const MEALS = [
  { code: "1", name: "조식", icon: "🌅" },
  { code: "2", name: "중식", icon: "☀️" },
  { code: "3", name: "석식", icon: "🌙" },
];
const ALLERGENS = {
  1: "난류",
  2: "우유",
  3: "메밀",
  4: "땅콩",
  5: "대두",
  6: "밀",
  7: "고등어",
  8: "게",
  9: "새우",
  10: "돼지고기",
  11: "복숭아",
  12: "토마토",
  13: "아황산류",
  14: "호두",
  15: "닭고기",
  16: "쇠고기",
  17: "오징어",
  18: "조개류",
  19: "잣",
};

const dateFormatter = new Intl.DateTimeFormat("ko-KR", {
  timeZone: "Asia/Seoul",
  year: "numeric",
  month: "long",
  day: "numeric",
  weekday: "long",
});
const datePartsFormatter = new Intl.DateTimeFormat("ko-KR", {
  timeZone: "Asia/Seoul",
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
});

const dateElement = document.querySelector("#meal-date");
const previousDay = document.querySelector("#previous-day");
const nextDay = document.querySelector("#next-day");
const datePicker = document.querySelector("#date-picker");
const todayButton = document.querySelector("#today");
const weekDays = document.querySelector("#week-days");
const status = document.querySelector("#status");
const refresh = document.querySelector("#refresh");
const mealList = document.querySelector("#meals");
const allergyOptions = document.querySelector("#allergy-options");
const allergyStatus = document.querySelector("#allergy-status");
const apiSource = document.querySelector("#api-source");
const sampleSource = document.querySelector("#sample-source");
const template = document.querySelector("#meal-template");
const keyForm = document.querySelector("#key-form");
const keyInput = document.querySelector("#api-key");
const keyStatus = document.querySelector("#key-status");
const applyKey = keyForm.querySelector("button");
let apiKey = "";
let selectedDate = todayInSeoul();
let activeRequest;
const selectedAllergies = new Set();
try {
  const saved = JSON.parse(localStorage.getItem(ALLERGY_STORAGE_NAME));
  if (Array.isArray(saved)) {
    for (const code of saved) {
      if (Object.hasOwn(ALLERGENS, code)) selectedAllergies.add(String(code));
    }
  }
} catch {
  // 저장된 선택을 읽을 수 없어도 체크박스는 사용할 수 있다.
}

for (const [code, name] of Object.entries(ALLERGENS)) {
  const label = document.createElement("label");
  const checkbox = document.createElement("input");
  checkbox.type = "checkbox";
  checkbox.value = code;
  checkbox.checked = selectedAllergies.has(code);
  label.append(checkbox, ` ${code} ${name}`);
  allergyOptions.append(label);
}

try {
  apiKey = localStorage.getItem(KEY_STORAGE_NAME) ?? "";
  keyInput.value = apiKey;
} catch {
  keyStatus.textContent = "이 브라우저의 저장소에 접근할 수 없어요.";
}

document.querySelector("#school-name").textContent = SCHOOL.name;
document.title = `${SCHOOL.name} · 중앙고급식`;

const weekButtons = [..."월화수목금토일"].map((day, index) => {
  const button = document.createElement("button");
  button.type = "button";
  button.className = index >= 5 ? "week-day weekend" : "week-day";
  button.addEventListener("click", () => selectDate(button.dataset.date));
  weekDays.append(button);
  return { day, button };
});

const cards = MEALS.map(({ code, name, icon }) => {
  const card = template.content.firstElementChild.cloneNode(true);
  card.querySelector(".meal-icon").textContent = icon;
  card.querySelector(".meal-name").textContent = name;
  mealList.append(card);
  return {
    code,
    calories: card.querySelector(".calories"),
    menu: card.querySelector(".menu"),
    empty: card.querySelector(".empty"),
    nutritionList: card.querySelector(".nutrition-list"),
    nutritionEmpty: card.querySelector(".nutrition-empty"),
  };
});

function todayInSeoul() {
  const parts = Object.fromEntries(
    datePartsFormatter.formatToParts(new Date()).map(({ type, value }) => [type, value])
  );
  return `${parts.year}-${parts.month}-${parts.day}`;
}

function shiftDate(date, days) {
  const shifted = new Date(date);
  shifted.setUTCDate(shifted.getUTCDate() + days);
  return shifted.toISOString().split("T")[0];
}

function selectDate(date) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || date < datePicker.min || date > datePicker.max) return;
  if (date === selectedDate) return;
  selectedDate = date;
  loadMeals();
}

function renderDateControls(date) {
  dateElement.textContent = dateFormatter.format(new Date(date));
  dateElement.dateTime = date;
  datePicker.value = date;
  previousDay.disabled = date === datePicker.min;
  nextDay.disabled = date === datePicker.max;

  const dayFromMonday = (new Date(date).getUTCDay() + 6) % 7;
  weekButtons.forEach(({ day, button }, index) => {
    const dayDate = shiftDate(date, index - dayFromMonday);
    const isInRange = /^\d{4}-\d{2}-\d{2}$/.test(dayDate) &&
      dayDate >= datePicker.min && dayDate <= datePicker.max;
    button.disabled = !isInRange;
    button.dataset.date = dayDate;
    button.textContent = isInRange ? `${day} ${Number(dayDate.slice(-2))}` : day;
    button.setAttribute("aria-label", isInRange ? dateFormatter.format(new Date(dayDate)) : day);
    button.setAttribute("aria-pressed", String(dayDate === date));
  });
}

async function fetchMeals(date, signal) {
  const url = new URL(ENDPOINT);
  url.search = new URLSearchParams({
    Type: "json",
    pIndex: "1",
    pSize: "5",
    ATPT_OFCDC_SC_CODE: SCHOOL.officeCode,
    SD_SCHUL_CODE: SCHOOL.schoolCode,
    MLSV_YMD: date,
  });
  if (apiKey) url.searchParams.set("KEY", apiKey);

  const response = await fetch(url, {
    cache: "no-store",
    signal,
  });
  if (!response.ok) throw new Error("요청 실패");
  const data = await response.json();
  if (data.RESULT?.CODE === "INFO-200") return [];

  const rows = data.mealServiceDietInfo?.find((entry) => Array.isArray(entry.row))?.row;
  if (!rows) throw new Error("식단 응답 없음");

  return rows.filter((row) =>
    row.ATPT_OFCDC_SC_CODE === SCHOOL.officeCode &&
    row.SD_SCHUL_CODE === SCHOOL.schoolCode &&
    row.MLSV_YMD === date
  );
}

function updateAllergyHighlight(entry) {
  const match = entry.dataset.allergenCodes.split(" ").some((code) => selectedAllergies.has(code));
  entry.classList.toggle("allergy-match", match);
  entry.querySelector(".allergy-warning").hidden = !match;
}

function renderMenuItem(item) {
  const entry = document.createElement("li");
  // 나이스는 보통 괄호로 번호를 감싸지만, 끝에 번호만 붙어 있는 메뉴도 있다.
  const suffix = item.match(/\(\s*(\d+(?:\.\s*\d+)*\.?)\s*\)$|(?<![\d.])(\d+(?:\.\s*\d+)*\.)$/);
  const codes = (suffix?.[1] ?? suffix?.[2] ?? "").match(/\d+/g) ?? [];
  const name = suffix ? item.slice(0, suffix.index).trimEnd() : item;
  if (!name || !codes.length || !codes.every((code) => ALLERGENS[code])) {
    entry.textContent = item;
    return entry;
  }

  entry.textContent = name;
  const uniqueCodes = [...new Set(codes)];
  entry.dataset.allergenCodes = uniqueCodes.join(" ");
  const warning = document.createElement("span");
  warning.className = "allergy-warning";
  warning.setAttribute("role", "img");
  warning.setAttribute("aria-label", "선택한 알레르기 포함");
  warning.textContent = "⚠";
  entry.prepend(warning);
  const tags = document.createElement("span");
  tags.className = "allergen-tags";
  for (const code of uniqueCodes) {
    const tag = document.createElement("span");
    tag.className = "allergen-tag";
    tag.textContent = `${code} ${ALLERGENS[code]}`;
    tags.append(tag);
  }
  entry.append(" ", tags);
  updateAllergyHighlight(entry);
  return entry;
}

function splitLines(value) {
  return (value ?? "")
    .split(/<br\s*\/?\s*>|&lt;br\s*\/?\s*&gt;|\r\n?|\n/i)
    .map((item) => item.trim())
    .filter(Boolean);
}

function renderCard(card, row, emptyMessage) {
  const items = splitLines(row?.DDISH_NM);
  const nutrients = splitLines(row?.NTR_INFO);
  const calories = row?.CAL_INFO?.trim();

  card.menu.replaceChildren(...items.map(renderMenuItem));
  card.menu.hidden = items.length === 0;
  card.empty.hidden = items.length > 0;
  card.empty.textContent = emptyMessage;
  card.calories.hidden = !row;
  card.calories.textContent = row ? (calories || "칼로리 정보 없음") : "";
  card.calories.setAttribute("aria-label", calories ? `칼로리 ${calories}` : "칼로리 정보 없음");

  card.nutritionList.replaceChildren(...nutrients.map((nutrient) => {
    const entry = document.createElement("li");
    entry.textContent = nutrient;
    return entry;
  }));
  card.nutritionList.hidden = nutrients.length === 0;
  card.nutritionEmpty.hidden = nutrients.length > 0;
}

function renderMeals(rows) {
  for (const card of cards) {
    const row = rows.find((meal) => String(meal.MMEAL_SC_CODE) === card.code);
    renderCard(card, row, "등록된 메뉴가 없습니다.");
  }
}

async function loadMeals() {
  activeRequest?.abort();
  const request = new AbortController();
  activeRequest = request;
  const timeout = setTimeout(() => request.abort(), 12000);
  const date = selectedDate;
  const isToday = date === todayInSeoul();
  renderDateControls(date);

  refresh.disabled = true;
  applyKey.disabled = true;
  mealList.setAttribute("aria-busy", "true");
  apiSource.hidden = false;
  sampleSource.hidden = true;
  status.textContent = "식단을 불러오는 중입니다.";
  for (const card of cards) renderCard(card, undefined, "조회 중");

  try {
    const rows = await fetchMeals(date.replaceAll("-", ""), request.signal);
    if (activeRequest !== request) return;
    renderMeals(rows);
    status.textContent = rows.length
      ? "식단을 불러왔습니다."
      : isToday ? "오늘은 급식이 없어요" : "선택한 날짜에는 급식이 없어요";
  } catch {
    if (activeRequest !== request) return;
    apiSource.hidden = true;
    if (typeof SAMPLE_MEALS !== "undefined") {
      renderMeals(SAMPLE_MEALS);
      sampleSource.hidden = false;
      status.textContent = "예시 데이터 · 나이스 식단을 불러오지 못했어요.";
    } else {
      for (const card of cards) renderCard(card, undefined, "조회 실패");
      status.textContent = "나이스 식단과 예시 식단을 불러오지 못했어요. 인터넷 연결과 sample-data.js 파일을 확인해 주세요.";
    }
  } finally {
    clearTimeout(timeout);
    if (activeRequest === request) {
      activeRequest = undefined;
      mealList.setAttribute("aria-busy", "false");
      refresh.disabled = false;
      applyKey.disabled = false;
    }
  }
}

refresh.addEventListener("click", loadMeals);
allergyOptions.addEventListener("change", (event) => {
  const { value, checked } = event.target;
  if (checked) selectedAllergies.add(value);
  else selectedAllergies.delete(value);

  for (const entry of mealList.querySelectorAll("[data-allergen-codes]")) {
    updateAllergyHighlight(entry);
  }

  try {
    localStorage.setItem(ALLERGY_STORAGE_NAME, JSON.stringify([...selectedAllergies]));
    allergyStatus.textContent = "";
  } catch {
    allergyStatus.textContent = "이 브라우저에 알레르기 선택을 저장하지 못했어요.";
  }
});
previousDay.addEventListener("click", () => selectDate(shiftDate(selectedDate, -1)));
nextDay.addEventListener("click", () => selectDate(shiftDate(selectedDate, 1)));
datePicker.addEventListener("change", () => {
  if (datePicker.value && datePicker.validity.valid) selectDate(datePicker.value);
  else datePicker.value = selectedDate;
});
todayButton.addEventListener("click", () => {
  selectedDate = todayInSeoul();
  loadMeals();
});
document.addEventListener("keydown", (event) => {
  if (event.defaultPrevented || event.altKey || event.ctrlKey || event.metaKey || event.shiftKey ||
      event.target.closest("input, textarea, select, [contenteditable]")) return;
  if (event.key === "ArrowLeft" || event.key === "ArrowRight") {
    event.preventDefault();
    const step = event.key === "ArrowLeft" ? -1 : 1;
    selectDate(shiftDate(selectedDate, step));
  }
});
keyForm.addEventListener("submit", async (event) => {
  event.preventDefault();
  if (applyKey.disabled) return;
  const nextKey = keyInput.value.trim();
  try {
    if (nextKey) {
      localStorage.setItem(KEY_STORAGE_NAME, nextKey);
    } else {
      localStorage.removeItem(KEY_STORAGE_NAME);
    }
  } catch {
    keyStatus.textContent = "인증키 설정을 저장하지 못했어요. 브라우저의 저장소 접근을 확인해 주세요.";
    return;
  }

  apiKey = nextKey;
  keyInput.value = apiKey;
  keyStatus.textContent = apiKey ? "인증키를 저장했어요." : "인증키 없이 조회합니다.";
  await loadMeals();
});

loadMeals();
