import initSqlJs, { type SqlValue } from "sql.js";
import wasmUrl from "sql.js/dist/sql-wasm.wasm?url";
import { requireElement } from "./dom";
import { createKiboCard, type Kibo } from "./kibo-card";
import { setupKiboFilters } from "./kibo-filters";
import {
  emptyKiboFilters,
  kiboFilterOptions,
  matchesKibo,
} from "./kibo-search";

const search = requireElement<HTMLInputElement>("#kibo-search");
const clear = requireElement<HTMLButtonElement>("#clear");
const retry = requireElement<HTMLButtonElement>("#retry");
const list = requireElement<HTMLUListElement>("#kibo-list");
const count = requireElement("#count");
const message = requireElement("#message");
const baseUrl = new URL(
  import.meta.env.BASE_URL.replace(/\/?$/, "/"),
  location.origin,
);
let kibos: (Kibo & ReturnType<typeof createKiboCard>)[] | undefined;
let filters = emptyKiboFilters();

function filterKibo() {
  clear.hidden = search.value.length === 0;
  if (!kibos) return;
  let countMatches = 0;
  for (const kibo of kibos) {
    const matches = matchesKibo(kibo, search.value, filters);
    kibo.card.hidden = !matches;
    if (matches) {
      kibo.applyFilters(filters);
      countMatches++;
    }
  }
  count.textContent = `${countMatches}件`;
  message.hidden = countMatches > 0;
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
    starColorFromBeta: starColorBasis === "beta",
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
      kibos = (result?.values ?? []).map(kiboFromRow).map((kibo, index) => ({
        ...kibo,
        ...createKiboCard(kibo, index, baseUrl),
      }));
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
