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

type TextRange = { start: number; end: number };

function keywordReferences(
  text: string,
  keywords: Readonly<Record<string, string>>,
) {
  const references: (TextRange & { term: string; heading: boolean })[] = [];
  const referencedTerms = new Set<string>();
  for (const match of text.matchAll(
    /「([^「」『』\n]+)」|『([^「」『』\n]+)』/gu,
  )) {
    const term = match[1] ?? match[2];
    if (!Object.hasOwn(keywords, term)) continue;
    const start = match.index + 1;
    const end = start + term.length;
    const heading =
      /[：:]/u.test(text.charAt(match.index + match[0].length)) &&
      /(?:^|[。\n])[ \t]*$/u.test(text.slice(0, match.index));
    if (!heading) referencedTerms.add(term);
    references.push({ start, end, term, heading });
  }
  return references.filter(
    ({ term, heading }) => !heading || !referencedTerms.has(term),
  );
}

function matchRanges(
  text: string,
  matches: string[],
  references: TextRange[],
  amounts: TextRange[],
) {
  const containingTerm = (offset: number) =>
    references.find(({ start, end }) => start < offset && offset < end);
  const expand = ({ start, end }: TextRange): TextRange => ({
    start: containingTerm(start)?.start ?? start,
    end: containingTerm(end)?.end ?? end,
  });
  const ranges = amounts.map(expand);
  for (const match of new Set(matches)) {
    if (!match) continue;
    for (
      let start = text.indexOf(match);
      start !== -1;
      start = text.indexOf(match, start + match.length)
    ) {
      ranges.push(expand({ start, end: start + match.length }));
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
  amounts: TextRange[] = [],
) {
  const references = Object.keys(keywords).length
    ? keywordReferences(text, keywords)
    : [];
  const description = element("p", "skill-description");
  target.append(description);

  let offset = 0;
  let nextReference = 0;
  function appendDescriptionText(node: HTMLElement, end: number) {
    while (nextReference < references.length) {
      const reference = references[nextReference];
      if (reference.start >= end) break;
      appendText(node, text.slice(offset, reference.start), primary);
      const { trigger, tooltip } = keyword(
        reference.term,
        keywords[reference.term],
      );
      node.append(trigger);
      target.append(tooltip);
      offset = reference.end;
      nextReference++;
    }
    appendText(node, text.slice(offset, end), primary);
    offset = end;
  }

  for (const { start, end } of matchRanges(
    text,
    matches,
    references,
    amounts,
  )) {
    appendDescriptionText(description, start);
    const mark = element("mark", "skill-match");
    appendDescriptionText(mark, end);
    description.append(mark);
  }
  appendDescriptionText(description, text.length);
}
