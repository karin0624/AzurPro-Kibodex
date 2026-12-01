import "../styles/kibo-skills.css";
import { cloneKiboIcon, element } from "./dom";
import { kiboSkillModes } from "./kibo";
import {
  type KiboFilters,
  type KiboSearchEntry,
  type KiboSkill,
  type KiboSkillEffect,
  matchesSkillEffectTag,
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
  id: string,
  label: string,
): (filters: KiboFilters) => void {
  const tabList = element("div", "skill-tabs");
  tabList.setAttribute("role", "tablist");
  tabList.setAttribute("aria-label", label);
  details.append(tabList);

  let selected = 0;
  const modes = kiboSkillModes.map(({ key, title, skills }, index) => {
    const button = element("button", "skill-tab", title);
    const panel = element("div", "skill-panel");
    button.type = "button";
    button.id = `${id}-${key}-tab`;
    panel.id = `${id}-${key}-panel`;
    button.dataset.mode = panel.dataset.mode = key;
    button.setAttribute("role", "tab");
    button.setAttribute("aria-controls", panel.id);
    panel.setAttribute("role", "tabpanel");
    panel.setAttribute("aria-labelledby", button.id);
    panel.tabIndex = 0;

    const indicator = element("span", "skill-tab-match");
    indicator.hidden = true;
    indicator.setAttribute("aria-hidden", "true");
    const icon = cloneKiboIcon("skill-tab-match");
    if (icon) indicator.append(icon);
    button.append(indicator);
    tabList.append(button);
    details.append(panel);

    let tags: string[] = [];
    function render() {
      if (panel.firstElementChild) return;
      if (kibo[skills].length) {
        const list = element("ul", "skill-rows");
        list.append(...kibo[skills].map((skill) => skillRow(skill, tags)));
        panel.append(list);
      } else {
        panel.append(element("p", "skill-empty", "未確認"));
      }
    }
    function update(values: string[]) {
      if (
        values.length === tags.length &&
        values.every((tag) => tags.includes(tag))
      )
        return;
      tags = values;
      indicator.hidden = tags.length === 0;
      if (indicator.hidden) button.removeAttribute("aria-description");
      else button.setAttribute("aria-description", "検索条件に一致");
      panel.replaceChildren();
    }

    button.addEventListener("click", () => select(index));
    button.addEventListener("keydown", (event) => {
      if (event.altKey || event.ctrlKey || event.metaKey || event.shiftKey)
        return;
      let next: number;
      switch (event.key) {
        case "ArrowLeft":
          next = (index + modes.length - 1) % modes.length;
          break;
        case "ArrowRight":
          next = (index + 1) % modes.length;
          break;
        case "Home":
          next = 0;
          break;
        case "End":
          next = modes.length - 1;
          break;
        default:
          return;
      }
      event.preventDefault();
      select(next);
      modes[next].button.focus();
    });
    return { key, button, panel, render, update };
  });

  function select(index: number) {
    selected = index;
    for (const [position, { button, panel }] of modes.entries()) {
      const active = position === index;
      button.setAttribute("aria-selected", String(active));
      button.tabIndex = active ? 0 : -1;
      panel.hidden = !active;
    }
    if (details.open) modes[selected].render();
  }

  select(0);
  details.addEventListener("toggle", () => {
    if (details.open) modes[selected].render();
  });
  return (filters) => {
    for (const { key, update } of modes) update(filters[key].values);
    const match = modes.findIndex(({ key }) => filters[key].values.length > 0);
    details.open = match !== -1;
    select(details.open ? match : 0);
  };
}
