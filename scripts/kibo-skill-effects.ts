import type { KiboSkillEffect } from "../src/lib/kibo-skill-effects.ts";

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
  暴击率: "会心率",
  暴击伤害: "会心ダメージ",
  移动速度: "移動速度",
  生命值上限: "最大HP",
  受到的伤害: "被ダメージ",
  造成的伤害: "与ダメージ",
  治疗效果: "回復効果",
};
const statuses: Record<string, string> = {
  冰冻: "凍結",
  中毒: "毒",
  灼烧: "やけど",
  减速: "減速",
  感电: "感電",
  裂伤: "裂傷",
  腐蚀: "腐食",
  点燃: "発火",
};

function recipient(clause: string) {
  if (/友方全体|全体友方/.test(clause)) return "味方全体";
  if (/友方|搭档/.test(clause))
    return clause.includes("搭档") ? "パートナー" : "味方";
  if (/(?:为|使)自身|使本奇波|自身(?:每秒|获得|攻击力)|^自身/.test(clause))
    return "自身";
  if (/敌方|敌人/.test(clause)) return "敵";
  return "";
}

function hpBasis(text: string) {
  const match =
    /(?:(本奇波|各自|自身|其))?(生命值?上限|攻击力|防御力|本次伤害量)(\d+(?:\.\d+)?)%/.exec(
      text,
    );
  if (match) {
    const subject =
      (
        {
          本奇波: "このキボの",
          各自: "対象の",
          自身: "自身の",
          其: "対象の",
        } as Record<string, string>
      )[match[1]] ?? "";
    const stat = match[2].startsWith("生命")
      ? "最大HP"
      : match[2] === "本次伤害量"
        ? "今回のダメージ"
        : stats[match[2]];
    return `${subject}${stat}の${match[3]}%`;
  }
  const reverse =
    /(\d+(?:\.\d+)?)%(?:本奇波|自身)?(攻击力|防御力|生命值?上限)/.exec(text);
  return reverse
    ? `${reverse[2].startsWith("生命") ? "最大HP" : stats[reverse[2]]}の${reverse[1]}%`
    : "";
}

function activationCondition(clause: string) {
  if (/处于待部署状态时|待部署期间/.test(clause)) return "待機中";
  if (/进入战斗时|战斗开始[时后]/.test(clause)) return "戦闘開始時";
  if (/(?:施放|释放)奇波特技[时后]/.test(clause)) return "特殊スキル発動時";
  if (/如果|若|当.+时|命中.+后|每次受到伤害后/.test(clause))
    return "条件成立時";
}

export function readSkillEffects(description: string): KiboSkillEffect[] {
  const effects: KiboSkillEffect[] = [];
  for (const sentence of description.split(/[。；\n]/u)) {
    if (/^\s*「[^」]+」[：:]/.test(sentence)) continue;
    const clauses = sentence.split(/[，,]/u);
    let condition = "";
    for (const [i, clause] of clauses.entries()) {
      const target = recipient(clause);
      const previous = clauses.slice(0, i).join("，");
      const tail = clauses[i + 1] ?? "";
      const duration = /^持续(\d+(?:\.\d+)?)秒/.exec(tail)?.[1];
      condition = activationCondition(clause) ?? condition;
      function add(
        tag: string,
        category: KiboSkillEffect["category"],
        text: string,
        sustained = false,
      ) {
        const detail = [
          condition,
          text,
          sustained && duration ? `${duration}秒間` : "",
        ]
          .filter(Boolean)
          .join("・");
        if (!effects.some((e) => e.tag === tag && e.detail === detail))
          effects.push({ tag, category, detail });
      }
      for (const mark of clause.matchAll(
        /(获得|消耗)(\d+)枚([火水木地冰风雷光暗])印记(?!时|后)/g,
      )) {
        const gain = mark[1] === "获得";
        const name = `${elements[mark[3]]}の刻印`;
        add(
          name + (gain ? "付与" : "消費"),
          "刻印",
          `${gain && target ? `${target}に` : ""}${name}を${mark[2]}枚${gain ? "付与" : "消費"}`,
        );
      }
      const hits = [
        ...clause.matchAll(
          /造成(至多|最多|等同于)?(?:(\d+)次)?(\d+(?:\.\d+)?)%(?:(攻击力|生命值?上限|防御力)的)?([火水木地冰风雷光暗无])属性伤害/g,
        ),
      ];
      for (const [, limit, count, amount, stat, element] of hits) {
        const basis = stat?.startsWith("生命") ? "最大HP" : stats[stat];
        const prefix = limit === "至多" || limit === "最多" ? "最大" : "";
        const times = count && count !== "1" ? ` × ${count}回` : "";
        add(
          "ダメージ",
          "攻撃",
          `${elements[element]}属性・${basis ? `${basis}の` : ""}${prefix}${amount}%${basis ? "分" : ""}${times}`,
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
      if (
        /恢复[^，。]*(?:生命值|的生命)/.test(clause) &&
        !/恢复量为/.test(clause)
      ) {
        const before = clause.split("恢复")[0];
        const healed =
          recipient(before) ||
          (/^恢复友方全体|恢复友方全体/.test(clause)
            ? "味方全体"
            : /恢复自身/.test(clause)
              ? "自身"
              : /搭档/.test(previous)
                ? "パートナー"
                : "");
        const tag =
          healed === "自身"
            ? "自身HP回復"
            : healed === "敵"
              ? "敵HP回復"
              : healed
                ? "味方HP回復"
                : "HP回復";
        const amount = hpBasis(clause);
        add(
          tag,
          "回復",
          `${healed ? `${healed}の` : ""}HPを回復${amount ? `（${amount}）` : ""}`,
          true,
        );
      }
      const energy = /恢复(\d+(?:\.\d+)?)(点|%)?能量/.exec(clause);
      if (energy)
        add(
          "エネルギー回復",
          "回復",
          `${target ? `${target}の` : ""}エネルギーを${clause.includes("每秒") ? "毎秒" : ""}${energy[1]}${energy[2] === "%" ? "%" : ""}回復`,
          true,
        );
      if (/(?:获得|展开)[^，。]{0,26}护盾(?!效果)/.test(clause)) {
        const amount = hpBasis(clause);
        add(
          "シールド付与",
          "強化",
          `${target ? `${target}に` : ""}シールドを付与${amount ? `（${amount}）` : ""}`,
          true,
        );
      }
      for (const change of clause.matchAll(
        /(攻击力|防御力|防御穿透|暴击率|暴击伤害|移动速度|生命值上限|受到的伤害|造成的伤害|治疗效果)(提高|降低)(\d+(?:\.\d+)?)%/g,
      )) {
        const reduce = change[2] === "降低";
        const tag = stats[change[1]] + (reduce ? "低下" : "上昇");
        const harmful = change[1] === "受到的伤害" ? !reduce : reduce;
        add(
          tag,
          harmful ? "弱体・妨害" : "強化",
          `${target ? `${target}の` : ""}${stats[change[1]]}が${change[3]}%${reduce ? "低下" : "上昇"}`,
          true,
        );
      }
      const elementChange =
        /(造成的|受到的)(非?)([火水木地冰风雷光暗])属性伤害(提高|降低)(\d+(?:\.\d+)?)%/.exec(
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
          "配置ポイント回復",
          "回復",
          `${interval ? `${interval}秒ごとに` : ""}配置ポイントを${deployment[1]}回復`,
        );
      }
      const weather = /将天气变为「([^」]+)」/.exec(clause);
      if (weather)
        add("天候変化", "その他", `天候を「${weather[1]}」に変更`, true);
      const frost = /赋予其(\d+)层「寒冷」/.exec(clause);
      if (frost) add("寒冷", "弱体・妨害", `寒冷を${frost[1]}層付与`);
      const shields = /护盾效果提高(\d+(?:\.\d+)?)%/.exec(clause);
      if (shields)
        add("シールド効果上昇", "強化", `シールド効果が${shields[1]}%上昇`);
      const layers = /(?:获得|累积)(\d+)层「(缘|未燃的怒火)」/.exec(clause);
      if (layers)
        add("スタック獲得", "強化", `「${layers[2]}」を${layers[1]}層獲得`);
      if (/距离越远提高的攻击力越多/.test(clause)) {
        const limit = /至多提高(\d+(?:\.\d+)?)%/.exec(tail)?.[1];
        add(
          "攻撃力上昇",
          "強化",
          `敵との距離に応じて攻撃力上昇${limit ? `（最大${limit}%）` : ""}`,
        );
      }
      const status =
        /(?:赋予|附加|转化为)[^「]{0,16}「(冰冻|中毒|灼烧|减速|感电|裂伤|腐蚀|点燃)」/.exec(
          clause,
        );
      if (status && !/被赋予|效果的敌|效果时/.test(clause))
        add(
          statuses[status[1]],
          "弱体・妨害",
          `${statuses[status[1]]}を付与`,
          true,
        );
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
  return effects;
}
