import { readFile } from "node:fs/promises";
import type { Locator, Page } from "@playwright/test";
import initSqlJs from "sql.js";
import { expect, test } from "./fixtures";

const tilePattern =
  "https://wiki-dev-patch-oss.oss-cn-hangzhou.aliyuncs.com/res/ap/map/**/1.0/G/*/tile-*.png";

function kiboCard(page: Page, name: string) {
  return page.getByRole("listitem").filter({
    has: page.getByRole("heading", { name, exact: true }),
  });
}

async function findHabitat(page: Page, name: string) {
  const search = page.getByRole("searchbox", { name: "キボの名前で検索" });
  await search.fill(name);
  const trigger = kiboCard(page, name).getByRole("button", {
    name: `${name}の生息地`,
  });
  await trigger.click();
  return {
    dialog: page.getByRole("dialog", { name: `${name}の生息地` }),
    search,
    trigger,
  };
}

function mapScale(basemap: Locator, initialWidth: number) {
  return async () => ((await basemap.boundingBox())?.width ?? 0) / initialWidth;
}

test("幅320pxの図鑑から生息地を開き、地域を切り替えて同じカードに戻れる", async ({
  page,
}) => {
  await page.setViewportSize({ width: 320, height: 640 });
  await page.goto("./");
  const { dialog, search, trigger } = await findHabitat(page, "ニィトール");
  const sprout = dialog.getByRole("button", { name: "芽吹の谷", exact: true });
  const fleece = dialog.getByRole("button", { name: "フリス", exact: true });
  const basemap = dialog.locator(".habitat-basemap");
  const pins = dialog.locator(".habitat-pin");
  const time = dialog.getByRole("group", { name: "出現時間帯" });
  const day = time.getByRole("radio", { name: "昼" });
  const night = time.getByRole("radio", { name: "夜" });

  await expect(dialog.getByRole("button", { name: "閉じる" })).toBeFocused();
  await expect(sprout).toHaveAttribute("aria-pressed", "true");
  await expect(night).toBeChecked();
  await expect(
    dialog.getByRole("img", { name: /^芽吹の谷の地図/ }),
  ).toBeVisible();
  await expect(basemap).toHaveAttribute("src", /\/sprout\.webp$/);
  await expect(pins).toHaveCount(8);
  await expect(pins).toHaveText(Array(8).fill(""));
  await expect(
    dialog.locator(".habitat-pin:is(button, a, [role=button], [tabindex])"),
  ).toHaveCount(0);
  await expect(pins.first()).toHaveCSS("pointer-events", "none");
  await expect(dialog.getByRole("heading", { name: "出現地点" })).toHaveCount(
    0,
  );
  await expect(dialog.getByRole("list")).toHaveCount(0);

  await day.check();
  await expect(pins).toHaveCount(0);
  await expect(dialog.getByRole("status")).toHaveText(
    "この時間帯に出現する地点はありません。",
  );
  await night.check();
  await expect(pins).toHaveCount(8);

  await fleece.click();
  await expect(fleece).toHaveAttribute("aria-pressed", "true");
  await expect(sprout).toHaveAttribute("aria-pressed", "false");
  await expect(
    dialog.getByRole("img", { name: /^フリスの地図/ }),
  ).toBeVisible();
  await expect(basemap).toHaveAttribute("src", /\/fleece\.webp$/);
  await expect(pins).toHaveCount(2);
  await expect(time).toBeHidden();
  await sprout.click();
  await expect(night).toBeChecked();
  await expect(pins).toHaveCount(8);
  expect(
    await dialog.evaluate(
      (element) => element.scrollWidth <= element.clientWidth,
    ),
  ).toBe(true);

  await page.keyboard.press("Escape");
  await expect(dialog).toBeHidden();
  await expect(trigger).toBeFocused();
  await expect(search).toHaveValue("ニィトール");
  await expect(page.getByRole("listitem")).toHaveCount(1);
});

test("昼夜を切り替えるとその時間帯のピンが表示され、地図と地名が保たれる", async ({
  page,
}) => {
  await page.setViewportSize({ width: 320, height: 640 });
  await page.route(tilePattern, (route) => route.abort());
  await page.goto("./");
  const { dialog } = await findHabitat(page, "スキャーク");
  const basemap = dialog.locator(".habitat-basemap");
  const names = dialog.locator(".habitat-area-name");
  const pins = dialog.locator(".habitat-pin");
  const day = dialog.getByRole("radio", { name: "昼" });
  const night = dialog.getByRole("radio", { name: "夜" });
  const width = (await basemap.boundingBox())?.width ?? 0;
  const positions = () =>
    pins.evaluateAll((nodes) =>
      nodes.map((node) => node.getAttribute("style")),
    );

  await expect(pins).toHaveCount(16);
  await dialog.getByRole("button", { name: "拡大", exact: true }).click();
  await expect.poll(mapScale(basemap, width)).toBeGreaterThan(1);
  await expect(names.first()).toBeVisible();
  const labels = await names.allTextContents();
  const image = await basemap.getAttribute("src");
  const view = await basemap.boundingBox();
  const dayPositions = await positions();

  await expect(day).toBeChecked();
  await day.press("ArrowRight");
  await expect(night).toBeChecked();
  await expect(pins).toHaveCount(5);
  expect(dayPositions).toEqual(expect.arrayContaining(await positions()));
  await expect(basemap).toHaveAttribute("src", image ?? "");
  await expect(names).toHaveText(labels);
  expect(await basemap.boundingBox()).toEqual(view);

  await day.check();
  await expect(pins).toHaveCount(16);
  expect(await positions()).toEqual(dayPositions);
});

test("拡大・縮小してもピンが底図上の同じ座標を指す", async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 800 });
  let tileRequests = 0;
  await page.route(tilePattern, (route) => {
    tileRequests += 1;
    return route.abort();
  });
  await page.goto("./");
  const { dialog, trigger } = await findHabitat(page, "フルネフィ");
  const basemap = dialog.locator(".habitat-basemap");
  const pins = dialog.locator(".habitat-pin");
  const zoomIn = dialog.getByRole("button", { name: "拡大", exact: true });
  const zoomOut = dialog.getByRole("button", { name: "縮小", exact: true });
  const reset = dialog.getByRole("button", { name: "元の倍率に戻す" });
  await expect(pins).toHaveCount(3);
  await expect(zoomOut).toBeDisabled();
  await expect(reset).toBeDisabled();

  const width = (await basemap.boundingBox())?.width ?? 0;
  const scale = mapScale(basemap, width);
  const positions = async () => {
    const image = await basemap.boundingBox();
    if (!image) throw new Error("底図がありません");
    const points = await Promise.all(
      (await pins.all()).map(async (pin) => {
        const point = await pin.boundingBox();
        if (!point) throw new Error("ピンがありません");
        return [
          (point.x + point.width / 2 - image.x) / image.width,
          (point.y + point.height / 2 - image.y) / image.height,
        ];
      }),
    );
    return points.sort(([x1], [x2]) => x1 - x2);
  };
  const original = await positions();
  expect(original[1][0]).toBeCloseTo((77.6 + 1039) / 2100, 3);
  expect(original[1][1]).toBeCloseTo((1006 - 396.278) / 2100, 3);

  await zoomIn.click();
  await expect.poll(scale).toBeCloseTo(1.5, 2);
  expect(tileRequests).toBe(0);
  const enlarged = await positions();
  original.forEach(([x, y], index) => {
    const [zoomedX, zoomedY] = enlarged[index];
    expect(zoomedX).toBeCloseTo(x, 3);
    expect(zoomedY).toBeCloseTo(y, 3);
  });

  await zoomIn.click();
  await expect.poll(scale).toBeGreaterThan(1.5);
  await zoomOut.click();
  await expect.poll(scale).toBeCloseTo(1.5, 2);
  await reset.click();
  await expect.poll(scale).toBeCloseTo(1, 2);
  await expect(reset).toBeDisabled();
  await dialog.getByRole("button", { name: "閉じる" }).click();
  await expect(trigger).toBeFocused();
});

test("ズームの連打や選択操作で底図に選択色が付かない", async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.route(tilePattern, (route) => route.abort());
  await page.goto("./");
  const { dialog } = await findHabitat(page, "ニィトール");
  const map = dialog.getByRole("img", { name: /^芽吹の谷の地図/ });
  const basemap = map.locator(".habitat-basemap");
  await basemap.evaluate((image) => (image as HTMLImageElement).decode());
  const isBasemapSelected = () =>
    basemap.evaluate(
      (image) => window.getSelection()?.containsNode(image, true) ?? false,
    );

  for (const name of ["拡大", "縮小"]) {
    await dialog.getByRole("button", { name, exact: true }).click({
      clickCount: 3,
    });
    expect(await isBasemapSelected()).toBe(false);
  }

  const bounds = await map.boundingBox();
  if (!bounds) throw new Error("地図が表示されていません");
  const { x, y, width, height } = bounds;
  await page.mouse.move(x + width * 0.12, y + height * 0.15);
  await page.mouse.down();
  await page.mouse.move(x + width * 0.86, y + height * 0.86, { steps: 10 });
  await page.mouse.up();
  expect(await isBasemapSelected()).toBe(false);

  const clip = {
    x: x + width / 4,
    y: y + height / 4,
    width: width / 2,
    height: height / 2,
  };
  const unselectedMap = await page.screenshot({ clip });
  await page.keyboard.press("ControlOrMeta+a");
  expect(
    await page.evaluate(() => window.getSelection()?.toString()),
  ).toContain("生息地");
  expect((await page.screenshot({ clip })).equals(unselectedMap)).toBe(true);
});

test("拡大した地図とピンを一緒にドラッグし、地図の端で止まる", async ({
  page,
}) => {
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.route(tilePattern, (route) => route.abort());
  await page.goto("./");
  const { dialog } = await findHabitat(page, "ニィトール");
  const map = dialog.getByRole("img", { name: /^芽吹の谷の地図/ });
  const basemap = map.locator(".habitat-basemap");
  const pin = map.locator(".habitat-pin").first();
  const viewport = await map.boundingBox();
  const original = await basemap.boundingBox();
  if (!viewport || !original) throw new Error("地図がありません");
  await expect(map).toHaveCSS("cursor", "auto");

  await map.hover();
  await page.mouse.wheel(0, -160);
  await expect.poll(mapScale(basemap, original.width)).toBeCloseTo(Math.SQRT2);
  await expect(map).toHaveCSS("cursor", "grab");
  const zoomed = await basemap.boundingBox();
  const pinBefore = await pin.boundingBox();
  if (!zoomed || !pinBefore) throw new Error("底図またはピンがありません");
  const x = viewport.x + viewport.width / 2;
  const y = viewport.y + viewport.height / 2;

  await page.mouse.move(x, y);
  await page.mouse.down();
  await expect(map).toHaveCSS("cursor", "grabbing");
  await page.mouse.move(x + 55, y + 40, { steps: 5 });
  await expect
    .poll(async () => (await basemap.boundingBox())?.x)
    .toBeCloseTo(zoomed.x + 55, 0);
  await expect
    .poll(async () => (await basemap.boundingBox())?.y)
    .toBeCloseTo(zoomed.y + 40, 0);
  const pinAfter = await pin.boundingBox();
  if (!pinAfter) throw new Error("ピンがありません");
  expect(pinAfter.x - pinBefore.x).toBeCloseTo(55, 0);
  expect(pinAfter.y - pinBefore.y).toBeCloseTo(40, 0);
  expect(
    await basemap.evaluate((image) =>
      window.getSelection()?.containsNode(image, true),
    ),
  ).toBe(false);

  await page.mouse.move(0, 0, { steps: 5 });
  await page.mouse.up();
  await expect(map).toHaveCSS("cursor", "grab");
  await page.mouse.move(x, y);
  const end = await basemap.boundingBox();
  if (!end) throw new Error("底図がありません");
  expect(end.width).toBe(zoomed.width);
  expect(end.x + end.width).toBeCloseTo(original.x + original.width, 0);
  expect(end.y + end.height).toBeCloseTo(original.y + original.height, 0);

  await dialog.getByRole("button", { name: "元の倍率に戻す" }).click();
  await expect.poll(() => basemap.boundingBox()).toEqual(original);
  await expect(map).toHaveCSS("cursor", "auto");
});

test("ホイールで芽吹の谷は2.5倍、フリスは2.85倍から詳細地名を表示する", async ({
  page,
}) => {
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.route(tilePattern, (route) => route.abort());
  await page.goto("./");
  const { dialog } = await findHabitat(page, "ニィトール");
  const basemap = dialog.locator(".habitat-basemap");
  const detail = dialog.locator(".habitat-area-name.detail");
  const width = (await basemap.boundingBox())?.width ?? 0;
  const scale = mapScale(basemap, width);

  for (const [region, generalArea, threshold] of [
    ["芽吹の谷", "風導の森", 2.5],
    ["フリス", "ハーベストバレー", 2.85],
  ] as const) {
    await dialog.getByRole("button", { name: region, exact: true }).click();
    const map = dialog.getByRole("img", {
      name: new RegExp(`^${region}の地図`),
    });
    await expect(map.getByText(generalArea, { exact: true })).toBeVisible();
    await map.hover();
    await page.mouse.wheel(0, -160);
    await expect.poll(scale).toBeCloseTo(Math.SQRT2, 2);
    await page.mouse.wheel(0, -160);
    await expect.poll(scale).toBeCloseTo(2, 2);

    const justBelow = -Math.floor(320 * Math.log2(threshold / 2)) + 2;
    await page.mouse.wheel(0, justBelow);
    await expect.poll(scale).toBeGreaterThan(threshold - 0.03);
    expect(await scale()).toBeLessThan(threshold);
    await expect(detail).toHaveCount(0);
    await page.mouse.wheel(0, -6);
    await expect.poll(scale).toBeGreaterThan(threshold);
    await expect(detail.first()).toBeVisible();
    await expect(map.getByText(generalArea, { exact: true })).toHaveCount(0);
  }
});

test("地図の見出しや背景をスクロールしても図鑑の閲覧位置を保持する", async ({
  page,
}) => {
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.goto("./");
  const trigger = kiboCard(page, "フルネフィ").getByRole("button", {
    name: "フルネフィの生息地",
  });
  await trigger.scrollIntoViewIfNeeded();
  const before = await trigger.boundingBox();
  await trigger.click();
  const scrollAtOpen = await page.evaluate(() => window.scrollY);
  expect(scrollAtOpen).toBeGreaterThan(0);
  const dialog = page.getByRole("dialog", { name: "フルネフィの生息地" });

  await page.mouse.move(5, 300);
  await page.mouse.wheel(0, 900);
  await dialog.getByRole("heading", { name: "フルネフィの生息地" }).hover();
  await page.mouse.wheel(0, 900);
  await expect
    .poll(() => page.evaluate(() => window.scrollY))
    .toBe(scrollAtOpen);
  await page.keyboard.press("Escape");
  await expect(dialog).toBeHidden();
  await expect(trigger).toBeFocused();
  expect(await page.evaluate(() => window.scrollY)).toBe(scrollAtOpen);
  expect((await trigger.boundingBox())?.y).toBeCloseTo(before?.y ?? -1, 0);
});

test.describe("タッチ操作", () => {
  test.use({ hasTouch: true, viewport: { width: 320, height: 640 } });

  test("地図をピンチで拡大したあと、残した指で移動して元の倍率に戻せる", async ({
    page,
  }) => {
    await page.route(tilePattern, (route) => route.abort());
    await page.goto("./");
    const { dialog } = await findHabitat(page, "ニィトール");
    const map = dialog.getByRole("img", { name: /^芽吹の谷の地図/ });
    const basemap = dialog.locator(".habitat-basemap");
    const frame = await map.boundingBox();
    if (!frame) throw new Error("地図がありません");
    const width = (await basemap.boundingBox())?.width ?? 0;
    const scale = mapScale(basemap, width);
    const x = Math.round(frame.x + frame.width / 2);
    const y = Math.round(frame.y + frame.height / 2);
    const touches = (distance: number) => [
      { x: x - distance, y, id: 0 },
      { x: x + distance, y, id: 1 },
    ];
    const cdp = await page.context().newCDPSession(page);
    await cdp.send("Input.dispatchTouchEvent", {
      type: "touchStart",
      touchPoints: touches(30),
    });
    await cdp.send("Input.dispatchTouchEvent", {
      type: "touchMove",
      touchPoints: touches(60),
    });
    await cdp.send("Input.dispatchTouchEvent", {
      type: "touchEnd",
      touchPoints: [touches(60)[0]],
    });
    await expect.poll(scale).toBeCloseTo(2, 2);
    const zoomed = await basemap.boundingBox();
    if (!zoomed) throw new Error("底図がありません");
    const remaining = touches(60)[1];
    await cdp.send("Input.dispatchTouchEvent", {
      type: "touchMove",
      touchPoints: [{ ...remaining, x: remaining.x + 32, y: remaining.y + 40 }],
    });
    await expect
      .poll(async () => (await basemap.boundingBox())?.x)
      .toBeCloseTo(zoomed.x + 32, 0);
    await expect
      .poll(async () => (await basemap.boundingBox())?.y)
      .toBeCloseTo(zoomed.y + 40, 0);
    await cdp.send("Input.dispatchTouchEvent", {
      type: "touchEnd",
      touchPoints: [],
    });
    await dialog.getByRole("button", { name: "元の倍率に戻す" }).tap();
    await expect.poll(scale).toBeCloseTo(1, 2);
  });
});

test.describe("高解像度の底図", () => {
  test.use({ deviceScaleFactor: 3, viewport: { width: 320, height: 640 } });

  test("拡大時の表示範囲にタイルを読み込み、失敗時も底図を表示する", async ({
    page,
  }) => {
    const requests: string[] = [];
    await page.route(tilePattern, (route) => {
      const url = route.request().url();
      requests.push(url);
      if (!url.includes("/xysg/")) return route.fulfill({ status: 503 });
      return route.fulfill({
        contentType: "image/svg+xml",
        body: '<svg xmlns="http://www.w3.org/2000/svg" width="256" height="256"><path fill="#406050" d="M0 0h256v256H0z"/></svg>',
      });
    });
    await page.goto("./");
    const { dialog } = await findHabitat(page, "ニィトール");
    const basemap = dialog.locator(".habitat-basemap");
    const map = dialog.locator(".habitat-viewport[role=img]");
    const tiles = dialog.locator(".habitat-tile");
    const zoomIn = dialog.getByRole("button", { name: "拡大", exact: true });
    const reset = dialog.getByRole("button", { name: "元の倍率に戻す" });
    const width = (await basemap.boundingBox())?.width ?? 0;
    const scale = mapScale(basemap, width);
    const sourcePixels = await basemap.evaluate((image: HTMLImageElement) =>
      image.decode().then(() => image.naturalWidth),
    );
    await expect(tiles).toHaveCount(0);
    expect(requests).toHaveLength(0);

    await zoomIn.click();
    await expect.poll(scale).toBeCloseTo(1.5, 2);
    expect(width * 3 * (await scale())).toBeGreaterThan(sourcePixels);
    await expect.poll(() => requests.length).toBeGreaterThan(0);
    await expect(tiles.first()).toBeVisible();
    const zoom = Number(new URL(requests[0]).pathname.split("/").at(-2));
    const columns = 2 ** (zoom - 2);
    expect(requests.length).toBeLessThan(columns ** 2);
    const tilePixels = 256 * columns;
    const targetPixels = width * 3 * (await scale());
    expect(tilePixels).toBeGreaterThanOrEqual(targetPixels);
    expect(tilePixels / 2).toBeLessThan(targetPixels);
    const frame = await map.boundingBox();
    if (!frame) throw new Error("地図がありません");
    for (const tile of await tiles.all()) {
      const bounds = await tile.boundingBox();
      if (!bounds) throw new Error("タイルがありません");
      expect(bounds.x).toBeLessThan(frame.x + frame.width);
      expect(bounds.x + bounds.width).toBeGreaterThan(frame.x);
      expect(bounds.y).toBeLessThan(frame.y + frame.height);
      expect(bounds.y + bounds.height).toBeGreaterThan(frame.y);
    }

    await reset.click();
    await expect.poll(scale).toBeCloseTo(1, 2);
    await expect(tiles).toHaveCount(0);
    const countAtReset = requests.length;
    await dialog.getByRole("button", { name: "フリス", exact: true }).click();
    await expect(basemap).toHaveAttribute("src", /\/fleece\.webp$/);
    await expect(tiles).toHaveCount(0);
    expect(requests).toHaveLength(countAtReset);

    const failedTile = page.waitForResponse(
      (response) =>
        /\/1\.0\/G\/\d+\/tile-/.test(response.url()) &&
        response.status() === 503,
    );
    await zoomIn.click();
    await expect.poll(scale).toBeCloseTo(1.5, 2);
    await failedTile;
    await expect(tiles).toHaveCount(0);
    await expect(basemap).toBeVisible();
    expect(
      await basemap.evaluate((image: HTMLImageElement) => image.naturalWidth),
    ).toBeGreaterThan(0);
    await expect(dialog.getByText("底図を読み込めませんでした。")).toBeHidden();
  });
});

test("底図の読み込みに失敗しても出典を確認でき、掲載なしはカードで分かる", async ({
  page,
}) => {
  await page.route("habitat/fleece.webp", (route) =>
    route.fulfill({ status: 503 }),
  );
  await page.goto("./");
  const { dialog, search } = await findHabitat(page, "ポポティ");
  await expect(dialog.getByText("底図を読み込めませんでした。")).toBeVisible();
  await expect(dialog.getByRole("img", { name: /^フリスの地図/ })).toBeHidden();
  await expect(
    dialog.getByRole("link", { name: "底図 © Manjuu" }),
  ).toHaveAttribute("href", /^https:\/\/wiki\.biligame\.com\/ap\//);
  await expect(
    dialog.getByRole("link", { name: "出現データ 星原档案室" }),
  ).toHaveAttribute("href", /map=tc-101000&pet=/);

  await dialog.getByRole("button", { name: "閉じる" }).click();
  await search.fill("リーフォ");
  const card = kiboCard(page, "リーフォ");
  await expect(card.getByText("生息地なし")).toBeVisible();
  await expect(card.getByRole("button", { name: "生息地" })).toHaveCount(0);
});

test("データが欠けたカードは収録済みの項目だけを表示する", async ({ page }) => {
  const sql = await initSqlJs();
  const db = new sql.Database(
    await readFile(new URL("../../public/kibo.sqlite", import.meta.url)),
  );
  db.run("DROP TABLE kibo_habitat");
  db.run(`
    UPDATE kibo
    SET elements = '[]', type = NULL, growth_stage = NULL, jobs = '[]',
      rideable = NULL, facts_json = NULL
    WHERE name_ja = 'リーフォ'
  `);
  const body = Buffer.from(db.export());
  db.close();
  await page.route("kibo.sqlite", (route) => route.fulfill({ body }));
  await page.goto("./");
  await page
    .getByRole("searchbox", { name: "キボの名前で検索" })
    .fill("リーフォ");
  const card = kiboCard(page, "リーフォ");
  await expect(card.getByRole("heading", { name: "リーフォ" })).toBeVisible();
  await expect(card.getByText("生息地なし")).toBeHidden();
  await expect(card.getByRole("button", { name: "生息地" })).toHaveCount(0);
  await card.getByText("基本情報", { exact: true }).click();
  await expect(card.getByText("星彩", { exact: true })).toBeVisible();
  for (const label of ["成長段階", "職種", "騎乗"]) {
    await expect(card.getByText(label, { exact: true })).toHaveCount(0);
  }
  await card.getByText("スキル", { exact: true }).click();
  await expect(card.getByText("スキル情報なし")).toBeVisible();
  await page.getByRole("button", { name: "絞り込み" }).click();
  const dialog = page.getByRole("dialog", { name: "絞り込み" });
  await expect(
    dialog.getByLabel("星彩", { exact: true }).locator("option"),
  ).toHaveText(["指定なし", "あり", "なし"]);
  await expect(page.locator("body")).not.toContainText("未確認");
});
