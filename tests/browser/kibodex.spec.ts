import { expect, type Locator, type Page, test } from "@playwright/test";

async function expectKiboHeader(
  kibo: Locator,
  attributes: string[],
  type: string,
  number: string,
) {
  const heading = kibo.getByRole("heading", { level: 2 });
  await expect(heading).toBeVisible();
  const name = await heading.boundingBox();
  if (!name) throw new Error("キボ名が表示されていません");
  let right = name.x + name.width;
  const metadata = [
    ...attributes.map((attribute) =>
      kibo.getByRole("img", { name: `${attribute}属性`, exact: true }),
    ),
    kibo.getByText(new RegExp(`^(?:タイプ )?${type}$`)),
    kibo.getByText(`No. ${number}`, { exact: true }),
  ];
  for (const item of metadata) {
    await expect(item).toBeVisible();
    const box = await item.boundingBox();
    if (!box) throw new Error("キボの属性・タイプ・番号が表示されていません");
    expect(box.x).toBeGreaterThanOrEqual(right);
    expect(box.y + box.height / 2).toBeGreaterThan(name.y);
    expect(box.y + box.height / 2).toBeLessThan(name.y + name.height);
    right = box.x + box.width;
  }
  const portrait = kibo.getByRole("link", { name: /の画像を出典で見る$/ });
  await expect(portrait).toBeVisible();
  const image = await portrait.boundingBox();
  if (!image) throw new Error("画像の出典リンクが表示されていません");
  expect(image.y).toBeGreaterThanOrEqual(name.y + name.height);
}

test("名前検索・クリアができ、カードの基本情報とスキルを開いた状態を保つ", async ({
  page,
}) => {
  const downloaded = page.waitForResponse("**/kibo.sqlite");
  await page.goto("./");
  expect((await downloaded).ok()).toBe(true);

  const search = page.getByRole("searchbox", { name: "キボの名前で検索" });
  const momo = page.getByRole("listitem").filter({
    has: page.getByRole("heading", { name: "モーモ", exact: true }),
  });
  await expectKiboHeader(momo, ["火"], "攻撃", "4");
  const portrait = momo.getByRole("link", { name: "モーモの画像を出典で見る" });
  await expect(portrait).toHaveAttribute(
    "href",
    "https://game8.jp/azurpromilia/847789",
  );
  const basic = momo.locator("details.kibo-basic");
  const skills = momo.locator("details.kibo-skills");
  await expect(basic).toHaveJSProperty("open", false);
  await expect(skills).toHaveJSProperty("open", false);

  await expect(page.getByText("No. 4", { exact: true })).toHaveCount(1);
  await search.fill("焰哞哞");
  await expect(page.getByRole("listitem")).toHaveCount(1);
  await expect(momo).toBeVisible();
  await basic.getByText("基本情報", { exact: true }).click();
  await expect(basic.getByText("幼体期", { exact: true })).toBeVisible();
  await expect(momo.getByText("焰哞哞", { exact: true })).toHaveCount(0);
  await skills.getByText("スキル", { exact: true }).click();
  await expect(basic.getByText("幼体期", { exact: true })).toBeVisible();
  const fight = skills.getByRole("tab", { name: "キボファイトスキル" });
  await fight.click();
  await expect(fight).toHaveAttribute("aria-selected", "true");

  await search.fill("糖啾");
  const silhouette = page.getByRole("listitem").filter({
    has: page.getByRole("heading", { name: "糖啾啾?", exact: true }),
  });
  await expect(silhouette.getByRole("heading")).toHaveAttribute(
    "lang",
    "zh-CN",
  );
  await expectKiboHeader(silhouette, ["火"], "攻撃", "11A");
  await expect(silhouette.locator(".kibo-silhouette")).toBeVisible();
  await expect(silhouette.locator("img").filter({ visible: true })).toHaveCount(
    0,
  );
  await expect(
    silhouette.getByRole("link", { name: "糖啾啾?の画像を出典で見る" }),
  ).toHaveAttribute("href", "https://promilia.wiki/pet/500748");
  await silhouette.getByText("基本情報", { exact: true }).click();
  await expect(silhouette.getByText("成熟期", { exact: true })).toBeVisible();
  await expect(silhouette.getByText("スキル", { exact: true })).toBeVisible();

  await search.fill("しゅね");
  await expect(page.getByRole("listitem")).toHaveCount(1);
  await expect(page.getByRole("heading", { name: "シュネルフ" })).toBeVisible();

  await search.fill("該当しないキボの名前");
  await expect(page.getByText("該当するキボはいません")).toBeVisible();
  await page.getByRole("button", { name: "検索をクリア" }).click();
  await expect(search).toBeFocused();
  await expect(search).toHaveValue("");
  await expect(momo).toBeVisible();
  await expect(basic).toHaveJSProperty("open", true);
  await expect(skills).toHaveJSProperty("open", true);
  await expect(fight).toHaveAttribute("aria-selected", "true");
  await expect(
    skills.getByRole("heading", { name: "ファイアボール" }),
  ).toBeVisible();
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
  const results = page.getByRole("region", { name: "キボ一覧" });
  const card = results.getByRole("listitem").filter({
    has: page.getByRole("heading", {
      level: 2,
      name: "キャベッコ",
      exact: true,
    }),
  });
  const basic = card.locator("details.kibo-basic");
  await expect(card.locator("details.kibo-skills")).toHaveJSProperty(
    "open",
    false,
  );
  for (const label of ["成長段階", "職種", "騎乗可否", "星彩"]) {
    await expect(basic.getByText(label, { exact: true })).toBeVisible();
  }
  for (const value of ["幼体期", "畑仕事・世話", "可"]) {
    await expect(basic.getByText(value, { exact: true })).toBeVisible();
  }
  await expect(basic.locator("small")).toHaveText("テスト版");
  await expect(basic.locator("small").locator("..")).toHaveText(
    /あり\s*テスト版/,
  );
  await expect(page.getByText("星彩にテスト版の参考値を含む")).toBeHidden();

  const starColor = dialog.getByLabel("星彩", { exact: true });
  await open.click();
  await starColor.selectOption("no");
  await dialog.getByRole("button", { name: "閉じる", exact: true }).click();
  await applied
    .getByRole("button", { name: "星彩「あり」を解除", exact: true })
    .click();
  await expect(basic.locator("small")).toBeVisible();
  await open.click();
  await expect(starColor).toHaveValue("no");
});

test("スマートフォンで基本条件とスキル効果を併用し、タブとレベル別効果を確認できる", async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("./");
  const search = page.getByRole("searchbox", { name: "キボの名前で検索" });
  await search.fill("キャベッコ");
  const open = page.getByRole("button", { name: "絞り込み" });
  const dialog = page.getByRole("dialog", { name: "絞り込み" });
  const results = page.getByRole("region", { name: "キボ一覧" });
  const cards = results.getByRole("listitem").filter({
    has: page.getByRole("heading", {
      level: 2,
      name: "キャベッコ",
      exact: true,
    }),
  });
  const card = cards.filter({ has: page.getByText("No. 12", { exact: true }) });
  const basic = card.locator("details.kibo-basic");
  const skills = card.locator("details.kibo-skills");
  const battle = skills.getByRole("tab", { name: "キボ戦闘スキル" });
  const fight = skills.getByRole("tab", { name: "キボファイトスキル" });
  const panel = skills.getByRole("tabpanel");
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
  await expect(basic).toHaveJSProperty("open", false);
  await expect(skills).toHaveJSProperty("open", true);
  await expect(battle).toHaveAttribute("aria-selected", "true");
  await expect(fight).toHaveAttribute("aria-selected", "false");
  await expect(cards).toHaveCount(2);
  await expect(panel.getByRole("heading", { level: 3 })).toHaveText([
    "マッシュ",
    "浮遊連弾",
    "キャベッコの突撃",
  ]);
  await open.click();
  await dialog.getByText("キボファイトスキル", { exact: true }).click();
  await dialog.getByText("配置コスト回復", { exact: true }).click();
  await dialog.getByLabel("成長段階", { exact: true }).selectOption("幼体期");
  await dialog.getByRole("button", { name: "適用" }).click();

  await expect(basic.getByText("幼体期", { exact: true })).toBeVisible();
  await expect(battle).toHaveAttribute("aria-selected", "true");
  for (const tab of [battle, fight]) {
    await expect(tab).toHaveAccessibleDescription("検索条件に一致");
    await expect(tab.locator("svg")).toBeVisible();
  }
  await expect(panel).toHaveCount(1);
  await expectKiboHeader(card, ["木"], "攻撃", "12");
  await expect(results.getByText("No. 12A", { exact: true })).toBeVisible();
  await expect(panel.getByText(/木属性.*546\.9%/)).toBeVisible();
  await expect(panel.getByText("Lv.5").first()).toBeVisible();
  await expect(
    panel
      .locator("mark")
      .filter({ hasText: "味方全体に木の刻印を1枚付与" })
      .first(),
  ).toBeVisible();
  const detail = skills.getByText(/木属性.*273\.6%/).first();
  await expect(detail).toBeHidden();
  await panel.getByText("詳細情報", { exact: true }).first().click();
  await expect(detail).toBeVisible();

  await battle.press("ArrowRight");
  await expect(fight).toBeFocused();
  await expect(fight).toHaveAttribute("aria-selected", "true");
  await expect(panel.getByRole("heading", { level: 3 })).toHaveText([
    "種爆弾",
    "飛刃",
    "エネルギー弾",
    "特性",
  ]);
  await expect(panel.locator("mark")).toContainText("配置コストを1回復");
  await expect(detail).toBeHidden();
  await expect(
    cards.last().getByRole("tab", { name: "キボ戦闘スキル" }),
  ).toHaveAttribute("aria-selected", "true");

  await fight.press("Home");
  await expect(battle).toBeFocused();
  await expect(detail).toBeVisible();
  await battle.press("End");
  await expect(fight).toBeFocused();
  await expect(fight).toHaveAttribute("aria-selected", "true");
  await fight.press("ArrowLeft");
  await expect(battle).toBeFocused();
  await expect(battle).toHaveAttribute("aria-selected", "true");

  await page.getByRole("button", { name: "リセット", exact: true }).click();
  await expect(cards).toHaveCount(2);
  await expect(basic).toHaveJSProperty("open", false);
  await expect(skills).toHaveJSProperty("open", false);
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
  await expectKiboHeader(
    results.getByRole("listitem").filter({
      has: page.getByRole("heading", {
        level: 2,
        name: "ポポティ",
        exact: true,
      }),
    }),
    ["風", "木"],
    "回復",
    "76",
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
  const panel = results.getByRole("tabpanel");
  await expect(panel.getByRole("heading", { level: 3 })).toHaveText([
    "柔風の飛刃",
    "風弾",
    "風刃",
    "特性",
  ]);
  await expect(
    results.getByRole("tab", { name: "キボファイトスキル" }),
  ).toHaveAttribute("aria-selected", "true");
  await expect(
    results.getByRole("tab", { name: "キボ戦闘スキル" }),
  ).toHaveAttribute("aria-selected", "false");
  await expect(results.getByText(/攻撃力の543%/)).toBeVisible();
  await expect(results.getByText(/最大3回まで累積/)).toBeVisible();
  await expect(panel.locator("mark")).toHaveText([
    /特殊スキルダメージが15%上昇/,
  ]);

  for (const width of [320, 1280]) {
    await page.setViewportSize({ width, height: 860 });
    const tabs = results.getByRole("tablist");
    expect(
      await tabs.evaluate((list) => list.scrollWidth - list.clientWidth),
    ).toBeLessThanOrEqual(0);
    const measurements = await panel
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

test("湿気解除でメイルジャークを絞り込み、追加ダメージの発動条件を読める", async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("./");
  await page.getByRole("searchbox").fill("メイルジャーク");
  await page.getByRole("button", { name: "絞り込み" }).click();
  const dialog = page.getByRole("dialog", { name: "絞り込み" });
  await dialog.getByText("キボファイトスキル", { exact: true }).click();
  const wet = dialog.getByRole("group", { name: "湿気", exact: true });
  await expect(wet.locator("label")).toHaveText(["付与", "消費", "解除"]);
  await wet.getByRole("checkbox", { name: "湿気解除", exact: true }).check();
  await dialog.getByRole("button", { name: "適用" }).click();

  const results = page.getByRole("region", { name: "キボ一覧" });
  const panel = results.getByRole("tabpanel");
  await expect(panel.getByRole("heading", { level: 3 })).toHaveText([
    "メイルジャークの潜行",
    "水弾",
    "爆裂火球",
    "特性",
  ]);
  await expect(results.getByText(/524%/)).toBeVisible();
  const match = panel.locator("mark");
  await expect(match).toContainText(/(?:一定時間|しばらく).*湿気.*解除.*70%/);
  await expect(results.getByText(/条件(?:成立|達成)時/)).toHaveCount(0);
  await match
    .getByRole("button", { name: "湿気", exact: true })
    .first()
    .hover();
  await expect(results.getByRole("tooltip")).toContainText("水属性");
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
  await expect(tooltip).toBeInViewport({ ratio: 1 });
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
