```mermaid
flowchart LR
    JapaneseSources[日本語の攻略サイト] --> Scraper[スクレイピングと個体の照合]
    Wiki[星原档案室] --> Scraper
    Scraper --> SQLite[(kibo.sqlite)]
    Astro[Astro と TypeScript] --> Pages[GitHub Pages]
    SQLite --> Pages
    Pages --> Browser[ブラウザの SQL.js と WebAssembly]
    Browser --> Kibodex[キボ一覧・名前検索]
```
