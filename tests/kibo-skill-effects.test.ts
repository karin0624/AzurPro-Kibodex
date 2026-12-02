import assert from "node:assert/strict";
import test from "node:test";
import { readSkillEffects } from "../scripts/kibo-skill-effects.ts";
import { readSkillKeywords } from "../scripts/kibo-skill-keywords.ts";

test("ビリバーのファイト特性から湿気消費・攻撃・回復の原文を抜き出す", () => {
  const consume =
    "敵にダメージを与えた時、自身が「湿気」状態なら、「湿気」を消費し、自身の位置に徐々に広がる水の輪を1つ発生させる。";
  const damage =
    "水の輪が敵に命中すると、攻撃力の120%分の水属性ダメージを与える。";
  const heal =
    "味方キボに命中すると、このキボの攻撃力の60%分のHPを回復し、自身への回復量は2倍になる。";
  const definition =
    "水属性の汎用効果。一部のキボはこの効果を利用して、より強力な効果を発動できる。";
  const description = [
    `${consume}${damage}${heal}この効果は4秒ごとに最大1回まで発動できる。`,
    `「湿気」：${definition}`,
  ].join("\n");

  assert.deepEqual(
    readSkillEffects(description).map(({ tag, text }) => [tag, text]),
    [
      ["湿気消費", consume],
      ["ダメージ", damage],
      ["味方のHP回復", heal],
      ["自身のHP回復", heal],
    ],
  );
  assert.deepEqual(readSkillKeywords(description), { 湿気: definition });
});

test("時間付きの裂傷、シールドの展開、刻印の付与を検索できる", () => {
  const description =
    "追尾する茨を1本放って対象を追撃し、命中すると爆発して岩柱突きを発生させ、エネミーに攻撃力の52.4%分の木属性ダメージを与え、「裂傷」を30秒間付与する。\n「裂傷」：1スタックにつき対象は毎秒、付与者の攻撃力の2%分の無属性ダメージを受ける。";
  assert.deepEqual(
    readSkillEffects(description).map(({ tag }) => tag),
    ["ダメージ", "裂傷"],
  );
  assert.deepEqual(
    readSkillEffects(
      "攻撃を受け止めるシールドを展開し、エネミーが触れた時、爆発して範囲内のエネミーにこのキボの攻撃力の145.9%分の火属性ダメージを与える。さらに味方全員に火の刻印を1つ付与する。",
    ).map(({ tag }) => tag),
    ["ダメージ", "シールド付与", "火の刻印付与"],
  );
});

test("原文に増加量が書かれていない一文から攻撃力上昇を検索できる", () => {
  const text = "自身と最も近い敵との距離に応じて自身の攻撃力が上昇する。";
  assert.deepEqual(
    readSkillEffects(
      `${text}距離が遠いほど攻撃力の上昇量が増加し、最大30%まで上昇する。`,
    ),
    [{ tag: "攻撃力上昇", category: "強化", text }],
  );
});

test("盛宴の回復先は効果を受けた敵方のキボから見た敵になる", () => {
  const text =
    "所持者が瀕死状態になった時、最も近い敵のキボに、そのHP上限の25%分のHPを回復する。";
  const description = `砂塵を巻き上げて前方の敵を攻撃し、最大で攻撃力の430%の地属性ダメージを与え、対象に「盛宴」効果を付与する（10秒間）。\n「盛宴」：${text}`;
  assert.deepEqual(
    readSkillEffects(description).filter(({ category }) => category === "回復"),
    [{ tag: "味方のHP回復", category: "回復", text }],
  );
  assert.deepEqual(readSkillKeywords(description), { 盛宴: text });
});

test("敵が受けるブレイク効率の上昇と自身のブレイク効率の上昇を区別する", () => {
  assert.deepEqual(
    readSkillEffects("地属性の被ブレイク効率を12.5%上昇させる。"),
    [],
  );
  assert.equal(
    readSkillEffects("自身のブレイク効率を12.5%上昇させる。")[0]?.tag,
    "ブレイク効率上昇",
  );
});
