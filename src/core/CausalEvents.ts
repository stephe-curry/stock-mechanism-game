import { EvidenceId, ScrollId, StockId, TacticalScrollDef } from './types';

export interface ChainReactionRule {
  slaySelfPct: number;
  slayPeerImpacts: Array<{ stockId: StockId; pct: number; reason: string }>;
  bribeSelfPct: number;
  bribePeerImpacts: Array<{ stockId: StockId; pct: number; reason: string }>;
  bribeBaseGold: number;
}

/**
 * 10 家奇幻企业的「斩杀爆黑料 vs 收黑钱放水养寇」产业链多空双杀因果表
 * 玩家可在午休安全屋同时埋伏上游/对冲股，一刀打出双仓核爆利润！
 */
export const BOSS_CHAIN_REACTIONS: Record<StockId, ChainReactionRule> = {
  rust: {
    slaySelfPct: 0.24,
    slayPeerImpacts: [
      { stockId: 'anvl', pct: -0.14, reason: '草根铁铺逆袭打脸重工巨头' },
      { stockId: 'gobx', pct: 0.08, reason: '平民武器热销带动快递爆单' }
    ],
    bribeSelfPct: -0.12,
    bribePeerImpacts: [{ stockId: 'anvl', pct: 0.12, reason: '老王铁铺被迫签下代工不平等条约' }],
    bribeBaseGold: 80_000
  },
  elix: {
    slaySelfPct: -0.22,
    slayPeerImpacts: [
      { stockId: 'mine', pct: 0.24, reason: '炎魔伏诛！封锁矿脉全面复工井喷' },
      { stockId: 'gobx', pct: 0.12, reason: '灾厄解除，商道恢复畅通' }
    ],
    bribeSelfPct: 0.18,
    bribePeerImpacts: [{ stockId: 'mine', pct: -0.14, reason: '炎魔收钱继续霸占矿坑吓唬市民买药' }],
    bribeBaseGold: 120_000
  },
  mine: {
    slaySelfPct: -0.2,
    slayPeerImpacts: [
      { stockId: 'anvl', pct: 0.22, reason: '打破矿阀囤矿垄断，铁矿降价让重工毛利暴增' },
      { stockId: 'rust', pct: 0.14, reason: '廉价矿石惠及老王铁铺' }
    ],
    bribeSelfPct: 0.19,
    bribePeerImpacts: [{ stockId: 'anvl', pct: -0.13, reason: '矿阀继续人为捂盘惜售抬高钢价' }],
    bribeBaseGold: 130_000
  },
  gobx: {
    slaySelfPct: -0.21,
    slayPeerImpacts: [
      { stockId: 'crow', pct: 0.18, reason: '速运黑幕曝光引发全城吃瓜热搜' },
      { stockId: 'elix', pct: 0.1, reason: '冷链停摆导致城内现货药剂涨价' }
    ],
    bribeSelfPct: 0.18,
    bribePeerImpacts: [{ stockId: 'crow', pct: -0.1, reason: '公关费买断热搜压下负面新闻' }],
    bribeBaseGold: 120_000
  },
  anvl: {
    slaySelfPct: -0.23,
    slayPeerImpacts: [
      { stockId: 'rust', pct: 0.28, reason: '重工巨头偷工减料败露，散户踏破老王铁铺门槛' },
      { stockId: 'boom', pct: 0.15, reason: '军备订单紧急转向地精火器' }
    ],
    bribeSelfPct: 0.18,
    bribePeerImpacts: [{ stockId: 'rust', pct: -0.1, reason: '重工财阀联手封杀街头小铁匠' }],
    bribeBaseGold: 380_000
  },
  holy: {
    slaySelfPct: -0.26,
    slayPeerImpacts: [
      { stockId: 'gobx', pct: 0.22, reason: '巫妖王被超度！百万张赎罪券变废纸，商旅狂欢' },
      { stockId: 'crow', pct: 0.16, reason: '大主教与亡灵五五分成丑闻屠榜' }
    ],
    bribeSelfPct: 0.21,
    bribePeerImpacts: [{ stockId: 'elix', pct: 0.11, reason: '巫妖王按剧本周五准时攻城带货圣水' }],
    bribeBaseGold: 450_000
  },
  boom: {
    slaySelfPct: -0.25,
    slayPeerImpacts: [
      { stockId: 'anvl', pct: 0.18, reason: '地精军火库连环殉爆，传统冷兵器重获青睐' },
      { stockId: 'elix', pct: 0.14, reason: '爆炸烧伤药水紧急脱销' }
    ],
    bribeSelfPct: 0.24,
    bribePeerImpacts: [{ stockId: 'gobx', pct: -0.14, reason: '地精私卖火炮给山贼劫掠商道' }],
    bribeBaseGold: 1_200_000
  },
  crow: {
    slaySelfPct: -0.22,
    slayPeerImpacts: [
      { stockId: 'holy', pct: 0.16, reason: '黑鸦狗仔总部被端，贵族与教会松了一口气' },
      { stockId: 'anvl', pct: 0.12, reason: '做空黑嘴熄火，蓝筹股集体回暖' }
    ],
    bribeSelfPct: 0.23,
    bribePeerImpacts: [{ stockId: 'holy', pct: -0.16, reason: '黑鸦连夜编造大主教桃色绯闻吸金' }],
    bribeBaseGold: 1_350_000
  },
  chim: {
    slaySelfPct: -0.3,
    slayPeerImpacts: [
      { stockId: 'elix', pct: 0.2, reason: '违禁基因改造曝光查封，传统草药重夺市场' },
      { stockId: 'crow', pct: 0.18, reason: '魔王城借壳上市铁证引爆全城恐慌' }
    ],
    bribeSelfPct: 0.28,
    bribePeerImpacts: [{ stockId: 'elix', pct: -0.15, reason: '奇美拉宣布二代龙血药剂碾压传统魔药' }],
    bribeBaseGold: 4_500_000
  },
  boss: {
    slaySelfPct: -0.45,
    slayPeerImpacts: [
      { stockId: 'rust', pct: 0.35, reason: '垄断财阀倒台，人民工坊迎来黄金时代' },
      { stockId: 'crow', pct: 0.25, reason: '百年屠龙骗局大白天下' }
    ],
    bribeSelfPct: 0.38,
    bribePeerImpacts: [
      { stockId: 'holy', pct: 0.22, reason: '新任资本教父续签《永续灾厄做市协议》' },
      { stockId: 'anvl', pct: 0.2, reason: '四大财阀向新庄家宣誓效忠' }
    ],
    bribeBaseGold: 30_000_000
  }
};

export interface EvidenceDef {
  id: EvidenceId;
  index: 1 | 2 | 3 | 4;
  icon: string;
  title: string;
  sourceHint: string;
  summary: string;
}

export const EVIDENCE_CATALOG: EvidenceDef[] = [
  {
    id: 'ev_balrog',
    index: 1,
    icon: '🧾',
    title: '证据①《翠风药业·炎魔高温津贴汇款单》',
    sourceHint: '下本【真刀斩杀】精灵药业厂长掉落',
    summary: '铁证记录精灵药业每月向炎魔领主汇入巨额保养费，换取其定期封锁矿山制造火抗药恐慌。'
  },
  {
    id: 'ev_lich',
    index: 2,
    icon: '📜',
    title: '证据②《大主教与巫妖王五五分成密约》',
    sourceHint: '下本【真刀斩杀】圣光实业大主教掉落',
    summary: '亡灵攻城日期竟由教会市场部提前排期，每卖出一万张赎罪券巫妖王抽成一半！'
  },
  {
    id: 'ev_cartel_ledger',
    index: 3,
    icon: '📓',
    title: '证据③《龙虎榜偶像勇者做局暗账》',
    sourceHint: '击败任意截杀宿敌，或在暗巷将刺客「影」升至 3 级窃取',
    summary: '揭露黄金圣骑·亚瑟等榜首明星勇者全是签约演员，专门直播喊单骗散户接盘后联合砸盘。'
  },
  {
    id: 'ev_chimera_ipo',
    index: 4,
    icon: '👑',
    title: '证据④《魔王城借壳上市招股书原件》',
    sourceHint: '下本【真刀斩杀】奇美拉生科或黑鸦/火药高阶老板掉落',
    summary: '魔王玛门早已不是怪物首领，而是控股四大财阀的幕后董事长，讨伐战争只是收割韭菜的提款机！'
  }
];

export const TACTICAL_SCROLLS: TacticalScrollDef[] = [
  {
    id: 'sc_royal_order',
    icon: '📯',
    name: '伪造皇家采购令',
    baseCost: 80_000,
    desc: '立即将当前选中股票暴力拉升 +16%，并直接撕开涨停封板冲入泡沫超载区！',
    heatGain: 18
  },
  {
    id: 'sc_muddy_short',
    icon: '💣',
    name: '浑水做空黑料',
    baseCost: 80_000,
    desc: '立即将当前选中股票恐慌砸跌 -16%，并直接撕开跌停封板冲入空头泡沫超载区！',
    heatGain: 20
  },
  {
    id: 'sc_halt_lock',
    icon: '🔒',
    name: '魔导停牌锁价符',
    baseCost: 65_000,
    desc: '冻结当前选中股票今日价格与武器觉醒倍率，彻底免疫泡沫破裂闪崩与庄家插针！',
    heatGain: 8
  },
  {
    id: 'sc_vol_overdrive',
    icon: '⚡',
    name: '高频振幅超载符',
    baseCost: 60_000,
    desc: '令当前选中股票在接下来 30 跳内波动率放大 2.6 倍，配合量化/泡沫词条狂飙！',
    heatGain: 12
  }
];

export interface MacroEventTemplate {
  headline: string;
  tone: 'UP' | 'DOWN';
  impacts: Array<{ stockId: StockId; drift: number }>;
}

export const MACRO_CAUSAL_EVENTS: MacroEventTemplate[] = [
  {
    headline: '【生态快讯】炎魔眷属封锁红龙矿坑！冰抗魔药遭疯抢，黑铁矿断供！',
    tone: 'UP',
    impacts: [
      { stockId: 'elix', drift: 0.022 },
      { stockId: 'mine', drift: -0.021 },
      { stockId: 'anvl', drift: -0.012 }
    ]
  },
  {
    headline: '【生态快讯】矮人精炼厂停炉罢工！全城散户退而求其次排队抢购老王铁铺铁剑！',
    tone: 'UP',
    impacts: [
      { stockId: 'rust', drift: 0.025 },
      { stockId: 'anvl', drift: -0.02 }
    ]
  },
  {
    headline: '【生态快讯】腐烂沼泽骷髅海异动！圣光大教堂连夜加印开光赎罪券脱销！',
    tone: 'UP',
    impacts: [
      { stockId: 'holy', drift: 0.024 },
      { stockId: 'gobx', drift: -0.018 }
    ]
  },
  {
    headline: '【生态快讯】公会下调讨伐团运费补贴，迷宫快递爆单，伤药积压滞销！',
    tone: 'UP',
    impacts: [
      { stockId: 'gobx', drift: 0.022 },
      { stockId: 'elix', drift: -0.016 }
    ]
  },
  {
    headline: '【黑市快讯】地精首席技师手搓出六管魔导机枪，各国军火商提麻袋抢购！',
    tone: 'UP',
    impacts: [
      { stockId: 'boom', drift: 0.028 },
      { stockId: 'anvl', drift: 0.014 }
    ]
  },
  {
    headline: '【丑闻快讯】魔导留影石拍下贵族夜会魅魔，信徒信仰崩塌，狗仔小报卖断货！',
    tone: 'DOWN',
    impacts: [
      { stockId: 'holy', drift: -0.024 },
      { stockId: 'crow', drift: 0.025 }
    ]
  },
  {
    headline: '【突发事故】奇美拉三号缝合兽撞碎围墙越狱！生科板块恐慌跳水！',
    tone: 'DOWN',
    impacts: [
      { stockId: 'chim', drift: -0.028 },
      { stockId: 'crow', drift: 0.018 }
    ]
  },
  {
    headline: '【宏观放水】皇家魔导央行宣布降息放水，热钱涌入周期矿产与草根制造！',
    tone: 'UP',
    impacts: [
      { stockId: 'mine', drift: 0.02 },
      { stockId: 'rust', drift: 0.022 },
      { stockId: 'gobx', drift: 0.016 }
    ]
  }
];
