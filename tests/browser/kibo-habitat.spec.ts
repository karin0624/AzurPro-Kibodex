import { expect, type Page, test } from "@playwright/test";

async function findHabitat(page: Page, name: string) {
  const search = page.getByRole("searchbox", { name: "キボの名前で検索" });
  await search.fill(name);
  const card = page.getByRole("listitem").filter({
    has: page.getByRole("heading", { name, exact: true }),
  });
  const trigger = card.getByRole("button", { name: "生息地" });
  await trigger.click();
  return {
    dialog: page.getByRole("dialog", { name: `${name}の生息地` }),
    search,
    trigger,
  };
}

test("幅320pxの図鑑から生息地を開き、地域と地点を切り替えて同じカードに戻れる", async ({
  page,
}) => {
  await page.setViewportSize({ width: 320, height: 640 });
  await page.goto("./");
  const { dialog, search, trigger } = await findHabitat(page, "ニィトール");
  await expect(dialog.getByRole("button", { name: "閉じる" })).toBeFocused();
  await expect(
    dialog.getByRole("button", { name: "芽吹の谷" }),
  ).toHaveAttribute("aria-pressed", "true");
  const locations = dialog.getByRole("region", { name: "出現地点" });
  const firstLocation = locations.getByRole("button").first();
  await expect(firstLocation).toContainText("夜");
  await expect(firstLocation).toContainText("進行条件あり");

  await dialog.getByRole("button", { name: "フリス" }).click();
  await expect(
    dialog.getByRole("region", { name: "フリスの地図" }),
  ).toBeVisible();
  const second = locations.getByRole("button").nth(1);
  await second.focus();
  await page.keyboard.press("Enter");
  await expect(second).toHaveAttribute("aria-pressed", "true");
  await expect(
    dialog.getByRole("link", { name: "地点 2の出典 星原档案室" }),
  ).toHaveAttribute("href", /map=tc-101000&point=/);
  expect(
    await dialog.evaluate(
      (element) => element.scrollWidth <= element.clientWidth,
    ),
  ).toBe(true);

  await page.keyboard.press("Escape");
  await expect(dialog).not.toBeVisible();
  await expect(trigger).toBeFocused();
  await expect(search).toHaveValue("ニィトール");
  await expect(page.getByRole("listitem")).toHaveCount(1);
});

test("拡大してもピンが底図上の同じ座標を指し、点位と一覧の選択が連動する", async ({
  page,
}) => {
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.goto("./");
  const { dialog, trigger } = await findHabitat(page, "フルネフィ");
  const map = dialog.getByRole("region", { name: "芽吹の谷の地図" });
  const pin = map.getByRole("button", { name: "地点 2", exact: true });
  const locations = dialog.getByRole("region", { name: "出現地点" });
  const row = locations.getByRole("button", { name: /地点 2/ });
  await pin.click();
  await expect(row).toHaveAttribute("aria-pressed", "true");
  await expect(
    locations.getByRole("link", { name: "地点 2の出典 星原档案室" }),
  ).toHaveAttribute("href", /6101410$/);

  const position = () =>
    pin.evaluate((element) => {
      const point = element.getBoundingClientRect();
      const image = element.parentElement
        ?.querySelector("img")
        ?.getBoundingClientRect();
      if (!image) throw new Error("底図がありません");
      return [
        (point.x + point.width / 2 - image.x) / image.width,
        (point.y + point.height / 2 - image.y) / image.height,
        image.width,
      ];
    });
  const [x, y, width] = await position();
  expect(x).toBeCloseTo(0.548, 3);
  expect(y).toBeCloseTo(0.257, 3);
  await dialog.getByRole("button", { name: "拡大" }).click();
  const [zoomedX, zoomedY, zoomedWidth] = await position();
  expect(zoomedWidth).toBeGreaterThan(width);
  expect(zoomedX).toBeCloseTo(x, 3);
  expect(zoomedY).toBeCloseTo(y, 3);
  await dialog.getByRole("button", { name: "閉じる" }).click();
  await expect(trigger).toBeFocused();
});

test("地図の見出しや背景をスクロールしても図鑑の閲覧位置を保持する", async ({
  page,
}) => {
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.goto("./");
  const card = page.getByRole("listitem").filter({
    has: page.getByRole("heading", { name: "フルネフィ", exact: true }),
  });
  const trigger = card.getByRole("button", { name: "生息地" });
  await trigger.scrollIntoViewIfNeeded();
  const before = await trigger.boundingBox();
  await trigger.click();
  const scrollAtOpen = await page.evaluate(() => window.scrollY);
  expect(scrollAtOpen).toBeGreaterThan(0);
  const dialog = page.getByRole("dialog", { name: "フルネフィの生息地" });

  await page.mouse.move(5, 300);
  await page.mouse.wheel(0, 900);
  const header = dialog.getByRole("heading", { name: "フルネフィの生息地" });
  await header.hover();
  await page.mouse.wheel(0, 900);
  await expect
    .poll(() => page.evaluate(() => window.scrollY))
    .toBe(scrollAtOpen);
  await page.keyboard.press("Escape");
  await expect(trigger).toBeFocused();
  expect(await page.evaluate(() => window.scrollY)).toBe(scrollAtOpen);
  expect((await trigger.boundingBox())?.y).toBeCloseTo(before?.y ?? -1, 0);
});

test("底図を読み込めなくても地点と出典を確認できる", async ({ page }) => {
  await page.route("**/habitat/fleece.webp", (route) =>
    route.fulfill({ status: 503 }),
  );
  await page.goto("./");
  const { dialog } = await findHabitat(page, "ポポティ");
  const locations = dialog.getByRole("region", { name: "出現地点" });
  await expect(dialog.getByText("底図を読み込めませんでした。")).toBeVisible();
  const second = locations.getByRole("button").nth(1);
  await second.click();
  await expect(second).toHaveAttribute("aria-pressed", "true");
  await expect(
    locations.getByRole("link", { name: "地点 2の出典 星原档案室" }),
  ).toHaveAttribute("href", /map=tc-101000&point=/);
  await dialog.getByRole("button", { name: "閉じる" }).click();
  await page
    .getByRole("searchbox", { name: "キボの名前で検索" })
    .fill("リーフォ");
  const card = page.getByRole("listitem").filter({
    has: page.getByRole("heading", { name: "リーフォ", exact: true }),
  });
  await expect(card.getByRole("button", { name: "生息地" })).toHaveCount(0);
});
