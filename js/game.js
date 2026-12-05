import { TILE_SIZE, TERRAIN, CLUBS, GRAVITY, getHoleDims } from './config.js';
import { buildTerrainCache, renderHoleScene } from './renderer.js';
import { getActiveGolfer } from './golfer.js';

const SWEET_CENTER = 0.22;
const SWEET_RADIUS = 0.085; // Generous ~17% Perfect window
const GOOD_RADIUS = 0.17;   // Forgiving ~34% Good/Perfect window

export class GolfGame {
  constructor(canvas, onHoleComplete) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d');
    this.ctx.imageSmoothingEnabled = false;
    this.onHoleComplete = onHoleComplete;

    this.dialCanvas = document.getElementById('swing-dial-canvas');
    this.dialCtx = this.dialCanvas ? this.dialCanvas.getContext('2d') : null;

    this.hole = null;
    this.terrainCache = null;
    this.holeDims = { cols: 32, rows: 20, width: 1024, height: 640 };

    this.ball = { x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0, safeX: 0, safeY: 0 };
    this.ballTrail = [];
    this.particles = [];
    this.strokes = 0;
    this.sunk = false;

    this.clubIndex = 0;
    this.aimAngle = 0;
    this.windX = 0;
    this.windY = 0;

    // Swing state: 'aiming' | 'power' | 'accuracy' | 'swinging' | 'flight'
    this.swingState = 'aiming';
    this.meterPos = 0; // 0..1
    this.meterDir = 1;
    this.lockedPower = 0.85;
    this.lockedAccuracy = 0;
    this.swingAnimTimer = 0;
    this.swingPhase = 0;
    this.followThroughTimer = 0;
    this.lastShotBadge = 'Ready on tee';

    // Camera
    this.camX = 0;
    this.camY = 0;
    this.camMode = 'follow'; // 'follow' | 'pin'
    this.draggingAim = false;
    this.panDragging = false;
    this.panStart = { x: 0, y: 0, camX: 0, camY: 0 };

    this.animId = null;
    this.keys = new Set();

    this.bindInput();
    this.buildClubBagUI();
  }

  get currentClub() {
    return CLUBS[this.clubIndex] || CLUBS[0];
  }

  loadHole(holeRecord) {
    this.hole = holeRecord;
    this.holeDims = getHoleDims(holeRecord.canvas_data);
    this.terrainCache = buildTerrainCache(holeRecord.canvas_data);

    const tee = holeRecord.canvas_data?.tee || { x: 5, y: 10 };
    const cup = holeRecord.canvas_data?.cup || { x: 25, y: 10 };
    this.ball = {
      x: tee.x * TILE_SIZE + 16,
      y: tee.y * TILE_SIZE + 16,
      z: 0,
      vx: 0,
      vy: 0,
      vz: 0,
      safeX: tee.x * TILE_SIZE + 16,
      safeY: tee.y * TILE_SIZE + 16
    };
    this.ballTrail = [];
    this.particles = [];
    this.strokes = 0;
    this.sunk = false;
    this.swingState = 'aiming';
    this.meterPos = 0;
    this.swingPhase = 0;
    this.followThroughTimer = 0;
    this.camMode = 'follow';
    this.lastShotBadge = 'Line up your shot';

    const windAngle = Math.random() * Math.PI * 2;
    const windStrength = 0.008 + Math.random() * 0.018;
    this.windX = Math.cos(windAngle) * windStrength;
    this.windY = Math.sin(windAngle) * windStrength;
    this.updateWindHUD();

    this.aimAngle = Math.atan2(cup.y * TILE_SIZE + 16 - this.ball.y, cup.x * TILE_SIZE + 16 - this.ball.x);
    this.autoSelectClub();
    this.snapCameraToBall();
    this.updateTelemetryHUD();
    this.updateSwingHUD();

    cancelAnimationFrame(this.animId);
    this.loop(performance.now());
  }

  stop() {
    cancelAnimationFrame(this.animId);
  }

  isBallMoving() {
    return this.ball.z > 0.2 || Math.hypot(this.ball.vx, this.ball.vy) > 0.08 || Math.abs(this.ball.vz) > 0.1;
  }

  getCurrentTileId() {
    const col = Math.max(0, Math.min(this.holeDims.cols - 1, Math.floor(this.ball.x / TILE_SIZE)));
    const row = Math.max(0, Math.min(this.holeDims.rows - 1, Math.floor(this.ball.y / TILE_SIZE)));
    return this.hole?.canvas_data?.grid?.[row]?.[col] ?? 2;
  }

  getDistanceToPinYards() {
    if (!this.hole) return 0;
    const cup = this.hole.canvas_data?.cup || { x: 25, y: 10 };
    const px = Math.hypot(cup.x * TILE_SIZE + 16 - this.ball.x, cup.y * TILE_SIZE + 16 - this.ball.y);
    return Math.max(1, Math.round((px / TILE_SIZE) * 8));
  }

  autoSelectClub() {
    if (!this.hole) return;
    const cup = this.hole.canvas_data?.cup || { x: 25, y: 10 };
    const distPx = Math.hypot(cup.x * TILE_SIZE + 16 - this.ball.x, cup.y * TILE_SIZE + 16 - this.ball.y);
    const tileId = this.getCurrentTileId();

    let targetId = 'driver';
    if (tileId === 4 || distPx < 85) {
      targetId = 'putter';
    } else if (tileId === 1) {
      targetId = distPx < 130 ? 'lw' : 'sw';
    } else if (distPx < 155) {
      targetId = 'lw';
    } else if (distPx < 200) {
      targetId = 'sw';
    } else if (distPx < 245) {
      targetId = 'gw';
    } else if (distPx < 290) {
      targetId = 'pw';
    } else if (distPx < 335) {
      targetId = 'iron9';
    } else if (distPx < 380) {
      targetId = 'iron8';
    } else if (distPx < 430) {
      targetId = 'iron7';
    } else if (distPx < 480) {
      targetId = 'iron6';
    } else if (distPx < 530) {
      targetId = 'iron5';
    } else if (distPx < 580) {
      targetId = 'iron4';
    } else if (distPx < 635) {
      targetId = 'iron3';
    } else if (distPx < 700) {
      targetId = 'wood5';
    } else if (distPx < 790) {
      targetId = 'wood3';
    } else {
      targetId = 'driver';
    }

    const idx = CLUBS.findIndex((c) => c.id === targetId);
    this.selectClub(idx >= 0 ? idx : 0);
  }

  getClubHeadSvg(category, active) {
    const stroke = active ? '#0f172a' : '#e2e8f0';
    if (category === 'wood') {
      return `<svg viewBox="0 0 28 20" class="w-6 h-4 shrink-0"><path d="M4 15 L10 5 Q19 2 24 8 Q25 14 18 16 Z" fill="${active ? '#f59e0b' : '#475569'}" stroke="${stroke}" stroke-width="1.5"/></svg>`;
    }
    if (category === 'wedge') {
      return `<svg viewBox="0 0 28 20" class="w-6 h-4 shrink-0"><path d="M5 5 L9 15 L23 15 Q25 9 19 6 L12 10 Z" fill="${active ? '#fde047' : '#64748b'}" stroke="${stroke}" stroke-width="1.5"/></svg>`;
    }
    if (category === 'putter') {
      return `<svg viewBox="0 0 28 20" class="w-6 h-4 shrink-0"><rect x="6" y="10" width="17" height="5" rx="1.5" fill="${active ? '#38bdf8' : '#64748b'}" stroke="${stroke}" stroke-width="1.5"/><line x1="9" y1="3" x2="9" y2="11" stroke="${stroke}" stroke-width="2"/></svg>`;
    }
    return `<svg viewBox="0 0 28 20" class="w-6 h-4 shrink-0"><path d="M6 4 L9 15 L23 15 L21 8 L11 11 Z" fill="${active ? '#cbd5e1' : '#475569'}" stroke="${stroke}" stroke-width="1.5"/></svg>`;
  }

  getBagCollarClubSvg(club, active) {
    const fill = active
      ? '#fbbf24'
      : club.category === 'wood'
        ? '#dc2626'
        : club.category === 'wedge'
          ? '#34d399'
          : club.category === 'putter'
            ? '#38bdf8'
            : '#cbd5e1';
    const stroke = active ? '#fffbeb' : '#0f172a';
    const shaftColor = active ? '#fde68a' : '#94a3b8';

    if (club.category === 'wood') {
      const headScale = club.id === 'driver' ? 'scale(1.12)' : 'scale(0.95)';
      return `
        <svg viewBox="0 0 18 36" class="w-4 h-9 overflow-visible" style="transform:${headScale};transform-origin:bottom center;">
          <line x1="6" y1="36" x2="6" y2="12" stroke="${shaftColor}" stroke-width="1.6"/>
          <path d="M5 13 L5 7 Q12 2 16 7 Q17 13 11 14 Z" fill="${fill}" stroke="${stroke}" stroke-width="1.2"/>
          <path d="M8 6 Q13 5 14 8" fill="none" stroke="rgba(255,255,255,0.45)" stroke-width="1"/>
        </svg>`;
    }
    if (club.category === 'wedge') {
      return `
        <svg viewBox="0 0 18 36" class="w-4 h-8 overflow-visible">
          <line x1="6" y1="36" x2="6" y2="15" stroke="${shaftColor}" stroke-width="1.5"/>
          <path d="M5 16 L8 7 Q14 6 16 11 L15 16 Z" fill="${fill}" stroke="${stroke}" stroke-width="1.2"/>
          <line x1="9" y1="11" x2="14" y2="11" stroke="${stroke}" stroke-width="0.9"/>
          <line x1="9" y1="13.5" x2="14" y2="13.5" stroke="${stroke}" stroke-width="0.9"/>
        </svg>`;
    }
    if (club.category === 'putter') {
      return `
        <svg viewBox="0 0 18 36" class="w-4 h-8 overflow-visible">
          <line x1="6" y1="36" x2="6" y2="13" stroke="${shaftColor}" stroke-width="1.5"/>
          <rect x="4" y="10" width="12" height="4.5" rx="1" fill="${fill}" stroke="${stroke}" stroke-width="1.2"/>
          <line x1="10" y1="10" x2="10" y2="14.5" stroke="${stroke}" stroke-width="1"/>
        </svg>`;
    }
    // Iron blade angled cleanly
    return `
      <svg viewBox="0 0 18 36" class="w-4 h-8 overflow-visible">
        <line x1="6" y1="36" x2="6" y2="15" stroke="${shaftColor}" stroke-width="1.5"/>
        <path d="M5 16 L7 8 L16 10 L15 16 Z" fill="${fill}" stroke="${stroke}" stroke-width="1.2"/>
      </svg>`;
  }

  buildClubBagUI() {
    const rack = document.getElementById('golf-bag-rack');
    const collar = document.getElementById('golf-bag-collar');
    if (!rack) return;

    rack.innerHTML = '';
    if (collar) collar.innerHTML = '';

    CLUBS.forEach((club, idx) => {
      // Top bag collar protruding realistic club heads on shafts
      if (collar) {
        const peg = document.createElement('button');
        peg.type = 'button';
        peg.className = 'bag-collar-peg transition-all duration-200 flex items-end justify-center cursor-pointer';
        peg.title = `${club.name} (${club.loftDeg})`;
        peg.innerHTML = this.getBagCollarClubSvg(club, false);
        peg.onclick = () => {
          if (this.swingState === 'aiming') this.selectClub(idx);
        };
        collar.appendChild(peg);
      }

      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'club-slot group px-1.5 py-2 rounded-lg border flex flex-col items-center justify-center gap-0.5 transition-all duration-200';
      btn.title = `${club.name} (${club.loftDeg}): ${club.desc}`;
      btn.innerHTML = `
        <span class="club-head-icon">${this.getClubHeadSvg(club.category, false)}</span>
        <span class="font-bold text-xs tracking-wide leading-none">${club.short}</span>
        <span class="text-[9px] font-mono opacity-75 leading-none">${club.loftDeg}</span>
      `;
      btn.onclick = () => {
        if (this.swingState === 'aiming') this.selectClub(idx);
      };
      rack.appendChild(btn);
    });

    this.selectClub(0);
  }

  selectClub(idx) {
    this.clubIndex = Math.max(0, Math.min(CLUBS.length - 1, idx));
    const club = this.currentClub;

    document.querySelectorAll('.club-slot').forEach((btn, i) => {
      const active = i === this.clubIndex;
      btn.classList.toggle('active-club', active);
      btn.classList.toggle('bg-amber-400', active);
      btn.classList.toggle('text-slate-950', active);
      btn.classList.toggle('border-amber-200', active);
      btn.classList.toggle('bg-slate-900/75', !active);
      btn.classList.toggle('text-slate-200', !active);
      btn.classList.toggle('border-slate-700/80', !active);
      btn.classList.toggle('hover:bg-slate-800', !active);
      const iconWrap = btn.querySelector('.club-head-icon');
      if (iconWrap) iconWrap.innerHTML = this.getClubHeadSvg(CLUBS[i].category, active);
    });

    document.querySelectorAll('.bag-collar-peg').forEach((peg, i) => {
      const active = i === this.clubIndex;
      peg.classList.toggle('-translate-y-2', active);
      peg.classList.toggle('scale-110', active);
      peg.innerHTML = this.getBagCollarClubSvg(CLUBS[i], active);
    });

    const nameEl = document.getElementById('bag-club-name');
    const loftEl = document.getElementById('bag-club-loft');
    const descEl = document.getElementById('hud-club-desc');
    const rangeBar = document.getElementById('bag-stat-range');
    const loftBar = document.getElementById('bag-stat-loft');

    if (nameEl) nameEl.textContent = club.name;
    if (loftEl) loftEl.textContent = club.loftDeg;
    if (descEl) descEl.textContent = club.desc;
    if (rangeBar) rangeBar.style.width = `${Math.round((club.maxSpeed / 10.6) * 100)}%`;
    if (loftBar) loftBar.style.width = `${Math.round((club.loftVz / 6.7) * 100)}%`;
  }

  updateWindHUD() {
    const mph = Math.round(Math.hypot(this.windX, this.windY) * 550);
    const deg = Math.round((Math.atan2(this.windY, this.windX) * 180) / Math.PI);
    const arrows = ['→', '↘', '↓', '↙', '←', '↖', '↑', '↗'];
    const arrow = arrows[((Math.round(deg / 45) % 8) + 8) % 8];
    const text = `${arrow} ${mph} mph`;
    const topEl = document.getElementById('play-wind');
    const dialEl = document.getElementById('dial-wind-label');
    if (topEl) topEl.textContent = `Wind ${text}`;
    if (dialEl) dialEl.textContent = text;
  }

  updateTelemetryHUD() {
    const lieEl = document.getElementById('dial-lie-label');
    const distEl = document.getElementById('dial-dist-label');
    const resultEl = document.getElementById('dial-last-shot');

    if (lieEl) {
      const tileId = this.getCurrentTileId();
      const tName = TERRAIN[tileId]?.name || 'Rough';
      lieEl.textContent = tileId === 1 ? 'Sand (Use SW/LW)' : tileId === 2 ? 'Rough (78%)' : tName;
    }
    if (distEl) {
      distEl.textContent = `${this.getDistanceToPinYards()} yds`;
    }
    if (resultEl) {
      resultEl.textContent = this.lastShotBadge;
    }
  }

  updateSwingHUD() {
    const btn = document.getElementById('btn-swing-action');
    const label = document.getElementById('swing-state-label');

    if (!btn || !label) return;
    if (this.swingState === 'aiming') {
      btn.textContent = 'SWING! (Space)';
      btn.disabled = false;
      label.textContent = 'Aim on green or ←/→, then hit SWING';
    } else if (this.swingState === 'power') {
      btn.textContent = 'SET POWER!';
      btn.disabled = false;
      label.textContent = 'Click or Space to lock shot power!';
    } else if (this.swingState === 'accuracy') {
      btn.textContent = 'HIT SWEET SPOT!';
      btn.disabled = false;
      label.textContent = 'Click or Space in the GREEN arc!';
    } else {
      btn.textContent = 'IN FLIGHT...';
      btn.disabled = true;
    }
    this.updateTelemetryHUD();
  }

  triggerSwingAction() {
    if (!this.hole || this.sunk) return;
    if (this.swingState === 'aiming') {
      this.swingState = 'power';
      this.meterPos = 0;
      this.meterDir = 1;
      this.camMode = 'follow';
      this.updateSwingHUD();
    } else if (this.swingState === 'power') {
      this.lockedPower = Math.max(0.18, this.meterPos);
      this.swingState = 'accuracy';
      this.meterDir = -1;
      this.updateSwingHUD();
    } else if (this.swingState === 'accuracy') {
      this.lockedAccuracy = this.meterPos - SWEET_CENTER;
      this.swingState = 'swinging';
      this.swingAnimTimer = 14;
      this.swingPhase = -1;
      this.updateSwingHUD();
    }
  }

  cancelSwing() {
    if (this.swingState === 'power' || this.swingState === 'accuracy') {
      this.swingState = 'aiming';
      this.meterPos = 0;
      this.swingPhase = 0;
      this.updateSwingHUD();
    }
  }

  launchShot() {
    const club = this.currentClub;
    const tileId = this.getCurrentTileId();
    let liePenalty = TERRAIN[tileId]?.penalty ?? 1.0;
    if (club.sandSave && (tileId === 1 || tileId === 2)) {
      liePenalty = 0.94;
    }

    const absErr = Math.abs(this.lockedAccuracy);
    let angleDrift = 0;
    let strikeBonus = 1.0;

    if (absErr <= SWEET_RADIUS) {
      strikeBonus = 1.04;
      this.lastShotBadge = '★ PERFECT STRIKE!';
    } else if (absErr <= GOOD_RADIUS) {
      angleDrift = this.lockedAccuracy * 0.25;
      this.lastShotBadge = 'GOOD SHOT';
    } else {
      angleDrift = this.lockedAccuracy * 0.55;
      strikeBonus = 0.92;
      this.lastShotBadge = this.lockedAccuracy < 0 ? 'SLIGHT HOOK' : 'SLIGHT SLICE';
    }

    const launchAngle = this.aimAngle + angleDrift;
    const speed = club.maxSpeed * this.lockedPower * liePenalty * strikeBonus;
    const vz = club.loftVz * (0.45 + 0.55 * this.lockedPower) * (tileId === 1 && !club.sandSave ? 0.85 : 1);

    this.ball.safeX = this.ball.x;
    this.ball.safeY = this.ball.y;
    this.ball.vx = Math.cos(launchAngle) * speed;
    this.ball.vy = Math.sin(launchAngle) * speed;
    this.ball.vz = vz;
    this.ballTrail = [];
    this.followThroughTimer = 16;

    const divotColor = tileId === 1 ? '#ebd296' : '#56b347';
    this.spawnParticles(this.ball.x, this.ball.y, 0, divotColor, 8, 1.8);

    this.strokes++;
    document.getElementById('play-strokes').textContent = this.strokes;
    this.swingState = 'flight';
    this.updateSwingHUD();
  }

  spawnParticles(x, y, z, color, count, speedScale = 2) {
    for (let i = 0; i < count; i++) {
      const a = Math.random() * Math.PI * 2;
      const s = (0.4 + Math.random() * 0.9) * speedScale;
      this.particles.push({
        x,
        y,
        z,
        vx: Math.cos(a) * s,
        vy: Math.sin(a) * s,
        vz: 1 + Math.random() * 2.2,
        color,
        size: 3 + Math.floor(Math.random() * 3),
        life: 18 + Math.floor(Math.random() * 14),
        maxLife: 32
      });
    }
  }

  getCanvasPos(e) {
    const rect = this.canvas.getBoundingClientRect();
    return {
      x: ((e.clientX - rect.left) / rect.width) * this.canvas.width,
      y: ((e.clientY - rect.top) / rect.height) * this.canvas.height
    };
  }

  bindInput() {
    const swingBtn = document.getElementById('btn-swing-action');
    if (swingBtn) swingBtn.onclick = () => this.triggerSwingAction();

    if (this.dialCanvas) {
      this.dialCanvas.onclick = () => this.triggerSwingAction();
    }

    const camBtn = document.getElementById('btn-toggle-cam');
    if (camBtn) {
      camBtn.onclick = () => {
        this.camMode = this.camMode === 'follow' ? 'pin' : 'follow';
        camBtn.textContent = this.camMode === 'pin' ? '🎯 View Ball' : '🔭 View Pin';
      };
    }

    this.canvas.addEventListener('contextmenu', (e) => e.preventDefault());

    this.canvas.addEventListener('pointerdown', (e) => {
      if (!this.hole || this.sunk) return;
      const pos = this.getCanvasPos(e);

      if (e.button === 2) {
        this.panDragging = true;
        this.panStart = { x: pos.x, y: pos.y, camX: this.camX, camY: this.camY };
        return;
      }

      if (this.swingState === 'power' || this.swingState === 'accuracy') {
        this.triggerSwingAction();
        return;
      }

      if (this.swingState === 'aiming') {
        this.draggingAim = true;
        this.aimTowardScreenPos(pos.x, pos.y);
      }
    });

    window.addEventListener('pointermove', (e) => {
      if (this.panDragging) {
        const pos = this.getCanvasPos(e);
        this.camX = this.panStart.camX - (pos.x - this.panStart.x);
        this.camY = this.panStart.camY - (pos.y - this.panStart.y);
        this.clampCamera();
        return;
      }
      if (!this.draggingAim || this.swingState !== 'aiming') return;
      const pos = this.getCanvasPos(e);
      this.aimTowardScreenPos(pos.x, pos.y);
    });

    window.addEventListener('pointerup', () => {
      this.draggingAim = false;
      this.panDragging = false;
    });

    window.addEventListener('keydown', (e) => {
      if (document.getElementById('view-play')?.classList.contains('hidden')) return;
      if (e.target.tagName === 'INPUT' || e.target.tagName === 'SELECT') return;

      this.keys.add(e.key);
      if (e.code === 'Space') {
        e.preventDefault();
        this.triggerSwingAction();
      } else if (e.key === 'Escape') {
        this.cancelSwing();
      } else if (e.key === 'q' || e.key === 'Q' || e.key === 'ArrowUp') {
        if (this.swingState === 'aiming') {
          e.preventDefault();
          this.selectClub(this.clubIndex - 1);
        }
      } else if (e.key === 'e' || e.key === 'E' || e.key === 'ArrowDown') {
        if (this.swingState === 'aiming') {
          e.preventDefault();
          this.selectClub(this.clubIndex + 1);
        }
      }
    });

    window.addEventListener('keyup', (e) => {
      this.keys.delete(e.key);
    });
  }

  aimTowardScreenPos(sx, sy) {
    const worldX = sx + this.camX;
    const worldY = sy + this.camY;
    const dx = worldX - this.ball.x;
    const dy = worldY - this.ball.y;
    if (Math.hypot(dx, dy) > 4) {
      this.aimAngle = Math.atan2(dy, dx);
    }
  }

  clampCamera() {
    const viewW = this.canvas.width;
    const viewH = this.canvas.height;
    if (this.holeDims.width <= viewW) {
      this.camX = -(viewW - this.holeDims.width) / 2;
    } else {
      this.camX = Math.max(0, Math.min(this.holeDims.width - viewW, this.camX));
    }
    if (this.holeDims.height <= viewH) {
      this.camY = -(viewH - this.holeDims.height) / 2;
    } else {
      this.camY = Math.max(0, Math.min(this.holeDims.height - viewH, this.camY));
    }
  }

  snapCameraToBall() {
    this.camX = this.ball.x - this.canvas.width / 2;
    this.camY = this.ball.y - this.canvas.height / 2;
    this.clampCamera();
  }

  updateCamera() {
    if (this.panDragging) return;
    const cup = this.hole?.canvas_data?.cup || { x: 25, y: 10 };
    const targetX = this.camMode === 'pin' ? cup.x * TILE_SIZE + 16 : this.ball.x;
    const targetY = this.camMode === 'pin' ? cup.y * TILE_SIZE + 16 : this.ball.y;

    this.camX += (targetX - this.canvas.width / 2 - this.camX) * 0.1;
    this.camY += (targetY - this.canvas.height / 2 - this.camY) * 0.1;
    this.clampCamera();
  }

  computeAimPreview() {
    if (this.swingState !== 'aiming' && this.swingState !== 'power' && this.swingState !== 'accuracy') {
      return null;
    }
    const club = this.currentClub;
    const tileId = this.getCurrentTileId();
    let liePenalty = TERRAIN[tileId]?.penalty ?? 1.0;
    if (club.sandSave && (tileId === 1 || tileId === 2)) liePenalty = 0.94;

    const previewPower = this.swingState === 'aiming' ? 0.85 : this.lockedPower;
    let vx = Math.cos(this.aimAngle) * club.maxSpeed * previewPower * liePenalty;
    let vy = Math.sin(this.aimAngle) * club.maxSpeed * previewPower * liePenalty;
    let vz = club.loftVz * (0.45 + 0.55 * previewPower);
    let x = this.ball.x;
    let y = this.ball.y;
    let z = 0;

    const points = [];
    const shadowPoints = [{ x, y }];

    if (vz > 0) {
      for (let step = 0; step < 90; step++) {
        x += vx;
        y += vy;
        z += vz;
        vz -= GRAVITY;
        vx = (vx + this.windX * club.windFactor * 0.3) * 0.996;
        vy = (vy + this.windY * club.windFactor * 0.3) * 0.996;
        if (step % 3 === 0) {
          points.push({ x, y, z: Math.max(0, z) });
          shadowPoints.push({ x, y });
        }
        if (z <= 0) break;
      }
    } else {
      for (let step = 0; step < 36; step++) {
        x += vx;
        y += vy;
        vx *= 0.96;
        vy *= 0.96;
        if (step % 3 === 0) {
          points.push({ x, y, z: 0 });
          shadowPoints.push({ x, y });
        }
      }
    }

    return {
      angle: this.aimAngle,
      points,
      shadowPoints,
      landing: { x, y }
    };
  }

  update() {
    for (let i = this.particles.length - 1; i >= 0; i--) {
      const p = this.particles[i];
      p.x += p.vx;
      p.y += p.vy;
      p.z = Math.max(0, p.z + p.vz);
      p.vz -= 0.14;
      p.life--;
      if (p.life <= 0) this.particles.splice(i, 1);
    }

    if (this.followThroughTimer > 0) this.followThroughTimer--;

    if (this.sunk) {
      this.updateCamera();
      return;
    }

    if (this.swingState === 'aiming') {
      if (this.keys.has('ArrowLeft') || this.keys.has('a') || this.keys.has('A')) this.aimAngle -= 0.035;
      if (this.keys.has('ArrowRight') || this.keys.has('d') || this.keys.has('D')) this.aimAngle += 0.035;
    }

    // Easier, smooth dial sweep speeds
    if (this.swingState === 'power') {
      this.meterPos += 0.0115 * this.meterDir;
      if (this.meterPos >= 1) {
        this.meterPos = 1;
        this.meterDir = -1;
      } else if (this.meterPos <= 0) {
        this.meterPos = 0;
        this.meterDir = 1;
      }
    } else if (this.swingState === 'accuracy') {
      this.meterPos += 0.012 * this.meterDir;
      if (this.meterPos <= 0) {
        this.meterPos = 0;
        this.meterDir = 1;
      } else if (this.meterPos >= 1) {
        this.meterPos = 1;
        this.meterDir = -1;
      }
    } else if (this.swingState === 'swinging') {
      this.swingAnimTimer--;
      const progress = 1 - this.swingAnimTimer / 14;
      this.swingPhase = progress < 0.4 ? -1 : (progress - 0.4) * 3.2 - 1;
      if (this.swingAnimTimer <= 0) {
        this.swingPhase = 1;
        this.launchShot();
      }
      this.updateCamera();
      return;
    }

    if (this.swingState !== 'flight') {
      this.updateCamera();
      return;
    }

    const wasAirborne = this.ball.z > 0.2;
    this.ball.x += this.ball.vx;
    this.ball.y += this.ball.vy;

    if (this.ball.z > 0 || this.ball.vz > 0) {
      this.ball.z += this.ball.vz;
      this.ball.vz -= GRAVITY;
      const wf = this.currentClub.windFactor * 0.3;
      this.ball.vx = (this.ball.vx + this.windX * wf) * 0.996;
      this.ball.vy = (this.ball.vy + this.windY * wf) * 0.996;

      if (Math.random() < 0.55) {
        this.ballTrail.push({ x: this.ball.x, y: this.ball.y, z: this.ball.z });
        if (this.ballTrail.length > 26) this.ballTrail.shift();
      }
    }

    if (this.ball.x < 8) {
      this.ball.x = 8;
      this.ball.vx *= -0.65;
    } else if (this.ball.x > this.holeDims.width - 8) {
      this.ball.x = this.holeDims.width - 8;
      this.ball.vx *= -0.65;
    }
    if (this.ball.y < 8) {
      this.ball.y = 8;
      this.ball.vy *= -0.65;
    } else if (this.ball.y > this.holeDims.height - 8) {
      this.ball.y = this.holeDims.height - 8;
      this.ball.vy *= -0.65;
    }

    for (const obj of this.hole.canvas_data.objects || []) {
      const maxClearZ = obj.type === 'palm' ? 44 : 18;
      if (this.ball.z > maxClearZ) continue;
      const ox = obj.x * TILE_SIZE + 16;
      const oy = obj.y * TILE_SIZE + 16;
      const dist = Math.hypot(this.ball.x - ox, this.ball.y - oy);
      if (dist < 15) {
        const nx = dist > 0 ? (this.ball.x - ox) / dist : 1;
        const ny = dist > 0 ? (this.ball.y - oy) / dist : 0;
        const dot = this.ball.vx * nx + this.ball.vy * ny;
        this.ball.vx = (this.ball.vx - 2 * dot * nx) * 0.65;
        this.ball.vy = (this.ball.vy - 2 * dot * ny) * 0.65;
        this.ball.x = ox + nx * 16;
        this.ball.y = oy + ny * 16;
        this.spawnParticles(this.ball.x, this.ball.y, this.ball.z, obj.type === 'rock' ? '#cbd5e1' : '#4ade80', 5, 1.5);
      }
    }

    const tileId = this.getCurrentTileId();
    const terrainInfo = TERRAIN[tileId] || TERRAIN[2];

    if (this.ball.z <= 0) {
      if (wasAirborne && this.ball.vz < -0.9) {
        if (tileId === 0) {
          this.handleWaterHazard();
          return;
        }
        const bounceCoeff = Math.min(0.65, (this.currentClub.bounce + terrainInfo.bounce) * 0.5);
        this.ball.z = 0;
        this.ball.vz = -this.ball.vz * bounceCoeff;
        this.ball.vx *= tileId === 1 ? 0.52 : 0.85;
        this.ball.vy *= tileId === 1 ? 0.52 : 0.85;
        this.spawnParticles(this.ball.x, this.ball.y, 2, tileId === 1 ? '#ebd296' : '#86efac', 6, 1.4);
      } else {
        this.ball.z = 0;
        this.ball.vz = 0;
      }
    }

    if (this.ball.z <= 6) {
      const cup = this.hole.canvas_data.cup || { x: 25, y: 10 };
      const cupX = cup.x * TILE_SIZE + 16;
      const cupY = cup.y * TILE_SIZE + 16;
      const cupDist = Math.hypot(this.ball.x - cupX, this.ball.y - cupY);
      const speed = Math.hypot(this.ball.vx, this.ball.vy);
      if (cupDist < 10 && speed < 5.8) {
        this.sunk = true;
        this.ball.x = cupX;
        this.ball.y = cupY;
        this.ball.z = 0;
        this.ball.vx = 0;
        this.ball.vy = 0;
        this.ball.vz = 0;
        this.spawnParticles(cupX, cupY, 8, '#fde047', 16, 2.5);
        this.spawnParticles(cupX, cupY, 8, '#38bdf8', 12, 2.2);
        this.onHoleComplete(this.strokes, this.hole.par);
        return;
      }

      if (this.ball.z === 0) {
        if (tileId === 0 && speed < 2.2) {
          this.handleWaterHazard();
          return;
        }
        this.ball.vx *= terrainInfo.friction;
        this.ball.vy *= terrainInfo.friction;
      }
    }

    if (!this.isBallMoving()) {
      this.ball.vx = 0;
      this.ball.vy = 0;
      this.ball.vz = 0;
      this.ball.z = 0;
      this.ballTrail = [];
      this.swingPhase = 0;
      this.followThroughTimer = 0;

      if (this.getCurrentTileId() === 0) {
        this.handleWaterHazard();
        return;
      }

      const cup = this.hole.canvas_data.cup || { x: 25, y: 10 };
      this.aimAngle = Math.atan2(cup.y * TILE_SIZE + 16 - this.ball.y, cup.x * TILE_SIZE + 16 - this.ball.x);
      this.swingState = 'aiming';
      this.meterPos = 0;
      this.autoSelectClub();
      this.updateSwingHUD();
    }

    this.updateCamera();
  }

  handleWaterHazard() {
    this.spawnParticles(this.ball.x, this.ball.y, 2, '#e0f2fe', 14, 2.4);
    this.spawnParticles(this.ball.x, this.ball.y, 2, '#38bdf8', 10, 1.8);
    this.strokes++;
    document.getElementById('play-strokes').textContent = this.strokes;
    this.ball.x = this.ball.safeX;
    this.ball.y = this.ball.safeY;
    this.ball.z = 0;
    this.ball.vx = 0;
    this.ball.vy = 0;
    this.ball.vz = 0;
    this.ballTrail = [];
    this.swingPhase = 0;
    this.followThroughTimer = 0;
    this.swingState = 'aiming';
    this.meterPos = 0;
    this.lastShotBadge = '💦 Water Hazard (+1)';
    this.autoSelectClub();
    this.updateSwingHUD();
  }

  drawSwingDial() {
    const ctx = this.dialCtx;
    if (!ctx) return;

    const w = this.dialCanvas.width;
    const h = this.dialCanvas.height;
    const cx = w / 2;
    const cy = h / 2 + 4;
    const r = 74;

    const startAngle = Math.PI * 0.75; // 135 deg (bottom-left)
    const sweepSpan = Math.PI * 1.5;   // 270 deg clockwise to bottom-right
    const valToAngle = (v) => startAngle + v * sweepSpan;

    ctx.clearRect(0, 0, w, h);

    // Outer metallic dial housing
    const bezelGrad = ctx.createRadialGradient(cx, cy, r - 20, cx, cy, r + 16);
    bezelGrad.addColorStop(0, '#0f172a');
    bezelGrad.addColorStop(0.82, '#1e293b');
    bezelGrad.addColorStop(1, '#334155');
    ctx.fillStyle = bezelGrad;
    ctx.beginPath();
    ctx.arc(cx, cy, r + 15, 0, Math.PI * 2);
    ctx.fill();

    ctx.strokeStyle = '#475569';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(cx, cy, r + 14, 0, Math.PI * 2);
    ctx.stroke();

    // Background track arc
    ctx.lineCap = 'round';
    ctx.strokeStyle = '#090d16';
    ctx.lineWidth = 16;
    ctx.beginPath();
    ctx.arc(cx, cy, r, startAngle, startAngle + sweepSpan);
    ctx.stroke();

    // Accuracy Good Zone (Amber) & Sweet Spot (Bright Emerald)
    ctx.lineCap = 'butt';
    ctx.strokeStyle = 'rgba(245, 158, 11, 0.45)';
    ctx.lineWidth = 14;
    ctx.beginPath();
    ctx.arc(cx, cy, r, valToAngle(SWEET_CENTER - GOOD_RADIUS), valToAngle(SWEET_CENTER + GOOD_RADIUS));
    ctx.stroke();

    ctx.strokeStyle = '#22c55e';
    ctx.lineWidth = 14;
    ctx.beginPath();
    ctx.arc(cx, cy, r, valToAngle(SWEET_CENTER - SWEET_RADIUS), valToAngle(SWEET_CENTER + SWEET_RADIUS));
    ctx.stroke();

    // Power Fill Arc
    const powerVal = this.swingState === 'aiming'
      ? 0
      : this.swingState === 'power'
        ? this.meterPos
        : this.lockedPower;

    if (powerVal > 0.01) {
      const pGrad = ctx.createLinearGradient(cx - r, cy + r, cx + r, cy - r);
      pGrad.addColorStop(0, '#10b981');
      pGrad.addColorStop(0.55, '#facc15');
      pGrad.addColorStop(1, '#f43f5e');
      ctx.strokeStyle = pGrad;
      ctx.lineWidth = 7;
      ctx.beginPath();
      ctx.arc(cx, cy, r - 11, startAngle, valToAngle(powerVal));
      ctx.stroke();
    }

    // Scale ticks (0%, 25%, 50%, 75%, 100%)
    for (let i = 0; i <= 8; i++) {
      const frac = i / 8;
      const a = valToAngle(frac);
      const inner = i % 2 === 0 ? r - 21 : r - 17;
      const outer = r - 12;
      ctx.strokeStyle = i % 2 === 0 ? '#cbd5e1' : '#64748b';
      ctx.lineWidth = i % 2 === 0 ? 2 : 1;
      ctx.beginPath();
      ctx.moveTo(cx + Math.cos(a) * inner, cy + Math.sin(a) * inner);
      ctx.lineTo(cx + Math.cos(a) * outer, cy + Math.sin(a) * outer);
      ctx.stroke();
    }

    // Locked Power Pin
    if (this.swingState === 'accuracy' || this.swingState === 'swinging') {
      const la = valToAngle(this.lockedPower);
      ctx.fillStyle = '#fde047';
      ctx.beginPath();
      ctx.arc(cx + Math.cos(la) * r, cy + Math.sin(la) * r, 5, 0, Math.PI * 2);
      ctx.fill();
    }

    // Moving Swing Needle
    const needleVal = this.swingState === 'aiming' ? 0 : this.meterPos;
    const na = valToAngle(needleVal);
    ctx.strokeStyle = this.swingState === 'accuracy' ? '#4ade80' : '#ffffff';
    ctx.lineWidth = 3.5;
    ctx.beginPath();
    ctx.moveTo(cx, cy);
    ctx.lineTo(cx + Math.cos(na) * (r + 4), cy + Math.sin(na) * (r + 4));
    ctx.stroke();

    // Center Hub Circle
    ctx.fillStyle = '#1e293b';
    ctx.beginPath();
    ctx.arc(cx, cy, 30, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = this.swingState === 'accuracy' ? '#22c55e' : '#f59e0b';
    ctx.lineWidth = 2.5;
    ctx.stroke();

    // Center Readout Text
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    if (this.swingState === 'aiming') {
      ctx.fillStyle = '#94a3b8';
      ctx.font = 'bold 11px Inter, sans-serif';
      ctx.fillText('READY', cx, cy - 6);
      ctx.fillStyle = '#fbbf24';
      ctx.font = 'bold 12px monospace';
      ctx.fillText(this.currentClub.short, cx, cy + 10);
    } else if (this.swingState === 'power') {
      ctx.fillStyle = '#ffffff';
      ctx.font = 'bold 17px monospace';
      ctx.fillText(`${Math.round(this.meterPos * 100)}%`, cx, cy - 3);
      ctx.fillStyle = '#fbbf24';
      ctx.font = 'bold 9px Inter, sans-serif';
      ctx.fillText('POWER', cx, cy + 13);
    } else if (this.swingState === 'accuracy') {
      const inSweet = Math.abs(this.meterPos - SWEET_CENTER) <= SWEET_RADIUS;
      ctx.fillStyle = inSweet ? '#4ade80' : '#f8fafc';
      ctx.font = 'bold 13px Inter, sans-serif';
      ctx.fillText(inSweet ? 'SWEET!' : 'HIT!', cx, cy - 3);
      ctx.fillStyle = '#94a3b8';
      ctx.font = 'bold 9px monospace';
      ctx.fillText(`PWR ${Math.round(this.lockedPower * 100)}%`, cx, cy + 12);
    } else {
      ctx.fillStyle = '#38bdf8';
      ctx.font = 'bold 11px Inter, sans-serif';
      ctx.fillText('FLIGHT', cx, cy);
    }
  }

  drawMinimap() {
    const mmW = 148;
    const mmH = Math.round((mmW / this.holeDims.width) * this.holeDims.height);
    const pad = 12;
    const x = this.canvas.width - mmW - pad;
    const y = pad;

    this.ctx.save();
    this.ctx.fillStyle = 'rgba(15, 23, 42, 0.78)';
    this.ctx.fillRect(x - 3, y - 3, mmW + 6, mmH + 6);
    if (this.terrainCache) {
      this.ctx.drawImage(this.terrainCache, x, y, mmW, mmH);
    }
    this.ctx.strokeStyle = '#94a3b8';
    this.ctx.lineWidth = 1.5;
    this.ctx.strokeRect(x, y, mmW, mmH);

    const sx = mmW / this.holeDims.width;
    const sy = mmH / this.holeDims.height;
    this.ctx.strokeStyle = 'rgba(255,255,255,0.75)';
    this.ctx.strokeRect(
      x + Math.max(0, this.camX) * sx,
      y + Math.max(0, this.camY) * sy,
      Math.min(mmW, this.canvas.width * sx),
      Math.min(mmH, this.canvas.height * sy)
    );

    const cup = this.hole.canvas_data.cup || { x: 25, y: 10 };
    this.ctx.fillStyle = '#ef4444';
    this.ctx.beginPath();
    this.ctx.arc(x + (cup.x * TILE_SIZE + 16) * sx, y + (cup.y * TILE_SIZE + 16) * sy, 3, 0, Math.PI * 2);
    this.ctx.fill();

    this.ctx.fillStyle = '#ffffff';
    this.ctx.beginPath();
    this.ctx.arc(x + this.ball.x * sx, y + this.ball.y * sy, 3, 0, Math.PI * 2);
    this.ctx.fill();
    this.ctx.restore();
  }

  draw(time) {
    this.ctx.fillStyle = '#0c738a';
    this.ctx.fillRect(0, 0, this.canvas.width, this.canvas.height);

    const aimPreview = this.computeAimPreview();
    const showGolfer = !this.sunk && (this.swingState !== 'flight' || this.followThroughTimer > 0);
    renderHoleScene(this.ctx, this.terrainCache, this.hole.canvas_data, {
      time,
      windX: this.windX,
      camX: this.camX,
      camY: this.camY,
      viewW: this.canvas.width,
      viewH: this.canvas.height,
      ball: this.ball,
      golfer: showGolfer ? getActiveGolfer() : null,
      aim: aimPreview || { angle: this.aimAngle, points: [], shadowPoints: [] },
      particles: this.particles,
      ballTrail: this.ballTrail,
      swingPhase: this.swingPhase
    });

    this.drawMinimap();
    this.drawSwingDial();
  }

  loop(time = performance.now()) {
    this.update();
    this.draw(time);
    this.animId = requestAnimationFrame((t) => this.loop(t));
  }
}
