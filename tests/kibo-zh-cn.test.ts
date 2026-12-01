import assert from "node:assert/strict";
import { DatabaseSync } from "node:sqlite";
import test from "node:test";
import {
  parseZhCnCatalog,
  parseZhCnDetail,
  writeKiboZhCn,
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

test("中国正式版の通常個体と同名の特殊個体を番号で区別する", () => {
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
    variants: [{ levels: [{ level: 1, power: 100, description: "説明" }] }],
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
    petSkills: { battle: [skill], duel: [skill], tags: [] },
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

test("書き込みの途中で失敗しても前回の中国語図鑑を保持する", () => {
  const db = new DatabaseSync(":memory:");
  try {
    const row = {
      number: "012",
      name: "苗鸡",
      sourceUrl: "https://promilia.wiki/pet/500023",
      build: "3217420",
      facts: {},
    };
    writeKiboZhCn(db, [row]);
    assert.throws(() =>
      writeKiboZhCn(db, [
        { ...row, number: "012A" },
        { ...row, number: "012A" },
      ]),
    );
    assert.throws(() => writeKiboZhCn(db, []));
    assert.equal(
      db.prepare("SELECT number FROM kibo_zh_cn").get()?.number,
      "012",
    );
  } finally {
    db.close();
  }
});
