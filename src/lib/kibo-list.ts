import initSqlJs, { type SqlValue } from "sql.js";
import wasmUrl from "sql.js/dist/sql-wasm.wasm?url";
import { element, requireElement } from "./dom";
import { formatKiboNumber } from "./kibo";
import { filterControls, setupKiboFilters } from "./kibo-filters";
import { openKiboHabitat } from "./kibo-habitat";
import { type KiboHabitat, loadHabitats } from "./kibo-habitat-data";
import { type KiboHeading, kiboHeading } from "./kibo-heading";
import {
  emptyKiboFilters,
  type KiboFilters,
  type KiboSearchEntry,
  kiboFilterOptions,
  matchesKibo,
  sameFilterValues,
  sortedKiboJobs,
} from "./kibo-search";
import { setupKiboSkills } from "./kibo-skill-results";

type Kibo = KiboSearchEntry &
  KiboHeading & {
    imageUrl: string;
    sourceUrl: string;
    gameId: string;
    habitats: KiboHabitat[];
  };

const search = requireElement<HTMLInputElement>("#kibo-search");
const clear = requireElement<HTMLButtonElement>("#clear");
const retry = requireElement<HTMLButtonElement>("#retry");
const list = requireElement<HTMLUListElement>("#kibo-list");
const count = requireElement("#count");
const message = requireElement("#message");
const template = requireElement<HTMLTemplateElement>("#kibo-card");
const baseUrl = new URL(
  import.meta.env.BASE_URL.replace(/\/?$/, "/"),
  location.origin,
);
let kibos: (Kibo & ReturnType<typeof createCard>)[] | undefined;
let filters = emptyKiboFilters();
let filterRevision = 0;

function setPortrait(
  card: HTMLLIElement,
  { number, name, language, sourceUrl, imageUrl }: Kibo,
) {
  const label = requireElement(".portrait-label", card);
  const articleUrl = URL.parse(sourceUrl);
  let portrait: HTMLElement;
  if (articleUrl?.protocol === "https:") {
    const link = element("a", "portrait");
    const prefix =
      language === "ja"
        ? `${name}の`
        : number
          ? `${formatKiboNumber(number)} の`
          : "";
    link.href = articleUrl.href;
    link.setAttribute("aria-label", `${prefix}画像を出典で見る`);
    portrait = link;
  } else {
    portrait = element("div", "portrait");
    label.replaceChildren("画像なし");
  }
  label.replaceWith(portrait);
  portrait.append(label);
  if (language === "zh-CN") {
    const silhouette = element("span", "kibo-silhouette");
    silhouette.setAttribute("aria-hidden", "true");
    label.querySelector("svg")?.remove();
    label.prepend(silhouette);
  }

  const portraitUrl = imageUrl && URL.parse(imageUrl, baseUrl);
  if (
    portraitUrl &&
    (portraitUrl.protocol === "https:" ||
      portraitUrl.origin === location.origin)
  ) {
    const image = element("img");
    image.alt = "";
    image.loading = "lazy";
    image.decoding = "async";
    image.addEventListener("error", () => image.remove(), { once: true });
    portrait.prepend(image);
    image.src = portraitUrl.href;
  }
}

function availability(value: boolean | null, yes: string, no: string) {
  return value === null ? "未確認" : value ? yes : no;
}

function createCard(kibo: Kibo, index: number, habitatsComplete: boolean) {
  const card = requireElement<HTMLLIElement>(
    "li",
    template.content.cloneNode(true) as DocumentFragment,
  );
  card.prepend(kiboHeading(kibo));
  setPortrait(card, kibo);
  const habitat = requireElement<HTMLButtonElement>(".kibo-habitat-open", card);
  if (kibo.habitats.length) {
    habitat.hidden = false;
    habitat.setAttribute("aria-label", `${kibo.name}の生息地`);
    habitat.addEventListener("click", () =>
      openKiboHabitat(habitat, kibo, baseUrl),
    );
  } else {
    const status = requireElement(".kibo-habitat-status", card);
    requireElement("span", status).textContent =
      habitatsComplete && kibo.gameId ? "生息地の掲載なし" : "生息地は未確認";
    status.hidden = false;
  }
  const basic = requireElement<HTMLDetailsElement>(".kibo-basic", card);
  const facts = requireElement("dl", basic);
  for (const [label, value] of [
    ["成長段階", kibo.growthStage ?? "未確認"],
    ["職種", kibo.jobs.join("・") || "未確認"],
    ["騎乗", availability(kibo.rideable, "可", "不可")],
    ["星彩", availability(kibo.starColor, "あり", "なし")],
  ]) {
    facts.append(
      element("dt", undefined, label),
      element("dd", undefined, value),
    );
  }
  const applySkillFilters = setupKiboSkills(
    requireElement<HTMLDetailsElement>(".kibo-skills", card),
    kibo,
    index,
  );
  let lastFilterRevision = filterRevision;
  function applyFilters(hasBasicFilters: boolean) {
    if (lastFilterRevision === filterRevision) return;
    lastFilterRevision = filterRevision;
    basic.open = hasBasicFilters;
    applySkillFilters(filters);
  }
  return { card, applyFilters };
}

function filterKibo() {
  clear.hidden = search.value.length === 0;
  if (!kibos) return;
  const hasBasicFilters =
    filterControls.groups.some(({ key }) => filters[key].values.length > 0) ||
    filterControls.fields.some(({ key }) => filters[key] !== "");
  let matches = 0;
  for (const kibo of kibos) {
    const visible = matchesKibo(kibo, search.value, filters);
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

function criteriaChanged(next: KiboFilters) {
  return (
    [...filterControls.groups, ...filterControls.skills].some(({ key }) => {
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

function kiboFromRow(
  [
    number,
    nameJa,
    nameZhCn,
    elements,
    type,
    imageUrl,
    sourceUrl,
    growthStage,
    jobs,
    rideable,
    starColor,
    battleSkills,
    fightSkills,
    gameId,
  ]: SqlValue[],
  habitats: Map<string, KiboHabitat[]>,
): Kibo {
  const names = [nameJa, nameZhCn].filter(
    (name): name is string => typeof name === "string",
  );
  const [name] = names;
  if (!name) throw new Error("キボの名前がありません");
  const id = typeof gameId === "string" ? gameId.trim() : "";
  return {
    number: String(number ?? ""),
    names,
    name: nameJa === null ? `${name}?` : name,
    language: nameJa === null ? "zh-CN" : "ja",
    elements: JSON.parse(String(elements)),
    type: type === null ? null : String(type),
    imageUrl: String(imageUrl ?? ""),
    sourceUrl: String(sourceUrl ?? ""),
    growthStage: growthStage === null ? null : String(growthStage),
    jobs: sortedKiboJobs(JSON.parse(String(jobs))),
    rideable: rideable === null ? null : rideable === 1,
    starColor: starColor === null ? null : starColor === 1,
    battleSkills: JSON.parse(String(battleSkills ?? "[]")),
    fightSkills: JSON.parse(String(fightSkills ?? "[]")),
    gameId: id,
    habitats: habitats.get(id) ?? [],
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
    try {
      const [result] = db.exec(
        `SELECT number, name_ja, name_zh_cn, elements, type, image_url, source_url,
          growth_stage, jobs, rideable, star_color,
          json_extract(facts_json, '$.battle'), json_extract(facts_json, '$.duel'), game_id
          FROM kibo ORDER BY number IS NULL, number, COALESCE(name_ja, name_zh_cn)`,
      );
      const { byKibo, complete } = loadHabitats(db);
      kibos = (result?.values ?? [])
        .map((row) => kiboFromRow(row, byKibo))
        .map((kibo, index) => ({
          ...kibo,
          ...createCard(kibo, index, complete),
        }));
    } finally {
      db.close();
    }
    list.replaceChildren(...kibos.map(({ card }) => card));
    setupKiboFilters(kiboFilterOptions(kibos), (next) => {
      if (criteriaChanged(next)) filterRevision++;
      filters = next;
      filterKibo();
    });
    filterKibo();
  } catch {
    message.textContent = "図鑑を読み込めませんでした";
    retry.hidden = false;
  }
}

search.addEventListener("input", filterKibo);
clear.addEventListener("click", () => {
  search.value = "";
  filterKibo();
  search.focus();
});
retry.addEventListener("click", () => location.reload());
void loadKibo();
