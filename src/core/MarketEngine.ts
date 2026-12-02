import { MACRO_CAUSAL_EVENTS, TACTICAL_SCROLLS } from './CausalEvents';
import {
  ActQuotaConfig,
  InsiderTip,
  MarketFlashNews,
  MarketNotice,
  PendingMarginCall,
  Position,
  RankTier,
  ScrollId,
  StockCatalogItem,
  StockId,
  StockState,
  TradeStats
} from './types';
import { getPositionPnL } from './WeaponCalculator';

export const ACT_QUOTAS: ActQuotaConfig[] = [
  {
    act: 1,
    title: '第 1 幕 · 天台散户',
    subtitle: '老莫递给你 15 万压箱底救命钱，3 天内必须凑齐 50 万还上莉莉丝首期高利贷！',
    deadlineDay: 3,
    quotaAmount: 500_000,
    loanLimit: 1_200_000,
    stockCount: 4,
    desc: '开放 4 家初始企业（含濒危·老王铁铺），用下本做局完成第一桶金翻身'
  },
  {
    act: 2,
    title: '第 2 幕 · 内幕猎手',
    subtitle: '铁砧重工与圣光实业挂牌上市，第 7 天收盘前须上缴 300 万催收死线款！',
    deadlineDay: 7,
    quotaAmount: 3_000_000,
    loanLimit: 8_000_000,
    stockCount: 6,
    desc: '新上市【铁砧重工】【圣光实业】，善用产业链多空双杀与克拉拉验真反割庄家'
  },
  {
    act: 3,
    title: '第 3 幕 · 龙虎游资',
    subtitle: '高波动军火与黑鸦狗仔入局，第 11 天收盘前须凑齐 2,000 万生死过关费！',
    deadlineDay: 11,
    quotaAmount: 20_000_000,
    loanLimit: 50_000_000,
    stockCount: 8,
    desc: '新上市【地精火药】【黑鸦传媒】，撕开涨跌停冲浪狂暴泡沫，迎战龙虎榜宿敌'
  },
  {
    act: 4,
    title: '第 4 幕 · 财阀公敌',
    subtitle: '四大财阀联合围剿，第 15 天收盘前须偿清 1.2 亿巨额赎身债并集齐黑幕铁证！',
    deadlineDay: 15,
    quotaAmount: 120_000_000,
    loanLimit: 260_000_000,
    stockCount: 9,
    desc: '新上市妖股【奇美拉生科】，深挖魔王城借壳上市铁证，备战终局清算'
  },
  {
    act: 5,
    title: '第 5 幕 · 做空魔王城',
    subtitle: '【魔王城控股】正式敲钟上市！第 19 天收盘前攻破总部或冲上 5 亿净值决出终局！',
    deadlineDay: 19,
    quotaAmount: 500_000_000,
    loanLimit: 800_000_000,
    stockCount: 10,
    desc: '全市场 10 家核心企业齐聚，向魔王董事长玛门发起最终总清算'
  }
];

export const STARTING_RESCUE_CASH = 150_000;
export const VICTORY_EQUITY_TARGET = 500_000_000;
export const MIN_ORDER_MARGIN = 10_000;
export const BUBBLE_MAX_PCT = 0.65;

function trimTrailingZeros(numStr: string): string {
  return numStr.replace(/\.0+$/, '').replace(/(\.\d*[1-9])0+$/, '$1');
}

export function formatCnShort(n: number): string {
  const sign = n < 0 ? '-' : '';
  const abs = Math.abs(Math.round(n));
  if (abs >= 100_000_000) {
    const yi = abs / 100_000_000;
    const digits = yi >= 100 ? 0 : yi >= 10 ? 1 : 2;
    return `${sign}${trimTrailingZeros(yi.toFixed(digits))} 亿`;
  }
  if (abs >= 10_000) {
    const wan = abs / 10_000;
    if (wan >= 100) {
      return `${sign}${Math.round(wan).toLocaleString()} 万`;
    }
    const digits = wan >= 10 ? 1 : 2;
    return `${sign}${trimTrailingZeros(wan.toFixed(digits))} 万`;
  }
  return `${sign}${abs.toLocaleString()}`;
}

export function formatCnCoins(n: number): string {
  return `${formatCnShort(n)}金币`;
}

export function formatSignedCnCoins(n: number): string {
  const rounded = Math.round(n);
  const prefix = rounded >= 0 ? '+' : '';
  return `${prefix}${formatCnShort(rounded)}金币`;
}

export function formatDualPnL(n: number): string {
  const rounded = Math.round(n);
  const sign = rounded >= 0 ? '+' : '-';
  const abs = Math.abs(rounded);
  const full = `${sign}${abs.toLocaleString()} 金币`;
  if (abs >= 10_000) {
    return `${full}（${sign}${formatCnShort(abs)}）`;
  }
  return full;
}

export function getCompanyVenueName(sector: string, isFinalCompany = false): string {
  if (isFinalCompany || sector === '终局集团') return '魔王交易所总部';
  if (sector === '草根工坊') return '老王铁匠熔炉铺';
  if (sector === '灾厄医药' || sector === '临床妖股') return '炼金制药车间';
  if (sector === '地下物流') return '哥布林分拣货仓';
  if (sector === '上游周期') return '红龙秘银矿坑';
  if (sector === '矮人军工' || sector === '军火高波') return '重工军火熔炉';
  if (sector === '教会概念') return '圣光赎罪金库';
  if (sector === '恐慌反指') return '黑鸦狗仔暗房';
  return '核心资产厂区';
}

export const STOCK_CATALOG: StockCatalogItem[] = [
  {
    id: 'rust',
    name: '濒危·老王铁铺',
    icon: '🔨',
    sector: '草根工坊',
    traitLabel: '±5%保壳 · 破10摘帽',
    unlockTier: 1,
    initPrice: 2.4,
    baseVol: 0.022,
    isStStock: true,
    stageTheme: 'MINE',
    bossKind: 'BOSS_BALROG',
    bossName: '恶意逼债恶霸监工',
    bossPleadLine: '别砸了！我是铁砧重工派来挤垮老王铁铺的监工，这笔封口费给你，让我把次品剑塞进老王仓库！',
    bossSlayHeadline: '【逆袭头条】无名勇者暴打财阀恶霸，老王铁铺良心铁剑全城卖断货！',
    bossBribeHeadline: '【负面传闻】老王铁铺疑似沦为劣质代工厂，保壳前景蒙上阴影！'
  },
  {
    id: 'elix',
    name: '精灵药业',
    icon: '🧪',
    sector: '灾厄医药',
    traitLabel: '灾厄受益 · 矿山反指',
    unlockTier: 1,
    initPrice: 40,
    baseVol: 0.017,
    stageTheme: 'SWAMP',
    bossKind: 'BOSS_BALROG',
    bossName: '炎魔药厂厂长',
    bossPleadLine: '兄弟留我一命！只要我还在矿坑喷火吓唬市民，精灵药水就能天天涨！这袋黑金拿去花！',
    bossSlayHeadline: '【黑幕爆炸】炎魔厂长伏诛！《高温津贴汇款单》曝光，药价雪崩、封锁矿山全面复工！',
    bossBribeHeadline: '【恐慌延续】勇者宣称炎魔魔焰滔天暂且撤退，市民彻夜排队疯抢抗火药水！',
    evidenceDrop: 'ev_balrog'
  },
  {
    id: 'mine',
    name: '红龙矿业',
    icon: '⛏️',
    sector: '上游周期',
    traitLabel: '大起大落 · 重工上游',
    unlockTier: 1,
    initPrice: 32,
    baseVol: 0.021,
    stageTheme: 'MINE',
    bossKind: 'BOSS_BALROG',
    bossName: '红龙矿阀总管',
    bossPleadLine: '好汉饶命！我们故意捂矿不挖才把矿价炒这么高，分你一箱金条，别炸封矿闸门！',
    bossSlayHeadline: '【垄断告破】红龙矿阀私藏矿仓被砸开，秘银原矿洪流涌入市场，下游铁匠欢呼！',
    bossBribeHeadline: '【减产保价】红龙矿业宣布深层矿脉塌方减产五成，秘银期货应声飙涨！'
  },
  {
    id: 'gobx',
    name: '哥布林速运',
    icon: '📦',
    sector: '地下物流',
    traitLabel: '商道景气 · 弹性活泼',
    unlockTier: 1,
    initPrice: 26,
    baseVol: 0.02,
    stageTheme: 'MINE',
    bossKind: 'BOSS_BALROG',
    bossName: '速运爆炎总监',
    bossPleadLine: '别砍我的冷链车！其实劫道的山贼也是我们养的，不保价就丢件多赚钱啊！分你三成！',
    bossSlayHeadline: '【行业地震】哥布林速运自导自演劫镖骗保败露，股价跳水、狗仔热搜沸腾！',
    bossBribeHeadline: '【垄断提价】哥布林速运宣布全迷宫独家次日达加收护镖费，利润率暴增！'
  },
  {
    id: 'anvl',
    name: '铁砧重工',
    icon: '⚒️',
    sector: '矮人军工',
    traitLabel: '军工龙头 · 矿石剪刀差',
    unlockTier: 2,
    initPrice: 52,
    baseVol: 0.016,
    stageTheme: 'VAULT',
    bossKind: 'BOSS_DRAGON',
    bossName: '矮人熔炉大亨',
    bossPleadLine: '年轻人讲点武德！军务部订单全攥在我手里，收下这笔顾问费，帮我把老王铁铺彻底按死！',
    bossSlayHeadline: '【质量丑闻】铁砧重工招牌巨剑被当众震碎，空心废铁内幕引爆散户恐慌抛售！',
    bossBribeHeadline: '【军工大单】铁砧重工独揽皇家骑士团换装大单，重型铠甲订单排至明年！'
  },
  {
    id: 'holy',
    name: '圣光实业',
    icon: '⛪',
    sector: '教会概念',
    traitLabel: '亚瑟重仓 · 赎罪概念',
    unlockTier: 2,
    initPrice: 48,
    baseVol: 0.019,
    stageTheme: 'VAULT',
    bossKind: 'BOSS_LICH',
    bossName: '披着圣袍的巫妖主教',
    bossPleadLine: '嘘——小声点！信徒要是知道大主教本人就是巫妖王，赎罪券还怎么卖？拿着封口费当没看见！',
    bossSlayHeadline: '【信仰崩塌】圣光大主教竟是亡灵巫妖假扮！《五五分成密约》曝光，赎罪券瞬间变废纸！',
    bossBribeHeadline: '【神迹带货】圣光大教堂举办黄金圣骑祈福法会，全城贵妇排队抢购至尊赎罪券！',
    evidenceDrop: 'ev_lich'
  },
  {
    id: 'boom',
    name: '地精火药',
    icon: '🧨',
    sector: '军火高波',
    traitLabel: '超高振幅 · 疯狗最爱',
    unlockTier: 3,
    initPrice: 36,
    baseVol: 0.028,
    stageTheme: 'MINE',
    bossKind: 'BOSS_BALROG',
    bossName: '六管加特林狂人厂长',
    bossPleadLine: '哈哈哈哈别拔引信！我们一边卖炮给公会一边卖炮给魔王军，双倍军火钱分你一份干不干？！',
    bossSlayHeadline: '【惊天殉爆】地精火药地下走私总库连环爆炸，资敌铁证遭查封！',
    bossBribeHeadline: '【军备竞赛】南北边境同时追加十万桶高爆魔晶火药，军火板块原地起飞！'
  },
  {
    id: 'crow',
    name: '黑鸦传媒',
    icon: '🐦‍⬛',
    sector: '恐慌反指',
    traitLabel: '大盘越跌 · 它越暴涨',
    unlockTier: 3,
    initPrice: 28,
    baseVol: 0.026,
    isInverseVix: true,
    stageTheme: 'SWAMP',
    bossKind: 'BOSS_LICH',
    bossName: '黑鸦流量巫妖总编',
    bossPleadLine: '别砸留影石！全城的假研报和杀猪盘热搜都是我替财阀发的，给你封大红包，明天你想吹哪只票我帮你吹！',
    bossSlayHeadline: '【水军覆灭】黑鸦传媒地下造谣中心被端，财阀操纵舆论黑幕公之于众！',
    bossBribeHeadline: '【流量狂欢】黑鸦传媒独家连载豪门惊天八卦，全城吃瓜群众疯狂充值订阅！'
  },
  {
    id: 'chim',
    name: '奇美拉生科',
    icon: '🧬',
    sector: '临床妖股',
    traitLabel: '暴涨暴跌 · 妖股之王',
    unlockTier: 4,
    initPrice: 64,
    baseVol: 0.031,
    stageTheme: 'SWAMP',
    bossKind: 'BOSS_DRAGON',
    bossName: '缝合魔龙怪医院长',
    bossPleadLine: '停手！这头实验龙体内缝着《魔王城借壳上市招股书》，杀了我四大财阀绝不会放过你！拿钱走人吧！',
    bossSlayHeadline: '【世纪骗局】奇美拉母体被斩碎，体内竟藏《魔王城借壳上市招股书》，全市场三观震碎！',
    bossBribeHeadline: '【临床奇迹】奇美拉生科宣布不死龙血基因针三期临床大获成功，游资疯狂抢筹！',
    evidenceDrop: 'ev_chimera_ipo'
  },
  {
    id: 'boss',
    name: '魔王城控股',
    icon: '👑',
    sector: '终局集团',
    traitLabel: '万恶之源 · 终局决战',
    unlockTier: 5,
    initPrice: 120,
    baseVol: 0.025,
    stageTheme: 'HQ',
    bossKind: 'BOSS_CHAIRMAN',
    bossName: '魔王城董事长 · 玛门',
    bossPleadLine: '不愧是从天台爬回来的疯子！杀了我，全大陆讨伐产业链崩盘谁来发工资？签下这份合同，你就是新任魔王董事长！',
    bossSlayHeadline: '【黑色星期五】散户勇者一剑劈碎黑金王座，百年养寇骗局彻底终结！',
    bossBribeHeadline: '【新王登基】传奇游资全资接管魔王城董事会，新的资本帝国降临王都！',
    isFinalCompany: true
  }
];

export class MarketEngine {
  public day = 1;
  public dayTick = 0;
  public readonly maxDayTicks = 96;
  public cash = STARTING_RESCUE_CASH;
  public rankTier: RankTier = 1;
  public quotaPaidInAct = 0;

  // 地精金库救命贷：3% 日息（莉莉丝好感升级可减免）
  public loanDebt = 0;
  public loanDailyRate = 0.03;

  // 财阀警戒度（0 ~ 100）：越高越容易招来盘中恶意插针与宿敌进本截杀
  public cartelHeat = 0;

  // 真假传呼机内幕与商战控盘卷轴库存
  public dailyTip: InsiderTip | null = null;
  public scrolls: Record<ScrollId, number> = {
    sc_royal_order: 0,
    sc_muddy_short: 0,
    sc_halt_lock: 0,
    sc_vol_overdrive: 0
  };

  // *ST老王铁铺退市赔付遗物
  public hasRetailTearsRelic = false;

  public readonly maxLeverage = 50;
  public readonly dailyLimitPct = 0.1;
  public readonly feeRate = 0.0015;

  public stocks: Record<StockId, StockState>;
  public positions: Position[] = [];
  public pendingMarginCalls: PendingMarginCall[] = [];
  public flashNews: MarketFlashNews[] = [];
  public stats: TradeStats = {
    closedTrades: 0,
    winTrades: 0,
    totalRealizedPnL: 0,
    bestTradePnL: 0,
    worstTradePnL: 0,
    liquidations: 0,
    raidsCompleted: 0,
    bubblesTriggered: 0,
    rivalsDefeated: 0
  };

  private nextPosId = 1;
  private ticksSinceNews = 0;

  constructor() {
    this.stocks = this.createInitialStocks();
    this.seedInitialHistory();
    this.rollDailyInsiderTip();
    this.pushFlashNews(
      '天台重生第 1 天：距首期 50 万死线剩 3 天！先买涨或买跌，再进厂砸盘护盘快速翻身！',
      'INFO'
    );
  }

  private createInitialStocks(): Record<StockId, StockState> {
    const out = {} as Record<StockId, StockState>;
    for (const item of STOCK_CATALOG) {
      out[item.id] = {
        id: item.id,
        name: item.name,
        icon: item.icon,
        sector: item.sector,
        traitLabel: item.traitLabel,
        unlockTier: item.unlockTier,
        unlocked: item.unlockTier <= 1,
        initPrice: item.initPrice,
        prevClose: item.initPrice,
        price: item.initPrice,
        baseVol: item.baseVol,
        trendBias: (Math.random() - 0.5) * 0.006,
        newsDrift: 0,
        newsDriftTicks: 0,
        isStStock: !!item.isStStock,
        stGraduated: false,
        stDelisted: false,
        isInverseVix: !!item.isInverseVix,
        bubbleUnsealedUp: false,
        bubbleUnsealedDown: false,
        haltLockedToday: false,
        volBoostTicks: 0,
        stageTheme: item.stageTheme,
        bossKind: item.bossKind,
        bossName: item.bossName,
        isFinalCompany: !!item.isFinalCompany,
        candles: []
      };
    }
    return out;
  }

  private seedInitialHistory(): void {
    for (const st of Object.values(this.stocks)) {
      let cur = +(st.initPrice * (0.97 + Math.random() * 0.06)).toFixed(2);
      st.candles = [];
      for (let i = 0; i < 18; i++) {
        const open = cur;
        const delta = (Math.random() - 0.49) * st.baseVol * 1.05;
        const minFloor = st.isStStock ? 1.35 : 1.0;
        const close = +Math.max(minFloor, open * (1 + delta)).toFixed(2);
        const wick = st.baseVol * 0.42;
        const high = +Math.max(open, close, close * (1 + Math.random() * wick)).toFixed(2);
        const low = +Math.max(minFloor * 0.9, Math.min(open, close, close * (1 - Math.random() * wick))).toFixed(2);
        st.candles.push({ open, high, low, close });
        cur = close;
      }
      st.prevClose = cur;
      st.price = cur;
    }
  }

  public getCatalogItem(stockId: StockId): StockCatalogItem {
    return STOCK_CATALOG.find((c) => c.id === stockId) ?? STOCK_CATALOG[0];
  }

  public getUnlockedStocks(): StockState[] {
    return STOCK_CATALOG.map((c) => this.stocks[c.id]).filter((s) => s.unlocked && !s.stDelisted);
  }

  public getActConfig(act: RankTier = this.rankTier): ActQuotaConfig {
    return ACT_QUOTAS.find((a) => a.act === act) ?? ACT_QUOTAS[0];
  }

  public getNextActConfig(): ActQuotaConfig | null {
    return ACT_QUOTAS.find((a) => a.act === this.rankTier + 1) ?? null;
  }

  public getRemainingActQuota(): number {
    const cfg = this.getActConfig();
    return Math.max(0, +(cfg.quotaAmount - this.quotaPaidInAct).toFixed(2));
  }

  public getDaysLeftInAct(): number {
    return Math.max(0, this.getActConfig().deadlineDay - this.day + 1);
  }

  public getLoanLimit(bonusMult = 1): number {
    return Math.round(this.getActConfig().loanLimit * bonusMult);
  }

  public getRemainingLoanQuota(bonusMult = 1): number {
    return Math.max(0, +(this.getLoanLimit(bonusMult) - this.loanDebt).toFixed(2));
  }

  public getNextDayInterest(): number {
    if (this.loanDebt <= 0) return 0;
    return Math.max(1, Math.ceil(this.loanDebt * this.loanDailyRate));
  }

  public addCartelHeat(delta: number): void {
    this.cartelHeat = Math.max(0, Math.min(100, Math.round(this.cartelHeat + delta)));
  }

  /**
   * 常规涨跌停边界 vs 破板泡沫超载边界：
   * - *ST老王铁铺摘帽前常规 ±5%，普通股常规 ±10%
   * - 一旦该方向被下本/卷轴撕开封板（bubbleUnsealed），上限扩张至 ±65% 泡沫极值！
   */
  public getNormalSealBounds(stockId: StockId): { upper: number; lower: number } {
    const st = this.stocks[stockId];
    const basePct = st.isStStock && !st.stGraduated ? 0.05 : this.dailyLimitPct;
    return {
      upper: +(st.prevClose * (1 + basePct)).toFixed(2),
      lower: +Math.max(0.4, st.prevClose * (1 - basePct)).toFixed(2)
    };
  }

  public getLimitBounds(stockId: StockId): { upper: number; lower: number } {
    const st = this.stocks[stockId];
    const normal = this.getNormalSealBounds(stockId);
    const upper = st.bubbleUnsealedUp ? +(st.prevClose * (1 + BUBBLE_MAX_PCT)).toFixed(2) : normal.upper;
    const lower = st.bubbleUnsealedDown ? +Math.max(0.4, st.prevClose * (1 - BUBBLE_MAX_PCT)).toFixed(2) : normal.lower;
    return { upper, lower };
  }

  public isLimitUp(stockId: StockId): boolean {
    const st = this.stocks[stockId];
    if (st.bubbleUnsealedUp) {
      const { upper } = this.getLimitBounds(stockId);
      return st.price >= upper - 0.005;
    }
    const { upper } = this.getNormalSealBounds(stockId);
    return st.price >= upper - 0.005;
  }

  public isLimitDown(stockId: StockId): boolean {
    const st = this.stocks[stockId];
    if (st.bubbleUnsealedDown) {
      const { lower } = this.getLimitBounds(stockId);
      return st.price <= lower + 0.005;
    }
    const { lower } = this.getNormalSealBounds(stockId);
    return st.price <= lower + 0.005;
  }

  public isInBubbleOverdrive(stockId: StockId): boolean {
    const st = this.stocks[stockId];
    const normal = this.getNormalSealBounds(stockId);
    return st.price > normal.upper + 0.01 || st.price < normal.lower - 0.01;
  }

  public unsealBubble(stockId: StockId, dir: 'UP' | 'DOWN', extraNotices?: MarketNotice[]): boolean {
    const st = this.stocks[stockId];
    if (!st || st.stDelisted) return false;
    if (dir === 'UP' && !st.bubbleUnsealedUp) {
      st.bubbleUnsealedUp = true;
      this.stats.bubblesTriggered += 1;
      const text = `🫧 【破板超载】${st.name}撕裂涨停封板，冲入最高 +65% 狂暴多头泡沫区（小心闪崩回吐）！`;
      this.pushFlashNews(text, 'UP', stockId);
      extraNotices?.push({ type: 'BUBBLE_OVERDRIVE', stockId, text });
      return true;
    }
    if (dir === 'DOWN' && !st.bubbleUnsealedDown) {
      st.bubbleUnsealedDown = true;
      this.stats.bubblesTriggered += 1;
      const text = `🫧 【破板超载】${st.name}击穿跌停底板，坠入最高 -65% 狂暴空头深渊（小心暴力反抽）！`;
      this.pushFlashNews(text, 'DOWN', stockId);
      extraNotices?.push({ type: 'BUBBLE_OVERDRIVE', stockId, text });
      return true;
    }
    return false;
  }

  public forceBubbleBurst(stockId: StockId): MarketNotice[] {
    const st = this.stocks[stockId];
    if (!st || st.haltLockedToday) return [];
    const pct = this.getDayChangePct(stockId);
    if (Math.abs(pct) <= 0.1) return [];
    const snapBack = pct > 0 ? -0.22 : 0.22;
    st.bubbleUnsealedUp = false;
    st.bubbleUnsealedDown = false;
    const open = st.price;
    const close = +Math.max(0.5, open * (1 + snapBack)).toFixed(2);
    st.price = close;
    st.candles.push({
      open,
      high: Math.max(open, close),
      low: Math.min(open, close),
      close,
      tag: 'BURST'
    });
    if (st.candles.length > 60) st.candles.shift();
    const headline = `💥 【泡沫破裂】${st.name}高位接盘资金断链，瞬间剧烈反杀 ${snapBack > 0 ? '+' : ''}${Math.round(snapBack * 100)}%！`;
    this.pushFlashNews(headline, snapBack > 0 ? 'UP' : 'DOWN', stockId);
    const notices: MarketNotice[] = [{ type: 'BUBBLE_BURST', stockId, text: headline }];
    notices.push(...this.evaluatePositionsAfterPriceMove());
    return notices;
  }

  public getDayChangePct(stockId: StockId): number {
    const st = this.stocks[stockId];
    return (st.price - st.prevClose) / Math.max(0.01, st.prevClose);
  }

  public rollDailyInsiderTip(autoVerify = false): InsiderTip {
    const pool = this.getUnlockedStocks().filter((s) => !s.isFinalCompany);
    const pick = pool[Math.floor(Math.random() * pool.length)] ?? this.stocks.elix;
    const claimedDir: 'UP' | 'DOWN' = Math.random() < 0.52 ? 'UP' : 'DOWN';
    const isTrap = Math.random() < 0.32;
    const actualDir: 'UP' | 'DOWN' = isTrap ? (claimedDir === 'UP' ? 'DOWN' : 'UP') : claimedDir;

    const headline =
      claimedDir === 'UP'
        ? `加密传呼：据传【${pick.name}】今日盘中将有神秘大单扫货暴拉，速跟买涨！`
        : `加密传呼：据传【${pick.name}】仓库突发亏空丑闻，盘中即将跳水，速买跌！`;

    const trapRevealText = isTrap
      ? `⚠️ 克拉拉验真：【杀猪盘假消息！】这是财阀故意放风骗散户接盘，真实底牌是盘中${actualDir === 'UP' ? '暴力拉升轧空' : '瀑布砸盘出货'}，反着买直接收割庄家！`
      : `✅ 克拉拉验真：【千真万确！】线报属实，${pick.name}今日盘中确实会向${actualDir === 'UP' ? '上猛拉' : '下猛砸'}！`;

    this.dailyTip = {
      day: this.day,
      stockId: pick.id,
      claimedDir,
      actualDir,
      isTrap,
      verified: autoVerify,
      headline,
      trapRevealText,
      triggered: false
    };
    return this.dailyTip;
  }

  public useTacticalScroll(
    scrollId: ScrollId,
    stockId: StockId
  ): { ok: boolean; msg: string; notices: MarketNotice[] } {
    if ((this.scrolls[scrollId] ?? 0) <= 0) {
      return { ok: false, msg: '背包里没有这张商战卷轴，可去盟友街区找刺客「影」采购', notices: [] };
    }
    const st = this.stocks[stockId];
    if (!st || !st.unlocked || st.stDelisted) {
      return { ok: false, msg: '目标股票不可操作', notices: [] };
    }
    const def = TACTICAL_SCROLLS.find((s) => s.id === scrollId)!;
    this.scrolls[scrollId] -= 1;
    this.addCartelHeat(def.heatGain);
    const notices: MarketNotice[] = [];

    if (scrollId === 'sc_royal_order') {
      this.unsealBubble(stockId, 'UP', notices);
      notices.push(...this.tick({ [stockId]: 0.16 }, true));
      return { ok: true, msg: `已拍出【${def.name}】！${st.name}撕裂涨停暴力拉升！`, notices };
    }
    if (scrollId === 'sc_muddy_short') {
      this.unsealBubble(stockId, 'DOWN', notices);
      notices.push(...this.tick({ [stockId]: -0.16 }, true));
      return { ok: true, msg: `已拍出【${def.name}】！${st.name}击穿跌停恐慌跳水！`, notices };
    }
    if (scrollId === 'sc_halt_lock') {
      st.haltLockedToday = true;
      const text = `🔒 【停牌锁价】${st.name}已被魔导封印锁定在 ${st.price.toFixed(2)} 金币，今日免疫泡沫闪崩！`;
      this.pushFlashNews(text, 'INFO', stockId);
      notices.push({ type: 'FLASH_NEWS', stockId, text });
      return { ok: true, msg: `已锁定【${st.name}】今日价格与武器倍率！`, notices };
    }
    st.volBoostTicks = 30;
    const text = `⚡ 【振幅超载】${st.name}魔力炉过载，接下来 30 跳波动幅度放大 2.6 倍！`;
    this.pushFlashNews(text, 'INFO', stockId);
    notices.push({ type: 'FLASH_NEWS', stockId, text });
    return { ok: true, msg: `已激活【${st.name}】2.6 倍狂暴振幅！`, notices };
  }

  public pushFlashNews(headline: string, tone: MarketFlashNews['tone'], stockId?: StockId): void {
    this.flashNews.unshift({ headline, tone, stockId });
    if (this.flashNews.length > 12) this.flashNews.pop();
  }

  public getLatestFlashNews(): MarketFlashNews {
    return this.flashNews[0] ?? { headline: '留意传呼机内幕与上下游因果链，下本亲手改写盘面！', tone: 'INFO' };
  }

  public calcTradeFee(notional: number): number {
    return +Math.max(100, notional * this.feeRate).toFixed(2);
  }

  public getMaxSafeMargin(leverage: number): number {
    const safeLev = Math.max(1, Math.min(this.maxLeverage, Math.round(leverage)));
    if (this.cash <= 200) return 0;
    const byRate = Math.floor(this.cash / (1 + safeLev * this.feeRate));
    const byMinFee = Math.floor(this.cash - 100);
    return Math.max(0, Math.min(byRate, byMinFee));
  }

  public getLiquidationPrice(pos: Position, maxLossRatio = 0.8): number | null {
    if (pos.leverage <= 1) return null;
    const maxAdversePct = maxLossRatio / pos.leverage;
    return pos.dir === 'LONG'
      ? +Math.max(0.01, pos.entryPrice * (1 - maxAdversePct)).toFixed(2)
      : +(pos.entryPrice * (1 + maxAdversePct)).toFixed(2);
  }

  public getNetEquity(): number {
    let total = this.cash - this.loanDebt;
    for (const pos of this.positions) {
      const st = this.stocks[pos.stockId];
      total += pos.margin + getPositionPnL(pos, st.price);
    }
    return +total.toFixed(2);
  }

  public isBankrupt(raidsLeftToday = 0, loanBonusMult = 1): boolean {
    if (this.positions.length > 0 || raidsLeftToday > 0) return false;
    const minRequired = MIN_ORDER_MARGIN + this.calcTradeFee(MIN_ORDER_MARGIN);
    return this.cash + this.getRemainingLoanQuota(loanBonusMult) + 1e-6 < minRequired;
  }

  public syncNextPosId(): void {
    let maxNum = 0;
    const seen = new Set<string>();
    for (const pos of this.positions) {
      const m = /^pos_(\d+)$/.exec(pos.id);
      if (m) maxNum = Math.max(maxNum, Number(m[1]));
    }
    this.nextPosId = Math.max(1, maxNum + 1);
    for (const pos of this.positions) {
      if (!pos.id || seen.has(pos.id)) {
        pos.id = `pos_${this.nextPosId++}`;
      }
      seen.add(pos.id);
    }
  }

  public borrowLoan(amount: number, bonusMult = 1): { ok: boolean; msg: string } {
    if (!Number.isFinite(amount)) return { ok: false, msg: '借款金额无效' };
    const req = Math.round(amount);
    if (req <= 0) return { ok: false, msg: '借款金额必须大于 0 金币' };
    const quota = this.getRemainingLoanQuota(bonusMult);
    if (quota <= 0) return { ok: false, msg: `已达当前借款上限（${formatCnCoins(this.getLoanLimit(bonusMult))}）` };
    const actual = Math.min(req, Math.floor(quota));
    if (actual <= 0) return { ok: false, msg: '剩余可借额度不足' };

    this.loanDebt = +(this.loanDebt + actual).toFixed(2);
    this.cash = +(this.cash + actual).toFixed(2);
    return {
      ok: true,
      msg: `向莉莉丝借入救命贷 ${formatCnCoins(actual)}（总欠款 ${formatCnShort(this.loanDebt)} / ${formatCnCoins(this.getLoanLimit(bonusMult))}）`
    };
  }

  public repayLoan(amount: number): { ok: boolean; msg: string } {
    if (!Number.isFinite(amount)) return { ok: false, msg: '还款金额无效' };
    if (this.loanDebt <= 0) return { ok: false, msg: '当前没有莉莉丝小金库欠款' };
    const pay = Math.min(Math.max(0, amount), this.loanDebt, this.cash);
    if (pay <= 0) return { ok: false, msg: '可用现金不足以还款' };
    this.cash = +(this.cash - pay).toFixed(2);
    this.loanDebt = +Math.max(0, this.loanDebt - pay).toFixed(2);
    return {
      ok: true,
      msg:
        this.loanDebt <= 0
          ? `还清 ${formatCnCoins(pay)}，小金库周转欠款已结清！`
          : `已还 ${formatCnCoins(pay)}，剩余小金库借款 ${formatCnCoins(this.loanDebt)}`
    };
  }

  /**
   * 主动或死线日缴纳本幕催债目标，缴清后立即解锁下一幕新上市股票与更高授信！
   */
  public payActQuota(amount?: number): { ok: boolean; msg: string; notices: MarketNotice[]; promoted: boolean } {
    if (this.rankTier >= 5) {
      return { ok: false, msg: '当前已是第 5 幕终局清算，直接积攒 5 亿净值或攻破魔王城总部即可通关！', notices: [], promoted: false };
    }
    const need = this.getRemainingActQuota();
    if (need <= 0) {
      return { ok: false, msg: '本幕催债死线已结清', notices: [], promoted: false };
    }
    const req = amount !== undefined ? Math.min(need, Math.max(0, amount)) : need;
    const pay = Math.min(req, this.cash);
    if (pay <= 0) {
      return { ok: false, msg: `可用现金不足，请先平仓兑现利润（还需缴 ${formatCnCoins(need)}）`, notices: [], promoted: false };
    }

    this.cash = +(this.cash - pay).toFixed(2);
    this.quotaPaidInAct = +(this.quotaPaidInAct + pay).toFixed(2);
    const notices: MarketNotice[] = [];

    if (this.getRemainingActQuota() <= 0.5) {
      const finishedAct = this.rankTier;
      this.rankTier = (this.rankTier + 1) as RankTier;
      this.quotaPaidInAct = 0;
      const nextCfg = this.getActConfig();
      const newlyListed: string[] = [];
      for (const st of Object.values(this.stocks)) {
        if (!st.unlocked && !st.stDelisted && st.unlockTier <= this.rankTier) {
          st.unlocked = true;
          newlyListed.push(st.name);
        }
      }
      const text = `🎉 缴清第 ${finishedAct} 幕催收款，晋入【${nextCfg.title}】！新股敲钟上市：${newlyListed.join('、') || '全板块齐聚'}！`;
      this.pushFlashNews(text, 'UP');
      notices.push({ type: 'QUOTA_PAID', text, goldDelta: -Math.round(pay) });
      notices.push({ type: 'RANK_UP', text });
      return { ok: true, msg: text, notices, promoted: true };
    }

    const left = this.getRemainingActQuota();
    const msg = `已向催收员预缴 ${formatCnCoins(pay)}，本幕死线还差 ${formatCnCoins(left)}`;
    notices.push({ type: 'QUOTA_PAID', text: msg, goldDelta: -Math.round(pay) });
    return { ok: true, msg, notices, promoted: false };
  }

  public openPosition(
    stockId: StockId,
    dir: 'LONG' | 'SHORT',
    margin: number,
    leverage: number,
    takeProfitPct?: number,
    stopLossPct?: number
  ): { ok: boolean; msg: string; boughtNearHigh?: boolean } {
    const st = this.stocks[stockId];
    if (!st || !st.unlocked) return { ok: false, msg: '该企业尚未上市，推进下一幕后解锁' };
    if (st.stDelisted) return { ok: false, msg: `${st.name}已强制退市摘牌，无法再交易` };

    if (dir === 'LONG' && this.isLimitUp(stockId)) {
      return { ok: false, msg: `${st.name}已封死涨停板，下本砸护或拍采购令撕开泡沫后方可追买（可反手买跌或平仓）` };
    }
    if (dir === 'SHORT' && this.isLimitDown(stockId)) {
      return { ok: false, msg: `${st.name}已封死跌停板，下本砸盘或拍黑料撕开泡沫后方可追空（可反手买涨或平仓）` };
    }

    if (!Number.isFinite(margin) || !Number.isFinite(leverage) || margin <= 0) {
      return { ok: false, msg: '请输入有效的正数投入本金' };
    }
    const cleanMargin = Math.floor(margin);
    const safeLev = Math.max(1, Math.min(this.maxLeverage, Math.round(leverage)));
    if (cleanMargin < MIN_ORDER_MARGIN) {
      return { ok: false, msg: `单笔投入本金最少 ${formatCnCoins(MIN_ORDER_MARGIN)}` };
    }

    const notional = +(cleanMargin * safeLev).toFixed(2);
    const fee = this.calcTradeFee(notional);
    if (this.cash + 1e-6 < cleanMargin + fee) {
      return { ok: false, msg: `现金不足（需本金 ${formatCnCoins(cleanMargin)} + 手续费 ${formatCnCoins(fee)}）` };
    }

    this.cash = +(this.cash - cleanMargin - fee).toFixed(2);

    let boughtNearHigh = false;
    if (dir === 'LONG' && st.candles.length >= 6) {
      const recent = st.candles.slice(-20);
      const maxHigh = Math.max(...recent.map((c) => c.high));
      const minLow = Math.min(...recent.map((c) => c.low));
      if (maxHigh > minLow * 1.015 && st.price >= maxHigh * 0.992) {
        boughtNearHigh = true;
      }
    }

    const existing = this.positions.find((p) => p.stockId === stockId && p.dir === dir);
    if (existing) {
      const totalMargin = +(existing.margin + cleanMargin).toFixed(2);
      const totalNotional = +(existing.notional + notional).toFixed(2);
      const oldQty = existing.notional / Math.max(0.01, existing.entryPrice);
      const newQty = notional / Math.max(0.01, st.price);
      existing.margin = totalMargin;
      existing.notional = totalNotional;
      existing.leverage = +(totalNotional / Math.max(0.01, totalMargin)).toFixed(4);
      existing.entryPrice = +(totalNotional / Math.max(1e-6, oldQty + newQty)).toFixed(4);
      if (takeProfitPct !== undefined) existing.takeProfitPct = takeProfitPct;
      if (stopLossPct !== undefined) existing.stopLossPct = stopLossPct;
      return {
        ok: true,
        msg: `加仓合并：${dir === 'LONG' ? '买涨' : '买跌'}${st.name}，最新均价 ${existing.entryPrice.toFixed(2)} 金币`,
        boughtNearHigh
      };
    }

    this.positions.push({
      id: `pos_${this.nextPosId++}`,
      stockId,
      dir,
      margin: cleanMargin,
      leverage: safeLev,
      notional,
      entryPrice: st.price,
      openedDay: this.day,
      takeProfitPct,
      stopLossPct
    });

    return {
      ok: true,
      msg: `已${dir === 'LONG' ? '买涨' : '买跌'}${st.name}（规模 ${formatCnCoins(notional)} · ${safeLev}倍杠杆）`,
      boughtNearHigh
    };
  }

  public closePosition(
    id: string,
    opts?: { feeWaived?: boolean; limitBonusRate?: number }
  ): { ok: boolean; msg: string; pnl: number; bonus: number; fee: number; dir?: 'LONG' | 'SHORT' } {
    const idx = this.positions.findIndex((p) => p.id === id);
    if (idx < 0) return { ok: false, msg: '该持仓已不存在', pnl: 0, bonus: 0, fee: 0 };
    const pos = this.positions[idx];
    const st = this.stocks[pos.stockId];

    const rawPnl = getPositionPnL(pos, st.price);
    const fee = opts?.feeWaived && rawPnl > 0 ? 0 : this.calcTradeFee(pos.notional);
    const baseNet = +(rawPnl - fee).toFixed(2);
    const bonus =
      opts?.limitBonusRate && opts.limitBonusRate > 0 && baseNet > 0
        ? +(baseNet * opts.limitBonusRate).toFixed(2)
        : 0;
    const netPnl = +(baseNet + bonus).toFixed(2);
    const payout = Math.max(0, +(pos.margin + netPnl).toFixed(2));
    this.cash = +(this.cash + payout).toFixed(2);
    this.positions.splice(idx, 1);
    this.pendingMarginCalls = this.pendingMarginCalls.filter((mc) => mc.posId !== id);
    this.recordClosedTrade(netPnl, false);

    if (netPnl >= pos.margin * 1.5 && pos.leverage >= 10) {
      this.addCartelHeat(8);
    }

    return {
      ok: true,
      msg:
        bonus > 0
          ? `超载收割${st.name}：${formatDualPnL(netPnl)}（免平仓费 + 绩效红利 ${formatCnCoins(bonus)}）`
          : `已平仓${st.name}：${formatDualPnL(netPnl)}`,
      pnl: netPnl,
      bonus,
      fee,
      dir: pos.dir
    };
  }

  public closeAllPositions(): MarketNotice[] {
    const notices: MarketNotice[] = [];
    const ids = this.positions.map((p) => p.id);
    let totalPnl = 0;
    let count = 0;
    for (const id of ids) {
      const res = this.closePosition(id);
      if (res.ok) {
        totalPnl += res.pnl;
        count++;
      }
    }
    if (count > 0) {
      notices.push({
        type: 'ORDER_FLOW',
        text: `一键全部平仓 ${count} 笔：${formatDualPnL(totalPnl)}`,
        goldDelta: Math.round(totalPnl)
      });
    }
    return notices;
  }

  public resolveMarginCall(
    posId: string,
    action: 'ADD_CASH' | 'BORROW' | 'LIQUIDATE',
    loanBonusMult = 1
  ): { ok: boolean; msg: string; notices: MarketNotice[] } {
    const mcIdx = this.pendingMarginCalls.findIndex((m) => m.posId === posId);
    if (mcIdx < 0) return { ok: false, msg: '该抢救记录已处理', notices: [] };
    const mc = this.pendingMarginCalls[mcIdx];
    const posIdx = this.positions.findIndex((p) => p.id === posId);
    if (posIdx < 0) {
      this.pendingMarginCalls.splice(mcIdx, 1);
      return { ok: true, msg: '仓位已结束', notices: [] };
    }
    const pos = this.positions[posIdx];

    if (action === 'ADD_CASH') {
      const add = mc.suggestedTopUp;
      if (this.cash + 1e-6 < add) {
        return { ok: false, msg: `现金不足（需要 ${formatCnCoins(add)} 补仓）`, notices: [] };
      }
      this.cash = +(this.cash - add).toFixed(2);
      pos.margin = +(pos.margin + add).toFixed(2);
      pos.leverage = Math.max(1, +(pos.notional / pos.margin).toFixed(4));
      this.pendingMarginCalls.splice(mcIdx, 1);
      return {
        ok: true,
        msg: `现金补仓 ${formatCnCoins(add)}，${mc.stockName}成功脱离爆仓线！`,
        notices: []
      };
    }

    if (action === 'BORROW') {
      const add = mc.suggestedTopUp;
      const quota = this.getRemainingLoanQuota(loanBonusMult);
      if (quota + 1e-6 < add) {
        return {
          ok: false,
          msg: `剩余借款额度不足（需 ${formatCnCoins(add)}，仅剩 ${formatCnCoins(quota)}）`,
          notices: []
        };
      }
      this.loanDebt = +(this.loanDebt + add).toFixed(2);
      pos.margin = +(pos.margin + add).toFixed(2);
      pos.leverage = Math.max(1, +(pos.notional / pos.margin).toFixed(4));
      this.pendingMarginCalls.splice(mcIdx, 1);
      return {
        ok: true,
        msg: `向莉莉丝紧急借贷 ${formatCnCoins(add)} 保住${mc.stockName}危仓！`,
        notices: []
      };
    }

    const residual = Math.max(0, +(pos.margin - mc.loss).toFixed(2));
    this.cash = +(this.cash + residual).toFixed(2);
    const realizedLoss = -(pos.margin - residual);
    this.positions.splice(posIdx, 1);
    this.pendingMarginCalls.splice(mcIdx, 1);
    this.recordClosedTrade(realizedLoss, true);

    const notices: MarketNotice[] = [
      {
        type: 'MARGIN_CALL',
        stockId: pos.stockId,
        text: `${mc.stockName}已认栽平仓，退回火种残值 ${formatCnCoins(residual)}`
      }
    ];
    return {
      ok: true,
      msg: `${mc.stockName}已认栽平仓，退回残值 ${formatCnCoins(residual)}`,
      notices
    };
  }

  private recordClosedTrade(netPnl: number, isLiquidation: boolean): void {
    this.stats.closedTrades += 1;
    if (netPnl > 0) this.stats.winTrades += 1;
    this.stats.totalRealizedPnL = +(this.stats.totalRealizedPnL + netPnl).toFixed(2);
    if (netPnl > this.stats.bestTradePnL) this.stats.bestTradePnL = +netPnl.toFixed(2);
    if (netPnl < this.stats.worstTradePnL) this.stats.worstTradePnL = +netPnl.toFixed(2);
    if (isLiquidation) this.stats.liquidations += 1;
  }

  private checkStMilestones(st: StockState, notices: MarketNotice[]): void {
    if (!st.isStStock || st.stDelisted) return;

    if (!st.stGraduated && st.price >= 10.0) {
      st.stGraduated = true;
      st.name = '老王精工';
      st.traitLabel = '摘帽逆袭 · 神刀宗师';
      const text = '🔥 【草根神话】濒危·老王铁铺股价突破 10 金币正式摘帽更名「老王精工」，永久锻出《弑神草根太刀》！';
      this.pushFlashNews(text, 'UP', st.id);
      notices.push({ type: 'ST_GRADUATED', stockId: st.id, text });
      return;
    }

    if (!st.stGraduated && st.price <= 1.0) {
      st.stDelisted = true;
      this.hasRetailTearsRelic = true;
      // 自动按残值清退该股持仓
      const kept: Position[] = [];
      for (const p of this.positions) {
        if (p.stockId === st.id) {
          const pnl = getPositionPnL(p, st.price);
          const payout = Math.max(0, +(p.margin + pnl).toFixed(2));
          this.cash = +(this.cash + payout).toFixed(2);
          this.recordClosedTrade(pnl, pnl < 0);
        } else {
          kept.push(p);
        }
      }
      this.positions = kept;
      this.pendingMarginCalls = this.pendingMarginCalls.filter((m) => m.stockId !== st.id);
      const text = '💔 【面值退市】濒危·老王铁铺跌破 1.00 金币摘牌退市！诺拉含泪赠予遗物《散户的眼泪》（全武器伤害永久 +25%）！';
      this.pushFlashNews(text, 'DOWN', st.id);
      notices.push({ type: 'ST_DELISTED', stockId: st.id, text });
    }
  }

  public evaluatePositionsAfterPriceMove(maxLossRatio = 0.8): MarketNotice[] {
    const notices: MarketNotice[] = [];
    const survivors: Position[] = [];

    for (const pos of this.positions) {
      const st = this.stocks[pos.stockId];
      if (!st || st.stDelisted) continue;
      const latest = st.candles[st.candles.length - 1];
      const worstPrice = pos.dir === 'LONG' ? (latest?.low ?? st.price) : (latest?.high ?? st.price);
      const worstPnL = getPositionPnL(pos, worstPrice);

      if (pos.leverage > 1 && worstPnL <= -pos.margin * maxLossRatio) {
        const loss = +Math.min(pos.margin, Math.abs(worstPnL)).toFixed(2);
        const alreadyPending = this.pendingMarginCalls.some((m) => m.posId === pos.id);
        if (!alreadyPending) {
          this.pendingMarginCalls.push({
            posId: pos.id,
            stockId: pos.stockId,
            stockName: st.name,
            dir: pos.dir,
            leverage: pos.leverage,
            margin: pos.margin,
            triggerPrice: worstPrice,
            loss,
            suggestedTopUp: Math.max(MIN_ORDER_MARGIN, Math.ceil(pos.margin * 0.8))
          });
          notices.push({
            type: 'MARGIN_CALL',
            stockId: pos.stockId,
            text: `🚨 ${st.name}触及爆仓强平红线，已紧急停秒等待抢救！`
          });
        }
        survivors.push(pos);
        continue;
      }

      const curPnL = getPositionPnL(pos, st.price);
      const returnRatio = curPnL / Math.max(1, pos.margin);

      if (pos.takeProfitPct && returnRatio >= pos.takeProfitPct) {
        const fee = this.calcTradeFee(pos.notional);
        const net = +(curPnL - fee).toFixed(2);
        this.cash = +(this.cash + Math.max(0, pos.margin + net)).toFixed(2);
        this.recordClosedTrade(net, false);
        notices.push({
          type: 'TP_HIT',
          stockId: pos.stockId,
          text: `💰 ${st.name}触发自动止盈：${formatDualPnL(net)}`,
          goldDelta: Math.round(net)
        });
        continue;
      }

      if (pos.stopLossPct && returnRatio <= -pos.stopLossPct) {
        const fee = this.calcTradeFee(pos.notional);
        const net = +(curPnL - fee).toFixed(2);
        this.cash = +(this.cash + Math.max(0, pos.margin + net)).toFixed(2);
        this.recordClosedTrade(net, false);
        notices.push({
          type: 'SL_HIT',
          stockId: pos.stockId,
          text: `🛡️ ${st.name}触发自动止损：${formatDualPnL(net)}`,
          goldDelta: Math.round(net)
        });
        continue;
      }

      survivors.push(pos);
    }

    this.positions = survivors;
    return notices;
  }

  public tick(
    externalImpacts: Partial<Record<StockId, number>> = {},
    isForcedEvent = false,
    maxLossRatio = 0.8
  ): MarketNotice[] {
    if (this.pendingMarginCalls.length > 0 && !isForcedEvent) return [];

    const notices: MarketNotice[] = [];
    const impacts: Partial<Record<StockId, number>> = { ...externalImpacts };
    const unlockedList = this.getUnlockedStocks();

    if (!isForcedEvent) {
      this.dayTick = Math.min(this.maxDayTicks, this.dayTick + 1);
      this.ticksSinceNews += 1;

      // 第 16 跳兑现当日传呼机真/假内幕大行情！
      if (this.dailyTip && !this.dailyTip.triggered && this.dayTick >= 16) {
        this.dailyTip.triggered = true;
        const tipSt = this.stocks[this.dailyTip.stockId];
        if (tipSt && tipSt.unlocked && !tipSt.stDelisted && !tipSt.haltLockedToday) {
          const shock = this.dailyTip.actualDir === 'UP' ? 0.085 : -0.085;
          impacts[tipSt.id] = (impacts[tipSt.id] ?? 0) + shock;
          tipSt.newsDrift = this.dailyTip.actualDir === 'UP' ? 0.012 : -0.012;
          tipSt.newsDriftTicks = 4;
          const revealMsg = this.dailyTip.isTrap
            ? `🚨 【杀猪盘图穷匕见】此前疯传的【${tipSt.name}】内幕竟是财阀反向收割局，盘面瞬间变脸${this.dailyTip.actualDir === 'UP' ? '逼空暴拉' : '瀑布砸盘'}！`
            : `⚡ 【内幕兑现】传呼机线报应验，巨量神秘资金涌入【${tipSt.name}】${this.dailyTip.actualDir === 'UP' ? '直线拉升' : '凶猛砸盘'}！`;
          this.pushFlashNews(revealMsg, this.dailyTip.actualDir, tipSt.id);
          notices.push({ type: 'FLASH_NEWS', stockId: tipSt.id, text: revealMsg });
        }
      }

      // 每 9 跳触发一条异世界产业链宏观因果事件
      if (this.ticksSinceNews >= 9 && unlockedList.length > 0) {
        this.ticksSinceNews = 0;
        const ev = MACRO_CAUSAL_EVENTS[Math.floor(Math.random() * MACRO_CAUSAL_EVENTS.length)];
        let hitAny = false;
        for (const imp of ev.impacts) {
          const st = this.stocks[imp.stockId];
          if (st && st.unlocked && !st.stDelisted && !st.haltLockedToday) {
            impacts[st.id] = (impacts[st.id] ?? 0) + imp.drift;
            st.newsDrift = imp.drift * 0.25;
            st.newsDriftTicks = 3;
            hitAny = true;
          }
        }
        if (hitAny) {
          this.pushFlashNews(ev.headline, ev.tone);
          notices.push({ type: 'FLASH_NEWS', text: ev.headline });
        }
      }

      // 财阀警戒度 >= 55 时，偶发庄家针对玩家高倍仓位的定向洗盘插针
      if (this.cartelHeat >= 55 && this.positions.length > 0 && Math.random() < 0.07) {
        const targetPos = this.positions.find((p) => p.leverage >= 10 && !this.stocks[p.stockId].haltLockedToday);
        if (targetPos) {
          const needle = targetPos.dir === 'LONG' ? -0.032 : 0.032;
          impacts[targetPos.stockId] = (impacts[targetPos.stockId] ?? 0) + needle;
          const stName = this.stocks[targetPos.stockId].name;
          const warn = `👁️ 【财阀盯梢插针】警戒度过高！做市商正在对你的【${stName}】仓位发动逆向洗盘！`;
          this.pushFlashNews(warn, needle > 0 ? 'UP' : 'DOWN', targetPos.stockId);
        }
      }
    }

    // 计算除黑鸦传媒外的平均涨跌，用于驱动黑鸦 VIX 恐慌反指特性
    let marketSumDelta = 0;
    let marketCount = 0;

    for (const st of unlockedList) {
      if (st.haltLockedToday) {
        st.candles.push({ open: st.price, high: st.price, low: st.price, close: st.price, tag: 'LOCK' });
        if (st.candles.length > 60) st.candles.shift();
        continue;
      }

      // 若处于破板泡沫超载区，先判定是否发生泡沫破裂闪崩！
      const preDayPct = this.getDayChangePct(st.id);
      if (!isForcedEvent && Math.abs(preDayPct) > 0.12) {
        const excess = Math.abs(preDayPct) - 0.1;
        const burstProb = Math.min(0.34, 0.025 + 1.35 * excess * excess);
        if (Math.random() < burstProb) {
          const snap = preDayPct > 0 ? -(0.17 + Math.random() * 0.09) : 0.17 + Math.random() * 0.09;
          st.bubbleUnsealedUp = false;
          st.bubbleUnsealedDown = false;
          const open = st.price;
          const close = +Math.max(0.45, open * (1 + snap)).toFixed(2);
          st.price = close;
          st.candles.push({
            open,
            high: Math.max(open, close),
            low: Math.min(open, close),
            close,
            tag: 'BURST'
          });
          if (st.candles.length > 60) st.candles.shift();
          const burstText = `💥 【泡沫崩裂】${st.name}超载泡沫炸板！获利盘踩踏瞬间回吐 ${Math.round(Math.abs(snap) * 100)}%！`;
          this.pushFlashNews(burstText, snap > 0 ? 'UP' : 'DOWN', st.id);
          notices.push({ type: 'BUBBLE_BURST', stockId: st.id, text: burstText });
          this.checkStMilestones(st, notices);
          continue;
        }
      }

      const open = st.price;
      let ext = impacts[st.id] ?? 0;

      if (st.isInverseVix && marketCount > 0 && !isForcedEvent) {
        const avg = marketSumDelta / marketCount;
        if (avg < -0.004) ext += Math.abs(avg) * 1.35;
      }

      const volMult = st.volBoostTicks > 0 ? 2.6 : 1.0;
      if (st.volBoostTicks > 0 && !isForcedEvent) st.volBoostTicks -= 1;

      const distFromPrev = (open - st.prevClose) / Math.max(0.01, st.prevClose);
      st.trendBias = st.trendBias * 0.86 + (Math.random() - 0.5) * st.baseVol * 0.44 - distFromPrev * 0.022;
      st.trendBias = Math.max(-0.016, Math.min(0.016, st.trendBias));

      let drift = 0;
      if (st.newsDriftTicks > 0) {
        drift = st.newsDrift;
        if (!isForcedEvent) {
          st.newsDriftTicks -= 1;
          if (st.newsDriftTicks <= 0) st.newsDrift = 0;
        }
      }

      const noise = isForcedEvent ? 0 : (Math.random() - 0.5) * 2 * st.baseVol * 0.75 * volMult;
      const totalDelta = st.trendBias + drift + noise + ext;

      if (!st.isInverseVix) {
        marketSumDelta += totalDelta;
        marketCount += 1;
      }

      const { upper, lower } = this.getLimitBounds(st.id);
      const normalBounds = this.getNormalSealBounds(st.id);
      const prevAtUp = st.price >= normalBounds.upper - 0.005;
      const prevAtDown = st.price <= normalBounds.lower + 0.005;

      let close = +(open * (1 + totalDelta)).toFixed(2);
      close = Math.max(lower, Math.min(upper, close));

      const wickAmp = st.baseVol * (isForcedEvent ? 0.22 : 0.45) * volMult;
      let high = +Math.max(open, close, close * (1 + Math.random() * wickAmp)).toFixed(2);
      let low = +Math.min(open, close, close * (1 - Math.random() * wickAmp)).toFixed(2);
      high = Math.min(upper, high);
      low = Math.max(lower, low);

      st.price = close;
      st.candles.push({ open, high, low, close });
      if (st.candles.length > 60) st.candles.shift();

      const limitTagPct = st.isStStock && !st.stGraduated ? 5 : 10;
      if (!st.bubbleUnsealedUp && !prevAtUp && close >= normalBounds.upper - 0.005) {
        notices.push({
          type: 'LIMIT_UP',
          stockId: st.id,
          text: `🔥 ${st.name}涨停封板（+${limitTagPct}%）！下本护盘或拍采购令可撕开泡沫冲更高！`
        });
      } else if (!st.bubbleUnsealedDown && !prevAtDown && close <= normalBounds.lower + 0.005) {
        notices.push({
          type: 'LIMIT_DOWN',
          stockId: st.id,
          text: `❄️ ${st.name}跌停封板（-${limitTagPct}%）！下本砸盘或拍黑料可击穿底板赚爆空单！`
        });
      }

      this.checkStMilestones(st, notices);
    }

    notices.push(...this.evaluatePositionsAfterPriceMove(maxLossRatio));
    return notices;
  }

  /**
   * 在进入下一交易日前核验本幕催债死线：
   * 若今日恰为本幕 deadlineDay 且尚未缴清，自动尝试用现金（不足时自动平仓凑钱）抵扣死线款！
   */
  public checkAndSettleActDeadlineOnClose(): { survived: boolean; notices: MarketNotice[]; failReason?: string } {
    const notices: MarketNotice[] = [];
    const cfg = this.getActConfig();
    if (this.day < cfg.deadlineDay) {
      return { survived: true, notices };
    }

    // 第 5 幕终局死线：净资产达到 5 亿则过关，否则若第 19 天收盘仍未击败董事长且净值不足则清算
    if (this.rankTier === 5) {
      if (this.getNetEquity() >= VICTORY_EQUITY_TARGET) {
        return { survived: true, notices };
      }
      const failReason = `第 ${cfg.deadlineDay} 天终局死线已到，未能攻破魔王城总部且净资产未达 ${formatCnCoins(VICTORY_EQUITY_TARGET)}，被四大财阀联手清算！`;
      notices.push({ type: 'QUOTA_FAILED', text: failReason });
      return { survived: false, notices, failReason };
    }

    let rem = this.getRemainingActQuota();
    if (rem <= 0.5) return { survived: true, notices };

    // 现金不够抵扣死线时，自动平掉现有仓位凑现金救命
    if (this.cash + 1e-6 < rem && this.positions.length > 0) {
      notices.push(...this.closeAllPositions());
    }

    if (this.cash + 1e-6 >= rem) {
      const res = this.payActQuota(rem);
      notices.push(...res.notices);
      return { survived: true, notices };
    }

    const failReason = `第 ${this.day} 天死线到期！还差 ${formatCnCoins(rem - this.cash)} 无法偿还莉莉丝催收团，被黑衣打手架上天台！`;
    notices.push({ type: 'QUOTA_FAILED', text: failReason });
    return { survived: false, notices, failReason };
  }

  public startNewTradingDay(autoVerifyTip = false): MarketNotice[] {
    this.day += 1;
    this.dayTick = 0;
    this.ticksSinceNews = 3;
    // 自然冷却少许财阀警戒度
    this.addCartelHeat(-8);
    const notices: MarketNotice[] = [];

    if (this.loanDebt > 0) {
      const interest = this.getNextDayInterest();
      this.loanDebt = +(this.loanDebt + interest).toFixed(2);
      notices.push({
        type: 'LOAN_INTEREST',
        text: `莉莉丝小金库日息 +${formatCnCoins(interest)}（累计借款 ${formatCnCoins(this.loanDebt)}）`
      });
    }

    for (const st of Object.values(this.stocks)) {
      if (st.stDelisted) continue;
      st.prevClose = st.price;
      st.trendBias = (Math.random() - 0.5) * 0.008;
      st.newsDrift = 0;
      st.newsDriftTicks = 0;
      st.bubbleUnsealedUp = false;
      st.bubbleUnsealedDown = false;
      st.haltLockedToday = false;
      st.volBoostTicks = 0;
    }

    const tip = this.rollDailyInsiderTip(autoVerifyTip);
    this.pushFlashNews(
      `第 ${this.day} 天开盘（距本幕死线剩 ${this.getDaysLeftInAct()} 天）：传呼机收到一条关于【${this.stocks[tip.stockId].name}】的神秘线报！`,
      'INFO',
      tip.stockId
    );

    return notices;
  }
}
