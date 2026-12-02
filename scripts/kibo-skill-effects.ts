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
  治疗效果: "HP回復効果",
  受治疗效果: "HPの被回復量",
  获得的治疗效果: "HPの被回復量",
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
const allyAffinity = /^若友方(?:奇波)?为([火水木地冰风雷光暗])属性$/;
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

const hitSubjects: Record<string, string> = {
  "": "攻撃",
  该次攻击: "この攻撃",
  攻击: "攻撃",
  俯冲攻击: "急降下攻撃",
  自身奇波特技: "自身の特殊スキル",
  该奇波特技: "特殊スキル",
  光体: "光弾",
  光束与冰锥: "光線と氷のつらら",
  正中的火翎: "中央の炎羽",
  大雪球: "大きな雪玉",
  小雪球: "小さな雪玉",
  大冰晶: "大きな氷晶",
  小冰晶: "小さな氷晶",
  小冰锥: "小さな氷柱",
  炸弹: "爆弾",
  光束: "光線",
  光矛: "光の槍",
  雷光: "雷光",
  火焰: "炎",
  星光弹: "星光弾",
  暗影球: "暗影球",
  龙卷风: "竜巻",
  水环: "水の輪",
};
const activationPhrases: Record<string, string> = {
  施放特技时: "特殊スキル発動時",
  处于待部署状态时: "待機中",
  待部署期间: "待機中",
  进入战斗时: "戦闘開始時",
  战斗开始时: "戦闘開始時",
  战斗开始后: "戦闘開始時",
  首次部署时: "初回配置時",
  部署时: "配置時",
  登场时: "配置時",
  友方奇波施放奇波特技后: "味方キボの特殊スキル発動後",
  且敌方接触护盾时会触发护盾的反击爆炸:
    "敵がシールドに触れ、反撃の爆発が発生した時",
  每次接触地面后会溅出浪花并反弹:
    "地面に触れて水しぶきが上がり、水弾が跳ね返るたび",
  并在发射后引爆地面的冰痕: "氷の光線を放った後、地面の氷の跡を起爆",
  短暂延迟后印记爆开: "少し遅れて刻印が爆発した時",
  短时间后标记炸开: "少し遅れてマークが爆発した時",
  短暂延迟后爆发能量: "少し遅れてエネルギーが爆発した時",
  冰矛会在落地后爆炸: "氷の槍が着地して爆発した時",
  冰矛落地后爆炸: "氷の槍が着地して爆発した時",
  巨石落地后爆炸: "巨石が着地して爆発した時",
  片刻后雷矛爆炸: "少し遅れて雷の槍が爆発した時",
  "一段时间后大、小雷球同时爆炸": "一定時間後に大小の雷球が同時に爆発",
  并在接触地面后长出荆棘: "地面に触れて茨が生えた時",
  并在扫射结束后引爆: "掃射終了後に残り火が爆発",
  并在第二次扫射结束后引爆: "2回目の掃射後に残り火が爆発",
  暗球落地后将反弹: "暗黒の球が着地して跳ね返った時",
  陨石落地后向前滚动: "隕石が着地して前方へ転がった時",
  滚动一段时间后陨石爆炸: "隕石がしばらく転がって爆発した時",
  积蓄能量后爆发: "力を溜めて爆発した時",
  起飞后向敌方俯冲: "飛び上がって敵に急降下した時",
  蓄力后向前持续发射强力射线: "力を溜めて前方に光線を放ち続ける間",
  空中蓄力后向前冲刺: "空中で力を溜め、前方へ突進した時",
  跃至空中蓄力后向前冲刺: "空中で力を溜め、前方へ突進した時",
  如果范围内没有其他友方奇波: "範囲内にほかの味方キボがいない時",
  "若已获得「缘聚」效果": "自身が「繋がる縁」を持っている時",
  "当自身处于「高热」状态时": "自身が「高熱」状態の時",
  当自身在场: "自身が場にいる間",
  水泡命中敌方后爆炸: "水泡が敵に命中して爆発するたび",
  水泡命中敌方后会爆炸: "水泡が敵に命中して爆発するたび",
  荆棘命中敌方后爆炸并施放地刺:
    "追尾する茨が敵に命中するたびに爆発し、岩柱突きが発生",
  短暂预警后: "短い予告の後",
  蓄力一段时间后: "しばらく力を溜めた後",
  到达最远距离后: "最大射程に達した時",
  风暴区域消散时: "嵐の領域が消えた時",
  区域消散时: "領域が消えた時",
  雾气消散时: "霧が消えた時",
  陨石滚动与爆炸时: "隕石が転がった時と爆発した時",
  结束时: "効果終了時",
  持续时间结束后: "効果終了時",
  演奏结束时: "演奏終了時",
};

function activationCondition(
  clause: string,
  previous: string,
  skillId: string,
  description: string,
): string | undefined {
  function unknownCondition(): never {
    throw new Error(
      `未対応のスキル発動条件（スキルID ${skillId || "不明"}）: ${clause}`,
    );
  }
  const stacks = /^(\d+)层[:：]/.exec(clause);
  if (stacks) {
    const extra = activationCondition(
      clause.slice(stacks[0].length),
      previous,
      skillId,
      description,
    );
    return [`${stacks[1]}スタック時`, extra].filter(Boolean).join("・");
  }
  const mark = /^(获得|消耗)(\d+)枚([火水木地冰风雷光暗])印记[时后]$/.exec(
    clause,
  );
  if (mark)
    return `${elements[mark[3]]}の刻印を${mark[2]}枚${mark[1] === "获得" ? "獲得" : "消費"}した時`;
  const enemies = /^爆炸每命中(\d+)名敌方$/.exec(clause);
  if (enemies) {
    const explosions = /震波至多造成(\d+)次爆炸/.exec(previous);
    return `${explosions ? `衝撃波が最大${explosions[1]}回爆発し、` : ""}爆発が敵${enemies[1]}体に命中するごとに`;
  }
  const castsBeforeChange = /^每发动(\d+)次该技能$/.exec(clause);
  if (castsBeforeChange)
    return `このスキルを${castsBeforeChange[1]}回発動した後`;
  const changedCast = /^第(\d+)次改为朝敌方发射(\d+)枚旋风弹$/.exec(clause);
  if (changedCast) {
    const casts = /^每发动(\d+)次该技能$/.exec(previous);
    return `${casts ? `${casts[1]}回発動した後、` : ""}${changedCast[1]}回目は旋風弾${changedCast[2]}発に置き換わる`;
  }
  const highHp = /^当自身生命值高于(\d+(?:\.\d+)?)%时$/.exec(clause);
  if (highHp) return `自身のHPが${highHp[1]}%を超えている時`;
  if (Object.hasOwn(activationPhrases, clause))
    return activationPhrases[clause];
  if (clause === "若敌方已被赋予「湿润」效果") {
    if (previous.includes("对敌方造成伤害时"))
      return `${previous.includes("接下来一段时间内") ? "特殊スキル発動後の一定時間、" : ""}湿気が付与された敵に自身がダメージを与えた時`;
    return "敵に湿気が付与されている時";
  }
  if (clause === "若自身拥有「湿润」效果")
    return previous.includes("对敌方造成伤害时")
      ? "自身が湿気状態で敵にダメージを与えた時"
      : "自身が湿気状態の時";
  const threshold = /^若敌方被赋予的「腐蚀」效果达(\d+)层及以上$/.exec(clause);
  if (threshold)
    return `この攻撃が命中した敵に腐食が${threshold[1]}スタック以上ある時`;
  if (
    /^若(?:被命中的敌方已被赋予「腐蚀」效果|命中的敌方持有「腐蚀」)$/.test(
      clause,
    )
  )
    return "腐食状態の敵に命中した時";
  const affinity = allyAffinity.exec(clause);
  if (affinity) return `味方が${elements[affinity[1]]}属性の場合`;
  const stackThreshold =
    /^当「(怒火|蓄风)」(?:累积达到|效果叠至)一定层数后$/.exec(clause);
  if (stackThreshold)
    return `「${keywordName(stackThreshold[1])}」が指定のスタック数に達した時`;
  if (
    /如果|若|当(?!前)|只要|只有|只对|一旦|除非|假如|仅[在对]|倘使|每逢|(?:情况|条件|前提|状态)下|才|且/.test(
      clause,
    )
  )
    unknownCondition();
  if (
    /^(?:并?使(?:场上友方奇波|其)|并)获得\d+层增益效果：处于待部署状态时$/.test(
      clause,
    )
  )
    return "待機中";
  if (
    /^重伤时(?:$|使[火水木地冰风雷光暗友方属性奇波]+恢复\d+点能量$)/.test(
      clause,
    )
  )
    return "重傷時";
  if (/^(?:自身)?在场时(?:每隔\d+秒)?$/.test(clause)) return "自身が場にいる間";
  if (
    /^(?:(?:并在\d+(?:\.\d+)?秒内|自身)?(?:每次)?)受到伤害[时后](?:$|累积\d+层「未燃的怒火」$|为自身恢复生命值$)/.test(
      clause,
    )
  )
    return "被ダメージ時";
  if (/^(?:自身)?造成暴击伤害[时后]$/.test(clause))
    return "会心ダメージを与えた時";
  const damageTrigger =
    /^(?:并使自身在接下来一段时间内|自身)?(?:每次)?(对(?:被赋予「([^」]+)」效果的)?敌方)?造成(?:([火水木地冰风雷光暗])属性)?伤害[时后]$/.exec(
      clause,
    );
  if (damageTrigger) {
    const [, enemy, status, element] = damageTrigger;
    if (status && !statuses[status]) unknownCondition();
    return `${status ? `${statuses[status]}状態の敵に` : enemy ? "敵に" : ""}${element ? `${elements[element]}属性` : ""}ダメージを与えた時`;
  }
  const hpLost = /^自身生命值每降低(\d+(?:\.\d+)?)%$/.exec(clause);
  if (hpLost) return `自身のHPが${hpLost[1]}%低下するごとに`;
  if (/^持有该护盾的友方奇波/.test(clause))
    return "味方キボがこのシールドを所持している間";
  const hp = /^自身生命值(首次)?低于(\d+(?:\.\d+)?)%时$/.exec(clause);
  if (hp) return `自身のHPが${hp[1] ? "初めて" : ""}${hp[2]}%を下回った時`;
  const cleared = /^每次清除「([^」]+)」后(?:提高自身[\d.]+%攻击力)?$/.exec(
    clause,
  );
  if (cleared && statuses[cleared[1]])
    return `${statuses[cleared[1]]}を解除するたび`;
  const use =
    /^(?:自身)?(?:每次)?(?:施放|释放)奇波特技([时后])(?=$|使自身攻击力提高[\d.]+%$|受到本奇波生命上限[\d.]+%的伤害$|恢复\d+点部署点数$)/.exec(
      clause,
    );
  const uses = /^(前|第)(\d+)次(?:施放|释放)奇波特技后$/.exec(clause);
  if (uses)
    return `${uses[1] === "第" ? "第" : "初回から"}${uses[2]}回目の特殊スキル発動後`;
  if (use) return use[1] === "后" ? "特殊スキル発動後" : "特殊スキル発動時";
  if (/^雷弹命中(?:目标|敌方)后引爆$/.test(clause))
    return "高速雷弾が敵に命中して爆発した時";
  if (clause.startsWith("首次命中敌方时") && previous.includes("种子"))
    return "種が初めて敵に命中した時";
  if (clause.startsWith("分裂后的种子每次"))
    return "種が敵に命中して分裂・爆発した後、分裂した種が敵に命中するたび";
  const casts = /^每施放(\d+)次本技能/.exec(clause);
  if (casts) return `このスキルを${casts[1]}回発動するごとに`;
  if (clause === "生命值全满的友方奇波受到治疗时")
    return `${previous.includes("当自身在场") ? "自身が場にいる間、" : ""}HPが満タンの味方キボがHP回復を受けた時`;
  if (clause === "命中敌方后分裂为多颗种子并爆炸")
    return "種が敵に命中し、複数の種に分裂して爆発した時";
  if (clause === "命中敌方后一定时间内爆炸") {
    const repeats = /每施放(\d+)次本技能/.exec(previous)?.[1];
    return `${repeats ? `このスキルを${repeats}回発動するごとに、` : ""}追加のチャージ暗星が敵に命中してから一定時間内に爆発`;
  }
  if (clause === "每个小火球命中敌方或地面后")
    return "小火球が敵または地面に命中した時";
  if (/^命中敌方后炸开并射出\d+个小冰晶$/.test(clause))
    return "大きな氷晶が敵に命中して破裂し、小さな氷晶を放った時";
  if (
    clause === "「怒火」效果达一定层数后" ||
    (clause === "效果达一定层数后" && previous === "「怒火」")
  )
    return "「怒火」が指定のスタック数に達した時";
  const attackCount = /^(第|累计攻击)(\d+)(?:次攻击时|次后)$/.exec(clause);
  if (attackCount)
    return attackCount[1] === "第"
      ? `${attackCount[2]}回目の攻撃時`
      : `累計${attackCount[2]}回攻撃した後`;
  if (clause.includes("每次命中时") && previous.includes("荆棘命中敌方后爆炸"))
    return "追尾する茨が敵に命中するたびに爆発し、岩柱突きが発生";
  if (clause.startsWith("水环命中敌方时") && previous.includes("消耗「湿润」"))
    return "自身が湿気状態で敵にダメージを与えた時";
  if (clause.startsWith("火种在一段时间后或有敌方靠近时爆炸"))
    return "火種が一定時間後または敵の接近時に爆発";
  if (clause.startsWith("并在命中后使自身获得")) return "攻撃が命中した時";
  if (clause.startsWith("下一次时耀星转化为耀星基点"))
    return "次の発動で耀星が耀星基点に変わった時";
  if (/^(?:大)?冰锥炸裂后造成/.test(clause)) return "氷柱が破裂した時";
  if (clause.startsWith("每颗种子穿过敌方时")) return "種が敵を貫通するたび";
  if (clause.startsWith("每次弹地时")) return "地面で跳ねるたび";
  if (clause.startsWith("落地时造成")) return "着地した時";
  if (
    clause.startsWith("每个初始小火球") ||
    clause.startsWith("分裂后的小火球")
  ) {
    const split =
      /施放(\d+)个小火球[^。]*。每个小火球命中敌方或地面后，再分裂出(\d+)个小火球/.exec(
        description,
      );
    if (split)
      return clause.startsWith("每个初始")
        ? `最初に放つ小火球${split[1]}個の命中時`
        : `小火球が敵または地面に命中し、分裂した${split[2]}個の小火球が最も近い敵を追尾`;
  }
  if (/^[大小]冰晶命中敌方时/.test(clause)) {
    const split =
      /累计攻击(\d+)次后，下一次攻击会发射(\d+)个大冰晶，命中敌方后炸开并射出(\d+)个小冰晶/.exec(
        description,
      );
    if (split)
      return `累計${split[1]}回攻撃した次の攻撃で放つ大きな氷晶${split[2]}個が敵に命中${clause.startsWith("小") ? `して砕け、小さな氷晶${split[3]}個が命中した時` : "した時"}`;
  }
  const hit =
    /^(?:每[枚束道根团个颗])?(.*?)(每次)?命中(敌方|目标|地面|友方奇波|奇波)?[时后](?=$|至多造成|造成|爆炸|停止前进|对|炸开|恢复|留下)/.exec(
      clause,
    );
  if (hit) {
    const name = hit[1] ?? "";
    if (!Object.hasOwn(hitSubjects, name)) unknownCondition();
    const subject = hitSubjects[name];
    const targets: Record<string, string> = {
      地面: "地面に",
      友方奇波: "味方キボに",
      奇波: "キボに",
      敌方: "敵に",
      目标: "対象に",
    };
    const target = targets[hit[3]] ?? "";
    return `${subject}が${target}命中${hit[2] || clause.startsWith("每") ? "するたび" : "した時"}`;
  }
  if (
    /^[大小]雷球每次对范围内敌方造成/.test(clause) &&
    description.includes("一段时间后大、小雷球同时爆炸")
  )
    return `一定時間後に大小の雷球が同時に爆発した時の${clause.startsWith("大") ? "大" : "小"}雷球の攻撃`;
  if (clause.startsWith("每个小火球造成") && previous.includes("向后方溅射"))
    return "大火球の爆発で後方に飛び散った小火球の攻撃";
  if (/^落地(?:后)?爆炸造成/.test(clause))
    return previous.includes("每个小火球")
      ? "小火球が着地して爆発した時"
      : "着地して爆発した時";
  if (/^从中发射大量暗星后再发射\d+颗巨大暗星$/.test(clause)) {
    const casts = /^每施放(\d+)次本技能/.exec(previous);
    if (casts && previous.includes("暗影之门"))
      return `このスキルを${casts[1]}回発動するごとに`;
    return "大量の暗星を放った後、巨大な暗星を放つ";
  }
  const maturity = /^(\d+)秒后麦种成熟$/.exec(clause);
  if (maturity) return `麦の種は${maturity[1]}秒後に成熟`;
  const bounces = /^大雪球会在最多(\d+)次弹地后消失$/.exec(clause);
  if (bounces) return `大きな雪玉が最大${bounces[1]}回跳ねて消えるまで`;
  if (/^短暂蓄力后朝前方发射\d+颗弹跳暗球$/.test(clause))
    return "短く力を溜めて、跳ね返る暗黒の球を前方へ放つ";
  const fullStacks = /^叠满(\d+)层后$/.exec(clause);
  if (fullStacks) return `${fullStacks[1]}スタックに達した時`;
  if (/(?<!同)时(?!间)|(?<![随之最先然背身向前])后(?![方排])/.test(clause))
    unknownCondition();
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
      /(?:^|(?<=[。；]))\s*「[^」\n]+」[：:][^。；\n]*(?:；战斗开始\d+秒后，自身进入「高热」状态，暴击率提高[\d.]+%)?/gmu,
      "",
    )
    .replace(
      /。(?=（至多累计|至多可叠加\d+层|该效果每\d+(?:\.\d+)?秒(?:至多可|至多|最多)触发(?:1|一)次)/g,
      "，",
    )
    .split(/[。；\n]/u);
  for (const [sentenceIndex, sentence] of sentences.entries()) {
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
      condition =
        activationCondition(
          clause.replace(accumulation, "").trim(),
          previous,
          skillId,
          description,
        ) ?? condition;
      if (clause.startsWith("则") && !condition)
        throw new Error(
          `スキルID ${skillId || "不明"} の「${clause}」に対応する発動条件を特定できません: ${previousClause}`,
        );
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
      const clearsWet =
        previousClause.includes("敌方已被赋予「湿润」") &&
        clause.includes("清除该效果");
      const consumesWet = sentence.includes("消耗「湿润」");
      const hits = [
        ...clause.matchAll(
          /(?:造成|将(?:撞击)?伤害替换为)(至多|最多|等同于)?(?:([\d一二两三四五六七八九十]+)次)?(?:无视(\d+(?:\.\d+)?)%防御的)?((?:(?:本奇波|自身|其|目标)?(?:攻击力|生命值?上限|最大生命值|防御力)的?)?\d+(?:\.\d+)?%(?:(?:本奇波|自身|其|目标)?(?:攻击力|生命值?上限|最大生命值|防御力))?)的?(大范围|范围|直线)?([火水木地冰风雷光暗无])属性伤害(?!时|后|提高|降低|加成|的[敌目])/g,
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
        const foxFire =
          /^则会额外射出(?:(\d+)团灵狐火焰)?[和与]?(?:(\d+)团强化灵狐火焰)?$/.exec(
            previousClause,
          );
        const bonusStacks = /^则每(\d+)层「腐蚀」效果额外/.exec(lead);
        const clearedStacks = /^每(\d+)层「(腐蚀|破甲)」/.exec(lead);
        const darkStarFragment =
          previous.includes("蓄能暗星") &&
          previous.includes("命中敌方后一定时间内爆炸") &&
          previousClause.includes("炸出");
        const damage = clearsWet
          ? `その効果を解除し、${multiplier}分の${elements[element]}属性ダメージを追加で与える`
          : [
              consumesWet && lead.includes("水龙卷")
                ? "自身の湿気を消費し、自身の位置から敵へ進む水の竜巻で攻撃"
                : "",
              consumesWet && lead.includes("水环命中敌方")
                ? "湿気を消費して発生させた水の輪が敵に命中"
                : "",
              bonusStacks
                ? `敵の腐食${bonusStacks[1]}スタックにつき追加ダメージ`
                : "",
              clearedStacks &&
              previous.includes(`「${clearedStacks[2]}」层数`) &&
              previous.includes("清除")
                ? `解除した${statuses[clearedStacks[2]]}${clearedStacks[1]}スタックにつき`
                : "",
              clause.includes("伤害替换为")
                ? "体当たりのダメージを置き換える"
                : "",
              previous.includes("暗影之门")
                ? "自身の上空の暗影の門から大量の暗星、続けて巨大な暗星1個を追加で放つ"
                : "",
              darkStarFragment
                ? "チャージ暗星の爆発で飛び散った複数の暗星"
                : "",
              foxFire
                ? `${[
                    foxFire[1] && `霊狐の炎${foxFire[1]}発`,
                    foxFire[2] && `強化した霊狐の炎${foxFire[2]}発`,
                  ]
                    .filter(Boolean)
                    .join("と")}を追加で発射`
                : "",
              `${elements[element]}属性`,
              `${eachProjectile ? `${projectile}1${unit}につき` : ""}${frequency}${multiplier}${basis ? "分" : ""}${times}`,
              launch && !foxFire
                ? `${extra ? "次回の特殊スキルで" : ""}${projectile}${launch}${unit}を${extra ? "追加で" : ""}発射`
                : "",
              ...extraLimits,
              damageShapes[shape] ||
                (previousClause === "造成范围伤害" ||
                (foxFire && lead.includes("范围内敌方"))
                  ? "範囲"
                  : ""),
              /共(?:计)?$/.test(lead) ? "合計" : "",
              total ? `計${total}回` : "",
              maxCount ? `最大${maxCount}回` : "",
              ignoredDefense ? `防御力を${ignoredDefense}%無視` : "",
            ]
              .filter(Boolean)
              .join("・");
        const sustained = Boolean(frequency || eachProjectile);
        add("ダメージ", "攻撃", damage, sustained);
        if (clearsWet) add("湿気解除", "特殊スタック", damage, sustained);
        if (consumesWet && lead.includes("水龙卷"))
          add("湿気消費", "特殊スタック", damage, sustained);
      }
      if (/架势槽造成[^，。]*伤害/.test(clause)) {
        const amount = clause.includes("大量") ? "大きな" : "";
        add("体勢ゲージダメージ", "攻撃", `敵の体勢ゲージに${amount}ダメージ`);
      } else if (
        !hits.length &&
        !(clause === "造成范围伤害" && /造成[^，]*属性伤害/.test(tail)) &&
        /造成[^，。]{0,40}伤害(?!提高|降低|加成)/.test(clause) &&
        !/造成的|造成[^，。]{0,35}伤害(?:[时后]|的敌|的目标)|造成伤害的/.test(
          clause,
        )
      ) {
        const el = /([火水木地冰风雷光暗无])属性伤害/.exec(clause);
        add(
          "ダメージ",
          "攻撃",
          previousClause.includes("清空「腐蚀」层数") && hpBasis(clause)
            ? `腐食をすべて解除し、${hpBasis(clause)}分のダメージ`
            : el
              ? `${elements[el[1]]}属性ダメージ`
              : "ダメージを与える",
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
            ? "自身のHP回復"
            : healed === "敵"
              ? "敵のHP回復"
              : healed
                ? "味方のHP回復"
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
            ? "ダメージを与えた時に湿気を消費して水の輪を発生"
            : "";
        if (corrosion)
          recoveryCondition = /自身与目标敌方/.test(previous)
            ? `特殊スキルが敵に命中した時、自身とその敵の腐食${corrosion[1]}スタックにつき`
            : `解除した腐食${corrosion[1]}スタックにつき`;
        if (ends) recoveryCondition = "効果終了時";
        const detail = [
          waterRing ? "水の輪が命中した時" : "",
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
            "自身のHP回復",
            "回復",
            `水の輪が自身に命中した時・自身のHPを回復（${amount}の2倍）`,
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
        const consumesWetHere = clause.includes("消耗「湿润」");
        const shield = `${consumesWetHere ? "自身の湿気を消費し、" : ""}${clause.includes("场上友方") ? "場にいる味方に" : target ? `${target}に` : ""}シールドを${clause.includes("额外获得") ? "追加で" : ""}付与${amount ? `（${amount}）` : ""}`;
        add("シールド付与", "強化", shield, true);
        if (consumesWetHere) add("湿気消費", "特殊スタック", shield, true);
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
        const affinity = allyAffinity.exec(previousClause);
        const receivedRecovery =
          name === "受治疗效果" || name === "获得的治疗效果";
        const statTarget = receivedRecovery
          ? (clauses
              .slice(0, i + 1)
              .filter((part) => !part.startsWith("若"))
              .map((part) =>
                /(?:范围|领域)内友方/.test(part)
                  ? "範囲内の味方"
                  : recipient(part),
              )
              .findLast(Boolean) ?? (affinity ? "味方" : ""))
          : target;
        const harmful = name === "受到的伤害" ? !reduce : reduce;
        const next = /下次奇波特技/.test(clause)
          ? "次回の"
          : /本次奇波特技/.test(clause)
            ? "今回の"
            : "";
        const change = reduce ? "低下" : "上昇";
        let statLabel = stats[name];
        let statDetail = `${statTarget ? `${statTarget}の` : ""}${next}${statLabel}`;
        if (receivedRecovery) {
          if (statTarget.includes("味方")) statLabel = "味方のHP回復効果";
          const subject = affinity
            ? statTarget.replace(/味方$/u, `${elements[affinity[1]]}属性の味方`)
            : statTarget || "対象";
          statDetail = `${subject}が受ける${next}HP回復量`;
        } else if (name === "治疗效果") {
          const healer = statTarget || "自身";
          statLabel = `${healer}のHP回復効果`;
          statDetail = `${healer}が与える${next}HP回復量`;
        }
        add(
          statLabel + change,
          harmful ? "弱体・妨害" : "強化",
          `${statDetail}が${amount || reverseAmount || leadingAmount}%${clause.includes("额外") || affinity ? "追加で" : ""}${change}`,
          true,
          receivedRecovery && affinity ? "" : condition,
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
      if (
        weather?.[1] === "阴雨" &&
        /「阴雨」[：:][^。]*场上全体奇波每秒获得「湿润」/.test(description)
      )
        add(
          "湿気付与",
          "特殊スタック",
          "「陰雨」で場にいる敵味方すべてのキボに毎秒湿気を付与",
          true,
        );
      if (clause.includes("消耗「湿润」") && clause.includes("水环"))
        add(
          "湿気消費",
          "特殊スタック",
          "自身の湿気を消費し、自身の位置に広がる水の輪を発生させる",
        );
      if (/使周围友方奇波获得「湿润」/.test(clause))
        add("湿気付与", "特殊スタック", "周囲の味方キボに湿気を付与");
      if (weather?.[1] === "森息") {
        const forest =
          /「森息」[：:]使场上全体奇波[^。]*?每(\d+(?:\.\d+)?)秒恢复各自生命值上限(\d+(?:\.\d+)?)%/.exec(
            description,
          );
        if (forest)
          add(
            "敵味方全員のHP回復",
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
            "味方のHP回復",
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
      if (layers) {
        const name = keywordName(layers[2]);
        add(
          `${name}獲得`,
          "特殊スタック",
          `「${name}」を${layers[1]}スタック獲得`,
        );
      }
      if (
        clause === "获得相同层数的「怒火」" &&
        previousClause === "清除所有「未燃的怒火」层数"
      )
        add(
          "怒火獲得",
          "特殊スタック",
          "「くすぶる怒火」をすべて消費して同じ数の「怒火」を獲得",
          false,
          "特殊スキル発動時",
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
          status[2] === "湿润" ? "湿気付与" : statuses[status[2]],
          status[2] === "湿润" ? "特殊スタック" : "弱体・妨害",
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
    effects.push({
      tag: "蓄風獲得",
      category: "特殊スタック",
      detail: `特殊スキル発動後・「蓄風」を${wind.gain}スタック獲得・最大${wind.max}スタック`,
    });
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
