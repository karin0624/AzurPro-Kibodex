import "../styles/kibo-skill-keywords.css";
import { element } from "./dom";

if (!("interestForElement" in HTMLButtonElement.prototype)) {
  void import("interestfor");
}

let nextKeywordId = 0;

function keyword(term: string, definition: string) {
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
  return { trigger, tooltip };
}

function appendText(target: HTMLElement, text: string, primary: boolean) {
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

type MatchRange = { start: number; end: number };

function matchRanges(text: string, matches: string[], amounts: MatchRange[]) {
  const ranges = [...amounts];
  for (const match of new Set(matches)) {
    if (!match) continue;
    for (
      let start = text.indexOf(match);
      start !== -1;
      start = text.indexOf(match, start + match.length)
    ) {
      ranges.push({ start, end: start + match.length });
    }
  }
  const merged: typeof ranges = [];
  for (const range of ranges.sort((a, b) => a.start - b.start)) {
    const previous = merged.at(-1);
    if (previous && range.start < previous.end)
      previous.end = Math.max(previous.end, range.end);
    else merged.push(range);
  }
  return merged;
}

export function appendSkillDescription(
  target: HTMLElement,
  text: string,
  primary: boolean,
  matches: string[],
  keywords: Readonly<Record<string, string>> = {},
  amounts: MatchRange[] = [],
) {
  const terms = Object.keys(keywords)
    .sort((a, b) => b.length - a.length)
    .map((term) => term.replace(/[.*+?^${}()|[\]\\]/gu, "\\$&"));
  const pattern = terms.length ? new RegExp(`(${terms.join("|")})`, "u") : null;
  const seen = new Set<string>();
  const description = element("p", "skill-description");
  target.append(description);

  function appendDescriptionText(node: HTMLElement, chunk: string) {
    for (const part of pattern ? chunk.split(pattern) : [chunk]) {
      if (Object.hasOwn(keywords, part) && !seen.has(part)) {
        const { trigger, tooltip } = keyword(part, keywords[part]);
        node.append(trigger);
        target.append(tooltip);
        seen.add(part);
      } else appendText(node, part, primary);
    }
  }

  let offset = 0;
  for (const { start, end } of matchRanges(text, matches, amounts)) {
    appendDescriptionText(description, text.slice(offset, start));
    const mark = element("mark", "skill-match");
    appendDescriptionText(mark, text.slice(start, end));
    description.append(mark);
    offset = end;
  }
  appendDescriptionText(description, text.slice(offset));
}
