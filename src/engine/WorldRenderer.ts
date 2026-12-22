import { Application, Container, Graphics, Text, TextStyle } from 'pixi.js';
import { BloomFilter, GlowFilter } from 'pixi-filters';
import type { EnemyType, PlaceConfig } from '../types/game';
import { BossRenderer } from './BossRenderer';

export interface RenderEnemy {
  id: number;
  type: EnemyType;
  x: number;
  y: number;
  radius: number;
  hp: number;
  maxHp: number;
  hitFlash: number;
  age: number;
  isSplitChild: boolean;
}

export interface RenderBullet {
  x: number;
  y: number;
  vx: number;
  vy: number;
  fromEnemy: boolean;
  color: number;
  radius: number;
}

export interface RenderGem {
  x: number;
  y: number;
  value: number;
  pulse: number;
}

export interface RenderParticle {
  x: number;
  y: number;
  color: number;
  size: number;
  alpha: number;
}

export interface RenderFloatingText {
  text: string;
  x: number;
  y: number;
  color: number;
  alpha: number;
  scale: number;
}

export interface RenderSlowZone {
  x: number;
  y: number;
  radius: number;
  alpha: number;
  color: number;
}

export interface RenderWorldState {
  playerX: number;
  playerY: number;
  playerVx: number;
  playerVy: number;
  playerAimAngle: number;
  playerHitFlash: number;
  playerInvuln: number;
  playerDashing: boolean;
  dashTrail: Array<{ x: number; y: number; alpha: number }>;
  muzzleFlash: number;
  duckPositions: Array<{ x: number; y: number }>;
  dronePositions: Array<{ x: number; y: number }>;
  cutScopeWaveRadius: number;
  cutScopeWaveAlpha: number;
  enemies: readonly RenderEnemy[];
  bullets: readonly RenderBullet[];
  gems: readonly RenderGem[];
  particles: readonly RenderParticle[];
  floatingTexts: readonly RenderFloatingText[];
  slowZones: readonly RenderSlowZone[];
  midBoss: { active: boolean; x: number; y: number; hp: number; maxHp: number; pulse: number; hitFlash: number };
  boss: { active: boolean; x: number; y: number; hp: number; maxHp: number; color: number; warningAlpha: number };
  arenaRadius: number;
  maxArenaRadius: number;
  submitPortal: { active: boolean; x: number; y: number; pulse: number };
  place: PlaceConfig;
  placeTransitionAlpha: number;
  darkenAlpha: number;
  shakeOffsetX: number;
  shakeOffsetY: number;
  elapsed: number;
}

export class WorldRenderer {
  private app!: Application;
  private rootContainer = new Container();
  private worldContainer = new Container();
  private floorGfx = new Graphics();
  private zoneGfx = new Graphics();
  private shadowGfx = new Graphics();
  private gemGfx = new Graphics();
  private enemyGfx = new Graphics();
  private bulletGfx = new Graphics();
  private playerGfx = new Graphics();
  private particleGfx = new Graphics();
  private overlayGfx = new Graphics();
  private floatingTextPool: Text[] = [];
  private submitLabel!: Text;
  readonly bossRenderer = new BossRenderer();

  private glowFilter: GlowFilter | null = null;
  private bloomFilter: BloomFilter | null = null;
  private lowQualityMode = false;
  private reducedMotion = false;
  private slowFrames = 0;
  private perfChecked = false;
  private currentPlaceId = '';

  async init(mount: HTMLElement): Promise<void> {
    this.reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    const isSmallDevice = window.innerWidth < 768 || (navigator.hardwareConcurrency && navigator.hardwareConcurrency <= 4);
    this.lowQualityMode = Boolean(isSmallDevice);

    this.app = new Application();
    await this.app.init({
      background: 0x070914,
      resizeTo: window,
      antialias: !this.lowQualityMode,
      resolution: Math.min(window.devicePixelRatio || 1, this.lowQualityMode ? 1.25 : 2),
      autoDensity: true,
      powerPreference: 'high-performance',
    });

    this.app.canvas.style.display = 'block';
    this.app.canvas.style.width = '100%';
    this.app.canvas.style.height = '100%';
    mount.appendChild(this.app.canvas);

    this.worldContainer.addChild(
      this.floorGfx,
      this.zoneGfx,
      this.shadowGfx,
      this.gemGfx,
      this.enemyGfx,
      this.bossRenderer.container,
      this.bulletGfx,
      this.playerGfx,
      this.particleGfx,
      this.overlayGfx
    );

    const submitStyle = new TextStyle({
      fontFamily: "'Space Grotesk', system-ui, sans-serif",
      fontSize: 18,
      fontWeight: '700',
      fill: 0x070914,
      letterSpacing: 1.5,
    });
    this.submitLabel = new Text({ text: 'SUBMIT', style: submitStyle });
    this.submitLabel.anchor.set(0.5);
    this.submitLabel.visible = false;
    this.worldContainer.addChild(this.submitLabel);

    for (let i = 0; i < 42; i++) {
      const t = new Text({
        text: '',
        style: new TextStyle({
          fontFamily: "'Space Grotesk', system-ui, sans-serif",
          fontSize: 15,
          fontWeight: '700',
          fill: 0xffffff,
        }),
      });
      t.anchor.set(0.5);
      t.visible = false;
      this.floatingTextPool.push(t);
      this.worldContainer.addChild(t);
    }

    this.rootContainer.addChild(this.worldContainer);
    this.app.stage.addChild(this.rootContainer);

    this.applyQualityFilters();
  }

  private applyQualityFilters(): void {
    if (this.lowQualityMode) {
      // Lower glow quality automatically on slow phones
      this.glowFilter = new GlowFilter({
        distance: 8,
        outerStrength: 1.1,
        innerStrength: 0,
        color: 0x22d3ee,
        quality: 0.05,
      });
      this.playerGfx.filters = [this.glowFilter];
      this.bulletGfx.filters = [];
    } else {
      this.glowFilter = new GlowFilter({
        distance: 14,
        outerStrength: 1.6,
        innerStrength: 0.2,
        color: 0x22d3ee,
        quality: 0.12,
      });
      this.bloomFilter = new BloomFilter({
        strength: 1.4,
        quality: 3,
      });
      this.playerGfx.filters = [this.glowFilter];
      this.bulletGfx.filters = [this.bloomFilter];
    }
  }

  checkAdaptiveQuality(dt: number): void {
    if (this.perfChecked || this.lowQualityMode) return;
    if (dt > 0.03) {
      this.slowFrames++;
      if (this.slowFrames >= 18) {
        this.lowQualityMode = true;
        this.perfChecked = true;
        this.applyQualityFilters();
      }
    } else {
      this.slowFrames = Math.max(0, this.slowFrames - 1);
    }
  }

  render(state: RenderWorldState): void {
    const w = this.app.screen.width;
    const h = this.app.screen.height;

    const shakeScale = this.reducedMotion ? 0.15 : 1;
    const camX = w / 2 - state.playerX + state.shakeOffsetX * shakeScale;
    const camY = h / 2 - state.playerY + state.shakeOffsetY * shakeScale;
    this.worldContainer.position.set(camX, camY);

    if (this.currentPlaceId !== state.place.id) {
      this.currentPlaceId = state.place.id;
      this.app.renderer.background.color = state.place.bgColor;
    }

    this.drawFloor(state, w, h);
    this.drawZonesAndSubmit(state);
    this.drawShadows(state);
    this.drawGems(state);
    this.drawEnemiesAndMidBoss(state);
    this.drawBullets(state);
    this.drawPlayerAndAllies(state);
    this.drawParticles(state);
    this.drawFloatingTexts(state);
    this.drawWorldOverlays(state, w, h);

    if (state.boss.active) {
      this.bossRenderer.container.position.set(state.boss.x, state.boss.y);
    }
  }

  private drawFloor(state: RenderWorldState, w: number, h: number): void {
    this.floorGfx.clear();
    const grid = 96;
    const startX = Math.floor((state.playerX - w * 0.7) / grid) * grid;
    const endX = state.playerX + w * 0.7;
    const startY = Math.floor((state.playerY - h * 0.7) / grid) * grid;
    const endY = state.playerY + h * 0.7;

    // Subtle parallax secondary grid
    const pxOffset = this.reducedMotion ? 0 : state.playerX * 0.15;
    const pyOffset = this.reducedMotion ? 0 : state.playerY * 0.15;

    for (let x = startX; x <= endX; x += grid) {
      this.floorGfx.moveTo(x, startY);
      this.floorGfx.lineTo(x, endY);
    }
    for (let y = startY; y <= endY; y += grid) {
      this.floorGfx.moveTo(startX, y);
      this.floorGfx.lineTo(endX, y);
    }
    this.floorGfx.stroke({ color: state.place.gridColor, width: 1, alpha: 0.75 });

    // Place-specific layered floor motifs
    const motifStep = 288;
    const mStartX = Math.floor((state.playerX - w * 0.8) / motifStep) * motifStep;
    const mStartY = Math.floor((state.playerY - h * 0.8) / motifStep) * motifStep;

    for (let x = mStartX; x <= endX + motifStep; x += motifStep) {
      for (let y = mStartY; y <= endY + motifStep; y += motifStep) {
        const mx = x - (pxOffset % motifStep) * 0.2;
        const my = y - (pyOffset % motifStep) * 0.2;
        if (state.place.id === 'bedroom') {
          // Warm desk lamp pools + notebook margin dots
          this.floorGfx.circle(mx + 60, my + 60, 44);
          this.floorGfx.fill({ color: 0xfacc15, alpha: 0.035 });
          this.floorGfx.rect(mx - 40, my - 40, 80, 52);
          this.floorGfx.stroke({ color: state.place.accentColor, width: 1, alpha: 0.14 });
        } else if (state.place.id === 'hall') {
          // Hackathon table bays & power lanes
          this.floorGfx.roundRect(mx - 64, my - 28, 128, 56, 8);
          this.floorGfx.stroke({ color: 0x22d3ee, width: 1.2, alpha: 0.16 });
          this.floorGfx.circle(mx, my, 6);
          this.floorGfx.fill({ color: 0x22d3ee, alpha: 0.18 });
        } else {
          // Demo stage spotlight rings
          this.floorGfx.circle(mx, my, 52);
          this.floorGfx.stroke({ color: 0xff4d6d, width: 1.4, alpha: 0.18 });
          this.floorGfx.circle(mx, my, 20);
          this.floorGfx.fill({ color: 0x8b5cf6, alpha: 0.06 });
        }
      }
    }

    // Arena boundary ring (shrinks if boss uses shrinking_arena!)
    this.floorGfx.circle(0, 0, state.arenaRadius);
    this.floorGfx.stroke({
      color: state.arenaRadius < state.maxArenaRadius - 20 ? 0xff4d6d : state.place.accentColor,
      width: 3,
      alpha: 0.55,
    });
  }

  private drawZonesAndSubmit(state: RenderWorldState): void {
    this.zoneGfx.clear();

    // Slow zones (Wi-Fi static or boss slow zone)
    for (const z of state.slowZones) {
      this.zoneGfx.circle(z.x, z.y, z.radius);
      this.zoneGfx.fill({ color: z.color, alpha: 0.11 * z.alpha });
      this.zoneGfx.circle(z.x, z.y, z.radius);
      this.zoneGfx.stroke({ color: z.color, width: 2, alpha: 0.55 * z.alpha });
      this.zoneGfx.circle(z.x, z.y, z.radius * (0.45 + 0.35 * Math.sin(state.elapsed * 5)));
      this.zoneGfx.stroke({ color: z.color, width: 1.2, alpha: 0.4 * z.alpha });
    }

    // Cut Scope shockwave
    if (state.cutScopeWaveAlpha > 0.01) {
      this.zoneGfx.circle(state.playerX, state.playerY, state.cutScopeWaveRadius);
      this.zoneGfx.stroke({ color: 0xff4d6d, width: 4, alpha: state.cutScopeWaveAlpha });
    }

    // Glowing SUBMIT button portal
    if (state.submitPortal.active) {
      const { x, y, pulse } = state.submitPortal;
      const r = 64 + Math.sin(pulse * 5) * 6;
      this.zoneGfx.circle(x, y, r * 1.45);
      this.zoneGfx.fill({ color: 0x22d3ee, alpha: 0.14 });
      this.zoneGfx.roundRect(x - 68, y - 28, 136, 56, 14);
      this.zoneGfx.fill({ color: 0x22d3ee, alpha: 0.94 });
      this.zoneGfx.roundRect(x - 74, y - 34, 148, 68, 18);
      this.zoneGfx.stroke({ color: 0xfacc15, width: 3, alpha: 0.9 });
      this.submitLabel.visible = true;
      this.submitLabel.position.set(x, y);
      this.submitLabel.scale.set(1 + Math.sin(pulse * 5) * 0.05);
    } else {
      this.submitLabel.visible = false;
    }
  }

  private drawShadows(state: RenderWorldState): void {
    this.shadowGfx.clear();
    // Soft ground shadow under player
    this.shadowGfx.ellipse(state.playerX, state.playerY + 14, 15, 7);
    this.shadowGfx.fill({ color: 0x020308, alpha: 0.55 });

    for (const e of state.enemies) {
      this.shadowGfx.ellipse(e.x, e.y + e.radius * 0.85, e.radius * 0.85, e.radius * 0.36);
      this.shadowGfx.fill({ color: 0x020308, alpha: 0.45 });
    }

    if (state.midBoss.active) {
      this.shadowGfx.ellipse(state.midBoss.x, state.midBoss.y + 34, 38, 14);
      this.shadowGfx.fill({ color: 0x020308, alpha: 0.55 });
    }
  }

  private drawGems(state: RenderWorldState): void {
    this.gemGfx.clear();
    for (const g of state.gems) {
      const s = 6 + Math.sin(g.pulse) * 1.1;
      this.gemGfx.poly([g.x, g.y - s, g.x + s * 0.8, g.y, g.x, g.y + s, g.x - s * 0.8, g.y]);
      this.gemGfx.fill({ color: 0xfacc15, alpha: 0.95 });
      this.gemGfx.circle(g.x, g.y, s * 1.4);
      this.gemGfx.fill({ color: 0xfacc15, alpha: 0.16 });
    }
  }

  private drawEnemiesAndMidBoss(state: RenderWorldState): void {
    this.enemyGfx.clear();

    for (const e of state.enemies) {
      const flash = e.hitFlash > 0.1;
      const r = e.radius;

      if (e.type === 'bug') {
        // Coral jagged beetle diamond + antennae
        const col = flash ? 0xffffff : 0xff4d6d;
        this.enemyGfx.poly([
          e.x, e.y - r * 1.15,
          e.x + r, e.y,
          e.x, e.y + r * 1.15,
          e.x - r, e.y,
        ]);
        this.enemyGfx.fill({ color: col });
        this.enemyGfx.moveTo(e.x - r * 0.5, e.y - r * 0.7);
        this.enemyGfx.lineTo(e.x - r * 0.95, e.y - r * 1.35);
        this.enemyGfx.moveTo(e.x + r * 0.5, e.y - r * 0.7);
        this.enemyGfx.lineTo(e.x + r * 0.95, e.y - r * 1.35);
        this.enemyGfx.stroke({ color: col, width: 2 });
      } else if (e.type === 'notification') {
        // Fast orange-coral notification ping badge
        const col = flash ? 0xffffff : 0xf97316;
        this.enemyGfx.circle(e.x, e.y, r);
        this.enemyGfx.fill({ color: col });
        this.enemyGfx.circle(e.x + r * 0.45, e.y - r * 0.45, r * 0.36);
        this.enemyGfx.fill({ color: 0xfacc15 });
      } else if (e.type === 'scope_creep') {
        // Expanding violet hexagon with warning ring
        const col = flash ? 0xffffff : 0xc026d3;
        const pts: number[] = [];
        for (let k = 0; k < 6; k++) {
          const a = (k / 6) * Math.PI * 2 + e.age * 0.7;
          pts.push(e.x + Math.cos(a) * r, e.y + Math.sin(a) * r);
        }
        this.enemyGfx.poly(pts);
        this.enemyGfx.fill({ color: col, alpha: 0.88 });
        this.enemyGfx.poly(pts);
        this.enemyGfx.stroke({ color: 0xf472b6, width: 2 });
      } else {
        // merge_conflict: twin-forked chevron
        const col = flash ? 0xffffff : e.isSplitChild ? 0xfb7185 : 0xfb923c;
        this.enemyGfx.poly([
          e.x - r, e.y - r * 0.9,
          e.x - r * 0.25, e.y - r * 0.9,
          e.x, e.y - r * 0.15,
          e.x + r * 0.25, e.y - r * 0.9,
          e.x + r, e.y - r * 0.9,
          e.x + r * 0.35, e.y + r * 0.2,
          e.x + r * 0.35, e.y + r,
          e.x - r * 0.35, e.y + r,
          e.x - r * 0.35, e.y + r * 0.2,
        ]);
        this.enemyGfx.fill({ color: col });
      }
    }

    // Mid-boss: "Wi-Fi Down"
    if (state.midBoss.active) {
      const mb = state.midBoss;
      const col = mb.hitFlash > 0.1 ? 0xffffff : 0xff4d6d;
      const pulseR = 40 + Math.sin(mb.pulse * 4) * 6;
      this.enemyGfx.circle(mb.x, mb.y, pulseR);
      this.enemyGfx.fill({ color: 0xff4d6d, alpha: 0.14 });

      // Broken Wi-Fi arcs
      for (let ring = 1; ring <= 3; ring++) {
        const rr = ring * 14;
        this.enemyGfx.arc(mb.x, mb.y + 12, rr, -Math.PI * 0.8, -Math.PI * 0.2);
        this.enemyGfx.stroke({ color: col, width: 4 });
      }
      // Slash across Wi-Fi symbol
      this.enemyGfx.moveTo(mb.x - 28, mb.y - 24);
      this.enemyGfx.lineTo(mb.x + 28, mb.y + 24);
      this.enemyGfx.stroke({ color: 0xfacc15, width: 4 });
    }
  }

  private drawBullets(state: RenderWorldState): void {
    this.bulletGfx.clear();
    for (const b of state.bullets) {
      this.bulletGfx.circle(b.x, b.y, b.radius);
      this.bulletGfx.fill({ color: b.color });
      if (!b.fromEnemy) {
        this.bulletGfx.circle(b.x - b.vx * 0.012, b.y - b.vy * 0.012, b.radius * 0.7);
        this.bulletGfx.fill({ color: 0x8b5cf6, alpha: 0.5 });
      }
    }
  }

  private drawPlayerAndAllies(state: RenderWorldState): void {
    this.playerGfx.clear();

    // Dash trail
    for (const t of state.dashTrail) {
      this.playerGfx.circle(t.x, t.y, 13);
      this.playerGfx.fill({ color: 0x22d3ee, alpha: t.alpha * 0.4 });
    }

    // Orbiting Rubber Ducks
    for (const d of state.duckPositions) {
      this.playerGfx.circle(d.x, d.y, 10);
      this.playerGfx.fill({ color: 0xfde047 });
      this.playerGfx.poly([d.x + 8, d.y - 2, d.x + 15, d.y, d.x + 8, d.y + 2]);
      this.playerGfx.fill({ color: 0xf97316 });
    }

    // AI Teammate drones
    for (const dr of state.dronePositions) {
      this.playerGfx.poly([
        dr.x, dr.y - 9,
        dr.x + 9, dr.y,
        dr.x, dr.y + 9,
        dr.x - 9, dr.y,
      ]);
      this.playerGfx.fill({ color: 0xa78bfa });
      this.playerGfx.circle(dr.x, dr.y, 4);
      this.playerGfx.fill({ color: 0x22d3ee });
    }

    // Player squash & stretch from velocity
    const speed = Math.hypot(state.playerVx, state.playerVy);
    const stretch = state.playerDashing ? 1.28 : 1 + Math.min(0.14, speed / 1800);
    const squash = 1 / Math.sqrt(stretch);
    const moveAngle = speed > 15 ? Math.atan2(state.playerVy, state.playerVx) : state.playerAimAngle;

    const blinkSkip = state.playerInvuln > 0 && !state.playerDashing && Math.floor(state.elapsed * 20) % 2 === 0;
    const bodyColor = state.playerHitFlash > 0.1 ? 0xffffff : blinkSkip ? 0x8b5cf6 : 0x22d3ee;

    const cos = Math.cos(moveAngle);
    const sin = Math.sin(moveAngle);
    const rx = 15 * stretch;
    const ry = 14 * squash;

    // Oriented diamond/ship body rotated in code
    const pts = [
      [rx, 0],
      [-rx * 0.4, ry],
      [-rx * 0.85, 0],
      [-rx * 0.4, -ry],
    ].map(([lx, ly]) => [
      state.playerX + lx * cos - ly * sin,
      state.playerY + lx * sin + ly * cos,
    ]);

    this.playerGfx.poly(pts.flat());
    this.playerGfx.fill({ color: bodyColor });
    this.playerGfx.poly(pts.flat());
    this.playerGfx.stroke({ color: 0x8b5cf6, width: 2.5 });

    // Core visor
    this.playerGfx.circle(
      state.playerX + Math.cos(state.playerAimAngle) * 5,
      state.playerY + Math.sin(state.playerAimAngle) * 5,
      5
    );
    this.playerGfx.fill({ color: 0x070914 });

    // Muzzle flash
    if (state.muzzleFlash > 0.05) {
      const mx = state.playerX + Math.cos(state.playerAimAngle) * 20;
      const my = state.playerY + Math.sin(state.playerAimAngle) * 20;
      this.playerGfx.circle(mx, my, 9 * state.muzzleFlash);
      this.playerGfx.fill({ color: 0xfacc15, alpha: state.muzzleFlash });
    }
  }

  private drawParticles(state: RenderWorldState): void {
    this.particleGfx.clear();
    for (const p of state.particles) {
      this.particleGfx.circle(p.x, p.y, p.size);
      this.particleGfx.fill({ color: p.color, alpha: p.alpha });
    }
  }

  private drawFloatingTexts(state: RenderWorldState): void {
    let idx = 0;
    for (const ft of state.floatingTexts) {
      if (idx >= this.floatingTextPool.length) break;
      const t = this.floatingTextPool[idx++];
      t.visible = true;
      t.text = ft.text;
      t.position.set(ft.x, ft.y);
      t.tint = ft.color;
      t.alpha = ft.alpha;
      t.scale.set(ft.scale);
    }
    for (; idx < this.floatingTextPool.length; idx++) {
      this.floatingTextPool[idx].visible = false;
    }
  }

  private drawWorldOverlays(state: RenderWorldState, w: number, h: number): void {
    this.overlayGfx.clear();
    if (state.darkenAlpha > 0.01) {
      this.overlayGfx.rect(
        state.playerX - w,
        state.playerY - h,
        w * 2,
        h * 2
      );
      this.overlayGfx.fill({ color: 0x03040a, alpha: state.darkenAlpha });
    }
    if (state.placeTransitionAlpha > 0.01) {
      this.overlayGfx.rect(
        state.playerX - w,
        state.playerY - h,
        w * 2,
        h * 2
      );
      this.overlayGfx.fill({ color: state.place.accentColor, alpha: state.placeTransitionAlpha * 0.28 });
    }
  }

  destroy(): void {
    this.bossRenderer.clear();
    this.app.destroy(true);
  }
}
