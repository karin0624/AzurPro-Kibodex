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

test("名前に基本条件を重ねて絞り込み、属性と職種の一致条件を選べる", async ({
  page,
}) => {
  await page.goto("./");
  const search = page.getByRole("searchbox", { name: "キボの名前で検索" });
  const open = page.getByRole("button", { name: "絞り込み" });
  const dialog = page.getByRole("dialog", { name: "絞り込み" });
  const count = page.getByRole("status");
  await search.fill("キャベッコ");
  await expect(count).toHaveText("2件");

  await open.click();
  for (const label of [
    "属性の一致条件",
    "職種の一致条件",
    "キボ戦闘スキルの一致条件",
    "キボファイトスキルの一致条件",
  ]) {
    await expect(dialog.getByLabel(label).locator("option")).toHaveText([
      "OR",
      "AND",
    ]);
  }
  await expect(dialog.getByText("テスト版", { exact: false })).toHaveCount(0);
  await dialog.getByText("木", { exact: true }).click();
  await dialog.getByText("水", { exact: true }).click();
  await dialog.getByLabel("成長段階", { exact: true }).selectOption("幼体期");
  await dialog.getByLabel("騎乗可否", { exact: true }).selectOption("yes");
  await dialog.getByLabel("タイプ", { exact: true }).selectOption("攻撃");
  await dialog.getByRole("button", { name: "適用" }).click();
  await expect(count).toHaveText("2件");
  await expect(page.getByText("木 OR 水", { exact: true })).toBeVisible();

  await open.click();
  await dialog.getByLabel("属性の一致条件").selectOption("and");
  await dialog.getByRole("button", { name: "適用" }).click();
  await expect(count).toHaveText("0件");

  await open.click();
  await dialog.getByText("水", { exact: true }).click();
  await dialog.getByText("畑仕事", { exact: true }).click();
  await dialog.getByText("世話", { exact: true }).click();
  await dialog.getByLabel("職種の一致条件").selectOption("and");
  await dialog.getByLabel("星彩", { exact: true }).selectOption("yes");
  await dialog.getByRole("button", { name: "適用" }).click();
  await expect(count).toHaveText("1件");
  await expect(page.getByText("星彩にテスト版の参考値を含む")).toBeVisible();
  await expect(
    page.getByRole("heading", { name: "キボ戦闘スキル" }),
  ).toHaveCount(0);
});

test("スマートフォンで両方のスキル効果を検索し、最大レベルと下位レベルを確認できる", async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("./");
  const search = page.getByRole("searchbox", { name: "キボの名前で検索" });
  await search.fill("キャベッコ");
  const open = page.getByRole("button", { name: "絞り込み" });
  const dialog = page.getByRole("dialog", { name: "絞り込み" });
  const results = page.getByRole("region", { name: "キボ一覧" });
  await open.click();
  await dialog.getByText("キボ戦闘スキル", { exact: true }).click();
  await dialog
    .getByRole("searchbox", { name: "キボ戦闘スキルのタグ名で検索" })
    .fill("木の刻印");
  await dialog.getByText("木の刻印付与", { exact: true }).click();
  await dialog.getByText("キボファイトスキル", { exact: true }).click();
  await dialog.getByText("配置ポイント回復", { exact: true }).click();
  await dialog.getByRole("button", { name: "適用" }).click();

  await expect(
    results.getByRole("heading", { name: "キボ戦闘スキル" }).first(),
  ).toBeVisible();
  await expect(
    results.getByRole("heading", { name: "キボファイトスキル" }).first(),
  ).toBeVisible();
  await expect(results.getByText(/木属性.*546\.9%/).first()).toBeVisible();
  await expect(results.getByText("Lv.5").first()).toBeVisible();
  await expect(
    results.getByText("味方全体に木の刻印を1枚付与", { exact: true }).first(),
  ).toBeVisible();
  const detail = results.getByText(/木属性.*273\.6%/).first();
  await expect(detail).toBeHidden();
  await results.getByText("詳細情報", { exact: true }).first().click();
  await expect(detail).toBeVisible();

  await page.getByRole("button", { name: "解除", exact: true }).click();
  await expect(
    results.getByRole("heading", { name: "キャベッコ", exact: true }),
  ).toHaveCount(2);
  await expect(
    results.getByRole("heading", { name: "キボ戦闘スキル" }),
  ).toHaveCount(0);
});

test("ファイト効果の検索で特殊スキル・スキル・特性が並び、秒数とエネルギーが揃う", async ({
  page,
}) => {
  await page.goto("./");
  await page
    .getByRole("searchbox", { name: "キボの名前で検索" })
    .fill("シュネルフ");
  await page.getByRole("button", { name: "絞り込み" }).click();
  const dialog = page.getByRole("dialog", { name: "絞り込み" });
  await dialog.getByText("キボファイトスキル", { exact: true }).click();
  await dialog
    .getByText("ダメージ", { exact: true })
    .filter({ visible: true })
    .click();
  await dialog.getByRole("button", { name: "適用" }).click();

  const results = page.getByRole("region", { name: "キボ一覧" });
  await expect(results.getByRole("heading", { level: 4 })).toHaveText([
    "瞬風の刃",
    "風弾",
    "風刃",
    "特性",
  ]);
  await expect(results.getByText(/0\.5秒ごとに攻撃力の53%/)).toBeVisible();
  await expect(results.getByText(/最大3回まで累積/)).toBeVisible();

  for (const width of [320, 1280]) {
    await page.setViewportSize({ width, height: 860 });
    const measurements = await results
      .locator('[title="クールタイム"], [title="エネルギー"]')
      .evaluateAll((stats) =>
        stats.map((stat) => {
          const { left, top, height } = stat.getBoundingClientRect();
          return { left, center: top + height / 2 };
        }),
      );
    expect(measurements).toHaveLength(6);
    const [time, energy] = measurements;
    for (const [index, { left, center }] of measurements.entries()) {
      expect(left).toBeCloseTo(index % 2 === 0 ? time.left : energy.left);
      if (index % 2 === 1)
        expect(center).toBeCloseTo(measurements[index - 1].center);
    }
    expect(
      await page.evaluate(() => document.documentElement.scrollWidth),
    ).toBe(width);
  }
});
