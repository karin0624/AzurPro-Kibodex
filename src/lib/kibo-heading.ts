import { cloneKiboIcon, element } from "./dom";
import { formatKiboNumber } from "./kibo";

export type KiboHeading = {
  number: string;
  name: string;
  elements: string[];
  type: string | null;
};

export function kiboHeading({ number, name, elements, type }: KiboHeading) {
  const heading = element("div", "kibo-heading");
  const identity = element("div", "kibo-identity");
  identity.append(element("h2", undefined, name));

  const icons = element("div", "kibo-elements");
  for (const value of elements) {
    const attribute = element("span", "kibo-element");
    const label = `${value}属性`;
    attribute.dataset.trait = value;
    attribute.title = label;
    attribute.setAttribute("role", "img");
    attribute.setAttribute("aria-label", label);
    const icon = cloneKiboIcon(value);
    if (icon) attribute.append(icon);
    icons.append(attribute);
  }
  if (elements.length) identity.append(icons);
  const meta = element("div", "kibo-meta");
  if (number) meta.append(element("span", "number", formatKiboNumber(number)));
  if (type) {
    const kind = element("span", "kibo-type");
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
