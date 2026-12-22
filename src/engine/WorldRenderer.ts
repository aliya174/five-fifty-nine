import { Application, Container, Graphics, Text, TextStyle } from 'pixi.js';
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
      background: 0x4b3fb5,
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
      fontFamily: "'Lilita One', system-ui, sans-serif",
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
          fontFamily: "'Lilita One', system-ui, sans-serif",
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

  }

  checkAdaptiveQuality(dt: number): void {
    if (this.perfChecked || this.lowQualityMode) return;
    if (dt > 0.025) {
      this.slowFrames++;
      if (this.slowFrames >= 10) {
        this.lowQualityMode = true;
        this.perfChecked = true;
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
    const g = this.floorGfx;
    g.clear();
    const tile = 120;
    const x0 = Math.floor((state.playerX - w / 2) / tile) - 1;
    const x1 = Math.ceil((state.playerX + w / 2) / tile) + 1;
    const y0 = Math.floor((state.playerY - h / 2) / tile) - 1;
    const y1 = Math.ceil((state.playerY + h / 2) / tile) + 1;
    for (let i = x0; i <= x1; i++) {
      for (let j = y0; j <= y1; j++) {
        if ((i + j) & 1) g.roundRect(i * tile + 3, j * tile + 3, tile - 6, tile - 6, 18);
      }
    }
    g.fill({ color: state.place.gridColor });
    // Sprinkles
    for (let i = x0; i <= x1; i++) {
      for (let j = y0; j <= y1; j++) {
        const n = Math.abs((i * 73856093) ^ (j * 19349663)) % 11;
        if (n < 3) {
          const x = i * tile + 30 + n * 24;
          const y = j * tile + 80 - n * 18;
          g.star(x, y, n === 0 ? 5 : 4, n === 0 ? 14 : 8, n === 0 ? 6 : 3);
          g.fill({ color: state.place.accentColor, alpha: 0.4 });
        }
      }
    }
    g.circle(0, 0, state.arenaRadius);
    g.stroke({ color: state.arenaRadius < state.maxArenaRadius - 20 ? 0xff4d6d : 0xffffff, width: 12, alpha: 0.85 });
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

    const g = this.enemyGfx;
    const ink = 0x1b1147;
    for (const e of state.enemies) {
      const flash = e.hitFlash > 0.1;
      const r = e.radius * 1.15;
      const bob = Math.sin(e.age * 10 + e.id) * 2;
      const x = e.x;
      const y = e.y + bob;
      const col = flash
        ? 0xffffff
        : e.type === 'bug'
          ? 0xff4f5e
          : e.type === 'notification'
            ? 0xffa31a
            : e.type === 'scope_creep'
              ? 0x9b5cff
              : 0x36c95f;
      // legs
      for (const side of [-1, 1]) {
        g.moveTo(x + side * r * 0.6, y + r * 0.2);
        g.lineTo(x + side * (r + 6), y + r * 0.7 - bob);
        g.moveTo(x + side * r * 0.4, y - r * 0.7);
        g.lineTo(x + side * r * 0.9, y - r - 6);
      }
      g.stroke({ color: ink, width: 3 });
      g.circle(x, y, r);
      g.fill({ color: col });
      g.stroke({ color: ink, width: 3 });
      for (const side of [-1, 1]) {
        g.circle(x + side * r * 0.36, y - r * 0.15, r * 0.3);
        g.fill({ color: 0xffffff });
        g.circle(x + side * r * 0.32, y - r * 0.1, r * 0.14);
        g.fill({ color: ink });
      }
      g.roundRect(x - r * 0.35, y + r * 0.35, r * 0.7, r * 0.2, 3);
      g.fill({ color: ink });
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
      this.bulletGfx.circle(b.x, b.y, b.radius + 1.5);
      this.bulletGfx.fill({ color: b.fromEnemy ? 0xff1f4b : 0xffe14d });
      this.bulletGfx.stroke({ color: b.fromEnemy ? 0xffffff : 0x1b1147, width: 2.5 });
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

    // Hero: a kid in a hoodie with headphones
    const g = this.playerGfx;
    const ink = 0x1b1147;
    const speed = Math.hypot(state.playerVx, state.playerVy);
    const step = speed > 20 ? Math.sin(state.elapsed * 18) * 5 : 0;
    const x = state.playerX;
    const y = state.playerY + (speed > 20 ? -Math.abs(step) * 0.5 : Math.sin(state.elapsed * 4) * 1.5);
    const blink = state.playerInvuln > 0 && !state.playerDashing && Math.floor(state.elapsed * 20) % 2 === 0;
    const hoodie = state.playerHitFlash > 0.1 ? 0xffffff : blink ? 0xffd23f : 0xff7a2f;
    const look = Math.cos(state.playerAimAngle) * 3;
    g.circle(x - 8, y + 24 + step, 6);
    g.circle(x + 8, y + 24 - step, 6);
    g.fill({ color: ink });
    g.roundRect(x - 15, y + 2, 30, 22, 10);
    g.fill({ color: hoodie });
    g.stroke({ color: ink, width: 3 });
    g.circle(x, y - 10, 18);
    g.fill({ color: 0xffd2a6 });
    g.stroke({ color: ink, width: 3 });
    g.roundRect(x - 16, y - 30, 32, 14, 7);
    g.fill({ color: 0x3a2168 });
    g.roundRect(x - 23, y - 18, 9, 18, 4);
    g.roundRect(x + 14, y - 18, 9, 18, 4);
    g.fill({ color: 0x21d4e8 });
    g.stroke({ color: ink, width: 2.5 });
    g.circle(x - 6 + look, y - 8, 3);
    g.circle(x + 6 + look, y - 8, 3);
    g.fill({ color: ink });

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
