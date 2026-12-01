import { SoundEngine } from '../audio/SoundEngine';
import { rollThreeRaidBoons } from '../core/BoonPool';
import { CombatSim, getRaidBountyByTier, isBossKind } from '../core/CombatSim';
import {
  formatCnCoins,
  formatCnShort,
  formatDualPnL,
  formatSignedCnCoins,
  getCompanyVenueName,
  MIN_ORDER_MARGIN,
  VICTORY_EQUITY_TARGET
} from '../core/MarketEngine';
import { deserializeGameState, peekSaveSummary, serializeGameState } from '../core/SaveSystem';
import { GamePhase, RaidBoon, RaidLedger, StockId, WeaponKind } from '../core/types';
import { getPositionPnL, getWeaponDef, getWeaponUpgradeCost, MAX_WEAPON_LEVEL } from '../core/WeaponCalculator';
import { PaperStage } from '../render25d/PaperStage';

const SAVE_STORAGE_KEY = 'short_demon_castle_save_v4';

type HallTab = 'MARKET' | 'WEAPONS' | 'TAVERN' | 'STATS';

function escapeHtml(raw: string): string {
  return raw
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function fmtCoins(n: number): string {
  return formatCnCoins(n);
}

function fmtSignedCoins(n: number): string {
  return formatSignedCnCoins(n);
}

function fmtFullSignedCoins(n: number): string {
  const v = Math.round(n);
  return `${v >= 0 ? '+' : ''}${v.toLocaleString()} 金币`;
}

function fmtPosPnlSub(pnl: number, returnPct: number): string {
  const abs = Math.abs(Math.round(pnl));
  const cnTag = abs >= 10_000 ? `${pnl >= 0 ? '+' : '-'}${formatCnShort(abs)} · ` : '';
  return `${cnTag}${fmtPct(returnPct)}`;
}

function fmtPct(ratio: number): string {
  const pct = ratio * 100;
  return `${pct >= 0 ? '+' : ''}${pct.toFixed(1)}%`;
}

function buildLedgerHtml(ledger: RaidLedger, currentCash: number): string {
  return `
    <div class="ledger-box">
      <div style="font-size:12px;font-weight:900;color:#94a3b8;margin-bottom:2px">🧾 本场现金对账单（不含未平仓股市浮盈）</div>
      <div class="ledger-row"><span>进本前可用现金</span><b>${fmtCoins(ledger.cashBeforeRaid)}</b></div>
      <div class="ledger-row"><span>战斗掉落（清怪 / 砸设施 / 拾取）</span><b style="color:#4ade80">+${fmtCoins(ledger.combatDrops)}</b></div>
      ${ledger.bounty > 0 ? `<div class="ledger-row"><span>行动基础补贴</span><b style="color:#fde047">+${fmtCoins(ledger.bounty)}</b></div>` : ''}
      ${ledger.paparazziReward > 0 ? `<div class="ledger-row"><span>克拉拉对赌奖金</span><b style="color:#fde047">+${fmtCoins(ledger.paparazziReward)}</b></div>` : ''}
      ${ledger.medicalFee > 0 ? `<div class="ledger-row"><span>担架急救医药费</span><b style="color:#f87171">-${fmtCoins(ledger.medicalFee)}</b></div>` : ''}
      <div class="ledger-row total"><span>当前可用现金</span><b style="color:#fde047">${fmtCoins(currentCash)}</b></div>
    </div>
  `;
}

export class GameOverlay {
  private lastPhase: GamePhase | '' = '';
  private hallTab: HallTab = 'MARKET';
  private showLoanModal = false;
  private pendingEmptyRaidConfirm: { stockId: StockId; intent: 'DUMP' | 'PUMP' } | null = null;
  private leverage = 5;
  private marginInputVal = 200_000;
  private marginRawStr = '200000';
  private marginValid = true;
  private enableTakeProfit = false;
  private enableStopLoss = false;
  private currentBoons: RaidBoon[] = [];
  private lastRenderedTick = -1;
  private lastUnlockedCount = 4;
  private toastText = '';
  private toastTimer = 0;
  private achToasts: Array<{ icon: string; title: string; desc: string; ttl: number }> = [];
  private combatHudTimer = 0;
  private raidBannerTimer = 0;
  private lastCombatStockPrice = 0;
  private combatStockFlashTimer = 0;
  private combatStockFlashDir: 'UP' | 'DOWN' | null = null;

  constructor(
    private uiRoot: HTMLElement,
    private floatLayer: HTMLElement,
    private sim: CombatSim,
    private stage: PaperStage,
    private sfx?: SoundEngine
  ) {
    window.addEventListener('keydown', (e) => this.handleHotkey(e));
    this.renderCurrentPhase(true);
  }

  private clearSavedProgress(): void {
    try {
      localStorage.removeItem(SAVE_STORAGE_KEY);
    } catch {
      // 忽略无痕模式或受限存储异常
    }
  }

  private showToast(msg: string): void {
    this.toastText = msg;
    this.toastTimer = 2.6;
    this.renderToasts();
  }

  private autoSave(): void {
    try {
      localStorage.setItem(SAVE_STORAGE_KEY, serializeGameState(this.sim));
    } catch {
      // 忽略无痕模式存储限制
    }
  }

  private handleHotkey(e: KeyboardEvent): void {
    if (e.repeat) return;
    const tag = (e.target as HTMLElement | null)?.tagName;
    if (tag === 'INPUT' || tag === 'TEXTAREA') return;

    if (this.sim.phase === 'TRADING_HALL' && this.hallTab === 'MARKET' && !this.showLoanModal) {
      if (e.key === ' ') {
        e.preventDefault();
        this.sim.setMarketSpeed(this.sim.marketSpeed === 0 ? 1 : 0);
        this.renderCurrentPhase(true);
      }
      return;
    }

    if (this.sim.phase === 'MARGIN_CALL') {
      const mc = this.sim.market.pendingMarginCalls[0];
      if (!mc) return;
      if (e.key === '1') this.tryResolveMargin(mc.posId, 'ADD_CASH');
      else if (e.key === '2') this.tryResolveMargin(mc.posId, 'BORROW');
      else if (e.key === '3') this.tryResolveMargin(mc.posId, 'LIQUIDATE');
      return;
    }

    if (this.sim.phase === 'RAID_BOON') {
      const idx = e.key === '1' ? 0 : e.key === '2' ? 1 : e.key === '3' ? 2 : -1;
      if (idx >= 0 && this.currentBoons[idx]) {
        this.sim.pickRaidBoon(this.currentBoons[idx].id);
        this.renderCurrentPhase(true);
      }
      return;
    }

    if (this.sim.phase === 'RAID_CHOICE') {
      if (e.key === '1') {
        this.sim.resolveRaidBossChoice('DUMP');
        this.autoSave();
        this.renderCurrentPhase(true);
      } else if (e.key === '2') {
        this.sim.resolveRaidBossChoice('PUMP');
        this.autoSave();
        this.renderCurrentPhase(true);
      }
      return;
    }

    if (this.sim.phase === 'RAID_HARVEST') {
      const r = this.sim.lastRaidHarvest;
      const hasStockPos = r ? this.sim.market.positions.some((p) => p.stockId === r.stockId) : false;
      if (e.key === '1' || e.key === 'Enter') {
        e.preventDefault();
        if (r && hasStockPos) {
          const res = this.sim.closePositionsForStock(r.stockId, { fromRaidHarvest: true });
          this.showToast(res.msg);
        }
        this.sim.finishRaidHarvest();
        this.autoSave();
        this.renderCurrentPhase(true);
      } else if (e.key === '2') {
        this.sim.finishRaidHarvest();
        this.autoSave();
        this.renderCurrentPhase(true);
      }
      return;
    }

    if (this.sim.phase === 'RAID_DEFEAT') {
      if (e.key === 'Enter' || e.key === ' ' || e.key === '1') {
        e.preventDefault();
        this.sim.confirmRaidDefeatReturn();
        this.autoSave();
        this.renderCurrentPhase(true);
      } else if (e.key === '2') {
        this.hallTab = 'WEAPONS';
        this.sim.confirmRaidDefeatReturn();
        this.autoSave();
        this.renderCurrentPhase(true);
      }
    }
  }

  private tryResolveMargin(posId: string, action: 'ADD_CASH' | 'BORROW' | 'LIQUIDATE'): void {
    const res = this.sim.resolveMarginCall(posId, action);
    this.showToast(res.msg);
    if (res.ok) {
      this.autoSave();
      this.renderCurrentPhase(true);
    }
  }

  public update(dt: number): void {
    // 消费战斗飘字
    while (this.sim.floatTexts.length > 0) {
      const ev = this.sim.floatTexts.shift()!;
      const screen = this.stage.worldToScreen(ev.x, 1.35, ev.z);
      const el = document.createElement('div');
      el.className = 'float-pop';
      el.style.left = `${screen.x}px`;
      el.style.top = `${screen.y}px`;
      el.style.color = ev.color;
      el.textContent = ev.text;
      this.floatLayer.appendChild(el);
      setTimeout(() => el.remove(), 950);
    }

    // 消费新解锁成就气泡
    const ach = this.sim.achievements.popNewlyUnlocked();
    if (ach) {
      this.achToasts.push({ icon: ach.icon, title: ach.title, desc: ach.desc, ttl: 4.0 });
      this.renderToasts();
    }

    if (this.toastTimer > 0) {
      this.toastTimer -= dt;
      if (this.toastTimer <= 0) {
        this.toastText = '';
        this.renderToasts();
      }
    }

    if (this.achToasts.length > 0) {
      let changed = false;
      for (const t of this.achToasts) t.ttl -= dt;
      const kept = this.achToasts.filter((t) => t.ttl > 0);
      if (kept.length !== this.achToasts.length) {
        this.achToasts = kept;
        changed = true;
      }
      if (changed) this.renderToasts();
    }

    // 阶段切换时统一由 renderCurrentPhase 处理状态初始化、重绘与自动存档
    if (this.sim.phase !== this.lastPhase) {
      if (this.sim.phase === 'RAID_BOON') {
        this.currentBoons = rollThreeRaidBoons(this.sim.activeBoons);
      }
      if (this.sim.phase === 'TRADING_HALL' || this.sim.phase === 'DAY_SUMMARY') {
        this.autoSave();
      }
      this.renderCurrentPhase(true);
      return;
    }

    // 实时盯盘大厅：每跳一根走势柱就轻量刷新数值与走势图（不打断输入框和按钮操作）
    if (this.sim.phase === 'TRADING_HALL') {
      const unlockedCount = this.sim.market.getUnlockedStocks().length;
      if (unlockedCount !== this.lastUnlockedCount) {
        this.lastUnlockedCount = unlockedCount;
        this.showToast(`🎉 新股上市！当前可交易股票已扩充至 ${unlockedCount} 只！`);
        this.autoSave();
        this.renderCurrentPhase(true);
        return;
      }
      if (this.sim.market.dayTick !== this.lastRenderedTick) {
        this.lastRenderedTick = this.sim.market.dayTick;
        this.patchTradingHallLive();
        this.autoSave();
      }
      return;
    }

    // 副本战斗中高频刷新状态栏、迷你实时走势图与进本横幅倒计时
    if (this.sim.phase === 'RAID_COMBAT') {
      if (this.raidBannerTimer > 0) this.raidBannerTimer = Math.max(0, this.raidBannerTimer - dt);
      if (this.combatStockFlashTimer > 0) this.combatStockFlashTimer = Math.max(0, this.combatStockFlashTimer - dt);

      const st = this.sim.market.stocks[this.sim.raidStockId];
      if (st && this.lastCombatStockPrice > 0) {
        const deltaRatio = (st.price - this.lastCombatStockPrice) / this.lastCombatStockPrice;
        if (Math.abs(deltaRatio) >= 0.006) {
          this.combatStockFlashDir = deltaRatio > 0 ? 'UP' : 'DOWN';
          this.combatStockFlashTimer = 0.65;
          this.lastCombatStockPrice = st.price;
        }
      }

      this.combatHudTimer += dt;
      if (this.combatHudTimer >= 0.08) {
        this.combatHudTimer = 0;
        this.renderCombatHud();
      }
    }
  }

  private renderToasts(): void {
    document.querySelectorAll('.toast-banner, .ach-toast').forEach((n) => n.remove());
    if (this.toastText) {
      const el = document.createElement('div');
      el.className = this.sim.phase === 'RAID_COMBAT' ? 'toast-banner combat-toast' : 'toast-banner';
      el.textContent = this.toastText;
      document.body.appendChild(el);
    }
    this.achToasts.forEach((t, idx) => {
      const el = document.createElement('div');
      el.className = 'ach-toast';
      el.style.bottom = `${20 + idx * 66}px`;
      el.innerHTML = `<span style="font-size:24px">${t.icon}</span><div><div style="font-size:13px;font-weight:900;color:#fde047">解锁成就：${escapeHtml(t.title)}</div><div style="font-size:11.5px;color:#cbd5e1;font-weight:700">${escapeHtml(t.desc)}</div></div>`;
      document.body.appendChild(el);
    });
  }

  private renderCurrentPhase(force = false): void {
    if (!force && this.lastPhase === this.sim.phase) return;
    const prevPhase = this.lastPhase;
    this.lastPhase = this.sim.phase;
    this.lastRenderedTick = this.sim.market.dayTick;
    this.lastUnlockedCount = this.sim.market.getUnlockedStocks().length;

    // 统一在阶段进入 RAID_COMBAT 时初始化入场横幅与行情脉冲基准，杜绝按钮直绘绕过初始化
    if (this.sim.phase === 'RAID_COMBAT' && prevPhase !== 'RAID_COMBAT') {
      const st = this.sim.market.stocks[this.sim.raidStockId];
      this.lastCombatStockPrice = st?.price ?? 0;
      this.combatStockFlashTimer = 0;
      this.combatStockFlashDir = null;
      if (this.sim.raidWave === 1 && prevPhase !== 'MARGIN_CALL') {
        this.raidBannerTimer = 1.6;
      }
    }
    this.renderToasts();

    switch (this.sim.phase) {
      case 'INTRO':
        this.renderIntro();
        break;
      case 'TRADING_HALL':
        this.renderTradingHall();
        break;
      case 'RAID_COMBAT':
        this.renderCombatHud();
        break;
      case 'RAID_BOON':
        this.renderRaidBoonPick();
        break;
      case 'RAID_CHOICE':
        this.renderRaidBossChoice();
        break;
      case 'RAID_HARVEST':
        this.renderRaidHarvestModal();
        break;
      case 'RAID_DEFEAT':
        this.renderRaidDefeatModal();
        break;
      case 'MARGIN_CALL':
        this.renderMarginCallModal();
        break;
      case 'DAY_SUMMARY':
        this.renderDaySummary();
        break;
      case 'VICTORY':
        this.renderVictory();
        break;
      case 'GAME_OVER':
        this.renderGameOver();
        break;
    }
  }

  // === 1. 开场欢迎界面（3 条极简大白话立刻看懂） ===
  private renderIntro(): void {
    let savedSummary: { day: number; equity: number; rankTier: number } | null = null;
    try {
      const raw = localStorage.getItem(SAVE_STORAGE_KEY);
      if (raw) savedSummary = peekSaveSummary(raw);
    } catch {
      savedSummary = null;
    }

    this.uiRoot.innerHTML = `
      <div class="overlay-screen">
        <div class="overlay-inner" style="max-width:680px">
          <div class="card" style="text-align:center;padding:24px 20px;border-color:#facc15">
            <div style="font-size:32px;font-weight:900;color:#fde047;margin-bottom:6px">📉 《做空魔王城》</div>
            <div style="font-size:14px;color:#cbd5e1;font-weight:700;margin-bottom:18px">
              实时看盘炒股 × 冲进地牢亲手砸盘拉盘
            </div>
            <div style="display:grid;gap:10px;text-align:left;background:#0f172a;padding:14px 16px;border-radius:12px;border:1px solid #334155;margin-bottom:18px;font-size:13.5px;line-height:1.65">
              <div><b>① 手握 100 万起步，像炒股一样心跳搏杀：</b>全市场随买随卖、涨跌停 10%。看实时走势高低点和下方快讯，选<b>买涨（涨了赚钱）</b>或<b>买跌（跌了赚钱）</b>，开 1倍~50倍高能杠杆搏暴富收益。</div>
              <div><b>② 行情不顺？直接下本干架改命：</b>每天可主动<b>下本砸盘（打跌股价）</b>或<b>下本护盘（拉涨股价）</b>！买对方向打到涨跌停封板，手里武器还会触发<b>伤害翻倍的封板狂暴</b>！</div>
              <div><b>③ 资产升段位，新股不断上市：</b>起步 4 只核心股，随着总资产提升自动上市新股（一路扩充到 22 只）。还清借款、赚够 10 亿金币并打败终局大老板「魔王城董事长」即通关！</div>
            </div>
            <div style="display:flex;gap:12px;justify-content:center;flex-wrap:wrap">
              ${
                savedSummary
                  ? `<button id="btn-continue-save" class="btn gold" style="font-size:15px;padding:12px 22px">📂 继续上次存档（第 ${savedSummary.day} 天 · 资产 ${fmtCoins(savedSummary.equity)}）</button>`
                  : ''
              }
              <button id="btn-start-new" class="btn up" style="font-size:15px;padding:12px 24px">🚀 开始全新一局</button>
            </div>
          </div>
        </div>
      </div>
    `;

    this.uiRoot.querySelector('#btn-start-new')?.addEventListener('click', () => {
      this.sim.seenIntro = true;
      this.sim.phase = 'TRADING_HALL';
      this.autoSave();
      this.renderCurrentPhase(true);
    });

    this.uiRoot.querySelector('#btn-continue-save')?.addEventListener('click', () => {
      try {
        const raw = localStorage.getItem(SAVE_STORAGE_KEY);
        if (raw && deserializeGameState(raw, this.sim)) {
          this.showToast(`已载入第 ${this.sim.market.day} 天存档！`);
          this.renderCurrentPhase(true);
          return;
        }
      } catch {
        // 忽略读取异常
      }
      this.showToast('存档读取失败，已为你开启新局');
      this.sim.phase = 'TRADING_HALL';
      this.renderCurrentPhase(true);
    });
  }

  // === 2. 主界面：实时盯盘大厅（含 4 个极简主标签 + 救命贷弹窗） ===
  private renderTradingHall(): void {
    const m = this.sim.market;
    const rankCfg = m.getRankConfig();
    const nextRank = m.getNextRankConfig();
    const equity = m.getNetEquity();
    const vs = this.sim.getVictoryStatus();
    const unlockedStocks = m.getUnlockedStocks();
    if (!m.stocks[this.sim.selectedStockId]?.unlocked && unlockedStocks[0]) {
      this.sim.selectedStockId = unlockedStocks[0].id;
    }

    const goalText = nextRank
      ? `距离晋升【${nextRank.name}（新股上市至 ${nextRank.stockCount} 只）】还差 ${fmtCoins(Math.max(0, Math.round(nextRank.unlockEquity - equity)))}`
      : vs.readyForFinalBoss
        ? '🏆 终局条件已达成！选中「魔王城控股」即可挑战终局大老板通关！'
        : `终局通关目标：总资产 ${fmtCoins(VICTORY_EQUITY_TARGET)} + 借款清零 + 击败魔王城董事长`;

    this.uiRoot.innerHTML = `
      <div class="overlay-screen">
        <div class="overlay-inner">
          <!-- 顶部主信息与标签栏 -->
          <div class="card hall-top">
            <div class="hall-metrics">
              <span class="metric-pill">📅 <b id="m-day">第 ${m.day} 天</b></span>
              <span class="metric-pill">💵 可用现金 <b id="m-cash" style="color:#fde047">${fmtCoins(m.cash)}</b></span>
              <span class="metric-pill">💎 总资产 <b id="m-equity" style="color:#4ade80">${fmtCoins(equity)}</b></span>
              <button id="btn-open-loan" class="metric-pill ${m.loanDebt > 0 ? 'warn' : ''}" style="cursor:pointer;color:#f8fafc">
                🦈 救命贷 <b id="m-loan">${formatCnShort(m.loanDebt)} / ${fmtCoins(m.getLoanLimit())}</b>
              </button>
              <span class="metric-pill">⚔️ 今日下本次数 <b style="color:#7dd3fc">${this.sim.raidsLeftToday} / ${this.sim.maxRaidsPerDay}</b></span>
              ${
                this.sfx
                  ? `<button id="btn-toggle-sfx" class="metric-pill" style="cursor:pointer;color:#f8fafc">${this.sfx.isMuted() ? '🔇 音效：关' : '🔊 音效：开'}</button>`
                  : ''
              }
            </div>
            <div style="display:flex;gap:6px;flex-wrap:wrap">
              <button class="btn ${this.hallTab === 'MARKET' ? 'active-tab' : 'sub'}" data-tab="MARKET">📈 实时盯盘</button>
              <button class="btn ${this.hallTab === 'WEAPONS' ? 'active-tab' : 'sub'}" data-tab="WEAPONS">⚔️ 武器铺</button>
              <button class="btn ${this.hallTab === 'TAVERN' ? 'active-tab' : 'sub'}" data-tab="TAVERN">🦉 克拉拉酒馆</button>
              <button class="btn ${this.hallTab === 'STATS' ? 'active-tab' : 'sub'}" data-tab="STATS">🏅 战绩与成就 (${this.sim.achievements.getUnlockedCount()}/${this.sim.achievements.getTotalCount()})</button>
            </div>
          </div>

          <!-- 段位进度与走势播放控制栏 -->
          <div class="hall-subbar">
            <div style="display:flex;align-items:center;gap:10px;flex-wrap:wrap">
              <span class="badge gold">段位 ${rankCfg.tier} · ${rankCfg.name}（已上市 ${unlockedStocks.length} / 22 只）</span>
              <span id="m-goal" style="color:#cbd5e1">${goalText}</span>
            </div>
            <div style="display:flex;align-items:center;gap:6px;flex-wrap:wrap">
              <span id="m-clock" style="color:#94a3b8;font-size:12px">今日走势 ${m.dayTick} / ${m.maxDayTicks}</span>
              <button class="btn ${this.sim.marketSpeed === 0 ? 'gold' : 'sub'}" style="padding:5px 10px;font-size:12px" data-speed="0">⏸ 暂停</button>
              <button class="btn ${this.sim.marketSpeed === 1 ? 'gold' : 'sub'}" style="padding:5px 10px;font-size:12px" data-speed="1">▶ 1倍速</button>
              <button class="btn ${this.sim.marketSpeed === 2 ? 'gold' : 'sub'}" style="padding:5px 10px;font-size:12px" data-speed="2">⏩ 2倍速</button>
              <button id="btn-end-day" class="btn sub" style="padding:5px 10px;font-size:12px">🌙 提前收盘</button>
            </div>
          </div>

          <!-- 主体内容区 -->
          <div id="hall-body"></div>
        </div>
      </div>
      ${this.showLoanModal ? this.buildLoanModalHtml() : ''}
      ${this.pendingEmptyRaidConfirm ? this.buildEmptyRaidModalHtml() : ''}
    `;

    this.uiRoot.querySelectorAll<HTMLButtonElement>('[data-tab]').forEach((btn) => {
      btn.addEventListener('click', () => {
        this.hallTab = btn.dataset.tab as HallTab;
        this.renderTradingHall();
      });
    });

    this.uiRoot.querySelectorAll<HTMLButtonElement>('[data-speed]').forEach((btn) => {
      btn.addEventListener('click', () => {
        this.sim.setMarketSpeed(Number(btn.dataset.speed) as 0 | 1 | 2);
        this.renderTradingHall();
      });
    });

    this.uiRoot.querySelector('#btn-end-day')?.addEventListener('click', () => {
      this.sim.finishCurrentDay();
      this.renderCurrentPhase(true);
    });

    this.uiRoot.querySelector('#btn-open-loan')?.addEventListener('click', () => {
      this.showLoanModal = true;
      this.renderTradingHall();
    });

    this.uiRoot.querySelector('#btn-toggle-sfx')?.addEventListener('click', () => {
      this.sfx?.toggleMute();
      this.renderTradingHall();
    });

    if (this.showLoanModal) {
      this.bindLoanModalEvents();
    }
    if (this.pendingEmptyRaidConfirm) {
      this.bindEmptyRaidModalEvents();
    }

    const body = this.uiRoot.querySelector('#hall-body') as HTMLElement;
    if (this.hallTab === 'MARKET') this.renderMarketDesk(body);
    else if (this.hallTab === 'WEAPONS') this.renderWeaponShop(body);
    else if (this.hallTab === 'TAVERN') this.renderClaraTavern(body);
    else this.renderStatsAndAchievements(body);
  }

  private renderMarketDesk(container: HTMLElement): void {
    const m = this.sim.market;
    const unlocked = m.getUnlockedStocks();
    const st = m.stocks[this.sim.selectedStockId] ?? unlocked[0];
    const dayPct = m.getDayChangePct(st.id);
    const { upper, lower } = m.getLimitBounds(st.id);
    const isUp = m.isLimitUp(st.id);
    const isDown = m.isLimitDown(st.id);
    const news = m.getLatestFlashNews();
    const wStats = this.sim.currentWeaponStats;
    const vs = this.sim.getVictoryStatus();

    const safeMax = m.getMaxSafeMargin(this.leverage);
    if (this.marginValid && this.marginInputVal > safeMax && safeMax >= MIN_ORDER_MARGIN) {
      this.marginInputVal = safeMax;
      this.marginRawStr = String(safeMax);
    }

    const stockItemsHtml = unlocked
      .map((s) => {
        const pct = m.getDayChangePct(s.id);
        const sel = s.id === st.id;
        const pos = m.positions.filter((p) => p.stockId === s.id);
        const posTag =
          pos.length > 0
            ? `<span class="badge gold">${pos.map((p) => `${p.dir === 'LONG' ? '买涨' : '买跌'}${Math.round(p.leverage)}倍`).join('·')}</span>`
            : '';
        const limTag = m.isLimitUp(s.id)
          ? '<span class="badge up">涨停</span>'
          : m.isLimitDown(s.id)
            ? '<span class="badge down">跌停</span>'
            : '';
        return `
          <button class="stock-item ${sel ? 'selected' : ''} ${s.isFinalCompany ? 'final-stock' : ''}" data-stock="${s.id}">
            <div style="display:flex;justify-content:space-between;align-items:center;gap:6px">
              <span style="font-weight:900;font-size:13px">${s.icon} ${s.name}</span>
              <span data-sprice="${s.id}" style="font-weight:900;font-size:13px;color:${pct >= 0 ? '#4ade80' : '#f87171'}">${s.price.toFixed(2)}</span>
            </div>
            <div style="display:flex;justify-content:space-between;align-items:center;gap:4px;font-size:11px;color:#94a3b8">
              <span>${s.sector} · ${s.traitLabel}</span>
              <span data-spct="${s.id}" style="font-weight:800;color:${pct >= 0 ? '#4ade80' : '#f87171'}">${fmtPct(pct)}</span>
            </div>
            ${posTag || limTag ? `<div style="display:flex;gap:4px;flex-wrap:wrap">${limTag}${posTag}</div>` : ''}
          </button>
        `;
      })
      .join('');

    const raidButtonsHtml = st.isFinalCompany
      ? `
        <button id="btn-raid-final" class="raid-big-btn final" ${!vs.readyForFinalBoss && !this.sim.endlessMode ? 'disabled' : ''}>
          <div style="font-size:15px;font-weight:900">👑 挑战终局大老板：${st.bossName}</div>
          <div style="font-size:12px;color:#fef3c7">
            ${
              vs.readyForFinalBoss || this.sim.endlessMode
                ? '条件已满足！点击立刻进入终局决战，击败即可通关！'
                : `需总资产达 ${fmtCoins(VICTORY_EQUITY_TARGET)}且借款清零方可开启`
            }
          </div>
        </button>
      `
      : this.sim.raidsLeftToday <= 0
        ? `
        <div style="grid-column:1 / -1;display:flex;flex-direction:column;gap:8px">
          <button id="btn-raid-next-day" class="raid-big-btn final" style="background:linear-gradient(135deg,#d97706,#b45309);border-color:#fde047;text-align:center;align-items:center">
            <div style="font-size:15px;font-weight:900;color:#fffbeb">🌙 今日 ${this.sim.maxRaidsPerDay} 次下本已完成 · 点击立刻收盘开启第 ${m.day + 1} 天</div>
            <div style="font-size:12px;color:#fef3c7">立刻刷新 ${this.sim.maxRaidsPerDay} 次全新下本机会，并重置新的 10% 涨跌停空间！</div>
          </button>
          <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;flex-wrap:wrap;background:#0f172a;border:1px solid #334155;border-radius:10px;padding:7px 11px;font-size:12px;color:#cbd5e1;font-weight:700">
            <span>💡 也可以继续留在本交易日看快讯做波段，或先整备：</span>
            <div style="display:flex;gap:6px">
              <button id="btn-quick-weapons" class="lev-chip">⚔️ 去武器铺升级</button>
              <button id="btn-quick-tavern" class="lev-chip">🦉 去酒馆签对赌</button>
            </div>
          </div>
        </div>
      `
        : `
        <button id="btn-raid-dump" class="raid-big-btn dump">
          <div style="font-size:14px;font-weight:900">⚔️ 下本砸盘 · 打跌【${st.name}】</div>
          <div style="font-size:11.5px;color:#fecaca">进厂砸设施 + 破老板盾 → 亲手把走势砸出大跌！（适合买跌/救空仓）</div>
        </button>
        <button id="btn-raid-pump" class="raid-big-btn pump">
          <div style="font-size:14px;font-weight:900">🛡️ 下本护盘 · 拉涨【${st.name}】</div>
          <div style="font-size:11.5px;color:#bbf7d0">护送资产车 + 击退捣乱怪 → 亲手把走势拉出大涨！（适合买涨/救多仓）</div>
        </button>
      `;

    container.innerHTML = `
      <div class="desk-grid">
        <!-- 左栏：已上市股票列表（4→22只） -->
        <div class="card" style="padding:10px">
          <div style="display:flex;justify-content:space-between;align-items:center;gap:4px;flex-wrap:wrap;margin-bottom:8px">
            <b style="font-size:13px;white-space:nowrap">📋 已上市股票（${unlocked.length} 只）</b>
            <span style="font-size:11px;color:#94a3b8;white-space:nowrap">随买随卖 · 涨跌停 10%</span>
          </div>
          <div class="stock-list-panel">${stockItemsHtml}</div>
        </div>

        <!-- 中栏：大号实时走势图 + 1行大白话快讯 + 下本干预大按钮 -->
        <div class="card chart-panel">
          <div style="display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:6px">
            <div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap">
              <span style="font-size:18px;font-weight:900">${st.icon} ${st.name}</span>
              <span class="badge info">${st.sector} · ${st.traitLabel}</span>
              <span id="c-limit-badge">${isUp ? '<span class="badge up">已涨停封板</span>' : isDown ? '<span class="badge down">已跌停封板</span>' : ''}</span>
            </div>
            <div style="text-align:right">
              <span id="c-price" style="font-size:21px;font-weight:900;color:${dayPct >= 0 ? '#4ade80' : '#f87171'}">${st.price.toFixed(2)} 金币</span>
              <span id="c-pct" style="font-size:13px;font-weight:900;margin-left:6px;color:${dayPct >= 0 ? '#4ade80' : '#f87171'}">${fmtPct(dayPct)}</span>
            </div>
          </div>

          <div style="display:flex;justify-content:space-between;font-size:11.5px;color:#94a3b8;font-weight:700;flex-wrap:wrap;gap:6px">
            <span>昨日收盘 ${st.prevClose.toFixed(2)} · 涨停价 ${upper.toFixed(2)} · 跌停价 ${lower.toFixed(2)}</span>
            <span id="c-wpn-badge" style="color:#fde047">当前武器：${this.sim.currentWeapon.icon}${this.sim.currentWeapon.name}（${wStats.statusBadge}）</span>
          </div>

          <div class="chart-canvas-wrap">
            <canvas id="live-kline-canvas"></canvas>
          </div>

          <div id="flash-news-box" class="flash-news-bar ${news.tone === 'UP' ? 'up' : news.tone === 'DOWN' ? 'down' : ''}">
            <span class="flash-tag">${news.tone === 'UP' ? '利好快讯' : news.tone === 'DOWN' ? '利空快讯' : '行情播报'}</span>
            <span class="flash-text">${escapeHtml(news.headline)}</span>
          </div>

          <div class="raid-action-strip">${raidButtonsHtml}</div>

          ${
            this.sim.activePaparazzi && this.sim.activePaparazzi.status === 'PENDING'
              ? `<div style="padding:6px 10px;border-radius:9px;background:rgba(120,53,15,0.28);border:1px solid #f59e0b;font-size:12px;font-weight:800;color:#fde68a">
                   📸 克拉拉对赌已生效：${escapeHtml(this.sim.activePaparazzi.title)}（${escapeHtml(this.sim.activePaparazzi.goalText)}）
                 </div>`
              : ''
          }
        </div>

        <!-- 右栏：极简下单面板 + 当前持仓列表 -->
        <div class="card order-panel">
          <div style="font-size:14px;font-weight:900;display:flex;justify-content:space-between;align-items:center">
            <span>💼 交易下单 · ${st.name}</span>
            <span style="font-size:11px;color:#94a3b8">手续费 0.15%</span>
          </div>

          <div>
            <div style="font-size:11.5px;color:#94a3b8;font-weight:800;margin-bottom:5px">选择杠杆倍数（默认5倍稳健上手，50倍狂暴封板一把翻5倍）</div>
            <div class="lev-row">
              ${[1, 2, 5, 10, 20, 50]
                .map(
                  (lv) =>
                    `<button class="lev-chip ${lv === 50 ? 'frenzy' : ''} ${this.leverage === lv ? 'active' : ''}" data-lev="${lv}">${lv === 50 ? '🔥 50倍狂暴' : `${lv}倍杠杆`}</button>`
                )
                .join('')}
            </div>
          </div>

          <div>
            <div style="display:flex;justify-content:space-between;align-items:center;gap:6px;flex-wrap:wrap;margin-bottom:5px">
              <span style="font-size:11.5px;color:#94a3b8;font-weight:800;white-space:nowrap">投入本金（金币）</span>
              <div style="display:flex;gap:4px;flex-wrap:nowrap">
                <button class="lev-chip" data-pct="0.25">四分之一</button>
                <button class="lev-chip" data-pct="0.5">一半资金</button>
                <button class="lev-chip" data-pct="1">最大可用</button>
              </div>
            </div>
            <input id="input-margin" class="margin-input ${this.marginValid ? '' : 'invalid'}" type="number" min="${MIN_ORDER_MARGIN}" step="10000" value="${escapeHtml(this.marginRawStr)}" />
          </div>

          <div id="order-risk-preview" class="risk-preview-bar"></div>

          <div style="display:flex;gap:10px;flex-wrap:wrap;font-size:11.5px;font-weight:800;color:#cbd5e1">
            <label style="display:inline-flex;align-items:center;gap:5px;cursor:pointer;white-space:nowrap">
              <input id="chk-tp" type="checkbox" ${this.enableTakeProfit ? 'checked' : ''} /> 自动止盈（赚50%平）
            </label>
            <label style="display:inline-flex;align-items:center;gap:5px;cursor:pointer;white-space:nowrap">
              <input id="chk-sl" type="checkbox" ${this.enableStopLoss ? 'checked' : ''} /> 自动止损（亏35%平）
            </label>
          </div>

          <div style="display:grid;grid-template-columns:1fr 1fr;gap:8px">
            <button id="btn-open-long" class="btn up" style="padding:11px 8px;font-size:13.5px" ${isUp || !this.marginValid ? 'disabled' : ''}>
              📈 买涨<br><span id="btn-open-long-sub" style="font-size:10.5px;font-weight:700;opacity:0.9">${isUp ? '已涨停禁新买' : '涨了赚钱'}</span>
            </button>
            <button id="btn-open-short" class="btn down" style="padding:11px 8px;font-size:13.5px" ${isDown || !this.marginValid ? 'disabled' : ''}>
              📉 买跌<br><span id="btn-open-short-sub" style="font-size:10.5px;font-weight:700;opacity:0.9">${isDown ? '已跌停禁新买' : '跌了赚钱'}</span>
            </button>
          </div>

          <div style="border-top:1px solid #2c384e;padding-top:8px;display:flex;flex-direction:column;gap:6px">
            <div style="display:flex;justify-content:space-between;align-items:center">
              <b id="pos-count-title" style="font-size:12.5px">📊 当前持仓（${m.positions.length} 笔）</b>
              <button id="btn-close-all" class="btn sub" style="padding:4px 9px;font-size:11.5px;display:${m.positions.length > 0 ? 'inline-flex' : 'none'}">一键全部平仓</button>
            </div>
            <div id="pos-list-box" class="pos-list"></div>
          </div>
        </div>
      </div>
    `;

    // 绑定事件
    container.querySelectorAll<HTMLButtonElement>('[data-stock]').forEach((btn) => {
      btn.addEventListener('click', () => {
        this.sim.selectedStockId = btn.dataset.stock as StockId;
        this.renderTradingHall();
      });
    });

    container.querySelectorAll<HTMLButtonElement>('[data-lev]').forEach((btn) => {
      btn.addEventListener('click', () => {
        this.leverage = Number(btn.dataset.lev);
        const mx = m.getMaxSafeMargin(this.leverage);
        if (this.marginValid && this.marginInputVal > mx && mx >= MIN_ORDER_MARGIN) {
          this.marginInputVal = mx;
          this.marginRawStr = String(mx);
        }
        this.renderTradingHall();
      });
    });

    container.querySelectorAll<HTMLButtonElement>('[data-pct]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const ratio = Number(btn.dataset.pct);
        const mx = m.getMaxSafeMargin(this.leverage);
        const nextVal = mx >= MIN_ORDER_MARGIN ? Math.max(MIN_ORDER_MARGIN, Math.floor(mx * ratio)) : Math.max(0, Math.floor(mx * ratio));
        this.marginInputVal = nextVal;
        this.marginRawStr = String(nextVal);
        this.marginValid = nextVal >= MIN_ORDER_MARGIN;
        const input = container.querySelector('#input-margin') as HTMLInputElement | null;
        if (input) {
          input.value = this.marginRawStr;
          input.classList.toggle('invalid', !this.marginValid);
        }
        this.updateOrderRiskPreview();
      });
    });

    const marginInput = container.querySelector('#input-margin') as HTMLInputElement | null;
    marginInput?.addEventListener('input', () => {
      const raw = marginInput.value.trim();
      this.marginRawStr = raw;
      const val = raw === '' ? Number.NaN : Number(raw);
      if (Number.isFinite(val) && val >= MIN_ORDER_MARGIN) {
        this.marginInputVal = Math.floor(val);
        this.marginValid = true;
      } else {
        this.marginInputVal = Number.isFinite(val) ? Math.floor(val) : 0;
        this.marginValid = false;
      }
      marginInput.classList.toggle('invalid', !this.marginValid);
      this.updateOrderRiskPreview();
    });

    container.querySelector('#chk-tp')?.addEventListener('change', (e) => {
      this.enableTakeProfit = (e.target as HTMLInputElement).checked;
    });
    container.querySelector('#chk-sl')?.addEventListener('change', (e) => {
      this.enableStopLoss = (e.target as HTMLInputElement).checked;
    });

    const handleOpen = (dir: 'LONG' | 'SHORT'): void => {
      // 提交瞬间实时读取输入框当前值，杜绝旧缓存本金误成交
      const inputEl = container.querySelector('#input-margin') as HTMLInputElement | null;
      const raw = inputEl ? inputEl.value.trim() : this.marginRawStr;
      const liveMargin = raw === '' ? Number.NaN : Number(raw);
      if (!Number.isFinite(liveMargin) || liveMargin < MIN_ORDER_MARGIN) {
        this.marginValid = false;
        this.marginRawStr = raw;
        inputEl?.classList.add('invalid');
        this.updateOrderRiskPreview();
        this.showToast(`投入本金无效，请输入不少于 ${fmtCoins(MIN_ORDER_MARGIN)} 的正数金额`);
        return;
      }
      this.marginInputVal = Math.floor(liveMargin);
      this.marginRawStr = String(this.marginInputVal);
      this.marginValid = true;
      const tp = this.enableTakeProfit ? 0.5 : undefined;
      const sl = this.enableStopLoss ? 0.35 : undefined;
      const res = this.sim.openPlayerPosition(st.id, dir, this.marginInputVal, this.leverage, tp, sl);
      this.showToast(res.msg);
      if (res.ok) {
        this.autoSave();
        this.renderTradingHall();
      }
    };

    container.querySelector('#btn-open-long')?.addEventListener('click', () => handleOpen('LONG'));
    container.querySelector('#btn-open-short')?.addEventListener('click', () => handleOpen('SHORT'));

    container.querySelector('#btn-close-all')?.addEventListener('click', () => {
      const notices = this.sim.closeAllPlayerPositions();
      if (notices[0]) this.showToast(notices[0].text);
      this.autoSave();
      this.renderTradingHall();
    });

    const tryStartRaid = (intent: 'DUMP' | 'PUMP'): void => {
      const hasStockPos = m.positions.some((p) => p.stockId === st.id);
      if (!hasStockPos) {
        this.pendingEmptyRaidConfirm = { stockId: st.id, intent };
        this.renderTradingHall();
        return;
      }
      const res = this.sim.startRaid(st.id, intent);
      this.showToast(res.msg);
      if (res.ok) this.renderCurrentPhase(true);
    };

    container.querySelector('#btn-raid-dump')?.addEventListener('click', () => tryStartRaid('DUMP'));
    container.querySelector('#btn-raid-pump')?.addEventListener('click', () => tryStartRaid('PUMP'));
    container.querySelector('#btn-raid-final')?.addEventListener('click', () => {
      const res = this.sim.startRaid(st.id, 'DUMP');
      this.showToast(res.msg);
      if (res.ok) this.renderCurrentPhase(true);
    });
    container.querySelector('#btn-raid-next-day')?.addEventListener('click', () => {
      this.sim.finishCurrentDay();
      this.renderCurrentPhase(true);
    });
    container.querySelector('#btn-quick-weapons')?.addEventListener('click', () => {
      this.hallTab = 'WEAPONS';
      this.renderTradingHall();
    });
    container.querySelector('#btn-quick-tavern')?.addEventListener('click', () => {
      this.hallTab = 'TAVERN';
      this.renderTradingHall();
    });

    this.updateOrderRiskPreview();
    this.renderPositionsList();
    this.drawCandlestickChart();
  }

  private syncOrderButtonsDisabled(): void {
    const m = this.sim.market;
    const st = m.stocks[this.sim.selectedStockId];
    if (!st) return;
    const isUp = m.isLimitUp(st.id);
    const isDown = m.isLimitDown(st.id);
    const btnLong = this.uiRoot.querySelector('#btn-open-long') as HTMLButtonElement | null;
    const btnLongSub = this.uiRoot.querySelector('#btn-open-long-sub') as HTMLElement | null;
    const btnShort = this.uiRoot.querySelector('#btn-open-short') as HTMLButtonElement | null;
    const btnShortSub = this.uiRoot.querySelector('#btn-open-short-sub') as HTMLElement | null;
    const disableLong = isUp || !this.marginValid;
    const disableShort = isDown || !this.marginValid;
    if (btnLong && btnLong.disabled !== disableLong) btnLong.disabled = disableLong;
    if (btnLongSub) {
      const nextTxt = isUp ? '已涨停禁新买' : !this.marginValid ? '请先填有效本金' : '涨了赚钱';
      if (btnLongSub.textContent !== nextTxt) btnLongSub.textContent = nextTxt;
    }
    if (btnShort && btnShort.disabled !== disableShort) btnShort.disabled = disableShort;
    if (btnShortSub) {
      const nextTxt = isDown ? '已跌停禁新买' : !this.marginValid ? '请先填有效本金' : '跌了赚钱';
      if (btnShortSub.textContent !== nextTxt) btnShortSub.textContent = nextTxt;
    }
  }

  private updateOrderRiskPreview(): void {
    const box = this.uiRoot.querySelector('#order-risk-preview');
    if (!box) return;
    const m = this.sim.market;
    if (!this.marginValid || !Number.isFinite(this.marginInputVal) || this.marginInputVal < MIN_ORDER_MARGIN) {
      box.innerHTML = `<span style="color:#f87171">⚠️ 请输入至少 <b>${fmtCoins(MIN_ORDER_MARGIN)}</b> 的有效正数本金（当前不可下单）</span>`;
      this.syncOrderButtonsDisabled();
      return;
    }
    const margin = Math.floor(this.marginInputVal);
    const notional = margin * this.leverage;
    const fee = m.calcTradeFee(notional);
    const maxAdverse = this.leverage <= 1 ? '永不爆仓（无强平风险）' : `反向波动约 ${(80 / this.leverage).toFixed(1)}% 触发爆仓红线`;
    box.innerHTML = `本金 <b>${fmtCoins(margin)}</b> × <b>${this.leverage}倍</b> = 操作规模 <b>${fmtCoins(notional)}</b>（手续费 ${fmtCoins(fee)}）<br>${maxAdverse}`;
    this.syncOrderButtonsDisabled();
  }

  private renderPositionsList(): void {
    const box = this.uiRoot.querySelector('#pos-list-box') as HTMLElement | null;
    if (!box) return;
    const m = this.sim.market;
    const sig = m.positions.map((p) => `${p.id}:${p.margin}:${p.leverage}`).join('|');

    // 同步刷新标题持仓笔数与「一键全部平仓」入口，确保自动止盈/止损清仓后不脱节
    const countEl = this.uiRoot.querySelector('#pos-count-title');
    if (countEl) countEl.textContent = `📊 当前持仓（${m.positions.length} 笔）`;
    const closeAllBtn = this.uiRoot.querySelector('#btn-close-all') as HTMLElement | null;
    if (closeAllBtn) closeAllBtn.style.display = m.positions.length > 0 ? 'inline-flex' : 'none';

    if (m.positions.length === 0) {
      if (box.dataset.posSig !== '') {
        box.dataset.posSig = '';
        box.innerHTML = `<div style="font-size:12px;color:#64748b;text-align:center;padding:14px 4px">当前空仓，看准左侧走势和下方快讯随时下手！</div>`;
      }
      return;
    }

    // 持仓结构没变时只原地更新盈亏数字，绝不销毁「平仓」按钮导致 2倍速下吞点击！
    if (box.dataset.posSig === sig) {
      for (const pos of m.positions) {
        const st = m.stocks[pos.stockId];
        const pnl = getPositionPnL(pos, st.price);
        const returnPct = pnl / Math.max(1, pos.margin);
        const danger = pos.leverage > 1 && returnPct <= -0.55;
        const row = box.querySelector(`[data-pos-row="${pos.id}"]`) as HTMLElement | null;
        if (row) row.className = `pos-row ${danger ? 'danger' : ''}`;
        const pnlBox = box.querySelector(`[data-pos-pnl="${pos.id}"]`) as HTMLElement | null;
        if (pnlBox) {
          pnlBox.style.color = pnl >= 0 ? '#4ade80' : '#f87171';
          const numEl = pnlBox.firstElementChild;
          const pctEl = pnlBox.lastElementChild;
          if (numEl) numEl.textContent = fmtFullSignedCoins(pnl);
          if (pctEl) pctEl.textContent = fmtPosPnlSub(pnl, returnPct);
        }
        const closeBtn = box.querySelector(`[data-close-pos="${pos.id}"]`) as HTMLElement | null;
        if (closeBtn) closeBtn.className = `btn ${pnl >= 0 ? 'gold' : 'down'}`;
      }
      return;
    }

    box.dataset.posSig = sig;
    box.innerHTML = m.positions
      .map((pos) => {
        const st = m.stocks[pos.stockId];
        const pnl = getPositionPnL(pos, st.price);
        const returnPct = pnl / Math.max(1, pos.margin);
        const danger = pos.leverage > 1 && returnPct <= -0.55;
        const liq = m.getLiquidationPrice(pos);
        return `
          <div class="pos-row ${danger ? 'danger' : ''}" data-pos-row="${pos.id}">
            <div style="min-width:0">
              <div>
                <span style="color:${pos.dir === 'LONG' ? '#4ade80' : '#f87171'}">${pos.dir === 'LONG' ? '买涨' : '买跌'}</span>
                ${st.name} · ${Math.round(pos.leverage)}倍杠杆
                ${danger ? '<span class="badge down" style="margin-left:3px">高危</span>' : ''}
              </div>
              <div style="font-size:11px;color:#94a3b8;margin-top:2px">
                本金 ${formatCnShort(pos.margin)} · 均价 ${pos.entryPrice.toFixed(2)}${liq ? ` · 爆仓价 ${liq.toFixed(2)}` : ''}
              </div>
            </div>
            <div style="display:flex;align-items:center;gap:6px;flex-shrink:0">
              <div data-pos-pnl="${pos.id}" style="text-align:right;color:${pnl >= 0 ? '#4ade80' : '#f87171'}">
                <div>${fmtFullSignedCoins(pnl)}</div>
                <div style="font-size:10.5px">${fmtPosPnlSub(pnl, returnPct)}</div>
              </div>
              <button class="btn ${pnl >= 0 ? 'gold' : 'down'}" style="padding:7px 11px;font-size:12px" data-close-pos="${pos.id}">💰 平仓</button>
            </div>
          </div>
        `;
      })
      .join('');

    box.querySelectorAll<HTMLButtonElement>('[data-close-pos]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const res = this.sim.closePlayerPosition(btn.dataset.closePos!);
        this.showToast(res.msg);
        this.autoSave();
        this.renderTradingHall();
      });
    });
  }

  private patchTradingHallLive(): void {
    const m = this.sim.market;
    const equity = m.getNetEquity();
    const cashEl = this.uiRoot.querySelector('#m-cash');
    const eqEl = this.uiRoot.querySelector('#m-equity');
    const loanEl = this.uiRoot.querySelector('#m-loan');
    const clockEl = this.uiRoot.querySelector('#m-clock');
    if (cashEl) cashEl.textContent = fmtCoins(m.cash);
    if (eqEl) eqEl.textContent = fmtCoins(equity);
    if (loanEl) loanEl.textContent = `${formatCnShort(m.loanDebt)} / ${fmtCoins(m.getLoanLimit())}`;
    if (clockEl) clockEl.textContent = `今日走势 ${m.dayTick} / ${m.maxDayTicks}`;

    if (this.hallTab !== 'MARKET') return;

    // 刷新左侧股票列表实时价格
    for (const s of m.getUnlockedStocks()) {
      const pct = m.getDayChangePct(s.id);
      const col = pct >= 0 ? '#4ade80' : '#f87171';
      const pEl = this.uiRoot.querySelector(`[data-sprice="${s.id}"]`) as HTMLElement | null;
      const pctEl = this.uiRoot.querySelector(`[data-spct="${s.id}"]`) as HTMLElement | null;
      if (pEl) {
        pEl.textContent = s.price.toFixed(2);
        pEl.style.color = col;
      }
      if (pctEl) {
        pctEl.textContent = fmtPct(pct);
        pctEl.style.color = col;
      }
    }

    // 刷新主图表头价格、快讯、买卖封板状态、武器联动提示和持仓盈亏
    const st = m.stocks[this.sim.selectedStockId];
    if (st) {
      const dayPct = m.getDayChangePct(st.id);
      const col = dayPct >= 0 ? '#4ade80' : '#f87171';
      const cp = this.uiRoot.querySelector('#c-price') as HTMLElement | null;
      const cpct = this.uiRoot.querySelector('#c-pct') as HTMLElement | null;
      const clb = this.uiRoot.querySelector('#c-limit-badge') as HTMLElement | null;
      const cwb = this.uiRoot.querySelector('#c-wpn-badge') as HTMLElement | null;
      const isUp = m.isLimitUp(st.id);
      const isDown = m.isLimitDown(st.id);

      if (cp) {
        cp.textContent = `${st.price.toFixed(2)} 金币`;
        cp.style.color = col;
      }
      if (cpct) {
        cpct.textContent = fmtPct(dayPct);
        cpct.style.color = col;
      }
      if (clb) {
        clb.innerHTML = isUp
          ? '<span class="badge up">已涨停封板</span>'
          : isDown
            ? '<span class="badge down">已跌停封板</span>'
            : '';
      }
      if (cwb) {
        const ws = this.sim.currentWeaponStats;
        cwb.textContent = `当前武器：${this.sim.currentWeapon.icon}${this.sim.currentWeapon.name}（${ws.statusBadge}）`;
      }

      this.syncOrderButtonsDisabled();
    }

    const news = m.getLatestFlashNews();
    const newsBox = this.uiRoot.querySelector('#flash-news-box');
    if (newsBox) {
      newsBox.className = `flash-news-bar ${news.tone === 'UP' ? 'up' : news.tone === 'DOWN' ? 'down' : ''}`;
      newsBox.innerHTML = `
        <span class="flash-tag">${news.tone === 'UP' ? '利好快讯' : news.tone === 'DOWN' ? '利空快讯' : '行情播报'}</span>
        <span class="flash-text">${escapeHtml(news.headline)}</span>
      `;
    }

    this.renderPositionsList();
    this.drawCandlestickChart();
  }

  private drawCandlestickChart(): void {
    const canvas = this.uiRoot.querySelector('#live-kline-canvas') as HTMLCanvasElement | null;
    if (!canvas) return;
    const rect = canvas.getBoundingClientRect();
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    const w = Math.max(320, Math.floor(rect.width));
    const h = Math.max(220, Math.floor(rect.height));
    canvas.width = w * dpr;
    canvas.height = h * dpr;

    const ctx = canvas.getContext('2d')!;
    ctx.scale(dpr, dpr);
    ctx.fillStyle = '#0d121c';
    ctx.fillRect(0, 0, w, h);

    const m = this.sim.market;
    const st = m.stocks[this.sim.selectedStockId];
    if (!st || st.candles.length === 0) return;

    const candles = st.candles.slice(-42);
    const { upper, lower } = m.getLimitBounds(st.id);
    const stockPositions = m.positions.filter((p) => p.stockId === st.id);

    let minP = Math.min(...candles.map((c) => c.low), lower * 0.995);
    let maxP = Math.max(...candles.map((c) => c.high), upper * 1.005);
    for (const p of stockPositions) {
      minP = Math.min(minP, p.entryPrice);
      maxP = Math.max(maxP, p.entryPrice);
      const liq = m.getLiquidationPrice(p);
      if (liq !== null) {
        minP = Math.min(minP, liq);
        maxP = Math.max(maxP, liq);
      }
    }
    const padPrice = Math.max(0.4, (maxP - minP) * 0.1);
    minP -= padPrice;
    maxP += padPrice;

    const padL = 12;
    const padR = 72;
    const padT = 16;
    const padB = 18;
    const plotW = w - padL - padR;
    const plotH = h - padT - padB;
    const toY = (price: number): number => padT + ((maxP - price) / Math.max(0.01, maxP - minP)) * plotH;

    // 淡网格线
    ctx.strokeStyle = 'rgba(148, 163, 184, 0.1)';
    ctx.lineWidth = 1;
    for (let i = 0; i <= 4; i++) {
      const y = padT + (plotH * i) / 4;
      ctx.beginPath();
      ctx.moveTo(padL, y);
      ctx.lineTo(w - padR, y);
      ctx.stroke();
      const val = maxP - ((maxP - minP) * i) / 4;
      ctx.fillStyle = '#64748b';
      ctx.font = '700 10.5px sans-serif';
      ctx.fillText(val.toFixed(1), w - padR + 6, y + 4);
    }

    const drawGuideLine = (price: number, color: string, label: string, dashed = true): void => {
      const y = toY(price);
      if (y < padT - 4 || y > h - padB + 4) return;
      ctx.save();
      ctx.strokeStyle = color;
      ctx.lineWidth = 1.2;
      if (dashed) ctx.setLineDash([5, 4]);
      ctx.beginPath();
      ctx.moveTo(padL, y);
      ctx.lineTo(w - padR, y);
      ctx.stroke();
      ctx.restore();
      ctx.fillStyle = color;
      ctx.font = '800 10px sans-serif';
      ctx.fillText(label, padL + 4, Math.max(padT + 10, y - 4));
    };

    drawGuideLine(upper, 'rgba(74, 222, 128, 0.55)', `涨停线 ${upper.toFixed(2)}`);
    drawGuideLine(lower, 'rgba(248, 113, 113, 0.55)', `跌停线 ${lower.toFixed(2)}`);

    // 绘制走势柱（绿涨红跌 / 遵循直观交易配色：涨=绿，跌=红）
    const slotW = plotW / Math.max(18, candles.length);
    const bodyW = Math.max(4, Math.min(13, slotW * 0.65));

    candles.forEach((c, idx) => {
      const cx = padL + idx * slotW + slotW * 0.5;
      const isUp = c.close >= c.open;
      const col = isUp ? '#22c55e' : '#ef4444';
      const yOpen = toY(c.open);
      const yClose = toY(c.close);
      const yHigh = toY(c.high);
      const yLow = toY(c.low);

      ctx.strokeStyle = col;
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.moveTo(cx, yHigh);
      ctx.lineTo(cx, yLow);
      ctx.stroke();

      ctx.fillStyle = col;
      const top = Math.min(yOpen, yClose);
      const bh = Math.max(2, Math.abs(yClose - yOpen));
      ctx.fillRect(cx - bodyW / 2, top, bodyW, bh);
    });

    // 持仓买入均价线与 80% 爆仓红线
    for (const p of stockPositions) {
      drawGuideLine(
        p.entryPrice,
        '#38bdf8',
        `${p.dir === 'LONG' ? '买涨' : '买跌'}均价 ${p.entryPrice.toFixed(2)}`
      );
      const liq = m.getLiquidationPrice(p);
      if (liq !== null) {
        drawGuideLine(liq, '#f43f5e', `爆仓红线 ${liq.toFixed(2)}`, true);
      }
    }

    // 当前价高亮标签
    const curY = toY(st.price);
    ctx.strokeStyle = '#facc15';
    ctx.lineWidth = 1.4;
    ctx.setLineDash([3, 3]);
    ctx.beginPath();
    ctx.moveTo(padL, curY);
    ctx.lineTo(w - padR, curY);
    ctx.stroke();
    ctx.setLineDash([]);
    ctx.fillStyle = '#facc15';
    ctx.fillRect(w - padR + 2, curY - 9, padR - 4, 18);
    ctx.fillStyle = '#111827';
    ctx.font = '900 11px sans-serif';
    ctx.fillText(st.price.toFixed(2), w - padR + 6, curY + 4);
  }

  // === 3. 武器铺（固定 4 把常驻武器 + 1 条大白话联动说明） ===
  private renderWeaponShop(container: HTMLElement): void {
    const m = this.sim.market;
    const cardsHtml = this.sim.weapons
      .map((w) => {
        const def = getWeaponDef(w.kind);
        const active = w.kind === this.sim.activeWeaponKind;
        const upCost = getWeaponUpgradeCost(w.level);
        const dmgNow = Math.round(w.baseDamage * (1 + (w.level - 1) * 0.3));
        const dmgNext = Math.round(w.baseDamage * (1 + w.level * 0.3));
        return `
          <div class="card" style="display:flex;flex-direction:column;justify-content:space-between;gap:10px;border-color:${active ? '#facc15' : '#303d52'}">
            <div>
              <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:6px">
                <span style="font-size:17px;font-weight:900">${w.icon} ${w.name}</span>
                <span class="badge ${w.unlocked ? 'gold' : 'info'}">${w.unlocked ? `${w.level}级${active ? ' · 装备中' : ''}` : '未解锁'}</span>
              </div>
              <div style="font-size:12.5px;color:#cbd5e1;margin-bottom:8px">${def.shortDesc}</div>
              <div style="background:#0f172a;padding:8px 10px;border-radius:9px;font-size:12px;line-height:1.55">
                <div>基础攻击力：<b style="color:#fde047">${dmgNow}</b>${w.unlocked && w.level < MAX_WEAPON_LEVEL ? ` → 升级后 <b style="color:#4ade80">${dmgNext}</b>` : ''}</div>
                <div style="color:#94a3b8;margin-top:3px">技能【${def.skillName}】：${def.skillDesc}</div>
              </div>
            </div>
            <div style="display:flex;gap:8px">
              ${
                !w.unlocked
                  ? `<button class="btn gold" style="flex:1" data-buy-wpn="${w.kind}" ${m.cash < def.unlockCost ? 'disabled' : ''}>购买解锁（${fmtCoins(def.unlockCost)}）</button>`
                  : `
                    <button class="btn ${active ? 'sub' : 'up'}" style="flex:1" data-buy-wpn="${w.kind}" ${active ? 'disabled' : ''}>${active ? '当前已装备' : '切换装备'}</button>
                    <button class="btn gold" style="flex:1" data-up-wpn="${w.kind}" ${w.level >= MAX_WEAPON_LEVEL || m.cash < upCost ? 'disabled' : ''}>
                      ${w.level >= MAX_WEAPON_LEVEL ? '已满级（5级）' : `升级至 ${w.level + 1} 级（${fmtCoins(upCost)}）`}
                    </button>
                  `
              }
            </div>
          </div>
        `;
      })
      .join('');

    container.innerHTML = `
      <div class="card" style="margin-bottom:10px;background:#131a28;border-color:#38bdf8">
        <b style="color:#7dd3fc">🔥 唯一武器联动规则（一句话记牢）：</b>
        <span style="font-size:13px;color:#e2e8f0">
          下本时，只要你在目标股票上<b>正在赚钱（无论买涨还是买跌）</b>，手里任何武器都能获得最高 <b>+60%</b> 伤害加成；如果买对方向且该股当日打到 <b>涨停或跌停封板</b>，立刻触发 <b>封板狂暴（伤害翻倍）</b>！亏钱时绝不倒扣伤害，救仓照样能打！
        </span>
      </div>
      <div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(260px,1fr));gap:10px">
        ${cardsHtml}
      </div>
    `;

    container.querySelectorAll<HTMLButtonElement>('[data-buy-wpn]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const res = this.sim.unlockOrEquipWeapon(btn.dataset.buyWpn as WeaponKind);
        this.showToast(res.msg);
        this.autoSave();
        this.renderTradingHall();
      });
    });

    container.querySelectorAll<HTMLButtonElement>('[data-up-wpn]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const res = this.sim.upgradeWeapon(btn.dataset.upWpn as WeaponKind);
        this.showToast(res.msg);
        this.autoSave();
        this.renderTradingHall();
      });
    });
  }

  // === 4. 猫头鹰酒馆（仅留女记者克拉拉高危狗仔对赌） ===
  private renderClaraTavern(container: HTMLElement): void {
    const portraitUrl = this.stage.sprites.getNpcPortraitDataUrl('CLARA');
    const q = this.sim.activePaparazzi;
    const hasPending = q && q.status === 'PENDING';

    container.innerHTML = `
      <div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(300px,1fr));gap:12px">
        <div class="card" style="background:linear-gradient(180deg,#211915,#151b28);border-color:#92400e;text-align:center;display:flex;flex-direction:column;align-items:center;gap:10px">
          <img src="${portraitUrl}" alt="女记者克拉拉" style="width:150px;height:165px;border-radius:12px;border:2px solid #f59e0b;object-fit:contain;background:#0f172a" />
          <div style="font-size:17px;font-weight:900;color:#fde047">🦉 狗仔女记者 · 克拉拉</div>
          <div style="font-size:13px;color:#fde68a;background:rgba(15,23,42,0.8);padding:8px 12px;border-radius:10px;border:1px solid #475569">
            「想要更大波动？签我的高危抓拍赌约！下本完成挑战，我帮你发头条猛推股价；要是翻车，行情就会反咬你一口！」
          </div>
        </div>

        <div class="card" style="display:flex;flex-direction:column;justify-content:space-between;gap:12px">
          <div>
            <div style="font-size:16px;font-weight:900;margin-bottom:8px">📸 高危狗仔对赌委托</div>
            <div style="font-size:13px;color:#cbd5e1;line-height:1.6;margin-bottom:12px">
              支付 <b>${fmtCoins(this.sim.claraQuestCost)}</b> 签约，随机接下 1 项极限操作挑战（无伤清首波 / 20 秒斩杀精英保镖 / 5 秒击碎老板金盾），在<b>你下一次下本干预时自动生效</b>。
            </div>
            ${
              q
                ? `
                  <div style="background:#0f172a;border:1.5px solid ${hasPending ? '#f59e0b' : q.status === 'COMPLETED' ? '#22c55e' : '#ef4444'};border-radius:11px;padding:12px;font-size:13px;line-height:1.6">
                    <div style="font-weight:900;color:#fde047;margin-bottom:4px">
                      当前委托：${q.title}（${hasPending ? '等待下本挑战' : q.status === 'COMPLETED' ? '已完成' : '已翻车'}）
                    </div>
                    <div>🎯 挑战目标：${q.goalText}</div>
                    <div style="color:#4ade80">✅ 成功回报：${q.winText}</div>
                    <div style="color:#f87171">💥 失败反噬：${q.failText}</div>
                  </div>
                `
                : `<div style="background:#0f172a;border:1px dashed #475569;border-radius:11px;padding:14px;text-align:center;color:#94a3b8;font-size:13px">当前没有进行中的对赌委托</div>`
            }
          </div>
          <button id="btn-accept-clara" class="btn gold" style="padding:12px;font-size:14px" ${hasPending || this.sim.market.cash < this.sim.claraQuestCost ? 'disabled' : ''}>
            ${hasPending ? '已接取委托，请前往「实时盯盘」下本挑战' : `✍️ 支付 ${fmtCoins(this.sim.claraQuestCost)}接取高危对赌`}
          </button>
        </div>
      </div>
    `;

    container.querySelector('#btn-accept-clara')?.addEventListener('click', () => {
      const res = this.sim.acceptClaraQuest(this.sim.selectedStockId);
      this.showToast(res.msg);
      this.autoSave();
      this.renderTradingHall();
    });
  }

  // === 5. 战绩复盘 & 毒舌成就 ===
  private renderStatsAndAchievements(container: HTMLElement): void {
    const s = this.sim.market.stats;
    const winRate = s.closedTrades > 0 ? Math.round((s.winTrades / s.closedTrades) * 100) : 0;
    const allAch = this.sim.achievements.getAll();

    container.innerHTML = `
      <div class="card" style="margin-bottom:10px">
        <div style="font-size:15px;font-weight:900;margin-bottom:10px">📊 累计交易战绩</div>
        <div class="stats-ribbon">
          <div><span>平仓总次数</span><b>${s.closedTrades} 次</b></div>
          <div><span>盈利胜率</span><b style="color:#4ade80">${winRate}%</b></div>
          <div><span>累计已实现盈亏</span><b style="color:${s.totalRealizedPnL >= 0 ? '#4ade80' : '#f87171'}">${formatDualPnL(s.totalRealizedPnL)}</b></div>
          <div><span>单笔最高盈利</span><b style="color:#fde047">${formatDualPnL(s.bestTradePnL)}</b></div>
          <div><span>单笔最大亏损</span><b style="color:#f87171">${formatDualPnL(s.worstTradePnL)}</b></div>
          <div><span>爆仓强平次数</span><b>${s.liquidations} 次</b></div>
          <div><span>完成下本干预</span><b style="color:#7dd3fc">${s.raidsCompleted} 次</b></div>
        </div>
      </div>

      <div class="card">
        <div style="font-size:15px;font-weight:900;margin-bottom:10px">🏅 毒舌交易成就（${this.sim.achievements.getUnlockedCount()} / ${this.sim.achievements.getTotalCount()}）</div>
        <div class="ach-grid">
          ${allAch
            .map(
              (a) => `
                <div class="ach-item ${a.unlocked ? 'unlocked' : ''}">
                  <span style="font-size:24px">${a.icon}</span>
                  <div>
                    <div style="font-size:13px;font-weight:900;color:${a.unlocked ? '#fde047' : '#94a3b8'}">${a.title} ${a.unlocked ? '✅' : ''}</div>
                    <div style="font-size:11.5px;color:#cbd5e1;margin-top:2px">${a.desc}</div>
                  </div>
                </div>
              `
            )
            .join('')}
        </div>
      </div>
    `;
  }

  // === 极简地精救命贷弹窗 ===
  private buildLoanModalHtml(): string {
    const m = this.sim.market;
    const limit = m.getLoanLimit();
    const remain = Math.floor(m.getRemainingLoanQuota());
    const nextInterest = m.getNextDayInterest();
    const bQuarter = remain >= MIN_ORDER_MARGIN ? Math.max(MIN_ORDER_MARGIN, Math.floor(remain * 0.25)) : 0;
    const bHalf = remain >= MIN_ORDER_MARGIN ? Math.max(MIN_ORDER_MARGIN, Math.floor(remain * 0.5)) : 0;
    const repayHalf = Math.max(1, Math.ceil(m.loanDebt * 0.5));
    return `
      <div class="modal-backdrop interactive" id="loan-backdrop">
        <div class="card" style="width:min(480px,94vw);border-color:#f59e0b;display:flex;flex-direction:column;gap:12px;padding:18px">
          <div style="display:flex;justify-content:space-between;align-items:center">
            <span style="font-size:17px;font-weight:900;color:#fde047">🦈 地精救命贷</span>
            <button id="btn-close-loan" class="btn sub" style="padding:4px 10px">关闭</button>
          </div>
          <div style="background:#0f172a;padding:12px;border-radius:11px;border:1px solid #334155;font-size:13px;line-height:1.7">
            <div>当前借款：<b style="color:${m.loanDebt > 0 ? '#f87171' : '#4ade80'}">${fmtCoins(m.loanDebt)}</b> / 总额上限 <b>${fmtCoins(limit)}</b></div>
            <div>剩余可借额度：<b style="color:#fde047">${fmtCoins(remain)}</b>（升段位自动提高上限）</div>
            <div>单一固定利率：每过 1 天收盘收取 <b>3%</b> 利息（明日将收 <b>${fmtCoins(nextInterest)}</b>）</div>
            <div style="color:#94a3b8;font-size:12px">提示：通关挑战终局大老板前，需要把借款全部还清。</div>
          </div>
          <div>
            <div style="font-size:12px;color:#94a3b8;font-weight:800;margin-bottom:6px">快速借款</div>
            <div style="display:grid;grid-template-columns:repeat(3,1fr);gap:8px">
              <button class="btn gold" data-borrow="${bQuarter}" ${remain < MIN_ORDER_MARGIN ? 'disabled' : ''}>借四分之一（${formatCnShort(bQuarter)}）</button>
              <button class="btn gold" data-borrow="${bHalf}" ${remain < MIN_ORDER_MARGIN ? 'disabled' : ''}>借一半（${formatCnShort(bHalf)}）</button>
              <button class="btn gold" data-borrow="${remain}" ${remain < MIN_ORDER_MARGIN ? 'disabled' : ''}>借满（${formatCnShort(remain)}）</button>
            </div>
          </div>
          <div>
            <div style="font-size:12px;color:#94a3b8;font-weight:800;margin-bottom:6px">快速还款（可用现金 ${fmtCoins(m.cash)}）</div>
            <div style="display:grid;grid-template-columns:1fr 1fr;gap:8px">
              <button class="btn up" data-repay="${repayHalf}" ${m.loanDebt <= 0 || m.cash <= 0 ? 'disabled' : ''}>还一半借款</button>
              <button class="btn up" data-repay="${m.loanDebt}" ${m.loanDebt <= 0 || m.cash <= 0 ? 'disabled' : ''}>全部还清</button>
            </div>
          </div>
        </div>
      </div>
    `;
  }

  private bindLoanModalEvents(): void {
    this.uiRoot.querySelector('#btn-close-loan')?.addEventListener('click', () => {
      this.showLoanModal = false;
      this.renderTradingHall();
    });
    this.uiRoot.querySelectorAll<HTMLButtonElement>('[data-borrow]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const res = this.sim.borrowEmergencyLoan(Number(btn.dataset.borrow));
        this.showToast(res.msg);
        this.autoSave();
        this.renderTradingHall();
      });
    });
    this.uiRoot.querySelectorAll<HTMLButtonElement>('[data-repay]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const res = this.sim.repayEmergencyLoan(Number(btn.dataset.repay));
        this.showToast(res.msg);
        this.autoSave();
        this.renderTradingHall();
      });
    });
  }

  // === 空仓下本防呆快捷弹窗（一键开单 + 进本） ===
  private buildEmptyRaidModalHtml(): string {
    const req = this.pendingEmptyRaidConfirm;
    if (!req) return '';
    const m = this.sim.market;
    const st = m.stocks[req.stockId];
    const dir = req.intent === 'DUMP' ? 'SHORT' : 'LONG';
    const dirText = dir === 'SHORT' ? '买跌（做空）' : '买涨（做多）';
    const safeMax = m.getMaxSafeMargin(this.leverage);
    const quickMargin = Math.min(Math.max(MIN_ORDER_MARGIN, Math.round(this.marginInputVal)), safeMax);
    const limitBlocked = (dir === 'LONG' && m.isLimitUp(st.id)) || (dir === 'SHORT' && m.isLimitDown(st.id));
    const canQuickOpen = quickMargin >= MIN_ORDER_MARGIN && !limitBlocked;

    return `
      <div class="modal-backdrop interactive">
        <div class="card" style="width:min(500px,94vw);border-color:#f59e0b;display:flex;flex-direction:column;gap:12px;padding:18px;text-align:center">
          <div style="font-size:18px;font-weight:900;color:#fde047">💡 提醒：你还没买入【${st.icon} ${st.name}】</div>
          <div style="font-size:13px;color:#cbd5e1;line-height:1.65">
            你现在对【${st.name}】是<b>空仓</b>状态。直接下本${req.intent === 'DUMP' ? '砸盘' : '护盘'}虽然能拿副本战利品，但赚不到股票${req.intent === 'DUMP' ? '下跌' : '上涨'}的杠杆大钱哦！
          </div>
          <button id="btn-empty-quick-open" class="btn ${dir === 'SHORT' ? 'down' : 'up'}" style="padding:12px;font-size:14px" ${!canQuickOpen ? 'disabled' : ''}>
            ${
              canQuickOpen
                ? `⚡ 先用 ${fmtCoins(quickMargin)} × ${this.leverage}倍杠杆 ${dirText}，并立刻进本！`
                : limitBlocked
                  ? `该股当前封板无法新开${dirText}`
                  : '可用现金不足以一键开单'
            }
          </button>
          <div style="display:grid;grid-template-columns:1fr 1fr;gap:8px">
            <button id="btn-empty-cancel" class="btn sub" style="padding:10px">先回大厅自己下单</button>
            <button id="btn-empty-force" class="btn gold" style="padding:10px">无所谓，空仓直接进本</button>
          </div>
        </div>
      </div>
    `;
  }

  private bindEmptyRaidModalEvents(): void {
    const req = this.pendingEmptyRaidConfirm;
    if (!req) return;
    this.uiRoot.querySelector('#btn-empty-quick-open')?.addEventListener('click', () => {
      const m = this.sim.market;
      const dir = req.intent === 'DUMP' ? 'SHORT' : 'LONG';
      const safeMax = m.getMaxSafeMargin(this.leverage);
      const quickMargin = Math.min(Math.max(MIN_ORDER_MARGIN, Math.round(this.marginInputVal)), safeMax);
      const tp = this.enableTakeProfit ? 0.5 : undefined;
      const sl = this.enableStopLoss ? 0.35 : undefined;
      const openRes = this.sim.openPlayerPosition(req.stockId, dir, quickMargin, this.leverage, tp, sl);
      if (!openRes.ok) {
        this.showToast(openRes.msg);
        return;
      }
      this.pendingEmptyRaidConfirm = null;
      const raidRes = this.sim.startRaid(req.stockId, req.intent);
      this.showToast(`${openRes.msg} · ${raidRes.msg}`);
      this.autoSave();
      if (raidRes.ok) this.renderCurrentPhase(true);
    });
    this.uiRoot.querySelector('#btn-empty-cancel')?.addEventListener('click', () => {
      this.pendingEmptyRaidConfirm = null;
      this.renderTradingHall();
    });
    this.uiRoot.querySelector('#btn-empty-force')?.addEventListener('click', () => {
      this.pendingEmptyRaidConfirm = null;
      const raidRes = this.sim.startRaid(req.stockId, req.intent);
      this.showToast(raidRes.msg);
      if (raidRes.ok) this.renderCurrentPhase(true);
    });
  }

  // === 6. 副本战斗状态栏（零遮挡布局：顶中留空完整露出 3D 公司招牌，底部居中放魂系/黑帝斯风波次与首领血条） ===
  private renderCombatHud(): void {
    const m = this.sim.market;
    const st = m.stocks[this.sim.raidStockId];
    const dayPct = m.getDayChangePct(st.id);
    const w = this.sim.currentWeapon;
    const ws = this.sim.currentWeaponStats;
    const hpPct = Math.round((this.sim.hero.hp / this.sim.hero.maxHp) * 100);
    const shPct = Math.round((this.sim.hero.shield / this.sim.hero.maxShield) * 100);
    const boss = this.sim.enemies.find((e) => isBossKind(e.kind));
    const bossDisplayName = this.sim.getActiveBossDisplayName();
    const isShortHunter = boss?.kind === 'BOSS_SHORT_HUNTER';
    const q = this.sim.activePaparazzi;

    let posSummary = '当前未持有该股仓位';
    let hasDangerPos = false;
    const stockPositions = m.positions.filter((p) => p.stockId === st.id);
    if (stockPositions.length > 0) {
      const totalPnl = stockPositions.reduce((acc, p) => acc + getPositionPnL(p, st.price), 0);
      posSummary = `该股持仓赚亏：${formatDualPnL(totalPnl)}`;
      hasDangerPos = stockPositions.some(
        (p) => p.leverage > 1 && getPositionPnL(p, st.price) / Math.max(1, p.margin) <= -0.55
      );
    }

    const vignetteClass = hasDangerPos ? 'danger' : ws.isLimitFrenzy ? 'frenzy' : '';

    this.uiRoot.innerHTML = `
      ${vignetteClass ? `<div class="combat-vignette ${vignetteClass}"></div>` : ''}
      <div style="position:fixed;top:12px;left:14px;right:14px;display:flex;justify-content:space-between;align-items:flex-start;gap:12px;pointer-events:none">
        <!-- 左上：血量、护盾、武器联动与快捷静音 -->
        <div class="hud-box ${ws.isLimitFrenzy ? 'gold-glow' : ''}" style="width:270px">
          <div style="display:flex;justify-content:space-between;align-items:center;font-size:12.5px;font-weight:900;margin-bottom:4px">
            <span>❤️ 血量 ${Math.ceil(this.sim.hero.hp)} / ${this.sim.hero.maxHp}</span>
            <span style="color:#7dd3fc">🛡️ 护盾 ${Math.ceil(this.sim.hero.shield)}</span>
          </div>
          <div class="bar-track" style="margin-bottom:4px"><div class="bar-fill" style="width:${hpPct}%;background:#ef4444"></div></div>
          <div class="bar-track" style="height:6px;margin-bottom:7px"><div class="bar-fill" style="width:${shPct}%;background:#38bdf8"></div></div>
          <div style="display:flex;justify-content:space-between;align-items:center;gap:6px">
            <div style="font-size:12.5px;font-weight:900;color:#fde047">${w.icon} ${w.name}（${w.level}级 · 攻击 ${ws.finalDamage}）</div>
            ${
              this.sfx
                ? `<button id="btn-combat-sfx" class="lev-chip interactive" style="padding:2px 7px;font-size:11px">${this.sfx.isMuted() ? '🔇' : '🔊'}</button>`
                : ''
            }
          </div>
          <div style="font-size:11.5px;color:#cbd5e1;margin-top:2px">${ws.statusBadge}</div>
          <div style="font-size:11px;color:#94a3b8;margin-top:4px">
            K 键技能：${this.sim.hero.skillCd > 0 ? `冷却 ${this.sim.hero.skillCd.toFixed(1)} 秒` : '已就绪'} · 翻滚次数 ${this.sim.hero.dashCharges}/2
          </div>
        </div>

        <!-- 顶中刻意留空，让 3D 北墙公司招牌 100% 无遮挡清晰呈现 -->

        <!-- 右上：目标股票实时行情 + 迷你实时走势图 -->
        <div class="hud-box ${
          this.combatStockFlashTimer > 0
            ? this.combatStockFlashDir === 'DOWN'
              ? 'flash-down'
              : 'flash-up'
            : ''
        }" style="width:276px;text-align:right">
          <div style="display:flex;justify-content:space-between;align-items:baseline;gap:6px">
            <span style="font-size:13.5px;font-weight:900">${st.icon} ${st.name}</span>
            <span style="font-size:17px;font-weight:900;color:${dayPct >= 0 ? '#4ade80' : '#f87171'}">
              ${st.price.toFixed(2)} 金币 <span style="font-size:12px">${fmtPct(dayPct)}</span>
            </span>
          </div>
          <div class="mini-kline-wrap">
            <canvas id="combat-mini-kline"></canvas>
          </div>
          <div style="font-size:11.5px;font-weight:800;color:#fde047;margin-top:4px">${posSummary}</div>
        </div>
      </div>

      <!-- 底部居中：波次目标 / 首领血条与护盾条 / 对赌提示 / 键位提示 -->
      <div style="position:fixed;bottom:14px;left:50%;transform:translateX(-50%);width:min(490px,92vw);display:flex;flex-direction:column;gap:6px;align-items:center;pointer-events:none">
        ${
          q && q.status === 'PENDING'
            ? `<div class="hud-box" style="padding:5px 12px;border-color:#f59e0b;font-size:12px;font-weight:900;color:#fde047">
                 📸 对赌：${escapeHtml(q.title)}${q.activeTimer ? `（倒计时 ${Math.max(0, q.timer).toFixed(1)} 秒）` : ''}
               </div>`
            : ''
        }
        <div class="hud-box" style="width:100%;text-align:center;padding:8px 14px">
          <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;font-size:12.5px;font-weight:900;color:${this.sim.raidIntent === 'DUMP' ? '#f87171' : '#4ade80'}">
            <span>${this.sim.raidWave === 1 ? '第 1 波：公司设施攻防' : `第 2 波：${bossDisplayName}`}</span>
            <span>${this.sim.raidIntent === 'DUMP' ? '⚔️ 砸盘行动（打跌股价）' : '🛡️ 护盘行动（拉涨股价）'}</span>
          </div>
          ${
            boss
              ? `
                <div style="margin-top:6px">
                  <div style="display:flex;justify-content:space-between;font-size:11.5px;font-weight:900;margin-bottom:3px">
                    <span>${bossDisplayName} 血量（每掉 10% 实时推股价）</span>
                    <span>${Math.max(0, Math.ceil(boss.hp))} / ${boss.maxHp}</span>
                  </div>
                  <div class="bar-track"><div class="bar-fill" style="width:${Math.max(0, (boss.hp / boss.maxHp) * 100)}%;background:${isShortHunter ? '#a855f7' : '#f97316'}"></div></div>
                </div>
                ${
                  boss.goldShieldHp && boss.goldShieldHp > 0
                    ? `
                      <div style="margin-top:6px">
                        <div style="display:flex;justify-content:space-between;font-size:11.5px;font-weight:900;color:${isShortHunter ? '#e879f9' : '#fde047'};margin-bottom:3px">
                          <span>${isShortHunter ? '📉 恶意砸盘阵' : '🛡️ 护盘金盾'}（剩余 ${(boss.goldShieldTimer ?? 0).toFixed(1)} 秒）</span>
                          <span>${Math.ceil(boss.goldShieldHp)}</span>
                        </div>
                        <div class="bar-track"><div class="bar-fill" style="width:${(boss.goldShieldHp / (boss.goldShieldMax ?? 1)) * 100}%;background:${isShortHunter ? '#c084fc' : '#facc15'}"></div></div>
                      </div>
                    `
                    : ''
                }
              `
              : `<div style="font-size:11.5px;color:#cbd5e1;margin-top:3px">剩余敌人：${this.sim.enemies.length} 个 · 方向键/WASD移动 · 按住J攻击 · K技能 · 空格翻滚 · E切武器</div>`
          }
          ${
            boss
              ? `<div style="font-size:10.5px;color:#94a3b8;margin-top:4px">WASD/方向键移动 · 按住J攻击(自动锁敌) · K技能破盾 · 空格翻滚躲反噬 · E切武器</div>`
              : ''
          }
        </div>
      </div>
      ${
        this.raidBannerTimer > 0
          ? `
            <div class="raid-entry-banner ${this.sim.raidIntent === 'DUMP' ? 'dump' : 'pump'}" style="opacity:${Math.min(1, this.raidBannerTimer / 0.35)}">
              <div style="font-size:19px;font-weight:900;color:#fde047">
                ${this.sim.raidIntent === 'DUMP' ? '💥 闯入' : '🛡️ 进驻'}【${st.icon} ${st.name} · ${getCompanyVenueName(st.sector, st.isFinalCompany)}】
              </div>
              <div style="font-size:13px;font-weight:800;color:#e2e8f0;margin-top:4px">
                ${
                  this.sim.raidIntent === 'DUMP'
                    ? '砸毁红圈公司设施与老板护盘盾，亲手把股价打下去！'
                    : '守住绿圈资产车并击溃空头猎手头目，亲手把股价拉上去！'
                }
              </div>
            </div>
          `
          : ''
      }
    `;

    this.uiRoot.querySelector('#btn-combat-sfx')?.addEventListener('click', (e) => {
      e.stopPropagation();
      this.sfx?.toggleMute();
      this.renderCombatHud();
    });

    this.drawCombatMiniKline();
  }

  private drawCombatMiniKline(): void {
    const canvas = this.uiRoot.querySelector('#combat-mini-kline') as HTMLCanvasElement | null;
    if (!canvas) return;
    const m = this.sim.market;
    const st = m.stocks[this.sim.raidStockId];
    if (!st || st.candles.length === 0) return;

    const dpr = Math.min(2, window.devicePixelRatio || 1);
    const w = 244;
    const h = 58;
    canvas.width = w * dpr;
    canvas.height = h * dpr;

    const ctx = canvas.getContext('2d')!;
    ctx.scale(dpr, dpr);
    ctx.fillStyle = '#0b1019';
    ctx.fillRect(0, 0, w, h);

    const candles = st.candles.slice(-20);
    const { upper, lower } = m.getLimitBounds(st.id);
    // 紧贴近期 K 线区间自动缩放，让每次 0.8% 实时拉锯都醒目可见
    let minP = Math.min(...candles.map((c) => c.low), st.price);
    let maxP = Math.max(...candles.map((c) => c.high), st.price);
    const minSpan = st.prevClose * 0.024;
    if (maxP - minP < minSpan) {
      const mid = (maxP + minP) / 2;
      minP = mid - minSpan / 2;
      maxP = mid + minSpan / 2;
    }
    minP = Math.max(lower * 0.992, minP);
    maxP = Math.min(upper * 1.008, maxP);
    const pad = Math.max(0.12, (maxP - minP) * 0.14);
    minP -= pad;
    maxP += pad;

    const toY = (price: number): number => 5 + ((maxP - price) / Math.max(0.01, maxP - minP)) * (h - 10);

    // 昨日收盘参考虚线
    const prevY = toY(st.prevClose);
    ctx.strokeStyle = 'rgba(148, 163, 184, 0.3)';
    ctx.lineWidth = 1;
    ctx.setLineDash([3, 3]);
    ctx.beginPath();
    ctx.moveTo(4, prevY);
    ctx.lineTo(w - 4, prevY);
    ctx.stroke();
    ctx.setLineDash([]);

    // 持仓均价参考线
    const pos = m.positions.find((p) => p.stockId === st.id);
    if (pos) {
      const py = toY(pos.entryPrice);
      ctx.strokeStyle = 'rgba(56, 189, 248, 0.75)';
      ctx.lineWidth = 1;
      ctx.setLineDash([2, 2]);
      ctx.beginPath();
      ctx.moveTo(4, py);
      ctx.lineTo(w - 4, py);
      ctx.stroke();
      ctx.setLineDash([]);
    }

    // 迷你走势柱（涨=绿，跌=红）
    const slotW = (w - 10) / Math.max(12, candles.length);
    const bodyW = Math.max(3, Math.min(8, slotW * 0.64));
    candles.forEach((c, idx) => {
      const cx = 5 + idx * slotW + slotW * 0.5;
      const col = c.close >= c.open ? '#22c55e' : '#ef4444';
      const yO = toY(c.open);
      const yC = toY(c.close);
      const yH = toY(c.high);
      const yL = toY(c.low);
      ctx.strokeStyle = col;
      ctx.lineWidth = 1.2;
      ctx.beginPath();
      ctx.moveTo(cx, yH);
      ctx.lineTo(cx, yL);
      ctx.stroke();
      ctx.fillStyle = col;
      ctx.fillRect(cx - bodyW / 2, Math.min(yO, yC), bodyW, Math.max(1.8, Math.abs(yC - yO)));
    });
  }

  // === 7. 副本第一波清场：极简三选一强化卡 ===
  private renderRaidBoonPick(): void {
    this.uiRoot.innerHTML = `
      <div class="overlay-screen">
        <div class="boon-shell">
          <div style="font-size:22px;font-weight:900;color:#fde047;margin-bottom:4px">✨ 首波清场！选 1 张战前强化卡迎战【${escapeHtml(this.sim.getActiveBossDisplayName())}】</div>
          <div style="font-size:13px;color:#94a3b8;margin-bottom:14px">按键盘 1 / 2 / 3 或鼠标点击直接生效</div>
          <div class="boon-grid">
            ${this.currentBoons
              .map(
                (b, i) => `
                  <button class="choice-card" data-boon="${b.id}" style="text-align:center;align-items:center;padding:18px 14px">
                    <span class="keycap">${i + 1}</span>
                    <div style="font-size:34px;margin:4px 0">${b.icon}</div>
                    <div style="font-size:16px;font-weight:900;color:#fde047">${b.title}</div>
                    <div style="font-size:13px;color:#e2e8f0;line-height:1.5">${b.desc}</div>
                  </button>
                `
              )
              .join('')}
          </div>
          <div style="margin-top:14px">
            <button id="btn-reroll-boon" class="btn sub" ${this.sim.boonRerollsLeft <= 0 || this.sim.market.cash < this.sim.boonRerollCost ? 'disabled' : ''}>
              🎲 花 ${fmtCoins(this.sim.boonRerollCost)}换 3 张新卡（剩余 ${this.sim.boonRerollsLeft} 次）
            </button>
          </div>
        </div>
      </div>
    `;

    this.uiRoot.querySelectorAll<HTMLButtonElement>('[data-boon]').forEach((btn) => {
      btn.addEventListener('click', () => {
        this.sim.pickRaidBoon(btn.dataset.boon!);
        this.renderCurrentPhase(true);
      });
    });

    this.uiRoot.querySelector('#btn-reroll-boon')?.addEventListener('click', () => {
      const res = this.sim.rerollRaidBoons();
      this.showToast(res.msg);
      if (res.ok) {
        this.currentBoons = rollThreeRaidBoons(this.sim.activeBoons);
        this.renderRaidBoonPick();
      }
    });
  }

  // === 8. 击败第 2 波首领：战后最后一脚二选一（砸盘 vs 拉涨） ===
  private renderRaidBossChoice(): void {
    const st = this.sim.market.stocks[this.sim.raidStockId];
    const extraPct = this.sim.activeBoons.has('b_market_punch') ? 8 : 5;
    const bounty = getRaidBountyByTier(st.unlockTier);
    const bossName = this.sim.getActiveBossDisplayName();

    this.uiRoot.innerHTML = `
      <div class="overlay-screen">
        <div class="card" style="margin:auto 0;width:min(640px,95vw);padding:20px;text-align:center;border-color:#facc15">
          <div style="font-size:22px;font-weight:900;color:#fde047;margin-bottom:6px">🏆 击溃【${bossName}】！</div>
          <div style="font-size:13.5px;color:#cbd5e1;margin-bottom:14px">
            决定对【${st.name}】走势的最后一脚——打到涨跌停封板平仓可享<b>免平仓费 + 股市盈利额外 +20% 封板分红</b>！
          </div>
          <div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(240px,1fr));gap:12px">
            <button id="btn-choice-dump" class="choice-card" style="border-color:#ef4444;background:linear-gradient(160deg,#2a1215,#111827)">
              <div style="display:flex;justify-content:space-between;align-items:center">
                <b style="font-size:15px;color:#fca5a5">📉 曝光黑料砸盘</b>
                <span class="keycap">1</span>
              </div>
              <div style="font-size:13px;color:#e2e8f0">【${st.name}】立刻再跌 <b>-${extraPct}%</b></div>
              <div style="font-size:12px;color:#fde047">适合买跌（做空）封板收割 · 基础补贴 +${fmtCoins(bounty)}</div>
            </button>
            <button id="btn-choice-pump" class="choice-card" style="border-color:#22c55e;background:linear-gradient(160deg,#0f2a1d,#111827)">
              <div style="display:flex;justify-content:space-between;align-items:center">
                <b style="font-size:15px;color:#86efac">📈 接管资产拉涨</b>
                <span class="keycap">2</span>
              </div>
              <div style="font-size:13px;color:#e2e8f0">【${st.name}】立刻再涨 <b>+${extraPct}%</b></div>
              <div style="font-size:12px;color:#fde047">适合买涨（做多）封板收割 · 基础补贴 +${fmtCoins(bounty)}</div>
            </button>
          </div>
        </div>
      </div>
    `;

    this.uiRoot.querySelector('#btn-choice-dump')?.addEventListener('click', () => {
      this.sim.resolveRaidBossChoice('DUMP');
      this.autoSave();
      this.renderCurrentPhase(true);
    });
    this.uiRoot.querySelector('#btn-choice-pump')?.addEventListener('click', () => {
      this.sim.resolveRaidBossChoice('PUMP');
      this.autoSave();
      this.renderCurrentPhase(true);
    });
  }

  // === 8.2 本场战果收割卡（自带超大【立刻平仓落袋】按钮与逐项现金对账单） ===
  private renderRaidHarvestModal(): void {
    const r = this.sim.lastRaidHarvest;
    if (!r) {
      this.sim.finishRaidHarvest();
      this.renderCurrentPhase(true);
      return;
    }
    const m = this.sim.market;
    const movePct = (r.endPrice - r.startPrice) / Math.max(0.01, r.startPrice);
    const stockPositions = m.positions.filter((p) => p.stockId === r.stockId);
    const totalPnl = stockPositions.reduce((acc, p) => acc + getPositionPnL(p, r.endPrice), 0);
    const estBonus = r.isLimitHit && r.limitBonusRate > 0 && totalPnl > 0 ? Math.round(totalPnl * r.limitBonusRate) : 0;
    const estTotalClose = totalPnl + estBonus;
    const hasPos = stockPositions.length > 0;
    const entryLabel = r.entryIntent === 'DUMP' ? '砸盘行动' : '护盘行动';
    const choiceLabel = r.action === 'DUMP' ? '曝光黑料砸盘' : '接管资产拉涨';

    this.uiRoot.innerHTML = `
      <div class="overlay-screen">
        <div class="card" style="margin:auto 0;width:min(600px,95vw);padding:20px;text-align:center;border-color:#facc15;box-shadow:0 0 36px rgba(250,204,21,0.28);display:flex;flex-direction:column;gap:12px">
          <div style="font-size:24px;font-weight:900;color:#fde047">🎉 下本大捷！战果收割</div>
          <div style="font-size:13px;color:#e2e8f0;line-height:1.6">
            你完成对【${r.stockIcon} ${r.stockName}】的<b>${entryLabel}</b>，击败【${escapeHtml(r.bossDisplayName)}】后选择<b>${choiceLabel}</b>${r.isLimitHit ? `，一举将其打至<b>${r.action === 'DUMP' ? '跌停封板' : '涨停封板'}</b>！` : '！'}
          </div>

          <div class="stats-ribbon">
            <div><span>进本前股价</span><b>${r.startPrice.toFixed(2)} 金币</b></div>
            <div><span>当前最新价</span><b style="color:${movePct >= 0 ? '#4ade80' : '#f87171'}">${r.endPrice.toFixed(2)} 金币 (${fmtPct(movePct)})</b></div>
            <div><span>行动基础补贴</span><b style="color:#fde047">+${fmtCoins(r.bounty)}</b></div>
            <div><span>当前可用现金</span><b>${fmtCoins(m.cash)}</b></div>
          </div>

          ${buildLedgerHtml(r.ledger, m.cash)}

          ${
            hasPos
              ? `
                <div style="background:#0f172a;border:2px solid ${totalPnl >= 0 ? '#22c55e' : '#ef4444'};border-radius:12px;padding:12px 14px">
                  <div style="font-size:12.5px;color:#cbd5e1;font-weight:800">
                    当前持有【${r.stockName}】${stockPositions.map((p) => `${p.dir === 'LONG' ? '买涨' : '买跌'}${Math.round(p.leverage)}倍`).join('、')} 仓位
                  </div>
                  <div style="font-size:21px;font-weight:900;margin-top:4px;color:${totalPnl >= 0 ? '#4ade80' : '#f87171'}">
                    股市持仓赚亏：${formatDualPnL(totalPnl)}
                  </div>
                  ${
                    totalPnl > 0
                      ? `<div style="font-size:12px;font-weight:900;color:#fde047;margin-top:4px">
                           ${estBonus > 0 ? `🔥 封板绩效红利已激活：立刻平仓免手续费 + 额外加奖 ${fmtCoins(estBonus)}（实收约 ${fmtSignedCoins(estTotalClose)}）！` : '✨ 盈利收割福利：此刻平仓免收平仓手续费！'}
                         </div>`
                      : ''
                  }
                </div>
                <div style="display:grid;grid-template-columns:1.35fr 1fr;gap:10px">
                  <button id="btn-harvest-close" class="btn ${totalPnl >= 0 ? 'up' : 'gold'}" style="padding:12px;font-size:14.5px">
                    💰 立刻平仓落袋（${fmtSignedCoins(estTotalClose)}） <span class="keycap">1</span>
                  </button>
                  <button id="btn-harvest-keep" class="btn sub" style="padding:12px;font-size:13px">
                    📈 先不平，回大厅继续看盘 <span class="keycap">2</span>
                  </button>
                </div>
              `
              : `
                <div style="background:#0f172a;border:1px solid #334155;border-radius:11px;padding:10px;font-size:12.5px;color:#94a3b8">
                  本场未持有【${r.stockName}】仓位，只拿到少量基础补贴。下次进本前先开高倍买跌或买涨，封板平仓还能白拿 +20% 绩效红利！
                </div>
                <button id="btn-harvest-keep" class="btn gold" style="padding:12px;font-size:15px">
                  📈 返回实时盯盘大厅 <span class="keycap">1</span>
                </button>
              `
          }
        </div>
      </div>
    `;

    this.uiRoot.querySelector('#btn-harvest-close')?.addEventListener('click', () => {
      const res = this.sim.closePositionsForStock(r.stockId, { fromRaidHarvest: true });
      this.showToast(res.msg);
      this.sim.finishRaidHarvest();
      this.autoSave();
      this.renderCurrentPhase(true);
    });
    this.uiRoot.querySelector('#btn-harvest-keep')?.addEventListener('click', () => {
      this.sim.finishRaidHarvest();
      this.autoSave();
      this.renderCurrentPhase(true);
    });
  }

  // === 8.5 行动失利 · 担架撤离结算卡片（含完整现金对账单，账目一清二楚） ===
  private renderRaidDefeatModal(): void {
    const r = this.sim.lastRaidDefeat;
    if (!r) {
      this.sim.confirmRaidDefeatReturn();
      this.renderCurrentPhase(true);
      return;
    }
    const movePct = (r.endPrice - r.startPrice) / Math.max(0.01, r.startPrice);
    const m = this.sim.market;
    const stockPositions = m.positions.filter((p) => p.stockId === r.stockId);
    const curPnl = stockPositions.reduce((acc, p) => acc + getPositionPnL(p, r.endPrice), 0);

    this.uiRoot.innerHTML = `
      <div class="overlay-screen">
        <div class="card" style="margin:auto 0;width:min(580px,95vw);padding:20px;text-align:center;border-color:#ef4444;box-shadow:0 0 32px rgba(239,68,68,0.28);display:flex;flex-direction:column;gap:12px">
          <div style="font-size:24px;font-weight:900;color:#f87171">🚑 行动失利 · 担架撤离</div>
          <div style="font-size:13px;color:#cbd5e1;line-height:1.6">
            你在【${r.stockIcon} ${r.stockName}】${r.wave === 1 ? '第 1 波设施攻防' : `挑战 ${escapeHtml(r.bossName)}`} 时血量耗尽，急救队已将你安全撤出厂区。
          </div>

          <div class="stats-ribbon">
            <div>
              <span>目标股进本前</span>
              <b>${r.startPrice.toFixed(2)} 金币</b>
            </div>
            <div>
              <span>当前最新价</span>
              <b style="color:${movePct >= 0 ? '#4ade80' : '#f87171'}">${r.endPrice.toFixed(2)} 金币 (${fmtPct(movePct)})</b>
            </div>
            <div>
              <span>扣除医药费</span>
              <b style="color:#f87171">-${fmtCoins(r.medicalFee)}</b>
            </div>
            ${
              stockPositions.length > 0
                ? `<div><span>该股持仓赚亏</span><b style="color:${curPnl >= 0 ? '#4ade80' : '#f87171'}">${formatDualPnL(curPnl)}</b></div>`
                : ''
            }
          </div>

          ${buildLedgerHtml(r.ledger, m.cash)}

          <div style="background:#0f172a;padding:10px 12px;border-radius:11px;border:1px solid #334155;font-size:12.5px;color:#fde68a;line-height:1.6">
            💡 变强小提示：高段位首领血量更高，可以先炒股攒点金币去<b>「⚔️ 武器铺」</b>把主力武器升到更高等级，或者用<b>精灵法杖</b>远程走位、按住 <b>J 键</b>自动锁敌拉扯！
          </div>

          <div style="display:grid;grid-template-columns:1fr 1fr;gap:10px">
            <button id="btn-defeat-hall" class="btn gold" style="padding:11px;font-size:14px">📈 返回实时盯盘大厅 <span class="keycap">1</span></button>
            <button id="btn-defeat-shop" class="btn sub" style="padding:11px;font-size:14px">⚔️ 直接去武器铺强化 <span class="keycap">2</span></button>
          </div>
        </div>
      </div>
    `;

    this.uiRoot.querySelector('#btn-defeat-hall')?.addEventListener('click', () => {
      this.hallTab = 'MARKET';
      this.sim.confirmRaidDefeatReturn();
      this.autoSave();
      this.renderCurrentPhase(true);
    });
    this.uiRoot.querySelector('#btn-defeat-shop')?.addEventListener('click', () => {
      this.hallTab = 'WEAPONS';
      this.sim.confirmRaidDefeatReturn();
      this.autoSave();
      this.renderCurrentPhase(true);
    });
  }

  // === 9. 亏到 80% 爆仓暂停抢救三选一弹窗 ===
  private renderMarginCallModal(): void {
    const m = this.sim.market;
    const mc = m.pendingMarginCalls[0];
    if (!mc) {
      this.sim.phase = 'TRADING_HALL';
      this.renderCurrentPhase(true);
      return;
    }
    const queueCount = m.pendingMarginCalls.length;
    const canCash = m.cash + 1e-6 >= mc.suggestedTopUp;
    const remainLoan = Math.floor(m.getRemainingLoanQuota());
    const canBorrow = remainLoan >= mc.suggestedTopUp;
    const residual = Math.max(0, Math.round(mc.margin - mc.loss));

    this.uiRoot.innerHTML = `
      <div class="overlay-screen">
        <div class="card margin-call-shell">
          <div style="display:flex;justify-content:space-between;align-items:center">
            <span style="font-size:18px;font-weight:900;color:#f87171">🚨 仓位亏掉 80%，已暂停等待抢救！</span>
            <span class="badge down">${queueCount > 1 ? `待处理 1 / ${queueCount}` : '按 1 / 2 / 3 抉择'}</span>
          </div>

          <div class="mc-info-box">
            <div style="display:flex;justify-content:space-between;font-size:14px;font-weight:900">
              <span>${mc.dir === 'LONG' ? '📈 买涨' : '📉 买跌'} ${mc.stockName}（${Math.round(mc.leverage)}倍杠杆）</span>
              <span style="color:#f87171">当前亏损 -${fmtCoins(mc.loss)}</span>
            </div>
            <div style="font-size:12px;color:#94a3b8;margin-top:5px">
              触发价格 ${mc.triggerPrice.toFixed(2)} 金币 · 原投入本金 ${fmtCoins(mc.margin)} · 当前可用现金 ${fmtCoins(m.cash)}
            </div>
          </div>

          <button id="btn-mc-cash" class="choice-card" ${!canCash ? 'disabled' : ''}>
            <div style="display:flex;justify-content:space-between;align-items:center">
              <b style="color:#4ade80">💵 用可用现金补仓（+${fmtCoins(mc.suggestedTopUp)}）</b>
              <span class="keycap">1</span>
            </div>
            <div style="font-size:12px;color:#cbd5e1">${canCash ? '立刻拉远爆仓红线，保住这笔仓位继续战斗！' : `现金不足（需要 ${fmtCoins(mc.suggestedTopUp)}）`}</div>
          </button>

          <button id="btn-mc-borrow" class="choice-card" ${!canBorrow ? 'disabled' : ''}>
            <div style="display:flex;justify-content:space-between;align-items:center">
              <b style="color:#fde047">🦈 借地精救命贷补仓（+${fmtCoins(mc.suggestedTopUp)}）</b>
              <span class="keycap">2</span>
            </div>
            <div style="font-size:12px;color:#cbd5e1">
              ${
                canBorrow
                  ? `从救命贷额度借钱保命（剩余额度 ${fmtCoins(remainLoan)}，每日固定 3% 利息）`
                  : `剩余借款额度不足（需 ${fmtCoins(mc.suggestedTopUp)}，仅剩 ${fmtCoins(remainLoan)}）`
              }
            </div>
          </button>

          <button id="btn-mc-liq" class="choice-card" style="border-color:#991b1b">
            <div style="display:flex;justify-content:space-between;align-items:center">
              <b style="color:#fca5a5">🪦 认栽平仓（不补仓，退回残值约 ${fmtCoins(residual)}）</b>
              <span class="keycap">3</span>
            </div>
            <div style="font-size:12px;color:#cbd5e1">果断止损离场，绝不倒欠穿仓债，也不会扣角色血量</div>
          </button>
        </div>
      </div>
    `;

    this.uiRoot.querySelector('#btn-mc-cash')?.addEventListener('click', () => this.tryResolveMargin(mc.posId, 'ADD_CASH'));
    this.uiRoot.querySelector('#btn-mc-borrow')?.addEventListener('click', () => this.tryResolveMargin(mc.posId, 'BORROW'));
    this.uiRoot.querySelector('#btn-mc-liq')?.addEventListener('click', () => this.tryResolveMargin(mc.posId, 'LIQUIDATE'));
  }

  // === 10. 每日收盘结算 ===
  private renderDaySummary(): void {
    const m = this.sim.market;
    const equity = m.getNetEquity();
    const nextInterest = m.getNextDayInterest();
    const s = m.stats;
    const winRate = s.closedTrades > 0 ? Math.round((s.winTrades / s.closedTrades) * 100) : 0;

    this.uiRoot.innerHTML = `
      <div class="overlay-screen">
        <div class="card" style="margin:auto 0;width:min(600px,95vw);padding:22px;text-align:center;border-color:#38bdf8;display:flex;flex-direction:column;gap:14px">
          <div style="font-size:24px;font-weight:900;color:#7dd3fc">🌙 第 ${m.day} 天收盘结算</div>
          <div class="stats-ribbon">
            <div><span>可用现金</span><b style="color:#fde047">${fmtCoins(m.cash)}</b></div>
            <div><span>当前总资产</span><b style="color:#4ade80">${fmtCoins(equity)}</b></div>
            <div><span>未还救命贷</span><b style="color:${m.loanDebt > 0 ? '#f87171' : '#4ade80'}">${fmtCoins(m.loanDebt)}</b></div>
            <div><span>交易胜率</span><b>${winRate}%</b></div>
          </div>
          <div style="background:#0f172a;padding:12px;border-radius:11px;font-size:13px;color:#cbd5e1;line-height:1.6">
            ${
              nextInterest > 0
                ? `⚠️ 明天开盘将计收救命贷 3% 固定利息：<b>${fmtCoins(nextInterest)}</b>`
                : '✅ 当前无救命贷欠款，明天零利息轻松开盘！'
            }<br>
            明天开盘将刷新 <b>${this.sim.maxRaidsPerDay} 次</b> 下本干预机会，且各股票涨跌停基准价将重置为今日收盘价。
          </div>
          <button id="btn-next-day" class="btn gold" style="padding:12px;font-size:15px">☀️ 开启第 ${m.day + 1} 天交易</button>
        </div>
      </div>
    `;

    this.uiRoot.querySelector('#btn-next-day')?.addEventListener('click', () => {
      const notices = this.sim.startNextDay();
      if (notices[0]) this.showToast(notices[0].text);
      this.autoSave();
      this.renderCurrentPhase(true);
    });
  }

  // === 11. 通关胜利 & 无尽模式 ===
  private renderVictory(): void {
    const m = this.sim.market;
    this.uiRoot.innerHTML = `
      <div class="overlay-screen">
        <div class="card" style="margin:auto 0;width:min(620px,95vw);padding:26px;text-align:center;border-color:#facc15;display:flex;flex-direction:column;gap:14px">
          <div style="font-size:30px;font-weight:900;color:#fde047">👑 通关胜利！你做空了整个魔王城！</div>
          <div style="font-size:14px;color:#e2e8f0;line-height:1.7">
            你在第 <b>${m.day}</b> 天还清所有借款、积累 <b>${fmtCoins(m.getNetEquity())}</b> 总资产，并亲手击败终局大老板「魔王城董事长」，彻底接管了魔王城证券交易所！
          </div>
          <div class="stats-ribbon">
            <div><span>最终总资产</span><b style="color:#4ade80">${fmtCoins(m.getNetEquity())}</b></div>
            <div><span>总平仓次数</span><b>${m.stats.closedTrades} 次</b></div>
            <div><span>完成下本</span><b>${m.stats.raidsCompleted} 次</b></div>
            <div><span>成就收集</span><b style="color:#fde047">${this.sim.achievements.getUnlockedCount()} / ${this.sim.achievements.getTotalCount()}</b></div>
          </div>
          <div style="display:flex;gap:12px;justify-content:center;flex-wrap:wrap">
            <button id="btn-endless" class="btn gold" style="padding:12px 22px;font-size:14px">♾️ 进入无尽模式继续炒股</button>
            <button id="btn-restart" class="btn sub" style="padding:12px 22px;font-size:14px">🔄 重新开始一局</button>
          </div>
        </div>
      </div>
    `;

    this.uiRoot.querySelector('#btn-endless')?.addEventListener('click', () => {
      this.sim.continueEndlessMode();
      this.autoSave();
      this.renderCurrentPhase(true);
    });
    this.uiRoot.querySelector('#btn-restart')?.addEventListener('click', () => {
      this.clearSavedProgress();
      window.location.reload();
    });
  }

  // === 12. 破产结算 ===
  private renderGameOver(): void {
    const m = this.sim.market;
    this.uiRoot.innerHTML = `
      <div class="overlay-screen">
        <div class="card" style="margin:auto 0;width:min(540px,95vw);padding:24px;text-align:center;border-color:#ef4444;display:flex;flex-direction:column;gap:14px">
          <div style="font-size:26px;font-weight:900;color:#f87171">💸 资金归零 · 破产清算</div>
          <div style="font-size:13.5px;color:#cbd5e1;line-height:1.65">
            你在第 <b>${m.day}</b> 天耗尽了全部可用现金和救命贷额度，且手中已无持仓翻盘。下次记得留好备用现金、别把高倍杠杆一次打满！
          </div>
          <div class="stats-ribbon">
            <div><span>坚持天数</span><b>第 ${m.day} 天</b></div>
            <div><span>历史单笔最赚</span><b style="color:#4ade80">${formatDualPnL(m.stats.bestTradePnL)}</b></div>
            <div><span>爆仓次数</span><b style="color:#f87171">${m.stats.liquidations} 次</b></div>
          </div>
          <button id="btn-restart-go" class="btn gold" style="padding:12px;font-size:15px">🔄 东山再起（重新开局）</button>
        </div>
      </div>
    `;

    this.uiRoot.querySelector('#btn-restart-go')?.addEventListener('click', () => {
      this.clearSavedProgress();
      window.location.reload();
    });
  }
}
