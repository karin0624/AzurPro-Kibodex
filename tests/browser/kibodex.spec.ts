import { expect, test } from "@playwright/test";

test("配信された図鑑でキボの一覧表示・名前検索・クリアができる", async ({
  page,
}) => {
  const downloaded = page.waitForResponse("**/kibo.sqlite");
  await page.goto("./");
  expect((await downloaded).ok()).toBe(true);

  const search = page.getByRole("searchbox", { name: "キボの名前で検索" });
  const momo = page.getByRole("listitem").filter({
    has: page.getByRole("heading", { name: "モーモ", exact: true }),
  });
  await expect(momo.getByText("火", { exact: false })).toBeVisible();
  await expect(momo.getByText("攻撃", { exact: false })).toBeVisible();
  await expect(
    momo.getByRole("link", { name: "モーモの画像を出典で見る" }),
  ).toHaveAttribute("href", "https://game8.jp/azurpromilia/847789");

  await expect(page.getByText("004", { exact: true })).toHaveCount(1);
  await search.fill("焰哞哞");
  await expect(page.getByRole("listitem")).toHaveCount(1);
  await expect(momo).toBeVisible();

  await search.fill("糖啾");
  const silhouette = page.getByRole("listitem").filter({
    has: page.getByRole("heading", { name: "糖啾啾?", exact: true }),
  });
  await expect(silhouette.getByRole("heading")).toHaveAttribute(
    "lang",
    "zh-CN",
  );
  await expect(silhouette.getByText("011A")).toBeVisible();
  await expect(silhouette.locator(".kibo-silhouette")).toBeVisible();
  await expect(silhouette.locator("img, a, .traits")).toHaveCount(0);

  await search.fill("しゅね");
  await expect(page.getByRole("listitem")).toHaveCount(1);
  await expect(page.getByRole("heading", { name: "シュネルフ" })).toBeVisible();

  await search.fill("該当しないキボの名前");
  await expect(page.getByText("該当するキボはいません")).toBeVisible();
  await page.getByRole("button", { name: "検索をクリア" }).click();
  await expect(search).toBeFocused();
  await expect(search).toHaveValue("");
  await expect(momo).toBeVisible();
});

test("WebAssemblyの通信が復旧したあと図鑑を再読み込みできる", async ({
  page,
}) => {
  let unavailable = true;
  await page.route("**/*.wasm", (route) =>
    unavailable ? route.fulfill({ status: 503 }) : route.continue(),
  );
  await page.goto("./");
  await expect(page.getByText("図鑑を読み込めませんでした")).toBeVisible();
  unavailable = false;
  await page.getByRole("button", { name: "再読み込み" }).click();
  await expect(
    page.getByRole("heading", { name: "モーモ", exact: true }),
  ).toBeVisible();
});

test("スマートフォン幅で図鑑の読み込みを再試行できる", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.route(
    "**/kibo.sqlite",
    (route) => route.fulfill({ status: 503 }),
    { times: 1 },
  );
  await page.goto("./");
  await expect(page.getByText("図鑑を読み込めませんでした")).toBeVisible();
  await page.getByRole("button", { name: "再読み込み" }).click();
  await expect(
    page.getByRole("heading", { name: "モーモ", exact: true }),
  ).toBeVisible();
  const overflows = await page.evaluate(
    () =>
      document.documentElement.scrollWidth >
      document.documentElement.clientWidth,
  );
  expect(overflows).toBe(false);
});
