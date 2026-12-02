import { EVIDENCE_CATALOG, TACTICAL_SCROLLS } from './CausalEvents';
import { formatCnCoins, MarketEngine } from './MarketEngine';
import {
  ActiveDialogue,
  EndingKind,
  EvidenceId,
  NpcId,
  NpcState,
  PagerMsg,
  RivalId,
  RivalTrader,
  ScrollId,
  StockId
} from './types';

export interface PrologueBeat {
  step: 1 | 2 | 3;
  speakerId: 'ARTHUR' | 'LILITH' | 'OLD_MO';
  speakerName: string;
  speakerTitle: string;
  headline: string;
  fakePriceText: string;
  fakePnlText: string;
  lines: string[];
  primaryBtn: string;
}

export const PROLOGUE_BEATS: PrologueBeat[] = [
  {
    step: 1,
    speakerId: 'ARTHUR',
    speakerName: '黄金圣骑 · 亚瑟',
    speakerTitle: '王国战力榜 #1 · 国民带货偶像',
    headline: '🔴 魔导全城直播间（99万散户在线）：亚瑟圣骑亲征亡灵沼泽前夕！',
    fakePriceText: '圣光实业 48.00 → 52.60 金币（+9.6% 即将涨停！）',
    fakePnlText: '全城散户狂热追涨中 · 50倍杠杆免审通道限时开启',
    lines: [
      '「家人们！下午本圣骑就提剑去平推亡灵沼泽，圣光实业的开光赎罪券马上脱销十倍！」',
      '「信亚瑟，得永生！现在把你的 100 万养老本金全开 50 倍买涨冲进去，收盘人人住王都大别墅！」'
    ],
    primaryBtn: '🤩 信偶像一把！100 万满仓 50 倍买涨跟单！'
  },
  {
    step: 2,
    speakerId: 'LILITH',
    speakerName: '地精金库千金 · 莉莉丝',
    speakerTitle: '地下高利贷催收总管',
    headline: '🚨 传呼机串线窃听 & 盘面瀑布闪崩（52.60 → 39.20 断头铡刀！）',
    fakePriceText: '圣光实业 39.20 金币（-18.3% 庄家联合出货闪崩！）',
    fakePnlText: '💥 仓位已强行爆仓归零！触发融资穿仓霸王条款：倒欠 50 万金币！',
    lines: [
      '【串线语音·亚瑟】：「哈哈哈蠢货散户全接满盘了！通知巫妖王出来溜达两圈，把盘面砸穿分钱！」',
      '【莉莉丝推了推单片眼镜】：「哎呀~ 又一个被偶像勇者割进天台的倒霉蛋。听好了：3 天后的收盘钟响前，凑不齐 50 万催收死线款，我就让黑衣打手把你扔进史莱姆池喂鱼哦~」'
    ],
    primaryBtn: '😨 攥紧爆仓单，走上暴雨夜的交易所天台……'
  },
  {
    step: 3,
    speakerId: 'OLD_MO',
    speakerName: '断剑老莫',
    speakerTitle: '十年前天梯榜一 · 扫地老剑圣',
    headline: '⚡ 天台救场：揭开《百年屠龙产业链》的血色账本',
    fakePriceText: '获得老莫压箱底资助：+15 万金币 · 铁砧巨剑已握紧',
    fakePnlText: '🎯 第 1 幕死线激活：3 天内赚够 50 万上缴莉莉丝活下来！',
    lines: [
      '「想跳下去？省省吧小子，十年前亚瑟和四大财阀也是这么联手做空废掉我一条胳膊的！」',
      '「这王国的魔王干部早就领着药厂和教会的干股演戏割韭菜！光盯走势图你永远是盘中餐——拿着我这 15 万棺材本，提剑冲进他们厂区亲手砸盘、收集四大黑幕铁证，把这桌黑金牌局彻底掀翻！」'
    ],
    primaryBtn: '🔥 提剑下天台！开启第 1 天复仇操盘！'
  }
];

const NPC_UPGRADE_COSTS = [0, 90_000, 320_000, 1_200_000, 4_500_000];

const NPC_STORY_LINES: Record<NpcId, Record<number, string[]>> = {
  OLD_MO: {
    1: [
      '「盯盘手别抖！记住：常规股票涨跌满 10% 会封板，但只要你提剑冲进厂里砸碎设施或砍爆老板护盘金盾，就能硬生生撕开封板冲进【狂暴泡沫区】！」',
      '「我已经帮你开通了【自动止盈/止损托管】，下本砍人前记得勾上，别让人偷了后院。」'
    ],
    2: [
      '「十年前我单剑杀到魔王城门前，会长却在背后 50 倍做空我的铠甲厂……那一刀砍下去铠甲寸断。」',
      '「我把当年练出的听声辨位传给你——以后盘面闪崩触发【大盘熔断子弹时间】，你能多白嫖 1.5 秒慢动作狂砍！」'
    ],
    3: [
      '「仓位亏红眼的时候别怂！越是浮亏心梗，越要贴着怪物脸连砍——我把【红温撬板连击】门槛给你降到 8 刀，逆风也能一把把股价拽回来！」'
    ],
    4: [
      '「好小子，你眼里有当年老夫的杀气了！等集齐四份假账铁证，终局决战那天老夫替你在交易所敲响丧钟，熔断期间你每一刀都带斩首暴击！」'
    ],
    5: [
      '「剑即是仓，仓即是心。去吧，替十年前所有被割上天台的散户弟兄，向玛门和亚瑟讨回血债！」'
    ]
  },
  CLARA: {
    1: [
      '「哟，这就是老莫捡回来的天台新人？听着，每天早上你传呼机收到的神秘内幕，有差不多三成是财阀故意放出来的【杀猪盘假消息】！」',
      '「不想再被亚瑟那种伪君子骗得裤衩都不剩，花点茶水费找本小姐验真——要是抓到庄家钓鱼，反手做空直接把庄家底裤扒下来！」'
    ],
    2: [
      '「算你懂规矩！以后找我验内幕给你打半折，顺便接我的【狗仔抓拍对赌】奖金再给你提两成半——多去把那些黑心厂长的丑态拍回来！」'
    ],
    3: [
      '「我刚在圣光教堂排水沟里翻到了他们印假研报的油墨样本！从明天起，每天开盘我有五成把握直接免费帮你看穿传呼机底牌！」'
    ],
    4: [
      '「四大家族买凶想砸我的报社？做梦！我已经把线人塞进了交易所机房——今后每天的传呼机线报，本记者 100% 免费替你透视真假！集齐 4 份铁证我们就发号外掀翻王都！」'
    ],
    5: [
      '「头条版面已经给你留好了，未来的弑神大空头。每次完成我的抓拍赌约，我直接发全城号外帮你把泡沫再吹高 8%！」'
    ]
  },
  LILITH: {
    1: [
      '「嘻嘻，还活着呀小散户~ 记住每幕的死线日，钱不够可是真会进史莱姆池的哦。」',
      '「不过嘛，本小姐最讨厌四大财阀垄断正规牌照了。缺本金可以找我借小金库，财阀警戒度太高被盯上了可以塞钱让我摆平，或者把你的武器做个【融券逆向铭刻】——让它越跌越猛！」'
    ],
    2: [
      '「嘴还挺甜~ 看在你按时交钱的份上，你的借款授信额度上调 35%，日息给你从 3% 降到 2.2%，可别死在半路上啦。」'
    ],
    3: [
      '「财阀做市商最喜欢插针洗爆你们这种高倍赌狗了。我让人改了你的强平风控——今后亏到 88% 才触发抢救，够你反杀他们了吧？」'
    ],
    4: [
      '「其实我家老头子当年也是被魔王城控股吞并了银号……哼，给你最高 1.75 倍授信、日息 1.5%，找我洗白警戒度也对折，去把他们金库搬空！」'
    ],
    5: [
      '「你现在可是本小姐最大的摇钱树兼合伙人！强平红线给你撑到极限 92%，就算真认栽平仓我也私下给你多退 15% 火种钱~」'
    ]
  },
  NORA: {
    1: [
      '「哐！哐！……啊，客人你好！我是【濒危·老王铁铺】王爷爷的孙女诺拉！铁砧重工那帮混蛋到处造谣我们的剑会断，把我家股价砸到快破 1 块钱退市了……」',
      '「求求你别看不起草根手艺！只要能把我家股价拉上 10 金币完成【摘帽】，我一定亲手把爷爷留下的《弑神草根太刀》锻出来送给你！」'
    ],
    2: [
      '「谢谢你愿意帮铁铺说话！以后你在我这升级任何武器，工本费统统给你减免 20%！」'
    ],
    3: [
      '「我在炉子里加了秘银火种！以后你每次进【老王铁铺】副本帮我们护盘打恶霸，散户买盘热度都会额外多涨 4%！」'
    ],
    4: [
      '「街坊邻居又开始买我家的铁剑啦！升级费用给你减免 35%，我还连夜给你的所有武器重新淬了刃，基础伤害永久 +12%！」'
    ],
    5: [
      '「爷爷你看到了吗！草根铁锤真能敲碎财阀的金盾！不管对手是不是魔王，拿着我们的刀，一刀劈开他们的垄断神话吧！」'
    ]
  },
  SHADOW: {
    1: [
      '「……别靠太近。我以前替黑鸦商会干湿活，因为拒绝对红龙矿坑的无辜矿工灭口才叛逃出来。」',
      '「想在午休安全屋或者盘中直接掀桌子？买我的【商战控盘卷轴】。另外，龙虎榜那 8 个明星游资的底裤持仓，我都替你盯死了。」'
    ],
    2: [
      '「你是真敢拿刀捅财阀心窝子的人。黑市四张控盘卷轴以后按内部价 75 折给你。」'
    ],
    3: [
      '「昨晚我摸进了冒险者公会顶楼密室，顺手把这个带出来了——《证据③：龙虎榜偶像勇者做局暗账》，亚瑟收钱喊单的签字全在上面，收好了。」'
    ],
    4: [
      '「财阀已经把你列进头号必杀名单了。放心，以后只要有龙虎榜宿敌敢在副本里拦路截杀你，我会先从影子里替你捅穿他 35% 的血条。」'
    ],
    5: [
      '「黑鸦暗巷现在归我说了算。每天早上开盘，我让手下免费往你桌上放一张商战卷轴——杀光那帮衣冠禽兽。」'
    ]
  }
};

export const INITIAL_RIVALS: RivalTrader[] = [
  {
    id: 'arthur',
    rank: 1,
    name: '黄金圣骑 · 亚瑟',
    title: '财阀头号白手套',
    icon: '👑',
    capeColor: '#facc15',
    favStockId: 'holy',
    dir: 'LONG',
    leverage: 25,
    todayReturnPct: 0.12,
    liquidatedToday: false,
    defeatedCount: 0,
    tauntUp: '家人们看到没？圣光实业永远涨！做空的臭散户准备去天台排队吧！',
    tauntDown: '岂有此理！谁在砸本圣骑的圣光实业？！教会护盘队给我死死顶住！',
    ambushLine: '「手下败将还敢下本断我财路？今天本圣骑亲自送你回天台！」'
  },
  {
    id: 'evelyn',
    rank: 2,
    name: '量化女皇 · 伊芙琳',
    title: '高频算法收割机',
    icon: '🔮',
    capeColor: '#38bdf8',
    favStockId: 'chim',
    dir: 'LONG',
    leverage: 20,
    todayReturnPct: 0.08,
    liquidatedToday: false,
    defeatedCount: 0,
    tauntUp: '我的魔导量化模型胜率 98.7%，奇美拉的泡沫由我精准控温。',
    tauntDown: '警报！模型出现未知人为砸盘异常，哪个野路子散户在捣乱？！',
    ambushLine: '「你就是破坏我量化回测曲线的异常因子？立刻执行物理清除！」'
  },
  {
    id: 'ziggs',
    rank: 3,
    name: '五十倍疯狗 · 吉格斯',
    title: '暗盘梭哈狂魔',
    icon: '🧨',
    capeColor: '#f97316',
    favStockId: 'boom',
    dir: 'LONG',
    leverage: 50,
    todayReturnPct: 0.35,
    liquidatedToday: false,
    defeatedCount: 0,
    tauntUp: '哈哈哈哈 50 倍满仓地精火药！要么会所嫩魅魔，要么下井挖黑煤！',
    tauntDown: '卧槽卧槽别跌了！再跌半个点老子 50 倍多单又要心梗爆仓啦！！',
    ambushLine: '「混蛋！敢动老子满仓梭哈的火药股，吃我一发六管火箭筒！！」'
  },
  {
    id: 'vayne',
    rank: 4,
    name: '暗影寡妇 · 薇恩',
    title: '华尔街冷血空头',
    icon: '🦇',
    capeColor: '#a855f7',
    favStockId: 'crow',
    dir: 'LONG',
    leverage: 30,
    todayReturnPct: 0.05,
    liquidatedToday: false,
    defeatedCount: 0,
    tauntUp: '大盘跌得越惨，我的黑鸦传媒涨得越欢。我闻到了恐慌的甜味。',
    tauntDown: '啧，居然有人敢逆势砸黑鸦？有意思的猎物。',
    ambushLine: '「挡我空头财路的人，坟头草都已经三尺高了。」'
  },
  {
    id: 'balin',
    rank: 5,
    name: '铁壁铜须 · 巴林',
    title: '红龙矿阀恶霸',
    icon: '⛏️',
    capeColor: '#d97706',
    favStockId: 'mine',
    dir: 'LONG',
    leverage: 15,
    todayReturnPct: 0.04,
    liquidatedToday: false,
    defeatedCount: 0,
    tauntUp: '秘银矿脉全姓巴！想买便宜铁矿？下辈子吧！',
    tauntDown: '哪个挨千刀的在抛售红龙矿业？！老子的杠杆快扛不住了！',
    ambushLine: '「小子，敢来红龙矿坑撒野砸我的盘？尝尝矮人重锤的厉害！」'
  },
  {
    id: 'wendy',
    rank: 6,
    name: '翡翠伯爵 · 温蒂',
    title: '内幕医药千金',
    icon: '🧪',
    capeColor: '#22c55e',
    favStockId: 'elix',
    dir: 'LONG',
    leverage: 20,
    todayReturnPct: 0.06,
    liquidatedToday: false,
    defeatedCount: 0,
    tauntUp: '只要炎魔叔叔还在喷火，本小姐的精灵药水就是印钞机~',
    tauntDown: '啊啊啊谁去砍炎魔了？！我家药水跌停本小姐怎么买新款法袍！',
    ambushLine: '「不许你动炎魔厂长！砸跌我家药水股，本小姐毒死你！」'
  },
  {
    id: 'jack',
    rank: 7,
    name: '疾风飞毛腿 · 杰克',
    title: '顺周期跑腿王',
    icon: '📦',
    capeColor: '#06b6d4',
    favStockId: 'gobx',
    dir: 'LONG',
    leverage: 15,
    todayReturnPct: 0.03,
    liquidatedToday: false,
    defeatedCount: 0,
    tauntUp: '哥布林速运使命必达，跟着物流买涨准没错！',
    tauntDown: '完犊子！谁把我们冷链车给劫了，股价掉沟里去了！',
    ambushLine: '「就是你小子到处砸我们速运货仓是吧？看招！」'
  },
  {
    id: 'aqing',
    rank: 8,
    name: '铁铺死忠 · 阿强',
    title: '草根保壳钉子户',
    icon: '🔨',
    capeColor: '#ef4444',
    favStockId: 'rust',
    dir: 'LONG',
    leverage: 10,
    todayReturnPct: -0.01,
    liquidatedToday: false,
    defeatedCount: 0,
    tauntUp: '老王铁铺天下第一！哪怕全世界做空，俺也死守到 10 块钱摘帽！',
    tauntDown: '呜呜呜别砸老王铁铺了，再跌破 1 块真要退市断剑了啊！',
    ambushLine: '「做空大财阀俺敬你是条汉子，但谁敢砸老王铁铺，先踏过俺的尸体！」'
  }
];

export class NarrativeDirector {
  public prologueCompleted = false;
  public prologueStep: 1 | 2 | 3 = 1;

  public npcs: Record<NpcId, NpcState> = {
    OLD_MO: { id: 'OLD_MO', name: '断剑老莫', title: '前任榜一老剑圣', venue: '证券大厅角落', icon: '🗡️', level: 1, maxLevel: 5, talkedToday: false },
    CLARA: { id: 'CLARA', name: '克拉拉', title: '毒舌调查女记者', venue: '猫头鹰酒馆', icon: '🦉', level: 1, maxLevel: 5, talkedToday: false },
    LILITH: { id: 'LILITH', name: '莉莉丝', title: '腹黑地精放贷娘', venue: '地下当铺金库', icon: '💎', level: 1, maxLevel: 5, talkedToday: false },
    NORA: { id: 'NORA', name: '诺拉', title: '老王铁铺孙女', venue: '草根铁匠铺', icon: '🔨', level: 1, maxLevel: 5, talkedToday: false },
    SHADOW: { id: 'SHADOW', name: '刺客 · 影', title: '黑鸦叛逃双刃', venue: '黑鸦暗巷', icon: '🌑', level: 1, maxLevel: 5, talkedToday: false }
  };

  public evidences = new Set<EvidenceId>();
  public collusionCount = 0;
  public bossesSlainCount = 0;

  public rivals: RivalTrader[] = INITIAL_RIVALS.map((r) => ({ ...r }));
  public pagerFeed: PagerMsg[] = [];
  private nextPagerId = 1;

  public activeDialogue: ActiveDialogue | null = null;
  public achievedEnding: EndingKind | null = null;

  constructor() {
    this.pushPager(
      '断剑老莫',
      '🗡️',
      '天台引路人',
      '记住：3 天内凑够 50 万交死线！先看走势买涨买跌，再提剑进厂改写股价！',
      'ALLY'
    );
  }

  public pushPager(
    sender: string,
    avatarIcon: string,
    badge: string,
    text: string,
    tone: PagerMsg['tone'],
    stockId?: StockId
  ): void {
    this.pagerFeed.unshift({
      id: this.nextPagerId++,
      sender,
      avatarIcon,
      badge,
      text,
      tone,
      stockId
    });
    if (this.pagerFeed.length > 14) this.pagerFeed.pop();
  }

  public getLatestPager(): PagerMsg {
    return (
      this.pagerFeed[0] ?? {
        id: 0,
        sender: '魔导传呼台',
        avatarIcon: '📟',
        badge: '实盘频道',
        text: '正在监听龙虎榜游资动向与地下内幕线报……',
        tone: 'INFO' as PagerMsg['tone']
      }
    );
  }

  public getNpcUpgradeCost(id: NpcId): number {
    const lv = this.npcs[id].level;
    return NPC_UPGRADE_COSTS[lv] ?? 0;
  }

  // === 五大盟友被动外挂数值读取 ===
  public getCircuitBreakerDuration(): number {
    const lv = this.npcs.OLD_MO.level;
    if (lv >= 5) return 8.0;
    if (lv >= 4) return 7.0;
    if (lv >= 2) return 6.5;
    return 5.0;
  }

  public getRedlineComboRequired(): number {
    return this.npcs.OLD_MO.level >= 3 ? 8 : 12;
  }

  public hasOldMoExecuteCrit(): boolean {
    return this.npcs.OLD_MO.level >= 4;
  }

  public getTipVerifyCost(act: number): number {
    const base = [0, 18_000, 55_000, 180_000, 600_000, 1_500_000][act] ?? 20_000;
    if (this.npcs.CLARA.level >= 4) return 0;
    if (this.npcs.CLARA.level >= 2) return Math.round(base * 0.5);
    return base;
  }

  public shouldAutoVerifyDailyTip(): boolean {
    const lv = this.npcs.CLARA.level;
    if (lv >= 4) return true;
    if (lv >= 3) return Math.random() < 0.5;
    return false;
  }

  public getLoanLimitBonusMult(): number {
    const lv = this.npcs.LILITH.level;
    if (lv >= 4) return 1.75;
    if (lv >= 2) return 1.35;
    return 1.0;
  }

  public getEffectiveLoanDailyRate(): number {
    const lv = this.npcs.LILITH.level;
    if (lv >= 4) return 0.015;
    if (lv >= 2) return 0.022;
    return 0.03;
  }

  public getMaxMarginLossRatio(): number {
    const lv = this.npcs.LILITH.level;
    if (lv >= 5) return 0.92;
    if (lv >= 3) return 0.88;
    return 0.8;
  }

  public getHeatBribeCost(act: number): number {
    const base = [0, 35_000, 120_000, 450_000, 1_800_000, 5_000_000][act] ?? 50_000;
    return this.npcs.LILITH.level >= 4 ? Math.round(base * 0.5) : base;
  }

  public getWeaponUpgradeDiscountMult(): number {
    const lv = this.npcs.NORA.level;
    if (lv >= 4) return 0.65;
    if (lv >= 2) return 0.8;
    return 1.0;
  }

  public getNoraBaseDmgBonusMult(): number {
    return this.npcs.NORA.level >= 4 ? 1.12 : 1.0;
  }

  public getScrollShopCost(scrollId: ScrollId, act: number): number {
    const def = TACTICAL_SCROLLS.find((s) => s.id === scrollId)!;
    const actScale = [0, 1, 2.5, 7, 22, 55][act] ?? 1;
    const raw = def.baseCost * actScale;
    return Math.round(raw * (this.npcs.SHADOW.level >= 2 ? 0.75 : 1.0));
  }

  public hasShadowAmbushPrestrike(): boolean {
    return this.npcs.SHADOW.level >= 4;
  }

  public collectEvidence(id: EvidenceId): boolean {
    if (this.evidences.has(id)) return false;
    this.evidences.add(id);
    const def = EVIDENCE_CATALOG.find((e) => e.id === id);
    if (def) {
      this.pushPager('克拉拉', '🦉', '铁证入档', `重大突破！已收入【${def.title}】（当前进度 ${this.evidences.size}/4）！`, 'ALLY');
    }
    return true;
  }

  /**
   * 同步更新龙虎榜 8 大明星游资的当日盈亏与传呼机实时嘴炮
   */
  public syncRivalsWithMarket(market: MarketEngine, triggerStockId?: StockId): void {
    for (const r of this.rivals) {
      const st = market.stocks[r.favStockId];
      if (!st) continue;
      const pct = market.getDayChangePct(r.favStockId);
      const signed = r.dir === 'LONG' ? pct * r.leverage : -pct * r.leverage;
      r.todayReturnPct = +signed.toFixed(3);

      if (!r.liquidatedToday && signed <= -0.82) {
        r.liquidatedToday = true;
        r.todayReturnPct = -0.95;
        this.pushPager(
          r.name,
          r.icon,
          '💥 龙虎榜爆仓',
          `啊啊啊我的 ${r.leverage}倍【${st.name}】仓位被打爆强平了！心梗住院中，谁干的给我等着！！`,
          'RIVAL',
          st.id
        );
        continue;
      }

      if (triggerStockId && r.favStockId === triggerStockId && !r.liquidatedToday) {
        if (pct >= 0.06) {
          this.pushPager(r.name, r.icon, `龙虎榜 #${r.rank}`, r.dir === 'LONG' ? r.tauntUp : r.tauntDown, 'RIVAL', st.id);
        } else if (pct <= -0.06) {
          this.pushPager(r.name, r.icon, `龙虎榜 #${r.rank}`, r.dir === 'LONG' ? r.tauntDown : r.tauntUp, 'RIVAL', st.id);
        }
      }
    }

    // 根据当日收益率微调龙虎榜动态排位（亚瑟若未破圣光则稳居前列，爆仓者掉队）
    const sorted = [...this.rivals].sort((a, b) => {
      if (a.liquidatedToday !== b.liquidatedToday) return a.liquidatedToday ? 1 : -1;
      return b.todayReturnPct - a.todayReturnPct;
    });
    sorted.forEach((r, idx) => {
      r.rank = idx + 1;
    });
  }

  public pickAmbushRival(stockId: StockId, intent: 'DUMP' | 'PUMP', heat: number): RivalTrader | null {
    // 警戒度 >= 72 必出宿敌截杀；或警戒度 >= 45 且玩家正在砸某位宿敌未爆仓的重仓股时 60% 触发截杀！
    const directHolder = this.rivals.find((r) => r.favStockId === stockId && !r.liquidatedToday);
    const conflictWithHolder =
      directHolder && ((directHolder.dir === 'LONG' && intent === 'DUMP') || (directHolder.dir === 'SHORT' && intent === 'PUMP'));

    if (heat >= 72) {
      if (conflictWithHolder && directHolder) return directHolder;
      const alive = this.rivals.filter((r) => !r.liquidatedToday);
      return alive[0] ?? this.rivals[0];
    }

    if (heat >= 45 && conflictWithHolder && directHolder && Math.random() < 0.65) {
      return directHolder;
    }
    return null;
  }

  public onNewDay(market: MarketEngine): void {
    for (const npc of Object.values(this.npcs)) {
      npc.talkedToday = false;
    }
    for (const r of this.rivals) {
      r.liquidatedToday = false;
      r.todayReturnPct = 0;
    }

    // 影 Lv.5 每日免费送 1 张随机商战控盘卷轴
    if (this.npcs.SHADOW.level >= 5) {
      const ids: ScrollId[] = ['sc_royal_order', 'sc_muddy_short', 'sc_halt_lock', 'sc_vol_overdrive'];
      const pick = ids[market.day % ids.length];
      market.scrolls[pick] = (market.scrolls[pick] ?? 0) + 1;
      const def = TACTICAL_SCROLLS.find((s) => s.id === pick)!;
      this.pushPager('刺客 · 影', '🌑', '暗巷补给', `早安。桌上给你留了一张【${def.name}】，拿去掀财阀的桌子。`, 'ALLY');
    }

    // 播报今日传呼机线报
    if (market.dailyTip) {
      const tip = market.dailyTip;
      this.pushPager(
        tip.verified ? '克拉拉透视电台' : '匿名加密传呼',
        tip.verified ? '🦉' : '📟',
        tip.verified ? (tip.isTrap ? '识破杀猪盘' : '已验真内幕') : '真假未知',
        tip.verified ? tip.trapRevealText : tip.headline,
        'TIP',
        tip.stockId
      );
    }

    // 死线倒计时紧迫提醒
    const daysLeft = market.getDaysLeftInAct();
    const need = market.getRemainingActQuota();
    if (daysLeft === 1 && need > 0 && market.rankTier < 5) {
      this.pushPager(
        '莉莉丝',
        '💎',
        '死线最后通牒',
        `今天收盘就是本幕最后还款死线哦！还差 ${formatCnCoins(need)}，凑不齐的话……史莱姆池见~`,
        'ALERT'
      );
    }
  }

  public openNpcDialogue(npcId: NpcId, market: MarketEngine): ActiveDialogue {
    const npc = this.npcs[npcId];
    npc.talkedToday = true;
    const lines = [...(NPC_STORY_LINES[npcId][npc.level] ?? NPC_STORY_LINES[npcId][1])];
    const choices: ActiveDialogue['choices'] = [];

    // 专属交互选项
    if (npcId === 'CLARA' && market.dailyTip && !market.dailyTip.verified) {
      const vCost = this.getTipVerifyCost(market.rankTier);
      choices.push({
        actionId: 'CLARA_VERIFY_TIP',
        label: vCost === 0 ? '🕵️ 免费透视今日传呼机内幕真伪' : `🕵️ 支付 ${formatCnCoins(vCost)} 验明今日传呼机内幕真假`,
        subText: `鉴别【${market.stocks[market.dailyTip.stockId].name}】线报究竟是真利好还是庄家杀猪盘`,
        disabled: market.cash < vCost
      });
    }

    if (npcId === 'LILITH' && market.cartelHeat > 0) {
      const hCost = this.getHeatBribeCost(market.rankTier);
      choices.push({
        actionId: 'LILITH_COOL_HEAT',
        label: `💸 支付 ${formatCnCoins(hCost)} 疏通关系（警戒度 -45）`,
        subText: `当前财阀警戒度 ${market.cartelHeat}/100，过高将招来宿敌破门截杀`,
        disabled: market.cash < hCost
      });
    }

    if (npc.level < npc.maxLevel) {
      const upCost = this.getNpcUpgradeCost(npcId);
      choices.push({
        actionId: `UPGRADE_NPC_${npcId}`,
        label: `🎁 投入 ${formatCnCoins(upCost)} 推进羁绊至 ${npc.level + 1} 级`,
        subText: this.getNextLevelPreviewText(npcId, npc.level + 1),
        disabled: market.cash < upCost
      });
    }

    choices.push({
      actionId: 'CLOSE_DIALOGUE',
      label: '👋 记下了，回大厅继续做局'
    });

    this.activeDialogue = {
      speakerId: npcId,
      speakerName: `${npc.icon} ${npc.name}`,
      speakerTitle: `${npc.title} · 羁绊 ${npc.level}/${npc.maxLevel} 级`,
      lines,
      choices,
      returnPhase: 'TRADING_HALL'
    };
    return this.activeDialogue;
  }

  public getNextLevelPreviewText(npcId: NpcId, nextLv: number): string {
    if (npcId === 'OLD_MO') {
      if (nextLv === 2) return '解锁：大盘熔断全局子弹时间延长至 6.5 秒';
      if (nextLv === 3) return '解锁：浮亏红温撬板救仓连击需求从 12 刀降至 8 刀';
      if (nextLv === 4) return '解锁：熔断时停期间暴击伤害 +35%（达成真结局羁绊条件）';
      return '解锁：进本自带剑气护体，熔断子弹时间延长至 8.0 秒';
    }
    if (npcId === 'CLARA') {
      if (nextLv === 2) return '解锁：内幕验真费用减半，狗仔抓拍奖金 +25%';
      if (nextLv === 3) return '解锁：每日开盘 50% 概率自动免费看穿庄家杀猪盘';
      if (nextLv === 4) return '解锁：每日传呼机 100% 自动免费透视真假（达成真结局羁绊条件）';
      return '解锁：狗仔抓拍成功时直接撕开封板额外推盘 8%';
    }
    if (npcId === 'LILITH') {
      if (nextLv === 2) return '解锁：借款额度上限 +35%，每日利息降至 2.2%';
      if (nextLv === 3) return '解锁：爆仓强平缓冲线从 80% 放宽至 88%';
      if (nextLv === 4) return '解锁：借款额度 +75%、日息降至 1.5%、消灾费减半';
      return '解锁：爆仓强平红线放宽至 92%，认栽额外保住 15% 本金';
    }
    if (npcId === 'NORA') {
      if (nextLv === 2) return '解锁：所有武器强化升级费用永久减免 20%';
      if (nextLv === 3) return '解锁：下本护盘濒危·老王铁铺时额外多拉升 4% 股价';
      if (nextLv === 4) return '解锁：升级费减免 35%，全武器基础攻击力永久 +12%';
      return '解锁：草根宗师祝福（达成【人民铁匠铺】结局核心条件）';
    }
    if (nextLv === 2) return '解锁：暗巷四款商战控盘卷轴采购价永久 75 折';
    if (nextLv === 3) return '解锁：潜入公会档案室直接盗取《证据③：偶像勇者做局暗账》！';
    if (nextLv === 4) return '解锁：宿敌拦路截杀时，影必定现身先手削掉宿敌 35% 血量';
    return '解锁：每日开盘免费赠送 1 张随机商战控盘卷轴';
  }

  public evaluateEnding(
    market: MarketEngine,
    finalChoice: 'SLAY_EXPOSURE' | 'TAKE_BRIBE'
  ): { kind: EndingKind; title: string; subtitle: string; epilogue: string[] } {
    if (finalChoice === 'TAKE_BRIBE') {
      this.achievedEnding = 'WOLF_NEW_DEMON';
      return {
        kind: 'WOLF_NEW_DEMON',
        title: '结局二 · 【华尔街之狼：新任魔王董事长】',
        subtitle: '屠龙少年终成庄家，全大陆的股价走势从此随你呼吸跳动',
        epilogue: [
          '你接过了玛门双手奉上的黑金权杖与空白收购合同，将四大财阀全部收编为你的全资子公司。',
          '黄金圣骑·亚瑟跪在交易所台阶下替你擦亮皮鞋，每周五的「亡灵散步促销日」照常举行——只不过这一次，坐庄抽成的人换成了你。'
        ]
      };
    }

    const rustGraduated = market.stocks.rust.stGraduated;
    if (rustGraduated && this.npcs.NORA.level >= 3 && this.collusionCount === 0) {
      this.achievedEnding = 'PEOPLE_FORGE';
      return {
        kind: 'PEOPLE_FORGE',
        title: '结局三 · 【草根奇迹：人民铁匠铺】',
        subtitle: '从头到尾零黑钱同流合污，一把草根铁刀劈碎百年垄断神话！',
        epilogue: [
          '你手握诺拉锻造的《弑神草根太刀》，拒绝了每一笔脏钱，硬生生把濒临退市的老王铁铺带上了王都之巅。',
          '黑金交易所轰然倒塌，透明公开的「冒险者互助工坊」在废墟上建立，再也没有散户勇者需要走上暴雨夜的天台。'
        ]
      };
    }

    if (this.evidences.size >= 4 && this.npcs.CLARA.level >= 3 && this.npcs.OLD_MO.level >= 3) {
      this.achievedEnding = 'TRUE_RETAIL_GODSLAYER';
      return {
        kind: 'TRUE_RETAIL_GODSLAYER',
        title: '真结局 · 【黑色星期五：弑神散户】',
        subtitle: '四份铁证引爆信仰总崩盘，天台归来的散户一剑掀翻异世界华尔街！',
        epilogue: [
          '克拉拉将四份《百年养寇黑幕铁证》洒满王都天空，四大财阀股价全线雪崩归零，你的空头仓位爆出前无古人的天文数字！',
          '断剑老莫在交易所门口仰天长啸，敲响了黑金时代的丧钟——你一剑斩落董事长玛门的王冠，成为了全大陆散户心中永恒的做空传奇！'
        ]
      };
    }

    this.achievedEnding = 'WOLF_NEW_DEMON';
    return {
      kind: 'WOLF_NEW_DEMON',
      title: '结局 B · 【独狼巨鳄：资本新教父】',
      subtitle: '虽然未能集齐全部黑幕铁证公审财阀，但你凭绝对武力与资金接管了牌桌',
      epilogue: [
        '玛门倒在了你的剑下，但由于缺少完整的四份黑幕铁证，旧贵族很快推举你坐上了新的交易所主席宝座。',
        '若想彻底清算四大财阀或见证老王铁铺的草根乌托邦，不妨在下一局集齐 4 份铁证或零黑钱助诺拉摘帽！'
      ]
    };
  }
}
