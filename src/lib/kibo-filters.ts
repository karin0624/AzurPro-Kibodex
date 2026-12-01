import { cloneKiboIcon, element, requireElement } from "./dom";
import {
  defaultGrowthStageComparison,
  emptyKiboFilters,
  growthStageComparisons,
  type KiboFilterOptions,
  type KiboFilters,
  type KiboSelection,
} from "./kibo-search";

export const filterControls = {
  groups: [
    { key: "elements", title: "属性" },
    { key: "jobs", title: "職種" },
  ],
  skills: [
    { key: "battleEffects", title: "キボ戦闘スキル" },
    { key: "fightEffects", title: "キボファイトスキル" },
  ],
  fields: [
    { key: "growthStage", title: "成長段階", options: "growthStages" },
    {
      key: "rideable",
      title: "騎乗可否",
      choices: [
        ["yes", "可"],
        ["no", "不可"],
        ["unknown", "未確認"],
      ],
    },
    {
      key: "starColor",
      title: "星彩",
      choices: [
        ["yes", "あり"],
        ["no", "なし"],
        ["unknown", "未確認"],
      ],
    },
    { key: "type", title: "タイプ", options: "types" },
  ],
  modes: ["or", "and"],
} as const;

const selections = [...filterControls.groups, ...filterControls.skills];
const summaryOrder = [
  ...filterControls.groups,
  ...filterControls.fields,
  ...filterControls.skills,
];

function chip(
  name: string,
  value: string,
  trait?: string,
  caption = trait ?? value,
) {
  const label = document.createElement("label");
  const checkbox = document.createElement("input");
  checkbox.type = "checkbox";
  checkbox.name = name;
  checkbox.value = value;
  label.append(checkbox);
  if (trait) {
    label.dataset.trait = trait;
    const icon = cloneKiboIcon(trait);
    if (icon) label.append(icon);
  }
  if (caption !== value) {
    checkbox.setAttribute("aria-label", value);
    label.title = value;
  }
  label.append(caption);
  return label;
}

function summaryGroup(
  title: string,
  values: string[],
  onRemove: (value: string, button: HTMLButtonElement) => void,
  mode?: KiboSelection["mode"],
) {
  const group = element("li", "filter-summary-group");
  const label = element("span", "filter-summary-label");
  label.append(element("span", undefined, title));
  if (values.length > 1 && mode) {
    label.append(element("span", "filter-summary-mode", mode.toUpperCase()));
  }
  group.append(label);
  const chips = element("ul");
  for (const value of values) {
    const chip = element("li", "filter-summary-chip", value);
    const button = element("button", "filter-summary-remove");
    button.type = "button";
    button.setAttribute("aria-label", `${title}「${value}」を解除`);
    const icon = cloneKiboIcon("filter-remove");
    if (icon) button.append(icon);
    button.addEventListener("click", () => onRemove(value, button));
    chip.append(button);
    chips.append(chip);
  }
  group.append(chips);
  return group;
}

export function setupKiboFilters(
  options: KiboFilterOptions,
  onApply: (filters: KiboFilters) => void,
) {
  const dialog = requireElement<HTMLDialogElement>("#kibo-filter-dialog");
  const open = requireElement<HTMLButtonElement>("#kibo-filters-open");
  const form = requireElement<HTMLFormElement>("#kibo-filter-form");
  const growthStage = requireElement<HTMLSelectElement>(
    "#kibo-filter-growthStage",
    form,
  );
  const growthStageComparison = requireElement<HTMLSelectElement>(
    '[name="growthStageComparison"]',
    form,
  );
  const summary = requireElement<HTMLDivElement>("#kibo-filter-summary");
  const activeList = requireElement<HTMLUListElement>(
    "#kibo-filter-summary > ul",
  );
  let applied = emptyKiboFilters();

  for (const { key } of filterControls.groups) {
    requireElement(`#kibo-options-${key}`).replaceChildren(
      ...options[key].map((value) =>
        chip(key, value, key === "elements" ? value : undefined),
      ),
    );
  }
  for (const { key } of filterControls.skills) {
    const container = requireElement(`#kibo-options-${key}`);
    for (const { title, groups } of options[key]) {
      const category = element("fieldset", "filter-effect-category");
      category.append(element("legend", undefined, title));
      for (const { title, options } of groups) {
        const chips = element("div", "filter-chips");
        chips.append(
          ...options.map(({ tag, label, element }) =>
            chip(key, tag, element, label),
          ),
        );
        if (title) {
          const group = element("fieldset", "filter-effect-group");
          group.append(element("legend", undefined, title), chips);
          category.append(group);
        } else {
          category.append(chips);
        }
      }
      container.append(category);
    }
  }
  for (const field of filterControls.fields) {
    if ("options" in field) {
      requireElement<HTMLSelectElement>(`#kibo-filter-${field.key}`).append(
        ...options[field.options].map((value) => new Option(value, value)),
      );
    }
  }

  function removeCriterion(
    key: (typeof summaryOrder)[number]["key"],
    value: string,
    trigger: HTMLButtonElement,
  ) {
    const index = Array.from(activeList.querySelectorAll("button")).indexOf(
      trigger,
    );
    const criterion = applied[key];
    if (typeof criterion === "string") {
      const select =
        key === "growthStage"
          ? growthStage
          : requireElement<HTMLSelectElement>(`#kibo-filter-${key}`, form);
      const clearDraft =
        select.value === value &&
        (key !== "growthStage" ||
          growthStageComparison.value === applied.growthStageComparison);
      if (clearDraft) select.value = "";

      const remaining = { ...applied, [key]: "" };
      if (key === "growthStage") {
        remaining.growthStageComparison = defaultGrowthStageComparison;
        if (clearDraft) {
          growthStageComparison.value = defaultGrowthStageComparison;
          growthStageComparison.disabled = true;
        }
      }
      apply(remaining);
    } else {
      const checkbox = form.querySelector<HTMLInputElement>(
        `input[name="${key}"][value="${CSS.escape(value)}"]`,
      );
      if (checkbox) checkbox.checked = false;
      apply({
        ...applied,
        [key]: {
          ...criterion,
          values: criterion.values.filter((item) => item !== value),
        },
      });
    }
    const buttons = activeList.querySelectorAll("button");
    (buttons[Math.min(index, buttons.length - 1)] ?? open).focus();
  }

  function apply(filters: KiboFilters) {
    applied = filters;
    const groups: HTMLLIElement[] = [];
    for (const control of summaryOrder) {
      const { key, title } = control;
      const criterion = filters[key];
      if (typeof criterion === "string") {
        if (!criterion) continue;
        const choice =
          "choices" in control &&
          control.choices.find(([value]) => value === criterion);
        let label = choice ? choice[1] : criterion;
        if (
          key === "growthStage" &&
          filters.growthStageComparison !== defaultGrowthStageComparison
        ) {
          label += filters.growthStageComparison;
        }
        groups.push(
          summaryGroup(title, [label], (_, button) =>
            removeCriterion(key, criterion, button),
          ),
        );
      } else if (criterion.values.length) {
        groups.push(
          summaryGroup(
            title,
            criterion.values,
            (value, button) => removeCriterion(key, value, button),
            criterion.mode,
          ),
        );
      }
    }
    activeList.replaceChildren(...groups);
    summary.hidden = groups.length === 0;
    onApply(filters);
  }
  open.addEventListener("click", () => dialog.showModal());
  growthStage.addEventListener("change", () => {
    growthStageComparison.disabled = growthStage.value === "";
  });
  form.addEventListener("reset", () => {
    growthStageComparison.disabled = true;
  });
  requireElement(".filter-close", dialog).addEventListener("click", () =>
    dialog.close(),
  );
  if (!("closedBy" in HTMLDialogElement.prototype)) {
    let backdropPointer: number | undefined;
    function isOutside({ clientX, clientY }: PointerEvent) {
      const { left, top, right, bottom } = dialog.getBoundingClientRect();
      return (
        clientX < left || clientX > right || clientY < top || clientY > bottom
      );
    }
    dialog.addEventListener("pointerdown", (event) => {
      backdropPointer =
        event.button === 0 && isOutside(event) ? event.pointerId : undefined;
    });
    dialog.addEventListener("pointerup", (event) => {
      if (event.pointerId === backdropPointer && isOutside(event)) {
        dialog.close();
      }
    });
  }
  form.addEventListener("submit", (event) => {
    event.preventDefault();
    const values = new FormData(form);
    const filters = emptyKiboFilters();
    for (const { key } of selections) {
      const mode = values.get(`${key}Mode`) === "and" ? "and" : "or";
      filters[key] = { values: values.getAll(key).map(String), mode };
    }
    for (const { key } of filterControls.fields) {
      filters[key] = String(values.get(key) ?? "");
    }
    const comparison = values.get("growthStageComparison");
    filters.growthStageComparison =
      growthStageComparisons.find((option) => option === comparison) ??
      defaultGrowthStageComparison;
    apply(filters);
    dialog.close();
    requireElement("#count").focus();
  });
  requireElement("#kibo-filter-reset").addEventListener("click", () => {
    form.reset();
    apply(emptyKiboFilters());
    open.focus();
  });
  open.disabled = false;
}
