import "../styles/kibo-skill-results.css";
import { cloneKiboIcon, element } from "./dom";
import {
  type KiboFilters,
  type KiboSearchEntry,
  type KiboSkill,
  type KiboSkillEffect,
  matchesSkillEffectTag,
  sameFilterValues,
  skillEffects,
} from "./kibo-search";
import { appendSkillFact } from "./kibo-skill-keywords";

const categoryNames: Record<string, string> = {
  特技: "特殊スキル",
  技能: "スキル",
  合击: "協力攻撃",
  特性: "特性",
};

type SkillLevel = KiboSkill["variants"][number]["levels"][number];

function effectText({ tag, detail }: KiboSkillEffect) {
  if (tag === "ダメージ" && detail && !detail.includes("ダメージ"))
    return detail.includes("%分")
      ? detail.replace("%分", "%分のダメージ")
      : `${tag}（${detail}）`;
  return detail || tag;
}

function levelFacts(level: SkillLevel, includeEnergy: boolean) {
  const facts = new Set<string>();
  if (includeEnergy && level.power !== undefined)
    facts.add(`エネルギー ${level.power}`);
  for (const effect of level.effects ?? []) {
    const text = effectText(effect);
    if (text) facts.add(text);
  }
  return [...facts];
}

function levelGroup(
  label: string,
  facts: string[],
  primary: boolean,
  matches: Set<string>,
  keywords?: SkillLevel["keywords"],
) {
  const row = element("div", primary ? "skill-effects" : "skill-level");
  if (label) row.append(element("span", "skill-level-label", label));
  const values = element("ul", "skill-level-facts");
  for (const fact of facts) {
    const item = element("li", "skill-fact");
    const content = matches.has(fact) ? element("mark", "skill-match") : item;
    appendSkillFact(content, fact, primary, keywords);
    if (content !== item) item.append(content);
    values.append(item);
  }
  row.append(values);
  return row;
}

function skillLevels(
  row: HTMLElement,
  skill: KiboSkill,
  includeEnergy: boolean,
  matches: Set<string>,
) {
  const history: {
    label: string;
    facts: string[];
    keywords?: SkillLevel["keywords"];
  }[] = [];
  const variants = new Set<string>();
  for (const { levels } of skill.variants) {
    const groups: {
      first?: number;
      last?: number;
      facts: string[];
      keywords?: SkillLevel["keywords"];
    }[] = [];
    for (const level of levels.toSorted(
      (a, b) => (a.level ?? -1) - (b.level ?? -1),
    )) {
      const facts = levelFacts(level, includeEnergy);
      const previous = groups.at(-1);
      if (
        previous?.last !== undefined &&
        previous.last + 1 === level.level &&
        JSON.stringify(previous.keywords) === JSON.stringify(level.keywords) &&
        facts.length === previous.facts.length &&
        facts.every((fact, i) => previous.facts[i] === fact)
      ) {
        previous.last = level.level;
      } else {
        groups.push({
          first: level.level,
          last: level.level,
          facts,
          keywords: level.keywords,
        });
      }
    }
    const key = JSON.stringify(groups);
    if (variants.has(key)) continue;
    variants.add(key);
    const highest = groups.at(-1);
    if (!highest) continue;
    if (highest.facts.length) {
      row.append(
        levelGroup(
          highest.last === undefined ? "" : `Lv.${highest.last}`,
          highest.facts,
          true,
          matches,
          highest.keywords,
        ),
      );
    }
    if (highest.first === highest.last) groups.pop();
    else if (highest.last !== undefined) highest.last--;
    for (const { first, last, facts, keywords } of groups) {
      if (!facts.length) continue;
      const label =
        first === undefined
          ? ""
          : first === last
            ? `Lv.${first}`
            : `Lv.${first}〜${last}`;
      history.push({ label, facts, keywords });
    }
  }
  if (history.length) {
    const details = element("details", "skill-details");
    details.append(element("summary", "skill-details-toggle", "詳細情報"));
    details.addEventListener("toggle", function showHistory() {
      if (!details.open) return;
      for (const { label, facts, keywords } of history)
        details.append(levelGroup(label, facts, false, matches, keywords));
      details.removeEventListener("toggle", showHistory);
    });
    row.append(details);
  }
}

function skillStat(label: string, value: string) {
  const stat = element("span", "skill-stat");
  stat.title = label;
  stat.dataset.stat = label;
  stat.append(element("span", "sr-only", `${label} `));
  const icon = cloneKiboIcon(label);
  if (icon) stat.append(icon);
  stat.append(value);
  return stat;
}

function skillRow(skill: KiboSkill, selectedTags: string[]) {
  const row = element("li", "skill-row");
  const heading = element("div", "skill-row-heading");
  const name = skill.titleJa || skill.title;
  const title = element("h3", "skill-title", name);
  if (!skill.titleJa && name !== "特性") title.lang = "zh-CN";
  const identity = element("div", "skill-identity");
  identity.append(title);
  heading.append(identity);
  const category =
    skill.category && (categoryNames[skill.category] ?? skill.category);
  if (category && category !== name)
    identity.append(element("span", "skill-category", category));
  const isTrait = skill.category === "特性";
  if (
    skill.cooldownSeconds !== undefined &&
    !(isTrait && skill.cooldownSeconds === 0)
  ) {
    heading.append(skillStat("クールタイム", `${skill.cooldownSeconds}秒`));
  }
  const energies = new Set(
    skill.variants.flatMap(({ levels }) => levels.map(({ power }) => power)),
  );
  const energy =
    energies.size === 1 ? energies.values().next().value : undefined;
  if (energy !== undefined && !(isTrait && energy === 0)) {
    heading.append(skillStat("エネルギー", String(energy)));
  }
  row.append(heading);
  const matches = new Set(
    skillEffects(skill)
      .filter(({ tag }) =>
        selectedTags.some((selected) => matchesSkillEffectTag(tag, selected)),
      )
      .map(effectText),
  );
  skillLevels(row, skill, energy === undefined, matches);
  return row;
}

export function setupKiboSkills(
  details: HTMLDetailsElement,
  kibo: KiboSearchEntry,
  index: number,
) {
  const skills = [kibo.battleSkills, kibo.fightSkills];
  const tabs = details.querySelectorAll<HTMLButtonElement>('[role="tab"]');
  const panels = details.querySelectorAll<HTMLElement>('[role="tabpanel"]');
  let tags: string[][] = [[], []];
  let selected = 0;

  function showSkills() {
    const panel = panels[selected];
    if (!details.open || panel.hasChildNodes()) return;
    const rows = element("ul", "skill-rows");
    for (const skill of skills[selected])
      rows.append(skillRow(skill, tags[selected]));
    panel.append(
      rows.childElementCount
        ? rows
        : element("p", "skill-empty", "スキル情報なし"),
    );
  }

  function selectTab(next: number) {
    selected = next;
    for (const [i, tab] of tabs.entries()) {
      tab.setAttribute("aria-selected", String(i === next));
      tab.tabIndex = i === next ? 0 : -1;
      panels[i].hidden = i !== next;
    }
    if (details.open && !panels[selected].hasChildNodes()) {
      window.setTimeout(showSkills, 0);
    }
  }

  for (const [i, tab] of tabs.entries()) {
    const panel = panels[i];
    tab.id = `kibo-${index}-skill-tab-${i}`;
    panel.id = `kibo-${index}-skills-${i}`;
    tab.setAttribute("aria-controls", panel.id);
    panel.setAttribute("aria-labelledby", tab.id);
    panel.tabIndex = 0;
    tab.addEventListener("click", () => selectTab(i));
    tab.addEventListener("keydown", (event) => {
      const next = { ArrowLeft: 1 - i, ArrowRight: 1 - i, Home: 0, End: 1 }[
        event.key
      ];
      if (next === undefined) return;
      event.preventDefault();
      selectTab(next);
      tabs[next].focus();
    });
  }
  selectTab(0);
  details.addEventListener("toggle", showSkills);

  return function applySkillFilters({
    battleEffects,
    fightEffects,
  }: KiboFilters) {
    const nextTags = [battleEffects.values, fightEffects.values];
    for (const [i, values] of nextTags.entries()) {
      if (!sameFilterValues(values, tags[i])) {
        panels[i].replaceChildren();
      }
    }
    tags = nextTags;
    details.open =
      battleEffects.values.length > 0 || fightEffects.values.length > 0;
    selectTab(
      !battleEffects.values.length && fightEffects.values.length ? 1 : 0,
    );
  };
}
