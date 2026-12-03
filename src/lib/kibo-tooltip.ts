import "../styles/kibo-skill-keywords.css";
import { element } from "./dom";

let nextTooltipId = 0;

if (
  typeof HTMLButtonElement !== "undefined" &&
  !("interestForElement" in HTMLButtonElement.prototype)
) {
  void import("interestfor");
}

export function createTooltip(trigger: HTMLButtonElement, description: string) {
  const tooltip = element("span", "skill-keyword-tooltip", description);
  tooltip.id = `kibo-tooltip-${++nextTooltipId}`;
  tooltip.setAttribute("role", "tooltip");
  tooltip.setAttribute("popover", "auto");
  trigger.type = "button";
  trigger.setAttribute("aria-describedby", tooltip.id);
  trigger.setAttribute("interestfor", tooltip.id);
  trigger.setAttribute("popovertarget", tooltip.id);
  trigger.setAttribute("popovertargetaction", "show");
  return { trigger, tooltip };
}
