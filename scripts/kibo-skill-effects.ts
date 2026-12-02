import type { KiboSkillEffect } from "../src/lib/kibo-search.ts";
import { skillPassages } from "./kibo-skill-keywords.ts";

type Category = KiboSkillEffect["category"];

const actions: [Category, string, RegExp][] = [
  [
    "攻撃",
    "ダメージ",
    /(?:属性|EX|分の)ダメージ(?:を(?:[^、。]*?)与え|に変わる)/u,
  ],
  ["攻撃", "体勢ゲージダメージ", /体勢ゲージに[^。]*ダメージ/u],
  ["回復", "配置コスト回復", /配置コストを[^、。]*(?:回復|獲得)/u],
  [
    "回復",
    "エネルギー回復",
    /エネルギー(?:を[^、。]*回復|継続回復効果を付与)/u,
  ],
  ["強化", "シールド付与", /シールドを[^、。]*(?:付与|獲得|展開)/u],
  ["強化", "防御貫通上昇", /防御貫通[\d.]+%が付与/u],
  ["弱体・妨害", "凍結", /を凍結させ/u],
  ["弱体・妨害", "引き寄せ", /引き寄せ/u],
  ["弱体・妨害", "挑発", /挑発/u],
  ["弱体・妨害", "ノックバック", /ノックバック/u],
  ["その他", "自傷", /このキボのHP上限の[^、。]*分のダメージを受ける/u],
  ["その他", "天候変化", /天候を「[^」]+」に(?:する|変え)/u],
  ["特殊スタック", "湿気消費", /「湿気」を消費/u],
  ["特殊スタック", "湿気解除", /「湿気」[^。]*解除/u],
];

const statNames: [string, string][] = [
  [
    "特殊スキルダメージ上昇",
    "特殊スキル(?:の|による|で与える)?与?ダメージ|このスキルのダメージ",
  ],
  ["被ダメージ", "被ダメージ|受ける(?:非?[火風地木氷水雷光闇無]属性)?ダメージ"],
  [
    "与ダメージ上昇",
    "与ダメージ|与えるダメージ|[火風地木氷水雷光闇無]属性ダメージ",
  ],
  ["最大HP", "最大HP|HP上限"],
  ["HP回復効果上昇", "(?:被|受ける)?回復効果"],
  ["ブレイク効率", "(?<!被)ブレイク効率"],
  ...[
    "攻撃力",
    "防御力",
    "移動速度",
    "会心率",
    "会心ダメージ",
    "防御貫通",
    "シールド効果",
    "エネルギー回復効率",
    "エネルギー回復量",
  ].map((name): [string, string] => [name, name]),
];

const statPattern = statNames.map(([, pattern]) => pattern).join("|");
const statTags = statNames.map(([tag, pattern]) => ({
  tag,
  pattern: new RegExp(`^(?:${pattern})$`, "u"),
}));
const statWords = new RegExp(statPattern, "gu");
const amount = String.raw`(?:[\d.]+%?|\{\d+\})`;
const statChange = new RegExp(
  `((?:${statPattern})(?:と(?:${statPattern}))?)(?:[がをも]、?(?:追加で|さらに|それぞれ)?(?:${amount}(?:、(?:${statPattern})[がをも]${amount})?)?)?(上昇|増加|低下|減少)`,
  "gu",
);

const conditions = new Set([
  "着火",
  "燃焼",
  "寒冷",
  "凍結",
  "凍傷",
  "感電",
  "毒",
  "腐食",
  "裂傷",
  "減速",
  "アーマーブレイク",
]);
const stacks = new Set(["縁", "くすぶる怒火", "怒火", "蓄風"]);
const grant =
  /[「『]([^」』]+)[」』](?:効果|状態)?(?:を|に)(?:\d+(?:スタック|秒間))?(?:付与(?!され)|獲得(?!している)|蓄積|変わる|変化)/gu;

function healingTargets(text: string, previous: string) {
  if (!/HPを[^。]*回復|HP継続回復効果を付与|味方を\d+回回復/u.test(text))
    return [];
  if (/敵味方全員|フィールド上の(?:キボ全員|すべてのキボ)/u.test(text))
    return ["敵味方全員"];
  if (/敵(?:方|の)?キボの(?:最大)?HP|敵のキボに、そのHP/u.test(text))
    return ["敵"];
  const targets: string[] = [];
  if (/味方|パートナー/u.test(text)) targets.push("味方");
  if (
    /自身のHPを|HPを自身に|自身への回復量|さらに[^、。]*自身の最大HP[^、。]*のHPを回復/u.test(
      text,
    )
  )
    targets.push("自身");
  if (targets.length) return targets;
  if (
    /味方|パートナー/u.test(previous) &&
    !/このキボは|その都度自身/u.test(text)
  )
    return ["味方"];
  if (/自身|このキボは/u.test(text)) return ["自身"];
  return [];
}

export function readSkillEffects(description: string): KiboSkillEffect[] {
  const effects: KiboSkillEffect[] = [];
  const activeTerms = new Set<string>();
  for (const { term, text: passage } of skillPassages(description)) {
    if (term && !activeTerms.has(term)) continue;
    let previous = "";
    let lastHealingTarget: string | undefined;
    for (const [raw] of passage.matchAll(/[^。\n]+。?/gu)) {
      const text = raw.trim();
      const add = (category: Category, tag: string) => {
        if (
          !effects.some((effect) => effect.tag === tag && effect.text === text)
        )
          effects.push({ tag, category, text });
      };
      for (const [category, tag, pattern] of actions)
        if (pattern.test(text)) add(category, tag);

      for (const [, element, action] of text.matchAll(
        /([火風地木氷水雷光闇])の刻印を(?:\d+つ)?(?:と「[^」]+」を\d+スタック)?(付与|獲得|消費)/gu,
      ))
        add("刻印", `${element}の刻印${action === "獲得" ? "付与" : action}`);

      for (const [, name] of text.matchAll(grant)) {
        activeTerms.add(name);
        if (conditions.has(name)) add("弱体・妨害", name);
        if (stacks.has(name)) add("特殊スタック", `${name}獲得`);
        if (name === "湿気") add("特殊スタック", "湿気付与");
      }
      const weather = /天候を「([^」]+)」に(?:する|変え)/u.exec(text);
      if (weather) activeTerms.add(weather[1]);

      for (const target of healingTargets(text, previous)) {
        const recipient = term === "盛宴" && target === "敵" ? "味方" : target;
        add("回復", `${recipient}のHP回復`);
        lastHealingTarget = recipient;
      }

      for (const [change, , direction] of text.matchAll(statChange)) {
        const increase = direction === "上昇" || direction === "増加";
        for (const [name] of change.matchAll(statWords)) {
          const tag = statTags.find(({ pattern }) => pattern.test(name))?.tag;
          if (!tag || (!increase && tag.endsWith("上昇"))) continue;
          const category =
            increase === (tag === "被ダメージ") ? "弱体・妨害" : "強化";
          if (tag === "HP回復効果上昇") {
            const target =
              /味方|パートナー/u.test(text) ||
              (!text.includes("自身") &&
                (lastHealingTarget === "味方" ||
                  /味方|パートナー/u.test(previous)))
                ? "味方"
                : "自身";
            add(category, `${target}の${tag}`);
          } else {
            add(
              category,
              tag.endsWith("上昇")
                ? tag
                : `${tag}${increase ? "上昇" : "低下"}`,
            );
          }
        }
      }
      previous = text;
    }
  }
  return effects;
}
