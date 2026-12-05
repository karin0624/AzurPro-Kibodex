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

export function readKiboRanchItems(
  value: SqlValue,
  items: ReadonlyMap<string, KiboRanchItem>,
) {
  if (typeof value !== "string" || !items.size) return [];
  const drops: { itemId: string }[] = JSON.parse(value);
  return [...new Set(drops.map(({ itemId }) => itemId))].map((id) => {
    const item = items.get(id);
    if (!item) throw new Error(`牧場アイテム ${id} の情報がありません`);
    return item;
  });
}

export function kiboRanchItemIcon(id: string) {
  const image = element("img", "kibo-ranch-icon");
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
  items: KiboRanchItem[],
) {
  details.hidden = !items.length;
  const list = requireElement("ul", details);
  const rows = items.map(({ id, name, description }) => {
    const row = element("li", "kibo-ranch-item");
    const text = element("div");
    text.append(
      element("strong", undefined, name),
      element("p", undefined, description),
    );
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
