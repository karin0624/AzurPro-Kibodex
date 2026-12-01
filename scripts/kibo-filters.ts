import { load } from "cheerio";

const betaStarColorSource = "https://wiki.biligame.com/ap/奇波一览";

const stages = {
  幼年期: "幼体期",
  成长期: "成長期",
  成熟期: "成熟期",
  超限体: "超限体",
} as const;

const jobs = {
  "1": "点火",
  "2": "手作業",
  "3": "伐採",
  "4": "元素",
  "5": "畑仕事",
  "6": "水やり",
  "7": "採鉱",
  "9": "世話",
  "11": "鍛造",
} as const;

const rideTypes = new Set(["陆行", "游泳", "飞行", "滑翔伞"]);

export type StarColorEvidence = {
  number: string;
  available: boolean;
  sourceUrl: string;
  basis: "current" | "beta";
};

const currentStarColors = [
  ["500134", "058", "https://game-tier.com/azurpromilia/azupro-kibo/"],
  ["500117", "115", "https://kiboadventure.azurpromilia.jp/"],
  ["500399", "127", "https://azurpromilia.jp/news/5190"],
  ["500932", "135", "https://game8.jp/azurpromilia/847890"],
] as const;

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

export function deriveKiboFilters(
  facts: Record<string, unknown>,
  starColor?: StarColorEvidence,
) {
  const classification = record(facts.classification);
  const rawStages = strings(classification.阶段);
  const growthStage =
    rawStages.length === 1 ? (lookup(stages, rawStages[0]) ?? null) : null;
  const rawJobs: unknown[] = Array.isArray(facts.labor) ? facts.labor : [];
  const jobNames = rawJobs.flatMap((job) => lookup(jobs, record(job).id) ?? []);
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
    starColor: starColor ?? null,
  };
}

export function parseBetaStarColors(html: string) {
  const $ = load(html);
  const starColorFilter = $(".ap-filter-group").filter(
    (_, group) => $(group).find(".ap-filter-label").text().trim() === "星彩",
  );
  if (!starColorFilter.find('[data-group="7"]').length)
    throw new Error("テスト版図鑑の星彩項目を確認できません。");

  const entries = new Map<string, StarColorEvidence>();
  $(".ap-kibo-child[data-param7]").each((_, element) => {
    const row = $(element);
    const gameId = row
      .find("img")
      .first()
      .attr("alt")
      ?.match(/\b(\d+)\.png$/u)?.[1];
    const number = /^NO\.(\d{1,3})([A-Z]?)$/iu.exec(
      row.find(".kibo-number").text().trim(),
    );
    const value = row.attr("data-param7");
    if (
      !gameId ||
      !number ||
      (value !== "有" && value !== "无") ||
      entries.has(gameId)
    )
      throw new Error("テスト版図鑑の星彩記録が不正です。");
    entries.set(gameId, {
      number: number[1].padStart(3, "0") + number[2].toUpperCase(),
      available: value === "有",
      sourceUrl: betaStarColorSource,
      basis: "beta",
    });
  });
  if (!entries.size)
    throw new Error("テスト版図鑑から星彩記録を取得できません。");
  return entries;
}

export async function scrapeStarColors(): Promise<
  Map<string, StarColorEvidence>
> {
  const response = await fetch(betaStarColorSource, {
    signal: AbortSignal.timeout(25_000),
  });
  if (!response.ok)
    throw new Error(
      `テスト版図鑑の星彩記録の取得に失敗しました（HTTP ${response.status}）。`,
    );
  const entries = parseBetaStarColors(await response.text());
  for (const [gameId, number, sourceUrl] of currentStarColors)
    entries.set(gameId, {
      number,
      available: true,
      sourceUrl,
      basis: "current",
    });
  return entries;
}
