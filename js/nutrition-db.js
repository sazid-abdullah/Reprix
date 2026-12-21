// == OFFLINE-FIRST + ONLINE NUTRITION DATABASE & INGREDIENT EVALUATION PIPELINE ==
// Local-first food composition catalog (100+ Bangladeshi & global staples with full macros +
// all 15 Reprix micronutrients), recipe measure-to-grams parser, offline evaluation engine,
// and IndexedDB-cached Open Food Facts + TheMealDB providers.

const NUTRITION_MICRO_KEYS = [
  'fiber_g',
  'sodium_mg',
  'potassium_mg',
  'calcium_mg',
  'iron_mg',
  'magnesium_mg',
  'zinc_mg',
  'phosphorus_mg',
  'folate_mcg',
  'vitamin_a_mcg',
  'vitamin_c_mg',
  'vitamin_d_mcg',
  'vitamin_e_mg',
  'vitamin_k_mcg',
  'vitamin_b12_mcg',
];

const MEALDB_API_BASE = 'https://www.themealdb.com/api/json/v1/1';
const OFF_SEARCH_URL = 'https://world.openfoodfacts.org/cgi/search.pl';
const OFF_PRODUCT_URL = 'https://world.openfoodfacts.org/api/v2/product';

const NUTRITION_DB_IDB_NAME = 'reprix_nutrition_db';
const NUTRITION_DB_IDB_VERSION = 1;
const NUTRITION_DB_FOODS_STORE = 'foods';
const NUTRITION_DB_RECIPES_STORE = 'recipes';

// -- INTERNAL SANITIZATION & STRING HELPERS -----------------------------------

function _ndbTrimStr(val, maxLen = 200) {
  if (val == null) return '';
  return String(val).replace(/\s+/g, ' ').trim().slice(0, maxLen);
}

function _ndbSlugify(val) {
  return String(val || '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 80);
}

function _ndbRound(val, decimals = 1) {
  if (!Number.isFinite(val)) return 0;
  const factor = Math.pow(10, decimals);
  const rounded = Math.round((val + Number.EPSILON) * factor) / factor;
  return rounded === 0 ? 0 : rounded;
}

function _ndbCleanNum(val, decimals = 1) {
  if (val === null || val === undefined || val === '' || typeof val === 'boolean' || typeof val === 'symbol') {
    return 0;
  }
  const num = Number(val);
  if (!Number.isFinite(num) || num < 0) return 0;
  return _ndbRound(num, decimals);
}

function _ndbValidNonNeg(val) {
  if (val === null || val === undefined || val === '' || typeof val === 'boolean' || typeof val === 'symbol') {
    return null;
  }
  const num = Number(val);
  return Number.isFinite(num) && num >= 0 ? num : null;
}

function _ndbSanitizeHttpsUrl(raw) {
  if (typeof raw !== 'string') return '';
  const trimmed = raw.trim();
  if (!trimmed || trimmed.length > 500) return '';
  if (!/^https:\/\//i.test(trimmed)) return '';
  if (typeof URL === 'function') {
    try {
      const parsed = new URL(trimmed);
      if (parsed.protocol !== 'https:') return '';
      return parsed.href;
    } catch (_) {
      return '';
    }
  }
  return /^https:\/\/[a-z0-9.-]+(?::\d+)?(?:\/[^\s"'<>]*)?$/i.test(trimmed) ? trimmed : '';
}

function createEmptyMicros() {
  const out = {};
  for (const key of NUTRITION_MICRO_KEYS) {
    out[key] = 0;
  }
  return out;
}

function sanitizeNutritionTotals(raw) {
  const micros = createEmptyMicros();
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    return { grams: 0, kcal: 0, protein: 0, carbs: 0, fat: 0, micros };
  }
  const srcMicros = (raw.micros && typeof raw.micros === 'object' && !Array.isArray(raw.micros))
    ? raw.micros
    : null;
  for (const key of NUTRITION_MICRO_KEYS) {
    const rawVal = srcMicros ? srcMicros[key] : raw[key];
    micros[key] = _ndbCleanNum(rawVal, 2);
  }
  const kcalRaw = raw.kcal !== undefined ? raw.kcal : raw.calories;
  return {
    grams: _ndbCleanNum(raw.grams, 1),
    kcal: _ndbCleanNum(kcalRaw, 1),
    protein: _ndbCleanNum(raw.protein, 1),
    carbs: _ndbCleanNum(raw.carbs, 1),
    fat: _ndbCleanNum(raw.fat, 1),
    micros,
  };
}

// -- OFFLINE FOOD CATALOG (103 BANGLADESHI & GLOBAL STAPLES, PER 100G) --------

function _ndbM(
  fiber_g, sodium_mg, potassium_mg, calcium_mg, iron_mg,
  magnesium_mg, zinc_mg, phosphorus_mg, folate_mcg, vitamin_a_mcg,
  vitamin_c_mg, vitamin_d_mcg, vitamin_e_mg, vitamin_k_mcg, vitamin_b12_mcg
) {
  return {
    fiber_g, sodium_mg, potassium_mg, calcium_mg, iron_mg,
    magnesium_mg, zinc_mg, phosphorus_mg, folate_mcg, vitamin_a_mcg,
    vitamin_c_mg, vitamin_d_mcg, vitamin_e_mg, vitamin_k_mcg, vitamin_b12_mcg,
  };
}

function _ndbFood(id, name, aliases, country, category, kcal, protein, carbs, fat, unitGrams, micros) {
  return {
    id,
    name,
    aliases: Array.isArray(aliases) ? aliases : [],
    country: country === 'BD' ? 'BD' : 'INT',
    category,
    kcal,
    protein,
    carbs,
    fat,
    unitGrams,
    micros,
    source: 'offline',
  };
}

const OFFLINE_FOODS = [
  // -- Grains & Starches (BD & Global) --
  _ndbFood('basmati-rice', 'Basmati Rice (Cooked)',
    ['basmati rice', 'cooked basmati rice', 'basmati', 'long grain basmati'],
    'BD', 'grain', 130, 2.7, 28.2, 0.3, 160,
    _ndbM(0.4, 1, 35, 10, 0.4, 12, 0.5, 43, 8, 0, 0, 0, 0.04, 0, 0)),
  _ndbFood('steamed-white-rice', 'Steamed White Rice',
    ['white rice', 'rice', 'steamed rice', 'steamed white rice', 'bhat', 'sada bhat', 'cooked rice', 'boiled rice', 'parboiled rice', 'miniket rice', 'jasmine rice', 'long grain rice'],
    'BD', 'grain', 130, 2.7, 28.2, 0.3, 160,
    _ndbM(0.4, 1, 35, 10, 0.2, 12, 0.5, 43, 3, 0, 0, 0, 0.04, 0, 0)),
  _ndbFood('brown-rice', 'Brown Rice (Cooked)',
    ['brown rice', 'cooked brown rice', 'lal chal', 'red rice', 'wholegrain rice'],
    'BD', 'grain', 112, 2.6, 23.5, 0.9, 195,
    _ndbM(1.8, 4, 86, 10, 0.5, 44, 0.6, 83, 4, 0, 0, 0, 0.18, 0.2, 0)),
  _ndbFood('atta-ruti', 'Atta Ruti',
    ['atta ruti', 'ruti', 'roti', 'chapati', 'atta roti', 'whole wheat roti', 'whole wheat flatbread', 'flatbread'],
    'BD', 'grain', 264, 9.6, 51.4, 2.2, 40,
    _ndbM(7.4, 298, 250, 30, 2.8, 95, 2.0, 240, 28, 0, 0, 0, 0.5, 1.2, 0)),
  _ndbFood('chira', 'Chira (Flattened Rice)',
    ['chira', 'flattened rice', 'poha', 'beaten rice'],
    'BD', 'grain', 346, 6.6, 77.3, 1.2, 60,
    _ndbM(1.2, 5, 110, 20, 4.5, 42, 1.2, 140, 10, 0, 0, 0, 0.1, 0, 0)),
  _ndbFood('muri', 'Muri (Puffed Rice)',
    ['muri', 'puffed rice', 'murmura', 'khoi'],
    'BD', 'grain', 382, 7.5, 86.5, 0.5, 25,
    _ndbM(1.7, 4, 113, 16, 2.6, 28, 1.1, 115, 12, 0, 0, 0, 0.08, 0, 0)),
  _ndbFood('whole-wheat-flour-atta', 'Atta (Whole Wheat Flour)',
    ['atta', 'whole wheat flour', 'wholemeal flour', 'chapati flour'],
    'BD', 'grain', 340, 13.2, 72.0, 2.5, 120,
    _ndbM(10.7, 2, 363, 34, 3.6, 137, 2.6, 357, 44, 0, 0, 0, 0.71, 1.9, 0)),
  _ndbFood('besan', 'Besan (Chickpea Flour)',
    ['besan', 'chickpea flour', 'gram flour', 'garbanzo flour'],
    'BD', 'grain', 387, 22.4, 57.8, 6.7, 92,
    _ndbM(10.8, 64, 846, 45, 4.9, 166, 2.8, 318, 437, 2, 0, 0, 0.83, 9.1, 0)),
  _ndbFood('oats', 'Rolled Oats',
    ['oats', 'rolled oats', 'oatmeal', 'porridge oats', 'quick oats', 'steel cut oats'],
    'INT', 'grain', 389, 16.9, 66.3, 6.9, 40,
    _ndbM(10.6, 2, 429, 54, 4.72, 177, 3.97, 523, 56, 0, 0, 0, 0.42, 2.0, 0)),
  _ndbFood('all-purpose-flour', 'All-Purpose Flour (Maida)',
    ['all-purpose flour', 'all purpose flour', 'plain flour', 'flour', 'white flour', 'wheat flour', 'self-raising flour', 'self raising flour', 'maida', 'cornstarch', 'cornflour', 'bread flour'],
    'INT', 'grain', 364, 10.3, 76.3, 1.0, 120,
    _ndbM(2.7, 2, 107, 15, 1.17, 22, 0.7, 108, 26, 0, 0, 0, 0.06, 0.3, 0)),
  _ndbFood('wholegrain-bread', 'Wholegrain Bread',
    ['wholegrain bread', 'whole wheat bread', 'wholemeal bread', 'bread', 'brown bread', 'toast', 'white bread', 'baguette', 'tortilla', 'pita', 'naan', 'bun', 'bread roll'],
    'INT', 'grain', 252, 12.5, 42.7, 3.5, 35,
    _ndbM(6.0, 450, 254, 161, 2.5, 75, 1.8, 212, 42, 0, 0, 0, 0.56, 3.5, 0)),
  _ndbFood('pasta', 'Pasta (Cooked)',
    ['pasta', 'spaghetti', 'penne', 'macaroni', 'fettuccine', 'noodles', 'egg noodles', 'rigatoni', 'fusilli', 'tagliatelle', 'lasagne sheets', 'linguine', 'vermicelli'],
    'INT', 'grain', 158, 5.8, 30.9, 0.9, 140,
    _ndbM(1.8, 1, 44, 7, 1.28, 18, 0.51, 58, 73, 0, 0, 0, 0.06, 0.1, 0)),
  _ndbFood('quinoa', 'Quinoa (Cooked)',
    ['quinoa', 'cooked quinoa', 'couscous', 'bulgur'],
    'INT', 'grain', 120, 4.4, 21.3, 1.9, 185,
    _ndbM(2.8, 7, 172, 17, 1.49, 64, 1.09, 152, 42, 0, 0, 0, 0.63, 0, 0)),

  // -- Legumes & Plant Proteins --
  _ndbFood('masoor-dal', 'Masoor Dal (Cooked)',
    ['masoor dal', 'moshur dal', 'red lentil', 'red lentils', 'lentil', 'lentils', 'dal', 'boiled dal', 'brown lentils', 'green lentils'],
    'BD', 'legume', 116, 9.0, 20.1, 0.4, 198,
    _ndbM(7.9, 2, 369, 19, 3.33, 36, 1.27, 180, 181, 0, 1.5, 0, 0.11, 1.7, 0)),
  _ndbFood('moong-dal', 'Moong Dal (Cooked)',
    ['moong dal', 'mung dal', 'mug dal', 'yellow lentil', 'yellow lentils', 'mung beans', 'moong'],
    'BD', 'legume', 105, 7.0, 19.2, 0.4, 200,
    _ndbM(7.6, 2, 266, 27, 1.4, 48, 0.84, 99, 159, 1, 1.0, 0, 0.15, 2.7, 0)),
  _ndbFood('chola-chickpeas', 'Chola / Chickpeas (Cooked)',
    ['chola', 'chickpeas', 'chickpea', 'garbanzo beans', 'garbanzo', 'boot', 'chana', 'kabuli chana', 'canned chickpeas'],
    'BD', 'legume', 164, 8.9, 27.4, 2.6, 164,
    _ndbM(7.6, 7, 291, 49, 2.89, 48, 1.53, 168, 172, 1, 1.3, 0, 0.35, 4.0, 0)),
  _ndbFood('soya-chunks', 'Soya Chunks (Dry)',
    ['soya chunks', 'soy chunks', 'soya nuggets', 'tvp', 'textured vegetable protein', 'soy protein', 'soya'],
    'BD', 'legume', 345, 52.0, 33.0, 0.5, 50,
    _ndbM(13.0, 15, 1800, 350, 9.2, 280, 4.8, 670, 305, 0, 0, 0, 0.8, 4.0, 0)),
  _ndbFood('tofu', 'Tofu (Firm)',
    ['tofu', 'firm tofu', 'silken tofu', 'extra firm tofu', 'bean curd'],
    'INT', 'legume', 144, 17.3, 2.8, 8.7, 100,
    _ndbM(2.3, 14, 237, 683, 2.66, 58, 1.57, 190, 29, 0, 0.2, 0, 0.01, 2.4, 0)),
  _ndbFood('black-beans', 'Black / Kidney Beans (Cooked)',
    ['black beans', 'kidney beans', 'rajma', 'cannellini beans', 'pinto beans', 'red kidney beans', 'baked beans', 'beans', 'butter beans', 'haricot beans'],
    'INT', 'legume', 132, 8.9, 23.7, 0.5, 172,
    _ndbM(8.7, 1, 355, 27, 2.1, 70, 1.12, 140, 149, 0, 0, 0, 0.87, 3.3, 0)),

  // -- Fish & Seafood --
  _ndbFood('rui-fish', 'Rui Fish (Rohu)',
    ['rui', 'rui fish', 'rohu', 'rohu fish', 'fish (rui)', 'carp', 'katla', 'fish', 'white fish', 'cod', 'haddock'],
    'BD', 'fish', 120, 20.0, 0, 4.0, 120,
    _ndbM(0, 62, 288, 52, 1.1, 32, 1.2, 210, 12, 15, 0, 4.2, 0.6, 0.1, 2.1)),
  _ndbFood('tilapia', 'Tilapia',
    ['tilapia', 'tilapia fish', 'tilapia fillet'],
    'BD', 'fish', 128, 26.2, 0, 2.7, 115,
    _ndbM(0, 56, 380, 14, 0.69, 34, 0.41, 204, 6, 0, 0, 3.7, 0.79, 1.4, 1.86)),
  _ndbFood('hilsha', 'Hilsha (Ilish)',
    ['hilsha', 'hilsa', 'ilish', 'ilish fish', 'hilsha fish'],
    'BD', 'fish', 273, 21.8, 0, 19.4, 100,
    _ndbM(0, 68, 310, 180, 2.1, 34, 1.4, 240, 14, 25, 0, 8.5, 1.4, 0.2, 4.5)),
  _ndbFood('pangas-fish', 'Pangas Fish',
    ['pangas', 'pangasius', 'pangas fish', 'basa', 'basa fillet'],
    'BD', 'fish', 140, 18.5, 0, 7.2, 120,
    _ndbM(0, 72, 270, 18, 0.7, 25, 0.8, 185, 10, 8, 0, 3.0, 0.5, 0.1, 1.5)),
  _ndbFood('salmon', 'Salmon',
    ['salmon', 'salmon fillet', 'atlantic salmon', 'smoked salmon', 'salmon fillets'],
    'INT', 'fish', 208, 20.4, 0, 13.4, 140,
    _ndbM(0, 59, 363, 9, 0.34, 27, 0.36, 252, 26, 58, 0, 11.1, 1.14, 0.1, 3.2)),
  _ndbFood('tuna', 'Tuna (Canned in Water)',
    ['tuna', 'canned tuna', 'tinned tuna', 'tuna steak', 'tuna chunks'],
    'INT', 'fish', 116, 25.5, 0, 0.8, 120,
    _ndbM(0, 247, 237, 11, 1.53, 27, 0.77, 163, 4, 17, 0, 2.0, 0.25, 0.1, 2.99)),
  _ndbFood('shrimp', 'Shrimp / Prawns',
    ['shrimp', 'shrimps', 'prawn', 'prawns', 'chingri', 'king prawns', 'tiger prawns', 'raw prawns'],
    'INT', 'fish', 99, 24.0, 0.2, 0.3, 100,
    _ndbM(0, 111, 259, 70, 0.51, 39, 1.64, 237, 24, 90, 0, 0.1, 2.2, 0.4, 1.66)),

  // -- Poultry, Meat & Eggs --
  _ndbFood('chicken-breast', 'Chicken Breast',
    ['chicken breast', 'chicken breasts', 'chicken fillet', 'chicken fillets', 'chicken', 'grilled chicken breast', 'diced chicken', 'chicken tenders'],
    'INT', 'protein', 165, 31.0, 0, 3.6, 150,
    _ndbM(0, 74, 256, 15, 1.04, 29, 1.0, 228, 4, 6, 0, 0.1, 0.27, 0.3, 0.34)),
  _ndbFood('chicken-thigh', 'Chicken Thigh',
    ['chicken thigh', 'chicken thighs', 'chicken leg', 'chicken legs', 'chicken drumstick', 'chicken drumsticks', 'dark meat chicken'],
    'INT', 'protein', 209, 26.0, 0, 10.9, 115,
    _ndbM(0, 84, 242, 12, 1.31, 23, 2.1, 185, 7, 19, 0, 0.2, 0.26, 2.4, 0.45)),
  _ndbFood('beef-lean', 'Beef (Lean)',
    ['beef', 'lean beef', 'beef lean', 'gorur mangsho', 'beef steak', 'ground beef', 'minced beef', 'beef mince', 'chuck beef', 'sirloin', 'steak', 'beef brisket', 'stewing beef'],
    'INT', 'protein', 187, 27.0, 0, 8.2, 120,
    _ndbM(0, 62, 340, 18, 2.6, 23, 6.2, 215, 8, 0, 0, 0.1, 0.18, 1.6, 2.6)),
  _ndbFood('mutton-goat', 'Mutton / Goat Meat',
    ['mutton', 'goat', 'goat meat', 'khashir mangsho', 'lamb', 'lamb shoulder', 'lamb mince', 'minced lamb', 'lamb leg'],
    'BD', 'protein', 143, 27.1, 0, 3.0, 120,
    _ndbM(0, 86, 405, 17, 3.73, 27, 5.27, 201, 5, 0, 0, 0.1, 0.2, 1.2, 1.19)),
  _ndbFood('egg', 'Egg (Whole)',
    ['egg', 'eggs', 'whole egg', 'boiled egg', 'chicken egg', 'dim', 'free range egg', 'free range eggs', 'egg yolk'],
    'INT', 'protein', 155, 13.0, 1.1, 11.0, 50,
    _ndbM(0, 124, 126, 50, 1.19, 10, 1.05, 172, 44, 149, 0, 2.2, 1.03, 0.3, 1.11)),
  _ndbFood('egg-white', 'Egg White',
    ['egg white', 'egg whites', 'albumen'],
    'INT', 'protein', 52, 10.9, 0.7, 0.2, 33,
    _ndbM(0, 166, 163, 7, 0.08, 11, 0.03, 15, 4, 0, 0, 0, 0, 0, 0.09)),
  _ndbFood('whey-protein', 'Whey Protein Powder',
    ['whey protein', 'whey', 'protein powder', 'whey isolate', 'whey protein powder', 'protein scoop'],
    'INT', 'protein', 400, 80.0, 8.0, 5.0, 30,
    _ndbM(1.0, 250, 450, 400, 1.0, 60, 1.5, 300, 20, 0, 0, 0, 0.2, 0, 2.4)),

  // -- Dairy --
  _ndbFood('tok-doi-yogurt', 'Tok Doi / Plain Yogurt',
    ['tok doi', 'plain yogurt', 'yogurt', 'yoghurt', 'curd', 'dahi', 'natural yogurt', 'natural yoghurt', 'doi', 'buttermilk'],
    'BD', 'dairy', 61, 3.5, 4.7, 3.3, 150,
    _ndbM(0, 46, 155, 121, 0.05, 12, 0.59, 95, 7, 27, 0.5, 0.1, 0.06, 0.2, 0.37)),
  _ndbFood('greek-yogurt', 'Greek Yogurt',
    ['greek yogurt', 'greek yoghurt', 'strained yogurt'],
    'INT', 'dairy', 59, 10.2, 3.6, 0.4, 150,
    _ndbM(0, 36, 141, 110, 0.07, 11, 0.52, 135, 7, 1, 0, 0, 0.01, 0, 0.75)),
  _ndbFood('milk', 'Whole Milk',
    ['milk', 'whole milk', 'cow milk', 'dudh', 'full cream milk', 'semi-skimmed milk', 'skimmed milk', 'skim milk'],
    'INT', 'dairy', 61, 3.2, 4.8, 3.3, 244,
    _ndbM(0, 43, 132, 113, 0.03, 10, 0.37, 84, 5, 46, 0, 1.3, 0.07, 0.3, 0.45)),
  _ndbFood('paneer', 'Paneer',
    ['paneer', 'ponir', 'cottage cheese', 'indian cottage cheese', 'chhana'],
    'BD', 'dairy', 265, 18.3, 3.6, 20.8, 50,
    _ndbM(0, 18, 100, 480, 0.2, 18, 2.5, 340, 18, 180, 0, 0.4, 0.3, 1.5, 0.8)),
  _ndbFood('cheddar-cheese', 'Cheddar Cheese',
    ['cheddar cheese', 'cheddar', 'cheese', 'grated cheese', 'mozzarella', 'parmesan', 'parmesan cheese', 'cream cheese', 'ricotta', 'gruyere'],
    'INT', 'dairy', 403, 24.9, 1.3, 33.1, 30,
    _ndbM(0, 621, 98, 721, 0.68, 28, 3.11, 512, 18, 265, 0, 0.6, 0.29, 2.8, 0.83)),
  _ndbFood('feta', 'Feta Cheese',
    ['feta', 'feta cheese'],
    'INT', 'dairy', 264, 14.2, 4.1, 21.3, 30,
    _ndbM(0, 1116, 62, 493, 0.65, 19, 2.88, 337, 32, 125, 0, 0.4, 0.18, 1.8, 1.69)),
  _ndbFood('heavy-cream', 'Heavy Cream',
    ['heavy cream', 'double cream', 'single cream', 'cream', 'whipping cream', 'sour cream', 'creme fraiche'],
    'INT', 'dairy', 340, 2.8, 2.7, 36.1, 15,
    _ndbM(0, 27, 95, 65, 0.1, 7, 0.23, 62, 4, 411, 0.6, 0.5, 1.06, 3.2, 0.18)),

  // -- Vegetables (BD & Global) --
  _ndbFood('lau-bottle-gourd', 'Lau / Bottle Gourd',
    ['lau', 'bottle gourd', 'calabash', 'dudhi', 'lauki'],
    'BD', 'vegetable', 14, 0.6, 3.4, 0.0, 150,
    _ndbM(0.5, 2, 150, 26, 0.2, 11, 0.7, 13, 6, 1, 10.1, 0, 0.05, 0.5, 0)),
  _ndbFood('potol', 'Potol (Pointed Gourd)',
    ['potol', 'pointed gourd', 'parwal'],
    'BD', 'vegetable', 24, 2.0, 4.2, 0.3, 40,
    _ndbM(3.0, 3, 135, 30, 1.7, 18, 0.3, 40, 18, 15, 29.0, 0, 0.2, 4.0, 0)),
  _ndbFood('cabbage', 'Cabbage',
    ['cabbage', 'badhakopi', 'green cabbage', 'white cabbage', 'red cabbage', 'savoy cabbage'],
    'BD', 'vegetable', 25, 1.3, 5.8, 0.1, 90,
    _ndbM(2.5, 18, 170, 40, 0.47, 12, 0.18, 26, 43, 5, 36.6, 0, 0.15, 76.0, 0)),
  _ndbFood('cauliflower', 'Cauliflower',
    ['cauliflower', 'fulkopi', 'phulkopi'],
    'BD', 'vegetable', 25, 1.9, 5.0, 0.3, 100,
    _ndbM(2.0, 30, 299, 22, 0.42, 15, 0.27, 44, 57, 0, 48.2, 0, 0.08, 15.5, 0)),
  _ndbFood('spinach', 'Spinach',
    ['spinach', 'palong shak', 'baby spinach', 'palak'],
    'BD', 'vegetable', 23, 2.9, 3.6, 0.4, 30,
    _ndbM(2.2, 79, 558, 99, 2.71, 79, 0.53, 49, 194, 469, 28.1, 0, 2.03, 482.9, 0)),
  _ndbFood('lal-shak', 'Lal Shak (Red Amaranth)',
    ['lal shak', 'red amaranth', 'amaranth leaves', 'red spinach', 'shak'],
    'BD', 'vegetable', 23, 2.5, 4.0, 0.3, 50,
    _ndbM(2.1, 20, 611, 215, 2.32, 55, 0.9, 50, 85, 146, 43.3, 0, 0.9, 1140.0, 0)),
  _ndbFood('brinjal-eggplant', 'Brinjal / Eggplant',
    ['begun', 'brinjal', 'eggplant', 'aubergine'],
    'BD', 'vegetable', 25, 1.0, 5.9, 0.2, 200,
    _ndbM(3.0, 2, 229, 9, 0.23, 14, 0.16, 24, 22, 1, 2.2, 0, 0.3, 3.5, 0)),
  _ndbFood('okra-dherosh', 'Okra (Dherosh)',
    ['okra', 'dherosh', 'bhindi', 'ladyfinger', 'ladies finger'],
    'BD', 'vegetable', 33, 1.9, 7.5, 0.2, 100,
    _ndbM(3.2, 7, 299, 82, 0.62, 57, 0.58, 61, 60, 36, 23.0, 0, 0.27, 31.3, 0)),
  _ndbFood('bitter-gourd-korola', 'Bitter Gourd (Korola)',
    ['korola', 'bitter gourd', 'karela', 'bitter melon', 'uchhe'],
    'BD', 'vegetable', 17, 1.0, 3.7, 0.2, 100,
    _ndbM(2.8, 5, 296, 19, 0.43, 17, 0.8, 31, 72, 24, 84.0, 0, 0.14, 4.8, 0)),
  _ndbFood('potato', 'Potato',
    ['potato', 'potatoes', 'alu', 'aloo', 'white potato', 'russet potato', 'new potatoes', 'baby potatoes'],
    'INT', 'vegetable', 77, 2.0, 17.5, 0.1, 150,
    _ndbM(2.2, 6, 421, 12, 0.78, 23, 0.29, 57, 16, 0, 19.7, 0, 0.01, 1.9, 0)),
  _ndbFood('sweet-potato', 'Sweet Potato',
    ['sweet potato', 'sweet potatoes', 'mishti alu', 'yam'],
    'BD', 'vegetable', 86, 1.6, 20.1, 0.1, 130,
    _ndbM(3.0, 55, 337, 30, 0.61, 25, 0.3, 47, 11, 709, 2.4, 0, 0.26, 1.8, 0)),
  _ndbFood('onion', 'Onion',
    ['onion', 'onions', 'peyaj', 'red onion', 'yellow onion', 'white onion', 'brown onion', 'shallot', 'shallots', 'spring onion', 'spring onions', 'scallion', 'scallions', 'green onion', 'leek'],
    'BD', 'vegetable', 40, 1.1, 9.3, 0.1, 110,
    _ndbM(1.7, 4, 146, 23, 0.21, 10, 0.17, 29, 19, 0, 7.4, 0, 0.02, 0.4, 0)),
  _ndbFood('tomato', 'Tomato',
    ['tomato', 'tomatoes', 'cherry tomatoes', 'plum tomatoes', 'vine tomatoes', 'chopped tomatoes', 'crushed tomatoes', 'passata'],
    'BD', 'vegetable', 18, 0.9, 3.9, 0.2, 120,
    _ndbM(1.2, 5, 237, 10, 0.27, 11, 0.17, 24, 15, 42, 13.7, 0, 0.54, 7.9, 0)),
  _ndbFood('cucumber', 'Cucumber',
    ['cucumber', 'cucumbers', 'shosha', 'english cucumber'],
    'BD', 'vegetable', 16, 0.7, 3.6, 0.1, 150,
    _ndbM(0.5, 2, 147, 16, 0.28, 13, 0.2, 24, 7, 5, 2.8, 0, 0.03, 16.4, 0)),
  _ndbFood('garlic', 'Garlic',
    ['garlic', 'roshun', 'garlic clove', 'garlic cloves', 'garlic paste', 'minced garlic'],
    'BD', 'vegetable', 149, 6.4, 33.1, 0.5, 3,
    _ndbM(2.1, 17, 401, 181, 1.7, 25, 1.16, 153, 3, 0, 31.2, 0, 0.08, 1.7, 0)),
  _ndbFood('ginger', 'Ginger',
    ['ginger', 'ada', 'fresh ginger', 'ginger root', 'ginger paste', 'ground ginger'],
    'BD', 'vegetable', 80, 1.8, 17.8, 0.8, 10,
    _ndbM(2.0, 13, 415, 16, 0.6, 43, 0.34, 34, 11, 0, 5.0, 0, 0.26, 0.1, 0)),
  _ndbFood('green-chili', 'Green Chili',
    ['green chili', 'green chilli', 'green chilies', 'green chillies', 'kacha morich', 'chili', 'chilli', 'jalapeno', 'red chili', 'red chilli', 'red chillies', 'chillies'],
    'BD', 'vegetable', 40, 2.0, 9.5, 0.2, 5,
    _ndbM(1.5, 7, 340, 18, 1.2, 25, 0.3, 46, 23, 59, 242.5, 0, 0.69, 14.3, 0)),
  _ndbFood('capsicum', 'Capsicum / Bell Pepper',
    ['capsicum', 'bell pepper', 'red pepper', 'green pepper', 'yellow pepper', 'red bell pepper', 'green bell pepper', 'sweet pepper', 'peppers', 'bell peppers'],
    'BD', 'vegetable', 31, 1.0, 6.0, 0.3, 120,
    _ndbM(2.1, 4, 211, 7, 0.43, 12, 0.25, 26, 46, 157, 127.7, 0, 1.58, 4.9, 0)),
  _ndbFood('carrot', 'Carrot',
    ['carrot', 'carrots', 'gajor'],
    'BD', 'vegetable', 41, 0.9, 9.6, 0.2, 61,
    _ndbM(2.8, 69, 320, 33, 0.3, 12, 0.24, 35, 19, 835, 5.9, 0, 0.66, 13.2, 0)),
  _ndbFood('coriander-leaves', 'Coriander Leaves (Dhonia Pata)',
    ['coriander', 'coriander leaves', 'cilantro', 'dhonia pata', 'fresh coriander', 'parsley', 'fresh parsley', 'mint', 'chives'],
    'BD', 'vegetable', 23, 2.1, 3.7, 0.5, 16,
    _ndbM(2.8, 46, 521, 67, 1.77, 26, 0.5, 48, 62, 337, 27.0, 0, 2.5, 310.0, 0)),
  _ndbFood('broccoli', 'Broccoli',
    ['broccoli', 'broccoli florets'],
    'INT', 'vegetable', 34, 2.8, 6.6, 0.4, 90,
    _ndbM(2.6, 33, 316, 47, 0.73, 21, 0.41, 66, 63, 31, 89.2, 0, 0.78, 101.6, 0)),
  _ndbFood('peas', 'Green Peas',
    ['peas', 'green peas', 'frozen peas', 'garden peas', 'motor shuti', 'sweet peas'],
    'INT', 'vegetable', 81, 5.4, 14.5, 0.4, 145,
    _ndbM(5.7, 5, 244, 25, 1.47, 33, 1.24, 108, 65, 38, 40.0, 0, 0.13, 24.8, 0)),
  _ndbFood('mushroom', 'Mushrooms',
    ['mushroom', 'mushrooms', 'button mushrooms', 'chestnut mushrooms', 'cremini mushrooms', 'portobello', 'shiitake'],
    'INT', 'vegetable', 22, 3.1, 3.3, 0.3, 70,
    _ndbM(1.0, 5, 318, 3, 0.5, 9, 0.52, 86, 17, 0, 2.1, 0.2, 0.01, 0, 0.04)),
  _ndbFood('green-beans', 'Green Beans',
    ['green beans', 'french beans', 'borboti', 'yardlong beans', 'string beans', 'runner beans'],
    'INT', 'vegetable', 31, 1.8, 7.0, 0.2, 100,
    _ndbM(2.7, 6, 211, 37, 1.03, 25, 0.24, 38, 33, 35, 12.2, 0, 0.41, 43.0, 0)),
  _ndbFood('lettuce', 'Lettuce',
    ['lettuce', 'romaine lettuce', 'iceberg lettuce', 'mixed greens', 'salad leaves', 'arugula', 'rocket', 'celery'],
    'INT', 'vegetable', 17, 1.2, 3.3, 0.3, 55,
    _ndbM(2.1, 8, 247, 33, 0.97, 14, 0.23, 30, 136, 436, 4.0, 0, 0.13, 102.5, 0)),

  // -- Fruits --
  _ndbFood('papaya', 'Papaya',
    ['papaya', 'pepe', 'ripe papaya', 'green papaya'],
    'BD', 'fruit', 43, 0.5, 10.8, 0.3, 145,
    _ndbM(1.7, 8, 182, 20, 0.25, 21, 0.08, 10, 37, 47, 60.9, 0, 0.3, 2.6, 0)),
  _ndbFood('guava', 'Guava',
    ['guava', 'peyara'],
    'BD', 'fruit', 68, 2.6, 14.3, 1.0, 55,
    _ndbM(5.4, 2, 417, 18, 0.26, 22, 0.23, 40, 49, 31, 228.3, 0, 0.73, 2.6, 0)),
  _ndbFood('banana', 'Banana',
    ['banana', 'bananas', 'kola', 'ripe banana'],
    'BD', 'fruit', 89, 1.1, 22.8, 0.3, 118,
    _ndbM(2.6, 1, 358, 5, 0.26, 27, 0.15, 22, 20, 3, 8.7, 0, 0.1, 0.5, 0)),
  _ndbFood('mango', 'Mango',
    ['mango', 'aam', 'ripe mango'],
    'BD', 'fruit', 60, 0.8, 15.0, 0.4, 200,
    _ndbM(1.6, 1, 168, 11, 0.16, 10, 0.09, 14, 43, 54, 36.4, 0, 0.9, 4.2, 0)),
  _ndbFood('dates-khejur', 'Dates (Khejur)',
    ['dates', 'date', 'khejur', 'medjool dates'],
    'BD', 'fruit', 277, 1.8, 75.0, 0.2, 24,
    _ndbM(6.7, 1, 696, 64, 0.9, 54, 0.44, 62, 15, 7, 0, 0, 0, 2.7, 0)),
  _ndbFood('apple', 'Apple',
    ['apple', 'apples', 'apel'],
    'INT', 'fruit', 52, 0.3, 13.8, 0.2, 182,
    _ndbM(2.4, 1, 107, 6, 0.12, 5, 0.04, 11, 3, 3, 4.6, 0, 0.18, 2.2, 0)),
  _ndbFood('lemon', 'Lemon',
    ['lemon', 'lemons', 'lebu', 'lime', 'limes', 'lemon juice', 'lime juice', 'lemon zest', 'lime zest'],
    'BD', 'fruit', 29, 1.1, 9.3, 0.3, 58,
    _ndbM(2.8, 2, 138, 26, 0.6, 8, 0.06, 16, 11, 1, 53.0, 0, 0.15, 0, 0)),
  _ndbFood('avocado', 'Avocado',
    ['avocado', 'avocados'],
    'INT', 'fruit', 160, 2.0, 8.5, 14.7, 150,
    _ndbM(6.7, 7, 485, 12, 0.55, 29, 0.64, 52, 81, 7, 10.0, 0, 2.07, 21.0, 0)),
  _ndbFood('berries', 'Mixed Berries',
    ['berries', 'mixed berries', 'blueberries', 'blueberry', 'strawberries', 'strawberry', 'raspberries', 'blackberries'],
    'INT', 'fruit', 46, 0.9, 11.1, 0.3, 140,
    _ndbM(3.6, 1, 120, 15, 0.4, 13, 0.2, 21, 18, 2, 34.0, 0, 0.57, 14.5, 0)),
  _ndbFood('orange', 'Orange',
    ['orange', 'oranges', 'komola', 'malta', 'mandarin', 'orange juice'],
    'INT', 'fruit', 47, 0.9, 11.8, 0.1, 131,
    _ndbM(2.4, 0, 181, 40, 0.1, 10, 0.07, 14, 30, 11, 53.2, 0, 0.18, 0, 0)),

  // -- Oils & Fats --
  _ndbFood('mustard-oil', 'Mustard Oil',
    ['mustard oil', 'sorishar tel', 'shorishar tel'],
    'BD', 'fat', 884, 0, 0, 100.0, 14,
    _ndbM(0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 34.0, 0, 0)),
  _ndbFood('soybean-oil', 'Soybean Oil',
    ['soybean oil', 'soya oil', 'vegetable oil', 'cooking oil', 'sunflower oil', 'canola oil', 'rapeseed oil', 'sesame oil', 'peanut oil', 'corn oil', 'neutral frying', 'frying oil', 'neutral oil', 'neutral frying oil', 'oil for frying', 'vegetable frying oil', 'deep frying oil', 'oil'],
    'BD', 'fat', 884, 0, 0, 100.0, 14,
    _ndbM(0, 0, 0, 0, 0.05, 0, 0, 0, 0, 0, 0, 0, 8.18, 183.9, 0)),
  _ndbFood('olive-oil', 'Olive Oil',
    ['olive oil', 'extra virgin olive oil', 'evoo', 'virgin olive oil'],
    'INT', 'fat', 884, 0, 0, 100.0, 14,
    _ndbM(0, 2, 1, 1, 0.56, 0, 0, 0, 0, 0, 0, 0, 14.35, 60.2, 0)),
  _ndbFood('ghee', 'Ghee',
    ['ghee', 'clarified butter', 'deshi ghee'],
    'BD', 'fat', 900, 0, 0, 99.5, 14,
    _ndbM(0, 0, 5, 4, 0, 0, 0.01, 3, 0, 840, 0, 0.5, 2.8, 8.6, 0.01)),
  _ndbFood('butter', 'Butter',
    ['butter', 'unsalted butter', 'salted butter', 'margarine'],
    'INT', 'fat', 717, 0.9, 0.1, 81.1, 14,
    _ndbM(0, 11, 24, 24, 0.02, 2, 0.09, 24, 3, 684, 0, 0.5, 2.32, 7.0, 0.17)),
  _ndbFood('coconut-milk', 'Coconut Milk',
    ['coconut milk', 'canned coconut milk', 'light coconut milk', 'coconut cream'],
    'INT', 'fat', 197, 2.0, 2.8, 21.3, 240,
    _ndbM(0, 13, 220, 18, 3.3, 46, 0.56, 96, 14, 0, 1.0, 0, 0.15, 0.1, 0)),

  // -- Nuts, Seeds & Fiber --
  _ndbFood('chia-seeds', 'Chia Seeds',
    ['chia seeds', 'chia', 'chia seed'],
    'INT', 'nut_seed', 486, 16.5, 42.1, 30.7, 12,
    _ndbM(34.4, 16, 407, 631, 7.72, 335, 4.58, 860, 49, 16, 1.6, 0, 0.5, 0, 0)),
  _ndbFood('pumpkin-seeds', 'Pumpkin Seeds',
    ['pumpkin seeds', 'pepitas', 'pumpkin seed'],
    'INT', 'nut_seed', 559, 30.2, 10.7, 49.1, 28,
    _ndbM(6.0, 7, 809, 46, 8.82, 592, 7.81, 1233, 58, 1, 1.9, 0, 2.18, 7.3, 0)),
  _ndbFood('psyllium-husk', 'Psyllium Husk (Isabgol)',
    ['psyllium husk', 'isabgol', 'isabgul', 'psyllium'],
    'BD', 'nut_seed', 200, 1.5, 84.0, 0.6, 5,
    _ndbM(78.0, 110, 40, 180, 3.0, 20, 0.5, 30, 0, 0, 0, 0, 0, 0, 0)),
  _ndbFood('peanuts', 'Peanuts',
    ['peanuts', 'peanut', 'chinabadam', 'badam', 'groundnut', 'groundnuts', 'roasted peanuts'],
    'BD', 'nut_seed', 567, 25.8, 16.1, 49.2, 28,
    _ndbM(8.5, 18, 705, 92, 4.58, 168, 3.27, 376, 240, 0, 0, 0, 8.33, 0, 0)),
  _ndbFood('cashews', 'Cashews',
    ['cashews', 'cashew', 'cashew nuts', 'kaju', 'kaju badam'],
    'BD', 'nut_seed', 553, 18.2, 30.2, 43.9, 28,
    _ndbM(3.3, 12, 660, 37, 6.68, 292, 5.78, 593, 25, 0, 0.5, 0, 0.9, 34.1, 0)),
  _ndbFood('almonds', 'Almonds',
    ['almonds', 'almond', 'kathbadam', 'kat badam'],
    'BD', 'nut_seed', 579, 21.2, 21.6, 49.9, 28,
    _ndbM(12.5, 1, 733, 269, 3.71, 270, 3.12, 481, 44, 0, 0, 0, 25.63, 0, 0)),
  _ndbFood('walnuts', 'Walnuts',
    ['walnuts', 'walnut', 'akhrot', 'pecans', 'pistachios', 'sesame seeds'],
    'INT', 'nut_seed', 654, 15.2, 13.7, 65.2, 28,
    _ndbM(6.7, 2, 441, 98, 2.91, 158, 3.09, 346, 98, 1, 1.3, 0, 0.7, 2.7, 0)),
  _ndbFood('peanut-butter', 'Peanut Butter',
    ['peanut butter', 'smooth peanut butter', 'crunchy peanut butter'],
    'INT', 'nut_seed', 588, 25.1, 20.0, 50.4, 16,
    _ndbM(6.0, 429, 649, 43, 1.87, 168, 2.51, 335, 87, 0, 0, 0, 9.1, 0.3, 0)),

  // -- Sweeteners, Condiments, Spices & Cooking Essentials --
  _ndbFood('honey', 'Honey',
    ['honey', 'modhu', 'raw honey'],
    'BD', 'condiment', 304, 0.3, 82.4, 0, 21,
    _ndbM(0.2, 4, 52, 6, 0.42, 2, 0.22, 4, 2, 0, 0.5, 0, 0, 0, 0)),
  _ndbFood('sugar', 'Sugar',
    ['sugar', 'white sugar', 'caster sugar', 'granulated sugar', 'brown sugar', 'chini', 'icing sugar', 'powdered sugar', 'jaggery', 'gur', 'maple syrup'],
    'INT', 'condiment', 387, 0, 100.0, 0, 12,
    _ndbM(0, 1, 2, 1, 0.05, 0, 0.01, 0, 0, 0, 0, 0, 0, 0, 0)),
  _ndbFood('salt', 'Salt',
    ['salt', 'table salt', 'sea salt', 'kosher salt', 'lobon', 'black salt'],
    'INT', 'spice', 0, 0, 0, 0, 6,
    _ndbM(0, 38758, 8, 24, 0.33, 1, 0.1, 0, 0, 0, 0, 0, 0, 0, 0)),
  _ndbFood('soy-sauce', 'Soy Sauce',
    ['soy sauce', 'light soy sauce', 'dark soy sauce', 'tamari', 'worcestershire sauce'],
    'INT', 'condiment', 53, 8.1, 4.9, 0.6, 16,
    _ndbM(0.8, 5493, 435, 33, 1.45, 74, 0.87, 166, 14, 0, 0, 0, 0, 0, 0)),
  _ndbFood('tomato-paste', 'Tomato Paste',
    ['tomato paste', 'tomato puree', 'tomato sauce', 'ketchup', 'marinara', 'tomato ketchup'],
    'INT', 'condiment', 82, 4.3, 18.9, 0.5, 16,
    _ndbM(4.1, 59, 1014, 36, 2.98, 42, 0.63, 83, 12, 76, 21.9, 0, 4.3, 11.4, 0)),
  _ndbFood('vinegar', 'Vinegar',
    ['vinegar', 'white vinegar', 'apple cider vinegar', 'balsamic vinegar', 'rice vinegar', 'red wine vinegar', 'white wine vinegar'],
    'INT', 'condiment', 21, 0, 0.9, 0, 15,
    _ndbM(0, 5, 73, 7, 0.2, 5, 0.04, 8, 0, 0, 0, 0, 0, 0, 0)),
  _ndbFood('chicken-stock', 'Chicken / Vegetable Stock',
    ['chicken stock', 'chicken broth', 'vegetable stock', 'vegetable broth', 'beef stock', 'beef broth', 'stock', 'broth', 'chicken stock cube'],
    'INT', 'condiment', 15, 1.6, 1.1, 0.5, 240,
    _ndbM(0, 343, 45, 7, 0.18, 4, 0.12, 24, 2, 0, 0, 0, 0, 0, 0.05)),
  _ndbFood('water', 'Water',
    ['water', 'boiling water', 'cold water', 'warm water', 'hot water', 'ice water'],
    'INT', 'beverage', 0, 0, 0, 0, 240,
    _ndbM(0, 4, 0, 3, 0, 1, 0.01, 0, 0, 0, 0, 0, 0, 0, 0)),
  _ndbFood('garlic-powder', 'Garlic Powder',
    ['garlic powder', 'onion powder', 'garlic granules'],
    'INT', 'spice', 331, 16.6, 72.7, 0.7, 3,
    _ndbM(9.0, 60, 1193, 79, 5.65, 77, 2.99, 414, 47, 0, 1.2, 0, 0.67, 0.4, 0)),
  _ndbFood('cumin', 'Cumin (Jeera)',
    ['cumin', 'jeera', 'jira', 'ground cumin', 'cumin seeds', 'cumin powder'],
    'BD', 'spice', 375, 17.8, 44.2, 22.3, 3,
    _ndbM(10.5, 168, 1788, 931, 66.36, 366, 4.8, 499, 10, 64, 7.7, 0, 3.33, 5.4, 0)),
  _ndbFood('turmeric', 'Turmeric (Holud)',
    ['turmeric', 'holud', 'haldi', 'ground turmeric', 'turmeric powder'],
    'BD', 'spice', 312, 9.7, 67.1, 3.3, 3,
    _ndbM(22.7, 27, 2080, 168, 55.0, 208, 4.5, 299, 20, 0, 0.7, 0, 4.43, 13.4, 0)),
  _ndbFood('black-pepper', 'Black Pepper',
    ['black pepper', 'ground black pepper', 'pepper', 'white pepper', 'peppercorns', 'cracked black pepper'],
    'INT', 'spice', 251, 10.4, 64.0, 3.3, 2,
    _ndbM(25.3, 20, 1329, 443, 9.71, 171, 1.19, 158, 17, 27, 0, 0, 1.04, 163.7, 0)),
  _ndbFood('paprika', 'Paprika',
    ['paprika', 'smoked paprika', 'sweet paprika', 'chili powder', 'chilli powder', 'cayenne', 'cayenne pepper', 'red chili powder', 'red chilli powder', 'chili flakes', 'chilli flakes'],
    'INT', 'spice', 282, 14.1, 54.0, 12.9, 3,
    _ndbM(34.9, 68, 2280, 229, 21.14, 178, 4.33, 314, 49, 2463, 0.9, 0, 29.1, 80.3, 0)),
  _ndbFood('garam-masala', 'Garam Masala',
    ['garam masala', 'curry powder', 'curry paste', 'biryani masala', 'coriander powder', 'ground coriander', 'cinnamon', 'cardamom', 'cloves', 'bay leaf', 'bay leaves', 'mixed herbs', 'italian seasoning'],
    'BD', 'spice', 325, 14.3, 55.8, 14.0, 3,
    _ndbM(33.2, 52, 1170, 525, 19.1, 255, 4.7, 367, 56, 1, 0.7, 0, 25.2, 99.8, 0)),
  _ndbFood('sage', 'Sage (Dried)',
    ['sage', 'ground sage', 'dried sage', 'rubbed sage', 'fresh sage'],
    'INT', 'spice', 315, 10.6, 60.7, 12.7, 2,
    _ndbM(40.3, 11, 1070, 1652, 28.12, 428, 4.7, 91, 274, 295, 32.4, 0, 7.48, 1714.5, 0)),
  _ndbFood('allspice', 'Allspice (Ground)',
    ['allspice', 'ground allspice', 'all spice', 'jamaica pepper', 'pimento'],
    'INT', 'spice', 263, 6.1, 72.1, 8.7, 2,
    _ndbM(21.6, 77, 1044, 661, 7.06, 135, 1.01, 113, 36, 27, 39.2, 0, 0, 0, 0)),
  _ndbFood('marjoram', 'Marjoram (Dried)',
    ['marjoram', 'dried marjoram', 'ground marjoram', 'sweet marjoram'],
    'INT', 'spice', 271, 12.7, 60.6, 7.0, 2,
    _ndbM(40.3, 77, 1522, 1990, 82.71, 346, 3.6, 306, 274, 403, 51.4, 0, 1.69, 621.7, 0)),
  _ndbFood('oregano', 'Oregano (Dried)',
    ['oregano', 'dried oregano', 'ground oregano', 'oregano leaves'],
    'INT', 'spice', 265, 9.0, 68.9, 4.3, 2,
    _ndbM(42.5, 25, 1260, 1597, 36.8, 270, 2.69, 148, 237, 85, 2.3, 0, 18.26, 621.7, 0)),
  _ndbFood('basil', 'Basil (Dried)',
    ['basil', 'dried basil', 'fresh basil', 'sweet basil', 'basil leaves'],
    'INT', 'spice', 233, 23.0, 47.8, 4.1, 2,
    _ndbM(37.7, 76, 2630, 2240, 89.8, 711, 7.1, 274, 310, 37, 0.8, 0, 10.7, 1714.5, 0)),
  _ndbFood('thyme', 'Thyme (Dried)',
    ['thyme', 'dried thyme', 'ground thyme', 'fresh thyme', 'thyme leaves'],
    'INT', 'spice', 276, 9.1, 63.9, 7.4, 2,
    _ndbM(37.0, 55, 814, 1890, 123.6, 220, 6.18, 201, 274, 190, 50.0, 0, 7.48, 1714.5, 0)),
  _ndbFood('rosemary', 'Rosemary (Dried)',
    ['rosemary', 'dried rosemary', 'fresh rosemary', 'ground rosemary', 'rosemary leaves'],
    'INT', 'spice', 331, 4.9, 64.1, 15.2, 2,
    _ndbM(42.6, 50, 955, 1280, 29.25, 220, 3.23, 70, 307, 156, 61.2, 0, 0, 0, 0)),
  _ndbFood('celery-salt', 'Celery Salt',
    ['celery salt', 'seasoned celery salt'],
    'INT', 'spice', 115, 5.4, 12.4, 7.6, 6,
    _ndbM(3.5, 27130, 420, 545, 13.7, 132, 2.1, 164, 3, 1, 5.1, 0, 0.3, 0, 0)),
  _ndbFood('onion-salt', 'Onion Salt',
    ['onion salt', 'garlic salt', 'seasoning salt', 'seasoned salt'],
    'INT', 'spice', 102, 3.1, 23.7, 0.3, 6,
    _ndbM(4.6, 27140, 300, 132, 1.4, 38, 1.2, 96, 50, 0, 7.0, 0, 0.05, 0.4, 0)),
];

// -- IN-MEMORY STATE & INDEXEDDB CACHE ----------------------------------------

const _ndbState = {
  cachedFoods: [],
  foodMap: new Map(),
  barcodeMap: new Map(),
  cachedRecipes: [],
  recipeMap: new Map(),
  hydrated: false,
  error: null,
};

let _ndbIdbPromise = null;
let _ndbIdbUnavailable = false;

function _ndbUpsertCachedFood(item) {
  if (!item || typeof item !== 'object' || !item.id || !item.name) return;
  const existingIdx = _ndbState.cachedFoods.findIndex(f => f.id === item.id);
  if (existingIdx >= 0) {
    _ndbState.cachedFoods[existingIdx] = item;
  } else {
    _ndbState.cachedFoods.push(item);
  }
  _ndbState.foodMap.set(item.id, item);
  if (item.barcode) {
    _ndbState.barcodeMap.set(String(item.barcode), item);
  }
}

function _ndbUpsertCachedRecipe(recipe) {
  if (!recipe || typeof recipe !== 'object' || !recipe.id || !recipe.name || recipe.stub) return;
  const existingIdx = _ndbState.cachedRecipes.findIndex(r => r.id === recipe.id);
  if (existingIdx >= 0) {
    _ndbState.cachedRecipes[existingIdx] = recipe;
  } else {
    _ndbState.cachedRecipes.push(recipe);
  }
  _ndbState.recipeMap.set(recipe.id, recipe);
}

function _openNutritionDbIDB() {
  if (_ndbIdbUnavailable || typeof indexedDB === 'undefined') return Promise.resolve(null);
  if (_ndbIdbPromise) return _ndbIdbPromise;
  _ndbIdbPromise = new Promise(resolve => {
    try {
      const req = indexedDB.open(NUTRITION_DB_IDB_NAME, NUTRITION_DB_IDB_VERSION);
      req.onupgradeneeded = event => {
        try {
          const db = event.target.result;
          if (!db.objectStoreNames.contains(NUTRITION_DB_FOODS_STORE)) {
            db.createObjectStore(NUTRITION_DB_FOODS_STORE);
          }
          if (!db.objectStoreNames.contains(NUTRITION_DB_RECIPES_STORE)) {
            db.createObjectStore(NUTRITION_DB_RECIPES_STORE);
          }
        } catch (_) {}
      };
      req.onblocked = () => {
        _ndbIdbPromise = null;
        resolve(null);
      };
      req.onsuccess = event => {
        const db = event.target.result;
        db.onversionchange = () => {
          try { db.close(); } catch (_) {}
          _ndbIdbPromise = null;
        };
        db.onclose = () => {
          _ndbIdbPromise = null;
        };
        resolve(db);
      };
      req.onerror = () => {
        _ndbIdbUnavailable = true;
        _ndbIdbPromise = null;
        resolve(null);
      };
    } catch (_) {
      _ndbIdbUnavailable = true;
      _ndbIdbPromise = null;
      resolve(null);
    }
  });
  return _ndbIdbPromise;
}

async function _ndbWriteIDB(storeName, key, record) {
  const db = await _openNutritionDbIDB();
  if (!db) return false;
  return new Promise(resolve => {
    try {
      const tx = db.transaction(storeName, 'readwrite');
      const store = tx.objectStore(storeName);
      store.put(record, key);
      tx.oncomplete = () => resolve(true);
      tx.onerror = () => resolve(false);
      tx.onabort = () => resolve(false);
    } catch (_) {
      resolve(false);
    }
  });
}

async function _ndbReadOneIDB(storeName, key) {
  const db = await _openNutritionDbIDB();
  if (!db) return null;
  return new Promise(resolve => {
    try {
      const tx = db.transaction(storeName, 'readonly');
      const store = tx.objectStore(storeName);
      const req = store.get(key);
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

async function _ndbReadAllIDB(storeName) {
  const db = await _openNutritionDbIDB();
  if (!db) return [];
  return new Promise(resolve => {
    try {
      const tx = db.transaction(storeName, 'readonly');
      const store = tx.objectStore(storeName);
      if (typeof store.getAll === 'function') {
        const req = store.getAll();
        let rows = [];
        req.onsuccess = () => { rows = Array.isArray(req.result) ? req.result : []; };
        tx.oncomplete = () => resolve(rows);
        tx.onerror = () => resolve([]);
        tx.onabort = () => resolve([]);
        return;
      }
      if (typeof store.openCursor === 'function') {
        const rows = [];
        const req = store.openCursor();
        req.onsuccess = event => {
          const cursor = event && event.target ? event.target.result : req.result;
          if (cursor) {
            rows.push(cursor.value);
            cursor.continue();
          }
        };
        tx.oncomplete = () => resolve(rows);
        tx.onerror = () => resolve([]);
        tx.onabort = () => resolve([]);
        return;
      }
      resolve([]);
    } catch (_) {
      resolve([]);
    }
  });
}

function getNutritionDbStatus() {
  return {
    offlineFoodCount: OFFLINE_FOODS.length,
    cachedFoodCount: _ndbState.cachedFoods.length,
    totalFoodCount: OFFLINE_FOODS.length + _ndbState.cachedFoods.length,
    cachedRecipeCount: _ndbState.cachedRecipes.length,
    hydrated: _ndbState.hydrated,
    error: _ndbState.error,
  };
}

let _ndbHydratePromise = null;

async function hydrateNutritionDbFromIDB() {
  if (_ndbHydratePromise) return _ndbHydratePromise;
  _ndbHydratePromise = (async () => {
    try {
      const [foods, recipes] = await Promise.all([
        _ndbReadAllIDB(NUTRITION_DB_FOODS_STORE),
        _ndbReadAllIDB(NUTRITION_DB_RECIPES_STORE),
      ]);
      for (const item of foods) {
        if (!item || typeof item !== 'object' || !item.id || !item.name) continue;
        const totals = sanitizeNutritionTotals(item);
        _ndbUpsertCachedFood({
          ...item,
          kcal: totals.kcal,
          protein: totals.protein,
          carbs: totals.carbs,
          fat: totals.fat,
          micros: totals.micros,
          thumb: _ndbSanitizeHttpsUrl(item.thumb || ''),
          source: item.source || 'openfoodfacts',
        });
      }
      for (const rec of recipes) {
        if (!rec || typeof rec !== 'object' || !rec.id || !rec.name || rec.stub) continue;
        _ndbUpsertCachedRecipe({
          ...rec,
          thumb: _ndbSanitizeHttpsUrl(rec.thumb || ''),
          youtube: _ndbSanitizeHttpsUrl(rec.youtube || ''),
        });
      }
      _ndbState.hydrated = true;
    } catch (_) {
      _ndbState.hydrated = true;
    } finally {
      _ndbHydratePromise = null;
    }
    return getNutritionDbStatus();
  })();
  return _ndbHydratePromise;
}

// -- MEASURE-TO-GRAMS PARSER --------------------------------------------------

const _NDB_UNICODE_FRACTIONS = {
  '\u00BD': '1/2',
  '\u00BC': '1/4',
  '\u00BE': '3/4',
  '\u2153': '1/3',
  '\u2154': '2/3',
  '\u215B': '1/8',
  '\u215C': '3/8',
  '\u215D': '5/8',
  '\u215E': '7/8',
  '\u2155': '1/5',
  '\u2156': '2/5',
  '\u2157': '3/5',
  '\u2158': '4/5',
  '\u2159': '1/6',
  '\u215A': '5/6',
};

const _NDB_WORD_NUMBERS = {
  a: 1,
  an: 1,
  one: 1,
  half: 0.5,
  quarter: 0.25,
  two: 2,
  three: 3,
  four: 4,
  five: 5,
  six: 6,
  dozen: 12,
};

function _ndbExpandUnicodeFractions(str) {
  let out = String(str || '');
  for (const [ch, frac] of Object.entries(_NDB_UNICODE_FRACTIONS)) {
    out = out.replace(new RegExp(`(\\d)\\s*${ch}`, 'g'), `$1 ${frac}`);
    out = out.replace(new RegExp(ch, 'g'), ` ${frac} `);
  }
  return out.replace(/\s+/g, ' ').trim();
}

function _ndbParseSingleQty(text) {
  const s = String(text || '').trim();
  if (!s) return null;
  // Mixed fraction: "1 1/2"
  const mixed = s.match(/^(\d+)\s+(\d+)\s*\/\s*(\d+)$/);
  if (mixed) {
    const whole = Number(mixed[1]);
    const num = Number(mixed[2]);
    const den = Number(mixed[3]);
    if (den > 0) return whole + (num / den);
  }
  // Simple fraction: "1/2"
  const frac = s.match(/^(\d+)\s*\/\s*(\d+)$/);
  if (frac) {
    const num = Number(frac[1]);
    const den = Number(frac[2]);
    if (den > 0) return num / den;
  }
  // Decimal / integer: "1.5", ".5", "200"
  const dec = s.match(/^(\d+(?:\.\d+)?|\.\d+)$/);
  if (dec) {
    const n = Number(dec[1]);
    return Number.isFinite(n) && n >= 0 ? n : null;
  }
  const wordVal = _NDB_WORD_NUMBERS[s.toLowerCase()];
  return wordVal !== undefined ? wordVal : null;
}

function _ndbExtractQuantity(str) {
  const s = _ndbExpandUnicodeFractions(str);
  const numAtom = '(?:\\d+\\s+\\d+\\s*\\/\\s*\\d+|\\d+\\s*\\/\\s*\\d+|\\d+(?:\\.\\d+)?|\\.\\d+)';

  // Range: "1-2", "1 1/2 - 2", "1 to 2", "1–2"
  const rangeRe = new RegExp(`(${numAtom})\\s*(?:[-\\u2013\\u2014]|\\bto\\b)\\s*(${numAtom})`, 'i');
  const rangeMatch = s.match(rangeRe);
  if (rangeMatch) {
    const lo = _ndbParseSingleQty(rangeMatch[1]);
    const hi = _ndbParseSingleQty(rangeMatch[2]);
    if (lo !== null && hi !== null) {
      const rest = (s.slice(0, rangeMatch.index) + ' ' + s.slice(rangeMatch.index + rangeMatch[0].length)).trim();
      return { qty: (lo + hi) / 2, rest, found: true };
    }
  }

  // Single numeric quantity (mixed fraction, fraction, or decimal)
  const singleRe = new RegExp(`(${numAtom})`, 'i');
  const singleMatch = s.match(singleRe);
  if (singleMatch) {
    const val = _ndbParseSingleQty(singleMatch[1]);
    if (val !== null) {
      const rest = (s.slice(0, singleMatch.index) + ' ' + s.slice(singleMatch.index + singleMatch[0].length)).trim();
      return { qty: val, rest, found: true };
    }
  }

  // Leading word number ("a pinch", "half cup", "two cloves")
  const wordMatch = s.match(/^\b(a|an|one|half|quarter|two|three|four|five|six|dozen)\b\s*(.*)$/i);
  if (wordMatch) {
    return { qty: _NDB_WORD_NUMBERS[wordMatch[1].toLowerCase()], rest: wordMatch[2].trim(), found: true };
  }

  return { qty: 1, rest: s, found: false };
}

function _ndbCulinaryDensities(foodItem) {
  if (!foodItem || typeof foodItem !== 'object') {
    return { cup: 240, tbsp: 15, tsp: 5 };
  }
  const id = String(foodItem.id || '').toLowerCase();
  const name = String(foodItem.name || '').toLowerCase();
  const cat = String(foodItem.category || '').toLowerCase();

  // Salt & seasoned salts (celery salt, onion salt, garlic salt)
  if (id === 'salt' || id.endsWith('-salt') || /\bsalt\b/.test(name)) {
    return { cup: 288, tbsp: 18, tsp: 6 };
  }

  // Flours (all-purpose, whole wheat atta, besan, cornstarch) — exclude flatbreads/bread
  if (
    id.includes('flour') ||
    id === 'besan' ||
    (/\b(?:flour|maida|cornstarch|cornflour)\b/.test(name) && !id.includes('ruti') && !id.includes('bread'))
  ) {
    return { cup: 120, tbsp: 8, tsp: 2.6 };
  }

  // Dry culinary spices, herbs, and seasonings
  if (cat === 'spice' || cat === 'herb' || cat === 'seasoning') {
    return { cup: 100, tbsp: 7, tsp: 2.3 };
  }

  // Rolled / dry oats
  if (id === 'oats' || /\b(?:oats|oatmeal)\b/.test(name)) {
    return { cup: 90, tbsp: 6, tsp: 2 };
  }

  // Leafy greens (spinach, lettuce, red amaranth, fresh coriander leaves)
  if (
    id === 'spinach' || id === 'lettuce' || id === 'lal-shak' || id === 'coriander-leaves' ||
    /\b(?:spinach|lettuce|kale|arugula|amaranth|salad\s*leaves|coriander\s*leaves|shak)\b/.test(name)
  ) {
    return { cup: 30, tbsp: 4, tsp: 1.5 };
  }

  return { cup: 240, tbsp: 15, tsp: 5 };
}

function _ndbWholeItemGrams(foodItem) {
  if (!foodItem || typeof foodItem !== 'object') return null;
  const id = String(foodItem.id || '').toLowerCase();
  const name = String(foodItem.name || '').toLowerCase();
  const cat = String(foodItem.category || '').toLowerCase();

  if (id.includes('chicken') || /\b(?:chicken|turkey|duck|poultry)\b/.test(name)) {
    return 1200;
  }
  if (cat === 'fish' && id !== 'shrimp' && !/\b(?:shrimp|prawn)\b/.test(name)) {
    return 700;
  }
  return null;
}

function _ndbIsCookingOilOrFat(foodItem) {
  if (!foodItem || typeof foodItem !== 'object') return false;
  const id = String(foodItem.id || '').toLowerCase();
  const name = String(foodItem.name || '').toLowerCase();
  const cat = String(foodItem.category || '').toLowerCase();
  if (id === 'coconut-milk') return false;
  if (cat === 'oil') return true;
  if (cat === 'fat' && (id.includes('oil') || id === 'ghee' || id === 'butter' || /\b(?:oil|ghee|butter|shortening|lard)\b/.test(name))) {
    return true;
  }
  return /\b(?:cooking|frying|vegetable|soybean|sunflower|canola|rapeseed|olive|mustard|peanut|corn|neutral)\s+oil\b/.test(name);
}

function parseIngredientMeasureToGrams(measureText, foodItem) {
  const unitGrams = (foodItem && typeof foodItem === 'object' && Number.isFinite(Number(foodItem.unitGrams)) && Number(foodItem.unitGrams) > 0)
    ? Number(foodItem.unitGrams)
    : null;

  if (typeof measureText === 'number') {
    if (Number.isFinite(measureText) && measureText > 0) {
      return { grams: _ndbRound(measureText, 1), estimated: false, unit: 'g' };
    }
    return { grams: unitGrams || 100, estimated: true, unit: unitGrams ? 'unit' : 'default' };
  }

  const raw = _ndbTrimStr(measureText, 120);
  if (!raw) {
    return { grams: unitGrams || 100, estimated: true, unit: unitGrams ? 'unit' : 'default' };
  }

  const expanded = _ndbExpandUnicodeFractions(raw).toLowerCase();

  // Multiplier form: "2 x 400g cans" or "2x150g"
  const multMatch = expanded.match(/^(\d+(?:\.\d+)?)\s*[x\u00D7]\s*(\d+(?:\.\d+)?)\s*(kg|kilograms?|grams?|gms?|gm|g|ml|milliliters?|millilitres?|l|liters?|litres?|oz|ounces?|lbs?|pounds?)\b/);
  if (multMatch) {
    const count = Number(multMatch[1]);
    const each = Number(multMatch[2]);
    if (Number.isFinite(count) && count >= 0 && Number.isFinite(each) && each >= 0) {
      const sub = parseIngredientMeasureToGrams(`${each} ${multMatch[3]}`, foodItem);
      return {
        grams: _ndbRound(count * sub.grams, 1),
        estimated: sub.estimated,
        unit: sub.unit,
      };
    }
  }

  // Dual / parenthetical explicit metric weight: "1 can (400g)", "2 (400g) cans", "100g/3 1/2 oz"
  const explicitMetric = expanded.match(/(?:\(|\/\s*|\b)(\d+(?:\.\d+)?)\s*(kg|kilograms?|grams?|gms?|gm|g)\b(?=\s*\)|\s*\/|\s*$)/);
  if (explicitMetric && (expanded.includes('(') || /[a-z]\s*\//.test(expanded))) {
    const num = Number(explicitMetric[1]);
    const u = explicitMetric[2];
    const isKg = u === 'kg' || u.startsWith('kilo');
    const leadCountMatch = expanded.includes('(')
      ? expanded.match(/^(\d+(?:\.\d+)?)\s*(?:(?:cans?|tins?|packs?|packets?|jars?|bottles?|bags?|boxes?|pieces?|pcs?)\s*)?\(/)
      : null;
    const mult = leadCountMatch && Number(leadCountMatch[1]) > 0 ? Number(leadCountMatch[1]) : 1;
    return {
      grams: _ndbRound(mult * num * (isKg ? 1000 : 1), 1),
      estimated: false,
      unit: isKg ? 'kg' : 'g',
    };
  }

  // Strip remaining parenthetical notes (e.g. "1/4 cup (60 ml)" -> "1/4 cup")
  // and prefer left side if slash separates alternative units (e.g. "1 cup / 240 ml", NOT "1/2 cup")
  const noParens = expanded.replace(/\([^)]*\)/g, ' ').replace(/\s+/g, ' ').trim();
  const primarySegment = /[a-z]\s*\//.test(noParens) ? noParens.split(/\s*\/\s*/)[0].trim() : noParens;

  // Vague non-quantitative phrases
  if (/^(to\s*taste|as\s*needed|as\s*required|for\s*seasoning|seasoning|optional|garnish|for\s*garnish|to\s*serve|for\s*serving)$/.test(primarySegment)) {
    return { grams: 2, estimated: true, unit: 'to taste' };
  }
  if (/^(for\s*frying|drizzle|splash|a\s*drizzle|a\s*splash)$/.test(primarySegment)) {
    return { grams: 10, estimated: true, unit: 'drizzle' };
  }

  const { qty, rest, found } = _ndbExtractQuantity(primarySegment);
  const unitText = rest.replace(/^of\s+/i, '').trim();

  if (!found && /\b(?:to\s*taste|as\s*needed|as\s*required)\b/.test(unitText)) {
    return { grams: 2, estimated: true, unit: 'to taste' };
  }

  // 1. Exact mass units (metric & imperial)
  if (/\b(?:kg|kilograms?|kilos?)\b/.test(unitText)) {
    return { grams: _ndbRound(qty * 1000, 1), estimated: false, unit: 'kg' };
  }
  if (/\b(?:mg|milligrams?)\b/.test(unitText)) {
    return { grams: _ndbRound(qty * 0.001, 2), estimated: false, unit: 'mg' };
  }
  if (/\b(?:grams?|gms?|gm|g)\b/.test(unitText)) {
    return { grams: _ndbRound(qty, 1), estimated: false, unit: 'g' };
  }
  if (/\b(?:fl\.?\s*oz|floz|fluid\s*ounces?)\b/.test(unitText)) {
    return { grams: _ndbRound(qty * 30, 1), estimated: true, unit: 'fl oz' };
  }
  if (/\b(?:lbs?|pounds?)\b/.test(unitText)) {
    return { grams: _ndbRound(qty * 453.6, 1), estimated: false, unit: 'lb' };
  }
  if (/\b(?:oz|ounces?)\b/.test(unitText)) {
    return { grams: _ndbRound(qty * 28.35, 1), estimated: false, unit: 'oz' };
  }

  // 2. Metric volume units
  if (/\b(?:ml|mls|milliliters?|millilitres?)\b/.test(unitText)) {
    return { grams: _ndbRound(qty, 1), estimated: true, unit: 'ml' };
  }
  if (/\b(?:l|liters?|litres?)\b/.test(unitText)) {
    return { grams: _ndbRound(qty * 1000, 1), estimated: true, unit: 'l' };
  }

  // 3. Culinary units (with food-aware dry/leafy densities when foodItem is supplied)
  const densities = _ndbCulinaryDensities(foodItem);
  if (/\b(?:cups?|cup)\b/.test(unitText)) {
    return { grams: _ndbRound(qty * densities.cup, 1), estimated: true, unit: 'cup' };
  }
  if (/\b(?:tablespoons?|tbsp|tbs|tblsp|tbl)\b/.test(unitText)) {
    return { grams: _ndbRound(qty * densities.tbsp, 1), estimated: true, unit: 'tbsp' };
  }
  if (/\b(?:teaspoons?|tsp|tsps)\b/.test(unitText)) {
    return { grams: _ndbRound(qty * densities.tsp, 1), estimated: true, unit: 'tsp' };
  }
  if (/\b(?:pints?|pt)\b/.test(unitText)) {
    return { grams: _ndbRound(qty * 473, 1), estimated: true, unit: 'pint' };
  }
  if (/\b(?:quarts?|qts?)\b/.test(unitText)) {
    return { grams: _ndbRound(qty * 946, 1), estimated: true, unit: 'quart' };
  }
  if (/\b(?:pinch|pinches)\b/.test(unitText)) {
    return { grams: _ndbRound(qty * 0.5, 1), estimated: true, unit: 'pinch' };
  }
  if (/\b(?:dash|dashes)\b/.test(unitText)) {
    return { grams: _ndbRound(qty * 0.5, 1), estimated: true, unit: 'dash' };
  }
  if (/\b(?:handfuls?|handful)\b/.test(unitText)) {
    return { grams: _ndbRound(qty * 30, 1), estimated: true, unit: 'handful' };
  }
  if (/\b(?:cloves?|clove)\b/.test(unitText)) {
    const w = (foodItem && foodItem.id === 'garlic' && unitGrams) ? unitGrams : 3;
    return { grams: _ndbRound(qty * w, 1), estimated: true, unit: 'clove' };
  }
  if (/\b(?:slices?|slice)\b/.test(unitText)) {
    return { grams: _ndbRound(qty * 30, 1), estimated: true, unit: 'slice' };
  }
  if (/\b(?:cans?|tins?)\b/.test(unitText)) {
    return { grams: _ndbRound(qty * 400, 1), estimated: true, unit: 'can' };
  }
  if (/\b(?:bunches?|bunch)\b/.test(unitText)) {
    return { grams: _ndbRound(qty * 50, 1), estimated: true, unit: 'bunch' };
  }
  if (/\b(?:scoops?|scoop)\b/.test(unitText)) {
    const w = (foodItem && foodItem.id === 'whey-protein' && unitGrams) ? unitGrams : 30;
    return { grams: _ndbRound(qty * w, 1), estimated: true, unit: 'scoop' };
  }
  if (/\b(?:sprigs?|sprig)\b/.test(unitText)) {
    return { grams: _ndbRound(qty * 2, 1), estimated: true, unit: 'sprig' };
  }
  if (/\b(?:pieces?|pcs?|pc)\b/.test(unitText)) {
    return { grams: _ndbRound(qty * (unitGrams || 60), 1), estimated: true, unit: 'piece' };
  }
  if (/\b(?:packets?|packs?|pkg)\b/.test(unitText)) {
    return { grams: _ndbRound(qty * 100, 1), estimated: true, unit: 'packet' };
  }

  // Whole-item edible weight (e.g. "1 whole" chicken = 1200g, "1 whole" fish = 700g)
  if (foodItem && /\bwhole\b/.test(unitText)) {
    const wholeG = _ndbWholeItemGrams(foodItem);
    if (wholeG !== null) {
      return { grams: _ndbRound((found ? qty : 1) * wholeG, 1), estimated: true, unit: 'whole' };
    }
  }

  // 4. Bare count or food-unit description ("2", "2 large", "3 medium", "2 eggs", "1 fillet")
  if (found) {
    return { grams: _ndbRound(qty * (unitGrams || 60), 1), estimated: true, unit: 'unit' };
  }

  // 5. Fallback for unrecognized text
  return { grams: _ndbRound(unitGrams || 100, 1), estimated: true, unit: unitGrams ? 'unit' : 'default' };
}

// -- FOOD NORMALIZATION, SEARCH & OFFLINE EVALUATION --------------------------

const _NDB_PREP_WORDS = new Set([
  'chopped', 'diced', 'fresh', 'freshly', 'cooked', 'raw', 'minced', 'sliced',
  'large', 'medium', 'small', 'finely', 'roughly', 'thinly', 'thickly',
  'peeled', 'grated', 'shredded', 'crushed', 'cubed', 'halved', 'quartered',
  'boneless', 'skinless', 'organic', 'boiled', 'steamed', 'roasted', 'grilled',
  'baked', 'fried', 'dried', 'frozen', 'canned', 'tinned', 'unsalted', 'salted',
  'natural', 'ripe', 'unripe', 'young', 'baby', 'extra', 'virgin', 'cold',
  'pressed', 'pure', 'real', 'optional', 'to', 'taste', 'of', 'and', 'or', 'in',
  'with', 'for', 'the', 'a', 'an', 'serving', 'garnish', 'trimmed', 'washed',
  'drained', 'rinsed', 'beaten', 'whisked', 'melted', 'softened', 'chilled',
  'warm', 'hot', 'lukewarm', 'room', 'temperature', 'deveined', 'deseeded',
  'seeded', 'pitted', 'cored', 'julienned', 'mashed', 'toasted', 'blanched',
  'smoked', 'marinated', 'seasoned', 'lightly', 'packed', 'heaped', 'level',
  'unsweetened', 'sweetened', 'whole',
]);

const _NDB_GENERIC_WORDS = new Set([
  'powder', 'paste', 'sauce', 'oil', 'milk', 'cream', 'flour', 'bread',
  'cheese', 'juice', 'extract', 'syrup', 'stock', 'broth', 'water',
  'seed', 'nut', 'bean', 'leaf', 'root', 'meat', 'fish', 'fillet',
  'slice', 'chunk', 'butter', 'sugar', 'salt', 'pepper', 'vinegar',
]);

function _ndbNormText(str) {
  return String(str || '')
    .toLowerCase()
    .replace(/\([^)]*\)/g, ' ')
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
}

function _ndbSingularize(word) {
  if (!word || word.length <= 3) return word;
  if (word === 'chilies' || word === 'chillies') return 'chili';
  if (word.endsWith('ies') && word.length > 4) return word.slice(0, -3) + 'y';
  if (word.endsWith('oes') && word.length > 4) return word.slice(0, -2);
  if (/(?:ch|sh|x|z)es$/.test(word) && word.length > 4) return word.slice(0, -2);
  if (word.endsWith('ves') && word.length > 4) {
    if (word === 'leaves') return 'leaf';
    if (word === 'cloves') return 'clove';
    if (word === 'halves') return 'half';
  }
  if (word.endsWith('s') && !word.endsWith('ss') && !word.endsWith('us') && !word.endsWith('is')) {
    return word.slice(0, -1);
  }
  return word;
}

function _ndbCoreTokens(str) {
  const norm = _ndbNormText(str);
  if (!norm) return [];
  const rawTokens = norm.split(' ').filter(Boolean);
  const filtered = rawTokens.filter(t => !_NDB_PREP_WORDS.has(t));
  const use = filtered.length ? filtered : rawTokens;
  return use.map(_ndbSingularize);
}

function _ndbAllFoods() {
  if (!_ndbState.cachedFoods.length) return OFFLINE_FOODS;
  const seen = new Set(OFFLINE_FOODS.map(f => f.id));
  const merged = OFFLINE_FOODS.slice();
  for (const cf of _ndbState.cachedFoods) {
    if (cf && cf.id && !seen.has(cf.id)) {
      seen.add(cf.id);
      merged.push(cf);
    }
  }
  return merged;
}

function findOfflineFood(query) {
  const fullNorm = _ndbNormText(query);
  if (!fullNorm) return null;

  const qTokens = _ndbCoreTokens(query);
  const qCoreStr = qTokens.join(' ');
  const foods = _ndbAllFoods();

  // Pass 1: Exact normalized name match
  for (const food of foods) {
    const nameNorm = _ndbNormText(food.name);
    if (nameNorm === fullNorm) return food;
    const nameCore = _ndbCoreTokens(food.name).join(' ');
    if (qCoreStr && nameCore === qCoreStr) return food;
  }

  // Pass 2: Exact alias match
  for (const food of foods) {
    if (!Array.isArray(food.aliases)) continue;
    for (const alias of food.aliases) {
      const aNorm = _ndbNormText(alias);
      if (!aNorm) continue;
      if (aNorm === fullNorm) return food;
      if (qCoreStr && _ndbCoreTokens(alias).join(' ') === qCoreStr) return food;
    }
  }

  // Pass 3: Scored token match
  if (!qTokens.length) return null;
  const qSet = new Set(qTokens);
  let bestFood = null;
  let bestScore = 0;

  for (const food of foods) {
    const labels = [food.name, ...(Array.isArray(food.aliases) ? food.aliases : [])];
    let foodBest = 0;

    for (const label of labels) {
      const lTokens = _ndbCoreTokens(label);
      if (!lTokens.length) continue;
      const lSet = new Set(lTokens);

      const common = [];
      for (const tok of qSet) {
        if (lSet.has(tok)) common.push(tok);
      }
      if (!common.length) continue;

      // Guard against false matches sharing only a single generic culinary noun
      // (e.g. "miso paste" vs "tomato paste", "fish sauce" vs "soy sauce" / "rui fish")
      if (common.length === 1 && _NDB_GENERIC_WORDS.has(common[0]) && (qSet.size > 1 || lSet.size > 1)) {
        continue;
      }

      const qCov = common.length / qSet.size;
      const lCov = common.length / lSet.size;

      let score = 0;
      if (qCov === 1 && lCov === 1) {
        score = 95;
      } else if (lCov === 1 && qCov >= 0.5) {
        score = 70 + qCov * 20 + Math.min(lSet.size * 4, 12);
      } else if (qCov === 1 && lCov >= 0.5) {
        score = 62 + lCov * 20;
      } else if (qCov >= 0.6 && lCov >= 0.6) {
        score = 55 + ((qCov + lCov) / 2) * 20;
      }

      if (score > foodBest) foodBest = score;
    }

    if (foodBest >= 60) {
      const finalScore = foodBest + (food.source === 'offline' ? 2 : 0);
      if (finalScore > bestScore) {
        bestScore = finalScore;
        bestFood = food;
      }
    }
  }

  return bestFood;
}

function searchOfflineFoods({ query = '', country = '', category = '', limit = 30 } = {}) {
  const countryFilter = _ndbTrimStr(country, 20).toUpperCase();
  const hasCountry = Boolean(countryFilter && countryFilter !== 'ALL');
  const catFilter = _ndbTrimStr(category, 40).toLowerCase();
  const hasCat = Boolean(catFilter && catFilter !== 'all');
  const maxLimit = Number.isFinite(Number(limit)) && Number(limit) > 0
    ? Math.floor(Number(limit))
    : 30;

  const qRaw = _ndbNormText(query);
  const qTokens = _ndbCoreTokens(query);
  const foods = _ndbAllFoods();
  const scored = [];

  for (const item of foods) {
    if (hasCountry && String(item.country || '').toUpperCase() !== countryFilter) continue;
    if (hasCat && String(item.category || '').toLowerCase() !== catFilter) continue;

    let score = item.source === 'offline' ? 2 : 0;

    if (qRaw) {
      const nameNorm = _ndbNormText(item.name);
      const aliasesNorm = Array.isArray(item.aliases) ? item.aliases.map(_ndbNormText).filter(Boolean) : [];
      const hay = `${nameNorm} ${aliasesNorm.join(' ')} ${String(item.category || '').toLowerCase()} ${String(item.brand || '').toLowerCase()}`;
      const hayTokens = new Set(_ndbCoreTokens(hay));

      let matched = false;
      if (nameNorm === qRaw) {
        score += 120;
        matched = true;
      } else if (aliasesNorm.includes(qRaw)) {
        score += 110;
        matched = true;
      } else if (nameNorm.startsWith(qRaw)) {
        score += 80;
        matched = true;
      } else if (aliasesNorm.some(a => a.startsWith(qRaw))) {
        score += 70;
        matched = true;
      } else if (nameNorm.includes(qRaw)) {
        score += 55;
        matched = true;
      } else if (aliasesNorm.some(a => a.includes(qRaw))) {
        score += 45;
        matched = true;
      } else if (qTokens.length && qTokens.every(tok => hayTokens.has(tok) || hay.includes(tok))) {
        score += 30;
        matched = true;
      }

      if (!matched) continue;
    }

    scored.push({ item, score });
  }

  scored.sort((a, b) => (b.score - a.score) || a.item.name.localeCompare(b.item.name));
  return scored.slice(0, maxLimit).map(x => x.item);
}

function _ndbStripNonDeepFry(text) {
  return String(text || '').replace(/\b(?:air|pan)[\s-]*fr(?:y|ied|ying)/gi, ' ');
}

function evaluateIngredientsOffline(ingredients, { servings = 1, recipeContext = null } = {}) {
  const list = Array.isArray(ingredients) ? ingredients : [];
  const rawServings = Number(servings);
  const cleanServings = (Number.isFinite(rawServings) && rawServings > 0) ? rawServings : 1;

  const rawTotal = {
    grams: 0,
    kcal: 0,
    protein: 0,
    carbs: 0,
    fat: 0,
    micros: createEmptyMicros(),
  };

  const matchedItems = [];
  const unmatchedItems = [];
  let totalCount = 0;
  let matchedCount = 0;
  let oilAbsorptionApplied = false;

  const ctxText = recipeContext && typeof recipeContext === 'object'
    ? `${recipeContext.name || ''} ${Array.isArray(recipeContext.steps) ? recipeContext.steps.join(' ') : ''}`
    : '';
  const ctxDeepFry = /(?:deep\s*-?\s*)?fry(?:ing)?/i.test(_ndbStripNonDeepFry(ctxText));
  const allFoodsById = new Map(_ndbAllFoods().map(f => [f.id, f]));

  for (let entryIdx = 0; entryIdx < list.length; entryIdx++) {
    const entry = list[entryIdx];
    let name = '';
    let measure = '';
    let explicitGrams = null;
    let explicitFoodId = '';
    let ingredientIndex = entryIdx;

    if (Array.isArray(entry)) {
      name = _ndbTrimStr(entry[0], 140);
      const second = entry[1];
      const numSecond = _ndbValidNonNeg(second);
      if (typeof second === 'number' && numSecond !== null) {
        explicitGrams = numSecond;
      } else if (typeof second === 'string') {
        if (/^\d+(?:\.\d+)?$/.test(second.trim())) {
          explicitGrams = Number(second.trim());
        } else {
          measure = _ndbTrimStr(second, 100);
        }
      }
    } else if (entry && typeof entry === 'object') {
      name = _ndbTrimStr(entry.name || entry.ingredient, 140);
      measure = entry.measure != null ? _ndbTrimStr(entry.measure, 100) : '';
      const numGrams = _ndbValidNonNeg(entry.grams);
      if (numGrams !== null) explicitGrams = numGrams;
      if (typeof entry.foodId === 'string' && entry.foodId.trim()) {
        explicitFoodId = entry.foodId.trim();
      }
      if (Number.isInteger(entry.ingredientIndex) && entry.ingredientIndex >= 0) {
        ingredientIndex = entry.ingredientIndex;
      }
    }

    if (!name) continue;
    totalCount++;

    const food = (explicitFoodId && allFoodsById.get(explicitFoodId)) || findOfflineFood(name);
    const parsed = explicitGrams !== null
      ? { grams: _ndbRound(explicitGrams, 1), estimated: false, unit: 'g' }
      : parseIngredientMeasureToGrams(measure, food);

    if (food) {
      matchedCount++;
      let effectiveGrams = parsed.grams;
      let rawGrams = null;
      let absorbed = false;

      if (_ndbIsCookingOilOrFat(food) && parsed.grams > 0) {
        const cleanMeasure = _ndbStripNonDeepFry(measure);
        const cleanName = _ndbStripNonDeepFry(name);
        const deepFryCue = /(?:deep\s*-?\s*)?fry(?:ing)?|quarts?|\bqts?\b/i.test(cleanMeasure)
          || /(?:deep\s*-?\s*)?fry(?:ing)?/i.test(cleanName)
          || parsed.grams >= 200
          || (ctxDeepFry && parsed.grams >= 100);
        if (deepFryCue) {
          const absorbedEst = Math.round(Math.min(Math.max(15 * cleanServings, parsed.grams * 0.08), 45 * cleanServings) * 10) / 10;
          if (absorbedEst < parsed.grams) {
            rawGrams = _ndbRound(parsed.grams, 1);
            effectiveGrams = absorbedEst;
            absorbed = true;
            oilAbsorptionApplied = true;
          }
        }
      }

      const factor = effectiveGrams / 100;
      rawTotal.grams += effectiveGrams;
      rawTotal.kcal += (food.kcal || 0) * factor;
      rawTotal.protein += (food.protein || 0) * factor;
      rawTotal.carbs += (food.carbs || 0) * factor;
      rawTotal.fat += (food.fat || 0) * factor;

      for (const key of NUTRITION_MICRO_KEYS) {
        const microVal = food.micros && Number.isFinite(Number(food.micros[key])) ? Number(food.micros[key]) : 0;
        rawTotal.micros[key] += microVal * factor;
      }

      const itemRec = {
        ingredientIndex,
        name,
        measure,
        grams: _ndbRound(effectiveGrams, 1),
        estimated: parsed.estimated,
        unit: parsed.unit,
        foodId: food.id,
        foodName: food.name,
        source: food.source || 'offline',
        kcal: _ndbRound((food.kcal || 0) * factor, 1),
        protein: _ndbRound((food.protein || 0) * factor, 1),
        carbs: _ndbRound((food.carbs || 0) * factor, 1),
        fat: _ndbRound((food.fat || 0) * factor, 1),
      };
      if (absorbed) {
        itemRec.rawGrams = rawGrams;
        itemRec.absorbed = true;
      }
      matchedItems.push(itemRec);
    } else {
      unmatchedItems.push({
        ingredientIndex,
        name,
        measure,
        grams: _ndbRound(parsed.grams, 1),
        estimated: parsed.estimated,
        unit: parsed.unit,
      });
    }
  }

  const total = sanitizeNutritionTotals(rawTotal);

  const rawPerServing = {
    grams: rawTotal.grams / cleanServings,
    kcal: rawTotal.kcal / cleanServings,
    protein: rawTotal.protein / cleanServings,
    carbs: rawTotal.carbs / cleanServings,
    fat: rawTotal.fat / cleanServings,
    micros: createEmptyMicros(),
  };
  for (const key of NUTRITION_MICRO_KEYS) {
    rawPerServing.micros[key] = rawTotal.micros[key] / cleanServings;
  }
  const perServing = sanitizeNutritionTotals(rawPerServing);

  const coveragePct = totalCount > 0 ? Math.round((matchedCount / totalCount) * 100) : 0;
  const needsAIEvaluation = unmatchedItems.length > 0 || coveragePct < 80;

  return {
    total,
    perServing,
    servings: cleanServings,
    matchedCount,
    totalCount,
    coveragePct,
    matchedItems,
    unmatchedItems,
    needsAIEvaluation,
    oilAbsorptionApplied,
    source: 'offline',
  };
}

function assessRecipeHealth(recipe) {
  if (!recipe || typeof recipe !== 'object') {
    return { grade: 'balanced', flags: [], swapSuggestions: {} };
  }

  const rawServings = Number(recipe.servings);
  const servings = (Number.isFinite(rawServings) && rawServings > 0) ? rawServings : 1;
  const ingredients = Array.isArray(recipe.ingredients) ? recipe.ingredients : [];
  const ev = (recipe.evaluation && typeof recipe.evaluation === 'object' && recipe.evaluation.perServing)
    ? recipe.evaluation
    : evaluateIngredientsOffline(ingredients, { servings, recipeContext: recipe });

  const ps = ev && ev.perServing ? ev.perServing : { kcal: 0, protein: 0, carbs: 0, fat: 0, micros: createEmptyMicros() };
  const kcal = Number(ps.kcal) || 0;
  const protein = Number(ps.protein) || 0;
  const fat = Number(ps.fat) || 0;
  const sodium = Number(ps.micros && ps.micros.sodium_mg) || 0;
  const proteinRatio = kcal > 0 ? (protein * 4) / kcal : 0;
  const fatRatio = kcal > 0 ? (fat * 9) / kcal : 0;

  const stepsText = Array.isArray(recipe.steps) ? recipe.steps.join(' ') : '';
  const nameAndStepsText = `${recipe.name || ''} ${stepsText}`;
  const recipeText = `${recipe.name || ''} ${recipe.category || ''} ${stepsText}`;
  const allFoodsById = new Map(_ndbAllFoods().map(f => [f.id, f]));
  const matchedList = Array.isArray(ev && ev.matchedItems) ? ev.matchedItems : [];
  const matchedByIdx = new Map();
  let totalMatchedOilGrams = 0;
  for (const item of matchedList) {
    if (!item || typeof item !== 'object') continue;
    if (Number.isInteger(item.ingredientIndex)) {
      matchedByIdx.set(item.ingredientIndex, item);
    }
    const mFood = (item.foodId && allFoodsById.get(item.foodId)) || (item.name ? findOfflineFood(item.name) : null);
    if (mFood && _ndbIsCookingOilOrFat(mFood)) {
      totalMatchedOilGrams += Number(item.grams) || 0;
    }
  }

  const hasModeledDeepFry = Boolean(ev && ev.oilAbsorptionApplied)
    || matchedList.some(m => m && (m.absorbed || (m.rawGrams && m.rawGrams >= 200)));
  const explicitlyAirOrOven = /\b(?:air[\s-]*fr(?:y|ied|ying)|oven[\s-]*baked)\b/i.test(nameAndStepsText);
  const lowOilMatchedEval = matchedList.length > 0 && !hasModeledDeepFry && totalMatchedOilGrams <= 20 * servings;
  const isDeepFried = hasModeledDeepFry
    || (!explicitlyAirOrOven
      && !lowOilMatchedEval
      && /\b(?:deep[\s-]*fr(?:y|ied|ying)|fried\s+chicken|french\s+fries|tempura)\b/i.test(recipeText));

  let refinedFlourGrams = 0;
  let sugarGrams = 0;
  const swapSuggestions = {};

  for (let idx = 0; idx < ingredients.length; idx++) {
    const ing = ingredients[idx];
    if (!ing || typeof ing !== 'object') continue;
    const ingName = _ndbTrimStr(ing.name || ing.ingredient, 140);
    const ingMeasure = _ndbTrimStr(ing.measure, 100);
    if (!ingName) continue;

    const ingIdx = (Number.isInteger(ing.ingredientIndex) && ing.ingredientIndex >= 0) ? ing.ingredientIndex : idx;
    const matched = matchedByIdx.get(ingIdx) || null;
    const food = (matched && matched.foodId && allFoodsById.get(matched.foodId))
      || (typeof ing.foodId === 'string' && ing.foodId.trim() && allFoodsById.get(ing.foodId.trim()))
      || findOfflineFood(ingName);
    if (!food) continue;

    const parsedG = matched
      ? Number(matched.grams) || 0
      : (Number.isFinite(Number(ing.grams)) && Number(ing.grams) > 0
        ? Number(ing.grams)
        : parseIngredientMeasureToGrams(ingMeasure, food).grams);
    const grams = _ndbRound(Math.max(0, parsedG), 1);
    const rawGrams = matched && matched.rawGrams ? Number(matched.rawGrams) : grams;

    if (food.id === 'all-purpose-flour') refinedFlourGrams += grams;
    if (food.id === 'sugar') sugarGrams += grams;

    const opts = [];
    if (_ndbIsCookingOilOrFat(food) && food.id !== 'butter' && food.id !== 'ghee') {
      const heavyOil = Boolean(matched && matched.absorbed)
        || rawGrams >= 200
        || /(?:deep\s*-?\s*)?fry(?:ing)?|quarts?|\bqts?\b/i.test(_ndbStripNonDeepFry(`${ingName} ${ingMeasure}`))
        || grams > 20;
      if (heavyOil) {
        opts.push({
          name: 'Olive Oil (Air-Fry / Bake)',
          foodId: 'olive-oil',
          grams: 15,
          measure: '1 tbsp',
          reason: 'Air-fry or bake with 1 tbsp olive oil instead of deep-frying',
        });
        opts.push({
          name: 'Olive Oil (Light Spray)',
          foodId: 'olive-oil',
          grams: 7.5,
          measure: '1/2 tbsp',
          reason: 'Minimal oil mist for crispiness with ~66 kcal total',
        });
      }
    } else if (food.id === 'butter' || food.id === 'ghee') {
      const halfG = Math.max(5, _ndbRound(grams * 0.5, 1));
      opts.push({
        name: 'Olive Oil (Half Amount)',
        foodId: 'olive-oil',
        grams: halfG,
        measure: `${halfG}g`,
        reason: 'Cuts saturated fat and calories by 50%',
      });
      if (grams >= 20) {
        opts.push({
          name: 'Greek Yogurt',
          foodId: 'greek-yogurt',
          grams: Math.max(15, grams),
          measure: `${Math.max(15, grams)}g`,
          reason: 'Adds lean protein and creaminess with far fewer calories',
        });
      }
    } else if (food.id === 'heavy-cream') {
      opts.push({
        name: 'Greek Yogurt',
        foodId: 'greek-yogurt',
        grams: Math.max(15, grams),
        measure: `${Math.max(15, grams)}g`,
        reason: 'Creamy texture with ~80% fewer calories and 3x more protein',
      });
      opts.push({
        name: 'Whole Milk (Lighter Base)',
        foodId: 'milk',
        grams: Math.max(30, grams),
        measure: `${Math.max(30, grams)}g`,
        reason: 'Lighter sauce base than heavy cream',
      });
    } else if (food.id === 'all-purpose-flour') {
      opts.push({
        name: 'Atta (Whole Wheat Flour)',
        foodId: 'whole-wheat-flour-atta',
        grams: Math.max(10, grams),
        measure: ingMeasure || `${Math.max(10, grams)}g`,
        reason: '4x more fiber and higher protein than refined white flour',
      });
      const coatG = Math.max(10, _ndbRound(grams * 0.85, 1));
      opts.push({
        name: 'Rolled Oats (Ground Coating)',
        foodId: 'oats',
        grams: coatG,
        measure: `${coatG}g`,
        reason: 'High-fiber whole-grain crisp coating or binder',
      });
      opts.push({
        name: 'Besan (Chickpea Flour)',
        foodId: 'besan',
        grams: coatG,
        measure: `${coatG}g`,
        reason: '2x protein and high fiber for savory coatings',
      });
    } else if (food.id === 'sugar') {
      const halfSugar = Math.max(2, _ndbRound(grams * 0.5, 1));
      opts.push({
        name: 'Sugar (Half Amount)',
        foodId: 'sugar',
        grams: halfSugar,
        measure: `${halfSugar}g`,
        reason: 'Cuts added sugar and calories in half',
      });
      const lightHoney = Math.max(5, _ndbRound(grams * 0.4, 1));
      opts.push({
        name: 'Honey (Light Drizzle)',
        foodId: 'honey',
        grams: lightHoney,
        measure: `${lightHoney}g`,
        reason: 'Less refined sugar with richer sweetness',
      });
    } else if (food.id === 'salt' || food.id === 'celery-salt' || food.id === 'onion-salt') {
      const halfSalt = Math.max(1, _ndbRound(grams * 0.5, 1));
      opts.push({
        name: 'Salt (Half Amount)',
        foodId: 'salt',
        grams: halfSalt,
        measure: `${halfSalt}g`,
        reason: 'Cuts sodium by 50% while keeping seasoning balanced',
      });
      opts.push({
        name: 'Garlic Powder & Herbs (Low Sodium)',
        foodId: 'garlic-powder',
        grams: Math.max(2, _ndbRound(Math.min(grams, 6), 1)),
        measure: '1 tsp',
        reason: 'Savory seasoning boost with virtually zero sodium',
      });
    } else if (food.id === 'soy-sauce') {
      const halfSoy = Math.max(5, _ndbRound(grams * 0.5, 1));
      opts.push({
        name: 'Soy Sauce (Half Amount)',
        foodId: 'soy-sauce',
        grams: halfSoy,
        measure: `${halfSoy}g`,
        reason: 'Cuts sauce sodium in half',
      });
    } else if (food.id === 'chicken-thigh' || food.id === 'beef-lean' || food.id === 'mutton-goat') {
      opts.push({
        name: 'Chicken Breast (Leaner Cut)',
        foodId: 'chicken-breast',
        grams: Math.max(50, grams),
        measure: `${Math.max(50, grams)}g`,
        reason: 'Higher protein and lower fat per 100g',
      });
    } else if (food.id === 'chicken-breast' && (/\bwhole\b/i.test(ingMeasure) || isDeepFried) && grams > 200 * servings) {
      const leanG = _ndbRound(200 * servings, 1);
      opts.push({
        name: 'Skinless Chicken Breast (Portioned)',
        foodId: 'chicken-breast',
        grams: leanG,
        measure: `${leanG}g`,
        reason: 'Lean skinless breast portions reduce excess fat and calories',
      });
    } else if (food.id === 'cheddar-cheese') {
      const halfCheese = Math.max(15, _ndbRound(grams * 0.5, 1));
      opts.push({
        name: 'Cheddar Cheese (Half Amount)',
        foodId: 'cheddar-cheese',
        grams: halfCheese,
        measure: `${halfCheese}g`,
        reason: 'Keeps cheesy flavor with 50% less fat and calories',
      });
      opts.push({
        name: 'Paneer (Lower Sodium)',
        foodId: 'paneer',
        grams: Math.max(20, grams),
        measure: `${Math.max(20, grams)}g`,
        reason: 'Fewer calories and dramatically lower sodium than cheddar',
      });
    } else if (food.id === 'steamed-white-rice' || food.id === 'basmati-rice' || food.id === 'pasta') {
      opts.push({
        name: 'Brown Rice (Higher Fiber)',
        foodId: 'brown-rice',
        grams: Math.max(50, grams),
        measure: `${Math.max(50, grams)}g`,
        reason: 'Higher fiber and magnesium for steadier satiety',
      });
      opts.push({
        name: 'Quinoa (Higher Protein)',
        foodId: 'quinoa',
        grams: Math.max(50, grams),
        measure: `${Math.max(50, grams)}g`,
        reason: 'More protein and fiber per serving',
      });
    }

    if (opts.length) {
      swapSuggestions[ingIdx] = opts;
    }
  }

  const flags = [];
  if (isDeepFried) {
    flags.push({ code: 'deep_fried', label: 'Deep-fried / heavy oil', severity: 'high' });
  }
  if (kcal >= 850) {
    flags.push({ code: 'high_kcal', label: `Very high calories (${Math.round(kcal)} kcal/srv)`, severity: 'high' });
  } else if (kcal >= 650) {
    flags.push({ code: 'moderate_kcal', label: `Calorie-dense (${Math.round(kcal)} kcal/srv)`, severity: 'medium' });
  }
  if (fat >= 35 || (kcal >= 250 && fatRatio >= 0.48)) {
    flags.push({ code: 'high_fat', label: `High fat (${_ndbRound(fat, 1)}g/srv)`, severity: 'high' });
  } else if (fat >= 22 || (kcal >= 250 && fatRatio >= 0.38)) {
    flags.push({ code: 'moderate_fat', label: `Elevated fat (${_ndbRound(fat, 1)}g/srv)`, severity: 'medium' });
  }
  if (sodium >= 1200) {
    flags.push({ code: 'high_sodium', label: `Very high sodium (${Math.round(sodium)} mg/srv)`, severity: 'high' });
  } else if (sodium >= 800) {
    flags.push({ code: 'elevated_sodium', label: `High sodium (${Math.round(sodium)} mg/srv)`, severity: 'medium' });
  }
  if (kcal >= 200 && proteinRatio < 0.15) {
    flags.push({ code: 'low_protein', label: `Low protein density (${Math.round(proteinRatio * 100)}% kcal)`, severity: 'medium' });
  }
  if ((refinedFlourGrams / servings) >= 60 || (sugarGrams / servings) >= 20) {
    flags.push({ code: 'refined_carbs', label: 'Refined flour / added sugar', severity: 'medium' });
  }

  const highCount = flags.filter(f => f.severity === 'high').length;
  const medCount = flags.filter(f => f.severity === 'medium').length;
  let grade = 'balanced';
  if (highCount >= 2 || (highCount >= 1 && medCount >= 2) || (isDeepFried && (highCount >= 1 || medCount >= 1)) || kcal >= 900) {
    grade = 'heavy';
  } else if (highCount >= 1 || medCount >= 1) {
    grade = 'moderate';
  }

  return { grade, flags, swapSuggestions };
}

// -- OPEN FOOD FACTS NORMALIZATION, SEARCH & BARCODE LOOKUP -------------------

function normalizeOpenFoodFactsProduct(raw) {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;

  const name = _ndbTrimStr(
    raw.product_name || raw.product_name_en || raw.generic_name || raw.generic_name_en,
    140
  );
  if (!name) return null;

  const n = (raw.nutriments && typeof raw.nutriments === 'object' && !Array.isArray(raw.nutriments))
    ? raw.nutriments
    : null;
  if (!n) return null;

  const kcalDirect = _ndbValidNonNeg(n['energy-kcal_100g']);
  const energyKj = _ndbValidNonNeg(n['energy_100g'] !== undefined ? n['energy_100g'] : n['energy-kj_100g']);
  const kcalVal = kcalDirect !== null ? kcalDirect : (energyKj !== null ? energyKj / 4.184 : null);

  const proteinVal = _ndbValidNonNeg(n['proteins_100g']);
  const carbsVal = _ndbValidNonNeg(n['carbohydrates_100g']);
  const fatVal = _ndbValidNonNeg(n['fat_100g']);

  if (kcalVal === null && proteinVal === null && carbsVal === null && fatVal === null) {
    return null;
  }

  const readScaled = (key, mult = 1, fallbackKey = null, fallbackMult = 1) => {
    const primary = _ndbValidNonNeg(n[key]);
    if (primary !== null) return primary * mult;
    if (fallbackKey) {
      const fb = _ndbValidNonNeg(n[fallbackKey]);
      if (fb !== null) return fb * fallbackMult;
    }
    return 0;
  };

  const rawMicros = {
    fiber_g: readScaled('fiber_100g', 1),
    sodium_mg: readScaled('sodium_100g', 1000, 'salt_100g', 400),
    potassium_mg: readScaled('potassium_100g', 1000),
    calcium_mg: readScaled('calcium_100g', 1000),
    iron_mg: readScaled('iron_100g', 1000),
    magnesium_mg: readScaled('magnesium_100g', 1000),
    zinc_mg: readScaled('zinc_100g', 1000),
    phosphorus_mg: readScaled('phosphorus_100g', 1000),
    folate_mcg: readScaled('vitamin-b9_100g', 1e6, 'folates_100g', 1e6),
    vitamin_a_mcg: readScaled('vitamin-a_100g', 1e6),
    vitamin_c_mg: readScaled('vitamin-c_100g', 1000),
    vitamin_d_mcg: readScaled('vitamin-d_100g', 1e6),
    vitamin_e_mg: readScaled('vitamin-e_100g', 1000),
    vitamin_k_mcg: readScaled('vitamin-k_100g', 1e6),
    vitamin_b12_mcg: readScaled('vitamin-b12_100g', 1e6),
  };

  const clean = sanitizeNutritionTotals({
    grams: 100,
    kcal: kcalVal !== null ? kcalVal : 0,
    protein: proteinVal !== null ? proteinVal : 0,
    carbs: carbsVal !== null ? carbsVal : 0,
    fat: fatVal !== null ? fatVal : 0,
    micros: rawMicros,
  });

  const barcode = String(raw.code || raw._id || '').replace(/[^0-9]/g, '');
  const brand = _ndbTrimStr(raw.brands, 100);
  const id = barcode ? `off_${barcode}` : `off_${_ndbSlugify(name) || 'item'}`;

  const countriesText = `${raw.countries || ''} ${Array.isArray(raw.countries_tags) ? raw.countries_tags.join(' ') : ''}`.toLowerCase();
  const country = /\bbangladesh\b/.test(countriesText) ? 'BD' : 'INT';

  const servingQty = _ndbValidNonNeg(raw.serving_quantity);
  const unitGrams = (servingQty !== null && servingQty > 0) ? _ndbRound(servingQty, 1) : 100;

  const aliases = [name.toLowerCase()];
  if (brand && !name.toLowerCase().includes(brand.toLowerCase())) {
    aliases.push(`${brand.toLowerCase()} ${name.toLowerCase()}`);
  }

  return {
    id,
    barcode,
    name,
    brand,
    aliases,
    country,
    category: 'packaged',
    kcal: clean.kcal,
    protein: clean.protein,
    carbs: clean.carbs,
    fat: clean.fat,
    unitGrams,
    micros: clean.micros,
    thumb: _ndbSanitizeHttpsUrl(raw.image_front_small_url || raw.image_small_url || raw.image_url || ''),
    source: 'openfoodfacts',
  };
}

async function searchOpenFoodFacts(query, { limit = 15, fetchImpl } = {}) {
  const q = _ndbTrimStr(query, 120);
  const maxLimit = Number.isFinite(Number(limit)) && Number(limit) > 0
    ? Math.min(50, Math.floor(Number(limit)))
    : 15;

  if (!q) {
    return { ok: true, items: [], fromCache: false, error: null };
  }

  if (!_ndbState.hydrated && typeof indexedDB !== 'undefined') {
    await hydrateNutritionDbFromIDB();
  }

  const fetcher = typeof fetchImpl === 'function'
    ? fetchImpl
    : (typeof fetch === 'function' ? fetch : null);

  const offlineFallback = errMsg => ({
    ok: false,
    items: searchOfflineFoods({ query: q, limit: maxLimit }),
    fromCache: true,
    error: errMsg,
  });

  if (typeof navigator !== 'undefined' && navigator && navigator.onLine === false && typeof fetchImpl !== 'function') {
    return offlineFallback('Offline mode: showing local/cached foods');
  }

  if (!fetcher) {
    return offlineFallback('Fetch API unavailable');
  }

  const url = `${OFF_SEARCH_URL}?search_terms=${encodeURIComponent(q)}&search_simple=1&action=process&json=1&page_size=${maxLimit}`;
  try {
    const res = await fetcher(url);
    if (!res || !res.ok) {
      const msg = `HTTP ${res && res.status ? res.status : 'error'} from Open Food Facts`;
      _ndbState.error = msg;
      return offlineFallback(msg);
    }
    const data = await res.json();
    const products = Array.isArray(data && data.products) ? data.products : [];
    const seen = new Set();
    const items = [];

    for (const raw of products) {
      const norm = normalizeOpenFoodFactsProduct(raw);
      if (!norm || seen.has(norm.id)) continue;
      seen.add(norm.id);
      items.push(norm);
      _ndbUpsertCachedFood(norm);
      await _ndbWriteIDB(NUTRITION_DB_FOODS_STORE, norm.id, norm);
      if (items.length >= maxLimit) break;
    }

    _ndbState.error = null;
    return { ok: true, items, fromCache: false, error: null };
  } catch (err) {
    const msg = err && err.message ? String(err.message) : String(err);
    _ndbState.error = msg;
    return offlineFallback(msg);
  }
}

async function lookupOpenFoodFactsBarcode(barcode, { fetchImpl } = {}) {
  const cleanBarcode = String(barcode || '').replace(/[^0-9]/g, '');
  if (!cleanBarcode || cleanBarcode.length < 4) {
    return { ok: false, item: null, fromCache: false, error: 'Invalid barcode' };
  }

  // 1. Check memory cache
  if (_ndbState.barcodeMap.has(cleanBarcode)) {
    return { ok: true, item: _ndbState.barcodeMap.get(cleanBarcode), fromCache: true, error: null };
  }

  // 2. Check IndexedDB cache
  const cacheKey = `off_${cleanBarcode}`;
  const idbHit = await _ndbReadOneIDB(NUTRITION_DB_FOODS_STORE, cacheKey);
  if (idbHit && typeof idbHit === 'object' && idbHit.id && idbHit.name) {
    const totals = sanitizeNutritionTotals(idbHit);
    const cleanItem = {
      ...idbHit,
      kcal: totals.kcal,
      protein: totals.protein,
      carbs: totals.carbs,
      fat: totals.fat,
      micros: totals.micros,
      thumb: _ndbSanitizeHttpsUrl(idbHit.thumb || ''),
      source: idbHit.source || 'openfoodfacts',
    };
    _ndbUpsertCachedFood(cleanItem);
    return { ok: true, item: cleanItem, fromCache: true, error: null };
  }

  const fetcher = typeof fetchImpl === 'function'
    ? fetchImpl
    : (typeof fetch === 'function' ? fetch : null);

  if (typeof navigator !== 'undefined' && navigator && navigator.onLine === false && typeof fetchImpl !== 'function') {
    return { ok: false, item: null, fromCache: false, error: 'Offline mode: barcode not in cache' };
  }
  if (!fetcher) {
    return { ok: false, item: null, fromCache: false, error: 'Fetch API unavailable' };
  }

  const url = `${OFF_PRODUCT_URL}/${encodeURIComponent(cleanBarcode)}.json`;
  try {
    const res = await fetcher(url);
    if (!res || !res.ok) {
      const msg = `HTTP ${res && res.status ? res.status : 'error'} from Open Food Facts`;
      _ndbState.error = msg;
      return { ok: false, item: null, fromCache: false, error: msg };
    }
    const data = await res.json();
    if (!data || data.status === 0 || !data.product) {
      return { ok: false, item: null, fromCache: false, error: 'Product not found' };
    }
    const productRaw = { ...data.product, code: data.product.code || cleanBarcode };
    const item = normalizeOpenFoodFactsProduct(productRaw);
    if (!item) {
      return { ok: false, item: null, fromCache: false, error: 'Product missing macro nutrition data' };
    }
    _ndbUpsertCachedFood(item);
    await _ndbWriteIDB(NUTRITION_DB_FOODS_STORE, item.id, item);
    _ndbState.error = null;
    return { ok: true, item, fromCache: false, error: null };
  } catch (err) {
    const msg = err && err.message ? String(err.message) : String(err);
    _ndbState.error = msg;
    return { ok: false, item: null, fromCache: false, error: msg };
  }
}

// -- THEMEALDB NORMALIZATION, SEARCH & LOOKUP ---------------------------------

function _ndbExtractSteps(instructions) {
  if (Array.isArray(instructions)) {
    return instructions.map(s => _ndbTrimStr(s, 500)).filter(Boolean);
  }
  const raw = String(instructions || '').replace(/\r\n/g, '\n').replace(/\r/g, '\n').trim();
  if (!raw) return [];
  let lines = raw.split(/\n+/)
    .map(line => line.replace(/^\s*(?:step\s*\d+\s*[:.)-]?\s*|\d+\s*[.)]\s*)/i, '').trim())
    .filter(line => line && !/^step\s*\d+$/i.test(line));
  if (lines.length === 1 && lines[0].length > 220) {
    const sentences = lines[0].split(/(?<=[.!?])\s+(?=[A-Z])/).map(s => s.trim()).filter(Boolean);
    if (sentences.length > 1) lines = sentences;
  }
  return lines.map(s => _ndbTrimStr(s, 500)).filter(Boolean);
}

function _ndbDetectDietaryContains(name, category, tags, ingredients) {
  const ingText = Array.isArray(ingredients)
    ? ingredients.map(i => (typeof i === 'string' ? i : (i && i.name) || '')).join(' ')
    : '';
  const combined = `${name || ''} ${category || ''} ${tags || ''} ${ingText}`.toLowerCase();
  const catLower = String(category || '').trim().toLowerCase();

  const contains = [];

  // Pork
  if (
    catLower === 'pork' ||
    /\b(?:pork|bacon|ham|prosciutto|pancetta|pepperoni|salami|chorizo|lard|gammon|parma\s*ham|serrano\s*ham|guanciale|bratwurst|spare\s*ribs)\b/.test(combined)
  ) {
    contains.push('pork');
  }

  // Alcohol (excluding vinegars and non-alcoholic ginger ale / root beer)
  const alcoholText = combined
    .replace(/\b(?:red\s+wine|white\s+wine|apple\s+cider|cider|sherry|champagne|malt|rice\s+wine|wine)\s+vinegar\b/g, ' ')
    .replace(/\b(?:ginger\s+ale|root\s+beer)\b/g, ' ');
  if (
    /\b(?:wine|shaoxing|mirin|sake|beer|ale|stout|lager|cider|rum|vodka|whiskey|whisky|bourbon|brandy|cognac|gin|tequila|liqueur|marsala|sherry|vermouth|champagne|prosecco|amaretto|kahlua|baileys|kirsch|guinness|alcohol|liquor)\b/.test(alcoholText)
  ) {
    contains.push('alcohol');
  }

  // Meat
  if (
    contains.includes('pork') ||
    ['beef', 'chicken', 'lamb', 'goat', 'pork'].includes(catLower) ||
    /\b(?:beef|chicken|mutton|lamb|goat|turkey|duck|veal|venison|steak|minced\s*beef|ground\s*beef|beef\s*mince|lamb\s*mince|sausage|meatball|meat|poultry|chicken\s*stock|beef\s*stock|chicken\s*broth|beef\s*broth)\b/.test(combined)
  ) {
    contains.push('meat');
  }

  // Fish / Seafood
  if (
    catLower === 'seafood' ||
    /\b(?:fish|salmon|tuna|cod|haddock|mackerel|sardine|sardines|anchovy|anchovies|trout|tilapia|rui|rohu|hilsha|hilsa|ilish|pangas|seafood|prawn|prawns|shrimp|shrimps|crab|lobster|mussel|mussels|clam|clams|squid|calamari|oyster|scallop|pollock|halibut|sea\s*bass|snapper)\b/.test(combined)
  ) {
    contains.push('fish');
  }

  // Egg (word-bounded so "eggplant" is not flagged)
  if (/\b(?:egg|eggs|mayonnaise|mayo)\b/.test(combined)) {
    contains.push('egg');
  }

  // Dairy (excluding plant milks and nut/cocoa butters)
  const dairyText = combined
    .replace(/\b(?:coconut|almond|oat|soy|soya|rice|cashew|hemp)\s+(?:milk|cream|yogurt|yoghurt)\b/g, ' ')
    .replace(/\b(?:peanut|almond|cashew|sunflower|cocoa|shea|apple|pumpkin)\s+butter\b/g, ' ');
  if (
    /\b(?:milk|butter|ghee|cheese|cheddar|mozzarella|parmesan|feta|paneer|ricotta|mascarpone|brie|gouda|gruyere|yogurt|yoghurt|curd|dahi|doi|cream|buttermilk|whey|casein)\b/.test(dairyText)
  ) {
    contains.push('dairy');
  }

  return contains;
}

function normalizeMealDbRecipe(raw) {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;

  const idMeal = _ndbTrimStr(raw.idMeal, 40);
  const name = _ndbTrimStr(raw.strMeal || raw.name, 160);
  if (!idMeal || !name) return null;

  const category = _ndbTrimStr(raw.strCategory || raw.category, 80);
  const area = _ndbTrimStr(raw.strArea || raw.area, 80);
  const thumb = _ndbSanitizeHttpsUrl(raw.strMealThumb || raw.thumb || '');
  const youtube = _ndbSanitizeHttpsUrl(raw.strYoutube || raw.youtube || '');
  const steps = _ndbExtractSteps(raw.strInstructions !== undefined ? raw.strInstructions : raw.steps);

  const ingredients = [];
  for (let i = 1; i <= 20; i++) {
    const ingName = _ndbTrimStr(raw[`strIngredient${i}`], 120);
    if (!ingName) continue;
    const ingMeasure = _ndbTrimStr(raw[`strMeasure${i}`], 80);
    ingredients.push({ name: ingName, measure: ingMeasure });
  }
  if (!ingredients.length && Array.isArray(raw.ingredients)) {
    for (const item of raw.ingredients) {
      if (!item || typeof item !== 'object') continue;
      const ingName = _ndbTrimStr(item.name, 120);
      if (!ingName) continue;
      ingredients.push({ name: ingName, measure: _ndbTrimStr(item.measure, 80) });
    }
  }

  const contains = _ndbDetectDietaryContains(name, category, raw.strTags || '', ingredients);
  const halal = !contains.includes('pork') && !contains.includes('alcohol');

  const explicitServings = Number(raw.servings);
  const isSingleServing = /^(?:breakfast|side|snack|starter)$/i.test(category);
  const servings = (Number.isFinite(explicitServings) && explicitServings > 0)
    ? explicitServings
    : (isSingleServing ? 1 : 2);

  const evaluation = evaluateIngredientsOffline(ingredients, {
    servings,
    recipeContext: { name, category, steps },
  });

  return {
    id: `mealdb_${idMeal}`,
    idMeal,
    name,
    category,
    area,
    steps,
    thumb,
    youtube,
    ingredients,
    contains,
    halal,
    servings,
    evaluation,
    stub: false,
    source: 'mealdb',
  };
}

function _ndbFilterCachedRecipes({ query = '', ingredient = '', category = '', halalOnly = true, limit = 20 }) {
  const q = _ndbTrimStr(query, 100).toLowerCase();
  const ing = _ndbTrimStr(ingredient, 100).toLowerCase();
  const cat = _ndbTrimStr(category, 80).toLowerCase();

  return _ndbState.cachedRecipes
    .filter(r => {
      if (!r || r.stub) return false;
      if (halalOnly && !r.halal) return false;
      if (cat && String(r.category || '').toLowerCase() !== cat) return false;
      if (ing) {
        const hasIng = Array.isArray(r.ingredients) && r.ingredients.some(i => String(i.name || '').toLowerCase().includes(ing));
        if (!hasIng) return false;
      }
      if (q) {
        const hay = `${r.name || ''} ${r.category || ''} ${r.area || ''} ${(r.ingredients || []).map(i => i.name).join(' ')}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    })
    .slice(0, limit);
}

async function searchMealDbRecipes({ query = '', ingredient = '', category = '', halalOnly = true, limit = 20, fetchImpl } = {}) {
  const q = _ndbTrimStr(query, 100);
  const ing = _ndbTrimStr(ingredient, 100);
  const cat = _ndbTrimStr(category, 80);
  const maxLimit = Number.isFinite(Number(limit)) && Number(limit) > 0
    ? Math.min(50, Math.floor(Number(limit)))
    : 20;

  if (!_ndbState.hydrated && typeof indexedDB !== 'undefined') {
    await hydrateNutritionDbFromIDB();
  }

  const fallback = errMsg => ({
    ok: false,
    items: _ndbFilterCachedRecipes({ query: q, ingredient: ing, category: cat, halalOnly, limit: maxLimit }),
    fromCache: true,
    error: errMsg,
  });

  const fetcher = typeof fetchImpl === 'function'
    ? fetchImpl
    : (typeof fetch === 'function' ? fetch : null);

  if (typeof navigator !== 'undefined' && navigator && navigator.onLine === false && typeof fetchImpl !== 'function') {
    return fallback('Offline mode: showing cached recipes');
  }
  if (!fetcher) {
    return fallback('Fetch API unavailable');
  }

  let url;
  let isFilterEndpoint = false;
  if (q) {
    url = `${MEALDB_API_BASE}/search.php?s=${encodeURIComponent(q)}`;
  } else if (ing) {
    url = `${MEALDB_API_BASE}/filter.php?i=${encodeURIComponent(ing)}`;
    isFilterEndpoint = true;
  } else if (cat) {
    url = `${MEALDB_API_BASE}/filter.php?c=${encodeURIComponent(cat)}`;
    isFilterEndpoint = true;
  } else {
    url = `${MEALDB_API_BASE}/search.php?s=`;
  }

  try {
    const res = await fetcher(url);
    if (!res || !res.ok) {
      const msg = `HTTP ${res && res.status ? res.status : 'error'} from TheMealDB`;
      _ndbState.error = msg;
      return fallback(msg);
    }
    const data = await res.json();
    const meals = Array.isArray(data && data.meals) ? data.meals : [];
    const items = [];
    const seenIds = new Set();

    for (const raw of meals) {
      if (!raw || typeof raw !== 'object') continue;
      const hasFullDetails = !isFilterEndpoint && (raw.strInstructions !== undefined || raw.strIngredient1 !== undefined);

      if (hasFullDetails) {
        const recipe = normalizeMealDbRecipe(raw);
        if (!recipe || seenIds.has(recipe.id)) continue;
        seenIds.add(recipe.id);
        _ndbUpsertCachedRecipe(recipe);
        await _ndbWriteIDB(NUTRITION_DB_RECIPES_STORE, recipe.id, recipe);
        if (halalOnly && !recipe.halal) continue;
        items.push(recipe);
      } else {
        const idMeal = _ndbTrimStr(raw.idMeal, 40);
        const name = _ndbTrimStr(raw.strMeal, 160);
        if (!idMeal || !name) continue;
        const stubId = `mealdb_${idMeal}`;
        if (seenIds.has(stubId)) continue;
        seenIds.add(stubId);
        const stubContains = _ndbDetectDietaryContains(name, cat, '', []);
        const stubHalal = !stubContains.includes('pork') && !stubContains.includes('alcohol');
        if (halalOnly && !stubHalal) continue;
        items.push({
          id: stubId,
          idMeal,
          name,
          thumb: _ndbSanitizeHttpsUrl(raw.strMealThumb || ''),
          stub: true,
        });
      }

      if (items.length >= maxLimit) break;
    }

    _ndbState.error = null;
    return { ok: true, items, fromCache: false, error: null };
  } catch (err) {
    const msg = err && err.message ? String(err.message) : String(err);
    _ndbState.error = msg;
    return fallback(msg);
  }
}

async function lookupMealDbRecipeById(idMeal, { fetchImpl } = {}) {
  const cleanId = _ndbTrimStr(String(idMeal || '').replace(/^mealdb_/i, ''), 40);
  if (!cleanId) {
    return { ok: false, recipe: null, fromCache: false, error: 'Invalid recipe ID' };
  }

  const cacheKey = `mealdb_${cleanId}`;

  // 1. Check memory cache
  if (_ndbState.recipeMap.has(cacheKey)) {
    const cached = _ndbState.recipeMap.get(cacheKey);
    if (cached && !cached.stub) {
      return { ok: true, recipe: cached, fromCache: true, error: null };
    }
  }

  // 2. Check IndexedDB cache
  const idbHit = await _ndbReadOneIDB(NUTRITION_DB_RECIPES_STORE, cacheKey);
  if (idbHit && typeof idbHit === 'object' && idbHit.id && idbHit.name && !idbHit.stub) {
    const cleanRecipe = {
      ...idbHit,
      thumb: _ndbSanitizeHttpsUrl(idbHit.thumb || ''),
      youtube: _ndbSanitizeHttpsUrl(idbHit.youtube || ''),
    };
    _ndbUpsertCachedRecipe(cleanRecipe);
    return { ok: true, recipe: cleanRecipe, fromCache: true, error: null };
  }

  const fetcher = typeof fetchImpl === 'function'
    ? fetchImpl
    : (typeof fetch === 'function' ? fetch : null);

  if (typeof navigator !== 'undefined' && navigator && navigator.onLine === false && typeof fetchImpl !== 'function') {
    return { ok: false, recipe: null, fromCache: false, error: 'Offline mode: recipe not in cache' };
  }
  if (!fetcher) {
    return { ok: false, recipe: null, fromCache: false, error: 'Fetch API unavailable' };
  }

  const url = `${MEALDB_API_BASE}/lookup.php?i=${encodeURIComponent(cleanId)}`;
  try {
    const res = await fetcher(url);
    if (!res || !res.ok) {
      const msg = `HTTP ${res && res.status ? res.status : 'error'} from TheMealDB`;
      _ndbState.error = msg;
      return { ok: false, recipe: null, fromCache: false, error: msg };
    }
    const data = await res.json();
    const rawMeal = Array.isArray(data && data.meals) ? data.meals[0] : null;
    if (!rawMeal) {
      return { ok: false, recipe: null, fromCache: false, error: 'Recipe not found' };
    }
    const recipe = normalizeMealDbRecipe(rawMeal);
    if (!recipe) {
      return { ok: false, recipe: null, fromCache: false, error: 'Invalid recipe payload' };
    }
    _ndbUpsertCachedRecipe(recipe);
    await _ndbWriteIDB(NUTRITION_DB_RECIPES_STORE, recipe.id, recipe);
    _ndbState.error = null;
    return { ok: true, recipe, fromCache: false, error: null };
  } catch (err) {
    const msg = err && err.message ? String(err.message) : String(err);
    _ndbState.error = msg;
    return { ok: false, recipe: null, fromCache: false, error: msg };
  }
}

// Hydrate cached foods & recipes safely at boot when IndexedDB is available
if (typeof indexedDB !== 'undefined') {
  hydrateNutritionDbFromIDB();
}
