import assert from "node:assert/strict";
import test from "node:test";
import { parseKiboFactors } from "../scripts/kibo-factors.ts";

test("指定された因子IDとスキルレベルに対応する日本語原文だけを使う", () => {
  const sources = {
    pets: { rows: [{ id: 500754, petTalentDna: "532093", specialDna: "" }] },
    dna: {
      rows: [{ id: 532093, name: "111", rarity: 4 }],
      texts: { "ja-JP": { "111": "粘り強い・優良" } },
    },
    names: new Map<string, string>(),
    levels: {
      rows: [
        {
          id: "532093_1",
          skillId: 532093,
          level: 1,
          skillDescribeDetail: "222",
          skillDescribe: "333",
        },
      ],
      texts: {
        "ja-JP": { "222": "", "333": "味方全員の被回復効果が2.5%上昇する。" },
      },
    },
    descriptions: new Map<string, string>(),
  };
  const read = () => parseKiboFactors(["500754"], sources);
  assert.deepEqual(read(), {
    candidates: [{ gameId: "500754", factorId: "532093", kind: "innate" }],
    factors: [
      {
        id: "532093",
        rarity: 4,
        name: "粘り強い・優良",
        description: "味方全員の被回復効果が2.5%上昇する。",
      },
    ],
  });

  sources.names.set("pet_dna:111", "公式名");
  sources.descriptions.set("skill_level:222", "公式説明");
  assert.equal(read().factors[0].name, "公式名");
  assert.equal(read().factors[0].description, "公式説明");

  sources.levels.rows[0].skillId = 532092;
  assert.throws(read, /532093.*スキル/u);
  sources.levels.rows[0].skillId = 532093;
  sources.descriptions.clear();
  sources.levels.texts["ja-JP"]["333"] = " ";
  assert.throws(read, /532093.*日本語/u);
});
