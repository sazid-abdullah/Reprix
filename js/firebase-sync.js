// ══ ACCOUNT & CLOUD SYNC (optional Firebase) ═════════════════
// FitDash stays local-first: with no Firebase config, or while signed out, everything
// lives in localStorage exactly as before ("Local Mode"). When the owner supplies a
// Firebase web config (window.FITDASH_FIREBASE_CONFIG or Settings → Firebase config),
// signed-in users get their data mirrored to Firestore under users/{uid}/fitdash/state.
// The Firebase v10 modular SDK is loaded from the gstatic ESM CDN with dynamic import(),
// so there is still no build step and nothing is downloaded until a config exists.
const FIREBASE_SDK_BASE = 'https://www.gstatic.com/firebasejs/10.12.2/';
const CLOUD_SYNC_KEYS = [
  'fitdash_sessions', 'fitdash_prs', 'fitdash_custom_ex', 'fitdash_calorie_log', 'fitdash_weights',
  'fitdash_bodycomp', 'fitdash_circ', 'fitdash_check', 'fitdash_water', 'fitdash_sleep',
  'fitdash_cardio', 'fitdash_cardio_week', 'fitdash_cardio_log', 'fitdash_profile', 'fitdash_goals',
  'fitdash_saved_ai_plans',
  // Durable training + nutrition setup, so a new device looks the same as the old one.
  'fitdash_routines', 'fitdash_active_routine', 'fitdash_training_category', 'fitdash_level',
  'fitdash_progression_prefs', 'fitdash_overrides', 'fitdash_video_codes', 'fitdash_fav_exercises',
  'fitdash_week_plan', 'fitdash_reminders', 'fitdash_plan', 'fitdash_ai_plan', 'fitdash_custom_dishes',
  'fitdash_saved_recipes', 'fitdash_fav_foods', 'fitdash_nutrition_prefs', 'fitdash_micronutrient_log', 'fitdash_grocery_list',
];
// fitdash_ai_config holds private provider API keys — it must never leave the device.
const CLOUD_NEVER_SYNC = ['fitdash_ai_config', 'fitdash_firebase_config', 'fitdash_sync_meta'];
// How each key is combined when both this device and the cloud changed it.
// Anything not listed: the newer copy wins.
const CLOUD_MERGE_RULES = {
  fitdash_sessions: 'byId', fitdash_custom_ex: 'byId', fitdash_saved_ai_plans: 'byId', fitdash_cardio_log: 'byId',
  fitdash_weights: 'byDate', fitdash_bodycomp: 'byDate', fitdash_circ: 'byDate',
  fitdash_routines: 'byId', fitdash_calorie_log: 'byDateArray', fitdash_micronutrient_log: 'byKey', fitdash_prs: 'maxPR',
};
const CLOUD_PUSH_DELAY_MS = 1500;
const NATIVE_AUTH_BRIDGE_URL = 'https://sazid-abdullah.github.io/Reprix/auth-bridge.html';
const NATIVE_AUTH_CALLBACK_SCHEME = 'com.sazid.reprix';
const NATIVE_AUTH_CALLBACK_HOST = 'auth';
const NATIVE_AUTH_STATE_KEY = 'fitdash_native_auth_state';
const NATIVE_AUTH_STATE_TTL_MS = 10 * 60 * 1000;
const NATIVE_BROWSER_FINISH_GRACE_MS = 1500;
const LOCAL_WIPE_KEEP_KEYS = ['fitdash_firebase_config', 'fitdash_theme'];
const LOCAL_WIPE_IDB_NAMES = [
  'fitdash_ai_chats_v1',
  'fitdash_theme_media',
  'reprix_exercise_db',
  'reprix_nutrition_db',
];
const LOCAL_WIPE_IDB_TIMEOUT_MS = 1000;

let _nativeAuthStateMem = null;
let _nativeReauthPending = null;
let _nativeAuthListenerReady = false;
let _nativeBrowserFinishTimer = null;

const cloud = {
  configured: false, ready: false, sdk: null, auth: null, db: null, user: null,
  status: 'local', statusDetail: '', pushTimer: null, syncing: false, syncAgain: false,
  deleting: false, initPromise: null,
};

function getFirebaseConfig() {
  const fromWindow = window.FITDASH_FIREBASE_CONFIG;
  if(isValidFirebaseConfig(fromWindow)) return fromWindow;
  try {
    const stored = JSON.parse(localStorage.getItem('fitdash_firebase_config') || 'null');
    if(isValidFirebaseConfig(stored)) return stored;
  } catch(_) {}
  return null;
}

function isValidFirebaseConfig(cfg) {
  return !!(cfg && typeof cfg === 'object' && cfg.apiKey && cfg.authDomain && cfg.projectId && cfg.appId);
}

// Accepts strict JSON or the `const firebaseConfig = { apiKey: "..." }` snippet the Firebase console shows.
function parseFirebaseConfigInput(text) {
  const match = String(text || '').match(/\{[\s\S]*\}/);
  if(!match) throw new Error('Paste the firebaseConfig object, e.g. { "apiKey": "...", "projectId": "..." }');
  let body = match[0];
  try { return JSON.parse(body); } catch(_) {}
  body = body
    .replace(/\/\/.*$/gm, '')
    .replace(/([{,]\s*)([A-Za-z_$][\w$]*)\s*:/g, '$1"$2":')
    .replace(/'([^']*)'/g, '"$1"')
    .replace(/,\s*}/g, '}');
  return JSON.parse(body);
}

// ── Sync bookkeeping (device-only) ──────────────────────────
function loadSyncMeta() {
  try {
    const meta = JSON.parse(localStorage.getItem('fitdash_sync_meta') || 'null');
    if(meta && typeof meta === 'object') return { localMod: {}, cloudMod: {}, tomb: {}, ...meta };
  } catch(_) {}
  return { uid: null, lastSyncAt: 0, localMod: {}, cloudMod: {}, tomb: {} };
}
function storeSyncMeta(meta) {
  try { localStorage.setItem('fitdash_sync_meta', JSON.stringify(meta)); } catch(_) {}
}

// Called by save() in state.js after every successful local write.
function fitdashCloudOnSave(key, prevRaw, newRaw) {
  if(!CLOUD_SYNC_KEYS.includes(key)) return;
  const meta = loadSyncMeta();
  meta.localMod[key] = Date.now();
  recordTombstones(meta, key, prevRaw, newRaw);
  storeSyncMeta(meta);
  scheduleCloudPush();
}

function scheduleCloudPush() {
  if(!cloud.user || cloud.deleting) return;
  clearTimeout(cloud.pushTimer);
  cloud.pushTimer = setTimeout(() => { cloud.pushTimer = null; syncWithCloud(); }, CLOUD_PUSH_DELAY_MS);
}

// ── Status pill / account UI ────────────────────────────────
const CLOUD_STATUS_LABELS = {
  synced:  { icon: '☁️', text: 'Synced' },
  syncing: { icon: '🔄', text: 'Syncing...' },
  local:   { icon: '⚡', text: 'Local Mode' },
  offline: { icon: '⚠️', text: 'Offline' },
  error:   { icon: '⚠️', text: 'Sync issue' },
};

function setCloudStatus(status, detail = '') {
  cloud.status = status;
  cloud.statusDetail = detail;
  renderCloudUI();
}

function cloudStatusTitle() {
  if(!cloud.configured) return 'Local Mode: data is stored only on this device. Cloud sync is not set up.';
  if(!cloud.user) return 'Local Mode: sign in to back up and sync your data.';
  const base = { synced: 'All changes are saved to your account.', syncing: 'Saving changes to your account…',
    offline: 'You are offline. Changes stay on this device and sync when you reconnect.',
    error: 'Cloud sync hit a problem. Your data is still safe on this device.' }[cloud.status] || '';
  return cloud.statusDetail ? `${base} ${cloud.statusDetail}` : base;
}

function cloudUserLabel(user) {
  if(!user) return '';
  return user.displayName || user.email || 'Account';
}

function safePhotoUrl(url) {
  if(typeof url !== 'string') return '';
  const trimmed = url.trim();
  if(!trimmed || /[\s\u0000-\u001f\u007f]/.test(trimmed)) return '';
  if(!/^https:\/\/[^/?#]+/i.test(trimmed)) return '';
  return trimmed.replace(/^https:\/\//i, 'https://');
}

function renderCloudUI() {
  const label = CLOUD_STATUS_LABELS[cloud.status] || CLOUD_STATUS_LABELS.local;
  const pill = document.getElementById('sync-pill');
  if(pill) {
    pill.dataset.status = cloud.status;
    pill.title = cloudStatusTitle();
    pill.setAttribute('aria-label', `Cloud sync: ${label.text}`);
    pill.innerHTML = `<span class="sync-ico" aria-hidden="true">${label.icon}</span><span class="sync-text">${label.text}</span>`;
  }
  const accountBtn = document.getElementById('account-btn');
  if(accountBtn) {
    if(cloud.user) {
      const name = cloudUserLabel(cloud.user);
      const initial = escapeHtml(name.trim().charAt(0).toUpperCase() || '👤');
      const photoUrl = safePhotoUrl(cloud.user.photoURL);
      const avatarHtml = photoUrl
        ? `<img class="account-avatar" src="${escapeHtml(photoUrl)}" alt="" referrerpolicy="no-referrer" onerror="this.style.display='none';if(this.nextElementSibling)this.nextElementSibling.style.display='inline-flex'"><span class="account-initial" aria-hidden="true" style="display:none">${initial}</span>`
        : `<span class="account-initial" aria-hidden="true">${initial}</span>`;
      accountBtn.innerHTML = `${avatarHtml}<span class="account-text">${escapeHtml(name.split('@')[0].slice(0, 14))}</span>`;
      accountBtn.title = `Signed in as ${name}`;
      accountBtn.classList.add('signed-in');
    } else {
      accountBtn.innerHTML = '<span aria-hidden="true">👤</span><span class="account-text">Sign In</span>';
      accountBtn.title = 'Sign in or create an account';
      accountBtn.classList.remove('signed-in');
    }
  }
  const drawer = document.getElementById('left-nav-drawer');
  if(drawer) {
    const avatarEl = drawer.querySelector('.drawer-avatar');
    const nameEl = drawer.querySelector('.drawer-user-name');
    const subEl = drawer.querySelector('.drawer-user-sub');
    const badgeEl = document.getElementById('drawer-sync-badge');
    if(cloud.user) {
      const fullName = cloudUserLabel(cloud.user);
      const displayName = cloud.user.displayName || (cloud.user.email ? cloud.user.email.split('@')[0] : fullName);
      const initial = fullName.trim().charAt(0).toUpperCase() || '👤';
      if(avatarEl) avatarEl.textContent = initial;
      if(nameEl) nameEl.textContent = displayName;
      if(subEl) subEl.textContent = cloud.user.email || 'Signed in';
      if(badgeEl) badgeEl.textContent = `${label.icon} ${label.text}`;
    } else {
      if(avatarEl) avatarEl.textContent = '👤';
      if(nameEl) nameEl.textContent = 'Guest Athlete';
      if(subEl) subEl.textContent = 'Tap to Sign In';
      if(badgeEl) badgeEl.textContent = '⚡ Local';
    }
  }
  renderCloudSettingsCard();
  renderAuthModal();
}

function renderCloudSettingsCard() {
  const el = document.getElementById('cloud-account-status');
  if(!el) return;
  const label = CLOUD_STATUS_LABELS[cloud.status] || CLOUD_STATUS_LABELS.local;
  let html;
  if(!cloud.configured) {
    html = `<div class="cloud-status-line"><strong>${label.icon} Local Guest Mode</strong></div>
      <div class="cloud-note">Your data is stored only in this browser. Cloud accounts are available once the app owner adds a Firebase config below.</div>`;
  } else if(!cloud.user) {
    html = `<div class="cloud-status-line"><strong>${label.icon} Local Mode</strong> · not signed in</div>
      <div class="cloud-note">Sign in to back up your workouts, PRs, meals and body data and use them on any device. API keys for the AI Coach always stay on this device.</div>`;
  } else {
    const meta = loadSyncMeta();
    const last = meta.lastSyncAt ? new Date(meta.lastSyncAt).toLocaleString() : 'never';
    html = `<div class="cloud-status-line"><strong>${label.icon} ${label.text}</strong> · ${escapeHtml(cloudUserLabel(cloud.user))}</div>
      <div class="cloud-note">Last synced: ${escapeHtml(last)}${cloud.statusDetail ? ` · ${escapeHtml(cloud.statusDetail)}` : ''}</div>`;
  }
  el.innerHTML = html;
  const show = (id, visible) => { const b = document.getElementById(id); if(b) b.style.display = visible ? '' : 'none'; };
  show('cloud-signin-btn', cloud.configured && !cloud.user);
  show('cloud-sync-btn', !!cloud.user);
  show('cloud-signout-btn', !!cloud.user);
  show('cloud-danger-zone', !!cloud.user);
  const cfgInput = document.getElementById('s-firebase-config');
  if(cfgInput && !cfgInput.dataset.touched) {
    const stored = localStorage.getItem('fitdash_firebase_config');
    if(stored) {
      try { cfgInput.value = JSON.stringify(JSON.parse(stored), null, 2); }
      catch(_) { cfgInput.value = stored; }
    } else {
      cfgInput.value = '';
    }
  }
  const cfgNote = document.getElementById('firebase-config-source');
  if(cfgNote) {
    cfgNote.textContent = isValidFirebaseConfig(window.FITDASH_FIREBASE_CONFIG)
      ? 'Using the config built into this site (window.FITDASH_FIREBASE_CONFIG).'
      : (getFirebaseConfig() ? `Using the saved config for project "${getFirebaseConfig().projectId}".` : 'No Firebase config saved.');
  }
}

// ── Auth modal ──────────────────────────────────────────────
let authModalView = 'signin';

function openAuthModal(view) {
  if(view) authModalView = view;
  else if(!cloud.user && authModalView === 'account') authModalView = 'signin';
  setAuthMessage('');
  renderAuthModal();
  const modal = document.getElementById('auth-modal');
  if(modal) modal.classList.add('open');
}

function closeAuthModal() {
  const modal = document.getElementById('auth-modal');
  if(modal) modal.classList.remove('open');
}

function setAuthView(view) {
  authModalView = view;
  setAuthMessage('');
  renderAuthModal();
}

function setAuthMessage(msg, kind = 'info') {
  const el = document.getElementById('auth-message');
  if(!el) return;
  el.textContent = msg;
  el.dataset.kind = kind;
  el.classList.toggle('error', Boolean(msg) && kind === 'error');
  el.classList.toggle('success', Boolean(msg) && kind === 'success');
  el.style.display = msg ? 'block' : 'none';
}

function renderAuthModal() {
  const modal = document.getElementById('auth-modal');
  if(!modal) return;
  const view = cloud.user ? 'account' : (cloud.configured ? (authModalView === 'account' ? 'signin' : authModalView) : 'unconfigured');
  modal.dataset.view = view;
  const title = document.getElementById('auth-title');
  const titles = { signin: 'Sign in to Reprix', signup: 'Create your account', reset: 'Reset your password', account: 'Your account', unconfigured: 'Cloud sync not set up' };
  if(title) title.textContent = titles[view];
  modal.querySelectorAll('[data-auth-view]').forEach(el => {
    el.style.display = el.dataset.authView.split(' ').includes(view) ? '' : 'none';
  });
  modal.querySelectorAll('.auth-tab').forEach(tab => tab.classList.toggle('active', tab.dataset.tab === view));
  const acct = document.getElementById('auth-account-info');
  if(acct && cloud.user) {
    const label = CLOUD_STATUS_LABELS[cloud.status] || CLOUD_STATUS_LABELS.local;
    const photoUrl = safePhotoUrl(cloud.user.photoURL);
    acct.innerHTML = `${photoUrl ? `<img class="account-avatar" style="width:48px;height:48px;margin:0 auto 8px;display:block" src="${escapeHtml(photoUrl)}" alt="" referrerpolicy="no-referrer" onerror="this.style.display='none'">` : ''}<div style="font-weight:700">${escapeHtml(cloudUserLabel(cloud.user))}</div>
      ${cloud.user.email && cloud.user.displayName ? `<div class="cloud-note">${escapeHtml(cloud.user.email)}</div>` : ''}
      <div class="cloud-note" style="margin-top:6px">${label.icon} ${label.text}</div>`;
  }
}

function authFormValues() {
  return {
    email: (document.getElementById('auth-email').value || '').trim(),
    password: document.getElementById('auth-password').value || '',
  };
}

function friendlyAuthError(err) {
  const code = (err && err.code) || '';
  const map = {
    'auth/invalid-email': 'That email address doesn\'t look right.',
    'auth/missing-email': 'Enter your email address.',
    'auth/missing-password': 'Enter your password.',
    'auth/invalid-credential': 'Email or password is incorrect.',
    'auth/invalid-login-credentials': 'Email or password is incorrect.',
    'auth/wrong-password': 'Email or password is incorrect.',
    'auth/user-not-found': 'No account found with that email.',
    'auth/email-already-in-use': 'An account with this email already exists. Sign in instead.',
    'auth/weak-password': 'Use a password with at least 6 characters.',
    'auth/too-many-requests': 'Too many attempts. Wait a few minutes and try again.',
    'auth/network-request-failed': 'No internet connection. You can keep using Reprix in Local Mode.',
    'auth/popup-closed-by-user': 'Google sign-in was closed before finishing.',
    'auth/cancelled-popup-request': 'Google sign-in was cancelled.',
    'auth/popup-blocked': 'Sign-in popup was blocked by your browser. Allow popups for this site and try again.',
    'auth/account-exists-with-different-credential': 'An account with this email already exists using a different sign-in method. Sign in with that method instead.',
    'auth/credential-already-in-use': 'This sign-in credential is already linked to another account.',
    'auth/user-disabled': 'This account has been disabled. Contact support if you think this is a mistake.',
    'auth/unauthorized-domain': 'This site isn\'t authorized for sign-in yet. Add it under Firebase → Authentication → Settings → Authorized domains.',
    'auth/operation-not-allowed': 'This sign-in method isn\'t enabled in the Firebase project.',
    'auth/requires-recent-login': 'Please sign in again to confirm it\'s you.',
  };
  return map[code] || (err && err.message ? String(err.message).replace(/^Firebase:\s*/, '') : 'Something went wrong.');
}

async function withAuthBusy(fn) {
  const modal = document.getElementById('auth-modal');
  if(modal) {
    modal.classList.add('busy', 'auth-busy');
    modal.querySelectorAll('button, input').forEach(el => { el.disabled = true; });
  }
  try { return await fn(); }
  finally {
    if(modal) {
      modal.classList.remove('busy', 'auth-busy');
      modal.querySelectorAll('button, input').forEach(el => { el.disabled = false; });
    }
  }
}

async function ensureCloudReady() {
  if(!cloud.configured) throw Object.assign(new Error('Cloud sync is not set up yet.'), { code: 'fitdash/not-configured' });
  await cloud.initPromise;
  if(!cloud.ready) {
    await initCloud();
    if(!cloud.ready) throw Object.assign(new Error('Couldn\'t reach the sign-in service. Check your connection.'), { code: 'auth/network-request-failed' });
  }
}

async function authSignInEmail() {
  const { email, password } = authFormValues();
  if(!email || !password) { setAuthMessage('Enter your email and password.', 'error'); return; }
  await withAuthBusy(async () => {
    try {
      await ensureCloudReady();
      await cloud.sdk.auth.signInWithEmailAndPassword(cloud.auth, email, password);
      setAuthMessage('Signed in. Syncing your data…', 'success');
    } catch(err) { setAuthMessage(friendlyAuthError(err), 'error'); }
  });
}

async function authSignUpEmail() {
  const { email, password } = authFormValues();
  if(!email || !password) { setAuthMessage('Enter an email and a password (6+ characters).', 'error'); return; }
  await withAuthBusy(async () => {
    try {
      await ensureCloudReady();
      await cloud.sdk.auth.createUserWithEmailAndPassword(cloud.auth, email, password);
      setAuthMessage('Account created. Uploading your data…', 'success');
    } catch(err) { setAuthMessage(friendlyAuthError(err), 'error'); }
  });
}

async function authResetPassword() {
  const { email } = authFormValues();
  if(!email) { setAuthMessage('Enter the email address of your account.', 'error'); return; }
  await withAuthBusy(async () => {
    try {
      await ensureCloudReady();
      await cloud.sdk.auth.sendPasswordResetEmail(cloud.auth, email);
      setAuthMessage(`If an account exists for ${email}, a reset link is on its way. Check your inbox and spam folder.`, 'success');
    } catch(err) { setAuthMessage(friendlyAuthError(err), 'error'); }
  });
}

function isNativeAppShell() {
  return !!(window.Capacitor && (typeof window.Capacitor.isNativePlatform !== 'function' || window.Capacitor.isNativePlatform()));
}

function _generateNativeAuthNonce() {
  const cryptoObj = (typeof crypto !== 'undefined' && crypto) || (typeof window !== 'undefined' && window.crypto);
  if(cryptoObj && typeof cryptoObj.getRandomValues === 'function' && typeof Uint8Array === 'function') {
    const bytes = new Uint8Array(24);
    cryptoObj.getRandomValues(bytes);
    return Array.from(bytes, b => b.toString(16).padStart(2, '0')).join('');
  }
  const alphabet = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_';
  let out = Date.now().toString(36) + '_';
  while(out.length < 48) {
    out += alphabet[Math.floor(Math.random() * alphabet.length)];
  }
  return out.slice(0, 48);
}

function _clearNativeAuthState() {
  _nativeAuthStateMem = null;
  try { localStorage.removeItem(NATIVE_AUTH_STATE_KEY); } catch(_) {}
  try { sessionStorage.removeItem(NATIVE_AUTH_STATE_KEY); } catch(_) {}
}

function _readNativeAuthState() {
  const stores = [
    typeof localStorage !== 'undefined' ? localStorage : null,
    typeof sessionStorage !== 'undefined' ? sessionStorage : null,
  ];
  for(const store of stores) {
    if(!store) continue;
    try {
      const raw = store.getItem(NATIVE_AUTH_STATE_KEY);
      if(raw) {
        const parsed = JSON.parse(raw);
        if(parsed && typeof parsed === 'object' && !Array.isArray(parsed)) return parsed;
      }
    } catch(_) {}
  }
  return _nativeAuthStateMem;
}

function _createNativeAuthState(mode = 'signin') {
  const cleanMode = mode === 'reauth' ? 'reauth' : 'signin';
  const record = { state: _generateNativeAuthNonce(), mode: cleanMode, createdAt: Date.now() };
  const serialized = JSON.stringify(record);
  _nativeAuthStateMem = record;
  let persisted = false;
  try {
    localStorage.setItem(NATIVE_AUTH_STATE_KEY, serialized);
    persisted = true;
  } catch(_) {}
  if(!persisted) {
    try { sessionStorage.setItem(NATIVE_AUTH_STATE_KEY, serialized); } catch(_) {}
  } else if(typeof sessionStorage !== 'undefined' && typeof localStorage !== 'undefined' && sessionStorage !== localStorage) {
    try { sessionStorage.removeItem(NATIVE_AUTH_STATE_KEY); } catch(_) {}
  }
  return record;
}

function _consumeNativeAuthState(expectedState) {
  const stored = _readNativeAuthState();
  if(!stored || typeof stored.state !== 'string' || !stored.state) return null;
  const age = Date.now() - Number(stored.createdAt || 0);
  if(!Number.isFinite(age) || age < 0 || age > NATIVE_AUTH_STATE_TTL_MS) {
    _clearNativeAuthState();
    return null;
  }
  if(typeof expectedState !== 'string' || !expectedState || expectedState !== stored.state) {
    return null;
  }
  _clearNativeAuthState();
  return stored;
}

function _collectStorageKeys(storage) {
  const keys = new Set();
  if(!storage) return keys;
  try {
    if(typeof storage.length === 'number' && typeof storage.key === 'function') {
      for(let i = 0; i < storage.length; i++) {
        const k = storage.key(i);
        if(typeof k === 'string') keys.add(k);
      }
    }
  } catch(_) {}
  try {
    Object.keys(storage).forEach(k => keys.add(k));
  } catch(_) {}
  return keys;
}

function _deleteIndexedDbSafe(name, timeoutMs = LOCAL_WIPE_IDB_TIMEOUT_MS) {
  return new Promise(resolve => {
    const idb = (typeof indexedDB !== 'undefined' && indexedDB) ||
      (typeof window !== 'undefined' && window && window.indexedDB);
    if(!idb || typeof idb.deleteDatabase !== 'function') {
      resolve(false);
      return;
    }
    let settled = false;
    let timer = null;
    const finish = ok => {
      if(settled) return;
      settled = true;
      if(timer !== null) { clearTimeout(timer); timer = null; }
      resolve(ok);
    };
    timer = setTimeout(() => finish(false), timeoutMs);
    try {
      const req = idb.deleteDatabase(name);
      if(!req || typeof req !== 'object') {
        finish(false);
        return;
      }
      req.onsuccess = () => finish(true);
      req.onerror = () => finish(false);
      req.onblocked = () => {
        if(timer !== null) clearTimeout(timer);
        timer = setTimeout(() => finish(false), Math.min(timeoutMs, 250));
      };
    } catch(_) {
      finish(false);
    }
  });
}

async function _wipeLocalCachesAndHealth({ keepKeys = LOCAL_WIPE_KEEP_KEYS } = {}) {
  const keep = new Set(Array.isArray(keepKeys) ? keepKeys : []);
  _clearNativeAuthState();

  const ls = (typeof localStorage !== 'undefined' && localStorage) || null;
  if(ls) {
    _collectStorageKeys(ls).forEach(k => {
      if(k.startsWith('fitdash_') && !keep.has(k)) {
        try { ls.removeItem(k); } catch(_) {}
      }
    });
    ['fitdash_health_meta', 'fitdash_health_daily', NATIVE_AUTH_STATE_KEY].forEach(k => {
      if(!keep.has(k)) {
        try { ls.removeItem(k); } catch(_) {}
      }
    });
  }

  const ss = (typeof sessionStorage !== 'undefined' && sessionStorage) || null;
  if(ss) {
    _collectStorageKeys(ss).forEach(k => {
      if((k.startsWith('fitdash_') || k === NATIVE_AUTH_STATE_KEY) && !keep.has(k)) {
        try { ss.removeItem(k); } catch(_) {}
      }
    });
    try { ss.removeItem(NATIVE_AUTH_STATE_KEY); } catch(_) {}
  }

  try {
    if(typeof healthDaily !== 'undefined' && healthDaily && typeof healthDaily === 'object') {
      healthDaily = {};
    }
    if(typeof healthMeta !== 'undefined' && healthMeta && typeof healthMeta === 'object') {
      healthMeta = { connected: false, lastSyncAt: null, lastCounts: null, authorized: [] };
    }
  } catch(_) {}

  await Promise.all(LOCAL_WIPE_IDB_NAMES.map(name => _deleteIndexedDbSafe(name)));
}

function _parseNativeAuthCallbackUrl(rawUrl) {
  if(typeof rawUrl !== 'string') return null;
  const trimmed = rawUrl.trim();
  const match = trimmed.match(/^([a-z][a-z0-9+.-]*):\/\/([^/?#]+)(?:\/[^?#]*)?(?:\?([^#]*))?(?:#(.*))?$/i);
  if(!match) return null;
  if(match[1].toLowerCase() !== NATIVE_AUTH_CALLBACK_SCHEME || match[2].toLowerCase() !== NATIVE_AUTH_CALLBACK_HOST) {
    return null;
  }
  const paramStr = match[4] ? match[4] : (match[3] || '');
  const params = new Map();
  if(paramStr) {
    paramStr.split('&').forEach(pair => {
      if(!pair) return;
      const eq = pair.indexOf('=');
      const rawKey = eq >= 0 ? pair.slice(0, eq) : pair;
      const rawVal = eq >= 0 ? pair.slice(eq + 1) : '';
      try {
        params.set(
          decodeURIComponent(rawKey.replace(/\+/g, ' ')),
          decodeURIComponent(rawVal.replace(/\+/g, ' '))
        );
      } catch(_) {}
    });
  }
  return params;
}

function _settleNativeReauth(outcome, value) {
  clearTimeout(_nativeBrowserFinishTimer);
  _nativeBrowserFinishTimer = null;
  const pending = _nativeReauthPending;
  _nativeReauthPending = null;
  if(!pending) return;
  if(outcome === 'resolve') pending.resolve(value);
  else pending.reject(value);
}

async function _openNativeAuthBridge(mode = 'signin') {
  initNativeAuthListener();
  const { state, mode: cleanMode } = _createNativeAuthState(mode);
  const url = `${NATIVE_AUTH_BRIDGE_URL}?state=${encodeURIComponent(state)}&mode=${encodeURIComponent(cleanMode)}`;
  const browserPlugin = window.Capacitor && window.Capacitor.Plugins && window.Capacitor.Plugins.Browser;
  if(browserPlugin && typeof browserPlugin.open === 'function') {
    await browserPlugin.open({ url });
  } else if(typeof window.open === 'function') {
    window.open(url, '_blank');
  }
  return { state, url };
}

async function handleNativeAuthCallbackUrl(rawUrl) {
  const params = _parseNativeAuthCallbackUrl(rawUrl);
  if(!params) return false;
  const consumed = _consumeNativeAuthState(params.get('state'));
  if(!consumed) return false;

  clearTimeout(_nativeBrowserFinishTimer);
  _nativeBrowserFinishTimer = null;

  const browserPlugin = window.Capacitor && window.Capacitor.Plugins && window.Capacitor.Plugins.Browser;
  if(browserPlugin && typeof browserPlugin.close === 'function') {
    Promise.resolve(browserPlugin.close()).catch(() => {});
  }

  const mode = consumed.mode || (params.get('mode') === 'reauth' ? 'reauth' : 'signin');
  const errParam = (params.get('error') || '').trim();
  if(errParam) {
    const isCancelled = errParam === 'cancelled';
    const msg = isCancelled
      ? 'Google sign-in was cancelled.'
      : friendlyAuthError({ code: errParam, message: errParam });
    const errObj = Object.assign(
      new Error(msg),
      { code: isCancelled ? 'auth/popup-closed-by-user' : errParam }
    );
    if(mode === 'reauth' && _nativeReauthPending) {
      _settleNativeReauth('reject', errObj);
    } else {
      openAuthModal('signin');
      setAuthMessage(msg, 'error');
    }
    return true;
  }

  const idToken = (params.get('id_token') || '').trim();
  const accessToken = (params.get('access_token') || '').trim();
  if(!idToken && !accessToken) {
    const missingErr = Object.assign(
      new Error('Google sign-in did not return a credential. Please try again.'),
      { code: 'auth/invalid-credential' }
    );
    if(mode === 'reauth' && _nativeReauthPending) {
      _settleNativeReauth('reject', missingErr);
    } else {
      openAuthModal('signin');
      setAuthMessage(missingErr.message, 'error');
    }
    return true;
  }

  if(mode === 'reauth') {
    if(_nativeReauthPending) {
      _settleNativeReauth('resolve', { idToken, accessToken });
      return true;
    }
    try {
      await ensureCloudReady();
      if(cloud.user) {
        const cred = cloud.sdk.auth.GoogleAuthProvider.credential(idToken || null, accessToken || null);
        await cloud.sdk.auth.reauthenticateWithCredential(cloud.user, cred);
      }
    } catch(err) {
      openAuthModal('signin');
      setAuthMessage(friendlyAuthError(err), 'error');
    }
    return true;
  }

  try {
    await ensureCloudReady();
    const cred = cloud.sdk.auth.GoogleAuthProvider.credential(idToken || null, accessToken || null);
    await cloud.sdk.auth.signInWithCredential(cloud.auth, cred);
    setAuthMessage('Signed in. Syncing your data…', 'success');
  } catch(err) {
    openAuthModal('signin');
    setAuthMessage(friendlyAuthError(err), 'error');
  }
  return true;
}

function initNativeAuthListener() {
  if(_nativeAuthListenerReady || !isNativeAppShell()) return;
  const plugins = window.Capacitor && window.Capacitor.Plugins;
  const appPlugin = plugins && plugins.App;
  const browserPlugin = plugins && plugins.Browser;
  if(!appPlugin && !browserPlugin) return;
  _nativeAuthListenerReady = true;
  if(appPlugin && typeof appPlugin.addListener === 'function') {
    Promise.resolve(appPlugin.addListener('appUrlOpen', event => {
      if(event && event.url) handleNativeAuthCallbackUrl(event.url);
    })).catch(() => {});
  }
  if(appPlugin && typeof appPlugin.getLaunchUrl === 'function') {
    Promise.resolve(appPlugin.getLaunchUrl()).then(res => {
      if(res && res.url) handleNativeAuthCallbackUrl(res.url);
    }).catch(() => {});
  }
  if(browserPlugin && typeof browserPlugin.addListener === 'function') {
    Promise.resolve(browserPlugin.addListener('browserFinished', () => {
      if(!_nativeReauthPending) return;
      clearTimeout(_nativeBrowserFinishTimer);
      _nativeBrowserFinishTimer = setTimeout(() => {
        _nativeBrowserFinishTimer = null;
        if(_nativeReauthPending) {
          _settleNativeReauth('reject', Object.assign(
            new Error('Google verification was closed before finishing.'),
            { code: 'auth/popup-closed-by-user' }
          ));
        }
      }, NATIVE_BROWSER_FINISH_GRACE_MS);
    })).catch(() => {});
  }
}

async function authSignInGoogle() {
  await withAuthBusy(async () => {
    try {
      await ensureCloudReady();
      if(isNativeAppShell()) {
        await _openNativeAuthBridge('signin');
        setAuthMessage('Finish Google sign-in in the browser, then tap Return to Reprix.', 'info');
        return;
      }
      const { GoogleAuthProvider, signInWithPopup, signInWithRedirect } = cloud.sdk.auth;
      const provider = new GoogleAuthProvider();
      provider.setCustomParameters({ prompt: 'select_account' });
      try {
        await signInWithPopup(cloud.auth, provider);
        setAuthMessage('Signed in. Syncing your data…', 'success');
      } catch(err) {
        if(['auth/popup-blocked', 'auth/operation-not-supported-in-this-environment', 'auth/web-storage-unsupported'].includes(err && err.code)) {
          await signInWithRedirect(cloud.auth, provider);
          return;
        }
        throw err;
      }
    } catch(err) { setAuthMessage(friendlyAuthError(err), 'error'); }
  });
}

function continueAsGuest() {
  closeAuthModal();
  setCloudStatus(cloud.user ? cloud.status : 'local');
}

async function cloudSignOut() {
  if(!cloud.user) return;
  if(!confirm('Sign out of Reprix? Your data stays safe in your account.')) return;
  const wipe = confirm('Also remove your synced data from this device?\n\nOK = remove it from this device (recommended on shared phones).\nCancel = keep a local copy here.');
  clearTimeout(cloud.pushTimer); cloud.pushTimer = null;
  const synced = await syncWithCloud();
  let keepCopy = !wipe;
  if(wipe && !synced && hasUnsyncedChanges()) {
    alert('Some changes on this device have not reached your account yet (you may be offline), so Reprix will keep them on this device. Sign in again when you are online to upload them.');
    keepCopy = true;
  }
  try { await cloud.sdk.auth.signOut(cloud.auth); } catch(err) { alert(friendlyAuthError(err)); return; }
  authModalView = 'signin';
  renderAuthModal();
  if(!keepCopy) {
    await _wipeLocalCachesAndHealth();
    const loc = (typeof location !== 'undefined' && location) || (typeof window !== 'undefined' && window.location);
    if(loc && typeof loc.reload === 'function') loc.reload();
    return;
  }
  _clearNativeAuthState();
  const meta = loadSyncMeta();
  meta.uid = null; meta.lastSyncAt = 0; meta.cloudMod = {};
  if(synced) meta.tomb = {};
  storeSyncMeta(meta);
}

async function cloudSyncNow() {
  if(!cloud.user) { openAuthModal(); return; }
  await syncWithCloud({ reloadIfChanged: true });
}

// ── Firestore layout ────────────────────────────────────────
// users/{uid}/fitdash/state                 → index { schema: 2, modified: {key: ts}, chunks: {key: n}, updatedAt }
// users/{uid}/fitdash/state/keys/{key}__{i} → { v: slice i of the raw localStorage JSON for key }
// Each key lives in its own documents (split into chunks when large), so long histories never hit
// Firestore's 1 MiB document limit. Schema 1 (all values inline in state.data) is still read and is
// migrated on the next sync.
const CLOUD_CHUNK_CHARS = 200000; // ≤ 800 KB even if every character needs 4 UTF-8 bytes

function cloudStateDoc(uid) {
  return cloud.sdk.firestore.doc(cloud.db, 'users', uid, 'fitdash', 'state');
}
function cloudChunkDoc(uid, key, i) {
  return cloud.sdk.firestore.doc(cloud.db, 'users', uid, 'fitdash', 'state', 'keys', `${key}__${i}`);
}

function splitChunks(raw) {
  const out = [];
  let i = 0;
  while(i < raw.length) {
    let end = Math.min(i + CLOUD_CHUNK_CHARS, raw.length);
    // Never split a surrogate pair (emoji) across two documents.
    if(end < raw.length && /[\uD800-\uDBFF]/.test(raw[end - 1])) end--;
    out.push(raw.slice(i, end));
    i = end;
  }
  return out.length ? out : [''];
}

async function readCloudKey(get, uid, index, key) {
  if(index.data) return index.data[key];
  const n = (index.chunks || {})[key] || 0;
  if(!n) return undefined;
  const snaps = await Promise.all(Array.from({ length: n }, (_, i) => get(cloudChunkDoc(uid, key, i))));
  if(snaps.some(sn => !sn.exists())) throw Object.assign(new Error('Cloud data is incomplete; try again.'), { code: 'fitdash/partial' });
  return snaps.map(sn => (sn.data() || {}).v || '').join('');
}

function hasUnsyncedChanges() {
  const meta = loadSyncMeta();
  const uid = cloud.user && cloud.user.uid;
  return CLOUD_SYNC_KEYS.some(k => localStorage.getItem(k) !== null &&
    (meta.uid !== uid || (meta.localMod[k] || 0) > (meta.lastSyncAt || 0)));
}

// One round trip: pull what other devices changed, merge it with this device's edits, upload the result.
// It runs in a Firestore transaction, so two devices syncing at once can't overwrite each other (Firestore
// retries the callback with fresh data if the index changed underneath it). Resolves true on success.
async function syncWithCloud({ reloadIfChanged = false } = {}) {
  const user = cloud.user;
  if(!user || cloud.deleting) return false;
  if(cloud.syncing) { cloud.syncAgain = true; return false; }
  if(navigator.onLine === false) { setCloudStatus('offline'); return false; }
  cloud.syncing = true;
  setCloudStatus('syncing');
  const startedAt = Date.now();
  let ok = false;
  try {
    const result = await cloud.sdk.firestore.runTransaction(cloud.db, async tx => {
      const meta = loadSyncMeta();
      const snap = await tx.get(cloudStateDoc(user.uid));
      const index = snap.exists() ? (snap.data() || {}) : {};
      const legacy = !!index.data;
      const remoteMod = index.modified || {};
      const remoteChunks = legacy ? {} : { ...(index.chunks || {}) };
      const firstSyncOnDevice = meta.uid !== user.uid;
      const tombstones = mergeTombstones(index.tombstones, meta.tomb);
      const plan = await Promise.all(CLOUD_SYNC_KEYS.map(async key => {
        const localRaw = localStorage.getItem(key);
        const inCloud = legacy ? index.data[key] !== undefined : !!remoteChunks[key];
        const remoteChanged = inCloud && (firstSyncOnDevice || remoteMod[key] !== meta.cloudMod[key]);
        const localDirty = localRaw !== null && (firstSyncOnDevice || (meta.localMod[key] || 0) > (meta.lastSyncAt || 0));
        const cloudRaw = (remoteChanged || legacy) ? await readCloudKey(ref => tx.get(ref), user.uid, index, key) : undefined;
        const merged = remoteChanged
          ? mergeSyncKey(key, localRaw, cloudRaw, { meta, cloudModified: remoteMod, firstSyncOnDevice, localDirty, tomb: tombstones[key] })
          : localRaw;
        const hasValue = merged !== null && merged !== undefined;
        const upload = hasValue && (legacy || !inCloud || (remoteChanged ? merged !== cloudRaw : localDirty));
        return { key, localRaw, merged, upload, remoteChanged };
      }));
      const modified = { ...remoteMod };
      const chunks = { ...remoteChunks };
      plan.forEach(item => {
        if(!item.upload) return;
        const parts = splitChunks(item.merged);
        parts.forEach((v, i) => tx.set(cloudChunkDoc(user.uid, item.key, i), { v }));
        for(let i = parts.length; i < (remoteChunks[item.key] || 0); i++) tx.delete(cloudChunkDoc(user.uid, item.key, i));
        chunks[item.key] = parts.length;
        modified[item.key] = startedAt;
      });
      if(legacy || plan.some(item => item.upload) || tombstonesAdded(tombstones, index.tombstones)) {
        tx.set(cloudStateDoc(user.uid), { schema: 2, modified, chunks, tombstones, updatedAt: startedAt });
      }
      return { plan, modified, tombstones };
    });
    const cloudMod = { ...result.modified };
    let changed = false;
    result.plan.forEach(item => {
      if(!item.remoteChanged || item.merged === null || item.merged === undefined || item.merged === item.localRaw) return;
      if(localStorage.getItem(item.key) === item.localRaw) {
        localStorage.setItem(item.key, item.merged);
        changed = true;
      } else {
        // Edited again while syncing: keep that edit and merge this key again next time.
        delete cloudMod[item.key];
      }
    });
    const after = loadSyncMeta();
    after.uid = user.uid;
    after.lastSyncAt = startedAt;
    after.cloudMod = cloudMod;
    after.tomb = mergeTombstones(result.tombstones, after.tomb);
    storeSyncMeta(after);
    setCloudStatus('synced');
    ok = true;
    if(changed) refreshAfterCloudMerge(reloadIfChanged);
  } catch(err) {
    setCloudStatus(navigator.onLine === false || err.code === 'unavailable' ? 'offline' : 'error', friendlyAuthError(err));
  } finally {
    cloud.syncing = false;
    if(cloud.syncAgain) { cloud.syncAgain = false; scheduleCloudPush(); }
  }
  return ok;
}

// Per-entry deletion markers for list keys, synced in the index as tombstones: { key: { entryKey: ts } }.
// ts > 0 = deleted at ts, ts < 0 = re-added at |ts|. Without them, merging two copies of a list would
// bring back entries that one device deleted.
const CLOUD_TOMBSTONE_LIMIT = 500;

function entryKey(rule, item) {
  if(rule === 'byDate') return 'd:' + (item && item.date);
  return item && item.id !== undefined ? 'id:' + item.id : 'v:' + JSON.stringify(item);
}

function pruneTombstones(tomb) {
  return Object.fromEntries(Object.entries(tomb)
    .sort((a, b) => Math.abs(b[1]) - Math.abs(a[1]))
    .slice(0, CLOUD_TOMBSTONE_LIMIT));
}

function recordTombstones(meta, key, prevRaw, newRaw) {
  const rule = CLOUD_MERGE_RULES[key];
  if(rule !== 'byId' && rule !== 'byDate') return;
  const prev = parseRaw(prevRaw), next = parseRaw(newRaw);
  if(!Array.isArray(next)) return;
  const now = Date.now();
  const nextKeys = new Set(next.map(item => entryKey(rule, item)));
  const tomb = { ...((meta.tomb || {})[key] || {}) };
  (Array.isArray(prev) ? prev : []).forEach(item => {
    const k = entryKey(rule, item);
    if(!nextKeys.has(k)) tomb[k] = now;
  });
  nextKeys.forEach(k => { if(tomb[k] > 0) tomb[k] = -now; });
  meta.tomb = { ...(meta.tomb || {}), [key]: pruneTombstones(tomb) };
}

function mergeTombstones(a = {}, b = {}) {
  const out = {};
  new Set([...Object.keys(a), ...Object.keys(b)]).forEach(key => {
    const merged = { ...(a[key] || {}) };
    Object.entries(b[key] || {}).forEach(([k, ts]) => {
      if(!(k in merged) || Math.abs(ts) > Math.abs(merged[k])) merged[k] = ts;
    });
    out[key] = pruneTombstones(merged);
  });
  return out;
}

function tombstonesAdded(merged, base = {}) {
  return Object.keys(merged).some(key => Object.entries(merged[key]).some(([k, ts]) => (base[key] || {})[k] !== ts));
}

function parseRaw(raw) {
  try { return JSON.parse(raw); } catch(_) { return undefined; }
}

function isEmptyValue(v) {
  if(v === undefined || v === null || v === '' || v === 0) return true;
  if(Array.isArray(v)) return v.length === 0;
  if(typeof v === 'object') return Object.keys(v).length === 0;
  return false;
}

// Union of both lists minus deleted entries. Same-key entries: local wins, unless preferRemote (a device's
// first sign-in, where local entries are often just generated defaults such as the starter routines).
function unionEntries(rule, local, remote, { tomb = {}, preferRemote = false } = {}) {
  const out = new Map();
  (preferRemote ? [local, remote] : [remote, local]).forEach(list => list.forEach(item => out.set(entryKey(rule, item), item)));
  return [...out.entries()].filter(([k]) => !(tomb[k] > 0)).map(([, item]) => item);
}

function mergeById(local, remote, opts) {
  const merged = unionEntries('byId', local, remote, opts);
  if(merged.every(x => x && x.date)) merged.sort((a, b) => String(a.date).localeCompare(String(b.date)) || ((a.id || 0) - (b.id || 0)));
  return merged;
}

function mergeByDate(local, remote, opts) {
  return unionEntries('byDate', local, remote, opts).sort((a, b) => String(a && a.date).localeCompare(String(b && b.date)));
}

function mergePRs(local, remote) {
  const out = { ...remote };
  Object.entries(local).forEach(([ex, pr]) => {
    const other = out[ex];
    if(!other || (Number(pr && pr.weight) || 0) >= (Number(other.weight) || 0)) out[ex] = pr;
  });
  return out;
}

function mergeByDateArray(local, remote) {
  const out = {};
  const dates = new Set([...Object.keys(remote || {}), ...Object.keys(local || {})]);
  const sig = e => `${(e && e.time) || ''}|${(e && e.name) || ''}|${(e && e.calories) || 0}|${(e && e.grams) || 0}|${(e && e.source) || ''}`;
  dates.forEach(date => {
    const rList = Array.isArray(remote && remote[date]) ? remote[date] : [];
    const lList = Array.isArray(local && local[date]) ? local[date] : [];
    const seen = new Set();
    const merged = [];
    [...rList, ...lList].forEach(entry => {
      if(!entry || typeof entry !== 'object') return;
      const k = sig(entry);
      if(seen.has(k)) return;
      seen.add(k);
      merged.push(entry);
    });
    if(merged.length) out[date] = merged;
  });
  return out;
}

// Combine one key that another device changed. Returns the raw string to keep (and upload).
function mergeSyncKey(key, localRaw, cloudRaw, ctx) {
  if(cloudRaw === undefined || cloudRaw === null) return localRaw;
  if(localRaw === null || localRaw === cloudRaw) return cloudRaw;
  const local = parseRaw(localRaw), remote = parseRaw(cloudRaw);
  if(remote === undefined) return localRaw;
  if(local === undefined) return cloudRaw;
  // Nothing changed here since the last sync: take the cloud copy (this also carries deletions across devices).
  if(!ctx.localDirty) return cloudRaw;
  // A device signing in for the first time with nothing of its own takes the account copy.
  if(ctx.firstSyncOnDevice && isEmptyValue(local)) return cloudRaw;
  const localNewer = (ctx.meta.localMod[key] || 0) >= (ctx.cloudModified[key] || 0);
  // One side was deliberately cleared (e.g. Clear History): the newer action wins instead of resurrecting data.
  if(isEmptyValue(local) || isEmptyValue(remote)) return localNewer ? localRaw : cloudRaw;
  const rule = CLOUD_MERGE_RULES[key];
  const listOpts = { tomb: ctx.tomb || {}, preferRemote: ctx.firstSyncOnDevice };
  if(rule === 'byId' && Array.isArray(local) && Array.isArray(remote)) return JSON.stringify(mergeById(local, remote, listOpts));
  if(rule === 'byDate' && Array.isArray(local) && Array.isArray(remote)) return JSON.stringify(mergeByDate(local, remote, listOpts));
  if(rule === 'byDateArray' && local && remote && typeof local === 'object' && typeof remote === 'object' && !Array.isArray(local) && !Array.isArray(remote)) return JSON.stringify(mergeByDateArray(local, remote));
  if(rule === 'byKey' && typeof local === 'object' && typeof remote === 'object' && !Array.isArray(local)) return JSON.stringify({ ...remote, ...local });
  if(rule === 'maxPR' && typeof local === 'object' && typeof remote === 'object') return JSON.stringify(mergePRs(local, remote));
  // Settings-like keys: on a device's first sign-in the account copy wins; afterwards the newer edit wins.
  if(ctx.firstSyncOnDevice) return cloudRaw;
  return localNewer ? localRaw : cloudRaw;
}

function workoutInProgress() {
  try { return typeof wo !== 'undefined' && !!wo.active; } catch(_) { return false; }
}

// In-memory state lives in globals across many scripts, so the simplest correct refresh is a reload.
function refreshAfterCloudMerge(reloadIfChanged) {
  const recent = Number(sessionStorage.getItem('fitdash_sync_reload_at') || 0);
  if(reloadIfChanged && !workoutInProgress() && Date.now() - recent > 15000) {
    sessionStorage.setItem('fitdash_sync_reload_at', String(Date.now()));
    location.reload();
    return;
  }
  if(typeof showUndoToast === 'function') {
    showUndoToast('☁️ Synced data from your account', () => location.reload());
    const undoBtn = document.getElementById('undo-btn');
    if(undoBtn) undoBtn.textContent = 'Reload';
    setTimeout(() => { if(undoBtn) undoBtn.textContent = 'Undo'; }, 5200);
  }
}

// ── Account deletion (Google Play requirement) ──────────────
async function reauthenticateForDeletion(user) {
  const a = cloud.sdk.auth;
  const providers = (user.providerData || []).map(p => p.providerId);
  if(providers.includes('google.com')) {
    if(isNativeAppShell()) {
      const tokens = await new Promise((resolve, reject) => {
        if(_nativeReauthPending) {
          _settleNativeReauth('reject', Object.assign(new Error('Google verification was restarted.'), { code: 'fitdash/cancelled' }));
        }
        _nativeReauthPending = { resolve, reject };
        _openNativeAuthBridge('reauth').catch(err => {
          _settleNativeReauth('reject', err);
        });
      });
      const cred = a.GoogleAuthProvider.credential(tokens.idToken || null, tokens.accessToken || null);
      await a.reauthenticateWithCredential(user, cred);
      return 'done';
    }
    const provider = new a.GoogleAuthProvider();
    provider.setCustomParameters({ prompt: 'select_account' });
    try {
      await a.reauthenticateWithPopup(user, provider);
      return 'done';
    } catch(err) {
      if(['auth/popup-blocked', 'auth/operation-not-supported-in-this-environment', 'auth/web-storage-unsupported'].includes(err && err.code)) {
        await a.reauthenticateWithRedirect(user, provider);
        return 'redirect';
      }
      throw err;
    }
  }
  const password = prompt(`For security, enter the password for ${user.email} to delete your account:`);
  if(!password) throw Object.assign(new Error('Account deletion was cancelled.'), { code: 'fitdash/cancelled' });
  await a.reauthenticateWithCredential(user, a.EmailAuthProvider.credential(user.email, password));
  return 'done';
}

async function deleteCloudData(uid) {
  const fs = cloud.sdk.firestore;
  const snap = await fs.getDoc(cloudStateDoc(uid));
  const chunks = snap.exists() ? ((snap.data() || {}).chunks || {}) : {};
  const refs = [];
  Object.entries(chunks).forEach(([key, n]) => { for(let i = 0; i < n; i++) refs.push(cloudChunkDoc(uid, key, i)); });
  await Promise.all(refs.map(ref => fs.deleteDoc(ref)));
  await fs.deleteDoc(cloudStateDoc(uid));
}

async function cloudDeleteAccount() {
  const user = cloud.user;
  if(!user) { alert('Sign in first to delete your account.'); return; }
  if(!confirm(`Permanently delete your Reprix account (${cloudUserLabel(user)})?\n\nThis deletes your cloud data, your sign-in account, and all Reprix data on this device. This cannot be undone.`)) return;
  const typed = prompt('Type DELETE to confirm account deletion.');
  if((typed || '').trim().toUpperCase() !== 'DELETE') { alert('Account deletion cancelled.'); return; }
  const btn = document.getElementById('cloud-delete-btn');
  if(btn) { btn.disabled = true; btn.textContent = 'Deleting…'; }
  cloud.deleting = true;
  clearTimeout(cloud.pushTimer);
  let cloudDocDeleted = false;
  try {
    const lastSignInMs = Date.parse((user.metadata && user.metadata.lastSignInTime) || '');
    if(!Number.isFinite(lastSignInMs) || (Date.now() - lastSignInMs > 4 * 60 * 1000)) {
      const reauth = await reauthenticateForDeletion(user);
      if(reauth === 'redirect') {
        cloud.deleting = false;
        if(btn) { btn.disabled = false; btn.textContent = '🗑️ Delete Account & All Cloud/Local Data'; }
        return;
      }
    }
    await deleteCloudData(user.uid);
    cloudDocDeleted = true;
    try {
      await cloud.sdk.auth.deleteUser(user);
    } catch(err) {
      if(err.code !== 'auth/requires-recent-login') throw err;
      const reauth = await reauthenticateForDeletion(user);
      if(reauth === 'redirect') return;
      await cloud.sdk.auth.deleteUser(user);
    }
    await _wipeLocalCachesAndHealth();
    alert('Your Reprix account and all of its data have been deleted.');
    const loc = (typeof location !== 'undefined' && location) || (typeof window !== 'undefined' && window.location);
    if(loc && typeof loc.reload === 'function') loc.reload();
  } catch(err) {
    // Keep pushes paused so a half-finished deletion can't re-upload data before the user retries.
    const msg = cloudDocDeleted
      ? `Your cloud data was deleted, but the sign-in account could not be removed: ${friendlyAuthError(err)} Reload, sign in again, and press Delete once more.`
      : `Account deletion failed: ${friendlyAuthError(err)}`;
    alert(msg);
    if(btn) { btn.disabled = false; btn.textContent = '🗑️ Delete Account & All Cloud/Local Data'; }
    if(!cloudDocDeleted) cloud.deleting = false;
  }
}

// ── Settings: Firebase config (owner / self-hosting) ────────
function saveFirebaseConfigFromSettings() {
  const input = document.getElementById('s-firebase-config');
  const status = document.getElementById('firebase-config-status');
  try {
    const cfg = parseFirebaseConfigInput(input.value);
    if(!isValidFirebaseConfig(cfg)) throw new Error('The config needs apiKey, authDomain, projectId and appId.');
    localStorage.setItem('fitdash_firebase_config', JSON.stringify(cfg));
    status.textContent = 'Saved. Reloading to connect…';
    status.style.color = 'var(--green)';
    setTimeout(() => location.reload(), 600);
  } catch(err) {
    status.textContent = err.message;
    status.style.color = 'var(--red)';
  }
}

function clearFirebaseConfigFromSettings() {
  if(!confirm('Remove the saved Firebase config? Reprix will go back to Local Guest Mode on this device. Your local data is kept.')) return;
  localStorage.removeItem('fitdash_firebase_config');
  location.reload();
}

// ── Boot ────────────────────────────────────────────────────
async function loadFirebaseSdk() {
  const [app, auth, firestore] = await Promise.all([
    import(FIREBASE_SDK_BASE + 'firebase-app.js'),
    import(FIREBASE_SDK_BASE + 'firebase-auth.js'),
    import(FIREBASE_SDK_BASE + 'firebase-firestore.js'),
  ]);
  return { app, auth, firestore };
}

function initCloud() {
  const config = getFirebaseConfig();
  cloud.configured = !!config;
  if(!config) { setCloudStatus('local'); return Promise.resolve(); }
  if(cloud.ready) return Promise.resolve();
  if(cloud.initPromise) return cloud.initPromise;
  let failed = false;
  const promise = (async () => {
    try {
      cloud.sdk = cloud.sdk || await loadFirebaseSdk();
      const { app, auth, firestore } = cloud.sdk;
      const fbApp = app.getApps().length ? app.getApp() : app.initializeApp(config);
      cloud.auth = auth.getAuth(fbApp);
      cloud.db = firestore.getFirestore(fbApp);
      cloud.ready = true;
      auth.getRedirectResult(cloud.auth).catch(err => {
        if(err && err.code && err.code !== 'auth/no-auth-event') { openAuthModal('signin'); setAuthMessage(friendlyAuthError(err), 'error'); }
      });
      auth.onAuthStateChanged(cloud.auth, user => {
        cloud.user = user || null;
        if(user) {
          const modal = document.getElementById('auth-modal');
          if(modal && modal.classList.contains('open') && authModalView !== 'account') closeAuthModal();
          syncWithCloud({ reloadIfChanged: true });
        } else {
          setCloudStatus('local');
        }
      });
    } catch(err) {
      failed = true;
      cloud.ready = false;
      cloud.initPromise = null;
      setCloudStatus(navigator.onLine === false ? 'offline' : 'error', 'Could not load the sign-in service.');
    }
  })();
  cloud.initPromise = failed ? null : promise;
  return promise;
}

window.addEventListener('online', () => {
  if(!cloud.configured) return;
  if(!cloud.ready) { initCloud(); return; }
  if(cloud.user) syncWithCloud();
});
window.addEventListener('offline', () => { if(cloud.user) setCloudStatus('offline'); });
document.addEventListener('visibilitychange', () => {
  // Flush pending edits when the app is backgrounded (phones often kill hidden tabs).
  if(document.visibilityState === 'hidden' && cloud.user && cloud.pushTimer) { clearTimeout(cloud.pushTimer); cloud.pushTimer = null; syncWithCloud(); }
});

const authModalEl = document.getElementById('auth-modal');
if(authModalEl) {
  authModalEl.addEventListener('click', e => {
    if(e.target === authModalEl) closeAuthModal();
  });
}
const firebaseConfigEl = document.getElementById('s-firebase-config');
if(firebaseConfigEl) {
  firebaseConfigEl.addEventListener('input', e => { e.target.dataset.touched = '1'; });
}

renderCloudUI();
initCloud();
if(isNativeAppShell()) initNativeAuthListener();
