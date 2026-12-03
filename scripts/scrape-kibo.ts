import { mkdir, mkdtemp, rename, rm, stat } from "node:fs/promises";
import { join } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { fileURLToPath } from "node:url";
import { nonBlankText, validateDatabaseText } from "./kibo-database.ts";
import { type KiboFactors, writeKiboFactors } from "./kibo-factors.ts";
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
  chineseFactorCandidatesSource,
  chineseSkillLevelsSource,
  japaneseEggTextsSource,
  japaneseFactorNamesSource,
  japaneseFactorsSource,
  japaneseKiboNamesSource,
  japaneseSkillDescriptionsSource,
  japaneseSkillLevelsSource,
  japaneseSkillNamesSource,
  scrapeJapaneseKiboNames,
  scrapeKiboZhCn,
  type ZhCnKibo,
} from "./scrape-kibo-zh-cn.ts";

type Kibo = {
  nameJa: string;
  details: ZhCnKibo;
  settings: KiboSettings;
};

async function fetchText(url: string) {
  const response = await fetch(url, {
    redirect: "error",
    signal: AbortSignal.timeout(25_000),
  });
  if (!response.ok)
    throw new Error(`${url} は HTTP ${response.status} を返しました。`);
  return response.text();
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
    const { nameJa, details, settings } = entry;
    const { jobs, rideable } = deriveKiboFilters(details.facts);
    insert.run(
      settings.number,
      nameJa,
      details.name,
      JSON.stringify(settings.elements),
      settings.type,
      settings.growthStage,
      JSON.stringify(jobs),
      rideable === null ? null : Number(rideable),
      Number(settings.starColor),
      "current",
      kiboSettingsSource,
      details.hasPortrait ? details.sourceUrl : null,
      japaneseKiboNamesSource,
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

function writeDatabase(
  path: string,
  entries: Kibo[],
  habitats: KiboHabitat[],
  factors: KiboFactors,
) {
  const db = new DatabaseSync(path);
  try {
    writeKibo(db, entries);
    writeKiboHabitats(db, habitats);
    writeKiboFactors(db, factors);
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

export function mergeCatalog(
  zhCn: ZhCnKibo[],
  localizedNames: ReadonlyMap<string, string>,
  settingsById: ReadonlyMap<string, KiboSettings>,
): Kibo[] {
  return zhCn.map((details) => {
    const { gameId, number } = details;
    const nameJa = localizedNames.get(gameId);
    if (!nameJa?.trim())
      throw new Error(`${number} ${details.name} の日本語名を確認できません。`);
    const settings = settingsById.get(gameId);
    if (!settings || settings.number !== number)
      throw new Error(
        `${number} ${nameJa}（ゲームID ${gameId}）のキボ設定を照合できません。`,
      );
    return { nameJa, details, settings };
  });
}

async function main() {
  const [{ zhCn, factors, habitats }, settings, localizedNames] =
    await Promise.all([
      scrapeKiboZhCn().then(async ({ zhCn, factors }) => ({
        zhCn,
        factors,
        habitats: await scrapeKiboHabitats(zhCn[0]?.build, fetchText),
      })),
      scrapeKiboSettings(),
      scrapeJapaneseKiboNames(),
    ]);
  const entries = mergeCatalog(zhCn, localizedNames, settings);
  const destination = fileURLToPath(new URL("../public/", import.meta.url));
  const path = join(destination, "kibo.sqlite");

  await mkdir(destination, { recursive: true });
  const staging = await mkdtemp(join(destination, ".kibo-"));
  let published: ReturnType<typeof coverage>;
  try {
    const candidate = join(staging, "kibo.sqlite");
    published = writeDatabase(candidate, entries, habitats, factors);
    await verifyCoverage(path, published);
    await rename(candidate, path);
  } finally {
    await rm(staging, { recursive: true, force: true });
  }

  console.log(
    JSON.stringify(
      {
        publishedEntries: published.rows,
        entriesWithJapaneseName: published.japaneseNames,
        entriesWithDetails: published.details,
        habitatLocations: published.habitatLocations,
        kiboWithHabitats: published.kiboWithHabitats,
        factorCandidates: factors.candidates.length,
        sources: [
          "https://promilia.wiki/pet",
          "https://promilia.wiki/map",
          japaneseKiboNamesSource,
          japaneseEggTextsSource,
          japaneseSkillNamesSource,
          japaneseSkillDescriptionsSource,
          japaneseSkillLevelsSource,
          chineseSkillLevelsSource,
          chineseFactorCandidatesSource,
          japaneseFactorsSource,
          japaneseFactorNamesSource,
          kiboSettingsSource,
        ],
        sourceBuild: zhCn[0]?.build,
      },
      null,
      2,
    ),
  );
}

if (import.meta.main) await main();
