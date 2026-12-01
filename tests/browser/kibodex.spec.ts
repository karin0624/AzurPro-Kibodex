import { readFile } from "node:fs/promises";
import { expect, type Locator, type Page, test } from "@playwright/test";
import initSqlJs from "sql.js";

async function expectAttributesBesideName(kibo: Locator, attributes: string[]) {
  const heading = kibo.getByRole("heading", { level: 2 });
  await expect(heading).toBeVisible();
  const name = await heading.boundingBox();
  if (!name) throw new Error("キボ名が表示されていません");
  let right = name.x + name.width;
  for (const attribute of attributes) {
    const icon = kibo.getByRole("img", {
      name: `${attribute}属性`,
      exact: true,
    });
    await expect(icon).toBeVisible();
    const box = await icon.boundingBox();
    if (!box) throw new Error(`${attribute}属性が表示されていません`);
    expect(box.x).toBeGreaterThanOrEqual(right);
    expect(box.y + box.height / 2).toBeGreaterThan(name.y);
    expect(box.y + box.height / 2).toBeLessThan(name.y + name.height);
    right = box.x + box.width;
  }
}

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
  await expectAttributesBesideName(momo, ["火"]);
  await expect(momo.getByText("攻撃", { exact: false })).toBeVisible();
  await expect(
    momo.getByRole("link", { name: "モーモの画像を出典で見る" }),
  ).toHaveAttribute("href", "https://game8.jp/azurpromilia/847789");

  await expect(page.getByText("No. 4", { exact: true })).toHaveCount(1);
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
  await expect(silhouette.getByText("No. 11A", { exact: true })).toBeVisible();
  await expectAttributesBesideName(silhouette, ["火"]);
  await expect(silhouette.locator(".kibo-silhouette")).toBeVisible();
  await expect(silhouette.getByText("未実装", { exact: true })).toHaveCount(0);
  await expect(silhouette.locator("img, a")).toHaveCount(0);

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

test("未実装のキボはチップで示し、実装済みのみの条件で除外できる", async ({
  page,
}) => {
  const sql = await initSqlJs();
  const db = new sql.Database(
    await readFile(new URL("../../public/kibo.sqlite", import.meta.url)),
  );
  try {
    db.run("UPDATE kibo SET implemented = 0 WHERE number = '004'");
    const body = Buffer.from(db.export());
    await page.route("**/kibo.sqlite", (route) => route.fulfill({ body }));
  } finally {
    db.close();
  }

  await page.goto("./");
  await page.getByRole("searchbox").fill("モーモ");
  const kibo = page
    .getByRole("region", { name: "キボ一覧" })
    .getByRole("listitem")
    .filter({
      has: page.getByRole("heading", { name: "モーモ?", exact: true }),
    });
  await expect(kibo.getByText("未実装", { exact: true })).toBeVisible();
  await expectAttributesBesideName(kibo, ["火"]);
  const open = page.getByRole("button", { name: "絞り込み" });
  const dialog = page.getByRole("dialog", { name: "絞り込み" });
  const implementedOnly = dialog.getByRole("checkbox", {
    name: "実装済みのみ表示",
  });
  await open.click();
  await implementedOnly.check();
  await dialog.getByRole("button", { name: "閉じる" }).click();
  await expect(kibo).toBeVisible();
  await open.click();
  await expect(implementedOnly).toBeChecked();
  await dialog.getByRole("button", { name: "適用" }).click();
  await expect(page.getByRole("status")).toHaveText("0件");
  await page
    .getByRole("button", { name: "「実装済みのみ表示」を解除" })
    .click();
  await expect(kibo).toBeVisible();
  await open.click();
  await expect(implementedOnly).not.toBeChecked();
  await dialog.getByText("キボファイトスキル", { exact: true }).click();
  await dialog.getByRole("checkbox", { name: "ダメージ", exact: true }).check();
  await dialog.getByRole("button", { name: "適用" }).click();
  await expect(
    kibo.getByRole("heading", { name: "キボファイトスキル" }),
  ).toBeVisible();
  await expect(kibo.getByText("未実装", { exact: true })).toBeVisible();
  await expectAttributesBesideName(kibo, ["火"]);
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
  const elements = dialog.getByRole("group", { name: "属性", exact: true });
  await expect(elements.locator("label")).toHaveText([
    "火",
    "風",
    "地",
    "木",
    "氷",
    "水",
    "雷",
    "光",
    "闇",
  ]);
  await elements.getByText("木", { exact: true }).click();
  await elements.getByText("水", { exact: true }).click();
  await dialog.getByLabel("成長段階", { exact: true }).selectOption("幼体期");
  await dialog.getByLabel("騎乗可否", { exact: true }).selectOption("yes");
  await dialog.getByLabel("タイプ", { exact: true }).selectOption("攻撃");
  await dialog.getByRole("button", { name: "適用" }).click();
  await expect(count).toHaveText("2件");
  const applied = page.getByRole("list", { name: "適用中の条件" });
  for (const label of ["木", "OR", "水"]) {
    await expect(applied.getByText(label, { exact: true })).toBeVisible();
  }

  await open.click();
  await dialog.getByLabel("属性の一致条件").selectOption("and");
  await dialog.getByRole("button", { name: "適用" }).click();
  await expect(count).toHaveText("0件");

  await open.click();
  await elements.getByText("水", { exact: true }).click();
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

  const starColor = dialog.getByLabel("星彩", { exact: true });
  await open.click();
  await starColor.selectOption("no");
  await dialog.getByRole("button", { name: "閉じる", exact: true }).click();
  await applied
    .getByRole("button", { name: "星彩「あり」を解除", exact: true })
    .click();
  await expect(page.getByText("星彩にテスト版の参考値を含む")).toBeHidden();
  await open.click();
  await expect(starColor).toHaveValue("no");
});

test("スマートフォンで対象モードの全スキルとレベル別の効果を確認できる", async ({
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
  const marks = dialog.getByRole("group", { name: "刻印", exact: true });
  await expect(
    marks.getByRole("group", { name: "付与" }).locator("label"),
  ).toHaveText(["火", "風", "地", "木", "氷", "水", "雷", "光", "闇"]);
  await expect(
    marks.getByRole("group", { name: "消費" }).locator("label"),
  ).toHaveText(["火", "風", "木", "水", "雷", "光", "闇"]);
  await marks
    .getByRole("checkbox", { name: "木の刻印付与", exact: true })
    .check();
  await dialog.getByRole("button", { name: "適用" }).click();
  await expect(results.getByRole("heading", { level: 4 })).toHaveText([
    "マッシュ",
    "浮遊連弾",
    "キャベッコの突撃",
    "マッシュ",
    "浮遊連弾",
    "キャベッコの突撃",
  ]);
  await expect(
    results.getByRole("heading", { name: "キボファイトスキル" }),
  ).toHaveCount(0);

  await open.click();
  await dialog.getByText("キボファイトスキル", { exact: true }).click();
  await dialog.getByText("配置コスト回復", { exact: true }).click();
  await dialog.getByRole("button", { name: "適用" }).click();

  await expect(
    results.getByRole("heading", { name: "キボ戦闘スキル" }).first(),
  ).toBeVisible();
  await expect(
    results.getByRole("heading", { name: "キボファイトスキル" }).first(),
  ).toBeVisible();
  await expect(
    results.getByRole("heading", { name: "飛刃", exact: true }),
  ).toHaveCount(2);
  await expect(results.getByText("No. 12A", { exact: true })).toBeVisible();
  await expectAttributesBesideName(
    results
      .getByRole("listitem")
      .filter({
        has: page.getByRole("heading", {
          level: 2,
          name: "キャベッコ",
          exact: true,
        }),
      })
      .first(),
    ["木"],
  );
  await expect(results.getByText(/木属性.*546\.9%/).first()).toBeVisible();
  await expect(results.getByText("Lv.5").first()).toBeVisible();
  await expect(
    results.getByText("味方全体に木の刻印を1枚付与", { exact: true }).first(),
  ).toBeVisible();
  const detail = results.getByText(/木属性.*273\.6%/).first();
  await expect(detail).toBeHidden();
  await results.getByText("詳細情報", { exact: true }).first().click();
  await expect(detail).toBeVisible();

  await page.getByRole("button", { name: "リセット", exact: true }).click();
  await expect(
    results.getByRole("heading", { name: "キャベッコ", exact: true }),
  ).toHaveCount(2);
  await expect(
    results.getByRole("heading", { name: "キボ戦闘スキル" }),
  ).toHaveCount(0);
});

test("キボファイトのHP回復は回復対象で絞り込めて、一致した効果がわかる", async ({
  page,
}) => {
  await page.goto("./");
  await page.getByRole("searchbox").fill("ポポティ");
  const open = page.getByRole("button", { name: "絞り込み" });
  const dialog = page.getByRole("dialog", { name: "絞り込み" });
  const apply = dialog.getByRole("button", { name: "適用" });
  const results = page.getByRole("region", { name: "キボ一覧" });
  await open.click();
  await dialog.getByText("キボファイトスキル", { exact: true }).click();
  const recovery = dialog.getByRole("group", { name: "回復", exact: true });
  await expect(recovery.locator("label")).toHaveText([
    "HP回復",
    "味方",
    "自身",
    "エネルギー回復",
    "配置コスト回復",
  ]);
  const all = recovery.getByRole("checkbox", { name: "HP回復", exact: true });
  await all.check();
  await apply.click();
  await expect(
    results.getByRole("heading", { name: "胞子拡散" }),
  ).toBeVisible();
  await expect(results.locator("mark").first()).toContainText(/味方.*HP/);
  await expectAttributesBesideName(
    results.getByRole("listitem").filter({
      has: page.getByRole("heading", {
        level: 2,
        name: "ポポティ",
        exact: true,
      }),
    }),
    ["風", "木"],
  );
  await open.click();
  await all.uncheck();
  await recovery
    .getByRole("checkbox", { name: "自身HP回復", exact: true })
    .check();
  await apply.click();
  await expect(page.getByRole("status")).toHaveText("0件");
});

test("特性に一致するファイト検索でも全スキルが並び、秒数とエネルギーが揃う", async ({
  page,
}) => {
  await page.goto("./");
  await page
    .getByRole("searchbox", { name: "キボの名前で検索" })
    .fill("ホークル");
  await page.getByRole("button", { name: "絞り込み" }).click();
  const dialog = page.getByRole("dialog", { name: "絞り込み" });
  await dialog.getByText("キボファイトスキル", { exact: true }).click();
  await dialog
    .getByText("特殊スキルダメージ上昇", { exact: true })
    .filter({ visible: true })
    .click();
  await dialog.getByRole("button", { name: "適用" }).click();

  const results = page.getByRole("region", { name: "キボ一覧" });
  await expect(results.getByRole("heading", { level: 4 })).toHaveText([
    "柔風の飛刃",
    "風弾",
    "風刃",
    "特性",
  ]);
  await expect(
    results.getByRole("heading", { name: "キボファイトスキル" }),
  ).toBeVisible();
  await expect(
    results.getByRole("heading", { name: "キボ戦闘スキル" }),
  ).toHaveCount(0);
  await expect(results.getByText(/攻撃力の543%/)).toBeVisible();
  await expect(results.getByText(/最大3回まで累積/)).toBeVisible();
  await expect(results.locator("mark")).toHaveText([
    /特殊スキルダメージが15%上昇/,
  ]);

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

test("スキル効果の一致条件を保持し、適用したチップを個別に削除できる", async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("./");
  const open = page.getByRole("button", { name: "絞り込み" });
  const dialog = page.getByRole("dialog", { name: "絞り込み" });
  const applied = page.getByRole("list", { name: "適用中の条件" });
  const count = page.getByRole("status");
  const apply = dialog.getByRole("button", { name: "適用", exact: true });
  const close = dialog.getByRole("button", { name: "閉じる", exact: true });
  const mode = dialog.getByLabel("キボファイトスキルの一致条件");
  const matching = "特殊スキルダメージ上昇";
  const remaining = ["攻撃力上昇", "被回復効果上昇"];
  const tags = [matching, ...remaining];
  const checkbox = (name: string) =>
    dialog.getByRole("checkbox", { name, exact: true });
  await page
    .getByRole("searchbox", { name: "キボの名前で検索" })
    .fill("ホークル");
  await open.click();
  await expect(
    dialog.getByRole("button", { name: "取消", exact: true }),
  ).toHaveCount(0);
  await dialog.getByText("キボファイトスキル", { exact: true }).click();
  await expect(dialog.getByRole("searchbox")).toHaveCount(0);
  for (const tag of tags) {
    await dialog
      .getByText(tag, { exact: true })
      .filter({ visible: true })
      .click();
  }
  await mode.selectOption("and");
  await close.click();
  await expect(dialog).toBeHidden();
  await expect(applied).toBeHidden();

  await open.click();
  await page.mouse.click(4, 4);
  await expect(dialog).toBeHidden();
  await expect(applied).toBeHidden();

  await open.click();
  await expect(mode).toHaveValue("and");
  for (const tag of tags) {
    await expect(checkbox(tag)).toBeChecked();
  }
  await apply.click();
  await expect(count).toHaveText("0件");
  await expect(applied.getByText("AND", { exact: true })).toHaveCount(1);

  await open.click();
  await mode.selectOption("or");
  await apply.click();
  await expect(count).toHaveText("1件");
  await expect(
    applied.getByText("キボファイトスキル", { exact: true }),
  ).toBeVisible();
  await expect(applied.getByText("OR", { exact: true })).toHaveCount(1);
  for (const tag of tags) {
    await expect(applied.getByText(tag, { exact: true })).toBeVisible();
  }

  await open.click();
  await dialog
    .getByText("ダメージ", { exact: true })
    .filter({ visible: true })
    .click();
  await close.click();
  const remove = applied.getByRole("button", {
    name: `キボファイトスキル「${matching}」を解除`,
    exact: true,
  });
  await remove.click();
  await expect(count).toHaveText("0件");
  await expect(remove).toHaveCount(0);
  await expect(applied.locator("button:focus")).toHaveCount(1);
  for (const tag of remaining) {
    await expect(applied.getByText(tag, { exact: true })).toBeVisible();
  }

  await open.click();
  await expect(checkbox(matching)).not.toBeChecked();
  await expect(checkbox("ダメージ")).toBeChecked();
  await dialog.getByRole("button", { name: "リセット", exact: true }).click();
  await expect(checkbox("ダメージ")).not.toBeChecked();
  await close.click();
  await expect(count).toHaveText("0件");

  await page.getByRole("button", { name: "リセット", exact: true }).click();
  await expect(applied).toBeHidden();
  await expect(count).toHaveText("1件");
});

async function findFifiWeather(page: Page) {
  await page.goto("./");
  await page
    .getByRole("searchbox", { name: "キボの名前で検索" })
    .fill("フィフィ");
  await page.getByRole("button", { name: "絞り込み" }).click();
  const dialog = page.getByRole("dialog", { name: "絞り込み" });
  await dialog.getByText("キボファイトスキル", { exact: true }).click();
  await dialog
    .getByText("天候変化", { exact: true })
    .filter({ visible: true })
    .click();
  await dialog.getByRole("button", { name: "適用" }).click();
}

test("烈陽の効果をホバーとキーボードで確認できる", async ({ page }) => {
  await findFifiWeather(page);
  const term = page.getByRole("button", { name: "烈陽", exact: true });
  const tooltip = page.getByRole("tooltip");
  await expect(tooltip).toBeHidden();
  await term.hover();
  await expect(tooltip).toContainText(
    /与ダメージが30%上昇.*毎秒.*最大HPの1%分/,
  );
  await expect(tooltip).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(tooltip).toBeHidden();
  await term.focus();
  await expect(tooltip).toBeVisible();
});

test.describe("タッチ操作", () => {
  test.use({ hasTouch: true, viewport: { width: 320, height: 800 } });

  test("烈陽の用語説明をタップで開き、外側のタップで閉じられる", async ({
    page,
  }) => {
    await findFifiWeather(page);
    await page.getByRole("button", { name: "烈陽", exact: true }).tap();
    const tooltip = page.getByRole("tooltip");
    await expect(tooltip).toBeVisible();
    const rect = await tooltip.boundingBox();
    expect(rect).not.toBeNull();
    expect(rect?.x).toBeGreaterThanOrEqual(0);
    expect((rect?.x ?? 0) + (rect?.width ?? 0)).toBeLessThanOrEqual(320);
    await page.touchscreen.tap(4, 4);
    await expect(tooltip).toBeHidden();
  });
});
