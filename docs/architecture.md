# キボ図鑑のデータ取得と配信

## 手動のデータ更新

`npm run data:update` を手動で実行すると、星原档案室と GitHub の資料を照合し、`public/kibo.sqlite` を更新する。公開ビルド・デプロイ・テストからはこのコマンドを呼び出さない。

### 星原档案室からのスクレイピング

取得先のホストは `promilia.wiki`。一覧の HTML を解析し、同じサイトが配信する個体の詳細データと生息地の点位ファイルを読む。

- **キボ一覧**　`/pet` の HTML 内の一覧データから、収録対象のゲームID、図鑑番号、検索に使う中国語名、中国版のビルド番号、個体ごとの詳細データのパス、画像の有無、分類を取得する。分類のうち騎乗種別は騎乗可否の絞り込みに使う。[一覧ページ](https://promilia.wiki/pet)
- **キボ個体詳細**　`/content/v2/details/pet/<ゲームID>.json.gz` を一覧の各個体について取得する。職種の判定に使う労働データ、キボ戦闘・キボファイトスキルのID・種別・レベル・クールタイム・消費エネルギー、進化先・必要レベル・素材を取り出す。身長、経験値、育成、ステータス、ドロップ、牧場、因子など、現行画面に表示しない項目も SQLite に保存する。
- **生息地点**　`/interactive-map/data/cn-<ビルド>/<地図ID>.js` の埋め込みデータを展開する。芽吹の谷 `tc-100000`、フリス `tc-101000`、シャルル村 `tc-200000` から捕獲対象のキボIDと地点ID、座標、昼夜・出現候補・進行条件を取り出す。座標はピンの表示、昼夜と出現候補は地図上の絞り込みに使い、進行条件は SQLite に保存する。図鑑一覧と同じ中国版ビルドのファイルを使う。

### GitHub の固定版ファイルを直接取得

同じ手動更新で、以下の JSON・JSONL ファイルを `raw.githubusercontent.com` から直接ダウンロードする。

- **KiboTL/text**　`official/table/` の `pet.jsonl`、`skill.jsonl`、`skill_level.jsonl` から、それぞれキボ名、スキル名、スキル説明の日本語原文を取得する。説明から効果検索と用語表示に使う箇所を抽出する。[固定版の日本語原文](https://github.com/KiboTL/text/tree/c78a7b02d1af1569a77e48b32302773fc682b49c/official/table)
- **AzurPromiliaData**　`JP/tables/pet.json` で図鑑番号を一覧と照合し、属性・タイプ・成長段階・星彩の有無を決める。`JP/tables/skill_level.json` でスキルID・レベルと説明文のキーを対応付け、同じ組み合わせを確認できた `CN/tables/skill_level.json` の数値を日本語原文に差し込む。シャドウスラッシュ Lv.3 の倍率は、星原档案室の個体詳細にある同レベルの戦闘設定と版を照合して補う。[固定版のゲーム設定表](https://github.com/X-Zero-L/AzurPromiliaData/tree/629eb112976d309c0f288b7fa77594ff2ee618a3)

資料はゲームIDなどで照合し、必須の日本語原文やスキル数値を確認できない場合は更新を失敗させる。取得処理は [図鑑更新](../scripts/scrape-kibo.ts)、[個体詳細と日本語原文](../scripts/scrape-kibo-zh-cn.ts)、[ゲーム設定](../scripts/kibo-filters.ts)、[生息地](../scripts/scrape-kibo-habitats.ts) を参照。

## リポジトリに同梱するデータと素材

ここに挙げるファイルは追加・差し替え時に用意し、公開ビルドではリポジトリに保存済みのファイルを使う。

- **地図の日本語地名**　KiboTL の `area.jsonl`、`world_area.jsonl`、`world_borthpos.jsonl` から照合済みの原文を JSON に保存する。公開ビルドでも必須の原文を検証する。地名の位置は、星原档案室の公開地図データにある地域の範囲・詳細地名の座標を底図に合わせて設定している。[保存した原文](../data/kibo-habitat-originals.json) · [原文照合の記録](https://github.com/karin0624/AzurPro-Kibodex/pull/40) · [座標の調査](https://github.com/karin0624/AzurPro-Kibodex/issues/11)
- **進化素材の日本語名**　KiboTL の `common_item.jsonl` から、使う名前をローカル JSON に抜き出す。素材IDで照合し、登録のない素材は個体詳細に収録された中国語名で表示する。[原文](https://github.com/KiboTL/text/blob/c78a7b02d1af1569a77e48b32302773fc682b49c/official/table/common_item.jsonl) · [保存した名前](../data/kibo-evolution-item-names.json)
- **キボ画像・属性アイコン**　キボ画像は星原档案室の `/media/catalog-thumbs/` の WebP をゲームID別に保存し、取得元URLと取得日を記録する。属性・刻印に使う PNG 9枚も星原档案室から取得して同梱している。属性アイコンはサイト単位の出典を記録している。[キボ画像の取得元](../data/kibo-image-sources.json) · [属性アイコンの追加](https://github.com/karin0624/AzurPro-Kibodex/pull/21)
- **生息地マップの全体底図**　芽吹の谷とフリスはBWIKIのレベル4のタイルを各16枚結合した1,024pxの画像。シャルル村は星原档案室の `/interactive-map/native/tex_minimap_200000.webp`（2,048px）を180度回転して北向きに揃えた画像。いずれも WebP として同梱している。[同梱画像](../public/habitat/) · [底図の作成記録](https://github.com/Gilgamesh99/Azur_Promilia_Map/blob/3cb5532d17f4d4977850ce88c3858c45a2e3bfd4/docs/basemaps.md)

初回に使った星原図志の自作地形調査図にはMIT許諾文が付いていた。現行の底図と詳細タイルの [出典記録](../public/habitat/LICENSE.txt) と差し替え時のPRには、画像の再配布を認める根拠の記載がない。BWIKIは対象コンテンツにCC BY-NC-SA 3.0を掲げ、ゲーム画像の権利はゲーム側に帰属すると明記している。[初回公開時の許諾文](https://github.com/karin0624/AzurPro-Kibodex/blob/2b054a95fa3def39c57a0fa6d698f2466de70c16/public/habitat/LICENSE.txt) · [差し替えの記録](https://github.com/karin0624/AzurPro-Kibodex/pull/12) · [BWIKIの権利表記](https://wiki.biligame.com/ap/首页)

## 公開サイトの閲覧時とテスト時の通信

- **閲覧時の同一配信元**　GitHub Pages が SQLite、WebAssembly、フォント、キボ画像、属性アイコン、全体底図を配信する。ブラウザで SQL.js が SQLite を読み、検索や絞り込みに使う。
- **閲覧時の外部画像取得**　芽吹の谷・フリスを拡大し、表示幅・端末の画素密度・倍率から求めた解像度が1,024pxを超えると、ブラウザがレベル5〜7から一つ選ぶ。BWIKIの画像配信先 `wiki-dev-patch-oss.oss-cn-hangzhou.aliyuncs.com` の `/res/ap/map/{xysg,fls}/1.0/G/<レベル>/tile-<x>_<y>.png` から表示範囲のタイルを取得する。取得に失敗すると同梱の全体底図が見える。キボ詳細や出典の外部リンクは、利用者のクリックで遷移する。[地図の配信先](../src/lib/kibo-habitat-regions.ts) · [タイルの読み込み](../src/lib/kibo-habitat-tiles.ts)
- **テスト時**　ローカル配信とフィクスチャを使う。詳細タイルへのリクエストはテスト内で応答を置き換えるか遮断し、想定外の外部アクセスは遮断してテストを失敗させる。[テストの設定](../tests/browser/fixtures.ts) · [地図のテスト](../tests/browser/kibo-habitat.spec.ts)
