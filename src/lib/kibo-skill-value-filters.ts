import { element, requireElement, requireKiboIcon } from "./dom";
import {
  formatSkillAmount,
  parseSkillAmount,
  type SkillAmountCategory,
  type SkillAmountFilter,
  sameSkillAmounts,
  skillAmountComparisons,
} from "./kibo-search";
import { skillValueMetrics } from "./kibo-skill-values";

type SkillFilterKey = "battleEffects" | "fightEffects";
type AmountOption = SkillAmountCategory["options"][number];

const inputNumberFormat = new Intl.NumberFormat("en-US", {
  useGrouping: false,
  maximumSignificantDigits: 21,
});

function filterSelect(options: readonly string[], label: string) {
  const select = element("select");
  select.setAttribute("aria-label", label);
  select.append(...options.map((option) => new Option(option, option)));
  return select;
}

function setupLevelHelp(group: HTMLDetailsElement) {
  const help = requireElement(".filter-amount-help", group);
  const button = requireElement("button", help);
  const tooltip = requireElement(".filter-amount-tooltip", help);
  const dialog = requireElement<HTMLDialogElement>("#kibo-filter-dialog");
  const scrollArea = requireElement(".filter-body", dialog);
  let hovered = false;
  let keyboardFocused = false;
  let pinned = false;
  let dismissed = false;

  function position() {
    if (tooltip.hidden) return;
    const anchor = help.getBoundingClientRect();
    const area = scrollArea.getBoundingClientRect();
    const above = anchor.top - area.top;
    const below = area.bottom - anchor.bottom;
    tooltip.classList.toggle(
      "above",
      below < tooltip.offsetHeight && above > below,
    );
  }

  function update() {
    tooltip.hidden = dismissed || !(hovered || keyboardFocused || pinned);
    position();
  }

  function dismiss() {
    pinned = false;
    dismissed = true;
    update();
  }

  function reset() {
    hovered = false;
    keyboardFocused = false;
    dismiss();
  }

  help.addEventListener("pointerenter", (event) => {
    if (event.pointerType === "touch") return;
    hovered = true;
    dismissed = false;
    update();
  });
  help.addEventListener("pointerleave", (event) => {
    if (event.pointerType === "touch") return;
    hovered = false;
    update();
  });
  button.addEventListener("focus", () => {
    keyboardFocused = button.matches(":focus-visible");
    if (keyboardFocused) dismissed = false;
    update();
  });
  button.addEventListener("blur", () => {
    keyboardFocused = false;
    pinned = false;
    update();
  });
  button.addEventListener("click", () => {
    if (pinned) {
      dismiss();
      return;
    }
    pinned = true;
    dismissed = false;
    update();
  });
  dialog.addEventListener("pointerdown", (event) => {
    if (
      !tooltip.hidden &&
      event.target instanceof Node &&
      !help.contains(event.target)
    ) {
      dismiss();
    }
  });
  dialog.addEventListener("keydown", (event) => {
    if (event.key !== "Escape" || tooltip.hidden) return;
    event.preventDefault();
    dismiss();
  });
  dialog.addEventListener("close", reset);
  group.addEventListener("toggle", () => {
    if (!group.open) reset();
  });
  scrollArea.addEventListener("scroll", position, { passive: true });
  window.addEventListener("resize", position);
}

function createAmountRow(
  id: string,
  groupName: string,
  option: AmountOption,
  onChange: () => void,
) {
  const details = element("details", "filter-amount-effect");
  details.name = groupName;
  const summary = element("summary");
  const state = element("span", "filter-amount-state");
  const title = element(
    "span",
    "filter-disclosure-title icon-label",
    option.tag,
  );
  title.prepend(requireKiboIcon("disclosure"));
  summary.append(title, state);
  const editor = element("div", "filter-amount-editor");
  details.append(summary, editor);

  const metric = element("select");
  metric.setAttribute("aria-label", `${option.tag}で比較する数値`);
  for (const value of option.metrics) {
    const { label, unit } = skillValueMetrics[value];
    metric.append(new Option(unit ? `${label}（${unit}）` : label, value));
  }
  const target = option.tags
    ? filterSelect([option.tag, ...option.tags], "刻印の属性")
    : undefined;
  if (target) {
    for (const choice of target.options) {
      choice.text =
        choice.value === option.tag
          ? "全属性"
          : choice.value.replace(/の刻印付与$/u, "");
    }
  }
  if (target || option.metrics.length > 1) {
    const field = element(
      "label",
      "filter-amount-metric",
      target
        ? "属性"
        : option.tag === "エネルギー回復"
          ? "比較する数値"
          : "基準",
    );
    field.append(target ?? metric);
    editor.append(field);
  }

  const controls = element("div", "filter-amount-controls");
  const label = element("label", undefined, "数値");
  label.htmlFor = id;
  const input = element("input", "filter-amount-input");
  input.id = id;
  input.autocomplete = "off";
  input.setAttribute("aria-label", `${option.tag}の数値`);
  const unit = element("span");
  unit.id = `${id}-unit`;
  const comparison = filterSelect(
    skillAmountComparisons,
    `${option.tag}の比較条件`,
  );
  const clearButton = element("button", "filter-icon-button");
  clearButton.type = "button";
  clearButton.setAttribute("aria-label", `${option.tag}の数値だけを解除`);
  clearButton.append(requireKiboIcon("filter-remove"));
  const error = element("p", "filter-amount-error");
  error.id = `${id}-error`;
  controls.append(label, input, unit, comparison, clearButton);
  editor.append(controls, error);

  const metricValue = () =>
    option.metrics[metric.selectedIndex] ?? option.metrics[0];
  const comparisonValue = () =>
    skillAmountComparisons[comparison.selectedIndex] ??
    skillAmountComparisons[0];
  const draftTag = () => target?.value ?? option.tag;
  const amount = () => parseSkillAmount(input.value, metricValue());
  const criterion = (value: number): SkillAmountFilter => ({
    tag: draftTag(),
    metric: metricValue(),
    amount: value,
    comparison: comparisonValue(),
  });

  function setError(invalid: boolean) {
    error.hidden = !invalid;
    if (invalid) input.setAttribute("aria-invalid", "true");
    else input.removeAttribute("aria-invalid");
    input.setAttribute(
      "aria-describedby",
      invalid ? `${unit.id} ${error.id}` : unit.id,
    );
  }

  function updateMetric() {
    const definition = skillValueMetrics[metricValue()];
    const suffix = definition.unit;
    const integer = "integer" in definition && definition.integer;
    unit.textContent = suffix;
    unit.hidden = !suffix;
    input.inputMode = integer ? "numeric" : "decimal";
    error.textContent = integer
      ? "0以上の整数を入力してください。"
      : "0以上の数値を入力してください。";
    setError(false);
  }

  function reset() {
    input.value = "";
    comparison.selectedIndex = 0;
    setError(false);
  }

  input.addEventListener("input", () => {
    setError(false);
    onChange();
  });
  metric.addEventListener("change", () => {
    reset();
    updateMetric();
    onChange();
  });
  target?.addEventListener("change", onChange);
  comparison.addEventListener("change", onChange);
  clearButton.addEventListener("click", () => {
    reset();
    onChange();
    input.focus();
  });
  updateMetric();

  return {
    details,
    amount,
    criterion,
    draftTag,
    reset,
    update(value: number | null) {
      const invalid = Number.isNaN(value);
      clearButton.hidden = input.value === "";
      state.toggleAttribute("data-error", invalid);
      state.textContent = invalid
        ? "入力を確認"
        : value === null
          ? ""
          : formatSkillAmount(criterion(value));
    },
    restore(filter: SkillAmountFilter | undefined) {
      if (target) target.selectedIndex = 0;
      metric.selectedIndex = 0;
      reset();
      if (filter && option.metrics.includes(filter.metric)) {
        if (target) target.value = filter.tag;
        metric.value = filter.metric;
        comparison.value = filter.comparison;
        input.value = inputNumberFormat.format(filter.amount);
      }
      updateMetric();
    },
    showError() {
      details.open = true;
      setError(true);
      input.focus();
      input.scrollIntoView({ block: "nearest" });
    },
  };
}

export function setupSkillValueFilters(
  key: SkillFilterKey,
  options: SkillAmountCategory[],
  onChange: (tags: Set<string>) => void,
) {
  const group = requireElement<HTMLDetailsElement>(`#kibo-skills-${key}`);
  const groupState = requireElement("[data-skill-amount-state]", group);
  const panel = requireElement(".filter-amounts", group);
  const state = requireElement("[data-amount-state]", panel);
  const toggle = requireElement("button.filter-amount-toggle", panel);
  const catalog = requireElement(`#kibo-skill-amounts-${key}`, panel);
  const rows = new Map<string, ReturnType<typeof createAmountRow>>();
  const rowTags = new Map<string, string>();

  function showCatalog(open: boolean) {
    catalog.hidden = !open;
    toggle.setAttribute("aria-expanded", String(open));
  }

  function notify() {
    const tags = new Set<string>();
    let total = 0;
    let invalid = false;
    for (const row of rows.values()) {
      const amount = row.amount();
      if (amount !== null) tags.add(row.draftTag());
      if (Number.isNaN(amount)) invalid = true;
      else if (amount !== null) total++;
      row.update(amount);
    }
    const note = invalid ? "入力を確認" : total ? `${total}件設定` : "";
    for (const status of [state, groupState]) {
      status.textContent = note;
      status.toggleAttribute("data-error", invalid);
    }
    onChange(tags);
  }

  for (const category of options) {
    const section = element("section");
    const effects = element("div", "filter-amount-effects");
    section.append(
      element("h3", "filter-amount-category", category.title),
      effects,
    );
    catalog.append(section);
    for (const option of category.options) {
      const row = createAmountRow(
        `${key}-amount-${rows.size + 1}`,
        `${key}-numeric-effects`,
        option,
        notify,
      );
      effects.append(row.details);
      rows.set(option.tag, row);
      for (const tag of [option.tag, ...(option.tags ?? [])])
        rowTags.set(tag, option.tag);
    }
  }

  if (rows.size) {
    toggle.addEventListener("click", () =>
      showCatalog(Boolean(catalog.hidden)),
    );
    setupLevelHelp(group);
    panel.hidden = false;
  }

  return {
    read() {
      const filters: SkillAmountFilter[] = [];
      for (const row of rows.values()) {
        const value = row.amount();
        if (value === null) continue;
        if (Number.isNaN(value)) {
          group.open = true;
          showCatalog(true);
          row.showError();
          return;
        }
        filters.push(row.criterion(value));
      }
      return filters;
    },
    restore(values: readonly SkillAmountFilter[]) {
      const criteria = new Map(
        values.map((value) => [rowTags.get(value.tag), value]),
      );
      for (const [tag, row] of rows) row.restore(criteria.get(tag));
      notify();
    },
    clear(tag: string, applied?: SkillAmountFilter | null) {
      const row = rows.get(rowTags.get(tag) ?? "");
      if (row?.draftTag() === tag) {
        const amount = row.amount();
        if (
          applied === undefined ||
          (applied &&
            amount !== null &&
            sameSkillAmounts([applied], [row.criterion(amount)]))
        )
          row.reset();
      }
      notify();
    },
  };
}
