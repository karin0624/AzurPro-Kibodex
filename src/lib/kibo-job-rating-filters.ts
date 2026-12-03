import { requireElement } from "./dom";
import {
  formatJobRatingFilter,
  growthStageComparisons,
  type JobRatingFilter,
  sameFilterValues,
  sameJobRatingFilter,
} from "./kibo-search";

const ratingParam = "jobRating";

function isRatingAmount(value: unknown): value is number {
  return (
    typeof value === "number" &&
    Number.isInteger(value) &&
    value >= 0 &&
    value <= 100
  );
}

export function readJobRatingParams(params: URLSearchParams, jobs: string[]) {
  const ratings = new Map<string, JobRatingFilter>();
  for (const entry of params.getAll(ratingParam)) {
    let tuple: unknown;
    try {
      tuple = JSON.parse(entry);
    } catch {
      continue;
    }
    if (!Array.isArray(tuple) || tuple.length !== 4) continue;
    const [job, bound, amount, rawComparison] = tuple;
    const comparison = growthStageComparisons.find(
      (value) => value === rawComparison,
    );
    if (
      typeof job === "string" &&
      jobs.includes(job) &&
      (bound === "max" || bound === "min") &&
      isRatingAmount(amount) &&
      comparison
    ) {
      ratings.set(job, { job, bound, amount, comparison });
    }
  }
  return [...ratings.values()];
}

export function writeJobRatingParams(
  params: URLSearchParams,
  filters: JobRatingFilter[] = [],
) {
  const values = filters.map(({ job, bound, amount, comparison }) =>
    JSON.stringify([job, bound, amount, comparison]),
  );
  if (sameFilterValues(params.getAll(ratingParam), values)) return;
  params.delete(ratingParam);
  for (const value of values) params.append(ratingParam, value);
}

function ratingRow(job: string, details: HTMLDetailsElement) {
  const input = requireElement<HTMLInputElement>("input", details);
  const bound = requireElement<HTMLSelectElement>(
    "select:first-child",
    details,
  );
  const comparison = requireElement<HTMLSelectElement>(
    "select:nth-of-type(2)",
    details,
  );
  const clear = requireElement<HTMLButtonElement>("button", details);
  const error = requireElement(".filter-amount-error", details);
  const state = requireElement(".filter-amount-state", details);
  input.setAttribute("aria-describedby", error.id);

  function read(): JobRatingFilter | null | undefined {
    const text = input.value.normalize("NFKC").trim();
    if (!text) return null;
    const amount = Number(text);
    if (!/^\d+$/u.test(text) || !isRatingAmount(amount)) return undefined;
    return {
      job,
      bound: bound.value === "min" ? "min" : "max",
      amount,
      comparison: growthStageComparisons[comparison.selectedIndex],
    };
  }

  return {
    input,
    clear,
    read,
    update() {
      const rating = read();
      const invalid = rating === undefined;
      input.setAttribute("aria-invalid", String(invalid));
      error.hidden = !invalid;
      clear.hidden = input.value === "";
      state.toggleAttribute("data-error", invalid);
      state.textContent = rating
        ? formatJobRatingFilter(rating)
        : invalid
          ? "入力を確認"
          : "";
      return rating;
    },
    restore(rating?: JobRatingFilter) {
      bound.value = rating?.bound ?? "max";
      input.value = rating ? String(rating.amount) : "";
      comparison.value = rating?.comparison ?? "以上";
    },
    showError() {
      details.open = true;
      input.focus();
      input.scrollIntoView({ block: "nearest" });
    },
  };
}

export function setupJobRatingFilters(
  available: string[],
  onChange: (jobs: Set<string>) => void,
) {
  const panel = requireElement<HTMLDetailsElement>("#kibo-job-ratings");
  const count = requireElement("[data-job-rating-count]", panel);
  const rows = new Map<string, ReturnType<typeof ratingRow>>();

  function update() {
    const selected = new Set<string>();
    let valid = 0;
    let invalid = false;
    for (const [job, row] of rows) {
      const rating = row.update();
      if (rating !== null) selected.add(job);
      if (rating) valid++;
      if (rating === undefined) invalid = true;
    }
    count.toggleAttribute("data-error", invalid);
    count.textContent = invalid ? "入力を確認" : valid ? `${valid}件設定` : "";
    onChange(selected);
  }

  for (const details of panel.querySelectorAll<HTMLDetailsElement>(
    "[data-job]",
  )) {
    const job = details.dataset.job ?? "";
    details.hidden = !available.includes(job);
    if (details.hidden) continue;
    const row = ratingRow(job, details);
    row.clear.addEventListener("click", () => {
      row.restore();
      update();
      row.input.focus();
    });
    rows.set(job, row);
  }
  panel.hidden = rows.size === 0;
  panel.addEventListener("input", update);
  panel.addEventListener("change", update);

  return {
    read() {
      const ratings: JobRatingFilter[] = [];
      for (const row of rows.values()) {
        const rating = row.read();
        if (rating === undefined) {
          panel.open = true;
          row.showError();
          return;
        }
        if (rating) ratings.push(rating);
      }
      return ratings;
    },
    restore(ratings: JobRatingFilter[]) {
      for (const [job, row] of rows)
        row.restore(ratings.find((rating) => rating.job === job));
      if (ratings.length) panel.open = true;
      update();
    },
    clear(job: string, applied?: JobRatingFilter | null) {
      const row = rows.get(job);
      const draft = row?.read();
      if (
        applied === undefined ||
        (applied && draft && sameJobRatingFilter(applied, draft))
      )
        row?.restore();
      update();
    },
  };
}
