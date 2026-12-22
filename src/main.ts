import '@fontsource/lilita-one/400.css';
import '@fontsource/nunito/600.css';
import '@fontsource/nunito/800.css';
import './styles/main.css';
import './styles/theme.css';
import { sound } from './audio/sound';
import { getDailyBoss } from './data/bosses';
import { GameEngine } from './engine/GameEngine';
import { InputManager } from './engine/Input';
import { WorldRenderer } from './engine/WorldRenderer';
import { generateBossFromProblem, generateJudgeVerdict } from './services/aiClient';
import type { GameMode, HudSnapshot, UpgradeId } from './types/game';
import { ScreenManager } from './ui/ScreenManager';

async function bootstrap(): Promise<void> {
  const appRoot = document.getElementById('app');
  if (!appRoot) return;

  appRoot.innerHTML = `
    <div id="game-canvas-host"></div>
    <div id="ui-root"></div>
  `;

  const canvasHost = document.getElementById('game-canvas-host')!;
  const uiRoot = document.getElementById('ui-root')!;

  const renderer = new WorldRenderer();
  const rendererReady = renderer.init(canvasHost);

  let engine!: GameEngine;
  let screenManager!: ScreenManager;
  let lastHud: HudSnapshot | null = null;
  let lastRunConfig: { mode: GameMode; problemText: string } = {
    mode: 'story',
    problemText: '',
  };

  const input = new InputManager({
    onAnyInteract: () => sound.unlock(),
    onTestBossShortcut: () => engine.jumpToBossForTest(),
  });

  screenManager = new ScreenManager(uiRoot, {
    onStartProblem: async (mode, problemText) => {
      await rendererReady;
      const result = await generateBossFromProblem(problemText);
      if (result.crisis) {
        screenManager.showScreen('crisis');
        return;
      }
      lastRunConfig = { mode, problemText };
      await screenManager.showBriefing(result.boss);
      screenManager.showScreen('hud');
      engine.startRun({
        mode,
        problemText,
        bossConfig: result.boss,
      });
    },
    onStartDaily: async () => {
      await rendererReady;
      const daily = getDailyBoss();
      lastRunConfig = { mode: 'daily', problemText: daily.boss.bossName };
      screenManager.showScreen('hud');
      engine.startRun({
        mode: 'daily',
        problemText: daily.boss.bossName,
        bossConfig: daily.boss,
      });
    },
    onStartEndless: async () => {
      await rendererReady;
      const daily = getDailyBoss();
      lastRunConfig = { mode: 'endless', problemText: 'Endless Crunch' };
      screenManager.showScreen('hud');
      engine.startRun({
        mode: 'endless',
        problemText: 'Endless Crunch',
        bossConfig: daily.boss,
      });
    },
    onPickUpgrade: (id: UpgradeId) => {
      screenManager.showScreen('hud');
      engine.applyUpgrade(id);
    },
    onPause: () => {
      engine.setPaused(true);
      screenManager.showScreen('pause');
    },
    onResume: () => {
      screenManager.showScreen('hud');
      engine.setPaused(false);
    },
    onQuitToTitle: () => {
      engine.stop();
      screenManager.showScreen('title');
    },
    onRetry: async () => {
      if (lastRunConfig.mode === 'daily') {
        const daily = getDailyBoss();
        screenManager.showScreen('hud');
        engine.startRun({ mode: 'daily', problemText: daily.boss.bossName, bossConfig: daily.boss });
        return;
      }
      if (lastRunConfig.mode === 'endless') {
        const daily = getDailyBoss();
        screenManager.showScreen('hud');
        engine.startRun({ mode: 'endless', problemText: 'Endless Crunch', bossConfig: daily.boss });
        return;
      }
      const res = await generateBossFromProblem(lastRunConfig.problemText);
      if (res.crisis) {
        screenManager.showScreen('crisis');
        return;
      }
      screenManager.showScreen('hud');
      engine.startRun({
        mode: lastRunConfig.mode,
        problemText: lastRunConfig.problemText,
        bossConfig: res.boss,
      });
    },
    onRequestVerdict: (stats) => generateJudgeVerdict(stats),
  });

  const touchEls = screenManager.getTouchElements();
  input.attachTouchControls(
    touchEls.touchZone,
    touchEls.joyBase,
    touchEls.joyKnob,
    touchEls.dashBtn
  );

  engine = new GameEngine(renderer, input, {
    onHudUpdate: (hud) => {
      lastHud = hud;
      screenManager.updateHud(hud);
    },
    onLevelUp: (choices) => {
      screenManager.showLevelUp(choices, lastHud?.upgrades ?? {
        commit: 1,
        chai: 0,
        rubber_duck: 0,
        ctrl_z: 0,
        cut_scope: 0,
        ai_teammate: 0,
      });
    },
    onBossBanner: (boss) => {
      screenManager.showBossBanner(boss);
    },
    onMidBossBanner: () => {
      screenManager.showBanner('MID-BOSS: WI-FI DOWN! Avoid static slow zones.', 3000);
    },
    onPlaceChange: (placeName, timeRange) => {
      screenManager.showBanner(`${placeName.toUpperCase()} (${timeRange})`, 2400);
    },
    onRunEnd: (stats) => {
      void screenManager.showResult(stats);
    },
    onPauseRequest: () => {
      const cur = screenManager.getCurrentScreen();
      if (cur === 'levelup') return;
      if (cur === 'pause') {
        screenManager.showScreen('hud');
        engine.setPaused(false);
        return;
      }
      if (cur === 'hud') {
        engine.setPaused(true);
        screenManager.showScreen('pause');
      }
    },
  });

  screenManager.showScreen('title');
  await rendererReady;

  // Hidden test-only bridge for automated verification (not surfaced in UI)
  (window as unknown as Record<string, unknown>).__five59Test = {
    jumpToBoss: () => engine.jumpToBossForTest(),
    getHud: () => lastHud,
    spawnSwarm: (count: number) => {
      // Used in Playwright stress test to confirm 200-enemy smoothness
      const anyEngine = engine as unknown as {
        spawnEnemy: (t: 'bug') => void;
        enemyPool: { countActive: () => number };
      };
      while (anyEngine.enemyPool.countActive() < count) {
        anyEngine.spawnEnemy('bug');
      }
      return anyEngine.enemyPool.countActive();
    },
    damageBossTo: (hp: number) => {
      const anyEngine = engine as unknown as {
        bossHp: number;
        bossIntroInvuln: number;
        damageFinalBoss: (amt: number) => void;
      };
      anyEngine.bossIntroInvuln = 0;
      if (anyEngine.bossHp > hp) {
        anyEngine.damageFinalBoss(anyEngine.bossHp - hp);
      }
    },
    forceFocusZero: () => {
      const anyEngine = engine as unknown as {
        hurtPlayer: (amt: number, x: number, y: number) => void;
        playerInvuln: number;
      };
      anyEngine.playerInvuln = 0;
      anyEngine.hurtPlayer(9999, 0, 0);
    },
    getSubmitOffset: () => {
      const anyEngine = engine as unknown as {
        submitActive: boolean;
        submitX: number;
        submitY: number;
        playerX: number;
        playerY: number;
      };
      return {
        active: anyEngine.submitActive,
        dx: anyEngine.submitX - anyEngine.playerX,
        dy: anyEngine.submitY - anyEngine.playerY,
      };
    },
  };
}

void bootstrap();
