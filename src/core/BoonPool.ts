import { RaidBoon } from './types';

/**
 * 16 张「金融黑幕 × 动作质变」邪道肉鸽神卡（彻底淘汰白开水纯数值卡）
 */
export const RAID_BOON_POOL: RaidBoon[] = [
  {
    id: 'b_leverage_lightning',
    icon: '⚡',
    tag: '杠杆邪道',
    title: '五十倍疯狗',
    desc: '目标股持仓每有 10 倍杠杆，普攻额外劈出 1 道连锁闪电（最多 5 道）！'
  },
  {
    id: 'b_quant_missiles',
    icon: '🚀',
    tag: '量化弹幕',
    title: '高频量化波段',
    desc: '副本内行情每跳动或受战斗脉冲 1 次，脚下自动发射 2 枚追踪导弹！'
  },
  {
    id: 'b_bubble_blower',
    icon: '🫧',
    tag: '泡沫控盘',
    title: '泡沫吹鼓手',
    desc: '砸毁设施、护送成功或击碎老板盾时，直接撕开涨跌停封板并多推盘 4%！'
  },
  {
    id: 'b_rat_trading',
    icon: '🐀',
    tag: '内幕印钞',
    title: '内幕老鼠仓',
    desc: '击碎老板护盘金盾瞬间，当场免税爆出当前持仓浮盈 18%（保底每幕 6 万）现金！'
  },
  {
    id: 'b_blood_chip',
    icon: '🩸',
    tag: '绝境爆种',
    title: '带血筹码',
    desc: '生命值低于 65% 或处于浮亏红温时，武器强制锁定【泡沫超载觉醒形态】！'
  },
  {
    id: 'b_stream_pump',
    icon: '📹',
    tag: '散户跟风',
    title: '直播带货王',
    desc: '翻滚穿过敌人或弹幕附近时，直播间沸腾顺你意图推盘 1.5% 并恢复 14 点护盾！'
  },
  {
    id: 'b_short_squeeze',
    icon: '🔨',
    tag: '破盾核爆',
    title: '恶意逼空锤',
    desc: '对老板护盘金盾伤害翻倍（200%），且破盾瞬间引发的股价暴击幅度翻倍！'
  },
  {
    id: 'b_circuit_master',
    icon: '⏱️',
    tag: '时停收割',
    title: '熔断收割者',
    desc: '触发大盘熔断子弹时间时立即刷新 K 键战技冷却，且时停期间全伤害 +45%！'
  },
  {
    id: 'b_chain_liquidation',
    icon: '💣',
    tag: '连环爆仓',
    title: '连环强平爆破',
    desc: '击杀任何敌人都会引发强平殉爆，炸伤周围怪物并爆出双倍金币！'
  },
  {
    id: 'b_vampire_dividend',
    icon: '🍷',
    tag: '永续续航',
    title: '股息吸血鬼',
    desc: '每次攻击命中恢复 5 点护盾，击杀敌人额外回复 12 点生命值！'
  },
  {
    id: 'b_insider_shield',
    icon: '🛡️',
    tag: '免死底牌',
    title: '机构护盘金甲',
    desc: '护盾上限 +70 并立刻补满；本场首次受到致死伤害时锁 1 血免死并无敌 3 秒！'
  },
  {
    id: 'b_dash_insider',
    icon: '💨',
    tag: '机动刺杀',
    title: '瞬步抢筹',
    desc: '空格翻滚冷却加快 35%，翻滚后的下一刀必定暴击（伤害提高 75%）！'
  },
  {
    id: 'b_panic_harvest',
    icon: '🦅',
    tag: '警戒增伤',
    title: '恐慌秃鹫',
    desc: '财阀警戒度每有 20 点，你的所有攻击伤害直接提高 12%（最高 +60%）！'
  },
  {
    id: 'b_skill_overclock',
    icon: '🌀',
    tag: '技能控盘',
    title: '算法超频',
    desc: 'K 键/右键战技冷却缩短 38%，每次释放战技顺势推动目标股价 1%！'
  },
  {
    id: 'b_execute_short',
    icon: '🗡️',
    tag: '残血斩首',
    title: '落井下石',
    desc: '对半血以下敌人或破盾眩晕中的首领造成的伤害提高 45%！'
  },
  {
    id: 'b_bribe_double',
    icon: '💼',
    tag: '通吃黑金',
    title: '双面黑手套',
    desc: '本场击败老板后无论选「真刀斩杀」还是「收黑钱养寇」，现金赏金翻倍！'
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
