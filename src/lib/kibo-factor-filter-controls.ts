import { element, requireElement, requireKiboIcon } from "./dom";
import {
  defaultFactorComparison,
  factorComparisons,
  factorKinds,
  formatFactorRank,
  type KiboFactorFilter,
  type KiboFactorFilters,
  type KiboFactorKind,
  type KiboFactorOptions,
  sameFactorCriterion,
} from "./kibo-factors";
import { createTooltip } from "./kibo-tooltip";

type Rank = KiboFactorFilter["rank"];

function rankEditor(
  row: HTMLElement,
  template: HTMLTemplateElement,
  name: string,
  id: string,
  changeRank: (rank: Rank) => void,
) {
  const panel = requireElement("[popover]", template.content).cloneNode(
    true,
  ) as HTMLElement;
  panel.id = id;
  panel.setAttribute("aria-label", `${name}の等級設定`);
  const trigger = element("button", "filter-factor-rank icon-label");
  trigger.type = "button";
  trigger.popoverTargetElement = panel;
  const label = element("span");
  trigger.append(label);
  trigger.append(requireKiboIcon("disclosure"));
  const close = requireElement<HTMLButtonElement>("button", panel);
  close.popoverTargetElement = panel;
  const select = requireElement<HTMLSelectElement>("select", panel);
  select.setAttribute("aria-label", `${name}の付く最高等級`);
  const comparisons = requireElement<HTMLFieldSetElement>("fieldset", panel);
  const radios = Array.from(comparisons.querySelectorAll("input"));
  for (const radio of radios) radio.name = id;

  panel.addEventListener("change", () => {
    const comparison =
      factorComparisons.find((value) =>
        radios.some((radio) => radio.checked && radio.value === value),
      ) ?? defaultFactorComparison;
    changeRank(
      select.value ? { rarity: Number(select.value), comparison } : undefined,
    );
  });

  let summary = "";
  const updateLabel = () => {
    const open = panel.matches(":popover-open");
    label.textContent = open ? "等級設定" : summary || "等級を指定";
    trigger.setAttribute(
      "aria-label",
      open
        ? `${name}の等級設定`
        : summary
          ? `${name}の等級 ${summary}`
          : `${name}の等級を指定`,
    );
  };
  panel.addEventListener("toggle", updateLabel);
  row.append(trigger, panel);

  return (filter?: KiboFactorFilter) => {
    if (!filter && panel.matches(":popover-open")) panel.hidePopover();
    trigger.hidden = !filter;
    const rank = filter?.rank;
    summary = rank ? formatFactorRank(rank) : "";
    updateLabel();
    select.value = rank ? String(rank.rarity) : "";
    comparisons.disabled = !rank;
    for (const radio of radios)
      radio.checked =
        radio.value === (rank?.comparison ?? defaultFactorComparison);
  };
}

export function setupFactorFilterControls(
  dialog: HTMLDialogElement,
  options: KiboFactorOptions,
) {
  const template = requireElement<HTMLTemplateElement>(
    "#kibo-factor-rank-editor",
    dialog,
  );
  const selected = {
    innate: new Map<string, KiboFactorFilter>(),
    shiny: new Map<string, KiboFactorFilter>(),
  };
  const rows = {
    innate: new Map<string, () => void>(),
    shiny: new Map<string, () => void>(),
  };

  for (const kind of factorKinds) {
    const details = requireElement<HTMLDetailsElement>(
      `#kibo-factors-${kind}`,
      dialog,
    );
    details.hidden = !options[kind].length;
    const container = requireElement(".filter-factor-options", details);
    const count = requireElement(".filter-factor-count", details);
    const draft = selected[kind];
    for (const [index, { name, description, ranked }] of options[
      kind
    ].entries()) {
      const row = element("div", "filter-factor-row");
      const choice = element("button", "filter-factor-choice icon-label");
      choice.type = "button";
      choice.append(requireKiboIcon("filter-check"));
      choice.append(element("span", undefined, name));
      const info = element("button", "filter-icon-button");
      info.setAttribute("aria-label", `${name}の効果`);
      info.append(requireKiboIcon("filter-help"));
      const { tooltip } = createTooltip(info, description);
      row.append(choice, info, tooltip);
      const showRank =
        kind === "innate" && ranked
          ? rankEditor(
              row,
              template,
              name,
              `kibo-factor-rank-${index}`,
              (rank) => {
                draft.set(name, rank ? { name, rank } : { name });
                render();
              },
            )
          : undefined;
      function render() {
        choice.setAttribute("aria-pressed", String(draft.has(name)));
        showRank?.(draft.get(name));
        count.textContent = draft.size ? `${draft.size}件選択` : "";
      }
      choice.addEventListener("click", () => {
        if (draft.has(name)) draft.delete(name);
        else draft.set(name, { name });
        render();
      });
      rows[kind].set(name, render);
      render();
      container.append(row);
    }
    const closePopovers = () => {
      for (const panel of container.querySelectorAll<HTMLElement>(
        ":popover-open",
      ))
        panel.hidePopover();
    };
    details.addEventListener("toggle", () => {
      if (!details.open) closePopovers();
    });
    dialog.addEventListener("close", closePopovers);
  }
  return {
    read(): KiboFactorFilters {
      const filters: KiboFactorFilters = { innate: [], shiny: [] };
      for (const kind of factorKinds) {
        for (const { name } of options[kind]) {
          const criterion = selected[kind].get(name);
          if (criterion) filters[kind].push(criterion);
        }
      }
      return filters;
    },
    restore(filters: KiboFactorFilters) {
      for (const kind of factorKinds) {
        selected[kind].clear();
        for (const filter of filters[kind]) {
          if (rows[kind].has(filter.name))
            selected[kind].set(filter.name, filter);
        }
        for (const render of rows[kind].values()) render();
      }
    },
    clear(kind: KiboFactorKind, criterion: KiboFactorFilter) {
      const draft = selected[kind].get(criterion.name);
      if (draft && sameFactorCriterion(draft, criterion)) {
        selected[kind].delete(criterion.name);
        rows[kind].get(criterion.name)?.();
      }
    },
  };
}
