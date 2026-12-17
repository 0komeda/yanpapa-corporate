import { test } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

const SCRIPT = fileURLToPath(new URL("./collect-site.mjs", import.meta.url));
const WORK = { title: "作品", src: "images/large/a.webp", thumb: "images/thumbs/a.webp" };

/** files: 追加・上書きするファイル */
function collect(files = {}) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "site-"));
  const base = {
    "index.html": "", "about.html": "", "script.js": "", "styles.css": "", "robots.txt": "",
    "images.json": JSON.stringify([WORK]), "images/large/a.webp": "x", "images/thumbs/a.webp": "x",
    "admin/index.html": "管理", ".env": "SECRET=1", "node_modules/x/package.json": "{}", "images/originals/a.jpg": "x"
  };
  for (const [f, body] of Object.entries({ ...base, ...files })) {
    fs.mkdirSync(path.dirname(path.join(dir, f)), { recursive: true });
    fs.writeFileSync(path.join(dir, f), body);
  }
  const run = spawnSync(process.execPath, [SCRIPT], { cwd: dir, encoding: "utf-8" });
  return { code: run.status, log: run.stdout + run.stderr, dist: path.join(dir, "dist") };
}

test("公開するファイルだけが dist に入る", () => {
  const r = collect();
  assert.equal(r.code, 0, r.log);
  const files = fs.readdirSync(r.dist, { recursive: true }).map(f => f.replaceAll(path.sep, "/")).sort();
  assert.deepEqual(files, ["about.html", "images", "images.json", "images/large", "images/large/a.webp",
    "images/thumbs", "images/thumbs/a.webp", "index.html", "robots.txt", "script.js", "styles.css"]);
});

test("画像が欠けていたら止まる", () => {
  assert.equal(collect({ "images.json": JSON.stringify([{ ...WORK, src: "images/large/none.webp" }]) }).code, 1);
  assert.equal(collect({ "images.json": JSON.stringify([{ ...WORK, src: "../.env" }]) }).code, 1);
});

test("秘密情報らしき文字列があれば、値を出さずに止まる", () => {
  const fake = "ghp_" + "a".repeat(36);
  const r = collect({ "script.js": `const t="${fake}"` });
  assert.equal(r.code, 1);
  assert.ok(!r.log.includes(fake));
});

test("画像フォルダに想定外のファイルがあれば止まる", () => {
  assert.equal(collect({ "images/large/memo.txt": "x" }).code, 1);
});
