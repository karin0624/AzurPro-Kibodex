import type { Database, QueryExecResult } from "sql.js";
import {
  type KiboHabitatRegionId,
  kiboHabitatRegions,
} from "./kibo-habitat-regions";

export type HabitatTime = "day" | "night";

export type KiboHabitat = {
  region: KiboHabitatRegionId;
  x: number;
  z: number;
  time: HabitatTime | null;
};

function isRegion(value: unknown): value is KiboHabitatRegionId {
  return typeof value === "string" && Object.hasOwn(kiboHabitatRegions, value);
}

export function loadHabitats(db: Database) {
  const byKibo = new Map<string, KiboHabitat[]>();
  let result: QueryExecResult | undefined;
  try {
    [result] = db.exec(
      `SELECT game_id, map_id, x, z, time FROM kibo_habitat
       ORDER BY map_id, z DESC, x, point_id`,
    );
  } catch {
    return { byKibo, complete: false };
  }

  const represented = new Set<KiboHabitatRegionId>();
  let allPointsValid = true;
  for (const [gameId, region, x, z, time] of result?.values ?? []) {
    if (!isRegion(region)) continue;
    const id = typeof gameId === "string" ? gameId.trim() : "";
    if (
      !id ||
      typeof x !== "number" ||
      !Number.isFinite(x) ||
      typeof z !== "number" ||
      !Number.isFinite(z) ||
      (time !== null && time !== "day" && time !== "night")
    ) {
      allPointsValid = false;
      continue;
    }
    represented.add(region);
    const habitats = byKibo.get(id) ?? [];
    habitats.push({ region, x, z, time });
    byKibo.set(id, habitats);
  }
  return {
    byKibo,
    complete:
      allPointsValid &&
      represented.size === Object.keys(kiboHabitatRegions).length,
  };
}
