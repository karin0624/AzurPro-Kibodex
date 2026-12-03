import type { Database } from "sql.js";
import { element } from "./dom";
import { setupKiboCardTabs } from "./kibo-card-tabs";

type KiboFactor = {
  name: string;
  rarity: number;
  description: string;
};

export type KiboFactors = {
  innate: KiboFactor[];
  shiny: KiboFactor[];
};

export function loadKiboFactors(db: Database) {
  const byKibo = new Map<string, KiboFactors>();
  const [schema] = db.exec(
    `SELECT count(*) FROM sqlite_schema WHERE type = 'table'
     AND name IN ('kibo_factor', 'kibo_factor_candidate')`,
  );
  if (schema.values[0][0] !== 2) return byKibo;

  const [result] = db.exec(
    `SELECT candidate.game_id, candidate.kind, factor.name_ja,
            factor.rarity, factor.description_ja
     FROM kibo_factor_candidate AS candidate
     JOIN kibo_factor AS factor ON factor.id = candidate.factor_id
     ORDER BY candidate.game_id, candidate.kind, factor.rarity DESC, factor.id`,
  );
  for (const [gameId, kind, name, rarity, description] of result?.values ??
    []) {
    if (
      typeof gameId !== "string" ||
      (kind !== "innate" && kind !== "shiny") ||
      typeof name !== "string" ||
      typeof rarity !== "number" ||
      typeof description !== "string"
    ) {
      throw new Error("因子データが不正です");
    }
    const factors = byKibo.get(gameId) ?? { innate: [], shiny: [] };
    factors[kind].push({ name, rarity, description });
    byKibo.set(gameId, factors);
  }
  return byKibo;
}

function factorRow({ name, rarity, description }: KiboFactor) {
  const row = element("li");
  const details = element("details");
  const summary = element("summary", "kibo-factor-toggle", name);
  const rank = element("span", "kibo-factor-rarity");
  rank.append(element("span", "sr-only", "レアリティ "), String(rarity));
  summary.append(" ", rank);
  details.append(summary, element("p", "kibo-factor-effect", description));
  row.append(details);
  return row;
}

export function setupKiboFactors(
  details: HTMLDetailsElement,
  factors: KiboFactors,
  index: number,
) {
  const lists = [factors.innate, factors.shiny];
  const emptyMessages = ["先天因子なし", "輝く因子なし"];
  setupKiboCardTabs(details, `kibo-${index}-factor`, (panel, selected) => {
    const factors = lists[selected];
    if (!factors.length) {
      panel.append(element("p", "kibo-factor-empty", emptyMessages[selected]));
      return;
    }
    const rows = element("ul", "kibo-factor-rows");
    rows.append(...factors.map(factorRow));
    panel.append(rows);
  });
  details.hidden = false;
}
