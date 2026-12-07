import assert from "node:assert/strict";
import test from "node:test";
import {
  parseJapaneseNames,
  parseJapaneseSkillDescriptions,
  parseJapaneseTexts,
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

test("中国正式版の図鑑は確認済み資源番号と区別して基線の資源番号を使う", () => {
  const { build } = parseZhCnCatalog(
    catalog(
      ["12"],
      1,
      "国服 PC 公测（基线客户端 1.0.0.30，资源 3217420） · 已核资源号 3325092",
    ),
  );
  assert.equal(build, "3217420");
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

test("戦闘・進化・育成の事実を取り込み、スキルには日本語原文と照合済みの数値を使う", () => {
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
  const ranchDrop = {
    dropId: "10001",
    itemId: "308009",
    href: "/items/308009",
    image: {
      url: "/media/item/308009.png",
      contentType: "image/png",
      source: `CN_PC_${build}`,
    },
    min: 3,
    max: 3,
    intervalSeconds: 1800,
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
      ranch: [ranchDrop],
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
  const descriptions = parseJapaneseSkillDescriptions(
    parseJapaneseTexts(
      [
        {
          id: "skill_level:10",
          locale: "jp",
          text: "攻撃力の{0}分の<color=#22aa44>木属性ダメージ</color>を与える。",
        },
        { id: "skill_level:10", locale: "cn", text: "中国語のテスト文" },
        { id: "skill_level:11", locale: "jp", text: "自身のHPを回復する。" },
      ]
        .map((text) => JSON.stringify(text))
        .join("\n"),
    ),
    {
      rows: [
        {
          id: "70_1",
          skillId: 70,
          level: 1,
          skillDescribeDetail: "10",
          value: "30%",
        },
        {
          id: "70_2",
          skillId: 70,
          level: 2,
          skillDescribeDetail: "10",
          value: "35%",
        },
        { id: "71_1", skillId: 71, level: 1, skillDescribeDetail: "11" },
      ],
    },
    {
      rows: [
        {
          id: "70_1",
          skillId: 70,
          level: 1,
          skillDescribeDetail: "10",
          value: "16.2%",
        },
        {
          id: "70_2",
          skillId: 70,
          level: 2,
          skillDescribeDetail: "10",
          value: "19.5%",
        },
      ],
    },
  );
  const japanese = {
    names: new Map([
      ["70", "木の一撃"],
      ["71", "回復"],
    ]),
    descriptions,
  };
  const row = parseZhCnDetail(source, entries[0], build, japanese);
  const content = JSON.stringify(row.facts);
  const [battle] = JSON.parse(JSON.stringify(row.facts.battle));
  const [duel] = JSON.parse(JSON.stringify(row.facts.duel));
  assert.equal(battle.title, duel.title);
  assert.notEqual(battle.id, duel.id);
  assert.equal(battle.titleJa, "木の一撃");
  assert.equal(
    battle.variants[0].levels[0].description,
    "攻撃力の16.2%分の木属性ダメージを与える。",
  );
  assert.equal(
    battle.variants[0].levels[1].description,
    "攻撃力の19.5%分の木属性ダメージを与える。",
  );
  assert.equal(duel.variants[0].levels[0].description, "自身のHPを回復する。");
  assert.doesNotMatch(content, /使友方全体获得|中国語のテスト文|为自身恢复/);
  assert.deepEqual(row.facts.evolutionSteps, [
    {
      from: "1",
      to: "2",
      requiredLevel: 40,
      materials: [{ id: "499002", name: "蝶变映镜", quantity: 1 }],
    },
  ]);
  assert.deepEqual(row.facts.ranch, [
    {
      dropId: "10001",
      itemId: "308009",
      min: 3,
      max: 3,
      intervalSeconds: 1800,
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
    parseZhCnDetail({ ...source, id: "99" }, entries[0], build, japanese),
  );
  assert.throws(() => parseZhCnDetail(source, entries[0], "0000", japanese));
  assert.throws(
    () =>
      parseZhCnDetail(
        {
          ...source,
          petEcology: {
            ...source.petEcology,
            ranch: [{ ...ranchDrop, intervalSeconds: undefined }],
          },
        },
        entries[0],
        build,
        japanese,
      ),
    /牧場アイテム 308009 の個数・間隔を確認できません/,
  );
  assert.throws(() =>
    parseZhCnDetail({ ...source, petSkills: {} }, entries[0], build, japanese),
  );
  assert.throws(
    () =>
      parseZhCnDetail(source, entries[0], build, {
        ...japanese,
        descriptions: new Map(),
      }),
    /70_1 の日本語説明を確認できません/,
  );
  assert.throws(
    () =>
      parseZhCnDetail(source, entries[0], build, {
        ...japanese,
        descriptions: new Map([
          ["70_1", { text: "攻撃力の{0}分", values: ["2026/10/27"] }],
        ]),
      }),
    /70_1 の数値 \{0\} を確認できません/,
  );
});
