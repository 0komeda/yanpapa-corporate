const $ = (s) => document.querySelector(s);
const gallery = $("#gallery");
const searchBox = $("#q");
const sortSel = $("#sort");
const dateFilter = $("#date-filter");
const tplEl = $("#card-tpl");
const resetBtn = $("#reset-filters");
const emptyReset = $("#empty-reset");
const resultCount = $("#result-count");
const emptyState = $("#empty-state");
const emptyMessage = $("#empty-message");

$("#year").textContent = new Date().getFullYear();

let items = [];

// images.json の URL は http(s) だけを通す（javascript: などを href に入れないため）
function safeURL(u) {
  try {
    const url = new URL(u, location.href);
    return url.protocol === "http:" || url.protocol === "https:" ? url.href : "#";
  } catch {
    return "#";
  }
}

async function load() {
  try {
    const res = await fetch("images.json", { cache: "no-store", signal: AbortSignal.timeout(5000) });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const data = await res.json();
    if (!Array.isArray(data)) throw new TypeError("images.json が配列ではありません");
    items = data.filter(normalizeItem);
  } catch (err) {
    console.error("ギャラリーを読み込めませんでした:", err);
    gallery.innerHTML = '<p role="alert">読み込みに失敗しました。後でもう一度お試しください。</p>';
    return;
  }
  setupDateFilter();
  render();
}

// 表示に使う形にそろえる。表示できない項目は false を返して除外する
function normalizeItem(it) {
  if (!it || typeof it.src !== "string" || typeof it.title !== "string" || !it.title) return false;
  it.title = it.title.trim().slice(0, 120);
  it.date = /^\d{4}-\d{2}-\d{2}$/.test(it.date) ? it.date : "";
  it.tags = Array.isArray(it.tags)
    ? it.tags.map((t) => String(t).trim().slice(0, 30)).filter(Boolean).slice(0, 20)
    : [];
  it.src = safeURL(it.src);
  it.thumb = safeURL(it.thumb || it.src);
  return it.src !== "#";
}

function card(it) {
  const tpl = tplEl.content.cloneNode(true);
  tpl.querySelector("a").href = it.src;
  tpl.querySelector("img").src = it.thumb;
  tpl.querySelector(".title").textContent = it.title;
  tpl.querySelector(".date").textContent = it.date;
  tpl.querySelector(".tags").textContent = it.tags.map((t) => `#${t}`).join(" ");
  return tpl;
}

function sortItems(list) {
  const arr = [...list];
  const byDate = (a, b) => a.date.localeCompare(b.date) || a.src.localeCompare(b.src);
  if (sortSel.value === "old") arr.sort(byDate);
  else arr.sort((a, b) => byDate(b, a));
  return arr;
}

function filterItems() {
  const q = searchBox.value.trim().toLowerCase();
  const ym = dateFilter.value;
  return items.filter((it) => {
    const matchesQuery =
      !q || it.title.toLowerCase().includes(q) || it.tags.some((t) => t.toLowerCase().includes(q));
    return matchesQuery && (!ym || it.date.startsWith(ym));
  });
}

function hasActiveFilter() {
  return Boolean(searchBox.value.trim() || dateFilter.value);
}

function render() {
  const list = sortItems(filterItems());
  const frag = document.createDocumentFragment();
  for (const it of list) frag.appendChild(card(it));
  gallery.replaceChildren(tplEl, frag);
  updateStatus(list.length);
}

function updateStatus(shown) {
  const total = items.length;
  const active = hasActiveFilter();

  if (total === 0) resultCount.textContent = "";
  else resultCount.textContent = active ? `${shown} 件の作品（全 ${total} 件中）` : `全 ${total} 件の作品`;

  emptyState.hidden = shown !== 0;
  if (shown === 0) {
    emptyMessage.textContent =
      total === 0
        ? "まだ作品がありません。"
        : "条件に合う作品が見つかりませんでした。検索ワードや期間を変えてみてください。";
    emptyReset.hidden = !active;
  }
  resetBtn.hidden = !active;
}

function resetFilters() {
  searchBox.value = "";
  dateFilter.value = "";
  render();
}

// 作品がある年月だけを、新しい順に選択肢にする
function setupDateFilter() {
  const months = [...new Set(items.map((it) => it.date.slice(0, 7)).filter(Boolean))].sort().reverse();
  const options = [new Option("すべての期間", "")];
  for (const ym of months) {
    const [y, m] = ym.split("-");
    options.push(new Option(`${y}年${Number(m)}月`, ym));
  }
  dateFilter.replaceChildren(...options);
}

let searchTimer;
searchBox.addEventListener("input", () => {
  resetBtn.hidden = !hasActiveFilter();
  clearTimeout(searchTimer);
  searchTimer = setTimeout(render, 300);
});
// スマホでは Enter ですぐ絞り込み、キーボードを閉じて結果を見やすくする
searchBox.addEventListener("keydown", (e) => {
  if (e.key !== "Enter") return;
  e.preventDefault();
  clearTimeout(searchTimer);
  render();
  searchBox.blur();
});
dateFilter.addEventListener("change", render);
sortSel.addEventListener("change", render);
resetBtn.addEventListener("click", resetFilters);
emptyReset.addEventListener("click", resetFilters);

load();
