import type { BossAttack, BossConfig, BossShape } from '../types/game';

export const ALLOWED_SHAPES: readonly BossShape[] = [
  'monolith',
  'hydra',
  'spiral',
  'glitch',
  'swarm_core',
  'crown',
];

export const ALLOWED_ATTACKS: readonly BossAttack[] = [
  'charge',
  'bullet_ring',
  'spiral',
  'summon_minions',
  'slow_zone',
  'shrinking_arena',
];

const CRISIS_PATTERNS: RegExp[] = [
  /\b(kill\s*myself|end\s*my\s*life|want\s*to\s*die|wanna\s*die|suicide|suicidal|self[\s-]*harm|cut\s*myself|hurt\s*myself|no\s*reason\s*to\s*live|better\s*off\s*dead|overdose)\b/i,
];

export function isCrisisText(input: string): boolean {
  const normalized = input.trim();
  if (!normalized) return false;
  return CRISIS_PATTERNS.some((re) => re.test(normalized));
}

export const FALLBACK_BOSSES: BossConfig[] = [
  {
    bossName: 'The 2 AM Segfault',
    intro: 'Everything compiled cleanly until five minutes before demo.',
    taunts: [
      'Undefined is not a function.',
      'Works on my machine.',
      'Line 142 sends its regards.',
      'Have you tried clearing cache?',
    ],
    color: '#FF4D6D',
    shape: 'glitch',
    attacks: ['bullet_ring', 'charge', 'summon_minions'],
    weakPoint: 'Stack trace clarity',
    victoryLine: 'Null pointer patched. Ship it.',
    isFallback: true,
    source: 'fallback',
  },
  {
    bossName: 'Infinite Tab Cascade',
    intro: 'Forty-seven docs open and none of them have the answer.',
    taunts: [
      'One more tutorial will fix it.',
      'Wait, what did you open this tab for?',
      'RAM usage approaching orbit.',
      'Look, another shiny framework.',
    ],
    color: '#F97316',
    shape: 'swarm_core',
    attacks: ['spiral', 'summon_minions', 'slow_zone'],
    weakPoint: 'Closing the extras',
    victoryLine: 'One tab left. Pure focus.',
    isFallback: true,
    source: 'fallback',
  },
  {
    bossName: 'The Unfinished Pitch',
    intro: 'Sixty seconds left and slide two is still a blank rectangle.',
    taunts: [
      'The judges are looking at the clock.',
      'Is this font readable from row ten?',
      'Too much text on one slide.',
      'Wait, where did the demo link go?',
    ],
    color: '#EC4899',
    shape: 'monolith',
    attacks: ['shrinking_arena', 'bullet_ring', 'charge'],
    weakPoint: 'One clear sentence',
    victoryLine: 'Story locked. Mic ready.',
    isFallback: true,
    source: 'fallback',
  },
  {
    bossName: 'Merge Conflict Hydra',
    intro: 'Two branches touched the same file and neither will yield.',
    taunts: [
      '<<<<<<< HEAD has entered the chat.',
      'Accept both changes? Bold choice.',
      'Who refactored utils at 4 AM?',
      'Rebase rejected.',
    ],
    color: '#FB7185',
    shape: 'hydra',
    attacks: ['summon_minions', 'spiral', 'charge'],
    weakPoint: 'Clean boundaries',
    victoryLine: 'Rebased cleanly. Zero conflicts.',
    isFallback: true,
    source: 'fallback',
  },
  {
    bossName: 'Deploy Freeze Spiral',
    intro: 'The build passed locally. Production disagrees strongly.',
    taunts: [
      'Missing environment variable.',
      'CORS blocked your ambition.',
      'Cold start taking a coffee break.',
      'Build failed in 0.4 seconds.',
    ],
    color: '#F43F5E',
    shape: 'spiral',
    attacks: ['slow_zone', 'spiral', 'bullet_ring'],
    weakPoint: 'Calm rollback check',
    victoryLine: 'Green checkmark. Live URL up.',
    isFallback: true,
    source: 'fallback',
  },
  {
    bossName: 'Perfectionism Crown',
    intro: 'Tweaking one pixel while the whole deadline sprints away.',
    taunts: [
      'Nobody will notice, except you.',
      'Rewrite it from scratch? No!',
      'Done beats flawless every time.',
      'Stop polishing the corner.',
    ],
    color: '#A855F7',
    shape: 'crown',
    attacks: ['shrinking_arena', 'slow_zone', 'bullet_ring'],
    weakPoint: 'Shipping Version One',
    victoryLine: 'Shipped rough, won anyway.',
    isFallback: true,
    source: 'fallback',
  },
];

function sanitizeString(value: unknown, fallback: string, maxLen: number): string {
  if (typeof value !== 'string') return fallback;
  const cleaned = value.replace(/[\r\n\t]+/g, ' ').replace(/\s+/g, ' ').trim();
  if (!cleaned) return fallback;
  return cleaned.slice(0, maxLen);
}

function sanitizeHexColor(value: unknown, fallback: string): string {
  if (typeof value !== 'string') return fallback;
  const match = value.trim().match(/^#([0-9a-fA-F]{6})$/);
  if (!match) return fallback;
  // Ensure the color isn't near-black so the boss remains visible on #070914
  const hex = match[1];
  const r = parseInt(hex.slice(0, 2), 16);
  const g = parseInt(hex.slice(2, 4), 16);
  const b = parseInt(hex.slice(4, 6), 16);
  const lum = (0.299 * r + 0.587 * g + 0.114 * b) / 255;
  if (lum < 0.28) return fallback;
  return `#${hex.toUpperCase()}`;
}

export function pickFallbackBoss(seedText: string): BossConfig {
  let hash = 2166136261;
  for (let i = 0; i < seedText.length; i++) {
    hash ^= seedText.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  const idx = Math.abs(hash) % FALLBACK_BOSSES.length;
  const base = FALLBACK_BOSSES[idx];
  return {
    ...base,
    taunts: [...base.taunts] as [string, string, string, string],
    attacks: [...base.attacks] as [BossAttack, BossAttack, BossAttack],
    source: 'fallback',
  };
}

export function getDailyBoss(date = new Date()): { boss: BossConfig; dateKey: string; seed: number } {
  const y = date.getUTCFullYear();
  const m = String(date.getUTCMonth() + 1).padStart(2, '0');
  const d = String(date.getUTCDate()).padStart(2, '0');
  const dateKey = `${y}-${m}-${d}`;
  let hash = 2166136261;
  for (let i = 0; i < dateKey.length; i++) {
    hash ^= dateKey.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  const seed = Math.abs(hash);
  const base = FALLBACK_BOSSES[seed % FALLBACK_BOSSES.length];
  return {
    dateKey,
    seed,
    boss: {
      ...base,
      taunts: [...base.taunts] as [string, string, string, string],
      attacks: [...base.attacks] as [BossAttack, BossAttack, BossAttack],
      isFallback: true,
      source: 'daily',
    },
  };
}

export function validateBossPayload(raw: unknown, seedText: string): BossConfig {
  const fb = pickFallbackBoss(seedText);
  if (!raw || typeof raw !== 'object') return fb;
  const obj = raw as Record<string, unknown>;

  const rawTaunts = Array.isArray(obj.taunts) ? obj.taunts : [];
  const taunts: [string, string, string, string] = [
    sanitizeString(rawTaunts[0], fb.taunts[0], 64),
    sanitizeString(rawTaunts[1], fb.taunts[1], 64),
    sanitizeString(rawTaunts[2], fb.taunts[2], 64),
    sanitizeString(rawTaunts[3], fb.taunts[3], 64),
  ];

  const shape: BossShape = ALLOWED_SHAPES.includes(obj.shape as BossShape)
    ? (obj.shape as BossShape)
    : fb.shape;

  const rawAttacks = Array.isArray(obj.attacks) ? obj.attacks : [];
  const validAttacks: BossAttack[] = [];
  for (const atk of rawAttacks) {
    if (ALLOWED_ATTACKS.includes(atk as BossAttack) && !validAttacks.includes(atk as BossAttack)) {
      validAttacks.push(atk as BossAttack);
    }
    if (validAttacks.length === 3) break;
  }
  for (const fallbackAtk of fb.attacks) {
    if (validAttacks.length >= 3) break;
    if (!validAttacks.includes(fallbackAtk)) validAttacks.push(fallbackAtk);
  }

  return {
    bossName: sanitizeString(obj.bossName, fb.bossName, 40),
    intro: sanitizeString(obj.intro, fb.intro, 96),
    taunts,
    color: sanitizeHexColor(obj.color, fb.color),
    shape,
    attacks: [validAttacks[0], validAttacks[1], validAttacks[2]],
    weakPoint: sanitizeString(obj.weakPoint, fb.weakPoint, 36),
    victoryLine: sanitizeString(obj.victoryLine, fb.victoryLine, 72),
    isFallback: false,
    source: 'ai',
  };
}
