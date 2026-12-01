```mermaid
flowchart LR
    Japan[日本版の攻略サイト] --> Scraper[スクレイピングとデータ照合]
    China[中国版のコミュニティ図鑑] --> Scraper
    Scraper --> SQLite[(kibo.sqlite)]
    Scraper --> ChineseSQLite[(kibo-zh-cn.sqlite)]
    Astro[Astro と TypeScript] --> Pages[GitHub Pages]
    SQLite --> Pages
    ChineseSQLite --> Pages
    Pages -->|日本版の一覧データ| Browser[ブラウザの SQL.js と WebAssembly]
    Browser --> Kibodex[キボ一覧・名前検索]
```
