import { cloneKiboIcon, requireElement } from "./dom";
import {
  emptyKiboFilters,
  type KiboFilterOptions,
  type KiboFilters,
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

function chip(name: string, value: string) {
  const label = document.createElement("label");
  const checkbox = document.createElement("input");
  checkbox.type = "checkbox";
  checkbox.name = name;
  checkbox.value = value;
  label.append(checkbox);
  if (name === "elements") {
    label.dataset.trait = value;
    const icon = cloneKiboIcon(value);
    if (icon) label.append(icon);
  }
  label.append(value);
  return label;
}

export function setupKiboFilters(
  options: KiboFilterOptions,
  onApply: (filters: KiboFilters) => void,
) {
  const dialog = requireElement<HTMLDialogElement>("#kibo-filter-dialog");
  const open = requireElement<HTMLButtonElement>("#kibo-filters-open");
  const form = requireElement<HTMLFormElement>("#kibo-filter-form");
  const summary = requireElement<HTMLDivElement>("#kibo-filter-summary");
  const activeList = requireElement<HTMLUListElement>(
    "#kibo-filter-summary ul",
  );
  let applied = emptyKiboFilters();

  for (const { key } of filterControls.groups) {
    requireElement(`#kibo-options-${key}`).replaceChildren(
      ...options[key].map((value) => chip(key, value)),
    );
  }
  for (const { key } of filterControls.skills) {
    const container = requireElement(`#kibo-options-${key}`);
    const categories = new Map<string, HTMLElement>();
    for (const { tag, category } of options[key]) {
      let chips = categories.get(category);
      if (!chips) {
        const group = document.createElement("fieldset");
        const title = document.createElement("legend");
        title.textContent = category;
        chips = document.createElement("div");
        chips.className = "filter-chips";
        group.append(title, chips);
        container.append(group);
        categories.set(category, chips);
      }
      chips.append(chip(key, tag));
    }
    const search = requireElement<HTMLInputElement>(
      `[data-tag-search="${key}"]`,
    );
    const empty = requireElement(`[data-tag-empty="${key}"]`);
    function findTags() {
      const query = search.value.trim().normalize("NFKC").toLowerCase();
      let any = false;
      for (const group of container.querySelectorAll("fieldset")) {
        let found = false;
        for (const label of group.querySelectorAll("label")) {
          label.hidden = !label.textContent
            .normalize("NFKC")
            .toLowerCase()
            .includes(query);
          if (!label.hidden) found = true;
        }
        group.hidden = !found;
        if (found) any = true;
      }
      empty.hidden = any;
    }
    search.addEventListener("input", findTags);
    search.addEventListener("keydown", (event) => {
      if (event.key === "Enter") event.preventDefault();
    });
    form.addEventListener("reset", () => queueMicrotask(findTags));
  }
  for (const field of filterControls.fields) {
    if ("options" in field) {
      requireElement<HTMLSelectElement>(`#kibo-filter-${field.key}`).append(
        ...options[field.options].map((value) => new Option(value, value)),
      );
    }
  }

  function syncForm(filters: KiboFilters) {
    form.reset();
    for (const { key } of selections) {
      for (const checkbox of form.querySelectorAll<HTMLInputElement>(
        `input[name="${key}"]`,
      )) {
        checkbox.checked = filters[key].values.includes(checkbox.value);
      }
      requireElement<HTMLSelectElement>(`select[name="${key}Mode"]`).value =
        filters[key].mode;
    }
    for (const { key } of filterControls.fields) {
      requireElement<HTMLSelectElement>(`#kibo-filter-${key}`).value =
        filters[key];
    }
  }
  function apply(filters: KiboFilters) {
    applied = filters;
    const selected: string[] = [];
    for (const { key, title } of selections) {
      const { values, mode } = filters[key];
      if (!values.length) continue;
      const value = values.join(` ${mode.toUpperCase()} `);
      selected.push(
        key === "elements" || key === "jobs" ? value : `${title} ${value}`,
      );
    }
    for (const field of filterControls.fields) {
      const value = filters[field.key];
      if (!value) continue;
      const choice =
        "choices" in field && field.choices.find(([key]) => key === value);
      const title = field.key === "rideable" ? "騎乗" : field.title;
      selected.push(choice ? `${title}${choice[1]}` : value);
    }
    activeList.replaceChildren(
      ...selected.map((value) => {
        const item = document.createElement("li");
        item.textContent = value;
        return item;
      }),
    );
    summary.hidden = selected.length === 0;
    onApply(filters);
  }
  open.disabled = false;
  open.addEventListener("click", () => {
    syncForm(applied);
    dialog.showModal();
  });
  requireElement("[data-cancel]").addEventListener("click", () =>
    dialog.close(),
  );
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
    apply(filters);
    dialog.close();
    requireElement("#count").focus();
  });
  requireElement("#kibo-filter-summary button").addEventListener(
    "click",
    () => {
      apply(emptyKiboFilters());
      open.focus();
    },
  );
}
