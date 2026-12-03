import {
  jobRatingBounds,
  type KiboFilters,
  type KiboSearchEntry,
  matchesSkillAmount,
  matchingJobRating,
  maximumSkillValues,
} from "./kibo-search.ts";
import { skillValueMetrics } from "./kibo-skill-values.ts";

export type KiboNumericSortKey = {
  id: string;
  label: string;
  unit: string;
  valueFor(kibo: KiboSearchEntry): number | undefined;
};

const skillSources = [
  { selection: "battleEffects", skills: "battleSkills", label: "戦闘" },
  { selection: "fightEffects", skills: "fightSkills", label: "ファイト" },
] as const;

export function kiboNumericSortKeys(
  filters: KiboFilters,
): KiboNumericSortKey[] {
  return [
    ...(filters.jobs.ratings ?? []).map((filter) => ({
      id: `job:${filter.bound}:${filter.job}`,
      label: `${filter.job}・評価${jobRatingBounds[filter.bound]}`,
      unit: "",
      valueFor: (kibo: KiboSearchEntry) => matchingJobRating(kibo, filter),
    })),
    ...skillSources.flatMap(({ selection, skills, label }) =>
      (filters[selection].amounts ?? []).map((filter) => {
        const { label: metricLabel, unit } = skillValueMetrics[filter.metric];
        return {
          id: `${selection}:${filter.metric}:${filter.tag}`,
          label: `${filter.tag}（${label}・${metricLabel}）`,
          unit,
          valueFor(kibo: KiboSearchEntry) {
            let largest: number | undefined;
            for (const value of maximumSkillValues(kibo[skills])) {
              if (matchesSkillAmount(value, filter)) {
                largest = Math.max(largest ?? value.amount, value.amount);
              }
            }
            return largest;
          },
        };
      }),
    ),
  ];
}
