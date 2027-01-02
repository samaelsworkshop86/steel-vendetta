// Player takeover input: on-screen hold buttons + keyboard.
// Writes into the followed vehicle's input frame while takeover is active.
export class PlayerInput {
  constructor() {
    this.left = false;
    this.right = false;
    this.mg = false;
    this.reverse = false;
    this.secPulse = 0;
    this.specPulse = 0;
    this._bindHold('btnLeft', 'left');
    this._bindHold('btnRight', 'right');
    this._bindHold('btnMg', 'mg');
    this._bindHold('btnReverse', 'reverse');
    this._bindTap('btnSecondary', 'secPulse');
    this._bindTap('btnSpecial', 'specPulse');
    window.addEventListener('keydown', (ev) => this._key(ev, true));
    window.addEventListener('keyup', (ev) => this._key(ev, false));
  }

  _bindHold(id, key) {
    const el = document.getElementById(id);
    if (!el) return;
    const on = (ev) => { ev.preventDefault(); this[key] = true; el.classList.add('held'); };
    const off = (ev) => { ev.preventDefault(); this[key] = false; el.classList.remove('held'); };
    el.addEventListener('pointerdown', on);
    el.addEventListener('pointerup', off);
    el.addEventListener('pointerleave', off);
    el.addEventListener('pointercancel', off);
    el.addEventListener('contextmenu', (ev) => ev.preventDefault());
  }

  _bindTap(id, key) {
    const el = document.getElementById(id);
    if (!el) return;
    el.addEventListener('pointerdown', (ev) => {
      ev.preventDefault();
      this[key] = 0.08;
      el.classList.add('held');
      setTimeout(() => el.classList.remove('held'), 120);
    });
    el.addEventListener('contextmenu', (ev) => ev.preventDefault());
  }

  _key(ev, down) {
    switch (ev.code) {
      case 'ArrowLeft': case 'KeyA': this.left = down; ev.preventDefault(); break;
      case 'ArrowRight': case 'KeyD': this.right = down; ev.preventDefault(); break;
      case 'Space': this.mg = down; ev.preventDefault(); break;
      case 'ArrowDown': case 'KeyS': this.reverse = down; ev.preventDefault(); break;
      case 'KeyF': if (down && !ev.repeat) this.secPulse = 0.08; break;
      case 'KeyG': if (down && !ev.repeat) this.specPulse = 0.08; break;
    }
  }

  /** Apply to the vehicle for this frame. */
  apply(vehicle, dt) {
    const inp = vehicle.input;
    inp.steer = (this.right ? 1 : 0) - (this.left ? 1 : 0);
    inp.reverse = this.reverse;
    // Player takeover is not speed-managed: clear the AI speed-brain
    // inputs so manual driving keeps its original acceleration.
    inp.targetSpeed = null;
    inp.accelRate = null;
    inp.mg = this.mg;
    inp.secondary = this.secPulse > 0;
    inp.special = this.specPulse > 0;
    this.secPulse -= dt;
    this.specPulse -= dt;
  }

  releaseAll() {
    this.left = this.right = this.mg = this.reverse = false;
    this.secPulse = this.specPulse = 0;
  }
}
