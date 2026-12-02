import { kiboElements, kiboJobs, matchesKiboName } from "./kibo.ts";

const jobOrder = Object.values(kiboJobs);
const growthStages = ["幼体期", "成長期", "成熟期", "超限体"];

export const growthStageComparisons = ["以上", "一致", "以下"] as const;
export const defaultGrowthStageComparison = "一致";
export const selectionModes = ["and", "or"] as const;
export const [defaultSelectionMode] = selectionModes;

const hpRecoveryFilters = new Map([
  ["味方のHP回復", ["味方のHP回復", "敵味方全員のHP回復"]],
  ["自身のHP回復", ["自身のHP回復", "敵味方全員のHP回復"]],
]);

export type KiboSkillEffect = {
  tag: string;
  category:
    | "攻撃"
    | "回復"
    | "強化"
    | "弱体・妨害"
    | "刻印"
    | "特殊スタック"
    | "その他";
  text: string;
};

export type KiboSkillCategory = "special" | "skill" | "cooperation" | "trait";

export type KiboSkill = {
  titleJa: string;
  category: KiboSkillCategory;
  cooldownSeconds?: number;
  variants: {
    levels: {
      level?: number;
      power?: number;
      description: string;
      effects?: KiboSkillEffect[];
      keywords?: Record<string, string>;
    }[];
  }[];
};

export type KiboSelection = {
  values: string[];
  mode: (typeof selectionModes)[number];
};

export type KiboFilters = {
  elements: KiboSelection;
  jobs: KiboSelection;
  growthStage: string;
  growthStageComparison: (typeof growthStageComparisons)[number];
  rideable: string;
  starColor: string;
  type: string;
  battleEffects: KiboSelection;
  fightEffects: KiboSelection;
};

export type KiboMarkEffect = { element: string; action: "付与" | "消費" };

type SkillEffectOption = {
  tag: string;
  label?: string;
  mark?: KiboMarkEffect;
};
type SkillEffectOptionGroup = { title?: string; options: SkillEffectOption[] };
type SkillEffectOptionCategory = {
  title: string;
  groups: SkillEffectOptionGroup[];
  wrapGroups?: boolean;
};

function effectGroup(tags: string[], title?: string): SkillEffectOptionGroup {
  return { title, options: tags.map((tag) => ({ tag })) };
}

function markGroup(action: KiboMarkEffect["action"]): SkillEffectOptionGroup {
  return {
    title: action,
    options: kiboElements.map((element) => ({
      tag: `${element}の刻印${action}`,
      mark: { element, action },
    })),
  };
}

function stackGroup(name: string, actions: string[]): SkillEffectOptionGroup {
  return {
    title: name,
    options: actions.map((label) => ({
      tag: `${name}${label}`,
      label,
    })),
  };
}

const effectLayout: SkillEffectOptionCategory[] = [
  { title: "攻撃", groups: [effectGroup(["ダメージ", "体勢ゲージダメージ"])] },
  {
    title: "強化",
    groups: [
      effectGroup(
        [
          "攻撃力上昇",
          "与ダメージ上昇",
          "特殊スキルダメージ上昇",
          "会心率上昇",
          "会心ダメージ上昇",
          "防御貫通上昇",
          "ブレイク効率上昇",
        ],
        "攻撃",
      ),
      effectGroup(
        [
          "防御力上昇",
          "被ダメージ低下",
          "シールド付与",
          "シールド効果上昇",
          "最大HP上昇",
          "自身のHP回復効果上昇",
          "味方のHP回復効果上昇",
          "自身のHP回復",
          "味方のHP回復",
        ],
        "防御",
      ),
      effectGroup(
        [
          "エネルギー回復",
          "エネルギー回復量上昇",
          "エネルギー回復効率上昇",
          "配置コスト回復",
          "移動速度上昇",
        ],
        "その他",
      ),
    ],
  },
  {
    title: "弱体・妨害",
    groups: [
      effectGroup([
        "攻撃力低下",
        "防御力低下",
        "アーマーブレイク",
        "被ダメージ上昇",
        "最大HP低下",
        "移動速度低下",
        "減速",
        "引き寄せ",
        "ノックバック",
        "挑発",
        "敵のHP回復",
      ]),
      effectGroup([
        "着火",
        "燃焼",
        "寒冷",
        "凍結",
        "凍傷",
        "感電",
        "毒",
        "腐食",
        "裂傷",
      ]),
    ],
  },
  { title: "刻印", groups: [markGroup("付与"), markGroup("消費")] },
  {
    title: "特殊スタック",
    wrapGroups: true,
    groups: [
      stackGroup("湿気", ["付与", "消費", "解除"]),
      stackGroup("縁", ["獲得"]),
      stackGroup("くすぶる怒火", ["獲得"]),
      stackGroup("怒火", ["獲得"]),
      stackGroup("蓄風", ["獲得"]),
    ],
  },
  { title: "その他", groups: [effectGroup(["自傷", "天候変化"])] },
];

export type KiboFilterOptions = {
  elements: string[];
  jobs: string[];
  growthStages: string[];
  types: string[];
  battleEffects: SkillEffectOptionCategory[];
  fightEffects: SkillEffectOptionCategory[];
};

export type KiboSearchEntry = {
  names: string[];
  elements: string[];
  jobs: string[];
  growthStage: string | null;
  rideable: boolean | null;
  starColor: boolean;
  type: string | null;
  battleSkills: KiboSkill[];
  fightSkills: KiboSkill[];
};

export function emptyKiboFilters(): KiboFilters {
  return {
    elements: { values: [], mode: defaultSelectionMode },
    jobs: { values: [], mode: defaultSelectionMode },
    growthStage: "",
    growthStageComparison: defaultGrowthStageComparison,
    rideable: "",
    starColor: "",
    type: "",
    battleEffects: { values: [], mode: defaultSelectionMode },
    fightEffects: { values: [], mode: defaultSelectionMode },
  };
}

export function sameFilterValues(a: string[], b: string[]) {
  return a.length === b.length && a.every((value, index) => value === b[index]);
}

function matchesSelection(
  values: string[],
  selection: KiboSelection,
  matches = (value: string, selected: string) => value === selected,
) {
  const includes = (selected: string) =>
    values.some((value) => matches(value, selected));
  return (
    selection.values.length === 0 ||
    (selection.mode === "and"
      ? selection.values.every(includes)
      : selection.values.some(includes))
  );
}

function availability(value: boolean | null) {
  if (value === null) return null;
  return value ? "yes" : "no";
}

function matchesGrowthStage(
  stage: string | null,
  { growthStage, growthStageComparison }: KiboFilters,
) {
  if (!growthStage) return true;
  const rank = growthStages.indexOf(stage ?? "");
  const selectedRank = growthStages.indexOf(growthStage);
  if (rank === -1 || selectedRank === -1) return false;
  if (growthStageComparison === "以上") return rank >= selectedRank;
  if (growthStageComparison === "以下") return rank <= selectedRank;
  return rank === selectedRank;
}

function skillEffects(skill: KiboSkill) {
  return skill.variants.flatMap(({ levels }) =>
    levels.flatMap(({ effects }) => effects ?? []),
  );
}

export function matchesSkillEffectTag(effectTag: string, selectedTag: string) {
  return (
    hpRecoveryFilters.get(selectedTag)?.includes(effectTag) ??
    effectTag === selectedTag
  );
}

function matchesEffects(skills: KiboSkill[], selection: KiboSelection) {
  return (
    selection.values.length === 0 ||
    matchesSelection(
      skills.flatMap(skillEffects).map(({ tag }) => tag),
      selection,
      matchesSkillEffectTag,
    )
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
    matchesGrowthStage(kibo.growthStage, filters) &&
    (!filters.rideable || availability(kibo.rideable) === filters.rideable) &&
    (!filters.starColor ||
      availability(kibo.starColor) === filters.starColor) &&
    (!filters.type || kibo.type === filters.type) &&
    matchesEffects(kibo.battleSkills, filters.battleEffects) &&
    matchesEffects(kibo.fightSkills, filters.fightEffects)
  );
}

function sortedOptions(values: string[], order: Iterable<string>) {
  const remaining = new Set(values);
  return [
    ...Array.from(order).filter((value) => remaining.delete(value)),
    ...Array.from(remaining).sort((a, b) => a.localeCompare(b, "ja")),
  ];
}

export function sortedKiboJobs(values: string[]) {
  return sortedOptions(values, jobOrder);
}

function effectOptions(skills: KiboSkill[]): SkillEffectOptionCategory[] {
  const categoriesByTag = new Map(
    skills.flatMap(skillEffects).map(({ tag, category }) => [tag, category]),
  );
  const tags = [...categoriesByTag.keys()];
  const hasMarks = [...categoriesByTag.values()].includes("刻印");
  const categories: SkillEffectOptionCategory[] = effectLayout.map(
    (category) => ({
      ...category,
      groups: category.groups
        .map(({ title, options }) => ({
          title,
          options: options.filter(
            ({ tag, mark }) =>
              (mark && hasMarks) ||
              tags.some((value) => matchesSkillEffectTag(value, tag)),
          ),
        }))
        .filter(({ options }) => options.length),
    }),
  );
  const options = categories.flatMap(({ groups }) =>
    groups.flatMap(({ options }) => options),
  );
  const remaining = [...categoriesByTag].filter(
    ([tag]) =>
      tag !== "HP回復" &&
      !options.some((option) => matchesSkillEffectTag(tag, option.tag)),
  );
  for (const [title, entries] of Map.groupBy(
    remaining,
    ([, category]) => category,
  )) {
    const group = effectGroup(
      sortedOptions(
        entries.map(([tag]) => tag),
        [],
      ),
    );
    const category = categories.find((category) => category.title === title);
    if (category) category.groups.push(group);
    else categories.splice(-1, 0, { title, groups: [group] });
  }
  return categories.filter(({ groups }) => groups.length > 0);
}

export function kiboFilterOptions(kibos: KiboSearchEntry[]): KiboFilterOptions {
  const types = new Set(kibos.map((kibo) => kibo.type));
  const stages = new Set(kibos.map((kibo) => kibo.growthStage));
  return {
    elements: sortedOptions(
      kibos.flatMap((kibo) => kibo.elements),
      kiboElements,
    ),
    jobs: sortedKiboJobs(kibos.flatMap((kibo) => kibo.jobs)),
    growthStages: growthStages.filter((stage) => stages.has(stage)),
    types: ["攻撃", "一撃", "回復", "支援"].filter((type) => types.has(type)),
    battleEffects: effectOptions(kibos.flatMap((kibo) => kibo.battleSkills)),
    fightEffects: effectOptions(kibos.flatMap((kibo) => kibo.fightSkills)),
  };
}
