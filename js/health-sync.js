// ══ HEALTH CONNECT SYNC (@capgo/capacitor-health v8.14.1) ════
// Bridges Android Health Connect metrics into Reprix's existing trackers
// with deterministic hcId deduplication and manual-entry preservation.
// Safe no-op on web / PWA when the native Capacitor plugin is absent.

const HEALTH_READ_TYPES = ['steps', 'calories', 'workouts', 'sleep', 'weight', 'bodyFat'];
const HEALTH_SYNC_WINDOW_DAYS = 30;
const HEALTH_AUTO_SYNC_COOLDOWN_MS = 15 * 60 * 1000;
const HEALTH_MAX_WORKOUT_PAGES = 5;
const MAX_HEALTH_CARDIO_LOG = 500;

const HEALTH_NON_CARDIO_TYPES = new Set([
  'strengthTraining',
  'traditionalStrengthTraining',
  'functionalStrengthTraining',
  'weightlifting',
  'yoga',
  'pilates',
  'stretching',
  'meditation',
  'guidedBreathing',
  'cooldown',
  'preparationAndRecovery',
  'transition',
  'other',
]);

const HEALTH_SLEEP_ASLEEP_STATES = new Set(['asleep', 'rem', 'deep', 'light']);

function _isPlainHealthObject(v) {
  return !!v && typeof v === 'object' && !Array.isArray(v);
}

let healthDaily = safeLoad('fitdash_health_daily', {});
if (!_isPlainHealthObject(healthDaily)) healthDaily = {};

const _rawHealthMeta = safeLoad('fitdash_health_meta', null);
let healthMeta = _isPlainHealthObject(_rawHealthMeta)
  ? {
      connected: Boolean(_rawHealthMeta.connected),
      lastSyncAt: typeof _rawHealthMeta.lastSyncAt === 'string' ? _rawHealthMeta.lastSyncAt : null,
      lastCounts: _isPlainHealthObject(_rawHealthMeta.lastCounts) ? _rawHealthMeta.lastCounts : null,
      authorized: Array.isArray(_rawHealthMeta.authorized)
        ? _rawHealthMeta.authorized.filter(t => typeof t === 'string')
        : [],
    }
  : { connected: false, lastSyncAt: null, lastCounts: null, authorized: [] };

let _healthSyncing = false;

// ── Internal Date/Time Helpers ───────────────────────────────
function _healthParseDate(val) {
  if (!val) return null;
  const d = val instanceof Date ? val : new Date(val);
  return Number.isFinite(d.getTime()) ? d : null;
}

function _healthLocalDateStr(date) {
  if (typeof dateToStableStr === 'function') return dateToStableStr(date);
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
}

function _healthLocalTimeStr(date) {
  return `${String(date.getHours()).padStart(2, '0')}:${String(date.getMinutes()).padStart(2, '0')}`;
}

function _healthRefreshUI(names) {
  for (const name of names) {
    try {
      const fn = typeof globalThis !== 'undefined' ? globalThis[name] : null;
      if (typeof fn === 'function') fn();
    } catch (e) {
      if (typeof FITDASH_DEBUG !== 'undefined' && FITDASH_DEBUG) {
        console.warn('fitdash: health UI refresh failed for ' + name, e);
      }
    }
  }
}

// ── Native Plugin Bridge (Safe on Web) ───────────────────────
function getHealthPlugin() {
  if (typeof window === 'undefined' || !window.Capacitor) return null;
  const isNative =
    typeof window.Capacitor.isNativePlatform === 'function' &&
    window.Capacitor.isNativePlatform();
  if (!isNative) return null;
  return window.Capacitor.Plugins && window.Capacitor.Plugins.Health
    ? window.Capacitor.Plugins.Health
    : null;
}

async function checkHealthAvailability() {
  const plugin = getHealthPlugin();
  if (!plugin) {
    return {
      available: false,
      platform: 'web',
      reason: 'Health Connect is available in the Reprix Android app.',
    };
  }
  try {
    const res = await plugin.isAvailable();
    return {
      available: Boolean(res && res.available),
      platform: (res && res.platform) || 'android',
      reason: res && res.reason ? String(res.reason) : undefined,
    };
  } catch (err) {
    return {
      available: false,
      platform: 'android',
      reason: (err && err.message) || 'Unable to check Health Connect availability.',
    };
  }
}

async function getHealthAuthorizationStatus() {
  const plugin = getHealthPlugin();
  if (!plugin) {
    return {
      readAuthorized: [],
      readDenied: [...HEALTH_READ_TYPES],
      writeAuthorized: [],
      writeDenied: [],
    };
  }
  try {
    const res = await plugin.checkAuthorization({ read: HEALTH_READ_TYPES });
    return {
      readAuthorized: Array.isArray(res && res.readAuthorized) ? res.readAuthorized : [],
      readDenied: Array.isArray(res && res.readDenied) ? res.readDenied : [],
      writeAuthorized: Array.isArray(res && res.writeAuthorized) ? res.writeAuthorized : [],
      writeDenied: Array.isArray(res && res.writeDenied) ? res.writeDenied : [],
    };
  } catch (err) {
    return {
      readAuthorized: [],
      readDenied: [...HEALTH_READ_TYPES],
      writeAuthorized: [],
      writeDenied: [],
      error: (err && err.message) || 'Failed to check Health Connect permissions.',
    };
  }
}

async function connectHealthConnect() {
  const avail = await checkHealthAvailability();
  if (!avail.available) {
    return {
      ok: false,
      authorized: [],
      denied: [...HEALTH_READ_TYPES],
      summary: null,
      error: avail.reason || 'Health Connect is not available on this device.',
    };
  }
  const plugin = getHealthPlugin();
  try {
    const res = await plugin.requestAuthorization({ read: HEALTH_READ_TYPES });
    const authorized = Array.isArray(res && res.readAuthorized) ? res.readAuthorized : [];
    const denied = Array.isArray(res && res.readDenied) ? res.readDenied : [];
    healthMeta.authorized = authorized;
    healthMeta.connected = authorized.length > 0;
    save('fitdash_health_meta', healthMeta);

    if (healthMeta.connected) {
      const summary = await syncHealthConnect({ force: true });
      return { ok: true, authorized, denied, summary, error: null };
    }
    _healthRefreshUI(['renderHealthConnectUI']);
    return {
      ok: false,
      authorized,
      denied,
      summary: null,
      error: 'No Health Connect permissions were granted.',
    };
  } catch (err) {
    return {
      ok: false,
      authorized: [],
      denied: [...HEALTH_READ_TYPES],
      summary: null,
      error: (err && err.message) || 'Failed to connect Health Connect.',
    };
  }
}

function disconnectHealthConnect() {
  healthMeta.connected = false;
  save('fitdash_health_meta', healthMeta);
  _healthRefreshUI(['renderHealthConnectUI']);
}

async function openHealthSettings() {
  const plugin = getHealthPlugin();
  if (!plugin || typeof plugin.openHealthConnectSettings !== 'function') return false;
  try {
    await plugin.openHealthConnectSettings();
    return true;
  } catch (_) {
    return false;
  }
}

async function openHealthPrivacyPolicy() {
  const plugin = getHealthPlugin();
  if (plugin && typeof plugin.showPrivacyPolicy === 'function') {
    try {
      await plugin.showPrivacyPolicy();
      return true;
    } catch (_) {
      // fall through to in-app privacy modal
    }
  }
  if (typeof openPrivacyModal === 'function') {
    openPrivacyModal();
    return true;
  }
  return false;
}

// ── Pure Mapping & Deduplication Helpers ─────────────────────
function healthWeekKeyForDate(dateStr) {
  const d = parseLocalDate(dateStr);
  d.setHours(0, 0, 0, 0);
  const jan1 = new Date(d.getFullYear(), 0, 1);
  return d.getFullYear() + '-W' + Math.ceil(((d - jan1) / 86400000 + jan1.getDay() + 1) / 7);
}

function mergeHealthDailyMetrics(existingDaily, stepSamples, calSamples) {
  const src = _isPlainHealthObject(existingDaily) ? existingDaily : {};
  const daily = {};
  for (const key of Object.keys(src)) {
    const entry = src[key];
    if (_isPlainHealthObject(entry)) daily[key] = { ...entry };
  }

  const changedDays = new Set();
  const nowIso = new Date().toISOString();

  const applySamples = (list, field) => {
    if (!Array.isArray(list)) return;
    for (const s of list) {
      if (!s) continue;
      const d = _healthParseDate(s.startDate);
      if (!d) continue;
      const num = Number(s.value);
      if (!Number.isFinite(num) || num < 0) continue;
      const val = Math.round(num);
      const dayKey = _healthLocalDateStr(d);
      const existing = daily[dayKey] || { steps: 0, activeCalories: 0, updatedAt: nowIso };
      const prevVal = Number.isFinite(Number(existing[field])) ? Math.round(Number(existing[field])) : null;
      if (!daily[dayKey] || prevVal !== val) {
        daily[dayKey] = {
          steps: Number.isFinite(Number(existing.steps)) ? Math.round(Number(existing.steps)) : 0,
          activeCalories: Number.isFinite(Number(existing.activeCalories)) ? Math.round(Number(existing.activeCalories)) : 0,
          [field]: val,
          updatedAt: nowIso,
        };
        changedDays.add(dayKey);
      }
    }
  };

  applySamples(stepSamples, 'steps');
  applySamples(calSamples, 'activeCalories');

  return { daily, daysUpdated: changedDays.size };
}

function mapHealthWorkoutToCardio(w, fallbackId) {
  if (!w || typeof w !== 'object') return null;
  if (HEALTH_NON_CARDIO_TYPES.has(w.workoutType)) return null;

  const start = _healthParseDate(w.startDate);
  if (!start) return null;

  const durationSecs = Math.round(Number(w.duration) || 0);
  const mins = Math.round(durationSecs / 60);
  if (!Number.isFinite(mins) || mins < 1 || mins > 600) return null;

  const date = _healthLocalDateStr(start);
  const rawDist = Number(w.totalDistance);
  const distanceKm =
    Number.isFinite(rawDist) && rawDist > 0
      ? Math.round((rawDist / 1000) * 100) / 100
      : 0;
  const hcId =
    w.platformId ||
    `hc-wo-${w.workoutType || 'unknown'}-${w.startDate}-${durationSecs}`;

  const base = {
    id: fallbackId,
    date,
    type: 'quick',
    mins,
    source: 'health-connect',
    hcId,
    hcType: w.workoutType,
  };

  if (w.workoutType === 'running') {
    if (distanceKm > 0) {
      base.type = 'run';
      base.distanceKm = distanceKm;
      base.durationSecs = durationSecs;
      base.paceSecPerKm = Math.round(durationSecs / distanceKm);
    }
    return base;
  }

  if (w.workoutType === 'runningTreadmill') {
    base.type = 'treadmill';
    if (distanceKm > 0) base.distanceKm = distanceKm;
    return base;
  }

  if (
    w.workoutType === 'cycling' ||
    w.workoutType === 'bikingStationary' ||
    w.workoutType === 'handCycling'
  ) {
    base.type = 'cycle';
    if (distanceKm > 0) base.distanceKm = distanceKm;
    return base;
  }

  return base;
}

function mergeHealthWorkouts(existingLog, workouts, currentWeekKey) {
  const baseLog = Array.isArray(existingLog) ? existingLog.map(e => ({ ...e })) : [];
  const seenHcIds = new Set();
  const usedIds = new Set();
  let maxId = 0;

  for (const e of baseLog) {
    if (e && e.hcId) seenHcIds.add(e.hcId);
    const idNum = Number(e && e.id);
    if (Number.isFinite(idNum)) {
      usedIds.add(idNum);
      if (idNum > maxId) maxId = idNum;
    }
  }

  let nextId = Math.max(Date.now(), maxId + 1);
  let addedCount = 0;
  let addedThisWeekMins = 0;

  if (Array.isArray(workouts)) {
    for (const w of workouts) {
      while (usedIds.has(nextId)) nextId++;
      const mapped = mapHealthWorkoutToCardio(w, nextId);
      if (!mapped) continue;
      if (seenHcIds.has(mapped.hcId)) continue;

      seenHcIds.add(mapped.hcId);
      usedIds.add(nextId);
      nextId++;

      baseLog.push(mapped);
      addedCount++;
      if (currentWeekKey && healthWeekKeyForDate(mapped.date) === currentWeekKey) {
        addedThisWeekMins += mapped.mins;
      }
    }
  }

  baseLog.sort((a, b) => {
    const dc = String(b.date || '').localeCompare(String(a.date || ''));
    if (dc !== 0) return dc;
    return (Number(b.id) || 0) - (Number(a.id) || 0);
  });

  const cappedLog = baseLog.length > MAX_HEALTH_CARDIO_LOG
    ? baseLog.slice(0, MAX_HEALTH_CARDIO_LOG)
    : baseLog;

  return { cardioLog: cappedLog, addedCount, addedThisWeekMins };
}

function _sleepQualityForHours(hours) {
  if (hours >= 7.5) return 'great';
  if (hours >= 6.5) return 'good';
  if (hours >= 5) return 'ok';
  return 'poor';
}

function mergeHealthSleepSamples(existingSleep, samples) {
  const result = Array.isArray(existingSleep) ? existingSleep.map(e => ({ ...e })) : [];
  const byDate = new Map();
  for (let i = 0; i < result.length; i++) {
    if (result[i] && result[i].date) byDate.set(result[i].date, i);
  }

  const grouped = new Map();
  const addMinutes = (wakeDate, mins, startMs, endMs) => {
    if (!Number.isFinite(mins) || mins <= 0) return;
    let bucket = grouped.get(wakeDate);
    if (!bucket) {
      bucket = { asleepMins: 0, minStartMs: Infinity, maxEndMs: -Infinity };
      grouped.set(wakeDate, bucket);
    }
    bucket.asleepMins += mins;
    if (Number.isFinite(startMs) && startMs < bucket.minStartMs) bucket.minStartMs = startMs;
    if (Number.isFinite(endMs) && endMs > bucket.maxEndMs) bucket.maxEndMs = endMs;
  };

  if (Array.isArray(samples)) {
    for (const s of samples) {
      if (!s) continue;
      const end = _healthParseDate(s.endDate);
      const start = _healthParseDate(s.startDate);
      if (!end) continue;
      const wakeDate = _healthLocalDateStr(end);
      const startMs = start ? start.getTime() : NaN;
      const endMs = end.getTime();

      if (Array.isArray(s.stages) && s.stages.length > 0) {
        for (const st of s.stages) {
          if (!st || !HEALTH_SLEEP_ASLEEP_STATES.has(st.stage)) continue;
          const stStart = _healthParseDate(st.startDate);
          const stEnd = _healthParseDate(st.endDate);
          const stDur =
            Number(st.durationMinutes) > 0
              ? Number(st.durationMinutes)
              : stStart && stEnd
                ? (stEnd.getTime() - stStart.getTime()) / 60000
                : 0;
          addMinutes(
            wakeDate,
            stDur,
            stStart ? stStart.getTime() : startMs,
            stEnd ? stEnd.getTime() : endMs
          );
        }
        continue;
      }

      if (typeof s.sleepState === 'string' && s.sleepState) {
        if (!HEALTH_SLEEP_ASLEEP_STATES.has(s.sleepState)) continue;
      }

      const valMins = Number(s.value);
      const fallbackMins =
        Number.isFinite(valMins) && valMins > 0
          ? valMins
          : start
            ? (endMs - startMs) / 60000
            : 0;
      addMinutes(wakeDate, fallbackMins, startMs, endMs);
    }
  }

  let addedCount = 0;
  let updatedCount = 0;

  for (const [date, bucket] of grouped.entries()) {
    if (bucket.asleepMins <= 0) continue;
    const rawHours = bucket.asleepMins / 60;
    const hours = Math.round(Math.min(18, Math.max(0.5, rawHours)) * 100) / 100;
    const quality = _sleepQualityForHours(hours);
    const bedtime = Number.isFinite(bucket.minStartMs)
      ? _healthLocalTimeStr(new Date(bucket.minStartMs))
      : '00:00';
    const wake = Number.isFinite(bucket.maxEndMs)
      ? _healthLocalTimeStr(new Date(bucket.maxEndMs))
      : '00:00';
    const hcId = 'hc-sleep-' + date;
    const entry = { date, bedtime, wake, hours, quality, source: 'health-connect', hcId };

    if (byDate.has(date)) {
      const idx = byDate.get(date);
      const existing = result[idx];
      // Preserve manual entries without hcId.
      if (existing && !existing.hcId) continue;
      const changed =
        existing.hours !== entry.hours ||
        existing.bedtime !== entry.bedtime ||
        existing.wake !== entry.wake ||
        existing.quality !== entry.quality ||
        existing.hcId !== entry.hcId;
      if (changed) {
        result[idx] = entry;
        updatedCount++;
      }
    } else {
      byDate.set(date, result.length);
      result.push(entry);
      addedCount++;
    }
  }

  result.sort((a, b) => String(a.date || '').localeCompare(String(b.date || '')));
  return { sleepHistory: result, addedCount, updatedCount };
}

function mergeHealthWeights(existingWeights, samples) {
  const result = Array.isArray(existingWeights) ? existingWeights.map(e => ({ ...e })) : [];
  const byDate = new Map();
  for (let i = 0; i < result.length; i++) {
    if (result[i] && result[i].date) byDate.set(result[i].date, i);
  }

  const latestByDate = new Map();
  if (Array.isArray(samples)) {
    for (const s of samples) {
      if (!s) continue;
      const rawVal = Number(s.value);
      if (!Number.isFinite(rawVal) || rawVal < 30 || rawVal > 300) continue;
      const d = _healthParseDate(s.endDate || s.startDate);
      if (!d) continue;
      const date = _healthLocalDateStr(d);
      const ts = d.getTime();
      const val = Math.round(rawVal * 10) / 10;
      const prev = latestByDate.get(date);
      if (!prev || ts >= prev.ts) {
        latestByDate.set(date, {
          ts,
          val,
          hcId: s.platformId || `hc-wt-${date}-${val}`,
        });
      }
    }
  }

  let addedCount = 0;
  let updatedCount = 0;

  for (const [date, item] of latestByDate.entries()) {
    const entry = { date, val: item.val, source: 'health-connect', hcId: item.hcId };
    if (byDate.has(date)) {
      const idx = byDate.get(date);
      const existing = result[idx];
      if (existing && !existing.hcId) continue;
      if (existing.val !== entry.val || existing.hcId !== entry.hcId) {
        result[idx] = entry;
        updatedCount++;
      }
    } else {
      byDate.set(date, result.length);
      result.push(entry);
      addedCount++;
    }
  }

  result.sort((a, b) => String(a.date || '').localeCompare(String(b.date || '')));
  return { weights: result, addedCount, updatedCount };
}

function _resolveWeightForDate(date, allWeights, profileWeight) {
  if (Array.isArray(allWeights) && allWeights.length > 0) {
    let exact = null;
    let priorOrEqual = null;
    let latest = null;
    for (const w of allWeights) {
      if (!w || !w.date) continue;
      const v = Number(w.val);
      if (!Number.isFinite(v) || v < 30 || v > 300) continue;
      if (w.date === date) exact = v;
      if (w.date <= date && (!priorOrEqual || w.date >= priorOrEqual.date)) {
        priorOrEqual = { date: w.date, val: v };
      }
      if (!latest || w.date >= latest.date) {
        latest = { date: w.date, val: v };
      }
    }
    if (exact !== null) return exact;
    if (priorOrEqual !== null) return priorOrEqual.val;
    if (latest !== null) return latest.val;
  }
  const pw = Number(profileWeight);
  if (Number.isFinite(pw) && pw >= 30 && pw <= 300) return pw;
  return null;
}

function mergeHealthBodyFat(existingBodyComp, samples, allWeights, profileWeight) {
  const result = Array.isArray(existingBodyComp) ? existingBodyComp.map(e => ({ ...e })) : [];
  const byDate = new Map();
  for (let i = 0; i < result.length; i++) {
    if (result[i] && result[i].date) byDate.set(result[i].date, i);
  }

  const latestByDate = new Map();
  if (Array.isArray(samples)) {
    for (const s of samples) {
      if (!s) continue;
      const rawBf = Number(s.value);
      if (!Number.isFinite(rawBf) || rawBf < 2 || rawBf > 60) continue;
      const d = _healthParseDate(s.endDate || s.startDate);
      if (!d) continue;
      const date = _healthLocalDateStr(d);
      const ts = d.getTime();
      const bf = Math.round(rawBf * 10) / 10;
      const prev = latestByDate.get(date);
      if (!prev || ts >= prev.ts) {
        latestByDate.set(date, {
          ts,
          bf,
          hcId: s.platformId || `hc-bf-${date}-${bf}`,
        });
      }
    }
  }

  let addedCount = 0;
  let updatedCount = 0;

  for (const [date, item] of latestByDate.entries()) {
    if (byDate.has(date)) {
      const existing = result[byDate.get(date)];
      if (existing && existing.method !== 'health-connect') continue;
    }

    const weight = _resolveWeightForDate(date, allWeights, profileWeight);
    if (weight === null) continue;

    const leanMass = Math.round(weight * (1 - item.bf / 100) * 10) / 10;
    const fatMass = Math.round(weight * (item.bf / 100) * 10) / 10;
    const entry = {
      date,
      bf: item.bf,
      leanMass,
      fatMass,
      weight,
      method: 'health-connect',
      hcId: item.hcId,
    };

    if (byDate.has(date)) {
      const idx = byDate.get(date);
      const existing = result[idx];
      const changed =
        existing.bf !== entry.bf ||
        existing.weight !== entry.weight ||
        existing.leanMass !== entry.leanMass ||
        existing.fatMass !== entry.fatMass ||
        existing.hcId !== entry.hcId;
      if (changed) {
        result[idx] = entry;
        updatedCount++;
      }
    } else {
      byDate.set(date, result.length);
      result.push(entry);
      addedCount++;
    }
  }

  result.sort((a, b) => String(a.date || '').localeCompare(String(b.date || '')));
  return { bodyComp: result, addedCount, updatedCount };
}

// ── Orchestrator ─────────────────────────────────────────────
async function syncHealthConnect({ force = false } = {}) {
  const plugin = getHealthPlugin();
  if (!plugin) {
    return { ok: false, skipped: true, reason: 'native-unavailable', counts: null, partialErrors: [] };
  }
  if (_healthSyncing) {
    return { ok: false, skipped: true, reason: 'in-flight', counts: null, partialErrors: [] };
  }
  if (!force && healthMeta.lastSyncAt) {
    const lastMs = Date.parse(healthMeta.lastSyncAt);
    if (Number.isFinite(lastMs) && Date.now() - lastMs < HEALTH_AUTO_SYNC_COOLDOWN_MS) {
      return { ok: true, skipped: true, reason: 'cooldown', counts: healthMeta.lastCounts, partialErrors: [] };
    }
  }

  _healthSyncing = true;
  const counts = {
    dailyDaysUpdated: 0,
    workoutsAdded: 0,
    workoutsThisWeekMins: 0,
    sleepAdded: 0,
    sleepUpdated: 0,
    weightsAdded: 0,
    weightsUpdated: 0,
    bodyFatAdded: 0,
    bodyFatUpdated: 0,
  };
  let attempted = 0;
  const partialErrors = [];

  try {
    const authStatus = await getHealthAuthorizationStatus();
    const authorized = Array.isArray(authStatus.readAuthorized) ? authStatus.readAuthorized : [];
    healthMeta.authorized = authorized;

    if (authorized.length === 0) {
      healthMeta.connected = false;
      save('fitdash_health_meta', healthMeta);
      _healthRefreshUI(['renderHealthConnectUI']);
      return { ok: false, skipped: true, reason: 'unauthorized', counts, partialErrors };
    }

    healthMeta.connected = true;
    const authSet = new Set(authorized);

    const startLocal = new Date();
    startLocal.setHours(0, 0, 0, 0);
    startLocal.setDate(startLocal.getDate() - (HEALTH_SYNC_WINDOW_DAYS - 1));
    const startDate = startLocal.toISOString();
    const endDate = new Date().toISOString();

    // 1. Daily aggregated steps & active calories
    let stepSamples = null;
    let calSamples = null;
    if (authSet.has('steps')) {
      attempted++;
      try {
        const res = await plugin.queryAggregated({
          dataType: 'steps',
          startDate,
          endDate,
          bucket: 'day',
          aggregation: 'sum',
        });
        stepSamples = res && Array.isArray(res.samples) ? res.samples : [];
      } catch (err) {
        partialErrors.push({ metric: 'steps', error: (err && err.message) || String(err) });
      }
    }
    if (authSet.has('calories')) {
      attempted++;
      try {
        const res = await plugin.queryAggregated({
          dataType: 'calories',
          startDate,
          endDate,
          bucket: 'day',
          aggregation: 'sum',
        });
        calSamples = res && Array.isArray(res.samples) ? res.samples : [];
      } catch (err) {
        partialErrors.push({ metric: 'calories', error: (err && err.message) || String(err) });
      }
    }
    if (stepSamples !== null || calSamples !== null) {
      const mergedDaily = mergeHealthDailyMetrics(healthDaily, stepSamples || [], calSamples || []);
      counts.dailyDaysUpdated = mergedDaily.daysUpdated;
      if (mergedDaily.daysUpdated > 0) {
        healthDaily = mergedDaily.daily;
        save('fitdash_health_daily', healthDaily);
      }
    }

    // 2. Workouts (paginated up to HEALTH_MAX_WORKOUT_PAGES pages)
    if (authSet.has('workouts')) {
      attempted++;
      try {
        const allWorkouts = [];
        let anchor = undefined;
        for (let page = 0; page < HEALTH_MAX_WORKOUT_PAGES; page++) {
          const opts = { startDate, endDate, limit: 100 };
          if (anchor) opts.anchor = anchor;
          const res = await plugin.queryWorkouts(opts);
          if (res && Array.isArray(res.workouts)) {
            allWorkouts.push(...res.workouts);
          }
          anchor = res && res.anchor ? res.anchor : undefined;
          if (!anchor) break;
        }
        const curWeek = typeof getWeekKey === 'function' ? getWeekKey() : healthWeekKeyForDate(getLocalDateStr());
        const mergedWo = mergeHealthWorkouts(cardioLog, allWorkouts, curWeek);
        counts.workoutsAdded = mergedWo.addedCount;
        counts.workoutsThisWeekMins = mergedWo.addedThisWeekMins;
        if (mergedWo.addedCount > 0 || mergedWo.cardioLog.length !== (Array.isArray(cardioLog) ? cardioLog.length : 0)) {
          cardioLog = mergedWo.cardioLog;
          save('fitdash_cardio_log', cardioLog);
        }
        if (mergedWo.addedThisWeekMins > 0) {
          if (lastCardioReset !== curWeek) {
            cardioMins = 0;
            lastCardioReset = curWeek;
          }
          cardioMins += mergedWo.addedThisWeekMins;
          save('fitdash_cardio', cardioMins);
          save('fitdash_cardio_week', lastCardioReset);
        }
      } catch (err) {
        partialErrors.push({ metric: 'workouts', error: (err && err.message) || String(err) });
      }
    }

    // 3. Sleep
    if (authSet.has('sleep')) {
      attempted++;
      try {
        const res = await plugin.readSamples({ dataType: 'sleep', startDate, endDate, limit: 500 });
        const samples = res && Array.isArray(res.samples) ? res.samples : [];
        const mergedSleep = mergeHealthSleepSamples(sleepHistory, samples);
        counts.sleepAdded = mergedSleep.addedCount;
        counts.sleepUpdated = mergedSleep.updatedCount;
        if (mergedSleep.addedCount > 0 || mergedSleep.updatedCount > 0) {
          sleepHistory = mergedSleep.sleepHistory;
          save('fitdash_sleep', sleepHistory);
        }
      } catch (err) {
        partialErrors.push({ metric: 'sleep', error: (err && err.message) || String(err) });
      }
    }

    // 4. Weight (before bodyFat so newly imported weights feed body composition)
    if (authSet.has('weight')) {
      attempted++;
      try {
        const res = await plugin.readSamples({ dataType: 'weight', startDate, endDate, limit: 500 });
        const samples = res && Array.isArray(res.samples) ? res.samples : [];
        const mergedW = mergeHealthWeights(weights, samples);
        counts.weightsAdded = mergedW.addedCount;
        counts.weightsUpdated = mergedW.updatedCount;
        if (mergedW.addedCount > 0 || mergedW.updatedCount > 0) {
          weights = mergedW.weights;
          save('fitdash_weights', weights);
        }
      } catch (err) {
        partialErrors.push({ metric: 'weight', error: (err && err.message) || String(err) });
      }
    }

    // 5. Body fat
    if (authSet.has('bodyFat')) {
      attempted++;
      try {
        const res = await plugin.readSamples({ dataType: 'bodyFat', startDate, endDate, limit: 500 });
        const samples = res && Array.isArray(res.samples) ? res.samples : [];
        const profileW =
          typeof userProfile !== 'undefined' && userProfile ? userProfile.weight : null;
        const mergedBF = mergeHealthBodyFat(bodyComp, samples, weights, profileW);
        counts.bodyFatAdded = mergedBF.addedCount;
        counts.bodyFatUpdated = mergedBF.updatedCount;
        if (mergedBF.addedCount > 0 || mergedBF.updatedCount > 0) {
          bodyComp = mergedBF.bodyComp;
          save('fitdash_bodycomp', bodyComp);
        }
      } catch (err) {
        partialErrors.push({ metric: 'bodyFat', error: (err && err.message) || String(err) });
      }
    }

    const syncSucceeded = attempted === 0 || partialErrors.length < attempted;
    if (syncSucceeded) {
      healthMeta.lastSyncAt = new Date().toISOString();
    }
    healthMeta.lastCounts = counts;
    save('fitdash_health_meta', healthMeta);

    _healthRefreshUI([
      'renderDashboard',
      'renderCardio',
      'renderSleep',
      'renderBodyComp',
      'renderProgress',
      'renderHealthConnectUI',
    ]);

    return { ok: syncSucceeded, counts, partialErrors };
  } finally {
    _healthSyncing = false;
  }
}

// ── Today Snapshot & Native Visibility Auto-Sync ─────────────
function getTodayHealthMetrics() {
  const today = getLocalDateStr();
  const entry = healthDaily && _isPlainHealthObject(healthDaily[today]) ? healthDaily[today] : null;
  return {
    steps: entry && Number.isFinite(Number(entry.steps)) ? Math.round(Number(entry.steps)) : 0,
    activeCalories:
      entry && Number.isFinite(Number(entry.activeCalories))
        ? Math.round(Number(entry.activeCalories))
        : 0,
  };
}

// ── UI Rendering & Handlers ──────────────────────────────────
const HEALTH_METRIC_LABELS = {
  steps: 'Steps',
  calories: 'Active Calories',
  workouts: 'Workouts',
  sleep: 'Sleep',
  weight: 'Weight',
  bodyFat: 'Body Fat',
};

function _formatHealthSyncTime(iso) {
  const d = _healthParseDate(iso);
  if (!d) return null;
  if (_healthLocalDateStr(d) === _healthLocalDateStr(new Date())) {
    return d.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
  }
  return d.toLocaleString([], { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' });
}

function _setHealthFeedback(msg, color) {
  if (typeof document === 'undefined') return;
  const el = document.getElementById('health-connect-feedback');
  if (!el) return;
  el.textContent = msg;
  el.style.color = color || 'var(--muted)';
}

function _formatHealthSyncSummary(res) {
  if (!res) return { text: 'Sync failed.', color: 'var(--red)' };
  if (res.skipped) {
    if (res.reason === 'in-flight') {
      return { text: 'Sync already in progress...', color: 'var(--muted)' };
    }
    if (res.reason === 'unauthorized') {
      return {
        text: 'Health Connect permissions were revoked. Reconnect or open Health Connect Settings.',
        color: 'var(--yellow)',
      };
    }
    if (res.reason === 'native-unavailable') {
      return { text: 'Health Connect is available in the Reprix Android app.', color: 'var(--muted)' };
    }
    if (res.reason === 'cooldown') {
      return { text: 'Already synced recently.', color: 'var(--muted)' };
    }
  }

  const c = res.counts || {};
  const parts = [];
  if (c.dailyDaysUpdated > 0) parts.push(`${c.dailyDaysUpdated} activity day${c.dailyDaysUpdated === 1 ? '' : 's'}`);
  if (c.workoutsAdded > 0) parts.push(`${c.workoutsAdded} cardio workout${c.workoutsAdded === 1 ? '' : 's'}`);
  const sleepTotal = (c.sleepAdded || 0) + (c.sleepUpdated || 0);
  if (sleepTotal > 0) parts.push(`${sleepTotal} sleep log${sleepTotal === 1 ? '' : 's'}`);
  const weightTotal = (c.weightsAdded || 0) + (c.weightsUpdated || 0);
  if (weightTotal > 0) parts.push(`${weightTotal} weight entr${weightTotal === 1 ? 'y' : 'ies'}`);
  const bfTotal = (c.bodyFatAdded || 0) + (c.bodyFatUpdated || 0);
  if (bfTotal > 0) parts.push(`${bfTotal} body fat entr${bfTotal === 1 ? 'y' : 'ies'}`);

  const errs = Array.isArray(res.partialErrors) ? res.partialErrors : [];
  if (!res.ok) {
    const firstErr = errs.length > 0 && errs[0] && errs[0].error ? errs[0].error : '';
    return {
      text: 'Sync failed: ' + (firstErr || 'Unable to read Health Connect data.'),
      color: 'var(--red)',
    };
  }
  if (errs.length > 0) {
    const failedNames = errs.map(e => HEALTH_METRIC_LABELS[e.metric] || e.metric).join(', ');
    const prefix = parts.length > 0 ? `Synced: ${parts.join(', ')}. ` : '';
    return {
      text: `${prefix}Some metrics failed (${failedNames}).`,
      color: 'var(--yellow)',
    };
  }
  if (parts.length > 0) {
    return { text: `Synced: ${parts.join(', ')}.`, color: 'var(--green)' };
  }
  return { text: 'Up to date — no new Health Connect entries.', color: 'var(--green)' };
}

function renderHealthDashboardCard() {
  if (typeof document === 'undefined') return;
  const wrap = document.getElementById('dash-health-wrap');
  const card = document.getElementById('dash-health-card');
  if (!wrap || !card) return;

  const { steps, activeCalories } = getTodayHealthMetrics();
  if (!healthMeta.connected && steps <= 0 && activeCalories <= 0) {
    wrap.hidden = true;
    return;
  }
  wrap.hidden = false;

  const stepGoal =
    typeof userGoals !== 'undefined' && userGoals && Number(userGoals.stepTarget) > 0
      ? Number(userGoals.stepTarget)
      : 8000;
  const pct = Math.min(100, Math.max(0, Math.round((steps / stepGoal) * 100)));
  const syncedTime = _formatHealthSyncTime(healthMeta.lastSyncAt);
  const syncLabel = syncedTime ? 'Synced ' + syncedTime : 'Ready to sync';
  const hasPlugin = Boolean(getHealthPlugin());

  card.innerHTML =
    `<div class="health-dash-top">` +
      `<span>${escapeHtml(syncLabel)}</span>` +
      (hasPlugin
        ? `<button type="button" class="btn-ghost health-dash-sync-btn" onclick="handleHealthSyncClick()">🔄 Sync</button>`
        : '') +
    `</div>` +
    `<div class="health-dash-grid">` +
      `<div class="health-dash-stat">` +
        `<div class="health-dash-val">${escapeHtml(String(steps.toLocaleString()))}</div>` +
        `<div class="health-dash-label">Steps · ${escapeHtml(String(pct))}% of ${escapeHtml(String(stepGoal.toLocaleString()))}</div>` +
      `</div>` +
      `<div class="health-dash-stat">` +
        `<div class="health-dash-val">${escapeHtml(String(activeCalories.toLocaleString()))} <span class="health-dash-unit">kcal</span></div>` +
        `<div class="health-dash-label">Active Calories</div>` +
      `</div>` +
    `</div>` +
    `<div class="health-dash-bar" role="progressbar" aria-valuenow="${escapeHtml(String(pct))}" aria-valuemin="0" aria-valuemax="100">` +
      `<div class="health-dash-fill${pct >= 100 ? ' goal-hit' : ''}" style="width:${escapeHtml(String(pct))}%"></div>` +
    `</div>`;
}

function renderHealthConnectUI() {
  renderHealthDashboardCard();
  if (typeof document === 'undefined') return;

  const statusEl = document.getElementById('health-connect-status');
  const metricsEl = document.getElementById('health-connect-metrics');
  const connectBtn = document.getElementById('health-connect-btn');
  const syncBtn = document.getElementById('health-sync-btn');
  const settingsBtn = document.getElementById('health-settings-btn');
  const disconnectBtn = document.getElementById('health-disconnect-btn');
  const setShow = (el, on) => {
    if (el) el.style.display = on ? '' : 'none';
  };

  if (!getHealthPlugin()) {
    if (statusEl) {
      statusEl.textContent =
        'Health Connect is available in the Reprix Android app (syncs Zepp, Samsung Health, Fitbit, and Wear OS automatically).';
    }
    setShow(connectBtn, false);
    setShow(syncBtn, false);
    setShow(settingsBtn, false);
    setShow(disconnectBtn, false);
    if (metricsEl) {
      metricsEl.innerHTML = '';
      metricsEl.style.display = 'none';
    }
    return;
  }

  if (!healthMeta.connected) {
    if (statusEl) {
      statusEl.textContent =
        'Not connected — link your fitness band via Android Health Connect (read-only).';
    }
    setShow(connectBtn, true);
    setShow(settingsBtn, true);
    setShow(syncBtn, false);
    setShow(disconnectBtn, false);
    if (metricsEl) {
      metricsEl.innerHTML = '';
      metricsEl.style.display = 'none';
    }
    return;
  }

  const formatted = _formatHealthSyncTime(healthMeta.lastSyncAt);
  const syncLine = formatted ? 'Last synced: ' + formatted : 'Never synced yet';
  if (statusEl) {
    statusEl.innerHTML =
      '<div class="cloud-status-line"><strong>Connected to Health Connect</strong></div>' +
      '<div class="cloud-note">' + escapeHtml(syncLine) + '</div>';
  }
  if (metricsEl) {
    const authList = Array.isArray(healthMeta.authorized) ? healthMeta.authorized : [];
    if (authList.length > 0) {
      metricsEl.innerHTML = authList
        .map(t => `<span class="health-badge">${escapeHtml(String(HEALTH_METRIC_LABELS[t] || t))}</span>`)
        .join('');
      metricsEl.style.display = '';
    } else {
      metricsEl.innerHTML = '';
      metricsEl.style.display = 'none';
    }
  }
  setShow(connectBtn, false);
  setShow(syncBtn, true);
  setShow(settingsBtn, true);
  setShow(disconnectBtn, true);
}

async function handleHealthConnectClick() {
  const btn = typeof document !== 'undefined' ? document.getElementById('health-connect-btn') : null;
  if (btn) btn.disabled = true;
  _setHealthFeedback('Connecting to Health Connect...', 'var(--muted)');
  try {
    const res = await connectHealthConnect();
    if (res && res.ok) {
      if (res.summary) {
        const fb = _formatHealthSyncSummary(res.summary);
        _setHealthFeedback('Connected! ' + fb.text, fb.color);
      } else {
        _setHealthFeedback('Connected to Health Connect!', 'var(--green)');
      }
    } else {
      _setHealthFeedback((res && res.error) || 'Failed to connect Health Connect.', 'var(--red)');
    }
  } catch (err) {
    _setHealthFeedback((err && err.message) || 'Failed to connect Health Connect.', 'var(--red)');
  } finally {
    if (btn) btn.disabled = false;
    renderHealthConnectUI();
  }
}

async function handleHealthSyncClick() {
  const syncBtn = typeof document !== 'undefined' ? document.getElementById('health-sync-btn') : null;
  const dashBtns =
    typeof document !== 'undefined' && typeof document.querySelectorAll === 'function'
      ? Array.from(document.querySelectorAll('.health-dash-sync-btn'))
      : [];
  if (syncBtn) syncBtn.disabled = true;
  dashBtns.forEach(b => { b.disabled = true; });
  _setHealthFeedback('Syncing from Health Connect...', 'var(--muted)');
  try {
    const res = await syncHealthConnect({ force: true });
    const fb = _formatHealthSyncSummary(res);
    _setHealthFeedback(fb.text, fb.color);
  } catch (err) {
    _setHealthFeedback((err && err.message) || 'Sync failed.', 'var(--red)');
  } finally {
    if (syncBtn) syncBtn.disabled = false;
    dashBtns.forEach(b => { b.disabled = false; });
    if (typeof document !== 'undefined' && typeof document.querySelectorAll === 'function') {
      document.querySelectorAll('.health-dash-sync-btn').forEach(b => { b.disabled = false; });
    }
  }
}

function handleHealthDisconnectClick() {
  if (
    typeof confirm === 'function' &&
    !confirm('Disconnect Health Connect? Your already-synced workouts, sleep, and weight stay safely in Reprix.')
  ) {
    return;
  }
  disconnectHealthConnect();
  _setHealthFeedback('Health Connect disconnected.', 'var(--muted)');
}

if (typeof document !== 'undefined' && typeof document.addEventListener === 'function' && getHealthPlugin()) {
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible' && healthMeta.connected) {
      syncHealthConnect({ force: false });
    }
  });
}
