import {
  emptyKiboFilters,
  type KiboFilterOptions,
  type KiboFilters,
  type KiboSelection,
} from "./kibo-search";

const groups = {
  elements: "属性",
  jobs: "職種",
  battleEffects: "キボ戦闘スキル",
  fightEffects: "キボファイトスキル",
};
const fields = {
  growthStage: "成長段階",
  rideable: "騎乗可否",
  starColor: "星彩",
  type: "タイプ",
};

function chip(name: string, value: string) {
  const label = document.createElement("label");
  const checkbox = document.createElement("input");
  checkbox.type = "checkbox";
  checkbox.name = name;
  checkbox.value = value;
  label.append(checkbox, value);
  return label;
}

export function setupKiboFilters(
  options: KiboFilterOptions,
  onApply: (filters: KiboFilters) => void,
) {
  function element<T extends HTMLElement>(selector: string) {
    const node = document.querySelector<T>(selector);
    if (!node)
      throw new Error(`絞り込みフォームに要素がありません: ${selector}`);
    return node;
  }
  const dialog = element<HTMLDialogElement>("#kibo-filter-dialog");
  const open = element<HTMLButtonElement>("#kibo-filters-open");
  const form = element<HTMLFormElement>("#kibo-filter-form");
  const summary = element<HTMLDivElement>("#kibo-filter-summary");
  const activeList = element<HTMLUListElement>("#kibo-filter-summary ul");
  let applied = emptyKiboFilters();

  for (const key of ["elements", "jobs"] as const) {
    element(`#kibo-options-${key}`).replaceChildren(
      ...options[key].map((value) => chip(key, value)),
    );
  }
  for (const key of ["battleEffects", "fightEffects"] as const) {
    const container = element(`#kibo-options-${key}`);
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
    const search = element<HTMLInputElement>(`[data-tag-search="${key}"]`);
    const empty = element(`[data-tag-empty="${key}"]`);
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
  for (const [key, values] of [
    ["growthStage", options.growthStages],
    ["type", options.types],
  ] as const) {
    element<HTMLSelectElement>(`#kibo-filter-${key}`).append(
      ...values.map((value) => new Option(value, value)),
    );
  }

  function syncForm(filters: KiboFilters) {
    form.reset();
    for (const key of Object.keys(groups) as (keyof typeof groups)[]) {
      for (const checkbox of form.querySelectorAll<HTMLInputElement>(
        `input[name="${key}"]`,
      )) {
        checkbox.checked = filters[key].values.includes(checkbox.value);
      }
      element<HTMLSelectElement>(`select[name="${key}Mode"]`).value =
        filters[key].mode;
    }
    for (const key of Object.keys(fields) as (keyof typeof fields)[]) {
      element<HTMLSelectElement>(`#kibo-filter-${key}`).value = filters[key];
    }
  }
  function apply(filters: KiboFilters) {
    applied = filters;
    const selected: string[] = [];
    for (const key of Object.keys(groups) as (keyof typeof groups)[]) {
      const { values, mode } = filters[key];
      if (values.length)
        selected.push(
          `${groups[key]} ${values.join(mode === "or" ? " または " : "・")}`,
        );
    }
    for (const key of Object.keys(fields) as (keyof typeof fields)[]) {
      if (filters[key]) {
        const select = element<HTMLSelectElement>(`#kibo-filter-${key}`);
        selected.push(
          `${fields[key]} ${select.selectedOptions[0]?.textContent}`,
        );
      }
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
  element("[data-cancel]").addEventListener("click", () => dialog.close());
  form.addEventListener("submit", (event) => {
    event.preventDefault();
    const values = new FormData(form);
    const filters = emptyKiboFilters();
    for (const key of Object.keys(groups) as (keyof typeof groups)[]) {
      const mode: KiboSelection["mode"] =
        values.get(`${key}Mode`) === "and" ? "and" : "or";
      filters[key] = { values: values.getAll(key).map(String), mode };
    }
    for (const key of Object.keys(fields) as (keyof typeof fields)[]) {
      filters[key] = String(values.get(key) ?? "");
    }
    apply(filters);
    dialog.close();
    element("#count").focus();
  });
  element("#kibo-filter-summary button").addEventListener("click", () => {
    apply(emptyKiboFilters());
    open.focus();
  });
}
