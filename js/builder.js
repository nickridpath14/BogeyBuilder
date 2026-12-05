import { TILE_SIZE, DEFAULT_GRID_COLS, DEFAULT_GRID_ROWS, getHoleDims } from './config.js';
import { buildTerrainCache, renderHoleScene } from './renderer.js';

export class CourseBuilder {
  constructor(canvas) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d');
    this.ctx.imageSmoothingEnabled = false;

    this.holeCount = 1;
    this.currentHoleIndex = 0;
    this.holes = [this.createBlankHole(1, DEFAULT_GRID_COLS, DEFAULT_GRID_ROWS)];

    this.activeTool = { type: 'terrain', val: 3 }; // Default: Fairway brush
    this.brushSize = 2;
    this.isPainting = false;

    // Viewport camera & zoom for painting courses of any size
    this.zoom = 1;
    this.camX = 0;
    this.camY = 0;
    this.isPanning = false;
    this.panStart = { x: 0, y: 0, camX: 0, camY: 0 };

    this.terrainCache = null;
    this.dirtyTerrain = true;
    this.animId = null;

    this.bindEvents();
    this.syncSizeInputs();
    this.fitHoleToView();
    this.startLoop();
  }

  createBlankHole(holeNum, cols = DEFAULT_GRID_COLS, rows = DEFAULT_GRID_ROWS) {
    const grid = [];
    for (let r = 0; r < rows; r++) {
      const row = [];
      for (let c = 0; c < cols; c++) {
        if (r === 0 || r === rows - 1 || c === 0 || c === cols - 1) row.push(0);
        else if (r === 1 || r === rows - 2 || c === 1 || c === cols - 2) row.push(1);
        else row.push(2);
      }
      grid.push(row);
    }
    const midR = Math.floor(rows / 2);
    return {
      hole_number: holeNum,
      par: cols >= 44 || rows >= 30 ? 5 : cols >= 34 || rows >= 24 ? 4 : 3,
      canvas_data: {
        cols,
        rows,
        grid,
        objects: [],
        tee: { x: Math.min(4, cols - 3), y: midR },
        cup: { x: Math.max(4, cols - 5), y: midR }
      }
    };
  }

  get currentHole() {
    return this.holes[this.currentHoleIndex];
  }

  resizeCurrentHole(newCols, newRows) {
    const cols = Math.max(16, Math.min(80, Math.round(newCols)));
    const rows = Math.max(12, Math.min(60, Math.round(newRows)));
    const data = this.currentHole.canvas_data;
    const oldGrid = data.grid || [];
    const oldRows = oldGrid.length;
    const oldCols = oldGrid[0]?.length || 0;

    const newGrid = [];
    for (let r = 0; r < rows; r++) {
      const row = [];
      for (let c = 0; c < cols; c++) {
        if (r === 0 || r === rows - 1 || c === 0 || c === cols - 1) {
          row.push(0);
        } else if (r < oldRows - 1 && c < oldCols - 1 && r > 0 && c > 0) {
          row.push(oldGrid[r][c]);
        } else if (r === 1 || r === rows - 2 || c === 1 || c === cols - 2) {
          row.push(1);
        } else {
          row.push(2);
        }
      }
      newGrid.push(row);
    }

    data.cols = cols;
    data.rows = rows;
    data.grid = newGrid;
    data.tee = {
      x: Math.max(1, Math.min(cols - 2, data.tee.x)),
      y: Math.max(1, Math.min(rows - 2, data.tee.y))
    };
    data.cup = {
      x: Math.max(1, Math.min(cols - 2, data.cup.x)),
      y: Math.max(1, Math.min(rows - 2, data.cup.y))
    };
    data.objects = (data.objects || []).filter(
      (o) => o.x >= 1 && o.x < cols - 1 && o.y >= 1 && o.y < rows - 1
    );

    this.dirtyTerrain = true;
    this.syncSizeInputs();
    this.fitHoleToView();
  }

  syncSizeInputs() {
    const { cols, rows } = getHoleDims(this.currentHole.canvas_data);
    const wInput = document.getElementById('builder-cols');
    const hInput = document.getElementById('builder-rows');
    const parSelect = document.getElementById('builder-par');
    if (wInput) wInput.value = cols;
    if (hInput) hInput.value = rows;
    if (parSelect) parSelect.value = this.currentHole.par;
  }

  fitHoleToView() {
    const { width, height } = getHoleDims(this.currentHole.canvas_data);
    this.zoom = Math.min(this.canvas.width / width, this.canvas.height / height, 1.35);
    this.camX = -(this.canvas.width / this.zoom - width) / 2;
    this.camY = -(this.canvas.height / this.zoom - height) / 2;
    this.updateZoomLabel();
  }

  adjustZoom(delta) {
    const { width, height } = getHoleDims(this.currentHole.canvas_data);
    const oldZoom = this.zoom;
    this.zoom = Math.max(0.35, Math.min(2.0, +(this.zoom + delta).toFixed(2)));
    const centerWorldX = this.camX + this.canvas.width / (2 * oldZoom);
    const centerWorldY = this.camY + this.canvas.height / (2 * oldZoom);
    this.camX = centerWorldX - this.canvas.width / (2 * this.zoom);
    this.camY = centerWorldY - this.canvas.height / (2 * this.zoom);
    if (width * this.zoom <= this.canvas.width) {
      this.camX = -(this.canvas.width / this.zoom - width) / 2;
    }
    if (height * this.zoom <= this.canvas.height) {
      this.camY = -(this.canvas.height / this.zoom - height) / 2;
    }
    this.updateZoomLabel();
  }

  updateZoomLabel() {
    const el = document.getElementById('builder-zoom-label');
    if (el) el.textContent = `${Math.round(this.zoom * 100)}%`;
  }

  setCourseHoleCount(count) {
    this.holeCount = count;
    const { cols, rows } = getHoleDims(this.currentHole.canvas_data);
    while (this.holes.length < count) {
      this.holes.push(this.createBlankHole(this.holes.length + 1, cols, rows));
    }
    if (this.holes.length > count) {
      this.holes = this.holes.slice(0, count);
    }
    this.currentHoleIndex = Math.min(this.currentHoleIndex, count - 1);
    this.dirtyTerrain = true;
    this.updateHoleLabel();
    this.syncSizeInputs();
    this.fitHoleToView();
  }

  switchHole(delta) {
    this.currentHoleIndex = (this.currentHoleIndex + delta + this.holeCount) % this.holeCount;
    this.dirtyTerrain = true;
    this.updateHoleLabel();
    this.syncSizeInputs();
    this.fitHoleToView();
  }

  updateHoleLabel() {
    const el = document.getElementById('builder-hole-label');
    if (el) el.textContent = `Editing Hole ${this.currentHoleIndex + 1} / ${this.holeCount}`;
  }

  getTileCoords(e) {
    const rect = this.canvas.getBoundingClientRect();
    const sx = ((e.clientX - rect.left) / rect.width) * this.canvas.width;
    const sy = ((e.clientY - rect.top) / rect.height) * this.canvas.height;
    const wx = sx / this.zoom + this.camX;
    const wy = sy / this.zoom + this.camY;
    const { cols, rows } = getHoleDims(this.currentHole.canvas_data);
    return {
      col: Math.max(0, Math.min(cols - 1, Math.floor(wx / TILE_SIZE))),
      row: Math.max(0, Math.min(rows - 1, Math.floor(wy / TILE_SIZE)))
    };
  }

  applyTool(col, row, isClickOnly = false) {
    const data = this.currentHole.canvas_data;
    const { cols, rows } = getHoleDims(data);

    if (this.activeTool.type === 'terrain') {
      const rSpan = this.brushSize - 1;
      for (let r = row - rSpan; r <= row + rSpan; r++) {
        for (let c = col - rSpan; c <= col + rSpan; c++) {
          if (r >= 0 && r < rows && c >= 0 && c < cols) {
            if (Math.hypot(r - row, c - col) <= rSpan + 0.4) {
              data.grid[r][c] = Number(this.activeTool.val);
            }
          }
        }
      }
      this.dirtyTerrain = true;
    } else if (this.activeTool.type === 'erase-obj') {
      data.objects = data.objects.filter((o) => !(o.x === col && o.y === row));
    } else if (isClickOnly) {
      if (this.activeTool.type === 'tee') {
        data.tee = { x: col, y: row };
        data.objects = data.objects.filter((o) => !(o.x === col && o.y === row));
      } else if (this.activeTool.type === 'cup') {
        data.cup = { x: col, y: row };
        data.objects = data.objects.filter((o) => !(o.x === col && o.y === row));
      } else if (this.activeTool.type === 'obj') {
        data.objects = data.objects.filter((o) => !(o.x === col && o.y === row));
        data.objects.push({ type: this.activeTool.val, x: col, y: row });
      }
    }
  }

  bindEvents() {
    this.canvas.addEventListener('contextmenu', (e) => e.preventDefault());

    this.canvas.addEventListener('wheel', (e) => {
      e.preventDefault();
      this.adjustZoom(e.deltaY < 0 ? 0.12 : -0.12);
    }, { passive: false });

    this.canvas.addEventListener('pointerdown', (e) => {
      if (e.button === 2 || e.button === 1 || e.shiftKey) {
        const rect = this.canvas.getBoundingClientRect();
        this.isPanning = true;
        this.panStart = {
          x: ((e.clientX - rect.left) / rect.width) * this.canvas.width,
          y: ((e.clientY - rect.top) / rect.height) * this.canvas.height,
          camX: this.camX,
          camY: this.camY
        };
        return;
      }
      this.isPainting = true;
      const { col, row } = this.getTileCoords(e);
      this.applyTool(col, row, true);
    });

    this.canvas.addEventListener('pointermove', (e) => {
      if (this.isPanning) {
        const rect = this.canvas.getBoundingClientRect();
        const sx = ((e.clientX - rect.left) / rect.width) * this.canvas.width;
        const sy = ((e.clientY - rect.top) / rect.height) * this.canvas.height;
        this.camX = this.panStart.camX - (sx - this.panStart.x) / this.zoom;
        this.camY = this.panStart.camY - (sy - this.panStart.y) / this.zoom;
        return;
      }
      if (!this.isPainting) return;
      if (this.activeTool.type !== 'terrain' && this.activeTool.type !== 'erase-obj') return;
      const { col, row } = this.getTileCoords(e);
      this.applyTool(col, row, false);
    });

    window.addEventListener('pointerup', () => {
      this.isPainting = false;
      this.isPanning = false;
    });

    document.querySelectorAll('.tool-btn').forEach((btn) => {
      btn.addEventListener('click', () => {
        document.querySelectorAll('.tool-btn').forEach((b) => b.classList.remove('active-tool'));
        btn.classList.add('active-tool');
        this.activeTool = { type: btn.dataset.tool, val: btn.dataset.val };
      });
    });

    document.getElementById('brush-size').addEventListener('input', (e) => {
      this.brushSize = Number(e.target.value);
    });

    document.getElementById('builder-hole-count').addEventListener('change', (e) => {
      this.setCourseHoleCount(Number(e.target.value));
    });

    document.getElementById('builder-par').addEventListener('change', (e) => {
      this.currentHole.par = Number(e.target.value);
    });

    document.getElementById('builder-prev-hole').onclick = () => this.switchHole(-1);
    document.getElementById('builder-next-hole').onclick = () => this.switchHole(1);

    // Variable Hole Size Controls
    document.getElementById('builder-size-preset')?.addEventListener('change', (e) => {
      if (!e.target.value) return;
      const [c, r] = e.target.value.split('x').map(Number);
      this.resizeCurrentHole(c, r);
      e.target.value = '';
    });

    document.getElementById('btn-resize-hole')?.addEventListener('click', () => {
      const c = Number(document.getElementById('builder-cols').value) || DEFAULT_GRID_COLS;
      const r = Number(document.getElementById('builder-rows').value) || DEFAULT_GRID_ROWS;
      this.resizeCurrentHole(c, r);
    });

    document.getElementById('btn-zoom-in')?.addEventListener('click', () => this.adjustZoom(0.15));
    document.getElementById('btn-zoom-out')?.addEventListener('click', () => this.adjustZoom(-0.15));
    document.getElementById('btn-zoom-fit')?.addEventListener('click', () => this.fitHoleToView());
  }

  startLoop() {
    const tick = (time) => {
      if (!document.getElementById('view-builder')?.classList.contains('hidden')) {
        this.render(time);
      }
      this.animId = requestAnimationFrame(tick);
    };
    this.animId = requestAnimationFrame(tick);
  }

  render(time = performance.now()) {
    if (this.dirtyTerrain || !this.terrainCache) {
      this.terrainCache = buildTerrainCache(this.currentHole.canvas_data);
      this.dirtyTerrain = false;
    }

    this.ctx.fillStyle = '#0c738a';
    this.ctx.fillRect(0, 0, this.canvas.width, this.canvas.height);

    this.ctx.save();
    this.ctx.scale(this.zoom, this.zoom);
    renderHoleScene(this.ctx, this.terrainCache, this.currentHole.canvas_data, {
      time,
      windX: 0.015,
      camX: this.camX,
      camY: this.camY,
      viewW: this.canvas.width / this.zoom,
      viewH: this.canvas.height / this.zoom,
      showGrid: true
    });
    this.ctx.restore();
  }
}
