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

function imageChecksum(url: URL) {
  try {
    return createHash("sha256").update(readFileSync(url)).digest();
  } catch (cause) {
    throw new Error(`地図画像を読み込めません。${url.pathname}`, { cause });
  }
}

export function checkHabitatTiles(publicDir: URL) {
  for (const [id, { name, image, tilePath }] of Object.entries(
    kiboHabitatRegions,
  )) {
    if (!tilePath) continue;
    const directory = new URL(tilePath, publicDir);
    const checksum = createHash("sha256").update(
      imageChecksum(new URL(`habitat/${image}`, publicDir)),
    );
    for (let level = overviewTileLevel + 1; level <= maxTileLevel; level++) {
      const half = tilesPerSide(level) / 2;
      for (let y = -half; y < half; y++) {
        for (let x = -half; x < half; x++) {
          checksum.update(
            imageChecksum(new URL(tileFile(level, x, y), directory)),
          );
        }
      }
    }
    if (checksum.digest("hex") !== regionChecksums[id])
      throw new Error(`${name} の地図画像が検証済み画像と一致しません。`);
  }
}
