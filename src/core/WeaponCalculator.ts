import { ComputedWeaponStats, Position, StockState, WeaponDef, WeaponInstance, WeaponKind } from './types';

export const WEAPON_CATALOG: WeaponDef[] = [
  {
    kind: 'SWORD',
    name: '铁砧巨剑',
    icon: '⚔️',
    unlockCost: 0,
    baseDamage: 46,
    shortDesc: '大范围重斩，打碎老板护盘盾最快',
    skillName: '重锤天降',
    skillDesc: '按 K 键（或右键）自动锁定目标砸地，造成范围眩晕与高额破盾伤害'
  },
  {
    kind: 'DAGGER',
    name: '暗影双刀',
    icon: '🗡️',
    unlockCost: 800_000,
    baseDamage: 34,
    shortDesc: '移速快、攻速极高，抢时间拆护设施一流',
    skillName: '暗影背刺',
    skillDesc: '按 K 键（或右键）瞬移到最近敌人身后重击，击杀或破盾立即重置冷却'
  },
  {
    kind: 'STAFF',
    name: '精灵法杖',
    icon: '🪄',
    unlockCost: 2_500_000,
    baseDamage: 40,
    shortDesc: '远程范围法球，走位安逸还能补护盾',
    skillName: '圣光护体轰炸',
    skillDesc: '按 K 键（或右键）在目标处落下范围圣光并立刻恢复护盾'
  },
  {
    kind: 'GUN',
    name: '地精火枪',
    icon: '🔫',
    unlockCost: 8_000_000,
    baseDamage: 38,
    shortDesc: '远程爆炸榴弹，专克精英和远程敌人',
    skillName: '全弹齐射后跳',
    skillDesc: '按 K 键（或右键）向目标方向扇形连射榴弹并向后拉开安全距离'
  }
];

export const MAX_WEAPON_LEVEL = 5;

export function getWeaponUpgradeCost(level: number): number {
  const table = [0, 500_000, 2_000_000, 8_000_000, 30_000_000];
  return table[level] ?? 0;
}

export function createInitialWeapons(): WeaponInstance[] {
  return WEAPON_CATALOG.map((def) => ({
    kind: def.kind,
    name: def.name,
    icon: def.icon,
    baseDamage: def.baseDamage,
    level: 1,
    unlocked: def.unlockCost === 0
  }));
}

export function getPositionPnL(pos: Position, currentPrice: number): number {
  const pctChange = (currentPrice - pos.entryPrice) / Math.max(0.01, pos.entryPrice);
  const raw = pos.dir === 'LONG' ? pos.notional * pctChange : pos.notional * -pctChange;
  return +raw.toFixed(2);
}

/**
 * 极简单一联动规则：
 * 1. 基础攻击 × 武器等级倍率（1级=1倍，每升1级 +30% 伤害）
 * 2. 下本时若你在目标股票上处于赚钱状态（买涨买跌都算）：获得最高 +60% 伤害加成
 * 3. 若买对方向且该股当日已涨停或跌停封板：直接触发「封板狂暴（伤害翻倍）」
 * 4. 亏钱或未持仓时绝不倒扣基础伤害，方便绝境下本救仓！
 */
export function computeWeaponStats(
  weapon: WeaponInstance,
  targetStock: StockState | null,
  positions: Position[]
): ComputedWeaponStats {
  const levelMult = +(1 + (weapon.level - 1) * 0.3).toFixed(2);

  if (!targetStock) {
    return {
      finalDamage: Math.max(1, Math.round(weapon.baseDamage * levelMult)),
      levelMult,
      profitMult: 1.0,
      visualScale: 1.0,
      isLimitFrenzy: false,
      statusBadge: `标准战力（${weapon.level}级）`
    };
  }

  const limitUpPrice = +(targetStock.prevClose * 1.1).toFixed(2);
  const limitDownPrice = +Math.max(0.5, targetStock.prevClose * 0.9).toFixed(2);
  const atLimitUp = targetStock.price >= limitUpPrice - 0.005;
  const atLimitDown = targetStock.price <= limitDownPrice + 0.005;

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

  const isLimitFrenzy = (atLimitUp && hasLong && totalPnL > 0) || (atLimitDown && hasShort && totalPnL > 0);

  if (isLimitFrenzy) {
    const profitMult = 2.0;
    return {
      finalDamage: Math.max(1, Math.round(weapon.baseDamage * levelMult * profitMult)),
      levelMult,
      profitMult,
      visualScale: 1.52,
      isLimitFrenzy: true,
      statusBadge: '🔥 封板狂暴（伤害翻倍）'
    };
  }

  if (totalMargin > 0 && totalPnL > 0) {
    const returnRate = totalPnL / totalMargin;
    const bonus = Math.min(0.6, Math.max(0.08, returnRate * 0.55));
    const profitMult = +(1 + bonus).toFixed(2);
    const pctText = Math.round(bonus * 100);
    return {
      finalDamage: Math.max(1, Math.round(weapon.baseDamage * levelMult * profitMult)),
      levelMult,
      profitMult,
      visualScale: +(1 + bonus * 0.55).toFixed(2),
      isLimitFrenzy: false,
      statusBadge: `📈 赚钱加持（伤害 +${pctText}%）`
    };
  }

  return {
    finalDamage: Math.max(1, Math.round(weapon.baseDamage * levelMult)),
    levelMult,
    profitMult: 1.0,
    visualScale: 1.0,
    isLimitFrenzy: false,
    statusBadge: totalMargin > 0 && totalPnL < 0 ? '🛡️ 逆风救仓（基础战力不减）' : `标准战力（${weapon.level}级）`
  };
}

export function getWeaponDef(kind: WeaponKind): WeaponDef {
  return WEAPON_CATALOG.find((w) => w.kind === kind) ?? WEAPON_CATALOG[0];
}
