import { mkdir, mkdtemp, rename, rm, stat } from "node:fs/promises";
import { join } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { fileURLToPath } from "node:url";
import { load } from "cheerio";
import {
  scrapeKiboZhCn,
  writeKiboZhCn,
  type ZhCnKibo,
} from "./scrape-kibo-zh-cn.ts";

const game8Index = "https://game8.jp/azurpromilia/844653";
const gameTierIndex = "https://game-tier.com/azurpromilia/azupro-kibo/";
const azurPromiliaDatabase = "https://azurpromiliadb.com/ja/kibo";
const game8Detail = /^https:\/\/game8\.jp\/azurpromilia\/\d+$/;
const elementNames = new Set([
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
const typeNames = new Set(["攻撃", "一撃", "回復", "支援"]);

const supplementalNumbers = new Map([
  ["ファウンディ", { number: "061", source: azurPromiliaDatabase }],
  [
    "ウル",
    {
      number: "083A",
      source: "https://redfreshet.com/azur-promilia-farm-kibo-production/",
    },
  ],
  ["スターミィ", { number: "116", source: azurPromiliaDatabase }],
  ["小黒小白", { number: "122", source: azurPromiliaDatabase }],
  ["モフリーネ", { number: "200", source: azurPromiliaDatabase }],
]);

const japaneseKiboNames = new Map([
  ["500260", { number: "003", name: "クローネック" }],
  ["500246", { number: "006", name: "タウリック" }],
  ["500263", { number: "009", name: "マスティーバ" }],
  ["500070", { number: "177", name: "エレキカッター" }],
  ["500110", { number: "190", name: "ラズリン" }],
  ["500111", { number: "191", name: "ラザドゥーナ" }],
  ["500026", { number: "192", name: "アズドラーン" }],
]);

const chineseKiboTypes = new Map([
  ["输出", "攻撃"],
  ["击破", "一撃"],
  ["恢复", "回復"],
  ["辅助", "支援"],
]);

type IndexEntry = {
  name: string;
  elements: string[];
  type: string | null;
  detailUrl: string | null;
  portraitReference: string | null;
};

type NumberedEntry = {
  name: string;
  number: string;
  portraitReference: string | null;
};

type SupplementalEntry = {
  number: string | null;
  elements: string[];
  type: string | null;
};

type Kibo = {
  number: string | null;
  name: string;
  elements: string[];
  type: string | null;
  sourceUrl: string | null;
};

function parseNumber(text: string) {
  const match = text
    .trim()
    .match(/^(?:図鑑\s*)?(?:No[.．]\s*)?(\d{1,3})([A-Za-z]?)$/u);
  return match ? match[1].padStart(3, "0") + match[2].toUpperCase() : null;
}

function parseElements(text: string) {
  const parts = Array.from(text.replace(/[\s・、/／]+/gu, ""));
  if (parts.length > 2 || !parts.every((part) => elementNames.has(part)))
    return [];
  return [...new Set(parts)];
}

function parseType(text: string) {
  return typeNames.has(text) ? text : null;
}

function portraitReference(url: string | undefined) {
  return (
    url?.match(/^https:\/\/img\.game8\.jp\/(\d+\/[\da-f]+\.[a-z]+)\//u)?.[1] ??
    null
  );
}

export function parseGame8Index(html: string): IndexEntry[] {
  const $ = load(html);
  const entries: IndexEntry[] = [];

  $("table.table--fixed.flexible-cell > tbody > tr").each((_, row) => {
    const cells = $(row).children("td");
    if (cells.length !== 7 || cells.slice(3).filter(".hidden").length !== 4)
      return;

    const name = cells.eq(0).text().trim();
    const elements = parseElements(cells.eq(3).text());
    const type = parseType(cells.eq(4).text().trim());
    const href = cells.eq(0).children("a").attr("href");
    const image = cells.eq(0).find("img").first().attr("data-src");
    if (!name) throw new Error("Game8 の一覧に名前が空の行があります。");

    entries.push({
      name,
      elements,
      type,
      detailUrl: href && game8Detail.test(href) ? href : null,
      portraitReference: portraitReference(image),
    });
  });

  return entries;
}

export function parseGame8Detail(html: string): NumberedEntry[] {
  const $ = load(html);
  const entries: NumberedEntry[] = [];

  $("td[rowspan]").each((_, cell) => {
    const header = $(cell).children("b").first();
    const divider = $(cell).children("hr").get(0);
    if (!header.length || !divider) return;

    const contents = $(cell).contents().toArray();
    const suffix = contents.slice(contents.indexOf(divider) + 1);
    const number = parseNumber($(suffix).text());
    const name = header.text().trim();
    if (!number || !name) return;

    const image = header.find("img").first().attr("data-src");
    entries.push({ name, number, portraitReference: portraitReference(image) });
  });

  return entries;
}

export function parseGameTier(html: string): Map<string, SupplementalEntry> {
  const $ = load(html);
  const entries = new Map<string, SupplementalEntry>();

  $("h3").each((_, heading) => {
    const name = $(heading).text().trim();
    const table = $(heading).nextUntil("h2, h3", "table").first();
    const facts = new Map<string, string>();

    table
      .children("tbody")
      .children("tr")
      .each((_, row) => {
        facts.set(
          $(row).children("th").text().trim(),
          $(row).children("td").text().trim(),
        );
      });

    const elements = parseElements(facts.get("属性") ?? "");
    const type = parseType(facts.get("役割") ?? "");
    const number = parseNumber(facts.get("図鑑No.") ?? "");
    if (name && elements.length && type)
      entries.set(name, { elements, number, type });
  });

  $("table").each((_, table) => {
    const rows = $(table).children("tbody").children("tr");
    const headers = rows.first().children("th");
    if (
      headers.eq(0).text().trim() !== "No." ||
      headers.eq(1).text().trim() !== "キボ"
    )
      return;

    rows.slice(1).each((_, row) => {
      const cells = $(row).children("td");
      const number = parseNumber(cells.eq(0).text());
      const existing = entries.get(cells.eq(1).text().trim());
      if (existing && !existing.number) existing.number = number;
    });
  });

  return entries;
}

export function matchNumber(
  entry: IndexEntry,
  details: NumberedEntry[],
  sameNameCount: number,
) {
  const candidates = details.filter((detail) => detail.name === entry.name);
  const match = candidates.find(
    (detail) =>
      entry.portraitReference &&
      detail.portraitReference === entry.portraitReference,
  );
  if (match) return match.number;
  return sameNameCount === 1 && candidates.length === 1
    ? candidates[0].number
    : null;
}

async function getHtml(url: string) {
  const response = await fetch(url, {
    redirect: "error",
    signal: AbortSignal.timeout(25_000),
  });
  if (!response.ok)
    throw new Error(`${url} は HTTP ${response.status} を返しました。`);
  return response.text();
}

async function fetchDetails(entries: IndexEntry[]) {
  const urls = [
    ...new Set(
      entries.flatMap((entry) => (entry.detailUrl ? [entry.detailUrl] : [])),
    ),
  ];
  const pending = urls.values();
  const details = new Map<string, NumberedEntry[]>();

  await Promise.all(
    Array.from({ length: 6 }, async () => {
      for (const url of pending) {
        details.set(url, parseGame8Detail(await getHtml(url)));
      }
    }),
  );

  return details;
}

function mergeSources(
  index: IndexEntry[],
  details: Map<string, NumberedEntry[]>,
  alternate: Map<string, SupplementalEntry>,
) {
  const nameCounts = new Map<string, number>();
  const entries: Kibo[] = [];
  const numbered = new Map<string, string>();
  const unmatched: string[] = [];
  const sources = new Set([game8Index, gameTierIndex]);
  const conflicts: string[] = [];
  let checked = 0;

  for (const { name } of index)
    nameCounts.set(name, (nameCounts.get(name) ?? 0) + 1);

  for (const entry of index) {
    const sameNameCount = nameCounts.get(entry.name) ?? 0;
    const primary = entry.detailUrl ? (details.get(entry.detailUrl) ?? []) : [];
    const secondary =
      sameNameCount === 1 ? alternate.get(entry.name) : undefined;
    const supplemental =
      sameNameCount === 1 ? supplementalNumbers.get(entry.name) : undefined;
    const primaryNumber = matchNumber(entry, primary, sameNameCount);
    const number =
      primaryNumber ?? secondary?.number ?? supplemental?.number ?? null;
    if (number === null) unmatched.push(entry.name);

    if (!primaryNumber && !secondary?.number && supplemental)
      sources.add(supplemental.source);

    if (secondary) {
      const numberMatches = !secondary.number || secondary.number === number;
      const elementsMatch =
        entry.elements.length === 0 ||
        secondary.elements.join("") === entry.elements.join("");
      const typeMatches = !entry.type || secondary.type === entry.type;
      if (numberMatches && elementsMatch && typeMatches) checked++;
      else conflicts.push(entry.name);
    }

    if (number !== null) {
      const previous = numbered.get(number);
      if (previous)
        throw new Error(
          `図鑑番号 ${number} が重複しています（${previous}・${entry.name}）。`,
        );
      numbered.set(number, entry.name);
    }

    const elements = entry.elements.length
      ? entry.elements
      : (secondary?.elements ?? []);
    if (!elements.length)
      throw new Error(`${entry.name} の属性を確認できません。`);
    const detailHasPortrait = primary.some(
      (detail) => detail.number === number && detail.portraitReference,
    );
    const sourceUrl = detailHasPortrait
      ? entry.detailUrl
      : entry.portraitReference
        ? game8Index
        : null;

    entries.push({
      number,
      name: entry.name,
      elements,
      type: entry.type ?? secondary?.type ?? null,
      sourceUrl,
    });
  }

  return {
    entries,
    unmatched,
    checked,
    conflicts,
    sources: [...sources],
  };
}

function writeKiboJa(db: DatabaseSync, entries: Kibo[]) {
  db.exec(`
        BEGIN;
        CREATE TABLE kibo (
          number TEXT UNIQUE,
          name TEXT NOT NULL,
          elements TEXT NOT NULL,
          type TEXT CHECK (type IN ('攻撃', '一撃', '回復', '支援')),
          image_url TEXT,
          source_url TEXT
        ) STRICT;
      `);

  const insert = db.prepare(
    "INSERT INTO kibo (number, name, elements, type, source_url) VALUES (?, ?, ?, ?, ?)",
  );
  for (const entry of entries) {
    insert.run(
      entry.number,
      entry.name,
      JSON.stringify(entry.elements),
      entry.type,
      entry.sourceUrl,
    );
  }
  db.exec("COMMIT");
}

type CatalogTable = "kibo" | "kibo_zh_cn";

function coverage(db: DatabaseSync, table: CatalogTable) {
  const row = db
    .prepare(`SELECT count(*) AS rows, count(number) AS numbered FROM ${table}`)
    .get();
  return { rows: Number(row?.rows), numbered: Number(row?.numbered) };
}

function writeDatabase(
  path: string,
  table: CatalogTable,
  write: (db: DatabaseSync) => void,
) {
  const db = new DatabaseSync(path);
  try {
    write(db);
    if (db.prepare("PRAGMA integrity_check").get()?.integrity_check !== "ok")
      throw new Error(`${table} の SQLite 整合性検査に失敗しました。`);
    const result = coverage(db, table);
    if (result.rows === 0) throw new Error(`${table} の収録件数が 0 件です。`);
    return result;
  } finally {
    db.close();
  }
}

async function verifyCoverage(
  path: string,
  table: CatalogTable,
  next: ReturnType<typeof coverage>,
) {
  try {
    await stat(path);
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT") return;
    throw error;
  }

  const db = new DatabaseSync(path, { readOnly: true });
  try {
    const previous = coverage(db, table);
    if (next.rows < previous.rows || next.numbered < previous.numbered) {
      throw new Error(
        `${table} の収録件数または番号照合件数が減っています（収録 ${previous.rows} → ${next.rows}、番号照合 ${previous.numbered} → ${next.numbered}）。`,
      );
    }
  } finally {
    db.close();
  }
}

async function scrapeKiboJa() {
  const [indexHtml, alternateHtml] = await Promise.all([
    getHtml(game8Index),
    getHtml(gameTierIndex),
  ]);
  const index = parseGame8Index(indexHtml);
  const alternate = parseGameTier(alternateHtml);
  if (index.length === 0 || alternate.size === 0)
    throw new Error("公開図鑑からデータを取得できません。");

  const details = await fetchDetails(index);
  const result = mergeSources(index, details, alternate);
  return { ...result, indexEntries: index.length };
}

function supplementKiboJa(ja: Kibo[], zhCn: ZhCnKibo[]) {
  const numbers = new Set(ja.map(({ number }) => number));
  const names = new Set(ja.map(({ name }) => name));
  return zhCn.flatMap(({ number, facts, sourceUrl }) => {
    const japanese = japaneseKiboNames.get(String(facts.id));
    if (
      !japanese ||
      number !== japanese.number ||
      numbers.has(number) ||
      names.has(japanese.name)
    )
      return [];

    const classification = facts.classification as Record<string, string[]>;
    const elements = parseElements(
      (classification.元素 ?? [])
        .join("")
        .replaceAll("风", "風")
        .replaceAll("冰", "氷")
        .replaceAll("暗", "闇"),
    );
    if (!elements.length)
      throw new Error(`${japanese.name} の属性を照合できません。`);
    const type =
      chineseKiboTypes.get(classification.战斗定位?.[0] ?? "") ?? null;
    return [
      {
        number,
        name: japanese.name,
        elements,
        type,
        sourceUrl,
      },
    ];
  });
}

async function main() {
  const [ja, zhCn] = await Promise.all([scrapeKiboJa(), scrapeKiboZhCn()]);
  const supplements = supplementKiboJa(ja.entries, zhCn);
  const japaneseKibo = ja.entries.concat(supplements);
  const destination = fileURLToPath(new URL("../public/", import.meta.url));
  const catalogs = [
    [
      "kibo.sqlite",
      "kibo",
      (db: DatabaseSync) => writeKiboJa(db, japaneseKibo),
    ],
    [
      "kibo-zh-cn.sqlite",
      "kibo_zh_cn",
      (db: DatabaseSync) => writeKiboZhCn(db, zhCn),
    ],
  ] as const;

  await mkdir(destination, { recursive: true });
  const staging = await mkdtemp(join(destination, ".kibo-"));
  try {
    for (const [name, table, write] of catalogs) {
      const next = writeDatabase(join(staging, name), table, write);
      await verifyCoverage(join(destination, name), table, next);
    }
    for (const [name] of catalogs)
      await rename(join(staging, name), join(destination, name));
  } finally {
    await rm(staging, { recursive: true, force: true });
  }

  console.log(
    JSON.stringify(
      {
        ja: {
          publishedEntries: japaneseKibo.length,
          indexEntries: ja.indexEntries,
          supplementedFromChina: supplements.length,
          verifiedWithGameTier: ja.checked,
          missingType: japaneseKibo.filter((entry) => !entry.type).length,
          missingImage: japaneseKibo.length,
          missingSource: japaneseKibo.filter((entry) => !entry.sourceUrl)
            .length,
          missingNumber: ja.unmatched,
          conflicts: ja.conflicts,
          sources: ja.sources,
        },
        zhCn: {
          publishedEntries: zhCn.length,
          build: zhCn[0]?.build,
          source: "https://promilia.wiki/pet",
        },
      },
      null,
      2,
    ),
  );
}

if (import.meta.main) await main();
