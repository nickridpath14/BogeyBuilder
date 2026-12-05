import { supabase, DEFAULT_GOLFER } from './config.js';
import { drawGolferSprite } from './renderer.js';

const STORAGE_KEY_PREFIX = 'bogey_builder_golfer_';

let activeGolfer = { ...DEFAULT_GOLFER };
let currentUserRef = null;
let previewAnimId = null;

function loadFromStorage(userId) {
  try {
    const raw = localStorage.getItem(STORAGE_KEY_PREFIX + userId);
    if (raw) return { ...DEFAULT_GOLFER, ...JSON.parse(raw) };
  } catch {
    // Ignore invalid storage
  }
  return { ...DEFAULT_GOLFER };
}

function saveToStorage(userId, golfer) {
  try {
    localStorage.setItem(STORAGE_KEY_PREFIX + userId, JSON.stringify(golfer));
  } catch {
    // Ignore storage quota errors
  }
}

export function getActiveGolfer() {
  return activeGolfer;
}

export function syncGolferForUser(user) {
  currentUserRef = user;
  if (user) {
    const fromMeta = user.user_metadata?.golfer;
    const fromLocal = loadFromStorage(user.id);
    const defaultName = user.user_metadata?.username || user.email?.split('@')[0] || DEFAULT_GOLFER.name;
    activeGolfer = {
      ...DEFAULT_GOLFER,
      name: defaultName,
      ...fromLocal,
      ...(fromMeta || {})
    };
    saveToStorage(user.id, activeGolfer);
  } else {
    activeGolfer = { ...DEFAULT_GOLFER };
  }
  updateHeaderGolferLabel();
  return activeGolfer;
}

function updateHeaderGolferLabel() {
  const el = document.getElementById('golfer-btn-label');
  if (el) el.textContent = activeGolfer.name || 'Golfer';
}

export function initGolferUI(onGolferChange) {
  const modal = document.getElementById('golfer-modal');
  const previewCanvas = document.getElementById('golfer-preview-canvas');
  const previewCtx = previewCanvas.getContext('2d');
  previewCtx.imageSmoothingEnabled = false;

  const nameInput = document.getElementById('golfer-name');
  const skinSelect = document.getElementById('golfer-skin');
  const shirtSelect = document.getElementById('golfer-shirt');
  const hatStyleSelect = document.getElementById('golfer-hat-style');
  const hatColorSelect = document.getElementById('golfer-hat-color');
  const pantsSelect = document.getElementById('golfer-pants');
  const statusEl = document.getElementById('golfer-status');
  const saveBtn = document.getElementById('btn-golfer-save');

  function readDraftFromInputs() {
    return {
      name: nameInput.value.trim() || DEFAULT_GOLFER.name,
      skin: skinSelect.value,
      shirt: shirtSelect.value,
      hatStyle: hatStyleSelect.value,
      hatColor: hatColorSelect.value,
      pants: pantsSelect.value
    };
  }

  function populateInputs(golfer) {
    nameInput.value = golfer.name || DEFAULT_GOLFER.name;
    skinSelect.value = golfer.skin || DEFAULT_GOLFER.skin;
    shirtSelect.value = golfer.shirt || DEFAULT_GOLFER.shirt;
    hatStyleSelect.value = golfer.hatStyle || DEFAULT_GOLFER.hatStyle;
    hatColorSelect.value = golfer.hatColor || DEFAULT_GOLFER.hatColor;
    pantsSelect.value = golfer.pants || DEFAULT_GOLFER.pants;
  }

  function renderPreview(time = 0) {
    if (modal.classList.contains('hidden')) return;
    const draft = readDraftFromInputs();
    previewCtx.clearRect(0, 0, previewCanvas.width, previewCanvas.height);

    previewCtx.fillStyle = '#4ca53e';
    previewCtx.fillRect(0, 0, previewCanvas.width, previewCanvas.height);
    previewCtx.fillStyle = '#6ad052';
    previewCtx.fillRect(10, previewCanvas.height - 34, previewCanvas.width - 20, 24);

    const swing = Math.sin(time * 0.004) * 0.45;
    drawGolferSprite(previewCtx, previewCanvas.width / 2, previewCanvas.height / 2 + 10, draft, {
      scale: 3,
      swingPhase: swing,
      time
    });

    previewAnimId = requestAnimationFrame(renderPreview);
  }

  document.getElementById('btn-golfer-open').onclick = () => {
    if (!currentUserRef) return;
    populateInputs(activeGolfer);
    statusEl.textContent = '';
    statusEl.className = 'text-xs text-emerald-400 min-h-[1rem]';
    modal.classList.remove('hidden');
    cancelAnimationFrame(previewAnimId);
    previewAnimId = requestAnimationFrame(renderPreview);
  };

  document.getElementById('btn-golfer-close').onclick = () => {
    cancelAnimationFrame(previewAnimId);
    modal.classList.add('hidden');
  };

  saveBtn.onclick = async () => {
    if (!currentUserRef) {
      statusEl.className = 'text-xs text-rose-400 min-h-[1rem]';
      statusEl.textContent = 'You must be signed in to save your golfer.';
      return;
    }

    const updated = readDraftFromInputs();
    saveBtn.disabled = true;
    statusEl.className = 'text-xs text-amber-300 min-h-[1rem]';
    statusEl.textContent = `Saving golfer to ${currentUserRef.email}...`;

    const { error } = await supabase.auth.updateUser({
      data: { golfer: updated }
    });

    saveBtn.disabled = false;
    if (error) {
      statusEl.className = 'text-xs text-rose-400 min-h-[1rem]';
      statusEl.textContent = `Could not save golfer to your account: ${error.message}`;
      return;
    }

    activeGolfer = updated;
    saveToStorage(currentUserRef.id, updated);
    updateHeaderGolferLabel();
    statusEl.className = 'text-xs text-emerald-400 min-h-[1rem]';
    statusEl.textContent = `Saved to ${currentUserRef.email}!`;

    onGolferChange?.(activeGolfer);
    setTimeout(() => {
      cancelAnimationFrame(previewAnimId);
      modal.classList.add('hidden');
    }, 550);
  };

  updateHeaderGolferLabel();
}
