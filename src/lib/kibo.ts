export const kiboElements = [
  "火",
  "風",
  "地",
  "木",
  "氷",
  "水",
  "雷",
  "光",
  "闇",
] as const;

export const kiboJobs = {
  1: "点火",
  2: "手作業",
  3: "伐採",
  4: "元素",
  5: "畑仕事",
  6: "水やり",
  7: "採鉱",
  9: "世話",
  11: "鍛造",
} as const;

export function normalizeSearchText(text: string): string {
  return text
    .normalize("NFKC")
    .trim()
    .toLowerCase()
    .replace(/[ァ-ヶ]/gu, (kana) =>
      String.fromCharCode(kana.charCodeAt(0) - 0x60),
    );
}

export function matchesKiboName(name: string, query: string): boolean {
  return normalizeSearchText(name).includes(normalizeSearchText(query));
}

export function formatKiboNumber(number: string): string {
  return number ? `No. ${number.replace(/^0+(?=\d)/u, "")}` : "";
}
