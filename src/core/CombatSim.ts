import { AchievementEngine } from './AchievementEngine';
import { BOSS_CHAIN_REACTIONS, TACTICAL_SCROLLS } from './CausalEvents';
import {
  formatCnCoins,
  formatDualPnL,
  MarketEngine,
  STARTING_RESCUE_CASH,
  VICTORY_EQUITY_TARGET
} from './MarketEngine';
import { NarrativeDirector } from './NarrativeDirector';
import {
  BossKind,
  BossTelegraph,
  CombatVisualEvent,
  ComputedWeaponStats,
  GamePhase,
  HazardZone,
  LinkedStockImpact,
  MarketNotice,
  MarketSpeed,
  NpcId,
  OnboardingState,
  PaparazziQuest,
  RaidDefeatReport,
  RaidHarvestReport,
  RaidIntent,
  RaidLedger,
  RivalTrader,
  ScrollId,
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

export const SHORT_HUNTER_NAME = '财阀护盘打手 · 暗影秃鹫';

export function isBossKind(kind: EnemyKind): boolean {
  return (
    kind === 'BOSS_BALROG' ||
    kind === 'BOSS_LICH' ||
    kind === 'BOSS_DRAGON' ||
    kind === 'BOSS_CHAIRMAN' ||
    kind === 'BOSS_SHORT_HUNTER' ||
    kind === 'BOSS_RIVAL'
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
  rivalCapeColor?: string;
  customLabel?: string;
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
  kind: 'SLASH_WAVE' | 'GRENADE' | 'ROCKET' | 'FIREBALL' | 'ANVIL_DROP' | 'HOLY_PILLAR';
  x: number;
  z: number;
  vx: number;
  vz: number;
  radius: number;
  damage: number;
  ttl: number;
  maxTtl: number;
  pierce: boolean;
  homing?: boolean;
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

const ACT_REWARD_SCALE = [0, 1, 3, 10, 35, 90];
const ACT_REROLL_COST = [0, 25_000, 90_000, 350_000, 1_200_000, 3_500_000];
const ACT_CLARA_COST = [0, 35_000, 140_000, 500_000, 1_800_000, 5_000_000];
const ACT_CLARA_BOUNTY = [0, 130_000, 520_000, 2_000_000, 7_500_000, 22_000_000];
const ACT_MEDICAL_FEE = [0, 25_000, 90_000, 350_000, 1_200_000, 4_000_000];

export function getRaidBountyByTier(act: number): number {
  return 30_000 * (ACT_REWARD_SCALE[act] ?? 1);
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
    hp: 240,
    maxHp: 240,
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

  public weapons: WeaponInstance[] = createInitialWeapons();
  public activeWeaponKind: WeaponKind = 'SWORD';
  public selectedStockId: StockId = 'elix';

  public marketSpeed: MarketSpeed = 1;
  public raidsLeftToday = 2;
  public readonly maxRaidsPerDay = 2;
  public seenIntro = false;
  public chairmanDefeated = false;
  public endlessMode = false;

  // 当前下本状态（1=早盘房, 3=宿敌拦路截杀房, 2=午盘Boss房）
  public raidStockId: StockId = 'elix';
  public raidIntent: RaidIntent = 'DUMP';
  public raidWave: 1 | 2 | 3 = 1;
  public raidStageTheme: StageTheme = 'SWAMP';
  public raidHitTakenWave1 = false;
  public raidStartPrice = 0;
  public raidLedger: RaidLedger = {
    cashBeforeRaid: 0,
    combatDrops: 0,
    bounty: 0,
    bribeIncome: 0,
    paparazziReward: 0,
    medicalFee: 0
  };
  public lastRaidDefeat: RaidDefeatReport | null = null;
  public lastRaidHarvest: RaidHarvestReport | null = null;
  public activeBoons = new Set<string>();
  public boonRerollsLeft = 1;

  // 2.0 新增爽感战斗状态：熔断子弹时间、浮亏红温连击槽、免死护甲、宿敌截杀
  public circuitBreakerTimer = 0;
  public circuitBreakerCd = 0;
  public redlineCombo = 0;
  public insiderDeathSaveReady = false;
  public pendingAmbushRival: RivalTrader | null = null;
  public ambushFoughtThisRaid = false;
  public lastEndingReport: ReturnType<NarrativeDirector['evaluateEnding']> | null = null;
  public lastGameOverReason = '现金耗尽且无法偿还高利贷死线，被黑衣打手架上了交易所天台……';

  // 2.1 新手四步实战引导与三阶段渐进解锁状态
  public onboarding: OnboardingState = {
    active: false,
    step: 'DONE',
    unlockStage: 3,
    seenKeys: { move: false, attack: false, skill: false, dash: false },
    firstPropSmashed: false,
    pendingFeatureIntro: null
  };
  public firstPropCausalTimer = 0;
  public firstPropCausalText = '';

  private lastMoveAngle = -Math.PI / 2;
  private hitstopTimer = 0;
  private heroHitStockCd = 0;
  private staffHaloAccum = 0;
  private dashStreamCd = 0;

  public activePaparazzi: PaparazziQuest | null = null;
  private paparazziRollIdx = 0;

  public achievements = new AchievementEngine();
  public narrative = new NarrativeDirector();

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

  public get boonRerollCost(): number {
    return ACT_REROLL_COST[this.market.rankTier] ?? 25_000;
  }

  public get claraQuestCost(): number {
    return ACT_CLARA_COST[this.market.rankTier] ?? 35_000;
  }

  public pushSfx(kind: SfxKind, intensity?: number): void {
    this.sfxEvents.push({ kind, intensity });
    if (this.sfxEvents.length > 32) this.sfxEvents.shift();
  }

  public getActiveBossDisplayName(): string {
    if (this.raidWave === 3 && this.pendingAmbushRival) {
      return `龙虎榜宿敌 · ${this.pendingAmbushRival.name}`;
    }
    const st = this.market.stocks[this.raidStockId];
    if (!st) return '公司老板';
    if (!st.isFinalCompany && this.raidIntent === 'PUMP') return SHORT_HUNTER_NAME;
    return st.bossName;
  }

  public get currentWeapon(): WeaponInstance {
    return this.weapons.find((w) => w.kind === this.activeWeaponKind && w.unlocked) ?? this.weapons[0];
  }

  public get currentWeaponStats(): ComputedWeaponStats {
    const inRaid =
      this.phase === 'RAID_COMBAT' ||
      this.phase === 'RAID_BOON' ||
      this.phase === 'RAID_NOON_HUB' ||
      this.phase === 'RAID_CHOICE';
    const target = inRaid ? this.market.stocks[this.raidStockId] : this.market.stocks[this.selectedStockId];
    const bloodAwaken =
      inRaid &&
      this.activeBoons.has('b_blood_chip') &&
      this.hero.hp <= this.hero.maxHp * 0.65;
    const panicBonus =
      inRaid && this.activeBoons.has('b_panic_harvest')
        ? Math.min(0.6, Math.floor(this.market.cartelHeat / 20) * 0.12)
        : 0;

    return computeWeaponStats(this.currentWeapon, target ?? null, this.market.positions, {
      forceBubbleAwaken: bloodAwaken,
      hasRetailTearsRelic: this.market.hasRetailTearsRelic,
      noraBaseDmgMult: this.narrative.getNoraBaseDmgBonusMult(),
      panicDmgBonus: panicBonus
    });
  }

  // === 可玩序章、渐进解锁与盟友交互控制 ===

  public markTutorialKeyUsed(key: 'move' | 'attack' | 'skill' | 'dash'): void {
    this.onboarding.seenKeys[key] = true;
  }

  public skipOnboarding(): void {
    this.onboarding.active = false;
    this.onboarding.step = 'DONE';
    if (this.marketSpeed === 0) {
      this.marketSpeed = 1;
    }
  }

  public dismissFeatureIntro(): void {
    this.onboarding.pendingFeatureIntro = null;
  }

  private syncUnlockStageProgression(): void {
    if (this.onboarding.unlockStage < 3 && (this.market.day >= 3 || this.market.rankTier >= 2)) {
      const jumpedFromOne = this.onboarding.unlockStage === 1;
      this.onboarding.unlockStage = 3;
      this.onboarding.pendingFeatureIntro = {
        stage: 3,
        speakerId: 'SHADOW',
        speakerName: '影 · 黑市刺客',
        title: jumpedFromOne
          ? '🌑 晋升加速！全部高阶玩法已解锁'
          : '🌑 刺客·影现身！解锁龙虎榜与黑市卷轴',
        line: '你已经惊动大资金了。留意顶部警戒与龙虎榜宿敌，黑市卷轴可在关键时掀翻盘面。',
        unlockedTags: jumpedFromOne
          ? ['📟 加密传呼线报', '🍻 盟友与铁匠铺', '🐉 龙虎榜与黑幕', '🔥 财阀警戒', '📜 控盘卷轴']
          : ['🐉 龙虎榜与黑幕', '🔥 财阀警戒', '🔗 产业链联动', '📜 黑市控盘卷轴']
      };
      this.pushSfx('PAGER_BEEP');
      return;
    }

    if (this.onboarding.unlockStage < 2 && this.market.day >= 2) {
      this.onboarding.unlockStage = 2;
      this.onboarding.pendingFeatureIntro = {
        stage: 2,
        speakerId: 'CLARA',
        speakerName: '克拉拉 · 财经狗仔',
        title: '🦉 克拉拉敲门！解锁传呼内幕与盟友街区',
        line: '熬过第一天啦！点顶部「传呼」查今日真假线报，去「盟友」结交伙伴与锻造新武器。',
        unlockedTags: ['📟 加密传呼线报', '🍻 盟友与铁匠铺', '🛡️ 自动止盈止损']
      };
      this.pushSfx('PAGER_BEEP');
    }
  }

  public beginPrologueOrSkip(skip = false): void {
    this.seenIntro = true;
    if (skip) {
      this.narrative.prologueCompleted = true;
      this.narrative.prologueStep = 3;
      this.market.cash = STARTING_RESCUE_CASH;
      this.selectedStockId = 'elix';
      this.marketSpeed = 1;
      this.onboarding = {
        active: false,
        step: 'DONE',
        unlockStage: 3,
        seenKeys: { move: true, attack: true, skill: true, dash: true },
        firstPropSmashed: true,
        pendingFeatureIntro: null
      };
      this.phase = 'TRADING_HALL';
      this.pushSfx('BELL_RING');
      return;
    }
    this.narrative.prologueCompleted = false;
    this.narrative.prologueStep = 1;
    this.phase = 'PROLOGUE';
    this.pushSfx('VOICE_BLIP');
  }

  public advancePrologue(): void {
    if (this.phase !== 'PROLOGUE') return;
    if (this.narrative.prologueStep === 1) {
      this.narrative.prologueStep = 2;
      this.achievements.unlock('prologue_scammed');
      this.pushSfx('MARGIN_CALL');
      return;
    }
    if (this.narrative.prologueStep === 2) {
      this.narrative.prologueStep = 3;
      this.pushSfx('COIN');
      return;
    }
    this.narrative.prologueCompleted = true;
    this.market.cash = STARTING_RESCUE_CASH;
    this.selectedStockId = 'elix';
    this.marketSpeed = 0;
    this.onboarding = {
      active: true,
      step: 'OPEN_SHORT',
      unlockStage: 1,
      seenKeys: { move: false, attack: false, skill: false, dash: false },
      firstPropSmashed: false,
      pendingFeatureIntro: null
    };
    this.phase = 'TRADING_HALL';
    this.pushSfx('BELL_RING');
  }

  public openNpcTalk(npcId: NpcId): void {
    this.narrative.openNpcDialogue(npcId, this.market);
    this.phase = 'NPC_DIALOGUE';
    this.pushSfx('VOICE_BLIP');
  }

  public handleDialogueAction(actionId: string): { ok: boolean; msg: string } {
    if (actionId === 'CLOSE_DIALOGUE') {
      this.narrative.activeDialogue = null;
      this.phase = 'TRADING_HALL';
      return { ok: true, msg: '' };
    }

    if (actionId === 'CLARA_VERIFY_TIP') {
      const tip = this.market.dailyTip;
      if (!tip || tip.verified) return { ok: false, msg: '今日传呼机线报已验明' };
      const cost = this.narrative.getTipVerifyCost(this.market.rankTier);
      if (this.market.cash < cost) return { ok: false, msg: `现金不足（需 ${formatCnCoins(cost)}）` };
      this.market.cash = +(this.market.cash - cost).toFixed(2);
      tip.verified = true;
      if (tip.isTrap) this.achievements.unlock('trap_reverser');
      this.narrative.pushPager('克拉拉', '🦉', tip.isTrap ? '识破杀猪盘' : '已验真内幕', tip.trapRevealText, 'TIP', tip.stockId);
      this.pushSfx('PAGER_BEEP');
      this.narrative.openNpcDialogue('CLARA', this.market);
      return { ok: true, msg: tip.trapRevealText };
    }

    if (actionId === 'LILITH_COOL_HEAT') {
      const cost = this.narrative.getHeatBribeCost(this.market.rankTier);
      if (this.market.cash < cost) return { ok: false, msg: `现金不足（需 ${formatCnCoins(cost)}）` };
      this.market.cash = +(this.market.cash - cost).toFixed(2);
      this.market.addCartelHeat(-45);
      this.pushSfx('COIN');
      this.narrative.openNpcDialogue('LILITH', this.market);
      return { ok: true, msg: `莉莉丝帮你买通了稽查队，财阀警戒度大幅降至 ${this.market.cartelHeat}！` };
    }

    if (actionId.startsWith('UPGRADE_NPC_')) {
      const npcId = actionId.replace('UPGRADE_NPC_', '') as NpcId;
      const npc = this.narrative.npcs[npcId];
      if (!npc || npc.level >= npc.maxLevel) return { ok: false, msg: '羁绊已满级' };
      const cost = this.narrative.getNpcUpgradeCost(npcId);
      if (this.market.cash < cost) return { ok: false, msg: `金币不足（需要 ${formatCnCoins(cost)}）` };
      this.market.cash = +(this.market.cash - cost).toFixed(2);
      npc.level += 1;
      this.market.loanDailyRate = this.narrative.getEffectiveLoanDailyRate();

      let extraMsg = '';
      if (npcId === 'SHADOW' && npc.level === 3) {
        this.narrative.collectEvidence('ev_cartel_ledger');
        extraMsg = '，并成功盗取《证据③：偶像勇者做局暗账》！';
      } else if (npcId === 'CLARA' && npc.level >= 4 && this.market.dailyTip) {
        this.market.dailyTip.verified = true;
      } else if (npcId === 'NORA' && npc.level === 5) {
        const katana = this.weapons.find((w) => w.kind === 'KATANA');
        if (katana && katana.unlocked) katana.level = MAX_WEAPON_LEVEL;
      }

      this.pushSfx('VICTORY');
      this.narrative.openNpcDialogue(npcId, this.market);
      return { ok: true, msg: `【${npc.name}】羁绊提升至 ${npc.level} 级${extraMsg}` };
    }

    return { ok: false, msg: '未知对话指令' };
  }

  public buyTacticalScroll(scrollId: ScrollId): { ok: boolean; msg: string } {
    const def = TACTICAL_SCROLLS.find((s) => s.id === scrollId);
    if (!def) return { ok: false, msg: '卷轴不存在' };
    const cost = this.narrative.getScrollShopCost(scrollId, this.market.rankTier);
    if (this.market.cash < cost) {
      return { ok: false, msg: `现金不足（采购【${def.name}】需 ${formatCnCoins(cost)}）` };
    }
    this.market.cash = +(this.market.cash - cost).toFixed(2);
    this.market.scrolls[scrollId] = (this.market.scrolls[scrollId] ?? 0) + 1;
    this.pushSfx('COIN');
    return { ok: true, msg: `已向刺客「影」购入 1 张【${def.name}】（库存 ${this.market.scrolls[scrollId]} 张）` };
  }

  public usePlayerScroll(scrollId: ScrollId, targetStockId?: StockId): { ok: boolean; msg: string } {
    const sid =
      targetStockId ??
      (this.phase === 'RAID_NOON_HUB' || this.phase === 'RAID_COMBAT' ? this.raidStockId : this.selectedStockId);
    const res = this.market.useTacticalScroll(scrollId, sid);
    if (res.ok) {
      this.pushSfx('BUBBLE_OVERDRIVE');
      this.applyMarketNotices(res.notices);
      this.narrative.syncRivalsWithMarket(this.market, sid);
    }
    return { ok: res.ok, msg: res.msg };
  }

  public toggleWeaponShortEngrave(kind: WeaponKind): { ok: boolean; msg: string } {
    const w = this.weapons.find((x) => x.kind === kind);
    if (!w || !w.unlocked) return { ok: false, msg: '请先解锁该武器' };
    if (!w.shortEngraved) {
      const fee = this.narrative.npcs.LILITH.level >= 3 ? 0 : 25_000;
      if (this.market.cash < fee) {
        return { ok: false, msg: `现金不足（首次融券逆向铭刻需押金 ${formatCnCoins(fee)}）` };
      }
      this.market.cash = +(this.market.cash - fee).toFixed(2);
      w.shortEngraved = true;
      this.pushSfx('ORDER_OPEN');
      return { ok: true, msg: `【${w.name}】已刻上融券空头符文：目标股越跌越强，跌停无仓也触发觉醒！` };
    }
    w.shortEngraved = false;
    return { ok: true, msg: `【${w.name}】已切回常规铭刻模式` };
  }

  public payActQuotaPlayer(amount?: number): { ok: boolean; msg: string } {
    const res = this.market.payActQuota(amount);
    if (res.ok) {
      this.pushSfx(res.promoted ? 'VICTORY' : 'COIN');
      this.applyMarketNotices(res.notices);
      if (res.promoted) {
        this.syncUnlockStageProgression();
      }
    }
    return { ok: res.ok, msg: res.msg };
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
    const tierOk = this.market.rankTier >= 5;
    const loanOk = this.market.loanDebt <= 0;
    // 第 5 幕开放后：只要无欠款且净资产达到 1.5 亿（或已达 5 亿目标）即可直接攻打魔王城总部决战！
    const raidThreshold = 150_000_000;
    const equityOk = equity >= raidThreshold;
    return {
      equityOk,
      loanOk,
      tierOk,
      readyForFinalBoss: tierOk && loanOk && equityOk,
      equity,
      targetEquity: raidThreshold
    };
  }

  public setMarketSpeed(speed: MarketSpeed): void {
    this.marketSpeed = speed;
  }

  // === 铁匠铺武器解锁与升级 ===

  public unlockOrEquipWeapon(kind: WeaponKind): { ok: boolean; msg: string } {
    const w = this.weapons.find((x) => x.kind === kind);
    if (!w) return { ok: false, msg: '武器不存在' };
    if (w.unlocked) {
      this.activeWeaponKind = kind;
      return { ok: true, msg: `已切换装备【${w.name}】（${w.level}级）` };
    }
    const def = getWeaponDef(kind);
    const cost = Math.round(def.unlockCost * this.narrative.getWeaponUpgradeDiscountMult());
    if (this.market.cash < cost) {
      return { ok: false, msg: `金币不足，锻造解锁需要 ${formatCnCoins(cost)}` };
    }
    this.market.cash = +(this.market.cash - cost).toFixed(2);
    w.unlocked = true;
    this.activeWeaponKind = kind;
    this.pushSfx('COIN');
    return { ok: true, msg: `诺拉已为你锻出并装备【${w.name}】！` };
  }

  public upgradeWeapon(kind: WeaponKind): { ok: boolean; msg: string } {
    const w = this.weapons.find((x) => x.kind === kind);
    if (!w || !w.unlocked) return { ok: false, msg: '请先解锁这把武器' };
    if (w.level >= MAX_WEAPON_LEVEL) return { ok: false, msg: `${w.name}已满级（5级）` };
    const cost = getWeaponUpgradeCost(w.level, this.narrative.getWeaponUpgradeDiscountMult());
    if (this.market.cash < cost) return { ok: false, msg: `金币不足，强化需要 ${formatCnCoins(cost)}` };
    this.market.cash = +(this.market.cash - cost).toFixed(2);
    w.level += 1;
    this.pushSfx('COIN');
    return { ok: true, msg: `诺拉重锤淬火！【${w.name}】升至 ${w.level} 级！` };
  }

  public swapWeapon(): void {
    const unlocked = this.weapons.filter((w) => w.unlocked);
    if (unlocked.length <= 1) return;
    const idx = unlocked.findIndex((w) => w.kind === this.activeWeaponKind);
    const next = unlocked[(idx + 1) % unlocked.length];
    this.activeWeaponKind = next.kind;
    this.pushFloat(this.hero.x, this.hero.z, `切换 ${next.name}`, '#fde047');
  }

  // === 交易与借贷包装 ===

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
      if (this.onboarding.active && this.onboarding.step === 'OPEN_SHORT' && dir === 'SHORT') {
        this.onboarding.step = 'START_RAID';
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
        const ratio = Math.min(1, res.pnl / Math.max(1, target?.margin ?? 150_000));
        this.pushSfx('CLOSE_PROFIT', ratio);
        this.achievements.unlock('first_profit');
      } else {
        this.pushSfx('CLOSE_LOSS');
      }
      if (target?.dir === 'SHORT' && res.pnl >= 1_000_000) this.achievements.unlock('short_god');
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
    this.applyMarketNotices(notices);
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
    if (closedCount > 0 && this.onboarding.active && this.onboarding.step === 'HARVEST_CLOSE') {
      this.onboarding.step = 'DONE';
      this.onboarding.active = false;
      if (this.marketSpeed === 0) this.marketSpeed = 1;
      this.lastNoticeBanner = '🎉 恭喜完成老莫实战教学！现在行情恢复流动，自由赚足本幕死线款！';
    }
    const stName = this.market.stocks[stockId]?.name ?? '';
    return {
      closedCount,
      totalPnl: +totalPnl.toFixed(2),
      totalBonus: +totalBonus.toFixed(2),
      msg:
        closedCount > 0
          ? totalBonus > 0
            ? `🔥 超载收割【${stName}】${closedCount} 笔：${formatDualPnL(totalPnl)}（免平仓费 + 分红 ${formatCnCoins(totalBonus)}）！`
            : `已平仓【${stName}】${closedCount} 笔：${formatDualPnL(totalPnl)}！`
          : `当前未持有【${stName}】仓位`
    };
  }

  public finishRaidHarvest(): void {
    if (this.onboarding.active && this.onboarding.step === 'HARVEST_CLOSE') {
      this.onboarding.step = 'DONE';
      this.onboarding.active = false;
      if (this.marketSpeed === 0) this.marketSpeed = 1;
    }
    this.lastRaidHarvest = null;
    if (this.market.isBankrupt(this.raidsLeftToday, this.narrative.getLoanLimitBonusMult())) {
      this.lastGameOverReason = '现金与借款额度均已耗尽，且今日已无下本翻盘机会……';
      this.phase = 'GAME_OVER';
    } else {
      this.phase = 'TRADING_HALL';
    }
  }

  public borrowEmergencyLoan(amount: number): { ok: boolean; msg: string } {
    return this.market.borrowLoan(amount, this.narrative.getLoanLimitBonusMult());
  }

  public repayEmergencyLoan(amount: number): { ok: boolean; msg: string } {
    return this.market.repayLoan(amount);
  }

  public resolveMarginCall(posId: string, action: 'ADD_CASH' | 'BORROW' | 'LIQUIDATE'): { ok: boolean; msg: string } {
    const pos = this.market.positions.find((p) => p.id === posId);
    const lilithSaveBonus = action === 'LIQUIDATE' && this.narrative.npcs.LILITH.level >= 5 && pos ? Math.round(pos.margin * 0.15) : 0;
    const res = this.market.resolveMarginCall(posId, action, this.narrative.getLoanLimitBonusMult());
    if (!res.ok) return res;

    if (lilithSaveBonus > 0) {
      this.market.cash = +(this.market.cash + lilithSaveBonus).toFixed(2);
    }

    if (action === 'BORROW') this.achievements.unlock('loan_rescue');
    if (action === 'LIQUIDATE') this.achievements.unlock('let_it_burn');
    if (res.notices.length > 0) this.applyMarketNotices(res.notices);

    if (this.market.pendingMarginCalls.length === 0 && this.phase === 'MARGIN_CALL') {
      if (this.market.isBankrupt(this.raidsLeftToday, this.narrative.getLoanLimitBonusMult())) {
        this.lastGameOverReason = '仓位强平后剩余资金不足以再次入场，被清退出局……';
        this.phase = 'GAME_OVER';
      } else {
        this.phase = this.returnPhaseAfterMarginCall;
      }
    }
    return {
      ok: true,
      msg: lilithSaveBonus > 0 ? `${res.msg}（莉莉丝私下为你多保住 ${formatCnCoins(lilithSaveBonus)}）` : res.msg
    };
  }

  // === 克拉拉狗仔抓拍对赌 ===

  public acceptClaraQuest(stockId: StockId = this.selectedStockId): { ok: boolean; msg: string } {
    if (this.activePaparazzi && this.activePaparazzi.status === 'PENDING') {
      return { ok: false, msg: '你已经签了一份抓拍赌约，快下本完成它吧！' };
    }
    const st = this.market.stocks[stockId];
    if (!st || !st.unlocked || st.stDelisted) return { ok: false, msg: '目标股票不可操作' };
    const cost = this.claraQuestCost;
    if (this.market.cash < cost) {
      return { ok: false, msg: `金币不足，签约需要 ${formatCnCoins(cost)}` };
    }
    this.market.cash = +(this.market.cash - cost).toFixed(2);

    const roll = this.paparazziRollIdx++ % 3;
    const claraMult = this.narrative.npcs.CLARA.level >= 2 ? 1.25 : 1.0;
    const baseBounty = Math.round((ACT_CLARA_BOUNTY[this.market.rankTier] ?? 130_000) * claraMult);
    const lv5ExtraPct = this.narrative.npcs.CLARA.level >= 5 ? 0.08 : 0;

    if (roll === 0) {
      this.activePaparazzi = {
        kind: 'NO_HIT_WAVE',
        title: '《无伤清场抓拍》',
        goalText: '下次下本早盘第一波全程不掉血',
        winText: `目标股顺你意图猛推 ${Math.round((0.06 + lv5ExtraPct) * 100)}%，奖 ${formatCnCoins(baseBounty)}`,
        failText: '一旦挨打，目标股反方向倒推 5%',
        stockId,
        winStockPct: 0.06 + lv5ExtraPct,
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
        goalText: '下次下本早盘空降财阀黑衣保镖，20 秒内斩杀他',
        winText: `目标股顺你意图猛推 ${Math.round((0.07 + lv5ExtraPct) * 100)}%，奖 ${formatCnCoins(b2)}`,
        failText: '超时放跑保镖，目标股反方向倒推 5%',
        stockId,
        winStockPct: 0.07 + lv5ExtraPct,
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
        title: '《5秒极速破护盘金盾》',
        goalText: '下次下本在公司老板开启护盘金盾后 5 秒内击碎',
        winText: `目标股顺你意图猛推 ${Math.round((0.08 + lv5ExtraPct) * 100)}%，奖 ${formatCnCoins(b3)}`,
        failText: '超过 5 秒未击碎，目标股反方向倒推 5%',
        stockId,
        winStockPct: 0.08 + lv5ExtraPct,
        failStockPct: 0.05,
        bounty: b3,
        timer: 5,
        activeTimer: false,
        status: 'PENDING'
      };
    }

    return {
      ok: true,
      msg: `已签克拉拉抓拍赌约：${this.activePaparazzi.title}，下次下本生效！`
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
      if (this.narrative.npcs.CLARA.level >= 5) {
        this.market.unsealBubble(st.id, dirSign > 0 ? 'UP' : 'DOWN');
      }
      const delta = dirSign * q.winStockPct;
      this.pushVfx('COIN_SHOWER', this.hero.x, this.hero.z, 0xfacc15, 22);
      this.pushSfx('COIN');
      this.fireMarketPulseInCombat({ [st.id]: delta });
      const headline = `📸 克拉拉独家头条引爆全城！${st.name}${delta > 0 ? '狂飙' : '跳水'}，入账奖金 ${formatCnCoins(q.bounty)}！`;
      this.market.pushFlashNews(headline, delta >= 0 ? 'UP' : 'DOWN', st.id);
      this.pushFloat(this.hero.x, this.hero.z, `抓拍成功！+${formatCnCoins(q.bounty)}`, '#4ade80');
    } else {
      const delta = -dirSign * q.failStockPct;
      this.screenShake = Math.max(this.screenShake, 0.25);
      this.pushSfx('STOCK_PULSE_BAD');
      this.fireMarketPulseInCombat({ [st.id]: delta });
      const headline = `💥 抓拍翻车被公关反咬！${st.name}反向波动 ${Math.round(q.failStockPct * 100)}%！`;
      this.market.pushFlashNews(headline, delta >= 0 ? 'UP' : 'DOWN', st.id);
      this.pushFloat(this.hero.x, this.hero.z, '抓拍翻车！行情反噬！', '#f87171');
    }
  }

  // === 大盘熔断 5秒全局子弹时间 & 量化飞弹钩子 ===

  public triggerCircuitBreaker(reason = '⚡ 大盘熔断！全局子弹时间开启！'): void {
    if (this.circuitBreakerCd > 0) return;
    this.circuitBreakerTimer = this.narrative.getCircuitBreakerDuration();
    this.circuitBreakerCd = 9.5;
    if (this.activeBoons.has('b_circuit_master')) {
      this.hero.skillCd = 0;
    }
    this.screenShake = Math.max(this.screenShake, 0.32);
    this.pushVfx('CIRCUIT_PULSE', this.hero.x, this.hero.z, 0xfacc15, 26, 4.5);
    this.pushSfx('CIRCUIT_BREAKER');
    this.pushFloat(this.hero.x, this.hero.z - 1.1, reason, '#fde047');
  }

  private spawnQuantMissiles(count = 2): void {
    if (this.phase !== 'RAID_COMBAT' || this.enemies.length === 0) return;
    const dmg = Math.max(18, Math.round(this.currentWeaponStats.finalDamage * 0.62));
    for (let i = 0; i < count; i++) {
      const ang = -Math.PI / 2 + (i - (count - 1) / 2) * 0.55;
      this.projectiles.push({
        id: this.nextEntityId++,
        fromHero: true,
        kind: 'ROCKET',
        x: this.hero.x + Math.cos(ang) * 0.6,
        z: this.hero.z + Math.sin(ang) * 0.6,
        vx: Math.cos(ang) * 11.5,
        vz: Math.sin(ang) * 11.5,
        radius: 1.25,
        damage: dmg,
        ttl: 1.8,
        maxTtl: 1.8,
        pierce: false,
        homing: true
      });
    }
  }

  private fireMarketPulseInCombat(impacts: Partial<Record<StockId, number>>): void {
    const notices = this.market.tick(impacts, true, this.narrative.getMaxMarginLossRatio());
    this.applyMarketNotices(notices);
    const mainDelta = Math.abs(impacts[this.raidStockId] ?? 0);
    if (mainDelta >= 0.05) {
      this.triggerCircuitBreaker('⚡ 盘面剧震触发大盘熔断！全场慢放！');
    }
    if (this.activeBoons.has('b_quant_missiles')) {
      this.spawnQuantMissiles(2);
    }
    this.narrative.syncRivalsWithMarket(this.market, this.raidStockId);
  }

  // === 三段式紧凑下本（Wave 1 早盘 -> 午休安全屋 -> 宿敌截杀/Wave 2 午盘Boss -> 残血黑钱/斩杀谈判） ===

  public startRaid(stockId: StockId, intent: RaidIntent): { ok: boolean; msg: string } {
    const st = this.market.stocks[stockId];
    if (!st || !st.unlocked || st.stDelisted) return { ok: false, msg: '该企业尚未上市或已退市' };

    if (st.isFinalCompany) {
      const vs = this.getVictoryStatus();
      if (!vs.readyForFinalBoss && !this.endlessMode) {
        const lacks: string[] = [];
        if (!vs.tierOk) lacks.push('需推进至第 5 幕终局');
        if (!vs.equityOk) lacks.push(`净资产需达 ${formatCnCoins(vs.targetEquity)}`);
        if (!vs.loanOk) lacks.push('需结清莉莉丝小金库欠款');
        return { ok: false, msg: `进攻魔王城总部条件未满：${lacks.join('，')}` };
      }
    } else if (this.raidsLeftToday <= 0) {
      return { ok: false, msg: '今日 2 次下本行动已用完，收盘进入下一交易日即可恢复！' };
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
      bribeIncome: 0,
      paparazziReward: 0,
      medicalFee: 0
    };
    this.hitstopTimer = 0;
    this.heroHitStockCd = 0;
    this.circuitBreakerTimer = 0;
    this.circuitBreakerCd = 0;
    this.redlineCombo = 0;
    this.insiderDeathSaveReady = false;
    this.pendingAmbushRival = null;
    this.ambushFoughtThisRaid = false;
    this.lastRaidDefeat = null;
    this.lastRaidHarvest = null;
    this.activeBoons.clear();
    this.boonRerollsLeft = 1;

    this.hero.maxShield = this.narrative.npcs.OLD_MO.level >= 5 ? 135 : 100;
    this.hero.hp = this.hero.maxHp;
    this.hero.shield = this.hero.maxShield;
    this.hero.dashCharges = 2;
    this.hero.dashCritReady = false;
    this.hero.skillCd = 0;

    if (this.onboarding.unlockStage >= 3) {
      this.market.addCartelHeat(intent === 'DUMP' ? 10 : 5);
    }

    if (this.onboarding.active && this.onboarding.step === 'START_RAID') {
      this.onboarding.step = 'FIRST_COMBAT';
    }

    if (this.currentWeaponStats.isLimitFrenzy) {
      this.achievements.unlock('limit_frenzy');
    }

    this.enterRaidWave(1);
    return {
      ok: true,
      msg: `杀入【${st.name}】：${intent === 'DUMP' ? '早盘砸厂行动' : '早盘护盘行动'}`
    };
  }

  public enterNoonHub(): void {
    this.enemies = [];
    this.projectiles = [];
    this.props = [];
    this.telegraphs = [];
    this.hazards = [];
    this.hero.hp = Math.min(this.hero.maxHp, this.hero.hp + Math.round(this.hero.maxHp * 0.35));
    this.hero.shield = Math.min(this.hero.maxShield, this.hero.shield + Math.round(this.hero.maxShield * 0.6));

    const st = this.market.stocks[this.raidStockId];
    this.pendingAmbushRival =
      st.isFinalCompany || this.onboarding.unlockStage < 3
        ? null
        : this.narrative.pickAmbushRival(this.raidStockId, this.raidIntent, this.market.cartelHeat);

    if (this.pendingAmbushRival) {
      this.narrative.pushPager(
        this.pendingAmbushRival.name,
        this.pendingAmbushRival.icon,
        '⚔️ 堵门截杀警告',
        this.pendingAmbushRival.ambushLine,
        'ALERT',
        this.raidStockId
      );
      this.pushSfx('PAGER_BEEP');
    } else {
      this.pushSfx('BELL_RING');
    }

    this.phase = 'RAID_NOON_HUB';
  }

  public proceedFromNoonHub(): void {
    if (this.phase !== 'RAID_NOON_HUB') return;
    if (this.pendingAmbushRival && !this.ambushFoughtThisRaid) {
      this.ambushFoughtThisRaid = true;
      this.enterRaidWave(3);
      return;
    }
    this.enterRaidWave(2);
  }

  public enterRaidWave(wave: 1 | 2 | 3): void {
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
    const act = this.market.rankTier;
    this.raidStageTheme = wave === 3 ? 'ARENA' : st.stageTheme;

    const enterColors: Record<StageTheme, number> = {
      MINE: 0xf97316,
      SWAMP: 0xa855f7,
      VAULT: 0xfacc15,
      HQ: 0x38bdf8,
      ARENA: 0xef4444
    };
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
            hp: 95 + act * 35,
            maxHp: 95 + act * 35,
            alive: true
          },
          {
            id: this.nextEntityId++,
            kind: act >= 3 ? 'VAULT_SAFE' : 'BARREL',
            label: `${st.name}核心库（砸碎打跌股价）`,
            friendly: false,
            x: 4.6,
            z: -0.8,
            radius: 0.85,
            hp: 85 + act * 35,
            maxHp: 85 + act * 35,
            alive: true
          }
        );
        this.pushFloat(0, -1.8, `早盘开战：砸碎红圈设施把【${st.name}】打下去！`, '#f87171');
      } else {
        this.props.push({
          id: this.nextEntityId++,
          kind: 'CART',
          label: `${st.name}核心资产车（保护它拉涨股价）`,
          friendly: true,
          x: 0,
          z: 0.6,
          radius: 1.05,
          hp: 280 + act * 55,
          maxHp: 280 + act * 55,
          alive: true
        });
        this.pushFloat(0, -1.8, `早盘开战：保护绿圈资产车拉涨【${st.name}】！`, '#4ade80');
      }

      if (act === 1) {
        this.spawnEnemy('SLIME', -5.2, -3.2, act);
        this.spawnEnemy('SLIME', 5.2, -3.2, act);
        this.spawnEnemy('MINER', -2.4, -4.0, act);
        this.spawnEnemy('MINER', 2.4, -4.0, act);
      } else if (act === 2) {
        this.spawnEnemy('ZOMBIE', -5.0, -3.0, act);
        this.spawnEnemy('ZOMBIE', 5.0, -3.0, act);
        this.spawnEnemy('SKELETON', -2.5, -4.2, act);
        this.spawnEnemy('HEALER_ACOLYTE', 0, -4.5, act);
        this.spawnEnemy('SKELETON', 2.5, -4.2, act);
      } else if (act === 3) {
        this.spawnEnemy('GOLD_GOLEM', -3.6, -2.8, act);
        this.spawnEnemy('GOLD_GOLEM', 3.6, -2.8, act);
        this.spawnEnemy('VAULT_GUNNER', -6.0, -4.2, act);
        this.spawnEnemy('VAULT_GUNNER', 6.0, -4.2, act);
        this.spawnEnemy('SHADOW_ASSASSIN', 0, -4.0, act);
      } else {
        this.spawnEnemy('MARKET_GUARD', -3.2, -3.2, act);
        this.spawnEnemy('VAULT_GUNNER', 5.4, -4.0, act);
        this.spawnEnemy('SHADOW_ASSASSIN', -5.4, -3.8, act);
        this.spawnEnemy('HEALER_ACOLYTE', 0, -4.6, act);
        this.spawnEnemy('GOLD_GOLEM', 3.0, -2.6, act);
      }

      if (this.activePaparazzi && this.activePaparazzi.status === 'PENDING' && this.activePaparazzi.kind === 'ELITE_HUNT') {
        const eliteId = this.nextEntityId++;
        this.activePaparazzi.eliteEnemyId = eliteId;
        this.activePaparazzi.timer = 20;
        this.activePaparazzi.activeTimer = true;
        const guardHp = 310 + act * 100;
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
        this.pushFloat(0, -2.4, '📸 抓拍目标保镖现身！20 秒内斩杀！', '#fde047');
      }
      return;
    }

    // 第 3 波（前哨突袭）：龙虎榜明星游资宿敌拦路截杀战！
    if (wave === 3 && this.pendingAmbushRival) {
      const r = this.pendingAmbushRival;
      const rivalMaxHp = 980 + act * 480;
      let startHp = rivalMaxHp;
      if (this.narrative.hasShadowAmbushPrestrike()) {
        startHp = Math.round(rivalMaxHp * 0.65);
      }

      this.enemies.push({
        id: this.nextEntityId++,
        kind: 'BOSS_RIVAL',
        x: 0,
        z: -2.6,
        vx: 0,
        vz: 0,
        radius: 1.32,
        hp: startHp,
        maxHp: rivalMaxHp,
        stunTimer: this.narrative.hasShadowAmbushPrestrike() ? 1.1 : 0,
        attackCd: 1.0,
        hitFlash: this.narrative.hasShadowAmbushPrestrike() ? 0.35 : 0,
        rivalCapeColor: r.capeColor,
        customLabel: r.name,
        bossState: 'IDLE',
        bossStateTimer: 0.9,
        bossSkillIdx: 0,
        phase2Triggered: false,
        phase3Triggered: true,
        goldShieldHp: 0,
        goldShieldMax: 0,
        bossLastHpMilestone: 10
      });

      this.pushFloat(0, -2.6, `⚔️ ${r.name} 破门截杀！${r.ambushLine}`, '#f87171');
      if (this.narrative.hasShadowAmbushPrestrike()) {
        this.pushVfx('SLASH_SCAR', 0, -2.6, 0xc084fc, 16, 2.8);
        this.pushSfx('CRIT');
        this.pushFloat(0, -3.5, '🌑 盟友「影」暗影背刺先手削掉宿敌 35% 血量！', '#c084fc');
      }
      return;
    }

    // 第 2 波：午盘守关大老板决战
    const hpByAct = [0, 1350, 2000, 2900, 3900, 5400];
    const shieldByAct = [0, 340, 500, 700, 920, 1200];
    const isShortHunter = !st.isFinalCompany && this.raidIntent === 'PUMP';
    const bossKind: BossKind = isShortHunter ? 'BOSS_SHORT_HUNTER' : st.bossKind;
    const bossHp = st.isFinalCompany ? 5400 : isShortHunter ? Math.round(hpByAct[act] * 0.92) : hpByAct[act];
    const shieldMax = st.isFinalCompany ? 1200 : shieldByAct[act];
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
      isShortHunter ? `🕶️ 财阀空头现身：${bossName}！` : `🔥 午盘决战：${bossName}！`,
      isShortHunter ? '#c084fc' : '#fde047'
    );
  }

  private spawnEnemy(kind: Exclude<EnemyKind, BossKind>, x: number, z: number, act: number): void {
    const scale = 1 + (act - 1) * 0.24;
    const baseHp: Record<Exclude<EnemyKind, BossKind>, number> = {
      SLIME: 82,
      MINER: 125,
      ZOMBIE: 110,
      SKELETON: 150,
      HEALER_ACOLYTE: 135,
      VAULT_GUNNER: 170,
      GOLD_GOLEM: 250,
      SHADOW_ASSASSIN: 160,
      MARKET_GUARD: 340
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
    if (boonId === 'b_insider_shield') {
      this.hero.maxShield += 70;
      this.hero.shield = this.hero.maxShield;
      this.insiderDeathSaveReady = true;
    }
    this.enterNoonHub();
  }

  public rerollRaidBoons(): { ok: boolean; msg: string } {
    if (this.boonRerollsLeft <= 0) return { ok: false, msg: '本场换牌机会已用完' };
    const cost = this.boonRerollCost;
    if (this.market.cash < cost) return { ok: false, msg: `金币不足（换牌需 ${formatCnCoins(cost)}）` };
    this.market.cash = +(this.market.cash - cost).toFixed(2);
    this.boonRerollsLeft -= 1;
    return { ok: true, msg: '已刷新 3 张金融邪道神卡！' };
  }

  /**
   * 残血老板谈判终极抉择：
   * - SLAY_EXPOSURE（真刀斩杀曝光黑料）：掉落黑幕铁证 + 引爆上下游多空双杀跳空 + 涨财阀警戒度
   * - TAKE_BRIBE（收封口费放水养寇）：拿高额免税黑金 + 反向护盘拉升 + 降警戒度（记入养寇次数）
   */
  public resolveRaidBossChoice(action: 'SLAY_EXPOSURE' | 'TAKE_BRIBE'): void {
    const st = this.market.stocks[this.raidStockId];
    const cat = this.market.getCatalogItem(st.id);
    const rule = BOSS_CHAIN_REACTIONS[st.id];
    const doubleMult = this.activeBoons.has('b_bribe_double') ? 2 : 1;
    const extraPunch = this.activeBoons.has('b_bubble_blower') ? 0.04 : 0;
    const noraRustBonus = st.id === 'rust' && this.narrative.npcs.NORA.level >= 3 ? 0.04 : 0;

    const bounty = getRaidBountyByTier(this.market.rankTier) * doubleMult;
    let bribeGold = 0;
    let evidenceDropped = undefined;

    const impacts: Partial<Record<StockId, number>> = {};
    const linkedImpacts: LinkedStockImpact[] = [];
    const notices: MarketNotice[] = [];

    if (action === 'SLAY_EXPOSURE') {
      this.narrative.bossesSlainCount += 1;
      if (this.onboarding.unlockStage >= 3) {
        this.market.addCartelHeat(20);
      }
      const selfMove =
        rule.slaySelfPct + (rule.slaySelfPct >= 0 ? extraPunch + noraRustBonus : -extraPunch);
      this.market.unsealBubble(st.id, selfMove >= 0 ? 'UP' : 'DOWN', notices);
      impacts[st.id] = selfMove;

      for (const peer of rule.slayPeerImpacts) {
        const pst = this.market.stocks[peer.stockId];
        if (pst && pst.unlocked && !pst.stDelisted) {
          this.market.unsealBubble(pst.id, peer.pct >= 0 ? 'UP' : 'DOWN', notices);
          impacts[pst.id] = peer.pct;
          linkedImpacts.push({
            stockId: pst.id,
            stockName: pst.name,
            stockIcon: pst.icon,
            deltaPct: peer.pct
          });
        }
      }

      // 掉落四大黑幕铁证
      const dropCandidate =
        cat.evidenceDrop ??
        ((st.id === 'boom' || st.id === 'crow') && !this.narrative.evidences.has('ev_chimera_ipo')
          ? 'ev_chimera_ipo'
          : undefined);
      if (dropCandidate && this.narrative.collectEvidence(dropCandidate)) {
        evidenceDropped = dropCandidate;
      }

      this.market.pushFlashNews(cat.bossSlayHeadline, selfMove >= 0 ? 'UP' : 'DOWN', st.id);
    } else {
      this.narrative.collusionCount += 1;
      if (this.onboarding.unlockStage >= 3) {
        this.market.addCartelHeat(-12);
      }
      bribeGold = rule.bribeBaseGold * doubleMult;
      const selfMove = rule.bribeSelfPct + (rule.bribeSelfPct >= 0 ? extraPunch : -extraPunch);
      this.market.unsealBubble(st.id, selfMove >= 0 ? 'UP' : 'DOWN', notices);
      impacts[st.id] = selfMove;

      for (const peer of rule.bribePeerImpacts) {
        const pst = this.market.stocks[peer.stockId];
        if (pst && pst.unlocked && !pst.stDelisted) {
          impacts[pst.id] = peer.pct;
          linkedImpacts.push({
            stockId: pst.id,
            stockName: pst.name,
            stockIcon: pst.icon,
            deltaPct: peer.pct
          });
        }
      }

      this.market.pushFlashNews(cat.bossBribeHeadline, selfMove >= 0 ? 'UP' : 'DOWN', st.id);
    }

    this.market.cash = +(this.market.cash + bounty + bribeGold).toFixed(2);
    this.raidLedger.bounty = +(this.raidLedger.bounty + bounty).toFixed(2);
    this.raidLedger.bribeIncome = +(this.raidLedger.bribeIncome + bribeGold).toFixed(2);
    this.market.stats.raidsCompleted += 1;

    notices.push(...this.market.tick(impacts, true, this.narrative.getMaxMarginLossRatio()));
    this.applyMarketNotices(notices);
    this.narrative.syncRivalsWithMarket(this.market, st.id);

    // 若本次冲击攻破的是终局【魔王城控股】，直接结算三大终局分支！
    if (st.isFinalCompany) {
      this.chairmanDefeated = true;
      this.market.cash = +(this.market.cash + 150_000_000).toFixed(2);
      this.lastEndingReport = this.narrative.evaluateEnding(this.market, action);
      this.pushSfx('VICTORY');
      this.phase = 'VICTORY';
      return;
    }

    const isBubbleOverdrive = this.market.isInBubbleOverdrive(st.id);
    const isLimitHit = isBubbleOverdrive || this.market.isLimitUp(st.id) || this.market.isLimitDown(st.id);
    if (isBubbleOverdrive) this.achievements.unlock('bubble_surfer');
    this.pushSfx(isBubbleOverdrive ? 'BUBBLE_OVERDRIVE' : isLimitHit ? 'LIMIT_ALARM' : 'COIN');

    this.lastRaidHarvest = {
      stockId: st.id,
      stockName: st.name,
      stockIcon: st.icon,
      entryIntent: this.raidIntent,
      action,
      bossDisplayName: st.bossName,
      startPrice: this.raidStartPrice || st.prevClose,
      endPrice: st.price,
      bounty,
      bribeGold,
      isLimitHit,
      isBubbleOverdrive,
      limitBonusRate: isBubbleOverdrive ? 0.25 : isLimitHit ? 0.15 : 0,
      evidenceDropped,
      linkedImpacts,
      ledger: { ...this.raidLedger }
    };

    if (this.onboarding.active && this.onboarding.step === 'FIRST_COMBAT') {
      this.onboarding.step = 'HARVEST_CLOSE';
    }

    if (this.phase !== 'MARGIN_CALL') {
      this.phase = 'RAID_HARVEST';
    } else {
      this.returnPhaseAfterMarginCall = 'RAID_HARVEST';
    }
  }

  public finishCurrentDay(): void {
    this.pushSfx('BELL_RING');
    this.phase = 'DAY_SUMMARY';
  }

  public startNextDay(): MarketNotice[] {
    for (const pos of this.market.positions) {
      const st = this.market.stocks[pos.stockId];
      if (!st) continue;
      if (getPositionPnL(pos, st.price) / Math.max(1, pos.margin) <= -0.4) {
        this.achievements.unlock('diamond_hands');
        break;
      }
    }

    // 先核验本幕催债死线是否到期！
    const deadlineCheck = this.market.checkAndSettleActDeadlineOnClose();
    if (!deadlineCheck.survived) {
      this.lastGameOverReason = deadlineCheck.failReason ?? '未能按期缴清本幕催债死线款，被黑衣打手拖上天台清算！';
      this.pushSfx('DEFEAT');
      this.phase = 'GAME_OVER';
      return deadlineCheck.notices;
    }

    // 第 5 幕终局达标也可直接结算资本大鳄胜利
    if (!this.endlessMode && this.market.rankTier === 5 && this.market.day >= this.market.getActConfig().deadlineDay) {
      if (this.market.getNetEquity() >= VICTORY_EQUITY_TARGET) {
        this.lastEndingReport = this.narrative.evaluateEnding(this.market, 'TAKE_BRIBE');
        this.pushSfx('VICTORY');
        this.phase = 'VICTORY';
        return deadlineCheck.notices;
      }
    }

    const autoVerify = this.narrative.shouldAutoVerifyDailyTip();
    const notices = [...deadlineCheck.notices, ...this.market.startNewTradingDay(autoVerify)];
    this.raidsLeftToday = this.maxRaidsPerDay;
    this.activePaparazzi = null;
    this.hallTickAccum = 0;

    if (this.market.isBankrupt(this.raidsLeftToday, this.narrative.getLoanLimitBonusMult())) {
      this.lastGameOverReason = '负债累累且已无本金周转……';
      this.phase = 'GAME_OVER';
      return notices;
    }

    if (this.onboarding.active) {
      this.onboarding.active = false;
      this.onboarding.step = 'DONE';
      if (this.marketSpeed === 0) this.marketSpeed = 1;
    }

    this.narrative.onNewDay(this.market);
    this.syncUnlockStageProgression();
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

  // === 自动锁敌与技能 ===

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
    this.hero.maxShield = 100;
    this.hero.hp = this.hero.maxHp;
    this.hero.shield = this.hero.maxShield;
    this.lastRaidDefeat = null;
    if (this.market.isBankrupt(this.raidsLeftToday, this.narrative.getLoanLimitBonusMult())) {
      this.phase = 'GAME_OVER';
    } else {
      this.phase = 'TRADING_HALL';
    }
  }

  public triggerDash(moveX: number, moveZ: number): void {
    if (this.phase !== 'RAID_COMBAT') return;
    if (this.hero.dashCharges <= 0 || this.hero.dashActiveTimer > 0) return;
    this.hero.dashCharges -= 1;
    this.hero.dashActiveTimer = 0.18;
    this.hero.invulnTimer = 0.32;
    const len = Math.hypot(moveX, moveZ);
    const dx = len > 0.01 ? moveX / len : Math.cos(this.hero.aimAngle);
    const dz = len > 0.01 ? moveZ / len : Math.sin(this.hero.aimAngle);
    this.hero.vx = dx * 18.8;
    this.hero.vz = dz * 18.8;
    this.pushVfx('DASH_DUST', this.hero.x, this.hero.z, 0xe2e8f0, 8);
    this.pushSfx('DASH');

    if (this.activeBoons.has('b_dash_insider')) {
      this.hero.dashCritReady = true;
    }

    // 直播带货王：翻滚贴近敌人或敌弹时顺势推盘 + 回盾
    if (this.activeBoons.has('b_stream_pump') && this.dashStreamCd <= 0) {
      const nearThreat =
        this.enemies.some((e) => Math.hypot(e.x - this.hero.x, e.z - this.hero.z) <= 3.6) ||
        this.projectiles.some((p) => !p.fromHero && Math.hypot(p.x - this.hero.x, p.z - this.hero.z) <= 3.0);
      if (nearThreat) {
        this.dashStreamCd = 2.0;
        this.hero.shield = Math.min(this.hero.maxShield, this.hero.shield + 14);
        const move = this.raidIntent === 'DUMP' ? -0.015 : 0.015;
        this.fireMarketPulseInCombat({ [this.raidStockId]: move });
        this.pushFloat(this.hero.x, this.hero.z, '📹 擦弹带货！推盘 1.5% +14盾！', '#38bdf8');
      }
    }
  }

  public performPrimaryAttack(aimWorldX?: number, aimWorldZ?: number): void {
    if (this.phase !== 'RAID_COMBAT' || this.hero.attackCd > 0) return;
    const w = this.currentWeapon;
    const stats = this.currentWeaponStats;
    const awakened = stats.mutationTier === 'BUBBLE_AWAKENED';
    if (awakened) this.achievements.unlock('limit_frenzy');

    let dmg = stats.finalDamage;
    if (this.circuitBreakerTimer > 0) {
      if (this.activeBoons.has('b_circuit_master')) dmg = Math.round(dmg * 1.45);
      if (this.narrative.hasOldMoExecuteCrit()) dmg = Math.round(dmg * 1.35);
    }
    if (this.hero.dashCritReady) {
      this.hero.dashCritReady = false;
      dmg = Math.round(dmg * 1.75);
    }

    const dirX = Math.cos(this.hero.aimAngle);
    const dirZ = Math.sin(this.hero.aimAngle);
    const spdMult = stats.attackSpeedMult;

    if (w.kind === 'SWORD') {
      this.hero.attackCd = 0.42 / spdMult;
      this.hero.swingVisualTimer = 0.22;
      this.hero.swingCombo = (this.hero.swingCombo + 1) % 3;
      this.pushSfx('ATTACK_SWORD');
      const reach = 2.6 * stats.visualScale;
      this.hitMeleeCone(reach, awakened ? -0.2 : 0.18, Math.round(dmg * (this.hero.swingCombo === 2 ? 1.3 : 1.0)), true, 5.4);
      if (awakened) {
        for (const offset of [-0.14, 0.14]) {
          const ang = this.hero.aimAngle + offset;
          this.projectiles.push({
            id: this.nextEntityId++,
            fromHero: true,
            kind: 'SLASH_WAVE',
            x: this.hero.x + Math.cos(ang) * 1.0,
            z: this.hero.z + Math.sin(ang) * 1.0,
            vx: Math.cos(ang) * 15.5,
            vz: Math.sin(ang) * 15.5,
            radius: 2.5,
            damage: Math.round(dmg * 0.72),
            ttl: 1.0,
            maxTtl: 1.0,
            pierce: true
          });
        }
      }
    } else if (w.kind === 'DAGGER') {
      this.hero.attackCd = (awakened ? 0.14 : 0.18) / spdMult;
      this.hero.swingVisualTimer = 0.12;
      this.hero.swingCombo = (this.hero.swingCombo + 1) % 4;
      this.pushSfx('ATTACK_DAGGER');
      const critDmg = awakened ? Math.round(dmg * 1.32) : dmg;
      if (awakened) {
        this.pushVfx('SLASH_SCAR', this.hero.x + dirX * 1.3, this.hero.z + dirZ * 1.3, 0xc084fc, 6, 1.8);
      }
      this.hitMeleeCone(2.25 * stats.visualScale, awakened ? -0.1 : 0.22, critDmg, false, 3.0);
    } else if (w.kind === 'STAFF') {
      this.hero.attackCd = 0.4 / spdMult;
      this.pushSfx('ATTACK_STAFF');
      const tx = Math.max(-this.halfW + 1, Math.min(this.halfW - 1, aimWorldX ?? this.hero.x + dirX * 4.5));
      const tz = Math.max(-this.halfH + 1, Math.min(this.halfH - 1, aimWorldZ ?? this.hero.z + dirZ * 4.5));
      const count = awakened ? 3 : 1;
      for (let i = 0; i < count; i++) {
        const ox = count > 1 ? (i - 1) * 1.35 : 0;
        this.projectiles.push({
          id: this.nextEntityId++,
          fromHero: true,
          kind: 'HOLY_PILLAR',
          x: Math.max(-this.halfW + 1, Math.min(this.halfW - 1, tx + ox)),
          z: tz,
          vx: 0,
          vz: 0,
          radius: awakened ? 2.25 : 1.85,
          damage: count > 1 ? Math.round(dmg * 0.78) : dmg,
          ttl: 0.2,
          maxTtl: 0.2,
          pierce: true
        });
      }
    } else if (w.kind === 'KATANA') {
      this.hero.attackCd = 0.28 / spdMult;
      this.hero.swingVisualTimer = 0.16;
      this.hero.swingCombo = (this.hero.swingCombo + 1) % 3;
      this.pushSfx('ATTACK_SWORD');
      this.hitMeleeCone(2.85 * stats.visualScale, -0.05, dmg, true, 4.5);
      if (awakened || this.hero.swingCombo === 2) {
        this.projectiles.push({
          id: this.nextEntityId++,
          fromHero: true,
          kind: 'SLASH_WAVE',
          x: this.hero.x + dirX * 1.0,
          z: this.hero.z + dirZ * 1.0,
          vx: dirX * 17.0,
          vz: dirZ * 17.0,
          radius: 2.35,
          damage: Math.round(dmg * 0.8),
          ttl: 0.85,
          maxTtl: 0.85,
          pierce: true
        });
      }
    } else {
      // GUN 地精火枪 / 六管加特林火箭炮
      this.hero.attackCd = (awakened ? 0.19 : 0.31) / spdMult;
      this.hero.swingVisualTimer = 0.14;
      this.pushSfx('ATTACK_GUN');
      if (awakened) {
        for (let i = -1; i <= 1; i++) {
          const ang = this.hero.aimAngle + i * 0.18;
          this.projectiles.push({
            id: this.nextEntityId++,
            fromHero: true,
            kind: 'ROCKET',
            x: this.hero.x + Math.cos(ang) * 0.8,
            z: this.hero.z + Math.sin(ang) * 0.8,
            vx: Math.cos(ang) * 14.0,
            vz: Math.sin(ang) * 14.0,
            radius: 1.65,
            damage: Math.round(dmg * 0.75),
            ttl: 1.35,
            maxTtl: 1.35,
            pierce: false,
            homing: true
          });
        }
      } else {
        const ang = this.hero.aimAngle + (Math.random() - 0.5) * 0.05;
        this.projectiles.push({
          id: this.nextEntityId++,
          fromHero: true,
          kind: 'GRENADE',
          x: this.hero.x + Math.cos(ang) * 0.8,
          z: this.hero.z + Math.sin(ang) * 0.8,
          vx: Math.cos(ang) * 13.5,
          vz: Math.sin(ang) * 13.5,
          radius: 1.48,
          damage: dmg,
          ttl: 0.85,
          maxTtl: 0.85,
          pierce: false
        });
      }
    }

    // 五十倍疯狗词条：持仓杠杆每 10 倍额外劈出连锁闪电
    if (this.activeBoons.has('b_leverage_lightning') && this.enemies.length > 0) {
      const maxLev = Math.max(
        0,
        ...this.market.positions.filter((p) => p.stockId === this.raidStockId).map((p) => p.leverage)
      );
      const bolts = Math.min(5, Math.floor(maxLev / 10));
      if (bolts > 0) {
        const boltDmg = Math.max(12, Math.round(dmg * 0.34));
        for (let b = 0; b < bolts; b++) {
          const target = this.enemies[b % this.enemies.length];
          if (target && target.hp > 0) {
            this.pushVfx('CRIT_SPARK', target.x, target.z, 0x38bdf8, 8);
            this.damageEnemy(target, boltDmg, false, 0, 0, 1.0, true);
          }
        }
      }
    }
  }

  public performRightSkill(targetX: number, targetZ: number): void {
    if (this.phase !== 'RAID_COMBAT' || this.hero.skillCd > 0) return;
    const w = this.currentWeapon;
    const stats = this.currentWeaponStats;
    const awakened = stats.mutationTier === 'BUBBLE_AWAKENED';
    const dmg = stats.finalDamage;
    const tx = Math.max(-this.halfW + 1, Math.min(this.halfW - 1, targetX));
    const tz = Math.max(-this.halfH + 1, Math.min(this.halfH - 1, targetZ));

    if (w.kind === 'SWORD') {
      this.hero.skillCd = 5.0;
      this.hero.skillMaxCd = 5.0;
      const drops = awakened ? [-1.8, 0, 1.8] : [0];
      for (const ox of drops) {
        this.projectiles.push({
          id: this.nextEntityId++,
          fromHero: true,
          kind: 'ANVIL_DROP',
          x: Math.max(-this.halfW + 1, Math.min(this.halfW - 1, tx + ox)),
          z: tz,
          vx: 0,
          vz: 0,
          radius: 2.85,
          damage: Math.round(dmg * (awakened ? 1.8 : 2.2)),
          ttl: 0.28,
          maxTtl: 0.28,
          pierce: true
        });
      }
      this.pushFloat(tx, tz, awakened ? '🔥 涨停三连天锤！' : '⚒️ 重锤天降！', '#fbbf24');
    } else if (w.kind === 'DAGGER') {
      const target = this.enemies[0];
      if (!target) return;
      this.hero.skillCd = 4.2;
      this.hero.skillMaxCd = 4.2;
      const ang = Math.atan2(target.z - this.hero.z, target.x - this.hero.x);
      this.hero.x = Math.max(-this.halfW + 1, Math.min(this.halfW - 1, target.x + Math.cos(ang) * 1.4));
      this.hero.z = Math.max(-this.halfH + 1, Math.min(this.halfH - 1, target.z + Math.sin(ang) * 1.4));
      this.hero.invulnTimer = 0.4;
      const hadShield = !!(target.goldShieldHp && target.goldShieldHp > 0);
      this.damageEnemy(target, Math.round(dmg * 2.6), true, Math.cos(ang), Math.sin(ang));
      if (target.hp <= 0 || (hadShield && (!target.goldShieldHp || target.goldShieldHp <= 0))) {
        this.hero.skillCd = 0;
        this.pushFloat(this.hero.x, this.hero.z, '🗡️ 背刺斩杀，冷却重置！', '#c084fc');
      } else {
        this.pushFloat(this.hero.x, this.hero.z, '🗡️ 暗影背刺！', '#c084fc');
      }
    } else if (w.kind === 'STAFF') {
      this.hero.skillCd = 5.5;
      this.hero.skillMaxCd = 5.5;
      this.hero.shield = Math.min(this.hero.maxShield, this.hero.shield + 45);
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
          radius: 2.25,
          damage: Math.round(dmg * 1.55),
          ttl: 0.28,
          maxTtl: 0.28,
          pierce: true
        });
      }
      this.pushFloat(tx, tz, '🪄 圣光轰炸 +45 护盾！', '#fde047');
    } else if (w.kind === 'KATANA') {
      this.hero.skillCd = 4.6;
      this.hero.skillMaxCd = 4.6;
      const ang = Math.atan2(tz - this.hero.z, tx - this.hero.x);
      const startX = this.hero.x;
      const startZ = this.hero.z;
      const endX = Math.max(-this.halfW + 1, Math.min(this.halfW - 1, startX + Math.cos(ang) * 8.5));
      const endZ = Math.max(-this.halfH + 1, Math.min(this.halfH - 1, startZ + Math.sin(ang) * 8.5));
      this.hero.x = endX;
      this.hero.z = endZ;
      this.hero.invulnTimer = 0.45;
      this.pushVfx('SLASH_SCAR', (startX + endX) / 2, (startZ + endZ) / 2, 0xfacc15, 18, 3.2);
      this.pushSfx('CRIT');
      for (const e of [...this.enemies]) {
        // 判定直线路径宽度 2.2 内所有敌人
        const ux = Math.cos(ang);
        const uz = Math.sin(ang);
        const rx = e.x - startX;
        const rz = e.z - startZ;
        const proj = rx * ux + rz * uz;
        const perp = Math.abs(-uz * rx + ux * rz);
        if (proj >= -1.0 && proj <= 9.5 && perp <= 2.2 + e.radius) {
          this.damageEnemy(e, Math.round(dmg * 2.5), true, ux, uz, 5.0);
        }
      }
      if (awakened) {
        const move = this.raidIntent === 'DUMP' ? -0.02 : 0.02;
        this.fireMarketPulseInCombat({ [this.raidStockId]: move });
      }
      this.pushFloat(endX, endZ, '⚡ 疾风居合一闪！', '#fde047');
    } else {
      this.hero.skillCd = 5.4;
      this.hero.skillMaxCd = 5.4;
      for (let i = -3; i <= 3; i++) {
        const ang = this.hero.aimAngle + i * 0.16;
        this.projectiles.push({
          id: this.nextEntityId++,
          fromHero: true,
          kind: awakened ? 'ROCKET' : 'GRENADE',
          x: this.hero.x,
          z: this.hero.z,
          vx: Math.cos(ang) * 13.8,
          vz: Math.sin(ang) * 13.8,
          radius: 1.55,
          damage: Math.round(dmg * 0.95),
          ttl: 0.9,
          maxTtl: 0.9,
          pierce: false,
          homing: awakened
        });
      }
      this.hero.vx = -Math.cos(this.hero.aimAngle) * 14;
      this.hero.vz = -Math.sin(this.hero.aimAngle) * 14;
      this.hero.invulnTimer = 0.28;
      this.pushFloat(this.hero.x, this.hero.z, '💥 全弹齐射后跳！', '#fb923c');
    }

    if (this.activeBoons.has('b_skill_overclock')) {
      if (this.hero.skillCd > 0) {
        this.hero.skillCd = +(this.hero.skillCd * 0.62).toFixed(2);
        this.hero.skillMaxCd = +(this.hero.skillMaxCd * 0.62).toFixed(2);
      }
      const move = this.raidIntent === 'DUMP' ? -0.01 : 0.01;
      this.fireMarketPulseInCombat({ [this.raidStockId]: move });
    }
  }

  private hitMeleeCone(reach: number, minCos: number, damage: number, heavyShieldBreak: boolean, knockback = 4.5): void {
    const dirX = Math.cos(this.hero.aimAngle);
    const dirZ = Math.sin(this.hero.aimAngle);
    for (const e of [...this.enemies]) {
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
    for (const e of [...this.enemies]) {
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
    const extra = this.activeBoons.has('b_bubble_blower') ? 0.04 : 0;

    if (prop.friendly) {
      this.pushVfx('PROP_SMASH', prop.x, prop.z, 0xef4444, 14);
      this.pushSfx('STOCK_PULSE_BAD');
      this.fireMarketPulseInCombat({ [st.id]: -0.035 });
      this.pushFloat(prop.x, prop.z, `资产车被毁！【${st.name}】下跌 3.5%！`, '#f87171');
    } else {
      const scale = ACT_REWARD_SCALE[this.market.rankTier] ?? 1;
      const bounty = 12_000 * scale;
      this.market.cash = +(this.market.cash + bounty).toFixed(2);
      this.raidLedger.combatDrops = +(this.raidLedger.combatDrops + bounty).toFixed(2);
      if (this.activeBoons.has('b_bubble_blower') || this.market.isLimitDown(st.id)) {
        if (this.market.unsealBubble(st.id, 'DOWN')) {
          this.achievements.unlock('bubble_surfer');
        }
      }
      const drop = -(0.04 + extra);
      this.pushVfx('PROP_SMASH', prop.x, prop.z, 0xfacc15, 14);
      this.pushVfx('COIN_SHOWER', prop.x, prop.z, 0xfde047, 16);
      this.pushSfx('STOCK_PULSE_GOOD');
      this.fireMarketPulseInCombat({ [st.id]: drop });
      if (!this.onboarding.firstPropSmashed) {
        this.onboarding.firstPropSmashed = true;
        this.firstPropCausalTimer = 3.2;
        this.firstPropCausalText = `💥 设施被砸 ▶ ${st.name}大跌 ▶ 买跌仓位正在暴赚！`;
      }
      this.pushFloat(
        prop.x,
        prop.z,
        `💥 砸毁设施！${st.name}猛跌 ${+(Math.abs(drop) * 100).toFixed(1)}% · +${formatCnCoins(bounty)}`,
        '#4ade80'
      );
      if (prop.kind === 'BARREL') {
        this.pushVfx('EXPLOSION', prop.x, prop.z, 0xf97316, 22, 3.0);
        this.dealRadialDamage(prop.x, prop.z, 3.2, 95, true);
      }
    }
  }

  public damageEnemy(
    e: EnemyEntity,
    rawDmg: number,
    heavyShieldBreak: boolean,
    kx: number,
    kz: number,
    knock = 4.5,
    fromSecondaryProc = false
  ): void {
    if (e.hp <= 0) return;
    let dmg = Math.round(rawDmg);
    if (this.activeBoons.has('b_execute_short') && (e.hp <= e.maxHp * 0.5 || e.stunTimer > 0)) {
      dmg = Math.round(dmg * 1.45);
    }
    e.hitFlash = 0.12;

    if (!fromSecondaryProc) {
      if (this.activeBoons.has('b_vampire_dividend')) {
        this.hero.shield = Math.min(this.hero.maxShield, this.hero.shield + 5);
      }
      // 浮亏红温背水狂暴：无伤连击攒满直接触发【绝境带货撬板】救仓！
      if (this.currentWeaponStats.mutationTier === 'REDLINE_BERSERK') {
        this.redlineCombo += 1;
        const need = this.narrative.getRedlineComboRequired();
        if (this.redlineCombo >= need) {
          this.redlineCombo = 0;
          this.hero.shield = Math.min(this.hero.maxShield, this.hero.shield + 35);
          const pos = this.market.positions.find((p) => p.stockId === this.raidStockId);
          const rescueMove = pos ? (pos.dir === 'LONG' ? 0.045 : -0.045) : this.raidIntent === 'DUMP' ? -0.045 : 0.045;
          this.fireMarketPulseInCombat({ [this.raidStockId]: rescueMove });
          this.pushVfx('COIN_SHOWER', this.hero.x, this.hero.z, 0xfacc15, 16);
          this.pushSfx('STOCK_PULSE_GOOD');
          this.pushFloat(this.hero.x, this.hero.z - 1.0, `🔥 红温连击撬板救仓！盘面强拉 4.5%！`, '#fde047');
        }
      } else {
        this.redlineCombo = 0;
      }
    }

    if (e.goldShieldHp && e.goldShieldHp > 0) {
      const shieldMult = (heavyShieldBreak ? 1.55 : 1.0) * (this.activeBoons.has('b_short_squeeze') ? 2.0 : 1.0);
      const sDmg = Math.round(dmg * shieldMult);
      e.goldShieldHp -= sDmg;
      this.pushSfx('HIT');
      this.pushFloat(e.x, e.z, `破盾 -${sDmg}`, '#fde047');
      if (e.goldShieldHp <= 0) {
        e.goldShieldHp = 0;
        e.goldShieldTimer = 0;
        e.stunTimer = 4.5;
        this.screenShake = 0.42;
        this.hitstopTimer = Math.max(this.hitstopTimer, 0.06);
        const st = this.market.stocks[this.raidStockId];
        const dir = this.raidIntent === 'DUMP' ? 'DOWN' : 'UP';
        if (this.market.unsealBubble(st.id, dir)) {
          this.achievements.unlock('bubble_surfer');
        }
        const baseMove = (0.065 + (this.activeBoons.has('b_bubble_blower') ? 0.04 : 0)) * (this.activeBoons.has('b_short_squeeze') ? 1.85 : 1.0);
        const delta = this.raidIntent === 'DUMP' ? -baseMove : baseMove;

        // 内幕老鼠仓词条：破盾瞬间直接爆出浮盈免税现金！
        if (this.activeBoons.has('b_rat_trading')) {
          const curPnl = this.market.positions
            .filter((p) => p.stockId === st.id)
            .reduce((acc, p) => acc + Math.max(0, getPositionPnL(p, st.price)), 0);
          const ratGold = Math.max(60_000 * (ACT_REWARD_SCALE[this.market.rankTier] ?? 1), Math.round(curPnl * 0.18));
          this.market.cash = +(this.market.cash + ratGold).toFixed(2);
          this.raidLedger.combatDrops = +(this.raidLedger.combatDrops + ratGold).toFixed(2);
          this.pushFloat(e.x, e.z + 1.0, `🐀 老鼠仓爆金 +${formatCnCoins(ratGold)}！`, '#fde047');
        }

        this.triggerCircuitBreaker('💥 护盘金盾崩碎！触发大盘熔断子弹时间！');
        this.fireMarketPulseInCombat({ [st.id]: delta });
        this.pushVfx('SHIELD_BREAK', e.x, e.z, 0xfacc15, 30, 3.0);
        this.pushVfx('COIN_SHOWER', e.x, e.z, 0xfacc15, 22);
        this.pushSfx('SHIELD_BREAK');
        this.pushFloat(
          e.x,
          e.z,
          `💥 金盾粉碎！${st.name}${delta < 0 ? '闪崩' : '井喷'} ${+(Math.abs(delta) * 100).toFixed(1)}%！`,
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
    if (dmg >= 95) {
      this.hitstopTimer = Math.max(this.hitstopTimer, 0.024);
      this.pushSfx('CRIT');
    } else {
      this.pushSfx('HIT');
    }
    this.pushVfx(dmg >= 65 ? 'CRIT_SPARK' : 'HIT_SPARK', e.x, e.z, dmg >= 65 ? 0xfde047 : 0xf8fafc, dmg >= 65 ? 10 : 5);
    this.pushFloat(e.x, e.z, `-${dmg}`, '#ffffff');

    if (isBoss && e.kind !== 'BOSS_RIVAL' && e.hp > 0 && this.phase === 'RAID_COMBAT') {
      const prevMilestone = e.bossLastHpMilestone ?? 10;
      const curMilestone = Math.max(1, Math.ceil((e.hp / Math.max(1, e.maxHp)) * 10));
      if (curMilestone < prevMilestone) {
        const crossed = prevMilestone - curMilestone;
        e.bossLastHpMilestone = curMilestone;
        const st = this.market.stocks[this.raidStockId];
        const pulse = (this.raidIntent === 'DUMP' ? -0.009 : 0.009) * crossed;
        this.fireMarketPulseInCombat({ [st.id]: pulse });
        this.pushSfx('STOCK_PULSE_GOOD');
      }
    }

    if (e.hp <= 0) this.onEnemyKilled(e);
  }

  private onEnemyKilled(e: EnemyEntity): void {
    const isBoss = isBossKind(e.kind);
    const scale = ACT_REWARD_SCALE[this.market.rankTier] ?? 1;
    const boomMult = this.activeBoons.has('b_chain_liquidation') ? 2 : 1;
    const baseDrop = e.kind === 'BOSS_RIVAL' ? 55_000 : isBoss ? 25_000 : 3_500;
    const bounty = baseDrop * scale * boomMult;
    this.market.cash = +(this.market.cash + bounty).toFixed(2);
    this.raidLedger.combatDrops = +(this.raidLedger.combatDrops + bounty).toFixed(2);
    this.pushVfx('COIN_SHOWER', e.x, e.z, 0xfacc15, isBoss ? 30 : 8);
    this.pushSfx('COIN');

    if (this.activeBoons.has('b_vampire_dividend')) {
      this.hero.hp = Math.min(this.hero.maxHp, this.hero.hp + 12);
    }

    if (this.activeBoons.has('b_chain_liquidation')) {
      this.pushVfx('EXPLOSION', e.x, e.z, 0xf97316, 16, 2.6);
      for (const other of this.enemies) {
        if (other.id !== e.id && other.hp > 0 && Math.hypot(other.x - e.x, other.z - e.z) <= 2.6 + other.radius) {
          other.hp -= 75;
          this.pushFloat(other.x, other.z, '💥 -75', '#fb923c');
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

  public damageHero(rawDmg: number): void {
    if (this.hero.invulnTimer > 0 || this.phase !== 'RAID_COMBAT') return;
    const stats = this.currentWeaponStats;
    const dmg = Math.round(rawDmg * stats.damageTakenMult);
    this.hero.invulnTimer = 0.45;
    this.screenShake = 0.22;
    this.redlineCombo = 0;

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
    this.pushFloat(this.hero.x, this.hero.z, `-${dmg}`, '#f87171');

    // 机构护盘金甲免死底牌
    if (this.hero.hp <= 0 && this.insiderDeathSaveReady) {
      this.insiderDeathSaveReady = false;
      this.hero.hp = 45;
      this.hero.shield = 60;
      this.hero.invulnTimer = 3.0;
      this.pushVfx('SHIELD_BREAK', this.hero.x, this.hero.z, 0x38bdf8, 24, 2.5);
      this.pushSfx('SHIELD_BREAK');
      this.pushFloat(this.hero.x, this.hero.z - 0.9, '🛡️ 机构护盘免死触发！3秒无敌！', '#38bdf8');
      return;
    }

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
      this.fireMarketPulseInCombat({ [st.id]: adverse });
      this.pushFloat(this.hero.x, this.hero.z - 0.85, '⚠️ 挨重击！行情反噬 0.8%', '#fb923c');
    }

    if (this.hero.hp <= 0) {
      this.hero.hp = 0;
      this.telegraphs = [];
      this.projectiles = [];
      this.hazards = [];
      const baseFee = ACT_MEDICAL_FEE[this.market.rankTier] ?? 25_000;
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
      this.lastNoticeBanner = `行动失利，已由担架抬回大厅（医药费 ${formatCnCoins(fee)}）`;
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
        this.pushSfx('VICTORY');
      } else if (n.type === 'BUBBLE_OVERDRIVE') {
        this.achievements.unlock('bubble_surfer');
        this.pushSfx('BUBBLE_OVERDRIVE');
      } else if (n.type === 'BUBBLE_BURST') {
        this.pushSfx('BUBBLE_BURST');
      } else if (n.type === 'ST_GRADUATED') {
        this.achievements.unlock('st_miracle');
        const katana = this.weapons.find((w) => w.kind === 'KATANA');
        if (katana) {
          katana.unlocked = true;
          katana.level = Math.max(katana.level, 3);
        }
        this.narrative.pushPager(
          '诺拉',
          '🔨',
          '摘帽送神刀',
          '呜呜呜太好啦！我家铁铺突破 10 金币正式摘帽！这把祖传《草根传家打刀》免费送给你！',
          'ALLY',
          'rust'
        );
        this.pushSfx('VICTORY');
      } else if (n.type === 'LIMIT_UP' || n.type === 'LIMIT_DOWN') {
        this.pushSfx('LIMIT_ALARM');
      } else if (n.type === 'MARGIN_CALL') {
        this.pushSfx('MARGIN_CALL');
      }

      if (this.phase === 'RAID_COMBAT') {
        const col =
          n.type === 'MARGIN_CALL' || n.type === 'BUBBLE_BURST'
            ? '#f87171'
            : n.type === 'TP_HIT' || n.type === 'BUBBLE_OVERDRIVE'
              ? '#4ade80'
              : '#fde047';
        this.pushFloat(this.hero.x, this.hero.z, n.text, col);
      }
    }

    if (
      this.market.pendingMarginCalls.length > 0 &&
      this.phase !== 'MARGIN_CALL' &&
      this.phase !== 'INTRO' &&
      this.phase !== 'PROLOGUE' &&
      this.phase !== 'VICTORY' &&
      this.phase !== 'GAME_OVER'
    ) {
      this.returnPhaseAfterMarginCall = this.phase;
      this.phase = 'MARGIN_CALL';
    }
  }

  public update(
    dt: number,
    input: { moveX: number; moveZ: number; aimWorldX: number; aimWorldZ: number; firing: boolean; useMouseAim?: boolean }
  ): void {
    if (this.screenShake > 0) this.screenShake = Math.max(0, this.screenShake - dt * 1.6);

    if (this.phase === 'TRADING_HALL') {
      if (this.marketSpeed > 0 && this.market.pendingMarginCalls.length === 0) {
        this.hallTickAccum += dt * this.marketSpeed;
        if (this.hallTickAccum >= 1.45) {
          this.hallTickAccum -= 1.45;
          const notices = this.market.tick({}, false, this.narrative.getMaxMarginLossRatio());
          this.narrative.syncRivalsWithMarket(this.market);
          this.applyMarketNotices(notices);
          if (this.phase === 'TRADING_HALL') {
            if (this.market.isBankrupt(this.raidsLeftToday, this.narrative.getLoanLimitBonusMult())) {
              this.phase = 'GAME_OVER';
            } else if (this.market.dayTick >= this.market.maxDayTicks) {
              this.pushSfx('BELL_RING');
              this.phase = 'DAY_SUMMARY';
            }
          }
        }
      }
      return;
    }

    if (this.phase !== 'RAID_COMBAT') return;

    if (this.hitstopTimer > 0) {
      this.hitstopTimer = Math.max(0, this.hitstopTimer - dt);
      return;
    }

    if (this.circuitBreakerTimer > 0) this.circuitBreakerTimer = Math.max(0, this.circuitBreakerTimer - dt);
    if (this.circuitBreakerCd > 0) this.circuitBreakerCd = Math.max(0, this.circuitBreakerCd - dt);
    if (this.firstPropCausalTimer > 0) this.firstPropCausalTimer = Math.max(0, this.firstPropCausalTimer - dt);
    if (this.dashStreamCd > 0) this.dashStreamCd = Math.max(0, this.dashStreamCd - dt);
    if (this.heroHitStockCd > 0) this.heroHitStockCd = Math.max(0, this.heroHitStockCd - dt);

    // 大盘熔断全局子弹时间：敌人与敌弹仅以 18% 慢动作推进，主角 100% 原速！
    const enemyTimeScale = this.circuitBreakerTimer > 0 ? 0.18 : 1.0;
    const enemyDt = dt * enemyTimeScale;

    this.roomTimer += dt;
    this.raidMarketTickAccum += dt;
    if (this.raidMarketTickAccum >= 2.8) {
      this.raidMarketTickAccum = 0;
      const notices = this.market.tick({}, false, this.narrative.getMaxMarginLossRatio());
      this.narrative.syncRivalsWithMarket(this.market);
      this.applyMarketNotices(notices);
      if (this.activeBoons.has('b_quant_missiles')) {
        this.spawnQuantMissiles(2);
      }
      if (this.phase !== 'RAID_COMBAT') return;
    }

    // 精灵法杖觉醒形态：每 2.4 秒自动天降圣光护体轰炸
    const curStats = this.currentWeaponStats;
    if (this.currentWeapon.kind === 'STAFF' && curStats.mutationTier === 'BUBBLE_AWAKENED') {
      this.staffHaloAccum += dt;
      if (this.staffHaloAccum >= 2.4 && this.enemies.length > 0) {
        this.staffHaloAccum = 0;
        const t = this.enemies[0];
        this.hero.shield = Math.min(this.hero.maxShield, this.hero.shield + 10);
        this.projectiles.push({
          id: this.nextEntityId++,
          fromHero: true,
          kind: 'HOLY_PILLAR',
          x: t.x,
          z: t.z,
          vx: 0,
          vz: 0,
          radius: 2.0,
          damage: Math.round(curStats.finalDamage * 0.7),
          ttl: 0.2,
          maxTtl: 0.2,
          pierce: true
        });
      }
    }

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

    const dashInterval = this.activeBoons.has('b_dash_insider') ? 1.35 : 2.05;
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
      let spd = (this.currentWeapon.kind === 'DAGGER' || this.currentWeapon.kind === 'KATANA' ? 7.8 : 6.9) * curStats.moveSpeedMult;
      if (this.activeBoons.has('b_dash_insider')) spd *= 1.15;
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

    // 投射物推进（玩家弹幕 100% 满速且支持追踪导弹转向；敌方弹幕受熔断子弹时间减速）
    const nextProjs: ProjectileEntity[] = [];
    for (const p of this.projectiles) {
      const pdt = p.fromHero ? dt : enemyDt;
      p.ttl -= pdt;

      if (p.fromHero && p.homing && this.enemies.length > 0) {
        const nearest = this.enemies[0];
        const curSpd = Math.hypot(p.vx, p.vz) || 13.5;
        const desired = Math.atan2(nearest.z - p.z, nearest.x - p.x);
        const curAng = Math.atan2(p.vz, p.vx);
        let diff = desired - curAng;
        while (diff > Math.PI) diff -= Math.PI * 2;
        while (diff < -Math.PI) diff += Math.PI * 2;
        const nextAng = curAng + Math.max(-5.5 * dt, Math.min(5.5 * dt, diff));
        p.vx = Math.cos(nextAng) * curSpd;
        p.vz = Math.sin(nextAng) * curSpd;
      }

      p.x += p.vx * pdt;
      p.z += p.vz * pdt;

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
        for (const e of [...this.enemies]) {
          if (Math.hypot(e.x - p.x, e.z - p.z) <= p.radius * 0.7 + e.radius) {
            if (p.kind === 'GRENADE' || p.kind === 'ROCKET') {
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
      } else if ((p.kind === 'GRENADE' || p.kind === 'ROCKET') && !hit) {
        this.dealRadialDamage(p.x, p.z, p.radius, p.damage, false);
      }
    }
    this.projectiles = nextProjs;

    this.enemies = this.enemies.filter((e) => e.hp > 0);

    // 关键互斥保护：若投射物/挥砍已清光房间所有敌人，立即结算清场并清空残余预警/地面危险区，彻底杜绝同帧踩火0血竞态（修复 W06）！
    if (this.enemies.length === 0) {
      this.handleWaveCleared();
      return;
    }

    const nextTelegraphs: ActiveTelegraph[] = [];
    for (const t of this.telegraphs) {
      t.elapsed += enemyDt;
      if (t.elapsed >= t.duration) {
        t.onResolve();
      } else {
        nextTelegraphs.push(t);
      }
    }
    this.telegraphs = nextTelegraphs;
    if (this.phase !== 'RAID_COMBAT' || this.hero.hp <= 0) return;

    const nextHazards: HazardZone[] = [];
    for (const hz of this.hazards) {
      hz.ttl -= enemyDt;
      if (hz.ttl <= 0) continue;
      const hd = Math.hypot(this.hero.x - hz.x, this.hero.z - hz.z);
      if (hz.kind === 'GOLD_COIN') {
        if (hd <= hz.radius + this.hero.radius + 0.5) {
          const val = hz.goldValue ?? 30_000;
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

    if (this.phase !== 'RAID_COMBAT' || this.hero.hp <= 0) return;

    const friendlyProp = this.props.find((p) => p.alive && p.friendly);
    for (const e of [...this.enemies]) {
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
        this.stepBossAI(
          e,
          this.hero.x - e.x,
          this.hero.z - e.z,
          Math.hypot(this.hero.x - e.x, this.hero.z - e.z) || 1,
          enemyDt
        );
      } else {
        this.stepMobAI(e, dx, dz, dist, enemyDt);
      }

      e.x = Math.max(-this.halfW + e.radius, Math.min(this.halfW - e.radius, e.x));
      e.z = Math.max(-this.halfH + e.radius, Math.min(this.halfH - e.radius, e.z));

      if (Math.hypot(this.hero.x - e.x, this.hero.z - e.z) <= e.radius + this.hero.radius) {
        this.damageHero(isBoss ? 26 : 15);
      }
      if (!isBoss && friendlyProp && Math.hypot(friendlyProp.x - e.x, friendlyProp.z - e.z) <= e.radius + friendlyProp.radius) {
        e.attackCd -= enemyDt;
        if (e.attackCd <= 0) {
          e.attackCd = 1.1;
          this.damageProp(friendlyProp, 22);
        }
      }
    }

    this.enemies = this.enemies.filter((e) => e.hp > 0);
    if (this.phase !== 'RAID_COMBAT' || this.hero.hp <= 0) return;
    if (this.enemies.length === 0) {
      this.handleWaveCleared();
    }
  }

  private handleWaveCleared(): void {
    this.telegraphs = [];
    this.hazards = [];
    this.projectiles = [];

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
          if (this.activeBoons.has('b_bubble_blower') || this.market.isLimitUp(st.id)) {
            if (this.market.unsealBubble(st.id, 'UP')) {
              this.achievements.unlock('bubble_surfer');
            }
          }
          const extra = this.activeBoons.has('b_bubble_blower') ? 0.04 : 0;
          const noraExtra = st.id === 'rust' && this.narrative.npcs.NORA.level >= 3 ? 0.04 : 0;
          this.fireMarketPulseInCombat({ [st.id]: 0.055 + extra + noraExtra });
          this.pushSfx('STOCK_PULSE_GOOD');
          this.pushFloat(aliveCart.x, aliveCart.z, `🛡️ 护盘成功！${st.name}大涨！`, '#4ade80');
        }
      }
      this.boonRerollsLeft = 1;
      if (this.phase === 'RAID_COMBAT') this.phase = 'RAID_BOON';
      return;
    }

    // 第 3 波宿敌拦路截杀战获胜 -> 大降警戒度、爆铁证③、满盾直入第 2 波午盘大老板！
    if (this.raidWave === 3) {
      this.market.addCartelHeat(-45);
      this.market.stats.rivalsDefeated += 1;
      this.achievements.unlock('rival_slayer');
      if (this.pendingAmbushRival) {
        this.pendingAmbushRival.defeatedCount += 1;
        this.narrative.pushPager(
          this.pendingAmbushRival.name,
          this.pendingAmbushRival.icon,
          '🏳️ 截杀惨败',
          '咳咳……你小子剑怎么这么快？！算你狠，今天这盘老子不护了，撤！',
          'RIVAL',
          this.raidStockId
        );
      }
      this.narrative.collectEvidence('ev_cartel_ledger');
      this.hero.shield = this.hero.maxShield;
      this.pushSfx('VICTORY');
      if (this.phase === 'RAID_COMBAT') {
        this.enterRaidWave(2);
      }
      return;
    }

    // 第 2 波午盘 Boss 击败 -> 统一进入残血跪地谈判抉择（含终局玛门最终契约抉择）！
    if (this.phase === 'RAID_COMBAT') {
      this.pushSfx('VOICE_BLIP');
      this.phase = 'RAID_CHOICE';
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
    const isRival = e.kind === 'BOSS_RIVAL';
    const bossLabel = e.customLabel ?? (isShortHunter ? SHORT_HUNTER_NAME : st.bossName);

    if (!isRival && !e.phase2Triggered && e.hp <= e.maxHp * 0.65) {
      e.phase2Triggered = true;
      this.pushSfx('STOCK_PULSE_BAD');
      this.fireMarketPulseInCombat({ [st.id]: bossPushSign * 0.03 });
      this.pushFloat(
        e.x,
        e.z,
        isShortHunter ? `🕶️ ${bossLabel}放出黑料连击，强砸股价 3%！` : `${bossLabel}急眼拉盘，逆推股价 3%！`,
        '#fb923c'
      );
    }

    if (!isRival && !e.phase3Triggered && e.hp <= e.maxHp * 0.35) {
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
        isShortHunter ? '📉 秃鹫开启恶意砸盘阵！8.5 秒内打断！' : '🛡️ 大股东注资开启护盘金盾！限时击碎！',
        isShortHunter ? '#c084fc' : '#fde047'
      );
    }

    if (e.goldShieldHp && e.goldShieldHp > 0 && e.goldShieldTimer !== undefined) {
      e.goldShieldTimer -= dt;
      e.pumpTickAccum = (e.pumpTickAccum ?? 0) + dt;
      if (e.pumpTickAccum >= 1.2) {
        e.pumpTickAccum -= 1.2;
        this.pushSfx('STOCK_PULSE_BAD');
        this.fireMarketPulseInCombat({ [st.id]: bossPushSign * 0.015 });
      }
      if (e.goldShieldTimer <= 0) {
        e.goldShieldHp = 0;
        const healAmt = Math.round(e.maxHp * 0.15);
        e.hp = Math.min(e.maxHp, e.hp + healAmt);
        this.screenShake = 0.36;
        this.pushSfx('STOCK_PULSE_BAD');
        this.pushVfx('EXPLOSION', e.x, e.z, 0xef4444, 28, 6.0);
        this.fireMarketPulseInCombat({ [st.id]: bossPushSign * 0.06 });
        if (Math.hypot(this.hero.x - e.x, this.hero.z - e.z) <= 6.2) this.damageHero(28);
        this.pushFloat(e.x, e.z, `破盾超时！对手回血 +${healAmt} 并逆推股价 6%！`, '#ef4444');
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
        this.pushFloat(e.x, e.z, '💥 撞墙硬直，趁机狂砍！', '#4ade80');
      } else if (e.bossStateTimer <= 0) {
        e.bossState = 'RECOVERY';
        e.bossStateTimer = 0.85;
      }
      return;
    }

    if (e.bossState === 'TELEGRAPH') {
      if (e.bossStateTimer <= 0) {
        e.bossState = 'RECOVERY';
        e.bossStateTimer = 0.8;
      }
      return;
    }

    if (e.bossState === 'RECOVERY') {
      if (e.bossStateTimer <= 0) {
        e.bossState = 'IDLE';
        e.bossStateTimer = isRival ? 0.78 : e.phase2Triggered ? 0.9 : 1.25;
      }
      return;
    }

    const moveSpd = isRival ? 3.4 : isShortHunter ? (dist < 4.2 ? -2.4 : 3.1) : 2.35;
    e.x += (dx / dist) * moveSpd * dt;
    e.z += (dz / dist) * moveSpd * dt;

    if (e.bossStateTimer <= 0) {
      const idx = (e.bossSkillIdx ?? 0) % 3;
      e.bossSkillIdx = (e.bossSkillIdx ?? 0) + 1;
      const aimAng = Math.atan2(dz, dx);

      if (e.kind === 'BOSS_RIVAL' || e.kind === 'BOSS_SHORT_HUNTER') {
        if (idx === 0) {
          e.bossState = 'TELEGRAPH';
          e.bossStateTimer = 0.75;
          const ox = e.x;
          const oz = e.z;
          for (const offset of [-0.25, 0, 0.25]) {
            const ang = aimAng + offset;
            this.addTelegraph(
              { shape: 'LINE', x: ox, z: oz, angle: ang, radius: 0, length: 14, width: 1.1, duration: 0.75, color: isRival ? 0xfacc15 : 0xc084fc, tag: '剑气' },
              () => {
                this.screenShake = Math.max(this.screenShake, 0.18);
                this.pushVfx('EXPLOSION', ox + Math.cos(ang) * 5.2, oz + Math.sin(ang) * 5.2, 0xfacc15, 12, 1.6);
                if (this.isHeroInLine(ox, oz, ang, 14, 0.62)) this.damageHero(24);
              }
            );
          }
        } else if (idx === 1) {
          e.bossState = 'RECOVERY';
          e.bossStateTimer = 0.7;
          this.pushVfx('DASH_DUST', e.x, e.z, 0xfacc15, 12);
          e.x = this.hero.x >= 0 ? -5.8 : 5.8;
          e.z = this.hero.z >= 0 ? -3.2 : 2.6;
          for (let i = 0; i < 9; i++) {
            const ang = aimAng + (i * Math.PI * 2) / 9;
            this.projectiles.push({
              id: this.nextEntityId++,
              fromHero: false,
              kind: 'FIREBALL',
              x: e.x,
              z: e.z,
              vx: Math.cos(ang) * 8.6,
              vz: Math.sin(ang) * 8.6,
              radius: 0.4,
              damage: 20,
              ttl: 2.8,
              maxTtl: 2.8,
              pierce: false
            });
          }
        } else {
          e.bossState = 'TELEGRAPH';
          e.bossStateTimer = 0.8;
          this.addTelegraph(
            { shape: 'LINE', x: e.x, z: e.z, angle: aimAng, radius: 0, length: 11, width: 1.6, duration: 0.8, color: 0xef4444, tag: '突刺' },
            () => {
              e.bossState = 'CHARGE';
              e.bossStateTimer = 0.55;
              e.chargeVx = Math.cos(aimAng) * 18;
              e.chargeVz = Math.sin(aimAng) * 18;
            }
          );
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
                if (Math.hypot(this.hero.x - mx, this.hero.z - mz) <= 2.2 + this.hero.radius * 0.5) this.damageHero(26);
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
              if (this.isHeroInCone(ox, oz, aimAng, 8.4, 0.5)) this.damageHero(30);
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
                if (Math.hypot(this.hero.x - tx, this.hero.z - tz) <= 2.1 + this.hero.radius * 0.5) this.damageHero(25);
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
              damage: 21,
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
              if (this.isHeroInLine(ox, oz, aimAng, 15, 1.2)) this.damageHero(32);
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
                if (Math.hypot(this.hero.x - gx, this.hero.z - gz) <= 1.9 + this.hero.radius * 0.5) this.damageHero(28);
                const coinScale = ACT_REWARD_SCALE[this.market.rankTier] ?? 10;
                this.hazards.push({
                  id: this.nextEntityId++,
                  kind: 'GOLD_COIN',
                  x: gx,
                  z: gz,
                  radius: 0.9,
                  ttl: 8.0,
                  maxTtl: 8.0,
                  dps: 0,
                  goldValue: 10_000 * coinScale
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
              if (Math.hypot(this.hero.x - ox, this.hero.z - oz) <= 4.2) this.damageHero(28);
            }
          );
        }
      } else {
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
                if (this.isHeroInLine(ox, oz, ang, 16, 0.8)) this.damageHero(34);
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
                if (Math.hypot(this.hero.x - tx, this.hero.z - tz) <= 2.3 + this.hero.radius * 0.5) this.damageHero(32);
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
              damage: 23,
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
