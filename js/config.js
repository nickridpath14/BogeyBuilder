import { createClient } from 'https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2/+esm';

export const SUPABASE_URL = 'https://gmvzraptsqgkfcqhulbo.supabase.co';
export const SUPABASE_ANON_KEY = 'sb_publishable_nS5Hp4BMaqIELuteEAp00A_U3p42bag';

export const supabase = createClient(SUPABASE_URL, SUPABASE_ANON_KEY);

export const DEFAULT_GRID_COLS = 32;
export const DEFAULT_GRID_ROWS = 20;
export const TILE_SIZE = 32;
export const GRAVITY = 0.16;

// Terrain IDs & Physics Properties
export const TERRAIN = {
  0: { name: 'Water', color: '#159fb8', altColor: '#1cb4cc', friction: 0.82, bounce: 0.1, penalty: 0.5 },
  1: { name: 'Sand', color: '#ebd296', altColor: '#e0c482', friction: 0.84, bounce: 0.12, penalty: 0.62 },
  2: { name: 'Rough', color: '#397b3f', altColor: '#326e37', friction: 0.915, bounce: 0.3, penalty: 0.78 },
  3: { name: 'Fairway', color: '#56b347', altColor: '#4ca63e', friction: 0.955, bounce: 0.48, penalty: 1.0 },
  4: { name: 'Green', color: '#75db5c', altColor: '#6ad052', friction: 0.976, bounce: 0.42, penalty: 1.0 }
};

// Full Golf Bag: Driver, Woods, 3I-9I Irons, PW/GW/SW/LW Wedges, and Putter
export const CLUBS = [
  {
    id: 'driver',
    short: 'DR',
    category: 'wood',
    name: 'Driver',
    loftDeg: '10.5°',
    maxSpeed: 10.6,
    loftVz: 4.7,
    bounce: 0.56,
    windFactor: 0.88,
    sandSave: false,
    desc: 'Max tee distance, penetrating flight & big roll'
  },
  {
    id: 'wood3',
    short: '3W',
    category: 'wood',
    name: '3-Wood',
    loftDeg: '15°',
    maxSpeed: 9.5,
    loftVz: 4.9,
    bounce: 0.50,
    windFactor: 0.92,
    sandSave: false,
    desc: 'Long fairway wood with strong carry'
  },
  {
    id: 'wood5',
    short: '5W',
    category: 'wood',
    name: '5-Wood',
    loftDeg: '19°',
    maxSpeed: 8.6,
    loftVz: 5.2,
    bounce: 0.45,
    windFactor: 0.96,
    sandSave: false,
    desc: 'High-launching wood for long approaches'
  },
  {
    id: 'iron3',
    short: '3I',
    category: 'iron',
    name: '3-Iron',
    loftDeg: '21°',
    maxSpeed: 8.0,
    loftVz: 5.2,
    bounce: 0.42,
    windFactor: 0.95,
    sandSave: false,
    desc: 'Long driving iron with low-mid trajectory'
  },
  {
    id: 'iron4',
    short: '4I',
    category: 'iron',
    name: '4-Iron',
    loftDeg: '24°',
    maxSpeed: 7.4,
    loftVz: 5.4,
    bounce: 0.39,
    windFactor: 0.98,
    sandSave: false,
    desc: 'Long fairway iron with controlled rollout'
  },
  {
    id: 'iron5',
    short: '5I',
    category: 'iron',
    name: '5-Iron',
    loftDeg: '27°',
    maxSpeed: 6.8,
    loftVz: 5.5,
    bounce: 0.36,
    windFactor: 1.0,
    sandSave: false,
    desc: 'Versatile mid-long approach iron'
  },
  {
    id: 'iron6',
    short: '6I',
    category: 'iron',
    name: '6-Iron',
    loftDeg: '30°',
    maxSpeed: 6.2,
    loftVz: 5.7,
    bounce: 0.32,
    windFactor: 1.02,
    sandSave: false,
    desc: 'Reliable mid-iron for green approaches'
  },
  {
    id: 'iron7',
    short: '7I',
    category: 'iron',
    name: '7-Iron',
    loftDeg: '34°',
    maxSpeed: 5.6,
    loftVz: 5.9,
    bounce: 0.28,
    windFactor: 1.05,
    sandSave: false,
    desc: 'Crisp mid-short iron, soft green landing'
  },
  {
    id: 'iron8',
    short: '8I',
    category: 'iron',
    name: '8-Iron',
    loftDeg: '38°',
    maxSpeed: 5.0,
    loftVz: 6.0,
    bounce: 0.24,
    windFactor: 1.08,
    sandSave: false,
    desc: 'High-arcing scoring iron'
  },
  {
    id: 'iron9',
    short: '9I',
    category: 'iron',
    name: '9-Iron',
    loftDeg: '42°',
    maxSpeed: 4.5,
    loftVz: 6.1,
    bounce: 0.20,
    windFactor: 1.1,
    sandSave: false,
    desc: 'Precise short iron that holds the green'
  },
  {
    id: 'pw',
    short: 'PW',
    category: 'wedge',
    name: 'Pitching Wedge',
    loftDeg: '46°',
    maxSpeed: 4.0,
    loftVz: 6.2,
    bounce: 0.16,
    windFactor: 1.12,
    sandSave: false,
    desc: 'High pitch shot with minimal rollout'
  },
  {
    id: 'gw',
    short: 'GW',
    category: 'wedge',
    name: 'Gap Wedge',
    loftDeg: '52°',
    maxSpeed: 3.5,
    loftVz: 6.3,
    bounce: 0.13,
    windFactor: 1.15,
    sandSave: false,
    desc: 'Bridges pitching and sand wedge distances'
  },
  {
    id: 'sw',
    short: 'SW',
    category: 'wedge',
    name: 'Sand Wedge',
    loftDeg: '56°',
    maxSpeed: 3.0,
    loftVz: 6.2,
    bounce: 0.10,
    windFactor: 1.15,
    sandSave: true,
    desc: 'Escapes bunkers & heavy rough cleanly'
  },
  {
    id: 'lw',
    short: 'LW',
    category: 'wedge',
    name: 'Lob Wedge',
    loftDeg: '60°',
    maxSpeed: 2.3,
    loftVz: 6.7,
    bounce: 0.06,
    windFactor: 1.2,
    sandSave: true,
    desc: 'Sky-high flop shot, drops and stops dead'
  },
  {
    id: 'putter',
    short: 'PT',
    category: 'putter',
    name: 'Putter',
    loftDeg: '3°',
    maxSpeed: 7.2,
    loftVz: 0,
    bounce: 0.35,
    windFactor: 0,
    sandSave: false,
    desc: 'Smooth ground roll for greens & fringe'
  }
];

export const DEFAULT_GOLFER = {
  name: 'Rookie',
  skin: '#f2c29b',
  shirt: '#ef4444',
  hatStyle: 'cap', // 'cap' | 'visor' | 'straw' | 'none'
  hatColor: '#f8fafc',
  pants: '#1e293b'
};

export function getHoleDims(canvasData) {
  const grid = canvasData?.grid;
  const rows = Number(canvasData?.rows) || (Array.isArray(grid) && grid.length) || DEFAULT_GRID_ROWS;
  const cols = Number(canvasData?.cols) || (Array.isArray(grid?.[0]) && grid[0].length) || DEFAULT_GRID_COLS;
  return {
    cols,
    rows,
    width: cols * TILE_SIZE,
    height: rows * TILE_SIZE
  };
}
