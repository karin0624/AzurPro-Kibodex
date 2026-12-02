import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import checksums from "../data/kibo-habitat-tile-checksums.json" with {
  type: "json",
};
import { kiboHabitatRegions } from "../src/lib/kibo-habitat-regions";
import {
  maxTileLevel,
  overviewTileLevel,
  tileFile,
  tilesPerSide,
} from "../src/lib/kibo-habitat-tiles";

const regionChecksums: Readonly<Record<string, string | undefined>> = checksums;

export function checkHabitatTiles(publicDir: URL) {
  for (const [id, { name, tilePath }] of Object.entries(kiboHabitatRegions)) {
    if (!tilePath) continue;
    const directory = new URL(tilePath, publicDir);
    const checksum = createHash("sha256");
    for (let level = overviewTileLevel + 1; level <= maxTileLevel; level++) {
      const half = tilesPerSide(level) / 2;
      for (let y = -half; y < half; y++) {
        for (let x = -half; x < half; x++) {
          const file = tileFile(level, x, y);
          try {
            const bytes = readFileSync(new URL(file, directory));
            checksum.update(createHash("sha256").update(bytes).digest());
          } catch (cause) {
            throw new Error(
              `${name} の詳細タイルを読み込めません。${tilePath}${file}`,
              { cause },
            );
          }
        }
      }
    }
    if (checksum.digest("hex") !== regionChecksums[id])
      throw new Error(`${name} の詳細タイルが検証済み画像と一致しません。`);
  }
}
