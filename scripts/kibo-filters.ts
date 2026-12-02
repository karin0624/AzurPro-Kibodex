import { kiboJobs } from "../src/lib/kibo.ts";

export const starColorSource =
  "https://raw.githubusercontent.com/X-Zero-L/AzurPromiliaData/629eb112976d309c0f288b7fa77594ff2ee618a3/JP/tables/pet.json";

const stages = {
  幼年期: "幼体期",
  成长期: "成長期",
  成熟期: "成熟期",
  超限体: "超限体",
} as const;

const rideTypes = new Set(["陆行", "游泳", "飞行", "滑翔伞"]);

export type StarColorEvidence = {
  number: string;
  available: boolean;
};

function record(value: unknown) {
  return typeof value === "object" && value !== null && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : {};
}

function strings(value: unknown): string[] {
  return Array.isArray(value)
    ? value.filter((item): item is string => typeof item === "string")
    : [];
}

function lookup<T extends Record<string, string>>(mapping: T, key: unknown) {
  return typeof key === "string" && Object.hasOwn(mapping, key)
    ? mapping[key as keyof T]
    : undefined;
}

export function deriveKiboFilters(facts: Record<string, unknown>) {
  const classification = record(facts.classification);
  const rawStages = strings(classification.阶段);
  const growthStage =
    rawStages.length === 1 ? (lookup(stages, rawStages[0]) ?? null) : null;
  const rawJobs: unknown[] = Array.isArray(facts.labor) ? facts.labor : [];
  const jobNames = rawJobs.flatMap(
    (job) => lookup(kiboJobs, record(job).id) ?? [],
  );
  const rawRides = strings(classification.骑乘类型);
  const rideable = rawRides.includes("不可骑乘")
    ? rawRides.length === 1
      ? false
      : null
    : rawRides.some((ride) => rideTypes.has(ride))
      ? true
      : null;

  return {
    growthStage,
    jobs: [...new Set(jobNames)],
    rideable,
  };
}

export function parseStarColors(data: unknown) {
  const { rows } = record(data);
  if (!Array.isArray(rows)) throw new Error("星彩設定表が不正です。");
  const entries = new Map<string, StarColorEvidence>();
  for (const row of rows) {
    const {
      id,
      iconographyshow,
      iconographyNum,
      iconographyNumSuffix,
      petColorParam,
    } = record(row);
    if (iconographyshow !== 1) continue;
    const gameId = String(id);
    if (
      !Number.isSafeInteger(id) ||
      !Number.isSafeInteger(iconographyNum) ||
      typeof iconographyNumSuffix !== "string" ||
      typeof petColorParam !== "string" ||
      entries.has(gameId)
    )
      throw new Error(`ゲームID ${gameId} の星彩設定が不正です。`);
    entries.set(gameId, {
      number: String(iconographyNum).padStart(3, "0") + iconographyNumSuffix,
      available: petColorParam !== "",
    });
  }
  if (!entries.size) throw new Error("星彩設定表に図鑑の個体がありません。");
  return entries;
}

export async function scrapeStarColors() {
  const response = await fetch(starColorSource, {
    signal: AbortSignal.timeout(25_000),
  });
  if (!response.ok)
    throw new Error(
      `星彩設定表の取得に失敗しました（HTTP ${response.status}）。`,
    );
  return parseStarColors(await response.json());
}
