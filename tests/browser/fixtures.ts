import { test as base, expect } from "@playwright/test";

export { expect };

export const test = base.extend({
  context: async ({ baseURL, context }, use) => {
    if (!baseURL) throw new Error("テスト対象のURLが設定されていません");
    const origin = new URL(baseURL).origin;
    const isExternal = (url: URL) =>
      /^https?:$/u.test(url.protocol) && url.origin !== origin;
    const unexpected = new Set<string>();
    context.on("request", (request) => {
      if (request.redirectedFrom() && isExternal(new URL(request.url())))
        unexpected.add(request.url());
    });
    await context.route(isExternal, (route) => {
      unexpected.add(route.request().url());
      return route.abort();
    });
    await use(context);
    expect([...unexpected], "想定していない外部へのリクエスト").toEqual([]);
  },
});
