import { describe, expect, it } from 'vitest';
import { RAID_BOON_POOL, rollThreeRaidBoons } from '../src/core/BoonPool';
import { CombatSim, getRaidBountyByTier, SHORT_HUNTER_NAME } from '../src/core/CombatSim';
import {
  formatCnCoins,
  formatDualPnL,
  getCompanyVenueName,
  MarketEngine,
  MIN_ORDER_MARGIN,
  STOCK_CATALOG,
  VICTORY_EQUITY_TARGET
} from '../src/core/MarketEngine';
import { deserializeGameState, peekSaveSummary, serializeGameState } from '../src/core/SaveSystem';
import { computeWeaponStats, getPositionPnL } from '../src/core/WeaponCalculator';

describe('《做空魔王城》100万→10亿大资金双爽规模与 8 条核心规则验证', () => {
  it('1. 100 万起步、纯中文万/亿双爽格式化，资产晋升自动新股上市至 8 → 14 → 22 只', () => {
    const m = new MarketEngine();
    expect(STOCK_CATALOG.length).toBe(22);
    for (const item of STOCK_CATALOG) {
      expect(getCompanyVenueName(item.sector, item.isFinalCompany).length).toBeGreaterThanOrEqual(4);
    }
    expect(m.cash).toBe(1_000_000);
    expect(VICTORY_EQUITY_TARGET).toBe(1_000_000_000);
    expect(formatCnCoins(1_000_000)).toBe('100 万金币');
    expect(formatCnCoins(40_000_000)).toBe('4,000 万金币');
    expect(formatCnCoins(1_000_000_000)).toBe('10 亿金币');
    expect(formatDualPnL(12_850_000)).toBe('+12,850,000 金币（+1,285 万）');
    expect(formatDualPnL(-250_000_000)).toBe('-250,000,000 金币（-2.5 亿）');

    expect(m.getUnlockedStocks().length).toBe(4);
    expect(m.rankTier).toBe(1);
    expect(m.getLoanLimit()).toBe(3_000_000);

    // 未上市股票或低于最小本金门槛禁止下单
    expect(m.openPosition('crow', 'LONG', 100_000, 2).ok).toBe(false);
    expect(m.openPosition('elix', 'LONG', MIN_ORDER_MARGIN - 1, 2).ok).toBe(false);

    // 晋升段位 2（600 万金币）-> 解锁至 8 只
    m.cash = 6_500_000;
    const n2 = m.checkRankPromotion();
    expect(m.rankTier).toBe(2);
    expect(m.getUnlockedStocks().length).toBe(8);
    expect(m.getLoanLimit()).toBe(18_000_000);
    expect(n2.some((n) => n.type === 'RANK_UP')).toBe(true);

    // 晋升段位 3（4,000 万金币）-> 解锁至 14 只
    m.cash = 42_000_000;
    m.checkRankPromotion();
    expect(m.rankTier).toBe(3);
    expect(m.getUnlockedStocks().length).toBe(14);
    expect(m.getLoanLimit()).toBe(120_000_000);

    // 晋升段位 4（2.5 亿金币）-> 全部 22 只解锁含魔王城控股
    m.cash = 260_000_000;
    m.checkRankPromotion();
    expect(m.rankTier).toBe(4);
    expect(m.getUnlockedStocks().length).toBe(22);
    expect(m.stocks.boss.unlocked).toBe(true);
    expect(m.getLoanLimit()).toBe(500_000_000);
  });

  it('2. 全市场统一随买随卖、50 倍杠杆最大可用精准留手续费、同向加仓精确调和合仓', () => {
    const m = new MarketEngine();
    m.cash = 1_000_000;
    const maxSafe = m.getMaxSafeMargin(50);
    const openRes = m.openPosition('elix', 'LONG', maxSafe, 50);
    expect(openRes.ok).toBe(true);
    expect(m.cash).toBeGreaterThanOrEqual(0);

    // 50倍杠杆打到 +10% 涨停，毛利直接翻 5 倍本金！
    m.stocks.elix.prevClose = 40;
    m.positions[0].entryPrice = 40;
    m.stocks.elix.price = 44;
    expect(getPositionPnL(m.positions[0], 44)).toBeCloseTo(maxSafe * 5, 0);

    // 当天随时可直接平仓（无隔日锁仓）
    const posId = m.positions[0].id;
    const closeRes = m.closePosition(posId);
    expect(closeRes.ok).toBe(true);
    expect(m.positions.length).toBe(0);

    // 同向加仓自动合并且保留精确调和均价
    m.cash = 2_000_000;
    m.stocks.anvl.prevClose = 50;
    m.stocks.anvl.price = 50;
    expect(m.openPosition('anvl', 'LONG', 200_000, 5).ok).toBe(true);
    m.stocks.anvl.price = 52;
    expect(m.openPosition('anvl', 'LONG', 200_000, 5).ok).toBe(true);
    expect(m.positions.length).toBe(1);
    const expectedAvg = 2_000_000 / (1_000_000 / 50 + 1_000_000 / 52);
    expect(m.positions[0].entryPrice).toBeCloseTo(expectedAvg, 1);
  });

  it('3. 统一 ±10% 涨跌停：涨停挡新买涨但允许平仓与反手买跌；跌停对称', () => {
    const m = new MarketEngine();
    m.cash = 2_000_000;
    m.stocks.elix.prevClose = 40;
    m.stocks.elix.price = 40;

    // 先开一笔买涨
    expect(m.openPosition('elix', 'LONG', 200_000, 5).ok).toBe(true);

    // 打到 +10% 涨停（44.00）
    m.tick({ elix: 0.2 }, true);
    expect(m.stocks.elix.price).toBeCloseTo(44.0, 2);
    expect(m.isLimitUp('elix')).toBe(true);

    // 涨停不能再新开买涨
    expect(m.openPosition('elix', 'LONG', 100_000, 2).ok).toBe(false);
    // 但随时允许反手买跌和平仓止盈！
    expect(m.openPosition('elix', 'SHORT', 100_000, 2).ok).toBe(true);
    expect(m.closePosition(m.positions[0].id).ok).toBe(true);

    // 再测跌停（36.00）
    m.tick({ elix: -0.3 }, true);
    expect(m.stocks.elix.price).toBeCloseTo(36.0, 2);
    expect(m.isLimitDown('elix')).toBe(true);
    expect(m.openPosition('elix', 'SHORT', 100_000, 2).ok).toBe(false);
    expect(m.openPosition('elix', 'LONG', 100_000, 2).ok).toBe(true);
    // 原来的买跌单在跌停时也允许立刻平仓落袋！
    const shortPos = m.positions.find((p) => p.dir === 'SHORT')!;
    expect(m.closePosition(shortPos.id).ok).toBe(true);
  });

  it('4. 1倍杠杆永不爆仓；50倍杠杆反向 1.6% 即触发 80% 暂停抢救（支持现金/救命贷/认栽平仓）', () => {
    const m = new MarketEngine();
    const sim = new CombatSim(m);
    sim.phase = 'TRADING_HALL';
    m.cash = 1_000_000;
    m.stocks.gobx.prevClose = 100;
    m.stocks.gobx.price = 100;

    // 1倍杠杆跌停 -10% 绝不爆仓
    expect(m.openPosition('gobx', 'LONG', 200_000, 1).ok).toBe(true);
    expect(m.getLiquidationPrice(m.positions[0])).toBeNull();

    // 50倍杠杆买涨：反向跌约 1.6%~2% 即达 80% 亏损红线
    expect(m.openPosition('elix', 'LONG', 300_000, 50).ok).toBe(true);
    m.stocks.elix.prevClose = 40;
    m.stocks.elix.price = 40;
    m.positions[1].entryPrice = 40;

    const notices = m.tick({ elix: -0.02 }, true);
    sim.applyMarketNotices(notices);
    expect(sim.phase).toBe('MARGIN_CALL');
    expect(m.pendingMarginCalls.length).toBe(1);

    const hpBefore = sim.hero.hp;
    const mc = m.pendingMarginCalls[0];
    // 借救命贷补仓保命
    const borrowRescue = sim.resolveMarginCall(mc.posId, 'BORROW');
    expect(borrowRescue.ok).toBe(true);
    expect(m.loanDebt).toBe(mc.suggestedTopUp);
    expect(sim.achievements.isUnlocked('loan_rescue')).toBe(true);
    expect(sim.phase).toBe('TRADING_HALL');
    expect(sim.hero.hp).toBe(hpBefore); // 零扣血

    // 再测试认栽平仓不穿仓转债
    m.stocks.mine.prevClose = 50;
    m.stocks.mine.price = 50;
    expect(m.openPosition('mine', 'LONG', 200_000, 20).ok).toBe(true);
    const minePos = m.positions.find((p) => p.stockId === 'mine')!;
    const debtBeforeLiq = m.loanDebt;
    sim.applyMarketNotices(m.tick({ mine: -0.09 }, true));
    expect(sim.phase).toBe('MARGIN_CALL');
    const liqRes = sim.resolveMarginCall(minePos.id, 'LIQUIDATE');
    expect(liqRes.ok).toBe(true);
    expect(m.loanDebt).toBe(debtBeforeLiq); // 无穿仓转债
    expect(sim.achievements.isUnlocked('let_it_burn')).toBe(true);
  });

  it('5. 极简救命贷：明确总额上限、单一固定 3% 日息、随时还款', () => {
    const m = new MarketEngine();
    expect(m.loanDebt).toBe(0);
    expect(m.getLoanLimit()).toBe(3_000_000);

    // 借 200 万金币
    expect(m.borrowLoan(2_000_000).ok).toBe(true);
    expect(m.loanDebt).toBe(2_000_000);
    expect(m.cash).toBe(3_000_000);

    // 超过总额上限会自动按剩余额度截断至 300 万上限
    expect(m.borrowLoan(5_000_000).ok).toBe(true);
    expect(m.loanDebt).toBe(3_000_000);
    expect(m.borrowLoan(10_000).ok).toBe(false);

    // 次日计收单一固定 3% 利息（3,000,000 * 0.03 = 90,000）
    const dayNotices = m.startNewTradingDay();
    expect(m.loanDebt).toBe(3_090_000);
    expect(dayNotices.some((n) => n.type === 'LOAN_INTEREST')).toBe(true);

    // 全部还清
    m.cash = 5_000_000;
    expect(m.repayLoan(5_000_000).ok).toBe(true);
    expect(m.loanDebt).toBe(0);
  });

  it('6. 固定 4 把武器与单一联动规则：赚钱加伤害、封板触发狂暴翻倍、亏钱绝不倒扣', () => {
    const m = new MarketEngine();
    const sim = new CombatSim(m);
    m.cash = 5_000_000;

    // 初始仅解锁铁砧巨剑，金币直白解锁暗影双刀并升级
    expect(sim.weapons.length).toBe(4);
    expect(sim.unlockOrEquipWeapon('DAGGER').ok).toBe(true);
    expect(sim.upgradeWeapon('DAGGER').ok).toBe(true);
    const dagger = sim.currentWeapon;
    expect(dagger.level).toBe(2);

    const st = m.stocks.elix;
    st.prevClose = 40;
    st.price = 40;

    // 空仓基础战力
    const baseStats = computeWeaponStats(dagger, st, m.positions);
    expect(baseStats.profitMult).toBe(1.0);
    expect(baseStats.isLimitFrenzy).toBe(false);

    // 开多单并跌亏 -> 绝不倒扣伤害！
    m.openPosition('elix', 'LONG', 200_000, 5);
    st.price = 38;
    const lossStats = computeWeaponStats(dagger, st, m.positions);
    expect(lossStats.finalDamage).toBe(baseStats.finalDamage);
    expect(lossStats.profitMult).toBe(1.0);

    // 反弹盈利 -> 获得赚钱伤害加成
    st.price = 42;
    const profitStats = computeWeaponStats(dagger, st, m.positions);
    expect(profitStats.finalDamage).toBeGreaterThan(baseStats.finalDamage);
    expect(profitStats.isLimitFrenzy).toBe(false);

    // 冲上 +10% 涨停（44.00）且买对方向 -> 触发「封板狂暴（伤害翻倍）」！
    st.price = 44.0;
    const frenzyStats = computeWeaponStats(dagger, st, m.positions);
    expect(frenzyStats.isLimitFrenzy).toBe(true);
    expect(frenzyStats.profitMult).toBe(2.0);
    expect(frenzyStats.finalDamage).toBe(Math.round(baseStats.finalDamage * 2));
  });

  it('7. 实时盯盘大厅自动推进走势 + 随时下本砸盘/护盘闭环 + 克拉拉对赌 + 10亿终局胜利与v4存档读档', () => {
    const m = new MarketEngine();
    const sim = new CombatSim(m);
    sim.phase = 'TRADING_HALL';
    sim.setMarketSpeed(2);

    // 实时大厅 2倍速推进走势图
    const tickBefore = m.dayTick;
    sim.update(0.8, { moveX: 0, moveZ: 0, aimWorldX: 0, aimWorldZ: 0, firing: false });
    expect(m.dayTick).toBeGreaterThan(tickBefore);

    // 暂停时不推进走势
    const tickPaused = m.dayTick;
    sim.setMarketSpeed(0);
    sim.update(2.0, { moveX: 0, moveZ: 0, aimWorldX: 0, aimWorldZ: 0, firing: false });
    expect(m.dayTick).toBe(tickPaused);

    // 接取克拉拉对赌并开启砸盘下本
    expect(sim.acceptClaraQuest('elix').ok).toBe(true);
    expect(sim.activePaparazzi?.status).toBe('PENDING');

    m.stocks.elix.prevClose = 40;
    m.stocks.elix.price = 40;
    const raidStart = sim.startRaid('elix', 'DUMP');
    expect(raidStart.ok).toBe(true);
    expect(sim.phase).toBe('RAID_COMBAT');
    expect(sim.raidsLeftToday).toBe(1);
    expect(sim.props.length).toBe(2);

    // 清空第 1 波敌人进入三选一强化卡
    for (const e of sim.enemies) e.hp = 0;
    sim.update(0.05, { moveX: 0, moveZ: 0, aimWorldX: 0, aimWorldZ: 0, firing: false });
    expect(sim.phase).toBe('RAID_BOON');

    // 三选一强化卡池有 12 张简洁卡
    expect(RAID_BOON_POOL.length).toBe(12);
    const rolled = rollThreeRaidBoons();
    expect(rolled.length).toBe(3);
    sim.pickRaidBoon(rolled[0].id);
    expect(sim.phase).toBe('RAID_COMBAT');
    expect(sim.raidWave).toBe(2);

    // 击败第 2 波公司老板进入战后拉涨/砸跌二选一，选砸盘后进入战果收割卡（可一键平仓落袋回大厅）
    const priceBeforeChoice = m.stocks.elix.price;
    for (const e of sim.enemies) e.hp = 0;
    sim.update(0.05, { moveX: 0, moveZ: 0, aimWorldX: 0, aimWorldZ: 0, firing: false });
    expect(sim.phase).toBe('RAID_CHOICE');
    sim.resolveRaidBossChoice('DUMP');
    expect(sim.phase).toBe('RAID_HARVEST');
    expect(sim.lastRaidHarvest).not.toBeNull();
    expect(sim.lastRaidHarvest?.bounty).toBe(getRaidBountyByTier(1));
    expect(sim.lastRaidHarvest?.entryIntent).toBe('DUMP');
    expect(m.stocks.elix.price).toBeLessThan(priceBeforeChoice);
    sim.finishRaidHarvest();
    expect(sim.phase).toBe('TRADING_HALL');

    // 10亿终局条件校验 + v4 存档读档完整往返
    m.cash = VICTORY_EQUITY_TARGET + 10_000_000;
    m.checkRankPromotion();
    expect(sim.getVictoryStatus().readyForFinalBoss).toBe(true);

    const raw = serializeGameState(sim);
    const peek = peekSaveSummary(raw);
    expect(peek?.rankTier).toBe(4);

    const sim2 = new CombatSim(new MarketEngine());
    expect(deserializeGameState(raw, sim2)).toBe(true);
    expect(sim2.market.rankTier).toBe(4);
    expect(sim2.market.getUnlockedStocks().length).toBe(22);

    // 挑战终局大老板「魔王城董事长」并击败通关
    expect(sim2.startRaid('boss', 'DUMP').ok).toBe(true);
    for (const e of sim2.enemies) e.hp = 0;
    sim2.update(0.05, { moveX: 0, moveZ: 0, aimWorldX: 0, aimWorldZ: 0, firing: false });
    sim2.pickRaidBoon('b_crit_edge');
    for (const e of sim2.enemies) e.hp = 0;
    sim2.update(0.05, { moveX: 0, moveZ: 0, aimWorldX: 0, aimWorldZ: 0, firing: false });
    expect(sim2.phase).toBe('VICTORY');
    expect(sim2.chairmanDefeated).toBe(true);
  });

  it('8. 元气骑士同款自动锁敌按键攻击 + 血量归零进入行动失利结算卡（不突兀闪退）', () => {
    const m = new MarketEngine();
    const sim = new CombatSim(m);
    sim.phase = 'TRADING_HALL';
    expect(sim.startRaid('elix', 'DUMP').ok).toBe(true);
    expect(sim.phase).toBe('RAID_COMBAT');

    // 将目标敌人放到主角右侧近处，验证纯键盘模式（不靠鼠标）自动锁敌命中
    const target = sim.enemies[0];
    target.x = sim.hero.x + 1.5;
    target.z = sim.hero.z;
    const hpBefore = target.hp;

    sim.update(0.05, {
      moveX: 0,
      moveZ: 0,
      aimWorldX: -9, // 故意把鼠标放在反方向，验证纯键盘自动锁敌覆盖
      aimWorldZ: -5,
      firing: true,
      useMouseAim: false
    });
    expect(target.hp).toBeLessThan(hpBefore);

    // 按 K 键自动锁敌释放技能
    sim.performAutoRightSkill();
    expect(sim.hero.skillCd).toBeGreaterThan(0);

    // 血量归零后进入 RAID_DEFEAT 结算卡片，而不是突兀直接跳回大厅
    sim.hero.shield = 0;
    sim.hero.invulnTimer = 0;
    sim.damageHero(999);
    expect(sim.phase).toBe('RAID_DEFEAT');
    expect(sim.lastRaidDefeat).not.toBeNull();
    expect(sim.lastRaidDefeat?.stockId).toBe('elix');

    // 点击确认返回大厅后满血满盾恢复并回到 TRADING_HALL
    sim.confirmRaidDefeatReturn();
    expect(sim.phase).toBe('TRADING_HALL');
    expect(sim.hero.hp).toBe(sim.hero.maxHp);
    expect(sim.hero.shield).toBe(sim.hero.maxShield);
    expect(sim.lastRaidDefeat).toBeNull();
  });

  it('9. 读档重建唯一持仓 ID 防错平 + 缺失字段存档原子拦截 + peekSaveSummary 含持仓净值', () => {
    const m1 = new MarketEngine();
    const sim1 = new CombatSim(m1);
    sim1.phase = 'TRADING_HALL';
    expect(sim1.openPlayerPosition('elix', 'LONG', 200_000, 5).ok).toBe(true);

    const raw = serializeGameState(sim1);
    const summary = peekSaveSummary(raw);
    expect(summary).not.toBeNull();
    // 开仓只扣了 1500 手续费，总资产应接近 998,500，绝不能漏算 20 万持仓本金变成 798,500
    expect(summary!.equity).toBeGreaterThan(990_000);

    // 读档后同股开反向空单，点击第二行空单平仓绝不能错平第一行多单！
    const sim2 = new CombatSim(new MarketEngine());
    expect(deserializeGameState(raw, sim2)).toBe(true);
    expect(sim2.openPlayerPosition('elix', 'SHORT', 100_000, 5).ok).toBe(true);
    expect(sim2.market.positions.length).toBe(2);
    expect(sim2.market.positions[0].id).not.toBe(sim2.market.positions[1].id);

    const shortPosId = sim2.market.positions[1].id;
    expect(sim2.closePlayerPosition(shortPosId).ok).toBe(true);
    expect(sim2.market.positions.length).toBe(1);
    expect(sim2.market.positions[0].dir).toBe('LONG');

    // 缺 weapons 的损坏 v4 存档必须原子拒绝，不抛异常、不污染原状态
    const broken = JSON.parse(raw);
    delete broken.sim.weapons;
    const brokenStr = JSON.stringify(broken);
    expect(peekSaveSummary(brokenStr)).toBeNull();
    expect(deserializeGameState(brokenStr, sim2)).toBe(false);
    expect(sim2.weapons.length).toBe(4);
  });

  it('10. 同帧 0 血死亡与董事长清场防竞态 + 非法金额严格拦截 + 统一破产门槛', () => {
    const m = new MarketEngine();
    expect(m.openPosition('elix', 'LONG', 0, 5).ok).toBe(false);
    expect(m.openPosition('elix', 'LONG', -50_000, 5).ok).toBe(false);
    expect(m.openPosition('elix', 'LONG', Number.NaN, 5).ok).toBe(false);
    expect(m.openPosition('elix', 'LONG', Number.POSITIVE_INFINITY, 5).ok).toBe(false);

    // 统一破产判定：现金 6000 + 剩余额度 5000 = 11000 >= 10100（可凑足开仓+最低费）不破产
    m.cash = 6_000;
    m.loanDebt = m.getLoanLimit() - 5_000;
    expect(m.isBankrupt()).toBe(false);
    // 现金 10000 + 额度 0 = 10000 < 10100（付不起最低 100 手续费）应正确判破产
    m.cash = 10_000;
    m.loanDebt = m.getLoanLimit();
    expect(m.isBankrupt()).toBe(true);

    // 董事长同帧 0 血致死 vs 清场竞态：0 血绝不能判胜或白给 2 亿！
    m.loanDebt = 0;
    m.cash = VICTORY_EQUITY_TARGET + 10_000_000;
    m.checkRankPromotion();
    const sim = new CombatSim(m);
    expect(sim.startRaid('boss', 'DUMP').ok).toBe(true);
    sim.enterRaidWave(2);
    const cashBefore = m.cash;
    sim.hero.hp = 1;
    sim.hero.shield = 0;
    sim.hero.invulnTimer = 0;
    for (const e of sim.enemies) e.hp = 0;
    sim.hazards.push({
      id: 99999,
      kind: 'LAVA',
      x: sim.hero.x,
      z: sim.hero.z,
      radius: 2.5,
      ttl: 3,
      maxTtl: 3,
      dps: 50
    });
    sim.update(0.05, { moveX: 0, moveZ: 0, aimWorldX: 0, aimWorldZ: 0, firing: false });
    expect(sim.phase).toBe('RAID_DEFEAT');
    expect(sim.chairmanDefeated).toBe(false);
    expect(m.cash).toBeLessThanOrEqual(cashBefore);
  });

  it('11. 护盘第 2 波专属「空头猎手头目」+ 实时血量/挨重击联动股价 + 财务对账单', () => {
    const m = new MarketEngine();
    const sim = new CombatSim(m);
    m.stocks.elix.prevClose = 40;
    m.stocks.elix.price = 40;
    expect(sim.startRaid('elix', 'PUMP').ok).toBe(true);
    expect(sim.hero.shield).toBe(sim.hero.maxShield);

    // 切入护盘第 2 波 -> 刷出「空头猎手头目 · 暗影秃鹫」
    sim.enterRaidWave(2);
    expect(sim.enemies[0].kind).toBe('BOSS_SHORT_HUNTER');
    expect(sim.getActiveBossDisplayName()).toBe(SHORT_HUNTER_NAME);

    // 打掉空头头目 15% 血量 -> 股价立刻实时顺推上涨（不再死寂）
    const priceBeforeHit = m.stocks.elix.price;
    const boss = sim.enemies[0];
    sim.damageEnemy(boss, Math.ceil(boss.maxHp * 0.15), false, 1, 0);
    expect(m.stocks.elix.price).toBeGreaterThan(priceBeforeHit);
    expect(sim.sfxEvents.some((ev) => ev.kind === 'STOCK_PULSE_GOOD')).toBe(true);

    // 英雄吃重击（>=20伤害）-> 股价实时反噬下跌
    const priceBeforeHeroHit = m.stocks.elix.price;
    sim.hero.invulnTimer = 0;
    sim.damageHero(25);
    expect(m.stocks.elix.price).toBeLessThan(priceBeforeHeroHit);
    expect(sim.sfxEvents.some((ev) => ev.kind === 'STOCK_PULSE_BAD')).toBe(true);
  });

  it('12. 经济主权与封板 +20% 绩效红利：低固定补贴 + 带仓封板平仓免手续费并领分红', () => {
    const m = new MarketEngine();
    const sim = new CombatSim(m);
    m.stocks.elix.prevClose = 40;
    m.stocks.elix.price = 40;

    // 20 万 × 20 倍买跌，随后进本砸盘打至跌停封板（36.00）
    expect(sim.openPlayerPosition('elix', 'SHORT', 200_000, 20).ok).toBe(true);
    expect(sim.startRaid('elix', 'DUMP').ok).toBe(true);
    m.tick({ elix: -0.12 }, true); // 打到 -10% 跌停 36.00
    sim.resolveRaidBossChoice('DUMP');

    expect(sim.phase).toBe('RAID_HARVEST');
    expect(sim.lastRaidHarvest?.bounty).toBe(50_000); // 基础补贴仅 5 万，不再盖过炒股大钱
    expect(sim.lastRaidHarvest?.isLimitHit).toBe(true);
    expect(sim.lastRaidHarvest?.limitBonusRate).toBe(0.2);

    // 战果收割卡一键平仓：免平仓费 + 交易净利 40 万额外享 +20%（+8 万）封板分红 = +48 万！
    const closeRes = sim.closePositionsForStock('elix', { fromRaidHarvest: true });
    expect(closeRes.closedCount).toBe(1);
    expect(closeRes.totalBonus).toBeCloseTo(80_000, 0);
    expect(closeRes.totalPnl).toBeCloseTo(480_000, 0);
  });
});
