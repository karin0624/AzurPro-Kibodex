```mermaid
flowchart TB
    subgraph Update["手動のデータ更新 · npm run data:update"]
        subgraph Scrape["スクレイピング · promilia.wiki（星原档案室）"]
            Catalog["/pet の HTML<br/>収録対象・ゲームID・図鑑番号・中国語検索名<br/>中国版ビルド・詳細パス・画像の有無・騎乗種別"]
            Details["/content/v2/details/pet/#lt;ゲームID#gt;.json.gz<br/>キボ戦闘・キボファイトスキルのID・種別・レベル<br/>クールタイム・消費エネルギー<br/>職種・進化条件・育成・生態"]
            Points["/interactive-map/data/cn-#lt;ビルド#gt;/#lt;地図ID#gt;.js<br/>芽吹の谷 tc-100000・フリス tc-101000<br/>シャルル村 tc-200000<br/>キボID・地点ID・ピンの座標・出現条件"]
            Catalog -->|"個体ID"| Details
            Catalog -->|"同じ中国版ビルド"| Points
        end
        subgraph Raw["固定版ファイルの直接取得 · raw.githubusercontent.com"]
            Japanese["KiboTL/text · c78a7b0 · official/table/<br/>pet.jsonl → キボ名<br/>skill.jsonl → スキル名<br/>skill_level.jsonl → スキル説明と効果検索"]
            Settings["X-Zero-L/AzurPromiliaData · 629eb11<br/>JP/tables/pet.json → 図鑑番号・属性・タイプ・成長段階・星彩<br/>JP/tables/skill_level.json → 説明文IDの照合<br/>CN/tables/skill_level.json → 説明文の差し込み数値"]
        end
        Scrape --> Database[("public/kibo.sqlite<br/>キボ・スキル・進化・生息地")]
        Raw --> Database
    end

    subgraph Included["追加・差し替え時に取得 · リポジトリに同梱"]
        Text["KiboTL の日本語原文 → ローカル JSON<br/>area・world_area・world_borthpos → 地名<br/>common_item → 進化素材名"]
        Images["星原档案室 → キボ画像と属性・刻印アイコン<br/>/media/catalog-thumbs/ → ゲームID別 WebP<br/>属性・刻印 → PNG 9枚"]
        Basemaps["全体底図 → public/habitat/ の WebP<br/>BWIKI → 芽吹の谷・フリスのレベル4を各16枚結合<br/>星原档案室 → シャルル村の底図を北向きに変換"]
    end

    Database --> Pages["GitHub Pages の静的配信"]
    Included --> Pages
    Pages -->|"SQLite・JavaScript・WebAssembly・フォント・画像"| Browser["ブラウザ · 図鑑検索・絞り込み・生息地"]
    Tiles["BWIKI の画像配信先<br/>wiki-dev-patch-oss.oss-cn-hangzhou.aliyuncs.com<br/>/res/ap/map/{xysg,fls}/1.0/G/ の PNG<br/>芽吹の谷・フリスのレベル5〜7"] -->|"拡大時に全体底図より高い解像度が必要なタイル"| Browser
    Browser -->|"クリック時の遷移"| Links["キボ詳細・出典ページ"]
```
