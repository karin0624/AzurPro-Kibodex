import assert from "node:assert/strict";
import { test } from "node:test";
import { matchesKiboName } from "../src/lib/kibo.ts";

test("名前の一部と一致するキボを検索できる", () => {
  assert.equal(matchesKiboName("シュネルフ", "ネル"), true);
  assert.equal(matchesKiboName("モーモ", "ネル"), false);
});

test("ひらがな・半角カタカナ・入力前後の空白を含めて検索できる", () => {
  assert.equal(matchesKiboName("シュネルフ", " しゅね "), true);
  assert.equal(matchesKiboName("シュネルフ", "ｼｭﾈ"), true);
});

test("検索欄が空なら名前で絞り込まない", () => {
  assert.equal(matchesKiboName("モーモ", ""), true);
  assert.equal(matchesKiboName("シュネルフ", "　"), true);
});
