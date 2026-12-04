import assert from "node:assert/strict";
import { test } from "node:test";
import { matchesKiboName } from "../src/lib/kibo.ts";
import {
  emptyKiboFilters,
  type KiboSearchEntry,
  type KiboSkillEffect,
  kiboFilterOptions,
  matchesKibo,
  matchesSkillEffectTag,
} from "../src/lib/kibo-search.ts";

test("名前の一部と一致するキボを検索できる", () => {
  assert.equal(matchesKiboName("シュネルフ", "ネル"), true);
  assert.equal(matchesKiboName("モーモ", "ネル"), false);
});

test("ひらがな・半角カタカナ・入力前後の空白を含めて検索できる", () => {
  assert.equal(matchesKiboName("シュネルフ", " しゅね "), true);
  assert.equal(matchesKiboName("シュネルフ", "ｼｭﾈ"), true);
});

test("検索欄が空なら名前で絞り込まない", () => {
  assert.equal(matchesKiboName("モーモ", ""), true);
  assert.equal(matchesKiboName("シュネルフ", "　"), true);
});

const kibo: KiboSearchEntry = {
  number: "012A",
  name: "キャベッコ",
  elements: ["木"],
  jobs: ["畑仕事", "世話"],
  growthStage: "幼体期",
  rideable: true,
  starColor: true,
  type: "攻撃",
  battleSkills: [],
  fightSkills: [],
};

test("表示される図鑑Noの一部で全角・半角を問わず検索できる", () => {
  const filters = emptyKiboFilters();
  for (const query of ["2", "２", "A", "ａ", "２Ａ"]) {
    assert.equal(matchesKibo(kibo, query, filters), true, query);
  }
  assert.equal(matchesKibo(kibo, "0", filters), false);
});

test("属性と職種それぞれのAND・ORを切り替えられる", () => {
  const filters = emptyKiboFilters();
  filters.elements = { values: ["木", "水"], mode: "or" };
  filters.jobs = { values: ["畑仕事", "伐採"], mode: "and" };
  assert.equal(matchesKibo(kibo, "キャベ", filters), false);
  filters.jobs.mode = "or";
  assert.equal(matchesKibo(kibo, "キャベ", filters), true);
  filters.elements.mode = "and";
  assert.equal(matchesKibo(kibo, "キャベ", filters), false);
});

test("成長段階・騎乗・星彩・タイプを併用し、星彩の有無で絞り込む", () => {
  const filters = {
    ...emptyKiboFilters(),
    growthStage: "幼体期",
    rideable: "yes",
    type: "攻撃",
  };
  assert.equal(matchesKibo(kibo, "キャベ", filters), true);
  for (const [starColor, available] of [
    ["yes", true],
    ["no", false],
  ] as const) {
    const selected = { ...filters, starColor };
    assert.equal(
      matchesKibo({ ...kibo, starColor: available }, "キャベ", selected),
      true,
    );
    assert.equal(
      matchesKibo({ ...kibo, starColor: !available }, "キャベ", selected),
      false,
    );
  }
  assert.equal(
    matchesKibo(kibo, "キャベ", { ...filters, type: "回復" }),
    false,
  );
});

test("成長段階の以上・以下は境界を含み、段階を指定すると欠損値と未知の値を除く", () => {
  const kibos = [
    "超限体",
    null,
    "成長期",
    "成熟期",
    "未知の段階",
    "幼体期",
  ].map((growthStage) => ({ ...kibo, growthStage }));
  assert.deepEqual(kiboFilterOptions(kibos).growthStages, [
    "幼体期",
    "成長期",
    "成熟期",
    "超限体",
  ]);
  for (const [growthStageComparison, expected] of [
    ["以上", ["超限体", "成熟期"]],
    ["一致", ["成熟期"]],
    ["以下", ["成長期", "成熟期", "幼体期"]],
  ] as const) {
    const filters = {
      ...emptyKiboFilters(),
      growthStage: "成熟期",
      growthStageComparison,
    };
    const stages = kibos
      .filter((entry) => matchesKibo(entry, "", filters))
      .map(({ growthStage }) => growthStage);
    assert.deepEqual(stages, expected);
    assert.ok(
      kibos.every((entry) =>
        matchesKibo(entry, "", { ...filters, growthStage: "" }),
      ),
    );
  }
});

test("複数の戦闘スキルでANDを満たし、ファイトの効果は別に照合する", () => {
  const damage = {
    id: "1",
    titleJa: "浮遊連弾",
    category: "skill" as const,
    variants: [
      {
        levels: [
          {
            description: "エネミーに木属性ダメージを与える。",
            effects: [
              {
                tag: "ダメージ",
                category: "攻撃" as const,
                text: "エネミーに木属性ダメージを与える。",
              },
            ],
          },
        ],
      },
    ],
  };
  const mark = {
    id: "2",
    titleJa: "マッシュ",
    category: "special" as const,
    variants: [
      {
        levels: [
          {
            description: "さらに味方全員に木の刻印を1つ付与する。",
            effects: [
              {
                tag: "木の刻印付与",
                category: "刻印" as const,
                text: "さらに味方全員に木の刻印を1つ付与する。",
              },
            ],
          },
        ],
      },
    ],
  };
  const filters = emptyKiboFilters();
  filters.battleEffects = { values: ["ダメージ", "木の刻印付与"], mode: "and" };
  const differentModes = {
    ...kibo,
    battleSkills: [damage],
    fightSkills: [mark],
  };
  assert.equal(matchesKibo(differentModes, "", filters), false);
  const sameKibo = {
    ...kibo,
    battleSkills: [damage, mark],
    fightSkills: [damage],
  };
  assert.equal(matchesKibo(sameKibo, "", filters), true);
  filters.fightEffects.values = ["木の刻印付与"];
  assert.equal(matchesKibo(sameKibo, "", filters), false);
});

function skillWithEffects(effects: KiboSkillEffect[]) {
  return {
    titleJa: "スキル",
    category: "skill" as const,
    variants: [
      {
        levels: [
          { description: effects.map(({ text }) => text).join(""), effects },
        ],
      },
    ],
  };
}

test("対象別のHP回復は敵味方全員の回復に一致し、別の効果とは区別する", () => {
  for (const target of ["味方のHP回復", "自身のHP回復"]) {
    assert.equal(matchesSkillEffectTag(target, target), true);
    assert.equal(matchesSkillEffectTag("敵味方全員のHP回復", target), true);
    for (const tag of [
      "HP回復",
      "エネルギー回復",
      "配置コスト回復",
      "味方のHP回復効果上昇",
      "敵のHP回復",
    ]) {
      assert.equal(matchesSkillEffectTag(tag, target), false);
    }
  }
  const filters = emptyKiboFilters();
  filters.battleEffects = {
    values: ["味方のHP回復", "自身のHP回復"],
    mode: "and",
  };
  const skill = (tag: string) =>
    skillWithEffects([{ tag, category: "回復", text: tag }]);
  assert.equal(
    matchesKibo(
      { ...kibo, battleSkills: [skill("敵味方全員のHP回復")] },
      "",
      filters,
    ),
    true,
  );
  const self = { ...kibo, battleSkills: [skill("自身のHP回復")] };
  assert.equal(matchesKibo(self, "", filters), false);
  filters.battleEffects.mode = "or";
  assert.equal(matchesKibo(self, "", filters), true);
  filters.fightEffects.values = ["自身のHP回復"];
  assert.equal(matchesKibo(self, "", filters), false);
});

test("属性・職種・効果を元データの登場順にかかわらず一定の順で表示する", () => {
  const effects = skillWithEffects([
    { tag: "天候変化", category: "その他", text: "" },
    { tag: "湿気消費", category: "特殊スタック", text: "" },
    { tag: "縁獲得", category: "特殊スタック", text: "" },
    { tag: "水の刻印消費", category: "刻印", text: "" },
    { tag: "木の刻印付与", category: "刻印", text: "" },
    { tag: "風の刻印消費", category: "刻印", text: "" },
    { tag: "配置コスト回復", category: "回復", text: "" },
    { tag: "敵味方全員のHP回復", category: "回復", text: "" },
    { tag: "火の刻印付与", category: "刻印", text: "" },
    { tag: "ダメージ", category: "攻撃", text: "" },
  ]);
  const options = kiboFilterOptions([
    {
      ...kibo,
      elements: ["水", "木", "火", "風"],
      jobs: ["畑仕事", "伐採", "点火", "世話"],
      battleSkills: [effects],
      fightSkills: [
        skillWithEffects([...effects.variants[0].levels[0].effects].reverse()),
      ],
    },
  ]);
  assert.deepEqual(options.elements, ["火", "風", "木", "水"]);
  assert.deepEqual(options.jobs, ["点火", "伐採", "畑仕事", "世話"]);
  assert.deepEqual(options.battleEffects, options.fightEffects);
  assert.deepEqual(
    options.battleEffects.map(({ title }) => title),
    ["攻撃", "強化", "刻印", "特殊スタック", "その他"],
  );
  const groups = (category: string) =>
    options.battleEffects
      .find(({ title }) => title === category)
      ?.groups.map(
        ({ title, options }) => [title, options.map(({ tag }) => tag)] as const,
      );
  assert.deepEqual(groups("強化"), [
    ["防御", ["自身のHP回復", "味方のHP回復"]],
    ["その他", ["配置コスト回復"]],
  ]);
  assert.deepEqual(
    groups("刻印")?.map(([action, tags]) => [
      action,
      tags.map((tag) => tag.split("の刻印")[0]),
    ]),
    ["付与", "消費"].map((action) => [
      action,
      ["火", "風", "地", "木", "氷", "水", "雷", "光", "闇"],
    ]),
  );
  assert.deepEqual(groups("特殊スタック"), [
    ["湿気", ["湿気消費"]],
    ["縁", ["縁獲得"]],
  ]);
  assert.deepEqual(groups("その他"), [[undefined, ["天候変化"]]]);
});
