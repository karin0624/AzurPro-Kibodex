import assert from "node:assert/strict";
import test from "node:test";
import { readSkillEffects } from "../scripts/kibo-skill-effects.ts";

import { readSkillKeywords } from "../scripts/kibo-skill-keywords.ts";

test("特性が発動する間隔をダメージと回復の両方に適用する", () => {
  const effects = readSkillEffects(
    "对敌方造成伤害时，水环命中敌方时造成120%攻击力的水属性伤害，命中友方奇波时恢复本奇波60%攻击力的生命值。该效果每4秒至多可触发1次。",
  );
  assert.deepEqual(
    effects.map(({ tag }) => tag),
    ["ダメージ", "味方のHP回復"],
  );
  assert.ok(effects.every(({ detail }) => detail.endsWith("4秒につき最大1回")));
});

test("螺旋風刃の通常戦闘とキボファイトの倍率・頻度・時間を保持する", () => {
  const battle = readSkillEffects(
    "甩尾放出3枚螺旋风刃，攻击同一敌方，每枚风刃每0.5秒造成116.3%攻击力的风属性伤害，每枚风刃持续3秒。",
  );
  const fight = readSkillEffects(
    "甩尾放出3枚螺旋风刃，持续攻击同一敌方。每枚风刃每0.5秒造成53%攻击力的风属性伤害，持续3秒。",
  );
  assert.deepEqual(
    [battle[0]?.detail, fight[0]?.detail],
    [
      "風属性・風刃1枚につき0.5秒ごとに攻撃力の116.3%分・風刃3枚を発射・3秒間",
      "風属性・風刃1枚につき0.5秒ごとに攻撃力の53%分・風刃3枚を発射・3秒間",
    ],
  );
});

test("ダメージ倍率の上限とヒット回数の上限を区別する", () => {
  const effects = readSkillEffects(
    "对敌方至多造成2266.8%攻击力的冰属性伤害。对周边敌方造成至多4次357.7%攻击力的雷属性伤害。至多对敌方造成729.5%攻击力的范围雷属性伤害。造成263.1%攻击力的直线冰属性伤害，造成1710.2%攻击力的大范围冰属性伤害。",
  );
  assert.deepEqual(
    effects.map(({ detail }) => detail),
    [
      "氷属性・攻撃力の最大2266.8%分",
      "雷属性・攻撃力の357.7%分 × 最大4回",
      "雷属性・攻撃力の最大729.5%分・範囲",
      "氷属性・攻撃力の263.1%分・直線",
      "氷属性・攻撃力の1710.2%分・広範囲",
    ],
  );
});

test("基礎防御力による追加上昇に上限と効果時間をまとめる", () => {
  const effects = readSkillEffects(
    "在自身周围施放的援护领域，提高领域内友方的防御力3.6%，本奇波每有100点基础防御力额外提高4.1%，至多不超过36%，持续15秒。",
  );
  assert.deepEqual(effects, [
    {
      tag: "防御力上昇",
      category: "強化",
      detail:
        "味方の防御力が3.6%上昇・このキボの基礎防御力100につき4.1%追加で上昇・上限36%・15秒間",
    },
  ]);
});

test("最大HPを参照する回復量と対象・上限回数を保持する", () => {
  assert.deepEqual(
    readSkillEffects(
      "在搭档周围盘旋，恢复附近友方单位生命值，最多3次，每次恢复本奇波生命值上限的3.6%。",
    ),
    [
      {
        tag: "味方のHP回復",
        category: "回復",
        detail: "近くの味方のHPを回復（このキボの最大HPの3.6%）・最大3回",
      },
    ],
  );
});

test("キボファイト特性の対象・発動条件・累積上限を保持する", () => {
  assert.deepEqual(
    readSkillEffects(
      "周围友方奇波攻击力提高10%，若友方奇波为木属性，则受治疗效果额外提高15%。",
    ).map(({ detail }) => detail),
    [
      "周囲の味方の攻撃力が10%上昇",
      "周囲の木属性の味方が受けるHP回復量が15%追加で上昇",
    ],
  );
  assert.deepEqual(
    readSkillEffects(
      "友方奇波施放奇波特技后，本奇波下次奇波特技伤害提高15%。（至多累计3次，本奇波施放特技后，重新计数）\n处于待部署状态时，每秒为自身恢复25点能量。",
    ).map(({ detail }) => detail),
    [
      "味方キボの特殊スキル発動後・自身の次回の特殊スキルダメージが15%上昇・最大3回まで累積・自身の特殊スキル発動後にリセット",
      "待機中・自身のエネルギーを毎秒25回復",
    ],
  );
});

test("特性のダメージ補正・自傷・発動条件を攻撃ダメージに含めない", () => {
  const effects = readSkillEffects(
    "自身奇波特技造成的伤害提高30%，每次施放奇波特技后受到本奇波生命上限10%的伤害。自身对敌方造成伤害时，赋予其3层「寒冷」效果，每0.2秒最多触发一次。\n「寒冷」：叠至10层时，转化为「冰冻」效果。",
  );
  assert.deepEqual(
    effects.map(({ tag, detail }) => [tag, detail]),
    [
      ["特殊スキルダメージ上昇", "自身の特殊スキルダメージが30%上昇"],
      [
        "自傷",
        "特殊スキル発動後・自身がダメージを受ける（このキボの最大HPの10%）",
      ],
      ["寒冷", "敵にダメージを与えた時・寒冷を3層付与・0.2秒につき最大1回"],
      ["凍結", "敵にダメージを与えた時・寒冷が10層に達すると凍結"],
    ],
  );
});

test("天候の日本語名と同じレベルの定義を結び付ける", () => {
  const weather = "将天气变为「烈阳」，持续30秒。";
  const definition =
    "「烈阳」：场上全体火属性奇波造成的火属性伤害提高30%，同时使场上全体非火属性奇波每秒受到自身生命值上限1%的火属性伤害。";
  assert.equal(
    readSkillEffects(weather)[0]?.detail,
    "天候を「烈陽」に変更・30秒間",
  );
  assert.deepEqual(readSkillKeywords(weather), {});
  assert.deepEqual(readSkillKeywords(`${weather}\n${definition}`), {
    烈陽: "場にいる火属性キボは火属性の与ダメージが30%上昇。他の属性のキボは毎秒、自身の最大HPの1%分の火属性ダメージを受ける。",
  });
});

test("縁は通常戦闘のレベル別倍率とキボファイトのスタック条件を保持する", () => {
  const battle =
    "「缘」：每层使持有者造成的火属性伤害提高0.3%，赋予者每有100点基础超限强度，额外提高0.2%，上限不超过3%，持续16秒。";
  const duel =
    "「缘」：每层使持有者造成的火属性伤害提高2%，持续16秒，至多可叠加9层。叠满9层后，额外获得「缘聚」效果，持续16秒。";
  assert.equal(
    readSkillKeywords(battle).縁,
    "1スタックにつき火属性の与ダメージが0.3%上昇。付与者の基礎EX強度100ごとに0.2%加算（上限3%）。効果は16秒間。",
  );
  assert.equal(
    readSkillKeywords(duel).縁,
    "1スタックにつき火属性の与ダメージが2%上昇（16秒間、最大9スタック）。9スタックで「繋がる縁」を16秒間獲得する。",
  );
});

test("蓄風のスタック条件と二つの上昇効果を保持する", () => {
  const description =
    "自身每次施放奇波特技后，获得1层「蓄风」，至多可叠加20层。\n「蓄风」：每层使奇波特技造成的伤害提高1.5%，能量恢复量提高10%。";
  assert.deepEqual(
    readSkillEffects(description).map(({ tag, detail }) => [tag, detail]),
    [
      ["蓄風獲得", "特殊スキル発動後・「蓄風」を1スタック獲得・最大20スタック"],
      [
        "特殊スキルダメージ上昇",
        "「蓄風」1スタックにつき特殊スキルダメージが1.5%上昇・最大20スタック",
      ],
      [
        "エネルギー回復量上昇",
        "「蓄風」1スタックにつきエネルギー回復量が10%上昇・最大20スタック",
      ],
    ],
  );
  assert.equal(
    readSkillKeywords(description).蓄風,
    "特殊スキル発動後に1スタック獲得（最大20）。1スタックにつき特殊スキルの与ダメージが1.5%、エネルギー回復量が10%上昇する。",
  );
});

test("状態異常に日本語のゲーム内表記を使い、燃焼の時間は出典の戦闘モードに従う", () => {
  const battle =
    "赋予其「灼烧」效果。\n「灼烧」：每1秒造成4%攻击力的火属性伤害，持续16秒。";
  const duel =
    "赋予其「灼烧」效果。\n「灼烧」：每秒造成赋予者4%攻击力的火属性伤害。";
  assert.equal(readSkillEffects(battle)[0]?.tag, "燃焼");
  assert.equal(
    readSkillKeywords(battle).燃焼,
    "1秒ごとに攻撃力の4%分の火属性ダメージを受ける（16秒間）。",
  );
  assert.equal(
    readSkillKeywords(duel).燃焼,
    "毎秒、付与者の攻撃力の4%分の火属性ダメージを受ける。",
  );
  assert.deepEqual(
    readSkillEffects("赋予其「破甲」效果。赋予其「点燃」效果。").map(
      ({ tag }) => tag,
    ),
    ["アーマーブレイク", "着火"],
  );
});

test("文中の定義とそのレベルにある派生効果を説明に含める", () => {
  assert.equal(
    readSkillKeywords(
      "赋予敌方「裂伤」效果。「裂伤」：每层使持有者每秒受到等同于赋予者2%攻击力的无属性伤害。",
    ).裂傷,
    "1スタックにつき毎秒、付与者の攻撃力の2%分の無属性ダメージを受ける。",
  );
  const keywords = readSkillKeywords(
    "每次受到伤害时累积1层「未燃的怒火」，每次施放奇波特技时，清除所有「未燃的怒火」层数，获得相同层数的「怒火」。\n「怒火」：每层使持有者的生命值上限提高1.5%。",
  );
  assert.match(
    keywords.くすぶる怒火,
    /「怒火」の効果：1スタックにつき最大HPが1\.5%上昇/,
  );
});

test("暗夜襲撃は自身を回復し、回復量の計算に自身の攻撃力を使うだけでは対象を決めない", () => {
  const description =
    "积蓄能量后爆发，对周围敌方至多造成1628.6%攻击力的暗属性伤害，并恢复100%自身攻击力的生命值。赋予敌方「裂伤」效果。";
  const recovery = (text: string, id: string) =>
    readSkillEffects(text, id).filter(({ category }) => category === "回復");
  assert.deepEqual(recovery(description, "50057401"), [
    {
      tag: "自身のHP回復",
      category: "回復",
      detail: "力を溜めて爆発した時・自身のHPを回復（自身の攻撃力の100%）",
    },
  ]);
  assert.equal(
    recovery("为友方恢复100%自身攻击力的生命值。", "50057401")[0]?.tag,
    "味方のHP回復",
  );
  assert.equal(recovery("恢复100%自身攻击力的生命值。", "")[0]?.tag, "HP回復");
});

test("波紋の即時回復を場の味方に、継続回復を自身に分ける", () => {
  const effects = readSkillEffects(
    "产生1次涟漪，为场上友方奇波恢复本奇波36%攻击力的生命值，并每2秒恢复自身生命上限1%的生命值，持续10秒。",
    "50000205",
  );
  assert.deepEqual(
    effects.map(({ tag, detail }) => [tag, detail]),
    [
      ["味方のHP回復", "場にいる味方のHPを回復（このキボの攻撃力の36%）"],
      ["自身のHP回復", "自身のHPを2秒ごとに回復（自身の最大HPの1%）・10秒間"],
    ],
  );
});

test("特殊スキルを使った味方とシールドを付与された味方を文脈から区別する", () => {
  const healing = (description: string) =>
    readSkillEffects(description).find(({ tag }) => tag === "味方のHP回復")
      ?.detail;
  assert.equal(
    healing("友方奇波施放奇波特技后，为其恢复本奇波攻击力15%的生命值。"),
    "味方キボの特殊スキル発動後・発動した味方のHPを回復（このキボの攻撃力の15%）",
  );
  assert.equal(
    healing(
      "自身施放奇波特技时，使场上友方奇波获得各自生命值上限5%的护盾，并使各自每秒恢复生命值上限0.5%的生命值，持续10秒。",
    ),
    "特殊スキル発動時・場にいる味方のHPを毎秒回復（対象の最大HPの0.5%）・10秒間",
  );
});

test("胞子拡散の一回分の説明を同じ味方への継続回復にまとめる", () => {
  assert.deepEqual(
    readSkillEffects(
      "使场上友方奇波获得持续恢复生命值的效果，每秒恢复1次，每次恢复各自生命值上限0.2%的生命值，持续12秒，至多可叠加3层。并使友方奇波获得持续恢复能量的效果，每秒恢复1次，每次恢复4点，持续12秒，至多可叠加3层。",
    ),
    [
      {
        tag: "味方のHP回復",
        category: "回復",
        detail:
          "場にいる味方のHPを毎秒回復（対象の最大HPの0.2%）・12秒間・最大3層",
      },
      {
        tag: "エネルギー回復",
        category: "回復",
        detail: "味方のエネルギーを毎秒4回復・12秒間・最大3層",
      },
    ],
  );
});

test("種を拾った味方と治癒バブルを撃った先の味方を回復する", () => {
  assert.deepEqual(
    readSkillEffects(
      "发射5粒未成熟麦种，为拾取未成熟麦种的友方恢复5%能量，并恢复等同于本奇波生命值上限0.7%的生命值。5秒后麦种成熟，为拾取成熟麦种的友方恢复8%能量，并恢复等同于本奇波生命值上限0.9%的生命值。",
    )
      .filter(({ tag }) => tag === "味方のHP回復")
      .map(({ detail }) => detail),
    [
      "未熟な麦の種を拾った味方のHPを回復（このキボの最大HPの0.7%）",
      "麦の種は5秒後に成熟・成熟した麦の種を拾った味方のHPを回復（このキボの最大HPの0.9%）",
    ],
  );
  assert.equal(
    readSkillEffects(
      "向友方发射1个治愈泡泡，恢复本奇波生命值上限4.2%的生命值。",
    )[0]?.tag,
    "味方のHP回復",
  );
});

test("水環が味方と自身に与える回復量の違いと発動間隔を記録する", () => {
  const effects = readSkillEffects(
    "对敌方造成伤害时，若自身拥有「湿润」效果，则消耗「湿润」效果在自身位置生成1个逐渐扩大的水环，水环命中敌方时造成120%攻击力的水属性伤害，命中友方奇波时恢复本奇波60%攻击力的生命值，自身恢复效果翻倍。该效果每4秒至多可触发1次。",
  );
  const healing = effects.filter(({ category }) => category === "回復");
  assert.deepEqual(
    healing.map(({ tag }) => tag),
    ["味方のHP回復", "自身のHP回復"],
  );
  assert.match(healing[1].detail, /自身に命中.*60%の2倍/);
  assert.ok(
    healing.every(
      ({ detail }) =>
        detail.includes("湿気を消費") && detail.endsWith("4秒につき最大1回"),
    ),
  );
});

test("腐食のスタックによる自己回復と味方のHP回復効果の補正を区別する", () => {
  assert.deepEqual(
    readSkillEffects(
      "该奇波特技每次命中敌方时，自身与目标敌方每有1层「腐蚀」效果，使本奇波恢复自身3%攻击力的生命值。",
    )[0],
    {
      tag: "自身のHP回復",
      category: "回復",
      detail:
        "特殊スキルが敵に命中した時、自身とその敵の腐食1スタックにつき・自身のHPを回復（自身の攻撃力の3%）",
    },
  );
  assert.deepEqual(
    readSkillEffects(
      "使水属性友方获得「受治疗效果提高·小」效果，获得的治疗效果提高4%，持续16秒。",
    ).map(({ tag, category }) => [tag, category]),
    [["味方のHP回復効果上昇", "強化"]],
  );
  assert.deepEqual(
    readSkillEffects(
      "生命值全满的友方奇波受到治疗时，获得护盾，护盾量为其生命值上限10%。",
    ).map(({ tag }) => tag),
    ["シールド付与"],
  );
});

test("味方が受ける回復と自身が与える回復を区別し、範囲と持続時間も表示する", () => {
  const effects = [
    ...readSkillEffects(
      "召唤一片持续10秒的领域，使领域内友方奇波防御力提高20%，持续10秒，并使其受治疗效果提高15%，持续10秒。",
    ),
    ...readSkillEffects(
      "使范围内友方奇波持续恢复生命值，每秒恢复1次，恢复量为本奇波40%攻击力，持续10秒，并使其获得的治疗效果提高15%，持续10秒。",
    ),
    ...readSkillEffects(
      "自身施放奇波特技后，使造成的治疗效果提高6%，至多可叠加5层。",
    ),
  ].filter(({ tag }) => tag.endsWith("HP回復効果上昇"));
  assert.deepEqual(
    effects.map(({ tag, detail }) => [tag, detail]),
    [
      ["味方のHP回復効果上昇", "範囲内の味方が受けるHP回復量が15%上昇・10秒間"],
      ["味方のHP回復効果上昇", "範囲内の味方が受けるHP回復量が15%上昇・10秒間"],
      [
        "自身のHP回復効果上昇",
        "特殊スキル発動後・自身が与えるHP回復量が6%上昇・最大5層",
      ],
    ],
  );
});

test("天候が回復する全員と盛宴を付与した敵の近くで回復する味方を区別する", () => {
  const forest =
    "「森息」：使场上全体奇波造成的木属性伤害提高30%，并每2秒恢复各自生命值上限0.2%的生命值。";
  const feast =
    "「盛宴」：持有者重伤时，为最近的敌方奇波恢复其生命值上限25%的生命值。";
  assert.deepEqual(readSkillEffects(`${forest}\n${feast}`), []);
  assert.equal(
    readSkillEffects(`将天气变为「森息」，持续30秒。\n${forest}`).find(
      ({ tag }) => tag === "敵味方全員のHP回復",
    )?.detail,
    "「森の息吹」で場にいる敵味方全員のHPを2秒ごとに回復（各自の最大HPの0.2%）・30秒間",
  );
  assert.equal(
    readSkillEffects(
      "连续爪击敌方，至多造成318%攻击力的地属性伤害，并赋予其「盛宴」效果，持续10秒。\n" +
        feast,
    ).find(({ tag }) => tag === "味方のHP回復")?.detail,
    "「盛宴」を付与された敵が瀕死になった時、その敵に最も近い味方のHPを回復（対象の最大HPの25%）",
  );
});

test("回復を行う回数を演奏や治療の回数から読み取る", () => {
  assert.equal(
    readSkillEffects(
      "施放3次治疗，每次使周围友方恢复等同于本奇波4.7%生命值上限的生命值。",
    )[0]?.detail,
    "周囲の味方のHPを回復（このキボの最大HPの4.7%）・計3回",
  );
  assert.deepEqual(
    readSkillEffects(
      "演奏2次乐曲，分别使友方全体恢复本奇波生命值上限1.8%的生命值，并使风属性友方恢复1%能量。",
    ).map(({ detail }) => detail),
    [
      "味方全体のHPを回復（このキボの最大HPの1.8%）・計2回",
      "風属性の味方のエネルギーを1%回復・計2回",
    ],
  );
});

test("明示された回復対象を維持し、回復専用の条件を後続の効果に適用しない", () => {
  assert.deepEqual(
    readSkillEffects("恢复自身的生命值。每次恢复友方的生命值。").map(
      ({ tag }) => tag,
    ),
    ["自身のHP回復", "味方のHP回復"],
  );
  assert.equal(
    readSkillEffects("恢复自身生命值上限5%的生命值。")[0]?.tag,
    "HP回復",
  );
  const effects = readSkillEffects(
    "清除附近奇波的「腐蚀」层数，每1层「腐蚀」为友方奇波恢复8%攻击力的生命值，并使友方防御力提高5%。",
  );
  assert.match(effects[0].detail, /解除した腐食1スタックにつき/);
  assert.equal(effects[1].detail, "味方の防御力が5%上昇");
});

test("幻惑の風がチームに付与する風の刻印を記録する", () => {
  assert.deepEqual(readSkillEffects("为队伍添加1枚风印记。"), [
    {
      tag: "風の刻印付与",
      category: "刻印",
      detail: "チームに風の刻印を1枚付与",
    },
  ]);
});

test("メイルジャークは初撃の後の一定時間だけ敵の湿気を解除し、追加ダメージを与える", () => {
  const effects = readSkillEffects(
    "贴着地面游向前方，跃出撞击敌方，至多造成524%攻击力的水属性伤害，\n并使自身在接下来一段时间内对敌方造成伤害时，若敌方已被赋予「湿润」效果，则清除该效果并额外造成70%攻击力的水属性伤害。\n「湿润」：水属性通用效果，部分奇波可利用该效果产生其他强力效果。",
    "50029510",
  );
  assert.deepEqual(
    effects.map(({ tag }) => tag),
    ["ダメージ", "ダメージ", "湿気解除"],
  );
  assert.equal(effects[0].detail, "水属性・攻撃力の最大524%分");
  assert.equal(
    effects[1].detail,
    "特殊スキル発動後の一定時間、湿気が付与された敵に自身がダメージを与えた時・その効果を解除し、攻撃力の70%分の水属性ダメージを追加で与える",
  );
  assert.equal(effects[1].detail, effects[2].detail);
  assert.deepEqual(
    readSkillEffects(
      "若敌方已被赋予「湿润」效果，则额外造成70%攻击力的水属性伤害。",
    ).map(({ tag }) => tag),
    ["ダメージ"],
  );
});

test("自身の湿気を消費するシールドと被弾時に味方へ付与する湿気の発動間隔を区別する", () => {
  const effects = readSkillEffects(
    "对敌方造成伤害时，若自身拥有「湿润」效果，则消耗「湿润」效果并使场上友方奇波获得本奇波生命值上限10%的护盾，持续10秒。该效果每5秒至多可触发1次。\n自身受到伤害时，使周围友方奇波获得「湿润」效果。该效果每8秒至多可触发1次。",
  );
  assert.deepEqual(
    effects.map(({ tag }) => tag),
    ["シールド付与", "湿気消費", "湿気付与"],
  );
  assert.equal(effects[0].detail, effects[1].detail);
  assert.match(
    effects[1].detail,
    /自身の湿気を消費.*場にいる味方.*10秒間・5秒につき最大1回/,
  );
  assert.equal(
    effects[2].detail,
    "被ダメージ時・周囲の味方キボに湿気を付与・8秒につき最大1回",
  );
  const rain =
    "「阴雨」：场上全体水属性奇波造成的水属性伤害提高30%，并使场上全体奇波每秒获得「湿润」效果。";
  assert.deepEqual(readSkillEffects(rain), []);
  assert.equal(
    readSkillEffects(`将天气变为「阴雨」，持续30秒。\n${rain}`)[1]?.detail,
    "「陰雨」で場にいる敵味方すべてのキボに毎秒湿気を付与・30秒間",
  );
});

test("HPの境界と腐食の必要スタック数を保持し、解除ダメージに属性を補わない", () => {
  assert.equal(
    readSkillEffects(
      "当自身生命值高于80%时，使本次奇波特技造成的伤害提高20%。",
    )[0]?.detail,
    "自身のHPが80%を超えている時・今回の特殊スキルダメージが20%上昇",
  );
  assert.equal(
    readSkillEffects(
      "该次攻击命中时，若敌方被赋予的「腐蚀」效果达10层及以上，则清空「腐蚀」层数，并造成其生命值上限25%的伤害。",
    )[0]?.detail,
    "この攻撃が命中した敵に腐食が10スタック以上ある時・腐食をすべて解除し、対象の最大HPの25%分のダメージ",
  );
  assert.match(
    readSkillEffects(
      "若被命中的敌方已被赋予「腐蚀」效果，则每1层「腐蚀」效果额外造成24%攻击力的光属性伤害。",
    )[0].detail,
    /腐食状態の敵に命中.*1スタックにつき追加.*光属性.*24%/,
  );
});

test("追加で放つ霊狐の炎と高熱で置き換わる体当たりを区別する", () => {
  const fox = readSkillEffects(
    "若已获得「缘聚」效果，则会额外射出2团灵狐火焰和1团强化灵狐火焰，每团火焰会对范围内敌方至多造成579.9%攻击力的火属性伤害。",
  );
  assert.match(
    fox[0].detail,
    /繋がる縁.*霊狐の炎2発と強化した霊狐の炎1発を追加.*1発につき.*579.9%/,
  );
  const heat =
    "当自身处于「高热」状态时，将撞击伤害替换为至多1629%攻击力的火属性伤害。\n「蓄力燃烧」：战斗开始20秒后，自身进入「低热」状态，暴击率提高5%；战斗开始40秒后，自身进入「高热」状态，暴击率提高10%。";
  assert.deepEqual(
    readSkillEffects(heat).map((e) => e.tag),
    ["ダメージ"],
  );
  assert.match(
    readSkillEffects(heat)[0].detail,
    /高熱.*体当たりのダメージを置き換える.*火属性.*最大1629%/,
  );
  assert.match(readSkillKeywords(heat).高熱, /20秒後.*低熱.*40秒後.*高熱/);
});

test("チャージ暗星の発動回数と着弾後の爆発、分裂した攻撃の発生条件を表示する", () => {
  const stars = readSkillEffects(
    "每施放6次本技能，额外向敌方发射1颗蓄能暗星，命中敌方后一定时间内爆炸，至多造成93.8%攻击力的暗属性伤害，并炸出多发暗星攻击敌方，至多造成42.5%攻击力的暗属性伤害。",
  );
  assert.ok(
    stars.every(({ detail }) =>
      /6回発動するごとに.*命中してから一定時間内に爆発/.test(detail),
    ),
  );
  assert.match(stars[1].detail, /爆発で飛び散った複数の暗星.*42.5%/);
  const fire = readSkillEffects(
    "在空中施放2个小火球依次飞向敌方。每个小火球命中敌方或地面后，再分裂出2个小火球飞到空中追踪距离最近的敌方。每个初始小火球造成31.5%攻击力的火属性伤害；分裂后的小火球每个造成21%攻击力的火属性伤害。",
  );
  assert.match(
    fire[1].detail,
    /敵または地面に命中し、分裂した2個.*最も近い敵.*21%/,
  );
});

test("解釈できない発動条件があればスキルIDと元の条件を示して取り込みを止める", () => {
  for (const trigger of [
    "如果敌方正在跳舞",
    "若未确认的机关启动时受到伤害后",
    "未知的光环命中目标后",
    "新的领域开启时",
    "部署时且敌方能量已满",
    "敌方能量已满并受到伤害时",
    "自身脱离控制并施放奇波特技后",
    "敌方生命值低于50%才触发",
    "队伍能量耗尽后追加攻击",
  ]) {
    assert.throws(
      () =>
        readSkillEffects(
          `施放奇波特技后，${trigger}，造成70%攻击力的水属性伤害。`,
          "50029510",
        ),
      (error: Error) =>
        error.message.includes("50029510") && error.message.includes(trigger),
    );
  }
  assert.throws(
    () =>
      readSkillEffects(
        "未知机关启动，则造成70%攻击力的水属性伤害。",
        "50029510",
      ),
    /50029510.*未知机关启动/,
  );
  assert.throws(
    () =>
      readSkillEffects(
        "攻击命中后造成70%攻击力的水属性伤害并仅对低能量目标生效。",
        "50029510",
      ),
    /50029510.*仅对低能量目标生效/,
  );
});

test("用語の定義に続くスキル本文の未対応条件も検出する", () => {
  for (const separator of ["。", "；"]) {
    const source = `「湿润」：水属性通用效果，部分奇波可利用该效果${separator}若出现未知事件，造成20%攻击力的水属性伤害。`;
    assert.throws(
      () => readSkillEffects(source, "51020361"),
      /51020361.*若出现未知事件/,
    );
  }
});

test("失ったHPに応じた攻撃力上昇と闇属性ダメージで発動する腐食を区別する", () => {
  const effects = readSkillEffects(
    "自身生命值每降低1%，攻击力提高0.3%。对敌方造成暗属性伤害时，赋予自身与敌方各1层「腐蚀」效果。",
    "51020361",
  );
  assert.deepEqual(
    effects.map(({ detail }) => detail),
    [
      "自身のHPが1%低下するごとに・攻撃力が0.3%上昇",
      "敵に闇属性ダメージを与えた時・自身と敵に腐食を1層付与",
    ],
  );
});

test("着地で跳ね返る水弾と遅れて爆発する刻印では後続のダメージに各条件を付ける", () => {
  const rebound = readSkillEffects(
    "每次接触地面后会溅出浪花并反弹，造成136.3%攻击力的水属性伤害。",
    "502013",
  );
  assert.match(rebound[0].detail, /地面に触れて.*跳ね返るたび.*水属性.*136.3%/);
  const detonate = readSkillEffects(
    "短暂延迟后印记爆开，造成396%攻击力的光属性伤害。",
    "50093305",
  );
  assert.match(detonate[0].detail, /少し遅れて刻印が爆発.*光属性.*396%/);
});

test("爆発の命中対象数と解除したスタック数を、それぞれの効果の単位にする", () => {
  const quake = readSkillEffects(
    "震波至多造成3次爆炸，爆炸每命中1名敌方，使自身防御力提高6%，至多可叠加5层，持续20秒。",
  );
  assert.match(
    quake[0].detail,
    /最大3回爆発.*敵1体に命中するごとに.*防御力が6%上昇/,
  );
  const pollen = readSkillEffects(
    "清除附近奇波的「腐蚀」层数，每1层「腐蚀」对敌方奇波造成20%攻击力的风属性伤害，每1层「腐蚀」为友方奇波恢复8%攻击力的生命值。",
  );
  assert.deepEqual(
    pollen.map((e) => e.tag),
    ["ダメージ", "味方のHP回復"],
  );
  assert.ok(
    pollen.every((e) => e.detail.includes("解除した腐食1スタックにつき")),
  );
  const storm = readSkillEffects(
    "区域消散时，清除区域内敌方的「破甲」层数，每1层「破甲」效果造成25%攻击力的风属性伤害。",
  );
  assert.match(
    storm[0].detail,
    /領域が消えた時.*解除したアーマーブレイク1スタックにつき.*25%/,
  );
});

test("通常の風弾を撃った4回の次は5回目だけ旋風弾に切り替わる", () => {
  const effects = readSkillEffects(
    "每发动4次该技能，第5次改为朝敌方发射1枚旋风弹，对敌方至多造成188.8%攻击力的风属性伤害。",
  );
  assert.match(
    effects[0].detail,
    /4回発動した後、5回目は旋風弾1発に置き換わる.*最大188.8%/,
  );
});
