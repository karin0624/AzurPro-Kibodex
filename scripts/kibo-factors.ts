import type { DatabaseSync } from "node:sqlite";
import { nonBlankText } from "./kibo-database.ts";

type JapaneseTable<Row> = {
  rows: Row[];
  texts: { "ja-JP": Record<string, string> };
};

type FactorSources = {
  pets: { rows: { id: number; petTalentDna: string; specialDna: string }[] };
  dna: JapaneseTable<{ id: number; rarity: number; name: string }>;
  names: ReadonlyMap<string, string>;
  levels: JapaneseTable<{
    id: string;
    skillId: number;
    level: number;
    skillDescribeDetail: string;
    skillDescribe: string;
  }>;
  descriptions: ReadonlyMap<string, string>;
};

type Factor = { id: string; name: string; rarity: number; description: string };
type Candidate = { gameId: string; factorId: string; kind: "innate" | "shiny" };

export type KiboFactors = { factors: Factor[]; candidates: Candidate[] };

export function parseKiboFactors(
  gameIds: string[],
  sources: FactorSources,
): KiboFactors {
  const { pets, dna, names, levels, descriptions } = sources;
  const petsById = new Map(pets.rows.map((row) => [String(row.id), row]));
  const dnaById = new Map(dna.rows.map((row) => [String(row.id), row]));
  const levelsById = new Map(levels.rows.map((row) => [row.id, row]));
  const candidates: Candidate[] = [];
  for (const gameId of gameIds) {
    const pet = petsById.get(gameId);
    if (!pet) throw new Error(`ゲームID ${gameId} の因子設定がありません。`);
    for (const [kind, ids] of [
      ["innate", pet.petTalentDna],
      ["shiny", pet.specialDna],
    ] as const) {
      if (kind === "shiny" && ids === "") continue;
      if (typeof ids !== "string" || !/^\d+(?:\|\d+)*$/u.test(ids))
        throw new Error(`ゲームID ${gameId} の因子候補が不正です。`);
      for (const factorId of ids.split("|"))
        candidates.push({ gameId, factorId, kind });
    }
  }
  const factorIds = new Set(candidates.map(({ factorId }) => factorId));
  const factors = Array.from(factorIds, (id) => {
    const row = dnaById.get(id);
    const level = levelsById.get(`${id}_1`);
    if (
      !row ||
      !Number.isSafeInteger(row.rarity) ||
      row.rarity < 1 ||
      level?.skillId !== row.id ||
      level.level !== 1
    )
      throw new Error(`因子 ${id} の設定またはスキルを照合できません。`);
    const name =
      names.get(`pet_dna:${row.name}`)?.trim() ||
      dna.texts["ja-JP"][row.name]?.trim();
    const fields = [level.skillDescribeDetail, level.skillDescribe];
    const description =
      fields
        .map((field) => descriptions.get(`skill_level:${field}`)?.trim())
        .find(Boolean) ||
      fields.map((field) => levels.texts["ja-JP"][field]?.trim()).find(Boolean);
    if (!name || !description || /\{\d+\}/u.test(description))
      throw new Error(`因子 ${id} の日本語名または説明を確認できません。`);
    return { id, name, rarity: row.rarity, description };
  });
  return { factors, candidates };
}

export function writeKiboFactors(db: DatabaseSync, data: KiboFactors) {
  db.exec(`
    BEGIN;
    CREATE TABLE kibo_factor (
      ${nonBlankText("id")} PRIMARY KEY,
      ${nonBlankText("name_ja")} NOT NULL,
      rarity INTEGER NOT NULL CHECK (rarity > 0),
      ${nonBlankText("description_ja")} NOT NULL
    ) STRICT, WITHOUT ROWID;
    CREATE TABLE kibo_factor_candidate (
      ${nonBlankText("game_id")} NOT NULL REFERENCES kibo(game_id),
      ${nonBlankText("factor_id")} NOT NULL REFERENCES kibo_factor(id),
      kind TEXT NOT NULL CHECK (kind IN ('innate', 'shiny')),
      PRIMARY KEY (game_id, kind, factor_id)
    ) STRICT, WITHOUT ROWID;
  `);
  const insertFactor = db.prepare(
    "INSERT INTO kibo_factor (id, name_ja, rarity, description_ja) VALUES (?, ?, ?, ?)",
  );
  for (const { id, name, rarity, description } of data.factors)
    insertFactor.run(id, name, rarity, description);
  const insertCandidate = db.prepare(
    "INSERT INTO kibo_factor_candidate (game_id, factor_id, kind) VALUES (?, ?, ?)",
  );
  for (const { gameId, factorId, kind } of data.candidates)
    insertCandidate.run(gameId, factorId, kind);
  db.exec("COMMIT");
}
