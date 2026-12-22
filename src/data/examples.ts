import type { RunStats } from '../types/game';

export const PROBLEM_EXAMPLES: string[] = [
  'My demo crashes only when someone watches',
  'Three bugs left and the Wi-Fi just died',
  'I kept adding features instead of finishing',
  'Forgot to deploy and the clock is at 5:40',
];

export function computeRank(stats: RunStats): { grade: string; label: string } {
  if (!stats.won) {
    if (stats.bossDefeated) return { grade: 'B', label: 'So Close to Submit' };
    if (stats.elapsedSeconds >= 120) return { grade: 'C', label: 'Midnight Survivor' };
    return { grade: 'D', label: 'Needs More Chai' };
  }
  const s = stats.score;
  if (s >= 6500 && stats.damageTaken < 60) return { grade: 'S+', label: 'Legendary Shipper' };
  if (s >= 4500) return { grade: 'S', label: 'Clutch Finisher' };
  if (s >= 2800) return { grade: 'A', label: 'Deadline Breaker' };
  return { grade: 'B+', label: 'Shipped in Time' };
}

export function buildFallbackVerdict(stats: RunStats): string {
  if (stats.won) {
    if (stats.cutScopeUses >= 2) {
      return `Cut ${stats.cutScopeUses} features, beat ${stats.bossName}, and hit Submit at ${stats.clockText}. Brutal, smart, shipped.`;
    }
    if (stats.hallucinationsSpawned >= 3) {
      return `Your AI teammate spawned ${stats.hallucinationsSpawned} extra bugs and you still cleared ${stats.bossName} by ${stats.clockText}. Pure poise.`;
    }
    if (stats.dashesUsed >= 15) {
      return `Dashed ${stats.dashesUsed} times through pure chaos and turned "${stats.bossName}" into SOLVED at ${stats.clockText}.`;
    }
    return `Beat ${stats.bossName} with ${stats.enemiesDefeated} bugs squashed and hit Submit before 5:59. Judges approve.`;
  }
  if (stats.reason === 'time_up') {
    return `The clock struck 5:59 before Submit locked in. ${stats.enemiesDefeated} bugs squashed — one faster run takes it.`;
  }
  return `Focus hit zero against ${stats.bossName} at ${stats.clockText}. Grab Chai earlier and dash through the rings.`;
}
