import type { ControlInput } from '../../config/types';

export interface InputCallbacks {
  onToggleCamera?: () => void;
  onInteract?: () => void;
  onTogglePause?: () => void;
  onToggleGarage?: () => void;
  onResetBike?: () => void;
  onToggleLeftSignal?: () => void;
  onToggleRightSignal?: () => void;
  onToggleHazardSignal?: () => void;
  onToggleHeadlight?: () => void;
}

export class InputManager {
  private keys = new Set<string>();
  private touchState: ControlInput = {
    throttle: 0,
    brake: 0,
    steer: 0,
    clutch: false,
    handbrake: false,
  };
  private callbacks: InputCallbacks = {};
  private attached = false;

  constructor(callbacks: InputCallbacks = {}) {
    this.callbacks = callbacks;
  }

  public setCallbacks(callbacks: InputCallbacks): void {
    this.callbacks = callbacks;
  }

  public attach(): void {
    if (this.attached) return;
    this.attached = true;
    window.addEventListener('keydown', this.handleKeyDown, { passive: false });
    window.addEventListener('keyup', this.handleKeyUp);
    window.addEventListener('blur', this.handleBlur);
  }

  public detach(): void {
    if (!this.attached) return;
    this.attached = false;
    window.removeEventListener('keydown', this.handleKeyDown);
    window.removeEventListener('keyup', this.handleKeyUp);
    window.removeEventListener('blur', this.handleBlur);
  }

  public setTouchControl(partial: Partial<ControlInput>): void {
    this.touchState = { ...this.touchState, ...partial };
  }

  public clearAll(): void {
    this.keys.clear();
    this.touchState = {
      throttle: 0,
      brake: 0,
      steer: 0,
      clutch: false,
      handbrake: false,
    };
  }

  public getInput(): ControlInput {
    const kThrottle =
      this.keys.has('KeyW') || this.keys.has('ArrowUp') ? 1 : 0;
    const kBrake =
      this.keys.has('KeyS') || this.keys.has('ArrowDown') ? 1 : 0;
    const kLeft =
      this.keys.has('KeyA') || this.keys.has('ArrowLeft') ? 1 : 0;
    const kRight =
      this.keys.has('KeyD') || this.keys.has('ArrowRight') ? 1 : 0;
    const kSteer = kRight - kLeft;
    const kHandbrake = this.keys.has('Space');

    return {
      throttle: Math.max(kThrottle, this.touchState.throttle),
      brake: Math.max(kBrake, this.touchState.brake),
      steer:
        Math.abs(this.touchState.steer) > 0.01 ? this.touchState.steer : kSteer,
      clutch: this.touchState.clutch,
      handbrake: kHandbrake || this.touchState.handbrake,
    };
  }

  private handleKeyDown = (e: KeyboardEvent): void => {
    if (
      ['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space'].includes(
        e.code,
      )
    ) {
      e.preventDefault();
    }

    if (!e.repeat) {
      if (e.code === 'KeyC') {
        this.callbacks.onToggleCamera?.();
      } else if (e.code === 'KeyE') {
        this.callbacks.onInteract?.();
      } else if (e.code === 'Escape') {
        this.callbacks.onTogglePause?.();
      } else if (e.code === 'KeyG') {
        this.callbacks.onToggleGarage?.();
      } else if (e.code === 'KeyR') {
        this.callbacks.onResetBike?.();
      } else if (e.code === 'KeyZ' || e.code === 'BracketLeft') {
        this.callbacks.onToggleLeftSignal?.();
      } else if (e.code === 'KeyX' || e.code === 'BracketRight') {
        this.callbacks.onToggleRightSignal?.();
      } else if (e.code === 'KeyH') {
        this.callbacks.onToggleHazardSignal?.();
      } else if (e.code === 'KeyL') {
        this.callbacks.onToggleHeadlight?.();
      }
    }

    this.keys.add(e.code);
  };

  private handleKeyUp = (e: KeyboardEvent): void => {
    this.keys.delete(e.code);
  };

  private handleBlur = (): void => {
    this.keys.clear();
  };
}
