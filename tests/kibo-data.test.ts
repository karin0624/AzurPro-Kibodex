import assert from "node:assert/strict";
import { DatabaseSync } from "node:sqlite";
import test from "node:test";
import { fileURLToPath } from "node:url";
import {
  matchNumber,
  parseGame8Detail,
  parseGame8Index,
  parseGameTier,
} from "../scripts/scrape-kibo.ts";

test("同じ記事にある同名の個体を画像情報で別々の図鑑番号に照合する", () => {
  const detailUrl = "https://game8.jp/azurpromilia/847709";
  const firstPortrait = "https://img.game8.jp/10/aaaa.webp/show";
  const secondPortrait = "https://img.game8.jp/20/bbbb.webp/show";
  const row = (portrait: string) => `
    <tr>
      <td><a href="${detailUrl}"><img data-src="${portrait}">キャベッコ</a></td>
      <td>木</td>
      <td><template><table><tr><td>畑仕事</td></tr></table></template></td>
      <td class="hidden">木雷</td>
      <td class="hidden">攻撃</td>
      <td class="hidden">畑仕事</td>
      <td class="hidden">滑空</td>
    </tr>
  `;
  const detail = (portrait: string, number: string) => `
    <table><tr><td rowspan="5"><b><img data-src="${portrait}">キャベッコ</b><hr>図鑑No.${number}</td></tr></table>
  `;

  const entries = parseGame8Index(
    `<table class="table--fixed flexible-cell">${row(secondPortrait)}${row(firstPortrait)}</table>`,
  );
  const details = parseGame8Detail(
    `${detail(firstPortrait, "12")}${detail(secondPortrait, "12A")}`,
  );

  assert.equal(entries.length, 2);
  assert.deepEqual(entries[0].elements, ["木", "雷"]);
  assert.deepEqual(
    entries.map((entry) => matchNumber(entry, details, entries.length)),
    ["012A", "012"],
  );
  assert.equal(
    matchNumber(
      { ...entries[0], portraitReference: null },
      details,
      entries.length,
    ),
    null,
  );
});

test("照合先の資料から図鑑番号・属性・タイプを取得できる", () => {
  const facts = parseGameTier(`
    <h3>モーモ</h3>
    <p>紹介</p>
    <table><tr><th>属性</th><td>火</td></tr><tr><th>役割</th><td>攻撃</td></tr></table>
    <h3>シュネルフ</h3>
    <table><tr><th>図鑑No.</th><td>No.56</td></tr><tr><th>属性</th><td>風</td></tr><tr><th>役割</th><td>攻撃</td></tr></table>
    <h2>図鑑一覧</h2>
    <table><tr><th>No.</th><th>キボ</th></tr><tr><td>4</td><td>モーモ</td></tr></table>
  `);
  assert.deepEqual(facts.get("モーモ"), {
    number: "004",
    elements: ["火"],
    type: "攻撃",
  });
  assert.deepEqual(facts.get("シュネルフ"), {
    number: "056",
    elements: ["風"],
    type: "攻撃",
  });
});

test("配信するデータベースに日本版の個体と同名の別形態が収録されている", () => {
  const db = new DatabaseSync(
    fileURLToPath(new URL("../public/kibo.sqlite", import.meta.url)),
    { readOnly: true },
  );
  try {
    assert.equal(
      db.prepare("PRAGMA integrity_check").get()?.integrity_check,
      "ok",
    );
    const rows = db
      .prepare("SELECT number, name, elements, type FROM kibo ORDER BY number")
      .all();
    assert.ok(rows.length > 150);
    const elements = new Set([
      "火",
      "水",
      "風",
      "地",
      "氷",
      "雷",
      "木",
      "光",
      "闇",
    ]);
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
    const unknownNumber = rows.find((row) => row.name === "大狼ウル");
    assert.deepEqual(
      { ...unknownNumber },
      {
        number: null,
        name: "大狼ウル",
        elements: '["氷"]',
        type: "攻撃",
      },
    );
    const sourceLinks = db
      .prepare(
        "SELECT number, source_url FROM kibo WHERE source_url IS NOT NULL",
      )
      .all();
    for (const row of sourceLinks)
      assert.match(
        String(row.source_url),
        /^https:\/\/(?:game8\.jp\/azurpromilia|promilia\.wiki\/pet)\/\d+$/u,
      );
    assert.equal(
      sourceLinks.find((row) => row.number === "009")?.source_url,
      "https://promilia.wiki/pet/500263",
    );
    assert.equal(
      sourceLinks.find((row) => row.number === "004")?.source_url,
      "https://game8.jp/azurpromilia/847789",
    );
    assert.equal(
      sourceLinks.find((row) => row.number === "056")?.source_url,
      "https://game8.jp/azurpromilia/847756",
    );
  } finally {
    db.close();
  }
});

test("中国版データベースを別ファイルに収録する", () => {
  const db = new DatabaseSync(
    fileURLToPath(new URL("../public/kibo-zh-cn.sqlite", import.meta.url)),
    { readOnly: true },
  );
  try {
    const result = db
      .prepare(
        "SELECT count(*) AS total, count(DISTINCT source_build) AS builds FROM kibo_zh_cn",
      )
      .get();
    assert.ok(Number(result?.total) >= 200);
    assert.equal(result?.builds, 1);
  } finally {
    db.close();
  }
});
