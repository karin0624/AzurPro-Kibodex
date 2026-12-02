import { kiboElements, kiboJobs } from "../src/lib/kibo.ts";

export const kiboSettingsSource =
  "https://raw.githubusercontent.com/X-Zero-L/AzurPromiliaData/629eb112976d309c0f288b7fa77594ff2ee618a3/JP/tables/pet.json";

const stages = ["幼体期", "成長期", "成熟期", "超限体"] as const;
const battleTypes = {
  2001: "攻撃",
  2002: "一撃",
  2003: "支援",
  2004: "回復",
} as const;

const rideTypes = new Set(["陆行", "游泳", "飞行", "滑翔伞"]);

export type KiboSettings = {
  number: string;
  elements: string[];
  type: string;
  growthStage: string;
  starColor: boolean;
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
    jobs: [...new Set(jobNames)],
    rideable,
  };
}

export function parseKiboSettings(data: unknown) {
  const { rows } = record(data);
  if (!Array.isArray(rows)) throw new Error("キボの設定表が不正です。");
  const entries = new Map<string, KiboSettings>();
  for (const row of rows) {
    const {
      id,
      iconographyshow,
      iconographyNum,
      iconographyNumSuffix,
      element,
      battleTag,
      petStage,
      petColorParam,
    } = record(row);
    if (iconographyshow !== 1) continue;
    const gameId = String(id);
    const elementCodes =
      typeof element === "string" && /^[1-9](?:\|[1-9])?$/u.test(element)
        ? element.split("|")
        : [];
    const elements = [...new Set(elementCodes)].map(
      (code) => kiboElements[Number(code) - 1],
    );
    const type = lookup(battleTypes, battleTag);
    const growthStage =
      typeof petStage === "number" ? stages[petStage - 1] : undefined;
    if (
      !Number.isSafeInteger(id) ||
      !Number.isSafeInteger(iconographyNum) ||
      typeof iconographyNumSuffix !== "string" ||
      !elements.length ||
      !type ||
      !growthStage ||
      typeof petColorParam !== "string" ||
      entries.has(gameId)
    )
      throw new Error(`ゲームID ${gameId} のキボ設定が不正です。`);
    entries.set(gameId, {
      number: String(iconographyNum).padStart(3, "0") + iconographyNumSuffix,
      elements,
      type,
      growthStage,
      starColor: Boolean(petColorParam.trim()),
    });
  }
  if (!entries.size) throw new Error("キボの設定表に図鑑の個体がありません。");
  return entries;
}

export async function scrapeKiboSettings() {
  const response = await fetch(kiboSettingsSource, {
    signal: AbortSignal.timeout(25_000),
  });
  if (!response.ok)
    throw new Error(
      `キボの設定表の取得に失敗しました（HTTP ${response.status}）。`,
    );
  return parseKiboSettings(await response.json());
}
