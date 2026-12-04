import type { Locator } from "@playwright/test";
import { expect, test } from "./fixtures";

test("カードでタマゴの実画像、同名を見分ける説明、孵化する割合を確認できる", async ({
  page,
}) => {
  await page.setViewportSize({ width: 320, height: 800 });
  await page.goto("./");
  const search = page.getByRole("searchbox", {
    name: "キボの名前・愛称・図鑑Noで検索",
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
});

function acquisitionRowStarts(row: Locator, label: string) {
  return row.evaluate((element, label) => {
    const icon = element.querySelector("svg");
    const textNodes = document.createTreeWalker(element, NodeFilter.SHOW_TEXT);
    let text = textNodes.nextNode();
    while (text && text.textContent?.trim() !== label) {
      text = textNodes.nextNode();
    }
    if (!icon || !text) throw new Error(`${label}のアイコンと文字がありません`);
    const range = document.createRange();
    range.selectNodeContents(text);
    return {
      icon: icon.getBoundingClientRect().left,
      label: range.getBoundingClientRect().left,
    };
  }, label);
}

test("生息地とタマゴなしのアイコンと文字が揃い、スキルのタブはカードの横幅を使う", async ({
  page,
}) => {
  await page.setViewportSize({ width: 320, height: 800 });
  await page.goto("./");
  await page
    .getByRole("searchbox", { name: "キボの名前・愛称・図鑑Noで検索" })
    .fill("ニィトール");
  const card = page.getByRole("listitem").filter({
    has: page.getByRole("heading", { name: "ニィトール", exact: true }),
  });
  await card.getByText("入手方法", { exact: true }).click();
  await card.getByText("スキル", { exact: true }).click();

  const habitat = card.getByRole("button", { name: "ニィトールの生息地" });
  const noEggs = card
    .getByRole("paragraph")
    .filter({ hasText: /^タマゴなし$/u });
  const portrait = card.getByRole("link", { name: "ニィトールの詳細" });
  const battle = card.getByRole("tab", { name: "キボ戦闘スキル" });
  const fight = card.getByRole("tab", { name: "キボファイトスキル" });
  await expect(habitat).toBeVisible();
  await expect(noEggs.locator("svg")).toBeVisible();

  for (const width of [320, 1280]) {
    await page.setViewportSize({ width, height: 800 });
    await test.step(`${width}px幅のカード`, async () => {
      const [habitatStarts, eggStarts] = await Promise.all([
        acquisitionRowStarts(habitat, "生息地"),
        acquisitionRowStarts(noEggs, "タマゴなし"),
      ]);
      expect(habitatStarts.icon).toBeCloseTo(eggStarts.icon, 0);
      expect(habitatStarts.label).toBeCloseTo(eggStarts.label, 0);
      expect(eggStarts.icon).toBeLessThan(eggStarts.label);

      const [portraitBox, battleBox, fightBox] = await Promise.all([
        portrait.boundingBox(),
        battle.boundingBox(),
        fight.boundingBox(),
      ]);
      if (!portraitBox || !battleBox || !fightBox)
        throw new Error("カードの画像欄とスキルのタブが表示されていません");
      expect(battleBox.x).toBeCloseTo(portraitBox.x, 0);
      expect(fightBox.x + fightBox.width).toBeCloseTo(
        portraitBox.x + portraitBox.width,
        0,
      );
    });
  }
});
