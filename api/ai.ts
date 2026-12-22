import type { VercelRequest, VercelResponse } from '@vercel/node';

const ALLOWED_SHAPES = ['monolith', 'hydra', 'spiral', 'glitch', 'swarm_core', 'crown'] as const;
const ALLOWED_ATTACKS = [
  'charge',
  'bullet_ring',
  'spiral',
  'summon_minions',
  'slow_zone',
  'shrinking_arena',
] as const;

const CRISIS_RE =
  /\b(kill\s*myself|end\s*my\s*life|want\s*to\s*die|wanna\s*die|suicide|suicidal|self[\s-]*harm|cut\s*myself|hurt\s*myself|no\s*reason\s*to\s*live|better\s*off\s*dead|overdose)\b/i;

function clampString(val: unknown, fallback: string, maxLen: number): string {
  if (typeof val !== 'string') return fallback;
  const clean = val.replace(/[\r\n\t]+/g, ' ').replace(/\s+/g, ' ').trim();
  return clean ? clean.slice(0, maxLen) : fallback;
}

function clampColor(val: unknown, fallback: string): string {
  if (typeof val !== 'string') return fallback;
  const m = val.trim().match(/^#([0-9a-fA-F]{6})$/);
  if (!m) return fallback;
  const hex = m[1];
  const r = parseInt(hex.slice(0, 2), 16);
  const g = parseInt(hex.slice(2, 4), 16);
  const b = parseInt(hex.slice(4, 6), 16);
  const lum = (0.299 * r + 0.587 * g + 0.114 * b) / 255;
  return lum >= 0.28 ? `#${hex.toUpperCase()}` : fallback;
}

function validateBossJson(raw: unknown): Record<string, unknown> | null {
  if (!raw || typeof raw !== 'object') return null;
  const o = raw as Record<string, unknown>;
  const shape = ALLOWED_SHAPES.includes(o.shape as (typeof ALLOWED_SHAPES)[number])
    ? o.shape
    : 'glitch';

  const rawAttacks = Array.isArray(o.attacks) ? o.attacks : [];
  const attacks: string[] = [];
  for (const a of rawAttacks) {
    if (ALLOWED_ATTACKS.includes(a as (typeof ALLOWED_ATTACKS)[number]) && !attacks.includes(a as string)) {
      attacks.push(a as string);
    }
    if (attacks.length === 3) break;
  }
  for (const def of ['bullet_ring', 'charge', 'summon_minions']) {
    if (attacks.length >= 3) break;
    if (!attacks.includes(def)) attacks.push(def);
  }

  const rawTaunts = Array.isArray(o.taunts) ? o.taunts : [];
  const taunts = [
    clampString(rawTaunts[0], 'The clock is ticking.', 64),
    clampString(rawTaunts[1], 'One more thing went wrong.', 64),
    clampString(rawTaunts[2], 'Focus is slipping away.', 64),
    clampString(rawTaunts[3], 'Can you ship before 5:59?', 64),
  ];

  return {
    bossName: clampString(o.bossName, 'The Deadline Phantom', 40),
    intro: clampString(o.intro, 'Your real problem took physical form.', 96),
    taunts,
    color: clampColor(o.color, '#FF4D6D'),
    shape,
    attacks,
    weakPoint: clampString(o.weakPoint, 'Steady focus', 36),
    victoryLine: clampString(o.victoryLine, 'Solved and shipped.', 72),
  };
}

async function callLLM(systemPrompt: string, userPrompt: string): Promise<string | null> {
  const geminiKey = process.env.GEMINI_API_KEY?.trim();
  const groqKey = process.env.GROQ_API_KEY?.trim();

  if (geminiKey) {
    const url = `https://generativelanguage.googleapis.com/v1beta/models/gemini-3.5-flash-lite:generateContent?key=${encodeURIComponent(geminiKey)}`;
    const resp = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      signal: AbortSignal.timeout(7000),
      body: JSON.stringify({
        systemInstruction: { parts: [{ text: systemPrompt }] },
        contents: [{ role: 'user', parts: [{ text: userPrompt }] }],
        generationConfig: {
          temperature: 0.7,
          maxOutputTokens: 2048,
          responseMimeType: 'application/json',
        },
      }),
    });
    if (!resp.ok) {
      console.error('Gemini error', resp.status);
      return null;
    }
    const data = (await resp.json()) as {
      candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }>;
    };
    return data?.candidates?.[0]?.content?.parts?.[0]?.text ?? null;
  }

  if (groqKey) {
    const resp = await fetch('https://api.groq.com/openai/v1/chat/completions', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${groqKey}`,
      },
      signal: AbortSignal.timeout(7000),
      body: JSON.stringify({
        model: 'openai/gpt-oss-20b',
        temperature: 0.7,
        max_tokens: 340,
        response_format: { type: 'json_object' },
        messages: [
          { role: 'system', content: systemPrompt },
          { role: 'user', content: userPrompt },
        ],
      }),
    });
    if (!resp.ok) return null;
    const data = (await resp.json()) as {
      choices?: Array<{ message?: { content?: string } }>;
    };
    return data?.choices?.[0]?.message?.content ?? null;
  }

  return null;
}

export default async function handler(req: VercelRequest, res: VercelResponse) {
  res.setHeader('Cache-Control', 'no-store');
  if (req.method !== 'POST') {
    return res.status(405).json({ error: 'Method not allowed' });
  }

  const body = (req.body && typeof req.body === 'object' ? req.body : {}) as Record<string, unknown>;
  const action = body.action;

  if (action === 'boss') {
    const problem = clampString(body.problem, '', 120);
    if (!problem) {
      return res.status(200).json({ fallback: true });
    }
    if (CRISIS_RE.test(problem)) {
      return res.status(200).json({ crisis: true });
    }

    const systemPrompt =
      'You design a creative video game boss representing a player stress/problem. ' +
      'Rules: Keep bosses kind, playful, and symbolic of the problem itself. Never insult the player. Never name real people. ' +
      'Return valid JSON only with keys: bossName (max 36 chars), intro (1 short line max 90 chars), ' +
      'taunts (array of exactly 4 short lines max 58 chars each), color (bright hex like #FF4D6D or #F97316), ' +
      'shape (one of: monolith, hydra, spiral, glitch, swarm_core, crown), ' +
      'attacks (array of 3 distinct strings from: charge, bullet_ring, spiral, summon_minions, slow_zone, shrinking_arena), ' +
      'weakPoint (short phrase max 32 chars), victoryLine (short celebrating line max 68 chars).';

    try {
      const text = await callLLM(systemPrompt, `Player problem: "${problem}"`);
      if (!text) return res.status(200).json({ fallback: true });
      const parsed = JSON.parse(text) as unknown;
      const validated = validateBossJson(parsed);
      if (!validated) return res.status(200).json({ fallback: true });
      return res.status(200).json({ boss: validated, source: 'ai' });
    } catch {
      return res.status(200).json({ fallback: true });
    }
  }

  if (action === 'verdict') {
    const stats = (body.stats && typeof body.stats === 'object' ? body.stats : {}) as Record<string, unknown>;
    const bossName = clampString(stats.bossName, 'the deadline', 40);
    const won = Boolean(stats.won);
    const score = Math.max(0, Math.min(999999, Number(stats.score) || 0));
    const enemiesDefeated = Math.max(0, Math.min(99999, Number(stats.enemiesDefeated) || 0));
    const dashesUsed = Math.max(0, Math.min(9999, Number(stats.dashesUsed) || 0));
    const cutScopeUses = Math.max(0, Math.min(99, Number(stats.cutScopeUses) || 0));
    const hallucinationsSpawned = Math.max(0, Math.min(999, Number(stats.hallucinationsSpawned) || 0));
    const clockText = clampString(stats.clockText, '5:59', 24);

    const systemPrompt =
      'You are a witty, kind hackathon judge giving a 1-2 sentence verdict on a game run. ' +
      'Never insult the player. Reference 2 real numbers from the stats naturally. ' +
      'Return JSON only: { "verdict": "..." } (max 175 characters).';

    const userPrompt = JSON.stringify({
      won,
      bossName,
      clockText,
      score,
      enemiesDefeated,
      dashesUsed,
      cutScopeUses,
      hallucinationsSpawned,
    });

    try {
      const text = await callLLM(systemPrompt, userPrompt);
      if (!text) return res.status(200).json({ fallback: true });
      const parsed = JSON.parse(text) as Record<string, unknown>;
      const verdict = clampString(parsed?.verdict, '', 180);
      if (!verdict) return res.status(200).json({ fallback: true });
      return res.status(200).json({ verdict, source: 'ai' });
    } catch {
      return res.status(200).json({ fallback: true });
    }
  }

  return res.status(400).json({ error: 'Unknown action' });
}
