import "../styles/kibo-skill-results.css";
import { cloneKiboIcon } from "./dom";
import { type KiboSkill, skillEffects } from "./kibo-search";

type KiboSkillResult = {
  number: string;
  name: string;
  language: "ja" | "zh-CN";
  battleSkills: KiboSkill[];
  fightSkills: KiboSkill[];
};

const categoryNames: Record<string, string> = {
  特技: "特殊スキル",
  技能: "スキル",
  合击: "協力攻撃",
  特性: "特性",
};

function element<K extends keyof HTMLElementTagNameMap>(
  tag: K,
  className: string,
  text?: string,
) {
  const node = document.createElement(tag);
  node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
}

function levelGroups(
  levels: KiboSkill["variants"][number]["levels"],
  showEnergy: boolean,
) {
  const groups: { first?: number; last?: number; facts: string[] }[] = [];
  for (const { level, power: energy, effects } of levels) {
    const facts = Array.from(
      new Set((effects ?? []).map((effect) => effect.detail).filter(Boolean)),
    );
    if (showEnergy && energy !== undefined)
      facts.unshift(`エネルギー ${energy}`);
    if (!facts.length) continue;
    const previous = groups.at(-1);
    if (
      previous &&
      previous.last !== undefined &&
      level === previous.last + 1 &&
      facts.length === previous.facts.length &&
      facts.every((fact, index) => fact === previous.facts[index])
    ) {
      previous.last = level;
    } else {
      groups.push({ first: level, last: level, facts });
    }
  }
  return groups;
}

function skillDetails(skill: KiboSkill, showEnergy: boolean) {
  const details = element("details", "skill-details");
  const variants = new Set<string>();
  for (const variant of skill.variants) {
    const groups = levelGroups(variant.levels, showEnergy);
    const key = JSON.stringify(groups);
    if (!groups.length || variants.has(key)) continue;
    variants.add(key);
    const rows = element("ul", "skill-levels");
    for (const { first, last, facts } of groups) {
      const row = element("li", "skill-level");
      if (first !== undefined) {
        const range = first === last ? first : `${first}〜${last}`;
        row.append(element("span", "skill-level-label", `Lv.${range}`));
      }
      const values = element("ul", "skill-level-facts");
      for (const fact of facts)
        values.append(element("li", "skill-fact", fact));
      row.append(values);
      rows.append(row);
    }
    details.append(rows);
  }
  if (!details.childElementCount) return;
  details.prepend(element("summary", "skill-details-toggle", "詳細情報"));
  return details;
}

function skillStat(label: string, value: string) {
  const stat = element("span", "skill-stat");
  stat.title = label;
  stat.append(element("span", "sr-only", `${label} `));
  const icon = cloneKiboIcon(label);
  if (icon) stat.append(icon);
  stat.append(value);
  return stat;
}

function skillRow(skill: KiboSkill) {
  const row = element("li", "skill-row");
  const heading = element("div", "skill-row-heading");
  const title = element("h4", "skill-title", skill.title);
  title.lang = "zh-CN";
  heading.append(title);
  if (skill.category) {
    const category = element(
      "span",
      "skill-category",
      categoryNames[skill.category] ?? skill.category,
    );
    heading.append(category);
  }
  if (skill.cooldownSeconds !== undefined) {
    heading.append(skillStat("クールタイム", `${skill.cooldownSeconds}秒`));
  }
  const energies = new Set(
    skill.variants.flatMap(({ levels }) => levels.map(({ power }) => power)),
  );
  const energy =
    energies.size === 1 ? energies.values().next().value : undefined;
  if (energy !== undefined) {
    heading.append(skillStat("エネルギー", String(energy)));
  }
  row.append(heading);
  const tags = new Set(
    skillEffects(skill)
      .map(({ tag }) => tag)
      .filter(Boolean),
  );
  if (tags.size) {
    const effects = element("ul", "skill-tags");
    effects.setAttribute("aria-label", "効果");
    for (const tag of tags) effects.append(element("li", "skill-tag", tag));
    row.append(effects);
  }
  const details = skillDetails(skill, energy === undefined);
  if (details) row.append(details);
  return row;
}

function skillGroup(label: string, skills: KiboSkill[], showHeading: boolean) {
  const group = element("div", "skill-group");
  const rows = element("ul", "skill-rows");
  rows.append(...skills.map(skillRow));
  group.append(
    element("h3", showHeading ? "skill-mode" : "sr-only", label),
    rows,
  );
  return group;
}

export function renderKiboSkillResults(
  list: HTMLUListElement,
  results: KiboSkillResult[],
): void {
  list.classList.add("kibo-skill-results");
  const items = results.map(
    ({ number, name, language, battleSkills, fightSkills }) => {
      const item = element("li", "skill-result");
      const heading = element("div", "skill-result-heading");
      const title = element("h2", "skill-result-name", name);
      title.lang = language;
      heading.append(title);
      if (number) {
        const badge = element("span", "number");
        badge.append(element("span", "sr-only", "図鑑番号 "), number);
        heading.append(badge);
      }
      item.append(heading);
      if (battleSkills.length)
        item.append(
          skillGroup("キボ戦闘スキル", battleSkills, fightSkills.length > 0),
        );
      if (fightSkills.length)
        item.append(
          skillGroup(
            "キボファイトスキル",
            fightSkills,
            battleSkills.length > 0,
          ),
        );
      return item;
    },
  );
  list.replaceChildren(...items);
}
