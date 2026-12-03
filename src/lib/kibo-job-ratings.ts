import jobEffectData from "../../data/kibo-job-effects.json" with {
  type: "json",
};
import { kiboJobs } from "./kibo.ts";

export type KiboJobRating = {
  job: string;
  min: number;
  max: number;
  effects: { label: string; min: number; max: number }[];
};

const jobsById = new Map(Object.entries(kiboJobs));
const effectsByJobId = new Map(Object.entries(jobEffectData.effects));
const ratesByScore: Partial<Record<number, number[]>> = jobEffectData.rates;

function effectPercent(rate: number, parameter: string): number {
  if (parameter === "SeedRecycle" || parameter === "SeedHarvest")
    return Math.floor(rate / 100);
  return Math.floor((100 * rate) / (10000 - rate));
}

export function readKiboJobRatings(labor: unknown): KiboJobRating[] {
  if (!Array.isArray(labor)) return [];
  return labor.flatMap((entry: unknown) => {
    if (!entry || typeof entry !== "object") return [];
    const { id, min, max } = entry as Record<string, unknown>;
    if (
      typeof id !== "string" ||
      typeof min !== "number" ||
      typeof max !== "number" ||
      !Number.isInteger(min) ||
      !Number.isInteger(max) ||
      min > max
    )
      return [];

    const job = jobsById.get(id);
    const effects = effectsByJobId.get(id);
    const minRates = ratesByScore[min];
    const maxRates = ratesByScore[max];
    if (!job || !effects || !minRates || !maxRates) return [];

    return [
      {
        job,
        min,
        max,
        effects: effects.map(({ label, parameter }) => {
          const column = jobEffectData.parameters.indexOf(parameter);
          return {
            label,
            min: effectPercent(minRates[column], parameter),
            max: effectPercent(maxRates[column], parameter),
          };
        }),
      },
    ];
  });
}
