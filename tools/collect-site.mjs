// 公開するファイルだけを dist/ に集め、公開してよい内容かを確かめる。
// 問題が1つでもあれば終了コード 1 で止まり、デプロイされない。
import fs from "node:fs";
import path from "node:path";

const DIST = "dist";
const FILES = ["index.html", "about.html", "script.js", "styles.css", "images.json", "robots.txt"];
const IMAGE_DIRS = ["images/large", "images/thumbs"];
const SECRETS = /gh[pousr]_[A-Za-z0-9]{36}|github_pat_\w{50,}|AIza[\w-]{35}|\bsk-[\w-]{20,}|AKIA[0-9A-Z]{16}|-----BEGIN [A-Z ]*PRIVATE KEY/;

fs.rmSync(DIST, { recursive: true, force: true });
for (const f of FILES) fs.cpSync(f, path.join(DIST, f));
for (const d of IMAGE_DIRS) fs.cpSync(d, path.join(DIST, d), { recursive: true });

const errors = [];
const items = JSON.parse(fs.readFileSync(path.join(DIST, "images.json"), "utf-8"));
if (!Array.isArray(items)) errors.push("images.json が配列ではありません");
else for (const it of items) {
  for (const f of [it.src, it.thumb]) {
    if (!/^images\/(large|thumbs)\/[^/]+$/.test(f) || !fs.existsSync(path.join(DIST, f))) errors.push(`画像がありません: ${f}（${it.title}）`);
  }
}

const published = fs.readdirSync(DIST, { recursive: true, withFileTypes: true }).filter(e => !e.isDirectory());
for (const e of published) {
  const file = path.relative(DIST, path.join(e.parentPath, e.name)).replaceAll(path.sep, "/");
  const isImage = /^images\/(large|thumbs)\/[^/]+\.(webp|jpe?g|png)$/.test(file);
  if (!e.isFile() || (!isImage && !FILES.includes(file))) errors.push(`公開対象ではないファイルです: ${file}`);
  // 見つけた値そのものはログに出さない
  else if (!isImage && SECRETS.test(fs.readFileSync(path.join(DIST, file), "utf-8"))) errors.push(`秘密情報らしき文字列があります: ${file}`);
}

if (errors.length) {
  console.error(`公開を中止しました\n- ${errors.join("\n- ")}`);
  process.exitCode = 1;
} else {
  console.log(`✅ 公開するファイル: ${published.length} 個（作品 ${items.length} 件）`);
}
