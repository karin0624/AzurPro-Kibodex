import assert from "node:assert/strict";
import { DatabaseSync } from "node:sqlite";
import test from "node:test";
import { gzipSync } from "node:zlib";
import {
  scrapeKiboHabitats,
  writeKiboHabitats,
} from "../scripts/scrape-kibo-habitats.ts";

function mapScript(mapId: string, points: unknown[], build = "CN-PC-3217420") {
  const payload = gzipSync(
    JSON.stringify({ mapId, sourceVersion: build, points }),
  ).toString("base64");
  return `window.TCMapData.receive("${mapId}","${payload}");\r\n`;
}

function species(
  petId: string,
  branch: "default" | "condition_complete" = "default",
  day: number | null = 100,
  night: number | null = 100,
) {
  return { petId, branches: [{ branch, probability: { day, night } }] };
}

test("進行条件や出現率にかかわらず地点を保持し、出現が昼か夜に限られる地点を記録する", async () => {
  const gatedPoint = "worldmap_100.json:6101410";
  const nightPoint = "worldmap_100.json:6100406";
  const branchChangesTimePoint = "worldmap_100.json:4500099";
  const controlPoint = "worldmap_100.json:200940";
  const spawnPoint = `${controlPoint}:path:0`;
  const maps: Record<string, unknown[]> = {
    "tc-100000": [
      {
        id: gatedPoint,
        xyz: [77.6, 145.965, 396.278],
        category: "capturable_kibo",
        raw: { appearCond: "12045#106022#11" },
        capture: {
          entries: [
            { ...species("500124"), randomGroupId: "3036" },
            {
              ...species("500125", "condition_complete", 100, 0),
              randomGroupId: "3036",
            },
          ],
        },
      },
      {
        id: nightPoint,
        xyz: [216.578, 140.193, -448.443],
        category: "capturable_kibo",
        capture: {
          entries: [
            { ...species("500354", "default", 0, 100), randomGroupId: "3012" },
            {
              ...species("500355", "condition_complete", 0, 100),
              randomGroupId: "3012",
            },
            species("999999"),
          ],
        },
      },
      {
        id: branchChangesTimePoint,
        xyz: [-205, 105, -198],
        category: "capturable_kibo",
        capture: {
          entries: [
            {
              petId: "500047",
              branches: [
                { branch: "default", probability: { day: 100, night: 0 } },
                {
                  branch: "condition_complete",
                  probability: { day: 0, night: 100 },
                },
              ],
            },
          ],
        },
      },
      {
        id: controlPoint,
        xyz: [-230, 102, -246],
        category: "capturable_kibo",
        capture: { entries: [species("500220", "default", null, null)] },
      },
      {
        id: spawnPoint,
        xyz: [-231.33, 102.23, -248.83],
        category: "kibo_spawn",
        randomPool: { controlPointId: controlPoint },
        capture: { entries: [species("500220", "default", 10, 10)] },
      },
    ],
    "tc-101000": [
      {
        id: "worldmap_101.json:6500618",
        xyz: [260, 120, 300],
        category: "capturable_kibo",
        capture: { entries: [species("500355", "default", 0, 100)] },
      },
    ],
    "tc-200000": [
      {
        id: "worldmap_200.json:600008",
        xyz: [6, 15.01, 43.34],
        category: "capturable_kibo",
        capture: { entries: [species("500025")] },
      },
    ],
  };
  const habitats = await scrapeKiboHabitats("3217420", async (url) => {
    const match =
      /^https:\/\/promilia\.wiki\/interactive-map\/data\/cn-3217420\/(tc-\d+)\.js$/u.exec(
        url,
      );
    assert.ok(match && maps[match[1]]);
    return mapScript(match[1], maps[match[1]]);
  });

  const db = new DatabaseSync(":memory:");
  try {
    db.exec(`
      CREATE TABLE kibo (game_id TEXT UNIQUE) STRICT;
      INSERT INTO kibo VALUES ('500124'), ('500125'), ('500354'), ('500355'),
        ('500220'), ('500025'), ('500047');
    `);
    writeKiboHabitats(db, habitats);
    const rows = db
      .prepare(
        `SELECT game_id, map_id, point_id, x, z, time, source_url, source_build
         FROM kibo_habitat ORDER BY game_id, map_id, point_id`,
      )
      .all();
    assert.deepEqual(
      rows.map(({ game_id, map_id, point_id, time }) => [
        game_id,
        map_id,
        point_id,
        time,
      ]),
      [
        ["500025", "tc-200000", "worldmap_200.json:600008", null],
        ["500047", "tc-100000", branchChangesTimePoint, null],
        ["500124", "tc-100000", gatedPoint, null],
        ["500125", "tc-100000", gatedPoint, "day"],
        ["500220", "tc-100000", spawnPoint, null],
        ["500354", "tc-100000", nightPoint, "night"],
        ["500355", "tc-100000", nightPoint, "night"],
        ["500355", "tc-101000", "worldmap_101.json:6500618", "night"],
      ],
    );
    const gatedRow = rows.find((row) => row.game_id === "500124");
    assert.ok(gatedRow);
    const { x, z, source_url, source_build } = gatedRow;
    assert.deepEqual(
      [x, z, source_url, source_build],
      [
        77.6,
        396.278,
        "https://promilia.wiki/interactive-map/index.html?map=tc-100000&point=worldmap_100.json%3A6101410",
        "CN-PC-3217420",
      ],
    );
    assert.deepEqual(db.prepare("PRAGMA foreign_key_check").all(), []);
  } finally {
    db.close();
  }
});

test("指定の版と異なる地図の取り込みを拒否する", async () => {
  await assert.rejects(
    scrapeKiboHabitats("3217421", async (url) => {
      const mapId = /\/cn-3217421\/(tc-\d+)\.js$/u.exec(url)?.[1];
      assert.ok(mapId);
      return mapScript(mapId, [], "CN-PC-3217420");
    }),
    /生息地データの版または形式が不正/u,
  );
});
