import { CombatSim } from './CombatSim';
import { STOCK_CATALOG } from './MarketEngine';
import { INITIAL_RIVALS } from './NarrativeDirector';
import {
  Candle,
  EndingKind,
  EvidenceId,
  InsiderTip,
  MarketFlashNews,
  NpcId,
  OnboardingStep,
  PaparazziQuest,
  Position,
  RankTier,
  RivalTrader,
  ScrollId,
  StockId,
  StockState,
  TradeStats,
  UnlockStage,
  WeaponInstance,
  WeaponKind
} from './types';
import { createInitialWeapons, getPositionPnL, MAX_WEAPON_LEVEL } from './WeaponCalculator';

export interface SaveSnapshotV5 {
  version: 5;
  savedAt: number;
  market: {
    day: number;
    dayTick: number;
    cash: number;
    rankTier: RankTier;
    quotaPaidInAct: number;
    loanDebt: number;
    cartelHeat: number;
    dailyTip: InsiderTip | null;
    scrolls: Record<ScrollId, number>;
    hasRetailTearsRelic: boolean;
    stocks: Record<StockId, StockState>;
    positions: Position[];
    flashNews: MarketFlashNews[];
    stats: TradeStats;
  };
  narrative: {
    prologueCompleted: boolean;
    npcLevels: Record<NpcId, number>;
    evidences: EvidenceId[];
    collusionCount: number;
    bossesSlainCount: number;
    rivals: RivalTrader[];
    achievedEnding: EndingKind | null;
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
    onboarding?: {
      active: boolean;
      step: OnboardingStep;
      unlockStage: UnlockStage;
    };
  };
  achievements: string[];
}

const VALID_STOCK_IDS = new Set<string>(STOCK_CATALOG.map((c) => c.id));
const VALID_WEAPON_KINDS = new Set<WeaponKind>(['SWORD', 'DAGGER', 'STAFF', 'GUN', 'KATANA']);
const VALID_EVIDENCES = new Set<EvidenceId>(['ev_balrog', 'ev_lich', 'ev_cartel_ledger', 'ev_chimera_ipo']);
const VALID_SCROLLS: ScrollId[] = ['sc_royal_order', 'sc_muddy_short', 'sc_halt_lock', 'sc_vol_overdrive'];
const VALID_NPCS: NpcId[] = ['OLD_MO', 'CLARA', 'LILITH', 'NORA', 'SHADOW'];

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
    const low = Math.max(0.4, Math.min(open, close, finiteOr(obj.low, Math.min(open, close))));
    out.push({ open, high, low, close, tag: typeof obj.tag === 'string' ? obj.tag.slice(0, 12) : undefined });
  }
  if (out.length === 0) {
    out.push({ open: fallbackPrice, high: fallbackPrice, low: fallbackPrice, close: fallbackPrice });
  }
  return out;
}

function parseAndValidateV5(raw: string): SaveSnapshotV5 | null {
  try {
    const parsed = JSON.parse(raw) as Partial<SaveSnapshotV5>;
    if (!parsed || parsed.version !== 5 || !parsed.market || !parsed.sim || !parsed.narrative) return null;

    const pm = parsed.market;
    const ps = parsed.sim;
    const pn = parsed.narrative;
    if (typeof pm !== 'object' || typeof ps !== 'object' || typeof pn !== 'object') return null;
    if (typeof pm.day !== 'number' || !Number.isFinite(pm.day) || pm.day < 1) return null;
    if (typeof pm.cash !== 'number' || !Number.isFinite(pm.cash) || pm.cash < 0) return null;
    if (!pm.stocks || typeof pm.stocks !== 'object' || Array.isArray(pm.stocks)) return null;
    if (!Array.isArray(ps.weapons) || ps.weapons.length === 0) return null;

    const rawTier = Math.round(finiteOr(pm.rankTier, 1));
    const rankTier: RankTier =
      rawTier >= 5 ? 5 : rawTier === 4 ? 4 : rawTier === 3 ? 3 : rawTier === 2 ? 2 : 1;

    const rebuiltStocks = {} as Record<StockId, StockState>;
    const rawStocks = pm.stocks as Partial<Record<StockId, Partial<StockState>>>;
    for (const item of STOCK_CATALOG) {
      const saved = rawStocks[item.id];
      const stGraduated = Boolean(saved?.stGraduated);
      const stDelisted = Boolean(saved?.stDelisted) && !stGraduated;
      const price = Math.max(0.4, finiteOr(saved?.price, item.initPrice));
      const prevClose = Math.max(0.4, finiteOr(saved?.prevClose, price));
      rebuiltStocks[item.id] = {
        id: item.id,
        name: item.isStStock && stGraduated ? '老王精工' : item.name,
        icon: item.icon,
        sector: item.sector,
        traitLabel: item.isStStock && stGraduated ? '摘帽逆袭 · 神刀宗师' : item.traitLabel,
        unlockTier: item.unlockTier,
        unlocked: typeof saved?.unlocked === 'boolean' ? saved.unlocked : item.unlockTier <= rankTier,
        initPrice: item.initPrice,
        prevClose,
        price,
        baseVol: item.baseVol,
        trendBias: Math.max(-0.02, Math.min(0.02, finiteOr(saved?.trendBias, 0))),
        newsDrift: Math.max(-0.04, Math.min(0.04, finiteOr(saved?.newsDrift, 0))),
        newsDriftTicks: Math.max(0, Math.round(finiteOr(saved?.newsDriftTicks, 0))),
        isStStock: !!item.isStStock,
        stGraduated,
        stDelisted,
        isInverseVix: !!item.isInverseVix,
        bubbleUnsealedUp: Boolean(saved?.bubbleUnsealedUp),
        bubbleUnsealedDown: Boolean(saved?.bubbleUnsealedDown),
        haltLockedToday: Boolean(saved?.haltLockedToday),
        volBoostTicks: Math.max(0, Math.round(finiteOr(saved?.volBoostTicks, 0))),
        stageTheme: item.stageTheme,
        bossKind: item.bossKind,
        bossName: item.bossName,
        isFinalCompany: !!item.isFinalCompany,
        candles: sanitizeCandles(saved?.candles, price)
      };
    }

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
        unlocked: bw.kind === 'SWORD' ? true : Boolean(sw.unlocked),
        shortEngraved: Boolean(sw.shortEngraved)
      };
    });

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
        let id = typeof p.id === 'string' && /^pos_\d+$/.test(p.id) ? p.id : '';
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

    const rebuiltScrolls: Record<ScrollId, number> = {
      sc_royal_order: 0,
      sc_muddy_short: 0,
      sc_halt_lock: 0,
      sc_vol_overdrive: 0
    };
    if (pm.scrolls && typeof pm.scrolls === 'object') {
      for (const sid of VALID_SCROLLS) {
        rebuiltScrolls[sid] = Math.max(0, Math.round(finiteOr((pm.scrolls as Record<string, unknown>)[sid], 0)));
      }
    }

    let rebuiltTip: InsiderTip | null = null;
    if (pm.dailyTip && typeof pm.dailyTip === 'object' && VALID_STOCK_IDS.has(pm.dailyTip.stockId)) {
      const dt = pm.dailyTip;
      rebuiltTip = {
        day: Math.max(1, Math.round(finiteOr(dt.day, pm.day))),
        stockId: dt.stockId,
        claimedDir: dt.claimedDir === 'DOWN' ? 'DOWN' : 'UP',
        actualDir: dt.actualDir === 'DOWN' ? 'DOWN' : 'UP',
        isTrap: Boolean(dt.isTrap),
        verified: Boolean(dt.verified),
        headline: typeof dt.headline === 'string' ? dt.headline.slice(0, 180) : '',
        trapRevealText: typeof dt.trapRevealText === 'string' ? dt.trapRevealText.slice(0, 180) : '',
        triggered: Boolean(dt.triggered)
      };
    }

    const npcLevels: Record<NpcId, number> = { OLD_MO: 1, CLARA: 1, LILITH: 1, NORA: 1, SHADOW: 1 };
    if (pn.npcLevels && typeof pn.npcLevels === 'object') {
      for (const nid of VALID_NPCS) {
        npcLevels[nid] = Math.max(1, Math.min(5, Math.round(finiteOr((pn.npcLevels as Record<string, unknown>)[nid], 1))));
      }
    }

    const evidences: EvidenceId[] = Array.isArray(pn.evidences)
      ? pn.evidences.filter((e): e is EvidenceId => VALID_EVIDENCES.has(e as EvidenceId))
      : [];

    const rebuiltRivals: RivalTrader[] = INITIAL_RIVALS.map((base) => {
      const found = Array.isArray(pn.rivals) ? pn.rivals.find((r) => r && r.id === base.id) : undefined;
      if (!found) return { ...base };
      return {
        ...base,
        rank: Math.max(1, Math.min(8, Math.round(finiteOr(found.rank, base.rank)))),
        todayReturnPct: finiteOr(found.todayReturnPct, 0),
        liquidatedToday: Boolean(found.liquidatedToday),
        defeatedCount: Math.max(0, Math.round(finiteOr(found.defeatedCount, 0)))
      };
    });

    const rawNews = Array.isArray(pm.flashNews) ? pm.flashNews : [];
    const rebuiltNews: MarketFlashNews[] = rawNews
      .filter((n): n is MarketFlashNews => !!n && typeof n.headline === 'string')
      .slice(0, 12)
      .map((n) => ({
        headline: n.headline.slice(0, 180),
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
      raidsCompleted: Math.max(0, Math.round(finiteOr(stObj.raidsCompleted, 0))),
      bubblesTriggered: Math.max(0, Math.round(finiteOr(stObj.bubblesTriggered, 0))),
      rivalsDefeated: Math.max(0, Math.round(finiteOr(stObj.rivalsDefeated, 0)))
    };

    const activeWeaponKind: WeaponKind = VALID_WEAPON_KINDS.has(ps.activeWeaponKind as WeaponKind)
      ? (ps.activeWeaponKind as WeaponKind)
      : 'SWORD';
    const selectedStockId: StockId = VALID_STOCK_IDS.has(ps.selectedStockId as string)
      ? (ps.selectedStockId as StockId)
      : 'elix';

    return {
      version: 5,
      savedAt: finiteOr(parsed.savedAt, Date.now()),
      market: {
        day: Math.max(1, Math.round(pm.day)),
        dayTick: Math.max(0, Math.min(96, Math.round(finiteOr(pm.dayTick, 0)))),
        cash: +pm.cash.toFixed(2),
        rankTier,
        quotaPaidInAct: Math.max(0, +finiteOr(pm.quotaPaidInAct, 0).toFixed(2)),
        loanDebt: Math.max(0, +finiteOr(pm.loanDebt, 0).toFixed(2)),
        cartelHeat: Math.max(0, Math.min(100, Math.round(finiteOr(pm.cartelHeat, 0)))),
        dailyTip: rebuiltTip,
        scrolls: rebuiltScrolls,
        hasRetailTearsRelic: Boolean(pm.hasRetailTearsRelic),
        stocks: rebuiltStocks,
        positions: rebuiltPositions,
        flashNews: rebuiltNews,
        stats: rebuiltStats
      },
      narrative: {
        prologueCompleted: Boolean(pn.prologueCompleted),
        npcLevels,
        evidences,
        collusionCount: Math.max(0, Math.round(finiteOr(pn.collusionCount, 0))),
        bossesSlainCount: Math.max(0, Math.round(finiteOr(pn.bossesSlainCount, 0))),
        rivals: rebuiltRivals,
        achievedEnding:
          pn.achievedEnding === 'TRUE_RETAIL_GODSLAYER' ||
          pn.achievedEnding === 'WOLF_NEW_DEMON' ||
          pn.achievedEnding === 'PEOPLE_FORGE'
            ? pn.achievedEnding
            : null
      },
      sim: {
        weapons: rebuiltWeapons,
        activeWeaponKind,
        selectedStockId,
        raidsLeftToday: Math.max(0, Math.min(2, Math.round(finiteOr(ps.raidsLeftToday, 2)))),
        seenIntro: Boolean(ps.seenIntro),
        chairmanDefeated: Boolean(ps.chairmanDefeated),
        endlessMode: Boolean(ps.endlessMode),
        activePaparazzi: ps.activePaparazzi ?? null,
        onboarding:
          ps.onboarding && typeof ps.onboarding === 'object'
            ? {
                active: Boolean(ps.onboarding.active),
                step:
                  ps.onboarding.step === 'OPEN_SHORT' ||
                  ps.onboarding.step === 'START_RAID' ||
                  ps.onboarding.step === 'FIRST_COMBAT' ||
                  ps.onboarding.step === 'HARVEST_CLOSE' ||
                  ps.onboarding.step === 'DONE'
                    ? ps.onboarding.step
                    : 'DONE',
                unlockStage:
                  ps.onboarding.unlockStage === 1 || ps.onboarding.unlockStage === 2 || ps.onboarding.unlockStage === 3
                    ? ps.onboarding.unlockStage
                    : 3
              }
            : { active: false, step: 'DONE', unlockStage: 3 }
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
  const n = sim.narrative;
  const snap: SaveSnapshotV5 = {
    version: 5,
    savedAt: Date.now(),
    market: {
      day: m.day,
      dayTick: m.dayTick,
      cash: m.cash,
      rankTier: m.rankTier,
      quotaPaidInAct: m.quotaPaidInAct,
      loanDebt: m.loanDebt,
      cartelHeat: m.cartelHeat,
      dailyTip: m.dailyTip,
      scrolls: { ...m.scrolls },
      hasRetailTearsRelic: m.hasRetailTearsRelic,
      stocks: m.stocks,
      positions: m.positions,
      flashNews: m.flashNews,
      stats: m.stats
    },
    narrative: {
      prologueCompleted: n.prologueCompleted,
      npcLevels: {
        OLD_MO: n.npcs.OLD_MO.level,
        CLARA: n.npcs.CLARA.level,
        LILITH: n.npcs.LILITH.level,
        NORA: n.npcs.NORA.level,
        SHADOW: n.npcs.SHADOW.level
      },
      evidences: Array.from(n.evidences),
      collusionCount: n.collusionCount,
      bossesSlainCount: n.bossesSlainCount,
      rivals: n.rivals,
      achievedEnding: n.achievedEnding
    },
    sim: {
      weapons: sim.weapons,
      activeWeaponKind: sim.activeWeaponKind,
      selectedStockId: sim.selectedStockId,
      raidsLeftToday: sim.raidsLeftToday,
      seenIntro: sim.seenIntro,
      chairmanDefeated: sim.chairmanDefeated,
      endlessMode: sim.endlessMode,
      activePaparazzi: sim.activePaparazzi,
      onboarding: {
        active: sim.onboarding.active,
        step: sim.onboarding.step,
        unlockStage: sim.onboarding.unlockStage
      }
    },
    achievements: sim.achievements.exportIds()
  };
  return JSON.stringify(snap);
}

export function deserializeGameState(raw: string, sim: CombatSim): boolean {
  const parsed = parseAndValidateV5(raw);
  if (!parsed) return false;

  const m = sim.market;
  m.day = parsed.market.day;
  m.dayTick = parsed.market.dayTick;
  m.cash = parsed.market.cash;
  m.rankTier = parsed.market.rankTier;
  m.quotaPaidInAct = parsed.market.quotaPaidInAct;
  m.loanDebt = parsed.market.loanDebt;
  m.cartelHeat = parsed.market.cartelHeat;
  m.dailyTip = parsed.market.dailyTip ?? m.rollDailyInsiderTip();
  m.scrolls = { ...parsed.market.scrolls };
  m.hasRetailTearsRelic = parsed.market.hasRetailTearsRelic;
  m.stocks = parsed.market.stocks;
  m.positions = parsed.market.positions;
  m.pendingMarginCalls = [];
  m.flashNews = parsed.market.flashNews;
  m.stats = parsed.market.stats;
  m.syncNextPosId();

  const n = sim.narrative;
  n.prologueCompleted = parsed.narrative.prologueCompleted;
  for (const nid of VALID_NPCS) {
    n.npcs[nid].level = parsed.narrative.npcLevels[nid];
  }
  m.loanDailyRate = n.getEffectiveLoanDailyRate();
  n.evidences = new Set(parsed.narrative.evidences);
  n.collusionCount = parsed.narrative.collusionCount;
  n.bossesSlainCount = parsed.narrative.bossesSlainCount;
  n.rivals = parsed.narrative.rivals;
  n.achievedEnding = parsed.narrative.achievedEnding;

  sim.weapons = parsed.sim.weapons;
  if (!sim.weapons.some((w) => w.kind === parsed.sim.activeWeaponKind && w.unlocked)) {
    sim.activeWeaponKind = 'SWORD';
  } else {
    sim.activeWeaponKind = parsed.sim.activeWeaponKind;
  }
  sim.selectedStockId = parsed.sim.selectedStockId;
  sim.raidsLeftToday = parsed.sim.raidsLeftToday;
  sim.seenIntro = true;
  sim.chairmanDefeated = parsed.sim.chairmanDefeated;
  sim.endlessMode = parsed.sim.endlessMode;
  sim.activePaparazzi = parsed.sim.activePaparazzi;
  const ob = parsed.sim.onboarding;
  sim.onboarding = {
    active: ob ? ob.active : false,
    step: ob ? ob.step : 'DONE',
    unlockStage: ob ? ob.unlockStage : 3,
    seenKeys: { move: false, attack: false, skill: false, dash: false },
    firstPropSmashed: !ob?.active,
    pendingFeatureIntro: null
  };

  sim.achievements.importIds(parsed.achievements);
  sim.phase = n.prologueCompleted ? 'TRADING_HALL' : 'PROLOGUE';
  return true;
}

export function peekSaveSummary(raw: string | null): { day: number; equity: number; rankTier: RankTier; actTitle: string } | null {
  if (!raw) return null;
  const parsed = parseAndValidateV5(raw);
  if (!parsed) return null;
  let equity = parsed.market.cash - parsed.market.loanDebt;
  for (const pos of parsed.market.positions) {
    const st = parsed.market.stocks[pos.stockId];
    if (st) {
      equity += pos.margin + getPositionPnL(pos, st.price);
    }
  }
  const actNames = ['', '第1幕·天台散户', '第2幕·内幕猎手', '第3幕·龙虎游资', '第4幕·财阀公敌', '第5幕·做空魔王城'];
  return {
    day: parsed.market.day,
    equity: +equity.toFixed(2),
    rankTier: parsed.market.rankTier,
    actTitle: actNames[parsed.market.rankTier] ?? '第1幕'
  };
}
