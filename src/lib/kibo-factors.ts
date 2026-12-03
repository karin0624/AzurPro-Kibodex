import type { Database } from "sql.js";
import { element } from "./dom";
import { normalizeSearchText } from "./kibo";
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
  let query = "";
  let shown = lists;
  const { panels, selectTab } = setupKiboCardTabs(
    details,
    `kibo-${index}-factor`,
    (panel, selected) => {
      const matches = shown[selected];
      if (!matches.length) {
        const message = lists[selected].length
          ? "該当する因子はありません"
          : emptyMessages[selected];
        panel.append(element("p", "kibo-factor-empty", message));
        return;
      }
      const rows = element("ul", "kibo-factor-rows");
      rows.append(...matches.map(factorRow));
      panel.append(rows);
    },
  );
  details.hidden = false;

  return function applyFactorFilter(nextQuery: string) {
    if (nextQuery !== query) {
      query = nextQuery;
      shown = query
        ? lists.map((list) =>
            list.filter(
              ({ name, description }) =>
                normalizeSearchText(name).includes(query) ||
                normalizeSearchText(description).includes(query),
            ),
          )
        : lists;
      const firstMatch = query ? shown.findIndex((list) => list.length) : -1;
      for (const panel of panels) panel.replaceChildren();
      details.open = firstMatch >= 0;
      selectTab(Math.max(0, firstMatch));
    }
    return !query || shown.some((list) => list.length > 0);
  };
}
