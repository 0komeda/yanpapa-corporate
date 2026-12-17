# yanpapa-corporate

このプロジェクトは、セキュリティを重視したアートギャラリーのWebアプリケーションで、タイトル、日付、タグ付きで画像を表示します。以下は、このコードベースを理解する上で重要なパターンとワークフローです。

## アーキテクチャ概要

- **静的Webアプリケーション**: フレームワークを使用せず、純粋なHTML/CSS/JavaScriptで構築
- **セキュリティ重視の設計**: 厳格なContent Security Policy (CSP)などのセキュリティ対策を実装
- **画像処理パイプライン**: Node.jsによる画像の最適化とメタデータ処理

### 主要コンポーネント

1. **フロントエンド (`index.html`, `script.js`, `styles.css`)**:
   - Masonryグリッドレイアウトによるレスポンシブなギャラリー
   - クライアントサイドの検索・ソート機能
   - セキュリティ機能: CSP（metaタグ）、no-referrerポリシー、安全なURL処理

2. **ビルドツール (`tools/build-gallery.mjs`)**:
   - sharpライブラリによる画像処理
   - 2つのサイズ（大・小）でWebP画像を最適化生成
   - ギャラリーデータ用の`images.json`を生成

## 開発ワークフロー

1. **画像処理**:
   ```bash
   # images/originals/ に以下の形式で画像を配置:
   # YYYY-MM-DD_タイトル_タグ1,タグ2.jpg
   node tools/build-gallery.mjs
   ```

2. **作品の投稿**:
   - `gallery` ラベル付きの GitHub Issue から取り込む（`tools/build-gallery.mjs`）
   - 取得に失敗したら `images.json` を変更せずビルドを失敗させる
   - 公開するのはワークフローで `dist/` に集めたファイルだけ
   - 載せるのは、持ち主と共同編集者の投稿だけ

## セキュリティ規約

1. **URL サニタイズ**: 外部URLには必ず `safeURL()` を使用
2. **コンテンツセキュリティ**:
   - インラインスクリプト/スタイルの禁止
   - 画像は self/https/data URIのみ許可
   - フォーム送信や外部スクリプトの禁止

## 共通パターン

1. **画像メタデータ**:
   ```javascript
   {
     title: "文字列 (最大120文字)",
     date: "YYYY-MM-DD",
     tags: ["タグ1", "タグ2"] // 最大20タグ、各30文字まで
     src: "http(s) URL",
     thumb: "http(s) URL"
   }
   ```

2. **DOM更新処理**:
   - テキストコンテンツの設定には `setText()` を使用
   - 画像ソースの設定には `setImage()` を使用
   - カード要素の作成には template (`#card-tpl`) を使用
