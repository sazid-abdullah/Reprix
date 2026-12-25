// ══ STATE ════════════════════════════════════════════════════
// safeLoad wraps JSON.parse so that corrupted localStorage data (manual edits,
// browser bugs, version mismatches) never white-screens the app — it falls back
// to the supplied default and clears the broken key so future saves work cleanly.
const FITDASH_DEBUG = false; // flip to true during development for console diagnostics
function safeLoad(key, fallback) {
  try {
    const raw = localStorage.getItem(key);
    if(raw === null) return fallback;
    const parsed = JSON.parse(raw);
    if(fallback !== null && fallback !== undefined) {
      let valid = true;
      if(Array.isArray(fallback)) {
        valid = Array.isArray(parsed);
      } else if(typeof fallback === 'object') {
        valid = parsed !== null && typeof parsed === 'object' && !Array.isArray(parsed);
      } else if(typeof fallback === 'number') {
        valid = typeof parsed === 'number' && Number.isFinite(parsed);
      } else if(typeof fallback === 'string') {
        valid = typeof parsed === 'string';
      } else if(typeof fallback === 'boolean') {
        valid = typeof parsed === 'boolean';
      }
      if(!valid) {
        if(FITDASH_DEBUG) console.warn('fitdash: mismatched localStorage shape for key "' + key + '", resetting to default.');
        try { localStorage.removeItem(key); } catch(_) {}
        return fallback;
      }
    }
    return parsed;
  } catch(e) {
    if(FITDASH_DEBUG) console.warn('fitdash: corrupted localStorage key "' + key + '", resetting to default.', e);
    try { localStorage.removeItem(key); } catch(_) {}
    return fallback;
  }
}

let sessions    = safeLoad('fitdash_sessions', []);
let weights     = safeLoad('fitdash_weights',  []);
let prs         = safeLoad('fitdash_prs',      {});
let checklist   = safeLoad('fitdash_check',    {});
let cardioMins  = safeLoad('fitdash_cardio', 0);  // safeLoad handles JSON.parse; falls back to 0
if(typeof cardioMins !== 'number' || isNaN(cardioMins)) cardioMins = 0;  // corrupted value guard
let lastCardioReset = safeLoad('fitdash_cardio_week', '');
// Legacy calorie-tier plan ids ('1500', 'bd2000', ...) now map to the High-Volume recipe engine.
let activePlan  = safeLoad('fitdash_plan', 'hv') === 'ai' ? 'ai' : 'hv';
// Run any localStorage migrations (versioning) early on load.
function migrateStorage() {
  try {
    const CUR = 1; // current storage schema version
    const key = 'fitdash_data_version';
    const stored = parseInt(localStorage.getItem(key) || '0', 10) || 0;
    if(stored >= CUR) return;
    // Example migration placeholder(s):
    // if(stored < 1) { /* migrate older key shapes -> new keys */ }
    // After applying migrations, persist new version.
    localStorage.setItem(key, String(CUR));
    if(FITDASH_DEBUG) console.log('fitdash: storage migrated to version', CUR);
  } catch(err) {
    if(FITDASH_DEBUG) console.warn('fitdash: migration failed', err);
  }
}
migrateStorage();

// Mobile quick actions
function mobileLogFood() {
  const res = typeof openNutritionTab === 'function'
    ? openNutritionTab('log')
    : (typeof showPage === 'function' ? showPage('nutrition') : undefined);
  setTimeout(() => {
    const el = document.getElementById('food-name-input') || document.getElementById('cal-tracker-content');
    if(el) {
      if(typeof el.scrollIntoView === 'function') {
        el.scrollIntoView({ behavior: 'smooth', block: 'center' });
      }
      if(el.id === 'food-name-input' && typeof el.focus === 'function') {
        try { el.focus({ preventScroll: true }); } catch(_) {}
      }
    }
  }, 140);
  return res;
}

function mobileStartWorkout() {
  showPage('training');
  setTimeout(() => { window.scrollTo({ top: 0, behavior: 'smooth' }); }, 80);
}

function mobileOpenPlan() { showPage('nutrition'); setTimeout(() => { const el = document.getElementById('plan-' + activePlan) || document.getElementById('plan-hv'); if(el) el.scrollIntoView({behavior:'smooth', block:'center'}); }, 140); }

// save() wraps setItem so a full localStorage (QuotaExceededError) is surfaced
// to the user rather than silently dropped. This is the single write path for
// all fitdash data — every other caller goes through here.
function save(key, val) {
  try {
    const raw = JSON.stringify(val);
    const prev = localStorage.getItem(key);
    localStorage.setItem(key, raw);
    // Debounced cloud sync when signed in (js/firebase-sync.js); a no-op in Local Mode. Unchanged
    // re-saves (e.g. at startup) are not edits, so they must not beat newer changes from other devices.
    if(prev !== raw && typeof fitdashCloudOnSave === 'function') fitdashCloudOnSave(key, prev, raw);
    return true;
  } catch(e) {
    if(e.name === 'QuotaExceededError' || e.name === 'NS_ERROR_DOM_QUOTA_REACHED') {
      alert('Storage full — your device has no space left for new data.\nTry exporting your history (Progress → Export CSV) then clearing old sessions.');
    } else {
      if(FITDASH_DEBUG) console.error('fitdash: localStorage write failed for key "' + key + '"', e);
    }
    return false;
  }
}

/**
 * Parse a stored YYYY-MM-DD date string in LOCAL time instead of UTC.
 * new Date("2026-07-30") is treated as UTC midnight, which shifts the date
 * backward one day for users in timezones behind UTC (e.g. the Americas, Bangladesh).
 * Using new Date(y, m-1, d) always constructs a local-midnight date.
 */
function parseLocalDate(str) {
  if(!str) return new Date();
  if(str instanceof Date || Object.prototype.toString.call(str) === '[object Date]') {
    const t = typeof str.getTime === 'function' ? str.getTime() : NaN;
    return Number.isFinite(t) ? new Date(t) : new Date();
  }
  if(typeof str !== 'string') return new Date();
  const trimmed = str.trim();
  if(!trimmed) return new Date();
  const match = /^(\d{4})-(\d{1,2})-(\d{1,2})$/.exec(trimmed);
  if(match) {
    const y = Number(match[1]);
    const m = Number(match[2]);
    const d = Number(match[3]);
    const parsed = new Date(y, m - 1, d);
    return Number.isFinite(parsed.getTime()) ? parsed : new Date();
  }
  const fallbackDate = new Date(trimmed);
  return Number.isFinite(fallbackDate.getTime()) ? fallbackDate : new Date();
}

/**
 * Escape HTML special characters to prevent XSS when rendering user input.
 */
function escapeHtml(str) {
  if(!str) return '';
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

/**
 * Returns a YYYY-MM-DD string in LOCAL time.
 * new Date().toISOString().split('T')[0] returns the UTC date — which for
 * UTC+6 (Bangladesh) can be one calendar day behind the local date during
 * morning hours, mis-filing sessions and breaking the streak tracker.
 */
function getLocalDateStr() {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,'0')}-${String(d.getDate()).padStart(2,'0')}`;
}

// ══ THEME SYSTEM ══════════════════════════════════════════
function syncThemeColorMeta(t) {
  const meta = document.querySelector('meta[name="theme-color"]');
  if(meta) {
    const color = typeof getActiveThemeMetaColor === 'function'
      ? getActiveThemeMetaColor(t)
      : (t === 'light' ? '#f5f5f8' : '#0b0d13');
    meta.setAttribute('content', color);
  }
}
function initTheme() {
  const t = safeLoad('fitdash_theme', 'dark');
  document.documentElement.dataset.theme = t;
  syncThemeColorMeta(t);
  updateThemeBtn(t);
}
function toggleTheme() {
  const t = document.documentElement.dataset.theme === 'dark' ? 'light' : 'dark';
  document.documentElement.dataset.theme = t;
  syncThemeColorMeta(t);
  save('fitdash_theme', t);
  updateThemeBtn(t);
  if(typeof applyCustomTheme === 'function') applyCustomTheme(t);
  if(typeof renderAllVisibleCharts === 'function') renderAllVisibleCharts();
}
function updateThemeBtn(t) {
  const btn = document.getElementById('theme-toggle-btn');
  if(btn) btn.innerHTML = t === 'dark' ? '🌙 Dark' : '☀️ Light';
  const navBtn = document.getElementById('nav-theme-btn');
  if(navBtn) navBtn.textContent = t === 'dark' ? '🌙' : '☀️';
}
initTheme();

// ══ SOUND & VIBRATION ════════════════════════════════════════
let soundEnabled = safeLoad('fitdash_sound', true);
let hapticsEnabled = safeLoad('fitdash_haptics', true);

function initDeviceSettings() {
  updateDeviceSettingsUI();
}

function toggleSound() {
  soundEnabled = !soundEnabled;
  save('fitdash_sound', soundEnabled);
  updateDeviceSettingsUI();
  if (soundEnabled) playSound();
}

function toggleHaptics() {
  hapticsEnabled = !hapticsEnabled;
  save('fitdash_haptics', hapticsEnabled);
  updateDeviceSettingsUI();
  if (hapticsEnabled) playHaptic();
}

function updateDeviceSettingsUI() {
  const sBtn = document.getElementById('sound-toggle-btn');
  if(sBtn) sBtn.innerHTML = soundEnabled ? '🔊 On' : '🔇 Off';
  const hBtn = document.getElementById('haptic-toggle-btn');
  if(hBtn) hBtn.innerHTML = hapticsEnabled ? '📳 On' : '📴 Off';
}

let _fitdashAudioCtx = null;

function playSound() {
  if (!soundEnabled) return;
  try {
    const AudioCtx = window.AudioContext || window.webkitAudioContext;
    if (!AudioCtx) return;
    if (!_fitdashAudioCtx || _fitdashAudioCtx.state === 'closed') {
      _fitdashAudioCtx = new AudioCtx();
    }
    if (_fitdashAudioCtx.state === 'suspended') {
      _fitdashAudioCtx.resume().catch(() => {});
    }
    const ctx = _fitdashAudioCtx;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(800, ctx.currentTime);
    osc.frequency.exponentialRampToValueAtTime(1200, ctx.currentTime + 0.1);
    gain.gain.setValueAtTime(0, ctx.currentTime);
    gain.gain.linearRampToValueAtTime(0.3, ctx.currentTime + 0.05);
    gain.gain.exponentialRampToValueAtTime(0.01, ctx.currentTime + 0.3);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start();
    osc.stop(ctx.currentTime + 0.3);
  } catch(e) { /* ignore */ }
}

function playHaptic() {
  if (!hapticsEnabled) return;
  if ('vibrate' in navigator) {
    try { navigator.vibrate(50); } catch(e) { /* ignore */ }
  }
}
initDeviceSettings();