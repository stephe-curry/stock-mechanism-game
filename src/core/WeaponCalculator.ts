import { ComputedWeaponStats, MutationTier, Position, StockState, WeaponDef, WeaponInstance, WeaponKind } from './types';

export const WEAPON_CATALOG: WeaponDef[] = [
  {
    kind: 'SWORD',
    name: '铁砧巨剑',
    awakenedName: '🔥 赤金涨停天剑',
    icon: '⚔️',
    unlockCost: 0,
    baseDamage: 48,
    shortDesc: '大范围重斩，破除老板护盘金盾最快',
    awakenedDesc: '泡沫觉醒：每刀挥出穿透全场的赤金宽幅剑气波，重锤天降附带三连震地！',
    skillName: '重锤天降',
    skillDesc: '按 K 键（或右键）砸向目标造成大范围眩晕与高额破盾伤害'
  },
  {
    kind: 'DAGGER',
    name: '暗影双刀',
    awakenedName: '🟣 黑天鹅幻影刃',
    icon: '🗡️',
    unlockCost: 120_000,
    baseDamage: 35,
    shortDesc: '极高攻速与移速，叠连击撬板与拆设施一流',
    awakenedDesc: '泡沫觉醒：普攻化为十字残影斩且刀刀暴击，击杀或破盾秒刷瞬移背刺！',
    skillName: '暗影背刺',
    skillDesc: '按 K 键（或右键）瞬移至敌人身后重创，击杀或破盾立即重置冷却'
  },
  {
    kind: 'STAFF',
    name: '精灵法杖',
    awakenedName: '✨ 量化棱镜圣裁',
    icon: '🪄',
    unlockCost: 480_000,
    baseDamage: 42,
    shortDesc: '远程范围轰炸，安逸走位并持续回复护盾',
    awakenedDesc: '泡沫觉醒：普攻分裂三道圣裁光柱，战斗中每 2.5 秒自动天降圣光补盾！',
    skillName: '圣光护体轰炸',
    skillDesc: '按 K 键（或右键）召唤三连圣光轰炸并当场恢复 45 点护盾'
  },
  {
    kind: 'GUN',
    name: '地精火枪',
    awakenedName: '🧨 六管加特林火箭炮',
    icon: '🔫',
    unlockCost: 1_800_000,
    baseDamage: 40,
    shortDesc: '远程高爆榴弹，火力覆盖压制精英与宿敌',
    awakenedDesc: '泡沫觉醒：枪管烧红变身加特林，射速飙升并齐射 3 枚追踪高爆火箭弹！',
    skillName: '全弹齐射后跳',
    skillDesc: '按 K 键（或右键）扇形倾泻 7 发榴弹并借后坐力无敌后跳拉开距离'
  },
  {
    kind: 'KATANA',
    name: '草根传家打刀',
    awakenedName: '⚡ 弑神人民太刀',
    icon: '⚡',
    unlockCost: 3_500_000,
    baseDamage: 56,
    shortDesc: '诺拉家传名刀（助老王铁铺摘帽可免费获赠），凌厉居合斩',
    awakenedDesc: '泡沫觉醒：刀刃燃起人民赤焰，斩出半屏弧月剑波，居合一闪顺势撬动盘面！',
    skillName: '疾风居合一闪',
    skillDesc: '按 K 键（或右键）化作雷光瞬穿前方直线全场敌人，造成巨额斩杀伤害'
  }
];

export const MAX_WEAPON_LEVEL = 5;

export function getWeaponUpgradeCost(level: number, discountMult = 1): number {
  const table = [0, 80_000, 320_000, 1_400_000, 6_000_000];
  const raw = table[level] ?? 0;
  return Math.round(raw * discountMult);
}

export function createInitialWeapons(): WeaponInstance[] {
  return WEAPON_CATALOG.map((def) => ({
    kind: def.kind,
    name: def.name,
    icon: def.icon,
    baseDamage: def.baseDamage,
    level: 1,
    unlocked: def.unlockCost === 0,
    shortEngraved: false
  }));
}

export function getPositionPnL(pos: Position, currentPrice: number): number {
  const pctChange = (currentPrice - pos.entryPrice) / Math.max(0.01, pos.entryPrice);
  const raw = pos.dir === 'LONG' ? pos.notional * pctChange : pos.notional * -pctChange;
  return +raw.toFixed(2);
}

export interface WeaponCalcExtraOpts {
  forceBubbleAwaken?: boolean;
  hasRetailTearsRelic?: boolean;
  noraBaseDmgMult?: number;
  panicDmgBonus?: number;
}

/**
 * 2.0 武器三阶形态真质变计算器：
 * - 阶段 A【泡沫超载觉醒 BUBBLE_AWAKENED】：买对封板、冲入 ±10% 外泡沫超载区、融券铭刻遇跌停、或带血筹码触发 -> 解锁全屏剑气/加特林追踪弹！
 * - 阶段 B【顺风盈利加持 PROFIT_GLOW】：目标股持仓浮盈 > 0 -> 最高 +75% 伤害与体型放大
 * - 阶段 C【浮亏红温狂暴 REDLINE_BERSERK】：目标股持仓保证金浮亏 <= -35% -> 易伤 +30%，但攻速 +45%、移速 +25%，开启连击撬板救仓！
 */
export function computeWeaponStats(
  weapon: WeaponInstance,
  targetStock: StockState | null,
  positions: Position[],
  opts?: WeaponCalcExtraOpts
): ComputedWeaponStats {
  const levelMult = +(1 + (weapon.level - 1) * 0.32).toFixed(2);
  const globalMult =
    (opts?.hasRetailTearsRelic ? 1.25 : 1.0) *
    (opts?.noraBaseDmgMult ?? 1.0) *
    (1 + (opts?.panicDmgBonus ?? 0));
  const baseScaled = weapon.baseDamage * levelMult * globalMult;

  if (!targetStock) {
    return {
      finalDamage: Math.max(1, Math.round(baseScaled)),
      levelMult,
      profitMult: 1.0,
      visualScale: 1.0,
      isLimitFrenzy: false,
      mutationTier: 'NORMAL',
      attackSpeedMult: 1.0,
      moveSpeedMult: 1.0,
      damageTakenMult: 1.0,
      statusBadge: `标准战力（${weapon.level}级）`
    };
  }

  const sealPct = targetStock.isStStock && !targetStock.stGraduated ? 0.05 : 0.1;
  const dayPct = (targetStock.price - targetStock.prevClose) / Math.max(0.01, targetStock.prevClose);
  const atUpSeal = dayPct >= sealPct - 0.002;
  const atDownSeal = dayPct <= -sealPct + 0.002;
  const inOverdrive = Math.abs(dayPct) > sealPct + 0.008;

  let totalPnL = 0;
  let totalMargin = 0;
  let hasLong = false;
  let hasShort = false;

  for (const pos of positions) {
    if (pos.stockId !== targetStock.id) continue;
    totalPnL += getPositionPnL(pos, targetStock.price);
    totalMargin += pos.margin;
    if (pos.dir === 'LONG') hasLong = true;
    if (pos.dir === 'SHORT') hasShort = true;
  }

  // 莉莉丝【融券逆向铭刻】加成：当该股今日下跌时额外共鸣增伤，跌停/空头泡沫直接无仓也可觉醒！
  const engraveBonus = weapon.shortEngraved && dayPct < -0.01 ? Math.min(0.35, Math.abs(dayPct) * 2.2) : 0;

  const naturalAwakened =
    (atUpSeal && hasLong && totalPnL > 0) ||
    (atDownSeal && hasShort && totalPnL > 0) ||
    (inOverdrive && totalPnL > 0) ||
    (weapon.shortEngraved && atDownSeal);

  if (naturalAwakened || opts?.forceBubbleAwaken) {
    const overdriveExtra = inOverdrive ? Math.min(0.55, (Math.abs(dayPct) - sealPct) * 1.2) : 0;
    const profitMult = +(2.15 + overdriveExtra + engraveBonus).toFixed(2);
    const def = getWeaponDef(weapon.kind);
    return {
      finalDamage: Math.max(1, Math.round(baseScaled * profitMult)),
      levelMult,
      profitMult,
      visualScale: 1.82,
      isLimitFrenzy: true,
      mutationTier: 'BUBBLE_AWAKENED',
      attackSpeedMult: 1.22,
      moveSpeedMult: 1.12,
      damageTakenMult: 1.0,
      statusBadge: `${def.awakenedName}（质变觉醒 ${profitMult.toFixed(1)}倍）`
    };
  }

  // 浮亏红温背水狂暴（保证金亏损达 35% 以上）
  if (totalMargin > 0 && totalPnL / totalMargin <= -0.35) {
    const profitMult = +(1.22 + engraveBonus).toFixed(2);
    return {
      finalDamage: Math.max(1, Math.round(baseScaled * profitMult)),
      levelMult,
      profitMult,
      visualScale: 1.28,
      isLimitFrenzy: false,
      mutationTier: 'REDLINE_BERSERK',
      attackSpeedMult: 1.45,
      moveSpeedMult: 1.25,
      damageTakenMult: 1.3,
      statusBadge: '🩸 红温背水狂暴（攻速+45% · 连击撬板救仓！）'
    };
  }

  if ((totalMargin > 0 && totalPnL > 0) || engraveBonus > 0.05) {
    const returnRate = totalMargin > 0 ? Math.max(0, totalPnL / totalMargin) : 0;
    const bonus = Math.min(0.75, Math.max(0.1, returnRate * 0.6 + engraveBonus));
    const profitMult = +(1 + bonus).toFixed(2);
    const pctText = Math.round(bonus * 100);
    const mutationTier: MutationTier = 'PROFIT_GLOW';
    return {
      finalDamage: Math.max(1, Math.round(baseScaled * profitMult)),
      levelMult,
      profitMult,
      visualScale: +(1 + bonus * 0.62).toFixed(2),
      isLimitFrenzy: false,
      mutationTier,
      attackSpeedMult: 1.08,
      moveSpeedMult: 1.05,
      damageTakenMult: 1.0,
      statusBadge: `📈 浮盈共鸣（伤害 +${pctText}%${weapon.shortEngraved ? ' · 融券铭刻' : ''}）`
    };
  }

  return {
    finalDamage: Math.max(1, Math.round(baseScaled)),
    levelMult,
    profitMult: 1.0,
    visualScale: 1.0,
    isLimitFrenzy: false,
    mutationTier: 'NORMAL',
    attackSpeedMult: 1.0,
    moveSpeedMult: 1.0,
    damageTakenMult: 1.0,
    statusBadge:
      totalMargin > 0 && totalPnL < 0
        ? '⚠️ 小幅浮亏（亏满 35% 将触发红温狂暴）'
        : `标准战力（${weapon.level}级${weapon.shortEngraved ? ' · 融券版' : ''}）`
  };
}

export function getWeaponDef(kind: WeaponKind): WeaponDef {
  return WEAPON_CATALOG.find((w) => w.kind === kind) ?? WEAPON_CATALOG[0];
}
