export function skillPassages(description: string) {
  const headings = description.matchAll(
    /(?:^|(?<=[。\n]))[ \t]*[「『]([^」』\n]+)[」』][：:]/gu,
  );
  const passages: { term?: string; text: string }[] = [];
  let start = 0;
  let term: string | undefined;
  for (const heading of headings) {
    passages.push({
      term,
      text: description.slice(start, heading.index).trim(),
    });
    term = heading[1];
    start = heading.index + heading[0].length;
  }
  passages.push({ term, text: description.slice(start).trim() });
  return passages;
}

export function readSkillKeywords(description: string): Record<string, string> {
  return Object.fromEntries(
    skillPassages(description).flatMap(({ term, text }) =>
      term && text ? [[term, text]] : [],
    ),
  );
}
