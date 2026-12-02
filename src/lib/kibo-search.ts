import { kiboElements, kiboJobs, matchesKiboName } from "./kibo.ts";

const jobOrder = Object.values(kiboJobs);
const growthStages = ["幼体期", "成長期", "成熟期", "超限体"];

export const growthStageComparisons = ["以上", "一致", "以下"] as const;
export const defaultGrowthStageComparison = "一致";

const hpRecoveryFilters = new Map([
  ["HP回復", ["HP回復", "味方HP回復", "自身HP回復", "敵味方全体HP回復"]],
  ["味方HP回復", ["味方HP回復", "敵味方全体HP回復"]],
  ["自身HP回復", ["自身HP回復", "敵味方全体HP回復"]],
]);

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
    levels: {
      level?: number;
      power?: number;
      effects?: KiboSkillEffect[];
      keywords?: Record<string, string>;
    }[];
  }[];
};

export type KiboSelection = { values: string[]; mode: "or" | "and" };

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
};

function effectGroup(tags: string[]): SkillEffectOptionGroup {
  return { options: tags.map((tag) => ({ tag })) };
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

const wetOptions = ["付与", "消費", "解除"].map((label) => ({
  tag: `湿気${label}`,
  label,
}));

const effectLayout = new Map<string, SkillEffectOptionGroup[]>([
  ["攻撃", [effectGroup(["ダメージ", "体勢ゲージダメージ"])]],
  [
    "回復",
    [
      {
        options: [...hpRecoveryFilters.keys(), "敵HP回復"].map((tag) => ({
          tag,
          label: tag.replace(/HP回復$/u, "") || tag,
        })),
      },
      effectGroup(["エネルギー回復", "配置コスト回復"]),
    ],
  ],
  [
    "強化",
    [
      effectGroup([
        "攻撃力上昇",
        "与ダメージ上昇",
        "特殊スキルダメージ上昇",
        "会心率上昇",
        "会心ダメージ上昇",
        "防御貫通上昇",
        "ブレイク効率上昇",
        "防御力上昇",
        "被ダメージ低下",
        "シールド付与",
        "シールド効果上昇",
        "最大HP上昇",
        "回復効果上昇",
        "被回復効果上昇",
        "エネルギー回復量上昇",
        "エネルギー回復効率上昇",
        "移動速度上昇",
        "スタック獲得",
      ]),
    ],
  ],
  [
    "弱体・妨害",
    [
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
  ],
  ["刻印", [markGroup("付与"), markGroup("消費")]],
  ["特殊スタック", [{ title: "湿気", options: wetOptions }]],
  ["その他", [effectGroup(["自傷", "天候変化"])]],
]);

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
    growthStageComparison: defaultGrowthStageComparison,
    rideable: "",
    starColor: "",
    type: "",
    battleEffects: { values: [], mode: "or" },
    fightEffects: { values: [], mode: "or" },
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
  if (value === null) return "unknown";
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

export function skillEffects(skill: KiboSkill) {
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
  const tagsByCategory = new Map<string, Set<string>>();
  for (const effect of skills.flatMap(skillEffects)) {
    const { tag } = effect;
    const category = wetOptions.some((wet) => wet.tag === tag)
      ? "特殊スタック"
      : effect.category;
    const tags = tagsByCategory.get(category) ?? new Set<string>();
    tags.add(tag);
    tagsByCategory.set(category, tags);
  }
  const categories = sortedOptions(
    [...tagsByCategory.keys()].filter((category) => category !== "その他"),
    effectLayout.keys(),
  );
  if (tagsByCategory.has("その他")) categories.push("その他");
  return categories.map((title) => {
    const tags = Array.from(tagsByCategory.get(title) ?? []);
    const groups: SkillEffectOptionGroup[] = (effectLayout.get(title) ?? [])
      .map(({ title, options }) => ({
        title,
        options: options.filter(
          ({ tag, mark }) =>
            mark || tags.some((value) => matchesSkillEffectTag(value, tag)),
        ),
      }))
      .filter(({ options }) => options.length);
    const shown = groups.flatMap(({ options }) => options);
    const remaining = tags.filter(
      (value) => !shown.some(({ tag }) => matchesSkillEffectTag(value, tag)),
    );
    if (remaining.length) {
      groups.push(
        effectGroup(remaining.sort((a, b) => a.localeCompare(b, "ja"))),
      );
    }
    return { title, groups };
  });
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
