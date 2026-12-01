import "../styles/kibo-skill-keywords.css";
import { element } from "./dom";

if (!("interestForElement" in HTMLButtonElement.prototype)) {
  void import("interestfor");
}

let nextKeywordId = 0;

function appendKeyword(target: HTMLElement, term: string, definition: string) {
  const id = `skill-keyword-${++nextKeywordId}`;
  const trigger = element("button", "skill-keyword", term);
  trigger.type = "button";
  trigger.setAttribute("aria-describedby", id);
  trigger.setAttribute("interestfor", id);
  trigger.setAttribute("popovertarget", id);
  trigger.setAttribute("popovertargetaction", "show");

  const tooltip = element("span", "skill-keyword-tooltip", definition);
  tooltip.id = id;
  tooltip.setAttribute("role", "tooltip");
  tooltip.setAttribute("popover", "auto");
  target.append(trigger, tooltip);
}

function appendFactText(target: HTMLElement, text: string, primary: boolean) {
  if (!primary) {
    target.append(text);
    return;
  }
  for (const part of text.split(/(\d+(?:\.\d+)?(?:%|秒|回(?!復)|枚|層)?)/u)) {
    target.append(
      /^\d/u.test(part) ? element("strong", "skill-amount", part) : part,
    );
  }
}

export function appendSkillFact(
  target: HTMLElement,
  text: string,
  primary: boolean,
  keywords: Readonly<Record<string, string>> = {},
) {
  const terms = Object.keys(keywords)
    .sort((a, b) => b.length - a.length)
    .map((term) => term.replace(/[.*+?^${}()|[\]\\]/gu, "\\$&"));
  const parts = terms.length
    ? text.split(new RegExp(`(${terms.join("|")})`, "u"))
    : [text];
  for (const part of parts) {
    if (Object.hasOwn(keywords, part))
      appendKeyword(target, part, keywords[part]);
    else appendFactText(target, part, primary);
  }
}
