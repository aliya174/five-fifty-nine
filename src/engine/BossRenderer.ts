import { Container, Graphics, Text, TextStyle } from 'pixi.js';
import type { BossConfig } from '../types/game';

interface LetterNode {
  textObj: Container;
  char: string;
  targetX: number;
  targetY: number;
  x: number;
  y: number;
  vx: number;
  vy: number;
  rot: number;
  vrot: number;
  alpha: number;
  scale: number;
  state: 'assembling' | 'attached' | 'knocked' | 'solved';
  knockThreshold: number; // HP ratio below which this letter knocks off
  shatterTimer: number;
  solvedX: number;
  solvedY: number;
}

const FONT_STACK = "'Lilita One', system-ui, -apple-system, 'Segoe UI', 'Noto Sans', sans-serif";

function parseColorHex(hex: string): number {
  const clean = hex.replace('#', '');
  const n = parseInt(clean, 16);
  return Number.isFinite(n) ? n : 0xff4d6d;
}

export class BossRenderer {
  readonly container = new Container();
  private readonly auraGfx = new Graphics();
  private readonly lettersContainer = new Container();
  private letters: LetterNode[] = [];
  private solvedLetters: LetterNode[] = [];

  private bossColor = 0xff4d6d;
  private halfHeight = 60;
  private assembleElapsed = 0;
  private readonly assembleDuration = 1.35;
  private hitFlash = 0;
  private solvedMode = false;
  private solvedElapsed = 0;
  private lastHpRatio = 1;
  private active = false;

  constructor() {
    this.container.addChild(this.auraGfx);
    this.container.addChild(this.lettersContainer);
    this.container.visible = false;
  }

  spawnBoss(config: BossConfig, typedProblem: string, startFromScreenBottom = true): void {
    this.clear();
    this.active = true;
    this.solvedMode = false;
    this.solvedElapsed = 0;
    this.assembleElapsed = 0;
    this.lastHpRatio = 1;
    this.hitFlash = 0;
    this.bossColor = parseColorHex(config.color);
    this.container.visible = true;

    // Lay the typed sentence out in readable lines, so the boss literally spells the problem
    const rawText = (typedProblem.trim() || config.bossName).toUpperCase().slice(0, 60);
    const lines: string[] = [];
    let line = '';
    for (const word of rawText.split(/\s+/)) {
      for (let start = 0; start < word.length; start += 10) {
        const part = word.slice(start, start + 10);
        if (line && line.length + 1 + part.length > 11) {
          lines.push(line);
          line = part;
        } else {
          line = line ? `${line} ${part}` : part;
        }
      }
    }
    if (line) lines.push(line);
    // A very short problem is repeated so the boss still has a body to break
    while (lines.join('').length < 14) lines.push(lines[0] || 'DEADLINE');

    const displayChars: string[] = [];
    const offsets: Array<{ x: number; y: number }> = [];
    lines.forEach((text, row) => {
      const chars = Array.from(text);
      chars.forEach((ch, col) => {
        if (ch === ' ') return;
        displayChars.push(ch);
        offsets.push({
          x: (col - (chars.length - 1) / 2) * 29,
          y: (row - (lines.length - 1) / 2) * 35,
        });
      });
    });
    this.halfHeight = (lines.length * 35) / 2;

    const style = new TextStyle({
      fontFamily: FONT_STACK,
      fontSize: 21,
      fontWeight: '900',
      fill: 0x1b1147,
    });

    for (let i = 0; i < displayChars.length; i++) {
      const ch = displayChars[i];
      // Each letter is a chunky block, so the player's words are easy to read
      const textObj = new Container();
      const tile = new Graphics();
      tile.roundRect(-14, -12, 28, 32, 8);
      tile.fill({ color: 0x1b1147 });
      tile.roundRect(-14, -16, 28, 31, 8);
      tile.fill({ color: 0xffffff });
      tile.stroke({ color: 0x1b1147, width: 3 });
      const letter = new Text({ text: ch.toUpperCase(), style });
      letter.anchor.set(0.5);
      textObj.addChild(tile, letter);
      textObj.tint = i % 4 === 0 ? 0xfacc15 : this.bossColor;

      const swirlAngle = (i / displayChars.length) * Math.PI * 4;
      const startX = startFromScreenBottom
        ? Math.cos(swirlAngle) * 140 + (i - displayChars.length / 2) * 8
        : Math.cos(swirlAngle) * 260;
      const startY = startFromScreenBottom ? 280 + Math.sin(swirlAngle) * 60 : Math.sin(swirlAngle) * 260;

      textObj.position.set(startX, startY);
      this.lettersContainer.addChild(textObj);

      this.letters.push({
        textObj,
        char: ch,
        targetX: offsets[i].x,
        targetY: offsets[i].y,
        x: startX,
        y: startY,
        vx: 0,
        vy: 0,
        rot: (Math.random() - 0.5) * 1.4,
        vrot: 0,
        alpha: 1,
        scale: 1,
        state: 'assembling',
        // Spread knock-off thresholds from 0.96 down to 0.04 so every hit sheds letters
        knockThreshold: 0.96 - (((i * 7919) % displayChars.length) / displayChars.length) * 0.92,
        shatterTimer: 0,
        solvedX: 0,
        solvedY: 0,
      });
    }
  }

  onHit(hpRatio: number, knockForce = 1): number {
    if (!this.active || this.solvedMode) return 0;
    this.hitFlash = 1;
    let knockedCount = 0;

    for (const node of this.letters) {
      if (
        (node.state === 'attached' || node.state === 'assembling') &&
        hpRatio <= node.knockThreshold
      ) {
        node.state = 'knocked';
        const angle = Math.atan2(node.y, node.x) + (Math.random() - 0.5) * 0.9;
        const speed = (180 + Math.random() * 190) * knockForce;
        node.vx = Math.cos(angle) * speed;
        node.vy = Math.sin(angle) * speed - 90;
        node.vrot = (Math.random() - 0.5) * 14;
        node.shatterTimer = 1.1 + Math.random() * 0.4;
        knockedCount++;
      }
    }

    // Guarantee at least 1 visual flying letter spark if hit is big and ratio dropped
    if (hpRatio < this.lastHpRatio - 0.03 && knockedCount === 0) {
      const attached = this.letters.filter((l) => l.state === 'attached');
      if (attached.length > 4) {
        const pick = attached[Math.floor(Math.random() * attached.length)];
        pick.state = 'knocked';
        pick.vx = (Math.random() - 0.5) * 260;
        pick.vy = -120 - Math.random() * 140;
        pick.vrot = (Math.random() - 0.5) * 15;
        pick.shatterTimer = 1.0;
        knockedCount = 1;
      }
    }
    this.lastHpRatio = hpRatio;
    return knockedCount;
  }

  triggerSolved(): void {
    if (!this.active || this.solvedMode) return;
    this.solvedMode = true;
    this.solvedElapsed = 0;

    // Explode every remaining letter first
    for (const node of this.letters) {
      if (node.state === 'attached' || node.state === 'assembling') {
        node.state = 'knocked';
        const a = Math.atan2(node.y || 1, node.x || 1) + (Math.random() - 0.5) * 0.7;
        const spd = 240 + Math.random() * 220;
        node.vx = Math.cos(a) * spd;
        node.vy = Math.sin(a) * spd - 60;
        node.vrot = (Math.random() - 0.5) * 18;
        node.shatterTimer = 0.8;
      }
    }

    // Create 6 crisp SOLVED letters that converge from the burst
    const solvedWord = ['S', 'O', 'L', 'V', 'E', 'D'];
    const style = new TextStyle({
      fontFamily: FONT_STACK,
      fontSize: 46,
      fontWeight: '900',
      fill: 0xffffff,
      stroke: { color: 0x1b1147, width: 8 },
      dropShadow: {
        color: 0xfacc15,
        blur: 14,
        distance: 0,
        alpha: 1,
      },
    });

    this.solvedLetters = solvedWord.map((ch, idx) => {
      const textObj = new Text({ text: ch, style });
      textObj.anchor.set(0.5);
      const startAngle = (idx / solvedWord.length) * Math.PI * 2;
      const sx = Math.cos(startAngle) * 180;
      const sy = Math.sin(startAngle) * 180;
      textObj.position.set(sx, sy);
      textObj.alpha = 0;
      this.lettersContainer.addChild(textObj);
      return {
        textObj,
        char: ch,
        targetX: (idx - 2.5) * 38,
        targetY: -12,
        x: sx,
        y: sy,
        vx: 0,
        vy: 0,
        rot: (Math.random() - 0.5) * 2,
        vrot: 0,
        alpha: 0,
        scale: 0.4,
        state: 'solved',
        knockThreshold: 0,
        shatterTimer: 0,
        solvedX: (idx - 2.5) * 38,
        solvedY: -12,
      };
    });
  }

  update(dt: number, elapsed: number, hpRatio: number, weakPointPulse: boolean): void {
    if (!this.active) return;

    this.hitFlash = Math.max(0, this.hitFlash - dt * 6);

    if (!this.solvedMode) {
      this.assembleElapsed += dt;
      const assembleT = Math.min(1, this.assembleElapsed / this.assembleDuration);
      // Ease out cubic/back swirl
      const eased = 1 - Math.pow(1 - assembleT, 3);

      for (let i = 0; i < this.letters.length; i++) {
        const node = this.letters[i];
        if (node.state === 'assembling') {
          const swirl = (1 - eased) * Math.PI * 2.5;
          const rx = node.targetX * Math.cos(swirl) - node.targetY * Math.sin(swirl);
          const ry = node.targetX * Math.sin(swirl) + node.targetY * Math.cos(swirl);
          node.x += (rx - node.x) * Math.min(1, dt * 8);
          node.y += (ry - node.y) * Math.min(1, dt * 8);
          node.rot += (0 - node.rot) * Math.min(1, dt * 8);
          if (assembleT >= 1) {
            node.state = 'attached';
          }
        } else if (node.state === 'attached') {
          // Subtle living breath + glitch jitter when HP is low
          const instability = (1 - hpRatio) * 5.5;
          const wobbleX = Math.sin(elapsed * 4 + i * 0.6) * (2.5 + instability);
          const wobbleY = Math.cos(elapsed * 3.5 + i * 0.8) * (2.5 + instability);
          node.x = node.targetX + wobbleX;
          node.y = node.targetY + wobbleY;
          node.rot = Math.sin(elapsed * 3 + i) * (0.06 + instability * 0.03);
        } else if (node.state === 'knocked') {
          node.vy += 420 * dt; // bounce gravity
          node.x += node.vx * dt;
          node.y += node.vy * dt;
          // Floor bounce at local y = 95
          if (node.y > 150 && node.vy > 0) {
            node.y = 150;
            node.vy = -node.vy * 0.52;
            node.vx *= 0.82;
          }
          node.rot += node.vrot * dt;
          node.shatterTimer -= dt;
          node.alpha = Math.max(0, Math.min(1, node.shatterTimer * 1.4));
          node.scale = Math.max(0.2, node.alpha);
          if (node.shatterTimer <= 0) {
            node.textObj.visible = false;
          }
        }

        node.textObj.position.set(node.x, node.y);
        node.textObj.rotation = node.rot;
        node.textObj.alpha = node.alpha;
        node.textObj.scale.set(node.scale);
        if (node.state === 'attached' || node.state === 'assembling') {
          node.textObj.tint = this.hitFlash > 0.25 ? 0xffffff : (i % 4 === 0 ? 0xfacc15 : this.bossColor);
        }
      }

      // Draw core aura behind letters
      this.auraGfx.clear();
      const pulse = 1 + Math.sin(elapsed * 5) * 0.08;
      const coreRadius = (this.halfHeight + 24 * hpRatio) * pulse;
      this.auraGfx.circle(0, 0, coreRadius * 1.45);
      this.auraGfx.fill({ color: this.bossColor, alpha: 0.1 + this.hitFlash * 0.22 });
      this.auraGfx.circle(0, 0, coreRadius * 0.85);
      this.auraGfx.stroke({
        color: weakPointPulse ? 0xfacc15 : this.bossColor,
        width: weakPointPulse ? 3 : 2,
        alpha: 0.65,
      });

      const top = -(this.halfHeight + 30);
      for (const side of [-1, 1]) {
        this.auraGfx.circle(side * 24, top, 19);
        this.auraGfx.fill({ color: 0xffffff });
        this.auraGfx.stroke({ color: 0x1b1147, width: 4 });
        this.auraGfx.circle(side * 20, top + 3, 7);
        this.auraGfx.fill({ color: 0x1b1147 });
        this.auraGfx.moveTo(side * 46, top - 30);
        this.auraGfx.lineTo(side * 8, top - 17);
        this.auraGfx.stroke({ color: 0x1b1147, width: 8 });
      }

    } else {
      // SOLVED regroup sequence
      this.solvedElapsed += dt;
      for (const node of this.letters) {
        if (node.textObj.visible) {
          node.vy += 320 * dt;
          node.x += node.vx * dt;
          node.y += node.vy * dt;
          node.rot += node.vrot * dt;
          node.shatterTimer -= dt;
          node.alpha = Math.max(0, node.shatterTimer * 1.3);
          node.textObj.position.set(node.x, node.y);
          node.textObj.rotation = node.rot;
          node.textObj.alpha = node.alpha;
          if (node.shatterTimer <= 0) node.textObj.visible = false;
        }
      }

      const regroupProgress = Math.max(0, Math.min(1, (this.solvedElapsed - 0.32) / 0.65));
      const easeOut = 1 - Math.pow(1 - regroupProgress, 3);
      for (let i = 0; i < this.solvedLetters.length; i++) {
        const s = this.solvedLetters[i];
        s.x += (s.solvedX - s.x) * Math.min(1, dt * 10 * (0.4 + easeOut));
        s.y += (s.solvedY - s.y) * Math.min(1, dt * 10 * (0.4 + easeOut));
        s.rot += (0 - s.rot) * Math.min(1, dt * 10);
        s.alpha = Math.min(1, Math.max(0, (this.solvedElapsed - 0.25) * 2.5));
        s.scale = 0.7 + easeOut * 0.45 + Math.sin(this.solvedElapsed * 5 + i * 0.5) * 0.04;
        s.textObj.position.set(s.x, s.y);
        s.textObj.rotation = s.rot;
        s.textObj.alpha = s.alpha;
        s.textObj.scale.set(s.scale);
        s.textObj.tint = i % 2 === 0 ? 0x22d3ee : 0xfacc15;
      }

      this.auraGfx.clear();
      this.auraGfx.circle(0, -12, 95 * Math.min(1, this.solvedElapsed * 1.8));
      this.auraGfx.fill({ color: 0x22d3ee, alpha: Math.max(0, 0.22 - this.solvedElapsed * 0.06) });
    }
  }

  clear(): void {
    this.active = false;
    this.container.visible = false;
    this.auraGfx.clear();
    for (const node of this.letters) {
      node.textObj.destroy();
    }
    for (const node of this.solvedLetters) {
      node.textObj.destroy();
    }
    this.letters = [];
    this.solvedLetters = [];
    this.lettersContainer.removeChildren();
  }
}
