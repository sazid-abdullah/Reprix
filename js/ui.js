// ══ NAV ══════════════════════════════════════════════════════

let undoTimeout;
function showUndoToast(msg, onUndo) {
  const toast = document.getElementById('undo-toast');
  if(!toast) return;
  document.getElementById('undo-text').textContent = msg;
  const btn = document.getElementById('undo-btn');
  btn.onclick = () => {
    clearTimeout(undoTimeout);
    toast.style.bottom = '-100px';
    onUndo();
  };
  toast.style.bottom = 'max(20px, calc(env(safe-area-inset-bottom, 0px) + 16px))';
  clearTimeout(undoTimeout);
  undoTimeout = setTimeout(() => { toast.style.bottom = '-100px'; }, 5000);
}
// ══ LEFT DRAWER ════════════════════════════════════════════════
const _MAIN_PAGES = ['dashboard', 'training', 'nutrition', 'progress', 'settings'];

function _syncAIBubbleVisibility(pageId) {
  const aiBubble = document.getElementById('ai-chat-bubble');
  if (!aiBubble) return;
  const id = pageId !== undefined ? pageId : (typeof activePageId !== 'undefined' ? activePageId : 'dashboard');
  const woOverlay = document.getElementById('workout-overlay');
  const drawer = document.getElementById('left-nav-drawer');
  const aiPanel = document.getElementById('ai-chat-panel');
  const woOpen = _isShown(woOverlay);
  const drawerOpen = Boolean(drawer && drawer.classList && drawer.classList.contains('open'));
  const chatOpen = Boolean(aiPanel && aiPanel.classList && aiPanel.classList.contains('open'));
  if (_MAIN_PAGES.includes(id) && !woOpen && !drawerOpen && !chatOpen) {
    aiBubble.style.display = 'flex';
  } else if (woOpen || drawerOpen || !_MAIN_PAGES.includes(id)) {
    aiBubble.style.display = 'none';
  } else if (chatOpen) {
    aiBubble.style.display = '';
  }
}

function openLeftDrawer() {
  document.getElementById('left-nav-backdrop').classList.add('open');
  document.getElementById('left-nav-drawer').classList.add('open');
  const aiBubble = document.getElementById('ai-chat-bubble');
  if (aiBubble) aiBubble.style.display = 'none';
  notifyAppContextChange();
}

function closeLeftDrawer() {
  document.getElementById('left-nav-backdrop').classList.remove('open');
  document.getElementById('left-nav-drawer').classList.remove('open');
  _syncAIBubbleVisibility();
  notifyAppContextChange();
}

document.addEventListener('keydown', (e) => {
  if (e.key !== 'Escape') return;
  const chat = document.getElementById('ai-chat-panel');
  if (chat && chat.classList && chat.classList.contains('open')) {
    e.stopImmediatePropagation();
    if (typeof toggleChat === 'function') {
      toggleChat();
    } else {
      chat.classList.remove('open');
      const aiBubble = document.getElementById('ai-chat-bubble');
      if (aiBubble && aiBubble.classList) aiBubble.classList.remove('hidden');
    }
    _syncAIBubbleVisibility();
    notifyAppContextChange();
  }
}, { capture: true });

document.addEventListener('keydown', (e) => {
  if (e.key === 'Escape') closeLeftDrawer();
});

// ══ ANDROID HARDWARE BACK ══════════════════════════════════════
function _isShown(el) {
  if (!el) return false;
  if (el.classList && typeof el.classList.contains === 'function' && el.classList.contains('open')) return true;
  return Boolean(el.style && (el.style.display === 'flex' || el.style.display === 'block'));
}
function _hideFallbackModal(el) {
  if (!el) return;
  if (el.classList && typeof el.classList.remove === 'function') el.classList.remove('open');
  if (el.style) el.style.display = 'none';
}
const _backModals = [
  ['ndb-recipe-detail-modal', el => { if (typeof closeMealDbRecipeDetail === 'function') closeMealDbRecipeDetail(); else _hideFallbackModal(el); }],
  ['form-guide-modal',        el => { if (typeof closeFormGuide === 'function') closeFormGuide(); else _hideFallbackModal(el); }],
  ['mealdb-explorer-modal',   el => { if (typeof closeMealDbExplorerModal === 'function') closeMealDbExplorerModal(); else _hideFallbackModal(el); }],
  ['food-search-modal',       el => { if (typeof closeFoodSearchModal === 'function') closeFoodSearchModal(); else _hideFallbackModal(el); }],
  ['exercise-library-modal',  el => { if (typeof closeExerciseLibraryModal === 'function') closeExerciseLibraryModal(); else _hideFallbackModal(el); }],
  ['swap-modal',              el => { if (typeof closeSwapModal === 'function') closeSwapModal(); else _hideFallbackModal(el); }],
  ['move-modal',              el => { el.style.display = 'none'; }],
  ['share-modal',             el => { if (typeof closeShareCard === 'function') closeShareCard(); else _hideFallbackModal(el); }],
  ['auth-modal',              el => { if (typeof closeAuthModal === 'function') closeAuthModal(); else _hideFallbackModal(el); }],
  ['privacy-modal',           el => { if (typeof closePrivacyModal === 'function') closePrivacyModal(); else _hideFallbackModal(el); }],
  ['recovery-modal',          el => { if (typeof closeRecoveryModal === 'function') closeRecoveryModal(); else _hideFallbackModal(el); }],
  ['preworkout-modal',        el => { if (typeof closePreWorkout === 'function') closePreWorkout(); else _hideFallbackModal(el); }],
  ['modal',                   el => { if (typeof closeModal === 'function') closeModal(); else _hideFallbackModal(el); }],
  ['guide-modal',             el => { el.style.display = 'none'; }],
];
function handleAppBack() {
  if (_isShown(document.getElementById('onboarding-modal'))) return true; // required setup: swallow Back
  const drawer = document.getElementById('left-nav-drawer');
  if (drawer && drawer.classList.contains('open')) { closeLeftDrawer(); return true; }
  const chat = document.getElementById('ai-chat-panel');
  if (chat && chat.classList.contains('open')) {
    if (typeof toggleChat === 'function') {
      toggleChat();
    } else {
      chat.classList.remove('open');
      const aiBubble = document.getElementById('ai-chat-bubble');
      if (aiBubble && aiBubble.classList) aiBubble.classList.remove('hidden');
    }
    _syncAIBubbleVisibility();
    notifyAppContextChange();
    return true;
  }
  for (const [id, close] of _backModals) {
    const el = document.getElementById(id);
    if (_isShown(el)) {
      try { close(el); } catch (e) { _hideFallbackModal(el); }
      _syncAIBubbleVisibility();
      notifyAppContextChange();
      return true;
    }
  }
  if (_isShown(document.getElementById('postworkout-modal')) && typeof discardWorkout === 'function') {
    discardWorkout(); // confirms before dropping unsaved results
    _syncAIBubbleVisibility();
    notifyAppContextChange();
    return true;
  }
  const woOverlay = document.getElementById('workout-overlay');
  if (woOverlay && woOverlay.style.display === 'block' && typeof toggleExitPanel === 'function') {
    toggleExitPanel(); // opens the Save / Discard confirmation, or cancels it on a second press
    notifyAppContextChange();
    return true;
  }
  if (activePageId !== 'dashboard') { showPage('dashboard'); return true; }
  return false;
}

const _capApp = window.Capacitor?.Plugins?.App;
if (_capApp && typeof _capApp.addListener === 'function') {
  _capApp.addListener('backButton', () => { if (!handleAppBack()) _capApp.exitApp(); });
} else {
  document.addEventListener('backbutton', (e) => {
    e.preventDefault();
    if (!handleAppBack() && navigator.app && navigator.app.exitApp) navigator.app.exitApp();
  }, false);
  // Keep one dummy history entry on top so Back fires popstate instead of leaving the app.
  const _armBackTrap = () => {
    if (!(history.state && history.state.fdBackTrap)) {
      try { history.pushState({ fdBackTrap: true }, ''); } catch (e) { /* ignore */ }
    }
  };
  window.addEventListener('popstate', () => {
    if (handleAppBack()) _armBackTrap();
    else history.back();
  });
  _armBackTrap();
  ['pointerdown', 'keydown'].forEach(t => document.addEventListener(t, _armBackTrap, { once: true, capture: true }));
}

// Cache static NodeLists once — avoids repeated querySelectorAll on every navigation.
const _cachedPages = document.querySelectorAll('.page');
const _cachedTabs  = document.querySelectorAll('.nav-tab');
const _cachedDrawerTabs = document.querySelectorAll('.drawer-nav-item');
const _tabMap = { dashboard:0, training:1, nutrition:2, progress:3, settings:4 };
const _titleMap = { dashboard:'Dashboard', training:'Training', nutrition:'Nutrition', progress:'Progress', settings:'Settings' };
let activePageId = 'dashboard'; // tracks current page without DOM queries
const NUTRITION_TABS = ['log', 'recipes', 'builder'];
const SETTINGS_TABS = ['profile', 'personalize', 'integrations', 'data'];
let activeSettingsTab = 'profile';
const _SETTINGS_ANCHOR_TABS = {
  's-ai': 'integrations',
  's-account': 'integrations',
  's-health': 'integrations',
  's-personalize': 'personalize',
  's-reminders': 'personalize',
  's-goals': 'profile',
  's-schedule': 'profile',
  's-week-plan': 'profile',
};

const UI_PREFS_STORAGE_KEY = 'fitdash_ui_prefs';
const UI_PREF_CALORIE_MODES = ['remaining', 'consumed', 'percent'];
const UI_PREF_DENSITIES = ['comfortable', 'compact'];
const UI_PREF_MICRO_OPTIONS = [
  { key: 'fiber_g', label: 'Fiber' },
  { key: 'sodium_mg', label: 'Sodium' },
  { key: 'potassium_mg', label: 'Potassium' },
  { key: 'calcium_mg', label: 'Calcium' },
  { key: 'iron_mg', label: 'Iron' },
  { key: 'magnesium_mg', label: 'Magnesium' },
  { key: 'zinc_mg', label: 'Zinc' },
  { key: 'phosphorus_mg', label: 'Phosphorus' },
  { key: 'folate_mcg', label: 'Folate' },
  { key: 'vitamin_a_mcg', label: 'Vitamin A' },
  { key: 'vitamin_c_mg', label: 'Vitamin C' },
  { key: 'vitamin_d_mcg', label: 'Vitamin D' },
  { key: 'vitamin_e_mg', label: 'Vitamin E' },
  { key: 'vitamin_k_mcg', label: 'Vitamin K' },
  { key: 'vitamin_b12_mcg', label: 'Vitamin B12' },
];
const _UI_PREF_MICRO_KEYS = new Set(UI_PREF_MICRO_OPTIONS.map(o => o.key));
const DEFAULT_UI_PREFS = Object.freeze({
  calorieDisplay: 'remaining',
  defaultNutritionTab: 'log',
  density: 'comfortable',
  showQuickPicker: true,
  showMoreTools: true,
  showSatietyTips: true,
  pinnedMicros: Object.freeze(['fiber_g', 'sodium_mg', 'potassium_mg', 'iron_mg', 'vitamin_d_mcg']),
});

function _sanitizeUIPrefs(raw) {
  const src = (raw && typeof raw === 'object' && !Array.isArray(raw)) ? raw : {};
  const calorieDisplay = UI_PREF_CALORIE_MODES.includes(src.calorieDisplay)
    ? src.calorieDisplay
    : DEFAULT_UI_PREFS.calorieDisplay;
  const defaultNutritionTab = NUTRITION_TABS.includes(src.defaultNutritionTab)
    ? src.defaultNutritionTab
    : DEFAULT_UI_PREFS.defaultNutritionTab;
  const density = UI_PREF_DENSITIES.includes(src.density)
    ? src.density
    : DEFAULT_UI_PREFS.density;
  const showQuickPicker = typeof src.showQuickPicker === 'boolean'
    ? src.showQuickPicker
    : DEFAULT_UI_PREFS.showQuickPicker;
  const showMoreTools = typeof src.showMoreTools === 'boolean'
    ? src.showMoreTools
    : DEFAULT_UI_PREFS.showMoreTools;
  const showSatietyTips = typeof src.showSatietyTips === 'boolean'
    ? src.showSatietyTips
    : DEFAULT_UI_PREFS.showSatietyTips;

  let pinnedMicros;
  if (Array.isArray(src.pinnedMicros)) {
    const seen = new Set();
    const cleaned = [];
    for (const k of src.pinnedMicros) {
      if (typeof k === 'string' && _UI_PREF_MICRO_KEYS.has(k) && !seen.has(k)) {
        seen.add(k);
        cleaned.push(k);
      }
    }
    pinnedMicros = (src.pinnedMicros.length > 0 && cleaned.length === 0)
      ? [...DEFAULT_UI_PREFS.pinnedMicros]
      : cleaned;
  } else {
    pinnedMicros = [...DEFAULT_UI_PREFS.pinnedMicros];
  }

  return {
    calorieDisplay,
    defaultNutritionTab,
    density,
    showQuickPicker,
    showMoreTools,
    showSatietyTips,
    pinnedMicros,
  };
}

function getUIPrefs() {
  const stored = typeof safeLoad === 'function' ? safeLoad(UI_PREFS_STORAGE_KEY, null) : null;
  return _sanitizeUIPrefs(stored);
}

function applyUIPrefs(prefsArg) {
  const prefs = prefsArg ? _sanitizeUIPrefs(prefsArg) : getUIPrefs();
  if (typeof document !== 'undefined' && document.documentElement && document.documentElement.dataset) {
    document.documentElement.dataset.density = prefs.density;
    document.documentElement.dataset.prefQuickPicker = prefs.showQuickPicker ? 'on' : 'off';
    document.documentElement.dataset.prefMoreTools = prefs.showMoreTools ? 'on' : 'off';
    document.documentElement.dataset.prefSatietyTips = prefs.showSatietyTips ? 'on' : 'off';
  }
  return prefs;
}

function _setPersonalizeStatus(message, color) {
  const statusEl = document.getElementById('personalize-status');
  if (!statusEl) return;
  statusEl.textContent = message || '';
  if (statusEl.style) statusEl.style.color = color || 'var(--muted)';
}

function renderPersonalizeSettings(prefsArg) {
  const prefs = prefsArg ? _sanitizeUIPrefs(prefsArg) : getUIPrefs();

  const calGroup = document.getElementById('pref-cal-display');
  if (calGroup && typeof calGroup.querySelectorAll === 'function') {
    calGroup.querySelectorAll('[data-pref-cal]').forEach(btn => {
      const isActive = Boolean(btn.dataset && btn.dataset.prefCal === prefs.calorieDisplay);
      if (btn.classList && typeof btn.classList.toggle === 'function') btn.classList.toggle('active', isActive);
      if (typeof btn.setAttribute === 'function') btn.setAttribute('aria-pressed', isActive ? 'true' : 'false');
    });
  }

  const nutTabEl = document.getElementById('pref-default-nut-tab');
  if (nutTabEl) nutTabEl.value = prefs.defaultNutritionTab;

  const densityGroup = document.getElementById('pref-density');
  if (densityGroup && typeof densityGroup.querySelectorAll === 'function') {
    densityGroup.querySelectorAll('[data-pref-density]').forEach(btn => {
      const isActive = Boolean(btn.dataset && btn.dataset.prefDensity === prefs.density);
      if (btn.classList && typeof btn.classList.toggle === 'function') btn.classList.toggle('active', isActive);
      if (typeof btn.setAttribute === 'function') btn.setAttribute('aria-pressed', isActive ? 'true' : 'false');
    });
  }

  const quickEl = document.getElementById('pref-show-quick-picker');
  if (quickEl) quickEl.checked = !!prefs.showQuickPicker;
  const toolsEl = document.getElementById('pref-show-more-tools');
  if (toolsEl) toolsEl.checked = !!prefs.showMoreTools;
  const tipsEl = document.getElementById('pref-show-satiety-tips');
  if (tipsEl) tipsEl.checked = !!prefs.showSatietyTips;

  const pinnedSet = new Set(prefs.pinnedMicros);
  const countEl = document.getElementById('pref-pinned-count');
  if (countEl) countEl.textContent = `${pinnedSet.size} / ${UI_PREF_MICRO_OPTIONS.length} pinned`;

  const chipsEl = document.getElementById('pref-pinned-micros');
  if (chipsEl) {
    chipsEl.innerHTML = UI_PREF_MICRO_OPTIONS.map(opt => {
      const isPinned = pinnedSet.has(opt.key);
      const safeKey = typeof escapeHtml === 'function' ? escapeHtml(opt.key) : opt.key;
      const safeLabel = typeof escapeHtml === 'function' ? escapeHtml(opt.label) : opt.label;
      return `<button type="button" class="pref-chip${isPinned ? ' active' : ''}" data-micro-key="${safeKey}" aria-pressed="${isPinned ? 'true' : 'false'}" onclick="togglePinnedMicro(this.dataset.microKey)">${isPinned ? '✓ ' : ''}${safeLabel}</button>`;
    }).join('');
  }

  return prefs;
}

function saveUIPrefs(patch) {
  const current = getUIPrefs();
  const hasPatch = patch && typeof patch === 'object' && !Array.isArray(patch);
  const next = _sanitizeUIPrefs(hasPatch ? { ...current, ...patch } : current);
  if (typeof save === 'function') save(UI_PREFS_STORAGE_KEY, next);
  if (hasPatch && Object.prototype.hasOwnProperty.call(patch, 'defaultNutritionTab') && NUTRITION_TABS.includes(next.defaultNutritionTab)) {
    activeNutritionTab = next.defaultNutritionTab;
    if (typeof save === 'function') save('fitdash_nut_tab', activeNutritionTab);
  }
  applyUIPrefs(next);
  renderPersonalizeSettings(next);
  if (typeof renderCalorieTracker === 'function') renderCalorieTracker();
  _setPersonalizeStatus('✓ Preferences saved', 'var(--green)');
  return next;
}

function resetUIPrefs() {
  const next = _sanitizeUIPrefs(DEFAULT_UI_PREFS);
  if (typeof save === 'function') save(UI_PREFS_STORAGE_KEY, next);
  activeNutritionTab = next.defaultNutritionTab;
  if (typeof save === 'function') save('fitdash_nut_tab', activeNutritionTab);
  applyUIPrefs(next);
  renderPersonalizeSettings(next);
  if (typeof renderCalorieTracker === 'function') renderCalorieTracker();
  _setPersonalizeStatus('↺ Reset to defaults', 'var(--muted)');
  return next;
}

function togglePinnedMicro(key) {
  if (typeof key !== 'string' || !_UI_PREF_MICRO_KEYS.has(key)) return getUIPrefs();
  const current = getUIPrefs();
  const exists = current.pinnedMicros.includes(key);
  const nextPinned = exists
    ? current.pinnedMicros.filter(k => k !== key)
    : [...current.pinnedMicros, key];
  return saveUIPrefs({ pinnedMicros: nextPinned });
}

applyUIPrefs();

let activeNutritionTab = (() => {
  const prefTab = getUIPrefs().defaultNutritionTab;
  const saved = typeof safeLoad === 'function' ? safeLoad('fitdash_nut_tab', null) : null;
  return NUTRITION_TABS.includes(saved) ? saved : (NUTRITION_TABS.includes(prefTab) ? prefTab : 'log');
})();

function switchNutritionTab(tab, opts = {}) {
  const nextTab = NUTRITION_TABS.includes(tab) ? tab : 'log';
  activeNutritionTab = nextTab;
  if (typeof save === 'function') save('fitdash_nut_tab', activeNutritionTab);

  NUTRITION_TABS.forEach(key => {
    const isActive = (key === activeNutritionTab);
    const btn = document.getElementById('nut-tab-btn-' + key);
    if (btn) {
      if (btn.classList && typeof btn.classList.toggle === 'function') btn.classList.toggle('active', isActive);
      if (typeof btn.setAttribute === 'function') {
        btn.setAttribute('aria-selected', isActive ? 'true' : 'false');
        btn.setAttribute('tabindex', isActive ? '0' : '-1');
      }
    }
    const panel = document.getElementById('nut-tab-' + key);
    if (panel) panel.hidden = !isActive;
  });

  if (activeNutritionTab === 'log') {
    if (typeof renderCalorieTracker === 'function') renderCalorieTracker();
  } else if (activeNutritionTab === 'recipes') {
    if (typeof renderHVFilters === 'function') renderHVFilters();
    if (typeof renderHVRecipes === 'function') renderHVRecipes();
    if (typeof applyPlan === 'function') applyPlan(typeof activePlan !== 'undefined' ? activePlan : 'hv');
    if (typeof renderSavedAIPlans === 'function') renderSavedAIPlans();
  } else if (activeNutritionTab === 'builder') {
    if (typeof renderIngredientBuilder === 'function') renderIngredientBuilder();
    if (typeof renderSavedCustomDishes === 'function') renderSavedCustomDishes();
  }

  if (typeof renderNutritionSummary === 'function') renderNutritionSummary();
  if (typeof renderNutritionAIStatus === 'function') renderNutritionAIStatus();

  if (opts && opts.focusInput) {
    const inputEl = document.getElementById('food-name-input');
    if (inputEl) {
      if (!opts.silentScroll && typeof inputEl.scrollIntoView === 'function') {
        inputEl.scrollIntoView({ behavior: 'smooth', block: 'center' });
      }
      if (typeof inputEl.focus === 'function') {
        try { inputEl.focus(); } catch (_) {}
      }
    }
  }

  if (typeof notifyAppContextChange === 'function') notifyAppContextChange();
  return activeNutritionTab;
}

function openNutritionTab(tab, opts = {}) {
  const nextTab = NUTRITION_TABS.includes(tab) ? tab : 'log';
  activeNutritionTab = nextTab;
  showPage('nutrition', { skipTabSwitch: true });
  return switchNutritionTab(nextTab, opts);
}

function switchSettingsTab(tab, opts = {}) {
  const nextTab = SETTINGS_TABS.includes(tab) ? tab : 'profile';
  activeSettingsTab = nextTab;

  SETTINGS_TABS.forEach(key => {
    const isActive = (key === activeSettingsTab);
    const btn = document.getElementById('settings-tab-btn-' + key);
    if (btn) {
      if (btn.classList && typeof btn.classList.toggle === 'function') btn.classList.toggle('active', isActive);
      if (typeof btn.setAttribute === 'function') {
        btn.setAttribute('aria-selected', isActive ? 'true' : 'false');
        btn.setAttribute('tabindex', isActive ? '0' : '-1');
      }
    }
    const panel = document.getElementById('settings-tab-' + key);
    if (panel) panel.hidden = !isActive;
  });

  if (opts && opts.anchor && !opts.silentScroll) {
    const anchorEl = document.getElementById(opts.anchor);
    if (anchorEl && typeof anchorEl.scrollIntoView === 'function') {
      anchorEl.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }
  }

  if (typeof notifyAppContextChange === 'function') notifyAppContextChange();
  return activeSettingsTab;
}

function openSettingsTab(tab, opts = {}) {
  const nextTab = SETTINGS_TABS.includes(tab) ? tab : 'profile';
  activeSettingsTab = nextTab;
  showPage('settings', { skipTabSwitch: true });
  return switchSettingsTab(nextTab, opts);
}

function openSettingsSection(anchorId) {
  const anchor = typeof anchorId === 'string' ? anchorId.trim() : '';
  let targetTab = anchor && Object.prototype.hasOwnProperty.call(_SETTINGS_ANCHOR_TABS, anchor)
    ? _SETTINGS_ANCHOR_TABS[anchor]
    : null;
  if (!targetTab && anchor) {
    const el = document.getElementById(anchor);
    const panel = (el && typeof el.closest === 'function') ? el.closest('.settings-panel') : null;
    if (panel && typeof panel.id === 'string' && panel.id.startsWith('settings-tab-')) {
      const derived = panel.id.slice('settings-tab-'.length);
      if (SETTINGS_TABS.includes(derived)) targetTab = derived;
    }
  }
  return openSettingsTab(targetTab || 'profile', anchor ? { anchor } : {});
}

function openAISettings() {
  openSettingsTab('integrations', { anchor: 's-ai' });
  const providerEl = document.getElementById('s-ai-provider');
  if (!document.getElementById('s-ai')) {
    const section = (providerEl && typeof providerEl.closest === 'function' ? providerEl.closest('.settings-section') : null) || providerEl;
    if (section && typeof section.scrollIntoView === 'function') {
      section.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }
  }
  const provider = (typeof aiConfig !== 'undefined' && aiConfig && aiConfig.provider) ? aiConfig.provider : 'groq';
  const keyInput = document.getElementById('s-api-key-' + provider);
  const focusTarget = (keyInput && !keyInput.disabled) ? keyInput : providerEl;
  if (focusTarget && typeof focusTarget.focus === 'function') {
    try { focusTarget.focus(); } catch (_) {}
  }
}

// Override legacy js/state.js mobile quick actions to route directly into Nutrition sub-tabs.
function mobileLogFood() {
  return openNutritionTab('log', { focusInput: true });
}

function mobileOpenPlan() {
  return openNutritionTab('recipes');
}

function showPage(id, opts = {}) {
  const pageOpts = (opts && typeof opts === 'object') ? opts : {};
  _cachedPages.forEach(p => p.classList.remove('active'));
  _cachedTabs.forEach(t => t.classList.remove('active'));
  _cachedDrawerTabs.forEach(t => t.classList.remove('active'));
  const pageEl = document.getElementById('page-'+id);
  if (pageEl) pageEl.classList.add('active');

  if(_cachedTabs[_tabMap[id]]) {
    _cachedTabs[_tabMap[id]].classList.add('active');
    _cachedTabs[_tabMap[id]].scrollIntoView({ block:'nearest', inline:'nearest' });
  }

  if(_cachedDrawerTabs[_tabMap[id]]) {
    _cachedDrawerTabs[_tabMap[id]].classList.add('active');
  }

  const titleEl = document.getElementById('mobile-page-title');
  if(titleEl && _titleMap[id]) {
    titleEl.textContent = _titleMap[id];
  }

  // update aria-selected on tabs for screen readers
  _cachedTabs.forEach((t, idx) => {
    const sel = (idx === _tabMap[id]);
    t.setAttribute('aria-selected', sel ? 'true' : 'false');
    t.setAttribute('tabindex', sel ? '0' : '-1');
  });
  activePageId = id;
  if (id !== 'nutrition' && typeof resetNutritionDateSilent === 'function') {
    resetNutritionDateSilent();
  }
  if(id === 'progress') { renderProgress(); renderBodyComp(); }
  if(id === 'training') {
    if(typeof renderTrainingHistory === 'function') renderTrainingHistory();
    if(typeof renderTrainingReminder === 'function') renderTrainingReminder();
  }
  if(id === 'settings') {
    renderSettings();
    if (!pageOpts.skipTabSwitch) switchSettingsTab(activeSettingsTab, { silentScroll: true });
  }
  if(id === 'nutrition') {
    if (!pageOpts.skipTabSwitch) switchNutritionTab(activeNutritionTab, { silentScroll: true });
  }
  if(id === 'dashboard') {
    renderDashboard();
    if(typeof renderCalorieTracker === 'function') renderCalorieTracker();
  }

  // Show AI chat bubble on all main pages whenever drawer, workout overlay, and chat panel are closed.
  _syncAIBubbleVisibility(id);
  // Update plan visibility for the newly active page.
  if (typeof applyPlan === 'function') applyPlan(activePlan);
  notifyAppContextChange();

  if (typeof window !== 'undefined' && typeof window.scrollTo === 'function') window.scrollTo(0,0);
}

// ══ LIVE APP CONTEXT REGISTRY ══════════════════════════════════
function _ctxRound1(val) {
  const n = Number(val);
  return Number.isFinite(n) ? Math.round((n + Number.EPSILON) * 10) / 10 : 0;
}

function _ctxEl(id) {
  return (typeof document !== 'undefined' && document && typeof document.getElementById === 'function')
    ? document.getElementById(id)
    : null;
}

function _ctxShareHealthAllowed() {
  return typeof aiConfig === 'undefined' || !aiConfig || aiConfig.shareHealthData !== false;
}

function _ctxTodayNutritionSnapshot() {
  const todayKey = typeof getLocalDateStr === 'function' ? getLocalDateStr() : '';
  const entries = (typeof calorieLog !== 'undefined' && calorieLog && Array.isArray(calorieLog[todayKey]))
    ? calorieLog[todayKey]
    : [];
  const eatenKcal = Math.round(entries.reduce((s, e) => s + (Number(e && e.calories) || 0), 0));
  const eatenProtein = Math.round(entries.reduce((s, e) => s + (Number(e && e.protein) || 0), 0));
  const calTarget = typeof getTodayCalorieTarget === 'function' ? getTodayCalorieTarget() : 2000;
  const latestW = (typeof weights !== 'undefined' && Array.isArray(weights) && weights.length)
    ? weights.reduce((best, w) => (!best || (w && w.date > best.date)) ? w : best, null)
    : null;
  const explicitProtein = (typeof userGoals !== 'undefined' && userGoals) ? Number(userGoals.proteinTarget) : NaN;
  const proteinTarget = (Number.isFinite(explicitProtein) && explicitProtein > 0)
    ? Math.round(explicitProtein)
    : (latestW && Number(latestW.val) > 0 ? Math.round(Number(latestW.val) * 1.6) : 120);
  return {
    todayKey,
    entryCount: entries.length,
    eatenKcal,
    eatenProtein,
    calTarget,
    proteinTarget,
    remKcal: Math.max(0, Math.round(calTarget - eatenKcal)),
    remProtein: Math.max(0, Math.round(proteinTarget - eatenProtein)),
    latestW,
  };
}

function notifyAppContextChange() {
  if (typeof updateAIChatContextBar === 'function') updateAIChatContextBar();
}

function getActiveAppContext() {
  const shareHealth = _ctxShareHealthAllowed();

  // 1. MealDB Recipe Detail Modal (highest nutrition priority)
  const recipeDetailEl = _ctxEl('ndb-recipe-detail-modal');
  if (_isShown(recipeDetailEl)) {
    const recipe = (typeof _mealDbActiveRecipe !== 'undefined' && _mealDbActiveRecipe) ? _mealDbActiveRecipe : null;
    const draft = (typeof _mealDbDraftState !== 'undefined' && _mealDbDraftState) ? _mealDbDraftState : null;
    const liveEval = (typeof getActiveMealDbEvaluation === 'function') ? getActiveMealDbEvaluation() : null;
    const ev = liveEval || (recipe && recipe.evaluation) || null;
    const rawSrv = Number(_ctxEl('ndb-detail-servings')?.value);
    const srvMult = (Number.isFinite(rawSrv) && rawSrv > 0) ? rawSrv : 1;
    const ps = (ev && ev.perServing) || { kcal: 0, protein: 0, carbs: 0, fat: 0, grams: 0, micros: {} };
    const kcal = Math.round((Number(ps.kcal) || 0) * srvMult);
    const protein = _ctxRound1((Number(ps.protein) || 0) * srvMult);
    const carbs = _ctxRound1((Number(ps.carbs) || 0) * srvMult);
    const fat = _ctxRound1((Number(ps.fat) || 0) * srvMult);
    const sodium = Math.round((Number(ps.micros && ps.micros.sodium_mg) || 0) * srvMult);
    const fiber = _ctxRound1((Number(ps.micros && ps.micros.fiber_g) || 0) * srvMult);

    const activeIngsForHealth = recipe
      ? ((typeof _hasMealDbDraftEdits === 'function' && _hasMealDbDraftEdits() && typeof _buildActiveMealDbIngredients === 'function')
        ? _buildActiveMealDbIngredients(recipe)
        : recipe.ingredients)
      : null;
    const health = (typeof assessRecipeHealth === 'function' && recipe)
      ? assessRecipeHealth({ ...recipe, ingredients: activeIngsForHealth, ...(ev ? { evaluation: ev } : {}) })
      : null;
    const healthGrade = health && health.grade ? String(health.grade) : '';
    const flagLabels = (health && Array.isArray(health.flags))
      ? health.flags.map(f => typeof f === 'string' ? f : (f && (f.label || f.code) || '')).filter(Boolean)
      : [];

    const swapsObj = (draft && draft.swaps && typeof draft.swaps === 'object') ? draft.swaps : {};
    const swapCount = Object.keys(swapsObj).length;
    const excludedSet = (draft && draft.excluded instanceof Set)
      ? draft.excluded
      : new Set(Array.isArray(draft && draft.excluded) ? draft.excluded : []);
    const excludedCount = excludedSet.size;
    const unmatched = (ev && Array.isArray(ev.unmatchedItems))
      ? ev.unmatchedItems.map(u => (u && typeof u === 'object') ? u.name : String(u || '')).filter(Boolean)
      : [];

    const title = (recipe && recipe.name)
      || (_ctxEl('ndb-detail-title')?.textContent || '').trim()
      || 'Recipe Detail';

    const ingList = (recipe && Array.isArray(recipe.ingredients)) ? recipe.ingredients : [];
    const activeIngredients = ingList.slice(0, 18).map((ing, idx) => {
      if (excludedSet.has(idx)) return `${ing.name} [excluded]`;
      const sw = swapsObj[idx];
      if (sw && sw.name) {
        const swAmt = sw.measure ? `${sw.measure} ` : (sw.grams ? `${_ctxRound1(sw.grams)}g ` : '');
        return `${swAmt}${sw.name} (swapped from ${ing.name})`.trim();
      }
      return ing.measure ? `${ing.measure} ${ing.name}`.trim() : String(ing.name || '').trim();
    }).filter(Boolean);

    const summaryParts = [
      `${kcal} kcal · P ${protein}g · C ${carbs}g · F ${fat}g${sodium > 0 ? ` · Na ${sodium}mg` : ''}`,
      healthGrade ? `Health: ${healthGrade}${flagLabels.length ? ` (${flagLabels.join(', ')})` : ''}` : '',
      (swapCount || excludedCount) ? `Draft edits: ${swapCount} swapped, ${excludedCount} excluded` : '',
      ev && ev.oilAbsorptionApplied ? 'Deep-fry oil absorption modeled' : '',
      unmatched.length ? `Unmatched (${unmatched.length}): ${unmatched.slice(0, 5).join(', ')}` : '',
    ].filter(Boolean);

    const detailParts = [
      recipe && (recipe.category || recipe.area) ? `Category: ${[recipe.category, recipe.area].filter(Boolean).join(' · ')}` : '',
      `Servings: ${(recipe && recipe.servings) || 1} total (viewing ${srvMult} serving${srvMult === 1 ? '' : 's'})`,
      fiber > 0 ? `Fiber: ${fiber}g` : '',
      activeIngredients.length ? `Ingredients: ${activeIngredients.join(', ')}` : '',
      draft && draft.makeover && draft.makeover.name ? `AI healthier makeover ready: ${draft.makeover.name}` : '',
    ].filter(Boolean);

    return {
      module: 'nutrition',
      view: 'recipe-detail',
      title,
      summary: summaryParts.join(' | '),
      details: detailParts.join('\n'),
      quickPrompts: [
        'Make this healthier',
        'Higher protein swaps',
        'Air-fryer / low-oil version',
        'Explain these macros',
      ],
    };
  }

  // 2. Form & Biomechanics Guide Modal
  const formGuideEl = _ctxEl('form-guide-modal');
  if (_isShown(formGuideEl)) {
    const fg = (typeof formGuideCtx !== 'undefined' && formGuideCtx) ? formGuideCtx : null;
    const pat = (fg && fg.key && typeof FORM_PATTERNS !== 'undefined' && FORM_PATTERNS[fg.key])
      ? FORM_PATTERNS[fg.key]
      : null;
    const muscleMap = (typeof MUSCLE_NAMES !== 'undefined' && MUSCLE_NAMES) ? MUSCLE_NAMES : {};
    const title = (fg && (fg.name || fg.exerciseName || (fg.exercise && fg.exercise.name)))
      || (_ctxEl('fg-title')?.textContent || '').trim()
      || 'Exercise Form Guide';

    const primaryIds = (fg && Array.isArray(fg.primary) && fg.primary.length)
      ? fg.primary
      : ((fg && fg.guide && Array.isArray(fg.guide.primary) && fg.guide.primary.length)
        ? fg.guide.primary
        : (pat && Array.isArray(pat.primary) ? pat.primary : []));
    const secondaryIds = (fg && Array.isArray(fg.secondary))
      ? fg.secondary
      : ((fg && fg.guide && Array.isArray(fg.guide.secondary))
        ? fg.guide.secondary
        : (pat && Array.isArray(pat.secondary) ? pat.secondary : []));

    const primaryNames = primaryIds.map(m => muscleMap[m] || m).filter(Boolean);
    const secondaryNames = secondaryIds.map(m => muscleMap[m] || m).filter(Boolean);
    const motionKey = (fg && fg.motionKey) ? String(fg.motionKey) : '';
    const setup = (fg && (fg.setup || (fg.guide && fg.guide.setup))) || (pat && pat.setup) || '';
    const mistakesRaw = (fg && (Array.isArray(fg.mistakes) ? fg.mistakes : (fg.guide && Array.isArray(fg.guide.mistakes) ? fg.guide.mistakes : null)))
      || (pat && Array.isArray(pat.mistakes) ? pat.mistakes : []);
    const mistakesList = mistakesRaw.slice(0, 3)
      .map(m => Array.isArray(m) ? `${m[0]} -> ${m[1]}` : String(m || ''))
      .filter(Boolean);
    const setupBrief = setup ? (setup.length > 90 ? `${setup.slice(0, 87)}...` : setup) : '';
    const firstMistake = mistakesRaw.length
      ? (Array.isArray(mistakesRaw[0]) ? mistakesRaw[0][0] : String(mistakesRaw[0]))
      : '';

    const summaryParts = [
      primaryNames.length ? `Primary: ${primaryNames.join(', ')}` : '',
      secondaryNames.length ? `Secondary: ${secondaryNames.join(', ')}` : '',
      motionKey ? `Rig: ${motionKey}` : '',
      setupBrief ? `Setup: ${setupBrief}` : '',
      firstMistake ? `Watch out: ${firstMistake}` : '',
    ].filter(Boolean);

    const detailParts = [
      (fg && fg.label) || (pat && pat.label) ? `Pattern: ${(fg && fg.label) || pat.label}` : '',
      setup ? `Setup: ${setup}` : '',
      mistakesList.length ? `Common mistakes: ${mistakesList.join('; ')}` : '',
      fg && fg.tips ? `Coach cue: ${fg.tips}` : '',
    ].filter(Boolean);

    return {
      module: 'training',
      view: 'form-guide',
      title,
      summary: summaryParts.join(' | ') || 'Exercise biomechanics and form cues',
      details: detailParts.join('\n'),
      quickPrompts: [
        'Check my form cues',
        'Easier progression',
        'Home gear swap',
        'Avoid joint pain',
      ],
    };
  }

  // 3. Active Workout Overlay
  const woOverlayEl = _ctxEl('workout-overlay');
  if (_isShown(woOverlayEl)) {
    const woState = (typeof wo !== 'undefined' && wo) ? wo : null;
    const plan = (typeof getFullWorkoutPlan === 'function') ? getFullWorkoutPlan() : [];
    const block = (woState && Array.isArray(plan)) ? plan[woState.blockIdx] : null;
    const ex = (block && Array.isArray(block.exercises) && woState) ? block.exercises[woState.exIdx] : null;
    const cfgList = (typeof getSetConfig === 'function') ? getSetConfig() : [];
    const setCfg = (woState && Array.isArray(cfgList)) ? cfgList[woState.setIdx] : null;
    const exName = (ex && ex.name) || (_ctxEl('wo-ex-name')?.textContent || '').trim() || 'Active Workout';
    const setNum = woState ? (Number(woState.setIdx) || 0) + 1 : 1;
    const setTotal = cfgList.length || 3;
    const setLabel = (setCfg && setCfg.label) || (_ctxEl('wo-set-badge')?.textContent || '').trim() || `Set ${setNum}/${setTotal}`;
    const targetReps = (ex && ex.reps) || (setCfg && setCfg.reps) || (_ctxEl('wo-set-reps')?.textContent || '').trim() || '';

    let prText = '';
    if (shareHealth && ex && ex.name) {
      const prKey = (typeof PR_KEY_MAP !== 'undefined' && PR_KEY_MAP && PR_KEY_MAP[ex.name]) ? PR_KEY_MAP[ex.name] : ex.name;
      const prRec = (typeof prs !== 'undefined' && prs && (prs[prKey] || prs[ex.name])) || null;
      const sessionBest = (woState && woState.sessionBest && woState.sessionBest[prKey]) || 0;
      const bestWt = Math.max(Number(prRec && prRec.weight) || 0, Number(sessionBest) || 0);
      if (bestWt > 0) prText = `PR: ${bestWt} kg`;
    }

    const restCard = _ctxEl('wo-rest-card');
    const setCard = _ctxEl('wo-set-card');
    const resting = Boolean(
      (woState && Number(woState.restSecsLeft) > 0)
      || (restCard && restCard.style && restCard.style.display === '' && setCard && setCard.style && setCard.style.display === 'none')
    );
    const restText = resting
      ? `Resting (${woState && Number(woState.restSecsLeft) > 0 ? `${woState.restSecsLeft}s left` : ((_ctxEl('wo-rest-time')?.textContent || '').trim() || 'active')})`
      : 'Ready for set';

    const title = ex && ex.name ? `${exName} · Set ${setNum}/${setTotal}` : exName;
    const summaryParts = [
      setLabel,
      targetReps ? `Target: ${targetReps}` : '',
      prText,
      restText,
    ].filter(Boolean);
    const completedCount = (woState && woState.log && typeof woState.log === 'object') ? Object.keys(woState.log).length : 0;
    const detailParts = [
      block ? `Block ${block.id}: ${block.name}${block.type ? ` (${block.type})` : ''}` : '',
      ex && ex.muscle ? `Muscles: ${String(ex.muscle).replace(/^[^A-Za-z]+/, '')}` : '',
      ex && ex.tips ? `Cue: ${ex.tips}` : '',
      `Completed sets this session: ${completedCount}`,
    ].filter(Boolean);

    return {
      module: 'training',
      view: 'active-workout',
      title,
      summary: summaryParts.join(' | '),
      details: detailParts.join('\n'),
      quickPrompts: [
        'Weight for this set?',
        'Quick exercise swap',
        'Form cue right now',
        'Shorten rest?',
      ],
    };
  }

  // 4. Exercise Library Modal
  const exLibEl = _ctxEl('exercise-library-modal');
  if (_isShown(exLibEl)) {
    const query = (_ctxEl('exlib-search')?.value || '').trim();
    const muscle = (_ctxEl('exlib-muscle')?.value || '').trim();
    const muscleMap = (typeof MUSCLE_NAMES !== 'undefined' && MUSCLE_NAMES) ? MUSCLE_NAMES : {};
    const muscleLabel = (muscle && muscleMap[muscle]) ? muscleMap[muscle] : muscle;
    const equipment = (_ctxEl('exlib-equipment')?.value || '').trim();
    const targetBlock = (_ctxEl('exlib-block')?.value || 'A').trim();
    const countMeta = (_ctxEl('exlib-count-meta')?.textContent || '').trim();

    return {
      module: 'training',
      view: 'exercise-library',
      title: query ? `Exercise Library: "${query}"` : (muscleLabel ? `Exercise Library · ${muscleLabel}` : 'Exercise Library'),
      summary: [
        query ? `Search: "${query}"` : 'Browsing exercise library',
        muscleLabel ? `Muscle: ${muscleLabel}` : 'All muscles',
        equipment ? `Equipment: ${equipment}` : 'All equipment',
        `Target block: ${targetBlock}`,
      ].join(' | '),
      details: [
        countMeta ? `Catalog: ${countMeta}` : '',
        `Filters — query: ${query || 'none'}, muscle: ${muscleLabel || 'all'}, equipment: ${equipment || 'all'}, block: ${targetBlock}`,
      ].filter(Boolean).join('\n'),
      quickPrompts: [
        'Best exercise for this muscle',
        'Bodyweight alternative',
        'Which block fits best?',
        'Joint-friendly options',
      ],
    };
  }

  // 5. MealDB Recipe Explorer Modal
  const explorerEl = _ctxEl('mealdb-explorer-modal');
  if (_isShown(explorerEl)) {
    const query = (_ctxEl('ndb-recipe-query')?.value || '').trim();
    const mode = (_ctxEl('ndb-recipe-mode')?.value || 'name').trim();
    const halalCb = _ctxEl('ndb-halal-only');
    const halalOnly = halalCb ? Boolean(halalCb.checked) : true;
    const loadedCount = (typeof _mealDbItems !== 'undefined' && _mealDbItems instanceof Map) ? _mealDbItems.size : 0;

    return {
      module: 'nutrition',
      view: 'recipe-explorer',
      title: query ? `Recipe Explorer: "${query}"` : 'Recipe Explorer',
      summary: [
        query ? `Search (${mode}): "${query}"` : `Mode: ${mode}`,
        halalOnly ? 'Halal only: ON' : 'Halal only: OFF',
        loadedCount ? `${loadedCount} recipe(s) loaded` : '',
      ].filter(Boolean).join(' | '),
      details: `Browsing recipe explorer (${mode}${query ? ` for "${query}"` : ''}, ${halalOnly ? 'halal filter active' : 'all recipes'}).`,
      quickPrompts: [
        'High-protein recipe ideas',
        'Low-calorie dinner ideas',
        'Quick 15-min meals',
        'Halal high-volume swaps',
      ],
    };
  }

  // 6. Food Search & Barcode Modal
  const foodSearchEl = _ctxEl('food-search-modal');
  if (_isShown(foodSearchEl)) {
    const query = (_ctxEl('ndb-food-query')?.value || '').trim();
    const country = (_ctxEl('ndb-food-country')?.value || '').trim();
    const grams = (_ctxEl('ndb-food-grams')?.value || '100').trim() || '100';
    const barcode = (_ctxEl('ndb-barcode-input')?.value || '').trim();
    const mode = (typeof _foodSearchMode !== 'undefined' && _foodSearchMode === 'ingredient')
      ? 'ingredient builder'
      : 'quick log';

    return {
      module: 'nutrition',
      view: 'food-search',
      title: query ? `Food Search: "${query}"` : (barcode ? `Barcode Lookup: ${barcode}` : 'Food Search & Barcode'),
      summary: [
        query ? `Query: "${query}"` : (barcode ? `Barcode: ${barcode}` : 'Searching food database'),
        country ? `Region: ${country}` : 'All regions',
        `Portion: ${grams}g`,
        `Mode: ${mode}`,
      ].join(' | '),
      details: `Food search modal open in ${mode} mode (query: ${query || 'none'}, region: ${country || 'all'}, portion: ${grams}g${barcode ? `, barcode: ${barcode}` : ''}).`,
      quickPrompts: [
        'Best high-protein foods',
        'Low-cal filling snacks',
        'Compare two foods',
        'Estimate portion grams',
      ],
    };
  }

  // 7. Active Main Page fallback
  const page = (typeof activePageId !== 'undefined' && activePageId) ? activePageId : 'dashboard';
  const nut = _ctxTodayNutritionSnapshot();
  const streak = typeof calcStreak === 'function' ? calcStreak() : 0;
  const sessionCount = (typeof sessions !== 'undefined' && Array.isArray(sessions)) ? sessions.length : 0;
  const routine = typeof getActiveRoutine === 'function' ? getActiveRoutine() : null;
  const levelKey = (typeof trainingLevel !== 'undefined' && trainingLevel) ? trainingLevel : 'amateur';
  const levelCfg = (typeof LEVEL_CONFIG !== 'undefined' && LEVEL_CONFIG && LEVEL_CONFIG[levelKey]) ? LEVEL_CONFIG[levelKey] : null;

  if (page === 'training') {
    const cat = (typeof trainingCategory !== 'undefined' && trainingCategory === 'gym') ? 'Gym' : 'Home';
    const routineName = (routine && routine.name) ? routine.name : cat;
    const equip = (typeof userProfile !== 'undefined' && userProfile && Array.isArray(userProfile.equipment) && userProfile.equipment.length)
      ? userProfile.equipment.join(', ')
      : 'not set';
    const limitations = (typeof userProfile !== 'undefined' && userProfile && userProfile.limitations)
      ? userProfile.limitations
      : '';
    const planBlocks = typeof getFullWorkoutPlan === 'function' ? getFullWorkoutPlan() : [];
    const exCount = planBlocks.reduce((n, b) => n + (b && Array.isArray(b.exercises) ? b.exercises.length : 0), 0);

    return {
      module: 'training',
      view: 'training',
      title: `Training · ${routineName}`,
      summary: `Routine: ${routineName} (${cat}) | Level: ${levelKey}${levelCfg && levelCfg.setsLabel ? ` (${levelCfg.setsLabel})` : ''}`,
      details: [
        `Program: ${cat} full-body${exCount ? ` (${exCount} exercises)` : ''}`,
        `Equipment: ${equip}`,
        limitations ? `Limitations: ${limitations}` : '',
      ].filter(Boolean).join('\n'),
      quickPrompts: [
        'Adjust for my gear',
        'Build a 20-min workout',
        'Progressive overload tip',
        'Swap an exercise',
      ],
    };
  }

  if (page === 'nutrition') {
    const nutTab = (typeof activeNutritionTab !== 'undefined' && NUTRITION_TABS.includes(activeNutritionTab))
      ? activeNutritionTab
      : 'log';
    const planKey = (typeof activePlan !== 'undefined' && activePlan) ? activePlan : 'hv';
    const planLabel = PLAN_LABELS[planKey] || planKey;
    const prefs = typeof getNutritionPrefs === 'function' ? getNutritionPrefs() : null;
    const goalType = (typeof userGoals !== 'undefined' && userGoals && userGoals.goalType) ? userGoals.goalType : 'recomp';

    if (nutTab === 'recipes') {
      return {
        module: 'nutrition',
        view: 'nutrition',
        subTab: 'recipes',
        title: 'Nutrition · Recipes & Plans',
        summary: shareHealth
          ? `Remaining today: ${nut.remKcal} kcal · ${nut.remProtein}g protein | Plan: ${planLabel}`
          : `Tab: Recipes & Plans | Plan: ${planLabel} | Goal mode: ${goalType}`,
        details: [
          'Active tab: Recipes & Plans',
          shareHealth ? `Logged today: ${nut.eatenKcal}/${nut.calTarget} kcal, ${nut.eatenProtein}/${nut.proteinTarget}g protein (${nut.entryCount} entries)` : 'Personal daily totals hidden (Privacy Mode)',
          prefs ? `Filters: region=${prefs.region}, budget=${prefs.budget}, diet=${prefs.diet}, prep=${prefs.prep}` : '',
        ].filter(Boolean).join('\n'),
        quickPrompts: [
          'High-volume dinner idea',
          'Low-oil cooking swaps',
          'Build a 1-day meal plan',
          'High-protein BD meals',
        ],
      };
    }

    if (nutTab === 'builder') {
      const draftName = (_ctxEl('dish-name')?.value || _ctxEl('custom-dish-name')?.value || '').trim();
      return {
        module: 'nutrition',
        view: 'nutrition',
        subTab: 'builder',
        title: 'Nutrition · Dish Builder',
        summary: shareHealth
          ? `Dish Builder${draftName ? ` (${draftName})` : ''} | Remaining today: ${nut.remKcal} kcal · ${nut.remProtein}g protein`
          : `Tab: Dish Builder${draftName ? ` (${draftName})` : ''} | Goal mode: ${goalType}`,
        details: [
          'Active tab: Dish Builder',
          draftName ? `Draft dish: ${draftName}` : '',
          shareHealth ? `Logged today: ${nut.eatenKcal}/${nut.calTarget} kcal, ${nut.eatenProtein}/${nut.proteinTarget}g protein (${nut.entryCount} entries)` : 'Personal daily totals hidden (Privacy Mode)',
        ].filter(Boolean).join('\n'),
        quickPrompts: [
          'Balance my custom dish',
          'Boost protein in my recipe',
          'Cut oil without losing taste',
          'Suggest healthy side dish',
        ],
      };
    }

    return {
      module: 'nutrition',
      view: 'nutrition',
      subTab: 'log',
      title: 'Nutrition · Log Today',
      summary: shareHealth
        ? `Remaining today: ${nut.remKcal} kcal · ${nut.remProtein}g protein | Logged: ${nut.eatenKcal}/${nut.calTarget} kcal`
        : `Tab: Log Today | Goal mode: ${goalType}`,
      details: [
        'Active tab: Log Today',
        shareHealth ? `Logged today: ${nut.eatenKcal}/${nut.calTarget} kcal, ${nut.eatenProtein}/${nut.proteinTarget}g protein (${nut.entryCount} entries)` : 'Personal daily totals hidden (Privacy Mode)',
        prefs ? `Filters: region=${prefs.region}, budget=${prefs.budget}, diet=${prefs.diet}, prep=${prefs.prep}` : '',
      ].filter(Boolean).join('\n'),
      quickPrompts: [
        'Estimate a meal for me',
        'Meal for remaining cals',
        'Hit my protein target',
        "Review today's macros",
      ],
    };
  }

  if (page === 'progress') {
    const latestBC = (typeof bodyComp !== 'undefined' && Array.isArray(bodyComp) && bodyComp.length)
      ? bodyComp[bodyComp.length - 1]
      : null;
    const prCount = (typeof prs !== 'undefined' && prs && typeof prs === 'object') ? Object.keys(prs).length : 0;
    const selectedEx = (_ctxEl('progress-exercise-select')?.value || '').trim();
    const cardioVal = (typeof cardioMins !== 'undefined' && Number.isFinite(Number(cardioMins))) ? Number(cardioMins) : 0;

    return {
      module: 'progress',
      view: 'progress',
      title: 'Progress',
      summary: shareHealth
        ? [
            `Sessions: ${sessionCount}`,
            `Streak: ${streak}d`,
            nut.latestW ? `Latest weight: ${nut.latestW.val} kg` : '',
            latestBC && latestBC.bf != null ? `Body fat: ${latestBC.bf}%` : '',
          ].filter(Boolean).join(' | ')
        : 'Progress & Analytics view',
      details: shareHealth
        ? [
            `PRs tracked: ${prCount} | Weekly cardio: ${cardioVal} min`,
            selectedEx ? `Inspecting exercise progression: ${selectedEx}` : '',
          ].filter(Boolean).join('\n')
        : 'Personal progress metrics hidden (Privacy Mode)',
      quickPrompts: [
        'Analyze my progress',
        'Should I adjust calories?',
        'Ready to add weight?',
        'Do I need a deload?',
      ],
    };
  }

  if (page === 'settings') {
    const goalType = (typeof userGoals !== 'undefined' && userGoals && userGoals.goalType) ? userGoals.goalType : 'recomp';
    const provider = (typeof aiConfig !== 'undefined' && aiConfig && aiConfig.provider) ? aiConfig.provider : 'groq';
    const model = (typeof aiConfig !== 'undefined' && aiConfig && aiConfig.model) ? aiConfig.model : '';
    const theme = (typeof document !== 'undefined' && document.documentElement && document.documentElement.dataset && document.documentElement.dataset.theme)
      ? document.documentElement.dataset.theme
      : 'dark';
    const schedDays = (typeof userProfile !== 'undefined' && userProfile && Array.isArray(userProfile.schedule))
      ? userProfile.schedule.length
      : 7;

    return {
      module: 'settings',
      view: 'settings',
      subTab: SETTINGS_TABS.includes(activeSettingsTab) ? activeSettingsTab : 'profile',
      title: 'Settings',
      summary: shareHealth
        ? `Goal: ${goalType} · Target: ${nut.calTarget} kcal | AI: ${provider}${model ? ` (${model})` : ''}`
        : `Settings · AI: ${provider}${model ? ` (${model})` : ''} · Theme: ${theme}`,
      details: [
        `Theme: ${theme}`,
        `Scheduled training days/week: ${schedDays}`,
        `AI provider: ${provider}${model ? ` / ${model}` : ''}`,
      ].join('\n'),
      quickPrompts: [
        'Calculate ideal macros',
        'Pick a weekly split',
        'Best AI model to use?',
        'Review my goal targets',
      ],
    };
  }

  // Default: Dashboard
  const todayWater = (typeof waterLog !== 'undefined' && waterLog && waterLog.date === nut.todayKey) ? (Number(waterLog.ml) || 0) : 0;
  const waterGoal = (typeof userGoals !== 'undefined' && userGoals && Number(userGoals.waterTarget) > 0) ? Number(userGoals.waterTarget) : 3000;
  return {
    module: 'dashboard',
    view: 'dashboard',
    title: 'Dashboard',
    summary: shareHealth
      ? [
          `Remaining today: ${nut.remKcal} kcal · ${nut.remProtein}g protein`,
          `Streak: ${streak}d`,
          nut.latestW ? `Weight: ${nut.latestW.val} kg` : '',
        ].filter(Boolean).join(' | ')
      : `Dashboard · Routine: ${(routine && routine.name) || 'Home'}`,
    details: shareHealth
      ? [
          `Today's food: ${nut.eatenKcal}/${nut.calTarget} kcal, ${nut.eatenProtein}/${nut.proteinTarget}g protein`,
          `Water: ${todayWater}/${waterGoal} ml | Sessions: ${sessionCount}`,
          routine && routine.name ? `Active routine: ${routine.name}` : '',
        ].filter(Boolean).join('\n')
      : 'Personal daily metrics hidden (Privacy Mode)',
    quickPrompts: [
      'What should I eat next?',
      "Plan today's workout",
      "Check today's macros",
      'Quick progress check',
    ],
  };
}

// Keyboard arrow navigation for the top tabs: Left/Right to move and activate
(() => {
  const tablist = document.querySelector('.nav-tabs');
  if(!tablist) return;
  tablist.addEventListener('keydown', (e) => {
    const tabs = Array.from(tablist.querySelectorAll('.nav-tab'));
    const idx = tabs.indexOf(document.activeElement);
    if(idx === -1) return;
    if(e.key === 'ArrowRight') {
      e.preventDefault();
      const next = tabs[(idx + 1) % tabs.length];
      next.focus(); next.click();
    } else if(e.key === 'ArrowLeft') {
      e.preventDefault();
      const prev = tabs[(idx - 1 + tabs.length) % tabs.length];
      prev.focus(); prev.click();
    }
  });
})();

// Keyboard arrow navigation for Nutrition sub-tabs: Left/Right to move and activate
(() => {
  const nutTabs = document.getElementById('nut-subtabs');
  if (!nutTabs) return;
  nutTabs.addEventListener('keydown', (e) => {
    const tabs = Array.from(nutTabs.querySelectorAll('.nut-tab-btn'));
    const idx = tabs.indexOf(document.activeElement);
    if (idx === -1) return;
    if (e.key === 'ArrowRight') {
      e.preventDefault();
      const next = tabs[(idx + 1) % tabs.length];
      if (next) { next.focus(); next.click(); }
    } else if (e.key === 'ArrowLeft') {
      e.preventDefault();
      const prev = tabs[(idx - 1 + tabs.length) % tabs.length];
      if (prev) { prev.focus(); prev.click(); }
    }
  });
})();

  

function _isTodayTrainingDayForCycling(dayIdx) {
  const day = Number.isInteger(dayIdx) && dayIdx >= 0 && dayIdx <= 6
    ? dayIdx
    : new Date().getDay();
  if (typeof isScheduledTrainingDay === 'function') {
    try { return !!isScheduledTrainingDay(day); } catch (_) {}
  }
  if (typeof weekPlan !== 'undefined' && Array.isArray(weekPlan) && weekPlan[day] !== undefined) {
    const entry = weekPlan[day];
    if (typeof entry === 'string') return entry !== 'rest';
    if (entry && typeof entry === 'object' && typeof entry.routine === 'string') {
      return entry.routine !== 'rest';
    }
  }
  const storedPlan = typeof safeLoad === 'function' ? safeLoad('fitdash_week_plan', null) : null;
  if (Array.isArray(storedPlan) && storedPlan[day] && typeof storedPlan[day] === 'object' && typeof storedPlan[day].routine === 'string') {
    return storedPlan[day].routine !== 'rest';
  }
  if (typeof userProfile !== 'undefined' && userProfile && Array.isArray(userProfile.schedule)) {
    return userProfile.schedule.includes(day);
  }
  return true;
}

function getTodayCalorieTarget() {
  if (userGoals && userGoals.recompCycling === true) {
    const trainCal = Number(userGoals.trainingCalTarget);
    const restCal = Number(userGoals.restCalTarget);
    if (Number.isFinite(trainCal) && trainCal > 0 && Number.isFinite(restCal) && restCal > 0) {
      return _isTodayTrainingDayForCycling() ? Math.round(trainCal) : Math.round(restCal);
    }
  }
  const explicit = userGoals && userGoals.calTarget;
  if(Number.isFinite(explicit) && explicit > 0) return explicit;

  const p = userProfile;
  const latestW = weights.length ? weights.reduce((best,w) => (!best||w.date>best.date)?w:best, null) : null;
  const w = latestW ? latestW.val : p.weight;
  if(!p.height || !p.age || !w) return 2000;
  const bmr = (10*w) + (6.25*p.height) - (5*p.age) + (p.gender==='male' ? 5 : -161);
  const actMap = {sedentary:1.2,light:1.375,moderate:1.55,active:1.725,veryActive:1.9};
  return Math.round(bmr * (actMap[p.activity]||1.55));
}

// ══ DASHBOARD ════════════════════════════════════════════════
function renderDashboard() {
  const now = new Date();
  const h = now.getHours();
  const greeting = h<12 ? 'Good morning 🌄' : h<17 ? 'Good afternoon ☀️' : 'Good evening 🌙';
  document.getElementById('greeting').textContent = greeting;
  document.getElementById('today-date').textContent = now.toLocaleDateString('en-US',{weekday:'long',year:'numeric',month:'long',day:'numeric'});

  const sessionCount = sessions.length;
  document.getElementById('stat-sessions').textContent = sessionCount;
  document.getElementById('p-sessions').textContent    = sessionCount;

  // Streak
  const streak = calcStreak();
  document.getElementById('stat-streak').textContent = streak;
  document.getElementById('p-streak').textContent    = streak;

  // Total cals (progress page)
  const pCalEl = document.getElementById('p-total-cals');
  if(pCalEl && typeof totalCalsBurned === 'function') {
    const tc = totalCalsBurned();
    pCalEl.textContent = tc >= 1000 ? (tc/1000).toFixed(1)+'k' : tc;
  }

  // Today's weight — use local ISO date to match how weights are stored
  const todayW = weights.find(w => w.date === getLocalDateStr());
  document.getElementById('stat-weight').textContent = todayW ? todayW.val : '--';

  // Last session
  const lastSes = sessions[sessions.length-1];
  const dashLS = document.getElementById('dash-last-session');
  if(dashLS) dashLS.textContent = lastSes ? 'Last session: '+parseLocalDate(lastSes.date).toLocaleDateString() : 'No sessions yet';

  // Rest Day check
  const sched = userProfile.schedule || [0,1,2,3,4,5,6];
  let isRestDay = !sched.includes(now.getDay());

  // Automatically switch to "Rest Day" mode if the user already logged a session today
  const todayStr = getLocalDateStr();
  const hasTrainedToday = sessions.some(s => typeof s.date === 'string' && s.date.startsWith(todayStr));
  if (hasTrainedToday) {
    isRestDay = true;
  }
  
  const heroBtn = document.getElementById('dash-hero-btn');
  const quickTrain = document.getElementById('dash-quick-training');
  const quickRecov = document.getElementById('dash-quick-recovery');
  
  if (isRestDay) {
    if(heroBtn) {
      heroBtn.innerHTML = '🧘 &nbsp;Enjoy your Rest Day';
      heroBtn.style.background = 'var(--card)';
      heroBtn.style.color = 'var(--text)';
      heroBtn.style.border = '1px solid var(--border)';
      heroBtn.onclick = null;
    }
    if(quickTrain) quickTrain.style.display = 'none';
    if(quickRecov) quickRecov.style.display = 'flex';
  } else {
    if(heroBtn) {
      heroBtn.innerHTML = '▶ &nbsp;Start Today\'s Workout';
      heroBtn.style.background = '';
      heroBtn.style.color = '';
      heroBtn.style.border = '';
      heroBtn.onclick = () => showPage('training');
    }
    if(quickTrain) quickTrain.style.display = 'flex';
    if(quickRecov) quickRecov.style.display = 'none';
  }

  if(typeof CHECKLIST_ITEMS !== 'undefined') renderChecklist();
  if(typeof renderCardio === 'function') renderCardio();
  if(typeof renderWeekStrip === 'function') renderWeekStrip();
  if(typeof renderDashboardNutritionSummary === 'function') renderDashboardNutritionSummary();
  applyPlan(activePlan); // applyPlan = UI only; switchPlan also saves — don't write localStorage on every render
}

/**
 * Return a stable YYYY-MM-DD string from a Date object.
 * toDateString() output varies by browser locale (e.g. "Wed Aug 01 2026" vs "01/08/2026"),
 * which breaks Set lookups across locales. This always produces a consistent ISO format.
 */
function dateToStableStr(date) {
  return `${date.getFullYear()}-${String(date.getMonth()+1).padStart(2,'0')}-${String(date.getDate()).padStart(2,'0')}`;
}

function calcStreak() {
  if(!sessions.length) return 0;
  // Use parseLocalDate so YYYY-MM-DD strings are not shifted back one day in UTC-behind timezones.
  // Use dateToStableStr instead of toDateString() to avoid locale-dependent output format.
  const daysWithSession = new Set(sessions.map(s => dateToStableStr(parseLocalDate(s.date))));
  let streak=0, d = new Date();
  d.setHours(0,0,0,0);
  // If today not logged, start from yesterday
  if(!daysWithSession.has(dateToStableStr(d))) d.setDate(d.getDate()-1);
  while(daysWithSession.has(dateToStableStr(d))) { streak++; d.setDate(d.getDate()-1); }
  return streak;
}

// ══ WEIGHT CHART ══════════════════════════════════════════════
let weightChart = null;

const _CHART_FONT_SANS = '-apple-system, BlinkMacSystemFont, "Segoe UI", system-ui, sans-serif';

function _chartParseColor(color) {
  if (typeof color !== 'string') return null;
  const s = color.trim();
  if (/^#[0-9a-f]{6}$/i.test(s)) {
    return {
      r: parseInt(s.slice(1, 3), 16),
      g: parseInt(s.slice(3, 5), 16),
      b: parseInt(s.slice(5, 7), 16),
    };
  }
  if (/^#[0-9a-f]{3}$/i.test(s)) {
    return {
      r: parseInt(s[1] + s[1], 16),
      g: parseInt(s[2] + s[2], 16),
      b: parseInt(s[3] + s[3], 16),
    };
  }
  const m = s.match(/^rgba?\(\s*([\d.]+)\s*,\s*([\d.]+)\s*,\s*([\d.]+)/i);
  if (m) {
    return {
      r: Math.min(255, Math.max(0, Math.round(Number(m[1]) || 0))),
      g: Math.min(255, Math.max(0, Math.round(Number(m[2]) || 0))),
      b: Math.min(255, Math.max(0, Math.round(Number(m[3]) || 0))),
    };
  }
  return null;
}

function _chartAlpha(color, alpha) {
  const rgb = _chartParseColor(color);
  const a = Math.min(1, Math.max(0, Number(alpha) || 0));
  if (!rgb) return color;
  return `rgba(${rgb.r}, ${rgb.g}, ${rgb.b}, ${Number(a.toFixed(3))})`;
}

function _chartTuneForLight(color, isLight, maxLum) {
  if (!isLight) return color;
  const rgb = _chartParseColor(color);
  if (!rgb) return color;
  const lum = (0.299 * rgb.r + 0.587 * rgb.g + 0.114 * rgb.b) / 255;
  if (lum <= maxLum || lum <= 0) return color;
  const scale = maxLum / lum;
  return `rgb(${Math.round(rgb.r * scale)}, ${Math.round(rgb.g * scale)}, ${Math.round(rgb.b * scale)})`;
}

function getChartTheme() {
  const isLight = !!(document.documentElement && document.documentElement.dataset && document.documentElement.dataset.theme === 'light');
  const cs = typeof getComputedStyle === 'function' ? getComputedStyle(document.documentElement) : null;
  const pick = (name, darkFb, lightFb) => {
    const val = cs ? cs.getPropertyValue(name).trim() : '';
    return val || (isLight ? (lightFb || darkFb) : darkFb);
  };
  const accent   = pick('--accent',    '#6366f1', '#4f46e5');
  const accent2  = pick('--accent2',   '#06b6d4', '#0891b2');
  const accentFg = pick('--accent-fg', '#ffffff', '#ffffff');
  const green    = _chartTuneForLight(pick('--green',  '#4ade80', '#16a34a'), isLight, 0.39);
  const yellow   = _chartTuneForLight(pick('--yellow', '#fbbf24', '#b45309'), isLight, 0.42);
  const border   = pick('--border',    '#2a2a3c', '#d0d0dd');
  const border2  = pick('--border2',   '#353548', '#c0c0cc');
  const muted    = pick('--muted',     '#7070a0', '#6b6b8a');
  const muted2   = pick('--muted2',    '#9090b0', '#5a5a78');
  const text     = pick('--text',      '#e8e8f2', '#1a1a2e');
  const bg       = pick('--bg',        '#08080e', '#f5f5f8');
  const surface  = pick('--surface',   '#111118', '#ffffff');
  const card     = pick('--card',      '#18181f', '#f0f0f5');
  const card2    = pick('--card2',     '#1e1e28', '#e8e8ee');
  return {
    isLight,
    accent,
    accent2,
    accentFg,
    green,
    yellow,
    border,
    border2,
    grid:       _chartAlpha(border, isLight ? 0.85 : 0.62),
    axis:       _chartAlpha(border2, isLight ? 0.9 : 0.7),
    muted,
    muted2,
    text,
    bg,
    surface,
    card,
    card2,
    dotStroke:  _chartAlpha(card, 1),
    pillBg:     _chartAlpha(surface, isLight ? 0.96 : 0.94),
    pillBorder: _chartAlpha(border2, isLight ? 0.9 : 0.85),
    pillShadow: _chartAlpha(isLight ? text : bg, isLight ? 0.14 : 0.55),
    pillText:   text,
  };
}

function _setupChartCanvas(canvas, cssH) {
  if (!canvas || typeof canvas.getContext !== 'function') return null;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;

  const hasRectFn = typeof canvas.getBoundingClientRect === 'function';
  const rect = hasRectFn ? canvas.getBoundingClientRect() : null;
  const rectW = rect && Number.isFinite(rect.width) ? rect.width : 0;
  const clientW = typeof canvas.clientWidth === 'number' ? canvas.clientWidth : 0;
  const offsetW = typeof canvas.offsetWidth === 'number' ? canvas.offsetWidth : 0;
  const hasLayoutMetrics = hasRectFn || typeof canvas.clientWidth === 'number' || typeof canvas.offsetWidth === 'number';

  let measuredW = rectW || clientW || offsetW;
  if (measuredW <= 0) {
    if (hasLayoutMetrics) return null; // hidden / zero-width canvas in DOM
    measuredW = Number(canvas.width) || 600; // minimal VM test stub without layout metrics
  }

  const rawDpr = (typeof window !== 'undefined' && Number(window.devicePixelRatio)) || 1;
  const dpr = Math.min(Math.max(rawDpr, 1), 3);
  const W = Math.max(1, Math.round(measuredW));
  const H = Math.max(1, Math.round(cssH));

  canvas.width = Math.max(1, Math.round(W * dpr));
  canvas.height = Math.max(1, Math.round(H * dpr));
  if (canvas.style) {
    canvas.style.width = '100%';
    canvas.style.height = H + 'px';
    canvas.style.display = 'block';
  }
  if (typeof ctx.setTransform === 'function') {
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  }
  ctx.clearRect(0, 0, W, H);
  return { ctx, W, H, dpr };
}

function _chartMeasureText(ctx, text, approxCharW = 6.5) {
  const s = String(text ?? '');
  if (typeof ctx.measureText === 'function') {
    const m = ctx.measureText(s);
    if (m && Number.isFinite(m.width)) return m.width;
  }
  return s.length * approxCharW;
}

function _chartFormatCompact(val) {
  const n = Number(val) || 0;
  if (Math.abs(n) >= 10000) return Math.round(n / 1000) + 'k';
  if (Math.abs(n) >= 1000) {
    const k = (n / 1000).toFixed(1);
    return (k.endsWith('.0') ? k.slice(0, -2) : k) + 'k';
  }
  return String(Math.round(n));
}

function _chartRoundedRectPath(ctx, x, y, w, h, r) {
  const rad = Math.max(0, Math.min(r, w / 2, h / 2));
  ctx.beginPath();
  ctx.moveTo(x + rad, y);
  ctx.lineTo(x + w - rad, y);
  if (typeof ctx.quadraticCurveTo === 'function') {
    ctx.quadraticCurveTo(x + w, y, x + w, y + rad);
    ctx.lineTo(x + w, y + h - rad);
    ctx.quadraticCurveTo(x + w, y + h, x + w - rad, y + h);
    ctx.lineTo(x + rad, y + h);
    ctx.quadraticCurveTo(x, y + h, x, y + h - rad);
    ctx.lineTo(x, y + rad);
    ctx.quadraticCurveTo(x, y, x + rad, y);
  } else {
    ctx.lineTo(x + w, y + h);
    ctx.lineTo(x, y + h);
  }
  ctx.closePath();
}

function _chartTopRoundedBarPath(ctx, x, y, w, h, r) {
  if (w <= 0 || h <= 0) return false;
  const rad = Math.max(0, Math.min(r, w / 2, h));
  ctx.beginPath();
  ctx.moveTo(x, y + h);
  ctx.lineTo(x, y + rad);
  if (typeof ctx.quadraticCurveTo === 'function' && rad > 0) {
    ctx.quadraticCurveTo(x, y, x + rad, y);
    ctx.lineTo(x + w - rad, y);
    ctx.quadraticCurveTo(x + w, y, x + w, y + rad);
  } else {
    ctx.lineTo(x, y);
    ctx.lineTo(x + w, y);
  }
  ctx.lineTo(x + w, y + h);
  ctx.closePath();
  return true;
}

function _chartTraceMonotone(ctx, points, moveToFirst) {
  const n = points.length;
  if (!n) return;
  if (moveToFirst) ctx.moveTo(points[0].x, points[0].y);
  else ctx.lineTo(points[0].x, points[0].y);
  if (n === 1) return;
  if (n === 2 || typeof ctx.bezierCurveTo !== 'function') {
    for (let i = 1; i < n; i++) ctx.lineTo(points[i].x, points[i].y);
    return;
  }

  // Fritsch-Carlson monotone cubic Hermite spline (smooth & non-overshooting)
  const d = new Array(n - 1);
  for (let i = 0; i < n - 1; i++) {
    const dx = points[i + 1].x - points[i].x;
    d[i] = dx !== 0 ? (points[i + 1].y - points[i].y) / dx : 0;
  }
  const m = new Array(n);
  m[0] = d[0];
  m[n - 1] = d[n - 2];
  for (let i = 1; i < n - 1; i++) {
    if (d[i - 1] * d[i] <= 0) m[i] = 0;
    else m[i] = (d[i - 1] + d[i]) * 0.5;
  }
  for (let i = 0; i < n - 1; i++) {
    if (d[i] === 0) {
      m[i] = 0;
      m[i + 1] = 0;
    } else {
      const a = m[i] / d[i];
      const b = m[i + 1] / d[i];
      const h = Math.hypot(a, b);
      if (h > 3) {
        const t = 3 / h;
        m[i] = t * a * d[i];
        m[i + 1] = t * b * d[i];
      }
    }
  }
  for (let i = 0; i < n - 1; i++) {
    const p0 = points[i];
    const p1 = points[i + 1];
    const dx = (p1.x - p0.x) / 3;
    ctx.bezierCurveTo(
      p0.x + dx, p0.y + m[i] * dx,
      p1.x - dx, p1.y - m[i + 1] * dx,
      p1.x, p1.y
    );
  }
}

function _chartFillArea(ctx, points, topY, baselineY, color, topAlpha) {
  if (points.length < 2) return;
  let fillStyle = _chartAlpha(color, topAlpha * 0.5);
  if (typeof ctx.createLinearGradient === 'function') {
    const grad = ctx.createLinearGradient(0, topY, 0, baselineY);
    grad.addColorStop(0, _chartAlpha(color, topAlpha));
    grad.addColorStop(1, _chartAlpha(color, 0));
    fillStyle = grad;
  }
  ctx.beginPath();
  ctx.moveTo(points[0].x, baselineY);
  _chartTraceMonotone(ctx, points, false);
  ctx.lineTo(points[points.length - 1].x, baselineY);
  ctx.closePath();
  ctx.fillStyle = fillStyle;
  ctx.fill();
}

function _chartDrawDashedGrid(ctx, { pad, W, H, ticks, theme, formatLeft, formatRight }) {
  const plotH = H - pad.t - pad.b;
  ctx.font = `500 10px ${_CHART_FONT_SANS}`;
  ctx.textBaseline = 'middle';
  ticks.forEach(f => {
    const y = Math.round(pad.t + plotH * f) + 0.5;
    const isBaseline = f >= 0.999;
    ctx.beginPath();
    ctx.moveTo(pad.l, y);
    ctx.lineTo(W - pad.r, y);
    ctx.strokeStyle = isBaseline ? theme.axis : theme.grid;
    ctx.lineWidth = 1;
    if (typeof ctx.setLineDash === 'function') {
      ctx.setLineDash(isBaseline ? [] : [3, 4]);
    }
    ctx.stroke();
    if (typeof ctx.setLineDash === 'function') ctx.setLineDash([]);

    ctx.fillStyle = theme.muted;
    if (typeof formatLeft === 'function') {
      ctx.textAlign = 'right';
      ctx.fillText(formatLeft(f), pad.l - 7, y);
    }
    if (typeof formatRight === 'function') {
      ctx.textAlign = 'left';
      ctx.fillText(formatRight(f), W - pad.r + 7, y);
    }
  });
  ctx.textBaseline = 'alphabetic';
}

function _chartDrawXLabels(ctx, labels, toX, y, W, pad, theme) {
  if (!labels.length) return;
  ctx.font = `500 10px ${_CHART_FONT_SANS}`;
  ctx.fillStyle = theme.muted;
  ctx.textBaseline = 'alphabetic';

  const plotW = Math.max(1, W - pad.l - pad.r);
  const maxLabelW = labels.reduce((mx, l) => Math.max(mx, _chartMeasureText(ctx, l, 6)), 24);
  const step = Math.max(1, Math.ceil((labels.length * (maxLabelW + 10)) / plotW));
  const lastIdx = labels.length - 1;
  const shown = [];

  for (let i = 0; i < labels.length; i += step) shown.push(i);
  if (shown[shown.length - 1] !== lastIdx) {
    if (shown.length > 1 && Math.abs(toX(lastIdx) - toX(shown[shown.length - 1])) < maxLabelW + 6) {
      shown[shown.length - 1] = lastIdx;
    } else {
      shown.push(lastIdx);
    }
  }

  shown.forEach(i => {
    const label = labels[i];
    const x = toX(i);
    const halfW = _chartMeasureText(ctx, label, 6) / 2;
    if (x - halfW < 2) {
      ctx.textAlign = 'left';
      ctx.fillText(label, Math.max(2, x - halfW), y);
    } else if (x + halfW > W - 2) {
      ctx.textAlign = 'right';
      ctx.fillText(label, Math.min(W - 2, x + halfW), y);
    } else {
      ctx.textAlign = 'center';
      ctx.fillText(label, x, y);
    }
  });
  ctx.textAlign = 'left';
}

function _chartDrawNode(ctx, x, y, color, theme, isLatest) {
  if (isLatest) {
    ctx.beginPath();
    ctx.arc(x, y, 7.5, 0, Math.PI * 2);
    ctx.fillStyle = _chartAlpha(color, theme.isLight ? 0.18 : 0.26);
    ctx.fill();
  }
  ctx.beginPath();
  ctx.arc(x, y, isLatest ? 4.5 : 3.2, 0, Math.PI * 2);
  ctx.fillStyle = color;
  ctx.fill();
  ctx.strokeStyle = theme.dotStroke;
  ctx.lineWidth = isLatest ? 2 : 1.75;
  ctx.stroke();
}

function _chartDrawLatestCallout(ctx, { x, y, text, color, theme, W, H, pad, minTop = 4 }) {
  ctx.font = `700 11px ${_CHART_FONT_SANS}`;
  const textW = _chartMeasureText(ctx, text, 6.6);
  const pillH = 22;
  const pillW = Math.ceil(8 + 6 + 5 + textW + 8);
  const minX = Math.max(4, pad.l);
  const maxX = Math.max(minX, W - Math.max(4, pad.r) - pillW);
  const pillX = maxX > minX
    ? Math.max(minX, Math.min(maxX, Math.round(x - pillW / 2)))
    : Math.max(4, Math.min(W - pillW - 4, Math.round(x - pillW / 2)));

  const maxY = Math.max(minTop, H - pad.b - pillH - 3);
  let pillY = Math.round(y - pillH - 10);
  if (pillY < minTop) {
    const belowY = Math.round(y + 11);
    pillY = belowY <= maxY ? belowY : minTop;
  }
  pillY = Math.max(minTop, Math.min(maxY, pillY));

  if (typeof ctx.save === 'function') ctx.save();
  ctx.shadowColor = theme.pillShadow;
  ctx.shadowBlur = 8;
  ctx.shadowOffsetX = 0;
  ctx.shadowOffsetY = 2;
  _chartRoundedRectPath(ctx, pillX, pillY, pillW, pillH, pillH / 2);
  ctx.fillStyle = theme.pillBg;
  ctx.fill();
  if (typeof ctx.restore === 'function') ctx.restore();

  _chartRoundedRectPath(ctx, pillX + 0.5, pillY + 0.5, pillW - 1, pillH - 1, (pillH - 1) / 2);
  ctx.strokeStyle = _chartAlpha(color, theme.isLight ? 0.5 : 0.62);
  ctx.lineWidth = 1;
  ctx.stroke();

  ctx.beginPath();
  ctx.arc(pillX + 11, pillY + pillH / 2, 3, 0, Math.PI * 2);
  ctx.fillStyle = color;
  ctx.fill();

  ctx.fillStyle = theme.pillText;
  ctx.font = `700 11px ${_CHART_FONT_SANS}`;
  ctx.textAlign = 'left';
  ctx.textBaseline = 'middle';
  ctx.fillText(text, pillX + 19, pillY + pillH / 2 + 0.5);
  ctx.textBaseline = 'alphabetic';

  return { x: pillX, y: pillY, w: pillW, h: pillH };
}

function _chartDrawTargetLine(ctx, { y, label, pad, W, H, theme, avoidRect }) {
  const ly = Math.round(y) + 0.5;
  ctx.beginPath();
  ctx.moveTo(pad.l, ly);
  ctx.lineTo(W - pad.r, ly);
  ctx.strokeStyle = theme.green;
  ctx.lineWidth = 1.25;
  if (typeof ctx.setLineDash === 'function') ctx.setLineDash([5, 4]);
  ctx.stroke();
  if (typeof ctx.setLineDash === 'function') ctx.setLineDash([]);

  ctx.font = `600 10px ${_CHART_FONT_SANS}`;
  const labelW = _chartMeasureText(ctx, label, 6);
  const chipW = Math.ceil(labelW + 10);
  const chipH = 16;
  const topCandidate = Math.round(y - chipH - 3);
  const chipY = topCandidate >= pad.t ? topCandidate : Math.min(H - pad.b - chipH - 2, Math.round(y + 3));
  let chipX = W - pad.r - chipW;

  if (avoidRect) {
    const overlaps = !(
      chipX + chipW + 4 < avoidRect.x ||
      chipX > avoidRect.x + avoidRect.w + 4 ||
      chipY + chipH + 2 < avoidRect.y ||
      chipY > avoidRect.y + avoidRect.h + 2
    );
    if (overlaps) chipX = pad.l + 4;
  }
  chipX = Math.max(pad.l, Math.min(W - pad.r - chipW, chipX));

  _chartRoundedRectPath(ctx, chipX, chipY, chipW, chipH, 4);
  ctx.fillStyle = _chartAlpha(theme.surface, theme.isLight ? 0.94 : 0.9);
  ctx.fill();
  ctx.strokeStyle = _chartAlpha(theme.green, 0.45);
  ctx.lineWidth = 1;
  ctx.stroke();

  ctx.fillStyle = theme.green;
  ctx.textAlign = 'left';
  ctx.textBaseline = 'middle';
  ctx.fillText(label, chipX + 5, chipY + chipH / 2 + 0.5);
  ctx.textBaseline = 'alphabetic';
}

function _chartDrawLegendRows(ctx, items, { xStart, xEnd, startY, rowHeight = 16, theme }) {
  if (!items.length) return startY;
  ctx.font = `600 11px ${_CHART_FONT_SANS}`;
  const gap = 12;
  const maxW = Math.max(60, xEnd - xStart);
  let lx = xStart;
  let ly = startY;

  items.forEach(item => {
    const swatchW = item.kind === 'dash' ? 14 : 11;
    const itemW = swatchW + 5 + _chartMeasureText(ctx, item.label, 6.2);
    if (lx > xStart && lx + itemW > xStart + maxW) {
      lx = xStart;
      ly += rowHeight;
    }

    if (item.kind === 'bar') {
      _chartRoundedRectPath(ctx, lx, ly - 4, 10, 8, 2.5);
      ctx.fillStyle = item.color;
      ctx.fill();
    } else if (item.kind === 'dash') {
      ctx.beginPath();
      ctx.moveTo(lx, ly);
      ctx.lineTo(lx + 13, ly);
      ctx.strokeStyle = item.color;
      ctx.lineWidth = 2;
      if (typeof ctx.setLineDash === 'function') ctx.setLineDash([4, 2]);
      ctx.stroke();
      if (typeof ctx.setLineDash === 'function') ctx.setLineDash([]);
    } else {
      ctx.beginPath();
      ctx.arc(lx + 4.5, ly, 4, 0, Math.PI * 2);
      ctx.fillStyle = item.color;
      ctx.fill();
    }

    ctx.fillStyle = theme.muted2;
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    ctx.fillText(item.label, lx + swatchW + 4, ly + 0.5);
    lx += itemW + gap;
  });

  ctx.textBaseline = 'alphabetic';
  return ly + rowHeight * 0.5;
}

function _chartDrawEmptyState(ctx, W, H, message, theme) {
  const inset = 10;
  if (W > inset * 2 + 20 && H > inset * 2 + 20) {
    _chartRoundedRectPath(ctx, inset + 0.5, inset + 0.5, W - inset * 2 - 1, H - inset * 2 - 1, 10);
    ctx.strokeStyle = _chartAlpha(theme.border, theme.isLight ? 0.8 : 0.55);
    ctx.lineWidth = 1;
    if (typeof ctx.setLineDash === 'function') ctx.setLineDash([4, 4]);
    ctx.stroke();
    if (typeof ctx.setLineDash === 'function') ctx.setLineDash([]);
  }
  ctx.fillStyle = theme.muted;
  ctx.font = `500 13px ${_CHART_FONT_SANS}`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';

  const maxLineW = Math.max(120, W - 40);
  const words = String(message || '').split(/\s+/).filter(Boolean);
  const lines = [];
  let current = '';
  words.forEach(word => {
    const candidate = current ? current + ' ' + word : word;
    if (current && _chartMeasureText(ctx, candidate, 7) > maxLineW) {
      lines.push(current);
      current = word;
    } else {
      current = candidate;
    }
  });
  if (current) lines.push(current);

  const lineH = 18;
  const startY = H / 2 - ((lines.length - 1) * lineH) / 2;
  lines.forEach((line, idx) => ctx.fillText(line, W / 2, startY + idx * lineH));
  ctx.textBaseline = 'alphabetic';
  ctx.textAlign = 'left';
}

function renderAllVisibleCharts() {
  const progressPage = document.getElementById('page-progress');
  if(!progressPage || !progressPage.classList.contains('active')) return;
  renderWeightChart();
  renderCircChart();
  renderPRVolumeChart();
  renderBFChart();
}

function renderWeightChart() {
  // Sort chronologically before slicing — both write paths keep the array in order
  // for fresh data, but localStorage loaded from an older/imported history may not be.
  // localeCompare on ISO dates (YYYY-MM-DD) is equivalent to date-order comparison.
  const last7 = [...weights].sort((a,b) => a.date.localeCompare(b.date)).slice(-7);
  // parseLocalDate() avoids new Date("YYYY-MM-DD") treating the string as UTC midnight,
  // which shifts the displayed date back one day for users in UTC+ timezones.
  const labels = last7.map(w => parseLocalDate(w.date).toLocaleDateString('en-US',{month:'short',day:'numeric'}));
  const data   = last7.map(w => Number(w.val));
  const canvas = document.getElementById('weightChart');
  const theme = getChartTheme();

  // Update accessible text summary for screen readers
  const desc = document.getElementById('weightChart-desc');
  if(desc) {
    if (!data.length) {
      desc.textContent = 'No weight data yet.';
    } else {
      const latest = data[data.length-1];
      const first = data[0];
      const avg = (data.reduce((a,b) => a + b, 0) / data.length).toFixed(1);
      const delta = (latest - first).toFixed(1);
      const trend = delta > 0 ? `up ${Math.abs(delta)} kg` : (delta < 0 ? `down ${Math.abs(delta)} kg` : 'no change');
      desc.textContent = `7-day weight trend — ${data.length} entries. Latest: ${latest} kg. Average: ${avg} kg. ${trend}`;
    }
  }

  // weightChart stays null — this chart uses custom canvas drawing, not Chart.js.
  // Canvas is redrawn fresh each call via clearRect(); no destroy() needed.
  const setup = _setupChartCanvas(canvas, 172);
  if (!setup) return;
  const { ctx, W, H } = setup;

  if(!data.length) {
    _chartDrawEmptyState(ctx, W, H, 'No weight data yet', theme);
    return;
  }

  const pad = { l: 44, r: 16, t: 34, b: 26 };
  const rawMin = Math.min(...data);
  const rawMax = Math.max(...data);
  const margin = Math.max(1.2, (rawMax - rawMin) * 0.18);
  const minV = rawMin - margin;
  const maxV = rawMax + margin;
  const range = maxV - minV || 1;
  const plotW = W - pad.l - pad.r;
  const plotH = H - pad.t - pad.b;
  const toX = i => pad.l + plotW * (data.length > 1 ? i / (data.length - 1) : 0.5);
  const toY = v => pad.t + plotH * (1 - (v - minV) / range);

  _chartDrawDashedGrid(ctx, {
    pad, W, H, theme,
    ticks: [0, 0.25, 0.5, 0.75, 1],
    formatLeft: f => (maxV - (maxV - minV) * f).toFixed(1),
  });
  _chartDrawXLabels(ctx, labels, toX, H - 8, W, pad, theme);

  const points = data.map((v, i) => ({ x: toX(i), y: toY(v), v }));
  const baselineY = H - pad.b;

  if (points.length >= 2) {
    _chartFillArea(ctx, points, pad.t, baselineY, theme.accent, theme.isLight ? 0.18 : 0.26);
    ctx.beginPath();
    _chartTraceMonotone(ctx, points, true);
    ctx.strokeStyle = theme.accent;
    ctx.lineWidth = 2.5;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.stroke();
  } else {
    ctx.beginPath();
    ctx.moveTo(points[0].x, points[0].y);
    ctx.lineTo(points[0].x, baselineY);
    ctx.strokeStyle = _chartAlpha(theme.accent, 0.35);
    ctx.lineWidth = 1.5;
    if (typeof ctx.setLineDash === 'function') ctx.setLineDash([3, 3]);
    ctx.stroke();
    if (typeof ctx.setLineDash === 'function') ctx.setLineDash([]);
  }

  points.forEach((p, i) => _chartDrawNode(ctx, p.x, p.y, theme.accent, theme, i === points.length - 1));

  const lastPt = points[points.length - 1];
  const latestLabel = `${Number.isInteger(lastPt.v) ? lastPt.v : lastPt.v.toFixed(1)} kg`;
  const pillRect = _chartDrawLatestCallout(ctx, {
    x: lastPt.x,
    y: lastPt.y,
    text: latestLabel,
    color: theme.accent,
    theme,
    W, H, pad,
    minTop: 4,
  });

  const targetWeight = typeof userGoals !== 'undefined' && userGoals ? Number(userGoals.targetWeight) : NaN;
  if (Number.isFinite(targetWeight) && targetWeight > 0 && targetWeight >= minV && targetWeight <= maxV) {
    _chartDrawTargetLine(ctx, {
      y: toY(targetWeight),
      label: `Goal ${targetWeight} kg`,
      pad, W, H, theme,
      avoidRect: pillRect,
    });
  }
}

function recordWeight(val) {
  if(isNaN(val)) {
    alert('Please enter a valid weight number.');
    return false;
  }
  if(val < 30 || val > 300) {
    alert('Weight must be between 30 and 300 kg.');
    return false;
  }
  const today = getLocalDateStr();
  weights = weights.filter(w => w.date !== today);
  weights.push({date:today, val});
  save('fitdash_weights', weights);
  const statW = document.getElementById('stat-weight');
  if (statW) statW.textContent = val;
  renderProgress();
  maybeAutoRecalcGoals('weight');
  return true;
}

function logWeight() {
  if(!recordWeight(parseFloat(document.getElementById('weight-input').value))) return;
  document.getElementById('weight-input').value = '';
  if(typeof renderQuickLog === 'function') renderQuickLog();
}

function deleteWeight(date) {
  if(!confirm(`Delete weight entry for ${date}?`)) return;
  weights = weights.filter(w => w.date !== date);
  save('fitdash_weights', weights);
  // Refresh the dashboard kg stat in case today's entry was removed
  const todayW = weights.find(w => w.date === getLocalDateStr());
  const statEl = document.getElementById('stat-weight');
  if(statEl) statEl.textContent = todayW ? todayW.val : '--';
  renderProgress();
}

function clearWeightHistory() {
  if(!confirm('Clear all weight history? This cannot be undone.')) return;
  weights = [];
  save('fitdash_weights', weights);
  const statEl = document.getElementById('stat-weight');
  if(statEl) statEl.textContent = '—';
  renderProgress();
}

function renderWeightHistory() {
  const el = document.getElementById('weight-history-list');
  if(!el) return;
  if(!weights.length) { el.innerHTML = ''; return; }
  // Show up to 10 most recent entries, newest first
  const sorted = [...weights].sort((a, b) => String(b.date || '').localeCompare(String(a.date || ''))).slice(0, 10);
  el.innerHTML = sorted.map(w => {
    const safeDate = escapeHtml(String(w.date ?? ''));
    const safeVal = escapeHtml(String(w.val ?? ''));
    return `
    <div style="display:flex;align-items:center;justify-content:space-between;
                padding:8px 0;border-bottom:1px solid var(--border)">
      <span style="font-size:13px;color:var(--muted)">${safeDate}</span>
      <div style="display:flex;align-items:center;gap:12px">
        <span style="font-size:15px;font-weight:700;color:var(--text)">${safeVal} kg</span>
        <button data-date="${safeDate}" onclick="deleteWeight(this.dataset.date)"
          title="Delete this entry"
          class="del-btn del-btn-md">×</button>
      </div>
    </div>`;
  }).join('');
}

// ══ PROGRESS PAGE ════════════════════════════════════════════
function renderProgress() {
  const pSesEl = document.getElementById('p-sessions');
  if(pSesEl) pSesEl.textContent = sessions.length;
  const pStrEl = document.getElementById('p-streak');
  if(pStrEl) pStrEl.textContent = calcStreak();
  const pCalEl = document.getElementById('p-total-cals');
  if(pCalEl && typeof totalCalsBurned === 'function') {
    const tc = totalCalsBurned();
    pCalEl.textContent = tc >= 1000 ? (tc/1000).toFixed(1)+'k' : tc;
  }
  renderProgressSummary();
  renderWeekStreak();
  renderWeightChart();
  renderWeightHistory();
  if(typeof renderPRs === 'function') renderPRs();
  renderCircChart();
  renderPRVolumeChart();
  if(typeof getAllLoggedExerciseNames === 'function') renderExerciseProgression();
  if(typeof getWeeklyVolume === 'function') renderWeeklyVolume();
  if(typeof calorieLog !== 'undefined') renderNutritionHistory();
  renderHistoryList();
}

function renderNutritionHistory() {
  const el = document.getElementById('nutrition-history-chart');
  if(!el) return;
  const today = new Date();
  const days = Array.from({length:7}, (_, index) => {
    const date = new Date(today); date.setDate(today.getDate() - (6 - index));
    const key = dateToStableStr(date);
    return { key, label:date.toLocaleDateString('en-US',{weekday:'short'}), calories:(calorieLog[key] || []).reduce((sum, entry) => sum + Number(entry.calories || 0), 0) };
  });
  const max = Math.max(...days.map(day => day.calories), 1);
  el.innerHTML = days.map(day => `<div style="flex:1;height:100%;display:flex;flex-direction:column;justify-content:flex-end;align-items:center;gap:4px"><span style="font-size:10px;color:var(--muted)">${day.calories || ''}</span><div style="width:100%;height:${Math.max(4, Math.round(day.calories / max * 82))}px;background:var(--green);border-radius:4px 4px 0 0"></div><span style="font-size:10px;color:var(--muted)">${day.label}</span></div>`).join('');
}

function renderExerciseProgression() {
  const select = document.getElementById('progress-exercise-select');
  const output = document.getElementById('exercise-progression-output');
  if(!select || !output) return;
  const names = getAllLoggedExerciseNames();
  const previous = select.value;
  select.innerHTML = names.length
    ? names.map(name => `<option value="${escapeHtml(name)}">${escapeHtml(name)}</option>`).join('')
    : '<option value="">No exercise logs yet</option>';
  if(names.includes(previous)) select.value = previous;
  if(!names.length) {
    output.innerHTML = '<div style="font-size:12px;color:var(--muted)">Complete a guided workout or log a set from Quick Log to see exercise progression.</div>';
    return;
  }
  const selected = select.value;
  const hist = getExerciseHistory(selected);
  const setCount = hist.reduce((n, h) => n + h.sets.length, 0);
  const bestE1RM = Math.max(0, ...hist.map(h => h.bestE1RM));
  const bestWeight = Math.max(0, ...hist.map(h => Math.max(...h.sets.map(set => set.weight))));
  const totalVolume = hist.reduce((sum, h) => sum + h.volume, 0);
  const sug = suggestTopSet(selected, LEVEL_CONFIG[trainingLevel]);
  const recent = hist.slice(-12);
  const maxE = Math.max(1, ...recent.map(h => h.bestE1RM));
  const maxV = Math.max(1, ...recent.map(h => h.volume));
  const volTotalLabel = totalVolume >= 10000 ? (totalVolume/1000).toFixed(1) + 't' : totalVolume + 'kg';
  const trend = getE1RMTrend(selected);

  output.innerHTML = `<div class="progression-stats">
    <div class="stat-card"><div class="stat-num">${setCount}</div><div class="stat-label">Sets logged</div></div>
    <div class="stat-card"><div class="stat-num">${bestWeight}</div><div class="stat-label">Best kg</div></div>
    <div class="stat-card"><div class="stat-num">${bestE1RM || '—'}</div><div class="stat-label">Best e1RM</div></div>
    <div class="stat-card"><div class="stat-num">${volTotalLabel}</div><div class="stat-label">Total volume</div></div>
  </div>
  ${sug ? `<div class="wo-suggest">🎯 Next session: <strong style="color:var(--green)">${formatSet(sug.weight, sug.reps)}</strong> — ${escapeHtml(sug.reason)}</div>` : ''}
  ${trend !== null ? `<div style="font-size:12px;color:var(--muted);margin:6px 0">e1RM last 4 weeks: <strong style="color:${trend >= 0 ? 'var(--green)' : 'var(--yellow)'}">${trend >= 0 ? '+' : ''}${trend} kg</strong></div>` : ''}
  ${recent.length > 1 ? `<div style="display:flex;gap:12px;font-size:10px;color:var(--muted);margin:10px 0 4px"><span><span style="display:inline-block;width:8px;height:8px;background:var(--yellow);border-radius:2px"></span> e1RM</span><span><span style="display:inline-block;width:8px;height:8px;background:var(--blue);border-radius:2px"></span> Volume</span></div>
  <div style="display:flex;align-items:flex-end;gap:4px;height:70px;margin-bottom:10px" aria-label="e1RM and volume per session">${recent.map(h => `<div style="flex:1;display:flex;gap:1px;align-items:flex-end;height:100%" title="${escapeHtml(h.date)}: e1RM ${h.bestE1RM} kg, volume ${h.volume} kg">
      <div style="flex:1;height:${Math.max(4, Math.round(h.bestE1RM / maxE * 100))}%;background:var(--yellow);border-radius:2px 2px 0 0"></div>
      <div style="flex:1;height:${Math.max(4, Math.round(h.volume / maxV * 100))}%;background:var(--blue);border-radius:2px 2px 0 0"></div>
    </div>`).join('')}</div>` : ''}
  <div style="display:grid;grid-template-columns:minmax(0,1fr) auto auto auto;gap:4px 10px;font-size:12px;align-items:center;overflow-wrap:anywhere">
    <span style="color:var(--muted);font-size:10px">Date</span><span style="color:var(--muted);font-size:10px">Top set</span><span style="color:var(--muted);font-size:10px">e1RM</span><span style="color:var(--muted);font-size:10px">Volume</span>
    ${hist.slice(-8).reverse().map(h => `<span>${escapeHtml(h.date)} <span style="color:var(--muted)">(${h.sets.length} sets)</span></span><strong>${formatSet(h.topSet.weight, h.topSet.reps)}</strong><span>${h.bestE1RM || '—'}</span><span>${h.volume} kg</span>`).join('')}
  </div>`;
}

function renderWeeklyVolume() {
  const chart = document.getElementById('weekly-volume-chart');
  const summary = document.getElementById('weekly-volume-summary');
  if(!chart || !summary) return;
  const weeks = getWeeklyVolume(8);
  const cur = weeks[weeks.length - 1], prev = weeks[weeks.length - 2];
  if(weeks.every(w => !w.volume)) {
    summary.innerHTML = '<span style="color:var(--muted)">Log sets with weight to see weekly volume.</span>';
    chart.innerHTML = '';
    return;
  }
  const delta = prev.volume && cur.volume ? Math.round((cur.volume - prev.volume) / prev.volume * 100) : null;
  summary.innerHTML = `This week: <strong>${formatVolume(cur.volume)}</strong> (${cur.sets} sets) · Last week: <strong>${formatVolume(prev.volume)}</strong>` +
    (delta !== null ? ` · <strong style="color:${delta >= 0 ? 'var(--green)' : 'var(--yellow)'}">${delta >= 0 ? '+' : ''}${delta}%</strong>` : '');
  const max = Math.max(1, ...weeks.map(w => w.volume));
  chart.innerHTML = weeks.map(w => {
    const label = parseLocalDate(w.start).toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
    const short = w.volume >= 1000 ? (w.volume / 1000).toFixed(1) + 't' : (w.volume || '');
    return `<div style="flex:1;min-width:0;height:100%;display:flex;flex-direction:column;justify-content:flex-end;align-items:center;gap:4px" title="Week of ${label}: ${w.volume} kg, ${w.sets} sets"><span style="font-size:10px;color:var(--muted)">${short}</span><div style="width:100%;height:${Math.max(4, Math.round(w.volume / max * 82))}px;background:var(--blue);border-radius:4px 4px 0 0"></div><span style="font-size:10px;color:var(--muted);white-space:nowrap">${label}</span></div>`;
  }).join('');
}

function renderProgressSummary() {
  const sleepAvgEl = document.getElementById('ps-sleep');
  const waterEl = document.getElementById('ps-water');
  const weightEl = document.getElementById('ps-weight-change');
  const bfEl = document.getElementById('ps-bf-progress');

  const last7 = [...sleepHistory].sort((a,b) => a.date.localeCompare(b.date)).slice(-7);
  const avgSleep = last7.length ? (Math.round((last7.reduce((sum,s) => sum + s.hours, 0) / last7.length) * 10) / 10) : null;
  if(sleepAvgEl) sleepAvgEl.textContent = avgSleep ? `${avgSleep}h` : 'No data';

  const todayWater = waterLog.date === getLocalDateStr() ? waterLog.ml : 0;
  const waterTarget = userGoals.waterTarget || 3000;
  const waterPct = Math.min(100, waterTarget ? Math.round(todayWater / waterTarget * 100) : 0);
  if(waterEl) waterEl.textContent = `${waterPct}%`;

  const sortedWeights = [...weights].sort((a,b) => a.date.localeCompare(b.date));
  const recent = sortedWeights.slice(-8);
  if(weightEl) {
    if(recent.length > 1) {
      const first = recent[0].val;
      const last = recent[recent.length-1].val;
      const diff = Math.round((last - first) * 10) / 10;
      weightEl.textContent = `${diff >= 0 ? '+' : ''}${diff}kg`;
    } else {
      weightEl.textContent = 'Not enough data';
    }
  }

  const bodyDiff = bodyComp.length > 1 ? Math.round((bodyComp[bodyComp.length-1].bf - bodyComp[0].bf) * 10) / 10 : null;
  if(bfEl) bfEl.textContent = bodyDiff !== null ? `${bodyDiff > 0 ? '+' : ''}${bodyDiff}%` : 'No data';
}

async function generateWeeklyReport() {
  const button = document.getElementById('weekly-report-btn');
  const status = document.getElementById('weekly-report-status');
  const output = document.getElementById('weekly-report-output');
  if(providerRequiresApiKey(aiConfig.provider) && !getProviderApiKey(aiConfig.provider)) {
    status.textContent = 'Set up an AI provider in Settings first.';
    status.style.color = 'var(--orange)';
    return;
  }
  if(aiConfig.shareHealthData === false) {
    status.textContent = 'Enable health and progress data sharing in AI settings to generate a personal report.';
    status.style.color = 'var(--orange)';
    return;
  }

  const today = new Date();
  const start = new Date(today);
  start.setDate(today.getDate() - 6);
  const startKey = dateToStableStr(start);
  const endKey = dateToStableStr(today);
  const weekSessions = sessions.filter(session => session.date >= startKey && session.date <= endKey);
  const weekWeights = weights.filter(weight => weight.date >= startKey && weight.date <= endKey);
  const weekFood = Object.entries(calorieLog)
    .filter(([date]) => date >= startKey && date <= endKey)
    .flatMap(([, foods]) => foods || []);
  const weekSleep = sleepHistory.filter(entry => entry.date >= startKey && entry.date <= endKey);
  const foodCalories = weekFood.reduce((total, food) => total + (food.calories || 0), 0);
  const averageSleep = weekSleep.length
    ? (weekSleep.reduce((total, entry) => total + Number(entry.hours || 0), 0) / weekSleep.length).toFixed(1)
    : 'no data';
  const reportData = `Period: ${startKey} to ${endKey}
Training sessions: ${weekSessions.length}
Cardio logged this week: ${cardioMins} minutes
Weight entries: ${weekWeights.map(weight => `${weight.date}: ${weight.val}kg`).join(', ') || 'none'}
Food calories logged: ${foodCalories} across ${weekFood.length} entries
Average sleep: ${averageSleep} hours
Personal records: ${Object.keys(prs).length}`;

  button.disabled = true;
  status.textContent = 'Generating report...';
  status.style.color = 'var(--muted)';
  output.textContent = '';
  try {
    const response = await callAI([
      { role:'system', content:buildSystemPrompt() },
      { role:'user', content:`Create a concise weekly fitness report from this data. Include: wins, risks or missing data, and 3 practical priorities for next week. Do not invent measurements or medical conclusions.\n\n${reportData}` }
    ]);
    output.innerHTML = formatAIResponse(response);
    status.textContent = 'Report generated.';
    status.style.color = 'var(--green)';
  } catch(err) {
    status.textContent = `Report failed: ${err.message.slice(0,140)}`;
    status.style.color = 'var(--red)';
  } finally {
    button.disabled = false;
  }
}

function renderWeekStreak() {
  const el = document.getElementById('streak-bar');
  if(!el) return;
  const days=['Mon','Tue','Wed','Thu','Fri','Sat','Sun'];
  const today = new Date();
  const todayDay = (today.getDay()+6)%7; // 0=Mon
  // dateToStableStr avoids locale-dependent toDateString() output (e.g. "Wed Aug 01" varies by locale)
  const daysWithSession = new Set(sessions.map(s=>dateToStableStr(parseLocalDate(s.date))));
  el.innerHTML = days.map((d,i) => {
    const dt = new Date(today);
    dt.setDate(today.getDate()-(todayDay-i));
    const done = daysWithSession.has(dateToStableStr(dt));
    const isToday = i === todayDay;
    return `<div class="streak-day ${done?'done':''} ${isToday?'today':''}">${d}</div>`;
  }).join('');
}

function renderHistoryList() {
  const el = document.getElementById('history-list');
  if(!el) return;
  if(!sessions.length) {
    el.innerHTML = '<div class="empty-state"><div class="empty-icon">📋</div><p>No sessions yet.<br>Log your first workout on the Training page.</p></div>';
    return;
  }
  const sorted = [...sessions].reverse().slice(0,20);
  el.innerHTML = sorted.map(s => {
    const d        = parseLocalDate(s.date);
    const dateStr  = d.toLocaleDateString('en-US',{month:'short',day:'numeric',year:'numeric'});
    const durLabel = s.durationSecs
      ? `⏱ ${String(Math.floor(s.durationSecs/60)).padStart(2,'0')}:${String(s.durationSecs%60).padStart(2,'0')}`
      : '';
    const calLabel = s.caloriesBurned ? `🔥 ${s.caloriesBurned} cal` : '';
    const volLabel = s.volumeKg       ? `📦 ${s.volumeKg} kg` : `${countSets(s)} sets`;
    const chips    = [dateStr, durLabel, calLabel, volLabel].filter(Boolean).join(' · ');
    return `<div class="history-item">
      <div class="history-date">
        <div class="history-day">${d.toLocaleDateString('en-US',{weekday:'short'})}</div>
        <div class="history-dd">${d.getDate()}</div>
      </div>
      <div class="history-body" style="flex:1">
        <div class="history-title">Full Body Session</div>
        <div class="history-detail" style="color:var(--muted2);font-size:11px">${chips}</div>
        ${s.notes?`<div class="history-detail" style="margin-top:3px;color:var(--muted)">${escapeHtml(s.notes.slice(0,80))}</div>`:''}
      </div>
      <button onclick="openShareCardForSession(${s.id})" title="Share workout card" aria-label="Share workout card" class="hist-share-btn" style="margin-left:8px">📤</button>
      <button onclick="deleteSession(${s.id})" title="Delete this session" class="del-btn del-btn-md" style="flex-shrink:0;margin-left:8px">×</button>
    </div>`;
  }).join('');
}

function exportCSV() {
  if(!sessions.length) {
    alert('No sessions to export yet. Log a workout first.');
    return;
  }
  const header = 'Date,Duration(min),Calories,Volume(kg),Sets,Notes';
  const rows   = sessions.map(s => {
    const dur = s.durationSecs ? (s.durationSecs/60).toFixed(1) : '';
    return [
      s.date,
      dur,
      s.caloriesBurned || '',
      s.volumeKg       || '',
      countSets(s),
      `"${(s.notes||'').replace(/"/g,'""')}"`
    ].join(',');
  });
  const csv = [header, ...rows].join('\n');
  // data: URIs have strict browser length limits and silently fail on large histories.
  // Blob + createObjectURL works for any size and is revoked immediately after click.
  const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
  const url  = URL.createObjectURL(blob);
  const a    = document.createElement('a');
  a.href     = url;
  a.download = 'workout-log.csv';
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

function clearHistory() {
  if(!confirm('Clear all session history? This cannot be undone.')) return;
  sessions=[];
  save('fitdash_sessions', sessions);
  renderDashboard();           // ← streak, session count, last session label were left stale without this
  renderTrainingHistory();     // ← history list on Training tab also stale without this
  renderProgress();
}

// ══ SETTINGS ═════════════════════════════════════════════
let userProfile = safeLoad('fitdash_profile', {});
let userGoals   = safeLoad('fitdash_goals', {});
let aiConfig    = safeLoad('fitdash_ai_config', { provider:'groq', model:'llama-3.1-8b-instant', apiKey:'', apiKeys:{}, storeKey:true, shareHealthData:true, webSearch:true });
if(aiConfig.provider === 'openrouter' && aiConfig.model === 'mistralai/mistral-7b-instruct') aiConfig.model = 'mistralai/mistral-nemo';

function getProviderApiKey(provider) {
  if(!aiConfig.apiKeys || typeof aiConfig.apiKeys !== 'object') aiConfig.apiKeys = {};
  if(aiConfig.apiKey && !aiConfig.apiKeys[aiConfig.provider]) aiConfig.apiKeys[aiConfig.provider] = aiConfig.apiKey;
  return aiConfig.apiKeys[provider] || '';
}

const CUSTOM_MODEL_VALUE = '__custom_model__';

var AI_MODELS = {
  groq: [
    { id:'llama-3.1-8b-instant', name:'Llama 3.1 8B (fast)' },
    { id:'llama-3.3-70b-versatile', name:'Llama 3.3 70B (quality)' },
  ],
  gemini: [
    { id:'gemini-2.5-flash-lite', name:'Gemini 2.5 Flash-Lite (free)' },
    { id:'gemini-2.5-flash', name:'Gemini 2.5 Flash (free)' },
  ],
  openrouter: [
    { id:'openrouter/auto', name:'OpenRouter Auto (recommended)' },
    { id:'meta-llama/llama-3.1-8b-instruct', name:'Llama 3.1 8B' },
    { id:'mistralai/mistral-nemo', name:'Mistral Nemo' },
    { id:'deepseek/deepseek-r1', name:'DeepSeek R1' },
  ],
  ollama: [
    { id:'llama3.2', name:'Llama 3.2 (local)' },
    { id:'qwen2.5:7b', name:'Qwen 2.5 7B (local)' },
    { id:'gemma3:4b', name:'Gemma 3 4B (local)' },
  ]
};

const AI_MODEL_CACHE_KEY = 'fitdash_ai_models';
const AI_MODEL_CACHE_TTL = 12 * 60 * 60 * 1000;
let liveModelCache = safeLoad(AI_MODEL_CACHE_KEY, {});
const liveModelRequests = {};

function getLiveModels(provider) {
  const entry = liveModelCache[provider];
  return entry && Array.isArray(entry.models) && entry.models.length ? entry.models : null;
}

// Curated picks still offered by the provider; also used as the fallback chain in callAI.
function getRecommendedModels(provider) {
  const curated = AI_MODELS[provider] || [];
  const live = getLiveModels(provider);
  if(!live) return curated;
  const liveIds = new Set(live.map(m => m.id));
  return curated.filter(m => liveIds.has(m.id));
}

function getModelsForProvider(provider) {
  const recommended = getRecommendedModels(provider);
  const live = getLiveModels(provider) || [];
  const recIds = new Set(recommended.map(m => m.id));
  return [
    ...recommended.map(m => ({ ...m, group:'Recommended' })),
    ...live.filter(m => !recIds.has(m.id)).map(m => ({ ...m, group: m.free ? 'Free' : 'All models' })),
  ];
}

function modelOptionsHtml(models, selected) {
  const groups = {};
  models.forEach(m => { (groups[m.group || 'Models'] = groups[m.group || 'Models'] || []).push(m); });
  const order = ['Recommended', 'Free', 'All models'];
  return Object.entries(groups).sort(([a], [b]) => (order.indexOf(a) + 1 || 99) - (order.indexOf(b) + 1 || 99)).map(([label, list]) =>
    `<optgroup label="${escapeHtml(label)}">${list.map(m =>
      `<option value="${escapeHtml(m.id)}"${m.id === selected ? ' selected' : ''}>${escapeHtml(m.name || m.id)}</option>`).join('')}</optgroup>`
  ).join('');
}

const NON_CHAT_MODEL_RE = /whisper|tts|guard|embed|imagen|veo|aqa|image-generation|playai|orpheus|transcribe/i;

async function fetchProviderModels(provider, apiKey) {
  if(provider === 'openrouter') {
    const res = await fetch('https://openrouter.ai/api/v1/models');
    if(!res.ok) throw new Error(`${res.status}`);
    const data = await res.json();
    return (data.data || [])
      .filter(m => !m.architecture?.output_modalities || m.architecture.output_modalities.includes('text'))
      .map(m => ({ id:m.id, name:m.name || m.id, free: m.id.endsWith(':free') || (m.pricing?.prompt === '0' && m.pricing?.completion === '0') }));
  }
  if(provider === 'groq') {
    if(!apiKey) return null;
    const res = await fetch('https://api.groq.com/openai/v1/models', { headers:{ Authorization:`Bearer ${apiKey}` } });
    if(!res.ok) throw new Error(`${res.status}`);
    const data = await res.json();
    return (data.data || []).filter(m => m.active !== false && !NON_CHAT_MODEL_RE.test(m.id)).map(m => ({ id:m.id, name:m.id }));
  }
  if(provider === 'gemini') {
    if(!apiKey) return null;
    const res = await fetch(`https://generativelanguage.googleapis.com/v1beta/models?pageSize=1000&key=${encodeURIComponent(apiKey)}`);
    if(!res.ok) throw new Error(`${res.status}`);
    const data = await res.json();
    return (data.models || [])
      .filter(m => (m.supportedGenerationMethods || []).includes('generateContent') && !NON_CHAT_MODEL_RE.test(m.name))
      .map(m => ({ id:m.name.replace(/^models\//, ''), name:m.displayName || m.name }));
  }
  if(provider === 'ollama') {
    const res = await fetch('http://localhost:11434/api/tags');
    if(!res.ok) throw new Error(`${res.status}`);
    const data = await res.json();
    return (data.models || []).map(m => ({ id:m.name, name:`${m.name} (local)` }));
  }
  return null;
}

// Fetches the provider's live model list (cached), drops retired curated models and switches
// away from a retired curated model. Custom IDs are never auto-replaced.
async function refreshProviderModels(provider, { force = false, apiKey } = {}) {
  const key = apiKey !== undefined ? apiKey : getProviderApiKey(provider);
  const entry = liveModelCache[provider];
  if(!force && entry && Date.now() - entry.fetchedAt < AI_MODEL_CACHE_TTL) return getLiveModels(provider);
  if(liveModelRequests[provider]) return liveModelRequests[provider];
  liveModelRequests[provider] = (async () => {
    try {
      const models = await fetchProviderModels(provider, key);
      if(!models || !models.length) return getLiveModels(provider);
      models.sort((a, b) => (a.name || a.id).localeCompare(b.name || b.id));
      liveModelCache[provider] = { fetchedAt: Date.now(), models };
      save(AI_MODEL_CACHE_KEY, liveModelCache);
      replaceRetiredModel(provider);
      return models;
    } finally {
      delete liveModelRequests[provider];
    }
  })();
  return liveModelRequests[provider];
}

function replaceRetiredModel(provider) {
  if(aiConfig.provider !== provider) return;
  const live = getLiveModels(provider);
  if(!live || live.some(m => m.id === aiConfig.model)) return;
  if(!(AI_MODELS[provider] || []).some(m => m.id === aiConfig.model)) return;
  const replacement = getRecommendedModels(provider)[0] || live[0];
  if(replacement) setActiveModel(replacement.id);
}

function setActiveModel(model) {
  aiConfig.model = model;
  const stored = safeLoad('fitdash_ai_config', {});
  if(stored && typeof stored === 'object') save('fitdash_ai_config', { ...stored, provider: aiConfig.provider, model });
  if(typeof updateChatModelLabel === 'function') updateChatModelLabel();
  if(typeof renderNutritionAIStatus === 'function') renderNutritionAIStatus();
  const providerSelect = document.getElementById('s-ai-provider');
  if(providerSelect && providerSelect.value === aiConfig.provider) loadModelOptions(model);
}

async function refreshModelsFromSettings() {
  const provider = document.getElementById('s-ai-provider').value;
  const keyEl = document.getElementById('s-api-key-' + provider);
  const apiKey = provider === 'ollama' ? '' : (keyEl ? keyEl.value.trim() : '');
  const statusEl = document.getElementById('ai-models-status');
  if(statusEl) statusEl.textContent = 'Refreshing models...';
  try {
    const models = await refreshProviderModels(provider, { force:true, apiKey });
    if(statusEl) statusEl.textContent = models
      ? `${models.length} models available from your provider.`
      : 'Enter an API key to load this provider\u2019s model list.';
  } catch(err) {
    if(statusEl) statusEl.textContent = 'Could not load the model list (' + err.message + '). Showing built-in models.';
  }
  loadModelOptions(getSelectedModelValue());
}

function renderSettings() {
  const p = userProfile || {};
  const g = userGoals || {};
  const a = aiConfig || {};
  const setVal = (id, val) => {
    const el = document.getElementById(id);
    if (el) el.value = val;
  };
  const setGoalVal = (id, val) => {
    const el = document.getElementById(id);
    if (!el) return;
    el.value = (val !== null && val !== undefined && val !== '') ? String(val) : '';
  };
  const setChk = (id, val) => {
    const el = document.getElementById(id);
    if (el) el.checked = !!val;
  };

  if(p.height)   setVal('s-height', p.height);
  if(p.weight)   setVal('s-weight', p.weight);
  if(p.age)      setVal('s-age', p.age);
  if(p.gender)   setVal('s-gender', p.gender);
  if(p.activity) setVal('s-activity', p.activity);

  setGoalVal('s-target-weight', g.targetWeight);
  setGoalVal('s-target-bf', g.targetBF);
  setGoalVal('s-cal-target', g.calTarget);
  setGoalVal('s-protein-target', g.proteinTarget);
  setGoalVal('s-carb-target', g.carbTarget);
  setGoalVal('s-fat-target', g.fatTarget);
  setGoalVal('s-water-target', g.waterTarget);
  setVal('s-cuisine', g.cuisinePref || 'both');
  setChk('s-auto-recomp', !!g.autoRecomp);
  setChk('s-recomp-cycling', !!g.recompCycling);

  if(typeof syncEquipmentCheckboxes === 'function') syncEquipmentCheckboxes();
  setVal('s-limitations', p.limitations || '');
  setVal('s-cardio-focus', p.cardioFocus || 'strength');
  if(typeof renderProgressionSettings === 'function') renderProgressionSettings();
  renderCardioPlan();
  renderSavedGroceryList();
  selectGoal(g.goalType || 'recomp');
  if(a.provider) setVal('s-ai-provider', a.provider);
  setChk('s-api-store', !!a.storeKey);
  ['groq', 'gemini', 'openrouter'].forEach(prov => {
    const el = document.getElementById('s-api-key-' + prov);
    if(el) el.value = getProviderApiKey(prov) || '';
  });
  setChk('s-ai-share-health', a.shareHealthData !== false);
  setChk('s-ai-web-search', a.webSearch !== false);
  if(document.getElementById('s-ai-provider') && document.getElementById('s-ai-model')) {
    loadModelOptions(a.model);
  }
  if(typeof renderWeekPlanSettings === 'function') { renderWeekPlanSettings(); renderReminderSettings(); }
  if(typeof renderPersonalizeSettings === 'function') renderPersonalizeSettings();
}

function saveProfileSettings() {
  const hRaw = String(document.getElementById('s-height')?.value ?? '').trim();
  const wRaw = String(document.getElementById('s-weight')?.value ?? '').trim();
  const aRaw = String(document.getElementById('s-age')?.value ?? '').trim();

  let h = null;
  if (hRaw !== '') {
    h = Number(hRaw);
    if (!Number.isFinite(h) || h < 100 || h > 250) {
      alert('Invalid height. Please enter a value between 100 and 250 cm.');
      return;
    }
  }

  let w = null;
  if (wRaw !== '') {
    w = Number(wRaw);
    if (!Number.isFinite(w) || w < 30 || w > 300) {
      alert('Invalid weight. Please enter a value between 30 and 300 kg.');
      return;
    }
  }

  let a = null;
  if (aRaw !== '') {
    a = Number(aRaw);
    if (!Number.isFinite(a) || !Number.isInteger(a) || a < 10 || a > 100) {
      alert('Invalid age. Please enter a whole number between 10 and 100.');
      return;
    }
  }

  userProfile = {
    ...userProfile,
    height: h,
    weight: w,
    age: a,
    gender:   document.getElementById('s-gender').value,
    activity: document.getElementById('s-activity').value,
  };
  save('fitdash_profile', userProfile);
  maybeAutoRecalcGoals('profile');
  alert('Profile saved!');
}

function saveTrainingPreferences() {
  const equipment = [...document.querySelectorAll('#equipment-options input:checked')].map(input => input.value);
  if(equipment.includes('machines')) equipment.push('cables');
  userProfile.equipment = equipment;
  // An offline Express preview was built for the old gear; keep an AI one until the user replaces it.
  if(typeof currentGenerated !== 'undefined' && currentGenerated && currentGenerated.source !== 'ai') currentGenerated = null;
  _cachedFullPlanDeps = '';
  refreshRoutineViews();
  userProfile.limitations = document.getElementById('s-limitations').value.trim();
  userProfile.cardioFocus = document.getElementById('s-cardio-focus').value;
  save('fitdash_profile', userProfile);
  renderCardioPlan();
  alert('Training preferences saved!');
}

function renderCardioPlan() {
  const el = document.getElementById('cardio-plan-preview');
  if(!el) return;
  const focus = userProfile.cardioFocus || 'strength';
  const total = focus === 'cardio' ? 300 : 150;
  const trainingDays = (userProfile.schedule || [1,3,5]).slice(0,3);
  const names = ['Sun','Mon','Tue','Wed','Thu','Fri','Sat'];
  const minutes = trainingDays.length ? Math.floor(total / trainingDays.length) : total;
  const remainder = trainingDays.length ? total - minutes * trainingDays.length : 0;
  const plan = trainingDays.map((day, index) => `${names[day]}: ${minutes + (index === 0 ? remainder : 0)} min LISS cardio`).join(' · ');
  el.innerHTML = `<div style="font-size:12px;font-weight:700">Weekly cardio target: ${total} minutes</div><div style="font-size:12px;color:var(--muted);margin-top:5px">${plan || 'Choose training days to build a cardio plan.'}</div>`;
}

function setPlanningStatus(message, color) {
  const el = document.getElementById('planning-tools-status');
  if(el) { el.textContent = message; el.style.color = color || 'var(--muted)'; }
}

function renderSavedGroceryList() {
  const el = document.getElementById('saved-grocery-list');
  if(!el) return;
  const list = safeLoad('fitdash_grocery_list', []);
  el.innerHTML = list.length ? `<strong>Saved grocery list</strong><br>${list.map(item => `• ${escapeHtml(item)}`).join('<br>')}` : '';
}

function downloadText(filename, text, type='text/plain') {
  const url = URL.createObjectURL(new Blob([text], {type}));
  const link = document.createElement('a'); link.href = url; link.download = filename; link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

async function generateGroceryList() {
  if(providerRequiresApiKey(aiConfig.provider) && !getProviderApiKey(aiConfig.provider)) { setPlanningStatus('Set up an AI provider first.', 'var(--orange)'); return; }
  setPlanningStatus('Generating grocery list...');
  try {
    const response = await callAI([{role:'system',content:'Create a concise grocery list. Group items by protein, produce, grains, dairy, and pantry. Return plain text only.'},{role:'user',content:`Build a grocery list from my selected ${activePlan} meal plan and ${userGoals.cuisinePref || 'both'} cuisine preference. Include practical quantities for one week.`}]);
    downloadText('reprix-grocery-list.txt', response);
    setPlanningStatus('Grocery list downloaded.');
  } catch(err) { setPlanningStatus(`Grocery list failed: ${err.message.slice(0,100)}`, 'var(--red)'); }
}

function adjustCaloriesFromTrend() {
  const recent = [...weights].sort((a,b) => a.date.localeCompare(b.date)).slice(-4);
  const current = getTodayCalorieTarget();
  if(recent.length < 2 || !current) { setPlanningStatus('Log at least two weights and set a calorie target first.', 'var(--orange)'); return; }
  const change = recent[recent.length - 1].val - recent[0].val;
  const delta = userGoals.goalType === 'bulk' ? (change <= 0 ? 100 : 0) : (change >= 0 ? -100 : 0);
  if(!delta) { setPlanningStatus('Current weight trend does not require an adjustment.'); return; }
  userGoals.calTarget = Math.max(800, current + delta);
  save('fitdash_goals', userGoals);
  setPlanningStatus(`Suggested calorie target: ${userGoals.calTarget} kcal (${delta > 0 ? '+' : ''}${delta}). Review before applying.`);
}

function showDeloadRecommendation() {
  const recent = [...sessions].sort((a,b) => a.date.localeCompare(b.date)).slice(-3);
  const volumes = recent.map(session => Number(session.volumeKg || 0));
  const rising = volumes.length === 3 && volumes[2] >= volumes[1] && volumes[1] >= volumes[0] && volumes[2] > 0;
  setPlanningStatus(rising ? 'Deload suggestion: reduce load or sets by 30–40% for one week if soreness, fatigue, or performance drop is present.' : 'No automatic deload signal. Use a deload if fatigue, soreness, or performance decline persists.', rising ? 'var(--orange)' : 'var(--muted)');
}

function exportProgressReport() {
  const text = `Reprix Progress Report\nGenerated: ${new Date().toLocaleString()}\n\nSessions: ${sessions.length}\nCardio this week: ${cardioMins} minutes\nLatest weight: ${weights.length ? weights[weights.length-1].val + ' kg' : 'No data'}\nPersonal records: ${Object.keys(prs).length}\n\nThis report is for personal tracking and is not medical advice.`;
  const win = window.open('', '_blank');
  if(win) { win.document.write(`<pre style="font:16px system-ui;white-space:pre-wrap;padding:30px">${escapeHtml(text)}</pre>`); win.document.close(); win.print(); }
  else downloadText('reprix-progress-report.txt', text);
}

function _getBackupWebCrypto() {
  if (typeof crypto !== 'undefined' && crypto && crypto.subtle) return crypto;
  if (typeof globalThis !== 'undefined' && globalThis.crypto && globalThis.crypto.subtle) return globalThis.crypto;
  if (typeof window !== 'undefined' && window.crypto && window.crypto.subtle) return window.crypto;
  return null;
}

async function exportEncryptedBackup() {
  const password = prompt('Enter a password for this encrypted backup:');
  if (!password) return;
  const webCrypto = _getBackupWebCrypto();
  if (!webCrypto || !webCrypto.subtle || typeof webCrypto.getRandomValues !== 'function') {
    setPlanningStatus('Encrypted backup is not supported in this browser.', 'var(--red)');
    return;
  }
  const data = {};
  for (let i = 0; i < localStorage.length; i++) {
    const key = localStorage.key(i);
    if (!key || !key.startsWith('fitdash_') || BACKUP_EXCLUDED_KEYS.includes(key)) continue;
    data[key] = localStorage.getItem(key);
  }
  const encoder = new TextEncoder();
  const salt = webCrypto.getRandomValues(new Uint8Array(16));
  const iv = webCrypto.getRandomValues(new Uint8Array(12));
  const baseKey = await webCrypto.subtle.importKey('raw', encoder.encode(password), 'PBKDF2', false, ['deriveKey']);
  const key = await webCrypto.subtle.deriveKey(
    { name: 'PBKDF2', salt, iterations: 100000, hash: 'SHA-256' },
    baseKey,
    { name: 'AES-GCM', length: 256 },
    false,
    ['encrypt']
  );
  const ciphertext = await webCrypto.subtle.encrypt({ name: 'AES-GCM', iv }, key, encoder.encode(JSON.stringify(data)));
  const payload = {
    version: 1,
    encrypted: true,
    format: 'reprix-encrypted-backup',
    salt: Array.from(salt),
    iv: Array.from(iv),
    data: Array.from(new Uint8Array(ciphertext)),
  };
  downloadText('reprix-encrypted-backup.json', JSON.stringify(payload), 'application/json');
  setPlanningStatus('Encrypted backup downloaded (API keys & cloud tokens excluded). Keep the password safe.');
  return payload;
}

// ══ BODY RECOMPOSITION ENGINE & GOAL UPDATER ═════════════════
const _GOAL_NUMERIC_RANGES = {
  calTarget:         { min: 800,  max: 6000, decimals: 0, label: 'Daily Calorie Target', unit: 'kcal' },
  trainingCalTarget: { min: 800,  max: 6000, decimals: 0, label: 'Training Day Calories', unit: 'kcal' },
  restCalTarget:     { min: 800,  max: 6000, decimals: 0, label: 'Rest Day Calories', unit: 'kcal' },
  proteinTarget:     { min: 20,   max: 400,  decimals: 0, label: 'Protein Target', unit: 'g' },
  carbTarget:        { min: 20,   max: 900,  decimals: 0, label: 'Carb Target', unit: 'g' },
  fatTarget:         { min: 15,   max: 300,  decimals: 0, label: 'Fat Target', unit: 'g' },
  waterTarget:       { min: 500,  max: 8000, decimals: 0, label: 'Water Target', unit: 'ml' },
  targetWeight:      { min: 30,   max: 300,  decimals: 1, label: 'Target Weight', unit: 'kg' },
  targetBF:          { min: 3,    max: 50,   decimals: 1, label: 'Target Body Fat %', unit: '%' },
};

const _GOAL_ALIASES = {
  calories: 'calTarget',
  kcal: 'calTarget',
  protein: 'proteinTarget',
  carbs: 'carbTarget',
  fat: 'fatTarget',
  fats: 'fatTarget',
  water: 'waterTarget',
  waterMl: 'waterTarget',
};

const _RECOMP_ACTIVITY_MAP = {
  sedentary: 1.2,
  light: 1.375,
  moderate: 1.55,
  active: 1.725,
  veryActive: 1.9,
};

function parseGoalNumeric(raw) {
  if (raw === null || raw === undefined || typeof raw === 'boolean' || typeof raw === 'object') {
    return null;
  }
  if (typeof raw === 'number') {
    return (Number.isFinite(raw) && raw > 0) ? raw : null;
  }
  if (typeof raw !== 'string') return null;
  const trimmed = raw.trim();
  if (!trimmed) return null;
  const cleaned = trimmed.replace(/(\d),(?=\d{3}(?!\d))/g, '$1');
  const match = cleaned.match(/^([+-]?\d+(?:\.\d+)?)\s*(?:kcal|cals?|calories|g|grams?|ml|l|kg|kgs?|lbs?|%|wk|weeks?)?(?:\/(?:day|d))?\s*$/i);
  if (!match) return null;
  const n = Number(match[1]);
  if (!Number.isFinite(n) || n <= 0) return null;
  return n;
}

function _setGoalsStatus(message, tone) {
  const el = document.getElementById('goals-status');
  if (!el) return;
  el.textContent = message || '';
  if (el.style) {
    el.style.color = tone === 'error'
      ? 'var(--red)'
      : tone === 'warn'
        ? 'var(--orange)'
        : tone === 'success'
          ? 'var(--green)'
          : 'var(--muted)';
  }
}

function _getLatestWeightKg() {
  if (typeof weights !== 'undefined' && Array.isArray(weights) && weights.length) {
    let best = null;
    for (let i = 0; i < weights.length; i++) {
      const entry = weights[i];
      if (!entry) continue;
      const v = Number(entry.val);
      if (!Number.isFinite(v) || v <= 0) continue;
      const d = String(entry.date || '');
      if (!best || d >= best.date) {
        best = { date: d, val: v };
      }
    }
    if (best) return best.val;
  }
  const pw = (typeof userProfile !== 'undefined' && userProfile) ? Number(userProfile.weight) : NaN;
  return (Number.isFinite(pw) && pw > 0) ? pw : null;
}

function _getLatestBodyFatPct() {
  if (typeof bodyComp === 'undefined' || !Array.isArray(bodyComp) || !bodyComp.length) return null;
  let best = null;
  for (let i = 0; i < bodyComp.length; i++) {
    const entry = bodyComp[i];
    if (!entry) continue;
    const bf = Number(entry.bf);
    if (!Number.isFinite(bf) || bf < 2 || bf > 60) continue;
    const d = String(entry.date || '');
    if (!best || d >= best.date) {
      best = { date: d, bf };
    }
  }
  return best ? best.bf : null;
}

function _refreshGoalUISurfaces() {
  const safeCall = (fn) => {
    if (typeof fn !== 'function') return;
    try { fn(); } catch (_) {}
  };
  safeCall(typeof renderSettings === 'function' ? renderSettings : null);
  safeCall(typeof selectGoal === 'function' ? () => selectGoal((userGoals && userGoals.goalType) || 'recomp') : null);
  safeCall(typeof renderCalorieTracker === 'function' ? renderCalorieTracker : null);
  safeCall(typeof renderNutritionSummary === 'function' ? renderNutritionSummary : null);
  safeCall(typeof renderDashboardNutritionSummary === 'function' ? renderDashboardNutritionSummary : null);
  safeCall(typeof renderWater === 'function' ? renderWater : null);
  safeCall(typeof renderDashboard === 'function' ? renderDashboard : null);
  safeCall(typeof notifyAppContextChange === 'function' ? notifyAppContextChange : null);
}

function applyGoalUpdates(patch, opts = {}) {
  if (!userGoals || typeof userGoals !== 'object') userGoals = {};
  if (!patch || typeof patch !== 'object' || Array.isArray(patch)) {
    return { ok: false, updatedFields: [], goals: userGoals };
  }

  const allowClear = opts.allowClear === true;
  const strict = opts.strict === true;
  const shouldClamp = !strict && opts.clamp !== false;
  const source = (typeof opts.source === 'string' && opts.source.trim()) ? opts.source.trim() : '';

  const normalized = {};
  for (const [alias, canonical] of Object.entries(_GOAL_ALIASES)) {
    if (Object.prototype.hasOwnProperty.call(patch, alias) && patch[alias] !== undefined && normalized[canonical] === undefined) {
      normalized[canonical] = patch[alias];
    }
  }
  for (const key of Object.keys(patch)) {
    if (!Object.prototype.hasOwnProperty.call(_GOAL_ALIASES, key) && patch[key] !== undefined) {
      normalized[key] = patch[key];
    }
  }

  const updatedFields = [];

  if (Object.prototype.hasOwnProperty.call(normalized, 'goalType')) {
    const gt = typeof normalized.goalType === 'string' ? normalized.goalType.trim().toLowerCase() : '';
    if (gt === 'cut' || gt === 'recomp' || gt === 'bulk') {
      userGoals.goalType = gt;
      userGoals._selectedGoal = gt;
      updatedFields.push('goalType');
    }
  }

  if (Object.prototype.hasOwnProperty.call(normalized, 'cuisinePref')) {
    const cp = typeof normalized.cuisinePref === 'string' ? normalized.cuisinePref.trim().toLowerCase() : '';
    if (cp === 'both' || cp === 'international' || cp === 'bangladeshi') {
      userGoals.cuisinePref = cp;
      updatedFields.push('cuisinePref');
    }
  }

  if (Object.prototype.hasOwnProperty.call(normalized, 'autoRecomp') && typeof normalized.autoRecomp === 'boolean') {
    userGoals.autoRecomp = normalized.autoRecomp;
    updatedFields.push('autoRecomp');
  }

  if (Object.prototype.hasOwnProperty.call(normalized, 'recompCycling') && typeof normalized.recompCycling === 'boolean') {
    userGoals.recompCycling = normalized.recompCycling;
    updatedFields.push('recompCycling');
  }

  for (const [key, spec] of Object.entries(_GOAL_NUMERIC_RANGES)) {
    if (!Object.prototype.hasOwnProperty.call(normalized, key)) continue;
    const raw = normalized[key];
    if (allowClear && (raw === null || raw === '')) {
      userGoals[key] = null;
      updatedFields.push(key);
      continue;
    }
    const parsed = parseGoalNumeric(raw);
    if (parsed === null) continue;
    let val = parsed;
    if (val < spec.min || val > spec.max) {
      if (!shouldClamp) continue;
      val = Math.min(spec.max, Math.max(spec.min, val));
    }
    val = spec.decimals > 0
      ? Math.round(val * (10 ** spec.decimals)) / (10 ** spec.decimals)
      : Math.round(val);
    userGoals[key] = val;
    updatedFields.push(key);
  }

  if (Object.prototype.hasOwnProperty.call(normalized, 'autoUpdatedAt')) {
    if (allowClear && (normalized.autoUpdatedAt === null || normalized.autoUpdatedAt === '')) {
      userGoals.autoUpdatedAt = null;
      updatedFields.push('autoUpdatedAt');
    } else if (typeof normalized.autoUpdatedAt === 'string' && normalized.autoUpdatedAt.trim()) {
      userGoals.autoUpdatedAt = normalized.autoUpdatedAt.trim();
      updatedFields.push('autoUpdatedAt');
    }
  }

  if (Object.prototype.hasOwnProperty.call(normalized, 'goalSource') && typeof normalized.goalSource === 'string' && normalized.goalSource.trim()) {
    userGoals.goalSource = normalized.goalSource.trim();
    updatedFields.push('goalSource');
  }

  // Keep cycling split aligned when calTarget changes without explicit cycling overrides
  if (
    updatedFields.includes('calTarget') &&
    userGoals.recompCycling === true &&
    !Object.prototype.hasOwnProperty.call(normalized, 'trainingCalTarget') &&
    !Object.prototype.hasOwnProperty.call(normalized, 'restCalTarget')
  ) {
    if (Number.isFinite(userGoals.calTarget) && userGoals.calTarget > 0) {
      const floor = userGoals.calTarget < 1200 ? 800 : 1200;
      userGoals.trainingCalTarget = Math.min(6000, Math.max(floor, Math.round((userGoals.calTarget * 1.08) / 10) * 10));
      userGoals.restCalTarget = Math.min(6000, Math.max(floor, Math.round((userGoals.calTarget * 0.92) / 10) * 10));
    } else {
      userGoals.trainingCalTarget = null;
      userGoals.restCalTarget = null;
    }
  }

  if (updatedFields.length > 0) {
    if (source) userGoals.goalSource = source;
    save('fitdash_goals', userGoals);
    _refreshGoalUISurfaces();
  }

  return { ok: updatedFields.length > 0, updatedFields, goals: userGoals };
}

function calculateAutoRecompTargets(opts = {}) {
  const p = (typeof userProfile !== 'undefined' && userProfile && typeof userProfile === 'object') ? userProfile : {};
  const heightCm = Number(p.height);
  const weightKg = _getLatestWeightKg();
  const age = Number(p.age);

  if (
    !Number.isFinite(heightCm) || heightCm < 100 || heightCm > 250 ||
    weightKg === null || !Number.isFinite(weightKg) || weightKg < 30 || weightKg > 300 ||
    !Number.isFinite(age) || age < 10 || age > 100
  ) {
    return { ok: false, error: 'Please complete your Height, Weight, and Age in Profile first.' };
  }

  const gender = (typeof p.gender === 'string' && p.gender.trim().toLowerCase() === 'female') ? 'female' : 'male';
  const activity = (typeof p.activity === 'string' && Object.prototype.hasOwnProperty.call(_RECOMP_ACTIVITY_MAP, p.activity))
    ? p.activity
    : 'moderate';
  const activityMult = _RECOMP_ACTIVITY_MAP[activity];

  const rawGoal = String(
    (opts && opts.goalType) ||
    (userGoals && (userGoals._selectedGoal || userGoals.goalType)) ||
    'recomp'
  ).trim().toLowerCase();
  const goalType = (rawGoal === 'cut' || rawGoal === 'recomp' || rawGoal === 'bulk') ? rawGoal : 'recomp';

  const bf = _getLatestBodyFatPct();
  let leanMassKg = null;
  let bmr;
  let method;
  if (bf !== null) {
    leanMassKg = weightKg * (1 - bf / 100);
    bmr = 370 + 21.6 * leanMassKg;
    method = 'katch-mcardle';
  } else {
    bmr = (gender === 'female')
      ? (10 * weightKg + 6.25 * heightCm - 5 * age - 161)
      : (10 * weightKg + 6.25 * heightCm - 5 * age + 5);
    method = 'mifflin-st-jeor';
  }

  const tdee = Math.round(bmr * activityMult);
  let rawCal = tdee;
  let goalDesc = 'maintenance recomp';
  if (goalType === 'cut') {
    rawCal = tdee * 0.82;
    goalDesc = '-18% cut';
  } else if (goalType === 'bulk') {
    rawCal = tdee * 1.10;
    goalDesc = '+10% lean bulk';
  } else if (bf !== null && ((gender === 'female' && bf >= 26) || (gender !== 'female' && bf >= 18))) {
    rawCal = tdee * 0.93;
    goalDesc = '-7% recomp deficit';
  }

  const calTarget = Math.min(6000, Math.max(1200, Math.round(rawCal / 10) * 10));

  const rawProtein = (goalType === 'bulk')
    ? Math.round(1.8 * weightKg)
    : (leanMassKg ? Math.round(2.2 * leanMassKg) : Math.round(2.0 * weightKg));
  const proteinTarget = Math.min(400, Math.max(20, rawProtein));
  const fatTarget = Math.min(300, Math.max(15, Math.max(40, Math.round(0.8 * weightKg))));
  const carbTarget = Math.min(900, Math.max(20, Math.max(50, Math.round((calTarget - proteinTarget * 4 - fatTarget * 9) / 4))));
  const waterTarget = Math.min(6000, Math.max(1500, Math.round((weightKg * 35) / 100) * 100));

  const trainingCalTarget = Math.min(6000, Math.max(1200, Math.round((calTarget * 1.08) / 10) * 10));
  const restCalTarget = Math.min(6000, Math.max(1200, Math.round((calTarget * 0.92) / 10) * 10));

  const formulaLabel = method === 'katch-mcardle' ? 'Katch-McArdle' : 'Mifflin-St Jeor';
  const note = `${formulaLabel} · TDEE ${tdee} kcal (${goalDesc})`;

  return {
    ok: true,
    method,
    bmr: Math.round(bmr),
    tdee,
    weightKg,
    bf,
    leanMassKg: leanMassKg != null ? Number(leanMassKg.toFixed(1)) : null,
    goalType,
    calTarget,
    proteinTarget,
    carbTarget,
    fatTarget,
    waterTarget,
    trainingCalTarget,
    restCalTarget,
    note,
  };
}

function renderRecompMetaLine() {
  const el = document.getElementById('recomp-meta-line');
  if (!el) return;
  const calc = calculateAutoRecompTargets();
  const parts = [];

  if (calc.ok) {
    const formula = calc.method === 'katch-mcardle'
      ? `Katch-McArdle (${calc.bf}% BF)`
      : 'Mifflin-St Jeor';
    parts.push(
      `<span class="recomp-meta-chip"><strong>${escapeHtml(formula)}</strong> · TDEE ${escapeHtml(String(calc.tdee))} kcal · Est. ${escapeHtml(String(calc.calTarget))} kcal</span>`
    );
    if (userGoals && userGoals.recompCycling) {
      const trainCal = parseGoalNumeric(userGoals.trainingCalTarget) || calc.trainingCalTarget;
      const restCal = parseGoalNumeric(userGoals.restCalTarget) || calc.restCalTarget;
      const todayIsTraining = _isTodayTrainingDayForCycling();
      parts.push(
        `<span class="recomp-meta-chip is-cycling">Cycling: Train ${escapeHtml(String(Math.round(trainCal)))} · Rest ${escapeHtml(String(Math.round(restCal)))} kcal (${todayIsTraining ? 'Training day' : 'Rest day'})</span>`
      );
    }
    if (userGoals && userGoals.autoRecomp) {
      const updated = userGoals.autoUpdatedAt ? ` · ${escapeHtml(String(userGoals.autoUpdatedAt))}` : '';
      parts.push(`<span class="recomp-meta-chip is-auto">⚡ Auto-sync ON${updated}</span>`);
    }
  } else {
    parts.push(`<span class="recomp-meta-empty">${escapeHtml(calc.error)}</span>`);
    if (userGoals && userGoals.recompCycling) {
      const trainCal = parseGoalNumeric(userGoals.trainingCalTarget);
      const restCal = parseGoalNumeric(userGoals.restCalTarget);
      if (trainCal && restCal) {
        const todayIsTraining = _isTodayTrainingDayForCycling();
        parts.push(
          `<span class="recomp-meta-chip is-cycling">Cycling: Train ${escapeHtml(String(Math.round(trainCal)))} · Rest ${escapeHtml(String(Math.round(restCal)))} kcal (${todayIsTraining ? 'Training day' : 'Rest day'})</span>`
        );
      }
    }
  }

  el.innerHTML = parts.join('');
}

function runAutoRecompCalculation({ apply = true, silent = false, goalType } = {}) {
  const res = calculateAutoRecompTargets(goalType ? { goalType } : {});
  if (!res.ok) {
    if (!silent) _setGoalsStatus(res.error, 'warn');
    renderRecompMetaLine();
    return res;
  }

  if (apply) {
    applyGoalUpdates({
      goalType: res.goalType,
      calTarget: res.calTarget,
      proteinTarget: res.proteinTarget,
      carbTarget: res.carbTarget,
      fatTarget: res.fatTarget,
      waterTarget: res.waterTarget,
      trainingCalTarget: res.trainingCalTarget,
      restCalTarget: res.restCalTarget,
      autoUpdatedAt: getLocalDateStr(),
    }, { source: 'auto' });

    if (!silent) {
      const formulaLabel = res.method === 'katch-mcardle' ? 'Katch-McArdle' : 'Mifflin-St Jeor';
      _setGoalsStatus(
        `Auto-calculated ${res.calTarget} kcal · P ${res.proteinTarget}g · C ${res.carbTarget}g · F ${res.fatTarget}g · Water ${res.waterTarget} ml (${formulaLabel}).`,
        'success'
      );
    }
  }

  renderRecompMetaLine();
  return res;
}

function toggleAutoRecomp(enabled) {
  if (!userGoals || typeof userGoals !== 'object') userGoals = {};
  const on = !!enabled;
  userGoals.autoRecomp = on;
  const el = document.getElementById('s-auto-recomp');
  if (el) el.checked = on;

  if (on) {
    save('fitdash_goals', userGoals);
    runAutoRecompCalculation({ apply: true, silent: false });
  } else {
    save('fitdash_goals', userGoals);
    renderRecompMetaLine();
    _setGoalsStatus('Auto-recalculation paused. Targets will stay as set.', 'muted');
    if (typeof notifyAppContextChange === 'function') notifyAppContextChange();
  }
}

function toggleRecompCycling(enabled) {
  if (!userGoals || typeof userGoals !== 'object') userGoals = {};
  const on = !!enabled;
  userGoals.recompCycling = on;
  const el = document.getElementById('s-recomp-cycling');
  if (el) el.checked = on;

  if (on) {
    const existingTrain = parseGoalNumeric(userGoals.trainingCalTarget);
    const existingRest = parseGoalNumeric(userGoals.restCalTarget);
    if (!existingTrain || !existingRest) {
      const currentCal = parseGoalNumeric(userGoals.calTarget);
      if (currentCal) {
        const floor = currentCal < 1200 ? 800 : 1200;
        userGoals.trainingCalTarget = Math.min(6000, Math.max(floor, Math.round((currentCal * 1.08) / 10) * 10));
        userGoals.restCalTarget = Math.min(6000, Math.max(floor, Math.round((currentCal * 0.92) / 10) * 10));
      } else {
        const calc = calculateAutoRecompTargets();
        if (calc.ok) {
          userGoals.trainingCalTarget = calc.trainingCalTarget;
          userGoals.restCalTarget = calc.restCalTarget;
        }
      }
    }
    save('fitdash_goals', userGoals);
    _refreshGoalUISurfaces();
    if (parseGoalNumeric(userGoals.trainingCalTarget) && parseGoalNumeric(userGoals.restCalTarget)) {
      _setGoalsStatus(
        `Training / Rest Day cycling enabled (Train ${userGoals.trainingCalTarget} · Rest ${userGoals.restCalTarget} kcal).`,
        'success'
      );
    } else {
      _setGoalsStatus('Training / Rest Day cycling enabled. Set a calorie target or complete Profile to compute split.', 'warn');
    }
  } else {
    save('fitdash_goals', userGoals);
    _refreshGoalUISurfaces();
    _setGoalsStatus('Training / Rest Day cycling disabled. Using daily calorie target.', 'muted');
  }
}

function maybeAutoRecalcGoals(reason) {
  if (userGoals && userGoals.autoRecomp === true) {
    return runAutoRecompCalculation({ apply: true, silent: true, reason });
  }
  renderRecompMetaLine();
  return null;
}

function selectGoal(type, opts = {}) {
  const normalized = typeof type === 'string' ? type.trim().toLowerCase() : '';
  const val = (normalized === 'cut' || normalized === 'recomp' || normalized === 'bulk') ? normalized : 'recomp';
  document.querySelectorAll('.goal-radio').forEach(el => {
    el.classList.toggle('active', el.dataset.val === val);
  });
  if (!userGoals || typeof userGoals !== 'object') userGoals = {};
  userGoals._selectedGoal = val;

  if (opts && opts.fromUser && userGoals.autoRecomp === true) {
    userGoals.goalType = val;
    runAutoRecompCalculation({ apply: true, silent: false, goalType: val });
  } else {
    renderRecompMetaLine();
  }
}

function saveGoalSettings() {
  if (!userGoals || typeof userGoals !== 'object') userGoals = {};
  const fieldEls = [
    ['targetWeight',  's-target-weight'],
    ['targetBF',      's-target-bf'],
    ['calTarget',     's-cal-target'],
    ['proteinTarget', 's-protein-target'],
    ['carbTarget',    's-carb-target'],
    ['fatTarget',     's-fat-target'],
    ['waterTarget',   's-water-target'],
  ];

  const cuisineEl = document.getElementById('s-cuisine');
  const patch = {
    goalType: userGoals._selectedGoal || userGoals.goalType || 'recomp',
    cuisinePref: (cuisineEl && cuisineEl.value) ? cuisineEl.value : (userGoals.cuisinePref || 'both'),
  };

  for (const [key, id] of fieldEls) {
    const el = document.getElementById(id);
    const rawStr = el && el.value !== undefined && el.value !== null ? String(el.value).trim() : '';
    if (rawStr === '') {
      patch[key] = null;
      continue;
    }
    const spec = _GOAL_NUMERIC_RANGES[key];
    const parsed = parseGoalNumeric(rawStr);
    if (parsed === null || parsed < spec.min || parsed > spec.max) {
      _setGoalsStatus(`${spec.label} must be between ${spec.min} and ${spec.max} ${spec.unit}.`, 'error');
      return false;
    }
    patch[key] = spec.decimals > 0
      ? Math.round(parsed * (10 ** spec.decimals)) / (10 ** spec.decimals)
      : Math.round(parsed);
  }

  const autoRecomp = !!userGoals.autoRecomp;
  const recompCycling = !!userGoals.recompCycling;
  patch.autoRecomp = autoRecomp;
  patch.recompCycling = recompCycling;

  if (patch.calTarget !== null) {
    const floor = patch.calTarget < 1200 ? 800 : 1200;
    patch.trainingCalTarget = Math.min(6000, Math.max(floor, Math.round((patch.calTarget * 1.08) / 10) * 10));
    patch.restCalTarget = Math.min(6000, Math.max(floor, Math.round((patch.calTarget * 0.92) / 10) * 10));
  } else if (recompCycling) {
    const calc = calculateAutoRecompTargets({ goalType: patch.goalType });
    if (calc.ok) {
      patch.trainingCalTarget = calc.trainingCalTarget;
      patch.restCalTarget = calc.restCalTarget;
    } else if (parseGoalNumeric(userGoals.trainingCalTarget) && parseGoalNumeric(userGoals.restCalTarget)) {
      patch.trainingCalTarget = userGoals.trainingCalTarget;
      patch.restCalTarget = userGoals.restCalTarget;
    }
  } else {
    patch.trainingCalTarget = null;
    patch.restCalTarget = null;
  }

  applyGoalUpdates(patch, { source: 'manual', allowClear: true, strict: true });
  _setGoalsStatus('Goals saved.', 'success');
  return true;
}

function loadModelOptions(selectedModel) {
  const provider = document.getElementById('s-ai-provider').value;
  const select = document.getElementById('s-ai-model');
  const customInput = document.getElementById('s-ai-model-custom');
  
  // Only toggle visibility: this also runs after model lists load, and must not wipe a key the user hasn't saved yet.
  ['groq', 'gemini', 'openrouter', 'ollama'].forEach(p => {
    const el = document.getElementById('s-api-key-' + p);
    if(el) el.style.display = p === provider ? 'block' : 'none';
  });

  const models = getModelsForProvider(provider);
  const fallbackModel = provider === aiConfig.provider ? (aiConfig.model || '') : (models[0]?.id || '');
  const modelToApply = selectedModel || fallbackModel;

  select.innerHTML = modelOptionsHtml(models) + `<option value="${CUSTOM_MODEL_VALUE}">Custom model ID...</option>`;
  updateModelsStatus(provider, modelToApply);
  if(!selectedModel || !liveModelCache[provider]) {
    refreshProviderModels(provider).then(list => {
      if(list && document.getElementById('s-ai-provider').value === provider) loadModelOptions(getSelectedModelValue() || modelToApply);
    }).catch(() => {});
  }

  if(models.some(m => m.id === modelToApply)) {
    select.value = modelToApply;
    customInput.style.display = 'none';
    customInput.value = '';
  } else if(modelToApply) {
    select.value = CUSTOM_MODEL_VALUE;
    customInput.style.display = 'block';
    customInput.value = modelToApply;
  } else {
    select.value = models[0]?.id || CUSTOM_MODEL_VALUE;
    customInput.style.display = select.value === CUSTOM_MODEL_VALUE ? 'block' : 'none';
    if(select.value !== CUSTOM_MODEL_VALUE) customInput.value = '';
  }
}

function updateModelsStatus(provider, model) {
  const statusEl = document.getElementById('ai-models-status');
  if(!statusEl) return;
  const live = getLiveModels(provider);
  if(!live) { statusEl.textContent = 'Showing built-in models. Click Refresh models to load the latest list from your provider.'; return; }
  const retired = model && !live.some(m => m.id === model);
  statusEl.textContent = retired
    ? `"${model}" is not in ${provider}'s current model list and may be retired.`
    : `${live.length} models available from your provider.`;
}

function onModelChoiceChanged() {
  const select = document.getElementById('s-ai-model');
  const customInput = document.getElementById('s-ai-model-custom');
  const useCustom = select.value === CUSTOM_MODEL_VALUE;
  customInput.style.display = useCustom ? 'block' : 'none';
  if(!useCustom) customInput.value = '';
}

function getSelectedModelValue() {
  const selected = document.getElementById('s-ai-model').value;
  if(selected !== CUSTOM_MODEL_VALUE) return selected;
  return document.getElementById('s-ai-model-custom').value.trim();
}

function providerRequiresApiKey(provider) {
  return provider !== 'ollama';
}

function missingApiKeyMessage() {
  const name = { groq:'Groq', gemini:'Gemini', openrouter:'OpenRouter' }[aiConfig.provider] || aiConfig.provider;
  const sessionOnly = !aiConfig.storeKey && safeLoad('fitdash_ai_config', null);
  return sessionOnly
    ? `No ${name} API key saved. Keys saved without "Store API key in this browser" are cleared when the app reloads. Re-enter it in Settings \u2192 AI Coach Setup, tick that box and press Save AI Config.`
    : `No ${name} API key saved. Enter it in Settings \u2192 AI Coach Setup and press Save AI Config.`;
}

function saveAISettings() {
  const storeKey = !!document.getElementById('s-api-store').checked;
  const provider = document.getElementById('s-ai-provider').value;
  const chosenModel = getSelectedModelValue();
  if(!chosenModel) {
    alert('Please select a model or enter a custom model ID.');
    return;
  }
  
  // Read all entered keys so they can be kept in-memory even if not stored
  const keys = {
    groq: document.getElementById('s-api-key-groq')?.value.trim() || '',
    gemini: document.getElementById('s-api-key-gemini')?.value.trim() || '',
    openrouter: document.getElementById('s-api-key-openrouter')?.value.trim() || ''
  };
  
  // If user unchecked 'storeKey', we blank out what's saved to localStorage, 
  // but keep the current provider's entered key in memory for this session
  let savedApiKeys = {};
  if (storeKey) {
    savedApiKeys = keys;
  }

  aiConfig = {
    provider,
    model: chosenModel,
    apiKeys: storeKey ? savedApiKeys : keys,
    storeKey,
    shareHealthData: document.getElementById('s-ai-share-health').checked,
    webSearch: document.getElementById('s-ai-web-search').checked,
  };
  
  // Save stripped config to localStorage
  save('fitdash_ai_config', { ...aiConfig, apiKeys: savedApiKeys });
  
  if(typeof updateChatModelLabel === 'function') updateChatModelLabel();
  if(typeof renderNutritionAIStatus === 'function') renderNutritionAIStatus();
  notifyAppContextChange();

  alert('AI config saved! ' + (providerRequiresApiKey(aiConfig.provider) ? 'API key ' + (storeKey ? 'stored in browser' : 'kept for this session only') + '.' : 'Ollama uses your local model and needs no API key.'));
}

async function testAIConnection() {
  const statusEl = document.getElementById('ai-test-status');
  if(!statusEl) return;
  statusEl.textContent = 'Testing connection...';
  
  const provider = document.getElementById('s-ai-provider').value;
  const keyEl = document.getElementById('s-api-key-' + provider);
  const testKey = provider === 'ollama' ? '' : (keyEl ? keyEl.value.trim() : '');
  
  if (providerRequiresApiKey(provider) && !testKey) {
    statusEl.textContent = 'Please enter an API key first.';
    statusEl.style.color = 'var(--red)';
    return;
  }
  
  const model = getSelectedModelValue();
  if (!model) {
    statusEl.textContent = 'Please select a model or enter a custom model ID.';
    statusEl.style.color = 'var(--red)';
    return;
  }
  const tempConfig = {
    ...aiConfig,
    provider,
    model,
    apiKeys: { ...(aiConfig.apiKeys || {}), [provider]: testKey }
  };

  try {
    const res = await callAIRequest(
      [{ role: 'user', content: 'Say the exact word "SUCCESS" and nothing else.' }],
      { config: tempConfig, apiKey: testKey }
    );
    if (res && /\bSUCCESS\b/i.test(res)) {
      const saved = aiConfig.provider === provider && aiConfig.model === model && (aiConfig.apiKeys || {})[provider] === testKey;
      statusEl.textContent = 'Connection successful! \u2705' + (saved ? '' : ' Press Save AI Config to use this key and model in the app.');
      statusEl.style.color = 'var(--green)';
    } else {
      statusEl.textContent = 'Failed: Unexpected response.';
      statusEl.style.color = 'var(--red)';
    }
  } catch (err) {
    statusEl.textContent = 'Error: ' + err.message;
    statusEl.style.color = 'var(--red)';
  }
}

function clearStoredApiKey() {
  try {
    aiConfig.apiKey = '';
    aiConfig.apiKeys = {};
    aiConfig.storeKey = false;
    save('fitdash_ai_config', aiConfig);
    ['groq', 'gemini', 'openrouter'].forEach(p => {
      const inp = document.getElementById('s-api-key-' + p);
      if(inp) inp.value = '';
    });
    const cb = document.getElementById('s-api-store'); if(cb) cb.checked = false;
    if(typeof renderNutritionAIStatus === 'function') renderNutritionAIStatus();
    notifyAppContextChange();
    alert('Stored API keys cleared from this browser.');
  } catch(err) {
    console.error('Failed clearing API key', err);
    alert('Failed to clear stored API key. See console for details.');
  }
}

function toggleApiKeyVis() {
  ['groq', 'gemini', 'openrouter'].forEach(p => {
    const inp = document.getElementById('s-api-key-' + p);
    if(inp) inp.type = inp.type === 'password' ? 'text' : 'password';
  });
}

// ── Data Export / Import ──────────────────────────────────
const BACKUP_EXCLUDED_KEYS = ['fitdash_ai_config', 'fitdash_firebase_config', 'fitdash_sync_meta'];
const MAX_BACKUP_IMPORT_BYTES = 5 * 1024 * 1024;

function exportAllData() {
  const data = {};
  for(let i = 0; i < localStorage.length; i++) {
    const k = localStorage.key(i);
    if(!k || !k.startsWith('fitdash_') || BACKUP_EXCLUDED_KEYS.includes(k)) continue;
    data[k] = localStorage.getItem(k);
  }
  const blob = new Blob([JSON.stringify(data, null, 2)], { type:'application/json' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url; a.download = `reprix-backup-${getLocalDateStr()}.json`;
  document.body.appendChild(a); a.click();
  document.body.removeChild(a); URL.revokeObjectURL(url);
}

function isEncryptedBackupPayload(obj) {
  if (!obj || typeof obj !== 'object' || Array.isArray(obj)) return false;
  if (obj.encrypted === true) return true;
  if (obj.iv && obj.ciphertext) return true;
  if (
    obj.version === 1 &&
    Array.isArray(obj.salt) &&
    Array.isArray(obj.iv) &&
    Array.isArray(obj.data)
  ) {
    return true;
  }
  return false;
}

async function decryptBackupPayload(payload, password) {
  const webCrypto = _getBackupWebCrypto();
  const subtle = webCrypto && webCrypto.subtle ? webCrypto.subtle : null;
  if (!subtle) {
    throw new Error('Encrypted backup decryption is not supported in this browser (WebCrypto unavailable).');
  }
  if (typeof password !== 'string' || !password) {
    throw new Error('Backup password is required.');
  }
  const rawCipher = Array.isArray(payload?.data)
    ? payload.data
    : (Array.isArray(payload?.ciphertext) ? payload.ciphertext : null);
  if (
    !payload || typeof payload !== 'object' ||
    !Array.isArray(payload.salt) || payload.salt.length === 0 ||
    !Array.isArray(payload.iv) || payload.iv.length === 0 ||
    !rawCipher || rawCipher.length === 0
  ) {
    throw new Error('Unsupported or malformed encrypted backup format.');
  }
  const encoder = new TextEncoder();
  const decoder = new TextDecoder();
  const salt = new Uint8Array(payload.salt);
  const iv = new Uint8Array(payload.iv);
  const cipherBytes = new Uint8Array(rawCipher);
  const baseKey = await subtle.importKey('raw', encoder.encode(password), 'PBKDF2', false, ['deriveKey']);
  const key = await subtle.deriveKey(
    { name: 'PBKDF2', salt, iterations: 100000, hash: 'SHA-256' },
    baseKey,
    { name: 'AES-GCM', length: 256 },
    false,
    ['decrypt']
  );
  let decryptedBuf;
  try {
    decryptedBuf = await subtle.decrypt({ name: 'AES-GCM', iv }, key, cipherBytes);
  } catch (_) {
    throw new Error('Incorrect backup password or corrupted encrypted backup.');
  }
  let parsed;
  try {
    parsed = JSON.parse(decoder.decode(decryptedBuf));
  } catch (_) {
    throw new Error('Decrypted backup data is not valid JSON.');
  }
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
    throw new Error('Decrypted backup has an invalid format.');
  }
  return parsed;
}

function _summarizeBackupCategories(importable) {
  const keys = new Set(importable.map(([k]) => k));
  const categories = [];
  if (keys.has('fitdash_sessions')) categories.push('sessions');
  if (
    keys.has('fitdash_calorie_log') ||
    keys.has('fitdash_micronutrient_log') ||
    keys.has('fitdash_fav_foods') ||
    keys.has('fitdash_saved_recipes')
  ) {
    categories.push('foods');
  }
  if (keys.has('fitdash_weights') || keys.has('fitdash_bodycomp') || keys.has('fitdash_circ')) {
    categories.push('weights');
  }
  if (keys.has('fitdash_goals')) categories.push('goals');
  if (keys.has('fitdash_prs')) categories.push('PRs');
  if (keys.has('fitdash_profile')) categories.push('profile');
  if (
    keys.has('fitdash_sleep') ||
    keys.has('fitdash_water') ||
    keys.has('fitdash_cardio') ||
    keys.has('fitdash_cardio_log')
  ) {
    categories.push('sleep/water/cardio');
  }
  if (keys.has('fitdash_routines') || keys.has('fitdash_custom_ex') || keys.has('fitdash_week_plan')) {
    categories.push('routines');
  }
  return categories;
}

function importAllData(event) {
  const file = event.target.files[0];
  if(!file) return;
  if(file.size > MAX_BACKUP_IMPORT_BYTES) {
    alert(`Backup file is too large (${(file.size / (1024 * 1024)).toFixed(1)} MB). Maximum allowed size is ${MAX_BACKUP_IMPORT_BYTES / (1024 * 1024)} MB.`);
    event.target.value = '';
    return;
  }
  const reader = new FileReader();
  reader.onload = async function(e) {
    try {
      let data = JSON.parse(e.target.result);
      if(!data || typeof data !== 'object' || Array.isArray(data)) throw new Error('Invalid format');
      let wasEncrypted = false;
      if(isEncryptedBackupPayload(data)) {
        const webCrypto = _getBackupWebCrypto();
        if(!webCrypto || !webCrypto.subtle) {
          alert('This backup is encrypted, but decryption is not supported in this browser (WebCrypto unavailable). No existing data was changed.');
          return;
        }
        const password = prompt('This backup is encrypted. Enter the backup password to decrypt and restore:');
        if(!password) {
          alert('Encrypted backup import cancelled. No existing data was changed.');
          return;
        }
        try {
          data = await decryptBackupPayload(data, password);
        } catch(decErr) {
          alert('Could not decrypt backup: ' + (decErr && decErr.message ? decErr.message : 'Wrong password or corrupted file.') + ' No existing data was changed.');
          return;
        }
        wasEncrypted = true;
      }
      const importable = Object.entries(data).filter(([k]) => k.startsWith('fitdash_') && !BACKUP_EXCLUDED_KEYS.includes(k));
      if(importable.length === 0) {
        alert('No importable Reprix data keys were found in this backup file.');
        return;
      }
      const categories = _summarizeBackupCategories(importable);
      const sourceLabel = wasEncrypted ? 'decrypted backup' : 'backup';
      const categoryLine = categories.length ? `\nDetected data: ${categories.join(', ')}.` : '';
      if(!confirm(`Import ${importable.length} data key${importable.length === 1 ? '' : 's'} from this ${sourceLabel}?${categoryLine}\n\nThis will overwrite matching data on this device (API keys and cloud sync settings are untouched).`)) return;
      importable.forEach(([k, v]) => {
        // Export stores raw localStorage strings (already JSON-stringified).
        // save() will JSON.stringify again, so parse first to restore the original value.
        let parsed = v;
        if(typeof v === 'string') {
          try { parsed = JSON.parse(v); } catch(_) { /* v is a plain string, use as-is */ }
        }
        save(k, parsed);
      });
      // run migrations after import
      try { migrateStorage(); } catch(_) {}
      if (typeof location !== 'undefined' && typeof location.reload === 'function') location.reload();
      else if (typeof window !== 'undefined' && window.location && typeof window.location.reload === 'function') window.location.reload();
    } catch(err) {
      alert('Invalid backup file: ' + err.message);
    }
  };
  reader.readAsText(file);
  event.target.value = '';
}

function load30DayMockData() {
  if(!confirm('Generate 30 days of mock Reprix demo data? This will overwrite only workout, weight, body comp, circumference, and PR history.')) return;
  const data = generate30DayMockData();
  Object.entries(data).forEach(([key, value]) => save(key, value));
  alert('Mock data loaded successfully. Reloading the dashboard...');
  location.reload();
}

function generate30DayMockData() {
  const today = new Date();
  const weights = [];
  const bodyComp = [];
  const circ = [];
  const sessions = [];
  const prs = {};
  let weight = 78.5;
  let bf = 23.8;
  let waist = 90.2;
  let hips = 101.0;
  let chest = 98.0;
  let shoulders = 110.0;

  for(let i = 29; i >= 0; i--) {
    const d = new Date(today);
    d.setDate(d.getDate() - i);
    const date = `${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,'0')}-${String(d.getDate()).padStart(2,'0')}`;
    weight = Math.max(69, Math.round((weight + (Math.random() * 0.4 - 0.2) - 0.05) * 10) / 10);
    weights.push({ date, val: weight });
    if(i % 3 === 0) {
      bf = Math.max(16.5, Math.round((bf - (Math.random() * 0.3 + 0.1)) * 10) / 10);
      waist = Math.max(82, Math.round((waist - (Math.random() * 0.5 + 0.2)) * 10) / 10);
      hips = Math.max(92, Math.round((hips - (Math.random() * 0.4 + 0.2)) * 10) / 10);
      chest = Math.round((chest + (Math.random() * 0.3 + 0.1)) * 10) / 10;
      shoulders = Math.round((shoulders + (Math.random() * 0.4 + 0.2)) * 10) / 10;
      bodyComp.push({ date, bf, waist, neck: 39.0, hip: hips, leanMass: Math.round((weight * (1 - bf/100)) * 10) / 10, fatMass: Math.round((weight * (bf/100)) * 10) / 10, weight, method:'navy' });
      circ.push({ date, chest, shoulders, 'bicep-l': 32 + Math.random(), 'bicep-r': 32.5 + Math.random(), 'forearm-l': 28 + Math.random() * 0.2, 'forearm-r': 28 + Math.random() * 0.2, 'thigh-l': 55 + Math.random() * 0.4, 'thigh-r': 55.5 + Math.random() * 0.4, 'calf-l': 36 + Math.random() * 0.25, 'calf-r': 36 + Math.random() * 0.25, waist, hips });
    }
    if(i % 3 === 0) {
      const duration = 40 + Math.round(Math.random() * 20);
      const volumeKg = 900 + Math.round(Math.random() * 260);
      const caloriesBurned = 320 + Math.round(Math.random() * 180);
      const exercises = {
        'Goblet Squat-1': '80x10',
        'Calf Raise-1': '25x15',
        'Pullover-1': '24x10'
      };
      sessions.push({ date, notes:'Consistent session with solid intensity.', durationSecs: duration*60, caloriesBurned, setsCompleted: 12, volumeKg, exercises, id: Number(date.replace(/-/g,'')) });
      prs['Dumbbell Goblet Squat'] = { weight: 90, date };
    }
  }

  return { fitdash_weights: weights, fitdash_bodycomp: bodyComp, fitdash_circ: circ, fitdash_sessions: sessions, fitdash_prs: prs };
}

function clearAllData() {
  const signedIn = typeof cloud !== 'undefined' && cloud.user;
  if(!confirm('⚠️ Delete ALL Reprix data on this device? This includes sessions, weight logs, PRs, settings, and AI config. This cannot be undone!' + (signedIn ? '\n\nYou are signed in, so your cloud copy is kept and will sync back. To erase it too, use "Delete Account & All Cloud/Local Data".' : ''))) return;
  const keys = [];
  for(let i = 0; i < localStorage.length; i++) {
    const k = localStorage.key(i);
    if(k.startsWith('fitdash_')) keys.push(k);
  }
  keys.forEach(k => localStorage.removeItem(k));
  location.reload();
}

// ══ WATER TRACKER ═══════════════════════════════════════════
let waterLog = safeLoad('fitdash_water', { date: getLocalDateStr(), ml: 0 });

function renderWater() {
  const today = getLocalDateStr();
  if (waterLog.date !== today) {
    waterLog = { date: today, ml: 0 };
    save('fitdash_water', waterLog);
  }
  const goal = (userGoals && userGoals.waterTarget) || 3000;
  const curEl = document.getElementById('water-current');
  const goalEl = document.getElementById('water-goal');
  const fillEl = document.getElementById('water-fill');
  if (curEl) curEl.textContent = waterLog.ml;
  if (goalEl) goalEl.textContent = goal;
  const pct = Math.min(100, (waterLog.ml / goal) * 100);
  if (fillEl) {
    fillEl.style.width = pct + '%';
    fillEl.style.background = pct >= 100 ? 'var(--green)' : 'var(--blue)';
  }
  if(typeof renderQuickLog === 'function') renderQuickLog();
}

function addWater(ml) {
  const today = getLocalDateStr();
  if (waterLog.date !== today) {
    waterLog = { date: today, ml: 0 };
  }
  waterLog.ml = Math.max(0, (Number(waterLog.ml) || 0) + ml);
  save('fitdash_water', waterLog);
  renderWater();
}

function resetWater() {
  if(!confirm('Reset today\'s water intake?')) return;
  waterLog.ml = 0;
  save('fitdash_water', waterLog);
  renderWater();
}

// ══ SLEEP TRACKER ═══════════════════════════════════════════
let sleepHistory = safeLoad('fitdash_sleep', []);

function renderSleep() {
  // Setup inputs for today if already logged
  const today = getLocalDateStr();
  const existing = sleepHistory.find(s => s.date === today);
  if(existing) {
    document.getElementById('sleep-bedtime').value = existing.bedtime;
    document.getElementById('sleep-wake').value = existing.wake;
    updateSleepQualityUI(existing.quality);
  } else {
    document.getElementById('sleep-bedtime').value = '';
    document.getElementById('sleep-wake').value = '';
    updateSleepQualityUI(null);
  }
  
  // Render chart
  const wrap = document.getElementById('sleep-history-wrap');
  if(!sleepHistory.length) {
    wrap.style.display = 'none';
    if(typeof renderQuickLog === 'function') renderQuickLog();
    return;
  }
  wrap.style.display = '';
  if(typeof renderQuickLog === 'function') renderQuickLog();
  
  const sorted = [...sleepHistory].sort((a,b) => a.date.localeCompare(b.date)).slice(-7);
  const chart = document.getElementById('sleep-chart');
  
  const avg = sorted.reduce((sum, s) => sum + s.hours, 0) / sorted.length;
  document.getElementById('sleep-avg').textContent = (Math.round(avg * 10)/10);
  
  const colors = { poor: 'var(--red)', ok: 'var(--orange)', good: 'var(--blue)', great: 'var(--green)' };
  
  chart.innerHTML = sorted.map(s => {
    const hPct = Math.min(100, (s.hours / 12) * 100);
    return `<div style="flex:1;background:var(--card2);height:100%;border-radius:4px;position:relative;overflow:hidden" title="${s.date}: ${s.hours}h">
      <div style="position:absolute;bottom:0;left:0;right:0;height:${hPct}%;background:${colors[s.quality]||'var(--blue)'};border-radius:4px"></div>
    </div>`;
  }).join('');
}

let currentSleepQuality = null;
function setSleepQuality(q) {
  currentSleepQuality = q;
  updateSleepQualityUI(q);
}

function updateSleepQualityUI(q) {
  currentSleepQuality = q;
  ['poor','ok','good','great'].forEach(x => {
    const btn = document.getElementById('sq-'+x);
    if(btn) btn.classList.toggle('active', x === q);
  });
}

function logSleep() {
  const bedtime = String(document.getElementById('sleep-bedtime')?.value ?? '').trim();
  const wake = String(document.getElementById('sleep-wake')?.value ?? '').trim();
  if(!bedtime || !wake) { alert('Please enter both bedtime and wake up time.'); return; }
  if(!currentSleepQuality) { alert('Please select sleep quality.'); return; }

  const timeRe = /^([01]\d|2[0-3]):([0-5]\d)$/;
  const bMatch = timeRe.exec(bedtime);
  const wMatch = timeRe.exec(wake);
  if (!bMatch || !wMatch) {
    alert('Please enter valid times in 24-hour HH:MM format (00:00-23:59).');
    return;
  }

  // Calc hours (handle crossing midnight)
  const bh = Number(bMatch[1]);
  const bm = Number(bMatch[2]);
  const wh = Number(wMatch[1]);
  const wm = Number(wMatch[2]);
  const bMins = bh * 60 + bm;
  let wMins = wh * 60 + wm;
  if (wMins < bMins) wMins += 24 * 60; // crossed midnight
  const hours = Math.round(((wMins - bMins) / 60) * 100) / 100;
  if (!Number.isFinite(hours) || hours <= 0) {
    alert('Bedtime and wake up time must be different (sleep duration must be greater than 0 hours).');
    return;
  }

  const today = getLocalDateStr();
  const entry = { date: today, bedtime, wake, hours, quality: currentSleepQuality };

  sleepHistory = sleepHistory.filter(s => s.date !== today);
  sleepHistory.push(entry);
  save('fitdash_sleep', sleepHistory);

  renderSleep();
}


renderWater();
renderSleep();
if(typeof renderCustomExercises === 'function') renderCustomExercises();

// ══ CHECKLIST ════════════════════════════════════════════════
function renderChecklist() {
  const today = getLocalDateStr();   // ISO local — avoids toDateString() locale variance
  if(checklist._date !== today) { checklist = { _date: today }; save('fitdash_check', checklist); }
  const el = document.getElementById('checklist');
  if(!el) return;
  
  const sched = userProfile.schedule || [0,1,2,3,4,5,6];
  const isRestDay = !sched.includes(new Date().getDay());
  
  const items = CHECKLIST_ITEMS.map(item => {
    if (item.id === 'workout' && isRestDay) return { id: 'recovery', label: 'Do mobility / active recovery' };
    return item;
  });
  
  el.innerHTML = items.map(item => `
    <div class="checklist-item">
      <div class="check-box ${checklist[item.id]?'done':''}" onclick="toggleCheck('${item.id}')"></div>
      <div class="check-label ${checklist[item.id]?'done':''}">${item.label}</div>
    </div>`).join('');
}

function toggleCheck(id) {
  checklist[id] = !checklist[id];
  save('fitdash_check', checklist);
  renderChecklist();
}

// ══ NUTRITION RENDER ═════════════════════════════════════════
function toggleMeal(id) {
  document.getElementById(id).classList.toggle('open');
}

const PLAN_LABELS = {
  'hv': '🥗 High-Volume Recipes',
  'ai': '🤖 AI Custom Plan',
};

// applyPlan updates the UI only — no localStorage write.
// Called by renderDashboard() (which runs on every interaction) to avoid
// writing the same plan value to localStorage dozens of times per session.
function applyPlan(p) {
  const planKey = (p === 'ai') ? 'ai' : 'hv';
  // Only show the full plan details when Dashboard or Nutrition pages are active.
  const showOnCurrent = (activePageId === 'dashboard' || activePageId === 'nutrition');
  ['hv','ai'].forEach(id => {
    const planEl = document.getElementById('plan-'+id);
    const btnEl  = document.getElementById('btn-'+id);
    if(planEl) planEl.style.display = (id === planKey && showOnCurrent) ? '' : 'none';
    if(btnEl)  btnEl.classList.toggle('active', id === planKey);
  });
  const dashLabel = document.getElementById('dash-plan-label');
  if(dashLabel) dashLabel.textContent = PLAN_LABELS[planKey] || planKey;
  if(planKey === 'ai') {
    if(typeof renderAIPlan === 'function') renderAIPlan();
    if(typeof renderSavedAIPlans === 'function') renderSavedAIPlans();
  }
  // update compact preview on dashboard
  if(typeof renderPlanPreview === 'function') renderPlanPreview();
}

function renderPlanPreview() {
  const preview = document.getElementById('dash-plan-preview');
  if(!preview) return;
  const planEl = document.getElementById('plan-' + activePlan);
  if(!planEl) { preview.style.display = 'none'; return; }
  const headers = planEl.querySelectorAll('.meal-header');
  if(!headers || headers.length === 0) { preview.style.display = 'none'; return; }
  let html = '<div style="display:flex;flex-direction:column;gap:6px">';
  for(let i = 0; i < Math.min(3, headers.length); i++) {
    const h = headers[i];
    const titleEl = h.querySelector('.meal-title');
    const kcalEl = h.querySelector('.meal-kcal');
    const title = titleEl ? titleEl.textContent.trim() : (h.textContent || '').trim();
    const kcal = kcalEl ? kcalEl.textContent.trim() : '';
    html += `<div style="display:flex;justify-content:space-between"><span style="font-weight:700">${escapeHtml(title)}</span><span style="color:var(--muted)">${escapeHtml(kcal)}</span></div>`;
  }
  html += `<div style="margin-top:6px"><a href="#" onclick="openNutritionTab('recipes');return false;" style="font-size:13px;color:var(--blue)">Open full plan ›</a></div>`;
  html += '</div>';
  preview.innerHTML = html;
  preview.style.display = '';
}

// switchPlan is called by the user tapping a plan button — it saves AND updates UI.
function switchPlan(p) {
  activePlan = (p === 'ai') ? 'ai' : 'hv';
  save('fitdash_plan', activePlan);
  applyPlan(activePlan);
  notifyAppContextChange();
}

function openDishBuilderFromNutrition() {
  return openNutritionTab('builder');
}

function renderNutrition() {
  return switchNutritionTab(activeNutritionTab, { silentScroll: true });
}

// ══ BODY RECOMPOSITION ═══════════════════════════════════
let bodyComp = safeLoad('fitdash_bodycomp', []);

function calcNavyBF(waistCm, neckCm, hipCm, heightCm, gender) {
  // U.S. Navy formula constants require inches — convert from cm.
  const waist = waistCm / 2.54;
  const neck  = neckCm  / 2.54;
  const hip   = hipCm   ? hipCm / 2.54 : null;
  const height = heightCm / 2.54;
  if(gender === 'female') {
    if(!hip) return null;
    return 163.205 * Math.log10(waist + hip - neck) - 97.684 * Math.log10(height) - 78.387;
  }
  return 86.010 * Math.log10(waist - neck) - 70.041 * Math.log10(height) + 36.76;
}

function getBMI(weight, height) {
  if(!weight || !height) return null;
  return Math.round(weight / ((height / 100) ** 2) * 10) / 10;
}

function getBMIClassification(bmi) {
  if(!bmi) return 'No BMI available.';
  if(bmi < 18.5) return 'Underweight';
  if(bmi < 25) return 'Normal weight';
  if(bmi < 30) return 'Overweight';
  return 'Obese';
}

function getWaistHeightCategory(ratio, gender) {
  if(!ratio) return 'No ratio available.';
  if(gender === 'female') {
    if(ratio < 0.5) return 'Healthy';
    if(ratio < 0.6) return 'Caution';
    return 'High risk';
  }
  if(ratio < 0.5) return 'Healthy';
  if(ratio < 0.6) return 'Caution';
  return 'High risk';
}

function logBodyComp() {
  const waist = parseFloat(document.getElementById('bc-waist').value);
  const neck  = parseFloat(document.getElementById('bc-neck').value);
  const hipEl = document.getElementById('bc-hip');
  const hip   = hipEl && hipEl.offsetParent !== null ? parseFloat(hipEl.value) : null;
  const gender = userProfile.gender || 'male';
  const height = userProfile.height;
  const latestW = weights.length ? weights.reduce((b,w)=>(!b||w.date>b.date)?w:b,null) : null;
  const weight = latestW ? latestW.val : userProfile.weight;

  if(!waist || waist < 40 || waist > 200) { alert('Please enter a valid waist measurement (40-200 cm).'); return; }
  if(!neck || neck < 20 || neck > 60) { alert('Please enter a valid neck measurement (20-60 cm).'); return; }
  if(gender === 'female' && (!hip || hip < 50 || hip > 200)) { alert('Please enter a valid hip measurement (50-200 cm).'); return; }
  if(!height) { alert('Please set your height in Settings first.'); return; }
  if(!weight) { alert('Please log your weight first.'); return; }
  if(waist <= neck) { alert('Waist must be larger than neck circumference.'); return; }

  const bf = Math.round(calcNavyBF(waist, neck, hip, height, gender) * 10) / 10;
  if(!Number.isFinite(bf) || bf < 2 || bf > 60) { alert('Calculated body fat seems unrealistic. Check your measurements.'); return; }
  const leanMass = Math.round(weight * (1 - bf/100) * 10) / 10;
  const fatMass  = Math.round(weight * (bf/100) * 10) / 10;

  const entry = { date: getLocalDateStr(), bf, waist, neck, hip, leanMass, fatMass, weight, method:'navy' };
  bodyComp = bodyComp.filter(e => e.date !== entry.date);
  bodyComp.push(entry);
  save('fitdash_bodycomp', bodyComp);

  document.getElementById('bc-waist').value = '';
  document.getElementById('bc-neck').value = '';
  if(hipEl) hipEl.value = '';
  renderBodyComp();
  maybeAutoRecalcGoals('bodycomp');
}

function logManualBF() {
  const bf = parseFloat(document.getElementById('bc-manual-bf').value);
  if(!bf || bf < 2 || bf > 60) { alert('Enter body fat between 2-60%.'); return; }
  const latestW = weights.length ? weights.reduce((b,w)=>(!b||w.date>b.date)?w:b,null) : null;
  const weight = latestW ? latestW.val : userProfile.weight;
  if(!weight) { alert('Please log your weight first.'); return; }
  const leanMass = Math.round(weight * (1-bf/100) * 10) / 10;
  const fatMass  = Math.round(weight * (bf/100) * 10) / 10;
  const entry = { date:getLocalDateStr(), bf, leanMass, fatMass, weight, method:'manual' };
  bodyComp = bodyComp.filter(e => e.date !== entry.date);
  bodyComp.push(entry);
  save('fitdash_bodycomp', bodyComp);
  document.getElementById('bc-manual-bf').value = '';
  renderBodyComp();
  maybeAutoRecalcGoals('bf');
}

function deleteBodyComp(date) {
  if(!confirm(`Delete body comp entry for ${date}?`)) return;
  bodyComp = bodyComp.filter(e => e.date !== date);
  save('fitdash_bodycomp', bodyComp);
  renderBodyComp();
}

function clearBodyCompHistory() {
  if(!confirm('Clear all body composition history? This cannot be undone.')) return;
  bodyComp = [];
  save('fitdash_bodycomp', bodyComp);
  renderBodyComp();
}

function renderBodyComp() {
  const resultEl = document.getElementById('bc-results');
  if(!resultEl) return;

  // Show/hide hip based on gender
  const hipWrap = document.getElementById('bc-hip-wrap');
  if(hipWrap) hipWrap.style.display = (userProfile.gender === 'female') ? '' : 'none';

  const latest = bodyComp.length ? bodyComp[bodyComp.length - 1] : null;

  if(!latest) {
    resultEl.innerHTML = '<div class="empty-state" style="padding:20px"><p style="font-size:13px;color:var(--muted)">No body composition data yet.<br>Enter your measurements above to get started.</p></div>';
    document.getElementById('bc-chart-wrap').style.display = 'none';
    document.getElementById('bc-goal-wrap').style.display = 'none';
    document.getElementById('bc-history').innerHTML = '';
    return;
  }

  const height = userProfile.height;
  const weight = latest.weight;
  const bmi = getBMI(weight, height);
  const bmiClass = getBMIClassification(bmi);
  const whr = latest.waist && height ? Math.round((latest.waist / height) * 100) / 100 : null;
  const whrLabel = whr ? getWaistHeightCategory(whr, userProfile.gender) : '';
  const bfCategory = latest.bf < 10 ? 'Athletic' : latest.bf < 15 ? 'Lean' : latest.bf < 20 ? 'Fit' : latest.bf < 25 ? 'Average' : 'Needs improvement';
  const bfColor = latest.bf < 15 ? 'var(--green)' : latest.bf < 20 ? 'var(--blue)' : latest.bf < 25 ? 'var(--yellow)' : 'var(--red)';
  const previous = bodyComp.length > 1 ? bodyComp[bodyComp.length - 2] : null;
  const deltaText = previous ? (() => {
    const diff = Math.round((latest.bf - previous.bf) * 10) / 10;
    return diff < 0 ? `Body fat down ${Math.abs(diff)}% since last log.` : diff > 0 ? `Body fat up ${diff}% since last log.` : 'Body fat unchanged since last log.';
  })() : 'Log one more reading for trend insights.';

  resultEl.innerHTML = `
    <div class="recomp-result-grid">
      <div class="recomp-stat"><div class="recomp-stat-val" style="color:${bfColor}">${latest.bf}%</div><div class="recomp-stat-label">Body Fat</div></div>
      <div class="recomp-stat"><div class="recomp-stat-val" style="color:var(--green)">${latest.leanMass}</div><div class="recomp-stat-label">Lean kg</div></div>
      <div class="recomp-stat"><div class="recomp-stat-val" style="color:var(--orange)">${latest.fatMass}</div><div class="recomp-stat-label">Fat kg</div></div>
    </div>
    <div style="display:grid;grid-template-columns:1fr 1fr;gap:10px;margin-top:12px">
      ${bmi ? `<div class="recomp-stat"><div class="recomp-stat-val" style="color:var(--blue)">${bmi}</div><div class="recomp-stat-label">BMI (${bmiClass})</div></div>` : '<div></div>'}
      ${whr ? `<div class="recomp-stat"><div class="recomp-stat-val" style="color:var(--yellow)">${whr}</div><div class="recomp-stat-label">Waist / Height (${whrLabel})</div></div>` : '<div></div>'}
    </div>
    <div style="margin-top:10px;font-size:12px;color:var(--muted);line-height:1.6">
      ${bfCategory}. ${deltaText}
      ${whr ? `Waist-to-height ratio of ${whr} suggests <strong>${whrLabel}</strong>.` : ''}
    </div>
    <div class="mass-bar-wrap" style="margin-top:14px">
      <div style="display:flex;justify-content:space-between;font-size:11px;color:var(--muted);margin-bottom:4px">
        <span>Lean: ${Math.round(100-latest.bf)}%</span><span>Fat: ${latest.bf}%</span>
      </div>
      <div class="mass-bar">
        <div class="mass-bar-lean" style="width:${100-latest.bf}%">${Math.round(100-latest.bf)}%</div>
        <div class="mass-bar-fat" style="width:${latest.bf}%">${latest.bf}%</div>
      </div>
    </div>`;

  // Goal progress
  const goalWrap = document.getElementById('bc-goal-wrap');
  if(userGoals.targetBF && goalWrap) {
    goalWrap.style.display = '';
    const startBF = bodyComp[0].bf;
    const denom = startBF - userGoals.targetBF;
    const progress = denom === 0 ? (latest.bf <= userGoals.targetBF ? 100 : 0) : Math.min(100, Math.max(0, Math.round(((startBF - latest.bf) / denom) * 100)));
    goalWrap.innerHTML = `
      <div class="goal-progress-labels">
        <span>Current: ${latest.bf}%</span><span>Target: ${userGoals.targetBF}%</span>
      </div>
      <div class="goal-progress-bar"><div class="goal-progress-fill" style="width:${progress}%"></div></div>
      <div style="text-align:center;margin-top:6px;font-size:11px;color:var(--muted)">${progress}% to goal</div>`;
  } else if(goalWrap) { goalWrap.style.display = 'none'; }

  // Chart
  document.getElementById('bc-chart-wrap').style.display = '';
  renderBFChart();

  // History
  const histEl = document.getElementById('bc-history');
  const sorted = [...bodyComp].sort((a,b) => String(b.date || '').localeCompare(String(a.date || ''))).slice(0,8);
  histEl.innerHTML = sorted.map(e => {
    const safeDate = escapeHtml(String(e.date ?? ''));
    const safeBf = escapeHtml(String(e.bf ?? ''));
    const safeMethod = escapeHtml(String(e.method ?? ''));
    return `
    <div style="display:flex;align-items:center;justify-content:space-between;padding:8px 0;border-bottom:1px solid var(--border)">
      <span style="font-size:12px;color:var(--muted)">${safeDate}</span>
      <div style="display:flex;align-items:center;gap:12px">
        <span style="font-size:13px;font-weight:700">${safeBf}%</span>
        <span style="font-size:11px;color:var(--muted)">${safeMethod}</span>
        <button data-date="${safeDate}" onclick="deleteBodyComp(this.dataset.date)" class="del-btn del-btn-sm">×</button>
      </div>
    </div>`;
  }).join('');
}

// ══ BODY CIRCUMFERENCE TRACKER ═══════════════════════════
let circHistory = safeLoad('fitdash_circ', []);
const CIRC_PARTS = [
  {id:'chest', label:'Chest'}, {id:'shoulders', label:'Shoulders'},
  {id:'bicep-l', label:'L Bicep'}, {id:'bicep-r', label:'R Bicep'},
  {id:'forearm-l', label:'L Forearm'}, {id:'forearm-r', label:'R Forearm'},
  {id:'thigh-l', label:'L Thigh'}, {id:'thigh-r', label:'R Thigh'},
  {id:'calf-l', label:'L Calf'}, {id:'calf-r', label:'R Calf'},
  {id:'waist', label:'Waist'}, {id:'hips', label:'Hips'}
];

function logCircumference() {
  const entry = { date: getLocalDateStr() };
  let hasAny = false;
  CIRC_PARTS.forEach(p => {
    const val = parseFloat(document.getElementById('circ-' + p.id).value);
    if(val && val > 0) { entry[p.id] = val; hasAny = true; }
  });
  if(!hasAny) { alert('Please fill in at least one measurement.'); return; }
  
  // Merge with existing entry for today (so partial logs add up)
  const existing = circHistory.find(e => e.date === entry.date);
  if(existing) {
    Object.assign(existing, entry);
  } else {
    circHistory.push(entry);
  }
  save('fitdash_circ', circHistory);
  
  // Clear inputs
  CIRC_PARTS.forEach(p => document.getElementById('circ-' + p.id).value = '');
  renderCircHistory();
  renderCircChart();
}

function clearCircHistory() {
  if(!confirm('Clear all body measurement history? This cannot be undone.')) return;
  circHistory = [];
  save('fitdash_circ', circHistory);
  renderCircHistory();
  renderCircChart();
}

function renderCircHistory() {
  const el = document.getElementById('circ-history');
  if(!el) return;
  
  if(!circHistory.length) {
    el.innerHTML = '<div style="padding:16px;text-align:center;font-size:13px;color:var(--muted)">No measurements logged yet.</div>';
    return;
  }
  
  const sorted = [...circHistory].sort((a,b) => b.date.localeCompare(a.date));
  const latest = sorted[0];
  const previous = sorted[1];

  let summaryText = `Logged ${sorted.length} measurement ${sorted.length === 1 ? 'entry' : 'entries'}.`;
  if(previous) {
    const muscleParts = ['chest','shoulders','bicep-l','bicep-r','thigh-l','thigh-r','calf-l','calf-r'];
    const gains = muscleParts.map(id => {
      if(!latest[id] || !previous[id]) return null;
      return { id, diff: Math.round((latest[id] - previous[id]) * 10) / 10 };
    }).filter(x => x && x.diff > 0);
    const waistDiff = latest.waist && previous.waist ? Math.round((latest.waist - previous.waist) * 10) / 10 : null;
    const hipsDiff = latest.hips && previous.hips ? Math.round((latest.hips - previous.hips) * 10) / 10 : null;
    const loss = [waistDiff, hipsDiff].filter(v => v !== null && v < 0).map(v => Math.abs(v));
    const bestGain = gains.sort((a,b) => b.diff - a.diff)[0];
    const bestShrink = loss.length ? Math.max(...loss) : null;
    const gainLabel = bestGain ? CIRC_PARTS.find(p => p.id === bestGain.id).label : null;
    if(bestGain && bestShrink) {
      summaryText = `Best gain: ${gainLabel} +${bestGain.diff}cm. Waist/hips improved by ${bestShrink}cm.`;
    } else if(bestGain) {
      summaryText = `Best gain: ${gainLabel} +${bestGain.diff}cm since last log.`;
    } else if(bestShrink) {
      summaryText = `Best slimming: ${bestShrink}cm loss from waist/hips since last log.`;
    }
  }

  // Pre-compute per-entry diffs once to avoid duplicate Math.round calculations in the loop below.
  const _diffCache = new Map();
  sorted.forEach((entry, idx) => {
    const prev = sorted[idx + 1];
    if(!prev) return;
    const diffs = {};
    CIRC_PARTS.forEach(p => {
      if(entry[p.id] && prev[p.id]) {
        diffs[p.id] = Math.round((entry[p.id] - prev[p.id]) * 10) / 10;
      }
    });
    _diffCache.set(idx, diffs);
  });

  let html = `<div style="display:flex;justify-content:space-between;align-items:center;padding:10px 0 8px;border-bottom:1px solid var(--border);margin-bottom:10px">
      <div style="font-size:12px;color:var(--muted)">${escapeHtml(summaryText)}</div>
      <div style="font-size:11px;color:var(--muted)">Latest: ${escapeHtml(String(latest.date ?? ''))}</div>
    </div>`;

  html += sorted.map((entry, idx) => {
    const diffs = _diffCache.get(idx) || {};
    const safeDate = escapeHtml(String(entry.date ?? ''));
    let partsHtml = CIRC_PARTS.filter(p => entry[p.id]).map(p => {
      let delta = '';
      const diff = diffs[p.id];
      if(diff !== undefined && diff !== 0) {
        const isWaistLike = (p.id === 'waist' || p.id === 'hips');
        const color = (isWaistLike ? diff < 0 : diff > 0) ? 'var(--green)' : 'var(--orange)';
        delta = ` <span style="color:${color};font-size:10px;font-weight:700">${diff > 0 ? '+' : ''}${diff}</span>`;
      }
      return `<div style="display:flex;justify-content:space-between;padding:3px 0">
        <span style="color:var(--muted);font-size:11px">${escapeHtml(p.label)}</span>
        <span style="font-size:12px;font-weight:600">${escapeHtml(String(entry[p.id] ?? ''))} cm${delta}</span>
      </div>`;
    }).join('');
    return `<div style="border-bottom:1px solid var(--border);padding:12px 0">
      <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:6px">
        <span style="font-size:12px;font-weight:700;color:var(--text)">${safeDate}</span>
        <button data-date="${safeDate}" onclick="deleteCircEntry(this.dataset.date)" class="del-btn del-btn-sm">×</button>
      </div>
      <div style="display:grid;grid-template-columns:1fr 1fr;gap:2px 16px">${partsHtml}</div>
    </div>`;
  }).join('');
  
  el.innerHTML = html;
}

function deleteCircEntry(date) {
  if(!confirm('Delete measurements for ' + date + '?')) return;
  circHistory = circHistory.filter(e => e.date !== date);
  save('fitdash_circ', circHistory);
  renderCircHistory();
  renderCircChart();
}

function renderCircChart() {
  const canvas = document.getElementById('circChart');
  if(!canvas) return;
  const desc = document.getElementById('circChart-desc');
  const theme = getChartTheme();
  const sorted = [...circHistory].sort((a,b) => a.date.localeCompare(b.date)).slice(-7);
  const labels = sorted.map(e => parseLocalDate(e.date).toLocaleDateString('en-US',{month:'short',day:'numeric'}));
  const parts = [
    { id:'waist',     label:'Waist',     color: theme.accent },
    { id:'hips',      label:'Hips',      color: theme.yellow },
    { id:'chest',     label:'Chest',     color: theme.accent2 },
    { id:'shoulders', label:'Shoulders', color: theme.green }
  ];
  const datasets = parts.map(p => ({ ...p, values: sorted.map(entry => entry[p.id] != null ? Number(entry[p.id]) : null) }));
  const nonEmpty = datasets.filter(ds => ds.values.some(v => v !== null && Number.isFinite(v)));

  if (desc) {
    if (!nonEmpty.length) {
      desc.textContent = 'No circumference data available.';
    } else {
      const latestVals = nonEmpty
        .map(ds => {
          const vals = ds.values.filter(v => v !== null && Number.isFinite(v));
          return { label: ds.label, val: vals.length ? vals[vals.length - 1] : null };
        })
        .filter(x => x.val != null)
        .map(x => `${x.label}: ${x.val} cm`)
        .join('; ');
      desc.textContent = `Recent circumference measurements — ${latestVals}`;
    }
  }

  const setup = _setupChartCanvas(canvas, 204);
  if (!setup) return;
  const { ctx, W, H } = setup;

  if(!nonEmpty.length) {
    _chartDrawEmptyState(ctx, W, H, 'Add measurements to see circumference trends', theme);
    return;
  }

  const legendItems = nonEmpty.map(ds => ({ label: ds.label, color: ds.color, kind: 'dot' }));
  const legendBottom = _chartDrawLegendRows(ctx, legendItems, {
    xStart: 8,
    xEnd: W - 8,
    startY: 12,
    rowHeight: 16,
    theme,
  });

  const pad = { l: 44, r: 16, t: Math.round(legendBottom + 24), b: 26 };
  const allValues = nonEmpty.flatMap(ds => ds.values.filter(v => v !== null && Number.isFinite(v)));
  const rawMin = Math.min(...allValues);
  const rawMax = Math.max(...allValues);
  const margin = Math.max(1.5, (rawMax - rawMin) * 0.14);
  const minV = rawMin - margin;
  const maxV = rawMax + margin;
  const range = maxV - minV || 1;
  const plotW = W - pad.l - pad.r;
  const plotH = Math.max(24, H - pad.t - pad.b);
  const toX = i => pad.l + plotW * (labels.length > 1 ? i / (labels.length - 1) : 0.5);
  const toY = v => pad.t + plotH * (1 - (v - minV) / range);

  _chartDrawDashedGrid(ctx, {
    pad, W, H, theme,
    ticks: [0, 0.25, 0.5, 0.75, 1],
    formatLeft: f => {
      const val = maxV - (maxV - minV) * f;
      return range < 10 ? val.toFixed(1) : val.toFixed(0);
    },
  });
  _chartDrawXLabels(ctx, labels, toX, H - 8, W, pad, theme);

  const baselineY = H - pad.b;
  let topCallout = null;

  nonEmpty.forEach(ds => {
    const pts = [];
    ds.values.forEach((v, i) => {
      if (v === null || !Number.isFinite(v)) return;
      pts.push({ x: toX(i), y: toY(v), v });
    });
    if (!pts.length) return;

    if (nonEmpty.length === 1 && pts.length >= 2) {
      _chartFillArea(ctx, pts, pad.t, baselineY, ds.color, theme.isLight ? 0.16 : 0.22);
    }

    if (pts.length >= 2) {
      ctx.beginPath();
      _chartTraceMonotone(ctx, pts, true);
      ctx.strokeStyle = ds.color;
      ctx.lineWidth = 2.25;
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';
      ctx.stroke();
    }

    pts.forEach((p, idx) => _chartDrawNode(ctx, p.x, p.y, ds.color, theme, idx === pts.length - 1));

    const lastPt = pts[pts.length - 1];
    if (!topCallout || lastPt.y < topCallout.y) {
      topCallout = {
        x: lastPt.x,
        y: lastPt.y,
        text: `${ds.label} ${Number.isInteger(lastPt.v) ? lastPt.v : lastPt.v.toFixed(1)} cm`,
        color: ds.color,
      };
    }
  });

  if (topCallout) {
    _chartDrawLatestCallout(ctx, {
      ...topCallout,
      theme,
      W, H, pad,
      minTop: Math.round(legendBottom + 3),
    });
  }
}

function renderPRVolumeChart() {
  const canvas = document.getElementById('prChart');
  if(!canvas) return;
  const theme = getChartTheme();
  const sorted = [...sessions].sort((a,b) => a.date.localeCompare(b.date)).slice(-10);
  const labels = sorted.map(s => parseLocalDate(s.date).toLocaleDateString('en-US',{month:'short',day:'numeric'}));
  const volume = sorted.map(s => Number(s.volumeKg) || 0);
  const duration = sorted.map(s => s.durationSecs ? Math.round(s.durationSecs/60) : null);
  const maxWeight = sorted.map(s => {
    const sessionWeights = typeof setsFromSession === 'function'
      ? setsFromSession(s).map(set => set.weight).filter(w => w > 0)
      : [];
    return sessionWeights.length ? Math.max(...sessionWeights) : 0;
  });

  const hasVol = volume.some(v => v > 0);
  const hasWt  = maxWeight.some(v => v > 0);
  const hasDur = duration.some(v => v !== null && v > 0);
  const isEmpty = !sorted.length || (!hasVol && !hasWt && !hasDur);

  const prDescEl = document.getElementById('prChart-desc');
  if (prDescEl) {
    if (isEmpty) {
      prDescEl.textContent = 'No workouts logged yet.';
    } else {
      const latestVol = volume.length ? volume[volume.length-1] : 0;
      const bestPR = maxWeight.length ? Math.max(...maxWeight) : 0;
      const durVals = duration.filter(v => v !== null);
      const avgDur = durVals.length ? Math.round(durVals.reduce((a,b) => a+b,0) / durVals.length) : 0;
      prDescEl.textContent = `Recent ${sorted.length} workouts. Latest volume: ${latestVol} kg. Best PR: ${bestPR} kg. Average duration: ${avgDur} minutes.`;
    }
  }

  const setup = _setupChartCanvas(canvas, 214);
  if (!setup) return;
  const { ctx, W, H } = setup;

  if (isEmpty) {
    _chartDrawEmptyState(ctx, W, H, 'Log workouts to see volume, PR and duration trends', theme);
    return;
  }

  const legendItems = [];
  if (hasVol) legendItems.push({ label: 'Volume (kg)', color: theme.accent, kind: 'bar' });
  if (hasWt)  legendItems.push({ label: 'Max wt (kg)', color: theme.green,  kind: 'dot' });
  if (hasDur) legendItems.push({ label: 'Duration (m)', color: theme.yellow, kind: 'dash' });

  const legendBottom = _chartDrawLegendRows(ctx, legendItems, {
    xStart: 8,
    xEnd: W - 8,
    startY: 12,
    rowHeight: 16,
    theme,
  });

  const showRightDur = hasDur && (hasVol || hasWt);
  const showRightWt  = !hasDur && hasWt && hasVol;
  const pad = {
    l: 42,
    r: (showRightDur || showRightWt) ? 44 : 16,
    t: Math.round(legendBottom + 26),
    b: 26,
  };

  const maxVol = Math.max(...volume, 1);
  const maxWt  = Math.max(...maxWeight, 1);
  const maxDur = Math.max(...duration.filter(v => v !== null), 1);
  const volRange = maxVol * 1.15;
  const wtRange  = maxWt * 1.15;
  const durRange = maxDur * 1.15;

  const plotW = Math.max(24, W - pad.l - pad.r);
  const plotH = Math.max(24, H - pad.t - pad.b);
  const baselineY = H - pad.b;
  const slotW = plotW / sorted.length;
  const toX = i => pad.l + slotW * (i + 0.5);
  const toYVol = v => pad.t + plotH * (1 - v / volRange);
  const toYWt  = v => pad.t + plotH * (1 - v / wtRange);
  const toYDur = v => pad.t + plotH * (1 - v / durRange);

  _chartDrawDashedGrid(ctx, {
    pad, W, H, theme,
    ticks: [0, 0.25, 0.5, 0.75, 1],
    formatLeft: f => {
      if (hasVol) return _chartFormatCompact((1 - f) * volRange);
      if (hasWt)  return Math.round((1 - f) * wtRange) + 'kg';
      return Math.round((1 - f) * durRange) + 'm';
    },
    formatRight: showRightDur
      ? f => Math.round((1 - f) * durRange) + 'm'
      : (showRightWt ? f => Math.round((1 - f) * wtRange) + 'kg' : null),
  });
  _chartDrawXLabels(ctx, labels, toX, H - 8, W, pad, theme);

  // Volume bars with rounded top corners and vertical accent gradient
  if (hasVol) {
    const barW = Math.max(8, Math.min(28, slotW * 0.54));
    const barRadius = Math.min(6, barW / 2);
    volume.forEach((v, i) => {
      if (v <= 0) return;
      const bx = toX(i) - barW / 2;
      const by = toYVol(v);
      const bh = Math.max(3, baselineY - by);
      const isLatest = i === sorted.length - 1;
      let fill = _chartAlpha(theme.accent, isLatest ? 0.85 : 0.48);
      if (typeof ctx.createLinearGradient === 'function') {
        const grad = ctx.createLinearGradient(0, by, 0, baselineY);
        if (isLatest) {
          grad.addColorStop(0, _chartAlpha(theme.accent, theme.isLight ? 0.92 : 0.96));
          grad.addColorStop(1, _chartAlpha(theme.accent2, theme.isLight ? 0.34 : 0.42));
        } else {
          grad.addColorStop(0, _chartAlpha(theme.accent, theme.isLight ? 0.54 : 0.62));
          grad.addColorStop(1, _chartAlpha(theme.accent, theme.isLight ? 0.14 : 0.16));
        }
        fill = grad;
      }
      if (_chartTopRoundedBarPath(ctx, bx, by, barW, bh, barRadius)) {
        ctx.fillStyle = fill;
        ctx.fill();
        ctx.strokeStyle = _chartAlpha(theme.accent, isLatest ? 0.95 : 0.42);
        ctx.lineWidth = 1;
        ctx.stroke();
      }
    });
  }

  // Max Weight smooth overlay curve
  if (hasWt) {
    const wtPts = [];
    maxWeight.forEach((v, i) => {
      if (v > 0) wtPts.push({ x: toX(i), y: toYWt(v), v });
    });
    if (wtPts.length >= 2) {
      ctx.beginPath();
      _chartTraceMonotone(ctx, wtPts, true);
      ctx.strokeStyle = theme.green;
      ctx.lineWidth = 2.25;
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';
      ctx.stroke();
    }
    wtPts.forEach((p, idx) => _chartDrawNode(ctx, p.x, p.y, theme.green, theme, idx === wtPts.length - 1));
  }

  // Duration smooth dashed overlay curve
  if (hasDur) {
    const durPts = [];
    duration.forEach((v, i) => {
      if (v !== null && v > 0) durPts.push({ x: toX(i), y: toYDur(v), v });
    });
    if (durPts.length >= 2) {
      ctx.beginPath();
      _chartTraceMonotone(ctx, durPts, true);
      ctx.strokeStyle = theme.yellow;
      ctx.lineWidth = 2;
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';
      if (typeof ctx.setLineDash === 'function') ctx.setLineDash([5, 3]);
      ctx.stroke();
      if (typeof ctx.setLineDash === 'function') ctx.setLineDash([]);
    }
    durPts.forEach((p, idx) => _chartDrawNode(ctx, p.x, p.y, theme.yellow, theme, idx === durPts.length - 1));
  }

  // Latest session callout pill
  let callout = null;
  for (let i = sorted.length - 1; i >= 0; i--) {
    if (volume[i] > 0) {
      callout = { x: toX(i), y: toYVol(volume[i]), text: `${_chartFormatCompact(volume[i])} kg`, color: theme.accent };
      break;
    }
  }
  if (!callout && hasWt) {
    for (let i = sorted.length - 1; i >= 0; i--) {
      if (maxWeight[i] > 0) {
        callout = { x: toX(i), y: toYWt(maxWeight[i]), text: `${maxWeight[i]} kg`, color: theme.green };
        break;
      }
    }
  }
  if (!callout && hasDur) {
    for (let i = sorted.length - 1; i >= 0; i--) {
      if (duration[i] !== null && duration[i] > 0) {
        callout = { x: toX(i), y: toYDur(duration[i]), text: `${duration[i]}m`, color: theme.yellow };
        break;
      }
    }
  }
  if (callout) {
    _chartDrawLatestCallout(ctx, {
      ...callout,
      theme,
      W, H, pad,
      minTop: Math.round(legendBottom + 3),
    });
  }
}

function renderBFChart() {
  const canvas = document.getElementById('bfChart');
  if(!canvas) return;
  const theme = getChartTheme();
  const sorted = [...bodyComp].sort((a,b) => a.date.localeCompare(b.date)).slice(-10);
  const data = sorted.map(e => Number(e.bf));
  const labels = sorted.map(e => parseLocalDate(e.date).toLocaleDateString('en-US',{month:'short',day:'numeric'}));

  const bfDesc = document.getElementById('bfChart-desc');
  if(bfDesc) {
    const latest = data.length ? data[data.length-1] : null;
    bfDesc.textContent = `Body fat trend over ${data.length} entries. Latest: ${latest === null ? 'no data' : latest + '%'}.`;
  }

  const setup = _setupChartCanvas(canvas, 158);
  if (!setup) return;
  const { ctx, W, H } = setup;

  if(!data.length) {
    _chartDrawEmptyState(ctx, W, H, 'No body fat data yet', theme);
    return;
  }

  const pad = { l: 46, r: 16, t: 32, b: 26 };
  const rawMin = Math.min(...data);
  const rawMax = Math.max(...data);
  const margin = Math.max(1.5, (rawMax - rawMin) * 0.18);
  const minV = Math.max(0, rawMin - margin);
  const maxV = rawMax + margin;
  const range = maxV - minV || 1;
  const plotW = W - pad.l - pad.r;
  const plotH = H - pad.t - pad.b;
  const toX = i => pad.l + plotW * (data.length > 1 ? i / (data.length - 1) : 0.5);
  const toY = v => pad.t + plotH * (1 - (v - minV) / range);

  _chartDrawDashedGrid(ctx, {
    pad, W, H, theme,
    ticks: [0, 0.5, 1],
    formatLeft: f => (maxV - (maxV - minV) * f).toFixed(1) + '%',
  });
  _chartDrawXLabels(ctx, labels, toX, H - 8, W, pad, theme);

  const points = data.map((v, i) => ({ x: toX(i), y: toY(v), v }));
  const baselineY = H - pad.b;

  if (points.length >= 2) {
    _chartFillArea(ctx, points, pad.t, baselineY, theme.accent2, theme.isLight ? 0.18 : 0.26);
    ctx.beginPath();
    _chartTraceMonotone(ctx, points, true);
    ctx.strokeStyle = theme.accent2;
    ctx.lineWidth = 2.5;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.stroke();
  } else {
    ctx.beginPath();
    ctx.moveTo(points[0].x, points[0].y);
    ctx.lineTo(points[0].x, baselineY);
    ctx.strokeStyle = _chartAlpha(theme.accent2, 0.35);
    ctx.lineWidth = 1.5;
    if (typeof ctx.setLineDash === 'function') ctx.setLineDash([3, 3]);
    ctx.stroke();
    if (typeof ctx.setLineDash === 'function') ctx.setLineDash([]);
  }

  points.forEach((p, i) => _chartDrawNode(ctx, p.x, p.y, theme.accent2, theme, i === points.length - 1));

  const lastPt = points[points.length - 1];
  const pillRect = _chartDrawLatestCallout(ctx, {
    x: lastPt.x,
    y: lastPt.y,
    text: `${Number.isInteger(lastPt.v) ? lastPt.v : lastPt.v.toFixed(1)}%`,
    color: theme.accent2,
    theme,
    W, H, pad,
    minTop: 4,
  });

  // Target line
  const targetBF = typeof userGoals !== 'undefined' && userGoals ? Number(userGoals.targetBF) : NaN;
  if (Number.isFinite(targetBF) && targetBF > 0 && targetBF >= minV && targetBF <= maxV) {
    _chartDrawTargetLine(ctx, {
      y: toY(targetBF),
      label: `Target ${targetBF}%`,
      pad, W, H, theme,
      avoidRect: pillRect,
    });
  }
}





















// ══ PRIVACY & HEALTH DISCLAIMER ════════════════════════════════
function openPrivacyModal() {
  document.getElementById('privacy-modal').classList.add('open');
}
function closePrivacyModal() {
  document.getElementById('privacy-modal').classList.remove('open');
}
document.getElementById('privacy-modal').addEventListener('click', e => { if(e.target.id === 'privacy-modal') closePrivacyModal(); });

// ══ REPRIX KINETIC INTRO SPLASH ════════════════════════════════
const REPRIX_SPLASH_KEY = 'reprix_splash_seen';
let _splashPctTimer = null;
let _splashPctUsesInterval = false;
let _splashAutoTimer = null;
let _splashFailsafeTimer = null;
let _splashRemoveTimer = null;
let _splashClickEl = null;
let _splashClickHandler = null;
let _splashKeyHandler = null;

function _markReprixSplashSeen() {
  try {
    if (typeof sessionStorage !== 'undefined' && sessionStorage && typeof sessionStorage.setItem === 'function') {
      sessionStorage.setItem(REPRIX_SPLASH_KEY, '1');
    }
  } catch (_) { /* ignore storage restrictions */ }
}

function _hasSeenReprixSplash() {
  try {
    if (typeof sessionStorage !== 'undefined' && sessionStorage && typeof sessionStorage.getItem === 'function') {
      return sessionStorage.getItem(REPRIX_SPLASH_KEY) === '1';
    }
  } catch (_) { /* ignore storage restrictions */ }
  return false;
}

function _prefersReducedMotion() {
  try {
    return Boolean(
      typeof window !== 'undefined' &&
      window &&
      typeof window.matchMedia === 'function' &&
      window.matchMedia('(prefers-reduced-motion: reduce)')?.matches
    );
  } catch (_) {
    return false;
  }
}

function _clearReprixSplashResources(includeRemoveTimer = false) {
  if (_splashPctTimer !== null) {
    if (_splashPctUsesInterval) {
      if (typeof clearInterval === 'function') clearInterval(_splashPctTimer);
    } else if (typeof clearTimeout === 'function') {
      clearTimeout(_splashPctTimer);
    }
    _splashPctTimer = null;
    _splashPctUsesInterval = false;
  }
  if (_splashAutoTimer !== null) {
    if (typeof clearTimeout === 'function') clearTimeout(_splashAutoTimer);
    _splashAutoTimer = null;
  }
  if (_splashFailsafeTimer !== null) {
    if (typeof clearTimeout === 'function') clearTimeout(_splashFailsafeTimer);
    _splashFailsafeTimer = null;
  }
  if (includeRemoveTimer && _splashRemoveTimer !== null) {
    if (typeof clearTimeout === 'function') clearTimeout(_splashRemoveTimer);
    _splashRemoveTimer = null;
  }
  if (_splashClickEl && _splashClickHandler) {
    if (typeof _splashClickEl.removeEventListener === 'function') {
      _splashClickEl.removeEventListener('click', _splashClickHandler);
    }
    _splashClickEl = null;
    _splashClickHandler = null;
  }
  if (_splashKeyHandler) {
    if (typeof document !== 'undefined' && typeof document.removeEventListener === 'function') {
      document.removeEventListener('keydown', _splashKeyHandler);
    }
    _splashKeyHandler = null;
  }
}

function dismissReprixSplash(immediate = false) {
  _markReprixSplashSeen();
  _clearReprixSplashResources(true);

  const splash = (typeof document !== 'undefined' && typeof document.getElementById === 'function')
    ? document.getElementById('reprix-splash')
    : null;
  if (!splash) return;

  if (splash.classList && typeof splash.classList.add === 'function') {
    splash.classList.add('fade-out');
  }
  if (splash.dataset) {
    splash.dataset.dismissed = '1';
  }

  const finalizeHide = () => {
    _splashRemoveTimer = null;
    splash.hidden = true;
    if (splash.style) splash.style.display = 'none';
    if (typeof splash.remove === 'function') {
      try { splash.remove(); } catch (_) { /* ignore */ }
    }
  };

  if (immediate || typeof setTimeout !== 'function') {
    finalizeHide();
  } else {
    _splashRemoveTimer = setTimeout(finalizeHide, 400);
  }
}

function initReprixSplash() {
  if (typeof document === 'undefined' || typeof document.getElementById !== 'function') return;
  const splash = document.getElementById('reprix-splash');
  if (!splash) return;
  if (
    splash.hidden ||
    (splash.style && splash.style.display === 'none') ||
    (splash.dataset && splash.dataset.dismissed === '1')
  ) {
    return;
  }

  if (_hasSeenReprixSplash() || _prefersReducedMotion()) {
    dismissReprixSplash(true);
    return;
  }

  _clearReprixSplashResources(true);
  _markReprixSplashSeen();

  const pctEl = document.getElementById('splash-pct');
  const DURATION_MS = 2200;
  const FAILSAFE_MS = 3500;
  const TICK_MS = 40;
  const startTime = Date.now();
  let tickCount = 0;
  let lastPct = -1;

  const updatePct = (val) => {
    const clamped = Math.max(0, Math.min(100, Math.round(val)));
    if (clamped !== lastPct) {
      lastPct = clamped;
      if (pctEl) pctEl.textContent = `${clamped}%`;
    }
  };
  updatePct(0);

  const stepProgress = () => {
    tickCount += 1;
    const elapsed = Math.max(Date.now() - startTime, tickCount * TICK_MS);
    const ratio = Math.min(1, elapsed / DURATION_MS);
    const eased = 1 - Math.pow(1 - ratio, 2.2);
    updatePct(eased * 100);
    if (ratio >= 1) {
      updatePct(100);
      dismissReprixSplash(false);
      return true;
    }
    return false;
  };

  if (typeof setInterval === 'function') {
    _splashPctUsesInterval = true;
    _splashPctTimer = setInterval(() => {
      stepProgress();
    }, TICK_MS);
  } else if (typeof setTimeout === 'function') {
    _splashPctUsesInterval = false;
    const scheduleTick = () => {
      if (stepProgress()) return;
      _splashPctTimer = setTimeout(scheduleTick, TICK_MS);
    };
    _splashPctTimer = setTimeout(scheduleTick, TICK_MS);
  }

  if (typeof setTimeout === 'function') {
    _splashAutoTimer = setTimeout(() => {
      updatePct(100);
      dismissReprixSplash(false);
    }, DURATION_MS + 40);

    _splashFailsafeTimer = setTimeout(() => {
      updatePct(100);
      dismissReprixSplash(true);
    }, FAILSAFE_MS);
  }

  _splashClickHandler = () => {
    dismissReprixSplash(true);
  };
  if (typeof splash.addEventListener === 'function') {
    splash.addEventListener('click', _splashClickHandler);
    _splashClickEl = splash;
  }

  _splashKeyHandler = (e) => {
    if (e && e.key === 'Escape') {
      dismissReprixSplash(true);
    }
  };
  if (typeof document.addEventListener === 'function') {
    document.addEventListener('keydown', _splashKeyHandler);
  }
}

if (typeof document !== 'undefined' && document.readyState) {
  if (document.readyState === 'loading') {
    if (typeof document.addEventListener === 'function') {
      document.addEventListener('DOMContentLoaded', initReprixSplash, { once: true });
    }
  } else {
    initReprixSplash();
  }
}
