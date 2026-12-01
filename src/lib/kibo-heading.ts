import { cloneKiboIcon, element } from "./dom";
import { formatKiboNumber } from "./kibo";

export type KiboHeading = {
  number: string;
  name: string;
  language: "ja" | "zh-CN";
  elements: string[];
  implemented: boolean | null;
};

export function kiboHeading({
  number,
  name,
  language,
  elements,
  implemented,
}: KiboHeading) {
  const heading = element("div", "kibo-heading");
  const identity = element("div", "kibo-identity");
  const title = element("h2", "kibo-name", name);
  title.lang = language;
  identity.append(title);
  if (implemented === false)
    identity.append(element("span", "kibo-unimplemented", "未実装"));

  const icons = element("div", "kibo-elements");
  for (const value of elements.length ? elements : ["未確認"]) {
    const attribute = element("span", "kibo-element");
    const label = value === "未確認" ? "属性未確認" : `${value}属性`;
    attribute.dataset.trait = value;
    attribute.title = label;
    attribute.setAttribute("role", "img");
    attribute.setAttribute("aria-label", label);
    const icon = cloneKiboIcon(value);
    if (icon) attribute.append(icon);
    icons.append(attribute);
  }
  identity.append(icons);
  heading.append(identity);
  if (number)
    heading.append(element("span", "number", formatKiboNumber(number)));
  return heading;
}
