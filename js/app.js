import { supabase, getHoleDims } from './config.js';
import { initAuthUI, checkInitialSession, isMfaVerified } from './auth.js';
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
  Object.entries(views).forEach(([k, el]) => {
    if (el) el.classList.toggle('hidden', k !== name);
  });
  if (name !== 'play') game.stop();
}

// Initialize Game, Course Painter & Golfer Customizer
const game = new GolfGame(document.getElementById('game-canvas'), handleHoleComplete);
const builder = new CourseBuilder(document.getElementById('builder-canvas'));
initGolferUI();

async function applyAuthState(user) {
  currentUser = user;
  const headerNav = document.getElementById('header-nav');

  if (user && isMfaVerified) {
    syncGolferForUser(user);
    if (headerNav) {
      headerNav.classList.remove('hidden');
      headerNav.classList.add('flex');
      const emailLabel = document.getElementById('user-email-label');
      if (emailLabel) emailLabel.textContent = user.email;
    }
    showView('browser');
    await syncScoresForUser(user, () => {
      if (views.browser && !views.browser.classList.contains('hidden')) loadCourses();
    });
    loadCourses();
  } else {
    syncGolferForUser(null);
    await syncScoresForUser(null);
    if (headerNav) {
      headerNav.classList.add('hidden');
      headerNav.classList.remove('flex');
    }
    document.getElementById('course-preview-modal')?.classList.add('hidden');
    document.getElementById('golfer-modal')?.classList.add('hidden');
    const officialGrid = document.getElementById('official-courses-grid');
    const communityGrid = document.getElementById('community-courses-grid');
    if (officialGrid) officialGrid.innerHTML = '';
    if (communityGrid) communityGrid.innerHTML = '';
    document.getElementById('auth-card')?.classList.remove('hidden');
    showView('auth');
  }
}

// Initialize Auth UI handlers (event listeners for buttons)
initAuthUI((user) => {
  console.log('Auth callback triggered with user:', !!user);
  void applyAuthState(user);
});

// Logout handler if button exists
const btnLogout = document.getElementById('btn-logout');
if (btnLogout) {
  btnLogout.onclick = async () => {
    await supabase.auth.signOut();
    await applyAuthState(null);
  };
}

// Check session and initialize UI when page loads
(async () => {
  const session = await checkInitialSession();
  if (session?.user) {
    await applyAuthState(session.user);
  } else {
    await applyAuthState(null);
  }
})();

// Navigation Buttons
const navCourses = document.getElementById('nav-courses');
if (navCourses) {
  navCourses.onclick = () => {
    if (!requireAuth()) return;
    showView('browser');
    loadCourses();
  };
}

const navBuilder = document.getElementById('nav-builder');
if (navBuilder) {
  navBuilder.onclick = () => {
    if (!requireAuth()) return;
    showView('builder');
  };
}

const navPlayCourses = document.getElementById('nav-play-courses');
if (navPlayCourses) {
  navPlayCourses.onclick = () => {
    if (!requireAuth()) return;
    if (views.play && views.play.classList.contains('hidden')) {
      showView('play');
    }
  };
}

const backToHome = document.getElementById('back-to-home');
if (backToHome) {
  backToHome.onclick = () => {
    if (!requireAuth()) return;
    showView('browser');
    loadCourses();
  };
}

const btnCreateCourse = document.getElementById('btn-create-course');
if (btnCreateCourse) {
  btnCreateCourse.onclick = () => {
    if (!requireAuth()) return;
    showView('builder');
  };
}

// Navigation Buttons - Helper Functions
function requireAuth() {
  if (isAuthenticated()) return true;
  const headerNav = document.getElementById('header-nav');
  if (headerNav) {
    headerNav.classList.add('hidden');
    headerNav.classList.remove('flex');
  }
  document.getElementById('auth-card')?.classList.remove('hidden');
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
      const btnBack = document.getElementById('btn-back');
      if (btnBack) btnBack.disabled = false;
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