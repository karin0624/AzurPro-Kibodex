import { cloneKiboIcon, element } from "./dom";
import { formatKiboNumber } from "./kibo";
import { kiboElementIcon } from "./kibo-element-icon";

export type KiboHeading = {
  number: string;
  name: string;
  elements: string[];
  type: string | null;
};

export function kiboHeading(
  { number, name, elements, type }: KiboHeading,
  sortBadge: HTMLElement,
) {
  const heading = element("div", "kibo-heading");
  const identity = element("div", "kibo-identity icon-label");
  identity.append(element("h2", undefined, name));

  const icons = element("div", "kibo-elements ui-icon-group");
  for (const value of elements)
    icons.append(kiboElementIcon(value, `${value}属性`));
  if (elements.length) identity.append(icons);
  identity.append(sortBadge);
  const meta = element("div", "kibo-meta");
  if (number)
    meta.append(element("span", "number", `No. ${formatKiboNumber(number)}`));
  if (type) {
    const kind = element("span", "kibo-type icon-label");
    kind.dataset.trait = type;
    kind.append(element("span", "sr-only", "タイプ "));
    const icon = cloneKiboIcon(type);
    if (icon) kind.append(icon);
    kind.append(type);
    meta.append(kind);
  }
  if (meta.childElementCount) heading.append(meta);
  heading.append(identity);
  return heading;
}
