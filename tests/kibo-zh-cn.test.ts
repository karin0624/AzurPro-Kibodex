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

test("原語のスキル名称と数値を取り込み説明と画像は取り込まない", () => {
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
      evolution: { nodes: [] },
    },
    petSkills: { battle: [skill], duel: [skill], tags: [] },
    petEcology: {
      killDrops: [],
      labor: [],
      ranch: [],
      talentPools: [],
      mount: {},
    },
    numeric: { attributes: [] },
    petFactors: { innate: [], recommended: [] },
    petTraits: [],
  };
  const row = parseZhCnDetail(source, entries[0], build);
  const content = JSON.stringify(row.facts);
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
