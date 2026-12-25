import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { readdirSync, readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';
import {
  AUTH_DEEP_LINK_HOST,
  AUTH_DEEP_LINK_SCHEME,
  patchManifestXml,
  patchVariablesGradle,
  patchStringsXml,
} from '../scripts/patch-android-health.mjs';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');

function makeElementStub(id = '') {
  return {
    id,
    value: '',
    textContent: '',
    innerHTML: '',
    hidden: false,
    disabled: false,
    style: {},
    dataset: {},
    title: '',
    classList: {
      add() {},
      remove() {},
      toggle() { return false; },
      contains() { return false; },
    },
    setAttribute() {},
    getAttribute() { return null; },
    addEventListener() {},
    removeEventListener() {},
    appendChild() {},
    querySelector() { return null; },
    querySelectorAll() { return []; },
    scrollIntoView() {},
    focus() {},
    closest() { return null; },
  };
}

function createFitDashSandbox(extraGlobals = {}) {
  const storageMap = new Map();
  const localStorage = {
    get length() { return storageMap.size; },
    key(i) { return [...storageMap.keys()][i] ?? null; },
    getItem(k) { return storageMap.has(k) ? storageMap.get(k) : null; },
    setItem(k, v) { storageMap.set(String(k), String(v)); },
    removeItem(k) { storageMap.delete(String(k)); },
    clear() { storageMap.clear(); },
  };

  const docEl = {
    dataset: { theme: 'dark' },
    style: {},
  };

  const document = {
    documentElement: docEl,
    visibilityState: 'visible',
    body: makeElementStub('body'),
    getElementById(id) { return makeElementStub(id); },
    querySelector() { return makeElementStub(); },
    querySelectorAll() { return []; },
    createElement(tag) { return makeElementStub(tag); },
    createDocumentFragment() {
      return {
        children: [],
        appendChild(el) { this.children.push(el); },
      };
    },
    addEventListener() {},
  };

  const window = {
    addEventListener() {},
    location: { reload() {} },
    FITDASH_FIREBASE_CONFIG: null,
    Capacitor: null,
    devicePixelRatio: 1,
  };

  const navigator = {
    onLine: true,
    vibrate() {},
  };

  const sandbox = {
    console,
    Math,
    Date,
    JSON,
    Number,
    String,
    Boolean,
    Array,
    Object,
    Set,
    Map,
    RegExp,
    Error,
    Promise,
    parseInt,
    parseFloat,
    isNaN,
    isFinite,
    encodeURIComponent,
    decodeURIComponent,
    setTimeout,
    clearTimeout,
    localStorage,
    sessionStorage: localStorage,
    document,
    window,
    navigator,
    alert() {},
    confirm() { return true; },
    prompt() { return null; },
    ...extraGlobals,
  };
  sandbox.window.localStorage = localStorage;
  sandbox.window.document = document;
  sandbox.globalThis = sandbox;
  return vm.createContext(sandbox);
}

function loadScripts(ctx, relPaths) {
  for (const rel of relPaths) {
    const code = readFileSync(join(ROOT, rel), 'utf8');
    vm.runInContext(code, ctx, { filename: rel });
  }
  return ctx;
}

describe('Static & Syntax Guardrails', () => {
  it('passes node --check on every js/*.js file and service-worker.js', () => {
    const jsFiles = [
      ...readdirSync(join(ROOT, 'js')).filter(f => f.endsWith('.js')).map(f => join('js', f)),
      'service-worker.js',
    ];
    assert.ok(jsFiles.length > 0, 'Expected JS files to check');
    for (const rel of jsFiles) {
      execFileSync(process.execPath, ['--check', join(ROOT, rel)], { stdio: 'pipe' });
    }
  });

  it('contains zero backdrop-filter rules in css/style.css, js/workout.js, js/theme-engine.js, and js/health-sync.js', () => {
    const css = readFileSync(join(ROOT, 'css/style.css'), 'utf8');
    const workout = readFileSync(join(ROOT, 'js/workout.js'), 'utf8');
    const themeEngine = readFileSync(join(ROOT, 'js/theme-engine.js'), 'utf8');
    const healthSync = readFileSync(join(ROOT, 'js/health-sync.js'), 'utf8');
    assert.equal(/backdrop-filter/i.test(css), false, 'css/style.css must not use backdrop-filter');
    assert.equal(/backdrop-filter/i.test(workout), false, 'js/workout.js must not use backdrop-filter');
    assert.equal(/backdrop-filter/i.test(themeEngine), false, 'js/theme-engine.js must not use backdrop-filter');
    assert.equal(/backdrop-filter/i.test(healthSync), false, 'js/health-sync.js must not use backdrop-filter');
  });

  it('excludes sensitive keys from backup export/import in js/ui.js', () => {
    const ui = readFileSync(join(ROOT, 'js/ui.js'), 'utf8');
    const match = ui.match(/const\s+BACKUP_EXCLUDED_KEYS\s*=\s*\[([^\]]+)\]/);
    assert.ok(match, 'BACKUP_EXCLUDED_KEYS must be defined in js/ui.js');
    for (const key of ['fitdash_ai_config', 'fitdash_firebase_config', 'fitdash_sync_meta']) {
      assert.ok(match[1].includes(key), `BACKUP_EXCLUDED_KEYS must include ${key}`);
    }
  });

  it('calls initAIChatHistory() exactly once at top level and removes legacy parseAIActions helpers', () => {
    const ai = readFileSync(join(ROOT, 'js/ai.js'), 'utf8');
    const calls = ai.match(/(?<!function\s)initAIChatHistory\s*\(\s*\)/g) || [];
    assert.equal(calls.length, 1, `Expected 1 initAIChatHistory() call, found ${calls.length}`);
    assert.equal(/\bparseAIActions\b/.test(ai), false, 'parseAIActions should not exist');
    assert.equal(/\baddActionButtonLater\b/.test(ai), false, 'addActionButtonLater should not exist');
  });

  it('enforces CSS theme tokens, z-index hierarchy, and zero backdrop-filter across CSS and all js/*.js', () => {
    const css = readFileSync(join(ROOT, 'css/style.css'), 'utf8');
    const rootBlock = css.match(/:root\s*\{([\s\S]*?)\}/);
    const lightBlock = css.match(/\[data-theme="light"\]\s*\{([\s\S]*?)\}/);
    assert.ok(rootBlock, 'Expected :root token block in css/style.css');
    assert.ok(lightBlock, 'Expected [data-theme="light"] token block in css/style.css');
    const fgTokens = [
      '--fg-limb-hi', '--fg-limb-mid', '--fg-limb-lo',
      '--fg-limb-far-hi', '--fg-limb-far-lo', '--fg-head-hi', '--fg-load-stroke',
    ];
    for (const token of ['--wallpaper-vignette', '--card-hairline', ...fgTokens]) {
      assert.ok(rootBlock[1].includes(token), `:root must define ${token}`);
      assert.ok(lightBlock[1].includes(token), `[data-theme="light"] must define ${token}`);
    }
    const hexLum = (block, name) => {
      const m = block.match(new RegExp(`${name}\\s*:\\s*#([0-9a-fA-F]{6})`));
      assert.ok(m, `Expected hex value for ${name}`);
      const n = parseInt(m[1], 16);
      return 0.2126 * ((n >> 16) & 255) + 0.7152 * ((n >> 8) & 255) + 0.0722 * (n & 255);
    };
    for (const [label, block] of [['Dark', rootBlock[1]], ['Light', lightBlock[1]]]) {
      assert.ok(hexLum(block, '--fg-limb-hi') > hexLum(block, '--fg-limb-mid'), `${label}: --fg-limb-hi must be lighter than --fg-limb-mid`);
      assert.ok(hexLum(block, '--fg-limb-mid') > hexLum(block, '--fg-limb-lo'), `${label}: --fg-limb-mid must be lighter than --fg-limb-lo`);
      assert.ok(hexLum(block, '--fg-limb-far-hi') > hexLum(block, '--fg-limb-far-lo'), `${label}: --fg-limb-far-hi must be lighter than --fg-limb-far-lo`);
      assert.ok(hexLum(block, '--fg-head-hi') > hexLum(block, '--fg-limb-mid'), `${label}: --fg-head-hi must be lighter than --fg-limb-mid`);
    }
    assert.match(css, /\.fg-load\s*\{[^}]*stroke\s*:\s*var\(--fg-load-stroke\)/);

    assert.match(css, /#mobile-action-bar\s*\{[^}]*z-index\s*:\s*95\b/);
    assert.match(css, /#ai-chat-bubble\s*\{[^}]*z-index\s*:\s*140\b/);
    assert.match(css, /#workout-overlay\s*\{[^}]*z-index\s*:\s*160\b/);
    assert.match(css, /\.modal-backdrop\s*\{[^}]*z-index\s*:\s*200\b/);

    assert.equal(/backdrop-filter/i.test(css), false, 'css/style.css must not use backdrop-filter');
    const allJsFiles = readdirSync(join(ROOT, 'js')).filter(f => f.endsWith('.js'));
    for (const file of allJsFiles) {
      const src = readFileSync(join(ROOT, 'js', file), 'utf8');
      assert.equal(/backdrop-filter/i.test(src), false, `js/${file} must not use backdrop-filter`);
    }
  });
});

describe('js/state.js helpers & AudioContext lifecycle', () => {
  it('escapeHtml escapes &, <, >, ", and single quotes', () => {
    const ctx = loadScripts(createFitDashSandbox(), ['js/state.js']);
    assert.equal(ctx.escapeHtml(''), '');
    assert.equal(ctx.escapeHtml(null), '');
    assert.equal(
      ctx.escapeHtml(`<script a="1" b='2'>&</script>`),
      '&lt;script a=&quot;1&quot; b=&#39;2&#39;&gt;&amp;&lt;/script&gt;'
    );
  });

  it('parseLocalDate constructs local midnight without UTC day shift and getLocalDateStr returns YYYY-MM-DD', () => {
    const ctx = loadScripts(createFitDashSandbox(), ['js/state.js']);
    const d = ctx.parseLocalDate('2026-07-30');
    assert.equal(d.getFullYear(), 2026);
    assert.equal(d.getMonth(), 6);
    assert.equal(d.getDate(), 30);
    assert.equal(d.getHours(), 0);
    assert.equal(d.getMinutes(), 0);

    const localStr = ctx.getLocalDateStr();
    assert.match(localStr, /^\d{4}-\d{2}-\d{2}$/);
    const now = new Date();
    const expected = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
    assert.equal(localStr, expected);
  });

  it('playSound reuses a single AudioContext and resumes when suspended', () => {
    let instances = 0;
    let resumeCalls = 0;
    class FakeAudioContext {
      constructor() {
        instances++;
        this.state = 'suspended';
        this.currentTime = 0;
        this.destination = {};
      }
      resume() {
        resumeCalls++;
        this.state = 'running';
        return Promise.resolve();
      }
      createOscillator() {
        return {
          type: 'sine',
          frequency: { setValueAtTime() {}, exponentialRampToValueAtTime() {} },
          connect() {},
          start() {},
          stop() {},
        };
      }
      createGain() {
        return {
          gain: { setValueAtTime() {}, linearRampToValueAtTime() {}, exponentialRampToValueAtTime() {} },
          connect() {},
        };
      }
    }

    const ctx = createFitDashSandbox();
    ctx.window.AudioContext = FakeAudioContext;
    loadScripts(ctx, ['js/state.js']);

    ctx.playSound();
    ctx.playSound();
    ctx.playSound();
    assert.equal(instances, 1, 'Expected a single cached AudioContext');
    assert.equal(resumeCalls, 1, 'Expected resume() once while suspended');
  });
});

describe('js/progression.js math, parsing, and double progression', () => {
  function setupProgression() {
    const ctx = createFitDashSandbox({
      PR_KEY_MAP: {
        'Dumbbell Goblet Squat': 'Goblet Squat (A1)',
        'Standing Calf Raises': 'Calf Raises (A2)',
      },
      sessions: [],
      dateToStableStr(d) {
        return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
      },
    });
    return loadScripts(ctx, ['js/state.js', 'js/progression.js']);
  }

  it('estimate1RM, parseRepRange, and parseManualSet handle valid and edge inputs', () => {
    const ctx = setupProgression();
    assert.equal(ctx.estimate1RM(100, 1), 100);
    assert.equal(ctx.estimate1RM(60, 10), 80);
    assert.equal(ctx.estimate1RM(0, 10), 0);
    assert.equal(ctx.estimate1RM(60, 0), 0);

    assert.deepEqual(JSON.parse(JSON.stringify(ctx.parseRepRange('8–12'))), { min: 8, max: 12 });
    assert.deepEqual(JSON.parse(JSON.stringify(ctx.parseRepRange('5–8 + Drop Set'))), { min: 5, max: 8 });
    assert.deepEqual(JSON.parse(JSON.stringify(ctx.parseRepRange('10'))), { min: 10, max: 10 });
    assert.equal(ctx.parseRepRange('To failure'), null);

    assert.deepEqual(JSON.parse(JSON.stringify(ctx.parseManualSet('50x10'))), { weight: 50, reps: 10 });
    assert.deepEqual(JSON.parse(JSON.stringify(ctx.parseManualSet('80 × 12'))), { weight: 80, reps: 12 });
    assert.deepEqual(JSON.parse(JSON.stringify(ctx.parseManualSet('40kg*8'))), { weight: 40, reps: 8 });
    assert.deepEqual(JSON.parse(JSON.stringify(ctx.parseManualSet('60'))), { weight: 60, reps: 0 });
    assert.equal(ctx.parseManualSet(''), null);
  });

  it('setsFromSession normalizes both guided and manual session formats', () => {
    const ctx = setupProgression();
    const guided = {
      date: '2026-07-01',
      exercises: {
        'A-A1-0': { exName: 'Dumbbell Goblet Squat', weight: 20, reps: 12 },
        'A-A1-1': { exName: 'Dumbbell Goblet Squat', weight: 22.5, reps: 10 },
      },
    };
    const manual = {
      date: '2026-07-05',
      exercises: {
        'Goblet Squat (A1)': { set1: '20x12', set2: '25x8' },
      },
    };

    const gSets = JSON.parse(JSON.stringify(ctx.setsFromSession(guided)));
    assert.equal(gSets.length, 2);
    assert.deepEqual(gSets[0], { exName: 'Dumbbell Goblet Squat', weight: 20, reps: 12, setIdx: 0 });
    assert.deepEqual(gSets[1], { exName: 'Dumbbell Goblet Squat', weight: 22.5, reps: 10, setIdx: 1 });

    const mSets = JSON.parse(JSON.stringify(ctx.setsFromSession(manual)));
    assert.equal(mSets.length, 2);
    assert.deepEqual(mSets[0], { exName: 'Dumbbell Goblet Squat', weight: 20, reps: 12, setIdx: 0 });
    assert.deepEqual(mSets[1], { exName: 'Dumbbell Goblet Squat', weight: 25, reps: 8, setIdx: 1 });
  });

  it('suggestNextSet bumps weight at top of rep range and deloads ~10% after 2 consecutive misses', () => {
    const ctx = setupProgression();
    vm.runInContext(`
      sessions = [
        { id: 1, date: '2026-07-01', exercises: { 'A-A1-1': { exName: 'Dumbbell Goblet Squat', weight: 20, reps: 12 } } }
      ];
    `, ctx);
    const bump = JSON.parse(JSON.stringify(ctx.suggestNextSet('Dumbbell Goblet Squat', 1, '8–12')));
    assert.equal(bump.weight, 22.5);
    assert.equal(bump.reps, 8);

    vm.runInContext(`
      sessions = [
        { id: 1, date: '2026-07-01', exercises: { 'A-A1-1': { exName: 'Dumbbell Goblet Squat', weight: 50, reps: 6 } } },
        { id: 2, date: '2026-07-05', exercises: { 'A-A1-1': { exName: 'Dumbbell Goblet Squat', weight: 50, reps: 7 } } }
      ];
    `, ctx);
    const deload = JSON.parse(JSON.stringify(ctx.suggestNextSet('Dumbbell Goblet Squat', 1, '8–12')));
    assert.equal(deload.weight, 45);
    assert.equal(deload.reps, 8);
  });

  it('findSessionPRs ignores first-ever exercise log and detects Weight, e1RM, and Volume PRs against prior sessions', () => {
    const ctx = setupProgression();
    const first = {
      id: 1,
      date: '2026-07-01',
      exercises: { 'A-A1-1': { exName: 'Dumbbell Goblet Squat', weight: 40, reps: 8 } },
    };
    assert.deepEqual(JSON.parse(JSON.stringify(ctx.findSessionPRs(first, []))), []);

    const second = {
      id: 2,
      date: '2026-07-08',
      exercises: { 'A-A1-1': { exName: 'Dumbbell Goblet Squat', weight: 45, reps: 8 } },
    };
    const prs = JSON.parse(JSON.stringify(ctx.findSessionPRs(second, [first])));
    const types = prs.map(p => p.type).sort();
    assert.deepEqual(types, ['Volume', 'Weight', 'e1RM']);
  });
});

describe('js/firebase-sync.js merge helpers', () => {
  it('mergeByDateArray unions same-day food entries without duplicating identical items and mergePRs keeps highest weight', () => {
    const ctx = loadScripts(createFitDashSandbox(), ['js/state.js', 'js/firebase-sync.js']);

    const local = {
      '2026-07-10': [
        { time: '08:00', name: 'Oats', calories: 300, grams: 80, source: 'manual' },
        { time: '13:00', name: 'Chicken Rice', calories: 600, grams: 350, source: 'ai' },
      ],
      '2026-07-11': [
        { time: '09:00', name: 'Eggs', calories: 210, grams: 150, source: 'manual' },
      ],
    };
    const remote = {
      '2026-07-10': [
        { time: '08:00', name: 'Oats', calories: 300, grams: 80, source: 'manual' },
        { time: '20:00', name: 'Greek Yogurt', calories: 150, grams: 170, source: 'manual' },
      ],
      '2026-07-09': [
        { time: '12:00', name: 'Salmon Salad', calories: 480, grams: 300, source: 'manual' },
      ],
    };

    const mergedLogs = JSON.parse(JSON.stringify(ctx.mergeByDateArray(local, remote)));
    assert.equal(mergedLogs['2026-07-10'].length, 3);
    assert.deepEqual(
      mergedLogs['2026-07-10'].map(e => e.name).sort(),
      ['Chicken Rice', 'Greek Yogurt', 'Oats']
    );
    assert.equal(mergedLogs['2026-07-09'].length, 1);
    assert.equal(mergedLogs['2026-07-11'].length, 1);

    const mergedPRs = JSON.parse(JSON.stringify(ctx.mergePRs(
      { 'Bench Press': { weight: 80, date: '2026-07-01' }, 'Overhead Press': { weight: 50, date: '2026-07-02' } },
      { 'Bench Press': { weight: 85, date: '2026-07-03' }, 'Squat': { weight: 110, date: '2026-07-03' } }
    )));
    assert.equal(mergedPRs['Bench Press'].weight, 85);
    assert.equal(mergedPRs['Overhead Press'].weight, 50);
    assert.equal(mergedPRs['Squat'].weight, 110);
  });
});

describe('js/firebase-config.js & js/firebase-sync.js Google Sign-In', () => {
  function setupFirebaseSandbox() {
    const elements = new Map();
    const ctx = createFitDashSandbox();
    ctx.document.getElementById = (id) => {
      if (!elements.has(id)) elements.set(id, makeElementStub(id));
      return elements.get(id);
    };
    loadScripts(ctx, ['js/state.js', 'js/firebase-sync.js', 'js/firebase-config.js']);
    return { ctx, elements };
  }

  function createMockFirebaseSdk(overrides = {}) {
    const counts = {
      initializeApp: 0,
      onAuthStateChanged: 0,
      popup: 0,
      redirect: 0,
      signInWithCredential: 0,
      reauthWithCredential: 0,
      reauthWithRedirect: 0,
      customParams: [],
      credentials: [],
      signInCredArgs: [],
      reauthCredArgs: [],
    };
    class MockGoogleAuthProvider {
      setCustomParameters(params) {
        counts.customParams.push(params);
      }
      static credential(idToken, accessToken) {
        const cred = { _provider: 'google.com', idToken, accessToken };
        counts.credentials.push({ idToken, accessToken });
        return cred;
      }
    }
    const auth = {
      GoogleAuthProvider: MockGoogleAuthProvider,
      getAuth() { return { _mockAuth: true }; },
      getRedirectResult() { return Promise.resolve(null); },
      onAuthStateChanged(_auth, _cb) { counts.onAuthStateChanged++; return () => {}; },
      async signInWithPopup() { counts.popup++; },
      async signInWithRedirect() { counts.redirect++; },
      async signInWithCredential(_auth, cred) {
        counts.signInWithCredential++;
        counts.signInCredArgs.push(cred);
      },
      async reauthenticateWithCredential(user, cred) {
        counts.reauthWithCredential++;
        counts.reauthCredArgs.push({ user, cred });
      },
      async reauthenticateWithRedirect() { counts.reauthWithRedirect++; },
      ...overrides.auth,
    };
    const app = {
      _apps: [],
      getApps() { return this._apps; },
      getApp() { return this._apps[0]; },
      initializeApp(cfg) {
        counts.initializeApp++;
        const instance = { cfg };
        this._apps.push(instance);
        return instance;
      },
      ...overrides.app,
    };
    const firestore = {
      getFirestore() { return { _mockDb: true }; },
      ...overrides.firestore,
    };
    return { sdk: { app, auth, firestore }, counts };
  }

  it('js/firebase-config.js populates a valid Reprix config, getFirebaseConfig() resolves it, and analytics stays excluded', () => {
    const { ctx } = setupFirebaseSandbox();
    const cfg = JSON.parse(JSON.stringify(ctx.window.FITDASH_FIREBASE_CONFIG));
    assert.equal(cfg.projectId, 'reprix-41390');
    assert.equal(cfg.authDomain, 'reprix-41390.firebaseapp.com');
    assert.equal(cfg.storageBucket, 'reprix-41390.firebasestorage.app');
    assert.equal(cfg.messagingSenderId, '574861220029');
    assert.equal(cfg.appId, '1:574861220029:web:c9a97437e69d79e8773fd4');
    assert.equal(cfg.measurementId, 'G-53X9691B86');
    assert.ok(cfg.apiKey.startsWith('AIza'));
    assert.equal(ctx.isValidFirebaseConfig(cfg), true);

    const resolved = JSON.parse(JSON.stringify(ctx.getFirebaseConfig()));
    assert.deepEqual(resolved, cfg);

    // Ensure firebase-config.js is safe when window is undefined
    const noWindowCtx = vm.createContext({});
    loadScripts(noWindowCtx, ['js/firebase-config.js']);

    // Guardrail: never load Firebase Analytics and keep script order + 4-color Google SVG in index.html
    const cfgSrc = readFileSync(join(ROOT, 'js/firebase-config.js'), 'utf8');
    const syncSrc = readFileSync(join(ROOT, 'js/firebase-sync.js'), 'utf8');
    const htmlSrc = readFileSync(join(ROOT, 'index.html'), 'utf8');
    for (const [name, src] of [['js/firebase-config.js', cfgSrc], ['js/firebase-sync.js', syncSrc], ['index.html', htmlSrc]]) {
      assert.equal(/firebase-analytics\.js|\bgetAnalytics\b/.test(src), false, `${name} must not load Firebase Analytics`);
    }
    assert.match(htmlSrc, /<script src="js\/firebase-config\.js"><\/script>\s*<script src="js\/firebase-sync\.js"><\/script>/);
    const gBtnMatch = htmlSrc.match(/<button class="auth-google-btn"[\s\S]*?<\/button>/);
    assert.ok(gBtnMatch, 'Expected .auth-google-btn in index.html');
    for (const color of ['#4285F4', '#34A853', '#FBBC05', '#EA4335']) {
      assert.ok(gBtnMatch[0].includes(color), `Expected Google SVG color ${color} in .auth-google-btn`);
    }
  });

  it('initCloud() deduplicates concurrent calls and clears cloud.initPromise after failure so retry succeeds', async () => {
    // Sub-case A: concurrent calls share one in-flight promise and attach onAuthStateChanged once
    const { ctx: ctxA } = setupFirebaseSandbox();
    const { sdk: sdkA, counts: countsA } = createMockFirebaseSdk();
    let sdkLoadsA = 0;
    let resolveSdkA;
    ctxA.loadFirebaseSdk = () => {
      sdkLoadsA++;
      return new Promise(res => { resolveSdkA = res; });
    };

    const p1 = ctxA.initCloud();
    const p2 = ctxA.initCloud();
    assert.equal(p1, p2, 'Concurrent initCloud() calls should return the same in-flight promise');
    assert.equal(sdkLoadsA, 1);

    resolveSdkA(sdkA);
    await Promise.all([p1, p2]);
    assert.equal(vm.runInContext('cloud.ready', ctxA), true);
    assert.equal(sdkLoadsA, 1);
    assert.equal(countsA.onAuthStateChanged, 1);

    // Subsequent call after ready is a no-op
    await ctxA.initCloud();
    assert.equal(sdkLoadsA, 1);
    assert.equal(countsA.onAuthStateChanged, 1);

    // Sub-case B: initial failure resets cloud.initPromise so a retry succeeds cleanly
    const { ctx: ctxB } = setupFirebaseSandbox();
    const { sdk: sdkB, counts: countsB } = createMockFirebaseSdk();
    let sdkLoadsB = 0;
    let shouldFail = true;
    ctxB.loadFirebaseSdk = async () => {
      sdkLoadsB++;
      if (shouldFail) throw new Error('Simulated CDN failure');
      return sdkB;
    };

    await ctxB.initCloud();
    assert.equal(vm.runInContext('cloud.ready', ctxB), false);
    assert.equal(vm.runInContext('cloud.initPromise', ctxB), null);
    assert.equal(vm.runInContext('cloud.status', ctxB), 'error');

    shouldFail = false;
    await ctxB.initCloud();
    assert.equal(vm.runInContext('cloud.ready', ctxB), true);
    assert.equal(sdkLoadsB, 2);
    assert.equal(countsB.onAuthStateChanged, 1);
  });

  it('authSignInGoogle() uses signInWithPopup on web, falls back to signInWithRedirect on popup-blocked, and opens auth-bridge.html via Browser plugin on native Capacitor', async () => {
    // Sub-case A: Web popup succeeds
    {
      const { ctx, elements } = setupFirebaseSandbox();
      const { sdk, counts } = createMockFirebaseSdk();
      ctx.loadFirebaseSdk = async () => sdk;
      await ctx.initCloud();

      await ctx.authSignInGoogle();
      assert.equal(counts.popup, 1);
      assert.equal(counts.redirect, 0);
      assert.deepEqual(JSON.parse(JSON.stringify(counts.customParams)), [{ prompt: 'select_account' }]);
      assert.equal(elements.get('auth-message').dataset.kind, 'success');
    }

    // Sub-case B: Web popup-blocked falls back to signInWithRedirect
    {
      const { ctx } = setupFirebaseSandbox();
      const { sdk, counts } = createMockFirebaseSdk({
        auth: {
          async signInWithPopup() {
            counts.popup++;
            throw Object.assign(new Error('Popup blocked'), { code: 'auth/popup-blocked' });
          },
        },
      });
      ctx.loadFirebaseSdk = async () => sdk;
      await ctx.initCloud();

      await ctx.authSignInGoogle();
      assert.equal(counts.popup, 1);
      assert.equal(counts.redirect, 1);
    }

    // Sub-case C: Web popup closed by user surfaces error without redirect fallback
    {
      const { ctx, elements } = setupFirebaseSandbox();
      const { sdk, counts } = createMockFirebaseSdk({
        auth: {
          async signInWithPopup() {
            counts.popup++;
            throw Object.assign(new Error('Closed'), { code: 'auth/popup-closed-by-user' });
          },
        },
      });
      ctx.loadFirebaseSdk = async () => sdk;
      await ctx.initCloud();

      await ctx.authSignInGoogle();
      assert.equal(counts.popup, 1);
      assert.equal(counts.redirect, 0);
      assert.equal(elements.get('auth-message').dataset.kind, 'error');
      assert.match(elements.get('auth-message').textContent, /closed/i);
    }

    // Sub-case D: Capacitor native shell opens auth-bridge.html via Browser plugin (never signInWithRedirect)
    {
      const { ctx, elements } = setupFirebaseSandbox();
      const { sdk, counts } = createMockFirebaseSdk();
      const openedUrls = [];
      ctx.window.Capacitor = {
        isNativePlatform: () => true,
        Plugins: {
          Browser: {
            async open({ url }) { openedUrls.push(url); },
            async close() {},
            addListener() { return Promise.resolve({ remove() {} }); },
          },
          App: {
            addListener() { return Promise.resolve({ remove() {} }); },
            async getLaunchUrl() { return null; },
          },
        },
      };
      ctx.loadFirebaseSdk = async () => sdk;
      await ctx.initCloud();

      await ctx.authSignInGoogle();
      assert.equal(counts.popup, 0);
      assert.equal(counts.redirect, 0);
      assert.equal(openedUrls.length, 1);
      const parsed = new URL(openedUrls[0]);
      assert.equal(parsed.origin + parsed.pathname, 'https://sazid-abdullah.github.io/Reprix/auth-bridge.html');
      assert.equal(parsed.searchParams.get('mode'), 'signin');
      assert.match(parsed.searchParams.get('state') || '', /^[A-Za-z0-9_-]{32,128}$/);
      assert.equal(elements.get('auth-message').dataset.kind, 'info');
      assert.match(elements.get('auth-message').textContent, /Return to Reprix/);
    }
  });

  it('handleNativeAuthCallbackUrl() validates one-time state/TTL, signs in with credential, closes Browser, rejects replays/mismatches, and handles cancellation', async () => {
    const { ctx, elements } = setupFirebaseSandbox();
    const { sdk, counts } = createMockFirebaseSdk();
    const openedUrls = [];
    let browserCloseCount = 0;
    let appUrlListeners = 0;
    let launchUrlCalls = 0;
    let browserFinishedListeners = 0;

    ctx.window.Capacitor = {
      isNativePlatform: () => true,
      Plugins: {
        Browser: {
          async open({ url }) { openedUrls.push(url); },
          async close() { browserCloseCount++; },
          addListener(evt) {
            if (evt === 'browserFinished') browserFinishedListeners++;
            return Promise.resolve({ remove() {} });
          },
        },
        App: {
          addListener(evt) {
            if (evt === 'appUrlOpen') appUrlListeners++;
            return Promise.resolve({ remove() {} });
          },
          async getLaunchUrl() { launchUrlCalls++; return null; },
        },
      },
    };
    ctx.loadFirebaseSdk = async () => sdk;
    await ctx.initCloud();

    // Idempotent native listener registration
    ctx.initNativeAuthListener();
    ctx.initNativeAuthListener();
    assert.equal(appUrlListeners, 1);
    assert.equal(launchUrlCalls, 1);
    assert.equal(browserFinishedListeners, 1);

    // Happy path: valid one-time state signs in via credential and closes Browser
    await ctx.authSignInGoogle();
    const firstState = new URL(openedUrls[0]).searchParams.get('state');
    const validCallback = `com.sazid.reprix://auth#state=${encodeURIComponent(firstState)}&mode=signin&id_token=id_tok_123&access_token=acc_tok_456`;

    const handled = await ctx.handleNativeAuthCallbackUrl(validCallback);
    assert.equal(handled, true);
    assert.equal(browserCloseCount, 1);
    assert.equal(counts.signInWithCredential, 1);
    assert.deepEqual(counts.credentials[0], { idToken: 'id_tok_123', accessToken: 'acc_tok_456' });
    assert.equal(elements.get('auth-message').dataset.kind, 'success');

    // Replay of identical state/callback must be rejected
    const replayed = await ctx.handleNativeAuthCallbackUrl(validCallback);
    assert.equal(replayed, false);
    assert.equal(browserCloseCount, 1);
    assert.equal(counts.signInWithCredential, 1);

    // Unrelated URLs and mismatched state are rejected while keeping valid pending state intact
    await ctx.authSignInGoogle();
    const secondState = new URL(openedUrls[1]).searchParams.get('state');
    assert.equal(await ctx.handleNativeAuthCallbackUrl('https://example.com/#state=' + secondState), false);
    assert.equal(await ctx.handleNativeAuthCallbackUrl('com.sazid.reprix://other#state=' + secondState), false);
    assert.equal(
      await ctx.handleNativeAuthCallbackUrl('com.sazid.reprix://auth#state=mismatched_state_000000000000&mode=signin&id_token=evil'),
      false
    );
    assert.equal(counts.signInWithCredential, 1);

    // Cancellation callback closes Browser and shows friendly error without signing in
    const cancelled = await ctx.handleNativeAuthCallbackUrl(
      `com.sazid.reprix://auth#state=${encodeURIComponent(secondState)}&mode=signin&error=cancelled`
    );
    assert.equal(cancelled, true);
    assert.equal(browserCloseCount, 2);
    assert.equal(counts.signInWithCredential, 1);
    assert.equal(elements.get('auth-message').dataset.kind, 'error');
    assert.match(elements.get('auth-message').textContent, /cancelled/i);

    // Expired state (>10 min TTL) is rejected
    const expiredRec = ctx._createNativeAuthState('signin');
    ctx.sessionStorage.setItem(
      'fitdash_native_auth_state',
      JSON.stringify({ state: expiredRec.state, mode: 'signin', createdAt: Date.now() - 11 * 60 * 1000 })
    );
    const expiredHandled = await ctx.handleNativeAuthCallbackUrl(
      `com.sazid.reprix://auth#state=${encodeURIComponent(expiredRec.state)}&mode=signin&id_token=expired_tok`
    );
    assert.equal(expiredHandled, false);
    assert.equal(counts.signInWithCredential, 1);
  });

  it('native reauthenticateForDeletion() opens mode=reauth bridge, completes via reauthenticateWithCredential, and never calls reauthenticateWithRedirect', async () => {
    const { ctx } = setupFirebaseSandbox();
    const { sdk, counts } = createMockFirebaseSdk();
    const openedUrls = [];
    let browserCloseCount = 0;
    let onAppUrlOpen = null;

    ctx.window.Capacitor = {
      isNativePlatform: () => true,
      Plugins: {
        Browser: {
          async open({ url }) { openedUrls.push(url); },
          async close() { browserCloseCount++; },
          addListener() { return Promise.resolve({ remove() {} }); },
        },
        App: {
          addListener(evt, cb) {
            if (evt === 'appUrlOpen') onAppUrlOpen = cb;
            return Promise.resolve({ remove() {} });
          },
          async getLaunchUrl() { return null; },
        },
      },
    };
    ctx.loadFirebaseSdk = async () => sdk;
    await ctx.initCloud();

    const googleUser = {
      uid: 'uid-native-1',
      email: 'athlete@example.com',
      providerData: [{ providerId: 'google.com' }],
    };

    // Happy path: mode=reauth resolves via appUrlOpen callback and calls reauthenticateWithCredential
    const reauthPromise = ctx.reauthenticateForDeletion(googleUser);
    assert.equal(openedUrls.length, 1);
    const reauthUrl = new URL(openedUrls[0]);
    assert.equal(reauthUrl.origin + reauthUrl.pathname, 'https://sazid-abdullah.github.io/Reprix/auth-bridge.html');
    assert.equal(reauthUrl.searchParams.get('mode'), 'reauth');
    const reauthState = reauthUrl.searchParams.get('state');
    assert.match(reauthState || '', /^[A-Za-z0-9_-]{32,128}$/);
    assert.equal(counts.reauthWithRedirect, 0);
    assert.ok(typeof onAppUrlOpen === 'function', 'Expected appUrlOpen listener to be registered');

    onAppUrlOpen({
      url: `com.sazid.reprix://auth#state=${encodeURIComponent(reauthState)}&mode=reauth&id_token=reauth_id_99&access_token=reauth_acc_88`,
    });

    const outcome = await reauthPromise;
    assert.equal(outcome, 'done');
    assert.equal(browserCloseCount, 1);
    assert.equal(counts.reauthWithRedirect, 0);
    assert.equal(counts.reauthWithCredential, 1);
    assert.equal(counts.reauthCredArgs[0].user, googleUser);
    assert.deepEqual(counts.reauthCredArgs[0].cred, {
      _provider: 'google.com',
      idToken: 'reauth_id_99',
      accessToken: 'reauth_acc_88',
    });

    // Cancellation path rejects cleanly without calling reauthenticateWithCredential
    const cancelPromise = ctx.reauthenticateForDeletion(googleUser);
    const cancelState = new URL(openedUrls[1]).searchParams.get('state');
    onAppUrlOpen({
      url: `com.sazid.reprix://auth#state=${encodeURIComponent(cancelState)}&mode=reauth&error=cancelled`,
    });
    await assert.rejects(cancelPromise, /cancelled/i);
    assert.equal(counts.reauthWithCredential, 1);
    assert.equal(counts.reauthWithRedirect, 0);
  });

  it('auth-bridge.html and service-worker.js enforce Zero-SHA-1 OAuth bridge security, SW v36, and /auth-bridge.html bypass', () => {
    const bridge = readFileSync(join(ROOT, 'auth-bridge.html'), 'utf8');
    assert.ok(bridge.includes('<script src="./js/firebase-config.js"></script>'), 'auth-bridge.html must reuse ./js/firebase-config.js');
    assert.equal(/AIza[0-9A-Za-z_-]{20,}/.test(bridge), false, 'auth-bridge.html must not hardcode duplicate Firebase API keys');
    assert.equal(/firebase-analytics\.js|\bgetAnalytics\b/.test(bridge), false, 'auth-bridge.html must not load Firebase Analytics');
    assert.ok(bridge.includes('https://www.gstatic.com/firebasejs/10.12.2/'), 'auth-bridge.html must import Firebase v10.12.2');
    assert.ok(bridge.includes('firebase-app.js') && bridge.includes('firebase-auth.js'));
    assert.ok(bridge.includes('/^[A-Za-z0-9_-]{16,128}$/'), 'auth-bridge.html must strictly validate state');
    assert.ok(bridge.includes('reprix_bridge_pending'), 'auth-bridge.html must use reprix_bridge_pending sessionStorage fallback');
    assert.ok(bridge.includes('getRedirectResult'), 'auth-bridge.html must check getRedirectResult on page load');
    assert.ok(bridge.includes('signOut'), 'auth-bridge.html must sign out browser session immediately');
    assert.ok(bridge.includes('com.sazid.reprix://auth'), 'auth-bridge.html must target com.sazid.reprix://auth');
    assert.ok(bridge.includes("DEEP_LINK_BASE + '#'"), 'auth-bridge.html must pass tokens in URL # fragment');
    assert.equal(/\?[^"'`]*id_token=|\?[^"'`]*access_token=/.test(bridge), false, 'auth-bridge.html must never put tokens in query string');
    assert.ok(bridge.includes('id="bridge-return-link"'), 'auth-bridge.html must render #bridge-return-link');
    assert.ok(bridge.includes('Continue with Google'));
    assert.ok(bridge.includes('error=cancelled'));
    assert.equal(/backdrop-filter/i.test(bridge), false, 'auth-bridge.html must not use backdrop-filter');
    assert.equal(/[\uFFFD\u25AF\uE000-\uF8FF]/.test(bridge), false, 'auth-bridge.html must have clean UTF-8 glyphs');

    const sw = readFileSync(join(ROOT, 'service-worker.js'), 'utf8');
    assert.match(sw, /const\s+CACHE_NAME\s*=\s*'fitdash-shell-v36'/);
    assert.match(
      sw,
      /if\s*\(\s*url\.pathname\.startsWith\('\/\.well-known\/'\)\s*\)\s*return;\s*\r?\n\s*if\s*\(\s*url\.pathname\.endsWith\('\/auth-bridge\.html'\)\s*\)\s*return;/,
      'service-worker.js must bypass /auth-bridge.html right after /.well-known/'
    );
    const shellMatch = sw.match(/const\s+APP_SHELL\s*=\s*\[([\s\S]*?)\];/);
    assert.ok(shellMatch, 'Expected APP_SHELL array in service-worker.js');
    assert.equal(shellMatch[1].includes('auth-bridge.html'), false, 'APP_SHELL must not precache auth-bridge.html');
  });

  it('safePhotoUrl(), Google avatar rendering, friendlyAuthError(), and null-safe boot listeners behave safely', () => {
    const { ctx, elements } = setupFirebaseSandbox();

    // safePhotoUrl validation
    assert.equal(
      ctx.safePhotoUrl('  https://lh3.googleusercontent.com/a/ACg8oc=s96-c  '),
      'https://lh3.googleusercontent.com/a/ACg8oc=s96-c'
    );
    for (const bad of [
      '',
      '   ',
      null,
      undefined,
      123,
      'http://lh3.googleusercontent.com/a/photo.jpg',
      'javascript:alert(1)',
      'data:image/png;base64,AAAA',
      'https://example.com/a b.jpg',
      'https://example.com/a\nb.jpg',
      'https://example.com/a\x00b.jpg',
      'https://',
      'https:///path',
    ]) {
      assert.equal(ctx.safePhotoUrl(bad), '', `Expected safePhotoUrl to reject ${JSON.stringify(bad)}`);
    }

    // Safe avatar rendering in #account-btn and #auth-account-info
    vm.runInContext(`
      cloud.user = {
        displayName: 'Alex Runner',
        email: 'alex@example.com',
        photoURL: 'https://lh3.googleusercontent.com/a/test=s96-c',
      };
      cloud.status = 'synced';
      renderCloudUI();
    `, ctx);
    const btnHtml = elements.get('account-btn').innerHTML;
    assert.ok(btnHtml.includes('<img class="account-avatar" src="https://lh3.googleusercontent.com/a/test=s96-c" alt="" referrerpolicy="no-referrer"'));
    assert.ok(btnHtml.includes('<span class="account-initial" aria-hidden="true" style="display:none">A</span>'));
    assert.ok(btnHtml.includes('<span class="account-text">Alex Runner</span>'));

    const modalHtml = elements.get('auth-account-info').innerHTML;
    assert.ok(modalHtml.includes('<img class="account-avatar" style="width:48px;height:48px;margin:0 auto 8px;display:block" src="https://lh3.googleusercontent.com/a/test=s96-c" alt="" referrerpolicy="no-referrer"'));
    assert.ok(modalHtml.indexOf('<img') < modalHtml.indexOf('Alex Runner'));

    // Unsafe photoURL falls back to initials with no <img>
    vm.runInContext(`
      cloud.user = {
        displayName: 'Alex Runner',
        email: 'alex@example.com',
        photoURL: 'javascript:alert(1)',
      };
      renderCloudUI();
    `, ctx);
    assert.equal(elements.get('account-btn').innerHTML.includes('<img'), false);
    assert.ok(elements.get('account-btn').innerHTML.includes('<span class="account-initial" aria-hidden="true">A</span>'));
    assert.equal(elements.get('auth-account-info').innerHTML.includes('<img'), false);

    // Expanded friendlyAuthError mappings
    assert.match(ctx.friendlyAuthError({ code: 'auth/popup-blocked' }), /popup/i);
    assert.match(ctx.friendlyAuthError({ code: 'auth/account-exists-with-different-credential' }), /different sign-in method/i);
    assert.match(ctx.friendlyAuthError({ code: 'auth/credential-already-in-use' }), /already/i);
    assert.match(ctx.friendlyAuthError({ code: 'auth/user-disabled' }), /disabled/i);

    // Null-safe boot when DOM nodes are absent
    const nullDomCtx = createFitDashSandbox();
    nullDomCtx.document.getElementById = () => null;
    assert.doesNotThrow(() => loadScripts(nullDomCtx, ['js/state.js', 'js/firebase-sync.js']));
  });
});

describe('js/ai.js chat history & message sanitization helpers', () => {
  it('deriveChatTitle collapses whitespace, truncates >60 chars with ellipsis, and falls back to New chat', () => {
    const ctx = loadScripts(createFitDashSandbox({
      aiConfig: { provider: 'groq', model: 'llama-3.1-8b-instant', apiKeys: {} },
    }), ['js/state.js', 'js/ai.js']);

    assert.equal(ctx.deriveChatTitle([]), 'New chat');
    assert.equal(ctx.deriveChatTitle([{ role: 'assistant', content: 'Hello!' }]), 'New chat');
    assert.equal(ctx.deriveChatTitle([{ role: 'user', content: '  Plan   my\n  cut  ' }]), 'Plan my cut');

    const longPrompt = 'Create a high volume Bangladeshi meal plan with 1800 calories and 150g protein daily';
    const title = ctx.deriveChatTitle([{ role: 'user', content: longPrompt }]);
    assert.ok(title.endsWith('…'));
    assert.ok(title.length <= 61);
  });

  it('sanitizeChatMessages and getPersistableChatMessages filter error notices and empty turns', () => {
    const ctx = loadScripts(createFitDashSandbox({
      aiConfig: { provider: 'groq', model: 'llama-3.1-8b-instant', apiKeys: {} },
    }), ['js/state.js', 'js/ai.js']);

    const raw = [
      { role: 'user', content: 'Hello' },
      { role: 'assistant', content: '⚠️ Missing API key', isError: true },
      { role: 'assistant', content: '📴 Offline' },
      { role: 'assistant', content: '   ' },
      { role: 'system', content: 'ignored for persistence' },
      { role: 'assistant', content: 'Here is your plan.', ts: 12345 },
    ];

    const cleanPromptMsgs = JSON.parse(JSON.stringify(ctx.sanitizeChatMessages(raw)));
    assert.equal(cleanPromptMsgs.length, 3);
    assert.deepEqual(cleanPromptMsgs.map(m => m.content), ['Hello', 'ignored for persistence', 'Here is your plan.']);

    const persistable = JSON.parse(JSON.stringify(ctx.getPersistableChatMessages(raw)));
    assert.equal(persistable.length, 2);
    assert.deepEqual(persistable.map(m => m.role), ['user', 'assistant']);
    assert.equal(persistable[1].ts, 12345);
  });

  it('attachAIActions validates FITDASH_CAL/GOALS/FOOD, allocates non-colliding FITDASH_EXERCISE codes, and renderAIPlan/streaming guards hold', async () => {
    const loggedFoods = [];
    const savedKeys = new Map();
    const els = new Map();
    const makeBtnHost = () => {
      const children = [];
      return {
        children,
        appendChild(el) { children.push(el); return el; },
        querySelector(sel) {
          const m = /^\[data-ai-action="([^"]+)"\]$/.exec(sel);
          if (!m) return null;
          return children.find(c => c.dataset && c.dataset.aiAction === m[1]) || null;
        },
      };
    };

    const ctx = createFitDashSandbox({
      aiConfig: { provider: 'groq', model: 'llama-3.1-8b-instant', apiKeys: {} },
      userGoals: { calTarget: 2000, proteinTarget: 120, carbTarget: 200, fatTarget: 60, waterTarget: 2500 },
      customExercises: [{ id: 100, code: 'C7', name: 'Existing C7', muscle: 'Core', tips: 'T', block: 'C' }],
      _cachedFullPlanDeps: 'stale-cache',
      trainingLevel: 'amateur',
      LEVEL_CONFIG: { amateur: { sets: 3 } },
      addFoodEntry(...args) { loggedFoods.push(args); },
      renderCalorieTracker() {},
      renderCustomExercises() {},
      renderTrainingBlocks() {},
      renderChatMessages() {},
      renderChatHistory: async () => {},
    });
    ctx.document.getElementById = (id) => {
      if (!els.has(id)) els.set(id, makeElementStub(id));
      return els.get(id);
    };
    ctx.document.createElement = (tag) => makeElementStub(tag);
    loadScripts(ctx, ['js/state.js', 'js/ai.js']);

    const origSave = ctx.save;
    ctx.save = (k, v) => {
      savedKeys.set(k, JSON.parse(JSON.stringify(v)));
      return origSave(k, v);
    };

    // FITDASH_CAL rejects invalid values (negative, 0, null, "", boolean, >20000)
    for (const badVal of [-500, 0, null, '', true, false, 25000]) {
      const host = makeBtnHost();
      ctx.attachAIActions(host, `|||FITDASH_CAL|||${JSON.stringify({ value: badVal })}|||END_CAL|||`);
      assert.equal(host.children.length, 0, `FITDASH_CAL should reject ${JSON.stringify(badVal)}`);
    }
    {
      const host = makeBtnHost();
      ctx.attachAIActions(host, '|||FITDASH_CAL|||{"value":2150.4}|||END_CAL|||');
      assert.equal(host.children.length, 1);
      host.children[0].onclick();
      assert.equal(vm.runInContext('userGoals.calTarget', ctx), 2150);
    }

    // FITDASH_GOALS ignores negative/null/empty/boolean/NaN values and applies valid positive goals
    {
      const host = makeBtnHost();
      ctx.attachAIActions(host, '|||FITDASH_GOALS|||{"calTarget":-100,"proteinTarget":165,"carbTarget":null,"fatTarget":"","waterTarget":false,"goalType":"cut"}|||END_GOALS|||');
      assert.equal(host.children.length, 1);
      host.children[0].onclick();
      const goals = JSON.parse(vm.runInContext('JSON.stringify(userGoals)', ctx));
      assert.equal(goals.calTarget, 2150);
      assert.equal(goals.proteinTarget, 165);
      assert.equal(goals.carbTarget, 200);
      assert.equal(goals.fatTarget, 60);
      assert.equal(goals.waterTarget, 2500);
      assert.equal(goals.goalType, 'cut');
    }

    // FITDASH_FOOD skips null, non-object, and empty-name entries
    {
      const host = makeBtnHost();
      ctx.attachAIActions(host, '|||FITDASH_FOOD|||[null, "bad", {"name":"  "}, {"name":"Oats","grams":80,"calories":300,"protein":10,"carbs":54,"fat":5}]|||END_FOOD|||');
      assert.equal(host.children.length, 1);
      assert.ok(host.children[0].textContent.includes('1 item(s)'));
      host.children[0].onclick();
      assert.equal(loggedFoods.length, 1);
      assert.equal(loggedFoods[0][0], 'Oats');
    }

    // FITDASH_EXERCISE allocates non-colliding code C8 (since C7 already exists) and invalidates plan cache
    {
      const host = makeBtnHost();
      ctx.attachAIActions(host, '|||FITDASH_EXERCISE|||{"name":"Hollow Hold","muscle":"Abs","tips":"Press lower back down","block":"C"}|||END_EXERCISE|||');
      assert.equal(host.children.length, 1);
      host.children[0].onclick();
      const customEx = JSON.parse(vm.runInContext('JSON.stringify(customExercises)', ctx));
      assert.equal(customEx.length, 2);
      assert.equal(customEx[1].code, 'C8');
      assert.equal(customEx[1].block, 'C');
      assert.equal(vm.runInContext('_cachedFullPlanDeps', ctx), '');
    }

    // renderAIPlan survives non-array meal slots and null recipe/snack entries
    vm.runInContext(`
      aiPlan = {
        dailyCal: 1900,
        createdAt: '2026-12-21',
        meals: {
          breakfast: 'not-an-array',
          lunch: [null, { name: 'Masoor Dal', kcal: 280, recipe: [null, 'Red lentils', { qty: '100g' }] }],
          dinner: null,
          snacks: [null, { name: 'Boiled Egg', kcal: 78 }],
        },
      };
    `, ctx);
    assert.doesNotThrow(() => ctx.renderAIPlan());
    const planHtml = els.get('plan-ai-content').innerHTML;
    assert.ok(planHtml.includes('Masoor Dal'));
    assert.ok(planHtml.includes('Boiled Egg'));
    assert.equal(planHtml.includes('undefined'), false);

    // deleteChatFromHistory and confirmClearAllChatHistory no-op while chatStreaming === true
    let deleteCalls = 0;
    let clearCalls = 0;
    ctx.idbDelete = async () => { deleteCalls++; };
    ctx.idbClear = async () => { clearCalls++; };
    vm.runInContext(`
      chatStreaming = true;
      activeChatId = 'chat-active-1';
      chatHistory = [{ role: 'user', content: 'Keep me' }];
    `, ctx);
    await ctx.deleteChatFromHistory('chat-active-1');
    await ctx.confirmClearAllChatHistory(true);
    assert.equal(deleteCalls, 0, 'deleteChatFromHistory must block while chatStreaming');
    assert.equal(clearCalls, 0, 'confirmClearAllChatHistory must block while chatStreaming');
    assert.equal(vm.runInContext('activeChatId', ctx), 'chat-active-1');
    assert.equal(vm.runInContext('chatHistory.length', ctx), 1);
  });
});

function setupAppSandbox(scripts, extraGlobals = {}) {
  const els = new Map();
  const makePersistentEl = (id = '') => {
    const el = makeElementStub(id);
    const classes = new Set();
    el.classList = {
      add(c) { classes.add(c); },
      remove(c) { classes.delete(c); },
      toggle(c, force) {
        if (force === undefined) {
          if (classes.has(c)) { classes.delete(c); return false; }
          classes.add(c); return true;
        }
        if (force) classes.add(c); else classes.delete(c);
        return !!force;
      },
      contains(c) { return classes.has(c); },
    };
    el.closest = () => makeElementStub();
    return el;
  };
  const getEl = (id) => {
    if (!els.has(id)) els.set(id, makePersistentEl(id));
    return els.get(id);
  };

  const ctx = createFitDashSandbox({
    setTimeout: () => 1,
    clearTimeout() {},
    setInterval: () => 1,
    clearInterval() {},
    history: { state: null, pushState() {}, replaceState() {}, back() {} },
    location: { protocol: 'https:', search: '', pathname: '/', hash: '' },
    URLSearchParams,
    ...extraGlobals,
  });
  ctx.document.getElementById = getEl;
  ctx.document.querySelector = () => makePersistentEl();
  ctx.window.document = ctx.document;
  loadScripts(ctx, scripts);
  return { ctx, getEl };
}

describe('F1 Workout & Daily Helpers (js/workout.js, js/ui.js)', () => {
  const F1_SCRIPTS = ['js/data.js', 'js/state.js', 'js/progression.js', 'js/routines.js', 'js/workout.js', 'js/ui.js'];

  it('steps straight and round modes across a superset block + empty block without trapping', () => {
    const { ctx } = setupAppSandbox(F1_SCRIPTS);
    const testPlan = [
      {
        id: 'A', name: 'Superset', type: 'Superset', info: 'First line. Second line.',
        exercises: [
          { code: 'A1', name: 'Ex A1', muscle: 'Quads', tips: 'T' },
          { code: 'A2', name: 'Ex A2', muscle: 'Calves', tips: 'T' },
        ],
      },
      { id: 'E', name: 'Empty', type: 'Circuit', info: '', exercises: [] },
      {
        id: 'B', name: 'Finisher', type: 'Strength', info: '',
        exercises: [{ code: 'B1', name: 'Ex B1', muscle: 'Core', tips: 'T' }],
      },
    ];
    ctx.getFullWorkoutPlan = () => testPlan;
    vm.runInContext(`trainingLevel = 'beginner'; userProfile = { height: 175, age: 25, gender: 'male', activity: 'moderate' };`, ctx);

    // Round mode
    vm.runInContext(`wo.order = 'round'; wo.active = true; wo.startTime = Date.now() - 60000; wo.blockIdx = 0; wo.exIdx = 0; wo.setIdx = 0; wo.log = {};`, ctx);
    const flatRound = JSON.parse(vm.runInContext(`JSON.stringify(computeWoFlat().map(x => x.b.id + '-' + x.eIdx + '-' + x.sIdx))`, ctx));
    assert.deepEqual(flatRound, ['A-0-0', 'A-1-0', 'A-0-1', 'A-1-1', 'B-0-0', 'B-0-1']);

    const roundVisited = [];
    const roundPeeked = [];
    for (let i = 0; i < flatRound.length; i++) {
      roundVisited.push(vm.runInContext(`getFullWorkoutPlan()[wo.blockIdx].id + '-' + wo.exIdx + '-' + wo.setIdx`, ctx));
      roundPeeked.push(JSON.parse(vm.runInContext(`JSON.stringify(peekNextStep())`, ctx)));
      vm.runInContext(`advanceStep()`, ctx);
    }
    assert.deepEqual(roundVisited, flatRound);
    assert.equal(roundPeeked[0].exName, 'Ex A2');
    assert.equal(roundPeeked[3].type, 'block');
    assert.equal(roundPeeked[3].blockId, 'B');
    assert.equal(roundPeeked[5], null);

    // Backward skips empty block E
    vm.runInContext(`wo.blockIdx = 2; wo.exIdx = 0; wo.setIdx = 0; woPrev();`, ctx);
    assert.equal(vm.runInContext(`wo.blockIdx + '-' + wo.exIdx + '-' + wo.setIdx`, ctx), '0-1-1');
    vm.runInContext(`woPrev();`, ctx);
    assert.equal(vm.runInContext(`wo.blockIdx + '-' + wo.exIdx + '-' + wo.setIdx`, ctx), '0-0-1');

    // Straight mode
    vm.runInContext(`wo.order = 'straight'; wo.blockIdx = 0; wo.exIdx = 0; wo.setIdx = 0;`, ctx);
    const flatStraight = JSON.parse(vm.runInContext(`JSON.stringify(computeWoFlat().map(x => x.b.id + '-' + x.eIdx + '-' + x.sIdx))`, ctx));
    assert.deepEqual(flatStraight, ['A-0-0', 'A-0-1', 'A-1-0', 'A-1-1', 'B-0-0', 'B-0-1']);

    const straightVisited = [];
    const straightPeeked = [];
    for (let i = 0; i < flatStraight.length; i++) {
      straightVisited.push(vm.runInContext(`getFullWorkoutPlan()[wo.blockIdx].id + '-' + wo.exIdx + '-' + wo.setIdx`, ctx));
      straightPeeked.push(JSON.parse(vm.runInContext(`JSON.stringify(peekNextStep())`, ctx)));
      vm.runInContext(`advanceStep()`, ctx);
    }
    assert.deepEqual(straightVisited, flatStraight);
    assert.equal(straightPeeked[1].label, 'Set 1 — Easy Warmup');
    assert.equal(straightPeeked[1].exName, 'Ex A2');
    assert.equal(straightPeeked[3].blockId, 'B');
    assert.equal(straightPeeked[5], null);

    vm.runInContext(`wo.blockIdx = 2; wo.exIdx = 0; wo.setIdx = 0; woPrev();`, ctx);
    assert.equal(vm.runInContext(`wo.blockIdx + '-' + wo.exIdx + '-' + wo.setIdx`, ctx), '0-1-1');
  });

  it('clamps adjustRest(-15) under 5s, returns 0 cal for 0 sets, and excludes timed entries from volume', () => {
    const { ctx } = setupAppSandbox(F1_SCRIPTS);
    const now = Date.now();
    vm.runInContext(`wo.restEndTime = ${now + 3000}; adjustRest(-15);`, ctx);
    assert.ok(vm.runInContext(`wo.restEndTime`, ctx) <= now + 3000);
    assert.ok(vm.runInContext(`wo.restSecsLeft`, ctx) <= 3);

    vm.runInContext(`
      userProfile = { height: 175, age: 25, gender: 'male', activity: 'moderate' };
      weights = [{ date: getLocalDateStr(), val: 75 }];
      wo.log = {
        'A-A1-0': { weight: 20, reps: 10, exName: 'Squat', timed: false },
        'B-B1-0': { weight: 10, reps: 60, exName: 'Plank', timed: true },
      };
      wo.startTime = Date.now() - 1800000;
    `, ctx);

    const zero = JSON.parse(vm.runInContext(`JSON.stringify(calcWorkoutCalories(30, 0))`, ctx));
    assert.equal(zero.total, 0);
    assert.equal(zero.net, 0);

    const cal = JSON.parse(vm.runInContext(`JSON.stringify(calcWorkoutCalories(30, 2))`, ctx));
    assert.ok(cal.breakdown.includes('Volume load:</strong> 200 kg'), `Expected 200 kg volume load, got: ${cal.breakdown}`);

    vm.runInContext(`finishWorkout();`, ctx);
    assert.equal(vm.runInContext(`wo.finishedData.totalVolume`, ctx), 200);
  });

  it('rolls over and clamps addWater() and includes Sunday in renderCardioPlan()', () => {
    const { ctx, getEl } = setupAppSandbox(F1_SCRIPTS);
    vm.runInContext(`waterLog = { date: '2020-01-01', ml: 1500 }; addWater(250);`, ctx);
    assert.equal(vm.runInContext(`waterLog.date`, ctx), ctx.getLocalDateStr());
    assert.equal(vm.runInContext(`waterLog.ml`, ctx), 250);

    vm.runInContext(`addWater(-500);`, ctx);
    assert.equal(vm.runInContext(`waterLog.ml`, ctx), 0);

    vm.runInContext(`userProfile = { schedule: [0, 2, 4], cardioFocus: 'strength' }; renderCardioPlan();`, ctx);
    assert.ok(getEl('cardio-plan-preview').innerHTML.includes('Sun:'));
  });
});

describe('F2 Nutrition & Quick Log (js/nutrition.js, js/quicklog.js)', () => {
  const F2_SCRIPTS = [
    'js/data.js', 'js/state.js', 'js/progression.js', 'js/routines.js',
    'js/workout.js', 'js/ui.js', 'js/nutrition.js', 'js/quicklog.js',
  ];

  it('parseGramsFromText ignores non-gram words starting with g and parses valid gram amounts', () => {
    const { ctx } = setupAppSandbox(F2_SCRIPTS);
    assert.equal(ctx.parseGramsFromText('1 glass milk'), null);
    assert.equal(ctx.parseGramsFromText('2 grilled chicken'), null);
    assert.equal(ctx.parseGramsFromText('200g chicken'), 200);
    assert.equal(ctx.parseGramsFromText('150 grams rice'), 150);
  });

  it('normalizes AI recipe ranges, renders safe >100% calorie bars, and colors sodium_mg as an upper limit', () => {
    const { ctx, getEl } = setupAppSandbox(F2_SCRIPTS);
    const recipe = JSON.parse(JSON.stringify(ctx.normalizeAIRecipe({
      name: 'Bowl',
      kcal: '400-500 kcal',
      protein: '30g',
      carbs: '40g',
      fat: '10g',
      ingredients: [{ item: 'Chicken', grams: '150-200g' }],
      steps: ['Cook'],
    })));
    assert.equal(recipe.ingredients[0][1], 150);
    assert.equal(recipe.kcal, 400);

    vm.runInContext(`
      userGoals.calTarget = 1000;
      calorieLog = {};
      calorieLog[getLocalDateStr()] = [{ name: 'Meal', calories: 1500 }];
      renderCalorieTracker();
    `, ctx);
    const html = getEl('cal-tracker-content').innerHTML;
    assert.equal(html.includes('NaN'), false);
    assert.ok(html.includes('150%'));
    assert.ok(html.includes('width:100%;background:var(--red)'));

    const sodiumHigh = ctx.renderMicronutrientValues({ sodium_mg: 2500 });
    assert.ok(sodiumHigh.includes('color:var(--red)'));
    const sodiumLow = ctx.renderMicronutrientValues({ sodium_mg: 1800 });
    assert.ok(sodiumLow.includes('color:var(--green)'));
  });

  it('getQuickFoods keeps latest case-insensitive portion and quickLogSet updates checklist without clobbering newer PR on undo', () => {
    const toasts = [];
    const { ctx, getEl } = setupAppSandbox(F2_SCRIPTS);
    ctx.showUndoToast = (msg, undo) => toasts.push({ msg, undo });

    vm.runInContext(`
      favoriteFoods = [];
      const dNew = new Date(); dNew.setDate(dNew.getDate() - 1);
      const dOld = new Date(); dOld.setDate(dOld.getDate() - 4);
      calorieLog = {};
      calorieLog[dateToStableStr(dNew)] = [{ name: 'oats', calories: 260, protein: 9, carbs: 42, fat: 5, grams: 65 }];
      calorieLog[dateToStableStr(dOld)] = [{ name: 'Oats', calories: 150, protein: 5, carbs: 27, fat: 3, grams: 40 }];
    `, ctx);
    const qf = JSON.parse(JSON.stringify(ctx.getQuickFoods()));
    assert.equal(qf.length, 1);
    assert.equal(qf[0].grams, 65);
    assert.equal(qf[0].kcal, 260);

    vm.runInContext(`
      qlActiveExercise = 'Bench Press';
      sessions = [];
      prs = {};
      checklist = { _date: getLocalDateStr(), workout: false };
    `, ctx);
    getEl('ql-set-weight').value = '60';
    getEl('ql-set-reps').value = '10';
    ctx.quickLogSet();
    assert.equal(vm.runInContext(`checklist.workout`, ctx), true);
    assert.equal(vm.runInContext(`prs['Bench Press'].weight`, ctx), 60);

    // Simulate a newer unrelated PR recorded before Undo
    vm.runInContext(`prs['Bench Press'] = { weight: 80, date: getLocalDateStr() };`, ctx);
    toasts[0].undo();
    assert.equal(vm.runInContext(`prs['Bench Press'].weight`, ctx), 80);
    assert.equal(vm.runInContext(`checklist.workout`, ctx), false);
  });
});

describe('F3 Routines, Express & Reminders (js/routines.js, js/express.js, js/reminders.js)', () => {
  const F3_SCRIPTS = [
    'js/data.js', 'js/state.js', 'js/progression.js', 'js/routines.js',
    'js/workout.js', 'js/ui.js', 'js/express.js', 'js/reminders.js',
  ];

  it('adaptiveEquipment ignores cardio-only and routineFromTemplate handles empty, overflow, renames, and metadata-only overrides', () => {
    const { ctx } = setupAppSandbox(F3_SCRIPTS);
    vm.runInContext(`userProfile = { equipment: ['cardio'] };`, ctx);
    assert.equal(ctx.adaptiveEquipment(), null);

    assert.equal(ctx.routineFromTemplate({ name: 'Empty', plan: [] }, 'home'), null);
    assert.equal(ctx.routineFromTemplate({ name: 'NoEx', plan: [{ name: 'A', exercises: [] }] }, 'home'), null);

    const packed = JSON.parse(JSON.stringify(ctx.routineFromTemplate({
      name: 'Overflow',
      plan: [{
        name: 'Block A Custom',
        exercises: [
          { name: 'Dumbbell Goblet Squat', reps: '12–15' },
          'Custom Calf Move',
          'Overflow Move',
        ],
      }],
    }, 'home')));

    // Same name + reps override: do not write empty muscle/tips
    assert.equal(packed.swaps.A1.name, 'Dumbbell Goblet Squat');
    assert.equal(packed.swaps.A1.reps, '12–15');
    assert.equal('muscle' in packed.swaps.A1, false);
    assert.equal('tips' in packed.swaps.A1, false);

    // String-only rename: explicitly clear muscle/tips so base-slot text does not leak
    assert.equal(packed.swaps.A2.name, 'Custom Calf Move');
    assert.equal(packed.swaps.A2.muscle, '');
    assert.equal(packed.swaps.A2.tips, '');

    // Overflow from Block A (capacity 2) wraps into Block B
    assert.equal(packed.swaps.B1.name, 'Overflow Move');
  });

  it('normalizeAIWorkout preserves explicit defaultMode only when provided and routineFromGenerated keeps restCap unset when mode is null', () => {
    const { ctx } = setupAppSandbox(F3_SCRIPTS);
    const raw = { name: 'Chat Plan', blocks: [{ name: 'B1', exercises: [{ name: 'Push-Up' }] }] };

    const chatWorkout = JSON.parse(JSON.stringify(ctx.normalizeAIWorkout(raw)));
    assert.equal(chatWorkout.mode, null);

    const expressWorkout = JSON.parse(JSON.stringify(ctx.normalizeAIWorkout(raw, '15')));
    assert.equal(expressWorkout.mode, '15');

    vm.runInContext(`trainingLevel = 'master';`, ctx);
    const routine = JSON.parse(JSON.stringify(ctx.routineFromGenerated(chatWorkout, 'chat-1', 'Chat Plan')));
    assert.equal(routine.level, 'master');
    assert.equal(routine.restCap, undefined);
  });

  it('reminderSlotsFor skips inverted water windows and runReminderCheck avoids idle storage writes', () => {
    const { ctx } = setupAppSandbox(F3_SCRIPTS);
    vm.runInContext(`
      reminderPrefs = normalizeReminders({
        enabled: true,
        workout: { on: false },
        water: { on: true, start: '22:00', end: '08:00', every: 60 },
        meals: { on: false },
        weighin: { on: false },
        sleep: { on: false },
      });
    `, ctx);
    assert.equal(ctx.reminderSlotsFor(new Date()).filter(s => s.kind === 'water').length, 0);

    const today = ctx.getLocalDateStr();
    ctx.localStorage.setItem('fitdash_reminder_log', JSON.stringify({ date: today, fired: {}, snooze: {} }));
    let reminderWrites = 0;
    const origSave = ctx.save;
    ctx.save = (k, v) => {
      if (k === 'fitdash_reminder_log') reminderWrites++;
      return origSave(k, v);
    };
    ctx.runReminderCheck();
    assert.equal(reminderWrites, 0);
  });
});

describe('Theme Engine (js/theme-engine.js)', () => {
  function setupThemeEngine() {
    const ctx = loadScripts(createFitDashSandbox(), ['js/state.js', 'js/theme-engine.js']);
    return ctx;
  }

  it('extractPaletteFromPixels filters transparent/neutral pixels, separates hues by >= 26deg, and falls back on monochrome', () => {
    const ctx = setupThemeEngine();

    // Monochrome + transparent + near-black + near-white -> clean fallback palette
    const mono = new Uint8ClampedArray([
      128, 128, 128, 255, // gray
      10,  10,  10,  255, // near-black
      250, 250, 250, 255, // near-white
      255, 0,   0,   64,  // transparent
    ]);
    assert.deepEqual(
      Array.from(ctx.extractPaletteFromPixels(mono, 4, 1)),
      ['#6366f1', '#64748b', '#06b6d4']
    );

    // Multi-color image including a duplicate near-red and a transparent pixel
    const vivid = new Uint8ClampedArray([
      230, 57,  70,  255, // crimson
      235, 60,  72,  255, // close crimson (should merge / skip)
      6,   182, 212, 255, // cyan
      16,  185, 129, 255, // emerald
      245, 158, 11,  255, // amber
      99,  102, 241, 255, // indigo
      180, 180, 180, 255, // gray (filtered)
      255, 0,   255, 0,   // transparent (filtered)
    ]);
    const swatches = Array.from(ctx.extractPaletteFromPixels(vivid, 8, 1));
    assert.equal(swatches.length, 5);
    const hues = swatches.map(hex => {
      const rgb = ctx.hexToRgb(hex);
      return ctx.rgbToHsl(rgb.r, rgb.g, rgb.b).h;
    });
    for (let i = 0; i < hues.length; i++) {
      for (let j = i + 1; j < hues.length; j++) {
        const diff = Math.abs(hues[i] - hues[j]);
        assert.ok(Math.min(diff, 360 - diff) >= 26, `Expected >=26deg separation, got ${Math.min(diff, 360 - diff)}`);
      }
    }
  });

  it('buildThemeTokens guarantees >= 4.5 contrast against card and optimal --accent-fg across extreme colors', () => {
    const ctx = setupThemeEngine();
    for (const hex of ['#000000', '#ffffff', '#ffff00', '#6366f1']) {
      for (const mode of ['dark', 'light']) {
        const built = ctx.buildThemeTokens(hex, mode, { hasWallpaper: false });
        const cardContrast = ctx.contrastRatio(built.accent, built.tokens['--card']);
        assert.ok(cardContrast >= 4.5, `${hex} in ${mode} mode had card contrast ${cardContrast}`);

        const whiteContrast = ctx.contrastRatio(built.accent, '#ffffff');
        const darkContrast = ctx.contrastRatio(built.accent, '#0b0d13');
        const expectedFg = whiteContrast >= darkContrast ? '#ffffff' : '#0b0d13';
        assert.equal(built.accentFg, expectedFg);
        assert.equal(built.tokens['--accent-fg'], expectedFg);
      }
    }
  });

  it('buildThemeTokens emits translucent rgba surfaces and scrim when hasWallpaper is true and solid/transparent otherwise', () => {
    const ctx = setupThemeEngine();

    const withWp = ctx.buildThemeTokens('#6366f1', 'dark', { hasWallpaper: true, scrimOpacity: 0.72 });
    for (const token of ['--card', '--card2', '--surface', '--nav-bg', '--wallpaper-scrim']) {
      assert.match(withWp.tokens[token], /^rgba\(/, `Expected rgba for ${token} with wallpaper`);
    }

    const withoutWp = ctx.buildThemeTokens('#6366f1', 'light', { hasWallpaper: false, scrimOpacity: 0.72 });
    for (const token of ['--card', '--card2', '--surface']) {
      assert.match(withoutWp.tokens[token], /^#[0-9a-f]{6}$/i, `Expected solid hex for ${token} without wallpaper`);
    }
    assert.equal(withoutWp.tokens['--wallpaper-scrim'], 'transparent');
  });

  it('selectThemePreset, selectThemeAccent, and setWallpaperScrim validate/clamp and persist to fitdash_custom_theme', () => {
    const ctx = setupThemeEngine();

    assert.equal(ctx.selectThemePreset('invalid-preset'), false);
    assert.equal(ctx.selectThemePreset('cyan'), true);
    let stored = JSON.parse(ctx.localStorage.getItem('fitdash_custom_theme'));
    assert.equal(stored.preset, 'cyan');
    assert.equal(stored.accent, '#06b6d4');

    assert.equal(ctx.selectThemeAccent('not-a-hex'), false);
    assert.equal(ctx.selectThemeAccent('#14B8A6'), true);
    stored = JSON.parse(ctx.localStorage.getItem('fitdash_custom_theme'));
    assert.equal(stored.accent, '#14b8a6');
    assert.equal(stored.preset, 'photo');

    assert.equal(ctx.setWallpaperScrim(0.1), 0.25);
    assert.equal(ctx.setWallpaperScrim(0.99), 0.90);
    assert.equal(ctx.setWallpaperScrim(0.68), 0.68);
    stored = JSON.parse(ctx.localStorage.getItem('fitdash_custom_theme'));
    assert.equal(stored.scrimOpacity, 0.68);
  });

  it('analyzePaletteFromPixels favors vivid cyan/gold accents over a 90% muddy dark slate background', () => {
    const ctx = setupThemeEngine();
    const rgba = new Uint8ClampedArray(100 * 4);
    let idx = 0;
    const push = (r, g, b, count) => {
      for (let i = 0; i < count; i++) {
        rgba[idx++] = r;
        rgba[idx++] = g;
        rgba[idx++] = b;
        rgba[idx++] = 255;
      }
    };
    push(40, 47, 58, 90);    // 90% low-saturation dark slate (s ≈ 0.18)
    push(0, 212, 255, 6);    // 6% vivid cyan (#00d4ff)
    push(245, 183, 0, 4);    // 4% vivid gold (#f5b700)

    const result = ctx.analyzePaletteFromPixels(rgba, 10, 10);
    assert.ok(result.swatches.length >= 2);
    const a1Rgb = ctx.hexToRgb(result.accent);
    const a1Hsl = ctx.rgbToHsl(a1Rgb.r, a1Rgb.g, a1Rgb.b);
    const a2Rgb = ctx.hexToRgb(result.accent2);
    const a2Hsl = ctx.rgbToHsl(a2Rgb.r, a2Rgb.g, a2Rgb.b);
    assert.ok(a1Hsl.s > 0.7, `Expected vivid primary saturation, got ${a1Hsl.s}`);
    assert.ok(a1Hsl.h >= 180 && a1Hsl.h <= 205, `Expected cyan primary hue, got ${a1Hsl.h}`);
    assert.ok(a2Hsl.s > 0.7, `Expected vivid secondary saturation, got ${a2Hsl.s}`);
    assert.ok(a2Hsl.h >= 35 && a2Hsl.h <= 58, `Expected gold secondary hue, got ${a2Hsl.h}`);
    assert.match(result.surfaceHex, /^#[0-9a-f]{6}$/i);
  });

  it('buildThemeTokens emits multi-tone tokens, enforces contrast on accent2, and scales saturation by intensity', () => {
    const ctx = setupThemeEngine();
    for (const mode of ['dark', 'light']) {
      for (const secondaryHex of ['#000000', '#ffffff', '#ffff00', '#06b6d4']) {
        const built = ctx.buildThemeTokens('#6366f1', mode, {
          hasWallpaper: false,
          secondaryHex,
          surfaceHex: '#1e293b',
          intensity: 'vivid',
        });
        for (const token of ['--accent2', '--accent2-dim', '--accent-grad', '--accent-glow', '--card-border']) {
          assert.ok(built.tokens[token], `Missing token ${token} in ${mode} mode`);
        }
        assert.match(built.tokens['--accent-grad'], /^linear-gradient\(135deg, /);
        const a2Contrast = ctx.contrastRatio(built.accent2, built.tokens['--card']);
        assert.ok(a2Contrast >= 4.5, `${secondaryHex} in ${mode} mode had accent2 contrast ${a2Contrast}`);
      }

      const subtle = ctx.buildThemeTokens('#6366f1', mode, { hasWallpaper: false, intensity: 'subtle' });
      const balanced = ctx.buildThemeTokens('#6366f1', mode, { hasWallpaper: false, intensity: 'balanced' });
      const vivid = ctx.buildThemeTokens('#6366f1', mode, { hasWallpaper: false, intensity: 'vivid' });
      const satOf = hex => {
        const c = ctx.hexToRgb(hex);
        return ctx.rgbToHsl(c.r, c.g, c.b).s;
      };
      assert.ok(
        satOf(subtle.tokens['--card']) < satOf(balanced.tokens['--card']) &&
        satOf(balanced.tokens['--card']) < satOf(vivid.tokens['--card']),
        `Expected card saturation subtle < balanced < vivid in ${mode} mode`
      );
      assert.equal(subtle.tokens['--card-border'], subtle.tokens['--border']);
      assert.match(balanced.tokens['--card-border'], /^rgba\(/);
      assert.match(vivid.tokens['--card-border'], /^rgba\(/);
    }
  });

  it('setThemeIntensity validates values and normalizeCustomTheme upgrades legacy saved objects cleanly', () => {
    // Legacy photo record missing accent2, surfaceHex, and intensity
    const photoSandbox = createFitDashSandbox();
    photoSandbox.localStorage.setItem('fitdash_custom_theme', JSON.stringify({
      preset: 'photo',
      accent: '#00d4ff',
      swatches: ['#00d4ff', '#f5b700'],
      hasWallpaper: false,
      scrimOpacity: 0.74,
    }));
    loadScripts(photoSandbox, ['js/state.js', 'js/theme-engine.js']);
    const upgradedPhoto = vm.runInContext('customTheme', photoSandbox);
    assert.equal(upgradedPhoto.intensity, 'vivid');
    assert.equal(upgradedPhoto.accent2, '#f5b700');
    assert.equal(upgradedPhoto.surfaceHex, null);

    // Legacy preset record missing accent2, surfaceHex, and intensity
    const presetSandbox = createFitDashSandbox();
    presetSandbox.localStorage.setItem('fitdash_custom_theme', JSON.stringify({
      preset: 'amber',
      accent: '#f59e0b',
      swatches: [],
      hasWallpaper: false,
      scrimOpacity: 0.60,
    }));
    loadScripts(presetSandbox, ['js/state.js', 'js/theme-engine.js']);
    const upgradedPreset = vm.runInContext('customTheme', presetSandbox);
    assert.equal(upgradedPreset.intensity, 'balanced');
    assert.equal(upgradedPreset.accent2, '#f97316');
    assert.equal(upgradedPreset.surfaceHex, null);

    assert.equal(presetSandbox.setThemeIntensity('extreme'), false);
    assert.equal(presetSandbox.setThemeIntensity('vivid'), true);
    assert.equal(JSON.parse(presetSandbox.localStorage.getItem('fitdash_custom_theme')).intensity, 'vivid');
    assert.equal(presetSandbox.setThemeIntensity('subtle'), true);
    assert.equal(JSON.parse(presetSandbox.localStorage.getItem('fitdash_custom_theme')).intensity, 'subtle');
  });

  it('buildThemeTokens elevates Light Mode cards above background while preserving subtle < balanced < vivid saturation', () => {
    const ctx = setupThemeEngine();
    const lumOf = hex => {
      const { r, g, b } = ctx.hexToRgb(hex);
      return ctx.relativeLuminance(r, g, b);
    };
    const satOf = hex => {
      const { r, g, b } = ctx.hexToRgb(hex);
      return ctx.rgbToHsl(r, g, b).s;
    };

    const cases = [
      { label: 'default Reprix indigo', accent: '#6366f1', opts: {} },
      { label: 'dark slate surface', accent: '#6366f1', opts: { surfaceHex: '#1e293b' } },
      { label: 'emerald preset', accent: '#10b981', opts: { secondaryHex: '#06b6d4' } },
      { label: 'amber warm surface', accent: '#f59e0b', opts: { surfaceHex: '#78350f', secondaryHex: '#f97316' } },
      { label: 'crimson surface', accent: '#e63946', opts: { surfaceHex: '#7f1d1d', secondaryHex: '#ff6b35' } },
    ];

    for (const { label, accent, opts } of cases) {
      const byIntensity = {};
      for (const intensity of ['subtle', 'balanced', 'vivid']) {
        const built = ctx.buildThemeTokens(accent, 'light', {
          ...opts,
          hasWallpaper: false,
          intensity,
        });
        byIntensity[intensity] = built;

        const { '--surface': surfaceHex, '--card': cardHex, '--bg': bgHex, '--card2': card2Hex } = built.tokens;
        const surfaceLum = lumOf(surfaceHex);
        const cardLum = lumOf(cardHex);
        const bgLum = lumOf(bgHex);
        const card2Lum = lumOf(card2Hex);

        assert.ok(
          cardLum > bgLum,
          `Expected Light Mode --card (${cardHex}, L=${cardLum}) > --bg (${bgHex}, L=${bgLum}) for ${label} [${intensity}]`
        );
        assert.ok(
          surfaceLum > cardLum && cardLum > bgLum && bgLum > card2Lum,
          `Expected Light Mode luminance --surface (${surfaceLum}) > --card (${cardLum}) > --bg (${bgLum}) > --card2 (${card2Lum}) for ${label} [${intensity}]`
        );
      }

      const subtleSat = satOf(byIntensity.subtle.tokens['--card']);
      const balancedSat = satOf(byIntensity.balanced.tokens['--card']);
      const vividSat = satOf(byIntensity.vivid.tokens['--card']);
      assert.ok(
        subtleSat < balancedSat && balancedSat < vividSat,
        `Expected Light Mode card saturation subtle (${subtleSat}) < balanced (${balancedSat}) < vivid (${vividSat}) for ${label}`
      );
    }
  });

  it('buildThemeTokens handles Light Mode wallpaper translucency, softer gradient scrim, and >= 4.5 worst-case contrast over #0b0d13', () => {
    const ctx = setupThemeEngine();
    const parseRgba = val => {
      const m = /^rgba\(\s*(\d+)\s*,\s*(\d+)\s*,\s*(\d+)\s*,\s*([0-9.]+)\s*\)$/.exec(val);
      assert.ok(m, `Expected rgba(...) token, got ${val}`);
      return { r: Number(m[1]), g: Number(m[2]), b: Number(m[3]), a: Number(m[4]) };
    };

    const lightWp = ctx.buildThemeTokens('#6366f1', 'light', { hasWallpaper: true, scrimOpacity: 0.72 });
    const darkWp = ctx.buildThemeTokens('#6366f1', 'dark', { hasWallpaper: true, scrimOpacity: 0.72 });

    for (const token of ['--surface', '--card', '--card2', '--nav-bg', '--hero-start', '--hero-end', '--wallpaper-scrim', '--wallpaper-scrim-end']) {
      const parsed = parseRgba(lightWp.tokens[token]);
      assert.ok(parsed.a > 0 && parsed.a < 1, `Expected translucent alpha for Light Mode ${token}, got ${lightWp.tokens[token]}`);
      const darkParsed = parseRgba(darkWp.tokens[token]);
      assert.ok(darkParsed.a > 0 && darkParsed.a < 1, `Expected translucent alpha for Dark Mode ${token}, got ${darkWp.tokens[token]}`);
    }

    const lightCardAlpha = parseRgba(lightWp.tokens['--card']).a;
    assert.ok(lightCardAlpha >= 0.90, `Expected Light Mode wallpaper --card alpha >= 0.90, got ${lightCardAlpha}`);
    assert.equal(lightCardAlpha, 0.91);

    const lightScrimAlpha = parseRgba(lightWp.tokens['--wallpaper-scrim']).a;
    const darkScrimAlpha = parseRgba(darkWp.tokens['--wallpaper-scrim']).a;
    assert.ok(
      lightScrimAlpha < darkScrimAlpha,
      `Expected softer Light Mode --wallpaper-scrim alpha (${lightScrimAlpha}) than Dark Mode (${darkScrimAlpha})`
    );
    const lightScrimEndAlpha = parseRgba(lightWp.tokens['--wallpaper-scrim-end']).a;
    const darkScrimEndAlpha = parseRgba(darkWp.tokens['--wallpaper-scrim-end']).a;
    assert.ok(
      lightScrimEndAlpha < darkScrimEndAlpha,
      `Expected softer Light Mode --wallpaper-scrim-end alpha (${lightScrimEndAlpha}) than Dark Mode (${darkScrimEndAlpha})`
    );

    for (const mode of ['light', 'dark']) {
      const noWp = ctx.buildThemeTokens('#6366f1', mode, { hasWallpaper: false, scrimOpacity: 0.72 });
      for (const token of ['--surface', '--card', '--card2', '--hero-start', '--hero-end']) {
        assert.match(noWp.tokens[token], /^#[0-9a-f]{6}$/i, `Expected solid hex for ${token} in ${mode} mode without wallpaper`);
      }
      assert.equal(noWp.tokens['--wallpaper-scrim'], 'transparent');
      assert.equal(noWp.tokens['--wallpaper-scrim-end'], 'transparent');
    }

    const testColors = ['#6366f1', '#06b6d4', '#f59e0b', '#ffffff', '#ffff00', '#000000'];
    for (const intensity of ['subtle', 'balanced', 'vivid']) {
      for (const surfaceHex of [null, '#1e293b']) {
        for (let i = 0; i < testColors.length; i++) {
          const accentHex = testColors[i];
          const secondaryHex = testColors[(i + 1) % testColors.length];
          const solid = ctx.buildThemeTokens(accentHex, 'light', {
            hasWallpaper: false,
            secondaryHex,
            surfaceHex,
            intensity,
          });
          const built = ctx.buildThemeTokens(accentHex, 'light', {
            hasWallpaper: true,
            scrimOpacity: 0.72,
            secondaryHex,
            surfaceHex,
            intensity,
          });

          const cardRgba = parseRgba(built.tokens['--card']);
          const solidCard = solid.tokens['--card'];
          assert.equal(ctx.rgbToHex(cardRgba.r, cardRgba.g, cardRgba.b), solidCard);

          const worstCaseCard = ctx._blendHexOver(solidCard, '#0b0d13', cardRgba.a);
          assert.match(worstCaseCard, /^#[0-9a-f]{6}$/);
          assert.equal(built.tokens['--accent'], built.accent);
          assert.equal(built.tokens['--accent2'], built.accent2);

          const accentContrast = ctx.contrastRatio(built.accent, worstCaseCard);
          const accent2Contrast = ctx.contrastRatio(built.accent2, worstCaseCard);
          assert.ok(
            accentContrast >= 4.5,
            `Light+wallpaper accent ${accentHex}->${built.accent} had contrast ${accentContrast} against worst-case card ${worstCaseCard} [${intensity}]`
          );
          assert.ok(
            accent2Contrast >= 4.5,
            `Light+wallpaper accent2 ${secondaryHex}->${built.accent2} had contrast ${accent2Contrast} against worst-case card ${worstCaseCard} [${intensity}]`
          );
        }
      }
    }
  });

  it('buildThemeTokens guarantees Dark+Wallpaper worst-case bright-photo contrast, muted WCAG AA parity, and vignette/hairline tokens', () => {
    const ctx = setupThemeEngine();
    const parseRgba = val => {
      const m = /^rgba\(\s*(\d+)\s*,\s*(\d+)\s*,\s*(\d+)\s*,\s*([0-9.]+)\s*\)$/.exec(val);
      assert.ok(m, `Expected rgba(...) token, got ${val}`);
      return { r: Number(m[1]), g: Number(m[2]), b: Number(m[3]), a: Number(m[4]) };
    };

    // Dark + Wallpaper worst-case bright-photo contrast at min scrim (0.25) and default scrim (0.56)
    const extremeAccents = ['#000000', '#ffffff', '#6366f1', '#06b6d4', '#f59e0b', '#e63946'];
    for (const scrimOpacity of [0.25, 0.56]) {
      for (let i = 0; i < extremeAccents.length; i++) {
        const accent = extremeAccents[i];
        const secondary = extremeAccents[(i + 1) % extremeAccents.length];
        const built = ctx.buildThemeTokens(accent, 'dark', {
          hasWallpaper: true,
          scrimOpacity,
          secondaryHex: secondary,
          intensity: 'vivid',
        });
        const cardRgba = parseRgba(built.tokens['--card']);
        const cardHex = ctx.rgbToHex(cardRgba.r, cardRgba.g, cardRgba.b);
        const scrimmedWhite = ctx._blendHexOver(built.tokens['--bg'], '#ffffff', scrimOpacity);
        const worstDarkCard = ctx._blendHexOver(cardHex, scrimmedWhite, cardRgba.a);

        assert.ok(
          ctx.contrastRatio(built.accent, worstDarkCard) >= 4.5,
          `Dark+WP accent ${accent}->${built.accent} failed contrast at scrim ${scrimOpacity}`
        );
        assert.ok(
          ctx.contrastRatio(built.accent2, worstDarkCard) >= 4.5,
          `Dark+WP accent2 ${secondary}->${built.accent2} failed contrast at scrim ${scrimOpacity}`
        );
        assert.ok(
          ctx.contrastRatio(built.tokens['--muted'], worstDarkCard) >= 4.5,
          `Dark+WP --muted ${built.tokens['--muted']} failed contrast at scrim ${scrimOpacity}`
        );
      }
    }

    // Muted text WCAG AA parity across Dark & Light modes, all presets, and all 3 intensities
    const presets = JSON.parse(JSON.stringify(vm.runInContext('THEME_PRESETS', ctx)));
    for (const mode of ['dark', 'light']) {
      for (const intensity of ['subtle', 'balanced', 'vivid']) {
        for (const preset of Object.values(presets)) {
          const built = ctx.buildThemeTokens(preset.accent, mode, {
            hasWallpaper: false,
            secondaryHex: preset.accent2,
            intensity,
          });
          const mutedRatio = ctx.contrastRatio(built.tokens['--muted'], built.tokens['--card2']);
          const muted2Ratio = ctx.contrastRatio(built.tokens['--muted2'], built.tokens['--card2']);
          assert.ok(mutedRatio >= 4.5, `${preset.id} ${mode}/${intensity} --muted contrast ${mutedRatio} < 4.5`);
          assert.ok(muted2Ratio >= 5.5, `${preset.id} ${mode}/${intensity} --muted2 contrast ${muted2Ratio} < 5.5`);
        }
      }

      // --wallpaper-vignette & --card-hairline emission for hasWallpaper true vs false
      const wpOn = ctx.buildThemeTokens('#6366f1', mode, { hasWallpaper: true, scrimOpacity: 0.6 });
      assert.match(wpOn.tokens['--wallpaper-vignette'], /^rgba\(/);
      assert.match(wpOn.tokens['--card-hairline'], /^rgba\(/);

      const wpOff = ctx.buildThemeTokens('#6366f1', mode, { hasWallpaper: false, scrimOpacity: 0.6 });
      assert.equal(wpOff.tokens['--wallpaper-vignette'], 'transparent');
      assert.match(wpOff.tokens['--card-hairline'], /^rgba\(/);
    }
  });

  it('handles bright-photo ambient surface fallback, achromatic hue guard, and neon-clash avoidance', () => {
    const ctx = setupThemeEngine();

    // Bright sky-blue (94%, L~0.85, h~203deg) + small coral (6%, L~0.69) -> sky-blue ambient surfaceHex
    const rgba = new Uint8ClampedArray(100 * 4);
    let idx = 0;
    const push = (r, g, b, count) => {
      for (let i = 0; i < count; i++) {
        rgba[idx++] = r; rgba[idx++] = g; rgba[idx++] = b; rgba[idx++] = 255;
      }
    };
    push(185, 224, 248, 94);
    push(255, 111, 97, 6);

    const analyzed = ctx.analyzePaletteFromPixels(rgba, 10, 10);
    const surfRgb = ctx.hexToRgb(analyzed.surfaceHex);
    const surfHsl = ctx.rgbToHsl(surfRgb.r, surfRgb.g, surfRgb.b);
    assert.ok(surfHsl.h >= 190 && surfHsl.h <= 220, `Expected sky-blue surfaceHex hue in [190,220], got ${surfHsl.h}`);

    // NaN dimensions guard falls back cleanly
    assert.deepEqual(Array.from(ctx.extractPaletteFromPixels(rgba, NaN, 10)), ['#6366f1', '#64748b', '#06b6d4']);

    // Achromatic hue guard: #000000 and #ffffff never drift to red (h < 30 or h > 330)
    for (const achromatic of ['#000000', '#ffffff']) {
      for (const mode of ['dark', 'light']) {
        const built = ctx.buildThemeTokens(achromatic, mode, { hasWallpaper: false, intensity: 'vivid' });
        const cardRgb = ctx.hexToRgb(built.tokens['--card']);
        const cardHsl = ctx.rgbToHsl(cardRgb.r, cardRgb.g, cardRgb.b);
        assert.ok(cardHsl.h >= 200 && cardHsl.h <= 245, `${achromatic} in ${mode} mode drifted to hue ${cardHsl.h}`);
      }
    }

    // Neon-clash avoidance in pickSecondarySwatch & cool slate fallback in deriveAnalogousAccent2
    assert.equal(ctx.pickSecondarySwatch('#00ff44', ['#00ff44', '#ff00bb', '#00ccff']), '#00ccff');
    const grayA2 = ctx.deriveAnalogousAccent2('#808080');
    const grayRgb = ctx.hexToRgb(grayA2);
    const grayHsl = ctx.rgbToHsl(grayRgb.r, grayRgb.g, grayRgb.b);
    assert.ok(grayHsl.h >= 190 && grayHsl.h <= 230, `Expected cool slate hue for #808080 accent2, got ${grayHsl.h}`);
  });
});

describe('Health Connect Patcher (scripts/patch-android-health.mjs)', () => {
  it('patchManifestXml injects all 6 read-only permissions, queries, rationale filter, and ViewPermissionUsageActivity idempotently', () => {
    const baseManifest = [
      '<?xml version="1.0" encoding="utf-8"?>',
      '<manifest xmlns:android="http://schemas.android.com/apk/res/android">',
      '    <application android:label="Reprix">',
      '        <activity android:name=".MainActivity" android:exported="true">',
      '            <intent-filter>',
      '                <action android:name="android.intent.action.MAIN" />',
      '            </intent-filter>',
      '        </activity>',
      '    </application>',
      '</manifest>',
    ].join('\n');

    const once = patchManifestXml(baseManifest);
    for (const perm of [
      'android.permission.health.READ_STEPS',
      'android.permission.health.READ_ACTIVE_CALORIES_BURNED',
      'android.permission.health.READ_EXERCISE',
      'android.permission.health.READ_SLEEP',
      'android.permission.health.READ_WEIGHT',
      'android.permission.health.READ_BODY_FAT',
    ]) {
      assert.ok(once.includes(`<uses-permission android:name="${perm}" />`), `Missing ${perm}`);
    }
    assert.ok(once.includes('<queries>'), 'Missing <queries>');
    assert.ok(once.includes('com.google.android.apps.healthdata'), 'Missing Health Connect package query');
    assert.ok(once.includes('androidx.health.ACTION_SHOW_PERMISSIONS_RATIONALE'), 'Missing rationale intent');
    assert.ok(once.includes('android:name="ViewPermissionUsageActivity"'), 'Missing ViewPermissionUsageActivity');
    assert.ok(once.includes('android.intent.action.VIEW_PERMISSION_USAGE'), 'Missing VIEW_PERMISSION_USAGE action');
    assert.ok(once.includes('android.intent.category.HEALTH_PERMISSIONS'), 'Missing HEALTH_PERMISSIONS category');

    const twice = patchManifestXml(once);
    assert.equal(twice, once, 'patchManifestXml must be idempotent');
  });

  it('patchVariablesGradle bumps minSdkVersion from 24 to 26 and leaves 26/28 unchanged', () => {
    assert.equal(
      patchVariablesGradle('ext {\n    minSdkVersion = 24\n}'),
      'ext {\n    minSdkVersion = 26\n}'
    );
    assert.equal(
      patchVariablesGradle('ext {\n    minSdkVersion = 26\n}'),
      'ext {\n    minSdkVersion = 26\n}'
    );
    assert.equal(
      patchVariablesGradle('ext {\n    minSdkVersion = 28\n}'),
      'ext {\n    minSdkVersion = 28\n}'
    );
  });

  it('patchStringsXml injects health_connect_privacy_policy_url idempotently and throws without </resources>', () => {
    const baseStrings = [
      '<?xml version="1.0" encoding="utf-8"?>',
      '<resources>',
      '    <string name="app_name">Reprix</string>',
      '</resources>',
    ].join('\n');

    const once = patchStringsXml(baseStrings);
    assert.ok(
      once.includes(
        '<string name="health_connect_privacy_policy_url">https://sazid-abdullah.github.io/Reprix/privacy.html</string>'
      ),
      'Missing health_connect_privacy_policy_url string resource'
    );
    assert.equal(patchStringsXml(once), once, 'patchStringsXml must be idempotent');
    assert.throws(() => patchStringsXml('<resources><string name="app_name">Reprix</string>'), /<\/resources>/);
  });

  it('patchManifestXml injects the OAuth deep-link intent-filter inside MainActivity idempotently', () => {
    assert.equal(AUTH_DEEP_LINK_SCHEME, 'com.sazid.reprix');
    assert.equal(AUTH_DEEP_LINK_HOST, 'auth');

    const baseManifest = [
      '<?xml version="1.0" encoding="utf-8"?>',
      '<manifest xmlns:android="http://schemas.android.com/apk/res/android">',
      '    <application android:label="Reprix">',
      '        <activity android:name=".MainActivity" android:exported="true">',
      '            <intent-filter>',
      '                <action android:name="android.intent.action.MAIN" />',
      '            </intent-filter>',
      '        </activity>',
      '    </application>',
      '</manifest>',
    ].join('\n');

    const once = patchManifestXml(baseManifest);
    const mainActivityMatch = once.match(
      /<activity\b[^>]*android:name="\.MainActivity"[^>]*>([\s\S]*?)<\/activity>/
    );
    assert.ok(mainActivityMatch, 'Expected MainActivity element in patched manifest');
    const mainActivityBody = mainActivityMatch[1];

    const expectedDeepLinkBlock = [
      '            <intent-filter>',
      '                <action android:name="android.intent.action.VIEW" />',
      '                <category android:name="android.intent.category.DEFAULT" />',
      '                <category android:name="android.intent.category.BROWSABLE" />',
      '                <data android:scheme="com.sazid.reprix" android:host="auth" />',
      '            </intent-filter>',
    ].join('\n');
    assert.ok(
      mainActivityBody.includes(expectedDeepLinkBlock),
      'MainActivity must include VIEW/DEFAULT/BROWSABLE deep-link intent-filter for com.sazid.reprix://auth'
    );

    const twice = patchManifestXml(once);
    assert.equal(twice, once, 'patchManifestXml must remain strictly idempotent on second pass');
    assert.equal(
      (twice.match(/android:scheme="com\.sazid\.reprix"\s+android:host="auth"/g) || []).length,
      1,
      'OAuth deep-link <data> element must appear exactly once'
    );

    // Pre-existing deep-link <data> with reversed attributes must not be duplicated
    const prePatchedManifest = baseManifest.replace(
      '        </activity>',
      [
        '            <intent-filter>',
        '                <action android:name="android.intent.action.VIEW" />',
        '                <category android:name="android.intent.category.DEFAULT" />',
        '                <category android:name="android.intent.category.BROWSABLE" />',
        '                <data android:host="auth" android:scheme="com.sazid.reprix" />',
        '            </intent-filter>',
        '        </activity>',
      ].join('\n')
    );
    const afterPrePatched = patchManifestXml(prePatchedManifest);
    const prePatchedMainMatch = afterPrePatched.match(
      /<activity\b[^>]*android:name="\.MainActivity"[^>]*>([\s\S]*?)<\/activity>/
    );
    assert.ok(prePatchedMainMatch, 'Expected MainActivity in pre-patched manifest');
    assert.equal(
      (prePatchedMainMatch[1].match(/android\.intent\.action\.VIEW["']/g) || []).length,
      1,
      'Must not duplicate OAuth deep-link intent-filter when already present in MainActivity'
    );
    assert.equal(
      (prePatchedMainMatch[1].match(/android:scheme="com\.sazid\.reprix"/g) || []).length,
      1,
      'Must not duplicate com.sazid.reprix scheme inside MainActivity'
    );
    assert.equal(
      patchManifestXml(afterPrePatched),
      afterPrePatched,
      'Pre-patched manifest must remain idempotent'
    );
  });

  it('package.json declares @capacitor/app and @capacitor/browser in dependencies', () => {
    const pkg = JSON.parse(readFileSync(join(ROOT, 'package.json'), 'utf8'));
    assert.ok(pkg.dependencies, 'package.json must have a dependencies object');
    assert.match(
      pkg.dependencies['@capacitor/app'] || '',
      /^\^?8\./,
      'package.json dependencies must declare @capacitor/app v8'
    );
    assert.match(
      pkg.dependencies['@capacitor/browser'] || '',
      /^\^?8\./,
      'package.json dependencies must declare @capacitor/browser v8'
    );
  });
});

describe('Health Connect Sync Engine (js/health-sync.js)', () => {
  function setupHealthSync(extraGlobals = {}) {
    const elements = new Map();
    const ctx = createFitDashSandbox({
      cardioLog: [],
      sleepHistory: [],
      bodyComp: [],
      userProfile: { weight: 75 },
      userGoals: {},
      ...extraGlobals,
    });
    ctx.document.getElementById = (id) => {
      if (!elements.has(id)) elements.set(id, makeElementStub(id));
      return elements.get(id);
    };
    loadScripts(ctx, ['js/state.js', 'js/health-sync.js']);
    return { ctx, elements };
  }

  function localIso(year, monthIndex, day, hour = 8, minute = 0) {
    return new Date(year, monthIndex, day, hour, minute, 0, 0).toISOString();
  }

  it('falls back safely on web and hides #dash-health-wrap when disconnected with zero today metrics', async () => {
    const { ctx, elements } = setupHealthSync();
    assert.equal(ctx.getHealthPlugin(), null);

    const avail = await ctx.checkHealthAvailability();
    assert.equal(avail.available, false);
    assert.equal(avail.platform, 'web');

    ctx.renderHealthConnectUI();
    assert.equal(elements.get('dash-health-wrap').hidden, true);
    assert.match(elements.get('health-connect-status').textContent, /Reprix Android app/);
    for (const id of ['health-connect-btn', 'health-sync-btn', 'health-settings-btn', 'health-disconnect-btn']) {
      assert.equal(elements.get(id).style.display, 'none', `${id} should be hidden on web`);
    }
  });

  it('merges daily metrics, maps workouts accurately, deduplicates by hcId, and counts only current-week minutes', () => {
    const { ctx } = setupHealthSync();

    const dayIso = localIso(2026, 11, 19, 9, 0);
    const firstDaily = ctx.mergeHealthDailyMetrics(
      {},
      [{ startDate: dayIso, value: 6420.4 }],
      [{ startDate: dayIso, value: 385.6 }]
    );
    assert.equal(firstDaily.daysUpdated, 1);
    assert.deepEqual(
      { steps: firstDaily.daily['2026-12-19'].steps, activeCalories: firstDaily.daily['2026-12-19'].activeCalories },
      { steps: 6420, activeCalories: 386 }
    );
    const repeatDaily = ctx.mergeHealthDailyMetrics(
      firstDaily.daily,
      [{ startDate: dayIso, value: 6420 }],
      [{ startDate: dayIso, value: 386 }]
    );
    assert.equal(repeatDaily.daysUpdated, 0);

    // Filtered non-cardio workout types
    assert.equal(ctx.mapHealthWorkoutToCardio({ workoutType: 'strengthTraining', startDate: dayIso, duration: 1800 }, 1), null);
    assert.equal(ctx.mapHealthWorkoutToCardio({ workoutType: 'yoga', startDate: dayIso, duration: 1800 }, 2), null);

    // Running with distance -> 'run', without distance -> 'quick'
    const runWithDist = ctx.mapHealthWorkoutToCardio(
      { platformId: 'hc-run-1', workoutType: 'running', startDate: dayIso, duration: 1500, totalDistance: 5000 },
      10
    );
    assert.equal(runWithDist.type, 'run');
    assert.equal(runWithDist.distanceKm, 5);
    assert.equal(runWithDist.paceSecPerKm, 300);

    const runNoDist = ctx.mapHealthWorkoutToCardio(
      { platformId: 'hc-run-2', workoutType: 'running', startDate: dayIso, duration: 1200, totalDistance: 0 },
      11
    );
    assert.equal(runNoDist.type, 'quick');
    assert.equal(runNoDist.mins, 20);

    const curWeek = ctx.healthWeekKeyForDate('2026-12-19');
    const workouts = [
      { platformId: 'hc-skip-1', workoutType: 'strengthTraining', startDate: dayIso, duration: 2400 },
      { platformId: 'hc-skip-2', workoutType: 'yoga', startDate: dayIso, duration: 1800 },
      { platformId: 'hc-run-1', workoutType: 'running', startDate: dayIso, duration: 1500, totalDistance: 5000 },
      { platformId: 'hc-run-1', workoutType: 'running', startDate: dayIso, duration: 1500, totalDistance: 5000 },
      { platformId: 'hc-old-1', workoutType: 'cycling', startDate: localIso(2026, 10, 20, 7, 0), duration: 2400, totalDistance: 12000 },
    ];
    const merged = ctx.mergeHealthWorkouts([], workouts, curWeek);
    assert.equal(merged.addedCount, 2);
    assert.equal(merged.addedThisWeekMins, 25);

    const dedupedAgain = ctx.mergeHealthWorkouts(merged.cardioLog, workouts, curWeek);
    assert.equal(dedupedAgain.addedCount, 0);
    assert.equal(dedupedAgain.addedThisWeekMins, 0);
  });

  it('mergeHealthSleepSamples excludes awake/inBed, maps quality tokens, updates HC entries, and preserves manual entries', () => {
    const { ctx } = setupHealthSync();

    const makeStagedSample = (wakeDay, stageMins) => {
      const end = localIso(2026, 11, wakeDay, 7, 0);
      const start = localIso(2026, 11, wakeDay - 1, 23, 0);
      return {
        startDate: start,
        endDate: end,
        stages: stageMins.map(([stage, durationMinutes]) => ({
          stage,
          startDate: start,
          endDate: end,
          durationMinutes,
        })),
      };
    };

    const existing = [
      { date: '2026-12-15', bedtime: '23:30', wake: '06:30', hours: 7, quality: 'good' }, // manual (no hcId)
      { date: '2026-12-16', bedtime: '23:00', wake: '06:00', hours: 6, quality: 'ok', source: 'health-connect', hcId: 'hc-sleep-2026-12-16' },
    ];

    const samples = [
      makeStagedSample(15, [['deep', 300]]), // should NOT overwrite manual entry
      makeStagedSample(16, [['deep', 180], ['light', 210], ['rem', 90], ['awake', 40], ['inBed', 60]]), // 480m = 8h -> great (updates HC)
      makeStagedSample(17, [['asleep', 420], ['awake', 30]]), // 7h -> good
      makeStagedSample(18, [['light', 330], ['inBed', 45]]), // 5.5h -> ok
      makeStagedSample(19, [['deep', 240], ['awake', 90]]), // 4h -> poor
    ];

    const res = ctx.mergeHealthSleepSamples(existing, samples);
    assert.equal(res.addedCount, 3);
    assert.equal(res.updatedCount, 1);

    const byDate = new Map(JSON.parse(JSON.stringify(res.sleepHistory)).map(e => [e.date, e]));
    assert.equal(byDate.get('2026-12-15').hcId, undefined);
    assert.equal(byDate.get('2026-12-15').hours, 7);
    assert.equal(byDate.get('2026-12-16').hours, 8);
    assert.equal(byDate.get('2026-12-16').quality, 'great');
    assert.equal(byDate.get('2026-12-17').quality, 'good');
    assert.equal(byDate.get('2026-12-18').quality, 'ok');
    assert.equal(byDate.get('2026-12-19').quality, 'poor');
  });

  it('mergeHealthWeights and mergeHealthBodyFat validate bounds, compute lean/fat mass, and preserve manual entries', () => {
    const { ctx } = setupHealthSync();

    const existingWeights = [
      { date: '2026-12-18', val: 74.2 }, // manual (no hcId)
    ];
    const weightRes = ctx.mergeHealthWeights(existingWeights, [
      { startDate: localIso(2026, 11, 17, 7, 0), value: 20 }, // too low
      { startDate: localIso(2026, 11, 17, 7, 30), value: 350 }, // too high
      { startDate: localIso(2026, 11, 18, 8, 0), value: 76.0 }, // blocked by manual
      { startDate: localIso(2026, 11, 19, 8, 0), value: 75.0 }, // imported
    ]);
    assert.equal(weightRes.addedCount, 1);
    const wByDate = new Map(JSON.parse(JSON.stringify(weightRes.weights)).map(e => [e.date, e]));
    assert.equal(wByDate.get('2026-12-17'), undefined);
    assert.equal(wByDate.get('2026-12-18').val, 74.2);
    assert.equal(wByDate.get('2026-12-19').val, 75);
    assert.equal(wByDate.get('2026-12-19').source, 'health-connect');

    const existingBodyComp = [
      { date: '2026-12-17', bf: 16.0, leanMass: 63.0, fatMass: 12.0, weight: 75, method: 'navy' },
      { date: '2026-12-18', bf: 15.5, leanMass: 62.7, fatMass: 11.5, weight: 74.2, method: 'manual' },
    ];
    const bfRes = ctx.mergeHealthBodyFat(
      existingBodyComp,
      [
        { startDate: localIso(2026, 11, 16, 8, 0), value: 1.5 }, // too low
        { startDate: localIso(2026, 11, 16, 8, 30), value: 65 }, // too high
        { startDate: localIso(2026, 11, 17, 8, 0), value: 19 }, // preserve navy
        { startDate: localIso(2026, 11, 18, 8, 0), value: 18 }, // preserve manual
        { startDate: localIso(2026, 11, 19, 8, 0), value: 15 }, // imported with weight 75
      ],
      weightRes.weights,
      75
    );
    assert.equal(bfRes.addedCount, 1);
    const bcByDate = new Map(JSON.parse(JSON.stringify(bfRes.bodyComp)).map(e => [e.date, e]));
    assert.equal(bcByDate.get('2026-12-16'), undefined);
    assert.equal(bcByDate.get('2026-12-17').method, 'navy');
    assert.equal(bcByDate.get('2026-12-17').bf, 16);
    assert.equal(bcByDate.get('2026-12-18').method, 'manual');
    assert.equal(bcByDate.get('2026-12-18').bf, 15.5);
    assert.equal(bcByDate.get('2026-12-19').method, 'health-connect');
    assert.equal(bcByDate.get('2026-12-19').bf, 15);
    assert.equal(bcByDate.get('2026-12-19').fatMass, 11.3);
    assert.equal(bcByDate.get('2026-12-19').leanMass, 63.8);
  });

  it('syncHealthConnect avoids cooldown lockout on total failure, persists partial success, and enforces cooldown after success', async () => {
    const today = new Date();
    const todayIso = new Date(today.getFullYear(), today.getMonth(), today.getDate(), 9, 0, 0).toISOString();
    let failAll = true;

    const mockHealthPlugin = {
      async isAvailable() { return { available: true, platform: 'android' }; },
      async checkAuthorization() {
        return {
          readAuthorized: ['steps', 'calories', 'workouts', 'sleep', 'weight', 'bodyFat'],
          readDenied: [],
        };
      },
      async queryAggregated({ dataType }) {
        if (failAll) throw new Error(`${dataType} unavailable`);
        return {
          samples: [{ startDate: todayIso, value: dataType === 'steps' ? 7500 : 420 }],
        };
      },
      async queryWorkouts() {
        if (failAll) throw new Error('workouts unavailable');
        return {
          workouts: [{ platformId: 'hc-wo-sync-1', workoutType: 'cycling', startDate: todayIso, duration: 1800, totalDistance: 8000 }],
        };
      },
      async readSamples({ dataType }) {
        if (failAll || dataType === 'sleep') throw new Error(`${dataType} unavailable`);
        if (dataType === 'weight') return { samples: [{ startDate: todayIso, value: 74.5 }] };
        if (dataType === 'bodyFat') return { samples: [{ startDate: todayIso, value: 14.2 }] };
        return { samples: [] };
      },
    };

    const { ctx } = setupHealthSync();
    ctx.window.Capacitor = {
      isNativePlatform: () => true,
      Plugins: { Health: mockHealthPlugin },
    };

    // Sub-case A: All 6 authorized metrics throw -> ok: false, no lastSyncAt stamp
    const allFailed = await ctx.syncHealthConnect({ force: false });
    assert.equal(allFailed.ok, false);
    assert.equal(allFailed.partialErrors.length, 6);
    assert.equal(vm.runInContext('healthMeta.lastSyncAt', ctx), null);

    // Sub-case B: Partial failure (sleep throws, other 5 succeed) -> runs immediately, persists trackers & stamps lastSyncAt
    failAll = false;
    const partialOk = await ctx.syncHealthConnect({ force: false });
    assert.equal(partialOk.ok, true);
    assert.equal(partialOk.partialErrors.length, 1);
    assert.equal(partialOk.partialErrors[0].metric, 'sleep');
    assert.equal(typeof vm.runInContext('healthMeta.lastSyncAt', ctx), 'string');
    assert.ok(JSON.parse(ctx.localStorage.getItem('fitdash_health_daily')));
    assert.equal(JSON.parse(ctx.localStorage.getItem('fitdash_cardio_log')).length, 1);
    assert.equal(JSON.parse(ctx.localStorage.getItem('fitdash_weights')).length, 1);
    assert.equal(JSON.parse(ctx.localStorage.getItem('fitdash_bodycomp')).length, 1);

    // Sub-case C: Subsequent non-forced call hits cooldown
    const cooled = await ctx.syncHealthConnect({ force: false });
    assert.equal(cooled.ok, true);
    assert.equal(cooled.skipped, true);
    assert.equal(cooled.reason, 'cooldown');
  });
});

describe('Exercise DB & Form Guide Pipeline', () => {
  function setupExercisePipeline(extraGlobals = {}) {
    const elements = new Map();
    const ctx = createFitDashSandbox(extraGlobals);
    ctx.document.getElementById = (id) => elements.get(id) || null;
    ctx.document.createElement = (tag) => {
      const el = makeElementStub(tag);
      return el;
    };
    ctx.document.body.appendChild = (el) => {
      if (el && el.id) elements.set(el.id, el);
      return el;
    };
    loadScripts(ctx, ['js/state.js', 'js/anatomy-svg.js', 'js/form-guide.js', 'js/exercise-db.js']);
    return { ctx, elements };
  }

  function makeMockIndexedDB() {
    const stores = new Map();
    return {
      _stores: stores,
      open(name) {
        const req = {};
        setTimeout(() => {
          const db = {
            objectStoreNames: { contains: (s) => stores.has(s) },
            createObjectStore(s) {
              if (!stores.has(s)) stores.set(s, new Map());
              return {};
            },
            transaction(storeName) {
              if (!stores.has(storeName)) stores.set(storeName, new Map());
              const map = stores.get(storeName);
              const tx = {
                objectStore() {
                  return {
                    get(key) {
                      const getReq = { result: map.has(key) ? map.get(key) : undefined };
                      setTimeout(() => {
                        if (getReq.onsuccess) getReq.onsuccess({ target: getReq });
                        if (tx.oncomplete) tx.oncomplete();
                      }, 0);
                      return getReq;
                    },
                    put(val, key) {
                      map.set(key, JSON.parse(JSON.stringify(val)));
                      setTimeout(() => {
                        if (tx.oncomplete) tx.oncomplete();
                      }, 0);
                      return {};
                    },
                  };
                },
              };
              return tx;
            },
            close() {},
          };
          if (req.onupgradeneeded) req.onupgradeneeded({ target: { result: db } });
          if (req.onsuccess) req.onsuccess({ target: { result: db } });
        }, 0);
        return req;
      },
    };
  }

  it('validates OFFLINE_EXERCISES integrity (>= 60 unique entries, valid IDs, all 22 motion rigs & 22 muscles, zero image URLs)', () => {
    const { ctx } = setupExercisePipeline();
    const offline = JSON.parse(JSON.stringify(vm.runInContext('OFFLINE_EXERCISES', ctx)));
    const muscleNames = JSON.parse(JSON.stringify(vm.runInContext('MUSCLE_NAMES', ctx)));
    const formPatterns = JSON.parse(JSON.stringify(vm.runInContext('FORM_PATTERNS', ctx)));
    const motionSpecs = JSON.parse(JSON.stringify(vm.runInContext('MOTION_SPECS', ctx)));

    assert.equal(Object.keys(muscleNames).length, 22, 'Expected 22 MUSCLE_NAMES including neck and tibialis');
    assert.equal(muscleNames.neck, 'Neck / Sternocleidomastoid');
    assert.equal(muscleNames.tibialis, 'Tibialis Anterior');
    assert.ok(offline.length >= 60, `Expected >= 60 offline exercises, got ${offline.length}`);

    const seenIds = new Set();
    const seenNames = new Set();
    const coveredMotions = new Set();
    const coveredMuscles = new Set();

    for (const ex of offline) {
      assert.ok(ex.id && typeof ex.id === 'string', 'Each offline exercise must have an id');
      assert.ok(ex.name && typeof ex.name === 'string', 'Each offline exercise must have a name');
      assert.equal(seenIds.has(ex.id), false, `Duplicate id: ${ex.id}`);
      assert.equal(seenNames.has(ex.name.toLowerCase()), false, `Duplicate name: ${ex.name}`);
      seenIds.add(ex.id);
      seenNames.add(ex.name.toLowerCase());

      assert.equal(ex.source, 'offline', `${ex.id} must have source: offline`);
      assert.equal('images' in ex, false, `${ex.id} must not have images field`);
      assert.ok(Array.isArray(ex.primary) && ex.primary.length >= 1 && ex.primary.length <= 4, `${ex.id} primary count`);
      assert.ok(Array.isArray(ex.secondary) && ex.secondary.length <= 4, `${ex.id} secondary count`);

      for (const m of ex.primary) {
        assert.ok(muscleNames[m], `${ex.id} invalid primary muscle: ${m}`);
        coveredMuscles.add(m);
      }
      for (const m of ex.secondary) {
        assert.ok(muscleNames[m], `${ex.id} invalid secondary muscle: ${m}`);
        assert.equal(ex.primary.includes(m), false, `${ex.id} secondary overlaps primary: ${m}`);
        coveredMuscles.add(m);
      }

      assert.ok(formPatterns[ex.pattern], `${ex.id} invalid pattern: ${ex.pattern}`);
      assert.ok(motionSpecs[ex.motionKey], `${ex.id} invalid motionKey: ${ex.motionKey}`);
      coveredMotions.add(ex.motionKey);

      assert.ok(ex.setup && ex.eccentric && ex.concentric, `${ex.id} must have 3-phase cues`);
      assert.ok(Array.isArray(ex.mistakes) && ex.mistakes.length >= 2 && ex.mistakes.length <= 4, `${ex.id} mistakes`);
      assert.ok(Array.isArray(ex.instructions) && ex.instructions.length >= 3 && ex.instructions.length <= 8, `${ex.id} instructions`);
      assert.equal(typeof ex.tips, 'string');
    }

    const allMotionKeys = Object.keys(motionSpecs);
    assert.equal(allMotionKeys.length, 22);
    for (const mk of allMotionKeys) {
      assert.ok(coveredMotions.has(mk), `OFFLINE_EXERCISES must cover motion rig: ${mk}`);
    }
    for (const m of Object.keys(muscleNames)) {
      assert.ok(coveredMuscles.has(m), `OFFLINE_EXERCISES must cover muscle: ${m}`);
    }

    const serialized = JSON.stringify(offline);
    assert.equal(/https?:\/\/|\.(?:jpg|jpeg|png|webp|gif)\b/i.test(serialized), false, 'OFFLINE_EXERCISES must contain zero image URLs');

    const dbSrc = readFileSync(join(ROOT, 'js/exercise-db.js'), 'utf8');
    const fgSrc = readFileSync(join(ROOT, 'js/form-guide.js'), 'utf8');
    assert.equal(/backdrop-filter/i.test(dbSrc), false, 'js/exercise-db.js must not use backdrop-filter');
    assert.equal(/backdrop-filter/i.test(fgSrc), false, 'js/form-guide.js must not use backdrop-filter');
  });

  it('normalizeFreeExerciseDbItem maps free-exercise-db muscles, refines shoulders by name+force, and strips images', () => {
    const { ctx } = setupExercisePipeline();

    const squat = ctx.normalizeFreeExerciseDbItem({
      id: 'Free_Squat_01',
      name: 'Zercher Squat',
      force: 'push',
      level: 'intermediate',
      mechanic: 'compound',
      equipment: 'barbell',
      primaryMuscles: ['quadriceps', 'glutes'],
      secondaryMuscles: ['lower back', 'abdominals', 'quadriceps'],
      instructions: ['Hold bar in elbow crooks.', 'Squat deep with upright chest.'],
      images: ['Zercher_Squat/0.jpg', 'https://example.com/1.jpg'],
    });
    assert.deepEqual(Array.from(squat.primary), ['quads', 'glutes']);
    assert.deepEqual(Array.from(squat.secondary), ['lower_back', 'abs']);
    assert.equal('images' in squat, false, 'images property must be stripped');
    assert.equal(JSON.stringify(squat).includes('.jpg'), false);
    assert.equal(squat.source, 'online');

    const row = ctx.normalizeFreeExerciseDbItem({
      id: 'Seal_Row',
      name: 'Seal Row',
      force: 'pull',
      level: 'intermediate',
      mechanic: 'compound',
      equipment: 'barbell',
      primaryMuscles: ['middle back', 'lats'],
      secondaryMuscles: ['shoulders', 'biceps'],
      instructions: ['Lie face down on elevated bench.', 'Row bar to underside of bench.'],
      images: ['Seal_Row/0.jpg'],
    });
    assert.deepEqual(Array.from(row.primary), ['mid_back', 'lats']);
    assert.deepEqual(Array.from(row.secondary), ['rear_delts', 'biceps']);

    const situp = ctx.normalizeFreeExerciseDbItem({
      name: '3/4 Sit-Up',
      force: 'pull',
      level: 'beginner',
      equipment: 'body only',
      primaryMuscles: ['abdominals'],
      secondaryMuscles: [],
      instructions: ['Lie flat and curl up smoothly.'],
      images: ['situp/0.jpg'],
    });
    assert.deepEqual(Array.from(situp.primary), ['abs']);
    assert.equal(situp.equipment, 'bodyweight');
    assert.equal(situp.motionKey, 'crunch');

    const shoulderPush = ctx.normalizeFreeExerciseDbItem({
      name: 'Seated Barbell Shoulder Press',
      force: 'push',
      primaryMuscles: ['shoulders'],
      secondaryMuscles: ['triceps'],
      instructions: ['Press overhead smoothly.'],
    });
    assert.ok(shoulderPush.primary.includes('front_delts'));
    assert.ok(shoulderPush.primary.includes('side_delts'));

    const shoulderPull = ctx.normalizeFreeExerciseDbItem({
      name: 'Cable Rear Delt Pull',
      force: 'pull',
      primaryMuscles: ['shoulders'],
      secondaryMuscles: ['traps'],
      instructions: ['Pull toward face with elbows high.'],
    });
    assert.deepEqual(Array.from(shoulderPull.primary), ['rear_delts']);

    const lateral = ctx.normalizeFreeExerciseDbItem({
      name: 'Bent-Arm Lateral Raise',
      force: 'push',
      primaryMuscles: ['shoulders'],
      secondaryMuscles: [],
    });
    assert.deepEqual(Array.from(lateral.primary), ['side_delts']);

    // inferMotionKeyFromMetadata avoids blind 'squat' fallback for upper-body/core/hip moves
    assert.equal(ctx.inferMotionKeyFromMetadata('general', 'Standing Cable Fly', ['chest'], 'push'), 'bench');
    assert.equal(ctx.inferMotionKeyFromMetadata('general', 'Trap Shrug', ['traps'], 'pull'), 'raise');
    assert.equal(ctx.inferMotionKeyFromMetadata('general', 'Upper Back Pull', ['mid_back', 'traps'], 'pull'), 'row');
    assert.equal(ctx.inferMotionKeyFromMetadata('general', 'Standing Band Anti-Rotation', ['obliques'], 'static'), 'plank');
    assert.equal(ctx.inferMotionKeyFromMetadata('abduction', 'Side Clamshell', ['abductors'], 'push'), 'bridge');
  });

  it('syncOnlineExerciseDb falls back from primary URL error to secondary URL, deduplicates preserving offline cues, and hydrates from IDB', async () => {
    const mockIdb = makeMockIndexedDB();
    const { ctx } = setupExercisePipeline({ indexedDB: mockIdb });
    const urls = JSON.parse(JSON.stringify(vm.runInContext('EXERCISE_DB_URLS', ctx)));
    const beforeOffline = ctx.findLibraryExerciseByName('Barbell Bench Press');
    const origSetup = beforeOffline.setup;
    const origOfflineCount = ctx.getExerciseDbStatus().offlineCount;

    const requestedUrls = [];
    const mockFetch = async (url) => {
      requestedUrls.push(url);
      if (url === urls[0]) {
        return { ok: false, status: 503, async json() { return []; } };
      }
      return {
        ok: true,
        status: 200,
        async json() {
          return [
            {
              id: 'Barbell_Bench_Press_Online',
              name: 'Barbell Bench Press',
              force: 'push',
              level: 'intermediate',
              mechanic: 'compound',
              equipment: 'barbell',
              primaryMuscles: ['chest'],
              secondaryMuscles: ['shoulders', 'triceps'],
              instructions: ['Step 1: Lie back on bench.', 'Step 2: Grip bar evenly.', 'Step 3: Unrack over shoulders.', 'Step 4: Lower to mid-chest.', 'Step 5: Press smoothly to lockout.'],
              images: ['bench/0.jpg'],
            },
            {
              id: 'Cable_Woodchop',
              name: 'Cable Woodchop',
              force: 'pull',
              level: 'intermediate',
              mechanic: 'compound',
              equipment: 'cable',
              primaryMuscles: ['abdominals'],
              secondaryMuscles: ['shoulders'],
              instructions: ['Set pulley high.', 'Rotate torso diagonally down across the body.'],
              images: ['woodchop/0.jpg'],
            },
          ];
        },
      };
    };

    const res = await ctx.syncOnlineExerciseDb({ force: true, fetchImpl: mockFetch });
    assert.equal(res.ok, true);
    assert.equal(res.error, null);
    assert.deepEqual(requestedUrls, [urls[0], urls[1]]);
    assert.equal(res.offlineCount, origOfflineCount);
    assert.equal(res.onlineCount, 1, 'Duplicate offline exercise must be merged rather than duplicated');
    assert.equal(res.totalCount, origOfflineCount + 1);
    assert.equal(typeof res.syncedAt, 'string');

    const mergedBench = ctx.findLibraryExerciseByName('Barbell Bench Press');
    assert.equal(mergedBench.source, 'offline');
    assert.equal(mergedBench.setup, origSetup, 'Curated offline 3-phase cues must be preserved');
    assert.equal(mergedBench.instructions.length, 5, 'Richer online instructions should enrich offline entry');

    const woodchop = ctx.findLibraryExerciseByName('Cable Woodchop');
    assert.ok(woodchop);
    assert.equal(woodchop.source, 'online');
    assert.equal('images' in woodchop, false);

    // Fresh sandbox hydrates the cached online entry from IndexedDB without hitting the network
    const { ctx: hydratedCtx } = setupExercisePipeline({ indexedDB: mockIdb });
    const status = await hydratedCtx.hydrateExerciseDbFromIDB();
    assert.equal(status.hydrated, true);
    assert.equal(status.onlineCount, 1);
    assert.ok(hydratedCtx.findLibraryExerciseByName('Cable Woodchop'));
  });

  it('searchExerciseLibrary filters cleanly by query, muscle, equipment, and limit', () => {
    const { ctx } = setupExercisePipeline();

    const benchHits = ctx.searchExerciseLibrary({ query: 'bench', equipment: 'barbell' });
    assert.ok(benchHits.length >= 2);
    assert.ok(benchHits.every(e => e.equipment === 'barbell'));
    assert.ok(benchHits.some(e => e.name === 'Barbell Bench Press'));

    const rearDeltHits = ctx.searchExerciseLibrary({ muscle: 'rear_delts' });
    assert.ok(rearDeltHits.length >= 3);
    assert.ok(rearDeltHits.every(e => e.primary.includes('rear_delts') || e.secondary.includes('rear_delts')));
    assert.ok(rearDeltHits[0].primary.includes('rear_delts'), 'Primary muscle matches should rank first');

    const quadDbHits = ctx.searchExerciseLibrary({ muscle: 'quadriceps', equipment: 'dumbbells', limit: 3 });
    assert.ok(quadDbHits.length > 0 && quadDbHits.length <= 3);
    assert.ok(quadDbHits.every(e => e.equipment === 'dumbbell'));
    assert.ok(quadDbHits.every(e => e.primary.includes('quads') || e.secondary.includes('quads')));

    const bwHits = ctx.searchExerciseLibrary({ equipment: 'body only' });
    assert.ok(bwHits.length >= 10);
    assert.ok(bwHits.every(e => e.equipment === 'bodyweight'));

    assert.deepEqual(Array.from(ctx.searchExerciseLibrary({ muscle: 'nonexistent_muscle_xyz' })), []);
  });

  it('sanitizeFormGuideData rejects invalid muscles/rigs, buildFormGuide honors ex.formGuide & library, and openFormGuide renders safe instructions & neck/tibialis labels', () => {
    const { ctx, elements } = setupExercisePipeline();

    // sanitizeFormGuideData validation & clamping
    const clean = ctx.sanitizeFormGuideData({
      primary: ['invalid_muscle', 'neck', 'tibialis', 'quads', 'glutes', 'calves'],
      secondary: ['neck', 'bogus', 'traps', 'abs', 'biceps', 'triceps', 'lats'],
      pattern: 'not_a_pattern',
      motionKey: 'not_a_rig',
      equipment: 'dumbbells',
      level: 'advanced',
      force: 'pull',
      mechanic: 'isolation',
      mistakes: [
        ['Bad 1', 'Fix 1'],
        ['Bad 2', 'Fix 2'],
        ['Bad 3', 'Fix 3'],
        ['Bad 4', 'Fix 4'],
        ['Bad 5', 'Fix 5'],
      ],
      instructions: Array.from({ length: 10 }, (_, i) => `  Step ${i + 1}  `),
      source: 'ai',
    }, 'Custom Neck Drill', '');

    assert.deepEqual(Array.from(clean.primary), ['neck', 'tibialis', 'quads', 'glutes']);
    assert.deepEqual(Array.from(clean.secondary), ['traps', 'abs', 'biceps', 'triceps']);
    assert.equal(clean.secondary.includes('neck'), false, 'secondary must be disjoint from primary');
    assert.ok(vm.runInContext(`Boolean(FORM_PATTERNS[${JSON.stringify(clean.pattern)}])`, ctx));
    assert.ok(vm.runInContext(`Boolean(MOTION_SPECS[${JSON.stringify(clean.motionKey)}])`, ctx));
    assert.equal(clean.equipment, 'dumbbell');
    assert.equal(clean.level, 'expert');
    assert.equal(clean.mistakes.length, 4);
    assert.equal(clean.instructions.length, 8);
    assert.equal(clean.source, 'ai');

    // Tier 1: buildFormGuide honors ex.formGuide directly
    const aiEx = {
      name: 'AI Isometric Neck & Shin Drill <img src=x onerror=1>',
      muscle: 'Neck · Tibialis',
      formGuide: {
        primary: ['neck', 'tibialis'],
        secondary: ['traps'],
        pattern: 'general',
        motionKey: 'plank',
        setup: 'Stand tall with wall support.',
        eccentric: 'Lower toes slowly.',
        concentric: 'Pull toes up and tuck chin.',
        mistakes: [['Rushing', 'Slow down to 3s']],
        instructions: ['Lean against a wall.', 'Lift toes & <script>alert(1)</script> brace neck.'],
        equipment: 'bodyweight',
        level: 'beginner',
        force: 'static',
        mechanic: 'isolation',
        source: 'ai',
      },
    };
    const gAi = ctx.buildFormGuide(aiEx);
    assert.equal(gAi.motionKey, 'plank');
    assert.equal(gAi.source, 'ai');
    assert.deepEqual(Array.from(gAi.primary), ['neck', 'tibialis']);
    assert.equal(gAi.instructions.length, 2);
    assert.equal(ctx.motionKeyFor('general', aiEx.name, aiEx), 'plank');

    // Tier 2: buildFormGuide matches curated library by name
    const gLib = ctx.buildFormGuide({ name: 'Barbell Bench Press', muscle: 'Chest' });
    assert.equal(gLib.source, 'offline');
    assert.equal(gLib.motionKey, 'bench');
    assert.equal(gLib.equipment, 'barbell');
    assert.equal(gLib.level, 'intermediate');
    assert.ok(gLib.instructions.length >= 3);

    // Tier 3: fallback for unknown custom move without formGuide
    const gFallback = ctx.buildFormGuide({ name: 'Mystery Floor Squeeze', muscle: 'Glutes' });
    assert.equal(gFallback.source, 'fallback');
    assert.equal(gFallback.motionKey, 'bridge');
    assert.deepEqual(Array.from(gFallback.primary), ['glutes']);

    // openFormGuide renders safe neck/tibialis labels, metadata badges, and escaped <ol class="fg-steps">
    ctx.openFormGuide(aiEx);
    const modal = elements.get('form-guide-modal');
    assert.ok(modal, 'Expected form-guide-modal to be created');
    assert.ok(modal.innerHTML.includes('Neck / Sternocleidomastoid'), 'Legend must render neck label');
    assert.ok(modal.innerHTML.includes('Tibialis Anterior'), 'Legend must render tibialis label');
    assert.equal(modal.innerHTML.includes('undefined'), false, 'Modal HTML must never render undefined');
    assert.ok(modal.innerHTML.includes('<ol class="fg-steps"'), 'Expected <ol class="fg-steps"> instructions list');
    assert.ok(modal.innerHTML.includes('Step-by-Step Instructions'));
    assert.ok(modal.innerHTML.includes('>Bodyweight<'));
    assert.ok(modal.innerHTML.includes('>Beginner<'));
    assert.ok(modal.innerHTML.includes('>AI<'));
    assert.equal(modal.innerHTML.includes('<script>'), false, 'Dynamic instructions must be HTML-escaped');
    assert.equal(modal.innerHTML.includes('<img src=x'), false, 'Exercise name must be HTML-escaped');

    // Library exercise renders Library badge and instructions too
    ctx.openFormGuide({ name: 'Tibialis Raise' });
    assert.ok(modal.innerHTML.includes('Tibialis Anterior'));
    assert.ok(modal.innerHTML.includes('>Library<'));
    assert.ok(modal.innerHTML.includes('<ol class="fg-steps"'));
    assert.equal(modal.innerHTML.includes('undefined'), false);
  });

  function setupExerciseLibraryModalSandbox(extraGlobals = {}) {
    const elements = new Map();
    const keydownListeners = [];

    const makeTrackedEl = (id = '') => {
      const el = makeElementStub(id);
      let html = '';
      Object.defineProperty(el, 'innerHTML', {
        get() { return html; },
        set(val) {
          html = String(val || '');
          for (const m of html.matchAll(/\bid="([^"]+)"/g)) {
            const childId = m[1];
            if (!elements.has(childId)) {
              const child = makeElementStub(childId);
              if (childId === 'exlib-block') child.value = 'A';
              elements.set(childId, child);
            }
          }
        },
        enumerable: true,
        configurable: true,
      });
      return el;
    };

    const ctx = createFitDashSandbox({
      setTimeout: () => 1,
      clearTimeout() {},
      setInterval: () => 1,
      clearInterval() {},
      requestAnimationFrame: () => 1,
      cancelAnimationFrame() {},
      ...extraGlobals,
    });
    ctx.document.getElementById = (id) => elements.get(id) || null;
    ctx.document.createElement = (tag) => makeTrackedEl(tag);
    ctx.document.body.appendChild = (el) => {
      if (el && el.id) elements.set(el.id, el);
      return el;
    };
    ctx.document.addEventListener = (type, fn, capture) => {
      if (type === 'keydown') keydownListeners.push({ fn, capture: Boolean(capture) });
    };

    // Pre-register static DOM elements that js/workout.js binds at load time
    for (const staticId of ['modal', 'preworkout-modal', 'postworkout-modal', 'recovery-modal', 'setup-weight', 'share-modal', 'custom-exercises-list']) {
      elements.set(staticId, makeTrackedEl(staticId));
    }

    loadScripts(ctx, [
      'js/data.js',
      'js/state.js',
      'js/progression.js',
      'js/routines.js',
      'js/workout.js',
      'js/anatomy-svg.js',
      'js/form-guide.js',
      'js/exercise-db.js',
    ]);

    const dispatchEscape = () => {
      let stopped = false;
      const evt = { key: 'Escape', stopImmediatePropagation() { stopped = true; } };
      for (const l of keydownListeners.filter(x => x.capture)) {
        if (stopped) break;
        l.fn(evt);
      }
      for (const l of keydownListeners.filter(x => !x.capture)) {
        if (stopped) break;
        l.fn(evt);
      }
    };

    return { ctx, elements, dispatchEscape };
  }

  it('openExerciseLibraryModal renders offline items, status counts, and filters via search/muscle/equipment', () => {
    const { ctx, elements } = setupExerciseLibraryModalSandbox();

    ctx.openExerciseLibraryModal();
    const modal = elements.get('exercise-library-modal');
    assert.ok(modal, 'Expected #exercise-library-modal to be created');
    assert.equal(modal.style.display, 'flex');

    const status = ctx.getExerciseDbStatus();
    const meta = elements.get('exlib-count-meta').textContent;
    assert.ok(meta.includes(`${status.offlineCount} offline`), `Expected offline count in header meta, got: ${meta}`);
    assert.ok(meta.includes('0 online'), `Expected 0 online count before sync, got: ${meta}`);

    const resultsEl = elements.get('exlib-results');
    assert.ok(resultsEl.innerHTML.includes('Barbell Bench Press'));
    assert.ok(resultsEl.innerHTML.includes('previewLibraryExerciseForm(this.dataset.libId)'));
    assert.ok(resultsEl.innerHTML.includes('addLibraryExerciseToBlock(this.dataset.libId)'));

    // Filter by query
    elements.get('exlib-search').value = 'tibialis';
    ctx.renderExerciseLibraryList();
    assert.ok(resultsEl.innerHTML.includes('Tibialis Raise'));
    assert.equal(resultsEl.innerHTML.includes('Barbell Bench Press'), false);

    // Filter by muscle + equipment
    elements.get('exlib-search').value = '';
    elements.get('exlib-muscle').value = 'rear_delts';
    elements.get('exlib-equipment').value = 'cable';
    ctx.renderExerciseLibraryList();
    assert.ok(resultsEl.innerHTML.includes('Cable Face Pull'));
    assert.equal(resultsEl.innerHTML.includes('Tibialis Raise'), false);
    assert.equal(resultsEl.innerHTML.includes('Dumbbell Reverse Fly'), false);
  });

  it('previewLibraryExerciseForm opens #form-guide-modal with library muscles, instructions, zero undefined, and respects Escape stacking', () => {
    const { ctx, elements, dispatchEscape } = setupExerciseLibraryModalSandbox();

    ctx.openExerciseLibraryModal();
    ctx.previewLibraryExerciseForm('tibialis-raise');

    const libModal = elements.get('exercise-library-modal');
    const fgModal = elements.get('form-guide-modal');
    assert.ok(fgModal, 'Expected #form-guide-modal to be created');
    assert.equal(fgModal.style.display, 'flex');
    assert.ok(fgModal.innerHTML.includes('Tibialis Raise'));
    assert.ok(fgModal.innerHTML.includes('Tibialis Anterior'));
    assert.ok(fgModal.innerHTML.includes('<ol class="fg-steps"'));
    assert.ok(fgModal.innerHTML.includes('Step-by-Step Instructions'));
    assert.equal(fgModal.innerHTML.includes('undefined'), false, 'Preview modal must not contain undefined');

    // First Escape closes only the top Form Guide preview, keeping Exercise Library open
    dispatchEscape();
    assert.equal(fgModal.style.display, 'none');
    assert.equal(libModal.style.display, 'flex');

    // Second Escape closes Exercise Library modal
    dispatchEscape();
    assert.equal(libModal.style.display, 'none');
  });

  it('addLibraryExerciseToBlock allocates non-colliding codes (including NEW -> D), persists sanitized formGuide without images, and blocks duplicates', () => {
    const { ctx, elements } = setupExerciseLibraryModalSandbox();
    ctx.openExerciseLibraryModal();

    const addedA1 = ctx.addLibraryExerciseToBlock('barbell-bench-press', 'A');
    assert.ok(addedA1);
    assert.equal(addedA1.block, 'A');
    assert.equal(addedA1.code, 'A3');
    assert.ok(addedA1.formGuide && Array.isArray(addedA1.formGuide.primary));
    assert.equal('images' in addedA1.formGuide, false);
    assert.equal('images' in addedA1, false);

    const addedA2 = ctx.addLibraryExerciseToBlock('pull-up', 'A');
    assert.ok(addedA2);
    assert.equal(addedA2.block, 'A');
    assert.equal(addedA2.code, 'A4');

    const addedNewD = ctx.addLibraryExerciseToBlock('tibialis-raise', 'NEW');
    assert.ok(addedNewD);
    assert.equal(addedNewD.block, 'D');
    assert.equal(addedNewD.code, 'D1');

    const addedNewE = ctx.addLibraryExerciseToBlock('lying-neck-flexion', 'NEW');
    assert.ok(addedNewE);
    assert.equal(addedNewE.block, 'E');
    assert.equal(addedNewE.code, 'E1');

    // Persisted cleanly in fitdash_custom_ex without images
    const saved = JSON.parse(ctx.localStorage.getItem('fitdash_custom_ex'));
    assert.equal(saved.length, 4);
    assert.equal(saved[0].code, 'A3');
    assert.equal(saved[2].code, 'D1');
    assert.equal(saved[2].formGuide.motionKey, 'calf');
    assert.equal(JSON.stringify(saved).includes('"images"'), false);

    // Added exercise shows disabled ✓ Added button in library results
    elements.get('exlib-search').value = 'Barbell Bench Press';
    ctx.renderExerciseLibraryList();
    assert.ok(elements.get('exlib-results').innerHTML.includes('✓ Added'));
    assert.ok(elements.get('exlib-results').innerHTML.includes('disabled'));

    // Duplicate add is blocked and updates status message
    const dup = ctx.addLibraryExerciseToBlock('barbell-bench-press', 'B');
    assert.equal(dup, null);
    assert.match(elements.get('exlib-status-msg').textContent, /already/i);
    assert.equal(JSON.parse(ctx.localStorage.getItem('fitdash_custom_ex')).length, 4);
  });

  it('triggerExerciseDbSync handles both mocked success and mocked failure without throwing', async () => {
    let shouldFail = false;
    const mockFetch = async () => {
      if (shouldFail) throw new Error('Network unreachable');
      return {
        ok: true,
        status: 200,
        async json() {
          return [
            {
              id: 'Zercher_Good_Morning',
              name: 'Zercher Good Morning',
              force: 'pull',
              level: 'expert',
              mechanic: 'compound',
              equipment: 'barbell',
              primaryMuscles: ['hamstrings', 'lower back'],
              secondaryMuscles: ['glutes'],
              instructions: ['Hold bar in elbow crooks.', 'Hinge smoothly at hips.'],
              images: ['zercher/0.jpg'],
            },
          ];
        },
      };
    };

    const { ctx, elements } = setupExerciseLibraryModalSandbox({ fetch: mockFetch });
    ctx.openExerciseLibraryModal();

    // Success path
    const okRes = await ctx.triggerExerciseDbSync(true);
    assert.equal(okRes.ok, true);
    assert.equal(okRes.onlineCount, 1);
    assert.equal(elements.get('exlib-sync-btn').disabled, false);
    assert.ok(elements.get('exlib-sync-btn').textContent.includes('Refresh Online DB'));
    assert.ok(elements.get('exlib-count-meta').textContent.includes('1 online'));
    assert.match(elements.get('exlib-status-msg').textContent, /Synced!/);

    elements.get('exlib-search').value = 'Zercher Good Morning';
    ctx.renderExerciseLibraryList();
    assert.ok(elements.get('exlib-results').innerHTML.includes('Zercher Good Morning'));

    // Failure path (must never throw)
    shouldFail = true;
    const failRes = await ctx.triggerExerciseDbSync(true);
    assert.equal(failRes.ok, false);
    assert.equal(elements.get('exlib-sync-btn').disabled, false);
    assert.match(elements.get('exlib-status-msg').textContent, /Sync failed/i);

    // Offline items still render after sync failure
    elements.get('exlib-search').value = 'Push-Up';
    ctx.renderExerciseLibraryList();
    assert.ok(elements.get('exlib-results').innerHTML.includes('Push-Up'));
  });

  function setupCustomFormAISandbox(extraGlobals = {}) {
    const { ctx, elements } = setupExerciseLibraryModalSandbox({
      aiConfig: { provider: 'groq', model: 'llama-3.1-8b-instant', apiKeys: { groq: 'test-key-123' } },
      getProviderApiKey(p) { return (ctx.aiConfig.apiKeys && ctx.aiConfig.apiKeys[p]) || ''; },
      ...extraGlobals,
    });

    const addBtn = makeElementStub('open-custom-form-btn');
    addBtn.tagName = 'BUTTON';
    const formEl = makeElementStub('add-custom-ex-form');
    formEl.style.display = 'block';
    formEl.previousElementSibling = addBtn;
    elements.set('add-custom-ex-form', formEl);

    const mkField = (id, value = '') => {
      const el = makeElementStub(id);
      el.value = value;
      elements.set(id, el);
      return el;
    };
    mkField('cx-name', '');
    mkField('cx-muscle', '');
    mkField('cx-tips', '');
    mkField('cx-motion-key', '');
    mkField('cx-block', 'A');
    mkField('cx-ai-status', '');
    const genBtn = mkField('cx-ai-generate-btn', '');
    genBtn.textContent = '✨ AI Generate Form & SVG';

    loadScripts(ctx, ['js/ai.js']);
    return { ctx, elements, addBtn, formEl };
  }

  it('parseAIFormGuideJSON parses fenced and prose-wrapped JSON objects and rejects arrays or malformed text', () => {
    const { ctx } = setupCustomFormAISandbox();

    const fenced = ctx.parseAIFormGuideJSON('Here is the guide:\n```json\n{"primary":["lats"],"motionKey":"pullup"}\n```');
    assert.deepEqual(JSON.parse(JSON.stringify(fenced)), { primary: ['lats'], motionKey: 'pullup' });

    const prose = ctx.parseAIFormGuideJSON('Sure! {note: quick cue} Here is your data: {"primary":["chest"],"motionKey":"bench","setup":"Pin blades."} Hope this helps!');
    assert.deepEqual(JSON.parse(JSON.stringify(prose)), { primary: ['chest'], motionKey: 'bench', setup: 'Pin blades.' });

    assert.equal(ctx.parseAIFormGuideJSON('[1, 2, 3]'), null);
    assert.equal(ctx.parseAIFormGuideJSON('[{"primary":["chest"]}]'), null);
    assert.equal(ctx.parseAIFormGuideJSON('"just a string"'), null);
    assert.equal(ctx.parseAIFormGuideJSON('{ bad json'), null);
    assert.equal(ctx.parseAIFormGuideJSON(''), null);
    assert.equal(ctx.parseAIFormGuideJSON(null), null);
  });

  it('generateAIFormGuide validates prompts/sanitization with mocked callAIImpl and rejects missing API key, offline state, or bad AI output', async () => {
    const { ctx } = setupCustomFormAISandbox();
    let capturedMessages = null;
    let capturedOpts = null;

    const guide = await ctx.generateAIFormGuide('Nordic Hamstring Curl', {
      muscle: 'Hamstrings',
      tips: 'Lower slowly',
      callAIImpl: async (messages, opts) => {
        capturedMessages = messages;
        capturedOpts = opts;
        return '```json\n' + JSON.stringify({
          primary: ['hamstrings', 'dragon_wings'],
          secondary: ['glutes', 'hamstrings', 'fake_muscle'],
          pattern: 'not_real_pattern',
          motionKey: 'backflip_9000',
          equipment: 'body only',
          force: 'pull',
          mechanic: 'isolation',
          level: 'advanced',
          setup: 'Kneel on a pad with ankles anchored securely.',
          eccentric: 'Lower torso forward slowly over 3 seconds.',
          concentric: 'Pull back up using hamstrings or push lightly off hands.',
          mistakes: [['Hips bending back', 'Keep a straight line from knees to shoulders']],
          instructions: ['Anchor heels under a pad.', 'Brace glutes and lower slowly.', 'Catch softly and pull back up.'],
          tips: 'Keep hips extended throughout the lowering phase.',
          images: ['https://evil.example/nordic.jpg'],
        }) + '\n```';
      },
    });

    assert.equal(capturedOpts.temperature, 0.25);
    assert.ok(capturedMessages[0].content.includes('tibialis'));
    assert.ok(capturedMessages[0].content.includes('neck'));
    assert.ok(capturedMessages[0].content.includes('legcurl'));
    assert.ok(capturedMessages[0].content.includes('legmachine'));

    assert.equal(guide.source, 'ai');
    assert.deepEqual(Array.from(guide.primary), ['hamstrings']);
    assert.deepEqual(Array.from(guide.secondary), ['glutes']);
    assert.equal('images' in guide, false, 'images must be stripped from AI guide');
    assert.equal(JSON.stringify(guide).includes('dragon_wings'), false);
    assert.equal(JSON.stringify(guide).includes('backflip_9000'), false);
    assert.ok(vm.runInContext(`Boolean(MOTION_SPECS[${JSON.stringify(guide.motionKey)}])`, ctx));
    assert.equal(guide.equipment, 'bodyweight');
    assert.equal(guide.level, 'expert');

    // Malformed AI output throws a clear error
    await assert.rejects(
      () => ctx.generateAIFormGuide('Nordic Curl', { callAIImpl: async () => 'Sorry, I cannot help.' }),
      /valid form guide JSON/i
    );
    await assert.rejects(
      () => ctx.generateAIFormGuide('Nordic Curl', { callAIImpl: async () => '{}' }),
      /missing form guide fields/i
    );

    // Missing API key for non-Ollama provider rejects cleanly
    ctx.aiConfig.apiKeys = {};
    await assert.rejects(
      () => ctx.generateAIFormGuide('Nordic Curl'),
      /Settings -> AI Coach/i
    );

    // Offline guard rejects cleanly
    ctx.aiConfig.apiKeys = { groq: 'test-key-123' };
    ctx.navigator.onLine = false;
    await assert.rejects(
      () => ctx.generateAIFormGuide('Nordic Curl'),
      /offline/i
    );
  });

  it('handleGenerateCustomExerciseForm, previewCustomExerciseForm, saveCustomExercise, manual rig override, and closeCustomExerciseForm work end-to-end', async () => {
    const { ctx, elements, addBtn, formEl } = setupCustomFormAISandbox();

    // Mock callAI for AI-generated custom exercise flow
    ctx.callAI = async () => JSON.stringify({
      primary: ['front_delts', 'serratus'],
      secondary: ['triceps', 'abs'],
      pattern: 'vpush',
      motionKey: 'incline',
      equipment: 'barbell',
      force: 'push',
      mechanic: 'compound',
      level: 'intermediate',
      setup: 'Hold end of barbell at shoulder height in a staggered stance.',
      eccentric: 'Lower bar smoothly to the front of the shoulder over 2-3 seconds.',
      concentric: 'Press up and forward along the arc, reaching gently at the top.',
      mistakes: [['Leaning far back', 'Brace ribs down over hips']],
      instructions: ['Wedge barbell into a corner or landmine.', 'Press smoothly along the natural arc.', 'Control the descent back to shoulder height.'],
      tips: 'Reach slightly forward at lockout to engage serratus anterior.',
      images: ['https://ignored.example/landmine.png'],
    });

    elements.get('cx-name').value = 'Half-Kneeling Landmine Press';
    const generated = await ctx.handleGenerateCustomExerciseForm();
    assert.ok(generated);
    assert.equal(elements.get('cx-ai-generate-btn').disabled, false);
    assert.equal(elements.get('cx-muscle').value, 'Front Delts · Serratus Anterior');
    assert.equal(elements.get('cx-tips').value, 'Reach slightly forward at lockout to engage serratus anterior.');
    assert.equal(elements.get('cx-motion-key').value, 'incline');
    assert.match(elements.get('cx-ai-status').textContent, /AI ready:/i);

    // Manual motion rig override updates pending guide
    elements.get('cx-motion-key').value = 'ohp';
    ctx.onCustomMotionRigChange();

    // Live SVG preview renders AI badge, instructions, updated rig, and zero undefined
    assert.equal(ctx.previewCustomExerciseForm(), true);
    const fgModal = elements.get('form-guide-modal');
    assert.ok(fgModal);
    assert.equal(fgModal.style.display, 'flex');
    assert.ok(fgModal.innerHTML.includes('>AI<'));
    assert.ok(fgModal.innerHTML.includes('<ol class="fg-steps"'));
    assert.ok(fgModal.innerHTML.includes('Serratus Anterior'));
    assert.equal(fgModal.innerHTML.includes('undefined'), false);
    assert.equal(vm.runInContext('formGuideCtx.motionKey', ctx), 'ohp');

    // Saving persists sanitized AI formGuide without images and resets form/draft state
    const savedAI = ctx.saveCustomExercise();
    assert.ok(savedAI);
    assert.equal(savedAI.formGuide.source, 'ai');
    assert.equal(savedAI.formGuide.motionKey, 'ohp');
    assert.equal('images' in savedAI.formGuide, false);
    assert.equal(vm.runInContext('_pendingCustomFormGuide', ctx), null);
    assert.equal(elements.get('cx-motion-key').value, '');
    assert.equal(elements.get('cx-ai-status').textContent, '');
    assert.equal(formEl.style.display, 'none');
    assert.equal(addBtn.style.display, 'block');

    // Offline manual rig override saves source: 'custom' without needing AI
    ctx.navigator.onLine = false;
    ctx.openCustomExerciseForm();
    elements.get('cx-name').value = 'Towel Isometric Hang';
    elements.get('cx-muscle').value = 'Lats · Forearms';
    elements.get('cx-tips').value = 'Grip towel tight and pack shoulders down.';
    elements.get('cx-motion-key').value = 'pullup';

    const failedOffline = await ctx.handleGenerateCustomExerciseForm();
    assert.equal(failedOffline, null);
    assert.equal(elements.get('cx-ai-generate-btn').disabled, false);
    assert.match(elements.get('cx-ai-status').textContent, /offline/i);

    const savedManual = ctx.saveCustomExercise();
    assert.ok(savedManual);
    assert.equal(savedManual.formGuide.source, 'custom');
    assert.equal(savedManual.formGuide.motionKey, 'pullup');
    assert.deepEqual(Array.from(savedManual.formGuide.primary), ['lats', 'forearms']);
    assert.equal('images' in savedManual.formGuide, false);

    const persisted = JSON.parse(ctx.localStorage.getItem('fitdash_custom_ex'));
    assert.equal(persisted.length, 2);
    assert.equal(persisted[0].formGuide.source, 'ai');
    assert.equal(persisted[1].formGuide.source, 'custom');
    assert.equal(JSON.stringify(persisted).includes('"images"'), false);

    // closeCustomExerciseForm clears draft state and restores add button
    ctx.navigator.onLine = true;
    ctx.openCustomExerciseForm();
    elements.get('cx-name').value = 'Cancelled Draft Move';
    await ctx.handleGenerateCustomExerciseForm();
    assert.ok(vm.runInContext('_pendingCustomFormGuide', ctx));
    ctx.closeCustomExerciseForm();
    assert.equal(vm.runInContext('_pendingCustomFormGuide', ctx), null);
    assert.equal(elements.get('cx-motion-key').value, '');
    assert.equal(elements.get('cx-ai-status').textContent, '');
    assert.equal(formEl.style.display, 'none');
    assert.equal(addBtn.style.display, 'block');
  });

  it('service-worker caches js/exercise-db.js and Form Guide propagates library tips with CSS-driven badges and steps', () => {
    const sw = readFileSync(join(ROOT, 'service-worker.js'), 'utf8');
    assert.match(sw, /const\s+CACHE_NAME\s*=\s*'fitdash-shell-v36'/);
    assert.ok(sw.includes("'./js/form-guide.js', './js/exercise-db.js'"), 'APP_SHELL must include ./js/exercise-db.js right after ./js/form-guide.js');

    const { ctx, elements } = setupExercisePipeline();
    const g = ctx.buildFormGuide({ name: 'Barbell Bench Press' });
    assert.ok(typeof g.tips === 'string' && g.tips.length > 0, 'buildFormGuide must expose curated library tips');

    ctx.openFormGuide({ name: 'Barbell Bench Press' });
    const modal = elements.get('form-guide-modal');
    assert.ok(modal, 'Expected form-guide-modal to be created');
    assert.ok(modal.innerHTML.includes('<strong>Coach cue:</strong>'), 'Library exercise without inline ex.tips must render Coach cue');
    assert.ok(modal.innerHTML.includes(g.tips), 'Coach cue must display library tips');
    assert.ok(modal.innerHTML.includes('<div class="fg-meta">'), 'Expected .fg-meta without inline style');
    assert.ok(modal.innerHTML.includes('<span class="fg-badge">'), 'Expected .fg-badge without inline style');
    assert.ok(modal.innerHTML.includes('<ol class="fg-steps">'), 'Expected <ol class="fg-steps"> without inline style');
    assert.equal(/class="fg-(?:meta|badge|steps)"[^>]*\bstyle=/i.test(modal.innerHTML), false, 'fg-meta, fg-badge, and fg-steps must not have inline style attributes');
  });

  it('anatomyMapSvg renders all 22 MUSCLE_NAMES with titles, highlight classes, anterior+posterior neck, theme tokens, and unique defs IDs', () => {
    const { ctx } = setupExercisePipeline();
    const muscleNames = JSON.parse(JSON.stringify(vm.runInContext('MUSCLE_NAMES', ctx)));
    const allIds = Object.keys(muscleNames);
    assert.equal(allIds.length, 22);

    const svg1 = ctx.anatomyMapSvg(['chest', 'lats', 'neck'], ['triceps', 'glutes']);
    const svg2 = ctx.anatomyMapSvg(['quads'], ['calves']);

    assert.ok(svg1.includes('ANTERIOR'), 'Expected ANTERIOR view label');
    assert.ok(svg1.includes('POSTERIOR'), 'Expected POSTERIOR view label');
    for (const bad of ['NaN', 'undefined', 'Infinity', 'backdrop-filter']) {
      assert.equal(svg1.includes(bad), false, `anatomyMapSvg must not contain ${bad}`);
    }

    // All 22 MUSCLE_NAMES IDs present with data-muscle and escaped <title>
    for (const id of allIds) {
      const escapedLabel = ctx.escapeHtml(muscleNames[id]);
      assert.ok(svg1.includes(`data-muscle="${id}"`), `Missing data-muscle="${id}" in anatomyMapSvg`);
      assert.ok(svg1.includes(`<title>${escapedLabel}</title>`), `Missing <title> for ${id}`);
    }

    // neck appears in BOTH anterior (translate(0,0)) and posterior (translate(220,0)) views
    const splitIdx = svg1.indexOf('transform="translate(220,0)"');
    assert.ok(splitIdx > 0, 'Expected anterior and posterior translated groups');
    assert.ok(svg1.slice(0, splitIdx).includes('data-muscle="neck"'), 'Expected anterior neck');
    assert.ok(svg1.slice(splitIdx).includes('data-muscle="neck"'), 'Expected posterior neck');

    // Primary and secondary highlight classes
    for (const cls of ['fg-primary', 'fg-muscle-halo', 'fg-muscle-spec', 'fg-fiber-on', 'fg-secondary', 'fg-fiber-secondary']) {
      assert.ok(svg1.includes(cls), `Expected highlight class ${cls}`);
    }

    // Unique <defs> IDs across consecutive calls (including -clip and -clip-back) + CSS var(--...) tokens
    const extractIds = s => [...s.matchAll(/\bid="([^"]+)"/g)].map(m => m[1]);
    const ids1 = extractIds(svg1);
    const ids2 = extractIds(svg2);
    assert.ok(ids1.length > 0 && ids2.length > 0);
    assert.ok(ids1.some(id => id.endsWith('-clip')), 'Expected anterior -clip ID');
    assert.ok(ids1.some(id => id.endsWith('-clip-back')), 'Expected posterior -clip-back ID');
    const idSet1 = new Set(ids1);
    for (const id of ids2) {
      assert.equal(idSet1.has(id), false, `Duplicate anatomy <defs> ID across consecutive renders: ${id}`);
    }
    const defsMatch = svg1.match(/<defs>([\s\S]*?)<\/defs>/);
    assert.ok(defsMatch, 'Expected <defs> block in anatomyMapSvg');
    for (const token of ['var(--accent)', 'var(--accent2)', 'var(--card2)', 'var(--border)']) {
      assert.ok(defsMatch[1].includes(token), `anatomyMapSvg <defs> must reference ${token}`);
    }
  });

  it('motionSvg and drawMotionPose sculpt all 22 MOTION_SPECS rigs cleanly across poses and lerpPose frames, and closeFormGuide survives without cancelAnimationFrame', () => {
    const { ctx, elements } = setupExercisePipeline({
      getComputedStyle: () => ({ width: '50%' }),
    });
    delete ctx.cancelAnimationFrame;

    const motionSpecs = JSON.parse(JSON.stringify(vm.runInContext('MOTION_SPECS', ctx)));
    const allKeys = Object.keys(motionSpecs);
    assert.equal(allKeys.length, 22);
    assert.equal(motionSpecs.bench.poses[0].foot, -90, 'Supine bench foot must align at -90');

    // Consecutive motionSvg calls emit collision-free <defs> IDs, matching marker-end, and theme CSS var(--...) tokens
    const mSvg1 = ctx.motionSvg('squat', ['quads'], ['glutes'], 'Squat');
    const mSvg2 = ctx.motionSvg('bench', ['chest'], ['triceps'], 'Bench Press');
    const mIds1 = [...mSvg1.matchAll(/\bid="([^"]+)"/g)].map(m => m[1]);
    const mIds2 = [...mSvg2.matchAll(/\bid="([^"]+)"/g)].map(m => m[1]);
    assert.ok(mIds1.length > 0 && mIds2.length > 0);
    const mSet1 = new Set(mIds1);
    for (const id of mIds2) {
      assert.equal(mSet1.has(id), false, `Duplicate motionSvg <defs> ID: ${id}`);
    }
    const arrowId1 = mIds1.find(id => id.endsWith('-arrow'));
    assert.ok(arrowId1 && mSvg1.includes(`marker-end="url(#${arrowId1})"`), 'marker-end must match unique arrow ID');
    const mDefs = mSvg1.match(/<defs>([\s\S]*?)<\/defs>/);
    assert.ok(mDefs);
    for (const token of [
      'var(--accent)', 'var(--accent2)', 'var(--yellow)', 'var(--orange)', 'var(--border)', 'var(--card2)',
      'var(--fg-limb-hi)', 'var(--fg-limb-mid)', 'var(--fg-limb-lo)',
      'var(--fg-limb-far-hi)', 'var(--fg-limb-far-lo)', 'var(--fg-head-hi)',
    ]) {
      assert.ok(mDefs[1].includes(token), `motionSvg <defs> must reference ${token}`);
    }

    const sculptedPathParts = [
      'torsoL', 'torsoU', 'neck', 'head', 'thigh', 'shin', 'foot', 'arm', 'fore', 'hand',
      'arm2', 'fore2', 'hand2', 'thigh2', 'shin2', 'foot2', 'hi-torso', 'hi-thigh', 'hi-arm',
    ];
    const farParts = ['arm2', 'fore2', 'hand2', 'thigh2', 'shin2', 'foot2'];
    const jointParts = ['joint-P', 'joint-K', 'joint-A', 'joint-S', 'joint-E', 'joint-W'];

    // Validate every rig across poses[0..2] + mid-interpolated lerpPose frames
    for (const key of allKeys) {
      const spec = vm.runInContext(`MOTION_SPECS[${JSON.stringify(key)}]`, ctx);
      const html = ctx.motionSvg(key, ['quads'], ['glutes'], key === 'pushup' ? 'Weighted Backpack Push-Up' : key);
      for (const bad of ['NaN', 'Infinity', 'undefined', 'backdrop-filter']) {
        assert.equal(html.includes(bad), false, `motionSvg(${key}) must not contain ${bad}`);
      }
      for (const part of [...sculptedPathParts, ...jointParts, 'shadow']) {
        assert.ok(html.includes(`data-part="${part}"`), `motionSvg(${key}) missing data-part="${part}"`);
      }
      for (const fp of farParts) {
        assert.match(html, new RegExp(`data-part="${fp}"[^>]*class="[^"]*\\bfg-far\\b`), `motionSvg(${key}) ${fp} must have .fg-far`);
      }

      const nodes = new Map();
      const getNode = (sel) => {
        if (!nodes.has(sel)) {
          const attrs = new Map();
          nodes.set(sel, {
            attrs,
            style: {},
            textContent: '',
            setAttribute(k, v) { attrs.set(k, String(v)); },
            getAttribute(k) { return attrs.has(k) ? attrs.get(k) : null; },
          });
        }
        return nodes.get(sel);
      };
      const mockSvg = { querySelector: getNode };

      const frames = [
        spec.poses[0],
        ctx.lerpPose(spec.poses[0], spec.poses[1], 0.5),
        spec.poses[1],
        ctx.lerpPose(spec.poses[1], spec.poses[2], 0.5),
        spec.poses[2],
      ];
      for (let fIdx = 0; fIdx < frames.length; fIdx++) {
        ctx.drawMotionPose(mockSvg, frames[fIdx], spec, [80, 100, 120, 60]);
        for (const part of sculptedPathParts) {
          const d = getNode(`[data-part="${part}"]`).getAttribute('d');
          assert.ok(typeof d === 'string' && d.startsWith('M'), `${key}[${fIdx}] ${part} missing valid SVG path d`);
          assert.equal(/NaN|Infinity|undefined/.test(d), false, `${key}[${fIdx}] ${part} invalid path: ${d}`);
        }
        for (const jp of jointParts) {
          const jNode = getNode(`[data-part="${jp}"]`);
          assert.ok(Number.isFinite(Number(jNode.getAttribute('cx'))), `${key}[${fIdx}] ${jp} non-finite cx`);
          assert.ok(Number.isFinite(Number(jNode.getAttribute('cy'))), `${key}[${fIdx}] ${jp} non-finite cy`);
        }
        const shadowNode = getNode('[data-part="shadow"]');
        assert.ok(Number.isFinite(Number(shadowNode.getAttribute('cx'))), `${key}[${fIdx}] shadow cx`);
        assert.ok(Number.isFinite(Number(shadowNode.getAttribute('rx'))), `${key}[${fIdx}] shadow rx`);
        for (let ai = 0; ai < spec.arcs.length; ai++) {
          const arcD = getNode(`[data-arc="${ai}"]`).getAttribute('d');
          const lbl = getNode(`[data-arc-label="${ai}"]`);
          assert.ok(arcD && !/NaN|Infinity|undefined/.test(arcD), `${key}[${fIdx}] arc ${ai} invalid: ${arcD}`);
          assert.ok(Number.isFinite(Number(lbl.getAttribute('x'))) && Number.isFinite(Number(lbl.getAttribute('y'))));
          assert.match(lbl.textContent, /\d+°$/, `${key}[${fIdx}] arc label ${ai}: ${lbl.textContent}`);
        }
      }
    }

    // Class-driven markup + safe stopFormGuidePlay()/closeFormGuide() without cancelAnimationFrame
    ctx.openFormGuide({ name: 'Barbell Bench Press' });
    const modal = elements.get('form-guide-modal');
    assert.equal(/class="fg-(?:meta|badge|steps)"[^>]*\bstyle=/i.test(modal.innerHTML), false);
    assert.doesNotThrow(() => ctx.stopFormGuidePlay());
    assert.doesNotThrow(() => ctx.closeFormGuide());
    assert.equal(vm.runInContext('formGuideCtx', ctx), null);
    assert.equal(modal.style.display, 'none');
  });

  it('custom exercise form clears manual rig on Auto-detect reset and invalidates stale AI drafts on #cx-name edits', async () => {
    const { ctx, elements } = setupCustomFormAISandbox();
    const nameEl = elements.get('cx-name');
    const nameListeners = [];
    nameEl.addEventListener = (type, fn) => {
      if (type === 'input') nameListeners.push(fn);
    };
    const fireNameInput = () => { nameListeners.forEach(fn => fn({ target: nameEl })); };

    ctx.callAI = async () => JSON.stringify({
      primary: ['front_delts'],
      secondary: ['triceps'],
      pattern: 'vpush',
      motionKey: 'incline',
      equipment: 'barbell',
      force: 'push',
      mechanic: 'compound',
      level: 'intermediate',
      setup: 'Set stance.',
      eccentric: 'Lower slowly.',
      concentric: 'Press smoothly.',
      mistakes: [['Arching', 'Brace core']],
      instructions: ['Grab bar.', 'Press overhead.', 'Lower with control.'],
      tips: 'Keep ribs down.',
    });

    ctx.openCustomExerciseForm();
    assert.equal(nameListeners.length, 1, 'Expected input listener bound on #cx-name');

    // Generate AI draft, override to 'ohp', then switch back to "" (Auto-detect)
    nameEl.value = 'Landmine Press';
    await ctx.handleGenerateCustomExerciseForm();
    assert.equal(elements.get('cx-motion-key').value, 'incline');

    elements.get('cx-motion-key').value = 'ohp';
    ctx.onCustomMotionRigChange();
    assert.equal(vm.runInContext('_pendingCustomFormGuide.motionKey', ctx), 'ohp');

    elements.get('cx-motion-key').value = '';
    ctx.onCustomMotionRigChange();
    assert.equal(vm.runInContext("'motionKey' in _pendingCustomFormGuide", ctx), false);
    assert.match(elements.get('cx-ai-status').textContent, /Auto-detect/i);

    // Editing #cx-name via input event clears stale AI draft and AI-filled motion rig, muscle, and tips
    nameEl.value = 'Exercise A';
    await ctx.handleGenerateCustomExerciseForm();
    assert.ok(vm.runInContext('_pendingCustomFormGuide', ctx));
    assert.equal(elements.get('cx-motion-key').value, 'incline');
    assert.equal(elements.get('cx-muscle').value, 'Front Delts');
    assert.equal(elements.get('cx-muscle').dataset.aiFilled, '1');
    assert.equal(elements.get('cx-tips').value, 'Keep ribs down.');
    assert.equal(elements.get('cx-tips').dataset.aiFilled, '1');

    nameEl.value = 'Exercise B';
    fireNameInput();
    assert.equal(vm.runInContext('_pendingCustomFormGuide', ctx), null);
    assert.equal(elements.get('cx-motion-key').value, '');
    assert.equal(elements.get('cx-muscle').value, '');
    assert.equal(elements.get('cx-muscle').dataset.aiFilled, '');
    assert.equal(elements.get('cx-tips').value, '');
    assert.equal(elements.get('cx-tips').dataset.aiFilled, '');
    assert.match(elements.get('cx-ai-status').textContent, /cleared/i);

    // Manually typed #cx-muscle and #cx-tips are preserved when #cx-name changes
    const muscleEl = elements.get('cx-muscle');
    const tipsEl = elements.get('cx-tips');
    muscleEl.value = 'User Quads';
    tipsEl.value = 'User cue';
    nameEl.value = 'Exercise Manual';
    await ctx.handleGenerateCustomExerciseForm();
    assert.equal(muscleEl.value, 'User Quads');
    assert.notEqual(muscleEl.dataset.aiFilled, '1');
    assert.equal(tipsEl.value, 'User cue');
    assert.notEqual(tipsEl.dataset.aiFilled, '1');
    assert.equal(elements.get('cx-motion-key').value, 'incline');

    nameEl.value = 'Exercise Renamed';
    fireNameInput();
    assert.equal(vm.runInContext('_pendingCustomFormGuide', ctx), null);
    assert.equal(elements.get('cx-motion-key').value, '');
    assert.equal(muscleEl.value, 'User Quads', 'Manually typed #cx-muscle must not be cleared on rename');
    assert.equal(tipsEl.value, 'User cue', 'Manually typed #cx-tips must not be cleared on rename');
    muscleEl.value = '';
    tipsEl.value = '';

    // Direct .value mutation without firing input event is still caught at saveCustomExercise()
    nameEl.value = 'Exercise A';
    await ctx.handleGenerateCustomExerciseForm();
    assert.ok(vm.runInContext('_pendingCustomFormGuide', ctx));
    nameEl.value = 'Exercise C';
    elements.get('cx-muscle').value = 'Quads';
    elements.get('cx-tips').value = 'Stay tall';
    const saved = ctx.saveCustomExercise();
    assert.ok(saved);
    assert.equal(saved.name, 'Exercise C');
    assert.equal(saved.formGuide, undefined, 'Stale AI formGuide & AI-filled rig must not carry over to renamed exercise');
  });

  it('openExerciseLibraryModal triggers IDB hydration when unhydrated and hydrateExerciseDbFromIDB deduplicates concurrent calls', async () => {
    let readCount = 0;
    let resolveOpen;
    const mockIdb = {
      open() {
        readCount++;
        const req = {};
        const p = new Promise(res => { resolveOpen = res; });
        p.then(() => {
          const db = {
            objectStoreNames: { contains: () => true },
            createObjectStore() { return {}; },
            transaction() {
              const tx = {
                objectStore() {
                  return {
                    get() {
                      const getReq = {
                        result: {
                          syncedAt: '2026-12-21T00:00:00Z',
                          items: [{
                            id: 'idb-cable-pullover',
                            name: 'IDB Cable Pullover',
                            primary: ['lats'],
                            secondary: ['triceps'],
                            equipment: 'cable',
                            pattern: 'vpull',
                            motionKey: 'latpull',
                            setup: 'Stand tall.',
                            eccentric: 'Stretch overhead.',
                            concentric: 'Pull to hips.',
                            mistakes: [['Bending elbows', 'Keep arms soft']],
                            instructions: ['Grab bar.', 'Pull down.', 'Control return.'],
                            tips: 'Keep lats engaged.',
                            source: 'online',
                          }],
                        },
                      };
                      setTimeout(() => {
                        if (getReq.onsuccess) getReq.onsuccess({ target: getReq });
                        if (tx.oncomplete) tx.oncomplete();
                      }, 0);
                      return getReq;
                    },
                  };
                },
              };
              return tx;
            },
            close() {},
          };
          if (req.onsuccess) req.onsuccess({ target: { result: db } });
        });
        return req;
      },
    };

    const { ctx, elements } = setupExerciseLibraryModalSandbox({ indexedDB: mockIdb });
    assert.equal(ctx.getExerciseDbStatus().hydrated, false);

    // Concurrent hydrateExerciseDbFromIDB calls share a single in-flight promise & single IDB read
    const p1 = ctx.hydrateExerciseDbFromIDB();
    const inFlight1 = vm.runInContext('_exerciseDbHydratePromise', ctx);
    const p2 = ctx.hydrateExerciseDbFromIDB();
    const inFlight2 = vm.runInContext('_exerciseDbHydratePromise', ctx);
    assert.ok(inFlight1, 'Expected active _exerciseDbHydratePromise');
    assert.equal(inFlight1, inFlight2, 'Concurrent hydrateExerciseDbFromIDB() calls must share the same in-flight promise');
    assert.equal(readCount, 1);
    resolveOpen();
    const [r1, r2] = await Promise.all([p1, p2]);
    assert.equal(r1.onlineCount, 1);
    assert.equal(r2.onlineCount, 1);
    assert.equal(readCount, 1);
    assert.equal(vm.runInContext('_exerciseDbHydratePromise', ctx), null);

    // Fresh modal sandbox verifies openExerciseLibraryModal auto-hydrates and refreshes counts & results
    const { ctx: modalCtx, elements: modalEls } = setupExerciseLibraryModalSandbox();
    let hydrateCalls = 0;
    let resolveHydrate;
    modalCtx.hydrateExerciseDbFromIDB = () => {
      hydrateCalls++;
      return new Promise(res => { resolveHydrate = res; });
    };

    modalCtx.openExerciseLibraryModal();
    assert.equal(hydrateCalls, 1);
    assert.ok(modalEls.get('exlib-count-meta').textContent.includes('0 online'));

    vm.runInContext(`
      _exerciseDbState.hydrated = true;
      _mergeCatalog([{
        id: 'idb-nordic-curl',
        name: 'IDB Nordic Hamstring Curl',
        primary: ['hamstrings'],
        secondary: ['glutes'],
        equipment: 'bodyweight',
        pattern: 'hinge',
        motionKey: 'legcurl',
        setup: 'Kneel.',
        eccentric: 'Lower slowly.',
        concentric: 'Pull up.',
        mistakes: [['Hips piking', 'Stay straight']],
        instructions: ['Anchor ankles.', 'Lower forward.', 'Rise up.'],
        tips: 'Squeeze glutes.',
        source: 'online',
      }]);
    `, modalCtx);
    resolveHydrate(modalCtx.getExerciseDbStatus());
    await new Promise(res => setTimeout(res, 10));

    assert.ok(modalEls.get('exlib-count-meta').textContent.includes('1 online'));
    modalEls.get('exlib-search').value = 'IDB Nordic Hamstring Curl';
    modalCtx.renderExerciseLibraryList();
    assert.ok(modalEls.get('exlib-results').innerHTML.includes('IDB Nordic Hamstring Curl'));
  });

  it('rest ring snaps cleanly on beginRest, eases dot wrap in sync on tick, and honors prefers-reduced-motion; workout audit guards hold', () => {
    const attrsByEl = new WeakMap();
    const makeAttrEl = (id = '') => {
      const el = makeElementStub(id);
      const attrs = new Map();
      attrsByEl.set(el, attrs);
      el.setAttribute = (k, v) => { attrs.set(k, String(v)); };
      el.getAttribute = (k) => (attrs.has(k) ? attrs.get(k) : null);
      el.removeAttribute = (k) => { attrs.delete(k); };
      el.getBoundingClientRect = () => ({ width: 220, height: 220 });
      return el;
    };

    const { ctx, getEl } = setupAppSandbox([
      'js/data.js', 'js/state.js', 'js/progression.js', 'js/routines.js', 'js/workout.js', 'js/ui.js',
    ]);

    const restEls = new Map();
    const origGetEl = ctx.document.getElementById;
    ctx.document.getElementById = (id) => {
      if (id === 'wo-rest-ring-wrap') return restEls.get(id) || null;
      if (restEls.has(id)) return restEls.get(id);
      return origGetEl(id);
    };
    ctx.document.createElement = (tag) => {
      const el = makeAttrEl(tag);
      let html = '';
      Object.defineProperty(el, 'innerHTML', {
        get() { return html; },
        set(val) {
          html = String(val || '');
          for (const m of html.matchAll(/\bid="([^"]+)"/g)) {
            if (!restEls.has(m[1])) restEls.set(m[1], makeAttrEl(m[1]));
          }
        },
        enumerable: true,
        configurable: true,
      });
      el.querySelector = (sel) => {
        if (sel.startsWith('#')) return restEls.get(sel.slice(1)) || null;
        return null;
      };
      return el;
    };

    const timeEl = makeAttrEl('wo-rest-time');
    timeEl.parentNode = {
      insertBefore(node) {
        if (node && node.id) restEls.set(node.id, node);
        return node;
      },
    };
    restEls.set('wo-rest-time', timeEl);

    // 1d: beginRest(60) snaps arc & dot wrap without animation and without SVG transform attribute
    ctx.beginRest(60);
    const arc = restEls.get('wo-rest-ring-arc');
    const glow = restEls.get('wo-rest-ring-glow');
    const dotWrap = restEls.get('wo-rest-ring-dot-wrap');
    assert.ok(arc && glow && dotWrap, 'Expected rest ring SVG elements');
    assert.equal(arc.style.transition, 'none');
    assert.equal(glow.style.transition, 'none');
    assert.equal(dotWrap.style.transition, 'none');
    assert.equal(dotWrap.style.transform, 'rotate(360.00deg)');
    assert.equal(dotWrap.getAttribute('transform'), null);

    // Mid-rest tick eases arc & dot wrap in sync to 180deg
    ctx.renderWorkoutRestRing(30);
    assert.equal(arc.style.transition, '');
    assert.equal(glow.style.transition, '');
    assert.equal(dotWrap.style.transition, 'transform .8s cubic-bezier(.22, 1, .36, 1)');
    assert.equal(dotWrap.style.transform, 'rotate(180.00deg)');
    const expectedHalfOffset = (vm.runInContext('WO_REST_RING_CIRC', ctx) * 0.5).toFixed(2);
    assert.equal(arc.getAttribute('stroke-dashoffset'), expectedHalfOffset);

    // prefers-reduced-motion: reduce keeps transitions disabled
    ctx.window.matchMedia = (q) => ({ matches: q === '(prefers-reduced-motion: reduce)' });
    ctx.renderWorkoutRestRing(15);
    assert.equal(arc.style.transition, 'none');
    assert.equal(glow.style.transition, 'none');
    assert.equal(dotWrap.style.transition, 'none');
    assert.equal(dotWrap.style.transform, 'rotate(90.00deg)');

    // Workout audit: saveWorkoutSummary double-click guard persists only 1 session
    vm.runInContext(`
      sessions = [];
      wo.log = { 'A-A1-0': { exName: 'Squat', weight: 60, reps: 10 } };
      wo.finishedData = { durationSecs: 1800, calData: { total: 220 }, setsCount: 1, totalVolume: 600 };
    `, ctx);
    getEl('pw-notes').value = 'Solid session';
    ctx.saveWorkoutSummary();
    ctx.saveWorkoutSummary();
    assert.equal(vm.runInContext('sessions.length', ctx), 1);
    assert.equal(vm.runInContext('wo.finishedData', ctx), null);

    // switchLevel('invalid') falls back to 'amateur'
    ctx.switchLevel('invalid-tier');
    assert.equal(vm.runInContext('trainingLevel', ctx), 'amateur');

    // calcWorkoutCalories escapes HTML in userProfile/setup fields
    vm.runInContext(`
      userProfile = { height: 175, age: 25, gender: '<img src=x onerror=1>', activity: '<script>xss</script>' };
      wo.setup = {};
      weights = [];
    `, ctx);
    const cal0 = ctx.calcWorkoutCalories(30, 0);
    const cal2 = ctx.calcWorkoutCalories(30, 2);
    for (const res of [cal0, cal2]) {
      assert.equal(res.breakdown.includes('<script>'), false, 'calcWorkoutCalories must escape activity');
      assert.equal(res.breakdown.includes('<img src=x'), false, 'calcWorkoutCalories must escape gender');
      assert.ok(res.breakdown.includes('&lt;img src=x onerror=1&gt;'));
      assert.ok(res.breakdown.includes('&lt;script&gt;xss&lt;/script&gt;'));
    }
  });
});

describe('Nutrition DB & Evaluation Pipeline', () => {
  const EXPECTED_MICRO_KEYS = [
    'fiber_g', 'sodium_mg', 'potassium_mg', 'calcium_mg', 'iron_mg',
    'magnesium_mg', 'zinc_mg', 'phosphorus_mg', 'folate_mcg', 'vitamin_a_mcg',
    'vitamin_c_mg', 'vitamin_d_mcg', 'vitamin_e_mg', 'vitamin_k_mcg', 'vitamin_b12_mcg',
  ];

  function setupNutritionPipeline(extraGlobals = {}) {
    const ctx = createFitDashSandbox(extraGlobals);
    loadScripts(ctx, ['js/state.js', 'js/nutrition-db.js']);
    return { ctx };
  }

  function makeMockNutritionIDB() {
    const stores = new Map();
    return {
      _stores: stores,
      open() {
        const req = {};
        setTimeout(() => {
          const db = {
            objectStoreNames: { contains: (s) => stores.has(s) },
            createObjectStore(s) {
              if (!stores.has(s)) stores.set(s, new Map());
              return {};
            },
            transaction(storeName) {
              if (!stores.has(storeName)) stores.set(storeName, new Map());
              const map = stores.get(storeName);
              const tx = {
                objectStore() {
                  return {
                    get(key) {
                      const getReq = { result: map.has(key) ? JSON.parse(JSON.stringify(map.get(key))) : undefined };
                      setTimeout(() => {
                        if (getReq.onsuccess) getReq.onsuccess({ target: getReq });
                        if (tx.oncomplete) tx.oncomplete();
                      }, 0);
                      return getReq;
                    },
                    getAll() {
                      const vals = [...map.values()].map(v => JSON.parse(JSON.stringify(v)));
                      const allReq = { result: vals };
                      setTimeout(() => {
                        if (allReq.onsuccess) allReq.onsuccess({ target: allReq });
                        if (tx.oncomplete) tx.oncomplete();
                      }, 0);
                      return allReq;
                    },
                    put(val, key) {
                      map.set(key, JSON.parse(JSON.stringify(val)));
                      setTimeout(() => {
                        if (tx.oncomplete) tx.oncomplete();
                      }, 0);
                      return {};
                    },
                  };
                },
              };
              return tx;
            },
            close() {},
          };
          if (req.onupgradeneeded) req.onupgradeneeded({ target: { result: db } });
          if (req.onsuccess) req.onsuccess({ target: { result: db } });
        }, 0);
        return req;
      },
    };
  }

  it('validates OFFLINE_FOODS integrity (>= 80 unique entries, finite non-negative macros + all 15 micros, BD + INT coverage, clean global load)', () => {
    const { ctx } = setupNutritionPipeline();
    const microKeys = JSON.parse(JSON.stringify(vm.runInContext('NUTRITION_MICRO_KEYS', ctx)));
    const foods = JSON.parse(JSON.stringify(vm.runInContext('OFFLINE_FOODS', ctx)));

    assert.deepEqual(microKeys, EXPECTED_MICRO_KEYS);
    assert.ok(foods.length >= 80, `Expected >= 80 offline foods, got ${foods.length}`);

    const seenIds = new Set();
    const seenNames = new Set();
    let bdCount = 0;
    let intCount = 0;

    for (const food of foods) {
      assert.ok(food.id && typeof food.id === 'string', 'Food must have string id');
      assert.ok(food.name && typeof food.name === 'string', 'Food must have string name');
      assert.equal(seenIds.has(food.id), false, `Duplicate food id: ${food.id}`);
      assert.equal(seenNames.has(food.name.toLowerCase()), false, `Duplicate food name: ${food.name}`);
      seenIds.add(food.id);
      seenNames.add(food.name.toLowerCase());

      assert.ok(Array.isArray(food.aliases), `${food.id} aliases must be array`);
      assert.ok(food.country === 'BD' || food.country === 'INT', `${food.id} country must be BD or INT`);
      if (food.country === 'BD') bdCount++;
      if (food.country === 'INT') intCount++;
      assert.ok(food.category && typeof food.category === 'string', `${food.id} category`);
      assert.equal(food.source, 'offline', `${food.id} source must be offline`);

      for (const field of ['kcal', 'protein', 'carbs', 'fat', 'unitGrams']) {
        assert.equal(typeof food[field], 'number', `${food.id}.${field} must be number`);
        assert.ok(Number.isFinite(food[field]) && food[field] >= 0, `${food.id}.${field} must be finite non-negative`);
      }
      assert.ok(food.unitGrams > 0, `${food.id}.unitGrams must be > 0`);

      assert.ok(food.micros && typeof food.micros === 'object', `${food.id} must have micros`);
      for (const mk of EXPECTED_MICRO_KEYS) {
        const val = food.micros[mk];
        assert.equal(typeof val, 'number', `${food.id}.micros.${mk} must be number`);
        assert.ok(Number.isFinite(val) && val >= 0, `${food.id}.micros.${mk} must be finite non-negative`);
      }
    }

    assert.ok(bdCount >= 30, `Expected >= 30 BD foods, got ${bdCount}`);
    assert.ok(intCount >= 30, `Expected >= 30 INT foods, got ${intCount}`);

    // Sanitizer clamps invalid/NaN/negative/boolean to 0 and rounds macros (1dp) and micros (2dp)
    const emptyMicros = JSON.parse(JSON.stringify(ctx.createEmptyMicros()));
    assert.equal(Object.keys(emptyMicros).length, 15);
    assert.ok(Object.values(emptyMicros).every(v => v === 0));

    const sanitized = JSON.parse(JSON.stringify(ctx.sanitizeNutritionTotals({
      grams: 123.456,
      kcal: '250.67',
      protein: -10,
      carbs: true,
      fat: NaN,
      micros: {
        fiber_g: 4.567,
        sodium_mg: -50,
        iron_mg: false,
        vitamin_c_mg: '18.234',
        vitamin_b12_mcg: Infinity,
      },
    })));
    assert.equal(sanitized.grams, 123.5);
    assert.equal(sanitized.kcal, 250.7);
    assert.equal(sanitized.protein, 0);
    assert.equal(sanitized.carbs, 0);
    assert.equal(sanitized.fat, 0);
    assert.equal(sanitized.micros.fiber_g, 4.57);
    assert.equal(sanitized.micros.sodium_mg, 0);
    assert.equal(sanitized.micros.iron_mg, 0);
    assert.equal(sanitized.micros.vitamin_c_mg, 18.23);
    assert.equal(sanitized.micros.vitamin_b12_mcg, 0);

    // index.html loads js/nutrition-db.js directly before js/nutrition.js and has zero backdrop-filter
    const html = readFileSync(join(ROOT, 'index.html'), 'utf8');
    assert.ok(
      html.includes('<script src="js/nutrition-db.js"></script>\r\n<script src="js/nutrition.js"></script>') ||
      html.includes('<script src="js/nutrition-db.js"></script>\n<script src="js/nutrition.js"></script>'),
      'index.html must load js/nutrition-db.js directly before js/nutrition.js'
    );
    const ndbSrc = readFileSync(join(ROOT, 'js/nutrition-db.js'), 'utf8');
    assert.equal(/backdrop-filter/i.test(ndbSrc), false, 'js/nutrition-db.js must not use backdrop-filter');

    // Global script coexistence check (no top-level identifier collision with nutrition.js or exercise-db.js)
    const multiCtx = createFitDashSandbox();
    loadScripts(multiCtx, ['js/state.js', 'js/nutrition-db.js', 'js/nutrition.js', 'js/anatomy-svg.js', 'js/form-guide.js', 'js/exercise-db.js']);
    assert.ok(multiCtx.findOfflineFood('basmati rice'));
  });

  it('parseIngredientMeasureToGrams handles metric, imperial, culinary, fractions, unitGrams, pinch, and ranges', () => {
    const { ctx } = setupNutritionPipeline();
    const egg = ctx.findOfflineFood('egg');
    const garlic = ctx.findOfflineFood('garlic');
    assert.equal(egg.unitGrams, 50);

    assert.deepEqual(JSON.parse(JSON.stringify(ctx.parseIngredientMeasureToGrams('150g'))), { grams: 150, estimated: false, unit: 'g' });
    assert.deepEqual(JSON.parse(JSON.stringify(ctx.parseIngredientMeasureToGrams('0.5 kg'))), { grams: 500, estimated: false, unit: 'kg' });
    assert.deepEqual(JSON.parse(JSON.stringify(ctx.parseIngredientMeasureToGrams('250 ml'))), { grams: 250, estimated: true, unit: 'ml' });
    assert.deepEqual(JSON.parse(JSON.stringify(ctx.parseIngredientMeasureToGrams('1 l'))), { grams: 1000, estimated: true, unit: 'l' });
    assert.deepEqual(JSON.parse(JSON.stringify(ctx.parseIngredientMeasureToGrams('1 cup'))), { grams: 240, estimated: true, unit: 'cup' });
    assert.deepEqual(JSON.parse(JSON.stringify(ctx.parseIngredientMeasureToGrams('1/2 cup'))), { grams: 120, estimated: true, unit: 'cup' });
    assert.deepEqual(JSON.parse(JSON.stringify(ctx.parseIngredientMeasureToGrams('½ cup'))), { grams: 120, estimated: true, unit: 'cup' });
    assert.deepEqual(JSON.parse(JSON.stringify(ctx.parseIngredientMeasureToGrams('1 1/2 tbsp'))), { grams: 22.5, estimated: true, unit: 'tbsp' });
    assert.deepEqual(JSON.parse(JSON.stringify(ctx.parseIngredientMeasureToGrams('1½ tablespoon'))), { grams: 22.5, estimated: true, unit: 'tbsp' });
    assert.deepEqual(JSON.parse(JSON.stringify(ctx.parseIngredientMeasureToGrams('2 tsp'))), { grams: 10, estimated: true, unit: 'tsp' });
    assert.deepEqual(JSON.parse(JSON.stringify(ctx.parseIngredientMeasureToGrams('4 oz'))), { grams: 113.4, estimated: false, unit: 'oz' });
    assert.deepEqual(JSON.parse(JSON.stringify(ctx.parseIngredientMeasureToGrams('1 lb'))), { grams: 453.6, estimated: false, unit: 'lb' });
    assert.deepEqual(JSON.parse(JSON.stringify(ctx.parseIngredientMeasureToGrams('2', egg))), { grams: 100, estimated: true, unit: 'unit' });
    assert.deepEqual(JSON.parse(JSON.stringify(ctx.parseIngredientMeasureToGrams('pinch'))), { grams: 0.5, estimated: true, unit: 'pinch' });
    assert.deepEqual(JSON.parse(JSON.stringify(ctx.parseIngredientMeasureToGrams('1-2 tbsp'))), { grams: 22.5, estimated: true, unit: 'tbsp' });
    assert.deepEqual(JSON.parse(JSON.stringify(ctx.parseIngredientMeasureToGrams('2-4 cloves', garlic))), { grams: 9, estimated: true, unit: 'clove' });
    assert.deepEqual(JSON.parse(JSON.stringify(ctx.parseIngredientMeasureToGrams('1 can (400g)'))), { grams: 400, estimated: false, unit: 'g' });
    assert.deepEqual(JSON.parse(JSON.stringify(ctx.parseIngredientMeasureToGrams('1/4 cup (60 ml)'))), { grams: 60, estimated: true, unit: 'cup' });
    assert.deepEqual(JSON.parse(JSON.stringify(ctx.parseIngredientMeasureToGrams('1 handful'))), { grams: 30, estimated: true, unit: 'handful' });
    assert.deepEqual(JSON.parse(JSON.stringify(ctx.parseIngredientMeasureToGrams('2 slices'))), { grams: 60, estimated: true, unit: 'slice' });
    assert.deepEqual(JSON.parse(JSON.stringify(ctx.parseIngredientMeasureToGrams('1 bunch'))), { grams: 50, estimated: true, unit: 'bunch' });
  });

  it('evaluateIngredientsOffline computes accurate total + per-serving macros/micros, coveragePct, unmatchedItems, and needsAIEvaluation', () => {
    const { ctx } = setupNutritionPipeline();

    // Prep words ignored in findOfflineFood, generic false positives rejected
    assert.equal(ctx.findOfflineFood('Freshly chopped spinach').id, 'spinach');
    assert.equal(ctx.findOfflineFood('Diced boneless chicken breast').id, 'chicken-breast');
    assert.equal(ctx.findOfflineFood('Tok doi').id, 'tok-doi-yogurt');
    assert.equal(ctx.findOfflineFood('Miso paste'), null);
    assert.equal(ctx.findOfflineFood('Fish sauce'), null);

    // Search filters by country & category
    const bdFish = JSON.parse(JSON.stringify(ctx.searchOfflineFoods({ country: 'BD', category: 'fish' })));
    assert.ok(bdFish.length >= 3);
    assert.ok(bdFish.every(f => f.country === 'BD' && f.category === 'fish'));

    // Full match (100% coverage -> needsAIEvaluation: false) with mixed object & tuple forms
    const fullEval = JSON.parse(JSON.stringify(ctx.evaluateIngredientsOffline([
      { name: 'Fresh diced chicken breast', grams: 200 },
      ['Basmati rice', 200],
      { name: 'Large egg', measure: '2' },
      { name: 'Olive oil', measure: '1 tbsp' },
    ], { servings: 2 })));

    assert.equal(fullEval.source, 'offline');
    assert.equal(fullEval.servings, 2);
    assert.equal(fullEval.totalCount, 4);
    assert.equal(fullEval.matchedCount, 4);
    assert.equal(fullEval.coveragePct, 100);
    assert.equal(fullEval.unmatchedItems.length, 0);
    assert.equal(fullEval.needsAIEvaluation, false);
    assert.equal(fullEval.total.grams, 515);
    assert.equal(fullEval.perServing.grams, 257.5);
    // 200g chicken (330 kcal, 62P) + 200g basmati (260 kcal, 5.4P) + 100g egg (155 kcal, 13P) + 15g olive oil (132.6 kcal, 0P)
    assert.equal(fullEval.total.kcal, 877.6);
    assert.equal(fullEval.total.protein, 80.4);
    assert.equal(fullEval.perServing.kcal, 438.8);
    assert.equal(fullEval.perServing.protein, 40.2);
    for (const mk of EXPECTED_MICRO_KEYS) {
      assert.equal(typeof fullEval.total.micros[mk], 'number');
      assert.equal(typeof fullEval.perServing.micros[mk], 'number');
    }
    assert.ok(fullEval.total.micros.vitamin_b12_mcg > 1.5, 'Expected combined B12 from chicken + egg');
    assert.ok(fullEval.total.micros.vitamin_e_mg > 2.5, 'Expected combined vitamin E from olive oil + egg');

    // Partial match -> reports unmatchedItems and sets needsAIEvaluation: true
    const partialEval = JSON.parse(JSON.stringify(ctx.evaluateIngredientsOffline([
      { name: 'Masoor dal', grams: 200 },
      { name: 'Saffron threads', measure: '1 pinch' },
      { name: 'Dragonfruit syrup', measure: '2 tbsp' },
    ], { servings: 2 })));

    assert.equal(partialEval.totalCount, 3);
    assert.equal(partialEval.matchedCount, 1);
    assert.equal(partialEval.coveragePct, 33);
    assert.equal(partialEval.unmatchedItems.length, 2);
    assert.equal(partialEval.needsAIEvaluation, true);
    assert.equal(partialEval.total.kcal, 232);
    assert.equal(partialEval.perServing.kcal, 116);
  });

  it('normalizes Open Food Facts products, caches in IDB, handles barcode lookup, and falls back cleanly offline', async () => {
    const mockIdb = makeMockNutritionIDB();
    const { ctx } = setupNutritionPipeline({ indexedDB: mockIdb });

    // Direct unit normalization tests
    assert.equal(ctx.normalizeOpenFoodFactsProduct({ nutriments: { 'energy-kcal_100g': 100 } }), null, 'Missing name returns null');
    assert.equal(ctx.normalizeOpenFoodFactsProduct({ product_name: 'Empty Item', nutriments: {} }), null, 'Missing macros returns null');

    const norm = JSON.parse(JSON.stringify(ctx.normalizeOpenFoodFactsProduct({
      code: '8901234567890',
      product_name: 'Fortified Oat Crunch',
      brands: 'Dhaka Oats',
      countries: 'Bangladesh',
      serving_quantity: 45,
      image_front_small_url: 'http://insecure.example/img.jpg',
      nutriments: {
        energy_100g: 1673.6, // 400 kcal in kJ
        proteins_100g: 12.5,
        carbohydrates_100g: 62.4,
        fat_100g: 10.2,
        fiber_100g: 8.5,
        sodium_100g: 0.25,          // -> 250 mg
        potassium_100g: 0.42,       // -> 420 mg
        calcium_100g: 0.15,         // -> 150 mg
        iron_100g: 0.0045,          // -> 4.5 mg
        magnesium_100g: 0.11,       // -> 110 mg
        zinc_100g: 0.0032,          // -> 3.2 mg
        phosphorus_100g: 0.31,      // -> 310 mg
        'vitamin-b9_100g': 0.00008, // -> 80 mcg
        'vitamin-a_100g': 0.00012,  // -> 120 mcg
        'vitamin-c_100g': 0.015,    // -> 15 mg
        'vitamin-d_100g': 0.000005, // -> 5 mcg
        'vitamin-e_100g': 0.0024,   // -> 2.4 mg
        'vitamin-k_100g': 0.000018, // -> 18 mcg
        'vitamin-b12_100g': 0.0000012, // -> 1.2 mcg
      },
    })));

    assert.equal(norm.id, 'off_8901234567890');
    assert.equal(norm.country, 'BD');
    assert.equal(norm.unitGrams, 45);
    assert.equal(norm.thumb, '', 'Non-HTTPS image URL must be rejected');
    assert.equal(norm.kcal, 400);
    assert.equal(norm.protein, 12.5);
    assert.equal(norm.micros.fiber_g, 8.5);
    assert.equal(norm.micros.sodium_mg, 250);
    assert.equal(norm.micros.potassium_mg, 420);
    assert.equal(norm.micros.calcium_mg, 150);
    assert.equal(norm.micros.iron_mg, 4.5);
    assert.equal(norm.micros.magnesium_mg, 110);
    assert.equal(norm.micros.zinc_mg, 3.2);
    assert.equal(norm.micros.phosphorus_mg, 310);
    assert.equal(norm.micros.folate_mcg, 80);
    assert.equal(norm.micros.vitamin_a_mcg, 120);
    assert.equal(norm.micros.vitamin_c_mg, 15);
    assert.equal(norm.micros.vitamin_d_mcg, 5);
    assert.equal(norm.micros.vitamin_e_mg, 2.4);
    assert.equal(norm.micros.vitamin_k_mcg, 18);
    assert.equal(norm.micros.vitamin_b12_mcg, 1.2);

    // searchOpenFoodFacts online fetch + IDB caching
    let searchCalls = 0;
    const searchRes = JSON.parse(JSON.stringify(await ctx.searchOpenFoodFacts('Skyr Yogurt', {
      fetchImpl: async (url) => {
        searchCalls++;
        assert.ok(url.startsWith(vm.runInContext('OFF_SEARCH_URL', ctx)));
        return {
          ok: true,
          status: 200,
          async json() {
            return {
              products: [
                {
                  code: '5011223344556',
                  product_name: 'Icelandic Skyr Yogurt',
                  brands: 'Nordic Dairy',
                  image_front_small_url: 'https://images.openfoodfacts.org/skyr.jpg',
                  nutriments: {
                    'energy-kcal_100g': 64,
                    proteins_100g: 11,
                    carbohydrates_100g: 4,
                    fat_100g: 0.2,
                    calcium_100g: 0.13,
                  },
                },
                { product_name: 'No Macros Item', nutriments: {} },
              ],
            };
          },
        };
      },
    })));

    assert.equal(searchCalls, 1);
    assert.equal(searchRes.ok, true);
    assert.equal(searchRes.fromCache, false);
    assert.equal(searchRes.items.length, 1);
    assert.equal(searchRes.items[0].thumb, 'https://images.openfoodfacts.org/skyr.jpg');
    assert.equal(searchRes.items[0].micros.calcium_mg, 130);

    // Network failure falls back to cached + offline matches without throwing
    const offlineFallback = JSON.parse(JSON.stringify(await ctx.searchOpenFoodFacts('Skyr', {
      fetchImpl: async () => { throw new Error('Network down'); },
    })));
    assert.equal(offlineFallback.ok, false);
    assert.equal(offlineFallback.fromCache, true);
    assert.ok(offlineFallback.items.some(i => i.id === 'off_5011223344556'));

    // Barcode lookup hits cache first without calling fetch, then fetches new barcode
    let barcodeFetchCount = 0;
    const cachedBarcodeRes = JSON.parse(JSON.stringify(await ctx.lookupOpenFoodFactsBarcode('5011-2233-44556', {
      fetchImpl: async () => { barcodeFetchCount++; throw new Error('Should not fetch'); },
    })));
    assert.equal(barcodeFetchCount, 0);
    assert.equal(cachedBarcodeRes.ok, true);
    assert.equal(cachedBarcodeRes.fromCache, true);
    assert.equal(cachedBarcodeRes.item.name, 'Icelandic Skyr Yogurt');

    const freshBarcodeRes = JSON.parse(JSON.stringify(await ctx.lookupOpenFoodFactsBarcode('8909876543210', {
      fetchImpl: async (url) => {
        barcodeFetchCount++;
        assert.equal(url, `${vm.runInContext('OFF_PRODUCT_URL', ctx)}/8909876543210.json`);
        return {
          ok: true,
          status: 200,
          async json() {
            return {
              status: 1,
              product: {
                code: '8909876543210',
                product_name: 'Pran Roasted Peanuts',
                countries: 'Bangladesh',
                nutriments: {
                  'energy-kcal_100g': 575,
                  proteins_100g: 25,
                  carbohydrates_100g: 18,
                  fat_100g: 48,
                },
              },
            };
          },
        };
      },
    })));
    assert.equal(barcodeFetchCount, 1);
    assert.equal(freshBarcodeRes.ok, true);
    assert.equal(freshBarcodeRes.fromCache, false);
    assert.equal(freshBarcodeRes.item.country, 'BD');

    // Fresh sandbox hydrates cached OFF products from IDB
    const { ctx: hydratedCtx } = setupNutritionPipeline({ indexedDB: mockIdb });
    const status = JSON.parse(JSON.stringify(await hydratedCtx.hydrateNutritionDbFromIDB()));
    assert.equal(status.hydrated, true);
    assert.equal(status.cachedFoodCount, 2);
    assert.equal(hydratedCtx.findOfflineFood('Icelandic Skyr Yogurt').id, 'off_5011223344556');
  });

  it('normalizes TheMealDB recipes, auto-evaluates macros/micros, enforces halalOnly, sanitizes URLs, and caches offline in IDB', async () => {
    const mockIdb = makeMockNutritionIDB();
    const { ctx } = setupNutritionPipeline({ indexedDB: mockIdb });

    const halalChickenRaw = {
      idMeal: '52772',
      strMeal: 'Lemon Herb Chicken Bowl',
      strCategory: 'Chicken',
      strArea: 'Mediterranean',
      strInstructions: '1. Season chicken breast with olive oil and garlic.\r\n2. Pan sear until golden.\r\n3. Serve over basmati rice with spinach.',
      strMealThumb: 'https://www.themealdb.com/images/media/meals/chicken.jpg',
      strYoutube: 'javascript:alert(1)',
      strIngredient1: 'Chicken Breast', strMeasure1: '300g',
      strIngredient2: 'Basmati Rice', strMeasure2: '1 cup',
      strIngredient3: 'Olive Oil', strMeasure3: '1 tbsp',
      strIngredient4: 'Spinach', strMeasure4: '100g',
      strIngredient5: 'Red Wine Vinegar', strMeasure5: '1 tsp',
      strIngredient6: '', strMeasure6: '',
    };

    const porkWineRaw = {
      idMeal: '52999',
      strMeal: 'Braised Pork in Red Wine',
      strCategory: 'Pork',
      strArea: 'French',
      strInstructions: 'Sear bacon and pork belly.\nSimmer in red wine.',
      strMealThumb: 'http://insecure.example/pork.jpg',
      strYoutube: 'https://www.youtube.com/watch?v=abc123',
      strIngredient1: 'Pork Belly', strMeasure1: '400g',
      strIngredient2: 'Red Wine', strMeasure2: '1 cup',
    };

    const breakfastRaw = {
      idMeal: '53001',
      strMeal: 'Egg & Oats Breakfast',
      strCategory: 'Breakfast',
      strArea: 'International',
      strInstructions: 'Cook oats in coconut milk and top with boiled egg.',
      strMealThumb: 'https://www.themealdb.com/images/media/meals/oats.jpg',
      strYoutube: 'https://www.youtube.com/watch?v=oats123',
      strIngredient1: 'Oats', strMeasure1: '50g',
      strIngredient2: 'Egg', strMeasure2: '2',
      strIngredient3: 'Coconut Milk', strMeasure3: '100ml',
    };

    // normalizeMealDbRecipe checks
    const normChicken = JSON.parse(JSON.stringify(ctx.normalizeMealDbRecipe(halalChickenRaw)));
    assert.equal(normChicken.id, 'mealdb_52772');
    assert.equal(normChicken.servings, 2);
    assert.equal(normChicken.steps.length, 3);
    assert.equal(normChicken.ingredients.length, 5);
    assert.equal(normChicken.thumb, 'https://www.themealdb.com/images/media/meals/chicken.jpg');
    assert.equal(normChicken.youtube, '', 'Unsafe javascript: URL must be stripped');
    assert.equal(normChicken.halal, true, 'Red wine vinegar must not falsely flag alcohol');
    assert.ok(normChicken.contains.includes('meat'));
    assert.equal(normChicken.contains.includes('alcohol'), false);
    assert.equal(normChicken.evaluation.coveragePct, 100);
    assert.equal(normChicken.evaluation.needsAIEvaluation, false);
    assert.ok(normChicken.evaluation.perServing.protein > 45);
    assert.ok(normChicken.evaluation.total.micros.vitamin_k_mcg > 400);

    const normPork = JSON.parse(JSON.stringify(ctx.normalizeMealDbRecipe(porkWineRaw)));
    assert.equal(normPork.halal, false);
    assert.ok(normPork.contains.includes('pork'));
    assert.ok(normPork.contains.includes('alcohol'));
    assert.equal(normPork.thumb, '', 'Non-HTTPS http:// thumb must be stripped');
    assert.equal(normPork.youtube, 'https://www.youtube.com/watch?v=abc123');

    const normBreakfast = JSON.parse(JSON.stringify(ctx.normalizeMealDbRecipe(breakfastRaw)));
    assert.equal(normBreakfast.servings, 1, 'Breakfast category defaults to 1 serving');
    assert.equal(normBreakfast.halal, true);
    assert.ok(normBreakfast.contains.includes('egg'));
    assert.equal(normBreakfast.contains.includes('dairy'), false, 'Coconut milk must not falsely flag dairy');

    // searchMealDbRecipes: halalOnly filters out pork/alcohol, caches full recipes in IDB
    const searchRes = JSON.parse(JSON.stringify(await ctx.searchMealDbRecipes({
      query: 'Chicken',
      halalOnly: true,
      fetchImpl: async (url) => {
        assert.equal(url, `${vm.runInContext('MEALDB_API_BASE', ctx)}/search.php?s=Chicken`);
        return {
          ok: true,
          status: 200,
          async json() { return { meals: [halalChickenRaw, porkWineRaw] }; },
        };
      },
    })));
    assert.equal(searchRes.ok, true);
    assert.equal(searchRes.fromCache, false);
    assert.equal(searchRes.items.length, 1);
    assert.equal(searchRes.items[0].id, 'mealdb_52772');

    // filter.php endpoint returns stub items cleanly and respects halalOnly
    const filterRes = JSON.parse(JSON.stringify(await ctx.searchMealDbRecipes({
      ingredient: 'chicken',
      halalOnly: true,
      fetchImpl: async (url) => {
        assert.equal(url, `${vm.runInContext('MEALDB_API_BASE', ctx)}/filter.php?i=chicken`);
        return {
          ok: true,
          status: 200,
          async json() {
            return {
              meals: [
                { idMeal: '53001', strMeal: 'Egg & Oats Breakfast', strMealThumb: 'https://www.themealdb.com/oats.jpg' },
                { idMeal: '53002', strMeal: 'Bacon Chicken Wrap', strMealThumb: 'http://bad.example/bacon.jpg' },
              ],
            };
          },
        };
      },
    })));
    assert.equal(filterRes.ok, true);
    assert.equal(filterRes.items.length, 1);
    assert.deepEqual(filterRes.items[0], {
      id: 'mealdb_53001',
      idMeal: '53001',
      name: 'Egg & Oats Breakfast',
      thumb: 'https://www.themealdb.com/oats.jpg',
      stub: true,
    });

    // lookupMealDbRecipeById: hits cache for 52772, fetches & caches 53001
    let lookupFetches = 0;
    const cachedLookup = JSON.parse(JSON.stringify(await ctx.lookupMealDbRecipeById('52772', {
      fetchImpl: async () => { lookupFetches++; throw new Error('Should use cache'); },
    })));
    assert.equal(lookupFetches, 0);
    assert.equal(cachedLookup.ok, true);
    assert.equal(cachedLookup.fromCache, true);
    assert.equal(cachedLookup.recipe.id, 'mealdb_52772');

    const freshLookup = JSON.parse(JSON.stringify(await ctx.lookupMealDbRecipeById('53001', {
      fetchImpl: async (url) => {
        lookupFetches++;
        assert.equal(url, `${vm.runInContext('MEALDB_API_BASE', ctx)}/lookup.php?i=53001`);
        return {
          ok: true,
          status: 200,
          async json() { return { meals: [breakfastRaw] }; },
        };
      },
    })));
    assert.equal(lookupFetches, 1);
    assert.equal(freshLookup.ok, true);
    assert.equal(freshLookup.fromCache, false);
    assert.equal(freshLookup.recipe.servings, 1);
    assert.equal(freshLookup.recipe.evaluation.coveragePct, 100);

    // Fresh sandbox hydrates recipes from IDB and serves offline fallback on network error
    const { ctx: hydratedCtx } = setupNutritionPipeline({ indexedDB: mockIdb });
    const offlineSearch = JSON.parse(JSON.stringify(await hydratedCtx.searchMealDbRecipes({
      query: 'Chicken',
      halalOnly: true,
      fetchImpl: async () => { throw new Error('Offline'); },
    })));
    assert.equal(offlineSearch.ok, false);
    assert.equal(offlineSearch.fromCache, true);
    assert.equal(offlineSearch.items.length, 1);
    assert.equal(offlineSearch.items[0].id, 'mealdb_52772');

    const offlineLookup = JSON.parse(JSON.stringify(await hydratedCtx.lookupMealDbRecipeById('mealdb_53001', {
      fetchImpl: async () => { throw new Error('Offline'); },
    })));
    assert.equal(offlineLookup.ok, true);
    assert.equal(offlineLookup.fromCache, true);
    assert.equal(offlineLookup.recipe.name, 'Egg & Oats Breakfast');
  });

  function setupNutritionUISandbox(extraGlobals = {}, { withAI = false } = {}) {
    const elements = new Map();
    const keydownListeners = [];
    const toasts = [];
    let savedDishRenderCount = 0;

    const makeTrackedEl = (id = '') => {
      const el = makeElementStub(id);
      el.checked = false;
      let html = '';
      Object.defineProperty(el, 'innerHTML', {
        get() { return html; },
        set(val) {
          html = String(val || '');
          for (const m of html.matchAll(/<([a-z0-9-]+)\b([^>]*\bid="([^"]+)"[^>]*)>/gi)) {
            const attrs = m[2];
            const childId = m[3];
            let child = elements.get(childId);
            if (!child) {
              child = makeTrackedEl(childId);
              elements.set(childId, child);
            }
            const valMatch = attrs.match(/\bvalue="([^"]*)"/i);
            if (valMatch) child.value = valMatch[1];
            child.checked = /\bchecked\b/i.test(attrs);
            child.disabled = /\bdisabled\b/i.test(attrs);
          }
        },
        enumerable: true,
        configurable: true,
      });
      return el;
    };

    const ctx = createFitDashSandbox({
      setTimeout: () => 1,
      clearTimeout() {},
      setInterval: () => 1,
      clearInterval() {},
      showUndoToast(msg, undo) { toasts.push({ msg, undo }); },
      renderSavedCustomDishes() { savedDishRenderCount++; },
      getTodayCalorieTarget() { return 2000; },
      isFavoriteFood() { return false; },
      weights: [],
      userGoals: { calTarget: 2000, cuisinePref: 'both' },
      ...extraGlobals,
    });
    ctx.document.getElementById = (id) => elements.get(id) || null;
    ctx.document.createElement = (tag) => makeTrackedEl(tag);
    ctx.document.body.appendChild = (el) => {
      if (el && el.id) elements.set(el.id, el);
      return el;
    };
    ctx.document.addEventListener = (type, fn, capture) => {
      if (type === 'keydown') keydownListeners.push({ fn, capture: Boolean(capture) });
    };

    for (const staticId of ['cal-tracker-content', 'ingredient-builder', 'dish-name', 'quick-food-picker']) {
      elements.set(staticId, makeTrackedEl(staticId));
    }

    loadScripts(ctx, withAI
      ? ['js/data.js', 'js/state.js', 'js/nutrition-db.js', 'js/nutrition.js', 'js/ai.js']
      : ['js/data.js', 'js/state.js', 'js/nutrition-db.js', 'js/nutrition.js']);
    if (!withAI) {
      vm.runInContext(`
        let customDishes = safeLoad('fitdash_custom_dishes', []);
      `, ctx);
    }

    const dispatchEscape = () => {
      let stopped = false;
      const evt = { key: 'Escape', stopImmediatePropagation() { stopped = true; } };
      for (const l of keydownListeners.filter(x => x.capture)) {
        if (stopped) break;
        l.fn(evt);
      }
      for (const l of keydownListeners.filter(x => !x.capture)) {
        if (stopped) break;
        l.fn(evt);
      }
    };

    return {
      ctx,
      elements,
      toasts,
      dispatchEscape,
      getSavedDishRenderCount: () => savedDishRenderCount,
    };
  }

  it('openFoodSearchModal filters BD/INT offline foods, merges Open Food Facts search with fallback, and handles barcode lookup', async () => {
    const htmlSrc = readFileSync(join(ROOT, 'index.html'), 'utf8');
    assert.ok(htmlSrc.includes('id="open-mealdb-explorer-btn"'), 'index.html must include Explore Recipes button');
    assert.ok(htmlSrc.includes('id="open-food-search-btn"'), 'index.html must include Search Foods & Barcode button');
    const nutritionSrc = readFileSync(join(ROOT, 'js/nutrition.js'), 'utf8');
    assert.equal(/backdrop-filter/i.test(nutritionSrc), false, 'js/nutrition.js must not use backdrop-filter');

    let failOnline = false;
    const mockFetch = async (url) => {
      if (failOnline) throw new Error('Offline network');
      if (url.includes('search.pl')) {
        return {
          ok: true,
          status: 200,
          async json() {
            return {
              products: [
                {
                  code: '8901112223334',
                  product_name: 'Pran High Protein <script>xss</script> Curd',
                  brands: 'Pran',
                  countries: 'Bangladesh',
                  nutriments: {
                    'energy-kcal_100g': 92,
                    proteins_100g: 10.5,
                    carbohydrates_100g: 5.5,
                    fat_100g: 3.0,
                    calcium_100g: 0.14,
                  },
                },
              ],
            };
          },
        };
      }
      if (url.includes('/api/v2/product/8904445556667.json')) {
        return {
          ok: true,
          status: 200,
          async json() {
            return {
              status: 1,
              product: {
                code: '8904445556667',
                product_name: 'Aarong Low Fat Milk',
                brands: 'Aarong',
                countries: 'Bangladesh',
                nutriments: {
                  'energy-kcal_100g': 48,
                  proteins_100g: 3.4,
                  carbohydrates_100g: 4.9,
                  fat_100g: 1.5,
                  calcium_100g: 0.125,
                },
              },
            };
          },
        };
      }
      return { ok: false, status: 404, async json() { return {}; } };
    };

    const { ctx, elements } = setupNutritionUISandbox({ fetch: mockFetch });
    ctx.openFoodSearchModal();

    const modal = elements.get('food-search-modal');
    assert.ok(modal, 'Expected #food-search-modal to be created');
    assert.equal(modal.style.display, 'flex');
    assert.match(elements.get('ndb-food-db-meta').textContent, /offline foods/i);

    const resultsEl = elements.get('ndb-food-results');
    assert.ok(resultsEl.innerHTML.includes('logFoodFromSearch(this.dataset.foodId)'));
    assert.ok(resultsEl.innerHTML.includes('addFoodFromSearchToBuilder(this.dataset.foodId)'));

    // Offline BD filtering
    elements.get('ndb-food-country').value = 'BD';
    elements.get('ndb-food-query').value = 'hilsha';
    ctx.renderFoodSearchResults();
    assert.ok(resultsEl.innerHTML.includes('Hilsha'));
    assert.equal(resultsEl.innerHTML.includes('Salmon'), false);

    // Offline INT filtering
    elements.get('ndb-food-country').value = 'INT';
    elements.get('ndb-food-query').value = 'salmon';
    ctx.renderFoodSearchResults();
    assert.ok(resultsEl.innerHTML.includes('Salmon'));
    assert.equal(resultsEl.innerHTML.includes('Hilsha'), false);

    // Mocked Open Food Facts search merges safely & escapes HTML
    elements.get('ndb-food-country').value = '';
    elements.get('ndb-food-query').value = 'curd';
    const offRes = await ctx.runOpenFoodFactsSearch();
    assert.equal(offRes.ok, true);
    assert.equal(elements.get('ndb-off-search-btn').disabled, false);
    assert.ok(resultsEl.innerHTML.includes('Pran High Protein'));
    assert.ok(resultsEl.innerHTML.includes('Open Food Facts'));
    assert.equal(resultsEl.innerHTML.includes('<script>'), false, 'OFF product names must be HTML-escaped');

    // Offline error fallback does not throw and keeps local/cached results
    failOnline = true;
    const fbRes = await ctx.runOpenFoodFactsSearch();
    assert.equal(fbRes.ok, false);
    assert.equal(elements.get('ndb-off-search-btn').disabled, false);
    assert.match(elements.get('ndb-food-status').textContent, /fallback|offline/i);
    assert.ok(resultsEl.innerHTML.includes('Pran High Protein') || resultsEl.innerHTML.includes('Tok Doi'));

    // Barcode lookup renders matched product at the top of #ndb-food-results
    failOnline = false;
    elements.get('ndb-barcode-input').value = '8904445556667';
    const bcRes = await ctx.runBarcodeLookup();
    assert.equal(bcRes.ok, true);
    assert.equal(elements.get('ndb-barcode-btn').disabled, false);
    assert.ok(resultsEl.innerHTML.indexOf('Aarong Low Fat Milk') >= 0);
    assert.ok(resultsEl.innerHTML.indexOf('Aarong Low Fat Milk') < resultsEl.innerHTML.indexOf('Tok Doi') || !resultsEl.innerHTML.includes('Tok Doi'));
  });

  it('logFoodFromSearch, renderCalorieTracker, and addFoodFromSearchToBuilder -> createIngredientDish preserve all 15 micronutrients', () => {
    const { ctx, elements, toasts } = setupNutritionUISandbox();

    // Empty state preserved when no entries carry .micros
    ctx.renderCalorieTracker();
    const calEl = elements.get('cal-tracker-content');
    assert.ok(calEl.innerHTML.includes('Add food first, then estimate fiber'));
    assert.equal(calEl.innerHTML.includes('Tracked from'), false);

    // Log 200g Spinach via Food Search -> scales macros + all 15 micros
    ctx.openFoodSearchModal('log');
    elements.get('ndb-food-query').value = 'spinach';
    elements.get('ndb-food-grams').value = '200';
    ctx.renderFoodSearchResults();

    const logged = JSON.parse(JSON.stringify(ctx.logFoodFromSearch('spinach')));
    assert.ok(logged && logged.entry);
    assert.equal(logged.entry.grams, 200);
    assert.equal(logged.entry.calories, 46);
    assert.equal(logged.entry.source, 'offline-db');
    assert.equal(logged.entry.foodId, 'spinach');
    assert.equal(logged.entry.micros.fiber_g, 4.4);
    assert.equal(logged.entry.micros.vitamin_k_mcg, 965.8);
    assert.equal(Object.keys(logged.entry.micros).length, 15);
    assert.equal(toasts.length, 1);

    // renderCalorieTracker renders summed logged micros without mutating micronutrientLog[today]
    assert.equal(vm.runInContext('micronutrientLog[getLocalDateStr()]', ctx), undefined);
    assert.ok(calEl.innerHTML.includes('Tracked from 1 logged food(s) — tap Estimate micros for full AI coverage'));
    assert.ok(calEl.innerHTML.includes('965.8mcg'));

    // Ingredient Builder button + addFoodFromSearchToBuilder -> createIngredientDish sums macros + micros
    ctx.renderIngredientBuilder();
    assert.ok(elements.get('ingredient-builder').innerHTML.includes("openFoodSearchModal('ingredient')"));

    ctx.openFoodSearchModal('ingredient');
    elements.get('ndb-food-query').value = 'chicken breast';
    elements.get('ndb-food-grams').value = '150';
    ctx.renderFoodSearchResults();
    const addedChicken = JSON.parse(JSON.stringify(ctx.addFoodFromSearchToBuilder('chicken-breast')));
    assert.equal(addedChicken.grams, 150);
    assert.ok(addedChicken.micros && addedChicken.micros.phosphorus_mg > 300);

    elements.get('ndb-food-query').value = 'basmati rice';
    elements.get('ndb-food-grams').value = '200';
    ctx.renderFoodSearchResults();
    const addedRice = JSON.parse(JSON.stringify(ctx.addFoodFromSearchToBuilder('basmati-rice')));
    assert.equal(addedRice.grams, 200);
    assert.ok(addedRice.micros && addedRice.micros.folate_mcg > 10);

    elements.get('dish-name').value = 'BD Chicken Rice Bowl';
    ctx.createIngredientDish();

    const todayEntries = JSON.parse(JSON.stringify(vm.runInContext('calorieLog[getLocalDateStr()]', ctx)));
    assert.equal(todayEntries.length, 2);
    const dishEntry = todayEntries[1];
    assert.equal(dishEntry.name, 'BD Chicken Rice Bowl');
    assert.equal(dishEntry.source, 'dish');
    assert.equal(dishEntry.grams, 350);
    assert.ok(dishEntry.micros, 'Dish built from DB foods must preserve summed micros');
    assert.equal(Object.keys(dishEntry.micros).length, 15);
    assert.equal(dishEntry.micros.phosphorus_mg, Math.round((addedChicken.micros.phosphorus_mg + addedRice.micros.phosphorus_mg) * 100) / 100);
    assert.ok(calEl.innerHTML.includes('Tracked from 2 logged food(s)'));

    // Dish built without micro-bearing items omits .micros cleanly
    vm.runInContext(`ingredientBuilder = { name: 'Plain Test', items: [{ name: 'Plain', grams: 100, calories: 100, protein: 5, carbs: 10, fat: 2 }] };`, ctx);
    elements.get('dish-name').value = 'Plain Dish';
    ctx.createIngredientDish();
    const plainEntry = JSON.parse(JSON.stringify(vm.runInContext('calorieLog[getLocalDateStr()][2]', ctx)));
    assert.equal('micros' in plainEntry, false);
  });

  it('TheMealDB Explorer handles halalOnly, post-lookup pork/wine guard, Escape stacking, URL sanitization, scaling, logging, and saving', async () => {
    const halalMeal = {
      idMeal: '52772',
      strMeal: 'Grilled Salmon <img src=x onerror=1> Bowl',
      strCategory: 'Seafood',
      strArea: 'Nordic',
      strInstructions: 'Season salmon with olive oil.\nGrill and serve with spinach.',
      strMealThumb: 'https://www.themealdb.com/images/salmon.jpg',
      strYoutube: 'javascript:alert(1)',
      strIngredient1: 'Salmon', strMeasure1: '200g',
      strIngredient2: 'Spinach', strMeasure2: '100g',
      strIngredient3: 'Olive Oil', strMeasure3: '1 tbsp',
      strIngredient4: 'Saffron Threads', strMeasure4: '1 pinch',
    };

    const hiddenNonHalalFull = {
      idMeal: '52888',
      strMeal: 'Savory Herb Stew',
      strCategory: 'Beef',
      strArea: 'French',
      strInstructions: 'Brown bacon and beef.\nDeglaze with red wine.',
      strMealThumb: 'http://insecure.example/stew.jpg',
      strYoutube: 'http://insecure.example/video',
      strIngredient1: 'Beef', strMeasure1: '300g',
      strIngredient2: 'Bacon', strMeasure2: '80g',
      strIngredient3: 'Red Wine', strMeasure3: '1 cup',
    };

    const mockFetch = async (url) => {
      if (url.includes('filter.php?i=beef')) {
        return {
          ok: true,
          status: 200,
          async json() {
            return {
              meals: [
                { idMeal: '52888', strMeal: 'Savory Herb Stew', strMealThumb: 'http://insecure.example/stew.jpg' },
                { idMeal: '52901', strMeal: 'Pork Belly Bites', strMealThumb: 'https://www.themealdb.com/pork.jpg' },
              ],
            };
          },
        };
      }
      if (url.includes('lookup.php?i=52888')) {
        return { ok: true, status: 200, async json() { return { meals: [hiddenNonHalalFull] }; } };
      }
      if (url.includes('search.php?s=Salmon')) {
        return { ok: true, status: 200, async json() { return { meals: [halalMeal] }; } };
      }
      return { ok: true, status: 200, async json() { return { meals: [] }; } };
    };

    const { ctx, elements, dispatchEscape, getSavedDishRenderCount } = setupNutritionUISandbox({ fetch: mockFetch });
    ctx.openMealDbExplorerModal();

    const explorerModal = elements.get('mealdb-explorer-modal');
    assert.ok(explorerModal);
    assert.equal(explorerModal.style.display, 'flex');
    assert.equal(elements.get('ndb-halal-only').checked, true);

    // Filter search returns stub for Savory Herb Stew (name didn't mention pork/wine, Pork Belly filtered out)
    elements.get('ndb-recipe-mode').value = 'ingredient';
    elements.get('ndb-recipe-query').value = 'beef';
    const filterRes = await ctx.runMealDbRecipeSearch();
    assert.equal(filterRes.ok, true);
    assert.equal(filterRes.items.length, 1);
    assert.equal(filterRes.items[0].idMeal, '52888');
    assert.equal(elements.get('ndb-recipe-results').innerHTML.includes('http://insecure.example'), false, 'Non-HTTPS thumb must be omitted');

    // CRITICAL post-lookup halal check: opening stub 52888 hydrates full ingredients (bacon + red wine),
    // shows prominent warning naming pork/alcohol, and disables Log Serving & Save to Dishes
    await ctx.openMealDbRecipeDetail('52888');
    const detailModal = elements.get('ndb-recipe-detail-modal');
    assert.ok(detailModal);
    assert.equal(detailModal.style.display, 'flex');
    assert.ok(detailModal.innerHTML.includes('ndb-halal-warn'));
    assert.ok(detailModal.innerHTML.includes('pork'));
    assert.ok(detailModal.innerHTML.includes('alcohol'));
    assert.equal(elements.get('ndb-detail-log-btn').disabled, true, 'Log Serving must be disabled while Halal-only is active');
    assert.equal(elements.get('ndb-detail-save-btn').disabled, true, 'Save to Dishes must be disabled while Halal-only is active');
    assert.equal(ctx.logMealDbRecipe(), null, 'Programmatic log must also be blocked while halal-locked');
    assert.equal(detailModal.innerHTML.includes('http://insecure.example'), false, 'Non-HTTPS thumb/youtube must be omitted');

    // Unchecking Halal-only unlocks the buttons
    elements.get('ndb-halal-only').checked = false;
    ctx.onMealDbHalalFilterChange();
    assert.equal(elements.get('ndb-detail-log-btn').disabled, false);
    assert.equal(elements.get('ndb-detail-save-btn').disabled, false);

    // Escape stacking: first Escape closes detail modal, keeping explorer open; second closes explorer
    dispatchEscape();
    assert.equal(detailModal.style.display, 'none');
    assert.equal(explorerModal.style.display, 'flex');
    dispatchEscape();
    assert.equal(explorerModal.style.display, 'none');

    // Re-open explorer, search halal Salmon recipe, verify XSS escaping, javascript: URL rejection, scaling, logging, and saving
    ctx.openMealDbExplorerModal();
    elements.get('ndb-halal-only').checked = true;
    elements.get('ndb-recipe-mode').value = 'name';
    elements.get('ndb-recipe-query').value = 'Salmon';
    const salmonRes = await ctx.runMealDbRecipeSearch();
    assert.equal(salmonRes.ok, true);
    assert.equal(salmonRes.items.length, 1);

    const recipe = await ctx.openMealDbRecipeDetail('52772');
    assert.ok(recipe);
    assert.equal(detailModal.style.display, 'flex');
    assert.equal(detailModal.innerHTML.includes('<img src=x'), false, 'Recipe title must be HTML-escaped');
    assert.equal(detailModal.innerHTML.includes('javascript:'), false, 'javascript: YouTube URL must be stripped');
    assert.ok(detailModal.innerHTML.includes('https://www.themealdb.com/images/salmon.jpg'));
    assert.ok(detailModal.innerHTML.includes('3/4 ingredients matched'));
    assert.ok(detailModal.innerHTML.includes('Saffron Threads'));
    assert.equal(elements.get('ndb-detail-log-btn').disabled, false);

    // Portion scaling: 1x -> 2x doubles kcal and micros
    const baseTotals = JSON.parse(JSON.stringify(ctx.updateMealDbDetailTotals()));
    elements.get('ndb-detail-servings').value = '2';
    const doubledTotals = JSON.parse(JSON.stringify(ctx.updateMealDbDetailTotals()));
    assert.equal(doubledTotals.factor, 2);
    assert.ok(Math.abs(doubledTotals.kcal - baseTotals.kcal * 2) <= 2);
    assert.ok(Math.abs(doubledTotals.micros.vitamin_d_mcg - baseTotals.micros.vitamin_d_mcg * 2) <= 0.1);
    assert.ok(elements.get('ndb-detail-macros').innerHTML.includes(`${doubledTotals.kcal}`));

    // Log 2 servings -> attaches scaled 15 micros, source 'mealdb', mealdbId, servingsLogged
    const loggedMeal = JSON.parse(JSON.stringify(ctx.logMealDbRecipe()));
    assert.ok(loggedMeal && loggedMeal.entry);
    assert.equal(loggedMeal.entry.source, 'mealdb');
    assert.equal(loggedMeal.entry.mealdbId, '52772');
    assert.equal(loggedMeal.entry.servingsLogged, 2);
    assert.equal(Object.keys(loggedMeal.entry.micros).length, 15);
    assert.ok(loggedMeal.entry.micros.vitamin_d_mcg > 15);

    // Save to Dishes -> persists into fitdash_custom_dishes and calls renderSavedCustomDishes()
    const savedDish = JSON.parse(JSON.stringify(ctx.saveMealDbRecipeAsDish()));
    assert.ok(savedDish);
    assert.equal(savedDish.source, 'mealdb');
    assert.equal(savedDish.mealdbId, '52772');
    assert.equal(Object.keys(savedDish.micros).length, 15);
    assert.equal(getSavedDishRenderCount(), 1);
    const persistedDishes = JSON.parse(ctx.localStorage.getItem('fitdash_custom_dishes'));
    assert.equal(persistedDishes.length, 1);
    assert.equal(persistedDishes[0].mealdbId, '52772');
  });

  it('evaluateNutritionWithAI sanitizes AI totals/perServing micros, maps calories->kcal, and rejects offline/missing key/malformed JSON', async () => {
    const { ctx } = setupNutritionUISandbox({
      aiConfig: { provider: 'groq', model: 'llama-3.1-8b-instant', apiKeys: { groq: 'test-key-ai' } },
      getProviderApiKey(p) { return (ctx.aiConfig.apiKeys && ctx.aiConfig.apiKeys[p]) || ''; },
    }, { withAI: true });

    let capturedOpts = null;
    let capturedMessages = null;
    const aiRes = JSON.parse(JSON.stringify(await ctx.evaluateNutritionWithAI('Saffron Chicken Pilaf', [
      { name: 'Chicken Breast', measure: '300g', grams: 300 },
      ['Basmati Rice', 200],
      '1 pinch Saffron Threads',
    ], {
      servings: 2,
      callAIImpl: async (messages, opts) => {
        capturedMessages = messages;
        capturedOpts = opts;
        return 'Sure! Here is the breakdown:\n```json\n' + JSON.stringify({
          grams: 510,
          calories: 820.46,
          protein: 98.2,
          carbs: -15,
          fat: '14.44',
          micros: {
            fiber_g: 3.4,
            sodium_mg: 420,
            potassium_mg: 980,
            calcium_mg: 65,
            iron_mg: 4.2,
            magnesium_mg: 112,
            zinc_mg: 4.1,
            phosphorus_mg: 760,
            folate_mcg: 38,
            vitamin_a_mcg: -20,
            vitamin_c_mg: 6.5,
            vitamin_d_mcg: 0.4,
            vitamin_e_mg: 2.2,
            vitamin_k_mcg: 12.6,
            vitamin_b12_mcg: '1.12',
          },
          note: 'High protein saffron rice dish.',
        }) + '\n```';
      },
    })));

    assert.equal(capturedOpts.temperature, 0.2);
    assert.ok(capturedMessages[0].content.includes('vitamin_b12_mcg'));
    assert.equal(aiRes.source, 'ai');
    assert.equal(aiRes.servings, 2);
    assert.equal(aiRes.matchedCount, 3);
    assert.equal(aiRes.totalCount, 3);
    assert.equal(aiRes.coveragePct, 100);
    assert.equal(aiRes.needsAIEvaluation, false);
    assert.equal(aiRes.note, 'High protein saffron rice dish.');
    assert.equal(aiRes.total.kcal, 820.5, 'calories must map to kcal and round to 1dp');
    assert.equal(aiRes.total.carbs, 0, 'Negative carbs must clamp to 0');
    assert.equal(aiRes.total.micros.vitamin_a_mcg, 0, 'Negative micro must clamp to 0');
    assert.equal(aiRes.total.micros.vitamin_b12_mcg, 1.12);
    assert.equal(aiRes.perServing.kcal, 410.3);
    assert.equal(aiRes.perServing.protein, 49.1);
    assert.equal(aiRes.perServing.micros.vitamin_b12_mcg, 0.56);
    assert.equal(Object.keys(aiRes.perServing.micros).length, 15);

    // Rejects empty ingredients, malformed JSON, and missing macros
    await assert.rejects(() => ctx.evaluateNutritionWithAI('Empty', [], { callAIImpl: async () => '{}' }), /ingredient/i);
    await assert.rejects(() => ctx.evaluateNutritionWithAI('Bad', ['Egg'], { callAIImpl: async () => 'Not JSON' }), /valid nutrition JSON/i);
    await assert.rejects(() => ctx.evaluateNutritionWithAI('NoMacro', ['Egg'], { callAIImpl: async () => '{"note":"only note"}' }), /missing macro/i);

    // Rejects missing API key when no callAIImpl override
    ctx.aiConfig.apiKeys = {};
    await assert.rejects(() => ctx.evaluateNutritionWithAI('Rice', ['Basmati rice']), /Settings -> AI Coach/i);

    // Rejects offline state when no callAIImpl override
    ctx.aiConfig.apiKeys = { groq: 'test-key-ai' };
    ctx.navigator.onLine = false;
    await assert.rejects(() => ctx.evaluateNutritionWithAI('Rice', ['Basmati rice']), /offline/i);
  });

  it('evaluateMealDbRecipeWithAI upgrades detail modal + logs AI micros, and preserves offline evaluation on error', async () => {
    const recipeRaw = {
      idMeal: '52790',
      strMeal: 'Saffron Salmon Curry',
      strCategory: 'Seafood',
      strArea: 'South Asian',
      strInstructions: 'Simmer salmon with spinach and saffron.',
      strMealThumb: 'https://www.themealdb.com/images/curry.jpg',
      strIngredient1: 'Salmon', strMeasure1: '200g',
      strIngredient2: 'Spinach', strMeasure2: '100g',
      strIngredient3: 'Saffron Threads', strMeasure3: '1 pinch',
    };

    const { ctx, elements } = setupNutritionUISandbox({
      aiConfig: { provider: 'groq', model: 'llama-3.1-8b-instant', apiKeys: { groq: 'test-key-ai' } },
      getProviderApiKey(p) { return (ctx.aiConfig.apiKeys && ctx.aiConfig.apiKeys[p]) || ''; },
      fetch: async () => ({ ok: true, status: 200, async json() { return { meals: [recipeRaw] }; } }),
    }, { withAI: true });

    ctx.openMealDbExplorerModal();
    await ctx.openMealDbRecipeDetail('52790');

    const covEl = elements.get('ndb-detail-coverage');
    assert.ok(covEl.innerHTML.includes('Offline Evaluation'));
    assert.ok(elements.get('ndb-detail-ai-btn'), 'Expected #ndb-detail-ai-btn in detail modal');

    const beforeOfflineKcal = vm.runInContext('_mealDbActiveRecipe.evaluation.perServing.kcal', ctx);
    assert.equal(vm.runInContext('_mealDbActiveRecipe.evaluation.source', ctx), 'offline');

    // Error path: preserves offline evaluation without throwing
    ctx.callAI = async () => { throw new Error('Provider rate limited'); };
    const failedRes = await ctx.evaluateMealDbRecipeWithAI();
    assert.equal(failedRes, null);
    assert.equal(elements.get('ndb-detail-ai-btn').disabled, false);
    assert.match(elements.get('ndb-detail-status').textContent, /offline evaluation remains active/i);
    assert.equal(vm.runInContext('_mealDbActiveRecipe.evaluation.source', ctx), 'offline');
    assert.equal(vm.runInContext('_mealDbActiveRecipe.evaluation.perServing.kcal', ctx), beforeOfflineKcal);

    // Success path: upgrades evaluation to AI live + updates coverage + logs scaled AI micros
    ctx.callAI = async () => JSON.stringify({
      grams: 320,
      kcal: 540,
      protein: 46,
      carbs: 10,
      fat: 32,
      micros: {
        fiber_g: 4.0, sodium_mg: 260, potassium_mg: 1240, calcium_mg: 140, iron_mg: 4.4,
        magnesium_mg: 150, zinc_mg: 1.8, phosphorus_mg: 560, folate_mcg: 240, vitamin_a_mcg: 580,
        vitamin_c_mg: 30, vitamin_d_mcg: 24.0, vitamin_e_mg: 5.0, vitamin_k_mcg: 500, vitamin_b12_mcg: 7.0,
      },
      note: 'Rich in omega-3, vitamin D, and vitamin K.',
    });

    const upgraded = JSON.parse(JSON.stringify(await ctx.evaluateMealDbRecipeWithAI()));
    assert.ok(upgraded);
    assert.equal(upgraded.source, 'ai');
    assert.equal(upgraded.perServing.kcal, 270);
    assert.equal(upgraded.perServing.micros.vitamin_d_mcg, 12);
    assert.equal(elements.get('ndb-detail-ai-btn').disabled, false);
    assert.ok(covEl.innerHTML.includes('AI Live Evaluation'));
    assert.ok(covEl.innerHTML.includes('Rich in omega-3'));
    assert.ok(elements.get('ndb-detail-macros').innerHTML.includes('270'));

    const logged = JSON.parse(JSON.stringify(ctx.logMealDbRecipe()));
    assert.equal(logged.entry.calories, 270);
    assert.equal(logged.entry.micros.vitamin_d_mcg, 12);
    assert.equal(logged.entry.micros.vitamin_b12_mcg, 3.5);
  });

  it('evaluateBuilderDishWithAI attaches AI-evaluated 15 micros in createIngredientDish and clears aiMicros on reset/change', async () => {
    const { ctx, elements } = setupNutritionUISandbox({
      aiConfig: { provider: 'groq', model: 'llama-3.1-8b-instant', apiKeys: { groq: 'test-key-ai' } },
      getProviderApiKey(p) { return (ctx.aiConfig.apiKeys && ctx.aiConfig.apiKeys[p]) || ''; },
    }, { withAI: true });

    // Empty builder hides #ib-ai-eval-btn
    ctx.renderIngredientBuilder();
    assert.equal(elements.get('ingredient-builder').innerHTML.includes('id="ib-ai-eval-btn"'), false);

    // Seed custom builder items (without offline micros)
    vm.runInContext(`
      ingredientBuilder = {
        name: 'Custom Khichuri',
        items: [
          { name: 'Chinigura Rice', grams: 120, calories: 160, protein: 3, carbs: 35, fat: 0.5 },
          { name: 'Roasted Moong Dal', grams: 80, calories: 90, protein: 6, carbs: 16, fat: 0.4 },
        ],
        aiMicros: null,
      };
    `, ctx);
    ctx.renderIngredientBuilder();
    assert.ok(elements.get('ingredient-builder').innerHTML.includes('id="ib-ai-eval-btn"'));
    assert.ok(elements.get('ingredient-builder').innerHTML.includes('id="ib-ai-status"'));

    // Error path does not throw and leaves aiMicros null
    ctx.callAI = async () => { throw new Error('Timeout'); };
    assert.equal(await ctx.evaluateBuilderDishWithAI(), null);
    assert.equal(vm.runInContext('ingredientBuilder.aiMicros', ctx), null);
    assert.equal(elements.get('ib-ai-eval-btn').disabled, false);
    assert.match(elements.get('ib-ai-status').textContent, /unavailable|remain active/i);

    // Success path stores AI 15 micros and createIngredientDish persists them onto logged dish
    ctx.callAI = async () => JSON.stringify({
      grams: 200,
      kcal: 250,
      protein: 9,
      carbs: 51,
      fat: 0.9,
      micros: {
        fiber_g: 6.5, sodium_mg: 18, potassium_mg: 310, calcium_mg: 34, iron_mg: 2.4,
        magnesium_mg: 58, zinc_mg: 1.5, phosphorus_mg: 145, folate_mcg: 132, vitamin_a_mcg: 4,
        vitamin_c_mg: 1.2, vitamin_d_mcg: 0, vitamin_e_mg: 0.3, vitamin_k_mcg: 2.5, vitamin_b12_mcg: 0,
      },
      note: 'Balanced lentil-rice amino profile.',
    });

    const evalRes = await ctx.evaluateBuilderDishWithAI();
    assert.ok(evalRes);
    assert.equal(elements.get('ib-ai-eval-btn').disabled, false);
    assert.equal(vm.runInContext('ingredientBuilder.aiMicros.folate_mcg', ctx), 132);
    assert.match(elements.get('ib-ai-status').textContent, /15 micronutrients/i);

    elements.get('dish-name').value = 'Custom Khichuri';
    ctx.createIngredientDish();

    const todayEntries = JSON.parse(JSON.stringify(vm.runInContext('calorieLog[getLocalDateStr()]', ctx)));
    assert.equal(todayEntries.length, 1);
    assert.equal(todayEntries[0].name, 'Custom Khichuri');
    assert.equal(todayEntries[0].micros.folate_mcg, 132);
    assert.equal(todayEntries[0].micros.fiber_g, 6.5);
    assert.equal(Object.keys(todayEntries[0].micros).length, 15);
    assert.equal(vm.runInContext('ingredientBuilder.aiMicros', ctx), null, 'clearIngredientBuilder must clear aiMicros');

    // Removing an item also invalidates stale aiMicros
    vm.runInContext(`
      ingredientBuilder = {
        name: 'Test',
        items: [{ name: 'A', grams: 100, calories: 100, protein: 5, carbs: 10, fat: 2 }],
        aiMicros: { fiber_g: 5 },
      };
    `, ctx);
    ctx.removeIngredientFromDish(0);
    assert.equal(vm.runInContext('ingredientBuilder.aiMicros', ctx), null);
  });

  it('service-worker v36 caches js/nutrition-db.js directly before js/nutrition.js in APP_SHELL', () => {
    const sw = readFileSync(join(ROOT, 'service-worker.js'), 'utf8');
    assert.match(sw, /const\s+CACHE_NAME\s*=\s*'fitdash-shell-v36'/);
    assert.ok(
      sw.includes("'./js/nutrition-db.js', './js/nutrition.js'"),
      'APP_SHELL must include ./js/nutrition-db.js directly before ./js/nutrition.js'
    );
  });

  it('loadSavedRecipe and scaleSavedRecipe clear stale aiMicros/status, scale per-item micros without mutating savedRecipes, and ignore superseded AI calls', async () => {
    const { ctx, elements } = setupNutritionUISandbox({
      aiConfig: { provider: 'groq', model: 'llama-3.1-8b-instant', apiKeys: { groq: 'test-key-ai' } },
      getProviderApiKey(p) { return (ctx.aiConfig.apiKeys && ctx.aiConfig.apiKeys[p]) || ''; },
      prompt: () => '2',
    }, { withAI: true });

    vm.runInContext(`
      savedRecipes = [{
        name: 'Spinach Egg Bowl',
        items: [{
          name: 'Spinach',
          grams: 100,
          calories: 23,
          protein: 2.9,
          carbs: 3.6,
          fat: 0.4,
          micros: {
            fiber_g: 2.2, sodium_mg: 79, potassium_mg: 558, calcium_mg: 99, iron_mg: 2.7,
            magnesium_mg: 79, zinc_mg: 0.5, phosphorus_mg: 49, folate_mcg: 194, vitamin_a_mcg: 469,
            vitamin_c_mg: 28.1, vitamin_d_mcg: 0, vitamin_e_mg: 2.0, vitamin_k_mcg: 482.9, vitamin_b12_mcg: 0,
          },
        }],
      }];
      ingredientBuilder = {
        name: 'Old Draft',
        items: [{ name: 'Oats', grams: 50, calories: 190, protein: 6, carbs: 34, fat: 3 }],
        aiMicros: { fiber_g: 99 },
      };
    `, ctx);
    ctx.renderIngredientBuilder();
    elements.get('ib-ai-status').textContent = 'Stale AI status text';

    // loadSavedRecipe clears aiMicros & status and clones micros deeply
    ctx.loadSavedRecipe(0);
    assert.equal(vm.runInContext('ingredientBuilder.aiMicros', ctx), null);
    assert.equal(elements.get('ib-ai-status').textContent, '');
    vm.runInContext('ingredientBuilder.items[0].micros.fiber_g = 999;', ctx);
    assert.equal(vm.runInContext('savedRecipes[0].items[0].micros.fiber_g', ctx), 2.2);

    // scaleSavedRecipe(0) with factor 2 clears aiMicros & status and doubles item micros without mutating savedRecipes
    vm.runInContext('ingredientBuilder.aiMicros = { fiber_g: 88 };', ctx);
    elements.get('ib-ai-status').textContent = 'Another stale status';
    ctx.scaleSavedRecipe(0);
    assert.equal(vm.runInContext('ingredientBuilder.aiMicros', ctx), null);
    assert.equal(elements.get('ib-ai-status').textContent, '');
    assert.equal(vm.runInContext('ingredientBuilder.items[0].grams', ctx), 200);
    assert.equal(vm.runInContext('ingredientBuilder.items[0].micros.fiber_g', ctx), 4.4);
    assert.equal(vm.runInContext('ingredientBuilder.items[0].micros.iron_mg', ctx), 5.4);
    assert.equal(vm.runInContext('savedRecipes[0].items[0].grams', ctx), 100);
    assert.equal(vm.runInContext('savedRecipes[0].items[0].micros.fiber_g', ctx), 2.2);

    // In-flight evaluateBuilderDishWithAI superseded by loadSavedRecipe is ignored and must not re-enable a newer in-flight call's button
    const aiResolvers = [];
    ctx.callAI = () => new Promise(res => { aiResolvers.push(res); });
    const pendingEval1 = ctx.evaluateBuilderDishWithAI();
    ctx.loadSavedRecipe(0);
    const pendingEval2 = ctx.evaluateBuilderDishWithAI();
    assert.equal(elements.get('ib-ai-eval-btn').disabled, true, 'Second in-flight call must disable #ib-ai-eval-btn');

    aiResolvers[0](JSON.stringify({
      grams: 200, kcal: 46, protein: 5.8, carbs: 7.2, fat: 0.8,
      micros: { fiber_g: 12, iron_mg: 9 },
    }));
    const evalResult1 = await pendingEval1;
    assert.equal(evalResult1, null, 'Superseded evaluateBuilderDishWithAI must resolve to null');
    assert.equal(vm.runInContext('ingredientBuilder.aiMicros', ctx), null);
    assert.equal(elements.get('ib-ai-eval-btn').disabled, true, 'Superseded finally must not re-enable #ib-ai-eval-btn while a newer call is in flight');

    aiResolvers[1](JSON.stringify({
      grams: 100, kcal: 23, protein: 2.9, carbs: 3.6, fat: 0.4,
      micros: { fiber_g: 4.5, iron_mg: 3.1 },
    }));
    const evalResult2 = await pendingEval2;
    assert.ok(evalResult2);
    assert.equal(vm.runInContext('ingredientBuilder.aiMicros.fiber_g', ctx), 4.5);
    assert.equal(elements.get('ib-ai-eval-btn').disabled, false, 'Active evaluateBuilderDishWithAI must re-enable #ib-ai-eval-btn on completion');
  });

  it('nutrition audit guards: hvCostLabel, renderMicronutrientValues, Food Search hydration, and MealDB detail/AI race guards', async () => {
    const { ctx, elements } = setupNutritionUISandbox({
      aiConfig: { provider: 'groq', model: 'llama-3.1-8b-instant', apiKeys: { groq: 'test-key-ai' } },
      getProviderApiKey(p) { return (ctx.aiConfig.apiKeys && ctx.aiConfig.apiKeys[p]) || ''; },
    }, { withAI: true });

    // hvCostLabel does not treat null/empty/boolean as 0 BDT
    assert.equal(ctx.hvCostLabel(null, 4.5, 'bd'), '≈ $4.5');
    assert.equal(ctx.hvCostLabel('', 4.5, 'bd'), '≈ $4.5');
    assert.equal(ctx.hvCostLabel(false, 4.5, 'bd'), '≈ $4.5');
    assert.equal(ctx.hvCostLabel(null, null, 'bd'), '');

    // renderMicronutrientValues guards NaN, Infinity, negative, and null
    const badMicroHtml = ctx.renderMicronutrientValues({ fiber_g: NaN, iron_mg: Infinity, zinc_mg: -5 });
    assert.equal(/NaN|Infinity|-5/.test(badMicroHtml), false);
    const nullMicroHtml = ctx.renderMicronutrientValues(null);
    assert.equal(/NaN|Infinity|undefined/.test(nullMicroHtml), false);

    // openFoodSearchModal triggers hydration when !hydrated and refreshes counts/results
    let foodHydrateCalls = 0;
    let resolveFoodHydrate;
    ctx.hydrateNutritionDbFromIDB = () => {
      foodHydrateCalls++;
      return new Promise(res => { resolveFoodHydrate = res; });
    };
    ctx.openFoodSearchModal('log');
    assert.equal(foodHydrateCalls, 1);

    vm.runInContext(`
      _ndbState.hydrated = true;
      _ndbUpsertCachedFood({
        id: 'off_888000111',
        name: 'IDB Hydrated Kefir',
        country: 'INT',
        category: 'dairy',
        kcal: 60, protein: 4, carbs: 5, fat: 2, unitGrams: 100,
        micros: createEmptyMicros(),
        source: 'openfoodfacts',
      });
    `, ctx);
    resolveFoodHydrate(ctx.getNutritionDbStatus());
    await new Promise(res => setTimeout(res, 10));
    assert.ok(elements.get('ndb-food-db-meta').textContent.includes('1 cached'));
    elements.get('ndb-food-query').value = 'IDB Hydrated Kefir';
    ctx.renderFoodSearchResults();
    assert.ok(elements.get('ndb-food-results').innerHTML.includes('IDB Hydrated Kefir'));

    // openMealDbRecipeDetail ignores superseded async lookup
    const resolvers = new Map();
    ctx.lookupMealDbRecipeById = (id) => new Promise(res => { resolvers.set(String(id), res); });
    const makeRecipe = (id, name) => ({
      id: `mealdb_${id}`, idMeal: id, name, category: 'Chicken', area: 'INT',
      servings: 1, halal: true, contains: ['meat'], thumb: '', youtube: '',
      ingredients: [{ name: 'Chicken Breast', measure: '200g', grams: 200 }],
      steps: ['Cook.'],
      evaluation: ctx.evaluateIngredientsOffline([{ name: 'Chicken Breast', grams: 200 }], { servings: 1 }),
    });

    const pSlow = ctx.openMealDbRecipeDetail('111');
    const pFast = ctx.openMealDbRecipeDetail('222');
    resolvers.get('222')({ ok: true, recipe: makeRecipe('222', 'Fast Recipe B'), fromCache: false, error: null });
    const fastRec = await pFast;
    assert.equal(fastRec.idMeal, '222');

    resolvers.get('111')({ ok: true, recipe: makeRecipe('111', 'Slow Recipe A'), fromCache: false, error: null });
    const slowRec = await pSlow;
    assert.equal(slowRec, null, 'Superseded openMealDbRecipeDetail must return null');
    assert.equal(vm.runInContext('_mealDbActiveRecipe.idMeal', ctx), '222');

    // evaluateMealDbRecipeWithAI does not clobber a newly opened recipe's modal DOM
    let resolveRecipeAI;
    ctx.callAI = () => new Promise(res => { resolveRecipeAI = res; });
    const pAiForB = ctx.evaluateMealDbRecipeWithAI();

    // Switch to Recipe C while Recipe B's AI request is still in flight
    const recC = makeRecipe('333', 'Fresh Recipe C');
    vm.runInContext('_mealDbItems.set("333", globalThis._testRecC);', Object.assign(ctx, { _testRecC: recC }));
    await ctx.openMealDbRecipeDetail('333');
    assert.equal(vm.runInContext('_mealDbActiveRecipe.idMeal', ctx), '333');
    assert.ok(elements.get('ndb-detail-coverage').innerHTML.includes('Offline Evaluation'));

    resolveRecipeAI(JSON.stringify({
      grams: 200, kcal: 999, protein: 99, carbs: 10, fat: 5,
      micros: { fiber_g: 5, vitamin_d_mcg: 10 },
      note: 'Stale AI note for B',
    }));
    await pAiForB;
    assert.equal(vm.runInContext('_mealDbActiveRecipe.idMeal', ctx), '333');
    assert.ok(elements.get('ndb-detail-coverage').innerHTML.includes('Offline Evaluation'), 'New recipe coverage must not be clobbered');
    assert.equal(elements.get('ndb-detail-coverage').innerHTML.includes('Stale AI note for B'), false);
    assert.equal(elements.get('ndb-detail-status').textContent.includes('AI live evaluation applied'), false);

    // Concurrent evaluateMealDbRecipeWithAI on the same recipe: older call cannot overwrite state or prematurely re-enable #ndb-detail-ai-btn
    const sameRecipeResolvers = [];
    ctx.callAI = () => new Promise(res => { sameRecipeResolvers.push(res); });
    const pSame1 = ctx.evaluateMealDbRecipeWithAI();
    const pSame2 = ctx.evaluateMealDbRecipeWithAI();
    assert.equal(elements.get('ndb-detail-ai-btn').disabled, true);

    sameRecipeResolvers[0](JSON.stringify({
      grams: 200, kcal: 777, protein: 77, carbs: 7, fat: 7,
      micros: { fiber_g: 1, vitamin_d_mcg: 1 },
      note: 'Stale same-recipe call 1',
    }));
    assert.equal(await pSame1, null, 'Superseded same-recipe evaluateMealDbRecipeWithAI must resolve to null');
    assert.equal(vm.runInContext('_mealDbActiveRecipe.evaluation.source', ctx), 'offline', 'Older call must not overwrite recipe evaluation');
    assert.equal(elements.get('ndb-detail-coverage').innerHTML.includes('Stale same-recipe call 1'), false);
    assert.equal(elements.get('ndb-detail-ai-btn').disabled, true, 'Older call finally must not re-enable #ndb-detail-ai-btn while newer call is in flight');

    sameRecipeResolvers[1](JSON.stringify({
      grams: 200, kcal: 410, protein: 42, carbs: 12, fat: 14,
      micros: { fiber_g: 6, vitamin_d_mcg: 8 },
      note: 'Fresh same-recipe call 2',
    }));
    const freshSameRes = await pSame2;
    assert.ok(freshSameRes && freshSameRes.source === 'ai');
    assert.equal(vm.runInContext('_mealDbActiveRecipe.evaluation.perServing.kcal', ctx), 410);
    assert.ok(elements.get('ndb-detail-coverage').innerHTML.includes('Fresh same-recipe call 2'));
    assert.equal(elements.get('ndb-detail-ai-btn').disabled, false, 'Latest same-recipe call must re-enable #ndb-detail-ai-btn on completion');
  });

  it('hydrateNutritionDbFromIDB deduplicates concurrent calls and IDB barcode/recipe cache hits sanitize URLs and clamp invalid macros', async () => {
    const stores = new Map([
      ['foods', new Map([
        ['off_999988887777', {
          id: 'off_999988887777',
          barcode: '999988887777',
          name: 'Corrupt Cached Bar',
          kcal: -120,
          protein: NaN,
          carbs: Infinity,
          fat: -4,
          micros: { fiber_g: -3, iron_mg: NaN, vitamin_c_mg: Infinity, calcium_mg: 40 },
          thumb: 'javascript:alert(1)',
        }],
      ])],
      ['recipes', new Map([
        ['mealdb_77777', {
          id: 'mealdb_77777',
          idMeal: '77777',
          name: 'Corrupt Cached Recipe',
          thumb: 'http://insecure.example/photo.jpg',
          youtube: 'javascript:alert(1)',
          servings: 2,
          halal: true,
          contains: [],
          ingredients: [],
          steps: [],
        }],
      ])],
    ]);

    let openCount = 0;
    let getAllCount = 0;
    let resolveGate;
    let gate = new Promise(res => { resolveGate = res; });
    const structuredIdb = {
      open() {
        openCount++;
        const req = {};
        const curGate = gate;
        curGate.then(() => {
          const db = {
            objectStoreNames: { contains: (s) => stores.has(s) },
            createObjectStore(s) { if (!stores.has(s)) stores.set(s, new Map()); return {}; },
            transaction(storeName) {
              const map = stores.get(storeName) || new Map();
              const tx = {
                objectStore() {
                  return {
                    get(key) {
                      const getReq = { result: map.has(key) ? structuredClone(map.get(key)) : undefined };
                      setTimeout(() => {
                        if (getReq.onsuccess) getReq.onsuccess({ target: getReq });
                        if (tx.oncomplete) tx.oncomplete();
                      }, 0);
                      return getReq;
                    },
                    getAll() {
                      getAllCount++;
                      const allReq = { result: [...map.values()].map(v => structuredClone(v)) };
                      setTimeout(() => {
                        if (allReq.onsuccess) allReq.onsuccess({ target: allReq });
                        if (tx.oncomplete) tx.oncomplete();
                      }, 0);
                      return allReq;
                    },
                    put(val, key) {
                      map.set(key, structuredClone(val));
                      setTimeout(() => { if (tx.oncomplete) tx.oncomplete(); }, 0);
                      return {};
                    },
                  };
                },
              };
              return tx;
            },
            close() {},
          };
          if (req.onsuccess) req.onsuccess({ target: { result: db } });
        });
        return req;
      },
    };

    // Sub-case A: IDB cache hit sanitization in lookupOpenFoodFactsBarcode & lookupMealDbRecipeById (before memory hydration)
    const { ctx: hitCtx } = setupNutritionPipeline({ indexedDB: structuredIdb });
    resolveGate();

    const barcodeHit = JSON.parse(JSON.stringify(await hitCtx.lookupOpenFoodFactsBarcode('999988887777', {
      fetchImpl: async () => { throw new Error('Should hit IDB cache'); },
    })));
    assert.equal(barcodeHit.ok, true);
    assert.equal(barcodeHit.fromCache, true);
    assert.equal(barcodeHit.item.kcal, 0);
    assert.equal(barcodeHit.item.protein, 0);
    assert.equal(barcodeHit.item.carbs, 0);
    assert.equal(barcodeHit.item.fat, 0);
    assert.equal(barcodeHit.item.micros.fiber_g, 0);
    assert.equal(barcodeHit.item.micros.iron_mg, 0);
    assert.equal(barcodeHit.item.micros.vitamin_c_mg, 0);
    assert.equal(barcodeHit.item.micros.calcium_mg, 40);
    assert.equal(barcodeHit.item.thumb, '');

    const recipeHit = JSON.parse(JSON.stringify(await hitCtx.lookupMealDbRecipeById('77777', {
      fetchImpl: async () => { throw new Error('Should hit IDB cache'); },
    })));
    assert.equal(recipeHit.ok, true);
    assert.equal(recipeHit.fromCache, true);
    assert.equal(recipeHit.recipe.thumb, '');
    assert.equal(recipeHit.recipe.youtube, '');

    // Sub-case B: Concurrent hydrateNutritionDbFromIDB shares a single in-flight promise & reads each store once
    openCount = 0;
    getAllCount = 0;
    gate = new Promise(res => { resolveGate = res; });
    const { ctx: concCtx } = setupNutritionPipeline({ indexedDB: structuredIdb });
    const h1 = concCtx.hydrateNutritionDbFromIDB();
    const inFlight1 = vm.runInContext('_ndbHydratePromise', concCtx);
    const h2 = concCtx.hydrateNutritionDbFromIDB();
    const inFlight2 = vm.runInContext('_ndbHydratePromise', concCtx);
    assert.ok(inFlight1, 'Expected active _ndbHydratePromise');
    assert.equal(inFlight1, inFlight2, 'Concurrent hydrateNutritionDbFromIDB() calls must share the same in-flight promise');
    resolveGate();
    const [s1, s2] = await Promise.all([h1, h2]);
    assert.equal(s1.hydrated, true);
    assert.equal(s2.hydrated, true);
    assert.equal(openCount, 1, 'Expected single IDB open across concurrent hydration');
    assert.equal(getAllCount, 2, 'Expected exactly one getAll per store across concurrent hydration');
    assert.equal(vm.runInContext('_ndbHydratePromise', concCtx), null);
  });

  it('evaluates KFC-style deep-fried recipe realistically: oil absorption, whole chicken weight, dry flour density, and culinary herbs/salts', () => {
    const { ctx } = setupNutritionPipeline();

    // New culinary herbs, salts, and neutral frying oil match offline with valid macros & all 15 micros
    for (const query of ['sage', 'allspice', 'marjoram', 'oregano', 'basil', 'thyme', 'rosemary', 'celery salt', 'onion salt', 'neutral frying']) {
      const food = JSON.parse(JSON.stringify(ctx.findOfflineFood(query)));
      assert.ok(food, `Expected offline match for "${query}"`);
      for (const field of ['kcal', 'protein', 'carbs', 'fat']) {
        assert.ok(typeof food[field] === 'number' && Number.isFinite(food[field]) && food[field] >= 0, `${query}.${field} invalid`);
      }
      assert.equal(Object.keys(food.micros).length, 15, `${query} must expose all 15 micros`);
      for (const mk of EXPECTED_MICRO_KEYS) {
        assert.ok(typeof food.micros[mk] === 'number' && Number.isFinite(food.micros[mk]) && food.micros[mk] >= 0, `${query}.micros.${mk} invalid`);
      }
    }

    // Realistic unit conversions: whole chicken (~1200g), dry flour (1 1/2 cups = 180g), frying oil (2 quarts = 1892g raw)
    const chickenFood = ctx.findOfflineFood('chicken');
    const wholeChicken = JSON.parse(JSON.stringify(ctx.parseIngredientMeasureToGrams('1 whole', chickenFood)));
    assert.equal(wholeChicken.grams, 1200, '1 whole chicken must resolve to realistic ~1200g rather than 150g fillet');
    assert.equal(wholeChicken.unit, 'whole');

    const flourFood = ctx.findOfflineFood('all-purpose flour');
    const dryFlour = JSON.parse(JSON.stringify(ctx.parseIngredientMeasureToGrams('1 1/2 cups', flourFood)));
    assert.equal(dryFlour.grams, 180, '1 1/2 cups flour must use dry flour density (120g/cup -> 180g)');
    assert.equal(dryFlour.unit, 'cup');

    const oilFood = ctx.findOfflineFood('neutral frying');
    assert.equal(oilFood.id, 'soybean-oil');
    const vatOil = JSON.parse(JSON.stringify(ctx.parseIngredientMeasureToGrams('2 quarts', oilFood)));
    assert.equal(vatOil.grams, 1892);
    assert.equal(vatOil.unit, 'quart');

    // Full KFC-style recipe evaluation with frying oil absorption
    const kfcIngredients = [
      { name: 'Neutral Frying', measure: '2 quarts' },
      { name: 'Chicken', measure: '1 whole' },
      { name: 'All-Purpose Flour', measure: '1 1/2 cups' },
      { name: 'Celery Salt', measure: '1 tbsp' },
      { name: 'Onion Salt', measure: '1 tbsp' },
      { name: 'Sage', measure: '1 tsp' },
      { name: 'Allspice', measure: '1/2 tsp' },
      { name: 'Marjoram', measure: '1 tsp' },
      { name: 'Oregano', measure: '1 tsp' },
      { name: 'Basil', measure: '1 tsp' },
      { name: 'Thyme', measure: '1 tsp' },
      { name: 'Paprika', measure: '1 tbsp' },
    ];
    const ev = JSON.parse(JSON.stringify(ctx.evaluateIngredientsOffline(kfcIngredients, {
      servings: 4,
      recipeContext: { name: 'Kentucky Fried Chicken', steps: ['Deep fry breaded chicken pieces in neutral frying oil until crisp.'] },
    })));

    assert.equal(ev.matchedCount, kfcIngredients.length);
    assert.equal(ev.totalCount, kfcIngredients.length);
    assert.equal(ev.coveragePct, 100);
    assert.equal(ev.unmatchedItems.length, 0);
    assert.equal(ev.oilAbsorptionApplied, true);

    const oilItem = ev.matchedItems.find(m => m.name === 'Neutral Frying');
    assert.ok(oilItem, 'Expected Neutral Frying in matchedItems');
    assert.equal(oilItem.foodId, 'soybean-oil');
    assert.equal(oilItem.absorbed, true);
    assert.equal(oilItem.rawGrams, 1892);
    assert.ok(oilItem.grams >= 60 && oilItem.grams <= 180, `Expected realistic absorbed oil grams for 4 servings, got ${oilItem.grams}`);
    assert.ok(oilItem.grams < 250, 'Must model absorbed oil instead of counting the 1892g frying vat');

    const chickenItem = ev.matchedItems.find(m => m.name === 'Chicken');
    assert.equal(chickenItem.grams, 1200);
    assert.equal(chickenItem.unit, 'whole');

    const flourItem = ev.matchedItems.find(m => m.name === 'All-Purpose Flour');
    assert.equal(flourItem.grams, 180);

    // Realistic per-serving calories (not >4000 kcal from drinking 2 quarts of oil)
    assert.ok(ev.perServing.kcal > 500 && ev.perServing.kcal < 1300, `Expected realistic KFC per-serving kcal, got ${ev.perServing.kcal}`);
    for (const mk of EXPECTED_MICRO_KEYS) {
      assert.ok(Number.isFinite(ev.perServing.micros[mk]) && ev.perServing.micros[mk] >= 0, `Invalid perServing.micros.${mk}`);
    }
  });

  it('assessRecipeHealth flags heavy recipes with valid OFFLINE_FOODS swap IDs and live swap/exclude/reset recalculates macros, 15 micros, logging, and saved dishes', async () => {
    const { ctx, elements } = setupNutritionUISandbox();
    const validFoodIds = new Set(JSON.parse(JSON.stringify(vm.runInContext('OFFLINE_FOODS.map(f => f.id)', ctx))));

    const kfcIngredients = [
      { name: 'Neutral Frying', measure: '2 quarts' },
      { name: 'Chicken', measure: '1 whole' },
      { name: 'All-Purpose Flour', measure: '1 1/2 cups' },
      { name: 'Celery Salt', measure: '1 tbsp' },
      { name: 'Onion Salt', measure: '1 tbsp' },
      { name: 'Sage', measure: '1 tsp' },
    ];
    const kfcRecipe = {
      id: 'mealdb_52813',
      idMeal: '52813',
      name: 'Kentucky Fried Chicken',
      category: 'Chicken',
      area: 'American',
      servings: 4,
      halal: true,
      contains: ['meat'],
      thumb: '',
      youtube: '',
      ingredients: kfcIngredients,
      steps: ['Dredge chicken in seasoned flour.', 'Deep fry in neutral frying oil until golden.'],
      evaluation: ctx.evaluateIngredientsOffline(kfcIngredients, {
        servings: 4,
        recipeContext: { name: 'Kentucky Fried Chicken', steps: ['Deep fry in neutral frying oil.'] },
      }),
    };

    const health = JSON.parse(JSON.stringify(ctx.assessRecipeHealth(kfcRecipe)));
    assert.equal(health.grade, 'heavy');
    const flagCodes = health.flags.map(f => f.code);
    assert.ok(flagCodes.includes('deep_fried'), `Expected deep_fried flag, got ${flagCodes.join(',')}`);
    assert.ok(flagCodes.includes('high_sodium'), `Expected high_sodium flag, got ${flagCodes.join(',')}`);
    assert.ok(Object.keys(health.swapSuggestions).length >= 4, 'Expected swap suggestions for oil, flour, salts, and chicken');

    for (const [idxStr, opts] of Object.entries(health.swapSuggestions)) {
      assert.ok(Array.isArray(opts) && opts.length > 0, `Expected non-empty swap options at index ${idxStr}`);
      for (const opt of opts) {
        assert.ok(validFoodIds.has(opt.foodId), `Swap suggestion foodId "${opt.foodId}" must exist in OFFLINE_FOODS`);
        assert.ok(typeof opt.grams === 'number' && opt.grams > 0, `Swap suggestion grams must be positive for ${opt.name}`);
        assert.ok(typeof opt.name === 'string' && opt.name.length > 0);
        assert.ok(typeof opt.reason === 'string' && opt.reason.length > 0);
      }
    }

    // Balanced recipe comparison
    const balancedIngs = [
      { name: 'Chicken Breast', measure: '200g' },
      { name: 'Broccoli', measure: '200g' },
      { name: 'Brown Rice', measure: '150g' },
      { name: 'Olive Oil', measure: '1 tsp' },
    ];
    const balancedHealth = JSON.parse(JSON.stringify(ctx.assessRecipeHealth({
      name: 'Grilled Chicken Bowl',
      servings: 1,
      ingredients: balancedIngs,
      steps: ['Grill chicken and steam broccoli.'],
      evaluation: ctx.evaluateIngredientsOffline(balancedIngs, { servings: 1 }),
    })));
    assert.equal(balancedHealth.grade, 'balanced');

    // Open heavy recipe in MealDB detail modal and test live swapper
    vm.runInContext('_mealDbItems.set("52813", globalThis._kfcTestRecipe);', Object.assign(ctx, { _kfcTestRecipe: kfcRecipe }));
    await ctx.openMealDbRecipeDetail('52813');

    const baseEv = JSON.parse(JSON.stringify(ctx.getActiveMealDbEvaluation()));
    assert.ok(elements.get('ndb-detail-health').innerHTML.includes('is-heavy'));
    assert.ok(elements.get('ndb-detail-ingredients').innerHTML.includes('absorbed'));

    // Swap frying oil (idx 0 -> Olive Oil Air-Fry / Bake) and flour (idx 2 -> Atta Whole Wheat Flour)
    ctx.swapMealDbIngredient(0, '0');
    ctx.swapMealDbIngredient(2, '0');
    const swappedEv = JSON.parse(JSON.stringify(ctx.getActiveMealDbEvaluation()));
    assert.ok(swappedEv.perServing.kcal < baseEv.perServing.kcal, 'Swapping frying oil must reduce per-serving kcal');
    assert.ok(swappedEv.perServing.fat < baseEv.perServing.fat, 'Swapping frying oil must reduce per-serving fat');
    assert.ok(swappedEv.perServing.micros.fiber_g > baseEv.perServing.micros.fiber_g, 'Swapping white flour to atta must increase fiber');
    assert.equal(Object.keys(swappedEv.perServing.micros).length, 15);
    assert.ok(elements.get('ndb-detail-health').innerHTML.includes('2 swapped, 0 excluded'));
    assert.ok(elements.get('ndb-detail-reset-wrap').innerHTML.includes('resetMealDbIngredientSwaps()'));
    assert.ok(elements.get('ndb-detail-macros').innerHTML.includes(String(Math.round(swappedEv.perServing.kcal))));

    // Exclude Celery Salt (idx 3) and Onion Salt (idx 4)
    ctx.toggleMealDbIngredient(3);
    ctx.toggleMealDbIngredient(4);
    const exclEv = JSON.parse(JSON.stringify(ctx.getActiveMealDbEvaluation()));
    assert.ok(exclEv.perServing.micros.sodium_mg < swappedEv.perServing.micros.sodium_mg - 1000, 'Excluding seasoned salts must sharply cut sodium');
    assert.ok(elements.get('ndb-detail-ingredients').innerHTML.includes('ndb-ing-excluded'));
    assert.ok(elements.get('ndb-detail-ingredients').innerHTML.includes('Restore'));
    assert.ok(elements.get('ndb-detail-health').innerHTML.includes('2 swapped, 2 excluded'));

    // Log and save while live swaps & exclusions are active
    ctx.logMealDbRecipe();
    const todayEntries = JSON.parse(JSON.stringify(vm.runInContext('calorieLog[getLocalDateStr()]', ctx)));
    assert.equal(todayEntries.length, 1);
    assert.equal(todayEntries[0].name, 'Kentucky Fried Chicken (Swapped)');
    assert.equal(todayEntries[0].calories, Math.round(exclEv.perServing.kcal));
    assert.equal(todayEntries[0].fat, Math.round(exclEv.perServing.fat));
    assert.equal(Object.keys(todayEntries[0].micros).length, 15);
    assert.equal(todayEntries[0].micros.sodium_mg, exclEv.perServing.micros.sodium_mg);
    assert.equal(todayEntries[0].micros.fiber_g, exclEv.perServing.micros.fiber_g);

    ctx.saveMealDbRecipeAsDish();
    const savedDishes = JSON.parse(JSON.stringify(vm.runInContext('customDishes', ctx)));
    assert.equal(savedDishes.length, 1);
    assert.equal(savedDishes[0].calories, Math.round(exclEv.perServing.kcal));
    assert.equal(savedDishes[0].micros.sodium_mg, exclEv.perServing.micros.sodium_mg);
    assert.ok(savedDishes[0].ingredients.some(line => /Olive Oil/i.test(line)), 'Saved dish must reflect swapped oil');
    assert.ok(savedDishes[0].ingredients.some(line => /Atta/i.test(line)), 'Saved dish must reflect swapped flour');
    assert.equal(savedDishes[0].ingredients.some(line => /Celery Salt|Onion Salt/i.test(line)), false, 'Saved dish must omit excluded ingredients');

    // Restore one excluded ingredient -> sodium rises back up
    ctx.toggleMealDbIngredient(3);
    const restoredOneEv = JSON.parse(JSON.stringify(ctx.getActiveMealDbEvaluation()));
    assert.ok(restoredOneEv.perServing.micros.sodium_mg > exclEv.perServing.micros.sodium_mg);

    // Reset swaps restores baseline macros, 15 micros, and clears reset button
    ctx.resetMealDbIngredientSwaps();
    const resetEv = JSON.parse(JSON.stringify(ctx.getActiveMealDbEvaluation()));
    assert.equal(resetEv.perServing.kcal, baseEv.perServing.kcal);
    assert.equal(resetEv.perServing.fat, baseEv.perServing.fat);
    assert.equal(resetEv.perServing.micros.sodium_mg, baseEv.perServing.micros.sodium_mg);
    assert.equal(resetEv.perServing.micros.fiber_g, baseEv.perServing.micros.fiber_g);
    assert.equal(elements.get('ndb-detail-reset-wrap').innerHTML, '');
    assert.equal(elements.get('ndb-detail-health').innerHTML.includes('Live swaps active'), false);
  });

  it('makeMealDbRecipeHealthierWithAI and applyMealDbHealthierMakeover upgrade recipe, preserve offline state on error/offline, and never mutate global aiConfig', async () => {
    const { ctx, elements } = setupNutritionUISandbox({
      aiConfig: {
        provider: 'groq',
        model: 'llama-3.1-8b-instant',
        apiKeys: { groq: 'test-groq-key' },
        shareHealthData: true,
      },
      getProviderApiKey(p) { return (ctx.aiConfig.apiKeys && ctx.aiConfig.apiKeys[p]) || ''; },
    }, { withAI: true });

    const heavyRecipe = {
      id: 'mealdb_52814',
      idMeal: '52814',
      name: 'Crispy Deep-Fried Chicken',
      category: 'Chicken',
      area: 'American',
      servings: 2,
      halal: true,
      contains: ['meat'],
      thumb: '',
      youtube: '',
      ingredients: [
        { name: 'Neutral Frying', measure: '2 quarts' },
        { name: 'Chicken Thigh', measure: '500g' },
        { name: 'All-Purpose Flour', measure: '1 cup' },
        { name: 'Celery Salt', measure: '1 tbsp' },
      ],
      steps: ['Coat chicken thigh in flour and salt.', 'Deep fry in neutral frying oil.'],
    };
    heavyRecipe.evaluation = ctx.evaluateIngredientsOffline(heavyRecipe.ingredients, {
      servings: 2,
      recipeContext: heavyRecipe,
    });

    // 1. Direct generateHealthierRecipeWithAI with { config, apiKey } override must NOT mutate global aiConfig
    let capturedOpts = null;
    const overrideConfig = { provider: 'openai', model: 'gpt-4o-mini', apiKeys: { openai: 'override-openai-key' } };
    const directRes = JSON.parse(JSON.stringify(await ctx.generateHealthierRecipeWithAI(heavyRecipe, {
      config: overrideConfig,
      apiKey: 'override-openai-key',
      callAIImpl: async (_msgs, opts) => {
        capturedOpts = opts;
        return JSON.stringify({
          name: 'Air-Fried Herb Chicken Breast',
          summary: 'Air-fried lean breast with oat coating cuts oil and sodium.',
          swapHighlights: ['Replaced deep-frying vat with 1 tbsp olive oil', 'Swapped thighs for lean chicken breast'],
          ingredients: [
            { name: 'Chicken Breast', measure: '500g', grams: 500 },
            { name: 'Olive Oil', measure: '1 tbsp', grams: 15 },
            { name: 'Rolled Oats', measure: '60g', grams: 60 },
            { name: 'Garlic Powder', measure: '1 tsp', grams: 3 },
          ],
          steps: ['Toss breast with olive oil, oat crumbs, and garlic powder.', 'Air-fry at 200C for 16 minutes.'],
          nutrition: { grams: 578, kcal: 1180, protein: 162, carbs: 42, fat: 33, micros: { fiber_g: 6.4, sodium_mg: 380 } },
        });
      },
    })));
    assert.equal(directRes.source, 'ai-healthier');
    assert.equal(directRes.name, 'Air-Fried Herb Chicken Breast');
    assert.equal(capturedOpts.config.provider, 'openai');
    assert.equal(capturedOpts.apiKey, 'override-openai-key');
    const globalCfgAfter = JSON.parse(JSON.stringify(vm.runInContext('aiConfig', ctx)));
    assert.equal(globalCfgAfter.provider, 'groq', 'Global aiConfig.provider must not be mutated');
    assert.equal(globalCfgAfter.model, 'llama-3.1-8b-instant', 'Global aiConfig.model must not be mutated');
    assert.equal(globalCfgAfter.apiKeys.groq, 'test-groq-key', 'Global aiConfig.apiKeys must not be mutated');

    // 2. Open modal, make a live swap, and verify AI error + offline mode preserve offline data & swaps intact
    vm.runInContext('_mealDbItems.set("52814", globalThis._heavyRecipeTest);', Object.assign(ctx, { _heavyRecipeTest: heavyRecipe }));
    await ctx.openMealDbRecipeDetail('52814');
    const origKcal = JSON.parse(JSON.stringify(vm.runInContext('_mealDbActiveRecipe.evaluation.perServing.kcal', ctx)));
    ctx.swapMealDbIngredient(0, '0');
    const swappedKcal = JSON.parse(JSON.stringify(ctx.getActiveMealDbEvaluation().perServing.kcal));
    assert.ok(swappedKcal < origKcal);

    ctx.callAI = async () => { throw new Error('Provider rate limit 429'); };
    const errRes = await ctx.makeMealDbRecipeHealthierWithAI();
    assert.equal(errRes, null);
    assert.equal(elements.get('ndb-detail-healthier-btn').disabled, false);
    assert.match(elements.get('ndb-detail-status').textContent, /Offline nutrition & swaps remain active/i);
    assert.equal(vm.runInContext('_mealDbActiveRecipe.evaluation.perServing.kcal', ctx), origKcal);
    assert.equal(ctx.getActiveMealDbEvaluation().perServing.kcal, swappedKcal, 'Active offline swap must stay intact after AI error');

    ctx.navigator.onLine = false;
    const offlineRes = await ctx.makeMealDbRecipeHealthierWithAI();
    assert.equal(offlineRes, null);
    assert.equal(elements.get('ndb-detail-healthier-btn').disabled, false);
    assert.match(elements.get('ndb-detail-status').textContent, /offline/i);
    assert.equal(ctx.getActiveMealDbEvaluation().perServing.kcal, swappedKcal, 'Active offline swap must stay intact when offline');
    ctx.navigator.onLine = true;

    // 3. Successful AI makeover preview + Apply Healthier Version
    ctx.resetMealDbIngredientSwaps();
    ctx.callAI = async () => JSON.stringify({
      name: 'Air-Fried Crispy Herb Chicken',
      summary: 'Lean chicken breast coated in ground oats and herbs, air-fried with light olive oil.',
      swapHighlights: ['Air-fried with 1 tbsp olive oil instead of deep-frying', 'Replaced celery salt with herbs & garlic powder'],
      ingredients: [
        { name: 'Chicken Breast', measure: '500g', grams: 500 },
        { name: 'Olive Oil', measure: '1 tbsp', grams: 15 },
        { name: 'Rolled Oats', measure: '60g', grams: 60 },
        { name: 'Garlic Powder', measure: '1 tsp', grams: 3 },
        { name: 'Sage', measure: '1 tsp', grams: 2 },
      ],
      steps: ['Season chicken breast with garlic powder and sage.', 'Coat lightly with rolled oats and olive oil.', 'Air-fry at 200C for 16 minutes until crisp.'],
    });

    const mk = JSON.parse(JSON.stringify(await ctx.makeMealDbRecipeHealthierWithAI()));
    assert.ok(mk && mk.source === 'ai-healthier');
    assert.equal(mk.name, 'Air-Fried Crispy Herb Chicken');
    assert.ok(mk.evaluation.perServing.kcal < origKcal, 'Healthier AI recipe must reduce calories per serving');
    assert.equal(elements.get('ndb-detail-healthier-btn').disabled, false);
    assert.ok(elements.get('ndb-detail-makeover').innerHTML.includes('ndb-makeover-card'));
    assert.ok(elements.get('ndb-detail-makeover').innerHTML.includes('Air-Fried Crispy Herb Chicken'));
    assert.ok(elements.get('ndb-detail-makeover').innerHTML.includes('applyMealDbHealthierMakeover()'));

    const applied = JSON.parse(JSON.stringify(ctx.applyMealDbHealthierMakeover()));
    assert.equal(applied.name, 'Air-Fried Crispy Herb Chicken');
    assert.equal(vm.runInContext('_mealDbActiveRecipe.name', ctx), 'Air-Fried Crispy Herb Chicken');
    assert.equal(vm.runInContext('_mealDbActiveRecipe.evaluation.source', ctx), 'ai-healthier');
    assert.equal(elements.get('ndb-detail-title').textContent, 'Air-Fried Crispy Herb Chicken');
    assert.equal(elements.get('ndb-detail-makeover').innerHTML, '');
    assert.ok(elements.get('ndb-detail-coverage').innerHTML.includes('Healthier AI Makeover'));
    assert.ok(elements.get('ndb-detail-steps').innerHTML.includes('Air-fry at 200C'));
    assert.equal(elements.get('ndb-detail-health').innerHTML.includes('is-heavy'), false, 'Applied makeover should no longer be graded heavy');

    ctx.logMealDbRecipe();
    const logged = JSON.parse(JSON.stringify(vm.runInContext('calorieLog[getLocalDateStr()]', ctx)));
    assert.equal(logged.length, 1);
    assert.equal(logged[0].name, 'Air-Fried Crispy Herb Chicken');
    assert.equal(logged[0].calories, Math.round(applied.evaluation.perServing.kcal));
    assert.equal(Object.keys(logged[0].micros).length, 15);
  });

  it('clears deep_fried and refined_carbs after oil swap + flour exclusion and avoids false-positive deep_fried on air-fry/oven/pan-fry recipes', async () => {
    const { ctx, elements } = setupNutritionUISandbox();

    const kfcIngredients = [
      { name: 'Neutral Frying', measure: '2 quarts' },
      { name: 'Chicken', measure: '1 whole' },
      { name: 'All-Purpose Flour', measure: '2 cups' },
      { name: 'Celery Salt', measure: '1 tbsp' },
      { name: 'Onion Salt', measure: '1 tbsp' },
      { name: 'Sage', measure: '1 tsp' },
    ];
    const kfcRecipe = {
      id: 'mealdb_52815',
      idMeal: '52815',
      name: 'Kentucky Fried Chicken',
      category: 'Chicken',
      area: 'American',
      servings: 4,
      halal: true,
      contains: ['meat'],
      thumb: '',
      youtube: '',
      ingredients: kfcIngredients,
      steps: ['Dredge chicken in seasoned flour.', 'Deep fry in neutral frying oil until golden.'],
      evaluation: ctx.evaluateIngredientsOffline(kfcIngredients, {
        servings: 4,
        recipeContext: { name: 'Kentucky Fried Chicken', steps: ['Deep fry in neutral frying oil until golden.'] },
      }),
    };

    const baseFlags = JSON.parse(JSON.stringify(ctx.assessRecipeHealth(kfcRecipe).flags.map(f => f.code)));
    assert.ok(baseFlags.includes('deep_fried'), `Expected baseline deep_fried flag, got ${baseFlags.join(',')}`);
    assert.ok(baseFlags.includes('refined_carbs'), `Expected baseline refined_carbs flag, got ${baseFlags.join(',')}`);

    vm.runInContext('_mealDbItems.set("52815", globalThis._kfcSwapBugRecipe);', Object.assign(ctx, { _kfcSwapBugRecipe: kfcRecipe }));
    await ctx.openMealDbRecipeDetail('52815');
    assert.ok(elements.get('ndb-detail-health').innerHTML.includes('Deep-fried / heavy oil'));
    assert.ok(elements.get('ndb-detail-health').innerHTML.includes('Refined flour / added sugar'));

    // Swap 2 quarts frying oil (idx 0) to Olive Oil (Air-Fry / Bake, 15g) and exclude All-Purpose Flour (idx 2)
    ctx.swapMealDbIngredient(0, '0');
    ctx.toggleMealDbIngredient(2);
    const activeEv = JSON.parse(JSON.stringify(ctx.getActiveMealDbEvaluation()));
    const activeIngs = JSON.parse(JSON.stringify(ctx._buildActiveMealDbIngredients(kfcRecipe)));
    assert.equal(activeEv.oilAbsorptionApplied, false, 'Swapping to 15g Olive Oil (Air-Fry / Bake) must not trigger oilAbsorptionApplied');

    const postSwapFlags = JSON.parse(JSON.stringify(
      ctx.assessRecipeHealth({ ...kfcRecipe, ingredients: activeIngs, evaluation: activeEv }).flags.map(f => f.code)
    ));
    assert.equal(postSwapFlags.includes('deep_fried'), false, `deep_fried should clear after swapping oil to 15g olive-oil, got ${postSwapFlags.join(',')}`);
    assert.equal(postSwapFlags.includes('refined_carbs'), false, `refined_carbs should clear after excluding flour, got ${postSwapFlags.join(',')}`);
    assert.equal(elements.get('ndb-detail-health').innerHTML.includes('Deep-fried / heavy oil'), false);
    assert.equal(elements.get('ndb-detail-health').innerHTML.includes('Refined flour / added sugar'), false);

    // "Air-Fried Chicken" makeover with 15g oil (and pan-fry / air-fry cues) must NOT trigger oil absorption or deep_fried
    const airFryIngs = [
      { name: 'Chicken Breast', measure: '300g', grams: 300 },
      { name: 'Olive Oil (Air-Fry / Bake)', measure: '1 tbsp', foodId: 'olive-oil', grams: 15 },
    ];
    const airFryRecipe = {
      name: 'Air-Fried Chicken',
      category: 'Chicken',
      servings: 1,
      ingredients: airFryIngs,
      steps: ['Toss with olive oil.', 'Air-fry at 200C for 16 minutes until crisp.'],
    };
    airFryRecipe.evaluation = ctx.evaluateIngredientsOffline(airFryIngs, { servings: 1, recipeContext: airFryRecipe });
    assert.equal(airFryRecipe.evaluation.oilAbsorptionApplied, false);
    const airFryFlags = JSON.parse(JSON.stringify(ctx.assessRecipeHealth(airFryRecipe).flags.map(f => f.code)));
    assert.equal(airFryFlags.includes('deep_fried'), false, `Air-Fried Chicken with 15g oil must not be flagged deep_fried, got ${airFryFlags.join(',')}`);

    const panFryEv = JSON.parse(JSON.stringify(ctx.evaluateIngredientsOffline(
      [{ name: 'Olive Oil (Pan-Frying)', measure: '2 tbsp', foodId: 'olive-oil', grams: 30 }],
      { servings: 1, recipeContext: { name: 'Pan-Fried Chicken', steps: ['Pan-fry for 5 minutes.'] } }
    )));
    assert.equal(panFryEv.oilAbsorptionApplied, false, 'Pan-frying 30g oil must not trigger deep-fry oil absorption');

    const ovenFriesHealth = JSON.parse(JSON.stringify(ctx.assessRecipeHealth({
      name: 'Oven-Baked French Fries',
      servings: 1,
      ingredients: [{ name: 'Potato', grams: 250 }, { name: 'Olive Oil', grams: 15 }],
      steps: ['Toss in olive oil and oven-bake until golden.'],
    })));
    assert.equal(ovenFriesHealth.flags.some(f => f.code === 'deep_fried'), false);

    // Genuine 2-quart frying vat still flags deep_fried even if title mentions air-fry
    const vatAirFry = {
      name: 'Air-Fried Chicken',
      servings: 2,
      ingredients: [{ name: 'Chicken Breast', grams: 400 }, { name: 'Neutral Frying', measure: '2 quarts' }],
      steps: ['Air-fry after deep soaking.'],
    };
    assert.equal(ctx.assessRecipeHealth(vatAirFry).flags.some(f => f.code === 'deep_fried'), true);
  });
});

describe('Context-Aware AI, Back-Stack & Mobile/Security Audit', () => {
  const DYNAMIC_MODAL_IDS = new Set([
    'ndb-recipe-detail-modal',
    'mealdb-explorer-modal',
    'food-search-modal',
    'exercise-library-modal',
    'form-guide-modal',
    'wo-ai-btn',
  ]);

  function setupContextAISandbox(extraGlobals = {}) {
    const els = new Map();
    const makeRichEl = (id = '') => {
      const el = makeElementStub(id);
      const classes = new Set();
      el.checked = false;
      el.classList = {
        add(...cs) { cs.forEach(c => classes.add(c)); },
        remove(...cs) { cs.forEach(c => classes.delete(c)); },
        toggle(c, force) {
          if (force === undefined) {
            if (classes.has(c)) { classes.delete(c); return false; }
            classes.add(c); return true;
          }
          if (force) classes.add(c); else classes.delete(c);
          return !!force;
        },
        contains(c) { return classes.has(c); },
      };
      el.closest = () => makeRichEl();
      el.querySelector = () => null;
      el.querySelectorAll = () => [];
      let html = '';
      Object.defineProperty(el, 'innerHTML', {
        get() { return html; },
        set(val) {
          html = String(val || '');
          for (const m of html.matchAll(/<([a-z0-9-]+)\b([^>]*\bid="([^"]+)"[^>]*)>/gi)) {
            const attrs = m[2];
            const childId = m[3];
            let child = els.get(childId);
            if (!child) {
              child = makeRichEl(childId);
              els.set(childId, child);
            }
            const valMatch = attrs.match(/\bvalue="([^"]*)"/i);
            if (valMatch) child.value = valMatch[1];
            child.checked = /\bchecked\b/i.test(attrs);
            child.disabled = /\bdisabled\b/i.test(attrs);
          }
        },
        enumerable: true,
        configurable: true,
      });
      return el;
    };

    const getEl = (id) => {
      if (els.has(id)) return els.get(id);
      if (DYNAMIC_MODAL_IDS.has(id)) return null;
      const el = makeRichEl(id);
      els.set(id, el);
      return el;
    };

    const ctx = createFitDashSandbox({
      setTimeout: () => 1,
      clearTimeout() {},
      setInterval: () => 1,
      clearInterval() {},
      isFavoriteFood() { return false; },
      history: { state: null, pushState() {}, replaceState() {}, back() {} },
      location: { protocol: 'https:', search: '', pathname: '/', hash: '' },
      URLSearchParams,
      ...extraGlobals,
    });
    ctx.document.getElementById = getEl;
    ctx.document.createElement = (tag) => makeRichEl(tag);
    ctx.document.body.appendChild = (el) => {
      if (el && el.id) els.set(el.id, el);
      return el;
    };
    ctx.document.querySelector = (sel) => {
      if (sel === '#ai-chat-panel .chat-chips') return getEl('chat-chips');
      return makeRichEl();
    };
    ctx.document.querySelectorAll = () => [];
    ctx.window.document = ctx.document;
    ctx.window.scrollTo = () => {};

    const keydownListeners = [];
    ctx.document.addEventListener = (type, fn, opts) => {
      if (type !== 'keydown') return;
      const capture = typeof opts === 'boolean' ? opts : Boolean(opts && opts.capture);
      const once = Boolean(opts && typeof opts === 'object' && opts.once);
      keydownListeners.push({ fn, capture, once });
    };
    const dispatchEscape = () => {
      let stopped = false;
      const evt = { key: 'Escape', stopImmediatePropagation() { stopped = true; } };
      for (const phase of [true, false]) {
        for (const l of [...keydownListeners].filter(x => x.capture === phase)) {
          if (stopped) break;
          if (l.once) {
            const idx = keydownListeners.indexOf(l);
            if (idx >= 0) keydownListeners.splice(idx, 1);
          }
          l.fn(evt);
        }
      }
    };

    loadScripts(ctx, [
      'js/data.js',
      'js/state.js',
      'js/progression.js',
      'js/routines.js',
      'js/workout.js',
      'js/ui.js',
      'js/nutrition-db.js',
      'js/nutrition.js',
      'js/ai.js',
      'js/anatomy-svg.js',
      'js/form-guide.js',
      'js/exercise-db.js',
    ]);
    ctx.renderBFChart = () => {};
    ctx.renderWeightChart = () => {};
    ctx.renderCircChart = () => {};
    ctx.renderPRVolumeChart = () => {};
    return { ctx, els, getEl, dispatchEscape };
  }

  it('getActiveAppContext resolves accurate context across all 5 main pages and all 6 modal/overlay views in priority order', async () => {
    const { ctx, getEl } = setupContextAISandbox();

    // All 5 main pages
    const pageExpectations = [
      ['dashboard', 'dashboard', 'dashboard', 'Dashboard'],
      ['training', 'training', 'training', 'Training'],
      ['nutrition', 'nutrition', 'nutrition', 'Nutrition'],
      ['progress', 'progress', 'progress', 'Progress'],
      ['settings', 'settings', 'settings', 'Settings'],
    ];
    for (const [pageId, expModule, expView, expTitlePrefix] of pageExpectations) {
      ctx.showPage(pageId);
      const active = JSON.parse(JSON.stringify(ctx.getActiveAppContext()));
      assert.equal(active.module, expModule, `Page ${pageId} module mismatch`);
      assert.equal(active.view, expView, `Page ${pageId} view mismatch`);
      assert.ok(active.title.startsWith(expTitlePrefix), `Page ${pageId} title "${active.title}" must start with "${expTitlePrefix}"`);
      assert.ok(Array.isArray(active.quickPrompts) && active.quickPrompts.length >= 4, `Page ${pageId} must provide quickPrompts`);
    }

    // 6. Food Search & Barcode Modal
    ctx.openFoodSearchModal('log');
    getEl('ndb-food-query').value = 'oats';
    let modalCtx = JSON.parse(JSON.stringify(ctx.getActiveAppContext()));
    assert.equal(modalCtx.module, 'nutrition');
    assert.equal(modalCtx.view, 'food-search');
    assert.ok(modalCtx.title.includes('oats'));

    // 5. MealDB Recipe Explorer Modal (higher priority than Food Search)
    ctx.openMealDbExplorerModal();
    getEl('ndb-recipe-query').value = 'chicken';
    modalCtx = JSON.parse(JSON.stringify(ctx.getActiveAppContext()));
    assert.equal(modalCtx.module, 'nutrition');
    assert.equal(modalCtx.view, 'recipe-explorer');
    assert.ok(modalCtx.title.includes('chicken'));

    // 4. Exercise Library Modal (higher priority than Recipe Explorer)
    ctx.openExerciseLibraryModal();
    getEl('exlib-search').value = 'squat';
    modalCtx = JSON.parse(JSON.stringify(ctx.getActiveAppContext()));
    assert.equal(modalCtx.module, 'training');
    assert.equal(modalCtx.view, 'exercise-library');
    assert.ok(modalCtx.title.includes('squat'));

    // 3. Active Workout Overlay (higher priority than Exercise Library)
    vm.runInContext('wo.active = true; wo.blockIdx = 0; wo.exIdx = 0; wo.setIdx = 0; wo.restSecsLeft = 0;', ctx);
    getEl('workout-overlay').style.display = 'block';
    modalCtx = JSON.parse(JSON.stringify(ctx.getActiveAppContext()));
    assert.equal(modalCtx.module, 'training');
    assert.equal(modalCtx.view, 'active-workout');
    assert.ok(modalCtx.title.includes('Set 1/'));

    // 2. Form Guide Modal (higher priority than Active Workout)
    ctx.openFormGuide({ name: 'Barbell Bench Press' });
    modalCtx = JSON.parse(JSON.stringify(ctx.getActiveAppContext()));
    assert.equal(modalCtx.module, 'training');
    assert.equal(modalCtx.view, 'form-guide');
    assert.equal(modalCtx.title, 'Barbell Bench Press');
    assert.ok(modalCtx.summary.includes('Primary:'));

    // 1. MealDB Recipe Detail Modal (highest priority)
    const testRecipe = {
      id: 'mealdb_991',
      idMeal: '991',
      name: 'Grilled Lemon Chicken',
      category: 'Chicken',
      area: 'Mediterranean',
      servings: 2,
      halal: true,
      contains: ['meat'],
      thumb: '',
      youtube: '',
      ingredients: [
        { name: 'Chicken Breast', measure: '300g' },
        { name: 'Olive Oil', measure: '1 tbsp' },
      ],
      steps: ['Grill chicken until cooked through.'],
    };
    testRecipe.evaluation = ctx.evaluateIngredientsOffline(testRecipe.ingredients, { servings: 2 });
    vm.runInContext('_mealDbItems.set("991", globalThis._ctxRecipe);', Object.assign(ctx, { _ctxRecipe: testRecipe }));
    await ctx.openMealDbRecipeDetail('991');

    modalCtx = JSON.parse(JSON.stringify(ctx.getActiveAppContext()));
    assert.equal(modalCtx.module, 'nutrition');
    assert.equal(modalCtx.view, 'recipe-detail');
    assert.equal(modalCtx.title, 'Grilled Lemon Chicken');
    assert.ok(modalCtx.summary.includes('kcal'));
    assert.ok(modalCtx.summary.includes('Health:'));
  });

  it('handleAppBack closes #ai-chat-panel before underlying modals, dismisses new modals top-down, and preserves #ai-chat-bubble visibility', async () => {
    const { ctx, getEl } = setupContextAISandbox();
    const bubble = getEl('ai-chat-bubble');
    const chatPanel = getEl('ai-chat-panel');

    // Bubble visible on all 5 main pages when drawer/overlay/chat are closed
    for (const pageId of ['dashboard', 'training', 'nutrition', 'progress', 'settings']) {
      ctx.showPage(pageId);
      assert.equal(bubble.style.display, 'flex', `#ai-chat-bubble must be visible on ${pageId}`);
    }

    // Open all 5 modal layers (including form-guide above exercise-library)
    ctx.openExerciseLibraryModal();
    ctx.openFoodSearchModal('log');
    ctx.openMealDbExplorerModal();
    ctx.openFormGuide({ name: 'Barbell Bench Press' });
    const rec = {
      id: 'mealdb_992',
      idMeal: '992',
      name: 'Back Stack Test Stew',
      category: 'Chicken',
      area: 'INT',
      servings: 1,
      halal: true,
      contains: ['meat'],
      thumb: '',
      youtube: '',
      ingredients: [{ name: 'Chicken Breast', measure: '200g' }],
      steps: ['Simmer.'],
      evaluation: ctx.evaluateIngredientsOffline([{ name: 'Chicken Breast', measure: '200g' }], { servings: 1 }),
    };
    vm.runInContext('_mealDbItems.set("992", globalThis._backRecipe);', Object.assign(ctx, { _backRecipe: rec }));
    await ctx.openMealDbRecipeDetail('992');

    // Open AI chat panel on top of all modals
    ctx.openAIWithContext();
    assert.equal(chatPanel.classList.contains('open'), true);

    // 1st Back: closes #ai-chat-panel ONLY; underlying #ndb-recipe-detail-modal stays open
    assert.equal(ctx.handleAppBack(), true);
    assert.equal(chatPanel.classList.contains('open'), false);
    assert.equal(getEl('ndb-recipe-detail-modal').style.display, 'flex', 'Underlying recipe detail modal must stay open after closing chat');

    // 2nd..6th Back: dismisses modals in top-down order (recipe detail -> form guide -> recipe explorer -> food search -> exercise library)
    const expectedCloseOrder = [
      'ndb-recipe-detail-modal',
      'form-guide-modal',
      'mealdb-explorer-modal',
      'food-search-modal',
      'exercise-library-modal',
    ];
    for (let i = 0; i < expectedCloseOrder.length; i++) {
      const targetId = expectedCloseOrder[i];
      assert.equal(ctx.handleAppBack(), true, `Back press should dismiss ${targetId}`);
      assert.equal(getEl(targetId).style.display, 'none', `${targetId} should now be closed`);
      for (let j = i + 1; j < expectedCloseOrder.length; j++) {
        assert.equal(
          getEl(expectedCloseOrder[j]).style.display,
          'flex',
          `${expectedCloseOrder[j]} must remain open until its turn`
        );
      }
    }

    // Dedicated Form Guide stacked directly above Exercise Library check
    ctx.openExerciseLibraryModal();
    ctx.openFormGuide({ name: 'Barbell Squat' });
    assert.equal(ctx.handleAppBack(), true);
    assert.equal(getEl('form-guide-modal').style.display, 'none');
    assert.equal(getEl('exercise-library-modal').style.display, 'flex');
    assert.equal(ctx.handleAppBack(), true);
    assert.equal(getEl('exercise-library-modal').style.display, 'none');

    // Bubble stays hidden when #workout-overlay is open even after closing chat via toggleChat()
    const woOverlay = getEl('workout-overlay');
    woOverlay.style.display = 'block';
    ctx._syncAIBubbleVisibility();
    assert.equal(bubble.style.display, 'none');

    ctx.openAIWithContext();
    assert.equal(chatPanel.classList.contains('open'), true);
    ctx.toggleChat();
    assert.equal(chatPanel.classList.contains('open'), false);
    assert.equal(bubble.style.display, 'none', '#ai-chat-bubble must remain hidden while #workout-overlay is open after toggleChat()');

    // Also stays hidden when closing chat via handleAppBack() while workout overlay is open
    ctx.openAIWithContext();
    assert.equal(ctx.handleAppBack(), true);
    assert.equal(chatPanel.classList.contains('open'), false);
    assert.equal(bubble.style.display, 'none', '#ai-chat-bubble must remain hidden while #workout-overlay is open after handleAppBack()');

    // Exiting workout overlay restores bubble on active main page
    woOverlay.style.display = 'none';
    ctx._syncAIBubbleVisibility();
    assert.equal(bubble.style.display, 'flex');
  });

  it('desktop Escape closes #ai-chat-panel before underlying Recipe Detail, Food Search, and Form Guide modals', async () => {
    const { ctx, getEl, dispatchEscape } = setupContextAISandbox();
    const chatPanel = getEl('ai-chat-panel');

    // Layer #ai-chat-panel over #ndb-recipe-detail-modal
    const rec = {
      id: 'mealdb_994',
      idMeal: '994',
      name: 'Escape Layer Test Bowl',
      category: 'Chicken',
      area: 'INT',
      servings: 1,
      halal: true,
      contains: ['meat'],
      thumb: '',
      youtube: '',
      ingredients: [{ name: 'Chicken Breast', measure: '200g' }],
      steps: ['Grill.'],
      evaluation: ctx.evaluateIngredientsOffline([{ name: 'Chicken Breast', measure: '200g' }], { servings: 1 }),
    };
    vm.runInContext('_mealDbItems.set("994", globalThis._escRecipe);', Object.assign(ctx, { _escRecipe: rec }));
    await ctx.openMealDbRecipeDetail('994');
    ctx.openAIWithContext();
    assert.equal(chatPanel.classList.contains('open'), true);
    assert.equal(getEl('ndb-recipe-detail-modal').style.display, 'flex');

    // 1st Escape closes #ai-chat-panel ONLY; #ndb-recipe-detail-modal stays open
    dispatchEscape();
    assert.equal(chatPanel.classList.contains('open'), false);
    assert.equal(getEl('ndb-recipe-detail-modal').style.display, 'flex');

    // 2nd Escape closes #ndb-recipe-detail-modal
    dispatchEscape();
    assert.equal(getEl('ndb-recipe-detail-modal').style.display, 'none');

    // Verify same capture-phase precedence over #form-guide-modal and #food-search-modal
    ctx.openFormGuide({ name: 'Barbell Bench Press' });
    ctx.openAIWithContext();
    dispatchEscape();
    assert.equal(chatPanel.classList.contains('open'), false);
    assert.equal(getEl('form-guide-modal').style.display, 'flex');
    dispatchEscape();
    assert.equal(getEl('form-guide-modal').style.display, 'none');

    ctx.openFoodSearchModal('log');
    ctx.openAIWithContext();
    dispatchEscape();
    assert.equal(chatPanel.classList.contains('open'), false);
    assert.equal(getEl('food-search-modal').style.display, 'flex');
    dispatchEscape();
    assert.equal(getEl('food-search-modal').style.display, 'none');
  });

  it('buildSystemPrompt respects toggleAIContext and shareHealthData privacy, and openAIWithContext updates context bar, chips, prefill, and prompt', async () => {
    const { ctx, getEl } = setupContextAISandbox();
    const today = ctx.getLocalDateStr();

    vm.runInContext(`
      weights = [{ date: '${today}', val: 82.5 }];
      calorieLog['${today}'] = [{ name: 'Test Lunch', calories: 650, protein: 45, carbs: 60, fat: 20, time: '13:00' }];
      aiConfig.shareHealthData = true;
    `, ctx);
    ctx.showPage('dashboard');

    // Context ON -> injects CURRENT SCREEN / ACTIVE VIEW + personal health data
    const promptOn = ctx.buildSystemPrompt();
    assert.ok(promptOn.includes('=== CURRENT SCREEN / ACTIVE VIEW ==='));
    assert.ok(promptOn.includes('- Module: dashboard'));
    assert.ok(promptOn.includes('- Looking at: Dashboard'));
    assert.ok(promptOn.includes('82.5'));

    // toggleAIContext() -> OFF omits CURRENT SCREEN / ACTIVE VIEW and persists false
    assert.equal(ctx.toggleAIContext(), false);
    assert.equal(ctx.localStorage.getItem('fitdash_ai_context'), 'false');
    assert.ok(getEl('chat-context-bar').innerHTML.includes('Context paused: Dashboard'));
    const promptOff = ctx.buildSystemPrompt();
    assert.equal(promptOff.includes('=== CURRENT SCREEN / ACTIVE VIEW ==='), false);

    // toggleAIContext() -> back ON
    assert.equal(ctx.toggleAIContext(), true);
    assert.equal(ctx.localStorage.getItem('fitdash_ai_context'), 'true');
    assert.ok(ctx.buildSystemPrompt().includes('=== CURRENT SCREEN / ACTIVE VIEW ==='));

    // Privacy Mode (shareHealthData = false): personal health metrics withheld, non-personal modal context preserved
    vm.runInContext('aiConfig.shareHealthData = false;', ctx);
    const privateDashPrompt = ctx.buildSystemPrompt();
    assert.ok(privateDashPrompt.includes('PRIVACY MODE:'));
    assert.equal(privateDashPrompt.includes('USER PROFILE:'), false);
    assert.equal(privateDashPrompt.includes('82.5'), false, 'Personal weight must be withheld in Privacy Mode');
    assert.equal(privateDashPrompt.includes('650'), false, 'Personal calorie intake must be withheld in Privacy Mode');
    assert.equal(privateDashPrompt.includes('- Summary:'), false, 'Personal page summary must be omitted in Privacy Mode');

    // Open non-personal Recipe Detail modal -> preserves recipe screen context while still withholding personal metrics
    const recipe = {
      id: 'mealdb_993',
      idMeal: '993',
      name: 'Spicy Chickpea Curry',
      category: 'Vegetarian',
      area: 'Indian',
      servings: 2,
      halal: true,
      contains: [],
      thumb: '',
      youtube: '',
      ingredients: [{ name: 'Chola', measure: '200g' }],
      steps: ['Simmer chickpeas with spices.'],
      evaluation: ctx.evaluateIngredientsOffline([{ name: 'Chola', measure: '200g' }], { servings: 2 }),
    };
    vm.runInContext('_mealDbItems.set("993", globalThis._privRecipe);', Object.assign(ctx, { _privRecipe: recipe }));
    await ctx.openMealDbRecipeDetail('993');

    const privateRecipePrompt = ctx.buildSystemPrompt();
    assert.ok(privateRecipePrompt.includes('PRIVACY MODE:'));
    assert.equal(privateRecipePrompt.includes('USER PROFILE:'), false);
    assert.equal(privateRecipePrompt.includes('82.5'), false);
    assert.ok(privateRecipePrompt.includes('=== CURRENT SCREEN / ACTIVE VIEW ==='));
    assert.ok(privateRecipePrompt.includes('- View: recipe-detail'));
    assert.ok(privateRecipePrompt.includes('- Looking at: Spicy Chickpea Curry'));
    assert.ok(privateRecipePrompt.includes('- Summary:'), 'Non-personal Recipe Detail summary must remain visible in Privacy Mode');
    assert.ok(privateRecipePrompt.includes('- Visible details:'), 'Non-personal Recipe Detail details must remain visible in Privacy Mode');

    // Close Recipe Detail and open Form Guide -> preserves non-personal Form Guide context while withholding personal metrics
    ctx.closeMealDbRecipeDetail();
    ctx.openFormGuide({ name: 'Barbell Bench Press' });
    const privateFgPrompt = ctx.buildSystemPrompt();
    assert.ok(privateFgPrompt.includes('PRIVACY MODE:'));
    assert.equal(privateFgPrompt.includes('USER PROFILE:'), false);
    assert.equal(privateFgPrompt.includes('82.5'), false);
    assert.ok(privateFgPrompt.includes('- View: form-guide'));
    assert.ok(privateFgPrompt.includes('- Looking at: Barbell Bench Press'));
    assert.ok(privateFgPrompt.includes('- Summary:'));

    // openAIWithContext opens panel, populates #chat-context-bar ("📍 Looking at: ..."), #chat-chips, prefill, and prompt autoSend/send
    let sendCalls = 0;
    ctx.sendChatMessage = () => { sendCalls++; };

    ctx.openAIWithContext({ prefill: 'How wide should my grip be?' });
    assert.equal(getEl('ai-chat-panel').classList.contains('open'), true);
    assert.ok(getEl('chat-context-bar').innerHTML.includes('📍 Looking at: Barbell Bench Press'));
    assert.ok(getEl('chat-chips').innerHTML.includes('Check my form cues'));
    assert.ok(getEl('chat-chips').innerHTML.includes('data-prompt='));
    assert.ok(getEl('chat-chips').innerHTML.includes('sendContextPrompt(this.dataset.prompt)'));
    assert.equal(getEl('chat-input').value, 'How wide should my grip be?');
    assert.equal(sendCalls, 0);

    ctx.openAIWithContext({ prompt: 'Give me 3 setup cues', autoSend: true });
    assert.equal(getEl('chat-input').value, 'Give me 3 setup cues');
    assert.equal(sendCalls, 1);

    ctx.openAIWithContext({ prompt: 'Home swap for bench', send: true });
    assert.equal(getEl('chat-input').value, 'Home swap for bench');
    assert.equal(sendCalls, 2);
  });

  it('enforces #ai-chat-panel z-index layering, index.html ARIA/context markup, applySwapChoice formGuide preservation, safe data-date handlers, no hardcoded heroBtn red, and SW v36', () => {
    // 1. CSS z-index hierarchy & zero backdrop-filter across CSS and all js/*.js
    const css = readFileSync(join(ROOT, 'css/style.css'), 'utf8');
    const chatPanelZ = css.match(/#ai-chat-panel\s*\{[^}]*z-index\s*:\s*(\d+)/);
    assert.ok(chatPanelZ, 'Expected #ai-chat-panel z-index rule in css/style.css');
    assert.ok(Number(chatPanelZ[1]) > 10020, `Expected #ai-chat-panel z-index > 10020, got ${chatPanelZ[1]}`);
    assert.equal(Number(chatPanelZ[1]), 10030);
    assert.match(css, /#mobile-action-bar\s*\{[^}]*z-index\s*:\s*95\b/);
    assert.match(css, /#ai-chat-bubble\s*\{[^}]*z-index\s*:\s*140\b/);
    assert.match(css, /#workout-overlay\s*\{[^}]*z-index\s*:\s*160\b/);
    assert.match(css, /\.modal-backdrop\s*\{[^}]*z-index\s*:\s*200\b/);
    assert.equal(/backdrop-filter/i.test(css), false, 'css/style.css must have zero backdrop-filter');
    for (const file of readdirSync(join(ROOT, 'js')).filter(f => f.endsWith('.js'))) {
      const src = readFileSync(join(ROOT, 'js', file), 'utf8');
      assert.equal(/backdrop-filter/i.test(src), false, `js/${file} must have zero backdrop-filter`);
    }

    // 2. index.html ARIA attributes, AI context bar/chips, .module-ai-btn, and openCustomExerciseForm()
    const html = readFileSync(join(ROOT, 'index.html'), 'utf8');
    assert.match(html, /<div[^>]*id="left-nav-drawer"[^>]*role="navigation"/);
    assert.match(html, /<div[^>]*id="ai-chat-panel"[^>]*role="dialog"[^>]*aria-modal="true"/);
    assert.match(html, /<div[^>]*id="preworkout-modal"[^>]*role="dialog"[^>]*aria-modal="true"/);
    assert.ok(html.includes('id="chat-context-bar"'), 'index.html must include #chat-context-bar');
    assert.ok(html.includes('id="chat-chips"'), 'index.html must include #chat-chips');
    const moduleAiBtns = html.match(/class="module-ai-btn"[^>]*onclick="openAIWithContext\(\)"/g) || [];
    assert.ok(moduleAiBtns.length >= 5, `Expected .module-ai-btn on all 5 main pages, found ${moduleAiBtns.length}`);
    assert.ok(html.includes('onclick="openCustomExerciseForm()"'), 'Add Custom Exercise button must call openCustomExerciseForm()');
    assert.equal(html.includes("getElementById('add-custom-ex-form').style.display='block'"), false, 'Legacy inline Add Custom Exercise handler must be removed');

    // 3. applySwapChoice() in js/routines.js preserves cx.formGuide when swapping a custom exercise
    const { ctx, getEl } = setupContextAISandbox();
    const customFg = {
      primary: ['chest'],
      secondary: ['triceps', 'front_delts'],
      motionKey: 'bench',
      setup: 'Retract shoulder blades and plant feet flat.',
      phases: ['Setup', 'Lower to chest', 'Press up'],
      mistakes: [['Flared elbows', 'Tuck elbows at 45 degrees']],
      source: 'ai',
    };
    vm.runInContext(`
      customExercises = [{
        id: 'cx-fg-99',
        name: 'Pause Incline Dumbbell Press',
        muscle: 'Chest, Triceps',
        tips: 'Pause 1 second at bottom.',
        formGuide: globalThis._testCustomFg,
      }];
    `, Object.assign(ctx, { _testCustomFg: customFg }));

    ctx.openSwapModal('A1', false);
    ctx.applySwapChoice('custom', 'cx-fg-99');
    const swappedSlot = JSON.parse(JSON.stringify(ctx.getActiveRoutine().swaps.A1));
    assert.equal(swappedSlot.name, 'Pause Incline Dumbbell Press');
    assert.deepEqual(swappedSlot.formGuide, customFg, 'applySwapChoice must persist cx.formGuide on routine swap');
    const resolvedEx = JSON.parse(JSON.stringify(ctx.currentSlotExercise('A1')));
    assert.deepEqual(resolvedEx.formGuide, customFg, 'swappedExercise/currentSlotExercise must propagate formGuide');

    // Mutating customExercises.formGuide afterward must not mutate stored swap (deep clone)
    vm.runInContext('customExercises[0].formGuide.setup = "MUTATED";', ctx);
    assert.equal(ctx.getActiveRoutine().swaps.A1.formGuide.setup, 'Retract shoulder blades and plant feet flat.');

    // 4. Safe data-date attributes + this.dataset.date (zero inline interpolation) & no hardcoded heroBtn red in js/ui.js
    const uiSrc = readFileSync(join(ROOT, 'js/ui.js'), 'utf8');
    assert.equal(/deleteWeight\s*\(\s*'\$\{/.test(uiSrc), false, 'deleteWeight must not interpolate template strings in onclick');
    assert.equal(/deleteBodyComp\s*\(\s*'\$\{/.test(uiSrc), false, 'deleteBodyComp must not interpolate template strings in onclick');
    assert.equal(/deleteCircEntry\s*\(\s*'\$\{/.test(uiSrc), false, 'deleteCircEntry must not interpolate template strings in onclick');
    assert.ok(uiSrc.includes('onclick="deleteWeight(this.dataset.date)"'));
    assert.ok(uiSrc.includes('onclick="deleteBodyComp(this.dataset.date)"'));
    assert.ok(uiSrc.includes('onclick="deleteCircEntry(this.dataset.date)"'));
    assert.equal(/heroBtn\.style\.background\s*=\s*['"]var\(--red\)['"]/.test(uiSrc), false, 'renderDashboard must not hardcode heroBtn.style.background = var(--red)');

    // Runtime XSS safety & heroBtn style verification
    const evilDate = "2026-07-30');alert('xss";
    vm.runInContext(`
      weights = [{ date: globalThis._evilDate, val: 74.5 }];
      bodyComp = [{ date: globalThis._evilDate, bf: 16.2, leanMass: 62.4, fatMass: 12.1, weight: 74.5, method: 'navy' }];
      circHistory = [{ date: globalThis._evilDate, waist: 80, chest: 100 }];
      userProfile.schedule = [0, 1, 2, 3, 4, 5, 6];
      sessions = [];
    `, Object.assign(ctx, { _evilDate: evilDate }));

    ctx.renderWeightHistory();
    ctx.renderBodyComp();
    ctx.renderCircHistory();
    for (const [id, fnName] of [
      ['weight-history-list', 'deleteWeight'],
      ['bc-history', 'deleteBodyComp'],
      ['circ-history', 'deleteCircEntry'],
    ]) {
      const rendered = getEl(id).innerHTML;
      assert.ok(rendered.includes(`onclick="${fnName}(this.dataset.date)"`), `${id} must use ${fnName}(this.dataset.date)`);
      assert.ok(rendered.includes('data-date="2026-07-30&#39;);alert(&#39;xss"'), `${id} must escape data-date`);
      assert.equal(rendered.includes(`${fnName}('`), false, `${id} must never inline-interpolate into ${fnName}(...)`);
    }

    ctx.renderDashboard();
    assert.equal(getEl('dash-hero-btn').style.background, '', 'renderDashboard must clear inline heroBtn background on training days');

    // 5. service-worker.js at fitdash-shell-v36
    const sw = readFileSync(join(ROOT, 'service-worker.js'), 'utf8');
    assert.match(sw, /const\s+CACHE_NAME\s*=\s*'fitdash-shell-v36'/);
  });
});

describe('Dashboard/Nutrition UX Redesign, 3-Tab Workflow & Offline-First AI Clarity', () => {
  const DYNAMIC_MODAL_IDS = new Set([
    'ndb-recipe-detail-modal',
    'mealdb-explorer-modal',
    'food-search-modal',
    'exercise-library-modal',
    'form-guide-modal',
    'wo-ai-btn',
  ]);

  function setupNutritionRedesignSandbox(extraGlobals = {}, preSeedStorage = {}) {
    const els = new Map();
    const focusedIds = [];
    const scrolledIds = [];
    const makeRichEl = (id = '') => {
      const el = makeElementStub(id);
      const classes = new Set();
      const attrs = new Map();
      el.checked = false;
      el.classList = {
        add(...cs) { cs.forEach(c => classes.add(c)); },
        remove(...cs) { cs.forEach(c => classes.delete(c)); },
        toggle(c, force) {
          if (force === undefined) {
            if (classes.has(c)) { classes.delete(c); return false; }
            classes.add(c); return true;
          }
          if (force) classes.add(c); else classes.delete(c);
          return !!force;
        },
        contains(c) { return classes.has(c); },
      };
      el.setAttribute = (k, v) => { attrs.set(String(k), String(v)); };
      el.getAttribute = (k) => (attrs.has(String(k)) ? attrs.get(String(k)) : null);
      el.focus = () => { focusedIds.push(id); };
      el.scrollIntoView = () => { scrolledIds.push(id); };
      el.closest = () => null;
      el.querySelector = () => null;
      el.querySelectorAll = () => [];
      let html = '';
      Object.defineProperty(el, 'innerHTML', {
        get() { return html; },
        set(val) {
          html = String(val || '');
          for (const m of html.matchAll(/<([a-z0-9-]+)\b([^>]*\bid="([^"]+)"[^>]*)>/gi)) {
            const attrStr = m[2];
            const childId = m[3];
            let child = els.get(childId);
            if (!child) {
              child = makeRichEl(childId);
              els.set(childId, child);
            }
            const valMatch = attrStr.match(/\bvalue="([^"]*)"/i);
            if (valMatch) child.value = valMatch[1];
            child.checked = /\bchecked\b/i.test(attrStr);
            child.disabled = /\bdisabled\b/i.test(attrStr);
          }
        },
        enumerable: true,
        configurable: true,
      });
      return el;
    };

    const getEl = (id) => {
      if (els.has(id)) return els.get(id);
      if (DYNAMIC_MODAL_IDS.has(id)) return null;
      const el = makeRichEl(id);
      if (id === 's-api-key-ollama') el.disabled = true;
      els.set(id, el);
      return el;
    };

    const ctx = createFitDashSandbox({
      setTimeout: () => 1,
      clearTimeout() {},
      setInterval: () => 1,
      clearInterval() {},
      isFavoriteFood() { return false; },
      history: { state: null, pushState() {}, replaceState() {}, back() {} },
      location: { protocol: 'https:', search: '', pathname: '/', hash: '' },
      URLSearchParams,
      ...extraGlobals,
    });
    for (const [k, v] of Object.entries(preSeedStorage)) {
      ctx.localStorage.setItem(k, v);
    }
    ctx.document.getElementById = getEl;
    ctx.document.createElement = (tag) => makeRichEl(tag);
    ctx.document.body.appendChild = (el) => {
      if (el && el.id) els.set(el.id, el);
      return el;
    };
    ctx.document.querySelector = (sel) => {
      if (sel === '#ai-chat-panel .chat-chips') return getEl('chat-chips');
      return makeRichEl();
    };
    ctx.document.querySelectorAll = () => [];
    ctx.window.document = ctx.document;
    ctx.window.scrollTo = () => {};

    loadScripts(ctx, [
      'js/data.js',
      'js/state.js',
      'js/progression.js',
      'js/routines.js',
      'js/workout.js',
      'js/ui.js',
      'js/nutrition-db.js',
      'js/nutrition.js',
      'js/ai.js',
      'js/anatomy-svg.js',
      'js/form-guide.js',
      'js/exercise-db.js',
    ]);
    ctx.renderBFChart = () => {};
    ctx.renderWeightChart = () => {};
    ctx.renderCircChart = () => {};
    ctx.renderPRVolumeChart = () => {};
    return { ctx, els, getEl, focusedIds, scrolledIds };
  }

  it('separates Dashboard summary from Nutrition tools, enforces unique DOM IDs & contract IDs in index.html, and renders #dash-nutrition-summary cleanly', () => {
    const html = readFileSync(join(ROOT, 'index.html'), 'utf8');

    // 1. All DOM IDs across index.html must be unique
    const allIds = [...html.matchAll(/\bid="([^"]+)"/g)].map(m => m[1]);
    const idCounts = new Map();
    for (const id of allIds) idCounts.set(id, (idCounts.get(id) || 0) + 1);
    const duplicates = [...idCounts.entries()].filter(([, count]) => count > 1).map(([id]) => id);
    assert.deepEqual(duplicates, [], `Duplicate DOM IDs found in index.html: ${duplicates.join(', ')}`);

    // 2. All preserved IDs and new contract IDs must exist in index.html
    const preservedIds = [
      'food-name-input', 'food-grams-input', 'food-log-btn', 'open-food-search-btn',
      'quick-food-picker', 'label-form', 'label-name', 'label-cals', 'label-serving',
      'label-servings-used', 'label-protein', 'label-carbs', 'label-fat', 'label-country',
      'label-photo', 'label-photo-status', 'ingredient-builder', 'cal-tracker-content',
      'hv-filters', 'hv-ai-btn', 'open-mealdb-explorer-btn', 'plan-hv', 'plan-ai',
      'plan-ai-content', 'btn-hv', 'btn-ai', 'hv-recipes', 'hv-ai-status', 'hv-ai-result',
      'custom-dish-name', 'custom-dish-servings', 'custom-dish-info', 'custom-dish-example',
      'custom-dish-status', 'custom-dish-result', 'saved-custom-dishes',
    ];
    const contractIds = [
      'dash-nutrition-summary', 'nut-summary-bar', 'nut-summary-text', 'nut-ai-status-pill',
      'nut-subtabs', 'nut-tab-btn-log', 'nut-tab-btn-recipes', 'nut-tab-btn-builder',
      'nut-tab-log', 'nut-tab-recipes', 'nut-tab-builder', 'nut-log-ai-hint',
      'hv-filters-wrap', 'hv-filters-summary', 'custom-dish-guide', 'satiety-tips-wrap', 's-ai',
    ];
    for (const id of [...preservedIds, ...contractIds]) {
      assert.ok(idCounts.has(id), `Expected DOM id="${id}" in index.html`);
    }
    assert.match(html, /class="saved-ai-plans"[^>]*data-plan-type="meal"/);

    // 3. Dashboard vs Nutrition containment check
    const dashStart = html.indexOf('<div id="page-dashboard"');
    const nutStart = html.indexOf('<div id="page-nutrition"');
    const trainStart = html.indexOf('<div id="page-training"');
    assert.ok(dashStart >= 0 && nutStart > dashStart && trainStart > nutStart, 'Expected #page-dashboard -> #page-nutrition -> #page-training order');
    const dashboardSlice = html.slice(dashStart, nutStart);
    const nutritionSlice = html.slice(nutStart, trainStart);

    assert.ok(dashboardSlice.includes('id="dash-nutrition-summary"'), '#dash-nutrition-summary must live in #page-dashboard');
    assert.equal(nutritionSlice.includes('id="dash-nutrition-summary"'), false, '#dash-nutrition-summary must not live in #page-nutrition');
    for (const nutOnlyId of ['cal-tracker-content', 'ingredient-builder', 'label-form']) {
      assert.equal(dashboardSlice.includes(`id="${nutOnlyId}"`), false, `#${nutOnlyId} must NOT live inside #page-dashboard`);
      assert.ok(nutritionSlice.includes(`id="${nutOnlyId}"`), `#${nutOnlyId} must live inside #page-nutrition`);
    }

    // Verify 3 sub-tab panels place tools in their proper panels
    const tabLogStart = nutritionSlice.indexOf('id="nut-tab-log"');
    const tabRecipesStart = nutritionSlice.indexOf('id="nut-tab-recipes"');
    const tabBuilderStart = nutritionSlice.indexOf('id="nut-tab-builder"');
    assert.ok(tabLogStart > 0 && tabRecipesStart > tabLogStart && tabBuilderStart > tabRecipesStart);
    const logPanel = nutritionSlice.slice(tabLogStart, tabRecipesStart);
    const recipesPanel = nutritionSlice.slice(tabRecipesStart, tabBuilderStart);
    const builderPanel = nutritionSlice.slice(tabBuilderStart);
    assert.ok(logPanel.includes('id="cal-tracker-content"') && logPanel.includes('id="label-form"'));
    assert.ok(recipesPanel.includes('id="hv-filters-wrap"') && recipesPanel.includes('id="hv-filters-summary"') && recipesPanel.includes('id="satiety-tips-wrap"'));
    assert.ok(builderPanel.includes('id="ingredient-builder"') && builderPanel.includes('id="custom-dish-guide"'));

    // 4. Runtime #dash-nutrition-summary rendering (empty, under-target, over-target)
    const { ctx, getEl } = setupNutritionRedesignSandbox();
    const today = ctx.getLocalDateStr();
    vm.runInContext(`
      userGoals = { calTarget: 2000, proteinTarget: 140, carbTarget: 200, fatTarget: 60 };
      calorieLog = { '${today}': [] };
    `, ctx);
    ctx.renderDashboardNutritionSummary();
    let dashHtml = getEl('dash-nutrition-summary').innerHTML;
    assert.ok(dashHtml.includes('<strong class="dash-nut-eaten">0</strong>'));
    assert.ok(dashHtml.includes('/ 2000 kcal'));
    assert.ok(dashHtml.includes('2000 kcal left'));
    assert.ok(dashHtml.includes('role="progressbar"') && dashHtml.includes('aria-valuenow="0"'));
    assert.ok(dashHtml.includes('P 0/140g') && dashHtml.includes('C 0g') && dashHtml.includes('F 0g'));
    assert.ok(dashHtml.includes('Nothing logged yet today'));
    assert.ok(dashHtml.includes("openNutritionTab('log', { focusInput: true })"));
    assert.ok(dashHtml.includes("openNutritionTab('recipes')"));
    assert.ok(dashHtml.includes("openNutritionTab('builder')"));

    // Under-target state (1200 / 2000 kcal)
    vm.runInContext(`
      calorieLog['${today}'] = [
        { name: 'Oats & Whey', calories: 550, protein: 42, carbs: 65, fat: 12 },
        { name: 'Grilled Chicken Rice', calories: 650, protein: 48, carbs: 70, fat: 16 },
      ];
    `, ctx);
    ctx.renderDashboardNutritionSummary();
    dashHtml = getEl('dash-nutrition-summary').innerHTML;
    assert.ok(dashHtml.includes('<strong class="dash-nut-eaten">1200</strong>'));
    assert.ok(dashHtml.includes('800 kcal left'));
    assert.ok(dashHtml.includes('aria-valuenow="60"') && dashHtml.includes('width:60%;background:var(--green)'));
    assert.ok(dashHtml.includes('P 90/140g') && dashHtml.includes('C 135g') && dashHtml.includes('F 28g'));
    assert.ok(dashHtml.includes('2 items logged'));
    assert.equal(dashHtml.includes('is-over'), false);

    // Over-target state (2350 / 2000 kcal)
    vm.runInContext(`
      calorieLog['${today}'].push({ name: 'Dinner Biryani', calories: 1150, protein: 45, carbs: 120, fat: 52 });
    `, ctx);
    ctx.renderDashboardNutritionSummary();
    dashHtml = getEl('dash-nutrition-summary').innerHTML;
    assert.ok(dashHtml.includes('<strong class="dash-nut-eaten">2350</strong>'));
    assert.ok(dashHtml.includes('350 kcal over'));
    assert.ok(dashHtml.includes('dash-nut-remaining is-over'));
    assert.ok(dashHtml.includes('aria-valuenow="100"') && dashHtml.includes('width:100%;background:var(--red)'));
    assert.ok(dashHtml.includes('3 items logged'));
  });

  it('drives 3-tab Nutrition workflow, persists fitdash_nut_tab, updates getActiveAppContext per sub-tab, and routes all cross-module jumps cleanly', () => {
    const { ctx, getEl, focusedIds, scrolledIds } = setupNutritionRedesignSandbox();

    // Enter Nutrition page and cycle all 3 sub-tabs + invalid fallback
    ctx.showPage('nutrition');
    assert.equal(vm.runInContext('activePageId', ctx), 'nutrition');

    const tabSpecs = [
      {
        tab: 'recipes',
        title: 'Nutrition · Recipes & Plans',
        prompts: ['High-volume dinner idea', 'Low-oil cooking swaps', 'Build a 1-day meal plan', 'High-protein BD meals'],
      },
      {
        tab: 'builder',
        title: 'Nutrition · Dish Builder',
        prompts: ['Balance my custom dish', 'Boost protein in my recipe', 'Cut oil without losing taste', 'Suggest healthy side dish'],
      },
      {
        tab: 'log',
        title: 'Nutrition · Log Today',
        prompts: ['Estimate a meal for me', 'Meal for remaining cals', 'Hit my protein target', "Review today's macros"],
      },
    ];

    for (const spec of tabSpecs) {
      const returned = ctx.switchNutritionTab(spec.tab);
      assert.equal(returned, spec.tab);
      assert.equal(JSON.parse(ctx.localStorage.getItem('fitdash_nut_tab')), spec.tab);

      for (const key of ['log', 'recipes', 'builder']) {
        const isActive = (key === spec.tab);
        const btn = getEl('nut-tab-btn-' + key);
        const panel = getEl('nut-tab-' + key);
        assert.equal(panel.hidden, !isActive, `#nut-tab-${key}.hidden mismatch when active=${spec.tab}`);
        assert.equal(btn.classList.contains('active'), isActive, `#nut-tab-btn-${key}.active mismatch when active=${spec.tab}`);
        assert.equal(btn.getAttribute('aria-selected'), isActive ? 'true' : 'false');
        assert.equal(btn.getAttribute('tabindex'), isActive ? '0' : '-1');
      }

      const activeCtx = JSON.parse(JSON.stringify(ctx.getActiveAppContext()));
      assert.equal(activeCtx.module, 'nutrition');
      assert.equal(activeCtx.view, 'nutrition');
      assert.equal(activeCtx.subTab, spec.tab);
      assert.equal(activeCtx.title, spec.title);
      assert.deepEqual(activeCtx.quickPrompts, spec.prompts);
    }

    // Invalid sub-tab falls back safely to 'log'
    ctx.switchNutritionTab('recipes');
    assert.equal(ctx.switchNutritionTab('nonexistent-tab'), 'log');
    assert.equal(JSON.parse(ctx.localStorage.getItem('fitdash_nut_tab')), 'log');
    assert.equal(getEl('nut-tab-log').hidden, false);
    assert.equal(getEl('nut-tab-recipes').hidden, true);
    assert.equal(getEl('nut-tab-btn-log').classList.contains('active'), true);
    assert.equal(getEl('nut-tab-btn-log').getAttribute('aria-selected'), 'true');
    assert.equal(ctx.switchNutritionTab(null), 'log');

    // Fresh boot restores valid persisted fitdash_nut_tab and sanitizes corrupt values
    const restored = setupNutritionRedesignSandbox({}, { fitdash_nut_tab: JSON.stringify('builder') });
    assert.equal(vm.runInContext('activeNutritionTab', restored.ctx), 'builder');
    const corrupt = setupNutritionRedesignSandbox({}, { fitdash_nut_tab: JSON.stringify('bogus') });
    assert.equal(vm.runInContext('activeNutritionTab', corrupt.ctx), 'log');

    // Cross-module routing helpers
    ctx.showPage('dashboard');
    assert.equal(vm.runInContext('activePageId', ctx), 'dashboard');

    assert.equal(ctx.openNutritionTab('recipes'), 'recipes');
    assert.equal(vm.runInContext('activePageId', ctx), 'nutrition');
    assert.equal(getEl('nut-tab-recipes').hidden, false);

    assert.equal(ctx.openDishBuilderFromNutrition(), 'builder');
    assert.equal(vm.runInContext('activePageId', ctx), 'nutrition', 'openDishBuilderFromNutrition must stay on nutrition, not jump to dashboard');
    assert.equal(getEl('nut-tab-builder').hidden, false);

    focusedIds.length = 0;
    scrolledIds.length = 0;
    ctx.showPage('dashboard');
    assert.equal(ctx.mobileLogFood(), 'log');
    assert.equal(vm.runInContext('activePageId', ctx), 'nutrition');
    assert.equal(getEl('nut-tab-log').hidden, false);
    assert.ok(focusedIds.includes('food-name-input'), 'mobileLogFood must focus #food-name-input');
    assert.ok(scrolledIds.includes('food-name-input'), 'mobileLogFood must scroll #food-name-input into view');

    ctx.showPage('dashboard');
    assert.equal(ctx.mobileOpenPlan(), 'recipes');
    assert.equal(vm.runInContext('activePageId', ctx), 'nutrition');
    assert.equal(getEl('nut-tab-recipes').hidden, false);

    // openAISettings jumps to Settings -> #s-ai and focuses provider key (or falls back to #s-ai-provider for ollama)
    focusedIds.length = 0;
    scrolledIds.length = 0;
    vm.runInContext("aiConfig = { provider: 'groq', model: 'llama-3.1-8b-instant', apiKeys: {} };", ctx);
    ctx.openAISettings();
    assert.equal(vm.runInContext('activePageId', ctx), 'settings');
    assert.ok(scrolledIds.includes('s-ai'), 'openAISettings must scroll to #s-ai');
    assert.ok(focusedIds.includes('s-api-key-groq'), 'openAISettings must focus active provider API key input');

    focusedIds.length = 0;
    scrolledIds.length = 0;
    vm.runInContext("aiConfig = { provider: 'ollama', model: 'llama3.2', apiKeys: {} };", ctx);
    ctx.openAISettings();
    assert.equal(vm.runInContext('activePageId', ctx), 'settings');
    assert.ok(scrolledIds.includes('s-ai'));
    assert.ok(focusedIds.includes('s-ai-provider'), 'openAISettings must fall back to #s-ai-provider when ollama key input is disabled');
  });

  it('shows clear AI readiness states, keeps #nut-summary-bar & #dash-nutrition-summary live-synced on log/delete, updates #hv-filters-summary, and gives friendly offline-first missing-key guidance', async () => {
    const undoCallbacks = [];
    let aiCallCount = 0;
    const { ctx, getEl } = setupNutritionRedesignSandbox();
    ctx.showUndoToast = (_msg, undoFn) => { undoCallbacks.push(undoFn); };
    ctx.callAI = async () => { aiCallCount++; return '{}'; };

    // 1. renderNutritionAIStatus(): Offline Mode vs API key Ready vs Ollama Ready
    vm.runInContext("aiConfig = { provider: 'groq', model: 'llama-3.1-8b-instant', apiKeys: {} };", ctx);
    ctx.renderNutritionAIStatus();
    const pill = getEl('nut-ai-status-pill');
    const hint = getEl('nut-log-ai-hint');
    assert.equal(pill.textContent, '⚡ Offline Mode · Set up AI →');
    assert.equal(pill.classList.contains('is-offline'), true);
    assert.equal(pill.classList.contains('is-ready'), false);
    assert.match(hint.textContent, /without a key/i);

    vm.runInContext("aiConfig = { provider: 'groq', model: 'llama-3.1-8b-instant', apiKeys: { groq: 'gsk_valid_key' } };", ctx);
    ctx.renderNutritionAIStatus();
    assert.equal(pill.textContent, '✨ AI Ready');
    assert.equal(pill.classList.contains('is-ready'), true);
    assert.equal(pill.classList.contains('is-offline'), false);
    assert.match(hint.textContent, /AI buttons can estimate/i);

    vm.runInContext("aiConfig = { provider: 'ollama', model: 'llama3.2', apiKeys: {} };", ctx);
    ctx.renderNutritionAIStatus();
    assert.equal(pill.textContent, '✨ AI Ready');
    assert.equal(pill.classList.contains('is-ready'), true);
    assert.equal(pill.classList.contains('is-offline'), false);

    // 2. Live sync of #nut-summary-text and #dash-nutrition-summary on addFoodEntry / deleteFoodEntry / renderCalorieTracker
    const today = ctx.getLocalDateStr();
    vm.runInContext(`
      userGoals = { calTarget: 2000, proteinTarget: 150, carbTarget: 200, fatTarget: 60 };
      calorieLog = { '${today}': [] };
      renderCalorieTracker();
    `, ctx);
    assert.ok(getEl('nut-summary-text').innerHTML.includes('<strong>0</strong> / 2000 kcal'));
    assert.ok(getEl('nut-summary-text').innerHTML.includes('2000 left'));
    assert.ok(getEl('dash-nutrition-summary').innerHTML.includes('2000 kcal left'));

    ctx.addFoodEntry('Grilled Chicken Breast', 200, 330, 62, 0, 7, 'manual', 'INT');
    assert.ok(getEl('nut-summary-text').innerHTML.includes('<strong>330</strong> / 2000 kcal'));
    assert.ok(getEl('nut-summary-text').innerHTML.includes('1670 left'));
    assert.ok(getEl('nut-summary-text').innerHTML.includes('P <strong>62</strong>/150g'));
    assert.ok(getEl('dash-nutrition-summary').innerHTML.includes('<strong class="dash-nut-eaten">330</strong>'));
    assert.ok(getEl('dash-nutrition-summary').innerHTML.includes('1670 kcal left'));
    assert.ok(getEl('dash-nutrition-summary').innerHTML.includes('P 62/150g'));

    ctx.addFoodEntry('Post-Workout Feast', 600, 1900, 95, 200, 65, 'manual', 'INT');
    assert.ok(getEl('nut-summary-text').innerHTML.includes('<strong>2230</strong> / 2000 kcal'));
    assert.ok(getEl('nut-summary-text').innerHTML.includes('nut-summary-rem is-over'));
    assert.ok(getEl('nut-summary-text').innerHTML.includes('230 over'));
    assert.ok(getEl('dash-nutrition-summary').innerHTML.includes('230 kcal over'));
    assert.ok(getEl('dash-nutrition-summary').innerHTML.includes('dash-nut-remaining is-over'));

    ctx.deleteFoodEntry(1);
    assert.ok(getEl('nut-summary-text').innerHTML.includes('<strong>330</strong> / 2000 kcal'));
    assert.ok(getEl('nut-summary-text').innerHTML.includes('1670 left'));
    assert.equal(getEl('nut-summary-text').innerHTML.includes('is-over'), false);
    assert.ok(getEl('dash-nutrition-summary').innerHTML.includes('1670 kcal left'));
    assert.equal(getEl('dash-nutrition-summary').innerHTML.includes('is-over'), false);

    // Undo deletion immediately re-syncs both summaries
    assert.equal(undoCallbacks.length, 1);
    undoCallbacks[0]();
    assert.ok(getEl('nut-summary-text').innerHTML.includes('230 over'));
    assert.ok(getEl('dash-nutrition-summary').innerHTML.includes('230 kcal over'));

    // 3. renderHVFilters() updates #hv-filters-summary with active filter labels
    ctx.localStorage.removeItem('fitdash_nutrition_prefs');
    vm.runInContext("userGoals.cuisinePref = 'both';", ctx);
    ctx.renderHVFilters();
    assert.equal(getEl('hv-filters-summary').textContent, '🎛️ Filter Recipes (All)');

    ctx.setNutritionPref('region', 'bd');
    ctx.setNutritionPref('diet', 'veg');
    ctx.setNutritionPref('budget', 'budget');
    ctx.setNutritionPref('prep', 'quick');
    assert.equal(getEl('hv-filters-summary').textContent, '🎛️ Filters · Bangladesh · Vegetarian · Budget · Under 10m');

    ctx.setNutritionPref('region', 'all');
    ctx.setNutritionPref('diet', 'halal');
    ctx.setNutritionPref('budget', 'all');
    ctx.setNutritionPref('prep', 'all');
    assert.equal(getEl('hv-filters-summary').textContent, '🎛️ Filter Recipes (All)');

    // 4. Missing-key AI triggers show friendly offline-first guidance + openAISettings() CTA
    vm.runInContext("aiConfig = { provider: 'groq', model: 'llama-3.1-8b-instant', apiKeys: {} };", ctx);

    getEl('food-name-input').value = '2 parathas';
    ctx.askAIToCount();
    assert.ok(getEl('nut-log-ai-hint').innerHTML.includes('openAISettings()'), 'askAIToCount must offer openAISettings() CTA');
    assert.match(getEl('nut-log-ai-hint').innerHTML, /Offline food search/i);
    assert.equal(getEl('ai-chat-panel').classList.contains('open'), false);

    await ctx.generateHVMealAI();
    assert.ok(getEl('hv-ai-status').innerHTML.includes('openAISettings()'), 'generateHVMealAI must offer openAISettings() CTA');
    assert.match(getEl('hv-ai-status').innerHTML, /built-in recipes/i);

    getEl('custom-dish-name').value = 'Chicken Khichuri';
    getEl('custom-dish-info').value = 'Chicken, rice, dal, low oil';
    await ctx.generateCustomDish();
    assert.ok(getEl('custom-dish-status').innerHTML.includes('openAISettings()'), 'generateCustomDish must offer openAISettings() CTA');
    assert.match(getEl('custom-dish-status').innerHTML, /build &amp; log dishes offline/i);

    getEl('nut-log-ai-hint').innerHTML = '';
    ctx.suggestFoodSubstitution();
    assert.ok(getEl('nut-log-ai-hint').innerHTML.includes('openAISettings()'), 'suggestFoodSubstitution must offer openAISettings() CTA');
    assert.match(getEl('nut-log-ai-hint').innerHTML, /AI food swaps need an AI key/i);
    assert.equal(getEl('ai-chat-panel').classList.contains('open'), false);

    assert.equal(aiCallCount, 0, 'Missing-key AI triggers must never invoke callAI');
  });

  it('reflects live Recipe Detail swaps/exclusions in getActiveAppContext() and enforces SW v36, zero backdrop-filter, single initAIChatHistory, clean UTF-8, and no hardcoded #4CAF50 on #dash-quick-recovery', async () => {
    // 1. getActiveAppContext() #ndb-recipe-detail-modal passes _buildActiveMealDbIngredients to assessRecipeHealth()
    const { ctx } = setupNutritionRedesignSandbox();
    const kfcIngs = [
      { name: 'Neutral Frying', measure: '2 quarts' },
      { name: 'Chicken', measure: '1 whole' },
      { name: 'All-Purpose Flour', measure: '2 cups' },
      { name: 'Celery Salt', measure: '1 tbsp' },
    ];
    const kfcRecipe = {
      id: 'mealdb_77701',
      idMeal: '77701',
      name: 'Crispy Fried Chicken',
      category: 'Chicken',
      area: 'American',
      servings: 4,
      halal: true,
      contains: ['meat'],
      thumb: '',
      youtube: '',
      ingredients: kfcIngs,
      steps: ['Dredge in seasoned flour.', 'Deep fry in neutral frying oil until golden.'],
      evaluation: ctx.evaluateIngredientsOffline(kfcIngs, {
        servings: 4,
        recipeContext: { name: 'Crispy Fried Chicken', steps: ['Deep fry in neutral frying oil until golden.'] },
      }),
    };
    vm.runInContext('_mealDbItems.set("77701", globalThis._ctxSwapRecipe);', Object.assign(ctx, { _ctxSwapRecipe: kfcRecipe }));
    await ctx.openMealDbRecipeDetail('77701');

    const ctxBefore = JSON.parse(JSON.stringify(ctx.getActiveAppContext()));
    assert.equal(ctxBefore.view, 'recipe-detail');
    assert.ok(ctxBefore.summary.includes('Deep-fried / heavy oil'), `Expected deep-fried flag before swap, got: ${ctxBefore.summary}`);
    assert.ok(ctxBefore.summary.includes('Refined flour / added sugar'), `Expected refined carbs flag before exclude, got: ${ctxBefore.summary}`);

    // Swap deep-frying oil -> 15g Olive Oil (Air-Fry / Bake) & exclude All-Purpose Flour
    ctx.swapMealDbIngredient(0, '0');
    ctx.toggleMealDbIngredient(2);

    const ctxAfter = JSON.parse(JSON.stringify(ctx.getActiveAppContext()));
    assert.equal(ctxAfter.view, 'recipe-detail');
    assert.equal(ctxAfter.summary.includes('Deep-fried / heavy oil'), false, `deep_fried should clear in AI context after oil swap, got: ${ctxAfter.summary}`);
    assert.equal(ctxAfter.summary.includes('Refined flour / added sugar'), false, `refined_carbs should clear in AI context after flour exclusion, got: ${ctxAfter.summary}`);
    assert.ok(ctxAfter.summary.includes('Draft edits: 1 swapped, 1 excluded'));
    assert.ok(ctxAfter.details.includes('(swapped from Neutral Frying)'));
    assert.ok(ctxAfter.details.includes('All-Purpose Flour [excluded]'));

    // 2. Static guardrails: zero backdrop-filter across CSS, HTML & JS
    const css = readFileSync(join(ROOT, 'css/style.css'), 'utf8');
    const html = readFileSync(join(ROOT, 'index.html'), 'utf8');
    assert.equal(/backdrop-filter/i.test(css), false, 'css/style.css must have zero backdrop-filter');
    assert.equal(/backdrop-filter/i.test(html), false, 'index.html must have zero backdrop-filter');
    const jsFiles = readdirSync(join(ROOT, 'js')).filter(f => f.endsWith('.js'));
    for (const file of jsFiles) {
      const src = readFileSync(join(ROOT, 'js', file), 'utf8');
      assert.equal(/backdrop-filter/i.test(src), false, `js/${file} must have zero backdrop-filter`);
    }

    // 3. Single top-level initAIChatHistory() in js/ai.js
    const aiSrc = readFileSync(join(ROOT, 'js/ai.js'), 'utf8');
    const initCalls = aiSrc.match(/(?<!function\s)initAIChatHistory\s*\(\s*\)/g) || [];
    assert.equal(initCalls.length, 1, `Expected 1 top-level initAIChatHistory() call, found ${initCalls.length}`);

    // 4. Clean UTF-8 & no broken/private-use glyphs across all shipped files
    const shippedFiles = [
      'index.html', 'privacy.html', 'manifest.webmanifest', 'service-worker.js',
      ...['js', 'css'].flatMap(d => readdirSync(join(ROOT, d)).map(f => join(d, f))),
    ];
    const badGlyph = /[\uD800-\uDBFF](?![\uDC00-\uDFFF])|(?<![\uD800-\uDBFF])[\uDC00-\uDFFF]|[\uFFFD\u25AF\uE000-\uF8FF]/;
    for (const rel of shippedFiles) {
      const raw = readFileSync(join(ROOT, rel));
      const text = raw.toString('utf8');
      assert.equal(Buffer.from(text, 'utf8').equals(raw), true, `${rel} must be valid UTF-8`);
      assert.equal(badGlyph.test(text), false, `${rel} must not contain broken or private-use glyphs`);
    }

    // 5. No hardcoded #4CAF50 or rgba(76,175,80,...) on #dash-quick-recovery in index.html
    const recoveryStart = html.indexOf('id="dash-quick-recovery"');
    assert.ok(recoveryStart > 0, 'Expected #dash-quick-recovery in index.html');
    const recoveryNext = html.indexOf('id="dash-plan-label"', recoveryStart);
    const recoverySlice = html.slice(recoveryStart, recoveryNext);
    assert.equal(/#4caf50/i.test(recoverySlice), false, '#dash-quick-recovery must not hardcode #4CAF50');
    assert.equal(/rgba\s*\(\s*76\s*,\s*175\s*,\s*80/i.test(recoverySlice), false, '#dash-quick-recovery must not hardcode rgba(76,175,80,...)');
    assert.ok(recoverySlice.includes('class="dash-quick-icon green"'), '#dash-quick-recovery must use .dash-quick-icon.green');
    assert.match(css, /\.dash-quick-icon\.green\s*\{[^}]*var\(--green\)/);

    // 6. Dark + Light + Wallpaper theme parity for redesign classes & SW v36
    for (const cls of ['.dash-nut-card', '.nut-summary-bar', '.nut-subtabs', '.nut-ai-pill']) {
      assert.ok(css.includes(cls), `css/style.css must style ${cls}`);
    }
    assert.match(css, /\[data-theme="light"\][\s\S]*\.nut-subtabs/);
    const sw = readFileSync(join(ROOT, 'service-worker.js'), 'utf8');
    assert.match(sw, /const\s+CACHE_NAME\s*=\s*'fitdash-shell-v36'/);
  });
});

describe('AI Meal Plan Generation, Resilient Parsing, Applying & Saving', () => {
  function setupMealPlanSandbox(extraGlobals = {}) {
    const els = new Map();
    const makeBtnHost = (id = '') => {
      const el = makeElementStub(id);
      const classes = new Set();
      const attrs = new Map();
      const children = [];
      el.children = children;
      el.classList = {
        add(...cs) { cs.forEach(c => classes.add(c)); },
        remove(...cs) { cs.forEach(c => classes.delete(c)); },
        toggle(c, force) {
          if (force === undefined) {
            if (classes.has(c)) { classes.delete(c); return false; }
            classes.add(c); return true;
          }
          if (force) classes.add(c); else classes.delete(c);
          return !!force;
        },
        contains(c) { return classes.has(c); },
      };
      el.setAttribute = (k, v) => { attrs.set(String(k), String(v)); };
      el.getAttribute = (k) => (attrs.has(String(k)) ? attrs.get(String(k)) : null);
      el.appendChild = (child) => { children.push(child); return child; };
      el.querySelector = (sel) => {
        const m = /^\[data-ai-action="([^"]+)"\]$/.exec(sel);
        if (m) return children.find(c => c.dataset && c.dataset.aiAction === m[1]) || null;
        return null;
      };
      el.querySelectorAll = () => [];
      return el;
    };
    const getEl = (id) => {
      if (!els.has(id)) els.set(id, makeBtnHost(id));
      return els.get(id);
    };

    const ctx = createFitDashSandbox({
      setTimeout: () => 1,
      clearTimeout() {},
      setInterval: () => 1,
      clearInterval() {},
      isFavoriteFood() { return false; },
      history: { state: null, pushState() {}, replaceState() {}, back() {} },
      location: { protocol: 'https:', search: '', pathname: '/', hash: '' },
      URLSearchParams,
      ...extraGlobals,
    });
    ctx.document.getElementById = getEl;
    ctx.document.createElement = (tag) => makeBtnHost(tag);
    ctx.document.querySelector = () => makeBtnHost();
    ctx.document.querySelectorAll = () => [];
    ctx.window.document = ctx.document;
    ctx.window.scrollTo = () => {};

    loadScripts(ctx, [
      'js/data.js',
      'js/state.js',
      'js/progression.js',
      'js/routines.js',
      'js/workout.js',
      'js/ui.js',
      'js/nutrition-db.js',
      'js/nutrition.js',
      'js/ai.js',
    ]);
    return { ctx, getEl, makeBtnHost };
  }

  it('parses malformed Flash-Lite FITDASH_FOOD text block into Apply + Save buttons, strips raw wrappers in formatAIResponse, and populates aiPlan, #plan-ai-content, and savedAIPlans', () => {
    const { ctx, getEl, makeBtnHost } = setupMealPlanSandbox();
    const malformedReply = [
      'Here is your Bangladeshi high-protein daily meal plan:',
      '|||FITDASH_FOOD',
      'Calories: 2440 kcal',
      'Breakfast: Dim Vaja with 2 Atta Ruti (540 kcal, 25P)',
      'Lunch: Rui Fish Curry with Steamed Rice & Salad (720 kcal, 45P, 85C, 18F)',
      'Dinner: Grilled Chicken Bhuna with Lau Shak (680 kcal, 52P)',
      'Snacks: Roasted Chola & Boiled Egg (500 kcal, 24P)',
      'END_FOOD|||',
    ].join('\n');

    // 1. formatAIResponse strips raw wrappers while keeping readable meal lines
    const renderedChat = ctx.formatAIResponse(malformedReply);
    assert.equal(renderedChat.includes('FITDASH_FOOD'), false, 'formatAIResponse must strip |||FITDASH_FOOD');
    assert.equal(renderedChat.includes('END_FOOD'), false, 'formatAIResponse must strip END_FOOD|||');
    assert.equal(renderedChat.includes('|||'), false, 'formatAIResponse must strip raw ||| delimiters');
    assert.ok(renderedChat.includes('Dim Vaja with 2 Atta Ruti'), 'Readable breakfast line must be preserved in chat');
    assert.ok(renderedChat.includes('Rui Fish Curry with Steamed Rice &amp; Salad'), 'Readable lunch line must be escaped and preserved');
    assert.ok(renderedChat.includes('Roasted Chola &amp; Boiled Egg'), 'Readable snacks line must be preserved');

    // 2. attachAIActions attaches BOTH Apply and Save buttons
    const host = makeBtnHost('msg');
    ctx.attachAIActions(host, malformedReply);
    const applyBtn = host.querySelector('[data-ai-action="meal-plan"]');
    const saveBtn = host.querySelector('[data-ai-action="meal-library"]');
    assert.ok(applyBtn, 'Expected Apply meal plan button');
    assert.equal(applyBtn.textContent, '✅ Apply this meal plan');
    assert.ok(saveBtn, 'Expected Save to AI Plans library button');
    assert.equal(saveBtn.textContent, '💾 Save to AI Plans library');

    // 3. Clicking Apply populates aiPlan, #plan-ai-content, and chat confirmation
    applyBtn.onclick();
    const applied = JSON.parse(vm.runInContext('JSON.stringify(aiPlan)', ctx));
    assert.equal(applied.dailyCal, 2440);
    assert.equal(applied.meals.breakfast[0].name, 'Dim Vaja with 2 Atta Ruti');
    assert.equal(applied.meals.breakfast[0].kcal, 540);
    assert.equal(applied.meals.breakfast[0].desc, '25P');
    assert.equal(applied.meals.lunch[0].kcal, 720);
    assert.equal(applied.meals.dinner[0].kcal, 680);
    assert.equal(applied.meals.snacks[0].kcal, 500);

    const planHtml = getEl('plan-ai-content').innerHTML;
    assert.ok(planHtml.includes('2440 cal/day'));
    assert.ok(planHtml.includes('Dim Vaja with 2 Atta Ruti'));
    assert.ok(planHtml.includes('Roasted Chola &amp; Boiled Egg'));
    assert.ok(planHtml.includes("saveAIPlanToLibrary('meal', aiPlan, this)"));

    const chatHistory = JSON.parse(vm.runInContext('JSON.stringify(chatHistory)', ctx));
    const confirmMsg = chatHistory[chatHistory.length - 1];
    assert.ok(confirmMsg.content.includes('Nutrition → Recipes & Plans → 🤖 My AI Meal Plan'));

    // 4. Clicking Save populates savedAIPlans and deduplicates repeat saves
    saveBtn.onclick();
    const saved = JSON.parse(vm.runInContext('JSON.stringify(savedAIPlans)', ctx));
    assert.equal(saved.length, 1);
    assert.equal(saved[0].type, 'meal');
    assert.equal(saved[0].data.dailyCal, 2440);

    const dupBtn = makeBtnHost('dup');
    const dupRes = ctx.saveAIPlanToLibrary('meal', vm.runInContext('aiPlan', ctx), dupBtn);
    assert.equal(dupRes, null, 'Saving applied copy of identical plan should deduplicate');
    assert.equal(dupBtn.disabled, true);
  });

  it('handles strict FITDASH_PLAN JSON, renders direct Save button & card empty-state, and loadSavedAIPlan opens Nutrition -> recipes tab + ai plan view', () => {
    const { ctx, getEl, makeBtnHost } = setupMealPlanSandbox();

    // Empty state uses card class + wallpaper-safe card tokens
    vm.runInContext('aiPlan = null;', ctx);
    ctx.renderAIPlan();
    const emptyHtml = getEl('plan-ai-content').innerHTML;
    assert.ok(emptyHtml.includes('class="card"'), 'Empty state must use class="card"');
    assert.ok(emptyHtml.includes('background:var(--card)'), 'Empty state must use background:var(--card)');
    assert.ok(emptyHtml.includes('border:1px solid var(--card-border)'), 'Empty state must use var(--card-border)');

    const strictPlan = {
      dailyCal: 2200,
      meals: {
        breakfast: [{ name: 'Oats & Scrambled Eggs', emoji: '🍳', kcal: 550, desc: '32g P · 60g C · 16g F', recipe: '60g oats, 2 eggs', steps: ['Cook oats', 'Scramble eggs'] }],
        lunch: [{ name: 'Grilled Chicken & Rice', emoji: '🍛', kcal: 700, desc: '52g P · 75g C · 14g F', recipe: '180g chicken, 200g rice', steps: ['Grill chicken', 'Serve with rice'] }],
        dinner: [{ name: 'Baked Rui & Mixed Veg', emoji: '🍽️', kcal: 600, desc: '46g P · 45g C · 20g F' }],
        snacks: [{ name: 'Strained Doi & Apple', emoji: '🍎', kcal: 350, desc: '18g P · 45g C · 8g F' }],
      },
    };
    const strictReply = `Here is your 2200 cal plan!\n|||FITDASH_PLAN|||${JSON.stringify(strictPlan)}|||END_PLAN|||`;

    // formatAIResponse strips strict JSON markers completely
    const cleanHtml = ctx.formatAIResponse(strictReply);
    assert.ok(cleanHtml.includes('Here is your 2200 cal plan!'));
    assert.equal(cleanHtml.includes('FITDASH_PLAN'), false);
    assert.equal(cleanHtml.includes('END_PLAN'), false);
    assert.equal(cleanHtml.includes('"dailyCal"'), false);

    // attachAIActions attaches Apply + Save and applies cleanly
    const host = makeBtnHost('strict');
    ctx.attachAIActions(host, strictReply);
    const applyBtn = host.querySelector('[data-ai-action="meal-plan"]');
    const saveBtn = host.querySelector('[data-ai-action="meal-library"]');
    assert.ok(applyBtn && saveBtn);

    applyBtn.onclick();
    const rendered = getEl('plan-ai-content').innerHTML;
    assert.ok(rendered.includes('2200 cal/day'));
    assert.ok(rendered.includes('Oats &amp; Scrambled Eggs'));
    assert.ok(rendered.includes('💾 Save to AI Plans library'));
    assert.ok(rendered.includes("saveAIPlanToLibrary('meal', aiPlan, this)"));

    saveBtn.onclick();
    const savedId = vm.runInContext('savedAIPlans[0].id', ctx);
    assert.ok(Number.isFinite(savedId));

    // Switch away to dashboard + nutrition log tab + hv plan, then call loadSavedAIPlan(savedId)
    ctx.showPage('dashboard');
    ctx.switchNutritionTab('log');
    ctx.switchPlan('hv');
    assert.equal(vm.runInContext('activePageId', ctx), 'dashboard');
    assert.equal(vm.runInContext('activeNutritionTab', ctx), 'log');
    assert.equal(vm.runInContext('activePlan', ctx), 'hv');

    ctx.loadSavedAIPlan(savedId);
    assert.equal(vm.runInContext('activePageId', ctx), 'nutrition', 'loadSavedAIPlan must open nutrition page');
    assert.equal(vm.runInContext('activeNutritionTab', ctx), 'recipes', 'loadSavedAIPlan must switch to recipes sub-tab');
    assert.equal(getEl('nut-tab-recipes').hidden, false, '#nut-tab-recipes must be visible');
    assert.equal(vm.runInContext('activePlan', ctx), 'ai', 'loadSavedAIPlan must activate ai plan view');
  });

  it('documents FITDASH_PLAN daily meal-plan schema in buildSystemPrompt, guards openAIPlanChat when key is missing, and handles normalization & full-reply fallback edge cases', () => {
    const { ctx, getEl, makeBtnHost } = setupMealPlanSandbox();

    // 1. buildSystemPrompt documents FITDASH_PLAN daily meal-plan schema & warns against FITDASH_FOOD
    const sysPrompt = ctx.buildSystemPrompt();
    assert.ok(sysPrompt.includes('For a daily meal plan (breakfast, lunch, dinner, snacks), output |||FITDASH_PLAN|||'), 'System prompt must document daily meal plan schema');
    assert.ok(sysPrompt.includes('Never put meal plans inside FITDASH_FOOD.'), 'System prompt must warn against putting meal plans in FITDASH_FOOD');
    assert.ok(sysPrompt.includes('already-eaten food entries'), 'System prompt must clarify FITDASH_FOOD is only for already-eaten food entries');

    // 2. normalizeAIMealPlan edge cases
    assert.equal(ctx.normalizeAIMealPlan(null), null);
    assert.equal(ctx.normalizeAIMealPlan([]), null);
    assert.equal(ctx.normalizeAIMealPlan({ kind: 'recipe', name: 'Bowl', kcal: 400 }), null);
    assert.equal(ctx.normalizeAIMealPlan({ kind: 'workout', name: 'Push', blocks: [] }), null);
    assert.equal(ctx.normalizeAIMealPlan({ meals: { breakfast: [], lunch: [], dinner: [], snacks: [] } }), null);

    const flatNorm = JSON.parse(JSON.stringify(ctx.normalizeAIMealPlan({
      Breakfast: { name: 'Egg Bhuna', calories: 420, protein: 24, carbs: 10, fat: 28 },
      Lunch: 'Rui Fish Curry & Rice (680 cal, 42P)',
      Dinner: [{ name: 'Chicken Salad', cal: 500 }],
      Snack: 'Apple & Almonds (200 kcal)',
    })));
    assert.equal(flatNorm.dailyCal, 1800);
    assert.equal(flatNorm.meals.breakfast[0].kcal, 420);
    assert.equal(flatNorm.meals.lunch[0].kcal, 680);
    assert.equal(flatNorm.meals.dinner[0].kcal, 500);
    assert.equal(flatNorm.meals.snacks[0].kcal, 200);

    // 3. Full-reply plain-text meal plan fallback requires >= 2 slots with explicit kcal/cal
    const casualHost = makeBtnHost('casual');
    ctx.attachAIActions(casualHost, 'Breakfast: prioritize protein.\nLunch: add leafy greens.');
    assert.equal(casualHost.children.length, 0, 'Casual text without kcal values must not attach meal plan buttons');

    const plainMealHost = makeBtnHost('plain-plan');
    ctx.attachAIActions(plainMealHost, [
      '- **Breakfast:** Oats & Whey (450 kcal, 35P)',
      '- **Lunch:** Chicken & Rice (700 cal, 50P)',
      '- **Dinner:** Grilled Fish (550 kcal, 44P)',
    ].join('\n'));
    assert.ok(plainMealHost.querySelector('[data-ai-action="meal-plan"]'));
    assert.ok(plainMealHost.querySelector('[data-ai-action="meal-library"]'));

    // 4. openAIPlanChat guards missing key and appends structured FITDASH_PLAN prompt when ready
    vm.runInContext("aiConfig = { provider: 'groq', model: 'llama-3.1-8b-instant', apiKeys: {} };", ctx);
    ctx.openAIPlanChat();
    assert.equal(getEl('ai-chat-panel').classList.contains('open'), false, 'openAIPlanChat must not open chat when key is missing');
    assert.ok(getEl('plan-ai-content').innerHTML.includes('openAISettings()'), 'Missing-key notice must include openAISettings() CTA');

    vm.runInContext("aiConfig = { provider: 'groq', model: 'llama-3.1-8b-instant', apiKeys: { groq: 'gsk_valid_key' } };", ctx);
    ctx.openAIPlanChat();
    assert.ok(getEl('chat-input').value.includes('|||FITDASH_PLAN|||'), 'openAIPlanChat prompt must instruct FITDASH_PLAN JSON block');
    assert.ok(getEl('chat-input').value.includes('|||END_PLAN|||'), 'openAIPlanChat prompt must include END_PLAN delimiter');
  });

  it('enriches compact meal offline with P/C/F pills, ingredients, 15-micronutrient grid, oil swap, and logs full macros + 15 micros via logAIMealPlanItem', () => {
    const { ctx, getEl, makeBtnHost } = setupMealPlanSandbox();

    // Verify compact parenthetical + "+" ingredient extraction without double-counting dish titles
    const curryIngs = JSON.parse(JSON.stringify(ctx._extractInlineIngredientsFromMeal({
      name: 'Chicken Curry (180g chicken, 2 tsp oil) + 270g cooked rice + 100g lal shak',
    })));
    assert.deepEqual(
      curryIngs.map(i => i.name.toLowerCase()),
      ['chicken', 'oil', 'cooked rice', 'lal shak'],
      'Should extract parenthetical ingredients + split "+" segments without double-counting Chicken Curry'
    );
    assert.equal(curryIngs[0].grams, 180);
    assert.equal(curryIngs[2].grams, 270);
    assert.equal(curryIngs[3].grams, 100);

    // Compact Dim Vaja meal with kcal + protein only
    const compactPlan = {
      dailyCal: 540,
      meals: {
        breakfast: [{ name: 'Dim Vaja (3 eggs, 30g onion, 2 tsp oil) + 2 Rotis', emoji: '🍳', kcal: 540, desc: '25P' }],
        lunch: [],
        dinner: [],
        snacks: [],
      },
    };
    ctx.applyAIPlan(compactPlan);

    const enriched = JSON.parse(JSON.stringify(ctx.enrichAIMealDetails(vm.runInContext('aiPlan.meals.breakfast[0]', ctx))));
    assert.equal(enriched.kcal, 540, 'Must preserve explicit kcal');
    assert.equal(enriched.protein, 25, 'Must preserve explicit protein parsed from 25P');
    assert.ok(enriched.carbs > 0, `Expected offline-estimated carbs > 0, got ${enriched.carbs}`);
    assert.ok(enriched.fat > 0, `Expected offline-estimated fat > 0, got ${enriched.fat}`);
    assert.equal(enriched.macrosEstimated, true, 'Missing C/F filled offline must flag macrosEstimated');
    assert.equal(enriched.ingredients.length, 4, 'Expected 4 extracted ingredients (eggs, onion, oil, Rotis)');
    assert.ok(enriched.micros && enriched.micros.iron_mg > 0 && enriched.micros.vitamin_b12_mcg > 0, 'Expected non-zero 15 micros from offline eval');
    assert.ok(enriched.swaps.some(s => /oil|spray/i.test(s)), `Expected oil swap suggestion, got: ${JSON.stringify(enriched.swaps)}`);

    // Rendered card includes macro pills, Est. offline badge, ingredients list, 15-micro grid, swaps, and actions
    const html = getEl('plan-ai-content').innerHTML;
    assert.ok(html.includes('id="mc-ai-breakfast-0"'));
    assert.ok(html.includes('cal-macro-pill p'));
    assert.ok(html.includes('cal-macro-pill c'));
    assert.ok(html.includes('cal-macro-pill f'));
    assert.ok(html.includes('Est. offline'));
    assert.ok(html.includes('class="hv-ingredients"'));
    assert.ok(html.includes('🧪 Micronutrients (15)'));
    assert.ok(html.includes('class="ndb-micro-grid"'));
    assert.ok(html.includes('Vitamin B12'));
    assert.ok(html.includes('Possible Swaps'));
    assert.ok(html.includes('Olive Oil (Light Spray)'));
    assert.ok(html.includes("logAIMealPlanItem('breakfast', 0, this)"));
    assert.ok(html.includes("enrichAIMealWithAI('breakfast', 0, this)"));
    assert.ok(html.includes("swapAIMealWithAI('breakfast', 0, this)"));

    // logAIMealPlanItem logs full macros + 15 micros to calorieLog
    const today = ctx.getLocalDateStr();
    vm.runInContext(`calorieLog = { '${today}': [] };`, ctx);
    const logBtn = makeBtnHost('log-btn');
    ctx.logAIMealPlanItem('breakfast', 0, logBtn);
    assert.equal(logBtn.textContent, '✓ Logged');
    assert.equal(logBtn.disabled, true);

    const loggedList = JSON.parse(vm.runInContext(`JSON.stringify(calorieLog['${today}'])`, ctx));
    assert.equal(loggedList.length, 1);
    assert.equal(loggedList[0].source, 'ai-plan');
    assert.equal(loggedList[0].calories, 540);
    assert.equal(loggedList[0].protein, 25);
    assert.ok(loggedList[0].carbs > 0 && loggedList[0].fat > 0);
    assert.ok(loggedList[0].micros && loggedList[0].micros.iron_mg > 0 && loggedList[0].micros.vitamin_b12_mcg > 0);
  });

  it('enrichAIMealWithAI and swapAIMealWithAI persist updates, keep card open, ignore stale responses, and guard missing key / errors without mutating aiPlan', async () => {
    const { ctx, getEl, makeBtnHost } = setupMealPlanSandbox();

    const basePlan = {
      dailyCal: 1240,
      meals: {
        breakfast: [{ name: 'Dim Vaja (3 eggs, 30g onion, 2 tsp oil) + 2 Rotis', emoji: '🍳', kcal: 540, desc: '25P' }],
        lunch: [{ name: 'Chicken Curry + Rice', emoji: '🍛', kcal: 700, protein: 48, carbs: 80, fat: 18 }],
        dinner: [],
        snacks: [],
      },
    };
    ctx.applyAIPlan(basePlan);
    const snapshotBefore = vm.runInContext('JSON.stringify(aiPlan)', ctx);

    // 1. Missing API key: shows friendly notice with openAISettings(), never calls callAI, never mutates aiPlan
    let aiCalls = 0;
    ctx.callAI = async () => { aiCalls++; return '{}'; };
    vm.runInContext("aiConfig = { provider: 'groq', model: 'llama-3.1-8b-instant', apiKeys: {} };", ctx);

    const resNoKey1 = await ctx.enrichAIMealWithAI('breakfast', 0, makeBtnHost('b1'));
    const resNoKey2 = await ctx.swapAIMealWithAI('breakfast', 0, makeBtnHost('b2'));
    assert.equal(resNoKey1, null);
    assert.equal(resNoKey2, null);
    assert.equal(aiCalls, 0);
    assert.equal(vm.runInContext('JSON.stringify(aiPlan)', ctx), snapshotBefore);
    assert.ok(getEl('ai-meal-status-breakfast-0').innerHTML.includes('openAISettings()'));

    // 2. AI error: leaves aiPlan untouched and reports friendly error
    vm.runInContext("aiConfig = { provider: 'groq', model: 'llama-3.1-8b-instant', apiKeys: { groq: 'gsk_valid_key' } };", ctx);
    ctx.callAI = async () => { aiCalls++; throw new Error('Simulated rate limit'); };
    const resErr1 = await ctx.enrichAIMealWithAI('breakfast', 0, makeBtnHost('b3'));
    const resErr2 = await ctx.swapAIMealWithAI('breakfast', 0, makeBtnHost('b4'));
    assert.equal(resErr1, null);
    assert.equal(resErr2, null);
    assert.equal(vm.runInContext('JSON.stringify(aiPlan)', ctx), snapshotBefore);
    assert.match(getEl('ai-meal-status-breakfast-0').textContent, /failed|Could not update/i);

    // 3. enrichAIMealWithAI succeeds: updates aiPlan, persists fitdash_ai_plan, renders steps/micros/swaps, re-opens card
    ctx.callAI = async () => JSON.stringify({
      kcal: 530,
      protein: 27,
      carbs: 46,
      fat: 24,
      desc: 'High-protein Bangladeshi egg scramble with whole-wheat rotis',
      ingredients: [
        { name: 'Whole Eggs', measure: '3 large', grams: 150 },
        { name: 'Onion', measure: '30g', grams: 30 },
        { name: 'Soybean Oil', measure: '2 tsp', grams: 9 },
        { name: 'Atta Ruti', measure: '2 pieces', grams: 100 },
      ],
      steps: ['Whisk eggs with chopped onion and chili.', 'Cook on non-stick pan with minimal oil for 3 minutes.', 'Serve hot with 2 warm atta rutis.'],
      volumeSwap: 'Use 1 tsp oil spray and add 80g tomato + spinach for extra satiety.',
      micros: {
        fiber_g: 6.4, sodium_mg: 380, potassium_mg: 420, calcium_mg: 115, iron_mg: 3.9,
        magnesium_mg: 62, zinc_mg: 2.6, phosphorus_mg: 390, folate_mcg: 98, vitamin_a_mcg: 260,
        vitamin_c_mg: 5.5, vitamin_d_mcg: 3.3, vitamin_e_mg: 2.8, vitamin_k_mcg: 19, vitamin_b12_mcg: 1.7,
      },
    });
    const enrichedMeal = await ctx.enrichAIMealWithAI('breakfast', 0, makeBtnHost('b5'));
    assert.ok(enrichedMeal);
    assert.equal(vm.runInContext('aiPlan.meals.breakfast[0].kcal', ctx), 530);
    assert.equal(vm.runInContext('aiPlan.meals.breakfast[0].protein', ctx), 27);
    assert.equal(vm.runInContext('aiPlan.meals.breakfast[0].steps.length', ctx), 3);
    assert.equal(vm.runInContext('aiPlan.dailyCal', ctx), 1230);
    assert.equal(JSON.parse(ctx.localStorage.getItem('fitdash_ai_plan')).meals.breakfast[0].steps.length, 3);
    assert.equal(getEl('mc-ai-breakfast-0').classList.contains('open'), true, 'Card must stay open after enrichAIMealWithAI');
    const htmlAfterEnrich = getEl('plan-ai-content').innerHTML;
    assert.ok(htmlAfterEnrich.includes('Whisk eggs with chopped onion and chili.'));
    assert.ok(htmlAfterEnrich.includes('Use 1 tsp oil spray'));
    assert.ok(htmlAfterEnrich.includes('6.4g'));

    // 4. swapAIMealWithAI succeeds: replaces meal, recalculates dailyCal, persists, keeps card open
    ctx.callAI = async () => JSON.stringify({
      name: 'Greek Yogurt & Berry Protein Oats',
      emoji: '🥣',
      kcal: 490,
      protein: 38,
      carbs: 58,
      fat: 10,
      desc: 'Creamy high-volume protein oats',
      ingredients: [
        { name: 'Rolled Oats', measure: '60g', grams: 60 },
        { name: 'Greek Yogurt', measure: '200g', grams: 200 },
        { name: 'Blueberries', measure: '80g', grams: 80 },
      ],
      steps: ['Cook oats in water for 4 minutes.', 'Fold in Greek yogurt and top with berries.'],
      volumeSwap: 'Add grated zucchini while simmering oats for 2x bowl volume.',
      micros: {
        fiber_g: 8.2, sodium_mg: 110, potassium_mg: 510, calcium_mg: 240, iron_mg: 3.1,
        magnesium_mg: 95, zinc_mg: 2.9, phosphorus_mg: 410, folate_mcg: 52, vitamin_a_mcg: 45,
        vitamin_c_mg: 12, vitamin_d_mcg: 0.4, vitamin_e_mg: 1.1, vitamin_k_mcg: 16, vitamin_b12_mcg: 1.2,
      },
    });
    const swappedMeal = await ctx.swapAIMealWithAI('breakfast', 0, makeBtnHost('b6'));
    assert.ok(swappedMeal);
    assert.equal(vm.runInContext('aiPlan.meals.breakfast[0].name', ctx), 'Greek Yogurt & Berry Protein Oats');
    assert.equal(vm.runInContext('aiPlan.dailyCal', ctx), 1190, 'dailyCal should recalculate (490 + 700)');
    assert.equal(JSON.parse(ctx.localStorage.getItem('fitdash_ai_plan')).meals.breakfast[0].name, 'Greek Yogurt & Berry Protein Oats');
    assert.equal(getEl('mc-ai-breakfast-0').classList.contains('open'), true, 'Card must stay open after swapAIMealWithAI');
    assert.ok(getEl('plan-ai-content').innerHTML.includes('Greek Yogurt &amp; Berry Protein Oats'));

    // 5. Stale request guard: if aiPlan is replaced mid-request, stale completion is ignored
    let resolveDeferred;
    ctx.callAI = () => new Promise(res => { resolveDeferred = res; });
    const pendingSwap = ctx.swapAIMealWithAI('breakfast', 0, makeBtnHost('b7'));
    ctx.applyAIPlan({
      dailyCal: 1600,
      meals: { breakfast: [{ name: 'Brand New Plan Meal', kcal: 400 }], lunch: [{ name: 'Dal Bowl', kcal: 600 }], dinner: [{ name: 'Fish', kcal: 600 }], snacks: [] },
    });
    resolveDeferred(JSON.stringify({ name: 'Stale Swapped Meal', kcal: 500 }));
    const staleResult = await pendingSwap;
    assert.equal(staleResult, null, 'Stale AI response must be ignored after aiPlan replacement');
    assert.equal(vm.runInContext('aiPlan.meals.breakfast[0].name', ctx), 'Brand New Plan Meal');
  });

  it('renders Snacks as full expandable .meal-card entries, includes rich schema fields in prompts, and styles .ai-meal-* + #nut-summary-bar wallpaper contrast', () => {
    const { ctx, getEl } = setupMealPlanSandbox();

    // 1. Prompts include protein, carbs, fat, ingredients, steps, and volumeSwap
    const sysPrompt = ctx.buildSystemPrompt();
    for (const token of ['"protein"', '"carbs"', '"fat"', '"ingredients"', '"steps"', '"volumeSwap"']) {
      assert.ok(sysPrompt.includes(token), `buildSystemPrompt must include ${token} in FITDASH_PLAN schema`);
    }
    vm.runInContext("aiConfig = { provider: 'groq', model: 'llama-3.1-8b-instant', apiKeys: { groq: 'gsk_valid_key' } };", ctx);
    ctx.openAIPlanChat();
    const chatPrompt = getEl('chat-input').value;
    for (const token of ['"protein"', '"carbs"', '"fat"', '"ingredients"', '"steps"', '"volumeSwap"']) {
      assert.ok(chatPrompt.includes(token), `openAIPlanChat prompt must include ${token} in FITDASH_PLAN schema`);
    }

    // 2. Snacks render as full expandable .meal-card entries (not compact .snack-item tiles)
    ctx.applyAIPlan({
      dailyCal: 850,
      meals: {
        breakfast: [{ name: 'Oats Bowl', kcal: 450, protein: 30, carbs: 55, fat: 10 }],
        lunch: [],
        dinner: [],
        snacks: [{
          name: 'Roasted Chola & Boiled Egg (2 eggs, 50g chickpeas)',
          emoji: '🍎',
          kcal: 400,
          protein: 24,
          carbs: 38,
          fat: 14,
          steps: ['Boil 2 eggs for 9 minutes.', 'Serve with lightly spiced roasted chola.'],
          volumeSwap: 'Add 100g diced cucumber & tomato to double snack volume.',
        }],
      },
    });
    const html = getEl('plan-ai-content').innerHTML;
    assert.ok(html.includes('id="mc-ai-snacks-0"'), 'Snacks must render with expandable mc-ai-snacks-0 .meal-card');
    assert.equal(html.includes('class="snack-item"'), false, 'Snacks must no longer render as legacy compact .snack-item tiles');
    assert.ok(html.includes("toggleMeal('mc-ai-snacks-0')"));
    assert.ok(html.includes("logAIMealPlanItem('snacks', 0, this)"));
    assert.ok(html.includes("enrichAIMealWithAI('snacks', 0, this)"));
    assert.ok(html.includes("swapAIMealWithAI('snacks', 0, this)"));
    assert.ok(html.includes('Boil 2 eggs for 9 minutes.'));
    assert.ok(html.includes('Add 100g diced cucumber &amp; tomato'));

    // 3. CSS includes AI meal card classes, mobile 44px tap targets, #nut-summary-bar wallpaper contrast, and zero backdrop-filter
    const css = readFileSync(join(ROOT, 'css/style.css'), 'utf8');
    for (const cls of ['.ai-meal-sub', '.ai-meal-est-badge', '.ai-meal-micros', '.ai-meal-swaps', '.ai-meal-actions', '.ai-meal-status']) {
      assert.ok(css.includes(cls), `css/style.css must define ${cls}`);
    }
    assert.match(css, /\[data-wallpaper="on"\]\s*#nut-summary-bar[\s\S]*background:\s*var\(--card\)/);
    assert.match(css, /\[data-wallpaper="on"\]\s*#nut-summary-bar\s*\.nut-summary-text[\s\S]*color:\s*var\(--text\)/);
    assert.equal(/backdrop-filter/i.test(css), false);
  });
});

describe('Settings 4-Tab Layout, Deep-Link Routing & App Personalization', () => {
  function setupSettingsSandbox(preSeedStorage = {}) {
    const els = new Map();
    const focusedIds = [];
    const scrolledIds = [];
    const makeRichEl = (id = '') => {
      const el = makeElementStub(id);
      const classes = new Set();
      const attrs = new Map();
      el.checked = false;
      el.classList = {
        add(...cs) { cs.forEach(c => classes.add(c)); },
        remove(...cs) { cs.forEach(c => classes.delete(c)); },
        toggle(c, force) {
          if (force === undefined) {
            if (classes.has(c)) { classes.delete(c); return false; }
            classes.add(c); return true;
          }
          if (force) classes.add(c); else classes.delete(c);
          return !!force;
        },
        contains(c) { return classes.has(c); },
      };
      el.setAttribute = (k, v) => { attrs.set(String(k), String(v)); };
      el.getAttribute = (k) => (attrs.has(String(k)) ? attrs.get(String(k)) : null);
      el.focus = () => { focusedIds.push(id); };
      el.scrollIntoView = () => { scrolledIds.push(id); };
      el.closest = () => null;
      el.querySelector = () => null;
      el.querySelectorAll = () => [];
      return el;
    };

    const getEl = (id) => {
      if (!els.has(id)) {
        const el = makeRichEl(id);
        if (id === 's-api-key-ollama') el.disabled = true;
        els.set(id, el);
      }
      return els.get(id);
    };

    const ctx = createFitDashSandbox({
      setTimeout: () => 1,
      clearTimeout() {},
      setInterval: () => 1,
      clearInterval() {},
      history: { state: null, pushState() {}, replaceState() {}, back() {} },
      location: { protocol: 'https:', search: '', pathname: '/', hash: '' },
      URLSearchParams,
    });
    for (const [k, v] of Object.entries(preSeedStorage)) {
      ctx.localStorage.setItem(k, v);
    }
    ctx.document.getElementById = getEl;
    ctx.document.createElement = (tag) => makeRichEl(tag);
    ctx.document.querySelector = () => makeRichEl();
    ctx.document.querySelectorAll = () => [];
    ctx.window.document = ctx.document;
    ctx.window.scrollTo = () => {};

    loadScripts(ctx, [
      'js/data.js',
      'js/state.js',
      'js/progression.js',
      'js/routines.js',
      'js/workout.js',
      'js/ui.js',
      'js/reminders.js',
    ]);
    return { ctx, getEl, focusedIds, scrolledIds };
  }

  it('organizes #page-settings into 4 clean sub-tabs preserving all existing IDs, #s-personalize controls, #auth-modal jump, and zero backdrop-filter CSS', () => {
    const html = readFileSync(join(ROOT, 'index.html'), 'utf8');
    const css = readFileSync(join(ROOT, 'css/style.css'), 'utf8');

    // All DOM IDs in index.html remain strictly unique
    const allIds = [...html.matchAll(/\bid="([^"]+)"/g)].map(m => m[1]);
    const idCounts = new Map();
    for (const id of allIds) idCounts.set(id, (idCounts.get(id) || 0) + 1);
    const duplicates = [...idCounts.entries()].filter(([, count]) => count > 1).map(([id]) => id);
    assert.deepEqual(duplicates, [], `Duplicate DOM IDs found in index.html: ${duplicates.join(', ')}`);

    const settingsStart = html.indexOf('<div id="page-settings"');
    const chatStart = html.indexOf('<button id="ai-chat-bubble"');
    assert.ok(settingsStart > 0 && chatStart > settingsStart, 'Expected #page-settings before #ai-chat-bubble');
    const settingsSlice = html.slice(settingsStart, chatStart);

    // Tab bar & 4 tab buttons
    assert.ok(settingsSlice.includes('id="settings-subtabs"'), 'Missing #settings-subtabs');
    assert.match(settingsSlice, /id="settings-subtabs"[^>]*role="tablist"/);
    for (const key of ['profile', 'personalize', 'integrations', 'data']) {
      assert.ok(settingsSlice.includes(`id="settings-tab-btn-${key}"`), `Missing #settings-tab-btn-${key}`);
      assert.ok(settingsSlice.includes(`aria-controls="settings-tab-${key}"`), `Missing aria-controls for ${key}`);
      assert.ok(settingsSlice.includes(`onclick="switchSettingsTab('${key}')"`), `Missing onclick handler for ${key}`);
      assert.ok(settingsSlice.includes(`id="settings-tab-${key}"`), `Missing #settings-tab-${key} panel`);
    }

    // Panel visibility defaults: only profile is visible initially; other 3 have hidden
    assert.match(settingsSlice, /<div id="settings-tab-profile" class="settings-panel" role="tabpanel" aria-labelledby="settings-tab-btn-profile">/);
    for (const hiddenKey of ['personalize', 'integrations', 'data']) {
      assert.match(
        settingsSlice,
        new RegExp(`<div id="settings-tab-${hiddenKey}" class="settings-panel" role="tabpanel" aria-labelledby="settings-tab-btn-${hiddenKey}" hidden>`)
      );
    }

    // Verify section containment in each of the 4 panels
    const pProfile = settingsSlice.indexOf('id="settings-tab-profile"');
    const pPersonalize = settingsSlice.indexOf('id="settings-tab-personalize"');
    const pIntegrations = settingsSlice.indexOf('id="settings-tab-integrations"');
    const pData = settingsSlice.indexOf('id="settings-tab-data"');
    assert.ok(pProfile < pPersonalize && pPersonalize < pIntegrations && pIntegrations < pData);

    const profilePanel = settingsSlice.slice(pProfile, pPersonalize);
    const personalizePanel = settingsSlice.slice(pPersonalize, pIntegrations);
    const integrationsPanel = settingsSlice.slice(pIntegrations, pData);
    const dataPanel = settingsSlice.slice(pData);

    for (const id of [
      's-height', 's-weight', 's-age', 's-gender', 's-activity',
      'goal-type-group', 's-target-weight', 's-target-bf', 's-cuisine',
      's-cal-target', 's-protein-target', 's-carb-target', 's-fat-target', 's-water-target',
      's-schedule', 's-week-plan', 'schedule-settings-status',
      'equipment-options', 's-limitations', 's-weight-increment', 'progression-settings-status',
      's-cardio-focus', 'cardio-plan-preview',
    ]) {
      assert.ok(profilePanel.includes(`id="${id}"`), `Expected #${id} in settings-tab-profile`);
    }

    for (const id of [
      's-personalize', 'pref-cal-display', 'pref-default-nut-tab', 'pref-density',
      'pref-show-quick-picker', 'pref-show-more-tools', 'pref-show-satiety-tips',
      'pref-pinned-micros', 'pref-pinned-count', 'pref-reset-btn', 'personalize-status',
      'theme-toggle-btn', 'theme-preset-grid', 'theme-intensity-group', 'theme-photo-input',
      'theme-scrim-slider', 'theme-studio-status',
      'sound-toggle-btn', 'haptic-toggle-btn',
      's-reminders', 's-rem-enabled', 's-rem-workout-on', 's-rem-water-on',
      's-rem-meals-on', 's-rem-weighin-on', 's-rem-sleep-on', 'reminder-settings-status',
    ]) {
      assert.ok(personalizePanel.includes(`id="${id}"`), `Expected #${id} in settings-tab-personalize`);
    }
    assert.ok(
      personalizePanel.indexOf('id="s-personalize"') < personalizePanel.indexOf('id="theme-toggle-btn"') &&
      personalizePanel.indexOf('id="theme-toggle-btn"') < personalizePanel.indexOf('id="sound-toggle-btn"') &&
      personalizePanel.indexOf('id="sound-toggle-btn"') < personalizePanel.indexOf('id="s-reminders"'),
      'settings-tab-personalize must order #s-personalize -> Appearance -> Sound & Vibration -> #s-reminders'
    );

    for (const id of [
      's-ai', 's-ai-provider', 's-ai-model', 's-ai-model-custom',
      's-api-key-groq', 's-api-key-gemini', 's-api-key-openrouter', 's-api-key-ollama',
      's-api-store', 's-ai-share-health', 's-ai-web-search', 'test-ai-btn',
      's-account', 'cloud-account-status', 'cloud-signin-btn', 's-firebase-config', 'cloud-danger-zone',
      's-health', 'health-connect-status', 'health-connect-btn',
    ]) {
      assert.ok(integrationsPanel.includes(`id="${id}"`), `Expected #${id} in settings-tab-integrations`);
    }

    for (const id of ['import-file', 'planning-tools-status', 'saved-grocery-list']) {
      assert.ok(dataPanel.includes(`id="${id}"`), `Expected #${id} in settings-tab-data`);
    }

    // Auth modal account settings deep-link uses openSettingsTab
    assert.ok(
      html.includes(`onclick="closeAuthModal();openSettingsTab('integrations',{anchor:'s-account'})"`),
      'Auth modal Account settings button must call openSettingsTab("integrations", { anchor: "s-account" })'
    );

    // CSS rules, theme/wallpaper parity, mobile 2x2 grid, and zero backdrop-filter
    assert.equal(/backdrop-filter/i.test(css), false, 'css/style.css must contain zero backdrop-filter');
    for (const sel of [
      '.settings-subtabs', '.settings-panel[hidden]', '.pref-group', '.pref-row',
      '.pref-switch', '.pref-segmented', '.pref-seg-btn', '.pref-micro-chips',
      '.pref-chip', '[data-density="compact"]',
    ]) {
      assert.ok(css.includes(sel), `css/style.css must define ${sel}`);
    }
    assert.match(css, /\[data-theme="light"\]\s*\.settings-subtabs/);
    assert.match(css, /\[data-wallpaper="on"\]\s*\.settings-subtabs/);
    assert.match(css, /@media\s*\(max-width:\s*640px\)\s*\{[\s\S]*?\.settings-subtabs\s*\{[^}]*grid-template-columns:\s*repeat\(2,/);
  });

  it('routes switchSettingsTab, openSettingsTab, openSettingsSection, openAISettings, and openReminderSettings across all 4 tabs and anchors', () => {
    const { ctx, getEl, focusedIds, scrolledIds } = setupSettingsSandbox();

    // Verify all 4 tabs toggle active/ARIA/hidden state cleanly
    for (const tab of ['personalize', 'integrations', 'data', 'profile']) {
      const active = ctx.switchSettingsTab(tab);
      assert.equal(active, tab);
      assert.equal(vm.runInContext('activeSettingsTab', ctx), tab);
      for (const key of ['profile', 'personalize', 'integrations', 'data']) {
        const isActive = (key === tab);
        const btn = getEl('settings-tab-btn-' + key);
        const panel = getEl('settings-tab-' + key);
        assert.equal(panel.hidden, !isActive, `#settings-tab-${key}.hidden mismatch for tab=${tab}`);
        assert.equal(btn.classList.contains('active'), isActive);
        assert.equal(btn.getAttribute('aria-selected'), isActive ? 'true' : 'false');
        assert.equal(btn.getAttribute('tabindex'), isActive ? '0' : '-1');
      }
    }

    // Invalid tab falls back to 'profile'
    ctx.switchSettingsTab('data');
    assert.equal(ctx.switchSettingsTab('bogus-tab'), 'profile');
    assert.equal(getEl('settings-tab-profile').hidden, false);
    assert.equal(getEl('settings-tab-data').hidden, true);

    // openSettingsSection routes known anchors to their owning tab and scrolls smoothly
    const anchorRoutes = [
      ['s-ai', 'integrations'],
      ['s-account', 'integrations'],
      ['s-health', 'integrations'],
      ['s-reminders', 'personalize'],
      ['s-personalize', 'personalize'],
      ['s-schedule', 'profile'],
      ['s-week-plan', 'profile'],
    ];
    for (const [anchor, expectedTab] of anchorRoutes) {
      ctx.showPage('dashboard');
      scrolledIds.length = 0;
      const resultTab = ctx.openSettingsSection(anchor);
      assert.equal(resultTab, expectedTab, `openSettingsSection('${anchor}') must activate ${expectedTab}`);
      assert.equal(vm.runInContext('activePageId', ctx), 'settings');
      assert.equal(getEl('settings-tab-' + expectedTab).hidden, false);
      for (const key of ['profile', 'personalize', 'integrations', 'data']) {
        assert.equal(getEl('settings-tab-' + key).hidden, key !== expectedTab);
      }
      assert.ok(scrolledIds.includes(anchor), `openSettingsSection('${anchor}') must scroll #${anchor} into view`);
    }

    // Fallback via el.closest('.settings-panel') for unmapped anchors inside any panel
    const customAnchor = getEl('s-custom-data-anchor');
    customAnchor.closest = (sel) => (sel === '.settings-panel' ? { id: 'settings-tab-data' } : null);
    scrolledIds.length = 0;
    ctx.showPage('dashboard');
    assert.equal(ctx.openSettingsSection('s-custom-data-anchor'), 'data');
    assert.equal(getEl('settings-tab-data').hidden, false);
    assert.ok(scrolledIds.includes('s-custom-data-anchor'));

    // openSettingsTab directly opens owning tab and scrolls anchor
    scrolledIds.length = 0;
    ctx.showPage('dashboard');
    assert.equal(ctx.openSettingsTab('integrations', { anchor: 's-account' }), 'integrations');
    assert.equal(vm.runInContext('activePageId', ctx), 'settings');
    assert.equal(getEl('settings-tab-integrations').hidden, false);
    assert.ok(scrolledIds.includes('s-account'));

    // openAISettings switches to integrations tab, scrolls #s-ai, and focuses API key (or provider for ollama)
    ctx.showPage('dashboard');
    ctx.switchSettingsTab('profile');
    scrolledIds.length = 0;
    focusedIds.length = 0;
    vm.runInContext("aiConfig = { provider: 'groq', model: 'llama-3.1-8b-instant', apiKeys: {} };", ctx);
    ctx.openAISettings();
    assert.equal(vm.runInContext('activePageId', ctx), 'settings');
    assert.equal(vm.runInContext('activeSettingsTab', ctx), 'integrations');
    assert.equal(getEl('settings-tab-integrations').hidden, false);
    assert.equal(getEl('settings-tab-profile').hidden, true);
    assert.ok(scrolledIds.includes('s-ai'));
    assert.ok(focusedIds.includes('s-api-key-groq'));

    focusedIds.length = 0;
    vm.runInContext("aiConfig = { provider: 'ollama', model: 'llama3.2', apiKeys: {} };", ctx);
    ctx.openAISettings();
    assert.ok(focusedIds.includes('s-ai-provider'));

    // openReminderSettings delegates to openSettingsSection for both reminders and schedule anchors
    ctx.showPage('dashboard');
    scrolledIds.length = 0;
    ctx.openReminderSettings();
    assert.equal(vm.runInContext('activePageId', ctx), 'settings');
    assert.equal(vm.runInContext('activeSettingsTab', ctx), 'personalize');
    assert.equal(getEl('settings-tab-personalize').hidden, false);
    assert.ok(scrolledIds.includes('s-reminders'));

    ctx.showPage('dashboard');
    scrolledIds.length = 0;
    ctx.openReminderSettings('s-week-plan');
    assert.equal(vm.runInContext('activeSettingsTab', ctx), 'profile');
    assert.equal(getEl('settings-tab-profile').hidden, false);
    assert.ok(scrolledIds.includes('s-week-plan'));
  });

  it('sanitizes, persists, toggles, resets, and applies fitdash_ui_prefs including density, 15 micro chips, and boot defaultNutritionTab', () => {
    const { ctx, getEl } = setupSettingsSandbox();

    // 1. Default prefs & boot dataset
    const defaults = JSON.parse(JSON.stringify(ctx.getUIPrefs()));
    assert.deepEqual(defaults, {
      calorieDisplay: 'remaining',
      defaultNutritionTab: 'log',
      density: 'comfortable',
      showQuickPicker: true,
      showMoreTools: true,
      showSatietyTips: true,
      pinnedMicros: ['fiber_g', 'sodium_mg', 'potassium_mg', 'iron_mg', 'vitamin_d_mcg'],
    });
    assert.equal(ctx.document.documentElement.dataset.density, 'comfortable');
    assert.equal(vm.runInContext('UI_PREF_MICRO_OPTIONS.length', ctx), 15);

    // 2. Corrupt storage sanitization (malformed JSON, invalid enums, wrong types, bogus micro keys)
    ctx.localStorage.setItem('fitdash_ui_prefs', '{corrupt json');
    assert.deepEqual(JSON.parse(JSON.stringify(ctx.getUIPrefs())), defaults);

    ctx.localStorage.setItem('fitdash_ui_prefs', JSON.stringify({
      calorieDisplay: 'hacked',
      defaultNutritionTab: 'unknown',
      density: 'ultra',
      showQuickPicker: 'yes',
      showMoreTools: 0,
      showSatietyTips: null,
      pinnedMicros: ['bogus_micro', 42],
    }));
    assert.deepEqual(JSON.parse(JSON.stringify(ctx.getUIPrefs())), defaults);

    ctx.localStorage.setItem('fitdash_ui_prefs', JSON.stringify({
      calorieDisplay: 'consumed',
      pinnedMicros: ['zinc_mg', 'bogus_key', 'zinc_mg', 'iron_mg'],
    }));
    const partial = JSON.parse(JSON.stringify(ctx.getUIPrefs()));
    assert.equal(partial.calorieDisplay, 'consumed');
    assert.deepEqual(partial.pinnedMicros, ['zinc_mg', 'iron_mg']);

    // 3. saveUIPrefs persists fitdash_ui_prefs, toggles dataset.density, and renders controls
    const saved = JSON.parse(JSON.stringify(ctx.saveUIPrefs({
      calorieDisplay: 'percent',
      defaultNutritionTab: 'recipes',
      density: 'compact',
      showQuickPicker: false,
      showMoreTools: false,
      showSatietyTips: false,
    })));
    assert.equal(saved.calorieDisplay, 'percent');
    assert.equal(saved.defaultNutritionTab, 'recipes');
    assert.equal(saved.density, 'compact');
    assert.equal(saved.showQuickPicker, false);
    assert.equal(saved.showMoreTools, false);
    assert.equal(saved.showSatietyTips, false);
    assert.equal(ctx.document.documentElement.dataset.density, 'compact');
    assert.equal(ctx.document.documentElement.dataset.prefQuickPicker, 'off');
    assert.equal(ctx.document.documentElement.dataset.prefMoreTools, 'off');
    assert.equal(ctx.document.documentElement.dataset.prefSatietyTips, 'off');
    assert.equal(JSON.parse(ctx.localStorage.getItem('fitdash_ui_prefs')).density, 'compact');
    assert.equal(getEl('pref-default-nut-tab').value, 'recipes');
    assert.equal(getEl('pref-show-quick-picker').checked, false);
    assert.equal(getEl('pref-show-more-tools').checked, false);
    assert.equal(getEl('pref-show-satiety-tips').checked, false);
    assert.ok(getEl('personalize-status').textContent.includes('saved'));

    // 4. togglePinnedMicro adds/removes valid keys, ignores invalid keys, and renders all 15 chips safely
    ctx.resetUIPrefs();
    const afterRemove = JSON.parse(JSON.stringify(ctx.togglePinnedMicro('iron_mg')));
    assert.equal(afterRemove.pinnedMicros.includes('iron_mg'), false);
    assert.equal(afterRemove.pinnedMicros.length, 4);
    assert.equal(getEl('pref-pinned-count').textContent, '4 / 15 pinned');

    const afterAdd = JSON.parse(JSON.stringify(ctx.togglePinnedMicro('calcium_mg')));
    assert.equal(afterAdd.pinnedMicros.includes('calcium_mg'), true);
    assert.equal(afterAdd.pinnedMicros.length, 5);
    assert.equal(getEl('pref-pinned-count').textContent, '5 / 15 pinned');

    const afterBogus = JSON.parse(JSON.stringify(ctx.togglePinnedMicro('not_real_micro')));
    assert.deepEqual(afterBogus.pinnedMicros, afterAdd.pinnedMicros);

    const chipsHtml = getEl('pref-pinned-micros').innerHTML;
    assert.equal((chipsHtml.match(/data-micro-key="/g) || []).length, 15, 'Must render all 15 micronutrient chips');
    assert.ok(chipsHtml.includes('onclick="togglePinnedMicro(this.dataset.microKey)"'));
    assert.ok(chipsHtml.includes('Vitamin B12'));

    // Explicitly unpinning every micro persists [] cleanly
    for (const k of [...afterAdd.pinnedMicros]) ctx.togglePinnedMicro(k);
    assert.deepEqual(JSON.parse(JSON.stringify(ctx.getUIPrefs().pinnedMicros)), []);
    assert.equal(getEl('pref-pinned-count').textContent, '0 / 15 pinned');

    // 5. resetUIPrefs restores defaults & density
    ctx.saveUIPrefs({ density: 'compact', calorieDisplay: 'consumed', defaultNutritionTab: 'builder' });
    assert.equal(ctx.document.documentElement.dataset.density, 'compact');
    const reset = JSON.parse(JSON.stringify(ctx.resetUIPrefs()));
    assert.deepEqual(reset, defaults);
    assert.equal(ctx.document.documentElement.dataset.density, 'comfortable');
    assert.equal(JSON.parse(ctx.localStorage.getItem('fitdash_ui_prefs')).density, 'comfortable');
    assert.equal(getEl('pref-pinned-count').textContent, '5 / 15 pinned');
    assert.ok(getEl('personalize-status').textContent.includes('Reset'));

    // 6. Boot initializes dataset.density and activeNutritionTab from persisted fitdash_ui_prefs
    const boot = setupSettingsSandbox({
      fitdash_ui_prefs: JSON.stringify({ defaultNutritionTab: 'builder', density: 'compact' }),
    });
    assert.equal(boot.ctx.document.documentElement.dataset.density, 'compact');
    assert.equal(vm.runInContext('activeNutritionTab', boot.ctx), 'builder');
  });
});

describe('Nutrition & Dashboard Live UI Preferences Integration', () => {
  function setupNutritionPrefsSandbox(preSeedStorage = {}) {
    const els = new Map();
    const makeRichEl = (id = '') => {
      const el = makeElementStub(id);
      const classes = new Set();
      const attrs = new Map();
      el.checked = false;
      el.classList = {
        add(...cs) { cs.forEach(c => classes.add(c)); },
        remove(...cs) { cs.forEach(c => classes.delete(c)); },
        toggle(c, force) {
          if (force === undefined) {
            if (classes.has(c)) { classes.delete(c); return false; }
            classes.add(c); return true;
          }
          if (force) classes.add(c); else classes.delete(c);
          return !!force;
        },
        contains(c) { return classes.has(c); },
      };
      el.setAttribute = (k, v) => { attrs.set(String(k), String(v)); };
      el.getAttribute = (k) => (attrs.has(String(k)) ? attrs.get(String(k)) : null);
      el.querySelector = () => null;
      el.querySelectorAll = () => [];
      return el;
    };

    const getEl = (id) => {
      if (!els.has(id)) els.set(id, makeRichEl(id));
      return els.get(id);
    };

    const ctx = createFitDashSandbox({
      setTimeout: () => 1,
      clearTimeout() {},
      setInterval: () => 1,
      clearInterval() {},
      isFavoriteFood() { return false; },
      history: { state: null, pushState() {}, replaceState() {}, back() {} },
      location: { protocol: 'https:', search: '', pathname: '/', hash: '' },
      URLSearchParams,
    });
    for (const [k, v] of Object.entries(preSeedStorage)) {
      ctx.localStorage.setItem(k, v);
    }
    ctx.document.getElementById = getEl;
    ctx.document.createElement = (tag) => makeRichEl(tag);
    ctx.document.querySelector = () => makeRichEl();
    ctx.document.querySelectorAll = () => [];
    ctx.window.document = ctx.document;
    ctx.window.scrollTo = () => {};

    loadScripts(ctx, [
      'js/data.js',
      'js/state.js',
      'js/progression.js',
      'js/routines.js',
      'js/workout.js',
      'js/ui.js',
      'js/nutrition-db.js',
      'js/nutrition.js',
    ]);
    return { ctx, getEl };
  }

  it('updates #nut-summary-text, #dash-nutrition-summary, and #cal-tracker-content across remaining/consumed/percent modes and refreshes live on saveUIPrefs()/resetUIPrefs()', () => {
    const { ctx, getEl } = setupNutritionPrefsSandbox();
    const today = ctx.getLocalDateStr();
    vm.runInContext(`
      userGoals = { calTarget: 2000, proteinTarget: 150, carbTarget: 200, fatTarget: 60 };
      calorieLog = { '${today}': [{ name: 'Chicken Bowl', calories: 1200, protein: 90, carbs: 110, fat: 30 }] };
      renderCalorieTracker();
    `, ctx);

    // 1. Default 'remaining' mode
    assert.equal(getEl('nut-summary-bar').dataset.calMode, 'remaining');
    assert.equal(getEl('nut-summary-bar').getAttribute('data-cal-mode'), 'remaining');
    assert.ok(getEl('nut-summary-text').innerHTML.includes('<strong>1200</strong> / 2000 kcal'));
    assert.ok(getEl('nut-summary-text').innerHTML.includes('800 left'));
    assert.ok(getEl('nut-summary-text').innerHTML.includes('P <strong>90</strong>/150g'));
    assert.ok(getEl('dash-nutrition-summary').innerHTML.includes('<strong class="dash-nut-eaten">1200</strong>'));
    assert.ok(getEl('dash-nutrition-summary').innerHTML.includes('800 kcal left'));
    assert.ok(getEl('cal-tracker-content').innerHTML.includes('data-cal-mode="remaining"'));
    assert.ok(getEl('cal-tracker-content').innerHTML.includes('800 kcal left'));
    assert.ok(getEl('cal-tracker-content').innerHTML.includes('60%'));

    // 2. Live switch to 'consumed' via saveUIPrefs() (without calling renderCalorieTracker manually)
    ctx.saveUIPrefs({ calorieDisplay: 'consumed' });
    assert.equal(getEl('nut-summary-bar').dataset.calMode, 'consumed');
    assert.equal(getEl('nut-summary-bar').getAttribute('data-cal-mode'), 'consumed');
    assert.ok(getEl('nut-summary-text').innerHTML.includes('<strong>1200</strong> / 2000 kcal eaten'));
    assert.ok(getEl('nut-summary-text').innerHTML.includes('60%'));
    assert.ok(getEl('nut-summary-text').innerHTML.includes('P <strong>90</strong>/150g'));
    assert.ok(getEl('dash-nutrition-summary').innerHTML.includes('<strong class="dash-nut-eaten">1200</strong>'));
    assert.ok(getEl('dash-nutrition-summary').innerHTML.includes('/ 2000 kcal'));
    assert.ok(getEl('dash-nutrition-summary').innerHTML.includes('60% of goal'));
    assert.ok(getEl('cal-tracker-content').innerHTML.includes('data-cal-mode="consumed"'));
    assert.ok(getEl('cal-tracker-content').innerHTML.includes('/ 2000 kcal eaten'));
    assert.ok(getEl('cal-tracker-content').innerHTML.includes('60% of goal'));

    // 3. Live switch to 'percent' via saveUIPrefs()
    ctx.saveUIPrefs({ calorieDisplay: 'percent' });
    assert.equal(getEl('nut-summary-bar').dataset.calMode, 'percent');
    assert.equal(getEl('nut-summary-bar').getAttribute('data-cal-mode'), 'percent');
    assert.ok(getEl('nut-summary-text').innerHTML.includes('<span class="nut-summary-pct"><strong>60%</strong> of 2000 kcal</span>'));
    assert.ok(getEl('nut-summary-text').innerHTML.includes('1200 kcal'));
    assert.ok(getEl('nut-summary-text').innerHTML.includes('P <strong>90</strong>/150g'));
    assert.ok(getEl('dash-nutrition-summary').innerHTML.includes('<strong class="dash-nut-eaten">60%</strong>'));
    assert.ok(getEl('dash-nutrition-summary').innerHTML.includes('1200 / 2000 kcal'));
    assert.ok(getEl('cal-tracker-content').innerHTML.includes('data-cal-mode="percent"'));
    assert.ok(getEl('cal-tracker-content').innerHTML.includes('<strong>60%</strong>'));
    assert.ok(getEl('cal-tracker-content').innerHTML.includes('1200</strong> / 2000 kcal'));

    // 4. Over-target rendering in percent mode + live resetUIPrefs() back to remaining
    vm.runInContext(`
      calorieLog['${today}'].push({ name: 'Dinner', calories: 1000, protein: 50, carbs: 90, fat: 35 });
      renderCalorieTracker();
    `, ctx);
    assert.ok(getEl('nut-summary-text').innerHTML.includes('nut-summary-pct is-over'));
    assert.ok(getEl('nut-summary-text').innerHTML.includes('<strong>110%</strong> of 2000 kcal'));
    assert.ok(getEl('dash-nutrition-summary').innerHTML.includes('dash-nut-remaining is-over'));
    assert.ok(getEl('dash-nutrition-summary').innerHTML.includes('2200 / 2000 kcal'));

    ctx.resetUIPrefs();
    assert.equal(getEl('nut-summary-bar').dataset.calMode, 'remaining');
    assert.ok(getEl('nut-summary-text').innerHTML.includes('200 over'));
    assert.ok(getEl('dash-nutrition-summary').innerHTML.includes('200 kcal over'));
    assert.ok(getEl('cal-tracker-content').innerHTML.includes('data-cal-mode="remaining"'));
    assert.ok(getEl('cal-tracker-content').innerHTML.includes('200 kcal over'));
  });

  it('filters pinned micronutrients in renderMicronutrientValues() and renderCalorieTracker() including 0-pinned, 15-pinned, and 1-arg backward compatibility', () => {
    const { ctx, getEl } = setupNutritionPrefsSandbox();
    const today = ctx.getLocalDateStr();
    const sampleMicros = {
      fiber_g: 22, sodium_mg: 1800, potassium_mg: 3000, calcium_mg: 850, iron_mg: 9,
      magnesium_mg: 320, zinc_mg: 10, phosphorus_mg: 650, folate_mcg: 360, vitamin_a_mcg: 800,
      vitamin_c_mg: 85, vitamin_d_mcg: 12, vitamin_e_mg: 14, vitamin_k_mcg: 110, vitamin_b12_mcg: 2.5,
    };

    // 1. 1-arg renderMicronutrientValues(vals) still returns all 15 unchanged
    const all15Html = ctx.renderMicronutrientValues(sampleMicros);
    assert.equal((all15Html.match(/% of daily reference/g) || []).length, 15);
    assert.ok(all15Html.includes('Fiber') && all15Html.includes('Vitamin B12'));

    // 2. 2-arg renderMicronutrientValues(vals, keysFilter) respects order and ignores invalid/duplicate keys
    const subsetHtml = ctx.renderMicronutrientValues(sampleMicros, ['vitamin_b12_mcg', 'fiber_g', 'bogus_micro', 'fiber_g']);
    assert.equal((subsetHtml.match(/% of daily reference/g) || []).length, 2);
    assert.ok(subsetHtml.indexOf('Vitamin B12') >= 0 && subsetHtml.indexOf('Fiber') > subsetHtml.indexOf('Vitamin B12'));

    // 3. Default 5 pinned micros in #micronutrient-values, remaining 10 inside #nut-micro-all-collapse
    vm.runInContext(`
      calorieLog['${today}'] = [{ name: 'Balanced Meal', calories: 600, protein: 45, carbs: 60, fat: 18 }];
      micronutrientLog['${today}'] = ${JSON.stringify(sampleMicros)};
      renderCalorieTracker();
    `, ctx);
    let trackerHtml = getEl('cal-tracker-content').innerHTML;
    assert.ok(trackerHtml.includes('id="nut-pin-micros-btn"'));
    assert.ok(trackerHtml.includes("openSettingsTab('personalize',{anchor:'s-personalize'})"));
    assert.ok(trackerHtml.includes('id="micronutrient-btn"'));

    const microStart = trackerHtml.indexOf('id="micronutrient-values"');
    const collapseStart = trackerHtml.indexOf('id="nut-micro-all-collapse"');
    assert.ok(microStart > 0 && collapseStart > microStart);
    const pinnedSlice = trackerHtml.slice(microStart, collapseStart);
    const collapseSlice = trackerHtml.slice(collapseStart);

    assert.equal((pinnedSlice.match(/% of daily reference/g) || []).length, 5);
    for (const label of ['Fiber', 'Sodium', 'Potassium', 'Iron', 'Vitamin D']) {
      assert.ok(pinnedSlice.includes(label), `Expected pinned micro ${label} in #micronutrient-values`);
    }
    assert.equal(pinnedSlice.includes('Calcium'), false);
    assert.equal(pinnedSlice.includes('Vitamin B12'), false);
    assert.ok(collapseSlice.includes('View all 15 micronutrients (+10 more)'));
    assert.ok(collapseSlice.includes('class="nut-micro-extra-grid"'));
    assert.equal((collapseSlice.match(/% of daily reference/g) || []).length, 10);
    assert.ok(collapseSlice.includes('Calcium') && collapseSlice.includes('Vitamin B12'));

    // 4. Live togglePinnedMicro updates pinned vs collapsible counts immediately
    ctx.togglePinnedMicro('calcium_mg');
    trackerHtml = getEl('cal-tracker-content').innerHTML;
    const pinnedSliceAfter = trackerHtml.slice(
      trackerHtml.indexOf('id="micronutrient-values"'),
      trackerHtml.indexOf('id="nut-micro-all-collapse"')
    );
    assert.equal((pinnedSliceAfter.match(/% of daily reference/g) || []).length, 6);
    assert.ok(pinnedSliceAfter.includes('Calcium'));
    assert.ok(trackerHtml.includes('View all 15 micronutrients (+9 more)'));

    // 5. 0-pinned edge case: subtle note + all 15 in #nut-micro-all-collapse
    ctx.saveUIPrefs({ pinnedMicros: [] });
    trackerHtml = getEl('cal-tracker-content').innerHTML;
    const zeroStart = trackerHtml.indexOf('id="micronutrient-values"');
    const zeroCollapseStart = trackerHtml.indexOf('id="nut-micro-all-collapse"');
    assert.ok(zeroStart > 0 && zeroCollapseStart > zeroStart);
    const zeroPinnedSlice = trackerHtml.slice(zeroStart, zeroCollapseStart);
    const zeroCollapseSlice = trackerHtml.slice(zeroCollapseStart);
    assert.ok(zeroPinnedSlice.includes('No micronutrients pinned — tap ⚙️ Pin or expand all 15 below.'));
    assert.equal((zeroPinnedSlice.match(/% of daily reference/g) || []).length, 0);
    assert.equal((zeroCollapseSlice.match(/% of daily reference/g) || []).length, 15);

    // 6. All 15 pinned edge case: all 15 in #micronutrient-values, no redundant #nut-micro-all-collapse
    const all15Keys = Object.keys(sampleMicros);
    ctx.saveUIPrefs({ pinnedMicros: all15Keys });
    trackerHtml = getEl('cal-tracker-content').innerHTML;
    assert.equal(trackerHtml.includes('id="nut-micro-all-collapse"'), false);
    assert.equal((trackerHtml.match(/% of daily reference/g) || []).length, 15);
  });

  it('honors showQuickPicker in #cal-tracker-content, renders collapsed #nut-quick-foods-collapse, includes #nut-customize-btn in index.html, and fixes compact-density CSS', () => {
    const { ctx, getEl } = setupNutritionPrefsSandbox();
    const today = ctx.getLocalDateStr();
    vm.runInContext(`
      userGoals.cuisinePref = 'both';
      calorieLog['${today}'] = [];
      recentFoods = [{ name: 'Boiled Eggs', kcal: 155, protein: 13, carbs: 1, fat: 11, grams: 100, country: 'BD' }];
      renderCalorieTracker();
    `, ctx);

    // 1. showQuickPicker: true renders Recent foods directly and Quick food picker collapsed by default
    const shownHtml = getEl('cal-tracker-content').innerHTML;
    const recentPos = shownHtml.indexOf('Recent foods');
    const quickCollapsePos = shownHtml.indexOf('<details id="nut-quick-foods-collapse" class="nut-collapse nut-quick-collapse">');
    assert.ok(recentPos > 0 && quickCollapsePos > recentPos, 'Recent foods must appear directly above #nut-quick-foods-collapse');
    assert.ok(shownHtml.includes('Boiled Eggs'));
    assert.ok(shownHtml.includes('<summary>⚡ Quick food picker ('));
    assert.ok(shownHtml.includes(') · Tap to log</summary>'));
    assert.equal(/<details[^>]*id="nut-quick-foods-collapse"[^>]*\bopen\b/.test(shownHtml), false, '#nut-quick-foods-collapse must be collapsed by default');
    const expectedQuickCount = vm.runInContext('COMMON_FOODS.BD.length + COMMON_FOODS.INT.length', ctx);
    assert.ok(shownHtml.includes(`(${expectedQuickCount}) · Tap to log`));

    // 2. showQuickPicker: false omits both Recent foods and Quick food picker from #cal-tracker-content
    ctx.saveUIPrefs({ showQuickPicker: false });
    const hiddenHtml = getEl('cal-tracker-content').innerHTML;
    assert.equal(ctx.document.documentElement.dataset.prefQuickPicker, 'off');
    assert.equal(hiddenHtml.includes('Recent foods'), false);
    assert.equal(hiddenHtml.includes('nut-quick-foods-collapse'), false);
    assert.equal(hiddenHtml.includes('addQuickFoodEntryFromButton'), false);

    // 3. index.html wraps Nutrition header controls in .page-head-actions with #nut-customize-btn + .module-ai-btn
    const html = readFileSync(join(ROOT, 'index.html'), 'utf8');
    const nutStart = html.indexOf('<div id="page-nutrition"');
    const nutSummaryStart = html.indexOf('id="nut-summary-bar"', nutStart);
    assert.ok(nutStart > 0 && nutSummaryStart > nutStart);
    const nutHeadSlice = html.slice(nutStart, nutSummaryStart);
    assert.ok(nutHeadSlice.includes('class="page-head-actions"'));
    assert.ok(nutHeadSlice.includes('id="nut-customize-btn"'));
    assert.ok(nutHeadSlice.includes("onclick=\"openSettingsTab('personalize',{anchor:'s-personalize'})\""));
    assert.ok(nutHeadSlice.includes('class="module-ai-btn"'));

    // 4. css/style.css defines new Nutrition preference styles, mobile 2-col micro grid, fixed compact-density selectors, and zero backdrop-filter
    const css = readFileSync(join(ROOT, 'css/style.css'), 'utf8');
    assert.equal(/backdrop-filter/i.test(css), false);
    for (const sel of [
      '.page-head-actions', '.nut-customize-btn', '.nut-micro-actions',
      '.nut-micro-all-collapse', '.nut-micro-extra-grid', '.nut-quick-collapse',
      '.nut-summary-pct', '#micronutrient-values',
    ]) {
      assert.ok(css.includes(sel), `css/style.css must style ${sel}`);
    }
    assert.equal(
      /\[data-density="compact"\]\s+\.meal-card\s*,|\[data-density="compact"\]\s+\.block-card\s*\{/.test(css),
      false,
      'Compact density must not apply padding-top/bottom directly to .meal-card or .block-card'
    );
    assert.match(css, /\[data-density="compact"\]\s+\.meal-card-header\s*\{[^}]*padding:\s*10px 13px/);
    assert.match(css, /\[data-density="compact"\]\s+\.meal-card-body\s*\{[^}]*padding:\s*0 13px 10px/);
    assert.match(css, /\[data-density="compact"\]\s+\.block-header\s*\{[^}]*padding:\s*11px 14px/);
    assert.match(css, /@media\s*\(max-width:\s*640px\)\s*\{[\s\S]*?#micronutrient-values,\s*\r?\n\s*\.nut-micro-extra-grid\s*\{[^}]*grid-template-columns:\s*repeat\(2,/);
  });
});

describe('Brand Identity, Kinetic Intro Splash & Swarm AI Orchestrator (SW v32)', () => {
  it('generates square 512x512 Reprix brand icons with Cyber Cyan/Blue/Emerald/Obsidian palette, no <text> wordmark, and both standard + maskable variants', () => {
    const logoSvg = readFileSync(join(ROOT, 'icons/logo.svg'), 'utf8');
    const maskableSvg = readFileSync(join(ROOT, 'icons/logo-maskable.svg'), 'utf8');
    assert.ok(logoSvg.includes('viewBox="0 0 512 512"'), 'icons/logo.svg must have square viewBox="0 0 512 512"');
    for (const hex of ['#00F2FE', '#2979FF', '#00FF87', '#0A0E1A']) {
      assert.ok(logoSvg.includes(hex), `icons/logo.svg must contain brand color ${hex}`);
      assert.ok(maskableSvg.includes(hex), `icons/logo-maskable.svg must contain brand color ${hex}`);
    }
    assert.equal(/<text\b/i.test(logoSvg), false, 'icons/logo.svg must not contain <text> wordmark');
    assert.equal(/<text\b/i.test(maskableSvg), false, 'icons/logo-maskable.svg must not contain <text> wordmark');
    assert.equal(/feGaussianBlur/i.test(logoSvg), false, 'icons/logo.svg must avoid feGaussianBlur clipping');

    const req = createRequire(import.meta.url);
    const { buildIconSvg } = req(join(ROOT, 'dev-tools/generate-icons.js'));
    assert.equal(typeof buildIconSvg, 'function');

    const builtStd = buildIconSvg({ maskable: false });
    const builtMask = buildIconSvg({ maskable: true });
    assert.equal(builtStd, logoSvg, 'icons/logo.svg must match buildIconSvg({ maskable: false })');
    assert.equal(builtMask, maskableSvg, 'icons/logo-maskable.svg must match buildIconSvg({ maskable: true })');
    assert.ok(builtStd.includes('rx="112"'), 'Standard icon must use rounded rect rx="112"');
    assert.equal(builtStd.includes('scale(0.72)'), false, 'Standard icon must not apply maskable 0.72 safe-zone scale');
    assert.equal(builtMask.includes('rx="112"'), false, 'Maskable icon must be full-bleed square without rx="112"');
    assert.ok(builtMask.includes('scale(0.72)'), 'Maskable icon must apply 0.72 safe-zone transform');
    assert.ok(builtMask.includes('viewBox="0 0 512 512"'));
  });

  it('wires #reprix-splash, pre-paint no-flash guard, updated .nav-brand emblem, reduced-motion CSS, zero backdrop-filter, and clean dismissReprixSplash() lifecycle', () => {
    const html = readFileSync(join(ROOT, 'index.html'), 'utf8');
    const css = readFileSync(join(ROOT, 'css/style.css'), 'utf8');

    // Unique DOM IDs across index.html
    const allIds = [...html.matchAll(/\bid="([^"]+)"/g)].map(m => m[1]);
    const idCounts = new Map();
    for (const id of allIds) idCounts.set(id, (idCounts.get(id) || 0) + 1);
    const duplicates = [...idCounts.entries()].filter(([, count]) => count > 1).map(([id]) => id);
    assert.deepEqual(duplicates, [], `Duplicate DOM IDs found: ${duplicates.join(', ')}`);

    // #reprix-splash immediately after #app-wallpaper-scrim + inline no-flash script
    const scrimPos = html.indexOf('id="app-wallpaper-scrim"');
    const splashPos = html.indexOf('<div id="reprix-splash" class="reprix-splash"');
    const seenScriptPos = html.indexOf("sessionStorage.getItem('reprix_splash_seen') === '1'");
    assert.ok(scrimPos > 0 && splashPos > scrimPos && seenScriptPos > splashPos);
    assert.ok(html.includes('id="splash-pct"'));
    assert.ok(html.includes('INITIALIZING AI COACH...'));
    assert.ok(html.includes('prefers-reduced-motion: reduce'));

    // Updated .nav-brand emblem + preserved REP<span>RIX</span> and #mobile-page-title
    const navBrandMatch = html.match(/<div class="nav-brand">[\s\S]*?<\/div>/);
    assert.ok(navBrandMatch, 'Expected .nav-brand block in index.html');
    assert.ok(navBrandMatch[0].includes('class="nav-logo"'));
    assert.ok(navBrandMatch[0].includes('viewBox="0 0 512 512"'));
    for (const hex of ['#00F2FE', '#2979FF', '#00FF87', '#0A0E1A']) {
      assert.ok(navBrandMatch[0].includes(hex), `.nav-brand SVG must contain ${hex}`);
    }
    assert.ok(navBrandMatch[0].includes('REP<span>RIX</span>'));
    assert.ok(navBrandMatch[0].includes('id="mobile-page-title"'));

    // CSS splash, reduced-motion, Dark/Light/Wallpaper parity, and zero backdrop-filter
    assert.equal(/backdrop-filter/i.test(css), false, 'css/style.css must have zero backdrop-filter');
    assert.ok(css.includes('.reprix-splash'));
    assert.ok(css.includes('.reprix-splash.fade-out'));
    assert.match(css, /@media\s*\(prefers-reduced-motion:\s*reduce\)[\s\S]*?\.reprix-splash/);
    assert.match(css, /\[data-theme="light"\][\s\S]*?\.nav-brand/);
    assert.match(css, /\[data-wallpaper="on"\][\s\S]*?\.nav-brand/);

    // Runtime dismissReprixSplash() & initReprixSplash() lifecycle with deterministic fake timers
    const timeouts = new Map();
    const intervals = new Map();
    let nextTimerId = 1;
    const els = new Map();
    const docListeners = new Map();
    const makeSplashEl = (id = '') => {
      const el = makeElementStub(id);
      const classes = new Set();
      const listeners = new Map();
      el._removed = false;
      el._listeners = listeners;
      el.classList = {
        add(...cs) { cs.forEach(c => classes.add(c)); },
        remove(...cs) { cs.forEach(c => classes.delete(c)); },
        toggle(c, force) {
          if (force === undefined) {
            if (classes.has(c)) { classes.delete(c); return false; }
            classes.add(c); return true;
          }
          if (force) classes.add(c); else classes.delete(c);
          return !!force;
        },
        contains(c) { return classes.has(c); },
      };
      el.addEventListener = (evt, fn) => { listeners.set(evt, fn); };
      el.removeEventListener = (evt, fn) => { if (listeners.get(evt) === fn) listeners.delete(evt); };
      el.remove = () => { el._removed = true; };
      return el;
    };
    const getEl = (id) => {
      if (!els.has(id)) els.set(id, makeSplashEl(id));
      return els.get(id);
    };
    const sessMap = new Map();
    const sessionStorage = {
      getItem: (k) => (sessMap.has(k) ? sessMap.get(k) : null),
      setItem: (k, v) => { sessMap.set(String(k), String(v)); },
      removeItem: (k) => { sessMap.delete(String(k)); },
      clear: () => { sessMap.clear(); },
    };

    const ctx = createFitDashSandbox({
      sessionStorage,
      setTimeout: (fn, ms) => { const id = nextTimerId++; timeouts.set(id, { fn, ms }); return id; },
      clearTimeout: (id) => { timeouts.delete(id); },
      setInterval: (fn, ms) => { const id = nextTimerId++; intervals.set(id, { fn, ms }); return id; },
      clearInterval: (id) => { intervals.delete(id); },
      history: { state: null, pushState() {}, replaceState() {}, back() {} },
      location: { protocol: 'https:', search: '', pathname: '/', hash: '' },
      URLSearchParams,
    });
    ctx.document.getElementById = getEl;
    ctx.document.addEventListener = (evt, fn) => { docListeners.set(evt, fn); };
    ctx.document.removeEventListener = (evt, fn) => { if (docListeners.get(evt) === fn) docListeners.delete(evt); };
    ctx.window.document = ctx.document;
    ctx.window.matchMedia = () => ({ matches: false });

    loadScripts(ctx, ['js/data.js', 'js/state.js', 'js/progression.js', 'js/routines.js', 'js/workout.js', 'js/ui.js']);
    // Boot in headless VM (document.readyState undefined) must leave zero dangling timers
    assert.equal(timeouts.size, 0);
    assert.equal(intervals.size, 0);

    // initReprixSplash() starts sequence, marks reprix_splash_seen, and Escape / dismiss cleans up all timers & listeners
    const splashEl = getEl('reprix-splash');
    const pctEl = getEl('splash-pct');
    ctx.initReprixSplash();
    assert.equal(sessionStorage.getItem('reprix_splash_seen'), '1');
    assert.equal(pctEl.textContent, '0%');
    assert.ok(intervals.size > 0 && timeouts.size > 0);
    assert.equal(typeof splashEl._listeners.get('click'), 'function');
    assert.equal(typeof docListeners.get('keydown'), 'function');

    ctx.dismissReprixSplash(true);
    assert.equal(splashEl.classList.contains('fade-out'), true);
    assert.equal(splashEl.dataset.dismissed, '1');
    assert.equal(splashEl.hidden, true);
    assert.equal(splashEl.style.display, 'none');
    assert.equal(splashEl._removed, true);
    assert.equal(intervals.size, 0, 'dismissReprixSplash must clear interval timer');
    assert.equal(timeouts.size, 0, 'dismissReprixSplash must clear auto/failsafe timers');
    assert.equal(splashEl._listeners.size, 0, 'dismissReprixSplash must detach click listener');
    assert.equal(docListeners.has('keydown'), false, 'dismissReprixSplash must detach keydown listener');

    // Non-immediate dismiss schedules 400ms fade removal cleanly
    const splashEl2 = makeSplashEl('reprix-splash');
    els.set('reprix-splash', splashEl2);
    ctx.dismissReprixSplash(false);
    assert.equal(splashEl2.classList.contains('fade-out'), true);
    assert.equal(splashEl2._removed, false);
    assert.equal(timeouts.size, 1);
    const [pendingTimer] = [...timeouts.values()];
    assert.equal(pendingTimer.ms, 400);
    pendingTimer.fn();
    assert.equal(splashEl2.hidden, true);
    assert.equal(splashEl2._removed, true);
    assert.equal(sessionStorage.getItem('reprix_splash_seen'), '1');
  });

  it('routes Swarm AI Orchestrator across nutrition/training/biometrics, injects fitdash_ui_prefs & cross-domain signals, preserves 0-arg buildSystemPrompt(), and enforces Privacy Mode', () => {
    const els = new Map();
    const getEl = (id) => {
      if (!els.has(id)) els.set(id, makeElementStub(id));
      return els.get(id);
    };
    const ctx = createFitDashSandbox({
      setTimeout: () => 1,
      clearTimeout() {},
      setInterval: () => 1,
      clearInterval() {},
      isFavoriteFood() { return false; },
      history: { state: null, pushState() {}, replaceState() {}, back() {} },
      location: { protocol: 'https:', search: '', pathname: '/', hash: '' },
      URLSearchParams,
    });
    ctx.document.getElementById = getEl;
    ctx.window.document = ctx.document;
    ctx.window.scrollTo = () => {};

    loadScripts(ctx, [
      'js/data.js',
      'js/state.js',
      'js/progression.js',
      'js/routines.js',
      'js/workout.js',
      'js/ui.js',
      'js/nutrition-db.js',
      'js/nutrition.js',
      'js/ai.js',
    ]);

    const today = ctx.getLocalDateStr();
    vm.runInContext(`
      aiConfig = { provider: 'groq', model: 'llama-3.1-8b-instant', apiKeys: {}, shareHealthData: true };
      userProfile = { height: 175, weight: 80, age: 28, gender: 'male', activity: 'moderate', equipment: ['dumbbells'], limitations: '' };
      userGoals = { goalType: 'recomp', calTarget: 2000, proteinTarget: 150, waterTarget: 3000 };
      calorieLog = { '${today}': [{ name: 'Oats Bowl', calories: 1200, protein: 90, carbs: 140, fat: 25 }] };
      sessions = [];
      sleepHistory = [{ date: '${today}', hours: 7.5, quality: 'good' }];
      waterLog = { date: '${today}', ml: 2200 };
      weights = [{ date: '${today}', val: 79.5 }];
      bodyComp = [{ date: '${today}', bf: 16.5, leanMass: 66.4, fatMass: 13.1, method: 'navy' }];
    `, ctx);

    // 1. Intent classification across nutrition, training, biometrics, combined, and context fallback
    const nutRoute = JSON.parse(JSON.stringify(ctx.classifySwarmIntent('How many calories and protein do I need for dinner?', null)));
    assert.equal(nutRoute.primary, 'nutrition');
    assert.ok(nutRoute.agents.includes('nutrition'));

    const trainRoute = JSON.parse(JSON.stringify(ctx.classifySwarmIntent('How should I progress my bench press sets and volume?', null)));
    assert.equal(trainRoute.primary, 'training');
    assert.ok(trainRoute.agents.includes('training'));

    const bioRoute = JSON.parse(JSON.stringify(ctx.classifySwarmIntent('I feel fatigued and sore after poor sleep, any recovery tips?', null)));
    assert.equal(bioRoute.primary, 'biometrics');
    assert.ok(bioRoute.agents.includes('biometrics'));

    const combinedRoute = JSON.parse(JSON.stringify(ctx.classifySwarmIntent('After my heavy squat workout, what high-protein meal helps sleep recovery?', null)));
    assert.ok(combinedRoute.agents.includes('nutrition'));
    assert.ok(combinedRoute.agents.includes('training'));
    assert.ok(combinedRoute.agents.includes('biometrics'));

    const ctxOnlyRoute = JSON.parse(JSON.stringify(ctx.classifySwarmIntent('', { module: 'training', view: 'training' })));
    assert.equal(ctxOnlyRoute.primary, 'training');

    // 2. buildSwarmBrief includes fitdash_ui_prefs (calorieDisplay, pinnedMicros, density) + cross-domain protein & sleep/deficit synergy alerts
    ctx.saveUIPrefs({
      calorieDisplay: 'percent',
      density: 'compact',
      pinnedMicros: ['iron_mg', 'vitamin_d_mcg'],
    });
    vm.runInContext(`
      sessions = [{ date: '${today}', durationSecs: 2700, setsCompleted: 14, volumeKg: 6420, caloriesBurned: 380 }];
      sleepHistory = [{ date: '${today}', hours: 5.2, quality: 'poor' }];
      waterLog = { date: '${today}', ml: 900 };
    `, ctx);

    const brief = ctx.buildSwarmBrief('What should I eat tonight?', { module: 'nutrition', view: 'nutrition' });
    assert.ok(brief.includes('[SWARM BRIEF]'));
    assert.ok(brief.includes('calorieDisplay=percent'));
    assert.ok(brief.includes('density=compact'));
    assert.ok(brief.includes('Iron') && brief.includes('Vitamin D'));
    assert.ok(brief.includes('Cross-Domain Synthesis:'));
    assert.match(brief, /glycogen|protein/i);
    assert.match(brief, /satiety|recovery/i);

    const lastRoute = JSON.parse(JSON.stringify(ctx.getLastSwarmRoute()));
    assert.equal(lastRoute.primary, 'nutrition');
    assert.ok(lastRoute.agents.includes('training'), 'Workout today + protein gap should activate training specialist');
    assert.ok(lastRoute.agents.includes('biometrics'), 'Low sleep + deficit should activate biometrics specialist');

    // 3. 0-arg buildSystemPrompt() remains backward-compatible and includes [SWARM BRIEF]
    const zeroArgPrompt = ctx.buildSystemPrompt();
    assert.equal(typeof zeroArgPrompt, 'string');
    assert.ok(zeroArgPrompt.includes('[SWARM BRIEF]'));
    assert.ok(zeroArgPrompt.includes('INSTRUCTIONS:'));

    // 4. Privacy Invariant: shareHealthData: false strictly excludes personal metrics from both buildSwarmBrief() and buildSystemPrompt()
    vm.runInContext(`
      aiConfig.shareHealthData = false;
      userProfile.limitations = 'Left shoulder impingement';
      userGoals = { goalType: 'cut', calTarget: 1850, proteinTarget: 155, waterTarget: 3000 };
      calorieLog = { '${today}': [{ name: 'Secret Steak Bowl', calories: 910, protein: 42, carbs: 60, fat: 25 }] };
      weights = [{ date: '${today}', val: 83.4 }];
      bodyComp = [{ date: '${today}', bf: 19.2, leanMass: 67.4, fatMass: 16.0, method: 'navy' }];
      sleepHistory = [{ date: '${today}', hours: 5.1, quality: 'poor' }];
      waterLog = { date: '${today}', ml: 750 };
      sessions = [{ date: '${today}', durationSecs: 2700, setsCompleted: 14, volumeKg: 6420, caloriesBurned: 380 }];
    `, ctx);

    const privateBrief = ctx.buildSwarmBrief('Review my calories, bench press, and sleep');
    const privatePrompt = ctx.buildSystemPrompt({ userText: 'Review my calories, bench press, and sleep' });
    for (const [label, text] of [['buildSwarmBrief', privateBrief], ['buildSystemPrompt', privatePrompt]]) {
      assert.ok(text.includes('[SWARM BRIEF]'), `${label} must still include [SWARM BRIEF] routing`);
      assert.ok(text.includes('calorieDisplay=percent'), `${label} must retain non-personal UI prefs`);
      assert.ok(text.includes('Iron') && text.includes('Vitamin D'), `${label} must retain non-personal pinnedMicros prefs`);
      for (const secret of ['1850', '910', '83.4', '19.2', '5.1', '750', '6420', 'Secret Steak Bowl', 'Left shoulder impingement']) {
        assert.equal(text.includes(secret), false, `${label} in Privacy Mode must NOT leak personal data (${secret})`);
      }
    }

    // 5. sendChatMessage passes { userText: text } to buildSystemPrompt and js/ai.js keeps single initAIChatHistory()
    const aiSrc = readFileSync(join(ROOT, 'js/ai.js'), 'utf8');
    assert.ok(aiSrc.includes('buildSystemPrompt({ userText: text })'), 'sendChatMessage must pass { userText: text } to buildSystemPrompt');
    const initCalls = aiSrc.match(/(?<!function\s)initAIChatHistory\s*\(\s*\)/g) || [];
    assert.equal(initCalls.length, 1, `Expected 1 top-level initAIChatHistory() call, found ${initCalls.length}`);
  });
});

describe('Goals Applied Fix, Auto-Recomp Engine, AI Recomp Strategist & Online Auto-Sync (SW v33)', () => {
  function makeInteractiveEl(id = '', tag = 'div') {
    const classes = new Set();
    const listeners = new Map();
    const el = {
      ...makeElementStub(id),
      tagName: tag.toUpperCase(),
      checked: false,
      children: [],
      classList: {
        add(...names) { names.forEach(n => classes.add(n)); },
        remove(...names) { names.forEach(n => classes.delete(n)); },
        toggle(name, force) {
          if (force === undefined) {
            if (classes.has(name)) { classes.delete(name); return false; }
            classes.add(name); return true;
          }
          if (force) classes.add(name);
          else classes.delete(name);
          return Boolean(force);
        },
        contains(name) { return classes.has(name); },
      },
      addEventListener(type, fn) {
        if (!listeners.has(type)) listeners.set(type, []);
        listeners.get(type).push(fn);
      },
      removeEventListener(type, fn) {
        if (!listeners.has(type)) return;
        listeners.set(type, listeners.get(type).filter(f => f !== fn));
      },
      dispatchClick() {
        if (typeof el.onclick === 'function') el.onclick({ target: el, currentTarget: el });
        for (const fn of (listeners.get('click') || [])) fn({ target: el, currentTarget: el });
      },
      appendChild(child) {
        el.children.push(child);
        return child;
      },
      querySelector(sel) {
        const attrMatch = sel.match(/^\[([a-z0-9_-]+)="([^"]+)"\]$/i);
        if (attrMatch) {
          const [, attr, val] = attrMatch;
          if (attr === 'data-ai-action') {
            return el.children.find(c => c.dataset && c.dataset.aiAction === val) || null;
          }
          if (attr === 'data-recomp-action') {
            const idMap = {
              apply: 'btn-ai-recomp-apply',
              dismiss: 'btn-ai-recomp-dismiss',
              setup: 'btn-ai-recomp-setup',
              offline: 'btn-ai-recomp-offline',
            };
            return el._lookupById ? el._lookupById(idMap[val]) : null;
          }
        }
        return null;
      },
    };
    return el;
  }

  function setupRecompSandbox(scripts = ['js/state.js', 'js/ui.js', 'js/ai.js'], extraGlobals = {}) {
    const els = new Map();
    const getEl = (id) => {
      if (!els.has(id)) {
        const el = makeInteractiveEl(id);
        el._lookupById = (targetId) => (targetId ? getEl(targetId) : null);
        els.set(id, el);
      }
      return els.get(id);
    };

    const goalRadios = ['cut', 'recomp', 'bulk'].map(val => {
      const r = makeInteractiveEl(`goal-radio-${val}`);
      r.dataset = { val };
      return r;
    });

    const refreshCalls = {
      renderCalorieTracker: 0,
      renderNutritionSummary: 0,
      renderDashboardNutritionSummary: 0,
      renderWater: 0,
      renderDashboard: 0,
      notifyAppContextChange: 0,
      renderBodyComp: 0,
      renderWeightChart: 0,
      renderWeightHistory: 0,
    };

    const ctx = createFitDashSandbox({
      history: { state: null, pushState() {}, replaceState() {} },
      location: { protocol: 'https:', hash: '' },
      renderCalorieTracker() { refreshCalls.renderCalorieTracker++; },
      renderNutritionSummary() { refreshCalls.renderNutritionSummary++; },
      renderDashboardNutritionSummary() { refreshCalls.renderDashboardNutritionSummary++; },
      renderWater() { refreshCalls.renderWater++; },
      renderDashboard() { refreshCalls.renderDashboard++; },
      notifyAppContextChange() { refreshCalls.notifyAppContextChange++; },
      renderBodyComp() { refreshCalls.renderBodyComp++; },
      renderWeightChart() { refreshCalls.renderWeightChart++; },
      renderWeightHistory() { refreshCalls.renderWeightHistory++; },
      renderChatMessages() {},
      renderChatHistory: async () => {},
      initAIChatHistory: async () => {},
      renderAIPlan() {},
      renderWorkouts() {},
      renderCircHistory() {},
      renderProgress() {},
      renderCustomExercises() {},
      renderScheduleSettings() {},
      renderThemeSettings() {},
      renderCloudSettings() {},
      renderHealthConnectUI() {},
      renderReminderSettings() {},
      renderUIPrefsSettings() {},
      ...extraGlobals,
    });

    ctx.document.getElementById = (id) => getEl(id);
    ctx.document.createElement = (tag) => makeInteractiveEl('', tag);
    ctx.document.querySelectorAll = (sel) => {
      if (sel === '.goal-radio') return goalRadios;
      return [];
    };

    loadScripts(ctx, scripts);

    // Re-wrap UI hooks after js/ui.js loads so we can observe calls while still running real logic where needed
    for (const fnName of ['renderCalorieTracker', 'renderNutritionSummary', 'renderDashboardNutritionSummary', 'notifyAppContextChange']) {
      const prev = ctx[fnName];
      ctx[fnName] = (...args) => {
        refreshCalls[fnName]++;
        if (typeof prev === 'function') return prev(...args);
      };
    }

    return { ctx, els, getEl, goalRadios, refreshCalls };
  }

  it('FITDASH_GOALS & FITDASH_CAL parse formatted strings/aliases, update open Settings inputs immediately, and never falsely show Goals applied', () => {
    // 1. Integrated with js/ui.js applyGoalUpdates()
    const { ctx, getEl, goalRadios, refreshCalls } = setupRecompSandbox(['js/state.js', 'js/ui.js', 'js/ai.js']);
    vm.runInContext(`
      userProfile = { height: 176, weight: 76, age: 27, gender: 'male', activity: 'moderate' };
      userGoals = { goalType: 'recomp', calTarget: 2300, proteinTarget: 140, carbTarget: 240, fatTarget: 70, waterTarget: 2500 };
    `, ctx);
    ctx.renderSettings();

    const host = makeInteractiveEl('chat-msg-goals');
    const msg = 'Here are your updated targets:\n|||FITDASH_GOALS|||{"calories":"1,990 kcal","protein":"165g","carbs":"195 g","fats":"62g","water":"3,500 ml","targetWeight":"71.5 kg","targetBF":"14.5%","goalType":"cut"}|||END_GOALS|||';
    ctx.attachAIActions(host, msg);
    assert.equal(host.children.length, 1, 'Valid formatted FITDASH_GOALS must attach Apply button');
    assert.equal(host.children[0].textContent, '✅ Apply goal changes');

    host.children[0].onclick();
    assert.equal(host.children[0].textContent, '✓ Goals applied');
    assert.equal(host.children[0].disabled, true);

    const goals = JSON.parse(vm.runInContext('JSON.stringify(userGoals)', ctx));
    assert.equal(goals.calTarget, 1990);
    assert.equal(goals.proteinTarget, 165);
    assert.equal(goals.carbTarget, 195);
    assert.equal(goals.fatTarget, 62);
    assert.equal(goals.waterTarget, 3500);
    assert.equal(goals.targetWeight, 71.5);
    assert.equal(goals.targetBF, 14.5);
    assert.equal(goals.goalType, 'cut');

    // Persisted in fitdash_goals
    const persisted = JSON.parse(ctx.localStorage.getItem('fitdash_goals'));
    assert.equal(persisted.calTarget, 1990);
    assert.equal(persisted.proteinTarget, 165);
    assert.equal(persisted.waterTarget, 3500);

    // Open Settings inputs & goal radio selection updated IMMEDIATELY
    assert.equal(String(getEl('s-cal-target').value), '1990');
    assert.equal(String(getEl('s-protein-target').value), '165');
    assert.equal(String(getEl('s-carb-target').value), '195');
    assert.equal(String(getEl('s-fat-target').value), '62');
    assert.equal(String(getEl('s-water-target').value), '3500');
    assert.equal(goalRadios[0].classList.contains('active'), true, 'Cut radio must be active immediately');
    assert.equal(goalRadios[1].classList.contains('active'), false);
    assert.ok(refreshCalls.renderCalorieTracker >= 1);
    assert.ok(refreshCalls.renderNutritionSummary >= 1);
    assert.ok(refreshCalls.renderDashboardNutritionSummary >= 1);
    assert.ok(refreshCalls.notifyAppContextChange >= 1);

    // 2. FITDASH_CAL with formatted string updates userGoals & #s-cal-target immediately
    const calHost = makeInteractiveEl('chat-msg-cal');
    ctx.attachAIActions(calHost, '|||FITDASH_CAL|||{"value":"2,120 kcal"}|||END_CAL|||');
    assert.equal(calHost.children.length, 1);
    calHost.children[0].onclick();
    assert.equal(vm.runInContext('userGoals.calTarget', ctx), 2120);
    assert.equal(String(getEl('s-cal-target').value), '2120');
    assert.equal(calHost.children[0].textContent, '✓ Applied!');
    assert.equal(calHost.children[0].disabled, true);

    // 3. Empty / invalid FITDASH_GOALS does not attach a button or falsely show Goals applied
    for (const invalidBlock of [
      '{}',
      '{"calTarget":"invalid","proteinTarget":-20,"waterTarget":false,"carbTarget":""}',
      '{"goalType":"unknown"}',
    ]) {
      const badHost = makeInteractiveEl('chat-msg-bad-goals');
      ctx.attachAIActions(badHost, `|||FITDASH_GOALS|||${invalidBlock}|||END_GOALS|||`);
      assert.equal(badHost.children.length, 0, `Invalid FITDASH_GOALS (${invalidBlock}) must not attach button`);
    }

    // 4. If applyGoalUpdates reports 0 updated fields, button must NOT falsely claim "✓ Goals applied"
    const origApply = ctx.applyGoalUpdates;
    ctx.applyGoalUpdates = () => ({ ok: false, updatedFields: [], goals: vm.runInContext('userGoals', ctx) });
    const failHost = makeInteractiveEl('chat-msg-fail-apply');
    ctx.attachAIActions(failHost, '|||FITDASH_GOALS|||{"calories":"2,050 kcal"}|||END_GOALS|||');
    assert.equal(failHost.children.length, 1);
    failHost.children[0].onclick();
    assert.notEqual(failHost.children[0].textContent, '✓ Goals applied');
    assert.equal(failHost.children[0].disabled, false);
    ctx.applyGoalUpdates = origApply;

    // 5. Standalone js/ai.js fallback (without js/ui.js loaded) also updates open Settings inputs
    const standalone = setupRecompSandbox(['js/state.js', 'js/ai.js']);
    const standaloneHost = makeInteractiveEl('chat-msg-standalone');
    standalone.ctx.attachAIActions(standaloneHost, '|||FITDASH_GOALS|||{"kcal":"1,880 kcal","protein":"155g","waterMl":"3,200 ml"}|||END_GOALS|||');
    assert.equal(standaloneHost.children.length, 1);
    standaloneHost.children[0].onclick();
    assert.equal(standaloneHost.children[0].textContent, '✓ Goals applied');
    assert.equal(String(standalone.getEl('s-cal-target').value), '1880');
    assert.equal(String(standalone.getEl('s-protein-target').value), '155');
    assert.equal(String(standalone.getEl('s-water-target').value), '3200');
  });

  it('Offline Auto-Recomp Engine uses Katch-McArdle vs Mifflin-St Jeor, cycles training/rest days, auto-recalcs on weight/BF logs, and validates saveGoalSettings()', () => {
    const { ctx, getEl } = setupRecompSandbox(['js/state.js', 'js/ui.js']);
    const today = ctx.getLocalDateStr();
    const todayDow = new Date().getDay();

    // 1. Mifflin-St Jeor fallback when no BF% logged (male, 80kg, 178cm, 28yo, moderate, recomp -> 0% adjustment)
    vm.runInContext(`
      userProfile = { height: 178, weight: 80, age: 28, gender: 'male', activity: 'moderate' };
      weights = [{ date: '${today}', val: 80 }];
      bodyComp = [];
      userGoals = { goalType: 'recomp' };
    `, ctx);
    const mifflin = JSON.parse(JSON.stringify(ctx.calculateAutoRecompTargets()));
    assert.equal(mifflin.ok, true);
    assert.equal(mifflin.method, 'mifflin-st-jeor');
    assert.equal(mifflin.leanMassKg, null);
    assert.equal(mifflin.bmr, Math.round(10 * 80 + 6.25 * 178 - 5 * 28 + 5)); // 1778
    assert.equal(mifflin.tdee, Math.round((10 * 80 + 6.25 * 178 - 5 * 28 + 5) * 1.55));
    assert.equal(mifflin.proteinTarget, 160); // 2.0 g/kg
    assert.equal(mifflin.fatTarget, 64); // 0.8 g/kg
    assert.equal(mifflin.waterTarget, 2800); // round(80*35/100)*100
    assert.ok(mifflin.trainingCalTarget > mifflin.calTarget);
    assert.ok(mifflin.restCalTarget < mifflin.calTarget);

    // 2. Katch-McArdle when valid BF% is logged (20% BF male recomp -> -7% deficit, 2.2 g/kg LBM protein)
    vm.runInContext(`
      bodyComp = [{ date: '${today}', bf: 20, leanMass: 64, fatMass: 16, method: 'navy' }];
    `, ctx);
    const katch = JSON.parse(JSON.stringify(ctx.calculateAutoRecompTargets()));
    assert.equal(katch.ok, true);
    assert.equal(katch.method, 'katch-mcardle');
    assert.equal(katch.leanMassKg, 64);
    assert.equal(katch.bmr, Math.round(370 + 21.6 * 64)); // 1752
    assert.equal(katch.calTarget, Math.round((katch.tdee * 0.93) / 10) * 10);
    assert.equal(katch.proteinTarget, Math.round(2.2 * 64)); // 141

    // Cut (-18%) and Bulk (+10%) targets
    const cutCalc = JSON.parse(JSON.stringify(ctx.calculateAutoRecompTargets({ goalType: 'cut' })));
    const bulkCalc = JSON.parse(JSON.stringify(ctx.calculateAutoRecompTargets({ goalType: 'bulk' })));
    assert.equal(cutCalc.calTarget, Math.round((cutCalc.tdee * 0.82) / 10) * 10);
    assert.equal(bulkCalc.calTarget, Math.round((bulkCalc.tdee * 1.10) / 10) * 10);
    assert.equal(bulkCalc.proteinTarget, Math.round(1.8 * 80));

    // 3. Training / Rest day cycling in getTodayCalorieTarget()
    ctx.applyGoalUpdates({
      calTarget: 2200,
      recompCycling: true,
      trainingCalTarget: 2380,
      restCalTarget: 2020,
    }, { source: 'auto' });

    const trainPlan = Array.from({ length: 7 }, (_, i) => (i === todayDow ? { routine: 'push_day' } : { routine: 'rest' }));
    ctx.weekPlan = trainPlan;
    assert.equal(ctx.getTodayCalorieTarget(), 2380, 'Training day must return trainingCalTarget');

    const restPlan = Array.from({ length: 7 }, () => ({ routine: 'rest' }));
    ctx.weekPlan = restPlan;
    assert.equal(ctx.getTodayCalorieTarget(), 2020, 'Rest day must return restCalTarget');

    ctx.toggleRecompCycling(false);
    assert.equal(ctx.getTodayCalorieTarget(), 2200, 'Disabling cycling restores base calTarget');

    // 4. Automatic recalculation on recordWeight() and logBodyComp() when autoRecomp === true
    ctx.toggleAutoRecomp(true);
    const calAt80 = vm.runInContext('userGoals.calTarget', ctx);
    assert.equal(calAt80, katch.calTarget);

    ctx.recordWeight(74);
    const calAt74 = vm.runInContext('userGoals.calTarget', ctx);
    assert.ok(calAt74 < calAt80, `recordWeight(74) with autoRecomp=true must lower calTarget (${calAt74} < ${calAt80})`);

    getEl('bc-waist').value = '78';
    getEl('bc-neck').value = '38';
    ctx.logBodyComp();
    const afterBc = JSON.parse(vm.runInContext('JSON.stringify(userGoals)', ctx));
    assert.equal(afterBc.goalSource, 'auto');
    assert.ok(afterBc.calTarget > 0);

    // 5. saveGoalSettings() strictly rejects out-of-range inputs and preserves existing goals
    const beforeInvalid = JSON.parse(vm.runInContext('JSON.stringify(userGoals)', ctx));
    getEl('s-target-weight').value = '70';
    getEl('s-target-bf').value = '14';
    getEl('s-cuisine').value = 'both';
    getEl('s-cal-target').value = '500'; // below min 800
    getEl('s-protein-target').value = '160';
    getEl('s-carb-target').value = '200';
    getEl('s-fat-target').value = '60';
    getEl('s-water-target').value = '3000';

    const rejected = ctx.saveGoalSettings();
    assert.equal(rejected, false, 'saveGoalSettings() must reject out-of-range calTarget=500');
    assert.match(getEl('goals-status').textContent, /800|6000|calories/i);
    assert.equal(vm.runInContext('userGoals.calTarget', ctx), beforeInvalid.calTarget, 'Invalid save must not mutate userGoals');

    // Valid save succeeds and preserves autoRecomp flag
    getEl('s-cal-target').value = '2150';
    const accepted = ctx.saveGoalSettings();
    assert.equal(accepted, true, 'Valid saveGoalSettings() must succeed');
    const afterValid = JSON.parse(vm.runInContext('JSON.stringify(userGoals)', ctx));
    assert.equal(afterValid.calTarget, 2150);
    assert.equal(afterValid.autoRecomp, true, 'saveGoalSettings() must preserve autoRecomp');
    assert.equal(afterValid.goalSource, 'manual');
  });

  it('AI Recomp Strategist parses/clamps strict JSON, blocks Privacy Mode, and renders escaped preview with 1-tap apply', async () => {
    const { ctx, getEl } = setupRecompSandbox(['js/state.js', 'js/ui.js', 'js/ai.js']);
    const today = ctx.getLocalDateStr();
    vm.runInContext(`
      userProfile = { height: 175, weight: 78, age: 29, gender: 'male', activity: 'moderate' };
      weights = [{ date: '${today}', val: 78 }];
      bodyComp = [{ date: '${today}', bf: 19, leanMass: 63.2, fatMass: 14.8, method: 'navy' }];
      userGoals = { goalType: 'recomp', calTarget: 2250, proteinTarget: 150, carbTarget: 220, fatTarget: 65, waterTarget: 3000 };
      aiConfig = { provider: 'groq', model: 'llama-3.1-8b-instant', apiKeys: { groq: 'test-key' }, shareHealthData: false };
    `, ctx);

    // 1. Privacy Mode strictly blocks LLM call
    let aiCallCount = 0;
    const privRes = await ctx.generateAIRecompStrategy({
      callAIImpl: async () => { aiCallCount++; return '{}'; },
    });
    assert.equal(privRes.ok, false);
    assert.equal(privRes.privacyBlocked, true);
    assert.equal(aiCallCount, 0, 'Privacy Mode must never invoke the LLM');

    // 2. Normal mode parses fenced JSON + formatted strings and clamps extreme values to safe limits
    vm.runInContext('aiConfig.shareHealthData = true;', ctx);
    const mockReply = '```json\n' + JSON.stringify({
      goalType: 'cut',
      calTarget: '9000 kcal',
      proteinTarget: '500g',
      carbTarget: '10g',
      fatTarget: '500g',
      waterTarget: '9500 ml',
      trainingCalTarget: '6200 kcal',
      restCalTarget: '400 kcal',
      timelineWeeks: 12,
      summary: 'Aggressive cut <img src=x onerror=alert(1)> for lean retention.',
      adjustments: ['Keep protein high <script>evil()</script>', 'Prioritize 7.5h sleep'],
    }) + '\n```';

    const stratRes = await ctx.generateAIRecompStrategy({
      callAIImpl: async () => { aiCallCount++; return mockReply; },
    });
    assert.equal(aiCallCount, 1);
    assert.equal(stratRes.ok, true);
    assert.equal(stratRes.source, 'ai');
    assert.equal(stratRes.strategy.goalType, 'cut');
    assert.equal(stratRes.strategy.calTarget, 5500, 'calTarget clamped to max 5500');
    assert.equal(stratRes.strategy.proteinTarget, 350, 'proteinTarget clamped to max 350');
    assert.equal(stratRes.strategy.carbTarget, 30, 'carbTarget clamped to min 30');
    assert.equal(stratRes.strategy.fatTarget, 250, 'fatTarget clamped to max 250');
    assert.equal(stratRes.strategy.waterTarget, 6000, 'waterTarget clamped to max 6000');
    assert.equal(stratRes.strategy.trainingCalTarget, 5500);
    assert.equal(stratRes.strategy.restCalTarget, 1000);

    // 3. runAIRecompOptimizer() renders escaped preview and applies cleanly via 1-tap Apply button
    const btn = getEl('btn-ai-recomp');
    btn.textContent = '✨ AI Optimize';
    const realisticReply = JSON.stringify({
      goalType: 'recomp',
      calTarget: 2080,
      proteinTarget: 162,
      carbTarget: 205,
      fatTarget: 64,
      waterTarget: 3200,
      trainingCalTarget: 2240,
      restCalTarget: 1920,
      timelineWeeks: 10,
      summary: 'Tight recomp <script>alert("xss")</script> plan.',
      adjustments: ['Hit 162g protein daily', 'Cycle carbs <b>around training</b>'],
    });

    const optRes = await ctx.runAIRecompOptimizer({ callAIImpl: async () => realisticReply });
    assert.equal(optRes.ok, true);
    assert.equal(btn.disabled, false, 'Button must be re-enabled after runAIRecompOptimizer completes');
    assert.equal(btn.textContent, '✨ AI Optimize');

    const preview = getEl('ai-recomp-preview');
    assert.equal(preview.hidden, false);
    assert.ok(preview.innerHTML.includes('recomp-diff-grid'));
    assert.ok(preview.innerHTML.includes('recomp-diff-item'));
    assert.ok(preview.innerHTML.includes('recomp-adjustments'));
    assert.equal(preview.innerHTML.includes('<script>'), false, 'XSS <script> must be escaped');
    assert.ok(preview.innerHTML.includes('&lt;script&gt;'));
    assert.equal(preview.innerHTML.includes('<b>around training</b>'), false, 'HTML tags in adjustments must be escaped');

    // Click 1-tap Apply button
    const applyBtn = getEl('btn-ai-recomp-apply');
    applyBtn.dispatchClick();
    assert.equal(applyBtn.disabled, true);
    assert.equal(applyBtn.textContent, '✓ Applied');
    assert.equal(vm.runInContext('userGoals.calTarget', ctx), 2080);
    assert.equal(vm.runInContext('userGoals.proteinTarget', ctx), 162);
    assert.equal(vm.runInContext('userGoals.trainingCalTarget', ctx), 2240);
    assert.equal(vm.runInContext('userGoals.restCalTarget', ctx), 1920);
    assert.equal(vm.runInContext('userGoals.goalSource', ctx), 'ai-recomp');
    assert.equal(String(getEl('s-cal-target').value), '2080');
    assert.ok(getEl('goals-status').textContent.includes('2080'));

    // Click Dismiss button
    getEl('btn-ai-recomp-dismiss').dispatchClick();
    assert.equal(preview.hidden, true);
    assert.equal(preview.innerHTML, '');
  });

  it('Online Library Auto-Sync covers bootstrapOnlineLibraries(), Exercise Library modal auto-sync, debounced OFF food search, and MealDB starter discovery', async () => {
    // 1. bootstrapOnlineLibraries() in js/app.js
    {
      const els = new Map();
      const getEl = (id) => {
        if (!els.has(id)) els.set(id, makeInteractiveEl(id));
        return els.get(id);
      };
      const exModal = getEl('exercise-library-modal');
      exModal.classList.add('open');

      let exHydrated = 0;
      let nutHydrated = 0;
      let exSyncArgs = [];
      let mealPrewarmArgs = [];
      let modalRefreshed = 0;
      let onlineCount = 0;

      const ctx = createFitDashSandbox({
        userProfile: { height: 175, weight: 75, age: 28, gender: 'male', activity: 'moderate' },
        renderHVFilters() {},
        renderHVRecipes() {},
        renderDashboard() {},
        renderCalorieTracker() {},
        renderIngredientBuilder() {},
        renderSavedCustomDishes() {},
        renderBodyComp() {},
        renderAIPlan() {},
        renderCircHistory() {},
        hydrateExerciseDbFromIDB: async () => { exHydrated++; },
        getExerciseDbStatus: () => ({ offlineCount: 150, onlineCount, totalCount: 150 + onlineCount, syncedAt: null }),
        syncOnlineExerciseDb: async (args) => {
          exSyncArgs.push(args);
          onlineCount = 800;
          return { ok: true, offlineCount: 150, onlineCount: 800, totalCount: 950 };
        },
        refreshExerciseLibraryModal: () => { modalRefreshed++; },
        hydrateNutritionDbFromIDB: async () => { nutHydrated++; },
        getNutritionDbStatus: () => ({ offlineFoodCount: 103, cachedFoodCount: 0, totalFoodCount: 103, cachedRecipeCount: 0 }),
        searchMealDbRecipes: async (args) => {
          mealPrewarmArgs.push(args);
          return { ok: true, items: [{ id: 'mealdb_1', name: 'Chicken Handi', stub: true }] };
        },
      });
      ctx.document.getElementById = getEl;
      // Leave document.readyState unset so loading js/app.js does not auto-fire before our explicit test call
      loadScripts(ctx, ['js/app.js']);
      assert.equal(exSyncArgs.length, 0, 'Boot guard must not auto-fire when document.readyState/fetch are absent');

      const bootRes = await ctx.bootstrapOnlineLibraries();
      assert.equal(exHydrated, 1);
      assert.equal(nutHydrated, 1);
      assert.equal(exSyncArgs.length, 1);
      assert.equal(exSyncArgs[0].force, false);
      assert.equal(modalRefreshed, 1, 'Open #exercise-library-modal must refresh after background boot sync');
      assert.equal(mealPrewarmArgs.length, 1);
      assert.equal(mealPrewarmArgs[0].category, 'Chicken');
      assert.equal(mealPrewarmArgs[0].halalOnly, true);
      assert.equal(mealPrewarmArgs[0].limit, 12);
      assert.equal(bootRes.exercise.synced, true);
      assert.equal(bootRes.nutrition.prewarmed, true);

      // Offline call resolves cleanly without firing sync or prewarm
      ctx.navigator.onLine = false;
      onlineCount = 0;
      const offlineRes = await ctx.bootstrapOnlineLibraries();
      assert.equal(exSyncArgs.length, 1, 'Offline bootstrap must not call syncOnlineExerciseDb');
      assert.equal(mealPrewarmArgs.length, 1, 'Offline bootstrap must not call searchMealDbRecipes');
      assert.equal(offlineRes.exercise.skipped, true);
      assert.equal(offlineRes.nutrition.skipped, true);
    }

    // 2. openExerciseLibraryModal() auto-sync deduplicates concurrent calls, shows syncing banner, and refreshes on resolve
    {
      const els = new Map();
      const getEl = (id) => {
        if (!els.has(id)) els.set(id, makeInteractiveEl(id));
        return els.get(id);
      };
      let syncCalls = 0;
      let resolveSync;
      let onlineCount = 0;

      const ctx = createFitDashSandbox({
        history: { state: null, pushState() {}, replaceState() {} },
        location: { protocol: 'https:', hash: '' },
        notifyAppContextChange() {},
        getExerciseDbStatus: () => ({ offlineCount: 150, onlineCount, totalCount: 150 + onlineCount, syncedAt: null, hydrated: true }),
        searchExerciseLibrary: () => [
          { id: 'barbell-bench', name: 'Barbell Bench Press', primary: ['chest'], equipment: 'barbell', level: 'intermediate', source: 'offline' },
          ...(onlineCount > 0 ? [{ id: 'online-cable-fly', name: 'Cable Fly', primary: ['chest'], equipment: 'cable', level: 'beginner', source: 'online' }] : []),
        ],
        syncOnlineExerciseDb: (args) => {
          syncCalls++;
          assert.equal(args.force, false);
          return new Promise(resolve => { resolveSync = resolve; });
        },
      });
      ctx.document.getElementById = getEl;
      ctx.document.createElement = (tag) => makeInteractiveEl('', tag);
      loadScripts(ctx, ['js/data.js', 'js/state.js', 'js/progression.js', 'js/routines.js', 'js/workout.js']);

      ctx.openExerciseLibraryModal();
      assert.equal(syncCalls, 1, 'Opening Exercise Library with onlineCount=0 must auto-sync');
      assert.ok(getEl('exlib-count-meta').textContent.includes('Syncing online exercises...'));
      assert.ok(getEl('exlib-results').innerHTML.includes('Barbell Bench Press'), 'Offline exercises remain usable during sync');

      // Reopening while sync is in flight must deduplicate (still 1 call)
      ctx.openExerciseLibraryModal();
      assert.equal(syncCalls, 1, 'Concurrent modal reopen must deduplicate in-flight sync');

      onlineCount = 800;
      resolveSync({ ok: true, offlineCount: 150, onlineCount: 800, totalCount: 950 });
      await new Promise(r => setImmediate(r));
      await new Promise(r => setImmediate(r));

      assert.equal(getEl('exlib-count-meta').textContent.includes('Syncing online exercises...'), false);
      assert.ok(getEl('exlib-count-meta').textContent.includes('800 online'));
      assert.ok(getEl('exlib-results').innerHTML.includes('Cable Fly'), 'Online exercises must auto-render after sync resolves');
    }

    // 3. Debounced automatic OpenFoodFacts search + monotonic stale-response guard + MealDB auto-discovery in js/nutrition.js
    {
      const els = new Map();
      const getEl = (id) => {
        if (!els.has(id)) els.set(id, makeInteractiveEl(id));
        return els.get(id);
      };

      const timers = [];
      let nextTimerId = 1;
      const offCalls = [];
      const offResolvers = new Map();
      const mealDbCalls = [];
      const mealDbResolvers = [];

      const ctx = createFitDashSandbox({
        fetch: async () => ({ ok: true, json: async () => ({}) }),
        setTimeout(fn, ms) {
          const id = nextTimerId++;
          timers.push({ id, fn, ms, cleared: false });
          return id;
        },
        clearTimeout(id) {
          const t = timers.find(item => item.id === id);
          if (t) t.cleared = true;
        },
        notifyAppContextChange() {},
        getNutritionDbStatus: () => ({ offlineFoodCount: 103, cachedFoodCount: 0, totalFoodCount: 103, cachedRecipeCount: 0, hydrated: true }),
        searchOfflineFoods: ({ query }) => {
          if (query && query.toLowerCase().includes('oat')) {
            return [{ id: 'offline-oats', name: 'Rolled Oats', country: 'INT', source: 'offline', kcal: 380, protein: 13, carbs: 67, fat: 7 }];
          }
          return [];
        },
        searchOpenFoodFacts: (q) => {
          offCalls.push(q);
          return new Promise(resolve => { offResolvers.set(q, resolve); });
        },
        searchMealDbRecipes: (args) => {
          mealDbCalls.push(args);
          return new Promise(resolve => { mealDbResolvers.push(resolve); });
        },
      });
      ctx.document.getElementById = getEl;
      ctx.document.createElement = (tag) => makeInteractiveEl('', tag);
      loadScripts(ctx, ['js/state.js', 'js/nutrition.js']);

      // Open Food Search modal, type "quinoa", fire debounced search, then switch to "oats" BEFORE "quinoa" resolves
      ctx.openFoodSearchModal('log');
      getEl('ndb-food-query').value = 'quinoa';
      ctx.renderFoodSearchResults();
      const t1 = timers.find(t => !t.cleared);
      assert.ok(t1 && t1.ms === 450, 'Expected 450ms debounced online food search');
      t1.fn();
      assert.deepEqual(offCalls, ['quinoa']);

      // User changes query to "oats" while "quinoa" request is still in flight
      getEl('ndb-food-query').value = 'oats';
      ctx.renderFoodSearchResults();
      const t2 = timers.filter(t => !t.cleared).pop();
      assert.ok(t2, 'Expected new debounced lookup for "oats"');
      t2.fn();
      assert.deepEqual(offCalls, ['quinoa', 'oats']);

      // Resolve newer "oats" first, then resolve stale "quinoa" later
      offResolvers.get('oats')({
        ok: true,
        items: [{ id: 'off-oats-brand', name: 'Organic Steel Cut Oats', brand: 'Quaker', country: 'INT', source: 'openfoodfacts', kcal: 375, protein: 12.5, carbs: 66, fat: 6.5 }],
      });
      await new Promise(r => setImmediate(r));
      assert.ok(getEl('ndb-food-results').innerHTML.includes('Organic Steel Cut Oats'));

      offResolvers.get('quinoa')({
        ok: true,
        items: [{ id: 'off-quinoa', name: 'Stale Quinoa Pack', country: 'INT', source: 'openfoodfacts', kcal: 368, protein: 14, carbs: 64, fat: 6 }],
      });
      await new Promise(r => setImmediate(r));
      assert.equal(getEl('ndb-food-results').innerHTML.includes('Stale Quinoa Pack'), false, 'Stale OFF response must never overwrite newer query');
      assert.ok(getEl('ndb-food-results').innerHTML.includes('Organic Steel Cut Oats'));

      // Offline mode does not schedule online food search
      ctx.navigator.onLine = false;
      const callsBeforeOffline = offCalls.length;
      getEl('ndb-food-query').value = 'salmon';
      ctx.renderFoodSearchResults();
      for (const t of timers.filter(item => !item.cleared)) t.fn();
      assert.equal(offCalls.length, callsBeforeOffline, 'Offline food search must not call searchOpenFoodFacts');

      // MealDB Explorer auto-discovers Halal starter batch when online & empty, and skips cleanly when offline
      ctx.navigator.onLine = false;
      getEl('ndb-halal-only').checked = true;
      ctx.openMealDbExplorerModal();
      assert.equal(mealDbCalls.length, 0, 'Offline MealDB explorer must not fetch online');
      ctx.closeMealDbExplorerModal();

      ctx.navigator.onLine = true;
      ctx.openMealDbExplorerModal();
      assert.equal(mealDbCalls.length, 1, 'Online MealDB explorer must auto-load initial discovery set');
      assert.equal(mealDbCalls[0].category, 'Chicken');
      assert.equal(mealDbCalls[0].halalOnly, true);
      assert.match(getEl('ndb-recipe-status').textContent, /Loading starter/i);

      mealDbResolvers[0]({
        ok: true,
        items: [{ id: 'mealdb_52795', idMeal: '52795', name: 'Chicken Handi', stub: true }],
      });
      await new Promise(r => setImmediate(r));
      assert.ok(getEl('ndb-recipe-results').innerHTML.includes('Chicken Handi'));
    }

    // 4. Static integration verification: SW v36, index.html recomp UI IDs, CSS theme parity & zero backdrop-filter
    const sw = readFileSync(join(ROOT, 'service-worker.js'), 'utf8');
    assert.match(sw, /const\s+CACHE_NAME\s*=\s*'fitdash-shell-v36'/);
    const html = readFileSync(join(ROOT, 'index.html'), 'utf8');
    for (const id of [
      'id="s-goals"', 'id="s-auto-recomp"', 'id="s-recomp-cycling"', 'id="recomp-meta-line"',
      'id="btn-auto-recomp"', 'id="btn-ai-recomp"', 'id="goals-status"', 'id="recomp-ai-status"', 'id="ai-recomp-preview"',
    ]) {
      assert.ok(html.includes(id), `index.html must include ${id}`);
    }
    const css = readFileSync(join(ROOT, 'css/style.css'), 'utf8');
    assert.equal(/backdrop-filter/i.test(css), false, 'css/style.css must have zero backdrop-filter');
    for (const cls of ['.recomp-actions', '.recomp-meta-line', '.recomp-ai-preview', '.recomp-diff-grid', '.recomp-diff-item', '.recomp-adjustments']) {
      assert.ok(css.includes(cls), `css/style.css must style ${cls}`);
    }
  });
});

describe('Nutrition Log Today — Hero Macro HUD, Meal-Slot Diary & Inline Scaling', () => {
  function setupNutritionOverhaulSandbox() {
    const els = new Map();
    const toasts = [];
    const makeRichEl = (id = '') => {
      const el = makeElementStub(id);
      const classes = new Set();
      const attrs = new Map();
      el.checked = false;
      el.classList = {
        add(...cs) { cs.forEach(c => classes.add(c)); },
        remove(...cs) { cs.forEach(c => classes.delete(c)); },
        toggle(c, force) {
          if (force === undefined) {
            if (classes.has(c)) { classes.delete(c); return false; }
            classes.add(c); return true;
          }
          if (force) classes.add(c); else classes.delete(c);
          return !!force;
        },
        contains(c) { return classes.has(c); },
      };
      el.setAttribute = (k, v) => { attrs.set(String(k), String(v)); };
      el.getAttribute = (k) => (attrs.has(String(k)) ? attrs.get(String(k)) : null);
      el.querySelector = () => null;
      el.querySelectorAll = () => [];
      return el;
    };

    const getEl = (id) => {
      if (!els.has(id)) els.set(id, makeRichEl(id));
      return els.get(id);
    };

    // Wire realistic #nut-meal-slot-picker buttons so _syncMealSlotPickerUI() can toggle active/aria-pressed
    const slotBtns = ['breakfast', 'lunch', 'dinner', 'snacks'].map(slot => {
      const btn = makeRichEl(`slot-btn-${slot}`);
      btn.dataset.mealSlot = slot;
      return btn;
    });
    const pickerEl = getEl('nut-meal-slot-picker');
    pickerEl.querySelectorAll = (sel) => (sel === '[data-meal-slot]' ? slotBtns : []);

    const ctx = createFitDashSandbox({
      setTimeout: () => 1,
      clearTimeout() {},
      setInterval: () => 1,
      clearInterval() {},
      isFavoriteFood() { return false; },
      showUndoToast(msg, undo) { toasts.push({ msg, undo }); },
      history: { state: null, pushState() {}, replaceState() {}, back() {} },
      location: { protocol: 'https:', search: '', pathname: '/', hash: '' },
      URLSearchParams,
    });
    ctx.document.getElementById = getEl;
    ctx.document.createElement = (tag) => makeRichEl(tag);
    ctx.document.querySelector = () => makeRichEl();
    ctx.document.querySelectorAll = () => [];
    ctx.window.document = ctx.document;
    ctx.window.scrollTo = () => {};

    loadScripts(ctx, [
      'js/data.js',
      'js/state.js',
      'js/progression.js',
      'js/routines.js',
      'js/workout.js',
      'js/ui.js',
      'js/nutrition-db.js',
      'js/nutrition.js',
    ]);
    ctx.showUndoToast = (msg, undo) => { toasts.push({ msg, undo }); };
    return { ctx, getEl, slotBtns, toasts };
  }

  it('renders Hero Macro HUD (SVG ring, 3 Macro Cards, date stepper, cycling pill), respects calorieDisplay, clamps date stepping to today, and keeps Today summary bars accurate while browsing past days', () => {
    const { ctx, getEl } = setupNutritionOverhaulSandbox();
    const today = ctx.getLocalDateStr();
    const yestDate = ctx.parseLocalDate(today);
    yestDate.setDate(yestDate.getDate() - 1);
    const yesterday = `${yestDate.getFullYear()}-${String(yestDate.getMonth() + 1).padStart(2, '0')}-${String(yestDate.getDate()).padStart(2, '0')}`;

    vm.runInContext(`
      userGoals = {
        calTarget: 2000,
        proteinTarget: 150,
        carbTarget: 220,
        fatTarget: 65,
        recompCycling: true,
        trainingCalTarget: 2200,
        restCalTarget: 1800,
      };
      calorieLog = {
        '${today}': [{ name: 'Today Chicken Bowl', grams: 250, calories: 1100, protein: 80, carbs: 100, fat: 25, meal: 'lunch', time: '01:00 PM' }],
        '${yesterday}': [{ name: 'Yesterday Oats', grams: 100, calories: 420, protein: 18, carbs: 64, fat: 9, meal: 'breakfast', time: '08:15 AM' }],
      };
      renderCalorieTracker();
    `, ctx);

    // 1. Hero HUD renders SVG ring + 3 Macro Cards + Date Stepper + cycling pill on today
    assert.equal(ctx.getActiveNutritionDate(), today);
    let html = getEl('cal-tracker-content').innerHTML;
    assert.ok(html.includes('class="nut-hero-hud"'));
    assert.ok(html.includes('data-cal-mode="remaining"'));
    assert.ok(html.includes('<svg class="nut-ring-svg"'));
    assert.ok(html.includes('class="nut-ring-arc"'));
    assert.ok(html.includes('stroke-dasharray='));
    assert.ok(html.includes('stroke-dashoffset='));
    assert.ok(html.includes('class="nut-macro-grid"'));
    assert.ok(html.includes('nut-macro-card is-protein'));
    assert.ok(html.includes('nut-macro-card is-carbs'));
    assert.ok(html.includes('nut-macro-card is-fat'));
    assert.ok(html.includes('class="nut-date-bar"'));
    assert.ok(html.includes('>Today<'));
    assert.ok(html.includes('onclick="shiftNutritionDate(1)" disabled'));
    assert.ok(html.includes('⚡ Training Day') || html.includes('🌙 Rest Day'));

    // 2. calorieDisplay switching updates Hero HUD cleanly (consumed & percent)
    ctx.saveUIPrefs({ calorieDisplay: 'consumed' });
    html = getEl('cal-tracker-content').innerHTML;
    assert.ok(html.includes('data-cal-mode="consumed"'));
    assert.ok(html.includes('kcal eaten'));
    assert.ok(html.includes('% of goal'));

    ctx.saveUIPrefs({ calorieDisplay: 'percent' });
    html = getEl('cal-tracker-content').innerHTML;
    assert.ok(html.includes('data-cal-mode="percent"'));
    assert.ok(html.includes('of daily goal'));
    ctx.resetUIPrefs();

    // 3. shiftNutritionDate(-1) moves to yesterday, shows Back to Today, renders yesterday's log, while top/dashboard summary bars still report Today
    const shifted = ctx.shiftNutritionDate(-1);
    assert.equal(shifted, yesterday);
    assert.equal(ctx.getActiveNutritionDate(), yesterday);
    html = getEl('cal-tracker-content').innerHTML;
    assert.ok(html.includes('>Yesterday<'));
    assert.ok(html.includes('Back to Today'));
    assert.ok(html.includes('Yesterday Oats'));
    assert.equal(html.includes('Today Chicken Bowl'), false);
    assert.equal(html.includes('onclick="shiftNutritionDate(1)" disabled'), false, 'Next day button must be enabled when viewing past day');
    assert.ok(getEl('nut-summary-text').innerHTML.includes('<strong>1100</strong>'), 'Top summary bar must keep showing Today calories');
    assert.ok(getEl('dash-nutrition-summary').innerHTML.includes('<strong class="dash-nut-eaten">1100</strong>'), 'Dashboard summary must keep showing Today calories');

    // 4. Attempting to shift into future clamps to today; resetNutritionDateToToday() returns to today
    const clamped = ctx.shiftNutritionDate(5);
    assert.equal(clamped, today);
    assert.equal(ctx.getActiveNutritionDate(), today);
    assert.equal(vm.runInContext('activeNutritionDate', ctx), null);

    ctx.shiftNutritionDate(-2);
    assert.notEqual(ctx.getActiveNutritionDate(), today);
    assert.equal(ctx.resetNutritionDateToToday(), today);
    assert.ok(getEl('cal-tracker-content').innerHTML.includes('Today Chicken Bowl'));
  });

  it('groups Meal-Slot Diary across breakfast/lunch/dinner/snacks (including legacy time-inferred items), logs to active date & slot, shows modal slot pill, and scales portions + micros inline', () => {
    const { ctx, getEl, slotBtns, toasts } = setupNutritionOverhaulSandbox();
    const today = ctx.getLocalDateStr();
    const yestDate = ctx.parseLocalDate(today);
    yestDate.setDate(yestDate.getDate() - 1);
    const yesterday = `${yestDate.getFullYear()}-${String(yestDate.getMonth() + 1).padStart(2, '0')}-${String(yestDate.getDate()).padStart(2, '0')}`;

    // 1. Time inference covers 12h & 24h formats
    assert.equal(ctx._inferMealSlotFromTime('08:15 AM'), 'breakfast');
    assert.equal(ctx._inferMealSlotFromTime('12:30 PM'), 'lunch');
    assert.equal(ctx._inferMealSlotFromTime('16:20'), 'snacks');
    assert.equal(ctx._inferMealSlotFromTime('07:45 PM'), 'dinner');
    assert.equal(ctx._inferMealSlotFromTime('11:30 PM'), 'snacks');

    // 2. Legacy entries without .meal are grouped by time alongside explicit .meal entries
    vm.runInContext(`
      calorieLog = {
        '${today}': [
          { name: 'Legacy Egg Bhuna', grams: 100, calories: 180, protein: 14, carbs: 2, fat: 12, time: '08:30 AM' },
          { name: 'Legacy Rice & Dal', grams: 200, calories: 320, protein: 12, carbs: 60, fat: 3, time: '01:15 PM' },
          { name: 'Grilled Fish Dinner', grams: 150, calories: 280, protein: 32, carbs: 4, fat: 14, meal: 'dinner', time: '08:00 PM' },
          { name: 'Afternoon Banana', grams: 100, calories: 105, protein: 1, carbs: 27, fat: 0, time: '04:00 PM' },
        ]
      };
      renderCalorieTracker();
    `, ctx);

    const html = getEl('cal-tracker-content').innerHTML;
    const bPos = html.indexOf('data-meal-slot="breakfast"');
    const lPos = html.indexOf('data-meal-slot="lunch"');
    const dPos = html.indexOf('data-meal-slot="dinner"');
    const sPos = html.indexOf('data-meal-slot="snacks"');
    assert.ok(bPos > 0 && lPos > bPos && dPos > lPos && sPos > dPos, 'Expected Breakfast -> Lunch -> Dinner -> Snacks slot order');
    assert.ok(html.slice(bPos, lPos).includes('Legacy Egg Bhuna'));
    assert.ok(html.slice(lPos, dPos).includes('Legacy Rice &amp; Dal'));
    assert.ok(html.slice(dPos, sPos).includes('Grilled Fish Dinner'));
    assert.ok(html.slice(sPos).includes('Afternoon Banana'));

    // 3. openMealSlotAdd syncs #nut-meal-slot-picker and shows "Logging to <Slot>" pill in Food Search modal
    ctx.openMealSlotAdd('dinner');
    assert.equal(ctx.getActiveMealSlot(), 'dinner');
    assert.equal(slotBtns.find(b => b.dataset.mealSlot === 'dinner').classList.contains('active'), true);
    assert.equal(slotBtns.find(b => b.dataset.mealSlot === 'dinner').getAttribute('aria-pressed'), 'true');
    assert.equal(slotBtns.find(b => b.dataset.mealSlot === 'breakfast').classList.contains('active'), false);
    assert.equal(getEl('ndb-food-slot-pill').hidden, false);
    assert.ok(getEl('ndb-food-slot-pill').textContent.includes('Logging to Dinner'));

    // 4. addFoodEntry logs to active date (yesterday) & active slot (dinner)
    ctx.shiftNutritionDate(-1);
    const added = JSON.parse(JSON.stringify(ctx.addFoodEntry(
      'Spinach Chicken Bowl',
      100,
      200,
      30,
      10,
      4,
      'offline-db',
      'INT',
      { micros: { fiber_g: 4, sodium_mg: 300, potassium_mg: 500, iron_mg: 3, vitamin_c_mg: 20 } }
    )));
    assert.equal(added.date, yesterday);
    assert.equal(added.entry.meal, 'dinner');
    assert.equal(vm.runInContext(`calorieLog['${yesterday}'].length`, ctx), 1);

    // 5. Inline portion edit opens without window.prompt() and proportionally scales calories, macros, and micros
    let promptCalled = false;
    ctx.prompt = () => { promptCalled = true; return '999'; };
    assert.equal(ctx.openInlinePortionEdit(0, yesterday), true);
    assert.equal(promptCalled, false, 'Inline portion edit must never call window.prompt()');
    assert.ok(getEl('cal-tracker-content').innerHTML.includes('id="nut-inline-grams-input"'));
    assert.ok(getEl('cal-tracker-content').innerHTML.includes('class="nut-inline-edit"'));

    getEl('nut-inline-grams-input').value = '250';
    assert.equal(ctx.saveInlinePortionEdit(0, yesterday), true);
    const scaled = JSON.parse(JSON.stringify(vm.runInContext(`calorieLog['${yesterday}'][0]`, ctx)));
    assert.equal(scaled.grams, 250);
    assert.equal(scaled.calories, 500);
    assert.equal(scaled.protein, 75);
    assert.equal(scaled.carbs, 25);
    assert.equal(scaled.fat, 10);
    assert.equal(scaled.micros.fiber_g, 10);
    assert.equal(scaled.micros.sodium_mg, 750);
    assert.equal(scaled.micros.iron_mg, 7.5);
    assert.equal(scaled.micros.vitamin_c_mg, 50);
    const persisted = JSON.parse(ctx.localStorage.getItem('fitdash_calorie_log'));
    assert.equal(persisted[yesterday][0].grams, 250);
    assert.equal(persisted[yesterday][0].calories, 500);

    // 6. Zero-gram entry updates grams cleanly without NaN/Infinity
    ctx.addFoodEntry('Mystery Snack', 0, 140, 4, 20, 5, 'manual', 'INT', { meal: 'snacks' });
    assert.equal(ctx.openInlinePortionEdit(1, yesterday), true);
    getEl('nut-inline-grams-input').value = '80';
    assert.equal(ctx.saveInlinePortionEdit(1, yesterday), true);
    const zeroScaled = JSON.parse(JSON.stringify(vm.runInContext(`calorieLog['${yesterday}'][1]`, ctx)));
    assert.equal(zeroScaled.grams, 80);
    assert.equal(zeroScaled.calories, 140);
    assert.equal(Number.isFinite(zeroScaled.protein), true);

    // 7. deleteFoodEntry(idx, dateKey) deletes on target date and undo restores it cleanly
    const toastCountBefore = toasts.length;
    ctx.deleteFoodEntry(1, yesterday);
    assert.equal(vm.runInContext(`calorieLog['${yesterday}'].length`, ctx), 1);
    assert.equal(toasts.length, toastCountBefore + 1);
    toasts[toasts.length - 1].undo();
    assert.equal(vm.runInContext(`calorieLog['${yesterday}'].length`, ctx), 2);
  });

  it('orders #cal-tracker-content before #nut-quick-dock in index.html, preserves all required Nutrition IDs, and enforces zero backdrop-filter & full theme CSS parity', () => {
    const html = readFileSync(join(ROOT, 'index.html'), 'utf8');
    const tabLogStart = html.indexOf('<div id="nut-tab-log"');
    const tabRecipesStart = html.indexOf('<div id="nut-tab-recipes"');
    assert.ok(tabLogStart > 0 && tabRecipesStart > tabLogStart);
    const tabLog = html.slice(tabLogStart, tabRecipesStart);

    const primaryPos = tabLog.indexOf('class="nut-log-primary"');
    const trackerPos = tabLog.indexOf('id="cal-tracker-content"');
    const dockPos = tabLog.indexOf('id="nut-quick-dock"');
    const slotPickerPos = tabLog.indexOf('id="nut-meal-slot-picker"');
    assert.ok(primaryPos > 0 && trackerPos > primaryPos && dockPos > trackerPos, '#cal-tracker-content (.nut-log-primary) must render above #nut-quick-dock');
    assert.ok(slotPickerPos > dockPos, '#nut-meal-slot-picker must live inside #nut-quick-dock');
    assert.equal(tabLog.includes("Today's Summary &amp; Log"), false, 'Redundant outer "Today\'s Summary & Log" heading should be removed');

    const requiredIds = [
      'nut-summary-bar', 'nut-summary-text', 'nut-ai-status-pill', 'nut-customize-btn',
      'cal-tracker-content', 'nut-quick-dock', 'nut-meal-slot-picker',
      'open-food-search-btn', 'food-name-input', 'food-grams-input', 'food-log-btn',
      'quick-food-picker', 'nut-log-ai-hint', 'label-form',
    ];
    for (const id of requiredIds) {
      assert.ok(html.includes(`id="${id}"`), `index.html must preserve id="${id}"`);
    }

    const css = readFileSync(join(ROOT, 'css/style.css'), 'utf8');
    assert.equal(/backdrop-filter/i.test(css), false, 'css/style.css must have zero backdrop-filter');
    for (const sel of [
      '.nut-hero-hud', '.nut-date-bar', '.nut-date-btn', '.nut-ring-wrap', '.nut-ring-svg',
      '.nut-ring-center', '.nut-hero-actions', '.nut-macro-grid', '.nut-macro-card',
      '.nut-macro-card.is-protein', '.nut-macro-card.is-carbs', '.nut-macro-card.is-fat',
      '.nut-diary-slots', '.nut-meal-slot', '.nut-meal-slot-head', '.nut-meal-add-btn',
      '.nut-inline-edit', '.nut-slot-picker', '.nut-quick-dock',
      '[data-pref-quick-picker="off"]', '[data-pref-more-tools="off"]',
      '[data-theme="light"] .nut-hero-hud', '[data-wallpaper="on"] .nut-hero-hud',
      '[data-density="compact"] .nut-hero-hud',
    ]) {
      assert.ok(css.includes(sel), `css/style.css must contain ${sel}`);
    }
  });

  it('upgrades Dashboard Nutrition card with 54x54 SVG ring, calorieDisplay parity, and recompCycling badge', () => {
    const { ctx, getEl } = setupNutritionOverhaulSandbox();
    const today = ctx.getLocalDateStr();

    vm.runInContext(`
      userGoals = { calTarget: 2000, proteinTarget: 150, carbTarget: 200, fatTarget: 60, recompCycling: false };
      calorieLog = { '${today}': [{ name: 'Chicken Bowl', grams: 250, calories: 1200, protein: 90, carbs: 110, fat: 30 }] };
      renderDashboardNutritionSummary();
    `, ctx);

    const dashEl = getEl('dash-nutrition-summary');
    assert.equal(dashEl.dataset.calMode, 'remaining');
    assert.equal(dashEl.getAttribute('data-cal-mode'), 'remaining');
    assert.ok(dashEl.innerHTML.includes('class="dash-nut-top"'));
    assert.ok(dashEl.innerHTML.includes('class="dash-nut-ring-wrap"'));
    assert.ok(dashEl.innerHTML.includes('<svg class="dash-nut-ring-svg" viewBox="0 0 54 54"'));
    assert.ok(dashEl.innerHTML.includes('class="dash-nut-ring-track"'));
    assert.ok(dashEl.innerHTML.includes('class="dash-nut-ring-arc"'));
    assert.ok(dashEl.innerHTML.includes('class="dash-nut-ring-pct">60%<'));
    assert.equal(dashEl.innerHTML.includes('dash-nut-cycling'), false, 'Cycling badge must be hidden when recompCycling is false');

    // Switch through consumed and percent calorieDisplay modes
    ctx.saveUIPrefs({ calorieDisplay: 'consumed' });
    assert.equal(dashEl.getAttribute('data-cal-mode'), 'consumed');
    assert.ok(dashEl.innerHTML.includes('<svg class="dash-nut-ring-svg"'));
    assert.ok(dashEl.innerHTML.includes('60% of goal'));

    ctx.saveUIPrefs({ calorieDisplay: 'percent' });
    assert.equal(dashEl.getAttribute('data-cal-mode'), 'percent');
    assert.ok(dashEl.innerHTML.includes('<strong class="dash-nut-eaten">60%</strong>'));
    ctx.resetUIPrefs();

    // Enable recompCycling with valid training/rest targets -> shows ⚡ Training or 🌙 Rest badge
    vm.runInContext(`
      userGoals.recompCycling = true;
      userGoals.trainingCalTarget = 2300;
      userGoals.restCalTarget = 1900;
      renderDashboardNutritionSummary();
    `, ctx);
    assert.ok(dashEl.innerHTML.includes('dash-nut-cycling'));
    assert.ok(dashEl.innerHTML.includes('⚡ Training') || dashEl.innerHTML.includes('🌙 Rest'));
  });

  it('renders #hv-slot-tabs with live counts and filters HV recipe sections via setHVSlotFilter()', () => {
    const { ctx, getEl } = setupNutritionOverhaulSandbox();
    vm.runInContext(`
      userGoals.cuisinePref = 'both';
      localStorage.removeItem('fitdash_nutrition_prefs');
      setHVSlotFilter('all');
    `, ctx);

    const hvEl = getEl('hv-recipes');
    assert.ok(hvEl.innerHTML.includes('id="hv-slot-tabs"'));
    assert.ok(hvEl.innerHTML.includes('class="hv-recipe-grid"'));
    for (const slot of ['all', 'breakfast', 'lunch', 'dinner', 'snacks']) {
      assert.ok(hvEl.innerHTML.includes(`data-hv-slot="${slot}"`), `Expected slot tab for ${slot}`);
    }
    for (const sec of ['breakfast', 'lunch', 'dinner', 'snacks']) {
      assert.ok(hvEl.innerHTML.includes(`data-hv-section="${sec}"`), `Expected section ${sec} when filter=all`);
    }

    // Filter to breakfast only
    assert.equal(ctx.setHVSlotFilter('breakfast'), 'breakfast');
    assert.ok(hvEl.innerHTML.includes('data-hv-section="breakfast"'));
    assert.equal(hvEl.innerHTML.includes('data-hv-section="lunch"'), false);
    assert.equal(hvEl.innerHTML.includes('data-hv-section="dinner"'), false);
    assert.equal(hvEl.innerHTML.includes('data-hv-section="snacks"'), false);
    assert.ok(hvEl.innerHTML.includes('hv-slot-tab active" data-hv-slot="breakfast"'));

    // Filter to snacks (maps to HV_RECIPES slot='snack')
    assert.equal(ctx.setHVSlotFilter('snacks'), 'snacks');
    assert.ok(hvEl.innerHTML.includes('data-hv-section="snacks"'));
    assert.equal(hvEl.innerHTML.includes('data-hv-section="breakfast"'), false);
    assert.ok(hvEl.innerHTML.includes('hv-portion-sn-'));

    // Reset back to all
    assert.equal(ctx.setHVSlotFilter('all'), 'all');
    assert.ok(hvEl.innerHTML.includes('data-hv-section="breakfast"'));
    assert.ok(hvEl.innerHTML.includes('data-hv-section="lunch"'));
    assert.ok(hvEl.innerHTML.includes('data-hv-section="dinner"'));
    assert.ok(hvEl.innerHTML.includes('data-hv-section="snacks"'));
  });

  it('upgrades renderIngredientBuilder() with .ib-live-banner and collapsible #ib-custom-collapse while preserving all existing IDs, open state, and live totals', () => {
    const { ctx, getEl } = setupNutritionOverhaulSandbox();
    vm.runInContext(`
      ingredientBuilder = { name: '', items: [], aiMicros: null };
      savedRecipes = [{ name: 'Power Bowl', items: [{ name: 'Chicken breast', grams: 150, calories: 248, protein: 46, carbs: 0, fat: 5 }] }];
      renderIngredientBuilder();
    `, ctx);

    const ibEl = getEl('ingredient-builder');
    let html = ibEl.innerHTML;
    assert.ok(html.includes('class="ib-studio"'));
    assert.ok(html.includes('class="ib-live-banner"'));
    assert.ok(html.includes('class="ib-pick-bar"'));
    assert.ok(html.includes('id="ib-custom-collapse"'));
    assert.ok(html.includes('class="ib-footer-bar"'));
    assert.ok(html.includes('class="ib-saved-grid"'));
    assert.ok(html.includes('class="ib-saved-card"'));
    assert.equal(html.includes('id="ib-ai-eval-btn"'), false, 'Empty dish must hide #ib-ai-eval-btn');
    assert.equal(/<details[^>]*id="ib-custom-collapse"[^>]*\bopen\b/.test(html), false, '#ib-custom-collapse must start collapsed');

    for (const id of [
      'ingredient-select', 'ingredient-grams', 'custom-ingredient-name',
      'custom-ingredient-kcal', 'custom-ingredient-protein', 'custom-ingredient-carbs',
      'custom-ingredient-fat', 'dish-name', 'ib-ai-status',
    ]) {
      assert.ok(html.includes(`id="${id}"`), `renderIngredientBuilder must preserve id="${id}"`);
    }

    // Open #ib-custom-collapse, add an item, and verify live banner totals + preserved open state + #ib-ai-eval-btn
    getEl('ib-custom-collapse').open = true;
    vm.runInContext(`
      ingredientBuilder.items.push(
        { name: 'Chicken breast', grams: 200, calories: 330, protein: 62, carbs: 0, fat: 7 },
        { name: 'Basmati rice', grams: 150, calories: 195, protein: 4, carbs: 42, fat: 0.5 }
      );
      renderIngredientBuilder();
    `, ctx);

    html = ibEl.innerHTML;
    assert.ok(html.includes('525 kcal'), 'Live banner must total calories');
    assert.ok(html.includes('350g · 2 ingredients'), 'Live banner must total grams & ingredient count');
    assert.ok(html.includes('P 66g') && html.includes('C 42g') && html.includes('F 8g'));
    assert.ok(html.includes('class="ib-chips-grid"') && html.includes('class="ib-chip-card"'));
    assert.ok(html.includes('id="ib-ai-eval-btn"'));
    assert.equal(/<details[^>]*id="ib-custom-collapse"[^>]*\bopen\b/.test(html), true, '#ib-custom-collapse must stay open across re-renders when opened');
  });

  it('silently resets activeNutritionDate on showPage(dashboard), anchors Hero Set goal to s-goals, preserves collapse open states in renderCalorieTracker(), and bumps SW v36 + Step 2 CSS parity', () => {
    const { ctx, getEl } = setupNutritionOverhaulSandbox();
    const today = ctx.getLocalDateStr();

    // 1. showPage('dashboard') resets activeNutritionDate silently while showPage('nutrition') keeps it
    ctx.shiftNutritionDate(-1);
    assert.notEqual(ctx.getActiveNutritionDate(), today);
    ctx.showPage('nutrition');
    assert.notEqual(ctx.getActiveNutritionDate(), today, 'Switching to nutrition must preserve viewed date');
    ctx.showPage('dashboard');
    assert.equal(ctx.getActiveNutritionDate(), today, 'Leaving nutrition via showPage(dashboard) must silently reset activeNutritionDate to today');
    assert.equal(vm.runInContext('activeNutritionDate', ctx), null);

    // 2. _renderHeroMacroCard Set goal button targets anchor: 's-goals'
    const cardNoGoal = ctx._renderHeroMacroCard('carbs', 'Carbs', 50, null, { sharePct: 40 });
    assert.ok(cardNoGoal.includes("openSettingsTab('profile',{anchor:'s-goals'})"), 'Set goal button must deep-link to s-goals');

    // 3. #nut-quick-foods-collapse and #nut-micro-all-collapse preserve open state across renderCalorieTracker()
    vm.runInContext(`
      userGoals = { calTarget: 2000, cuisinePref: 'both' };
      calorieLog['${today}'] = [{ name: 'Oats', grams: 80, calories: 300, protein: 10, carbs: 54, fat: 5 }];
      micronutrientLog['${today}'] = {
        fiber_g: 8, sodium_mg: 200, potassium_mg: 400, calcium_mg: 100, iron_mg: 2,
        magnesium_mg: 80, zinc_mg: 2, phosphorus_mg: 200, folate_mcg: 40, vitamin_a_mcg: 20,
        vitamin_c_mg: 5, vitamin_d_mcg: 1, vitamin_e_mg: 1, vitamin_k_mcg: 2, vitamin_b12_mcg: 0.4,
      };
      renderCalorieTracker();
    `, ctx);
    let trackerHtml = getEl('cal-tracker-content').innerHTML;
    assert.equal(/<details[^>]*id="nut-quick-foods-collapse"[^>]*\bopen\b/.test(trackerHtml), false);
    assert.equal(/<details[^>]*id="nut-micro-all-collapse"[^>]*\bopen\b/.test(trackerHtml), false);

    getEl('nut-quick-foods-collapse').open = true;
    getEl('nut-micro-all-collapse').open = true;
    ctx.renderCalorieTracker();
    trackerHtml = getEl('cal-tracker-content').innerHTML;
    assert.equal(/<details[^>]*id="nut-quick-foods-collapse"[^>]*\bopen\b/.test(trackerHtml), true, '#nut-quick-foods-collapse must remain open across re-renders');
    assert.equal(/<details[^>]*id="nut-micro-all-collapse"[^>]*\bopen\b/.test(trackerHtml), true, '#nut-micro-all-collapse must remain open across re-renders');
    assert.equal(getEl('nut-quick-foods-collapse').open, true);
    assert.equal(getEl('nut-micro-all-collapse').open, true);

    // 4. SW v36 and Step 2 CSS selectors + zero backdrop-filter
    const sw = readFileSync(join(ROOT, 'service-worker.js'), 'utf8');
    assert.match(sw, /const\s+CACHE_NAME\s*=\s*'fitdash-shell-v36'/);
    const css = readFileSync(join(ROOT, 'css/style.css'), 'utf8');
    assert.equal(/backdrop-filter/i.test(css), false, 'css/style.css must have zero backdrop-filter');
    for (const sel of [
      '.dash-nut-top', '.dash-nut-ring-wrap', '.dash-nut-ring-svg', '.dash-nut-ring-track',
      '.dash-nut-ring-arc', '.dash-nut-ring-pct', '.hv-slot-tabs', '.hv-slot-tab',
      '.hv-recipe-grid', '.ib-studio', '.ib-head', '.ib-live-banner', '.ib-pick-bar',
      '.ib-custom-collapse', '.ib-chips-grid', '.ib-chip-card', '.ib-footer-bar',
      '.ib-saved-grid', '.ib-saved-card',
    ]) {
      assert.ok(css.includes(sel), `css/style.css must style ${sel}`);
    }
  });

  it('turns Dish Builder into a multi-ingredient Mixing Bowl with 1-tap staples, inline gram scaling, servings splitter, custom-gram fallback, and auto-width .btn-red (SW v36)', () => {
    const { ctx, getEl } = setupNutritionOverhaulSandbox();
    const today = ctx.getLocalDateStr();
    vm.runInContext(`
      calorieLog = { '${today}': [] };
      savedRecipes = [];
      clearIngredientBuilder();
    `, ctx);

    const ibEl = getEl('ingredient-builder');
    assert.equal(ibEl.innerHTML.includes('Build a dish from ingredients'), false, 'Duplicate inner title must be removed');
    assert.ok(ibEl.innerHTML.includes('class="ib-top-row"'));
    assert.ok(ibEl.innerHTML.includes('class="ib-staples-row"'));
    assert.ok(ibEl.innerHTML.includes('id="ib-servings"'));
    assert.ok(ibEl.innerHTML.includes('id="custom-ingredient-grams"'));

    // 1. Stacking multiple ingredients via quickAddPresetIngredient + addIngredientToDish('preset') does NOT auto-name "<first> dish"
    const first = ctx.quickAddPresetIngredient('Basmati rice', 150);
    assert.ok(first && first.name === 'Basmati rice');
    assert.equal(vm.runInContext('ingredientBuilder.name', ctx), '', 'Adding first ingredient must not auto-name dish "<first> dish"');

    getEl('ingredient-select').value = 'Chicken breast';
    getEl('ingredient-grams').value = '200';
    ctx.addIngredientToDish('preset');
    assert.equal(vm.runInContext('ingredientBuilder.name', ctx), '');
    assert.equal(vm.runInContext('ingredientBuilder.items.length', ctx), 2);
    // Basmati rice 150g = 195 kcal, 3.6p, 42c, 0.45f; Chicken breast 200g = 330 kcal, 62p, 0c, 7.2f -> total 525 kcal, 350g
    assert.ok(ibEl.innerHTML.includes('525 kcal'));
    assert.ok(ibEl.innerHTML.includes('350g · 2 ingredients'));
    assert.ok(ibEl.innerHTML.includes('class="settings-input ib-item-grams"'));

    // Typing a dish name via setIngredientDishName persists across further additions
    ctx.setIngredientDishName('High-Protein Rice Bowl');
    ctx.quickAddPresetIngredient('Spinach', 100);
    assert.equal(vm.runInContext('ingredientBuilder.name', ctx), 'High-Protein Rice Bowl');
    assert.equal(vm.runInContext('ingredientBuilder.items.length', ctx), 3);

    // 2. updateDishIngredientGrams() proportionally scales calories, macros, and micros inline and invalidates aiMicros
    vm.runInContext(`
      ingredientBuilder.items[0].micros = { fiber_g: 2, iron_mg: 1.5, potassium_mg: 120 };
      ingredientBuilder.aiMicros = { fiber_g: 99 };
    `, ctx);
    assert.equal(ctx.updateDishIngredientGrams(0, 300), true);
    const scaledItem = JSON.parse(JSON.stringify(vm.runInContext('ingredientBuilder.items[0]', ctx)));
    assert.equal(scaledItem.grams, 300);
    assert.equal(scaledItem.calories, 390);
    assert.equal(scaledItem.protein, 7.2);
    assert.equal(scaledItem.carbs, 84);
    assert.equal(scaledItem.fat, 0.9);
    assert.equal(scaledItem.micros.fiber_g, 4);
    assert.equal(scaledItem.micros.iron_mg, 3);
    assert.equal(scaledItem.micros.potassium_mg, 240);
    assert.equal(vm.runInContext('ingredientBuilder.aiMicros', ctx), null, 'Inline gram update must invalidate stale aiMicros');

    // 3. Servings splitter (clamped 1..20) renders per-serving split and logs 1 serving vs full dish
    assert.equal(ctx.setIngredientDishServings(25), 20);
    assert.equal(ctx.setIngredientDishServings(0), 1);
    assert.equal(ctx.setIngredientDishServings(2), 2);
    assert.equal(ctx.stepIngredientDishServings(1), 3);
    assert.equal(ctx.stepIngredientDishServings(-1), 2);
    assert.ok(ibEl.innerHTML.includes('class="ib-per-serving-row"'));
    assert.ok(ibEl.innerHTML.includes('Per serving (1/2):'));
    assert.ok(ibEl.innerHTML.includes('Log 1 serving'));
    assert.ok(ibEl.innerHTML.includes('Log full dish'));

    // Save recipe preserves servings and loadSavedRecipe restores it (legacy recipe without servings defaults to 1)
    getEl('dish-name').value = 'High-Protein Rice Bowl';
    ctx.saveCurrentRecipe();
    assert.equal(vm.runInContext('savedRecipes[0].servings', ctx), 2);
    vm.runInContext(`savedRecipes.push({ name: 'Legacy Recipe', items: [{ name: 'Egg', grams: 100, calories: 155, protein: 13, carbs: 1, fat: 11 }] });`, ctx);
    ctx.loadSavedRecipe(1);
    assert.equal(vm.runInContext('ingredientBuilder.servings', ctx), 1);
    ctx.loadSavedRecipe(0);
    assert.equal(vm.runInContext('ingredientBuilder.servings', ctx), 2);

    // Log 1 serving -> divides grams, calories, macros, and micros by 2 and appends (1/2 srv)
    // Total dish: Rice 300g (390 kcal, 7.2p, 84c, 0.9f, fiber 4, iron 3) + Chicken 200g (330 kcal, 62p, 0c, 7.2f) + Spinach 100g (23 kcal, 2.9p, 3.6c, 0.4f)
    // Total = 600g, 743 kcal, 72.1p, 87.6c, 8.5f -> 1/2 = 300g, 372 kcal, 36p, 44c, 4f, fiber 2, iron 1.5
    getEl('dish-name').value = 'High-Protein Rice Bowl';
    ctx.createIngredientDish();
    const firstLog = JSON.parse(JSON.stringify(vm.runInContext(`calorieLog['${today}'][0]`, ctx)));
    assert.equal(firstLog.name, 'High-Protein Rice Bowl (1/2 srv)');
    assert.equal(firstLog.grams, 300);
    assert.equal(firstLog.calories, 372);
    assert.equal(firstLog.protein, 36);
    assert.equal(firstLog.carbs, 44);
    assert.equal(firstLog.fat, 4);
    assert.equal(firstLog.micros.fiber_g, 2);
    assert.equal(firstLog.micros.iron_mg, 1.5);
    assert.equal(vm.runInContext('ingredientBuilder.servings', ctx), 1, 'clearIngredientBuilder must reset servings to 1');

    // Log full dish with { logAll: true } logs full totals even when servings === 2 (and auto-builds clean multi-ingredient name when dish-name is blank)
    ctx.loadSavedRecipe(0);
    vm.runInContext(`ingredientBuilder.name = '';`, ctx);
    getEl('dish-name').value = '';
    ctx.createIngredientDish({ logAll: true });
    const fullLog = JSON.parse(JSON.stringify(vm.runInContext(`calorieLog['${today}'][1]`, ctx)));
    assert.equal(fullLog.name, 'Basmati rice + Chicken breast');
    assert.equal(fullLog.grams, 600);
    assert.equal(fullLog.calories, 743);
    assert.equal(fullLog.protein, 72);
    assert.equal(fullLog.micros.fiber_g, 4);

    // 4. Custom ingredient honors #custom-ingredient-grams when set, falls back to #ingredient-grams when blank, and clears #custom-ingredient-grams
    getEl('custom-ingredient-name').value = 'Paneer';
    getEl('custom-ingredient-grams').value = '75';
    getEl('custom-ingredient-kcal').value = '265';
    getEl('custom-ingredient-protein').value = '18';
    getEl('custom-ingredient-carbs').value = '2';
    getEl('custom-ingredient-fat').value = '20';
    getEl('ingredient-grams').value = '150';
    ctx.addIngredientToDish('custom');
    const custom1 = JSON.parse(JSON.stringify(vm.runInContext('ingredientBuilder.items[0]', ctx)));
    assert.equal(custom1.name, 'Paneer');
    assert.equal(custom1.grams, 75);
    assert.equal(Math.round(custom1.calories), 199);
    assert.equal(getEl('custom-ingredient-grams').value, '', '#custom-ingredient-grams must clear after add');

    getEl('custom-ingredient-name').value = 'Olive Oil';
    getEl('custom-ingredient-grams').value = '';
    getEl('ingredient-grams').value = '15';
    getEl('custom-ingredient-kcal').value = '884';
    getEl('custom-ingredient-protein').value = '0';
    getEl('custom-ingredient-carbs').value = '0';
    getEl('custom-ingredient-fat').value = '100';
    ctx.addIngredientToDish('custom');
    const custom2 = JSON.parse(JSON.stringify(vm.runInContext('ingredientBuilder.items[1]', ctx)));
    assert.equal(custom2.name, 'Olive Oil');
    assert.equal(custom2.grams, 15);
    assert.equal(Math.round(custom2.calories), 133);

    // 5. CSS scopes .ib-studio .btn-red to width: auto, includes Mixing Bowl selectors, zero backdrop-filter, and SW v36
    const sw = readFileSync(join(ROOT, 'service-worker.js'), 'utf8');
    assert.match(sw, /const\s+CACHE_NAME\s*=\s*'fitdash-shell-v36'/);
    const css = readFileSync(join(ROOT, 'css/style.css'), 'utf8');
    assert.equal(/backdrop-filter/i.test(css), false, 'css/style.css must have zero backdrop-filter');
    assert.match(css, /\.ib-studio\s+\.btn-red\s*\{[^}]*width\s*:\s*auto\b/);
    for (const sel of [
      '.ib-top-row', '.ib-servings-ctrl', '.ib-servings-btn', '.ib-servings-input',
      '.ib-per-serving-row', '.ib-bowl-section', '.ib-item-grams-wrap', '.ib-item-grams',
      '.ib-staples-row', '.ib-staple-chip', '.ib-custom-row-main', '.ib-custom-macros-grid',
      '.ib-field', '.ib-field-label',
    ]) {
      assert.ok(css.includes(sel), `css/style.css must style ${sel}`);
    }
  });
});

describe('SW v36 Hardening — Sync, Encrypted Backup, Validation, AI Markdown & IDB Hydration', () => {
  function makeSeparateStorage() {
    const map = new Map();
    return {
      get length() { return map.size; },
      key(i) { return [...map.keys()][i] ?? null; },
      getItem(k) { return map.has(k) ? map.get(k) : null; },
      setItem(k, v) { map.set(String(k), String(v)); },
      removeItem(k) { map.delete(String(k)); },
      clear() { map.clear(); },
      _map: map,
    };
  }

  it('persists native OAuth state in localStorage across WebView cold-starts and wipes fitdash_*, Health Connect keys, and IndexedDB stores safely', async () => {
    const ls = makeSeparateStorage();
    const ss = makeSeparateStorage();

    // 1. Create native OAuth state in session A -> persisted in localStorage, not sessionStorage
    const ctxA = createFitDashSandbox({ localStorage: ls, sessionStorage: ss });
    ctxA.window.localStorage = ls;
    ctxA.window.sessionStorage = ss;
    loadScripts(ctxA, ['js/state.js', 'js/firebase-sync.js']);

    const created = ctxA._createNativeAuthState('signin');
    assert.ok(ls.getItem('fitdash_native_auth_state'), 'Native OAuth state must persist in localStorage');
    assert.equal(ss.getItem('fitdash_native_auth_state'), null, 'sessionStorage should not hold duplicate copy when localStorage succeeds');

    // 2. Cold-start simulation: fresh VM context (empty memory & empty sessionStorage) sharing localStorage
    const ssCold = makeSeparateStorage();
    const ctxB = createFitDashSandbox({ localStorage: ls, sessionStorage: ssCold });
    ctxB.window.localStorage = ls;
    ctxB.window.sessionStorage = ssCold;
    loadScripts(ctxB, ['js/state.js', 'js/firebase-sync.js']);

    const consumed = ctxB._consumeNativeAuthState(created.state);
    assert.ok(consumed && consumed.state === created.state && consumed.mode === 'signin', 'Cold-start context must consume pending OAuth state from localStorage');
    assert.equal(ls.getItem('fitdash_native_auth_state'), null, 'Consuming state must clear localStorage');

    // 3. Legacy sessionStorage fallback still works and clears sessionStorage on consume
    ssCold.setItem('fitdash_native_auth_state', JSON.stringify({ state: 'legacy_nonce_1234567890abcdef', mode: 'signin', createdAt: Date.now() }));
    const consumedLegacy = ctxB._consumeNativeAuthState('legacy_nonce_1234567890abcdef');
    assert.ok(consumedLegacy && consumedLegacy.state === 'legacy_nonce_1234567890abcdef');
    assert.equal(ssCold.getItem('fitdash_native_auth_state'), null);

    // 4. _wipeLocalCachesAndHealth clears fitdash_* + Health Connect + auth state + IDB stores without hanging
    const deletedDbs = [];
    const mockIndexedDB = {
      deleteDatabase(name) {
        deletedDbs.push(name);
        const req = {};
        if (name === 'reprix_nutrition_db') {
          setTimeout(() => { if (typeof req.onblocked === 'function') req.onblocked(); }, 5);
        } else {
          setTimeout(() => { if (typeof req.onsuccess === 'function') req.onsuccess(); }, 5);
        }
        return req;
      },
    };
    const lsWipe = makeSeparateStorage();
    const ssWipe = makeSeparateStorage();
    lsWipe.setItem('fitdash_sessions', '[{"id":1}]');
    lsWipe.setItem('fitdash_health_meta', '{"connected":true}');
    lsWipe.setItem('fitdash_health_daily', '{"2026-07-30":{"steps":9000}}');
    lsWipe.setItem('fitdash_health_custom', '1');
    lsWipe.setItem('fitdash_native_auth_state', '{"state":"abc"}');
    lsWipe.setItem('fitdash_ai_config', '{"key":"secret"}');
    lsWipe.setItem('fitdash_firebase_config', '{"projectId":"reprix-41390"}');
    lsWipe.setItem('fitdash_theme', '"dark"');
    lsWipe.setItem('unrelated_key', 'keep');
    ssWipe.setItem('fitdash_native_auth_state', '{"state":"abc"}');

    const ctxWipe = createFitDashSandbox({
      localStorage: lsWipe,
      sessionStorage: ssWipe,
      indexedDB: mockIndexedDB,
    });
    ctxWipe.window.localStorage = lsWipe;
    ctxWipe.window.sessionStorage = ssWipe;
    ctxWipe.window.indexedDB = mockIndexedDB;
    loadScripts(ctxWipe, ['js/state.js', 'js/firebase-sync.js']);

    await ctxWipe._wipeLocalCachesAndHealth();
    assert.equal(lsWipe.getItem('fitdash_sessions'), null);
    assert.equal(lsWipe.getItem('fitdash_health_meta'), null);
    assert.equal(lsWipe.getItem('fitdash_health_daily'), null);
    assert.equal(lsWipe.getItem('fitdash_health_custom'), null);
    assert.equal(lsWipe.getItem('fitdash_native_auth_state'), null);
    assert.equal(lsWipe.getItem('fitdash_ai_config'), null);
    assert.equal(ssWipe.getItem('fitdash_native_auth_state'), null);
    assert.equal(lsWipe.getItem('fitdash_firebase_config'), '{"projectId":"reprix-41390"}');
    assert.equal(lsWipe.getItem('fitdash_theme'), '"dark"');
    assert.equal(lsWipe.getItem('unrelated_key'), 'keep');
    assert.ok(deletedDbs.includes('reprix_exercise_db'), 'Local wipe must delete reprix_exercise_db');
    assert.ok(deletedDbs.includes('reprix_nutrition_db'), 'Local wipe must delete reprix_nutrition_db');
    assert.ok(deletedDbs.includes('fitdash_ai_chats_v1'), 'Local wipe must delete fitdash_ai_chats_v1');

    // Missing indexedDB must resolve cleanly without throwing
    const ctxNoIdb = createFitDashSandbox({ localStorage: makeSeparateStorage(), sessionStorage: makeSeparateStorage() });
    loadScripts(ctxNoIdb, ['js/state.js', 'js/firebase-sync.js']);
    await ctxNoIdb._wipeLocalCachesAndHealth();
  });

  it('hardens safeLoad() shape validation, parseLocalDate() non-string guards, mobileLogFood() routing, and Health Connect 500-entry cardio cap', () => {
    const timers = [];
    const routed = [];
    let scrolled = 0;
    let focused = 0;
    const foodInput = makeElementStub('food-name-input');
    foodInput.scrollIntoView = () => { scrolled++; };
    foodInput.focus = () => { focused++; };

    const ctx = createFitDashSandbox({
      setTimeout(fn) { timers.push(fn); return timers.length; },
      openNutritionTab(tab) { routed.push(['openNutritionTab', tab]); return tab; },
      showPage(page) { routed.push(['showPage', page]); },
    });
    ctx.document.getElementById = (id) => (id === 'food-name-input' ? foodInput : makeElementStub(id));
    loadScripts(ctx, ['js/state.js', 'js/health-sync.js']);

    // 1. safeLoad() rejects corrupted shape mismatches and removes bad keys
    ctx.localStorage.setItem('fitdash_bad_arr', JSON.stringify({ not: 'an-array' }));
    assert.deepEqual(JSON.parse(JSON.stringify(ctx.safeLoad('fitdash_bad_arr', []))), []);
    assert.equal(ctx.localStorage.getItem('fitdash_bad_arr'), null);

    ctx.localStorage.setItem('fitdash_bad_obj_str', JSON.stringify('corrupted-string'));
    assert.deepEqual(JSON.parse(JSON.stringify(ctx.safeLoad('fitdash_bad_obj_str', { a: 1 }))), { a: 1 });
    assert.equal(ctx.localStorage.getItem('fitdash_bad_obj_str'), null);

    ctx.localStorage.setItem('fitdash_bad_obj_arr', JSON.stringify([1, 2, 3]));
    assert.deepEqual(JSON.parse(JSON.stringify(ctx.safeLoad('fitdash_bad_obj_arr', {}))), {});
    assert.equal(ctx.localStorage.getItem('fitdash_bad_obj_arr'), null);

    ctx.localStorage.setItem('fitdash_bad_num', JSON.stringify('42'));
    assert.equal(ctx.safeLoad('fitdash_bad_num', 10), 10);
    assert.equal(ctx.localStorage.getItem('fitdash_bad_num'), null);

    ctx.localStorage.setItem('fitdash_bad_str', JSON.stringify(999));
    assert.equal(ctx.safeLoad('fitdash_bad_str', 'default'), 'default');
    assert.equal(ctx.localStorage.getItem('fitdash_bad_str'), null);

    ctx.localStorage.setItem('fitdash_bad_bool', JSON.stringify('true'));
    assert.equal(ctx.safeLoad('fitdash_bad_bool', false), false);
    assert.equal(ctx.localStorage.getItem('fitdash_bad_bool'), null);

    // null / undefined fallback preserves parsed value
    ctx.localStorage.setItem('fitdash_any', JSON.stringify({ ok: true }));
    assert.deepEqual(JSON.parse(JSON.stringify(ctx.safeLoad('fitdash_any', null))), { ok: true });

    // 2. parseLocalDate() handles Date clones, invalid Date, non-strings, malformed strings, and YYYY-MM-DD
    const srcDate = new Date(2026, 5, 14, 9, 30, 0);
    const cloned = ctx.parseLocalDate(srcDate);
    assert.notEqual(cloned, srcDate);
    assert.equal(cloned.getTime(), srcDate.getTime());
    for (const bad of [new Date('invalid'), 12345, {}, [], true, null, undefined, '', 'not-a-valid-date']) {
      const parsed = ctx.parseLocalDate(bad);
      assert.equal(Number.isFinite(parsed.getTime()), true, `parseLocalDate(${String(bad)}) must return a valid Date`);
    }
    const isoLocal = ctx.parseLocalDate('2026-08-19');
    assert.equal(isoLocal.getFullYear(), 2026);
    assert.equal(isoLocal.getMonth(), 7);
    assert.equal(isoLocal.getDate(), 19);

    // 3. mobileLogFood() routes to openNutritionTab('log') and scrolls/focuses #food-name-input
    ctx.mobileLogFood();
    assert.deepEqual(routed, [['openNutritionTab', 'log']]);
    timers.forEach(fn => fn());
    assert.equal(scrolled, 1);
    assert.equal(focused, 1);

    // Fallback when openNutritionTab is absent -> showPage('nutrition'), never dashboard
    const fallbackRoutes = [];
    const ctxFb = createFitDashSandbox({
      setTimeout: () => 1,
      showPage(page) { fallbackRoutes.push(page); },
    });
    loadScripts(ctxFb, ['js/state.js']);
    ctxFb.mobileLogFood();
    assert.deepEqual(fallbackRoutes, ['nutrition']);

    // 4. mergeHealthWorkouts() caps cardioLog at 500 newest entries
    const existing = [];
    for (let i = 1; i <= 520; i++) {
      const day = String(((i - 1) % 28) + 1).padStart(2, '0');
      const month = String(Math.floor((i - 1) / 28) % 12 + 1).padStart(2, '0');
      const year = 2020 + Math.floor((i - 1) / 336);
      existing.push({
        id: 1000 + i,
        date: `${year}-${month}-${day}`,
        type: 'running',
        duration: 30,
        kcal: 250,
        weekKey: `${year}-W01`,
      });
    }
    const incoming = [
      {
        workoutType: 'running',
        startDate: '2026-12-20T08:00:00.000Z',
        endDate: '2026-12-20T08:40:00.000Z',
        duration: 2400,
        totalEnergyBurned: 360,
        sourceId: 'hc-newest-1',
      },
      {
        workoutType: 'cycling',
        startDate: '2026-12-21T08:00:00.000Z',
        endDate: '2026-12-21T08:30:00.000Z',
        duration: 1800,
        totalEnergyBurned: 280,
        sourceId: 'hc-newest-2',
      },
    ];
    const merged = JSON.parse(JSON.stringify(ctx.mergeHealthWorkouts(existing, incoming, '2026-W51')));
    assert.equal(merged.cardioLog.length, 500, 'mergeHealthWorkouts must cap cardioLog at 500 entries');
    assert.equal(merged.addedCount, 2);
    assert.equal(merged.cardioLog[0].date, '2026-12-21');
    assert.equal(merged.cardioLog[1].date, '2026-12-20');
    assert.equal(merged.cardioLog.some(e => e.id === 1001), false, 'Oldest entries beyond 500 must be dropped');
  });

  it('encrypts/decrypts WebCrypto backups cleanly, excludes BACKUP_EXCLUDED_KEYS, and rejects wrong passwords without clobbering localStorage', async () => {
    const downloads = [];
    const alerts = [];
    const confirms = [];
    let nextPrompt = 'ReprixSecret#2026';
    let nextConfirm = true;
    let reloadCount = 0;
    const readerTasks = [];

    class FakeFileReader {
      readAsText(file) {
        const self = this;
        const p = Promise.resolve().then(() => self.onload && self.onload({ target: { result: file._text } }));
        readerTasks.push(p);
      }
    }

    const { ctx } = setupAppSandbox(['js/data.js', 'js/state.js', 'js/ui.js'], {
      crypto: globalThis.crypto,
      TextEncoder,
      TextDecoder,
      Uint8Array,
      FileReader: FakeFileReader,
      alert(msg) { alerts.push(String(msg)); },
      confirm(msg) { confirms.push(String(msg)); return nextConfirm; },
      prompt() { return nextPrompt; },
      location: { reload() { reloadCount++; } },
    });
    ctx.downloadText = (filename, content) => { downloads.push({ filename, content }); };
    ctx.window.crypto = globalThis.crypto;
    ctx.window.location = { reload() { reloadCount++; } };

    // Seed exportable + excluded keys
    ctx.localStorage.setItem('fitdash_sessions', JSON.stringify([{ id: 1, date: '2026-07-01' }]));
    ctx.localStorage.setItem('fitdash_calorie_log', JSON.stringify({ '2026-07-01': [{ name: 'Oats', calories: 300 }] }));
    ctx.localStorage.setItem('fitdash_weights', JSON.stringify([{ date: '2026-07-01', val: 75 }]));
    ctx.localStorage.setItem('fitdash_goals', JSON.stringify({ calTarget: 2200 }));
    ctx.localStorage.setItem('fitdash_ai_config', JSON.stringify({ apiKey: 'sk-secret-key' }));
    ctx.localStorage.setItem('fitdash_firebase_config', JSON.stringify({ apiKey: 'AIza-secret' }));
    ctx.localStorage.setItem('fitdash_sync_meta', JSON.stringify({ uid: 'u-123' }));

    const payload = await ctx.exportEncryptedBackup();
    assert.equal(payload.version, 1);
    assert.equal(payload.encrypted, true);
    assert.equal(payload.format, 'reprix-encrypted-backup');
    assert.equal(downloads.length, 1);
    const exportedJson = downloads[0].content;

    assert.equal(ctx.isEncryptedBackupPayload(payload), true);
    assert.equal(ctx.isEncryptedBackupPayload({ iv: [1], ciphertext: [2] }), true);
    assert.equal(ctx.isEncryptedBackupPayload({ version: 1, salt: [1], iv: [2], data: [3] }), true);
    assert.equal(ctx.isEncryptedBackupPayload({ fitdash_goals: '{}' }), false);

    // Direct decrypt verifies BACKUP_EXCLUDED_KEYS were never included
    const decrypted = JSON.parse(JSON.stringify(await ctx.decryptBackupPayload(payload, 'ReprixSecret#2026')));
    assert.ok(decrypted.fitdash_sessions);
    assert.ok(decrypted.fitdash_calorie_log);
    assert.ok(decrypted.fitdash_weights);
    assert.ok(decrypted.fitdash_goals);
    assert.equal('fitdash_ai_config' in decrypted, false);
    assert.equal('fitdash_firebase_config' in decrypted, false);
    assert.equal('fitdash_sync_meta' in decrypted, false);

    // Wrong password rejects cleanly
    await assert.rejects(() => ctx.decryptBackupPayload(payload, 'WrongPassword!'), /password|corrupted/i);

    // Overwrite localStorage with sentinel values to test importAllData() safety on wrong password / cancel
    ctx.localStorage.setItem('fitdash_goals', JSON.stringify({ calTarget: 1999 }));
    ctx.localStorage.setItem('fitdash_ai_config', JSON.stringify({ apiKey: 'keep-local-key' }));

    // Case 1: Wrong password during importAllData leaves existing data untouched
    nextPrompt = 'WrongPassword!';
    ctx.importAllData({ target: { files: [{ size: exportedJson.length, _text: exportedJson }] } });
    await Promise.all(readerTasks.splice(0));
    assert.equal(JSON.parse(ctx.localStorage.getItem('fitdash_goals')).calTarget, 1999);
    assert.equal(reloadCount, 0);
    assert.match(alerts[alerts.length - 1], /Could not decrypt backup/i);

    // Case 2: Cancel password prompt leaves existing data untouched
    nextPrompt = null;
    ctx.importAllData({ target: { files: [{ size: exportedJson.length, _text: exportedJson }] } });
    await Promise.all(readerTasks.splice(0));
    assert.equal(JSON.parse(ctx.localStorage.getItem('fitdash_goals')).calTarget, 1999);
    assert.equal(reloadCount, 0);

    // Case 3: Correct password shows pre-restore category summary and restores non-excluded keys
    nextPrompt = 'ReprixSecret#2026';
    nextConfirm = true;
    ctx.importAllData({ target: { files: [{ size: exportedJson.length, _text: exportedJson }] } });
    await Promise.all(readerTasks.splice(0));
    assert.equal(confirms.length, 1);
    assert.match(confirms[0], /5 data keys/i);
    assert.match(confirms[0], /sessions/i);
    assert.match(confirms[0], /foods/i);
    assert.match(confirms[0], /weights/i);
    assert.match(confirms[0], /goals/i);
    assert.equal(JSON.parse(ctx.localStorage.getItem('fitdash_goals')).calTarget, 2200);
    assert.equal(JSON.parse(ctx.localStorage.getItem('fitdash_ai_config')).apiKey, 'keep-local-key');
    assert.equal(reloadCount, 1);
  });

  it('validates saveProfileSettings() and logSleep(), eliminates double-render on openNutritionTab()/openSettingsTab(), hardens quicklog.js, and routes REMINDER_ACTIONS.meal to Nutrition', () => {
    const alerts = [];
    const { ctx, getEl } = setupAppSandbox(
      ['js/data.js', 'js/state.js', 'js/progression.js', 'js/routines.js', 'js/workout.js', 'js/ui.js', 'js/nutrition.js', 'js/quicklog.js', 'js/reminders.js'],
      { alert(msg) { alerts.push(String(msg)); } }
    );

    // 1. saveProfileSettings() rejects invalid non-empty inputs without saving or coercing to null
    vm.runInContext(`userProfile = { height: 175, weight: 75, age: 28, gender: 'male', activity: 'moderate' };`, ctx);
    getEl('s-gender').value = 'male';
    getEl('s-activity').value = 'moderate';
    for (const [h, w, a] of [['abc', '75', '28'], ['0', '75', '28'], ['175', '-5', '28'], ['175', '75', '9'], ['175', '75', '25.5']]) {
      getEl('s-height').value = h;
      getEl('s-weight').value = w;
      getEl('s-age').value = a;
      ctx.saveProfileSettings();
      const prof = JSON.parse(JSON.stringify(vm.runInContext('userProfile', ctx)));
      assert.equal(prof.height, 175);
      assert.equal(prof.weight, 75);
      assert.equal(prof.age, 28);
    }
    // Valid profile saves once (no redundant duplicate save('fitdash_profile', ...))
    let profileWrites = 0;
    const origSetItem = ctx.localStorage.setItem.bind(ctx.localStorage);
    ctx.localStorage.setItem = (k, v) => { if (k === 'fitdash_profile') profileWrites++; return origSetItem(k, v); };
    getEl('s-height').value = '180';
    getEl('s-weight').value = '80';
    getEl('s-age').value = '30';
    ctx.saveProfileSettings();
    ctx.localStorage.setItem = origSetItem;
    assert.equal(profileWrites, 1, 'saveProfileSettings must write fitdash_profile exactly once');
    assert.equal(vm.runInContext('userProfile.height', ctx), 180);

    // 2. logSleep() rejects invalid HH:MM and 0h identical bed/wake times
    vm.runInContext(`sleepHistory = []; currentSleepQuality = 4;`, ctx);
    for (const [bed, wake] of [['25:00', '07:00'], ['23:60', '07:00'], ['abc', '07:00'], ['23:00', '23:00']]) {
      getEl('sleep-bedtime').value = bed;
      getEl('sleep-wake').value = wake;
      ctx.logSleep();
      assert.equal(vm.runInContext('sleepHistory.length', ctx), 0, `logSleep(${bed}, ${wake}) must not save invalid entry`);
    }
    getEl('sleep-bedtime').value = '23:00';
    getEl('sleep-wake').value = '06:30';
    ctx.logSleep();
    assert.equal(vm.runInContext('sleepHistory.length', ctx), 1);
    assert.equal(vm.runInContext('sleepHistory[0].hours', ctx), 7.5);

    // 3. openNutritionTab() and openSettingsTab() pass skipTabSwitch so each tab renders once, not twice
    vm.runInContext(`
      globalThis._nutSwitchCount = 0;
      globalThis._setSwitchCount = 0;
      const _origNutSwitch = switchNutritionTab;
      switchNutritionTab = function(tab, opts) { globalThis._nutSwitchCount++; return _origNutSwitch(tab, opts); };
      const _origSetSwitch = switchSettingsTab;
      switchSettingsTab = function(tab, opts) { globalThis._setSwitchCount++; return _origSetSwitch(tab, opts); };
    `, ctx);
    ctx.openNutritionTab('recipes');
    assert.equal(ctx._nutSwitchCount, 1, 'openNutritionTab must call switchNutritionTab once, not twice');
    ctx.openSettingsTab('goals');
    assert.equal(ctx._setSwitchCount, 1, 'openSettingsTab must call switchSettingsTab once, not twice');

    // 4. quicklog.js generates unique set keys in same-ms rapid calls and preserves micros on pinned favorites
    const origDateNow = ctx.Date.now;
    ctx.Date.now = () => 1760000000000;
    vm.runInContext(`sessions = []; qlActiveExercise = 'Barbell Bench Press';`, ctx);
    getEl('ql-set-weight').value = '80';
    getEl('ql-set-reps').value = '8';
    ctx.quickLogSet();
    getEl('ql-set-weight').value = '80';
    getEl('ql-set-reps').value = '8';
    ctx.quickLogSet();
    getEl('ql-set-weight').value = '80';
    getEl('ql-set-reps').value = '8';
    ctx.quickLogSet();
    ctx.Date.now = origDateNow;
    const quickKeys = Object.keys(vm.runInContext('sessions[0].exercises', ctx));
    assert.equal(quickKeys.length, 3, 'Three rapid same-ms quickLogSet() calls must produce 3 unique keys');
    assert.equal(new Set(quickKeys).size, 3);

    const today = ctx.getLocalDateStr();
    vm.runInContext(`
      favoriteFoods = [];
      calorieLog = {
        '${today}': [{
          name: 'Spinach Salmon Bowl',
          grams: 250,
          calories: 460,
          protein: 38,
          carbs: 28,
          fat: 20,
          country: 'INT',
          micros: { fiber_g: 6, iron_mg: 3.2, potassium_mg: 780 }
        }]
      };
    `, ctx);
    ctx.toggleFavoriteFoodFromEntry(0);
    const pinnedFav = JSON.parse(JSON.stringify(vm.runInContext('favoriteFoods[0]', ctx)));
    assert.deepEqual(pinnedFav.micros, { fiber_g: 6, iron_mg: 3.2, potassium_mg: 780 });
    const btnHtml = ctx.qlFoodButton({ ...pinnedFav, pinned: true });
    assert.ok(btnHtml.includes('data-micros='), 'qlFoodButton must serialize micros into data-micros');

    const fakeFavBtn = {
      dataset: {
        name: pinnedFav.name,
        kcal: String(pinnedFav.kcal),
        protein: String(pinnedFav.protein),
        carbs: String(pinnedFav.carbs),
        fat: String(pinnedFav.fat),
        grams: String(pinnedFav.grams),
        country: 'INT',
        micros: JSON.stringify(pinnedFav.micros),
      },
    };
    ctx.quickLogFood(fakeFavBtn);
    const relogged = JSON.parse(JSON.stringify(vm.runInContext(`calorieLog['${today}'][1]`, ctx)));
    assert.deepEqual(relogged.micros, { fiber_g: 6, iron_mg: 3.2, potassium_mg: 780 });

    // Backward compatibility: favorite without micros still logs cleanly
    ctx.quickLogFood({ dataset: { name: 'Plain Rice', kcal: '200', protein: '4', carbs: '44', fat: '0.5', grams: '150', country: 'INT' } });
    assert.equal(vm.runInContext(`calorieLog['${today}'].length`, ctx), 3);

    // 5. REMINDER_ACTIONS.meal routes to Nutrition log tab instead of Dashboard
    const mealRoutes = [];
    const ctxRem = createFitDashSandbox({
      setTimeout: (fn) => { fn(); return 1; },
      setInterval: () => 1,
      clearInterval() {},
      URLSearchParams,
      location: { search: '' },
      dateToStableStr: (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`,
      openNutritionTab(tab, opts) { mealRoutes.push(['openNutritionTab', tab, opts]); },
      showPage(page) { mealRoutes.push(['showPage', page]); },
      qlScrollTo(id) { mealRoutes.push(['qlScrollTo', id]); },
    });
    loadScripts(ctxRem, ['js/data.js', 'js/state.js', 'js/reminders.js']);
    vm.runInContext('REMINDER_ACTIONS.meal.run()', ctxRem);
    assert.equal(mealRoutes[0][0], 'openNutritionTab');
    assert.equal(mealRoutes[0][1], 'log');
    assert.deepEqual(mealRoutes[1], ['qlScrollTo', 'food-name-input']);

    // 6. Static index.html copy & CSS rich markdown / mobile stacking / SW v36 verification
    const html = readFileSync(join(ROOT, 'index.html'), 'utf8');
    assert.match(html, /API keys and cloud sync tokens are excluded/i);
    assert.match(html, /password-encrypted backup/i);
    const css = readFileSync(join(ROOT, 'css/style.css'), 'utf8');
    assert.equal(/backdrop-filter/i.test(css), false);
    for (const sel of [
      '.chat-md-h', '.chat-md-hr', '.chat-md-list', '.chat-md-quote',
      '[data-theme="light"] .chat-md-quote', '[data-wallpaper="on"] .chat-md-quote',
      '.ib-footer-bar > button:nth-child(3)',
    ]) {
      assert.ok(css.includes(sel), `css/style.css must define ${sel}`);
    }
    const sw = readFileSync(join(ROOT, 'service-worker.js'), 'utf8');
    assert.match(sw, /const\s+CACHE_NAME\s*=\s*'fitdash-shell-v36'/);
  });

  it('renders rich XSS-safe AI chat markdown, fixes recomp/swarm signals & 0g meal swaps, and sequences Exercise Library IDB hydration before auto-sync', async () => {
    const { ctx, getEl } = setupAppSandbox(
      ['js/data.js', 'js/state.js', 'js/progression.js', 'js/routines.js', 'js/workout.js', 'js/ui.js', 'js/nutrition.js', 'js/ai.js'],
      {
        aiConfig: { provider: 'openai', model: 'gpt-4o-mini', apiKey: 'test-key' },
      }
    );

    // 1. Rich Chat Markdown Formatter + strict XSS escaping
    const mdSample = [
      '### Daily Plan <script>alert(1)</script>',
      '---',
      '- **Protein**: *160g* target & `2*3*4` stays intact',
      '* <img src=x onerror=alert(1)> safe item',
      '• Bullet with [Guide](https://example.com/a*b) and [Bad](javascript:alert(1))',
      '1. First *step*',
      '2. Second **step**',
      '> Keep consistency >150g protein <svg onload=alert(1)>',
      '| Meal | Kcal |',
      '| --- | --- |',
      '| **Oats** | *320* |',
      'Math check: foo*bar*baz and 2 * 3 = 6',
    ].join('\n');
    const rendered = ctx.formatAIResponse(mdSample);
    assert.ok(rendered.includes('<div class="chat-md-h">Daily Plan &lt;script&gt;alert(1)&lt;/script&gt;</div>'));
    assert.ok(rendered.includes('<hr class="chat-md-hr">'));
    assert.ok(rendered.includes('<ul class="chat-md-list">'));
    assert.ok(rendered.includes('<li><strong>Protein</strong>: <em>160g</em> target &amp; <code'));
    assert.ok(rendered.includes('<ol class="chat-md-list"><li>First <em>step</em></li><li>Second <strong>step</strong></li></ol>'));
    assert.ok(rendered.includes('<blockquote class="chat-md-quote">Keep consistency &gt;150g protein &lt;svg onload=alert(1)&gt;</blockquote>'));
    assert.ok(rendered.includes('<table><tr><th>Meal</th><th>Kcal</th></tr><tr><td><strong>Oats</strong></td><td><em>320</em></td></tr></table>'));
    assert.ok(rendered.includes('href="https://example.com/a*b"'));
    assert.ok(rendered.includes('foo*bar*baz'));
    assert.equal(rendered.includes('<script>'), false);
    assert.equal(rendered.includes('<img '), false);
    assert.equal(rendered.includes('<svg '), false);
    assert.equal(rendered.includes('href="javascript:'), false);

    // 2. _AI_GOAL_NUMERIC_SPECS allows 900g carbs & _collectAIRecompContext reads weekPlan
    const goals900 = JSON.parse(JSON.stringify(ctx._normalizeAIGoalPatch({ carbTarget: 900 })));
    assert.equal(goals900.carbTarget, 900, 'carbTarget up to 900g must be preserved (not clamped at 800g)');
    const goals950 = JSON.parse(JSON.stringify(ctx._normalizeAIGoalPatch({ carbTarget: 950 })));
    assert.equal(goals950.carbTarget, 900, 'carbTarget > 900g must clamp at 900g');

    vm.runInContext(`
      weekPlan = [
        { routine: 'rest', time: '' },
        { routine: 'A', time: '07:00' },
        { routine: 'B', time: '07:00' },
        { routine: 'rest', time: '' },
        { routine: 'A', time: '07:00' },
        { routine: 'B', time: '07:00' },
        { routine: 'C', time: '09:00' }
      ];
      userProfile = { height: 178, weight: 76, age: 27, gender: 'male', activity: 'moderate', schedule: [1, 3] };
    `, ctx);
    const recompCtx = JSON.parse(JSON.stringify(ctx._collectAIRecompContext()));
    assert.equal(recompCtx.plannedTrainingDays, 5, '_collectAIRecompContext must count non-rest days from weekPlan');

    // Recomp preview & fallback notice render .recomp-ai-actions
    const prevEl = getEl('ai-recomp-preview');
    const statEl = getEl('recomp-ai-status');
    ctx._renderAIRecompFallbackNotice(prevEl, statEl, { code: 'missing_key', error: 'No key' });
    assert.ok(prevEl.innerHTML.includes('class="recomp-ai-actions"'));
    ctx._renderAIRecompPreview(prevEl, statEl, {
      mode: 'recomp',
      summary: 'Balanced recomp',
      calTarget: 2300,
      proteinTarget: 165,
      carbTarget: 250,
      fatTarget: 70,
      recompCycling: false,
      adjustments: ['Hit 165g protein daily'],
    });
    assert.ok(prevEl.innerHTML.includes('class="recomp-ai-actions"'));

    // 3. _swarmCollectLiveSignals ignores stale sleep entries & doesn't misfire midday recomp deficit
    const today = ctx.getLocalDateStr();
    const staleDate = new Date();
    staleDate.setDate(staleDate.getDate() - 10);
    const staleKey = `${staleDate.getFullYear()}-${String(staleDate.getMonth() + 1).padStart(2, '0')}-${String(staleDate.getDate()).padStart(2, '0')}`;
    const hasSleepDeficitAlert = (sig) => Array.isArray(sig.synergyAlerts) && sig.synergyAlerts.some(a => a.id === 'low-sleep-deficit');

    // Case A: Stale sleep (>2 days old) even on explicit cut must NOT trigger low-sleep-deficit
    vm.runInContext(`
      userProfile = { height: 178, weight: 76, age: 27, gender: 'male', activity: 'moderate' };
      userGoals = { goalType: 'cut', calTarget: 2000, proteinTarget: 160, carbTarget: 200, fatTarget: 60, waterTarget: 3000 };
      calorieLog = { '${today}': [{ name: 'Breakfast', calories: 500, protein: 40, carbs: 50, fat: 15 }] };
      sleepHistory = [{ date: '${staleKey}', hours: 4.5, quality: 2 }];
    `, ctx);
    assert.equal(hasSleepDeficitAlert(JSON.parse(JSON.stringify(ctx._swarmCollectLiveSignals()))), false, 'Stale sleep entry (>2 days old) must not trigger low-sleep-deficit');

    // Case B: Recent low sleep during midday recomp (calTarget >= tdee - 50, remainingKcal > 0) must NOT misfire deficit
    vm.runInContext(`
      userGoals = { goalType: 'recomp', calTarget: 2800, proteinTarget: 160, carbTarget: 280, fatTarget: 75, waterTarget: 3000 };
      sleepHistory = [{ date: '${today}', hours: 5.0, quality: 2 }];
    `, ctx);
    assert.equal(hasSleepDeficitAlert(JSON.parse(JSON.stringify(ctx._swarmCollectLiveSignals()))), false, 'Midday recomp with remaining calories must not misfire isCalorieDeficit');

    // Case C: Recent low sleep during explicit cut triggers low-sleep-deficit
    vm.runInContext(`userGoals.goalType = 'cut';`, ctx);
    assert.equal(hasSleepDeficitAlert(JSON.parse(JSON.stringify(ctx._swarmCollectLiveSignals()))), true, 'Recent low sleep during cut must trigger low-sleep-deficit');

    // Case D: Recent low sleep during recomp when calTarget < tdee - 50 also triggers low-sleep-deficit
    vm.runInContext(`
      userGoals.goalType = 'recomp';
      userGoals.calTarget = 1900;
    `, ctx);
    assert.equal(hasSleepDeficitAlert(JSON.parse(JSON.stringify(ctx._swarmCollectLiveSignals()))), true, 'Recent low sleep with calTarget < tdee - 50 must trigger low-sleep-deficit');

    // 4. swapAIMealWithAI preserves 0g carbs/fat and allows concurrent unrelated slot swaps without false cancellation
    const deferred = {};
    ctx.callAI = async (messages) => {
      const userMsg = Array.isArray(messages) ? messages.map(m => m.content || '').join('\n') : String(messages || '');
      const slot = /Slot to replace:\s*lunch/i.test(userMsg) ? 'lunch' : 'breakfast';
      return new Promise(resolve => { deferred[slot] = resolve; });
    };
    vm.runInContext(`
      aiConfig = { provider: 'openai', model: 'gpt-4o-mini', apiKey: 'test-key' };
      aiPlan = {
        dailyCal: 900,
        meals: {
          breakfast: [{ name: 'Old Toast', kcal: 400, protein: 12, carbs: 60, fat: 12, emoji: '🍞', desc: '' }],
          lunch: [{ name: 'Old Pasta', kcal: 500, protein: 20, carbs: 70, fat: 14, emoji: '🍝', desc: '' }],
          dinner: [],
          snacks: []
        }
      };
    `, ctx);
    const pB = ctx.swapAIMealWithAI('breakfast', 0);
    const pL = ctx.swapAIMealWithAI('lunch', 0);
    await new Promise(r => setTimeout(r, 10));
    deferred.breakfast(JSON.stringify({
      name: 'Egg White Omelette',
      emoji: '🍳',
      desc: 'Pure protein omelette',
      kcal: 180,
      protein: 36,
      carbs: 0,
      fat: 0,
      ingredients: [{ name: 'Egg whites', grams: 300 }],
      steps: ['Cook in nonstick pan.'],
    }));
    deferred.lunch(JSON.stringify({
      name: 'Grilled Chicken Plate',
      emoji: '🍗',
      desc: 'Lean chicken',
      kcal: 320,
      protein: 52,
      carbs: 0,
      fat: 8,
      ingredients: [{ name: 'Chicken breast', grams: 220 }],
      steps: ['Grill until cooked.'],
    }));
    const [resB, resL] = await Promise.all([pB, pL]);
    assert.ok(resB && resB.name === 'Egg White Omelette');
    assert.equal(resB.carbs, 0, 'swapAIMealWithAI must preserve 0g carbs');
    assert.equal(resB.fat, 0, 'swapAIMealWithAI must preserve 0g fat');
    assert.ok(resL && resL.name === 'Grilled Chicken Plate', 'Concurrent swap on a different slot must not be falsely cancelled');
    assert.equal(resL.carbs, 0);

    // 5. openExerciseLibraryModal waits for pending IDB hydration before _maybeAutoSyncExerciseLibrary()
    const events = [];
    let resolveHydrate;
    let rejectHydrate;
    let isHydrated = false;
    const modalEls = new Map();
    const ctxLib = createFitDashSandbox({
      setTimeout: () => 1,
      clearTimeout() {},
      requestAnimationFrame: () => 1,
      getExerciseDbStatus: () => ({ hydrated: isHydrated, count: 100, curatedCount: 100, onlineCount: 0, lastSyncAt: null }),
      hydrateExerciseDbFromIDB: () => new Promise((res, rej) => { resolveHydrate = res; rejectHydrate = rej; }),
      searchExerciseDb: () => [],
      getExerciseDbFacets: () => ({ muscles: [], equipment: [], categories: [] }),
    });
    ctxLib.document.getElementById = (id) => modalEls.get(id) || null;
    ctxLib.document.createElement = (tag) => {
      const el = makeElementStub(tag);
      return el;
    };
    ctxLib.document.body.appendChild = (el) => { if (el && el.id) modalEls.set(el.id, el); return el; };
    for (const staticId of ['modal', 'preworkout-modal', 'postworkout-modal', 'recovery-modal', 'setup-weight', 'share-modal', 'custom-exercises-list']) {
      modalEls.set(staticId, makeElementStub(staticId));
    }
    loadScripts(ctxLib, ['js/data.js', 'js/state.js', 'js/progression.js', 'js/routines.js', 'js/workout.js']);
    vm.runInContext(`
      _maybeAutoSyncExerciseLibrary = function() { globalThis._syncEvents.push('autoSync'); };
    `, Object.assign(ctxLib, { _syncEvents: events }));

    // Case A: Not hydrated -> does NOT auto-sync before hydration resolves
    ctxLib.openExerciseLibraryModal();
    assert.deepEqual(events, [], 'openExerciseLibraryModal must wait for hydrateExerciseDbFromIDB() before auto-syncing');
    isHydrated = true;
    resolveHydrate();
    await new Promise(r => setTimeout(r, 10));
    assert.deepEqual(events, ['autoSync'], 'openExerciseLibraryModal must auto-sync after IDB hydration resolves');

    // Case B: Hydration rejects -> still auto-syncs inside .catch() while modal is open
    events.length = 0;
    isHydrated = false;
    ctxLib.openExerciseLibraryModal();
    assert.deepEqual(events, []);
    rejectHydrate(new Error('IDB unavailable'));
    await new Promise(r => setTimeout(r, 10));
    assert.deepEqual(events, ['autoSync'], 'openExerciseLibraryModal must fall back to auto-sync if IDB hydration rejects');

    // Case C: Already hydrated -> calls auto-sync immediately
    events.length = 0;
    isHydrated = true;
    ctxLib.openExerciseLibraryModal();
    assert.deepEqual(events, ['autoSync'], 'openExerciseLibraryModal must auto-sync immediately when already hydrated');
  });
});
