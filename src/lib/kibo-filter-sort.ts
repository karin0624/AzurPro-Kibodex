import {
  formatFactorRarity,
  type KiboFactorOptions,
  type KiboFactors,
  matchingFactorRank,
} from "./kibo-factors.ts";
import {
  findSkillAmountOption,
  formatKiboAmount,
  growthStageRank,
  growthStages,
  type JobRatingFilter,
  jobRatingBounds,
  type KiboFilterOptions,
  type KiboFilters,
  type KiboJobSelection,
  type KiboSearchEntry,
  type KiboSkillSelection,
  kiboJobRatingValue,
  matchesSkillAmount,
  matchesSkillValue,
  matchingJobRating,
  maximumSkillValues,
  type SkillAmountCategory,
  type SkillAmountFilter,
  selectedJobs,
  tagOnlySkillEffects,
} from "./kibo-search.ts";
import { type SkillValue, skillValueMetrics } from "./kibo-skill-values.ts";

type ValueFor = (
  kibo: KiboSearchEntry & { factors?: KiboFactors },
) => number | undefined;

export type KiboFilterSortKey = {
  id: string;
  label: string;
  valueFor: ValueFor;
  formatValue(value: number): string;
};

const skillSources = [
  {
    selection: "battleEffects",
    skills: "battleSkills",
    amounts: "battleAmounts",
    label: "戦闘",
  },
  {
    selection: "fightEffects",
    skills: "fightSkills",
    amounts: "fightAmounts",
    label: "ファイト",
  },
] as const;

const jobBounds = Object.keys(jobRatingBounds) as JobRatingFilter["bound"][];

const growthStageSort: KiboFilterSortKey = {
  id: "growthStage",
  label: "成長段階",
  valueFor: (kibo) => growthStageRank(kibo.growthStage),
  formatValue: (rank) => growthStages[rank],
};

function amountSortKey(
  id: string,
  label: string,
  unit: string,
  valueFor: ValueFor,
): KiboFilterSortKey {
  return {
    id,
    label,
    valueFor,
    formatValue: (value) => formatKiboAmount(value, unit),
  };
}

function jobSortKeys(jobs: KiboJobSelection) {
  return selectedJobs(jobs).flatMap((job) => {
    const filter = jobs.ratings?.find((rating) => rating.job === job);
    return (filter ? [filter.bound] : jobBounds).map((bound) =>
      amountSortKey(
        `job:${bound}:${job}`,
        `${job}・評価${jobRatingBounds[bound]}`,
        "",
        (kibo) =>
          filter
            ? matchingJobRating(kibo, filter)
            : kiboJobRatingValue(kibo, job, bound),
      ),
    );
  });
}

function skillSortKeys(
  selection: KiboSkillSelection,
  catalog: SkillAmountCategory[],
  source: (typeof skillSources)[number],
) {
  function key(
    criterion: SkillAmountFilter | Pick<SkillAmountFilter, "tag" | "metric">,
  ) {
    const { tag, metric } = criterion;
    const { label, unit } = skillValueMetrics[metric];
    const matches =
      "amount" in criterion
        ? (value: SkillValue) => matchesSkillAmount(value, criterion)
        : (value: SkillValue) => matchesSkillValue(value, criterion);
    return amountSortKey(
      `${source.selection}:${metric}:${tag}`,
      `${tag}（${source.label}・${label}）`,
      unit,
      (kibo) => {
        let largest: number | undefined;
        for (const value of maximumSkillValues(kibo[source.skills])) {
          if (matches(value))
            largest = Math.max(largest ?? value.amount, value.amount);
        }
        return largest;
      },
    );
  }

  const options = catalog.flatMap(({ options }) => options);
  return [
    ...(selection.amounts ?? []).map(key),
    ...tagOnlySkillEffects(selection).flatMap((tag) => {
      const option = findSkillAmountOption(options, tag);
      return (option?.metrics ?? []).map((metric) => key({ tag, metric }));
    }),
  ];
}

export function kiboFilterSortKeys(
  filters: KiboFilters,
  options: Pick<KiboFilterOptions, "battleAmounts" | "fightAmounts"> & {
    factors: KiboFactorOptions;
  },
): KiboFilterSortKey[] {
  const ranked = new Set(
    options.factors.innate
      .filter(({ ranked }) => ranked)
      .map(({ name }) => name),
  );
  return [
    ...jobSortKeys(filters.jobs),
    ...(filters.growthStage ? [growthStageSort] : []),
    ...filters.factors.innate
      .filter(({ name }) => ranked.has(name))
      .map<KiboFilterSortKey>((filter) => ({
        id: `innateFactor:${filter.name}`,
        label: `${filter.name}・最高等級`,
        valueFor: (kibo) =>
          matchingFactorRank(kibo.factors?.innate ?? [], filter),
        formatValue: formatFactorRarity,
      })),
    ...skillSources.flatMap((source) =>
      skillSortKeys(filters[source.selection], options[source.amounts], source),
    ),
  ];
}
