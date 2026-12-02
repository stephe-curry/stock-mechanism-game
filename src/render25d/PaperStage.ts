import * as THREE from 'three';
import { CombatSim, isBossKind } from '../core/CombatSim';
import { getCompanyVenueName } from '../core/MarketEngine';
import { StageTheme } from '../core/types';
import { CartoonSpriteFactory } from './CartoonSpriteFactory';
import { evalPopSpring, StageDebris, StageDecals, StageParticles } from './StageVfx';

interface PopRecord {
  age: number;
  dur: number;
}

export class PaperStage {
  public scene: THREE.Scene;
  public camera: THREE.PerspectiveCamera;
  public renderer: THREE.WebGLRenderer;
  public sprites = new CartoonSpriteFactory();

  private hemiLight: THREE.HemisphereLight;
  private dirLight: THREE.DirectionalLight;
  private torches: THREE.PointLight[] = [];

  private floorMesh!: THREE.Mesh;
  private wallMats: THREE.MeshStandardMaterial[] = [];
  private pillarTopMats: THREE.MeshStandardMaterial[] = [];
  private arenaBannerGroup!: THREE.Group;
  private stageArchitecture!: THREE.Group;
  private companySignMesh!: THREE.Mesh;
  private floorEmblemMesh!: THREE.Mesh;
  private currentTheme: StageTheme = 'MINE';
  private currentCompanyKey = '';

  private heroGroup: THREE.Group;
  private heroMesh: THREE.Mesh;
  private heroGlowMesh: THREE.Mesh;
  private weaponPivot: THREE.Group;
  private weaponMesh: THREE.Mesh;
  private parryRing: THREE.Mesh;

  private enemyMeshes = new Map<number, THREE.Group>();
  private enemyFacingSmooth = new Map<number, number>();
  private projMeshes = new Map<number, THREE.Mesh>();
  private propMeshes = new Map<number, THREE.Group>();
  private propPops = new Map<number, PopRecord>();
  private telegraphMeshes = new Map<number, THREE.Group>();
  private hazardMeshes = new Map<number, THREE.Mesh>();

  private particles: StageParticles;
  private debris: StageDebris;
  private decals: StageDecals;

  private raycaster = new THREE.Raycaster();
  private groundPlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);
  private clockTime = 0;
  private heroFacingSmooth = 1;
  private footDustAccum = 0;
  private ambientDustAccum = 0;
  private stagePopAge = 1;

  constructor(private container: HTMLElement) {
    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color(0x13161e);
    this.scene.fog = new THREE.FogExp2(0x13161e, 0.02);

    const w = container.clientWidth || window.innerWidth;
    const h = container.clientHeight || window.innerHeight;
    this.camera = new THREE.PerspectiveCamera(38, w / h, 0.5, 90);
    this.camera.position.set(0, 16.5, 14.8);
    this.camera.lookAt(0, 0, 0.6);

    this.renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
    this.renderer.setSize(w, h);
    this.renderer.setPixelRatio(Math.min(2, window.devicePixelRatio || 1));
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.24;
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    container.appendChild(this.renderer.domElement);

    // 明快通透的 2.5D 纸片剧场光影：提升环境底光与主光对比，让地牢设施和红绿圈一眼清晰
    this.hemiLight = new THREE.HemisphereLight(0xe2e8f0, 0x2a243d, 1.28);
    this.scene.add(this.hemiLight);

    this.dirLight = new THREE.DirectionalLight(0xfffbeb, 1.72);
    this.dirLight.position.set(-7, 16, 8);
    this.dirLight.castShadow = true;
    this.dirLight.shadow.mapSize.set(1024, 1024);
    this.dirLight.shadow.bias = -0.0006;
    this.dirLight.shadow.normalBias = 0.025;
    this.dirLight.shadow.camera.left = -15;
    this.dirLight.shadow.camera.right = 15;
    this.dirLight.shadow.camera.top = 12;
    this.dirLight.shadow.camera.bottom = -12;
    this.scene.add(this.dirLight);

    const corners: [number, number][] = [
      [-9.8, -5.8],
      [9.8, -5.8],
      [-9.8, 5.6],
      [9.8, 5.6]
    ];
    for (const [tx, tz] of corners) {
      const pl = new THREE.PointLight(0xf97316, 6.2, 14.5);
      pl.position.set(tx, 2.7, tz);
      this.scene.add(pl);
      this.torches.push(pl);
    }

    this.buildArenaGeometry(corners);

    // 池化 GPU 粒子 + 3D 碎块/金币 + 6 秒渐隐地面贴花
    this.particles = new StageParticles(this.scene, 400);
    this.particles.setViewportHeight(h);
    this.debris = new StageDebris(this.scene, 60);
    this.decals = new StageDecals(this.scene, 28);

    // 2.5D 纸片勇者与悬浮武器挂载组
    this.heroGroup = new THREE.Group();

    const heroShadow = this.createContactShadow(1.65);
    this.heroGroup.add(heroShadow);

    this.heroGlowMesh = new THREE.Mesh(
      new THREE.PlaneGeometry(2.3, 2.3).rotateX(-Math.PI / 2),
      new THREE.MeshBasicMaterial({
        map: this.sprites.getHeroGlowTexture(),
        transparent: true,
        depthWrite: false,
        opacity: 0.9
      })
    );
    this.heroGlowMesh.position.y = 0.025;
    this.heroGroup.add(this.heroGlowMesh);

    const heroMat = new THREE.MeshStandardMaterial({
      map: this.sprites.getHeroTexture(),
      transparent: true,
      alphaTest: 0.45,
      roughness: 0.78,
      side: THREE.DoubleSide
    });
    const heroGeo = new THREE.PlaneGeometry(1.65, 1.85);
    heroGeo.translate(0, 0.92, 0);
    this.heroMesh = new THREE.Mesh(heroGeo, heroMat);
    this.heroMesh.rotation.x = -0.38;
    this.heroMesh.castShadow = true;
    this.heroGroup.add(this.heroMesh);

    // 见切架势蓝光环
    const ringGeo = new THREE.RingGeometry(0.88, 1.2, 32);
    ringGeo.rotateX(-Math.PI / 2);
    this.parryRing = new THREE.Mesh(
      ringGeo,
      new THREE.MeshBasicMaterial({ color: 0x38bdf8, side: THREE.DoubleSide, transparent: true, opacity: 0.88 })
    );
    this.parryRing.position.y = 0.06;
    this.parryRing.visible = false;
    this.heroGroup.add(this.parryRing);

    // 独立悬浮武器锚点（随实时股价缩放 0.65x ~ 2.2x）
    this.weaponPivot = new THREE.Group();
    this.weaponPivot.position.set(0, 0.68, 0);
    const wGeo = new THREE.PlaneGeometry(2.15, 1.08);
    wGeo.translate(0.95, 0, 0);
    const wMat = new THREE.MeshStandardMaterial({
      map: this.sprites.getWeaponTexture('SWORD', false),
      transparent: true,
      alphaTest: 0.4,
      roughness: 0.55,
      side: THREE.DoubleSide
    });
    this.weaponMesh = new THREE.Mesh(wGeo, wMat);
    this.weaponMesh.rotation.x = -Math.PI / 2 + 0.35;
    this.weaponMesh.castShadow = true;
    this.weaponPivot.add(this.weaponMesh);
    this.heroGroup.add(this.weaponPivot);

    this.scene.add(this.heroGroup);

    this.applyStageTheme('MINE');
    window.addEventListener('resize', () => this.onResize());
  }

  private createContactShadow(size: number): THREE.Mesh {
    const m = new THREE.Mesh(
      new THREE.PlaneGeometry(size, size * 0.72).rotateX(-Math.PI / 2),
      new THREE.MeshBasicMaterial({
        map: this.sprites.getContactShadowTexture(),
        transparent: true,
        depthWrite: false,
        opacity: 0.9
      })
    );
    m.position.y = 0.02;
    return m;
  }

  private addInkBox(
    parent: THREE.Group,
    w: number,
    h: number,
    d: number,
    x: number,
    y: number,
    z: number,
    mat: THREE.Material
  ): THREE.Mesh {
    const geo = new THREE.BoxGeometry(w, h, d);
    const mesh = new THREE.Mesh(geo, mat);
    mesh.position.set(x, y, z);
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    // 借鉴 harbor-skirmish：给所有 3D 剧场结构套上卡通深墨线描边
    const edges = new THREE.LineSegments(
      new THREE.EdgesGeometry(geo, 20),
      new THREE.LineBasicMaterial({ color: 0x090b10, transparent: true, opacity: 0.78 })
    );
    mesh.add(edges);
    parent.add(mesh);
    return mesh;
  }

  private buildArenaGeometry(corners: [number, number][]): void {
    const floorTex = this.sprites.getFloorTileTexture('MINE');
    floorTex.wrapS = THREE.RepeatWrapping;
    floorTex.wrapT = THREE.RepeatWrapping;
    floorTex.repeat.set(9, 6);

    this.floorMesh = new THREE.Mesh(
      new THREE.PlaneGeometry(22.4, 14.4),
      new THREE.MeshStandardMaterial({ map: floorTex, roughness: 0.92 })
    );
    this.floorMesh.rotation.x = -Math.PI / 2;
    this.floorMesh.receiveShadow = true;
    this.scene.add(this.floorMesh);

    this.stageArchitecture = new THREE.Group();
    const wallMat = new THREE.MeshStandardMaterial({ color: 0x222733, roughness: 0.88 });
    const trimMat = new THREE.MeshStandardMaterial({ color: 0x2f3646, roughness: 0.8 });
    this.wallMats.push(wallMat, trimMat);

    // 北/西/东三面墨线描边矮墙 + 墙顶石沿
    this.addInkBox(this.stageArchitecture, 23.0, 1.9, 0.85, 0, 0.95, -7.25, wallMat);
    this.addInkBox(this.stageArchitecture, 23.4, 0.28, 1.05, 0, 1.98, -7.25, trimMat);
    this.addInkBox(this.stageArchitecture, 0.85, 1.85, 15.0, -11.25, 0.92, 0, wallMat);
    this.addInkBox(this.stageArchitecture, 1.05, 0.25, 15.2, -11.25, 1.92, 0, trimMat);
    this.addInkBox(this.stageArchitecture, 0.85, 1.85, 15.0, 11.25, 0.92, 0, wallMat);
    this.addInkBox(this.stageArchitecture, 1.05, 0.25, 15.2, 11.25, 1.92, 0, trimMat);

    // 北墙中央大门立柱装饰
    this.addInkBox(this.stageArchitecture, 1.1, 2.7, 1.2, -2.5, 1.35, -7.1, trimMat);
    this.addInkBox(this.stageArchitecture, 1.1, 2.7, 1.2, 2.5, 1.35, -7.1, trimMat);
    this.addInkBox(this.stageArchitecture, 6.2, 0.55, 1.1, 0, 2.85, -7.1, trimMat);

    // 北墙中央动态公司招牌（挂在大门正上方，面向 2.5D 俯视角微倾）
    const signMat = new THREE.MeshBasicMaterial({
      map: this.sprites.getCompanySignboardTexture('elix', '🧪', '精灵药业', '炼金制药车间', 'SWAMP'),
      transparent: true
    });
    this.companySignMesh = new THREE.Mesh(new THREE.PlaneGeometry(7.8, 2.4), signMat);
    this.companySignMesh.position.set(0, 3.25, -6.52);
    this.companySignMesh.rotation.x = -0.18;
    this.stageArchitecture.add(this.companySignMesh);

    // 地板中央低饱和公司图标水印（克制透明，绝不遮挡战斗红圈）
    const emblemMat = new THREE.MeshBasicMaterial({
      map: this.sprites.getFloorEmblemTexture('elix', '🧪', '精灵药业', 'SWAMP'),
      transparent: true,
      opacity: 0.25,
      depthWrite: false
    });
    this.floorEmblemMesh = new THREE.Mesh(new THREE.PlaneGeometry(6.2, 6.2).rotateX(-Math.PI / 2), emblemMat);
    this.floorEmblemMesh.position.set(0, 0.018, -0.35);
    this.scene.add(this.floorEmblemMesh);

    // 四角墨线主题石柱 + 顶部发光火盆/骷髅灯/金球
    for (const [cx, cz] of corners) {
      this.addInkBox(this.stageArchitecture, 1.15, 2.4, 1.15, cx, 1.2, cz, trimMat);
      const topMat = new THREE.MeshStandardMaterial({
        color: 0xf97316,
        emissive: 0xea580c,
        emissiveIntensity: 1.6,
        roughness: 0.35
      });
      this.pillarTopMats.push(topMat);
      const brazier = new THREE.Mesh(new THREE.OctahedronGeometry(0.42, 0), topMat);
      brazier.position.set(cx, 2.75, cz);
      const edges = new THREE.LineSegments(
        new THREE.EdgesGeometry(brazier.geometry, 15),
        new THREE.LineBasicMaterial({ color: 0x090b10, transparent: true, opacity: 0.7 })
      );
      brazier.add(edges);
      this.stageArchitecture.add(brazier);
    }

    // 1v1 竞技场专属红金挂旗（仅 ARENA 主题显示）
    this.arenaBannerGroup = new THREE.Group();
    const bannerMat = new THREE.MeshStandardMaterial({ color: 0xb91c1c, roughness: 0.6 });
    const goldRodMat = new THREE.MeshStandardMaterial({ color: 0xfacc15, metalness: 0.5, roughness: 0.3 });
    for (const bx of [-6.2, -2.5, 2.5, 6.2]) {
      this.addInkBox(this.arenaBannerGroup, 1.1, 1.35, 0.14, bx, 1.25, -6.72, bannerMat);
      this.addInkBox(this.arenaBannerGroup, 1.32, 0.16, 0.2, bx, 1.96, -6.7, goldRodMat);
    }
    this.arenaBannerGroup.visible = false;
    this.stageArchitecture.add(this.arenaBannerGroup);

    this.scene.add(this.stageArchitecture);
  }

  private applyStageTheme(theme: StageTheme): void {
    this.currentTheme = theme;
    const floorTex = this.sprites.getFloorTileTexture(theme);
    floorTex.wrapS = THREE.RepeatWrapping;
    floorTex.wrapT = THREE.RepeatWrapping;
    floorTex.repeat.set(9, 6);
    const floorMat = this.floorMesh.material as THREE.MeshStandardMaterial;
    floorMat.map = floorTex;
    floorMat.needsUpdate = true;

    this.arenaBannerGroup.visible = theme === 'ARENA';

    if (theme === 'MINE') {
      this.scene.background = new THREE.Color(0x14171f);
      this.scene.fog = new THREE.FogExp2(0x16161d, 0.02);
      this.hemiLight.color.setHex(0xfde68a);
      this.hemiLight.groundColor.setHex(0x271b16);
      this.wallMats[0].color.setHex(0x242934);
      this.wallMats[1].color.setHex(0x323947);
      for (const m of this.pillarTopMats) {
        m.color.setHex(0xfb923c);
        m.emissive.setHex(0xea580c);
      }
    } else if (theme === 'SWAMP') {
      this.scene.background = new THREE.Color(0x10181a);
      this.scene.fog = new THREE.FogExp2(0x141322, 0.023);
      this.hemiLight.color.setHex(0xd8b4fe);
      this.hemiLight.groundColor.setHex(0x12231c);
      this.wallMats[0].color.setHex(0x1c2827);
      this.wallMats[1].color.setHex(0x2c2b3f);
      for (const m of this.pillarTopMats) {
        m.color.setHex(0xc084fc);
        m.emissive.setHex(0x9333ea);
      }
    } else if (theme === 'VAULT') {
      this.scene.background = new THREE.Color(0x18140d);
      this.scene.fog = new THREE.FogExp2(0x1b160e, 0.019);
      this.hemiLight.color.setHex(0xfef08a);
      this.hemiLight.groundColor.setHex(0x2e210d);
      this.wallMats[0].color.setHex(0x2b2418);
      this.wallMats[1].color.setHex(0x523f1e);
      for (const m of this.pillarTopMats) {
        m.color.setHex(0xfacc15);
        m.emissive.setHex(0xca8a04);
      }
    } else if (theme === 'HQ') {
      this.scene.background = new THREE.Color(0x0b101b);
      this.scene.fog = new THREE.FogExp2(0x0c1322, 0.018);
      this.hemiLight.color.setHex(0xbae6fd);
      this.hemiLight.groundColor.setHex(0x111827);
      this.wallMats[0].color.setHex(0x182235);
      this.wallMats[1].color.setHex(0x273652);
      for (const m of this.pillarTopMats) {
        m.color.setHex(0x38bdf8);
        m.emissive.setHex(0x0284c7);
      }
    } else {
      this.scene.background = new THREE.Color(0x1a1118);
      this.scene.fog = new THREE.FogExp2(0x1d1219, 0.017);
      this.hemiLight.color.setHex(0xfef08a);
      this.hemiLight.groundColor.setHex(0x3b1219);
      this.wallMats[0].color.setHex(0x331c24);
      this.wallMats[1].color.setHex(0x522a2a);
      for (const m of this.pillarTopMats) {
        m.color.setHex(0xfde047);
        m.emissive.setHex(0xd97706);
      }
    }
  }

  public onResize(): void {
    const w = this.container.clientWidth || window.innerWidth;
    const h = this.container.clientHeight || window.innerHeight;
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(w, h);
    this.particles.setViewportHeight(h);
  }

  public screenToGround(clientX: number, clientY: number): { x: number; z: number } {
    const rect = this.renderer.domElement.getBoundingClientRect();
    const ndc = new THREE.Vector2(
      ((clientX - rect.left) / rect.width) * 2 - 1,
      -((clientY - rect.top) / rect.height) * 2 + 1
    );
    this.raycaster.setFromCamera(ndc, this.camera);
    const out = new THREE.Vector3();
    this.raycaster.ray.intersectPlane(this.groundPlane, out);
    return { x: out.x, z: out.z };
  }

  public worldToScreen(x: number, y: number, z: number): { x: number; y: number } {
    const v = new THREE.Vector3(x, y, z).project(this.camera);
    const rect = this.renderer.domElement.getBoundingClientRect();
    return {
      x: (v.x * 0.5 + 0.5) * rect.width,
      y: (-v.y * 0.5 + 0.5) * rect.height
    };
  }

  private consumeVisualEvents(sim: CombatSim): void {
    while (sim.visualEvents.length > 0) {
      const ev = sim.visualEvents.shift()!;
      switch (ev.kind) {
        case 'ROOM_ENTER':
          this.decals.clear();
          this.debris.clear();
          this.stagePopAge = 0;
          this.particles.burst(0, 0.5, 0, ev.color, ev.count ?? 18, 7.5, 4.2, 0.65, 0.34, 0.35);
          break;
        case 'HIT_SPARK':
          this.particles.burst(ev.x, 0.9, ev.z, ev.color, ev.count ?? 5, 4.5, 3.6, 0.32, 0.24, 0.8);
          break;
        case 'CRIT_SPARK':
          this.particles.burst(ev.x, 1.0, ev.z, ev.color, ev.count ?? 12, 6.8, 5.2, 0.45, 0.34, 0.9);
          break;
        case 'SHIELD_BREAK':
          this.particles.burst(ev.x, 1.2, ev.z, 0xfde047, ev.count ?? 28, 9.5, 6.5, 0.72, 0.42, 0.95);
          this.decals.add(ev.x, ev.z, ev.radius ?? 2.4, 0xfacc15, 0.32, 5.5);
          break;
        case 'COIN_SHOWER':
          this.debris.spawn(ev.x, ev.z, 0xfacc15, Math.min(18, Math.max(5, Math.round((ev.count ?? 12) * 0.6))), true);
          this.particles.burst(ev.x, 0.9, ev.z, 0xfef08a, ev.count ?? 14, 5.5, 6.4, 0.6, 0.3, 1.0);
          break;
        case 'EXPLOSION':
          this.particles.burst(ev.x, 0.8, ev.z, ev.color, ev.count ?? 22, 8.2, 5.8, 0.58, 0.44, 0.6);
          this.decals.add(ev.x, ev.z, (ev.radius ?? 1.8) * 0.85, 0x0c0e14, 0.56, 6.0);
          break;
        case 'POISON_SPLAT':
          this.particles.burst(ev.x, 0.5, ev.z, 0x4ade80, ev.count ?? 14, 5.0, 3.2, 0.55, 0.34, 0.5);
          this.decals.add(ev.x, ev.z, ev.radius ?? 2.4, 0x15803d, 0.44, 6.0);
          break;
        case 'SLASH_SCAR':
          this.decals.add(ev.x, ev.z, ev.radius ?? 2.0, ev.color, 0.38, 5.5);
          break;
        case 'PROP_SMASH':
          this.debris.spawn(ev.x, ev.z, ev.color, ev.count ?? 10, false);
          this.particles.burst(ev.x, 0.7, ev.z, ev.color, 10, 6.0, 4.8, 0.48, 0.3, 0.9);
          break;
        case 'DASH_DUST':
          this.particles.burst(ev.x, 0.25, ev.z, ev.color, ev.count ?? 7, 3.2, 2.0, 0.36, 0.26, 0.2);
          break;
        case 'CIRCUIT_PULSE':
          this.particles.burst(ev.x, 1.0, ev.z, 0xfacc15, ev.count ?? 28, 10.5, 5.5, 0.75, 0.4, 0.4);
          this.decals.add(ev.x, ev.z, ev.radius ?? 4.2, 0x38bdf8, 0.36, 4.5);
          break;
      }
    }
  }

  public render(sim: CombatSim, dt: number): void {
    this.clockTime += dt;

    const nextTheme: StageTheme = sim.raidStageTheme;
    if (nextTheme !== this.currentTheme) {
      this.applyStageTheme(nextTheme);
    }

    // 同步北墙公司大招牌 & 地板中央公司水印
    const raidStock = sim.market.stocks[sim.raidStockId];
    if (raidStock) {
      const compKey = `${raidStock.id}_${nextTheme}`;
      if (compKey !== this.currentCompanyKey) {
        this.currentCompanyKey = compKey;
        const venue = getCompanyVenueName(raidStock.sector, raidStock.isFinalCompany);
        const sMat = this.companySignMesh.material as THREE.MeshBasicMaterial;
        sMat.map = this.sprites.getCompanySignboardTexture(raidStock.id, raidStock.icon, raidStock.name, venue, nextTheme);
        sMat.needsUpdate = true;

        const eMat = this.floorEmblemMesh.material as THREE.MeshBasicMaterial;
        eMat.map = this.sprites.getFloorEmblemTexture(raidStock.id, raidStock.icon, raidStock.name, nextTheme);
        eMat.needsUpdate = true;
      }
    }

    if (this.stagePopAge < 0.55) {
      this.stagePopAge += dt;
      const { sy } = evalPopSpring(this.stagePopAge / 0.55);
      this.stageArchitecture.scale.set(1, 0.75 + sy * 0.25, 1);
    } else {
      this.stageArchitecture.scale.set(1, 1, 1);
    }

    const inBulletTime = sim.phase === 'RAID_COMBAT' && sim.circuitBreakerTimer > 0;
    this.dirLight.intensity = inBulletTime ? 0.92 : 1.38;
    this.hemiLight.intensity = inBulletTime ? 1.22 : 0.85;
    const torchHex = inBulletTime
      ? 0x38bdf8
      : nextTheme === 'SWAMP'
        ? 0xa855f7
        : nextTheme === 'HQ'
          ? 0x38bdf8
          : nextTheme === 'VAULT'
            ? 0xfacc15
            : 0xf97316;
    for (let i = 0; i < this.torches.length; i++) {
      this.torches[i].color.setHex(torchHex);
      this.torches[i].intensity = 4.6 + Math.sin(this.clockTime * 7.5 + i * 1.7) * 0.9;
    }

    // 主题环境氛围微粒（极克制不脏屏）
    this.ambientDustAccum += dt;
    if (this.ambientDustAccum >= 0.24) {
      this.ambientDustAccum = 0;
      const ax = (Math.random() - 0.5) * 19;
      const az = (Math.random() - 0.5) * 11;
      if (nextTheme === 'MINE') {
        this.particles.emit(ax, 0.2, az, (Math.random() - 0.5) * 0.8, 1.3 + Math.random() * 0.9, (Math.random() - 0.5) * 0.6, 0xfb923c, 1.9, 0.2, -0.05);
      } else if (nextTheme === 'SWAMP') {
        this.particles.emit(ax, 0.35, az, (Math.random() - 0.5) * 0.7, 0.6 + Math.random() * 0.5, (Math.random() - 0.5) * 0.7, Math.random() < 0.5 ? 0xc084fc : 0x4ade80, 2.3, 0.24, -0.02);
      } else if (nextTheme === 'HQ') {
        this.particles.emit(ax, 0.2, az, 0, 1.4 + Math.random() * 0.8, 0, Math.random() < 0.5 ? 0x4ade80 : 0x38bdf8, 1.8, 0.22, -0.04);
      } else {
        this.particles.emit(ax, 3.6, az, (Math.random() - 0.5) * 0.9, -0.9 - Math.random() * 0.5, (Math.random() - 0.5) * 0.7, 0xfde047, 2.4, 0.22, 0.02);
      }
    }

    // 消费核心视觉事件并步进粒子/碎块/贴花池
    this.consumeVisualEvents(sim);
    this.particles.update(dt);
    this.debris.update(dt);
    this.decals.update(dt);

    // 相机微跟随与屏幕震动
    const shakeX = sim.screenShake > 0 ? (Math.random() - 0.5) * sim.screenShake * 1.6 : 0;
    const shakeZ = sim.screenShake > 0 ? (Math.random() - 0.5) * sim.screenShake * 1.6 : 0;
    this.camera.position.x = sim.hero.x * 0.18 + shakeX;
    this.camera.position.z = 14.8 + sim.hero.z * 0.12 + shakeZ;
    this.camera.lookAt(sim.hero.x * 0.15, 0, 0.5);

    // 同步纸片勇者：按真实移速平滑切换「4s 周期轻呼吸」vs「跑动体积守恒挤压拉伸」+ 平滑左右翻转
    this.heroGroup.position.set(sim.hero.x, 0, sim.hero.z);
    const dampK = 1 - Math.exp(-16 * dt);
    this.heroFacingSmooth += (sim.heroFacing - this.heroFacingSmooth) * dampK;
    const faceSign = this.heroFacingSmooth >= 0 ? Math.max(0.25, this.heroFacingSmooth) : Math.min(-0.25, this.heroFacingSmooth);

    const isMoving = sim.heroMoveSpeed > 0.65 && sim.phase === 'RAID_COMBAT';
    let sy = 1;
    let hopY = 0;
    if (isMoving) {
      const wave = Math.abs(Math.sin(this.clockTime * 11.5));
      sy = 0.94 + wave * 0.13;
      hopY = wave * 0.14;
      this.footDustAccum += dt;
      if (this.footDustAccum >= 0.24) {
        this.footDustAccum = 0;
        this.particles.emit(sim.hero.x, 0.12, sim.hero.z, (Math.random() - 0.5) * 1.2, 0.8, (Math.random() - 0.5) * 1.2, 0x94a3b8, 0.32, 0.2, 0.15);
      }
    } else {
      sy = 1 + Math.sin(this.clockTime * 1.6) * 0.028;
    }
    const sx = 1 / Math.sqrt(sy);
    this.heroMesh.scale.set(sx * faceSign, sy, 1);
    this.heroMesh.position.y = hopY;

    const w = sim.currentWeapon;
    const wStats = sim.currentWeaponStats;
    const ringMat = this.parryRing.material as THREE.MeshBasicMaterial;
    if (sim.phase === 'RAID_COMBAT' && sim.circuitBreakerTimer > 0) {
      this.parryRing.visible = true;
      ringMat.color.setHex(0xfacc15);
      const pulse = 1.15 + Math.sin(this.clockTime * 10) * 0.12;
      this.parryRing.scale.set(pulse, 1, pulse);
    } else if (sim.phase === 'RAID_COMBAT' && wStats.mutationTier === 'REDLINE_BERSERK') {
      this.parryRing.visible = true;
      ringMat.color.setHex(0xef4444);
      const pulse = 1.05 + Math.sin(this.clockTime * 14) * 0.1;
      this.parryRing.scale.set(pulse, 1, pulse);
    } else {
      this.parryRing.visible = false;
    }

    const wMat = this.weaponMesh.material as THREE.MeshStandardMaterial;
    const nextTex = this.sprites.getWeaponTexture(w.kind, wStats.isLimitFrenzy);
    if (wMat.map !== nextTex) {
      wMat.map = nextTex;
      wMat.needsUpdate = true;
    }
    wMat.emissive.setHex(
      wStats.isLimitFrenzy ? 0xb45309 : wStats.mutationTier === 'REDLINE_BERSERK' ? 0x991b1b : 0x000000
    );
    wMat.emissiveIntensity = wStats.isLimitFrenzy ? 1.15 : wStats.mutationTier === 'REDLINE_BERSERK' ? 0.85 : 0;

    let swingOffset = 0;
    if (sim.hero.swingVisualTimer > 0 && w.kind !== 'GUN') {
      const p = sim.hero.swingVisualTimer / 0.22;
      swingOffset = (sim.hero.swingCombo % 2 === 0 ? 1 : -1) * Math.sin(p * Math.PI) * 1.35;
    }
    this.weaponPivot.rotation.y = -sim.hero.aimAngle + swingOffset;
    const sc = wStats.visualScale;
    this.weaponMesh.scale.set(sc, sc, sc);

    if (sim.phase !== 'RAID_COMBAT') {
      this.clearDynamicCombatMeshes();
    } else {
      this.syncTelegraphs(sim);
      this.syncHazards(sim, dt);
      this.syncProps(sim, dt);
      this.syncEnemies(sim, dt);
      this.syncProjectiles(sim);
    }

    this.renderer.render(this.scene, this.camera);
  }

  public clearDynamicCombatMeshes(): void {
    for (const grp of this.telegraphMeshes.values()) {
      this.disposeObject3D(grp);
      this.scene.remove(grp);
    }
    this.telegraphMeshes.clear();

    for (const m of this.hazardMeshes.values()) {
      this.disposeObject3D(m);
      this.scene.remove(m);
    }
    this.hazardMeshes.clear();

    for (const grp of this.propMeshes.values()) {
      this.disposeObject3D(grp);
      this.scene.remove(grp);
    }
    this.propMeshes.clear();
    this.propPops.clear();

    for (const grp of this.enemyMeshes.values()) {
      this.disposeObject3D(grp);
      this.scene.remove(grp);
    }
    this.enemyMeshes.clear();
    this.enemyFacingSmooth.clear();

    for (const m of this.projMeshes.values()) {
      this.disposeObject3D(m);
      this.scene.remove(m);
    }
    this.projMeshes.clear();
  }

  /**
   * 释放动态实体独占的几何体与材质（保留 CartoonSpriteFactory 共享贴图缓存，彻底杜绝 GPU 内存增长）
   */
  private disposeObject3D(obj: THREE.Object3D): void {
    obj.traverse((child) => {
      const mesh = child as THREE.Mesh;
      if (mesh.geometry) {
        mesh.geometry.dispose();
      }
      if (mesh.material) {
        const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
        for (const mat of mats) {
          mat.dispose();
        }
      }
    });
  }

  private syncTelegraphs(sim: CombatSim): void {
    const activeIds = new Set<number>();
    for (const t of sim.telegraphs) {
      activeIds.add(t.id);
      const progress = Math.max(0.05, Math.min(1, t.elapsed / Math.max(0.01, t.duration)));
      let grp = this.telegraphMeshes.get(t.id);
      if (!grp) {
        grp = new THREE.Group();
        if (t.shape === 'CIRCLE') {
          const outer = new THREE.Mesh(
            new THREE.RingGeometry(Math.max(0.1, t.radius - 0.14), t.radius, 36).rotateX(-Math.PI / 2),
            new THREE.MeshBasicMaterial({ color: t.color, transparent: true, opacity: 0.92, side: THREE.DoubleSide })
          );
          const fill = new THREE.Mesh(
            new THREE.CircleGeometry(t.radius, 36).rotateX(-Math.PI / 2),
            new THREE.MeshBasicMaterial({ color: t.color, transparent: true, opacity: 0.32, side: THREE.DoubleSide, depthWrite: false })
          );
          fill.name = 'fill';
          grp.add(outer, fill);
        } else if (t.shape === 'LINE') {
          const baseGeo = new THREE.PlaneGeometry(t.length, t.width);
          baseGeo.rotateX(-Math.PI / 2);
          baseGeo.translate(t.length / 2, 0, 0);
          const outer = new THREE.Mesh(
            baseGeo,
            new THREE.MeshBasicMaterial({ color: t.color, transparent: true, opacity: 0.25, side: THREE.DoubleSide, depthWrite: false })
          );
          const fillGeo = new THREE.PlaneGeometry(t.length, t.width);
          fillGeo.rotateX(-Math.PI / 2);
          fillGeo.translate(t.length / 2, 0.01, 0);
          const fill = new THREE.Mesh(
            fillGeo,
            new THREE.MeshBasicMaterial({ color: t.color, transparent: true, opacity: 0.56, side: THREE.DoubleSide, depthWrite: false })
          );
          fill.name = 'fill';
          grp.add(outer, fill);
        } else {
          // CONE 扇形预警
          const outerGeo = new THREE.CircleGeometry(t.radius, 24, -t.width / 2, t.width).rotateX(-Math.PI / 2);
          const outer = new THREE.Mesh(
            outerGeo,
            new THREE.MeshBasicMaterial({ color: t.color, transparent: true, opacity: 0.26, side: THREE.DoubleSide, depthWrite: false })
          );
          const fillGeo = new THREE.CircleGeometry(t.radius, 24, -t.width / 2, t.width).rotateX(-Math.PI / 2);
          const fill = new THREE.Mesh(
            fillGeo,
            new THREE.MeshBasicMaterial({ color: t.color, transparent: true, opacity: 0.54, side: THREE.DoubleSide, depthWrite: false })
          );
          fill.name = 'fill';
          grp.add(outer, fill);
        }
        grp.position.set(t.x, 0.055, t.z);
        grp.rotation.y = -t.angle;
        this.scene.add(grp);
        this.telegraphMeshes.set(t.id, grp);
      }

      const fill = grp.getObjectByName('fill');
      if (fill) {
        if (t.shape === 'LINE') {
          fill.scale.set(progress, 1, 1);
        } else {
          fill.scale.set(progress, 1, progress);
        }
      }
    }

    for (const [id, grp] of this.telegraphMeshes) {
      if (!activeIds.has(id)) {
        this.disposeObject3D(grp);
        this.scene.remove(grp);
        this.telegraphMeshes.delete(id);
      }
    }
  }

  private syncHazards(sim: CombatSim, dt: number): void {
    const activeIds = new Set<number>();
    for (const hz of sim.hazards) {
      activeIds.add(hz.id);
      let mesh = this.hazardMeshes.get(hz.id);
      if (!mesh) {
        if (hz.kind === 'GOLD_COIN') {
          mesh = new THREE.Mesh(
            new THREE.CylinderGeometry(0.45, 0.45, 0.16, 16).rotateX(Math.PI / 2),
            new THREE.MeshStandardMaterial({ color: 0xfacc15, emissive: 0xd97706, emissiveIntensity: 0.7, metalness: 0.5, roughness: 0.25 })
          );
          mesh.position.set(hz.x, 0.55, hz.z);
        } else {
          const col = hz.kind === 'LAVA' ? 0xf97316 : 0x22c55e;
          mesh = new THREE.Mesh(
            new THREE.CircleGeometry(hz.radius, 28).rotateX(-Math.PI / 2),
            new THREE.MeshBasicMaterial({ color: col, transparent: true, opacity: 0.45, side: THREE.DoubleSide, depthWrite: false })
          );
          mesh.position.set(hz.x, 0.04, hz.z);
        }
        this.scene.add(mesh);
        this.hazardMeshes.set(hz.id, mesh);
      }
      if (hz.kind === 'GOLD_COIN') {
        mesh.rotation.y += dt * 4.5;
        mesh.position.y = 0.5 + Math.sin(this.clockTime * 6 + hz.id) * 0.12;
      } else {
        const mat = mesh.material as THREE.MeshBasicMaterial;
        mat.opacity = Math.min(0.46, (hz.ttl / Math.max(0.1, hz.maxTtl)) * 0.55);
      }
    }

    for (const [id, mesh] of this.hazardMeshes) {
      if (!activeIds.has(id)) {
        this.disposeObject3D(mesh);
        this.scene.remove(mesh);
        this.hazardMeshes.delete(id);
      }
    }
  }

  private syncProps(sim: CombatSim, dt: number): void {
    const activeIds = new Set<number>();
    for (const p of sim.props) {
      if (!p.alive) continue;
      activeIds.add(p.id);
      let grp = this.propMeshes.get(p.id);
      if (!grp) {
        grp = new THREE.Group();
        grp.add(this.createContactShadow(1.65));
        // 设施脚下极简红/绿微光圈（砸盘=红圈，护盘=绿圈；零浮空文字不挡战斗视野）
        const ringColor = p.friendly ? 0x4ade80 : 0xef4444;
        const ring = new THREE.Mesh(
          new THREE.RingGeometry(p.radius + 0.08, p.radius + 0.32, 32).rotateX(-Math.PI / 2),
          new THREE.MeshBasicMaterial({
            color: ringColor,
            transparent: true,
            opacity: 0.65,
            side: THREE.DoubleSide,
            depthWrite: false
          })
        );
        ring.position.y = 0.04;
        ring.name = 'propRing';
        grp.add(ring);
        const geo = new THREE.PlaneGeometry(1.75, 1.75);
        geo.translate(0, 0.88, 0);
        const mat = new THREE.MeshStandardMaterial({
          map: this.sprites.getPropTexture(p.kind),
          transparent: true,
          alphaTest: 0.45,
          side: THREE.DoubleSide
        });
        const m = new THREE.Mesh(geo, mat);
        m.rotation.x = -0.38;
        m.castShadow = true;
        grp.add(m);
        this.scene.add(grp);
        this.propMeshes.set(p.id, grp);
        this.propPops.set(p.id, { age: 0, dur: 0.48 });
      }
      grp.position.set(p.x, 0, p.z);
      const ringObj = grp.getObjectByName('propRing') as THREE.Mesh | undefined;
      if (ringObj) {
        const rMat = ringObj.material as THREE.MeshBasicMaterial;
        rMat.opacity = 0.42 + (Math.sin(this.clockTime * 4.5 + p.id) * 0.5 + 0.5) * 0.34;
      }
      const pop = this.propPops.get(p.id);
      if (pop && pop.age < pop.dur) {
        pop.age += dt;
        const { sy, sxz } = evalPopSpring(pop.age / pop.dur);
        grp.scale.set(sxz, sy, sxz);
      } else {
        grp.scale.set(1, 1, 1);
      }
    }

    for (const [id, grp] of this.propMeshes) {
      if (!activeIds.has(id)) {
        this.disposeObject3D(grp);
        this.scene.remove(grp);
        this.propMeshes.delete(id);
        this.propPops.delete(id);
      }
    }
  }

  private syncEnemies(sim: CombatSim, dt: number): void {
    const activeIds = new Set<number>();
    const dampK = 1 - Math.exp(-12 * dt);

    for (const e of sim.enemies) {
      activeIds.add(e.id);
      let grp = this.enemyMeshes.get(e.id);
      if (!grp) {
        grp = new THREE.Group();
        const isBoss = isBossKind(e.kind);
        const sz = isBoss
          ? e.kind === 'BOSS_RIVAL'
            ? 2.75
            : e.kind === 'BOSS_SHORT_HUNTER'
              ? 3.15
              : 3.45
          : e.kind === 'MARKET_GUARD'
            ? 2.25
            : e.kind === 'GOLD_GOLEM'
              ? 1.96
              : e.kind === 'MINER' || e.kind === 'SKELETON' || e.kind === 'VAULT_GUNNER'
                ? 1.75
                : 1.5;
        grp.add(this.createContactShadow(sz * 0.92));

        const geo = new THREE.PlaneGeometry(sz, sz);
        geo.translate(0, sz * 0.5, 0);
        const tex =
          e.kind === 'BOSS_RIVAL'
            ? this.sprites.getRivalTexture(e.rivalCapeColor ?? '#ef4444')
            : this.sprites.getEnemyTexture(e.kind);
        const mat = new THREE.MeshStandardMaterial({
          map: tex,
          transparent: true,
          alphaTest: 0.45,
          side: THREE.DoubleSide
        });
        const mesh = new THREE.Mesh(geo, mat);
        mesh.rotation.x = -0.38;
        mesh.castShadow = true;
        mesh.name = 'body';
        grp.add(mesh);

        if (isBoss) {
          const shieldColor = e.kind === 'BOSS_SHORT_HUNTER' ? 0xc084fc : 0xfacc15;
          const shieldSphere = new THREE.Mesh(
            new THREE.RingGeometry(1.6, 2.0, 36).rotateX(-Math.PI / 2),
            new THREE.MeshBasicMaterial({ color: shieldColor, side: THREE.DoubleSide, transparent: true, opacity: 0.88 })
          );
          shieldSphere.position.y = 0.08;
          shieldSphere.name = 'goldShield';
          shieldSphere.visible = false;
          grp.add(shieldSphere);
        }

        this.scene.add(grp);
        this.enemyMeshes.set(e.id, grp);
        this.enemyFacingSmooth.set(e.id, 1);
      }

      grp.position.set(e.x, 0, e.z);
      const body = grp.getObjectByName('body') as THREE.Mesh;
      const mat = body.material as THREE.MeshStandardMaterial;
      mat.emissive.setHex(e.hitFlash > 0 ? 0xffffff : 0x000000);
      mat.emissiveIntensity = e.hitFlash > 0 ? 0.9 : 0;

      const curFace = this.enemyFacingSmooth.get(e.id) ?? 1;
      const targetFace = e.facing ?? 1;
      const nextFace = curFace + (targetFace - curFace) * dampK;
      this.enemyFacingSmooth.set(e.id, nextFace);
      const faceSign = nextFace >= 0 ? Math.max(0.25, nextFace) : Math.min(-0.25, nextFace);

      // 眩晕被砸扁 / 受击微弹 / 正常体积守恒呼吸步行
      if (e.stunTimer > 0) {
        body.scale.set(1.38 * faceSign, 0.42, 1);
      } else if (e.hitFlash > 0) {
        body.scale.set(1.14 * faceSign, 0.88, 1);
      } else {
        const sy = 1 + Math.sin(this.clockTime * 6.5 + e.id * 1.3) * 0.055;
        const sx = 1 / Math.sqrt(sy);
        body.scale.set(sx * faceSign, sy, 1);
      }

      const gs = grp.getObjectByName('goldShield');
      if (gs) {
        gs.visible = !!(e.goldShieldHp && e.goldShieldHp > 0);
        if (gs.visible) gs.rotation.z += dt * 1.8;
      }
    }

    for (const [id, grp] of this.enemyMeshes) {
      if (!activeIds.has(id)) {
        this.disposeObject3D(grp);
        this.scene.remove(grp);
        this.enemyMeshes.delete(id);
        this.enemyFacingSmooth.delete(id);
      }
    }
  }

  private syncProjectiles(sim: CombatSim): void {
    const activeIds = new Set<number>();
    for (const p of sim.projectiles) {
      activeIds.add(p.id);
      let mesh = this.projMeshes.get(p.id);
      if (!mesh) {
        let geo: THREE.BufferGeometry;
        let mat: THREE.Material;
        if (p.kind === 'SLASH_WAVE') {
          geo = new THREE.RingGeometry(1.25, 2.45, 20, 1, -0.95, 1.9).rotateX(-Math.PI / 2);
          mat = new THREE.MeshBasicMaterial({ color: 0xfde047, side: THREE.DoubleSide });
        } else if (p.kind === 'ROCKET') {
          geo = new THREE.ConeGeometry(0.32, 1.1, 10).rotateZ(-Math.PI / 2);
          mat = new THREE.MeshBasicMaterial({ color: 0x38bdf8 });
        } else if (p.kind === 'ANVIL_DROP' || p.kind === 'HOLY_PILLAR') {
          geo = new THREE.RingGeometry(0.2, p.radius, 32).rotateX(-Math.PI / 2);
          mat = new THREE.MeshBasicMaterial({ color: 0xfacc15, transparent: true, opacity: 0.68, side: THREE.DoubleSide });
        } else {
          geo = new THREE.SphereGeometry(p.fromHero ? 0.34 : 0.38, 12, 12);
          mat = new THREE.MeshBasicMaterial({ color: p.fromHero ? 0xfb923c : 0xf43f5e });
        }
        mesh = new THREE.Mesh(geo, mat);
        this.scene.add(mesh);
        this.projMeshes.set(p.id, mesh);
      }
      mesh.position.set(p.x, p.kind === 'GRENADE' || p.kind === 'ROCKET' || p.kind === 'FIREBALL' ? 0.55 : 0.08, p.z);
      if (p.kind === 'SLASH_WAVE' || p.kind === 'ROCKET') {
        mesh.rotation.y = -Math.atan2(p.vz, p.vx);
      }
    }

    for (const [id, mesh] of this.projMeshes) {
      if (!activeIds.has(id)) {
        this.disposeObject3D(mesh);
        this.scene.remove(mesh);
        this.projMeshes.delete(id);
      }
    }
  }
}
