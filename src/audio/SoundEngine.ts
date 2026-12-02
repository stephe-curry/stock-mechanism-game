import { SfxEvent } from '../core/types';

const MUTE_STORAGE_KEY = 'short_demon_castle_sfx_muted';

/**
 * 零外部依赖 Web Audio 合成音效引擎（《小丑牌》式盈利音阶递进 + 动作打击/警报）
 */
export class SoundEngine {
  private ctx: AudioContext | null = null;
  private muted = false;
  private lastPlayedAt = new Map<string, number>();

  constructor() {
    try {
      this.muted = localStorage.getItem(MUTE_STORAGE_KEY) === '1';
    } catch {
      this.muted = false;
    }
  }

  public isMuted(): boolean {
    return this.muted;
  }

  public toggleMute(): boolean {
    this.muted = !this.muted;
    try {
      localStorage.setItem(MUTE_STORAGE_KEY, this.muted ? '1' : '0');
    } catch {
      // 忽略存储受限环境
    }
    if (!this.muted) {
      this.unlock();
      this.play({ kind: 'ORDER_OPEN' });
    }
    return this.muted;
  }

  public unlock(): void {
    if (this.muted || typeof window === 'undefined') return;
    const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return;
    if (!this.ctx) {
      try {
        this.ctx = new AudioCtx();
      } catch {
        this.ctx = null;
        return;
      }
    }
    if (this.ctx.state === 'suspended') {
      void this.ctx.resume().catch(() => undefined);
    }
  }

  private throttle(key: string, minGapMs: number): boolean {
    const now = performance.now();
    const prev = this.lastPlayedAt.get(key) ?? 0;
    if (now - prev < minGapMs) return true;
    this.lastPlayedAt.set(key, now);
    return false;
  }

  private tone(
    freq: number,
    endFreq: number,
    duration: number,
    type: OscillatorType,
    gainVal: number,
    delay = 0
  ): void {
    if (!this.ctx || this.ctx.state !== 'running') return;
    const t0 = this.ctx.currentTime + delay;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(Math.max(40, freq), t0);
    if (endFreq !== freq) {
      osc.frequency.exponentialRampToValueAtTime(Math.max(40, endFreq), t0 + duration);
    }
    gain.gain.setValueAtTime(0.0001, t0);
    gain.gain.linearRampToValueAtTime(gainVal, t0 + Math.min(0.015, duration * 0.2));
    gain.gain.exponentialRampToValueAtTime(0.0001, t0 + duration);
    osc.connect(gain);
    gain.connect(this.ctx.destination);
    osc.start(t0);
    osc.stop(t0 + duration + 0.02);
  }

  public play(ev: SfxEvent): void {
    if (this.muted) return;
    if (!this.ctx) this.unlock();
    if (!this.ctx || this.ctx.state !== 'running') return;

    const inten = Math.max(0, Math.min(1, ev.intensity ?? 0.5));

    switch (ev.kind) {
      case 'ORDER_OPEN':
        this.tone(520, 740, 0.08, 'triangle', 0.12);
        this.tone(780, 920, 0.07, 'sine', 0.09, 0.05);
        break;
      case 'CLOSE_PROFIT': {
        // 赚越多音阶越高（类似《小丑牌》收银台连响递进）
        const base = 523.25 * (1 + inten * 0.35);
        this.tone(base, base * 1.02, 0.11, 'triangle', 0.14, 0);
        this.tone(base * 1.25, base * 1.28, 0.12, 'triangle', 0.14, 0.07);
        this.tone(base * 1.5, base * 1.54, 0.16, 'sine', 0.16, 0.14);
        this.tone(base * 2.0, base * 2.04, 0.22, 'sine', 0.15, 0.21);
        break;
      }
      case 'CLOSE_LOSS':
        this.tone(310, 175, 0.2, 'sawtooth', 0.09);
        this.tone(220, 130, 0.22, 'triangle', 0.09, 0.08);
        break;
      case 'LIMIT_ALARM':
        if (this.throttle('LIMIT_ALARM', 320)) return;
        this.tone(880, 1180, 0.12, 'square', 0.09, 0);
        this.tone(1180, 1480, 0.16, 'square', 0.1, 0.12);
        break;
      case 'MARGIN_CALL':
        this.tone(240, 180, 0.18, 'sawtooth', 0.14, 0);
        this.tone(240, 150, 0.24, 'sawtooth', 0.14, 0.2);
        break;
      case 'ATTACK_SWORD':
        if (this.throttle('ATK', 65)) return;
        this.tone(190, 95, 0.11, 'sawtooth', 0.09);
        break;
      case 'ATTACK_DAGGER':
        if (this.throttle('ATK', 55)) return;
        this.tone(680, 320, 0.06, 'triangle', 0.07);
        break;
      case 'ATTACK_STAFF':
        if (this.throttle('ATK', 70)) return;
        this.tone(540, 860, 0.12, 'sine', 0.08);
        break;
      case 'ATTACK_GUN':
        if (this.throttle('ATK', 65)) return;
        this.tone(280, 75, 0.1, 'square', 0.09);
        break;
      case 'HIT':
        if (this.throttle('HIT', 45)) return;
        this.tone(210, 120, 0.055, 'triangle', 0.07);
        break;
      case 'CRIT':
        if (this.throttle('CRIT', 60)) return;
        this.tone(420, 820, 0.09, 'sawtooth', 0.11);
        this.tone(840, 1120, 0.09, 'sine', 0.09, 0.03);
        break;
      case 'SHIELD_BREAK':
        this.tone(920, 260, 0.22, 'sawtooth', 0.15, 0);
        this.tone(1320, 620, 0.2, 'square', 0.1, 0.04);
        this.tone(180, 70, 0.28, 'triangle', 0.16, 0.06);
        break;
      case 'STOCK_PULSE_GOOD':
        if (this.throttle('PULSE', 120)) return;
        this.tone(660, 880, 0.09, 'sine', 0.1);
        break;
      case 'STOCK_PULSE_BAD':
        if (this.throttle('PULSE', 120)) return;
        this.tone(280, 185, 0.12, 'sawtooth', 0.09);
        break;
      case 'COIN':
        if (this.throttle('COIN', 70)) return;
        this.tone(988, 1318, 0.09, 'sine', 0.09);
        break;
      case 'DASH':
        this.tone(360, 580, 0.08, 'sine', 0.06);
        break;
      case 'VICTORY':
        this.tone(523.25, 523.25, 0.12, 'triangle', 0.14, 0);
        this.tone(659.25, 659.25, 0.12, 'triangle', 0.14, 0.11);
        this.tone(783.99, 783.99, 0.14, 'triangle', 0.14, 0.22);
        this.tone(1046.5, 1046.5, 0.34, 'sine', 0.16, 0.34);
        break;
      case 'DEFEAT':
        this.tone(330, 293, 0.16, 'triangle', 0.12, 0);
        this.tone(293, 246, 0.18, 'triangle', 0.12, 0.16);
        this.tone(246, 174, 0.34, 'sawtooth', 0.11, 0.34);
        break;
      case 'BELL_RING':
        this.tone(1046.5, 1046.5, 0.32, 'sine', 0.16, 0);
        this.tone(1567.98, 1560, 0.26, 'triangle', 0.1, 0.02);
        this.tone(2093, 2085, 0.22, 'sine', 0.08, 0.14);
        break;
      case 'CIRCUIT_BREAKER':
        this.tone(880, 110, 0.42, 'sawtooth', 0.16, 0);
        this.tone(440, 82, 0.48, 'sine', 0.18, 0.05);
        this.tone(1174.66, 1174.66, 0.16, 'square', 0.09, 0.12);
        break;
      case 'BUBBLE_OVERDRIVE':
        this.tone(440, 880, 0.14, 'triangle', 0.13, 0);
        this.tone(660, 1320, 0.18, 'sine', 0.14, 0.09);
        this.tone(880, 1760, 0.22, 'sine', 0.14, 0.18);
        break;
      case 'BUBBLE_BURST':
        this.tone(920, 140, 0.28, 'sawtooth', 0.16, 0);
        this.tone(540, 95, 0.32, 'square', 0.12, 0.07);
        break;
      case 'PAGER_BEEP':
        if (this.throttle('PAGER', 180)) return;
        this.tone(1320, 1320, 0.055, 'square', 0.07, 0);
        this.tone(1568, 1568, 0.065, 'square', 0.07, 0.08);
        break;
      case 'VOICE_BLIP':
        if (this.throttle('VOICE', 70)) return;
        this.tone(420 + inten * 180, 480 + inten * 200, 0.05, 'triangle', 0.08, 0);
        break;
    }
  }
}
