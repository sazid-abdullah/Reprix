// ══ QUICK LOG (dashboard one-tap logging) ═════════════════════
let favoriteFoods = safeLoad('fitdash_fav_foods', []);
if(!Array.isArray(favoriteFoods)) favoriteFoods = [];
let qlActiveExercise = null;
let _qlSetSeq = 0;

function _cloneQuickFoodMicros(raw) {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  const out = {};
  let hasVal = false;
  for (const [k, v] of Object.entries(raw)) {
    const n = Number(v);
    if (Number.isFinite(n) && n >= 0) {
      out[k] = n;
      hasVal = true;
    }
  }
  return hasVal ? out : null;
}

function _resolveQuickFoodMicros(button) {
  if (!button || !button.dataset) return null;
  if (button.dataset.micros) {
    try {
      const parsed = JSON.parse(button.dataset.micros);
      const cloned = _cloneQuickFoodMicros(parsed);
      if (cloned) return cloned;
    } catch (_) {}
  }
  const name = button.dataset.name;
  if (name && Array.isArray(favoriteFoods)) {
    const fav = favoriteFoods.find(f => f && f.name === name);
    if (fav && fav.micros) return _cloneQuickFoodMicros(fav.micros);
  }
  return null;
}

const QL_LOOKBACK_DAYS = 30;
const QL_MAX_FOODS = 8;
const QL_MAX_EXERCISES = 6;

function qlCutoffDate() {
  const d = new Date();
  d.setDate(d.getDate() - QL_LOOKBACK_DAYS);
  return dateToStableStr(d);
}

function isFavoriteFood(name) { return favoriteFoods.some(f => f.name === name); }

function toggleFavoriteFoodFromEntry(idx) {
  const entry = (calorieLog[getLocalDateStr()] || [])[idx];
  if(!entry || !entry.name) return;
  if(isFavoriteFood(entry.name)) {
    favoriteFoods = favoriteFoods.filter(f => f.name !== entry.name);
  } else {
    const fav = {
      name: entry.name,
      kcal: entry.calories,
      protein: entry.protein,
      carbs: entry.carbs,
      fat: entry.fat,
      grams: entry.grams,
      country: entry.country || 'INT',
    };
    const micros = _cloneQuickFoodMicros(entry.micros);
    if (micros) fav.micros = micros;
    favoriteFoods.push(fav);
  }
  save('fitdash_fav_foods', favoriteFoods);
  renderCalorieTracker();
}

function unpinFavoriteFood(name) {
  favoriteFoods = favoriteFoods.filter(f => f.name !== name);
  save('fitdash_fav_foods', favoriteFoods);
  renderCalorieTracker();
}

// Pinned foods first, then the most frequently logged foods from the last 30 days.
function getQuickFoods() {
  const cutoff = qlCutoffDate();
  const counts = {};
  const favKeys = new Set(favoriteFoods.map(f => String(f.name || '').trim().toLowerCase()));
  Object.entries(calorieLog)
    .sort(([a], [b]) => a.localeCompare(b))
    .forEach(([date, entries]) => {
      if(date < cutoff || !Array.isArray(entries)) return;
      entries.forEach(e => {
        if(!e || !e.name) return;
        const trimmed = String(e.name).trim();
        const key = trimmed.toLowerCase();
        if(!counts[key]) counts[key] = { n: 0, item: null };
        counts[key].n++;
        const eMicros = _cloneQuickFoodMicros(e.micros);
        counts[key].item = {
          name: trimmed,
          kcal: e.calories,
          protein: e.protein,
          carbs: e.carbs,
          fat: e.fat,
          grams: e.grams,
          country: e.country || 'INT',
          ...(eMicros ? { micros: eMicros } : {}),
        };
      });
    });
  const frequent = Object.values(counts)
    .filter(c => c.n >= 2 && !favKeys.has(c.item.name.toLowerCase()))
    .sort((a, b) => b.n - a.n)
    .map(c => c.item);
  return [...favoriteFoods.map(f => ({ ...f, pinned: true })), ...frequent].slice(0, QL_MAX_FOODS);
}

// Pinned exercises first, then most-logged in the last 30 days, then the plan's first moves.
function getQuickExercises() {
  const cutoff = qlCutoffDate();
  const counts = {};
  sessions.forEach(s => {
    if(String(s.date) < cutoff) return;
    setsFromSession(s).forEach(set => { counts[set.exName] = (counts[set.exName] || 0) + 1; });
  });
  const names = [...favoriteExercises];
  Object.entries(counts).sort((a, b) => b[1] - a[1]).forEach(([name]) => { if(!names.includes(name)) names.push(name); });
  if(names.length < 4) {
    getFullWorkoutPlan().forEach(b => b.exercises.forEach(ex => { if(!names.includes(ex.name)) names.push(ex.name); }));
  }
  return names.slice(0, QL_MAX_EXERCISES);
}

function qlFoodButton(item) {
  const micros = _cloneQuickFoodMicros(item.micros);
  const microAttr = micros ? ` data-micros="${escapeHtml(JSON.stringify(micros))}"` : '';
  const attrs = `data-name="${escapeHtml(item.name)}" data-kcal="${item.kcal||0}" data-protein="${item.protein||0}" data-carbs="${item.carbs||0}" data-fat="${item.fat||0}" data-grams="${item.grams||0}" data-country="${escapeHtml(item.country||'INT')}"${microAttr}`;
  return `<span class="ql-pill-wrap"><button class="pill-btn" onclick="quickLogFood(this)" ${attrs} aria-label="Log ${escapeHtml(item.name)}, ${item.kcal||0} calories">${item.pinned ? '★ ' : ''}${escapeHtml(item.name)} · ${item.kcal||0}</button>${item.pinned ? `<button class="del-btn del-btn-sm" onclick="unpinFavoriteFood(this.dataset.name)" data-name="${escapeHtml(item.name)}" title="Unpin" aria-label="Unpin ${escapeHtml(item.name)}">×</button>` : ''}</span>`;
}

function renderQuickLog() {
  const el = document.getElementById('quick-log');
  if(!el) return;
  const today = getLocalDateStr();

  const waterGoal = userGoals.waterTarget || 3000;
  const waterMl = waterLog.date === today ? waterLog.ml : 0;
  const sleepToday = sleepHistory.find(s => s.date === today);
  const lastSleep = [...sleepHistory].filter(s => s.date !== today).sort((a, b) => b.date.localeCompare(a.date))[0];
  const todayW = weights.find(w => w.date === today);
  const latestW = weights.length ? weights.reduce((best, w) => (!best || w.date > best.date) ? w : best, null) : null;
  const foodEntries = calorieLog[today] || [];
  const kcal = foodEntries.reduce((sum, e) => sum + (e.calories || 0), 0);
  const kcalTarget = getTodayCalorieTarget();
  const cardioTarget = userProfile.cardioFocus === 'cardio' ? 300 : 150;
  const trainedToday = sessions.some(s => typeof s.date === 'string' && s.date.startsWith(today));

  const chip = (icon, value, label, done) =>
    `<div class="ql-chip${done ? ' done' : ''}"><div class="ql-chip-val">${icon} ${value}</div><div class="ql-chip-label">${label}</div></div>`;

  let html = `<div class="ql-status">
    ${chip('💧', `${waterMl}<span class="ql-chip-sub">/${waterGoal}</span>`, 'Water ml', waterMl >= waterGoal)}
    ${chip('😴', sleepToday ? `${sleepToday.hours}h` : '—', 'Sleep', !!sleepToday)}
    ${chip('⚖️', todayW ? todayW.val : '—', 'Weight kg', !!todayW)}
    ${chip('🍽️', `${kcal}<span class="ql-chip-sub">/${kcalTarget}</span>`, 'Calories', kcal > 0)}
    ${chip('🏃', `${cardioMins}<span class="ql-chip-sub">/${cardioTarget}</span>`, 'Cardio wk', cardioMins >= cardioTarget)}
    ${chip('🏋️', trainedToday ? '✓' : '—', 'Workout', trainedToday)}
  </div>`;

  html += `<div class="ql-row"><div class="ql-label">💧 Water</div><div class="ql-actions">
    <button class="pill-btn" onclick="quickAddWater(250)">+250 ml</button>
    <button class="pill-btn" onclick="quickAddWater(500)">+500 ml</button>
    <button class="pill-btn" onclick="quickAddWater(1000)">+1 L</button>
  </div></div>`;

  html += `<div class="ql-row"><div class="ql-label">⚖️ Weight</div><div class="ql-actions">
    <input type="number" id="ql-weight" class="ql-input" step="0.1" min="30" max="300" placeholder="kg" value="${todayW ? todayW.val : (latestW ? latestW.val : '')}" aria-label="Today's weight in kg">
    <button class="pill-btn" onclick="quickLogWeight()">${todayW ? 'Update' : 'Log'}</button>
  </div></div>`;

  const sleepBtn = sleepToday
    ? `<span class="ql-note">Logged ${sleepToday.hours}h (${escapeHtml(sleepToday.bedtime)}→${escapeHtml(sleepToday.wake)})</span>`
    : lastSleep
      ? `<button class="pill-btn" onclick="quickLogSleepLikeLast()">Same as last · ${escapeHtml(lastSleep.bedtime)}→${escapeHtml(lastSleep.wake)} (${lastSleep.hours}h)</button>`
      : '';
  html += `<div class="ql-row"><div class="ql-label">😴 Sleep</div><div class="ql-actions">
    ${sleepBtn}
    <button class="pill-btn" onclick="qlScrollTo('sleep-bedtime')">${sleepToday ? 'Edit' : 'Enter times…'}</button>
  </div></div>`;

  html += `<div class="ql-row"><div class="ql-label">🏃 Cardio</div><div class="ql-actions">
    <button class="pill-btn" onclick="quickAddCardio(10)">+10 min</button>
    <button class="pill-btn" onclick="quickAddCardio(20)">+20 min</button>
    <button class="pill-btn" onclick="quickAddCardio(30)">+30 min</button>
  </div></div>`;

  const foods = getQuickFoods();
  html += `<div class="ql-row"><div class="ql-label">🍽️ Meals</div><div class="ql-actions">
    ${foods.map(qlFoodButton).join('')}
    <button class="pill-btn" onclick="qlScrollTo('food-name-input')">Other food…</button>
  </div></div>`;
  if(!favoriteFoods.length) html += `<div class="ql-hint">Tap ☆ on a logged food below to pin it here. Foods you log often appear automatically.</div>`;

  html += `<div class="ql-row"><div class="ql-label">🏋️ Workout</div><div class="ql-actions">
    <button class="pill-btn" onclick="openPreWorkout()">▶ Start guided</button>
    ${trainedToday ? '' : '<button class="pill-btn" onclick="quickMarkWorkoutDone()">✓ Mark done</button>'}
  </div></div>`;

  const exercises = getQuickExercises();
  html += `<div class="ql-row"><div class="ql-label">💪 Sets</div><div class="ql-actions">
    ${exercises.map(name => {
      const sug = suggestTopSet(name, LEVEL_CONFIG[trainingLevel]);
      return `<button class="pill-btn${qlActiveExercise === name ? ' active' : ''}" onclick="openQuickSet(this.dataset.ex)" data-ex="${escapeHtml(name)}">${isFavoriteExercise(name) ? '★ ' : ''}${escapeHtml(name)}${sug ? ` · ${formatSet(sug.weight, sug.reps)}` : ''}</button>`;
    }).join('')}
  </div></div>`;

  if(qlActiveExercise) {
    const sug = suggestTopSet(qlActiveExercise, LEVEL_CONFIG[trainingLevel]);
    html += `<div class="ql-set-form">
      <div style="font-size:13px;font-weight:700;margin-bottom:4px">${escapeHtml(qlActiveExercise)}</div>
      <div class="ql-hint" style="margin:0 0 8px">${sug
        ? `Last: ${formatSet(sug.last.weight, sug.last.reps)}${sug.lastE1RM ? ` (e1RM ${sug.lastE1RM} kg)` : ''} · Suggested: <strong style="color:var(--green)">${formatSet(sug.weight, sug.reps)}</strong> — ${escapeHtml(sug.reason)}`
        : 'No history yet — log your first set.'}</div>
      <div class="ql-actions">
        <input type="number" id="ql-set-weight" class="ql-input" step="0.25" min="0" placeholder="kg" value="${sug ? sug.weight : ''}" aria-label="Weight in kg">
        <input type="number" id="ql-set-reps" class="ql-input" step="1" min="0" placeholder="reps" value="${sug ? sug.reps : ''}" aria-label="Reps">
        <button class="pill-btn active" onclick="quickLogSet()">✓ Log set</button>
        <button class="pill-btn" onclick="toggleFavoriteExercise(this.dataset.ex)" data-ex="${escapeHtml(qlActiveExercise)}">${isFavoriteExercise(qlActiveExercise) ? '★ Unpin' : '☆ Pin'}</button>
        <button class="pill-btn" onclick="closeQuickSet()">Close</button>
      </div>
    </div>`;
  }

  el.innerHTML = html;
}

function qlScrollTo(id) {
  const target = document.getElementById(id);
  if(!target) return;
  target.scrollIntoView({ behavior: 'smooth', block: 'center' });
  setTimeout(() => target.focus(), 300);
}

function quickAddWater(ml) {
  addWater(ml);
  showUndoToast(`+${ml} ml water`, () => {
    waterLog.ml = Math.max(0, waterLog.ml - ml);
    save('fitdash_water', waterLog);
    renderWater();
  });
}

function quickAddCardio(mins) {
  if(!addCardioMinutes(mins)) return;
  showUndoToast(`+${mins} min cardio`, () => {
    cardioMins = Math.max(0, cardioMins - mins);
    save('fitdash_cardio', cardioMins);
    renderCardio();
  });
}

function quickLogWeight() {
  const input = document.getElementById('ql-weight');
  if(!input) return;
  const today = getLocalDateStr();
  const previous = weights.find(w => w.date === today);
  if(!recordWeight(parseFloat(input.value))) return;
  renderDashboard();
  showUndoToast(`Weight logged: ${input.value} kg`, () => {
    weights = weights.filter(w => w.date !== today);
    if(previous) weights.push(previous);
    save('fitdash_weights', weights);
    renderProgress();
    renderDashboard();
  });
}

function quickLogSleepLikeLast() {
  const today = getLocalDateStr();
  const last = [...sleepHistory].filter(s => s.date !== today).sort((a, b) => b.date.localeCompare(a.date))[0];
  if(!last) return;
  sleepHistory = sleepHistory.filter(s => s.date !== today);
  sleepHistory.push({ date: today, bedtime: last.bedtime, wake: last.wake, hours: last.hours, quality: last.quality });
  save('fitdash_sleep', sleepHistory);
  renderSleep();
  showUndoToast(`Sleep logged: ${last.hours}h`, () => {
    sleepHistory = sleepHistory.filter(s => s.date !== today);
    save('fitdash_sleep', sleepHistory);
    renderSleep();
  });
}

function quickLogFood(button) {
  const micros = _resolveQuickFoodMicros(button);
  const result = (micros && typeof addFoodEntry === 'function')
    ? addFoodEntry(
        button.dataset.name,
        Number(button.dataset.grams) || 0,
        Number(button.dataset.kcal) || 0,
        Number(button.dataset.protein) || 0,
        Number(button.dataset.carbs) || 0,
        Number(button.dataset.fat) || 0,
        'quick',
        button.dataset.country || 'INT',
        { micros }
      )
    : addQuickFoodEntryFromButton(button);
  if(!result) return;
  const { date, entry } = result;
  showUndoToast(`Logged ${button.dataset.name}`, () => {
    const entries = calorieLog[date];
    if(!Array.isArray(entries)) return;
    const idx = entries.indexOf(entry);
    if(idx === -1) return;
    entries.splice(idx, 1);
    save('fitdash_calorie_log', calorieLog);
    renderCalorieTracker();
  });
}

function getTodayQuickSession() {
  const today = getLocalDateStr();
  const existing = sessions.find(s => s.quick && s.date === today);
  if(existing) return { session: existing, created: false };
  const session = { date: today, notes: 'Quick log', quick: true, exercises: {}, setsCompleted: 0, volumeKg: 0, id: Date.now() };
  sessions.push(session);
  return { session, created: true };
}

function quickMarkWorkoutDone() {
  const { session, created } = getTodayQuickSession();
  const wasChecked = checklist.workout;
  save('fitdash_sessions', sessions);
  checklist.workout = true;
  save('fitdash_check', checklist);
  renderDashboard();
  renderTrainingHistory();
  showUndoToast('Workout marked done', () => {
    checklist.workout = wasChecked;
    save('fitdash_check', checklist);
    if(created && !Object.keys(session.exercises).length) {
      sessions = sessions.filter(s => s !== session);
      save('fitdash_sessions', sessions);
    }
    renderDashboard();
    renderTrainingHistory();
  });
}

function openQuickSet(name) {
  qlActiveExercise = qlActiveExercise === name ? null : name;
  renderQuickLog();
  if(qlActiveExercise) setTimeout(() => { const r = document.getElementById('ql-set-reps'); if(r) r.focus(); }, 50);
}

function closeQuickSet() {
  qlActiveExercise = null;
  renderQuickLog();
}

function quickLogSet() {
  const name = qlActiveExercise;
  if(!name) return;
  const weightRaw = document.getElementById('ql-set-weight').value.trim();
  const weight = weightRaw === '' ? 0 : parseFloat(weightRaw);
  const reps = parseInt(document.getElementById('ql-set-reps').value, 10);
  if(!Number.isFinite(weight) || weight < 0) { alert('Weight cannot be negative.'); return; }
  if(!Number.isFinite(reps) || reps <= 0) { alert('Enter the reps you completed (at least 1).'); return; }

  const priorBest = getExerciseBests()[name];
  const wasChecked = checklist.workout;
  const { session, created } = getTodayQuickSession();
  const nowTs = Date.now();
  let key = `Q-${nowTs}-${++_qlSetSeq}`;
  while (session.exercises[key]) {
    key = `Q-${nowTs}-${++_qlSetSeq}`;
  }
  session.exercises[key] = { weight, reps, exName: name, setLabel: 'Quick set' };
  session.setsCompleted = Object.keys(session.exercises).length;
  session.volumeKg = Math.round(Object.values(session.exercises).reduce((sum, e) => sum + (e.weight || 0) * (e.reps || 0), 0));

  const prKey = PR_KEY_MAP[name] || name;
  const prevPR = prs[prKey] ? { ...prs[prKey] } : null;
  let prUpdated = false;
  if(weight > 0 && (!prevPR || weight > prevPR.weight)) {
    prs[prKey] = { weight, date: getLocalDateStr() };
    save('fitdash_prs', prs);
    prUpdated = true;
  }
  checklist.workout = true;
  save('fitdash_check', checklist);
  save('fitdash_sessions', sessions);
  renderDashboard();
  renderTrainingHistory();
  if (soundEnabled) playSound();
  if (hapticsEnabled) playHaptic();

  const e1rm = estimate1RM(weight, reps);
  const prNote = priorBest && priorBest.e1rm > 0 && e1rm > priorBest.e1rm ? ` · 🏆 e1RM PR ${e1rm} kg` : '';
  showUndoToast(`${name}: ${formatSet(weight, reps)}${prNote}`, () => {
    delete session.exercises[key];
    if(created && !Object.keys(session.exercises).length) {
      sessions = sessions.filter(s => s !== session);
      checklist.workout = wasChecked;
      save('fitdash_check', checklist);
    }
    session.setsCompleted = Object.keys(session.exercises).length;
    session.volumeKg = Math.round(Object.values(session.exercises).reduce((sum, e) => sum + (e.weight || 0) * (e.reps || 0), 0));
    if(prUpdated && prs[prKey]?.weight === weight) {
      if(prevPR) prs[prKey] = prevPR; else delete prs[prKey];
      save('fitdash_prs', prs);
    }
    save('fitdash_sessions', sessions);
    renderDashboard();
    renderTrainingHistory();
  });
}

renderQuickLog();
