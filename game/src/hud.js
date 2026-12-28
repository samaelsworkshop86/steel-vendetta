// HUD: locked layout — health top-left (followed vehicle), minimap top-right,
// FPS top-center, damage-direction indicators, demo-mode enemy bar, badges.
import { BOUNDS, BOXES, wrapAngle } from './world.js';
import { MAX_HP } from './vehicle.js';

export class Hud {
  constructor() {
    this.el = {};
    for (const id of ['healthLabel', 'healthFill', 'healthText', 'enemyWrap', 'enemyLabel', 'enemyFill',
      'fpsBox', 'secBadge', 'secType', 'specBadge', 'banner', 'bannerTitle',
      'dmgFront', 'dmgBack', 'dmgLeft', 'dmgRight']) {
      this.el[id] = document.getElementById(id);
    }
    this.map = document.getElementById('minimap');
    this.mapCtx = this.map.getContext('2d');
    this._lastHitShown = -1;
    this._buildStaticMap();
  }

  _buildStaticMap() {
    const c = document.createElement('canvas');
    c.width = this.map.width;
    c.height = this.map.height;
    const ctx = c.getContext('2d');
    const s = this._scale();
    ctx.fillStyle = '#10161d';
    ctx.fillRect(0, 0, c.width, c.height);
    for (const b of BOXES) {
      ctx.fillStyle = b.drivableSurface ? '#41586c' : '#5a646e';
      const x = (b.min.x - BOUNDS.minX) * s;
      const y = (b.min.z - BOUNDS.minZ) * s;
      const w = Math.max(2, (b.max.x - b.min.x) * s);
      const h = Math.max(2, (b.max.z - b.min.z) * s);
      ctx.fillRect(x, y, w, h);
    }
    ctx.strokeStyle = 'rgba(255,255,255,0.5)';
    ctx.lineWidth = 2;
    ctx.strokeRect(1, 1, c.width - 2, c.height - 2);
    this.staticMap = c;
  }

  _scale() {
    return this.map.width / (BOUNDS.maxX - BOUNDS.minX);
  }

  showBanner(title) {
    this.el.bannerTitle.textContent = title;
    this.el.banner.style.display = 'block';
  }

  hideBanner() {
    this.el.banner.style.display = 'none';
  }

  _flashDamage(vehicle, followHeading) {
    const rel = wrapAngle(vehicle.lastHitAngle - followHeading);
    let el = null;
    if (Math.abs(rel) < Math.PI / 4) el = this.el.dmgFront;
    else if (rel >= Math.PI / 4 && rel < (3 * Math.PI) / 4) el = this.el.dmgRight;
    else if (rel <= -Math.PI / 4 && rel > -(3 * Math.PI) / 4) el = this.el.dmgLeft;
    else el = this.el.dmgBack;
    el.style.transition = 'none';
    el.style.opacity = '1';
    requestAnimationFrame(() => {
      el.style.transition = 'opacity .55s ease-out';
      el.style.opacity = '0';
    });
  }

  update(followed, other, demoMode, fps, pickups) {
    // Health (followed) — top-left
    const pct = Math.max(0, (followed.hp / MAX_HP) * 100);
    this.el.healthLabel.textContent = 'HEALTH — ' + followed.name;
    this.el.healthFill.style.width = pct + '%';
    this.el.healthFill.className = pct < 28 ? 'critical' : pct < 55 ? 'hurt' : '';
    this.el.healthText.textContent = Math.ceil(followed.hp) + ' / ' + MAX_HP;
    // Enemy bar (demo mode)
    this.el.enemyWrap.style.display = demoMode ? 'block' : 'none';
    if (demoMode && other) {
      this.el.enemyLabel.textContent = other.name;
      this.el.enemyFill.style.width = Math.max(0, (other.hp / MAX_HP) * 100) + '%';
    }
    // FPS — top-center
    this.el.fpsBox.textContent = 'FPS ' + fps;
    this.el.fpsBox.style.color = fps >= 30 ? '#eef2f6' : '#ff7a5c';
    // Badges
    this.el.secBadge.textContent = followed.secondary.shots > 0 ? String(followed.secondary.shots) : '–';
    // Round 19: name the held secondary type under the badge count so
    // the player knows WHAT the SECONDARY button will fire/drop.
    const SEC_LABELS = { standard: 'STANDARD', homing: 'HOMING', power: 'POWER', napalm: 'NAPALM', mine: 'MINE' };
    this.el.secType.textContent = followed.secondary.type
      ? (SEC_LABELS[followed.secondary.type] || '') + ' ×' + followed.secondary.shots
      : '';
    this.el.specBadge.textContent = String(followed.specialCharges);
    // Damage direction (only for the followed vehicle)
    if (followed.lastHitT > this._lastHitShown) {
      this._lastHitShown = followed.lastHitT;
      if (performance.now() / 1000 - followed.lastHitT < 0.2) {
        this._flashDamage(followed, followed.heading);
      }
    }
    // Minimap
    const ctx = this.mapCtx;
    const s = this._scale();
    ctx.drawImage(this.staticMap, 0, 0);
    if (pickups) {
      // Round 19: minimap dots use each pickup's own neon color.
      const PK_COLORS = { standard: '#ffb300', homing: '#b44dff', power: '#33b5ff', napalm: '#ff8a00', mine: '#ff2a2a', health: '#2eff5e' };
      for (const p of pickups.activePoints()) {
        ctx.fillStyle = PK_COLORS[p.type] || '#ffffff';
        ctx.beginPath();
        ctx.arc((p.x - BOUNDS.minX) * s, (p.z - BOUNDS.minZ) * s, 3.4, 0, Math.PI * 2);
        ctx.fill();
      }
    }
    const drawCar = (v, color) => {
      const x = (v.pos.x - BOUNDS.minX) * s;
      const y = (v.pos.z - BOUNDS.minZ) * s;
      ctx.save();
      ctx.translate(x, y);
      // Canvas: +X right, +Z down. Heading 0 faces +Z (down); rotate by -h.
      ctx.rotate(-v.heading);
      ctx.fillStyle = color;
      ctx.strokeStyle = '#000';
      ctx.beginPath();
      ctx.moveTo(0, 7);
      ctx.lineTo(5, -5);
      ctx.lineTo(-5, -5);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      ctx.restore();
    };
    // Round 13: a killed vehicle is removed from the arena, so it
    // leaves the minimap too — no grey ghost marker sitting on the
    // empty spot where it exploded.
    if (other && other.alive) drawCar(other, '#ff5040');
    if (followed.alive) drawCar(followed, '#ffffff');
  }
}
