export type GameMode = 'story' | 'daily' | 'endless' | 'demo';

export type ScreenId =
  | 'title'
  | 'input'
  | 'howto'
  | 'brief'
  | 'hud'
  | 'pause'
  | 'levelup'
  | 'crisis'
  | 'result';

export type BossShape =
  | 'monolith'
  | 'hydra'
  | 'spiral'
  | 'glitch'
  | 'swarm_core'
  | 'crown';

export type BossAttack =
  | 'charge'
  | 'bullet_ring'
  | 'spiral'
  | 'summon_minions'
  | 'slow_zone'
  | 'shrinking_arena';

export interface BossConfig {
  bossName: string;
  intro: string;
  taunts: [string, string, string, string];
  color: string;
  shape: BossShape;
  attacks: [BossAttack, BossAttack, BossAttack];
  weakPoint: string;
  victoryLine: string;
  isFallback?: boolean;
  source?: 'ai' | 'fallback' | 'daily';
}

export type UpgradeId =
  | 'commit'
  | 'chai'
  | 'rubber_duck'
  | 'ctrl_z'
  | 'cut_scope'
  | 'ai_teammate';

export interface UpgradeDef {
  id: UpgradeId;
  name: string;
  tagline: string;
  accent: string;
  icon: string;
  maxLevel: number;
  levelDescriptions: [string, string, string, string, string];
}

export type EnemyType = 'bug' | 'notification' | 'scope_creep' | 'merge_conflict';

export type PlaceId = 'bedroom' | 'hall' | 'stage';

export interface PlaceConfig {
  id: PlaceId;
  name: string;
  timeRange: string;
  bgColor: number;
  gridColor: number;
  accentColor: number;
  ambientTint: number;
  floorLabel: string;
}

export interface RunStats {
  won: boolean;
  mode: GameMode;
  problemText: string;
  bossName: string;
  score: number;
  bestScore: number;
  isNewBest: boolean;
  elapsedSeconds: number;
  clockText: string;
  level: number;
  enemiesDefeated: number;
  gemsCollected: number;
  dashesUsed: number;
  cutScopeUses: number;
  hallucinationsSpawned: number;
  damageTaken: number;
  midBossDefeated: boolean;
  bossDefeated: boolean;
  reason: 'submitted' | 'focus_zero' | 'time_up';
  upgrades: Record<UpgradeId, number>;
}

export interface HudSnapshot {
  objective: string;
  focus: number;
  maxFocus: number;
  progress: number;
  progressNeeded: number;
  level: number;
  score: number;
  clockText: string;
  timeProgress: number; // 0 to 1
  place: PlaceConfig;
  dashCooldownRatio: number; // 0 ready, 1 cooling
  bossActive: boolean;
  bossName: string;
  bossWeakPoint: string;
  bossHp: number;
  bossMaxHp: number;
  bossTaunt: string;
  midBossActive: boolean;
  midBossHp: number;
  midBossMaxHp: number;
  submitActive: boolean;
  upgrades: Record<UpgradeId, number>;
  endlessWave: number;
  enemyCount: number;
}
