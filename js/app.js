import { supabase, getHoleDims } from './config.js';
import { initAuthUI, isMfaVerified } from './auth.js';
import { GolfGame } from './game.js';
import { CourseBuilder } from './builder.js';
import { getLocalOfficialCourses } from './officialCourses.js';
import { initGolferUI, syncGolferForUser } from './golfer.js';
import { buildTerrainCache, renderHoleScene } from './renderer.js';
import {
  syncScoresForUser,
  getCourseBest,
  getHoleBest,
  recordHoleBest,
  recordCourseBest,
  formatScoreToPar
} from './scores.js';

let currentUser = null;
let activeCourse = null;
let activeHoles = [];
let activeHoleIdx = 0;
let roundStrokes = [];
let returnToBuilderAfterTest = false;
let isFullCourseRun = false;

const views = {
  auth: document.getElementById('view-auth-gate'),
  browser: document.getElementById('view-browser'),
  play: document.getElementById('view-play'),
  builder: document.getElementById('view-builder')
};

function showView(name) {
  Object.entries(views).forEach(([k, el]) => el.classList.toggle('hidden', k !== name));
  if (name !== 'play') game.stop();
}

// Initialize Game, Course Painter & Golfer Customizer
const game = new GolfGame(document.getElementById('game-canvas'), handleHoleComplete);
const builder = new CourseBuilder(document.getElementById('builder-canvas'));
initGolferUI();

// Check session and initialize UI when page loads
supabase.auth.getSession().then(({ data }) => {
  const user = data?.session?.user;
  
  if (user) {
    // Already authenticated - setup logged-in state
    currentUser = user;
    isMfaVerified = true;
    
    syncGolferForUser(user);
    showView('browser');
    
    const headerNav = document.getElementById('header-nav');
    if (headerNav) {
      headerNav.classList.remove('hidden');
      headerNav.classList.add('flex');
      document.getElementById('user-email-label').textContent = user.email;
    }
  } else {
    // Not authenticated - show login UI
    syncGolferForUser(null);
    
    const headerNav = document.getElementById('header-nav');
    if (headerNav) {
      headerNav.classList.add('hidden');
      headerNav.classList.remove('flex');
    }
    
    showView('auth');
  }
});

// Initialize Auth UI handlers (event listeners for buttons)
initAuthUI((user) => {
  console.log('Auth callback triggered with user:', !!user);
  currentUser = user;
  const headerNav = document.getElementById('header-nav');

  if (user && isMfaVerified) {
    syncGolferForUser(user);
    headerNav.classList.remove('hidden');
    headerNav.classList.add('flex');
    document.getElementById('user-email-label').textContent = user.email;
    showView('browser');
    await syncScoresForUser(user, () => {
      if (!views.browser.classList.contains('hidden')) loadCourses();
    });
    loadCourses();
  } else {
    console.log('No authenticated user from auth callback');
    syncGolferForUser(null);
    await syncScoresForUser(null);
    headerNav.classList.add('hidden');
    headerNav.classList.remove('flex');
    document.getElementById('course-preview-modal').classList.add('hidden');
    document.getElementById('golfer-modal').classList.add('hidden');
    document.getElementById('official-courses-grid').innerHTML = '';
    document.getElementById('community-courses-grid').innerHTML = '';
    showView('auth');
  }
});

// Navigation Buttons
document.getElementById('nav-courses').onclick = () => {
  if (!requireAuth()) return;
  showView('browser');
  loadCourses();
};
document.getElementById('nav-builder').onclick = () => {
  if (!requireAuth()) return;
  showView('builder');
};
document.getElementById('nav-play-courses').onclick = () => {
  if (!requireAuth()) return;
  if (views.play.classList.contains('hidden')) {
    showView('play');
  }
};
document.getElementById('back-to-home').onclick = () => {
  // go back to courses view from play or builder
};
document.getElementById('btn-create-course').onclick = () => {
  showView('builder');
};

// Navigation Buttons - Helper Functions
function requireAuth() {
  if (isAuthenticated()) return true;
  document.getElementById('header-nav').classList.add('hidden');
  document.getElementById('header-nav').classList.remove('flex');
  showView('auth');
  return false;
}

function isAuthenticated() {
  return !!(currentUser && isMfaVerified);
}

// Export for external access if needed
window.handleHoleComplete = async (score, round) => {
  try {
    const holeBest = await getHoleBest(activeCourse.id, activeHoles[activeHoleIdx], currentUser.email);
    if (holeBest <= score) {
      const result = await recordHoleBest(activeCourse.id, activeHoles[activeHoleIdx], score, currentUser.email);
      document.getElementById('btn-back').disabled = false;
      showResult(score, holeBest, result, async () => {
        roundStrokes.push({ course: 'custom', strokes: 0 });
        returnToBuilderAfterTest = true;
        isFullCourseRun = false;
        stopGame();
        showResult(score, holeBest);
      });
    } else {
      showResult(score, holeBest);
    }
  } catch (e) {
    console.error(e);
  }
};

function stopGame() {
  if (game) game.stop();
}

window.stopGame = stopGame;

function loadCourses() {
  const courses = getLocalOfficialCourses();
  const previewContainer = document.getElementById('course-preview-modal');
  const grid = previewContainer ? previewContainer.querySelector('.courses-grid') : null;

  if (!grid) return;

  function clearGrid() {
    grid.innerHTML = '';
  }

  function addCourse(official) {
    if (official.name === 'placeholder') return;

    const card = document.createElement('div');
    card.className = 'border border-slate-700 rounded-lg p-3 cursor-pointer hover:border-emerald-500 transition';
    card.onclick = () => {
      if (!requireAuth()) return;
      activeCourse = official;
      showView('play');
      const canvas = document.getElementById('game-canvas');
      buildTerrainCache();
      renderHoleScene(activeHoles[activeHoleIdx]);
    };

    card.innerHTML = `
      <div class="font-bold text-emerald-400">${official.name}</div>
      <div class="text-xs text-slate-400 mt-1">
        ${official.holes} holes &bull; Par ${official.par} &bull; Yards: ${official.yards}
      </div>`;

    grid.appendChild(card);
  }

  if (activeCourse && activeCourse.source === 'local') {
    // Custom course already loaded
  } else {
    clearGrid();
    courses.forEach(addCourse);
  }
}

function getLocalOfficialCourses() {
  return [
    // Add your official courses here
  ];
}
