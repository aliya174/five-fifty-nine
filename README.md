# 5:59

A midnight-hackathon top-down survival action game where **your real problem becomes the final boss** you have to defeat before **5:59**.

- **Live Game:** https://five-fifty-nine.vercel.app
- **Source Code:** https://github.com/aliya174/five-fifty-nine

![5:59 Thumbnail](docs/thumbnail-1200x800.png)

---

## What It Does

You start at **12:00** with a looming **5:59** deadline. Move with **WASD / Arrow keys** (or the on-screen touch joystick), auto-fire weapons at waves of **Bugs**, **Notifications**, **Scope Creep**, and **Merge Conflicts**, and press **Space** (or tap **DASH**) for brief invincibility.

Collect **Progress** gems to level up and choose from 6 upgrades (5 levels each):
- **Commit** — focused auto-fire shots that scale to piercing quad bursts
- **Chai** — boosts movement speed, fire rate, dash cooldown, and gem magnet range
- **Rubber Duck** — orbiting debugger ducks that block bullets and shred nearby swarms
- **Ctrl+Z** — restores lost **Focus** (health) and increases max Focus capacity
- **Cut Scope** — screen-clearing blast that also deducts 80 score
- **AI Teammate** — helper drones that deal strong damage, but occasionally hallucinate and spawn a Bug

A run lasts up to 90 seconds (shown as 12:00 to 5:59): squash 12 bugs to wake **your boss**, then knock every letter off it. Also includes **Daily Boss** and **Endless** (unlocked after one win).

---

## The Twist

Before the run starts, the game asks **"What's stressing you today?"** (up to 120 characters).

- Your typed sentence **flies off the input box** and swirls into the arena to form **the boss's physical body** letter by letter (with full system-font fallback for non-English scripts).
- Every hit **knocks real letters off** the boss—they spin, bounce, and shatter as health drops.
- On the killing blow, time slows down, every remaining letter explodes, and the fragments **regroup to spell `SOLVED`** with confetti.
- Want to see it immediately? Click **Quick boss fight** on the home screen to jump straight to the boss with strong upgrades.

---

## AI Mode & Safety

A single Vercel serverless function ([`api/ai.ts`](api/ai.ts)) sends the player's problem text to an LLM and requests JSON only:
- `bossName`, `intro`, 4 `taunts`, `color`, `shape` (`monolith`, `hydra`, `spiral`, `glitch`, `swarm_core`, `crown`), 3 `attacks` (`charge`, `bullet_ring`, `spiral`, `summon_minions`, `slow_zone`, `shrinking_arena`), `weakPoint`, and `victoryLine`.
- After the run finishes, the same endpoint generates a short, funny **Judge's Verdict** referencing your real run stats.
- **Privacy & Kindness:** Nothing the player types is saved or logged. Prompts instruct the AI to symbolize the problem kindly, never insult the player, and never name real people.
- **Crisis Guardrail:** If input mentions self-harm or crisis language, no boss is generated; the game calmly shows a supportive message encouraging talking to someone trusted along with India's 24/7 **Tele-MANAS helpline (`14416`)**.

---

## How AI Output Is Checked

Every LLM response is treated as untrusted input and verified on both the server ([`api/ai.ts`](api/ai.ts)) and the client ([`src/data/bosses.ts`](src/data/bosses.ts)):
1. **Timeouts** (7 seconds on the server, 8.5 seconds in the browser).
2. **Allowlist enforcement** for `shape` and `attacks` (invalid entries fall back to safe defaults).
3. **Hex & contrast clamping** for `color` (must be `#RRGGBB` with luminance `>= 0.28` so the boss stays visible on the `#070914` midnight background).
4. **Length & whitespace sanitization** on all strings (`bossName <= 40`, `intro <= 96`, `taunts <= 64`, `verdict <= 180`).
5. **Zero-key fallback:** If no API key is configured, the request times out, or JSON validation fails, the game falls back seamlessly to 6 built-in bosses and local verdicts.

---

## Free Models Used

The serverless function works with either free-tier provider via Vercel environment variables:
- **Google Gemini (Free Tier):** `gemini-3.5-flash-lite` via `GEMINI_API_KEY` (`responseMimeType: "application/json"`)
- **Groq Cloud (Free Tier):** `openai/gpt-oss-20b` via `GROQ_API_KEY` (`response_format: { type: "json_object" }`)

API keys live strictly in Vercel environment variables—never in client code or GitHub.

---

## Scoring

- **Bugs / Notifications / Merge Conflicts:** +18 points each
- **Scope Creep:** +35 points
- **Progress Gems:** +10 points
- **Final Boss Defeated:** +1,200 points
- **Boss solved before 5:59:** +1,000 base bonus plus +40 points per remaining second
- **Cut Scope Upgrade:** -80 points per activation in exchange for a screen-clearing blast
- **Ranks:** `D`, `C`, `B`, `B+`, `A`, `S`, `S+`
- Best score and Endless unlock state are stored locally in `localStorage`.

---

## Known Limits

- **No cloud accounts or database:** Best scores and Endless unlock are saved in browser `localStorage` only.
- **Free-tier AI rate limits:** Heavy simultaneous traffic can hit Gemini/Groq free-tier RPM/RPD caps; the game automatically falls back to built-in bosses after a short timeout so gameplay never blocks.
- **Local `vite dev` vs serverless `/api/ai`:** Running `npm run dev` serves the frontend in fallback mode unless run through `vercel dev` or deployed to Vercel.

---

## Tech Stack

- **Build & Language:** Vite + TypeScript
- **Rendering:** [PixiJS v8](https://github.com/pixijs/pixijs), all art drawn in code
- **UI Motion & Icons:** [GSAP](https://gsap.com) + [Lucide](https://lucide.dev)
- **Audio & Celebration:** [ZzFX](https://github.com/KilledByAPixel/ZzFX) + Web Audio API dynamic music + [`canvas-confetti`](https://github.com/catdad/canvas-confetti)
- **Testing:** [Playwright](https://github.com/microsoft/playwright)

---

## Screenshots

| Title Screen | Word-Boss Fight | Result & Verdict |
|---|---|---|
| ![Title](docs/screenshots/01-title-laptop.png) | ![Boss Fight](docs/screenshots/03-boss-fight-laptop.png) | ![Result](docs/screenshots/04-result-win-laptop.png) |
