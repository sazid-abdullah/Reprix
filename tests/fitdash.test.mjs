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

  it('contains zero backdrop-filter rules in css/style.css and js/workout.js', () => {
    const css = readFileSync(join(ROOT, 'css/style.css'), 'utf8');
    const workout = readFileSync(join(ROOT, 'js/workout.js'), 'utf8');
    assert.equal(/backdrop-filter/i.test(css), false, 'css/style.css must not use backdrop-filter');
    assert.equal(/backdrop-filter/i.test(workout), false, 'js/workout.js must not use backdrop-filter');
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
