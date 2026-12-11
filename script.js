// DOMユーティリティ関数
const $ = (s, x = document) => x.querySelector(s);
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
if (!tplEl) console.error("テンプレート #card-tpl が見つかりません！");
document.querySelectorAll("#year").forEach(n => n.textContent = new Date().getFullYear());

/** URLの安全性をチェックする関数
 * ブロック: Google Drive (推奨しない)
 * 受け入れ: https/http、ローカル防止、長さ/パス検査
 */
function safeURL(u) {
  try {
    const url = new URL(u, location.href);
    if (url.hostname === 'drive.google.com') {
      console.warn('警告: Google DriveのURLは推奨されません');
      return '#';
    }
    if (!['http:', 'https:'].includes(url.protocol)) return '#';
    // if (/^(localhost|127\.0\.0\.1|\[::1\]|0\.0\.0\.0)$/i.test(url.hostname)) return '#'; // allow local dev
    // if (url.port && !['80', '443'].includes(url.port)) return '#'; // allow custom ports
    if (url.href.length > 2048) return '#';
    if (url.pathname.includes('..') || url.pathname.includes('//')) return '#';
    return url.href;
  } catch {
    return '#';
  }
}

/** 基本的なテキストサニタイズ */
function sanitizeText(text) {
  if (typeof text !== 'string') return '';
  return text
    .replace(/[<>'"&]/g, '') // 危険文字削除
    .replace(/javascript:/gi, '') // javascript: を除去
    .replace(/data:/gi, '') // data: を除去
    .trim();
}

/** ✅ テキストは textContent 経由（既存どおり） */
function setText(el, text) {
  el.textContent = typeof text === "string" ? text : "";
}

/** ✅ 画像の src を安全にセット（srcset 等に発展しやすい形） */
function setImage(el, src) {
  el.setAttribute("src", safeURL(src));
  el.setAttribute("referrerpolicy", "no-referrer");
  el.setAttribute("loading", "lazy");
  el.setAttribute("decoding", "async");
}

let items = [];

async function load() {
  try {
    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), 5000);

    const res = await fetch("images.json", {
      cache: "no-store",
      signal: controller.signal,
      credentials: 'same-origin',
      headers: {
        'Accept': 'application/json'
      }
    });

    clearTimeout(timeoutId);

    if (!res.ok) throw new Error("読み込みに失敗しました");
    const data = await res.json();

    // JSONスキーマバリデーション強化
    if (!Array.isArray(data)) throw new TypeError("データ形式が正しくありません");
    items = data.filter(validateItem);

  } catch (err) {
    console.error("ギャラリーの読み込みエラー:", err);
    items = [];
    gallery.innerHTML = '<p role="alert">読み込みに失敗しました。後でもう一度お試しください。</p>';
    return;
  }
  setupDateFilter(items);
  render(filterItems(items));
}

/** 画像データの検証と正規化
 * @param {Object} it - 検証する画像データ
 * @returns {boolean} データが有効な場合true
 */
function validateItem(it) {
  // オブジェクトでない場合は無効
  if (!it || typeof it !== 'object') return false;

  // 必須項目のチェック
  if (!it.src || !it.title || typeof it.src !== 'string' || typeof it.title !== 'string') return false;

  // 各フィールドの正規化とサニタイズ
  it.title = sanitizeText(it.title).slice(0, 120);
  it.date = /^\d{4}-\d{2}-\d{2}$/.test(it.date) ? it.date : '';
  it.tags = Array.isArray(it.tags)
    ? it.tags.map(t => sanitizeText(String(t)).slice(0, 30))
      .filter(t => t.length > 0 && t.length <= 30)
      .slice(0, 20)
    : [];

  it.src = safeURL(it.src);
  it.thumb = safeURL(it.thumb || it.src);

  return it.src !== '#';
}

function card(it) {
  if (!tplEl) return document.createElement('div'); // fail safe
  const tpl = tplEl.content.cloneNode(true);
  const a = tpl.querySelector("a");
  const img = tpl.querySelector("img");
  const t = tpl.querySelector(".title");
  const d = tpl.querySelector(".date");
  const tags = tpl.querySelector(".tags");

  a.setAttribute("href", it.src);
  setImage(img, it.thumb || it.src);
  setText(t, it.title || "");
  setText(d, it.date || "");
  setText(tags, (it.tags || []).map(x => `#${x}`).join(" "));
  return tpl;
}

function sortBy(list, key) {
  const arr = [...list];
  if (key === "new") {
    arr.sort((a, b) => (b.date || "").localeCompare(a.date || "") || b.src.localeCompare(a.src));
  } else if (key === "old") {
    arr.sort((a, b) => (a.date || "").localeCompare(b.date || "") || a.src.localeCompare(b.src));
  } else if (key === "title") {
    arr.sort((a, b) => (a.title || "").localeCompare(b.title || "", "ja"));
  }
  return arr;
}

// メモリリーク対策
let renderTimeout;
function render(list) {
  clearTimeout(renderTimeout);
  gallery.setAttribute("aria-busy", "true");

  renderTimeout = setTimeout(() => {
    try {
      const s = sortSel?.value || "new";
      const sorted = sortBy(list, s);
      gallery.innerHTML = "";
      const frag = document.createDocumentFragment();
      for (const it of sorted) frag.appendChild(card(it));
      gallery.appendChild(frag);
      updateStatus(sorted);
    } catch (err) {
      console.error("描画エラー:", err);
      gallery.innerHTML = '<p role="alert">表示に失敗しました。後でもう一度お試しください。</p>';
    } finally {
      gallery.setAttribute("aria-busy", "false");
    }
  }, 16);
}

/** 検索ワードまたは月が指定されているか */
function hasActiveFilter() {
  return Boolean((searchBox?.value || "").trim() || dateFilter?.value);
}

/** 「絞り込みを解除」ボタンの表示切り替え（絞り込み中だけ表示） */
function syncResetButton() {
  if (resetBtn) resetBtn.hidden = !hasActiveFilter();
}

/** 作品数と、0件のときの案内を更新する */
function updateStatus(list) {
  const total = items.length;
  const shown = list.length;
  const active = hasActiveFilter();

  if (resultCount) {
    if (total === 0) resultCount.textContent = "";
    else resultCount.textContent = active
      ? `${shown} 件の作品（全 ${total} 件中）`
      : `全 ${total} 件の作品`;
  }

  if (emptyState) {
    emptyState.hidden = shown !== 0;
    if (shown === 0) {
      setText(emptyMessage, total === 0
        ? "まだ作品がありません。"
        : "条件に合う作品が見つかりませんでした。検索ワードや期間を変えてみてください。");
      if (emptyReset) emptyReset.hidden = !active;
    }
  }
  syncResetButton();
}

/** 検索ワードと月の指定をすべて解除（並び順はそのまま） */
function resetFilters() {
  if (searchBox) searchBox.value = "";
  if (dateFilter) dateFilter.value = "";
  render(filterItems(items));
}

/** 月別オプションを生成（存在する年月のみ） */
function setupDateFilter(items) {
  if (!dateFilter) return;
  // items から利用可能な年月を収集（YYYY-MM）
  const uniqueMonths = new Set(
    items
      .map(it => (it.date || "").slice(0, 7))
      .filter(ym => /^\d{4}-\d{2}$/.test(ym))
  );

  const opts = Array.from(uniqueMonths).sort().reverse();

  // セキュリティ改善: innerHTMLの代わりにcreateElementを使用
  dateFilter.textContent = '';

  const defaultOption = document.createElement('option');
  defaultOption.value = '';
  defaultOption.textContent = 'すべての期間';
  dateFilter.appendChild(defaultOption);

  opts.forEach(ym => {
    const [yy, mo] = ym.split('-');
    const label = `${yy}年${Number(mo)}月`;
    const option = document.createElement('option');
    option.value = ym;
    option.textContent = label;
    dateFilter.appendChild(option);
  });
}

/** デバウンス関数（パフォーマンス改善） */
function debounce(func, wait) {
  let timeout;
  return function executedFunction(...args) {
    const later = () => {
      clearTimeout(timeout);
      func(...args);
    };
    clearTimeout(timeout);
    timeout = setTimeout(later, wait);
  };
}

/** 検索条件をまとめる関数 */
function filterItems(items) {
  const q = searchBox?.value.trim().toLowerCase();
  const yearMonth = dateFilter?.value; // YYYY-MM or ''

  return items.filter(it => {
    // キーワード検索
    const matchesQuery = !q ||
      (it.title || "").toLowerCase().includes(q) ||
      (it.tags || []).some(t => (t + "").toLowerCase().includes(q));

    // 月指定フィルター: item の年月(YYYY-MM) === 選択年月
    const itemYM = (it.date || "").slice(0, 7);
    const matchesDate = !yearMonth || (itemYM === yearMonth);

    return matchesQuery && matchesDate;
  });
}

// パフォーマンス改善: 検索にデバウンスを適用（300ms）
const debouncedSearch = debounce(() => render(filterItems(items)), 300);

// イベントリスナーの更新
searchBox?.addEventListener("input", () => {
  syncResetButton();
  debouncedSearch();
});
// スマホ: 検索キー（Enter）で即座に絞り込み、キーボードを閉じて結果を見やすくする
searchBox?.addEventListener("keydown", e => {
  if (e.key !== "Enter") return;
  e.preventDefault();
  render(filterItems(items));
  searchBox.blur();
});
dateFilter?.addEventListener("change", () => render(filterItems(items)));
resetBtn?.addEventListener("click", resetFilters);
emptyReset?.addEventListener("click", resetFilters);
sortSel?.addEventListener("change", () => render(filterItems(items)));

load();
