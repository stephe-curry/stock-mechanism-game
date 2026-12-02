import './style.css';
import { SoundEngine } from './audio/SoundEngine';
import { CombatSim } from './core/CombatSim';
import { MarketEngine } from './core/MarketEngine';
import { PaperStage } from './render25d/PaperStage';
import { GameOverlay } from './ui/GameOverlay';

const stageContainer = document.getElementById('stage-container')!;
const floatLayer = document.getElementById('float-layer')!;
const uiRoot = document.getElementById('ui-root')!;

const market = new MarketEngine();
const sim = new CombatSim(market);
const stage = new PaperStage(stageContainer);
const sfx = new SoundEngine();
const overlay = new GameOverlay(uiRoot, floatLayer, sim, stage, sfx);

const keys = new Set<string>();
let mouseClientX = window.innerWidth / 2;
let mouseClientY = window.innerHeight / 2;
let isLeftMouseDown = false;
let useMouseAim = false;

function clearHeldInputs(): void {
  keys.clear();
  isLeftMouseDown = false;
}

window.addEventListener('blur', clearHeldInputs);
document.addEventListener('visibilitychange', () => {
  if (document.hidden) clearHeldInputs();
});

window.addEventListener('pointerdown', () => sfx.unlock(), { passive: true });

window.addEventListener('keydown', (e) => {
  sfx.unlock();
  const k = e.key.toLowerCase();
  keys.add(k);
  if (sim.phase === 'RAID_COMBAT') {
    if (k === 'w' || k === 'a' || k === 's' || k === 'd' || k.startsWith('arrow')) {
      useMouseAim = false;
      sim.markTutorialKeyUsed('move');
    }
    if (k === 'j') {
      useMouseAim = false;
      sim.markTutorialKeyUsed('attack');
    }
    if (k === ' ') {
      e.preventDefault();
      if (!e.repeat) {
        const { mx, mz } = getMoveAxes();
        sim.triggerDash(mx, mz);
        sim.markTutorialKeyUsed('dash');
      }
    } else if (k === 'k') {
      e.preventDefault();
      if (!e.repeat) {
        sim.performAutoRightSkill();
        sim.markTutorialKeyUsed('skill');
      }
    } else if (k === 'e') {
      if (!e.repeat) sim.swapWeapon();
    }
  }
});

window.addEventListener('keyup', (e) => {
  const k = e.key.toLowerCase();
  keys.delete(k);
});

window.addEventListener('mousemove', (e) => {
  mouseClientX = e.clientX;
  mouseClientY = e.clientY;
});

stageContainer.addEventListener('mousedown', (e) => {
  sfx.unlock();
  if (sim.phase !== 'RAID_COMBAT') return;
  useMouseAim = true;
  if (e.button === 0) {
    isLeftMouseDown = true;
    sim.markTutorialKeyUsed('attack');
  }
  if (e.button === 2) {
    const g = stage.screenToGround(e.clientX, e.clientY);
    sim.performRightSkill(g.x, g.z);
    sim.markTutorialKeyUsed('skill');
  }
});

window.addEventListener('mouseup', (e) => {
  if (e.button === 0) isLeftMouseDown = false;
});

window.addEventListener('contextmenu', (e) => e.preventDefault());

function getMoveAxes(): { mx: number; mz: number } {
  let mx = 0;
  let mz = 0;
  if (keys.has('w') || keys.has('arrowup')) mz -= 1;
  if (keys.has('s') || keys.has('arrowdown')) mz += 1;
  if (keys.has('a') || keys.has('arrowleft')) mx -= 1;
  if (keys.has('d') || keys.has('arrowright')) mx += 1;
  return { mx, mz };
}

let lastTime = performance.now();

function frame(now: number): void {
  const dt = Math.min(0.05, (now - lastTime) / 1000);
  lastTime = now;

  if (sim.phase !== 'RAID_COMBAT' && (keys.size > 0 || isLeftMouseDown)) {
    clearHeldInputs();
  }

  const { mx, mz } = getMoveAxes();
  const aim = stage.screenToGround(mouseClientX, mouseClientY);

  sim.update(dt, {
    moveX: mx,
    moveZ: mz,
    aimWorldX: aim.x,
    aimWorldZ: aim.z,
    firing: isLeftMouseDown || keys.has('j'),
    useMouseAim
  });

  while (sim.sfxEvents.length > 0) {
    sfx.play(sim.sfxEvents.shift()!);
  }

  stage.render(sim, dt);
  overlay.update(dt);

  requestAnimationFrame(frame);
}

requestAnimationFrame(frame);
