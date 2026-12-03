import imageSources from "../../data/kibo-egg-image-sources.json";
import { cloneKiboIcon, element } from "./dom";

type KiboEgg = {
  id: string;
  nameJa: string;
  description: string | null;
  basePercent: number | null;
};

const eggImages: Readonly<Partial<Record<string, string>>> =
  imageSources.sha256ByEggId;

const percentage = new Intl.NumberFormat("ja-JP", {
  maximumFractionDigits: 2,
});

export function readKiboEggs(value: unknown): KiboEgg[] | null {
  if (typeof value !== "string") return null;

  const eggs: KiboEgg[] = JSON.parse(value);
  return Array.isArray(eggs) &&
    eggs.every((egg) => typeof egg?.nameJa === "string" && egg.nameJa.trim())
    ? eggs
    : null;
}

function eggImage(id: string, baseUrl: URL) {
  const frame = element("span", "kibo-egg-image");
  const showIcon = () => {
    const icon = cloneKiboIcon("タマゴ");
    if (icon) frame.replaceChildren(icon);
  };
  const hash = eggImages[id];
  if (!hash) {
    showIcon();
    return frame;
  }

  const image = element("img");
  image.alt = "";
  image.width = 80;
  image.height = 80;
  image.loading = "lazy";
  image.decoding = "async";
  image.addEventListener("error", showIcon, { once: true });
  image.src = new URL(`kibo-egg-images/${hash}.webp`, baseUrl).href;
  frame.append(image);
  return frame;
}

export function renderKiboEggs(
  section: HTMLElement,
  eggs: KiboEgg[] | null,
  baseUrl: URL,
) {
  if (!eggs) return;
  const label = eggs.length
    ? element("h3", "kibo-egg-heading", "タマゴ")
    : element("p", undefined, "タマゴなし");
  label.classList.add("kibo-acquisition-row");
  const icon = cloneKiboIcon("タマゴ");
  if (icon) label.prepend(icon);
  section.append(label);
  if (!eggs.length) return;

  const list = element("ul", "kibo-egg-grid");
  for (const egg of eggs.toSorted(
    (a, b) => (b.basePercent ?? -1) - (a.basePercent ?? -1),
  )) {
    const tile = element("li", "kibo-egg");
    tile.append(
      eggImage(egg.id, baseUrl),
      element("p", "kibo-egg-name", egg.nameJa),
    );
    if (egg.description) {
      tile.append(
        element("p", "kibo-egg-description", `（${egg.description}）`),
      );
    }
    if (typeof egg.basePercent === "number") {
      const value =
        egg.basePercent > 0 && egg.basePercent < 0.005
          ? "＜0.01%"
          : `${percentage.format(egg.basePercent)}%`;
      tile.append(element("p", "kibo-egg-rate", value));
    }
    list.append(tile);
  }
  section.append(list);
}
