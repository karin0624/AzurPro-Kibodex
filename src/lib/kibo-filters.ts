import {
  closeDialogOnBackdrop,
  element,
  requireElement,
  requireKiboIcon,
} from "./dom";
import { normalizeKiboName } from "./kibo";
import { kiboElementIcon } from "./kibo-element-icon";
import { setupFactorFilterControls } from "./kibo-factor-filter-controls";
import {
  factorKindLabels,
  factorKinds,
  formatFactorRank,
  type KiboFactorKind,
  type KiboFactorOptions,
  readFactorParams,
  writeFactorParams,
} from "./kibo-factors";
import {
  readJobRatingParams,
  setupJobRatingFilters,
  writeJobRatingParams,
} from "./kibo-job-rating-filters";
import {
  type KiboRanchItem,
  kiboRanchItemGroups,
  kiboRanchItemIcon,
  kiboRanchItemSearchNames,
} from "./kibo-ranch";
import {
  defaultGrowthStageComparison,
  defaultSelectionMode,
  emptyKiboFilters,
  findSkillAmountOption,
  formatJobRatingFilter,
  formatSkillAmount,
  growthStageComparisons,
  type KiboFilterOptions,
  type KiboFilters,
  type KiboMarkEffect,
  type KiboSelection,
  type KiboSkillSelection,
  type SkillAmountCategory,
  type SkillAmountFilter,
  sameFilterValues,
  selectedJobs,
  selectionModes,
  skillAmountComparisons,
} from "./kibo-search";
import { setupSkillValueFilters } from "./kibo-skill-value-filters";
import { skillValueMetrics } from "./kibo-skill-values";

export const filterControls = {
  groups: [
    { key: "elements", title: "属性" },
    { key: "jobs", title: "職種" },
  ],
  ranch: { key: "ranchItems", title: "牧場の入手アイテム" },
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

export const kiboSelectionControls = [
  ...filterControls.groups,
  filterControls.ranch,
  ...filterControls.skills,
];
const summaryOrder = [
  ...filterControls.groups,
  ...filterControls.fields,
  filterControls.ranch,
  ...filterControls.skills,
];

type SkillFilterKey = (typeof filterControls.skills)[number]["key"];

function isSkillFilter(key: string): key is SkillFilterKey {
  return key === "battleEffects" || key === "fightEffects";
}

function readSkillAmountParams(
  params: URLSearchParams,
  key: SkillFilterKey,
  categories: SkillAmountCategory[],
) {
  const options = categories.flatMap(({ options }) => options);
  const result = new Map<string, SkillAmountFilter>();
  for (const entry of params.getAll(`${key}Amount`)) {
    let decoded: unknown;
    try {
      decoded = JSON.parse(entry);
    } catch {
      continue;
    }
    if (!Array.isArray(decoded) || decoded.length !== 4) continue;
    const [tag, rawMetric, amount, rawComparison] = decoded;
    if (typeof tag !== "string") continue;
    const option = findSkillAmountOption(options, tag);
    const metric = option?.metrics.find((value) => value === rawMetric);
    const comparison = skillAmountComparisons.find(
      (value) => value === rawComparison,
    );
    if (
      !option ||
      !metric ||
      !comparison ||
      typeof amount !== "number" ||
      !Number.isFinite(amount) ||
      amount < 0 ||
      (skillValueMetrics[metric].integer && !Number.isSafeInteger(amount))
    )
      continue;
    result.set(option.tag, { tag, metric, amount, comparison });
  }
  return [...result.values()];
}

function withSkillAmounts(
  selection: KiboSkillSelection,
  amounts: SkillAmountFilter[],
): KiboSkillSelection {
  return amounts.length
    ? { ...selection, amounts }
    : { values: selection.values, mode: selection.mode };
}

export function writeKiboFilterParams(
  params: URLSearchParams,
  filters: KiboFilters,
) {
  for (const { key } of kiboSelectionControls) {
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
  for (const { key } of filterControls.skills) {
    const name = `${key}Amount`;
    const amounts = (filters[key].amounts ?? []).map(
      ({ tag, metric, amount, comparison }) =>
        JSON.stringify([tag, metric, amount, comparison]),
    );
    if (sameFilterValues(params.getAll(name), amounts)) continue;
    params.delete(name);
    for (const amount of amounts) params.append(name, amount);
  }
  writeJobRatingParams(params, filters.jobs.ratings);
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
  writeFactorParams(params, filters.factors);
}

function chip(
  name: string,
  value: string,
  caption = value,
  icon?: HTMLElement,
  accessibleName = value,
) {
  const label = element("label", "filter-chip filter-choice icon-label");
  const checkbox = document.createElement("input");
  checkbox.type = "checkbox";
  checkbox.name = name;
  checkbox.value = value;
  label.append(checkbox);
  label.append(requireKiboIcon("filter-check"));
  if (icon) label.append(icon);
  if (caption !== accessibleName) {
    checkbox.setAttribute("aria-label", accessibleName);
    label.title = accessibleName;
  }
  label.append(element("span", undefined, caption));
  return label;
}

function filterCategory(title: string, content: HTMLElement) {
  const category = element("fieldset", "filter-category");
  content.classList.add("filter-option-content");
  category.append(element("legend", undefined, title), content);
  return category;
}

type SummaryValue = {
  value: string;
  label?: string;
  icon?: HTMLElement;
  removeLabel?: string;
};

function summaryGroup(
  title: string,
  values: SummaryValue[],
  onRemove: (value: string, button: HTMLButtonElement) => void,
  mode?: KiboSelection["mode"],
) {
  const group = element("li", "filter-summary-group");
  group.append(element("span", "filter-summary-label", title));
  const chips = element("ul");
  for (const { value, label, icon, removeLabel } of values) {
    const item = element("li", "filter-summary-item");
    if (chips.childElementCount && mode) {
      item.append(element("span", "filter-summary-mode", mode.toUpperCase()));
    }
    const chip = element("span", "filter-chip filter-summary-chip icon-label");
    if (icon) chip.append(icon);
    chip.append(element("span", undefined, label ?? value));
    const button = element("button", "filter-summary-remove");
    button.type = "button";
    button.setAttribute(
      "aria-label",
      `${title}「${removeLabel ?? value}」を解除`,
    );
    button.append(requireKiboIcon("filter-remove"));
    button.addEventListener("click", () => onRemove(value, button));
    chip.append(button);
    item.append(chip);
    chips.append(item);
  }
  group.append(chips);
  return group;
}

function setupNumericSelection<T extends { clear(value: string): void }>(
  container: HTMLElement,
  manual: Set<string>,
  setupEditor: (onChange: (numeric: Set<string>) => void) => T,
) {
  const checkboxes = container.querySelectorAll<HTMLInputElement>(
    "input[type=checkbox]",
  );
  const editor = setupEditor((numeric) => {
    for (const checkbox of checkboxes) {
      checkbox.checked =
        manual.has(checkbox.value) || numeric.has(checkbox.value);
    }
  });
  container.addEventListener("change", ({ target }) => {
    if (!(target instanceof HTMLInputElement)) return;
    if (target.checked) manual.add(target.value);
    else {
      manual.delete(target.value);
      editor.clear(target.value);
    }
  });
  return editor;
}

export function setupKiboFilters(
  options: KiboFilterOptions & {
    factors: KiboFactorOptions;
    ranchItems: ReadonlyMap<string, KiboRanchItem>;
  },
  onApply: (filters: KiboFilters) => void,
) {
  const dialog = requireElement<HTMLDialogElement>("#kibo-filter-dialog");
  const open = requireElement<HTMLButtonElement>("#kibo-filters-open");
  const form = requireElement<HTMLFormElement>("#kibo-filter-form");
  const factorEditor = setupFactorFilterControls(dialog, options.factors);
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
  const manualSkillTags = new Map<SkillFilterKey, Set<string>>();
  const skillEditors = new Map<
    SkillFilterKey,
    ReturnType<typeof setupSkillValueFilters>
  >();
  const skillAmountOptions = {
    battleEffects: options.battleAmounts,
    fightEffects: options.fightAmounts,
  };
  const ranch = requireElement("#kibo-ranch-filters", dialog);
  ranch.hidden = !options.ranchItems.size;
  const ranchQuery = requireElement<HTMLInputElement>(
    'input[type="search"]',
    ranch,
  );
  const ranchStatus = requireElement('[role="status"]', ranch);
  const ranchGroups = kiboRanchItemGroups(options.ranchItems.values()).map(
    ({ title, items }) => {
      const chips = element("div", "filter-chips");
      const choices = items.map(({ id, name }) => ({
        searchNames: kiboRanchItemSearchNames(name),
        label: chip("ranchItems", id, name, kiboRanchItemIcon(id), name),
      }));
      chips.append(...choices.map(({ label }) => label));
      return { group: filterCategory(title, chips), choices };
    },
  );
  requireElement(
    `#kibo-options-${filterControls.ranch.key}`,
    ranch,
  ).replaceChildren(...ranchGroups.map(({ group }) => group));
  function filterRanchChips() {
    const query = normalizeKiboName(ranchQuery.value);
    for (const { group, choices } of ranchGroups) {
      for (const { searchNames, label } of choices)
        label.hidden = !searchNames.some((name) => name.includes(query));
      group.hidden = choices.every(({ label }) => label.hidden);
    }
    updateRanchStatus();
  }
  function updateRanchStatus() {
    const selected = ranch.querySelectorAll("input:checked").length;
    const status = [];
    if (ranchGroups.every(({ group }) => group.hidden))
      status.push("該当するアイテムはありません");
    if (selected) status.push(`${selected}件選択中`);
    ranchStatus.textContent = status.join(" · ");
  }
  ranchQuery.addEventListener("input", filterRanchChips);
  ranch.addEventListener("change", updateRanchStatus);
  ranchQuery.addEventListener("keydown", (event) => {
    if (event.key === "Enter" && !event.isComposing) event.preventDefault();
  });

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
  const manualJobs = new Set<string>();
  const jobEditor = setupNumericSelection(
    requireElement("#kibo-options-jobs"),
    manualJobs,
    (onChange) => setupJobRatingFilters(options.jobs, onChange),
  );
  for (const { key } of filterControls.skills) {
    const container = requireElement(`#kibo-options-${key}`);
    for (const { title, groups, wrapGroups } of options[key]) {
      const layout = element(
        "div",
        wrapGroups
          ? "filter-effect-groups filter-stack-groups"
          : "filter-effect-groups",
      );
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
        layout.append(title ? filterCategory(title, chips) : chips);
      }
      container.append(filterCategory(title, layout));
    }
    const manual = new Set<string>();
    manualSkillTags.set(key, manual);
    skillEditors.set(
      key,
      setupNumericSelection(container, manual, (onChange) =>
        setupSkillValueFilters(key, skillAmountOptions[key], onChange),
      ),
    );
  }
  for (const field of filterControls.fields) {
    if ("options" in field) {
      requireElement<HTMLSelectElement>(`#kibo-filter-${field.key}`).append(
        ...options[field.options].map((value) => new Option(value, value)),
      );
    }
  }

  function removeCriterion(
    key: (typeof summaryOrder)[number]["key"] | KiboFactorKind,
    value: string,
  ) {
    if (key === "innate" || key === "shiny") {
      const selected = applied.factors[key];
      const criterion = selected.find(({ name }) => name === value);
      if (criterion) factorEditor.clear(key, criterion);
      commit({
        ...applied,
        factors: {
          ...applied.factors,
          [key]: selected.filter(({ name }) => name !== value),
        },
      });
      return;
    }
    const criterion = applied[key];
    if (typeof criterion === "string") {
      const field = requireElement<HTMLSelectElement>(
        `#kibo-filter-${key}`,
        form,
      );
      const clearDraft =
        field.value === value &&
        (key !== "growthStage" ||
          growthStageComparison.value === applied.growthStageComparison);
      if (clearDraft) field.value = "";

      const remaining = { ...applied, [key]: "" };
      if (key === "growthStage") {
        remaining.growthStageComparison = defaultGrowthStageComparison;
        if (clearDraft) {
          growthStageComparison.value = defaultGrowthStageComparison;
          growthStageComparison.disabled = true;
        }
      }
      commit(remaining);
    } else if (key === "jobs") {
      const { values, mode, ratings = [] } = applied.jobs;
      if (values.includes(value)) manualJobs.delete(value);
      jobEditor.clear(value, ratings.find(({ job }) => job === value) ?? null);
      commit({
        ...applied,
        jobs: {
          values: values.filter((job) => job !== value),
          mode,
          ratings: ratings.filter(({ job }) => job !== value),
        },
      });
    } else if (isSkillFilter(key)) {
      const amounts = applied[key].amounts ?? [];
      if (criterion.values.includes(value))
        manualSkillTags.get(key)?.delete(value);
      skillEditors
        .get(key)
        ?.clear(value, amounts.find(({ tag }) => tag === value) ?? null);
      commit({
        ...applied,
        [key]: withSkillAmounts(
          {
            values: criterion.values.filter((item) => item !== value),
            mode: criterion.mode,
          },
          amounts.filter(({ tag }) => tag !== value),
        ),
      });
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
  }

  function removeAndFocus(
    key: Parameters<typeof removeCriterion>[0],
    value: string,
    trigger: HTMLButtonElement,
  ) {
    const index = Array.from(activeList.querySelectorAll("button")).indexOf(
      trigger,
    );
    removeCriterion(key, value);
    const buttons = activeList.querySelectorAll("button");
    (buttons[Math.min(index, buttons.length - 1)] ?? open).focus();
  }

  function renderAppliedFilters(filters: KiboFilters) {
    applied = filters;
    updateRanchStatus();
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
            removeAndFocus(key, criterion, button),
          ),
        );
      } else {
        const amounts = isSkillFilter(key) ? (filters[key].amounts ?? []) : [];
        const selected =
          key === "jobs"
            ? selectedJobs(filters.jobs)
            : [
                ...new Set([
                  ...criterion.values,
                  ...amounts.map(({ tag }) => tag),
                ]),
              ];
        if (!selected.length) continue;
        const summaryValues = selected.map((value): SummaryValue => {
          if (key === "elements")
            return { value, icon: kiboElementIcon(value) };
          if (key === "ranchItems") {
            const item = options.ranchItems.get(value);
            return {
              value,
              label: item?.name,
              removeLabel: item?.name,
              icon: kiboRanchItemIcon(value),
            };
          }
          if (key === "jobs") {
            const rating = filters.jobs.ratings?.find(
              ({ job }) => job === value,
            );
            if (!rating) return { value };
            const label = `${value} ${formatJobRatingFilter(rating)}`;
            return { value, label, removeLabel: label };
          }
          const mark = marks.get(value);
          const amount = amounts.find(({ tag }) => tag === value);
          if (amount) {
            const basis = ["percent", "count", "cost"].includes(amount.metric)
              ? ""
              : `（${skillValueMetrics[amount.metric].label}）`;
            const suffix = `${basis} ${formatSkillAmount(amount)}`;
            return {
              value,
              label: mark ? `刻印${mark.action}${suffix}` : `${value}${suffix}`,
              icon: mark && kiboElementIcon(mark.element, mark.element),
              removeLabel: `${value}${suffix}`,
            };
          }
          if (!mark) return { value };
          const icon = kiboElementIcon(mark.element, mark.element);
          return { value, label: `刻印${mark.action}`, icon };
        });
        groups.push(
          summaryGroup(
            title,
            summaryValues,
            (value, button) => removeAndFocus(key, value, button),
            criterion.mode,
          ),
        );
      }
    }
    for (const kind of factorKinds) {
      const selected = filters.factors[kind];
      if (!selected.length) continue;
      groups.push(
        summaryGroup(
          factorKindLabels[kind],
          selected.map(({ name, rank }) => ({
            value: name,
            label: rank ? `${name} 最高等級が${formatFactorRank(rank)}` : name,
            removeLabel: rank ? `${name} ${formatFactorRank(rank)}` : name,
          })),
          (value, button) => removeAndFocus(kind, value, button),
          "or",
        ),
      );
    }
    activeList.replaceChildren(...groups);
    summary.hidden = groups.length === 0;
  }

  function commit(filters: KiboFilters) {
    renderAppliedFilters(filters);
    onApply(filters);
  }

  function readFormFilters() {
    const ratings = jobEditor.read();
    if (!ratings) return undefined;
    const values = new FormData(form);
    const filters = emptyKiboFilters();
    for (const { key } of kiboSelectionControls) {
      const selectedMode = values.get(`${key}Mode`);
      const mode =
        selectionModes.find((value) => value === selectedMode) ??
        filters[key].mode;
      if (isSkillFilter(key)) {
        const amounts = skillEditors.get(key)?.read();
        if (!amounts) return undefined;
        const manual = manualSkillTags.get(key);
        filters[key] = withSkillAmounts(
          {
            values: values
              .getAll(key)
              .map(String)
              .filter((tag) => manual?.has(tag)),
            mode,
          },
          amounts,
        );
      } else if (key === "jobs") {
        filters.jobs = {
          values: values
            .getAll(key)
            .map(String)
            .filter((job) => manualJobs.has(job)),
          mode,
          ratings,
        };
      } else filters[key] = { values: values.getAll(key).map(String), mode };
    }
    for (const { key } of filterControls.fields) {
      filters[key] = String(values.get(key) ?? "");
    }
    const comparison = values.get("growthStageComparison");
    filters.growthStageComparison =
      growthStageComparisons.find((option) => option === comparison) ??
      defaultGrowthStageComparison;
    filters.factors = factorEditor.read();
    return filters;
  }

  function restoreFilters(params: URLSearchParams) {
    form.reset();
    factorEditor.restore(readFactorParams(params, options.factors));
    for (const { key } of kiboSelectionControls) {
      const values = new Set(params.getAll(key));
      const manual =
        key === "jobs"
          ? manualJobs
          : isSkillFilter(key)
            ? manualSkillTags.get(key)
            : undefined;
      for (const checkbox of form.querySelectorAll<HTMLInputElement>(
        `input[name="${key}"]`,
      )) {
        checkbox.checked = values.has(checkbox.value);
        if (checkbox.checked) manual?.add(checkbox.value);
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
    jobEditor.restore(readJobRatingParams(params, options.jobs));
    for (const { key } of filterControls.skills) {
      skillEditors
        .get(key)
        ?.restore(readSkillAmountParams(params, key, skillAmountOptions[key]));
    }
    const filters = readFormFilters() ?? emptyKiboFilters();
    renderAppliedFilters(filters);
    return filters;
  }

  open.addEventListener("click", () => dialog.showModal());
  growthStage.addEventListener("change", () => {
    growthStageComparison.disabled = growthStage.value === "";
  });
  form.addEventListener("reset", () => {
    setTimeout(filterRanchChips, 0);
    growthStageComparison.disabled = true;
    factorEditor.restore({ innate: [], shiny: [] });
    manualJobs.clear();
    jobEditor.restore([]);
    for (const { key } of filterControls.skills) {
      manualSkillTags.get(key)?.clear();
      skillEditors.get(key)?.restore([]);
    }
  });
  requireElement(".dialog-close", dialog).addEventListener("click", () =>
    dialog.close(),
  );
  closeDialogOnBackdrop(dialog);
  form.addEventListener("submit", (event) => {
    event.preventDefault();
    const filters = readFormFilters();
    if (!filters) return;
    commit(filters);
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
