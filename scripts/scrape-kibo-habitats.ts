import type { DatabaseSync } from "node:sqlite";
import { gunzipSync } from "node:zlib";
import { kiboHabitatRegions } from "../src/lib/kibo-habitat-regions.ts";
import { nonBlankText } from "./kibo-database.ts";

const mapOrigin = "https://promilia.wiki/interactive-map/";
const captureCategories = new Set(["capturable_kibo", "kibo_spawn", "boss"]);

type CaptureBranch = {
  branch: "default" | "condition_complete";
  probability: { day: number | null; night: number | null };
};

type CaptureEntry = {
  petId: string;
  branches: CaptureBranch[];
  randomGroupId?: string;
};

type MapPoint = {
  id: string;
  xyz: [number, number, number];
  category: string;
  raw?: {
    appearCond?: string;
    disappearCond?: string;
    initStatus?: number;
    isstory?: number;
  };
  randomPool?: { controlPointId: string };
  capture?: { entries: CaptureEntry[] };
};

export type KiboHabitat = {
  gameId: string;
  mapId: string;
  pointId: string;
  x: number;
  z: number;
  conditions: string[];
  sourceUrl: string;
  sourceBuild: string;
};

function conditionsFor(
  point: MapPoint,
  { branches, randomGroupId }: CaptureEntry,
  groupsWithCompletion: Set<string>,
) {
  const conditions = [];
  const times = new Set(
    branches.map(({ probability: { day, night } }) => {
      if ((day ?? 0) > 0 && night === 0) return "昼";
      if ((night ?? 0) > 0 && day === 0) return "夜";
      return null;
    }),
  );
  const [time] = times;
  if (times.size === 1 && time) conditions.push(time);
  const before = branches.some(({ branch }) => branch === "default");
  const after = branches.some(({ branch }) => branch === "condition_complete");
  const { appearCond, disappearCond, initStatus, isstory } = point.raw ?? {};
  if (
    [appearCond, disappearCond].some((value) => value && value !== "0") ||
    (initStatus && isstory) ||
    (after && (!before || times.size > 1)) ||
    (before &&
      !after &&
      randomGroupId &&
      groupsWithCompletion.has(randomGroupId))
  )
    conditions.push("進行条件あり");
  if (
    point.category === "kibo_spawn" ||
    randomGroupId ||
    branches.some(({ probability: { day, night } }) =>
      [day, night].some(
        (chance) => chance !== null && chance > 0 && chance < 100,
      ),
    )
  )
    conditions.push("出現候補");

  return conditions;
}

function parseHabitatMap(
  script: string,
  mapId: string,
  sourceBuild: string,
): KiboHabitat[] {
  const frame =
    /^window\.TCMapData\.receive\("([^"]+)","([a-z0-9+/]+={0,2})"\);\s*$/iu.exec(
      script,
    );
  if (frame?.[1] !== mapId)
    throw new Error(`${mapId} の生息地データを確認できません。`);

  const pack = JSON.parse(
    gunzipSync(Buffer.from(frame[2], "base64"), {
      maxOutputLength: 64 * 1024 * 1024,
    }).toString(),
  ) as { mapId: string; sourceVersion: string; points: MapPoint[] };
  if (
    pack?.mapId !== mapId ||
    pack.sourceVersion !== sourceBuild ||
    !Array.isArray(pack.points)
  )
    throw new Error(`${mapId} の生息地データの版または形式が不正です。`);

  const controlPoints = new Set(
    pack.points.flatMap((point) =>
      point.randomPool ? [point.randomPool.controlPointId] : [],
    ),
  );
  const habitats = pack.points.flatMap((point) => {
    const entries = point.capture?.entries;
    if (
      !entries ||
      !captureCategories.has(point.category) ||
      controlPoints.has(point.id)
    )
      return [];

    const [x, , z] = point.xyz;
    if (
      typeof point.id !== "string" ||
      !point.id ||
      !Number.isFinite(x) ||
      !Number.isFinite(z)
    )
      throw new Error(`${mapId} の生息地座標が不正です。`);

    const sourceUrl = new URL("index.html", mapOrigin);
    sourceUrl.search = new URLSearchParams({
      map: mapId,
      point: point.id,
    }).toString();
    const groupsWithCompletion = new Set(
      entries.flatMap(({ randomGroupId, branches }) =>
        randomGroupId &&
        branches.some(({ branch }) => branch === "condition_complete")
          ? [randomGroupId]
          : [],
      ),
    );
    return entries.map((entry) => {
      if (
        typeof entry.petId !== "string" ||
        !/^\d+$/u.test(entry.petId) ||
        !entry.branches.length
      )
        throw new Error(`${mapId} のキボ出現条件が不正です。`);
      return {
        gameId: entry.petId,
        mapId,
        pointId: point.id,
        x,
        z,
        conditions: conditionsFor(point, entry, groupsWithCompletion),
        sourceUrl: sourceUrl.href,
        sourceBuild,
      };
    });
  });
  if (!habitats.length)
    throw new Error(`${mapId} の生息地データに地点がありません。`);
  return habitats;
}

export async function scrapeKiboHabitats(
  build: string | undefined,
  read: (url: string) => Promise<string>,
) {
  if (!build || !/^\d+$/u.test(build))
    throw new Error("キボ図鑑の資料の版を確認できません。");
  const maps = await Promise.all(
    Object.keys(kiboHabitatRegions).map(async (mapId) => {
      const script = await read(`${mapOrigin}data/cn-${build}/${mapId}.js`);
      return parseHabitatMap(script, mapId, `CN-PC-${build}`);
    }),
  );
  return maps.flat();
}

export function writeKiboHabitats(db: DatabaseSync, habitats: KiboHabitat[]) {
  db.exec(`
    BEGIN;
    CREATE TABLE kibo_habitat (
      ${nonBlankText("game_id")} NOT NULL REFERENCES kibo(game_id),
      ${nonBlankText("map_id")} NOT NULL,
      ${nonBlankText("point_id")} NOT NULL,
      x REAL NOT NULL,
      z REAL NOT NULL,
      ${nonBlankText("conditions")} NOT NULL CHECK (json_type(conditions) = 'array'),
      ${nonBlankText("source_url")} NOT NULL,
      ${nonBlankText("source_build")} NOT NULL,
      PRIMARY KEY (game_id, map_id, point_id)
    ) STRICT, WITHOUT ROWID;
  `);
  const insert = db.prepare(`
    INSERT INTO kibo_habitat (game_id, map_id, point_id, x, z, conditions, source_url, source_build)
    SELECT ?, ?, ?, ?, ?, ?, ?, ? WHERE EXISTS (SELECT 1 FROM kibo WHERE game_id = ?)
  `);
  for (const point of habitats)
    insert.run(
      point.gameId,
      point.mapId,
      point.pointId,
      point.x,
      point.z,
      JSON.stringify(point.conditions),
      point.sourceUrl,
      point.sourceBuild,
      point.gameId,
    );
  db.exec("COMMIT");
}
