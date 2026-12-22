import confetti from 'canvas-confetti';
import { sound } from '../audio/sound';
import { getDailyBoss, pickFallbackBoss } from '../data/bosses';
import { getPlaceForProgress, PLACES } from '../data/places';
import { UPGRADE_LIST, UPGRADES } from '../data/upgrades';
import type {
  BossAttack,
  BossConfig,
  EnemyType,
  GameMode,
  HudSnapshot,
  PlaceId,
  RunStats,
  UpgradeDef,
  UpgradeId,
} from '../types/game';
import { InputManager } from './Input';
import { ObjectPool, type Poolable } from './Pool';
import type {
  RenderBullet,
  RenderEnemy,
  RenderFloatingText,
  RenderGem,
  RenderParticle,
  RenderSlowZone,
  RenderWorldState,
  WorldRenderer,
} from './WorldRenderer';

interface EnemyEntity extends Poolable, RenderEnemy {
  vx: number;
  vy: number;
  speed: number;
  damage: number;
  xpValue: number;
  knockVx: number;
  knockVy: number;
}

interface BulletEntity extends Poolable, RenderBullet {
  life: number;
  damage: number;
  pierce: number;
  hitIds: Set<number>;
  knockback: number;
}

interface GemEntity extends Poolable, RenderGem {
  magnetized: boolean;
  vx: number;
  vy: number;
}

interface ParticleEntity extends Poolable, RenderParticle {
  vx: number;
  vy: number;
  life: number;
  maxLife: number;
}

interface FloatingTextEntity extends Poolable, RenderFloatingText {
  vy: number;
  life: number;
  maxLife: number;
}

interface SlowZoneEntity extends Poolable, RenderSlowZone {
  life: number;
}

export interface EngineCallbacks {
  onHudUpdate: (hud: HudSnapshot) => void;
  onLevelUp: (choices: UpgradeDef[]) => void;
  onBossBanner: (boss: BossConfig) => void;
  onMidBossBanner: () => void;
  onPlaceChange: (placeName: string, timeRange: string) => void;
  onRunEnd: (stats: RunStats) => void;
  onPauseRequest: () => void;
}

const BEST_SCORE_KEY = 'five59_best_score';
const WON_ONCE_KEY = 'five59_won_once';
const STORY_DURATION = 90; // 90 second run shown as 12:00 to 5:59
const BUGS_TO_WAKE = 12;

function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export class GameEngine {
  private readonly renderer: WorldRenderer;
  private readonly input: InputManager;
  private readonly callbacks: EngineCallbacks;

  private readonly enemyPool = new ObjectPool<EnemyEntity>(
    () => ({
      active: false,
      id: 0,
      type: 'bug',
      x: 0,
      y: 0,
      vx: 0,
      vy: 0,
      radius: 13,
      hp: 20,
      maxHp: 20,
      speed: 85,
      damage: 12,
      xpValue: 5,
      hitFlash: 0,
      age: 0,
      isSplitChild: false,
      knockVx: 0,
      knockVy: 0,
    }),
    240
  );

  private readonly bulletPool = new ObjectPool<BulletEntity>(
    () => ({
      active: false,
      x: 0,
      y: 0,
      vx: 0,
      vy: 0,
      fromEnemy: false,
      color: 0x22d3ee,
      radius: 5,
      life: 1.5,
      damage: 10,
      pierce: 0,
      hitIds: new Set<number>(),
      knockback: 80,
    }),
    260
  );

  private readonly gemPool = new ObjectPool<GemEntity>(
    () => ({
      active: false,
      x: 0,
      y: 0,
      value: 5,
      pulse: 0,
      magnetized: false,
      vx: 0,
      vy: 0,
    }),
    220
  );

  private readonly particlePool = new ObjectPool<ParticleEntity>(
    () => ({
      active: false,
      x: 0,
      y: 0,
      vx: 0,
      vy: 0,
      color: 0xffffff,
      size: 3,
      alpha: 1,
      life: 0.4,
      maxLife: 0.4,
    }),
    320
  );

  private readonly floatingPool = new ObjectPool<FloatingTextEntity>(
    () => ({
      active: false,
      text: '',
      x: 0,
      y: 0,
      vy: -36,
      color: 0xffffff,
      alpha: 1,
      scale: 1,
      life: 0.7,
      maxLife: 0.7,
    }),
    42
  );

  private readonly slowZonePool = new ObjectPool<SlowZoneEntity>(
    () => ({
      active: false,
      x: 0,
      y: 0,
      radius: 85,
      alpha: 1,
      color: 0xff4d6d,
      life: 4,
    }),
    16
  );

  private rafId: number | null = null;
  private lastTimestamp = 0;
  private running = false;
  private paused = false;
  private ended = false;
  private rng: () => number = Math.random;

  private mode: GameMode = 'story';
  private problemText = '';
  private bossConfig: BossConfig = pickFallbackBoss('default');

  // Player state
  private playerX = 0;
  private playerY = 0;
  private playerVx = 0;
  private playerVy = 0;
  private playerAimAngle = 0;
  private focus = 100;
  private maxFocus = 100;
  private playerHitFlash = 0;
  private playerInvuln = 0;
  private dashTimer = 0;
  private dashCooldown = 0;
  private dashDirX = 1;
  private dashDirY = 0;
  private dashTrail: Array<{ x: number; y: number; alpha: number }> = [];
  private muzzleFlash = 0;
  private shootCooldown = 0;
  private droneCooldown = 0;
  private cutScopeTimer = 0;
  private cutScopeWaveRadius = 0;
  private cutScopeWaveAlpha = 0;
  private duckAngle = 0;
  private hallucinateTimer = 0;

  // Progression & upgrades
  private level = 1;
  private progress = 0;
  private progressNeeded = 36;
  private score = 0;
  private upgrades: Record<UpgradeId, number> = {
    commit: 1,
    chai: 0,
    rubber_duck: 0,
    ctrl_z: 0,
    cut_scope: 0,
    ai_teammate: 0,
  };

  // Run timers & stats
  private elapsed = 0;
  private timeScale = 1;
  private timeScaleTimer = 0;
  private hitStopTimer = 0;
  private shakeTime = 0;
  private shakeMag = 0;
  private spawnTimer = 0;
  private nextEnemyId = 1;
  private currentPlaceId: PlaceId = 'bedroom';
  private placeTransitionAlpha = 0;
  private darkenAlpha = 0;
  private maxArenaRadius = 780;
  private arenaRadius = 780;
  private targetArenaRadius = 780;

  private enemiesDefeated = 0;
  private gemsCollected = 0;
  private dashesUsed = 0;
  private cutScopeUses = 0;
  private hallucinationsSpawned = 0;
  private damageTaken = 0;

  // Mid-boss ("Wi-Fi Down")
  private midBossSpawned = false;
  private midBossActive = false;
  private midBossDefeated = false;
  private midBossX = 0;
  private midBossY = 0;
  private midBossHp = 420;
  private midBossMaxHp = 420;
  private midBossPulse = 0;
  private midBossAttackTimer = 0;
  private midBossHitFlash = 0;

  // Final Boss (player's words)
  private bossSpawned = false;
  private bossActive = false;
  private bossDefeated = false;
  private bossX = 0;
  private bossY = 0;
  private bossVx = 0;
  private bossVy = 0;
  private bossHp = 1200;
  private bossMaxHp = 1200;
  private bossAttackIdx = 0;
  private bossAttackTimer = 2.0;
  private bossActionTime = 0;
  private bossCharging = false;
  private bossChargeTelegraph = 0;
  private bossSpiralAngle = 0;
  private bossTauntIdx = 0;
  private bossCurrentTaunt = '';
  private bossTauntTimer = 0;
  private bossSolvedDelay = 0;
  private bossIntroInvuln = 0;
  private endlessWave = 1;

  // Submit zone
  private submitActive = false;
  private submitX = 0;
  private submitY = 0;
  private submitPulse = 0;

  private hudEmitTimer = 0;
  private reducedMotion = false;

  constructor(renderer: WorldRenderer, input: InputManager, callbacks: EngineCallbacks) {
    this.renderer = renderer;
    this.input = input;
    this.callbacks = callbacks;
    this.reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  }

  static hasWonOnce(): boolean {
    try {
      return localStorage.getItem(WON_ONCE_KEY) === '1';
    } catch {
      return false;
    }
  }

  static getBestScore(): number {
    try {
      return Number(localStorage.getItem(BEST_SCORE_KEY) || '0') || 0;
    } catch {
      return 0;
    }
  }

  startRun(options: { mode: GameMode; problemText: string; bossConfig: BossConfig }): void {
    this.mode = options.mode;
    this.problemText = options.problemText.trim();
    this.bossConfig = options.bossConfig;

    if (this.mode === 'daily') {
      const daily = getDailyBoss();
      this.rng = mulberry32(daily.seed);
      this.bossConfig = daily.boss;
      if (!this.problemText) this.problemText = daily.boss.bossName;
    } else {
      this.rng = Math.random;
    }

    this.resetWorld();

    if (this.mode === 'demo') {
      // Quick boss fight: start at 4:00 on Demo Stage with strong upgrades
      this.elapsed = 60;
      this.level = 5;
      this.upgrades = {
        commit: 3,
        chai: 2,
        rubber_duck: 2,
        ctrl_z: 1,
        cut_scope: 0,
        ai_teammate: 2,
      };
      this.maxFocus = 115;
      this.focus = 115;
      this.currentPlaceId = 'stage';
      this.midBossSpawned = true;
      this.midBossDefeated = true;
      this.callbacks.onPlaceChange(PLACES[2].name, PLACES[2].timeRange);
      // Spawn a few warm-up bugs + summon the player's boss after 0.6s
      for (let i = 0; i < 8; i++) this.spawnEnemy('bug');
      this.bossAttackTimer = 1.6;
      this.spawnFinalBoss();
    } else {
      this.callbacks.onPlaceChange(PLACES[0].name, PLACES[0].timeRange);
    }

    this.running = true;
    this.paused = false;
    this.ended = false;
    this.lastTimestamp = performance.now();
    sound.startMusic();
    this.emitHud();

    if (this.rafId !== null) cancelAnimationFrame(this.rafId);
    this.rafId = requestAnimationFrame(this.loop);
  }

  private resetWorld(): void {
    this.enemyPool.clearAll();
    this.bulletPool.clearAll();
    this.gemPool.clearAll();
    this.particlePool.clearAll();
    this.floatingPool.clearAll();
    this.slowZonePool.clearAll();
    this.renderer.bossRenderer.clear();

    this.playerX = 0;
    this.playerY = 0;
    this.playerVx = 0;
    this.playerVy = 0;
    this.playerAimAngle = 0;
    this.maxFocus = 100;
    this.focus = 100;
    this.playerHitFlash = 0;
    this.playerInvuln = 0;
    this.dashTimer = 0;
    this.dashCooldown = 0;
    this.dashTrail = [];
    this.muzzleFlash = 0;
    this.shootCooldown = 0;
    this.droneCooldown = 0;
    this.cutScopeTimer = 0;
    this.cutScopeWaveRadius = 0;
    this.cutScopeWaveAlpha = 0;
    this.duckAngle = 0;
    this.hallucinateTimer = 4;

    this.level = 1;
    this.progress = 0;
    this.progressNeeded = 36;
    this.score = 0;
    this.upgrades = {
      commit: 1,
      chai: 0,
      rubber_duck: 0,
      ctrl_z: 0,
      cut_scope: 0,
      ai_teammate: 0,
    };

    this.elapsed = 0;
    this.timeScale = 1;
    this.timeScaleTimer = 0;
    this.hitStopTimer = 0;
    this.shakeTime = 0;
    this.shakeMag = 0;
    this.spawnTimer = 0.25;
    this.currentPlaceId = 'bedroom';
    this.placeTransitionAlpha = 0;
    this.darkenAlpha = 0;
    this.arenaRadius = 780;
    this.targetArenaRadius = 780;

    this.enemiesDefeated = 0;
    this.gemsCollected = 0;
    this.dashesUsed = 0;
    this.cutScopeUses = 0;
    this.hallucinationsSpawned = 0;
    this.damageTaken = 0;

    this.midBossSpawned = false;
    this.midBossActive = false;
    this.midBossDefeated = false;

    this.bossSpawned = false;
    this.bossActive = false;
    this.bossDefeated = false;
    this.bossSolvedDelay = 0;
    this.bossIntroInvuln = 0;
    this.bossCurrentTaunt = '';
    this.endlessWave = 1;

    this.submitActive = false;
    this.hudEmitTimer = 0;
  }

  jumpToBossForTest(): void {
    if (!this.running || this.ended) return;
    if (this.bossSpawned) return;
    this.enemyPool.clearAll();
    this.midBossActive = false;
    this.midBossSpawned = true;
    this.midBossDefeated = true;
    this.elapsed = Math.max(this.elapsed, 24);
    this.upgrades.commit = Math.max(this.upgrades.commit, 3);
    this.upgrades.chai = Math.max(this.upgrades.chai, 2);
    this.upgrades.ai_teammate = Math.max(this.upgrades.ai_teammate, 2);
    this.spawnFinalBoss();
    this.emitHud();
  }

  setPaused(paused: boolean): void {
    this.paused = paused;
    if (!paused) {
      this.lastTimestamp = performance.now();
    }
  }

  applyUpgrade(id: UpgradeId): void {
    const current = this.upgrades[id];
    const max = UPGRADES[id].maxLevel;
    if (current < max) {
      this.upgrades[id] = current + 1;
    }

    if (id === 'ctrl_z') {
      const lv = this.upgrades.ctrl_z;
      const maxBonus = lv === 1 ? 10 : lv === 3 ? 15 : 5;
      this.maxFocus += maxBonus;
      const healAmount = lv === 5 ? this.maxFocus : 25 + lv * 6;
      this.focus = Math.min(this.maxFocus, this.focus + healAmount);
      this.addFloatingText(`+${healAmount} FOCUS`, this.playerX, this.playerY - 28, 0x34d399, 1.15);
    } else if (id === 'cut_scope') {
      this.triggerCutScopeBlast(true);
    }

    this.setPaused(false);
    this.emitHud();
  }

  stop(): void {
    this.running = false;
    sound.stopMusic();
    if (this.rafId !== null) {
      cancelAnimationFrame(this.rafId);
      this.rafId = null;
    }
  }

  private loop = (timestamp: number): void => {
    if (!this.running) return;
    const rawDt = Math.min(0.05, Math.max(0.001, (timestamp - this.lastTimestamp) / 1000));
    this.lastTimestamp = timestamp;

    this.renderer.checkAdaptiveQuality(rawDt);

    const inputState = this.input.poll();
    if (inputState.pausePressed && !this.ended) {
      this.callbacks.onPauseRequest();
    }

    if (!this.paused) {
      if (this.hitStopTimer > 0) {
        this.hitStopTimer -= rawDt;
      } else {
        let dt = rawDt;
        if (this.timeScaleTimer > 0) {
          this.timeScaleTimer -= rawDt;
          dt *= this.timeScale;
          if (this.timeScaleTimer <= 0) this.timeScale = 1;
        }
        this.update(dt, inputState);
      }
    }

    this.renderFrame();
    this.rafId = requestAnimationFrame(this.loop);
  };

  private update(dt: number, inputState: { moveX: number; moveY: number; dashPressed: boolean }): void {
    if (this.ended) return;

    this.elapsed += dt;
    const timeProgress =
      this.mode === 'endless'
        ? (this.elapsed % 180) / 180
        : Math.min(1, this.elapsed / STORY_DURATION);

    // Check place transitions (Bedroom -> Hackathon Hall -> Demo Stage)
    const place = getPlaceForProgress(timeProgress);
    if (place.id !== this.currentPlaceId) {
      this.currentPlaceId = place.id;
      this.placeTransitionAlpha = 1;
      this.callbacks.onPlaceChange(place.name, place.timeRange);
    }
    this.placeTransitionAlpha = Math.max(0, this.placeTransitionAlpha - dt * 1.4);

    // Music urgency ramps up toward 5:59
    sound.setMusicState(timeProgress, this.bossActive);

    // Story / Daily milestones
    if (this.mode !== 'endless') {
      if (!this.bossSpawned && (this.enemiesDefeated >= BUGS_TO_WAKE || this.elapsed >= 22)) {
        this.spawnFinalBoss();
      }
      if (this.elapsed >= STORY_DURATION && !this.bossDefeated) {
        this.finishRun(false, 'time_up');
        return;
      }
    } else {
      // Endless waves: periodic bosses every 75s
      const nextWave = Math.floor(this.elapsed / 75) + 1;
      if (nextWave > this.endlessWave) {
        this.endlessWave = nextWave;
        if (!this.bossActive) {
          this.spawnFinalBoss();
        }
      }
    }

    this.updatePlayer(dt, inputState);
    this.updateAlliesAndWeapons(dt);
    this.updateSpawning(dt, timeProgress);
    this.updateEnemies(dt);
    this.updateMidBoss(dt);
    this.updateFinalBoss(dt);
    this.updateBullets(dt);
    this.updateGems(dt);
    this.updateSlowZones(dt);
    this.updateParticlesAndTexts(dt);

    // Arena shrink easing
    this.arenaRadius += (this.targetArenaRadius - this.arenaRadius) * Math.min(1, dt * 2.5);
    this.darkenAlpha += ((this.bossActive ? 0.24 : 0) - this.darkenAlpha) * Math.min(1, dt * 2);

    // Submit portal check
    if (this.submitActive) {
      this.submitPulse += dt;
      const d = Math.hypot(this.playerX - this.submitX, this.playerY - this.submitY);
      if (d < 68) {
        sound.playSubmit();
        this.score += Math.max(0, Math.round((STORY_DURATION - this.elapsed) * 20)) + 1000;
        this.finishRun(true, 'submitted');
        return;
      }
    }

    // Delayed victory / cleanup after SOLVED explosion
    if (this.bossSolvedDelay > 0) {
      this.bossSolvedDelay -= dt;
      if (this.bossSolvedDelay <= 0) {
        if (this.mode === 'endless') {
          this.bossActive = false;
          this.renderer.bossRenderer.clear();
        } else {
          sound.playSubmit();
          this.score += Math.max(0, Math.round((STORY_DURATION - this.elapsed) * 40)) + 1000;
          this.finishRun(true, 'submitted');
          return;
        }
      }
    }

    this.shakeTime = Math.max(0, this.shakeTime - dt);
    this.hudEmitTimer += dt;
    if (this.hudEmitTimer >= 0.08) {
      this.hudEmitTimer = 0;
      this.emitHud();
    }
  }

  private updatePlayer(dt: number, inputState: { moveX: number; moveY: number; dashPressed: boolean }): void {
    const chaiLv = this.upgrades.chai;
    const speedMult = 1 + chaiLv * 0.1 + (chaiLv >= 5 ? 0.08 : 0);
    let maxSpeed = 225 * speedMult;

    // Check slow zones
    let slowed = false;
    this.slowZonePool.forEachActive((z) => {
      if (Math.hypot(this.playerX - z.x, this.playerY - z.y) < z.radius) {
        slowed = true;
      }
    });
    if (slowed) maxSpeed *= 0.56;

    this.dashCooldown = Math.max(0, this.dashCooldown - dt);
    this.playerInvuln = Math.max(0, this.playerInvuln - dt);
    this.playerHitFlash = Math.max(0, this.playerHitFlash - dt * 5);
    this.muzzleFlash = Math.max(0, this.muzzleFlash - dt * 9);

    // Passive Focus regen from Ctrl+Z Lv2+
    if (this.upgrades.ctrl_z >= 2) {
      const regen = this.upgrades.ctrl_z * 0.55;
      this.focus = Math.min(this.maxFocus, this.focus + regen * dt);
    }

    if (inputState.dashPressed && this.dashCooldown <= 0 && this.dashTimer <= 0) {
      this.dashTimer = 0.18;
      this.dashCooldown = chaiLv >= 3 ? 1.15 : 1.55;
      this.playerInvuln = Math.max(this.playerInvuln, 0.28);
      this.dashesUsed++;
      sound.playDash();

      if (Math.hypot(inputState.moveX, inputState.moveY) > 0.1) {
        const mag = Math.hypot(inputState.moveX, inputState.moveY);
        this.dashDirX = inputState.moveX / mag;
        this.dashDirY = inputState.moveY / mag;
      } else {
        this.dashDirX = Math.cos(this.playerAimAngle);
        this.dashDirY = Math.sin(this.playerAimAngle);
      }
      this.spawnBurst(this.playerX, this.playerY, 0x22d3ee, 10, 140);
    }

    if (this.dashTimer > 0) {
      this.dashTimer -= dt;
      this.playerVx = this.dashDirX * 670;
      this.playerVy = this.dashDirY * 670;
      this.dashTrail.push({ x: this.playerX, y: this.playerY, alpha: 0.9 });
    } else {
      const targetVx = inputState.moveX * maxSpeed;
      const targetVy = inputState.moveY * maxSpeed;
      const accel = 1 - Math.exp(-16 * dt);
      this.playerVx += (targetVx - this.playerVx) * accel;
      this.playerVy += (targetVy - this.playerVy) * accel;
    }

    this.playerX += this.playerVx * dt;
    this.playerY += this.playerVy * dt;

    // Keep player inside arena boundary
    const distFromCenter = Math.hypot(this.playerX, this.playerY);
    if (distFromCenter > this.arenaRadius - 18) {
      const scale = (this.arenaRadius - 18) / distFromCenter;
      this.playerX *= scale;
      this.playerY *= scale;
    }

    // Fade dash trail
    for (let i = this.dashTrail.length - 1; i >= 0; i--) {
      this.dashTrail[i].alpha -= dt * 4.5;
      if (this.dashTrail[i].alpha <= 0) this.dashTrail.splice(i, 1);
    }
  }

  private getNearestTarget(fromX: number, fromY: number): { x: number; y: number } | null {
    let bestDist = Infinity;
    let bestX = 0;
    let bestY = 0;
    let found = false;

    if (this.bossActive && !this.bossDefeated) {
      const d = Math.hypot(this.bossX - fromX, this.bossY - fromY);
      if (d < bestDist) {
        bestDist = d;
        bestX = this.bossX;
        bestY = this.bossY;
        found = true;
      }
    }
    if (this.midBossActive) {
      const d = Math.hypot(this.midBossX - fromX, this.midBossY - fromY);
      if (d < bestDist) {
        bestDist = d;
        bestX = this.midBossX;
        bestY = this.midBossY;
        found = true;
      }
    }
    this.enemyPool.forEachActive((e) => {
      const d = Math.hypot(e.x - fromX, e.y - fromY);
      if (d < bestDist) {
        bestDist = d;
        bestX = e.x;
        bestY = e.y;
        found = true;
      }
    });

    return found ? { x: bestX, y: bestY } : null;
  }

  private updateAlliesAndWeapons(dt: number): void {
    const chaiLv = this.upgrades.chai;
    const fireRateMult = 1 + chaiLv * 0.13;

    // 1. Commit (auto-fire weapon)
    this.shootCooldown -= dt * fireRateMult;
    const target = this.getNearestTarget(this.playerX, this.playerY);
    if (target) {
      this.playerAimAngle = Math.atan2(target.y - this.playerY, target.x - this.playerX);
      if (this.shootCooldown <= 0) {
        const lv = this.upgrades.commit;
        this.shootCooldown = Math.max(0.14, 0.38 - lv * 0.045);
        this.fireCommitShots(lv, this.playerAimAngle);
      }
    }

    // 2. Rubber Duck orbiting shield
    const duckCount = this.upgrades.rubber_duck;
    if (duckCount > 0) {
      this.duckAngle += dt * (2.6 + duckCount * 0.35);
      const orbitR = 54 + duckCount * 6;
      const duckDamage = 12 + duckCount * 5;
      for (let i = 0; i < duckCount; i++) {
        const a = this.duckAngle + (i / duckCount) * Math.PI * 2;
        const dx = this.playerX + Math.cos(a) * orbitR;
        const dy = this.playerY + Math.sin(a) * orbitR;

        // Block enemy bullets
        this.bulletPool.forEachActive((b) => {
          if (b.fromEnemy && Math.hypot(b.x - dx, b.y - dy) < 16 + b.radius) {
            b.active = false;
            this.spawnBurst(b.x, b.y, 0xfde047, 4, 90);
          }
        });

        // Damage nearby enemies
        this.enemyPool.forEachActive((e) => {
          if (Math.hypot(e.x - dx, e.y - dy) < e.radius + 14) {
            this.damageEnemy(e, duckDamage * dt * 5, dx, dy, 120);
          }
        });
      }
    }

    // 3. Cut Scope periodic pulse
    const cutLv = this.upgrades.cut_scope;
    if (cutLv > 0) {
      this.cutScopeTimer += dt;
      const interval = Math.max(6.5, 11.5 - cutLv * 1.0);
      if (this.cutScopeTimer >= interval) {
        this.cutScopeTimer = 0;
        this.triggerCutScopeBlast(false);
      }
    }
    if (this.cutScopeWaveAlpha > 0) {
      this.cutScopeWaveRadius += dt * 760;
      this.cutScopeWaveAlpha = Math.max(0, this.cutScopeWaveAlpha - dt * 1.9);
    }

    // 4. AI Teammate drones
    const aiLv = this.upgrades.ai_teammate;
    if (aiLv > 0) {
      const droneCount = aiLv >= 3 ? 2 : 1;
      this.droneCooldown -= dt;
      if (this.droneCooldown <= 0 && target) {
        this.droneCooldown = Math.max(0.22, 0.55 - aiLv * 0.06);
        sound.playDroneShot();
        for (let i = 0; i < droneCount; i++) {
          const pos = this.getDronePosition(i, droneCount);
          const dtTarget = this.getNearestTarget(pos.x, pos.y) ?? target;
          const a = Math.atan2(dtTarget.y - pos.y, dtTarget.x - pos.x);
          const shots = aiLv >= 2 ? 2 : 1;
          for (let s = 0; s < shots; s++) {
            const spread = shots === 2 ? (s - 0.5) * 0.14 : 0;
            const b = this.bulletPool.acquire();
            b.x = pos.x;
            b.y = pos.y;
            b.vx = Math.cos(a + spread) * 560;
            b.vy = Math.sin(a + spread) * 560;
            b.fromEnemy = false;
            b.color = 0xa78bfa;
            b.radius = 4.5;
            b.life = 1.2;
            b.damage = 11 + aiLv * 4;
            b.pierce = 0;
            b.hitIds.clear();
            b.knockback = 60;
          }
        }
      }

      // Occasionally "hallucinates" and spawns a Bug!
      this.hallucinateTimer -= dt;
      if (this.hallucinateTimer <= 0) {
        this.hallucinateTimer = 6.5 - Math.min(2.5, aiLv * 0.4);
        if (this.rng() < 0.42) {
          this.hallucinationsSpawned++;
          const pos = this.getDronePosition(0, droneCount);
          this.spawnEnemyAt('bug', pos.x + (this.rng() - 0.5) * 60, pos.y + (this.rng() - 0.5) * 60);
          this.addFloatingText('AI hallucinated a Bug!', pos.x, pos.y - 16, 0xa78bfa, 0.9);
        }
      }
    }
  }

  private fireCommitShots(lv: number, angle: number): void {
    sound.playShot();
    this.muzzleFlash = 1;
    const count = lv === 1 ? 1 : lv === 2 ? 2 : lv === 3 ? 3 : lv >= 5 ? 4 : 3;
    const spreadStep = lv >= 4 ? 0.13 : 0.16;
    const speed = 580 + lv * 35;
    const damage = 14 + lv * 6;
    const pierce = lv >= 4 ? 2 : 0;

    for (let i = 0; i < count; i++) {
      const offsetAngle = (i - (count - 1) / 2) * spreadStep;
      const a = angle + offsetAngle;
      const b = this.bulletPool.acquire();
      b.x = this.playerX + Math.cos(a) * 16;
      b.y = this.playerY + Math.sin(a) * 16;
      b.vx = Math.cos(a) * speed;
      b.vy = Math.sin(a) * speed;
      b.fromEnemy = false;
      b.color = lv >= 4 ? 0xfacc15 : 0x22d3ee;
      b.radius = 5 + Math.min(2, lv * 0.35);
      b.life = 1.25;
      b.damage = damage;
      b.pierce = pierce;
      b.hitIds.clear();
      b.knockback = 85 + lv * 22;
    }
  }

  private triggerCutScopeBlast(deductScore: boolean): void {
    const lv = Math.max(1, this.upgrades.cut_scope);
    const radius = 250 + lv * 45;
    this.cutScopeWaveRadius = 24;
    this.cutScopeWaveAlpha = 1;
    sound.playCutScope();
    this.triggerShake(0.22, 8);

    if (deductScore) {
      this.cutScopeUses++;
      this.score = Math.max(0, this.score - 80);
      this.addFloatingText('CUT SCOPE -80 SCORE', this.playerX, this.playerY - 34, 0xff4d6d, 1.1);
    }

    this.enemyPool.forEachActive((e) => {
      if (Math.hypot(e.x - this.playerX, e.y - this.playerY) <= radius) {
        this.damageEnemy(e, 55 + lv * 25, this.playerX, this.playerY, 260);
      }
    });

    if (lv >= 3 && this.bossActive && !this.bossDefeated) {
      if (Math.hypot(this.bossX - this.playerX, this.bossY - this.playerY) <= radius + 80) {
        this.damageFinalBoss(45 + lv * 18);
      }
    }
  }

  private getDronePosition(index: number, total: number): { x: number; y: number } {
    const a = this.elapsed * 2.1 + (index / total) * Math.PI * 2;
    return {
      x: this.playerX + Math.cos(a) * 44,
      y: this.playerY + Math.sin(a) * 44,
    };
  }

  private updateSpawning(dt: number, timeProgress: number): void {
    if (this.submitActive || this.bossDefeated && this.mode !== 'endless') return;

    this.spawnTimer -= dt;
    if (this.spawnTimer > 0) return;

    const activeCount = this.enemyPool.countActive();
    const maxEnemies = this.mode === 'endless' ? 90 : this.bossActive ? 14 : 34;
    if (activeCount >= maxEnemies) {
      this.spawnTimer = 0.25;
      return;
    }

    // Ramp density over the run so swarms feel exciting & test 200 enemies smoothly
    const interval = this.bossActive
      ? 1.8
      : Math.max(0.24, 0.85 - timeProgress * 0.55 - (this.mode === 'endless' ? this.endlessWave * 0.05 : 0));
    this.spawnTimer = interval;

    const packSize = this.bossActive ? 1 : 3;
    for (let i = 0; i < packSize; i++) {
      const r = this.rng();
      let type: EnemyType = 'bug';
      if (timeProgress > 0.18 && r > 0.55 && r <= 0.8) type = 'notification';
      else if (timeProgress > 0.35 && r > 0.8 && r <= 0.92) type = 'scope_creep';
      else if (timeProgress > 0.5 && r > 0.92) type = 'merge_conflict';

      if (type === 'notification') {
        // Notification fast swarm in tight trio
        const baseA = this.rng() * Math.PI * 2;
        const bx = this.playerX + Math.cos(baseA) * 420;
        const by = this.playerY + Math.sin(baseA) * 420;
        this.spawnEnemyAt('notification', bx, by);
        this.spawnEnemyAt('notification', bx + 26, by - 18);
      } else {
        this.spawnEnemy(type);
      }
    }
  }

  private spawnEnemy(type: EnemyType): void {
    const angle = this.rng() * Math.PI * 2;
    const dist = 360 + this.rng() * 140;
    const x = Math.max(-this.arenaRadius + 30, Math.min(this.arenaRadius - 30, this.playerX + Math.cos(angle) * dist));
    const y = Math.max(-this.arenaRadius + 30, Math.min(this.arenaRadius - 30, this.playerY + Math.sin(angle) * dist));
    this.spawnEnemyAt(type, x, y);
  }

  private spawnEnemyAt(type: EnemyType, x: number, y: number, isSplitChild = false): void {
    const e = this.enemyPool.acquire();
    const scaleMult = 1 + (this.mode === 'endless' ? (this.endlessWave - 1) * 0.25 : (this.elapsed / STORY_DURATION) * 0.65);

    e.id = this.nextEnemyId++;
    e.type = type;
    e.x = x;
    e.y = y;
    e.vx = 0;
    e.vy = 0;
    e.hitFlash = 0;
    e.age = 0;
    e.isSplitChild = isSplitChild;
    e.knockVx = 0;
    e.knockVy = 0;

    if (type === 'bug') {
      e.radius = 12;
      e.hp = Math.round(24 * scaleMult);
      e.speed = 92 + this.rng() * 18;
      e.damage = 11;
      e.xpValue = 6;
    } else if (type === 'notification') {
      e.radius = 9;
      e.hp = Math.round(13 * scaleMult);
      e.speed = 148 + this.rng() * 20;
      e.damage = 8;
      e.xpValue = 5;
    } else if (type === 'scope_creep') {
      e.radius = 15;
      e.hp = Math.round(46 * scaleMult);
      e.speed = 64;
      e.damage = 15;
      e.xpValue = 12;
    } else {
      e.radius = isSplitChild ? 10 : 16;
      e.hp = Math.round((isSplitChild ? 18 : 38) * scaleMult);
      e.speed = isSplitChild ? 128 : 82;
      e.damage = isSplitChild ? 9 : 13;
      e.xpValue = isSplitChild ? 5 : 9;
    }
    e.maxHp = e.hp;
  }

  private updateEnemies(dt: number): void {
    this.enemyPool.forEachActive((e) => {
      e.age += dt;
      e.hitFlash = Math.max(0, e.hitFlash - dt * 7);

      // Scope Creep grows larger & heavier the longer it lives!
      if (e.type === 'scope_creep') {
        e.radius = Math.min(34, 15 + e.age * 1.45);
        e.damage = Math.min(26, 15 + e.age * 0.7);
      }

      const dx = this.playerX - e.x;
      const dy = this.playerY - e.y;
      const dist = Math.hypot(dx, dy) || 1;
      const speed = e.type === 'notification' ? e.speed * (1 + Math.sin(e.age * 7) * 0.12) : e.speed;

      e.vx = (dx / dist) * speed;
      e.vy = (dy / dist) * speed;

      e.x += (e.vx + e.knockVx) * dt;
      e.y += (e.vy + e.knockVy) * dt;
      e.knockVx *= Math.exp(-8 * dt);
      e.knockVy *= Math.exp(-8 * dt);

      if (dist < e.radius + 14) {
        this.hurtPlayer(e.damage, e.x, e.y);
        e.knockVx = -(dx / dist) * 150;
        e.knockVy = -(dy / dist) * 150;
      }
    });
  }

  private damageEnemy(
    e: EnemyEntity,
    amount: number,
    srcX: number,
    srcY: number,
    knockback: number
  ): void {
    if (!e.active) return;
    e.hp -= amount;
    e.hitFlash = 1;
    const dx = e.x - srcX;
    const dy = e.y - srcY;
    const dist = Math.hypot(dx, dy) || 1;
    e.knockVx += (dx / dist) * knockback;
    e.knockVy += (dy / dist) * knockback;

    if (amount >= 8) {
      this.addFloatingText(`${Math.round(amount)}`, e.x, e.y - e.radius - 4, 0xffffff, 0.85);
    }

    if (e.hp <= 0) {
      e.active = false;
      this.enemiesDefeated++;
      this.score += e.type === 'scope_creep' ? 35 : 18;
      sound.playHitEnemy();

      // Distinct death effects per enemy type
      if (e.type === 'bug') {
        this.spawnBurst(e.x, e.y, 0xff4d6d, 7, 130);
      } else if (e.type === 'notification') {
        this.spawnBurst(e.x, e.y, 0xf97316, 6, 170);
      } else if (e.type === 'scope_creep') {
        this.spawnBurst(e.x, e.y, 0xc026d3, 14, 180);
      } else if (e.type === 'merge_conflict') {
        this.spawnBurst(e.x, e.y, 0xfb923c, 10, 150);
        if (!e.isSplitChild) {
          this.spawnEnemyAt('merge_conflict', e.x - 16, e.y - 10, true);
          this.spawnEnemyAt('merge_conflict', e.x + 16, e.y + 10, true);
        }
      }

      // Drop Progress gem
      const gem = this.gemPool.acquire();
      gem.x = e.x;
      gem.y = e.y;
      gem.value = e.xpValue;
      gem.pulse = this.rng() * Math.PI * 2;
      gem.magnetized = false;
      gem.vx = 0;
      gem.vy = 0;
    }
  }

  private spawnMidBoss(): void {
    this.midBossSpawned = true;
    this.midBossActive = true;
    this.midBossHp = 380;
    this.midBossMaxHp = 380;
    this.midBossX = this.playerX + 260;
    this.midBossY = this.playerY - 120;
    this.midBossAttackTimer = 1.5;
    this.midBossPulse = 0;
    sound.playBossAlarm();
    this.callbacks.onMidBossBanner();
  }

  private updateMidBoss(dt: number): void {
    if (!this.midBossActive) return;
    this.midBossPulse += dt;
    this.midBossHitFlash = Math.max(0, this.midBossHitFlash - dt * 7);

    const dx = this.playerX - this.midBossX;
    const dy = this.playerY - this.midBossY;
    const dist = Math.hypot(dx, dy) || 1;
    if (dist > 140) {
      this.midBossX += (dx / dist) * 72 * dt;
      this.midBossY += (dy / dist) * 72 * dt;
    }
    if (dist < 42) {
      this.hurtPlayer(16, this.midBossX, this.midBossY);
    }

    // Rings of static that slow you!
    this.midBossAttackTimer -= dt;
    if (this.midBossAttackTimer <= 0) {
      this.midBossAttackTimer = 3.2;
      const z = this.slowZonePool.acquire();
      z.x = this.playerX + (this.rng() - 0.5) * 90;
      z.y = this.playerY + (this.rng() - 0.5) * 90;
      z.radius = 96;
      z.color = 0xff4d6d;
      z.life = 4.2;
      z.alpha = 1;

      // Static ring bullets
      for (let i = 0; i < 10; i++) {
        const a = (i / 10) * Math.PI * 2 + this.midBossPulse;
        const b = this.bulletPool.acquire();
        b.x = this.midBossX;
        b.y = this.midBossY;
        b.vx = Math.cos(a) * 190;
        b.vy = Math.sin(a) * 190;
        b.fromEnemy = true;
        b.color = 0xfacc15;
        b.radius = 5.5;
        b.life = 2.6;
        b.damage = 11;
        b.pierce = 0;
        b.hitIds.clear();
        b.knockback = 0;
      }
    }
  }

  private spawnFinalBoss(): void {
    this.bossSpawned = true;
    this.bossActive = true;
    this.bossDefeated = false;
    this.bossIntroInvuln = 1.05;
    this.bossMaxHp = this.mode === 'demo' ? 2100 : 950 + (this.endlessWave - 1) * 550;
    this.bossHp = this.bossMaxHp;
    this.bossX = this.playerX;
    this.bossY = this.playerY - 250;
    this.bossVx = 0;
    this.bossVy = 0;
    this.bossAttackIdx = 0;
    this.bossAttackTimer = 1.8;
    this.bossActionTime = 0;
    this.bossCharging = false;
    this.bossChargeTelegraph = 0;
    this.bossTauntIdx = 0;
    this.bossCurrentTaunt = this.bossConfig.intro;
    this.bossTauntTimer = 4.2;

    // Dramatic entrance: slow-motion + alarm + letters fly in!
    sound.playBossAlarm();
    this.timeScale = 0.45;
    this.timeScaleTimer = 1.1;
    this.triggerShake(0.35, 9);
    this.renderer.bossRenderer.spawnBoss(this.bossConfig, this.problemText, true);
    this.callbacks.onBossBanner(this.bossConfig);
  }

  private updateFinalBoss(dt: number): void {
    if (!this.bossActive) return;

    this.bossIntroInvuln = Math.max(0, this.bossIntroInvuln - dt);
    const hpRatio = Math.max(0, this.bossHp / this.bossMaxHp);
    const weakPointPulse = Math.floor(this.elapsed * 2) % 4 === 0;
    this.renderer.bossRenderer.update(dt, this.elapsed, hpRatio, weakPointPulse);

    if (this.bossDefeated) {
      // Glide in front of the player so the SOLVED moment is always on screen
      const k = Math.min(1, dt * 7);
      this.bossX += (this.playerX - this.bossX) * k;
      this.bossY += (this.playerY - 130 - this.bossY) * k;
      return;
    }

    this.bossTauntTimer -= dt;
    if (this.bossTauntTimer <= 0) {
      this.bossTauntTimer = 5.5;
      this.bossCurrentTaunt = this.bossConfig.taunts[this.bossTauntIdx % this.bossConfig.taunts.length];
      this.bossTauntIdx++;
    }

    const dx = this.playerX - this.bossX;
    const dy = this.playerY - this.bossY;
    const dist = Math.hypot(dx, dy) || 1;

    if (this.bossChargeTelegraph > 0) {
      this.bossChargeTelegraph -= dt;
      if (this.bossChargeTelegraph <= 0) {
        this.bossCharging = true;
        this.bossActionTime = 0.55;
        this.bossVx = (dx / dist) * 510;
        this.bossVy = (dy / dist) * 510;
      }
    } else if (this.bossCharging) {
      this.bossActionTime -= dt;
      this.bossX += this.bossVx * dt;
      this.bossY += this.bossVy * dt;
      if (this.bossActionTime <= 0) {
        this.bossCharging = false;
      }
    } else {
      // Hover & orbit menacingly around arena
      const targetDist = 240;
      const moveFactor = dist > targetDist ? 1 : -0.4;
      const orbitX = (-dy / dist) * 55;
      const orbitY = (dx / dist) * 55;
      this.bossX += ((dx / dist) * 78 * moveFactor + orbitX) * dt;
      this.bossY += ((dy / dist) * 78 * moveFactor + orbitY) * dt;
    }

    // Clamp boss inside arena
    const bDist = Math.hypot(this.bossX, this.bossY);
    if (bDist > this.arenaRadius - 60) {
      const s = (this.arenaRadius - 60) / bDist;
      this.bossX *= s;
      this.bossY *= s;
    }

    if (dist < 66) {
      this.hurtPlayer(18, this.bossX, this.bossY);
    }

    // Cycle through the 3 AI-assigned attacks
    this.bossAttackTimer -= dt;
    if (this.bossAttackTimer <= 0) {
      const atk: BossAttack = this.bossConfig.attacks[this.bossAttackIdx % 3];
      this.bossAttackIdx++;
      this.executeBossAttack(atk);
    }
  }

  private executeBossAttack(attack: BossAttack): void {
    const bossCol = parseInt(this.bossConfig.color.replace('#', ''), 16) || 0xff4d6d;
    switch (attack) {
      case 'charge': {
        this.bossChargeTelegraph = 0.55;
        this.bossAttackTimer = 2.6;
        this.addFloatingText('INCOMING CHARGE!', this.bossX, this.bossY - 68, 0xfacc15, 1.0);
        break;
      }
      case 'bullet_ring': {
        this.bossAttackTimer = 2.2;
        const count = 14;
        for (let i = 0; i < count; i++) {
          const a = (i / count) * Math.PI * 2 + this.elapsed;
          this.spawnEnemyBullet(this.bossX, this.bossY, a, 215, bossCol, 6.5, 12);
        }
        break;
      }
      case 'spiral': {
        this.bossAttackTimer = 1.9;
        for (let i = 0; i < 12; i++) {
          this.bossSpiralAngle += 0.42;
          const spd = 175 + i * 10;
          this.spawnEnemyBullet(this.bossX, this.bossY, this.bossSpiralAngle, spd, 0xfacc15, 5.5, 11);
        }
        break;
      }
      case 'summon_minions': {
        this.bossAttackTimer = 3.2;
        for (let i = 0; i < 4; i++) {
          const a = (i / 4) * Math.PI * 2;
          this.spawnEnemyAt(i % 2 === 0 ? 'bug' : 'notification', this.bossX + Math.cos(a) * 68, this.bossY + Math.sin(a) * 68);
        }
        break;
      }
      case 'slow_zone': {
        this.bossAttackTimer = 2.8;
        const z = this.slowZonePool.acquire();
        z.x = this.playerX + (this.rng() - 0.5) * 80;
        z.y = this.playerY + (this.rng() - 0.5) * 80;
        z.radius = 105;
        z.color = bossCol;
        z.life = 4.6;
        z.alpha = 1;
        break;
      }
      case 'shrinking_arena': {
        this.bossAttackTimer = 3.6;
        this.targetArenaRadius = Math.max(320, this.targetArenaRadius - 120);
        this.addFloatingText('DEADLINE CLOSING IN!', this.playerX, this.playerY - 46, 0xff4d6d, 1.05);
        break;
      }
    }
  }

  private spawnEnemyBullet(
    x: number,
    y: number,
    angle: number,
    speed: number,
    color: number,
    radius: number,
    damage: number
  ): void {
    const b = this.bulletPool.acquire();
    b.x = x;
    b.y = y;
    b.vx = Math.cos(angle) * speed;
    b.vy = Math.sin(angle) * speed;
    b.fromEnemy = true;
    b.color = color;
    b.radius = radius;
    b.life = 3.2;
    b.damage = damage;
    b.pierce = 0;
    b.hitIds.clear();
    b.knockback = 0;
  }

  private damageFinalBoss(amount: number): void {
    if (!this.bossActive || this.bossDefeated || this.bossIntroInvuln > 0) return;
    this.bossHp = Math.max(0, this.bossHp - amount);
    const ratio = this.bossHp / this.bossMaxHp;
    const knocked = this.renderer.bossRenderer.onHit(ratio, 1.1);
    if (knocked > 0) {
      sound.playBossLetterBreak();
      this.hitStopTimer = Math.max(this.hitStopTimer, 0.025);
    }
    this.addFloatingText(`${Math.round(amount)}`, this.bossX + (this.rng() - 0.5) * 44, this.bossY - 30, 0xfacc15, 1.0);

    if (this.bossHp <= 0) {
      this.bossDefeated = true;
      this.score += 1200;
      this.targetArenaRadius = this.maxArenaRadius;

      // THE WOW KILLING BLOW: freeze frame -> slow motion -> explode -> SOLVED -> confetti!
      this.hitStopTimer = 0.09;
      this.timeScale = 0.22;
      this.timeScaleTimer = 1.05;
      this.triggerShake(0.45, 14);
      sound.playSolved();
      this.renderer.bossRenderer.triggerSolved();
      this.spawnBurst(this.bossX, this.bossY, 0x22d3ee, 28, 260);
      this.spawnBurst(this.bossX, this.bossY, 0xfacc15, 22, 220);

      if (!this.reducedMotion) {
        try {
          void confetti({ particleCount: 95, spread: 80, origin: { y: 0.52 } });
        } catch {
          // Ignore confetti errors in restricted headless contexts
        }
      }

      if (this.mode === 'endless') {
        this.bossSolvedDelay = 1.6;
        this.bulletPool.clearAll();
        this.slowZonePool.clearAll();
      } else {
        this.bossSolvedDelay = 2.4;
        this.bulletPool.clearAll();
        this.enemyPool.clearAll();
        this.slowZonePool.clearAll();
        this.playerInvuln = 10;
      }
    }
  }

  private spawnSubmitPortal(): void {
    this.submitActive = true;
    const angle = Math.atan2(-this.playerY, -this.playerX);
    const dist = 230;
    this.submitX = Math.max(-this.arenaRadius + 90, Math.min(this.arenaRadius - 90, this.playerX + Math.cos(angle) * dist));
    this.submitY = Math.max(-this.arenaRadius + 90, Math.min(this.arenaRadius - 90, this.playerY + Math.sin(angle) * dist));
    this.addFloatingText('REACH SUBMIT!', this.submitX, this.submitY - 54, 0x22d3ee, 1.3);
  }

  private updateBullets(dt: number): void {
    this.bulletPool.forEachActive((b) => {
      b.life -= dt;
      if (b.life <= 0) {
        b.active = false;
        return;
      }
      b.x += b.vx * dt;
      b.y += b.vy * dt;

      if (b.fromEnemy) {
        if (Math.hypot(b.x - this.playerX, b.y - this.playerY) < b.radius + 11) {
          b.active = false;
          this.hurtPlayer(b.damage, b.x, b.y);
        }
        return;
      }

      // Check Final Boss hit
      if (this.bossActive && !this.bossDefeated && !b.hitIds.has(-99)) {
        if (Math.hypot((b.x - this.bossX) * 0.6, b.y - this.bossY) < 62 + b.radius) {
          b.hitIds.add(-99);
          this.damageFinalBoss(b.damage);
          this.spawnBurst(b.x, b.y, 0x22d3ee, 4, 90);
          if (b.pierce > 0) b.pierce--;
          else {
            b.active = false;
            return;
          }
        }
      }

      // Check Mid-boss hit
      if (this.midBossActive && !b.hitIds.has(-50)) {
        if (Math.hypot(b.x - this.midBossX, b.y - this.midBossY) < 42 + b.radius) {
          b.hitIds.add(-50);
          this.midBossHp -= b.damage;
          this.midBossHitFlash = 1;
          this.addFloatingText(`${Math.round(b.damage)}`, b.x, b.y - 16, 0xfacc15, 0.9);
          if (this.midBossHp <= 0) {
            this.midBossActive = false;
            this.midBossDefeated = true;
            this.score += 450;
            sound.playSolved();
            this.spawnBurst(this.midBossX, this.midBossY, 0x22d3ee, 20, 200);
            this.addFloatingText('WI-FI RESTORED!', this.midBossX, this.midBossY - 24, 0x22d3ee, 1.25);
          }
          if (b.pierce > 0) b.pierce--;
          else {
            b.active = false;
            return;
          }
        }
      }

      // Check Enemies
      for (const e of this.enemyPool.all()) {
        if (!e.active || b.hitIds.has(e.id)) continue;
        if (Math.hypot(b.x - e.x, b.y - e.y) < e.radius + b.radius + 3) {
          b.hitIds.add(e.id);
          this.damageEnemy(e, b.damage, b.x - b.vx * 0.01, b.y - b.vy * 0.01, b.knockback);
          if (b.pierce > 0) {
            b.pierce--;
          } else {
            b.active = false;
            break;
          }
        }
      }
    });
  }

  private updateGems(dt: number): void {
    const magnetRadius = 115 + (this.upgrades.chai >= 4 ? 75 : this.upgrades.chai * 12);

    this.gemPool.forEachActive((g) => {
      if (this.paused) return;
      g.pulse += dt * 5;
      const dx = this.playerX - g.x;
      const dy = this.playerY - g.y;
      const dist = Math.hypot(dx, dy);

      if (dist < magnetRadius) g.magnetized = true;
      if (g.magnetized && dist > 1) {
        const pullSpeed = 480;
        g.x += (dx / dist) * pullSpeed * dt;
        g.y += (dy / dist) * pullSpeed * dt;
      }

      if (dist < 20) {
        g.active = false;
        this.gemsCollected++;
        this.score += 10;
        this.progress += g.value;
        sound.playPickup();

        if (this.progress >= this.progressNeeded) {
          this.progress -= this.progressNeeded;
          this.level++;
          this.progressNeeded = Math.round(this.progressNeeded * 2 + 20);
          this.triggerLevelUp();
        }
      }
    });
  }

  private triggerLevelUp(): void {
    const available = UPGRADE_LIST.filter((u) => this.upgrades[u.id] < u.maxLevel);
    if (available.length === 0) {
      // All maxed: bonus score & Focus
      this.focus = Math.min(this.maxFocus, this.focus + 20);
      this.score += 200;
      return;
    }

    // Shuffle and pick 3
    const copy = [...available];
    for (let i = copy.length - 1; i > 0; i--) {
      const j = Math.floor(this.rng() * (i + 1));
      [copy[i], copy[j]] = [copy[j], copy[i]];
    }
    sound.playLevelUp();
    this.setPaused(true);
    this.callbacks.onLevelUp(copy.slice(0, 3));
  }

  private hurtPlayer(amount: number, srcX: number, srcY: number): void {
    if (this.playerInvuln > 0 || this.ended) return;
    amount = Math.round(amount * 0.7);
    this.focus = Math.max(0, this.focus - amount);
    this.damageTaken += amount;
    this.playerHitFlash = 1;
    this.playerInvuln = this.upgrades.ctrl_z >= 4 ? 0.85 : 0.55;
    sound.playPlayerHurt();
    this.triggerShake(0.2, 8);
    this.hitStopTimer = 0.03;

    const dx = this.playerX - srcX;
    const dy = this.playerY - srcY;
    const dist = Math.hypot(dx, dy) || 1;
    this.playerVx += (dx / dist) * 200;
    this.playerVy += (dy / dist) * 200;

    this.addFloatingText(`-${Math.round(amount)}`, this.playerX, this.playerY - 22, 0xff4d6d, 1.05);

    if (this.focus <= 0) {
      this.finishRun(false, 'focus_zero');
    }
  }

  private updateSlowZones(dt: number): void {
    this.slowZonePool.forEachActive((z) => {
      z.life -= dt;
      z.alpha = Math.min(1, z.life);
      if (z.life <= 0) z.active = false;
    });
  }

  private updateParticlesAndTexts(dt: number): void {
    this.particlePool.forEachActive((p) => {
      p.life -= dt;
      if (p.life <= 0) {
        p.active = false;
        return;
      }
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.vx *= Math.exp(-5 * dt);
      p.vy *= Math.exp(-5 * dt);
      p.alpha = p.life / p.maxLife;
    });

    this.floatingPool.forEachActive((ft) => {
      ft.life -= dt;
      if (ft.life <= 0) {
        ft.active = false;
        return;
      }
      ft.y += ft.vy * dt;
      ft.alpha = Math.min(1, (ft.life / ft.maxLife) * 1.4);
    });
  }

  private spawnBurst(x: number, y: number, color: number, count: number, speed: number): void {
    for (let i = 0; i < count; i++) {
      const p = this.particlePool.acquire();
      const a = this.rng() * Math.PI * 2;
      const spd = speed * (0.4 + this.rng() * 0.8);
      p.x = x;
      p.y = y;
      p.vx = Math.cos(a) * spd;
      p.vy = Math.sin(a) * spd;
      p.color = color;
      p.size = 2.5 + this.rng() * 3;
      p.maxLife = 0.25 + this.rng() * 0.25;
      p.life = p.maxLife;
      p.alpha = 1;
    }
  }

  private addFloatingText(text: string, x: number, y: number, color: number, scale: number): void {
    const ft = this.floatingPool.acquire();
    ft.text = text;
    ft.x = x;
    ft.y = y;
    ft.vy = -40;
    ft.color = color;
    ft.scale = scale;
    ft.maxLife = 0.65;
    ft.life = 0.65;
    ft.alpha = 1;
  }

  private triggerShake(duration: number, magnitude: number): void {
    this.shakeTime = Math.max(this.shakeTime, duration);
    this.shakeMag = Math.max(this.shakeMag, magnitude);
  }

  private formatClock(): string {
    if (this.mode === 'endless') {
      const mins = Math.floor(this.elapsed / 60);
      const secs = Math.floor(this.elapsed % 60);
      return `OVERTIME +${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
    }
    const ratio = Math.min(1, this.elapsed / STORY_DURATION);
    const totalGameMinutes = Math.min(359, Math.floor(ratio * 359));
    const hourRaw = 12 + Math.floor(totalGameMinutes / 60);
    const hour = hourRaw > 12 ? hourRaw - 12 : 12;
    const minute = totalGameMinutes % 60;
    return `${hour}:${String(minute).padStart(2, '0')}`;
  }

  private finishRun(won: boolean, reason: 'submitted' | 'focus_zero' | 'time_up'): void {
    this.ended = true;
    this.running = false;
    sound.stopMusic();
    if (this.rafId !== null) {
      cancelAnimationFrame(this.rafId);
      this.rafId = null;
    }

    const prevBest = GameEngine.getBestScore();
    const isNewBest = this.score > prevBest;
    const bestScore = Math.max(prevBest, this.score);
    try {
      localStorage.setItem(BEST_SCORE_KEY, String(bestScore));
      if (won) localStorage.setItem(WON_ONCE_KEY, '1');
    } catch {
      // Ignore storage errors
    }

    this.emitHud();
    this.callbacks.onRunEnd({
      won,
      mode: this.mode,
      problemText: this.problemText || this.bossConfig.bossName,
      bossName: this.bossConfig.bossName,
      score: this.score,
      bestScore,
      isNewBest,
      elapsedSeconds: this.elapsed,
      clockText: this.formatClock(),
      level: this.level,
      enemiesDefeated: this.enemiesDefeated,
      gemsCollected: this.gemsCollected,
      dashesUsed: this.dashesUsed,
      cutScopeUses: this.cutScopeUses,
      hallucinationsSpawned: this.hallucinationsSpawned,
      damageTaken: Math.round(this.damageTaken),
      midBossDefeated: this.midBossDefeated,
      bossDefeated: this.bossDefeated,
      reason,
      upgrades: { ...this.upgrades },
    });
  }

  private emitHud(): void {
    const timeProgress = this.mode === 'endless' ? (this.elapsed % 180) / 180 : Math.min(1, this.elapsed / STORY_DURATION);
    const dashBaseCd = this.upgrades.chai >= 3 ? 1.15 : 1.55;
    this.callbacks.onHudUpdate({
      focus: Math.ceil(this.focus),
      maxFocus: this.maxFocus,
      progress: this.progress,
      progressNeeded: this.progressNeeded,
      level: this.level,
      score: this.score,
      clockText: this.formatClock(),
      timeProgress,
      place: getPlaceForProgress(timeProgress),
      dashCooldownRatio: Math.min(1, this.dashCooldown / dashBaseCd),
      bossActive: this.bossActive && !this.bossDefeated,
      bossName: this.bossConfig.bossName,
      bossWeakPoint: this.bossConfig.weakPoint,
      bossHp: Math.ceil(this.bossHp),
      bossMaxHp: this.bossMaxHp,
      bossTaunt: this.bossCurrentTaunt,
      midBossActive: this.midBossActive,
      midBossHp: Math.ceil(this.midBossHp),
      midBossMaxHp: this.midBossMaxHp,
      submitActive: this.submitActive,
      upgrades: { ...this.upgrades },
      endlessWave: this.endlessWave,
      enemyCount: this.enemyPool.countActive(),
      objective: this.bossDefeated
        ? 'PROBLEM SOLVED!'
        : this.bossSpawned && this.bossActive
          ? 'Knock every letter off your boss. Dodge the shots!'
          : `Squash bugs to wake your boss  ${Math.min(this.enemiesDefeated, BUGS_TO_WAKE)}/${BUGS_TO_WAKE}`,
    });
  }

  private renderFrame(): void {
    const duckPositions: Array<{ x: number; y: number }> = [];
    const ducks = this.upgrades.rubber_duck;
    const orbitR = 54 + ducks * 6;
    for (let i = 0; i < ducks; i++) {
      const a = this.duckAngle + (i / ducks) * Math.PI * 2;
      duckPositions.push({ x: this.playerX + Math.cos(a) * orbitR, y: this.playerY + Math.sin(a) * orbitR });
    }

    const dronePositions: Array<{ x: number; y: number }> = [];
    const aiLv = this.upgrades.ai_teammate;
    if (aiLv > 0) {
      const droneCount = aiLv >= 3 ? 2 : 1;
      for (let i = 0; i < droneCount; i++) {
        dronePositions.push(this.getDronePosition(i, droneCount));
      }
    }

    const shakeOffsetX = this.shakeTime > 0 ? (Math.random() - 0.5) * 2 * this.shakeMag : 0;
    const shakeOffsetY = this.shakeTime > 0 ? (Math.random() - 0.5) * 2 * this.shakeMag : 0;

    const timeProgress = this.mode === 'endless' ? (this.elapsed % 180) / 180 : Math.min(1, this.elapsed / STORY_DURATION);
    const state: RenderWorldState = {
      playerX: this.playerX,
      playerY: this.playerY,
      playerVx: this.playerVx,
      playerVy: this.playerVy,
      playerAimAngle: this.playerAimAngle,
      playerHitFlash: this.playerHitFlash,
      playerInvuln: this.playerInvuln,
      playerDashing: this.dashTimer > 0,
      dashTrail: this.dashTrail,
      muzzleFlash: this.muzzleFlash,
      duckPositions,
      dronePositions,
      cutScopeWaveRadius: this.cutScopeWaveRadius,
      cutScopeWaveAlpha: this.cutScopeWaveAlpha,
      enemies: this.enemyPool.all().filter((e) => e.active),
      bullets: this.bulletPool.all().filter((b) => b.active),
      gems: this.gemPool.all().filter((g) => g.active),
      particles: this.particlePool.all().filter((p) => p.active),
      floatingTexts: this.floatingPool.all().filter((ft) => ft.active),
      slowZones: this.slowZonePool.all().filter((z) => z.active),
      midBoss: {
        active: this.midBossActive,
        x: this.midBossX,
        y: this.midBossY,
        hp: this.midBossHp,
        maxHp: this.midBossMaxHp,
        pulse: this.midBossPulse,
        hitFlash: this.midBossHitFlash,
      },
      boss: {
        active: this.bossActive,
        x: this.bossX,
        y: this.bossY,
        hp: this.bossHp,
        maxHp: this.bossMaxHp,
        color: parseInt(this.bossConfig.color.replace('#', ''), 16) || 0xff4d6d,
        warningAlpha: this.bossChargeTelegraph > 0 ? 1 : 0,
      },
      arenaRadius: this.arenaRadius,
      maxArenaRadius: this.maxArenaRadius,
      submitPortal: {
        active: this.submitActive,
        x: this.submitX,
        y: this.submitY,
        pulse: this.submitPulse,
      },
      place: getPlaceForProgress(timeProgress),
      placeTransitionAlpha: this.placeTransitionAlpha,
      darkenAlpha: this.darkenAlpha,
      shakeOffsetX,
      shakeOffsetY,
      elapsed: this.elapsed,
    };

    this.renderer.render(state);
  }
}
