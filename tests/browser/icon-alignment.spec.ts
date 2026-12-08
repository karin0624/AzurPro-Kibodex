import type { Locator } from "@playwright/test";
import { expect, test } from "./fixtures";

test.use({ deviceScaleFactor: 4 });

async function expectIconBesideText(row: Locator, label: string) {
  await row.scrollIntoViewIfNeeded();
  const regions = await row.evaluate((node, label) => {
    const icons = node.querySelectorAll("svg");
    const walker = document.createTreeWalker(node, NodeFilter.SHOW_TEXT);
    while (
      walker.nextNode() &&
      walker.currentNode.textContent?.trim() !== label
    ) {}
    if (
      !icons.length ||
      walker.currentNode === node ||
      walker.currentNode.textContent?.trim() !== label
    )
      throw new Error(`${label}のアイコンと文字が見つかりません`);

    const range = new Range();
    range.selectNodeContents(walker.currentNode);
    const row = node.getBoundingClientRect();
    return [
      range.getBoundingClientRect(),
      ...Array.from(icons, (icon) => icon.getBoundingClientRect()),
    ].map(({ left, right }) => [left - row.left, right - row.left]);
  }, label);
  const screenshot = await row.screenshot();
  const [text, ...icons] = await row.page().evaluate(
    async ({ pixels, regions }) => {
      const image = await createImageBitmap(
        new Blob([Uint8Array.from(pixels)]),
      );
      const canvas = new OffscreenCanvas(image.width, image.height);
      const context = canvas.getContext("2d");
      if (!context) throw new Error("描画位置を計測できません");
      context.drawImage(image, 0, 0);
      return regions.map(([left, right]) => {
        const x = Math.round(left * devicePixelRatio);
        const width = Math.round(right * devicePixelRatio) - x;
        const { data } = context.getImageData(x, 0, width, image.height);
        const rows: number[] = [];
        for (let i = 0; i < data.length; i += 4) {
          if (data[i + 1] < 135) rows.push(Math.floor(i / 4 / width));
        }
        const top = rows[0];
        const bottom = rows.at(-1);
        if (top === undefined || bottom === undefined)
          throw new Error("アイコンまたは文字が描画されていません");
        return (top + bottom) / 2 / devicePixelRatio;
      });
    },
    { pixels: [...screenshot], regions },
  );

  for (const icon of icons) {
    expect(Math.abs(icon - text), label).toBeLessThanOrEqual(0.75);
  }
}

test("本の図柄と図鑑の見出し文字の中心が画面幅によらず揃う", async ({
  page,
}) => {
  await page.goto("./");
  await page.evaluate(() => document.fonts.ready);
  const title = "アズールプロミリア キボ図鑑";
  for (const width of [320, 1280]) {
    await page.setViewportSize({ width, height: 800 });
    await expectIconBesideText(
      page.getByRole("heading", { level: 1, name: title }),
      title,
    );
  }
});

test("カードと絞り込みの開閉で図柄の中心がずれない", async ({ page }) => {
  await page.goto("./");
  await page.evaluate(() => document.fonts.ready);
  const acquisition = page
    .locator(".card summary")
    .getByText("入手方法", { exact: true })
    .first();
  await expectIconBesideText(acquisition, "入手方法");
  await acquisition.click();
  await expectIconBesideText(acquisition, "入手方法");

  await page.getByRole("button", { name: "絞り込み", exact: true }).click();
  const ranch = page.getByText("牧場の入手アイテム", { exact: true });
  await expectIconBesideText(ranch, "牧場の入手アイテム");
  await ranch.click();
  await expectIconBesideText(ranch, "牧場の入手アイテム");
});
