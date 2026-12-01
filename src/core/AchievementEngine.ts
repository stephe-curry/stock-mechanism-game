export type AchievementId =
  | 'buy_top'
  | 'first_profit'
  | 'diamond_hands'
  | 'let_it_burn'
  | 'loan_rescue'
  | 'short_god'
  | 'limit_frenzy'
  | 'ipo_tycoon';

export interface AchievementDef {
  id: AchievementId;
  icon: string;
  title: string;
  desc: string;
}

export const ACHIEVEMENT_CATALOG: AchievementDef[] = [
  { id: 'buy_top', icon: '📈', title: '现在买入，一定爆赚', desc: '买涨开仓正好买在近期走势高点' },
  { id: 'first_profit', icon: '💰', title: '老实赚钱，很枯燥吧', desc: '首次盈利平仓落袋为安' },
  { id: 'diamond_hands', icon: '💎', title: '不卖就不算亏', desc: '单笔亏损超过 40% 依然硬扛过夜' },
  { id: 'let_it_burn', icon: '🪦', title: '杀就杀吧', desc: '爆仓抢救时果断选择认栽平仓' },
  { id: 'loan_rescue', icon: '🦈', title: '救命贷自救大师', desc: '借地精救命贷补仓保住危仓' },
  { id: 'short_god', icon: '📉', title: '空头战神', desc: '单笔买跌平仓盈利达到 150 万金币以上' },
  { id: 'limit_frenzy', icon: '🔥', title: '封板狂暴战神', desc: '买中涨停或跌停并触发武器封板狂暴' },
  { id: 'ipo_tycoon', icon: '🏦', title: '新股上市大亨', desc: '资产晋升段位并迎来第一批新股上市' }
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
