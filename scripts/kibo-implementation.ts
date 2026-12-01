const releaseGuide = "https://www.bilibili.com/video/BV1UT14zHEt7/";
const releaseChapters =
  "https://api.bilibili.com/x/player/pagelist?bvid=BV1UT14zHEt7";

export function parseImplementedKibos(input: {
  code?: number;
  data?: { page: number; part: string }[];
}) {
  if (input?.code !== 0 || !Array.isArray(input.data))
    throw new Error("正式版のキボ入手ガイドの目次を取得できません。");

  const entries = new Map<string, string>();
  for (const chapter of input.data) {
    if (
      !Number.isSafeInteger(chapter?.page) ||
      chapter.page < 1 ||
      typeof chapter.part !== "string"
    )
      throw new Error("正式版のキボ入手ガイドの目次が不正です。");
    if (chapter.part === "注意事项") continue;

    const title =
      chapter.part === "011，糖啾啾" ? "011A，糖啾啾" : chapter.part;
    const match = /^(\d{3})([A-Z]?)(?:-(\d{3})([A-Z]?))?，.+$/u.exec(title);
    if (!match || (match[3] && (match[1] > match[3] || match[2] !== match[4])))
      throw new Error(`キボ入手ガイドの図鑑番号が不正です。${chapter.part}`);

    const [, first, suffix, last = first] = match;
    for (let number = Number(first); number <= Number(last); number++) {
      const key = String(number).padStart(3, "0") + suffix;
      if (entries.has(key))
        throw new Error(`キボ入手ガイドの図鑑番号が重複しています。${key}`);
      entries.set(key, `${releaseGuide}?p=${chapter.page}`);
    }
  }
  if (!entries.size)
    throw new Error("正式版のキボ入手ガイドに図鑑番号がありません。");
  return entries;
}

export async function scrapeImplementedKibos(): Promise<Map<string, string>> {
  const response = await fetch(releaseChapters, {
    signal: AbortSignal.timeout(25_000),
  });
  if (!response.ok)
    throw new Error(
      `キボ入手ガイドの取得に失敗しました（HTTP ${response.status}）。`,
    );
  return parseImplementedKibos(await response.json());
}
