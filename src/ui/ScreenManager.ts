import gsap from 'gsap';
import {
  Bot,
  Calendar,
  Copy,
  CupSoda,
  Flame,
  GitCommitHorizontal,
  HeartHandshake,
  HelpCircle,
  Infinity as InfinityIcon,
  Lock,
  Move,
  Pause,
  Play,
  RotateCcw,
  Scissors,
  Send,
  Shield,
  Volume2,
  VolumeX,
  Zap,
  createIcons,
} from 'lucide';
import { sound } from '../audio/sound';
import { getDailyBoss } from '../data/bosses';
import { computeRank, PROBLEM_EXAMPLES } from '../data/examples';
import { UPGRADES } from '../data/upgrades';
import type { BossConfig, GameMode, HudSnapshot, RunStats, ScreenId, UpgradeDef, UpgradeId } from '../types/game';

const ICONS = {
  Bot,
  Calendar,
  Copy,
  CupSoda,
  Flame,
  GitCommitHorizontal,
  HeartHandshake,
  HelpCircle,
  Infinity: InfinityIcon,
  Lock,
  Move,
  Pause,
  Play,
  RotateCcw,
  Scissors,
  Send,
  Shield,
  Volume2,
  VolumeX,
  Zap,
};

export interface UiHandlers {
  onStartProblem: (mode: GameMode, problemText: string) => Promise<void>;
  onStartDaily: () => void;
  onStartEndless: () => void;
  onPickUpgrade: (id: UpgradeId) => void;
  onResume: () => void;
  onPause: () => void;
  onQuitToTitle: () => void;
  onRetry: () => void | Promise<void>;
  onRequestVerdict: (stats: RunStats) => Promise<string>;
}

export class ScreenManager {
  private readonly root: HTMLElement;
  private readonly handlers: UiHandlers;
  private pendingInputMode: 'story' | 'demo' = 'story';
  private currentScreen: ScreenId = 'title';
  private reducedMotion = false;
  private lastStats: RunStats | null = null;
  private currentVerdict = '';
  private levelChoices: UpgradeDef[] = [];
  private bossTypeTimer: number | null = null;

  // Cached HUD refs
  private hudFocusFill!: HTMLElement;
  private hudFocusText!: HTMLElement;
  private hudLevelText!: HTMLElement;
  private hudUpgradesMini!: HTMLElement;
  private hudClock!: HTMLElement;
  private hudPlace!: HTMLElement;
  private hudScore!: HTMLElement;
  private hudProgressFill!: HTMLElement;
  private bossHud!: HTMLElement;
  private bossNameEl!: HTMLElement;
  private bossWeakEl!: HTMLElement;
  private bossBarFill!: HTMLElement;
  private bossTauntEl!: HTMLElement;
  private hudBanner!: HTMLElement;
  private dashBtn!: HTMLElement;

  constructor(root: HTMLElement, handlers: UiHandlers) {
    this.root = root;
    this.handlers = handlers;
    this.reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    this.renderShell();
    this.refreshIcons();
    this.syncGlobalButtons();
  }

  private renderShell(): void {
    const daily = getDailyBoss();
    this.root.innerHTML = `
      <div class="top-utility-row" id="global-utility">
        <button class="icon-btn" id="btn-global-mute" aria-label="Toggle Sound">
          <i data-lucide="volume-2"></i>
        </button>
      </div>

      <!-- TITLE SCREEN -->
      <section id="screen-title" class="screen">
        <div class="home">
          <div class="rays"></div>
          <div class="skyline"></div>
          <span class="floaty f1">BUG</span><span class="floaty f2">404</span><span class="floaty f3">WIFI?</span><span class="floaty f4">5:58</span>
          <div class="home-inner">
            <div class="best-chip" id="title-best-pill">BEST 0</div>
            <h1 class="logo">5<span>:</span>59</h1>
            <div class="ribbon">TYPE YOUR PROBLEM. FIGHT IT.</div>
            <svg class="scene" viewBox="0 0 320 150" aria-hidden="true">
              <g class="hero" stroke="#1b1147" stroke-width="4" stroke-linejoin="round">
                <rect x="40" y="78" width="54" height="48" rx="20" fill="#ff7a2f"/>
                <circle cx="67" cy="60" r="30" fill="#ffd2a6"/>
                <path d="M38 55q4-33 34-31t26 30q-30-4-44-16q-4 12-16 17z" fill="#3a2168"/>
                <path d="M36 62q-2-42 31-42t31 42" fill="none" stroke="#21d4e8" stroke-width="7"/>
                <rect x="29" y="52" width="13" height="24" rx="6" fill="#21d4e8"/><rect x="92" y="52" width="13" height="24" rx="6" fill="#21d4e8"/>
                <circle cx="58" cy="64" r="4" fill="#1b1147"/><circle cx="78" cy="64" r="4" fill="#1b1147"/>
                <path d="M60 76q8 8 16 0" fill="none"/>
                <path d="M48 126v16M86 126v16" stroke-width="10" stroke-linecap="round"/>
              </g>
              <g fill="#ffe14d" stroke="#1b1147" stroke-width="3"><circle cx="128" cy="92" r="7"/><circle cx="152" cy="84" r="8"/><circle cx="178" cy="76" r="9"/></g>
              <g class="monster" stroke="#1b1147" stroke-width="4" stroke-linejoin="round">
                <path d="M205 132q-22-30-6-66l-4-30l26 16q22-10 44 0l26-18l-4 32q18 36-6 66z" fill="#ff4f81"/>
                <circle cx="226" cy="74" r="13" fill="#fff"/><circle cx="262" cy="74" r="13" fill="#fff"/>
                <circle cx="222" cy="76" r="5" fill="#1b1147"/><circle cx="258" cy="76" r="5" fill="#1b1147"/>
                <path d="M214 56l24 8M274 56l-24 8" stroke-linecap="round"/>
                <path d="M218 100q26-12 52 0q-4 22-26 22t-26-22z" fill="#1b1147"/>
                <path d="M228 98l6 10l7-11l8 11l7-10" fill="#fff" stroke-width="2"/>
              </g>
            </svg>
            <button class="btn-play" id="btn-play-story"><i data-lucide="play"></i><span>PLAY</span></button>
            <button class="btn-quick" id="btn-play-demo"><i data-lucide="zap"></i><span>Quick boss fight</span></button>
            <div class="home-row">
              <button class="btn-tile t1" id="btn-play-daily" title="${daily.dateKey}"><i data-lucide="calendar"></i><span>Daily</span></button>
              <button class="btn-tile t2" id="btn-play-endless"><i data-lucide="infinity" id="endless-icon"></i><span id="endless-label">Endless</span></button>
              <button class="btn-tile t3" id="btn-howto"><i data-lucide="help-circle"></i><span>How to</span></button>
            </div>
          </div>
        </div>
      </section>

      <!-- MISSION BRIEFING -->
      <section id="screen-brief" class="screen hidden">
        <div class="panel">
          <div class="brief-source" id="brief-source"></div>
          <h2 class="input-heading" id="brief-name">Your boss</h2>
          <p class="subtitle" id="brief-intro"></p>
          <div class="howto-list">
            <div class="howto-row"><div class="step">1</div><p><strong>Move</strong> with arrows / WASD, or drag on the left of your phone. You shoot automatically.</p></div>
            <div class="howto-row"><div class="step">2</div><p><strong>Squash 12 bugs</strong> to wake your boss.</p></div>
            <div class="howto-row"><div class="step">3</div><p><strong>Knock every letter off</strong> the boss before the clock hits 5:59. Space or DASH to dodge.</p></div>
          </div>
          <button class="btn-play small" id="btn-brief-go"><span>LET'S GO</span></button>
        </div>
      </section>

      <!-- PROBLEM INPUT SCREEN -->
      <section id="screen-input" class="screen hidden">
        <div class="panel">
          <div class="badge-row">
            <span class="pill pill-coral" id="input-mode-pill">90-SECOND RUN</span>
            <span class="pill">Never logged or saved</span>
          </div>
          <h2 class="input-heading">What's stressing you today?</h2>
          <p class="subtitle" style="margin:0 0 10px;">
            Your words will fly into the arena and form the final boss.
          </p>
          <div class="problem-box-wrap">
            <textarea
              id="problem-textarea"
              class="problem-input"
              rows="2"
              maxlength="120"
              placeholder="e.g. Three bugs left and the Wi-Fi just died"
            ></textarea>
            <div class="char-counter"><span id="char-count">0</span>/120</div>
          </div>
          <div class="examples-label">Tap an example</div>
          <div class="examples-list" id="examples-list"></div>
          <div class="btn-grid-2">
            <button class="btn" id="btn-input-back">Back</button>
            <button class="btn btn-primary" id="btn-launch-run">
              <i data-lucide="flame"></i>
              <span id="btn-launch-label">Face Your Boss</span>
            </button>
          </div>
        </div>
      </section>

      <!-- HOW TO PLAY SCREEN -->
      <section id="screen-howto" class="screen hidden">
        <div class="panel">
          <h2 class="input-heading">How to Play</h2>
          <div class="howto-list">
            <div class="howto-row">
              <div class="howto-icon"><i data-lucide="move"></i></div>
              <p>Move with <strong>WASD / Arrows</strong> or the touch joystick. Your weapons fire automatically.</p>
            </div>
            <div class="howto-row">
              <div class="howto-icon"><i data-lucide="zap"></i></div>
              <p>Press <strong>Space</strong> or tap <strong>DASH</strong> to phase through swarms with brief invincibility.</p>
            </div>
            <div class="howto-row">
              <div class="howto-icon"><i data-lucide="send"></i></div>
              <p>Squash bugs, then knock every letter off <strong>YOUR boss</strong> before 5:59.</p>
            </div>
          </div>
          <button class="btn btn-primary" id="btn-howto-back">Got It</button>
        </div>
      </section>

      <!-- CRISIS SUPPORT SCREEN -->
      <section id="screen-crisis" class="screen hidden">
        <div class="panel">
          <div class="badge-row">
            <span class="pill" style="color:var(--emerald);border-color:rgba(52,211,153,0.4);">
              <i data-lucide="heart-handshake"></i>
              <span>TAKE A BREATH</span>
            </span>
          </div>
          <h2 class="input-heading">You do not have to carry this alone.</h2>
          <p class="subtitle" style="margin-bottom:12px;">
            It sounds like things feel really heavy right now. Instead of turning that into a game boss, please consider reaching out to someone you trust — a friend, family member, or counselor.
          </p>
          <div class="helpline-card">
            <div style="font-size:13px;color:var(--muted);font-weight:600;">India 24/7 Tele-MANAS Helpline (Free &amp; Confidential)</div>
            <div class="helpline-num">14416</div>
            <div style="font-size:12.5px;color:var(--muted);">Or 1-800-891-4416 · International: findahelpline.com</div>
          </div>
          <button class="btn" id="btn-crisis-back">Back to Title</button>
        </div>
      </section>

      <!-- GAME HUD -->
      <div id="hud-screen" class="hidden">
        <div class="hud-top-stack">
          <div class="hud-top">
            <div class="hud-focus-box">
              <div class="hud-bar-head">
                <span>FOCUS</span>
                <span id="hud-focus-text">100/100</span>
              </div>
              <div class="bar-track">
                <div class="bar-fill" id="hud-focus-fill" style="width:100%;background:var(--emerald);"></div>
              </div>
              <div class="hud-upgrades-mini" id="hud-upgrades-mini"></div>
            </div>

            <div class="hud-clock-box">
              <div class="hud-clock" id="hud-clock">12:00</div>
              <div class="hud-place" id="hud-place">Bedroom</div>
            </div>

            <div class="hud-right-box">
              <div class="hud-score-pill" id="hud-score">0</div>
              <button class="icon-btn" id="btn-hud-mute" aria-label="Mute"><i data-lucide="volume-2"></i></button>
              <button class="icon-btn" id="btn-hud-pause" aria-label="Pause"><i data-lucide="pause"></i></button>
            </div>
          </div>

          <div class="objective" id="hud-objective"></div>

          <div class="boss-hud hidden" id="boss-hud">
            <div class="boss-hud-top">
              <span id="boss-name-el" style="color:var(--coral);">BOSS</span>
              <span class="boss-weak" id="boss-weak-el">Weak point: ...</span>
            </div>
            <div class="bar-track">
              <div class="bar-fill" id="boss-bar-fill" style="width:100%;background:var(--coral);"></div>
            </div>
            <div class="boss-taunt" id="boss-taunt-el"></div>
          </div>

          <div class="hud-banner" id="hud-banner"></div>
        </div>

        <div class="hud-progress-wrap">
          <div class="hud-progress-fill" id="hud-progress-fill" style="width:0%"></div>
        </div>
        <div id="hud-level-text" style="position:fixed;bottom:24px;left:50%;transform:translateX(-50%);font-size:11px;font-weight:700;color:var(--muted);pointer-events:none;">LV 1</div>

        <div class="touch-zone" id="touch-zone"></div>
        <div class="joy-base" id="joy-base"><div class="joy-knob" id="joy-knob"></div></div>
        <button class="dash-btn" id="btn-dash" aria-label="Dash">
          <i data-lucide="zap" style="width:18px;height:18px;"></i>
          <span>DASH</span>
        </button>
      </div>

      <!-- LEVEL UP OVERLAY -->
      <section id="screen-levelup" class="screen hidden">
        <div class="panel panel-wide">
          <h2 class="levelup-title">Level Up — Pick One Upgrade</h2>
          <p class="levelup-sub">Time frozen. Choose carefully (or press 1, 2, 3).</p>
          <div class="cards-grid" id="levelup-cards"></div>
        </div>
      </section>

      <!-- PAUSE OVERLAY -->
      <section id="screen-pause" class="screen hidden">
        <div class="panel">
          <h2 class="input-heading">Paused</h2>
          <p class="subtitle">Take a breath. The clock is frozen.</p>
          <div class="btn-stack">
            <button class="btn btn-primary" id="btn-resume">Resume Run</button>
            <button class="btn" id="btn-pause-mute">Toggle Sound</button>
            <button class="btn btn-danger" id="btn-quit">Quit to Title</button>
          </div>
        </div>
      </section>

      <!-- RESULT SCREEN -->
      <section id="screen-result" class="screen hidden">
        <div class="panel">
          <div class="result-header">
            <div>
              <div class="badge-row" style="margin-bottom:6px;">
                <span class="pill" id="result-status-pill">SUBMITTED</span>
                <span class="pill pill-yellow hidden" id="result-newbest-pill">NEW BEST</span>
              </div>
              <div class="result-score-big" id="result-score-num">0</div>
              <div style="font-size:12.5px;color:var(--muted);margin-top:2px;" id="result-rank-label">Deadline Breaker</div>
            </div>
            <div class="rank-badge" id="result-rank-grade">A</div>
          </div>

          <div class="verdict-box">
            <div class="verdict-label">Judge's Verdict</div>
            <div id="result-verdict-text">Evaluating your run...</div>
          </div>

          <div class="stats-grid">
            <div class="stat-cell">
              <div class="stat-label">Clock</div>
              <div class="stat-val" id="stat-clock">5:59</div>
            </div>
            <div class="stat-cell">
              <div class="stat-label">Bugs Cleared</div>
              <div class="stat-val" id="stat-kills">0</div>
            </div>
            <div class="stat-cell">
              <div class="stat-label">Best Score</div>
              <div class="stat-val" id="stat-best">0</div>
            </div>
          </div>

          <div class="btn-grid-2">
            <button class="btn" id="btn-copy-result">
              <i data-lucide="copy"></i>
              <span id="copy-label">Copy my result</span>
            </button>
            <button class="btn btn-primary" id="btn-retry">
              <i data-lucide="rotate-ccw"></i>
              <span>One more try</span>
            </button>
          </div>
          <button class="btn" id="btn-result-title" style="margin-top:10px;">Back to Title</button>
        </div>
      </section>
    `;

    // Cache HUD elements
    this.hudFocusFill = this.el('hud-focus-fill');
    this.hudFocusText = this.el('hud-focus-text');
    this.hudLevelText = this.el('hud-level-text');
    this.hudUpgradesMini = this.el('hud-upgrades-mini');
    this.hudClock = this.el('hud-clock');
    this.hudPlace = this.el('hud-place');
    this.hudScore = this.el('hud-score');
    this.hudProgressFill = this.el('hud-progress-fill');
    this.bossHud = this.el('boss-hud');
    this.bossNameEl = this.el('boss-name-el');
    this.bossWeakEl = this.el('boss-weak-el');
    this.bossBarFill = this.el('boss-bar-fill');
    this.bossTauntEl = this.el('boss-taunt-el');
    this.hudBanner = this.el('hud-banner');
    this.dashBtn = this.el('btn-dash');

    this.bindEvents();
  }

  private el<T extends HTMLElement = HTMLElement>(id: string): T {
    return document.getElementById(id) as T;
  }

  private bindEvents(): void {
    const textarea = this.el<HTMLTextAreaElement>('problem-textarea');
    const charCount = this.el('char-count');
    const examplesList = this.el('examples-list');

    PROBLEM_EXAMPLES.forEach((example) => {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'chip-btn';
      btn.textContent = example;
      btn.addEventListener('click', () => {
        sound.playUiClick();
        textarea.value = example;
        charCount.textContent = String(example.length);
        textarea.focus();
      });
      examplesList.appendChild(btn);
    });

    textarea.addEventListener('input', () => {
      charCount.textContent = String(textarea.value.length);
    });
    textarea.addEventListener('keydown', (e) => {
      if (e.key === 'Enter' && !e.shiftKey) {
        e.preventDefault();
        void this.launchFromInput();
      }
    });

    this.el('btn-play-story').addEventListener('click', () => {
      sound.playUiClick();
      this.openProblemInput('story');
    });
    this.el('btn-play-demo').addEventListener('click', () => {
      sound.playUiClick();
      this.openProblemInput('demo');
    });
    this.el('btn-play-daily').addEventListener('click', () => {
      sound.playUiClick();
      this.handlers.onStartDaily();
    });
    this.el('btn-play-endless').addEventListener('click', () => {
      sound.playUiClick();
      this.handlers.onStartEndless();
    });
    this.el('btn-howto').addEventListener('click', () => {
      sound.playUiClick();
      this.showScreen('howto');
    });
    this.el('btn-howto-back').addEventListener('click', () => {
      sound.playUiClick();
      this.showScreen('title');
    });
    this.el('btn-input-back').addEventListener('click', () => {
      sound.playUiClick();
      this.showScreen('title');
    });
    this.el('btn-launch-run').addEventListener('click', () => {
      sound.playUiClick();
      void this.launchFromInput();
    });
    this.el('btn-crisis-back').addEventListener('click', () => {
      sound.playUiClick();
      textarea.value = '';
      charCount.textContent = '0';
      this.showScreen('title');
    });

    this.el('btn-global-mute').addEventListener('click', () => this.handleMuteToggle());
    this.el('btn-hud-mute').addEventListener('click', () => this.handleMuteToggle());
    this.el('btn-pause-mute').addEventListener('click', () => this.handleMuteToggle());
    this.el('btn-hud-pause').addEventListener('click', () => {
      sound.playUiClick();
      this.handlers.onPause();
    });
    this.el('btn-resume').addEventListener('click', () => {
      sound.playUiClick();
      this.handlers.onResume();
    });
    this.el('btn-quit').addEventListener('click', () => {
      sound.playUiClick();
      this.handlers.onQuitToTitle();
    });
    this.el('btn-retry').addEventListener('click', async () => {
      const btn = this.el<HTMLButtonElement>('btn-retry');
      if (btn.disabled) return;
      btn.disabled = true;
      sound.playUiClick();
      try {
        await this.handlers.onRetry();
      } finally {
        btn.disabled = false;
      }
    });
    this.el('btn-result-title').addEventListener('click', () => {
      sound.playUiClick();
      this.showScreen('title');
    });
    this.el('btn-copy-result').addEventListener('click', () => {
      sound.playUiClick();
      void this.copyResult();
    });

    // Keyboard 1/2/3 quick-pick on level-up cards
    window.addEventListener('keydown', (e) => {
      if (this.currentScreen !== 'levelup') return;
      const idx = e.key === '1' ? 0 : e.key === '2' ? 1 : e.key === '3' ? 2 : -1;
      if (idx >= 0 && this.levelChoices[idx]) {
        sound.playUiClick();
        this.handlers.onPickUpgrade(this.levelChoices[idx].id);
      }
    });
  }

  getTouchElements(): {
    touchZone: HTMLElement;
    joyBase: HTMLElement;
    joyKnob: HTMLElement;
    dashBtn: HTMLElement;
  } {
    return {
      touchZone: this.el('touch-zone'),
      joyBase: this.el('joy-base'),
      joyKnob: this.el('joy-knob'),
      dashBtn: this.el('btn-dash'),
    };
  }

  private openProblemInput(mode: 'story' | 'demo'): void {
    this.pendingInputMode = mode;
    const pill = this.el('input-mode-pill');
    const launchLabel = this.el('btn-launch-label');
    if (mode === 'demo') {
      pill.textContent = 'QUICK BOSS FIGHT';
      pill.className = 'pill pill-yellow';
      launchLabel.textContent = 'Summon Boss Now';
    } else {
      pill.textContent = '90-SECOND RUN';
      pill.className = 'pill pill-coral';
      launchLabel.textContent = 'Face Your Boss';
    }
    this.showScreen('input');
    window.setTimeout(() => this.el<HTMLTextAreaElement>('problem-textarea').focus(), 80);
  }

  private async launchFromInput(): Promise<void> {
    const textarea = this.el<HTMLTextAreaElement>('problem-textarea');
    const launchBtn = this.el<HTMLButtonElement>('btn-launch-run');
    const problem = textarea.value.trim() || PROBLEM_EXAMPLES[0];
    textarea.value = problem;
    this.el('char-count').textContent = String(problem.length);

    launchBtn.disabled = true;
    this.el('btn-launch-label').textContent = 'AI is building your boss...';

    // Animate typed sentence flying off the input box into the arena!
    if (!this.reducedMotion) {
      const rect = textarea.getBoundingClientRect();
      const ghost = document.createElement('div');
      ghost.className = 'flying-problem-ghost';
      ghost.textContent = problem;
      ghost.style.left = `${rect.left + 14}px`;
      ghost.style.top = `${rect.top + 16}px`;
      document.body.appendChild(ghost);

      gsap.to(ghost, {
        x: window.innerWidth / 2 - rect.left - Math.min(220, rect.width / 2),
        y: -rect.top + 90,
        scale: 1.3,
        opacity: 0,
        duration: 0.65,
        ease: 'power3.out',
        onComplete: () => ghost.remove(),
      });
    }

    try {
      await this.handlers.onStartProblem(this.pendingInputMode, problem);
    } finally {
      launchBtn.disabled = false;
      this.el('btn-launch-label').textContent =
        this.pendingInputMode === 'demo' ? 'Summon Boss Now' : 'Face Your Boss';
    }
  }

  getCurrentScreen(): ScreenId {
    return this.currentScreen;
  }

  showScreen(id: ScreenId): void {
    this.currentScreen = id;
    if (id === 'title' || id === 'result') {
      if (this.bossTypeTimer !== null) {
        window.clearInterval(this.bossTypeTimer);
        this.bossTypeTimer = null;
      }
    }
    const screens: ScreenId[] = ['title', 'input', 'howto', 'brief', 'crisis', 'pause', 'levelup', 'result'];
    for (const s of screens) {
      const el = document.getElementById(`screen-${s}`);
      if (!el) continue;
      if (s === id) {
        el.classList.remove('hidden');
        const panel = el.querySelector('.panel');
        if (panel && !this.reducedMotion) {
          gsap.fromTo(
            panel,
            { opacity: 0, y: 12, scale: 0.96 },
            { opacity: 1, y: 0, scale: 1, duration: 0.24, ease: 'power3.out' }
          );
        }
      } else {
        el.classList.add('hidden');
      }
    }

    const hud = this.el('hud-screen');
    const globalUtil = this.el('global-utility');
    if (id === 'hud' || id === 'pause' || id === 'levelup') {
      hud.classList.remove('hidden');
      globalUtil.classList.add('hidden');
    } else {
      hud.classList.add('hidden');
      globalUtil.classList.remove('hidden');
    }

    if (id === 'title') {
      this.syncTitleBadges();
    }
  }

  syncTitleBadges(): void {
    let best = 0;
    let wonOnce = false;
    try {
      best = Number(localStorage.getItem('five59_best_score') || '0') || 0;
      wonOnce = localStorage.getItem('five59_won_once') === '1';
    } catch {
      best = 0;
    }
    this.el('title-best-pill').textContent = `BEST ${best.toLocaleString()}`;
    const endlessBtn = this.el<HTMLButtonElement>('btn-play-endless');
    const endlessLabel = this.el('endless-label');
    const endlessIcon = this.el('endless-icon');
    endlessBtn.disabled = !wonOnce;
    if (wonOnce) {
      endlessLabel.textContent = 'Endless';
      endlessIcon.setAttribute('data-lucide', 'infinity');
    } else {
      endlessLabel.textContent = 'Locked';
      endlessIcon.setAttribute('data-lucide', 'lock');
    }
    this.refreshIcons();
  }

  private handleMuteToggle(): void {
    sound.toggleMute();
    this.syncGlobalButtons();
  }

  private syncGlobalButtons(): void {
    const muted = sound.isMuted();
    const iconName = muted ? 'volume-x' : 'volume-2';
    this.el('btn-global-mute').innerHTML = `<i data-lucide="${iconName}"></i>`;
    this.el('btn-hud-mute').innerHTML = `<i data-lucide="${iconName}"></i>`;
    this.el('btn-pause-mute').textContent = muted ? 'Sound: Off (Turn On)' : 'Sound: On (Mute)';
    this.refreshIcons();
  }

  showLevelUp(choices: UpgradeDef[], currentUpgrades: Record<UpgradeId, number>): void {
    this.levelChoices = choices;
    const container = this.el('levelup-cards');
    container.innerHTML = '';

    choices.forEach((def, idx) => {
      const curLv = currentUpgrades[def.id];
      const nextLv = Math.min(def.maxLevel, curLv + 1);
      const card = document.createElement('button');
      card.type = 'button';
      card.className = 'upgrade-card';
      card.innerHTML = `
        <div class="card-head">
          <div class="card-icon" style="color:${def.accent};"><i data-lucide="${def.icon}"></i></div>
          <span class="card-lv">${curLv === 0 ? 'NEW' : `LV ${curLv} → ${nextLv}`}</span>
        </div>
        <h3 class="card-name">${def.name}</h3>
        <p class="card-desc">${def.levelDescriptions[nextLv - 1]}</p>
      `;
      card.addEventListener('click', () => {
        sound.playUiClick();
        this.handlers.onPickUpgrade(def.id);
      });
      container.appendChild(card);

      if (!this.reducedMotion) {
        gsap.fromTo(
          card,
          { rotateY: -78, opacity: 0, scale: 0.94 },
          {
            rotateY: 0,
            opacity: 1,
            scale: 1,
            duration: 0.28,
            delay: idx * 0.05,
            ease: 'power3.out',
          }
        );
      }
    });

    this.refreshIcons();
    this.showScreen('levelup');
  }

  showBriefing(boss: BossConfig): Promise<void> {
    this.el('brief-source').textContent =
      boss.source === 'ai' ? 'AI MADE THIS BOSS FROM YOUR WORDS' : 'BACKUP BOSS (AI did not answer)';
    this.el('brief-name').textContent = boss.bossName;
    this.el('brief-intro').textContent = boss.intro;
    this.showScreen('brief');
    return new Promise((resolve) => {
      this.el('btn-brief-go').addEventListener(
        'click',
        () => {
          sound.unlock();
          sound.playUiClick();
          resolve();
        },
        { once: true }
      );
    });
  }

  updateHud(hud: HudSnapshot): void {
    this.el('hud-objective').textContent = hud.objective;
    const focusPct = Math.max(0, Math.min(100, (hud.focus / hud.maxFocus) * 100));
    this.hudFocusFill.style.width = `${focusPct}%`;
    this.hudFocusFill.style.background =
      focusPct > 55 ? 'var(--emerald)' : focusPct > 28 ? 'var(--yellow)' : 'var(--coral)';
    this.hudFocusText.textContent = `${hud.focus}/${hud.maxFocus}`;

    this.hudClock.textContent = hud.clockText;
    this.hudClock.classList.toggle('urgent', hud.timeProgress > 0.82 || hud.submitActive);
    this.hudPlace.textContent = hud.place.name;
    this.hudScore.textContent = hud.score.toLocaleString();

    const progPct = Math.max(0, Math.min(100, (hud.progress / hud.progressNeeded) * 100));
    this.hudProgressFill.style.width = `${progPct}%`;
    this.hudLevelText.textContent = `LV ${hud.level}`;

    // Upgrade pips
    const pips: string[] = [];
    (Object.keys(hud.upgrades) as UpgradeId[]).forEach((id) => {
      if (hud.upgrades[id] > 0) {
        pips.push(`${UPGRADES[id].name.split(' ')[0]} ${hud.upgrades[id]}`);
      }
    });
    this.hudUpgradesMini.innerHTML = pips.map((p) => `<span class="upgrade-pip">${p}</span>`).join('');

    this.dashBtn.classList.toggle('cooling', hud.dashCooldownRatio > 0.05);

    if (hud.bossActive) {
      this.bossHud.classList.remove('hidden');
      this.bossWeakEl.textContent = `Weakness: ${hud.bossWeakPoint}`;
      this.bossBarFill.style.width = `${Math.max(0, (hud.bossHp / hud.bossMaxHp) * 100)}%`;
      this.bossTauntEl.textContent = hud.bossTaunt;
    } else if (hud.midBossActive) {
      this.bossHud.classList.remove('hidden');
      this.bossNameEl.textContent = 'WI-FI DOWN';
      this.bossWeakEl.textContent = 'Static Zones';
      this.bossBarFill.style.width = `${Math.max(0, (hud.midBossHp / hud.midBossMaxHp) * 100)}%`;
      this.bossTauntEl.textContent = 'Reconnecting... 0 bars';
    } else {
      this.bossHud.classList.add('hidden');
    }
  }

  showBossBanner(boss: BossConfig): void {
    if (this.bossTypeTimer !== null) {
      window.clearInterval(this.bossTypeTimer);
      this.bossTypeTimer = null;
    }
    this.bossNameEl.textContent = '';
    const fullName = boss.bossName.toUpperCase();
    let idx = 0;
    this.bossTypeTimer = window.setInterval(() => {
      idx++;
      this.bossNameEl.textContent = fullName.slice(0, idx);
      if (idx >= fullName.length && this.bossTypeTimer !== null) {
        window.clearInterval(this.bossTypeTimer);
        this.bossTypeTimer = null;
      }
    }, 35);

    this.showBanner(`BOSS INCOMING: ${fullName}`, 1800);
  }

  showBanner(text: string, durationMs = 2600): void {
    this.hudBanner.textContent = text;
    if (this.reducedMotion) {
      this.hudBanner.style.opacity = '1';
      window.setTimeout(() => {
        this.hudBanner.style.opacity = '0';
      }, durationMs);
      return;
    }
    gsap.killTweensOf(this.hudBanner);
    gsap.fromTo(
      this.hudBanner,
      { opacity: 0, y: -12, scale: 0.96 },
      { opacity: 1, y: 0, scale: 1, duration: 0.25, ease: 'power3.out' }
    );
    gsap.to(this.hudBanner, {
      opacity: 0,
      y: -8,
      duration: 0.25,
      delay: durationMs / 1000,
      ease: 'power2.in',
    });
  }

  async showResult(stats: RunStats): Promise<void> {
    this.lastStats = stats;
    const rank = computeRank(stats);

    const statusPill = this.el('result-status-pill');
    statusPill.textContent = stats.won
      ? 'SOLVED & SUBMITTED'
      : stats.reason === 'time_up'
      ? '5:59 DEADLINE HIT'
      : 'FOCUS DEPLETED';
    statusPill.className = stats.won ? 'pill pill-cyan' : 'pill pill-coral';

    this.el('result-newbest-pill').classList.toggle('hidden', !stats.isNewBest);
    this.el('result-rank-grade').textContent = rank.grade;
    this.el('result-rank-label').textContent = `${rank.label} · ${stats.bossName}`;
    this.el('stat-clock').textContent = stats.clockText;
    this.el('stat-kills').textContent = String(stats.enemiesDefeated);
    this.el('stat-best').textContent = stats.bestScore.toLocaleString();
    this.el('copy-label').textContent = 'Copy my result';

    const scoreEl = this.el('result-score-num');
    if (this.reducedMotion) {
      scoreEl.textContent = stats.score.toLocaleString();
    } else {
      const counter = { val: 0 };
      gsap.to(counter, {
        val: stats.score,
        duration: 0.9,
        ease: 'power2.out',
        onUpdate: () => {
          scoreEl.textContent = Math.round(counter.val).toLocaleString();
        },
      });
    }

    const verdictEl = this.el('result-verdict-text');
    verdictEl.textContent = 'Judge is writing verdict...';
    this.showScreen('result');

    const verdict = await this.handlers.onRequestVerdict(stats);
    this.currentVerdict = verdict;
    verdictEl.textContent = verdict;
  }

  private async copyResult(): Promise<void> {
    if (!this.lastStats) return;
    const rank = computeRank(this.lastStats);
    const summary = [
      `5:59 — ${this.lastStats.won ? 'SOLVED' : 'DEADLINE HIT'}`,
      `Boss: ${this.lastStats.bossName}`,
      `Score: ${this.lastStats.score.toLocaleString()} (Rank ${rank.grade})`,
      `Clock: ${this.lastStats.clockText} | Bugs Cleared: ${this.lastStats.enemiesDefeated}`,
      `Verdict: ${this.currentVerdict}`,
    ].join('\n');

    try {
      await navigator.clipboard.writeText(summary);
      this.el('copy-label').textContent = 'Copied!';
    } catch {
      this.el('copy-label').textContent = 'Copy failed';
    }
  }

  private refreshIcons(): void {
    createIcons({ icons: ICONS });
  }
}
