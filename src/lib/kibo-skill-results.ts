import "../styles/kibo-skill-results.css";
import { cloneKiboIcon, element } from "./dom";
import {
  type KiboFilters,
  type KiboSearchEntry,
  type KiboSkill,
  type KiboSkillCategory,
  type KiboSkillSelection,
  matchesSkillAmount,
  matchesSkillEffectTag,
  maximumSkillLevel,
  sameFilterValues,
  sameSkillAmounts,
  tagOnlySkillEffects,
} from "./kibo-search";
import { appendSkillDescription } from "./kibo-skill-keywords";
import { skillValues } from "./kibo-skill-values";

const categoryNames: Record<KiboSkillCategory, string> = {
  special: "特殊スキル",
  skill: "スキル",
  cooperation: "協力攻撃",
  trait: "特性",
};

type SkillLevel = KiboSkill["variants"][number]["levels"][number];
type SkillLevelDisplay = Pick<
  SkillLevel,
  "description" | "power" | "keywords"
> & {
  matches: string[];
  amountMatches: { start: number; end: number }[];
};

function levelGroup(
  label: string,
  { description, keywords, matches, amountMatches, power }: SkillLevelDisplay,
  primary: boolean,
) {
  const row = element("div", primary ? "skill-effects" : "skill-level");
  if (label) row.append(element("span", "skill-level-label", label));
  const content = element("div", "skill-level-content");
  if (power !== undefined)
    content.append(element("p", undefined, `エネルギー ${power}`));
  appendSkillDescription(
    content,
    description,
    primary,
    matches,
    keywords,
    amountMatches,
  );
  row.append(content);
  return row;
}

function skillLevels(
  row: HTMLElement,
  skill: KiboSkill,
  includeEnergy: boolean,
  selection: KiboSkillSelection,
) {
  const selectedTags = tagOnlySkillEffects(selection);
  const amounts = selection.amounts ?? [];
  const history: { label: string; display: SkillLevelDisplay }[] = [];
  const variants = new Set<string>();
  for (const { levels } of skill.variants) {
    const maximum = amounts.length ? maximumSkillLevel(levels) : undefined;
    const groups: {
      first?: number;
      last?: number;
      display: SkillLevelDisplay;
      key: string;
    }[] = [];
    for (const level of levels.toSorted(
      (a, b) => (a.level ?? -1) - (b.level ?? -1),
    )) {
      const { description, effects, keywords } = level;
      const display = {
        description,
        keywords,
        power: includeEnergy ? level.power : undefined,
        matches: (effects ?? [])
          .filter(({ tag }) =>
            selectedTags.some((selected) =>
              matchesSkillEffectTag(tag, selected),
            ),
          )
          .map(({ text }) => text),
        amountMatches:
          level === maximum
            ? skillValues(level)
                .filter((value) =>
                  amounts.some((amount) => matchesSkillAmount(value, amount)),
                )
                .map(({ start, end }) => ({ start, end }))
            : [],
      };
      const key = JSON.stringify(display);
      const previous = groups.at(-1);
      if (
        previous?.last !== undefined &&
        previous.last + 1 === level.level &&
        previous.key === key
      ) {
        previous.last = level.level;
      } else {
        groups.push({
          first: level.level,
          last: level.level,
          display,
          key,
        });
      }
    }
    const key = JSON.stringify(
      groups.map(({ first, last, key }) => [first, last, key]),
    );
    if (variants.has(key)) continue;
    variants.add(key);
    const highest = groups.at(-1);
    if (!highest) continue;
    row.append(
      levelGroup(
        highest.last === undefined ? "" : `Lv.${highest.last}`,
        highest.display,
        true,
      ),
    );
    if (highest.first === highest.last) groups.pop();
    else if (highest.last !== undefined) highest.last--;
    for (const { first, last, display } of groups) {
      const label =
        first === undefined
          ? ""
          : first === last
            ? `Lv.${first}`
            : `Lv.${first}〜${last}`;
      history.push({ label, display });
    }
  }
  if (history.length) {
    const details = element("details", "skill-details");
    details.append(element("summary", "skill-details-toggle", "詳細情報"));
    details.addEventListener("toggle", function showHistory() {
      if (!details.open) return;
      for (const { label, display } of history)
        details.append(levelGroup(label, display, false));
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

function skillRow(skill: KiboSkill, selection: KiboSkillSelection) {
  const row = element("li", "skill-row");
  const heading = element("div", "skill-row-heading");
  const name = skill.titleJa;
  const title = element("h3", "skill-title", name);
  const identity = element("div", "skill-identity");
  identity.append(title);
  heading.append(identity);
  const category = categoryNames[skill.category];
  if (category && category !== name)
    identity.append(element("span", "skill-category", category));
  const isTrait = skill.category === "trait";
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
  skillLevels(row, skill, energy === undefined, selection);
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
  const unfiltered: KiboSkillSelection = { values: [], mode: "and" };
  let selections = [unfiltered, unfiltered];
  let selected = 0;

  function showSkills() {
    const panel = panels[selected];
    if (!details.open || panel.hasChildNodes()) return;
    const rows = element("ul", "skill-rows");
    for (const skill of skills[selected])
      rows.append(skillRow(skill, selections[selected]));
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
    const next = [battleEffects, fightEffects];
    for (const [i, selection] of next.entries()) {
      if (
        !sameFilterValues(selection.values, selections[i].values) ||
        !sameSkillAmounts(selection.amounts, selections[i].amounts)
      ) {
        panels[i].replaceChildren();
      }
    }
    selections = next;
    const battle = battleEffects.values.length || battleEffects.amounts?.length;
    const fight = fightEffects.values.length || fightEffects.amounts?.length;
    details.open = !!(battle || fight);
    selectTab(!battle && fight ? 1 : 0);
  };
}
