import { kiboElements, normalizeKiboName } from "./kibo.ts";
import type { KiboHeading } from "./kibo-heading.ts";

export const kiboSortLabels = {
  number: "図鑑No.順",
  name: "名前（五十音順）",
  element: "属性順",
} as const;

const nameCollator = new Intl.Collator("ja");
const elementOrder: readonly string[] = kiboElements;

export function kiboSortValue(
  { name, elements }: Pick<KiboHeading, "name" | "elements">,
  order: string,
) {
  if (order === "name" && !/\p{Script=Han}/u.test(name))
    return normalizeKiboName(name);
  if (order === "element") {
    const rank = elementOrder.indexOf(elements[0]);
    if (rank !== -1) return rank;
  }
}

export function compareKiboSortValues(
  a: string | number | undefined,
  b: string | number | undefined,
  descending = false,
) {
  if (a === undefined) return b === undefined ? 0 : 1;
  if (b === undefined) return -1;
  const difference =
    typeof a === "number" && typeof b === "number"
      ? a - b
      : nameCollator.compare(String(a), String(b));
  return descending ? -difference : difference;
}
