import initSqlJs from "sql.js";
import wasmUrl from "sql.js/dist/sql-wasm.wasm?url";
import { matchesKiboName } from "./kibo";

function requireElement<T extends HTMLElement = HTMLElement>(
  selector: string,
  root: ParentNode = document,
) {
  const element = root.querySelector<T>(selector);
  if (!element) throw new Error(`要素が見つかりません: ${selector}`);
  return element;
}

const search = requireElement<HTMLInputElement>("#kibo-search");
const clear = requireElement<HTMLButtonElement>("#clear");
const retry = requireElement<HTMLButtonElement>("#retry");
const list = requireElement<HTMLUListElement>("#kibo-list");
const count = requireElement("#count");
const message = requireElement("#message");
const template = requireElement<HTMLTemplateElement>("#kibo-card");
const sourceTemplate = requireElement<HTMLTemplateElement>("#portrait-source");
const icons = new Map(
  Array.from(
    document.querySelectorAll<HTMLTemplateElement>("template[data-icon]"),
    (icon) => [icon.dataset.icon, icon],
  ),
);
const baseUrl = new URL(
  import.meta.env.BASE_URL.replace(/\/?$/, "/"),
  location.origin,
);
let kiboCards: { names: string[]; card: HTMLLIElement }[] | undefined;

function trait(name: string, label: string) {
  const chip = document.createElement("span");
  chip.className = "chip";
  chip.dataset.trait = name;
  const caption = document.createElement("span");
  caption.className = "sr-only";
  caption.textContent = label;
  chip.append(caption);
  const icon = icons.get(name) ?? icons.get("未確認");
  if (icon) chip.append(icon.content.cloneNode(true));
  chip.append(name);
  return chip;
}

function createCard(
  number: string,
  nameJa: string | null,
  nameZhCn: string | null,
  elements: string[],
  kiboType: string,
  imageUrl: string,
  sourceUrl: string,
) {
  const card = requireElement<HTMLLIElement>(
    "li",
    template.content.cloneNode(true) as DocumentFragment,
  );
  const name = nameJa ?? nameZhCn;
  if (!name) throw new Error("キボの名前がありません");
  const heading = requireElement("h2", card);
  requireElement(".number", card).textContent = number;
  if (nameJa === null) {
    heading.lang = "zh-CN";
    heading.textContent = `${name}?`;
    const silhouette = document.createElement("div");
    silhouette.className = "kibo-silhouette";
    silhouette.setAttribute("aria-hidden", "true");
    requireElement(".portrait", card).replaceWith(silhouette);
    requireElement(".traits", card).remove();
    return { card, names: [name] };
  }
  heading.textContent = nameJa;
  const image = requireElement<HTMLImageElement>("img", card);
  const articleUrl = URL.parse(sourceUrl);
  if (articleUrl?.protocol === "https:") {
    const source = document.createElement("a");
    source.className = "portrait-source";
    source.append(sourceTemplate.content.cloneNode(true));
    source.href = articleUrl.href;
    source.setAttribute("aria-label", `${name}の画像を出典で見る`);
    requireElement(".missing-label", card).replaceWith(source);
  }
  function showMissingImage() {
    image.hidden = true;
    requireElement(".no-image", card).hidden = false;
  }
  image.addEventListener("error", showMissingImage, { once: true });
  const portraitUrl = imageUrl && URL.parse(imageUrl, baseUrl);
  if (
    portraitUrl &&
    (portraitUrl.protocol === "https:" ||
      portraitUrl.origin === location.origin)
  ) {
    image.src = portraitUrl.href;
  } else {
    showMissingImage();
  }
  requireElement(".elements", card).append(
    ...elements.map((element) => trait(element, "属性 ")),
  );
  requireElement(".kibo-type", card).append(
    trait(kiboType || "未確認", "タイプ "),
  );
  return { card, names: nameZhCn ? [nameJa, nameZhCn] : [nameJa] };
}

function filterKibo() {
  clear.hidden = search.value.length === 0;
  if (!kiboCards) return;
  let matches = 0;
  for (const { card, names } of kiboCards) {
    card.hidden = !names.some((name) => matchesKiboName(name, search.value));
    if (!card.hidden) matches++;
  }
  count.textContent = `${matches}件`;
  message.hidden = matches > 0;
  message.textContent = "該当するキボはいません";
}

async function loadKibo() {
  message.hidden = false;
  message.textContent = "読み込み中…";
  count.textContent = "";
  retry.hidden = true;
  try {
    const [SQL, data] = await Promise.all([
      initSqlJs({ locateFile: () => wasmUrl }),
      fetch(new URL("kibo.sqlite", baseUrl), { cache: "no-cache" }).then(
        (response) => {
          if (!response.ok) throw new Error(String(response.status));
          return response.arrayBuffer();
        },
      ),
    ]);
    const db = new SQL.Database(new Uint8Array(data));
    try {
      const [result] = db.exec(
        "SELECT number, name_ja, name_zh_cn, elements, type, image_url, source_url FROM kibo ORDER BY number IS NULL, number, COALESCE(name_ja, name_zh_cn)",
      );
      kiboCards = (result?.values ?? []).map(
        ([number, nameJa, nameZhCn, elements, kiboType, imageUrl, sourceUrl]) =>
          createCard(
            String(number ?? ""),
            nameJa === null ? null : String(nameJa),
            nameZhCn === null ? null : String(nameZhCn),
            JSON.parse(String(elements)),
            String(kiboType ?? ""),
            String(imageUrl ?? ""),
            String(sourceUrl ?? ""),
          ),
      );
    } finally {
      db.close();
    }
    list.replaceChildren(...kiboCards.map(({ card }) => card));
    filterKibo();
  } catch {
    message.textContent = "図鑑を読み込めませんでした";
    retry.hidden = false;
  }
}

search.addEventListener("input", filterKibo);
clear.addEventListener("click", () => {
  search.value = "";
  filterKibo();
  search.focus();
});
retry.addEventListener("click", () => location.reload());
void loadKibo();
