import * as THREE from 'three';
import { PortraitId, StageTheme, WeaponKind } from '../core/types';

/**
 * 程序化生成《咩咩启示录》式粗黑描边卡通手绘纸片贴图（支持全部 8 把招牌武器 + 双幕怪物/Boss + 功德箱/秘银岩柱）
 */
export class CartoonSpriteFactory {
  private cache = new Map<string, THREE.CanvasTexture>();

  private makeTex(key: string, w: number, h: number, draw: (ctx: CanvasRenderingContext2D) => void): THREE.CanvasTexture {
    const hit = this.cache.get(key);
    if (hit) return hit;
    const canvas = document.createElement('canvas');
    canvas.width = w;
    canvas.height = h;
    const ctx = canvas.getContext('2d')!;
    ctx.lineJoin = 'round';
    ctx.lineCap = 'round';
    draw(ctx);
    const tex = new THREE.CanvasTexture(canvas);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.needsUpdate = true;
    this.cache.set(key, tex);
    return tex;
  }

  public getHeroTexture(): THREE.CanvasTexture {
    return this.makeTex('hero', 160, 180, (ctx) => {
      ctx.fillStyle = '#e11d48';
      ctx.strokeStyle = '#141414';
      ctx.lineWidth = 7;
      ctx.beginPath();
      ctx.moveTo(45, 90);
      ctx.quadraticCurveTo(25, 155, 42, 168);
      ctx.lineTo(118, 168);
      ctx.quadraticCurveTo(135, 155, 115, 90);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();

      ctx.fillStyle = '#3b82f6';
      ctx.beginPath();
      ctx.roundRect(50, 86, 60, 66, 22);
      ctx.fill();
      ctx.stroke();

      ctx.fillStyle = '#fde68a';
      ctx.beginPath();
      ctx.arc(80, 58, 36, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();

      ctx.fillStyle = '#1e293b';
      ctx.fillRect(46, 40, 68, 14);
      ctx.strokeRect(46, 40, 68, 14);

      ctx.fillStyle = '#111827';
      ctx.beginPath();
      ctx.arc(67, 63, 5.5, 0, Math.PI * 2);
      ctx.arc(93, 63, 5.5, 0, Math.PI * 2);
      ctx.fill();
    });
  }

  public getRivalTexture(capeColor: string): THREE.CanvasTexture {
    return this.makeTex(`rival_${capeColor}`, 160, 180, (ctx) => {
      ctx.fillStyle = capeColor;
      ctx.strokeStyle = '#141414';
      ctx.lineWidth = 7;
      ctx.beginPath();
      ctx.moveTo(42, 88);
      ctx.quadraticCurveTo(20, 155, 38, 170);
      ctx.lineTo(122, 170);
      ctx.quadraticCurveTo(140, 155, 118, 88);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();

      ctx.fillStyle = '#1e293b';
      ctx.beginPath();
      ctx.roundRect(50, 86, 60, 66, 20);
      ctx.fill();
      ctx.stroke();

      ctx.fillStyle = '#fed7aa';
      ctx.beginPath();
      ctx.arc(80, 58, 35, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();

      ctx.fillStyle = capeColor;
      ctx.beginPath();
      ctx.moveTo(48, 36);
      ctx.lineTo(56, 14);
      ctx.lineTo(72, 28);
      ctx.lineTo(80, 10);
      ctx.lineTo(88, 28);
      ctx.lineTo(104, 14);
      ctx.lineTo(112, 36);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();

      ctx.fillStyle = '#0f172a';
      ctx.fillRect(50, 52, 26, 14);
      ctx.fillRect(84, 52, 26, 14);
      ctx.fillRect(74, 56, 12, 5);
    });
  }

  public getEnemyTexture(kind: string): THREE.CanvasTexture {
    return this.makeTex(`enemy_${kind}`, 200, 200, (ctx) => {
      ctx.strokeStyle = '#111111';
      ctx.lineWidth = 8;
      if (kind === 'SLIME') {
        ctx.fillStyle = '#fb7185';
        ctx.beginPath();
        ctx.moveTo(35, 160);
        ctx.quadraticCurveTo(30, 75, 100, 70);
        ctx.quadraticCurveTo(170, 75, 165, 160);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();
        ctx.fillStyle = '#ffffff';
        ctx.beginPath();
        ctx.arc(78, 122, 11, 0, Math.PI * 2);
        ctx.arc(122, 122, 11, 0, Math.PI * 2);
        ctx.fill();
      } else if (kind === 'MINER') {
        ctx.fillStyle = '#78716c';
        ctx.beginPath();
        ctx.roundRect(52, 78, 96, 95, 26);
        ctx.fill();
        ctx.stroke();
        ctx.fillStyle = '#facc15';
        ctx.beginPath();
        ctx.arc(100, 76, 44, Math.PI, 0);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();
      } else if (kind === 'ZOMBIE') {
        ctx.fillStyle = '#4ade80';
        ctx.beginPath();
        ctx.roundRect(56, 84, 88, 92, 22);
        ctx.fill();
        ctx.stroke();
        ctx.fillStyle = '#86efac';
        ctx.beginPath();
        ctx.arc(100, 64, 34, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
        ctx.fillStyle = '#dc2626';
        ctx.beginPath();
        ctx.arc(88, 62, 6, 0, Math.PI * 2);
        ctx.arc(112, 62, 6, 0, Math.PI * 2);
        ctx.fill();
      } else if (kind === 'SKELETON' || kind === 'HEALER_SKELETON') {
        ctx.fillStyle = kind === 'HEALER_SKELETON' ? '#fef08a' : '#e2e8f0';
        ctx.beginPath();
        ctx.roundRect(62, 90, 76, 82, 18);
        ctx.fill();
        ctx.stroke();
        ctx.beginPath();
        ctx.arc(100, 62, 34, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
        ctx.fillStyle = kind === 'HEALER_SKELETON' ? '#16a34a' : '#0f172a';
        ctx.beginPath();
        ctx.arc(87, 60, 8, 0, Math.PI * 2);
        ctx.arc(113, 60, 8, 0, Math.PI * 2);
        ctx.fill();
        if (kind === 'HEALER_SKELETON') {
          ctx.fillStyle = '#22c55e';
          ctx.fillRect(92, 108, 16, 44);
          ctx.fillRect(78, 122, 44, 16);
        }
      } else if (kind === 'HEALER_ACOLYTE') {
        ctx.fillStyle = '#fef9c3';
        ctx.beginPath();
        ctx.moveTo(46, 178);
        ctx.lineTo(74, 76);
        ctx.lineTo(126, 76);
        ctx.lineTo(154, 178);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();
        ctx.fillStyle = '#fde68a';
        ctx.beginPath();
        ctx.arc(100, 56, 30, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
        ctx.fillStyle = '#22c55e';
        ctx.fillRect(92, 104, 16, 42);
        ctx.fillRect(79, 117, 42, 16);
      } else if (kind === 'VAULT_GUNNER') {
        ctx.fillStyle = '#334155';
        ctx.beginPath();
        ctx.roundRect(50, 82, 100, 92, 20);
        ctx.fill();
        ctx.stroke();
        ctx.fillStyle = '#facc15';
        ctx.beginPath();
        ctx.arc(100, 60, 34, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
        ctx.fillStyle = '#ef4444';
        ctx.fillRect(118, 96, 62, 24);
        ctx.strokeRect(118, 96, 62, 24);
      } else if (kind === 'GOLD_GOLEM') {
        ctx.fillStyle = '#ca8a04';
        ctx.beginPath();
        ctx.roundRect(34, 52, 132, 126, 22);
        ctx.fill();
        ctx.stroke();
        ctx.fillStyle = '#fde047';
        ctx.fillRect(58, 76, 84, 32);
        ctx.strokeRect(58, 76, 84, 32);
        ctx.fillStyle = '#38bdf8';
        ctx.beginPath();
        ctx.arc(82, 92, 7, 0, Math.PI * 2);
        ctx.arc(118, 92, 7, 0, Math.PI * 2);
        ctx.fill();
      } else if (kind === 'SHADOW_ASSASSIN') {
        ctx.fillStyle = '#3b0764';
        ctx.beginPath();
        ctx.moveTo(42, 178);
        ctx.lineTo(100, 26);
        ctx.lineTo(158, 178);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();
        ctx.fillStyle = '#e879f9';
        ctx.beginPath();
        ctx.arc(86, 82, 7, 0, Math.PI * 2);
        ctx.arc(114, 82, 7, 0, Math.PI * 2);
        ctx.fill();
      } else if (kind === 'MARKET_GUARD') {
        ctx.fillStyle = '#1e293b';
        ctx.beginPath();
        ctx.roundRect(36, 66, 128, 112, 24);
        ctx.fill();
        ctx.stroke();
        ctx.fillStyle = '#dc2626';
        ctx.fillRect(88, 74, 24, 72);
        ctx.fillStyle = '#fde68a';
        ctx.beginPath();
        ctx.arc(100, 48, 30, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
        ctx.fillStyle = '#0f172a';
        ctx.fillRect(76, 40, 48, 14);
      } else if (kind === 'BOSS_LICH') {
        ctx.fillStyle = '#581c87';
        ctx.beginPath();
        ctx.moveTo(42, 72);
        ctx.lineTo(158, 72);
        ctx.lineTo(175, 182);
        ctx.lineTo(25, 182);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();
        ctx.fillStyle = '#f1f5f9';
        ctx.beginPath();
        ctx.arc(100, 62, 38, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
        ctx.fillStyle = '#facc15';
        ctx.beginPath();
        ctx.moveTo(64, 34);
        ctx.lineTo(78, 8);
        ctx.lineTo(100, 26);
        ctx.lineTo(122, 8);
        ctx.lineTo(136, 34);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();
        ctx.fillStyle = '#38bdf8';
        ctx.beginPath();
        ctx.arc(86, 62, 9, 0, Math.PI * 2);
        ctx.arc(114, 62, 9, 0, Math.PI * 2);
        ctx.fill();
      } else if (kind === 'BOSS_DRAGON') {
        ctx.fillStyle = '#b45309';
        ctx.beginPath();
        ctx.moveTo(14, 96);
        ctx.lineTo(54, 42);
        ctx.lineTo(146, 42);
        ctx.lineTo(186, 96);
        ctx.lineTo(150, 140);
        ctx.lineTo(50, 140);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();
        ctx.fillStyle = '#facc15';
        ctx.beginPath();
        ctx.roundRect(54, 52, 92, 124, 28);
        ctx.fill();
        ctx.stroke();
        ctx.fillStyle = '#dc2626';
        ctx.beginPath();
        ctx.arc(82, 86, 10, 0, Math.PI * 2);
        ctx.arc(118, 86, 10, 0, Math.PI * 2);
        ctx.fill();
      } else if (kind === 'BOSS_CHAIRMAN') {
        ctx.fillStyle = '#0f172a';
        ctx.beginPath();
        ctx.moveTo(30, 184);
        ctx.lineTo(44, 72);
        ctx.lineTo(156, 72);
        ctx.lineTo(170, 184);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();
        ctx.fillStyle = '#facc15';
        ctx.fillRect(36, 72, 128, 18);
        ctx.strokeRect(36, 72, 128, 18);
        ctx.fillStyle = '#ef4444';
        ctx.beginPath();
        ctx.moveTo(90, 90);
        ctx.lineTo(110, 90);
        ctx.lineTo(100, 168);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();
        ctx.fillStyle = '#f8fafc';
        ctx.beginPath();
        ctx.arc(100, 50, 34, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
        ctx.fillStyle = '#991b1b';
        ctx.beginPath();
        ctx.moveTo(64, 34);
        ctx.lineTo(44, 6);
        ctx.lineTo(80, 22);
        ctx.closePath();
        ctx.moveTo(136, 34);
        ctx.lineTo(156, 6);
        ctx.lineTo(120, 22);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();
        ctx.fillStyle = '#38bdf8';
        ctx.fillRect(76, 42, 48, 12);
      } else if (kind === 'BOSS_SHORT_HUNTER') {
        // 恶意空头猎手头目 · 暗影秃鹫（紫黑风衣 + 猩红墨镜 + 胸前做空红箭头）
        ctx.fillStyle = '#3b0764';
        ctx.beginPath();
        ctx.moveTo(32, 68);
        ctx.lineTo(168, 68);
        ctx.lineTo(182, 180);
        ctx.lineTo(18, 180);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();
        // 猩红披肩领
        ctx.fillStyle = '#be123c';
        ctx.beginPath();
        ctx.moveTo(42, 68);
        ctx.lineTo(100, 106);
        ctx.lineTo(158, 68);
        ctx.lineTo(140, 56);
        ctx.lineTo(60, 56);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();
        // 胸前砸盘向下红箭头徽章
        ctx.fillStyle = '#f43f5e';
        ctx.beginPath();
        ctx.moveTo(92, 114);
        ctx.lineTo(108, 114);
        ctx.lineTo(108, 142);
        ctx.lineTo(122, 142);
        ctx.lineTo(100, 168);
        ctx.lineTo(78, 142);
        ctx.lineTo(92, 142);
        ctx.closePath();
        ctx.fill();
        // 头部与礼帽/兜帽
        ctx.fillStyle = '#e2e8f0';
        ctx.beginPath();
        ctx.arc(100, 48, 30, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
        ctx.fillStyle = '#1e1b4b';
        ctx.beginPath();
        ctx.roundRect(58, 12, 84, 24, 8);
        ctx.fill();
        ctx.stroke();
        // 发光猩红墨镜
        ctx.fillStyle = '#f43f5e';
        ctx.fillRect(72, 42, 24, 13);
        ctx.fillRect(104, 42, 24, 13);
        ctx.strokeRect(72, 42, 24, 13);
        ctx.strokeRect(104, 42, 24, 13);
      } else {
        ctx.fillStyle = '#991b1b';
        ctx.beginPath();
        ctx.moveTo(30, 55);
        ctx.quadraticCurveTo(55, 10, 78, 52);
        ctx.lineTo(122, 52);
        ctx.quadraticCurveTo(145, 10, 170, 55);
        ctx.lineTo(168, 178);
        ctx.lineTo(32, 178);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();
        ctx.fillStyle = '#fb923c';
        ctx.beginPath();
        ctx.arc(100, 130, 38, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = '#fef08a';
        ctx.beginPath();
        ctx.moveTo(62, 80);
        ctx.lineTo(90, 92);
        ctx.lineTo(66, 98);
        ctx.closePath();
        ctx.moveTo(138, 80);
        ctx.lineTo(110, 92);
        ctx.lineTo(134, 98);
        ctx.closePath();
        ctx.fill();
      }
    });
  }

  public getWeaponTexture(
    kind: WeaponKind,
    frenzy: boolean
  ): THREE.CanvasTexture {
    return this.makeTex(`wpn_${kind}_${frenzy ? 'FRENZY' : 'NORMAL'}`, 240, 120, (ctx) => {
      ctx.strokeStyle = '#111111';
      ctx.lineWidth = 6;
      const isGold = frenzy;

      if (kind === 'SWORD') {
        // 铁砧巨剑
        ctx.fillStyle = '#92400e';
        ctx.fillRect(14, 50, 34, 20);
        ctx.strokeRect(14, 50, 34, 20);
        ctx.fillStyle = '#d97706';
        ctx.fillRect(44, 30, 16, 60);
        ctx.strokeRect(44, 30, 16, 60);
        ctx.fillStyle = isGold ? '#fde047' : '#cbd5e1';
        ctx.beginPath();
        ctx.moveTo(60, 34);
        ctx.lineTo(198, 30);
        ctx.lineTo(232, 60);
        ctx.lineTo(198, 90);
        ctx.lineTo(60, 86);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();
      } else if (kind === 'DAGGER') {
        // 暗影双刀
        ctx.fillStyle = isGold ? '#fde047' : '#a855f7';
        ctx.beginPath();
        ctx.moveTo(38, 44);
        ctx.quadraticCurveTo(140, 12, 224, 42);
        ctx.lineTo(188, 54);
        ctx.lineTo(38, 56);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();
        ctx.beginPath();
        ctx.moveTo(38, 76);
        ctx.quadraticCurveTo(140, 108, 224, 78);
        ctx.lineTo(188, 66);
        ctx.lineTo(38, 64);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();
      } else if (kind === 'STAFF') {
        // 精灵法杖
        ctx.fillStyle = '#78350f';
        ctx.fillRect(18, 52, 148, 16);
        ctx.strokeRect(18, 52, 148, 16);
        ctx.fillStyle = isGold ? '#fde047' : '#38bdf8';
        ctx.beginPath();
        ctx.arc(186, 60, 30, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
        ctx.fillStyle = '#ffffff';
        ctx.beginPath();
        ctx.arc(180, 52, 9, 0, Math.PI * 2);
        ctx.fill();
      } else if (kind === 'KATANA') {
        // 草根传家打刀 / 弑神人民太刀
        ctx.fillStyle = '#451a03';
        ctx.fillRect(10, 53, 44, 14);
        ctx.strokeRect(10, 53, 44, 14);
        ctx.fillStyle = '#facc15';
        ctx.beginPath();
        ctx.arc(56, 60, 15, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
        ctx.fillStyle = isGold ? '#fde047' : '#e2e8f0';
        ctx.beginPath();
        ctx.moveTo(64, 52);
        ctx.quadraticCurveTo(155, 42, 234, 28);
        ctx.quadraticCurveTo(216, 62, 64, 68);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();
        if (isGold) {
          ctx.strokeStyle = '#ef4444';
          ctx.lineWidth = 3;
          ctx.beginPath();
          ctx.moveTo(72, 56);
          ctx.quadraticCurveTo(152, 49, 220, 36);
          ctx.stroke();
        }
      } else {
        // 地精火枪
        ctx.fillStyle = isGold ? '#facc15' : '#475569';
        ctx.beginPath();
        ctx.roundRect(24, 34, 155, 52, 12);
        ctx.fill();
        ctx.stroke();
        ctx.fillStyle = isGold ? '#ef4444' : '#f97316';
        ctx.beginPath();
        ctx.moveTo(178, 26);
        ctx.lineTo(222, 18);
        ctx.lineTo(222, 102);
        ctx.lineTo(178, 94);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();
      }
    });
  }

  public getPropTexture(kind: 'CART' | 'BARREL' | 'VAULT_SAFE'): THREE.CanvasTexture {
    return this.makeTex(`prop_${kind}`, 160, 160, (ctx) => {
      ctx.strokeStyle = '#111';
      ctx.lineWidth = 7;
      if (kind === 'VAULT_SAFE') {
        ctx.fillStyle = '#ca8a04';
        ctx.beginPath();
        ctx.roundRect(26, 30, 108, 108, 14);
        ctx.fill();
        ctx.stroke();
        ctx.fillStyle = '#fde047';
        ctx.beginPath();
        ctx.arc(80, 84, 24, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
        ctx.fillStyle = '#111';
        ctx.beginPath();
        ctx.arc(80, 84, 7, 0, Math.PI * 2);
        ctx.fill();
      } else if (kind === 'BARREL') {
        ctx.fillStyle = '#dc2626';
        ctx.beginPath();
        ctx.roundRect(38, 36, 84, 104, 18);
        ctx.fill();
        ctx.stroke();
        ctx.fillStyle = '#fef08a';
        ctx.font = 'bold 42px sans-serif';
        ctx.fillText('💣', 56, 104);
      } else if (kind === 'CART') {
        ctx.fillStyle = '#16a34a';
        ctx.beginPath();
        ctx.roundRect(22, 48, 116, 76, 14);
        ctx.fill();
        ctx.stroke();
        ctx.fillStyle = '#44403c';
        ctx.beginPath();
        ctx.arc(48, 132, 18, 0, Math.PI * 2);
        ctx.arc(112, 132, 18, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
      } else if (kind === 'ALMS_BOX') {
        ctx.fillStyle = '#facc15';
        ctx.beginPath();
        ctx.roundRect(34, 42, 92, 98, 14);
        ctx.fill();
        ctx.stroke();
        ctx.fillStyle = '#ffffff';
        ctx.fillRect(72, 62, 16, 54);
        ctx.fillRect(54, 80, 52, 16);
      } else if (kind === 'MINE_PILLAR') {
        ctx.fillStyle = '#94a3b8';
        ctx.beginPath();
        ctx.moveTo(42, 148);
        ctx.lineTo(54, 24);
        ctx.lineTo(106, 24);
        ctx.lineTo(118, 148);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();
        ctx.fillStyle = '#38bdf8';
        ctx.beginPath();
        ctx.arc(80, 74, 16, 0, Math.PI * 2);
        ctx.fill();
      } else {
        ctx.fillStyle = '#38bdf8';
        ctx.beginPath();
        ctx.arc(80, 76, 36, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
      }
    });
  }

  public getFloorTileTexture(theme: StageTheme = 'MINE'): THREE.CanvasTexture {
    return this.makeTex(`floor_${theme}`, 256, 256, (ctx) => {
      if (theme === 'VAULT') {
        // 第3幕：哥布林黄金金库黑金石砖 + 金丝暗纹
        ctx.fillStyle = '#1d1a14';
        ctx.fillRect(0, 0, 256, 256);
        ctx.strokeStyle = '#0e0c09';
        ctx.lineWidth = 6;
        const blocks: [number, number, number, number, string][] = [
          [4, 4, 120, 120, '#262118'],
          [132, 4, 120, 120, '#211d15'],
          [4, 132, 120, 120, '#211d15'],
          [132, 132, 120, 120, '#292319']
        ];
        for (const [x, y, w, h, fill] of blocks) {
          ctx.fillStyle = fill;
          ctx.fillRect(x, y, w, h);
          ctx.strokeRect(x, y, w, h);
        }
        ctx.strokeStyle = 'rgba(250, 204, 21, 0.28)';
        ctx.lineWidth = 2.5;
        ctx.strokeRect(18, 18, 92, 92);
        ctx.strokeRect(146, 146, 92, 92);
        ctx.fillStyle = 'rgba(250, 204, 21, 0.25)';
        ctx.beginPath();
        ctx.arc(64, 64, 8, 0, Math.PI * 2);
        ctx.arc(192, 192, 8, 0, Math.PI * 2);
        ctx.fill();
        return;
      }
      if (theme === 'HQ') {
        // 第4幕：魔王证券交易大厅暗夜大理石 + 霓虹 K 线暗带
        ctx.fillStyle = '#111622';
        ctx.fillRect(0, 0, 256, 256);
        ctx.strokeStyle = '#090d16';
        ctx.lineWidth = 6;
        const blocks: [number, number, number, number, string][] = [
          [4, 4, 120, 120, '#161d2d'],
          [132, 4, 120, 120, '#141a29'],
          [4, 132, 120, 120, '#141a29'],
          [132, 132, 120, 120, '#182032']
        ];
        for (const [x, y, w, h, fill] of blocks) {
          ctx.fillStyle = fill;
          ctx.fillRect(x, y, w, h);
          ctx.strokeRect(x, y, w, h);
        }
        ctx.strokeStyle = 'rgba(56, 189, 248, 0.22)';
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.moveTo(0, 128);
        ctx.lineTo(256, 128);
        ctx.stroke();
        ctx.fillStyle = 'rgba(74, 222, 128, 0.16)';
        ctx.fillRect(28, 48, 12, 36);
        ctx.fillStyle = 'rgba(248, 113, 113, 0.16)';
        ctx.fillRect(184, 168, 12, 34);
        return;
      }
      if (theme === 'MINE') {
        // 第1幕：低饱和玄武岩矿砖 + 手绘墨线 + 暗红微亮熔岩缝
        ctx.fillStyle = '#20242c';
        ctx.fillRect(0, 0, 256, 256);
        ctx.strokeStyle = '#111318';
        ctx.lineWidth = 6;
        const tiles: [number, number, number, number, string][] = [
          [4, 4, 120, 120, '#272c36'],
          [132, 4, 120, 120, '#242933'],
          [4, 132, 120, 120, '#232832'],
          [132, 132, 120, 120, '#292f3a']
        ];
        for (const [x, y, w, h, fill] of tiles) {
          ctx.fillStyle = fill;
          ctx.fillRect(x, y, w, h);
          ctx.strokeRect(x, y, w, h);
          ctx.fillStyle = 'rgba(255,255,255,0.03)';
          ctx.fillRect(x + 8, y + 8, w - 16, 12);
        }
        // 细熔岩暗纹（压低亮度，不抢主角视线）
        ctx.strokeStyle = 'rgba(234, 88, 12, 0.34)';
        ctx.lineWidth = 3;
        ctx.beginPath();
        ctx.moveTo(0, 128);
        ctx.lineTo(74, 126);
        ctx.lineTo(128, 130);
        ctx.lineTo(256, 128);
        ctx.moveTo(128, 0);
        ctx.lineTo(124, 90);
        ctx.lineTo(132, 256);
        ctx.stroke();
        // 碎石手绘短划痕
        ctx.strokeStyle = '#14171d';
        ctx.lineWidth = 2.5;
        ctx.beginPath();
        ctx.moveTo(36, 48);
        ctx.lineTo(54, 62);
        ctx.moveTo(176, 182);
        ctx.lineTo(198, 174);
        ctx.stroke();
      } else if (theme === 'SWAMP') {
        // 第2幕：腐烂沼泽幽暗苔藓石砖 + 腐木板拼接
        ctx.fillStyle = '#192221';
        ctx.fillRect(0, 0, 256, 256);
        ctx.strokeStyle = '#0e1514';
        ctx.lineWidth = 6;
        const slabs: [number, number, number, number, string][] = [
          [4, 4, 122, 118, '#1f2b28'],
          [132, 4, 120, 118, '#232833'],
          [4, 130, 122, 122, '#222632'],
          [132, 130, 120, 122, '#1d2926']
        ];
        for (const [x, y, w, h, fill] of slabs) {
          ctx.fillStyle = fill;
          ctx.fillRect(x, y, w, h);
          ctx.strokeRect(x, y, w, h);
        }
        // 苔藓与幽紫沼泽水渍斑点
        ctx.fillStyle = 'rgba(74, 222, 128, 0.14)';
        ctx.beginPath();
        ctx.ellipse(58, 72, 24, 14, 0.3, 0, Math.PI * 2);
        ctx.ellipse(196, 184, 28, 16, -0.4, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = 'rgba(168, 85, 247, 0.16)';
        ctx.beginPath();
        ctx.ellipse(186, 60, 22, 12, 0.2, 0, Math.PI * 2);
        ctx.ellipse(68, 198, 18, 10, -0.2, 0, Math.PI * 2);
        ctx.fill();
      } else {
        // 1v1 竞技场：暗红黑金斗兽场铺砖 + 金丝刻线
        ctx.fillStyle = '#231920';
        ctx.fillRect(0, 0, 256, 256);
        ctx.strokeStyle = '#120d11';
        ctx.lineWidth = 6;
        const blocks: [number, number, number, number, string][] = [
          [4, 4, 120, 120, '#2c1f27'],
          [132, 4, 120, 120, '#271c24'],
          [4, 132, 120, 120, '#271c24'],
          [132, 132, 120, 120, '#2e2129']
        ];
        for (const [x, y, w, h, fill] of blocks) {
          ctx.fillStyle = fill;
          ctx.fillRect(x, y, w, h);
          ctx.strokeRect(x, y, w, h);
        }
        ctx.strokeStyle = 'rgba(250, 204, 21, 0.22)';
        ctx.lineWidth = 2.5;
        ctx.strokeRect(16, 16, 96, 96);
        ctx.strokeRect(144, 144, 96, 96);
      }
    });
  }

  public getContactShadowTexture(): THREE.CanvasTexture {
    return this.makeTex('contact_shadow', 128, 128, (ctx) => {
      const g = ctx.createRadialGradient(64, 64, 8, 64, 64, 58);
      g.addColorStop(0, 'rgba(5, 7, 12, 0.62)');
      g.addColorStop(0.55, 'rgba(5, 7, 12, 0.28)');
      g.addColorStop(1, 'rgba(5, 7, 12, 0)');
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, 128, 128);
    });
  }

  public getHeroGlowTexture(): THREE.CanvasTexture {
    return this.makeTex('hero_glow', 128, 128, (ctx) => {
      const g = ctx.createRadialGradient(64, 64, 14, 64, 64, 60);
      g.addColorStop(0, 'rgba(250, 204, 21, 0.26)');
      g.addColorStop(0.65, 'rgba(56, 189, 248, 0.14)');
      g.addColorStop(1, 'rgba(56, 189, 248, 0)');
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, 128, 128);
    });
  }

  /**
   * 为 22 家上市公司动态生成北墙卡通发光大招牌（一眼认出闯进了哪家厂区）
   */
  public getCompanySignboardTexture(
    stockId: string,
    icon: string,
    name: string,
    venue: string,
    theme: StageTheme
  ): THREE.CanvasTexture {
    return this.makeTex(`signboard_${stockId}_${theme}`, 512, 160, (ctx) => {
      const accent =
        theme === 'SWAMP'
          ? '#c084fc'
          : theme === 'VAULT'
            ? '#facc15'
            : theme === 'HQ'
              ? '#38bdf8'
              : '#fb923c';
      const bgGrad = ctx.createLinearGradient(0, 0, 0, 160);
      bgGrad.addColorStop(0, '#1e2536');
      bgGrad.addColorStop(1, '#101521');

      // 粗黑墨线牌匾底板
      ctx.fillStyle = bgGrad;
      ctx.strokeStyle = '#090c12';
      ctx.lineWidth = 10;
      ctx.beginPath();
      ctx.roundRect(10, 10, 492, 140, 22);
      ctx.fill();
      ctx.stroke();

      // 内侧行业发光边框
      ctx.strokeStyle = accent;
      ctx.lineWidth = 4;
      ctx.beginPath();
      ctx.roundRect(20, 20, 472, 120, 15);
      ctx.stroke();

      // 四角装饰铆钉
      ctx.fillStyle = accent;
      for (const [rx, ry] of [
        [34, 34],
        [478, 34],
        [34, 126],
        [478, 126]
      ]) {
        ctx.beginPath();
        ctx.arc(rx, ry, 5, 0, Math.PI * 2);
        ctx.fill();
      }

      // 主标题：图标 + 纯中文公司名
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.font = '900 44px "PingFang SC", "Microsoft YaHei", sans-serif';
      ctx.lineWidth = 6;
      ctx.strokeStyle = '#090c12';
      const title = `${icon} ${name}`;
      ctx.strokeText(title, 256, 66);
      ctx.fillStyle = '#f8fafc';
      ctx.fillText(title, 256, 66);

      // 副标题：厂区 / 货仓 / 总部类型
      ctx.font = '800 22px "PingFang SC", "Microsoft YaHei", sans-serif';
      ctx.fillStyle = accent;
      ctx.fillText(`— ${venue} —`, 256, 114);
    });
  }

  /**
   * 地板中央低饱和公司图标水印（克制半透明，绝不抢红圈预警和子弹视线）
   */
  public getFloorEmblemTexture(
    stockId: string,
    icon: string,
    name: string,
    theme: StageTheme
  ): THREE.CanvasTexture {
    return this.makeTex(`floor_emblem_${stockId}_${theme}`, 320, 320, (ctx) => {
      const tint =
        theme === 'SWAMP'
          ? 'rgba(192, 132, 252, 0.42)'
          : theme === 'VAULT'
            ? 'rgba(250, 204, 21, 0.42)'
            : theme === 'HQ'
              ? 'rgba(56, 189, 248, 0.42)'
              : 'rgba(251, 146, 60, 0.42)';

      ctx.strokeStyle = tint;
      ctx.lineWidth = 6;
      ctx.beginPath();
      ctx.arc(160, 160, 136, 0, Math.PI * 2);
      ctx.stroke();

      ctx.setLineDash([14, 10]);
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.arc(160, 160, 118, 0, Math.PI * 2);
      ctx.stroke();
      ctx.setLineDash([]);

      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.globalAlpha = 0.72;
      ctx.font = '900 104px "PingFang SC", "Microsoft YaHei", sans-serif';
      ctx.fillText(icon, 160, 138);

      ctx.fillStyle = '#e2e8f0';
      ctx.font = '900 28px "PingFang SC", "Microsoft YaHei", sans-serif';
      ctx.fillText(name, 160, 232);
      ctx.globalAlpha = 1;
    });
  }

  /**
   * 为序章、五大盟友、龙虎榜宿敌与残血求饶老板生成手绘粗黑描边半身立绘
   */
  public getNpcPortraitDataUrl(npc: PortraitId): string {
    const tex = this.makeTex(`npc_portrait_${npc}`, 200, 220, (ctx) => {
      const bg = ctx.createRadialGradient(100, 96, 12, 100, 112, 110);
      const glowMap: Record<PortraitId, [string, string]> = {
        CLARA: ['rgba(56, 189, 248, 0.36)', '#0f172a'],
        NORA: ['rgba(251, 146, 60, 0.4)', '#140f0c'],
        OLD_MO: ['rgba(148, 163, 184, 0.35)', '#0b1120'],
        LILITH: ['rgba(236, 72, 153, 0.36)', '#160d1f'],
        SHADOW: ['rgba(168, 85, 247, 0.38)', '#0d0917'],
        ARTHUR: ['rgba(250, 204, 21, 0.45)', '#1c1608'],
        BOSS_PLEAD: ['rgba(239, 68, 68, 0.38)', '#1a0c0e'],
        CHAIRMAN: ['rgba(244, 63, 94, 0.44)', '#0c0a14'],
        RIVAL: ['rgba(249, 115, 22, 0.38)', '#171018']
      };
      const [c0, c1] = glowMap[npc] ?? glowMap.CLARA;
      bg.addColorStop(0, c0);
      bg.addColorStop(1, c1);
      ctx.fillStyle = bg;
      ctx.fillRect(0, 0, 200, 220);

      ctx.strokeStyle = '#111111';
      ctx.lineWidth = 6;

      if (npc === 'CLARA') {
        ctx.fillStyle = '#334155';
        ctx.beginPath();
        ctx.moveTo(32, 220);
        ctx.quadraticCurveTo(42, 140, 100, 134);
        ctx.quadraticCurveTo(158, 140, 168, 220);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();
        ctx.fillStyle = '#facc15';
        ctx.beginPath();
        ctx.moveTo(76, 138);
        ctx.lineTo(100, 174);
        ctx.lineTo(124, 138);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();
        ctx.fillStyle = '#fde68a';
        ctx.beginPath();
        ctx.arc(100, 92, 38, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
        ctx.fillStyle = '#7c2d12';
        ctx.beginPath();
        ctx.arc(100, 82, 40, Math.PI * 0.95, Math.PI * 2.05);
        ctx.fill();
        ctx.stroke();
        ctx.fillStyle = '#1e3a8a';
        ctx.beginPath();
        ctx.ellipse(98, 56, 46, 18, -0.14, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
        ctx.fillStyle = '#f8fafc';
        ctx.fillRect(114, 42, 24, 14);
        ctx.strokeRect(114, 42, 24, 14);
        ctx.fillStyle = '#0f172a';
        ctx.beginPath();
        ctx.arc(87, 94, 5, 0, Math.PI * 2);
        ctx.arc(113, 94, 5, 0, Math.PI * 2);
        ctx.fill();
        ctx.strokeStyle = '#38bdf8';
        ctx.lineWidth = 5;
        ctx.beginPath();
        ctx.arc(148, 152, 18, 0, Math.PI * 2);
        ctx.stroke();
      } else if (npc === 'NORA') {
        ctx.fillStyle = '#78350f';
        ctx.beginPath();
        ctx.moveTo(30, 220);
        ctx.quadraticCurveTo(44, 138, 100, 134);
        ctx.quadraticCurveTo(156, 138, 170, 220);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();
        ctx.fillStyle = '#451a03';
        ctx.fillRect(68, 148, 64, 72);
        ctx.strokeRect(68, 148, 64, 72);
        ctx.fillStyle = '#fed7aa';
        ctx.beginPath();
        ctx.arc(100, 92, 38, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
        ctx.fillStyle = '#ea580c';
        ctx.beginPath();
        ctx.arc(100, 82, 41, Math.PI * 0.9, Math.PI * 2.1);
        ctx.fill();
        ctx.stroke();
        ctx.fillStyle = '#38bdf8';
        ctx.beginPath();
        ctx.arc(84, 62, 13, 0, Math.PI * 2);
        ctx.arc(116, 62, 13, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
        ctx.fillStyle = '#0f172a';
        ctx.beginPath();
        ctx.arc(87, 96, 5, 0, Math.PI * 2);
        ctx.arc(113, 96, 5, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = '#94a3b8';
        ctx.fillRect(138, 138, 36, 20);
        ctx.strokeRect(138, 138, 36, 20);
      } else if (npc === 'OLD_MO') {
        // 断剑老莫：沧桑斗笠 + 独臂披风 + 刀疤眼神 + 背后断剑
        ctx.fillStyle = '#1e293b';
        ctx.beginPath();
        ctx.moveTo(28, 220);
        ctx.quadraticCurveTo(42, 136, 100, 132);
        ctx.quadraticCurveTo(158, 136, 172, 220);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();
        ctx.fillStyle = '#991b1b';
        ctx.fillRect(66, 138, 68, 18);
        ctx.strokeRect(66, 138, 68, 18);
        ctx.fillStyle = '#e2e8f0';
        ctx.beginPath();
        ctx.arc(100, 92, 36, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
        // 斗笠
        ctx.fillStyle = '#475569';
        ctx.beginPath();
        ctx.moveTo(26, 68);
        ctx.lineTo(100, 26);
        ctx.lineTo(174, 68);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();
        // 独眼与刀疤
        ctx.fillStyle = '#0f172a';
        ctx.beginPath();
        ctx.arc(114, 92, 5, 0, Math.PI * 2);
        ctx.fill();
        ctx.strokeStyle = '#dc2626';
        ctx.lineWidth = 4;
        ctx.beginPath();
        ctx.moveTo(78, 78);
        ctx.lineTo(92, 106);
        ctx.stroke();
      } else if (npc === 'LILITH') {
        // 放贷娘莉莉丝：紫金晚礼服 + 尖耳地精千金 + 金丝单片眼镜
        ctx.fillStyle = '#581c87';
        ctx.beginPath();
        ctx.moveTo(34, 220);
        ctx.quadraticCurveTo(48, 140, 100, 136);
        ctx.quadraticCurveTo(152, 140, 166, 220);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();
        // 尖耳
        ctx.fillStyle = '#86efac';
        ctx.beginPath();
        ctx.moveTo(64, 88);
        ctx.lineTo(28, 72);
        ctx.lineTo(64, 104);
        ctx.closePath();
        ctx.moveTo(136, 88);
        ctx.lineTo(172, 72);
        ctx.lineTo(136, 104);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();
        ctx.beginPath();
        ctx.arc(100, 92, 36, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
        // 皇冠礼帽
        ctx.fillStyle = '#facc15';
        ctx.beginPath();
        ctx.moveTo(72, 58);
        ctx.lineTo(82, 34);
        ctx.lineTo(100, 48);
        ctx.lineTo(118, 34);
        ctx.lineTo(128, 58);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();
        // 单片金丝眼镜
        ctx.strokeStyle = '#fde047';
        ctx.lineWidth = 4;
        ctx.beginPath();
        ctx.arc(115, 92, 13, 0, Math.PI * 2);
        ctx.stroke();
        ctx.fillStyle = '#111827';
        ctx.beginPath();
        ctx.arc(86, 92, 5, 0, Math.PI * 2);
        ctx.arc(115, 92, 5, 0, Math.PI * 2);
        ctx.fill();
      } else if (npc === 'SHADOW') {
        // 暗巷刺客·影：深紫兜帽 + 黑面罩 + 发光紫瞳 + 双匕
        ctx.fillStyle = '#2e1065';
        ctx.beginPath();
        ctx.moveTo(26, 220);
        ctx.lineTo(54, 42);
        ctx.lineTo(100, 22);
        ctx.lineTo(146, 42);
        ctx.lineTo(174, 220);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();
        ctx.fillStyle = '#090d16';
        ctx.beginPath();
        ctx.arc(100, 94, 34, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
        ctx.fillStyle = '#e879f9';
        ctx.beginPath();
        ctx.arc(86, 88, 6.5, 0, Math.PI * 2);
        ctx.arc(114, 88, 6.5, 0, Math.PI * 2);
        ctx.fill();
      } else if (npc === 'ARTHUR') {
        // 黄金圣骑·亚瑟：金闪闪铠甲 + 圣光冠冕 + 虚伪大白牙笑脸
        ctx.fillStyle = '#eab308';
        ctx.beginPath();
        ctx.moveTo(24, 220);
        ctx.quadraticCurveTo(40, 132, 100, 128);
        ctx.quadraticCurveTo(160, 132, 176, 220);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();
        ctx.fillStyle = '#fef08a';
        ctx.beginPath();
        ctx.arc(100, 88, 38, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
        ctx.fillStyle = '#facc15';
        ctx.beginPath();
        ctx.moveTo(60, 62);
        ctx.lineTo(72, 24);
        ctx.lineTo(100, 44);
        ctx.lineTo(128, 24);
        ctx.lineTo(140, 62);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();
        ctx.fillStyle = '#0f172a';
        ctx.beginPath();
        ctx.arc(86, 86, 5, 0, Math.PI * 2);
        ctx.arc(114, 86, 5, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = '#ffffff';
        ctx.fillRect(84, 102, 32, 10);
        ctx.strokeRect(84, 102, 32, 10);
      } else if (npc === 'CHAIRMAN') {
        // 魔王董事长玛门：黑金西装 + 恶魔双角 + 猩红领带
        ctx.fillStyle = '#0f172a';
        ctx.beginPath();
        ctx.moveTo(26, 220);
        ctx.lineTo(44, 132);
        ctx.lineTo(156, 132);
        ctx.lineTo(174, 220);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();
        ctx.fillStyle = '#ef4444';
        ctx.beginPath();
        ctx.moveTo(92, 134);
        ctx.lineTo(108, 134);
        ctx.lineTo(100, 206);
        ctx.closePath();
        ctx.fill();
        ctx.fillStyle = '#e2e8f0';
        ctx.beginPath();
        ctx.arc(100, 90, 36, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
        ctx.fillStyle = '#dc2626';
        ctx.beginPath();
        ctx.moveTo(68, 64);
        ctx.lineTo(46, 18);
        ctx.lineTo(86, 54);
        ctx.closePath();
        ctx.moveTo(132, 64);
        ctx.lineTo(154, 18);
        ctx.lineTo(114, 54);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();
        ctx.fillStyle = '#38bdf8';
        ctx.fillRect(74, 80, 52, 13);
      } else {
        // BOSS_PLEAD / RIVAL：鼻青脸肿举着钱袋求饶的黑心老板（或嚣张宿敌）
        ctx.fillStyle = '#7f1d1d';
        ctx.beginPath();
        ctx.moveTo(30, 220);
        ctx.quadraticCurveTo(44, 138, 100, 134);
        ctx.quadraticCurveTo(156, 138, 170, 220);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();
        ctx.fillStyle = '#fca5a5';
        ctx.beginPath();
        ctx.arc(100, 92, 38, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
        // 创可贴 + 飙泪求饶
        ctx.fillStyle = '#fef3c7';
        ctx.fillRect(108, 64, 24, 10);
        ctx.strokeRect(108, 64, 24, 10);
        ctx.fillStyle = '#38bdf8';
        ctx.fillRect(76, 94, 8, 22);
        ctx.fillRect(116, 94, 8, 22);
        ctx.fillStyle = '#facc15';
        ctx.beginPath();
        ctx.arc(152, 168, 26, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
      }
    });
    return (tex.image as HTMLCanvasElement).toDataURL('image/png');
  }
}
