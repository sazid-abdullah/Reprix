import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { readdirSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';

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

  it('contains zero backdrop-filter rules in css/style.css, js/workout.js, and js/theme-engine.js', () => {
    const css = readFileSync(join(ROOT, 'css/style.css'), 'utf8');
    const workout = readFileSync(join(ROOT, 'js/workout.js'), 'utf8');
    const themeEngine = readFileSync(join(ROOT, 'js/theme-engine.js'), 'utf8');
    assert.equal(/backdrop-filter/i.test(css), false, 'css/style.css must not use backdrop-filter');
    assert.equal(/backdrop-filter/i.test(workout), false, 'js/workout.js must not use backdrop-filter');
    assert.equal(/backdrop-filter/i.test(themeEngine), false, 'js/theme-engine.js must not use backdrop-filter');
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

    assert.equal(ctx.setWallpaperScrim(0.1), 0.35);
    assert.equal(ctx.setWallpaperScrim(0.99), 0.92);
    assert.equal(ctx.setWallpaperScrim(0.68), 0.68);
    stored = JSON.parse(ctx.localStorage.getItem('fitdash_custom_theme'));
    assert.equal(stored.scrimOpacity, 0.68);
  });
});
