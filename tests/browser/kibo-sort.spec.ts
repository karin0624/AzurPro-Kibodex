import { expect, test } from "./fixtures";

test("名前順で職種評価を絞り込み、評価の高い順と低い順に切り替えられる", async ({
  page,
}) => {
  await page.goto("./");
  const sort = page.getByRole("combobox", { name: "並び替え", exact: true });
  const selected = sort.locator("option:checked");
  const cards = page.getByRole("region", { name: "キボ一覧" });
  const names = cards.getByRole("heading", { level: 2 });
  const values = cards.locator(".kibo-sort-value:visible strong");
  const baseOptions = ["図鑑No.順", "名前（五十音順）", "属性順"];
  const descending = "点火・評価上限（高い順）";
  const ascending = "点火・評価上限（低い順）";

  await expect(names.first()).toHaveText("リーフォ");
  await expect(sort.locator("option")).toHaveText(baseOptions);
  await sort.selectOption({ label: "属性順" });
  await expect(
    names.filter({
      hasText: /^(ベルベット|滅びゆく光のスターミィ|ネビュリオン)$/u,
    }),
  ).toHaveText(["ベルベット", "滅びゆく光のスターミィ", "ネビュリオン"]);

  await sort.selectOption({ label: "名前（五十音順）" });
  await expect(selected).toHaveText("名前（五十音順）");
  await expect(
    names.filter({
      hasText: /^(リーフォ|糖啾|滅びゆく光のスターミィ|夢華の九尾)$/u,
    }),
  ).toHaveText(["リーフォ", "糖啾", "滅びゆく光のスターミィ", "夢華の九尾"]);

  await page.getByRole("button", { name: "絞り込み", exact: true }).click();
  const dialog = page.getByRole("dialog", { name: "絞り込み" });
  const jobs = dialog.getByRole("group", { name: "職種", exact: true });
  await jobs.getByText("評価で絞り込む", { exact: true }).click();
  await jobs.locator("summary").getByText("点火", { exact: true }).click();
  await jobs
    .getByRole("combobox", { name: "点火の比較する評価" })
    .selectOption({
      label: "上限",
    });
  await jobs.getByRole("textbox", { name: "点火の評価の数値" }).fill("55");
  await jobs
    .getByRole("combobox", { name: "点火の評価の比較条件" })
    .selectOption({
      label: "以上",
    });
  await dialog.getByRole("button", { name: "検索", exact: true }).click();

  const remove = page.getByRole("button", {
    name: "職種「点火 評価上限 55以上」を解除",
    exact: true,
  });
  await expect(remove).toBeVisible();
  await expect(sort.locator("option")).toHaveText([
    ...baseOptions,
    descending,
    ascending,
  ]);
  await expect(selected).toHaveText("名前（五十音順）");
  await expect(names.nth(0)).toHaveText("カラバード");
  await expect(names.nth(1)).toHaveText("カラベッコ");
  await expect(names.nth(2)).toHaveText("タウリック");

  await sort.selectOption({ label: descending });
  await expect(names.first()).toHaveText("フレイムラーガ");
  await expect(values.first()).toBeVisible();
  await expect(values.first()).toHaveText("75");
  await expect(values.last()).toHaveText("55");
  const descendingValues = (await values.allTextContents()).map(Number);
  expect(descendingValues).toEqual(descendingValues.toSorted((a, b) => b - a));

  await sort.selectOption({ label: ascending });
  await expect(values.first()).toHaveText("55");
  await expect(names.last()).toHaveText("フレイムラーガ");
  await expect(values.last()).toHaveText("75");
  await expect(values).toHaveText(descendingValues.toReversed().map(String));

  await page.reload();
  await expect(remove).toBeVisible();
  await expect(selected).toHaveText(ascending);
  await expect(names.last()).toHaveText("フレイムラーガ");
  await expect(values.last()).toHaveText("75");

  await remove.click();
  await expect(sort.locator("option")).toHaveText(baseOptions);
  await expect(selected).toHaveText("図鑑No.順");
  await expect(names.first()).toHaveText("リーフォ");
});

test("職種のOR検索では同じ評価を図鑑No順に並べ、比較値のないキボを末尾に置く", async ({
  page,
}) => {
  const params = new URLSearchParams({
    jobs: "水やり",
    jobsMode: "or",
    jobRating: JSON.stringify(["点火", "max", 70, "以上"]),
  });
  await page.goto(`./?${params}`);
  const sort = page.getByRole("combobox", { name: "並び替え", exact: true });
  const numbers = page.locator("#kibo-list > li:visible .number");
  await expect(numbers.first()).toHaveText("No. 7");

  const tied = [124, 125, 126, 148, 149, 181, 182, 183].map((n) => `No. ${n}`);
  const highest = "No. 150";
  const withoutRating = (await numbers.allTextContents()).filter(
    (number) => number !== highest && !tied.includes(number),
  );
  expect(withoutRating.length).toBeGreaterThan(1);

  await sort.selectOption({ label: "点火・評価上限（高い順）" });
  await expect(numbers).toHaveText([highest, ...tied, ...withoutRating]);
  await sort.selectOption({ label: "点火・評価上限（低い順）" });
  await expect(numbers).toHaveText([...tied, highest, ...withoutRating]);
});

test("戦闘スキルのダメージで並び替え、一致した最大Lvの攻撃力比を読める", async ({
  page,
}) => {
  await page.goto("./");
  await page.getByRole("searchbox").fill("ニートミット");
  await page.getByRole("button", { name: "絞り込み", exact: true }).click();
  const dialog = page.getByRole("dialog", { name: "絞り込み" });
  await dialog.getByText("キボ戦闘スキル", { exact: true }).click();
  await dialog.getByRole("button", { name: "数値で絞り込む" }).click();
  await dialog
    .locator("summary")
    .getByText("ダメージ", { exact: true })
    .filter({ visible: true })
    .click();
  await dialog.getByRole("textbox", { name: "ダメージの数値" }).fill("1000");
  await dialog.getByRole("button", { name: "検索", exact: true }).click();

  const sort = page.getByRole("combobox", { name: "並び替え", exact: true });
  const descending = "ダメージ（戦闘・攻撃力比）（高い順）";
  await sort.selectOption({ label: descending });
  await expect(sort.locator("option:checked")).toHaveText(descending);
  const card = page
    .getByRole("region", { name: "キボ一覧" })
    .getByRole("listitem")
    .filter({
      has: page.getByRole("heading", {
        name: "ニートミット",
        level: 2,
        exact: true,
      }),
    });
  const value = card.locator(".kibo-sort-value:visible strong");
  await expect(value).toBeVisible();
  await expect(value).toHaveText("1,027.5%");
});
