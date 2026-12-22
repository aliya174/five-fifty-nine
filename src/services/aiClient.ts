import { isCrisisText, pickFallbackBoss, validateBossPayload } from '../data/bosses';
import { buildFallbackVerdict } from '../data/examples';
import type { BossConfig, RunStats } from '../types/game';

export interface BossFetchResult {
  crisis: boolean;
  boss: BossConfig;
}

export async function generateBossFromProblem(problem: string): Promise<BossFetchResult> {
  const trimmed = problem.trim().slice(0, 120);
  if (isCrisisText(trimmed)) {
    return { crisis: true, boss: pickFallbackBoss('crisis') };
  }
  if (!trimmed) {
    return { crisis: false, boss: pickFallbackBoss('midnight') };
  }

  const controller = new AbortController();
  const timeout = window.setTimeout(() => controller.abort(), 4000);

  try {
    const resp = await fetch('/api/ai', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      signal: controller.signal,
      body: JSON.stringify({ action: 'boss', problem: trimmed }),
    });
    if (!resp.ok) {
      return { crisis: false, boss: pickFallbackBoss(trimmed) };
    }
    const data = (await resp.json()) as {
      crisis?: boolean;
      fallback?: boolean;
      boss?: unknown;
    };
    if (data.crisis) {
      return { crisis: true, boss: pickFallbackBoss('crisis') };
    }
    if (data.fallback || !data.boss) {
      return { crisis: false, boss: pickFallbackBoss(trimmed) };
    }
    return {
      crisis: false,
      boss: validateBossPayload(data.boss, trimmed),
    };
  } catch {
    return { crisis: false, boss: pickFallbackBoss(trimmed) };
  } finally {
    window.clearTimeout(timeout);
  }
}

export async function generateJudgeVerdict(stats: RunStats): Promise<string> {
  const fallback = buildFallbackVerdict(stats);
  const controller = new AbortController();
  const timeout = window.setTimeout(() => controller.abort(), 4000);

  try {
    const resp = await fetch('/api/ai', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      signal: controller.signal,
      body: JSON.stringify({
        action: 'verdict',
        stats: {
          won: stats.won,
          bossName: stats.bossName,
          clockText: stats.clockText,
          score: stats.score,
          enemiesDefeated: stats.enemiesDefeated,
          dashesUsed: stats.dashesUsed,
          cutScopeUses: stats.cutScopeUses,
          hallucinationsSpawned: stats.hallucinationsSpawned,
        },
      }),
    });
    if (!resp.ok) return fallback;
    const data = (await resp.json()) as { verdict?: string; fallback?: boolean };
    if (data.fallback || typeof data.verdict !== 'string' || !data.verdict.trim()) {
      return fallback;
    }
    return data.verdict.trim().slice(0, 185);
  } catch {
    return fallback;
  } finally {
    window.clearTimeout(timeout);
  }
}
