import { gunzipSync } from "node:zlib";
import { load } from "cheerio";
import { localizeKiboEggs, type SourceEgg } from "./kibo-eggs.ts";
import { parseKiboFactors } from "./kibo-factors.ts";
import { localizeKiboRanchItems } from "./kibo-ranch-items.ts";
import { readSkillEffects } from "./kibo-skill-effects.ts";
import { readSkillKeywords } from "./kibo-skill-keywords.ts";

const origin = "https://promilia.wiki";
const officialTables =
  "https://raw.githubusercontent.com/KiboTL/text/c78a7b02d1af1569a77e48b32302773fc682b49c/official/table";
export const japaneseSkillNamesSource = `${officialTables}/skill.jsonl`;
export const japaneseKiboNamesSource = `${officialTables}/pet.jsonl`;
export const japaneseEggTextsSource = `${officialTables}/pet_egg.jsonl`;
export const japaneseRanchItemTextsSource = `${officialTables}/common_item.jsonl`;
export const japaneseSkillDescriptionsSource = `${officialTables}/skill_level.jsonl`;
const configuration =
  "https://raw.githubusercontent.com/X-Zero-L/AzurPromiliaData/629eb112976d309c0f288b7fa77594ff2ee618a3";
export const japaneseSkillLevelsSource = `${configuration}/JP/tables/skill_level.json`;
export const chineseSkillLevelsSource = `${configuration}/CN/tables/skill_level.json`;
export const japaneseRanchItemSettingsSource = `${configuration}/JP/tables/common_item.json`;

export const chineseFactorCandidatesSource = `${configuration}/CN/tables/pet.json`;
export const japaneseFactorsSource = `${configuration}/JP/tables/pet_dna.json`;
export const japaneseFactorNamesSource = `${officialTables}/pet_dna.jsonl`;

const skillCategories = new Map([
  ["特技", "special"],
  ["技能", "skill"],
  ["合击", "cooperation"],
  ["特性", "trait"],
]);

type JapaneseSkills = {
  names: ReadonlyMap<string, string>;
  descriptions: ReadonlyMap<string, JapaneseSkillDescription>;
};
type JapaneseSkillDescription = { text: string; values?: string[] };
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
    const version = string(page.dataVersion);
    const build =
      /^国服公测（(\d+)）$/u.exec(version)?.[1] ??
      /^国服 PC 公测（基线客户端 [\d.]+，资源 (\d+)） · 已核资源号 \d+$/u.exec(
        version,
      )?.[1];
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

function parseEggs(items: unknown): SourceEgg[] {
  return array(items).map((item) => {
    const { id, name, basePercent, sources } = object(item);
    const mapIds = Array.isArray(sources)
      ? rows(sources, ["href", "kind"]).flatMap(({ href, kind }) => {
          if (
            kind !== "野外资源关联 · 国服公测" ||
            typeof href !== "string" ||
            !href.startsWith("/map?")
          )
            return [];
          const map = new URLSearchParams(href.slice("/map?".length)).get(
            "map",
          );
          return map ? [map] : [];
        })
      : [];
    return {
      id: string(id),
      ...(typeof name === "string" && name.trim() ? { name } : {}),
      basePercent:
        typeof basePercent === "number" && Number.isFinite(basePercent)
          ? basePercent
          : null,
      mapIds,
    };
  });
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

export function parseJapaneseTexts(jsonl: string) {
  const textById = new Map<string, string>();
  for (const line of jsonl.trim().split("\n")) {
    const { id, locale, text } = object(JSON.parse(line));
    if (locale === "jp" && typeof id === "string" && typeof text === "string")
      textById.set(id, text);
  }
  return textById;
}

export function parseJapaneseSkillDescriptions(
  textById: ReadonlyMap<string, string>,
  japaneseLevels: unknown,
  chineseLevels: unknown,
) {
  const chineseById = new Map(
    array(object(chineseLevels).rows).map((row) => {
      const fields = object(row);
      return [fields.id, fields];
    }),
  );
  const descriptions = new Map<string, JapaneseSkillDescription>();
  for (const row of array(object(japaneseLevels).rows)) {
    const { id, skillId, level, skillDescribeDetail } = object(row);
    const text = textById.get(`skill_level:${skillDescribeDetail}`);
    if (id !== `${skillId}_${level}` || !text?.trim()) continue;

    const chinese = chineseById.get(id);
    const values =
      chinese &&
      chinese.skillId === skillId &&
      chinese.level === level &&
      chinese.skillDescribeDetail === skillDescribeDetail &&
      typeof chinese.value === "string"
        ? chinese.value.split("|")
        : undefined;
    descriptions.set(id, { text, values });
  }
  return descriptions;
}

function shadowSlashDamage(level: Fields, build: string) {
  const { groups } = object(object(level.breakInfo).damageDetails);
  const candidates = array(groups).map(object);
  if (candidates.length !== 1) return;
  const [group] = candidates;
  const evidence = object(group.nativeEvidence);
  const sourceLevel = object(evidence.level);
  if (
    group.basis === "ATK" &&
    group.parameterLevel === 3 &&
    evidence.sourceVersion === build &&
    sourceLevel.skillId === "509003" &&
    sourceLevel.value === 3 &&
    typeof group.damagePercent === "number" &&
    Number.isFinite(group.damagePercent)
  )
    return `${group.damagePercent}%`;
}

function skillDescription(
  id: string,
  level: Fields,
  build: string,
  descriptions: JapaneseSkills["descriptions"],
) {
  const key = `${id}_${level.level}`;
  const source = descriptions.get(key);
  if (!source) throw new Error(`スキル ${key} の日本語説明を確認できません。`);
  const description = source.text
    .replace(/\{(\d+)\}/gu, (_, parameter: string) => {
      const value = source.values?.[Number(parameter)]?.trim();
      if (value && /^\d+(?:\.\d+)?%$/u.test(value)) return value;
      if (
        key === "509003_3" &&
        parameter === "0" &&
        value === "2026/10/27 0:00:00"
      ) {
        const damage = shadowSlashDamage(level, build);
        if (damage) return damage;
      }
      throw new Error(`スキル ${key} の数値 {${parameter}} を確認できません。`);
    })
    .replace(/<\/?(?:color|link)\b[^>]*>|<img name=[^>]*>/gu, "");
  if (!description.trim())
    throw new Error(`スキル ${key} の日本語説明が空です。`);
  return description;
}

function skills(items: unknown, japanese: JapaneseSkills, build: string) {
  const entries = array(items);
  if (!entries.length) throw new Error("戦闘またはファイトのスキルが空です。");
  return entries.map((item) => {
    const skill = object(item);
    string(skill.title);
    const id = string(skill.id);
    const titleJa = japanese.names.get(id);
    const category = skillCategories.get(string(skill.category));
    if (!titleJa?.trim() || !category)
      throw new Error(`スキル ${id} の日本語名または種類を確認できません。`);
    const variants = array(skill.variants);
    if (!variants.length) throw new Error(`スキル ${id} のレベルが空です。`);
    return {
      ...select(skill, [
        "id",
        "slot",
        "configuredLevel",
        "title",
        "cooldownSeconds",
      ]),
      category,
      titleJa,
      variants: variants.map((variant) => {
        const levels = array(object(variant).levels);
        if (!levels.length) throw new Error(`スキル ${id} のレベルが空です。`);
        return {
          levels: levels.map((item) => {
            const level = object(item);
            const description = skillDescription(
              id,
              level,
              build,
              japanese.descriptions,
            );
            const keywords = readSkillKeywords(description);
            return {
              ...select(level, ["level", "power"]),
              description,
              effects: readSkillEffects(description),
              ...(Object.keys(keywords).length ? { keywords } : {}),
            };
          }),
        };
      }),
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
  japaneseSkills: JapaneseSkills,
) {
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
  const ranch = array(ecology.ranch);
  const ranchItemSources = ranch.map((item) => {
    const { itemId, href, image, min, max, intervalSeconds } = object(item);
    const { url, contentType, source } = object(image);
    if (
      typeof itemId !== "string" ||
      !/^\d+$/u.test(itemId) ||
      href !== `/items/${itemId}` ||
      typeof url !== "string" ||
      !/^\/media\/[\w/-]+\.png$/iu.test(url) ||
      contentType !== "image/png" ||
      source !== `CN_PC_${build}`
    )
      throw new Error(
        `キボ ${entry.id} の放牧アイテムの画像を照合できません。`,
      );
    if (
      typeof min !== "number" ||
      !Number.isSafeInteger(min) ||
      min < 0 ||
      typeof max !== "number" ||
      !Number.isSafeInteger(max) ||
      max < 1 ||
      max < min ||
      typeof intervalSeconds !== "number" ||
      !Number.isSafeInteger(intervalSeconds) ||
      intervalSeconds <= 0
    )
      throw new Error(
        `キボ ${entry.id} の牧場アイテム ${itemId} の個数・間隔を確認できません。`,
      );
    return { id: itemId, imageSourceUrl: origin + url };
  });
  const facts: ZhCnKibo["facts"] & { eggs: SourceEgg[] } = {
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
    battle: skills(skill.battle, japaneseSkills, build),
    duel: skills(skill.duel, japaneseSkills, build),
    japaneseSkillNamesSource,
    japaneseSkillDescriptionsSource,
    japaneseSkillLevelsSource,
    chineseSkillLevelsSource,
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
    ranch: rows(ranch, [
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
    eggs: parseEggs(acquisition.eggs),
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
    ranchItemSources,
  };
}

export async function fetchSource(url: string) {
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
  const table = await fetchSource(japaneseKiboNamesSource);
  return parseJapaneseNames(table.toString(), "pet");
}

export async function scrapeKiboZhCn() {
  const [
    catalog,
    names,
    descriptions,
    japaneseLevels,
    chineseLevels,
    pets,
    dna,
    factorNames,
    eggTexts,
    ranchItemTexts,
    ranchItemSettings,
  ] = await Promise.all([
    fetchSource(`${origin}/pet`),
    fetchSource(japaneseSkillNamesSource),
    fetchSource(japaneseSkillDescriptionsSource),
    fetchSource(japaneseSkillLevelsSource),
    fetchSource(chineseSkillLevelsSource),
    fetchSource(chineseFactorCandidatesSource),
    fetchSource(japaneseFactorsSource),
    fetchSource(japaneseFactorNamesSource),
    fetchSource(japaneseEggTextsSource),
    fetchSource(japaneseRanchItemTextsSource),
    fetchSource(japaneseRanchItemSettingsSource),
  ]);
  const { build, entries } = parseZhCnCatalog(catalog.toString());
  const levels = JSON.parse(japaneseLevels.toString());
  const skillTexts = parseJapaneseTexts(descriptions.toString());
  const factors = parseKiboFactors(
    entries.map((entry) => entry.id),
    {
      pets: JSON.parse(pets.toString()),
      dna: JSON.parse(dna.toString()),
      names: parseJapaneseTexts(factorNames.toString()),
      levels,
      descriptions: skillTexts,
    },
  );
  const japaneseSkills = {
    names: parseJapaneseNames(names.toString(), "skill"),
    descriptions: parseJapaneseSkillDescriptions(
      skillTexts,
      levels,
      JSON.parse(chineseLevels.toString()),
    ),
  };
  const result: ReturnType<typeof parseZhCnDetail>[] = [];
  for (let i = 0; i < entries.length; i += 4) {
    const batch = await Promise.all(
      entries.slice(i, i + 4).map(async (entry) => {
        const bytes = await fetchSource(entry.detailUrl);
        const data =
          bytes[0] === 0x1f && bytes[1] === 0x8b ? gunzipSync(bytes) : bytes;
        return parseZhCnDetail(
          JSON.parse(data.toString()),
          entry,
          build,
          japaneseSkills,
        );
      }),
    );
    result.push(...batch);
  }
  const eggs = localizeKiboEggs(
    result.map((entry) => entry.facts.eggs),
    parseJapaneseTexts(eggTexts.toString()),
  );
  const ranchItems = localizeKiboRanchItems(
    result.flatMap(({ ranchItemSources }) => ranchItemSources),
    parseJapaneseTexts(ranchItemTexts.toString()),
    JSON.parse(ranchItemSettings.toString()),
  );
  const zhCn: ZhCnKibo[] = result.map(
    ({ ranchItemSources, ...entry }, index) => ({
      ...entry,
      facts: { ...entry.facts, eggs: eggs[index] },
    }),
  );
  return { zhCn, factors, ranchItems };
}
