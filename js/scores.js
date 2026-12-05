import { supabase } from './config.js';

const SCORES_STORAGE_PREFIX = 'bogey_builder_scores_';

let activeUserId = null;
let bestScores = { courses: {}, holes: {} };

function emptyScores() {
  return { courses: {}, holes: {} };
}

function loadLocalScores(userId) {
  try {
    const raw = localStorage.getItem(SCORES_STORAGE_PREFIX + userId);
    if (raw) {
      const parsed = JSON.parse(raw);
      return {
        courses: parsed?.courses || {},
        holes: parsed?.holes || {}
      };
    }
  } catch {
    // Ignore storage errors
  }
  return emptyScores();
}

function saveLocalScores(userId, scores) {
  try {
    localStorage.setItem(SCORES_STORAGE_PREFIX + userId, JSON.stringify(scores));
  } catch {
    // Ignore storage quota errors
  }
}

function mergeScoreMaps(a, b) {
  const merged = { courses: { ...(a?.courses || {}) }, holes: {} };
  for (const [cid, val] of Object.entries(b?.courses || {})) {
    const n = Number(val);
    if (n > 0 && (!merged.courses[cid] || n < merged.courses[cid])) {
      merged.courses[cid] = n;
    }
  }
  const allCourseIds = new Set([...Object.keys(a?.holes || {}), ...Object.keys(b?.holes || {})]);
  for (const cid of allCourseIds) {
    merged.holes[cid] = { ...(a?.holes?.[cid] || {}) };
    for (const [hNum, val] of Object.entries(b?.holes?.[cid] || {})) {
      const n = Number(val);
      if (n > 0 && (!merged.holes[cid][hNum] || n < merged.holes[cid][hNum])) {
        merged.holes[cid][hNum] = n;
      }
    }
  }
  return merged;
}

async function persistScoresToSupabase(user) {
  if (!user) return;
  saveLocalScores(user.id, bestScores);
  await supabase.auth.updateUser({
    data: { best_scores: bestScores }
  });
}

export async function syncScoresForUser(user, onUpdated = null) {
  if (!user) {
    activeUserId = null;
    bestScores = emptyScores();
    return bestScores;
  }

  activeUserId = user.id;
  const fromMeta = user.user_metadata?.best_scores || emptyScores();
  const fromLocal = loadLocalScores(user.id);
  bestScores = mergeScoreMaps(fromMeta, fromLocal);
  saveLocalScores(user.id, bestScores);

  // Also merge any historical full-course scorecards from Supabase
  try {
    const { data } = await supabase
      .from('scorecards')
      .select('course_id, total_strokes')
      .eq('player_id', user.id);

    if (Array.isArray(data) && data.length) {
      let changed = false;
      for (const row of data) {
        const cid = row.course_id;
        const tot = Number(row.total_strokes);
        if (cid && tot > 0 && (!bestScores.courses[cid] || tot < bestScores.courses[cid])) {
          bestScores.courses[cid] = tot;
          changed = true;
        }
      }
      if (changed) {
        saveLocalScores(user.id, bestScores);
        onUpdated?.();
      }
    }
  } catch {
    // Ignore if scorecards table is unavailable
  }

  return bestScores;
}

export function getCourseBest(courseId) {
  if (!courseId || !activeUserId) return null;
  const val = bestScores.courses?.[courseId];
  return typeof val === 'number' && val > 0 ? val : null;
}

export function getHoleBest(courseId, holeNumber) {
  if (!courseId || !activeUserId) return null;
  const val = bestScores.holes?.[courseId]?.[String(holeNumber)];
  return typeof val === 'number' && val > 0 ? val : null;
}

export async function recordHoleBest(user, courseId, holeNumber, strokes) {
  if (!user || !courseId || !strokes || strokes <= 0) {
    return { isNewBest: false, best: null };
  }
  if (!bestScores.holes[courseId]) bestScores.holes[courseId] = {};
  const key = String(holeNumber);
  const prev = bestScores.holes[courseId][key];
  const isNewBest = !prev || strokes < prev;
  if (isNewBest) {
    bestScores.holes[courseId][key] = strokes;
    await persistScoresToSupabase(user);
  }
  return { isNewBest, best: bestScores.holes[courseId][key] };
}

export async function recordCourseBest(user, courseId, totalStrokes) {
  if (!user || !courseId || !totalStrokes || totalStrokes <= 0) {
    return { isNewBest: false, best: null };
  }
  const prev = bestScores.courses[courseId];
  const isNewBest = !prev || totalStrokes < prev;
  if (isNewBest) {
    bestScores.courses[courseId] = totalStrokes;
    await persistScoresToSupabase(user);
  }
  return { isNewBest, best: bestScores.courses[courseId] };
}

export function formatScoreToPar(strokes, par) {
  if (strokes == null) return '--';
  if (!par) return `${strokes}`;
  const diff = strokes - par;
  const tag = diff === 0 ? 'E' : diff > 0 ? `+${diff}` : `${diff}`;
  return `${strokes} (${tag})`;
}
