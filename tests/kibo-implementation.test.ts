import assert from "node:assert/strict";
import test from "node:test";
import { parseImplementedKibos } from "../scripts/kibo-implementation.ts";

test("正式版の入手ガイドから通常個体と別の姿の図鑑番号を読み取る", () => {
  const entries = parseImplementedKibos({
    code: 0,
    data: [
      { page: 1, part: "注意事项" },
      { page: 4, part: "011，糖啾啾" },
      { page: 5, part: "012-013，苗鸡/菜鸡" },
      { page: 6, part: "012A-013A，苗鸡/菜鸡" },
      { page: 40, part: "083B，乌尔·狼神降临" },
    ],
  });
  assert.deepEqual(
    [...entries],
    [
      ["011A", "https://www.bilibili.com/video/BV1UT14zHEt7/?p=4"],
      ["012", "https://www.bilibili.com/video/BV1UT14zHEt7/?p=5"],
      ["013", "https://www.bilibili.com/video/BV1UT14zHEt7/?p=5"],
      ["012A", "https://www.bilibili.com/video/BV1UT14zHEt7/?p=6"],
      ["013A", "https://www.bilibili.com/video/BV1UT14zHEt7/?p=6"],
      ["083B", "https://www.bilibili.com/video/BV1UT14zHEt7/?p=40"],
    ],
  );
});

test("範囲の末尾で別の姿に切り替わる目次を受け付けない", () => {
  assert.throws(
    () =>
      parseImplementedKibos({
        code: 0,
        data: [{ page: 6, part: "012-013A，苗鸡/菜鸡" }],
      }),
    /図鑑番号が不正/u,
  );
});
