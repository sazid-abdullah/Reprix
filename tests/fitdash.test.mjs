import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { readdirSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';
import {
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
      customParams: [],
    };
    class MockGoogleAuthProvider {
      setCustomParameters(params) {
        counts.customParams.push(params);
      }
    }
    const auth = {
      GoogleAuthProvider: MockGoogleAuthProvider,
      getAuth() { return { _mockAuth: true }; },
      getRedirectResult() { return Promise.resolve(null); },
      onAuthStateChanged(_auth, _cb) { counts.onAuthStateChanged++; return () => {}; },
      async signInWithPopup() { counts.popup++; },
      async signInWithRedirect() { counts.redirect++; },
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

  it('authSignInGoogle() uses signInWithPopup on web, falls back to signInWithRedirect on popup-blocked, and uses redirect on native Capacitor', async () => {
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

    // Sub-case D: Capacitor native shell uses signInWithRedirect directly
    {
      const { ctx } = setupFirebaseSandbox();
      const { sdk, counts } = createMockFirebaseSdk();
      ctx.window.Capacitor = { isNativePlatform: () => true };
      ctx.loadFirebaseSdk = async () => sdk;
      await ctx.initCloud();

      await ctx.authSignInGoogle();
      assert.equal(counts.popup, 0);
      assert.equal(counts.redirect, 1);
    }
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
