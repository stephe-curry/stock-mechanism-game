export type StageTheme = 'MINE' | 'SWAMP' | 'VAULT' | 'HQ';

export type StockId =
  | 'elix'
  | 'gobx'
  | 'mine'
  | 'anvl'
  | 'crow'
  | 'bone'
  | 'bank'
  | 'tea'
  | 'chip'
  | 'lava'
  | 'ship'
  | 'land'
  | 'chem'
  | 'eye'
  | 'tour'
  | 'arms'
  | 'live'
  | 'tree'
  | 'road'
  | 'food'
  | 'safe'
  | 'boss';

export type WeaponKind = 'SWORD' | 'DAGGER' | 'STAFF' | 'GUN';

export type RankTier = 1 | 2 | 3 | 4;

export type RaidIntent = 'DUMP' | 'PUMP';

export type BossKind = 'BOSS_BALROG' | 'BOSS_LICH' | 'BOSS_DRAGON' | 'BOSS_CHAIRMAN' | 'BOSS_SHORT_HUNTER';

export type MarketSpeed = 0 | 1 | 2;

export type SfxKind =
  | 'ORDER_OPEN'
  | 'CLOSE_PROFIT'
  | 'CLOSE_LOSS'
  | 'LIMIT_ALARM'
  | 'MARGIN_CALL'
  | 'ATTACK_SWORD'
  | 'ATTACK_DAGGER'
  | 'ATTACK_STAFF'
  | 'ATTACK_GUN'
  | 'HIT'
  | 'CRIT'
  | 'SHIELD_BREAK'
  | 'STOCK_PULSE_GOOD'
  | 'STOCK_PULSE_BAD'
  | 'COIN'
  | 'DASH'
  | 'VICTORY'
  | 'DEFEAT';

export interface SfxEvent {
  kind: SfxKind;
  intensity?: number;
}

export type GamePhase =
  | 'INTRO'
  | 'TRADING_HALL'
  | 'RAID_COMBAT'
  | 'RAID_BOON'
  | 'RAID_CHOICE'
  | 'RAID_HARVEST'
  | 'RAID_DEFEAT'
  | 'MARGIN_CALL'
  | 'DAY_SUMMARY'
  | 'VICTORY'
  | 'GAME_OVER';

export interface RaidLedger {
  cashBeforeRaid: number;
  combatDrops: number;
  bounty: number;
  paparazziReward: number;
  medicalFee: number;
}

export interface RaidHarvestReport {
  stockId: StockId;
  stockName: string;
  stockIcon: string;
  entryIntent: RaidIntent;
  action: 'DUMP' | 'PUMP';
  bossDisplayName: string;
  startPrice: number;
  endPrice: number;
  bounty: number;
  isLimitHit: boolean;
  limitBonusRate: number;
  ledger: RaidLedger;
}

export interface RaidDefeatReport {
  stockId: StockId;
  stockName: string;
  stockIcon: string;
  intent: RaidIntent;
  wave: 1 | 2;
  bossName: string;
  startPrice: number;
  endPrice: number;
  medicalFee: number;
  ledger: RaidLedger;
}

export interface RankTierConfig {
  tier: RankTier;
  name: string;
  unlockEquity: number;
  loanLimit: number;
  stockCount: number;
  desc: string;
}

export interface StockCatalogItem {
  id: StockId;
  name: string;
  icon: string;
  sector: string;
  traitLabel: string;
  unlockTier: RankTier;
  initPrice: number;
  baseVol: number;
  stageTheme: StageTheme;
  bossKind: BossKind;
  bossName: string;
  isFinalCompany?: boolean;
}

export interface Candle {
  open: number;
  high: number;
  low: number;
  close: number;
  tag?: string;
}

export interface StockState {
  id: StockId;
  name: string;
  icon: string;
  sector: string;
  traitLabel: string;
  unlockTier: RankTier;
  unlocked: boolean;
  initPrice: number;
  prevClose: number;
  price: number;
  baseVol: number;
  trendBias: number;
  newsDrift: number;
  newsDriftTicks: number;
  stageTheme: StageTheme;
  bossKind: BossKind;
  bossName: string;
  isFinalCompany: boolean;
  candles: Candle[];
}

export interface Position {
  id: string;
  stockId: StockId;
  dir: 'LONG' | 'SHORT';
  margin: number;
  leverage: number;
  notional: number;
  entryPrice: number;
  openedDay: number;
  takeProfitPct?: number;
  stopLossPct?: number;
}

export interface WeaponDef {
  kind: WeaponKind;
  name: string;
  icon: string;
  unlockCost: number;
  baseDamage: number;
  shortDesc: string;
  skillName: string;
  skillDesc: string;
}

export interface WeaponInstance {
  kind: WeaponKind;
  name: string;
  icon: string;
  baseDamage: number;
  level: number;
  unlocked: boolean;
}

export interface ComputedWeaponStats {
  finalDamage: number;
  levelMult: number;
  profitMult: number;
  visualScale: number;
  isLimitFrenzy: boolean;
  statusBadge: string;
}

export type MarketNoticeType =
  | 'TP_HIT'
  | 'SL_HIT'
  | 'MARGIN_CALL'
  | 'LIMIT_UP'
  | 'LIMIT_DOWN'
  | 'FLASH_NEWS'
  | 'LOAN_INTEREST'
  | 'RANK_UP'
  | 'ORDER_FLOW';

export interface MarketNotice {
  type: MarketNoticeType;
  stockId?: StockId;
  text: string;
  goldDelta?: number;
}

export interface PendingMarginCall {
  posId: string;
  stockId: StockId;
  stockName: string;
  dir: 'LONG' | 'SHORT';
  leverage: number;
  margin: number;
  triggerPrice: number;
  loss: number;
  suggestedTopUp: number;
}

export interface MarketFlashNews {
  headline: string;
  tone: 'UP' | 'DOWN' | 'INFO';
  stockId?: StockId;
}

export interface TradeStats {
  closedTrades: number;
  winTrades: number;
  totalRealizedPnL: number;
  bestTradePnL: number;
  worstTradePnL: number;
  liquidations: number;
  raidsCompleted: number;
}

export interface RaidBoon {
  id: string;
  icon: string;
  title: string;
  desc: string;
}

export interface BossTelegraph {
  id: number;
  shape: 'CIRCLE' | 'LINE' | 'CONE';
  x: number;
  z: number;
  angle: number;
  radius: number;
  length: number;
  width: number;
  elapsed: number;
  duration: number;
  color: number;
  tag: string;
}

export interface HazardZone {
  id: number;
  kind: 'LAVA' | 'SWAMP' | 'GOLD_COIN';
  x: number;
  z: number;
  radius: number;
  ttl: number;
  maxTtl: number;
  dps: number;
  goldValue?: number;
}

export type PaparazziQuestKind = 'NO_HIT_WAVE' | 'ELITE_HUNT' | 'FAST_SHIELD';

export interface PaparazziQuest {
  kind: PaparazziQuestKind;
  title: string;
  goalText: string;
  winText: string;
  failText: string;
  stockId: StockId;
  winStockPct: number;
  failStockPct: number;
  bounty: number;
  timer: number;
  activeTimer: boolean;
  eliteEnemyId?: number;
  status: 'PENDING' | 'COMPLETED' | 'FAILED';
}

export type VisualEventKind =
  | 'ROOM_ENTER'
  | 'HIT_SPARK'
  | 'CRIT_SPARK'
  | 'SHIELD_BREAK'
  | 'COIN_SHOWER'
  | 'EXPLOSION'
  | 'POISON_SPLAT'
  | 'SLASH_SCAR'
  | 'PROP_SMASH'
  | 'DASH_DUST';

export interface CombatVisualEvent {
  kind: VisualEventKind;
  x: number;
  z: number;
  color: number;
  count?: number;
  radius?: number;
}

export interface OnboardingFlags {
  tutorialEnabled: boolean;
  completedSteps: string[];
}
