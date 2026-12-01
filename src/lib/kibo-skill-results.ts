import "../styles/kibo-skill-results.css";
import { cloneKiboIcon } from "./dom";
import type { KiboSkill } from "./kibo-search";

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

type SkillLevel = KiboSkill["variants"][number]["levels"][number];

function levelFacts(level: SkillLevel, includeEnergy: boolean) {
  const facts = new Set<string>();
  if (includeEnergy && level.power !== undefined)
    facts.add(`エネルギー ${level.power}`);
  for (const { tag, detail } of level.effects ?? []) {
    if (tag === "ダメージ" && detail && !detail.includes("ダメージ")) {
      facts.add(
        detail.includes("%分")
          ? detail.replace("%分", "%分のダメージ")
          : `${tag}（${detail}）`,
      );
    } else if (detail || tag) {
      facts.add(detail || tag);
    }
  }
  return [...facts];
}

function levelGroup(label: string, facts: string[], primary: boolean) {
  const row = element("div", primary ? "skill-effects" : "skill-level");
  if (label) row.append(element("span", "skill-level-label", label));
  const values = element("ul", "skill-level-facts");
  for (const fact of facts) {
    const item = element("li", "skill-fact");
    if (primary) {
      for (const part of fact.split(
        /(\d+(?:\.\d+)?(?:%|秒|回(?!復)|枚|層)?)/u,
      )) {
        item.append(
          /^\d/u.test(part) ? element("strong", "skill-amount", part) : part,
        );
      }
    } else {
      item.textContent = fact;
    }
    values.append(item);
  }
  row.append(values);
  return row;
}

function skillLevels(
  row: HTMLElement,
  skill: KiboSkill,
  includeEnergy: boolean,
) {
  const details = element("details", "skill-details");
  const variants = new Set<string>();
  for (const { levels } of skill.variants) {
    const groups: { first?: number; last?: number; facts: string[] }[] = [];
    for (const level of levels.toSorted(
      (a, b) => (a.level ?? -1) - (b.level ?? -1),
    )) {
      const facts = levelFacts(level, includeEnergy);
      const previous = groups.at(-1);
      if (
        previous?.last !== undefined &&
        previous.last + 1 === level.level &&
        facts.length === previous.facts.length &&
        facts.every((fact, i) => previous.facts[i] === fact)
      ) {
        previous.last = level.level;
      } else {
        groups.push({ first: level.level, last: level.level, facts });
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
        ),
      );
    }
    if (highest.first === highest.last) groups.pop();
    else if (highest.last !== undefined) highest.last--;
    for (const { first, last, facts } of groups) {
      if (!facts.length) continue;
      const label =
        first === undefined
          ? ""
          : first === last
            ? `Lv.${first}`
            : `Lv.${first}〜${last}`;
      details.append(levelGroup(label, facts, false));
    }
  }
  if (details.childElementCount) {
    details.prepend(element("summary", "skill-details-toggle", "詳細情報"));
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

function skillRow(skill: KiboSkill) {
  const row = element("li", "skill-row");
  const heading = element("div", "skill-row-heading");
  const name = skill.titleJa || skill.title;
  const title = element("h4", "skill-title", name);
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
  skillLevels(row, skill, energy === undefined);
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
