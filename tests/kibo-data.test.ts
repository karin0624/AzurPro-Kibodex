import assert from "node:assert/strict";
import { readdirSync } from "node:fs";
import { DatabaseSync } from "node:sqlite";
import test from "node:test";
import { fileURLToPath } from "node:url";
import imageSources from "../data/kibo-image-sources.json" with {
  type: "json",
};
import {
  nonBlankText,
  validateDatabaseText,
} from "../scripts/kibo-database.ts";
import {
  kiboSettingsSource,
  parseKiboSettings,
} from "../scripts/kibo-filters.ts";
import { mergeCatalog } from "../scripts/scrape-kibo.ts";
import {
  japaneseKiboNamesSource,
  japaneseSkillDescriptionsSource,
} from "../scripts/scrape-kibo-zh-cn.ts";
import { kiboElements } from "../src/lib/kibo.ts";
import type { KiboSkill } from "../src/lib/kibo-search.ts";

test("保存したキボ画像に取得元がある", () => {
  const files = readdirSync(new URL("../public/kibo-images/", import.meta.url));
  assert.deepEqual(
    files.filter((file) => file.endsWith(".webp")).sort(),
    Object.keys(imageSources)
      .map((id) => `${id}.webp`)
      .sort(),
  );
});

test("全ての放牧産物に日本語名・説明と画像が揃う", () => {
  const db = new DatabaseSync(
    fileURLToPath(new URL("../public/kibo.sqlite", import.meta.url)),
    { readOnly: true },
  );
  try {
    const itemIds = db
      .prepare(`
        SELECT DISTINCT output.value ->> '$.itemId' AS id
        FROM kibo, json_each(kibo.facts_json, '$.ranch') AS output
        ORDER BY id
      `)
      .all()
      .map(({ id }) => id);
    const items = db
      .prepare(
        "SELECT id, name_ja, description_ja FROM kibo_ranch_item ORDER BY id",
      )
      .all();
    assert.ok(itemIds.length > 0);
    assert.deepEqual(
      items.map(({ id }) => id),
      itemIds,
    );
    for (const { name_ja, description_ja } of items) {
      assert.ok(typeof name_ja === "string" && name_ja.trim());
      assert.ok(typeof description_ja === "string" && description_ja.trim());
    }
    const files = new Set(
      readdirSync(
        new URL("../public/kibo-ranch-item-images/", import.meta.url),
      ),
    );
    for (const id of itemIds) assert.ok(files.has(`${id}.png`), `${id}.png`);
  } finally {
    db.close();
  }
});

test("単一の図鑑に全個体と同名の別形態を収録し、出典も保持する", () => {
  const db = new DatabaseSync(
    fileURLToPath(new URL("../public/kibo.sqlite", import.meta.url)),
    { readOnly: true },
  );
  try {
    assert.equal(
      db.prepare("PRAGMA integrity_check").get()?.integrity_check,
      "ok",
    );
    validateDatabaseText(db);
    const rows = db
      .prepare(
        "SELECT number, name_ja AS name, elements, type FROM kibo ORDER BY number",
      )
      .all();
    assert.ok(rows.length >= 215);
    const elements = new Set<string>(kiboElements);
    const types = new Set(["攻撃", "一撃", "回復", "支援", null]);
    let multiElementCount = 0;

    for (const row of rows) {
      if (row.number !== null)
        assert.match(String(row.number), /^\d{3}[A-Z]?$/u);
      assert.ok(typeof row.name === "string" && row.name.trim());
      assert.ok(types.has(row.type as string | null));
      const values: string[] = JSON.parse(String(row.elements));
      assert.ok(
        Array.isArray(values) && values.length >= 1 && values.length <= 2,
      );
      assert.ok(values.every((element) => elements.has(element)));
      if (values.length > 1) multiElementCount++;
    }

    assert.ok(multiElementCount > 0);
    const records = Object.fromEntries(
      rows.map((row) => [row.number, { ...row }]),
    );
    assert.deepEqual(records["004"], {
      number: "004",
      name: "モーモ",
      elements: '["火"]',
      type: "攻撃",
    });
    assert.deepEqual(records["056"], {
      number: "056",
      name: "シュネルフ",
      elements: '["風"]',
      type: "攻撃",
    });
    assert.equal(records["012"]?.name, "キャベッコ");
    assert.equal(records["012A"]?.name, "キャベッコ");
    assert.deepEqual(records["003"], {
      number: "003",
      name: "クローネック",
      elements: '["木"]',
      type: "支援",
    });
    assert.deepEqual(records["192"], {
      number: "192",
      name: "アズドラーン",
      elements: '["水","木"]',
      type: "一撃",
    });
    assert.deepEqual(records["083B"], {
      number: "083B",
      name: "大狼ウル",
      elements: '["氷"]',
      type: "攻撃",
    });
    assert.equal(rows.filter((row) => row.name === "大狼ウル").length, 1);
    const gururu = db
      .prepare("SELECT jobs FROM kibo WHERE number = '019'")
      .get();
    assert.deepEqual(
      JSON.parse(String(gururu?.jobs)).sort(),
      ["手作業", "鍛造"].sort(),
    );
    const sourceLinks = db
      .prepare("SELECT game_id, name_ja_source_url, source_url FROM kibo")
      .all();
    for (const row of sourceLinks) {
      const gameId = String(row.game_id);
      assert.equal(row.name_ja_source_url, japaneseKiboNamesSource, gameId);
      if (row.source_url !== null || Object.hasOwn(imageSources, gameId))
        assert.equal(row.source_url, `https://promilia.wiki/pet/${gameId}`);
    }
  } finally {
    db.close();
  }
});

test("同じ図鑑に原語の名前・詳細・出典の版を収録する", () => {
  const db = new DatabaseSync(
    fileURLToPath(new URL("../public/kibo.sqlite", import.meta.url)),
    { readOnly: true },
  );
  try {
    const result = db
      .prepare(
        "SELECT count(facts_json) AS total, count(DISTINCT source_build) AS builds FROM kibo",
      )
      .get();
    assert.ok(Number(result?.total) >= 215);
    assert.equal(result?.builds, 1);
    const riding = db
      .prepare(
        "SELECT rideable, json_extract(facts_json, '$.classification.骑乘类型') AS types FROM kibo WHERE game_id IS NOT NULL",
      )
      .all();
    assert.ok(riding.length >= 215);
    for (const row of riding) {
      const types = JSON.parse(String(row.types));
      if (row.rideable === 0) assert.deepEqual(types, ["不可骑乘"]);
      else {
        assert.equal(row.rideable, 1);
        assert.ok(
          types.some((type: string) =>
            ["陆行", "游泳", "飞行", "滑翔伞"].includes(type),
          ),
        );
      }
    }
    const momo = db
      .prepare(
        "SELECT name_ja, name_zh_cn, game_id, details_source_url FROM kibo WHERE number = '004'",
      )
      .get();
    assert.deepEqual(
      { ...momo },
      {
        name_ja: "モーモ",
        name_zh_cn: "焰哞哞",
        game_id: "500244",
        details_source_url: "https://promilia.wiki/pet/500244",
      },
    );
    const original = db
      .prepare("SELECT name_ja, name_zh_cn FROM kibo WHERE number = '011A'")
      .get();
    assert.deepEqual(
      { ...original },
      {
        name_ja: "糖啾",
        name_zh_cn: "糖啾啾",
      },
    );
  } finally {
    db.close();
  }
});

test("ゲームの設定値から属性・タイプ・成長段階・星彩を取得する", () => {
  const flamy = {
    id: 500747,
    iconographyshow: 1,
    iconographyNum: 49,
    iconographyNumSuffix: "A",
    element: "1",
    battleTag: "2003",
    petStage: 1,
  };
  const garlic = {
    id: 500896,
    iconographyshow: 1,
    iconographyNum: 16,
    iconographyNumSuffix: "",
    element: "2|8",
    battleTag: "2002",
    petStage: 4,
    petColorParam: "1001#50",
  };
  const rows = [garlic, { ...flamy, petColorParam: "" }];
  assert.deepEqual(
    parseKiboSettings({ rows }),
    new Map([
      [
        "500896",
        {
          number: "016",
          elements: ["風", "光"],
          type: "一撃",
          growthStage: "超限体",
          starColor: true,
        },
      ],
      [
        "500747",
        {
          number: "049A",
          elements: ["火"],
          type: "支援",
          growthStage: "幼体期",
          starColor: false,
        },
      ],
    ]),
  );
  assert.throws(() => parseKiboSettings({ rows: [garlic, flamy] }), /500747/u);
  assert.throws(
    () => parseKiboSettings({ rows: [{ ...garlic, battleTag: "输出" }] }),
    /500896/u,
  );
});

test("公開図鑑では全個体の星彩に判定と現行版の出典があり、追加した10件も一致する", () => {
  const db = new DatabaseSync(
    fileURLToPath(new URL("../public/kibo.sqlite", import.meta.url)),
    { readOnly: true },
  );
  try {
    const rows = db
      .prepare(
        "SELECT number, star_color, star_color_basis, star_color_source_url FROM kibo",
      )
      .all();
    assert.ok(rows.length >= 215);
    for (const row of rows) {
      assert.ok(
        row.star_color === 0 || row.star_color === 1,
        String(row.number),
      );
      assert.equal(row.star_color_basis, "current");
      assert.equal(row.star_color_source_url, kiboSettingsSource);
    }
    const byNumber = new Map(rows.map((row) => [row.number, row.star_color]));
    for (const number of ["016", "017", "136", "157", "158", "159", "198"]) {
      assert.equal(byNumber.get(number), 1, number);
    }
    for (const number of ["049A", "057A", "083B"]) {
      assert.equal(byNumber.get(number), 0, number);
    }
  } finally {
    db.close();
  }
});

test("ゲームIDに対応する日本語名と図鑑番号が一致する設定を必要とする", () => {
  const details = {
    gameId: "500244",
    number: "004",
    name: "焰哞哞",
    sourceUrl: "https://promilia.wiki/pet/500244",
    hasPortrait: true,
    build: "3217420",
    facts: { classification: { 元素: ["火"], 战斗定位: ["输出"] } },
  };
  const names = new Map([[details.gameId, "モーモ"]]);
  const settings = {
    number: "004",
    elements: ["火"],
    type: "攻撃",
    growthStage: "幼体期",
    starColor: false,
  };
  const settingsById = new Map([[details.gameId, settings]]);
  assert.deepEqual(mergeCatalog([details], names, settingsById), [
    { nameJa: "モーモ", details, settings },
  ]);
  assert.throws(
    () => mergeCatalog([details], new Map(), settingsById),
    /日本語名/u,
  );
  assert.throws(
    () => mergeCatalog([details], names, new Map([["500243", settings]])),
    /キボ設定/u,
  );
  const mismatchedSettings = new Map([
    [details.gameId, { ...settings, number: "005" }],
  ]);
  assert.throws(
    () => mergeCatalog([details], names, mismatchedSettings),
    /キボ設定/u,
  );
});

test("SQLiteの列とJSONで空白だけの文字列を拒む", () => {
  const db = new DatabaseSync(":memory:");
  try {
    db.exec(`
      CREATE TABLE kibo (game_id TEXT, ${nonBlankText("name_ja")}, facts_json TEXT);
      CREATE TABLE kibo_habitat (game_id TEXT, source_url TEXT);
    `);
    const insertKibo = db.prepare("INSERT INTO kibo VALUES (?, ?, ?)");
    for (const blank of ["", " \t\n", "　"]) {
      assert.throws(
        () => insertKibo.run("500244", blank, null),
        /CHECK constraint failed/u,
      );
    }
    insertKibo.run("500244", "モーモ", '{"battle":[{"description":"　"}]}');
    assert.throws(
      () => validateDatabaseText(db),
      /kibo\.facts_json.*description/u,
    );
    db.prepare("UPDATE kibo SET facts_json = ?").run('{"　":"value"}');
    assert.throws(() => validateDatabaseText(db), /kibo\.facts_json/u);
    db.exec("UPDATE kibo SET facts_json = NULL");
    db.prepare("INSERT INTO kibo_habitat VALUES (?, ?)").run("500244", "　");
    assert.throws(() => validateDatabaseText(db), /kibo_habitat\.source_url/u);
    db.exec("UPDATE kibo_habitat SET source_url = 'https://promilia.wiki/map'");
    validateDatabaseText(db);
  } finally {
    db.close();
  }
});

test("検索用に正規化すると英数字を含む日本語のキボ名を報告する", () => {
  const db = new DatabaseSync(":memory:");
  try {
    db.exec(`
      CREATE TABLE kibo (game_id TEXT PRIMARY KEY, number TEXT, name_ja TEXT, name_zh_cn TEXT);
      INSERT INTO kibo VALUES ('500244', '004A', 'モーモ', '焰哞哞９');
    `);
    validateDatabaseText(db);

    const update = db.prepare("UPDATE kibo SET name_ja = ?");
    for (const name of ["モーモA", "モーモ９", "モーモ①"]) {
      update.run(name);
      assert.throws(() => validateDatabaseText(db), {
        message: new RegExp(`kibo\\.name_ja .*500244.*${name}`, "u"),
      });
    }
  } finally {
    db.close();
  }
});

test("ガルティガーの戦闘とファイトにゲーム内の日本語スキル名が入る", () => {
  const db = new DatabaseSync(
    fileURLToPath(new URL("../public/kibo.sqlite", import.meta.url)),
    { readOnly: true },
  );
  try {
    const result = db
      .prepare("SELECT facts_json FROM kibo WHERE number = '144'")
      .get();
    const { battle, duel } = JSON.parse(String(result?.facts_json));
    assert.deepEqual(
      battle.map(({ titleJa }: { titleJa: string }) => titleJa),
      ["氷牙のなぎ払い", "氷刃斬り", "氷棘の一撃", "ガルティガーの噛みつき"],
    );
    assert.deepEqual(
      duel.map(({ titleJa }: { titleJa: string }) => titleJa),
      ["氷牙のなぎ払い", "氷柱", "氷の槍", "特性"],
    );
  } finally {
    db.close();
  }
});

test("公開用の全スキルレベルに日本語原文とそこから抜粋した効果を収録する", () => {
  const db = new DatabaseSync(
    fileURLToPath(new URL("../public/kibo.sqlite", import.meta.url)),
    { readOnly: true },
  );
  try {
    type PublishedSkill = KiboSkill & { id: string };
    const shadowSlashNumbers = new Set();
    const rows = db.prepare("SELECT number, facts_json FROM kibo").all();
    assert.ok(rows.length >= 215);
    for (const { number, facts_json } of rows) {
      const facts: {
        battle: PublishedSkill[];
        duel: PublishedSkill[];
        japaneseSkillDescriptionsSource: string;
      } = JSON.parse(String(facts_json));
      assert.equal(
        facts.japaneseSkillDescriptionsSource,
        japaneseSkillDescriptionsSource,
      );
      for (const mode of ["battle", "duel"] as const) {
        assert.ok(facts[mode].length, `${number} ${mode}`);
        for (const { id, variants } of facts[mode]) {
          const levels = variants.flatMap(({ levels }) => levels);
          assert.ok(levels.length, `${number} ${mode} ${id}`);
          for (const { level, description, effects } of levels) {
            const context = `${number} ${mode} ${id} Lv.${level}`;
            assert.ok(
              typeof description === "string" && description.trim(),
              context,
            );
            assert.doesNotMatch(description, /\{\d+\}/u, context);
            for (const effect of effects ?? []) {
              assert.ok(effect.text?.trim(), context);
              assert.ok(description.includes(effect.text), context);
              assert.equal(Object.hasOwn(effect, "detail"), false, context);
            }
            if (
              (number === "092" || number === "173") &&
              id === "509003" &&
              level === 3
            ) {
              assert.match(description, /59%/u, context);
              shadowSlashNumbers.add(number);
            }
          }
        }
      }
    }
    assert.deepEqual(shadowSlashNumbers, new Set(["092", "173"]));
  } finally {
    db.close();
  }
});
