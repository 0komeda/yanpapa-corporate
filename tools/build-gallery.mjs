import fs from "fs";
import path from "path";
import sharp from "sharp";

const ROOT = process.cwd();
const ORG = path.join(ROOT, "images", "originals");
const LARGE = path.join(ROOT, "images", "large");
const THUMBS = path.join(ROOT, "images", "thumbs");
const OUT_JSON = path.join(ROOT, "images.json");

for (const dir of [ORG, LARGE, THUMBS]) fs.mkdirSync(dir, { recursive: true });

const EXTS = new Set([".jpg", ".jpeg", ".png", ".webp", ".avif"]);

// Load .env file manually
const envPath = path.join(ROOT, ".env");
if (fs.existsSync(envPath)) {
  const envConfig = fs.readFileSync(envPath, "utf-8");
  envConfig.split("\n").forEach(line => {
    const match = line.match(/^([^=]+)=(.*)$/);
    if (match) {
      const key = match[1].trim();
      const value = match[2].trim().replace(/^['"]|['"]$/g, ""); // strip quotes
      if (!process.env[key]) {
        process.env[key] = value;
      }
    }
  });
} else if (fs.existsSync(path.join(ROOT, ".env.example"))) {
  // Fallback to .env.example for defaults (optional, but helpful if user updated it directly)
  // Actually, usually we don't load .env.example values as real config, but here the user might have edited .env.example directly or I edited it.
  // The user instruction implies I should have created .env? No, I updated .env.example.
  // I should probably check if .env exists, if not, maybe warn?
  // But for now, I updated .env.example in the implementation.
  // Users often rename .env.example to .env.
  // I will try to read .env.example if .env is missing, just for testing purposes or assume the user will create .env.
  // Actually, I should CREATE .env from .env.example if it doesn't exist, or tell the user to.
  // The previous plan didn't explicitly say "Create .env". It said "Modify .env.example".
  // I will read .env.example as a fallback if .env is missing, so it works if the user just edited .env.example (which I did).
  const envConfig = fs.readFileSync(path.join(ROOT, ".env.example"), "utf-8");
  envConfig.split("\n").forEach(line => {
    const match = line.match(/^([^#=]+)=(.*)$/); // simpler regex
    if (match) {
      const key = match[1].trim();
      const value = match[2].replace(/#.*/, "").trim().replace(/^['"]|['"]$/g, ""); // strip comments and quotes
      if (!process.env[key]) {
        process.env[key] = value;
      }
    }
  });
}

/** ✅ http/https のみ許可 */
function isHttpURL(u = "") {
  try {
    const url = new URL(u);
    return url.protocol === "http:" || url.protocol === "https:";
  } catch { return false; }
}

/** ✅ ファイル名ベースのメタ抽出（安全化） */
function parseMeta(filename) {
  const base = filename.replace(/\.[^.]+$/, "");
  const m = base.match(/^(\d{4}-\d{2}-\d{2})[_-](.+?)(?:[_-]([^._]+))?$/);
  if (m) {
    const [, date, titleRaw, tagsRaw] = m;
    const title = String(titleRaw).replace(/[_-]/g, " ").trim().slice(0, 120);
    const tags = (tagsRaw ? String(tagsRaw).split(",") : [])
      .map(s => s.trim().slice(0, 30))
      .filter(Boolean)
      .slice(0, 20);
    return { date, title, tags };
  }
  return {
    date: "",
    title: base.replace(/[_-]/g, " ").trim().slice(0, 120),
    tags: []
  };
}


/**
 * 詳細表示用の画像と一覧用のサムネイルを作る。
 * - 詳細(large): 縮小せず元の画質のまま。EXIF(位置情報など)だけ削除し、向きは補正する。
 *   JPEG は画質95、PNG/WebP は劣化なし。
 * - 一覧(thumb): 小さく・軽く(幅480px, WebP画質50)。
 * 戻り値: large の拡張子付きファイル名 と thumb のファイル名
 */
async function writeImages(buf, baseName) {
  const meta = await sharp(buf).metadata();
  const fmt = meta.format;
  let ext, encode;
  if (fmt === "jpeg") { ext = ".jpg"; encode = (img) => img.jpeg({ quality: 95, chromaSubsampling: "4:4:4" }); }
  else if (fmt === "png") { ext = ".png"; encode = (img) => img.png(); }
  else if (fmt === "webp") { ext = ".webp"; encode = (img) => img.webp({ lossless: true }); }
  else { ext = ".webp"; encode = (img) => img.webp({ quality: 95 }); }
  const largeName = baseName + ext;
  const thumbName = baseName + ".webp";
  await encode(sharp(buf, { animated: false }).rotate()).toFile(path.join(LARGE, largeName));
  await sharp(buf).rotate().resize({ width: 480, withoutEnlargement: true }).webp({ quality: 50 }).toFile(path.join(THUMBS, thumbName));
  return { largeName, thumbName };
}

async function processOne(base) {
  const ext = path.extname(base).toLowerCase();
  if (!EXTS.has(ext)) return null;

  // パストラバーサル対策：ベース名のみ使用
  const name = path.basename(base);
  const srcAbs = path.join(ORG, name);
  const baseName = name.slice(0, name.length - ext.length);
  const { largeName, thumbName } = await writeImages(fs.readFileSync(srcAbs), baseName);

  const meta = parseMeta(name);
  return {
    title: meta.title || name,
    src: `images/large/${largeName}`,
    thumb: `images/thumbs/${thumbName}`,
    date: meta.date || "",
    tags: meta.tags || []
  };
}
/** 外部画像URLの安全性チェック（ホワイトリストベース） */
const allowedHosts = [
  'res.cloudinary.com',
  'i.imgur.com',
  'storage.googleapis.com',
  'your-cdn-domain.com',
  'user-images.githubusercontent.com',
  'github.com',
  'private-user-images.githubusercontent.com'
];
function validateExternalURL(url) {
  try {
    const u = new URL(url);
    if (!allowedHosts.some(h => u.hostname.endsWith(h))) return false;
    return u.protocol === 'https:';
  } catch { return false; }
}



/** GitHub Issues 取得ロジック */
async function fetchGithubIssues() {
  const token = process.env.GITHUB_TOKEN;
  const owner = process.env.OWNER;
  const repo = process.env.REPO;

  if (!owner || !repo) return [];

  // APIリクエスト（認証があればレート制限緩和）
  const headers = { 'Accept': 'application/vnd.github.v3+json', 'User-Agent': 'Gallery-Builder' };
  if (token) {
    console.log(`Using GITHUB_TOKEN (Length: ${token.length})`);
    headers['Authorization'] = `token ${token}`;
  } else {
    console.log("No GITHUB_TOKEN set (Using Public API)");
  }

  const url = `https://api.github.com/repos/${owner}/${repo}/issues?state=open&labels=gallery&per_page=100`;
  const res = await fetch(url, { headers });

  if (!res.ok) {
    const errBody = await res.text();
    console.error("GitHub API Error Body:", errBody);
    if (res.status === 404) return []; // リポジトリが見つからない場合など
    throw new Error(`GitHub API Error: ${res.status}`);
  }

  const issues = await res.json();
  if (!Array.isArray(issues)) return [];

  const parsed = issues.filter(i => !i.pull_request).map(parseIssueBody).filter(Boolean);

  // 画像はビルド時にダウンロードして自サイトに保存する
  // （GitHub の添付画像URLは外部サイトから直接表示できない場合があるため）
  const items = [];
  for (const it of parsed) {
    const local = await downloadIssueImage(it);
    if (local) items.push(local);
  }
  return items;
}

async function downloadIssueImage(it) {
  let largeName, thumbName;
  try {
    const res = await fetch(it.src, { redirect: "follow" });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const type = res.headers.get("content-type") || "";
    if (!type.startsWith("image/")) throw new Error(`画像ではありません (${type})`);
    const buf = Buffer.from(await res.arrayBuffer());
    if (buf.length > 20 * 1024 * 1024) throw new Error("画像が大きすぎます（20MBまで）");
    ({ largeName, thumbName } = await writeImages(buf, `issue_${it.number}`));
  } catch (e) {
    console.error(`Issue #${it.number} の画像を取得できませんでした: ${e.message}`);
    return null;
  }
  return {
    title: it.title,
    src: `images/large/${largeName}`,
    thumb: `images/thumbs/${thumbName}`,
    date: it.date,
    tags: it.tags
  };
}

function parseIssueBody(issue) {
  const body = issue.body || "";
  let src = "";

  // 1. Markdown Image
  const mdMatch = body.match(/!\[.*?\]\((https:\/\/.+?)\)/);
  if (mdMatch) src = mdMatch[1];

  // 2. HTML Image (fallback)
  if (!src) {
    const htmlMatch = body.match(/<img\s+[^>]*src=["'](https:\/\/.+?)["'][^>]*>/);
    if (htmlMatch) src = htmlMatch[1];
  }

  // 3. GitHub File Link
  if (!src) {
    const linkMatch = body.match(/https:\/\/github\.com\/user-attachments\/assets\/[a-zA-Z0-9-]+/);
    if (linkMatch) src = linkMatch[0];
  }

  // Clean URL
  src = src.split('?')[0];
  if (!src || !validateExternalURL(src)) return null;

  // Metadata Defaults
  let title = issue.title.trim().slice(0, 120);
  let date = issue.created_at.slice(0, 10);
  let tags = issue.labels.map(l => l.name).filter(n => n !== 'gallery').slice(0, 20);

  // Parse Frontmatter (--- ... ---)
  const fmMatch = body.match(/---\r?\n([\s\S]+?)\r?\n---/);
  if (fmMatch) {
    const fm = fmMatch[1];

    // Title
    const tMatch = fm.match(/^title:\s*(.+)$/m);
    if (tMatch) title = tMatch[1].trim().slice(0, 120);

    // Date
    const dMatch = fm.match(/^date:\s*(\d{4}-\d{2}-\d{2})/m);
    if (dMatch) date = dMatch[1];

    // Tags (array format)
    // tags:
    //   - tag1
    //   - tag2
    const tagsMatch = (fm + "\n").match(/tags:\s*\n((?:\s*-\s*.+\n)+)/); // Matches 'tags:' followed by one or more list items
    if (tagsMatch) {
      const tagBlock = tagsMatch[1];
      const foundTags = tagBlock.split('\n')
        .map(line => line.trim())
        .filter(line => line.startsWith('-'))
        .map(line => line.replace(/^-\s*/, '').trim())
        .filter(Boolean);
      if (foundTags.length > 0) {
        tags = foundTags.slice(0, 20);
      }
    }
  }

  // Fallback Date Regex (if not in FM)
  if (!fmMatch) { // Only apply if no frontmatter was found at all
    const dateMatch = body.match(/Date:\s*(\d{4}-\d{2}-\d{2})/i);
    if (dateMatch) date = dateMatch[1];
  }

  return { number: issue.number, title, date, tags, src };
}

/** Instagram 取得ロジック（Instagram API with Instagram Login）
 *  INSTAGRAM_ACCESS_TOKEN が無ければ何もしない。
 *  画像はビルド時にダウンロードして images/large, images/thumbs に保存する
 *  （Instagram の画像URLは期限付きのため、直接参照はしない）。
 */
const IG_API = "https://graph.instagram.com";
const IG_CONFIG = path.join(ROOT, "tools", "instagram.json");

function loadIgConfig() {
  const def = { hashtag: "", exclude: [] };
  if (!fs.existsSync(IG_CONFIG)) return def;
  try {
    const c = JSON.parse(fs.readFileSync(IG_CONFIG, "utf-8"));
    return {
      hashtag: typeof c.hashtag === "string" ? c.hashtag.trim() : "",
      exclude: Array.isArray(c.exclude) ? c.exclude.map(String) : []
    };
  } catch (e) {
    console.error("tools/instagram.json の読み込みに失敗:", e.message);
    return def;
  }
}

async function igGetAll(token) {
  const fields = "id,caption,media_type,media_url,permalink,timestamp,children{media_type,media_url}";
  let url = `${IG_API}/me/media?fields=${encodeURIComponent(fields)}&limit=100&access_token=${encodeURIComponent(token)}`;
  const all = [];
  for (let page = 0; url && page < 20; page++) {
    const res = await fetch(url);
    if (!res.ok) {
      // トークンをログに出さないよう、本文のエラーメッセージだけ表示
      let msg = `${res.status}`;
      try { msg += " " + ((await res.json()).error?.message || ""); } catch {}
      throw new Error(`Instagram API Error: ${msg}`);
    }
    const json = await res.json();
    all.push(...(json.data || []));
    url = json.paging?.next || "";
  }
  return all;
}

/** 投稿URLのショートコード（/p/XXXX/ の XXXX）を取り出す */
function igShortcode(permalink = "") {
  const m = permalink.match(/\/(?:p|reel)\/([^/?#]+)/);
  return m ? m[1] : "";
}

/** キャプションからタイトルとタグを作る */
function igMeta(caption = "") {
  const tags = [...caption.matchAll(/#([^\s#]+)/g)]
    .map(m => m[1].slice(0, 30))
    .slice(0, 20);
  const firstLine = caption.split(/\r?\n/)
    .map(l => l.replace(/#[^\s#]+/g, "").trim())
    .find(Boolean) || "";
  return { title: firstLine.slice(0, 120), tags };
}

async function fetchInstagram() {
  const token = process.env.INSTAGRAM_ACCESS_TOKEN;
  if (!token) {
    console.log("INSTAGRAM_ACCESS_TOKEN 未設定のため Instagram はスキップ");
    return [];
  }
  const cfg = loadIgConfig();
  const exclude = new Set(cfg.exclude);
  const tag = cfg.hashtag.replace(/^#/, "");

  const media = await igGetAll(token);
  const items = [];

  for (const m of media) {
    const code = igShortcode(m.permalink);
    if (!code || exclude.has(code)) continue;
    if (tag && !(m.caption || "").includes(`#${tag}`)) continue;

    // 画像の投稿のみ。カルーセルは最初の画像を使う
    let imgUrl = "";
    if (m.media_type === "IMAGE") imgUrl = m.media_url;
    else if (m.media_type === "CAROUSEL_ALBUM") {
      const first = (m.children?.data || []).find(c => c.media_type === "IMAGE");
      imgUrl = first?.media_url || "";
    }
    if (!imgUrl || !isHttpURL(imgUrl)) continue;

    const safeName = `ig_${code.replace(/[^A-Za-z0-9_-]/g, "")}.webp`;
    const largeAbs = path.join(LARGE, safeName);
    const thumbAbs = path.join(THUMBS, safeName);

    // 生成済みならダウンロードしない
    if (!fs.existsSync(largeAbs) || !fs.existsSync(thumbAbs)) {
      const res = await fetch(imgUrl);
      if (!res.ok) { console.error(`画像取得失敗: ${code} (${res.status})`); continue; }
      const buf = Buffer.from(await res.arrayBuffer());
      await sharp(buf).resize({ width: 1920, withoutEnlargement: true }).webp({ quality: 82 }).toFile(largeAbs);
      await sharp(buf).resize({ width: 640, withoutEnlargement: true }).webp({ quality: 80 }).toFile(thumbAbs);
    }

    const meta = igMeta(m.caption || "");
    const date = (m.timestamp || "").slice(0, 10);
    items.push({
      title: meta.title || `作品 ${date}`,
      src: `images/large/${safeName}`,
      thumb: `images/thumbs/${safeName}`,
      date,
      tags: meta.tags
    });
  }
  return items;
}

async function main() {
  const files = fs.readdirSync(ORG).filter(f => EXTS.has(path.extname(f).toLowerCase()));
  const items = [];
  for (const f of files) {
    const it = await processOne(f);
    if (it) items.push(it);
  }



  // GitHub Issues から画像取得
  try {
    const ghItems = await fetchGithubIssues();
    console.log(`GitHub Issues: ${ghItems.length} 件取得`);
    items.push(...ghItems);
  } catch (e) {
    console.error("GitHub Fetch Warning:", e.message);
  }

  // Instagram から画像取得
  try {
    const igItems = await fetchInstagram();
    console.log(`Instagram: ${igItems.length} 件取得`);
    items.push(...igItems);
  } catch (e) {
    console.error("Instagram Fetch Warning:", e.message);
  }


  // JSON出力
  fs.writeFileSync(OUT_JSON, JSON.stringify(items, null, 2), "utf-8");
  console.log(`✅ 完了: ${items.length} 件`);
}

main().catch(e => console.error(e));
