import kiboNameSearchAliases from "../../data/kibo-name-search-aliases.json" with {
  type: "json",
};

const nameSearchAliases = new Map(Object.entries(kiboNameSearchAliases));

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

export const kiboNumberCharacters = /[a-z0-9]/gu;

export function normalizeKiboName(name: string): string {
  return name
    .normalize("NFKC")
    .trim()
    .toLowerCase()
    .replace(/[ァ-ヶ]/gu, (kana) =>
      String.fromCharCode(kana.charCodeAt(0) - 0x60),
    );
}

export function matchesKiboName(name: string, query: string): boolean {
  const normalized = normalizeKiboName(query);
  if (normalizeKiboName(name).includes(normalized)) return true;
  return (
    nameSearchAliases.get(name)?.some((alias) => alias.includes(normalized)) ??
    false
  );
}

export function formatKiboNumber(number: string): string {
  return number.replace(/^0+(?=\d)/u, "");
}
