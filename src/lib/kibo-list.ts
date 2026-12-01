import initSqlJs, { type SqlValue } from "sql.js";
import wasmUrl from "sql.js/dist/sql-wasm.wasm?url";
import { setupKiboFilters } from "./kibo-filters";
import {
  emptyKiboFilters,
  type KiboSearchEntry,
  kiboFilterOptions,
  matchesKibo,
  matchingKiboSkills,
} from "./kibo-search";
import { renderKiboSkillResults } from "./kibo-skill-results";

type Kibo = KiboSearchEntry & {
  number: string;
  name: string;
  language: "ja" | "zh-CN";
  imageUrl: string;
  sourceUrl: string;
  starColorBasis: SqlValue;
};

function requireElement<T extends HTMLElement = HTMLElement>(
  selector: string,
  root: ParentNode = document,
) {
  const element = root.querySelector<T>(selector);
  if (!element) throw new Error(`要素が見つかりません: ${selector}`);
  return element;
}

const search = requireElement<HTMLInputElement>("#kibo-search");
const clear = requireElement<HTMLButtonElement>("#clear");
const retry = requireElement<HTMLButtonElement>("#retry");
const list = requireElement<HTMLUListElement>("#kibo-list");
const count = requireElement("#count");
const starColorNote = requireElement("#star-color-note");
const message = requireElement("#message");
const template = requireElement<HTMLTemplateElement>("#kibo-card");
const sourceTemplate = requireElement<HTMLTemplateElement>("#portrait-source");
const icons = new Map(
  Array.from(
    document.querySelectorAll<HTMLTemplateElement>("template[data-icon]"),
    (icon) => [icon.dataset.icon, icon],
  ),
);
const baseUrl = new URL(
  import.meta.env.BASE_URL.replace(/\/?$/, "/"),
  location.origin,
);
let kibos: (Kibo & { card: HTMLLIElement })[] | undefined;
let filters = emptyKiboFilters();

function trait(name: string, label: string) {
  const chip = document.createElement("span");
  chip.className = "chip";
  chip.dataset.trait = name;
  const caption = document.createElement("span");
  caption.className = "sr-only";
  caption.textContent = label;
  chip.append(caption);
  const icon = icons.get(name) ?? icons.get("未確認");
  if (icon) chip.append(icon.content.cloneNode(true));
  chip.append(name);
  return chip;
}

function createCard({
  number,
  name,
  language,
  elements,
  type,
  imageUrl,
  sourceUrl,
}: Kibo) {
  const card = requireElement<HTMLLIElement>(
    "li",
    template.content.cloneNode(true) as DocumentFragment,
  );
  const heading = requireElement("h2", card);
  requireElement(".number", card).textContent = number;
  heading.textContent = name;
  if (language === "zh-CN") {
    heading.lang = "zh-CN";
    const silhouette = document.createElement("div");
    silhouette.className = "kibo-silhouette";
    silhouette.setAttribute("aria-hidden", "true");
    requireElement(".portrait", card).replaceWith(silhouette);
    requireElement(".traits", card).remove();
    return card;
  }
  const image = requireElement<HTMLImageElement>("img", card);
  const articleUrl = URL.parse(sourceUrl);
  if (articleUrl?.protocol === "https:") {
    const source = document.createElement("a");
    source.className = "portrait-source";
    source.append(sourceTemplate.content.cloneNode(true));
    source.href = articleUrl.href;
    source.setAttribute("aria-label", `${name}の画像を出典で見る`);
    requireElement(".missing-label", card).replaceWith(source);
  }
  function showMissingImage() {
    image.hidden = true;
    requireElement(".no-image", card).hidden = false;
  }
  image.addEventListener("error", showMissingImage, { once: true });
  const portraitUrl = imageUrl && URL.parse(imageUrl, baseUrl);
  if (
    portraitUrl &&
    (portraitUrl.protocol === "https:" ||
      portraitUrl.origin === location.origin)
  ) {
    image.src = portraitUrl.href;
  } else {
    showMissingImage();
  }
  requireElement(".elements", card).append(
    ...elements.map((element) => trait(element, "属性 ")),
  );
  requireElement(".kibo-type", card).append(trait(type || "未確認", "タイプ "));
  return card;
}

function filterKibo() {
  clear.hidden = search.value.length === 0;
  if (!kibos) return;
  const matches = kibos.filter((kibo) =>
    matchesKibo(kibo, search.value, filters),
  );
  if (
    filters.battleEffects.values.length ||
    filters.fightEffects.values.length
  ) {
    renderKiboSkillResults(
      list,
      matches.map((kibo) => ({
        number: kibo.number,
        name: kibo.name,
        language: kibo.language,
        battleSkills: matchingKiboSkills(
          kibo.battleSkills,
          filters.battleEffects,
        ),
        fightSkills: matchingKiboSkills(kibo.fightSkills, filters.fightEffects),
      })),
    );
  } else {
    if (list.classList.contains("kibo-skill-results")) {
      list.classList.remove("kibo-skill-results");
      list.replaceChildren(...kibos.map(({ card }) => card));
    }
    const visible = new Set(matches);
    for (const kibo of kibos) kibo.card.hidden = !visible.has(kibo);
  }
  count.textContent = `${matches.length}件`;
  starColorNote.hidden =
    !filters.starColor ||
    !matches.some((kibo) => kibo.starColorBasis === "beta");
  message.hidden = matches.length > 0;
  message.textContent = "該当するキボはいません";
}

function kiboFromRow([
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
  starColorBasis,
  battleSkills,
  fightSkills,
]: SqlValue[]): Kibo {
  const names = [nameJa, nameZhCn].filter(
    (name): name is string => typeof name === "string",
  );
  const [name] = names;
  if (!name) throw new Error("キボの名前がありません");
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
    jobs: JSON.parse(String(jobs)),
    rideable: rideable === null ? null : rideable === 1,
    starColor: starColor === null ? null : starColor === 1,
    starColorBasis,
    battleSkills: JSON.parse(String(battleSkills ?? "[]")),
    fightSkills: JSON.parse(String(fightSkills ?? "[]")),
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
          growth_stage, jobs, rideable, star_color, star_color_basis,
          json_extract(facts_json, '$.battle'), json_extract(facts_json, '$.duel')
          FROM kibo ORDER BY number IS NULL, number, COALESCE(name_ja, name_zh_cn)`,
      );
      kibos = (result?.values ?? [])
        .map(kiboFromRow)
        .map((kibo) => ({ ...kibo, card: createCard(kibo) }));
    } finally {
      db.close();
    }
    list.replaceChildren(...kibos.map(({ card }) => card));
    setupKiboFilters(kiboFilterOptions(kibos), (next) => {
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
