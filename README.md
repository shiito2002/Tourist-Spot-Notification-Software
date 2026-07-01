# 🗺️ 観光スポットナビ — PWA版

> ドライブ中に周辺の観光スポットを自動検知し、音声で解説するプログレッシブウェブアプリ（PWA）です。  
> スマートフォンのホーム画面に追加すれば、ネイティブアプリのように使えます。

---

## ✨ 主な機能

| 機能 | 説明 |
|------|------|
| 📍 GPS自動検知 | 現在地周辺の観光スポットをリアルタイムで検出 |
| 🔊 音声ナレーション | 検出したスポットの概要をWeb Speech APIで自動読み上げ |
| 🗺️ 地図切り替え | OpenStreetMap・地理院タイル・CartoCDNなど複数の地図を切り替え表示 |
| 🏷️ カテゴリフィルター | 神社仏閣・城・自然・温泉などカテゴリで絞り込み |
| 📖 Wikipedia連携 | スポットの詳細情報をWikipediaから自動取得して表示 |
| 📱 PWA対応 | ホーム画面に追加してオフラインでも基本機能が動作 |
| 🌙 ダークテーマ | 夜間ドライブにも優しいダークUI |

---

## 🚀 GitHub Pagesへのデプロイ手順

GitHub Pagesを使えば、**無料で**アプリをインターネットに公開できます。  
以下の手順に沿って進めてください。

### ステップ 1 — GitHubリポジトリを作成

1. [GitHub](https://github.com) にログインします
2. 右上の「**+**」ボタン → 「**New repository**」をクリック
3. リポジトリ名を入力します（例: `tourist-spot-navi`）
4. 「**Public**」を選択します（GitHub Pages無料版はPublicリポジトリが必要）
5. 「**Create repository**」をクリック

### ステップ 2 — コードをリポジトリにプッシュ

ターミナル（コマンドプロンプト）を開き、プロジェクトフォルダで以下を実行します：

```bash
git init
git add .
git commit -m "初回コミット: 観光スポットナビPWA"
git branch -M main
git remote add origin https://github.com/あなたのユーザー名/tourist-spot-navi.git
git push -u origin main
```

> **💡 ヒント**: `あなたのユーザー名` の部分は、実際のGitHubユーザー名に置き換えてください。

### ステップ 3 — GitHub Pagesを有効化

1. GitHubのリポジトリページを開きます
2. 上部メニューの「**Settings**」（設定）をクリック
3. 左のサイドバーから「**Pages**」をクリック

### ステップ 4 — ソースブランチとフォルダを選択

1. **Source** セクションで「**Deploy from a branch**」を選択
2. **Branch** ドロップダウンから「**main**」を選択
3. フォルダは「**/ (root)**」のままにします
4. 「**Save**」をクリック

### ステップ 5 — デプロイを待つ

- 設定を保存すると、GitHub Actionsが自動的にデプロイを開始します
- 通常 **1〜3分** でデプロイが完了します
- リポジトリの「**Actions**」タブでデプロイの進行状況を確認できます
- 緑のチェックマーク ✅ が表示されたら完了です

### ステップ 6 — 公開URLにアクセス

デプロイ完了後、以下のURLでアプリにアクセスできます：

```
https://あなたのユーザー名.github.io/tourist-spot-navi/
```

> **📌 注意**: URLは **Settings → Pages** のページ上部にも表示されます。

---

## 📲 スマートフォンへのインストール方法

PWAはブラウザからホーム画面に追加するだけで、アプリのように使えます。

### iPhone / iPad（Safari）

1. **Safari** で公開URLを開きます
2. 画面下部の **共有ボタン**（□に↑のアイコン）をタップ
3. 「**ホーム画面に追加**」をタップ
4. アプリ名を確認し、「**追加**」をタップ
5. ホーム画面にアプリアイコンが表示されます 🎉

### Android（Chrome）

1. **Chrome** で公開URLを開きます
2. 右上の **メニュー**（︙）をタップ
3. 「**ホーム画面に追加**」または「**アプリをインストール**」をタップ
4. 確認ダイアログで「**追加**」をタップ
5. ホーム画面にアプリアイコンが表示されます 🎉

---

## 🛠️ 使用技術・API

このアプリは **すべて無料のAPI・ライブラリ** で構成されています。

| 技術 | 用途 | 料金 |
|------|------|------|
| [Overpass API](https://overpass-api.de/) | OpenStreetMapからの観光スポット検索 | 無料 |
| [Wikipedia API](https://www.mediawiki.org/wiki/API:Main_page) | スポットの詳細情報・概要テキスト取得 | 無料 |
| [Web Speech API](https://developer.mozilla.org/ja/docs/Web/API/Web_Speech_API) | ブラウザ内蔵の音声合成による読み上げ | 無料 |
| [Leaflet](https://leafletjs.com/) | インタラクティブな地図表示 | 無料 |
| [OpenStreetMap](https://www.openstreetmap.org/) | 地図タイル | 無料 |
| [地理院タイル](https://maps.gsi.go.jp/development/ichiran.html) | 日本の国土地理院による地図タイル | 無料 |
| [CartoCDN](https://carto.com/basemaps/) | ダークテーマ用の地図タイル | 無料 |
| [GitHub Pages](https://pages.github.com/) | 静的サイトホスティング | 無料 |

---

## 🔒 HTTPSについて

GPS（位置情報API）はセキュリティ上の理由から、**HTTPS接続が必須**です。

- **GitHub Pages** は自動的にHTTPSを提供するため、追加の設定は不要です ✅
- ローカルで開発する場合は `localhost` でもGPSが動作します
- HTTP接続（`http://`）ではGPSが動作しないため、必ずHTTPS環境でお使いください

---

## 📁 ファイル構成

```
📂 プロジェクトルート
├── index.html          … メインHTML
├── index.css           … スタイルシート
├── app.js              … アプリケーションエントリーポイント
├── sw.js               … Service Worker（キャッシュ管理）
├── manifest.json       … PWAマニフェスト
├── README.md           … このファイル
├── 📂 modules/
│   ├── gps.js          … GPS・位置情報モジュール
│   ├── spots.js        … スポット検索モジュール
│   ├── wiki.js         … Wikipedia連携モジュール
│   ├── speech.js       … 音声合成モジュール
│   └── storage.js      … ローカルストレージ管理
└── 📂 icons/
    ├── icon-192.png    … PWAアイコン（192×192）
    └── icon-512.png    … PWAアイコン（512×512）
```

---

## 📄 ライセンス

MIT License

---

<p align="center">🚗 安全運転で観光をお楽しみください！ 🗾</p>
