import { SoundEngine } from '../audio/SoundEngine';
import { RAID_BOON_POOL, rollThreeRaidBoons } from '../core/BoonPool';
import { BOSS_CHAIN_REACTIONS, EVIDENCE_CATALOG, TACTICAL_SCROLLS } from '../core/CausalEvents';
import { CombatSim, getRaidBountyByTier, isBossKind } from '../core/CombatSim';
import {
  formatCnCoins,
  formatCnShort,
  formatDualPnL,
  formatSignedCnCoins,
  getCompanyVenueName,
  MarketEngine,
  MIN_ORDER_MARGIN,
  VICTORY_EQUITY_TARGET
} from '../core/MarketEngine';
import { PROLOGUE_BEATS } from '../core/NarrativeDirector';
import { deserializeGameState, peekSaveSummary, serializeGameState } from '../core/SaveSystem';
import { GamePhase, NpcId, RaidBoon, RaidLedger, ScrollId, StockId, WeaponKind } from '../core/types';
import { getPositionPnL, getWeaponDef, getWeaponUpgradeCost, MAX_WEAPON_LEVEL } from '../core/WeaponCalculator';
import { PaperStage } from '../render25d/PaperStage';

const SAVE_STORAGE_KEY = 'short_demon_castle_save_v5';

type HallTab = 'MARKET' | 'ALLIES' | 'RIVALS' | 'STATS';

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
      <div class="ledger-row"><span>战斗掉落（清怪 / 砸设施 / 宿敌金袋）</span><b style="color:#4ade80">+${fmtCoins(ledger.combatDrops)}</b></div>
      ${ledger.bounty > 0 ? `<div class="ledger-row"><span>行动基础补贴</span><b style="color:#fde047">+${fmtCoins(ledger.bounty)}</b></div>` : ''}
      ${ledger.bribeIncome > 0 ? `<div class="ledger-row"><span>老板私塞封口黑钱</span><b style="color:#f472b6">+${fmtCoins(ledger.bribeIncome)}</b></div>` : ''}
      ${ledger.paparazziReward > 0 ? `<div class="ledger-row"><span>克拉拉抓拍对赌奖金</span><b style="color:#fde047">+${fmtCoins(ledger.paparazziReward)}</b></div>` : ''}
      ${ledger.medicalFee > 0 ? `<div class="ledger-row"><span>担架急救医药费</span><b style="color:#f87171">-${fmtCoins(ledger.medicalFee)}</b></div>` : ''}
      <div class="ledger-row total"><span>当前可用现金</span><b style="color:#fde047">${fmtCoins(currentCash)}</b></div>
    </div>
  `;
}

export class GameOverlay {
  private lastPhase: GamePhase | '' = '';
  private hallTab: HallTab = 'MARKET';
  private showLoanModal = false;
  private showPagerDrawer = false;
  private showHelpModal = false;
  private lastSeenPagerId = -1;
  private seenAlliesBadge = false;
  private pendingEmptyRaidConfirm: { stockId: StockId; intent: 'DUMP' | 'PUMP' } | null = null;
  private leverage = 10;
  private marginInputVal = 50_000;
  private marginRawStr = '50000';
  private marginValid = true;
  private enableTakeProfit = false;
  private enableStopLoss = false;
  private currentBoons: RaidBoon[] = [];
  private lastRenderedTick = -1;
  private lastUnlockedCount = 4;
  private lastPagerId = -1;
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
    if (!msg) return;
    this.toastText = msg;
    this.toastTimer = 2.8;
    this.renderToasts();
  }

  private autoSave(): void {
    try {
      localStorage.setItem(SAVE_STORAGE_KEY, serializeGameState(this.sim));
    } catch {
      // 忽略无痕模式存储限制
    }
  }

  private resetFreshGame(skipPrologue: boolean): void {
    this.clearSavedProgress();
    this.sim.market = new MarketEngine();
    this.sim = Object.assign(this.sim, new CombatSim(this.sim.market));
    this.leverage = 10;
    this.marginInputVal = 50_000;
    this.marginRawStr = '50000';
    this.marginValid = true;
    this.hallTab = 'MARKET';
    this.showLoanModal = false;
    this.showPagerDrawer = false;
    this.showHelpModal = false;
    this.lastSeenPagerId = -1;
    this.seenAlliesBadge = false;
    this.pendingEmptyRaidConfirm = null;
    this.sim.beginPrologueOrSkip(skipPrologue);
    this.autoSave();
    this.renderCurrentPhase(true);
  }

  private handleHotkey(e: KeyboardEvent): void {
    if (e.repeat) return;
    const tag = (e.target as HTMLElement | null)?.tagName;
    if (tag === 'INPUT' || tag === 'TEXTAREA') return;

    if (this.sim.phase === 'PROLOGUE') {
      if (e.key === 'Enter' || e.key === ' ' || e.key === '1') {
        e.preventDefault();
        this.sim.advancePrologue();
        this.autoSave();
        this.renderCurrentPhase(true);
      }
      return;
    }

    if (this.sim.phase === 'NPC_DIALOGUE') {
      const dlg = this.sim.narrative.activeDialogue;
      if (!dlg) return;
      if (e.key === 'Escape') {
        this.sim.handleDialogueAction('CLOSE_DIALOGUE');
        this.renderCurrentPhase(true);
        return;
      }
      const num = Number(e.key);
      if (num >= 1 && num <= dlg.choices.length) {
        const ch = dlg.choices[num - 1];
        if (ch && !ch.disabled) {
          const res = this.sim.handleDialogueAction(ch.actionId);
          if (res.msg) this.showToast(res.msg);
          this.autoSave();
          this.renderCurrentPhase(true);
        }
      }
      return;
    }

    if (this.sim.phase === 'TRADING_HALL') {
      if (this.sim.onboarding.pendingFeatureIntro && (e.key === 'Enter' || e.key === 'Escape' || e.key === ' ')) {
        e.preventDefault();
        this.sim.dismissFeatureIntro();
        this.autoSave();
        this.renderTradingHall();
        return;
      }
      if (e.key === 'Escape' && (this.showLoanModal || this.showPagerDrawer || this.showHelpModal || this.pendingEmptyRaidConfirm)) {
        this.showLoanModal = false;
        this.showPagerDrawer = false;
        this.showHelpModal = false;
        this.pendingEmptyRaidConfirm = null;
        this.renderTradingHall();
        return;
      }
      if (
        this.hallTab === 'MARKET' &&
        !this.showLoanModal &&
        !this.showPagerDrawer &&
        !this.showHelpModal &&
        !this.pendingEmptyRaidConfirm &&
        !this.sim.onboarding.pendingFeatureIntro
      ) {
        if (e.key === ' ') {
          e.preventDefault();
          this.sim.setMarketSpeed(this.sim.marketSpeed === 0 ? 1 : 0);
          this.renderCurrentPhase(true);
        }
      }
      return;
    }

    if (this.sim.phase === 'RAID_COMBAT') {
      if (e.key.toLowerCase() === 'q') {
        if (this.sim.market.positions.length > 0) {
          const notices = this.sim.closeAllPlayerPositions();
          if (notices[0]) this.showToast(`⚡ 紧急平仓：${notices[0].text}`);
          this.autoSave();
          this.renderCombatHud();
        } else {
          this.showToast('当前没有持仓可紧急平仓');
        }
      }
      return;
    }

    if (this.sim.phase === 'RAID_NOON_HUB') {
      if (e.key === 'Enter' || e.key === ' ') {
        e.preventDefault();
        this.sim.proceedFromNoonHub();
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
        this.sim.resolveRaidBossChoice('SLAY_EXPOSURE');
        this.autoSave();
        this.renderCurrentPhase(true);
      } else if (e.key === '2') {
        this.sim.resolveRaidBossChoice('TAKE_BRIBE');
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
        this.hallTab = 'MARKET';
        this.sim.confirmRaidDefeatReturn();
        this.autoSave();
        this.renderCurrentPhase(true);
      } else if (e.key === '2') {
        this.hallTab = 'ALLIES';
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

    if (this.sim.phase === 'TRADING_HALL') {
      const unlockedCount = this.sim.market.getUnlockedStocks().length;
      if (unlockedCount !== this.lastUnlockedCount) {
        this.lastUnlockedCount = unlockedCount;
        this.autoSave();
        this.renderCurrentPhase(true);
        return;
      }
      const curPager = this.sim.narrative.getLatestPager().id;
      if (this.sim.market.dayTick !== this.lastRenderedTick || curPager !== this.lastPagerId) {
        this.lastRenderedTick = this.sim.market.dayTick;
        this.lastPagerId = curPager;
        this.patchTradingHallLive();
        this.autoSave();
      }
      return;
    }

    if (this.sim.phase === 'RAID_COMBAT') {
      if (this.raidBannerTimer > 0) this.raidBannerTimer = Math.max(0, this.raidBannerTimer - dt);
      if (this.combatStockFlashTimer > 0) this.combatStockFlashTimer = Math.max(0, this.combatStockFlashTimer - dt);

      const st = this.sim.market.stocks[this.sim.raidStockId];
      if (st && this.lastCombatStockPrice > 0) {
        const deltaRatio = (st.price - this.lastCombatStockPrice) / this.lastCombatStockPrice;
        if (Math.abs(deltaRatio) >= 0.005) {
          this.combatStockFlashDir = deltaRatio > 0 ? 'UP' : 'DOWN';
          this.combatStockFlashTimer = 0.7;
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
      const ob = this.sim.onboarding;
      const hasGuideDock =
        ob.active &&
        ((this.sim.phase === 'TRADING_HALL' && (ob.step === 'OPEN_SHORT' || ob.step === 'START_RAID')) ||
          (this.sim.phase === 'RAID_HARVEST' && ob.step === 'HARVEST_CLOSE'));
      el.className =
        this.sim.phase === 'RAID_COMBAT'
          ? 'toast-banner combat-toast'
          : hasGuideDock
            ? 'toast-banner guide-toast'
            : 'toast-banner';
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
    this.lastPagerId = this.sim.narrative.getLatestPager().id;

    if (this.sim.phase === 'RAID_COMBAT' && prevPhase !== 'RAID_COMBAT') {
      const st = this.sim.market.stocks[this.sim.raidStockId];
      this.lastCombatStockPrice = st?.price ?? 0;
      this.combatStockFlashTimer = 0;
      this.combatStockFlashDir = null;
      if (prevPhase !== 'MARGIN_CALL') {
        this.raidBannerTimer = 1.65;
      }
    }
    this.renderToasts();

    switch (this.sim.phase) {
      case 'INTRO':
        this.renderIntro();
        break;
      case 'PROLOGUE':
        this.renderPrologue();
        break;
      case 'TRADING_HALL':
        this.renderTradingHall();
        break;
      case 'NPC_DIALOGUE':
        this.renderNpcDialogueModal();
        break;
      case 'RAID_COMBAT':
        this.renderCombatHud();
        break;
      case 'RAID_BOON':
        this.renderRaidBoonPick();
        break;
      case 'RAID_NOON_HUB':
        this.renderNoonSafeHouse();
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

  // === 1. 开场欢迎门户 ===
  private renderIntro(): void {
    let savedSummary: ReturnType<typeof peekSaveSummary> = null;
    try {
      const raw = localStorage.getItem(SAVE_STORAGE_KEY);
      if (raw) savedSummary = peekSaveSummary(raw);
    } catch {
      savedSummary = null;
    }

    this.uiRoot.innerHTML = `
      <div class="overlay-screen">
        <div class="overlay-inner" style="max-width:740px">
          <div class="card" style="text-align:center;padding:26px 22px;border-color:#facc15;box-shadow:0 0 42px rgba(250,204,21,0.18)">
            <div style="font-size:34px;font-weight:900;color:#fde047;margin-bottom:6px">📉 《做空魔王城》</div>
            <div style="font-size:14.5px;color:#f87171;font-weight:900;margin-bottom:16px">
              天台散户复仇录 · 炒股建仓 · 提剑砸厂 · 掀翻魔王财阀
            </div>
            <div style="display:grid;gap:10px;text-align:left;background:#0f172a;padding:14px 18px;border-radius:13px;border:1px solid #334155;margin-bottom:20px;font-size:13.5px;line-height:1.65">
              <div><b>📈 ① 买涨买跌先下注：</b>看准哪家黑心企业，先下单买跌或买涨，准备收割！</div>
              <div><b>⚔️ ② 提剑进厂改股价：</b>亲自杀进厂区砸碎设施或击败老板，股价立刻跟着暴跌暴涨！</div>
              <div><b>💰 ③ 破板落袋还死线：</b>赚够每幕催债死线款、集齐四大黑幕铁证，最终掀翻魔王城！</div>
            </div>
            <div style="display:flex;gap:10px;justify-content:center;flex-wrap:wrap">
              ${
                savedSummary
                  ? `<button id="btn-continue-save" class="btn gold" style="font-size:15px;padding:12px 20px">📂 继续存档（${savedSummary.actTitle} · 第 ${savedSummary.day} 天 · 净值 ${fmtCoins(savedSummary.equity)}）</button>`
                  : ''
              }
              <button id="btn-start-prologue" class="btn up" style="font-size:15px;padding:12px 22px">🎬 开启复仇新局（体验爆仓序章）</button>
              <button id="btn-skip-prologue" class="btn sub" style="font-size:13.5px;padding:12px 16px">⏭️ 跳过序章直入第 1 天</button>
            </div>
          </div>
        </div>
      </div>
    `;

    this.uiRoot.querySelector('#btn-start-prologue')?.addEventListener('click', () => {
      this.resetFreshGame(false);
    });
    this.uiRoot.querySelector('#btn-skip-prologue')?.addEventListener('click', () => {
      this.resetFreshGame(true);
    });
    this.uiRoot.querySelector('#btn-continue-save')?.addEventListener('click', () => {
      try {
        const raw = localStorage.getItem(SAVE_STORAGE_KEY);
        if (raw && deserializeGameState(raw, this.sim)) {
          this.showToast(`已载入第 ${this.sim.market.day} 天进度！`);
          this.renderCurrentPhase(true);
          return;
        }
      } catch {
        // 忽略读取异常
      }
      this.resetFreshGame(false);
    });
  }

  // === 1.5 可玩杀猪盘爆仓序章（3 幕紧凑剧场） ===
  private renderPrologue(): void {
    const step = this.sim.narrative.prologueStep;
    const beat = PROLOGUE_BEATS[step - 1] ?? PROLOGUE_BEATS[0];
    const portrait = this.stage.sprites.getNpcPortraitDataUrl(beat.speakerId);
    const borderCol = step === 2 ? '#ef4444' : step === 3 ? '#38bdf8' : '#facc15';

    this.uiRoot.innerHTML = `
      <div class="overlay-screen">
        <div class="card dialogue-shell" style="border-color:${borderCol};box-shadow:0 0 38px rgba(0,0,0,0.55)">
          <div style="display:flex;flex-direction:column;align-items:center;gap:8px;text-align:center">
            <img class="portrait-frame" style="border-color:${borderCol}" src="${portrait}" alt="${escapeHtml(beat.speakerName)}" />
            <div style="font-size:16px;font-weight:900;color:#fde047">${escapeHtml(beat.speakerName)}</div>
            <span class="badge info">${escapeHtml(beat.speakerTitle)}</span>
            <span class="badge gold">序章演出 ${step} / 3</span>
          </div>

          <div style="display:flex;flex-direction:column;justify-content:space-between;gap:12px">
            <div style="display:flex;flex-direction:column;gap:10px">
              <div style="background:#0b111d;border:1.5px solid ${borderCol};border-radius:11px;padding:10px 12px">
                <div style="font-size:12.5px;font-weight:900;color:#fde047">${escapeHtml(beat.headline)}</div>
                <div style="font-size:16px;font-weight:900;margin-top:4px;color:${step === 2 ? '#f87171' : '#4ade80'}">${escapeHtml(beat.fakePriceText)}</div>
                <div style="font-size:12px;color:#cbd5e1;margin-top:2px">${escapeHtml(beat.fakePnlText)}</div>
              </div>

              <div style="background:#111827;border:1px solid #334155;border-radius:12px;padding:14px;display:flex;flex-direction:column;gap:10px;font-size:14px;line-height:1.7;color:#f1f5f9">
                ${beat.lines.map((l) => `<p>${escapeHtml(l)}</p>`).join('')}
              </div>
            </div>

            <div style="display:flex;gap:10px;flex-wrap:wrap">
              <button id="btn-prologue-next" class="btn ${step === 2 ? 'down' : step === 3 ? 'gold' : 'up'}" style="flex:1;padding:13px 16px;font-size:14.5px">
                ${escapeHtml(beat.primaryBtn)} <span class="keycap">回车</span>
              </button>
              <button id="btn-prologue-skip" class="btn sub" style="padding:13px 14px">跳过序章</button>
            </div>
          </div>
        </div>
      </div>
    `;

    this.uiRoot.querySelector('#btn-prologue-next')?.addEventListener('click', () => {
      this.sim.advancePrologue();
      this.autoSave();
      this.renderCurrentPhase(true);
    });
    this.uiRoot.querySelector('#btn-prologue-skip')?.addEventListener('click', () => {
      this.sim.beginPrologueOrSkip(true);
      this.autoSave();
      this.renderCurrentPhase(true);
    });
  }

  // === 1.8 半身立绘 NPC 分支对话层 ===
  private renderNpcDialogueModal(): void {
    const dlg = this.sim.narrative.activeDialogue;
    if (!dlg) {
      this.sim.phase = 'TRADING_HALL';
      this.renderCurrentPhase(true);
      return;
    }
    const portrait = this.stage.sprites.getNpcPortraitDataUrl(dlg.speakerId);

    this.uiRoot.innerHTML = `
      <div class="overlay-screen">
        <div class="card dialogue-shell">
          <div style="display:flex;flex-direction:column;align-items:center;gap:8px;text-align:center">
            <img class="portrait-frame" src="${portrait}" alt="${escapeHtml(dlg.speakerName)}" />
            <div style="font-size:17px;font-weight:900;color:#fde047">${escapeHtml(dlg.speakerName)}</div>
            <span class="badge gold">${escapeHtml(dlg.speakerTitle)}</span>
            <div style="font-size:11.5px;color:#94a3b8">可用现金：<b style="color:#fde047">${fmtCoins(this.sim.market.cash)}</b></div>
          </div>

          <div style="display:flex;flex-direction:column;justify-content:space-between;gap:12px">
            <div style="background:#0f172a;border:1.5px solid #334155;border-radius:12px;padding:14px 16px;display:flex;flex-direction:column;gap:9px;font-size:14px;line-height:1.7;color:#f1f5f9">
              ${dlg.lines.map((line) => `<p>${escapeHtml(line)}</p>`).join('')}
            </div>

            <div style="display:flex;flex-direction:column;gap:8px">
              ${dlg.choices
                .map(
                  (c, idx) => `
                    <button class="choice-card" data-dlg-act="${c.actionId}" ${c.disabled ? 'disabled' : ''} style="padding:10px 13px">
                      <div style="display:flex;justify-content:space-between;align-items:center;gap:8px">
                        <b style="font-size:13.5px;color:${c.actionId === 'CLOSE_DIALOGUE' ? '#cbd5e1' : '#fde047'}">${escapeHtml(c.label)}</b>
                        <span class="keycap">${idx + 1}</span>
                      </div>
                      ${c.subText ? `<div style="font-size:11.5px;color:#94a3b8">${escapeHtml(c.subText)}</div>` : ''}
                    </button>
                  `
                )
                .join('')}
            </div>
          </div>
        </div>
      </div>
    `;

    this.uiRoot.querySelectorAll<HTMLButtonElement>('[data-dlg-act]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const res = this.sim.handleDialogueAction(btn.dataset.dlgAct!);
        if (res.msg) this.showToast(res.msg);
        this.autoSave();
        this.renderCurrentPhase(true);
      });
    });
  }

  // === 2. 主城大厅（极简两行顶栏 + 三阶段渐进解锁 + 传呼抽屉与老莫引导） ===
  private renderTradingHall(): void {
    const m = this.sim.market;
    const n = this.sim.narrative;
    const ob = this.sim.onboarding;
    const stage = ob.unlockStage;
    const actCfg = m.getActConfig();
    const equity = m.getNetEquity();
    const remQuota = m.getRemainingActQuota();
    const daysLeft = m.getDaysLeftInAct();
    const unlockedStocks = m.getUnlockedStocks();
    if ((!m.stocks[this.sim.selectedStockId]?.unlocked || m.stocks[this.sim.selectedStockId]?.stDelisted) && unlockedStocks[0]) {
      this.sim.selectedStockId = unlockedStocks[0].id;
    }

    if (stage < 2 && this.hallTab !== 'MARKET') this.hallTab = 'MARKET';
    if (stage < 3 && (this.hallTab === 'RIVALS' || this.hallTab === 'STATS')) this.hallTab = 'MARKET';

    const heat = m.cartelHeat;
    const heatColor = heat >= 72 ? '#ef4444' : heat >= 45 ? '#f59e0b' : '#38bdf8';
    const latestPager = n.getLatestPager();
    const hasUnreadPager =
      stage >= 2 &&
      (latestPager.id !== this.lastSeenPagerId || (Boolean(m.dailyTip) && !m.dailyTip!.verified && this.lastSeenPagerId < 0));

    const guideStep1 = ob.active && ob.step === 'OPEN_SHORT' && this.hallTab === 'MARKET';
    const guideStep2 = ob.active && ob.step === 'START_RAID' && this.hallTab === 'MARKET';

    this.uiRoot.innerHTML = `
      <div class="overlay-screen" style="${guideStep1 || guideStep2 ? 'padding-bottom:84px' : ''}">
        <div class="overlay-inner">
          <!-- 顶部第一栏：核心资产 + 渐进功能入口 -->
          <div class="card hall-top">
            <div class="hall-metrics">
              <span class="metric-pill ${daysLeft <= 1 && m.rankTier < 5 ? 'warn' : ''}">
                📅 <b id="m-day">第${m.day}天</b>
                <span style="color:#fca5a5;font-size:11.5px">剩${daysLeft}天</span>
              </span>
              <span class="metric-pill">💵 现金 <b id="m-cash" style="color:#fde047">${fmtCoins(m.cash)}</b></span>
              ${
                m.rankTier < 5
                  ? `
                    <button id="btn-pay-quota" class="metric-pill ${m.cash >= remQuota ? 'quota-ready' : ''}" style="cursor:pointer;color:#f8fafc" ${m.cash <= 0 ? 'disabled' : ''}>
                      🎯 死线差 <b id="m-quota" style="color:${m.cash >= remQuota ? '#4ade80' : '#fca5a5'}">${fmtCoins(remQuota)}</b>
                      ${m.cash >= remQuota ? '<span style="color:#86efac;font-size:11px">缴清晋升</span>' : ''}
                    </button>
                  `
                  : `<span class="metric-pill" style="border-color:#facc15">👑 净资产 <b id="m-equity" style="color:#4ade80">${fmtCoins(equity)}</b></span>`
              }
              <button id="btn-open-loan" class="metric-pill ${m.loanDebt > 0 ? 'warn' : ''}" style="cursor:pointer;color:#f8fafc">
                🦈 借贷${m.loanDebt > 0 ? ` <b id="m-loan" style="color:#fca5a5">${formatCnShort(m.loanDebt)}</b>` : ''}
              </button>
              ${
                stage >= 2
                  ? `
                    <button id="btn-open-pager" class="metric-pill pager-trigger">
                      📟 传呼${hasUnreadPager ? '<span id="pager-red-dot" class="red-dot"></span>' : ''}
                    </button>
                  `
                  : ''
              }
              ${
                stage >= 3
                  ? `
                    <span class="metric-pill" style="border-color:${heatColor}">
                      🔥 警戒 <b id="m-heat" style="color:${heatColor}">${heat}</b>
                    </span>
                  `
                  : ''
              }
              ${
                this.sfx
                  ? `<button id="btn-toggle-sfx" class="metric-pill" style="cursor:pointer;color:#f8fafc">${this.sfx.isMuted() ? '🔇' : '🔊'}</button>`
                  : ''
              }
            </div>
            <div style="display:flex;gap:6px;flex-wrap:wrap">
              <button class="btn ${this.hallTab === 'MARKET' ? 'active-tab' : 'sub'}" data-tab="MARKET">📈 实盘</button>
              ${
                stage >= 2
                  ? `<button class="btn ${this.hallTab === 'ALLIES' ? 'active-tab' : 'sub'}" data-tab="ALLIES">🍻 盟友${stage === 2 && !this.seenAlliesBadge ? '<span class="new-tag">新</span>' : ''}</button>`
                  : ''
              }
              ${
                stage >= 3
                  ? `<button class="btn ${this.hallTab === 'RIVALS' ? 'active-tab' : 'sub'}" data-tab="RIVALS">🐉 龙虎榜 (${n.evidences.size}/4)</button>`
                  : ''
              }
              ${
                stage >= 3
                  ? `<button class="btn ${this.hallTab === 'STATS' ? 'active-tab' : 'sub'}" data-tab="STATS">🏅 成就</button>`
                  : ''
              }
            </div>
          </div>

          <!-- 顶部第二栏：章节状态 + 节奏与玩法速查 -->
          <div class="hall-subbar">
            <div style="display:flex;align-items:center;gap:10px;flex-wrap:wrap">
              <span class="badge gold">${actCfg.title}</span>
              <span>⚔️ 今日下本 <b style="color:#7dd3fc">${this.sim.raidsLeftToday}/${this.sim.maxRaidsPerDay}</b></span>
              ${
                m.rankTier < 5
                  ? `<span style="color:#94a3b8">净资产 <b id="m-equity" style="color:#4ade80">${fmtCoins(equity)}</b></span>`
                  : `<span style="color:#fde047">选中「魔王城控股」总攻或达 ${fmtCoins(VICTORY_EQUITY_TARGET)}</span>`
              }
            </div>
            <div style="display:flex;align-items:center;gap:6px;flex-wrap:wrap">
              <span id="m-clock" style="color:#94a3b8;font-size:12px">走势 ${m.dayTick}/${m.maxDayTicks}</span>
              <button class="btn ${this.sim.marketSpeed === 0 ? 'gold' : 'sub'}" style="padding:4px 8px;font-size:12px" data-speed="0">⏸</button>
              <button class="btn ${this.sim.marketSpeed === 1 ? 'gold' : 'sub'}" style="padding:4px 8px;font-size:12px" data-speed="1">▶ 1倍</button>
              <button class="btn ${this.sim.marketSpeed === 2 ? 'gold' : 'sub'}" style="padding:4px 8px;font-size:12px" data-speed="2">⏩ 2倍</button>
              <button id="btn-end-day" class="btn sub" style="padding:4px 9px;font-size:12px">🌙 收盘</button>
              <button id="btn-open-help" class="btn sub" style="padding:4px 9px;font-size:12px">❓ 玩法</button>
            </div>
          </div>

          <!-- 主体内容区 -->
          <div id="hall-body"></div>
        </div>
      </div>
      ${this.showLoanModal ? this.buildLoanModalHtml() : ''}
      ${this.showPagerDrawer ? this.buildPagerDrawerHtml() : ''}
      ${this.showHelpModal ? this.buildHelpModalHtml() : ''}
      ${this.pendingEmptyRaidConfirm ? this.buildEmptyRaidModalHtml() : ''}
      ${ob.pendingFeatureIntro ? this.buildFeatureIntroModalHtml() : ''}
      ${
        guideStep1
          ? this.buildGuideDockHtml(1, '先点红色「买跌」，押精灵药业下跌！')
          : guideStep2
            ? this.buildGuideDockHtml(2, '仓位买好了！点「进厂砸盘」把股价打下去！')
            : ''
      }
    `;

    this.uiRoot.querySelectorAll<HTMLButtonElement>('[data-tab]').forEach((btn) => {
      btn.addEventListener('click', () => {
        this.hallTab = btn.dataset.tab as HallTab;
        if (this.hallTab === 'ALLIES') this.seenAlliesBadge = true;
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

    this.uiRoot.querySelector('#btn-pay-quota')?.addEventListener('click', () => {
      const res = this.sim.payActQuotaPlayer();
      this.showToast(res.msg);
      this.autoSave();
      this.renderCurrentPhase(true);
    });

    this.uiRoot.querySelector('#btn-open-loan')?.addEventListener('click', () => {
      this.showLoanModal = true;
      this.renderTradingHall();
    });

    this.uiRoot.querySelector('#btn-open-pager')?.addEventListener('click', () => {
      this.lastSeenPagerId = n.getLatestPager().id;
      this.showPagerDrawer = true;
      this.renderTradingHall();
    });

    this.uiRoot.querySelector('#btn-open-help')?.addEventListener('click', () => {
      this.showHelpModal = true;
      this.renderTradingHall();
    });

    this.uiRoot.querySelector('#btn-toggle-sfx')?.addEventListener('click', () => {
      this.sfx?.toggleMute();
      this.renderTradingHall();
    });

    this.uiRoot.querySelector('#btn-skip-guide')?.addEventListener('click', () => {
      this.sim.skipOnboarding();
      this.showToast('已跳过新手引导，行情已恢复流动！');
      this.autoSave();
      this.renderTradingHall();
    });

    this.uiRoot.querySelector('#btn-dismiss-feature-intro')?.addEventListener('click', () => {
      this.sim.dismissFeatureIntro();
      this.autoSave();
      this.renderTradingHall();
    });

    this.uiRoot.querySelector('#btn-close-help')?.addEventListener('click', () => {
      this.showHelpModal = false;
      this.renderTradingHall();
    });

    if (this.showLoanModal) this.bindLoanModalEvents();
    if (this.showPagerDrawer) this.bindPagerDrawerEvents();
    if (this.pendingEmptyRaidConfirm) this.bindEmptyRaidModalEvents();

    const body = this.uiRoot.querySelector('#hall-body') as HTMLElement;
    if (this.hallTab === 'MARKET') this.renderMarketDesk(body);
    else if (this.hallTab === 'ALLIES') this.renderAlliesDistrict(body);
    else if (this.hallTab === 'RIVALS') this.renderRivalsAndConspiracy(body);
    else this.renderStatsAndAchievements(body);
  }

  private buildGuideDockHtml(stepNum: number, text: string): string {
    const portrait = this.stage.sprites.getNpcPortraitDataUrl('OLD_MO');
    return `
      <div class="guide-dock">
        <div style="display:flex;align-items:center;gap:10px;min-width:0">
          <img class="guide-dock-avatar" src="${portrait}" alt="断剑老莫" />
          <div style="min-width:0">
            <div style="font-size:11px;font-weight:900;color:#94a3b8">断剑老莫 · 实战引导 ${stepNum} / 4</div>
            <div style="font-size:14px;font-weight:900;color:#fde047;margin-top:2px">${escapeHtml(text)}</div>
          </div>
        </div>
        <button id="btn-skip-guide" class="btn sub" style="padding:6px 10px;font-size:12px;flex-shrink:0">跳过引导</button>
      </div>
    `;
  }

  private buildFeatureIntroModalHtml(): string {
    const intro = this.sim.onboarding.pendingFeatureIntro;
    if (!intro) return '';
    const portrait = this.stage.sprites.getNpcPortraitDataUrl(intro.speakerId);
    return `
      <div class="modal-backdrop interactive">
        <div class="card dialogue-shell" style="width:min(640px,94vw);grid-template-columns:150px minmax(0,1fr)">
          <div style="display:flex;flex-direction:column;align-items:center;gap:6px;text-align:center">
            <img class="portrait-frame" style="max-width:136px" src="${portrait}" alt="${escapeHtml(intro.speakerName)}" />
            <div style="font-size:14px;font-weight:900;color:#fde047">${escapeHtml(intro.speakerName)}</div>
          </div>
          <div style="display:flex;flex-direction:column;justify-content:space-between;gap:10px">
            <div>
              <div style="font-size:17px;font-weight:900;color:#fde047;margin-bottom:6px">${escapeHtml(intro.title)}</div>
              <div style="background:#0f172a;border:1px solid #334155;border-radius:10px;padding:10px 12px;font-size:13.5px;line-height:1.65;color:#f1f5f9">
                「${escapeHtml(intro.line)}」
              </div>
              <div style="display:flex;gap:6px;flex-wrap:wrap;margin-top:10px">
                ${intro.unlockedTags.map((t) => `<span class="badge gold">${escapeHtml(t)}</span>`).join('')}
              </div>
            </div>
            <button id="btn-dismiss-feature-intro" class="btn gold" style="padding:10px 14px;font-size:14px">
              👌 知道了 <span class="keycap">回车</span>
            </button>
          </div>
        </div>
      </div>
    `;
  }

  private buildPagerDrawerHtml(): string {
    const m = this.sim.market;
    const n = this.sim.narrative;
    const tip = m.dailyTip;
    const verifyCost = n.getTipVerifyCost(m.rankTier);
    const recent = n.pagerFeed.slice(0, 6);

    return `
      <div class="modal-backdrop interactive" id="pager-backdrop">
        <div class="card" style="width:min(560px,95vw);border-color:#facc15;display:flex;flex-direction:column;gap:12px;padding:18px">
          <div style="display:flex;justify-content:space-between;align-items:center">
            <span style="font-size:17px;font-weight:900;color:#fde047">📟 加密传呼机</span>
            <button id="btn-close-pager" class="btn sub" style="padding:4px 10px">关闭</button>
          </div>

          <div class="pager-box ${tip?.verified ? (tip.isTrap ? 'trap' : 'verified') : ''}" style="flex-direction:column;align-items:stretch;gap:8px;padding:11px 12px">
            <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;flex-wrap:wrap">
              <span class="badge ${tip?.verified ? (tip.isTrap ? 'down' : 'up') : 'gold'}">
                ${tip?.verified ? (tip.isTrap ? '⚠️ 识破杀猪盘' : '✅ 已验真内幕') : '🔒 今日加密线报'}
              </span>
              ${
                tip && !tip.verified
                  ? `<button id="btn-drawer-verify-tip" class="btn gold" style="padding:5px 10px;font-size:12px">🦉 找克拉拉验真（${verifyCost === 0 ? '免费' : formatCnShort(verifyCost)}）</button>`
                  : ''
              }
            </div>
            <div style="font-size:13px;line-height:1.55;color:#f8fafc">
              ${escapeHtml(tip ? (tip.verified ? tip.trapRevealText : tip.headline) : '今日暂无内幕线报')}
            </div>
          </div>

          <div style="display:flex;flex-direction:column;gap:7px;max-height:260px;overflow-y:auto">
            <div style="font-size:12px;font-weight:900;color:#94a3b8">最近消息动态</div>
            ${recent
              .map(
                (item) => `
                  <div class="pager-feed-item">
                    <span class="badge gold" style="margin-right:6px">${item.avatarIcon} ${escapeHtml(item.sender)} · ${escapeHtml(item.badge)}</span>
                    <span style="color:#e2e8f0">${escapeHtml(item.text)}</span>
                  </div>
                `
              )
              .join('')}
          </div>
        </div>
      </div>
    `;
  }

  private bindPagerDrawerEvents(): void {
    this.uiRoot.querySelector('#btn-close-pager')?.addEventListener('click', () => {
      this.showPagerDrawer = false;
      this.renderTradingHall();
    });
    this.uiRoot.querySelector('#btn-drawer-verify-tip')?.addEventListener('click', () => {
      const res = this.sim.handleDialogueAction('CLARA_VERIFY_TIP');
      if (!res.ok) {
        this.showToast(res.msg);
        return;
      }
      this.sim.phase = 'TRADING_HALL';
      this.sim.narrative.activeDialogue = null;
      this.lastSeenPagerId = this.sim.narrative.getLatestPager().id;
      this.showToast(res.msg);
      this.autoSave();
      this.renderTradingHall();
    });
  }

  private buildHelpModalHtml(): string {
    return `
      <div class="modal-backdrop interactive">
        <div class="card" style="width:min(520px,94vw);border-color:#38bdf8;display:flex;flex-direction:column;gap:12px;padding:18px">
          <div style="display:flex;justify-content:space-between;align-items:center">
            <span style="font-size:17px;font-weight:900;color:#fde047">❓ 三步玩转《做空魔王城》</span>
            <button id="btn-close-help" class="btn sub" style="padding:4px 10px">关闭</button>
          </div>
          <div style="display:grid;gap:9px;background:#0f172a;padding:12px 14px;border-radius:11px;border:1px solid #334155;font-size:13.5px;line-height:1.6">
            <div><b>① 先下注：</b>看好跌就点「📉 买跌」，看好涨就点「📈 买涨」。</div>
            <div><b>② 再进厂：</b>点「⚔️ 进厂砸盘」打跌股价，或「🛡️ 进厂护盘」拉涨股价。</div>
            <div><b>③ 速落袋：</b>打赢首领立刻平仓赚钱，死线日前缴清晋升下一幕！</div>
          </div>
          <div style="display:flex;gap:8px;flex-wrap:wrap;justify-content:center;font-size:12px;color:#cbd5e1;font-weight:800">
            <span><span class="keycap">WASD</span> 移动</span>
            <span><span class="keycap">J</span> 挥砍</span>
            <span><span class="keycap">K</span> 重锤战技</span>
            <span><span class="keycap">空格</span> 翻滚</span>
            <span><span class="keycap">E</span> 换武器</span>
            <span><span class="keycap">Q</span> 战中急平</span>
          </div>
        </div>
      </div>
    `;
  }

  private renderMarketDesk(container: HTMLElement): void {
    const m = this.sim.market;
    const ob = this.sim.onboarding;
    const stage = ob.unlockStage;
    const unlocked = m.getUnlockedStocks();
    const st = m.stocks[this.sim.selectedStockId] ?? unlocked[0];
    const dayPct = m.getDayChangePct(st.id);
    const { upper, lower } = m.getLimitBounds(st.id);
    const isUp = m.isLimitUp(st.id);
    const isDown = m.isLimitDown(st.id);
    const inBubble = m.isInBubbleOverdrive(st.id);
    const news = m.getLatestFlashNews();
    const wStats = this.sim.currentWeaponStats;
    const vs = this.sim.getVictoryStatus();
    const chain = BOSS_CHAIN_REACTIONS[st.id];

    const spotShort = ob.active && ob.step === 'OPEN_SHORT';
    const spotDump = ob.active && ob.step === 'START_RAID';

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
        const bubTag = m.isInBubbleOverdrive(s.id)
          ? '<span class="badge bubble">🫧泡沫</span>'
          : s.haltLockedToday
            ? '<span class="badge info">🔒锁价</span>'
            : m.isLimitUp(s.id)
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
            <div style="display:flex;justify-content:space-between;align-items:center;gap:4px">
              <div style="display:flex;gap:4px;flex-wrap:wrap">${bubTag}${posTag}</div>
              <span data-spct="${s.id}" style="font-size:11.5px;font-weight:800;color:${pct >= 0 ? '#4ade80' : '#f87171'}">${fmtPct(pct)}</span>
            </div>
          </button>
        `;
      })
      .join('');

    const peerFormula = chain.slayPeerImpacts
      .map((p) => {
        const ps = m.stocks[p.stockId];
        return `${ps.icon}${p.pct >= 0 ? '涨' : '跌'}${Math.abs(Math.round(p.pct * 100))}%`;
      })
      .join('  ');

    const ownedScrolls = stage >= 3 ? TACTICAL_SCROLLS.filter((sc) => (m.scrolls[sc.id] ?? 0) > 0) : [];

    const raidButtonsHtml = st.isFinalCompany
      ? `
        <button id="btn-raid-final" class="raid-big-btn final" ${!vs.readyForFinalBoss && !this.sim.endlessMode ? 'disabled' : ''}>
          <div style="font-size:15px;font-weight:900">👑 总攻终局总部：决战【${st.bossName}】</div>
          <div style="font-size:12px;color:#fef3c7">
            ${
              vs.readyForFinalBoss || this.sim.endlessMode
                ? `条件达成（黑幕铁证 ${this.sim.narrative.evidences.size}/4）！杀入总部揭晓结局！`
                : `需净资产达 ${fmtCoins(vs.targetEquity)} 且结清借贷`
            }
          </div>
        </button>
      `
      : this.sim.raidsLeftToday <= 0
        ? `
        <div style="grid-column:1 / -1;display:flex;flex-direction:column;gap:8px">
          <button id="btn-raid-next-day" class="raid-big-btn final" style="background:linear-gradient(135deg,#d97706,#b45309);border-color:#fde047;text-align:center;align-items:center">
            <div style="font-size:15px;font-weight:900;color:#fffbeb">🌙 今日下本已完成 · 点击收盘进入第 ${m.day + 1} 天</div>
            <div style="font-size:12px;color:#fef3c7">恢复明日 2 次下本行动与全新行情</div>
          </button>
        </div>
      `
        : `
        <button id="btn-raid-dump" class="raid-big-btn dump ${spotDump ? 'spotlight-pulse' : ''}">
          <div style="font-size:14.5px;font-weight:900">${spotDump ? '👇 ' : ''}⚔️ 进厂砸盘</div>
          <div style="font-size:11.5px;color:#fecaca">打跌【${st.name}】股价</div>
        </button>
        <button id="btn-raid-pump" class="raid-big-btn pump">
          <div style="font-size:14.5px;font-weight:900">🛡️ 进厂护盘</div>
          <div style="font-size:11.5px;color:#bbf7d0">拉涨【${st.name}】股价</div>
        </button>
      `;

    container.innerHTML = `
      <div class="desk-grid">
        <!-- 左栏：精简挂牌企业 -->
        <div class="card" style="padding:10px">
          <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:8px">
            <b style="font-size:13px">🏛️ 企业（${unlocked.length}家）</b>
            ${stage >= 3 ? '<span style="font-size:10.5px;color:#c084fc;font-weight:800">破板 ±65%</span>' : ''}
          </div>
          <div class="stock-list-panel">${stockItemsHtml}</div>
        </div>

        <!-- 中栏：走势图 + 按阶段展示高阶信息 + 下本入口 -->
        <div class="card chart-panel">
          <div style="display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:6px">
            <div style="display:flex;align-items:center;gap:7px;flex-wrap:wrap">
              <span style="font-size:18px;font-weight:900">${st.icon} ${st.name}</span>
              <span class="badge info">${st.traitLabel}</span>
              <span id="c-limit-badge">
                ${
                  inBubble
                    ? '<span class="badge bubble">🫧 泡沫超载</span>'
                    : isUp
                      ? '<span class="badge up">已涨停</span>'
                      : isDown
                        ? '<span class="badge down">已跌停</span>'
                        : ''
                }
              </span>
            </div>
            <div style="text-align:right">
              <span id="c-price" style="font-size:21px;font-weight:900;color:${dayPct >= 0 ? '#4ade80' : '#f87171'}">${st.price.toFixed(2)} 金币</span>
              <span id="c-pct" style="font-size:13px;font-weight:900;margin-left:6px;color:${dayPct >= 0 ? '#4ade80' : '#f87171'}">${fmtPct(dayPct)}</span>
            </div>
          </div>

          <div style="display:flex;justify-content:space-between;font-size:11.5px;color:#94a3b8;font-weight:700;flex-wrap:wrap;gap:6px">
            <span>昨收 ${st.prevClose.toFixed(2)} · 范围 ${lower.toFixed(2)} ~ ${upper.toFixed(2)}</span>
            <span id="c-wpn-badge" style="color:#fde047">${this.sim.currentWeapon.icon}${this.sim.currentWeapon.name} · ${wStats.statusBadge}</span>
          </div>

          <div class="chart-canvas-wrap" style="height:${stage >= 3 ? 258 : 292}px">
            <canvas id="live-kline-canvas"></canvas>
          </div>

          ${
            stage >= 3
              ? `
                <div style="background:#111927;border:1px solid #334155;border-radius:9px;padding:5px 10px;font-size:11.5px;font-weight:800;color:#cbd5e1;display:flex;justify-content:space-between;align-items:center;gap:6px;flex-wrap:wrap">
                  <span>🔗 斩杀联动：${st.icon}<b style="color:${chain.slaySelfPct >= 0 ? '#4ade80' : '#f87171'}">${chain.slaySelfPct >= 0 ? '涨' : '跌'}${Math.abs(Math.round(chain.slaySelfPct * 100))}%</b>  <b>${peerFormula}</b></span>
                  <span style="color:#f472b6">收封口费反向</span>
                </div>
              `
              : ''
          }

          ${
            ownedScrolls.length > 0
              ? `
                <div style="display:flex;gap:5px;flex-wrap:wrap;align-items:center">
                  <span style="font-size:11px;color:#c084fc;font-weight:900">📜 卷轴：</span>
                  ${ownedScrolls
                    .map(
                      (sc) =>
                        `<button class="lev-chip active" data-use-scroll="${sc.id}" title="${escapeHtml(sc.desc)}">${sc.icon} ${sc.name} (${m.scrolls[sc.id]}张)</button>`
                    )
                    .join('')}
                </div>
              `
              : ''
          }

          <div id="flash-news-box" class="flash-news-bar ${news.tone === 'UP' ? 'up' : news.tone === 'DOWN' ? 'down' : ''}">
            <span class="flash-tag">${news.tone === 'UP' ? '利好' : news.tone === 'DOWN' ? '利空' : '快讯'}</span>
            <span class="flash-text">${escapeHtml(news.headline)}</span>
          </div>

          <div class="raid-action-strip">${raidButtonsHtml}</div>
        </div>

        <!-- 右栏：极简下单与实时持仓 -->
        <div class="card order-panel">
          <div style="font-size:14px;font-weight:900;display:flex;justify-content:space-between;align-items:center">
            <span>💼 下单 · ${st.name}</span>
            <span style="font-size:11px;color:#94a3b8">费率 0.15%</span>
          </div>

          <div>
            <div style="font-size:11.5px;color:#94a3b8;font-weight:800;margin-bottom:5px">杠杆倍数</div>
            <div class="lev-row">
              ${[1, 2, 5, 10, 20, 50]
                .map(
                  (lv) =>
                    `<button class="lev-chip ${lv === 50 ? 'frenzy' : ''} ${this.leverage === lv ? 'active' : ''}" data-lev="${lv}">${lv === 50 ? '🔥 50倍' : `${lv}倍`}</button>`
                )
                .join('')}
            </div>
          </div>

          <div>
            <div style="display:flex;justify-content:space-between;align-items:center;gap:6px;flex-wrap:wrap;margin-bottom:5px">
              <span style="font-size:11.5px;color:#94a3b8;font-weight:800">投入本金</span>
              <div style="display:flex;gap:4px">
                <button class="lev-chip" data-pct="0.25">1/4</button>
                <button class="lev-chip" data-pct="0.5">半仓</button>
                <button class="lev-chip" data-pct="1">满仓</button>
              </div>
            </div>
            <input id="input-margin" class="margin-input ${this.marginValid ? '' : 'invalid'}" type="number" min="${MIN_ORDER_MARGIN}" step="10000" value="${escapeHtml(this.marginRawStr)}" />
          </div>

          <div id="order-risk-preview" class="risk-preview-bar"></div>

          ${
            stage >= 2
              ? `
                <div style="display:flex;gap:10px;flex-wrap:wrap;font-size:11.5px;font-weight:800;color:#cbd5e1">
                  <label style="display:inline-flex;align-items:center;gap:5px;cursor:pointer">
                    <input id="chk-tp" type="checkbox" ${this.enableTakeProfit ? 'checked' : ''} /> 自动止盈(+60%)
                  </label>
                  <label style="display:inline-flex;align-items:center;gap:5px;cursor:pointer">
                    <input id="chk-sl" type="checkbox" ${this.enableStopLoss ? 'checked' : ''} /> 自动止损(-35%)
                  </label>
                </div>
              `
              : ''
          }

          <div style="display:grid;grid-template-columns:1fr 1fr;gap:8px">
            <button id="btn-open-long" class="btn up" style="padding:10px 8px;font-size:13.5px" ${isUp || !this.marginValid ? 'disabled' : ''}>
              📈 买涨<br><span id="btn-open-long-sub" style="font-size:10.5px;font-weight:700;opacity:0.9">${isUp ? '涨停禁买' : '涨了赚'}</span>
            </button>
            <button id="btn-open-short" class="btn down ${spotShort ? 'spotlight-pulse' : ''}" style="padding:10px 8px;font-size:13.5px" ${isDown || !this.marginValid ? 'disabled' : ''}>
              ${spotShort ? '👇 ' : ''}📉 买跌<br><span id="btn-open-short-sub" style="font-size:10.5px;font-weight:700;opacity:0.9">${isDown ? '跌停禁买' : '跌了赚'}</span>
            </button>
          </div>

          <div style="border-top:1px solid #2c384e;padding-top:8px;display:flex;flex-direction:column;gap:6px">
            <div style="display:flex;justify-content:space-between;align-items:center">
              <b id="pos-count-title" style="font-size:12.5px">📊 持仓（${m.positions.length}笔）</b>
              <button id="btn-close-all" class="btn sub" style="padding:4px 9px;font-size:11.5px;display:${m.positions.length > 0 ? 'inline-flex' : 'none'}">一键全平</button>
            </div>
            <div id="pos-list-box" class="pos-list"></div>
          </div>
        </div>
      </div>
    `;

    container.querySelectorAll<HTMLButtonElement>('[data-stock]').forEach((btn) => {
      btn.addEventListener('click', () => {
        this.sim.selectedStockId = btn.dataset.stock as StockId;
        this.renderTradingHall();
      });
    });

    container.querySelectorAll<HTMLButtonElement>('[data-use-scroll]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const sid = btn.dataset.useScroll as ScrollId;
        const res = this.sim.usePlayerScroll(sid, st.id);
        this.showToast(res.msg);
        this.autoSave();
        this.renderCurrentPhase(true);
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
      const tp = stage >= 2 && this.enableTakeProfit ? 0.6 : undefined;
      const sl = stage >= 2 && this.enableStopLoss ? 0.35 : undefined;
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
      btnLongSub.textContent = isUp ? '涨停禁买' : !this.marginValid ? '填有效本金' : '涨了赚';
    }
    if (btnShort && btnShort.disabled !== disableShort) btnShort.disabled = disableShort;
    if (btnShortSub) {
      btnShortSub.textContent = isDown ? '跌停禁买' : !this.marginValid ? '填有效本金' : '跌了赚';
    }
  }

  private updateOrderRiskPreview(): void {
    const box = this.uiRoot.querySelector('#order-risk-preview');
    if (!box) return;
    const m = this.sim.market;
    const maxLossPct = Math.round(this.sim.narrative.getMaxMarginLossRatio() * 100);
    if (!this.marginValid || !Number.isFinite(this.marginInputVal) || this.marginInputVal < MIN_ORDER_MARGIN) {
      box.innerHTML = `<span style="color:#f87171">⚠️ 至少投入 <b>${fmtCoins(MIN_ORDER_MARGIN)}</b></span>`;
      this.syncOrderButtonsDisabled();
      return;
    }
    const margin = Math.floor(this.marginInputVal);
    const notional = margin * this.leverage;
    const fee = m.calcTradeFee(notional);
    const riskTxt =
      this.leverage <= 1
        ? '无爆仓风险'
        : `反向 ${(maxLossPct / this.leverage).toFixed(1)}% 爆仓`;
    box.innerHTML = `规模 <b>${fmtCoins(notional)}</b> · 费 ${fmtCoins(fee)} · ${riskTxt}`;
    this.syncOrderButtonsDisabled();
  }

  private renderPositionsList(): void {
    const box = this.uiRoot.querySelector('#pos-list-box') as HTMLElement | null;
    if (!box) return;
    const m = this.sim.market;
    const maxLoss = this.sim.narrative.getMaxMarginLossRatio();
    const sig = m.positions.map((p) => `${p.id}:${p.margin}:${p.leverage}`).join('|');

    const countEl = this.uiRoot.querySelector('#pos-count-title');
    if (countEl) countEl.textContent = `📊 持仓（${m.positions.length}笔）`;
    const closeAllBtn = this.uiRoot.querySelector('#btn-close-all') as HTMLElement | null;
    if (closeAllBtn) closeAllBtn.style.display = m.positions.length > 0 ? 'inline-flex' : 'none';

    if (m.positions.length === 0) {
      if (box.dataset.posSig !== '') {
        box.dataset.posSig = '';
        box.innerHTML = `<div style="font-size:12px;color:#64748b;text-align:center;padding:12px 4px">${
          this.sim.onboarding.unlockStage === 1
            ? '当前空仓，先买涨或买跌再进厂改股价'
            : '当前空仓，结合传呼线报下单做局'
        }</div>`;
      }
      return;
    }

    if (box.dataset.posSig === sig) {
      for (const pos of m.positions) {
        const st = m.stocks[pos.stockId];
        const pnl = getPositionPnL(pos, st.price);
        const returnPct = pnl / Math.max(1, pos.margin);
        const danger = pos.leverage > 1 && returnPct <= -0.5;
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
        const danger = pos.leverage > 1 && returnPct <= -0.5;
        const liq = m.getLiquidationPrice(pos, maxLoss);
        return `
          <div class="pos-row ${danger ? 'danger' : ''}" data-pos-row="${pos.id}">
            <div style="min-width:0">
              <div>
                <span style="color:${pos.dir === 'LONG' ? '#4ade80' : '#f87171'}">${pos.dir === 'LONG' ? '买涨' : '买跌'}</span>
                ${escapeHtml(st.name)} · ${Math.round(pos.leverage)}倍
                ${danger ? '<span class="badge down" style="margin-left:3px">高危</span>' : ''}
              </div>
              <div style="font-size:11px;color:#94a3b8;margin-top:2px">
                本金 ${formatCnShort(pos.margin)} · 均价 ${pos.entryPrice.toFixed(2)}${liq ? ` · 爆仓 ${liq.toFixed(2)}` : ''}
              </div>
            </div>
            <div style="display:flex;align-items:center;gap:6px;flex-shrink:0">
              <div data-pos-pnl="${pos.id}" style="text-align:right;color:${pnl >= 0 ? '#4ade80' : '#f87171'}">
                <div>${fmtFullSignedCoins(pnl)}</div>
                <div style="font-size:10.5px">${fmtPosPnlSub(pnl, returnPct)}</div>
              </div>
              <button class="btn ${pnl >= 0 ? 'gold' : 'down'}" style="padding:6px 10px;font-size:12px" data-close-pos="${pos.id}">💰 平仓</button>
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
    const n = this.sim.narrative;
    const equity = m.getNetEquity();
    const remQuota = m.getRemainingActQuota();
    const cashEl = this.uiRoot.querySelector('#m-cash');
    const eqEl = this.uiRoot.querySelector('#m-equity');
    const quotaEl = this.uiRoot.querySelector('#m-quota');
    const quotaBtn = this.uiRoot.querySelector('#btn-pay-quota') as HTMLButtonElement | null;
    const loanEl = this.uiRoot.querySelector('#m-loan');
    const clockEl = this.uiRoot.querySelector('#m-clock');
    const heatEl = this.uiRoot.querySelector('#m-heat') as HTMLElement | null;

    if (cashEl) cashEl.textContent = fmtCoins(m.cash);
    if (eqEl) eqEl.textContent = fmtCoins(equity);
    if (quotaEl) quotaEl.textContent = fmtCoins(remQuota);
    if (quotaBtn) {
      quotaBtn.classList.toggle('quota-ready', m.cash >= remQuota);
      quotaBtn.disabled = m.cash <= 0;
    }
    if (loanEl) loanEl.textContent = formatCnShort(m.loanDebt);
    if (clockEl) clockEl.textContent = `走势 ${m.dayTick}/${m.maxDayTicks}`;
    if (heatEl) {
      heatEl.textContent = String(m.cartelHeat);
    }

    const pagerBtn = this.uiRoot.querySelector('#btn-open-pager');
    if (pagerBtn && this.sim.onboarding.unlockStage >= 2) {
      const hasUnread = n.getLatestPager().id !== this.lastSeenPagerId;
      const dot = pagerBtn.querySelector('#pager-red-dot');
      if (hasUnread && !dot) {
        const sp = document.createElement('span');
        sp.id = 'pager-red-dot';
        sp.className = 'red-dot';
        pagerBtn.appendChild(sp);
      } else if (!hasUnread && dot) {
        dot.remove();
      }
    }

    if (this.hallTab !== 'MARKET') return;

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

    const st = m.stocks[this.sim.selectedStockId];
    if (st) {
      const dayPct = m.getDayChangePct(st.id);
      const col = dayPct >= 0 ? '#4ade80' : '#f87171';
      const cp = this.uiRoot.querySelector('#c-price') as HTMLElement | null;
      const cpct = this.uiRoot.querySelector('#c-pct') as HTMLElement | null;
      const clb = this.uiRoot.querySelector('#c-limit-badge') as HTMLElement | null;
      const cwb = this.uiRoot.querySelector('#c-wpn-badge') as HTMLElement | null;
      const inBubble = m.isInBubbleOverdrive(st.id);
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
        clb.innerHTML = inBubble
          ? '<span class="badge bubble">🫧 泡沫超载</span>'
          : isUp
            ? '<span class="badge up">已涨停</span>'
            : isDown
              ? '<span class="badge down">已跌停</span>'
              : '';
      }
      if (cwb) {
        const ws = this.sim.currentWeaponStats;
        cwb.textContent = `${this.sim.currentWeapon.icon}${this.sim.currentWeapon.name} · ${ws.statusBadge}`;
      }
      this.syncOrderButtonsDisabled();
    }

    const news = m.getLatestFlashNews();
    const newsBox = this.uiRoot.querySelector('#flash-news-box');
    if (newsBox) {
      newsBox.className = `flash-news-bar ${news.tone === 'UP' ? 'up' : news.tone === 'DOWN' ? 'down' : ''}`;
      newsBox.innerHTML = `
        <span class="flash-tag">${news.tone === 'UP' ? '利好' : news.tone === 'DOWN' ? '利空' : '快讯'}</span>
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
    const h = Math.max(200, Math.floor(rect.height));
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
    const normalSeal = m.getNormalSealBounds(st.id);
    const maxLoss = this.sim.narrative.getMaxMarginLossRatio();
    const stockPositions = m.positions.filter((p) => p.stockId === st.id);

    let minP = Math.min(...candles.map((c) => c.low), normalSeal.lower * 0.985);
    let maxP = Math.max(...candles.map((c) => c.high), normalSeal.upper * 1.015);
    for (const p of stockPositions) {
      minP = Math.min(minP, p.entryPrice);
      maxP = Math.max(maxP, p.entryPrice);
      const liq = m.getLiquidationPrice(p, maxLoss);
      if (liq !== null) {
        minP = Math.min(minP, liq);
        maxP = Math.max(maxP, liq);
      }
    }
    const padPrice = Math.max(0.25, (maxP - minP) * 0.1);
    minP -= padPrice;
    maxP += padPrice;

    const padL = 12;
    const padR = 76;
    const padT = 14;
    const padB = 16;
    const plotW = w - padL - padR;
    const plotH = h - padT - padB;
    const toY = (price: number): number => padT + ((maxP - price) / Math.max(0.01, maxP - minP)) * plotH;

    // 若已撕开涨跌停进入泡沫超载，绘制紫色高能泡沫背底带！
    const ySealUp = toY(normalSeal.upper);
    const ySealDown = toY(normalSeal.lower);
    if (st.bubbleUnsealedUp && ySealUp > padT) {
      ctx.fillStyle = 'rgba(168, 85, 247, 0.12)';
      ctx.fillRect(padL, padT, plotW, Math.max(0, ySealUp - padT));
    }
    if (st.bubbleUnsealedDown && ySealDown < h - padB) {
      ctx.fillStyle = 'rgba(168, 85, 247, 0.12)';
      ctx.fillRect(padL, ySealDown, plotW, Math.max(0, h - padB - ySealDown));
    }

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
      ctx.fillText(val.toFixed(2), w - padR + 6, y + 4);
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

    drawGuideLine(
      normalSeal.upper,
      st.bubbleUnsealedUp ? 'rgba(232, 121, 249, 0.78)' : 'rgba(74, 222, 128, 0.55)',
      st.bubbleUnsealedUp ? `🫧 破板泡沫线 ${normalSeal.upper.toFixed(2)}` : `涨停封板线 ${normalSeal.upper.toFixed(2)}`
    );
    drawGuideLine(
      normalSeal.lower,
      st.bubbleUnsealedDown ? 'rgba(232, 121, 249, 0.78)' : 'rgba(248, 113, 113, 0.55)',
      st.bubbleUnsealedDown ? `🫧 破板深渊线 ${normalSeal.lower.toFixed(2)}` : `跌停封板线 ${normalSeal.lower.toFixed(2)}`
    );

    const slotW = plotW / Math.max(18, candles.length);
    const bodyW = Math.max(4, Math.min(13, slotW * 0.65));

    candles.forEach((c, idx) => {
      const cx = padL + idx * slotW + slotW * 0.5;
      const isUp = c.close >= c.open;
      const col = c.tag === 'BURST' ? '#e879f9' : isUp ? '#22c55e' : '#ef4444';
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

    for (const p of stockPositions) {
      drawGuideLine(p.entryPrice, '#38bdf8', `${p.dir === 'LONG' ? '买涨' : '买跌'}均价 ${p.entryPrice.toFixed(2)}`);
      const liq = m.getLiquidationPrice(p, maxLoss);
      if (liq !== null) {
        drawGuideLine(liq, '#f43f5e', `强平红线 ${liq.toFixed(2)}`, true);
      }
    }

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
    ctx.fillText(st.price.toFixed(2), w - padR + 5, curY + 4);
  }

  // === 3. 盟友街区（5大盟友立绘对话/专属服务 + 黑市控盘卷轴店 + 诺拉铁匠铺&融券铭刻） ===
  private renderAlliesDistrict(container: HTMLElement): void {
    const m = this.sim.market;
    const n = this.sim.narrative;
    const npcOrder: NpcId[] = ['OLD_MO', 'CLARA', 'LILITH', 'NORA', 'SHADOW'];

    const npcCardsHtml = npcOrder
      .map((id) => {
        const npc = n.npcs[id];
        const portrait = this.stage.sprites.getNpcPortraitDataUrl(id);
        const upCost = n.getNpcUpgradeCost(id);
        return `
          <div class="card" style="display:flex;gap:12px;align-items:center;border-color:#334155">
            <img src="${portrait}" alt="${escapeHtml(npc.name)}" style="width:76px;height:84px;border-radius:10px;border:2px solid #facc15;object-fit:contain;background:#0f172a;flex-shrink:0" />
            <div style="flex:1;min-width:0;display:flex;flex-direction:column;gap:5px">
              <div style="display:flex;justify-content:space-between;align-items:center;gap:6px">
                <b style="font-size:14.5px;color:#fde047">${npc.icon} ${npc.name}</b>
                <span class="badge gold">${npc.level}/${npc.maxLevel}级</span>
              </div>
              <div style="font-size:11.5px;color:#94a3b8">${npc.venue} · ${npc.title}</div>
              <div style="font-size:11.5px;color:#bae6fd">
                ${npc.level < npc.maxLevel ? escapeHtml(n.getNextLevelPreviewText(id, npc.level + 1)) : '✨ 已解锁最高宗师羁绊特权！'}
              </div>
              <div style="display:flex;gap:6px;flex-wrap:wrap;margin-top:2px">
                <button class="btn gold" style="padding:5px 10px;font-size:12px" data-talk-npc="${id}">
                  💬 交谈${npc.level < npc.maxLevel ? ` / 升羁绊(${formatCnShort(upCost)})` : ''}
                </button>
                ${
                  id === 'CLARA'
                    ? `<button class="btn sub" style="padding:5px 9px;font-size:11.5px" id="btn-ally-clara-quest" ${
                        (this.sim.activePaparazzi && this.sim.activePaparazzi.status === 'PENDING') || m.cash < this.sim.claraQuestCost
                          ? 'disabled'
                          : ''
                      }>📸 抓拍对赌(${formatCnShort(this.sim.claraQuestCost)})</button>`
                    : ''
                }
              </div>
            </div>
          </div>
        `;
      })
      .join('');

    const scrollCardsHtml = TACTICAL_SCROLLS.map((sc) => {
      const cost = n.getScrollShopCost(sc.id, m.rankTier);
      const owned = m.scrolls[sc.id] ?? 0;
      return `
        <div class="card" style="background:#111726;padding:10px 12px;display:flex;flex-direction:column;justify-content:space-between;gap:8px">
          <div>
            <div style="display:flex;justify-content:space-between;align-items:center">
              <b style="font-size:13.5px;color:#e879f9">${sc.icon} ${sc.name}</b>
              <span class="badge info">库存 ${owned}</span>
            </div>
            <div style="font-size:11.5px;color:#cbd5e1;margin-top:4px;line-height:1.45">${sc.desc}</div>
          </div>
          <button class="btn sub" style="width:100%;border-color:#a855f7;color:#f3e8ff" data-buy-scroll="${sc.id}" ${m.cash < cost ? 'disabled' : ''}>
            采购 1 张（${fmtCoins(cost)}）
          </button>
        </div>
      `;
    }).join('');

    const discount = n.getWeaponUpgradeDiscountMult();
    const weaponsHtml = this.sim.weapons
      .map((w) => {
        const def = getWeaponDef(w.kind);
        const active = w.kind === this.sim.activeWeaponKind;
        const unlockCost = Math.round(def.unlockCost * discount);
        const upCost = getWeaponUpgradeCost(w.level, discount);
        const dmgNow = Math.round(w.baseDamage * (1 + (w.level - 1) * 0.32) * n.getNoraBaseDmgBonusMult());
        return `
          <div class="card" style="display:flex;flex-direction:column;justify-content:space-between;gap:8px;border-color:${active ? '#facc15' : '#303d52'}">
            <div>
              <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:4px">
                <span style="font-size:15.5px;font-weight:900">${w.icon} ${w.name}</span>
                <span class="badge ${w.unlocked ? 'gold' : 'info'}">${w.unlocked ? `${w.level}级${active ? '·装备中' : ''}` : '未锻造'}</span>
              </div>
              <div style="font-size:11.5px;color:#cbd5e1;margin-bottom:6px">${def.shortDesc}</div>
              <div style="background:#0f172a;padding:7px 9px;border-radius:8px;font-size:11.5px;line-height:1.5">
                <div>基础攻击：<b style="color:#fde047">${dmgNow}</b> ${w.shortEngraved ? '<span class="badge bubble">🔄融券空头版</span>' : ''}</div>
                <div style="color:#facc15;margin-top:2px">✨ ${def.awakenedDesc}</div>
              </div>
            </div>
            <div style="display:flex;gap:6px;flex-wrap:wrap">
              ${
                !w.unlocked
                  ? `<button class="btn gold" style="flex:1" data-buy-wpn="${w.kind}" ${m.cash < unlockCost ? 'disabled' : ''}>锻造解锁 (${fmtCoins(unlockCost)})</button>`
                  : `
                    <button class="btn ${active ? 'sub' : 'up'}" style="flex:1" data-buy-wpn="${w.kind}" ${active ? 'disabled' : ''}>${active ? '装备中' : '装备'}</button>
                    <button class="btn gold" style="flex:1" data-up-wpn="${w.kind}" ${w.level >= MAX_WEAPON_LEVEL || m.cash < upCost ? 'disabled' : ''}>
                      ${w.level >= MAX_WEAPON_LEVEL ? '满级' : `升${w.level + 1}级 (${formatCnShort(upCost)})`}
                    </button>
                    <button class="lev-chip ${w.shortEngraved ? 'active' : ''}" data-engrave-wpn="${w.kind}" title="切换融券逆向铭刻：目标股越跌越强，跌停无仓也触发觉醒！">
                      🔄 ${w.shortEngraved ? '已融券铭刻' : '融券铭刻'}
                    </button>
                  `
              }
            </div>
          </div>
        `;
      })
      .join('');

    container.innerHTML = `
      <div style="display:flex;flex-direction:column;gap:12px">
        <!-- 五大盟友驻场区 -->
        <div>
          <div style="font-size:14px;font-weight:900;color:#fde047;margin-bottom:7px">🤝 五大驻场盟友（点击「交谈」触发剧情、验真内幕、降警戒度与升级永久外挂）</div>
          <div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(310px,1fr));gap:9px">${npcCardsHtml}</div>
        </div>

        <!-- 暗巷刺客·影 黑市商战卷轴铺（阶段 3 解锁） -->
        ${
          this.sim.onboarding.unlockStage >= 3
            ? `
              <div class="card" style="border-color:#7e22ce">
                <div style="font-size:14px;font-weight:900;color:#e879f9;margin-bottom:8px">🌑 黑鸦暗巷 · 商战控盘卷轴（可在实盘或午休安全屋拍出）</div>
                <div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(220px,1fr));gap:8px">${scrollCardsHtml}</div>
              </div>
            `
            : `
              <div class="card" style="border-color:#334155;padding:10px 14px;font-size:12.5px;color:#94a3b8">
                🌑 <b>黑鸦暗巷卷轴铺：</b>第 3 天或晋升第 2 幕后，刺客「影」将开放黑市控盘卷轴采购。
              </div>
            `
        }

        <!-- 诺拉铁匠铺与莉莉丝融券铭刻台 -->
        <div>
          <div style="display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;margin-bottom:7px">
            <span style="font-size:14px;font-weight:900;color:#fb923c">🔨 诺拉草根铁匠铺 · 莉莉丝融券铭刻</span>
            ${
              m.hasRetailTearsRelic
                ? '<span class="badge bubble">💧 已持有遗物《散户的眼泪：全武器伤害永久 +25%》</span>'
                : '<span style="font-size:12px;color:#94a3b8">助濒危·老王铁铺涨破 10 金币摘帽可免费获赠《草根传家打刀》！</span>'
            }
          </div>
          <div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(240px,1fr));gap:9px">${weaponsHtml}</div>
        </div>
      </div>
    `;

    container.querySelectorAll<HTMLButtonElement>('[data-talk-npc]').forEach((btn) => {
      btn.addEventListener('click', () => {
        this.sim.openNpcTalk(btn.dataset.talkNpc as NpcId);
        this.renderCurrentPhase(true);
      });
    });

    container.querySelector('#btn-ally-clara-quest')?.addEventListener('click', () => {
      const res = this.sim.acceptClaraQuest(this.sim.selectedStockId);
      this.showToast(res.msg);
      this.autoSave();
      this.renderTradingHall();
    });

    container.querySelectorAll<HTMLButtonElement>('[data-buy-scroll]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const res = this.sim.buyTacticalScroll(btn.dataset.buyScroll as ScrollId);
        this.showToast(res.msg);
        this.autoSave();
        this.renderTradingHall();
      });
    });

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

    container.querySelectorAll<HTMLButtonElement>('[data-engrave-wpn]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const res = this.sim.toggleWeaponShortEngrave(btn.dataset.engraveWpn as WeaponKind);
        this.showToast(res.msg);
        this.autoSave();
        this.renderTradingHall();
      });
    });
  }

  // === 4. 龙虎榜宿敌底牌 & 百年养寇黑幕铁证墙 ===
  private renderRivalsAndConspiracy(container: HTMLElement): void {
    const m = this.sim.market;
    const n = this.sim.narrative;

    const evHtml = EVIDENCE_CATALOG.map((ev) => {
      const has = n.evidences.has(ev.id);
      return `
        <div class="card" style="background:#0f172a;border-color:${has ? '#facc15' : '#334155'};opacity:${has ? '1' : '0.72'}">
          <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:4px">
            <b style="font-size:13px;color:${has ? '#fde047' : '#94a3b8'}">${ev.icon} ${ev.title}</b>
            <span class="badge ${has ? 'up' : 'info'}">${has ? '已掌握铁证' : '未获取'}</span>
          </div>
          <div style="font-size:11.5px;color:#cbd5e1;line-height:1.5">
            ${has ? ev.summary : `🔍 线索提示：${ev.sourceHint}`}
          </div>
        </div>
      `;
    }).join('');

    const sortedRivals = [...n.rivals].sort((a, b) => a.rank - b.rank);
    const rivalsHtml = sortedRivals
      .map((r) => {
        const st = m.stocks[r.favStockId];
        return `
          <div class="card" style="background:#111827;padding:10px 12px;border-color:${r.liquidatedToday ? '#ef4444' : r.capeColor}">
            <div style="display:flex;justify-content:space-between;align-items:center;gap:6px">
              <div>
                <span class="badge gold">#${r.rank}</span>
                <b style="font-size:13.5px;margin-left:4px">${r.icon} ${r.name}</b>
              </div>
              ${
                r.liquidatedToday
                  ? '<span class="badge down">💥 今日爆仓心梗住院</span>'
                  : `<span style="font-weight:900;font-size:13px;color:${r.todayReturnPct >= 0 ? '#4ade80' : '#f87171'}">${fmtPct(r.todayReturnPct)}</span>`
              }
            </div>
            <div style="font-size:11.5px;color:#94a3b8;margin-top:4px">
              底牌重仓：<b style="color:#f8fafc">${st.icon}${st.name} · ${r.dir === 'LONG' ? '买涨' : '买跌'} ${r.leverage}倍</b>
              ${r.defeatedCount > 0 ? ` · 已被你击败 ${r.defeatedCount} 次` : ''}
            </div>
            <div style="font-size:11.5px;color:#fde68a;margin-top:5px;background:#0b111d;padding:5px 8px;border-radius:7px">
              「${escapeHtml(r.todayReturnPct >= 0 ? r.tauntUp : r.tauntDown)}」
            </div>
          </div>
        `;
      })
      .join('');

    container.innerHTML = `
      <div style="display:flex;flex-direction:column;gap:12px">
        <div class="card" style="border-color:#facc15">
          <div style="display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:8px;margin-bottom:8px">
            <b style="font-size:15px;color:#fde047">🕵️ 《百年屠龙产业链》四大黑幕铁证档案（${n.evidences.size} / 4）</b>
            <span style="font-size:12px;color:#cbd5e1">
              收受封口黑钱次数：<b style="color:${n.collusionCount > 0 ? '#f472b6' : '#4ade80'}">${n.collusionCount} 次</b>
              · 真结局需集齐 4 铁证 + 老莫/克拉拉 3 级 + 斩杀玛门
            </span>
          </div>
          <div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(260px,1fr));gap:9px">${evHtml}</div>
        </div>

        <div class="card">
          <div style="font-size:15px;font-weight:900;color:#7dd3fc;margin-bottom:8px">
            🐉 每日收盘龙虎榜 · 8 大明星游资实时底牌（砸跌他们重仓股可将其打爆仓，警戒度高时他们会进本截杀你！）
          </div>
          <div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(265px,1fr));gap:9px">${rivalsHtml}</div>
        </div>
      </div>
    `;
  }

  // === 5. 战绩与毒舌成就 ===
  private renderStatsAndAchievements(container: HTMLElement): void {
    const s = this.sim.market.stats;
    const winRate = s.closedTrades > 0 ? Math.round((s.winTrades / s.closedTrades) * 100) : 0;
    const allAch = this.sim.achievements.getAll();

    container.innerHTML = `
      <div class="card" style="margin-bottom:10px">
        <div style="font-size:15px;font-weight:900;margin-bottom:10px">📊 复仇操盘生涯战绩</div>
        <div class="stats-ribbon">
          <div><span>平仓总次数</span><b>${s.closedTrades} 次</b></div>
          <div><span>盈利胜率</span><b style="color:#4ade80">${winRate}%</b></div>
          <div><span>累计已实现盈亏</span><b style="color:${s.totalRealizedPnL >= 0 ? '#4ade80' : '#f87171'}">${formatDualPnL(s.totalRealizedPnL)}</b></div>
          <div><span>单笔最高暴利</span><b style="color:#fde047">${formatDualPnL(s.bestTradePnL)}</b></div>
          <div><span>撕裂泡沫次数</span><b style="color:#e879f9">${s.bubblesTriggered} 次</b></div>
          <div><span>击溃截杀宿敌</span><b style="color:#f87171">${s.rivalsDefeated} 人次</b></div>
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

  private buildLoanModalHtml(): string {
    const m = this.sim.market;
    const bonusMult = this.sim.narrative.getLoanLimitBonusMult();
    const limit = m.getLoanLimit(bonusMult);
    const remain = Math.floor(m.getRemainingLoanQuota(bonusMult));
    const nextInterest = m.getNextDayInterest();
    const ratePct = +(m.loanDailyRate * 100).toFixed(1);
    const bQuarter = remain >= MIN_ORDER_MARGIN ? Math.max(MIN_ORDER_MARGIN, Math.floor(remain * 0.25)) : 0;
    const bHalf = remain >= MIN_ORDER_MARGIN ? Math.max(MIN_ORDER_MARGIN, Math.floor(remain * 0.5)) : 0;
    const repayHalf = Math.max(1, Math.ceil(m.loanDebt * 0.5));
    return `
      <div class="modal-backdrop interactive" id="loan-backdrop">
        <div class="card" style="width:min(490px,94vw);border-color:#f59e0b;display:flex;flex-direction:column;gap:12px;padding:18px">
          <div style="display:flex;justify-content:space-between;align-items:center">
            <span style="font-size:17px;font-weight:900;color:#fde047">💎 莉莉丝地下金库周转贷</span>
            <button id="btn-close-loan" class="btn sub" style="padding:4px 10px">关闭</button>
          </div>
          <div style="background:#0f172a;padding:12px;border-radius:11px;border:1px solid #334155;font-size:13px;line-height:1.7">
            <div>当前欠款：<b style="color:${m.loanDebt > 0 ? '#f87171' : '#4ade80'}">${fmtCoins(m.loanDebt)}</b> / 授信上限 <b>${fmtCoins(limit)}</b></div>
            <div>剩余可借额度：<b style="color:#fde047">${remain > 0 ? fmtCoins(remain) : '0 金币（额度已满）'}</b></div>
            <div>每日收盘利率：<b>${ratePct}%</b>（明日利息 <b>${fmtCoins(nextInterest)}</b>，提升莉莉丝羁绊可降息扩额）</div>
          </div>
          <div>
            <div style="font-size:12px;color:#94a3b8;font-weight:800;margin-bottom:6px">快速借入</div>
            <div style="display:grid;grid-template-columns:repeat(3,1fr);gap:8px">
              <button class="btn gold" data-borrow="${bQuarter}" ${remain < MIN_ORDER_MARGIN ? 'disabled' : ''}>借 1/4 (${remain >= MIN_ORDER_MARGIN ? formatCnShort(bQuarter) : '0'})</button>
              <button class="btn gold" data-borrow="${bHalf}" ${remain < MIN_ORDER_MARGIN ? 'disabled' : ''}>借一半 (${remain >= MIN_ORDER_MARGIN ? formatCnShort(bHalf) : '0'})</button>
              <button class="btn gold" data-borrow="${remain}" ${remain < MIN_ORDER_MARGIN ? 'disabled' : ''}>借满 (${remain >= MIN_ORDER_MARGIN ? formatCnShort(remain) : '0'})</button>
            </div>
          </div>
          <div>
            <div style="font-size:12px;color:#94a3b8;font-weight:800;margin-bottom:6px">快速归还（可用现金 ${fmtCoins(m.cash)}）</div>
            <div style="display:grid;grid-template-columns:1fr 1fr;gap:8px">
              <button class="btn up" data-repay="${repayHalf}" ${m.loanDebt <= 0 || m.cash <= 0 ? 'disabled' : ''}>还一半欠款</button>
              <button class="btn up" data-repay="${m.loanDebt}" ${m.loanDebt <= 0 || m.cash <= 0 ? 'disabled' : ''}>全部结清</button>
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

  private buildEmptyRaidModalHtml(): string {
    const req = this.pendingEmptyRaidConfirm;
    if (!req) return '';
    const m = this.sim.market;
    const st = m.stocks[req.stockId];
    const dir = req.intent === 'DUMP' ? 'SHORT' : 'LONG';
    const dirText = dir === 'SHORT' ? '买跌（做空）' : '买涨（做多）';
    const safeMax = m.getMaxSafeMargin(this.leverage);
    const quickMargin = Math.min(Math.max(MIN_ORDER_MARGIN, Math.round(this.marginInputVal || 50_000)), safeMax);
    const limitBlocked = (dir === 'LONG' && m.isLimitUp(st.id)) || (dir === 'SHORT' && m.isLimitDown(st.id));
    const canQuickOpen = quickMargin >= MIN_ORDER_MARGIN && !limitBlocked;

    return `
      <div class="modal-backdrop interactive">
        <div class="card" style="width:min(510px,94vw);border-color:#f59e0b;display:flex;flex-direction:column;gap:12px;padding:18px;text-align:center">
          <div style="font-size:18px;font-weight:900;color:#fde047">💡 提醒：你还没建仓【${st.icon} ${st.name}】</div>
          <div style="font-size:13px;color:#cbd5e1;line-height:1.65">
            空仓进厂虽然也能在<b>午休安全屋</b>临时开单或拿黑钱封口费，但现在提前挂上杠杆仓位，早盘砸设施就能直接吃肉哦！
          </div>
          <button id="btn-empty-quick-open" class="btn ${dir === 'SHORT' ? 'down' : 'up'}" style="padding:12px;font-size:14px" ${!canQuickOpen ? 'disabled' : ''}>
            ${
              canQuickOpen
                ? `⚡ 一键投入 ${fmtCoins(quickMargin)}（${this.leverage}倍杠杆）${dirText}并立刻进厂！`
                : limitBlocked
                  ? `该股当前封板无法新开${dirText}（可空仓进本撕开泡沫）`
                  : '可用现金不足以一键建仓'
            }
          </button>
          <div style="display:grid;grid-template-columns:1fr 1fr;gap:8px">
            <button id="btn-empty-cancel" class="btn sub" style="padding:10px">回大厅调仓</button>
            <button id="btn-empty-force" class="btn gold" style="padding:10px">空仓直接进本（午休再买）</button>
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
      const quickMargin = Math.min(Math.max(MIN_ORDER_MARGIN, Math.round(this.marginInputVal || 50_000)), safeMax);
      const tp = this.enableTakeProfit ? 0.6 : undefined;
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

  // === 6. 战斗实时 HUD（含熔断子弹时间横幅、红温连击槽、Q键一键平仓） ===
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
    const inBulletTime = this.sim.circuitBreakerTimer > 0;
    const isRedline = ws.mutationTier === 'REDLINE_BERSERK';

    let posSummary = '当前未持有该股仓位';
    let hasDangerPos = false;
    const stockPositions = m.positions.filter((p) => p.stockId === st.id);
    if (stockPositions.length > 0) {
      const totalPnl = stockPositions.reduce((acc, p) => acc + getPositionPnL(p, st.price), 0);
      posSummary = `本股浮盈亏：${formatDualPnL(totalPnl)}`;
      hasDangerPos = stockPositions.some(
        (p) => p.leverage > 1 && getPositionPnL(p, st.price) / Math.max(1, p.margin) <= -0.5
      );
    }

    const vignetteClass = inBulletTime
      ? 'bullet-time'
      : hasDangerPos || isRedline
        ? 'danger'
        : ws.isLimitFrenzy
          ? 'frenzy'
          : '';

    const waveTitle =
      this.sim.raidWave === 1
        ? '早盘第 1 波：厂区攻防战'
        : this.sim.raidWave === 3
          ? `⚔️ 宿敌突袭：${bossDisplayName}`
          : `午盘决战：${bossDisplayName}`;

    this.uiRoot.innerHTML = `
      ${vignetteClass ? `<div class="combat-vignette ${vignetteClass}"></div>` : ''}
      <div style="position:fixed;top:12px;left:14px;right:14px;display:flex;justify-content:space-between;align-items:flex-start;gap:12px;pointer-events:none">
        <!-- 左上：血盾与三阶形态武器面板 -->
        <div class="hud-box ${ws.isLimitFrenzy ? 'gold-glow' : isRedline ? 'flash-down' : ''}" style="width:288px">
          <div style="display:flex;justify-content:space-between;align-items:center;font-size:12.5px;font-weight:900;margin-bottom:4px">
            <span>❤️ 血量 ${Math.ceil(this.sim.hero.hp)}/${this.sim.hero.maxHp}</span>
            <span style="color:#7dd3fc">🛡️ 护盾 ${Math.ceil(this.sim.hero.shield)}/${this.sim.hero.maxShield}</span>
          </div>
          <div class="bar-track" style="margin-bottom:4px"><div class="bar-fill" style="width:${hpPct}%;background:#ef4444"></div></div>
          <div class="bar-track" style="height:6px;margin-bottom:7px"><div class="bar-fill" style="width:${shPct}%;background:#38bdf8"></div></div>
          <div style="display:flex;justify-content:space-between;align-items:center;gap:6px">
            <div style="font-size:12.5px;font-weight:900;color:#fde047">${w.icon} ${w.name}（攻击 ${ws.finalDamage}）</div>
            ${
              this.sfx
                ? `<button id="btn-combat-sfx" class="lev-chip interactive" style="padding:2px 7px;font-size:11px">${this.sfx.isMuted() ? '🔇' : '🔊'}</button>`
                : ''
            }
          </div>
          <div style="font-size:11.5px;color:${isRedline ? '#fca5a5' : '#fde68a'};font-weight:800;margin-top:2px">${ws.statusBadge}</div>
          ${
            isRedline
              ? `<div style="font-size:11px;color:#f87171;font-weight:900;margin-top:3px">
                   🩸 绝境撬板连击：${this.sim.redlineCombo} / ${this.sim.narrative.getRedlineComboRequired()} 刀（满槽强推盘面 4.5%！）
                 </div>`
              : ''
          }
          <div style="font-size:11px;color:#94a3b8;margin-top:4px">
            K 重锤：${this.sim.hero.skillCd > 0 ? `${this.sim.hero.skillCd.toFixed(1)}秒` : '就绪'} · 翻滚 ${this.sim.hero.dashCharges}/2 · E 换武器 · Q 急平
          </div>
        </div>

        <!-- 右上：实时股价 + 迷你K线 + 一键平仓保命钮 -->
        <div class="hud-box ${
          this.combatStockFlashTimer > 0
            ? this.combatStockFlashDir === 'DOWN'
              ? 'flash-down'
              : 'flash-up'
            : ''
        }" style="width:284px;text-align:right">
          <div style="display:flex;justify-content:space-between;align-items:baseline;gap:6px">
            <span style="font-size:13px;font-weight:900">${st.icon} ${st.name} ${m.isInBubbleOverdrive(st.id) ? '🫧' : ''}</span>
            <span style="font-size:16.5px;font-weight:900;color:${dayPct >= 0 ? '#4ade80' : '#f87171'}">
              ${st.price.toFixed(2)} <span style="font-size:12px">${fmtPct(dayPct)}</span>
            </span>
          </div>
          <div class="mini-kline-wrap">
            <canvas id="combat-mini-kline"></canvas>
          </div>
          <div style="display:flex;justify-content:space-between;align-items:center;gap:6px;margin-top:5px">
            <span style="font-size:11px;font-weight:800;color:#fde047">${posSummary}</span>
            ${
              m.positions.length > 0
                ? `<button id="btn-combat-qclose" class="lev-chip active interactive" style="padding:2px 7px;font-size:10.5px">Q 全平落袋</button>`
                : ''
            }
          </div>
        </div>
      </div>

      ${
        this.sim.firstPropCausalTimer > 0 && this.sim.firstPropCausalText
          ? `<div class="causal-pop-banner">${escapeHtml(this.sim.firstPropCausalText)}</div>`
          : inBulletTime
            ? `<div style="position:fixed;top:98px;left:50%;transform:translateX(-50%);pointer-events:none;background:rgba(12,18,32,0.92);border:2px solid #38bdf8;border-radius:999px;padding:6px 18px;font-size:13.5px;font-weight:900;color:#7dd3fc;box-shadow:0 0 22px rgba(56,189,248,0.5)">
                 ⏱️ 大盘熔断·全局子弹时间！（剩余 ${this.sim.circuitBreakerTimer.toFixed(1)} 秒）
               </div>`
            : this.sim.onboarding.active && this.sim.onboarding.step === 'FIRST_COMBAT' && this.sim.raidWave === 1 && !this.sim.onboarding.firstPropSmashed && this.raidBannerTimer <= 0
              ? `<div style="position:fixed;top:96px;left:50%;transform:translateX(-50%);pointer-events:none;background:rgba(15,23,42,0.92);border:2px solid #facc15;border-radius:999px;padding:6px 16px;font-size:13px;font-weight:900;color:#fde047;box-shadow:0 6px 20px rgba(0,0,0,0.45)">
                   🎯 挥剑砸碎红圈里的设施，观察右上角【${escapeHtml(st.name)}】股价下跌！
                 </div>`
              : ''
      }

      <!-- 底部居中：首战可视键位引导 + 首领血条与金盾倒计时 -->
      <div style="position:fixed;bottom:14px;left:50%;transform:translateX(-50%);width:min(520px,92vw);display:flex;flex-direction:column;gap:7px;align-items:center;pointer-events:none">
        ${(() => {
          const ob = this.sim.onboarding;
          const sk = ob.seenKeys;
          const showKeyGuide = ob.active && ob.step === 'FIRST_COMBAT' && !(sk.move && sk.attack && sk.skill && sk.dash);
          if (!showKeyGuide) return '';
          return `
            <div class="combat-key-guide" id="combat-key-guide">
              <span class="combat-key-pill ${sk.move ? 'done' : ''}"><span class="keycap">WASD</span> 移动${sk.move ? ' ✓' : ''}</span>
              <span class="combat-key-pill ${sk.attack ? 'done' : ''}"><span class="keycap">J</span> 挥砍${sk.attack ? ' ✓' : ''}</span>
              <span class="combat-key-pill ${sk.skill ? 'done' : ''}"><span class="keycap">K</span> 重锤${sk.skill ? ' ✓' : ''}</span>
              <span class="combat-key-pill ${sk.dash ? 'done' : ''}"><span class="keycap">空格</span> 翻滚${sk.dash ? ' ✓' : ''}</span>
            </div>
          `;
        })()}
        ${
          q && q.status === 'PENDING'
            ? `<div class="hud-box" style="padding:5px 12px;border-color:#f59e0b;font-size:12px;font-weight:900;color:#fde047">
                 📸 克拉拉赌约：${escapeHtml(q.title)}${q.activeTimer ? `（剩 ${Math.max(0, q.timer).toFixed(1)}秒）` : ''}
               </div>`
            : ''
        }
        <div class="hud-box" style="width:100%;text-align:center;padding:8px 14px">
          <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;font-size:12.5px;font-weight:900;color:${this.sim.raidIntent === 'DUMP' ? '#f87171' : '#4ade80'}">
            <span>${waveTitle}</span>
            <span>${this.sim.raidIntent === 'DUMP' ? '⚔️ 砸盘做空' : '🛡️ 护盘做多'}</span>
          </div>
          ${
            boss
              ? `
                <div style="margin-top:6px">
                  <div style="display:flex;justify-content:space-between;font-size:11.5px;font-weight:900;margin-bottom:3px">
                    <span>${escapeHtml(bossDisplayName)}</span>
                    <span>${Math.max(0, Math.ceil(boss.hp))} / ${boss.maxHp}</span>
                  </div>
                  <div class="bar-track"><div class="bar-fill" style="width:${Math.max(0, (boss.hp / boss.maxHp) * 100)}%;background:${isShortHunter ? '#a855f7' : '#f97316'}"></div></div>
                </div>
                ${
                  boss.goldShieldHp && boss.goldShieldHp > 0
                    ? `
                      <div style="margin-top:6px">
                        <div style="display:flex;justify-content:space-between;font-size:11.5px;font-weight:900;color:#fde047;margin-bottom:3px">
                          <span>🛡️ 大股东护盘金盾（限时 ${(boss.goldShieldTimer ?? 0).toFixed(1)}秒 击碎触发熔断闪崩！）</span>
                          <span>${Math.ceil(boss.goldShieldHp)}</span>
                        </div>
                        <div class="bar-track"><div class="bar-fill" style="width:${(boss.goldShieldHp / (boss.goldShieldMax ?? 1)) * 100}%;background:#facc15"></div></div>
                      </div>
                    `
                    : ''
                }
              `
              : `<div style="font-size:11.5px;color:#cbd5e1;margin-top:3px">剩余目标：${this.sim.enemies.length} 个敌人 · WASD 移动 · J 挥砍 · K 重锤 · 空格 翻滚</div>`
          }
        </div>
      </div>

      ${
        this.raidBannerTimer > 0
          ? `
            <div class="raid-entry-banner ${this.sim.raidIntent === 'DUMP' ? 'dump' : 'pump'}" style="opacity:${Math.min(1, this.raidBannerTimer / 0.35)}">
              <div style="font-size:19px;font-weight:900;color:#fde047">
                ${
                  this.sim.raidWave === 3
                    ? `⚔️ 冤家路窄！${escapeHtml(bossDisplayName)} 破门截杀！`
                    : `${this.sim.raidIntent === 'DUMP' ? '💥 杀入' : '🛡️ 进驻'}【${st.icon} ${st.name} · ${getCompanyVenueName(st.sector, st.isFinalCompany)}】`
                }
              </div>
              <div style="font-size:13px;font-weight:800;color:#e2e8f0;margin-top:4px">
                ${
                  this.sim.raidWave === 3
                    ? '击溃护盘宿敌爆取私房钱，并拿回《偶像勇者做局暗账》！'
                    : this.sim.raidIntent === 'DUMP'
                      ? '砸毁设施与护盘金盾，撕裂跌停冲入狂暴泡沫！'
                      : '保卫商车击退空头，撕裂涨停冲入狂暴泡沫！'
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

    this.uiRoot.querySelector('#btn-combat-qclose')?.addEventListener('click', (e) => {
      e.stopPropagation();
      const notices = this.sim.closeAllPlayerPositions();
      if (notices[0]) this.showToast(`⚡ 紧急平仓：${notices[0].text}`);
      this.autoSave();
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
    const w = 248;
    const h = 58;
    canvas.width = w * dpr;
    canvas.height = h * dpr;

    const ctx = canvas.getContext('2d')!;
    ctx.scale(dpr, dpr);
    ctx.fillStyle = '#0b1019';
    ctx.fillRect(0, 0, w, h);

    const candles = st.candles.slice(-20);
    let minP = Math.min(...candles.map((c) => c.low), st.price);
    let maxP = Math.max(...candles.map((c) => c.high), st.price);
    const minSpan = st.prevClose * 0.024;
    if (maxP - minP < minSpan) {
      const mid = (maxP + minP) / 2;
      minP = mid - minSpan / 2;
      maxP = mid + minSpan / 2;
    }
    const pad = Math.max(0.1, (maxP - minP) * 0.14);
    minP -= pad;
    maxP += pad;

    const toY = (price: number): number => 5 + ((maxP - price) / Math.max(0.01, maxP - minP)) * (h - 10);

    const prevY = toY(st.prevClose);
    ctx.strokeStyle = 'rgba(148, 163, 184, 0.3)';
    ctx.lineWidth = 1;
    ctx.setLineDash([3, 3]);
    ctx.beginPath();
    ctx.moveTo(4, prevY);
    ctx.lineTo(w - 4, prevY);
    ctx.stroke();
    ctx.setLineDash([]);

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

  // === 7. 早盘清场：16张金融邪道神卡三选一 ===
  private renderRaidBoonPick(): void {
    this.uiRoot.innerHTML = `
      <div class="overlay-screen">
        <div class="boon-shell">
          <div style="font-size:22px;font-weight:900;color:#fde047;margin-bottom:4px">✨ 早盘告捷！挑选 1 张【金融动作邪道神卡】</div>
          <div style="font-size:13px;color:#94a3b8;margin-bottom:14px">选完将进入【11:30 午休安全屋】休整备战（按键 1 / 2 / 3）</div>
          <div class="boon-grid">
            ${this.currentBoons
              .map(
                (b, i) => `
                  <button class="choice-card" data-boon="${b.id}" style="text-align:center;align-items:center;padding:18px 14px">
                    <div style="width:100%;display:flex;justify-content:space-between;align-items:center">
                      <span class="badge bubble">${b.tag}</span>
                      <span class="keycap">${i + 1}</span>
                    </div>
                    <div style="font-size:34px;margin:4px 0">${b.icon}</div>
                    <div style="font-size:16px;font-weight:900;color:#fde047">${b.title}</div>
                    <div style="font-size:12.5px;color:#e2e8f0;line-height:1.5">${b.desc}</div>
                  </button>
                `
              )
              .join('')}
          </div>
          <div style="margin-top:14px">
            <button id="btn-reroll-boon" class="btn sub" ${this.sim.boonRerollsLeft <= 0 || this.sim.market.cash < this.sim.boonRerollCost ? 'disabled' : ''}>
              🎲 花 ${fmtCoins(this.sim.boonRerollCost)} 换一批邪道卡（剩 ${this.sim.boonRerollsLeft} 次）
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

  // === 7.5 新增核心高潮：11:30–13:00 午间休市篝火安全屋（停盘看底牌 + 埋伏关联股 + 拍卷轴 + 宿敌截杀预警） ===
  private renderNoonSafeHouse(): void {
    const m = this.sim.market;
    const st = m.stocks[this.sim.raidStockId];
    const chain = BOSS_CHAIN_REACTIONS[st.id];
    const rival = this.sim.pendingAmbushRival;
    const activeBoonList = Array.from(this.sim.activeBoons)
      .map((id) => RAID_BOON_POOL.find((b) => b.id === id))
      .filter(Boolean);

    const quickMargin = Math.min(
      Math.max(MIN_ORDER_MARGIN, Math.floor(m.cash * 0.4)),
      m.getMaxSafeMargin(10)
    );

    const stage = this.sim.onboarding.unlockStage;
    const comboTargets: Array<{ stockId: StockId; dir: 'LONG' | 'SHORT'; why: string }> = [
      {
        stockId: st.id,
        dir: chain.slaySelfPct >= 0 ? 'LONG' : 'SHORT',
        why: `斩杀后本股 ${chain.slaySelfPct >= 0 ? '+' : ''}${Math.round(chain.slaySelfPct * 100)}%`
      }
    ];
    if (stage >= 3) {
      for (const p of chain.slayPeerImpacts) {
        if (m.stocks[p.stockId]?.unlocked && !m.stocks[p.stockId]?.stDelisted) {
          comboTargets.push({
            stockId: p.stockId,
            dir: p.pct >= 0 ? 'LONG' : 'SHORT',
            why: `联动 ${p.pct >= 0 ? '+' : ''}${Math.round(p.pct * 100)}%`
          });
        }
      }
    }
    const ownedScrolls = stage >= 3 ? TACTICAL_SCROLLS.filter((sc) => (m.scrolls[sc.id] ?? 0) > 0) : [];

    this.uiRoot.innerHTML = `
      <div class="overlay-screen">
        <div class="card" style="margin:auto 0;width:min(820px,96vw);border-color:#facc15;padding:20px;display:flex;flex-direction:column;gap:12px">
          <div style="display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:8px">
            <div>
              <div style="font-size:22px;font-weight:900;color:#fde047">⛺ 11:30 午间休市 · 首领门前篝火安全屋</div>
              <div style="font-size:12.5px;color:#94a3b8">盘面已停盘静止，血盾已恢复（❤️ ${this.sim.hero.hp}/${this.sim.hero.maxHp} · 🛡️ ${this.sim.hero.shield}/${this.sim.hero.maxShield}）</div>
            </div>
            <span class="badge gold">可用现金 ${fmtCoins(m.cash)}</span>
          </div>

          ${
            rival
              ? `
                <div style="background:rgba(127,29,29,0.35);border:2px solid #ef4444;border-radius:12px;padding:10px 14px;display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:8px">
                  <div>
                    <div style="font-size:14px;font-weight:900;color:#fca5a5">⚠️ 门外杀气锁定：龙虎榜 #${rival.rank}【${rival.icon} ${rival.name}】正堵门截杀你！</div>
                    <div style="font-size:12px;color:#fde68a;margin-top:2px">${escapeHtml(rival.ambushLine)}</div>
                  </div>
                  <span class="badge ${this.sim.narrative.hasShadowAmbushPrestrike() ? 'bubble' : 'down'}">
                    ${this.sim.narrative.hasShadowAmbushPrestrike() ? '🌑 影将在开战瞬间替你先斩他 35% 血！' : '击败可降 45 点警戒并爆暗账铁证！'}
                  </span>
                </div>
              `
              : ''
          }

          <!-- 门缝侦察首领剧本 -->
          <div style="background:#0f172a;border:1.5px solid #334155;border-radius:12px;padding:12px 14px;font-size:13px;line-height:1.65">
            <div style="font-weight:900;color:#7dd3fc;margin-bottom:4px">🔭 门缝侦察：【${this.sim.getActiveBossDisplayName()}】午盘剧本</div>
            <div>⚔️ <b>真刀斩杀曝光：</b>【${st.name}】跳空 <b style="color:${chain.slaySelfPct >= 0 ? '#4ade80' : '#f87171'}">${chain.slaySelfPct >= 0 ? '+' : ''}${Math.round(chain.slaySelfPct * 100)}%</b>${stage >= 3 ? `，联动 ${chain.slayPeerImpacts.map((p) => `<b>${m.stocks[p.stockId].name}${p.pct >= 0 ? '+' : ''}${Math.round(p.pct * 100)}%</b>`).join('、')}` : ''}</div>
            <div>💰 <b>收封口费养寇：</b>立拿免税黑钱 <b style="color:#fde047">+${fmtCoins(chain.bribeBaseGold)}</b>，【${st.name}】反向波动 <b>${chain.bribeSelfPct >= 0 ? '+' : ''}${Math.round(chain.bribeSelfPct * 100)}%</b></div>
          </div>

          <!-- 午休停盘快捷加仓 -->
          <div style="background:#111827;border:1px solid #2b384e;border-radius:12px;padding:12px;display:flex;flex-direction:column;gap:8px">
            <div style="display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:6px">
              <b style="font-size:13px;color:#fde047">💼 午休闪电加仓（10倍杠杆快捷建仓）</b>
              ${
                m.positions.length > 0
                  ? `<button id="btn-noon-close-all" class="lev-chip">平掉现有 ${m.positions.length} 笔持仓</button>`
                  : '<span style="font-size:11.5px;color:#94a3b8">当前空仓</span>'
              }
            </div>
            <div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(210px,1fr));gap:8px">
              ${comboTargets
                .map((ct) => {
                  const s = m.stocks[ct.stockId];
                  const blocked = (ct.dir === 'LONG' && m.isLimitUp(s.id)) || (ct.dir === 'SHORT' && m.isLimitDown(s.id));
                  const canBuy = quickMargin >= MIN_ORDER_MARGIN && !blocked;
                  return `
                    <button class="choice-card" data-noon-stock="${s.id}" data-noon-dir="${ct.dir}" ${!canBuy ? 'disabled' : ''} style="padding:9px 11px">
                      <div style="font-size:13px;font-weight:900;color:${ct.dir === 'LONG' ? '#4ade80' : '#f87171'}">
                        ${ct.dir === 'LONG' ? '📈 10倍买涨' : '📉 10倍买跌'} ${s.icon}${s.name}
                      </div>
                      <div style="font-size:11px;color:#cbd5e1">${ct.why} · 投 ${canBuy ? fmtCoins(quickMargin) : '现金不足/封板'}</div>
                    </button>
                  `;
                })
                .join('')}
            </div>

            ${
              ownedScrolls.length > 0
                ? `
                  <div style="display:flex;gap:6px;flex-wrap:wrap;margin-top:2px">
                    ${ownedScrolls
                      .map(
                        (sc) =>
                          `<button class="lev-chip active" data-noon-scroll="${sc.id}">${sc.icon} 拍${sc.name} (${m.scrolls[sc.id]}张)</button>`
                      )
                      .join('')}
                  </div>
                `
                : ''
            }
          </div>

          ${
            activeBoonList.length > 0
              ? `<div style="font-size:12px;color:#c084fc;font-weight:800">✨ 已装备邪道神卡：${activeBoonList.map((b) => `${b!.icon}${b!.title}`).join('、')}</div>`
              : ''
          }

          <button id="btn-noon-go" class="btn up" style="padding:14px;font-size:16px">
            🔔 敲响 13:00 午盘开市钟 · 推门决战！ <span class="keycap">回车</span>
          </button>
        </div>
      </div>
    `;

    this.uiRoot.querySelector('#btn-noon-close-all')?.addEventListener('click', () => {
      const notices = this.sim.closeAllPlayerPositions();
      if (notices[0]) this.showToast(notices[0].text);
      this.autoSave();
      this.renderNoonSafeHouse();
    });

    this.uiRoot.querySelectorAll<HTMLButtonElement>('[data-noon-stock]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const sid = btn.dataset.noonStock as StockId;
        const dir = btn.dataset.noonDir as 'LONG' | 'SHORT';
        const res = this.sim.openPlayerPosition(sid, dir, quickMargin, 10);
        this.showToast(res.msg);
        this.autoSave();
        this.renderNoonSafeHouse();
      });
    });

    this.uiRoot.querySelectorAll<HTMLButtonElement>('[data-noon-scroll]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const res = this.sim.usePlayerScroll(btn.dataset.noonScroll as ScrollId, st.id);
        this.showToast(res.msg);
        this.autoSave();
        this.renderNoonSafeHouse();
      });
    });

    this.uiRoot.querySelector('#btn-noon-go')?.addEventListener('click', () => {
      this.sim.proceedFromNoonHub();
      this.renderCurrentPhase(true);
    });
  }

  // === 8. 残血老板鼻青脸肿跪地塞黑钱 vs 真刀斩杀爆黑料抉择 ===
  private renderRaidBossChoice(): void {
    const m = this.sim.market;
    const st = m.stocks[this.sim.raidStockId];
    const cat = m.getCatalogItem(st.id);
    const rule = BOSS_CHAIN_REACTIONS[st.id];
    const doubleMult = this.sim.activeBoons.has('b_bribe_double') ? 2 : 1;
    const bounty = getRaidBountyByTier(m.rankTier) * doubleMult;
    const bribeGold = rule.bribeBaseGold * doubleMult;
    const portrait = this.stage.sprites.getNpcPortraitDataUrl(st.isFinalCompany ? 'CHAIRMAN' : 'BOSS_PLEAD');

    const peerSlayTxt = rule.slayPeerImpacts
      .map((p) => `${m.stocks[p.stockId].name} ${p.pct >= 0 ? '+' : ''}${Math.round(p.pct * 100)}%`)
      .join('、');

    this.uiRoot.innerHTML = `
      <div class="overlay-screen">
        <div class="card dialogue-shell" style="border-color:#facc15">
          <div style="display:flex;flex-direction:column;align-items:center;gap:8px;text-align:center">
            <img class="portrait-frame" src="${portrait}" alt="${escapeHtml(st.bossName)}" />
            <div style="font-size:16px;font-weight:900;color:#fca5a5">${escapeHtml(st.bossName)}</div>
            <span class="badge down">${st.isFinalCompany ? '终局命运抉择' : '鼻青脸肿跪地求饶'}</span>
          </div>

          <div style="display:flex;flex-direction:column;justify-content:space-between;gap:12px">
            <div style="background:#0f172a;border:1.5px solid #7f1d1d;border-radius:12px;padding:14px;font-size:14px;line-height:1.68;color:#fde68a">
              「${escapeHtml(cat.bossPleadLine)}」
            </div>

            <div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(240px,1fr));gap:10px">
              <button id="btn-choice-slay" class="choice-card" style="border-color:#ef4444;background:linear-gradient(160deg,#2a1215,#111827)">
                <div style="display:flex;justify-content:space-between;align-items:center">
                  <b style="font-size:15px;color:#fca5a5">⚔️ ${st.isFinalCompany ? '拒绝招安·一剑劈碎王座' : '真刀斩杀 · 曝光假账'}</b>
                  <span class="keycap">1</span>
                </div>
                <div style="font-size:12.5px;color:#f8fafc">
                  【${st.name}】立刻跳空 <b>${rule.slaySelfPct >= 0 ? '+' : ''}${Math.round(rule.slaySelfPct * 100)}%（破板！）</b>
                  ${this.sim.onboarding.unlockStage >= 3 ? `<br>联动：<b>${peerSlayTxt}</b>` : ''}
                </div>
                <div style="font-size:11.5px;color:#fde047">
                  ${cat.evidenceDrop && !this.sim.narrative.evidences.has(cat.evidenceDrop) ? '📜 必掉《黑幕铁证》 · ' : ''}补贴 +${fmtCoins(bounty)}${this.sim.onboarding.unlockStage >= 3 ? ' · 警戒 +20' : ''}
                </div>
              </button>

              <button id="btn-choice-bribe" class="choice-card" style="border-color:#22c55e;background:linear-gradient(160deg,#0f2a1d,#111827)">
                <div style="display:flex;justify-content:space-between;align-items:center">
                  <b style="font-size:15px;color:#86efac">💰 ${st.isFinalCompany ? '签下契约·登基新任魔王' : '收封口费 · 放水养寇'}</b>
                  <span class="keycap">2</span>
                </div>
                <div style="font-size:12.5px;color:#f8fafc">
                  当场收黑钱 <b style="color:#fde047">+${fmtCoins(bribeGold)}</b>！<br>
                  【${st.name}】反向波动 <b>${rule.bribeSelfPct >= 0 ? '+' : ''}${Math.round(rule.bribeSelfPct * 100)}%</b>
                </div>
                <div style="font-size:11.5px;color:#f472b6">
                  ${this.sim.onboarding.unlockStage >= 3 ? '财阀警戒 -12 · ' : ''}记入 1 次养寇污点（影响草根结局）
                </div>
              </button>
            </div>
          </div>
        </div>
      </div>
    `;

    this.uiRoot.querySelector('#btn-choice-slay')?.addEventListener('click', () => {
      this.sim.resolveRaidBossChoice('SLAY_EXPOSURE');
      this.autoSave();
      this.renderCurrentPhase(true);
    });
    this.uiRoot.querySelector('#btn-choice-bribe')?.addEventListener('click', () => {
      this.sim.resolveRaidBossChoice('TAKE_BRIBE');
      this.autoSave();
      this.renderCurrentPhase(true);
    });
  }

  // === 8.2 战果收割卡（含产业链关联股收益战报与一键全平） ===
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
    const allOpenPnl = m.positions.reduce((acc, p) => acc + getPositionPnL(p, m.stocks[p.stockId].price), 0);
    const spotHarvest = this.sim.onboarding.active && this.sim.onboarding.step === 'HARVEST_CLOSE';

    this.uiRoot.innerHTML = `
      <div class="overlay-screen" style="${spotHarvest ? 'padding-bottom:84px' : ''}">
        <div class="card" style="margin:auto 0;width:min(640px,95vw);padding:20px;text-align:center;border-color:#facc15;box-shadow:0 0 36px rgba(250,204,21,0.28);display:flex;flex-direction:column;gap:11px">
          <div style="font-size:24px;font-weight:900;color:#fde047">
            ${r.isBubbleOverdrive ? '🫧 撕裂封板！狂暴泡沫大收割！' : '🎉 下本做局大捷！'}
          </div>
          <div style="font-size:13px;color:#e2e8f0;line-height:1.55">
            你在【${r.stockIcon} ${r.stockName}】选择<b>${r.action === 'SLAY_EXPOSURE' ? '真刀斩杀爆黑料' : '收下黑钱放水养寇'}</b>！
            ${
              r.linkedImpacts.length > 0 && this.sim.onboarding.unlockStage >= 3
                ? `<br><span style="color:#7dd3fc">🔗 产业链连环冲击：${r.linkedImpacts.map((li) => `${li.stockIcon}${li.stockName} ${li.deltaPct >= 0 ? '+' : ''}${Math.round(li.deltaPct * 100)}%`).join(' · ')}</span>`
                : ''
            }
          </div>

          ${
            r.evidenceDropped
              ? `<div style="background:rgba(250,204,21,0.16);border:1.5px solid #facc15;border-radius:10px;padding:7px 12px;font-size:12.5px;font-weight:900;color:#fde047">
                   📜 重大收获：成功夺取一份《百年养寇黑幕铁证》（当前已集齐 ${this.sim.narrative.evidences.size}/4）！
                 </div>`
              : ''
          }

          <div class="stats-ribbon">
            <div><span>进本前股价</span><b>${r.startPrice.toFixed(2)}</b></div>
            <div><span>当前最新价</span><b style="color:${movePct >= 0 ? '#4ade80' : '#f87171'}">${r.endPrice.toFixed(2)} (${fmtPct(movePct)})</b></div>
            <div><span>现金奖励合计</span><b style="color:#fde047">+${fmtCoins(r.bounty + r.bribeGold)}</b></div>
            <div><span>全部持仓总浮盈</span><b style="color:${allOpenPnl >= 0 ? '#4ade80' : '#f87171'}">${fmtSignedCoins(allOpenPnl)}</b></div>
          </div>

          ${buildLedgerHtml(r.ledger, m.cash)}

          ${
            hasPos
              ? `
                <div style="background:#0f172a;border:2px solid ${totalPnl >= 0 ? '#22c55e' : '#ef4444'};border-radius:12px;padding:11px 14px">
                  <div style="font-size:19px;font-weight:900;color:${totalPnl >= 0 ? '#4ade80' : '#f87171'}">
                    【${r.stockName}】仓位赚亏：${formatDualPnL(totalPnl)}
                  </div>
                  ${
                    totalPnl > 0
                      ? `<div style="font-size:12px;font-weight:900;color:#fde047;margin-top:4px">
                           ${estBonus > 0 ? `🔥 ${r.isBubbleOverdrive ? '泡沫超载 +25%' : '封板 +15%'} 红利激活：此刻落袋免手续费并多奖 ${fmtCoins(estBonus)}！` : '✨ 此刻平仓免收手续费！'}
                         </div>`
                      : ''
                  }
                </div>
                <div style="display:grid;grid-template-columns:1.25fr 1fr;gap:9px">
                  <button id="btn-harvest-close" class="btn ${totalPnl >= 0 ? 'up' : 'gold'} ${spotHarvest ? 'spotlight-pulse' : ''}" style="padding:12px;font-size:14px">
                    ${spotHarvest ? '👇 ' : ''}💰 立刻平仓落袋（${fmtSignedCoins(estTotalClose)}） <span class="keycap">1</span>
                  </button>
                  <button id="btn-harvest-keep" class="btn sub" style="padding:12px;font-size:13px">
                    🫧 留仓继续观察 / 回大厅 <span class="keycap">2</span>
                  </button>
                </div>
              `
              : `
                <button id="btn-harvest-keep" class="btn gold ${spotHarvest ? 'spotlight-pulse' : ''}" style="padding:12px;font-size:15px">
                  📈 返回大厅 <span class="keycap">1</span>
                </button>
              `
          }
        </div>
      </div>
      ${
        spotHarvest
          ? this.buildGuideDockHtml(4, hasPos ? '股价跌穿了！点绿色「立刻平仓落袋」收走暴利！' : '干得漂亮！点按钮返回大厅继续赚死线款！')
          : ''
      }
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
    this.uiRoot.querySelector('#btn-skip-guide')?.addEventListener('click', () => {
      this.sim.skipOnboarding();
      this.autoSave();
      this.renderRaidHarvestModal();
    });
  }

  // === 8.5 担架撤离 ===
  private renderRaidDefeatModal(): void {
    const r = this.sim.lastRaidDefeat;
    if (!r) {
      this.sim.confirmRaidDefeatReturn();
      this.renderCurrentPhase(true);
      return;
    }
    const movePct = (r.endPrice - r.startPrice) / Math.max(0.01, r.startPrice);
    const m = this.sim.market;

    this.uiRoot.innerHTML = `
      <div class="overlay-screen">
        <div class="card" style="margin:auto 0;width:min(580px,95vw);padding:20px;text-align:center;border-color:#ef4444;display:flex;flex-direction:column;gap:12px">
          <div style="font-size:24px;font-weight:900;color:#f87171">🚑 行动受挫 · 担架抬回大厅</div>
          <div style="font-size:13px;color:#cbd5e1;line-height:1.6">
            你在挑战【${escapeHtml(r.bossName)}】时力竭倒下，地精急救队将你抬出厂区并收取了医药费。
          </div>

          <div class="stats-ribbon">
            <div><span>进本前股价</span><b>${r.startPrice.toFixed(2)}</b></div>
            <div><span>当前最新价</span><b style="color:${movePct >= 0 ? '#4ade80' : '#f87171'}">${r.endPrice.toFixed(2)} (${fmtPct(movePct)})</b></div>
            <div><span>急救医药费</span><b style="color:#f87171">-${fmtCoins(r.medicalFee)}</b></div>
          </div>

          ${buildLedgerHtml(r.ledger, m.cash)}

          <div style="display:grid;grid-template-columns:${this.sim.onboarding.unlockStage >= 2 ? '1fr 1fr' : '1fr'};gap:10px">
            <button id="btn-defeat-hall" class="btn gold" style="padding:11px;font-size:14px">📈 返回实盘大厅 <span class="keycap">1</span></button>
            ${
              this.sim.onboarding.unlockStage >= 2
                ? '<button id="btn-defeat-shop" class="btn sub" style="padding:11px;font-size:14px">🔨 去找诺拉强化武器 <span class="keycap">2</span></button>'
                : ''
            }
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
      this.hallTab = 'ALLIES';
      this.sim.confirmRaidDefeatReturn();
      this.autoSave();
      this.renderCurrentPhase(true);
    });
  }

  // === 9. 强平抢救三选一弹窗 ===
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
    const remainLoan = Math.floor(m.getRemainingLoanQuota(this.sim.narrative.getLoanLimitBonusMult()));
    const canBorrow = remainLoan >= mc.suggestedTopUp;
    const residual = Math.max(0, Math.round(mc.margin - mc.loss));

    this.uiRoot.innerHTML = `
      <div class="overlay-screen">
        <div class="card margin-call-shell">
          <div style="display:flex;justify-content:space-between;align-items:center">
            <span style="font-size:18px;font-weight:900;color:#f87171">🚨 触及爆仓强平红线，紧急停秒抢救！</span>
            <span class="badge down">${queueCount > 1 ? `待处理 1 / ${queueCount}` : '按 1 / 2 / 3'}</span>
          </div>

          <div class="mc-info-box">
            <div style="display:flex;justify-content:space-between;font-size:14px;font-weight:900">
              <span>${mc.dir === 'LONG' ? '📈 买涨' : '📉 买跌'} ${escapeHtml(mc.stockName)}（${Math.round(mc.leverage)}倍）</span>
              <span style="color:#f87171">浮亏 -${fmtCoins(mc.loss)}</span>
            </div>
            <div style="font-size:12px;color:#94a3b8;margin-top:5px">
              触发价 ${mc.triggerPrice.toFixed(2)} · 投入本金 ${fmtCoins(mc.margin)} · 可用现金 ${fmtCoins(m.cash)}
            </div>
          </div>

          <button id="btn-mc-cash" class="choice-card" ${!canCash ? 'disabled' : ''}>
            <div style="display:flex;justify-content:space-between;align-items:center">
              <b style="color:#4ade80">💵 现金追加保证金（+${fmtCoins(mc.suggestedTopUp)}）</b>
              <span class="keycap">1</span>
            </div>
            <div style="font-size:12px;color:#cbd5e1">${canCash ? '立刻降低实际杠杆并拉远爆仓线！' : `可用现金不足（需 ${fmtCoins(mc.suggestedTopUp)}）`}</div>
          </button>

          <button id="btn-mc-borrow" class="choice-card" ${!canBorrow ? 'disabled' : ''}>
            <div style="display:flex;justify-content:space-between;align-items:center">
              <b style="color:#fde047">💎 向莉莉丝紧急借贷补仓（+${fmtCoins(mc.suggestedTopUp)}）</b>
              <span class="keycap">2</span>
            </div>
            <div style="font-size:12px;color:#cbd5e1">
              ${canBorrow ? `动用地下金库授信硬扛等反转（剩余可借 ${fmtCoins(remainLoan)}）` : `剩余授信额度不足（仅剩 ${fmtCoins(remainLoan)}）`}
            </div>
          </button>

          <button id="btn-mc-liq" class="choice-card" style="border-color:#991b1b">
            <div style="display:flex;justify-content:space-between;align-items:center">
              <b style="color:#fca5a5">🪦 认栽割肉（退回火种残值约 ${fmtCoins(residual)}）</b>
              <span class="keycap">3</span>
            </div>
            <div style="font-size:12px;color:#cbd5e1">保留剩余本金留得青山在，绝不倒欠穿仓债</div>
          </button>
        </div>
      </div>
    `;

    this.uiRoot.querySelector('#btn-mc-cash')?.addEventListener('click', () => this.tryResolveMargin(mc.posId, 'ADD_CASH'));
    this.uiRoot.querySelector('#btn-mc-borrow')?.addEventListener('click', () => this.tryResolveMargin(mc.posId, 'BORROW'));
    this.uiRoot.querySelector('#btn-mc-liq')?.addEventListener('click', () => this.tryResolveMargin(mc.posId, 'LIQUIDATE'));
  }

  // === 10. 收盘与催债死线审判页 ===
  private renderDaySummary(): void {
    const m = this.sim.market;
    const equity = m.getNetEquity();
    const actCfg = m.getActConfig();
    const remQuota = m.getRemainingActQuota();
    const isDeadlineToday = m.day >= actCfg.deadlineDay && m.rankTier < 5 && remQuota > 0;
    const portrait = this.stage.sprites.getNpcPortraitDataUrl('LILITH');

    this.uiRoot.innerHTML = `
      <div class="overlay-screen">
        <div class="card" style="margin:auto 0;width:min(640px,95vw);padding:22px;text-align:center;border-color:${isDeadlineToday ? '#ef4444' : '#38bdf8'};display:flex;flex-direction:column;gap:14px">
          <div style="font-size:24px;font-weight:900;color:${isDeadlineToday ? '#fca5a5' : '#7dd3fc'}">
            🔔 第 ${m.day} 天收盘敲钟 ${isDeadlineToday ? '· 莉莉丝上门催债日！' : ''}
          </div>

          ${
            isDeadlineToday
              ? `
                <div style="display:flex;gap:12px;align-items:center;text-align:left;background:rgba(127,29,29,0.28);border:1.5px solid #ef4444;border-radius:12px;padding:12px">
                  <img src="${portrait}" alt="莉莉丝" style="width:72px;height:80px;border-radius:10px;border:2px solid #facc15;object-fit:contain;background:#0f172a" />
                  <div style="font-size:13px;line-height:1.6;color:#fde68a">
                    <b>莉莉丝：</b>「死线钟声响了哦~ 本幕还需上缴 <b style="color:#f87171">${fmtCoins(remQuota)}</b>！点击下方结算将自动从现金（不足时自动平仓凑钱）扣缴过关！」
                  </div>
                </div>
              `
              : `<div style="font-size:13px;color:#fde68a">当前章节：<b>${actCfg.title}</b> · 距离第 ${actCfg.deadlineDay} 天催债死线还剩 <b>${Math.max(0, actCfg.deadlineDay - m.day)}</b> 天（待缴 ${fmtCoins(remQuota)}）</div>`
          }

          <div class="stats-ribbon">
            <div><span>可用现金</span><b style="color:#fde047">${fmtCoins(m.cash)}</b></div>
            <div><span>当前净资产</span><b style="color:#4ade80">${fmtCoins(equity)}</b></div>
            <div><span>小金库欠款</span><b style="color:${m.loanDebt > 0 ? '#f87171' : '#4ade80'}">${fmtCoins(m.loanDebt)}</b></div>
            <div><span>黑幕铁证</span><b style="color:#fde047">${this.sim.narrative.evidences.size} / 4</b></div>
          </div>

          <button id="btn-next-day" class="btn ${isDeadlineToday ? 'down' : 'gold'}" style="padding:13px;font-size:15px">
            ${isDeadlineToday ? `⚖️ 接受死线扣款核验并开启第 ${m.day + 1} 天` : `☀️ 开启第 ${m.day + 1} 天（刷新行情与 2 次下本）`}
          </button>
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

  // === 11. 三大终局胜利演出 ===
  private renderVictory(): void {
    const m = this.sim.market;
    const rep =
      this.sim.lastEndingReport ??
      this.sim.narrative.evaluateEnding(m, this.sim.narrative.collusionCount > 0 ? 'TAKE_BRIBE' : 'SLAY_EXPOSURE');

    this.uiRoot.innerHTML = `
      <div class="overlay-screen">
        <div class="card" style="margin:auto 0;width:min(680px,95vw);padding:26px;text-align:center;border-color:#facc15;box-shadow:0 0 48px rgba(250,204,21,0.32);display:flex;flex-direction:column;gap:14px">
          <div style="font-size:28px;font-weight:900;color:#fde047">👑 ${escapeHtml(rep.title)}</div>
          <div style="font-size:14px;font-weight:800;color:#7dd3fc">${escapeHtml(rep.subtitle)}</div>

          <div style="background:#0f172a;border:1.5px solid #334155;border-radius:12px;padding:15px 18px;text-align:left;font-size:13.5px;line-height:1.75;color:#f1f5f9;display:flex;flex-direction:column;gap:10px">
            ${rep.epilogue.map((p) => `<p>${escapeHtml(p)}</p>`).join('')}
          </div>

          <div class="stats-ribbon">
            <div><span>通关天数</span><b>第 ${m.day} 天</b></div>
            <div><span>最终净资产</span><b style="color:#fde047">${fmtCoins(m.getNetEquity())}</b></div>
            <div><span>掌握黑幕铁证</span><b>${this.sim.narrative.evidences.size} / 4</b></div>
            <div><span>养寇黑钱次数</span><b>${this.sim.narrative.collusionCount} 次</b></div>
          </div>

          <div style="display:grid;grid-template-columns:1fr 1fr;gap:10px">
            <button id="btn-endless" class="btn gold" style="padding:12px;font-size:14.5px">♾️ 继续无尽操盘模式</button>
            <button id="btn-new-run" class="btn up" style="padding:12px;font-size:14.5px">🔄 开启新周目挑战其他结局</button>
          </div>
        </div>
      </div>
    `;

    this.uiRoot.querySelector('#btn-endless')?.addEventListener('click', () => {
      this.sim.continueEndlessMode();
      this.autoSave();
      this.renderCurrentPhase(true);
    });
    this.uiRoot.querySelector('#btn-new-run')?.addEventListener('click', () => {
      this.resetFreshGame(false);
    });
  }

  // === 12. 天台破产/死线违约清算 ===
  private renderGameOver(): void {
    const m = this.sim.market;
    const s = m.stats;
    this.uiRoot.innerHTML = `
      <div class="overlay-screen">
        <div class="card" style="margin:auto 0;width:min(580px,95vw);padding:24px;text-align:center;border-color:#ef4444;display:flex;flex-direction:column;gap:14px">
          <div style="font-size:28px;font-weight:900;color:#f87171">🌧️ 天台清算 · 复仇未竟</div>
          <div style="font-size:13.5px;color:#fde68a;line-height:1.65">${escapeHtml(this.sim.lastGameOverReason)}</div>
          <div class="stats-ribbon">
            <div><span>存活天数</span><b>${m.day} 天</b></div>
            <div><span>所处章节</span><b>第 ${m.rankTier} 幕</b></div>
            <div><span>单笔最高盈利</span><b style="color:#4ade80">${formatDualPnL(s.bestTradePnL)}</b></div>
            <div><span>爆仓次数</span><b style="color:#f87171">${s.liquidations} 次</b></div>
          </div>
          <button id="btn-restart" class="btn gold" style="padding:13px;font-size:15px">🔥 重回天台 · 东山再起！</button>
        </div>
      </div>
    `;

    this.uiRoot.querySelector('#btn-restart')?.addEventListener('click', () => {
      this.resetFreshGame(true);
    });
  }
}
