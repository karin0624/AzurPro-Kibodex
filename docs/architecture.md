```mermaid
flowchart LR
    JapaneseSources[日本語の攻略サイト] --> Scraper[スクレイピングと個体の照合]
    Wiki[星原档案室] --> Scraper
    SkillNames[KiboTL の日本語スキル名] --> Scraper
    AcquisitionGuide[正式版の入手ガイド] --> Scraper
    Scraper --> SQLite[(kibo.sqlite)]
    Astro[Astro と TypeScript] --> Pages[GitHub Pages]
    SQLite --> Pages
    Pages --> Browser[ブラウザの SQL.js と WebAssembly]
    Browser --> Search[名前・属性・職種・スキル効果などの絞り込み]
    Search --> Kibodex[キボ一覧]
    Search --> Skills[該当キボのモード別スキル]
    Skills --> Keywords[効果の用語説明]
```
