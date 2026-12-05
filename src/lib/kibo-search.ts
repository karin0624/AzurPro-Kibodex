import kiboNicknames from "../../data/kibo-nicknames.json" with {
  type: "json",
};
import {
  formatKiboNumber,
  kiboElements,
  kiboJobs,
  kiboNumberCharacters,
  matchesKiboName,
  normalizeKiboName,
} from "./kibo.ts";
import type { KiboFactorFilters } from "./kibo-factors.ts";
import type { KiboJobRating } from "./kibo-job-ratings.ts";
import type { KiboRanchItem } from "./kibo-ranch.ts";
import {
  type SkillValue,
  type SkillValueMetric,
  skillValueMetrics,
  skillValues,
} from "./kibo-skill-values.ts";

const jobOrder = Object.values(kiboJobs);
export const growthStages = ["幼体期", "成長期", "成熟期", "超限体"];

export const growthStageComparisons = ["以上", "一致", "以下"] as const;
export const defaultGrowthStageComparison = "一致";
export const skillAmountComparisons = growthStageComparisons;
const skillAmountFormatter = new Intl.NumberFormat("ja-JP", {
  maximumFractionDigits: 20,
});
export const selectionModes = ["and", "or"] as const;
export const [defaultSelectionMode] = selectionModes;

const hpRecoveryFilters = new Map([
  ["味方のHP回復", ["味方のHP回復", "敵味方全員のHP回復"]],
  ["自身のHP回復", ["自身のHP回復", "敵味方全員のHP回復"]],
]);

const nicknamesByQuery = new Map(
  kiboNicknames.flatMap((nickname) =>
    nickname.aliases.map(
      (alias) => [normalizeKiboName(alias), nickname] as const,
    ),
  ),
);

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

export const jobRatingBounds = { max: "上限", min: "下限" } as const;

export type JobRatingFilter = {
  job: string;
  bound: keyof typeof jobRatingBounds;
  amount: number;
  comparison: (typeof growthStageComparisons)[number];
};

export type KiboJobSelection = KiboSelection & {
  ratings?: JobRatingFilter[];
};

export type SkillAmountFilter = {
  tag: string;
  metric: SkillValueMetric;
  amount: number;
  comparison: (typeof skillAmountComparisons)[number];
};

export type KiboSkillSelection = KiboSelection & {
  amounts?: SkillAmountFilter[];
};
export const anyMarkGrant = "刻印付与";

export type SkillAmountCategory = {
  title: string;
  options: { tag: string; metrics: SkillValueMetric[]; tags?: string[] }[];
};

export function findSkillAmountOption(
  options: SkillAmountCategory["options"],
  tag: string,
) {
  return options.find(
    (option) => option.tag === tag || option.tags?.includes(tag),
  );
}

export type KiboFilters = {
  elements: KiboSelection;
  jobs: KiboJobSelection;
  ranchItems: KiboSelection;
  growthStage: string;
  growthStageComparison: (typeof growthStageComparisons)[number];
  rideable: string;
  starColor: string;
  type: string;
  factors: KiboFactorFilters;
  battleEffects: KiboSkillSelection;
  fightEffects: KiboSkillSelection;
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
  battleAmounts: SkillAmountCategory[];
  fightAmounts: SkillAmountCategory[];
};

export type KiboSearchEntry = {
  number: string;
  name: string;
  elements: string[];
  jobs: string[];
  jobRatings?: KiboJobRating[];
  ranchItems?: KiboRanchItem[];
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
    ranchItems: { values: [], mode: defaultSelectionMode },
    growthStage: "",
    growthStageComparison: defaultGrowthStageComparison,
    rideable: "",
    starColor: "",
    type: "",
    factors: { innate: [], shiny: [] },
    battleEffects: { values: [], mode: defaultSelectionMode },
    fightEffects: { values: [], mode: defaultSelectionMode },
  };
}

export function sameFilterValues(a: string[], b: string[]) {
  return a.length === b.length && a.every((value, index) => value === b[index]);
}

export function sameJobRatingFilter(a: JobRatingFilter, b: JobRatingFilter) {
  return (
    a.job === b.job &&
    a.bound === b.bound &&
    a.amount === b.amount &&
    a.comparison === b.comparison
  );
}

export function selectedJobs({ values, ratings = [] }: KiboJobSelection) {
  return [...new Set([...values, ...ratings.map(({ job }) => job)])];
}

export function formatJobRatingFilter({
  bound,
  amount,
  comparison,
}: JobRatingFilter) {
  return `評価${jobRatingBounds[bound]} ${amount}${comparison}`;
}

export function parseSkillAmount(raw: string, metric: SkillValueMetric) {
  const { unit, integer } = skillValueMetrics[metric];
  let value = raw.normalize("NFKC").trim();
  if (!value) return null;
  if (unit && value.endsWith(unit)) value = value.slice(0, -unit.length).trim();
  if (!/^(?:\d+|\d{1,3}(?:,\d{3})+)(?:\.\d+)?$/u.test(value)) return NaN;
  const amount = Number(value.replaceAll(",", ""));
  return Number.isFinite(amount) && (!integer || Number.isSafeInteger(amount))
    ? amount
    : NaN;
}

export function formatKiboAmount(amount: number, unit: string) {
  return `${skillAmountFormatter.format(amount)}${unit}`;
}

export function formatSkillAmount({
  amount,
  metric,
  comparison,
}: SkillAmountFilter) {
  return `${formatKiboAmount(amount, skillValueMetrics[metric].unit)}${comparison}`;
}

export function sameSkillAmounts(
  a: readonly SkillAmountFilter[] = [],
  b: readonly SkillAmountFilter[] = [],
) {
  return (
    a.length === b.length &&
    a.every(({ tag, metric, amount, comparison }, index) => {
      const other = b[index];
      return (
        tag === other.tag &&
        metric === other.metric &&
        amount === other.amount &&
        comparison === other.comparison
      );
    })
  );
}

export function tagOnlySkillEffects({
  values,
  amounts = [],
}: KiboSkillSelection) {
  return values.filter((tag) => !amounts.some((amount) => amount.tag === tag));
}

function matchesSelection(
  values: string[],
  selection: KiboSelection,
  matches = (value: string, selected: string) => value === selected,
) {
  return matchesCriteria(selection.values, selection.mode, (selected) =>
    values.some((value) => matches(value, selected)),
  );
}

function matchesCriteria<T>(
  criteria: T[],
  mode: KiboSelection["mode"],
  matches: (criterion: T) => boolean,
) {
  return (
    !criteria.length ||
    (mode === "and" ? criteria.every(matches) : criteria.some(matches))
  );
}

function matchesNumber(
  value: number,
  amount: number,
  comparison: JobRatingFilter["comparison"],
) {
  if (comparison === "以上") return value >= amount;
  if (comparison === "以下") return value <= amount;
  return value === amount;
}

export function kiboJobRatingValue(
  kibo: KiboSearchEntry,
  job: string,
  bound: JobRatingFilter["bound"],
) {
  if (!kibo.jobs.includes(job)) return undefined;
  return kibo.jobRatings?.find((rating) => rating.job === job)?.[bound];
}

export function matchingJobRating(
  kibo: KiboSearchEntry,
  { job, bound, amount, comparison }: JobRatingFilter,
) {
  const value = kiboJobRatingValue(kibo, job, bound);
  return value !== undefined && matchesNumber(value, amount, comparison)
    ? value
    : undefined;
}

function matchesJobs(kibo: KiboSearchEntry, selection: KiboJobSelection) {
  if (!selection.ratings?.length) return matchesSelection(kibo.jobs, selection);
  return matchesCriteria(selectedJobs(selection), selection.mode, (job) => {
    const filter = selection.ratings?.find((rating) => rating.job === job);
    return filter
      ? matchingJobRating(kibo, filter) !== undefined
      : kibo.jobs.includes(job);
  });
}

function availability(value: boolean | null) {
  if (value === null) return null;
  return value ? "yes" : "no";
}

export function growthStageRank(stage: string | null) {
  const rank = growthStages.indexOf(stage ?? "");
  return rank === -1 ? undefined : rank;
}

function matchesGrowthStage(
  stage: string | null,
  { growthStage, growthStageComparison }: KiboFilters,
) {
  if (!growthStage) return true;
  const rank = growthStageRank(stage);
  const selectedRank = growthStageRank(growthStage);
  if (rank === undefined || selectedRank === undefined) return false;
  return matchesNumber(rank, selectedRank, growthStageComparison);
}

function skillEffects(skill: KiboSkill) {
  return skill.variants.flatMap(({ levels }) =>
    levels.flatMap(({ effects }) => effects ?? []),
  );
}

export function matchesSkillEffectTag(effectTag: string, selectedTag: string) {
  if (selectedTag === anyMarkGrant) {
    return kiboElements.some((element) => effectTag === `${element}の刻印付与`);
  }
  return (
    hpRecoveryFilters.get(selectedTag)?.includes(effectTag) ??
    effectTag === selectedTag
  );
}

type SkillLevel = KiboSkill["variants"][number]["levels"][number];

export function maximumSkillLevel(levels: SkillLevel[]) {
  if (levels.length === 1) return levels[0];
  return levels.reduce<SkillLevel | undefined>(
    (highest, level) =>
      level.level !== undefined && level.level > (highest?.level ?? -Infinity)
        ? level
        : highest,
    undefined,
  );
}

export function maximumSkillValues(skills: KiboSkill[]) {
  return skills.flatMap(({ variants }) =>
    variants.flatMap(({ levels }) => {
      const level = maximumSkillLevel(levels);
      return level ? skillValues(level) : [];
    }),
  );
}

export function matchesSkillValue(
  value: SkillValue,
  { tag, metric }: Pick<SkillAmountFilter, "tag" | "metric">,
) {
  return value.metric === metric && matchesSkillEffectTag(value.tag, tag);
}

export function matchesSkillAmount(
  value: SkillValue,
  filter: SkillAmountFilter,
) {
  return (
    matchesSkillValue(value, filter) &&
    matchesNumber(value.amount, filter.amount, filter.comparison)
  );
}

function matchesEffects(skills: KiboSkill[], selection: KiboSkillSelection) {
  const { amounts = [], mode, values } = selection;
  if (!values.length && !amounts.length) return true;
  const tags = amounts.length ? tagOnlySkillEffects(selection) : values;
  const effects = tags.length ? skills.flatMap(skillEffects) : [];
  const available = amounts.length ? maximumSkillValues(skills) : [];
  return matchesCriteria([...tags, ...amounts], mode, (criterion) =>
    typeof criterion === "string"
      ? effects.some(({ tag }) => matchesSkillEffectTag(tag, criterion))
      : available.some((value) => matchesSkillAmount(value, criterion)),
  );
}

function matchesKiboQuery({ number, name }: KiboSearchEntry, query: string) {
  const normalized = normalizeKiboName(query);
  if (!normalized) return true;
  const numberQuery = normalized.match(kiboNumberCharacters)?.join("") ?? "";
  if (
    numberQuery !== "" &&
    formatKiboNumber(number).toLowerCase().includes(numberQuery)
  )
    return true;

  const nickname = nicknamesByQuery.get(normalized);
  if (nickname)
    return (
      nickname.numbers?.includes(number) ||
      nickname.names?.includes(name) ||
      nickname.aliases.some((alias) => matchesKiboName(name, alias))
    );

  const nameQuery = normalized.replace(kiboNumberCharacters, "").trim();
  return nameQuery !== "" && matchesKiboName(name, nameQuery);
}

export function matchesKibo(
  kibo: KiboSearchEntry,
  query: string,
  filters: KiboFilters,
) {
  return (
    matchesKiboQuery(kibo, query) &&
    matchesSelection(kibo.elements, filters.elements) &&
    matchesJobs(kibo, filters.jobs) &&
    matchesCriteria(filters.ranchItems.values, filters.ranchItems.mode, (id) =>
      Boolean(kibo.ranchItems?.some((item) => item.id === id)),
    ) &&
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

function skillAmountOptions(
  skills: KiboSkill[],
  categories: SkillEffectOptionCategory[],
): SkillAmountCategory[] {
  const metricsByTag = new Map(
    [...Map.groupBy(maximumSkillValues(skills), ({ tag }) => tag)].map(
      ([tag, values]) => [tag, new Set(values.map(({ metric }) => metric))],
    ),
  );
  function metricsFor(tag: string) {
    const matching = [...metricsByTag].filter(([effect]) =>
      matchesSkillEffectTag(effect, tag),
    );
    return (Object.keys(skillValueMetrics) as SkillValueMetric[]).filter(
      (metric) => matching.some(([, metrics]) => metrics.has(metric)),
    );
  }
  return categories.flatMap(({ title, groups }) => {
    const options: SkillAmountCategory["options"] = [];
    const markTags: string[] = [];
    for (const { tag, mark } of groups.flatMap(({ options }) => options)) {
      const metrics = metricsFor(tag);
      if (mark?.action === "付与" && metrics.includes("count"))
        markTags.push(tag);
      if (metrics.length && !mark) options.push({ tag, metrics });
    }
    if (markTags.length)
      options.push({ tag: anyMarkGrant, metrics: ["count"], tags: markTags });
    return options.length ? [{ title, options }] : [];
  });
}

export function kiboFilterOptions(kibos: KiboSearchEntry[]): KiboFilterOptions {
  const types = new Set(kibos.map((kibo) => kibo.type));
  const stages = new Set(kibos.map((kibo) => kibo.growthStage));
  const battleSkills = kibos.flatMap((kibo) => kibo.battleSkills);
  const fightSkills = kibos.flatMap((kibo) => kibo.fightSkills);
  const battleEffects = effectOptions(battleSkills);
  const fightEffects = effectOptions(fightSkills);
  return {
    elements: sortedOptions(
      kibos.flatMap((kibo) => kibo.elements),
      kiboElements,
    ),
    jobs: sortedKiboJobs(kibos.flatMap((kibo) => kibo.jobs)),
    growthStages: growthStages.filter((stage) => stages.has(stage)),
    types: ["攻撃", "一撃", "回復", "支援"].filter((type) => types.has(type)),
    battleEffects,
    fightEffects,
    battleAmounts: skillAmountOptions(battleSkills, battleEffects),
    fightAmounts: skillAmountOptions(fightSkills, fightEffects),
  };
}
