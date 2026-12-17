// 実際の通信はせず、GitHub の応答を差し替えてビルドを確かめる
import { test } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { pathToFileURL, fileURLToPath } from "node:url";
import sharp from "sharp";

const SCRIPT = fileURLToPath(new URL("./build-gallery.mjs", import.meta.url));
const OLD = '[{"title":"公開中の作品"}]';
const png = await sharp({ create: { width: 40, height: 20, channels: 3, background: "#f00" } }).png().toBuffer();
const sideways = await sharp({ create: { width: 40, height: 20, channels: 3, background: "#00f" } })
  .jpeg().withMetadata({ orientation: 6 }).toBuffer();

const issue = (number, body, extra = {}) =>
  ({ number, title: `作品${number}`, created_at: "2026-12-01T00:00:00Z", labels: [{ name: "gallery" }], author_association: "OWNER", body, ...extra });
const IMG = "https://github.com/user-attachments/assets/abc";

/** responses: URL の一部 → { status, json, image } */
function build(responses) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "gallery-"));
  fs.writeFileSync(path.join(dir, "images.json"), OLD);
  const table = Object.entries(responses).map(([k, v]) => [k, { ...v, image: v.image?.toString("base64") }]);
  fs.writeFileSync(path.join(dir, "mock.mjs"), `
    const table = ${JSON.stringify(table)};
    globalThis.fetch = async url => {
      const r = table.find(([k]) => String(url).includes(k))?.[1];
      if (!r) throw new Error("想定外の通信: " + url);
      const body = r.image ? Buffer.from(r.image, "base64") : JSON.stringify(r.json ?? {});
      return new Response(body, { status: r.status ?? 200, headers: { "content-type": r.type ?? (r.image ? "image/png" : "application/json"), ...r.headers } });
    };`);
  const run = spawnSync(process.execPath, ["--import", pathToFileURL(path.join(dir, "mock.mjs")).href, SCRIPT],
    { cwd: dir, encoding: "utf-8", env: { PATH: process.env.PATH, OWNER: "o", REPO: "r" } });
  const json = fs.readFileSync(path.join(dir, "images.json"), "utf-8");
  const meta = name => sharp(fs.readFileSync(path.join(dir, name))).metadata();
  return { code: run.status, log: run.stdout + run.stderr, json, meta };
}

test("Issue から作品を作る（タイトル・日付・タグ・記号）", async () => {
  const body = `---\ntitle: Tom & "Jerry"\ndate: 2026-01-02\ntags:\n  - 水彩\n  - 猫\n---\n\n![](${IMG})`;
  const r = build({ "&page=1": { json: [issue(1, body)] }, "assets/abc": { image: png } });
  assert.equal(r.code, 0, r.log);
  assert.deepEqual(JSON.parse(r.json), [{ title: 'Tom & "Jerry"', src: "images/large/issue_1.webp", thumb: "images/thumbs/issue_1.webp", date: "2026-01-02", tags: ["水彩", "猫"] }]);
});

for (const status of [404, 403, 503]) {
  test(`GitHub API が ${status} のときは公開中のデータを残して失敗する`, () => {
    const r = build({ "&page=1": { status } });
    assert.equal(r.code, 1);
    assert.equal(r.json, OLD);
  });
}

test("画像サーバーの障害では失敗し、消えた画像だけなら飛ばして続ける", () => {
  const list = { json: [issue(1, `![](${IMG})`), issue(2, "![](https://i.imgur.com/ok.png)")] };
  const down = build({ "&page=1": list, "assets/abc": { status: 503 }, "ok.png": { image: png } });
  assert.equal(down.code, 1);
  assert.equal(down.json, OLD);
  const gone = build({ "&page=1": list, "assets/abc": { status: 404 }, "ok.png": { image: png } });
  assert.equal(gone.code, 0);
  assert.deepEqual(JSON.parse(gone.json).map(i => i.title), ["作品2"]);
});

test("101件目以降も取り込む", () => {
  const page1 = Array.from({ length: 100 }, (_, i) => issue(i + 1, "画像なし"));
  const r = build({ "&page=1": { json: page1 }, "&page=2": { json: [issue(101, `![](${IMG})`)] }, "assets/abc": { image: png } });
  assert.equal(r.code, 0, r.log);
  assert.deepEqual(JSON.parse(r.json).map(i => i.title), ["作品101"]);
});

test("許可したホストに似た名前の別ホストは使えない", () => {
  const r = build({ "&page=1": { json: [issue(1, `![](${IMG})`), issue(2, "![](https://evilgithub.com/a.png)")] }, "assets/abc": { image: png } });
  assert.equal(r.code, 0, r.log);
  assert.deepEqual(JSON.parse(r.json).map(i => i.title), ["作品1"]);
});

test("持ち主以外の投稿は、ラベルが付いていても載せない", () => {
  const r = build({ "&page=1": { json: [issue(1, `![](${IMG})`), issue(2, `![](${IMG})`, { author_association: "NONE" }), issue(3, `![](${IMG})`, { author_association: "CONTRIBUTOR" })] }, "assets/abc": { image: png } });
  assert.equal(r.code, 0, r.log);
  assert.deepEqual(JSON.parse(r.json).map(i => i.title), ["作品1"]);
  assert.match(r.log, /#2, #3/);
});

test("投稿テンプレートのまま画像を貼っただけでも作品になる", () => {
  const template = fs.readFileSync(new URL("../.github/ISSUE_TEMPLATE/gallery.md", import.meta.url), "utf-8").replace(/^---\n[\s\S]*?\n---\n\n/, "");
  const post = `${template}\n<img width="800" height="600" alt="Image" src="${IMG}" />`;
  const r = build({ "&page=1": { json: [issue(1, post, { created_at: "2026-01-01T20:00:00Z" }), issue(2, post.replace("date: ", "date: 2025-05-05").replace("  - ", "  - 水彩\n  - 猫"))] }, "assets/abc": { image: png } });
  assert.equal(r.code, 0, r.log);
  assert.deepEqual(JSON.parse(r.json).map(({ title, date, tags }) => ({ title, date, tags })), [
    { title: "作品1", date: "2026-01-02", tags: [] }, { title: "作品2", date: "2025-05-05", tags: ["水彩", "猫"] }]);
});

test("スマホ写真の向きを反映し、メタデータを残さない", async () => {
  const r = build({ "&page=1": { json: [issue(1, `![](${IMG})`)] }, "assets/abc": { image: sideways } });
  const m = await r.meta("images/large/issue_1.webp");
  assert.deepEqual([m.width, m.height, m.exif], [20, 40, undefined]);
});

test("20MBを超える画像は、受信の途中でやめる", () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "gallery-"));
  fs.writeFileSync(path.join(dir, "mock.mjs"), `
    let sent = 0;
    process.on("exit", () => console.log("sentMB=" + sent));
    globalThis.fetch = async url => String(url).includes("&page=1")
      ? Response.json([${JSON.stringify(issue(1, `![](${IMG})`))}, ${JSON.stringify(issue(2, "![](https://i.imgur.com/ok.png)"))}])
      : String(url).includes("ok.png")
        ? new Response(Buffer.from("${png.toString("base64")}", "base64"), { headers: { "content-type": "image/png" } })
        : new Response(new ReadableStream({ pull(c) { sent++; c.enqueue(new Uint8Array(1024 * 1024)); if (sent >= 500) c.close(); } }), { headers: { "content-type": "image/png" } });`);
  const run = spawnSync(process.execPath, ["--import", pathToFileURL(path.join(dir, "mock.mjs")).href, SCRIPT],
    { cwd: dir, encoding: "utf-8", env: { PATH: process.env.PATH } });
  assert.equal(run.status, 0, run.stderr);
  assert.ok(Number(run.stdout.match(/sentMB=(\d+)/)[1]) < 30, run.stdout);
  assert.equal(JSON.parse(fs.readFileSync(path.join(dir, "images.json"), "utf-8")).length, 1);
});

test("回数制限は原因が分かるように伝える", () => {
  const r = build({ "&page=1": { status: 403, headers: { "x-ratelimit-remaining": "0", "x-ratelimit-reset": "1800000000" } } });
  assert.equal(r.code, 1);
  assert.match(r.log, /回数制限/);
});

test("作品があるのに画像が1枚も取れなければ、空で上書きせずに止まる", () => {
  for (const asset of [{ status: 404 }, { image: png, type: "image/svg+xml" }, { json: {}, type: "text/html" }]) {
    const r = build({ "&page=1": { json: [issue(1, `![](${IMG})`)] }, "assets/abc": asset });
    assert.equal(r.code, 1);
    assert.equal(r.json, OLD);
  }
});

test("Issue が0件なら空のギャラリーになる", () => {
  const r = build({ "&page=1": { json: [] } });
  assert.equal(r.code, 0, r.log);
  assert.equal(r.json, "[]");
});
