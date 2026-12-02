import { closeDialogOnBackdrop, element, requireElement } from "./dom";
import type { KiboHabitat } from "./kibo-habitat-data";
import {
  type HabitatMapLabel,
  type KiboHabitatRegionId,
  kiboHabitatRegions as regions,
} from "./kibo-habitat-regions";
import { createHabitatTiles, type HabitatView } from "./kibo-habitat-tiles";

type Position = readonly [number, number];
const conditionNames = {
  昼: "昼のみ",
  夜: "夜のみ",
  出現候補: "出現候補",
} as const;
type Condition = keyof typeof conditionNames;

type HabitatRegionView = {
  region: (typeof regions)[KiboHabitatRegionId];
  tileUrl?: string;
  positions: Position[];
  detailLabels: HabitatMapLabel[];
  view: HabitatView;
  firstView: HabitatView;
};

const dialog = requireElement<HTMLDialogElement>("#kibo-habitat-dialog");
const title = requireElement("#kibo-habitat-title span", dialog);
const body = requireElement(".habitat-body", dialog);
const regionControls = requireElement(".habitat-regions", dialog);
const viewport = requireElement(".habitat-viewport", dialog);
const surface = requireElement(".habitat-surface", dialog);
const areaLayer = requireElement(".habitat-areas", dialog);
const pinLayer = requireElement(".habitat-pins", dialog);
const imageError = requireElement(".habitat-image-error", dialog);
const empty = requireElement(".habitat-empty", dialog);
const conditions = requireElement(".habitat-conditions", dialog);
const commonConditions = requireElement(".habitat-common-conditions", dialog);
const filters = requireElement(".habitat-filters", dialog);
const mapSource = requireElement<HTMLAnchorElement>(
  ".habitat-map-source",
  dialog,
);
const pointSource = requireElement<HTMLAnchorElement>(
  ".habitat-point-source",
  dialog,
);
const zoomIn = requireElement<HTMLButtonElement>('[data-zoom="in"]', dialog);
const zoomOut = requireElement<HTMLButtonElement>('[data-zoom="out"]', dialog);
const zoomReset = requireElement<HTMLButtonElement>(
  '[data-zoom="reset"]',
  dialog,
);
const tiles = createHabitatTiles(requireElement(".habitat-tiles", surface));

const fullView = { left: 0, top: 0, size: 1 };
const minViewSize = 1 / 4;
const maxFirstZoom = 1.5;
const zoomStep = Math.SQRT2;
const zoomTolerance = 1e-9;
const center: Position = [0.5, 0.5];

let trigger: HTMLButtonElement | undefined;
let active: HabitatRegionView | undefined;
let frame = 0;
let pinch: { distance: number; anchor: Position } | undefined;
let drag: { pointerId: number; x: number; y: number } | undefined;
let touch: Touch | undefined;

function clamp(value: number, min: number, max: number) {
  return Math.min(Math.max(value, min), max);
}

function viewAround(positions: Position[]): HabitatView {
  const xs = positions.map(([x]) => x);
  const ys = positions.map(([, y]) => y);
  const west = Math.min(...xs);
  const east = Math.max(...xs);
  const north = Math.min(...ys);
  const south = Math.max(...ys);
  const size = clamp(
    Math.max(east - west, south - north) + 0.1,
    1 / maxFirstZoom,
    1,
  );
  return {
    left: clamp((west + east - size) / 2, 0, 1 - size),
    top: clamp((north + south - size) / 2, 0, 1 - size),
    size,
  };
}

function viewPosition(
  [x, y]: Position,
  { left, top, size }: HabitatView,
): Position {
  return [(x - left) / size, (y - top) / size];
}

function place(node: HTMLElement, [x, y]: Position) {
  node.style.left = `${x * 100}%`;
  node.style.top = `${y * 100}%`;
  return node;
}

function rankLabels(labels: readonly HabitatMapLabel[], positions: Position[]) {
  return labels
    .map((label) => ({
      label,
      distance: Math.min(
        ...positions.map(([x, y]) => Math.hypot(x - label.x, y - label.y)),
      ),
    }))
    .sort((a, b) => a.distance - b.distance)
    .map(({ label }) => label);
}

function fitLabels(
  nodes: HTMLElement[],
  positions: Position[],
  view: HabitatView,
) {
  const bounds = areaLayer.getBoundingClientRect();
  const occupied = positions.map((position) => {
    const [x, y] = viewPosition(position, view);
    const left = bounds.left + x * bounds.width;
    const top = bounds.top + y * bounds.height;
    return { left: left - 7, top: top - 7, right: left + 7, bottom: top + 7 };
  });
  const rectangles = nodes.map((node) => node.getBoundingClientRect());
  const names = new Set<string>();

  for (const [index, node] of nodes.entries()) {
    const rect = rectangles[index];
    const fits =
      rect.left >= bounds.left + 3 &&
      rect.right <= bounds.right - 3 &&
      rect.top >= bounds.top + 3 &&
      rect.bottom <= bounds.bottom - 3;
    const overlaps = occupied.some(
      ({ left, top, right, bottom }) =>
        rect.left - 3 < right &&
        rect.right + 3 > left &&
        rect.top - 2 < bottom &&
        rect.bottom + 2 > top,
    );
    const name = node.textContent ?? "";
    if (!fits || overlaps || names.has(name)) {
      node.remove();
      continue;
    }
    occupied.push(rect);
    names.add(name);
  }
}

function drawAreas({
  region,
  detailLabels,
  positions,
  view,
}: HabitatRegionView) {
  const detailed = region.details && 1 / view.size >= region.details.zoom;
  const labels = detailed ? detailLabels : region.areas;
  const { left, top, size } = view;
  const nodes = labels
    .filter(
      ({ x, y }) =>
        x >= left && x <= left + size && y >= top && y <= top + size,
    )
    .map(({ name, x, y }) =>
      place(
        element(
          "span",
          detailed ? "habitat-area-name detail" : "habitat-area-name",
          name,
        ),
        viewPosition([x, y], view),
      ),
    );
  areaLayer.replaceChildren(...nodes);
  if (size < 1) fitLabels(nodes, positions, view);
  const names = Array.from(areaLayer.children, (node) => node.textContent).join(
    "、",
  );
  const mapName = `${region.name}の地図`;
  viewport.setAttribute(
    "aria-label",
    names
      ? `${mapName}。${detailed ? "詳細地名" : "広域名"}は${names}。`
      : mapName,
  );
}

function drawPins(positions: Position[]) {
  pinLayer.replaceChildren(
    ...positions.map((position) =>
      place(element("span", "habitat-pin"), position),
    ),
  );
  empty.hidden = viewport.hidden || positions.length > 0;
}

function showMapView() {
  if (!active || !dialog.open || viewport.hidden) return;
  const { tileUrl, view } = active;
  place(surface, [-view.left / view.size, -view.top / view.size]);
  surface.style.width = `${100 / view.size}%`;
  zoomIn.disabled = view.size === minViewSize;
  zoomOut.disabled = zoomReset.disabled = view.size === 1;
  viewport.classList.toggle("is-pannable", view.size < 1);
  tiles.render(tileUrl, view, viewport.clientWidth * devicePixelRatio);
  drawAreas(active);
}

function queueRender() {
  if (frame) return;
  frame = requestAnimationFrame(() => {
    frame = 0;
    showMapView();
  });
}

function setView(view: HabitatView) {
  if (!active) return;
  if (view.size === 1) endDrag();
  active.view = view;
  queueRender();
}

function zoomTo(
  size: number,
  [x, y]: Position = center,
  [previousX, previousY]: Position = [x, y],
) {
  if (!active || viewport.hidden) return false;
  const view = active.view;
  let next = size;
  if (size >= 1 - zoomTolerance) next = 1;
  if (size <= minViewSize + zoomTolerance) next = minViewSize;
  if (next === view.size) return false;
  setView({
    left: clamp(view.left + previousX * view.size - x * next, 0, 1 - next),
    top: clamp(view.top + previousY * view.size - y * next, 0, 1 - next),
    size: next,
  });
  return true;
}

function mapAnchor(clientX?: number, clientY?: number): Position {
  if (clientX === undefined || clientY === undefined) return center;
  const { left, top, width, height } = areaLayer.getBoundingClientRect();
  return [
    clamp((clientX - left) / width, 0, 1),
    clamp((clientY - top) / height, 0, 1),
  ];
}

function panBy(x: number, y: number) {
  if (!active || active.view.size === 1 || viewport.hidden) return false;
  const { left, top, size } = active.view;
  const nextLeft = clamp(left - (x / viewport.clientWidth) * size, 0, 1 - size);
  const nextTop = clamp(top - (y / viewport.clientHeight) * size, 0, 1 - size);
  if (nextLeft !== left || nextTop !== top) {
    setView({ left: nextLeft, top: nextTop, size });
  }
  return true;
}

function endDrag() {
  if (!drag) return;
  const { pointerId } = drag;
  drag = undefined;
  viewport.classList.remove("is-dragging");
  if (viewport.hasPointerCapture(pointerId)) {
    viewport.releasePointerCapture(pointerId);
  }
}

function endPinch() {
  pinch = undefined;
}

function endGestures() {
  endDrag();
  endPinch();
  touch = undefined;
}

function trackPinch(distance: number, anchor: Position) {
  const previous = pinch;
  pinch = { distance, anchor };
  if (active && previous && previous.distance > 0 && distance > 0) {
    zoomTo(
      (active.view.size * previous.distance) / distance,
      anchor,
      previous.anchor,
    );
  }
}

function trackTouch(event: TouchEvent) {
  if (event.type === "touchstart") endDrag();
  const fingers = event.targetTouches;
  const previous = touch;
  touch = fingers.length === 1 ? fingers[0] : undefined;
  if (
    event.type === "touchmove" &&
    event.cancelable &&
    touch &&
    previous?.identifier === touch.identifier &&
    panBy(touch.clientX - previous.clientX, touch.clientY - previous.clientY)
  ) {
    event.preventDefault();
  }
  if (
    fingers.length !== 2 ||
    !event.cancelable ||
    event.type === "touchend" ||
    event.type === "touchcancel"
  ) {
    endPinch();
    return;
  }
  event.preventDefault();
  if (event.type === "touchstart") endPinch();
  const a = fingers[0];
  const b = fingers[1];
  trackPinch(
    Math.hypot(a.clientX - b.clientX, a.clientY - b.clientY),
    mapAnchor((a.clientX + b.clientX) / 2, (a.clientY + b.clientY) / 2),
  );
}

function conditionText(keys: Condition[]) {
  return keys.map((key) => conditionNames[key]).join("・");
}

function toggleButton(name: string, className: string, pressed: boolean) {
  const button = element("button", className, name);
  button.type = "button";
  button.setAttribute("aria-pressed", String(pressed));
  return button;
}

function showRegion(
  id: KiboHabitatRegionId,
  habitats: KiboHabitat[],
  baseUrl: URL,
  gameId: string,
) {
  const region = regions[id];
  const [west, south, east, north] = region.bounds;
  const points = habitats.map(({ x, z, conditions }) => ({
    position: [
      (x - west) / (east - west),
      (north - z) / (north - south),
    ] as const,
    conditions: conditions.filter((condition): condition is Condition =>
      Object.hasOwn(conditionNames, condition),
    ),
  }));
  const positions = points.map(({ position }) => position);
  const current = {
    region,
    tileUrl: region.tilePath && new URL(region.tilePath, baseUrl).href,
    positions,
    firstView: viewAround(positions),
    view: fullView,
    detailLabels: rankLabels(region.details?.labels ?? [], positions),
  };
  active = current;
  endGestures();
  viewport.hidden = false;
  imageError.hidden = true;
  mapSource.href = region.sourceUrl;
  const sourceUrl = new URL("https://promilia.wiki/interactive-map/index.html");
  sourceUrl.search = new URLSearchParams({ map: id, pet: gameId }).toString();
  pointSource.href = sourceUrl.href;

  const background = element("img", "habitat-basemap");
  background.alt = "";
  background.draggable = false;
  background.addEventListener(
    "error",
    () => {
      if (active !== current) return;
      endGestures();
      viewport.hidden = true;
      imageError.hidden = false;
      empty.hidden = true;
      zoomIn.disabled = zoomOut.disabled = zoomReset.disabled = true;
      tiles.clear();
    },
    { once: true },
  );
  surface.querySelector(".habitat-basemap")?.remove();
  surface.prepend(background);
  background.src = new URL(`habitat/${region.image}`, baseUrl).href;

  const common = points[0].conditions.filter((condition) =>
    points.every((point) => point.conditions.includes(condition)),
  );
  const differences = new Set(
    points.flatMap((point) =>
      point.conditions.filter((condition) => !common.includes(condition)),
    ),
  );
  const byMembership = Map.groupBy(differences, (condition) =>
    points
      .map((point) => Number(point.conditions.includes(condition)))
      .join(""),
  );
  const excluded = new Set<Condition>();
  commonConditions.textContent = conditionText(common);
  commonConditions.hidden = !common.length;
  filters.hidden = differences.size === 0;
  conditions.hidden = commonConditions.hidden && filters.hidden;
  filters.replaceChildren(
    ...Array.from(byMembership.values(), (keys) => {
      const choice = toggleButton(
        `${conditionText(keys)}を除く`,
        "filter-chip filter-choice",
        false,
      );
      choice.addEventListener("click", () => {
        const exclude = !excluded.has(keys[0]);
        for (const key of keys) {
          if (exclude) excluded.add(key);
          else excluded.delete(key);
        }
        choice.setAttribute("aria-pressed", String(exclude));
        drawPins(
          points
            .filter(
              (point) => !point.conditions.some((key) => excluded.has(key)),
            )
            .map(({ position }) => position),
        );
      });
      return choice;
    }),
  );

  body.scrollTop = 0;
  drawPins(positions);
  showMapView();
}

export function openKiboHabitat(
  button: HTMLButtonElement,
  {
    name,
    gameId,
    habitats,
  }: {
    name: string;
    gameId: string;
    habitats: KiboHabitat[];
  },
  baseUrl: URL,
) {
  const available = [...Map.groupBy(habitats, ({ region }) => region)];
  const first = available[0];
  if (!first) return;

  trigger = button;
  title.textContent = name;
  if (available.length === 1) {
    regionControls.replaceChildren(
      element("span", "habitat-region-name", regions[first[0]].name),
    );
  } else {
    const choices = available.map(([region, points], index) => {
      const choice = toggleButton(
        regions[region].name,
        "habitat-region",
        index === 0,
      );
      choice.addEventListener("click", () => {
        if (choice.getAttribute("aria-pressed") === "true") return;
        for (const other of choices) {
          other.setAttribute("aria-pressed", String(other === choice));
        }
        showRegion(region, points, baseUrl, gameId);
      });
      return choice;
    });
    regionControls.replaceChildren(...choices);
  }
  dialog.showModal();
  showRegion(...first, baseUrl, gameId);
}

requireElement(".dialog-close", dialog).addEventListener("click", () =>
  dialog.close(),
);
closeDialogOnBackdrop(dialog);
dialog.addEventListener("close", () => {
  endGestures();
  active = undefined;
  tiles.clear();
  trigger?.focus({ preventScroll: true });
});
new ResizeObserver(queueRender).observe(viewport);

zoomIn.addEventListener("click", () => {
  if (!active) return;
  const { view, firstView } = active;
  if (view.size === 1 && firstView.size < 1) setView(firstView);
  else zoomTo(view.size / zoomStep);
});
zoomOut.addEventListener("click", () => {
  if (active) zoomTo(active.view.size * zoomStep);
});
zoomReset.addEventListener("click", () => setView(fullView));

viewport.addEventListener("pointerdown", (event) => {
  if (
    !active ||
    active.view.size === 1 ||
    pinch ||
    drag ||
    touch ||
    event.pointerType === "touch" ||
    !event.isPrimary ||
    event.button !== 0
  )
    return;
  const { pointerId, clientX: x, clientY: y } = event;
  viewport.setPointerCapture(pointerId);
  drag = { pointerId, x, y };
  viewport.classList.add("is-dragging");
});

viewport.addEventListener("pointermove", ({ pointerId, clientX, clientY }) => {
  if (drag?.pointerId !== pointerId) return;
  const { x, y } = drag;
  drag.x = clientX;
  drag.y = clientY;
  panBy(clientX - x, clientY - y);
});

viewport.addEventListener("lostpointercapture", ({ pointerId }) => {
  if (drag?.pointerId === pointerId) endDrag();
});

viewport.addEventListener(
  "wheel",
  (event) => {
    if (!active) return;
    const mode = event.deltaMode;
    if (
      !event.deltaY ||
      (!event.ctrlKey && Math.abs(event.deltaX) > Math.abs(event.deltaY))
    )
      return;
    const unit = mode === 1 ? 16 : mode === 2 ? viewport.clientHeight : 1;
    const factor = 2 ** clamp((event.deltaY * unit) / 320, -0.5, 0.5);
    const changed =
      !pinch &&
      zoomTo(
        active.view.size * factor,
        mapAnchor(event.clientX, event.clientY),
      );
    if (event.cancelable && (changed || event.ctrlKey)) event.preventDefault();
  },
  { passive: false },
);
viewport.addEventListener("touchstart", trackTouch, { passive: false });
viewport.addEventListener("touchmove", trackTouch, { passive: false });
viewport.addEventListener("touchend", trackTouch);
viewport.addEventListener("touchcancel", trackTouch);

if (navigator.maxTouchPoints === 0) {
  const trackpadPinch = (event: Event) => {
    const { scale, clientX, clientY } = event as Event & {
      scale?: number;
      clientX?: number;
      clientY?: number;
    };
    if (!event.cancelable || scale === undefined) return;
    event.preventDefault();
    if (event.type === "gesturestart") endPinch();
    trackPinch(scale, mapAnchor(clientX, clientY));
  };
  viewport.addEventListener("gesturestart", trackpadPinch);
  viewport.addEventListener("gesturechange", trackpadPinch);
  viewport.addEventListener("gestureend", endPinch);
}
