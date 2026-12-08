import { readFile } from "node:fs/promises";
import type { Locator, Page } from "@playwright/test";
import initSqlJs from "sql.js";
import { expect, test } from "./fixtures";

function kiboCard(page: Page, name: string) {
  return page.getByRole("listitem").filter({
    has: page.getByRole("heading", { name, level: 2, exact: true }),
  });
}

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
  baseURL,
  page,
}) => {
  const imageOrigins = new Set<string>();
  page.on("request", (request) => {
    if (request.resourceType() === "image")
      imageOrigins.add(new URL(request.url()).origin);
  });
  const downloaded = page.waitForResponse("**/kibo.sqlite");
  await page.goto("./");
  expect((await downloaded).ok()).toBe(true);

  const search = page.getByRole("searchbox", {
    name: "名前・愛称・図鑑Noで検索",
  });
  const momo = kiboCard(page, "モーモ");
  await expectAttributesBesideName(momo, ["火"]);
  await expect(momo.getByText("攻撃", { exact: false })).toBeVisible();
  const image = momo.getByRole("link", { name: "モーモの詳細" });
  await expect(image).toBeVisible();
  await expect(image).toContainText("詳細");
  await expect(image).toHaveAttribute(
    "href",
    "https://promilia.wiki/pet/500244",
  );
  const momoImage = image.locator("img");
  await expect(momoImage).toHaveAttribute(
    "src",
    new URL("kibo-images/500244.webp", baseURL).href,
  );
  await expect
    .poll(() => momoImage.evaluate((img: HTMLImageElement) => img.naturalWidth))
    .toBeGreaterThan(0);

  await expect(momo.getByText("No. 4", { exact: true })).toBeVisible();
  await expect(kiboCard(page, "マスティーバ")).toBeVisible();
  await search.fill("大");
  await expect(kiboCard(page, "大狼ウル")).toBeVisible();
  await expect(kiboCard(page, "マスティーバ")).toBeHidden();

  await search.fill("糖啾");
  const candy = kiboCard(page, "糖啾");
  await expect(candy.getByText("No. 11A", { exact: true })).toBeVisible();
  await expect(candy.getByText("攻撃", { exact: false })).toBeVisible();
  await expectAttributesBesideName(candy, ["火"]);
  const candyImage = candy.getByRole("link", {
    name: "糖啾の詳細",
    exact: true,
  });
  await expect(candyImage).toBeVisible();
  await expect
    .poll(() =>
      candyImage
        .locator("img")
        .evaluate((img: HTMLImageElement) => img.naturalWidth),
    )
    .toBeGreaterThan(0);
  await expect(candyImage).toContainText("詳細");
  await expect(candyImage).toHaveAttribute(
    "href",
    "https://promilia.wiki/pet/500748",
  );

  await search.fill("しゅね");
  await expect(page.getByRole("listitem")).toHaveCount(1);
  await expect(page.getByRole("heading", { name: "シュネルフ" })).toBeVisible();

  await search.fill("焰哞哞");
  await expect(page.getByText("該当するキボはいません")).toBeVisible();
  await page.getByRole("button", { name: "検索をクリア" }).click();
  await expect(search).toBeFocused();
  await expect(search).toHaveValue("");
  await expect(momo).toBeVisible();
  await expect(
    page.locator("a[href^='https://']:not([target='_blank'][rel~='noopener'])"),
  ).toHaveCount(0);
  expect(imageOrigins).toEqual(new Set([new URL(page.url()).origin]));
});

test("同じ検索欄で名前か図鑑Noに一致するキボを表示する", async ({ page }) => {
  const label = "名前・愛称・図鑑Noで検索";
  await page.goto("./");
  const search = page.getByRole("searchbox", { name: label });
  await expect(search).toHaveAttribute("placeholder", label);

  await search.fill("Aリーフォ");
  await expect(kiboCard(page, "リーフォ")).toBeVisible();
  await expect(kiboCard(page, "糖啾")).toBeVisible();
  await expect(kiboCard(page, "モーモ")).toHaveCount(0);
});

test("漢字入りのキボの名前もかなで部分検索できる", async ({ page }) => {
  await page.goto("./");
  const search = page.getByRole("searchbox");
  for (const query of ["たい", " ﾀｲﾛｳｳﾙ ", "大狼", "83B"]) {
    await search.fill(query);
    await expect(kiboCard(page, "大狼ウル")).toBeVisible();
    await expect(kiboCard(page, "モーモ")).toHaveCount(0);
  }

  await search.fill("ひかりのすたー");
  await expect(kiboCard(page, "滅びゆく光のスターミィ")).toBeVisible();
  await expect(kiboCard(page, "大狼ウル")).toHaveCount(0);
});

test("鳥の愛称と正式名の一致を漢字・かなでまとめて表示し、URLから復元する", async ({
  page,
}) => {
  await page.goto("./");
  const search = page.getByRole("searchbox");
  const names = page.getByRole("listitem").getByRole("heading", { level: 2 });
  const birds = [
    "ドゥル",
    "蒜鳥",
    "ピーチィ",
    "フラミー",
    "メルッポ",
    "スカーレック",
    "ホークル",
    "シュラーク",
    "スカイホーク",
    "パモーラ",
    "トリマンダ",
    "グリフォン",
    "ウィングリフ",
  ];
  for (const query of ["鳥", "ﾄﾘ", "とり"]) {
    await search.fill(query);
    await expect(names).toHaveText(birds);
  }
  await expect(page).toHaveURL((url) => url.searchParams.get("q") === "とり");
  await page.reload();
  await expect(search).toHaveValue("とり");
  await expect(names).toHaveText(birds);
});

test("愛称を完全一致で検索し、図鑑Noで指定された枝番を区別する", async ({
  page,
}) => {
  await page.goto("./");
  const search = page.getByRole("searchbox");
  const numbers = page.getByRole("listitem").locator(".number");
  for (const [query, expected] of [
    ["まいたけ", ["12A", "13A"]],
    ["キャベツ", ["12", "12A", "13", "13A"]],
    ["ひつじ", ["127", "127A", "128", "129", "130"]],
    ["伝説", ["196", "197"]],
    ["でんポケ", ["196", "197"]],
    ["じゅんでん", ["192", "195", "198", "199", "200"]],
  ] as const) {
    await search.fill(query);
    await expect(numbers).toHaveText(expected.map((number) => `No. ${number}`));
  }

  await search.fill("伝説999");
  await expect(page.getByRole("status")).toHaveText("0件");
});

test("名前検索の URL を再読み込みと戻る・進むで復元できる", async ({
  page,
}) => {
  await page.goto("./?ref=kibodex#count");
  const start = page.url();
  const search = page.getByRole("searchbox");
  await search.fill("しゅね");
  await expect(kiboCard(page, "シュネルフ")).toBeVisible();
  const first = new URL(start);
  first.searchParams.set("q", "しゅね");
  await expect(page).toHaveURL(first.href);

  await search.press("Enter");
  await search.fill("モーモ");
  const second = new URL(start);
  second.searchParams.set("q", "モーモ");
  await expect(page).toHaveURL(second.href);
  await page.reload();
  await expect(search).toHaveValue("モーモ");
  await expect(kiboCard(page, "モーモ")).toBeVisible();
  await expect(page.getByRole("status")).toHaveText("1件");

  await page.getByRole("button", { name: "検索をクリア" }).click();
  await expect(page).toHaveURL(start);
  await page.goBack();
  await expect(search).toHaveValue("モーモ");
  await page.goBack();
  await expect(search).toHaveValue("しゅね");
  await expect(kiboCard(page, "シュネルフ")).toBeVisible();
  await page.goBack();
  await expect(page).toHaveURL(start);
  await expect(search).toHaveValue("");
  await page.goForward();
  await expect(page).toHaveURL(first.href);
  await expect(search).toHaveValue("しゅね");
});

test("適用した絞り込み条件を URL から復元し、解除とリセットを取り消せる", async ({
  page,
}) => {
  await page.goto("./");
  const search = page.getByRole("searchbox");
  const open = page.getByRole("button", { name: "絞り込み" });
  const dialog = page.getByRole("dialog", { name: "絞り込み" });
  const applied = page.getByRole("list", { name: "検索条件" });
  const apply = dialog.getByRole("button", { name: "検索" });
  const mode = dialog.getByLabel("属性の一致条件");
  const comparison = dialog.getByLabel("成長段階の比較条件");
  const wood = dialog.getByRole("checkbox", { name: "木", exact: true });
  const water = dialog.getByRole("checkbox", { name: "水", exact: true });
  const mark = dialog.getByRole("checkbox", { name: "木の刻印付与" });
  const removeWater = applied.getByRole("button", { name: "属性「水」を解除" });

  const searchUrl = new URL(page.url());
  searchUrl.searchParams.set("q", "キャベッコ");
  await search.fill("キャベッコ");
  await expect(page).toHaveURL(searchUrl.href);
  await open.click();
  await wood.check();
  await water.check();
  await mode.selectOption("or");
  await dialog.getByLabel("成長段階", { exact: true }).selectOption("幼体期");
  await comparison.selectOption("以上");
  await dialog.getByText("キボ戦闘スキル", { exact: true }).click();
  await mark.check();
  await apply.click();
  await expect(page).toHaveURL((url) => url.searchParams.has("battleEffects"));
  const filteredUrl = page.url();
  const params = new URL(filteredUrl).searchParams;
  expect(params.getAll("elements")).toEqual(["木", "水"]);
  expect(params.get("elementsMode")).toBe("or");
  expect(params.get("growthStageComparison")).toBe("以上");
  expect(params.get("battleEffects")).toBe("木の刻印付与");

  await page.reload();
  await expect(search).toHaveValue("キャベッコ");
  await expect(page.getByRole("status")).toHaveText("2件");
  await expect(
    kiboCard(page, "キャベッコ").getByText("幼体期", { exact: true }).first(),
  ).toBeVisible();
  await expect(applied.getByText("幼体期以上", { exact: true })).toBeVisible();
  await open.click();
  await expect(mode).toHaveValue("or");
  await expect(comparison).toHaveValue("以上");
  await expect(wood).toBeChecked();
  await expect(water).toBeChecked();
  await dialog.getByText("キボ戦闘スキル", { exact: true }).click();
  await expect(mark).toBeChecked();
  await apply.click();
  await expect(page).toHaveURL(filteredUrl);

  await open.click();
  await mode.selectOption("and");
  await dialog.getByRole("button", { name: "閉じる" }).click();
  await expect(page).toHaveURL(filteredUrl);
  await removeWater.click();
  await expect(removeWater).toBeHidden();
  await page.getByRole("button", { name: "リセット", exact: true }).click();
  await expect(page).toHaveURL(searchUrl.href);
  await expect(applied).toBeHidden();

  await page.goBack();
  await expect(applied).toBeVisible();
  await expect(removeWater).toBeHidden();
  await page.goBack();
  await expect(page).toHaveURL(filteredUrl);
  await expect(removeWater).toBeVisible();
  await page.goBack();
  await expect(page).toHaveURL(searchUrl.href);
  await expect(applied).toBeHidden();
  await page.goForward();
  await expect(removeWater).toBeVisible();
});

test("画像の読み込みに失敗しても詳細へのリンクを表示する", async ({ page }) => {
  await page.route("kibo-images/500748.webp", (route) =>
    route.fulfill({ status: 404 }),
  );
  await page.goto("./");
  await page
    .getByRole("searchbox", { name: "名前・愛称・図鑑Noで検索" })
    .fill("糖啾");
  const card = kiboCard(page, "糖啾");
  const details = card.getByRole("link", { name: "糖啾の詳細" });
  await expect(details).toBeVisible();
  await expect(details.locator("img")).toHaveCount(0);
  await expect(details).toHaveAttribute(
    "href",
    "https://promilia.wiki/pet/500748",
  );
});

test("WebAssemblyの通信が復旧したあと図鑑を再読み込みできる", async ({
  page,
}) => {
  const wasm = "_astro/*.wasm";
  await page.route(wasm, (route) => route.fulfill({ status: 503 }));
  await page.goto("./");
  await expect(page.getByText("図鑑を読み込めませんでした")).toBeVisible();
  await page.unroute(wasm);
  await page.getByRole("button", { name: "再読み込み" }).click();
  await expect(
    page.getByRole("heading", { name: "モーモ", exact: true }),
  ).toBeVisible();
});

test("日本語のスキル説明が空の図鑑から再読み込みで復旧できる", async ({
  page,
}) => {
  const SQL = await initSqlJs();
  const db = new SQL.Database(
    await readFile(new URL("../../public/kibo.sqlite", import.meta.url)),
  );
  let body: Buffer;
  try {
    db.run(
      `UPDATE kibo SET facts_json = json_set(facts_json, '$.duel[0].variants[0].levels[0].description', '   ')
        WHERE game_id = '500261'`,
    );
    body = Buffer.from(db.export());
  } finally {
    db.close();
  }
  await page.route("kibo.sqlite", (route) => route.fulfill({ body }));
  await page.goto("./");
  await expect(page.getByText("図鑑を読み込めませんでした")).toBeVisible();
  await page.unroute("kibo.sqlite");
  await page.getByRole("button", { name: "再読み込み" }).click();
  await expect(kiboCard(page, "ビリバー")).toBeVisible();
});

test("スマートフォン幅で図鑑の読み込みを再試行できる", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.route("kibo.sqlite", (route) => route.fulfill({ status: 503 }), {
    times: 1,
  });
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

test("広い画面でキボカードの幅を保ちながら列数が増える", async ({ page }) => {
  await page.goto("./");
  const title = page.getByRole("heading", { level: 1 });
  const cards = page
    .getByRole("region", { name: "キボ一覧" })
    .getByRole("listitem");
  await expect(cards.nth(6)).toBeVisible();

  for (const [width, columns, cardWidth] of [
    [320, 1, 288],
    [600, 1, 552],
    [840, 2, 377.2],
    [1200, 2, 542.8],
    [1600, 2, 566.8],
    [1833, 2, 566.8],
    [1834, 3, 566.8],
    [1920, 3, 566.8],
    [2560, 4, 566.8],
    [3840, 6, 566.8],
  ]) {
    await test.step(`${width}px幅で${columns}列`, async () => {
      await page.setViewportSize({ width, height: 800 });
      const firstRow = await cards.evaluateAll((items) => {
        const boxes = items
          .slice(0, 7)
          .map((card) => card.getBoundingClientRect());
        return boxes
          .filter((box) => box.top === boxes[0].top)
          .map(({ left, right, width }) => ({ left, right, width }));
      });
      expect(firstRow).toHaveLength(columns);
      for (const card of firstRow) expect(card.width).toBeCloseTo(cardWidth, 1);
      const titleLeft = await title.evaluate(
        (node) => node.getBoundingClientRect().left,
      );
      expect(firstRow[0].left).toBeCloseTo(titleLeft, 1);
      expect(firstRow[0].left).toBeCloseTo(
        width - firstRow[columns - 1].right,
        0,
      );
    });
  }
});

test("画面幅に合わせて絞り込みが広がり、検索ボタンが見える", async ({
  page,
}) => {
  await page.goto("./");
  const open = page.getByRole("button", { name: "絞り込み", exact: true });
  const dialog = page.getByRole("dialog", { name: "絞り込み" });
  const apply = dialog.getByRole("button", { name: "検索", exact: true });
  let previousDialogWidth = 0;

  for (const [width, height] of [
    [320, 640],
    [840, 800],
    [1440, 900],
    [1600, 900],
  ]) {
    await test.step(`${width}×${height}px`, async () => {
      await page.setViewportSize({ width, height });
      await open.click();
      const bounds = await dialog.boundingBox();
      if (!bounds) throw new Error("絞り込みが表示されていません");
      expect(bounds.width).toBeGreaterThan(previousDialogWidth);
      expect(bounds.x).toBeGreaterThan(0);
      expect(bounds.x + bounds.width).toBeLessThan(width);
      previousDialogWidth = bounds.width;
      await expect(apply).toBeInViewport({ ratio: 1 });
      await dialog.getByRole("button", { name: "閉じる", exact: true }).click();
    });
  }
});

test("高い画面では詳細条件を多く見渡せ、短い画面でも検索できる", async ({
  page,
}) => {
  await page.setViewportSize({ width: 1920, height: 1440 });
  await page.goto("./");
  const dialog = page.getByRole("dialog", { name: "絞り込み" });
  const body = dialog.locator(".filter-body");
  const apply = dialog.getByRole("button", { name: "検索", exact: true });
  const type = dialog.getByLabel("タイプ", { exact: true });
  const summaries = [
    "先天因子",
    "輝く因子",
    "キボ戦闘スキル",
    "キボファイトスキル",
  ].map((name) =>
    dialog.locator("summary").filter({ hasText: new RegExp(`^${name}`) }),
  );

  await page.getByRole("button", { name: "絞り込み", exact: true }).click();
  await type.selectOption("攻撃");
  for (const summary of summaries) await summary.click();

  const visibleChoices = () =>
    body.evaluate((element) => {
      element.scrollTop = 0;
      const bounds = element.getBoundingClientRect();
      return Array.from(
        element.querySelectorAll(
          ".filter-factor-choice, .filter-categories label",
        ),
      ).filter((choice) => {
        const row = choice.getBoundingClientRect();
        return row.top >= bounds.top && row.bottom <= bounds.bottom;
      }).length;
    });
  const initialVisibleChoices = await visibleChoices();
  await page.setViewportSize({ width: 1920, height: 2160 });
  expect(await visibleChoices()).toBeGreaterThan(initialVisibleChoices);

  let lastBottom = 0;
  for (const control of [type, ...summaries]) {
    const box = await control.boundingBox();
    if (!box) throw new Error("絞り込み項目が表示されていません");
    expect(box.y).toBeGreaterThanOrEqual(lastBottom);
    lastBottom = box.y + box.height;
  }

  await page.setViewportSize({ width: 1920, height: 400 });
  await summaries[3].scrollIntoViewIfNeeded();
  await expect(
    dialog.getByRole("button", { name: "閉じる", exact: true }),
  ).toBeInViewport({ ratio: 1 });
  await expect(apply).toBeInViewport({ ratio: 1 });
  await apply.click();
  await expect(page).toHaveURL(
    (url) => url.searchParams.get("type") === "攻撃",
  );
});

test("幅320pxで成長段階を比較し、解除時に編集中の条件を保持できる", async ({
  page,
}) => {
  await page.setViewportSize({ width: 320, height: 844 });
  await page.goto("./");
  const open = page.getByRole("button", { name: "絞り込み" });
  const dialog = page.getByRole("dialog", { name: "絞り込み" });
  const stage = dialog.getByLabel("成長段階", { exact: true });
  const comparison = dialog.getByLabel("成長段階の比較条件", { exact: true });
  const apply = dialog.getByRole("button", { name: "検索" });
  const applied = page.getByRole("list", { name: "検索条件" });
  const matureKibo = kiboCard(page, "クローネック");
  const growingKibo = kiboCard(page, "アイシエル");
  const overlimitKibo = kiboCard(page, "アマルテイア");
  const basicStage = matureKibo.getByText("成熟期", { exact: true });
  const removeStage = (value: string) =>
    applied.getByRole("button", { name: `成長段階「${value}」を解除` });

  await open.click();
  await expect(comparison).toBeDisabled();
  await expect(comparison).toHaveValue("一致");
  await expect(comparison.locator("option")).toHaveText([
    "以上",
    "一致",
    "以下",
  ]);
  const stageBox = await stage.boundingBox();
  const comparisonBox = await comparison.boundingBox();
  if (!stageBox || !comparisonBox)
    throw new Error("成長段階の選択欄が表示されていません");
  expect(stageBox.y).toBe(comparisonBox.y);
  expect(stageBox.x + stageBox.width).toBeLessThan(comparisonBox.x);
  expect(comparisonBox.x + comparisonBox.width).toBeLessThan(320);

  await stage.selectOption("成熟期");
  await apply.click();
  await expect(removeStage("成熟期")).toBeVisible();
  await expect(basicStage).toBeVisible();
  await expect(growingKibo).toBeHidden();
  await expect(overlimitKibo).toBeHidden();
  await matureKibo.getByText("基本情報", { exact: true }).click();
  await open.click();
  await apply.click();
  await expect(basicStage).toBeHidden();

  await open.click();
  await comparison.selectOption("以上");
  await apply.click();
  await expect(applied.getByRole("button")).toHaveCount(1);
  await expect(basicStage).toBeVisible();
  await expect(growingKibo).toBeHidden();
  await expect(overlimitKibo).toBeVisible();

  await open.click();
  await comparison.selectOption("以下");
  await dialog.getByRole("button", { name: "閉じる" }).click();
  await removeStage("成熟期以上").click();
  await expect(applied).toBeHidden();
  await expect(growingKibo).toBeVisible();
  await open.click();
  await expect(stage).toHaveValue("成熟期");
  await expect(comparison).toHaveValue("以下");
  await apply.click();
  await expect(matureKibo).toBeVisible();
  await expect(growingKibo).toBeVisible();
  await expect(overlimitKibo).toBeHidden();
  await removeStage("成熟期以下").click();
  await open.click();
  await expect(stage).toHaveValue("");
  await expect(comparison).toHaveValue("一致");
  await expect(comparison).toBeDisabled();

  await stage.selectOption("成熟期");
  await comparison.selectOption("以下");
  await dialog.getByRole("button", { name: "リセット" }).click();
  await expect(stage).toHaveValue("");
  await expect(comparison).toHaveValue("一致");
  await expect(comparison).toBeDisabled();
});

test("名前に基本条件を重ねて絞り込み、属性と職種の一致条件を選べる", async ({
  page,
}) => {
  await page.goto("./");
  const search = page.getByRole("searchbox", {
    name: "名前・愛称・図鑑Noで検索",
  });
  const open = page.getByRole("button", { name: "絞り込み" });
  const dialog = page.getByRole("dialog", { name: "絞り込み" });
  const apply = dialog.getByRole("button", { name: "検索" });
  const count = page.getByRole("status");
  const cards = kiboCard(page, "キャベッコ");
  await search.fill("キャベッコ");
  await expect(count).toHaveText("2件");

  await open.click();
  for (const label of [
    "属性の一致条件",
    "職種の一致条件",
    "キボ戦闘スキルの一致条件",
    "キボファイトスキルの一致条件",
  ]) {
    const mode = dialog.getByLabel(label);
    await expect(mode).toHaveValue("and");
    await expect(mode.locator("option")).toHaveText(["AND", "OR"]);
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
  await apply.click();
  await expect(count).toHaveText("0件");
  await open.click();
  await dialog.getByLabel("属性の一致条件").selectOption("or");
  await apply.click();
  await expect(cards.getByText("幼体期", { exact: true })).toHaveCount(2);
  for (const growthStage of await cards
    .getByText("幼体期", { exact: true })
    .all()) {
    await expect(growthStage).toBeVisible();
  }

  await open.click();
  await dialog.getByLabel("成長段階", { exact: true }).selectOption("幼体期");
  const rideable = dialog.getByLabel("騎乗可否", { exact: true });
  await expect(rideable.locator("option[value=unknown]")).toHaveCount(0);
  await rideable.selectOption("yes");
  await dialog.getByLabel("タイプ", { exact: true }).selectOption("攻撃");
  await apply.click();
  await expect(count).toHaveText("2件");
  const applied = page.getByRole("list", { name: "検索条件" });
  for (const label of ["木", "OR", "水"]) {
    await expect(applied.getByText(label, { exact: true })).toBeVisible();
  }

  await open.click();
  await dialog.getByLabel("属性の一致条件").selectOption("and");
  await apply.click();
  await expect(count).toHaveText("0件");

  await open.click();
  await elements.getByText("水", { exact: true }).click();
  const jobs = dialog.getByRole("group", { name: "職種", exact: true });
  await jobs
    .locator("label")
    .filter({ hasText: /^畑仕事$/u })
    .click();
  await jobs
    .locator("label")
    .filter({ hasText: /^世話$/u })
    .click();
  await dialog.getByLabel("職種の一致条件").selectOption("and");
  await dialog.getByLabel("星彩", { exact: true }).selectOption("yes");
  await apply.click();
  await expect(count).toHaveText("1件");
  await expect(cards.getByText("あり", { exact: true })).toBeVisible();
  await expect(
    cards.getByText("テスト版の参考値", { exact: true }),
  ).toHaveCount(0);
  await expect(cards.getByText("幼体期", { exact: true })).toBeVisible();
  await expect(cards.getByRole("tablist")).toBeHidden();

  const starColor = dialog.getByLabel("星彩", { exact: true });
  await open.click();
  await starColor.selectOption("no");
  await dialog.getByRole("button", { name: "閉じる", exact: true }).click();
  const removeStarColor = applied.getByRole("button", {
    name: "星彩「あり」を解除",
    exact: true,
  });
  await removeStarColor.click();
  await expect(removeStarColor).toBeHidden();
  const cabbage = cards.filter({
    has: page.getByText("No. 12", { exact: true }),
  });
  await cabbage.getByText("基本情報", { exact: true }).click();
  await expect(cabbage.getByText("幼体期", { exact: true })).toBeHidden();
  await open.click();
  await expect(starColor).toHaveValue("no");
  await starColor.selectOption("");
  await dialog.getByLabel("職種の一致条件").selectOption("or");
  await apply.click();
  await expect(cabbage.getByText("幼体期", { exact: true })).toBeVisible();
});

test("職種評価の上限と下限で比較し、基本情報で効率の範囲を読める", async ({
  page,
}) => {
  await page.setViewportSize({ width: 320, height: 844 });
  await page.goto("./?q=イエローアルビ");
  const count = page.getByRole("status");
  await expect(count).toHaveText("1件");

  const open = page.getByRole("button", { name: "絞り込み" });
  await open.click();
  const dialog = page.getByRole("dialog", { name: "絞り込み" });
  const panel = dialog.locator("#kibo-job-ratings");
  await panel.getByText("評価で絞り込む", { exact: true }).click();
  await panel.getByText("手作業", { exact: true }).click();
  const bound = panel.getByLabel("手作業の比較する評価");
  const amount = panel.getByRole("textbox", {
    name: "手作業の評価の数値",
    exact: true,
  });
  await bound.selectOption("min");
  await amount.fill("２１");
  const comparison = panel.getByLabel("手作業の評価の比較条件");
  const clearAmount = panel.getByRole("button", {
    name: "手作業の評価の数値だけを解除",
  });
  for (const width of [320, 375]) {
    await page.setViewportSize({ width, height: 844 });
    await expect(clearAmount).toBeVisible();
    const boundBox = await bound.boundingBox();
    const comparisonBox = await comparison.boundingBox();
    if (!boundBox || !comparisonBox)
      throw new Error("職種の評価欄が表示されていません");
    expect(comparisonBox.y).toBeGreaterThan(boundBox.y);
    expect(comparisonBox.width).toBeCloseTo(boundBox.width, 0);
  }
  const apply = dialog.getByRole("button", { name: "検索", exact: true });
  await apply.click();
  await expect(count).toHaveText("0件");

  await open.click();
  await bound.selectOption("max");
  await apply.click();
  await expect(count).toHaveText("1件");
  const card = kiboCard(page, "イエローアルビ");
  const jobFacts = card.locator(".kibo-job-facts");
  await expect(jobFacts.getByText("評価 20〜45", { exact: true })).toHaveCount(
    3,
  );
  await expect(jobFacts.getByText("+25〜81%", { exact: true })).toHaveCount(2);
  await expect(jobFacts.getByText("+7〜17%", { exact: true })).toBeVisible();
  await page.reload();
  await expect(count).toHaveText("1件");
  await page
    .getByRole("button", { name: "職種「手作業 評価上限 21以上」を解除" })
    .click();
  await expect(page.getByRole("list", { name: "検索条件" })).toBeHidden();
});

test("スマートフォンで同じカードの基本情報と両モードのスキルを確認できる", async ({
  page,
}) => {
  await page.setViewportSize({ width: 320, height: 844 });
  await page.goto("./");
  const search = page.getByRole("searchbox", {
    name: "名前・愛称・図鑑Noで検索",
  });
  await search.fill("キャベッコ");
  const open = page.getByRole("button", { name: "絞り込み" });
  const dialog = page.getByRole("dialog", { name: "絞り込み" });
  const apply = dialog.getByRole("button", { name: "検索" });
  const cards = kiboCard(page, "キャベッコ");
  const card = cards.filter({
    has: page.getByText("No. 12", { exact: true }),
  });
  const growthStage = card.getByText("幼体期", { exact: true });
  const basic = card.locator("summary").filter({ hasText: /^基本情報$/ });
  const skills = card.locator("summary").filter({ hasText: /^スキル$/ });
  const image = card.getByRole("link", {
    name: "キャベッコの詳細",
  });
  const battleName = "キボ戦闘スキル";
  const fightName = "キボファイトスキル";
  const battleTab = card.getByRole("tab", { name: battleName, exact: true });
  const fightTab = card.getByRole("tab", { name: fightName, exact: true });
  const battle = card.getByRole("tabpanel", { name: battleName });
  const fight = card.getByRole("tabpanel", { name: fightName });

  await expect(cards).toHaveCount(2);
  await expect(growthStage).toBeHidden();
  await expect(battleTab).toBeHidden();
  await expect(image).toBeVisible();
  const initialWidth = (await card.boundingBox())?.width;

  await skills.click();
  await expect(battle.getByRole("heading", { name: "マッシュ" })).toBeVisible();
  await fightTab.click();
  await expect(fight.getByRole("heading", { name: "種爆弾" })).toBeVisible();
  await expect(growthStage).toBeHidden();

  await open.click();
  await dialog.getByLabel("タイプ", { exact: true }).selectOption("攻撃");
  await apply.click();
  await expect(growthStage).toBeVisible();
  await expect(battleTab).toBeHidden();

  await open.click();
  await dialog.getByText(battleName, { exact: true }).click();
  const marks = dialog.getByRole("group", { name: "刻印", exact: true });
  await expect(
    marks.getByRole("group", { name: "付与" }).locator("label"),
  ).toHaveText(["火", "風", "地", "木", "氷", "水", "雷", "光", "闇"]);
  await expect(
    marks.getByRole("group", { name: "消費" }).locator("label"),
  ).toHaveText(["火", "風", "地", "木", "氷", "水", "雷", "光", "闇"]);
  const earth = marks.getByRole("checkbox", {
    name: "地の刻印消費",
    exact: true,
  });
  await earth.check();
  await apply.click();
  await expect(page.getByRole("status")).toHaveText("0件");
  await open.click();
  await earth.uncheck();
  const wood = marks.getByRole("checkbox", {
    name: "木の刻印付与",
    exact: true,
  });
  const markIcon = wood.locator("..").locator(".kibo-element");
  await expect(markIcon).toBeVisible();
  const iconStyle = (icon: Locator) =>
    icon.evaluate((node) => {
      const { width, height } = node.getBoundingClientRect();
      const glyph = node.querySelector(".kibo-element-glyph");
      if (!glyph) throw new Error("属性の図柄が見つかりません");
      const { backgroundColor, maskImage } = getComputedStyle(glyph);
      return {
        width,
        height,
        backgroundColor,
        maskImage,
      };
    });
  const markStyle = await iconStyle(markIcon);
  const attributes = dialog.getByRole("group", { name: "属性", exact: true });
  const glyphs = await attributes
    .locator(".kibo-element-glyph")
    .evaluateAll((nodes) =>
      Promise.all(
        nodes.map(async (node) => {
          const source = /^url\("(.*)"\)$/.exec(
            getComputedStyle(node).maskImage,
          )?.[1];
          if (!source) throw new Error("属性画像のURLが見つかりません");
          const image = new Image();
          image.src = source;
          await image.decode();
          return source;
        }),
      ),
    );
  expect(new Set(glyphs).size).toBe(9);
  const elementCheckbox = attributes.getByRole("checkbox", {
    name: "木",
    exact: true,
  });
  expect(
    await iconStyle(elementCheckbox.locator("..").locator(".kibo-element")),
  ).toEqual(markStyle);
  await elementCheckbox.check();
  await wood.check();
  await apply.click();
  await expect(battleTab).toHaveAttribute("aria-selected", "true");
  await expect(fight).toBeHidden();
  const activeMark = page
    .getByRole("list", { name: "検索条件" })
    .getByText("刻印付与", { exact: true })
    .locator("..");
  await expect(activeMark.getByRole("img", { name: "木" })).toBeVisible();
  const activeIcon = activeMark.locator(".kibo-element");
  await expect(activeIcon).toBeVisible();
  expect(await iconStyle(activeIcon)).toEqual(markStyle);
  const cardIcon = card.getByRole("img", { name: "木属性", exact: true });
  expect(await iconStyle(cardIcon)).toEqual(markStyle);
  const cardIconBox = await cardIcon.boundingBox();
  const cardNameBox = await card
    .getByRole("heading", { level: 2 })
    .boundingBox();
  if (!cardIconBox || !cardNameBox)
    throw new Error("カードのアイコンと名前が表示されていません");
  const cardGap = cardIconBox.x - (cardNameBox.x + cardNameBox.width);
  const activeAttribute = page
    .getByRole("button", { name: "属性「木」を解除", exact: true })
    .locator("..");
  expect(await iconStyle(activeAttribute.locator(".kibo-element"))).toEqual(
    markStyle,
  );
  for (const chip of [activeMark, activeAttribute]) {
    const icon = await chip.locator(".kibo-element").boundingBox();
    const label = await chip
      .locator(":scope > span:not(.kibo-element)")
      .boundingBox();
    if (!icon || !label)
      throw new Error("チップのアイコンとラベルが表示されていません");
    expect(icon.height).toBeLessThanOrEqual(label.height);
    expect(icon.x + icon.width).toBeLessThan(label.x);
    expect(label.x - (icon.x + icon.width)).toBeCloseTo(cardGap);
    expect(
      Math.abs(icon.y + icon.height / 2 - label.y - label.height / 2),
    ).toBeLessThanOrEqual(1);
  }

  await open.click();
  await dialog.getByText(fightName, { exact: true }).click();
  await dialog
    .getByRole("checkbox", { name: "配置コスト回復", exact: true })
    .check();
  await apply.click();

  await expect(cards).toHaveCount(2);
  await expectAttributesBesideName(card, ["木"]);
  await expect(image).toBeVisible();
  expect((await card.boundingBox())?.width).toBe(initialWidth);
  for (const value of ["成長段階", "幼体期", "職種", "騎乗", "可", "星彩"]) {
    await expect(card.getByText(value, { exact: true })).toBeVisible();
  }
  await expect(card.getByText(/畑仕事.*世話/)).toBeVisible();
  await expect(card.getByText(/^あり/)).toBeVisible();
  await expect(battleTab).toHaveAttribute("aria-selected", "true");
  await expect(battle.getByRole("heading")).toHaveText([
    "マッシュ",
    "浮遊連弾",
    "キャベッコの突撃",
  ]);
  await expect(
    battle.getByText(/攻撃力の546\.9%分の木属性ダメージ/),
  ).toBeVisible();
  await expect(battle.getByText("Lv.5").first()).toBeVisible();
  await expect(battle.locator("mark")).toHaveText([
    "さらに味方全員に木の刻印を1つ付与する。",
  ]);
  const detail = battle.getByText(/攻撃力の273\.6%分の木属性ダメージ/);
  await expect(detail).toBeHidden();
  await battle.getByText("詳細情報", { exact: true }).first().click();
  await expect(detail).toBeVisible();

  await battleTab.press("ArrowRight");
  await expect(fightTab).toBeFocused();
  await expect(fightTab).toHaveAttribute("aria-selected", "true");
  await expect(battle).toBeHidden();
  await expect(fight.getByRole("heading")).toHaveText([
    "種爆弾",
    "飛刃",
    "エネルギー弾",
    "特性",
  ]);
  await expect(fight.locator("mark")).toHaveText([
    "フィールドにいる時、15秒ごとに配置コストを1回復する。",
  ]);
  await fightTab.press("ArrowLeft");
  await expect(battleTab).toBeFocused();
  await battleTab.press("End");
  await expect(fightTab).toBeFocused();
  await fightTab.press("Home");
  await expect(battleTab).toBeFocused();
  await fightTab.click();

  await basic.click();
  await expect(growthStage).toBeHidden();
  await expect(fight).toBeVisible();
  await search.fill("キャベッ");
  await open.click();
  await apply.click();
  await expect(growthStage).toBeHidden();
  await expect(fightTab).toHaveAttribute("aria-selected", "true");

  await basic.click();
  await skills.click();
  await expect(growthStage).toBeVisible();
  await expect(fight).toBeHidden();

  await page.getByRole("button", { name: "リセット", exact: true }).click();
  await expect(cards).toHaveCount(2);
  await expect(card.getByRole("tablist")).toBeHidden();
});

test("スマートフォンでリーフォの先天因子をレアリティ順に確認できる", async ({
  page,
}) => {
  await page.setViewportSize({ width: 320, height: 844 });
  await page.goto("./");
  await page.getByRole("searchbox").fill("リーフォ");

  const card = kiboCard(page, "リーフォ");
  const innate = card.getByRole("tab", { name: "先天因子", exact: true });
  const panel = card.getByRole("tabpanel", { name: "先天因子", exact: true });
  const names = panel.locator("summary");
  const effect = panel.getByText(
    "戦闘開始後、味方全員の会心率が5%上昇する（効果時間：10秒）。",
    { exact: true },
  );
  await expect(card.locator("details > summary")).toHaveText([
    "入手方法",
    "基本情報",
    "牧場",
    "スキル",
    "因子",
  ]);
  await expect(innate).toBeHidden();

  await card.getByText("因子", { exact: true }).click();
  await expect(innate).toHaveAttribute("aria-selected", "true");
  await expect(card.getByRole("tab")).toHaveText(["先天因子", "輝く因子"]);
  const order = [
    "快活・卓越 レアリティ 5",
    "明朗・卓越 レアリティ 5",
    "快活・優良 レアリティ 4",
    "明朗・優良 レアリティ 4",
    "快活・普通 レアリティ 3",
    "明朗・普通 レアリティ 3",
  ];
  await expect(names).toHaveCount(order.length);
  for (const [index, name] of order.entries()) {
    await expect(names.nth(index)).toHaveAccessibleName(name);
  }
  await expect(effect).toBeHidden();
  await names.first().click();
  await expect(effect).toBeVisible();
});

test("カードごとに輝く因子へ切り替えて、固有の因子や空の一覧を確認できる", async ({
  page,
}) => {
  await page.goto("./");
  const cases = [
    ["モーニャ", ["全能", "奇想天外"]],
    ["ファイエル", ["迅速果断", "焦燥"]],
  ] as const;
  for (const [name, factors] of cases) {
    const card = kiboCard(page, name);
    await card.getByText("因子", { exact: true }).click();
    await expect(
      card.getByRole("tab", { name: "先天因子", exact: true }),
    ).toHaveAttribute("aria-selected", "true");
    await card.getByRole("tab", { name: "輝く因子", exact: true }).click();
    const shiny = card.getByRole("tabpanel", { name: "輝く因子", exact: true });
    for (const factor of factors) {
      await expect(
        shiny.locator("summary").filter({ hasText: `${factor} レアリティ` }),
      ).toBeVisible();
    }
  }

  const card = kiboCard(page, "キクギ");
  await card.getByText("因子", { exact: true }).click();
  await card
    .getByRole("tab", { name: "先天因子", exact: true })
    .press("ArrowRight");
  await expect(
    card.getByRole("tab", { name: "輝く因子", exact: true }),
  ).toBeFocused();
  await expect(
    card
      .getByRole("tabpanel", { name: "輝く因子", exact: true })
      .getByText("輝く因子なし", { exact: true }),
  ).toBeVisible();
  await expect(
    kiboCard(page, "モーニャ").getByRole("tabpanel", {
      name: "輝く因子",
      exact: true,
    }),
  ).toBeVisible();
});

async function openFactorChoices(
  dialog: Locator,
  kind: "先天因子" | "輝く因子",
) {
  const summary = dialog
    .locator("summary")
    .filter({ hasText: new RegExp(`^${kind}`) });
  if (!(await summary.evaluate((label) => label.closest("details")?.open))) {
    await summary.click();
  }
}

test("幅320pxで先天因子の選択位置を保ち、付く最高等級で絞り込める", async ({
  page,
}) => {
  await page.setViewportSize({ width: 320, height: 844 });
  await page.goto("./");
  const initialUrl = page.url();
  const open = page.getByRole("button", { name: "絞り込み" });
  const dialog = page.getByRole("dialog", { name: "絞り込み" });
  const apply = dialog.getByRole("button", { name: "検索", exact: true });
  const simple = dialog.getByRole("button", { name: "質素", exact: true });
  const cheerful = dialog.getByRole("button", { name: "快活", exact: true });
  const lively = dialog.getByRole("button", { name: "明朗", exact: true });
  const gradeTrigger = dialog.getByRole("button", {
    name: "質素の等級を指定",
    exact: true,
  });
  const editor = dialog.getByRole("group", {
    name: "質素の等級設定",
    exact: true,
  });
  const grade = editor.getByRole("combobox", { name: "質素の付く最高等級" });
  const compare = editor.getByRole("group", { name: "比較条件" });
  const equal = compare.getByRole("radio", { name: "一致", exact: true });
  const fia = kiboCard(page, "フィアラーガ");
  const flame = kiboCard(page, "フレイムラーガ");
  const fie = kiboCard(page, "ファイエル");
  const innateNames = (card: Locator) =>
    card
      .getByRole("tabpanel", { name: "先天因子", exact: true })
      .locator("summary");
  const positions = () =>
    Promise.all(
      [simple, cheerful, lively].map((choice) =>
        choice.evaluate((button) => {
          const bounds = button.getBoundingClientRect();
          const group = button.closest("details")?.getBoundingClientRect();
          if (!group)
            throw new Error("先天因子の絞り込み欄が表示されていません");
          return { x: bounds.x - group.x, y: bounds.y - group.y };
        }),
      ),
    );

  await open.click();
  await openFactorChoices(dialog, "先天因子");
  await expect(gradeTrigger).toBeHidden();
  await page.evaluate(() => document.fonts.ready);
  const initialPositions = await positions();
  await simple.click();
  await cheerful.click();
  await expect(simple).toHaveAttribute("aria-pressed", "true");
  await expect(cheerful).toHaveAttribute("aria-pressed", "true");
  await expect(editor).toBeHidden();
  expect(await positions()).toEqual(initialPositions);
  await cheerful.click();
  await expect(cheerful).toHaveAttribute("aria-pressed", "false");
  expect(await positions()).toEqual(initialPositions);

  await dialog.getByRole("button", { name: "質素の効果", exact: true }).hover();
  await expect(page.getByRole("tooltip")).toContainText(
    "エネルギー上限の1.2%回復する",
  );
  await apply.click();
  await expect(innateNames(fie)).toHaveText([
    "質素・卓越 レアリティ 5",
    "質素・優良 レアリティ 4",
    "質素・普通 レアリティ 3",
  ]);

  await open.click();
  await openFactorChoices(dialog, "先天因子");
  await gradeTrigger.click();
  await expect(grade).toHaveValue("");
  await expect(equal).toBeChecked();
  await grade.selectOption({ label: "優良" });
  await expect(equal).toBeChecked();
  await editor.getByRole("button", { name: "閉じる", exact: true }).click();
  await expect(editor).toBeHidden();
  const equalTrigger = dialog.getByRole("button", {
    name: "質素の等級 優良に一致",
    exact: true,
  });
  await expect(equalTrigger).toBeVisible();
  await apply.click();
  await expect(innateNames(flame)).toHaveText(["質素・優良 レアリティ 4"]);
  await expect(fia).toBeHidden();
  await expect(fie).toBeHidden();
  const equalUrl = page.url();

  await open.click();
  await openFactorChoices(dialog, "先天因子");
  await equalTrigger.click();
  await compare.getByText("以下", { exact: true }).click();
  await editor.getByRole("button", { name: "閉じる", exact: true }).click();
  await expect(
    dialog.getByRole("button", { name: "質素の等級 優良以下", exact: true }),
  ).toBeVisible();
  await apply.click();
  await expect(innateNames(fia)).toHaveText(["質素・普通 レアリティ 3"]);
  await expect(innateNames(flame)).toHaveText(["質素・優良 レアリティ 4"]);
  await expect(fie).toBeHidden();

  await page.goBack();
  await expect(page).toHaveURL(equalUrl);
  await page.reload();
  await expect(innateNames(flame)).toHaveText(["質素・優良 レアリティ 4"]);
  await expect(fia).toBeHidden();
  await expect(fie).toBeHidden();
  await open.click();
  await openFactorChoices(dialog, "先天因子");
  await expect(equalTrigger).toBeVisible();
  await dialog.getByRole("button", { name: "閉じる", exact: true }).click();
  await page.getByRole("button", { name: "リセット", exact: true }).click();
  await expect(page).toHaveURL(initialUrl);
  await expect(page.getByRole("list", { name: "検索条件" })).toBeHidden();
  await expect(fie).toBeVisible();
});

test.describe("タッチ操作の因子検索", () => {
  test.use({ hasTouch: true });

  test("同じ種類の因子はOR、先天因子と輝く因子はANDで絞り込める", async ({
    page,
  }) => {
    await page.goto("./");
    const open = page.getByRole("button", { name: "絞り込み" });
    const dialog = page.getByRole("dialog", { name: "絞り込み" });
    const apply = dialog.getByRole("button", { name: "検索", exact: true });
    const leaf = kiboCard(page, "リーフォ");
    const snow = kiboCard(page, "シュネルフ");
    const innateNames = (card: Locator) =>
      card
        .getByRole("tabpanel", { name: "先天因子", exact: true })
        .locator("summary");
    const shinyNames = (card: Locator) =>
      card
        .getByRole("tabpanel", { name: "輝く因子", exact: true })
        .locator("summary");

    await open.tap();
    await openFactorChoices(dialog, "輝く因子");
    const help = dialog.getByRole("button", {
      name: "全能の効果",
      exact: true,
    });
    await help.tap();
    await expect(page.getByRole("tooltip")).toContainText(
      "全属性ダメージが12.5%増加",
    );
    await dialog.getByRole("heading", { name: "絞り込み", exact: true }).tap();
    await expect(page.getByRole("tooltip")).toBeHidden();
    await dialog.getByRole("button", { name: "全能", exact: true }).tap();
    await dialog.getByRole("button", { name: "幸運", exact: true }).tap();
    await apply.tap();
    await expect(shinyNames(leaf)).toHaveText(["幸運 レアリティ 6"]);
    await expect(shinyNames(snow)).toHaveText([
      "全能 レアリティ 6",
      "幸運 レアリティ 6",
    ]);
    await snow.getByRole("tab", { name: "先天因子", exact: true }).tap();
    await expect(innateNames(snow)).toHaveCount(6);

    await open.tap();
    await openFactorChoices(dialog, "先天因子");
    await dialog.getByRole("button", { name: "快活", exact: true }).tap();
    await apply.tap();
    await expect(innateNames(leaf)).toHaveText([
      "快活・卓越 レアリティ 5",
      "快活・優良 レアリティ 4",
      "快活・普通 レアリティ 3",
    ]);
    await expect(snow).toBeHidden();
    await expect(kiboCard(page, "メロウミー")).toBeHidden();

    await open.tap();
    await openFactorChoices(dialog, "先天因子");
    await dialog.getByRole("button", { name: "猛烈", exact: true }).tap();
    await apply.tap();
    await expect(innateNames(snow)).toHaveText([
      "猛烈・卓越 レアリティ 5",
      "猛烈・優良 レアリティ 4",
      "猛烈・普通 レアリティ 3",
    ]);
    await expect(leaf).toBeVisible();
    const name = page.getByRole("searchbox", {
      name: "名前・愛称・図鑑Noで検索",
    });
    await name.fill("リーフォ");
    await expect(page.getByRole("status")).toHaveText("1件");
    await expect(leaf).toBeVisible();
    await expect(snow).toBeHidden();
  });
});

test("キボファイトのHP回復は回復対象で絞り込めて、一致した効果がわかる", async ({
  page,
}) => {
  await page.goto("./");
  await page.getByRole("searchbox").fill("ポポティ");
  const open = page.getByRole("button", { name: "絞り込み" });
  const dialog = page.getByRole("dialog", { name: "絞り込み" });
  const apply = dialog.getByRole("button", { name: "検索" });
  const card = kiboCard(page, "ポポティ");
  const fight = card.getByRole("tabpanel", { name: "キボファイトスキル" });
  await open.click();
  await dialog.getByText("キボファイトスキル", { exact: true }).click();
  const recovery = dialog
    .getByRole("group", { name: "強化", exact: true })
    .getByRole("group", { name: "防御", exact: true });
  await expect(
    dialog.getByRole("checkbox", { name: "HP回復", exact: true }),
  ).toHaveCount(0);
  const ally = recovery.getByRole("checkbox", {
    name: "味方のHP回復",
    exact: true,
  });
  await ally.check();
  await apply.click();
  const applied = page.getByRole("list", { name: "検索条件" });
  await expect(
    applied.getByText("味方のHP回復", { exact: true }),
  ).toBeVisible();
  await expect(fight.getByRole("heading", { name: "胞子拡散" })).toBeVisible();
  await expect(fight.locator("mark").first()).toHaveText(
    "フィールド上の味方キボにHP継続回復効果を付与する。",
  );
  await expectAttributesBesideName(card, ["風", "木"]);
  await open.click();
  await ally.uncheck();
  await recovery
    .getByRole("checkbox", { name: "自身のHP回復", exact: true })
    .check();
  await apply.click();
  await expect(page.getByRole("status")).toHaveText("0件");
});

test("戦闘とファイトで特殊スタックを個別に選び、該当の獲得を強調できる", async ({
  page,
}) => {
  await page.setViewportSize({ width: 1280, height: 900 });
  await page.goto("./");
  await page.getByRole("searchbox").fill("青華の幼狐");
  await page.getByRole("button", { name: "絞り込み" }).click();
  const dialog = page.getByRole("dialog", { name: "絞り込み" });
  for (const [skill, firstStatus] of [
    ["キボ戦闘スキル", "燃焼"],
    ["キボファイトスキル", "着火"],
  ]) {
    const toggle = dialog.getByText(skill, { exact: true });
    await toggle.click();
    const section = dialog
      .locator("details.filter-section")
      .filter({ has: page.getByText(skill, { exact: true }) });
    const stacks = section.getByRole("group", {
      name: "特殊スタック",
      exact: true,
    });
    const effects = section.getByRole("group", {
      name: "弱体・妨害",
      exact: true,
    });
    await expect(
      section.getByRole("checkbox", { name: "スタック獲得", exact: true }),
    ).toHaveCount(0);
    const status = effects
      .getByText(firstStatus, { exact: true })
      .locator("../..");
    await expect(status.locator("label").first()).toHaveText(firstStatus);
    await stacks
      .getByRole("group", { name: "縁", exact: true })
      .getByRole("checkbox", { name: "縁獲得", exact: true })
      .check();
    if (skill === "キボファイトスキル") {
      const wet = await stacks
        .getByRole("group", { name: "湿気", exact: true })
        .boundingBox();
      const gains = await Promise.all(
        ["縁", "くすぶる怒火", "怒火", "蓄風"].map((name) =>
          stacks.getByRole("group", { name, exact: true }).evaluate((group) => {
            const boxes = Array.from(
              group.querySelectorAll("legend, label"),
              (node) => node.getBoundingClientRect(),
            );
            return {
              left: Math.min(...boxes.map(({ left }) => left)),
              right: Math.max(...boxes.map(({ right }) => right)),
              top: Math.min(...boxes.map(({ top }) => top)),
            };
          }),
        ),
      );
      if (!wet) throw new Error("特殊スタックが表示されていません");
      const [firstGain, ...rest] = gains;
      expect(firstGain.top).toBeGreaterThan(wet.y);
      expect(firstGain.left).toBeCloseTo(wet.x);
      let previous = firstGain;
      const gap = rest[0].left - firstGain.right;
      expect(gap).toBeLessThan(24);
      for (const gain of rest) {
        expect(gain.top).toBeCloseTo(firstGain.top);
        expect(gain.left - previous.right).toBeCloseTo(gap);
        previous = gain;
      }
    }
  }
  await dialog.getByRole("button", { name: "検索", exact: true }).click();
  const card = kiboCard(page, "青華の幼狐");
  for (const [skill, match] of [
    ["キボ戦闘スキル", "味方全員に「縁」を3スタック付与する。"],
    [
      "キボファイトスキル",
      "キボ特殊スキルを発動するたびに、味方キボに「縁」を3スタック付与する。",
    ],
  ]) {
    const selected = page.getByRole("button", {
      name: `${skill}「縁獲得」を解除`,
      exact: true,
    });
    await expect(selected).toBeVisible();
    await card.getByRole("tab", { name: skill, exact: true }).click();
    await expect(
      card.getByRole("tabpanel", { name: skill, exact: true }).locator("mark"),
    ).toHaveText(match);
  }
});

test("特性に一致するファイト検索でも全スキルが並び、秒数とエネルギーが揃う", async ({
  page,
}) => {
  await page.goto("./");
  await page
    .getByRole("searchbox", { name: "名前・愛称・図鑑Noで検索" })
    .fill("ホークル");
  await page.getByRole("button", { name: "絞り込み" }).click();
  const dialog = page.getByRole("dialog", { name: "絞り込み" });
  await dialog.getByText("キボファイトスキル", { exact: true }).click();
  await dialog
    .getByText("特殊スキルダメージ上昇", { exact: true })
    .filter({ visible: true })
    .click();
  await dialog.getByRole("button", { name: "検索" }).click();

  const card = kiboCard(page, "ホークル");
  const fight = card.getByRole("tabpanel", { name: "キボファイトスキル" });
  await expect(fight.getByRole("heading")).toHaveText([
    "柔風の飛刃",
    "風弾",
    "風刃",
    "特性",
  ]);
  await expect(
    card.getByRole("tab", { name: "キボファイトスキル" }),
  ).toHaveAttribute("aria-selected", "true");
  await expect(card.getByText("幼体期", { exact: true })).toBeHidden();
  await expect(fight.getByText(/攻撃力の543%/)).toBeVisible();
  await expect(fight.getByText(/最大3回まで累積/)).toBeVisible();
  await expect(fight.locator("mark")).toHaveText([
    "味方キボが特殊スキルを発動した後、このキボの次回の特殊スキルダメージが15%増加する。",
  ]);

  for (const width of [320, 1280]) {
    await page.setViewportSize({ width, height: 860 });
    const measurements = await fight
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
  const applied = page.getByRole("list", { name: "検索条件" });
  const count = page.getByRole("status");
  const apply = dialog.getByRole("button", { name: "検索", exact: true });
  const close = dialog.getByRole("button", { name: "閉じる", exact: true });
  const mode = dialog.getByLabel("キボファイトスキルの一致条件");
  const matching = "特殊スキルダメージ上昇";
  const remaining = ["攻撃力上昇", "味方のHP回復効果上昇"];
  const tags = [matching, ...remaining];
  const checkbox = (name: string) =>
    dialog.getByRole("checkbox", { name, exact: true });
  await page
    .getByRole("searchbox", { name: "名前・愛称・図鑑Noで検索" })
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
  await expect(applied.getByText("AND", { exact: true })).toHaveCount(
    tags.length - 1,
  );

  await open.click();
  await mode.selectOption("or");
  await apply.click();
  await expect(count).toHaveText("1件");
  await expect(
    applied.getByText("キボファイトスキル", { exact: true }),
  ).toBeVisible();
  await expect(applied.getByText("OR", { exact: true })).toHaveCount(
    tags.length - 1,
  );
  for (const tag of tags) {
    await expect(applied.getByText(tag, { exact: true })).toBeVisible();
  }
  const summaries = applied.getByRole("list").locator(":scope > li");
  expect(
    (await summaries.allTextContents()).map((text) => text.trim()),
  ).toEqual([remaining[0], `OR${matching}`, `OR${remaining[1]}`]);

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
  await expect(mode).toHaveValue("and");
  await close.click();
  await expect(count).toHaveText("0件");

  await page.getByRole("button", { name: "リセット", exact: true }).click();
  await expect(applied).toBeHidden();
  await expect(count).toHaveText("1件");
});

test("湿気解除でメイルジャークを絞り込み、追加ダメージの発動条件を読める", async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("./");
  await page.getByRole("searchbox").fill("メイルジャーク");
  await page.getByRole("button", { name: "絞り込み" }).click();
  const dialog = page.getByRole("dialog", { name: "絞り込み" });
  await dialog.getByText("キボファイトスキル", { exact: true }).click();
  const other = dialog
    .getByRole("group", { name: "その他", exact: true })
    .filter({
      has: page.getByRole("checkbox", { name: "天候変化", exact: true }),
    });
  const wet = dialog
    .getByRole("group", { name: "特殊スタック", exact: true })
    .getByRole("group", { name: "湿気", exact: true });
  await expect(
    other.getByRole("group", { name: "湿気", exact: true }),
  ).toHaveCount(0);
  await expect(
    other.getByRole("checkbox", { name: "天候変化", exact: true }),
  ).toBeVisible();
  await expect(wet.locator("label")).toHaveText(["付与", "消費", "解除"]);
  await wet.getByRole("checkbox", { name: "湿気解除", exact: true }).check();
  await dialog.getByRole("button", { name: "検索" }).click();

  const fight = kiboCard(page, "メイルジャーク").getByRole("tabpanel", {
    name: "キボファイトスキル",
  });
  await expect(fight.getByRole("heading")).toHaveText([
    "メイルジャークの潜行",
    "水弾",
    "爆裂火球",
    "特性",
  ]);
  await expect(fight.getByText(/524%/)).toBeVisible();
  const match = fight.locator("mark");
  await expect(match).toHaveText(
    "さらに一定時間、自身が敵にダメージを与えた時、敵に「湿気」が付与されている場合、その効果を解除し、追加で攻撃力70%分の水属性ダメージを与える。",
  );
  await match
    .getByRole("button", { name: "湿気", exact: true })
    .first()
    .hover();
  await expect(page.getByRole("tooltip")).toHaveText(
    "水属性の汎用効果。一部のキボはこの効果を利用して、より強力な効果を発動できる。",
  );
});

test("ビリバーのキボファイト特性をゲームの日本語表記で読める", async ({
  page,
}) => {
  await page.goto("./");
  await page.getByRole("searchbox").fill("ビリバー");
  await page.getByRole("button", { name: "絞り込み" }).click();
  const dialog = page.getByRole("dialog", { name: "絞り込み" });
  await dialog.getByText("キボファイトスキル", { exact: true }).click();
  await dialog
    .getByRole("checkbox", { name: "湿気消費", exact: true })
    .filter({ visible: true })
    .check();
  await dialog.getByRole("button", { name: "検索" }).click();

  const fight = kiboCard(page, "ビリバー").getByRole("tabpanel", {
    name: "キボファイトスキル",
  });
  const trait = fight.getByRole("listitem").filter({
    has: page.getByRole("heading", { name: "特性", exact: true }),
  });
  const activation =
    "敵にダメージを与えた時、自身が「湿気」状態なら、「湿気」を消費し、自身の位置に徐々に広がる水の輪を1つ発生させる。";
  await expect(trait.locator("mark")).toHaveText(activation);
  await expect(
    trait.locator("mark").getByRole("button", { name: "湿気", exact: true }),
  ).toHaveCount(2);
  await expect(trait.locator("p").filter({ hasText: activation })).toHaveText(
    [
      activation,
      "水の輪が敵に命中すると、攻撃力の120%分の水属性ダメージを与える。",
      "味方キボに命中すると、このキボの攻撃力の60%分のHPを回復し、自身への回復量は2倍になる。",
      "この効果は4秒ごとに最大1回まで発動できる。",
      "\n「湿気」：水属性の汎用効果。一部のキボはこの効果を利用して、より強力な効果を発動できる。",
    ].join(""),
  );
});

test("特性の用語は引用内で完全一致し、選択してコピーできる", async ({
  context,
  page,
}) => {
  await context.grantPermissions(["clipboard-read", "clipboard-write"]);
  await page.goto("./?q=ドラグブレイズ");
  const card = kiboCard(page, "ドラグブレイズ");
  await card.getByText("スキル", { exact: true }).click();
  await card.getByRole("tab", { name: "キボファイトスキル" }).click();
  const description = card.locator("p").filter({ hasText: "くすぶる怒火" });
  const term = description.getByRole("button", { name: "怒火", exact: true });
  await expect(term).toHaveCount(1);
  expect(
    await term.evaluate((button) => button.previousSibling?.textContent),
  ).toMatch(/同じスタック数の「$/u);
  await term.focus();
  await page.keyboard.press("Enter");
  await expect(page.getByRole("tooltip")).toHaveText(
    "1スタックにつきHP上限が1.5%上昇する。",
  );
  await page.keyboard.press("Escape");

  await description.evaluate((paragraph) => {
    window.getSelection()?.selectAllChildren(paragraph);
  });
  await page.keyboard.press("Control+c");
  const copied = await page.evaluate(() => navigator.clipboard.readText());
  expect(copied).toBe(await description.textContent());
});

async function findFifiWeather(page: Page) {
  await page.goto("./");
  await page
    .getByRole("searchbox", { name: "名前・愛称・図鑑Noで検索" })
    .fill("フィフィ");
  await page.getByRole("button", { name: "絞り込み" }).click();
  const dialog = page.getByRole("dialog", { name: "絞り込み" });
  await dialog.getByText("キボファイトスキル", { exact: true }).click();
  await dialog
    .getByText("天候変化", { exact: true })
    .filter({ visible: true })
    .click();
  await dialog.getByRole("button", { name: "検索" }).click();
}

test("烈陽の効果をホバーとキーボードで確認できる", async ({ page }) => {
  await findFifiWeather(page);
  const term = page.getByRole("button", { name: "烈陽", exact: true });
  const tooltip = page.getByRole("tooltip");
  await expect(tooltip).toBeHidden();
  await term.hover();
  await expect(tooltip).toHaveText(
    "フィールド上の火属性キボ全体が与える火属性ダメージが30%増加する。同時に、フィールド上の非火属性キボ全体は毎秒、自身のHP上限1%分の火属性ダメージを受ける。",
  );
  await expect(tooltip).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(tooltip).toBeHidden();
  await term.focus();
  await expect(tooltip).toBeVisible();
});

test("同名の別個体ごとに進化レベルを表示し、進化しないキボでは省く", async ({
  page,
}) => {
  await page.goto("./");
  const search = page.getByRole("searchbox", {
    name: "名前・愛称・図鑑Noで検索",
  });
  await search.fill("キャベッコ");
  for (const [number, level] of [
    ["12", 40],
    ["12A", 30],
  ] as const) {
    const card = kiboCard(page, "キャベッコ").filter({
      has: page.getByText(`No. ${number}`, { exact: true }),
    });
    await card.getByText("基本情報", { exact: true }).click();
    await expect(
      card.getByRole("heading", { name: "進化ルート" }),
    ).toBeVisible();
    await expect(card.getByText(`Lv. ${level}で進化`)).toBeVisible();
  }

  await search.fill("ドゥル");
  const singleStage = kiboCard(page, "ドゥル");
  await singleStage.getByText("基本情報", { exact: true }).click();
  await expect(singleStage.getByText("進化ルート")).toHaveCount(0);
});

test("スマートフォンで基本情報の末尾に進化ルート全段階と条件を表示する", async ({
  page,
}) => {
  await page.setViewportSize({ width: 320, height: 844 });
  await page.goto("./");
  await page.getByRole("searchbox").fill("モルフォーレ");
  const card = kiboCard(page, "モルフォーレ");
  await card.getByText("基本情報", { exact: true }).click();
  const route = card.locator(".kibo-evolution").getByRole("list");
  const stages = route.getByRole("listitem");
  await expect(stages).toHaveText([
    "ハルウ",
    "ハルシィLv. 30で進化",
    "ハルシヨンLv. 45で進化",
    "モルフォーレLv. 60で「蝶変の鏡」を使って進化",
  ]);
  await expect(stages.last()).toHaveAttribute("aria-current", "true");
  const pictures = route.locator("img");
  await expect(pictures).toHaveCount(4);
  for (const picture of await pictures.all()) {
    await expect
      .poll(() => picture.evaluate((img: HTMLImageElement) => img.naturalWidth))
      .toBeGreaterThan(0);
  }
  const factsBottom = await card
    .getByText("星彩", { exact: true })
    .evaluate((label) => label.getBoundingClientRect().bottom);
  const bounds = await route.boundingBox();
  expect(bounds?.y).toBeGreaterThan(factsBottom);
  expect((bounds?.x ?? 0) + (bounds?.width ?? 0)).toBeLessThanOrEqual(320);
});

test.describe("タッチ操作", () => {
  test.use({ hasTouch: true, viewport: { width: 320, height: 800 } });

  test("スマホの検索欄は虫眼鏡から入力でき、長いキボ名が収まる", async ({
    page,
  }) => {
    await page.goto("./");

    const field = page.getByRole("search");
    const search = field.getByRole("searchbox", {
      name: "名前・愛称・図鑑Noで検索",
    });
    await field.locator("label svg").tap();
    await expect(search).toBeFocused();

    const name = "滅びゆく光のスターミィ";
    await search.fill(name);
    await expect(kiboCard(page, name)).toBeVisible();
    await expect(page.getByRole("status")).toHaveText("1件");
    const clear = field.getByRole("button", { name: "検索をクリア" });
    await expect(clear).toBeVisible();
    await page.getByRole("heading", { level: 1 }).tap();
    await expect(search).not.toBeFocused();
    const [fieldBox, clearBox] = await Promise.all([
      field.boundingBox(),
      clear.boundingBox(),
    ]);
    if (!fieldBox || !clearBox) throw new Error("検索欄が表示されていません");
    await field.tap({
      position: { x: clearBox.x + clearBox.width / 2 - fieldBox.x, y: 3 },
    });
    await expect(search).toBeFocused();
    await expect(search).toHaveValue(name);
    const fits = await search.evaluate(async (input: HTMLInputElement) => {
      await document.fonts.ready;
      const style = getComputedStyle(input);
      const context = document.createElement("canvas").getContext("2d");
      if (!context) throw new Error("検索文字列の幅を計測できません");
      context.font = style.font;
      const available =
        input.clientWidth -
        Number.parseFloat(style.paddingLeft) -
        Number.parseFloat(style.paddingRight);
      return context.measureText(input.value).width <= available;
    });
    expect(fits).toBe(true);
  });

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

test("最大Lvのダメージを絞り込み、一致した数値とURLを共有できる", async ({
  page,
}) => {
  await page.goto("./");
  await page.getByRole("searchbox").fill("ニートミット");
  const open = page.getByRole("button", { name: "絞り込み" });
  const dialog = page.getByRole("dialog", { name: "絞り込み" });
  const search = dialog.getByRole("button", { name: "検索", exact: true });
  const catalog = dialog.getByRole("button", { name: "数値で絞り込む" });
  const damage = dialog
    .locator("summary")
    .getByText("ダメージ", { exact: true })
    .filter({ visible: true });
  const amount = dialog.getByRole("textbox", { name: "ダメージの数値" });
  const comparison = dialog.getByRole("combobox", {
    name: "ダメージの比較条件",
  });
  const applied = page.getByRole("list", { name: "検索条件" });

  await open.click();
  await dialog.getByText("キボ戦闘スキル", { exact: true }).click();
  await expect(catalog).toHaveAttribute("aria-expanded", "false");
  await expect(dialog.getByRole("searchbox")).toHaveCount(0);
  await dialog.getByRole("checkbox", { name: "ダメージ", exact: true }).check();
  await dialog
    .getByRole("combobox", { name: "キボ戦闘スキルの一致条件" })
    .selectOption("or");
  await catalog.click();
  await damage.click();
  await amount.fill("１０００");
  await search.click();

  await expect(page.getByRole("status")).toHaveText("1件");
  await expect(applied).toContainText("ダメージ（攻撃力比） 1,000%以上");
  const skill = kiboCard(page, "ニートミット")
    .getByRole("tabpanel", { name: "キボ戦闘スキル" })
    .getByRole("listitem")
    .filter({
      has: page.getByRole("heading", { name: "暗影の鎌", exact: true }),
    });
  await expect(skill.locator("mark")).toHaveText(["1027.5%"]);

  const shared = page.url();
  await page.reload();
  await expect(applied).toContainText("1,000%以上");
  await expect(skill.locator("mark")).toHaveText(["1027.5%"]);
  expect(page.url()).toBe(shared);

  await open.click();
  await dialog.getByText("キボ戦闘スキル", { exact: true }).click();
  await catalog.click();
  await damage.click();
  await expect(amount).toHaveValue("1000");
  await amount.fill("924.8");
  await comparison.selectOption("一致");
  await search.click();
  await expect(page.getByRole("status")).toHaveText("0件");

  await page.goBack();
  await expect(skill.locator("mark")).toHaveText(["1027.5%"]);
  await open.click();
  await amount.fill("900");
  await page.keyboard.press("Escape");
  await applied.getByRole("button", { name: /ダメージ.*を解除/ }).click();
  await expect(applied).toBeHidden();
  await expect(page.getByRole("status")).toHaveText("1件");
  await open.click();
  await expect(amount).toHaveValue("900");
});

test.describe("タッチ操作のスキル数値検索", () => {
  test.use({ hasTouch: true });

  test("比較レベルをタップで確認し、光の刻印の付与数で絞り込める", async ({
    page,
  }) => {
    await page.setViewportSize({ width: 320, height: 720 });
    await page.goto("./");
    await page.getByRole("button", { name: "絞り込み" }).tap();
    const dialog = page.getByRole("dialog", { name: "絞り込み" });
    const help = dialog.getByRole("button", {
      name: "キボ戦闘スキルの比較レベルの説明",
    });
    const tooltip = dialog.getByRole("tooltip");
    await dialog.getByText("キボ戦闘スキル", { exact: true }).tap();
    await expect(help).toHaveAccessibleDescription(
      "最大Lvの記載値で比較します。",
    );
    await help.tap();
    await expect(tooltip).toBeVisible();
    await help.tap();
    await expect(tooltip).toHaveCount(0);

    const catalog = dialog.getByRole("button", { name: "数値で絞り込む" });
    await catalog.tap();
    await dialog
      .locator("summary")
      .getByText("刻印付与", { exact: true })
      .tap();
    await dialog
      .getByRole("combobox", { name: "刻印の属性" })
      .selectOption("光の刻印付与");
    const amount = dialog.getByRole("textbox", { name: "刻印付与の数値" });
    await amount.fill("2.5");
    await catalog.tap();
    const search = dialog.getByRole("button", { name: "検索", exact: true });
    await search.tap();
    await expect(amount).toBeFocused();
    await expect(
      dialog.getByText("0以上の整数を入力してください。"),
    ).toBeVisible();
    await amount.fill("2");
    await dialog
      .getByRole("combobox", { name: "刻印付与の比較条件" })
      .selectOption("一致");
    await search.tap();

    await expect(page.getByRole("status")).toHaveText("1件");
    await expect(kiboCard(page, "モフリーネ").locator("mark")).toHaveText([
      "2つ",
    ]);
  });
});
