import { mkdir, mkdtemp, rename, rm, stat } from "node:fs/promises";
import { join } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { fileURLToPath } from "node:url";
import { load } from "cheerio";
import { kiboElements } from "../src/lib/kibo.ts";
import { nonBlankText, validateDatabaseText } from "./kibo-database.ts";
import {
  deriveKiboFilters,
  type KiboSettings,
  kiboSettingsSource,
  scrapeKiboSettings,
} from "./kibo-filters.ts";
import {
  type KiboHabitat,
  scrapeKiboHabitats,
  writeKiboHabitats,
} from "./scrape-kibo-habitats.ts";
import {
  chineseSkillLevelsSource,
  japaneseKiboNamesSource,
  japaneseSkillDescriptionsSource,
  japaneseSkillLevelsSource,
  japaneseSkillNamesSource,
  scrapeJapaneseKiboNames,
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
  [
    "アマルティア",
    { number: "197", source: "https://game8.jp/azurpromilia/848478" },
  ],
  ["モフリーネ", { number: "200", source: azurPromiliaDatabase }],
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
  nameJa: string;
  nameZhCn: string | null;
  elements: string[];
  type: string | null;
  sourceUrl: string | null;
  nameJaSourceUrl: string;
  details: ZhCnKibo | null;
  settings: KiboSettings | null;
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

function writeKibo(db: DatabaseSync, entries: Kibo[]) {
  db.exec(`
        BEGIN;
        CREATE TABLE kibo (
          ${nonBlankText("number")} UNIQUE,
          ${nonBlankText("name_ja")} NOT NULL,
          ${nonBlankText("name_zh_cn")},
          ${nonBlankText("elements")} NOT NULL CHECK (json_type(elements) = 'array'),
          type TEXT CHECK (type IN ('攻撃', '一撃', '回復', '支援')),
          ${nonBlankText("growth_stage")},
          ${nonBlankText("jobs")} NOT NULL CHECK (json_type(jobs) = 'array'),
          rideable INTEGER CHECK (rideable IN (0, 1)),
          star_color INTEGER NOT NULL CHECK (star_color IN (0, 1)),
          star_color_basis TEXT NOT NULL CHECK (star_color_basis IN ('current', 'beta')),
          ${nonBlankText("star_color_source_url")} NOT NULL,
          ${nonBlankText("source_url")},
          ${nonBlankText("name_ja_source_url")} NOT NULL,
          ${nonBlankText("game_id")} UNIQUE,
          ${nonBlankText("facts_json")} CHECK (json_type(facts_json) = 'object'),
          ${nonBlankText("details_source_url")},
          ${nonBlankText("source_build")}
        ) STRICT;
      `);

  const insert = db.prepare(
    `INSERT INTO kibo (number, name_ja, name_zh_cn, elements, type, growth_stage, jobs, rideable,
      star_color, star_color_basis, star_color_source_url,
      source_url, name_ja_source_url, game_id, facts_json, details_source_url, source_build)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
  );
  for (const entry of entries) {
    const { details, settings } = entry;
    if (!details || !settings) {
      throw new Error(
        `${entry.number ?? ""} ${entry.nameJa} のキボ設定を照合できません。`,
      );
    }
    const { jobs, rideable } = deriveKiboFilters(details.facts);
    insert.run(
      entry.number,
      entry.nameJa,
      entry.nameZhCn,
      JSON.stringify(entry.elements),
      entry.type,
      settings.growthStage,
      JSON.stringify(jobs),
      rideable === null ? null : Number(rideable),
      Number(settings.starColor),
      "current",
      kiboSettingsSource,
      entry.sourceUrl,
      entry.nameJaSourceUrl,
      details.gameId,
      JSON.stringify(details.facts),
      details.sourceUrl,
      details.build,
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

function writeDatabase(path: string, entries: Kibo[], habitats: KiboHabitat[]) {
  const db = new DatabaseSync(path);
  try {
    writeKibo(db, entries);
    writeKiboHabitats(db, habitats);
    validateDatabaseText(db);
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

export function mergeCatalog(
  ja: JapaneseKibo[],
  zhCn: ZhCnKibo[],
  localizedNames: ReadonlyMap<string, string>,
  settingsById: ReadonlyMap<string, KiboSettings>,
) {
  const japaneseByNumber = new Map(ja.map((entry) => [entry.number, entry]));
  const paired = new Set<JapaneseKibo>();
  const entries: Kibo[] = zhCn.map((details) => {
    const { number } = details;
    const japanese = japaneseByNumber.get(number);
    const nameJa = japanese?.name ?? localizedNames.get(details.gameId);
    if (!nameJa)
      throw new Error(`${number} ${details.name} の日本語名を確認できません。`);
    const settings = settingsById.get(details.gameId);
    if (!settings || settings.number !== number)
      throw new Error(
        `${number} ${nameJa}（ゲームID ${details.gameId}）のキボ設定を照合できません。`,
      );
    const { elements, type } = settings;
    if (japanese) {
      const elementsMatch =
        japanese.elements.length === elements.length &&
        elements.every((element) => japanese.elements.includes(element));
      if (!elementsMatch || (japanese.type && japanese.type !== type))
        throw new Error(
          `${number} ${japanese.name} の属性またはタイプが資料間で一致しません。`,
        );
      paired.add(japanese);
    }

    return {
      number,
      nameJa,
      nameZhCn: details.name,
      elements: japanese?.elements ?? elements,
      type: japanese?.type ?? type,
      sourceUrl:
        japanese?.sourceUrl ?? (details.hasPortrait ? details.sourceUrl : null),
      nameJaSourceUrl: japanese?.nameSourceUrl ?? japaneseKiboNamesSource,
      details,
      settings,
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
      settings: null,
    });
  }
  return entries;
}

async function main() {
  const [ja, { zhCn, habitats }, settings, localizedNames] = await Promise.all([
    scrapeKiboJa(),
    scrapeKiboZhCn().then(async (zhCn) => ({
      zhCn,
      habitats: await scrapeKiboHabitats(zhCn[0]?.build, getHtml),
    })),
    scrapeKiboSettings(),
    scrapeJapaneseKiboNames(),
  ]);
  const entries = mergeCatalog(ja.entries, zhCn, localizedNames, settings);
  const destination = fileURLToPath(new URL("../public/", import.meta.url));
  const path = join(destination, "kibo.sqlite");

  await mkdir(destination, { recursive: true });
  const staging = await mkdtemp(join(destination, ".kibo-"));
  let published: ReturnType<typeof coverage>;
  try {
    const candidate = join(staging, "kibo.sqlite");
    published = writeDatabase(candidate, entries, habitats);
    await verifyCoverage(path, published);
    await rename(candidate, path);
  } finally {
    await rm(staging, { recursive: true, force: true });
  }

  console.log(
    JSON.stringify(
      {
        publishedEntries: entries.length,
        entriesWithJapaneseName: published.japaneseNames,
        entriesWithDetails: zhCn.length,
        habitatLocations: published.habitatLocations,
        kiboWithHabitats: published.kiboWithHabitats,
        japaneseIndexEntries: ja.indexEntries,
        verifiedWithGameTier: ja.checked,
        missingType: entries.filter((entry) => !entry.type).length,
        missingSource: entries.filter((entry) => !entry.sourceUrl).length,
        missingNumber: ja.unmatched,
        conflicts: ja.conflicts,
        sources: [
          ...new Set([
            ...ja.sources,
            azurPromiliaDatabase,
            "https://promilia.wiki/pet",
            "https://promilia.wiki/map",
            japaneseKiboNamesSource,
            japaneseSkillNamesSource,
            japaneseSkillDescriptionsSource,
            japaneseSkillLevelsSource,
            chineseSkillLevelsSource,
            kiboSettingsSource,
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
