import {
  MarketFlashNews,
  MarketNotice,
  PendingMarginCall,
  Position,
  RankTier,
  RankTierConfig,
  StockCatalogItem,
  StockId,
  StockState,
  TradeStats
} from './types';
import { getPositionPnL } from './WeaponCalculator';

export const RANK_TIERS: RankTierConfig[] = [
  {
    tier: 1,
    name: '初入股市',
    unlockEquity: 0,
    loanLimit: 3_000_000,
    stockCount: 4,
    desc: '手握 100 万本金入场，开放 4 只核心大股与最高 50 倍杠杆'
  },
  {
    tier: 2,
    name: '游资新秀',
    unlockEquity: 6_000_000,
    loanLimit: 18_000_000,
    stockCount: 8,
    desc: '新上市 4 只人气股（共 8 只），千万级资金盘搏杀与 2 阶老板'
  },
  {
    tier: 3,
    name: '魔王城庄家',
    unlockEquity: 40_000_000,
    loanLimit: 120_000_000,
    stockCount: 14,
    desc: '新上市 6 只热门行业股（共 14 只），亿级庄家操盘与 3 阶巨龙金库'
  },
  {
    tier: 4,
    name: '终极空头',
    unlockEquity: 250_000_000,
    loanLimit: 500_000_000,
    stockCount: 22,
    desc: '全市场 22 只股票全面开放，解锁终局大老板「魔王城董事长」'
  }
];

export const VICTORY_EQUITY_TARGET = 1_000_000_000;
export const MIN_ORDER_MARGIN = 10_000;

function trimTrailingZeros(numStr: string): string {
  return numStr.replace(/\.0+$/, '').replace(/(\.\d*[1-9])0+$/, '$1');
}

/**
 * 纯中文大额数值直读格式化（严禁英文 K/M/B/W，统一用 万 / 亿）
 */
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

/**
 * 持仓与战果大字双显：既有完整千分位长数字狂跳感，又带（万/亿）括号一眼秒懂
 */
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
  if (isFinalCompany || sector === '终局集团') return '总部交易大厅';
  if (sector === '医疗消费' || sector === '医药黑马') return '生产制药厂区';
  if (sector === '快递物流' || sector === '远洋物流' || sector === '本地生活') return '物流分拣货仓';
  if (sector === '资源周期' || sector === '周期能源' || sector === '基础材料') return '矿产原料厂区';
  if (sector === '重型制造' || sector === '国防重工' || sector === '基建工程') return '重工制造车间';
  if (sector === '蓝筹金融' || sector === '大型金融') return '核心金库大厅';
  if (sector === '前沿科技' || sector === '安保科技') return '科技研发园区';
  if (sector === '话题娱乐' || sector === '网红带货' || sector === '网红消费' || sector === '旅游文娱') return '品牌运营基地';
  return '核心资产园区';
}

export const STOCK_CATALOG: StockCatalogItem[] = [
  // === 段位 1：起手 4 只核心股 ===
  {
    id: 'elix',
    name: '精灵药水',
    icon: '🧪',
    sector: '医疗消费',
    traitLabel: '稳健波段',
    unlockTier: 1,
    initPrice: 40,
    baseVol: 0.015,
    stageTheme: 'SWAMP',
    bossKind: 'BOSS_BALROG',
    bossName: '炎魔药厂厂长'
  },
  {
    id: 'gobx',
    name: '暗影速运',
    icon: '📦',
    sector: '快递物流',
    traitLabel: '弹性活泼',
    unlockTier: 1,
    initPrice: 28,
    baseVol: 0.02,
    stageTheme: 'MINE',
    bossKind: 'BOSS_BALROG',
    bossName: '速运爆炎总监'
  },
  {
    id: 'mine',
    name: '地精矿业',
    icon: '⛏️',
    sector: '资源周期',
    traitLabel: '大起大落',
    unlockTier: 1,
    initPrice: 32,
    baseVol: 0.022,
    stageTheme: 'MINE',
    bossKind: 'BOSS_BALROG',
    bossName: '红龙矿洞矿主'
  },
  {
    id: 'anvl',
    name: '铁砧重工',
    icon: '⚒️',
    sector: '重型制造',
    traitLabel: '稳健大盘',
    unlockTier: 1,
    initPrice: 50,
    baseVol: 0.014,
    stageTheme: 'MINE',
    bossKind: 'BOSS_BALROG',
    bossName: '重工熔炉大亨'
  },

  // === 段位 2：新上市 +4 只（共 8 只） ===
  {
    id: 'crow',
    name: '黑鸦传媒',
    icon: '🐦‍⬛',
    sector: '话题娱乐',
    traitLabel: '高波刺激',
    unlockTier: 2,
    initPrice: 22,
    baseVol: 0.026,
    stageTheme: 'SWAMP',
    bossKind: 'BOSS_LICH',
    bossName: '黑鸦流量巫妖'
  },
  {
    id: 'bone',
    name: '亡灵骨科',
    icon: '🦴',
    sector: '医药黑马',
    traitLabel: '弹性十足',
    unlockTier: 2,
    initPrice: 36,
    baseVol: 0.021,
    stageTheme: 'SWAMP',
    bossKind: 'BOSS_LICH',
    bossName: '亡灵医院院长'
  },
  {
    id: 'bank',
    name: '巨龙金库',
    icon: '🏦',
    sector: '蓝筹金融',
    traitLabel: '趋势平稳',
    unlockTier: 2,
    initPrice: 88,
    baseVol: 0.013,
    stageTheme: 'VAULT',
    bossKind: 'BOSS_DRAGON',
    bossName: '金库守财巨龙'
  },
  {
    id: 'tea',
    name: '魔女茶饮',
    icon: '🧋',
    sector: '网红消费',
    traitLabel: '高波热门',
    unlockTier: 2,
    initPrice: 18,
    baseVol: 0.025,
    stageTheme: 'SWAMP',
    bossKind: 'BOSS_LICH',
    bossName: '茶饮配方女巫'
  },

  // === 段位 3：新上市 +6 只（共 14 只） ===
  {
    id: 'chip',
    name: '哥布林芯片',
    icon: '💻',
    sector: '前沿科技',
    traitLabel: '高波暴冲',
    unlockTier: 3,
    initPrice: 64,
    baseVol: 0.027,
    stageTheme: 'HQ',
    bossKind: 'BOSS_DRAGON',
    bossName: '晶圆算力巨龙'
  },
  {
    id: 'lava',
    name: '深渊能源',
    icon: '🔥',
    sector: '周期能源',
    traitLabel: '趋势强劲',
    unlockTier: 3,
    initPrice: 45,
    baseVol: 0.021,
    stageTheme: 'MINE',
    bossKind: 'BOSS_BALROG',
    bossName: '深渊地热领主'
  },
  {
    id: 'ship',
    name: '骨龙航运',
    icon: '🚢',
    sector: '远洋物流',
    traitLabel: '周期波段',
    unlockTier: 3,
    initPrice: 38,
    baseVol: 0.022,
    stageTheme: 'VAULT',
    bossKind: 'BOSS_DRAGON',
    bossName: '幽灵船队龙王'
  },
  {
    id: 'land',
    name: '吸血鬼地产',
    icon: '🏰',
    sector: '古堡地产',
    traitLabel: '弹性大盘',
    unlockTier: 3,
    initPrice: 72,
    baseVol: 0.019,
    stageTheme: 'VAULT',
    bossKind: 'BOSS_DRAGON',
    bossName: '古堡地产寡头'
  },
  {
    id: 'chem',
    name: '炼金化工',
    icon: '⚗️',
    sector: '基础材料',
    traitLabel: '周期活跃',
    unlockTier: 3,
    initPrice: 26,
    baseVol: 0.02,
    stageTheme: 'SWAMP',
    bossKind: 'BOSS_LICH',
    bossName: '炼金毒雾总管'
  },
  {
    id: 'eye',
    name: '魔眼安防',
    icon: '👁️',
    sector: '安保科技',
    traitLabel: '稳健成长',
    unlockTier: 3,
    initPrice: 54,
    baseVol: 0.017,
    stageTheme: 'HQ',
    bossKind: 'BOSS_LICH',
    bossName: '魔眼监控主脑'
  },

  // === 段位 4：新上市 +8 只（共 22 只） ===
  {
    id: 'tour',
    name: '圣光文旅',
    icon: '🎡',
    sector: '旅游文娱',
    traitLabel: '弹性消费',
    unlockTier: 4,
    initPrice: 30,
    baseVol: 0.022,
    stageTheme: 'VAULT',
    bossKind: 'BOSS_DRAGON',
    bossName: '圣光景区大亨'
  },
  {
    id: 'arms',
    name: '矮人军工',
    icon: '🛡️',
    sector: '国防重工',
    traitLabel: '强趋势股',
    unlockTier: 4,
    initPrice: 95,
    baseVol: 0.023,
    stageTheme: 'MINE',
    bossKind: 'BOSS_BALROG',
    bossName: '矮人火炮统帅'
  },
  {
    id: 'live',
    name: '魅魔直播',
    icon: '📱',
    sector: '网红带货',
    traitLabel: '极高波动',
    unlockTier: 4,
    initPrice: 24,
    baseVol: 0.029,
    stageTheme: 'HQ',
    bossKind: 'BOSS_LICH',
    bossName: '流量直播女王'
  },
  {
    id: 'tree',
    name: '树人环保',
    icon: '🌳',
    sector: '绿色生态',
    traitLabel: '稳健慢牛',
    unlockTier: 4,
    initPrice: 34,
    baseVol: 0.015,
    stageTheme: 'SWAMP',
    bossKind: 'BOSS_LICH',
    bossName: '森林环评总督'
  },
  {
    id: 'road',
    name: '石像鬼基建',
    icon: '🏗️',
    sector: '基建工程',
    traitLabel: '稳健周期',
    unlockTier: 4,
    initPrice: 42,
    baseVol: 0.016,
    stageTheme: 'VAULT',
    bossKind: 'BOSS_DRAGON',
    bossName: '城建包工龙王'
  },
  {
    id: 'food',
    name: '幽灵外卖',
    icon: '🍔',
    sector: '本地生活',
    traitLabel: '高频弹性',
    unlockTier: 4,
    initPrice: 20,
    baseVol: 0.024,
    stageTheme: 'MINE',
    bossKind: 'BOSS_BALROG',
    bossName: '外卖调度总监'
  },
  {
    id: 'safe',
    name: '泰坦保险',
    icon: '🏛️',
    sector: '大型金融',
    traitLabel: '稳健蓝筹',
    unlockTier: 4,
    initPrice: 110,
    baseVol: 0.013,
    stageTheme: 'VAULT',
    bossKind: 'BOSS_DRAGON',
    bossName: '泰坦理赔霸主'
  },
  {
    id: 'boss',
    name: '魔王城控股',
    icon: '👑',
    sector: '终局集团',
    traitLabel: '终局大盘',
    unlockTier: 4,
    initPrice: 160,
    baseVol: 0.02,
    stageTheme: 'HQ',
    bossKind: 'BOSS_CHAIRMAN',
    bossName: '魔王城董事长',
    isFinalCompany: true
  }
];

interface NewsTemplate {
  tone: 'UP' | 'DOWN';
  text: (name: string) => string;
  instantShock: number;
  driftPerTick: number;
  driftTicks: number;
}

const NEWS_TEMPLATES: NewsTemplate[] = [
  {
    tone: 'UP',
    text: (n) => `利好快讯：${n}签下魔王城王室大单，买盘蜂拥抢筹！`,
    instantShock: 0.022,
    driftPerTick: 0.009,
    driftTicks: 6
  },
  {
    tone: 'UP',
    text: (n) => `利好快讯：${n}季度利润翻倍，大资金持续拉升！`,
    instantShock: 0.025,
    driftPerTick: 0.008,
    driftTicks: 5
  },
  {
    tone: 'UP',
    text: (n) => `利好快讯：${n}推出爆款新品，全城抢购供不应求！`,
    instantShock: 0.02,
    driftPerTick: 0.0085,
    driftTicks: 6
  },
  {
    tone: 'UP',
    text: (n) => `利好快讯：公会宣布补贴${n}所在行业，资金加速涌入！`,
    instantShock: 0.018,
    driftPerTick: 0.0075,
    driftTicks: 6
  },
  {
    tone: 'DOWN',
    text: (n) => `利空快讯：${n}仓库突遭检查，市场担忧业绩大幅下滑！`,
    instantShock: -0.022,
    driftPerTick: -0.009,
    driftTicks: 6
  },
  {
    tone: 'DOWN',
    text: (n) => `利空快讯：${n}高管套现减持，恐慌抛盘集中涌出！`,
    instantShock: -0.026,
    driftPerTick: -0.0085,
    driftTicks: 5
  },
  {
    tone: 'DOWN',
    text: (n) => `利空快讯：${n}被曝偷工减料，大客户连夜取消订单！`,
    instantShock: -0.024,
    driftPerTick: -0.008,
    driftTicks: 6
  },
  {
    tone: 'DOWN',
    text: (n) => `利空快讯：原材料突然涨价，${n}利润空间遭到明显挤压！`,
    instantShock: -0.018,
    driftPerTick: -0.0075,
    driftTicks: 6
  }
];

export class MarketEngine {
  public day = 1;
  public dayTick = 0;
  public readonly maxDayTicks = 96;
  public cash = 1_000_000;
  public rankTier: RankTier = 1;

  // 极简救命贷：单一透明 3% 每日固定利息 + 明确总额上限
  public loanDebt = 0;
  public readonly loanDailyRate = 0.03;

  // 统一交易规则：随买随卖、1~50倍狂暴杠杆、统一 ±10% 涨跌停、单一透明手续费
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
    raidsCompleted: 0
  };

  private nextPosId = 1;
  private ticksSinceNews = 0;

  constructor() {
    this.stocks = this.createInitialStocks();
    this.seedInitialHistory();
    this.pushFlashNews('开盘播报：全市场随买随卖、涨跌停 10%，留意快讯波段，关键时刻可下本推一把！', 'INFO');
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
    // 为每只股预生成 18 根可读历史走势柱，开盘立刻能看趋势高低点
    for (const st of Object.values(this.stocks)) {
      let cur = +(st.initPrice * (0.97 + Math.random() * 0.06)).toFixed(2);
      st.candles = [];
      for (let i = 0; i < 18; i++) {
        const open = cur;
        const delta = (Math.random() - 0.49) * st.baseVol * 1.1;
        const close = +Math.max(1, open * (1 + delta)).toFixed(2);
        const wick = st.baseVol * 0.45;
        const high = +Math.max(open, close, close * (1 + Math.random() * wick)).toFixed(2);
        const low = +Math.max(0.5, Math.min(open, close, close * (1 - Math.random() * wick))).toFixed(2);
        st.candles.push({ open, high, low, close });
        cur = close;
      }
      st.prevClose = cur;
      st.price = cur;
    }
  }

  public getUnlockedStocks(): StockState[] {
    return STOCK_CATALOG.map((c) => this.stocks[c.id]).filter((s) => s.unlocked);
  }

  public getRankConfig(tier: RankTier = this.rankTier): RankTierConfig {
    return RANK_TIERS.find((r) => r.tier === tier) ?? RANK_TIERS[0];
  }

  public getNextRankConfig(): RankTierConfig | null {
    return RANK_TIERS.find((r) => r.tier === this.rankTier + 1) ?? null;
  }

  public getLoanLimit(): number {
    return this.getRankConfig().loanLimit;
  }

  public getRemainingLoanQuota(): number {
    return Math.max(0, +(this.getLoanLimit() - this.loanDebt).toFixed(2));
  }

  public getNextDayInterest(): number {
    if (this.loanDebt <= 0) return 0;
    return Math.max(1, Math.ceil(this.loanDebt * this.loanDailyRate));
  }

  public getLimitBounds(stockId: StockId): { upper: number; lower: number } {
    const st = this.stocks[stockId];
    return {
      upper: +(st.prevClose * (1 + this.dailyLimitPct)).toFixed(2),
      lower: +Math.max(0.5, st.prevClose * (1 - this.dailyLimitPct)).toFixed(2)
    };
  }

  public isLimitUp(stockId: StockId): boolean {
    const st = this.stocks[stockId];
    const { upper } = this.getLimitBounds(stockId);
    return st.price >= upper - 0.005;
  }

  public isLimitDown(stockId: StockId): boolean {
    const st = this.stocks[stockId];
    const { lower } = this.getLimitBounds(stockId);
    return st.price <= lower + 0.005;
  }

  public getDayChangePct(stockId: StockId): number {
    const st = this.stocks[stockId];
    return (st.price - st.prevClose) / Math.max(0.01, st.prevClose);
  }

  public pushFlashNews(headline: string, tone: MarketFlashNews['tone'], stockId?: StockId): void {
    this.flashNews.unshift({ headline, tone, stockId });
    if (this.flashNews.length > 10) this.flashNews.pop();
  }

  public getLatestFlashNews(): MarketFlashNews {
    return this.flashNews[0] ?? { headline: '市场平稳运行，关注走势高低点择机下手！', tone: 'INFO' };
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

  public getLiquidationPrice(pos: Position): number | null {
    if (pos.leverage <= 1) return null;
    const maxAdversePct = 0.8 / pos.leverage;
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

  public isBankrupt(): boolean {
    const minRequired = MIN_ORDER_MARGIN + this.calcTradeFee(MIN_ORDER_MARGIN);
    return this.positions.length === 0 && this.cash + this.getRemainingLoanQuota() + 1e-6 < minRequired;
  }

  /**
   * 读档后重建自增持仓序号，彻底避免新开仓与历史持仓撞 ID 导致误平仓
   */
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

  public borrowLoan(amount: number): { ok: boolean; msg: string } {
    if (!Number.isFinite(amount)) return { ok: false, msg: '借款金额无效' };
    const req = Math.round(amount);
    if (req <= 0) return { ok: false, msg: '借款金额必须大于 0 金币' };
    const quota = this.getRemainingLoanQuota();
    if (quota <= 0) return { ok: false, msg: `已达当前借款上限（${formatCnCoins(this.getLoanLimit())}）` };
    const actual = Math.min(req, Math.floor(quota));
    if (actual <= 0) return { ok: false, msg: '剩余可借额度不足' };

    this.loanDebt = +(this.loanDebt + actual).toFixed(2);
    this.cash = +(this.cash + actual).toFixed(2);
    return {
      ok: true,
      msg: `借入救命贷 ${formatCnCoins(actual)}（当前借款 ${formatCnShort(this.loanDebt)} / ${formatCnCoins(this.getLoanLimit())}）`
    };
  }

  public repayLoan(amount: number): { ok: boolean; msg: string } {
    if (!Number.isFinite(amount)) return { ok: false, msg: '还款金额无效' };
    if (this.loanDebt <= 0) return { ok: false, msg: '当前没有欠款，一身轻松' };
    const pay = Math.min(Math.max(0, amount), this.loanDebt, this.cash);
    if (pay <= 0) return { ok: false, msg: '可用现金不足以还款' };
    this.cash = +(this.cash - pay).toFixed(2);
    this.loanDebt = +Math.max(0, this.loanDebt - pay).toFixed(2);
    return {
      ok: true,
      msg:
        this.loanDebt <= 0
          ? `还清 ${formatCnCoins(pay)}，所有救命贷已彻底结清！`
          : `已还 ${formatCnCoins(pay)}，剩余借款 ${formatCnCoins(this.loanDebt)}`
    };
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
    if (!st || !st.unlocked) return { ok: false, msg: '该股票尚未上市，升段后解锁' };

    // 涨停挡新买涨，跌停挡新买跌（反手和平仓完全畅通）
    if (dir === 'LONG' && this.isLimitUp(stockId)) {
      return { ok: false, msg: `${st.name}已涨停封板，不能再新买涨（可反手买跌或平仓）` };
    }
    if (dir === 'SHORT' && this.isLimitDown(stockId)) {
      return { ok: false, msg: `${st.name}已跌停封板，不能再新买跌（可反手买涨或平仓）` };
    }

    if (!Number.isFinite(margin) || !Number.isFinite(leverage)) {
      return { ok: false, msg: '请输入有效的正数本金与杠杆倍数' };
    }
    const cleanMargin = Math.floor(margin);
    const safeLev = Math.max(1, Math.min(this.maxLeverage, Math.round(leverage)));
    if (cleanMargin < MIN_ORDER_MARGIN) {
      return { ok: false, msg: `投入本金最少 ${formatCnCoins(MIN_ORDER_MARGIN)}` };
    }

    const notional = +(cleanMargin * safeLev).toFixed(2);
    const fee = this.calcTradeFee(notional);
    if (this.cash + 1e-6 < cleanMargin + fee) {
      return { ok: false, msg: `现金不足（需要本金 ${formatCnCoins(cleanMargin)} + 手续费 ${formatCnCoins(fee)}）` };
    }

    this.cash = +(this.cash - cleanMargin - fee).toFixed(2);

    // 检测是否追高买在近期高点（用于毒舌成就）
    let boughtNearHigh = false;
    if (dir === 'LONG' && st.candles.length >= 6) {
      const recent = st.candles.slice(-20);
      const maxHigh = Math.max(...recent.map((c) => c.high));
      const minLow = Math.min(...recent.map((c) => c.low));
      if (maxHigh > minLow * 1.015 && st.price >= maxHigh * 0.992) {
        boughtNearHigh = true;
      }
    }

    // 同股票同方向自动合仓（保留 4 位高精度调和均价，防止连续合仓舍入漂移）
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
        msg: `加仓合并：${dir === 'LONG' ? '买涨' : '买跌'}${st.name}，当前均价 ${existing.entryPrice.toFixed(2)} 金币`,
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
      msg: `已${dir === 'LONG' ? '买涨' : '买跌'}${st.name}（操作规模 ${formatCnCoins(notional)}，${safeLev}倍杠杆）`,
      boughtNearHigh
    };
  }

  public closePosition(
    id: string,
    opts?: { feeWaived?: boolean; limitBonusRate?: number }
  ): { ok: boolean; msg: string; pnl: number; bonus: number; fee: number } {
    const idx = this.positions.findIndex((p) => p.id === id);
    if (idx < 0) return { ok: false, msg: '该持仓已不存在', pnl: 0, bonus: 0, fee: 0 };
    const pos = this.positions[idx];
    const st = this.stocks[pos.stockId];

    // 随买随卖，哪怕涨跌停也随时允许平仓落袋！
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

    return {
      ok: true,
      msg:
        bonus > 0
          ? `封板收割${st.name}：${formatDualPnL(netPnl)}（免平仓费 + 封板分红 ${formatCnCoins(bonus)}）`
          : `已平仓${st.name}：${formatDualPnL(netPnl)}`,
      pnl: netPnl,
      bonus,
      fee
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
    action: 'ADD_CASH' | 'BORROW' | 'LIQUIDATE'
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
        return { ok: false, msg: `现金不足（需要 ${formatCnCoins(add)} 才能补仓）`, notices: [] };
      }
      this.cash = +(this.cash - add).toFixed(2);
      pos.margin = +(pos.margin + add).toFixed(2);
      pos.leverage = Math.max(1, +(pos.notional / pos.margin).toFixed(2));
      this.pendingMarginCalls.splice(mcIdx, 1);
      return {
        ok: true,
        msg: `现金补仓 ${formatCnCoins(add)}，${mc.stockName}成功脱离爆仓线！`,
        notices: []
      };
    }

    if (action === 'BORROW') {
      const add = mc.suggestedTopUp;
      const quota = this.getRemainingLoanQuota();
      if (quota + 1e-6 < add) {
        return {
          ok: false,
          msg: `剩余借款额度不足（需要 ${formatCnCoins(add)}，仅剩 ${formatCnCoins(quota)}）`,
          notices: []
        };
      }
      this.loanDebt = +(this.loanDebt + add).toFixed(2);
      pos.margin = +(pos.margin + add).toFixed(2);
      pos.leverage = Math.max(1, +(pos.notional / pos.margin).toFixed(2));
      this.pendingMarginCalls.splice(mcIdx, 1);
      return {
        ok: true,
        msg: `借救命贷 ${formatCnCoins(add)} 保住${mc.stockName}仓位！`,
        notices: []
      };
    }

    // 认栽平仓：最多亏掉投入本金（无穿仓转债、无扣血），返还触及 80% 强平线后的剩余残值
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
        text: `${mc.stockName}已强行平仓，退回残值 ${formatCnCoins(residual)}`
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

  public checkRankPromotion(): MarketNotice[] {
    const notices: MarketNotice[] = [];
    const equity = this.getNetEquity();

    for (const cfg of RANK_TIERS) {
      if (cfg.tier > this.rankTier && equity >= cfg.unlockEquity) {
        this.rankTier = cfg.tier;
        const newlyListed: string[] = [];
        for (const st of Object.values(this.stocks)) {
          if (!st.unlocked && st.unlockTier <= this.rankTier) {
            st.unlocked = true;
            newlyListed.push(st.name);
          }
        }
        const headline = `🎉 段位晋升【${cfg.name}】！新股上市 ${newlyListed.length} 只（${newlyListed.slice(0, 4).join('、')}${newlyListed.length > 4 ? '等' : ''}），借款上限提至 ${formatCnCoins(cfg.loanLimit)}！`;
        this.pushFlashNews(headline, 'UP');
        notices.push({
          type: 'RANK_UP',
          text: `晋升【${cfg.name}】！新上市 ${newlyListed.length} 只股票`
        });
      }
    }
    return notices;
  }

  /**
   * 推进 1 根实时走势柱：
   * - 自然波段（趋势惯性 + 适度均值回归，让高低点清晰可读）
   * - 每 7~9 根自动发 1 条直观大白话快讯并给出持续多根脉冲
   * - 外部下本砸盘/护盘或老板技能可通过 externalImpacts 注入立竿见影的大涨/大跌
   */
  public tick(
    externalImpacts: Partial<Record<StockId, number>> = {},
    isForcedEvent = false
  ): MarketNotice[] {
    if (this.pendingMarginCalls.length > 0 && !isForcedEvent) return [];

    const notices: MarketNotice[] = [];
    const impacts: Partial<Record<StockId, number>> = { ...externalImpacts };
    const unlockedList = this.getUnlockedStocks();

    if (!isForcedEvent) {
      this.dayTick = Math.min(this.maxDayTicks, this.dayTick + 1);
      this.ticksSinceNews += 1;

      if (this.ticksSinceNews >= 8 && unlockedList.length > 0) {
        this.ticksSinceNews = 0;
        const target = unlockedList[Math.floor(Math.random() * unlockedList.length)];
        const tmpl = NEWS_TEMPLATES[Math.floor(Math.random() * NEWS_TEMPLATES.length)];
        impacts[target.id] = (impacts[target.id] ?? 0) + tmpl.instantShock;
        target.newsDrift = tmpl.driftPerTick;
        target.newsDriftTicks = tmpl.driftTicks;
        const headline = tmpl.text(target.name);
        this.pushFlashNews(headline, tmpl.tone, target.id);
        notices.push({ type: 'FLASH_NEWS', stockId: target.id, text: headline });
      }
    }

    for (const st of unlockedList) {
      const open = st.price;
      const ext = impacts[st.id] ?? 0;

      // 趋势惯性缓慢漂移 + 轻微拉回昨收附近，形成可读的波段起伏
      const distFromPrev = (open - st.prevClose) / Math.max(0.01, st.prevClose);
      st.trendBias = st.trendBias * 0.86 + (Math.random() - 0.5) * st.baseVol * 0.42 - distFromPrev * 0.035;
      st.trendBias = Math.max(-0.014, Math.min(0.014, st.trendBias));

      let drift = 0;
      if (st.newsDriftTicks > 0) {
        drift = st.newsDrift;
        st.newsDriftTicks -= 1;
        if (st.newsDriftTicks <= 0) st.newsDrift = 0;
      }

      const noise = isForcedEvent ? 0 : (Math.random() - 0.5) * 2 * st.baseVol * 0.72;
      const totalDelta = st.trendBias + drift + noise + ext;

      const { upper, lower } = this.getLimitBounds(st.id);
      const prevAtUp = this.isLimitUp(st.id);
      const prevAtDown = this.isLimitDown(st.id);

      let close = +(open * (1 + totalDelta)).toFixed(2);
      close = Math.max(lower, Math.min(upper, close));

      const wickAmp = st.baseVol * (isForcedEvent ? 0.25 : 0.45);
      let high = +Math.max(open, close, close * (1 + Math.random() * wickAmp)).toFixed(2);
      let low = +Math.min(open, close, close * (1 - Math.random() * wickAmp)).toFixed(2);
      high = Math.min(upper, high);
      low = Math.max(lower, low);

      st.price = close;
      st.candles.push({ open, high, low, close });
      if (st.candles.length > 60) st.candles.shift();

      if (!prevAtUp && close >= upper - 0.005) {
        notices.push({ type: 'LIMIT_UP', stockId: st.id, text: `🔥 ${st.name}涨停封板（+10%）！` });
      } else if (!prevAtDown && close <= lower + 0.005) {
        notices.push({ type: 'LIMIT_DOWN', stockId: st.id, text: `❄️ ${st.name}跌停封板（-10%）！` });
      }
    }

    // 逐笔检查自动止盈 / 自动止损 / 80% 爆仓红线（支持影线触及判定）
    const survivors: Position[] = [];
    for (const pos of this.positions) {
      const st = this.stocks[pos.stockId];
      const latest = st.candles[st.candles.length - 1];
      const worstPrice = pos.dir === 'LONG' ? (latest?.low ?? st.price) : (latest?.high ?? st.price);
      const worstPnL = getPositionPnL(pos, worstPrice);

      // 1倍杠杆绝不爆仓；大于1倍杠杆触及亏损 >= 80% 暂停进入抢救弹窗
      if (pos.leverage > 1 && worstPnL <= -pos.margin * 0.8) {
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
            text: `🚨 ${st.name}触及亏掉 80% 爆仓红线，已暂停等待抢救！`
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

    const promoNotices = this.checkRankPromotion();
    notices.push(...promoNotices);

    return notices;
  }

  public startNewTradingDay(): MarketNotice[] {
    this.day += 1;
    this.dayTick = 0;
    this.ticksSinceNews = 3;
    const notices: MarketNotice[] = [];

    // 单一透明 3% 救命贷每日利息
    if (this.loanDebt > 0) {
      const interest = this.getNextDayInterest();
      this.loanDebt = +(this.loanDebt + interest).toFixed(2);
      notices.push({
        type: 'LOAN_INTEREST',
        text: `救命贷每日 3% 利息 +${formatCnCoins(interest)}（总借款 ${formatCnCoins(this.loanDebt)}）`
      });
    }

    // 新交易日重置昨收（刷新 ±10% 涨跌停基准价），并保留连贯走势
    for (const st of Object.values(this.stocks)) {
      st.prevClose = st.price;
      st.trendBias = (Math.random() - 0.5) * 0.008;
      st.newsDrift = 0;
      st.newsDriftTicks = 0;
    }

    const promoNotices = this.checkRankPromotion();
    notices.push(...promoNotices);

    const unlocked = this.getUnlockedStocks();
    const pick = unlocked[Math.floor(Math.random() * unlocked.length)];
    if (pick) {
      const up = Math.random() < 0.52;
      pick.newsDrift = up ? 0.007 : -0.007;
      pick.newsDriftTicks = 5;
      const headline = up
        ? `第 ${this.day} 天开盘快讯：早盘资金明显偏爱【${pick.name}】，买盘活跃！`
        : `第 ${this.day} 天开盘快讯：【${pick.name}】开盘承压，留意逢高买跌机会！`;
      this.pushFlashNews(headline, up ? 'UP' : 'DOWN', pick.id);
    }

    return notices;
  }
}
