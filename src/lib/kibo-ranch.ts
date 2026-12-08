import type { Database, SqlValue } from "sql.js";
import kiboRanchItemNameSearchAliases from "../../data/kibo-ranch-item-name-search-aliases.json";
import { element, requireElement } from "./dom";
import { normalizeKiboName } from "./kibo";
import { sameFilterValues } from "./kibo-search";

export type KiboRanchItem = {
  id: string;
  name: string;
  description: string;
};

type RanchDrop = {
  itemId: string;
  min?: number;
  max?: number;
  intervalSeconds?: number;
};

type KiboRanchProduct = KiboRanchItem & { production: string | null };

const ranchItemNameSearchAliases = new Map(
  Object.entries(kiboRanchItemNameSearchAliases),
);
const ranchItemGroupLabels = [
  "工芸品",
  "装備の強化",
  "宝石の原石",
  "その他",
  "料理",
] as const;

export function kiboRanchItemSearchNames(name: string) {
  return [
    normalizeKiboName(name),
    ...(ranchItemNameSearchAliases.get(name) ?? []),
  ];
}

export function kiboRanchItemGroups(items: Iterable<KiboRanchItem>) {
  const groups = Map.groupBy(
    items,
    ({ description }) =>
      ranchItemGroupLabels.find(
        (title) => title !== "その他" && description.includes(title),
      ) ?? "その他",
  );
  return ranchItemGroupLabels.flatMap((title) => {
    const items = groups.get(title);
    return items
      ? [
          {
            title,
            items: items.sort((a, b) => a.name.localeCompare(b.name, "ja")),
          },
        ]
      : [];
  });
}

export function loadKiboRanchItems(db: Database) {
  const items = new Map<string, KiboRanchItem>();
  if (
    !db.exec(`SELECT 1 FROM sqlite_schema WHERE type = 'table'
      AND name = 'kibo_ranch_item'`).length
  ) {
    return items;
  }

  const [result] = db.exec(
    "SELECT id, name_ja, description_ja FROM kibo_ranch_item",
  );
  for (const [id, name, description] of result?.values ?? []) {
    if (
      typeof id !== "string" ||
      !/^\d+$/u.test(id) ||
      typeof name !== "string" ||
      !name.trim() ||
      typeof description !== "string" ||
      !description.trim()
    ) {
      throw new Error("牧場アイテムの情報が不正です");
    }
    items.set(id, { id, name, description });
  }
  return items;
}

function ranchProduction({
  min = -1,
  max = -1,
  intervalSeconds = 0,
}: RanchDrop) {
  if (
    !Number.isSafeInteger(min) ||
    !Number.isSafeInteger(max) ||
    !Number.isSafeInteger(intervalSeconds) ||
    min < 0 ||
    max < 1 ||
    max < min ||
    intervalSeconds <= 0
  ) {
    return null;
  }

  const count = min === max ? String(min) : `${min}〜${max}`;
  const interval = [
    [Math.floor(intervalSeconds / 3600), "時間"],
    [Math.floor(intervalSeconds / 60) % 60, "分"],
    [intervalSeconds % 60, "秒"],
  ]
    .filter(([amount]) => amount)
    .map(([amount, unit]) => `${amount}${unit}`)
    .join("");
  return `${count}個 / ${interval}`;
}

export function readKiboRanchItems(
  value: SqlValue,
  items: ReadonlyMap<string, KiboRanchItem>,
): KiboRanchProduct[] {
  if (typeof value !== "string" || !items.size) return [];
  const drops: RanchDrop[] = JSON.parse(value);
  const byItemId = new Map(drops.map((drop) => [drop.itemId, drop]));
  return [...byItemId.values()].map((drop) => {
    const item = items.get(drop.itemId);
    if (!item)
      throw new Error(`牧場アイテム ${drop.itemId} の情報がありません`);
    return { ...item, production: ranchProduction(drop) };
  });
}

export function kiboRanchItemIcon(id: string) {
  const image = element("img", "kibo-ranch-icon ui-icon");
  image.alt = "";
  image.width = 48;
  image.height = 48;
  image.loading = "lazy";
  image.decoding = "async";
  image.src = `${import.meta.env.BASE_URL.replace(/\/?$/, "/")}kibo-ranch-item-images/${id}.png`;
  return image;
}

export function setupKiboRanch(
  details: HTMLDetailsElement,
  items: KiboRanchProduct[],
) {
  details.hidden = !items.length;
  const list = requireElement("ul", details);
  const note = requireElement(".kibo-ranch-note", details);
  note.hidden = !items.some(({ production }) => production);
  const rows = items.map(({ id, name, description, production }) => {
    const row = element("li", "kibo-ranch-item");
    const heading = element("div", "kibo-ranch-item-heading");
    heading.append(element("strong", undefined, name));
    if (production) {
      heading.append(element("span", "kibo-ranch-production", production));
    }
    const text = element("div");
    text.append(heading, element("p", undefined, description));
    row.append(kiboRanchItemIcon(id), text);
    return { id, row };
  });
  list.replaceChildren(...rows.map(({ row }) => row));

  let selected: string[] = [];
  return (next: string[]) => {
    if (sameFilterValues(selected, next)) return;
    selected = next;
    details.open = next.length > 0;
    for (const { id, row } of rows) {
      row.classList.toggle("kibo-ranch-item-match", next.includes(id));
    }
  };
}
