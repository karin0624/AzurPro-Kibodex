import type { Database } from "sql.js";
import { closeDialogOnBackdrop, element, requireElement } from "./dom";
import { kiboHabitatRegions as regions } from "./kibo-habitat-regions";

type Region = keyof typeof regions;
export type KiboHabitat = {
  region: Region;
  x: number;
  z: number;
  conditions: string[];
  sourceUrl: string;
};

function isRegion(value: unknown): value is Region {
  return typeof value === "string" && Object.hasOwn(regions, value);
}

export function loadHabitats(db: Database) {
  const byKibo = new Map<string, KiboHabitat[]>();
  if (
    !db.exec("SELECT 1 FROM sqlite_schema WHERE name = 'kibo_habitat'").length
  )
    return byKibo;

  const [result] = db.exec(
    `SELECT game_id, map_id, x, z, conditions, source_url FROM kibo_habitat
     ORDER BY map_id, z DESC, x, point_id`,
  );
  for (const [gameId, region, x, z, conditions, sourceUrl] of result?.values ??
    []) {
    if (typeof gameId !== "string" || !isRegion(region)) continue;
    const habitats = byKibo.get(gameId) ?? [];
    habitats.push({
      region,
      x: Number(x),
      z: Number(z),
      conditions: JSON.parse(String(conditions)),
      sourceUrl: String(sourceUrl),
    });
    byKibo.set(gameId, habitats);
  }
  return byKibo;
}

const dialog = requireElement<HTMLDialogElement>("#kibo-habitat-dialog");
const title = requireElement("#kibo-habitat-title span", dialog);
const regionControls = requireElement(".habitat-regions", dialog);
const body = requireElement(".habitat-body", dialog);
const viewport = requireElement(".habitat-viewport", dialog);
const surface = requireElement(".habitat-surface", dialog);
const imageError = requireElement(".habitat-image-error", dialog);
const selection = requireElement(".habitat-selection", dialog);
const source = requireElement<HTMLAnchorElement>(".habitat-source", dialog);
const list = requireElement(".habitat-location-list", dialog);
const zoomIn = requireElement<HTMLButtonElement>('[data-zoom="1"]', dialog);
const zoomOut = requireElement<HTMLButtonElement>('[data-zoom="-1"]', dialog);
const zoomLevels = [1, 2, 4];

let trigger: HTMLButtonElement | undefined;
let zoom = 0;
let selected: HTMLButtonElement | undefined;

function centerSelection() {
  if (!zoom || viewport.hidden) return;
  const marker = selected?.getBoundingClientRect();
  if (!marker) return;
  const frame = viewport.getBoundingClientRect();
  viewport.scrollTo(
    viewport.scrollLeft +
      marker.x +
      marker.width / 2 -
      frame.x -
      frame.width / 2,
    viewport.scrollTop +
      marker.y +
      marker.height / 2 -
      frame.y -
      frame.height / 2,
  );
}

function setZoom(level: number) {
  zoom = Math.min(Math.max(0, level), zoomLevels.length - 1);
  surface.style.setProperty("--habitat-zoom", String(zoomLevels[zoom]));
  viewport.toggleAttribute("data-zoomed", zoom > 0);
  viewport.tabIndex = zoom > 0 ? 0 : -1;
  zoomIn.disabled =
    viewport.hasAttribute("hidden") || zoom === zoomLevels.length - 1;
  zoomOut.disabled = zoom === 0;
  if (zoom) centerSelection();
  else viewport.scrollTo(0, 0);
}

function showRegion(region: Region, habitats: KiboHabitat[], baseUrl: URL) {
  const { image, bounds, name } = regions[region];
  const [west, south, east, north] = bounds;
  const background = element("img");
  background.alt = "";
  background.width = 1728;
  background.height = 1728;
  background.addEventListener("error", () => {
    if (!surface.contains(background)) return;
    viewport.hidden = true;
    imageError.hidden = false;
    setZoom(0);
  });

  let previous: HTMLButtonElement[] = [];
  const markers: HTMLButtonElement[] = [];
  const items = habitats.map((habitat, index) => {
    const number = String(index + 1);
    const label = `地点 ${number}`;
    const marker = element("button", "habitat-pin");
    const row = element("button", "habitat-location");
    const item = element("li");
    const dot = element("span", undefined, number);
    dot.setAttribute("aria-hidden", "true");
    marker.append(dot);
    marker.type = row.type = "button";
    marker.tabIndex = -1;
    marker.setAttribute("aria-label", label);
    const x = (habitat.x - west) / (east - west);
    const y = (north - habitat.z) / (north - south);
    const onMap = x >= 0 && x <= 1 && y >= 0 && y <= 1;
    marker.style.left = `${x * 100}%`;
    marker.style.top = `${y * 100}%`;
    const conditions = habitat.conditions.join("・");
    row.append(element("span", "habitat-location-label", label));
    if (conditions) row.append(element("span", undefined, conditions));
    item.append(row);
    marker.setAttribute("aria-pressed", "false");
    row.setAttribute("aria-pressed", "false");
    function select() {
      for (const button of previous)
        button.setAttribute("aria-pressed", "false");
      previous = [marker, row];
      for (const button of previous)
        button.setAttribute("aria-pressed", "true");
      selected = onMap ? marker : undefined;
      selection.textContent = conditions ? `${label}　${conditions}` : label;
      source.href = habitat.sourceUrl;
      source.setAttribute("aria-label", `${label}の出典 星原档案室`);
      centerSelection();
    }
    marker.addEventListener("click", select);
    row.addEventListener("click", select);
    if (onMap) markers.push(marker);
    return { item, select };
  });
  selected = undefined;
  viewport.hidden = false;
  imageError.hidden = true;
  viewport.setAttribute("aria-label", `${name}の地図`);
  surface.replaceChildren(background, ...markers);
  background.src = new URL(`habitat/${image}`, baseUrl).href;
  list.replaceChildren(...items.map(({ item }) => item));
  body.scrollTop = 0;
  setZoom(0);
  items[0]?.select();
}

export function openKiboHabitat(
  button: HTMLButtonElement,
  {
    name,
    language,
    habitats,
  }: {
    name: string;
    language: string;
    habitats: KiboHabitat[];
  },
  baseUrl: URL,
) {
  const grouped = Map.groupBy(habitats, ({ region }) => region);
  const available = [...grouped];
  const first = available[0];
  if (!first) return;

  trigger = button;
  title.textContent = name;
  title.lang = language;
  if (available.length === 1) {
    regionControls.replaceChildren(
      element("span", undefined, regions[first[0]].name),
    );
  } else {
    const choices = available.map(([region, points], index) => {
      const choice = element("button", "habitat-region", regions[region].name);
      choice.type = "button";
      choice.setAttribute("aria-pressed", String(index === 0));
      choice.addEventListener("click", () => {
        if (choice.getAttribute("aria-pressed") === "true") return;
        for (const other of choices) {
          other.setAttribute("aria-pressed", String(other === choice));
        }
        showRegion(region, points, baseUrl);
      });
      return choice;
    });
    regionControls.replaceChildren(...choices);
  }
  dialog.showModal();
  showRegion(...first, baseUrl);
}

requireElement(".habitat-close", dialog).addEventListener("click", () =>
  dialog.close(),
);
closeDialogOnBackdrop(dialog);
dialog.addEventListener("close", () => trigger?.focus({ preventScroll: true }));
zoomIn.addEventListener("click", () => setZoom(zoom + 1));
zoomOut.addEventListener("click", () => setZoom(zoom - 1));
