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
  return normalizeKiboName(name).includes(normalizeKiboName(query));
}

export function formatKiboNumber(number: string): string {
  return number ? `No. ${number.replace(/^0+(?=\d)/u, "")}` : "";
}
