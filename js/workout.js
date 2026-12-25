// ══ WORKOUT ENGINE ══════════════════════════════════════════

const WORKOUT_PLAN = [
  { id:'A', name:'Legs & Calves', type:'Superset',
    info:'A1 → rest → A2 → rest. 3 full rounds before Block B.',
    exercises:[
      { code:'A1', equip:['dumbbells'], name:'Dumbbell Goblet Squat',
        muscle:'Quads · Glutes · Core',
        tips:'Keep chest tall, elbows inside knees at bottom. Drive through heels.' },
      { code:'A2', equip:['dumbbells'], name:'Standing Calf Raises',
        muscle:'Gastrocnemius · Soleus',
        tips:'Full range — heel below platform on stretch, full rise on toes. Pause at top.' },
    ]
  },
  { id:'B', name:'Back · Chest · Back', type:'Giant Set',
    info:'B1 → B2 → B3 back-to-back. Long rest only after B3.',
    exercises:[
      { code:'B1', equip:['dumbbells'], name:'DB Pullover',
        muscle:'Lats · Serratus · Long-head Tricep',
        tips:'Slight elbow bend. Feel the stretch at bottom, squeeze lats at top. Do NOT flare ribs.' },
      { code:'B2', equip:['barbell'], name:'Barbell Floor Press',
        muscle:'Chest · Triceps · Front Delt',
        tips:'Touch triceps to floor each rep — full stop removes stretch reflex. Tuck elbows slightly.' },
      { code:'B3', equip:['dumbbells'], name:'DB Bent-Over Row',
        muscle:'Mid Back · Rhomboids · Biceps',
        tips:'Hinge to ~45°. Drive elbows back — not up. Squeeze for 1s at top. Neutral spine.' },
    ]
  },
  { id:'C', name:'Full Body Finish', type:'Circuit',
    info:'C1→C2→C3→C4→C5→C6 minimal rest between moves. 3 rounds.',
    exercises:[
      { code:'C1', equip:['barbell'], name:'BB Overhead Press',
        muscle:'Shoulders · Triceps · Upper Traps',
        tips:'Bar path slightly back over skull at top. Don\'t lean back. Lock out fully overhead.' },
      { code:'C2', equip:['dumbbells'], name:'DB Lateral Raises',
        muscle:'Lateral Deltoid',
        tips:'Lead with elbows, not wrists. Slight forward lean. Stop at shoulder height — don\'t shrug.' },
      { code:'C3', equip:['barbell'], name:'BB Glute Bridges',
        muscle:'Glutes · Hamstrings',
        tips:'Drive hips to ceiling. Squeeze glutes HARD at top for 1 sec. Bar across hip crease.' },
      { code:'C4', equip:['barbell|dumbbells'], name:'BB / DB Bicep Curls',
        muscle:'Biceps · Brachialis',
        tips:'Elbows pinned to sides. Supinate wrist at top. Full extension at bottom — no cheating.' },
      { code:'C5', equip:['dumbbells'], name:'DB Floor Skullcrushers',
        muscle:'Long Head Tricep',
        tips:'Upper arms vertical, only forearms move. Lower until DBs touch temples — full stretch.' },
      { code:'C6', equip:['dumbbells'], name:'DB Reverse Flyes',
        muscle:'Rear Delts · Mid Traps · Rhomboids',
        tips:'Hinge forward, slight elbow bend. Arc arms out to sides — feel rear delt squeeze at top.' },
    ]
  }
];

const GYM_WORKOUT_PLAN = [
  { id:'A', name:'Legs & Calves', type:'Superset',
    info:'Choose leg press, V-squat, hack squat, belt squat, or alternating leg extension/curl. Train calves between leg sets.',
    exercises:[
      { code:'GA1', equip:['machines'], name:'Leg Press', muscle:'Quads · Glutes', tips:'Use a machine that fits you. Start easy, then progress from 20–25 reps to hard 5–10 rep sets. Keep the range controlled.' },
      { code:'GA2', equip:['machines'], name:'Seated Calf Press', muscle:'Gastrocnemius · Soleus', tips:'Perform between leg sets with little rest. Use a full stretch and full contraction. Skip the first warmup set if experienced.' },
    ]
  },
  { id:'B', name:'Back · Chest · Back', type:'Giant Set',
    info:'Lat pulldown → chest press → machine row. Move between exercises with minimal rest and rest fully after the row.',
    exercises:[
      { code:'GB1', equip:['machines'], name:'Lat Pulldown', muscle:'Vertical Back · Lats', tips:'Choose a pulldown or chin-up option. Use 20–25 reps for the easy warmup, then progress toward hard 5–10 rep sets.' },
      { code:'GB2', equip:['machines'], name:'Machine Chest Press', muscle:'Chest · Triceps', tips:'Prefer a machine. If occupied, use an incline or another chest press that lets you control the full range.' },
      { code:'GB3', equip:['machines'], name:'Machine Row', muscle:'Horizontal Back · Rhomboids', tips:'Use a machine or cable row. Complete the full giant set before taking the longer 1–2 minute rest.' },
    ]
  },
  { id:'C', name:'Finishing Circuit', type:'Circuit',
    info:'Shoulders → adductors → abductors → arms → rear delts. Rest briefly between exercises and fully after each round.',
    exercises:[
      { code:'GC1', equip:['machines'], name:'Machine Shoulder Press', muscle:'Shoulders · Triceps', tips:'Use 15–20 reps for the hard warmup, then 10–15 and 8–10 reps for working rounds.' },
      { code:'GC2', equip:['dumbbells'], name:'Dumbbell Lateral Raise', muscle:'Lateral Delts', tips:'Keep the movement controlled and stop around shoulder height. Use 10–15 reps in the first three rounds.' },
      { code:'GC3', equip:['machines'], name:'Adductor Machine', muscle:'Inner Thighs', tips:'Use at least 8 reps on hard rounds. Choose a load that stays controlled through the full range.' },
      { code:'GC4', equip:['machines'], name:'Abductor Machine', muscle:'Glutes · Outer Hips', tips:'Use at least 8 reps on hard rounds. Avoid bouncing or rushing the range of motion.' },
      { code:'GC5', equip:['dumbbells'], name:'Dumbbell Curls', muscle:'Biceps', tips:'Keep elbows stable. Use 15–20 reps for the warmup, then 10–15 and 5–10 reps.' },
      { code:'GC6', equip:['machines'], name:'Cable Extensions', muscle:'Triceps', tips:'Use any safe cable triceps variation. Keep the upper arm controlled and use the target rep ranges.' },
      { code:'GC7', equip:['machines'], name:'Reverse Pec-Deck Rear Delts', muscle:'Rear Delts · Upper Back', tips:'This is the preference exercise. Substitute another rear-delt or glute exercise if needed.' },
    ]
  }
];

let trainingCategory = getActiveRoutine().category;

function formTargetIcon() {
  return '<svg class="fg-ic" viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><path d="M12 3a9 9 0 1 0 0.01 0M12 7a5 5 0 1 0 0.01 0"/><path d="M12 10.5a1.5 1.5 0 1 0 0.01 0Z" fill="currentColor"/></svg>';
}

function switchTrainingCategory(category) {
  const target = category === 'gym' ? 'gym' : 'home';
  if(getActiveRoutine().category === target) { applyTrainingCategory(target); return; }
  let r = routines.find(x => x.category === target);
  if(!r) {
    r = { id: newRoutineId(), name: target === 'gym' ? 'Gym' : 'Home', category: target, level: null, swaps: {}, skip: [] };
    routines.push(r);
  }
  activateRoutine(r.id);
}

function applyTrainingCategory(category) {
  trainingCategory = category === 'gym' ? 'gym' : 'home';
  save('fitdash_training_category', trainingCategory);
  const isGym = trainingCategory === 'gym';
  const tag = document.getElementById('training-category-tag');
  if(tag) tag.textContent = isGym ? 'Full Body · Gym Program' : 'Full Body · Home Gym';
  const warmup = document.getElementById('training-warmup-desc');
  if(warmup) warmup.textContent = isGym
    ? '5–10 min moderate cardio on a machine before weights. Use an incline if using a treadmill.'
    : 'Brisk walk or light jog in place. Moderate pace — break a light sweat, warm the joints before loading.';
  switchLevel(trainingLevel);
  _cachedFullPlanDeps = '';
}

let customExercises = safeLoad('fitdash_custom_ex', []);
if(!Array.isArray(customExercises)) customExercises = [];
let workoutOverrides = safeLoad('fitdash_overrides', {}); // format: { exCode: 'targetBlockId' }
if(!workoutOverrides || typeof workoutOverrides !== 'object' || Array.isArray(workoutOverrides)) workoutOverrides = {};

let _cachedFullPlan = null;
let _cachedFullPlanDeps = '';

function getFullWorkoutPlan() {
  const deps = JSON.stringify({ c: trainingCategory, cx: customExercises, wo: workoutOverrides, r: getRoutinePlanDeps() });
  if (_cachedFullPlan && _cachedFullPlanDeps === deps) return _cachedFullPlan;
  _cachedFullPlanDeps = deps;
  const plan = JSON.parse(JSON.stringify(trainingCategory === 'gym' ? GYM_WORKOUT_PLAN : WORKOUT_PLAN));
  applyRoutineToPlan(plan);
  
  // Create the dedicated Custom Block pool
  let customBlock = {
    id: '🛠️',
    name: 'Custom Block',
    type: 'Custom Pool',
    info: 'Your library of extra exercises.',
    exercises: []
  };
  
  // Load custom exercises directly into the custom block pool
  customExercises.forEach(cx => {
    customBlock.exercises.push({
      code: cx.code, name: cx.name, muscle: cx.muscle, tips: cx.tips, _isCustom: true, _id: cx.id,
      ...(cx.formGuide ? { formGuide: cx.formGuide } : {}),
    });
  });

  plan.push(customBlock);

  // Apply overrides to move exercises between blocks
  const allEx = [];
  plan.forEach(b => {
    b.exercises.forEach(e => {
      e._originalBlock = b.id;
      allEx.push({ ex: e, currentBlock: workoutOverrides[e.code] || b.id });
    });
  });

  // Re-distribute exercises into their target blocks
  plan.forEach(b => b.exercises = []); 
  allEx.forEach(item => {
    let target = plan.find(b => b.id === item.currentBlock);
    if (!target) target = customBlock; // Fallback to Custom Block
    target.exercises.push(item.ex);
  });

  // Ensure blocks are sorted alphabetically, but keep Custom Block at the bottom
  plan.sort((a,b) => {
    if (a.id === '🛠️') return 1;
    if (b.id === '🛠️') return -1;
    return a.id.localeCompare(b.id);
  });
  
  _cachedFullPlan = plan;
  return plan;
}

// Built-in, offline guided recovery flows. Each move is timed in seconds.
const RECOVERY_ROUTINES = {
  mobility: [
    { title: '5 Min Morning Mobility', subtitle: 'Wake up the spine, hips and shoulders', moves: [
      { name: 'Cat-Cow', secs: 45, cue: 'On all fours, round then arch the spine slowly with the breath.' },
      { name: 'World\'s Greatest Stretch', secs: 60, cue: 'Lunge, elbow to instep, then rotate the arm to the ceiling. 30 s per side.' },
      { name: 'Thoracic Open Book', secs: 60, cue: 'Lie on your side, knees bent, open the top arm across. 30 s per side.' },
      { name: 'Deep Squat Hold', secs: 45, cue: 'Heels down, elbows pushing knees out, chest tall.' },
      { name: 'Arm Circles', secs: 30, cue: 'Big slow circles forwards, then backwards.' },
      { name: 'Child\'s Pose Breathing', secs: 60, cue: 'Sink the hips back, breathe into the lower back.' } ] },
    { title: '10 Min Joint Warm-Up', subtitle: 'Head-to-toe joint circles', moves: [
      { name: 'Neck Half-Circles', secs: 45, cue: 'Ear to shoulder, chin to chest, other ear. Never force the end range.' },
      { name: 'Shoulder Rolls + Circles', secs: 60, cue: 'Roll up, back and down; then full arm circles.' },
      { name: 'Wrist & Elbow Circles', secs: 45, cue: 'Interlace fingers and draw figure-eights.' },
      { name: 'Hip Circles', secs: 60, cue: 'Hands on hips, big slow circles both ways.' },
      { name: 'Leg Swings', secs: 90, cue: 'Front-to-back then side-to-side, 45 s per leg, hold a wall.' },
      { name: 'Knee & Ankle Circles', secs: 60, cue: 'Feet together, small knee circles, then roll each ankle.' },
      { name: 'Bodyweight Good Morning', secs: 60, cue: 'Soft knees, hinge at the hips, flat back.' },
      { name: 'Slow Bodyweight Squat', secs: 60, cue: '3 s down, 1 s up, full range.' } ] },
  ],
  stretch: [
    { title: '8 Min Hips & Hamstrings', subtitle: 'Lower-body tightness relief', moves: [
      { name: 'Half-Kneeling Hip Flexor Stretch', secs: 90, cue: 'Squeeze the back glute, tuck the pelvis. 45 s per side.' },
      { name: 'Seated Hamstring Reach', secs: 60, cue: 'Long spine, hinge forward from the hips, not the back.' },
      { name: 'Figure-4 Glute Stretch', secs: 90, cue: 'Ankle over the opposite knee, pull the thigh in. 45 s per side.' },
      { name: 'Frog Stretch', secs: 60, cue: 'Knees wide, rock gently back toward the heels.' },
      { name: 'Supine Spinal Twist', secs: 60, cue: 'Knees to one side, shoulders flat. 30 s per side.' } ] },
    { title: '6 Min Calf & Ankle Release', subtitle: 'For runners and long standing days', moves: [
      { name: 'Wall Calf Stretch (straight knee)', secs: 60, cue: 'Back heel down, lean into the wall. 30 s per side.' },
      { name: 'Wall Calf Stretch (bent knee)', secs: 60, cue: 'Bend the back knee to target the soleus. 30 s per side.' },
      { name: 'Knee-to-Wall Ankle Rocks', secs: 60, cue: 'Drive the knee over the toes, heel stays down.' },
      { name: 'Toe Squat', secs: 45, cue: 'Kneel on bent toes, sit back gently.' },
      { name: 'Downward Dog Pedal', secs: 60, cue: 'Alternate pressing each heel toward the floor.' } ] },
  ],
  relief: [
    { title: '8 Min Neck, Shoulders & Upper Back', subtitle: 'Desk and phone posture reset', moves: [
      { name: 'Chin Tucks', secs: 45, cue: 'Glide the head straight back, make a double chin, hold 2 s.' },
      { name: 'Upper Trap Stretch', secs: 60, cue: 'Ear to shoulder, opposite hand reaches down. 30 s per side.' },
      { name: 'Doorway Chest Stretch', secs: 60, cue: 'Forearms on the frame, step through gently.' },
      { name: 'Wall Angels', secs: 60, cue: 'Back to the wall, slide the arms up and down slowly.' },
      { name: 'Thread the Needle', secs: 60, cue: 'On all fours, slide one arm under and rotate. 30 s per side.' },
      { name: 'Prone Y-T Hold', secs: 45, cue: 'Face down, lift the arms into a Y, then a T, thumbs up.' } ] },
    { title: '5 Min Shoulder Reset', subtitle: 'Gentle mobility for stiff shoulders', moves: [
      { name: 'Pendulum Swings', secs: 60, cue: 'Lean on a table, let the arm hang and draw small circles. 30 s per side.' },
      { name: 'Cross-Body Stretch', secs: 60, cue: 'Pull the arm across the chest, shoulder down. 30 s per side.' },
      { name: 'Sleeper Stretch', secs: 60, cue: 'Lie on your side, gently press the forearm down. 30 s per side.' },
      { name: 'Scapular Wall Slides', secs: 60, cue: 'Forearms on the wall, slide up while keeping shoulders down.' },
      { name: 'Deep Breathing', secs: 60, cue: 'In through the nose 4 s, out through the mouth 6 s.' } ] },
  ],
};

let recoveryTimer = null;

function recoveryMinutes(routine) {
  return Math.round(routine.moves.reduce((s, m) => s + m.secs, 0) / 60);
}

function selectRecoveryTab(tab, openIdx) {
  stopRecoveryTimer();
  const validTab = ['mobility','stretch','relief'].includes(tab) ? tab : 'mobility';
  document.getElementById('recovery-tab-mobility').classList.toggle('active', validTab === 'mobility');
  document.getElementById('recovery-tab-stretch').classList.toggle('active', validTab === 'stretch');
  document.getElementById('recovery-tab-relief').classList.toggle('active', validTab === 'relief');

  const container = document.getElementById('recovery-content');
  const list = RECOVERY_ROUTINES[validTab] || [];
  container.innerHTML = list.map((routine, idx) => `
    <details class="recovery-routine" ${idx === openIdx ? 'open' : ''}>
      <summary>
        <span class="recovery-icon">🧘</span>
        <span style="flex:1;min-width:0"><strong>${escapeHtml(routine.title)}</strong><br><span class="recovery-sub">${escapeHtml(routine.subtitle)} · ${routine.moves.length} moves · ~${recoveryMinutes(routine)} min</span></span>
      </summary>
      <ol class="recovery-moves">${routine.moves.map(m => `<li><strong>${escapeHtml(m.name)}</strong> <span class="recovery-sub">${m.secs}s</span><div class="recovery-sub">${escapeHtml(m.cue)}</div></li>`).join('')}</ol>
      <div class="recovery-player" id="recovery-player-${validTab}-${idx}"></div>
      <button class="btn-red" style="width:100%;margin-top:8px" onclick="startRecoveryTimer('${validTab}', ${idx})">▶ Start guided timer</button>
    </details>`).join('');
}

function startRecoveryTimer(tab, idx) {
  stopRecoveryTimer();
  const routine = (RECOVERY_ROUTINES[tab] || [])[idx];
  const el = document.getElementById(`recovery-player-${tab}-${idx}`);
  if(!routine || !el) return;
  let move = 0, left = routine.moves[0].secs;
  const draw = () => {
    const m = routine.moves[move];
    el.innerHTML = `<div class="recovery-now">Move ${move + 1}/${routine.moves.length}: <strong>${escapeHtml(m.name)}</strong></div>
      <div class="recovery-count">${left}s</div><div class="recovery-sub">${escapeHtml(m.cue)}</div>
      <div style="display:flex;gap:8px;margin-top:8px"><button class="btn-ghost" onclick="skipRecoveryMove()">⏭ Next</button><button class="btn-ghost" onclick="stopRecoveryTimer()">■ Stop</button></div>`;
  };
  const next = () => {
    move++;
    if(move >= routine.moves.length) { stopRecoveryTimer(); el.innerHTML = '<div class="recovery-now">✅ Routine complete — nice work.</div>'; return; }
    left = routine.moves[move].secs;
    if(navigator.vibrate) navigator.vibrate(150);
    draw();
  };
  recoveryTimer = { el, next, interval: setInterval(() => { left--; if(left <= 0) next(); else draw(); }, 1000) };
  draw();
}

function skipRecoveryMove() { if(recoveryTimer) recoveryTimer.next(); }

function stopRecoveryTimer() {
  if(!recoveryTimer) return;
  clearInterval(recoveryTimer.interval);
  if(recoveryTimer.el) recoveryTimer.el.innerHTML = '';
  recoveryTimer = null;
}

function openRecoveryRoutine(tab, idx) {
  const modal = document.getElementById('recovery-modal');
  if(!modal) return;
  modal.classList.add('open');
  selectRecoveryTab(tab, idx);
}

function showRecoveryModal() {
  const modal = document.getElementById('recovery-modal');
  if(!modal) return;
  modal.classList.add('open');
  selectRecoveryTab('mobility');
}

function closeRecoveryModal() {
  const modal = document.getElementById('recovery-modal');
  if(!modal) return;
  stopRecoveryTimer();
  modal.classList.remove('open');
}

function promptMoveExercise(code) {
  let modal = document.getElementById('move-modal');
  if (!modal) {
    modal = document.createElement('div');
    modal.id = 'move-modal';
    modal.style.cssText = 'position:fixed;top:0;left:0;width:100%;height:100%;background:rgba(0,0,0,0.82);z-index:9999;display:flex;flex-direction:column;align-items:center;justify-content:center;padding:20px;';
    modal.addEventListener('click', e => { if (e.target === modal) modal.style.display = 'none'; });
    document.body.appendChild(modal);
  }
  
  modal.innerHTML = `
    <div style="width:100%;max-width:350px;background:var(--card);border-radius:var(--radius);padding:24px;position:relative;box-shadow:0 25px 50px rgba(0,0,0,0.5);">
      <button onclick="document.getElementById('move-modal').style.display='none'" style="position:absolute;top:10px;right:10px;background:none;color:var(--muted);border:none;font-size:20px;cursor:pointer;padding:8px;">✕</button>
      <h3 style="margin-top:0;margin-bottom:16px;text-align:center;">Move Exercise</h3>
      <p style="font-size:13px;color:var(--muted);margin-bottom:20px;text-align:center;">Where do you want to move <strong>${escapeHtml(code)}</strong>?</p>
      
      <div style="display:grid;grid-template-columns:1fr;gap:10px;">
        <button class="btn-secondary" style="padding:12px;font-size:14px;background:var(--surface);color:var(--text);border:1px solid var(--border2);border-radius:8px;cursor:pointer;" data-move-target="A">Block A (Legs & Calves)</button>
        <button class="btn-secondary" style="padding:12px;font-size:14px;background:var(--surface);color:var(--text);border:1px solid var(--border2);border-radius:8px;cursor:pointer;" data-move-target="B">Block B (Back & Chest)</button>
        <button class="btn-secondary" style="padding:12px;font-size:14px;background:var(--surface);color:var(--text);border:1px solid var(--border2);border-radius:8px;cursor:pointer;" data-move-target="C">Block C (Full Body Circuit)</button>
        <button class="btn-secondary" style="padding:12px;font-size:14px;background:var(--surface);color:var(--orange);border:1px solid var(--orange);border-radius:8px;cursor:pointer;" data-move-target="🛠️">Custom Pool 🛠️</button>
      </div>
    </div>
  `;
  modal.querySelectorAll('[data-move-target]').forEach(btn => btn.addEventListener('click', () => executeMove(code, btn.dataset.moveTarget)));
  modal.style.display = 'flex';
}

function executeMove(code, target) {
  let overrides = safeLoad('fitdash_overrides', {});
  overrides[code] = target;
  save('fitdash_overrides', overrides);
  workoutOverrides = overrides;
  _cachedFullPlanDeps = '';
  document.getElementById('move-modal').style.display = 'none';
  renderTrainingBlocks(LEVEL_CONFIG[trainingLevel]);
}

/**
 * Maps each WORKOUT_PLAN exercise name → the matching EXERCISES dropdown label.
 * Without this, autoDetectPRs would store "Dumbbell Goblet Squat" while the manual
 * PR form stores "Goblet Squat (A1)", creating two separate PR records for the same lift.
 */
const PR_KEY_MAP = (() => {
  const map = {};
  [...WORKOUT_PLAN, ...GYM_WORKOUT_PLAN].forEach(block => {
    block.exercises.forEach(ex => {
      // Find the EXERCISES entry whose code suffix matches, e.g. "(A1)"
      const match = EXERCISES.find(e => e.endsWith(`(${ex.code})`));
      map[ex.name] = match || ex.name;  // fall back to full name if no match
    });
  });
  return map;
})();

// ── Level system ──────────────────────────────────────────────
const LEVEL_CONFIG = {
  beginner: {
    sessionsPerWeek:'2×', duration:'~40 min', setsLabel:'2 Sets per Block',
    sets:[
      { label:'Set 1 — Easy Warmup', badge:'s1', reps:'20–25', restSec:60,
        tip:'Very light load. Go easy — just learn the movement. No grinding. You should feel almost nothing.' },
      { label:'Set 2 — Working Set', badge:'s2', reps:'10–15', restSec:120,
        tip:'Add weight. Work hard but stay 2–5 reps from failure. Form always beats weight.' },
    ],
    legendHTML:`
      <div class="legend-item"><div class="legend-num s1">Set 1</div><div class="legend-desc">Easy Warmup<br>20–25 reps · light</div></div>
      <div class="legend-item"><div class="legend-num s2">Set 2</div><div class="legend-desc">Working Set<br>10–15 reps</div></div>`,
    gridHTML:(isCircuit)=>`
      <div class="set-item">
        <div class="set-num-label s1">${isCircuit?'Round 1':'Set 1'} · Warmup</div>
        <div class="set-reps">20–25</div>
        <div class="set-desc-s">reps · very light</div>
        <div class="set-desc-s" style="margin-top:4px;color:var(--blue)">Rest 1 min</div>
      </div>
      <div class="set-item">
        <div class="set-num-label s2">${isCircuit?'Round 2':'Set 2'} · Working</div>
        <div class="set-reps">10–15</div>
        <div class="set-desc-s">reps · controlled</div>
        <div class="set-desc-s" style="margin-top:4px;color:var(--yellow)">Rest 2 min</div>
      </div>`,
    note:(id)=>id==='A'
      ?'🌱 Butter Starter — 2 sets only. Learn the movement pattern. Form over everything.'
      :'🌱 Take your time. Build the habit. No failure sets — stay 2–5 reps shy of your limit.'
  },
  amateur: {
    sessionsPerWeek:'2–3×', duration:'~55–70 min', setsLabel:'3 Sets per Block',
    sets:[
      { label:'Set 1 — Warmup',      badge:'s1', reps:'20–25', restSec:90,
        tip:'Very light load — full range of motion focus. Could you do 50 reps? Good.' },
      { label:'Set 2 — Form & TUT',   badge:'s2', reps:'12–15', restSec:90,
        tip:'Tempo 3-1-1. 3s down, 1s hold at peak contraction, 1s up. Feel every rep.' },
      { label:'Set 3 — Max Effort',   badge:'s3', reps:'To failure + partials', restSec:180,
        tip:'Heaviest load you can handle. Go to full failure, then squeeze out partial reps.' },
    ],
    legendHTML:`
      <div class="legend-item"><div class="legend-num s1">Set 1</div><div class="legend-desc">Warmup<br>High reps · light</div></div>
      <div class="legend-item"><div class="legend-num s2">Set 2</div><div class="legend-desc">Form + TUT<br>Tempo 3-1-1</div></div>
      <div class="legend-item"><div class="legend-num s3">Set 3</div><div class="legend-desc">Max Effort<br>Failure + partials</div></div>`,
    gridHTML:(isCircuit)=>`
      <div class="set-item">
        <div class="set-num-label s1">${isCircuit?'Round 1':'Set 1'} · Warmup</div>
        <div class="set-reps">20–25</div>
        <div class="set-desc-s">reps · light load</div>
        <div class="set-desc-s" style="margin-top:4px;color:var(--blue)">Rest 1–2 min</div>
      </div>
      <div class="set-item">
        <div class="set-num-label s2">${isCircuit?'Round 2':'Set 2'} · Form</div>
        <div class="set-reps">12–15</div>
        <div class="set-desc-s">reps · tempo 3-1-1</div>
        <div class="set-desc-s" style="margin-top:4px;color:var(--yellow)">~55s TUT · 1–2 min</div>
      </div>
      <div class="set-item">
        <div class="set-num-label s3">${isCircuit?'Round 3':'Set 3'} · Max</div>
        <div class="set-reps">Failure</div>
        <div class="set-desc-s">+ partials · heaviest</div>
        <div class="set-desc-s" style="margin-top:4px;color:var(--red)">Rest 2–3 min</div>
      </div>`,
    note:(id)=>id==='A'
      ?'💡 Move smoothly through full range. Light enough that you could do 50 reps on Set 1 — that\'s the point.'
      :'💡 Squeeze the target muscle. 1-second hold at peak contraction on Set 2.'
  },
  master: {
    sessionsPerWeek:'3×', duration:'~70–90 min', setsLabel:'4 Sets per Block',
    sets:[
      { label:'Set 1 — Warmup',         badge:'s1', reps:'20–25', restSec:90,
        tip:'Light weight. 20–25 reps — could do 50. Warmup only. Full range of motion.' },
      { label:'Set 2 — Hard Warm Up',   badge:'s2', reps:'15–20', restSec:90,
        tip:'15–20 reps leaving 5–10 in the tank. Tempo 3-1-1. Feel every rep.' },
      { label:'Set 3 — Working Set',    badge:'s3', reps:'10–15', restSec:120,
        tip:'Add 20% more weight. 0–2 reps from failure. Squeeze at peak contraction.' },
      { label:'Set 4 — Advanced Set 🔥',badge:'s4', reps:'5–8 + Drop Set', restSec:180,
        tip:'Same weight as Set 3. Go to full failure, then drop 20–30% for partials. TRAIN HARDER THAN LAST TIME!' },
    ],
    legendHTML:`
      <div class="legend-item"><div class="legend-num s1">Set 1</div><div class="legend-desc">Warmup<br>20–25 reps</div></div>
      <div class="legend-item"><div class="legend-num s2">Set 2</div><div class="legend-desc">Hard Warm Up<br>15–20 reps</div></div>
      <div class="legend-item"><div class="legend-num s3">Set 3</div><div class="legend-desc">Working Set<br>10–15 reps</div></div>
      <div class="legend-item"><div class="legend-num s4">Set 4 🔥</div><div class="legend-desc">Advanced<br>5–8 + Drop Set</div></div>`,
    gridHTML:(isCircuit)=>`
      <div class="set-item">
        <div class="set-num-label s1">${isCircuit?'Round 1':'Set 1'} · Warmup</div>
        <div class="set-reps">20–25</div>
        <div class="set-desc-s">reps · very light</div>
        <div class="set-desc-s" style="margin-top:4px;color:var(--blue)">Rest 1–2 min</div>
      </div>
      <div class="set-item">
        <div class="set-num-label s2">${isCircuit?'Round 2':'Set 2'} · Hard WU</div>
        <div class="set-reps">15–20</div>
        <div class="set-desc-s">5–10 in tank</div>
        <div class="set-desc-s" style="margin-top:4px;color:var(--yellow)">Tempo 3-1-1 · 1–2 min</div>
      </div>
      <div class="set-item">
        <div class="set-num-label s3">${isCircuit?'Round 3':'Set 3'} · Working</div>
        <div class="set-reps">10–15</div>
        <div class="set-desc-s">0–2 from failure</div>
        <div class="set-desc-s" style="margin-top:4px;color:var(--red)">Rest 2–3 min</div>
      </div>
      <div class="set-item" style="border-color:var(--orange)">
        <div class="set-num-label s4">${isCircuit?'Round 4':'Set 4'} 🔥 Adv</div>
        <div class="set-reps" style="font-size:13px">5–8 + Drop</div>
        <div class="set-desc-s">failure + partials</div>
        <div class="set-desc-s" style="margin-top:4px;color:var(--orange)">Rest 2–3 min</div>
      </div>`,
    note:(id)=>'⚡ TRAIN HARDER THAN LAST TIME. Set 4: full failure → drop 20–30% → partial reps to absolute failure.'
  }
};

// Validate against the known level set — an unrecognised value (corruption, old
// version, manual localStorage edit) would make LEVEL_CONFIG[trainingLevel]
// undefined, causing getSetConfig() to throw TypeError and crash the workout engine.
const VALID_LEVELS = ['beginner', 'amateur', 'master'];
let trainingLevel = (() => {
  const v = safeLoad('fitdash_level', null);
  return VALID_LEVELS.includes(v) ? v : 'amateur';
})();
function getSetConfig() { return LEVEL_CONFIG[trainingLevel].sets; }

function isRoundBlock(block) {
  return !!(wo.order === 'round' && block && block.exercises && block.exercises.length > 1 && /superset|giant|circuit/i.test(block.type || ''));
}

// WO_FLAT / WO_TOTAL_STEPS are computed live so level switches mid-session still work
function computeWoFlat() {
  const cfg = getSetConfig();
  return getFullWorkoutPlan().flatMap(b => {
    if (!b.exercises || !b.exercises.length) return [];
    if (isRoundBlock(b)) {
      return cfg.flatMap((c, sIdx) =>
        b.exercises.map((ex, eIdx) => ({ b, eIdx, sIdx, c }))
      );
    }
    return b.exercises.flatMap((ex, eIdx) =>
      cfg.map((c, sIdx) => ({ b, eIdx, sIdx, c }))
    );
  });
}

let wo = {
  active:false, startTime:null,
  totalInterval:null, restInterval:null,
  restSecsLeft:0, totalSecs:0, restEndTime:0,
  blockIdx:0, exIdx:0, setIdx:0,
  order:'straight',
  log:{},          // "A-A1-0" → {weight, reps}
  setup:{},        // height, age, gender, activity
  finishedData:null,
};

const ACTIVE_WO_KEY = 'fitdash_active_wo';
const ACTIVE_WO_MAX_AGE_MS = 12 * 60 * 60 * 1000;

function saveActiveWorkoutSnapshot() {
  if (!wo.active) return;
  try {
    const snap = {
      startTime: wo.startTime,
      blockIdx: wo.blockIdx,
      exIdx: wo.exIdx,
      setIdx: wo.setIdx,
      order: wo.order || 'straight',
      log: wo.log || {},
      setup: wo.setup || {},
      sessionBest: wo.sessionBest || {},
      routineId: typeof activeRoutineId !== 'undefined' ? activeRoutineId : null,
      level: typeof trainingLevel !== 'undefined' ? trainingLevel : null,
      savedAt: Date.now(),
    };
    localStorage.setItem(ACTIVE_WO_KEY, JSON.stringify(snap));
  } catch (_) { /* ignore storage errors */ }
}

function clearActiveWorkoutSnapshot() {
  try { localStorage.removeItem(ACTIVE_WO_KEY); } catch (_) { /* ignore */ }
}

function checkPendingWorkoutRecovery() {
  if (wo.active) return;
  let raw = null;
  try { raw = localStorage.getItem(ACTIVE_WO_KEY); } catch (_) { return; }
  if (!raw) return;

  let snap = null;
  try { snap = JSON.parse(raw); } catch (_) { clearActiveWorkoutSnapshot(); return; }
  if (!snap || typeof snap !== 'object' || typeof snap.savedAt !== 'number' || !Number.isFinite(snap.savedAt) || (Date.now() - snap.savedAt) > ACTIVE_WO_MAX_AGE_MS) {
    clearActiveWorkoutSnapshot();
    return;
  }

  if (!confirm('Resume your unfinished workout?')) {
    clearActiveWorkoutSnapshot();
    return;
  }

  if (snap.routineId && typeof routines !== 'undefined' && routines.some(r => r.id === snap.routineId) && typeof activateRoutine === 'function' && activeRoutineId !== snap.routineId) {
    activateRoutine(snap.routineId);
  }
  if (snap.level && VALID_LEVELS.includes(snap.level) && typeof switchLevel === 'function' && trainingLevel !== snap.level) {
    switchLevel(snap.level);
  }

  if (wo.totalInterval) { clearInterval(wo.totalInterval); wo.totalInterval = null; }
  if (wo.restInterval)  { clearInterval(wo.restInterval);  wo.restInterval = null; }

  const plan = getFullWorkoutPlan();
  const cfg = getSetConfig();
  let blockIdx = Math.max(0, Math.min(plan.length - 1, Number.isInteger(snap.blockIdx) ? snap.blockIdx : 0));
  if (plan[blockIdx] && (!plan[blockIdx].exercises || !plan[blockIdx].exercises.length)) {
    const nextNonEmpty = plan.findIndex((b, idx) => idx >= blockIdx && b.exercises && b.exercises.length > 0);
    if (nextNonEmpty >= 0) blockIdx = nextNonEmpty;
  }
  const exLen = plan[blockIdx]?.exercises?.length || 0;
  const exIdx = exLen > 0 ? Math.max(0, Math.min(exLen - 1, Number.isInteger(snap.exIdx) ? snap.exIdx : 0)) : 0;
  const setIdx = cfg.length > 0 ? Math.max(0, Math.min(cfg.length - 1, Number.isInteger(snap.setIdx) ? snap.setIdx : 0)) : 0;
  const startTime = (typeof snap.startTime === 'number' && Number.isFinite(snap.startTime)) ? snap.startTime : Date.now();
  const elapsedSecs = Math.max(0, Math.floor((Date.now() - startTime) / 1000));

  wo = {
    ...wo,
    active: true,
    startTime,
    totalSecs: elapsedSecs,
    blockIdx,
    exIdx,
    setIdx,
    order: snap.order === 'round' ? 'round' : 'straight',
    log: (snap.log && typeof snap.log === 'object') ? snap.log : {},
    setup: (snap.setup && typeof snap.setup === 'object') ? snap.setup : {},
    sessionBest: (snap.sessionBest && typeof snap.sessionBest === 'object') ? snap.sessionBest : {},
    finishedData: null,
    totalInterval: null,
    restInterval: null,
    restSecsLeft: 0,
    restEndTime: 0,
  };

  document.getElementById('workout-overlay').style.display = 'block';
  const aiBubble = document.getElementById('ai-chat-bubble');
  if (aiBubble) aiBubble.style.display = 'none';
  document.getElementById('wo-exit-panel').classList.remove('open');
  document.getElementById('wo-end-btn').textContent  = 'End ✕';
  document.getElementById('wo-end-btn').style.color  = '';
  document.getElementById('wo-end-btn').style.borderColor = '';
  document.body.style.overflow = 'hidden';
  requestWorkoutWakeLock();

  const updateTotalTime = () => {
    wo.totalSecs = Math.max(0, Math.floor((Date.now() - wo.startTime) / 1000));
    const m = String(Math.floor(wo.totalSecs / 60)).padStart(2, '0');
    const s = String(wo.totalSecs % 60).padStart(2, '0');
    document.getElementById('wo-total-time').textContent = m + ':' + s;
  };
  updateTotalTime();
  wo.totalInterval = setInterval(updateTotalTime, 1000);

  saveActiveWorkoutSnapshot();
  renderWorkoutStep();
  if (typeof notifyAppContextChange === 'function') notifyAppContextChange();
}

// ── Pre-workout modal ─────────────────────────────────────
function openPreWorkout() {
  // restore saved profile
  const saved = safeLoad('fitdash_profile', {});
  if(saved.height)   document.getElementById('setup-height').value   = saved.height;
  if(saved.age)      document.getElementById('setup-age').value      = saved.age;
  if(saved.gender)   document.getElementById('setup-gender').value   = saved.gender;
  if(saved.activity) document.getElementById('setup-activity').value = saved.activity;
  const orderEl = document.getElementById('setup-order');
  if(orderEl) orderEl.value = saved.workoutOrder === 'round' ? 'round' : 'straight';

  // pre-fill weight: most recent weight log entry by date, then last saved profile weight
  const latestW = weights.length
    ? weights.reduce((best, w) => (!best || w.date > best.date) ? w : best, null)
    : null;
  const prefillW = latestW ? latestW.val : (saved.weight || '');
  document.getElementById('setup-weight').value = prefillW;

  // show/hide the estimation note based on whether weight is filled
  // listener attached once at init (bottom of file) — NOT here, to prevent stacking
  // duplicate listeners every time the modal opens
  updateWeightNote();

  document.getElementById('preworkout-modal').classList.add('open');
  document.body.style.overflow = 'hidden';
}

function updateWeightNote() {
  const w   = document.getElementById('setup-weight').value;
  const note = document.getElementById('setup-weight-note');
  note.style.display = (!w || parseFloat(w) <= 0) ? '' : 'none';
}
function closePreWorkout() {
  document.getElementById('preworkout-modal').classList.remove('open');
  document.body.style.overflow = '';
}
function beginWorkout() {
  // Guard: prevent double-start from rapid clicks or duplicate call paths
  if(wo.active) return;

  const height    = parseFloat(document.getElementById('setup-height').value);
  const age       = parseInt(document.getElementById('setup-age').value);
  const gender    = document.getElementById('setup-gender').value;
  const activity  = document.getElementById('setup-activity').value;
  const orderEl   = document.getElementById('setup-order');
  const order     = (orderEl && orderEl.value === 'round') ? 'round' : 'straight';
  const weightStr = document.getElementById('setup-weight').value.trim();
  let weightKg    = null;
  if(weightStr !== '') {
    const weightRaw = parseFloat(weightStr);
    if(isNaN(weightRaw) || weightRaw < 30 || weightRaw > 300) {
      alert('Please enter a valid weight (30–300 kg) or leave it blank.'); return;
    }
    weightKg = weightRaw;
  }

  if(!height || height < 100 || height > 250) {
    alert('Please enter a valid height (100–250 cm).'); return;
  }
  if(!age || age < 10 || age > 100) {
    alert('Please enter a valid age.'); return;
  }

  // if weight provided, write it back to today's weight log + dashboard stat
  if(weightKg) {
    const today = getLocalDateStr();   // was toDateString() — inconsistent with ISO format used everywhere else
    weights = weights.filter(w => w.date !== today);
    weights.push({ date: today, val: weightKg });
    save('fitdash_weights', weights);
    const swEl = document.getElementById('stat-weight');
    if(swEl) swEl.textContent = weightKg;
  }

  wo.setup = { height, age, gender, activity, weightKg };
  wo.order = order;
  // Merge, don't replace: the profile also holds gear, limitations and session preferences.
  userProfile = { ...(userProfile || {}), ...safeLoad('fitdash_profile', {}), height, age, gender, activity, workoutOrder: order, weight: weightKg || (userProfile && userProfile.weight) || null };
  save('fitdash_profile', userProfile);
  closePreWorkout();
  startWorkoutSession();
}

// ── Start session ─────────────────────────────────────────
function startWorkoutSession() {
  if(wo.totalInterval) { clearInterval(wo.totalInterval); wo.totalInterval = null; }
  if(wo.restInterval)  { clearInterval(wo.restInterval);  wo.restInterval = null; }
  clearSessionSwaps();
  wo = { ...wo, active:true, sessionBest:{}, startTime:Date.now(), totalSecs:0,
    blockIdx:0, exIdx:0, setIdx:0, order: wo.order === 'round' ? 'round' : 'straight',
    log:{}, finishedData:null,
    totalInterval:null, restInterval:null, restSecsLeft:0, restEndTime:0 };
  document.getElementById('wo-total-time').textContent = '00:00';
  document.getElementById('workout-overlay').style.display = 'block';
  const aiBubble = document.getElementById('ai-chat-bubble');
  if (aiBubble) aiBubble.style.display = 'none';
  document.getElementById('wo-exit-panel').classList.remove('open');
  document.getElementById('wo-end-btn').textContent  = 'End ✕';
  document.getElementById('wo-end-btn').style.color  = '';
  document.getElementById('wo-end-btn').style.borderColor = '';
  document.body.style.overflow = 'hidden';
  requestWorkoutWakeLock();

  // overall timer
  wo.totalInterval = setInterval(() => {
    wo.totalSecs = Math.max(0, Math.floor((Date.now() - wo.startTime) / 1000));
    const m = String(Math.floor(wo.totalSecs/60)).padStart(2,'0');
    const s = String(wo.totalSecs%60).padStart(2,'0');
    document.getElementById('wo-total-time').textContent = m+':'+s;
  }, 1000);

  saveActiveWorkoutSnapshot();
  renderWorkoutStep();
  if (typeof notifyAppContextChange === 'function') notifyAppContextChange();
}

// ── Render current step ───────────────────────────────────
function renderWorkoutStep() {
  try {
    const block   = getFullWorkoutPlan()[wo.blockIdx];
    
    // FAILSAFE: If block doesn't exist, workout is done
    if (!block) { finishWorkout(); return; }
    
    let ex = block.exercises[wo.exIdx];
    
    // FAILSAFE: If exercise is undefined (e.g., empty block), skip to next block
    if (!ex) {
      if (wo.blockIdx < getFullWorkoutPlan().length - 1) {
        wo.blockIdx++; wo.exIdx = 0; wo.setIdx = 0;
        saveActiveWorkoutSnapshot();
        renderWorkoutStep();
      } else {
        finishWorkout();
      }
      return;
    }
    
    const cfg     = getSetConfig();
    const set     = cfg[wo.setIdx];
    const woFlat  = computeWoFlat();

    // header progress (with optional chaining to prevent undefined crashes)
    const flatIdx = woFlat.findIndex(f =>
      f.b?.id === block.id && f.eIdx === wo.exIdx && f.sIdx === wo.setIdx);
    const pct = flatIdx>=0 ? Math.round((flatIdx/woFlat.length)*100) : 0;
    document.getElementById('wo-prog-fill').style.width = pct+'%';
    document.getElementById('wo-step-label').textContent =
      `Block ${block.id} · Ex ${wo.exIdx+1}/${block.exercises.length} · Set ${wo.setIdx+1}/${cfg.length}`;

    // block badge
    document.getElementById('wo-block-num').textContent = block.id;
    document.getElementById('wo-block-name').textContent = block.name;
    document.getElementById('wo-block-type').textContent = block.type;
    document.getElementById('wo-block-info').textContent = (block.info || '').split('.')[0];

    // exercise card
    document.getElementById('wo-ex-code').textContent   = ex.code;
    document.getElementById('wo-ex-name').textContent   = ex.name;
    document.getElementById('wo-ex-muscle').innerHTML = `${formTargetIcon()} ${escapeHtml(String(ex.muscle || '').replace(/^[^A-Za-z]+/, ''))}`;

    // tips pill — add/update below muscle line
    let tipsEl = document.getElementById('wo-tips-pill');
    if(!tipsEl) {
      tipsEl = document.createElement('div');
      tipsEl.id = 'wo-tips-pill';
      tipsEl.style.cssText =
        'margin-top:10px;background:var(--card2);border:1px solid var(--border);' +
        'border-radius:var(--radius-sm);padding:8px 12px;font-size:12px;color:var(--muted2);line-height:1.5';
      document.getElementById('wo-ex-code').closest('.wo-ex-body').appendChild(tipsEl);
    }
    tipsEl.innerHTML = `💡 <strong style="color:var(--text)">Cue:</strong> ${escapeHtml(ex.tips || '')}`;

    // set card
    const badge = document.getElementById('wo-set-badge');
    badge.textContent  = set.label;
    badge.className    = `wo-set-badge ${set.badge}`;
    document.getElementById('wo-set-tip').textContent  = set.tip;
    // Generated workouts carry their own per-exercise target (e.g. "30 s" holds for core work).
    const timed = /\d\s*s\b|sec/i.test(ex.reps || '');
    document.getElementById('wo-set-reps').textContent = ex.reps ? (timed ? `${ex.reps} hold` : ex.reps) : set.reps;
    const repsLabel = document.getElementById('wo-reps-label');
    if(repsLabel) repsLabel.textContent = timed ? 'Seconds Held' : 'Reps Done';

    // pre-fill this session's entry if revisiting, otherwise the progression suggestion
    const prevKey = logKey(block.id, ex.code, wo.setIdx);
    const prev = wo.log[prevKey];
    const suggestion = suggestNextSet(ex.name, wo.setIdx, ex.reps || set.reps);
    const fill = prev || suggestion;
    document.getElementById('wo-weight').value = fill ? fill.weight : '';
    document.getElementById('wo-reps').value   = fill ? fill.reps   : '';
    const suggestEl = document.getElementById('wo-suggest');
    if(suggestEl) {
      suggestEl.style.display = suggestion ? '' : 'none';
      suggestEl.innerHTML = suggestion
        ? `📈 Last (${escapeHtml(suggestion.lastDate)}): <strong>${formatSet(suggestion.last.weight, suggestion.last.reps)}</strong>` +
          (suggestion.lastE1RM ? ` · e1RM ${suggestion.lastE1RM} kg` : '') +
          `<br>${formTargetIcon()} Suggested: <strong style="color:var(--green)">${formatSet(suggestion.weight, suggestion.reps)}</strong> — ${escapeHtml(suggestion.reason)}`
        : '';
    }

    // show set card, hide rest
    const setCard = document.getElementById('wo-set-card');
    if (setCard) {
      setCard.style.display = '';
      if (!document.getElementById('wo-ai-btn') && typeof document.createElement === 'function') {
        const aiBtn = document.createElement('button');
        aiBtn.type = 'button';
        aiBtn.id = 'wo-ai-btn';
        aiBtn.className = 'module-ai-btn';
        aiBtn.textContent = '✨ Ask AI';
        if (typeof aiBtn.setAttribute === 'function') {
          aiBtn.setAttribute('onclick', 'openAIWithContext()');
          aiBtn.setAttribute('aria-label', 'Ask AI Coach about this exercise set');
        }
        const setHeader = typeof setCard.querySelector === 'function' ? setCard.querySelector('.wo-set-header') : null;
        if (setHeader && typeof setHeader.appendChild === 'function') {
          setHeader.appendChild(aiBtn);
        } else if (typeof setCard.appendChild === 'function') {
          setCard.appendChild(aiBtn);
        }
      }
    }
    document.getElementById('wo-rest-card').style.display = 'none';
    document.getElementById('wo-done-btn').disabled = false;
    document.getElementById('wo-done-btn').textContent = '✓  Set Done — Start Rest';

    // prev button
    document.getElementById('wo-prev-btn').disabled = flatIdx <= 0;

    // completed log preview
    renderLogPreview();
    if (typeof notifyAppContextChange === 'function') notifyAppContextChange();
  } catch(e) {
    if(typeof FITDASH_DEBUG !== 'undefined' && FITDASH_DEBUG) console.error('fitdash: renderWorkoutStep failed', e);
    alert('Could not display this workout step. Please close and restart the workout.');
    throw e; // rethrow so calling function knows it failed
  }
}

function logKey(bId, exCode, setIdx) { return `${bId}-${exCode}-${setIdx}`; }

// ── Complete a set ────────────────────────────────────────
function completeSet() {
  if (!wo.active) return;
  const rawWt = parseFloat(document.getElementById('wo-weight')?.value);
  const rawReps = parseInt(document.getElementById('wo-reps')?.value, 10);
  const wt   = (Number.isFinite(rawWt) && rawWt >= 0) ? rawWt : 0;
  const reps = (Number.isFinite(rawReps) && rawReps >= 0) ? rawReps : 0;
  const block = getFullWorkoutPlan()[wo.blockIdx];
  const ex    = block && Array.isArray(block.exercises) ? block.exercises[wo.exIdx] : null;
  const setCfg = getSetConfig()[wo.setIdx];
  if (!block || !ex || !setCfg) return;
  const timed = /\d\s*s\b|sec/i.test(ex.reps || '');
  const key   = logKey(block.id, ex.code, wo.setIdx);
  wo.log[key] = { weight:wt, reps, exName:ex.name, setLabel:setCfg.label, timed };

  const exKey = PR_KEY_MAP[ex.name] || ex.name;
  const best = Math.max(prs[exKey]?.weight || 0, wo.sessionBest?.[exKey] || 0);
  const isNewPR = wt > 0 && reps > 0 && wt > best;
  if (wt > 0 && reps > 0) wo.sessionBest = { ...(wo.sessionBest || {}), [exKey]: Math.max(best, wt) };

  saveActiveWorkoutSnapshot();

  const doneBtn = document.getElementById('wo-done-btn');
  if (doneBtn) {
    doneBtn.disabled = true;
    doneBtn.textContent = isNewPR ? '🏆 New PR' : '✓ Logged';
  }
  
  if (soundEnabled) playSound();
  woVibrate(isNewPR ? [120, 60, 120] : [40]);

  const baseRest = setCfg.restSec;
  const restCap = getActiveRoutine().restCap;
  beginRest(restCap ? Math.min(restCap, baseRest) : baseRest);
}

// ── Rest timer ────────────────────────────────────────────
function woVibrate(pattern) {
  if (!hapticsEnabled || !navigator.vibrate) return;
  try { navigator.vibrate(pattern); } catch(e) { /* ignore */ }
}

const WO_REST_RING_R = 88;
const WO_REST_RING_CIRC = 2 * Math.PI * WO_REST_RING_R;
const WO_REST_RING_TRANSITION = '.8s cubic-bezier(.22, 1, .36, 1)';
let _woRestRingTotal = 0;

function ensureWorkoutRestRing() {
  if (typeof document === 'undefined') return null;
  let wrap = document.getElementById('wo-rest-ring-wrap');
  if (wrap) return wrap;

  const timeEl = document.getElementById('wo-rest-time');
  if (!timeEl || !timeEl.parentNode || typeof timeEl.parentNode.insertBefore !== 'function') {
    return null;
  }

  wrap = document.createElement('div');
  wrap.id = 'wo-rest-ring-wrap';
  wrap.className = 'wo-rest-ring-wrap';
  const circ = WO_REST_RING_CIRC.toFixed(2);
  wrap.innerHTML =
    `<svg class="wo-rest-ring-svg" viewBox="0 0 220 220" width="220" height="220" aria-hidden="true">` +
      `<defs>` +
        `<linearGradient id="wo-rest-grad" x1="0%" y1="0%" x2="100%" y2="100%">` +
          `<stop offset="0%" stop-color="var(--accent)"/>` +
          `<stop offset="100%" stop-color="var(--accent2)"/>` +
        `</linearGradient>` +
        `<linearGradient id="wo-rest-urgent-grad" x1="0%" y1="0%" x2="100%" y2="100%">` +
          `<stop offset="0%" stop-color="var(--yellow)"/>` +
          `<stop offset="100%" stop-color="var(--red)"/>` +
        `</linearGradient>` +
        `<radialGradient id="wo-rest-core" cx="50%" cy="50%" r="50%">` +
          `<stop offset="0%" stop-color="var(--accent)" stop-opacity="0.14"/>` +
          `<stop offset="72%" stop-color="var(--accent2)" stop-opacity="0.04"/>` +
          `<stop offset="100%" stop-color="var(--accent2)" stop-opacity="0"/>` +
        `</radialGradient>` +
      `</defs>` +
      `<circle class="wo-rest-ring-core" cx="110" cy="110" r="82" fill="url(#wo-rest-core)"/>` +
      `<circle class="wo-rest-ring-ticks" cx="110" cy="110" r="102" fill="none" stroke="var(--border2)" stroke-width="2" stroke-dasharray="1.5 9.18" opacity="0.55" transform="rotate(-90 110 110)"/>` +
      `<circle class="wo-rest-ring-track" cx="110" cy="110" r="${WO_REST_RING_R}" fill="none" stroke="var(--border)" stroke-width="8" opacity="0.55"/>` +
      `<circle class="wo-rest-ring-glow" id="wo-rest-ring-glow" cx="110" cy="110" r="${WO_REST_RING_R}" fill="none" stroke="url(#wo-rest-grad)" stroke-width="14" stroke-linecap="round" stroke-dasharray="${circ}" stroke-dashoffset="0" opacity="0.22" transform="rotate(-90 110 110)"/>` +
      `<circle class="wo-rest-ring-arc" id="wo-rest-ring-arc" cx="110" cy="110" r="${WO_REST_RING_R}" fill="none" stroke="url(#wo-rest-grad)" stroke-width="7.5" stroke-linecap="round" stroke-dasharray="${circ}" stroke-dashoffset="0" transform="rotate(-90 110 110)"/>` +
      `<g id="wo-rest-ring-dot-wrap" style="transform-box:view-box;transform-origin:110px 110px;transform:rotate(360deg);">` +
        `<circle class="wo-rest-ring-dot" id="wo-rest-ring-dot" cx="110" cy="${110 - WO_REST_RING_R}" r="4.5" fill="var(--accent2)" stroke="var(--surface)" stroke-width="2"/>` +
      `</g>` +
    `</svg>` +
    `<div class="wo-rest-ring-center" id="wo-rest-ring-center"></div>`;

  timeEl.parentNode.insertBefore(wrap, timeEl);
  const center = wrap.querySelector('#wo-rest-ring-center');
  if (center) {
    center.appendChild(timeEl);
    const sub = document.createElement('div');
    sub.id = 'wo-rest-ring-sub';
    sub.className = 'wo-rest-ring-sub';
    sub.textContent = 'RECOVERY';
    center.appendChild(sub);
  }
  return wrap;
}

function renderWorkoutRestRing(secsLeft, opts) {
  const wrap = ensureWorkoutRestRing();
  if (!wrap) return;

  const immediate = Boolean(opts && opts.immediate);
  const reduceMotion = typeof window !== 'undefined'
    && typeof window.matchMedia === 'function'
    && Boolean(window.matchMedia('(prefers-reduced-motion: reduce)').matches);
  const disableAnim = immediate || reduceMotion;

  const secs = Math.max(0, Number(secsLeft) || 0);
  if (secs > _woRestRingTotal) _woRestRingTotal = secs;
  const total = Math.max(1, _woRestRingTotal || secs || 1);
  const ratio = Math.max(0, Math.min(1, secs / total));
  const offset = (WO_REST_RING_CIRC * (1 - ratio)).toFixed(2);
  const deg = (ratio * 360).toFixed(2);
  const urgent = secs <= 10;
  const strokeRef = urgent ? 'url(#wo-rest-urgent-grad)' : 'url(#wo-rest-grad)';

  if (wrap.classList && typeof wrap.classList.toggle === 'function') {
    wrap.classList.toggle('urgent', urgent);
  }

  const arc = document.getElementById('wo-rest-ring-arc');
  const glow = document.getElementById('wo-rest-ring-glow');
  const dotWrap = document.getElementById('wo-rest-ring-dot-wrap');
  const dot = document.getElementById('wo-rest-ring-dot');
  const sub = document.getElementById('wo-rest-ring-sub');

  if (arc) {
    if (arc.style) arc.style.transition = disableAnim ? 'none' : '';
    arc.setAttribute('stroke-dashoffset', offset);
    arc.setAttribute('stroke', strokeRef);
    arc.setAttribute('opacity', ratio > 0 ? '1' : '0');
  }
  if (glow) {
    if (glow.style) glow.style.transition = disableAnim ? 'none' : '';
    glow.setAttribute('stroke-dashoffset', offset);
    glow.setAttribute('stroke', strokeRef);
    glow.setAttribute('opacity', ratio > 0 ? '0.22' : '0');
  }
  if (dotWrap) {
    if (dotWrap.style) {
      if (typeof dotWrap.removeAttribute === 'function') dotWrap.removeAttribute('transform');
      dotWrap.style.transformBox = 'view-box';
      dotWrap.style.transformOrigin = '110px 110px';
      dotWrap.style.transition = disableAnim ? 'none' : `transform ${WO_REST_RING_TRANSITION}`;
      dotWrap.style.transform = `rotate(${deg}deg)`;
    } else {
      dotWrap.setAttribute('transform', `rotate(${deg} 110 110)`);
    }
  }
  if (dot) {
    dot.setAttribute('fill', urgent ? 'var(--yellow)' : 'var(--accent2)');
    dot.setAttribute('opacity', ratio > 0.01 ? '1' : '0');
  }
  if (sub) {
    sub.textContent = urgent ? 'GET READY' : 'RECOVERY';
  }
  if (immediate && typeof wrap.getBoundingClientRect === 'function') {
    wrap.getBoundingClientRect();
  }
}

function beginRest(secs) {
  const cleanSecs = Math.max(0, Number(secs) || 0);
  wo.restEndTime = Date.now() + cleanSecs * 1000;
  wo.restSecsLeft = cleanSecs;
  _woRestRingTotal = Math.max(1, cleanSecs);
  document.getElementById('wo-set-card').style.display  = 'none';
  document.getElementById('wo-rest-card').style.display = '';
  updateRestDisplay({ immediate: true });
  buildNextHint();
  if (typeof notifyAppContextChange === 'function') notifyAppContextChange();

  if(wo.restInterval) clearInterval(wo.restInterval);
  wo.restInterval = setInterval(() => {
    wo.restSecsLeft = Math.max(0, Math.ceil((wo.restEndTime - Date.now()) / 1000));
    if(wo.restSecsLeft <= 0) { 
      wo.restSecsLeft = 0;
      updateRestDisplay();
      if (soundEnabled) playSound();
      woVibrate([250, 100, 250, 100, 400]);
      skipRest(); 
      return; 
    }
    updateRestDisplay();
  }, 1000);
}

function updateRestDisplay(opts) {
  const secs = Math.max(0, Number(wo.restSecsLeft) || 0);
  const m = String(Math.floor(secs/60)).padStart(2,'0');
  const s = String(secs%60).padStart(2,'0');
  const el = document.getElementById('wo-rest-time');
  if (el) {
    el.textContent = m+':'+s;
    el.className = 'wo-rest-time' + (secs<=10 ? ' urgent' : '');
  }
  renderWorkoutRestRing(secs, opts);
}

function adjustRest(delta) {
  const now = Date.now();
  const currentEnd = wo.restEndTime || now;
  const target = currentEnd + delta * 1000;
  if (delta < 0) {
    wo.restEndTime = Math.min(currentEnd, Math.max(now + 1000, target));
  } else {
    wo.restEndTime = Math.max(now + 5000, target);
  }
  wo.restSecsLeft = Math.max(0, Math.ceil((wo.restEndTime - now) / 1000));
  updateRestDisplay();
}

function skipRest() {
  if(wo.restInterval) { clearInterval(wo.restInterval); wo.restInterval=null; }
  
  try {
    advanceStep();
  } catch(e) {
    if(FITDASH_DEBUG) console.error("Error in advanceStep:", e);
    alert("An error occurred while trying to skip the rest. Resetting the step.");
    // Fallback to forcefully re-render the current step to un-freeze the UI
    renderWorkoutStep(); 
  }
}

function buildNextHint() {
  const el = document.getElementById('wo-next-hint');
  const nextStep = peekNextStep();
  if(!nextStep) { el.textContent = '🏁 Last set! Finish strong.'; return; }
  if(nextStep.type==='set') {
    el.textContent = `Next → ${nextStep.label} of ${nextStep.exName}`;
  } else if(nextStep.type==='block') {
    el.textContent = `Next → Block ${nextStep.blockId}: ${nextStep.blockName}`;
  } else {
    el.textContent = '🏁 Final set — almost done!';
  }
}

function peekNextStep() {
  const plan       = getFullWorkoutPlan();
  const block      = plan[wo.blockIdx];
  const cfg        = getSetConfig();
  const firstLabel = cfg[0]?.label || 'Set 1';

  if (block && block.exercises && block.exercises.length > 0) {
    if (isRoundBlock(block)) {
      const nextEx = wo.exIdx + 1;
      if (nextEx < block.exercises.length) {
        return { type:'set', label:cfg[wo.setIdx]?.label || firstLabel,
                 exName:block.exercises[nextEx].name };
      }
      const nextSet = wo.setIdx + 1;
      if (nextSet < cfg.length) {
        return { type:'set', label:cfg[nextSet]?.label || firstLabel,
                 exName:block.exercises[0].name };
      }
    } else {
      const nextSet = wo.setIdx + 1;
      if (nextSet < cfg.length) {
        return { type:'set', label:cfg[nextSet]?.label || firstLabel,
                 exName:block.exercises[wo.exIdx].name };
      }
      const nextEx = wo.exIdx + 1;
      if (nextEx < block.exercises.length) {
        return { type:'set', label:firstLabel,
                 exName:block.exercises[nextEx].name };
      }
    }
  }

  for (let bIdx = wo.blockIdx + 1; bIdx < plan.length; bIdx++) {
    if (plan[bIdx].exercises && plan[bIdx].exercises.length > 0) {
      return { type:'block', blockId:plan[bIdx].id,
               blockName:plan[bIdx].name };
    }
  }
  return null;
}

// ── Advance to next step ──────────────────────────────────
function advanceStep() {
  const plan  = getFullWorkoutPlan();
  const block = plan[wo.blockIdx];
  const cfg   = getSetConfig();

  if (block && block.exercises && block.exercises.length > 0) {
    if (isRoundBlock(block)) {
      if (wo.exIdx < block.exercises.length - 1) {
        wo.exIdx++; saveActiveWorkoutSnapshot(); renderWorkoutStep(); return;
      }
      if (wo.setIdx < cfg.length - 1) {
        wo.setIdx++; wo.exIdx = 0; saveActiveWorkoutSnapshot(); renderWorkoutStep(); return;
      }
    } else {
      // try next set
      if (wo.setIdx < cfg.length - 1) {
        wo.setIdx++; saveActiveWorkoutSnapshot(); renderWorkoutStep(); return;
      }
      // try next exercise in block
      if (wo.exIdx < block.exercises.length - 1) {
        wo.exIdx++; wo.setIdx = 0; saveActiveWorkoutSnapshot(); renderWorkoutStep(); return;
      }
    }
  }

  // try next non-empty block
  for (let bIdx = wo.blockIdx + 1; bIdx < plan.length; bIdx++) {
    if (plan[bIdx].exercises && plan[bIdx].exercises.length > 0) {
      wo.blockIdx = bIdx; wo.exIdx = 0; wo.setIdx = 0;
      saveActiveWorkoutSnapshot();
      renderWorkoutStep();
      return;
    }
  }

  // all done
  finishWorkout();
}

function woPrev() {
  if(wo.restInterval) { clearInterval(wo.restInterval); wo.restInterval=null; }
  const plan    = getFullWorkoutPlan();
  const block   = plan[wo.blockIdx];
  const lastSet = Math.max(0, getSetConfig().length - 1);
  let moved     = false;

  if (block && isRoundBlock(block)) {
    if (wo.exIdx > 0) { wo.exIdx--; moved = true; }
    else if (wo.setIdx > 0) { wo.setIdx--; wo.exIdx = block.exercises.length - 1; moved = true; }
  } else {
    if (wo.setIdx > 0) { wo.setIdx--; moved = true; }
    else if (wo.exIdx > 0) { wo.exIdx--; wo.setIdx = lastSet; moved = true; }
  }

  if (!moved) {
    for (let bIdx = wo.blockIdx - 1; bIdx >= 0; bIdx--) {
      const prevBlock = plan[bIdx];
      if (prevBlock && prevBlock.exercises && prevBlock.exercises.length > 0) {
        wo.blockIdx = bIdx;
        wo.exIdx = prevBlock.exercises.length - 1;
        wo.setIdx = lastSet;
        moved = true;
        break;
      }
    }
  }

  if (moved) saveActiveWorkoutSnapshot();
  renderWorkoutStep();
}

function woSkipEx() {
  if(wo.restInterval) { clearInterval(wo.restInterval); wo.restInterval=null; }
  const plan  = getFullWorkoutPlan();
  const block = plan[wo.blockIdx];
  const cfg   = getSetConfig();

  if (block && isRoundBlock(block)) {
    if (wo.exIdx < block.exercises.length - 1) {
      wo.exIdx++;
      saveActiveWorkoutSnapshot();
      renderWorkoutStep();
      return;
    }
    if (wo.setIdx < cfg.length - 1) {
      wo.setIdx++; wo.exIdx = 0;
      saveActiveWorkoutSnapshot();
      renderWorkoutStep();
      return;
    }
  } else if (block && wo.exIdx < block.exercises.length - 1) {
    wo.exIdx++; wo.setIdx = 0;
    saveActiveWorkoutSnapshot();
    renderWorkoutStep();
    return;
  }

  for (let bIdx = wo.blockIdx + 1; bIdx < plan.length; bIdx++) {
    if (plan[bIdx].exercises && plan[bIdx].exercises.length > 0) {
      wo.blockIdx = bIdx; wo.exIdx = 0; wo.setIdx = 0;
      saveActiveWorkoutSnapshot();
      renderWorkoutStep();
      return;
    }
  }

  finishWorkout();
}

function renderLogPreview() {
  const el = document.getElementById('wo-log-preview');
  const keys = Object.keys(wo.log);
  if(!keys.length) { el.innerHTML=''; return; }
  el.innerHTML = `
    <div style="font-size:10px;font-weight:700;color:var(--muted);text-transform:uppercase;letter-spacing:1.5px;margin-bottom:10px">Logged Sets</div>
    <div style="background:var(--card);border:1px solid var(--border);border-radius:var(--radius);overflow:hidden">
      ${keys.map(k => {
        const d = wo.log[k];
        let vol = '—';
        if (d.weight > 0 && d.reps > 0) {
          vol = d.timed ? `${d.weight}kg × ${d.reps}s` : `${d.weight}kg × ${d.reps}`;
        } else if (!d.weight && d.reps > 0) {
          vol = d.timed ? `${d.reps}s` : `BW × ${d.reps}`;
        }
        return `<div style="display:flex;align-items:center;padding:10px 14px;border-bottom:1px solid var(--border);gap:10px">
          <span style="font-size:10px;color:var(--muted);font-family:monospace;width:60px">${escapeHtml(k)}</span>
          <span style="font-size:13px;font-weight:600;flex:1">${escapeHtml(d.exName || '')}</span>
          <span style="font-size:13px;font-weight:700;color:var(--green)">${vol}</span>
        </div>`;
      }).join('')}
    </div>`;
}

// ── Exit panel controls ───────────────────────────────────
function toggleExitPanel() {
  const panel = document.getElementById('wo-exit-panel');
  const btn   = document.getElementById('wo-end-btn');
  const open  = panel.classList.toggle('open');
  btn.textContent = open ? 'Cancel' : 'End ✕';
  btn.style.color = open ? 'var(--green)' : '';
  btn.style.borderColor = open ? 'var(--green)' : '';
}

function discardAndExit() {
  // Immediately stop everything, no summary, no data saved
  if(wo.totalInterval) { clearInterval(wo.totalInterval); wo.totalInterval=null; }
  if(wo.restInterval)  { clearInterval(wo.restInterval);  wo.restInterval=null; }
  document.getElementById('wo-exit-panel').classList.remove('open');
  document.getElementById('workout-overlay').style.display = 'none';
  if (typeof _syncAIBubbleVisibility === 'function') {
    _syncAIBubbleVisibility();
  } else if (typeof activePageId !== 'undefined' && ['dashboard', 'training', 'nutrition', 'progress', 'settings'].includes(activePageId)) {
    const aiBubble = document.getElementById('ai-chat-bubble');
    if (aiBubble) aiBubble.style.display = 'flex';
  }
  document.body.style.overflow = '';
  wo.active = false;
  clearActiveWorkoutSnapshot();
  releaseWorkoutWakeLock();
  endSessionSwaps();
  if (typeof notifyAppContextChange === 'function') notifyAppContextChange();
}

function saveAndExit() {
  document.getElementById('wo-exit-panel').classList.remove('open');
  finishWorkout();
}

// ── Finish & calorie calc ─────────────────────────────────

function finishWorkout() {
  if(wo.totalInterval) { clearInterval(wo.totalInterval); wo.totalInterval=null; }
  if(wo.restInterval)  { clearInterval(wo.restInterval);  wo.restInterval=null; }
  document.getElementById('workout-overlay').style.display = 'none';
  releaseWorkoutWakeLock();
  // NOTE: body.overflow stays 'hidden' here — the post-workout modal is about to open
  // and needs the background locked. It is released in closePostWorkout() instead.

  const durationSecs = wo.startTime
    ? Math.max(0, Math.floor((Date.now() - wo.startTime) / 1000))
    : (wo.totalSecs || 0);
  wo.totalSecs = durationSecs;
  const durationMins = durationSecs / 60;

  // collect stats
  const logEntries = Object.values(wo.log);
  const setsCount  = logEntries.length;
  let totalVolume  = 0;
  logEntries.forEach(e => { if (!e.timed) totalVolume += (e.weight||0) * (e.reps||0); });

  // calorie calculation
  const calData = calcWorkoutCalories(durationMins, setsCount);

  // format duration
  const mm = String(Math.floor(durationSecs/60)).padStart(2,'0');
  const ss = String(durationSecs%60).padStart(2,'0');

  // fill post-workout modal
  document.getElementById('pw-duration').textContent = mm+':'+ss;
  document.getElementById('pw-cals').textContent     = calData.total;
  document.getElementById('pw-sets').textContent     = setsCount;
  document.getElementById('pw-volume').textContent   = Math.round(totalVolume);
  document.getElementById('pw-breakdown').innerHTML  = calData.breakdown;
  document.getElementById('pw-notes').value          = '';

  const lastGuided = [...sessions].reverse().find(s => !s.quick && s.volumeKg > 0);
  const volDelta = lastGuided && totalVolume > 0 ? Math.round((totalVolume - lastGuided.volumeKg) / lastGuided.volumeKg * 100) : null;
  document.getElementById('pw-prs').innerHTML =
    renderSessionPRs(findSessionPRs({ exercises: wo.log })) +
    (volDelta !== null ? `<div style="font-size:12px;color:var(--muted);text-align:center;margin-bottom:12px">Volume vs last workout (${escapeHtml(lastGuided.date)}): <strong style="color:${volDelta >= 0 ? 'var(--green)' : 'var(--yellow)'}">${volDelta >= 0 ? '+' : ''}${volDelta}%</strong></div>` : '');

  wo.finishedData = { durationSecs, setsCount, totalVolume, calData, durationMins };
  document.getElementById('postworkout-modal').classList.add('open');
  if (typeof notifyAppContextChange === 'function') notifyAppContextChange();
}

// ── Calorie Algorithm ─────────────────────────────────────
function calcWorkoutCalories(durationMins, setsCompleted) {
  const setup = wo.setup || {};
  const profile = (typeof userProfile !== 'undefined' && userProfile && typeof userProfile === 'object') ? userProfile : {};
  const height = setup.height || profile.height || 170;
  const age = setup.age || profile.age || 25;
  const gender = setup.gender || profile.gender || 'male';
  const activity = setup.activity || profile.activity || 'moderate';
  const rawSetupWeight = Number(setup.weightKg);
  const setupWeight = (Number.isFinite(rawSetupWeight) && rawSetupWeight > 0) ? rawSetupWeight : 0;

  // ── Weight resolution (3-tier priority) ──────────────────
  // 1. Weight entered in pre-workout form this session
  // 2. Today's entry in the Progress weight log
  // 3. Estimate from height using healthy BMI reference
  let weightKg, weightSource;

  // Find the most recent weight log entry (any date, not just today).
  // The previous code used weights.find(w => w.date === getLocalDateStr()) which
  // ignored all historically logged weights and fell back to a BMI estimate the
  // moment the user skipped logging weight on workout day.
  const latestW = weights.length
    ? weights.reduce((best, w) => (!best || w.date > best.date) ? w : best, null)
    : null;

  if(setupWeight) {
    weightKg     = setupWeight;
    weightSource = `${weightKg} kg (entered today)`;
  } else if(latestW) {
    weightKg     = latestW.val;
    const isToday  = latestW.date === getLocalDateStr();
    const daysAgo  = Math.max(0, Math.round((parseLocalDate(getLocalDateStr()).getTime() - parseLocalDate(latestW.date).getTime()) / 86400000));
    const ageLabel = isToday ? 'today' : `${daysAgo}d ago`;
    weightSource   = `${weightKg} kg (from Progress log — logged ${ageLabel})`;
  } else {
    // Healthy BMI estimate: male → 22.5, female → 21.0
    const bmiRef = (gender === 'male') ? 22.5 : 21.0;
    weightKg     = Math.round(bmiRef * Math.pow(height / 100, 2) * 10) / 10;
    weightSource = `~${weightKg} kg (estimated from height — enter weight for accuracy)`;
  }

  // ── Mifflin–St Jeor BMR ───────────────────────────────────
  let bmr = (10 * weightKg) + (6.25 * height) - (5 * age);
  bmr += (gender === 'male') ? 5 : -161;

  // ── TDEE ─────────────────────────────────────────────────
  const actMap  = { sedentary:1.2, light:1.375, moderate:1.55, active:1.725, veryActive:1.9 };
  const actLabel= { sedentary:'Sedentary', light:'Light', moderate:'Moderate',
                    active:'Active', veryActive:'Very Active' };
  const tdee    = bmr * (actMap[activity] || 1.55);

  if (setsCompleted <= 0) {
    const breakdown = `
      <strong>Weight:</strong> ${escapeHtml(weightSource)}<br>
      <strong>Height / Age / Gender:</strong> ${escapeHtml(String(height))} cm · ${escapeHtml(String(age))} yrs · ${escapeHtml(gender)}<br>
      <strong>Activity level:</strong> ${escapeHtml(actLabel[activity]||activity)}<br>
      <strong>BMR:</strong> ${Math.round(bmr)} cal/day &nbsp;·&nbsp;
      <strong>TDEE:</strong> ${Math.round(tdee)} cal/day<br>
      <span style="color:var(--muted)">ℹ️ No sets completed — workout calorie burn is 0 cal.</span>`;
    return { total:0, net:0, bmr:Math.round(bmr), tdee:Math.round(tdee), breakdown };
  }

  // ── MET (scales 3.5–6.5 by completion %) ─────────────────
  const totalSteps = computeWoFlat().length;
  const completionPct = totalSteps > 0 ? Math.min(1, setsCompleted / totalSteps) : 0;
  let met = 3.5;
  if     (completionPct >= 0.8)  met = 6.5;
  else if(completionPct >= 0.5)  met = 5.5;
  else if(completionPct >= 0.25) met = 4.5;

  // ── Gross & net calories ──────────────────────────────────
  const grossCals   = met * weightKg * (durationMins / 60);
  const restingCals = (bmr / 1440) * durationMins;
  const netCals     = Math.max(0, grossCals - restingCals);

  // ── Volume load bonus (capped +15%) ──────────────────────
  const totalVol  = Object.values(wo.log)
                      .reduce((s,e) => s + (e.timed ? 0 : (e.weight||0) * (e.reps||0)), 0);
  const volBonus  = Math.min(0.15, (totalVol / 100000) * 0.5);
  const finalCals = Math.round(grossCals * (1 + volBonus));

  // ── Breakdown panel ──────────────────────────────────────
  const weightWarning = !setupWeight && !latestW
    ? `<br><span style="color:var(--yellow)">⚠️ Weight estimated from height — add your weight next time for a better reading.</span>`
    : '';

  // ── TDEE double-dipping note ──────────────────────────────
  // TDEE already includes workout calories via the activity multiplier.
  // "Net above rest" should only be added to a SEDENTARY baseline, not to an active TDEE.
  const tdeeNote = activity !== 'sedentary'
    ? `<br><span style="color:var(--muted);font-size:11px">ℹ️ Your TDEE already accounts for exercise (${escapeHtml(actLabel[activity]||activity)} multiplier). Add net calories only to a <em>sedentary</em> baseline (~${Math.round(bmr*1.2)} cal) — not to TDEE — or you'll double-count workout calories.</span>`
    : '';

  const breakdown = `
    <strong>Weight:</strong> ${escapeHtml(weightSource)}<br>
    <strong>Height / Age / Gender:</strong> ${escapeHtml(String(height))} cm · ${escapeHtml(String(age))} yrs · ${escapeHtml(gender)}<br>
    <strong>Activity level:</strong> ${escapeHtml(actLabel[activity]||activity)}<br>
    <strong>BMR:</strong> ${Math.round(bmr)} cal/day &nbsp;·&nbsp;
    <strong>TDEE:</strong> ${Math.round(tdee)} cal/day<br>
    <strong>MET:</strong> ${met} &nbsp;(${Math.round(completionPct*100)}% of workout done)<br>
    <strong>Gross burn:</strong> ${Math.round(grossCals)} cal &nbsp;·&nbsp;
    <strong>Net above rest:</strong> ${Math.round(netCals)} cal<br>
    <strong>Volume load:</strong> ${Math.round(totalVol)} kg &nbsp;·&nbsp;
    <strong>Volume bonus:</strong> +${Math.round(volBonus*100)}%
    ${tdeeNote}${weightWarning}`;

  return { total:finalCals, net:Math.round(netCals),
           bmr:Math.round(bmr), tdee:Math.round(tdee), breakdown };
}

// ── Save / discard ────────────────────────────────────────
function discardWorkout() {
  // A guided session represents 55-70 min of effort — require explicit confirmation
  // before discarding, consistent with deletePR / deleteWeight / clearHistory.
  if(!confirm('Discard this workout? Your sets, volume, and calorie data will not be saved.')) return;
  closePostWorkout();
}

function closePostWorkout() {
  document.getElementById('postworkout-modal').classList.remove('open');
  document.body.style.overflow = '';   // ← restore scroll now that ALL overlays are gone
  wo.active = false;
  wo.finishedData = null;
  clearActiveWorkoutSnapshot();
  if (typeof _syncAIBubbleVisibility === 'function') {
    _syncAIBubbleVisibility();
  } else if (typeof activePageId !== 'undefined' && ['dashboard', 'training', 'nutrition', 'progress', 'settings'].includes(activePageId)) {
    const aiPanel = document.getElementById('ai-chat-panel');
    if (!(aiPanel && aiPanel.classList.contains('open'))) {
      const aiBubble = document.getElementById('ai-chat-bubble');
      if (aiBubble) aiBubble.style.display = 'flex';
    }
  }
  endSessionSwaps();
  if (typeof notifyAppContextChange === 'function') notifyAppContextChange();
}

function endSessionSwaps() {
  if(!Object.keys(sessionSwaps).length) return;
  clearSessionSwaps();
  refreshRoutineViews();
}

// close log modal on backdrop click (was missing — pre/post workout had this but #modal did not)
document.getElementById('modal').addEventListener('click', e => {
  if(e.target===document.getElementById('modal')) closeModal();
});

// close pre-workout on backdrop click
document.getElementById('preworkout-modal').addEventListener('click', e => {
  if(e.target===document.getElementById('preworkout-modal')) closePreWorkout();
});

// close post-workout on backdrop click
document.getElementById('postworkout-modal').addEventListener('click', e => {
  if(e.target===document.getElementById('postworkout-modal')) discardWorkout();
});

document.getElementById('recovery-modal').addEventListener('click', e => {
  if(e.target===document.getElementById('recovery-modal')) closeRecoveryModal();
});

// ── Escape key closes the topmost open modal/overlay ────────────────
document.addEventListener('keydown', e => {
  if(e.key !== 'Escape') return;
  const swapModal = document.getElementById('swap-modal');
  if (swapModal && swapModal.style.display === 'flex') { closeSwapModal(); return; }
  const moveModal = document.getElementById('move-modal');
  if (moveModal && moveModal.style.display === 'flex') { moveModal.style.display = 'none'; return; }
  // Priority order: exit panel → workout overlay → post-workout → pre-workout → recovery modal → log modal
  const exitPanel = document.getElementById('wo-exit-panel');
  if(exitPanel && exitPanel.classList.contains('open')) { toggleExitPanel(); return; }
  const woOverlay = document.getElementById('workout-overlay');
  if(woOverlay && woOverlay.style.display === 'block') { toggleExitPanel(); return; }

  let didClose = false;
  const postModal = document.getElementById('postworkout-modal');
  if(postModal && postModal.classList.contains('open')) { discardWorkout(); didClose = true; }
  const preModal = document.getElementById('preworkout-modal');
  if(preModal && preModal.classList.contains('open')) { closePreWorkout(); didClose = true; }
  const recoveryModal = document.getElementById('recovery-modal');
  if(recoveryModal && recoveryModal.classList.contains('open')) { closeRecoveryModal(); didClose = true; }
  const logModal = document.getElementById('modal');
  if(logModal && logModal.classList.contains('open')) { closeModal(); didClose = true; }

  if (didClose) {
    if (typeof _syncAIBubbleVisibility === 'function') {
      _syncAIBubbleVisibility();
    } else if (typeof activePageId !== 'undefined' && ['dashboard', 'training', 'nutrition', 'progress', 'settings'].includes(activePageId)) {
      const aiPanel = document.getElementById('ai-chat-panel');
      if (!(woOverlay && woOverlay.style.display === 'block') && !(aiPanel && aiPanel.classList.contains('open'))) {
        const aiBubble = document.getElementById('ai-chat-bubble');
        if (aiBubble) aiBubble.style.display = 'flex';
      }
    }
  }
});

// ── Total calories burned across all sessions (Progress page) ──
function totalCalsBurned() {
  return sessions.reduce((sum, s) => sum + (s.caloriesBurned||0), 0);
}

// ── Auto-detect PRs from workout log entries ──────────────────
function autoDetectPRs() {
  Object.values(wo.log).forEach(entry => {
    if(!entry.weight || !entry.reps || !entry.exName) return;
    // Normalise to the same key used by the manual PR form (EXERCISES display names)
    const exKey = PR_KEY_MAP[entry.exName] || entry.exName;
    if(!prs[exKey] || entry.weight > prs[exKey].weight) {
      prs[exKey] = { weight: entry.weight, date: getLocalDateStr() };
    }
  });
  save('fitdash_prs', prs);
}

// ── Save / discard ────────────────────────────────────────
// saveWorkoutSummary auto-detects PRs then persists the session.
function saveWorkoutSummary() {
  const fd    = wo.finishedData;
  if(!fd) { closePostWorkout(); return; }
  wo.finishedData = null;
  autoDetectPRs();
  const notes = document.getElementById('pw-notes').value;
  let newId = Date.now();
  if(sessions.some(s => s.id === newId)) {
    newId = Math.max(...sessions.map(s => Number(s.id) || 0), newId) + 1;
  }
  const session = {
    date          : getLocalDateStr(),   // toISOString() was UTC — wrong day for UTC+6 morning sessions
    notes,
    durationSecs  : fd.durationSecs,
    caloriesBurned: fd.calData.total,
    setsCompleted : fd.setsCount,
    volumeKg      : Math.round(fd.totalVolume),
    exercises     : wo.log,
    id            : newId
  };
  sessions.push(session);
  save('fitdash_sessions', sessions);
  closePostWorkout();
  renderDashboard();
  renderTrainingHistory();
  if(document.getElementById('page-progress').classList.contains('active')) renderProgress();
}

// ── Weight chart resize handler ───────────────────────────────
// CSS forces canvas { width:100%!important }, so the element stretches to fill
// its container on any window resize or orientation change — but the canvas's
// internal resolution (canvas.width / canvas.height) is only set inside
// renderWeightChart(). Without a resize listener the bitmap stays stale and
// the chart looks blurry/stretched until the user navigates away and back.
let _chartResizeTimer = null;
window.addEventListener('resize', () => {
  clearTimeout(_chartResizeTimer);
  _chartResizeTimer = setTimeout(() => {
    if(typeof renderAllVisibleCharts === 'function') {
      renderAllVisibleCharts();
    } else if(document.getElementById('page-progress').classList.contains('active')) {
      renderWeightChart();
      renderCircChart();
      renderPRVolumeChart();
      renderBFChart();
    }
  }, 150);   // 150 ms debounce — fast enough to feel instant, avoids mid-drag thrashing
});

// ── One-time event listener init ────────────────────────────
// Attaching this inside openPreWorkout() would add a new copy every time the
// modal opens. Attached once here instead so updateWeightNote() is never called
// more than once per keystroke regardless of how many times the modal has opened.
document.getElementById('setup-weight').addEventListener('input', updateWeightNote);

// ── Level switcher ────────────────────────────────────────
function switchLevel(level) {
  const safeLevel = (typeof LEVEL_CONFIG === 'object' && LEVEL_CONFIG && LEVEL_CONFIG[level]) ? level : 'amateur';
  trainingLevel = safeLevel;
  save('fitdash_level', safeLevel); // use save() for consistent QuotaExceededError handling
  rememberRoutineLevel(safeLevel);
  renderRoutinePickers();

  // update button states
  ['beginner','amateur','master'].forEach(l => {
    const btn = document.getElementById('lvl-btn-' + l);
    if(btn) btn.classList.toggle('active', l === safeLevel);
  });

  const cfg = LEVEL_CONFIG[safeLevel];

  // update meta pills
  const ms = document.getElementById('tmeta-sessions');
  const md = document.getElementById('tmeta-duration');
  const mt = document.getElementById('tmeta-sets');
  if(ms) ms.textContent = `📅 ${cfg.sessionsPerWeek} per week`;
  if(md) md.textContent = `⏱ ${cfg.duration}`;
  if(mt) mt.textContent = `🔋 ${cfg.setsLabel}`;

  // update set legend
  const legend = document.getElementById('set-legend-static');
  if(legend) legend.innerHTML = cfg.legendHTML;

  // Render the blocks dynamically based on the plan
  renderTrainingBlocks(cfg);
}

function renderTrainingBlocks(cfg) {
  const container = document.getElementById('training-blocks-container');
  if(!container) return;
  
  const plan = getFullWorkoutPlan();
  let html = '';
  
  plan.forEach(block => {
    if(!block.exercises.length && block.id !== '🛠️') return; // every slot skipped (e.g. a 15-min Express routine)
    const isCircuit = block.id === 'C' || block.type === 'Circuit'; // Treat block C and 'Circuit' custom blocks as circuits
    let tagClass = 'tag-blue';
    if(block.id === 'B' || block.type === 'Giant Set') tagClass = 'tag-red';
    else if(block.id === 'C' || block.type === 'Circuit') tagClass = 'tag-green';
    if(block.id === '🛠️') tagClass = 'tag-orange';
    
    html += `
  <div class="block-card">
    <div class="block-header">
      <div class="block-num">${escapeHtml(block.id)}</div>
      <div class="block-title">
        <div class="block-name">${escapeHtml(block.name)}</div>
        <div class="block-sub">${escapeHtml(block.info)}</div>
      </div>
      <span class="block-type-badge tag ${tagClass}">${escapeHtml(block.type)}</span>
    </div>
    <div class="block-body">
      <div class="exercises-list">
        ${block.exercises.map(ex => `
          <div class="exercise-item" style="display:flex;justify-content:space-between;align-items:center;padding:8px 0;border-bottom:1px solid var(--border);">
            <div style="display:flex;align-items:center;gap:8px;flex:1;">
              <span class="ex-code" ${ex._isCustom ? 'style="background:var(--green)"' : ''}>${escapeHtml(ex.code)}</span>
              <div style="min-width:0">
                <span class="ex-name">${escapeHtml(ex.name)}</span>
                ${ex._swappedFrom ? `<div class="ex-swapped-note">${ex._autoAdapted ? '↻ adapted to your gear · ' : '⇄ '}instead of ${escapeHtml(ex._swappedFrom)}</div>` : ''}
                ${ex._missingGear ? `<div class="ex-swapped-note" style="color:var(--orange)">⚠ needs ${escapeHtml(ex._missingGear)} — tap ⇄ Swap</div>` : ''}
                ${renderNextSetHint(ex.name, cfg)}
              </div>
            </div>
            <div class="ex-actions">
              <button class="form-chip-btn" onclick="openFormGuideByCode(this.dataset.code)" data-code="${escapeHtml(ex.code)}" aria-label="Form and muscles for ${escapeHtml(ex.name)}">${formTargetIcon()} Form &amp; Muscles</button>
              <button class="btn-ghost" style="padding:4px 8px;font-size:12px;border:1px solid var(--border);color:${isFavoriteExercise(ex.name) ? 'var(--yellow)' : 'var(--muted)'}" onclick="toggleFavoriteExercise(this.dataset.ex)" data-ex="${escapeHtml(ex.name)}" title="Pin to dashboard Quick Log" aria-label="Pin ${escapeHtml(ex.name)} to Quick Log">${isFavoriteExercise(ex.name) ? '★' : '☆'}</button>
              ${ex._isCustom ? '' : `<button class="btn-ghost" style="padding:4px 8px;font-size:12px;color:var(--text);border:1px solid var(--border);" data-code="${escapeHtml(ex.code)}" onclick="openSwapModal(this.dataset.code)" title="Swap for an alternative (e.g. equipment unavailable)" aria-label="Swap ${escapeHtml(ex.name)}">🔁 Swap</button>`}
              <button class="btn-ghost" style="padding:4px 8px;font-size:12px;color:var(--text);border:1px solid var(--border);" data-code="${escapeHtml(ex.code)}" onclick="promptMoveExercise(this.dataset.code)">⇄ Move</button>
              ${ex._isCustom && block.id === '🛠️' ? `<button class="btn-ghost" style="padding:4px 8px;font-size:12px;color:var(--red);border:1px solid var(--border);" onclick="deleteCustomExercise(${Number(ex._id)})">✕</button>` : ''}
            </div>
          </div>
        `).join('')}
      </div>
      ${block.id === '🛠️' ? `<button class="btn-secondary" style="margin-top:12px;width:100%" onclick="openCustomExerciseForm()">+ Create Unique Exercise</button>` : ''}
      <div class="sets-grid" id="sets-grid-${escapeHtml(block.id)}">${cfg.gridHTML(isCircuit)}</div>
      <div class="rest-note" id="rest-note-${escapeHtml(block.id)}">${cfg.note(block.id)}</div>
    </div>
  </div>`;
  });
  
  container.innerHTML = html;
}

// ── Init routine, training category and level on page load ─
migrateLegacyTemplates();
activateRoutine(activeRoutineId);

// Populate training history on startup — without this, the Training tab
// shows an empty history list until the user navigates away and back,
// because showPage('training') is the only other caller of renderTrainingHistory().
renderTrainingHistory();

// ══ CUSTOM EXERCISES ════════════════════════════════════════
let _pendingCustomFormGuide = null;
let _pendingCustomFormGuideName = '';
let _cxAiGenSeq = 0;

function _normCustomExerciseName(name) {
  return String(name || '').trim().toLowerCase();
}

function _clearPendingCustomFormGuide(reasonMsg) {
  _pendingCustomFormGuide = null;
  _pendingCustomFormGuideName = '';
  for(const id of ['cx-motion-key', 'cx-muscle', 'cx-tips']) {
    const el = document.getElementById(id);
    if(el && el.dataset && el.dataset.aiFilled === '1') {
      el.value = '';
      el.dataset.aiFilled = '';
    }
  }
  if(reasonMsg !== undefined) {
    _setCustomAIStatus(reasonMsg, 'var(--muted2)');
  }
}

function _invalidateStaleCustomFormGuide(currentName, notify = false) {
  if(!_pendingCustomFormGuide || !_pendingCustomFormGuideName) return false;
  if(_normCustomExerciseName(currentName) === _pendingCustomFormGuideName) return false;
  _clearPendingCustomFormGuide(
    notify ? 'Exercise name changed — previous AI draft cleared. Tap AI Generate again or pick a rig.' : undefined
  );
  return true;
}

function _ensureCustomNameListener() {
  const nameEl = document.getElementById('cx-name');
  if(nameEl && typeof nameEl.addEventListener === 'function' && !(nameEl.dataset && nameEl.dataset.cxNameBound === '1')) {
    nameEl.addEventListener('input', () => {
      _cxAiGenSeq++;
      _invalidateStaleCustomFormGuide(nameEl.value, true);
    });
    if(nameEl.dataset) nameEl.dataset.cxNameBound = '1';
  }
  for(const id of ['cx-muscle', 'cx-tips']) {
    const el = document.getElementById(id);
    if(el && typeof el.addEventListener === 'function' && !(el.dataset && el.dataset.cxManualBound === '1')) {
      el.addEventListener('input', () => {
        if(el.dataset) el.dataset.aiFilled = '';
      });
      if(el.dataset) el.dataset.cxManualBound = '1';
    }
  }
}

function _ensureCustomMotionRigOptions() {
  const sel = document.getElementById('cx-motion-key');
  if(!sel || typeof MOTION_SPECS !== 'object' || !MOTION_SPECS) return;
  if(sel.dataset && sel.dataset.populated === '1') return;
  const curVal = sel.value || '';
  const optionCount = (sel.options && sel.options.length) || 0;
  if(optionCount <= 1) {
    sel.innerHTML = '<option value="">Auto-detect SVG motion rig</option>' +
      Object.keys(MOTION_SPECS)
        .map(k => `<option value="${escapeHtml(k)}">${escapeHtml(MOTION_SPECS[k].label || k)}</option>`)
        .join('');
    if(curVal) sel.value = curVal;
  }
  if(sel.dataset) sel.dataset.populated = '1';
}

function _setCustomAIStatus(msg, colorVar) {
  const el = document.getElementById('cx-ai-status');
  if(!el) return;
  el.textContent = msg == null ? '' : String(msg);
  if(el.style) el.style.color = colorVar || 'var(--muted)';
}

_ensureCustomNameListener();

function openCustomExerciseForm() {
  const form = document.getElementById('add-custom-ex-form');
  if(!form) return;
  _ensureCustomMotionRigOptions();
  _ensureCustomNameListener();
  form.style.display = 'block';
  if(form.previousElementSibling && (!form.previousElementSibling.tagName || form.previousElementSibling.tagName === 'BUTTON')) {
    form.previousElementSibling.style.display = 'none';
  }
  form.scrollIntoView({ behavior: 'smooth', block: 'center' });
  const nameEl = document.getElementById('cx-name');
  if(nameEl && typeof nameEl.focus === 'function') {
    try { nameEl.focus({ preventScroll: true }); } catch(_) {}
  }
}

function closeCustomExerciseForm() {
  _cxAiGenSeq++;
  _pendingCustomFormGuide = null;
  _pendingCustomFormGuideName = '';
  const motionEl = document.getElementById('cx-motion-key');
  if(motionEl) {
    motionEl.value = '';
    if(motionEl.dataset) motionEl.dataset.aiFilled = '';
  }
  const muscleEl = document.getElementById('cx-muscle');
  if(muscleEl && muscleEl.dataset) muscleEl.dataset.aiFilled = '';
  const tipsEl = document.getElementById('cx-tips');
  if(tipsEl && tipsEl.dataset) tipsEl.dataset.aiFilled = '';
  _setCustomAIStatus('');
  const form = document.getElementById('add-custom-ex-form');
  if(form) {
    form.style.display = 'none';
    if(form.previousElementSibling && (!form.previousElementSibling.tagName || form.previousElementSibling.tagName === 'BUTTON')) {
      form.previousElementSibling.style.display = 'block';
    }
  }
}

function onCustomMotionRigChange() {
  _ensureCustomMotionRigOptions();
  _ensureCustomNameListener();
  const sel = document.getElementById('cx-motion-key');
  if(sel && sel.dataset) sel.dataset.aiFilled = '';
  const nameEl = document.getElementById('cx-name');
  if(nameEl) _invalidateStaleCustomFormGuide(nameEl.value, false);

  const rig = sel ? String(sel.value || '').trim() : '';
  if(!rig) {
    if(_pendingCustomFormGuide) {
      const next = { ..._pendingCustomFormGuide };
      delete next.motionKey;
      _pendingCustomFormGuide = next;
      _setCustomAIStatus('SVG motion rig reset to Auto-detect.', 'var(--muted2)');
    } else {
      _setCustomAIStatus('SVG motion rig set to Auto-detect.', 'var(--muted2)');
    }
    return;
  }

  const validRig = typeof MOTION_SPECS === 'object' && MOTION_SPECS && Boolean(MOTION_SPECS[rig]);
  if(validRig) {
    if(_pendingCustomFormGuide) {
      _pendingCustomFormGuide = { ..._pendingCustomFormGuide, motionKey: rig };
    }
    const rigLabel = MOTION_SPECS[rig].label || rig;
    _setCustomAIStatus(`SVG motion rig set to ${rigLabel}.`, 'var(--muted2)');
  }
}

function _buildDraftCustomFormGuide(name, muscle, tips) {
  _invalidateStaleCustomFormGuide(name, false);
  const motionEl = document.getElementById('cx-motion-key');
  const selectedRig = motionEl ? String(motionEl.value || '').trim() : '';
  const validRig = selectedRig && typeof MOTION_SPECS === 'object' && MOTION_SPECS && Boolean(MOTION_SPECS[selectedRig])
    ? selectedRig
    : '';

  if(!_pendingCustomFormGuide && !validRig) return null;

  const base = _pendingCustomFormGuide
    ? {
        ..._pendingCustomFormGuide,
        ...(validRig ? { motionKey: validRig } : {}),
        source: _pendingCustomFormGuide.source === 'ai' ? 'ai' : 'custom',
      }
    : {
        motionKey: validRig,
        tips: tips || '',
        source: 'custom',
      };

  if(typeof sanitizeFormGuideData === 'function') {
    return sanitizeFormGuideData(base, name, muscle);
  }
  const copy = { ...base };
  delete copy.images;
  return copy;
}

async function handleGenerateCustomExerciseForm() {
  _ensureCustomMotionRigOptions();
  _ensureCustomNameListener();
  const nameEl = document.getElementById('cx-name');
  const muscleEl = document.getElementById('cx-muscle');
  const tipsEl = document.getElementById('cx-tips');
  const motionEl = document.getElementById('cx-motion-key');
  const btn = document.getElementById('cx-ai-generate-btn');

  const name = (nameEl?.value || '').trim();
  if(!name) {
    _setCustomAIStatus('Enter an exercise name first, then tap AI Generate.', 'var(--orange)');
    return null;
  }
  if(typeof generateAIFormGuide !== 'function') {
    _setCustomAIStatus('AI generator unavailable. Manual SVG rig selection and Preview SVG still work offline.', 'var(--orange)');
    return null;
  }

  _invalidateStaleCustomFormGuide(name, false);
  const reqSeq = ++_cxAiGenSeq;
  const reqNameNorm = _normCustomExerciseName(name);

  const origLabel = btn ? btn.textContent : '';
  if(btn) {
    btn.disabled = true;
    btn.textContent = '⏳ Generating...';
  }
  _setCustomAIStatus('Generating 22-muscle SVG map and 3-phase cues...', 'var(--muted)');

  try {
    const guide = await generateAIFormGuide(name, {
      muscle: (muscleEl?.value || '').trim(),
      tips: (tipsEl?.value || '').trim(),
    });
    if(reqSeq !== _cxAiGenSeq || _normCustomExerciseName(nameEl?.value || '') !== reqNameNorm) {
      return null;
    }
    _pendingCustomFormGuide = guide;
    _pendingCustomFormGuideName = reqNameNorm;

    const primaryLabel = _exlibPrimaryLabel(guide.primary);
    if(muscleEl && primaryLabel && (!muscleEl.value.trim() || (muscleEl.dataset && muscleEl.dataset.aiFilled === '1'))) {
      muscleEl.value = primaryLabel;
      if(muscleEl.dataset) muscleEl.dataset.aiFilled = '1';
    }
    const aiTip = guide.tips || guide.setup || '';
    if(tipsEl && aiTip && (!tipsEl.value.trim() || (tipsEl.dataset && tipsEl.dataset.aiFilled === '1'))) {
      tipsEl.value = aiTip;
      if(tipsEl.dataset) tipsEl.dataset.aiFilled = '1';
    }
    if(motionEl && guide.motionKey) {
      motionEl.value = guide.motionKey;
      if(motionEl.dataset) motionEl.dataset.aiFilled = '1';
    }

    const rigLabel = (typeof MOTION_SPECS === 'object' && MOTION_SPECS && MOTION_SPECS[guide.motionKey]?.label) || guide.motionKey;
    const stepCount = Array.isArray(guide.instructions) ? guide.instructions.length : 0;
    _setCustomAIStatus(
      `AI ready: ${rigLabel} · ${primaryLabel}${stepCount ? ` · ${stepCount} steps` : ''}. Tap Preview SVG or Save.`,
      'var(--green)'
    );
    return guide;
  } catch(err) {
    if(reqSeq !== _cxAiGenSeq || _normCustomExerciseName(nameEl?.value || '') !== reqNameNorm) {
      return null;
    }
    const msg = err && err.message ? String(err.message) : 'Could not generate AI form guide.';
    _setCustomAIStatus(`${msg} Manual SVG rig selection and Preview SVG still work offline.`, 'var(--orange)');
    return null;
  } finally {
    if(btn) {
      btn.disabled = false;
      btn.textContent = origLabel || '✨ AI Generate Form & SVG';
    }
  }
}

function previewCustomExerciseForm() {
  _ensureCustomMotionRigOptions();
  _ensureCustomNameListener();
  const name = (document.getElementById('cx-name')?.value || '').trim();
  if(!name) {
    _setCustomAIStatus('Enter an exercise name first to preview its SVG Form Guide.', 'var(--orange)');
    return false;
  }
  if(typeof openFormGuide !== 'function') {
    _setCustomAIStatus('Form Guide preview is unavailable right now.', 'var(--orange)');
    return false;
  }
  const muscle = (document.getElementById('cx-muscle')?.value || '').trim();
  const tips = (document.getElementById('cx-tips')?.value || '').trim();
  const draftGuide = _buildDraftCustomFormGuide(name, muscle, tips);
  openFormGuide({
    name,
    muscle,
    tips,
    ...(draftGuide ? { formGuide: draftGuide } : {}),
  });
  return true;
}

function _allocateCustomExerciseCode(block) {
  let targetBlock = block || 'A';
  if(targetBlock === 'NEW') {
    const existingBlocks = new Set(['A', 'B', 'C', ...customExercises.map(cx => cx.block)]);
    let nextChar = 'D';
    while(existingBlocks.has(nextChar)) nextChar = String.fromCharCode(nextChar.charCodeAt(0) + 1);
    targetBlock = nextChar;
  }
  const existingInBlock = customExercises.filter(cx => cx.block === targetBlock);
  const baseCount = (targetBlock === 'A' ? 2 : targetBlock === 'B' ? 3 : targetBlock === 'C' ? 6 : 0);
  const existingNumericSuffixes = existingInBlock
    .map(cx => {
      const m = String(cx.code || '').match(/(\d+)$/);
      return m ? parseInt(m[1], 10) : 0;
    })
    .filter(Number.isFinite);
  const exCode = targetBlock + (Math.max(baseCount, ...existingNumericSuffixes) + 1);
  return { targetBlock, exCode };
}

function saveCustomExercise() {
  const nameEl = document.getElementById('cx-name');
  const muscleEl = document.getElementById('cx-muscle');
  const tipsEl = document.getElementById('cx-tips');
  const name = nameEl.value.trim();
  const muscle = muscleEl.value.trim();
  const tips = tipsEl.value.trim();
  const block = document.getElementById('cx-block').value;
  
  if(!name || !muscle || !tips) { alert('Name, Muscle, and Tips are required.'); return; }
  
  const { targetBlock, exCode } = _allocateCustomExerciseCode(block);
  const formGuide = _buildDraftCustomFormGuide(name, muscle, tips);
  let newId = Date.now();
  if(customExercises.some(item => item.id === newId)) {
    newId = Math.max(...customExercises.map(item => Number(item.id) || 0), newId) + 1;
  }
  
  const cx = {
    id: newId,
    code: exCode,
    name,
    muscle,
    tips,
    block: targetBlock,
    ...(formGuide ? { formGuide } : {}),
  };
  customExercises.push(cx);
  save('fitdash_custom_ex', customExercises);
  _cachedFullPlanDeps = '';
  nameEl.value = '';
  muscleEl.value = '';
  tipsEl.value = '';
  closeCustomExerciseForm();
  renderCustomExercises();
  if (document.getElementById('training-blocks-container')) renderTrainingBlocks(LEVEL_CONFIG[trainingLevel]);
  return cx;
}

function deleteCustomExercise(id) {
  const exIndex = customExercises.findIndex(cx => cx.id === id);
  if (exIndex === -1) return;
  const deletedEx = customExercises.splice(exIndex, 1)[0];
  save('fitdash_custom_ex', customExercises);
  _cachedFullPlanDeps = '';
  renderCustomExercises();
  if (document.getElementById('training-blocks-container')) renderTrainingBlocks(LEVEL_CONFIG[trainingLevel]);
  showUndoToast('Deleted ' + deletedEx.name, () => {
    customExercises.splice(exIndex, 0, deletedEx);
    save('fitdash_custom_ex', customExercises);
    _cachedFullPlanDeps = '';
    renderCustomExercises();
    if (document.getElementById('training-blocks-container')) renderTrainingBlocks(LEVEL_CONFIG[trainingLevel]);
  });
}

function renderCustomExercises() {
  const el = document.getElementById('custom-exercises-list');
  if(!el) return;
  const query = (document.getElementById('custom-exercise-search')?.value || '').trim().toLowerCase();
  const visibleExercises = customExercises.filter(cx => !query || `${cx.name} ${cx.muscle} ${cx.block}`.toLowerCase().includes(query));
  if(!visibleExercises.length) {
    el.innerHTML = '<div style="font-size:13px;color:var(--muted);margin-bottom:12px">No custom exercises added yet.</div>';
    return;
  }
  el.innerHTML = visibleExercises.map(cx => `
    <div style="background:var(--card2);border-radius:6px;padding:12px;margin-bottom:8px;display:flex;justify-content:space-between;align-items:center">
      <div>
        <div style="display:flex;align-items:center;gap:8px">
          <span class="ex-code" style="background:var(--blue)">${escapeHtml(cx.code)}</span>
          <span style="font-size:14px;font-weight:700">${escapeHtml(cx.name)}</span>
          <span class="tag tag-blue" style="font-size:9px">Block ${escapeHtml(cx.block)}</span>
        </div>
        <div style="font-size:12px;color:var(--muted);margin-top:4px">${escapeHtml(cx.muscle)}</div>
      </div>
      <div style="display:flex;gap:6px;align-items:center"><button class="form-chip-btn" data-code="${escapeHtml(cx.code)}" onclick="openFormGuideByCode(this.dataset.code)">${formTargetIcon()} Form</button><button class="del-btn" onclick="deleteCustomExercise(${Number(cx.id)})">×</button></div>
    </div>
  `).join('');
}

// ══ EXERCISE LIBRARY MODAL ═══════════════════════════════════
let _exlibEscBound = false;
let _exlibSyncInFlight = null;
let _exlibAutoSyncing = false;
let _exlibManualSyncSeq = 0;

function _isExerciseLibraryModalOpen(modalEl) {
  const modal = modalEl || (typeof document !== 'undefined' && typeof document.getElementById === 'function'
    ? document.getElementById('exercise-library-modal')
    : null);
  if(!modal) return false;
  const hasOpenClass = Boolean(modal.classList && typeof modal.classList.contains === 'function' && modal.classList.contains('open'));
  const isFlex = Boolean(modal.style && modal.style.display === 'flex');
  return hasOpenClass || isFlex;
}

function syncExerciseDbDeduped({ force = false } = {}) {
  if(typeof syncOnlineExerciseDb !== 'function') {
    return Promise.resolve({ ok: false, error: 'Online exercise database sync is unavailable.' });
  }
  const useForce = Boolean(force);
  if(!useForce && _exlibSyncInFlight) {
    return _exlibSyncInFlight;
  }
  let p;
  try {
    p = Promise.resolve(syncOnlineExerciseDb({ force: useForce }));
  } catch(err) {
    const errMsg = err && err.message ? String(err.message) : String(err || 'Sync error');
    return Promise.resolve({ ok: false, error: errMsg });
  }
  const tracked = p.catch(err => {
    const errMsg = err && err.message ? String(err.message) : String(err || 'Sync error');
    return { ok: false, error: errMsg };
  }).finally(() => {
    if(_exlibSyncInFlight === tracked) {
      _exlibSyncInFlight = null;
      _exlibAutoSyncing = false;
    }
  });
  _exlibSyncInFlight = tracked;
  return tracked;
}

function refreshExerciseLibraryModal() {
  if(!_isExerciseLibraryModalOpen()) return false;
  _exlibRefreshHeader();
  renderExerciseLibraryList();
  return true;
}

function _maybeAutoSyncExerciseLibrary() {
  const isOnline = typeof navigator === 'undefined' || navigator.onLine !== false;
  if(!isOnline) return null;
  if(typeof getExerciseDbStatus !== 'function' || typeof syncOnlineExerciseDb !== 'function') return null;
  const st = getExerciseDbStatus();
  if(!st || st.onlineCount !== 0) return null;

  const seqAtStart = _exlibManualSyncSeq;
  _exlibAutoSyncing = true;
  _exlibRefreshHeader();

  return syncExerciseDbDeduped({ force: false }).then(res => {
    if(_exlibManualSyncSeq === seqAtStart) {
      _exlibAutoSyncing = false;
      if(_isExerciseLibraryModalOpen()) {
        _exlibRefreshHeader();
        renderExerciseLibraryList();
      }
    }
    return res;
  }).catch(() => {
    if(_exlibManualSyncSeq === seqAtStart) {
      _exlibAutoSyncing = false;
      if(_isExerciseLibraryModalOpen()) {
        _exlibRefreshHeader();
        renderExerciseLibraryList();
      }
    }
    return { ok: false, error: 'Sync failed' };
  });
}

function _exlibFormatBadge(val) {
  const s = String(val || '').trim().toLowerCase();
  if(!s) return '';
  if(s === 'ez-bar') return 'EZ-Bar';
  if(s === 'pullup_bar') return 'Pull-Up Bar';
  return s.replace(/[_-]+/g, ' ').replace(/\b\w/g, c => c.toUpperCase());
}

function _exlibPrimaryLabel(primary) {
  const names = (typeof MUSCLE_NAMES === 'object' && MUSCLE_NAMES) ? MUSCLE_NAMES : {};
  const list = Array.isArray(primary) ? primary : [];
  return list.map(m => names[m] || m).filter(Boolean).join(' · ') || 'Full Body';
}

function _exlibSetStatus(msg) {
  const el = document.getElementById('exlib-status-msg');
  if(el) el.textContent = msg == null ? '' : String(msg);
}

function _exlibRefreshHeader(statusMessage) {
  const st = typeof getExerciseDbStatus === 'function'
    ? getExerciseDbStatus()
    : { offlineCount: 0, onlineCount: 0, totalCount: 0, syncedAt: null };
  const metaEl = document.getElementById('exlib-count-meta');
  if(metaEl) {
    const baseMeta = `${st.offlineCount} offline · ${st.onlineCount} online (${st.totalCount} total)`;
    metaEl.textContent = _exlibAutoSyncing ? `${baseMeta} · Syncing online exercises...` : baseMeta;
  }
  const syncBtn = document.getElementById('exlib-sync-btn');
  if(syncBtn && !syncBtn.disabled) {
    const hasOnline = st.onlineCount > 0;
    syncBtn.textContent = hasOnline ? '🔄 Refresh Online DB' : '☁️ Sync 800+ Online';
    if(syncBtn.dataset) syncBtn.dataset.force = hasOnline ? '1' : '0';
  }
  if(statusMessage !== undefined) _exlibSetStatus(statusMessage);
}

function openExerciseLibraryModal() {
  let modal = document.getElementById('exercise-library-modal');
  if(!modal) {
    modal = document.createElement('div');
    modal.id = 'exercise-library-modal';
    modal.className = 'swap-modal exlib-modal';
    modal.addEventListener('click', e => { if(e.target === modal) closeExerciseLibraryModal(); });
    document.body.appendChild(modal);
  }

  if(!modal.dataset || modal.dataset.exlibInit !== '1') {
    const muscleMap = (typeof MUSCLE_NAMES === 'object' && MUSCLE_NAMES) ? MUSCLE_NAMES : {};
    const muscleOptions = Object.keys(muscleMap)
      .map(id => `<option value="${escapeHtml(id)}">${escapeHtml(muscleMap[id])}</option>`)
      .join('');
    const equipOptions = [
      ['bodyweight', 'Bodyweight'],
      ['dumbbell', 'Dumbbell'],
      ['barbell', 'Barbell'],
      ['machine', 'Machine'],
      ['cable', 'Cable'],
      ['kettlebell', 'Kettlebell'],
      ['bands', 'Bands'],
      ['ez-bar', 'EZ-Bar'],
      ['pullup_bar', 'Pull-Up Bar'],
      ['bench', 'Bench'],
      ['other', 'Other'],
    ].map(([val, label]) => `<option value="${escapeHtml(val)}">${escapeHtml(label)}</option>`).join('');

    modal.innerHTML = `
      <div class="swap-dialog exlib-dialog" role="dialog" aria-modal="true" aria-labelledby="exlib-title">
        <button type="button" class="swap-close" onclick="closeExerciseLibraryModal()" aria-label="Close">×</button>
        <div class="exlib-head">
          <div style="display:flex;align-items:center;justify-content:space-between;gap:8px;flex-wrap:wrap;padding-right:36px">
            <h3 id="exlib-title" style="margin:0">📚 Exercise Library</h3>
            <button type="button" class="module-ai-btn" onclick="openAIWithContext()" aria-label="Ask AI Coach about exercises">✨ Ask AI</button>
          </div>
          <div id="exlib-count-meta" class="exlib-count-meta"></div>
        </div>
        <div class="exlib-status-bar">
          <button type="button" class="btn-ghost" id="exlib-sync-btn" data-force="0" onclick="triggerExerciseDbSync(this.dataset.force === '1')">☁️ Sync 800+ Online</button>
          <div id="exlib-status-msg" class="exlib-status-msg" aria-live="polite"></div>
        </div>
        <div class="exlib-filters">
          <input type="search" class="settings-input" id="exlib-search" placeholder="Search exercises or muscles..." oninput="renderExerciseLibraryList()" aria-label="Search exercise library">
          <select class="settings-select" id="exlib-muscle" onchange="renderExerciseLibraryList()" aria-label="Filter by muscle">
            <option value="">All Muscles</option>
            ${muscleOptions}
          </select>
          <select class="settings-select" id="exlib-equipment" onchange="renderExerciseLibraryList()" aria-label="Filter by equipment">
            <option value="">All Equipment</option>
            ${equipOptions}
          </select>
          <select class="settings-select" id="exlib-block" aria-label="Target workout block">
            <option value="A">Block A (Superset)</option>
            <option value="B">Block B (Giant Set)</option>
            <option value="C">Block C (Circuit)</option>
            <option value="NEW">Create New Block (D, E...)</option>
          </select>
        </div>
        <div id="exlib-results" class="exlib-list"></div>
      </div>`;
    if(modal.dataset) modal.dataset.exlibInit = '1';
  }

  if(!_exlibEscBound) {
    _exlibEscBound = true;
    document.addEventListener('keydown', e => {
      if(e.key !== 'Escape') return;
      const fgModal = document.getElementById('form-guide-modal');
      if(fgModal && fgModal.style.display === 'flex') return;
      const libModal = document.getElementById('exercise-library-modal');
      if(libModal && libModal.style.display === 'flex') {
        e.stopImmediatePropagation();
        closeExerciseLibraryModal();
      }
    });
  }

  modal.style.display = 'flex';
  if(modal.classList && typeof modal.classList.add === 'function') modal.classList.add('open');
  _exlibRefreshHeader('');
  renderExerciseLibraryList();

  if(typeof hydrateExerciseDbFromIDB === 'function' && typeof getExerciseDbStatus === 'function' && !getExerciseDbStatus().hydrated) {
    Promise.resolve(hydrateExerciseDbFromIDB()).then(() => {
      if(_isExerciseLibraryModalOpen()) {
        _exlibRefreshHeader();
        renderExerciseLibraryList();
        _maybeAutoSyncExerciseLibrary();
      }
    }).catch(() => {
      if(_isExerciseLibraryModalOpen()) {
        _maybeAutoSyncExerciseLibrary();
      }
    });
  } else {
    _maybeAutoSyncExerciseLibrary();
  }

  const searchEl = document.getElementById('exlib-search');
  if(searchEl && typeof searchEl.focus === 'function') {
    try { searchEl.focus({ preventScroll: true }); } catch(_) {}
  }
  if (typeof notifyAppContextChange === 'function') notifyAppContextChange();
}

function closeExerciseLibraryModal() {
  const modal = document.getElementById('exercise-library-modal');
  if(modal) {
    modal.style.display = 'none';
    if(modal.classList && typeof modal.classList.remove === 'function') modal.classList.remove('open');
  }
  if (typeof notifyAppContextChange === 'function') notifyAppContextChange();
}

function renderExerciseLibraryList() {
  const listEl = document.getElementById('exlib-results');
  if(!listEl) return;
  if(typeof searchExerciseLibrary !== 'function') {
    listEl.innerHTML = '<div class="exlib-empty">Exercise Library is unavailable right now.</div>';
    return;
  }
  const query = (document.getElementById('exlib-search')?.value || '').trim();
  const muscle = document.getElementById('exlib-muscle')?.value || '';
  const equipment = document.getElementById('exlib-equipment')?.value || '';
  const items = searchExerciseLibrary({ query, muscle, equipment, limit: 60 });

  if(!items.length) {
    listEl.innerHTML = '<div class="exlib-empty">No exercises match those filters. Try clearing a filter or syncing the online database.</div>';
    return;
  }

  const existingNames = new Set((customExercises || []).map(cx => String(cx.name || '').trim().toLowerCase()));
  listEl.innerHTML = items.map(item => {
    const primaryLabel = _exlibPrimaryLabel(item.primary);
    const normName = String(item.name || '').trim().toLowerCase();
    const isAdded = existingNames.has(normName);
    const pills = [
      item.equipment ? _exlibFormatBadge(item.equipment) : '',
      item.level ? _exlibFormatBadge(item.level) : '',
      item.source === 'online' ? 'Online' : 'Offline',
    ].filter(Boolean).map(p => `<span class="exlib-pill">${escapeHtml(p)}</span>`).join('');
    const safeId = escapeHtml(item.id);
    const addBtn = isAdded
      ? `<button type="button" class="btn-ghost exlib-add-btn" data-lib-id="${safeId}" disabled>✓ Added</button>`
      : `<button type="button" class="btn-primary exlib-add-btn" data-lib-id="${safeId}" onclick="addLibraryExerciseToBlock(this.dataset.libId)">+ Add</button>`;
    return `
      <div class="exlib-item">
        <div class="exlib-item-main">
          <div class="exlib-item-title">${escapeHtml(item.name)}</div>
          <div class="exlib-item-meta">
            <span>${escapeHtml(primaryLabel)}</span>
            ${pills}
          </div>
        </div>
        <div class="exlib-item-actions">
          <button type="button" class="form-chip-btn" data-lib-id="${safeId}" onclick="previewLibraryExerciseForm(this.dataset.libId)">${formTargetIcon()} Form</button>
          ${addBtn}
        </div>
      </div>`;
  }).join('');
}

function previewLibraryExerciseForm(libId) {
  if(!libId || typeof getExerciseLibrary !== 'function' || typeof openFormGuide !== 'function') return;
  const item = getExerciseLibrary().find(x => x && x.id === libId);
  if(!item) return;
  const primaryLabel = _exlibPrimaryLabel(item.primary);
  openFormGuide({
    name: item.name,
    muscle: primaryLabel,
    tips: item.tips || '',
    formGuide: item,
  });
}

function addLibraryExerciseToBlock(libId, blockOverride) {
  if(!libId || typeof getExerciseLibrary !== 'function') return null;
  const item = getExerciseLibrary().find(x => x && x.id === libId);
  if(!item) {
    _exlibSetStatus('Could not find that exercise in the library.');
    return null;
  }

  const normName = String(item.name || '').trim().toLowerCase();
  if(customExercises.some(cx => String(cx.name || '').trim().toLowerCase() === normName)) {
    _exlibSetStatus(`"${item.name}" is already added to your custom exercises.`);
    return null;
  }

  const requestedBlock = blockOverride || document.getElementById('exlib-block')?.value || 'A';
  const { targetBlock, exCode } = _allocateCustomExerciseCode(requestedBlock);
  const primaryLabel = _exlibPrimaryLabel(item.primary);
  const sanitized = typeof sanitizeFormGuideData === 'function'
    ? sanitizeFormGuideData(item, item.name, primaryLabel)
    : {
        primary: Array.isArray(item.primary) ? item.primary.slice(0, 4) : ['abs'],
        secondary: Array.isArray(item.secondary) ? item.secondary.slice(0, 4) : [],
        pattern: item.pattern || 'general',
        motionKey: item.motionKey || 'squat',
        setup: item.setup || '',
        eccentric: item.eccentric || '',
        concentric: item.concentric || '',
        mistakes: Array.isArray(item.mistakes) ? item.mistakes.slice(0, 4) : [],
        instructions: Array.isArray(item.instructions) ? item.instructions.slice(0, 8) : [],
        equipment: item.equipment || null,
        force: item.force || null,
        mechanic: item.mechanic || null,
        level: item.level || null,
        tips: item.tips || '',
        source: item.source || 'offline',
      };

  let newId = Date.now();
  if(customExercises.some(cx => cx.id === newId)) {
    newId = Math.max(...customExercises.map(cx => Number(cx.id) || 0), newId) + 1;
  }

  const cx = {
    id: newId,
    code: exCode,
    name: item.name,
    muscle: primaryLabel,
    tips: item.tips || item.setup || '',
    block: targetBlock,
    formGuide: sanitized,
  };
  customExercises.push(cx);
  save('fitdash_custom_ex', customExercises);
  _cachedFullPlanDeps = '';
  renderCustomExercises();
  if(document.getElementById('training-blocks-container') && typeof renderTrainingBlocks === 'function' && typeof LEVEL_CONFIG !== 'undefined') {
    renderTrainingBlocks(LEVEL_CONFIG[trainingLevel]);
  }
  renderExerciseLibraryList();
  _exlibSetStatus(`Added ${item.name} to Block ${targetBlock} (${exCode}).`);
  return cx;
}

async function triggerExerciseDbSync(force = false) {
  if(typeof syncOnlineExerciseDb !== 'function') {
    _exlibSetStatus('Online exercise database sync is unavailable.');
    return { ok: false, error: 'Online exercise database sync is unavailable.' };
  }
  _exlibManualSyncSeq++;
  _exlibAutoSyncing = false;
  const syncBtn = document.getElementById('exlib-sync-btn');
  if(syncBtn) {
    syncBtn.disabled = true;
    syncBtn.textContent = '⏳ Syncing...';
  }
  _exlibSetStatus('Syncing online exercise database...');
  let res;
  try {
    res = await syncExerciseDbDeduped({ force: Boolean(force) });
    if(res && res.ok) {
      _exlibSetStatus(`Synced! ${res.totalCount} exercises available (${res.offlineCount} offline · ${res.onlineCount} online).`);
    } else {
      const errMsg = (res && res.error) ? String(res.error) : 'Could not reach exercise database';
      _exlibSetStatus(`Sync failed: ${errMsg}. Offline catalog remains available.`);
      res = res || { ok: false, error: errMsg };
    }
  } catch(err) {
    const errMsg = err && err.message ? String(err.message) : String(err || 'Sync error');
    _exlibSetStatus(`Sync failed: ${errMsg}. Offline catalog remains available.`);
    res = { ok: false, error: errMsg };
  } finally {
    if(syncBtn) syncBtn.disabled = false;
    _exlibRefreshHeader();
    renderExerciseLibraryList();
  }
  return res;
}

// ══ CARDIO ═══════════════════════════════════════════════════
function getWeekKey() {
  const d = new Date();
  d.setHours(0, 0, 0, 0);                        // normalise to midnight — without this,
                                                  // (d - jan1)/86400000 is fractional and
                                                  // Math.ceil rolls the week 24 hrs early
  const jan1 = new Date(d.getFullYear(), 0, 1);
  return d.getFullYear() + '-W' + Math.ceil(((d - jan1) / 86400000 + jan1.getDay() + 1) / 7);
}

function addCardio() {
  const result = readCardioForm();
  if(result.error) { alert(result.error); return; }
  const entry = result.entry;
  if(entry.type !== 'quick') {
    cardioLog.unshift(entry);
    cardioLog = cardioLog.slice(0, CARDIO_LOG_LIMIT);
    save('fitdash_cardio_log', cardioLog);
  }
  addCardioMinutes(entry.mins);
  ['cardio-add','cardio-speed','cardio-incline','cardio-level','cardio-run-time'].forEach(id => { const el = document.getElementById(id); if(el) el.value = ''; });
  if(entry.type !== 'run') { const d = document.getElementById('cardio-distance'); if(d) d.value = ''; }
  updateCardioPreview();
}

function addCardioMinutes(mins) {
  if(!(mins > 0)) return false;
  const wk = getWeekKey();
  if(lastCardioReset !== wk) { cardioMins=0; lastCardioReset=wk; }
  cardioMins += mins;
  save('fitdash_cardio', cardioMins);
  save('fitdash_cardio_week', lastCardioReset);
  renderCardio();
  return true;
}

function resetCardio() {
  cardioMins = 0;
  lastCardioReset = getWeekKey();          // sync week key so auto-reset logic stays consistent
  save('fitdash_cardio', 0);
  save('fitdash_cardio_week', lastCardioReset);
  renderCardio();
}

function renderCardio() {
  // ── Week-reset check (was only in addCardio before this fix) ──────────────
  // If the user opens the dashboard in a new week without logging cardio,
  // the UI must still clear last week's minutes automatically.
  const wk = getWeekKey();
  if (lastCardioReset !== wk) {
    cardioMins      = 0;
    lastCardioReset = wk;
    save('fitdash_cardio',      0);
    save('fitdash_cardio_week', lastCardioReset);
  }
  const target = userProfile.cardioFocus === 'cardio' ? 300 : 150;
  const pct = Math.min(100, Math.round(cardioMins / target * 100));
  document.getElementById('cardio-fill').style.width = pct + '%';
  document.getElementById('cardio-done-label').textContent = cardioMins + ' min done';
  const goalLabel = document.getElementById('cardio-goal-label');
  if(goalLabel) goalLabel.textContent = target + ' min goal';
  renderCardioRecent();
  if(typeof renderQuickLog === 'function') renderQuickLog();
}

function renderTrainingReminder() {
  const el = document.getElementById('training-reminder');
  if(!el) return;
  const day = new Date().getDay();
  const scheduled = (userProfile.schedule || [0,1,2,3,4,5,6]).includes(day);
  if(!scheduled) {
    el.innerHTML = '<div style="font-size:12px;color:var(--muted);text-align:center">Rest or active recovery day. Adjust your weekly schedule in Settings.</div>';
    return;
  }
  const hasReminders = typeof workoutTimeFor === 'function';
  const planned = hasReminders ? scheduledRoutineFor(day) : null;
  const reminder = hasReminders && reminderPrefs.enabled && reminderPrefs.workout.on
    ? `Reminder at ${escapeHtml(workoutTimeFor(day))}.`
    : 'Turn on workout reminders in Settings → Reminders.';
  el.innerHTML = `<div class="card" style="padding:12px 16px;border-color:var(--red)"><strong>Today is a training day${planned ? ` · ${escapeHtml(planned.name)}` : ''}.</strong> ${reminder} Warm up, train with control, and follow your selected routine.</div>`;
}

// ══ PR TRACKER ════════════════════════════════════════════════
function savePR() {
  const ex = document.getElementById('pr-exercise').value.trim();
  const wt = parseFloat(document.getElementById('pr-weight').value);
  if(!ex) {
    alert('Please enter an exercise name.');
    return;
  }
  if(isNaN(wt) || wt <= 0) {
    alert('Please enter a valid weight greater than 0 kg.');
    return;
  }
  // Require strictly higher weight — equal weight doesn't set a new personal record.
  // The previous condition (wt < prs[ex].weight) let equal weight through, updating
  // the PR date silently even though the user tied rather than beat their record.
  if(prs[ex] && wt <= prs[ex].weight) {
    alert(`Your current PR for "${ex}" is ${prs[ex].weight} kg — enter a higher weight to update it.`);
    return;
  }
  prs[ex] = { weight:wt, date:getLocalDateStr() };
  save('fitdash_prs', prs);
  document.getElementById('pr-exercise').value = '';
  document.getElementById('pr-weight').value   = '';
  renderProgress();
}

function deletePR(key) {
  if(!confirm(`Delete PR for "${key}"?`)) return;
  delete prs[key];
  save('fitdash_prs', prs);
  renderPRs();
}

function clearPRHistory() {
  if(!confirm('Clear all Personal Records? This cannot be undone.')) return;
  prs = {};
  save('fitdash_prs', prs);
  renderPRs();
}

function renderPRs() {
  const el = document.getElementById('pr-grid');
  const keys = Object.keys(prs);
  if(!keys.length) {
    el.innerHTML = '<div class="empty-state" style="grid-column:1/-1"><div class="empty-icon">🏆</div><p>No PRs logged yet.<br>Set your first personal record!</p></div>';
    return;
  }
  // Use btoa() to encode exercise names as data attributes — avoids inline onclick breakage
  // from special characters (apostrophes, backticks, quotes) in exercise names.
  el.innerHTML = keys.map(k => `
    <div class="pr-card" style="position:relative" data-pr-key="${btoa(unescape(encodeURIComponent(k)))}">
      <button class="pr-delete-btn del-btn del-btn-sm"
        title="Delete this PR"
        style="position:absolute;top:8px;right:8px">×</button>
      <div class="pr-exname" style="padding-right:22px">${escapeHtml(k)}</div>
      <div class="pr-value">${escapeHtml(prs[k].weight != null ? String(prs[k].weight) : '')} kg</div>
      <div class="pr-date">${escapeHtml(prs[k].date != null ? String(prs[k].date) : '')}</div>
    </div>`).join('');

  // Delegated handler assigned via .onclick (not addEventListener) so repeated
  // renderPRs() calls overwrite the previous handler instead of stacking a new
  // copy on top. addEventListener accumulates — after 10 renders, one click
  // would fire 10 confirm() dialogs in sequence.
  el.onclick = e => {
    if(e.target.classList.contains('pr-delete-btn')) {
      const card = e.target.closest('[data-pr-key]');
      if(!card) return;
      const key = decodeURIComponent(escape(atob(card.dataset.prKey)));
      deletePR(key);
    }
  };
}

/**
 * Return the number of sets in a session.
 * Guided sessions store setsCompleted directly.
 * Manual sessions store exercises → { set1, set2, set3 } objects, so we must
 * sum the filled-in set values — not just count the exercise keys.
 */
function countSets(s) {
  if(s.setsCompleted) return s.setsCompleted;
  // Manual sessions: exercises = { "Goblet Squat (A1)": { set1: "50x10", set2: "60x8" }, ... }
  // Guided sessions: exercises = { "A-A1-0": { weight, reps, exName, setLabel }, ... }
  const exValues = Object.values(s.exercises || {});
  if(!exValues.length) return 0;
  // If the first value is an object with 'weight' key, it's a guided log — each key = 1 set
  if(exValues[0] && typeof exValues[0] === 'object' && 'weight' in exValues[0]) {
    return exValues.length;
  }
  // Manual: sum the number of set entries per exercise
  return exValues.reduce((total, sets) => total + Object.keys(sets).length, 0);
}

// ══ SESSION LOG ════════════════════════════════════════════════
function openLogModal() {
  const today = getLocalDateStr();   // toISOString() was UTC — wrong calendar day for UTC+6 mornings
  document.getElementById('log-date').value = today;
  const el = document.getElementById('log-exercises');
  const numSets = getSetConfig().length;
  el.innerHTML = EXERCISES.map(ex => `
    <div style="margin-bottom:10px">
      <div style="font-size:12px;font-weight:600;color:var(--muted);margin-bottom:6px">${escapeHtml(ex)}</div>
      <div class="exercise-log-row" style="grid-template-columns:${`repeat(${numSets},1fr)`}">
        ${Array.from({length: numSets}, (_, i) => `<input placeholder="Set ${i+1} wt×reps" style="background:var(--card);border:1px solid var(--border);color:var(--text);border-radius:var(--radius-sm);padding:8px 10px;font-size:13px;outline:none" data-ex="${escapeHtml(ex)}" data-set="${i+1}">`).join('\n        ')}
      </div>
    </div>`).join('');
  document.getElementById('modal').classList.add('open');
  document.body.style.overflow = 'hidden';   // ← prevent background scroll
}

function closeModal() {
  document.getElementById('modal').classList.remove('open');
  document.body.style.overflow = '';          // ← restore scroll
}

/**
 * Extract the leading weight number from a manual set string.
 * Handles common user formats: "100x10", "80 × 12", "100", "80kg×10".
 * Returns null if no leading number is found.
 */
function parseWeightFromSetStr(str) {
  const m = String(str).match(/^(\d+(?:\.\d+)?)/);
  return m ? parseFloat(m[1]) : null;
}

/**
 * Auto-detect PRs from a manually logged session.
 * autoDetectPRs() only runs inside guided workout completion (saveWorkoutSummary).
 * Manual sessions were silently ignored — a PR logged manually was never recorded.
 * This function mirrors that logic for the free-text set strings in manual logs.
 */
function detectManualSessionPRs(exercises) {
  let changed = false;
  Object.entries(exercises).forEach(([exName, sets]) => {
    Object.values(sets).forEach(setStr => {
      const w = parseWeightFromSetStr(setStr);
      if(!w) return;
      if(!prs[exName] || w > prs[exName].weight) {
        prs[exName] = { weight: w, date: getLocalDateStr() };
        changed = true;
      }
    });
  });
  if(changed) save('fitdash_prs', prs);
}

function saveSession() {
  const date = (document.getElementById('log-date')?.value || '').trim() || getLocalDateStr();
  const notes = document.getElementById('log-notes').value;
  const exData = {};
  document.querySelectorAll('#log-exercises input').forEach(inp => {
    if(!inp.value.trim()) return;
    const ex = inp.dataset.ex;
    if(!exData[ex]) exData[ex] = {};
    exData[ex]['set'+inp.dataset.set] = inp.value.trim();
  });
  if(!Object.keys(exData).length && !notes.trim()) {
    alert('Please log at least one set or add a session note before saving.');
    return;
  }
  const session = { date, notes, exercises: exData, id: Date.now() };
  sessions.push(session);
  save('fitdash_sessions', sessions);
  detectManualSessionPRs(exData);
  document.getElementById('log-notes').value = '';
  closeModal();
  renderDashboard();
  renderTrainingHistory();
  if(document.getElementById('page-progress').classList.contains('active')) renderProgress();
}

function deleteSession(id) {
  if(!confirm('Delete this workout session?')) return;
  sessions = sessions.filter(s => s.id !== id);
  save('fitdash_sessions', sessions);
  renderDashboard();
  renderTrainingHistory();
  if(document.getElementById('page-progress').classList.contains('active')) renderProgress();
}

function renderTrainingHistory() {
  const el = document.getElementById('training-history');
  if(!el) return;
  const last5 = sessions.slice(-5).reverse();
  if(!last5.length) {
    el.innerHTML = '<div class="empty-state"><div class="empty-icon">📋</div><p>No sessions yet. Log your first workout!</p></div>';
    return;
  }
  el.innerHTML = last5.map(s => {
    const d        = parseLocalDate(s.date);
    const durLabel = s.durationSecs
      ? `⏱ ${String(Math.floor(s.durationSecs/60)).padStart(2,'0')}:${String(s.durationSecs%60).padStart(2,'0')}`
      : '';
    const calLabel = s.caloriesBurned ? `🔥 ${s.caloriesBurned} cal` : '';
    const volLabel = s.volumeKg       ? `📦 ${s.volumeKg} kg vol`    : `${countSets(s)} sets logged`;
    const chips    = [durLabel, calLabel, volLabel].filter(Boolean).join(' · ');
    return `<div class="history-item">
      <div class="history-date">
        <div class="history-day">${d.toLocaleDateString('en-US',{weekday:'short'})}</div>
        <div class="history-dd">${d.getDate()}</div>
      </div>
      <div class="history-body" style="flex:1">
        <div class="history-title">Full Body Session</div>
        <div class="history-detail" style="color:var(--muted2)">${chips}</div>
        ${s.notes?`<div class="history-detail" style="margin-top:3px;color:var(--muted)">${escapeHtml(s.notes.slice(0,70))}</div>`:''}
      </div>
      <button onclick="openShareCardForSession(${Number(s.id)})" title="Share workout card" aria-label="Share workout card" class="hist-share-btn">📤</button>
      <button onclick="deleteSession(${Number(s.id)})" title="Delete session" class="del-btn del-btn-md">×</button>
    </div>`;
  }).join('');
}







// ══ SCREEN WAKE LOCK ══════════════════════════════════════════
// Keeps the phone screen on during an active workout (Chrome/Android, Safari 16.4+).
let workoutWakeLock = null;
async function requestWorkoutWakeLock() {
  if(!('wakeLock' in navigator) || !wo.active || workoutWakeLock) return;
  try {
    const lock = await navigator.wakeLock.request('screen');
    if(!wo.active) { lock.release().catch(() => {}); return; }
    workoutWakeLock = lock;
    lock.addEventListener('release', () => { if(workoutWakeLock === lock) workoutWakeLock = null; });
  } catch(_) { workoutWakeLock = null; }  // denied (battery saver / not visible) — non-fatal
}
function releaseWorkoutWakeLock() {
  const lock = workoutWakeLock;
  workoutWakeLock = null;
  if(lock) lock.release().catch(() => {});
}
// The browser drops the lock when the tab is hidden; re-acquire it on return.
document.addEventListener('visibilitychange', () => {
  if(document.visibilityState === 'visible' && wo.active) {
    if(document.getElementById('workout-overlay').style.display === 'block') requestWorkoutWakeLock();
    if(wo.startTime) {
      wo.totalSecs = Math.max(0, Math.floor((Date.now() - wo.startTime) / 1000));
      const m = String(Math.floor(wo.totalSecs / 60)).padStart(2, '0');
      const s = String(wo.totalSecs % 60).padStart(2, '0');
      const timeEl = document.getElementById('wo-total-time');
      if(timeEl) timeEl.textContent = m + ':' + s;
    }
    if(wo.restInterval) {
      wo.restSecsLeft = Math.max(0, Math.ceil((wo.restEndTime - Date.now()) / 1000));
      if(wo.restSecsLeft <= 0) {
        skipRest();
      } else {
        updateRestDisplay({ immediate: true });
      }
    }
  }
});

// ══ STRUCTURED CARDIO ═════════════════════════════════════════
// fitdash_cardio stays the weekly minute total; fitdash_cardio_log adds per-session detail.
const CARDIO_LOG_LIMIT = 100;
const CARDIO_TYPES = {
  quick:     { icon:'⏱', label:'Cardio' },
  treadmill: { icon:'🚶', label:'Incline Treadmill' },
  cycle:     { icon:'🚴', label:'Stationary Cycle' },
  run:       { icon:'🏃', label:'Road Run' },
};
let cardioLog = safeLoad('fitdash_cardio_log', []);
if(!Array.isArray(cardioLog)) cardioLog = [];

// "28:30" → 1710 s, "1:02:30" → 3750 s, "28" → 28 min.
function parseDurationInput(text) {
  const t = String(text || '').trim();
  if(!t) return NaN;
  if(!t.includes(':')) { const m = Number(t); return Number.isFinite(m) && m > 0 ? Math.round(m * 60) : NaN; }
  const parts = t.split(':').map(Number);
  if(parts.length > 3 || parts.some(n => !Number.isFinite(n) || n < 0)) return NaN;
  if(parts.slice(1).some(n => n >= 60)) return NaN;
  return parts.reduce((acc, n) => acc * 60 + n, 0) || NaN;
}
function formatClock(totalSecs) {
  const secs = Math.round(totalSecs);
  const h = Math.floor(secs / 3600), m = Math.floor((secs % 3600) / 60), sec = secs % 60;
  const pad = n => String(n).padStart(2, '0');
  return h ? `${h}:${pad(m)}:${pad(sec)}` : `${m}:${pad(sec)}`;
}
function formatPace(secPerKm) {
  return Number.isFinite(secPerKm) && secPerKm > 0 ? `${formatClock(secPerKm)} /km` : '—';
}

function cardioFormType() {
  const el = document.getElementById('cardio-type');
  return el && CARDIO_TYPES[el.value] ? el.value : 'quick';
}
function onCardioTypeChange() {
  const type = cardioFormType();
  document.getElementById('cardio-log-form').dataset.type = type;
  if(type === 'run') onCardioRunPresetChange();
  updateCardioPreview();
}
function onCardioRunPresetChange() {
  const preset = document.getElementById('cardio-run-preset').value;
  const dist = document.getElementById('cardio-distance');
  if(preset !== 'custom') dist.value = preset;
  else if(['5','10'].includes(dist.value)) dist.value = '';
  updateCardioPreview();
}

function readCardioForm() {
  const type = cardioFormType();
  const num = id => { const el = document.getElementById(id); return el && el.value !== '' ? Number(el.value) : NaN; };
  const entry = { id: Date.now(), date: getLocalDateStr(), type };
  if(type === 'run') {
    const km = num('cardio-distance');
    const secs = parseDurationInput(document.getElementById('cardio-run-time').value);
    if(!(km > 0) || km > 200) return { error: 'Enter your run distance in km (e.g. 5).' };
    if(!(secs > 0)) return { error: 'Enter your run time as mm:ss (e.g. 28:30) or h:mm:ss.' };
    if(secs > 300 * 60) return { error: 'Please enter a realistic run time (up to 5 hours).' };
    Object.assign(entry, { distanceKm: Math.round(km * 100) / 100, durationSecs: secs, paceSecPerKm: Math.round(secs / km) });
    entry.mins = Math.max(1, Math.round(secs / 60));
    return { entry };
  }
  const mins = num('cardio-add');
  // Number() rejects "10abc" that parseInt would accept as 10
  if(!Number.isFinite(mins) || mins <= 0) return { error: 'Please enter a positive number of minutes.' };
  if(mins > 300) return { error: 'Please enter a realistic session duration (1–300 min).' };
  entry.mins = Math.round(mins); // integer minutes prevents floating-point drift
  if(type === 'treadmill') {
    const speed = num('cardio-speed'), incline = num('cardio-incline');
    if(Number.isFinite(speed)) { if(speed <= 0 || speed > 25) return { error: 'Treadmill speed should be between 0.5 and 25 km/h.' }; entry.speedKmh = speed; }
    if(Number.isFinite(incline)) { if(incline < 0 || incline > 40) return { error: 'Incline should be between 0 and 40%.' }; entry.inclinePct = incline; }
    if(entry.speedKmh) entry.distanceKm = Math.round(entry.speedKmh * entry.mins / 60 * 100) / 100;
  } else if(type === 'cycle') {
    const km = num('cardio-distance'), level = num('cardio-level');
    if(Number.isFinite(km)) { if(km <= 0 || km > 200) return { error: 'Cycle distance should be between 0.1 and 200 km.' }; entry.distanceKm = km; }
    if(Number.isFinite(level)) { if(level < 1 || level > 40) return { error: 'Resistance level should be between 1 and 40.' }; entry.level = Math.round(level); }
  }
  return { entry };
}

function updateCardioPreview() {
  const el = document.getElementById('cardio-preview');
  if(!el) return;
  const type = cardioFormType();
  let text = '';
  if(type === 'run') {
    const km = Number(document.getElementById('cardio-distance').value);
    const secs = parseDurationInput(document.getElementById('cardio-run-time').value);
    if(Number.isFinite(km) && km > 0 && Number.isFinite(secs) && secs > 0) text = `Pace: <strong>${formatPace(secs / km)}</strong> · ${km} km in ${formatClock(secs)}`;
  } else if(type === 'treadmill') {
    const speed = Number(document.getElementById('cardio-speed').value), mins = Number(document.getElementById('cardio-add').value);
    if(Number.isFinite(speed) && speed > 0 && Number.isFinite(mins) && mins > 0) text = `≈ ${(speed * mins / 60).toFixed(2)} km · pace ${formatPace(3600 / speed)}`;
  }
  el.innerHTML = text;
}

function cardioEntrySummary(e) {
  if(e.type === 'run') return `${e.distanceKm} km · ${formatClock(e.durationSecs)} · ${formatPace(e.paceSecPerKm)}`;
  const bits = [`${e.mins} min`];
  if(e.type === 'treadmill') { if(e.speedKmh) bits.push(`${e.speedKmh} km/h`); if(e.inclinePct !== undefined) bits.push(`${e.inclinePct}% incline`); }
  if(e.type === 'cycle') { if(e.distanceKm) bits.push(`${e.distanceKm} km`); if(e.level) bits.push(`level ${e.level}`); }
  return bits.join(' · ');
}

function renderCardioRecent() {
  const el = document.getElementById('cardio-recent');
  if(!el) return;
  const recent = cardioLog.slice(0, 4);
  if(!recent.length) { el.innerHTML = ''; return; }
  el.innerHTML = recent.map(e => {
    const t = CARDIO_TYPES[e.type] || CARDIO_TYPES.quick;
    return `<div class="cardio-recent-row"><span class="cardio-recent-ico">${t.icon}</span><span class="cardio-recent-main"><strong>${t.label}</strong><span>${escapeHtml(cardioEntrySummary(e))}</span></span><span class="cardio-recent-date">${escapeHtml(e.date || '')}</span><button class="del-btn del-btn-sm" title="Delete" aria-label="Delete cardio session" onclick="deleteCardioEntry(${Number(e.id)})">×</button></div>`;
  }).join('');
}

function deleteCardioEntry(id) {
  const e = cardioLog.find(x => x.id === id);
  if(!e || !confirm('Delete this cardio session?')) return;
  cardioLog = cardioLog.filter(x => x.id !== id);
  save('fitdash_cardio_log', cardioLog);
  // Only this week's sessions count towards the weekly total.
  const entryWeek = (() => { const d = parseLocalDate(e.date); const jan1 = new Date(d.getFullYear(),0,1); return d.getFullYear() + '-W' + Math.ceil(((d - jan1) / 86400000 + jan1.getDay() + 1) / 7); })();
  if(entryWeek === getWeekKey()) { cardioMins = Math.max(0, cardioMins - (e.mins || 0)); save('fitdash_cardio', cardioMins); }
  renderCardio();
}

// ══ SHAREABLE WORKOUT CARD (1080×1350 PNG) ═════════════════════
let shareCardBlob = null, shareCardUrl = null, shareCardName = 'reprix-workout.png';

function buildShareCardData(session, priorSessions) {
  const bests = getExerciseBests([session]);
  const top = Object.entries(bests)
    .map(([name, b]) => ({ name, weight: b.weight, volume: b.volume, sets: setsFromSession(session).filter(x => x.exName === name).length }))
    .sort((a, b) => b.volume - a.volume || b.sets - a.sets)
    .slice(0, 5);
  let volume = session.volumeKg;
  if(!(volume > 0)) volume = Math.round(setsFromSession(session).reduce((sum, x) => sum + x.weight * x.reps, 0));
  return {
    title: session.title || (session.quick ? 'Quick Workout' : 'Full Body Session'),
    date: session.date,
    durationSecs: session.durationSecs || 0,
    volumeKg: volume || 0,
    sets: countSets(session),
    calories: session.caloriesBurned || 0,
    prs: findSessionPRs(session, priorSessions),
    top,
  };
}

function shareCardEllipsize(ctx, text, maxW) {
  if(ctx.measureText(text).width <= maxW) return text;
  let t = text;
  while(t.length > 1 && ctx.measureText(t + '…').width > maxW) t = t.slice(0, -1);
  return t + '…';
}

function shareCardRoundRect(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

const SHARE_CARD_R_MAIN_PATH = 'M140 112 H278 A84 84 0 0 1 278 280 L378 400 H300 L216 284 H204 V400 H140 Z M204 166 H274 A30 30 0 0 1 274 226 H204 Z';
const SHARE_CARD_R_EDGE_PATH = 'M278 280 L378 400 H352 L256 280 Z';

function parseShareColorRgb(color, fallback) {
  const fb = fallback || { r: 99, g: 102, b: 241 };
  if (typeof color !== 'string') return fb;
  const trimmed = color.trim();
  if (/^#([0-9a-f]{3}|[0-9a-f]{6})$/i.test(trimmed)) {
    if (typeof hexToRgb === 'function') return hexToRgb(trimmed);
    if (trimmed.length === 7) {
      return {
        r: parseInt(trimmed.slice(1, 3), 16),
        g: parseInt(trimmed.slice(3, 5), 16),
        b: parseInt(trimmed.slice(5, 7), 16),
      };
    }
    return {
      r: parseInt(trimmed[1] + trimmed[1], 16),
      g: parseInt(trimmed[2] + trimmed[2], 16),
      b: parseInt(trimmed[3] + trimmed[3], 16),
    };
  }
  const m = trimmed.match(/^rgba?\(\s*(\d+)\s*,\s*(\d+)\s*,\s*(\d+)/i);
  if (m) return { r: Number(m[1]), g: Number(m[2]), b: Number(m[3]) };
  return fb;
}

function resolveShareCardTheme() {
  const styles = (typeof getComputedStyle === 'function' && typeof document !== 'undefined' && document.documentElement)
    ? getComputedStyle(document.documentElement)
    : null;
  const cssVar = (name, fallback) => {
    const val = styles && typeof styles.getPropertyValue === 'function'
      ? styles.getPropertyValue(name).trim()
      : '';
    return val || fallback;
  };

  const hasCustom = typeof customTheme !== 'undefined' && customTheme && typeof customTheme === 'object';
  let darkTokens = null;
  if (typeof buildThemeTokens === 'function') {
    const rawAccent = (hasCustom && customTheme.accent) || cssVar('--accent', '#6366f1');
    const rawAccent2 = (hasCustom && customTheme.accent2) || cssVar('--accent2', '#06b6d4');
    try {
      darkTokens = buildThemeTokens(rawAccent, 'dark', { secondaryHex: rawAccent2 });
    } catch (_) {
      darkTokens = null;
    }
  }

  const accent = (darkTokens && darkTokens.accent) || cssVar('--accent', '#6366f1');
  const accent2 = (darkTokens && darkTokens.accent2) || cssVar('--accent2', '#06b6d4');
  const accentFg = (darkTokens && darkTokens.accentFg) || cssVar('--accent-fg', '#ffffff');
  const rgb1 = parseShareColorRgb(accent, { r: 99, g: 102, b: 241 });
  const rgb2 = parseShareColorRgb(accent2, { r: 6, g: 182, b: 212 });

  return { accent, accent2, accentFg, rgb1, rgb2 };
}

function drawShareCardMonogram(ctx, x, y, size, theme) {
  const { accent, accent2, rgb1, rgb2 } = theme;
  const scale = size / 512;
  const edgeHighlight = `rgb(${Math.round((rgb2.r + 255) / 2)}, ${Math.round((rgb2.g + 255) / 2)}, ${Math.round((rgb2.b + 255) / 2)})`;

  ctx.save();
  ctx.translate(x, y);
  ctx.scale(scale, scale);

  // Badge container matching icons/logo.svg (512x512 rx=112)
  shareCardRoundRect(ctx, 0, 0, 512, 512, 112);
  ctx.fillStyle = '#0b0d13';
  ctx.fill();

  const rxGlow = ctx.createRadialGradient(389, 113, 0, 389, 113, 317);
  rxGlow.addColorStop(0, `rgba(${rgb1.r},${rgb1.g},${rgb1.b},0.34)`);
  rxGlow.addColorStop(1, 'rgba(11,13,19,0)');
  ctx.fillStyle = rxGlow;
  ctx.fill();

  const tileBorder = ctx.createLinearGradient(0, 0, 512, 512);
  tileBorder.addColorStop(0, `rgba(${rgb1.r},${rgb1.g},${rgb1.b},0.55)`);
  tileBorder.addColorStop(1, `rgba(${rgb2.r},${rgb2.g},${rgb2.b},0.35)`);
  ctx.strokeStyle = tileBorder;
  ctx.lineWidth = 11;
  ctx.stroke();

  // Exact geometric Reprix R monogram path with multi-tone accent -> accent2 gradient
  const rxVolt = ctx.createLinearGradient(128, 108, 384, 404);
  rxVolt.addColorStop(0, accent);
  rxVolt.addColorStop(1, accent2);

  const rxEdge = ctx.createLinearGradient(256, 280, 378, 400);
  rxEdge.addColorStop(0, accent2);
  rxEdge.addColorStop(1, edgeHighlight);

  if (typeof Path2D === 'function') {
    ctx.fillStyle = rxVolt;
    ctx.fill(new Path2D(SHARE_CARD_R_MAIN_PATH), 'evenodd');

    ctx.save();
    ctx.globalAlpha = 0.9;
    ctx.fillStyle = rxEdge;
    ctx.fill(new Path2D(SHARE_CARD_R_EDGE_PATH));
    ctx.restore();
  } else {
    ctx.beginPath();
    ctx.moveTo(140, 112);
    ctx.lineTo(278, 112);
    ctx.arc(278, 196, 84, -Math.PI / 2, Math.PI / 2, false);
    ctx.lineTo(378, 400);
    ctx.lineTo(300, 400);
    ctx.lineTo(216, 284);
    ctx.lineTo(204, 284);
    ctx.lineTo(204, 400);
    ctx.lineTo(140, 400);
    ctx.closePath();
    ctx.moveTo(204, 166);
    ctx.lineTo(274, 166);
    ctx.arc(274, 196, 30, -Math.PI / 2, Math.PI / 2, false);
    ctx.lineTo(204, 226);
    ctx.closePath();
    ctx.fillStyle = rxVolt;
    ctx.fill('evenodd');

    ctx.save();
    ctx.globalAlpha = 0.9;
    ctx.beginPath();
    ctx.moveTo(278, 280);
    ctx.lineTo(378, 400);
    ctx.lineTo(352, 400);
    ctx.lineTo(256, 280);
    ctx.closePath();
    ctx.fillStyle = rxEdge;
    ctx.fill();
    ctx.restore();
  }

  ctx.restore();
}

function drawShareCard(canvas, d) {
  const ctx = canvas.getContext('2d');
  if (!ctx) return;
  const W = canvas.width || 1080, H = canvas.height || 1350, P = 76;
  const CW = W - 2 * P;
  const font = (weight, size) => `${weight} ${size}px Inter, "Segoe UI", Roboto, system-ui, sans-serif`;
  const data = d && typeof d === 'object' ? d : {};
  const prsList = Array.isArray(data.prs) ? data.prs : [];
  const topList = Array.isArray(data.top) ? data.top.slice(0, 5) : [];
  const prNames = new Set(prsList.map(pr => pr.exName));
  const prCount = prNames.size;

  const theme = resolveShareCardTheme();
  const { accent, accent2, rgb1, rgb2 } = theme;
  const emerald = '#4ade80';

  // Background & atmospheric telemetry depth
  const bg = ctx.createLinearGradient(0, 0, W, H);
  bg.addColorStop(0, `rgb(${Math.round(7 + rgb1.r * 0.035)}, ${Math.round(8 + rgb1.g * 0.035)}, ${Math.round(14 + rgb1.b * 0.055)})`);
  bg.addColorStop(0.55, `rgb(${Math.round(12 + rgb1.r * 0.055)}, ${Math.round(14 + rgb1.g * 0.055)}, ${Math.round(24 + rgb1.b * 0.085)})`);
  bg.addColorStop(1, `rgb(${Math.round(9 + rgb2.r * 0.11)}, ${Math.round(12 + rgb2.g * 0.10)}, ${Math.round(20 + rgb2.b * 0.14)})`);
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, W, H);

  // Dual subtle radial ambient glows (primary top-right + secondary bottom-left)
  const glow1 = ctx.createRadialGradient(W - 110, 120, 0, W - 110, 120, 580);
  glow1.addColorStop(0, `rgba(${rgb1.r},${rgb1.g},${rgb1.b},0.30)`);
  glow1.addColorStop(0.45, `rgba(${rgb1.r},${rgb1.g},${rgb1.b},0.10)`);
  glow1.addColorStop(1, `rgba(${rgb1.r},${rgb1.g},${rgb1.b},0)`);
  ctx.fillStyle = glow1;
  ctx.fillRect(0, 0, W, H);

  const glow2 = ctx.createRadialGradient(140, H - 170, 0, 140, H - 170, 500);
  glow2.addColorStop(0, `rgba(${rgb2.r},${rgb2.g},${rgb2.b},0.18)`);
  glow2.addColorStop(0.5, `rgba(${rgb2.r},${rgb2.g},${rgb2.b},0.05)`);
  glow2.addColorStop(1, `rgba(${rgb2.r},${rgb2.g},${rgb2.b},0)`);
  ctx.fillStyle = glow2;
  ctx.fillRect(0, 0, W, H);

  // Subtle architectural telemetry grid lines
  ctx.save();
  ctx.strokeStyle = 'rgba(255,255,255,0.028)';
  ctx.lineWidth = 1;
  const gridStep = 72;
  ctx.beginPath();
  for (let gx = gridStep; gx < W; gx += gridStep) {
    ctx.moveTo(gx, 0);
    ctx.lineTo(gx, H);
  }
  for (let gy = gridStep; gy < H; gy += gridStep) {
    ctx.moveTo(0, gy);
    ctx.lineTo(W, gy);
  }
  ctx.stroke();
  ctx.restore();

  // Outer precision hairline card frame
  shareCardRoundRect(ctx, 28, 28, W - 56, H - 56, 38);
  const frameGrad = ctx.createLinearGradient(28, 28, W - 28, H - 28);
  frameGrad.addColorStop(0, `rgba(${rgb1.r},${rgb1.g},${rgb1.b},0.36)`);
  frameGrad.addColorStop(0.5, 'rgba(255,255,255,0.08)');
  frameGrad.addColorStop(1, `rgba(${rgb2.r},${rgb2.g},${rgb2.b},0.30)`);
  ctx.strokeStyle = frameGrad;
  ctx.lineWidth = 1.5;
  ctx.stroke();

  // Brand header
  ctx.textBaseline = 'alphabetic';
  ctx.textAlign = 'left';
  drawShareCardMonogram(ctx, P, 74, 74, theme);

  ctx.font = font(800, 38);
  const repW = ctx.measureText('REP').width;
  const wordGrad = ctx.createLinearGradient(P + 94, 92, P + 94 + repW, 126);
  wordGrad.addColorStop(0, accent);
  wordGrad.addColorStop(1, accent2);
  ctx.fillStyle = wordGrad;
  ctx.fillText('REP', P + 94, 124);
  ctx.fillStyle = '#ffffff';
  ctx.fillText('RIX', P + 94 + repW, 124);

  // Top-right telemetry status badge
  const statusText = prCount > 0
    ? `${prCount} NEW PR${prCount > 1 ? 'S' : ''}`
    : 'SESSION LOG';
  ctx.font = font(800, 20);
  const statusTW = ctx.measureText(statusText).width;
  const statusW = statusTW + 54;
  const statusH = 44;
  const statusX = W - P - statusW;
  const statusY = 89;
  shareCardRoundRect(ctx, statusX, statusY, statusW, statusH, 22);
  ctx.fillStyle = prCount > 0 ? 'rgba(74,222,128,0.14)' : `rgba(${rgb1.r},${rgb1.g},${rgb1.b},0.16)`;
  ctx.fill();
  ctx.strokeStyle = prCount > 0 ? 'rgba(74,222,128,0.52)' : `rgba(${rgb1.r},${rgb1.g},${rgb1.b},0.42)`;
  ctx.lineWidth = 1.5;
  ctx.stroke();
  ctx.fillStyle = prCount > 0 ? emerald : accent2;
  ctx.beginPath();
  ctx.arc(statusX + 20, statusY + statusH / 2, 4.5, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = prCount > 0 ? emerald : '#e2e8f0';
  ctx.fillText(statusText, statusX + 34, statusY + 29);

  // Date eyebrow + Hero title
  const dateLabel = (data.date && typeof parseLocalDate === 'function')
    ? parseLocalDate(data.date).toLocaleDateString('en-US', { weekday: 'long', month: 'long', day: 'numeric', year: 'numeric' })
    : '';
  ctx.fillStyle = '#94a3b8';
  ctx.font = font(600, 29);
  ctx.fillText(dateLabel.toUpperCase(), P, 222);

  const titleRaw = data.title || 'Workout Session';
  let titleSize = 78;
  do {
    ctx.font = font(900, titleSize);
    titleSize -= 2;
  } while (titleSize > 52 && ctx.measureText(titleRaw).width > CW);
  ctx.fillStyle = '#ffffff';
  ctx.fillText(shareCardEllipsize(ctx, titleRaw, CW), P, 310);

  // Multi-tone gradient accent bar
  shareCardRoundRect(ctx, P, 344, 148, 7, 3.5);
  const barGrad = ctx.createLinearGradient(P, 344, P + 148, 344);
  barGrad.addColorStop(0, accent);
  barGrad.addColorStop(1, accent2);
  ctx.fillStyle = barGrad;
  ctx.fill();

  // Telemetry stat tiles
  const stats = [
    {
      label: 'DURATION',
      value: data.durationSecs ? formatClock(data.durationSecs) : '—',
      sub: 'ACTIVE TIME',
      pip: accent,
      highlight: false,
    },
    {
      label: 'VOLUME',
      value: data.volumeKg ? `${Math.round(data.volumeKg).toLocaleString('en-US')} kg` : '—',
      sub: 'TOTAL LOAD',
      pip: accent2,
      highlight: false,
    },
    {
      label: 'PRs HIT',
      value: String(prCount),
      sub: prCount > 0 ? 'PERSONAL BEST' : 'CONSISTENCY',
      pip: prCount > 0 ? emerald : 'rgba(255,255,255,0.28)',
      highlight: prCount > 0,
    },
  ];
  const gap = 22;
  const tileW = (CW - 2 * gap) / 3;
  const tileY = 396;
  const tileH = 212;

  stats.forEach((st, i) => {
    const x = P + i * (tileW + gap);
    shareCardRoundRect(ctx, x, tileY, tileW, tileH, 26);

    const tileFill = ctx.createLinearGradient(x, tileY, x, tileY + tileH);
    if (st.highlight) {
      tileFill.addColorStop(0, 'rgba(74,222,128,0.12)');
      tileFill.addColorStop(1, 'rgba(74,222,128,0.03)');
    } else {
      tileFill.addColorStop(0, 'rgba(255,255,255,0.068)');
      tileFill.addColorStop(1, 'rgba(255,255,255,0.022)');
    }
    ctx.fillStyle = tileFill;
    ctx.fill();

    ctx.strokeStyle = st.highlight ? 'rgba(74,222,128,0.58)' : 'rgba(255,255,255,0.12)';
    ctx.lineWidth = 1.5;
    ctx.stroke();

    // Subtle top inner highlight hairline
    ctx.save();
    ctx.strokeStyle = st.highlight ? 'rgba(74,222,128,0.45)' : 'rgba(255,255,255,0.16)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(x + 26, tileY + 1.5);
    ctx.lineTo(x + tileW - 26, tileY + 1.5);
    ctx.stroke();
    ctx.restore();

    // Top-left micro telemetry pip
    shareCardRoundRect(ctx, x + 28, tileY + 26, 26, 4.5, 2.25);
    ctx.fillStyle = st.pip;
    ctx.fill();

    // Label
    ctx.fillStyle = '#94a3b8';
    ctx.font = font(700, 22);
    ctx.fillText(st.label, x + 28, tileY + 66);

    // Value (auto-fitted)
    ctx.fillStyle = st.highlight ? emerald : '#ffffff';
    let size = 56;
    do {
      ctx.font = font(800, size);
      size -= 2;
    } while (size > 28 && ctx.measureText(st.value).width > tileW - 56);
    ctx.fillText(shareCardEllipsize(ctx, st.value, tileW - 56), x + 28, tileY + 142);

    // Micro footer caption
    ctx.fillStyle = st.highlight ? 'rgba(74,222,128,0.82)' : '#64748b';
    ctx.font = font(700, 18);
    ctx.fillText(st.sub, x + 28, tileY + 184);
  });

  // Secondary telemetry pill chips (sets + calories)
  const subChips = [];
  if (data.sets) subChips.push({ text: `${data.sets} sets logged`, color: accent });
  if (data.calories) subChips.push({ text: `${Math.round(data.calories).toLocaleString('en-US')} kcal est.`, color: accent2 });

  let chipX = P;
  const chipY = tileY + tileH + 28;
  subChips.forEach(chip => {
    ctx.font = font(700, 23);
    const tw = ctx.measureText(chip.text).width;
    const cw = tw + 52;
    const ch = 44;
    shareCardRoundRect(ctx, chipX, chipY, cw, ch, 22);
    ctx.fillStyle = 'rgba(255,255,255,0.045)';
    ctx.fill();
    ctx.strokeStyle = 'rgba(255,255,255,0.11)';
    ctx.lineWidth = 1.5;
    ctx.stroke();

    ctx.fillStyle = chip.color;
    ctx.beginPath();
    ctx.arc(chipX + 20, chipY + ch / 2, 4.5, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = '#cbd5e1';
    ctx.fillText(chip.text, chipX + 34, chipY + 30);
    chipX += cw + 14;
  });

  // Top exercises panel + emerald PR chips
  const secHeaderY = subChips.length ? 750 : 706;
  shareCardRoundRect(ctx, P, secHeaderY - 26, 6, 30, 3);
  const secBarGrad = ctx.createLinearGradient(P, secHeaderY - 26, P, secHeaderY + 4);
  secBarGrad.addColorStop(0, accent);
  secBarGrad.addColorStop(1, accent2);
  ctx.fillStyle = secBarGrad;
  ctx.fill();

  ctx.fillStyle = '#ffffff';
  ctx.font = font(800, 32);
  ctx.fillText('TOP EXERCISES', P + 20, secHeaderY);

  if (topList.length) {
    ctx.textAlign = 'right';
    ctx.fillStyle = '#64748b';
    ctx.font = font(700, 22);
    ctx.fillText(`${topList.length} LIFT${topList.length === 1 ? '' : 'S'}`, W - P, secHeaderY - 2);
    ctx.textAlign = 'left';
  }

  const listTop = secHeaderY + 24;
  const rowH = 74;
  const panelPadY = 12;
  const panelH = topList.length
    ? topList.length * rowH + panelPadY * 2
    : 120;

  shareCardRoundRect(ctx, P, listTop, CW, panelH, 26);
  ctx.fillStyle = 'rgba(255,255,255,0.036)';
  ctx.fill();
  ctx.strokeStyle = 'rgba(255,255,255,0.10)';
  ctx.lineWidth = 1.5;
  ctx.stroke();

  if (!topList.length) {
    ctx.fillStyle = '#64748b';
    ctx.font = font(600, 28);
    ctx.fillText('No weighted sets logged', P + 32, listTop + 70);
  }

  topList.forEach((ex, idx) => {
    const rowTop = listTop + panelPadY + idx * rowH;
    const rowCenterY = rowTop + rowH / 2;
    const textY = rowCenterY + 10;
    const isPR = prNames.has(ex.name);

    if (idx > 0) {
      ctx.fillStyle = 'rgba(255,255,255,0.07)';
      ctx.fillRect(P + 26, rowTop, CW - 52, 1);
    }

    if (isPR) {
      shareCardRoundRect(ctx, P + 10, rowTop + 6, CW - 20, rowH - 12, 16);
      ctx.fillStyle = 'rgba(74,222,128,0.06)';
      ctx.fill();
    }

    if (isPR) {
      ctx.fillStyle = 'rgba(74,222,128,0.22)';
      ctx.beginPath();
      ctx.arc(P + 36, rowCenterY, 12, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.fillStyle = isPR ? emerald : (idx % 2 === 0 ? accent : accent2);
    ctx.beginPath();
    ctx.arc(P + 36, rowCenterY, 6, 0, Math.PI * 2);
    ctx.fill();

    const setsPart = `${ex.sets} set${ex.sets === 1 ? '' : 's'}`;
    const wtPart = ex.weight ? ` · best ${ex.weight} kg` : '';
    ctx.font = font(600, 26);
    const setsW = ctx.measureText(setsPart).width;
    ctx.font = font(700, 26);
    const wtW = wtPart ? ctx.measureText(wtPart).width : 0;
    const rightTotalW = setsW + wtW;

    const nameX = P + 62;
    const prChipW = isPR ? 96 : 0;
    const maxNameW = Math.max(120, CW - 62 - 28 - rightTotalW - prChipW - 24);
    ctx.fillStyle = '#f1f5f9';
    ctx.font = font(700, 30);
    const nameText = shareCardEllipsize(ctx, ex.name, maxNameW);
    ctx.fillText(nameText, nameX, textY);

    // Drawn emerald badge chip so it renders crisply on all devices without emoji fonts
    if (isPR) {
      const bx = nameX + ctx.measureText(nameText).width + 14;
      const bw = 76;
      const bh = 34;
      const by = rowCenterY - bh / 2;
      shareCardRoundRect(ctx, bx, by, bw, bh, 17);
      ctx.fillStyle = 'rgba(74,222,128,0.16)';
      ctx.fill();
      ctx.strokeStyle = 'rgba(74,222,128,0.65)';
      ctx.lineWidth = 1.5;
      ctx.stroke();

      ctx.fillStyle = emerald;
      ctx.beginPath();
      ctx.arc(bx + 16, rowCenterY, 3.5, 0, Math.PI * 2);
      ctx.fill();
      ctx.font = font(800, 21);
      ctx.fillText('PR', bx + 27, rowCenterY + 7.5);
    }

    const rightEdge = W - P - 28;
    ctx.textAlign = 'right';
    if (wtPart) {
      ctx.fillStyle = isPR ? emerald : '#e2e8f0';
      ctx.font = font(700, 26);
      ctx.fillText(wtPart, rightEdge, textY);
    }
    ctx.fillStyle = '#94a3b8';
    ctx.font = font(600, 26);
    ctx.fillText(setsPart, rightEdge - wtW, textY);
    ctx.textAlign = 'left';
  });

  // Footer watermark
  const footLineGrad = ctx.createLinearGradient(P, H - 126, W - P, H - 126);
  footLineGrad.addColorStop(0, `rgba(${rgb1.r},${rgb1.g},${rgb1.b},0.35)`);
  footLineGrad.addColorStop(0.5, 'rgba(255,255,255,0.10)');
  footLineGrad.addColorStop(1, `rgba(${rgb2.r},${rgb2.g},${rgb2.b},0.35)`);
  ctx.fillStyle = footLineGrad;
  ctx.fillRect(P, H - 126, CW, 1.5);

  ctx.fillStyle = '#94a3b8';
  ctx.font = font(600, 26);
  ctx.fillText('Tracked with Reprix', P, H - 74);

  ctx.font = font(800, 28);
  const tagText = '#Reprix';
  const tagW = ctx.measureText(tagText).width;
  const tagGrad = ctx.createLinearGradient(W - P - tagW, H - 96, W - P, H - 70);
  tagGrad.addColorStop(0, accent);
  tagGrad.addColorStop(1, accent2);
  ctx.textAlign = 'right';
  ctx.fillStyle = tagGrad;
  ctx.fillText(tagText, W - P, H - 74);
  ctx.textAlign = 'left';
}

function openShareCard(session, priorSessions) {
  const canvas = document.getElementById('share-card-canvas');
  const data = buildShareCardData(session, priorSessions);
  drawShareCard(canvas, data);
  shareCardName = `reprix-workout-${data.date || getLocalDateStr()}.png`;
  const status = document.getElementById('share-card-status');
  status.textContent = '';
  document.getElementById('share-card-native-btn').style.display = navigator.share ? '' : 'none';
  canvas.toBlob(blob => {
    shareCardBlob = blob;
    if(shareCardUrl) URL.revokeObjectURL(shareCardUrl);
    shareCardUrl = blob ? URL.createObjectURL(blob) : canvas.toDataURL('image/png');
    document.getElementById('share-card-img').src = shareCardUrl;
  }, 'image/png');
  document.getElementById('share-modal').classList.add('open');
  document.body.style.overflow = 'hidden';
}

function openShareCardForCurrentWorkout() {
  const fd = wo.finishedData;
  if(!fd) return;
  openShareCard({ date: getLocalDateStr(), durationSecs: fd.durationSecs, volumeKg: Math.round(fd.totalVolume),
    caloriesBurned: fd.calData.total, setsCompleted: fd.setsCount, exercises: wo.log }, sessions);
}

function openShareCardForSession(id) {
  const s = sessions.find(x => x.id === id);
  if(!s) return;
  const prior = sessions.filter(x => x !== s && (x.date < s.date || (x.date === s.date && (x.id || 0) < (s.id || 0))));
  openShareCard(s, prior);
}

function closeShareCard() {
  document.getElementById('share-modal').classList.remove('open');
  if(!document.querySelector('.modal-backdrop.open') && document.getElementById('workout-overlay').style.display !== 'block') document.body.style.overflow = '';
}

function downloadShareCard() {
  if(!shareCardUrl) return;
  const a = document.createElement('a');
  a.href = shareCardUrl; a.download = shareCardName;
  document.body.appendChild(a); a.click(); a.remove();
  document.getElementById('share-card-status').textContent = '✓ Saved ' + shareCardName;
}

async function shareShareCard() {
  const status = document.getElementById('share-card-status');
  if(!shareCardBlob) { downloadShareCard(); return; }
  const file = new File([shareCardBlob], shareCardName, { type: 'image/png' });
  const payload = { files: [file], title: 'My Reprix workout', text: 'Just finished a workout 💪 #Reprix' };
  if(!navigator.share || (navigator.canShare && !navigator.canShare(payload))) {
    downloadShareCard();
    status.textContent = 'Sharing images isn\u2019t supported here — downloaded the PNG instead.';
    return;
  }
  try { await navigator.share(payload); status.textContent = '✓ Shared'; }
  catch(err) { if(err && err.name !== 'AbortError') status.textContent = 'Could not share: ' + (err.message || err); }
}

document.getElementById('share-modal').addEventListener('click', e => { if(e.target.id === 'share-modal') closeShareCard(); });
