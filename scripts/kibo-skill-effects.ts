import type { KiboSkillEffect } from "../src/lib/kibo-search.ts";

import { keywordName, statuses, windStacks } from "./kibo-skill-keywords.ts";

const elements: Record<string, string> = {
  火: "火",
  水: "水",
  木: "木",
  地: "地",
  冰: "氷",
  风: "風",
  雷: "雷",
  光: "光",
  暗: "闇",
  无: "無",
};
const stats: Record<string, string> = {
  攻击力: "攻撃力",
  防御力: "防御力",
  防御穿透: "防御貫通",
  架势破坏效率: "ブレイク効率",
  暴击率: "会心率",
  暴击伤害: "会心ダメージ",
  移动速度: "移動速度",
  生命值上限: "最大HP",
  受到的伤害: "被ダメージ",
  造成的伤害: "与ダメージ",
  奇波特技伤害: "特殊スキルダメージ",
  奇波特技造成的伤害: "特殊スキルダメージ",
  治疗效果: "回復効果",
  受治疗效果: "被回復効果",
  获得的治疗效果: "被回復効果",
  能量恢复效率: "エネルギー回復効率",
};
const statNames = Object.keys(stats)
  .sort((a, b) => b.length - a.length)
  .join("|");
const statChanges = new RegExp(
  `(${statNames})(?:额外)?(提高|降低)(\\d+(?:\\.\\d+)?)%|(?:额外)?(提高|降低)(?:自身|其)?(\\d+(?:\\.\\d+)?)%(${statNames})|(?:使|并)?(提高|降低)[^，。]{1,18}?(${statNames})(\\d+(?:\\.\\d+)?)%`,
  "g",
);
const scalingBasis =
  /^(本奇波|赋予者)每有(\d+(?:\.\d+)?)(点|%)基础(超限强度|攻击力?|生命值上限|暴击率|防御力|破韧值)/;
const accumulation =
  /（至多累计(\d+)次(?:[，,]本奇波施放特技后[，,](重新计数|计数清零))?）/;
const damageShapes: Record<string, string> = {
  范围: "範囲",
  直线: "直線",
  大范围: "広範囲",
};
const scalingStats: Record<string, string> = {
  攻击: "攻撃力",
  超限强度: "超限強度",
  破韧值: "ブレイク値",
};

function recipient(clause: string) {
  const affinity =
    /([火水木地冰风雷光暗])属性友方|友方([火水木地冰风雷光暗])属性/.exec(
      clause,
    );
  if (affinity) return `${elements[affinity[1] || affinity[2]]}属性の味方`;
  if (/为队伍/.test(clause)) return "チーム";
  if (/友方全体|全体友方/.test(clause)) return "味方全体";
  if (/周围友方/.test(clause)) return "周囲の味方";
  if (/友方|搭档/.test(clause))
    return clause.includes("搭档") ? "パートナー" : "味方";
  if (
    /(?:为|使|提高|降低)自身|使本奇波|本奇波下次|自身(?:每秒|获得|攻击力)|^自身/.test(
      clause,
    )
  )
    return "自身";
  if (/敌方|敌人/.test(clause)) return "敵";
  return "";
}

const implicitSelfHealing = new Set([
  "50000205",
  "50000305",
  "50000404",
  "50000406",
  "50036001",
  "50057401",
  "50057501",
]);

function hpRecipient(clause: string, antecedent: string, skillId: string) {
  const [before, after] = clause.split("恢复");
  const direct =
    /^(?:友方全体|附近友方|场上友方|友方|敌方|自身(?!的?生命值?上限)(?=的?生命))/.exec(
      after,
    )?.[0];
  const refersBack = /^(?:并(?:每秒)?|并使(?:其|各自)每秒|为其)?$/.test(before);
  const hasRecipient =
    /拾取[^，]*麦种的友方|向友方发射|友方奇波施放奇波特技后|使场上友方奇波获得|搭档[^，]*使用医疗包/.test(
      antecedent,
    );
  const subject = direct ?? (refersBack && hasRecipient ? antecedent : before);
  const seed = /拾取(未成熟|成熟)?麦种的友方/.exec(subject);
  if (seed) {
    const stage = seed[1] === "未成熟" ? "未熟な" : seed[1] ? "成熟した" : "";
    return `${stage}麦の種を拾った味方`;
  }
  if (/最近的友方/.test(subject)) return "最も近い味方";
  if (/附近的?友方/.test(subject)) return "近くの味方";
  if (/(?:范围|领域)内友方/.test(subject)) return "範囲内の味方";
  if (/场上友方/.test(subject)) return "場にいる味方";
  if (/友方奇波施放奇波特技后/.test(subject)) return "発動した味方";
  if (/搭档|友方|为自身|使本奇波|使自身|^自身|为敌方|^敌方/.test(subject))
    return recipient(subject);
  if (
    implicitSelfHealing.has(skillId) &&
    /恢复(?:自身生命上限|自身\d+(?:\.\d+)?%攻击力|\d+(?:\.\d+)?%自身攻击力)/.test(
      clause,
    )
  )
    return "自身";
  return "";
}

function hpBasis(text: string, defaultSubject = "") {
  const subjects: Record<string, string> = {
    本奇波: "このキボの",
    各自: "対象の",
    自身: "自身の",
    其: "対象の",
    目标: "対象の",
  };
  const match =
    /(?:(本奇波|各自|自身|其|目标))?(生命值?上限|最大生命值|攻击力|防御力|本次伤害量)的?(\d+(?:\.\d+)?)%/.exec(
      text,
    );
  const reverse = match
    ? null
    : /(?:(本奇波|自身))?(\d+(?:\.\d+)?)%(?:(本奇波|自身|其|目标))?(攻击力|防御力|生命值?上限|最大生命值)/.exec(
        text,
      );
  if (!match && !reverse) return "";
  const subject = match?.[1] || reverse?.[1] || reverse?.[3] || defaultSubject;
  const basis = match?.[2] || reverse?.[4] || "";
  const stat = /生命/.test(basis)
    ? "最大HP"
    : basis === "本次伤害量"
      ? "今回のダメージ"
      : stats[basis];
  return `${subjects[subject] ?? ""}${stat}の${match?.[3] || reverse?.[2]}%`;
}

function activationCondition(clause: string) {
  const stacks = /^(\d+)层[:：]/.exec(clause);
  if (stacks) return `${stacks[1]}スタック時`;
  if (/处于待部署状态时|待部署期间/.test(clause)) return "待機中";
  if (/进入战斗时|战斗开始[时后]/.test(clause)) return "戦闘開始時";
  if (/首次部署时/.test(clause)) return "初回配置時";
  if (/部署时|登场时/.test(clause)) return "配置時";
  if (/^重伤时/.test(clause)) return "重傷時";
  if (/^(?:自身)?在场时/.test(clause)) return "自身が場にいる間";
  if (/友方奇波施放奇波特技后/.test(clause))
    return "味方キボの特殊スキル発動後";
  if (/(?:每次)?受到伤害[时后]/.test(clause)) return "被ダメージ時";
  if (/造成暴击伤害[时后]/.test(clause)) return "会心ダメージを与えた時";
  if (/造成(?:[火水木地冰风雷光暗]属性)?伤害[时后]/.test(clause))
    return "ダメージを与えた時";
  const hp = /自身生命值(首次)?低于(\d+(?:\.\d+)?)%时/.exec(clause);
  if (hp) return `自身のHPが${hp[1] ? "初めて" : ""}${hp[2]}%を下回った時`;
  const cleared = /每次清除「([^」]+)」后/.exec(clause);
  if (cleared && statuses[cleared[1]])
    return `${statuses[cleared[1]]}を解除するたび`;
  const affinity = /若友方(?:奇波)?为([火水木地冰风雷光暗])属性/.exec(clause);
  if (affinity) return `味方が${elements[affinity[1]]}属性の場合`;
  const use = /(?:施放|释放)奇波特技([时后])/.exec(clause);
  const uses = /(前|第)(\d+)次(?:施放|释放)奇波特技后/.exec(clause);
  if (uses)
    return `${uses[1] === "第" ? "第" : "初回から"}${uses[2]}回目の特殊スキル発動後`;
  if (use) return use[1] === "后" ? "特殊スキル発動後" : "特殊スキル発動時";
  if (/如果|若|当.+时|命中.+后|每次受到伤害后/.test(clause))
    return "条件成立時";
}

function timing(clauses: string[]) {
  const notes: string[] = [];
  for (const [index, clause] of clauses.entries()) {
    const duration =
      /^(?:每层|每(?:枚|道|个)[^，。]{0,8})?持续(\d+(?:\.\d+)?)秒/.exec(clause);
    const stacks = /^至多可叠加(\d+)层/.exec(clause);
    const triggerLimit = triggerInterval(clause);
    const cap = /^(?:上限|至多|最多)不超过(\d+(?:\.\d+)?)%/.exec(clause);
    const scaling = scalingBasis.exec(clause);
    if (duration) notes.push(`${duration[1]}秒間`);
    else if (stacks) notes.push(`最大${stacks[1]}層`);
    else if (triggerLimit) notes.push(triggerLimit);
    else if (cap) notes.push(`上限${cap[1]}%`);
    else if (scaling) {
      const change =
        /额外(提高|降低)(\d+(?:\.\d+)?)%/.exec(clause) ??
        /^额外(提高|降低)(\d+(?:\.\d+)?)%/.exec(clauses[index + 1] ?? "");
      const stat = stats[scaling[4]] ?? scalingStats[scaling[4]];
      if (change)
        notes.push(
          `${scaling[1] === "本奇波" ? "このキボ" : "付与者"}の基礎${stat}${scaling[2]}${scaling[3] === "%" ? "%" : ""}につき${change[2]}%追加で${change[1] === "降低" ? "低下" : "上昇"}`,
        );
    } else if (
      /^(?:本奇波每有|赋予者每有|额外提高|恢复量为|护盾量为|每次恢复|每(?:隔)?(?:\d+(?:\.\d+)?)?秒恢复)/.test(
        clause,
      )
    )
      continue;
    else break;
  }
  return notes;
}

function triggerInterval(clause: string) {
  const match =
    /^(?:该效果|恢复效果)?每(\d+(?:\.\d+)?)秒(?:至多可|至多|最多|可)触发(?:1|一)次/.exec(
      clause,
    );
  return match ? `${match[1]}秒につき最大1回` : "";
}

function accumulationNotes(text: string) {
  const match = accumulation.exec(text);
  if (!match) return [];
  const notes = [`最大${match[1]}回まで累積`];
  if (match[2]) notes.push("自身の特殊スキル発動後にリセット");
  return notes;
}

function interval(clause: string) {
  const frequency = /每(?:隔)?(\d+(?:\.\d+)?)秒/.exec(clause)?.[1];
  if (frequency) return `${frequency}秒ごとに`;
  return clause.includes("每秒") ? "毎秒" : "";
}

export function readSkillEffects(
  description: string,
  skillId = "",
): KiboSkillEffect[] {
  const effects: KiboSkillEffect[] = [];
  const sentences = description
    .replace(
      /。(?=（至多累计|至多可叠加\d+层|该效果每\d+(?:\.\d+)?秒(?:至多可|至多|最多)触发(?:1|一)次)/g,
      "，",
    )
    .split(/[。；\n]/u);
  for (const [sentenceIndex, sentence] of sentences.entries()) {
    if (/^\s*「[^」]+」[：:]/.test(sentence)) continue;
    const clauses = sentence.split(/[，,](?![^（）()]*[）)])/u);
    const lastClause = clauses.at(-1) ?? "";
    const recoveryRepeats = /^(?:施放|演奏)(\d+)次(?:治疗|乐曲)$/.exec(
      clauses[0],
    )?.[1];
    const finalTriggerLimit = lastClause.startsWith("该效果")
      ? triggerInterval(lastClause)
      : "";
    let condition = "";
    let foldedHpAmountIndex = -1;
    for (const [i, clause] of clauses.entries()) {
      const target = recipient(clause);
      const previousClause = clauses[i - 1] ?? "";
      const previous = clauses.slice(0, i).join("，");
      const tail = clauses[i + 1] ?? "";
      const notes = timing(clauses.slice(i + 1));
      const limits = accumulationNotes(clause + tail);
      const chance = /有(\d+(?:\.\d+)?)%的?概率/.exec(clause)?.[1];
      condition = activationCondition(clause) ?? condition;
      function add(
        tag: string,
        category: KiboSkillEffect["category"],
        text: string,
        sustained = false,
        effectCondition = condition,
      ) {
        const detail = [
          effectCondition,
          chance ? `確率${chance}%` : "",
          text,
          ...(sustained
            ? [...notes, ...limits].filter((note) => note !== finalTriggerLimit)
            : []),
          finalTriggerLimit,
        ]
          .filter(Boolean)
          .join("・");
        if (!effects.some((e) => e.tag === tag && e.detail === detail))
          effects.push({ tag, category, detail });
      }
      for (const mark of clause.matchAll(
        /(获得|添加|消耗)(\d+)枚([火水木地冰风雷光暗])印记(?!时|后)/g,
      )) {
        const gain = mark[1] !== "消耗";
        const name = `${elements[mark[3]]}の刻印`;
        add(
          name + (gain ? "付与" : "消費"),
          "刻印",
          `${gain && target ? `${target}に` : ""}${name}を${mark[2]}枚${gain ? "付与" : "消費"}`,
        );
      }
      const hits = [
        ...clause.matchAll(
          /造成(至多|最多|等同于)?(?:([\d一二两三四五六七八九十]+)次)?(?:无视(\d+(?:\.\d+)?)%防御的)?((?:(?:本奇波|自身|其|目标)?(?:攻击力|生命值?上限|最大生命值|防御力)的?)?\d+(?:\.\d+)?%(?:(?:本奇波|自身|其|目标)?(?:攻击力|生命值?上限|最大生命值|防御力))?)的?(大范围|范围|直线)?([火水木地冰风雷光暗无])属性伤害(?!时|后|提高|降低|加成|的[敌目])/g,
        ),
      ];
      for (const hit of hits) {
        const [, modifier, count, ignoredDefense, amount, shape, element] = hit;
        const lead = clause.slice(0, hit.index);
        const max =
          /至多|最多/.test(modifier ?? "") ||
          /(?:至多|最多)(?:对[^，。]+)?$/.test(lead);
        const frequency = interval(lead);
        const eachProjectile =
          /每([枚颗发片道根个团])(?=(?:[^，。]{0,12})$)/.exec(lead)?.[1];
        const launch = eachProjectile
          ? new RegExp(
              `(?:发射|射出|放出|抛射|凝聚出)(\\d+)${eachProjectile}`,
            ).exec(
              clause +
                previous +
                (i ? "" : (sentences[sentenceIndex - 1] ?? "")),
            )?.[1]
          : undefined;
        const total = /^共(?:计)?(\d+)次/.exec(tail)?.[1];
        const maxCount = /^(?:至多|最多)(\d+)次/.exec(tail)?.[1];
        const hitCount = "一二三四五六七八九十".indexOf(
          count === "两" ? "二" : count,
        );
        const times =
          count && (count !== "1" || max)
            ? ` × ${max ? "最大" : ""}${hitCount < 0 ? count : hitCount + 1}回`
            : "";
        const basis = hpBasis(amount);
        const multiplier = (basis || amount).replace(
          /\d+(?:\.\d+)?%/,
          max && !count ? "最大$&" : "$&",
        );
        const projectile = lead.includes("风刃") ? "風刃" : "";
        const unit =
          eachProjectile === "枚" || eachProjectile === "片" ? "枚" : "発";
        const extra = /下次奇波特技额外发射/.test(previous);
        const extraLimits = extra ? accumulationNotes(previous) : [];
        add(
          "ダメージ",
          "攻撃",
          [
            `${elements[element]}属性`,
            `${eachProjectile ? `${projectile}1${unit}につき` : ""}${frequency}${multiplier}${basis ? "分" : ""}${times}`,
            launch
              ? `${extra ? "次回の特殊スキルで" : ""}${projectile}${launch}${unit}を${extra ? "追加で" : ""}発射`
              : "",
            ...extraLimits,
            damageShapes[shape],
            /共(?:计)?$/.test(lead) ? "合計" : "",
            total ? `計${total}回` : "",
            maxCount ? `最大${maxCount}回` : "",
            ignoredDefense ? `防御力を${ignoredDefense}%無視` : "",
          ]
            .filter(Boolean)
            .join("・"),
          Boolean(frequency || eachProjectile),
        );
      }
      if (/架势槽造成[^，。]*伤害/.test(clause)) {
        const amount = clause.includes("大量") ? "大きな" : "";
        add("体勢ゲージダメージ", "攻撃", `敵の体勢ゲージに${amount}ダメージ`);
      } else if (
        !hits.length &&
        /造成[^，。]{0,40}伤害(?!提高|降低|加成)/.test(clause) &&
        !/造成的|造成[^，。]{0,35}伤害(?:[时后]|的敌|的目标)|造成伤害的/.test(
          clause,
        )
      ) {
        const el = /([火水木地冰风雷光暗无])属性伤害/.exec(clause);
        add(
          "ダメージ",
          "攻撃",
          el ? `${elements[el[1]]}属性ダメージ` : "ダメージを与える",
        );
      }
      const selfDamage =
        /(?:自身[^，。]{0,12})?受到([^，。]{1,28})的(?:[火水木地冰风雷光暗无]属性)?伤害(?![时后]|提高|降低|加成)/.exec(
          clause,
        );
      if (
        selfDamage &&
        (target === "自身" || /(?:本奇波|自身)生命/.test(selfDamage[1]))
      ) {
        const amount = hpBasis(selfDamage[1]);
        if (amount)
          add("自傷", "その他", `自身がダメージを受ける（${amount}）`);
      }
      if (
        /恢复[^，。]*(?:生命值|的生命)/.test(clause) &&
        !/^恢复量为/.test(clause) &&
        i !== foldedHpAmountIndex
      ) {
        const healed = hpRecipient(clause, previousClause, skillId);
        const tag =
          healed === "自身"
            ? "自身HP回復"
            : healed === "敵"
              ? "敵HP回復"
              : healed
                ? "味方HP回復"
                : "HP回復";
        const count =
          /恢复(至多|最多)?(\d+)次/.exec(clause) ??
          /^(至多|最多|共)(\d+)次$/.exec(tail);
        const recoveryNotes = clauses.slice(i + 1, i + 4);
        const amountNote = recoveryNotes.find((note) =>
          /^(?:每次恢复|恢复量为)/.test(note),
        );
        const frequencyNote = recoveryNotes.find((note) =>
          /^每(?:隔)?(?:\d+(?:\.\d+)?)?秒恢复/.test(note),
        );
        let amount = hpBasis(clause, clause.includes("使各自") ? "各自" : "");
        if (!amount && amountNote) {
          amount = hpBasis(amountNote);
          if (amount)
            foldedHpAmountIndex = i + 1 + recoveryNotes.indexOf(amountNote);
        }
        const frequency =
          interval(clause) || (frequencyNote ? interval(frequencyNote) : "");
        const corrosion =
          /每(?:有)?(\d+)层「腐蚀」/.exec(clause) ??
          /自身与目标敌方每有(\d+)层「腐蚀」/.exec(previousClause);
        const ends = /(?:演奏|持续时间)?结束时|持续时间结束后/.test(
          previousClause,
        );
        const duration =
          /(?:在|同时)(\d+(?:\.\d+)?)秒内/.exec(clause)?.[1] ??
          (frequency
            ? /(?:持续(?:飞舞)?|演奏|在)(\d+(?:\.\d+)?)秒/.exec(
                previousClause,
              )?.[1]
            : undefined);
        const waterRing =
          /水环/.test(previous) && /命中友方奇波时/.test(clause);
        let recoveryCondition = condition;
        if (waterRing)
          recoveryCondition = previous.includes("消耗「湿润」")
            ? "ダメージを与えた時に湿気を消費して水環を発生"
            : "";
        if (corrosion)
          recoveryCondition = /自身与目标敌方/.test(previous)
            ? `特殊スキルが敵に命中した時、自身とその敵の腐食${corrosion[1]}スタックにつき`
            : `解除した腐食${corrosion[1]}スタックにつき`;
        if (ends) recoveryCondition = "効果終了時";
        const detail = [
          waterRing ? "水環が命中した時" : "",
          `${healed ? `${healed}の` : ""}HPを${frequency}回復${amount ? `（${amount}）` : ""}`,
          count
            ? `${count[1] === "共" ? "計" : count[1] ? "最大" : ""}${count[2]}回`
            : recoveryRepeats
              ? `計${recoveryRepeats}回`
              : "",
          duration ? `${duration}秒間` : "",
        ]
          .filter(Boolean)
          .join("・");
        add(tag, "回復", detail, true, recoveryCondition);
        if (waterRing && tail === "自身恢复效果翻倍")
          add(
            "自身HP回復",
            "回復",
            `水環が自身に命中した時・自身のHPを回復（${amount}の2倍）`,
            true,
            recoveryCondition,
          );
      }
      const sustainedEnergy =
        clause.includes("持续恢复能量") &&
        /^每(?:隔)?(?:\d+(?:\.\d+)?)?秒恢复1次$/.test(tail);
      const energy =
        /(?:恢复|与)(\d+(?:\.\d+)?)(点|%)?能量/.exec(clause) ??
        (sustainedEnergy
          ? /^每次恢复(\d+(?:\.\d+)?)(点|%)$/.exec(clauses[i + 2] ?? "")
          : null);
      if (energy) {
        const frequency =
          interval(clause) ||
          (sustainedEnergy
            ? interval(tail)
            : /^每(?:隔)?\d+(?:\.\d+)?秒$/.test(previousClause)
              ? interval(previousClause)
              : "");
        add(
          "エネルギー回復",
          "回復",
          `${target ? `${target}の` : ""}エネルギーを${frequency}${energy[1]}${energy[2] === "%" ? "%" : ""}回復${recoveryRepeats ? `・計${recoveryRepeats}回` : ""}`,
          true,
        );
      }
      const penetration = /附带(\d+(?:\.\d+)?)%防御穿透/.exec(clause);
      if (penetration)
        add(
          "防御貫通上昇",
          "強化",
          `与ダメージに防御貫通${penetration[1]}%を付与`,
        );
      if (/(?:获得|展开)[^，。]{0,26}护盾(?!效果)/.test(clause)) {
        const amount =
          hpBasis(clause) || (/^护盾量为/.test(tail) ? hpBasis(tail) : "");
        add(
          "シールド付与",
          "強化",
          `${target ? `${target}に` : ""}シールドを付与${amount ? `（${amount}）` : ""}`,
          true,
        );
      }
      const changes = scalingBasis.test(clause)
        ? []
        : clause.matchAll(statChanges);
      for (const [
        ,
        stat,
        direction,
        amount,
        reverseDirection,
        reverseAmount,
        reverseStat,
        leadingDirection,
        leadingStat,
        leadingAmount,
      ] of changes) {
        const name = stat || reverseStat || leadingStat;
        const reduce =
          (direction || reverseDirection || leadingDirection) === "降低";
        const tag = stats[name] + (reduce ? "低下" : "上昇");
        const statTarget =
          target ||
          (name === "获得的治疗效果" ? recipient(previousClause) : "");
        const harmful = name === "受到的伤害" ? !reduce : reduce;
        const next = /下次奇波特技/.test(clause) ? "次回の" : "";
        const affinity = /^(?:若友方)(?:奇波)?为/.test(previousClause);
        add(
          tag,
          harmful ? "弱体・妨害" : "強化",
          `${statTarget ? `${statTarget}の` : ""}${next}${stats[name]}が${amount || reverseAmount || leadingAmount}%${clause.includes("额外") || affinity ? "追加で" : ""}${reduce ? "低下" : "上昇"}`,
          true,
        );
      }
      const elementChange =
        /(造成的|受到的)?(非?)([火水木地冰风雷光暗])属性伤害(?:额外)?(提高|降低)(\d+(?:\.\d+)?)%/.exec(
          clause,
        );
      if (elementChange) {
        const incoming = elementChange[1] === "受到的";
        const up = elementChange[4] === "提高";
        const tag = `${incoming ? "被" : "与"}ダメージ${up ? "上昇" : "低下"}`;
        const element =
          elements[elementChange[3]] + (elementChange[2] ? "以外" : "");
        add(
          tag,
          incoming === up ? "弱体・妨害" : "強化",
          `${target ? `${target}の` : ""}${element}属性の${tag.slice(0, -2)}が${elementChange[5]}%${up ? "上昇" : "低下"}`,
          true,
        );
      }
      const deployment = /恢复(\d+)点部署点数/.exec(clause);
      if (deployment) {
        const interval = /每隔(\d+)秒/.exec(previous + clause)?.[1];
        add(
          "配置コスト回復",
          "回復",
          `${interval ? `${interval}秒ごとに` : ""}配置コストを${deployment[1]}回復`,
        );
      }
      const weather = /将天气变为「([^」]+)」/.exec(clause);
      if (weather)
        add(
          "天候変化",
          "その他",
          `天候を「${keywordName(weather[1])}」に変更`,
          true,
        );
      if (weather?.[1] === "森息") {
        const forest =
          /「森息」[：:]使场上全体奇波[^。]*?每(\d+(?:\.\d+)?)秒恢复各自生命值上限(\d+(?:\.\d+)?)%/.exec(
            description,
          );
        if (forest)
          add(
            "敵味方全体HP回復",
            "回復",
            `「森の息吹」で場にいる敵味方全員のHPを${forest[1]}秒ごとに回復（各自の最大HPの${forest[2]}%）`,
            true,
          );
      }
      if (/赋予其「盛宴」/.test(clause) && /敌方/.test(previous)) {
        const feast =
          /「盛宴」[：:]持有者重伤时，为最近的敌方奇波恢复其生命值上限(\d+(?:\.\d+)?)%/.exec(
            description,
          );
        if (feast)
          add(
            "味方HP回復",
            "回復",
            `「盛宴」を付与された敵が瀕死になった時、その敵に最も近い味方のHPを回復（対象の最大HPの${feast[1]}%）`,
          );
      }
      const frost = /赋予[^\d「]*(\d+)层「寒冷」/.exec(clause);
      if (frost) {
        add("寒冷", "弱体・妨害", `寒冷を${frost[1]}層付与`, true);
        const freeze =
          /(?:^|\n)「寒冷」[：:]叠至(\d+)层时，转化为「冰冻」效果/.exec(
            description,
          );
        if (freeze)
          add("凍結", "弱体・妨害", `寒冷が${freeze[1]}層に達すると凍結`);
      }
      const shields = /护盾效果提高(\d+(?:\.\d+)?)%/.exec(clause);
      if (shields)
        add("シールド効果上昇", "強化", `シールド効果が${shields[1]}%上昇`);
      const layers = /(?:获得|累积)(\d+)层「(缘|未燃的怒火)」/.exec(clause);
      if (layers)
        add(
          "スタック獲得",
          "強化",
          `「${keywordName(layers[2])}」を${layers[1]}層獲得`,
        );
      if (/距离越远提高的攻击力越多/.test(clause)) {
        const limit = /至多提高(\d+(?:\.\d+)?)%/.exec(tail)?.[1];
        add(
          "攻撃力上昇",
          "強化",
          `敵との距離に応じて攻撃力上昇${limit ? `（最大${limit}%）` : ""}`,
        );
      }
      const status = /(?:赋予|附加|转化为)([^「]{0,16})「([^」]+)」/.exec(
        clause,
      );
      if (
        status &&
        statuses[status[2]] &&
        !/被赋予|效果的敌|效果时/.test(clause)
      ) {
        const stacks = /(\d+)层/.exec(status[1])?.[1];
        const affected = /自身与敌方/.test(status[1]) ? "自身と敵に" : "";
        add(
          statuses[status[2]],
          status[2] === "湿润" ? "その他" : "弱体・妨害",
          `${affected}${statuses[status[2]]}を${stacks ? `${stacks}層` : ""}付与`,
          true,
        );
      }
      for (const [verb, tag] of [
        ["嘲讽", "挑発"],
        ["击退", "ノックバック"],
        ["牵引", "引き寄せ"],
      ]) {
        if (new RegExp(`${verb}[^，。]{0,8}(?:敌方|敌人)`).test(clause))
          add(tag, "弱体・妨害", `敵に${tag}`, true);
      }
    }
  }
  const wind = windStacks(description);
  if (wind) {
    for (const [stat, amount] of [
      ["特殊スキルダメージ", wind.damage],
      ["エネルギー回復量", wind.energy],
    ]) {
      effects.push({
        tag: `${stat}上昇`,
        category: "強化",
        detail: `「蓄風」1スタックにつき${stat}が${amount}%上昇・最大${wind.max}スタック`,
      });
    }
  }
  return effects;
}
