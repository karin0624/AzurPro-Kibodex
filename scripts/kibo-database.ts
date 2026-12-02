import type { DatabaseSync } from "node:sqlite";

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
};

export function validateDatabaseText(db: DatabaseSync) {
  for (const [table, jsonFields] of Object.entries(jsonColumns)) {
    for (const { name, type } of db
      .prepare(`PRAGMA table_info(${table})`)
      .all()) {
      if (type !== "TEXT") continue;
      const column = String(name);
      const blank = db
        .prepare(
          `SELECT game_id FROM ${table} WHERE NOT (${hasText(column)}) LIMIT 1`,
        )
        .get();
      if (blank)
        throw new Error(
          `${table}.${column} に空白の文字列があります（ゲームID ${blank.game_id}）。`,
        );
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
