import assert from "node:assert/strict";
import test from "node:test";
import { readSkillEffects } from "../scripts/kibo-skill-effects.ts";
import {
  parseJapaneseNames,
  parseZhCnCatalog,
  parseZhCnDetail,
} from "../scripts/scrape-kibo-zh-cn.ts";

function catalog(
  numbers: string[],
  count = numbers.length,
  version = "国服公测（3217420）",
) {
  const initialItems = numbers.map((number, i) => ({
    id: String(i + 1),
    title: "苗鸡",
    iconographyNumber: number,
    href: `/pet/${i + 1}`,
    detailUrl: `/content/v2/details/pet/${i + 1}.json.gz`,
    facets: { 元素: ["木"] },
  }));
  return `<script>self.__next_f.push(${JSON.stringify([1, `6:${JSON.stringify(["$", "list", null, { dataVersion: version, count, children: [["$", "table", null, { initialItems }]] }])}`])})</script>`;
}

test("星原档案室の通常個体と同名の特殊個体を番号で区別する", () => {
  const { entries, build } = parseZhCnCatalog(catalog(["12", "12A"]));
  assert.equal(build, "3217420");
  assert.deepEqual(
    entries.map((e) => [e.number, e.name]),
    [
      ["012", "苗鸡"],
      ["012A", "苗鸡"],
    ],
  );
});

test("日本語版の個体名をゲームIDで読み、図鑑説明と他言語を区別する", () => {
  const table = [
    { id: "pet:2150696283537664", locale: "jp", text: "糖啾" },
    { id: "pet:2150696283541504", locale: "jp", text: "図鑑説明" },
    { id: "pet:2150696283537664", locale: "cn", text: "糖啾啾" },
  ]
    .map((entry) => JSON.stringify(entry))
    .join("\n");
  assert.deepEqual(
    parseJapaneseNames(table, "pet"),
    new Map([["500748", "糖啾"]]),
  );
});

test("テスト版と件数の欠損と番号の重複を拒む", () => {
  assert.throws(() => parseZhCnCatalog(catalog(["12"], 1, "三测（2302423）")));
  assert.throws(() => parseZhCnCatalog(catalog(["12"], 2)));
  assert.throws(() => parseZhCnCatalog(catalog(["12", "12"])));
});

test("戦闘・進化・育成の事実と版つき給餌情報を取り込み説明と画像を除く", () => {
  const { entries, build } = parseZhCnCatalog(catalog(["12"]));
  const skill = {
    id: "70",
    title: "扑通变菜",
    category: "特技",
    cooldownSeconds: 18,
    image: { url: "画像" },
    variants: [
      {
        levels: [
          {
            level: 1,
            power: 100,
            description:
              "造成16.2%攻击力的木属性伤害。使友方全体获得1枚木印记。",
          },
          {
            level: 2,
            power: 100,
            description:
              "造成19.5%攻击力的木属性伤害。使友方全体获得1枚木印记。",
          },
        ],
      },
    ],
  };
  const source = {
    schemaVersion: "azpr-content/2",
    module: "pet",
    id: "1",
    title: "苗鸡",
    iconographyNumber: "12",
    petAcquisition: {
      sourcePackageVersion: build,
      locations: [],
      eggs: [],
      sources: [{ kind: "野外捕捉", status: "configured" }],
      evolution: {
        nodes: [],
        steps: [
          {
            from: "1",
            to: "2",
            requiredLevel: 40,
            materials: [
              {
                id: "499002",
                name: "蝶变映镜",
                quantity: 1,
                image: { url: "画像" },
              },
            ],
          },
        ],
      },
    },
    petSkills: {
      battle: [skill],
      duel: [
        {
          ...skill,
          id: "71",
          variants: [
            {
              levels: [
                {
                  level: 1,
                  power: 225,
                  description: "为自身恢复本次伤害量3%的生命值。",
                },
              ],
            },
          ],
        },
      ],
      tags: [],
    },
    petEcology: {
      killDrops: [],
      labor: [],
      ranch: [],
      talentPools: [],
      mount: {},
    },
    numeric: { attributes: [], levels: [{ level: 1, exp: 10 }] },
    attributes: [{ label: "身高", value: "55cm" }],
    petTraining: {
      heading: "潜能训练",
      unlockHint: "星识等级达到20级时开启",
      material: {
        title: "潜能训练补给",
        href: "/items/1760000",
        recommended: 400,
        other: 200,
      },
    },
    petProgress: {
      pulse: {
        templateId: "1000",
        echo: { name: "苗鸡的回响", quantity: 1, href: "/items/2200004" },
        stages: [
          {
            group: 1,
            nodes: [
              {
                id: "100101",
                node: 1,
                breakthrough: false,
                requiredPlayerLevel: 20,
                skillLevels: 0,
                bonuses: [
                  { id: "2001", name: "攻击", value: 25, isRatio: false },
                ],
                costs: [{ name: "尤尼", quantity: 5000 }],
                refunds: [],
              },
            ],
          },
        ],
      },
      manual: {
        taskGroups: [
          {
            root: "181",
            category: "技能释放",
            tasks: [{ id: "181", target: 3, surveyPoints: 10 }],
          },
        ],
        variants: [
          {
            label: "图志等级",
            levels: [
              {
                id: "1902",
                level: 2,
                title: "新星Ⅱ",
                requiredPoints: 10,
                surveyFactor: 1,
                bonuses: [],
                rewards: [
                  { name: "青涩的源脉果", quantity: 2, href: "/items/1720001" },
                ],
              },
            ],
          },
        ],
      },
    },
    relations: [
      {
        relation: "饲喂物品",
        target: "波力果 / 奇波喂养",
        sourcePackageVersion: "2302423",
      },
      { relation: "饲喂物品", target: "未確認" },
    ],
    petFactors: { innate: [], recommended: [] },
    petTraits: [],
  };
  const row = parseZhCnDetail(source, entries[0], build);
  const content = JSON.stringify(row.facts);
  const [battle] = JSON.parse(JSON.stringify(row.facts.battle));
  const [duel] = JSON.parse(JSON.stringify(row.facts.duel));
  assert.equal(battle.title, duel.title);
  assert.notEqual(battle.id, duel.id);
  assert.match(battle.variants[0].levels[0].effects[0].detail, /16.2%/);
  assert.match(battle.variants[0].levels[1].effects[0].detail, /19.5%/);
  assert.deepEqual(
    duel.variants[0].levels[0].effects.map(
      (effect: { tag: string }) => effect.tag,
    ),
    ["自身のHP回復"],
  );
  assert.doesNotMatch(content, /使友方全体获得/);
  assert.deepEqual(row.facts.evolutionSteps, [
    {
      from: "1",
      to: "2",
      requiredLevel: 40,
      materials: [{ id: "499002", name: "蝶变映镜", quantity: 1 }],
    },
  ]);
  assert.deepEqual(row.facts.training, {
    name: "潜能训练",
    unlock: "星识等级达到20级时开启",
    material: {
      title: "潜能训练补给",
      recommended: 400,
      other: 200,
      itemId: "1760000",
    },
  });
  const progress = JSON.parse(JSON.stringify(row.facts.progress));
  assert.equal(progress.stages[0].nodes[0].costs[0].quantity, 5000);
  assert.equal(progress.manual[0].levels[0].rewards[0].itemId, "1720001");
  assert.equal(progress.taskGroups[0].tasks[0].target, 3);
  assert.deepEqual(row.facts.feedingReferences, [
    { target: "波力果 / 奇波喂养", sourcePackageVersion: "2302423" },
  ]);
  assert.match(content, /扑通变菜/);
  assert.match(content, /"power":100/);
  assert.doesNotMatch(content, /画像|説明/);
  assert.throws(() =>
    parseZhCnDetail({ ...source, id: "99" }, entries[0], build),
  );
  assert.throws(() => parseZhCnDetail(source, entries[0], "0000"));
  assert.throws(() =>
    parseZhCnDetail({ ...source, petSkills: {} }, entries[0], build),
  );
});

test("回復の対象と倍率の参照先を区別し、刻印の条件を付与として扱わない", () => {
  assert.deepEqual(
    readSkillEffects("使友方全体恢复本奇波生命值上限3.4%的生命值。"),
    [
      {
        tag: "味方のHP回復",
        category: "回復",
        detail: "味方全体のHPを回復（このキボの最大HPの3.4%）",
      },
    ],
  );
  assert.deepEqual(readSkillEffects("使友方全体获得1枚木印记。"), [
    {
      tag: "木の刻印付与",
      category: "刻印",
      detail: "味方全体に木の刻印を1枚付与",
    },
  ]);
  assert.deepEqual(
    readSkillEffects("可消耗1枚木印记。").map((e) => e.tag),
    ["木の刻印消費"],
  );
  assert.deepEqual(
    readSkillEffects("获得1枚木印记时，使自身攻击力提高5%。").map((e) => e.tag),
    ["攻撃力上昇"],
  );
  assert.deepEqual(
    readSkillEffects("处于待部署状态时，每秒为自身恢复25点能量。"),
    [
      {
        tag: "エネルギー回復",
        category: "回復",
        detail: "待機中・自身のエネルギーを毎秒25回復",
      },
    ],
  );
  assert.deepEqual(
    readSkillEffects(
      "自身对被赋予「冰冻」效果的敌方造成伤害时，使自身攻击力提高5%。",
    ).map((e) => e.tag),
    ["攻撃力上昇"],
  );
});

test("キボファイトの待機中と戦闘開始時のエネルギー回復を区別する", () => {
  const effects = readSkillEffects(
    "处于待部署状态时，每秒为自身恢复25点能量，进入战斗时，每秒额外为自身恢复20点能量，持续10秒。",
  );
  assert.deepEqual(
    effects.map(({ detail }) => detail),
    [
      "待機中・自身のエネルギーを毎秒25回復",
      "戦闘開始時・自身のエネルギーを毎秒20回復・10秒間",
    ],
  );
});

test("氷属性ダメージの倍率と回数を保持し、体勢ゲージへのダメージと区別する", () => {
  const effects = readSkillEffects(
    "对范围内敌方造成3次13.1%攻击力的冰属性伤害。造成至多85.3%冰属性伤害。对敌方架势槽造成大量伤害。",
  );
  assert.deepEqual(
    effects.map(({ tag, detail }) => [tag, detail]),
    [
      ["ダメージ", "氷属性・攻撃力の13.1%分 × 3回"],
      ["ダメージ", "氷属性・最大85.3%"],
      ["体勢ゲージダメージ", "敵の体勢ゲージに大きなダメージ"],
    ],
  );
});
