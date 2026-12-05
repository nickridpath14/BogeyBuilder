const COURSE_THEMES = [
  { id: 'official-1', title: '1. Coconut Cove', waterRate: 0.16, bunkerCount: 2, obstacleCount: 6, layoutBias: 'straight' },
  { id: 'official-2', title: '2. Lagoon Links', waterRate: 0.36, bunkerCount: 3, obstacleCount: 8, layoutBias: 'dogleg' },
  { id: 'official-3', title: '3. Coral Atoll', waterRate: 0.58, bunkerCount: 2, obstacleCount: 6, layoutBias: 'island' },
  { id: 'official-4', title: '4. Pineapple Ridge', waterRate: 0.22, bunkerCount: 3, obstacleCount: 12, layoutBias: 'dogleg' },
  { id: 'official-5', title: '5. Bunker Bay', waterRate: 0.25, bunkerCount: 5, obstacleCount: 8, layoutBias: 'straight' },
  { id: 'official-6', title: '6. Tradewind Dunes', waterRate: 0.3, bunkerCount: 4, obstacleCount: 10, layoutBias: 'scurve' },
  { id: 'official-7', title: '7. Volcano Valley', waterRate: 0.35, bunkerCount: 3, obstacleCount: 13, layoutBias: 'scurve' },
  { id: 'official-8', title: '8. Grand Championship', waterRate: 0.45, bunkerCount: 5, obstacleCount: 13, layoutBias: 'island' }
];

const HOLE_SIZE_POOL = {
  3: [
    { cols: 24, rows: 16, vertical: false },
    { cols: 26, rows: 18, vertical: false },
    { cols: 22, rows: 24, vertical: true },
    { cols: 28, rows: 18, vertical: false }
  ],
  4: [
    { cols: 34, rows: 20, vertical: false },
    { cols: 38, rows: 22, vertical: false },
    { cols: 26, rows: 28, vertical: true },
    { cols: 40, rows: 24, vertical: false }
  ],
  5: [
    { cols: 46, rows: 24, vertical: false },
    { cols: 52, rows: 26, vertical: false },
    { cols: 30, rows: 34, vertical: true },
    { cols: 56, rows: 26, vertical: false }
  ]
};

function createRng(seed) {
  let state = seed >>> 0;
  return () => {
    state = (state * 1664525 + 1013904223) >>> 0;
    return state / 4294967296;
  };
}

function paintDisk(grid, cols, rows, cx, cy, radius, tileId, predicate = null) {
  const rCeil = Math.ceil(radius);
  for (let r = cy - rCeil; r <= cy + rCeil; r++) {
    for (let c = cx - rCeil; c <= cx + rCeil; c++) {
      if (r <= 0 || r >= rows - 1 || c <= 0 || c >= cols - 1) continue;
      if (Math.hypot(c - cx, r - cy) <= radius) {
        if (!predicate || predicate(grid[r][c])) {
          grid[r][c] = tileId;
        }
      }
    }
  }
}

function paintLine(grid, cols, rows, x0, y0, x1, y1, radius, tileId) {
  const steps = Math.max(Math.abs(x1 - x0), Math.abs(y1 - y0)) * 2 + 1;
  for (let i = 0; i <= steps; i++) {
    const t = i / steps;
    const x = Math.round(x0 + (x1 - x0) * t);
    const y = Math.round(y0 + (y1 - y0) * t);
    paintDisk(grid, cols, rows, x, y, radius, tileId);
  }
}

function buildOfficialHole(courseIdx, holeNumber, theme) {
  const rng = createRng((courseIdx + 1) * 9973 + holeNumber * 131);
  const parCycle = [3, 4, 4, 5, 4, 3, 4, 5, 4];
  const par = parCycle[(holeNumber - 1) % parCycle.length];

  const pool = HOLE_SIZE_POOL[par];
  const dims = pool[(courseIdx + holeNumber) % pool.length];
  const { cols, rows, vertical } = dims;

  const baseTile = rng() < theme.waterRate ? 0 : 2;
  const grid = Array.from({ length: rows }, (_, r) =>
    Array.from({ length: cols }, (__, c) => {
      if (r === 0 || r === rows - 1 || c === 0 || c === cols - 1) return 0;
      if (baseTile === 2 && (r === 1 || r === rows - 2 || c === 1 || c === cols - 2)) return 1;
      return baseTile;
    })
  );

  let teeX;
  let teeY;
  let cupX;
  let cupY;

  if (vertical) {
    const bottomToTop = holeNumber % 2 === 1;
    teeX = 4 + Math.floor(rng() * Math.max(2, cols - 8));
    cupX = 4 + Math.floor(rng() * Math.max(2, cols - 8));
    teeY = bottomToTop ? rows - 4 - Math.floor(rng() * 2) : 3 + Math.floor(rng() * 2);
    cupY = bottomToTop ? 3 + Math.floor(rng() * 2) : rows - 4 - Math.floor(rng() * 2);
  } else {
    const leftToRight = holeNumber % 2 === 1;
    teeX = leftToRight ? 3 + Math.floor(rng() * 3) : cols - 4 - Math.floor(rng() * 3);
    cupX = leftToRight ? cols - 4 - Math.floor(rng() * 3) : 3 + Math.floor(rng() * 3);
    teeY = 4 + Math.floor(rng() * Math.max(2, rows - 8));
    cupY = 4 + Math.floor(rng() * Math.max(2, rows - 8));
  }

  let midX = Math.round((teeX + cupX) / 2);
  let midY = Math.round((teeY + cupY) / 2);
  if (theme.layoutBias === 'dogleg' || theme.layoutBias === 'scurve' || par >= 4) {
    if (vertical) {
      midX = Math.max(4, Math.min(cols - 5, midX + (rng() < 0.5 ? -4 : 4)));
    } else {
      midY = Math.max(4, Math.min(rows - 5, midY + (rng() < 0.5 ? -4 : 4)));
    }
  }

  if (theme.layoutBias === 'island' && par >= 4) {
    paintDisk(grid, cols, rows, teeX, teeY, 3.3, 2);
    paintDisk(grid, cols, rows, teeX, teeY, 2.0, 3);
    paintDisk(grid, cols, rows, midX, midY, 4.2, 2);
    paintDisk(grid, cols, rows, midX, midY, 2.7, 3);
    paintDisk(grid, cols, rows, cupX, cupY, 4.0, 2);
  } else {
    paintLine(grid, cols, rows, teeX, teeY, midX, midY, 3.0, 2);
    paintLine(grid, cols, rows, midX, midY, cupX, cupY, 3.0, 2);
    paintLine(grid, cols, rows, teeX, teeY, midX, midY, 1.8, 3);
    paintLine(grid, cols, rows, midX, midY, cupX, cupY, 1.8, 3);
  }

  paintDisk(grid, cols, rows, teeX, teeY, 1.6, 3);
  const greenRadius = par === 3 ? 2.2 : 2.6;
  paintDisk(grid, cols, rows, cupX, cupY, greenRadius, 4);

  for (let b = 0; b < theme.bunkerCount; b++) {
    const nearGreen = b % 2 === 0;
    const bx = nearGreen
      ? Math.max(2, Math.min(cols - 3, cupX + Math.round((rng() - 0.5) * 6)))
      : Math.max(2, Math.min(cols - 3, midX + Math.round((rng() - 0.5) * 8)));
    const by = nearGreen
      ? Math.max(2, Math.min(rows - 3, cupY + Math.round((rng() - 0.5) * 6)))
      : Math.max(2, Math.min(rows - 3, midY + Math.round((rng() - 0.5) * 8)));
    if (Math.hypot(bx - teeX, by - teeY) > 3.2 && Math.hypot(bx - cupX, by - cupY) > 2.8) {
      paintDisk(grid, cols, rows, bx, by, 1.4, 1, (tile) => tile !== 4);
    }
  }

  grid[teeY][teeX] = 3;
  grid[cupY][cupX] = 4;

  const objects = [];
  const objTypes = courseIdx === 6 ? ['rock', 'palm', 'bush'] : ['palm', 'bush', 'rock'];
  const scaledObs = Math.round(theme.obstacleCount * ((cols * rows) / (32 * 20)));
  let attempts = 0;
  while (objects.length < scaledObs && attempts < 90) {
    attempts++;
    const ox = 2 + Math.floor(rng() * (cols - 4));
    const oy = 2 + Math.floor(rng() * (rows - 4));
    const tile = grid[oy][ox];
    if (tile === 0 || tile === 4) continue;
    if (Math.hypot(ox - teeX, oy - teeY) < 2.6) continue;
    if (Math.hypot(ox - cupX, oy - cupY) < 3.0) continue;
    if (objects.some((o) => o.x === ox && o.y === oy)) continue;
    objects.push({ type: objTypes[Math.floor(rng() * objTypes.length)], x: ox, y: oy });
  }

  return {
    id: `${theme.id}-hole-${holeNumber}`,
    course_id: theme.id,
    hole_number: holeNumber,
    par,
    canvas_data: {
      cols,
      rows,
      grid,
      objects,
      tee: { x: teeX, y: teeY },
      cup: { x: cupX, y: cupY }
    }
  };
}

export function getLocalOfficialCourses() {
  return COURSE_THEMES.map((theme, courseIdx) => {
    const holes = Array.from({ length: 18 }, (_, i) => buildOfficialHole(courseIdx, i + 1, theme));
    return {
      id: theme.id,
      title: theme.title,
      hole_count: 18,
      is_official: true,
      is_local_official: true,
      holes
    };
  });
}
