import assert from "node:assert/strict";
import test from "node:test";
import { localizeKiboEggs } from "../scripts/kibo-eggs.ts";
import { parseJapaneseTexts } from "../scripts/scrape-kibo-zh-cn.ts";

function japaneseTexts(
  eggs: [id: string, name: string, description?: string][],
) {
  const lines = eggs.flatMap(([id, name, description]) => {
    const textId = BigInt(id) << 32n;
    return [
      { id: `pet_egg:${textId | 0x100n}`, locale: "jp", text: name },
      ...(description === undefined
        ? []
        : [
            {
              id: `pet_egg:${textId | 0xa00n}`,
              locale: "jp",
              text: description,
            },
          ]),
    ];
  });
  return parseJapaneseTexts(lines.map((row) => JSON.stringify(row)).join("\n"));
}

function egg(id: string, basePercent: number | null, ...mapIds: string[]) {
  return { id, basePercent, mapIds };
}

test("同名のタマゴは日本語の特徴、図鑑全体の候補数、配置の順に区別する", () => {
  const rare = "希少な恩恵のキボのタマゴ";
  const colored = "星彩の恩恵のキボのタマゴ";
  const ordinary = "普通のキボのタマゴ・闇";
  const shining = "輝くキボのタマゴ・火";
  const texts = japaneseTexts([
    ["30101001", rare, "未知のキボが孵化するタマゴ。"],
    ["30101002", rare, "リリカが見つけたタマゴ。未知のキボが孵化する。"],
    ["20101002", colored, "リリカが見つけたタマゴ。星彩のキボが孵化する。"],
    ["30101004", colored, "リリカが見つけたタマゴ。星彩のキボが孵化する。"],
    ["30102009", ordinary, "闇属性のキボが孵化するタマゴ。"],
    ["30202009", ordinary, "闇属性のキボが孵化するタマゴ。"],
    [
      "40003001",
      shining,
      "火属性のキボが孵化するタマゴ。青華の幼狐の気配を帯びているようだ。",
    ],
    [
      "40003007",
      shining,
      "火属性のキボが孵化するタマゴ。6回の孵化以内に、必ず青華の幼狐を獲得できる。",
    ],
  ]);
  const [first, second] = localizeKiboEggs(
    [
      [
        egg("30101001", 3),
        egg("30101002", null),
        egg("20101002", 0),
        egg("30101004", 18, "tc-100000"),
        egg("30102009", 13, "tc-100000"),
        egg("30202009", 15, "tc-101000"),
        egg("40003001", 23, "tc-100000"),
        egg("40003007", 60, "tc-101000"),
      ],
      [
        egg("30101002", 7),
        egg("30101004", 60, "tc-101000"),
        egg("40003007", 11, "tc-101000"),
      ],
    ],
    texts,
  );
  assert.deepEqual(
    first.map(({ nameJa, description, basePercent }) => [
      nameJa,
      description,
      basePercent,
    ]),
    [
      [rare, null, 3],
      [rare, "リリカが見つけたタマゴ", null],
      [colored, "候補1種", 0],
      [colored, "候補2種", 18],
      [ordinary, "芽吹の谷の配置", 13],
      [ordinary, "フリスの配置", 15],
      [shining, "青華の幼狐の気配を帯びているようだ", 23],
      [shining, "6回の孵化以内に、必ず青華の幼狐を獲得できる", 60],
    ],
  );
  assert.deepEqual(second[1], { ...first[3], basePercent: 60 });
});

test("図鑑全体で区別できない新しい同名タマゴの日本語名とIDを報告する", () => {
  const name = "普通のキボのタマゴ・闇";
  const texts = japaneseTexts([
    ["30102009", name, "闇属性のキボが孵化するタマゴ。"],
    ["30202009", name, "未知のキボが孵化するタマゴ。"],
  ]);
  assert.throws(
    () =>
      localizeKiboEggs(
        [[egg("30102009", 12, "tc-100000")], [egg("30202009", 5, "tc-100000")]],
        texts,
      ),
    /普通のキボのタマゴ・闇.*30102009.*30202009/u,
  );
});

test("日本語の説明が欠けたタマゴは特殊テキストだけで区別しない", () => {
  const name = "希少な恩恵のキボのタマゴ";
  const texts = japaneseTexts([
    ["30101001", name],
    ["30101002", name, "リリカが見つけたタマゴ。未知のキボが孵化する。"],
  ]);
  assert.throws(
    () =>
      localizeKiboEggs(
        [[egg("30101001", 12, "tc-100000"), egg("30101002", 5, "tc-100000")]],
        texts,
      ),
    /希少な恩恵のキボのタマゴ.*30101001.*30101002/u,
  );
});

test("候補数で分けた後に残る同名タマゴを日本語の説明で区別する", () => {
  const name = "希少な恩恵のキボのタマゴ";
  const texts = japaneseTexts([
    ["30101001", name, "未知のキボが孵化するタマゴ。"],
    ["30101002", name, "リリカが見つけたタマゴ。未知のキボが孵化する。"],
    ["30101003", name],
  ]);
  const [kibo] = localizeKiboEggs(
    [
      [egg("30101001", 12), egg("30101002", 8), egg("30101003", 5)],
      [egg("30101003", 9)],
    ],
    texts,
  );
  assert.deepEqual(
    kibo.map((entry) => entry.description),
    ["候補1種", "候補1種、リリカが見つけたタマゴ", "候補2種"],
  );
});

test("図鑑で扱う地域の配置で新しい同名タマゴを区別する", () => {
  const name = "普通のキボのタマゴ・闇";
  const texts = japaneseTexts([
    ["30102009", name],
    ["30202009", name],
    ["30302009", name],
  ]);
  const [kibo] = localizeKiboEggs(
    [
      [
        egg("30102009", 12, "tc-100000"),
        egg("30202009", 5, "tc-101000"),
        egg("30302009", 7, "tc-200000"),
      ],
    ],
    texts,
  );
  assert.deepEqual(
    kibo.map((entry) => entry.description),
    ["芽吹の谷の配置", "フリスの配置", "シャルル村の配置"],
  );
});
