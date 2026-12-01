import { CombatSim } from './CombatSim';
import { STOCK_CATALOG } from './MarketEngine';
import {
  Candle,
  MarketFlashNews,
  PaparazziQuest,
  Position,
  RankTier,
  StockId,
  StockState,
  TradeStats,
  WeaponInstance,
  WeaponKind
} from './types';
import { createInitialWeapons, getPositionPnL, MAX_WEAPON_LEVEL } from './WeaponCalculator';

export interface SaveSnapshotV4 {
  version: 4;
  savedAt: number;
  market: {
    day: number;
    dayTick: number;
    cash: number;
    rankTier: RankTier;
    loanDebt: number;
    stocks: Record<StockId, StockState>;
    positions: Position[];
    flashNews: MarketFlashNews[];
    stats: TradeStats;
  };
  sim: {
    weapons: WeaponInstance[];
    activeWeaponKind: WeaponKind;
    selectedStockId: StockId;
    raidsLeftToday: number;
    seenIntro: boolean;
    chairmanDefeated: boolean;
    endlessMode: boolean;
    activePaparazzi: PaparazziQuest | null;
  };
  achievements: string[];
}

const VALID_STOCK_IDS = new Set<string>(STOCK_CATALOG.map((c) => c.id));
const VALID_WEAPON_KINDS = new Set<WeaponKind>(['SWORD', 'DAGGER', 'STAFF', 'GUN']);

function finiteOr(val: unknown, fallback: number): number {
  return typeof val === 'number' && Number.isFinite(val) ? val : fallback;
}

function sanitizeCandles(raw: unknown, fallbackPrice: number): Candle[] {
  if (!Array.isArray(raw)) return [{ open: fallbackPrice, high: fallbackPrice, low: fallbackPrice, close: fallbackPrice }];
  const out: Candle[] = [];
  for (const c of raw.slice(-60)) {
    if (!c || typeof c !== 'object') continue;
    const obj = c as Partial<Candle>;
    const open = finiteOr(obj.open, fallbackPrice);
    const close = finiteOr(obj.close, fallbackPrice);
    const high = Math.max(open, close, finiteOr(obj.high, Math.max(open, close)));
    const low = Math.max(0.5, Math.min(open, close, finiteOr(obj.low, Math.min(open, close))));
    out.push({ open, high, low, close });
  }
  if (out.length === 0) {
    out.push({ open: fallbackPrice, high: fallbackPrice, low: fallbackPrice, close: fallbackPrice });
  }
  return out;
}

function parseAndValidateV4(raw: string): SaveSnapshotV4 | null {
  try {
    const parsed = JSON.parse(raw) as Partial<SaveSnapshotV4>;
    if (!parsed || parsed.version !== 4 || !parsed.market || !parsed.sim) return null;

    const pm = parsed.market;
    const ps = parsed.sim;
    if (typeof pm !== 'object' || typeof ps !== 'object') return null;
    if (typeof pm.day !== 'number' || !Number.isFinite(pm.day) || pm.day < 1) return null;
    if (typeof pm.cash !== 'number' || !Number.isFinite(pm.cash) || pm.cash < 0) return null;
    if (!pm.stocks || typeof pm.stocks !== 'object' || Array.isArray(pm.stocks)) return null;
    if (!Array.isArray(ps.weapons) || ps.weapons.length === 0) return null;

    const rawTier = Math.round(finiteOr(pm.rankTier, 1));
    const rankTier: RankTier = rawTier >= 4 ? 4 : rawTier === 3 ? 3 : rawTier === 2 ? 2 : 1;

    // 静态股票元数据一律从 STOCK_CATALOG 重建（防缺新股、防外部存档文案污染）
    const rebuiltStocks = {} as Record<StockId, StockState>;
    const rawStocks = pm.stocks as Partial<Record<StockId, Partial<StockState>>>;
    for (const item of STOCK_CATALOG) {
      const saved = rawStocks[item.id];
      const price = Math.max(0.5, finiteOr(saved?.price, item.initPrice));
      const prevClose = Math.max(0.5, finiteOr(saved?.prevClose, price));
      rebuiltStocks[item.id] = {
        id: item.id,
        name: item.name,
        icon: item.icon,
        sector: item.sector,
        traitLabel: item.traitLabel,
        unlockTier: item.unlockTier,
        unlocked: typeof saved?.unlocked === 'boolean' ? saved.unlocked : item.unlockTier <= rankTier,
        initPrice: item.initPrice,
        prevClose,
        price,
        baseVol: item.baseVol,
        trendBias: Math.max(-0.02, Math.min(0.02, finiteOr(saved?.trendBias, 0))),
        newsDrift: Math.max(-0.03, Math.min(0.03, finiteOr(saved?.newsDrift, 0))),
        newsDriftTicks: Math.max(0, Math.round(finiteOr(saved?.newsDriftTicks, 0))),
        stageTheme: item.stageTheme,
        bossKind: item.bossKind,
        bossName: item.bossName,
        isFinalCompany: !!item.isFinalCompany,
        candles: sanitizeCandles(saved?.candles, price)
      };
    }

    // 武器数组按默认 4 把武器校验并补全，且保证至少 1 把有效武器
    const baseWeapons = createInitialWeapons();
    const byKind = new Map<WeaponKind, Partial<WeaponInstance>>();
    for (const w of ps.weapons) {
      if (w && typeof w === 'object' && VALID_WEAPON_KINDS.has(w.kind as WeaponKind)) {
        byKind.set(w.kind as WeaponKind, w);
      }
    }
    if (byKind.size === 0) return null;
    const rebuiltWeapons: WeaponInstance[] = baseWeapons.map((bw) => {
      const sw = byKind.get(bw.kind);
      if (!sw) return bw;
      return {
        ...bw,
        level: Math.max(1, Math.min(MAX_WEAPON_LEVEL, Math.round(finiteOr(sw.level, bw.level)))),
        unlocked: bw.kind === 'SWORD' ? true : Boolean(sw.unlocked)
      };
    });

    // 校验持仓列表并保证 ID 唯一
    const rebuiltPositions: Position[] = [];
    if (Array.isArray(pm.positions)) {
      const seenIds = new Set<string>();
      for (const p of pm.positions) {
        if (!p || typeof p !== 'object') continue;
        if (!VALID_STOCK_IDS.has(p.stockId)) continue;
        if (p.dir !== 'LONG' && p.dir !== 'SHORT') continue;
        const margin = finiteOr(p.margin, 0);
        const leverage = finiteOr(p.leverage, 1);
        const notional = finiteOr(p.notional, margin * leverage);
        const entryPrice = finiteOr(p.entryPrice, rebuiltStocks[p.stockId].price);
        if (margin <= 0 || leverage < 1 || notional <= 0 || entryPrice <= 0) continue;
        let id = typeof p.id === 'string' && p.id.length > 0 ? p.id : '';
        if (!id || seenIds.has(id)) id = `pos_${rebuiltPositions.length + 1}`;
        seenIds.add(id);
        rebuiltPositions.push({
          id,
          stockId: p.stockId,
          dir: p.dir,
          margin: +margin.toFixed(2),
          leverage: +Math.max(1, Math.min(50, leverage)).toFixed(4),
          notional: +notional.toFixed(2),
          entryPrice: +entryPrice.toFixed(4),
          openedDay: Math.max(1, Math.round(finiteOr(p.openedDay, pm.day))),
          takeProfitPct: typeof p.takeProfitPct === 'number' && Number.isFinite(p.takeProfitPct) ? p.takeProfitPct : undefined,
          stopLossPct: typeof p.stopLossPct === 'number' && Number.isFinite(p.stopLossPct) ? p.stopLossPct : undefined
        });
      }
    }

    const rawNews = Array.isArray(pm.flashNews) ? pm.flashNews : [];
    const rebuiltNews: MarketFlashNews[] = rawNews
      .filter((n): n is MarketFlashNews => !!n && typeof n.headline === 'string')
      .slice(0, 10)
      .map((n) => ({
        headline: n.headline.slice(0, 160),
        tone: n.tone === 'UP' || n.tone === 'DOWN' ? n.tone : 'INFO',
        stockId: n.stockId && VALID_STOCK_IDS.has(n.stockId) ? n.stockId : undefined
      }));

    const stObj = (pm.stats && typeof pm.stats === 'object' ? pm.stats : {}) as Partial<TradeStats>;
    const rebuiltStats: TradeStats = {
      closedTrades: Math.max(0, Math.round(finiteOr(stObj.closedTrades, 0))),
      winTrades: Math.max(0, Math.round(finiteOr(stObj.winTrades, 0))),
      totalRealizedPnL: +finiteOr(stObj.totalRealizedPnL, 0).toFixed(2),
      bestTradePnL: +finiteOr(stObj.bestTradePnL, 0).toFixed(2),
      worstTradePnL: +finiteOr(stObj.worstTradePnL, 0).toFixed(2),
      liquidations: Math.max(0, Math.round(finiteOr(stObj.liquidations, 0))),
      raidsCompleted: Math.max(0, Math.round(finiteOr(stObj.raidsCompleted, 0)))
    };

    const activeWeaponKind: WeaponKind = VALID_WEAPON_KINDS.has(ps.activeWeaponKind as WeaponKind)
      ? (ps.activeWeaponKind as WeaponKind)
      : 'SWORD';
    const selectedStockId: StockId = VALID_STOCK_IDS.has(ps.selectedStockId as string)
      ? (ps.selectedStockId as StockId)
      : 'elix';

    return {
      version: 4,
      savedAt: finiteOr(parsed.savedAt, Date.now()),
      market: {
        day: Math.max(1, Math.round(pm.day)),
        dayTick: Math.max(0, Math.min(96, Math.round(finiteOr(pm.dayTick, 0)))),
        cash: +pm.cash.toFixed(2),
        rankTier,
        loanDebt: Math.max(0, +finiteOr(pm.loanDebt, 0).toFixed(2)),
        stocks: rebuiltStocks,
        positions: rebuiltPositions,
        flashNews: rebuiltNews,
        stats: rebuiltStats
      },
      sim: {
        weapons: rebuiltWeapons,
        activeWeaponKind,
        selectedStockId,
        raidsLeftToday: Math.max(0, Math.min(2, Math.round(finiteOr(ps.raidsLeftToday, 2)))),
        seenIntro: Boolean(ps.seenIntro),
        chairmanDefeated: Boolean(ps.chairmanDefeated),
        endlessMode: Boolean(ps.endlessMode),
        activePaparazzi: ps.activePaparazzi && typeof ps.activePaparazzi === 'object' ? ps.activePaparazzi : null
      },
      achievements: Array.isArray(parsed.achievements)
        ? parsed.achievements.filter((a): a is string => typeof a === 'string')
        : []
    };
  } catch {
    return null;
  }
}

export function serializeGameState(sim: CombatSim): string {
  const m = sim.market;
  const snap: SaveSnapshotV4 = {
    version: 4,
    savedAt: Date.now(),
    market: {
      day: m.day,
      dayTick: m.dayTick,
      cash: m.cash,
      rankTier: m.rankTier,
      loanDebt: m.loanDebt,
      stocks: JSON.parse(JSON.stringify(m.stocks)),
      positions: JSON.parse(JSON.stringify(m.positions)),
      flashNews: JSON.parse(JSON.stringify(m.flashNews)),
      stats: { ...m.stats }
    },
    sim: {
      weapons: JSON.parse(JSON.stringify(sim.weapons)),
      activeWeaponKind: sim.activeWeaponKind,
      selectedStockId: sim.selectedStockId,
      raidsLeftToday: sim.raidsLeftToday,
      seenIntro: sim.seenIntro,
      chairmanDefeated: sim.chairmanDefeated,
      endlessMode: sim.endlessMode,
      activePaparazzi: sim.activePaparazzi ? JSON.parse(JSON.stringify(sim.activePaparazzi)) : null
    },
    achievements: sim.achievements.exportIds()
  };
  return JSON.stringify(snap);
}

export function deserializeGameState(raw: string, sim: CombatSim): boolean {
  const snap = parseAndValidateV4(raw);
  if (!snap) return false;

  // 全部校验通过后原子提交，并重建唯一持仓 ID 分配器
  const m = sim.market;
  m.day = snap.market.day;
  m.dayTick = snap.market.dayTick;
  m.cash = snap.market.cash;
  m.rankTier = snap.market.rankTier;
  m.loanDebt = snap.market.loanDebt;
  m.stocks = snap.market.stocks;
  m.positions = snap.market.positions;
  m.syncNextPosId();
  m.pendingMarginCalls = [];
  m.flashNews = snap.market.flashNews;
  m.stats = snap.market.stats;

  sim.weapons = snap.sim.weapons;
  sim.activeWeaponKind = snap.sim.activeWeaponKind;
  sim.selectedStockId = snap.sim.selectedStockId;
  sim.raidsLeftToday = snap.sim.raidsLeftToday;
  sim.seenIntro = snap.sim.seenIntro;
  sim.chairmanDefeated = snap.sim.chairmanDefeated;
  sim.endlessMode = snap.sim.endlessMode;
  sim.activePaparazzi = snap.sim.activePaparazzi;
  sim.phase = 'TRADING_HALL';

  sim.achievements.importIds(snap.achievements);
  return true;
}

export function peekSaveSummary(raw: string): { day: number; equity: number; rankTier: RankTier } | null {
  const snap = parseAndValidateV4(raw);
  if (!snap) return null;

  let totalEquity = snap.market.cash - snap.market.loanDebt;
  for (const pos of snap.market.positions) {
    const st = snap.market.stocks[pos.stockId];
    if (st) {
      totalEquity += pos.margin + getPositionPnL(pos, st.price);
    }
  }
  return {
    day: snap.market.day,
    equity: Math.round(totalEquity),
    rankTier: snap.market.rankTier
  };
}
