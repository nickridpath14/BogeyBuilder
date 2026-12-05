import { TILE_SIZE, TERRAIN, getHoleDims } from './config.js';

const PX = 4; // 4px retro pixel unit (8x8 sub-pixels per 32px tile)

function tileHash(r, c, salt = 0) {
  let h = (r * 374761393 + c * 668265263 + salt * 1442695041) | 0;
  h = ((h ^ (h >> 13)) * 1274126177) | 0;
  return ((h ^ (h >> 16)) >>> 0) / 4294967296;
}

/**
 * Builds an offscreen cached canvas of the static terrain with organic
 * rounded pixel-art edges, bunker lips, mowed stripes, and retro details.
 */
export function buildTerrainCache(canvasData) {
  const { cols, rows, width, height } = getHoleDims(canvasData);
  const grid = canvasData?.grid || [];
  const off = document.createElement('canvas');
  off.width = width;
  off.height = height;
  const ctx = off.getContext('2d');
  ctx.imageSmoothingEnabled = false;

  const getT = (r, c) => {
    if (r < 0 || r >= rows || c < 0 || c >= cols) return 0;
    return grid[r]?.[c] ?? 2;
  };

  // Base deep tropical water fill
  ctx.fillStyle = '#0f869e';
  ctx.fillRect(0, 0, width, height);

  // Layer 0: Water depth gradient + shallow reef near land
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      if (getT(r, c) !== 0) continue;
      const x = c * TILE_SIZE;
      const y = r * TILE_SIZE;
      const nearLand =
        getT(r - 1, c) > 0 || getT(r + 1, c) > 0 || getT(r, c - 1) > 0 || getT(r, c + 1) > 0 ||
        getT(r - 1, c - 1) > 0 || getT(r - 1, c + 1) > 0 || getT(r + 1, c - 1) > 0 || getT(r + 1, c + 1) > 0;
      ctx.fillStyle = nearLand ? '#20b6cc' : ((r + c) % 2 === 0 ? '#149bb3' : '#1292aa');
      ctx.fillRect(x, y, TILE_SIZE, TILE_SIZE);
      if (nearLand) {
        // Soft turquoise pixel reef specks
        ctx.fillStyle = '#4ad2e0';
        if (tileHash(r, c, 1) > 0.45) ctx.fillRect(x + 8, y + 8, PX * 2, PX);
        if (tileHash(r, c, 2) > 0.55) ctx.fillRect(x + 20, y + 20, PX, PX);
      }
    }
  }

  // Helper to draw organic rounded pixel tile for terrain layer >= targetId
  const drawTerrainLayer = (targetId, fillFn, edgeColor = null, edgeMode = 'outer') => {
    for (let r = 0; r < rows; r++) {
      for (let c = 0; c < cols; c++) {
        const t = getT(r, c);
        if (t < targetId) continue;

        const x = c * TILE_SIZE;
        const y = r * TILE_SIZE;
        const n = getT(r - 1, c) >= targetId;
        const s = getT(r + 1, c) >= targetId;
        const w = getT(r, c - 1) >= targetId;
        const e = getT(r, c + 1) >= targetId;

        // Fill main body
        fillFn(ctx, r, c, x, y, t);

        // Trim outer corners cleanly with pixel notches where two outer edges meet
        const bgAt = (nr, nc) => {
          const nt = getT(nr, nc);
          return TERRAIN[nt]?.color || TERRAIN[0].color;
        };

        if (!n && !w) {
          ctx.fillStyle = bgAt(r - 1, c - 1);
          ctx.fillRect(x, y, PX * 2, PX);
          ctx.fillRect(x, y + PX, PX, PX);
        }
        if (!n && !e) {
          ctx.fillStyle = bgAt(r - 1, c + 1);
          ctx.fillRect(x + TILE_SIZE - PX * 2, y, PX * 2, PX);
          ctx.fillRect(x + TILE_SIZE - PX, y + PX, PX, PX);
        }
        if (!s && !w) {
          ctx.fillStyle = bgAt(r + 1, c - 1);
          ctx.fillRect(x, y + TILE_SIZE - PX, PX * 2, PX);
          ctx.fillRect(x, y + TILE_SIZE - PX * 2, PX, PX);
        }
        if (!s && !e) {
          ctx.fillStyle = bgAt(r + 1, c + 1);
          ctx.fillRect(x + TILE_SIZE - PX * 2, y + TILE_SIZE - PX, PX * 2, PX);
          ctx.fillRect(x + TILE_SIZE - PX, y + TILE_SIZE - PX * 2, PX, PX);
        }

        // Draw crisp pixel border/lip along exposed edges
        if (edgeColor && t === targetId) {
          ctx.fillStyle = edgeColor;
          if (!n) ctx.fillRect(x + (w ? 0 : PX * 2), y, TILE_SIZE - (w ? 0 : PX * 2) - (e ? 0 : PX * 2), PX);
          if (edgeMode === 'all') {
            if (!s) ctx.fillRect(x + (w ? 0 : PX * 2), y + TILE_SIZE - PX, TILE_SIZE - (w ? 0 : PX * 2) - (e ? 0 : PX * 2), PX);
            if (!w) ctx.fillRect(x, y + (n ? 0 : PX * 2), PX, TILE_SIZE - (n ? 0 : PX * 2) - (s ? 0 : PX * 2));
            if (!e) ctx.fillRect(x + TILE_SIZE - PX, y + (n ? 0 : PX * 2), PX, TILE_SIZE - (n ? 0 : PX * 2) - (s ? 0 : PX * 2));
          } else if (edgeMode === 'top-left') {
            if (!w) ctx.fillRect(x, y + (n ? 0 : PX * 2), PX, TILE_SIZE - (n ? 0 : PX * 2) - (s ? 0 : PX * 2));
          }
        }
      }
    }
  };

  // Layer 1: Sand (beaches & bunkers)
  drawTerrainLayer(
    1,
    (c2d, r, c, x, y) => {
      c2d.fillStyle = (r + c) % 2 === 0 ? '#ebd296' : '#e6ca89';
      c2d.fillRect(x, y, TILE_SIZE, TILE_SIZE);
      // Subtle pixel sand ripples/pebbles
      if (tileHash(r, c, 3) > 0.55) {
        c2d.fillStyle = '#d4b46e';
        c2d.fillRect(x + PX * 2, y + PX * 3, PX * 2, PX);
      }
      if (tileHash(r, c, 4) > 0.72) {
        c2d.fillStyle = '#f5e4b8';
        c2d.fillRect(x + PX * 5, y + PX * 6, PX, PX);
      }
    },
    '#f4e2b3',
    'all'
  );

  // Add recessed bunker shadow lip where Sand is bounded by higher grass (Rough/Fairway/Green)
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      if (getT(r, c) !== 1) continue;
      const x = c * TILE_SIZE;
      const y = r * TILE_SIZE;
      ctx.fillStyle = '#a6874b';
      if (getT(r - 1, c) >= 2) ctx.fillRect(x, y, TILE_SIZE, PX);
      if (getT(r, c - 1) >= 2) ctx.fillRect(x, y, PX, TILE_SIZE);
      ctx.fillStyle = '#c4a464';
      if (getT(r + 1, c) >= 2) ctx.fillRect(x, y + TILE_SIZE - PX, TILE_SIZE, PX);
    }
  }

  // Layer 2: Rough (lush pixel grass + wildflowers)
  drawTerrainLayer(
    2,
    (c2d, r, c, x, y) => {
      c2d.fillStyle = (r + c) % 2 === 0 ? '#397b3f' : '#347139';
      c2d.fillRect(x, y, TILE_SIZE, TILE_SIZE);
      // Grass tuft blades
      c2d.fillStyle = '#2a5d2f';
      const h1 = tileHash(r, c, 5);
      if (h1 > 0.35) {
        c2d.fillRect(x + PX, y + PX * 2, PX, PX);
        c2d.fillRect(x + PX * 2, y + PX * 3, PX, PX);
      }
      if (tileHash(r, c, 6) > 0.5) {
        c2d.fillStyle = '#48934e';
        c2d.fillRect(x + PX * 5, y + PX * 5, PX, PX);
      }
      // Occasional tiny tropical flower
      const hf = tileHash(r, c, 7);
      if (hf > 0.88) {
        c2d.fillStyle = hf > 0.94 ? '#fde047' : '#f9a8d4';
        c2d.fillRect(x + PX * 3, y + PX * 5, PX, PX);
      }
    },
    '#28582d',
    'all'
  );

  // Layer 3: Fairway (diagonal mowed retro turf stripes + clean collar)
  drawTerrainLayer(
    3,
    (c2d, r, c, x, y) => {
      const stripe = (r + c) % 2 === 0;
      c2d.fillStyle = stripe ? '#56b347' : '#4ca53e';
      c2d.fillRect(x, y, TILE_SIZE, TILE_SIZE);
      // Subtle diagonal micro-stripe inside tile
      c2d.fillStyle = stripe ? '#5ec04e' : '#52ad43';
      c2d.fillRect(x + PX * 2, y + PX * 2, PX * 4, PX * 4);
    },
    '#67c856',
    'top-left'
  );

  // Layer 4: Putting Green (bright mowed stripes + crisp fringe)
  drawTerrainLayer(
    4,
    (c2d, r, c, x, y) => {
      c2d.fillStyle = c % 2 === 0 ? '#75db5c' : '#69ce51';
      c2d.fillRect(x, y, TILE_SIZE, TILE_SIZE);
    },
    '#8ee876',
    'all'
  );

  return off;
}

/**
 * Draws a crisp retro pixel-art palm tree, bush, or rock with drop shadow and subtle wind sway.
 */
function drawObstacle(ctx, obj, time, windX) {
  const ox = obj.x * TILE_SIZE + 16;
  const oy = obj.y * TILE_SIZE + 16;

  if (obj.type === 'palm') {
    const sway = Math.sin(time * 0.0022 + obj.x * 0.7 + obj.y * 0.4) * (1.4 + Math.abs(windX) * 2.5);
    // Ground shadow
    ctx.fillStyle = 'rgba(0,0,0,0.28)';
    ctx.beginPath();
    ctx.ellipse(ox + 6, oy + 9, 13, 6, 0, 0, Math.PI * 2);
    ctx.fill();

    // Curved segmented trunk
    const trunkPts = [
      { x: ox - 2, y: oy + 6, w: 6 },
      { x: ox - 1 + sway * 0.2, y: oy, w: 5 },
      { x: ox + sway * 0.45, y: oy - 6, w: 5 },
      { x: ox + 1 + sway * 0.7, y: oy - 12, w: 4 }
    ];
    trunkPts.forEach((p, idx) => {
      ctx.fillStyle = idx % 2 === 0 ? '#7c3f16' : '#9a5222';
      ctx.fillRect(Math.round(p.x - p.w / 2), Math.round(p.y), p.w, 6);
    });

    // Canopy center
    const cx = Math.round(ox + 1 + sway);
    const cy = Math.round(oy - 14);

    // Coconuts
    ctx.fillStyle = '#451a03';
    ctx.fillRect(cx - 3, cy + 1, 3, 3);
    ctx.fillRect(cx + 1, cy + 2, 3, 3);

    // 5 pixel palm fronds
    const fronds = [
      { dx: -12, dy: -4, c: '#2e7d22' },
      { dx: 12, dy: -4, c: '#2e7d22' },
      { dx: -10, dy: 5, c: '#3f9c2d' },
      { dx: 10, dy: 5, c: '#3f9c2d' },
      { dx: 0, dy: -11, c: '#56b83e' }
    ];
    for (const f of fronds) {
      ctx.fillStyle = f.c;
      const mx = cx + f.dx * 0.55;
      const my = cy + f.dy * 0.55;
      ctx.fillRect(Math.round(mx - 5), Math.round(my - 3), 10, 6);
      ctx.fillRect(Math.round(cx + f.dx - 3), Math.round(cy + f.dy - 2), 6, 4);
    }
    // Bright top leaf highlight
    ctx.fillStyle = '#7cd65c';
    ctx.fillRect(cx - 4, cy - 4, 8, 5);
  } else if (obj.type === 'bush') {
    const sway = Math.sin(time * 0.003 + obj.x) * 0.6;
    ctx.fillStyle = 'rgba(0,0,0,0.28)';
    ctx.beginPath();
    ctx.ellipse(ox + 2, oy + 7, 13, 6, 0, 0, Math.PI * 2);
    ctx.fill();

    // Multi-cluster pixel bush
    ctx.fillStyle = '#1f5425';
    ctx.fillRect(ox - 11, oy - 4, 22, 12);
    ctx.fillRect(ox - 8, oy - 9, 16, 17);

    ctx.fillStyle = '#2f7a36';
    ctx.fillRect(ox - 9 + sway, oy - 7, 18, 12);
    ctx.fillRect(ox - 11 + sway, oy - 2, 22, 7);

    ctx.fillStyle = '#48a44f';
    ctx.fillRect(ox - 6 + sway, oy - 7, 10, 6);
    // Tiny tropical blossoms
    ctx.fillStyle = (obj.x + obj.y) % 2 === 0 ? '#f472b6' : '#facc15';
    ctx.fillRect(ox - 5 + sway, oy - 3, 3, 3);
    ctx.fillRect(ox + 4 + sway, oy - 5, 3, 3);
  } else if (obj.type === 'rock') {
    ctx.fillStyle = 'rgba(0,0,0,0.28)';
    ctx.beginPath();
    ctx.ellipse(ox + 2, oy + 7, 12, 5, 0, 0, Math.PI * 2);
    ctx.fill();

    // Faceted pixel boulder
    ctx.fillStyle = '#475569';
    ctx.fillRect(ox - 10, oy - 4, 20, 12);
    ctx.fillRect(ox - 7, oy - 8, 14, 16);

    ctx.fillStyle = '#94a3b8';
    ctx.fillRect(ox - 8, oy - 6, 15, 10);
    ctx.fillRect(ox - 5, oy - 8, 9, 12);

    ctx.fillStyle = '#cbd5e1';
    ctx.fillRect(ox - 6, oy - 6, 8, 5);
    ctx.fillStyle = '#334155';
    ctx.fillRect(ox + 1, oy - 1, 5, 2);
  }
}

/**
 * Draws the playable retro pixel-art golfer sprite.
 * Used both on the course and inside the Golfer Customizer preview canvas.
 */
export function drawGolferSprite(ctx, x, y, golfer, opts = {}) {
  const {
    aimAngle = 0,
    swingPhase = 0, // 0 = idle, -1..0 = backswing, 0..1 = follow-through
    scale = 1,
    time = 0
  } = opts;

  ctx.save();
  ctx.translate(Math.round(x), Math.round(y));
  ctx.scale(scale, scale);

  const bob = swingPhase === 0 ? Math.round(Math.sin(time * 0.005) * 0.7) : 0;
  const facingLeft = Math.cos(aimAngle) < 0;
  const dir = facingLeft ? -1 : 1;

  // Ground shadow
  ctx.fillStyle = 'rgba(0,0,0,0.32)';
  ctx.beginPath();
  ctx.ellipse(0, 9, 8, 4, 0, 0, Math.PI * 2);
  ctx.fill();

  // Shoes & Pants
  ctx.fillStyle = '#0f172a';
  ctx.fillRect(-5, 6, 4, 3);
  ctx.fillRect(1, 6, 4, 3);
  ctx.fillStyle = golfer.pants || '#1e293b';
  ctx.fillRect(-5, 1, 4, 6);
  ctx.fillRect(1, 1, 4, 6);

  // Torso (Shirt)
  ctx.fillStyle = golfer.shirt || '#ef4444';
  ctx.fillRect(-6, -8 + bob, 12, 10);
  // Shirt collar detail
  ctx.fillStyle = 'rgba(255,255,255,0.45)';
  ctx.fillRect(-2, -8 + bob, 4, 2);

  // Golf Club + Swinging Arm
  ctx.save();
  ctx.translate(dir * 3, -3 + bob);
  const clubRot = swingPhase * dir * 1.45;
  ctx.rotate(clubRot);
  // Shaft
  ctx.strokeStyle = '#cbd5e1';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(0, 0);
  ctx.lineTo(dir * 4, 13);
  ctx.stroke();
  // Clubhead
  ctx.fillStyle = '#334155';
  ctx.fillRect(dir * 4 - 2, 12, 5, 3);
  ctx.restore();

  // Head
  ctx.fillStyle = golfer.skin || '#f2c29b';
  ctx.fillRect(-5, -16 + bob, 10, 8);
  // Eyes
  ctx.fillStyle = '#0f172a';
  ctx.fillRect(facingLeft ? -4 : 0, -13 + bob, 2, 2);
  ctx.fillRect(facingLeft ? -1 : 3, -13 + bob, 2, 2);

  // Hat / Hair
  const hatColor = golfer.hatColor || '#f8fafc';
  if (golfer.hatStyle === 'cap') {
    ctx.fillStyle = hatColor;
    ctx.fillRect(-5, -19 + bob, 10, 4);
    ctx.fillRect(facingLeft ? -8 : -2, -16 + bob, 10, 2); // Brim
  } else if (golfer.hatStyle === 'visor') {
    ctx.fillStyle = '#3b2416';
    ctx.fillRect(-5, -18 + bob, 10, 3);
    ctx.fillStyle = hatColor;
    ctx.fillRect(facingLeft ? -8 : -2, -16 + bob, 10, 2);
  } else if (golfer.hatStyle === 'straw') {
    ctx.fillStyle = '#eab308';
    ctx.fillRect(-7, -17 + bob, 14, 2);
    ctx.fillRect(-5, -20 + bob, 10, 3);
    ctx.fillStyle = '#dc2626';
    ctx.fillRect(-5, -18 + bob, 10, 1);
  } else {
    ctx.fillStyle = '#3b2416';
    ctx.fillRect(-5, -18 + bob, 10, 3);
  }

  ctx.restore();
}

/**
 * Full-frame animated renderer used by both GolfGame (with camera & golfer)
 * and CourseBuilder (full hole preview).
 */
export function renderHoleScene(ctx, terrainCache, canvasData, opts = {}) {
  const {
    time = 0,
    windX = 0,
    camX = 0,
    camY = 0,
    viewW = ctx.canvas.width,
    viewH = ctx.canvas.height,
    showGrid = false,
    ball = null,
    golfer = null,
    aim = null,
    particles = [],
    ballTrail = [],
    swingPhase = 0
  } = opts;

  const { cols, rows, width, height } = getHoleDims(canvasData);
  const grid = canvasData?.grid || [];
  const objects = canvasData?.objects || [];
  const tee = canvasData?.tee || { x: 5, y: 10 };
  const cup = canvasData?.cup || { x: 25, y: 10 };

  ctx.save();
  ctx.translate(-camX, -camY);

  // 1. Static cached pixel-art terrain
  if (terrainCache) {
    ctx.drawImage(terrainCache, 0, 0);
  }

  // 2. Animated water wave glints (culled to visible camera bounds)
  const cStart = Math.max(0, Math.floor(camX / TILE_SIZE));
  const cEnd = Math.min(cols - 1, Math.ceil((camX + viewW) / TILE_SIZE));
  const rStart = Math.max(0, Math.floor(camY / TILE_SIZE));
  const rEnd = Math.min(rows - 1, Math.ceil((camY + viewH) / TILE_SIZE));

  ctx.fillStyle = 'rgba(224, 247, 250, 0.45)';
  for (let r = rStart; r <= rEnd; r++) {
    for (let c = cStart; c <= cEnd; c++) {
      if ((grid[r]?.[c] ?? 2) !== 0) continue;
      const phase = (time * 0.003 + r * 0.9 + c * 0.6) % (Math.PI * 2);
      if (Math.sin(phase) > 0.35) {
        const wx = c * TILE_SIZE + 6 + Math.round(Math.sin(time * 0.002 + r) * 3);
        const wy = r * TILE_SIZE + 14;
        ctx.fillRect(wx, wy, 10, 2);
        ctx.fillRect(wx + 3, wy - 2, 4, 2);
      }
    }
  }

  // 3. Tee Box Mat & Retro Tee Markers
  const tx = tee.x * TILE_SIZE;
  const ty = tee.y * TILE_SIZE;
  ctx.fillStyle = 'rgba(0,0,0,0.2)';
  ctx.fillRect(tx + 6, ty + 8, 22, 18);
  ctx.fillStyle = '#65c452';
  ctx.fillRect(tx + 5, ty + 6, 22, 18);
  ctx.strokeStyle = '#d9f99d';
  ctx.lineWidth = 2;
  ctx.strokeRect(tx + 6, ty + 7, 20, 16);
  // Two tee markers
  ctx.fillStyle = '#fef08a';
  ctx.fillRect(tx + 7, ty + 9, 4, 4);
  ctx.fillRect(tx + 21, ty + 19, 4, 4);

  // 4. Cup & Wind-Animated Flag
  const cx = cup.x * TILE_SIZE + 16;
  const cy = cup.y * TILE_SIZE + 16;
  ctx.fillStyle = '#f8fafc';
  ctx.beginPath();
  ctx.arc(cx, cy, 8, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#0f172a';
  ctx.beginPath();
  ctx.arc(cx, cy, 6, 0, Math.PI * 2);
  ctx.fill();

  // Flagpole shadow & pole
  ctx.strokeStyle = 'rgba(0,0,0,0.25)';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(cx, cy);
  ctx.lineTo(cx + 12, cy + 5);
  ctx.stroke();

  ctx.strokeStyle = '#f8fafc';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(cx, cy);
  ctx.lineTo(cx, cy - 28);
  ctx.stroke();

  // Animated waving pennant
  const flutter = Math.sin(time * 0.01) * 2.5;
  const flagDir = windX >= 0 ? 1 : -1;
  ctx.fillStyle = '#ef4444';
  ctx.beginPath();
  ctx.moveTo(cx, cy - 28);
  ctx.lineTo(cx + flagDir * 15, cy - 23 + flutter);
  ctx.lineTo(cx, cy - 17);
  ctx.closePath();
  ctx.fill();

  // 5. Obstacles sorted top-to-bottom for clean overlap
  const sortedObjs = [...objects].sort((a, b) => a.y - b.y);
  for (const obj of sortedObjs) {
    if (obj.x < cStart - 1 || obj.x > cEnd + 1 || obj.y < rStart - 1 || obj.y > rEnd + 1) continue;
    drawObstacle(ctx, obj, time, windX);
  }

  // 6. Optional Builder Grid Overlay
  if (showGrid) {
    ctx.strokeStyle = 'rgba(255,255,255,0.1)';
    ctx.lineWidth = 1;
    for (let c = 0; c <= cols; c++) {
      ctx.beginPath();
      ctx.moveTo(c * TILE_SIZE, 0);
      ctx.lineTo(c * TILE_SIZE, height);
      ctx.stroke();
    }
    for (let r = 0; r <= rows; r++) {
      ctx.beginPath();
      ctx.moveTo(0, r * TILE_SIZE);
      ctx.lineTo(width, r * TILE_SIZE);
      ctx.stroke();
    }
  }

  // 7. Aiming Arc + Landing Reticle
  if (aim) {
    const { points = [], shadowPoints = [], landing = null } = aim;
    // Ground shadow line
    if (shadowPoints.length > 1) {
      ctx.strokeStyle = 'rgba(0,0,0,0.28)';
      ctx.lineWidth = 2;
      ctx.setLineDash([4, 4]);
      ctx.beginPath();
      ctx.moveTo(shadowPoints[0].x, shadowPoints[0].y);
      for (let i = 1; i < shadowPoints.length; i++) ctx.lineTo(shadowPoints[i].x, shadowPoints[i].y);
      ctx.stroke();
      ctx.setLineDash([]);
    }
    // Elevated 3D arc dots
    for (let i = 0; i < points.length; i++) {
      const p = points[i];
      ctx.fillStyle = i % 2 === 0 ? '#ffffff' : '#fde047';
      ctx.beginPath();
      ctx.arc(p.x, p.y - p.z, 2.5, 0, Math.PI * 2);
      ctx.fill();
    }
    // Landing zone target ring
    if (landing) {
      ctx.strokeStyle = 'rgba(250, 204, 21, 0.9)';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(landing.x, landing.y, 10, 0, Math.PI * 2);
      ctx.stroke();
    }
  }

  // 8. Ball Airborne Trail
  for (let i = 0; i < ballTrail.length; i++) {
    const pt = ballTrail[i];
    const alpha = (i + 1) / (ballTrail.length + 1) * 0.55;
    ctx.fillStyle = `rgba(255, 255, 255, ${alpha.toFixed(2)})`;
    ctx.beginPath();
    ctx.arc(pt.x, pt.y - pt.z, 2.5, 0, Math.PI * 2);
    ctx.fill();
  }

  const drawBall = () => {
    if (!ball) return;
    const z = Math.max(0, ball.z || 0);
    const shadowScale = Math.max(0.45, 1 - z * 0.004);
    const shadowAlpha = Math.max(0.14, 0.36 - z * 0.002);
    ctx.fillStyle = `rgba(0,0,0,${shadowAlpha.toFixed(2)})`;
    ctx.beginPath();
    ctx.ellipse(ball.x + 2, ball.y + 3, 5.2 * shadowScale, 3.6 * shadowScale, 0, 0, Math.PI * 2);
    ctx.fill();

    const ballRadius = 5 * (1 + Math.min(z, 140) * 0.005);
    const drawY = ball.y - z;
    ctx.fillStyle = '#e2e8f0';
    ctx.beginPath();
    ctx.arc(ball.x, drawY, ballRadius, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = '#ffffff';
    ctx.beginPath();
    ctx.arc(ball.x - ballRadius * 0.25, drawY - ballRadius * 0.25, ballRadius * 0.65, 0, Math.PI * 2);
    ctx.fill();
  };

  // 9 & 10. Playable Golfer Sprite & 3D Golf Ball (properly separated and Y-depth sorted)
  if (golfer && ball) {
    const aimAngle = aim?.angle ?? 0;
    const perpX = Math.sin(aimAngle) * 20;
    const perpY = -Math.cos(aimAngle) * 16;
    const golferX = ball.x + perpX - Math.cos(aimAngle) * 4;
    const golferY = ball.y + perpY - Math.sin(aimAngle) * 4;
    const golferInFront = golferY > ball.y && (ball.z || 0) < 12;

    if (golferInFront) {
      drawBall();
      drawGolferSprite(ctx, golferX, golferY, golfer, { aimAngle, swingPhase, time });
    } else {
      drawGolferSprite(ctx, golferX, golferY, golfer, { aimAngle, swingPhase, time });
      drawBall();
    }
  } else {
    drawBall();
  }

  // 11. Particles (splashes, sand puffs, divots, confetti)
  for (const pt of particles) {
    ctx.fillStyle = pt.color;
    ctx.globalAlpha = Math.max(0, pt.life / pt.maxLife);
    ctx.fillRect(Math.round(pt.x - pt.size / 2), Math.round(pt.y - (pt.z || 0) - pt.size / 2), pt.size, pt.size);
  }
  ctx.globalAlpha = 1;

  ctx.restore();
}
