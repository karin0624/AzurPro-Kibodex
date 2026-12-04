import assert from "node:assert/strict";
import { DatabaseSync } from "node:sqlite";
import test from "node:test";
import { fileURLToPath } from "node:url";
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
  sources.descriptions.set("skill_level:222", "詳細説明");
  assert.equal(read().factors[0].name, "公式名");
  assert.equal(
    read().factors[0].description,
    "味方全員の被回復効果が2.5%上昇する。",
  );

  sources.descriptions.set("skill_level:333", "公式説明");
  assert.equal(read().factors[0].description, "公式説明");

  sources.levels.rows[0].skillId = 532092;
  assert.throws(read, /532093.*スキル/u);
  sources.levels.rows[0].skillId = 532093;

  sources.descriptions.delete("skill_level:333");
  sources.levels.texts["ja-JP"]["333"] = " ";
  sources.levels.texts["ja-JP"]["222"] = "設定の詳細説明";
  assert.equal(read().factors[0].description, "詳細説明");

  sources.descriptions.clear();
  assert.equal(read().factors[0].description, "設定の詳細説明");

  sources.levels.texts["ja-JP"]["222"] = " ";
  assert.throws(read, /532093.*日本語/u);
});

test("公開用の輝く因子に確認済みの効果を収録する", () => {
  const db = new DatabaseSync(
    fileURLToPath(new URL("../public/kibo.sqlite", import.meta.url)),
    { readOnly: true },
  );
  try {
    const effect = db.prepare(
      "SELECT description_ja FROM kibo_factor WHERE name_ja = ?",
    );
    const descriptions = [
      [
        "幸運",
        "自身がキボ特殊スキルまたはキボスキルを発動した時、30%の確率で自身のEX強度が30%上昇し、会心ダメージが30%増加する（効果時間：10秒）。",
      ],
      [
        "頭脳明晰",
        "自身が敵にダメージを与えた時、敵が受ける全属性ダメージが15%増加する（10秒間）。",
      ],
      [
        "元気いっぱい",
        "8秒ごとに、自身とパートナーのHPをそれぞれのHP上限の4%回復する。",
      ],
    ];
    for (const [name, description] of descriptions) {
      assert.equal(effect.get(name)?.description_ja, description, name);
    }
  } finally {
    db.close();
  }
});
