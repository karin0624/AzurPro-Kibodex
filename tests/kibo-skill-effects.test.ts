import assert from "node:assert/strict";
import test from "node:test";
import { readSkillEffects } from "../scripts/kibo-skill-effects.ts";

import { readSkillKeywords } from "../scripts/kibo-skill-keywords.ts";

test("特性が発動する間隔をダメージと回復の両方に適用する", () => {
  const effects = readSkillEffects(
    "对敌方造成伤害时，水环命中敌方时造成120%攻击力的水属性伤害，命中友方奇波时恢复本奇波60%攻击力的生命值。该效果每4秒至多可触发1次。",
  );
  assert.deepEqual(
    effects.map(({ tag }) => tag),
    ["ダメージ", "味方HP回復"],
  );
  assert.ok(effects.every(({ detail }) => detail.endsWith("4秒につき最大1回")));
});

test("螺旋風刃の通常戦闘とキボファイトの倍率・頻度・時間を保持する", () => {
  const battle = readSkillEffects(
    "甩尾放出3枚螺旋风刃，攻击同一敌方，每枚风刃每0.5秒造成116.3%攻击力的风属性伤害，每枚风刃持续3秒。",
  );
  const fight = readSkillEffects(
    "甩尾放出3枚螺旋风刃，持续攻击同一敌方。每枚风刃每0.5秒造成53%攻击力的风属性伤害，持续3秒。",
  );
  assert.deepEqual(
    [battle[0]?.detail, fight[0]?.detail],
    [
      "風属性・風刃1枚につき0.5秒ごとに攻撃力の116.3%分・風刃3枚を発射・3秒間",
      "風属性・風刃1枚につき0.5秒ごとに攻撃力の53%分・風刃3枚を発射・3秒間",
    ],
  );
});

test("ダメージ倍率の上限とヒット回数の上限を区別する", () => {
  const effects = readSkillEffects(
    "对敌方至多造成2266.8%攻击力的冰属性伤害。对周边敌方造成至多4次357.7%攻击力的雷属性伤害。至多对敌方造成729.5%攻击力的范围雷属性伤害。造成263.1%攻击力的直线冰属性伤害，造成1710.2%攻击力的大范围冰属性伤害。",
  );
  assert.deepEqual(
    effects.map(({ detail }) => detail),
    [
      "氷属性・攻撃力の最大2266.8%分",
      "雷属性・攻撃力の357.7%分 × 最大4回",
      "雷属性・攻撃力の最大729.5%分・範囲",
      "氷属性・攻撃力の263.1%分・直線",
      "氷属性・攻撃力の1710.2%分・広範囲",
    ],
  );
});

test("基礎防御力による追加上昇に上限と効果時間をまとめる", () => {
  const effects = readSkillEffects(
    "在自身周围施放的援护领域，提高领域内友方的防御力3.6%，本奇波每有100点基础防御力额外提高4.1%，至多不超过36%，持续15秒。",
  );
  assert.deepEqual(effects, [
    {
      tag: "防御力上昇",
      category: "強化",
      detail:
        "味方の防御力が3.6%上昇・このキボの基礎防御力100につき4.1%追加で上昇・上限36%・15秒間",
    },
  ]);
});

test("最大HPを参照する回復量と対象・上限回数を保持する", () => {
  assert.deepEqual(
    readSkillEffects(
      "在搭档周围盘旋，恢复附近友方单位生命值，最多3次，每次恢复本奇波生命值上限的3.6%。",
    ),
    [
      {
        tag: "味方HP回復",
        category: "回復",
        detail: "近くの味方のHPを回復（このキボの最大HPの3.6%）・最大3回",
      },
    ],
  );
});

test("キボファイト特性の対象・発動条件・累積上限を保持する", () => {
  assert.deepEqual(
    readSkillEffects(
      "周围友方奇波攻击力提高10%，若友方奇波为木属性，则受治疗效果额外提高15%。",
    ).map(({ detail }) => detail),
    [
      "周囲の味方の攻撃力が10%上昇",
      "味方が木属性の場合・被回復効果が15%追加で上昇",
    ],
  );
  assert.deepEqual(
    readSkillEffects(
      "友方奇波施放奇波特技后，本奇波下次奇波特技伤害提高15%。（至多累计3次，本奇波施放特技后，重新计数）\n处于待部署状态时，每秒为自身恢复25点能量。",
    ).map(({ detail }) => detail),
    [
      "味方キボの特殊スキル発動後・自身の次回の特殊スキルダメージが15%上昇・最大3回まで累積・自身の特殊スキル発動後にリセット",
      "待機中・自身のエネルギーを毎秒25回復",
    ],
  );
});

test("特性のダメージ補正・自傷・発動条件を攻撃ダメージに含めない", () => {
  const effects = readSkillEffects(
    "自身奇波特技造成的伤害提高30%，每次施放奇波特技后受到本奇波生命上限10%的伤害。自身对敌方造成伤害时，赋予其3层「寒冷」效果，每0.2秒最多触发一次。\n「寒冷」：叠至10层时，转化为「冰冻」效果。",
  );
  assert.deepEqual(
    effects.map(({ tag, detail }) => [tag, detail]),
    [
      ["特殊スキルダメージ上昇", "自身の特殊スキルダメージが30%上昇"],
      [
        "自傷",
        "特殊スキル発動後・自身がダメージを受ける（このキボの最大HPの10%）",
      ],
      ["寒冷", "ダメージを与えた時・寒冷を3層付与・0.2秒につき最大1回"],
      ["凍結", "ダメージを与えた時・寒冷が10層に達すると凍結"],
    ],
  );
});

test("天候の日本語名と同じレベルの定義を結び付ける", () => {
  const weather = "将天气变为「烈阳」，持续30秒。";
  const definition =
    "「烈阳」：场上全体火属性奇波造成的火属性伤害提高30%，同时使场上全体非火属性奇波每秒受到自身生命值上限1%的火属性伤害。";
  assert.equal(
    readSkillEffects(weather)[0]?.detail,
    "天候を「烈陽」に変更・30秒間",
  );
  assert.deepEqual(readSkillKeywords(weather), {});
  assert.deepEqual(readSkillKeywords(`${weather}\n${definition}`), {
    烈陽: "場にいる火属性キボは火属性の与ダメージが30%上昇。他の属性のキボは毎秒、自身の最大HPの1%分の火属性ダメージを受ける。",
  });
});

test("縁は通常戦闘のレベル別倍率とキボファイトのスタック条件を保持する", () => {
  const battle =
    "「缘」：每层使持有者造成的火属性伤害提高0.3%，赋予者每有100点基础超限强度，额外提高0.2%，上限不超过3%，持续16秒。";
  const duel =
    "「缘」：每层使持有者造成的火属性伤害提高2%，持续16秒，至多可叠加9层。叠满9层后，额外获得「缘聚」效果，持续16秒。";
  assert.equal(
    readSkillKeywords(battle).縁,
    "1スタックにつき火属性の与ダメージが0.3%上昇。付与者の基礎EX強度100ごとに0.2%加算（上限3%）。効果は16秒間。",
  );
  assert.equal(
    readSkillKeywords(duel).縁,
    "1スタックにつき火属性の与ダメージが2%上昇（16秒間、最大9スタック）。9スタックで「繋がる縁」を16秒間獲得する。",
  );
});

test("蓄風のスタック条件と二つの上昇効果を保持する", () => {
  const description =
    "自身每次施放奇波特技后，获得1层「蓄风」，至多可叠加20层。\n「蓄风」：每层使奇波特技造成的伤害提高1.5%，能量恢复量提高10%。";
  assert.deepEqual(
    readSkillEffects(description).map(({ tag, detail }) => [tag, detail]),
    [
      [
        "特殊スキルダメージ上昇",
        "「蓄風」1スタックにつき特殊スキルダメージが1.5%上昇・最大20スタック",
      ],
      [
        "エネルギー回復量上昇",
        "「蓄風」1スタックにつきエネルギー回復量が10%上昇・最大20スタック",
      ],
    ],
  );
  assert.equal(
    readSkillKeywords(description).蓄風,
    "特殊スキル発動後に1スタック獲得（最大20）。1スタックにつき特殊スキルの与ダメージが1.5%、エネルギー回復量が10%上昇する。",
  );
});

test("状態異常に日本語のゲーム内表記を使い、燃焼の時間は出典の戦闘モードに従う", () => {
  const battle =
    "赋予其「灼烧」效果。\n「灼烧」：每1秒造成4%攻击力的火属性伤害，持续16秒。";
  const duel =
    "赋予其「灼烧」效果。\n「灼烧」：每秒造成赋予者4%攻击力的火属性伤害。";
  assert.equal(readSkillEffects(battle)[0]?.tag, "燃焼");
  assert.equal(
    readSkillKeywords(battle).燃焼,
    "1秒ごとに攻撃力の4%分の火属性ダメージを受ける（16秒間）。",
  );
  assert.equal(
    readSkillKeywords(duel).燃焼,
    "毎秒、付与者の攻撃力の4%分の火属性ダメージを受ける。",
  );
  assert.deepEqual(
    readSkillEffects("赋予其「破甲」效果。赋予其「点燃」效果。").map(
      ({ tag }) => tag,
    ),
    ["アーマーブレイク", "着火"],
  );
});

test("文中の定義とそのレベルにある派生効果を説明に含める", () => {
  assert.equal(
    readSkillKeywords(
      "赋予敌方「裂伤」效果。「裂伤」：每层使持有者每秒受到等同于赋予者2%攻击力的无属性伤害。",
    ).裂傷,
    "1スタックにつき毎秒、付与者の攻撃力の2%分の無属性ダメージを受ける。",
  );
  const keywords = readSkillKeywords(
    "每次受到伤害时累积1层「未燃的怒火」，每次施放奇波特技时，清除所有「未燃的怒火」层数，获得相同层数的「怒火」。\n「怒火」：每层使持有者的生命值上限提高1.5%。",
  );
  assert.match(
    keywords.くすぶる怒火,
    /「怒火」の効果：1スタックにつき最大HPが1\.5%上昇/,
  );
});
