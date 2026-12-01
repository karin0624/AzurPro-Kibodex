import { cloneKiboIcon, element } from "./dom";
import { formatKiboNumber } from "./kibo";

export type KiboHeading = {
  number: string;
  name: string;
  language: "ja" | "zh-CN";
  elements: string[];
  type: string | null;
};

export function kiboHeading({
  number,
  name,
  language,
  elements,
  type,
}: KiboHeading) {
  const heading = element("div", "kibo-heading");
  const identity = element("div", "kibo-identity");
  const title = element("h2", undefined, name);
  title.lang = language;
  identity.append(title);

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
  const meta = element("div", "kibo-meta");
  if (number) meta.append(element("span", "number", formatKiboNumber(number)));
  const value = type ?? "未確認";
  const kind = element("span", "kibo-type");
  kind.dataset.trait = value;
  kind.append(element("span", "sr-only", "タイプ "));
  const icon = cloneKiboIcon(value) ?? cloneKiboIcon("未確認");
  if (icon) kind.append(icon);
  kind.append(value);
  meta.append(kind);
  heading.append(meta, identity);
  return heading;
}
