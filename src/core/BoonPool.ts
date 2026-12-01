import { RaidBoon } from './types';

/**
 * 12 张一眼看懂的纯大白话副本三选一强化卡（砍掉复杂羁绊凑件，零缩写）
 */
export const RAID_BOON_POOL: RaidBoon[] = [
  {
    id: 'b_haste',
    icon: '⚡',
    title: '极速连击',
    desc: '普通攻击速度提高 30%'
  },
  {
    id: 'b_shield_break',
    icon: '🔨',
    title: '专业破盾',
    desc: '打公司老板的护盘金盾时伤害翻倍'
  },
  {
    id: 'b_big_shield',
    icon: '🛡️',
    title: '加厚护盾',
    desc: '护盾上限增加 50 点并立刻补满'
  },
  {
    id: 'b_heal_pack',
    icon: '❤️',
    title: '战场急救包',
    desc: '立刻恢复 90 点血量与 40 点护盾'
  },
  {
    id: 'b_market_punch',
    icon: '💥',
    title: '超级推盘手',
    desc: '砸护设施或击碎老板盾时，股价额外多波动 3%'
  },
  {
    id: 'b_crit_edge',
    icon: '🗡️',
    title: '致命利刃',
    desc: '所有攻击造成的伤害直接提高 28%'
  },
  {
    id: 'b_swift_boots',
    icon: '👟',
    title: '疾风跑鞋',
    desc: '移动速度提高 25%，翻滚恢复更快'
  },
  {
    id: 'b_leech_shield',
    icon: '✨',
    title: '攻守兼备',
    desc: '每次攻击命中敌人自动恢复 4 点护盾'
  },
  {
    id: 'b_death_boom',
    icon: '💣',
    title: '连环爆破',
    desc: '击杀敌人后在原地爆炸，炸伤周围怪物'
  },
  {
    id: 'b_dash_crit',
    icon: '💨',
    title: '翻滚必爆',
    desc: '按空格翻滚后的下一次攻击伤害提高 65%'
  },
  {
    id: 'b_skill_fast',
    icon: '🌀',
    title: '技能速充',
    desc: '右键技能的冷却时间缩短 30%'
  },
  {
    id: 'b_execute',
    icon: '🔥',
    title: '落井下石',
    desc: '对半血以下敌人造成的伤害提高 35%'
  }
];

export function rollThreeRaidBoons(excludeIds?: Set<string>): RaidBoon[] {
  const fresh = excludeIds ? RAID_BOON_POOL.filter((b) => !excludeIds.has(b.id)) : [...RAID_BOON_POOL];
  const pool = fresh.length >= 3 ? [...fresh] : [...RAID_BOON_POOL];
  for (let i = pool.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [pool[i], pool[j]] = [pool[j], pool[i]];
  }
  return pool.slice(0, 3);
}
