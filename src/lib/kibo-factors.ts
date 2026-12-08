import type { Database } from "sql.js";
import { element, requireKiboIcon } from "./dom";
import { setupKiboCardTabs } from "./kibo-card-tabs";
import { sameFilterValues } from "./kibo-search";

export const factorKinds = ["innate", "shiny"] as const;
export type KiboFactorKind = (typeof factorKinds)[number];
export const factorKindLabels = {
  innate: "先天因子",
  shiny: "輝く因子",
} as const;
export const factorRanks = [
  { rarity: 5, label: "卓越" },
  { rarity: 4, label: "優良" },
  { rarity: 3, label: "普通" },
] as const;
export const factorComparisons = ["以上", "一致", "以下"] as const;
type FactorComparison = (typeof factorComparisons)[number];
export const defaultFactorComparison = "一致";

type KiboFactor = {
  name: string;
  family: string;
  rarity: number;
  description: string;
};

export type KiboFactors = Record<KiboFactorKind, KiboFactor[]>;

type KiboFactorOption = {
  name: string;
  description: string;
  ranked: boolean;
};
export type KiboFactorOptions = Record<KiboFactorKind, KiboFactorOption[]>;

export type KiboFactorFilter = {
  name: string;
  rank?: { rarity: number; comparison: FactorComparison };
};
export type KiboFactorFilters = Record<KiboFactorKind, KiboFactorFilter[]>;
type FactorRank = NonNullable<KiboFactorFilter["rank"]>;

const factorParams = { innate: "innateFactor", shiny: "shinyFactor" } as const;

export function formatFactorRarity(rarity: number) {
  return (
    factorRanks.find((rank) => rank.rarity === rarity)?.label ?? String(rarity)
  );
}

export function formatFactorRank({ rarity, comparison }: FactorRank) {
  return `${formatFactorRarity(rarity)}${comparison === "一致" ? "に一致" : comparison}`;
}

export function hasFactorFilters(filters: KiboFactorFilters) {
  return filters.innate.length > 0 || filters.shiny.length > 0;
}

export function sameFactorCriterion(a: KiboFactorFilter, b: KiboFactorFilter) {
  return (
    a.name === b.name &&
    a.rank?.rarity === b.rank?.rarity &&
    a.rank?.comparison === b.rank?.comparison
  );
}

export function sameFactorFilters(a: KiboFactorFilters, b: KiboFactorFilters) {
  return factorKinds.every((kind) => {
    const previous = a[kind];
    const next = b[kind];
    return (
      previous.length === next.length &&
      previous.every((filter, index) =>
        sameFactorCriterion(filter, next[index]),
      )
    );
  });
}

export function writeFactorParams(
  params: URLSearchParams,
  filters: KiboFactorFilters,
) {
  params.delete("factorQuery");
  for (const kind of factorKinds) {
    const key = factorParams[kind];
    const values = filters[kind].map(({ name, rank }) =>
      rank ? JSON.stringify([name, rank.rarity, rank.comparison]) : name,
    );
    if (sameFilterValues(params.getAll(key), values)) continue;
    params.delete(key);
    for (const value of values) params.append(key, value);
  }
}

export function readFactorParams(
  params: URLSearchParams,
  options: KiboFactorOptions,
): KiboFactorFilters {
  const filters: KiboFactorFilters = { innate: [], shiny: [] };
  for (const kind of factorKinds) {
    const available = new Map(
      options[kind].map((option) => [option.name, option]),
    );
    const selected = new Map<string, KiboFactorFilter>();
    for (const value of params.getAll(factorParams[kind])) {
      if (available.has(value)) {
        selected.set(value, { name: value });
        continue;
      }
      if (kind !== "innate") continue;
      let decoded: unknown;
      try {
        decoded = JSON.parse(value);
      } catch {
        continue;
      }
      if (!Array.isArray(decoded) || decoded.length !== 3) continue;
      const [name, rawRarity, rawComparison] = decoded;
      const rank = factorRanks.find(({ rarity }) => rarity === rawRarity);
      const comparison = factorComparisons.find(
        (value) => value === rawComparison,
      );
      if (available.get(name)?.ranked && rank && comparison) {
        selected.set(name, { name, rank: { rarity: rank.rarity, comparison } });
      }
    }
    filters[kind] = [...selected.values()];
  }
  return filters;
}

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
    const family =
      kind === "innate" ? name.replace(/・(?:卓越|優良|普通)$/u, "") : name;
    factors[kind].push({ name, family, rarity, description });
    byKibo.set(gameId, factors);
  }
  return byKibo;
}

export function kiboFactorOptions(kibos: (KiboFactors | undefined)[]) {
  const options: KiboFactorOptions = { innate: [], shiny: [] };
  for (const kind of factorKinds) {
    const distinct = new Map<string, KiboFactor>();
    for (const kibo of kibos) {
      for (const factor of kibo?.[kind] ?? [])
        distinct.set(factor.name, factor);
    }
    const byFamily = Map.groupBy(distinct.values(), ({ family }) => family);
    options[kind] = Array.from(byFamily, ([name, factors]) => ({
      name,
      ranked: factors.some((factor) => factor.name !== name),
      description: factors
        .toSorted((a, b) => b.rarity - a.rarity)
        .map((factor) =>
          factor.name === name
            ? factor.description
            : `${factor.name.slice(name.length + 1)}：${factor.description}`,
        )
        .join("\n"),
    })).sort((a, b) => a.name.localeCompare(b.name, "ja"));
  }
  return options;
}

function matchesRank(rarity: number, rank: FactorRank) {
  if (rank.comparison === "以上") return rarity >= rank.rarity;
  if (rank.comparison === "以下") return rarity <= rank.rarity;
  return rarity === rank.rarity;
}

function highestFactorRanks(list: KiboFactor[]) {
  const highest = new Map<string, number>();
  for (const { family, rarity } of list) {
    highest.set(family, Math.max(rarity, highest.get(family) ?? rarity));
  }
  return highest;
}

export function matchingFactorRank(
  list: KiboFactor[],
  { name, rank }: KiboFactorFilter,
) {
  const rarity = highestFactorRanks(list).get(name);
  return rarity !== undefined && (!rank || matchesRank(rarity, rank))
    ? rarity
    : undefined;
}

function filterFactors(list: KiboFactor[], filters: KiboFactorFilter[]) {
  if (!filters.length) return list;
  const highest = highestFactorRanks(list);
  const selections = new Map(filters.map((filter) => [filter.name, filter]));
  return list.filter(({ family, rarity }) => {
    const filter = selections.get(family);
    return (
      filter &&
      (!filter.rank ||
        (matchesRank(highest.get(family) ?? rarity, filter.rank) &&
          matchesRank(rarity, filter.rank)))
    );
  });
}

function factorRow({ name, rarity, description }: KiboFactor) {
  const row = element("li");
  const details = element("details");
  const summary = element("summary", "kibo-detail-toggle icon-label");
  summary.append(requireKiboIcon("disclosure"));
  const rank = element("span", "kibo-factor-rarity");
  rank.append(element("span", "sr-only", "レアリティ "), String(rarity));
  summary.append(element("span", undefined, name), " ", rank);
  details.append(summary, element("p", "kibo-factor-effect", description));
  row.append(details);
  return row;
}

export function setupKiboFactors(
  details: HTMLDetailsElement,
  factors: KiboFactors,
  index: number,
) {
  const shown = { ...factors };
  let previous: KiboFactorFilters | undefined;
  let matches = true;
  const { panels, selectTab } = setupKiboCardTabs(
    details,
    `kibo-${index}-factor`,
    (panel, selected) => {
      const kind = factorKinds[selected];
      const visible = shown[kind];
      if (!visible.length) {
        const message = factors[kind].length
          ? "該当する因子はありません"
          : `${factorKindLabels[kind]}なし`;
        panel.append(element("p", "kibo-tab-empty", message));
        return;
      }
      const rows = element("ul", "kibo-factor-rows");
      rows.append(...visible.map(factorRow));
      panel.append(rows);
    },
  );
  details.hidden = false;

  return function applyFactorFilters(filters: KiboFactorFilters) {
    if (previous === filters) return matches;
    const active = hasFactorFilters(filters);
    if (!previous && !active) {
      previous = filters;
      return true;
    }
    previous = filters;
    for (const [index, kind] of factorKinds.entries()) {
      const visible = filterFactors(factors[kind], filters[kind]);
      if (visible !== shown[kind]) panels[index].replaceChildren();
      shown[kind] = visible;
    }
    matches = factorKinds.every(
      (kind) => !filters[kind].length || shown[kind].length > 0,
    );
    details.open = active && matches;
    selectTab(filters.innate.length || !filters.shiny.length ? 0 : 1);
    return matches;
  };
}
