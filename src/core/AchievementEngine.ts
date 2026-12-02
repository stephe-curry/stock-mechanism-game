export type AchievementId =
  | 'prologue_scammed'
  | 'buy_top'
  | 'first_profit'
  | 'diamond_hands'
  | 'let_it_burn'
  | 'loan_rescue'
  | 'trap_reverser'
  | 'bubble_surfer'
  | 'st_miracle'
  | 'rival_slayer'
  | 'short_god'
  | 'limit_frenzy';

export interface AchievementDef {
  id: AchievementId;
  icon: string;
  title: string;
  desc: string;
}

export const ACHIEVEMENT_CATALOG: AchievementDef[] = [
  { id: 'prologue_scammed', icon: '🤡', title: '家人们谁懂啊', desc: '在序章听信偶像勇者亚瑟喊单，体验人生第一次光速爆仓' },
  { id: 'buy_top', icon: '📈', title: '山顶风好凉', desc: '买涨开仓精准买在近期走势最高点' },
  { id: 'first_profit', icon: '💰', title: '回本第一刀', desc: '首次盈利平仓落袋为安' },
  { id: 'diamond_hands', icon: '💎', title: '不卖就不算亏', desc: '单笔浮亏超过 40% 依然头铁硬扛过夜' },
  { id: 'let_it_burn', icon: '🪦', title: '杀就杀吧', desc: '爆仓抢救时果断认栽保留残值火种' },
  { id: 'loan_rescue', icon: '🦈', title: '以贷养仓大师', desc: '向放贷娘莉莉丝借救命贷硬生生救活危仓' },
  { id: 'trap_reverser', icon: '🕵️', title: '反割庄家韭菜', desc: '找女记者克拉拉识破财阀杀猪盘假内幕' },
  { id: 'bubble_surfer', icon: '🫧', title: '狂暴泡沫冲浪手', desc: '首次撕裂涨跌停封板，将股价推入 ±10% 以上的泡沫超载区' },
  { id: 'st_miracle', icon: '⚒️', title: '草根摘帽神话', desc: '助推濒危·老王铁铺突破 10 金币摘帽并解锁《弑神草根太刀》' },
  { id: 'rival_slayer', icon: '⚔️', title: '断人财路如杀人父母', desc: '在副本中正面击溃前来护盘截杀你的龙虎榜明星游资' },
  { id: 'short_god', icon: '📉', title: '大空头降临', desc: '单笔买跌平仓净赚超过 100 万金币' },
  { id: 'limit_frenzy', icon: '🔥', title: '破板剑神', desc: '触发武器【泡沫超载觉醒形态】大杀四方' }
];

export class AchievementEngine {
  private unlocked = new Set<AchievementId>();
  private recentQueue: AchievementDef[] = [];

  public unlock(id: AchievementId): AchievementDef | null {
    if (this.unlocked.has(id)) return null;
    const def = ACHIEVEMENT_CATALOG.find((a) => a.id === id);
    if (!def) return null;
    this.unlocked.add(id);
    this.recentQueue.push(def);
    return def;
  }

  public isUnlocked(id: AchievementId): boolean {
    return this.unlocked.has(id);
  }

  public popNewlyUnlocked(): AchievementDef | null {
    return this.recentQueue.shift() ?? null;
  }

  public getUnlockedCount(): number {
    return this.unlocked.size;
  }

  public getTotalCount(): number {
    return ACHIEVEMENT_CATALOG.length;
  }

  public getAll(): Array<AchievementDef & { unlocked: boolean }> {
    return ACHIEVEMENT_CATALOG.map((a) => ({ ...a, unlocked: this.unlocked.has(a.id) }));
  }

  public exportIds(): AchievementId[] {
    return Array.from(this.unlocked);
  }

  public importIds(ids: string[]): void {
    this.unlocked.clear();
    this.recentQueue = [];
    for (const id of ids) {
      if (ACHIEVEMENT_CATALOG.some((a) => a.id === id)) {
        this.unlocked.add(id as AchievementId);
      }
    }
  }
}
