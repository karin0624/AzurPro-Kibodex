import { element } from "./dom";

export type HabitatView = { left: number; top: number; size: number };

export function createHabitatTiles(layer: HTMLElement) {
  const tiles = new Map<string, HTMLImageElement>();
  const failed = new Set<string>();
  let source: string | undefined;

  function clear() {
    layer.replaceChildren();
    tiles.clear();
    failed.clear();
    source = undefined;
  }

  function render(
    tileUrl: string | undefined,
    { left, top, size }: HabitatView,
    viewportPixels: number,
  ) {
    if (source !== tileUrl) {
      clear();
      source = tileUrl;
    }

    const needed = new Set<string>();
    const zoom = Math.min(
      7,
      Math.ceil(Math.log2(viewportPixels / size / 1024)) + 4,
    );
    if (tileUrl && size > 0 && size < 1 && zoom > 4) {
      const count = 2 ** (zoom - 2);
      const firstColumn = Math.max(0, Math.floor(left * count));
      const lastColumn = Math.min(count, Math.ceil((left + size) * count));
      const firstRow = Math.max(0, Math.floor(top * count));
      const lastRow = Math.min(count, Math.ceil((top + size) * count));
      const tileSize = `${100 / count}%`;

      for (let row = firstRow; row < lastRow; row++) {
        for (let column = firstColumn; column < lastColumn; column++) {
          const x = column - count / 2;
          const y = row - count / 2;
          const url = `${tileUrl}/${zoom}/tile-${x}_${y}.png`;
          needed.add(url);
          if (tiles.has(url) || failed.has(url)) continue;

          const tile = element("img", "habitat-tile");
          tile.alt = "";
          tile.draggable = false;
          tile.style.left = `${(column * 100) / count}%`;
          tile.style.top = `${(row * 100) / count}%`;
          tile.style.width = tileSize;
          tile.style.height = tileSize;
          tile.style.visibility = "hidden";
          tile.addEventListener("load", () => {
            tile.style.visibility = "visible";
          });
          tile.addEventListener("error", () => {
            if (tiles.get(url) !== tile) return;
            failed.add(url);
            tiles.delete(url);
            tile.remove();
          });
          tiles.set(url, tile);
          layer.append(tile);
          tile.src = url;
        }
      }
    }

    for (const [url, tile] of tiles) {
      if (needed.has(url)) continue;
      tiles.delete(url);
      tile.remove();
    }
  }

  return { render, clear };
}
