import type { DatabaseSync } from "node:sqlite";
import { kiboNumberCharacters, normalizeKiboName } from "../src/lib/kibo.ts";

const whitespace =
  "char(9,10,11,12,13,32,133,160,5760,8192,8193,8194,8195,8196,8197,8198,8199,8200,8201,8202,8232,8233,8239,8287,12288,65279)";

function hasText(column: string) {
  return `trim(${column}, ${whitespace}) <> ''`;
}

export function nonBlankText(column: string) {
  return `${column} TEXT CHECK (${hasText(column)})`;
}

const jsonColumns: Record<string, readonly string[]> = {
  kibo: ["elements", "jobs", "facts_json"],
  kibo_habitat: [],
  kibo_factor: [],
  kibo_factor_candidate: [],
};

export function validateDatabaseText(db: DatabaseSync) {
  for (const [table, jsonFields] of Object.entries(jsonColumns)) {
    const key = table === "kibo_factor" ? "id" : "game_id";
    for (const { name, type } of db
      .prepare(`PRAGMA table_info(${table})`)
      .all()) {
      if (type !== "TEXT") continue;
      const column = String(name);
      const blank = db
        .prepare(
          `SELECT ${key} FROM ${table} WHERE NOT (${hasText(column)}) LIMIT 1`,
        )
        .get();
      if (blank)
        throw new Error(
          `${table}.${column} に空白の文字列があります（${key} ${blank[key]}）。`,
        );
      if (
        table === "kibo" &&
        (column === "name_ja" || column === "name_zh_cn")
      ) {
        for (const { game_id, name } of db
          .prepare(`SELECT game_id, ${column} AS name FROM kibo`)
          .iterate()) {
          if (
            typeof name === "string" &&
            normalizeKiboName(name).search(kiboNumberCharacters) !== -1
          )
            throw new Error(
              `kibo.${column} のキボ名は検索用に正規化すると英数字を含みます（ゲームID ${game_id}、名前 ${JSON.stringify(name)}）。`,
            );
        }
      }
      if (!jsonFields.includes(column)) continue;
      const blankJson = db
        .prepare(`
        SELECT game_id, fullkey FROM ${table}, json_tree(${table}.${column})
        WHERE (json_tree.type = 'text' AND NOT (${hasText("json_tree.atom")}))
           OR (typeof(json_tree.key) = 'text' AND NOT (${hasText("json_tree.key")}))
        LIMIT 1
      `)
        .get();
      if (blankJson)
        throw new Error(
          `${table}.${column} ${blankJson.fullkey} に空白の文字列があります（ゲームID ${blankJson.game_id}）。`,
        );
    }
  }
}
