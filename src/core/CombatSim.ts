import { AchievementEngine } from './AchievementEngine';
import { formatCnCoins, formatDualPnL, MarketEngine, VICTORY_EQUITY_TARGET } from './MarketEngine';
import {
  BossKind,
  BossTelegraph,
  CombatVisualEvent,
  ComputedWeaponStats,
  GamePhase,
  HazardZone,
  MarketNotice,
  MarketSpeed,
  PaparazziQuest,
  RaidDefeatReport,
  RaidHarvestReport,
  RaidIntent,
  RaidLedger,
  SfxEvent,
  SfxKind,
  StageTheme,
  StockId,
  VisualEventKind,
  WeaponInstance,
  WeaponKind
} from './types';
import {
  computeWeaponStats,
  createInitialWeapons,
  getPositionPnL,
  getWeaponDef,
  getWeaponUpgradeCost,
  MAX_WEAPON_LEVEL
} from './WeaponCalculator';

export type EnemyKind =
  | 'SLIME'
  | 'MINER'
  | 'SKELETON'
  | 'ZOMBIE'
  | 'HEALER_ACOLYTE'
  | 'VAULT_GUNNER'
  | 'GOLD_GOLEM'
  | 'SHADOW_ASSASSIN'
  | 'MARKET_GUARD'
  | BossKind;

export const SHORT_HUNTER_NAME = '空头猎手头目 · 暗影秃鹫';

export function isBossKind(kind: EnemyKind): boolean {
  return (
    kind === 'BOSS_BALROG' ||
    kind === 'BOSS_LICH' ||
    kind === 'BOSS_DRAGON' ||
    kind === 'BOSS_CHAIRMAN' ||
    kind === 'BOSS_SHORT_HUNTER'
  );
}

export interface EnemyEntity {
  id: number;
  kind: EnemyKind;
  x: number;
  z: number;
  vx: number;
  vz: number;
  radius: number;
  hp: number;
  maxHp: number;
  stunTimer: number;
  attackCd: number;
  hitFlash: number;
  facing?: number;
  healTickAccum?: number;
  bossState?: 'IDLE' | 'TELEGRAPH' | 'CHARGE' | 'RECOVERY';
  bossStateTimer?: number;
  bossSkillIdx?: number;
  chargeVx?: number;
  chargeVz?: number;
  phase2Triggered?: boolean;
  phase3Triggered?: boolean;
  goldShieldHp?: number;
  goldShieldMax?: number;
  goldShieldTimer?: number;
  pumpTickAccum?: number;
  bossLastHpMilestone?: number;
}

export interface ProjectileEntity {
  id: number;
  fromHero: boolean;
  kind: 'SLASH_WAVE' | 'GRENADE' | 'FIREBALL' | 'ANVIL_DROP' | 'HOLY_PILLAR';
  x: number;
  z: number;
  vx: number;
  vz: number;
  radius: number;
  damage: number;
  ttl: number;
  maxTtl: number;
  pierce: boolean;
}

export interface RoomPropEntity {
  id: number;
  kind: 'CART' | 'BARREL' | 'VAULT_SAFE';
  label: string;
  friendly: boolean;
  x: number;
  z: number;
  radius: number;
  hp: number;
  maxHp: number;
  alive: boolean;
}

export interface ActiveTelegraph extends BossTelegraph {
  onResolve: () => void;
}

export interface FloatingTextEvent {
  x: number;
  z: number;
  text: string;
  color: string;
}

const TIER_REWARD_SCALE = [0, 1, 5, 25, 100];
const TIER_REROLL_COST = [0, 100_000, 400_000, 1_500_000, 5_000_000];
const TIER_CLARA_COST = [0, 150_000, 800_000, 4_000_000, 15_000_000];
const TIER_CLARA_BOUNTY = [0, 500_000, 2_500_000, 12_000_000, 50_000_000];
const TIER_MEDICAL_FEE = [0, 100_000, 400_000, 1_500_000, 5_000_000];

/**
 * 压低副本固定补贴，把赚钱爽感主权交还给股市持仓与封板绩效分红
 */
export function getRaidBountyByTier(tier: number): number {
  return 50_000 * (TIER_REWARD_SCALE[tier] ?? 1);
}

export class CombatSim {
  public readonly halfW = 10.5;
  public readonly halfH = 6.4;

  public hero = {
    x: 0,
    z: 4.4,
    vx: 0,
    vz: 0,
    radius: 0.65,
    aimAngle: -Math.PI / 2,
    hp: 220,
    maxHp: 220,
    shield: 100,
    maxShield: 100,
    dashCharges: 2,
    dashRegenTimer: 0,
    dashActiveTimer: 0,
    invulnTimer: 0,
    attackCd: 0,
    skillCd: 0,
    skillMaxCd: 5.5,
    swingVisualTimer: 0,
    swingCombo: 0,
    dashCritReady: false
  };

  // 固定 4 把常驻武器（直白金币解锁与升级）
  public weapons: WeaponInstance[] = createInitialWeapons();
  public activeWeaponKind: WeaponKind = 'SWORD';
  public selectedStockId: StockId = 'elix';

  // 实时盯盘大厅控制与下本次数
  public marketSpeed: MarketSpeed = 1;
  public raidsLeftToday = 2;
  public readonly maxRaidsPerDay = 2;
  public seenIntro = false;
  public chairmanDefeated = false;
  public endlessMode = false;

  // 当前下本干预状态
  public raidStockId: StockId = 'elix';
  public raidIntent: RaidIntent = 'DUMP';
  public raidWave: 1 | 2 = 1;
  public raidStageTheme: StageTheme = 'SWAMP';
  public raidHitTakenWave1 = false;
  public raidStartPrice = 0;
  public raidLedger: RaidLedger = { cashBeforeRaid: 0, combatDrops: 0, bounty: 0, paparazziReward: 0, medicalFee: 0 };
  public lastRaidDefeat: RaidDefeatReport | null = null;
  public lastRaidHarvest: RaidHarvestReport | null = null;
  public activeBoons = new Set<string>();
  public boonRerollsLeft = 1;
  private lastMoveAngle = -Math.PI / 2;
  private hitstopTimer = 0;
  private heroHitStockCd = 0;

  // 克拉拉酒馆高危对赌委托
  public activePaparazzi: PaparazziQuest | null = null;
  private paparazziRollIdx = 0;

  public get boonRerollCost(): number {
    return TIER_REROLL_COST[this.market.rankTier] ?? 100_000;
  }

  public get claraQuestCost(): number {
    return TIER_CLARA_COST[this.market.rankTier] ?? 150_000;
  }

  public achievements = new AchievementEngine();

  public phase: GamePhase = 'INTRO';
  private returnPhaseAfterMarginCall: GamePhase = 'TRADING_HALL';

  public screenShake = 0;
  public roomTimer = 0;
  public heroMoveSpeed = 0;
  public heroFacing = 1;
  public lastNoticeBanner = '';

  public enemies: EnemyEntity[] = [];
  public projectiles: ProjectileEntity[] = [];
  public props: RoomPropEntity[] = [];
  public telegraphs: ActiveTelegraph[] = [];
  public hazards: HazardZone[] = [];
  public floatTexts: FloatingTextEvent[] = [];
  public visualEvents: CombatVisualEvent[] = [];
  public sfxEvents: SfxEvent[] = [];

  private nextEntityId = 1;
  private hallTickAccum = 0;
  private raidMarketTickAccum = 0;

  constructor(public market: MarketEngine) {}

  public pushSfx(kind: SfxKind, intensity?: number): void {
    this.sfxEvents.push({ kind, intensity });
    if (this.sfxEvents.length > 32) this.sfxEvents.shift();
  }

  public getActiveBossDisplayName(): string {
    const st = this.market.stocks[this.raidStockId];
    if (!st) return '公司老板';
    if (!st.isFinalCompany && this.raidIntent === 'PUMP') return SHORT_HUNTER_NAME;
    return st.bossName;
  }

  public get currentWeapon(): WeaponInstance {
    return this.weapons.find((w) => w.kind === this.activeWeaponKind && w.unlocked) ?? this.weapons[0];
  }

  public get currentWeaponStats(): ComputedWeaponStats {
    const target = this.phase === 'RAID_COMBAT' ? this.market.stocks[this.raidStockId] : this.market.stocks[this.selectedStockId];
    return computeWeaponStats(this.currentWeapon, target ?? null, this.market.positions);
  }

  public getVictoryStatus(): {
    equityOk: boolean;
    loanOk: boolean;
    tierOk: boolean;
    readyForFinalBoss: boolean;
    equity: number;
    targetEquity: number;
  } {
    const equity = this.market.getNetEquity();
    const equityOk = equity >= VICTORY_EQUITY_TARGET;
    const loanOk = this.market.loanDebt <= 0;
    const tierOk = this.market.rankTier >= 4;
    return {
      equityOk,
      loanOk,
      tierOk,
      readyForFinalBoss: equityOk && loanOk && tierOk,
      equity,
      targetEquity: VICTORY_EQUITY_TARGET
    };
  }

  public setMarketSpeed(speed: MarketSpeed): void {
    this.marketSpeed = speed;
  }

  // === 武器铺操作（固定 4 把武器，直白金币买和升至 5 级） ===

  public unlockOrEquipWeapon(kind: WeaponKind): { ok: boolean; msg: string } {
    const w = this.weapons.find((x) => x.kind === kind);
    if (!w) return { ok: false, msg: '武器不存在' };
    if (w.unlocked) {
      this.activeWeaponKind = kind;
      return { ok: true, msg: `已装备【${w.name}】（${w.level}级）` };
    }
    const def = getWeaponDef(kind);
    if (this.market.cash < def.unlockCost) {
      return { ok: false, msg: `金币不足，购买需要 ${formatCnCoins(def.unlockCost)}` };
    }
    this.market.cash = +(this.market.cash - def.unlockCost).toFixed(2);
    w.unlocked = true;
    this.activeWeaponKind = kind;
    return { ok: true, msg: `已购入并装备【${w.name}】！` };
  }

  public upgradeWeapon(kind: WeaponKind): { ok: boolean; msg: string } {
    const w = this.weapons.find((x) => x.kind === kind);
    if (!w || !w.unlocked) return { ok: false, msg: '请先购买这把武器' };
    if (w.level >= MAX_WEAPON_LEVEL) return { ok: false, msg: `${w.name}已满级（5级）` };
    const cost = getWeaponUpgradeCost(w.level);
    if (this.market.cash < cost) return { ok: false, msg: `金币不足，升级需要 ${formatCnCoins(cost)}` };
    this.market.cash = +(this.market.cash - cost).toFixed(2);
    w.level += 1;
    return { ok: true, msg: `${w.name}已升至 ${w.level} 级，基础伤害大幅提高！` };
  }

  public swapWeapon(): void {
    const unlocked = this.weapons.filter((w) => w.unlocked);
    if (unlocked.length <= 1) return;
    const idx = unlocked.findIndex((w) => w.kind === this.activeWeaponKind);
    const next = unlocked[(idx + 1) % unlocked.length];
    this.activeWeaponKind = next.kind;
    this.pushFloat(this.hero.x, this.hero.z, `切换 ${next.name}`, '#fde047');
  }

  // === 交易与救命贷包装（含毒舌成就检查与段位晋升检查） ===

  public openPlayerPosition(
    stockId: StockId,
    dir: 'LONG' | 'SHORT',
    margin: number,
    leverage: number,
    tpPct?: number,
    slPct?: number
  ): { ok: boolean; msg: string } {
    const res = this.market.openPosition(stockId, dir, margin, leverage, tpPct, slPct);
    if (res.ok) {
      this.pushSfx('ORDER_OPEN');
      if (res.boughtNearHigh) {
        this.achievements.unlock('buy_top');
      }
    }
    return res;
  }

  public closePlayerPosition(
    posId: string,
    opts?: { feeWaived?: boolean; limitBonusRate?: number }
  ): { ok: boolean; msg: string; pnl: number; bonus: number; fee: number } {
    const target = this.market.positions.find((p) => p.id === posId);
    const res = this.market.closePosition(posId, opts);
    if (res.ok) {
      if (res.pnl > 0) {
        const ratio = Math.min(1, res.pnl / Math.max(1, target?.margin ?? 200_000));
        this.pushSfx('CLOSE_PROFIT', ratio);
        this.achievements.unlock('first_profit');
      } else {
        this.pushSfx('CLOSE_LOSS');
      }
      if (target?.dir === 'SHORT' && res.pnl >= 1_500_000) this.achievements.unlock('short_god');
      this.applyMarketNotices(this.market.checkRankPromotion());
    }
    return res;
  }

  public closeAllPlayerPositions(): MarketNotice[] {
    const notices = this.market.closeAllPositions();
    if (notices.some((n) => (n.goldDelta ?? 0) > 0)) {
      this.pushSfx('CLOSE_PROFIT', 0.7);
      this.achievements.unlock('first_profit');
    } else if (notices.length > 0) {
      this.pushSfx('CLOSE_LOSS');
    }
    this.applyMarketNotices([...notices, ...this.market.checkRankPromotion()]);
    return notices;
  }

  public closePositionsForStock(
    stockId: StockId,
    opts?: { fromRaidHarvest?: boolean }
  ): { closedCount: number; totalPnl: number; totalBonus: number; msg: string } {
    const ids = this.market.positions.filter((p) => p.stockId === stockId).map((p) => p.id);
    const harvest = opts?.fromRaidHarvest && this.lastRaidHarvest?.stockId === stockId ? this.lastRaidHarvest : null;
    let closedCount = 0;
    let totalPnl = 0;
    let totalBonus = 0;
    for (const id of ids) {
      const res = this.closePlayerPosition(
        id,
        harvest ? { feeWaived: true, limitBonusRate: harvest.limitBonusRate } : undefined
      );
      if (res.ok) {
        closedCount += 1;
        totalPnl += res.pnl;
        totalBonus += res.bonus;
      }
    }
    const stName = this.market.stocks[stockId]?.name ?? '';
    return {
      closedCount,
      totalPnl: +totalPnl.toFixed(2),
      totalBonus: +totalBonus.toFixed(2),
      msg:
        closedCount > 0
          ? totalBonus > 0
            ? `🔥 封板收割【${stName}】${closedCount} 笔：${formatDualPnL(totalPnl)}（含免平仓费 + 封板分红 ${formatCnCoins(totalBonus)}）！`
            : `已平仓【${stName}】${closedCount} 笔：${formatDualPnL(totalPnl)}！`
          : `当前未持有【${stName}】仓位`
    };
  }

  public finishRaidHarvest(): void {
    this.lastRaidHarvest = null;
    this.phase = this.market.isBankrupt() ? 'GAME_OVER' : 'TRADING_HALL';
  }

  public borrowEmergencyLoan(amount: number): { ok: boolean; msg: string } {
    return this.market.borrowLoan(amount);
  }

  public repayEmergencyLoan(amount: number): { ok: boolean; msg: string } {
    const res = this.market.repayLoan(amount);
    if (res.ok) {
      this.applyMarketNotices(this.market.checkRankPromotion());
    }
    return res;
  }

  public resolveMarginCall(posId: string, action: 'ADD_CASH' | 'BORROW' | 'LIQUIDATE'): { ok: boolean; msg: string } {
    const res = this.market.resolveMarginCall(posId, action);
    if (!res.ok) return res;
    if (action === 'BORROW') this.achievements.unlock('loan_rescue');
    if (action === 'LIQUIDATE') this.achievements.unlock('let_it_burn');
    if (res.notices.length > 0) this.applyMarketNotices(res.notices);

    if (this.market.pendingMarginCalls.length === 0 && this.phase === 'MARGIN_CALL') {
      if (this.market.isBankrupt()) {
        this.phase = 'GAME_OVER';
      } else {
        this.phase = this.returnPhaseAfterMarginCall;
      }
    }
    return { ok: true, msg: res.msg };
  }

  // === 猫头鹰酒馆：女记者克拉拉高危对赌委托 ===

  public acceptClaraQuest(stockId: StockId = this.selectedStockId): { ok: boolean; msg: string } {
    if (this.activePaparazzi && this.activePaparazzi.status === 'PENDING') {
      return { ok: false, msg: '你已经接了一份对赌委托，快下本完成它吧！' };
    }
    const st = this.market.stocks[stockId];
    if (!st || !st.unlocked) return { ok: false, msg: '目标股票尚未上市' };
    const cost = this.claraQuestCost;
    if (this.market.cash < cost) {
      return { ok: false, msg: `金币不足，签约需要 ${formatCnCoins(cost)}` };
    }
    this.market.cash = +(this.market.cash - cost).toFixed(2);

    const roll = this.paparazziRollIdx++ % 3;
    const baseBounty = TIER_CLARA_BOUNTY[this.market.rankTier] ?? 500_000;
    if (roll === 0) {
      this.activePaparazzi = {
        kind: 'NO_HIT_WAVE',
        title: '《无伤清场抓拍》',
        goalText: `下次下本（任意公司）第一波全程不掉血`,
        winText: `目标股顺你心意多波动 6%，奖励 ${formatCnCoins(baseBounty)}`,
        failText: `一旦挨打，目标股反方向波动 5%`,
        stockId,
        winStockPct: 0.06,
        failStockPct: 0.05,
        bounty: baseBounty,
        timer: 0,
        activeTimer: false,
        status: 'PENDING'
      };
    } else if (roll === 1) {
      const b2 = Math.round(baseBounty * 1.25);
      this.activePaparazzi = {
        kind: 'ELITE_HUNT',
        title: '《20秒速斩黑衣保镖》',
        goalText: '下次下本第一波会空降精英保镖，20 秒内击杀他',
        winText: `目标股顺你心意多波动 7%，奖励 ${formatCnCoins(b2)}`,
        failText: '超时让保镖逃跑，目标股反方向波动 5%',
        stockId,
        winStockPct: 0.07,
        failStockPct: 0.05,
        bounty: b2,
        timer: 20,
        activeTimer: false,
        status: 'PENDING'
      };
    } else {
      const b3 = Math.round(baseBounty * 1.4);
      this.activePaparazzi = {
        kind: 'FAST_SHIELD',
        title: '《5秒极速破护盘盾》',
        goalText: '下次下本在公司老板开启护盘金盾后 5 秒内击碎',
        winText: `目标股顺你心意多波动 7%，奖励 ${formatCnCoins(b3)}`,
        failText: '超过 5 秒未击碎，目标股反方向波动 5%',
        stockId,
        winStockPct: 0.07,
        failStockPct: 0.05,
        bounty: b3,
        timer: 5,
        activeTimer: false,
        status: 'PENDING'
      };
    }

    return {
      ok: true,
      msg: `已接克拉拉对赌委托：${this.activePaparazzi.title}，下次下本立刻生效！`
    };
  }

  private settlePaparazziQuest(won: boolean): void {
    const q = this.activePaparazzi;
    if (!q || q.status !== 'PENDING') return;
    q.status = won ? 'COMPLETED' : 'FAILED';
    q.activeTimer = false;
    const st = this.market.stocks[this.raidStockId];
    const dirSign = this.raidIntent === 'DUMP' ? -1 : 1;

    if (won) {
      this.market.cash = +(this.market.cash + q.bounty).toFixed(2);
      this.raidLedger.paparazziReward = +(this.raidLedger.paparazziReward + q.bounty).toFixed(2);
      const delta = dirSign * q.winStockPct;
      this.pushVfx('COIN_SHOWER', this.hero.x, this.hero.z, 0xfacc15, 22);
      this.pushSfx('COIN');
      this.applyMarketNotices(this.market.tick({ [st.id]: delta }, true));
      const headline = `📸 克拉拉独家爆料成功！${st.name}${delta > 0 ? '大涨' : '大跌'}，赚得奖金 ${formatCnCoins(q.bounty)}！`;
      this.market.pushFlashNews(headline, delta >= 0 ? 'UP' : 'DOWN', st.id);
      this.pushFloat(this.hero.x, this.hero.z, `对赌成功！+${formatCnCoins(q.bounty)}`, '#4ade80');
    } else {
      const delta = -dirSign * q.failStockPct;
      this.screenShake = Math.max(this.screenShake, 0.25);
      this.pushSfx('STOCK_PULSE_BAD');
      this.applyMarketNotices(this.market.tick({ [st.id]: delta }, true));
      const headline = `💥 克拉拉对赌翻车！${st.name}反向${delta > 0 ? '拉涨' : '下砸'} ${Math.round(q.failStockPct * 100)}%！`;
      this.market.pushFlashNews(headline, delta >= 0 ? 'UP' : 'DOWN', st.id);
      this.pushFloat(this.hero.x, this.hero.z, `对赌翻车！行情反噬！`, '#f87171');
    }
  }

  // === 随时下本干预（砸盘 / 护盘） ===

  public startRaid(stockId: StockId, intent: RaidIntent): { ok: boolean; msg: string } {
    const st = this.market.stocks[stockId];
    if (!st || !st.unlocked) return { ok: false, msg: '该股票尚未上市' };

    if (st.isFinalCompany) {
      const vs = this.getVictoryStatus();
      if (!vs.readyForFinalBoss && !this.endlessMode) {
        const lacks: string[] = [];
        if (!vs.equityOk) lacks.push(`总资产需达 ${formatCnCoins(VICTORY_EQUITY_TARGET)}`);
        if (!vs.loanOk) lacks.push('需先还清所有救命贷');
        return { ok: false, msg: `终局挑战未满足条件：${lacks.join('，')}` };
      }
    } else if (this.raidsLeftToday <= 0) {
      return { ok: false, msg: '今天的下本干预次数已用完，收盘进入下一天即可恢复！' };
    }

    if (!st.isFinalCompany) {
      this.raidsLeftToday -= 1;
    }

    this.raidStockId = stockId;
    this.raidIntent = intent;
    this.raidStageTheme = st.stageTheme;
    this.raidWave = 1;
    this.raidHitTakenWave1 = false;
    this.raidStartPrice = st.price;
    this.raidLedger = {
      cashBeforeRaid: this.market.cash,
      combatDrops: 0,
      bounty: 0,
      paparazziReward: 0,
      medicalFee: 0
    };
    this.hitstopTimer = 0;
    this.heroHitStockCd = 0;
    this.lastRaidDefeat = null;
    this.lastRaidHarvest = null;
    this.activeBoons.clear();
    this.boonRerollsLeft = 1;

    this.hero.maxShield = 100;
    this.hero.hp = this.hero.maxHp;
    this.hero.shield = this.hero.maxShield;
    this.hero.dashCharges = 2;
    this.hero.dashCritReady = false;
    this.hero.skillCd = 0;

    if (this.currentWeaponStats.isLimitFrenzy) {
      this.achievements.unlock('limit_frenzy');
    }

    this.enterRaidWave(1);
    return {
      ok: true,
      msg: `进入【${st.name}】副本：${intent === 'DUMP' ? '砸盘行动（打跌股价）' : '护盘行动（拉涨股价）'}`
    };
  }

  public enterRaidWave(wave: 1 | 2): void {
    this.raidWave = wave;
    this.roomTimer = 0;
    this.raidMarketTickAccum = 0;
    this.enemies = [];
    this.projectiles = [];
    this.props = [];
    this.telegraphs = [];
    this.hazards = [];
    this.hero.x = 0;
    this.hero.z = 4.6;
    this.phase = 'RAID_COMBAT';

    const st = this.market.stocks[this.raidStockId];
    const tier = st.unlockTier;
    const enterColors: Record<StageTheme, number> = { MINE: 0xf97316, SWAMP: 0xa855f7, VAULT: 0xfacc15, HQ: 0x38bdf8 };
    this.pushVfx('ROOM_ENTER', 0, 0, enterColors[this.raidStageTheme], 18);

    if (wave === 1) {
      if (this.raidIntent === 'DUMP') {
        this.props.push(
          {
            id: this.nextEntityId++,
            kind: 'CART',
            label: `${st.name}运货车（砸碎打跌股价）`,
            friendly: false,
            x: -4.6,
            z: -0.6,
            radius: 0.95,
            hp: 90 + tier * 35,
            maxHp: 90 + tier * 35,
            alive: true
          },
          {
            id: this.nextEntityId++,
            kind: tier >= 3 ? 'VAULT_SAFE' : 'BARREL',
            label: `${st.name}资产库（砸碎打跌股价）`,
            friendly: false,
            x: 4.6,
            z: -0.8,
            radius: 0.85,
            hp: 80 + tier * 35,
            maxHp: 80 + tier * 35,
            alive: true
          }
        );
        this.pushFloat(0, -1.8, `砸碎设施与敌人，把【${st.name}】股价打下去！`, '#f87171');
      } else {
        this.props.push({
          id: this.nextEntityId++,
          kind: 'CART',
          label: `${st.name}核心资产车（保护它拉涨股价）`,
          friendly: true,
          x: 0,
          z: 0.6,
          radius: 1.05,
          hp: 260 + tier * 50,
          maxHp: 260 + tier * 50,
          alive: true
        });
        this.pushFloat(0, -1.8, `保护资产车并清光捣乱怪，拉涨【${st.name}】！`, '#4ade80');
      }

      // 按股票所属段位生成适量且有爽感的首波敌人
      if (tier === 1) {
        this.spawnEnemy('SLIME', -5.2, -3.2, tier);
        this.spawnEnemy('SLIME', 5.2, -3.2, tier);
        this.spawnEnemy('MINER', -2.4, -4.0, tier);
        this.spawnEnemy('MINER', 2.4, -4.0, tier);
      } else if (tier === 2) {
        this.spawnEnemy('ZOMBIE', -5.0, -3.0, tier);
        this.spawnEnemy('ZOMBIE', 5.0, -3.0, tier);
        this.spawnEnemy('SKELETON', -2.5, -4.2, tier);
        this.spawnEnemy('HEALER_ACOLYTE', 0, -4.5, tier);
        this.spawnEnemy('SKELETON', 2.5, -4.2, tier);
      } else if (tier === 3) {
        this.spawnEnemy('GOLD_GOLEM', -3.6, -2.8, tier);
        this.spawnEnemy('GOLD_GOLEM', 3.6, -2.8, tier);
        this.spawnEnemy('VAULT_GUNNER', -6.0, -4.2, tier);
        this.spawnEnemy('VAULT_GUNNER', 6.0, -4.2, tier);
        this.spawnEnemy('SHADOW_ASSASSIN', 0, -4.0, tier);
      } else {
        this.spawnEnemy('MARKET_GUARD', -3.2, -3.2, tier);
        this.spawnEnemy('VAULT_GUNNER', 5.4, -4.0, tier);
        this.spawnEnemy('SHADOW_ASSASSIN', -5.4, -3.8, tier);
        this.spawnEnemy('HEALER_ACOLYTE', 0, -4.6, tier);
        this.spawnEnemy('GOLD_GOLEM', 3.0, -2.6, tier);
      }

      // 克拉拉对赌《20秒速斩黑衣保镖》
      if (this.activePaparazzi && this.activePaparazzi.status === 'PENDING' && this.activePaparazzi.kind === 'ELITE_HUNT') {
        const eliteId = this.nextEntityId++;
        this.activePaparazzi.eliteEnemyId = eliteId;
        this.activePaparazzi.timer = 20;
        this.activePaparazzi.activeTimer = true;
        const guardHp = 320 + tier * 110;
        this.enemies.push({
          id: eliteId,
          kind: 'MARKET_GUARD',
          x: 0,
          z: -2.4,
          vx: 0,
          vz: 0,
          radius: 1.12,
          hp: guardHp,
          maxHp: guardHp,
          stunTimer: 0,
          attackCd: 1.4,
          hitFlash: 0
        });
        this.pushFloat(0, -2.4, '📸 对赌目标保镖现身！20 秒内斩杀！', '#fde047');
      }
      return;
    }

    // 第 2 波：砸盘迎战本公司老板，护盘迎战「恶意空头猎手头目 · 暗影秃鹫」（终局固定董事长）
    const hpByTier = [0, 1400, 2100, 3000, 4200];
    const shieldByTier = [0, 360, 520, 720, 960];
    const isShortHunter = !st.isFinalCompany && this.raidIntent === 'PUMP';
    const bossKind: BossKind = isShortHunter ? 'BOSS_SHORT_HUNTER' : st.bossKind;
    const bossHp = st.isFinalCompany ? 5200 : isShortHunter ? Math.round(hpByTier[tier] * 0.92) : hpByTier[tier];
    const shieldMax = st.isFinalCompany ? 1100 : shieldByTier[tier];
    const bossName = this.getActiveBossDisplayName();

    this.enemies.push({
      id: this.nextEntityId++,
      kind: bossKind,
      x: 0,
      z: -2.8,
      vx: 0,
      vz: 0,
      radius: st.isFinalCompany ? 1.65 : isShortHunter ? 1.38 : 1.5,
      hp: bossHp,
      maxHp: bossHp,
      stunTimer: 0,
      attackCd: 1.2,
      hitFlash: 0,
      bossState: 'IDLE',
      bossStateTimer: 1.0,
      bossSkillIdx: 0,
      phase2Triggered: false,
      phase3Triggered: false,
      goldShieldHp: 0,
      goldShieldMax: shieldMax,
      goldShieldTimer: 0,
      pumpTickAccum: 0,
      bossLastHpMilestone: 10
    });
    this.pushFloat(
      0,
      -2.8,
      isShortHunter ? `🕶️ 恶意空头现身：${bossName}！` : `老板登场：${bossName}！`,
      isShortHunter ? '#c084fc' : '#fde047'
    );
  }

  private spawnEnemy(
    kind: Exclude<EnemyKind, BossKind>,
    x: number,
    z: number,
    tier: number
  ): void {
    const scale = 1 + (tier - 1) * 0.25;
    const baseHp: Record<Exclude<EnemyKind, BossKind>, number> = {
      SLIME: 85,
      MINER: 130,
      ZOMBIE: 110,
      SKELETON: 155,
      HEALER_ACOLYTE: 140,
      VAULT_GUNNER: 175,
      GOLD_GOLEM: 260,
      SHADOW_ASSASSIN: 165,
      MARKET_GUARD: 360
    };
    const radMap: Record<Exclude<EnemyKind, BossKind>, number> = {
      SLIME: 0.65,
      MINER: 0.78,
      ZOMBIE: 0.72,
      SKELETON: 0.76,
      HEALER_ACOLYTE: 0.75,
      VAULT_GUNNER: 0.8,
      GOLD_GOLEM: 0.95,
      SHADOW_ASSASSIN: 0.72,
      MARKET_GUARD: 1.08
    };
    const hp = Math.round(baseHp[kind] * scale);
    this.enemies.push({
      id: this.nextEntityId++,
      kind,
      x: Math.max(-this.halfW + 1, Math.min(this.halfW - 1, x)),
      z: Math.max(-this.halfH + 1, Math.min(this.halfH - 1, z)),
      vx: 0,
      vz: 0,
      radius: radMap[kind],
      hp,
      maxHp: hp,
      stunTimer: 0,
      attackCd: 1.0 + Math.random() * 0.7,
      hitFlash: 0,
      healTickAccum: 0
    });
  }

  public pickRaidBoon(boonId: string): void {
    this.activeBoons.add(boonId);
    if (boonId === 'b_big_shield') {
      this.hero.maxShield += 50;
      this.hero.shield = this.hero.maxShield;
    } else if (boonId === 'b_heal_pack') {
      this.hero.hp = Math.min(this.hero.maxHp, this.hero.hp + 90);
      this.hero.shield = Math.min(this.hero.maxShield, this.hero.shield + 40);
    }
    this.enterRaidWave(2);
  }

  public rerollRaidBoons(): { ok: boolean; msg: string } {
    if (this.boonRerollsLeft <= 0) return { ok: false, msg: '本次换牌机会已用完' };
    const cost = this.boonRerollCost;
    if (this.market.cash < cost) return { ok: false, msg: `金币不足（换牌需要 ${formatCnCoins(cost)}）` };
    this.market.cash = +(this.market.cash - cost).toFixed(2);
    this.boonRerollsLeft -= 1;
    return { ok: true, msg: '已更换 3 张新的强化卡！' };
  }

  public resolveRaidBossChoice(action: 'DUMP' | 'PUMP'): void {
    const st = this.market.stocks[this.raidStockId];
    const extra = this.activeBoons.has('b_market_punch') ? 0.03 : 0;
    const move = action === 'DUMP' ? -(0.05 + extra) : 0.05 + extra;
    const bounty = getRaidBountyByTier(st.unlockTier);
    this.market.cash = +(this.market.cash + bounty).toFixed(2);
    this.raidLedger.bounty = +(this.raidLedger.bounty + bounty).toFixed(2);
    this.market.stats.raidsCompleted += 1;

    const headline =
      action === 'DUMP'
        ? `📉 你亲手曝光【${st.name}】黑料，股价当场重挫，另获行动补贴 ${formatCnCoins(bounty)}！`
        : `📈 你接管并力挺【${st.name}】资产，股价强劲拉升，另获行动补贴 ${formatCnCoins(bounty)}！`;
    this.market.pushFlashNews(headline, action === 'DUMP' ? 'DOWN' : 'UP', st.id);
    this.applyMarketNotices(this.market.tick({ [st.id]: move }, true));

    const isLimitHit = action === 'DUMP' ? this.market.isLimitDown(st.id) : this.market.isLimitUp(st.id);
    this.pushSfx(isLimitHit ? 'LIMIT_ALARM' : 'COIN');

    this.lastRaidHarvest = {
      stockId: st.id,
      stockName: st.name,
      stockIcon: st.icon,
      entryIntent: this.raidIntent,
      action,
      bossDisplayName: this.getActiveBossDisplayName(),
      startPrice: this.raidStartPrice || st.prevClose,
      endPrice: st.price,
      bounty,
      isLimitHit,
      limitBonusRate: isLimitHit ? 0.2 : 0,
      ledger: { ...this.raidLedger }
    };

    if (this.phase !== 'MARGIN_CALL') {
      this.phase = 'RAID_HARVEST';
    } else {
      this.returnPhaseAfterMarginCall = 'RAID_HARVEST';
    }
  }

  public finishCurrentDay(): void {
    this.phase = 'DAY_SUMMARY';
  }

  public startNextDay(): MarketNotice[] {
    // 检查硬扛过夜毒舌成就
    for (const pos of this.market.positions) {
      const st = this.market.stocks[pos.stockId];
      if (!st) continue;
      if (getPositionPnL(pos, st.price) / Math.max(1, pos.margin) <= -0.4) {
        this.achievements.unlock('diamond_hands');
        break;
      }
    }

    if (this.market.isBankrupt()) {
      this.phase = 'GAME_OVER';
      return [];
    }

    const notices = this.market.startNewTradingDay();
    this.raidsLeftToday = this.maxRaidsPerDay;
    this.activePaparazzi = null;
    this.hallTickAccum = 0;
    this.applyMarketNotices(notices);
    if (this.phase !== 'MARGIN_CALL') {
      this.phase = 'TRADING_HALL';
    }
    return notices;
  }

  public continueEndlessMode(): void {
    this.endlessMode = true;
    this.phase = 'TRADING_HALL';
  }

  // === 自动锁敌（元气骑士同款：优先瞄准最近敌人或砸盘红圈设施） ===

  public findAutoAimTarget(): { x: number; z: number } | null {
    let best: { x: number; z: number } | null = null;
    let bestDist = 14.5;

    for (const e of this.enemies) {
      if (e.hp <= 0) continue;
      const d = Math.hypot(e.x - this.hero.x, e.z - this.hero.z);
      if (d < bestDist) {
        bestDist = d;
        best = { x: e.x, z: e.z };
      }
    }

    for (const prop of this.props) {
      if (!prop.alive || prop.friendly) continue;
      const d = Math.hypot(prop.x - this.hero.x, prop.z - this.hero.z);
      if (d < bestDist) {
        bestDist = d;
        best = { x: prop.x, z: prop.z };
      }
    }

    return best;
  }

  public performAutoRightSkill(): void {
    if (this.phase !== 'RAID_COMBAT' || this.hero.skillCd > 0) return;
    const target = this.findAutoAimTarget();
    if (target) {
      this.hero.aimAngle = Math.atan2(target.z - this.hero.z, target.x - this.hero.x);
      if (Math.abs(Math.cos(this.hero.aimAngle)) > 0.12) {
        this.heroFacing = Math.cos(this.hero.aimAngle) >= 0 ? 1 : -1;
      }
      this.performRightSkill(target.x, target.z);
    } else {
      const tx = this.hero.x + Math.cos(this.hero.aimAngle) * 4.2;
      const tz = this.hero.z + Math.sin(this.hero.aimAngle) * 4.2;
      this.performRightSkill(tx, tz);
    }
  }

  public confirmRaidDefeatReturn(): void {
    this.hero.hp = this.hero.maxHp;
    this.hero.shield = this.hero.maxShield;
    this.lastRaidDefeat = null;
    this.phase = this.market.isBankrupt() ? 'GAME_OVER' : 'TRADING_HALL';
  }

  // === 动作输入与技能 ===

  public triggerDash(moveX: number, moveZ: number): void {
    if (this.phase !== 'RAID_COMBAT') return;
    if (this.hero.dashCharges <= 0 || this.hero.dashActiveTimer > 0) return;
    this.hero.dashCharges -= 1;
    this.hero.dashActiveTimer = 0.18;
    this.hero.invulnTimer = 0.3;
    const len = Math.hypot(moveX, moveZ);
    const dx = len > 0.01 ? moveX / len : Math.cos(this.hero.aimAngle);
    const dz = len > 0.01 ? moveZ / len : Math.sin(this.hero.aimAngle);
    this.hero.vx = dx * 18.5;
    this.hero.vz = dz * 18.5;
    this.pushVfx('DASH_DUST', this.hero.x, this.hero.z, 0xe2e8f0, 8);
    this.pushSfx('DASH');
    if (this.activeBoons.has('b_dash_crit')) {
      this.hero.dashCritReady = true;
    }
  }

  public performPrimaryAttack(aimWorldX?: number, aimWorldZ?: number): void {
    if (this.phase !== 'RAID_COMBAT' || this.hero.attackCd > 0) return;
    const w = this.currentWeapon;
    const stats = this.currentWeaponStats;
    const speedMult = this.activeBoons.has('b_haste') ? 1.3 : 1.0;

    let dmg = stats.finalDamage;
    if (this.activeBoons.has('b_crit_edge')) dmg = Math.round(dmg * 1.28);
    if (this.hero.dashCritReady) {
      this.hero.dashCritReady = false;
      dmg = Math.round(dmg * 1.65);
    }

    const dirX = Math.cos(this.hero.aimAngle);
    const dirZ = Math.sin(this.hero.aimAngle);

    if (w.kind === 'SWORD') {
      this.hero.attackCd = 0.44 / speedMult;
      this.hero.swingVisualTimer = 0.22;
      this.hero.swingCombo = (this.hero.swingCombo + 1) % 3;
      this.pushSfx('ATTACK_SWORD');
      const reach = 2.55 * stats.visualScale;
      this.hitMeleeCone(reach, stats.isLimitFrenzy ? -0.15 : 0.2, Math.round(dmg * (this.hero.swingCombo === 2 ? 1.3 : 1.0)), true, 5.2);
      if (stats.isLimitFrenzy) {
        this.projectiles.push({
          id: this.nextEntityId++,
          fromHero: true,
          kind: 'SLASH_WAVE',
          x: this.hero.x + dirX * 1.0,
          z: this.hero.z + dirZ * 1.0,
          vx: dirX * 14.5,
          vz: dirZ * 14.5,
          radius: 2.2,
          damage: Math.round(dmg * 0.85),
          ttl: 0.95,
          maxTtl: 0.95,
          pierce: true
        });
      }
    } else if (w.kind === 'DAGGER') {
      this.hero.attackCd = 0.18 / speedMult;
      this.hero.swingVisualTimer = 0.12;
      this.hero.swingCombo = (this.hero.swingCombo + 1) % 4;
      this.pushSfx('ATTACK_DAGGER');
      this.hitMeleeCone(2.2 * stats.visualScale, 0.25, dmg, false, 3.0);
    } else if (w.kind === 'STAFF') {
      this.hero.attackCd = 0.42 / speedMult;
      this.pushSfx('ATTACK_STAFF');
      const tx = Math.max(-this.halfW + 1, Math.min(this.halfW - 1, aimWorldX ?? this.hero.x + dirX * 4.5));
      const tz = Math.max(-this.halfH + 1, Math.min(this.halfH - 1, aimWorldZ ?? this.hero.z + dirZ * 4.5));
      this.projectiles.push({
        id: this.nextEntityId++,
        fromHero: true,
        kind: 'HOLY_PILLAR',
        x: tx,
        z: tz,
        vx: 0,
        vz: 0,
        radius: stats.isLimitFrenzy ? 2.4 : 1.85,
        damage: dmg,
        ttl: 0.22,
        maxTtl: 0.22,
        pierce: true
      });
    } else {
      // GUN 地精火枪
      this.hero.attackCd = 0.32 / speedMult;
      this.hero.swingVisualTimer = 0.14;
      this.pushSfx('ATTACK_GUN');
      const count = stats.isLimitFrenzy ? 2 : 1;
      for (let i = 0; i < count; i++) {
        const spread = count > 1 ? (i - 0.5) * 0.2 : (Math.random() - 0.5) * 0.06;
        const ang = this.hero.aimAngle + spread;
        this.projectiles.push({
          id: this.nextEntityId++,
          fromHero: true,
          kind: 'GRENADE',
          x: this.hero.x + Math.cos(ang) * 0.8,
          z: this.hero.z + Math.sin(ang) * 0.8,
          vx: Math.cos(ang) * 13.5,
          vz: Math.sin(ang) * 13.5,
          radius: stats.isLimitFrenzy ? 1.85 : 1.45,
          damage: dmg,
          ttl: 0.85,
          maxTtl: 0.85,
          pierce: false
        });
      }
    }
  }

  public performRightSkill(targetX: number, targetZ: number): void {
    if (this.phase !== 'RAID_COMBAT' || this.hero.skillCd > 0) return;
    const w = this.currentWeapon;
    const stats = this.currentWeaponStats;
    const dmg = stats.finalDamage;
    const tx = Math.max(-this.halfW + 1, Math.min(this.halfW - 1, targetX));
    const tz = Math.max(-this.halfH + 1, Math.min(this.halfH - 1, targetZ));

    if (w.kind === 'SWORD') {
      this.hero.skillCd = 5.0;
      this.hero.skillMaxCd = 5.0;
      this.projectiles.push({
        id: this.nextEntityId++,
        fromHero: true,
        kind: 'ANVIL_DROP',
        x: tx,
        z: tz,
        vx: 0,
        vz: 0,
        radius: 2.8,
        damage: Math.round(dmg * 2.2),
        ttl: 0.3,
        maxTtl: 0.3,
        pierce: true
      });
      this.pushFloat(tx, tz, '⚒️ 重锤天降！', '#fbbf24');
    } else if (w.kind === 'DAGGER') {
      const target = this.enemies[0];
      if (!target) return;
      this.hero.skillCd = 4.2;
      this.hero.skillMaxCd = 4.2;
      const ang = Math.atan2(target.z - this.hero.z, target.x - this.hero.x);
      this.hero.x = Math.max(-this.halfW + 1, Math.min(this.halfW - 1, target.x + Math.cos(ang) * 1.4));
      this.hero.z = Math.max(-this.halfH + 1, Math.min(this.halfH - 1, target.z + Math.sin(ang) * 1.4));
      this.hero.invulnTimer = 0.38;
      const hadShield = !!(target.goldShieldHp && target.goldShieldHp > 0);
      this.damageEnemy(target, Math.round(dmg * 2.5), true, Math.cos(ang), Math.sin(ang));
      if (target.hp <= 0 || (hadShield && (!target.goldShieldHp || target.goldShieldHp <= 0))) {
        this.hero.skillCd = 0;
        this.pushFloat(this.hero.x, this.hero.z, '🗡️ 背刺斩杀，冷却已刷新！', '#c084fc');
      } else {
        this.pushFloat(this.hero.x, this.hero.z, '🗡️ 暗影背刺！', '#c084fc');
      }
    } else if (w.kind === 'STAFF') {
      this.hero.skillCd = 5.5;
      this.hero.skillMaxCd = 5.5;
      this.hero.shield = Math.min(this.hero.maxShield, this.hero.shield + 40);
      for (let i = 0; i < 3; i++) {
        const rx = tx + (i - 1) * 1.6;
        const rz = tz + (i % 2 === 0 ? 0.7 : -0.7);
        this.projectiles.push({
          id: this.nextEntityId++,
          fromHero: true,
          kind: 'HOLY_PILLAR',
          x: rx,
          z: rz,
          vx: 0,
          vz: 0,
          radius: 2.2,
          damage: Math.round(dmg * 1.5),
          ttl: 0.3,
          maxTtl: 0.3,
          pierce: true
        });
      }
      this.pushFloat(tx, tz, '🪄 圣光轰炸 +40 护盾！', '#fde047');
    } else {
      this.hero.skillCd = 5.5;
      this.hero.skillMaxCd = 5.5;
      for (let i = -3; i <= 3; i++) {
        const ang = this.hero.aimAngle + i * 0.16;
        this.projectiles.push({
          id: this.nextEntityId++,
          fromHero: true,
          kind: 'GRENADE',
          x: this.hero.x,
          z: this.hero.z,
          vx: Math.cos(ang) * 13.5,
          vz: Math.sin(ang) * 13.5,
          radius: 1.5,
          damage: Math.round(dmg * 0.9),
          ttl: 0.75,
          maxTtl: 0.75,
          pierce: false
        });
      }
      this.hero.vx = -Math.cos(this.hero.aimAngle) * 14;
      this.hero.vz = -Math.sin(this.hero.aimAngle) * 14;
      this.hero.invulnTimer = 0.25;
      this.pushFloat(this.hero.x, this.hero.z, '💥 全弹齐射后跳！', '#fb923c');
    }

    if (this.hero.skillCd > 0 && this.activeBoons.has('b_skill_fast')) {
      this.hero.skillCd = +(this.hero.skillCd * 0.7).toFixed(2);
      this.hero.skillMaxCd = +(this.hero.skillMaxCd * 0.7).toFixed(2);
    }
  }

  private hitMeleeCone(reach: number, minCos: number, damage: number, heavyShieldBreak: boolean, knockback = 4.5): void {
    const dirX = Math.cos(this.hero.aimAngle);
    const dirZ = Math.sin(this.hero.aimAngle);
    for (const e of this.enemies) {
      const dx = e.x - this.hero.x;
      const dz = e.z - this.hero.z;
      const dist = Math.hypot(dx, dz);
      if (dist <= reach + e.radius) {
        const cos = dist < 0.01 ? 1 : (dx * dirX + dz * dirZ) / dist;
        if (cos >= minCos) this.damageEnemy(e, damage, heavyShieldBreak, dx, dz, knockback);
      }
    }
    for (const prop of this.props) {
      if (!prop.alive || prop.friendly) continue;
      const dx = prop.x - this.hero.x;
      const dz = prop.z - this.hero.z;
      const dist = Math.hypot(dx, dz);
      if (dist <= reach + prop.radius) {
        const cos = dist < 0.01 ? 1 : (dx * dirX + dz * dirZ) / dist;
        if (cos >= minCos) this.damageProp(prop, damage);
      }
    }
  }

  private dealRadialDamage(cx: number, cz: number, radius: number, damage: number, heavyShieldBreak: boolean): void {
    for (const e of this.enemies) {
      if (Math.hypot(e.x - cx, e.z - cz) <= radius + e.radius) {
        this.damageEnemy(e, damage, heavyShieldBreak, e.x - cx, e.z - cz);
      }
    }
    for (const prop of this.props) {
      if (!prop.alive || prop.friendly) continue;
      if (Math.hypot(prop.x - cx, prop.z - cz) <= radius + prop.radius) this.damageProp(prop, damage);
    }
  }

  private damageProp(prop: RoomPropEntity, dmg: number): void {
    prop.hp -= dmg;
    if (prop.hp > 0 || !prop.alive) return;
    prop.alive = false;
    this.screenShake = 0.24;
    const st = this.market.stocks[this.raidStockId];
    const extra = this.activeBoons.has('b_market_punch') ? 0.03 : 0;

    if (prop.friendly) {
      this.pushVfx('PROP_SMASH', prop.x, prop.z, 0xef4444, 14);
      this.pushSfx('STOCK_PULSE_BAD');
      this.applyMarketNotices(this.market.tick({ [st.id]: -0.03 }, true));
      this.pushFloat(prop.x, prop.z, `资产车被毁！【${st.name}】下跌 3%！`, '#f87171');
    } else {
      const scale = TIER_REWARD_SCALE[st.unlockTier] ?? 1;
      const bounty = 20_000 * scale;
      this.market.cash = +(this.market.cash + bounty).toFixed(2);
      this.raidLedger.combatDrops = +(this.raidLedger.combatDrops + bounty).toFixed(2);
      const drop = -(0.035 + extra);
      this.pushVfx('PROP_SMASH', prop.x, prop.z, 0xfacc15, 14);
      this.pushVfx('COIN_SHOWER', prop.x, prop.z, 0xfde047, 16);
      this.pushSfx('STOCK_PULSE_GOOD');
      this.applyMarketNotices(this.market.tick({ [st.id]: drop }, true));
      this.pushFloat(prop.x, prop.z, `💥 砸毁设施！${st.name}大跌 ${+(Math.abs(drop) * 100).toFixed(1)}% · +${formatCnCoins(bounty)}`, '#4ade80');
      if (prop.kind === 'BARREL') {
        this.pushVfx('EXPLOSION', prop.x, prop.z, 0xf97316, 22, 3.0);
        this.dealRadialDamage(prop.x, prop.z, 3.2, 95, true);
      }
    }
  }

  public damageEnemy(e: EnemyEntity, rawDmg: number, heavyShieldBreak: boolean, kx: number, kz: number, knock = 4.5): void {
    let dmg = Math.round(rawDmg);
    if (this.activeBoons.has('b_execute') && e.hp <= e.maxHp * 0.5) {
      dmg = Math.round(dmg * 1.35);
    }
    e.hitFlash = 0.12;
    if (this.activeBoons.has('b_leech_shield')) {
      this.hero.shield = Math.min(this.hero.maxShield, this.hero.shield + 4);
    }

    if (e.goldShieldHp && e.goldShieldHp > 0) {
      const shieldMult = (heavyShieldBreak ? 1.55 : 1.0) * (this.activeBoons.has('b_shield_break') ? 2.0 : 1.0);
      const sDmg = Math.round(dmg * shieldMult);
      e.goldShieldHp -= sDmg;
      this.pushSfx('HIT');
      this.pushFloat(e.x, e.z, `破盾 -${sDmg}`, '#fde047');
      if (e.goldShieldHp <= 0) {
        e.goldShieldHp = 0;
        e.goldShieldTimer = 0;
        e.stunTimer = 4.2;
        this.screenShake = 0.38;
        this.hitstopTimer = Math.max(this.hitstopTimer, 0.055);
        const st = this.market.stocks[this.raidStockId];
        const extra = this.activeBoons.has('b_market_punch') ? 0.03 : 0;
        const delta = this.raidIntent === 'DUMP' ? -(0.055 + extra) : 0.055 + extra;
        this.applyMarketNotices(this.market.tick({ [st.id]: delta }, true));
        this.pushVfx('SHIELD_BREAK', e.x, e.z, 0xfacc15, 28, 2.8);
        this.pushVfx('COIN_SHOWER', e.x, e.z, 0xfacc15, 20);
        this.pushSfx('SHIELD_BREAK');
        const shieldTitle = e.kind === 'BOSS_SHORT_HUNTER' ? '做空阵击碎！暴力逼空' : '护盘盾击碎！';
        this.pushFloat(
          e.x,
          e.z,
          `💥 ${shieldTitle}${st.name}${delta < 0 ? '猛跌' : '猛涨'} ${+(Math.abs(delta) * 100).toFixed(1)}%！`,
          '#4ade80'
        );

        if (
          this.activePaparazzi &&
          this.activePaparazzi.status === 'PENDING' &&
          this.activePaparazzi.kind === 'FAST_SHIELD' &&
          this.activePaparazzi.timer > 0
        ) {
          this.settlePaparazziQuest(true);
        }
      }
      return;
    }

    e.hp -= dmg;
    const isBoss = isBossKind(e.kind);
    const kLen = Math.hypot(kx, kz) || 1;
    if (!isBoss) {
      e.vx += (kx / kLen) * knock;
      e.vz += (kz / kLen) * knock;
    }
    const isBigCrit = dmg >= 90;
    if (isBigCrit) {
      this.hitstopTimer = Math.max(this.hitstopTimer, 0.025);
      this.pushSfx('CRIT');
    } else {
      this.pushSfx('HIT');
    }
    this.pushVfx(dmg >= 65 ? 'CRIT_SPARK' : 'HIT_SPARK', e.x, e.z, dmg >= 65 ? 0xfde047 : 0xf8fafc, dmg >= 65 ? 10 : 5);
    this.pushFloat(e.x, e.z, `-${dmg}`, '#ffffff');

    // 第 2 波首领实时股海拔河：每掉 10% 血量立即顺势脉冲推动目标股价 ±0.8%
    if (isBoss && e.hp > 0 && this.phase === 'RAID_COMBAT') {
      const prevMilestone = e.bossLastHpMilestone ?? 10;
      const curMilestone = Math.max(1, Math.ceil((e.hp / Math.max(1, e.maxHp)) * 10));
      if (curMilestone < prevMilestone) {
        const crossed = prevMilestone - curMilestone;
        e.bossLastHpMilestone = curMilestone;
        const st = this.market.stocks[this.raidStockId];
        const pulse = (this.raidIntent === 'DUMP' ? -0.008 : 0.008) * crossed;
        this.applyMarketNotices(this.market.tick({ [st.id]: pulse }, true));
        this.pushSfx('STOCK_PULSE_GOOD');
        const pctTxt = +(Math.abs(pulse) * 100).toFixed(1);
        this.pushFloat(
          e.x,
          e.z - 0.9,
          pulse < 0 ? `📉 压制成功！${st.name} -${pctTxt}%` : `📈 逼空发力！${st.name} +${pctTxt}%`,
          pulse < 0 ? '#fca5a5' : '#86efac'
        );
      }
    }

    if (e.hp <= 0) this.onEnemyKilled(e);
  }

  private onEnemyKilled(e: EnemyEntity): void {
    const isBoss = isBossKind(e.kind);
    const tier = this.market.stocks[this.raidStockId].unlockTier;
    const scale = TIER_REWARD_SCALE[tier] ?? 1;
    const bounty = (isBoss ? 35_000 : 5_000) * scale;
    this.market.cash = +(this.market.cash + bounty).toFixed(2);
    this.raidLedger.combatDrops = +(this.raidLedger.combatDrops + bounty).toFixed(2);
    this.pushVfx('COIN_SHOWER', e.x, e.z, 0xfacc15, isBoss ? 30 : 8);
    this.pushSfx('COIN');

    if (this.activeBoons.has('b_death_boom')) {
      this.pushVfx('EXPLOSION', e.x, e.z, 0xf97316, 14, 2.4);
      for (const other of this.enemies) {
        if (other.id !== e.id && other.hp > 0 && Math.hypot(other.x - e.x, other.z - e.z) <= 2.4 + other.radius) {
          other.hp -= 65;
          this.pushFloat(other.x, other.z, '💥 -65', '#fb923c');
        }
      }
    }

    if (
      this.activePaparazzi &&
      this.activePaparazzi.status === 'PENDING' &&
      this.activePaparazzi.kind === 'ELITE_HUNT' &&
      this.activePaparazzi.eliteEnemyId === e.id
    ) {
      this.settlePaparazziQuest(true);
    }
  }

  public damageHero(dmg: number): void {
    if (this.hero.invulnTimer > 0) return;
    this.hero.invulnTimer = 0.45;
    this.screenShake = 0.2;

    if (this.raidWave === 1) {
      this.raidHitTakenWave1 = true;
      if (this.activePaparazzi && this.activePaparazzi.status === 'PENDING' && this.activePaparazzi.kind === 'NO_HIT_WAVE') {
        this.settlePaparazziQuest(false);
      }
    }

    let rem = dmg;
    if (this.hero.shield > 0) {
      const absorbed = Math.min(this.hero.shield, rem);
      this.hero.shield -= absorbed;
      rem -= absorbed;
    }
    this.hero.hp = Math.max(0, this.hero.hp - rem);
    this.pushFloat(this.hero.x, this.hero.z, `-${Math.round(dmg)}`, '#f87171');

    // 第 2 波首领战中吃重击：首领趁势逆推股价 0.8%，让走位躲技能真金白银护浮盈
    if (
      this.hero.hp > 0 &&
      this.phase === 'RAID_COMBAT' &&
      this.raidWave === 2 &&
      dmg >= 20 &&
      this.heroHitStockCd <= 0 &&
      this.enemies.some((en) => en.hp > 0 && isBossKind(en.kind))
    ) {
      this.heroHitStockCd = 1.6;
      const st = this.market.stocks[this.raidStockId];
      const adverse = this.raidIntent === 'DUMP' ? 0.008 : -0.008;
      this.pushSfx('STOCK_PULSE_BAD');
      this.applyMarketNotices(this.market.tick({ [st.id]: adverse }, true));
      this.pushFloat(this.hero.x, this.hero.z - 0.85, `⚠️ 挨重击！行情反噬 0.8%`, '#fb923c');
    }

    if (this.hero.hp <= 0) {
      this.hero.hp = 0;
      this.telegraphs = [];
      this.projectiles = [];
      this.hazards = [];
      const baseFee = TIER_MEDICAL_FEE[this.market.rankTier] ?? 100_000;
      const fee = Math.min(baseFee, Math.floor(this.market.cash));
      this.market.cash = +(this.market.cash - fee).toFixed(2);
      this.raidLedger.medicalFee = fee;
      const st = this.market.stocks[this.raidStockId];
      this.lastRaidDefeat = {
        stockId: st.id,
        stockName: st.name,
        stockIcon: st.icon,
        intent: this.raidIntent,
        wave: this.raidWave,
        bossName: this.getActiveBossDisplayName(),
        startPrice: this.raidStartPrice || st.prevClose,
        endPrice: st.price,
        medicalFee: fee,
        ledger: { ...this.raidLedger }
      };
      this.lastNoticeBanner = `行动失利，已由担架撤离（医药费 ${formatCnCoins(fee)}）`;
      this.pushSfx('DEFEAT');
      this.phase = 'RAID_DEFEAT';
    }
  }

  public applyMarketNotices(notices: MarketNotice[]): void {
    for (const n of notices) {
      this.lastNoticeBanner = n.text;
      if (n.type === 'TP_HIT' && (n.goldDelta ?? 0) > 0) {
        this.achievements.unlock('first_profit');
        this.pushSfx('CLOSE_PROFIT', 0.6);
      } else if (n.type === 'SL_HIT') {
        this.pushSfx('CLOSE_LOSS');
      } else if (n.type === 'RANK_UP') {
        this.achievements.unlock('ipo_tycoon');
        this.pushSfx('VICTORY');
      } else if (n.type === 'LIMIT_UP' || n.type === 'LIMIT_DOWN') {
        this.pushSfx('LIMIT_ALARM');
      } else if (n.type === 'MARGIN_CALL') {
        this.pushSfx('MARGIN_CALL');
      }
      if (this.phase === 'RAID_COMBAT') {
        const col = n.type === 'MARGIN_CALL' ? '#f87171' : n.type === 'TP_HIT' ? '#4ade80' : '#fde047';
        this.pushFloat(this.hero.x, this.hero.z, n.text, col);
      }
    }

    if (this.market.pendingMarginCalls.length > 0 && this.phase !== 'MARGIN_CALL' && this.phase !== 'INTRO') {
      this.returnPhaseAfterMarginCall = this.phase;
      this.phase = 'MARGIN_CALL';
    }
  }

  public update(
    dt: number,
    input: { moveX: number; moveZ: number; aimWorldX: number; aimWorldZ: number; firing: boolean; useMouseAim?: boolean }
  ): void {
    if (this.screenShake > 0) this.screenShake = Math.max(0, this.screenShake - dt * 1.6);

    // === 实时盯盘大厅：按 1倍速 / 2倍速 自动推进走势图 ===
    if (this.phase === 'TRADING_HALL') {
      if (this.marketSpeed > 0 && this.market.pendingMarginCalls.length === 0) {
        this.hallTickAccum += dt * this.marketSpeed;
        if (this.hallTickAccum >= 1.45) {
          this.hallTickAccum -= 1.45;
          const notices = this.market.tick();
          this.applyMarketNotices(notices);
          if (this.phase === 'TRADING_HALL') {
            if (this.market.isBankrupt()) {
              this.phase = 'GAME_OVER';
            } else if (this.market.dayTick >= this.market.maxDayTicks) {
              this.phase = 'DAY_SUMMARY';
            }
          }
        }
      }
      return;
    }

    if (this.phase !== 'RAID_COMBAT') return;

    // 暴击/破盾打击微顿帧（仅短暂停顿战斗模拟，提升打击爽感）
    if (this.hitstopTimer > 0) {
      this.hitstopTimer = Math.max(0, this.hitstopTimer - dt);
      return;
    }

    if (this.heroHitStockCd > 0) this.heroHitStockCd = Math.max(0, this.heroHitStockCd - dt);
    this.roomTimer += dt;
    this.raidMarketTickAccum += dt;
    if (this.raidMarketTickAccum >= 2.8) {
      this.raidMarketTickAccum = 0;
      this.applyMarketNotices(this.market.tick());
      if (this.phase !== 'RAID_COMBAT') return;
    }

    // 克拉拉对赌限时倒计时
    if (this.activePaparazzi && this.activePaparazzi.status === 'PENDING' && this.activePaparazzi.activeTimer) {
      this.activePaparazzi.timer -= dt;
      if (this.activePaparazzi.timer <= 0) {
        if (this.activePaparazzi.kind === 'ELITE_HUNT') {
          this.enemies = this.enemies.filter((e) => e.id !== this.activePaparazzi?.eliteEnemyId);
        }
        this.settlePaparazziQuest(false);
      }
    }

    if (this.hero.attackCd > 0) this.hero.attackCd -= dt;
    if (this.hero.skillCd > 0) this.hero.skillCd = Math.max(0, this.hero.skillCd - dt);
    if (this.hero.swingVisualTimer > 0) this.hero.swingVisualTimer -= dt;
    if (this.hero.invulnTimer > 0) this.hero.invulnTimer -= dt;

    const dashInterval = this.activeBoons.has('b_swift_boots') ? 1.4 : 2.1;
    if (this.hero.dashCharges < 2) {
      this.hero.dashRegenTimer += dt;
      if (this.hero.dashRegenTimer >= dashInterval) {
        this.hero.dashRegenTimer = 0;
        this.hero.dashCharges += 1;
      }
    }

    if (Math.hypot(input.moveX, input.moveZ) > 0.01) {
      this.lastMoveAngle = Math.atan2(input.moveZ, input.moveX);
    }

    let attackTargetX = input.aimWorldX;
    let attackTargetZ = input.aimWorldZ;
    if (input.useMouseAim) {
      this.hero.aimAngle = Math.atan2(input.aimWorldZ - this.hero.z, input.aimWorldX - this.hero.x);
    } else {
      const autoTarget = this.findAutoAimTarget();
      if (autoTarget) {
        this.hero.aimAngle = Math.atan2(autoTarget.z - this.hero.z, autoTarget.x - this.hero.x);
        attackTargetX = autoTarget.x;
        attackTargetZ = autoTarget.z;
      } else {
        this.hero.aimAngle = this.lastMoveAngle;
        attackTargetX = this.hero.x + Math.cos(this.hero.aimAngle) * 4.2;
        attackTargetZ = this.hero.z + Math.sin(this.hero.aimAngle) * 4.2;
      }
    }
    if (Math.abs(Math.cos(this.hero.aimAngle)) > 0.12) {
      this.heroFacing = Math.cos(this.hero.aimAngle) >= 0 ? 1 : -1;
    }

    const prevX = this.hero.x;
    const prevZ = this.hero.z;

    if (this.hero.dashActiveTimer > 0) {
      this.hero.dashActiveTimer -= dt;
      this.hero.x += this.hero.vx * dt;
      this.hero.z += this.hero.vz * dt;
    } else {
      let spd = this.currentWeapon.kind === 'DAGGER' ? 7.8 : 6.9;
      if (this.activeBoons.has('b_swift_boots')) spd *= 1.25;
      const len = Math.hypot(input.moveX, input.moveZ);
      const mx = len > 0.01 ? input.moveX / len : 0;
      const mz = len > 0.01 ? input.moveZ / len : 0;
      this.hero.vx *= 0.82;
      this.hero.vz *= 0.82;
      this.hero.x += (mx * spd + this.hero.vx) * dt;
      this.hero.z += (mz * spd + this.hero.vz) * dt;
    }

    this.hero.x = Math.max(-this.halfW + 0.7, Math.min(this.halfW - 0.7, this.hero.x));
    this.hero.z = Math.max(-this.halfH + 0.7, Math.min(this.halfH - 0.7, this.hero.z));
    this.heroMoveSpeed = dt > 0.0001 ? Math.hypot(this.hero.x - prevX, this.hero.z - prevZ) / dt : 0;

    if (input.firing) {
      this.performPrimaryAttack(attackTargetX, attackTargetZ);
    }

    // 投射物推进
    const nextProjs: ProjectileEntity[] = [];
    for (const p of this.projectiles) {
      p.ttl -= dt;
      p.x += p.vx * dt;
      p.z += p.vz * dt;

      if (p.kind === 'ANVIL_DROP' || p.kind === 'HOLY_PILLAR') {
        if (p.ttl <= 0) {
          this.screenShake = Math.max(this.screenShake, 0.16);
          if (p.kind === 'ANVIL_DROP') {
            this.pushVfx('EXPLOSION', p.x, p.z, 0xfacc15, 20, p.radius);
            for (const e of this.enemies) {
              if (Math.hypot(e.x - p.x, e.z - p.z) <= p.radius + e.radius) e.stunTimer = 1.4;
            }
          } else {
            this.pushVfx('CRIT_SPARK', p.x, p.z, 0xfde047, 16, p.radius);
          }
          this.dealRadialDamage(p.x, p.z, p.radius, p.damage, true);
        } else {
          nextProjs.push(p);
        }
        continue;
      }

      let hit = false;
      if (p.fromHero) {
        for (const e of this.enemies) {
          if (Math.hypot(e.x - p.x, e.z - p.z) <= p.radius * 0.7 + e.radius) {
            if (p.kind === 'GRENADE') {
              this.pushVfx('EXPLOSION', p.x, p.z, 0xfb923c, 12, p.radius * 0.8);
              this.dealRadialDamage(p.x, p.z, p.radius, p.damage, false);
            } else {
              this.damageEnemy(e, p.damage, true, p.vx, p.vz, 4.5);
            }
            hit = true;
            if (!p.pierce) break;
          }
        }
        for (const prop of this.props) {
          if (!prop.alive || prop.friendly) continue;
          if (Math.hypot(prop.x - p.x, prop.z - p.z) <= 0.8 + prop.radius) {
            this.damageProp(prop, p.damage);
            hit = true;
            if (!p.pierce) break;
          }
        }
      } else {
        if (Math.hypot(this.hero.x - p.x, this.hero.z - p.z) <= p.radius + this.hero.radius) {
          this.damageHero(p.damage);
          hit = true;
        }
        for (const prop of this.props) {
          if (prop.alive && prop.friendly && Math.hypot(prop.x - p.x, prop.z - p.z) <= p.radius + prop.radius) {
            this.damageProp(prop, p.damage);
            hit = true;
          }
        }
      }

      if (p.ttl > 0 && !(hit && !p.pierce) && Math.abs(p.x) <= this.halfW && Math.abs(p.z) <= this.halfH) {
        nextProjs.push(p);
      } else if (p.kind === 'GRENADE' && !hit) {
        this.dealRadialDamage(p.x, p.z, p.radius, p.damage, false);
      }
    }
    this.projectiles = nextProjs;

    this.enemies = this.enemies.filter((e) => e.hp > 0);

    // 地面预警圈推进
    const nextTelegraphs: ActiveTelegraph[] = [];
    for (const t of this.telegraphs) {
      t.elapsed += dt;
      if (t.elapsed >= t.duration) {
        t.onResolve();
      } else {
        nextTelegraphs.push(t);
      }
    }
    this.telegraphs = nextTelegraphs;

    // 持续危险区与金币拾取
    const nextHazards: HazardZone[] = [];
    for (const hz of this.hazards) {
      hz.ttl -= dt;
      if (hz.ttl <= 0) continue;
      const hd = Math.hypot(this.hero.x - hz.x, this.hero.z - hz.z);
      if (hz.kind === 'GOLD_COIN') {
        if (hd <= hz.radius + this.hero.radius + 0.5) {
          const val = hz.goldValue ?? 50_000;
          this.market.cash = +(this.market.cash + val).toFixed(2);
          this.raidLedger.combatDrops = +(this.raidLedger.combatDrops + val).toFixed(2);
          this.pushFloat(hz.x, hz.z, `捡到 +${formatCnCoins(val)}`, '#fde047');
          this.pushVfx('COIN_SHOWER', hz.x, hz.z, 0xfacc15, 8);
          this.pushSfx('COIN');
          continue;
        }
      } else if (hd <= hz.radius + this.hero.radius * 0.5 && this.hero.invulnTimer <= 0) {
        this.damageHero(hz.dps);
      }
      nextHazards.push(hz);
    }
    this.hazards = nextHazards;

    // 同帧防竞态：若危险区已致死或已触发爆仓暂停，立刻终止后续敌人与清场判胜
    if (this.phase !== 'RAID_COMBAT' || this.hero.hp <= 0) return;

    // 敌人 AI 推进
    const friendlyProp = this.props.find((p) => p.alive && p.friendly);
    for (const e of this.enemies) {
      if (this.phase !== 'RAID_COMBAT' || this.hero.hp <= 0) return;
      if (e.hitFlash > 0) e.hitFlash -= dt;
      if (e.stunTimer > 0) {
        e.stunTimer -= dt;
        continue;
      }

      const isBoss = isBossKind(e.kind);
      const targetX = !isBoss && friendlyProp && e.id % 2 === 0 ? friendlyProp.x : this.hero.x;
      const targetZ = !isBoss && friendlyProp && e.id % 2 === 0 ? friendlyProp.z : this.hero.z;
      const dx = targetX - e.x;
      const dz = targetZ - e.z;
      const dist = Math.hypot(dx, dz) || 1;
      if (Math.abs(dx) > 0.15) e.facing = dx >= 0 ? 1 : -1;

      if (isBoss) {
        this.stepBossAI(e, this.hero.x - e.x, this.hero.z - e.z, Math.hypot(this.hero.x - e.x, this.hero.z - e.z) || 1, dt);
      } else {
        this.stepMobAI(e, dx, dz, dist, dt);
      }

      e.x = Math.max(-this.halfW + e.radius, Math.min(this.halfW - e.radius, e.x));
      e.z = Math.max(-this.halfH + e.radius, Math.min(this.halfH - e.radius, e.z));

      if (Math.hypot(this.hero.x - e.x, this.hero.z - e.z) <= e.radius + this.hero.radius) {
        this.damageHero(isBoss ? 28 : 15);
      }
      if (!isBoss && friendlyProp && Math.hypot(friendlyProp.x - e.x, friendlyProp.z - e.z) <= e.radius + friendlyProp.radius) {
        e.attackCd -= dt;
        if (e.attackCd <= 0) {
          e.attackCd = 1.1;
          this.damageProp(friendlyProp, 22);
        }
      }
    }

    // 清场流转判定：严禁 0 血或非战斗状态进入胜利/奖励分支
    if (this.phase !== 'RAID_COMBAT' || this.hero.hp <= 0) return;
    if (this.enemies.length === 0) {
      if (this.raidWave === 1) {
        if (
          this.activePaparazzi &&
          this.activePaparazzi.status === 'PENDING' &&
          this.activePaparazzi.kind === 'NO_HIT_WAVE' &&
          !this.raidHitTakenWave1
        ) {
          this.settlePaparazziQuest(true);
        }

        if (this.raidIntent === 'PUMP') {
          const aliveCart = this.props.find((p) => p.alive && p.friendly);
          if (aliveCart) {
            const st = this.market.stocks[this.raidStockId];
            const extra = this.activeBoons.has('b_market_punch') ? 0.03 : 0;
            this.applyMarketNotices(this.market.tick({ [st.id]: 0.055 + extra }, true));
            this.pushSfx('STOCK_PULSE_GOOD');
            this.pushFloat(aliveCart.x, aliveCart.z, `🛡️ 护盘成功！${st.name}大涨！`, '#4ade80');
          }
        }
        this.boonRerollsLeft = 1;
        if (this.phase === 'RAID_COMBAT') this.phase = 'RAID_BOON';
      } else {
        this.telegraphs = [];
        this.hazards = [];
        const st = this.market.stocks[this.raidStockId];
        if (st.isFinalCompany) {
          this.chairmanDefeated = true;
          this.market.stats.raidsCompleted += 1;
          this.market.cash = +(this.market.cash + 200_000_000).toFixed(2);
          this.pushSfx('VICTORY');
          this.phase = 'VICTORY';
        } else if (this.phase === 'RAID_COMBAT') {
          this.phase = 'RAID_CHOICE';
        }
      }
    }
  }

  private addTelegraph(cfg: Omit<BossTelegraph, 'id' | 'elapsed'>, onResolve: () => void): void {
    this.telegraphs.push({ id: this.nextEntityId++, elapsed: 0, ...cfg, onResolve });
  }

  private isHeroInLine(ox: number, oz: number, angle: number, length: number, halfWidth: number): boolean {
    const ux = Math.cos(angle);
    const uz = Math.sin(angle);
    const rx = this.hero.x - ox;
    const rz = this.hero.z - oz;
    const proj = rx * ux + rz * uz;
    if (proj < -0.5 || proj > length) return false;
    const perp = Math.abs(-uz * rx + ux * rz);
    return perp <= halfWidth + this.hero.radius * 0.6;
  }

  private isHeroInCone(ox: number, oz: number, angle: number, radius: number, halfArcRad: number): boolean {
    const dx = this.hero.x - ox;
    const dz = this.hero.z - oz;
    const d = Math.hypot(dx, dz);
    if (d > radius + this.hero.radius * 0.5) return false;
    let diff = Math.atan2(dz, dx) - angle;
    while (diff > Math.PI) diff -= Math.PI * 2;
    while (diff < -Math.PI) diff += Math.PI * 2;
    return Math.abs(diff) <= halfArcRad;
  }

  private stepMobAI(e: EnemyEntity, dx: number, dz: number, dist: number, dt: number): void {
    e.vx *= 0.85;
    e.vz *= 0.85;

    if (e.kind === 'HEALER_ACOLYTE') {
      const moveSign = dist < 4.5 ? -0.7 : dist > 6.5 ? 0.5 : 0;
      e.x += ((dx / dist) * 2.4 * moveSign + e.vx) * dt;
      e.z += ((dz / dist) * 2.4 * moveSign + e.vz) * dt;
      e.healTickAccum = (e.healTickAccum ?? 0) + dt;
      if (e.healTickAccum >= 1.8) {
        e.healTickAccum = 0;
        const ally = this.enemies.find((x) => x.id !== e.id && x.hp < x.maxHp);
        if (ally) {
          ally.hp = Math.min(ally.maxHp, ally.hp + 38);
          this.pushFloat(ally.x, ally.z, '回血 +38', '#4ade80');
        }
      }
      return;
    }

    if (e.kind === 'VAULT_GUNNER') {
      const moveSign = dist > 6.2 ? 0.8 : dist < 4.0 ? -0.6 : 0;
      e.x += ((dx / dist) * 2.4 * moveSign + e.vx) * dt;
      e.z += ((dz / dist) * 2.4 * moveSign + e.vz) * dt;
      e.attackCd -= dt;
      if (e.attackCd <= 0) {
        e.attackCd = 2.4;
        const ang = Math.atan2(dz, dx);
        this.addTelegraph(
          { shape: 'LINE', x: e.x, z: e.z, angle: ang, radius: 0, length: 9.5, width: 0.9, duration: 0.65, color: 0xf97316, tag: '瞄准' },
          () => {
            this.projectiles.push({
              id: this.nextEntityId++,
              fromHero: false,
              kind: 'FIREBALL',
              x: e.x,
              z: e.z,
              vx: Math.cos(ang) * 11,
              vz: Math.sin(ang) * 11,
              radius: 0.45,
              damage: 22,
              ttl: 2.0,
              maxTtl: 2.0,
              pierce: false
            });
          }
        );
      }
      return;
    }

    if (e.kind === 'SHADOW_ASSASSIN') {
      e.attackCd -= dt;
      if (e.attackCd <= 0 && dist > 2.4) {
        e.attackCd = 3.2;
        this.pushVfx('DASH_DUST', e.x, e.z, 0xa855f7, 8);
        e.x = Math.max(-this.halfW + 1, Math.min(this.halfW - 1, this.hero.x - (dx / dist) * 1.6));
        e.z = Math.max(-this.halfH + 1, Math.min(this.halfH - 1, this.hero.z - (dz / dist) * 1.6));
      }
      e.x += ((dx / dist) * 3.6 + e.vx) * dt;
      e.z += ((dz / dist) * 3.6 + e.vz) * dt;
      return;
    }

    if (e.kind === 'MARKET_GUARD') {
      e.x += ((dx / dist) * 2.7 + e.vx) * dt;
      e.z += ((dz / dist) * 2.7 + e.vz) * dt;
      e.attackCd -= dt;
      if (e.attackCd <= 0 && dist < 5.5) {
        e.attackCd = 3.2;
        const gx = e.x;
        const gz = e.z;
        this.addTelegraph(
          { shape: 'CIRCLE', x: gx, z: gz, angle: 0, radius: 3.0, length: 0, width: 0, duration: 0.85, color: 0xef4444, tag: '震地' },
          () => {
            this.pushVfx('EXPLOSION', gx, gz, 0xf97316, 18, 3.0);
            if (Math.hypot(this.hero.x - gx, this.hero.z - gz) <= 3.0 + this.hero.radius * 0.5) {
              this.damageHero(26);
            }
          }
        );
      }
      return;
    }

    const spd = e.kind === 'GOLD_GOLEM' ? 2.0 : e.kind === 'MINER' || e.kind === 'SKELETON' ? 3.0 : 2.3;
    e.x += ((dx / dist) * spd + e.vx) * dt;
    e.z += ((dz / dist) * spd + e.vz) * dt;
  }

  private stepBossAI(e: EnemyEntity, dx: number, dz: number, dist: number, dt: number): void {
    const st = this.market.stocks[this.raidStockId];
    const bossPushSign = this.raidIntent === 'DUMP' ? 1 : -1;
    const isShortHunter = e.kind === 'BOSS_SHORT_HUNTER';
    const bossLabel = isShortHunter ? SHORT_HUNTER_NAME : st.bossName;

    if (!e.phase2Triggered && e.hp <= e.maxHp * 0.65) {
      e.phase2Triggered = true;
      this.pushSfx('STOCK_PULSE_BAD');
      this.applyMarketNotices(this.market.tick({ [st.id]: bossPushSign * 0.03 }, true));
      this.pushFloat(
        e.x,
        e.z,
        isShortHunter ? `🕶️ ${bossLabel}放出黑料连击，强砸股价 3%！` : `${bossLabel}进入狂暴状态，逆推股价 3%！`,
        '#fb923c'
      );
    }

    if (!e.phase3Triggered && e.hp <= e.maxHp * 0.35) {
      e.phase3Triggered = true;
      e.goldShieldHp = e.goldShieldMax ?? 420;
      e.goldShieldTimer = 8.5;
      if (this.activePaparazzi && this.activePaparazzi.status === 'PENDING' && this.activePaparazzi.kind === 'FAST_SHIELD') {
        this.activePaparazzi.timer = 5.0;
        this.activePaparazzi.activeTimer = true;
      }
      this.pushFloat(
        e.x,
        e.z,
        isShortHunter ? `📉 秃鹫开启恶意砸盘阵！8.5 秒内打断！` : `🛡️ 老板开启护盘金盾！限时击碎！`,
        isShortHunter ? '#c084fc' : '#fde047'
      );
    }

    if (e.goldShieldHp && e.goldShieldHp > 0 && e.goldShieldTimer !== undefined) {
      e.goldShieldTimer -= dt;
      e.pumpTickAccum = (e.pumpTickAccum ?? 0) + dt;
      if (e.pumpTickAccum >= 1.2) {
        e.pumpTickAccum -= 1.2;
        this.pushSfx('STOCK_PULSE_BAD');
        this.applyMarketNotices(this.market.tick({ [st.id]: bossPushSign * 0.015 }, true));
      }
      if (e.goldShieldTimer <= 0) {
        e.goldShieldHp = 0;
        const healAmt = Math.round(e.maxHp * 0.15);
        e.hp = Math.min(e.maxHp, e.hp + healAmt);
        this.screenShake = 0.36;
        this.pushSfx('STOCK_PULSE_BAD');
        this.pushVfx('EXPLOSION', e.x, e.z, 0xef4444, 28, 6.0);
        this.applyMarketNotices(this.market.tick({ [st.id]: bossPushSign * 0.06 }, true));
        if (Math.hypot(this.hero.x - e.x, this.hero.z - e.z) <= 6.2) this.damageHero(28);
        this.pushFloat(
          e.x,
          e.z,
          isShortHunter
            ? `打断超时！空头回血 +${healAmt} 并猛砸股价 6%！`
            : `破盾超时！老板回血 +${healAmt} 并逆推股价 6%！`,
          '#ef4444'
        );
      }
    }

    e.bossState = e.bossState ?? 'IDLE';
    e.bossStateTimer = (e.bossStateTimer ?? 1.0) - dt;

    if (e.bossState === 'CHARGE') {
      e.x += (e.chargeVx ?? 0) * dt;
      e.z += (e.chargeVz ?? 0) * dt;
      const hitWall = Math.abs(e.x) >= this.halfW - e.radius - 0.15 || Math.abs(e.z) >= this.halfH - e.radius - 0.15;
      if (hitWall) {
        e.bossState = 'RECOVERY';
        e.stunTimer = 1.5;
        e.bossStateTimer = 1.5;
        this.screenShake = 0.26;
        this.pushVfx('EXPLOSION', e.x, e.z, 0xf97316, 18, 2.2);
        this.pushFloat(e.x, e.z, '💥 首领撞墙眩晕，快输出！', '#4ade80');
      } else if (e.bossStateTimer <= 0) {
        e.bossState = 'RECOVERY';
        e.bossStateTimer = 0.85;
      }
      return;
    }

    if (e.bossState === 'TELEGRAPH') {
      if (e.bossStateTimer <= 0) {
        e.bossState = 'RECOVERY';
        e.bossStateTimer = 0.85;
      }
      return;
    }

    if (e.bossState === 'RECOVERY') {
      if (e.bossStateTimer <= 0) {
        e.bossState = 'IDLE';
        e.bossStateTimer = e.phase2Triggered ? 0.9 : 1.25;
      }
      return;
    }

    const moveSpd = isShortHunter ? (dist < 4.2 ? -2.4 : 3.1) : 2.3;
    e.x += (dx / dist) * moveSpd * dt;
    e.z += (dz / dist) * moveSpd * dt;

    if (e.bossStateTimer <= 0) {
      const idx = (e.bossSkillIdx ?? 0) % 3;
      e.bossSkillIdx = (e.bossSkillIdx ?? 0) + 1;
      const aimAng = Math.atan2(dz, dx);

      if (e.kind === 'BOSS_SHORT_HUNTER') {
        if (idx === 0) {
          // 技能 1：三道扇形做空狙击激光
          e.bossState = 'TELEGRAPH';
          e.bossStateTimer = 0.85;
          const ox = e.x;
          const oz = e.z;
          for (const offset of [-0.26, 0, 0.26]) {
            const ang = aimAng + offset;
            this.addTelegraph(
              { shape: 'LINE', x: ox, z: oz, angle: ang, radius: 0, length: 15, width: 1.15, duration: 0.85, color: 0xc084fc, tag: '狙击' },
              () => {
                this.screenShake = Math.max(this.screenShake, 0.2);
                this.pushVfx('EXPLOSION', ox + Math.cos(ang) * 5.5, oz + Math.sin(ang) * 5.5, 0xc084fc, 14, 1.8);
                if (this.isHeroInLine(ox, oz, ang, 15, 0.65)) this.damageHero(26);
              }
            );
          }
        } else if (idx === 1) {
          // 技能 2：瞬移甩出 10 枚黑料飞刀
          e.bossState = 'RECOVERY';
          e.bossStateTimer = 0.75;
          this.pushVfx('DASH_DUST', e.x, e.z, 0xc084fc, 12);
          e.x = this.hero.x >= 0 ? -6.2 : 6.2;
          e.z = this.hero.z >= 0 ? -3.4 : 2.8;
          const cnt = e.phase2Triggered ? 12 : 9;
          for (let i = 0; i < cnt; i++) {
            const ang = aimAng + (i * Math.PI * 2) / cnt;
            this.projectiles.push({
              id: this.nextEntityId++,
              fromHero: false,
              kind: 'FIREBALL',
              x: e.x,
              z: e.z,
              vx: Math.cos(ang) * 8.6,
              vz: Math.sin(ang) * 8.6,
              radius: 0.4,
              damage: 21,
              ttl: 3.0,
              maxTtl: 3.0,
              pierce: false
            });
          }
        } else {
          // 技能 3：恶意砸盘三连爆破圈
          e.bossState = 'TELEGRAPH';
          e.bossStateTimer = 0.9;
          for (let k = 0; k < 3; k++) {
            const tx = Math.max(-this.halfW + 1.5, Math.min(this.halfW - 1.5, this.hero.x + (k - 1) * 2.5));
            const tz = Math.max(-this.halfH + 1.5, Math.min(this.halfH - 1.5, this.hero.z + (k % 2 === 0 ? 1.2 : -1.2)));
            this.addTelegraph(
              { shape: 'CIRCLE', x: tx, z: tz, angle: 0, radius: 2.15, length: 0, width: 0, duration: 0.75 + k * 0.14, color: 0xf43f5e, tag: '砸盘' },
              () => {
                this.pushVfx('EXPLOSION', tx, tz, 0xf43f5e, 18, 2.15);
                if (Math.hypot(this.hero.x - tx, this.hero.z - tz) <= 2.15 + this.hero.radius * 0.5) this.damageHero(26);
              }
            );
          }
        }
      } else if (e.kind === 'BOSS_BALROG') {
        if (idx === 0) {
          e.bossState = 'TELEGRAPH';
          e.bossStateTimer = 0.85;
          const bx = e.x;
          const bz = e.z;
          this.addTelegraph(
            { shape: 'LINE', x: bx, z: bz, angle: aimAng, radius: 0, length: 12, width: 1.8, duration: 0.85, color: 0xef4444, tag: '冲锋' },
            () => {
              e.bossState = 'CHARGE';
              e.bossStateTimer = 0.65;
              e.chargeVx = Math.cos(aimAng) * 17;
              e.chargeVz = Math.sin(aimAng) * 17;
            }
          );
        } else if (idx === 1) {
          e.bossState = 'TELEGRAPH';
          e.bossStateTimer = 1.0;
          for (let k = 0; k < 3; k++) {
            const mx = Math.max(-this.halfW + 1.5, Math.min(this.halfW - 1.5, this.hero.x + (k - 1) * 2.6));
            const mz = Math.max(-this.halfH + 1.5, Math.min(this.halfH - 1.5, this.hero.z + (k % 2 === 0 ? 1.0 : -1.0)));
            this.addTelegraph(
              { shape: 'CIRCLE', x: mx, z: mz, angle: 0, radius: 2.2, length: 0, width: 0, duration: 0.85 + k * 0.14, color: 0xf97316, tag: '陨石' },
              () => {
                this.pushVfx('EXPLOSION', mx, mz, 0xf97316, 20, 2.2);
                if (Math.hypot(this.hero.x - mx, this.hero.z - mz) <= 2.2 + this.hero.radius * 0.5) this.damageHero(28);
                this.hazards.push({ id: this.nextEntityId++, kind: 'LAVA', x: mx, z: mz, radius: 1.8, ttl: 4.0, maxTtl: 4.0, dps: 14 });
              }
            );
          }
        } else {
          e.bossState = 'TELEGRAPH';
          e.bossStateTimer = 0.65;
          this.addTelegraph(
            { shape: 'CIRCLE', x: e.x, z: e.z, angle: 0, radius: 2.8, length: 0, width: 0, duration: 0.65, color: 0xef4444, tag: '火环' },
            () => {
              const cnt = e.phase2Triggered ? 12 : 9;
              for (let i = 0; i < cnt; i++) {
                const ang = aimAng + (i * Math.PI * 2) / cnt;
                this.projectiles.push({
                  id: this.nextEntityId++,
                  fromHero: false,
                  kind: 'FIREBALL',
                  x: e.x,
                  z: e.z,
                  vx: Math.cos(ang) * 7.5,
                  vz: Math.sin(ang) * 7.5,
                  radius: 0.44,
                  damage: 22,
                  ttl: 3.2,
                  maxTtl: 3.2,
                  pierce: false
                });
              }
            }
          );
        }
      } else if (e.kind === 'BOSS_LICH') {
        if (idx === 0) {
          e.bossState = 'TELEGRAPH';
          e.bossStateTimer = 0.9;
          const ox = e.x;
          const oz = e.z;
          this.addTelegraph(
            { shape: 'CONE', x: ox, z: oz, angle: aimAng, radius: 8.4, length: 8.4, width: 0.95, duration: 0.9, color: 0xa855f7, tag: '死光' },
            () => {
              this.pushVfx('EXPLOSION', ox + Math.cos(aimAng) * 4, oz + Math.sin(aimAng) * 4, 0xa855f7, 22, 3.4);
              if (this.isHeroInCone(ox, oz, aimAng, 8.4, 0.5)) this.damageHero(32);
            }
          );
        } else if (idx === 1) {
          e.bossState = 'TELEGRAPH';
          e.bossStateTimer = 0.95;
          for (let k = 0; k < 3; k++) {
            const tx = Math.max(-this.halfW + 1.5, Math.min(this.halfW - 1.5, this.hero.x + (k - 1) * 2.4));
            const tz = Math.max(-this.halfH + 1.5, Math.min(this.halfH - 1.5, this.hero.z + (k % 2 === 0 ? 1.1 : -1.1)));
            this.addTelegraph(
              { shape: 'CIRCLE', x: tx, z: tz, angle: 0, radius: 2.1, length: 0, width: 0, duration: 0.8 + k * 0.14, color: 0x22c55e, tag: '毒爆' },
              () => {
                this.pushVfx('POISON_SPLAT', tx, tz, 0x4ade80, 16, 2.1);
                if (Math.hypot(this.hero.x - tx, this.hero.z - tz) <= 2.1 + this.hero.radius * 0.5) this.damageHero(26);
                this.hazards.push({ id: this.nextEntityId++, kind: 'SWAMP', x: tx, z: tz, radius: 1.9, ttl: 4.2, maxTtl: 4.2, dps: 14 });
              }
            );
          }
        } else {
          e.bossState = 'RECOVERY';
          e.bossStateTimer = 0.85;
          this.pushVfx('DASH_DUST', e.x, e.z, 0xc084fc, 12);
          e.x = this.hero.x >= 0 ? -5.5 : 5.5;
          e.z = this.hero.z >= 0 ? -3.2 : 2.6;
          for (let i = 0; i < 10; i++) {
            const ang = (i * Math.PI * 2) / 10;
            this.projectiles.push({
              id: this.nextEntityId++,
              fromHero: false,
              kind: 'FIREBALL',
              x: e.x,
              z: e.z,
              vx: Math.cos(ang) * 7.6,
              vz: Math.sin(ang) * 7.6,
              radius: 0.44,
              damage: 22,
              ttl: 3.2,
              maxTtl: 3.2,
              pierce: false
            });
          }
        }
      } else if (e.kind === 'BOSS_DRAGON') {
        if (idx === 0) {
          e.bossState = 'TELEGRAPH';
          e.bossStateTimer = 0.95;
          const ox = e.x;
          const oz = e.z;
          this.addTelegraph(
            { shape: 'LINE', x: ox, z: oz, angle: aimAng, radius: 0, length: 15, width: 2.4, duration: 0.95, color: 0xfacc15, tag: '金焰' },
            () => {
              this.screenShake = 0.28;
              this.pushVfx('EXPLOSION', ox + Math.cos(aimAng) * 5, oz + Math.sin(aimAng) * 5, 0xfacc15, 24, 3.0);
              if (this.isHeroInLine(ox, oz, aimAng, 15, 1.2)) this.damageHero(34);
            }
          );
        } else if (idx === 1) {
          e.bossState = 'TELEGRAPH';
          e.bossStateTimer = 1.0;
          for (let k = 0; k < 5; k++) {
            const gx = k === 0 ? this.hero.x : (Math.random() - 0.5) * 15;
            const gz = k === 0 ? this.hero.z : (Math.random() - 0.5) * 8.5;
            this.addTelegraph(
              { shape: 'CIRCLE', x: gx, z: gz, angle: 0, radius: 1.9, length: 0, width: 0, duration: 0.95, color: 0xfacc15, tag: '金锤' },
              () => {
                this.pushVfx('COIN_SHOWER', gx, gz, 0xfacc15, 14);
                if (Math.hypot(this.hero.x - gx, this.hero.z - gz) <= 1.9 + this.hero.radius * 0.5) this.damageHero(30);
                const coinScale = TIER_REWARD_SCALE[st.unlockTier] ?? 25;
                this.hazards.push({
                  id: this.nextEntityId++,
                  kind: 'GOLD_COIN',
                  x: gx,
                  z: gz,
                  radius: 0.9,
                  ttl: 8.0,
                  maxTtl: 8.0,
                  dps: 0,
                  goldValue: 15_000 * coinScale
                });
              }
            );
          }
        } else {
          e.bossState = 'TELEGRAPH';
          e.bossStateTimer = 0.75;
          const ox = e.x;
          const oz = e.z;
          this.addTelegraph(
            { shape: 'CIRCLE', x: ox, z: oz, angle: 0, radius: 4.2, length: 0, width: 0, duration: 0.75, color: 0xef4444, tag: '甩尾' },
            () => {
              this.pushVfx('EXPLOSION', ox, oz, 0xfacc15, 22, 4.2);
              if (Math.hypot(this.hero.x - ox, this.hero.z - oz) <= 4.2) this.damageHero(30);
            }
          );
        }
      } else {
        // 终局大老板：魔王城董事长
        if (idx === 0) {
          e.bossState = 'TELEGRAPH';
          e.bossStateTimer = 0.95;
          const ox = e.x;
          const oz = e.z;
          const base = Math.random() < 0.5 ? 0 : Math.PI / 4;
          for (let k = 0; k < 4; k++) {
            const ang = base + (k * Math.PI) / 2;
            this.addTelegraph(
              { shape: 'LINE', x: ox, z: oz, angle: ang, radius: 0, length: 16, width: 1.5, duration: 0.95, color: 0xef4444, tag: '激光' },
              () => {
                this.screenShake = 0.28;
                if (this.isHeroInLine(ox, oz, ang, 16, 0.8)) this.damageHero(36);
              }
            );
          }
        } else if (idx === 1) {
          e.bossState = 'TELEGRAPH';
          e.bossStateTimer = 0.9;
          for (let k = 0; k < 3; k++) {
            const tx = Math.max(-this.halfW + 1.5, Math.min(this.halfW - 1.5, this.hero.x + (k - 1) * 2.8));
            const tz = Math.max(-this.halfH + 1.5, Math.min(this.halfH - 1.5, this.hero.z + (k % 2 === 0 ? 1.4 : -1.4)));
            this.addTelegraph(
              { shape: 'CIRCLE', x: tx, z: tz, angle: 0, radius: 2.3, length: 0, width: 0, duration: 0.85, color: 0xef4444, tag: '清算' },
              () => {
                this.pushVfx('EXPLOSION', tx, tz, 0xef4444, 18, 2.3);
                if (Math.hypot(this.hero.x - tx, this.hero.z - tz) <= 2.3 + this.hero.radius * 0.5) this.damageHero(34);
              }
            );
          }
          for (let i = 0; i < 12; i++) {
            const ang = aimAng + (i * Math.PI * 2) / 12;
            this.projectiles.push({
              id: this.nextEntityId++,
              fromHero: false,
              kind: 'FIREBALL',
              x: e.x,
              z: e.z,
              vx: Math.cos(ang) * 8.2,
              vz: Math.sin(ang) * 8.2,
              radius: 0.44,
              damage: 24,
              ttl: 3.4,
              maxTtl: 3.4,
              pierce: false
            });
          }
        } else {
          e.bossState = 'TELEGRAPH';
          e.bossStateTimer = 0.8;
          this.addTelegraph(
            { shape: 'LINE', x: e.x, z: e.z, angle: aimAng, radius: 0, length: 13, width: 1.9, duration: 0.8, color: 0xfacc15, tag: '碾压' },
            () => {
              e.bossState = 'CHARGE';
              e.bossStateTimer = 0.6;
              e.chargeVx = Math.cos(aimAng) * 18.5;
              e.chargeVz = Math.sin(aimAng) * 18.5;
            }
          );
        }
      }
    }
  }

  private pushFloat(x: number, z: number, text: string, color: string): void {
    this.floatTexts.push({ x, z, text, color });
    if (this.floatTexts.length > 25) this.floatTexts.shift();
  }

  private pushVfx(kind: VisualEventKind, x: number, z: number, color: number, count = 10, radius = 1.0): void {
    this.visualEvents.push({ kind, x, z, color, count, radius });
    if (this.visualEvents.length > 40) this.visualEvents.shift();
  }
}
