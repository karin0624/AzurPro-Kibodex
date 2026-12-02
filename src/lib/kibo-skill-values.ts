import { skillStatNames } from "./kibo-skill-stats.ts";

const metrics = {
  attack: { label: "攻撃力比", unit: "%" },
  lostHp: { label: "失ったHP比", unit: "%" },
  maxHp: { label: "HP上限比", unit: "%" },
  defense: { label: "防御力比", unit: "%" },
  dealtDamage: { label: "与えたダメージ比", unit: "%" },
  percent: { label: "変化量", unit: "%" },
  receivedBreakEfficiency: { label: "被ブレイク効率の変化量", unit: "%" },
  percentLimit: { label: "変化量の上限", unit: "%" },
  attackLimit: { label: "攻撃力比の上限", unit: "%" },
  damageRatio: { label: "ダメージ割合", unit: "%" },
  energyRatio: { label: "回復率", unit: "%" },
  energy: { label: "1回の回復量", unit: "" },
  interval: { label: "回復間隔", unit: "秒" },
  duration: { label: "効果時間", unit: "秒" },
  count: { label: "個数", unit: "つ", integer: true },
  times: { label: "回数", unit: "回", integer: true },
  multiplier: { label: "回復量の倍率", unit: "倍" },
  cost: { label: "回復量", unit: "", integer: true },
} satisfies Record<string, { label: string; unit: string; integer?: boolean }>;

export type SkillValueMetric = keyof typeof metrics;
export const skillValueMetrics: Record<
  SkillValueMetric,
  { label: string; unit: string; integer?: boolean }
> = metrics;

export type SkillValue = {
  tag: string;
  metric: SkillValueMetric;
  amount: number;
  start: number;
  end: number;
};

type SkillLevel = {
  description: string;
  effects?: readonly { tag: string; text: string }[];
};

const number = String.raw`\d+(?:\.\d+)?`;
const amount = `(?<amount>${number})`;
const percentage = `${amount}%`;
const element = "[火風地木氷水雷光闇無]";
const basisMetrics = {
  攻撃力: "attack",
  失ったHP: "lostHp",
  最大HP: "maxHp",
  HP上限: "maxHp",
  防御力: "defense",
  与えたダメージ: "dealtDamage",
} as const;
type Basis = keyof typeof basisMetrics;
const basis = `(?<basis>${Object.keys(basisMetrics).join("|")})の?${percentage}`;
const damageAmount = new RegExp(
  `${basis}(?:分)?の?(?:${element}属性)?(?:EX)?ダメージ(?!を受け)`,
  "dgu",
);
const noDamageBasis = new RegExp(
  `最大${percentage}の${element}属性ダメージを与え`,
  "dgu",
);
const additionalDamage = new RegExp(
  `${basis}(?:分)?の?${element}属性ダメージを追加する`,
  "dgu",
);
const damageLimit = new RegExp(
  `(?:この追加|合計)ダメージは(?:自身の)?攻撃力の?${percentage}を超えない`,
  "dgu",
);
const percentLimit = new RegExp(
  `最大${percentage}まで(?:上昇|増加|低下|減少|（)`,
  "dgu",
);
const labeledDuration = new RegExp(`（効果時間：${amount}秒(?:間)?）`, "dgu");
const shieldAmount = new RegExp(
  `${basis}(?:分)?の?シールドを(?:追加で)?(?:付与|獲得|展開)`,
  "dgu",
);
const hpRecovery = new RegExp(
  `${basis}(?:分|相当)(?:の?HPを(?:自身に|毎秒)?|味方のHPを)?(?:追加で)?(?:回復|、エネルギーを${number}%?(?:ずつ)?回復)`,
  "dgu",
);
const energyRecovery = new RegExp(
  `エネルギーを(?:毎秒|${number}秒ごとに)?${amount}(?<ratio>%?)(?:ずつ)?回復`,
  "dgu",
);
const costRecovery = new RegExp(`配置コストを${amount}(?:回復|獲得)`, "dgu");
const markGrant =
  /(?<element>[火風地木氷水雷光闇])の刻印を(?<amount>\d+)つ(?:と「[^」]+」を\d+スタック)?(?:付与|獲得)/dgu;
const interval = new RegExp(`毎秒|${amount}秒ごとに`, "dgu");
const selfDamage = new RegExp(`${basis}(?:分)?の?ダメージを受け`, "dgu");
const damageTimes = new RegExp(
  `(?:属性|EX|分の)ダメージを(?:連続で)?${amount}回(?:与え|と、)`,
  "dgu",
);
const shieldCount = new RegExp(`シールドを${amount}つ展開`, "dgu");
const healingTimes = new RegExp(
  `(?:HP|味方)を(?:最大)?${amount}回(?:まで)?回復`,
  "dgu",
);
const healingMultiplier = new RegExp(`自身への回復量は${amount}倍`, "dgu");
const durationAfterAction = new RegExp(
  `^(?:する|させる)?（(?:効果時間：)?${amount}秒(?:間)?(?:[、：][^）]*)?）`,
  "du",
);
const durationBeforeAction = new RegExp(`${amount}秒間、`, "dgu");
const hpRecoveryTag = /^(?:自身|味方|敵|敵味方全員)のHP回復$/u;
const precedingEffect =
  /(?:回復|付与|獲得|与え|展開|上昇|増加|低下|減少)(?:し|て|た後|させ)?[、：:]/gu;

const stats = skillStatNames.map(([name, pattern]) => ({
  name,
  pattern: new RegExp(`^(?:${pattern})$`, "u"),
  source: pattern,
}));
const stat = `(?:${stats.map(({ source }) => source).join("|")})`;
const statValue = `${stat}(?:と${stat})?[がをも]、?(?:追加で|さらに|それぞれ)?${number}%`;
const statChange = new RegExp(
  `(?<values>${statValue}(?:、${statValue})*)(?<direction>上昇|増加|低下|減少)`,
  "dgu",
);
const statValueParts = new RegExp(
  `(?<names>${stat}(?:と${stat})?)[がをも]、?(?:追加で|さらに|それぞれ)?${percentage}`,
  "dgu",
);
const statName = new RegExp(stat, "gu");
const penetration = new RegExp(`防御貫通${percentage}が付与`, "dgu");
const receivedBreakEfficiency = new RegExp(
  `被ブレイク効率[をが]${percentage}(?:上昇|増加)`,
  "dgu",
);

const durationPatterns = new Map([
  ["挑発", "挑発(?:する)?"],
  ["凍結", "[「『]?凍結[」』]?(?:(?:効果)?を付与する|させる)"],
  ["裂傷", "[「『]裂傷[」』](?:効果)?を付与する"],
  ["減速", "[「『]減速[」』](?:効果)?を付与する"],
  ["燃焼", "[「『]燃焼[」』](?:効果)?を付与する"],
  ["天候変化", "天候を「[^」]+」に(?:する|変える)"],
]);
const durationRules = new Map(
  [...durationPatterns].map(([tag, action]) => [
    tag,
    [
      new RegExp(`${action}（(?:効果時間：)?${amount}秒(?:間)?[）。、]`, "dgu"),
      new RegExp(
        `(?:${tag === "挑発" ? "" : `[「『]${tag}[」』](?:効果)?を`})${amount}秒間[、]?(?:${tag === "挑発" ? "[^。]{0,18}?挑発する" : "付与する"})`,
        "dgu",
      ),
    ],
  ]),
);

function lastEffectEnd(text: string) {
  const previous = Array.from(text.matchAll(precedingEffect)).at(-1);
  return previous ? previous.index + previous[0].length : 0;
}

function recoveryRecipient(text: string) {
  if (/自身のHPを|HPを自身に/u.test(text)) return "自身のHP回復";
  if (/敵味方全員|フィールド上の(?:キボ全員|すべてのキボ)/u.test(text))
    return "敵味方全員のHP回復";
  if (/味方|パートナー/u.test(text)) return "味方のHP回復";
  if (/自身の(?:最大HP|HP上限)/u.test(text)) return "自身のHP回復";
}

function readEffectValues(
  values: SkillValue[],
  { tag, text }: NonNullable<SkillLevel["effects"]>[number],
  offset: number,
  continuation: string,
) {
  function add(
    match: RegExpMatchArray,
    metric: SkillValueMetric,
    base = offset,
  ) {
    const range = match.indices?.groups?.amount;
    const raw = match.groups?.amount;
    const amount = Number(raw);
    const { integer, unit } = skillValueMetrics[metric];
    if (
      range &&
      Number.isFinite(amount) &&
      (!integer || Number.isInteger(amount))
    ) {
      const start = base + range[0];
      const suffix = match.input?.startsWith(unit, range[1]) ? unit.length : 0;
      values.push({
        tag,
        metric,
        amount,
        start,
        end: base + range[1] + suffix,
      });
    }
  }

  function addInterval(match: RegExpMatchArray) {
    const index = match.index ?? 0;
    const boundary = lastEffectEnd(text.slice(0, index));
    const source = text.slice(boundary, index + match[0].length);
    const period = Array.from(source.matchAll(interval)).at(-1);
    if (!period) return;
    if (period[0] === "毎秒") {
      const start = offset + boundary + (period.index ?? 0);
      values.push({
        tag,
        metric: "interval",
        amount: 1,
        start,
        end: start + 2,
      });
    } else {
      add(period, "interval", offset + boundary);
    }
  }

  function addDuration(match: RegExpMatchArray) {
    const start = match.index ?? 0;
    const end = start + match[0].length;
    const suffix = durationAfterAction.exec(text.slice(end));
    if (suffix) {
      add(suffix, "duration", offset + end);
      return;
    }
    const boundary = lastEffectEnd(text.slice(0, start));
    const prefix = Array.from(
      text.slice(boundary, start).matchAll(durationBeforeAction),
    ).at(-1);
    if (prefix) add(prefix, "duration", offset + boundary);
  }

  for (const pattern of durationRules.get(tag) ?? []) {
    for (const match of text.matchAll(pattern)) add(match, "duration");
  }

  if (tag === "ダメージ" || tag === "自傷") {
    const pattern = tag === "ダメージ" ? damageAmount : selfDamage;
    for (const match of text.matchAll(pattern))
      add(match, basisMetrics[match.groups?.basis as Basis]);
    if (tag === "ダメージ") {
      for (const match of text.matchAll(damageTimes)) add(match, "times");
      for (const match of text.matchAll(noDamageBasis))
        add(match, "damageRatio");
      for (const match of continuation.matchAll(additionalDamage))
        add(
          match,
          basisMetrics[match.groups?.basis as Basis],
          offset + text.length,
        );
      for (const match of continuation.matchAll(damageLimit))
        add(match, "attackLimit", offset + text.length);
    }
  } else if (tag === "シールド付与") {
    for (const match of text.matchAll(shieldAmount)) {
      add(match, basisMetrics[match.groups?.basis as Basis]);
      addDuration(match);
    }
    for (const match of text.matchAll(shieldCount)) {
      add(match, "count");
      addDuration(match);
    }
  } else if (hpRecoveryTag.test(tag)) {
    for (const match of text.matchAll(hpRecovery)) {
      const index = match.index ?? 0;
      const clause = text.slice(
        lastEffectEnd(text.slice(0, index)),
        index + match[0].length,
      );
      const recipient = recoveryRecipient(clause);
      if (recipient && recipient !== tag) continue;
      add(match, basisMetrics[match.groups?.basis as Basis]);
      addInterval(match);
      addDuration(match);
    }
    for (const match of text.matchAll(healingTimes)) {
      const before = text.slice(0, match.index);
      const index = lastEffectEnd(before);
      const recipient = recoveryRecipient(before.slice(index) + match[0]);
      if (!recipient || recipient === tag) add(match, "times");
    }
    if (tag === "自身のHP回復") {
      for (const match of text.matchAll(healingMultiplier))
        add(match, "multiplier");
    }
  } else if (tag === "エネルギー回復" || tag === "配置コスト回復") {
    const pattern = tag === "エネルギー回復" ? energyRecovery : costRecovery;
    for (const match of text.matchAll(pattern)) {
      add(
        match,
        tag === "配置コスト回復"
          ? "cost"
          : match.groups?.ratio
            ? "energyRatio"
            : "energy",
      );
      addInterval(match);
      addDuration(match);
    }
  } else if (tag.endsWith("の刻印付与")) {
    for (const match of text.matchAll(markGrant)) {
      if (tag === `${match.groups?.element}の刻印付与`) add(match, "count");
    }
  } else if (tag.endsWith("上昇") || tag.endsWith("低下")) {
    const statLabel = tag.replace(/(?:上昇|低下)$/u, "");
    const changes = Array.from(text.matchAll(statChange));
    for (const change of changes) {
      const direction = /上昇|増加/u.test(change.groups?.direction ?? "")
        ? "上昇"
        : "低下";
      const base = offset + (change.index ?? 0);
      for (const value of (change.groups?.values ?? "").matchAll(
        statValueParts,
      )) {
        for (const [word] of (value.groups?.names ?? "").matchAll(statName)) {
          const name = stats.find(({ pattern }) => pattern.test(word))?.name;
          if (
            name &&
            (tag === `${name}${direction}` ||
              (name === "HP回復効果" && tag.endsWith(`${name}${direction}`)))
          ) {
            add(value, "percent", base);
            addDuration(change);
          }
        }
      }
    }
    const increasing = tag.endsWith("上昇");
    const changeAmount = increasing ? "上昇量" : "低下量";
    const statesLimit = (clause: string) =>
      clause.includes(`${statLabel}の${changeAmount}`);
    function onlyThisStat(change: RegExpMatchArray | undefined) {
      if (!change?.groups?.direction) return false;
      const priorStats = Array.from(
        (change.groups.values ?? "").matchAll(statName),
        ([word]) => stats.find(({ pattern }) => pattern.test(word))?.name,
      );
      return (
        priorStats.length === 1 &&
        priorStats[0] === statLabel &&
        /上昇|増加/u.test(change.groups.direction) === increasing
      );
    }
    const adjacent = continuation.split("。", 1)[0] ?? "";
    for (const match of text.matchAll(percentLimit)) {
      const preceding = text.slice(0, match.index);
      const change = changes.findLast(
        (candidate) => (candidate.index ?? 0) < (match.index ?? 0),
      );
      if (statesLimit(preceding) || onlyThisStat(change)) {
        add(match, "percentLimit");
      }
    }
    if (
      statesLimit(adjacent) ||
      (adjacent.includes(changeAmount) && onlyThisStat(changes.at(-1)))
    ) {
      const base = offset + text.length;
      for (const match of adjacent.matchAll(percentLimit))
        add(match, "percentLimit", base);
      for (const match of adjacent.matchAll(labeledDuration))
        add(match, "duration", base);
    }

    if (tag === "防御貫通上昇") {
      for (const match of text.matchAll(penetration)) add(match, "percent");
    }
    if (tag === "ブレイク効率上昇") {
      for (const match of text.matchAll(receivedBreakEfficiency))
        add(match, "receivedBreakEfficiency");
    }
  }
}

const cachedValues = new WeakMap<SkillLevel, readonly SkillValue[]>();

export function skillValues(level: SkillLevel): readonly SkillValue[] {
  const cached = cachedValues.get(level);
  if (cached) return cached;

  const values: SkillValue[] = [];
  for (const effect of level.effects ?? []) {
    if (!effect.text) continue;
    const offset = level.description.indexOf(effect.text);
    if (offset !== -1) {
      const next =
        level.description
          .slice(offset + effect.text.length)
          .split("\n", 1)[0] ?? "";
      readEffectValues(values, effect, offset, next);
    }
  }
  values.sort((a, b) => a.start - b.start || a.end - b.end);
  const found = new Set<string>();
  const unique = values.filter(({ tag, metric, start, end }) => {
    const key = JSON.stringify([tag, metric, start, end]);
    if (found.has(key)) return false;
    found.add(key);
    return true;
  });
  cachedValues.set(level, unique);
  return unique;
}
