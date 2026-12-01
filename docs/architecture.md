```mermaid
flowchart LR
    JapaneseSources[日本語の攻略サイト] --> Scraper[スクレイピングと個体の照合]
    Wiki[星原档案室] --> Scraper
    SkillNames[KiboTL の日本語スキル名] --> Scraper
    Scraper --> SQLite[(kibo.sqlite)]
    Astro[Astro と TypeScript] --> Pages[GitHub Pages]
    SQLite --> Pages
    Pages --> Browser[ブラウザの SQL.js と WebAssembly]
    Browser --> Search[名前・属性・職種・スキル効果などの絞り込み]
    Search --> Kibodex[検索条件に応じて展開するキボカード]
    Kibodex --> Skills[キボ戦闘スキルとキボファイトスキルのタブ]
    Skills --> Keywords[効果の用語説明]
```
