import { matchesKiboName } from "./kibo.ts";

export type KiboSkillEffect = {
  tag: string;
  category: "攻撃" | "回復" | "強化" | "弱体・妨害" | "刻印" | "その他";
  detail: string;
};

export type KiboSkill = {
  title: string;
  titleJa?: string;
  category?: string;
  cooldownSeconds?: number;
  variants: {
    levels: { level?: number; power?: number; effects?: KiboSkillEffect[] }[];
  }[];
};

export type KiboSelection = { values: string[]; mode: "or" | "and" };

export type KiboFilters = {
  elements: KiboSelection;
  jobs: KiboSelection;
  growthStage: string;
  rideable: string;
  starColor: string;
  type: string;
  battleEffects: KiboSelection;
  fightEffects: KiboSelection;
};

type SkillEffectOption = Pick<KiboSkillEffect, "tag" | "category">;

export type KiboFilterOptions = {
  elements: string[];
  jobs: string[];
  growthStages: string[];
  types: string[];
  battleEffects: SkillEffectOption[];
  fightEffects: SkillEffectOption[];
};

export type KiboSearchEntry = {
  names: string[];
  elements: string[];
  jobs: string[];
  growthStage: string | null;
  rideable: boolean | null;
  starColor: boolean | null;
  type: string | null;
  battleSkills: KiboSkill[];
  fightSkills: KiboSkill[];
};

export function emptyKiboFilters(): KiboFilters {
  return {
    elements: { values: [], mode: "or" },
    jobs: { values: [], mode: "or" },
    growthStage: "",
    rideable: "",
    starColor: "",
    type: "",
    battleEffects: { values: [], mode: "or" },
    fightEffects: { values: [], mode: "or" },
  };
}

function matchesSelection(values: string[], selection: KiboSelection) {
  const includes = (value: string) => values.includes(value);
  return (
    selection.values.length === 0 ||
    (selection.mode === "and"
      ? selection.values.every(includes)
      : selection.values.some(includes))
  );
}

function availability(value: boolean | null) {
  if (value === null) return "unknown";
  return value ? "yes" : "no";
}

export function skillEffects(skill: KiboSkill) {
  return skill.variants.flatMap(({ levels }) =>
    levels.flatMap(({ effects }) => effects ?? []),
  );
}

function matchesEffects(skills: KiboSkill[], selection: KiboSelection) {
  return (
    selection.values.length === 0 ||
    matchesSelection(
      skills.flatMap(skillEffects).map(({ tag }) => tag),
      selection,
    )
  );
}

export function matchingKiboSkills(
  skills: KiboSkill[],
  selection: KiboSelection,
) {
  return skills.filter((skill) =>
    skillEffects(skill).some(({ tag }) => selection.values.includes(tag)),
  );
}

export function matchesKibo(
  kibo: KiboSearchEntry,
  query: string,
  filters: KiboFilters,
) {
  return (
    kibo.names.some((name) => matchesKiboName(name, query)) &&
    matchesSelection(kibo.elements, filters.elements) &&
    matchesSelection(kibo.jobs, filters.jobs) &&
    (!filters.growthStage || kibo.growthStage === filters.growthStage) &&
    (!filters.rideable || availability(kibo.rideable) === filters.rideable) &&
    (!filters.starColor ||
      availability(kibo.starColor) === filters.starColor) &&
    (!filters.type || kibo.type === filters.type) &&
    matchesEffects(kibo.battleSkills, filters.battleEffects) &&
    matchesEffects(kibo.fightSkills, filters.fightEffects)
  );
}

function effectOptions(skills: KiboSkill[]) {
  const options = new Map<string, SkillEffectOption>();
  for (const { tag, category } of skills.flatMap(skillEffects)) {
    options.set(tag, { tag, category });
  }
  return [...options.values()];
}

export function kiboFilterOptions(kibos: KiboSearchEntry[]): KiboFilterOptions {
  const types = new Set(kibos.map((kibo) => kibo.type));
  const stages = new Set(kibos.map((kibo) => kibo.growthStage));
  return {
    elements: [...new Set(kibos.flatMap((kibo) => kibo.elements))],
    jobs: [...new Set(kibos.flatMap((kibo) => kibo.jobs))],
    growthStages: ["幼体期", "成長期", "成熟期", "超限体"].filter((stage) =>
      stages.has(stage),
    ),
    types: ["攻撃", "一撃", "回復", "支援"].filter((type) => types.has(type)),
    battleEffects: effectOptions(kibos.flatMap((kibo) => kibo.battleSkills)),
    fightEffects: effectOptions(kibos.flatMap((kibo) => kibo.fightSkills)),
  };
}
