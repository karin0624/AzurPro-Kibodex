import {
  type KiboHabitatRegionId,
  kiboHabitatRegions,
} from "../src/lib/kibo-habitat-regions.ts";

export type SourceEgg = {
  id: string;
  name?: string;
  basePercent: number | null;
  mapIds: string[];
};

type CatalogEgg = {
  id: string;
  nameJa: string;
  specialText: string | null | undefined;
  mapIds: Set<string>;
  candidates: number;
  description: string | null;
};

function specialDescription(text: string | undefined) {
  const description = text?.trim();
  if (!description) return undefined;

  return (
    description
      .split(/[。\n]/u)
      .filter((sentence) =>
        /^(?:リリカが見つけたタマゴ|.+の気配を帯びているようだ|6回(?:の孵化以内に|孵化させるうちに)、必ず.+を獲得できる)$/u.test(
          sentence,
        ),
      )
      .join("。") || null
  );
}

function configuredRegion({ mapIds }: CatalogEgg) {
  if (mapIds.size !== 1) return null;
  const [mapId] = mapIds;
  if (!mapId || !Object.hasOwn(kiboHabitatRegions, mapId)) return null;
  return `${kiboHabitatRegions[mapId as KiboHabitatRegionId].name}の配置`;
}

const qualifiers = [
  {
    forEgg: (egg: CatalogEgg) => egg.specialText,
    requiresCompleteLabels: false,
  },
  {
    forEgg: (egg: CatalogEgg) => `候補${egg.candidates}種`,
    requiresCompleteLabels: false,
  },
  { forEgg: configuredRegion, requiresCompleteLabels: true },
];

function assignEggDescriptions(eggs: CatalogEgg[]) {
  if (eggs.length < 2) return;
  for (const { forEgg, requiresCompleteLabels } of qualifiers) {
    const byLabel = Map.groupBy(eggs, forEgg);
    if (
      byLabel.size < 2 ||
      byLabel.has(undefined) ||
      (requiresCompleteLabels && byLabel.has(null))
    )
      continue;
    for (const [label, group] of byLabel) {
      if (label) {
        for (const egg of group) {
          egg.description = egg.description
            ? `${egg.description}、${label}`
            : label;
        }
      }
      assignEggDescriptions(group);
    }
    return;
  }
}

function distinguishEggs(eggs: CatalogEgg[]) {
  assignEggDescriptions(eggs);
  for (const [label, group] of Map.groupBy(eggs, (egg) => egg.description)) {
    if (group.length > 1) {
      const name = label ? `${group[0].nameJa}（${label}）` : group[0].nameJa;
      throw new Error(
        `「${name}」のタマゴを区別できません（ID: ${group.map((egg) => egg.id).join("、")}）。`,
      );
    }
  }
}

export function localizeKiboEggs(
  kiboEggs: readonly (readonly SourceEgg[])[],
  japaneseTexts: ReadonlyMap<string, string>,
) {
  const catalog = new Map<string, CatalogEgg>();
  const rows = kiboEggs.map((eggs) => {
    const seen = new Set<string>();
    return eggs.map(({ id, name, basePercent, mapIds }) => {
      let egg = catalog.get(id);
      if (!egg) {
        const textId = BigInt(id) << 32n;
        const nameJa = japaneseTexts.get(`pet_egg:${textId | 0x100n}`)?.trim();
        if (!nameJa)
          throw new Error(`タマゴ ${id} の日本語名を確認できません。`);
        egg = {
          id,
          nameJa,
          specialText: specialDescription(
            japaneseTexts.get(`pet_egg:${textId | 0xa00n}`),
          ),
          mapIds: new Set(),
          candidates: 0,
          description: null,
        };
        catalog.set(id, egg);
      }
      if (!seen.has(id)) egg.candidates++;
      seen.add(id);
      for (const mapId of mapIds) egg.mapIds.add(mapId);
      return { egg, name, basePercent };
    });
  });
  for (const group of Map.groupBy(
    catalog.values(),
    (egg) => egg.nameJa,
  ).values())
    if (group.length > 1) distinguishEggs(group);

  return rows.map((eggs) =>
    eggs.map(({ egg: { id, nameJa, description }, name, basePercent }) => ({
      id,
      ...(name ? { name } : {}),
      nameJa,
      basePercent,
      description,
    })),
  );
}
