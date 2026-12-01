import * as THREE from 'three';

/**
 * 借鉴 harbor-skirmish 的弹性过冲曲线（用于进房道具/岩柱“Duang”弹起）
 */
export function evalPopSpring(progress: number): { sy: number; sxz: number } {
  const t = Math.max(0, Math.min(1, progress));
  const u = t - 1;
  const sy = 1 + 2.70158 * u * u * u + 1.70158 * u * u;
  const sxz = 1 + (1 - sy) * 0.42;
  return { sy: Math.max(0.05, sy), sxz: Math.max(0.2, sxz) };
}

/**
 * 零 GC 单 Draw Call GPU 点粒子池（支持重力弹跳火花/金币与反向缓升氛围火星/孢子）
 */
export class StageParticles {
  private readonly max: number;
  private n = 0;
  private pos: Float32Array;
  private vel: Float32Array;
  private col: Float32Array;
  private life: Float32Array;
  private maxLife: Float32Array;
  private size: Float32Array;
  private grav: Float32Array;
  private geo: THREE.BufferGeometry;
  private mat: THREE.ShaderMaterial;
  public points: THREE.Points;

  constructor(scene: THREE.Scene, max = 380) {
    this.max = max;
    this.pos = new Float32Array(max * 3);
    this.vel = new Float32Array(max * 3);
    this.col = new Float32Array(max * 3);
    this.life = new Float32Array(max);
    this.maxLife = new Float32Array(max);
    this.size = new Float32Array(max);
    this.grav = new Float32Array(max);

    this.geo = new THREE.BufferGeometry();
    this.geo.setAttribute('position', new THREE.BufferAttribute(this.pos, 3).setUsage(THREE.DynamicDrawUsage));
    this.geo.setAttribute('aColor', new THREE.BufferAttribute(this.col, 3).setUsage(THREE.DynamicDrawUsage));
    this.geo.setAttribute('aLife', new THREE.BufferAttribute(this.life, 1).setUsage(THREE.DynamicDrawUsage));
    this.geo.setAttribute('aSize', new THREE.BufferAttribute(this.size, 1).setUsage(THREE.DynamicDrawUsage));
    this.geo.setDrawRange(0, 0);

    this.mat = new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      uniforms: { uScale: { value: 320 } },
      vertexShader: `
        attribute vec3 aColor;
        attribute float aLife, aSize;
        uniform float uScale;
        varying vec3 vC;
        varying float vL;
        void main() {
          vC = aColor;
          vL = aLife;
          vec4 mv = modelViewMatrix * vec4(position, 1.0);
          gl_PointSize = clamp(aSize * uScale / max(1.0, -mv.z), 2.0, 44.0);
          gl_Position = projectionMatrix * mv;
        }
      `,
      fragmentShader: `
        varying vec3 vC;
        varying float vL;
        void main() {
          vec2 c = gl_PointCoord - 0.5;
          float d = dot(c, c);
          if (d > 0.25) discard;
          float rim = smoothstep(0.25, 0.14, d);
          gl_FragColor = vec4(vC, min(1.0, vL * 2.2) * rim);
        }
      `
    });

    this.points = new THREE.Points(this.geo, this.mat);
    this.points.frustumCulled = false;
    this.points.renderOrder = 3;
    scene.add(this.points);
  }

  public setViewportHeight(h: number): void {
    this.mat.uniforms.uScale.value = Math.max(180, h * 0.52);
  }

  public emit(
    x: number,
    y: number,
    z: number,
    vx: number,
    vy: number,
    vz: number,
    colorHex: number,
    life: number,
    size: number,
    grav = 1
  ): void {
    const i = this.n < this.max ? this.n++ : Math.floor(Math.random() * this.max);
    const c = new THREE.Color(colorHex);
    const tint = 0.85 + Math.random() * 0.28;
    this.pos[i * 3] = x;
    this.pos[i * 3 + 1] = y;
    this.pos[i * 3 + 2] = z;
    this.vel[i * 3] = vx;
    this.vel[i * 3 + 1] = vy;
    this.vel[i * 3 + 2] = vz;
    this.col[i * 3] = Math.min(1, c.r * tint);
    this.col[i * 3 + 1] = Math.min(1, c.g * tint);
    this.col[i * 3 + 2] = Math.min(1, c.b * tint);
    this.life[i] = 1;
    this.maxLife[i] = life;
    this.size[i] = size;
    this.grav[i] = grav;
  }

  public burst(
    x: number,
    y: number,
    z: number,
    colorHex: number,
    count: number,
    spread = 6.5,
    upSpeed = 5.5,
    life = 0.55,
    size = 0.34,
    grav = 1
  ): void {
    for (let k = 0; k < count; k++) {
      const ang = Math.random() * Math.PI * 2;
      const spd = (0.35 + Math.random() * 0.85) * spread;
      this.emit(
        x + (Math.random() - 0.5) * 0.35,
        y + Math.random() * 0.3,
        z + (Math.random() - 0.5) * 0.35,
        Math.cos(ang) * spd,
        upSpeed * (0.45 + Math.random() * 0.85),
        Math.sin(ang) * spd,
        colorHex,
        life * (0.65 + Math.random() * 0.55),
        size * (0.7 + Math.random() * 0.65),
        grav
      );
    }
  }

  public update(dt: number): void {
    let n = this.n;
    for (let i = 0; i < n; i++) {
      this.life[i] -= dt / this.maxLife[i];
      if (this.life[i] <= 0) {
        n--;
        if (i !== n) {
          for (let k = 0; k < 3; k++) {
            this.pos[i * 3 + k] = this.pos[n * 3 + k];
            this.vel[i * 3 + k] = this.vel[n * 3 + k];
            this.col[i * 3 + k] = this.col[n * 3 + k];
          }
          this.life[i] = this.life[n];
          this.maxLife[i] = this.maxLife[n];
          this.size[i] = this.size[n];
          this.grav[i] = this.grav[n];
        }
        i--;
        continue;
      }
      this.vel[i * 3 + 1] -= 15 * this.grav[i] * dt;
      this.pos[i * 3] += this.vel[i * 3] * dt;
      this.pos[i * 3 + 1] += this.vel[i * 3 + 1] * dt;
      this.pos[i * 3 + 2] += this.vel[i * 3 + 2] * dt;

      if (this.grav[i] > 0 && this.pos[i * 3 + 1] < 0.06) {
        this.pos[i * 3 + 1] = 0.06;
        this.vel[i * 3 + 1] *= -0.38;
        this.vel[i * 3] *= 0.7;
        this.vel[i * 3 + 2] *= 0.7;
      }
    }
    this.n = n;
    this.geo.setDrawRange(0, n);
    (this.geo.attributes.position as THREE.BufferAttribute).needsUpdate = true;
    (this.geo.attributes.aColor as THREE.BufferAttribute).needsUpdate = true;
    (this.geo.attributes.aLife as THREE.BufferAttribute).needsUpdate = true;
    (this.geo.attributes.aSize as THREE.BufferAttribute).needsUpdate = true;
  }

  public clear(): void {
    this.n = 0;
    this.geo.setDrawRange(0, 0);
  }
}

interface DebrisItem {
  mesh: THREE.Mesh;
  vel: THREE.Vector3;
  avel: THREE.Vector3;
  age: number;
  maxAge: number;
}

/**
 * 3D 弹跳碎块与金币块池（砸碎火药桶/速运车/功德箱/破金盾/跌停爆金币专属演出）
 */
export class StageDebris {
  private items: DebrisItem[] = [];
  private cursor = 0;
  private boxGeo = new THREE.BoxGeometry(0.24, 0.24, 0.24);
  private coinGeo = new THREE.CylinderGeometry(0.18, 0.18, 0.06, 10);

  constructor(scene: THREE.Scene, max = 56) {
    for (let i = 0; i < max; i++) {
      const mat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.45, metalness: 0.2 });
      const mesh = new THREE.Mesh(this.boxGeo, mat);
      mesh.castShadow = true;
      mesh.visible = false;
      scene.add(mesh);
      this.items.push({
        mesh,
        vel: new THREE.Vector3(),
        avel: new THREE.Vector3(),
        age: 0,
        maxAge: 1.5
      });
    }
  }

  public spawn(x: number, z: number, colorHex: number, count: number, asCoins = false): void {
    for (let k = 0; k < count; k++) {
      const it = this.items[this.cursor];
      this.cursor = (this.cursor + 1) % this.items.length;
      it.mesh.geometry = asCoins ? this.coinGeo : this.boxGeo;
      const mat = it.mesh.material as THREE.MeshStandardMaterial;
      mat.color.setHex(colorHex);
      mat.emissive.setHex(asCoins ? 0x713f12 : 0x000000);
      mat.metalness = asCoins ? 0.65 : 0.12;
      mat.roughness = asCoins ? 0.28 : 0.65;
      it.mesh.visible = true;
      it.age = 0;
      it.maxAge = asCoins ? 1.55 : 1.35;
      it.mesh.position.set(x + (Math.random() - 0.5) * 0.45, 0.55 + Math.random() * 0.4, z + (Math.random() - 0.5) * 0.45);
      const sc = asCoins ? 0.95 + Math.random() * 0.35 : 0.65 + Math.random() * 0.95;
      it.mesh.scale.setScalar(sc);
      const ang = Math.random() * Math.PI * 2;
      const spd = 2.4 + Math.random() * 4.6;
      it.vel.set(Math.cos(ang) * spd, 4.8 + Math.random() * 4.2, Math.sin(ang) * spd);
      it.avel.set((Math.random() - 0.5) * 12, (Math.random() - 0.5) * 12, (Math.random() - 0.5) * 12);
    }
  }

  public update(dt: number): void {
    for (const it of this.items) {
      if (!it.mesh.visible) continue;
      it.age += dt;
      it.vel.y -= 21 * dt;
      it.mesh.position.addScaledVector(it.vel, dt);
      it.mesh.rotation.x += it.avel.x * dt;
      it.mesh.rotation.y += it.avel.y * dt;
      it.mesh.rotation.z += it.avel.z * dt;
      if (it.mesh.position.y < 0.12) {
        it.mesh.position.y = 0.12;
        it.vel.y *= -0.45;
        it.vel.x *= 0.72;
        it.vel.z *= 0.72;
        it.avel.multiplyScalar(0.82);
      }
      if (it.age > it.maxAge * 0.72) {
        const rem = Math.max(0, 1 - (it.age - it.maxAge * 0.72) / (it.maxAge * 0.28));
        it.mesh.scale.setScalar(rem);
      }
      if (it.age >= it.maxAge) {
        it.mesh.visible = false;
      }
    }
  }

  public clear(): void {
    for (const it of this.items) it.mesh.visible = false;
  }
}

interface DecalItem {
  mesh: THREE.Mesh;
  age: number;
  life: number;
  baseScale: number;
  baseOpacity: number;
}

/**
 * 地面渐隐贴花池（毒液滩/爆炸焦坑/见切斩痕，默认 6 秒平滑淡出绝不脏屏）
 */
export class StageDecals {
  private items: DecalItem[] = [];
  private cursor = 0;

  constructor(scene: THREE.Scene, max = 28) {
    const geo = new THREE.CircleGeometry(1, 18);
    geo.rotateX(-Math.PI / 2);
    for (let i = 0; i < max; i++) {
      const mat = new THREE.MeshBasicMaterial({
        color: 0x0f172a,
        transparent: true,
        opacity: 0,
        depthWrite: false,
        polygonOffset: true,
        polygonOffsetFactor: -2,
        polygonOffsetUnits: -2
      });
      const mesh = new THREE.Mesh(geo, mat);
      mesh.visible = false;
      mesh.renderOrder = 1;
      scene.add(mesh);
      this.items.push({ mesh, age: 0, life: 6, baseScale: 1, baseOpacity: 0.55 });
    }
  }

  public add(x: number, z: number, radius: number, colorHex: number, opacity = 0.52, life = 6.0): void {
    const d = this.items[this.cursor];
    this.cursor = (this.cursor + 1) % this.items.length;
    d.mesh.visible = true;
    d.age = 0;
    d.life = life;
    d.baseScale = radius;
    d.baseOpacity = opacity;
    d.mesh.position.set(x, 0.03, z);
    d.mesh.scale.setScalar(radius * 0.45);
    const mat = d.mesh.material as THREE.MeshBasicMaterial;
    mat.color.setHex(colorHex);
    mat.opacity = opacity;
  }

  public update(dt: number): void {
    for (const d of this.items) {
      if (!d.mesh.visible) continue;
      d.age += dt;
      if (d.age < 0.14) {
        const p = d.age / 0.14;
        d.mesh.scale.setScalar(d.baseScale * (0.45 + 0.55 * p));
      }
      const mat = d.mesh.material as THREE.MeshBasicMaterial;
      const fadeStart = d.life * 0.45;
      if (d.age > fadeStart) {
        const k = Math.max(0, 1 - (d.age - fadeStart) / (d.life - fadeStart));
        mat.opacity = d.baseOpacity * k;
      }
      if (d.age >= d.life) d.mesh.visible = false;
    }
  }

  public clear(): void {
    for (const d of this.items) d.mesh.visible = false;
  }
}
