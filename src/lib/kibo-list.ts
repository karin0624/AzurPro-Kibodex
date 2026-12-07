import initSqlJs, { type SqlValue } from "sql.js";
import wasmUrl from "sql.js/dist/sql-wasm.wasm?url";
import { element, requireElement } from "./dom";
import { readKiboEggs, renderKiboEggs } from "./kibo-eggs";
import {
  type KiboEvolutionNode,
  type KiboEvolutionStep,
  kiboEvolution,
} from "./kibo-evolution";
import {
  hasFactorFilters,
  type KiboFactors,
  kiboFactorOptions,
  loadKiboFactors,
  sameFactorFilters,
  setupKiboFactors,
} from "./kibo-factors";
import { type KiboFilterSortKey, kiboFilterSortKeys } from "./kibo-filter-sort";
import {
  filterControls,
  kiboSelectionControls,
  setupKiboFilters,
  writeKiboFilterParams,
} from "./kibo-filters";
import { openKiboHabitat } from "./kibo-habitat";
import { type KiboHabitat, loadHabitats } from "./kibo-habitat-data";
import { kiboHeading } from "./kibo-heading";
import { readKiboJobRatings } from "./kibo-job-ratings";
import {
  type KiboRanchItem,
  loadKiboRanchItems,
  readKiboRanchItems,
  setupKiboRanch,
} from "./kibo-ranch";
import {
  emptyKiboFilters,
  type KiboFilters,
  type KiboSearchEntry,
  type KiboSkill,
  kiboFilterOptions,
  matchesKibo,
  sameFilterValues,
  sameJobRatingFilter,
  sameSkillAmounts,
  selectedJobs,
  sortedKiboJobs,
  tagOnlySkillEffects,
} from "./kibo-search";
import { setupKiboSkills } from "./kibo-skill-results";
import { compareKiboSortValues, kiboSortValue } from "./kibo-sort";

type Kibo = KiboSearchEntry & {
  sourceUrl: string;
  gameId: string;
  habitats: KiboHabitat[];
  eggs: ReturnType<typeof readKiboEggs>;
  ranchItems: ReturnType<typeof readKiboRanchItems>;
  evolutionNodes: KiboEvolutionNode[];
  evolutionSteps: KiboEvolutionStep[];
  factors?: KiboFactors;
};

const search = requireElement<HTMLInputElement>("#kibo-search");
const clear = requireElement<HTMLButtonElement>("#clear");
const retry = requireElement<HTMLButtonElement>("#retry");
const list = requireElement<HTMLUListElement>("#kibo-list");
const count = requireElement("#count");
const sortSelect = requireElement<HTMLSelectElement>("#kibo-sort");
const sortLabel = requireElement("#kibo-sort-label");
const filterSortGroup =
  requireElement<HTMLOptGroupElement>("#kibo-filter-sorts");
const message = requireElement("#message");
const template = requireElement<HTMLTemplateElement>("#kibo-card");
const portraitSources = new Map<string, string>(
  JSON.parse(list.dataset.portraitSources ?? "[]"),
);
const baseUrl = new URL(
  import.meta.env.BASE_URL.replace(/\/?$/, "/"),
  location.origin,
);
let kibos: (Kibo & ReturnType<typeof createCard>)[] | undefined;
let renderedSortOption: HTMLOptionElement | undefined;
let filters = emptyKiboFilters();
let filterRevision = 0;
let restoreFilters: ReturnType<typeof setupKiboFilters> | undefined;
let availableFilters: Parameters<typeof setupKiboFilters>[0];
const filterSorts = new Map<
  string,
  { key: KiboFilterSortKey; descending: boolean }
>();
const searchEditInterval = 500;
let lastSearchInput = -Infinity;

function portraitFor(gameId: string) {
  if (!portraitSources.has(gameId)) return;
  const image = element("img");
  image.alt = "";
  image.loading = "lazy";
  image.decoding = "async";
  image.addEventListener("error", () => image.remove(), { once: true });
  image.src = new URL(`kibo-images/${gameId}.webp`, baseUrl).href;
  return image;
}

function setPortrait(card: HTMLLIElement, { name, sourceUrl, gameId }: Kibo) {
  const label = requireElement(".portrait-label", card);
  const portraitSource = portraitSources.get(gameId);
  const articleUrl = URL.parse(portraitSource ?? sourceUrl);
  let portrait: HTMLElement;
  if (articleUrl?.protocol === "https:") {
    const link = element("a", "portrait");
    link.href = articleUrl.href;
    link.target = "_blank";
    link.rel = "noopener";
    link.setAttribute("aria-label", `${name}の詳細`);
    portrait = link;
  } else {
    portrait = element("div", "portrait");
    label.replaceChildren("画像なし");
  }
  label.replaceWith(portrait);
  portrait.append(label);

  const image = portraitFor(gameId);
  if (image) portrait.prepend(image);
}

function availability(value: boolean | null, yes: string, no: string) {
  if (value === null) return null;
  return value ? yes : no;
}

function formatJobRange(min: number, max: number) {
  return min === max ? String(min) : `${min}〜${max}`;
}

function kiboJobFacts({ jobs, jobRatings }: Kibo) {
  if (!jobRatings?.length) return jobs.join("・");
  const list = element("ul", "kibo-job-list");
  for (const job of jobs) {
    const item = element("li");
    const heading = element("div", "kibo-job-heading");
    heading.append(element("span", undefined, job));
    item.append(heading);
    const rating = jobRatings.find((entry) => entry.job === job);
    if (rating) {
      heading.append(
        element(
          "span",
          "kibo-job-rating",
          `評価 ${formatJobRange(rating.min, rating.max)}`,
        ),
      );
      if (rating.effects.length) {
        const effects = element("ul", "kibo-job-effects");
        for (const { label, min, max } of rating.effects) {
          const effect = element("li");
          effect.append(
            element("span", undefined, label),
            element(
              "span",
              "kibo-job-percent",
              `+${formatJobRange(min, max)}%`,
            ),
          );
          effects.append(effect);
        }
        item.append(effects);
      }
    }
    list.append(item);
  }
  return list;
}

function createCard(
  kibo: Kibo,
  index: number,
  habitatsComplete: boolean,
  namesById: ReadonlyMap<string, string>,
) {
  const card = requireElement<HTMLLIElement>(
    "li",
    template.content.cloneNode(true) as DocumentFragment,
  );
  const sortBadge = element("span", "kibo-sort-value");
  const sortBadgeLabel = element("span");
  const sortBadgeAmount = element("strong");
  sortBadge.hidden = true;
  sortBadge.append(sortBadgeLabel, sortBadgeAmount);
  card.prepend(kiboHeading(kibo, sortBadge));
  setPortrait(card, kibo);
  const acquisition = requireElement(".kibo-acquisition", card);
  const habitat = requireElement<HTMLButtonElement>(
    ".kibo-habitat-open",
    acquisition,
  );
  const hasHabitats = kibo.habitats.length > 0;
  const knowsHabitats = habitatsComplete && Boolean(kibo.gameId);
  if (hasHabitats) {
    habitat.hidden = false;
    habitat.setAttribute("aria-label", `${kibo.name}の生息地`);
    habitat.addEventListener("click", () =>
      openKiboHabitat(habitat, kibo, baseUrl),
    );
  } else if (knowsHabitats) {
    requireElement(".kibo-habitat-status", acquisition).hidden = false;
  }
  acquisition.hidden = !hasHabitats && !knowsHabitats && !kibo.eggs;
  renderKiboEggs(
    requireElement(".kibo-egg-section", acquisition),
    kibo.eggs,
    baseUrl,
  );
  const basic = requireElement<HTMLDetailsElement>(".kibo-basic", card);
  const facts = requireElement("dl", basic);
  for (const [label, value] of [
    ["成長段階", kibo.growthStage],
    ["職種", kiboJobFacts(kibo)],
    ["騎乗", availability(kibo.rideable, "可", "不可")],
    ["星彩", kibo.starColor ? "あり" : "なし"],
  ] as const) {
    if (!value) continue;
    const detail = element(
      "dd",
      label === "職種" ? "kibo-job-facts" : undefined,
    );
    detail.append(value);
    facts.append(element("dt", undefined, label), detail);
  }
  const evolution = kiboEvolution(
    kibo.gameId,
    kibo.evolutionNodes,
    kibo.evolutionSteps,
    namesById,
    portraitFor,
  );
  if (evolution) basic.append(evolution);
  const applyRanchFilters = setupKiboRanch(
    requireElement<HTMLDetailsElement>(".kibo-ranch", card),
    kibo.ranchItems,
  );
  const applySkillFilters = setupKiboSkills(
    requireElement<HTMLDetailsElement>(".kibo-skills", card),
    kibo,
    index,
  );
  const applyFactorFilters =
    kibo.factors &&
    setupKiboFactors(
      requireElement<HTMLDetailsElement>(".kibo-factors", card),
      kibo.factors,
      index,
    );
  let lastFilterRevision = filterRevision;
  function applyFilters(hasBasicFilters: boolean) {
    if (lastFilterRevision === filterRevision) return;
    lastFilterRevision = filterRevision;
    basic.open = hasBasicFilters;
    applyRanchFilters(filters.ranchItems.values);
    applySkillFilters(filters);
  }
  function showSortValue(value?: { label: string; amount: string }) {
    sortBadge.hidden = !value;
    if (!value) return;
    sortBadgeLabel.textContent = `${value.label} `;
    sortBadgeAmount.textContent = value.amount;
  }
  return { card, applyFilters, applyFactorFilters, showSortValue };
}

function filterKibo() {
  clear.hidden = search.value.length === 0;
  if (!kibos) return;
  const hasBasicFilters =
    filterControls.groups.some(({ key }) => filters[key].values.length > 0) ||
    Boolean(filters.jobs.ratings?.length) ||
    filterControls.fields.some(({ key }) => filters[key] !== "");
  const filterByFactors = hasFactorFilters(filters.factors);
  let matches = 0;
  for (const kibo of kibos) {
    const visible =
      matchesKibo(kibo, search.value, filters) &&
      (kibo.applyFactorFilters?.(filters.factors) ?? !filterByFactors);
    kibo.card.hidden = !visible;
    if (visible) {
      kibo.applyFilters(hasBasicFilters);
      matches++;
    }
  }
  count.textContent = `${matches}件`;
  message.hidden = matches > 0;
  message.textContent = "該当するキボはいません";
}

function sortKibo() {
  if (!kibos) return;
  const option = sortSelect.selectedOptions[0];
  if (option === renderedSortOption) return;
  sortLabel.textContent = option.label;
  const filterSort = filterSorts.get(option.value);
  const ordered = kibos.map((kibo) => {
    const value = filterSort
      ? filterSort.key.valueFor(kibo)
      : kiboSortValue(kibo, option.value);
    kibo.showSortValue(
      filterSort && typeof value === "number"
        ? {
            label: filterSort.key.label,
            amount: filterSort.key.formatValue(value),
          }
        : undefined,
    );
    return { card: kibo.card, value };
  });
  if (option.value !== "number") {
    ordered.sort((a, b) =>
      compareKiboSortValues(a.value, b.value, filterSort?.descending),
    );
  }
  let nextCard = list.firstElementChild;
  for (const { card } of ordered) {
    if (card !== nextCard) list.insertBefore(card, nextCard);
    nextCard = card.nextElementSibling;
  }
  renderedSortOption = option;
}

function updateSortOptions(order: string) {
  filterSorts.clear();
  const options = kiboFilterSortKeys(filters, availableFilters).flatMap((key) =>
    [true, false].map((descending) => {
      const id = `${descending ? "desc" : "asc"}:${key.id}`;
      filterSorts.set(id, { key, descending });
      return new Option(
        `${key.label}（${descending ? "高い順" : "低い順"}）`,
        id,
      );
    }),
  );
  filterSortGroup.replaceChildren(...options);
  filterSortGroup.hidden = options.length === 0;
  sortSelect.value = order;
  if (!sortSelect.value) sortSelect.value = "number";
  sortKibo();
}

function criteriaChanged(next: KiboFilters) {
  const ratings = next.jobs.ratings ?? [];
  const previousRatings = filters.jobs.ratings ?? [];
  return (
    ratings.length !== previousRatings.length ||
    ratings.some(
      (rating, index) => !sameJobRatingFilter(rating, previousRatings[index]),
    ) ||
    (ratings.length > 0 &&
      next.jobs.mode !== filters.jobs.mode &&
      selectedJobs(next.jobs).length > 1) ||
    filterControls.skills.some(({ key }) => {
      const previous = filters[key];
      const selection = next[key];
      const amounts = selection.amounts ?? [];
      return (
        !sameSkillAmounts(previous.amounts, amounts) ||
        (amounts.length > 0 &&
          selection.mode !== previous.mode &&
          tagOnlySkillEffects(selection).length + amounts.length > 1)
      );
    }) ||
    kiboSelectionControls.some(({ key }) => {
      const previous = filters[key];
      const criterion = next[key];
      return (
        !sameFilterValues(previous.values, criterion.values) ||
        (criterion.values.length > 1 && previous.mode !== criterion.mode)
      );
    }) ||
    filterControls.fields.some(({ key }) => next[key] !== filters[key]) ||
    (next.growthStage !== "" &&
      next.growthStageComparison !== filters.growthStageComparison)
  );
}

function updateFilters(next: KiboFilters, order = sortSelect.value) {
  if (criteriaChanged(next)) filterRevision++;
  filters = sameFactorFilters(filters.factors, next.factors)
    ? { ...next, factors: filters.factors }
    : next;
  updateSortOptions(order);
  filterKibo();
}

function updateSearchUrl(
  update: (params: URLSearchParams) => void,
  replace = false,
) {
  const url = new URL(location.href);
  const previous = url.searchParams.toString();
  update(url.searchParams);
  if (url.searchParams.toString() === previous) return false;
  if (replace) history.replaceState(null, "", url);
  else history.pushState(null, "", url);
  return true;
}

function endSearchEdit() {
  lastSearchInput = -Infinity;
}

function writeSortParam(params: URLSearchParams) {
  if (sortSelect.value === "number") params.delete("sort");
  else params.set("sort", sortSelect.value);
}

function updateKiboSearch(replace = false) {
  filterKibo();
  return updateSearchUrl((params) => {
    if (search.value) params.set("q", search.value);
    else params.delete("q");
  }, replace);
}

function recordSearchInput() {
  const now = performance.now();
  if (updateKiboSearch(now - lastSearchInput < searchEditInterval)) {
    lastSearchInput = now;
  }
}

function restoreSearchUrl() {
  endSearchEdit();
  const params = new URLSearchParams(location.search);
  search.value = params.get("q") ?? "";
  if (restoreFilters)
    updateFilters(restoreFilters(params), params.get("sort") ?? "number");
  else filterKibo();
}

function readSkills(value: SqlValue): KiboSkill[] {
  const skills: KiboSkill[] = JSON.parse(String(value ?? "[]"));
  for (const { titleJa, variants } of skills) {
    if (
      !titleJa?.trim() ||
      !variants.length ||
      variants.some(
        ({ levels }) =>
          !levels.length ||
          levels.some(({ description }) => !description?.trim()),
      )
    )
      throw new Error("スキルの日本語名または説明がありません");
  }
  return skills;
}

function kiboFromRow(
  [
    number,
    nameJa,
    elements,
    type,
    sourceUrl,
    growthStage,
    jobs,
    labor,
    rideable,
    starColor,
    battleSkills,
    fightSkills,
    gameId,
    evolutionNodes,
    evolutionSteps,
    eggs,
    ranch,
  ]: SqlValue[],
  habitats: Map<string, KiboHabitat[]>,
  factors: Map<string, KiboFactors>,
  ranchItems: ReadonlyMap<string, KiboRanchItem>,
): Kibo {
  if (typeof nameJa !== "string" || !nameJa) {
    throw new Error("キボの日本語名がありません");
  }
  if (starColor !== 0 && starColor !== 1) {
    throw new Error(`${nameJa}の星彩データが不正です`);
  }
  const id = typeof gameId === "string" ? gameId.trim() : "";
  return {
    number: String(number ?? ""),
    name: nameJa,
    elements: JSON.parse(String(elements)),
    type: type === null ? null : String(type),
    sourceUrl: String(sourceUrl ?? ""),
    growthStage: growthStage === null ? null : String(growthStage),
    jobs: sortedKiboJobs(JSON.parse(String(jobs))),
    jobRatings: readKiboJobRatings(JSON.parse(String(labor ?? "[]"))),
    rideable: rideable === null ? null : rideable === 1,
    starColor: starColor === 1,
    battleSkills: readSkills(battleSkills),
    fightSkills: readSkills(fightSkills),
    gameId: id,
    habitats: habitats.get(id) ?? [],
    eggs: readKiboEggs(eggs),
    ranchItems: readKiboRanchItems(ranch, ranchItems),
    evolutionNodes: JSON.parse(String(evolutionNodes ?? "[]")),
    evolutionSteps: JSON.parse(String(evolutionSteps ?? "[]")),
    factors: factors.get(id),
  };
}

async function loadKibo() {
  message.hidden = false;
  message.textContent = "読み込み中…";
  count.textContent = "";
  retry.hidden = true;
  try {
    const [SQL, data] = await Promise.all([
      initSqlJs({ locateFile: () => wasmUrl }),
      fetch(new URL("kibo.sqlite", baseUrl), { cache: "no-cache" }).then(
        (response) => {
          if (!response.ok) throw new Error(String(response.status));
          return response.arrayBuffer();
        },
      ),
    ]);
    const db = new SQL.Database(new Uint8Array(data));
    let ranchItems: ReadonlyMap<string, KiboRanchItem>;
    try {
      const [result] = db.exec(
        `SELECT number, name_ja, elements, type, source_url,
          growth_stage, jobs, json_extract(facts_json, '$.labor'), rideable, star_color,
          json_extract(facts_json, '$.battle'), json_extract(facts_json, '$.duel'), game_id,
          json_extract(facts_json, '$.evolution'), json_extract(facts_json, '$.evolutionSteps'),
          json_extract(facts_json, '$.eggs'), json_extract(facts_json, '$.ranch')
          FROM kibo ORDER BY number IS NULL, number, name_ja`,
      );
      const { byKibo, complete } = loadHabitats(db);
      const factors = loadKiboFactors(db);
      ranchItems = loadKiboRanchItems(db);
      const entries = (result?.values ?? []).map((row) =>
        kiboFromRow(row, byKibo, factors, ranchItems),
      );
      const namesById = new Map(
        entries.map(({ gameId, name }) => [gameId, name]),
      );
      kibos = entries.map((kibo, index) => ({
        ...kibo,
        ...createCard(kibo, index, complete, namesById),
      }));
    } finally {
      db.close();
    }
    list.replaceChildren(...kibos.map(({ card }) => card));
    availableFilters = {
      ...kiboFilterOptions(kibos),
      factors: kiboFactorOptions(kibos.map(({ factors }) => factors)),
      ranchItems,
    };
    restoreFilters = setupKiboFilters(availableFilters, (next) => {
      endSearchEdit();
      updateFilters(next);
      updateSearchUrl((params) => {
        writeKiboFilterParams(params, next);
        writeSortParam(params);
      });
    });
    restoreSearchUrl();
    sortSelect.disabled = false;
  } catch {
    message.textContent = "図鑑を読み込めませんでした";
    retry.hidden = false;
  }
}

search.addEventListener("input", (event) => {
  if (event instanceof InputEvent && event.isComposing) filterKibo();
  else recordSearchInput();
});
search.addEventListener("compositionend", recordSearchInput);
search.addEventListener("blur", endSearchEdit);
search.addEventListener("keydown", (event) => {
  if (event.key === "Enter" && !event.isComposing) endSearchEdit();
});
clear.addEventListener("click", () => {
  endSearchEdit();
  search.value = "";
  updateKiboSearch();
  search.focus();
});
sortSelect.addEventListener("change", () => {
  endSearchEdit();
  sortKibo();
  updateSearchUrl(writeSortParam);
});
retry.addEventListener("click", () => location.reload());
window.addEventListener("popstate", restoreSearchUrl);
restoreSearchUrl();
void loadKibo();
