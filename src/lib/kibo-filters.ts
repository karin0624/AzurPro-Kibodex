import {
  cloneKiboIcon,
  closeDialogOnBackdrop,
  element,
  requireElement,
} from "./dom";
import { kiboElementIcon } from "./kibo-element-icon";
import {
  defaultGrowthStageComparison,
  defaultSelectionMode,
  emptyKiboFilters,
  growthStageComparisons,
  type KiboFilterOptions,
  type KiboFilters,
  type KiboMarkEffect,
  type KiboSelection,
  selectionModes,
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
      ],
    },
    {
      key: "starColor",
      title: "星彩",
      choices: [
        ["yes", "あり"],
        ["no", "なし"],
      ],
    },
    { key: "type", title: "タイプ", options: "types" },
  ],
} as const;

const selections = [...filterControls.groups, ...filterControls.skills];
const summaryOrder = [
  ...filterControls.groups,
  ...filterControls.fields,
  ...filterControls.skills,
];

export function writeKiboFilterParams(
  params: URLSearchParams,
  filters: KiboFilters,
) {
  for (const { key } of selections) {
    const { mode, values } = filters[key];
    const previous = new Set(params.getAll(key));
    if (
      previous.size !== values.length ||
      values.some((value) => !previous.has(value))
    ) {
      params.delete(key);
      for (const value of values) params.append(key, value);
    }
    const modeKey = `${key}Mode`;
    if (mode === defaultSelectionMode) params.delete(modeKey);
    else params.set(modeKey, mode);
  }
  for (const { key } of filterControls.fields) {
    if (filters[key]) params.set(key, filters[key]);
    else params.delete(key);
  }
  if (
    filters.growthStage &&
    filters.growthStageComparison !== defaultGrowthStageComparison
  ) {
    params.set("growthStageComparison", filters.growthStageComparison);
  } else {
    params.delete("growthStageComparison");
  }
}

function chip(
  name: string,
  value: string,
  caption = value,
  icon?: HTMLElement,
) {
  const label = element("label", "filter-chip filter-choice");
  const checkbox = document.createElement("input");
  checkbox.type = "checkbox";
  checkbox.name = name;
  checkbox.value = value;
  label.append(checkbox);
  if (icon) label.append(icon);
  if (caption !== value) {
    checkbox.setAttribute("aria-label", value);
    label.title = value;
  }
  label.append(element("span", undefined, caption));
  return label;
}

type SummaryValue = { value: string; label?: string; icon?: HTMLElement };

function summaryGroup(
  title: string,
  values: SummaryValue[],
  onRemove: (value: string, button: HTMLButtonElement) => void,
  mode?: KiboSelection["mode"],
) {
  const group = element("li", "filter-summary-group");
  group.append(element("span", "filter-summary-label", title));
  const chips = element("ul");
  for (const { value, label, icon } of values) {
    const item = element("li", "filter-summary-item");
    if (chips.childElementCount && mode) {
      item.append(element("span", "filter-summary-mode", mode.toUpperCase()));
    }
    const chip = element("span", "filter-chip filter-summary-chip");
    if (icon) chip.append(icon);
    chip.append(element("span", undefined, label ?? value));
    const button = element("button", "filter-summary-remove");
    button.type = "button";
    button.setAttribute("aria-label", `${title}「${value}」を解除`);
    const removeIcon = cloneKiboIcon("filter-remove");
    if (removeIcon) button.append(removeIcon);
    button.addEventListener("click", () => onRemove(value, button));
    chip.append(button);
    item.append(chip);
    chips.append(item);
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
  const marks = new Map<string, KiboMarkEffect>();

  for (const { key } of filterControls.groups) {
    requireElement(`#kibo-options-${key}`).replaceChildren(
      ...options[key].map((value) =>
        chip(
          key,
          value,
          value,
          key === "elements" ? kiboElementIcon(value) : undefined,
        ),
      ),
    );
  }
  for (const { key } of filterControls.skills) {
    const container = requireElement(`#kibo-options-${key}`);
    for (const { title, groups, wrapGroups } of options[key]) {
      const category = element("fieldset", "filter-effect-category");
      const layout = element(
        "div",
        wrapGroups
          ? "filter-effect-groups filter-stack-groups"
          : "filter-effect-groups",
      );
      category.append(element("legend", undefined, title), layout);
      for (const { title, options } of groups) {
        const chips = element("div", "filter-chips");
        chips.append(
          ...options.map(({ tag, label, mark }) => {
            if (mark) marks.set(tag, mark);
            return chip(
              key,
              tag,
              mark?.element ?? label,
              mark && kiboElementIcon(mark.element),
            );
          }),
        );
        if (title) {
          const group = element("fieldset", "filter-effect-group");
          group.append(element("legend", undefined, title), chips);
          layout.append(group);
        } else {
          layout.append(chips);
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
      commit(remaining);
    } else {
      const checkbox = form.querySelector<HTMLInputElement>(
        `input[name="${key}"][value="${CSS.escape(value)}"]`,
      );
      if (checkbox) checkbox.checked = false;
      commit({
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

  function renderAppliedFilters(filters: KiboFilters) {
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
          summaryGroup(title, [{ value: label }], (_, button) =>
            removeCriterion(key, criterion, button),
          ),
        );
      } else if (criterion.values.length) {
        const summaryValues = criterion.values.map((value): SummaryValue => {
          if (key === "elements")
            return { value, icon: kiboElementIcon(value) };
          const mark = marks.get(value);
          if (!mark) return { value };
          const icon = kiboElementIcon(mark.element, mark.element);
          return { value, label: `刻印${mark.action}`, icon };
        });
        groups.push(
          summaryGroup(
            title,
            summaryValues,
            (value, button) => removeCriterion(key, value, button),
            criterion.mode,
          ),
        );
      }
    }
    activeList.replaceChildren(...groups);
    summary.hidden = groups.length === 0;
  }

  function commit(filters: KiboFilters) {
    renderAppliedFilters(filters);
    onApply(filters);
  }

  function readFormFilters() {
    const values = new FormData(form);
    const filters = emptyKiboFilters();
    for (const { key } of selections) {
      const selectedMode = values.get(`${key}Mode`);
      const mode =
        selectionModes.find((value) => value === selectedMode) ??
        filters[key].mode;
      filters[key] = { values: values.getAll(key).map(String), mode };
    }
    for (const { key } of filterControls.fields) {
      filters[key] = String(values.get(key) ?? "");
    }
    const comparison = values.get("growthStageComparison");
    filters.growthStageComparison =
      growthStageComparisons.find((option) => option === comparison) ??
      defaultGrowthStageComparison;
    return filters;
  }

  function restoreFilters(params: URLSearchParams) {
    form.reset();
    for (const { key } of selections) {
      const values = new Set(params.getAll(key));
      for (const checkbox of form.querySelectorAll<HTMLInputElement>(
        `input[name="${key}"]`,
      )) {
        checkbox.checked = values.has(checkbox.value);
      }
    }
    for (const select of form.querySelectorAll("select")) {
      const value = params.get(select.name);
      if (
        value !== null &&
        [...select.options].some((option) => option.value === value)
      ) {
        select.value = value;
      }
    }
    growthStageComparison.disabled = growthStage.value === "";
    if (growthStageComparison.disabled) {
      growthStageComparison.value = defaultGrowthStageComparison;
    }
    const filters = readFormFilters();
    renderAppliedFilters(filters);
    return filters;
  }

  open.addEventListener("click", () => dialog.showModal());
  growthStage.addEventListener("change", () => {
    growthStageComparison.disabled = growthStage.value === "";
  });
  form.addEventListener("reset", () => {
    growthStageComparison.disabled = true;
  });
  requireElement(".dialog-close", dialog).addEventListener("click", () =>
    dialog.close(),
  );
  closeDialogOnBackdrop(dialog);
  form.addEventListener("submit", (event) => {
    event.preventDefault();
    commit(readFormFilters());
    dialog.close();
    requireElement("#count").focus();
  });
  requireElement("#kibo-filter-reset").addEventListener("click", () => {
    form.reset();
    commit(emptyKiboFilters());
    open.focus();
  });
  open.disabled = false;
  return restoreFilters;
}
