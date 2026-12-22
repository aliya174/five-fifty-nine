# 5:59

A top-down browser survival game where **your real problem becomes the boss** you have to defeat before **5:59**.

- **Live Game:** https://whatsyourboss.live
- **Backup Live Link:** https://five-fifty-nine.vercel.app
- **GitHub Repo:** https://github.com/aliya174/five-fifty-nine

![5:59 Thumbnail](docs/thumbnail-1200x800.png)

---

## What It Does

You play a **90-second** run shown as **12:00 to 5:59**, moving across **Bedroom** (`12:00 – 2:00`), **Hackathon Hall** (`2:00 – 4:00`), and **Demo Stage** (`4:00 – 5:59`). Your weapons aim and fire automatically while you dodge **Bugs**, **Notifications**, **Scope Creep**, and **Merge Conflicts**.

- Click **PLAY** for the full 90-second run: squash **12 bugs** (or survive 22 seconds) to wake your boss, then defeat it before `5:59`.
- Health is called **Focus**; hitting `0` or reaching `5:59` before defeating the boss ends the run.
- Collect **Progress** gems to level up and choose 1 of 3 upgrade cards (up to 5 levels each): **Commit**, **Chai**, **Rubber Duck**, **Ctrl+Z**, **Cut Scope** (blast that also trims score), and **AI Teammate** (helper drones that occasionally hallucinate a Bug).
- Modes on the start screen: **PLAY**, **Quick boss fight** (starts at `4:00` with strong upgrades against a 7,600 HP boss for a ~20–25s fight), **Daily** (daily date-seeded boss and map), **Endless** (shows as **Locked** until you win once), and **How to**.

---

## Our Twist

Before a run starts, the game asks **"What's stressing you today?"** (max 120 characters, with 4 **Tap an example** chips).

- Click **Face Your Boss** (or **Summon Boss Now** in **Quick boss fight**): your typed sentence flies off the box, previews on the briefing screen, and you click **LET'S GO**.
- Inside the arena, your sentence builds **the boss's body out of chunky letter tiles** spelling your words.
- Every hit knocks real letters off the boss—they spin, bounce, and shatter as health drops.
- On the killing blow, time slows down, the remaining letters burst outward, and they regroup to spell **`SOLVED`** with confetti.

---

## Controls

- **Move:** `WASD` / `Arrow keys` on desktop, or drag the virtual joystick on the left side of a touch screen.
- **Aim & Shoot:** Automatic toward the nearest threat.
- **Dash:** `Space` or tap the **DASH** button for brief invincibility.
- **Level-Up Cards:** Click/tap a card, or press `1`, `2`, or `3`.
- **Pause / Resume:** `Escape`, `P`, or the top-right pause button.

---

## How the AI Is Used

A single Vercel serverless function ([`api/ai.ts`](api/ai.ts)) handles `POST /api/ai` for two actions:
1. **`boss`:** Turns the player's problem text into JSON (`bossName`, `intro`, 4 `taunts`, `color`, `shape`, 3 `attacks`, `weakPoint`, and `victoryLine`) shown on the briefing screen and used in the fight.
2. **`verdict`:** Writes a short post-run **Judge's Verdict** referencing your actual run stats, alongside **Copy my result**, **One more try**, and **Back to Title**.

**Privacy & Safety:** Player text is never saved or logged. Prompts instruct the model to symbolize the problem kindly without insulting the player or naming real people. If self-harm or crisis language is detected (checked on both client and server), no boss is created and a calm support screen is shown with India's 24/7 **Tele-MANAS helpline (`14416`)**.

---

## How AI Boss Output Is Checked

Every response from `/api/ai` is validated in [`api/ai.ts`](api/ai.ts) and [`src/data/bosses.ts`](src/data/bosses.ts):
- **Timeouts:** 7-second timeout on the server (`AbortSignal.timeout(7000)`) and 8.5-second abort timeout on the client.
- **Allowlists:** `shape` must be one of `monolith`, `hydra`, `spiral`, `glitch`, `swarm_core`, `crown`; `attacks` must pick 3 from `charge`, `bullet_ring`, `spiral`, `summon_minions`, `slow_zone`, `shrinking_arena`.
- **Color clamping:** `color` must be `#RRGGBB` with relative luminance `>= 0.28` so the boss remains legible.
- **String sanitization:** Strips newlines/tabs and clamps lengths (`bossName <= 40`, `intro <= 96`, `taunts <= 64`, `weakPoint <= 36`, `victoryLine <= 72`, `verdict <= 180`).
- **Fallback:** Missing API keys, timeouts, or invalid JSON fall back automatically to 6 built-in bosses and local verdicts.

---

## Free Models Used

Configured via Vercel environment variables only (never in client code or GitHub):
- **Google Gemini:** `gemini-3.5-flash-lite` via `GEMINI_API_KEY` (`responseMimeType: "application/json"`).
- **Groq (supported alternative):** `openai/gpt-oss-20b` via `GROQ_API_KEY` (`response_format: { type: "json_object" }`).

---

## Scoring

- **Bugs / Notifications / Merge Conflicts:** `+18` points each
- **Scope Creep:** `+35` points each
- **Progress Gems:** `+10` points each
- **Final Boss Defeated:** `+1,200` points
- **Solved Before 5:59:** `+1,000` base bonus plus `+40` points per remaining second
- **Cut Scope Picked:** `-80` points per activation
- **Ranks:** `D`, `C`, `B`, `B+`, `A`, `S`, `S+`

---

## Run Locally

```bash
npm install
npm run dev      # Frontend on http://localhost:5173 (uses built-in fallback bosses)
npm run build    # Type-check + production bundle into dist/
```

To run with live AI locally, deploy to Vercel or run with Vercel CLI (`vercel dev`) and set `GEMINI_API_KEY` (or `GROQ_API_KEY`).

---

## Known Limits

- **Local storage only:** Best score and Endless unlock are saved in browser `localStorage` with no accounts or global leaderboard.
- **Free-tier AI caps:** Rate limits or network timeouts automatically drop back to the 6 built-in bosses.
- **`npm run dev` has no `/api/ai` route:** Vite alone serves the frontend in fallback mode; `/api/ai` runs on Vercel.

---

## Screenshots

| Start Page | Boss With Words | Win Screen |
|---|---|---|
| ![Start Page](docs/screenshots/01-title-laptop.png) | ![Boss With Words](docs/screenshots/03-boss-fight-laptop.png) | ![Win Screen](docs/screenshots/04-result-win-laptop.png) |
