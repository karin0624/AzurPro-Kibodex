import { gunzipSync } from "node:zlib";
import { load } from "cheerio";
import { readSkillEffects } from "./kibo-skill-effects.ts";

import { readSkillKeywords } from "./kibo-skill-keywords.ts";

const origin = "https://promilia.wiki";
const officialTables =
  "https://raw.githubusercontent.com/KiboTL/text/c78a7b02d1af1569a77e48b32302773fc682b49c/official/table";
export const japaneseSkillNamesSource = `${officialTables}/skill.jsonl`;
export const japaneseKiboNamesSource = `${officialTables}/pet.jsonl`;
type Fields = Record<string, unknown>;
type CatalogEntry = {
  id: string;
  name: string;
  number: string;
  detailUrl: string;
  facets: Fields;
  hasPortrait: boolean;
};
export type ZhCnKibo = {
  gameId: string;
  number: string;
  name: string;
  sourceUrl: string;
  hasPortrait: boolean;
  build: string;
  facts: Fields;
};

function object(value: unknown): Fields {
  if (!value || typeof value !== "object" || Array.isArray(value))
    throw new Error("中国語図鑑のオブジェクトが不正です");
  return value as Fields;
}

function array(value: unknown): unknown[] {
  if (!Array.isArray(value)) throw new Error("中国語図鑑の配列が不正です");
  return value;
}

function string(value: unknown): string {
  if (typeof value !== "string" || !value.trim())
    throw new Error("中国語図鑑の文字列が不正です");
  return value;
}

function numberOf(value: unknown) {
  const match = /^(\d{1,3})([A-Z]?)$/.exec(string(value));
  if (!match) throw new Error("中国語の図鑑番号が不正です");
  return match[1].padStart(3, "0") + match[2];
}

export function parseZhCnCatalog(html: string) {
  const $ = load(html);
  for (const script of $("script").toArray()) {
    const text = $(script).text();
    if (!text.includes("initialItems")) continue;
    const frame = /^self\.__next_f\.push\((.*)\)$/s.exec(text);
    if (!frame) continue;
    const payload = string(JSON.parse(frame[1])[1]);
    const page = JSON.parse(payload.slice(payload.indexOf(":") + 1))[3];
    const build = /^国服公测（(\d+)）$/.exec(string(page.dataVersion))?.[1];
    if (!build) throw new Error("中国正式版のビルドを確認できません");
    const children = array(page.children);
    const list = children
      .filter(Array.isArray)
      .map((child) => child[3])
      .find((props) => props?.initialItems);
    const entries: CatalogEntry[] = array(list?.initialItems).map((item) => {
      const row = object(item);
      const id = string(row.id);
      if (
        !/^\d+$/.test(id) ||
        row.detailUrl !== `/content/v2/details/pet/${id}.json.gz` ||
        row.href !== `/pet/${id}`
      )
        throw new Error("中国語図鑑の出典が不正です");
      return {
        id,
        number: numberOf(row.iconographyNumber),
        name: string(row.title),
        detailUrl: origin + row.detailUrl,
        facets: object(row.facets),
        hasPortrait:
          row.image != null && typeof object(row.image).url === "string",
      };
    });
    if (
      !entries.length ||
      entries.length !== page.count ||
      new Set(entries.map((r) => r.id)).size !== entries.length ||
      new Set(entries.map((r) => r.number)).size !== entries.length
    )
      throw new Error("中国語図鑑の収録件数または番号が不正です");
    return { build, entries };
  }
  throw new Error("中国語図鑑の一覧が見つかりません");
}

function select(item: unknown, keys: string[]) {
  const row = object(item);
  return Object.fromEntries(
    keys.filter((key) => Object.hasOwn(row, key)).map((key) => [key, row[key]]),
  );
}

function rows(items: unknown, keys: string[]) {
  return array(items).map((row) => select(row, keys));
}

export function parseJapaneseNames(jsonl: string, table: "pet" | "skill") {
  const fieldId = table === "pet" ? 0x100n : 0x500n;
  const names = new Map<string, string>();
  for (const line of jsonl.trim().split("\n")) {
    const { id, locale, text } = object(JSON.parse(line));
    if (locale !== "jp" || typeof id !== "string") continue;
    const match = /^(pet|skill):(\d+)$/u.exec(id);
    if (match?.[1] !== table) continue;
    const textId = BigInt(match[2]);
    if ((textId & 0xffff_ffffn) !== fieldId) continue;
    names.set(String(textId >> 32n), string(text).trim());
  }
  if (!names.size) throw new Error(`${table} の日本語名を取得できません`);
  return names;
}

function skills(items: unknown, japaneseNames: ReadonlyMap<string, string>) {
  return array(items).map((item) => {
    const skill = object(item);
    string(skill.title);
    const id = string(skill.id);
    const titleJa = japaneseNames.get(id);
    return {
      ...select(skill, [
        "id",
        "slot",
        "configuredLevel",
        "category",
        "title",
        "cooldownSeconds",
      ]),
      ...(titleJa ? { titleJa } : {}),
      variants: array(skill.variants).map((variant) => ({
        levels: array(object(variant).levels).map((level) => {
          const description = string(object(level).description);
          const keywords = readSkillKeywords(description);
          return {
            ...select(level, ["level", "power"]),
            effects: readSkillEffects(description, id),
            ...(Object.keys(keywords).length ? { keywords } : {}),
          };
        }),
      })),
    };
  });
}

function itemFacts(input: unknown) {
  const item = object(input);
  const itemId =
    typeof item.href === "string"
      ? /^\/items\/(\d+)$/.exec(item.href)?.[1]
      : undefined;
  return {
    ...select(item, [
      "id",
      "name",
      "title",
      "quantity",
      "recommended",
      "other",
    ]),
    ...(itemId ? { itemId } : {}),
  };
}

function progression(input: unknown) {
  const data = object(input);
  const pulse = object(data.pulse);
  const manual = object(data.manual);
  const bonusKeys = ["id", "name", "value", "isRatio"];
  return {
    templateId: pulse.templateId,
    echo: pulse.echo ? itemFacts(pulse.echo) : null,
    stages: array(pulse.stages).map((stage) => ({
      ...select(stage, ["group"]),
      nodes: array(object(stage).nodes).map((node) => ({
        ...select(node, [
          "id",
          "node",
          "breakthrough",
          "requiredPlayerLevel",
          "skillLevels",
          "effectSourceId",
        ]),
        bonuses: rows(object(node).bonuses, bonusKeys),
        costs: array(object(node).costs).map(itemFacts),
        refunds: array(object(node).refunds).map(itemFacts),
      })),
    })),
    taskGroups: array(manual.taskGroups).map((group) => ({
      ...select(group, ["root", "category"]),
      tasks: rows(object(group).tasks, ["id", "surveyPoints", "target"]),
    })),
    manual: array(manual.variants).map((variant) => ({
      ...select(variant, ["label", "sourceRange"]),
      levels: array(object(variant).levels).map((level) => ({
        ...select(level, [
          "id",
          "level",
          "title",
          "requiredPoints",
          "surveyFactor",
        ]),
        bonuses: rows(object(level).bonuses, bonusKeys),
        rewards: array(object(level).rewards).map(itemFacts),
      })),
    })),
  };
}

export function parseZhCnDetail(
  input: unknown,
  entry: CatalogEntry,
  build: string,
  japaneseSkillNames: ReadonlyMap<string, string> = new Map(),
): ZhCnKibo {
  const detail = object(input);
  const acquisition = object(detail.petAcquisition);
  if (
    detail.schemaVersion !== "azpr-content/2" ||
    detail.module !== "pet" ||
    detail.id !== entry.id ||
    detail.title !== entry.name ||
    numberOf(detail.iconographyNumber) !== entry.number ||
    acquisition.sourcePackageVersion !== build
  )
    throw new Error(`中国語図鑑の個体または版が一致しません: ${entry.id}`);
  const evolution = object(acquisition.evolution);
  const training = object(detail.petTraining);
  const skill = object(detail.petSkills);
  const ecology = object(detail.petEcology);
  const numeric = object(detail.numeric);
  const factors = object(detail.petFactors);
  const mount = ecology.mount == null ? null : object(ecology.mount);
  const facts: Fields = {
    classification: select(entry.facets, [
      "元素",
      "种族",
      "阶段",
      "体型",
      "战斗定位",
      "异色",
      "特殊",
      "骑乘类型",
      "击杀掉落",
      "获得印记",
      "消耗印记",
    ]),
    height:
      array(detail.attributes)
        .map(object)
        .find((attr) => attr.label === "身高")?.value ?? null,
    experience: rows(numeric.levels, ["level", "exp"]),
    training: {
      name: string(training.heading),
      unlock: string(training.unlockHint),
      material: itemFacts(training.material),
    },
    progress: progression(detail.petProgress),
    feedingReferences: array(detail.relations ?? [])
      .map(object)
      .filter(
        (relation) =>
          relation.relation === "饲喂物品" &&
          typeof relation.sourcePackageVersion === "string",
      )
      .map((relation) => select(relation, ["target", "sourcePackageVersion"])),
    acquisitionSources: rows(acquisition.sources, ["kind", "status"]),
    battle: skills(skill.battle, japaneseSkillNames),
    duel: skills(skill.duel, japaneseSkillNames),
    ...(japaneseSkillNames.size ? { japaneseSkillNamesSource } : {}),
    duelTags: rows(skill.tags, ["id", "name"]),
    traits: rows(detail.petTraits, ["id", "title"]),
    stats: rows(numeric.attributes, ["id", "name", "isRatio", "values"]),
    killDrops: array(ecology.killDrops).map((pack) => ({
      ...select(pack, ["enemyIds", "packIds"]),
      groups: array(object(pack).groups).map((group) => ({
        ...select(group, ["dropId", "groupId", "noDropWeight"]),
        items: rows(object(group).items, [
          "itemId",
          "name",
          "min",
          "max",
          "groupChancePercent",
        ]),
      })),
    })),
    labor: rows(ecology.labor, ["id", "name", "min", "max"]),
    ranch: rows(ecology.ranch, [
      "dropId",
      "itemId",
      "name",
      "probabilityPercent",
      "min",
      "max",
      "intervalSeconds",
      "expectedPerDay",
    ]),
    talents: rows(ecology.talentPools, ["groupId", "name", "laborTypeId"]),
    mountSkill: mount?.skill
      ? select(mount.skill, ["id", "name", "elementId"])
      : null,
    locations: rows(acquisition.locations, ["mapId", "mapName", "count"]),
    eggs: rows(acquisition.eggs, ["id", "name", "basePercent"]),
    evolutionSteps: array(evolution.steps).map((step) => ({
      ...select(step, ["from", "to", "requiredLevel"]),
      materials: array(object(step).materials).map(itemFacts),
    })),
    evolution: rows(evolution.nodes, ["id", "name", "stage"]),
    factors: {
      innate: rows(factors.innate, ["id", "name", "rarity", "type"]),
      recommended: rows(factors.recommended, ["id", "name", "rarity", "type"]),
    },
  };
  return {
    gameId: entry.id,
    number: entry.number,
    name: entry.name,
    sourceUrl: `${origin}/pet/${entry.id}`,
    hasPortrait: entry.hasPortrait,
    build,
    facts,
  };
}

async function get(url: string) {
  for (let attempt = 0; ; attempt++) {
    try {
      const response = await fetch(url, {
        signal: AbortSignal.timeout(25_000),
      });
      if (!response.ok) throw new Error(`HTTP ${response.status} ${url}`);
      return Buffer.from(await response.arrayBuffer());
    } catch (error) {
      if (attempt >= 2) throw error;
      await new Promise((resolve) => setTimeout(resolve, 1000 * (attempt + 1)));
    }
  }
}

export async function scrapeJapaneseKiboNames() {
  const table = await get(japaneseKiboNamesSource);
  return parseJapaneseNames(table.toString(), "pet");
}

export async function scrapeKiboZhCn(): Promise<ZhCnKibo[]> {
  const [catalog, japaneseNames] = await Promise.all([
    get(`${origin}/pet`),
    get(japaneseSkillNamesSource),
  ]);
  const { build, entries } = parseZhCnCatalog(catalog.toString());
  const skillNames = parseJapaneseNames(japaneseNames.toString(), "skill");
  const result: ZhCnKibo[] = [];
  for (let i = 0; i < entries.length; i += 4) {
    const batch = await Promise.all(
      entries.slice(i, i + 4).map(async (entry) => {
        const bytes = await get(entry.detailUrl);
        const data =
          bytes[0] === 0x1f && bytes[1] === 0x8b ? gunzipSync(bytes) : bytes;
        return parseZhCnDetail(
          JSON.parse(data.toString()),
          entry,
          build,
          skillNames,
        );
      }),
    );
    result.push(...batch);
  }
  return result;
}
