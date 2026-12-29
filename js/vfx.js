/**
 * Special-move visual effects manager for "The Game":
 * - HiDPI <canvas> ember/spark particle system (runs RAF only while active)
 * - Shockwave rings, table micro-shake, combo banners, and victory fountain
 * - Respects prefers-reduced-motion
 */

const REDUCED_MOTION_QUERY = window.matchMedia
  ? window.matchMedia('(prefers-reduced-motion: reduce)')
  : null;

function prefersReducedMotion() {
  return Boolean(REDUCED_MOTION_QUERY && REDUCED_MOTION_QUERY.matches);
}

class VFXManager {
  constructor() {
    this.canvas = null;
    this.ctx = null;
    this.fxLayer = null;
    this.tableEl = null;
    this.particles = [];
    this.rafId = null;
    this.lastTime = 0;
    this.width = 0;
    this.height = 0;
    this.dpr = 1;
    this.onResize = () => this.resize();
  }

  init() {
    this.canvas = document.getElementById('vfx-canvas');
    this.fxLayer = document.getElementById('fx-layer');
    this.tableEl = document.getElementById('game-table');
    if (this.canvas) {
      this.ctx = this.canvas.getContext('2d');
      this.resize();
      window.addEventListener('resize', this.onResize, { passive: true });
    }
  }

  resize() {
    if (!this.canvas || !this.ctx) return;
    this.dpr = Math.min(2, window.devicePixelRatio || 1);
    this.width = window.innerWidth;
    this.height = window.innerHeight;
    this.canvas.width = Math.round(this.width * this.dpr);
    this.canvas.height = Math.round(this.height * this.dpr);
    this.canvas.style.width = `${this.width}px`;
    this.canvas.style.height = `${this.height}px`;
    this.ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
  }

  getPileCenter(pileId) {
    const el = document.querySelector(`.pile-drop-zone[data-pile-id="${pileId}"]`);
    if (!el) return { x: this.width / 2, y: this.height / 2 };
    const r = el.getBoundingClientRect();
    return { x: r.left + r.width / 2, y: r.top + r.height / 2, rect: r };
  }

  spawnParticles(list) {
    if (prefersReducedMotion() || !this.ctx) return;
    this.particles.push(...list);
    if (!this.rafId) {
      this.lastTime = performance.now();
      this.rafId = requestAnimationFrame((now) => this.tick(now));
    }
  }

  tick(now) {
    const dt = Math.min(0.05, Math.max(0.001, (now - this.lastTime) / 1000));
    this.lastTime = now;

    const ctx = this.ctx;
    ctx.clearRect(0, 0, this.width, this.height);
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';

    const alive = [];
    for (const p of this.particles) {
      p.age += dt;
      if (p.age >= p.life) continue;

      const t = p.age / p.life;
      p.vy += p.gravity * dt;
      p.vx *= Math.pow(p.drag, dt * 60);
      p.vy *= Math.pow(p.drag, dt * 60);
      if (p.curl) {
        p.vx += Math.sin(p.age * p.curlFreq + p.phase) * p.curl * dt;
      }
      p.x += p.vx * dt;
      p.y += p.vy * dt;

      const alpha = (1 - t) * (p.fadeIn ? Math.min(1, t * 6) : 1) * p.alpha;
      const radius = Math.max(0.6, p.size * (p.shrink ? 1 - t * 0.72 : 1));

      if (p.trail) {
        ctx.strokeStyle = `rgba(${p.color}, ${alpha * 0.85})`;
        ctx.lineWidth = radius * 1.15;
        ctx.lineCap = 'round';
        ctx.beginPath();
        ctx.moveTo(p.x, p.y);
        ctx.lineTo(p.x - p.vx * 0.032, p.y - p.vy * 0.032);
        ctx.stroke();
      } else {
        ctx.fillStyle = `rgba(${p.color}, ${alpha})`;
        ctx.beginPath();
        ctx.arc(p.x, p.y, radius, 0, Math.PI * 2);
        ctx.fill();
      }

      alive.push(p);
    }

    ctx.restore();
    this.particles = alive;

    if (alive.length > 0) {
      this.rafId = requestAnimationFrame((n) => this.tick(n));
    } else {
      ctx.clearRect(0, 0, this.width, this.height);
      this.rafId = null;
    }
  }

  shakeTable() {
    if (prefersReducedMotion() || !this.tableEl) return;
    this.tableEl.classList.remove('is-table-shake');
    void this.tableEl.offsetWidth;
    this.tableEl.classList.add('is-table-shake');
    window.setTimeout(() => {
      if (this.tableEl) this.tableEl.classList.remove('is-table-shake');
    }, 260);
  }

  spawnShockwave(x, y, variant = 'trick') {
    if (!this.fxLayer) return;
    const ring = document.createElement('div');
    ring.className = `vfx-shockwave vfx-sw-${variant}`;
    ring.style.left = `${x}px`;
    ring.style.top = `${y}px`;
    this.fxLayer.appendChild(ring);
    window.setTimeout(() => ring.remove(), 620);
  }

  spawnCallout(x, y, text, className = 'trick-callout') {
    if (!this.fxLayer) return;
    const el = document.createElement('div');
    el.className = className;
    el.textContent = text;
    el.style.left = `${x}px`;
    el.style.top = `${y}px`;
    this.fxLayer.appendChild(el);
    window.setTimeout(() => el.remove(), 1100);
  }

  triggerCardImpact(pileId) {
    const { x, y } = this.getPileCenter(pileId);
    const list = [];
    for (let i = 0; i < 8; i += 1) {
      const ang = (Math.PI * 2 * i) / 8 + (Math.random() - 0.5) * 0.4;
      const spd = 45 + Math.random() * 65;
      list.push({
        x,
        y,
        vx: Math.cos(ang) * spd,
        vy: Math.sin(ang) * spd,
        gravity: 25,
        drag: 0.92,
        size: 1.8 + Math.random() * 1.8,
        life: 0.28 + Math.random() * 0.16,
        age: 0,
        alpha: 0.65,
        color: i % 2 === 0 ? '245, 166, 35' : '220, 120, 55',
        shrink: true,
        trail: false,
      });
    }
    this.spawnParticles(list);
  }

  triggerTightJump(pileId, diffText) {
    const { x, y, rect } = this.getPileCenter(pileId);
    const topY = rect ? rect.top + rect.height * 0.22 : y - 24;
    this.spawnShockwave(x, y, 'tight');
    this.spawnCallout(x, topY, `TIGHT ${diffText}`, 'tight-callout');

    const palette = ['255, 224, 130', '245, 166, 35', '255, 245, 210'];
    const list = [];
    for (let i = 0; i < 16; i += 1) {
      const ang = Math.random() * Math.PI * 2;
      const spd = 65 + Math.random() * 120;
      list.push({
        x,
        y,
        vx: Math.cos(ang) * spd,
        vy: Math.sin(ang) * spd - 30,
        gravity: 90,
        drag: 0.94,
        size: 2.0 + Math.random() * 2.4,
        life: 0.45 + Math.random() * 0.3,
        age: 0,
        alpha: 0.92,
        color: palette[i % palette.length],
        shrink: true,
        trail: i % 3 === 0,
      });
    }
    this.spawnParticles(list);
  }

  triggerBackwardsTrick(pileId, sign, comboCount = 1) {
    const { x, y, rect } = this.getPileCenter(pileId);
    const topY = rect ? rect.top + rect.height * 0.22 : y - 30;
    const isCombo = comboCount >= 2;
    const label = isCombo ? `×${comboCount} TRICK COMBO! ${sign}` : `${sign} TRICK!`;

    this.shakeTable();
    this.spawnShockwave(x, y, isCombo ? 'combo' : 'trick');
    this.spawnCallout(x, topY, label, `trick-callout${isCombo ? ' is-combo' : ''}`);

    const palette = [
      '255, 214, 102',
      '255, 130, 38',
      '235, 58, 38',
      '255, 246, 200',
    ];
    const count = isCombo ? 48 : 34;
    const list = [];
    for (let i = 0; i < count; i += 1) {
      const ang = Math.random() * Math.PI * 2;
      const spd = 110 + Math.random() * (isCombo ? 260 : 210);
      list.push({
        x,
        y,
        vx: Math.cos(ang) * spd,
        vy: Math.sin(ang) * spd - 45,
        gravity: 190,
        drag: 0.95,
        size: 2.2 + Math.random() * 3.4,
        life: 0.55 + Math.random() * 0.5,
        age: 0,
        alpha: 1,
        color: palette[i % palette.length],
        shrink: true,
        trail: i % 2 === 0,
        curl: (Math.random() - 0.5) * 90,
        curlFreq: 5 + Math.random() * 4,
        phase: Math.random() * Math.PI * 2,
      });
    }
    this.spawnParticles(list);
  }

  triggerDeckEmpty() {
    if (!this.fxLayer) return;
    const banner = document.createElement('div');
    banner.className = 'deck-empty-banner';
    banner.innerHTML = '<strong>FINAL STRETCH</strong><span>Draw pile empty · Min 1 card / turn</span>';
    this.fxLayer.appendChild(banner);
    window.setTimeout(() => banner.remove(), 2400);

    // Rising atmospheric crimson/amber embers across lower screen
    const list = [];
    for (let i = 0; i < 28; i += 1) {
      list.push({
        x: Math.random() * this.width,
        y: this.height * (0.65 + Math.random() * 0.35),
        vx: (Math.random() - 0.5) * 35,
        vy: -(80 + Math.random() * 140),
        gravity: -25,
        drag: 0.985,
        size: 2 + Math.random() * 3.2,
        life: 1.1 + Math.random() * 0.7,
        age: 0,
        alpha: 0.85,
        color: i % 2 === 0 ? '240, 88, 36' : '255, 196, 92',
        shrink: true,
        fadeIn: true,
        curl: 40,
        curlFreq: 3.2,
        phase: Math.random() * Math.PI * 2,
      });
    }
    this.spawnParticles(list);
  }

  triggerVictory() {
    if (prefersReducedMotion()) return;
    const palette = [
      '255, 224, 102',
      '255, 150, 48',
      '240, 74, 52',
      '120, 240, 155',
      '255, 248, 220',
    ];
    const burst = (originX, originY, count) => {
      const list = [];
      for (let i = 0; i < count; i += 1) {
        const ang = -Math.PI * 0.85 + Math.random() * Math.PI * 0.7;
        const spd = 220 + Math.random() * 340;
        list.push({
          x: originX,
          y: originY,
          vx: Math.cos(ang) * spd,
          vy: Math.sin(ang) * spd,
          gravity: 280,
          drag: 0.975,
          size: 3 + Math.random() * 3.5,
          life: 1.4 + Math.random() * 0.9,
          age: 0,
          alpha: 0.98,
          color: palette[i % palette.length],
          shrink: true,
          trail: i % 2 === 0,
          curl: 55,
          curlFreq: 4,
          phase: Math.random() * Math.PI * 2,
        });
      }
      this.spawnParticles(list);
    };

    burst(this.width * 0.25, this.height * 0.85, 42);
    burst(this.width * 0.75, this.height * 0.85, 42);
    window.setTimeout(() => burst(this.width * 0.5, this.height * 0.75, 46), 340);
  }

  triggerExcellent() {
    const list = [];
    for (let i = 0; i < 32; i += 1) {
      list.push({
        x: Math.random() * this.width,
        y: this.height * (0.7 + Math.random() * 0.3),
        vx: (Math.random() - 0.5) * 40,
        vy: -(70 + Math.random() * 120),
        gravity: -10,
        drag: 0.99,
        size: 2.2 + Math.random() * 2.8,
        life: 1.3 + Math.random() * 0.8,
        age: 0,
        alpha: 0.8,
        color: i % 3 === 0 ? '255, 240, 180' : '255, 198, 84',
        shrink: true,
        fadeIn: true,
        curl: 35,
        curlFreq: 2.8,
        phase: Math.random() * Math.PI * 2,
      });
    }
    this.spawnParticles(list);
  }
}

export const vfxManager = new VFXManager();
