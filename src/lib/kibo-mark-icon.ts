import "../styles/kibo-mark-icon.css";
import { cloneKiboIcon, element } from "./dom";

const markColors = new Map([
  ["火", "#fa5759"],
  ["水", "#35c6ff"],
  ["氷", "#10c8ba"],
  ["風", "#ffad26"],
  ["木", "#36d756"],
  ["地", "#ed8850"],
  ["雷", "#6575ff"],
  ["光", "#ffd44b"],
  ["闇", "#a04dfa"],
]);

export function cloneKiboMarkIcon(attribute: string) {
  const color = markColors.get(attribute);
  if (!color) return;
  const icon = element("span", "kibo-mark-icon");
  icon.setAttribute("aria-hidden", "true");
  icon.style.setProperty("--mark-color", color);
  icon.append(cloneKiboIcon(attribute) ?? attribute);
  return icon;
}
