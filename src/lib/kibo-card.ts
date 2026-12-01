import { cloneKiboIcon, element, requireElement } from "./dom";
import { formatKiboNumber } from "./kibo";
import { filterControls } from "./kibo-filters";
import {
  availability,
  type KiboFilters,
  type KiboSearchEntry,
  sortedKiboJobs,
} from "./kibo-search";
import { setupKiboSkills } from "./kibo-skills";

export type Kibo = KiboSearchEntry & {
  number: string;
  name: string;
  language: "ja" | "zh-CN";
  imageUrl: string;
  sourceUrl: string;
  starColorFromBeta: boolean;
};

const template = requireElement<HTMLTemplateElement>("#kibo-card");

function fillHeading(card: HTMLLIElement, kibo: Kibo) {
  const name = element("h2", "kibo-name", kibo.name);
  name.lang = kibo.language;
  const icons = requireElement(".kibo-elements", card);
  icons.before(name);
  for (const value of kibo.elements.length ? kibo.elements : ["未確認"]) {
    const attribute = element("span", "kibo-element");
    const label = value === "未確認" ? "属性未確認" : `${value}属性`;
    attribute.dataset.trait = value;
    attribute.title = label;
    attribute.setAttribute("role", "img");
    attribute.setAttribute("aria-label", label);
    const icon = cloneKiboIcon(value);
    if (icon) attribute.append(icon);
    icons.append(attribute);
  }
  const type = requireElement(".kibo-type", card);
  type.dataset.trait = kibo.type ?? "未確認";
  const icon = cloneKiboIcon(type.dataset.trait) ?? cloneKiboIcon("未確認");
  if (icon) type.append(icon);
  type.append(type.dataset.trait);
  const number = requireElement(".number", card);
  number.textContent = formatKiboNumber(kibo.number);
  number.hidden = !kibo.number;
}

function setupPortrait(card: HTMLLIElement, kibo: Kibo, baseUrl: URL) {
  const portrait = requireElement(".portrait", card);
  const placeholder = requireElement(".portrait-placeholder", portrait);
  const articleUrl = URL.parse(kibo.sourceUrl);
  if (articleUrl?.protocol === "https:") {
    const source = element("a", "portrait-source");
    source.href = articleUrl.href;
    source.setAttribute("aria-label", `${kibo.name}の画像を出典で見る`);
    source.append(...portrait.children);
    portrait.append(source);
  } else {
    requireElement(".portrait-label", placeholder).textContent = "画像なし";
  }

  if (kibo.language === "zh-CN") {
    const silhouette = element("span", "kibo-silhouette");
    silhouette.setAttribute("aria-hidden", "true");
    placeholder.prepend(silhouette);
  }

  if (!kibo.imageUrl) return;
  const imageUrl = URL.parse(kibo.imageUrl, baseUrl);
  if (
    !imageUrl ||
    (imageUrl.protocol !== "https:" && imageUrl.origin !== location.origin)
  )
    return;
  const image = requireElement<HTMLImageElement>("img", portrait);
  image.addEventListener(
    "error",
    () => {
      image.hidden = true;
      placeholder.hidden = false;
    },
    { once: true },
  );
  image.src = imageUrl.href;
  image.hidden = false;
  placeholder.hidden = true;
}

function basicInformation(kibo: Kibo) {
  const facts = element("dl", "kibo-facts");
  function addFact(label: string, value: string, wide = false) {
    const fact = element(
      "div",
      wide ? "kibo-fact kibo-fact-wide" : "kibo-fact",
    );
    const data = element("dd", undefined, value);
    fact.append(element("dt", undefined, label), data);
    facts.append(fact);
    return data;
  }
  for (const field of filterControls.fields) {
    if (field.key === "type") continue;
    const value =
      "choices" in field
        ? field.choices.find(
            ([value]) => value === availability(kibo[field.key]),
          )?.[1]
        : kibo[field.key];
    const data = addFact(field.title, value ?? "未確認");
    if (field.key === "starColor" && kibo.starColorFromBeta)
      data.append(element("small", "kibo-fact-basis", "テスト版"));
  }
  addFact("職種", sortedKiboJobs(kibo.jobs).join("・") || "未確認", true);
  const chineseName = kibo.names[1];
  if (chineseName && chineseName !== kibo.name)
    addFact("中国語名", chineseName, true).lang = "zh-CN";
  return facts;
}

export function createKiboCard(kibo: Kibo, index: number, baseUrl: URL) {
  const card = requireElement<HTMLLIElement>(
    "li",
    template.content.cloneNode(true) as DocumentFragment,
  );
  fillHeading(card, kibo);
  setupPortrait(card, kibo, baseUrl);
  const basic = requireElement<HTMLDetailsElement>(".kibo-basic", card);
  basic.append(basicInformation(kibo));
  const applySkillFilters = setupKiboSkills(
    requireElement<HTMLDetailsElement>(".kibo-skills", card),
    kibo,
    `kibo-${index}`,
    `${formatKiboNumber(kibo.number)} ${kibo.name}のスキル`.trim(),
  );

  let applied: KiboFilters | undefined;
  function applyFilters(filters: KiboFilters) {
    if (applied === filters) return;
    applied = filters;
    basic.open =
      filterControls.groups.some(({ key }) => filters[key].values.length > 0) ||
      filterControls.fields.some(({ key }) => Boolean(filters[key]));
    applySkillFilters(filters);
  }

  return { card, applyFilters };
}
