// GitHub Issues（gallery ラベル）と images/originals/ の画像から images.json を作る。
// 途中で取得に失敗したら images.json を書き換えずに終了コード 1 で止まる。
import fs from "node:fs";
import path from "node:path";
import sharp from "sharp";

const ROOT = process.cwd();
const ORG = path.join(ROOT, "images", "originals");
const LARGE = path.join(ROOT, "images", "large");
const THUMBS = path.join(ROOT, "images", "thumbs");
const OUT_JSON = path.join(ROOT, "images.json");
const ENV_FILE = path.join(ROOT, ".env");

const EXTS = new Set([".jpg", ".jpeg", ".png", ".webp", ".avif"]);
// 作品として載せるのは、リポジトリの持ち主と共同編集者の投稿だけ。
// 公開リポジトリなので、テンプレートを使えば誰の投稿にも gallery ラベルが付くため
const TRUSTED = new Set(["OWNER", "MEMBER", "COLLABORATOR"]);
const MAX_BYTES = 20 * 1024 * 1024;
// SVG は中にスクリプトや外部参照を書けるため受け付けない
const IMAGE_TYPES = new Set(["image/jpeg", "image/png", "image/webp", "image/avif", "image/gif"]);
const PER_PAGE = 100;

// 画像を取得してよいホスト（サブドメインも可）
const ALLOWED_HOSTS = [
  "github.com",
  "user-images.githubusercontent.com",
  "private-user-images.githubusercontent.com",
  "res.cloudinary.com",
  "i.imgur.com",
  "storage.googleapis.com"
];

if (fs.existsSync(ENV_FILE)) process.loadEnvFile(ENV_FILE);
const OWNER = process.env.OWNER || "0komeda";
const REPO = process.env.REPO || "yanpapa-corporate";

/** 大小2サイズの WebP を作り、images.json に書くパスを返す（位置情報などのメタデータは残らない） */
async function saveImages(input, name) {
  for (const [dir, width, quality] of [[LARGE, 1920, 82], [THUMBS, 640, 80]]) {
    await sharp(input)
      .rotate() // スマホ写真の向きを画像そのものに反映する
      .resize({ width, withoutEnlargement: true })
      .webp({ quality })
      .toFile(path.join(dir, name));
  }
  return { src: `images/large/${name}`, thumb: `images/thumbs/${name}` };
}

/** ファイル名（YYYY-MM-DD_タイトル_タグ1,タグ2）からメタデータを取り出す */
function parseMeta(base) {
  const clean = s => s.replace(/[_-]/g, " ").trim().slice(0, 120);
  const m = base.match(/^(\d{4}-\d{2}-\d{2})[_-](.+?)(?:[_-]([^._]+))?$/);
  if (!m) return { title: clean(base), date: "", tags: [] };
  const tags = (m[3] || "").split(",").map(s => s.trim().slice(0, 30)).filter(Boolean).slice(0, 20);
  return { title: clean(m[2]), date: m[1], tags };
}

async function buildLocalItems() {
  const items = [];
  for (const file of fs.readdirSync(ORG)) {
    const { name, ext } = path.parse(file);
    if (!EXTS.has(ext.toLowerCase())) continue;
    const meta = parseMeta(name);
    const urls = await saveImages(path.join(ORG, file), `${name}.webp`);
    items.push({ title: meta.title || file, ...urls, date: meta.date, tags: meta.tags });
  }
  return items;
}

function isAllowedImageURL(url) {
  try {
    const { protocol, hostname } = new URL(url);
    return protocol === "https:" && ALLOWED_HOSTS.some(h => hostname === h || hostname.endsWith(`.${h}`));
  } catch {
    return false;
  }
}

/** 投稿日時を日本の日付（YYYY-MM-DD）にする */
const jstDate = iso => new Date(iso).toLocaleDateString("sv-SE", { timeZone: "Asia/Tokyo" });

/** Issue の本文から作品情報を取り出す。画像が無ければ null */
function parseIssue(issue) {
  const body = issue.body || "";
  const found =
    body.match(/!\[.*?\]\((https:\/\/.+?)\)/)?.[1] ||
    body.match(/<img\s+[^>]*src=["'](https:\/\/.+?)["'][^>]*>/)?.[1] ||
    body.match(/https:\/\/github\.com\/user-attachments\/assets\/[a-zA-Z0-9-]+/)?.[0] ||
    "";
  const src = found.split("?")[0];
  if (!isAllowedImageURL(src)) {
    console.warn(`::warning::Issue #${issue.number}: 使える画像が見つからないため、スキップしました`);
    return null;
  }

  let title = issue.title.trim();
  let date = jstDate(issue.created_at);
  let tags = issue.labels.map(l => l.name).filter(n => n !== "gallery");

  const fm = body.match(/---\r?\n([\s\S]+?)\r?\n---/)?.[1];
  if (fm) {
    title = fm.match(/^title:[ \t]*(.+)$/m)?.[1].trim() || title;
    date = fm.match(/^date:[ \t]*(\d{4}-\d{2}-\d{2})/m)?.[1] || date;
    const block = `${fm}\n`.match(/tags:\s*\n((?:\s*-\s*.+\n)+)/)?.[1];
    const listed = (block || "").split("\n").map(l => l.trim().replace(/^-\s*/, "").trim()).filter(Boolean);
    if (listed.length) tags = listed;
  } else {
    date = body.match(/Date:\s*(\d{4}-\d{2}-\d{2})/i)?.[1] || date;
  }
  return { number: issue.number, title: title.slice(0, 120), date, tags: tags.slice(0, 20), src };
}

function apiError(res) {
  if (res.status === 429 || res.headers.get("x-ratelimit-remaining") === "0") {
    const reset = Number(res.headers.get("x-ratelimit-reset")) * 1000;
    return `GitHub API の回数制限に達しました${reset ? `（${new Date(reset).toISOString()} に解除）` : ""}`;
  }
  if (res.status === 401) return "GitHub API の認証に失敗しました。GITHUB_TOKEN を確認してください";
  return `GitHub API エラー: HTTP ${res.status}`;
}

/** 本文を少しずつ読み、上限を超えた時点で受信をやめて null を返す */
async function readLimited(res) {
  const chunks = [];
  let size = 0;
  for await (const chunk of res.body) {
    size += chunk.length;
    if (size > MAX_BYTES) return null; // ループを抜けると受信も中止される
    chunks.push(chunk);
  }
  return Buffer.concat(chunks);
}

async function fetchIssues() {
  const headers = { Accept: "application/vnd.github+json", "User-Agent": "Gallery-Builder" };
  if (process.env.GITHUB_TOKEN) headers.Authorization = `Bearer ${process.env.GITHUB_TOKEN}`;

  const all = [];
  for (let page = 1; ; page++) {
    const url = `https://api.github.com/repos/${OWNER}/${REPO}/issues?state=open&labels=gallery&per_page=${PER_PAGE}&page=${page}`;
    const res = await fetch(url, { headers, signal: AbortSignal.timeout(30_000) });
    if (!res.ok) throw new Error(apiError(res));
    const list = await res.json();
    if (!Array.isArray(list)) throw new Error("GitHub API の応答の形式が正しくありません");
    all.push(...list);
    if (list.length < PER_PAGE) {
      const issues = all.filter(i => !i.pull_request);
      const others = issues.filter(i => !TRUSTED.has(i.author_association));
      if (others.length) console.warn(`::warning::持ち主以外の投稿 ${others.length} 件は載せません: ${others.map(i => `#${i.number}`).join(", ")}`);
      return issues.filter(i => TRUSTED.has(i.author_association));
    }
  }
}

/** 画像をビルド時に取り込む。画像側の問題は null、通信や相手側の障害は例外にする */
async function downloadImage(item) {
  const skip = reason => {
    console.warn(`::warning::Issue #${item.number}: ${reason}ため、スキップしました`);
    return null;
  };
  const res = await fetch(item.src, { redirect: "follow", signal: AbortSignal.timeout(60_000) });
  if (res.status === 429 || res.status >= 500) throw new Error(`Issue #${item.number} の画像を取得できません: HTTP ${res.status}`);
  if (!res.ok) return skip(`画像が見つからない（HTTP ${res.status}）`);
  if (res.url && !res.url.startsWith("https:")) return skip("転送先が https ではない");
  const type = (res.headers.get("content-type") || "").split(";")[0].trim().toLowerCase();
  if (!IMAGE_TYPES.has(type)) return skip("対応していない形式の");
  const buf = await readLimited(res);
  if (!buf) return skip("20MBを超えている");
  try {
    const urls = await saveImages(buf, `issue_${item.number}.webp`);
    return { title: item.title, ...urls, date: item.date, tags: item.tags };
  } catch (e) {
    return skip(`画像を変換できない（${e.message}）`);
  }
}

async function buildIssueItems() {
  const items = [];
  const issues = await fetchIssues();
  for (const issue of issues) {
    const parsed = parseIssue(issue);
    const item = parsed && await downloadImage(parsed);
    if (item) items.push(item);
  }
  if (issues.length && !items.length) throw new Error(`${issues.length} 件の Issue から画像を1枚も取得できませんでした`);
  return items;
}

for (const dir of [ORG, LARGE, THUMBS]) fs.mkdirSync(dir, { recursive: true });
try {
  const items = [...await buildLocalItems(), ...await buildIssueItems()];
  fs.writeFileSync(OUT_JSON, JSON.stringify(items, null, 2), "utf-8");
  console.log(`✅ 完了: ${items.length} 件`);
} catch (e) {
  console.error(`ビルドを中止しました（images.json は変更していません）: ${e.message}`);
  process.exitCode = 1;
}
