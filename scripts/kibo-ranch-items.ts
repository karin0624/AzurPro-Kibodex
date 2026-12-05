import { writeFile } from "node:fs/promises";
import { basename, join } from "node:path";
import type { DatabaseSync } from "node:sqlite";
import { nonBlankText } from "./kibo-database.ts";

type RanchItemSource = { id: string; imageSourceUrl: string };
export type RanchItem = RanchItemSource & {
  nameJa: string;
  descriptionJa: string;
};

type ItemSettings = {
  rows: { id: number; name: string; desc: string; icon: string }[];
  texts: { "ja-JP": Record<string, string> };
};

export const ranchItemImagesDirectory = "kibo-ranch-item-images";

export function localizeKiboRanchItems(
  sources: RanchItemSource[],
  japaneseTexts: ReadonlyMap<string, string>,
  settings: ItemSettings,
): RanchItem[] {
  if (!sources.length) throw new Error("放牧アイテムを取得できません。");
  const itemsById = new Map(settings.rows.map((row) => [String(row.id), row]));
  return Array.from(
    Map.groupBy(sources, ({ id }) => id),
    ([id, sources]) => {
      const [{ imageSourceUrl }] = sources;
      const item = itemsById.get(id);
      if (
        !item ||
        basename(imageSourceUrl).toLowerCase() !==
          basename(item.icon).toLowerCase() ||
        sources.some((source) => source.imageSourceUrl !== imageSourceUrl)
      )
        throw new Error(
          `放牧アイテム ${id} の画像または設定を照合できません。`,
        );

      const nameJa = japaneseTexts.get(`common_item:${item.name}`)?.trim();
      const descriptionJa = japaneseTexts
        .get(`common_item:${item.desc}`)
        ?.trim();
      const configuredTexts = settings.texts["ja-JP"];
      if (
        !nameJa ||
        !descriptionJa ||
        nameJa !== configuredTexts[item.name]?.trim() ||
        descriptionJa !== configuredTexts[item.desc]?.trim() ||
        /\{\d+\}/u.test(descriptionJa)
      )
        throw new Error(
          `放牧アイテム ${id} の日本語名または説明を確認できません。`,
        );

      return { id, nameJa, descriptionJa, imageSourceUrl };
    },
  );
}

export function writeKiboRanchItems(
  db: DatabaseSync,
  items: RanchItem[],
  textSourceUrl: string,
  build: string,
) {
  db.exec(`
    BEGIN;
    CREATE TABLE kibo_ranch_item (
      ${nonBlankText("id")} PRIMARY KEY,
      ${nonBlankText("name_ja")} NOT NULL,
      ${nonBlankText("description_ja")} NOT NULL,
      ${nonBlankText("text_source_url")} NOT NULL,
      ${nonBlankText("image_source_url")} NOT NULL,
      ${nonBlankText("source_build")} NOT NULL
    ) STRICT, WITHOUT ROWID;
  `);
  const insert = db.prepare(
    `INSERT INTO kibo_ranch_item
       (id, name_ja, description_ja, text_source_url, image_source_url, source_build)
     VALUES (?, ?, ?, ?, ?, ?)`,
  );
  for (const { id, nameJa, descriptionJa, imageSourceUrl } of items)
    insert.run(id, nameJa, descriptionJa, textSourceUrl, imageSourceUrl, build);
  db.exec("COMMIT");
}

export async function writeKiboRanchItemImages(
  directory: string,
  items: RanchItem[],
  fetchImage: (url: string) => Promise<Buffer>,
) {
  const pngSignature = "89504e470d0a1a0a";
  for (const { id, imageSourceUrl } of items) {
    const bytes = await fetchImage(imageSourceUrl);
    if (bytes.subarray(0, 8).toString("hex") !== pngSignature)
      throw new Error(`放牧アイテム ${id} の画像が PNG ではありません。`);
    await writeFile(join(directory, `${id}.png`), bytes);
  }
}
