export interface InputState {
  moveX: number;
  moveY: number;
  dashPressed: boolean;
  pausePressed: boolean;
}

export class InputManager {
  private keys = new Set<string>();
  private dashQueued = false;
  private pauseQueued = false;

  // Virtual touch joystick state
  private joyActive = false;
  private joyPointerId: number | null = null;
  private joyOriginX = 0;
  private joyOriginY = 0;
  private joyDx = 0;
  private joyDy = 0;
  private readonly joyMaxRadius = 46;

  private joyBaseEl: HTMLElement | null = null;
  private joyKnobEl: HTMLElement | null = null;
  private dashBtnEl: HTMLElement | null = null;
  private onAnyInteract?: () => void;
  private onTestBossShortcut?: () => void;

  constructor(options: {
    onAnyInteract?: () => void;
    onTestBossShortcut?: () => void;
  }) {
    this.onAnyInteract = options.onAnyInteract;
    this.onTestBossShortcut = options.onTestBossShortcut;
    window.addEventListener('keydown', this.handleKeyDown);
    window.addEventListener('keyup', this.handleKeyUp);
    window.addEventListener('blur', this.handleBlur);
  }

  attachTouchControls(
    touchZone: HTMLElement,
    joyBase: HTMLElement,
    joyKnob: HTMLElement,
    dashBtn: HTMLElement
  ): void {
    this.joyBaseEl = joyBase;
    this.joyKnobEl = joyKnob;
    this.dashBtnEl = dashBtn;

    touchZone.addEventListener('pointerdown', (e) => {
      if (this.joyPointerId !== null) return;
      this.onAnyInteract?.();
      this.joyActive = true;
      this.joyPointerId = e.pointerId;
      this.joyOriginX = e.clientX;
      this.joyOriginY = e.clientY;
      this.joyDx = 0;
      this.joyDy = 0;
      if (this.joyBaseEl && this.joyKnobEl) {
        this.joyBaseEl.style.opacity = '1';
        this.joyBaseEl.style.left = `${e.clientX}px`;
        this.joyBaseEl.style.top = `${e.clientY}px`;
        this.joyKnobEl.style.transform = 'translate(-50%, -50%)';
      }
      touchZone.setPointerCapture(e.pointerId);
    });

    touchZone.addEventListener('pointermove', (e) => {
      if (!this.joyActive || e.pointerId !== this.joyPointerId) return;
      const dx = e.clientX - this.joyOriginX;
      const dy = e.clientY - this.joyOriginY;
      const dist = Math.hypot(dx, dy);
      const clamped = Math.min(dist, this.joyMaxRadius);
      const angle = Math.atan2(dy, dx);
      const nx = dist > 4 ? Math.cos(angle) * (clamped / this.joyMaxRadius) : 0;
      const ny = dist > 4 ? Math.sin(angle) * (clamped / this.joyMaxRadius) : 0;
      this.joyDx = nx;
      this.joyDy = ny;
      if (this.joyKnobEl) {
        this.joyKnobEl.style.transform = `translate(calc(-50% + ${nx * 28}px), calc(-50% + ${ny * 28}px))`;
      }
    });

    const endJoy = (e: PointerEvent) => {
      if (e.pointerId !== this.joyPointerId) return;
      this.joyActive = false;
      this.joyPointerId = null;
      this.joyDx = 0;
      this.joyDy = 0;
      if (this.joyBaseEl && this.joyKnobEl) {
        this.joyBaseEl.style.opacity = '0';
        this.joyKnobEl.style.transform = 'translate(-50%, -50%)';
      }
    };
    touchZone.addEventListener('pointerup', endJoy);
    touchZone.addEventListener('pointercancel', endJoy);

    this.dashBtnEl.addEventListener('pointerdown', (e) => {
      e.stopPropagation();
      this.onAnyInteract?.();
      this.dashQueued = true;
    });
  }

  triggerDash(): void {
    this.dashQueued = true;
  }

  private handleKeyDown = (e: KeyboardEvent): void => {
    const target = e.target as HTMLElement | null;
    const isTyping =
      target &&
      (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.isContentEditable);
    if (isTyping) return;

    this.onAnyInteract?.();

    // Hidden test-only shortcut: Alt+Shift+B jumps straight to the boss
    if (e.altKey && e.shiftKey && (e.code === 'KeyB' || e.key.toLowerCase() === 'b')) {
      e.preventDefault();
      this.onTestBossShortcut?.();
      return;
    }

    const code = e.code;
    if (
      code === 'ArrowUp' ||
      code === 'ArrowDown' ||
      code === 'ArrowLeft' ||
      code === 'ArrowRight' ||
      code === 'Space'
    ) {
      e.preventDefault();
    }

    if (code === 'Space' && !e.repeat) {
      this.dashQueued = true;
    }
    if ((code === 'Escape' || code === 'KeyP') && !e.repeat) {
      this.pauseQueued = true;
    }

    this.keys.add(code);
  };

  private handleKeyUp = (e: KeyboardEvent): void => {
    this.keys.delete(e.code);
  };

  private handleBlur = (): void => {
    this.keys.clear();
    this.joyActive = false;
    this.joyPointerId = null;
    this.joyDx = 0;
    this.joyDy = 0;
  };

  poll(): InputState {
    let kx = 0;
    let ky = 0;
    if (this.keys.has('KeyA') || this.keys.has('ArrowLeft')) kx -= 1;
    if (this.keys.has('KeyD') || this.keys.has('ArrowRight')) kx += 1;
    if (this.keys.has('KeyW') || this.keys.has('ArrowUp')) ky -= 1;
    if (this.keys.has('KeyS') || this.keys.has('ArrowDown')) ky += 1;

    let moveX = kx !== 0 || ky !== 0 ? kx : this.joyDx;
    let moveY = kx !== 0 || ky !== 0 ? ky : this.joyDy;
    const mag = Math.hypot(moveX, moveY);
    if (mag > 1) {
      moveX /= mag;
      moveY /= mag;
    }

    const dashPressed = this.dashQueued;
    const pausePressed = this.pauseQueued;
    this.dashQueued = false;
    this.pauseQueued = false;

    return { moveX, moveY, dashPressed, pausePressed };
  }

  destroy(): void {
    window.removeEventListener('keydown', this.handleKeyDown);
    window.removeEventListener('keyup', this.handleKeyUp);
    window.removeEventListener('blur', this.handleBlur);
  }
}
