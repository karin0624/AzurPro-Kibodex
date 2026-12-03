import { expect, test } from "./fixtures";

test("カードでタマゴの実画像、同名を見分ける説明、孵化する割合を確認できる", async ({
  page,
}) => {
  await page.setViewportSize({ width: 320, height: 800 });
  await page.goto("./");
  const search = page.getByRole("searchbox", {
    name: "キボの名前・図鑑Noで検索",
  });
  await search.fill("ドラフィ");
  const card = page.getByRole("listitem").filter({
    has: page.getByRole("heading", { name: "ドラフィ", exact: true }),
  });
  const grid = card.getByRole("list");
  await expect(grid).toBeHidden();
  await card.getByText("入手方法", { exact: true }).click();
  await expect(card.getByText("生息地なし")).toBeVisible();
  const heading = card.getByRole("heading", { name: "タマゴ", exact: true });
  await expect(heading.locator("svg")).toBeVisible();
  expect(await heading.evaluate((node) => node.firstChild?.nodeName)).toBe(
    "svg",
  );
  const eggs = grid.getByRole("listitem");
  await expect(eggs).toHaveCount(4);
  await expect(eggs.first()).toContainText("恒光のドラフィのタマゴ");
  await expect(eggs.first()).toContainText("100%");

  const sameName = eggs.filter({ hasText: "特殊なキボのタマゴ・火" });
  await expect(sameName).toHaveCount(2);
  await expect(sameName.first()).toContainText(
    "（ドラフィの気配を帯びているようだ）",
  );
  await expect(sameName.last()).toContainText(
    "（6回の孵化以内に、必ずドラフィを獲得できる）",
  );
  await expect(sameName.first()).toContainText("16%");
  await expect(sameName.last()).toContainText("16%");
  await expect(grid).not.toContainText("設定ID");
  await expect(grid).not.toContainText("確率");
  await expect
    .poll(() =>
      grid
        .locator("img")
        .evaluateAll(
          (images) =>
            images.length === 4 &&
            images.every(
              (image) =>
                image instanceof HTMLImageElement &&
                image.complete &&
                image.naturalWidth > 0,
            ),
        ),
    )
    .toBe(true);

  const rows = () =>
    eggs.evaluateAll(
      (tiles) =>
        new Set(tiles.map((tile) => tile.getBoundingClientRect().top)).size,
    );
  await expect.poll(rows).toBe(2);
  await page.setViewportSize({ width: 1280, height: 800 });
  await expect.poll(rows).toBe(1);

  await search.fill("ニィトール");
  const noEggs = page.getByRole("listitem").filter({
    has: page.getByRole("heading", { name: "ニィトール", exact: true }),
  });
  await noEggs.getByText("入手方法", { exact: true }).click();
  const status = noEggs.getByText("タマゴなし", { exact: true });
  await expect(status.locator("svg")).toBeVisible();
  expect(await status.evaluate((node) => node.firstChild?.nodeName)).toBe(
    "svg",
  );
});
