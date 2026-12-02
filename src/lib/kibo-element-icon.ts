import { cloneKiboIcon, element } from "./dom";

export function kiboElementIcon(attribute: string, label?: string) {
  const icon = element("span", "kibo-element");
  icon.dataset.trait = attribute;
  icon.append(cloneKiboIcon(attribute) ?? attribute);
  if (label) {
    icon.setAttribute("role", "img");
    icon.setAttribute("aria-label", label);
    icon.title = label;
  } else {
    icon.setAttribute("aria-hidden", "true");
  }
  return icon;
}
