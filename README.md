# yanpapa-corporate

アートギャラリーWebサイト - GitHub Issuesをコンテンツ管理システムとして使用

## セットアップ

### 1. 依存パッケージのインストール
```bash
npm install
```

### 2. GitHub Personal Access Tokenの取得
1. https://github.com/settings/tokens にアクセス
2. "Generate new token (classic)" をクリック
3. `repo` スコープにチェックを入れる
4. トークンを生成してコピー

### 3. 環境変数の設定
`.env` ファイルにGitHub Personal Access Tokenを設定してください:
```
GITHUB_TOKEN=あなたのトークンをここに貼り付け
```

### 4. ギャラリーのビルド
```bash
npm run build
```
このコマンドでGitHub Issuesから画像情報を取得し、`images.json`を生成します。

### 5. 開発サーバーの起動
```bash
npm start
```
ブラウザで http://localhost:8080 を開いてギャラリーを確認できます。

## 作品の管理方法

### GitHub Issuesで直接管理（推奨）

最もシンプルで安全な方法です。

**作品の投稿:**
1. https://github.com/0komeda/yanpapa-corporate/issues にアクセス
2. "New issue" をクリック
3. 以下の形式で記入:
   ```markdown
   ---
   title: 作品タイトル
   date: 2024-01-15
   tags:
     - タグ1
     - タグ2
   ---
   
   ![](画像をドラッグ&ドロップ)
   ```
4. Labels に `gallery` を追加
5. "Submit new issue" をクリック
6. 自動的にギャラリーに反映されます（2-3分）

**詳細な手順:**
詳しい使い方は `github_issues_guide.md` を参照してください。

### 管理画面の使い方（オプション）

ローカル環境でのみ使用可能です。

**アクセス:**
http://localhost:8080/admin/

**使用方法:**
1. GitHub Personal Access Tokenを入力
2. 作品の追加・編集・削除
3. `npm run build` を実行してギャラリーを更新
4. 変更をGitHubにプッシュ

**注意:** 
- 管理画面はローカル環境専用です
- GitHub Pagesにはデプロイしないでください

## プロジェクト構成

- `index.html` - ギャラリーのメインページ
- `admin/` - 管理画面
- `images/` - 画像ファイル（large, thumbs）
- `images.json` - ギャラリーデータ（ビルド時に自動生成）
- `tools/build-gallery.mjs` - ビルドスクリプト

## セキュリティ

- `.env` ファイルは `.gitignore` に含まれており、Gitにコミットされません
- GitHub Personal Access Tokenは安全に管理してください
- 管理画面のトークンはブラウザのメモリ内のみで保持されます

## ライセンス

© yanpapa