## コマンド

- `npm ci` — Node.js 24 で依存関係と Git フックをセットアップ
- `npm run dev` — 図鑑の開発サーバーを起動
- `npm run build` — 静的ファイルを生成
- `npm run check` — Biome・型・コードコメントを検査
- `npx playwright install chromium` — ブラウザテスト用の Chromium を準備
- `npm test` — データ・検索・ブラウザテストを実行
- `npm run data:update` — 公開資料を照合して SQLite を更新

## 機能

- キボの名前・属性・タイプ・出典画像へのリンクを一覧表示
- 日本語名または中国語表記で絞り込み
- 日本語名が未確認のキボを「?」とシルエット付きで表示
- 属性・成長段階・職種・騎乗可否・星彩・タイプで絞り込み
- スキル効果で絞り込み、該当キボのモード別全スキルを表示
- スキル効果のキーワードから用語の説明を表示

## ドキュメント

- [アーキテクチャ](docs/architecture.md)
