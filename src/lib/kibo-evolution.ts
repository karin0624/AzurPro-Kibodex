import itemNames from "../../data/kibo-evolution-item-names.json";
import { element, requireKiboIcon } from "./dom";

export type KiboEvolutionNode = { id: string; name: string };
export type KiboEvolutionStep = {
  from: string;
  to: string;
  requiredLevel?: number | null;
  materials: { id: string; itemId?: string; name: string; quantity?: number }[];
};

const japaneseItemNames: Readonly<Record<string, string>> = itemNames;

function evolutionCondition({ requiredLevel, materials }: KiboEvolutionStep) {
  const condition = element("small", "kibo-evolution-condition");
  if (requiredLevel) condition.append(`Lv. ${requiredLevel}で`);
  for (const [index, { id, itemId, name, quantity }] of materials.entries()) {
    if (index) condition.append("と");
    const nameJa = japaneseItemNames[itemId ?? id];
    const material = element("span", undefined, nameJa ?? name);
    if (!nameJa) material.lang = "zh-CN";
    condition.append("「", material, "」");
    if (quantity && quantity > 1) condition.append(`×${quantity}`);
  }
  if (materials.length) condition.append("を使って");
  condition.append("進化");
  return condition;
}

export function kiboEvolution(
  gameId: string,
  nodes: KiboEvolutionNode[],
  steps: KiboEvolutionStep[],
  namesById: ReadonlyMap<string, string>,
  portraitFor: (id: string) => HTMLImageElement | undefined,
) {
  if (!steps.length || nodes.length !== steps.length + 1) return;
  const route = element("ol");
  route.setAttribute("role", "list");
  for (const [index, { id, name }] of nodes.entries()) {
    const previous = nodes[index - 1];
    const step =
      previous &&
      steps.find(({ from, to }) => from === previous.id && to === id);
    if (previous && !step) return;

    const stage = element("li");
    if (step) {
      const arrow = element("span", "kibo-evolution-arrow");
      arrow.append(requireKiboIcon("disclosure"));
      stage.append(arrow);
    }
    if (id === gameId) stage.setAttribute("aria-current", "true");
    const portrait = portraitFor(id);
    if (portrait) stage.append(portrait);
    const nameJa = namesById.get(id);
    const label = element("span", undefined, nameJa ?? name);
    if (!nameJa) label.lang = "zh-CN";
    const text = element("div");
    text.append(label);
    if (step) text.append(evolutionCondition(step));
    stage.append(text);
    route.append(stage);
  }

  const section = element("section", "kibo-evolution");
  section.append(element("h3", undefined, "進化ルート"), route);
  return section;
}
