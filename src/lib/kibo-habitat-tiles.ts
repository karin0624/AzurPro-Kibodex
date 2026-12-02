import { element } from "./dom";

export type HabitatView = { left: number; top: number; size: number };

export const overviewTileLevel = 4;
export const maxTileLevel = 7;

export function tilesPerSide(level: number) {
  return 2 ** (level - 2);
}

export function tileFile(level: number, x: number, y: number) {
  return `${level}/tile-${x}_${y}.webp`;
}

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
      maxTileLevel,
      Math.ceil(Math.log2(viewportPixels / size / 1024)) + overviewTileLevel,
    );
    if (tileUrl && size > 0 && size < 1 && zoom > overviewTileLevel) {
      const count = tilesPerSide(zoom);
      const firstColumn = Math.max(0, Math.floor(left * count));
      const lastColumn = Math.min(count, Math.ceil((left + size) * count));
      const firstRow = Math.max(0, Math.floor(top * count));
      const lastRow = Math.min(count, Math.ceil((top + size) * count));
      const tileSize = `${100 / count}%`;

      for (let row = firstRow; row < lastRow; row++) {
        for (let column = firstColumn; column < lastColumn; column++) {
          const x = column - count / 2;
          const y = row - count / 2;
          const url = new URL(tileFile(zoom, x, y), tileUrl).href;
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
