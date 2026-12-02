import { describe, expect, it } from 'vitest';
import { ACHIEVEMENT_CATALOG } from '../src/core/AchievementEngine';
import { RAID_BOON_POOL, rollThreeRaidBoons } from '../src/core/BoonPool';
import { EVIDENCE_CATALOG, TACTICAL_SCROLLS } from '../src/core/CausalEvents';
import { CombatSim } from '../src/core/CombatSim';
import {
  ACT_QUOTAS,
  formatCnCoins,
  formatDualPnL,
  MarketEngine,
  MIN_ORDER_MARGIN,
  STARTING_RESCUE_CASH,
  STOCK_CATALOG
} from '../src/core/MarketEngine';
import { PROLOGUE_BEATS } from '../src/core/NarrativeDirector';
import { deserializeGameState, peekSaveSummary, serializeGameState } from '../src/core/SaveSystem';
import { computeWeaponStats, WEAPON_CATALOG } from '../src/core/WeaponCalculator';

describe('《做空魔王城》2.0 全维度重构与历史缺陷回归测试套件', () => {
  it('1. 序章杀猪盘爆仓演出、15万天台救命金起步与五幕催债死线晋级/违约清算', () => {
    const m = new MarketEngine();
    const sim = new CombatSim(m);

    expect(STOCK_CATALOG.length).toBe(10);
    expect(ACT_QUOTAS.length).toBe(5);
    expect(m.cash).toBe(STARTING_RESCUE_CASH);
    expect(formatCnCoins(150_000)).toBe('15 万金币');
    expect(formatDualPnL(3_250_000)).toBe('+3,250,000 金币（+325 万）');

    // 可玩序章 3 步推进
    sim.beginPrologueOrSkip(false);
    expect(sim.phase).toBe('PROLOGUE');
    expect(sim.narrative.prologueStep).toBe(1);
    sim.advancePrologue();
    expect(sim.narrative.prologueStep).toBe(2);
    expect(sim.achievements.isUnlocked('prologue_scammed')).toBe(true);
    sim.advancePrologue();
    expect(sim.narrative.prologueStep).toBe(3);
    sim.advancePrologue();
    expect(sim.phase).toBe('TRADING_HALL');
    expect(sim.narrative.prologueCompleted).toBe(true);

    // 主动缴清第 1 幕 50 万死线 -> 晋升第 2 幕并解锁铁砧重工与圣光实业（共 6 只）
    m.cash = 650_000;
    const payRes = sim.payActQuotaPlayer();
    expect(payRes.ok).toBe(true);
    expect(m.rankTier).toBe(2);
    expect(m.getUnlockedStocks().length).toBe(6);

    // 第 2 幕第 7 天死线现金不足时违约进入 GAME_OVER
    m.day = 7;
    m.cash = 50_000;
    sim.startNextDay();
    expect(sim.phase).toBe('GAME_OVER');
  });

  it('2. 破板泡沫超载（冲破 ±10% 至 ±65%）与泡沫破裂回吐机制', () => {
    const m = new MarketEngine();
    m.cash = 1_000_000;
    m.stocks.elix.prevClose = 40;
    m.stocks.elix.price = 40;

    // 未破板前封死在 +10% (44.00)
    m.tick({ elix: 0.25 }, true);
    expect(m.stocks.elix.price).toBeCloseTo(44.0, 2);
    expect(m.isLimitUp('elix')).toBe(true);
    expect(m.openPosition('elix', 'LONG', 50_000, 5).ok).toBe(false);

    // 撕开多头泡沫封板 -> 可直冲 +30% 以上！
    expect(m.unsealBubble('elix', 'UP')).toBe(true);
    m.tick({ elix: 0.2 }, true);
    expect(m.stocks.elix.price).toBeGreaterThan(50);
    expect(m.isInBubbleOverdrive('elix')).toBe(true);

    // 强制触发泡沫破裂闪崩 -> 大幅回吐
    const preBurst = m.stocks.elix.price;
    const burstNotices = m.forceBubbleBurst('elix');
    expect(burstNotices.some((n) => n.type === 'BUBBLE_BURST')).toBe(true);
    expect(m.stocks.elix.price).toBeLessThan(preBurst * 0.85);
  });

  it('3. *ST老王铁铺：突破 10 金币摘帽赠送《草根传家打刀》 vs 跌破 1 金币退市赔付《散户的眼泪》', () => {
    // 分支 A：摘帽神话
    const m1 = new MarketEngine();
    const sim1 = new CombatSim(m1);
    m1.stocks.rust.prevClose = 8.5;
    m1.stocks.rust.price = 8.5;
    m1.unsealBubble('rust', 'UP');
    sim1.applyMarketNotices(m1.tick({ rust: 0.25 }, true));
    expect(m1.stocks.rust.stGraduated).toBe(true);
    expect(m1.stocks.rust.name).toBe('老王精工');
    const katana = sim1.weapons.find((w) => w.kind === 'KATANA')!;
    expect(katana.unlocked).toBe(true);
    expect(sim1.achievements.isUnlocked('st_miracle')).toBe(true);

    // 分支 B：面值退市赔付遗物
    const m2 = new MarketEngine();
    m2.stocks.rust.prevClose = 1.2;
    m2.stocks.rust.price = 1.2;
    m2.unsealBubble('rust', 'DOWN');
    const notices = m2.tick({ rust: -0.25 }, true);
    expect(notices.some((n) => n.type === 'ST_DELISTED')).toBe(true);
    expect(m2.stocks.rust.stDelisted).toBe(true);
    expect(m2.hasRetailTearsRelic).toBe(true);
  });

  it('4. 产业链多空双杀：同时做空精灵药业+做多红龙矿业，真刀斩杀炎魔触发“药崩矿涨”双头暴赚并掉铁证①', () => {
    const m = new MarketEngine();
    const sim = new CombatSim(m);
    sim.beginPrologueOrSkip(true);
    m.cash = 400_000;
    m.stocks.elix.prevClose = 40;
    m.stocks.elix.price = 40;
    m.stocks.mine.prevClose = 30;
    m.stocks.mine.price = 30;

    expect(sim.openPlayerPosition('elix', 'SHORT', 100_000, 10).ok).toBe(true);
    expect(sim.openPlayerPosition('mine', 'LONG', 100_000, 10).ok).toBe(true);

    expect(sim.startRaid('elix', 'DUMP').ok).toBe(true);
    expect(sim.phase).toBe('RAID_COMBAT');

    // 清掉第 1 波 -> 选邪道卡 -> 进入午休安全屋 -> 推门打第 2 波 Boss
    sim.enemies = [];
    sim.update(0.05, { moveX: 0, moveZ: 0, aimWorldX: 0, aimWorldZ: 0, firing: false });
    expect(sim.phase).toBe('RAID_BOON');

    sim.pickRaidBoon('b_bubble_blower');
    expect(sim.phase).toBe('RAID_NOON_HUB');

    sim.pendingAmbushRival = null;
    sim.proceedFromNoonHub();
    expect(sim.phase).toBe('RAID_COMBAT');
    expect(sim.raidWave).toBe(2);

    // 击败炎魔 -> 进入残血谈判 -> 选择真刀斩杀曝光黑料
    sim.enemies = [];
    sim.update(0.05, { moveX: 0, moveZ: 0, aimWorldX: 0, aimWorldZ: 0, firing: false });
    expect(sim.phase).toBe('RAID_CHOICE');

    sim.resolveRaidBossChoice('SLAY_EXPOSURE');
    expect(sim.phase).toBe('RAID_HARVEST');
    expect(sim.narrative.evidences.has('ev_balrog')).toBe(true);
    // 药水暴跌破板 < 32，矿业暴涨破板 > 36！
    expect(m.stocks.elix.price).toBeLessThan(33);
    expect(m.stocks.mine.price).toBeGreaterThan(36);
  });

  it('5. 真假内幕传呼机验真、商战控盘卷轴与高警戒度龙虎榜宿敌拦路截杀', () => {
    const m = new MarketEngine();
    const sim = new CombatSim(m);
    sim.beginPrologueOrSkip(true);
    m.cash = 1_000_000;

    // 伪造一条杀猪盘假内幕并由克拉拉验真识破
    m.dailyTip = {
      day: 1,
      stockId: 'elix',
      claimedDir: 'UP',
      actualDir: 'DOWN',
      isTrap: true,
      verified: false,
      headline: '测试假消息',
      trapRevealText: '识破杀猪盘！',
      triggered: false
    };
    sim.openNpcTalk('CLARA');
    expect(sim.phase).toBe('NPC_DIALOGUE');
    const vRes = sim.handleDialogueAction('CLARA_VERIFY_TIP');
    expect(vRes.ok).toBe(true);
    expect(m.dailyTip.verified).toBe(true);
    expect(sim.achievements.isUnlocked('trap_reverser')).toBe(true);
    sim.handleDialogueAction('CLOSE_DIALOGUE');

    // 向刺客「影」购买浑水做空黑料并拍出破板
    expect(sim.buyTacticalScroll('sc_muddy_short').ok).toBe(true);
    expect(sim.usePlayerScroll('sc_muddy_short', 'elix').ok).toBe(true);
    expect(m.stocks.elix.bubbleUnsealedDown).toBe(true);

    // 拉满财阀警戒度 -> 午休安全屋必遇龙虎榜宿敌破门截杀（Wave 3）
    m.cartelHeat = 85;
    expect(sim.startRaid('elix', 'DUMP').ok).toBe(true);
    sim.enterNoonHub();
    expect(sim.pendingAmbushRival).not.toBeNull();
    sim.proceedFromNoonHub();
    expect(sim.raidWave).toBe(3);
    expect(sim.raidStageTheme).toBe('ARENA');
    expect(sim.enemies[0].kind).toBe('BOSS_RIVAL');

    // 击败截杀宿敌 -> 降警戒、拿证据③、自动转入第 2 波守关老板
    sim.enemies = [];
    sim.update(0.05, { moveX: 0, moveZ: 0, aimWorldX: 0, aimWorldZ: 0, firing: false });
    expect(sim.achievements.isUnlocked('rival_slayer')).toBe(true);
    expect(sim.narrative.evidences.has('ev_cartel_ledger')).toBe(true);
    expect(sim.raidWave).toBe(2);
  });

  it('6. 武器三阶形态质变（泡沫觉醒弹幕、浮亏红温连击撬板救仓、融券逆向铭刻）与大盘熔断子弹时间', () => {
    const m = new MarketEngine();
    const sim = new CombatSim(m);
    sim.beginPrologueOrSkip(true);
    m.cash = 1_000_000;
    expect(RAID_BOON_POOL.length).toBe(16);
    expect(rollThreeRaidBoons().length).toBe(3);

    // 浮亏超过 -35% 触发 REDLINE_BERSERK
    m.stocks.elix.prevClose = 40;
    m.stocks.elix.price = 40;
    expect(m.openPosition('elix', 'LONG', 100_000, 10)).toBeTruthy();
    m.stocks.elix.price = 38; // -5% * 10 = -50% 浮亏
    const redStats = computeWeaponStats(sim.currentWeapon, m.stocks.elix, m.positions);
    expect(redStats.mutationTier).toBe('REDLINE_BERSERK');
    expect(redStats.attackSpeedMult).toBeGreaterThan(1.4);

    // 融券逆向铭刻：无仓遇跌停同样直接触发 BUBBLE_AWAKENED 形态质变！
    expect(sim.toggleWeaponShortEngrave('SWORD').ok).toBe(true);
    m.positions = [];
    m.stocks.elix.price = 35.5; // < -10%
    const awkStats = computeWeaponStats(sim.currentWeapon, m.stocks.elix, m.positions);
    expect(awkStats.mutationTier).toBe('BUBBLE_AWAKENED');
    expect(awkStats.isLimitFrenzy).toBe(true);

    // 击碎老板护盘金盾 -> 自动触发大盘熔断全局子弹时间！
    sim.startRaid('elix', 'DUMP');
    sim.enterRaidWave(2);
    const boss = sim.enemies[0];
    boss.goldShieldHp = 100;
    boss.goldShieldMax = 340;
    boss.goldShieldTimer = 8;
    sim.damageEnemy(boss, 500, true, 1, 0);
    expect(boss.goldShieldHp).toBe(0);
    expect(sim.circuitBreakerTimer).toBeGreaterThanOrEqual(4.5);
  });

  it('7. 三大终局分支（真结局A【弑神散户】 / 结局B【华尔街新魔王】 / 结局C【人民铁匠铺】）判定精确', () => {
    const m = new MarketEngine();
    const sim = new CombatSim(m);

    // 结局 B：签契约收黑钱当新任魔王
    expect(sim.narrative.evaluateEnding(m, 'TAKE_BRIBE').kind).toBe('WOLF_NEW_DEMON');

    // 结局 C：零黑钱养寇 + 老王铁铺摘帽 + 诺拉 Lv.3 + 斩杀玛门
    m.stocks.rust.stGraduated = true;
    sim.narrative.npcs.NORA.level = 3;
    sim.narrative.collusionCount = 0;
    expect(sim.narrative.evaluateEnding(m, 'SLAY_EXPOSURE').kind).toBe('PEOPLE_FORGE');

    // 真结局 A：集齐 4 铁证 + 老莫/克拉拉 Lv.3 + 斩杀玛门
    m.stocks.rust.stGraduated = false;
    sim.narrative.collectEvidence('ev_balrog');
    sim.narrative.collectEvidence('ev_lich');
    sim.narrative.collectEvidence('ev_cartel_ledger');
    sim.narrative.collectEvidence('ev_chimera_ipo');
    sim.narrative.npcs.CLARA.level = 3;
    sim.narrative.npcs.OLD_MO.level = 3;
    expect(sim.narrative.evaluateEnding(m, 'SLAY_EXPOSURE').kind).toBe('TRUE_RETAIL_GODSLAYER');
  });

  it('8. 历史审计缺陷全回归：跨读档反手平仓不串单(T11)、非法本金拦截(T08)、同帧清场与熔岩致死互斥(W06)', () => {
    // (1) T08: 0、负数、NaN、小于1万本金一律严格拒绝
    const m1 = new MarketEngine();
    m1.cash = 500_000;
    expect(m1.openPosition('elix', 'LONG', 0, 10).ok).toBe(false);
    expect(m1.openPosition('elix', 'LONG', -50_000, 10).ok).toBe(false);
    expect(m1.openPosition('elix', 'LONG', Number.NaN, 10).ok).toBe(false);
    expect(m1.openPosition('elix', 'LONG', MIN_ORDER_MARGIN - 1, 10).ok).toBe(false);
    expect(m1.positions.length).toBe(0);

    // (2) T11 & W09: 建多单 -> 序列化读档 -> 同股再建空单 -> 指定平掉空单，多单必须完好保留！
    const simA = new CombatSim(m1);
    simA.beginPrologueOrSkip(true);
    expect(simA.openPlayerPosition('elix', 'LONG', 50_000, 5).ok).toBe(true);
    const savedJson = serializeGameState(simA);
    expect(peekSaveSummary(savedJson)?.day).toBe(1);

    const simB = new CombatSim(new MarketEngine());
    expect(deserializeGameState(savedJson, simB)).toBe(true);
    expect(simB.openPlayerPosition('elix', 'SHORT', 50_000, 5).ok).toBe(true);
    expect(simB.market.positions.length).toBe(2);
    const shortPos = simB.market.positions.find((p) => p.dir === 'SHORT')!;
    expect(simB.closePlayerPosition(shortPos.id).ok).toBe(true);
    expect(simB.market.positions.length).toBe(1);
    expect(simB.market.positions[0].dir).toBe('LONG');

    // (3) W06: 终局房最后一名首领被弹体击杀的同一帧脚下有致死熔岩，必须互斥判清场而不扣死主角
    const m3 = new MarketEngine();
    const sim3 = new CombatSim(m3);
    sim3.beginPrologueOrSkip(true);
    m3.rankTier = 5;
    m3.stocks.boss.unlocked = true;
    m3.cash = 200_000_000;
    expect(sim3.startRaid('boss', 'DUMP').ok).toBe(true);
    sim3.enterRaidWave(2);
    sim3.hero.hp = 10;
    sim3.hero.shield = 0;
    sim3.hero.invulnTimer = 0;
    const boss = sim3.enemies[0];
    boss.hp = 5;
    sim3.projectiles.push({
      id: 999,
      fromHero: true,
      kind: 'SLASH_WAVE',
      x: boss.x,
      z: boss.z,
      vx: 0,
      vz: 0,
      radius: 3.0,
      damage: 100,
      ttl: 0.5,
      maxTtl: 0.5,
      pierce: true
    });
    sim3.hazards.push({
      id: 998,
      kind: 'LAVA',
      x: sim3.hero.x,
      z: sim3.hero.z,
      radius: 3.0,
      ttl: 2.0,
      maxTtl: 2.0,
      dps: 999
    });
    sim3.update(0.016, { moveX: 0, moveZ: 0, aimWorldX: 0, aimWorldZ: 0, firing: false });
    expect(sim3.hero.hp).toBe(10);
    expect(sim3.phase).toBe('RAID_CHOICE');
  });

  it('9. 五大盟友羁绊升级特权实装（老莫延长熔断、莉莉丝降息扩额、诺拉打折、影满级送卷轴）', () => {
    const m = new MarketEngine();
    const sim = new CombatSim(m);
    sim.beginPrologueOrSkip(true);
    m.cash = 50_000_000;

    // 升级老莫至 Lv.5 -> 熔断子弹时间达 8.0 秒，红温撬板连击降至 8 刀
    for (let i = 0; i < 4; i++) {
      expect(sim.handleDialogueAction('UPGRADE_NPC_OLD_MO').ok).toBe(true);
    }
    expect(sim.narrative.getCircuitBreakerDuration()).toBe(8.0);
    expect(sim.narrative.getRedlineComboRequired()).toBe(8);

    // 升级莉莉丝至 Lv.5 -> 日息降至 1.5%，强平缓冲线放宽至 92%
    for (let i = 0; i < 4; i++) {
      expect(sim.handleDialogueAction('UPGRADE_NPC_LILITH').ok).toBe(true);
    }
    expect(m.loanDailyRate).toBeCloseTo(0.015, 4);
    expect(sim.narrative.getMaxMarginLossRatio()).toBeCloseTo(0.92, 2);

    // 升级诺拉至 Lv.4 -> 武器强化费用减免 35%
    for (let i = 0; i < 3; i++) {
      expect(sim.handleDialogueAction('UPGRADE_NPC_NORA').ok).toBe(true);
    }
    expect(sim.narrative.getWeaponUpgradeDiscountMult()).toBeCloseTo(0.65, 2);

    // 升级影至 Lv.5 -> 新一天自动获赠 1 张商战卷轴，且 Lv.3 已自动拿到证据③
    for (let i = 0; i < 4; i++) {
      expect(sim.handleDialogueAction('UPGRADE_NPC_SHADOW').ok).toBe(true);
    }
    expect(sim.narrative.evidences.has('ev_cartel_ledger')).toBe(true);
    const totalScrollsBefore = Object.values(m.scrolls).reduce((a, b) => a + b, 0);
    sim.startNextDay();
    const totalScrollsAfter = Object.values(m.scrolls).reduce((a, b) => a + b, 0);
    expect(totalScrollsAfter).toBe(totalScrollsBefore + 1);
  });

  it('10. 草根太刀居合一闪、加特林追踪火箭弹与红温 12 连击撬板救仓闭环验证', () => {
    const m = new MarketEngine();
    const sim = new CombatSim(m);
    sim.beginPrologueOrSkip(true);
    m.cash = 10_000_000;

    // 解锁并装备草根传家打刀，进本施放疾风居合一闪斩穿敌人
    expect(sim.unlockOrEquipWeapon('KATANA').ok).toBe(true);
    expect(sim.activeWeaponKind).toBe('KATANA');
    expect(sim.openPlayerPosition('elix', 'LONG', 100_000, 10).ok).toBe(true);
    m.stocks.elix.prevClose = m.stocks.elix.price;
    m.stocks.elix.price = +(m.stocks.elix.prevClose * 0.95).toFixed(2); // -50% 浮亏 -> 红温狂暴

    expect(sim.startRaid('elix', 'PUMP').ok).toBe(true);
    expect(sim.currentWeaponStats.mutationTier).toBe('REDLINE_BERSERK');
    const enemy = sim.enemies[0];
    enemy.hp = 5000;
    enemy.maxHp = 5000;
    const priceBeforeCombo = m.stocks.elix.price;

    // 连续命中 12 刀 -> 触发绝境带货撬板强拉股价 4.5%！
    for (let i = 0; i < 12; i++) {
      sim.damageEnemy(enemy, 20, false, 1, 0);
    }
    expect(m.stocks.elix.price).toBeGreaterThan(priceBeforeCombo);

    // 施放居合一闪战技位移并重创路径敌人
    sim.hero.skillCd = 0;
    const hpBeforeSlash = enemy.hp;
    sim.performRightSkill(enemy.x, enemy.z);
    expect(enemy.hp).toBeLessThan(hpBeforeSlash);
  });

  it('11. 2.1 老莫四步聚光灯新手引导全闭环（买跌->砸盘->首战砸设施因果反馈->平仓落袋）与存档恢复', () => {
    const m = new MarketEngine();
    const sim = new CombatSim(m);
    sim.beginPrologueOrSkip(false);
    sim.advancePrologue();
    sim.advancePrologue();
    sim.advancePrologue();

    // 刚出序章：停盘、锁定精灵药业、处于阶段1与步骤1(OPEN_SHORT)
    expect(sim.phase).toBe('TRADING_HALL');
    expect(sim.marketSpeed).toBe(0);
    expect(sim.selectedStockId).toBe('elix');
    expect(sim.onboarding.active).toBe(true);
    expect(sim.onboarding.step).toBe('OPEN_SHORT');
    expect(sim.onboarding.unlockStage).toBe(1);

    // 步骤 1 -> 步骤 2：买跌精灵药业
    expect(sim.openPlayerPosition('elix', 'SHORT', 50_000, 10).ok).toBe(true);
    expect(sim.onboarding.step).toBe('START_RAID');

    // 读档持久性：序列化并还原后仍停在 START_RAID 与 unlockStage = 1
    const snap = serializeGameState(sim);
    const restored = new CombatSim(new MarketEngine());
    expect(deserializeGameState(snap, restored)).toBe(true);
    expect(restored.onboarding.active).toBe(true);
    expect(restored.onboarding.step).toBe('START_RAID');
    expect(restored.onboarding.unlockStage).toBe(1);

    // 步骤 2 -> 步骤 3：进厂砸盘（阶段 1 不增警戒、无宿敌截杀）
    expect(restored.startRaid('elix', 'DUMP').ok).toBe(true);
    expect(restored.onboarding.step).toBe('FIRST_COMBAT');
    expect(restored.market.cartelHeat).toBe(0);

    // 标记按键与砸毁首个敌方设施 -> 触发大字因果反馈
    restored.markTutorialKeyUsed('move');
    restored.markTutorialKeyUsed('attack');
    expect(restored.onboarding.seenKeys.move).toBe(true);
    const enemyProp = restored.props.find((p) => !p.friendly)!;
    enemyProp.hp = 10;
    restored.hero.x = enemyProp.x;
    restored.hero.z = enemyProp.z;
    restored.hero.skillCd = 0;
    restored.performRightSkill(enemyProp.x, enemyProp.z);
    // 推进 0.35 秒让重锤天降落地砸碎敌方设施
    restored.update(0.35, { moveX: 0, moveZ: 0, aimWorldX: enemyProp.x, aimWorldZ: enemyProp.z, firing: false });
    expect(restored.onboarding.firstPropSmashed).toBe(true);
    expect(restored.firstPropCausalTimer).toBeGreaterThan(0);

    // 午休安全屋阶段 1 不刷宿敌截杀
    restored.enterNoonHub();
    expect(restored.pendingAmbushRival).toBeNull();

    // 步骤 3 -> 步骤 4：斩杀首领进入收割弹窗
    restored.resolveRaidBossChoice('SLAY_EXPOSURE');
    expect(restored.phase).toBe('RAID_HARVEST');
    expect(restored.onboarding.step).toBe('HARVEST_CLOSE');

    // 步骤 4 -> 完成引导并自动恢复 1 倍速行情
    const closeRes = restored.closePositionsForStock('elix', { fromRaidHarvest: true });
    expect(closeRes.closedCount).toBeGreaterThan(0);
    expect(restored.onboarding.active).toBe(false);
    expect(restored.onboarding.step).toBe('DONE');
    expect(restored.marketSpeed).toBe(1);
  });

  it('12. 2.1 三阶段渐进解锁（第2天克拉拉卡片->第3天影卡片，以及提前晋升第2幕直通阶段3）', () => {
    const m = new MarketEngine();
    const sim = new CombatSim(m);
    sim.beginPrologueOrSkip(false);
    sim.advancePrologue();
    sim.advancePrologue();
    sim.advancePrologue();
    expect(sim.onboarding.unlockStage).toBe(1);

    // 跳过引导应恢复 1 倍速且关闭引导
    sim.skipOnboarding();
    expect(sim.onboarding.active).toBe(false);
    expect(sim.marketSpeed).toBe(1);

    // 进入第 2 天 -> 解锁阶段 2 并弹出克拉拉介绍卡
    sim.startNextDay();
    expect(m.day).toBe(2);
    expect(sim.onboarding.unlockStage).toBe(2);
    expect(sim.onboarding.pendingFeatureIntro?.speakerId).toBe('CLARA');
    sim.dismissFeatureIntro();
    expect(sim.onboarding.pendingFeatureIntro).toBeNull();

    // 进入第 3 天 -> 解锁阶段 3 并弹出刺客·影介绍卡
    sim.startNextDay();
    expect(m.day).toBe(3);
    expect(sim.onboarding.unlockStage).toBe(3);
    expect(sim.onboarding.pendingFeatureIntro?.speakerId).toBe('SHADOW');

    // 提前于第 1 天缴清死线晋升第 2 幕 -> 直接跃升至阶段 3
    const mFast = new MarketEngine();
    const simFast = new CombatSim(mFast);
    simFast.beginPrologueOrSkip(false);
    simFast.advancePrologue();
    simFast.advancePrologue();
    simFast.advancePrologue();
    expect(simFast.onboarding.unlockStage).toBe(1);
    mFast.cash = 600_000;
    expect(simFast.payActQuotaPlayer().ok).toBe(true);
    expect(mFast.rankTier).toBe(2);
    expect(simFast.onboarding.unlockStage).toBe(3);
    expect(simFast.onboarding.pendingFeatureIntro?.speakerId).toBe('SHADOW');
  });

  it('13. 2.1 全站直白中文零缩写守卫（核心静态文案不得出现 Lv. / × / IPO / K线 / 做T / *ST / Boss）', () => {
    const forbidden = /Lv\.|×|IPO|K\s*线|做T|\*ST|Boss|BOSS/;
    const samples: string[] = [
      ...STOCK_CATALOG.flatMap((s) => [s.name, s.sector, s.traitLabel, s.bossName, s.bossPleadLine, s.bossSlayHeadline, s.bossBribeHeadline]),
      ...RAID_BOON_POOL.flatMap((b) => [b.tag, b.title, b.desc]),
      ...WEAPON_CATALOG.flatMap((w) => [w.name, w.awakenedName, w.shortDesc, w.awakenedDesc, w.skillName, w.skillDesc]),
      ...EVIDENCE_CATALOG.flatMap((e) => [e.title, e.sourceHint, e.summary]),
      ...TACTICAL_SCROLLS.flatMap((sc) => [sc.name, sc.desc]),
      ...ACHIEVEMENT_CATALOG.flatMap((a) => [a.title, a.desc]),
      ...PROLOGUE_BEATS.flatMap((p) => [p.speakerName, p.speakerTitle, p.headline, p.fakePriceText, p.fakePnlText, p.primaryBtn, ...p.lines]),
      ...ACT_QUOTAS.flatMap((q) => [q.title, q.subtitle, q.desc])
    ];
    const violations = samples.filter((text) => forbidden.test(text));
    expect(violations).toEqual([]);
  });
});
