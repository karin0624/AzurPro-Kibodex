import type { Locator } from "@playwright/test";
import { expect, test } from "./fixtures";

test("牧場でキボごとの産出個数と間隔を確認できる", async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 844 });
  await page.goto("./");
  const search = page.getByRole("searchbox", {
    name: "名前・愛称・図鑑Noで検索",
  });

  for (const [name, item, production] of [
    ["リーフォ", "獣霊の角", "1個 / 18分"],
    ["フラテール", "獣霊の角", "1個 / 12分"],
    ["カラバード", "新鮮な卵", "3個 / 30分"],
    ["ルビートル", "焔光の原石", "1個 / 2時間"],
  ]) {
    await search.fill(name);
    const card = page.getByRole("listitem").filter({
      has: page.getByRole("heading", { name, level: 2, exact: true }),
    });
    await card
      .locator("summary")
      .filter({ hasText: /^牧場$/u })
      .click();
    const row = card
      .getByRole("list", { name: "牧場の入手アイテム" })
      .getByRole("listitem")
      .filter({ hasText: item });
    await expect(row.getByText(production, { exact: true })).toBeVisible();
    expect(
      await row.evaluate(
        (element) => element.scrollWidth <= element.clientWidth,
      ),
    ).toBe(true);
  }
});

test("牧場とスキルの絞り込みで、見出しと選択肢を同じ段差で表示する", async ({
  page,
}) => {
  await page.setViewportSize({ width: 320, height: 844 });
  await page.goto("./");
  await page.getByRole("button", { name: "絞り込み", exact: true }).click();
  const dialog = page.getByRole("dialog", { name: "絞り込み" });
  const ranch = dialog.locator("#kibo-ranch-filters");
  const battle = dialog.locator("#kibo-skills-battleEffects");
  const fight = dialog.locator("#kibo-skills-fightEffects");
  const innate = dialog.locator("#kibo-factors-innate");
  for (const section of [ranch, battle, fight, innate]) {
    await section.locator(":scope > summary").click();
  }

  const crafts = ranch.getByRole("group", { name: "工芸品", exact: true });
  const attack = (section: Locator) =>
    section.getByRole("group", { name: "攻撃", exact: true }).filter({
      has: page.getByRole("checkbox", { name: "ダメージ", exact: true }),
    });
  const buffs = battle.getByRole("group", { name: "強化", exact: true });
  const attackBuffs = buffs.getByRole("group", { name: "攻撃", exact: true });
  const left = (locator: Locator) =>
    locator.evaluate((element) => element.getBoundingClientRect().left);
  const legend = (group: Locator) => group.locator(":scope > legend");
  const firstChip = (group: Locator) =>
    group.locator(".filter-chips > label").first();
  await expect(crafts).toBeVisible();

  for (const width of [320, 1440]) {
    await page.setViewportSize({ width, height: 844 });
    const categoryLeft = await left(legend(crafts));
    const choiceIndent = (await left(firstChip(crafts))) - categoryLeft;
    expect(choiceIndent).toBeGreaterThan(0);
    for (const section of [battle, fight]) {
      const attackGroup = attack(section);
      expect(await left(legend(attackGroup))).toBeCloseTo(categoryLeft, 0);
      expect(await left(firstChip(attackGroup))).toBeCloseTo(
        categoryLeft + choiceIndent,
        0,
      );
    }
    expect(await left(legend(attackBuffs))).toBeCloseTo(
      categoryLeft + choiceIndent,
      0,
    );
    expect(await left(firstChip(attackBuffs))).toBeCloseTo(
      categoryLeft + 2 * choiceIndent,
      0,
    );
    expect(
      await left(innate.getByRole("button", { name: "質素", exact: true })),
    ).toBeCloseTo(categoryLeft, 0);
    expect(
      await dialog
        .locator(".filter-body")
        .evaluate((element) => element.scrollWidth <= element.clientWidth),
    ).toBe(true);
  }
});

test("牧場のアイテムを名前で探し、組み合わせてキボを絞り込める", async ({
  page,
}) => {
  await page.setViewportSize({ width: 320, height: 800 });
  await page.goto("./");
  const open = page.getByRole("button", { name: "絞り込み" });
  const dialog = page.getByRole("dialog", { name: "絞り込み" });
  const apply = dialog.getByRole("button", { name: "検索", exact: true });
  const itemQuery = dialog.getByRole("searchbox", {
    name: "アイテム名で絞り込み",
  });
  const leaf = dialog.getByRole("checkbox", { name: "空脈の葉" });
  const horn = dialog.getByRole("checkbox", { name: "獣霊の角" });
  const count = page.getByRole("status");

  await open.click();
  await dialog.getByText("牧場の入手アイテム", { exact: true }).click();
  const ranch = dialog.locator("#kibo-ranch-filters");
  await expect(ranch.getByRole("group").locator("legend")).toHaveText([
    "工芸品",
    "装備の強化",
    "宝石の原石",
    "料理",
  ]);
  const crafts = ranch.getByRole("group", { name: "工芸品", exact: true });
  const cooking = ranch.getByRole("group", { name: "料理", exact: true });
  await expect(
    cooking.getByRole("checkbox", { name: "新鮮な卵" }),
  ).toBeVisible();
  await expect(
    cooking.getByRole("checkbox", { name: "ハチミツ" }),
  ).toBeVisible();
  await itemQuery.fill("わた");
  await expect(
    crafts.getByRole("checkbox", { name: "ふわふわの綿毛" }),
  ).toBeVisible();
  await expect(ranch.getByRole("group")).toHaveCount(1);
  await expect(ranch.getByRole("checkbox")).toHaveCount(1);
  const cotton = crafts.getByRole("checkbox", { name: "ふわふわの綿毛" });
  await cotton.check();
  await itemQuery.fill("該当しない名前");
  await expect(dialog.getByRole("status")).toContainText("1件選択中");
  await dialog.getByRole("button", { name: "リセット", exact: true }).click();
  await expect(itemQuery).toHaveValue("");
  await expect(dialog.getByRole("status")).toBeEmpty();
  await expect(ranch.getByRole("group")).toHaveCount(4);
  await expect(cotton).not.toBeChecked();

  await itemQuery.fill("空脈");
  await expect(leaf).toBeVisible();
  await expect(horn).toBeHidden();
  await leaf.check();
  await itemQuery.fill("該当しない名前");
  await expect(dialog.getByRole("status")).toContainText(
    "該当するアイテムはありません",
  );
  await expect(dialog.getByRole("status")).toContainText("1件選択中");
  await itemQuery.fill("獣霊");
  await expect(leaf).toBeHidden();
  await horn.check();
  await apply.click();
  await expect(count).toHaveText("0件");

  await open.click();
  await itemQuery.fill("");
  await expect(leaf).toBeChecked();
  await expect(horn).toBeChecked();
  await dialog.getByLabel("牧場の入手アイテムの一致条件").selectOption("or");
  await apply.click();
  await expect(
    page.getByRole("heading", { name: "グルル", exact: true }),
  ).toBeVisible();
  await expect(
    page.getByRole("heading", { name: "フラテール", exact: true }),
  ).toBeVisible();

  await page.reload();
  const removeHorn = page.getByRole("button", {
    name: "牧場の入手アイテム「獣霊の角」を解除",
  });
  await removeHorn.click();
  await expect(count).toHaveText("1件");
  const items = page.getByRole("list", { name: "牧場の入手アイテム" });
  await expect(items).toBeVisible();
  await expect(items.getByRole("listitem")).toHaveCount(2);
  const leafRow = items.getByRole("listitem").filter({ hasText: "空脈の葉" });
  await expect(leafRow).toContainText("木霊族のキボがまれにドロップする葉。");
  await expect(items.getByText("苔むした土")).toBeVisible();
  await expect
    .poll(() =>
      leafRow
        .locator("img")
        .evaluate((image) => (image as HTMLImageElement).naturalWidth),
    )
    .toBeGreaterThan(0);

  await page
    .getByRole("button", { name: "牧場の入手アイテム「空脈の葉」を解除" })
    .click();
  await expect(items).toBeHidden();
});
