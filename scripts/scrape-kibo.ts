import { mkdir, mkdtemp, rename, rm, stat } from "node:fs/promises";
import { join } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { fileURLToPath } from "node:url";
import { load } from "cheerio";
import { kiboElements } from "../src/lib/kibo.ts";
import {
  deriveKiboFilters,
  type StarColorEvidence,
  scrapeStarColors,
} from "./kibo-filters.ts";
import {
  type KiboHabitat,
  scrapeKiboHabitats,
  writeKiboHabitats,
} from "./scrape-kibo-habitats.ts";
import {
  japaneseSkillNamesSource,
  scrapeKiboZhCn,
  type ZhCnKibo,
} from "./scrape-kibo-zh-cn.ts";

const game8Index = "https://game8.jp/azurpromilia/844653";
const gameTierIndex = "https://game-tier.com/azurpromilia/azupro-kibo/";
const azurPromiliaDatabase = "https://azurpromiliadb.com/ja/kibo";
const game8Detail = /^https:\/\/game8\.jp\/azurpromilia\/\d+$/;
const elementNames = new Set<string>(kiboElements);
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
  ["大狼ウル", { number: "083B", source: "https://promilia.wiki/pet/500356" }],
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

type JapaneseKibo = {
  number: string | null;
  name: string;
  elements: string[];
  type: string | null;
  sourceUrl: string | null;
  nameSourceUrl: string;
};

type Kibo = {
  number: string | null;
  nameJa: string | null;
  nameZhCn: string | null;
  elements: string[];
  type: string | null;
  sourceUrl: string | null;
  nameJaSourceUrl: string | null;
  details: ZhCnKibo | null;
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
  const entries: JapaneseKibo[] = [];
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
      nameSourceUrl: entry.detailUrl ?? game8Index,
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

function writeKibo(
  db: DatabaseSync,
  entries: Kibo[],
  starColors: Map<string, StarColorEvidence>,
) {
  db.exec(`
        BEGIN;
        CREATE TABLE kibo (
          number TEXT UNIQUE,
          name_ja TEXT,
          name_zh_cn TEXT,
          elements TEXT NOT NULL CHECK (json_valid(elements)),
          type TEXT CHECK (type IN ('攻撃', '一撃', '回復', '支援')),
          growth_stage TEXT,
          jobs TEXT NOT NULL CHECK (json_valid(jobs)),
          rideable INTEGER CHECK (rideable IN (0, 1)),
          star_color INTEGER CHECK (star_color IN (0, 1)),
          star_color_basis TEXT CHECK (star_color_basis IN ('current', 'beta')),
          star_color_source_url TEXT,
          image_url TEXT,
          source_url TEXT,
          name_ja_source_url TEXT,
          game_id TEXT UNIQUE,
          facts_json TEXT CHECK (json_valid(facts_json)),
          details_source_url TEXT,
          source_build TEXT,
          CHECK (name_ja IS NOT NULL OR name_zh_cn IS NOT NULL)
        ) STRICT;
      `);

  const insert = db.prepare(
    `INSERT INTO kibo (number, name_ja, name_zh_cn, elements, type, growth_stage, jobs, rideable,
      star_color, star_color_basis, star_color_source_url,
      source_url, name_ja_source_url, game_id, facts_json, details_source_url, source_build)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
  );
  for (const entry of entries) {
    const evidence = entry.details
      ? starColors.get(entry.details.gameId)
      : undefined;
    const { growthStage, jobs, rideable, starColor } = deriveKiboFilters(
      entry.details?.facts ?? {},
      evidence?.number === entry.number ? evidence : undefined,
    );
    insert.run(
      entry.number,
      entry.nameJa,
      entry.nameZhCn,
      JSON.stringify(entry.elements),
      entry.type,
      growthStage,
      JSON.stringify(jobs),
      rideable === null ? null : Number(rideable),
      starColor ? Number(starColor.available) : null,
      starColor?.basis ?? null,
      starColor?.sourceUrl ?? null,
      entry.sourceUrl,
      entry.nameJaSourceUrl,
      entry.details?.gameId ?? null,
      entry.details ? JSON.stringify(entry.details.facts) : null,
      entry.details?.sourceUrl ?? null,
      entry.details?.build ?? null,
    );
  }
  db.exec("COMMIT");
}

function coverage(db: DatabaseSync) {
  const row = db
    .prepare(
      "SELECT count(*) AS rows, count(number) AS numbered, count(name_ja) AS japanese_names, count(facts_json) AS details FROM kibo",
    )
    .get();
  const hasHabitats = db
    .prepare(
      "SELECT 1 FROM sqlite_schema WHERE type = 'table' AND name = 'kibo_habitat'",
    )
    .get();
  const habitats = hasHabitats
    ? db
        .prepare(
          "SELECT count(*) AS locations, count(DISTINCT game_id) AS kibo FROM kibo_habitat",
        )
        .get()
    : undefined;
  return {
    rows: Number(row?.rows),
    numbered: Number(row?.numbered),
    japaneseNames: Number(row?.japanese_names),
    details: Number(row?.details),
    habitatLocations: Number(habitats?.locations ?? 0),
    kiboWithHabitats: Number(habitats?.kibo ?? 0),
  };
}

function writeDatabase(
  path: string,
  entries: Kibo[],
  starColors: Map<string, StarColorEvidence>,
  habitats: KiboHabitat[],
) {
  const db = new DatabaseSync(path);
  try {
    writeKibo(db, entries, starColors);
    writeKiboHabitats(db, habitats);
    if (db.prepare("PRAGMA integrity_check").get()?.integrity_check !== "ok")
      throw new Error("キボ図鑑の SQLite 整合性検査に失敗しました。");
    const result = coverage(db);
    if (
      !result.rows ||
      !result.japaneseNames ||
      !result.details ||
      !result.habitatLocations
    )
      throw new Error("キボ図鑑の収録結果に空の資料があります。");
    return result;
  } finally {
    db.close();
  }
}

async function verifyCoverage(path: string, next: ReturnType<typeof coverage>) {
  try {
    await stat(path);
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT") return;
    throw error;
  }

  const db = new DatabaseSync(path, { readOnly: true });
  try {
    const previous = coverage(db);
    if (
      next.rows < previous.rows ||
      next.numbered < previous.numbered ||
      next.japaneseNames < previous.japaneseNames ||
      next.details < previous.details ||
      next.habitatLocations < previous.habitatLocations ||
      next.kiboWithHabitats < previous.kiboWithHabitats
    ) {
      throw new Error(
        `キボ図鑑で収録件数が減っています（全体 ${previous.rows} → ${next.rows}、番号 ${previous.numbered} → ${next.numbered}、日本語名 ${previous.japaneseNames} → ${next.japaneseNames}、詳細 ${previous.details} → ${next.details}、生息地の地点 ${previous.habitatLocations} → ${next.habitatLocations}、生息地のあるキボ ${previous.kiboWithHabitats} → ${next.kiboWithHabitats}）。`,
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

export function mergeCatalog(ja: JapaneseKibo[], zhCn: ZhCnKibo[]) {
  const japaneseByNumber = new Map(ja.map((entry) => [entry.number, entry]));
  const paired = new Set<JapaneseKibo>();
  const entries: Kibo[] = zhCn.map((details) => {
    const { number } = details;
    const japanese = japaneseByNumber.get(number);
    const nameEvidence = japaneseKiboNames.get(details.gameId);
    const knownName =
      nameEvidence?.number === number ? nameEvidence.name : null;
    const classification = details.facts.classification as Record<
      string,
      string[]
    >;
    const elements = parseElements(
      (classification.元素 ?? [])
        .join("")
        .replaceAll("风", "風")
        .replaceAll("冰", "氷")
        .replaceAll("暗", "闇"),
    );
    if (!elements.length)
      throw new Error(`${number} ${details.name} の属性を照合できません。`);
    const type =
      chineseKiboTypes.get(classification.战斗定位?.[0] ?? "") ?? null;
    if (japanese) {
      const elementsMatch =
        japanese.elements.length === elements.length &&
        elements.every((element) => japanese.elements.includes(element));
      if (!elementsMatch || (japanese.type && type && japanese.type !== type))
        throw new Error(
          `${number} ${japanese.name} の属性またはタイプが資料間で一致しません。`,
        );
      paired.add(japanese);
    }

    return {
      number,
      nameJa: japanese?.name ?? knownName,
      nameZhCn: details.name,
      elements: japanese?.elements ?? elements,
      type: japanese?.type ?? type,
      sourceUrl:
        japanese?.sourceUrl ?? (details.hasPortrait ? details.sourceUrl : null),
      nameJaSourceUrl:
        japanese?.nameSourceUrl ?? (knownName ? azurPromiliaDatabase : null),
      details,
    };
  });

  for (const entry of ja) {
    if (paired.has(entry)) continue;
    entries.push({
      number: entry.number,
      nameJa: entry.name,
      nameZhCn: null,
      elements: entry.elements,
      type: entry.type,
      sourceUrl: entry.sourceUrl,
      nameJaSourceUrl: entry.nameSourceUrl,
      details: null,
    });
  }
  return entries;
}

async function main() {
  const [ja, { zhCn, habitats }, starColors] = await Promise.all([
    scrapeKiboJa(),
    scrapeKiboZhCn().then(async (zhCn) => ({
      zhCn,
      habitats: await scrapeKiboHabitats(zhCn[0]?.build, getHtml),
    })),
    scrapeStarColors(),
  ]);
  const entries = mergeCatalog(ja.entries, zhCn);
  const destination = fileURLToPath(new URL("../public/", import.meta.url));
  const path = join(destination, "kibo.sqlite");

  await mkdir(destination, { recursive: true });
  const staging = await mkdtemp(join(destination, ".kibo-"));
  let published: ReturnType<typeof coverage>;
  try {
    const candidate = join(staging, "kibo.sqlite");
    published = writeDatabase(candidate, entries, starColors, habitats);
    await verifyCoverage(path, published);
    await rename(candidate, path);
  } finally {
    await rm(staging, { recursive: true, force: true });
  }

  console.log(
    JSON.stringify(
      {
        publishedEntries: entries.length,
        entriesWithJapaneseName: entries.filter((entry) => entry.nameJa).length,
        entriesWithDetails: zhCn.length,
        habitatLocations: published.habitatLocations,
        kiboWithHabitats: published.kiboWithHabitats,
        japaneseIndexEntries: ja.indexEntries,
        verifiedWithGameTier: ja.checked,
        missingType: entries.filter((entry) => !entry.type).length,
        missingImage: entries.length,
        missingSource: entries.filter((entry) => !entry.sourceUrl).length,
        missingNumber: ja.unmatched,
        conflicts: ja.conflicts,
        sources: [
          ...new Set([
            ...ja.sources,
            azurPromiliaDatabase,
            "https://promilia.wiki/pet",
            "https://promilia.wiki/map",
            japaneseSkillNamesSource,
          ]),
        ],
        sourceBuild: zhCn[0]?.build,
      },
      null,
      2,
    ),
  );
}

if (import.meta.main) await main();
