export type StageTheme = 'MINE' | 'SWAMP' | 'VAULT' | 'HQ' | 'ARENA';

export type StockId =
  | 'rust'
  | 'elix'
  | 'mine'
  | 'gobx'
  | 'anvl'
  | 'holy'
  | 'boom'
  | 'crow'
  | 'chim'
  | 'boss';

export type WeaponKind = 'SWORD' | 'DAGGER' | 'STAFF' | 'GUN' | 'KATANA';

export type RankTier = 1 | 2 | 3 | 4 | 5;

export type RaidIntent = 'DUMP' | 'PUMP';

export type BossKind =
  | 'BOSS_BALROG'
  | 'BOSS_LICH'
  | 'BOSS_DRAGON'
  | 'BOSS_CHAIRMAN'
  | 'BOSS_SHORT_HUNTER'
  | 'BOSS_RIVAL';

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
  | 'DEFEAT'
  | 'BELL_RING'
  | 'CIRCUIT_BREAKER'
  | 'BUBBLE_OVERDRIVE'
  | 'BUBBLE_BURST'
  | 'PAGER_BEEP'
  | 'VOICE_BLIP';

export interface SfxEvent {
  kind: SfxKind;
  intensity?: number;
}

export type GamePhase =
  | 'INTRO'
  | 'PROLOGUE'
  | 'TRADING_HALL'
  | 'NPC_DIALOGUE'
  | 'RAID_COMBAT'
  | 'RAID_BOON'
  | 'RAID_NOON_HUB'
  | 'RAID_CHOICE'
  | 'RAID_HARVEST'
  | 'RAID_DEFEAT'
  | 'MARGIN_CALL'
  | 'DAY_SUMMARY'
  | 'VICTORY'
  | 'GAME_OVER';

export type NpcId = 'OLD_MO' | 'CLARA' | 'LILITH' | 'NORA' | 'SHADOW';

export type PortraitId = NpcId | 'ARTHUR' | 'BOSS_PLEAD' | 'CHAIRMAN' | 'RIVAL';

export type EvidenceId = 'ev_balrog' | 'ev_lich' | 'ev_cartel_ledger' | 'ev_chimera_ipo';

export type ScrollId = 'sc_royal_order' | 'sc_muddy_short' | 'sc_halt_lock' | 'sc_vol_overdrive';

export type EndingKind = 'TRUE_RETAIL_GODSLAYER' | 'WOLF_NEW_DEMON' | 'PEOPLE_FORGE';

export type RivalId = 'arthur' | 'evelyn' | 'ziggs' | 'vayne' | 'balin' | 'wendy' | 'jack' | 'aqing';

export type MutationTier = 'NORMAL' | 'PROFIT_GLOW' | 'BUBBLE_AWAKENED' | 'REDLINE_BERSERK';

export interface ActQuotaConfig {
  act: RankTier;
  title: string;
  subtitle: string;
  deadlineDay: number;
  quotaAmount: number;
  loanLimit: number;
  stockCount: number;
  desc: string;
}

export interface TacticalScrollDef {
  id: ScrollId;
  icon: string;
  name: string;
  baseCost: number;
  desc: string;
  heatGain: number;
}

export interface InsiderTip {
  day: number;
  stockId: StockId;
  claimedDir: 'UP' | 'DOWN';
  actualDir: 'UP' | 'DOWN';
  isTrap: boolean;
  verified: boolean;
  headline: string;
  trapRevealText: string;
  triggered: boolean;
}

export interface PagerMsg {
  id: number;
  sender: string;
  avatarIcon: string;
  badge: string;
  text: string;
  tone: 'RIVAL' | 'TIP' | 'ALLY' | 'ALERT';
  stockId?: StockId;
}

export interface RivalTrader {
  id: RivalId;
  rank: number;
  name: string;
  title: string;
  icon: string;
  capeColor: string;
  favStockId: StockId;
  dir: 'LONG' | 'SHORT';
  leverage: number;
  todayReturnPct: number;
  liquidatedToday: boolean;
  defeatedCount: number;
  tauntUp: string;
  tauntDown: string;
  ambushLine: string;
}

export interface NpcState {
  id: NpcId;
  name: string;
  title: string;
  venue: string;
  icon: string;
  level: number;
  maxLevel: number;
  talkedToday: boolean;
}

export interface DialogueChoice {
  label: string;
  subText?: string;
  disabled?: boolean;
  actionId: string;
}

export interface ActiveDialogue {
  speakerId: PortraitId;
  speakerName: string;
  speakerTitle: string;
  lines: string[];
  choices: DialogueChoice[];
  returnPhase: GamePhase;
}

export interface RaidLedger {
  cashBeforeRaid: number;
  combatDrops: number;
  bounty: number;
  bribeIncome: number;
  paparazziReward: number;
  medicalFee: number;
}

export interface LinkedStockImpact {
  stockId: StockId;
  stockName: string;
  stockIcon: string;
  deltaPct: number;
}

export interface RaidHarvestReport {
  stockId: StockId;
  stockName: string;
  stockIcon: string;
  entryIntent: RaidIntent;
  action: 'SLAY_EXPOSURE' | 'TAKE_BRIBE';
  bossDisplayName: string;
  startPrice: number;
  endPrice: number;
  bounty: number;
  bribeGold: number;
  isLimitHit: boolean;
  isBubbleOverdrive: boolean;
  limitBonusRate: number;
  evidenceDropped?: EvidenceId;
  linkedImpacts: LinkedStockImpact[];
  ledger: RaidLedger;
}

export interface RaidDefeatReport {
  stockId: StockId;
  stockName: string;
  stockIcon: string;
  intent: RaidIntent;
  wave: 1 | 2 | 3;
  bossName: string;
  startPrice: number;
  endPrice: number;
  medicalFee: number;
  ledger: RaidLedger;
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
  isStStock?: boolean;
  isInverseVix?: boolean;
  stageTheme: StageTheme;
  bossKind: BossKind;
  bossName: string;
  bossPleadLine: string;
  bossSlayHeadline: string;
  bossBribeHeadline: string;
  evidenceDrop?: EvidenceId;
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
  isStStock: boolean;
  stGraduated: boolean;
  stDelisted: boolean;
  isInverseVix: boolean;
  bubbleUnsealedUp: boolean;
  bubbleUnsealedDown: boolean;
  haltLockedToday: boolean;
  volBoostTicks: number;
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
  awakenedName: string;
  icon: string;
  unlockCost: number;
  baseDamage: number;
  shortDesc: string;
  awakenedDesc: string;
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
  shortEngraved: boolean;
}

export interface ComputedWeaponStats {
  finalDamage: number;
  levelMult: number;
  profitMult: number;
  visualScale: number;
  isLimitFrenzy: boolean;
  mutationTier: MutationTier;
  attackSpeedMult: number;
  moveSpeedMult: number;
  damageTakenMult: number;
  statusBadge: string;
}

export type MarketNoticeType =
  | 'TP_HIT'
  | 'SL_HIT'
  | 'MARGIN_CALL'
  | 'LIMIT_UP'
  | 'LIMIT_DOWN'
  | 'BUBBLE_OVERDRIVE'
  | 'BUBBLE_BURST'
  | 'ST_GRADUATED'
  | 'ST_DELISTED'
  | 'FLASH_NEWS'
  | 'LOAN_INTEREST'
  | 'RANK_UP'
  | 'QUOTA_PAID'
  | 'QUOTA_FAILED'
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
  bubblesTriggered: number;
  rivalsDefeated: number;
}

export interface RaidBoon {
  id: string;
  icon: string;
  title: string;
  desc: string;
  tag: string;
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
  | 'DASH_DUST'
  | 'CIRCUIT_PULSE';

export interface CombatVisualEvent {
  kind: VisualEventKind;
  x: number;
  z: number;
  color: number;
  count?: number;
  radius?: number;
}

export type OnboardingStep =
  | 'OPEN_SHORT'
  | 'START_RAID'
  | 'FIRST_COMBAT'
  | 'HARVEST_CLOSE'
  | 'DONE';

export type UnlockStage = 1 | 2 | 3;

export interface FeatureIntroCard {
  stage: 2 | 3;
  speakerId: PortraitId;
  speakerName: string;
  title: string;
  line: string;
  unlockedTags: string[];
}

export interface OnboardingState {
  active: boolean;
  step: OnboardingStep;
  unlockStage: UnlockStage;
  seenKeys: { move: boolean; attack: boolean; skill: boolean; dash: boolean };
  firstPropSmashed: boolean;
  pendingFeatureIntro: FeatureIntroCard | null;
}
