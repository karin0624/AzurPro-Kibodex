import assert from "node:assert/strict";
import test from "node:test";
import { readSkillEffects } from "../scripts/kibo-skill-effects.ts";
import { skillValues } from "../src/lib/kibo-skill-values.ts";

function values(description: string) {
  return skillValues({
    description,
    effects: readSkillEffects(description),
  }).map(({ tag, metric, amount, start, end }) => [
    tag,
    metric,
    amount,
    description.slice(start, end),
  ]);
}

test("ダメージは攻撃力と失ったHPの基準を分け、0%も比較する", () => {
  const description =
    "鎌でさらに攻撃し、攻撃力の244.3%分の闇属性ダメージを1回と、エネミーが失ったHPの32%分の闇属性ダメージを1回与える。着地後に爆発し、範囲内のエネミーに攻撃力の0%分の氷属性ダメージを与える。";
  assert.deepEqual(values(description), [
    ["ダメージ", "attack", 244.3, "244.3%"],
    ["ダメージ", "times", 1, "1回"],
    ["ダメージ", "lostHp", 32, "32%"],
    ["ダメージ", "times", 1, "1回"],
    ["ダメージ", "attack", 0, "0%"],
  ]);
});

test("同じ文の複数の変化量を効果ごとに結び付ける", () => {
  assert.deepEqual(
    values(
      "命中したエネミーに攻撃力の296%分の火属性ダメージを与え、火属性被ダメージを1.5%増加させる。自身の攻撃力が10%、会心率が5%上昇し、最大HPが10%低下する。",
    ),
    [
      ["ダメージ", "attack", 296, "296%"],
      ["被ダメージ上昇", "percent", 1.5, "1.5%"],
      ["攻撃力上昇", "percent", 10, "10%"],
      ["会心率上昇", "percent", 5, "5%"],
      ["最大HP低下", "percent", 10, "10%"],
    ],
  );
});

test("回復量・回復間隔・発動条件・効果時間を区別する", () => {
  const description = [
    "2秒ごとに範囲内の味方キボのエネルギーを34回復し、現在のエネルギーが50%未満の味方キボは、2秒ごとに追加でエネルギーを8回復する（8秒間）。",
    "配置待機状態の時、毎秒自身のエネルギーを25回復する。",
    "種は5秒後に成熟し、拾った味方のエネルギーを4%回復し、HPをこのキボのHP上限の1.9%分回復する。",
  ].join("\n");
  assert.deepEqual(values(description), [
    ["エネルギー回復", "interval", 2, "2秒"],
    ["エネルギー回復", "energy", 34, "34"],
    ["エネルギー回復", "interval", 2, "2秒"],
    ["エネルギー回復", "energy", 8, "8"],
    ["エネルギー回復", "duration", 8, "8秒"],
    ["エネルギー回復", "interval", 1, "毎秒"],
    ["エネルギー回復", "energy", 25, "25"],
    ["エネルギー回復", "energyRatio", 4, "4%"],
    ["味方のHP回復", "maxHp", 1.9, "1.9%"],
  ]);
});

test("味方と自身のHP回復を別々の値として検索する", () => {
  const description =
    "波紋を1回発生させ、フィールド上の味方キボのHPをこのキボの攻撃力の36%分回復し、さらに2秒ごとに自身の最大HPの1%相当のHPを回復する（10秒間）。さらに味方全員のHPを自身のHP上限の7%分回復する。敵にダメージを与えた後、与えたダメージの3%分のHPを自身に回復する。";
  assert.deepEqual(values(description), [
    ["味方のHP回復", "attack", 36, "36%"],
    ["自身のHP回復", "interval", 2, "2秒"],
    ["自身のHP回復", "maxHp", 1, "1%"],
    ["自身のHP回復", "duration", 10, "10秒"],
    ["味方のHP回復", "maxHp", 7, "7%"],
    ["自身のHP回復", "dealtDamage", 3, "3%"],
  ]);
});

test("刻印の明示された付与数を検索し、特殊スタックの個数を取り込まない", () => {
  const description = [
    "さらに味方全員に光の刻印を2つ付与する。",
    "味方全員に火の刻印を1つと「縁」を3スタック付与する。",
    "さらに対象に「アーマーブレイク」を2スタック付与する。",
    "味方全員に地の刻印を付与する。",
    "風の刻印を1つ消費する。",
  ].join("\n");
  assert.deepEqual(values(description), [
    ["光の刻印付与", "count", 2, "2つ"],
    ["火の刻印付与", "count", 1, "1つ"],
  ]);
});

test("条件で変わる値は上限として検索し、凍結の時間をつららの時間と混同しない", () => {
  const description = [
    "自身と最も近い敵との距離に応じて自身の攻撃力が上昇する。距離が遠いほど攻撃力の上昇量が増加し、最大30%まで上昇する。",
    "つららは1本につき地面に5秒間残り、敵に命中すると攻撃力の130%の氷属性ダメージを与え、敵に「凍結」効果を付与する。",
    "エネミーを凍結させる（効果時間：5秒）。",
  ].join("\n");
  assert.deepEqual(values(description), [
    ["攻撃力上昇", "percentLimit", 30, "30%"],
    ["ダメージ", "attack", 130, "130%"],
    ["凍結", "duration", 5, "5秒"],
  ]);
});

test("同じ文の別の効果に上限を割り当てない", () => {
  const description =
    "味方の会心率を5%上昇させ、防御力を3.6%上昇させ、基礎HP上限が1000あるごとに上昇量が0.9%上乗せされ、最大36%まで上昇する。";
  assert.deepEqual(values(description), [
    ["会心率上昇", "percent", 5, "5%"],
    ["防御力上昇", "percent", 3.6, "3.6%"],
    ["防御力上昇", "percentLimit", 36, "36%"],
  ]);
});

test("直後の文の上昇量の上限と効果時間を会心率の条件に使える", () => {
  const description =
    "さらに味方全員の会心率を0.9%上昇させる。このキボの基礎会心率が10%あるごとに上昇量が1.2%上乗せされ、最大9%まで上昇する（効果時間：16秒）。";
  assert.deepEqual(values(description), [
    ["会心率上昇", "percent", 0.9, "0.9%"],
    ["会心率上昇", "percentLimit", 9, "9%"],
    ["会心率上昇", "duration", 16, "16秒"],
  ]);
});

test("相手の被ブレイク効率と自身のブレイク効率を別々に比較できる", () => {
  const received =
    "地属性の被ブレイク効率を12.5%上昇させる（効果時間：16秒）。";
  const own = "自身のブレイク効率を25%上昇させる。";
  const description = received + own;
  const effects = [received, own].map((text) => ({
    tag: "ブレイク効率上昇",
    text,
  }));
  assert.deepEqual(
    skillValues({ description, effects }).map(({ metric, amount }) => [
      metric,
      amount,
    ]),
    [
      ["receivedBreakEfficiency", 12.5],
      ["percent", 25],
    ],
  );
});

test("追加ダメージの基準とその上限を別々に扱う", () => {
  const description =
    "回転しながらエネミーへ連続で突進し、最大で攻撃力の1027.5%分の闇属性ダメージを与える。最後の一撃には、エネミーが失ったHPの32%分の闇属性ダメージを追加する。この追加ダメージは攻撃力の488.6%を超えない。";
  assert.deepEqual(values(description), [
    ["ダメージ", "attack", 1027.5, "1027.5%"],
    ["ダメージ", "lostHp", 32, "32%"],
    ["ダメージ", "attackLimit", 488.6, "488.6%"],
  ]);
});
