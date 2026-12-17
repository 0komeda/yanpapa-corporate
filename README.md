# yanpapa-corporate

オリジナルイラストのギャラリーサイト。作品の投稿には GitHub Issues を使う。

- 画面: HTML / CSS / JavaScript（フレームワークなし）
- 作品データ: GitHub Issues（`gallery` ラベル）
- ビルドと公開: GitHub Actions → GitHub Pages

公開リポジトリなら、どれも無料で使える。有料のAPIやサービスは使っていない。

## 作品を投稿する

1. https://github.com/0komeda/yanpapa-corporate/issues で「New issue」を押す
2. 次の形で書き、`gallery` ラベルを付けて投稿する

   ```markdown
   ---
   title: 作品タイトル
   date: 2026-01-15
   tags:
     - タグ1
     - タグ2
   ---

   ![](画像をドラッグ&ドロップ)
   ```

3. 2〜3分でサイトに反映される。Issue を閉じるとサイトから消える

画像は20MBまで。反映されないときは、リポジトリの Actions タブで警告を確認する。
作品の取得に失敗したときは公開を中止するので、公開中のサイトはそのまま残る。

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

### 管理画面（任意・ローカル専用）

`npm start` のあと http://localhost:8080/admin/ を開く。サイトには公開されない。

GitHub のトークンが必要。[Fine-grained token](https://github.com/settings/personal-access-tokens) で、
対象をこのリポジトリだけ、権限を Issues と Contents の Read and write だけにする。
トークンは画面を閉じると消え、保存されない。作品の投稿だけなら、トークンの要らない GitHub の Issue 画面を使うほうが安全。

## ファイル構成

| ファイル | 役割 |
| --- | --- |
| `index.html` `about.html` `script.js` `styles.css` | 公開するサイト |
| `images.json` `images/` | 作品データ（ビルドで作られる） |
| `tools/build-gallery.mjs` | Issues から作品データを作る |
| `tools/collect-site.mjs` | 公開するファイルを `dist/` に集めて検証する |
| `admin/` | ローカル専用の管理画面 |
| `.github/workflows/` | 自動ビルドと公開 |

公開するファイルを増やしたときは、`tools/collect-site.mjs` の `FILES` にも追加する。

技術選定の理由、費用、制限は [docs/tech-selection.md](docs/tech-selection.md) を参照。

## ライセンス

© yanpapa
