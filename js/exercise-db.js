// ══ OFFLINE + ONLINE EXERCISE DATABASE ═══════════════════════
// Local-first curated exercise catalog + optional free-exercise-db sync cached in IndexedDB.
// Play-Store-safe visuals only: upstream image URLs are explicitly ignored/stripped; all visuals
// come from Reprix's 22-muscle SVG anatomy map and 22-rig biomechanics engine.

const EXERCISE_DB_URLS = [
  'https://cdn.jsdelivr.net/gh/yuhonas/free-exercise-db@main/dist/exercises.json',
  'https://raw.githubusercontent.com/yuhonas/free-exercise-db/main/dist/exercises.json',
];

const EXERCISE_DB_IDB_NAME = 'reprix_exercise_db';
const EXERCISE_DB_IDB_VERSION = 1;
const EXERCISE_DB_IDB_STORE = 'catalog';
const EXERCISE_DB_IDB_KEY = 'free_exercise_db_v1';
const EXERCISE_DB_SYNC_TTL_MS = 7 * 24 * 60 * 60 * 1000;

const _FALLBACK_MUSCLE_IDS = [
  'chest', 'front_delts', 'side_delts', 'rear_delts', 'traps',
  'lats', 'mid_back', 'lower_back', 'biceps', 'triceps',
  'forearms', 'abs', 'obliques', 'quads', 'hamstrings',
  'glutes', 'adductors', 'abductors', 'calves', 'serratus',
  'neck', 'tibialis',
];

const _FALLBACK_PATTERN_KEYS = [
  'squat', 'lunge', 'hinge', 'bridge', 'calf',
  'hpush', 'vpush', 'hpull', 'vpull', 'pullover',
  'lateral', 'reardelt', 'curl', 'triceps', 'dip',
  'core', 'adduction', 'abduction', 'legmachine', 'general',
];

const _FALLBACK_MOTION_KEYS = [
  'pushup', 'bench', 'incline', 'ohp', 'row',
  'pullup', 'squat', 'hinge', 'lunge', 'curl',
  'overhead', 'pushdown', 'dip', 'plank', 'crunch',
  'deadbug', 'hollow', 'bridge', 'calf', 'raise',
  'legext', 'legcurl',
];

const _VALID_FORCES = new Set(['push', 'pull', 'static']);
const _VALID_MECHANICS = new Set(['compound', 'isolation']);
const _VALID_LEVELS = new Set(['beginner', 'intermediate', 'expert']);
const _VALID_SOURCES = new Set(['offline', 'online', 'ai', 'custom']);

function _validMuscleSet() {
  if (typeof MUSCLE_NAMES === 'object' && MUSCLE_NAMES) {
    return new Set(Object.keys(MUSCLE_NAMES));
  }
  return new Set(_FALLBACK_MUSCLE_IDS);
}

function _validPatternSet() {
  if (typeof FORM_PATTERNS === 'object' && FORM_PATTERNS) {
    return new Set(Object.keys(FORM_PATTERNS));
  }
  return new Set(_FALLBACK_PATTERN_KEYS);
}

function _validMotionSet() {
  if (typeof MOTION_SPECS === 'object' && MOTION_SPECS) {
    return new Set(Object.keys(MOTION_SPECS));
  }
  return new Set(_FALLBACK_MOTION_KEYS);
}

function _trimStr(val, maxLen = 400) {
  if (val == null) return '';
  return String(val).replace(/\s+/g, ' ').trim().slice(0, maxLen);
}

function _slugifyId(val) {
  return String(val || '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 80);
}

function normalizeEquipment(raw) {
  const s = _trimStr(raw, 60).toLowerCase();
  if (!s || s === 'none' || s === 'body only' || s === 'bodyweight' || s === 'body weight' || s === 'body-weight') {
    return 'bodyweight';
  }
  if (s === 'dumbbell' || s === 'dumbbells' || s === 'db') return 'dumbbell';
  if (s === 'barbell' || s === 'bb') return 'barbell';
  if (s === 'e-z curl bar' || s === 'ez curl bar' || s === 'ez-bar' || s === 'ez bar') return 'ez-bar';
  if (s === 'cable' || s === 'cables') return 'cable';
  if (s === 'machine' || s === 'machines') return 'machine';
  if (s === 'kettlebell' || s === 'kettlebells' || s === 'kb') return 'kettlebell';
  if (s === 'band' || s === 'bands' || s === 'resistance band' || s === 'resistance bands') return 'bands';
  if (s === 'pullup_bar' || s === 'pull-up bar' || s === 'pull up bar' || s === 'pullup bar') return 'pullup_bar';
  if (s === 'medicine ball' || s === 'medicine_ball') return 'medicine_ball';
  if (s === 'exercise ball' || s === 'exercise_ball' || s === 'stability ball' || s === 'swiss ball') return 'exercise_ball';
  if (s === 'foam roll' || s === 'foam_roll' || s === 'foam roller') return 'foam_roll';
  if (s === 'bench') return 'bench';
  if (s === 'chair') return 'chair';
  if (s === 'backpack') return 'backpack';
  if (s === 'other') return 'other';
  return s.replace(/\s+/g, '_');
}

function _normalizeForce(raw) {
  const s = _trimStr(raw, 20).toLowerCase();
  return _VALID_FORCES.has(s) ? s : null;
}

function _normalizeMechanic(raw) {
  const s = _trimStr(raw, 20).toLowerCase();
  return _VALID_MECHANICS.has(s) ? s : null;
}

function _normalizeLevel(raw) {
  const s = _trimStr(raw, 20).toLowerCase();
  if (_VALID_LEVELS.has(s)) return s;
  if (s === 'amateur') return 'intermediate';
  if (s === 'advanced' || s === 'master') return 'expert';
  return null;
}

function _refineShoulderMuscleIds(name, force) {
  const n = String(name || '').toLowerCase();
  const f = String(force || '').toLowerCase();
  if (/rear\s*delt|posterior\s*delt|reverse\s*fl(?:y|ye|ies)|reverse\s*pec|face\s*pull|pull-?apart|bent-?over\s*(?:lateral|delt|raise)|prone\s*(?:y|t|w|rear)|external\s*rotat/.test(n)) {
    return ['rear_delts'];
  }
  if (/side\s*delt|lateral\s*delt|medial\s*delt|lateral\s*raise|side\s*(?:lateral|raise)|upright\s*row|scaption/.test(n)) {
    return ['side_delts'];
  }
  if (/front\s*delt|anterior\s*delt|front\s*(?:plate|cable|dumbbell|barbell|band)?\s*raise/.test(n)) {
    return ['front_delts'];
  }
  if (f === 'pull') return ['rear_delts'];
  if (/overhead|shoulder\s*press|military|arnold|pike|handstand|push\s*press|\bohp\b|bradford/.test(n)) {
    return ['front_delts', 'side_delts'];
  }
  if (f === 'push') return ['front_delts'];
  return ['front_delts', 'side_delts'];
}

const _EXACT_MUSCLE_MAP = {
  abdominals: 'abs',
  abdominal: 'abs',
  abs: 'abs',
  core: 'abs',
  'rectus abdominis': 'abs',
  'transverse abdominis': 'abs',
  oblique: 'obliques',
  obliques: 'obliques',
  quadriceps: 'quads',
  quadricep: 'quads',
  quads: 'quads',
  quad: 'quads',
  hamstrings: 'hamstrings',
  hamstring: 'hamstrings',
  glutes: 'glutes',
  glute: 'glutes',
  'gluteus maximus': 'glutes',
  abductors: 'abductors',
  abductor: 'abductors',
  'glute med': 'abductors',
  'gluteus medius': 'abductors',
  'outer hip': 'abductors',
  'outer hips': 'abductors',
  adductors: 'adductors',
  adductor: 'adductors',
  'inner thigh': 'adductors',
  'inner thighs': 'adductors',
  'middle back': 'mid_back',
  'mid back': 'mid_back',
  mid_back: 'mid_back',
  'upper back': 'mid_back',
  'horizontal back': 'mid_back',
  rhomboids: 'mid_back',
  rhomboid: 'mid_back',
  'lower back': 'lower_back',
  lower_back: 'lower_back',
  erectors: 'lower_back',
  'erector spinae': 'lower_back',
  'spinal erectors': 'lower_back',
  lumbar: 'lower_back',
  lats: 'lats',
  lat: 'lats',
  latissimus: 'lats',
  'latissimus dorsi': 'lats',
  'vertical back': 'lats',
  traps: 'traps',
  trap: 'traps',
  trapezius: 'traps',
  'upper traps': 'traps',
  'mid traps': 'traps',
  'lower traps': 'traps',
  chest: 'chest',
  pectorals: 'chest',
  pectoralis: 'chest',
  pec: 'chest',
  pecs: 'chest',
  serratus: 'serratus',
  'serratus anterior': 'serratus',
  front_delts: 'front_delts',
  'front delt': 'front_delts',
  'front delts': 'front_delts',
  'anterior delt': 'front_delts',
  'anterior delts': 'front_delts',
  'anterior deltoid': 'front_delts',
  side_delts: 'side_delts',
  'side delt': 'side_delts',
  'side delts': 'side_delts',
  'lateral delt': 'side_delts',
  'lateral delts': 'side_delts',
  'lateral deltoid': 'side_delts',
  'medial delt': 'side_delts',
  rear_delts: 'rear_delts',
  'rear delt': 'rear_delts',
  'rear delts': 'rear_delts',
  'posterior delt': 'rear_delts',
  'posterior delts': 'rear_delts',
  'posterior deltoid': 'rear_delts',
  biceps: 'biceps',
  bicep: 'biceps',
  brachialis: 'biceps',
  'biceps brachii': 'biceps',
  triceps: 'triceps',
  tricep: 'triceps',
  'long head tricep': 'triceps',
  'long-head tricep': 'triceps',
  'triceps brachii': 'triceps',
  forearms: 'forearms',
  forearm: 'forearms',
  grip: 'forearms',
  brachioradialis: 'forearms',
  'wrist flexors': 'forearms',
  'wrist extensors': 'forearms',
  calves: 'calves',
  calf: 'calves',
  gastrocnemius: 'calves',
  soleus: 'calves',
  tibialis: 'tibialis',
  'tibialis anterior': 'tibialis',
  'anterior tibialis': 'tibialis',
  neck: 'neck',
  sternocleidomastoid: 'neck',
};

const _REGEX_MUSCLE_ALIASES = [
  [/chest|pec/, () => ['chest']],
  [/front\s*delt|anterior\s*delt/, () => ['front_delts']],
  [/lateral\s*delt|side\s*delt|medial\s*delt/, () => ['side_delts']],
  [/rear\s*delt|posterior\s*delt/, () => ['rear_delts']],
  [/shoulder|\bdelts?\b|deltoid/, (name, force) => _refineShoulderMuscleIds(name, force)],
  [/trap/, () => ['traps']],
  [/\blats?\b|latissimus|vertical\s*back/, () => ['lats']],
  [/serratus/, () => ['serratus']],
  [/mid(?:dle)?\s*back|rhomboid|horizontal\s*back|upper\s*back/, () => ['mid_back']],
  [/lower\s*back|erector/, () => ['lower_back']],
  [/bicep|brachialis/, () => ['biceps']],
  [/tricep/, () => ['triceps']],
  [/forearm|grip|brachioradialis/, () => ['forearms']],
  [/oblique/, () => ['obliques']],
  [/\babs?\b|abdominal|\bcore\b/, () => ['abs']],
  [/quad/, () => ['quads']],
  [/hamstring/, () => ['hamstrings']],
  [/abductor|outer\s*hip|glute\s*med|gluteus\s*medius/, () => ['abductors']],
  [/adductor|inner\s*thigh/, () => ['adductors']],
  [/glute/, () => ['glutes']],
  [/tibialis|\bshins?\b/, () => ['tibialis']],
  [/calf|calves|gastrocnemius|soleus/, () => ['calves']],
  [/\bneck\b|sternocleidomastoid/, () => ['neck']],
];

function normalizeMuscleIds(input, { name = '', force = '' } = {}) {
  const valid = _validMuscleSet();
  const rawTokens = Array.isArray(input)
    ? input
    : typeof input === 'string'
      ? input.split(/[,·/|+;]+/)
      : [];
  const out = [];
  const pushId = id => {
    if (valid.has(id) && !out.includes(id)) out.push(id);
  };

  for (const item of rawTokens) {
    if (typeof item !== 'string') continue;
    const cleaned = item.toLowerCase().replace(/^[^a-z]+/, '').replace(/\s+/g, ' ').trim();
    if (!cleaned) continue;

    if (valid.has(cleaned)) {
      pushId(cleaned);
      continue;
    }
    if (cleaned === 'shoulders' || cleaned === 'shoulder' || cleaned === 'delts' || cleaned === 'deltoids' || cleaned === 'deltoid') {
      _refineShoulderMuscleIds(name, force).forEach(pushId);
      continue;
    }
    if (_EXACT_MUSCLE_MAP[cleaned]) {
      pushId(_EXACT_MUSCLE_MAP[cleaned]);
      continue;
    }
    for (const [re, resolver] of _REGEX_MUSCLE_ALIASES) {
      if (re.test(cleaned)) {
        resolver(name, force).forEach(pushId);
      }
    }
  }
  return out;
}

function inferMotionKeyFromMetadata(pattern, name, primary, force) {
  const valid = _validMotionSet();
  const pick = key => (valid.has(key) ? key : 'squat');
  const pat = _trimStr(pattern, 30).toLowerCase();
  const n = String(name || '').toLowerCase();
  const f = String(force || '').toLowerCase().trim();
  const pri = Array.isArray(primary)
    ? primary.filter(m => _validMuscleSet().has(m))
    : normalizeMuscleIds(primary, { name, force });

  if (pat === 'hpush') return pick(/push-?up|press-?up/.test(n) ? 'pushup' : /incline/.test(n) ? 'incline' : 'bench');
  if (pat === 'vpush') return pick(/incline/.test(n) ? 'incline' : 'ohp');
  if (pat === 'core') {
    if (/hollow/.test(n)) return pick('hollow');
    if (/dead ?bug|leg raise|flutter|scissor|knee raise|reverse crunch|toe.*bar/.test(n)) return pick('deadbug');
    if (/crunch|sit-?up|v-?up|jackknife|russian twist|woodchop/.test(n)) return pick('crunch');
    return pick('plank');
  }
  if (pat === 'triceps') {
    if (/pushdown|press-?down|kickback/.test(n)) return pick('pushdown');
    if (/\bdips?\b/.test(n)) return pick('dip');
    return pick('overhead');
  }
  if (pat === 'legmachine') return pick(/curl|flexion/.test(n) ? 'legcurl' : 'legext');

  const direct = {
    hpull: 'row',
    reardelt: 'row',
    vpull: 'pullup',
    pullover: 'pullup',
    lateral: 'raise',
    curl: 'curl',
    dip: 'dip',
    calf: 'calf',
    bridge: 'bridge',
    lunge: 'lunge',
    hinge: 'hinge',
    squat: 'squat',
  }[pat];
  if (direct) return pick(direct);

  if (pat === 'adduction' || pat === 'abduction') {
    if (/plank|copenhagen/.test(n)) return pick('plank');
    if (/machine|seated/.test(n)) return pick('legext');
    return pick('bridge');
  }

  // Name-based inference for 'general' or unspecified patterns
  if (/push-?up|press-?up/.test(n)) return pick('pushup');
  if (/incline/.test(n)) return pick('incline');
  if (/bench|chest fly|pec deck|cable fly|dumbbell fly|flye|floor press|chest press/.test(n)) return pick('bench');
  if (/overhead|shoulder press|military|arnold|handstand|pike|push press|thruster/.test(n)) return pick('ohp');
  if (/front raise|lateral raise|shrug|upright row|scaption|y-?raise|arm raise/.test(n)) return pick('raise');
  if (/\bdips?\b/.test(n)) return pick('dip');
  if (/pull-?up|chin-?up|pulldown|pullover|muscle-?up/.test(n)) return pick('pullup');
  if (/\brows?\b|face pull|pull-?apart|reverse fl|reverse pec/.test(n)) return pick('row');
  if (/leg curl|hamstring curl|nordic/.test(n)) return pick('legcurl');
  if (/leg ext|sissy squat/.test(n)) return pick('legext');
  if (/curl|wrist|forearm/.test(n)) return pick('curl');
  if (/pushdown|press-?down|kickback/.test(n)) return pick('pushdown');
  if (/tricep|skullcrusher|french press/.test(n)) return pick('overhead');
  if (/hollow/.test(n)) return pick('hollow');
  if (/dead ?bug|leg raise|flutter|scissor|knee raise/.test(n)) return pick('deadbug');
  if (/crunch|sit-?up|v-?up|jackknife|russian twist|woodchop|side bend|neck flexion|neck curl/.test(n)) return pick('crunch');
  if (/plank|bird dog|pallof|rollout|ab wheel|carry|farmer|isometric/.test(n)) return pick('plank');
  if (/bridge|hip thrust|clamshell|donkey kick|adduct|abduct/.test(n)) return pick('bridge');
  if (/deadlift|\brdl\b|hinge|good morning|swing|hyperextension|back extension|superman/.test(n)) return pick('hinge');
  if (/lunge|split squat|step-?up|bulgarian|pistol/.test(n)) return pick('lunge');
  if (/calf|tibialis|ankle|heel raise|toe raise/.test(n)) return pick('calf');
  if (/squat|leg press|hack|wall sit/.test(n)) return pick('squat');

  // Primary-muscle + force inference so upper-body/core/hip moves never default blindly to squat
  const has = (...ids) => ids.some(id => pri.includes(id));
  if (has('chest', 'serratus')) return pick(f === 'pull' ? 'pullup' : 'bench');
  if (has('front_delts')) return pick(f === 'pull' ? 'row' : 'ohp');
  if (has('side_delts')) return pick('raise');
  if (has('rear_delts', 'mid_back')) return pick('row');
  if (has('lats')) return pick('pullup');
  if (has('traps')) return pick(f === 'push' ? 'ohp' : 'row');
  if (has('neck')) return pick(f === 'static' ? 'plank' : 'crunch');
  if (has('biceps', 'forearms')) return pick('curl');
  if (has('triceps')) return pick(f === 'pull' ? 'pushdown' : 'overhead');
  if (has('abs', 'obliques')) return pick(f === 'static' ? 'plank' : 'crunch');
  if (has('lower_back')) return pick(f === 'static' ? 'plank' : 'hinge');
  if (has('glutes', 'abductors', 'adductors')) return pick('bridge');
  if (has('hamstrings')) return pick('hinge');
  if (has('calves', 'tibialis')) return pick('calf');
  if (has('quads')) return pick('squat');

  if (f === 'push') return pick('bench');
  if (f === 'pull') return pick('row');
  if (f === 'static') return pick('plank');
  return pick('squat');
}

function _getPatternDef(patternKey) {
  if (typeof FORM_PATTERNS === 'object' && FORM_PATTERNS) {
    return FORM_PATTERNS[patternKey] || FORM_PATTERNS.general;
  }
  return {
    label: 'Strength movement',
    primary: ['abs'],
    secondary: [],
    setup: 'Set your stance and grip, brace the core and start from a stable position.',
    eccentric: 'Lower or return for 2–3 seconds with full control and a deep stretch.',
    concentric: 'Drive through the working muscle with intent. Exhale on effort and squeeze at the end range.',
    mistakes: [
      ['Rushing the reps', 'Own a 2–3 s lowering phase every rep'],
      ['Ego load with sloppy form', 'Drop the weight until every rep looks the same'],
    ],
  };
}

function _inferPattern(rawPattern, name, muscleText) {
  const validPatterns = _validPatternSet();
  const cand = _trimStr(rawPattern, 30).toLowerCase();
  if (validPatterns.has(cand)) return cand;
  if (typeof classifyMovement === 'function') {
    const inferred = classifyMovement(name, muscleText);
    if (validPatterns.has(inferred)) return inferred;
  }
  return 'general';
}

function _sanitizeMistakes(rawMistakes, fallbackMistakes) {
  const out = [];
  if (Array.isArray(rawMistakes)) {
    for (const pair of rawMistakes) {
      let bad = '';
      let fix = '';
      if (Array.isArray(pair) && pair.length >= 2) {
        bad = _trimStr(pair[0], 180);
        fix = _trimStr(pair[1], 220);
      } else if (pair && typeof pair === 'object') {
        bad = _trimStr(pair.bad, 180);
        fix = _trimStr(pair.fix, 220);
      }
      if (bad && fix) out.push([bad, fix]);
      if (out.length >= 4) break;
    }
  }
  if (out.length) return out;
  return Array.isArray(fallbackMistakes) ? fallbackMistakes.slice(0, 4).map(([b, f]) => [String(b), String(f)]) : [];
}

function _sanitizeInstructions(rawInstructions) {
  if (!Array.isArray(rawInstructions)) return [];
  const out = [];
  for (const step of rawInstructions) {
    if (typeof step !== 'string') continue;
    const text = _trimStr(step, 320);
    if (text) out.push(text);
    if (out.length >= 8) break;
  }
  return out;
}

function sanitizeFormGuideData(raw, fallbackName = '', fallbackMuscle = '') {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;

  const name = _trimStr(raw.name || fallbackName, 120);
  const force = _normalizeForce(raw.force);
  const mechanic = _normalizeMechanic(raw.mechanic);
  const level = _normalizeLevel(raw.level);
  const equipSource = Array.isArray(raw.equipment)
    ? raw.equipment[0]
    : (raw.equipment != null ? raw.equipment : (Array.isArray(raw.equip) ? raw.equip[0] : raw.equip));
  const equipment = equipSource != null && _trimStr(equipSource, 60) ? normalizeEquipment(equipSource) : null;

  const primaryRaw = raw.primary !== undefined ? raw.primary : raw.primaryMuscles;
  const secondaryRaw = raw.secondary !== undefined ? raw.secondary : raw.secondaryMuscles;

  const normalizedPrimary = normalizeMuscleIds(primaryRaw, { name, force }).slice(0, 4);
  const muscleHint = normalizedPrimary.length ? normalizedPrimary.join(' ') : String(fallbackMuscle || '');
  const pattern = _inferPattern(raw.pattern || raw.key, name, muscleHint);
  const patDef = _getPatternDef(pattern);

  let primary = normalizedPrimary;
  if (!primary.length) {
    primary = normalizeMuscleIds(fallbackMuscle, { name, force }).slice(0, 4);
  }
  if (!primary.length) {
    primary = normalizeMuscleIds(patDef.primary, { name, force }).slice(0, 4);
  }
  if (!primary.length) {
    primary = ['abs'];
  }

  const primarySet = new Set(primary);
  const secondary = normalizeMuscleIds(secondaryRaw, { name, force })
    .filter(m => !primarySet.has(m))
    .slice(0, 4);

  const validMotions = _validMotionSet();
  const rawMotionKey = _trimStr(raw.motionKey, 30).toLowerCase();
  const motionKey = validMotions.has(rawMotionKey)
    ? rawMotionKey
    : inferMotionKeyFromMetadata(pattern, name, primary, force);

  const setup = _trimStr(raw.setup, 400) || patDef.setup;
  const eccentric = _trimStr(raw.eccentric, 400) || patDef.eccentric;
  const concentric = _trimStr(raw.concentric, 400) || patDef.concentric;
  const mistakes = _sanitizeMistakes(raw.mistakes, patDef.mistakes);
  const instructions = _sanitizeInstructions(raw.instructions);
  const tips = _trimStr(raw.tips, 300);
  const rawSource = _trimStr(raw.source, 20).toLowerCase();
  const source = _VALID_SOURCES.has(rawSource) ? rawSource : 'custom';

  return {
    primary,
    secondary,
    pattern,
    motionKey,
    setup,
    eccentric,
    concentric,
    mistakes,
    instructions,
    equipment,
    force,
    mechanic,
    level,
    tips,
    source,
  };
}

function normalizeFreeExerciseDbItem(raw) {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  const name = _trimStr(raw.name, 120);
  if (!name) return null;

  // Explicitly ignore raw.images — Reprix never stores or renders third-party exercise image URLs.
  const force = _normalizeForce(raw.force);
  const mechanic = _normalizeMechanic(raw.mechanic);
  const level = _normalizeLevel(raw.level);
  const equipment = normalizeEquipment(raw.equipment);
  const primary = normalizeMuscleIds(raw.primaryMuscles, { name, force }).slice(0, 4);
  const primarySet = new Set(primary);
  const secondary = normalizeMuscleIds(raw.secondaryMuscles, { name, force })
    .filter(m => !primarySet.has(m))
    .slice(0, 4);
  const pattern = _inferPattern(null, name, primary.join(' '));
  const motionKey = inferMotionKeyFromMetadata(pattern, name, primary, force);
  const instructions = _sanitizeInstructions(raw.instructions);

  const sanitized = sanitizeFormGuideData({
    name,
    primary,
    secondary,
    pattern,
    motionKey,
    equipment,
    force,
    mechanic,
    level,
    instructions,
    tips: '',
    source: 'online',
  }, name, primary.join(' '));
  if (!sanitized) return null;

  const id = _slugifyId(raw.id || name) || _slugifyId(name) || 'exercise';
  return {
    id,
    name,
    primary: sanitized.primary,
    secondary: sanitized.secondary,
    equipment: sanitized.equipment || 'bodyweight',
    force: sanitized.force,
    mechanic: sanitized.mechanic,
    level: sanitized.level || 'intermediate',
    pattern: sanitized.pattern,
    motionKey: sanitized.motionKey,
    setup: sanitized.setup,
    eccentric: sanitized.eccentric,
    concentric: sanitized.concentric,
    mistakes: sanitized.mistakes,
    tips: sanitized.tips,
    instructions: sanitized.instructions,
    source: 'online',
  };
}

// ── CURATED OFFLINE CATALOG (68 EXERCISES, ALL 22 RIGS & 22 MUSCLES) ──
function _offlineEx(entry) {
  return {
    id: entry.id,
    name: entry.name,
    primary: entry.primary,
    secondary: entry.secondary || [],
    equipment: entry.equipment,
    force: entry.force,
    mechanic: entry.mechanic,
    level: entry.level,
    pattern: entry.pattern,
    motionKey: entry.motionKey,
    setup: entry.setup,
    eccentric: entry.eccentric,
    concentric: entry.concentric,
    mistakes: entry.mistakes,
    tips: entry.tips,
    instructions: entry.instructions,
    source: 'offline',
  };
}

const OFFLINE_EXERCISES = [
  // ── Chest & Horizontal Press (pushup, bench, incline) ──
  _offlineEx({
    id: 'push-up', name: 'Push-Up',
    primary: ['chest'], secondary: ['triceps', 'front_delts', 'abs'],
    equipment: 'bodyweight', force: 'push', mechanic: 'compound', level: 'beginner',
    pattern: 'hpush', motionKey: 'pushup',
    setup: 'Hands just outside shoulder width, fingers spread, glutes and abs squeezed into one rigid plank line.',
    eccentric: 'Lower your chest toward the floor over 2–3 seconds with elbows angled 45° back from the torso.',
    concentric: 'Drive through the whole palm to lockout, finishing with a light scapular protraction at the top.',
    mistakes: [['Hips sagging toward the floor', 'Squeeze glutes and brace ribs down before bending the elbows'], ['Elbows flaring straight out to 90°', 'Angle elbows 45° back like an arrow']],
    tips: 'Keep one straight line from heels to head; elevate feet or slow the lowering to progress.',
    instructions: ['Place hands slightly wider than shoulder width on the floor and extend legs into a high plank.', 'Brace your core and glutes so the torso and legs form a straight line.', 'Lower your chest until it nearly touches the floor while keeping elbows around 45 degrees.', 'Press evenly through both palms until arms are fully extended.'],
  }),
  _offlineEx({
    id: 'diamond-push-up', name: 'Diamond Push-Up',
    primary: ['triceps', 'chest'], secondary: ['front_delts', 'abs'],
    equipment: 'bodyweight', force: 'push', mechanic: 'compound', level: 'intermediate',
    pattern: 'hpush', motionKey: 'pushup',
    setup: 'Place hands close together under the sternum with thumbs and index fingers forming a narrow triangle.',
    eccentric: 'Lower slowly for 2–3 seconds, guiding elbows close to the ribs until chest nears your hands.',
    concentric: 'Press hard through the heels of the palms to full elbow extension without letting hips sag.',
    mistakes: [['Hands placed too high near the face', 'Position hands directly beneath the mid-chest'], ['Elbows flaring wide', 'Track elbows tightly alongside the ribcage']],
    tips: 'Narrow hand placement shifts load heavily onto the triceps and inner chest.',
    instructions: ['Start in a plank with thumbs and index fingers touching under the center of your chest.', 'Keep your body straight and elbows tucked close to your sides as you lower down.', 'Pause briefly just above your hands while keeping tension on the triceps.', 'Push back to the top until elbows lock cleanly.'],
  }),
  _offlineEx({
    id: 'scapular-push-up', name: 'Scapular Push-Up',
    primary: ['serratus'], secondary: ['chest', 'abs', 'front_delts'],
    equipment: 'bodyweight', force: 'push', mechanic: 'isolation', level: 'beginner',
    pattern: 'hpush', motionKey: 'pushup',
    setup: 'High plank with hands under shoulders, elbows completely locked straight, and pelvis neutral.',
    eccentric: 'Let the chest sink slowly between the arms for 2 seconds as the shoulder blades glide together.',
    concentric: 'Push the floor away to spread the shoulder blades wide around the ribcage and hold 1 second.',
    mistakes: [['Bending the elbows', 'Keep arms completely straight so all motion happens at the shoulder blades'], ['Shrugging shoulders toward the ears', 'Keep shoulders depressed down away from the ears']],
    tips: 'Small, controlled protraction builds shoulder stability and crisp serratus activation.',
    instructions: ['Assume a straight-arm plank with wrists stacked directly beneath shoulders.', 'Keeping elbows locked, retract your shoulder blades so the chest lowers slightly.', 'Press the floor away, spreading the shoulder blades apart at the top.', 'Hold the protracted top position for 1 second before repeating.'],
  }),
  _offlineEx({
    id: 'barbell-bench-press', name: 'Barbell Bench Press',
    primary: ['chest'], secondary: ['triceps', 'front_delts'],
    equipment: 'barbell', force: 'push', mechanic: 'compound', level: 'intermediate',
    pattern: 'hpush', motionKey: 'bench',
    setup: 'Lie flat with eyes under the bar, shoulder blades retracted and depressed into the bench, feet planted firmly.',
    eccentric: 'Lower the bar in a slight arc over 2–3 seconds to the lower sternum with elbows tucked ~45–60°.',
    concentric: 'Drive feet into the floor and press the bar up and slightly back toward the shoulders to lockout.',
    mistakes: [['Bouncing the bar off the chest', 'Touch lightly with control and pause a beat before pressing'], ['Losing shoulder-blade tightness', 'Keep upper back pinned into the bench throughout the press']],
    tips: 'Stack wrists directly over elbows and use safeties or a spotter on heavy sets.',
    instructions: ['Lie on a flat bench, retract your shoulder blades, and grip the bar slightly wider than shoulder width.', 'Unrack the bar and hold it steady over the shoulder joints with locked elbows.', 'Lower the bar under control to your mid-to-lower chest while keeping forearms vertical.', 'Press the bar up and slightly back until arms are fully extended.'],
  }),
  _offlineEx({
    id: 'dumbbell-bench-press', name: 'Dumbbell Bench Press',
    primary: ['chest'], secondary: ['triceps', 'front_delts'],
    equipment: 'dumbbell', force: 'push', mechanic: 'compound', level: 'beginner',
    pattern: 'hpush', motionKey: 'bench',
    setup: 'Kick dumbbells to shoulder height as you lie back, pin shoulder blades down, and plant both feet flat.',
    eccentric: 'Lower the bells over 2–3 seconds to chest level with elbows angled 45° until you feel a full pec stretch.',
    concentric: 'Press up and slightly inward in a smooth arc without clanking the dumbbells together.',
    mistakes: [['Dumbbells drifting over the neck', 'Keep weights stacked over the mid-chest line'], ['Cutting the stretch short', 'Lower until the handles reach chest level with controlled shoulders']],
    tips: 'Independent bells let you match your natural shoulder path for deep chest loading.',
    instructions: ['Sit on a flat bench with dumbbells on your thighs, then lie back bringing weights to chest sides.', 'Pin your shoulder blades into the pad and plant your feet firmly.', 'Press the dumbbells up until arms are nearly locked over the mid-chest.', 'Lower slowly until you feel a comfortable stretch across the chest and repeat.'],
  }),
  _offlineEx({
    id: 'barbell-floor-press', name: 'Barbell Floor Press',
    primary: ['chest', 'triceps'], secondary: ['front_delts'],
    equipment: 'barbell', force: 'push', mechanic: 'compound', level: 'intermediate',
    pattern: 'hpush', motionKey: 'bench',
    setup: 'Lie on the floor with knees bent or legs straight, shoulder blades tucked underneath, and grip just outside shoulders.',
    eccentric: 'Lower the bar under strict control until the backs of both upper arms rest gently on the floor.',
    concentric: 'Pause briefly to kill momentum, then press explosively straight up to lockout.',
    mistakes: [['Slamming elbows into the floor', 'Slow the final inches and settle triceps softly'], ['Bridging hips off the ground', 'Keep glutes resting flat on the floor every rep']],
    tips: 'Dead-stop pause on the floor builds raw lockout power and spares sensitive shoulders.',
    instructions: ['Lie flat on the floor beneath a racked bar or safely positioned barbell.', 'Grip the bar just outside shoulder width and pull shoulder blades together.', 'Lower the bar smoothly until both triceps touch the floor.', 'Pause briefly without relaxing your upper back, then press back to full extension.'],
  }),
  _offlineEx({
    id: 'dumbbell-floor-press', name: 'Dumbbell Floor Press',
    primary: ['chest', 'triceps'], secondary: ['front_delts'],
    equipment: 'dumbbell', force: 'push', mechanic: 'compound', level: 'beginner',
    pattern: 'hpush', motionKey: 'bench',
    setup: 'Lie on your back with knees bent, feet flat, dumbbells stacked over elbows at a 45° torso angle.',
    eccentric: 'Lower smoothly over 2–3 seconds until the backs of the upper arms touch the floor.',
    concentric: 'Pause 1 beat on the floor, then drive the dumbbells up and slightly together.',
    mistakes: [['Bouncing triceps off the floor', 'Come to a brief dead stop before pressing'], ['Wrists collapsing backward', 'Keep knuckles aimed straight toward the ceiling']],
    tips: 'Great home-friendly press that limits bottom shoulder strain while overloading triceps.',
    instructions: ['Lie on the floor with knees bent and hold a dumbbell in each hand above your chest.', 'Angle elbows roughly 45 degrees from your torso and lower slowly until triceps rest on the floor.', 'Pause briefly while keeping chest and core tight.', 'Press both dumbbells smoothly back up over the mid-chest.'],
  }),
  _offlineEx({
    id: 'machine-chest-press', name: 'Machine Chest Press',
    primary: ['chest'], secondary: ['triceps', 'front_delts'],
    equipment: 'machine', force: 'push', mechanic: 'compound', level: 'beginner',
    pattern: 'hpush', motionKey: 'bench',
    setup: 'Adjust seat height so handles align with the mid-chest, retract shoulder blades into the backrest, and brace.',
    eccentric: 'Return the handles slowly for 2–3 seconds to a deep pec stretch without letting the stack slam.',
    concentric: 'Drive handles forward smoothly while keeping shoulders pinned back against the pad.',
    mistakes: [['Seat set too low (handles near collarbone)', 'Raise the seat so handles track across the mid-chest'], ['Protracting shoulders forward at lockout', 'Keep upper back pressed against the pad']],
    tips: 'Fixed path lets you safely push close to muscular failure with steady tension.',
    instructions: ['Set the seat so the grips sit level with the middle of your chest.', 'Press your shoulder blades into the pad and grasp the handles with neutral wrists.', 'Push the handles forward to near lockout while squeezing the chest.', 'Lower slowly under control back to the stretched start position.'],
  }),
  _offlineEx({
    id: 'cable-chest-press', name: 'Cable Chest Press',
    primary: ['chest'], secondary: ['triceps', 'front_delts', 'abs'],
    equipment: 'cable', force: 'push', mechanic: 'compound', level: 'beginner',
    pattern: 'hpush', motionKey: 'bench',
    setup: 'Set dual pulleys at chest height, step into a staggered stance with torso braced, and keep elbows ~45°.',
    eccentric: 'Allow handles to open wide and back for 2–3 seconds until you feel a strong chest stretch.',
    concentric: 'Press handles forward and slightly together in front of the sternum, squeezing the pecs hard.',
    mistakes: [['Leaning excessively with body weight', 'Keep torso angle locked and move only from the shoulders and elbows'], ['Cables rubbing against forearms aggressively', 'Set pulleys slightly above or below elbow height']],
    tips: 'Constant cable tension challenges both the stretched and fully shortened chest positions.',
    instructions: ['Set two cable pulleys to chest height and step forward into a stable split stance.', 'Hold the handles just outside chest level with elbows bent around 45 degrees.', 'Press the handles forward and inward until hands nearly meet in front of your chest.', 'Control the cables smoothly back to a full chest stretch.'],
  }),
  _offlineEx({
    id: 'dumbbell-chest-fly', name: 'Dumbbell Chest Fly',
    primary: ['chest'], secondary: ['front_delts'],
    equipment: 'dumbbell', force: 'push', mechanic: 'isolation', level: 'intermediate',
    pattern: 'hpush', motionKey: 'bench',
    setup: 'Lie on a flat bench holding dumbbells over the chest with palms facing each other and a fixed soft elbow bend.',
    eccentric: 'Arc the arms wide over 3 seconds until elbows reach bench level and the pecs are deeply stretched.',
    concentric: 'Sweep the arms back up in a hugging arc, thinking of bringing the biceps together across the chest.',
    mistakes: [['Dropping elbows far below the bench', 'Stop at a controlled chest stretch where shoulder joints stay comfortable'], ['Turning the fly into a press', 'Maintain the same slight elbow angle from top to bottom']],
    tips: 'Go lighter than your press and focus on a crisp, slow stretch across the pecs.',
    instructions: ['Lie flat on a bench with dumbbells held directly over your chest, palms facing inward.', 'Lock a slight bend into your elbows and open your arms wide in a smooth arc.', 'Stop when you feel a deep stretch in your chest without straining the front of the shoulders.', 'Squeeze your pecs to sweep the dumbbells back together over your chest.'],
  }),
  _offlineEx({
    id: 'incline-barbell-bench-press', name: 'Incline Barbell Bench Press',
    primary: ['chest', 'front_delts'], secondary: ['triceps'],
    equipment: 'barbell', force: 'push', mechanic: 'compound', level: 'intermediate',
    pattern: 'hpush', motionKey: 'incline',
    setup: 'Set bench to a 25–30° incline, retract shoulder blades into the pad, plant feet, and grip slightly wider than shoulders.',
    eccentric: 'Lower the bar over 2–3 seconds to the upper chest just below the collarbone with elbows tucked ~45°.',
    concentric: 'Press up and slightly back over the shoulders while keeping upper back pinned.',
    mistakes: [['Bench incline too steep (turns into shoulder press)', 'Keep the backrest at 25–30° to bias upper pecs'], ['Lowering bar to the belly', 'Touch the upper chest just under the clavicles']],
    tips: 'Moderate 30° incline targets the clavicular upper chest without overloading front delts.',
    instructions: ['Set an incline bench to roughly 30 degrees and grip the bar slightly wider than shoulder width.', 'Unrack the bar and hold it steady above your upper chest.', 'Lower under control until the bar lightly touches your upper chest.', 'Press strongly back to full arm extension while keeping feet planted.'],
  }),
  _offlineEx({
    id: 'incline-dumbbell-press', name: 'Incline Dumbbell Press',
    primary: ['chest', 'front_delts'], secondary: ['triceps'],
    equipment: 'dumbbell', force: 'push', mechanic: 'compound', level: 'beginner',
    pattern: 'hpush', motionKey: 'incline',
    setup: 'Set bench to 30°, rest back firmly against the pad, feet grounded, dumbbells poised above upper chest.',
    eccentric: 'Lower the bells slowly for 2–3 seconds to upper-chest level with elbows tucked ~45°.',
    concentric: 'Drive the dumbbells up and slightly inward to full extension above the upper chest.',
    mistakes: [['Arching lower back off the seat', 'Keep glutes and upper back anchored on the bench'], ['Elbows flaring wide at the bottom', 'Keep elbows angled forward beneath the wrists']],
    tips: 'A slight neutral twist of the wrists keeps shoulders comfortable during deep stretches.',
    instructions: ['Adjust a bench to a 30-degree incline and sit back with dumbbells at shoulder height.', 'Retract your shoulder blades and keep forearms vertical.', 'Press the dumbbells upward until elbows nearly lock above your upper chest.', 'Lower slowly until you feel a clear upper-chest stretch and repeat.'],
  }),

  // ── Shoulders & Vertical Press / Raises (ohp, raise, pushup) ──
  _offlineEx({
    id: 'barbell-overhead-press', name: 'Barbell Overhead Press',
    primary: ['front_delts', 'side_delts'], secondary: ['triceps', 'traps', 'abs'],
    equipment: 'barbell', force: 'push', mechanic: 'compound', level: 'intermediate',
    pattern: 'vpush', motionKey: 'ohp',
    setup: 'Stand hip-width, bar resting across the front delts, grip just outside shoulders, glutes and abs braced hard.',
    eccentric: 'Lower the bar in a straight vertical path to the collarbone over 2–3 seconds, elbows slightly forward.',
    concentric: 'Tuck chin slightly back to clear the face, press straight overhead, and finish stacked over mid-foot.',
    mistakes: [['Hyperextending the lower back', 'Squeeze glutes and pull ribs down before pressing'], ['Pressing the bar out in front of the face', 'Move head slightly back then through once the bar clears']],
    tips: 'Lock ribs over pelvis; if you lean back, lighten the bar until every rep stays vertical.',
    instructions: ['Unrack the barbell at collarbone height with hands just outside shoulder width and forearms vertical.', 'Squeeze your glutes and brace your core to lock the torso upright.', 'Press the bar straight overhead, moving your head slightly back then through as the bar passes.', 'Lower the bar smoothly back to the front of your shoulders.'],
  }),
  _offlineEx({
    id: 'seated-dumbbell-shoulder-press', name: 'Seated Dumbbell Shoulder Press',
    primary: ['front_delts', 'side_delts'], secondary: ['triceps', 'traps'],
    equipment: 'dumbbell', force: 'push', mechanic: 'compound', level: 'beginner',
    pattern: 'vpush', motionKey: 'ohp',
    setup: 'Sit on an upright bench (80–85°), feet flat, dumbbells at ear height with elbows ~30° forward in the scapular plane.',
    eccentric: 'Lower dumbbells over 2–3 seconds to chin/shoulder height under full control.',
    concentric: 'Press smoothly overhead until arms extend without banging bells together.',
    mistakes: [['Flaring elbows completely straight out to the sides', 'Angle elbows slightly forward for healthier shoulder mechanics'], ['Arching lower back away from the pad', 'Keep ribs stacked down and back supported']],
    tips: 'Seated back support removes lower-body sway so delts do all the work.',
    instructions: ['Sit tall on a high-back bench with dumbbells held at shoulder level and palms facing forward.', 'Angle your elbows slightly forward rather than straight out to the sides.', 'Press both dumbbells smoothly overhead until arms are extended.', 'Lower slowly back to ear-to-shoulder height with control.'],
  }),
  _offlineEx({
    id: 'arnold-press', name: 'Arnold Press',
    primary: ['front_delts', 'side_delts'], secondary: ['triceps', 'traps'],
    equipment: 'dumbbell', force: 'push', mechanic: 'compound', level: 'intermediate',
    pattern: 'vpush', motionKey: 'ohp',
    setup: 'Sit tall with dumbbells held in front of your upper chest, palms facing you and elbows tucked in front.',
    eccentric: 'Lower the dumbbells while smoothly rotating palms back inward to face your chest.',
    concentric: 'Open the elbows out and rotate palms forward as you press cleanly overhead.',
    mistakes: [['Rushing the rotation with momentum', 'Rotate smoothly throughout the press rather than snapping'], ['Leaning back on heavy weights', 'Brace the core and choose a load you can control cleanly']],
    tips: 'Full rotation increases time under tension across anterior and lateral deltoids.',
    instructions: ['Start seated with dumbbells in front of your shoulders, palms facing your body.', 'Begin pressing while rotating your wrists outward so palms face forward.', 'Continue pressing straight overhead to a controlled lockout.', 'Reverse the arc smoothly, rotating palms back toward you as you lower.'],
  }),
  _offlineEx({
    id: 'machine-shoulder-press', name: 'Machine Shoulder Press',
    primary: ['front_delts', 'side_delts'], secondary: ['triceps', 'traps'],
    equipment: 'machine', force: 'push', mechanic: 'compound', level: 'beginner',
    pattern: 'vpush', motionKey: 'ohp',
    setup: 'Set the seat so handles sit around chin-to-shoulder level, press back into the pad, and plant feet.',
    eccentric: 'Lower the handles slowly for 2–3 seconds until elbows dip slightly below shoulder height.',
    concentric: 'Press upward smoothly to near lockout without shrugging shoulders toward ears.',
    mistakes: [['Shrugging upper traps on every rep', 'Keep shoulders depressed as you initiate the press'], ['Slamming the weight stack', 'Control the bottom inch to keep tension on the delts']],
    tips: 'Ideal for high-effort shoulder hypertrophy sets with steady stability.',
    instructions: ['Adjust seat height so the handles start near shoulder level.', 'Keep your upper back against the pad and grasp the handles with neutral wrists.', 'Press upward smoothly until arms are almost fully extended.', 'Lower under control without letting the stack rest between reps.'],
  }),
  _offlineEx({
    id: 'pike-push-up', name: 'Pike Push-Up',
    primary: ['front_delts', 'side_delts'], secondary: ['triceps', 'traps', 'abs'],
    equipment: 'bodyweight', force: 'push', mechanic: 'compound', level: 'intermediate',
    pattern: 'vpush', motionKey: 'pushup',
    setup: 'Start in a downward-dog pike with hips stacked high, hands shoulder-width, and gaze toward your toes.',
    eccentric: 'Bend elbows at ~45° and lower the crown of your head forward in front of your fingertips over 2–3 seconds.',
    concentric: 'Press back up and push your head through between the arms to finish in the pike.',
    mistakes: [['Lowering the head straight between the hands', 'Shift weight slightly forward so head and hands form a tripod'], ['Flaring elbows wide', 'Keep elbows angled roughly 45° back']],
    tips: 'Elevate feet on a low box or chair to scale closer to a vertical handstand push-up.',
    instructions: ['Place hands shoulder-width apart and walk feet in so your hips pike high into an inverted V.', 'Bend elbows and lower the top of your head forward in front of your hands.', 'Touch lightly or pause just above the floor with core braced.', 'Press strongly back up to straight arms, pushing your chest toward your thighs.'],
  }),
  _offlineEx({
    id: 'dumbbell-lateral-raise', name: 'Dumbbell Lateral Raise',
    primary: ['side_delts'], secondary: ['traps', 'front_delts'],
    equipment: 'dumbbell', force: 'push', mechanic: 'isolation', level: 'beginner',
    pattern: 'lateral', motionKey: 'raise',
    setup: 'Stand tall with a slight 10° forward lean, dumbbells beside outer thighs, soft elbows, shoulders down.',
    eccentric: 'Lower the bells slowly over 2–3 seconds, stopping slightly out from the hips to keep constant tension.',
    concentric: 'Sweep arms out and slightly forward in the scapular plane up to shoulder height, leading with the elbows.',
    mistakes: [['Swinging the torso to heave heavy weights', 'Use lighter weights and keep the torso motionless'], ['Shrugging shoulders up toward ears', 'Depress shoulder blades and stop at shoulder height']],
    tips: 'Think of pushing the dumbbells out toward the side walls rather than lifting straight up.',
    instructions: ['Stand with dumbbells at your sides and a slight bend in your elbows.', 'Lean forward slightly and keep shoulders relaxed down away from your ears.', 'Raise both arms out to the sides and slightly forward until elbows reach shoulder height.', 'Lower slowly over 2 to 3 seconds without swinging.'],
  }),
  _offlineEx({
    id: 'cable-lateral-raise', name: 'Cable Lateral Raise',
    primary: ['side_delts'], secondary: ['traps', 'front_delts'],
    equipment: 'cable', force: 'pull', mechanic: 'isolation', level: 'beginner',
    pattern: 'lateral', motionKey: 'raise',
    setup: 'Set pulley around wrist/hip height, stand sideways to the stack, hold the handle with the far hand.',
    eccentric: 'Control the arm back across the front of the hip over 2–3 seconds, resisting the cable pull.',
    concentric: 'Sweep the arm out and slightly forward to shoulder height while keeping the shoulder blade down.',
    mistakes: [['Pulling with upper traps', 'Keep the shoulder depressed and sweep out rather than up'], ['Rotating torso away from the stack', 'Brace abs and keep shoulders square']],
    tips: 'Setting the pulley at wrist height maximizes tension in the lengthened bottom range.',
    instructions: ['Set a single cable pulley to wrist height and stand sideways to the machine.', 'Grip the handle with your outside hand and brace your core.', 'Sweep your arm out to the side up to shoulder height with a soft elbow.', 'Return slowly under tension back in front of your thigh.'],
  }),
  _offlineEx({
    id: 'dumbbell-front-raise', name: 'Dumbbell Front Raise',
    primary: ['front_delts'], secondary: ['side_delts', 'chest', 'abs'],
    equipment: 'dumbbell', force: 'push', mechanic: 'isolation', level: 'beginner',
    pattern: 'lateral', motionKey: 'raise',
    setup: 'Stand hip-width with dumbbells resting in front of your thighs, palms down or neutral, core braced.',
    eccentric: 'Lower slowly over 2–3 seconds without letting the weights bounce off the thighs.',
    concentric: 'Raise one or both arms forward to shoulder height with soft elbows and zero lower-back sway.',
    mistakes: [['Leaning backward to lift the load', 'Brace glutes and abs; lighten the load if torso sways'], ['Swinging above eye level', 'Stop smoothly at shoulder height']],
    tips: 'Neutral thumbs-up grip often feels smoother on the shoulder joint.',
    instructions: ['Stand upright holding dumbbells in front of your thighs with soft elbows.', 'Brace your core and raise the weights smoothly in front of you to shoulder height.', 'Pause briefly at the top without shrugging.', 'Lower under control over 2 to 3 seconds back to the start.'],
  }),

  // ── Back, Lats, Rear Delts & Traps (pullup, row, raise) ──
  _offlineEx({
    id: 'pull-up', name: 'Pull-Up',
    primary: ['lats'], secondary: ['biceps', 'mid_back', 'forearms'],
    equipment: 'pullup_bar', force: 'pull', mechanic: 'compound', level: 'intermediate',
    pattern: 'vpull', motionKey: 'pullup',
    setup: 'Grip the bar overhand slightly wider than shoulders, start from an active dead hang with ribs tucked.',
    eccentric: 'Lower over 2–3 seconds all the way to straight arms so the lats stretch fully.',
    concentric: 'Depress shoulder blades and drive elbows down toward your ribs until chin clears the bar.',
    mistakes: [['Stopping halfway down with bent arms', 'Return to full elbow extension every rep'], ['Kipping with knees and hips', 'Keep legs straight or crossed neatly and brace the abs']],
    tips: 'Think of pulling your elbows into your back pockets while lifting the chest toward the bar.',
    instructions: ['Hang from a pull-up bar with an overhand grip slightly wider than shoulder width.', 'Engage your shoulder blades downward and brace your core.', 'Pull your chest toward the bar until your chin clears it.', 'Lower smoothly for 2 to 3 seconds back to a full hang.'],
  }),
  _offlineEx({
    id: 'chin-up', name: 'Chin-Up',
    primary: ['lats', 'biceps'], secondary: ['mid_back', 'forearms'],
    equipment: 'pullup_bar', force: 'pull', mechanic: 'compound', level: 'intermediate',
    pattern: 'vpull', motionKey: 'pullup',
    setup: 'Take a shoulder-width underhand (supinated) grip, start in a controlled hang with core braced.',
    eccentric: 'Lower steadily over 2–3 seconds to straight arms without collapsing the shoulders.',
    concentric: 'Drive elbows down in front of the torso until chin clears the bar, squeezing lats and biceps.',
    mistakes: [['Rolling shoulders forward at the top', 'Lead with a proud chest toward the bar'], ['Cutting the bottom stretch', 'Fully straighten arms between reps']],
    tips: 'Supinated grip recruits biceps strongly while driving deep lat shoulder extension.',
    instructions: ['Grip the bar with palms facing you at about shoulder width.', 'Start from a full hang with legs steady and abs engaged.', 'Pull elbows down toward your ribs until your chin passes the bar.', 'Control the descent all the way to straight arms.'],
  }),
  _offlineEx({
    id: 'lat-pulldown', name: 'Lat Pulldown',
    primary: ['lats'], secondary: ['biceps', 'mid_back', 'forearms'],
    equipment: 'machine', force: 'pull', mechanic: 'compound', level: 'beginner',
    pattern: 'vpull', motionKey: 'pullup',
    setup: 'Lock thighs securely under the pad, grip bar just outside shoulder width, slight 10–15° torso lean.',
    eccentric: 'Let the bar rise smoothly for 2–3 seconds until arms are fully overhead and lats are stretched.',
    concentric: 'Pull elbows straight down toward your hips until the bar nears your upper chest, pause 1 second.',
    mistakes: [['Swinging far backward to yank the stack', 'Keep torso angle steady with a slight lean'], ['Pulling behind the neck', 'Always pull cleanly to the upper chest in front']],
    tips: 'Use a thumbless hook grip or straps if forearms fatigue before your lats.',
    instructions: ['Sit at the pulldown station with thighs secured under the knee pad.', 'Grasp the bar slightly wider than shoulder width and lean back slightly.', 'Drive your elbows down toward your sides until the bar reaches upper-chest height.', 'Control the bar smoothly back up to a full overhead stretch.'],
  }),
  _offlineEx({
    id: 'straight-arm-cable-pulldown', name: 'Straight-Arm Cable Pulldown',
    primary: ['lats'], secondary: ['triceps', 'abs', 'serratus'],
    equipment: 'cable', force: 'pull', mechanic: 'isolation', level: 'beginner',
    pattern: 'pullover', motionKey: 'pullup',
    setup: 'Attach a bar or rope to a high pulley, hinge slightly at the hips, and hold arms long with a soft elbow lock.',
    eccentric: 'Let arms arc overhead for 2–3 seconds until lats reach a deep stretch without flaring the ribs.',
    concentric: 'Sweep hands in an arc down to your thighs using the lats, squeezing hard for 1 second.',
    mistakes: [['Bending elbows into a triceps pushdown', 'Keep elbow angle fixed throughout the arc'], ['Overarching the lower back', 'Brace abs to hold a neutral hinged spine']],
    tips: 'Isolates lat shoulder extension without bicep fatigue.',
    instructions: ['Stand facing a high cable pulley holding a straight bar or rope with nearly straight arms.', 'Hinge slightly at the hips and brace your core.', 'Sweep the bar down in an arc toward your thighs while keeping elbows softly locked.', 'Pause at your thighs, then control the bar back up to a full lat stretch.'],
  }),
  _offlineEx({
    id: 'dumbbell-pullover', name: 'Dumbbell Pullover',
    primary: ['lats'], secondary: ['chest', 'serratus', 'triceps'],
    equipment: 'dumbbell', force: 'pull', mechanic: 'isolation', level: 'intermediate',
    pattern: 'pullover', motionKey: 'pullup',
    setup: 'Lie across or along a flat bench holding one dumbbell vertically with both hands over the chest, elbows soft.',
    eccentric: 'Lower the dumbbell in a wide arc behind your head over 3 seconds while keeping ribs braced down.',
    concentric: 'Pull the dumbbell back over the chest using the lats and squeeze at the top.',
    mistakes: [['Flaring ribs and arching the lower back', 'Brace abs hard and stop before ribs lift'], ['Turning it into a skullcrusher', 'Keep the same slight elbow bend the entire set']],
    tips: 'Keep hips slightly lower than the bench when lying crosswise to deepen the lat stretch.',
    instructions: ['Support your upper back on a bench and hold one dumbbell overhead with both palms under the top plate.', 'Lock a slight bend in your elbows and brace your ribcage down.', 'Lower the weight behind your head until you feel a strong stretch along the lats.', 'Pull the dumbbell smoothly back over your chest and repeat.'],
  }),
  _offlineEx({
    id: 'barbell-bent-over-row', name: 'Barbell Bent-Over Row',
    primary: ['mid_back', 'lats'], secondary: ['biceps', 'rear_delts', 'lower_back'],
    equipment: 'barbell', force: 'pull', mechanic: 'compound', level: 'intermediate',
    pattern: 'hpull', motionKey: 'row',
    setup: 'Stand hip-width, hinge torso to ~45° with neutral spine, knees soft, bar hanging directly under shoulders.',
    eccentric: 'Lower the barbell slowly for 2–3 seconds to straight arms without letting the back round.',
    concentric: 'Row the bar smoothly into the lower ribs / upper navel, squeezing shoulder blades for 1 second.',
    mistakes: [['Jerking upright with the lower back', 'Hold the 45° hinge angle steady every rep'], ['Shrugging shoulders up toward ears', 'Pull elbows back toward the hips']],
    tips: 'Brace lats and abs before every rep to keep the spine rock-solid.',
    instructions: ['Grip a barbell just outside shoulder width and hinge at the hips until torso is near 45 degrees.', 'Keep your spine neutral and let the bar hang directly under your shoulders.', 'Row the bar toward your lower ribs while squeezing your shoulder blades together.', 'Lower the bar smoothly back to full arm extension without dropping your torso.'],
  }),
  _offlineEx({
    id: 'one-arm-dumbbell-row', name: 'One-Arm Dumbbell Row',
    primary: ['lats', 'mid_back'], secondary: ['biceps', 'rear_delts', 'forearms'],
    equipment: 'dumbbell', force: 'pull', mechanic: 'compound', level: 'beginner',
    pattern: 'hpull', motionKey: 'row',
    setup: 'Brace one hand on a flat bench, feet staggered wide, back flat, working arm hanging long.',
    eccentric: 'Lower the dumbbell smoothly for 2–3 seconds, allowing the shoulder blade to protract into a stretch.',
    concentric: 'Drive the elbow back in a sweeping arc toward your hip pocket and squeeze for 1 second.',
    mistakes: [['Twisting the torso to heave weight up', 'Keep hips and shoulders square to the floor'], ['Rowing straight up to the armpit', 'Sweep the elbow back toward the hip']],
    tips: 'Unilateral bracing lets you train heavy back rows with minimal lower-back fatigue.',
    instructions: ['Place one hand on a bench and stagger your feet with a flat, braced back.', 'Let the dumbbell hang straight down so the shoulder blade stretches forward.', 'Pull the elbow back toward your hip until the weight reaches your side.', 'Lower slowly under control back to full reach.'],
  }),
  _offlineEx({
    id: 'seated-cable-row', name: 'Seated Cable Row',
    primary: ['mid_back', 'lats'], secondary: ['biceps', 'rear_delts', 'forearms'],
    equipment: 'cable', force: 'pull', mechanic: 'compound', level: 'beginner',
    pattern: 'hpull', motionKey: 'row',
    setup: 'Plant feet on the footplates with knees slightly bent, sit tall with neutral spine, and grip the handle.',
    eccentric: 'Extend arms forward over 2–3 seconds, letting shoulder blades stretch without rounding the low back.',
    concentric: 'Pull the handle cleanly to your lower ribs while squeezing shoulder blades down and back.',
    mistakes: [['Rocking far backward with momentum', 'Keep your torso upright and steady'], ['Shrugging the shoulders as you pull', 'Keep chest proud and elbows gliding past the ribs']],
    tips: 'Use a neutral close grip for lats or a wider overhand bar for upper-back thickness.',
    instructions: ['Sit tall at the cable row station with knees slightly bent and feet braced.', 'Start with arms extended and shoulder blades stretched gently forward.', 'Pull the handle toward your stomach while driving elbows back and squeezing your mid-back.', 'Pause briefly, then return slowly to the stretched start.'],
  }),
  _offlineEx({
    id: 'chest-supported-dumbbell-row', name: 'Chest-Supported Dumbbell Row',
    primary: ['mid_back', 'lats'], secondary: ['rear_delts', 'biceps', 'traps'],
    equipment: 'dumbbell', force: 'pull', mechanic: 'compound', level: 'beginner',
    pattern: 'hpull', motionKey: 'row',
    setup: 'Lie face down on a 30–45° incline bench, chest anchored to the pad, arms hanging straight down.',
    eccentric: 'Lower the dumbbells slowly for 2–3 seconds to full arm extension and scapular stretch.',
    concentric: 'Drive elbows back toward the hips, pause 1 second at the top while keeping chest on the pad.',
    mistakes: [['Lifting the chest off the bench to cheat reps', 'Keep sternum pressed into the pad the whole set'], ['Shortening the bottom stretch', 'Let arms fully straighten between reps']],
    tips: 'Zero lower-back fatigue makes this one of the purest upper-back builders.',
    instructions: ['Set an incline bench to 30 to 45 degrees and lie chest-down with feet braced on the floor.', 'Hold a dumbbell in each hand with arms hanging straight below your shoulders.', 'Row the weights back toward your hips, squeezing your shoulder blades together.', 'Lower smoothly to a full stretch without lifting your chest off the pad.'],
  }),
  _offlineEx({
    id: 'machine-row', name: 'Machine Row',
    primary: ['mid_back', 'lats'], secondary: ['biceps', 'rear_delts'],
    equipment: 'machine', force: 'pull', mechanic: 'compound', level: 'beginner',
    pattern: 'hpull', motionKey: 'row',
    setup: 'Adjust seat and chest pad so your sternum sits flush and you can reach the handles with full arm length.',
    eccentric: 'Return handles slowly over 2–3 seconds to a full scapular stretch without letting plates touch.',
    concentric: 'Drive elbows straight back behind the torso and hold the squeeze for 1 second.',
    mistakes: [['Pulling chest away from the support pad', 'Stay glued to the chest pad throughout the rep'], ['Rushing the lowering phase', 'Take a full 2–3 seconds on the return']],
    tips: 'Chest support lets you isolate the mid-back and lats cleanly to high effort.',
    instructions: ['Set the seat height so the chest pad supports your sternum comfortably.', 'Grasp the handles with arms extended and shoulder blades stretched forward.', 'Pull the handles smoothly back by driving your elbows behind your torso.', 'Pause at peak contraction, then control the return slowly.'],
  }),
  _offlineEx({
    id: 'inverted-row', name: 'Inverted Row',
    primary: ['mid_back', 'lats'], secondary: ['biceps', 'rear_delts', 'abs'],
    equipment: 'bodyweight', force: 'pull', mechanic: 'compound', level: 'beginner',
    pattern: 'hpull', motionKey: 'row',
    setup: 'Hang beneath a low bar or sturdy table, grip just outside shoulders, body rigid from heels to head.',
    eccentric: 'Lower yourself over 2–3 seconds until arms are completely straight.',
    concentric: 'Pull your chest cleanly up to touch the bar, squeezing shoulder blades together at the top.',
    mistakes: [['Letting hips sag toward the floor', 'Squeeze glutes and brace abs into a reverse plank'], ['Poking chin forward to reach the bar', 'Keep neck neutral and lead with the sternum']],
    tips: 'Bend knees to make reps easier, or elevate feet on a bench to make them harder.',
    instructions: ['Position a bar around waist height and hang underneath with an overhand grip.', 'Keep your body straight from ankles to shoulders with glutes tight.', 'Pull your chest up to the bar while driving elbows down and back.', 'Lower slowly until your arms are fully extended.'],
  }),
  _offlineEx({
    id: 'cable-face-pull', name: 'Cable Face Pull',
    primary: ['rear_delts'], secondary: ['mid_back', 'traps'],
    equipment: 'cable', force: 'pull', mechanic: 'isolation', level: 'beginner',
    pattern: 'reardelt', motionKey: 'row',
    setup: 'Set rope at upper-chest to eye height, grip thumbs pointing back toward you, step back into a balanced stance.',
    eccentric: 'Extend arms forward smoothly over 2–3 seconds without letting the stack slam.',
    concentric: 'Pull the rope apart toward your forehead/ears while externally rotating so knuckles finish behind elbows.',
    mistakes: [['Leaning far back with body weight', 'Lower the load and keep torso tall and still'], ['Elbows dropping below wrists', 'Keep elbows high and finish in a double-biceps pose']],
    tips: 'Prioritize smooth external rotation and a 1-second rear-delt squeeze over heavy weight.',
    instructions: ['Attach a rope to a cable pulley at face height and grip both ends with thumbs facing you.', 'Step back to create tension with arms extended in front of you.', 'Pull the rope toward your forehead while spreading the handles apart and lifting elbows high.', 'Pause briefly in the externally rotated finish, then return under control.'],
  }),
  _offlineEx({
    id: 'dumbbell-reverse-fly', name: 'Dumbbell Reverse Fly',
    primary: ['rear_delts'], secondary: ['mid_back', 'traps'],
    equipment: 'dumbbell', force: 'pull', mechanic: 'isolation', level: 'beginner',
    pattern: 'reardelt', motionKey: 'row',
    setup: 'Hinge forward to near horizontal (or lie chest-down on a bench), arms hanging below shoulders with soft elbows.',
    eccentric: 'Lower dumbbells smoothly over 2–3 seconds without letting them swing together.',
    concentric: 'Sweep arms wide and slightly back to shoulder height, feeling the back of the shoulders contract.',
    mistakes: [['Swinging upright with the lower back', 'Use lighter weights and keep the torso motionless'], ['Bending elbows into a row', 'Keep elbow angle fixed throughout the arc']],
    tips: 'Think of pushing the dumbbells outward to the walls rather than pinching shoulder blades.',
    instructions: ['Hinge forward at the hips with a flat back and dumbbells hanging beneath your chest.', 'Keep a slight, fixed bend in your elbows.', 'Sweep both arms wide to the sides until upper arms reach torso level.', 'Lower slowly under control without swinging.'],
  }),
  _offlineEx({
    id: 'reverse-pec-deck', name: 'Reverse Pec-Deck',
    primary: ['rear_delts'], secondary: ['mid_back', 'traps'],
    equipment: 'machine', force: 'pull', mechanic: 'isolation', level: 'beginner',
    pattern: 'reardelt', motionKey: 'row',
    setup: 'Face the backrest pad with chest braced, seat adjusted so handles line up with shoulders, soft elbows.',
    eccentric: 'Control the handles smoothly back to the front stretch over 2–3 seconds.',
    concentric: 'Sweep hands wide in an arc until arms line up with your torso, pausing 1 second.',
    mistakes: [['Over-retracting behind the torso with traps', 'Stop around torso alignment to keep focus on rear delts'], ['Shrugging shoulders up', 'Keep shoulders depressed throughout the arc']],
    tips: 'Neutral palms-in grip often maximizes rear-delt recruitment with zero shoulder pinch.',
    instructions: ['Sit facing the pec-deck pad with handles adjusted to shoulder height.', 'Grasp the grips with slightly bent elbows and keep your chest against the pad.', 'Sweep your arms wide and back until hands align with your shoulders.', 'Pause briefly, then control the handles slowly back to the start.'],
  }),
  _offlineEx({
    id: 'band-pull-apart', name: 'Band Pull-Apart',
    primary: ['rear_delts', 'mid_back'], secondary: ['traps'],
    equipment: 'bands', force: 'pull', mechanic: 'isolation', level: 'beginner',
    pattern: 'reardelt', motionKey: 'row',
    setup: 'Stand tall holding a resistance band at shoulder height with arms straight and palms up or down.',
    eccentric: 'Return hands forward slowly over 2 seconds while keeping slight tension on the band.',
    concentric: 'Pull the band wide across your chest, squeezing rear delts and mid-back for 1 second.',
    mistakes: [['Arching the lower back as arms open', 'Keep ribs stacked over hips and abs braced'], ['Shrugging shoulders toward the ears', 'Keep shoulders relaxed down as you pull apart']],
    tips: 'Great warmup or finisher for posture and posterior shoulder endurance.',
    instructions: ['Hold a resistance band in front of you at shoulder height with straight arms.', 'Keep shoulders down and ribs braced.', 'Pull the band apart horizontally until it touches your upper chest.', 'Return slowly under control without letting the band go slack.'],
  }),
  _offlineEx({
    id: 'barbell-shrug', name: 'Barbell Shrug',
    primary: ['traps'], secondary: ['forearms', 'neck'],
    equipment: 'barbell', force: 'pull', mechanic: 'isolation', level: 'beginner',
    pattern: 'general', motionKey: 'raise',
    setup: 'Stand tall holding a barbell across your thighs at shoulder width, arms completely straight, chest up.',
    eccentric: 'Lower the shoulders slowly over 2–3 seconds to a full trap stretch at the bottom.',
    concentric: 'Elevate shoulders straight up and slightly back toward the ears, pausing 1 second at peak height.',
    mistakes: [['Rolling shoulders in circles', 'Move straight up and slightly back without circular grinding'], ['Bending elbows to lift the bar', 'Keep arms acting purely as straight hooks']],
    tips: 'Hold the peak contraction for a crisp 1-second count on every rep.',
    instructions: ['Hold a barbell at arm length in front of your thighs with an overhand shoulder-width grip.', 'Keep arms straight and head neutral.', 'Shrug your shoulders straight up toward your ears and squeeze for 1 second.', 'Lower slowly all the way down to a full stretch.'],
  }),
  _offlineEx({
    id: 'dumbbell-shrug', name: 'Dumbbell Shrug',
    primary: ['traps'], secondary: ['forearms', 'neck'],
    equipment: 'dumbbell', force: 'pull', mechanic: 'isolation', level: 'beginner',
    pattern: 'general', motionKey: 'raise',
    setup: 'Stand hip-width with dumbbells held at your sides, palms facing inward, arms straight, neck neutral.',
    eccentric: 'Lower the weights slowly for 2–3 seconds until shoulder blades fully depress.',
    concentric: 'Drive shoulders straight upward toward your ears and hold 1 second at the top.',
    mistakes: [['Jutting the chin forward', 'Keep chin tucked and eyes straight ahead'], ['Bouncing reps fast', 'Pause cleanly at the top and bottom of every rep']],
    tips: 'Side-held dumbbells allow natural shoulder alignment without hitting the thighs.',
    instructions: ['Stand upright with a dumbbell in each hand hanging naturally at your sides.', 'Keep elbows straight and core braced.', 'Elevate your shoulders straight up toward your ears and pause 1 second.', 'Lower slowly until shoulders settle into a full stretch.'],
  }),

  // ── Legs: Quads, Glutes, Hamstrings, Hips & Calves (squat, lunge, hinge, bridge, legext, legcurl, calf) ──
  _offlineEx({
    id: 'barbell-back-squat', name: 'Barbell Back Squat',
    primary: ['quads', 'glutes'], secondary: ['adductors', 'lower_back', 'abs'],
    equipment: 'barbell', force: 'push', mechanic: 'compound', level: 'intermediate',
    pattern: 'squat', motionKey: 'squat',
    setup: 'Rest bar tightly across upper traps/rear delts, feet shoulder-width with toes slightly out, brace deeply.',
    eccentric: 'Sit down between the heels over 2–3 seconds, knees tracking over toes until thighs pass parallel.',
    concentric: 'Drive the floor away evenly through mid-foot so hips and chest rise together to lockout.',
    mistakes: [['Knees caving inward out of the bottom', 'Actively push knees out over the toes on the ascent'], ['Hips shooting up faster than chest', 'Keep upper back tight and drive back into the bar']],
    tips: 'Take a big 360-degree belly breath and brace before every single descent.',
    instructions: ['Set the barbell on your upper back, unrack, and step into a shoulder-width stance.', 'Take a deep brace into your core and keep your chest proud.', 'Sit down between your heels until hip crease reaches at least knee level.', 'Drive evenly through full feet to stand tall, keeping torso angle steady.'],
  }),
  _offlineEx({
    id: 'barbell-front-squat', name: 'Barbell Front Squat',
    primary: ['quads'], secondary: ['glutes', 'abs', 'mid_back'],
    equipment: 'barbell', force: 'push', mechanic: 'compound', level: 'expert',
    pattern: 'squat', motionKey: 'squat',
    setup: 'Rack bar across front delts with elbows lifted high, upright torso, feet shoulder-width.',
    eccentric: 'Descend straight down over 2–3 seconds while keeping elbows high and knees tracking forward over toes.',
    concentric: 'Drive elbows up and push through mid-foot to stand upright without letting torso pitch forward.',
    mistakes: [['Elbows dropping during the descent', 'Keep elbows pointing high so the bar stays locked on the delts'], ['Heels lifting off the floor', 'Work ankle mobility or elevate heels slightly on small plates']],
    tips: 'Upright torso maximizes quad stretch and builds tremendous upper-back bracing strength.',
    instructions: ['Rest the barbell across the front of your shoulders using a clean or crossed-arm grip.', 'Lift your elbows high and brace your core tightly.', 'Squat straight down between your heels while keeping your torso upright.', 'Drive elbows upward as you stand back to the top.'],
  }),
  _offlineEx({
    id: 'dumbbell-goblet-squat', name: 'Dumbbell Goblet Squat',
    primary: ['quads', 'glutes'], secondary: ['adductors', 'abs'],
    equipment: 'dumbbell', force: 'push', mechanic: 'compound', level: 'beginner',
    pattern: 'squat', motionKey: 'squat',
    setup: 'Hold one dumbbell vertically against your upper chest, elbows tucked down, feet just outside hip width.',
    eccentric: 'Sit smoothly between your heels over 2–3 seconds so elbows glide inside the knees at the bottom.',
    concentric: 'Push evenly through whole feet to stand tall and squeeze the glutes at the top.',
    mistakes: [['Letting the dumbbell pull the chest forward', 'Pin the weight tight against the sternum'], ['Rounding the upper back', 'Keep chest tall and elbows tucked under the weight']],
    tips: 'Front-loaded counterbalance makes deep, upright squat mechanics intuitive.',
    instructions: ['Cup the top end of a dumbbell against your chest with elbows tucked downward.', 'Stand slightly wider than shoulder width with toes angled gently out.', 'Lower your hips down between your knees while keeping your chest upright.', 'Drive through your feet to return to standing.'],
  }),
  _offlineEx({
    id: 'bodyweight-squat', name: 'Bodyweight Squat',
    primary: ['quads', 'glutes'], secondary: ['adductors', 'abs'],
    equipment: 'bodyweight', force: 'push', mechanic: 'compound', level: 'beginner',
    pattern: 'squat', motionKey: 'squat',
    setup: 'Feet shoulder-width, toes turned out slightly, arms extended forward or hands clasped for balance.',
    eccentric: 'Sit down smoothly over 3 seconds with knees tracking over toes until thighs are at least parallel.',
    concentric: 'Drive through full feet to stand tall and squeeze glutes at lockout.',
    mistakes: [['Heels lifting off the ground', 'Keep weight balanced over mid-foot and heel'], ['Knees collapsing inward', 'Press knees gently outward throughout the rep']],
    tips: 'Use a 3-second lowering tempo and 1-second bottom pause to intensify bodyweight sets.',
    instructions: ['Stand with feet shoulder-width apart and toes turned slightly outward.', 'Brace your core and sit your hips back and down between your heels.', 'Descend until thighs are parallel to the floor or deeper while keeping heels planted.', 'Push evenly through your feet to stand back up.'],
  }),
  _offlineEx({
    id: 'leg-press', name: 'Leg Press',
    primary: ['quads', 'glutes'], secondary: ['adductors', 'hamstrings'],
    equipment: 'machine', force: 'push', mechanic: 'compound', level: 'beginner',
    pattern: 'squat', motionKey: 'squat',
    setup: 'Seat low back and glutes firmly into the pad, feet shoulder-width mid-to-low on the sled, grip handles tight.',
    eccentric: 'Lower the sled over 2–3 seconds as deep as possible while keeping your lower back glued to the pad.',
    concentric: 'Press smoothly through full feet to just shy of hard knee lockout.',
    mistakes: [['Tailbone curling up off the pad at the bottom', 'Stop just before your lower back lifts off the seat'], ['Hyperextending knees hard at the top', 'Finish with soft, controlled knee extension']],
    tips: 'Pull yourself down into the seat with the side handles to prevent hip lift.',
    instructions: ['Sit firmly in the leg press with your hips and lower back anchored to the pad.', 'Place feet shoulder-width apart on the platform and release the safety catches.', 'Lower the platform smoothly until knees bend deeply without your lower back lifting.', 'Press back up through full feet without slamming into hard lockout.'],
  }),
  _offlineEx({
    id: 'hack-squat', name: 'Hack Squat',
    primary: ['quads'], secondary: ['glutes', 'adductors'],
    equipment: 'machine', force: 'push', mechanic: 'compound', level: 'intermediate',
    pattern: 'squat', motionKey: 'squat',
    setup: 'Press shoulders and back flat into the carriage pad, feet shoulder-width mid-platform, release safeties.',
    eccentric: 'Descend smoothly over 2–3 seconds to full knee flexion while keeping heels planted flat.',
    concentric: 'Drive through the whole foot to stand smoothly, stopping just short of hard knee snap.',
    mistakes: [['Heels rising off the sled', 'Move feet slightly higher on the platform so heels stay flat'], ['Bouncing rapidly out of the bottom', 'Control the bottom stretch and drive smoothly']],
    tips: 'Back support lets you push quad hypertrophy safely through huge knee-flexion range.',
    instructions: ['Position shoulders under the pads and brace your back firmly against the sled.', 'Place feet shoulder-width on the platform and unlock the safety handles.', 'Lower under control until hamstrings near calves with heels kept flat.', 'Drive through full feet back to the top position.'],
  }),
  _offlineEx({
    id: 'sumo-goblet-squat', name: 'Sumo Goblet Squat',
    primary: ['adductors', 'quads', 'glutes'], secondary: ['abs'],
    equipment: 'dumbbell', force: 'push', mechanic: 'compound', level: 'beginner',
    pattern: 'squat', motionKey: 'squat',
    setup: 'Take a wide stance with toes angled 30–45° out, hold a dumbbell vertically at chest or between legs.',
    eccentric: 'Sit straight down over 2–3 seconds, actively opening knees over toes to load the inner thighs.',
    concentric: 'Drive through whole feet and squeeze inner thighs and glutes as you stand tall.',
    mistakes: [['Knees falling inside the big toes', 'Keep knees tracking directly over the angled toes'], ['Folding torso flat forward', 'Keep chest tall and descend straight down']],
    tips: 'Wide stance recruits adductors alongside quads and glutes.',
    instructions: ['Stand wider than shoulder width with toes turned outward about 35 degrees.', 'Hold a dumbbell securely against your chest or hanging between your thighs.', 'Lower straight down while pushing knees outward over your toes.', 'Drive through your feet to stand tall and squeeze glutes and inner thighs.'],
  }),
  _offlineEx({
    id: 'walking-lunge', name: 'Walking Lunge',
    primary: ['quads', 'glutes'], secondary: ['hamstrings', 'adductors', 'abs'],
    equipment: 'dumbbell', force: 'push', mechanic: 'compound', level: 'beginner',
    pattern: 'lunge', motionKey: 'lunge',
    setup: 'Stand tall holding dumbbells at your sides, core braced, eyes forward with clear space ahead.',
    eccentric: 'Step forward into a balanced stride and lower the back knee smoothly toward the floor over 2 seconds.',
    concentric: 'Drive through the front foot to stand and step smoothly into the next stride.',
    mistakes: [['Stepping on a narrow tightrope', 'Keep feet hip-width apart laterally for stability'], ['Slamming the rear knee into the ground', 'Control the descent to a gentle hover or soft touch']],
    tips: 'Slight forward torso lean emphasizes glutes; more upright torso emphasizes quads.',
    instructions: ['Stand tall holding dumbbells at your sides and step forward into a long stride.', 'Lower your back knee straight down until both knees bend near 90 degrees.', 'Push firmly through your front heel and mid-foot to rise forward.', 'Bring the back leg through into the next lunge step, alternating sides.'],
  }),
  _offlineEx({
    id: 'bulgarian-split-squat', name: 'Bulgarian Split Squat',
    primary: ['quads', 'glutes'], secondary: ['hamstrings', 'adductors', 'abs'],
    equipment: 'dumbbell', force: 'push', mechanic: 'compound', level: 'intermediate',
    pattern: 'lunge', motionKey: 'lunge',
    setup: 'Rest rear laces lightly on a knee-high bench, step front foot far enough forward that the heel stays planted.',
    eccentric: 'Lower the back knee straight down and slightly back over 2–3 seconds until front thigh passes parallel.',
    concentric: 'Push hard through the front mid-foot and heel to rise without pushing off the back leg.',
    mistakes: [['Standing too close to the bench', 'Hop front foot forward until front heel stays flat at depth'], ['Front knee caving inward', 'Track the front knee over the second toe']],
    tips: 'Hold one dumbbell in the opposite hand and lightly steady the free hand if balance limits effort.',
    instructions: ['Stand two to three feet in front of a bench and rest the top of your rear foot on it.', 'Brace your core with a slight forward torso lean.', 'Lower your back knee toward the floor until your front thigh is parallel or deeper.', 'Drive through your front foot to stand tall; complete all reps before switching legs.'],
  }),
  _offlineEx({
    id: 'dumbbell-split-squat', name: 'Dumbbell Split Squat',
    primary: ['quads', 'glutes'], secondary: ['hamstrings', 'adductors', 'abs'],
    equipment: 'dumbbell', force: 'push', mechanic: 'compound', level: 'beginner',
    pattern: 'lunge', motionKey: 'lunge',
    setup: 'Start in a long stationary split stance, feet hip-width laterally, back heel raised, dumbbells at sides.',
    eccentric: 'Lower the back knee straight down over 2–3 seconds until it hovers just above the floor.',
    concentric: 'Drive through the front foot to extend the front leg while keeping torso steady.',
    mistakes: [['Short stance causing front heel to lift', 'Lengthen the stride until the front foot stays flat'], ['Shifting weight onto the back toes', 'Keep ~80% of weight over the front leg']],
    tips: 'Stationary stance gives great stability for progressive single-leg loading.',
    instructions: ['Hold dumbbells at your sides and step into a long split stance with back heel lifted.', 'Keep hips square and front foot planted flat.', 'Lower straight down until the back knee nearly touches the floor.', 'Drive through the front foot to return to the top; finish all reps then switch sides.'],
  }),
  _offlineEx({
    id: 'step-up', name: 'Step-Up',
    primary: ['quads', 'glutes'], secondary: ['hamstrings', 'calves', 'abs'],
    equipment: 'dumbbell', force: 'push', mechanic: 'compound', level: 'beginner',
    pattern: 'lunge', motionKey: 'lunge',
    setup: 'Place one entire foot flat on a sturdy knee-height box or bench, lean torso slightly forward over that foot.',
    eccentric: 'Lower the trailing foot slowly to the floor over 2–3 seconds without dropping down fast.',
    concentric: 'Drive strictly through the elevated leg to stand tall on the box without kicking off the floor.',
    mistakes: [['Pushing off the back toes on the floor', 'Lift back toes slightly so the working leg does all the work'], ['Dropping down rapidly', 'Control the full descent on the working leg']],
    tips: 'Slow eccentric lowering doubles the glute and quad stimulus.',
    instructions: ['Place one full foot on a sturdy knee-height box or bench.', 'Lean slightly forward and drive through the elevated foot to stand onto the box.', 'Avoid pushing off with the trailing foot on the floor.', 'Lower the trailing foot back to the floor under strict control.'],
  }),
  _offlineEx({
    id: 'barbell-deadlift', name: 'Barbell Deadlift',
    primary: ['hamstrings', 'glutes', 'lower_back'], secondary: ['quads', 'mid_back', 'forearms', 'traps'],
    equipment: 'barbell', force: 'pull', mechanic: 'compound', level: 'intermediate',
    pattern: 'hinge', motionKey: 'hinge',
    setup: 'Stand with bar over mid-foot, grip just outside shins, pull slack out of bar, lats tight, spine neutral.',
    eccentric: 'Push hips back first until the bar clears the knees, then bend knees to set the bar down under control.',
    concentric: 'Push the floor away with the legs, keep bar grazing the shins and thighs, and lock hips through with glutes.',
    mistakes: [['Yanking the bar off the floor with a rounded back', 'Build tension against the bar first and brace lats hard'], ['Leaning far back at lockout', 'Stand tall and squeeze glutes without hyperextending the spine']],
    tips: 'Keep the barbell glued close to your center of mass over mid-foot from floor to lockout.',
    instructions: ['Stand with feet hip-width apart and the barbell positioned over the middle of your feet.', 'Hinge down to grip the bar just outside your shins, lift your chest, and tighten your lats.', 'Brace your core and push the floor away to lift the bar smoothly along your legs.', 'Stand tall squeezing glutes at lockout, then hinge hips back to lower the bar under control.'],
  }),
  _offlineEx({
    id: 'romanian-deadlift', name: 'Romanian Deadlift',
    primary: ['hamstrings', 'glutes'], secondary: ['lower_back', 'forearms', 'mid_back'],
    equipment: 'barbell', force: 'pull', mechanic: 'compound', level: 'intermediate',
    pattern: 'hinge', motionKey: 'hinge',
    setup: 'Stand hip-width holding barbell at thighs, soft 10–15° knee bend locked in, lats packed, spine neutral.',
    eccentric: 'Push hips straight back over 3 seconds, shaving the bar down the thighs until hamstrings reach full stretch.',
    concentric: 'Drive hips forward forcefully to stand tall and squeeze glutes without leaning back.',
    mistakes: [['Lowering past hamstring range by rounding the back', 'Stop around mid-shin where hips stop moving backward'], ['Bending knees deeper into a squat', 'Keep shins nearly vertical throughout the hinge']],
    tips: 'Think of closing a car door behind you with your hips.',
    instructions: ['Hold a barbell in front of your thighs with feet hip-width and a slight knee bend.', 'Tighten your lats and keep your back flat as you push your hips straight back.', 'Slide the bar close along your thighs until you feel a deep hamstring stretch around mid-shin.', 'Drive your hips forward to stand upright and squeeze your glutes.'],
  }),
  _offlineEx({
    id: 'dumbbell-romanian-deadlift', name: 'Dumbbell Romanian Deadlift',
    primary: ['hamstrings', 'glutes'], secondary: ['lower_back', 'forearms'],
    equipment: 'dumbbell', force: 'pull', mechanic: 'compound', level: 'beginner',
    pattern: 'hinge', motionKey: 'hinge',
    setup: 'Hold dumbbells close against the front/sides of your thighs, soft knees, lats engaged, spine long.',
    eccentric: 'Hinge hips straight back over 3 seconds while sliding dumbbells close down the legs.',
    concentric: 'Snap hips forward smoothly to upright posture and contract the glutes.',
    mistakes: [['Letting dumbbells drift forward away from shins', 'Keep weights skimming the thighs and shins'], ['Looking straight up and craning the neck', 'Keep chin gently tucked in line with your spine']],
    tips: 'Stops automatically where hip mobility ends, keeping tension strictly on hamstrings and glutes.',
    instructions: ['Stand hip-width holding dumbbells against the front of your thighs.', 'Maintain a slight, fixed knee bend and brace your lats and core.', 'Push your hips backward while lowering the weights along your legs until hamstrings stretch deeply.', 'Drive hips forward to return to standing.'],
  }),
  _offlineEx({
    id: 'kettlebell-swing', name: 'Kettlebell Swing',
    primary: ['glutes', 'hamstrings'], secondary: ['lower_back', 'abs', 'forearms'],
    equipment: 'kettlebell', force: 'pull', mechanic: 'compound', level: 'intermediate',
    pattern: 'hinge', motionKey: 'hinge',
    setup: 'Stand a foot behind the bell, hinge back with flat spine, pack lats, and hike the bell high between thighs.',
    eccentric: 'Wait until forearms approach the hips before hinging back sharply to absorb the bell.',
    concentric: 'Snap hips and glutes powerfully into a tall standing plank so the bell floats to chest height.',
    mistakes: [['Squatting up and down instead of hinging', 'Keep shins nearly vertical and fold at the hips'], ['Lifting the bell with the shoulders', 'Arms stay relaxed hooks; hips generate all the float']],
    tips: 'Finish every swing in a crisp standing plank — abs tight, glutes locked, ribs down.',
    instructions: ['Set a kettlebell slightly in front of your feet, hinge at the hips, and grip the handle.', 'Hike the bell back high between your upper thighs with a neutral spine.', 'Snap your hips forward powerfully to project the bell to chest height with straight arms.', 'Let the bell swing back down, hinging at the hips as forearms meet your torso.'],
  }),
  _offlineEx({
    id: 'good-morning', name: 'Good Morning',
    primary: ['hamstrings', 'lower_back', 'glutes'], secondary: ['abs', 'mid_back'],
    equipment: 'barbell', force: 'pull', mechanic: 'compound', level: 'expert',
    pattern: 'hinge', motionKey: 'hinge',
    setup: 'Rest a light-to-moderate barbell across upper back, feet hip-width, soft knees, core braced hard.',
    eccentric: 'Push hips back over 3 seconds while maintaining a rigid flat spine until torso nears 45°.',
    concentric: 'Drive hips forward to stand tall, squeezing glutes and hamstrings.',
    mistakes: [['Going too heavy and rounding the spine', 'Keep loads conservative and spine neutral'], ['Locking knees completely stiff', 'Maintain a slight soft knee bend']],
    tips: 'Builds resilient posterior-chain strength when performed with strict control.',
    instructions: ['Place a barbell safely across your upper back and stand hip-width with soft knees.', 'Brace your core tightly and push your hips straight back.', 'Lower your torso under control until you feel a strong hamstring stretch with a flat back.', 'Drive your hips forward to return upright.'],
  }),
  _offlineEx({
    id: 'back-extension', name: 'Back Extension',
    primary: ['lower_back', 'glutes'], secondary: ['hamstrings'],
    equipment: 'bodyweight', force: 'pull', mechanic: 'compound', level: 'beginner',
    pattern: 'hinge', motionKey: 'hinge',
    setup: 'Set the 45° bench pad just below the hip creases so the pelvis can hinge freely, ankles locked, torso neutral.',
    eccentric: 'Fold smoothly at the hips over 2–3 seconds until you feel a deep stretch without slumping the upper back.',
    concentric: 'Squeeze glutes and spinal erectors to lift torso back into one straight line with your legs.',
    mistakes: [['Hyperextending far past neutral at the top', 'Stop cleanly in a straight line from heels to head'], ['Pad set too high on the stomach', 'Lower the pad below the hip bones so you hinge at the hips']],
    tips: 'Hug a weight plate to the chest once bodyweight sets exceed 15 clean reps.',
    instructions: ['Position the pad just below your hip crease on a 45-degree back extension bench.', 'Cross arms over your chest and hinge forward under control at the hips.', 'Lower until your torso approaches vertical while keeping a controlled spine.', 'Extend back up by squeezing glutes and lower back until body forms a straight line.'],
  }),
  _offlineEx({
    id: 'barbell-hip-thrust', name: 'Barbell Hip Thrust',
    primary: ['glutes'], secondary: ['hamstrings', 'quads', 'abs'],
    equipment: 'barbell', force: 'push', mechanic: 'compound', level: 'intermediate',
    pattern: 'bridge', motionKey: 'bridge',
    setup: 'Rest mid-shoulder blades against a bench, padded barbell across hip crease, feet flat so shins are vertical at top.',
    eccentric: 'Lower hips smoothly under control for 2–3 seconds while keeping chin tucked and ribs stacked down.',
    concentric: 'Drive through heels to full hip extension and hold a hard 1–2 second glute squeeze at the top.',
    mistakes: [['Arching the lower back at lockout', 'Keep chin tucked and ribs down to lock out with glutes'], ['Feet placed too far forward or too close', 'Adjust foot distance until shins are vertical at the top']],
    tips: 'Think of scooping the pelvis into a subtle posterior tilt at peak lockout.',
    instructions: ['Sit on the floor with upper back against a bench and a padded barbell over your hips.', 'Plant feet hip-width so shins stand vertical when hips are raised.', 'Tuck your chin, drive through your heels, and extend hips until thighs are parallel to the floor.', 'Pause and squeeze glutes hard at the top before lowering under control.'],
  }),
  _offlineEx({
    id: 'glute-bridge', name: 'Glute Bridge',
    primary: ['glutes'], secondary: ['hamstrings', 'abs'],
    equipment: 'bodyweight', force: 'push', mechanic: 'isolation', level: 'beginner',
    pattern: 'bridge', motionKey: 'bridge',
    setup: 'Lie on your back with knees bent, feet flat hip-width close to glutes, ribs tucked down.',
    eccentric: 'Lower hips smoothly over 2–3 seconds until glutes lightly tap the floor.',
    concentric: 'Drive through the heels to lift hips into a straight line from shoulders to knees; pause 2 seconds.',
    mistakes: [['Pushing hips too high by arching the low back', 'Keep ribs pinned down and finish with glutes'], ['Hamstrings cramping from distant feet', 'Bring heels closer to your glutes']],
    tips: 'Load a dumbbell or barbell across the hip crease once high-rep sets feel easy.',
    instructions: ['Lie face up with knees bent and feet planted hip-width apart.', 'Brace your abs and tilt your pelvis slightly so lower back stays neutral.', 'Press through your heels to lift hips until torso and thighs form a straight line.', 'Squeeze glutes for 1 to 2 seconds, then lower slowly.'],
  }),
  _offlineEx({
    id: 'single-leg-glute-bridge', name: 'Single-Leg Glute Bridge',
    primary: ['glutes'], secondary: ['hamstrings', 'abs', 'abductors'],
    equipment: 'bodyweight', force: 'push', mechanic: 'isolation', level: 'beginner',
    pattern: 'bridge', motionKey: 'bridge',
    setup: 'Lie supine with one foot flat on the floor and the opposite knee bent toward chest or leg extended straight.',
    eccentric: 'Lower hips slowly over 2–3 seconds while keeping both hip bones level.',
    concentric: 'Drive through the planted heel to full hip extension and pause 1–2 seconds at the top.',
    mistakes: [['Dropping the unsupported side of the pelvis', 'Keep hips perfectly level side to side'], ['Overarching the lower back', 'Brace abs and keep ribs knitted down']],
    tips: 'Exposes left-to-right glute imbalances without needing heavy equipment.',
    instructions: ['Lie on your back with one foot flat on the floor and the other leg lifted off the ground.', 'Brace your core to keep your pelvis square.', 'Drive through the planted heel to extend your hips fully.', 'Pause briefly at the top, lower with control, and complete reps before switching sides.'],
  }),
  _offlineEx({
    id: 'adductor-machine', name: 'Adductor Machine',
    primary: ['adductors'], secondary: ['glutes', 'abs'],
    equipment: 'machine', force: 'pull', mechanic: 'isolation', level: 'beginner',
    pattern: 'adduction', motionKey: 'legext',
    setup: 'Sit upright with back against the pad, knee pads set to a comfortable wide stretch, grip side handles.',
    eccentric: 'Allow pads to open slowly over 2–3 seconds into a controlled inner-thigh stretch.',
    concentric: 'Squeeze knees smoothly together and hold peak contraction for 1 second.',
    mistakes: [['Slamming the pads together with momentum', 'Use smooth, deliberate tension and pause at close'], ['Forcing range past hip comfort', 'Set the pin to a stretch you control smoothly']],
    tips: 'Strong adductors stabilize heavy squats and help protect groin tendons.',
    instructions: ['Sit back in the hip adduction machine with legs positioned comfortably against the inner pads.', 'Grip the side handles to keep your torso steady.', 'Squeeze your thighs smoothly together until the pads meet.', 'Pause 1 second, then control the pads back open to a comfortable stretch.'],
  }),
  _offlineEx({
    id: 'abductor-machine', name: 'Abductor Machine',
    primary: ['abductors'], secondary: ['glutes'],
    equipment: 'machine', force: 'push', mechanic: 'isolation', level: 'beginner',
    pattern: 'abduction', motionKey: 'legext',
    setup: 'Sit tall (or lean slightly forward) with outer knees resting against the pads and hands on the handles.',
    eccentric: 'Bring knees slowly back together over 2–3 seconds without letting the stack slam.',
    concentric: 'Drive knees outward using the outer glutes and pause 1 second at full width.',
    mistakes: [['Rocking torso back and forth to move the weight', 'Keep torso angle locked and move strictly from the hips'], ['Rushing short bouncy reps', 'Use full range with a crisp outer pause']],
    tips: 'A slight forward hinge shifts emphasis cleanly onto glute medius and upper glute fibers.',
    instructions: ['Sit in the hip abduction machine with the pads resting against the outsides of your knees.', 'Hold the side handles and keep your pelvis stable.', 'Push your knees outward smoothly as far as comfortable.', 'Hold the squeeze for 1 second, then control the return slowly.'],
  }),
  _offlineEx({
    id: 'clamshell', name: 'Clamshell',
    primary: ['abductors'], secondary: ['glutes'],
    equipment: 'bands', force: 'push', mechanic: 'isolation', level: 'beginner',
    pattern: 'abduction', motionKey: 'bridge',
    setup: 'Lie on your side with hips stacked vertically, knees bent ~45°, feet touching, optional mini-band above knees.',
    eccentric: 'Lower the top knee slowly over 2 seconds without relaxing tension completely.',
    concentric: 'Rotate the top knee upward while keeping feet together and pelvis completely still; pause 1 second.',
    mistakes: [['Rolling the top hip backward', 'Keep pelvis stacked vertically — imagine your back against a wall'], ['Lifting the top foot off the bottom foot', 'Keep heels pressed together throughout']],
    tips: 'Excellent activation drill for glute medius stability before lower-body sessions.',
    instructions: ['Lie on your side with knees bent at 45 degrees and hips stacked directly over one another.', 'Place a mini-band above your knees if desired and keep feet together.', 'Lift your top knee smoothly without letting your pelvis roll backward.', 'Pause 1 second at the top, lower slowly, and switch sides after the set.'],
  }),
  _offlineEx({
    id: 'banded-lateral-walk', name: 'Banded Lateral Walk',
    primary: ['abductors'], secondary: ['glutes', 'quads'],
    equipment: 'bands', force: 'push', mechanic: 'isolation', level: 'beginner',
    pattern: 'abduction', motionKey: 'lunge',
    setup: 'Loop a mini-band around knees or ankles, drop into a quarter athletic squat, feet hip-width with band taut.',
    eccentric: 'Bring the trailing foot in partially without ever letting the band go slack.',
    concentric: 'Step laterally with the lead foot while keeping knees tracking over toes and hips level.',
    mistakes: [['Standing upright and rocking side to side', 'Stay low in an athletic quarter squat with quiet shoulders'], ['Feet clicking together between steps', 'Keep constant band tension the entire walk']],
    tips: 'Toes pointing straight forward prevents hip flexors from taking over.',
    instructions: ['Place a mini-band just above your knees or around your ankles.', 'Sink into a slight quarter squat with toes pointing straight ahead.', 'Take controlled sideways steps while keeping tension on the band.', 'Complete equal steps in both directions without swaying your torso.'],
  }),
  _offlineEx({
    id: 'leg-extension', name: 'Leg Extension',
    primary: ['quads'], secondary: [],
    equipment: 'machine', force: 'push', mechanic: 'isolation', level: 'beginner',
    pattern: 'legmachine', motionKey: 'legext',
    setup: 'Align your knee joint with the machine pivot, set shin pad just above ankles, and grip the seat handles.',
    eccentric: 'Lower the pad smoothly over 2–3 seconds to deep knee flexion without slamming the stack.',
    concentric: 'Extend knees fully and squeeze the quads hard for 1 second at the top.',
    mistakes: [['Hips lifting off the seat', 'Pull yourself firmly down into the seat with the handles'], ['Kicking the weight up with momentum', 'Start smoothly from the bottom and pause at lockout']],
    tips: 'Directly trains the rectus femoris in full knee extension.',
    instructions: ['Adjust the backrest so your knees line up with the machine pivot axis.', 'Place the lower pad just above your ankles and grip the side handles.', 'Extend your legs smoothly until knees are straight and squeeze your quads.', 'Lower slowly over 2 to 3 seconds back to the stretched start.'],
  }),
  _offlineEx({
    id: 'lying-leg-curl', name: 'Lying Leg Curl',
    primary: ['hamstrings'], secondary: ['calves'],
    equipment: 'machine', force: 'pull', mechanic: 'isolation', level: 'beginner',
    pattern: 'legmachine', motionKey: 'legcurl',
    setup: 'Lie face down with knees just off the edge of the bench aligned with the pivot, pad above heels.',
    eccentric: 'Lower the pad over 2–3 seconds all the way to near-straight legs under control.',
    concentric: 'Curl heels smoothly toward your glutes while keeping hips pressed firmly into the pad.',
    mistakes: [['Hips popping up off the bench during the curl', 'Brace abs and push pelvis gently down into the pad'], ['Cutting out the bottom stretch', 'Control full knee extension between reps']],
    tips: 'Keeping ankles slightly plantarflexed reduces calf takeover if calves cramp.',
    instructions: ['Lie face down on the leg curl bench with knees aligned with the pivot.', 'Position the roller pad just above your heels and hold the front handles.', 'Curl your heels smoothly toward your glutes while keeping hips anchored.', 'Lower under control over 2 to 3 seconds back to nearly straight legs.'],
  }),
  _offlineEx({
    id: 'seated-leg-curl', name: 'Seated Leg Curl',
    primary: ['hamstrings'], secondary: ['calves'],
    equipment: 'machine', force: 'pull', mechanic: 'isolation', level: 'beginner',
    pattern: 'legmachine', motionKey: 'legcurl',
    setup: 'Align knees with the pivot, lock the lap pad snugly over the thighs, and start with legs extended forward.',
    eccentric: 'Control the lever forward over 2–3 seconds into a deep stretched hamstring position.',
    concentric: 'Drive heels down and under the seat as far as possible, squeezing hamstrings for 1 second.',
    mistakes: [['Lap pad too loose so thighs lift', 'Lock the thigh restraint firmly before starting'], ['Short partial curls', 'Pull all the way under the seat and return to full extension']],
    tips: 'Seated hip flexion pre-stretches the hamstrings for superior hypertrophy stimulus.',
    instructions: ['Sit tall with knees aligned with the pivot and secure the lap pad tightly over your thighs.', 'Rest the lower pad behind your ankles with legs extended.', 'Curl your heels smoothly down and back beneath the seat.', 'Pause 1 second, then return slowly to full stretch.'],
  }),
  _offlineEx({
    id: 'standing-calf-raise', name: 'Standing Calf Raise',
    primary: ['calves'], secondary: [],
    equipment: 'machine', force: 'push', mechanic: 'isolation', level: 'beginner',
    pattern: 'calf', motionKey: 'calf',
    setup: 'Place balls of feet on the platform edge with knees nearly straight (soft lock) and shoulders under pads.',
    eccentric: 'Lower heels slowly over 2–3 seconds into a deep bottom stretch and pause 1 full second.',
    concentric: 'Drive as high as possible over the big-toe ball and squeeze the calves for 1 second.',
    mistakes: [['Bouncing out of the bottom using the Achilles tendon', 'Pause 1 full second in the bottom stretch'], ['Bending knees deeply on every rep', 'Keep knees steady and nearly straight']],
    tips: 'Eliminating bottom bounce transforms calf growth and ankle strength.',
    instructions: ['Stand with the balls of your feet on a step or calf-raise platform and knees almost straight.', 'Lower your heels smoothly below platform level into a deep stretch.', 'Pause 1 full second at the bottom to remove momentum.', 'Rise as high as possible onto the balls of your feet and squeeze briefly.'],
  }),
  _offlineEx({
    id: 'seated-calf-raise', name: 'Seated Calf Raise',
    primary: ['calves'], secondary: [],
    equipment: 'machine', force: 'push', mechanic: 'isolation', level: 'beginner',
    pattern: 'calf', motionKey: 'calf',
    setup: 'Sit with knees bent 90°, balls of feet on the block, thigh pad snug just above the knees.',
    eccentric: 'Lower heels slowly over 2–3 seconds into a full stretch and hold 1 second at the bottom.',
    concentric: 'Press up smoothly onto the big toes and squeeze the lower calf (soleus) hard.',
    mistakes: [['Bouncing rapidly through half reps', 'Use full range with a dead pause at the bottom'], ['Rolling onto the outer pinkie toes', 'Press evenly through the big-toe mound']],
    tips: 'Bent-knee position biases the soleus muscle beneath the gastrocnemius.',
    instructions: ['Sit with balls of your feet on the footplate and lower the knee pad securely over your thighs.', 'Release the safety stop and lower your heels smoothly into a full stretch.', 'Pause 1 second at the bottom.', 'Press up high onto the balls of your feet, squeeze, and repeat.'],
  }),
  _offlineEx({
    id: 'single-leg-calf-raise', name: 'Single-Leg Calf Raise',
    primary: ['calves'], secondary: [],
    equipment: 'bodyweight', force: 'push', mechanic: 'isolation', level: 'beginner',
    pattern: 'calf', motionKey: 'calf',
    setup: 'Stand with the ball of one foot on a sturdy stair or plate, light fingertip balance on a wall, knee soft.',
    eccentric: 'Lower the heel slowly over 3 seconds below the edge and pause 1 second in the stretch.',
    concentric: 'Rise straight up as high as possible onto the big toe and pause 1 second at peak height.',
    mistakes: [['Using the free hand to pull yourself up', 'Touch the wall only lightly for balance'], ['Rushing the bottom transition', 'Pause 1 full second in the stretch every rep']],
    tips: 'Hold a dumbbell in the same-side hand once bodyweight reps feel smooth.',
    instructions: ['Stand on the edge of a step on one foot, resting one hand lightly on a wall for balance.', 'Lower your heel smoothly below the step into a deep calf stretch.', 'Pause 1 second at the bottom.', 'Press as high as possible onto the ball of your foot; finish all reps then switch sides.'],
  }),
  _offlineEx({
    id: 'tibialis-raise', name: 'Tibialis Raise',
    primary: ['tibialis'], secondary: ['calves'],
    equipment: 'bodyweight', force: 'pull', mechanic: 'isolation', level: 'beginner',
    pattern: 'calf', motionKey: 'calf',
    setup: 'Lean your back against a wall with heels planted 1–2 feet forward, knees straight, toes relaxed.',
    eccentric: 'Lower toes slowly toward the floor over 2 seconds without letting them rest completely.',
    concentric: 'Pull toes and forefeet straight up toward your shins as high as possible and pause 1 second.',
    mistakes: [['Bending the knees to lift the toes', 'Keep knees completely straight throughout'], ['Standing too close to the wall (too easy)', 'Walk feet slightly farther forward to increase resistance']],
    tips: 'Strengthens the anterior shin to absorb running impact and support knee health.',
    instructions: ['Stand with your back flat against a wall and walk your heels 1 to 2 feet forward.', 'Keep legs straight and pull your toes upward toward your shins.', 'Hold the peak shin contraction for 1 second.', 'Lower toes slowly under control just shy of resting on the floor.'],
  }),

  // ── Arms: Biceps, Triceps & Forearms (curl, overhead, pushdown, dip) ──
  _offlineEx({
    id: 'barbell-curl', name: 'Barbell Curl',
    primary: ['biceps'], secondary: ['forearms'],
    equipment: 'barbell', force: 'pull', mechanic: 'isolation', level: 'beginner',
    pattern: 'curl', motionKey: 'curl',
    setup: 'Stand tall holding a barbell or EZ-bar with an underhand shoulder-width grip, elbows pinned at sides.',
    eccentric: 'Lower the bar over 2–3 seconds all the way to straight arms without relaxing shoulder posture.',
    concentric: 'Curl smoothly toward the shoulders without swinging hips, squeezing biceps hard at the top.',
    mistakes: [['Swinging the torso backward to heave the bar', 'Brace glutes and lighten the load'], ['Stopping halfway down', 'Lower to full arm extension every rep']],
    tips: 'Keep wrists neutral rather than cocking them back or flexing them inward.',
    instructions: ['Stand upright holding a barbell at shoulder width with palms facing forward.', 'Pin your elbows close to your sides and brace your core.', 'Curl the bar upward toward your shoulders without leaning back.', 'Lower slowly over 2 to 3 seconds to full elbow extension.'],
  }),
  _offlineEx({
    id: 'dumbbell-bicep-curl', name: 'Dumbbell Bicep Curl',
    primary: ['biceps'], secondary: ['forearms'],
    equipment: 'dumbbell', force: 'pull', mechanic: 'isolation', level: 'beginner',
    pattern: 'curl', motionKey: 'curl',
    setup: 'Stand or sit tall with dumbbells at your sides, elbows anchored beside the ribs, chest proud.',
    eccentric: 'Lower slowly over 2–3 seconds to straight arms while resisting gravity.',
    concentric: 'Curl upward while rotating pinkies up (supinating) and squeeze the biceps at the top.',
    mistakes: [['Elbows swinging far forward on every rep', 'Keep upper arms quiet beside your torso'], ['Using hip momentum', 'Keep torso still and lower the weight if needed']],
    tips: 'Supinating the wrist as you curl engages both elbow flexion and supination functions of the biceps.',
    instructions: ['Hold a dumbbell in each hand at your sides with arms fully extended.', 'Keep elbows pinned beside your ribs as you curl the weights upward.', 'Rotate palms upward so pinkies turn slightly higher at the top and squeeze.', 'Lower smoothly back to straight arms.'],
  }),
  _offlineEx({
    id: 'dumbbell-hammer-curl', name: 'Dumbbell Hammer Curl',
    primary: ['biceps', 'forearms'], secondary: [],
    equipment: 'dumbbell', force: 'pull', mechanic: 'isolation', level: 'beginner',
    pattern: 'curl', motionKey: 'curl',
    setup: 'Stand tall holding dumbbells at your sides with a neutral palms-in (thumbs-up) grip and pinned elbows.',
    eccentric: 'Lower slowly over 2–3 seconds to full extension without letting the weights swing.',
    concentric: 'Curl weights upward keeping thumbs pointing up throughout, squeezing forearms and biceps at the top.',
    mistakes: [['Swinging shoulders to start the rep', 'Keep torso rigid and start from a dead hang'], ['Rotating wrists palm-up midway', 'Hold the neutral hammer grip from bottom to top']],
    tips: 'Neutral grip heavily recruits the brachialis and brachioradialis for thicker arms.',
    instructions: ['Stand upright holding dumbbells at your sides with palms facing your thighs.', 'Keep elbows close to your torso and wrists neutral.', 'Curl the dumbbells upward toward your shoulders with thumbs pointing up.', 'Lower under control to full arm extension.'],
  }),
  _offlineEx({
    id: 'cable-bicep-curl', name: 'Cable Bicep Curl',
    primary: ['biceps'], secondary: ['forearms'],
    equipment: 'cable', force: 'pull', mechanic: 'isolation', level: 'beginner',
    pattern: 'curl', motionKey: 'curl',
    setup: 'Attach a straight or EZ bar to a low pulley, step back slightly, stand tall with elbows pinned at sides.',
    eccentric: 'Lower smoothly over 2–3 seconds until arms straighten completely while keeping cable tension.',
    concentric: 'Curl the handle toward your shoulders and squeeze biceps for 1 second at peak flexion.',
    mistakes: [['Leaning backward on heavy weight', 'Brace glutes and abs to keep torso upright'], ['Elbows drifting behind the torso and then swinging forward', 'Anchor upper arms firmly beside the ribs']],
    tips: 'Cable line keeps steady resistance even at the very top of the curl.',
    instructions: ['Attach a bar to a low cable pulley and grasp it with an underhand grip.', 'Stand tall with elbows tucked at your sides.', 'Curl the bar smoothly upward toward your shoulders without swinging.', 'Control the lowering phase all the way to straight arms.'],
  }),
  _offlineEx({
    id: 'preacher-curl', name: 'Preacher Curl',
    primary: ['biceps'], secondary: ['forearms'],
    equipment: 'ez-bar', force: 'pull', mechanic: 'isolation', level: 'beginner',
    pattern: 'curl', motionKey: 'curl',
    setup: 'Seat armpits snugly over the top edge of the preacher pad, backs of upper arms flush, underhand grip.',
    eccentric: 'Lower the bar slowly over 3 seconds into a controlled near-full stretch without snapping elbows.',
    concentric: 'Curl smoothly up until forearms approach vertical and squeeze the biceps hard.',
    mistakes: [['Lifting elbows off the pad to cheat', 'Keep backs of upper arms glued to the pad'], ['Dropping rapidly into elbow hyperextension', 'Control the bottom inch deliberately']],
    tips: 'Pad support removes all body English for pure bicep tension.',
    instructions: ['Sit at a preacher bench with your upper arms resting flat against the angled pad.', 'Grip an EZ-bar or dumbbells with palms facing up.', 'Curl the weight smoothly upward while keeping elbows anchored to the pad.', 'Lower slowly under strict control toward full extension without bouncing.'],
  }),
  _offlineEx({
    id: 'wrist-curl', name: 'Wrist Curl',
    primary: ['forearms'], secondary: [],
    equipment: 'dumbbell', force: 'pull', mechanic: 'isolation', level: 'beginner',
    pattern: 'curl', motionKey: 'curl',
    setup: 'Sit on a bench with forearms resting flat on thighs or the bench, palms facing up, wrists extending over edge.',
    eccentric: 'Open wrists slowly downward over 2 seconds, letting the bar or bells roll smoothly toward fingertips.',
    concentric: 'Curl fingers back in and flex wrists sharply upward, squeezing the forearm flexors for 1 second.',
    mistakes: [['Lifting forearms off the support', 'Keep forearms pinned down so only wrists move'], ['Using excessive weight with tiny bounces', 'Use full wrist extension to full flexion']],
    tips: 'High-rep controlled sets build grip endurance and forearm size safely.',
    instructions: ['Sit on a bench resting your forearms on your thighs with palms facing upward and wrists past your knees.', 'Hold a dumbbell or light barbell and slowly extend your wrists downward.', 'Curl your wrists smoothly upward as high as possible.', 'Pause 1 second at the top, then lower slowly under control.'],
  }),
  _offlineEx({
    id: 'cable-triceps-pushdown', name: 'Cable Triceps Pushdown',
    primary: ['triceps'], secondary: ['forearms'],
    equipment: 'cable', force: 'push', mechanic: 'isolation', level: 'beginner',
    pattern: 'triceps', motionKey: 'pushdown',
    setup: 'Set pulley high with a straight bar, V-bar, or rope, hinge slightly forward, and pin elbows firmly at your ribs.',
    eccentric: 'Let forearms rise smoothly over 2–3 seconds until hands pass chest height with upper arms still.',
    concentric: 'Extend elbows cleanly to full lockout at your thighs and squeeze the triceps for 1 second.',
    mistakes: [['Pushing shoulders forward over the bar', 'Keep elbows glued beside the ribs — only forearms move'], ['Cutting short of full lockout', 'Finish with straight arms and a hard squeeze']],
    tips: 'With a rope attachment, split the handles slightly apart at the bottom lockout.',
    instructions: ['Attach a bar or rope to a high cable pulley and grip it with elbows pinned to your sides.', 'Start with forearms bent just past 90 degrees and core braced.', 'Press the handle straight down until your elbows lock out fully.', 'Control the handle back up smoothly without letting your upper arms drift.'],
  }),
  _offlineEx({
    id: 'dumbbell-overhead-triceps-extension', name: 'Dumbbell Overhead Triceps Extension',
    primary: ['triceps'], secondary: ['forearms', 'abs'],
    equipment: 'dumbbell', force: 'push', mechanic: 'isolation', level: 'beginner',
    pattern: 'triceps', motionKey: 'overhead',
    setup: 'Sit or stand tall holding one dumbbell overhead with both hands under the top plate, elbows pointing up and forward.',
    eccentric: 'Bend elbows slowly over 2–3 seconds to lower the weight deep behind your head for a big long-head stretch.',
    concentric: 'Extend forearms smoothly overhead to full lockout while keeping upper arms stationary.',
    mistakes: [['Elbows flaring wide out to the sides', 'Keep elbows narrow and aimed mostly forward'], ['Arching the lower back', 'Brace abs and keep ribs stacked down']],
    tips: 'Overhead arm position maximizes stretch on the long head of the triceps.',
    instructions: ['Hold one dumbbell overhead with both hands cupped under the top plate.', 'Brace your core and keep your upper arms close to your ears.', 'Lower the dumbbell slowly behind your head until elbows are deeply bent.', 'Extend your elbows smoothly back to full overhead lockout.'],
  }),
  _offlineEx({
    id: 'ez-bar-skullcrusher', name: 'EZ-Bar Skullcrusher',
    primary: ['triceps'], secondary: ['forearms'],
    equipment: 'ez-bar', force: 'push', mechanic: 'isolation', level: 'intermediate',
    pattern: 'triceps', motionKey: 'overhead',
    setup: 'Lie on a flat bench holding an EZ-bar at narrow width with upper arms angled slightly back behind vertical.',
    eccentric: 'Bend only at the elbows over 2–3 seconds to lower the bar smoothly behind the crown of your head.',
    concentric: 'Extend elbows cleanly back to lockout while maintaining the slight backward upper-arm angle.',
    mistakes: [['Elbows flaring outward', 'Keep elbows pointing steadily toward the ceiling'], ['Dropping straight onto the forehead with elbow pain', 'Angle upper arms slightly back so the bar clears behind the head']],
    tips: 'Angling upper arms slightly behind vertical keeps continuous tension on the triceps even at lockout.',
    instructions: ['Lie flat on a bench holding an EZ-bar with a narrow overhand grip.', 'Angle your upper arms slightly back toward your head.', 'Bend at the elbows to lower the bar smoothly behind the top of your head.', 'Extend your elbows back to full lockout while keeping upper arms steady.'],
  }),
  _offlineEx({
    id: 'dumbbell-floor-skullcrusher', name: 'Dumbbell Floor Skullcrusher',
    primary: ['triceps'], secondary: ['forearms'],
    equipment: 'dumbbell', force: 'push', mechanic: 'isolation', level: 'beginner',
    pattern: 'triceps', motionKey: 'overhead',
    setup: 'Lie on the floor with knees bent, holding dumbbells vertically above shoulders with palms facing each other.',
    eccentric: 'Keep upper arms vertical and lower the bells smoothly for 2–3 seconds until heads tap beside your temples/ears.',
    concentric: 'Extend forearms straight up to full triceps lockout without letting elbows drift.',
    mistakes: [['Swinging upper arms forward during extension', 'Anchor upper arms steadily in place'], ['Bouncing bells off the floor', 'Touch lightly with full control']],
    tips: 'Neutral palms-in dumbbell grip stays comfortable on wrists and elbows.',
    instructions: ['Lie on the floor with knees bent and hold dumbbells straight above your shoulders, palms facing in.', 'Keep your upper arms vertical as you bend the elbows.', 'Lower the weights smoothly beside your head until you reach a full stretch.', 'Extend elbows back to lockout, squeezing the backs of your arms.'],
  }),
  _offlineEx({
    id: 'parallel-bar-dip', name: 'Parallel Bar Dip',
    primary: ['triceps', 'chest'], secondary: ['front_delts'],
    equipment: 'bodyweight', force: 'push', mechanic: 'compound', level: 'intermediate',
    pattern: 'dip', motionKey: 'dip',
    setup: 'Support yourself on parallel bars with straight arms, shoulders depressed away from ears, legs crossed neatly.',
    eccentric: 'Lower smoothly over 2–3 seconds until elbows reach ~90° and shoulders remain packed back.',
    concentric: 'Press strongly back to full lockout without shrugging shoulders upward.',
    mistakes: [['Dropping too deep so shoulders roll forward', 'Stop around 90° elbow bend with chest proud'], ['Elbows flaring wide', 'Keep elbows tracking cleanly behind you']],
    tips: 'Stay upright to bias triceps; lean slightly forward to emphasize lower chest.',
    instructions: ['Press yourself up onto parallel dip bars with arms locked and shoulders down.', 'Bend your elbows back and lower smoothly until upper arms reach roughly parallel to the floor.', 'Keep your chest proud and shoulders pulled back at the bottom.', 'Press powerfully back up to straight arms.'],
  }),
  _offlineEx({
    id: 'bench-dip', name: 'Bench Dip',
    primary: ['triceps'], secondary: ['chest', 'front_delts'],
    equipment: 'bench', force: 'push', mechanic: 'compound', level: 'beginner',
    pattern: 'dip', motionKey: 'dip',
    setup: 'Place palms on a sturdy bench edge beside your hips, feet planted forward, chest proud, shoulders pulled back.',
    eccentric: 'Lower hips close along the bench over 2–3 seconds until elbows reach roughly 90°.',
    concentric: 'Press cleanly through the palms to full elbow extension.',
    mistakes: [['Hips drifting far forward away from the bench', 'Keep your back skimming close to the bench edge'], ['Dropping past 90° with rounded shoulders', 'Keep shoulders back and stop at comfortable depth']],
    tips: 'Bend knees to make reps easier, or extend legs straight for more challenge.',
    instructions: ['Sit on the edge of a sturdy bench with hands gripping beside your hips.', 'Walk your feet forward so hips clear the bench while keeping your back close to it.', 'Lower smoothly by bending elbows straight back to about 90 degrees.', 'Press back up to full lockout without shrugging your shoulders.'],
  }),

  // ── Core, Obliques, Grip & Neck (plank, crunch, deadbug, hollow) ──
  _offlineEx({
    id: 'forearm-plank', name: 'Forearm Plank',
    primary: ['abs'], secondary: ['obliques', 'lower_back', 'glutes'],
    equipment: 'bodyweight', force: 'static', mechanic: 'isolation', level: 'beginner',
    pattern: 'core', motionKey: 'plank',
    setup: 'Elbows directly under shoulders, forearms parallel, toes planted, legs straight, pelvis gently tucked.',
    eccentric: 'Maintain tension without letting hips dip or lower back arch as fatigue builds.',
    concentric: 'Actively pull elbows toward toes and squeeze glutes and abs together while breathing steadily.',
    mistakes: [['Hips sagging and pinching the low back', 'Tuck the tailbone slightly and squeeze glutes'], ['Piking hips high in the air', 'Hold one straight line from ears through ankles']],
    tips: 'Quality 30–45 second maximal-tension planks beat sloppy 3-minute holds.',
    instructions: ['Place forearms on the floor with elbows stacked directly beneath your shoulders.', 'Extend your legs back onto your toes into one straight line.', 'Tuck your ribs down, squeeze your glutes, and brace your abs tightly.', 'Hold the rigid line while taking steady, controlled breaths.'],
  }),
  _offlineEx({
    id: 'side-plank', name: 'Side Plank',
    primary: ['obliques'], secondary: ['abs', 'abductors', 'side_delts'],
    equipment: 'bodyweight', force: 'static', mechanic: 'isolation', level: 'beginner',
    pattern: 'core', motionKey: 'plank',
    setup: 'Lie on one side with forearm flat, elbow directly under shoulder, feet stacked or staggered.',
    eccentric: 'Resist gravity smoothly without letting the bottom hip sag toward the floor.',
    concentric: 'Drive the bottom hip high to create a straight line from ankles through shoulders and hold steady.',
    mistakes: [['Elbow placed far out in front of the shoulder', 'Stack the elbow straight underneath the shoulder joint'], ['Rolling chest downward toward the floor', 'Keep hips and shoulders stacked vertically']],
    tips: 'Drop the bottom knee to the floor to regress while learning strict alignment.',
    instructions: ['Lie on one side with your bottom elbow directly beneath your shoulder.', 'Stack your feet or stagger the top foot slightly in front for balance.', 'Lift your hips until your body forms a straight diagonal line.', 'Hold steadily while breathing, then switch sides.'],
  }),
  _offlineEx({
    id: 'copenhagen-plank', name: 'Copenhagen Plank',
    primary: ['adductors', 'obliques'], secondary: ['abs'],
    equipment: 'bench', force: 'static', mechanic: 'compound', level: 'expert',
    pattern: 'adduction', motionKey: 'plank',
    setup: 'Set up in a side plank with your top knee or ankle resting securely on a sturdy bench and bottom elbow under shoulder.',
    eccentric: 'Resist hip drop slowly while keeping the top inner thigh actively pressing down into the bench.',
    concentric: 'Lift hips and hover the bottom leg beneath the bench so body forms one rigid straight line.',
    mistakes: [['Hips sagging below neutral', 'Shorten the lever by placing the bench under the knee instead of the ankle'], ['Twisting the pelvis forward', 'Keep hips stacked vertically facing straight ahead']],
    tips: 'Start with knee-supported holds for 15–20 seconds per side before progressing to the ankle.',
    instructions: ['Lie on your side perpendicular to a bench with bottom elbow under your shoulder.', 'Place your top inner knee or inner ankle on top of the bench.', 'Press down with the top leg to lift your hips and bottom leg into a straight side plank.', 'Hold steadily for time, lower with control, and switch sides.'],
  }),
  _offlineEx({
    id: 'pallof-press', name: 'Pallof Press',
    primary: ['obliques', 'abs'], secondary: ['glutes'],
    equipment: 'cable', force: 'static', mechanic: 'isolation', level: 'beginner',
    pattern: 'core', motionKey: 'plank',
    setup: 'Stand sideways to a chest-height cable or band, feet shoulder-width, knees soft, handle held at your sternum.',
    eccentric: 'Return hands smoothly back to your sternum over 2 seconds without letting torso twist.',
    concentric: 'Press hands straight out in front of your chest to straight arms, resisting rotation for 1–2 seconds.',
    mistakes: [['Letting the cable pull your hands off center', 'Keep hands directly in line with your breastbone'], ['Standing with locked stiff knees', 'Keep an athletic soft-knee stance with glutes braced']],
    tips: 'Pure anti-rotation core stability that carries directly into heavy compounds.',
    instructions: ['Set a cable or band to chest height and stand sideways to the anchor.', 'Hold the handle with both hands against your sternum and brace your core.', 'Press the handle straight out in front of you until arms are fully extended.', 'Hold 1 to 2 seconds resisting any twist, return slowly, and repeat both sides.'],
  }),
  _offlineEx({
    id: 'farmer-carry', name: 'Farmer Carry',
    primary: ['forearms', 'traps'], secondary: ['abs', 'obliques', 'glutes'],
    equipment: 'dumbbell', force: 'static', mechanic: 'compound', level: 'beginner',
    pattern: 'general', motionKey: 'plank',
    setup: 'Deadlift heavy dumbbells or kettlebells cleanly to your sides, chest proud, shoulders packed down, abs braced.',
    eccentric: 'Maintain quiet shoulders and upright posture as fatigue sets in across the walk.',
    concentric: 'Take crisp, brisk, short steps forward without waddling side to side.',
    mistakes: [['Rounding shoulders forward under load', 'Pull shoulder blades gently back and down'], ['Leaning side to side with each stride', 'Brace obliques and take shorter, tighter steps']],
    tips: 'Loaded carries train grip, traps, and walking core stability simultaneously.',
    instructions: ['Pick up a heavy pair of dumbbells or kettlebells with a flat back.', 'Stand tall with shoulders packed down and core braced tightly.', 'Walk forward with quick, controlled steps for distance or time.', 'Hinge smoothly to set the weights down under control.'],
  }),
  _offlineEx({
    id: 'bodyweight-crunch', name: 'Bodyweight Crunch',
    primary: ['abs'], secondary: ['obliques'],
    equipment: 'bodyweight', force: 'pull', mechanic: 'isolation', level: 'beginner',
    pattern: 'core', motionKey: 'crunch',
    setup: 'Lie supine with knees bent, feet flat, lower back gently pressed into the mat, fingertips resting lightly by temples.',
    eccentric: 'Unroll your upper back slowly to the floor over 2–3 seconds while keeping tension on the abs.',
    concentric: 'Exhale forcefully as you curl ribs down toward your pelvis, lifting shoulder blades clear of the floor.',
    mistakes: [['Pulling on the neck with interlaced fingers', 'Keep hands light by temples or crossed over chest'], ['Jerking all the way upright with hip flexors', 'Focus on curling the upper spine smoothly']],
    tips: 'A full exhale at the top deepens rectus abdominis contraction.',
    instructions: ['Lie on your back with knees bent, feet flat, and hands lightly behind your ears or across your chest.', 'Press your lower back gently into the floor.', 'Exhale and curl your ribs toward your pelvis so shoulder blades lift off the mat.', 'Pause 1 second at the top, then lower slowly under control.'],
  }),
  _offlineEx({
    id: 'cable-crunch', name: 'Cable Crunch',
    primary: ['abs'], secondary: ['obliques'],
    equipment: 'cable', force: 'pull', mechanic: 'isolation', level: 'intermediate',
    pattern: 'core', motionKey: 'crunch',
    setup: 'Kneel facing a high pulley holding a rope beside your temples, hips stacked over knees and locked in place.',
    eccentric: 'Extend your upper spine smoothly upward over 2–3 seconds without sitting hips back to your heels.',
    concentric: 'Exhale and flex your spine tightly, curling elbows down toward your thighs using strictly the abs.',
    mistakes: [['Hinging back and forth at the hips', 'Lock hips stationary so all motion comes from spinal flexion'], ['Pulling downward with the arms', 'Keep rope anchored beside your ears the whole set']],
    tips: 'Allows true progressive overload for abdominal hypertrophy.',
    instructions: ['Attach a rope to a high cable pulley and kneel comfortably in front of the stack.', 'Hold the rope ends beside your head and lock your hips stationary over your knees.', 'Exhale and curl your ribcage down toward your pelvis, rounding your upper spine.', 'Pause at peak contraction, then return slowly under tension.'],
  }),
  _offlineEx({
    id: 'russian-twist', name: 'Russian Twist',
    primary: ['obliques'], secondary: ['abs'],
    equipment: 'bodyweight', force: 'pull', mechanic: 'isolation', level: 'beginner',
    pattern: 'core', motionKey: 'crunch',
    setup: 'Sit tall with knees bent, heels lightly grounded (or hovering for harder reps), torso leaned back ~45° with neutral spine.',
    eccentric: 'Control the rotation back across center without slumping the chest.',
    concentric: 'Rotate your ribcage smoothly side to side, leading with the shoulders rather than just tapping hands.',
    mistakes: [['Slumping the lower back into a rounded C-shape', 'Keep chest proud and spine long at a 45° angle'], ['Flailing arms without rotating the torso', 'Turn your entire ribcage smoothly with control']],
    tips: 'Hold a light plate or dumbbell at chest height once bodyweight reps stay crisp.',
    instructions: ['Sit on the floor with knees bent and lean back roughly 45 degrees with a tall spine.', 'Keep heels grounded for control or lift feet slightly for extra challenge.', 'Rotate your torso smoothly to one side, pausing briefly as obliques contract.', 'Rotate evenly to the opposite side without losing chest posture.'],
  }),
  _offlineEx({
    id: 'dead-bug', name: 'Dead Bug',
    primary: ['abs'], secondary: ['obliques'],
    equipment: 'bodyweight', force: 'static', mechanic: 'isolation', level: 'beginner',
    pattern: 'core', motionKey: 'deadbug',
    setup: 'Lie supine with arms vertical over shoulders, hips and knees bent 90°, lower back pressed flat into the floor.',
    eccentric: 'Exhale and slowly extend opposite arm and leg over 3 seconds only as far as your lower back stays flat.',
    concentric: 'Draw arm and knee smoothly back to the vertical start position while maintaining abdominal pressure.',
    mistakes: [['Lower back arching off the mat', 'Shorten the leg extension angle until low back stays glued down'], ['Rushing limbs back and forth', 'Move deliberately with slow exhales on each reach']],
    tips: 'Zero-equipment gold standard for lumbar stability and deep core control.',
    instructions: ['Lie on your back with arms reaching straight to the ceiling and knees bent 90 degrees over your hips.', 'Press your lower back firmly into the floor by bracing your abs.', 'Slowly lower one leg and the opposite arm toward the floor while keeping your back flat.', 'Return smoothly to center and repeat on the opposite diagonal.'],
  }),
  _offlineEx({
    id: 'lying-leg-raise', name: 'Lying Leg Raise',
    primary: ['abs'], secondary: ['obliques', 'quads'],
    equipment: 'bodyweight', force: 'pull', mechanic: 'isolation', level: 'beginner',
    pattern: 'core', motionKey: 'deadbug',
    setup: 'Lie flat on your back with legs extended, hands beside hips, pelvis tucked slightly so lower back hugs the floor.',
    eccentric: 'Lower legs slowly over 3 seconds and stop just above the point where your lower back begins to lift.',
    concentric: 'Raise legs smoothly back up toward vertical and curl the pelvis gently off the mat at the top.',
    mistakes: [['Lower back arching heavily at the bottom', 'Stop higher off the floor or bend knees slightly'], ['Swinging legs fast with momentum', 'Keep every inch slow and controlled']],
    tips: 'Curling the tailbone slightly off the floor at the top shifts focus from hip flexors to lower abs.',
    instructions: ['Lie flat on your back with legs straight and palms pressed beside your hips.', 'Press your lower back into the floor and brace your core.', 'Lift both legs smoothly toward vertical, curling your pelvis slightly at the top.', 'Lower legs slowly over 2 to 3 seconds without letting your lower back arch.'],
  }),
  _offlineEx({
    id: 'hanging-leg-raise', name: 'Hanging Leg Raise',
    primary: ['abs'], secondary: ['obliques', 'forearms'],
    equipment: 'pullup_bar', force: 'pull', mechanic: 'compound', level: 'intermediate',
    pattern: 'core', motionKey: 'deadbug',
    setup: 'Hang from a pull-up bar with active shoulders and zero body swing, legs straight or knees slightly bent.',
    eccentric: 'Lower legs slowly over 2–3 seconds to vertical without kicking backward.',
    concentric: 'Curl pelvis upward toward your ribs as you raise legs to parallel or higher.',
    mistakes: [['Swinging back and forth like a pendulum', 'Pause briefly at the bottom to kill any swing'], ['Only lifting legs without curling the pelvis', 'Tuck the pelvis upward so the abs flex the spine']],
    tips: 'Start with hanging knee raises and progress to straight legs as control improves.',
    instructions: ['Hang from a pull-up bar with shoulders gently engaged and body still.', 'Brace your abs and raise your legs while curling your pelvis upward.', 'Pause briefly once legs reach hip height or higher.', 'Lower smoothly under control back to a quiet hang.'],
  }),
  _offlineEx({
    id: 'hollow-body-hold', name: 'Hollow Body Hold',
    primary: ['abs'], secondary: ['obliques', 'quads'],
    equipment: 'bodyweight', force: 'static', mechanic: 'isolation', level: 'intermediate',
    pattern: 'core', motionKey: 'hollow',
    setup: 'Lie supine, press lower back hard into the mat, curl shoulder blades slightly up, extend arms overhead and legs long.',
    eccentric: 'Hold a continuous banana-shaped curve without letting the low back peel off the floor.',
    concentric: 'Draw ribs toward hips, point toes, and breathe shallow steady breaths under full tension.',
    mistakes: [['Gap forming under the lower back', 'Raise legs higher or tuck one knee until the low back stays pinned'], ['Holding breath until dizzy', 'Keep short controlled breaths while bracing']],
    tips: 'Foundational gymnastics brace that directly improves pull-ups, handstands, and overhead presses.',
    instructions: ['Lie on your back and press your lower back flat into the floor.', 'Lift your shoulder blades slightly and extend arms overhead by your ears.', 'Extend your legs straight and hover heels just above the floor while keeping your low back glued down.', 'Hold the tight curved shape for time while breathing steadily.'],
  }),
  _offlineEx({
    id: 'lying-neck-flexion', name: 'Lying Neck Flexion',
    primary: ['neck'], secondary: ['traps'],
    equipment: 'bodyweight', force: 'pull', mechanic: 'isolation', level: 'beginner',
    pattern: 'general', motionKey: 'crunch',
    setup: 'Lie supine with shoulders flat on a bench or mat and head resting comfortably in neutral alignment.',
    eccentric: 'Lower your head slowly back over 2–3 seconds without dropping abruptly into hyperextension.',
    concentric: 'Tuck your chin gently and curl your chin smoothly toward your upper chest, pausing 1 second.',
    mistakes: [['Jerking the head forward quickly', 'Use ultra-smooth, controlled reps with zero momentum'], ['Lifting shoulders off the surface', 'Keep upper back relaxed flat against the mat']],
    tips: 'Always build neck resilience gradually with high-control bodyweight reps before adding light load.',
    instructions: ['Lie flat on your back on a mat or bench with your head in neutral alignment.', 'Gently tuck your chin and curl your head smoothly toward your chest.', 'Pause 1 second at the top while keeping shoulders flat.', 'Lower your head slowly back to neutral over 2 to 3 seconds.'],
  }),
];

// ── NAME NORMALIZATION, INDEXING & MERGE ──────────────────────
const _PLURAL_NORM_RULES = [
  [/\bflyes\b|\bflies\b/g, 'fly'],
  [/\braises\b/g, 'raise'],
  [/\bcurls\b/g, 'curl'],
  [/\brows\b/g, 'row'],
  [/\bsquats\b/g, 'squat'],
  [/\blunges\b/g, 'lunge'],
  [/\bbridges\b/g, 'bridge'],
  [/\bdips\b/g, 'dip'],
  [/\bpresses\b/g, 'press'],
  [/\bextensions\b/g, 'extension'],
  [/\bcrunches\b/g, 'crunch'],
  [/\bplanks\b/g, 'plank'],
  [/\bpulldowns\b/g, 'pulldown'],
  [/\bpushdowns\b/g, 'pushdown'],
  [/\bskullcrushers\b/g, 'skullcrusher'],
  [/\bshrugs\b/g, 'shrug'],
  [/\bdeadlifts\b/g, 'deadlift'],
  [/\bthrusts\b/g, 'thrust'],
  [/\bpulls\b/g, 'pull'],
  [/\bpush ups\b|\bpushups\b/g, 'push up'],
  [/\bpull ups\b|\bpullups\b/g, 'pull up'],
  [/\bchin ups\b|\bchinups\b/g, 'chin up'],
  [/\bstep ups\b|\bstepups\b/g, 'step up'],
  [/\bsit ups\b|\bsitups\b/g, 'sit up'],
  [/\bface pulls\b/g, 'face pull'],
];

function _normalizeExerciseKey(name) {
  return String(name || '')
    .toLowerCase()
    .replace(/\s*\([a-z]+\d+\)\s*$/i, '')
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
}

function _canonicalExerciseKey(name) {
  let key = _normalizeExerciseKey(name)
    .replace(/\bdb\b/g, 'dumbbell')
    .replace(/\bbb\b/g, 'barbell')
    .replace(/\bkb\b/g, 'kettlebell')
    .replace(/\bez\s+bar\b|\be\s+z\s+bar\b/g, 'ez bar');
  for (const [re, rep] of _PLURAL_NORM_RULES) {
    key = key.replace(re, rep);
  }
  return key.replace(/\s+/g, ' ').trim();
}

let _exerciseDbState = {
  onlineRaw: [],
  merged: [],
  exactMap: new Map(),
  canonicalMap: new Map(),
  syncedAt: null,
  hydrated: false,
  error: null,
};

function _mergeCatalog(onlineItems) {
  const validOnline = Array.isArray(onlineItems) ? onlineItems.filter(x => x && typeof x === 'object' && x.name) : [];
  const merged = [];
  const exactMap = new Map();
  const canonicalMap = new Map();
  const usedIds = new Set();

  // 1. Seed curated offline exercises first
  for (const off of OFFLINE_EXERCISES) {
    const copy = {
      ...off,
      primary: off.primary.slice(),
      secondary: off.secondary.slice(),
      mistakes: off.mistakes.map(m => [m[0], m[1]]),
      instructions: off.instructions.slice(),
      source: 'offline',
    };
    const idx = merged.length;
    merged.push(copy);
    usedIds.add(copy.id);
    const ek = _normalizeExerciseKey(copy.name);
    const ck = _canonicalExerciseKey(copy.name);
    if (ek && !exactMap.has(ek)) exactMap.set(ek, idx);
    if (ck && !canonicalMap.has(ck)) canonicalMap.set(ck, idx);
  }

  // 2. Merge / deduplicate online entries: preserve curated offline 3-phase cues while enriching metadata/instructions
  for (const on of validOnline) {
    const ek = _normalizeExerciseKey(on.name);
    const ck = _canonicalExerciseKey(on.name);
    if (!ek) continue;

    const existingIdx = exactMap.has(ek) ? exactMap.get(ek) : (canonicalMap.has(ck) ? canonicalMap.get(ck) : -1);
    if (existingIdx >= 0) {
      const target = merged[existingIdx];
      if (target.source === 'offline') {
        if (!target.equipment && on.equipment) target.equipment = on.equipment;
        if (!target.force && on.force) target.force = on.force;
        if (!target.mechanic && on.mechanic) target.mechanic = on.mechanic;
        if (!target.level && on.level) target.level = on.level;
        if (Array.isArray(on.instructions) && on.instructions.length > target.instructions.length) {
          target.instructions = on.instructions.slice(0, 8);
        }
      }
      continue;
    }

    let id = on.id || _slugifyId(on.name) || `online-${merged.length}`;
    if (usedIds.has(id)) id = `online-${id}`;
    while (usedIds.has(id)) id = `${id}-${merged.length}`;
    usedIds.add(id);

    const entry = {
      id,
      name: on.name,
      primary: Array.isArray(on.primary) ? on.primary.slice(0, 4) : ['abs'],
      secondary: Array.isArray(on.secondary) ? on.secondary.slice(0, 4) : [],
      equipment: on.equipment || 'bodyweight',
      force: on.force || null,
      mechanic: on.mechanic || null,
      level: on.level || 'intermediate',
      pattern: on.pattern || 'general',
      motionKey: on.motionKey || 'squat',
      setup: on.setup,
      eccentric: on.eccentric,
      concentric: on.concentric,
      mistakes: Array.isArray(on.mistakes) ? on.mistakes.slice(0, 4).map(m => [m[0], m[1]]) : [],
      tips: on.tips || '',
      instructions: Array.isArray(on.instructions) ? on.instructions.slice(0, 8) : [],
      source: 'online',
    };
    const idx = merged.length;
    merged.push(entry);
    exactMap.set(ek, idx);
    if (ck && !canonicalMap.has(ck)) canonicalMap.set(ck, idx);
  }

  _exerciseDbState.onlineRaw = validOnline;
  _exerciseDbState.merged = merged;
  _exerciseDbState.exactMap = exactMap;
  _exerciseDbState.canonicalMap = canonicalMap;
}

// Initialize immediately with OFFLINE_EXERCISES so search/lookup work synchronously offline
_mergeCatalog([]);

// ── INDEXEDDB CACHE HELPERS ───────────────────────────────────
let _exerciseDbIdbPromise = null;
let _exerciseDbIdbUnavailable = false;

function _openExerciseDbIDB() {
  if (_exerciseDbIdbUnavailable || typeof indexedDB === 'undefined') return Promise.resolve(null);
  if (_exerciseDbIdbPromise) return _exerciseDbIdbPromise;
  _exerciseDbIdbPromise = new Promise(resolve => {
    try {
      const req = indexedDB.open(EXERCISE_DB_IDB_NAME, EXERCISE_DB_IDB_VERSION);
      req.onupgradeneeded = event => {
        try {
          const db = event.target.result;
          if (!db.objectStoreNames.contains(EXERCISE_DB_IDB_STORE)) {
            db.createObjectStore(EXERCISE_DB_IDB_STORE);
          }
        } catch (_) {}
      };
      req.onblocked = () => {
        _exerciseDbIdbPromise = null;
        resolve(null);
      };
      req.onsuccess = event => {
        const db = event.target.result;
        db.onversionchange = () => {
          try { db.close(); } catch (_) {}
          _exerciseDbIdbPromise = null;
        };
        db.onclose = () => {
          _exerciseDbIdbPromise = null;
        };
        resolve(db);
      };
      req.onerror = () => {
        _exerciseDbIdbUnavailable = true;
        _exerciseDbIdbPromise = null;
        resolve(null);
      };
    } catch (_) {
      _exerciseDbIdbUnavailable = true;
      _exerciseDbIdbPromise = null;
      resolve(null);
    }
  });
  return _exerciseDbIdbPromise;
}

async function _readExerciseDbIDB() {
  const db = await _openExerciseDbIDB();
  if (!db) return null;
  return new Promise(resolve => {
    try {
      const tx = db.transaction(EXERCISE_DB_IDB_STORE, 'readonly');
      const store = tx.objectStore(EXERCISE_DB_IDB_STORE);
      const req = store.get(EXERCISE_DB_IDB_KEY);
      let result = null;
      req.onsuccess = () => { result = req.result || null; };
      tx.oncomplete = () => resolve(result);
      tx.onerror = () => resolve(null);
      tx.onabort = () => resolve(null);
    } catch (_) {
      resolve(null);
    }
  });
}

async function _writeExerciseDbIDB(payload) {
  const db = await _openExerciseDbIDB();
  if (!db) return false;
  return new Promise(resolve => {
    try {
      const tx = db.transaction(EXERCISE_DB_IDB_STORE, 'readwrite');
      const store = tx.objectStore(EXERCISE_DB_IDB_STORE);
      store.put(payload, EXERCISE_DB_IDB_KEY);
      tx.oncomplete = () => resolve(true);
      tx.onerror = () => resolve(false);
      tx.onabort = () => resolve(false);
    } catch (_) {
      resolve(false);
    }
  });
}

// ── PUBLIC LIBRARY, SYNC & SEARCH APIS ────────────────────────
function getExerciseLibrary() {
  return _exerciseDbState.merged.slice();
}

function getExerciseDbStatus() {
  const offlineCount = OFFLINE_EXERCISES.length;
  const totalCount = _exerciseDbState.merged.length;
  const onlineCount = Math.max(0, totalCount - offlineCount);
  return {
    offlineCount,
    onlineCount,
    totalCount,
    syncedAt: _exerciseDbState.syncedAt,
    hydrated: _exerciseDbState.hydrated,
    error: _exerciseDbState.error,
  };
}

function findLibraryExerciseByName(name) {
  const ek = _normalizeExerciseKey(name);
  if (!ek) return null;
  if (_exerciseDbState.exactMap.has(ek)) {
    return _exerciseDbState.merged[_exerciseDbState.exactMap.get(ek)] || null;
  }
  const ck = _canonicalExerciseKey(name);
  if (ck && _exerciseDbState.canonicalMap.has(ck)) {
    return _exerciseDbState.merged[_exerciseDbState.canonicalMap.get(ck)] || null;
  }
  return null;
}

function searchExerciseLibrary({ query = '', muscle = '', equipment = '', limit = 50 } = {}) {
  const qNorm = _normalizeExerciseKey(query);
  const qCanon = _canonicalExerciseKey(query);
  const qTokens = qCanon ? qCanon.split(' ').filter(Boolean) : [];
  const rawTokens = qNorm ? qNorm.split(' ').filter(Boolean) : [];

  const muscleFilter = _trimStr(muscle, 60).toLowerCase();
  const hasMuscleFilter = Boolean(muscleFilter && muscleFilter !== 'all');
  const targetMuscles = hasMuscleFilter ? normalizeMuscleIds(muscleFilter) : [];
  if (hasMuscleFilter && !targetMuscles.length) return [];

  const equipFilter = _trimStr(equipment, 60).toLowerCase();
  const targetEquip = (equipFilter && equipFilter !== 'all')
    ? normalizeEquipment(equipFilter)
    : '';

  const maxResults = Number.isFinite(Number(limit)) && Number(limit) > 0
    ? Math.floor(Number(limit))
    : 50;

  const muscleNamesObj = (typeof MUSCLE_NAMES === 'object' && MUSCLE_NAMES) ? MUSCLE_NAMES : {};
  const scored = [];

  for (const item of _exerciseDbState.merged) {
    let score = item.source === 'offline' ? 2 : 0;

    if (targetEquip && normalizeEquipment(item.equipment) !== targetEquip) {
      continue;
    }

    if (targetMuscles.length) {
      const hitPrimary = targetMuscles.some(m => item.primary.includes(m));
      const hitSecondary = targetMuscles.some(m => item.secondary.includes(m));
      if (!hitPrimary && !hitSecondary) continue;
      score += hitPrimary ? 25 : 10;
    }

    if (qTokens.length) {
      const nameNorm = _normalizeExerciseKey(item.name);
      const nameCanon = _canonicalExerciseKey(item.name);
      const muscleText = [...item.primary, ...item.secondary]
        .map(m => `${m} ${muscleNamesObj[m] || ''}`)
        .join(' ')
        .toLowerCase();
      const hay = `${nameNorm} ${nameCanon} ${item.equipment || ''} ${item.pattern || ''} ${item.level || ''} ${item.force || ''} ${item.mechanic || ''} ${muscleText}`;
      const allMatched = qTokens.every((tok, idx) => hay.includes(tok) || (rawTokens[idx] && hay.includes(rawTokens[idx])));
      if (!allMatched) continue;

      if (nameNorm === qNorm || nameCanon === qCanon) score += 100;
      else if (nameNorm.startsWith(qNorm) || nameCanon.startsWith(qCanon)) score += 50;
      else if (nameNorm.includes(qNorm) || nameCanon.includes(qCanon)) score += 30;
      else score += 15;
    }

    scored.push({ item, score });
  }

  scored.sort((a, b) => (b.score - a.score) || a.item.name.localeCompare(b.item.name));
  return scored.slice(0, maxResults).map(x => x.item);
}

let _exerciseDbHydratePromise = null;

async function hydrateExerciseDbFromIDB() {
  if (_exerciseDbHydratePromise) return _exerciseDbHydratePromise;
  _exerciseDbHydratePromise = (async () => {
    try {
      const cached = await _readExerciseDbIDB();
      _exerciseDbState.hydrated = true;
      if (cached && Array.isArray(cached.items) && cached.items.length) {
        const restored = [];
        for (const raw of cached.items) {
          if (!raw || typeof raw !== 'object' || !raw.name) continue;
          const clean = sanitizeFormGuideData({ ...raw, source: 'online' }, raw.name, '');
          if (!clean) continue;
          restored.push({
            id: _slugifyId(raw.id || raw.name) || _slugifyId(raw.name) || 'exercise',
            name: _trimStr(raw.name, 120),
            primary: clean.primary,
            secondary: clean.secondary,
            equipment: clean.equipment || 'bodyweight',
            force: clean.force,
            mechanic: clean.mechanic,
            level: clean.level || 'intermediate',
            pattern: clean.pattern,
            motionKey: clean.motionKey,
            setup: clean.setup,
            eccentric: clean.eccentric,
            concentric: clean.concentric,
            mistakes: clean.mistakes,
            tips: clean.tips,
            instructions: clean.instructions,
            source: 'online',
          });
        }
        _exerciseDbState.syncedAt = typeof cached.syncedAt === 'string' ? cached.syncedAt : null;
        _mergeCatalog(restored);
      }
    } catch (_) {
      _exerciseDbState.hydrated = true;
    } finally {
      _exerciseDbHydratePromise = null;
    }
    return getExerciseDbStatus();
  })();
  return _exerciseDbHydratePromise;
}

async function syncOnlineExerciseDb({ force = false, fetchImpl } = {}) {
  if (!_exerciseDbState.hydrated && typeof indexedDB !== 'undefined') {
    await hydrateExerciseDbFromIDB();
  }

  if (!force && _exerciseDbState.syncedAt && _exerciseDbState.onlineRaw.length > 0) {
    const ageMs = Date.now() - Date.parse(_exerciseDbState.syncedAt);
    if (Number.isFinite(ageMs) && ageMs >= 0 && ageMs < EXERCISE_DB_SYNC_TTL_MS) {
      const st = getExerciseDbStatus();
      return {
        ok: true,
        offlineCount: st.offlineCount,
        onlineCount: st.onlineCount,
        totalCount: st.totalCount,
        syncedAt: st.syncedAt,
        error: null,
      };
    }
  }

  const fetcher = typeof fetchImpl === 'function'
    ? fetchImpl
    : (typeof fetch === 'function' ? fetch : null);

  if (!fetcher) {
    const errMsg = 'Fetch API unavailable';
    _exerciseDbState.error = errMsg;
    const st = getExerciseDbStatus();
    return {
      ok: false,
      offlineCount: st.offlineCount,
      onlineCount: st.onlineCount,
      totalCount: st.totalCount,
      syncedAt: st.syncedAt,
      error: errMsg,
    };
  }

  let lastError = 'Failed to fetch online exercise database';
  for (const url of EXERCISE_DB_URLS) {
    try {
      const res = await fetcher(url);
      if (!res || !res.ok) {
        lastError = `HTTP ${res && res.status ? res.status : 'error'} from ${url}`;
        continue;
      }
      const data = await res.json();
      if (!Array.isArray(data) || !data.length) {
        lastError = `Invalid exercise payload from ${url}`;
        continue;
      }
      const normalized = [];
      for (const item of data) {
        const clean = normalizeFreeExerciseDbItem(item);
        if (clean) normalized.push(clean);
      }
      if (!normalized.length) {
        lastError = `No valid exercises parsed from ${url}`;
        continue;
      }

      const syncedAt = new Date().toISOString();
      _exerciseDbState.syncedAt = syncedAt;
      _exerciseDbState.error = null;
      _mergeCatalog(normalized);

      await _writeExerciseDbIDB({
        version: EXERCISE_DB_IDB_VERSION,
        syncedAt,
        items: normalized,
      });

      const st = getExerciseDbStatus();
      return {
        ok: true,
        offlineCount: st.offlineCount,
        onlineCount: st.onlineCount,
        totalCount: st.totalCount,
        syncedAt,
        error: null,
      };
    } catch (err) {
      lastError = err && err.message ? String(err.message) : String(err);
    }
  }

  _exerciseDbState.error = lastError;
  const st = getExerciseDbStatus();
  return {
    ok: false,
    offlineCount: st.offlineCount,
    onlineCount: st.onlineCount,
    totalCount: st.totalCount,
    syncedAt: st.syncedAt,
    error: lastError,
  };
}

// Hydrate cached online entries safely at boot when IndexedDB is present
if (typeof indexedDB !== 'undefined') {
  hydrateExerciseDbFromIDB();
}
