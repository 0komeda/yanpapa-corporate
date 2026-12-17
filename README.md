# yanpapa-corporate

オリジナルイラストのギャラリーサイト。作品の投稿には GitHub Issues を使う。

- 画面: HTML / CSS / JavaScript（フレームワークなし）
- 作品データ: GitHub Issues（`gallery` ラベル）
- ビルドと公開: GitHub Actions → GitHub Pages

公開リポジトリなら、どれも無料で使える。有料のAPIやサービスは使っていない。

## 作品を管理する

すべて GitHub の Issue 画面でできる。スマホのブラウザや GitHub アプリからも使える。

| したいこと | 操作 |
| --- | --- |
| 投稿する | [作品を投稿する](https://github.com/0komeda/yanpapa-corporate/issues/new?template=gallery.md) を開き、Title に作品名を書いて、本文に画像を1枚貼る |
| 日付・タグを付ける | 本文の `date:` と `tags:` に書く（空なら、日付は投稿日、タグはなし） |
| 一覧を見る | [gallery ラベルの Issue](https://github.com/0komeda/yanpapa-corporate/issues?q=is%3Aissue+label%3Agallery) を開く |
| 直す・画像を替える | Issue を開いて Edit で書き直す |
| サイトから消す | Issue を閉じる（Close）。開き直す（Reopen）と、また載る |

投稿や編集のあと、2〜3分でサイトに反映される。反映されないときは、リポジトリの Actions タブで警告を確認する。
作品の取得に失敗したときは公開を中止するので、公開中のサイトはそのまま残る。

- 画像は1枚20MBまで（JPEG・PNG・WebP・AVIF・GIF）
- 載るのは、このリポジトリの持ち主と共同編集者の投稿だけ。ほかの人が投稿しても公開されない
- 本文の書き方の例

  ```markdown
  ---
  date: 2026-01-15
  tags:
    - 水彩
    - 猫
  ---

  （ここに画像）
  ```

### 元の画像について

サイトには、軽くした画像だけを載せる（詳細は幅1920px・画質82、一覧は幅640px・画質80のWebP）。
**元の画像は、投稿した Issue にそのまま残る。** 必要なときは Issue の画像を開いて保存する。

- Issue を削除（Delete）すると元画像も失うおそれがあるため、消すときは閉じる（Close）だけにする
- GitHub は保管専用のサービスではないので、原本は手元にも残しておく
- 公開リポジトリのため、Issue の元画像は誰でも見られる。高画質で公開したくない作品は、縮小してから貼る

## ローカルで動かす

Node.js 22 以上が必要。

```bash
npm install
npm run build   # Issues から images.json と画像を作る
npm start       # http://localhost:8080
npm test        # ビルド処理のテスト
npm run collect # 公開するファイルを dist/ に集めて検証する
```

設定を変えたいときだけ、`.env.example` を `.env` にコピーして編集する。

## ファイル構成

| ファイル | 役割 |
| --- | --- |
| `index.html` `about.html` `script.js` `styles.css` | 公開するサイト |
| `images.json` `images/` | 作品データ（ビルドで作られる） |
| `tools/build-gallery.mjs` | Issues から作品データを作る |
| `tools/collect-site.mjs` | 公開するファイルを `dist/` に集めて検証する |
| `.github/ISSUE_TEMPLATE/` | 作品を投稿するときのひな形 |
| `.github/workflows/` | 自動ビルドと公開 |

公開するファイルを増やしたときは、`tools/collect-site.mjs` の `FILES` にも追加する。

技術選定の理由、費用、制限は [docs/tech-selection.md](docs/tech-selection.md) を参照。

## ライセンス

© yanpapa
