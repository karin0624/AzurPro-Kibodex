import assert from "node:assert/strict";
import { test } from "node:test";
import { matchesKiboName } from "../src/lib/kibo.ts";
import {
  emptyKiboFilters,
  type KiboSearchEntry,
  matchesKibo,
  matchingKiboSkills,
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
  names: ["キャベッコ", "苗鸡"],
  elements: ["木"],
  jobs: ["畑仕事", "世話"],
  growthStage: "幼体期",
  rideable: true,
  starColor: null,
  type: "攻撃",
  battleSkills: [],
  fightSkills: [],
};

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

test("成長段階・騎乗・星彩・タイプを併用し、未確認の星彩をなしと区別する", () => {
  const filters = {
    ...emptyKiboFilters(),
    growthStage: "幼体期",
    rideable: "yes",
    starColor: "unknown",
    type: "攻撃",
  };
  assert.equal(matchesKibo(kibo, "苗鸡", filters), true);
  assert.equal(
    matchesKibo(kibo, "苗鸡", { ...filters, starColor: "no" }),
    false,
  );
  assert.equal(matchesKibo(kibo, "苗鸡", { ...filters, type: "回復" }), false);
});

test("複数の戦闘スキルでANDを満たし、ファイトの効果は別に照合する", () => {
  const damage = {
    id: "1",
    title: "浮遊連弾",
    variants: [
      {
        levels: [
          {
            effects: [
              { tag: "ダメージ", category: "攻撃" as const, detail: "木属性" },
            ],
          },
        ],
      },
    ],
  };
  const mark = {
    id: "2",
    title: "マッシュ",
    variants: [
      {
        levels: [
          {
            effects: [
              {
                tag: "木の刻印付与",
                category: "刻印" as const,
                detail: "味方全体に木の刻印を1枚付与",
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
  assert.deepEqual(
    matchingKiboSkills(sameKibo.battleSkills, filters.battleEffects),
    [damage, mark],
  );
  filters.fightEffects.values = ["木の刻印付与"];
  assert.equal(matchesKibo(sameKibo, "", filters), false);
});
