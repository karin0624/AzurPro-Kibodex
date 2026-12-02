```mermaid
flowchart TB
    Archive["星原档案室"]
    Japanese["KiboTL（GitHub）"]
    Settings["AzurPromiliaData（GitHub）"]
    Wiki["BWIKI"]

    subgraph Kibodex["キボ図鑑"]
        Update["手動のデータ更新"]
        Database[("図鑑データ（SQLite）")]
        Assets["同梱素材"]
        Pages["静的配信（GitHub Pages）"]
        App["ブラウザアプリ<br/>検索・絞り込み・生息地表示"]

        Update --> Database
        Database --> Pages
        Assets --> Pages
        Pages -->|"図鑑データと素材"| App
    end

    Archive -->|"スクレイピング<br/>キボ一覧・個体詳細・生息地点"| Update
    Japanese -->|"固定版ファイルの直接取得<br/>キボ名・スキル名・スキル説明の日本語原文"| Update
    Settings -->|"固定版ファイルの直接取得<br/>属性・タイプなどのゲーム設定とスキル数値"| Update
    Archive -->|"別途保存<br/>キボ画像・属性アイコン・シャルル村の底図"| Assets
    Japanese -->|"別途保存<br/>日本語の地名・進化素材名"| Assets
    Wiki -->|"別途保存<br/>芽吹の谷・フリスの全体底図"| Assets
    Wiki -->|"拡大時にブラウザが直接取得<br/>芽吹の谷・フリスの詳細タイル"| App
```
