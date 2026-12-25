// ══ CALORIE TRACKER ═════════════════════════════════════
let calorieLog = safeLoad('fitdash_calorie_log', {});
if(!calorieLog || typeof calorieLog !== 'object' || Array.isArray(calorieLog)) calorieLog = {};
let micronutrientLog = safeLoad('fitdash_micronutrient_log', {});
if(!micronutrientLog || typeof micronutrientLog !== 'object' || Array.isArray(micronutrientLog)) micronutrientLog = {};
let recentFoods = safeLoad('fitdash_recent_foods', []);
if(!Array.isArray(recentFoods)) recentFoods = [];
let ingredientBuilder = { name: '', servings: 1, items: [], aiMicros: null };
let _ibDraftVersion = 0;
let savedRecipes = safeLoad('fitdash_saved_recipes', []);
if(!Array.isArray(savedRecipes)) savedRecipes = [];
const COMMON_INGREDIENTS = [
  { name: 'Basmati rice', kcal: 130, protein: 2.4, carbs: 28, fat: 0.3, per: 100, country: 'BD' },
  { name: 'Moong dal', kcal: 105, protein: 7, carbs: 18, fat: 0.4, per: 100, country: 'BD' },
  { name: 'Chicken breast', kcal: 165, protein: 31, carbs: 0, fat: 3.6, per: 100, country: 'INT' },
  { name: 'Egg', kcal: 155, protein: 13, carbs: 1.1, fat: 11, per: 100, country: 'INT' },
  { name: 'Cucumber', kcal: 16, protein: 0.7, carbs: 3.6, fat: 0.1, per: 100, country: 'BD' },
  { name: 'Tomato', kcal: 18, protein: 0.9, carbs: 3.9, fat: 0.2, per: 100, country: 'BD' },
  { name: 'Spinach', kcal: 23, protein: 2.9, carbs: 3.6, fat: 0.4, per: 100, country: 'BD' },
  { name: 'Fish (rui)', kcal: 120, protein: 20, carbs: 0, fat: 4, per: 100, country: 'BD' },
  { name: 'Greek yogurt', kcal: 59, protein: 10, carbs: 3.6, fat: 0.4, per: 100, country: 'INT' },
  { name: 'Potato', kcal: 77, protein: 2, carbs: 17, fat: 0.1, per: 100, country: 'INT' },
];
const COMMON_FOODS = {
  BD: [
    { name: 'Boiled dal', kcal: 110, protein: 7, carbs: 18, fat: 2, grams: 100, country: 'BD' },
    { name: 'Steamed rice', kcal: 170, protein: 3, carbs: 37, fat: 0, grams: 100, country: 'BD' },
    { name: 'Light fish curry (rui)', kcal: 210, protein: 20, carbs: 4, fat: 12, grams: 150, country: 'BD' },
    { name: 'Egg bhuna (1 egg)', kcal: 90, protein: 7, carbs: 1, fat: 6, grams: 70, country: 'BD' },
    { name: 'Cucumber salad', kcal: 45, protein: 1, carbs: 9, fat: 0, grams: 150, country: 'BD' },
    { name: 'Vegetable bhorta', kcal: 85, protein: 2, carbs: 10, fat: 4, grams: 120, country: 'BD' },
  ],
  INT: [
    { name: 'Greek yogurt', kcal: 120, protein: 11, carbs: 4, fat: 6, grams: 150, country: 'INT' },
    { name: 'Oatmeal', kcal: 150, protein: 5, carbs: 27, fat: 3, grams: 40, country: 'INT' },
    { name: 'Grilled chicken breast', kcal: 165, protein: 31, carbs: 0, fat: 4, grams: 120, country: 'INT' },
    { name: 'Mixed salad', kcal: 80, protein: 3, carbs: 10, fat: 3, grams: 180, country: 'INT' },
    { name: 'Brown rice bowl', kcal: 220, protein: 5, carbs: 45, fat: 2, grams: 150, country: 'INT' },
    { name: 'Banana', kcal: 105, protein: 1, carbs: 27, fat: 0, grams: 100, country: 'INT' },
  ]
};

function _clampDishServings(val) {
  const n = Math.round(Number(val));
  if (!Number.isFinite(n) || n < 1) return 1;
  return Math.min(20, n);
}

function _getIngredientDishServings() {
  return _clampDishServings(ingredientBuilder && ingredientBuilder.servings);
}

function _defaultIngredientDishName(items) {
  const unique = [];
  const seen = new Set();
  for (const item of (Array.isArray(items) ? items : [])) {
    const n = String((item && item.name) || '').trim();
    if (!n) continue;
    const key = n.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    unique.push(n);
    if (unique.length === 2) break;
  }
  return unique.length ? unique.join(' + ') : 'Custom dish';
}

function setIngredientDishName(val) {
  ingredientBuilder.name = String(val ?? '');
}

function setIngredientDishServings(val) {
  const clamped = _clampDishServings(val);
  ingredientBuilder.servings = clamped;
  renderIngredientBuilder();
  return clamped;
}

function stepIngredientDishServings(delta) {
  const step = Number.isFinite(Number(delta)) ? Math.trunc(Number(delta)) : 0;
  return setIngredientDishServings(_getIngredientDishServings() + step);
}

function quickAddPresetIngredient(name, grams = 100) {
  const targetName = String(name || '').trim().toLowerCase();
  if (!targetName) return null;
  const preset = COMMON_INGREDIENTS.find(i => i.name.toLowerCase() === targetName);
  if (!preset) return null;
  const g = Number(grams);
  const safeGrams = (Number.isFinite(g) && g > 0) ? g : 100;
  const per = (Number.isFinite(Number(preset.per)) && Number(preset.per) > 0) ? Number(preset.per) : 100;
  const factor = safeGrams / per;
  const item = {
    name: preset.name,
    grams: Math.max(0, safeGrams),
    calories: Math.max(0, preset.kcal * factor),
    protein: Math.max(0, preset.protein * factor),
    carbs: Math.max(0, preset.carbs * factor),
    fat: Math.max(0, preset.fat * factor),
    per,
    country: preset.country || 'INT',
  };
  const typedDishName = document.getElementById('dish-name')?.value.trim();
  if (typedDishName) ingredientBuilder.name = typedDishName;
  ingredientBuilder.items.push(item);
  ingredientBuilder.aiMicros = null;
  _ibDraftVersion++;
  renderIngredientBuilder();
  return item;
}

function updateDishIngredientGrams(index, rawGrams) {
  const idx = Number(index);
  if (!Number.isInteger(idx) || idx < 0 || idx >= ingredientBuilder.items.length) return false;
  const newGrams = Number(rawGrams);
  if (!Number.isFinite(newGrams) || newGrams <= 0) {
    renderIngredientBuilder();
    return false;
  }
  const item = ingredientBuilder.items[idx];
  const oldGrams = Number(item.grams);
  const round1 = n => Math.round((n + Number.EPSILON) * 10) / 10;
  if (Number.isFinite(oldGrams) && oldGrams > 0) {
    const factor = newGrams / oldGrams;
    item.calories = Math.max(0, round1((Number(item.calories) || 0) * factor));
    item.protein  = Math.max(0, round1((Number(item.protein)  || 0) * factor));
    item.carbs    = Math.max(0, round1((Number(item.carbs)    || 0) * factor));
    item.fat      = Math.max(0, round1((Number(item.fat)      || 0) * factor));
    if (item.micros && typeof item.micros === 'object' && !Array.isArray(item.micros)) {
      item.micros = _scaleMicros(item.micros, factor);
    }
  }
  item.grams = Math.max(1, round1(newGrams));
  ingredientBuilder.aiMicros = null;
  _ibDraftVersion++;
  renderIngredientBuilder();
  return true;
}

function renderIngredientBuilder() {
  const el = document.getElementById('ingredient-builder');
  if(!el) return;
  const prevCustomCollapse = document.getElementById('ib-custom-collapse');
  const wasCustomOpen = Boolean(
    prevCustomCollapse &&
    (prevCustomCollapse.open === true || (typeof prevCustomCollapse.hasAttribute === 'function' && prevCustomCollapse.hasAttribute('open')))
  );

  const totals = ingredientBuilder.items.reduce((t,item) => {
    t.calories += Number(item.calories) || 0;
    t.protein += Number(item.protein) || 0;
    t.carbs += Number(item.carbs) || 0;
    t.fat += Number(item.fat) || 0;
    t.grams += Number(item.grams) || 0;
    return t;
  }, { calories:0, protein:0, carbs:0, fat:0, grams:0 });
  const itemCount = ingredientBuilder.items.length;
  const servings = _getIngredientDishServings();

  el.innerHTML = `
    <div class="ib-studio">
      <div class="ib-top-row">
        <input id="dish-name" class="settings-input ib-dish-name" placeholder="Dish name (e.g. Chicken Khichuri, Egg Rice Bowl)" value="${escapeHtml(ingredientBuilder.name)}" oninput="setIngredientDishName(this.value)" aria-label="Dish name">
        <div class="ib-servings-ctrl" role="group" aria-label="Dish servings">
          <span class="ib-servings-label">Servings</span>
          <button type="button" class="btn-ghost ib-servings-btn" onclick="stepIngredientDishServings(-1)" ${servings <= 1 ? 'disabled ' : ''}aria-label="Decrease servings">−</button>
          <input id="ib-servings" class="settings-input ib-servings-input" type="number" min="1" max="20" step="1" value="${escapeHtml(String(servings))}" onchange="setIngredientDishServings(this.value)" aria-label="Number of servings">
          <button type="button" class="btn-ghost ib-servings-btn" onclick="stepIngredientDishServings(1)" ${servings >= 20 ? 'disabled ' : ''}aria-label="Increase servings">+</button>
        </div>
        <button type="button" class="btn-ghost ib-clear-btn" onclick="clearIngredientBuilder()">Clear</button>
      </div>

      <div class="ib-live-banner">
        <div class="ib-live-top">
          <div class="ib-live-main">
            <strong class="ib-live-kcal">${escapeHtml(String(Math.round(totals.calories)))} kcal</strong>
            <span class="ib-live-sub">${escapeHtml(String(Math.round(totals.grams)))}g · ${escapeHtml(String(itemCount))} ingredient${itemCount === 1 ? '' : 's'}</span>
          </div>
          <div class="cal-macro-pills ib-live-macros">
            <span class="cal-macro-pill p">P ${escapeHtml(String(Math.round(totals.protein)))}g</span>
            <span class="cal-macro-pill c">C ${escapeHtml(String(Math.round(totals.carbs)))}g</span>
            <span class="cal-macro-pill f">F ${escapeHtml(String(Math.round(totals.fat)))}g</span>
          </div>
        </div>
        ${servings > 1 ? `
        <div class="ib-per-serving-row">
          <span class="ib-per-serving-label">Per serving (1/${escapeHtml(String(servings))}):</span>
          <strong class="ib-per-serving-kcal">${escapeHtml(String(Math.round(totals.calories / servings)))} kcal</strong>
          <span class="ib-per-serving-grams">${escapeHtml(String(Math.round(totals.grams / servings)))}g</span>
          <div class="cal-macro-pills">
            <span class="cal-macro-pill p">P ${escapeHtml(String(Math.round(totals.protein / servings)))}g</span>
            <span class="cal-macro-pill c">C ${escapeHtml(String(Math.round(totals.carbs / servings)))}g</span>
            <span class="cal-macro-pill f">F ${escapeHtml(String(Math.round(totals.fat / servings)))}g</span>
          </div>
        </div>` : ''}
      </div>

      <div class="ib-bowl-section">
        <div class="ib-section-label">🥣 Mixing Bowl (${escapeHtml(String(itemCount))} ingredient${itemCount === 1 ? '' : 's'})</div>
        ${itemCount ? `
        <div class="ib-chips-grid">${ingredientBuilder.items.map((item, idx) => `
          <div class="ib-chip-card">
            <div class="ib-chip-top">
              <div class="ib-chip-name">${escapeHtml(item.name)}</div>
              <button type="button" onclick="removeIngredientFromDish(${idx})" class="del-btn del-btn-sm" aria-label="Remove ${escapeHtml(item.name)}" title="Remove">×</button>
            </div>
            <div class="ib-chip-mid">
              <label class="ib-item-grams-wrap">
                <input type="number" class="settings-input ib-item-grams" min="1" step="1" value="${escapeHtml(String(item.grams))}" data-item-idx="${escapeHtml(String(idx))}" onchange="updateDishIngredientGrams(Number(this.dataset.itemIdx), this.value)" aria-label="Grams for ${escapeHtml(item.name)}">
                <span>g</span>
              </label>
              <strong class="ib-chip-kcal">${escapeHtml(String(Math.round(item.calories)))} kcal</strong>
            </div>
            <div class="cal-macro-pills">
              <span class="cal-macro-pill p">${escapeHtml(String(Math.round(item.protein)))}p</span>
              <span class="cal-macro-pill c">${escapeHtml(String(Math.round(item.carbs)))}c</span>
              <span class="cal-macro-pill f">${escapeHtml(String(Math.round(item.fat)))}f</span>
            </div>
          </div>`).join('')}</div>`
        : '<div class="ib-empty-note">Tap staples below, pick from the list, or search the food database to stack ingredients.</div>'}
      </div>

      <div class="ib-add-section">
        <div class="ib-staples-row" role="group" aria-label="Quick-add staple ingredients">
          ${COMMON_INGREDIENTS.map(i => `<button type="button" class="ib-staple-chip" data-ingredient-name="${escapeHtml(i.name)}" onclick="quickAddPresetIngredient(this.dataset.ingredientName, 100)">+ ${escapeHtml(i.name)}</button>`).join('')}
        </div>

        <div class="ib-pick-bar">
          <select id="ingredient-select" class="settings-select" aria-label="Select preset ingredient">${COMMON_INGREDIENTS.map(i => `<option value="${escapeHtml(i.name)}">${escapeHtml(i.name)} — ${i.kcal} kcal/100g</option>`).join('')}</select>
          <input id="ingredient-grams" class="settings-input" type="number" min="1" value="100" placeholder="g" aria-label="Ingredient grams">
          <button type="button" class="btn-red ib-pick-btn" onclick="addIngredientToDish('preset')">+ Add</button>
          <button type="button" class="btn-ghost ib-pick-btn" onclick="openFoodSearchModal('ingredient')">🔎 Search DB</button>
        </div>

        <details id="ib-custom-collapse" class="nut-collapse ib-custom-collapse"${wasCustomOpen ? ' open' : ''}>
          <summary>➕ Add Custom Ingredient by Macros</summary>
          <div class="nut-collapse-body">
            <div class="ib-custom-row-main">
              <label class="ib-field ib-field-name">
                <span class="ib-field-label">Ingredient name</span>
                <input id="custom-ingredient-name" class="settings-input" placeholder="e.g. Paneer, Atta, Olive oil">
              </label>
              <label class="ib-field ib-field-grams">
                <span class="ib-field-label">Portion (g)</span>
                <input id="custom-ingredient-grams" class="settings-input" type="number" min="1" placeholder="100">
              </label>
            </div>
            <div class="ib-custom-macros-grid">
              <label class="ib-field">
                <span class="ib-field-label">Kcal / 100g</span>
                <input id="custom-ingredient-kcal" class="settings-input" type="number" min="0" placeholder="165">
              </label>
              <label class="ib-field">
                <span class="ib-field-label">Protein (g)</span>
                <input id="custom-ingredient-protein" class="settings-input" type="number" min="0" step="0.1" placeholder="31">
              </label>
              <label class="ib-field">
                <span class="ib-field-label">Carbs (g)</span>
                <input id="custom-ingredient-carbs" class="settings-input" type="number" min="0" step="0.1" placeholder="0">
              </label>
              <label class="ib-field">
                <span class="ib-field-label">Fat (g)</span>
                <input id="custom-ingredient-fat" class="settings-input" type="number" min="0" step="0.1" placeholder="3.6">
              </label>
            </div>
            <div class="ib-custom-actions">
              <button type="button" class="btn-ghost" onclick="lookupIngredientMacros(this)">✨ AI macros</button>
              <button type="button" class="btn-red" onclick="addIngredientToDish('custom')">+ Add to bowl</button>
            </div>
          </div>
        </details>
      </div>

      <div class="ib-footer-bar">
        ${servings > 1
          ? '<button type="button" class="btn-red" onclick="createIngredientDish()">Log 1 serving</button><button type="button" class="btn-ghost" onclick="createIngredientDish({ logAll: true })">Log full dish</button>'
          : '<button type="button" class="btn-red" onclick="createIngredientDish()">Log dish</button>'}
        <button type="button" class="btn-ghost" onclick="saveCurrentRecipe()">Save recipe</button>
        ${itemCount ? '<button type="button" class="btn-ghost" id="ib-ai-eval-btn" onclick="evaluateBuilderDishWithAI()" title="Optionally estimate all 15 micronutrients for this dish using AI">✨ Estimate 15 Micros (AI)</button>' : ''}
      </div>

      <div id="ib-ai-status" class="ib-ai-status" aria-live="polite">${ingredientBuilder.aiMicros ? '✓ AI micronutrients ready for this dish.' : ''}</div>

      ${savedRecipes.length ? `
      <div class="ib-saved-section">
        <div class="ib-saved-head">
          <div class="ib-section-label" style="margin:0">Saved recipes</div>
          <div class="ib-saved-count">${escapeHtml(String(savedRecipes.length))} saved</div>
        </div>
        <div class="ib-saved-grid">${savedRecipes.map((recipe, idx) => {
          const rSrv = _clampDishServings(recipe.servings);
          return `
          <div class="ib-saved-card">
            <div class="ib-saved-name">${escapeHtml(recipe.name)}</div>
            <div class="ib-saved-meta">${escapeHtml(String(recipe.items.length))} ingredients${rSrv > 1 ? ` · ${escapeHtml(String(rSrv))} srv` : ''} · <strong>${escapeHtml(String(Math.round(recipe.items.reduce((s,i)=>s+i.calories,0))))} kcal</strong></div>
            <div class="ib-saved-actions">
              <button type="button" class="btn-ghost" onclick="loadSavedRecipe(${idx})">Load</button>
              <button type="button" class="btn-ghost" onclick="scaleSavedRecipe(${idx})">Scale</button>
              <button type="button" class="btn-ghost ib-del-recipe-btn" onclick="deleteSavedRecipe(${idx})">Delete</button>
            </div>
          </div>`;
        }).join('')}</div>
      </div>` : ''}
    </div>
  `;

  if (wasCustomOpen) {
    const freshCollapse = document.getElementById('ib-custom-collapse');
    if (freshCollapse) {
      freshCollapse.open = true;
      if (typeof freshCollapse.setAttribute === 'function') freshCollapse.setAttribute('open', '');
    }
  }
  const aiStatusEl = document.getElementById('ib-ai-status');
  if(aiStatusEl) {
    aiStatusEl.textContent = ingredientBuilder.aiMicros ? '✓ AI micronutrients ready for this dish.' : '';
    if(aiStatusEl.style) aiStatusEl.style.color = ingredientBuilder.aiMicros ? 'var(--green)' : 'var(--muted)';
  }
}

function addIngredientToDish(mode) {
  const nonNegFinite = v => (Number.isFinite(v) && v >= 0) ? v : 0;
  const customName = document.getElementById('custom-ingredient-name')?.value.trim();
  const customKcal = parseFloat(document.getElementById('custom-ingredient-kcal')?.value);
  const customProtein = nonNegFinite(parseFloat(document.getElementById('custom-ingredient-protein')?.value));
  const customCarbs = nonNegFinite(parseFloat(document.getElementById('custom-ingredient-carbs')?.value));
  const customFat = nonNegFinite(parseFloat(document.getElementById('custom-ingredient-fat')?.value));
  const customGramsInput = document.getElementById('custom-ingredient-grams');
  const gramsInput = document.getElementById('ingredient-grams');

  const useCustom = mode === 'custom' || (mode !== 'preset' && !!customName);
  let grams;
  let ingredient;
  if(useCustom) {
    if(!customName) {
      alert('Enter a custom ingredient name.');
      return;
    }
    if(!Number.isFinite(customKcal) || customKcal < 0) {
      alert('Enter valid kcal for the custom ingredient.');
      return;
    }
    const rawCustomGrams = customGramsInput && customGramsInput.value !== undefined && customGramsInput.value !== null
      ? String(customGramsInput.value).trim()
      : '';
    if (rawCustomGrams !== '') {
      grams = parseFloat(rawCustomGrams);
    } else {
      const rawPresetGrams = gramsInput && gramsInput.value !== undefined && gramsInput.value !== null
        ? String(gramsInput.value).trim()
        : '';
      grams = rawPresetGrams !== '' ? parseFloat(rawPresetGrams) : 100;
    }
    ingredient = {
      name: customName,
      kcal: Math.max(0, customKcal),
      protein: customProtein,
      carbs: customCarbs,
      fat: customFat,
      per: 100,
      country: 'INT'
    };
  } else {
    grams = parseFloat(gramsInput?.value);
    const select = document.getElementById('ingredient-select');
    const name = select?.value;
    if(!name) { alert('Select an ingredient or enter a custom one.'); return; }
    ingredient = COMMON_INGREDIENTS.find(i => i.name === name);
    if(!ingredient) { alert('Selected ingredient not found.'); return; }
  }

  if(!Number.isFinite(grams) || grams <= 0) { alert('Enter a valid gram amount.'); return; }
  const factor = grams / ingredient.per;
  ingredientBuilder.items.push({
    name: ingredient.name,
    grams: Math.max(0, grams),
    calories: Math.max(0, ingredient.kcal * factor),
    protein: Math.max(0, ingredient.protein * factor),
    carbs: Math.max(0, ingredient.carbs * factor),
    fat: Math.max(0, ingredient.fat * factor),
    per: ingredient.per || 100,
    country: ingredient.country || 'INT'
  });
  ingredientBuilder.aiMicros = null;
  _ibDraftVersion++;
  const typedDishName = document.getElementById('dish-name')?.value.trim();
  if (typedDishName) ingredientBuilder.name = typedDishName;
  if(!useCustom && gramsInput) gramsInput.value = '100';
  ['custom-ingredient-name', 'custom-ingredient-grams', 'custom-ingredient-kcal', 'custom-ingredient-protein', 'custom-ingredient-carbs', 'custom-ingredient-fat'].forEach(id => {
    const el = document.getElementById(id);
    if(el) el.value = '';
  });
  renderIngredientBuilder();
}

function removeIngredientFromDish(index) {
  ingredientBuilder.items.splice(index, 1);
  ingredientBuilder.aiMicros = null;
  _ibDraftVersion++;
  renderIngredientBuilder();
}

function clearIngredientBuilder() {
  ingredientBuilder = { name: '', servings: 1, items: [], aiMicros: null };
  _ibDraftVersion++;
  renderIngredientBuilder();
}

async function lookupIngredientMacros(button) {
  const ingredientName = document.getElementById('custom-ingredient-name')?.value.trim();
  if(!ingredientName) {
    alert('Enter a custom ingredient name first.');
    return;
  }
  if(!isNutritionAIReady()) {
    const statusEl = document.getElementById('ib-ai-status');
    const msg = 'AI macro lookup needs an AI key. You can enter macros manually or use Search DB offline — add a free AI key in Settings to unlock AI lookups.';
    if(!renderNutritionMissingKeyNotice(statusEl, 'AI macro lookup', msg)) {
      alert(msg);
    }
    return;
  }
  const btn = button || { disabled: false, textContent: 'AI macros' };
  const originalText = btn.textContent || 'AI macros';
  btn.disabled = true;
  btn.textContent = 'Looking...';

  try {
    const messages = [
      { role: 'system', content: 'You are a nutrition assistant. Provide only JSON with calories, protein, carbs, and fat per 100g for a single ingredient. Do not include any extra text.' },
      { role: 'user', content: `Ingredient: ${ingredientName}\nReturn JSON only in this format: {"calories": number, "protein": number, "carbs": number, "fat": number}` }
    ];
    const response = await callAI(messages);

    const jsonMatch = response.match(/```(?:json)?\s*([\s\S]*?)\s*```/) || response.match(/(\{[\s\S]*\})/);
    if(!jsonMatch) throw new Error('AI response did not contain JSON.');

    const jsonText = jsonMatch[1].trim();
    const macros = JSON.parse(jsonText);
    const cal = Number(macros.calories);
    const pro = Number(macros.protein);
    const carb = Number(macros.carbs);
    const fat = Number(macros.fat);
    if(!Number.isFinite(cal) || !Number.isFinite(pro) || !Number.isFinite(carb) || !Number.isFinite(fat)) {
      throw new Error('Incomplete nutrition data returned.');
    }

    const round1 = n => Math.round(Math.max(0, n) * 10) / 10;
    document.getElementById('custom-ingredient-kcal').value = round1(cal);
    document.getElementById('custom-ingredient-protein').value = round1(pro);
    document.getElementById('custom-ingredient-carbs').value = round1(carb);
    document.getElementById('custom-ingredient-fat').value = round1(fat);
    alert(`AI macro lookup complete for ${ingredientName}.`);
  } catch(e) {
    alert('AI macro lookup failed: ' + e.message);
  } finally {
    btn.disabled = false;
    btn.textContent = originalText;
  }
}

function createIngredientDish(opts = {}) {
  if(!ingredientBuilder.items.length) { alert('Add at least one ingredient before logging a dish.'); return; }
  const nameInput = document.getElementById('dish-name');
  const rawName = (nameInput?.value.trim()) || String(ingredientBuilder.name || '').trim();
  const baseDishName = rawName || _defaultIngredientDishName(ingredientBuilder.items);
  const servings = _getIngredientDishServings();
  const logAll = Boolean(opts && opts.logAll === true);
  const splitByServings = servings > 1 && !logAll;
  const divisor = splitByServings ? servings : 1;
  const dishName = splitByServings ? `${baseDishName} (1/${servings} srv)` : baseDishName;

  const totals = ingredientBuilder.items.reduce((t,item) => {
    t.calories += Number(item.calories) || 0;
    t.protein += Number(item.protein) || 0;
    t.carbs += Number(item.carbs) || 0;
    t.fat += Number(item.fat) || 0;
    t.grams += Number(item.grams) || 0;
    return t;
  }, { calories:0, protein:0, carbs:0, fat:0, grams:0 });
  const aiMicros = (ingredientBuilder.aiMicros && typeof ingredientBuilder.aiMicros === 'object' && !Array.isArray(ingredientBuilder.aiMicros))
    ? _scaleMicros(ingredientBuilder.aiMicros, 1)
    : null;
  const summed = aiMicros ? { micros: aiMicros, count: 1 } : _sumLoggedEntryMicros(ingredientBuilder.items);
  const finalMicros = (summed.count > 0 && summed.micros)
    ? (divisor === 1 ? summed.micros : _scaleMicros(summed.micros, 1 / divisor))
    : null;

  if(finalMicros) {
    addFoodEntry(dishName, Math.round(totals.grams / divisor), Math.round(totals.calories / divisor), Math.round(totals.protein / divisor), Math.round(totals.carbs / divisor), Math.round(totals.fat / divisor), 'dish', '', { micros: finalMicros });
  } else {
    addFoodEntry(dishName, Math.round(totals.grams / divisor), Math.round(totals.calories / divisor), Math.round(totals.protein / divisor), Math.round(totals.carbs / divisor), Math.round(totals.fat / divisor), 'dish');
  }
  clearIngredientBuilder();
}

async function evaluateBuilderDishWithAI() {
  const statusEl = document.getElementById('ib-ai-status');
  const btn = document.getElementById('ib-ai-eval-btn');
  if(!ingredientBuilder.items.length) {
    if(statusEl) {
      statusEl.textContent = 'Add at least one ingredient before running AI evaluation.';
      statusEl.style.color = 'var(--orange)';
    }
    return null;
  }
  if(typeof evaluateNutritionWithAI !== 'function') {
    if(statusEl) {
      statusEl.textContent = 'AI nutrition evaluator is unavailable right now.';
      statusEl.style.color = 'var(--orange)';
    }
    return null;
  }
  if(!isNutritionAIReady()) {
    renderNutritionMissingKeyNotice(statusEl, 'AI 15-micronutrient estimation', 'Offline calorie & macro math already works. Add a free AI key in Settings to estimate all 15 micronutrients.');
    return null;
  }

  const dishName = document.getElementById('dish-name')?.value.trim() || ingredientBuilder.name || 'Custom dish';
  const reqVersion = _ibDraftVersion;
  const reqItemsRef = ingredientBuilder.items;
  if(btn) btn.disabled = true;
  if(statusEl) {
    statusEl.textContent = '✨ Evaluating all 15 micronutrients with AI...';
    statusEl.style.color = 'var(--muted)';
  }
  try {
    const aiEval = await evaluateNutritionWithAI(dishName, ingredientBuilder.items, { servings: 1 });
    if(_ibDraftVersion !== reqVersion || ingredientBuilder.items !== reqItemsRef) return null;
    ingredientBuilder.aiMicros = _scaleMicros(aiEval.total && aiEval.total.micros, 1);
    const liveStatusEl = document.getElementById('ib-ai-status') || statusEl;
    if(liveStatusEl) {
      liveStatusEl.textContent = `✓ AI evaluated all 15 micronutrients${aiEval.note ? ' — ' + aiEval.note : ''}. Tap Log dish to save.`;
      liveStatusEl.style.color = 'var(--green)';
    }
    return aiEval;
  } catch(err) {
    if(_ibDraftVersion !== reqVersion || ingredientBuilder.items !== reqItemsRef) return null;
    const msg = typeof friendlyAIError === 'function'
      ? friendlyAIError(err)
      : (err && err.message ? String(err.message) : 'AI evaluation failed');
    const liveStatusEl = document.getElementById('ib-ai-status') || statusEl;
    if(liveStatusEl) {
      liveStatusEl.textContent = `AI evaluation unavailable (${msg}). Offline per-item micros remain active.`;
      liveStatusEl.style.color = 'var(--orange)';
    }
    return null;
  } finally {
    if(_ibDraftVersion === reqVersion && ingredientBuilder.items === reqItemsRef) {
      if(btn) btn.disabled = false;
      const liveBtn = document.getElementById('ib-ai-eval-btn');
      if(liveBtn) liveBtn.disabled = false;
    }
  }
}

function _cloneBuilderItem(item, factor = 1) {
  if(!item || typeof item !== 'object') return null;
  const mult = (Number.isFinite(Number(factor)) && Number(factor) > 0) ? Number(factor) : 1;
  const round1 = n => Math.round(n * 10) / 10;
  const nonNeg = v => (Number.isFinite(Number(v)) && Number(v) >= 0) ? Number(v) : 0;
  const copy = {
    ...item,
    grams: mult === 1 ? nonNeg(item.grams) : round1(nonNeg(item.grams) * mult),
    calories: mult === 1 ? nonNeg(item.calories) : round1(nonNeg(item.calories) * mult),
    protein: mult === 1 ? nonNeg(item.protein) : round1(nonNeg(item.protein) * mult),
    carbs: mult === 1 ? nonNeg(item.carbs) : round1(nonNeg(item.carbs) * mult),
    fat: mult === 1 ? nonNeg(item.fat) : round1(nonNeg(item.fat) * mult),
  };
  if(item.micros && typeof item.micros === 'object' && !Array.isArray(item.micros)) {
    copy.micros = _scaleMicros(item.micros, mult);
  }
  return copy;
}

function saveCurrentRecipe() {
  const recipeName = (document.getElementById('dish-name')?.value.trim()) || String(ingredientBuilder.name || '').trim();
  if(!recipeName) { alert('Enter a recipe name before saving.'); return; }
  if(!ingredientBuilder.items.length) { alert('Add ingredients to save a recipe.'); return; }
  const servings = _getIngredientDishServings();
  const recipe = { name: recipeName, servings, items: ingredientBuilder.items.map(item => _cloneBuilderItem(item, 1)).filter(Boolean) };
  const existing = savedRecipes.find(r => r.name.toLowerCase() === recipeName.toLowerCase());
  if(existing) {
    if(!confirm(`Replace saved recipe "${recipeName}"?`)) return;
    existing.items = recipe.items;
    existing.servings = servings;
  } else {
    savedRecipes.unshift(recipe);
  }
  save('fitdash_saved_recipes', savedRecipes);
  renderIngredientBuilder();
}

function loadSavedRecipe(index) {
  const recipe = savedRecipes[index];
  if(!recipe || !Array.isArray(recipe.items)) return;
  _ibDraftVersion++;
  ingredientBuilder = {
    name: recipe.name || '',
    servings: _clampDishServings(recipe.servings),
    items: recipe.items.map(item => _cloneBuilderItem(item, 1)).filter(Boolean),
    aiMicros: null,
  };
  renderIngredientBuilder();
}

function scaleSavedRecipe(index) {
  const recipe = savedRecipes[index];
  if(!recipe || !Array.isArray(recipe.items)) return;
  const factor = Number(prompt('How many times this recipe?', '1'));
  if(!Number.isFinite(factor) || factor <= 0 || factor > 20) return;
  _ibDraftVersion++;
  ingredientBuilder = {
    name: `${recipe.name || 'Recipe'} ×${factor}`,
    servings: _clampDishServings(recipe.servings),
    items: recipe.items.map(item => _cloneBuilderItem(item, factor)).filter(Boolean),
    aiMicros: null,
  };
  renderIngredientBuilder();
}

function deleteSavedRecipe(index) {
  if(!confirm('Delete this saved recipe?')) return;
  savedRecipes.splice(index, 1);
  save('fitdash_saved_recipes', savedRecipes);
  renderIngredientBuilder();
}

function saveRecentFood(item) {
  if(!item || !item.name) return;
  const kcal = Number(item.kcal);
  const protein = Number(item.protein);
  const carbs = Number(item.carbs);
  const fat = Number(item.fat);
  const grams = Number(item.grams);

  const itemKey = String(item.name).trim().toLowerCase();
  recentFoods = recentFoods.filter(f => String(f.name || '').trim().toLowerCase() !== itemKey);
  recentFoods.unshift({
    name: item.name,
    kcal: Number.isFinite(kcal) ? Math.max(0, Math.round(kcal)) : 0,
    protein: Number.isFinite(protein) ? Math.max(0, Math.round(protein)) : 0,
    carbs: Number.isFinite(carbs) ? Math.max(0, Math.round(carbs)) : 0,
    fat: Number.isFinite(fat) ? Math.max(0, Math.round(fat)) : 0,
    grams: Number.isFinite(grams) ? Math.max(0, Math.round(grams)) : 0,
    country: item.country || 'INT'
  });
  recentFoods = recentFoods.slice(0,6);
  save('fitdash_recent_foods', recentFoods);
}

function addQuickFoodEntryFromButton(button) {
  const item = {
    name: button.dataset.name,
    kcal: Number(button.dataset.kcal) || 0,
    protein: Number(button.dataset.protein) || 0,
    carbs: Number(button.dataset.carbs) || 0,
    fat: Number(button.dataset.fat) || 0,
    grams: Number(button.dataset.grams) || 0,
    country: button.dataset.country || 'INT',
    source: 'quick'
  };
  return addFoodEntry(item.name, item.grams, item.kcal, item.protein, item.carbs, item.fat, item.source, item.country);
}

function removeRecentFood(name) {
  recentFoods = recentFoods.filter(item => item.name !== name);
  save('fitdash_recent_foods', recentFoods);
  renderCalorieTracker();
}

function clearRecentFoods() {
  if(!confirm('Clear all recent food suggestions?')) return;
  recentFoods = [];
  save('fitdash_recent_foods', recentFoods);
  renderCalorieTracker();
}

function parseGramsFromText(text) {
  if(!text) return null;
  const match = text.match(/(\d+(?:\.\d+)?)\s*(?:g|grams?)\b/i);
  return match ? Math.round(parseFloat(match[1])) : null;
}

// ── DATE STEPPER, MEAL SLOTS & INLINE PORTION SCALING ────────
let activeNutritionDate = null;
const MEAL_SLOTS = [
  { key: 'breakfast', label: 'Breakfast', emoji: '🌅' },
  { key: 'lunch',     label: 'Lunch',     emoji: '☀️' },
  { key: 'dinner',    label: 'Dinner',    emoji: '🌙' },
  { key: 'snacks',    label: 'Snacks',    emoji: '🍎' },
];
const _MEAL_SLOT_BY_KEY = new Map(MEAL_SLOTS.map(s => [s.key, s]));
let _activeMealSlot = null;
let _inlinePortionEdit = null;

function _formatLocalDateKey(d) {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

function getActiveNutritionDate() {
  const today = getLocalDateStr();
  if (!activeNutritionDate || typeof activeNutritionDate !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(activeNutritionDate)) {
    return today;
  }
  if (activeNutritionDate >= today) {
    activeNutritionDate = null;
    return today;
  }
  return activeNutritionDate;
}

function shiftNutritionDate(deltaDays) {
  const delta = Number.isFinite(Number(deltaDays)) ? Math.trunc(Number(deltaDays)) : 0;
  const today = getLocalDateStr();
  const base = parseLocalDate(getActiveNutritionDate());
  base.setDate(base.getDate() + delta);
  const nextKey = _formatLocalDateKey(base);
  activeNutritionDate = nextKey >= today ? null : nextKey;
  _inlinePortionEdit = null;
  renderCalorieTracker();
  return getActiveNutritionDate();
}

function resetNutritionDateSilent() {
  activeNutritionDate = null;
  _inlinePortionEdit = null;
}

function resetNutritionDateToToday() {
  resetNutritionDateSilent();
  renderCalorieTracker();
  return getActiveNutritionDate();
}

function _formatNutritionDateLabel(dateKey) {
  const today = getLocalDateStr();
  if (dateKey === today) return 'Today';
  const yest = parseLocalDate(today);
  yest.setDate(yest.getDate() - 1);
  if (dateKey === _formatLocalDateKey(yest)) return 'Yesterday';
  return parseLocalDate(dateKey).toLocaleDateString('en-US', {
    weekday: 'short',
    month: 'short',
    day: 'numeric',
  });
}

function _getCalorieTargetForDate(dateKey) {
  if (typeof userGoals !== 'undefined' && userGoals && userGoals.recompCycling === true) {
    const trainCal = Number(userGoals.trainingCalTarget);
    const restCal = Number(userGoals.restCalTarget);
    if (Number.isFinite(trainCal) && trainCal > 0 && Number.isFinite(restCal) && restCal > 0) {
      const dayIdx = parseLocalDate(dateKey).getDay();
      const isTrain = typeof _isTodayTrainingDayForCycling === 'function'
        ? _isTodayTrainingDayForCycling(dayIdx)
        : true;
      return {
        target: isTrain ? Math.round(trainCal) : Math.round(restCal),
        cyclingMode: isTrain ? 'training' : 'rest',
      };
    }
  }
  const rawTarget = typeof getTodayCalorieTarget === 'function' ? Number(getTodayCalorieTarget()) : 2000;
  return {
    target: (Number.isFinite(rawTarget) && rawTarget > 0) ? Math.round(rawTarget) : 2000,
    cyclingMode: null,
  };
}

function _normalizeMealSlot(slot) {
  if (typeof slot !== 'string') return null;
  const key = slot.trim().toLowerCase();
  if (key === 'snack') return 'snacks';
  return _MEAL_SLOT_BY_KEY.has(key) ? key : null;
}

function _inferMealSlotFromTime(timeStr) {
  let hour = NaN;
  if (typeof timeStr === 'string' && timeStr.trim()) {
    const m = timeStr.trim().match(/^(\d{1,2})(?::(\d{2}))?(?::\d{2})?\s*(am|pm)?/i);
    if (m) {
      let h = parseInt(m[1], 10);
      const mer = (m[3] || '').toLowerCase();
      if (mer === 'pm' && h < 12) h += 12;
      else if (mer === 'am' && h === 12) h = 0;
      if (Number.isFinite(h) && h >= 0 && h <= 23) hour = h;
    }
  }
  if (!Number.isFinite(hour)) hour = new Date().getHours();
  if (hour >= 5 && hour < 11) return 'breakfast';
  if (hour >= 11 && hour < 15) return 'lunch';
  if (hour >= 15 && hour < 18) return 'snacks';
  if (hour >= 18 && hour < 22) return 'dinner';
  return 'snacks';
}

function getActiveMealSlot() {
  return _activeMealSlot || _inferMealSlotFromTime();
}

function _syncMealSlotPickerUI() {
  if (typeof document === 'undefined' || typeof document.getElementById !== 'function') return;
  const picker = document.getElementById('nut-meal-slot-picker');
  if (!picker || typeof picker.querySelectorAll !== 'function') return;
  const current = getActiveMealSlot();
  const btns = picker.querySelectorAll('[data-meal-slot]');
  if (btns && typeof btns.forEach === 'function') {
    btns.forEach(btn => {
      const active = btn.dataset && btn.dataset.mealSlot === current;
      if (btn.classList && typeof btn.classList.toggle === 'function') {
        btn.classList.toggle('active', active);
      }
      if (typeof btn.setAttribute === 'function') {
        btn.setAttribute('aria-pressed', active ? 'true' : 'false');
      }
    });
  }
}

function _syncFoodSearchSlotPill() {
  if (typeof document === 'undefined' || typeof document.getElementById !== 'function') return;
  const pill = document.getElementById('ndb-food-slot-pill');
  if (!pill) return;
  if (_foodSearchMode !== 'log') {
    pill.hidden = true;
    pill.textContent = '';
    return;
  }
  const slot = _MEAL_SLOT_BY_KEY.get(getActiveMealSlot()) || MEAL_SLOTS[0];
  const viewDate = getActiveNutritionDate();
  const dateSuffix = viewDate === getLocalDateStr() ? '' : ` · ${_formatNutritionDateLabel(viewDate)}`;
  pill.hidden = false;
  pill.textContent = `${slot.emoji} Logging to ${slot.label}${dateSuffix}`;
}

function setActiveMealSlot(slot) {
  if (slot === null) {
    _activeMealSlot = null;
  } else {
    const normalized = _normalizeMealSlot(slot);
    if (normalized) _activeMealSlot = normalized;
  }
  _syncMealSlotPickerUI();
  _syncFoodSearchSlotPill();
  return getActiveMealSlot();
}

function openMealSlotAdd(slot) {
  setActiveMealSlot(slot);
  openFoodSearchModal('log');
}

function openQuickDockLabel() {
  const form = document.getElementById('label-form');
  if (!form) return;
  const willOpen = !(form.classList && typeof form.classList.contains === 'function' && form.classList.contains('open'));
  toggleLabelForm();
  if (willOpen && typeof form.scrollIntoView === 'function') {
    form.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
  }
}

function openInlinePortionEdit(idx, dateKey) {
  const targetDate = (typeof dateKey === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(dateKey))
    ? dateKey
    : getActiveNutritionDate();
  const list = calorieLog[targetDate];
  const index = Number(idx);
  if (!Array.isArray(list) || !Number.isInteger(index) || !list[index]) return false;
  _inlinePortionEdit = { idx: index, dateKey: targetDate };
  renderCalorieTracker();
  const input = document.getElementById('nut-inline-grams-input');
  if (input && typeof input.focus === 'function') {
    try { input.focus({ preventScroll: true }); } catch (_) {}
    if (typeof input.select === 'function') {
      try { input.select(); } catch (_) {}
    }
  }
  return true;
}

function cancelInlinePortionEdit() {
  _inlinePortionEdit = null;
  renderCalorieTracker();
}

function saveInlinePortionEdit(idx, dateKey, explicitGrams) {
  const targetDate = (typeof dateKey === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(dateKey))
    ? dateKey
    : getActiveNutritionDate();
  const list = calorieLog[targetDate];
  const index = Number(idx);
  if (!Array.isArray(list) || !Number.isInteger(index) || !list[index]) return false;
  const entry = list[index];

  const inputEl = (typeof document !== 'undefined' && typeof document.getElementById === 'function')
    ? document.getElementById('nut-inline-grams-input')
    : null;
  const rawVal = (explicitGrams !== undefined && explicitGrams !== null)
    ? Number(explicitGrams)
    : Number(inputEl ? inputEl.value : NaN);
  if (!Number.isFinite(rawVal) || rawVal <= 0) {
    if (inputEl && typeof inputEl.focus === 'function') {
      try { inputEl.focus(); } catch (_) {}
    }
    return false;
  }

  const newGrams = Math.max(1, Math.round(rawVal));
  const oldGrams = Number(entry.grams);
  if (Number.isFinite(oldGrams) && oldGrams > 0) {
    const factor = newGrams / oldGrams;
    entry.calories = Math.max(0, Math.round((Number(entry.calories) || 0) * factor));
    entry.protein  = Math.max(0, Math.round((Number(entry.protein)  || 0) * factor));
    entry.carbs    = Math.max(0, Math.round((Number(entry.carbs)    || 0) * factor));
    entry.fat      = Math.max(0, Math.round((Number(entry.fat)      || 0) * factor));
    if (entry.micros && typeof entry.micros === 'object' && !Array.isArray(entry.micros)) {
      entry.micros = _scaleMicros(entry.micros, factor);
    }
  }
  entry.grams = newGrams;
  if (entry.gramsEstimated) delete entry.gramsEstimated;

  _inlinePortionEdit = null;
  save('fitdash_calorie_log', calorieLog);
  renderCalorieTracker();
  return true;
}

function toggleFavoriteFoodAtDate(idx, dateKey) {
  const targetDate = (typeof dateKey === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(dateKey))
    ? dateKey
    : getActiveNutritionDate();
  const index = Number(idx);
  if (targetDate === getLocalDateStr() && typeof toggleFavoriteFoodFromEntry === 'function') {
    toggleFavoriteFoodFromEntry(index);
    return;
  }
  const entry = (calorieLog[targetDate] || [])[index];
  if (!entry || !entry.name || typeof favoriteFoods === 'undefined' || !Array.isArray(favoriteFoods)) return;
  const pinned = typeof isFavoriteFood === 'function'
    ? isFavoriteFood(entry.name)
    : favoriteFoods.some(f => f.name === entry.name);
  if (pinned) {
    favoriteFoods = favoriteFoods.filter(f => f.name !== entry.name);
  } else {
    favoriteFoods.push({
      name: entry.name,
      kcal: entry.calories,
      protein: entry.protein,
      carbs: entry.carbs,
      fat: entry.fat,
      grams: entry.grams,
      country: entry.country || 'INT',
    });
  }
  save('fitdash_fav_foods', favoriteFoods);
  renderCalorieTracker();
}

function addFoodEntry(name, grams, calories, protein, carbs, fat, source, country, extra) {
  const extraObj = (extra && typeof extra === 'object') ? extra : {};
  const rawExtraDate = (typeof extraObj.date === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(extraObj.date))
    ? extraObj.date
    : '';
  const dateKey = rawExtraDate || getActiveNutritionDate();
  if(!Array.isArray(calorieLog[dateKey])) calorieLog[dateKey] = [];

  const gramsNum = Number(grams);
  const caloriesNum = Number(calories);
  const proteinNum = Number(protein);
  const carbsNum = Number(carbs);
  const fatNum = Number(fat);

  const timeStr = (typeof extraObj.time === 'string' && extraObj.time.trim())
    ? extraObj.time.trim()
    : new Date().toLocaleTimeString('en-US',{hour:'2-digit',minute:'2-digit'});
  const mealSlot = _normalizeMealSlot(extraObj.meal) || _activeMealSlot || _inferMealSlotFromTime(timeStr);
  const { date: _ignoredDate, meal: _ignoredMeal, time: _ignoredTime, ...restExtra } = extraObj;

  const entry = {
    name,
    grams: Number.isFinite(gramsNum) ? Math.max(0, Math.round(gramsNum)) : 0,
    calories: Number.isFinite(caloriesNum) ? Math.max(0, Math.round(caloriesNum)) : 0,
    protein: Number.isFinite(proteinNum) ? Math.max(0, Math.round(proteinNum)) : 0,
    carbs: Number.isFinite(carbsNum) ? Math.max(0, Math.round(carbsNum)) : 0,
    fat: Number.isFinite(fatNum) ? Math.max(0, Math.round(fatNum)) : 0,
    source: source||'manual',
    country: country || '',
    time: timeStr,
    meal: mealSlot,
    ...restExtra,
  };

  calorieLog[dateKey].push(entry);
  save('fitdash_calorie_log', calorieLog);

  if(name) {
    saveRecentFood({
      name,
      kcal: entry.calories,
      protein: entry.protein,
      carbs: entry.carbs,
      fat: entry.fat,
      grams: entry.grams,
      country: entry.country || 'INT'
    });
  }

  renderCalorieTracker();
  return { date: dateKey, entry };
}

function deleteFoodEntry(idx, dateKey) {
  const targetDate = (typeof dateKey === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(dateKey))
    ? dateKey
    : getActiveNutritionDate();
  if(!Array.isArray(calorieLog[targetDate])) return;
  const deletedItem = calorieLog[targetDate].splice(idx, 1)[0];
  if (!deletedItem) return;
  if (_inlinePortionEdit && _inlinePortionEdit.dateKey === targetDate) {
    _inlinePortionEdit = null;
  }
  save('fitdash_calorie_log', calorieLog);
  renderCalorieTracker();
  showUndoToast('Food entry deleted', () => {
    if(!Array.isArray(calorieLog[targetDate])) calorieLog[targetDate] = [];
    calorieLog[targetDate].splice(idx, 0, deletedItem);
    save('fitdash_calorie_log', calorieLog);
    renderCalorieTracker();
  });
}

async function logQuickFood() {
  const nameInput = document.getElementById('food-name-input');
  const gramsEl = document.getElementById('food-grams-input');
  const name = nameInput.value.trim();
  const gramsInput = parseFloat(gramsEl.value);
  const gramsText = parseGramsFromText(name);
  const grams = Number.isFinite(gramsInput) && gramsInput > 0 ? gramsInput : gramsText;
  if(!name) { alert('Enter a food name.'); return; }
  if(!isNutritionAIReady()) {
    const hintEl = document.getElementById('nut-log-ai-hint');
    if(!renderNutritionMissingKeyNotice(hintEl, 'AI Quick Log')) {
      alert(_nutritionMissingKeyText('AI Quick Log'));
    } else if(typeof hintEl.scrollIntoView === 'function') {
      hintEl.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
    }
    return;
  }

  const country = document.getElementById('label-country')?.value || 'INT';
  const logBtn = document.getElementById('food-log-btn');
  const logBtnText = logBtn ? logBtn.textContent : '';
  if(logBtn) { logBtn.disabled = true; logBtn.textContent = grams ? 'Counting…' : 'Looking up…'; }

  try {
    const macros = await estimateFoodMacros(name, grams, country);
    const loggedGrams = grams || macros.grams || 0;
    const extra = {};
    if(!grams && loggedGrams) extra.gramsEstimated = true;
    if(macros.note) extra.note = macros.note;
    if(macros.sources.length) extra.sources = macros.sources;
    const { date, entry } = addFoodEntry(name, loggedGrams, macros.calories, macros.protein, macros.carbs, macros.fat, 'ai', country, extra);
    nameInput.value = '';
    gramsEl.value = '';
    const via = macros.webSearch ? 'web search' : 'AI estimate';
    showUndoToast(`Logged ${Math.round(macros.calories)} kcal${!grams && loggedGrams ? ` (~${Math.round(loggedGrams)} g)` : ''} · ${via}`, () => {
      if(!Array.isArray(calorieLog[date])) calorieLog[date] = [];
      const idx = calorieLog[date].indexOf(entry);
      if(idx >= 0) calorieLog[date].splice(idx, 1);
      save('fitdash_calorie_log', calorieLog);
      renderCalorieTracker();
    });
  } catch(err) {
    alert('Auto count failed: ' + err.message + ' Use Count calories + macros instead.');
  } finally {
    if(logBtn) { logBtn.disabled = false; logBtn.textContent = logBtnText; }
  }
}

function startVoiceFoodInput() {
  const SpeechRecognition = window.SpeechRecognition || window.webkitSpeechRecognition;
  const input = document.getElementById('food-name-input');
  if(!SpeechRecognition || !input) { alert('Voice input is not supported in this browser.'); return; }
  const recognition = new SpeechRecognition();
  recognition.lang = 'en-US';
  recognition.interimResults = false;
  recognition.onresult = event => { input.value = event.results[0][0].transcript; input.focus(); };
  recognition.onerror = () => alert('Could not understand the food name.');
  recognition.start();
}

const FOOD_PORTION_GUIDANCE = 'If no weight is given, estimate it from the description: count the pieces, cups or plates mentioned and use the typical weight per piece or pack serving for that product (for a named brand, use its package nutrition label). Respect the cooking method (e.g. "cooked without oil" means no added oil; fried means add the absorbed oil).';

async function estimateFoodMacros(name, grams, country) {
  const cuisineHint = (userGoals.cuisinePref || 'both').toLowerCase();
  const countryHint = country === 'BD'
    ? 'Use Bangladeshi nutrition conventions and local ingredient names when applicable.'
    : 'Use international nutrition conventions when applicable.';
  const preferenceHint = cuisineHint === 'bangladeshi' || cuisineHint === 'bd'
    ? 'Prefer Bangladeshi ingredients and local brands where possible.'
    : cuisineHint.startsWith('int')
    ? 'Prefer international ingredients and globally available brands.'
    : 'Use both Bangladeshi and international ingredients as applicable.';

  const weightLine = grams ? `Weight: ${grams} g` : 'Weight: not measured — estimate it from the description.';
  const messages = [
    { role: 'system', content: `You are a nutrition assistant. If you can search the web, look up the product's or dish's published nutrition facts (brand website, package label, nutrition databases) before answering. ${FOOD_PORTION_GUIDANCE} Answer with only one JSON object and no other text.` },
    { role: 'user', content: `Food: ${name}\n${weightLine}\n${countryHint} ${preferenceHint}\nReturn only JSON like {"grams": number, "calories": number, "protein": number, "carbs": number, "fat": number, "note": "short note on the portion and source you used"}. The values must be totals for the whole amount eaten.` }
  ];

  const result = await callAIWithWebSearch(messages, { temperature:0.2 });
  const response = result.text;
  const jsonMatch = response.match(/```(?:json)?\s*([\s\S]*?)\s*```/) || response.match(/(\{[\s\S]*\})/);
  if(!jsonMatch) throw new Error('AI response did not contain JSON.');

  let macros;
  try {
    macros = JSON.parse(jsonMatch[1].trim());
  } catch(e) {
    throw new Error('Failed to parse AI JSON response.');
  }

  const calories = Number(macros.calories);
  const protein = Number(macros.protein);
  const carbs = Number(macros.carbs);
  const fat = Number(macros.fat);
  const estimatedGrams = Number(macros.grams);

  if(!Number.isFinite(calories) || !Number.isFinite(protein) || !Number.isFinite(carbs) || !Number.isFinite(fat)) {
    throw new Error('Incomplete nutrition data from AI.');
  }
  if(calories < 0) {
    throw new Error('AI returned negative calories for a food item.');
  }

  return {
    calories: Math.max(0, calories),
    protein: Math.max(0, protein),
    carbs: Math.max(0, carbs),
    fat: Math.max(0, fat),
    grams: Number.isFinite(estimatedGrams) && estimatedGrams > 0 ? Math.max(0, estimatedGrams) : 0,
    note: typeof macros.note === 'string' ? macros.note.slice(0, 200) : '',
    sources: result.sources || [],
    webSearch: result.webSearch,
  };
}

function askAIToCount() {
  if(!isNutritionAIReady()) {
    const hintEl = document.getElementById('nut-log-ai-hint');
    if(!renderNutritionMissingKeyNotice(hintEl, 'AI meal estimation')) {
      alert(_nutritionMissingKeyText('AI meal estimation'));
    } else if(typeof hintEl.scrollIntoView === 'function') {
      hintEl.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
    }
    return;
  }
  const desc = document.getElementById('food-name-input').value.trim();
  const gramsInput = parseFloat(document.getElementById('food-grams-input').value);
  const gramsText = parseGramsFromText(desc);
  const grams = (Number.isFinite(gramsInput) && gramsInput > 0) ? gramsInput : gramsText;
  if(!desc) { alert('Describe what you ate first.'); return; }
  const country = document.getElementById('label-country')?.value || 'INT';
  const cuisineHint = (userGoals.cuisinePref || 'both').toLowerCase();
  const countryHint = country === 'BD'
    ? 'Use Bangladeshi nutrition label conventions and local ingredient names when applicable.'
    : 'Use international nutrition label conventions and product names when applicable.';
  const preferenceHint = cuisineHint === 'bangladeshi' || cuisineHint === 'bd'
    ? 'Prefer Bangladeshi ingredients and local brands where possible.'
    : cuisineHint.startsWith('int')
    ? 'Prefer international ingredients and globally available brands.'
    : 'Use both Bangladeshi and international ingredients as available.';
  const recentHint = recentFoods.length
    ? `Also consider these recent foods I logged: ${recentFoods.slice(0,4).map(f => f.name).join(', ')}.`
    : '';

  const panel = document.getElementById('ai-chat-panel');
  if(!panel.classList.contains('open')) toggleChat();
  if(typeof setChatHistoryView === 'function') setChatHistoryView(false);
  setTimeout(() => {
    const input = document.getElementById('chat-input');
    const amount = grams > 0 ? ` (${grams} g)` : ' (weight not measured — estimate the portion from the description)';
    input.value = `Count the calories and macros for: ${desc}${amount}. Look up the brand's or dish's nutrition facts online if you can. ${FOOD_PORTION_GUIDANCE} Include a per-item breakdown table with the estimated grams and the total. ${countryHint} ${preferenceHint} ${recentHint}`;
    sendChatMessage({ webSearch:true });
  }, 400);
}

function toggleLabelForm() {
  document.getElementById('label-form').classList.toggle('open');
}

function openAIPlanChat() {
  if(!isNutritionAIReady()) {
    const msg = 'AI meal plan generation needs an AI key. Built-in high-volume recipes work offline — add a free AI key in Settings to generate a custom plan.';
    const planContainer = document.getElementById('plan-ai-content');
    const statusEl = (planContainer && typeof planContainer.querySelector === 'function' && planContainer.querySelector('#plan-ai-status')) || planContainer;
    if(!renderNutritionMissingKeyNotice(statusEl, 'AI meal plan generation', msg)) {
      alert(msg);
    } else if(typeof statusEl.scrollIntoView === 'function') {
      statusEl.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
    }
    return;
  }
  const panel = document.getElementById('ai-chat-panel');
  if(panel && panel.classList && !panel.classList.contains('open')) toggleChat();
  if(typeof setChatHistoryView === 'function') setChatHistoryView(false);
  const cuisinePref = (userGoals.cuisinePref || 'both').toLowerCase();
  const preferenceHint = cuisinePref === 'bangladeshi' || cuisinePref === 'bd'
    ? 'Use Bangladeshi meal ideas, local ingredients, and budget-friendly brands.'
    : cuisinePref.startsWith('int')
    ? 'Use international meal ideas and globally available ingredients.'
    : 'Mix Bangladeshi and international meals to match my preference.';
  const recentHint = recentFoods.length
    ? `I have logged these recently: ${recentFoods.slice(0,4).map(f => f.name).join(', ')}.`
    : '';
  const input = document.getElementById('chat-input');
  if(input) {
    input.value = `Create a personalized daily meal plan based on my current goals, profile, and cuisine preference. ${preferenceHint} ${recentHint} Include breakfast, lunch, dinner, and snacks with calories, protein, carbs, fat, ingredients ([{name, measure, grams}]), numbered cooking steps, and a volumeSwap for every item. Include the structured |||FITDASH_PLAN|||{"dailyCal":2000,"meals":{"breakfast":[{"name":"...","emoji":"🍳","kcal":500,"protein":35,"carbs":55,"fat":14,"desc":"High-protein start","ingredients":[{"name":"Eggs","measure":"3","grams":150}],"steps":["Step 1","Step 2"],"volumeSwap":"Swap 1 tsp oil for cooking spray and add 100g spinach"}],"lunch":[...],"dinner":[...],"snacks":[...]}}|||END_PLAN||| JSON block so I can apply and save the plan directly.`;
    if(typeof input.focus === 'function') input.focus();
  }
  setTimeout(() => sendChatMessage(), 600);
}

function logBrandedProduct() {
  const name       = document.getElementById('label-name').value.trim();
  const calsPer    = parseFloat(document.getElementById('label-cals').value);
  const servingStr = document.getElementById('label-serving').value.trim();
  const serving    = servingStr !== '' ? parseFloat(servingStr) : NaN;
  const servings   = parseFloat(document.getElementById('label-servings-used').value);
  const nonNegFinite = v => (Number.isFinite(v) && v >= 0) ? v : 0;
  const protPer    = nonNegFinite(parseFloat(document.getElementById('label-protein').value));
  const carbPer    = nonNegFinite(parseFloat(document.getElementById('label-carbs').value));
  const fatPer     = nonNegFinite(parseFloat(document.getElementById('label-fat').value));

  if(!name) { alert('Enter product name.'); return; }
  if(!Number.isFinite(calsPer) || calsPer < 0) { alert('Enter calories per serving from label.'); return; }
  if(servingStr !== '' && (!Number.isFinite(serving) || serving < 0)) { alert('Serving size cannot be negative.'); return; }
  if(!Number.isFinite(servings) || servings <= 0) { alert('Enter how many servings you consumed.'); return; }

  const totalCals = Math.max(0, Math.round(calsPer * servings));
  const totalProt = Math.max(0, Math.round(protPer * servings));
  const totalCarb = Math.max(0, Math.round(carbPer * servings));
  const totalFat  = Math.max(0, Math.round(fatPer * servings));
  const grams     = Number.isFinite(serving) && serving > 0 ? Math.max(0, Math.round(serving * servings)) : 0;

  const country = document.getElementById('label-country')?.value || 'INT';
  addFoodEntry(name, grams, totalCals, totalProt, totalCarb, totalFat, 'label', country);

  // Clear form
  ['label-name','label-cals','label-serving','label-servings-used','label-protein','label-carbs','label-fat'].forEach(id => {
    const el = document.getElementById(id);
    if(el) el.value = '';
  });
  const countrySelect = document.getElementById('label-country');
  if(countrySelect) countrySelect.value = 'INT';
  toggleLabelForm();
}

function isNutritionAIReady() {
  if (typeof aiConfig === 'undefined' || !aiConfig) return false;
  const provider = aiConfig.provider || 'groq';
  if (provider === 'ollama' || (typeof providerRequiresApiKey === 'function' && !providerRequiresApiKey(provider))) {
    return true;
  }
  if (typeof getProviderApiKey === 'function') {
    return Boolean(String(getProviderApiKey(provider) || '').trim());
  }
  const perProviderKey = aiConfig.apiKeys && aiConfig.apiKeys[provider];
  return Boolean(String(perProviderKey || aiConfig.apiKey || '').trim());
}

function _nutritionMissingKeyText(featureLabel, detailOverride) {
  if (detailOverride) return detailOverride;
  const label = featureLabel || 'This AI feature';
  return `${label} needs an AI key. Offline food search, barcode & quick logging work without one — add a free AI key in Settings to unlock it.`;
}

function renderNutritionMissingKeyNotice(el, featureLabel, detailOverride) {
  if (!el) return false;
  const text = _nutritionMissingKeyText(featureLabel, detailOverride);
  el.innerHTML = `<span>${escapeHtml(text)}</span> <button type="button" class="btn-ghost nut-inline-setup-btn" onclick="if(typeof openAISettings==='function')openAISettings()" style="font-size:11px;padding:3px 8px;margin-left:4px">Set up AI →</button>`;
  if (el.style) el.style.color = 'var(--orange)';
  return true;
}

function renderNutritionAIStatus() {
  const ready = isNutritionAIReady();
  const pill = document.getElementById('nut-ai-status-pill');
  if (pill) {
    if (ready) {
      pill.textContent = '✨ AI Ready';
      if (pill.classList) {
        pill.classList.add('is-ready');
        pill.classList.remove('is-offline');
      }
      pill.title = 'AI Coach ready — tap to manage settings';
      if (typeof pill.setAttribute === 'function') {
        pill.setAttribute('aria-label', 'AI Coach ready — tap to manage settings');
      }
    } else {
      pill.textContent = '⚡ Offline Mode · Set up AI →';
      if (pill.classList) {
        pill.classList.add('is-offline');
        pill.classList.remove('is-ready');
      }
      pill.title = 'All core tracking works offline — tap to set up an AI key';
      if (typeof pill.setAttribute === 'function') {
        pill.setAttribute('aria-label', 'All core tracking works offline — tap to set up an AI key');
      }
    }
  }
  const hint = document.getElementById('nut-log-ai-hint');
  if (hint) {
    hint.textContent = ready
      ? 'Offline search & logging work anytime. AI buttons can estimate text meals, label photos, and healthier swaps.'
      : 'Offline food search, barcode & quick log work without a key. Add a free AI key in Settings to unlock meal estimates & swaps.';
    if (hint.style) hint.style.color = '';
  }
}

function _getTodayNutritionTotals() {
  const today = getLocalDateStr();
  const entries = (calorieLog && Array.isArray(calorieLog[today])) ? calorieLog[today] : [];
  const rawTarget = typeof getTodayCalorieTarget === 'function' ? Number(getTodayCalorieTarget()) : 0;
  const target = (Number.isFinite(rawTarget) && rawTarget > 0) ? Math.round(rawTarget) : 2000;
  const totalCals = Math.round(entries.reduce((s, e) => s + (Number(e && e.calories) || 0), 0));
  const totalP = Math.round(entries.reduce((s, e) => s + (Number(e && e.protein) || 0), 0));
  const totalC = Math.round(entries.reduce((s, e) => s + (Number(e && e.carbs) || 0), 0));
  const totalF = Math.round(entries.reduce((s, e) => s + (Number(e && e.fat) || 0), 0));
  const wList = (typeof weights !== 'undefined' && Array.isArray(weights)) ? weights : [];
  const latestWeight = wList.length
    ? wList.reduce((latest, entry) => (!latest || entry.date > latest.date) ? entry : latest, null)
    : null;
  const goals = (typeof userGoals !== 'undefined' && userGoals && typeof userGoals === 'object') ? userGoals : {};
  const explicitProtein = Number(goals.proteinTarget);
  const proteinTarget = (Number.isFinite(explicitProtein) && explicitProtein > 0)
    ? Math.round(explicitProtein)
    : (latestWeight && Number.isFinite(Number(latestWeight.val)) && Number(latestWeight.val) > 0
      ? Math.round(Number(latestWeight.val) * 1.6)
      : null);
  const diff = target - totalCals;
  const rawPct = target > 0 ? Math.round((totalCals / target) * 100) : 0;
  return {
    today,
    entries,
    target,
    totalCals,
    totalP,
    totalC,
    totalF,
    proteinTarget,
    remainingCals: Math.max(0, diff),
    overCals: diff < 0 ? Math.abs(diff) : 0,
    isOver: diff < 0,
    rawPct,
    barPct: Math.min(100, Math.max(0, rawPct)),
  };
}

const _MICRONUTRIENT_DEFS = [
  ['Fiber', 'g', 'fiber_g', 25],
  ['Sodium', 'mg', 'sodium_mg', 2300],
  ['Potassium', 'mg', 'potassium_mg', 3400],
  ['Calcium', 'mg', 'calcium_mg', 1000],
  ['Iron', 'mg', 'iron_mg', 8],
  ['Magnesium', 'mg', 'magnesium_mg', 400],
  ['Zinc', 'mg', 'zinc_mg', 11],
  ['Phosphorus', 'mg', 'phosphorus_mg', 700],
  ['Folate', 'mcg', 'folate_mcg', 400],
  ['Vitamin A', 'mcg', 'vitamin_a_mcg', 900],
  ['Vitamin C', 'mg', 'vitamin_c_mg', 90],
  ['Vitamin D', 'mcg', 'vitamin_d_mcg', 15],
  ['Vitamin E', 'mg', 'vitamin_e_mg', 15],
  ['Vitamin K', 'mcg', 'vitamin_k_mcg', 120],
  ['Vitamin B12', 'mcg', 'vitamin_b12_mcg', 2.4],
];
const _MICRONUTRIENT_DEF_BY_KEY = new Map(_MICRONUTRIENT_DEFS.map(d => [d[2], d]));

function _getNutritionUIPrefs() {
  if (typeof getUIPrefs === 'function') {
    const prefs = getUIPrefs();
    if (prefs && typeof prefs === 'object') return prefs;
  }
  return {
    calorieDisplay: 'remaining',
    showQuickPicker: true,
    pinnedMicros: ['fiber_g', 'sodium_mg', 'potassium_mg', 'iron_mg', 'vitamin_d_mcg'],
  };
}

function renderNutritionSummary() {
  const el = document.getElementById('nut-summary-text');
  if (!el) return;
  const s = _getTodayNutritionTotals();
  const prefs = _getNutritionUIPrefs();
  const calMode = (prefs.calorieDisplay === 'consumed' || prefs.calorieDisplay === 'percent')
    ? prefs.calorieDisplay
    : 'remaining';
  const bar = document.getElementById('nut-summary-bar');
  if (bar) {
    if (bar.dataset) bar.dataset.calMode = calMode;
    if (typeof bar.setAttribute === 'function') bar.setAttribute('data-cal-mode', calMode);
  }
  const proteinHtml = s.proteinTarget
    ? `P <strong>${escapeHtml(String(s.totalP))}</strong>/${escapeHtml(String(s.proteinTarget))}g`
    : `P <strong>${escapeHtml(String(s.totalP))}g</strong>`;
  const pctStatusCls = s.isOver ? ' is-over' : '';

  if (calMode === 'consumed') {
    el.innerHTML = `<span class="nut-summary-kcal"><strong>${escapeHtml(String(s.totalCals))}</strong> / ${escapeHtml(String(s.target))} kcal eaten</span><span class="nut-summary-sep">·</span><span class="nut-summary-pct${pctStatusCls}">${escapeHtml(String(s.rawPct))}%</span><span class="nut-summary-sep">·</span><span class="nut-summary-pro">${proteinHtml}</span>`;
  } else if (calMode === 'percent') {
    el.innerHTML = `<span class="nut-summary-pct${pctStatusCls}"><strong>${escapeHtml(String(s.rawPct))}%</strong> of ${escapeHtml(String(s.target))} kcal</span><span class="nut-summary-sep">·</span><span class="nut-summary-kcal">${escapeHtml(String(s.totalCals))} kcal</span><span class="nut-summary-sep">·</span><span class="nut-summary-pro">${proteinHtml}</span>`;
  } else {
    const remainHtml = s.isOver
      ? `<span class="nut-summary-rem is-over">${escapeHtml(String(s.overCals))} over</span>`
      : `<span class="nut-summary-rem">${escapeHtml(String(s.remainingCals))} left</span>`;
    el.innerHTML = `<span class="nut-summary-kcal"><strong>${escapeHtml(String(s.totalCals))}</strong> / ${escapeHtml(String(s.target))} kcal</span><span class="nut-summary-sep">·</span>${remainHtml}<span class="nut-summary-sep">·</span><span class="nut-summary-pro">${proteinHtml}</span>`;
  }
}

function renderDashboardNutritionSummary() {
  const el = document.getElementById('dash-nutrition-summary');
  if (!el) return;
  const s = _getTodayNutritionTotals();
  const prefs = _getNutritionUIPrefs();
  const calMode = (prefs.calorieDisplay === 'consumed' || prefs.calorieDisplay === 'percent')
    ? prefs.calorieDisplay
    : 'remaining';
  if (el.dataset) el.dataset.calMode = calMode;
  if (typeof el.setAttribute === 'function') el.setAttribute('data-cal-mode', calMode);
  const isClose = !s.isOver && s.rawPct > 80;
  const statusCls = s.isOver ? ' is-over' : (isClose ? ' is-close' : '');
  const barColor = s.rawPct > 100 ? 'var(--red)' : s.rawPct > 80 ? 'var(--yellow)' : 'var(--green)';
  const remainText = s.isOver
    ? `${s.overCals} kcal over`
    : `${s.remainingCals} kcal left`;
  const proteinPillText = s.proteinTarget
    ? `P ${s.totalP}/${s.proteinTarget}g`
    : `P ${s.totalP}g`;
  const countNote = s.entries.length
    ? `${s.entries.length} item${s.entries.length === 1 ? '' : 's'} logged`
    : 'Nothing logged yet today';

  const { cyclingMode } = _getCalorieTargetForDate(s.today);
  const cyclingBadgeHtml = cyclingMode === 'training'
    ? '<span class="nut-cycling-pill is-training dash-nut-cycling">⚡ Training</span>'
    : cyclingMode === 'rest'
    ? '<span class="nut-cycling-pill is-rest dash-nut-cycling">🌙 Rest</span>'
    : '';

  const ringRadius = 22;
  const ringCirc = Math.round((2 * Math.PI * ringRadius) * 100) / 100;
  const ringOffset = Math.round((ringCirc * (1 - s.barPct / 100)) * 100) / 100;

  let headHtml;
  if (calMode === 'consumed') {
    headHtml = `
      <div class="dash-nut-kcal">
        <strong class="dash-nut-eaten">${escapeHtml(String(s.totalCals))}</strong>
        <span class="dash-nut-target">/ ${escapeHtml(String(s.target))} kcal</span>
      </div>
      <div class="dash-nut-badges">
        ${cyclingBadgeHtml}
        <span class="dash-nut-remaining${statusCls}">${escapeHtml(String(s.rawPct))}% of goal</span>
      </div>`;
  } else if (calMode === 'percent') {
    headHtml = `
      <div class="dash-nut-kcal">
        <strong class="dash-nut-eaten">${escapeHtml(String(s.rawPct))}%</strong>
        <span class="dash-nut-target">of daily target</span>
      </div>
      <div class="dash-nut-badges">
        ${cyclingBadgeHtml}
        <span class="dash-nut-remaining${statusCls}">${escapeHtml(String(s.totalCals))} / ${escapeHtml(String(s.target))} kcal</span>
      </div>`;
  } else {
    headHtml = `
      <div class="dash-nut-kcal">
        <strong class="dash-nut-eaten">${escapeHtml(String(s.totalCals))}</strong>
        <span class="dash-nut-target">/ ${escapeHtml(String(s.target))} kcal</span>
      </div>
      <div class="dash-nut-badges">
        ${cyclingBadgeHtml}
        <span class="dash-nut-remaining${statusCls}">${escapeHtml(remainText)}</span>
      </div>`;
  }

  el.innerHTML = `
    <div class="dash-nut-top">
      <div class="dash-nut-ring-wrap">
        <svg class="dash-nut-ring-svg" viewBox="0 0 54 54" width="54" height="54" aria-hidden="true">
          <circle class="dash-nut-ring-track" cx="27" cy="27" r="${ringRadius}" />
          <circle class="dash-nut-ring-arc" cx="27" cy="27" r="${ringRadius}" transform="rotate(-90 27 27)" stroke="${barColor}" stroke-dasharray="${ringCirc}" stroke-dashoffset="${ringOffset}" />
        </svg>
        <span class="dash-nut-ring-pct${s.isOver ? ' is-over' : ''}">${escapeHtml(String(s.rawPct))}%</span>
      </div>
      <div class="dash-nut-head">${headHtml}
      </div>
    </div>
    <div class="dash-nut-bar cardio-bar" role="progressbar" aria-valuenow="${escapeHtml(String(s.barPct))}" aria-valuemin="0" aria-valuemax="100" aria-label="Daily calorie progress">
      <div class="dash-nut-fill cardio-fill${statusCls}" style="width:${escapeHtml(String(s.barPct))}%;background:${barColor}"></div>
    </div>
    <div class="dash-nut-meta">
      <div class="cal-macro-pills dash-nut-macros">
        <span class="cal-macro-pill p">${escapeHtml(proteinPillText)}</span>
        <span class="cal-macro-pill c">C ${escapeHtml(String(s.totalC))}g</span>
        <span class="cal-macro-pill f">F ${escapeHtml(String(s.totalF))}g</span>
      </div>
      <span class="dash-nut-count">${escapeHtml(countNote)}</span>
    </div>
    <div class="dash-nut-actions">
      <button type="button" class="btn-red dash-nut-btn" onclick="openNutritionTab('log', { focusInput: true })">+ Log Food</button>
      <button type="button" class="btn-ghost dash-nut-btn" onclick="openNutritionTab('recipes')">🌍 Recipes</button>
      <button type="button" class="btn-ghost dash-nut-btn" onclick="openNutritionTab('builder')">🍳 Dish Builder</button>
    </div>`;
}

function _renderHeroMacroCard(kind, label, eaten, target, opts = {}) {
  const hasTarget = Number.isFinite(target) && target > 0;
  let badgeHtml = '';
  let targetHtml = '';
  let fillPct = 0;

  if (hasTarget) {
    const diff = target - eaten;
    const isOver = diff < 0;
    badgeHtml = isOver
      ? `<span class="nut-macro-rem is-over">${escapeHtml(String(Math.abs(diff)))}g over</span>`
      : `<span class="nut-macro-rem">${escapeHtml(String(diff))}g left</span>`;
    targetHtml = `/ ${escapeHtml(String(target))}g${opts.isAuto ? ' auto' : ''}`;
    fillPct = Math.min(100, Math.max(0, Math.round((eaten / target) * 100)));
  } else {
    badgeHtml = `<button type="button" class="nut-macro-set-hint" onclick="if(typeof openSettingsTab==='function'){openSettingsTab('profile',{anchor:'s-goals'});}else if(typeof showPage==='function'){showPage('settings');}">Set goal</button>`;
    const share = Number.isFinite(opts.sharePct) && opts.sharePct > 0 ? Math.min(100, Math.round(opts.sharePct)) : 0;
    targetHtml = share > 0 ? `${escapeHtml(String(share))}% kcal` : 'No target';
    fillPct = share;
  }

  return `
    <div class="nut-macro-card is-${escapeHtml(kind)}">
      <div class="nut-macro-head">
        <span class="nut-macro-title">${escapeHtml(label)}</span>
        ${badgeHtml}
      </div>
      <div class="nut-macro-nums">
        <strong class="nut-macro-eaten">${escapeHtml(String(eaten))}g</strong>
        <span class="nut-macro-target">${targetHtml}</span>
      </div>
      <div class="nut-macro-bar" role="progressbar" aria-valuenow="${escapeHtml(String(fillPct))}" aria-valuemin="0" aria-valuemax="100" aria-label="${escapeHtml(label)} progress">
        <div class="nut-macro-fill" style="width:${escapeHtml(String(fillPct))}%"></div>
      </div>
    </div>`;
}

function renderCalorieTracker() {
  renderNutritionSummary();
  renderDashboardNutritionSummary();
  renderNutritionAIStatus();
  const el = document.getElementById('cal-tracker-content');
  if(!el) return;

  const prevQuickEl = document.getElementById('nut-quick-foods-collapse');
  const prevMicroEl = document.getElementById('nut-micro-all-collapse');
  const wasQuickOpen = Boolean(
    prevQuickEl &&
    (prevQuickEl.open === true || (typeof prevQuickEl.hasAttribute === 'function' && prevQuickEl.hasAttribute('open')))
  );
  const wasMicroOpen = Boolean(
    prevMicroEl &&
    (prevMicroEl.open === true || (typeof prevMicroEl.hasAttribute === 'function' && prevMicroEl.hasAttribute('open')))
  );

  const today = getLocalDateStr();
  const viewDate = getActiveNutritionDate();
  const isToday = viewDate === today;
  const entries = Array.isArray(calorieLog[viewDate]) ? calorieLog[viewDate] : [];
  const { target, cyclingMode } = _getCalorieTargetForDate(viewDate);
  const totalCals = Math.round(entries.reduce((s,e) => s + (Number(e && e.calories) || 0), 0));
  const totalP = Math.round(entries.reduce((s,e) => s + (Number(e && e.protein) || 0), 0));
  const totalC = Math.round(entries.reduce((s,e) => s + (Number(e && e.carbs) || 0), 0));
  const totalF = Math.round(entries.reduce((s,e) => s + (Number(e && e.fat) || 0), 0));
  const latestWeight = weights.length ? weights.reduce((latest, entry) => (!latest || entry.date > latest.date) ? entry : latest, null) : null;
  const explicitProtein = Number(userGoals.proteinTarget);
  const proteinTarget = (Number.isFinite(explicitProtein) && explicitProtein > 0)
    ? Math.round(explicitProtein)
    : (latestWeight && Number(latestWeight.val) > 0 ? Math.round(Number(latestWeight.val) * 1.6) : null);
  const proteinIsAuto = !(Number.isFinite(explicitProtein) && explicitProtein > 0) && Boolean(proteinTarget);
  const rawCarbTarget = Number(userGoals.carbTarget);
  const carbTarget = (Number.isFinite(rawCarbTarget) && rawCarbTarget > 0) ? Math.round(rawCarbTarget) : null;
  const rawFatTarget = Number(userGoals.fatTarget);
  const fatTarget = (Number.isFinite(rawFatTarget) && rawFatTarget > 0) ? Math.round(rawFatTarget) : null;

  const rawPct = target ? Math.round(totalCals / target * 100) : 0;
  const barPct = Math.min(100, Math.max(0, rawPct));
  const barColor = rawPct > 100 ? 'var(--red)' : rawPct > 80 ? 'var(--yellow)' : 'var(--green)';

  const prefs = _getNutritionUIPrefs();
  const calMode = (prefs.calorieDisplay === 'consumed' || prefs.calorieDisplay === 'percent')
    ? prefs.calorieDisplay
    : 'remaining';
  const diff = (Number(target) || 0) - totalCals;
  const isOver = diff < 0;
  const remainingCals = Math.round(Math.max(0, diff));
  const overCals = isOver ? Math.round(Math.abs(diff)) : 0;
  const pctStatusCls = isOver ? ' is-over' : '';

  const ringRadius = 60;
  const ringCirc = Math.round((2 * Math.PI * ringRadius) * 100) / 100;
  const ringOffset = Math.round((ringCirc * (1 - barPct / 100)) * 100) / 100;

  let ringCenterHtml = '';
  let heroSubHtml = '';
  if (calMode === 'consumed') {
    ringCenterHtml = `
      <div class="nut-ring-val${pctStatusCls}">${escapeHtml(String(totalCals))}</div>
      <div class="nut-ring-unit">kcal eaten</div>
      <div class="nut-ring-pct${pctStatusCls}">${escapeHtml(String(rawPct))}%</div>`;
    heroSubHtml = `
      <span><strong class="nut-hero-eaten">${escapeHtml(String(totalCals))}</strong> / ${escapeHtml(String(target))} kcal eaten</span>
      <span class="nut-summary-pct${pctStatusCls}">${escapeHtml(String(rawPct))}% of goal</span>`;
  } else if (calMode === 'percent') {
    ringCenterHtml = `
      <div class="nut-ring-val${pctStatusCls}"><strong>${escapeHtml(String(rawPct))}%</strong></div>
      <div class="nut-ring-unit">of daily goal</div>
      <div class="nut-ring-pct">${escapeHtml(String(totalCals))} kcal</div>`;
    heroSubHtml = `
      <span><strong class="nut-hero-eaten">${escapeHtml(String(totalCals))}</strong> / ${escapeHtml(String(target))} kcal</span>
      <span class="nut-summary-rem${pctStatusCls}">${escapeHtml(isOver ? `${overCals} kcal over` : `${remainingCals} kcal left`)}</span>`;
  } else {
    ringCenterHtml = `
      <div class="nut-ring-val${pctStatusCls}">${escapeHtml(String(isOver ? overCals : remainingCals))}</div>
      <div class="nut-ring-unit${pctStatusCls}">${isOver ? 'kcal over' : 'kcal left'}</div>
      <div class="nut-ring-pct">${escapeHtml(String(rawPct))}%</div>`;
    const remainBadge = isOver
      ? `<span class="nut-summary-rem is-over">${escapeHtml(String(overCals))} kcal over</span>`
      : `<span class="nut-summary-rem">${escapeHtml(String(remainingCals))} kcal left</span>`;
    heroSubHtml = `
      <span><strong class="nut-hero-eaten">${escapeHtml(String(totalCals))}</strong> / ${escapeHtml(String(target))} kcal</span>
      <span class="nut-hero-sub-right">${remainBadge} <span class="nut-hero-sub-sep">·</span> <span>${escapeHtml(String(rawPct))}%</span></span>`;
  }

  const dateLabel = _formatNutritionDateLabel(viewDate);
  const cyclingPillHtml = cyclingMode === 'training'
    ? '<span class="nut-cycling-pill is-training">⚡ Training Day</span>'
    : cyclingMode === 'rest'
    ? '<span class="nut-cycling-pill is-rest">🌙 Rest Day</span>'
    : '';

  const totalMacroKcal = (totalP * 4) + (totalC * 4) + (totalF * 9);
  const shareP = totalMacroKcal > 0 ? Math.round((totalP * 4 / totalMacroKcal) * 100) : 0;
  const shareC = totalMacroKcal > 0 ? Math.round((totalC * 4 / totalMacroKcal) * 100) : 0;
  const shareF = totalMacroKcal > 0 ? Math.round((totalF * 9 / totalMacroKcal) * 100) : 0;

  let html = '';

  // 1. Hero Macro HUD
  html += `
    <div class="nut-hero-hud" data-cal-mode="${escapeHtml(calMode)}" data-view-date="${escapeHtml(viewDate)}">
      <div class="nut-date-bar">
        <button type="button" class="nut-date-btn" onclick="shiftNutritionDate(-1)" aria-label="Previous day" title="Previous day">‹</button>
        <div class="nut-date-center">
          <span class="nut-date-label">${escapeHtml(dateLabel)}</span>
          ${!isToday ? '<button type="button" class="nut-today-pill" onclick="resetNutritionDateToToday()">Back to Today</button>' : ''}
          ${cyclingPillHtml}
        </div>
        <button type="button" class="nut-date-btn" onclick="shiftNutritionDate(1)" ${isToday ? 'disabled ' : ''}aria-label="Next day" title="${isToday ? 'Viewing today' : 'Next day'}">›</button>
      </div>

      <div class="nut-hero-visual">
        <div class="nut-ring-wrap">
          <svg class="nut-ring-svg" viewBox="0 0 148 148" width="148" height="148" aria-hidden="true">
            <circle class="nut-ring-track" cx="74" cy="74" r="${ringRadius}" />
            <circle class="nut-ring-arc" cx="74" cy="74" r="${ringRadius}" transform="rotate(-90 74 74)" stroke="${barColor}" stroke-dasharray="${ringCirc}" stroke-dashoffset="${ringOffset}" />
          </svg>
          <div class="nut-ring-center">
            ${ringCenterHtml}
          </div>
        </div>

        <div class="nut-hero-sub">
          ${heroSubHtml}
        </div>
        <div class="cardio-bar nut-hero-bar" role="progressbar" aria-valuenow="${escapeHtml(String(barPct))}" aria-valuemin="0" aria-valuemax="100" aria-label="Daily calorie progress">
          <div class="cardio-fill" style="width:${barPct}%;background:${barColor}"></div>
        </div>
      </div>

      <div class="nut-hero-actions">
        <button type="button" class="btn-primary nut-hero-act-btn" onclick="openFoodSearchModal('log')">🔎 Search &amp; Barcode</button>
        <button type="button" class="btn-ghost nut-hero-act-btn" onclick="startVoiceFoodInput()">🎙️ Voice</button>
        <button type="button" class="btn-ghost nut-hero-act-btn" onclick="openQuickDockLabel()">🏷️ Label</button>
        <button type="button" class="btn-ghost nut-hero-act-btn" onclick="if(typeof openAIWithContext==='function'){openAIWithContext();}else if(typeof toggleChat==='function'){toggleChat();}">✨ AI</button>
      </div>

      <div class="nut-macro-grid">
        ${_renderHeroMacroCard('protein', 'Protein', totalP, proteinTarget, { isAuto: proteinIsAuto, sharePct: shareP })}
        ${_renderHeroMacroCard('carbs', 'Carbs', totalC, carbTarget, { sharePct: shareC })}
        ${_renderHeroMacroCard('fat', 'Fat', totalF, fatTarget, { sharePct: shareF })}
      </div>
    </div>`;

  // 2. Meal-Slot Diary
  const grouped = { breakfast: [], lunch: [], dinner: [], snacks: [] };
  entries.forEach((entry, idx) => {
    const slotKey = _normalizeMealSlot(entry && entry.meal) || _inferMealSlotFromTime(entry && entry.time);
    grouped[slotKey].push({ entry, idx });
  });

  const isFavFn = typeof isFavoriteFood === 'function' ? isFavoriteFood : () => false;
  const safeViewDate = escapeHtml(viewDate);

  html += `<div class="nut-diary-slots">`;
  for (const slot of MEAL_SLOTS) {
    const slotItems = grouped[slot.key];
    const slotCals = Math.round(slotItems.reduce((sum, item) => sum + (Number(item.entry && item.entry.calories) || 0), 0));
    const slotP = Math.round(slotItems.reduce((sum, item) => sum + (Number(item.entry && item.entry.protein) || 0), 0));
    const hasItems = slotItems.length > 0;
    const subText = hasItems
      ? `${slotCals} kcal · ${slotP}g P`
      : 'No items';

    let itemsHtml = '';
    if (hasItems) {
      itemsHtml = `<div class="nut-meal-slot-items">${slotItems.map(({ entry: e, idx }) => {
        const isEditing = Boolean(
          _inlinePortionEdit &&
          _inlinePortionEdit.dateKey === viewDate &&
          _inlinePortionEdit.idx === idx
        );
        const fav = isFavFn(e.name);
        const safeName = escapeHtml(e.name);
        const safeIdx = escapeHtml(String(idx));
        const safeGramsVal = escapeHtml(String(e.grams || 100));
        return `
          <div class="cal-log-item${isEditing ? ' is-editing' : ''}">
            <div class="cal-log-main">
              <div class="cal-log-name">
                ${safeName}${e.country ? `<span class="cal-log-country">(${escapeHtml(e.country)})</span>` : ''}
              </div>
              <div class="cal-log-meta">
                ${e.grams ? `<span class="cal-log-amount"${e.gramsEstimated ? ' title="Estimated by AI"' : ''}>${e.gramsEstimated ? '~' : ''}${escapeHtml(String(e.grams))}g</span>` : ''}
                ${e.time ? `<span class="cal-log-time">${escapeHtml(e.time)}</span>` : ''}
              </div>
            </div>
            <div class="cal-macro-pills">
              ${e.protein ? `<span class="cal-macro-pill p">${escapeHtml(String(e.protein))}p</span>` : ''}
              ${e.carbs ? `<span class="cal-macro-pill c">${escapeHtml(String(e.carbs))}c</span>` : ''}
              ${e.fat ? `<span class="cal-macro-pill f">${escapeHtml(String(e.fat))}f</span>` : ''}
            </div>
            <span class="cal-log-cals">${escapeHtml(String(e.calories))}</span>
            <div class="nut-item-actions">
              <button type="button" class="del-btn del-btn-sm nut-edit-btn" data-entry-idx="${safeIdx}" data-entry-date="${safeViewDate}" onclick="openInlinePortionEdit(Number(this.dataset.entryIdx), this.dataset.entryDate)" title="Scale portion (g)" aria-label="Edit portion for ${safeName}">✏️</button>
              <button type="button" class="del-btn del-btn-sm" data-entry-idx="${safeIdx}" data-entry-date="${safeViewDate}" onclick="toggleFavoriteFoodAtDate(Number(this.dataset.entryIdx), this.dataset.entryDate)" style="color:${fav ? 'var(--yellow)' : 'var(--muted)'}" title="${fav ? 'Unpin from' : 'Pin to'} Quick Log" aria-label="${fav ? 'Unpin' : 'Pin'} ${safeName}">${fav ? '★' : '☆'}</button>
              <button type="button" class="del-btn del-btn-sm" data-entry-idx="${safeIdx}" data-entry-date="${safeViewDate}" onclick="deleteFoodEntry(Number(this.dataset.entryIdx), this.dataset.entryDate)" title="Delete ${safeName}" aria-label="Delete ${safeName}">×</button>
            </div>
            ${isEditing ? `
            <div class="nut-inline-edit">
              <label class="nut-inline-edit-label" for="nut-inline-grams-input">Grams</label>
              <input type="number" id="nut-inline-grams-input" class="nut-inline-grams-input" min="1" step="1" value="${safeGramsVal}" data-entry-idx="${safeIdx}" data-entry-date="${safeViewDate}" onkeydown="if(event.key==='Enter'){event.preventDefault();saveInlinePortionEdit(Number(this.dataset.entryIdx),this.dataset.entryDate);}else if(event.key==='Escape'){event.preventDefault();cancelInlinePortionEdit();}" aria-label="Portion in grams">
              <button type="button" class="btn-primary nut-inline-save-btn" data-entry-idx="${safeIdx}" data-entry-date="${safeViewDate}" onclick="saveInlinePortionEdit(Number(this.dataset.entryIdx), this.dataset.entryDate)">Save</button>
              <button type="button" class="btn-ghost nut-inline-cancel-btn" onclick="cancelInlinePortionEdit()">Cancel</button>
            </div>` : ''}
          </div>`;
      }).join('')}</div>`;
    }

    html += `
      <div class="nut-meal-slot${hasItems ? ' has-items' : ''}" data-meal-slot="${escapeHtml(slot.key)}">
        <div class="nut-meal-slot-head">
          <span class="nut-meal-slot-icon" aria-hidden="true">${slot.emoji}</span>
          <div class="nut-meal-slot-info">
            <span class="nut-meal-slot-title">${escapeHtml(slot.label)}</span>
            <span class="nut-meal-slot-sub">${escapeHtml(subText)}</span>
          </div>
          <button type="button" class="nut-meal-add-btn" data-meal-slot="${escapeHtml(slot.key)}" onclick="openMealSlotAdd(this.dataset.mealSlot)" aria-label="Add food to ${escapeHtml(slot.label)}" title="Add food to ${escapeHtml(slot.label)}">+</button>
        </div>
        ${itemsHtml}
      </div>`;
  }
  if (!entries.length) {
    html += `
      <div class="nut-empty-day">
        <div class="nut-empty-day-text">${isToday ? 'No food logged yet today — tap any meal <strong>+</strong> or quick-log below.' : `No food logged on ${escapeHtml(dateLabel)}. Tap any meal <strong>+</strong> to add an entry.`}</div>
        <div class="nut-empty-day-actions">
          <button type="button" class="btn-red" onclick="if(typeof qlScrollTo==='function'){qlScrollTo('food-name-input')}else{document.getElementById('food-name-input')?.focus()}">Add Quick Food</button>
          <button type="button" class="btn-ghost" onclick="toggleChat()">Ask AI Coach</button>
        </div>
      </div>`;
  }
  html += `</div>`;

  // 3. Pinned Micronutrients Card
  const micronutrients = micronutrientLog[viewDate];
  const loggedMicros = !micronutrients ? _sumLoggedEntryMicros(entries) : { micros: null, count: 0 };
  const activeMicros = micronutrients || (loggedMicros.count > 0 && loggedMicros.micros ? loggedMicros.micros : null);
  let microBodyHtml = '';
  let microExtraCollapseHtml = '';
  if (activeMicros) {
    const trackedNote = (!micronutrients && loggedMicros.count > 0)
      ? `<div style="grid-column:1/-1;font-size:11px;color:var(--muted);padding:2px 0">Tracked from ${loggedMicros.count} logged food(s) — tap Estimate micros for full AI coverage</div>`
      : '';
    const allMicroKeys = _MICRONUTRIENT_DEFS.map(d => d[2]);
    const rawPinned = Array.isArray(prefs.pinnedMicros) ? prefs.pinnedMicros : [];
    const pinnedSet = new Set();
    const pinnedKeys = [];
    for (const k of rawPinned) {
      if (typeof k === 'string' && _MICRONUTRIENT_DEF_BY_KEY.has(k) && !pinnedSet.has(k)) {
        pinnedSet.add(k);
        pinnedKeys.push(k);
      }
    }
    const otherKeys = allMicroKeys.filter(k => !pinnedSet.has(k));

    if (pinnedKeys.length > 0 && otherKeys.length > 0) {
      microBodyHtml = `${trackedNote}${renderMicronutrientValues(activeMicros, pinnedKeys)}`;
      microExtraCollapseHtml = `<details id="nut-micro-all-collapse" class="nut-collapse nut-micro-all-collapse"${wasMicroOpen ? ' open' : ''}><summary>View all 15 micronutrients (+${otherKeys.length} more)</summary><div class="nut-collapse-body"><div class="nut-micro-extra-grid">${renderMicronutrientValues(activeMicros, otherKeys)}</div></div></details>`;
    } else if (pinnedKeys.length === 0) {
      microBodyHtml = `${trackedNote}<div style="grid-column:1/-1;font-size:12px;color:var(--muted);padding:6px 0">No micronutrients pinned — tap ⚙️ Pin or expand all 15 below.</div>`;
      microExtraCollapseHtml = `<details id="nut-micro-all-collapse" class="nut-collapse nut-micro-all-collapse"${wasMicroOpen ? ' open' : ''}><summary>View all 15 micronutrients</summary><div class="nut-collapse-body"><div class="nut-micro-extra-grid">${renderMicronutrientValues(activeMicros, allMicroKeys)}</div></div></details>`;
    } else {
      microBodyHtml = `${trackedNote}${renderMicronutrientValues(activeMicros, pinnedKeys)}`;
      microExtraCollapseHtml = '';
    }
  } else {
    microBodyHtml = '<div style="grid-column:1/-1;font-size:12px;color:var(--muted);padding:8px 0">Add food first, then estimate fiber, sodium, potassium, calcium, iron, and vitamins.</div>';
  }
  html += `
    <div class="card nut-micro-card">
      <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;flex-wrap:wrap">
        <div>
          <div style="font-size:13px;font-weight:700">Micronutrients</div>
          <div style="font-size:11px;color:var(--muted)">${isToday ? 'AI estimates from today\'s logged foods' : `Estimates for ${escapeHtml(dateLabel)}`}</div>
        </div>
        <div class="nut-micro-actions">
          <button type="button" class="btn-ghost nut-pin-micros-btn" id="nut-pin-micros-btn" onclick="openSettingsTab('personalize',{anchor:'s-personalize'})" title="Choose pinned micronutrients" aria-label="Pin micronutrients">⚙️ Pin</button>
          <button type="button" class="btn-ghost" id="micronutrient-btn" onclick="estimateDailyMicronutrients()" style="font-size:11px">🤖 Estimate micros</button>
        </div>
      </div>
      <div id="micronutrient-status" style="font-size:11px;color:var(--muted);margin-top:8px"></div>
      <div id="micronutrient-values">
        ${microBodyHtml}
      </div>
      ${microExtraCollapseHtml}
    </div>`;

  // 4. Quick Foods Card (Recent foods + collapsed quick picker, gated by showQuickPicker)
  const cuisinePref = (userGoals.cuisinePref || 'both').toLowerCase();
  let quickOptions = [];
  if(cuisinePref === 'bangladeshi' || cuisinePref === 'bd') quickOptions = COMMON_FOODS.BD;
  else if(cuisinePref === 'international' || cuisinePref === 'intl' || cuisinePref === 'int') quickOptions = COMMON_FOODS.INT;
  else quickOptions = [...COMMON_FOODS.BD, ...COMMON_FOODS.INT];

  if(prefs.showQuickPicker !== false && (recentFoods.length || quickOptions.length)) {
    html += `<div class="card nut-quick-foods-card">`;
    if(recentFoods.length) {
      html += `<div style="margin-bottom:${quickOptions.length ? '12px' : '0'}">
        <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:8px">
          <span style="font-size:13px;font-weight:700">Recent foods</span>
          <button type="button" class="btn-ghost" style="font-size:11px;padding:6px 10px;color:var(--muted)" onclick="clearRecentFoods()">Clear recent</button>
        </div>
        <div style="display:flex;flex-wrap:wrap;gap:8px">${recentFoods.map(item => `
          <div class="recent-food-pill" style="display:inline-flex;align-items:center;gap:6px;background:var(--card2);border:1px solid var(--border);border-radius:999px;padding:8px 10px;">
            <button type="button" class="pill-btn" tabindex="0" aria-label="Add ${escapeHtml(item.name)} — ${item.kcal} kcal, ${item.protein}g protein, ${item.carbs}g carbs, ${item.fat}g fat" onclick="addQuickFoodEntryFromButton(this)" onkeydown="if(event.key==='Enter'||event.key===' '||event.code==='Space'){addQuickFoodEntryFromButton(this);event.preventDefault();}" data-name="${escapeHtml(item.name)}" data-kcal="${item.kcal}" data-protein="${item.protein}" data-carbs="${item.carbs}" data-fat="${item.fat}" data-grams="${item.grams}" data-country="${escapeHtml(item.country || '')}" style="border-radius:999px;">${escapeHtml(item.name)} · ${item.kcal} cal [${item.protein}g P | ${item.carbs}g C | ${item.fat}g F]</button>
            <button type="button" class="del-btn del-btn-sm" tabindex="0" aria-label="Remove ${escapeHtml(item.name)}" data-name="${escapeHtml(item.name)}" onclick="removeRecentFood(this.dataset.name);event.stopPropagation();" onkeydown="if(event.key==='Enter'||event.key===' '||event.code==='Space'){ removeRecentFood(this.dataset.name); event.stopPropagation(); event.preventDefault(); }" title="Remove this recent food">×</button>
          </div>`).join('')}</div>
      </div>`;
    }
    if(quickOptions.length) {
      const quickLabel = cuisinePref === 'bangladeshi' || cuisinePref === 'bd'
        ? 'Bangladeshi quick foods'
        : cuisinePref.startsWith('int')
        ? 'International quick foods'
        : 'Quick food picker';
      html += `<details id="nut-quick-foods-collapse" class="nut-collapse nut-quick-collapse"${wasQuickOpen ? ' open' : ''}><summary>⚡ ${escapeHtml(quickLabel)} (${quickOptions.length}) · Tap to log</summary><div class="nut-collapse-body"><div style="display:flex;flex-wrap:wrap;gap:8px">${quickOptions.map(item => `<button type="button" class="pill-btn" onclick="addQuickFoodEntryFromButton(this)" data-name="${escapeHtml(item.name)}" data-kcal="${item.kcal}" data-protein="${item.protein}" data-carbs="${item.carbs}" data-fat="${item.fat}" data-grams="${item.grams}" data-country="${escapeHtml(item.country || '')}">${escapeHtml(item.name)} · ${item.kcal} cal</button>`).join('')}</div></div></details>`;
    }
    html += `</div>`;
  }

  el.innerHTML = html;
  if (wasQuickOpen) {
    const freshQuick = document.getElementById('nut-quick-foods-collapse');
    if (freshQuick) {
      freshQuick.open = true;
      if (typeof freshQuick.setAttribute === 'function') freshQuick.setAttribute('open', '');
    }
  }
  if (wasMicroOpen) {
    const freshMicro = document.getElementById('nut-micro-all-collapse');
    if (freshMicro) {
      freshMicro.open = true;
      if (typeof freshMicro.setAttribute === 'function') freshMicro.setAttribute('open', '');
    }
  }
  _syncMealSlotPickerUI();
  if(typeof renderQuickLog === 'function') renderQuickLog();
}

function renderMacroTargetBar(label, total, target, color) {
  if(!target) return '';
  const pct = Math.min(100, Math.round(total / target * 100));
  return `<div style="margin-top:10px">
    <div style="display:flex;justify-content:space-between;font-size:11px;color:var(--muted);margin-bottom:5px"><span>${label} target</span><span>${Math.round(total)} / ${target}g</span></div>
    <div class="cardio-bar"><div class="cardio-fill" style="width:${pct}%;background:${color}"></div></div>
  </div>`;
}

function renderMicronutrientValues(values, keysFilter) {
  const safeValues = (values && typeof values === 'object') ? values : {};
  let defs;
  if (Array.isArray(keysFilter)) {
    const seen = new Set();
    defs = [];
    for (const k of keysFilter) {
      if (typeof k === 'string' && _MICRONUTRIENT_DEF_BY_KEY.has(k) && !seen.has(k)) {
        seen.add(k);
        defs.push(_MICRONUTRIENT_DEF_BY_KEY.get(k));
      }
    }
  } else {
    defs = _MICRONUTRIENT_DEFS;
  }
  return defs.map(([label, unit, key, target]) => {
    const rawNum = Number(safeValues[key]);
    const num = (Number.isFinite(rawNum) && rawNum >= 0) ? rawNum : 0;
    const pct = target ? Math.round(num / target * 100) : 0;
    const barW = Math.min(100, Math.max(0, pct));
    const color = key === 'sodium_mg'
      ? (pct > 100 ? 'var(--red)' : pct > 80 ? 'var(--yellow)' : 'var(--green)')
      : (pct >= 80 ? 'var(--green)' : 'var(--orange)');
    return `
    <div class="nut-micro-tile">
      <div class="nut-micro-label">${label}</div>
      <div class="nut-micro-val">${num.toFixed(1)}${unit}</div>
      <div class="nut-micro-bar"><div class="nut-micro-fill" style="width:${barW}%;background:${color}"></div></div>
      <div class="nut-micro-pct" style="color:${color}">${pct}% of daily reference</div>
    </div>`;
  }).join('');
}

async function estimateDailyMicronutrients() {
  const viewDate = getActiveNutritionDate();
  const entries = calorieLog[viewDate] || [];
  const button = document.getElementById('micronutrient-btn');
  const status = document.getElementById('micronutrient-status');
  const values = document.getElementById('micronutrient-values');
  if(!entries.length) {
    status.textContent = 'Log at least one food first.';
    status.style.color = 'var(--orange)';
    return;
  }
  if(!isNutritionAIReady()) {
    renderNutritionMissingKeyNotice(status, 'AI micronutrient estimation', 'Offline food tracking works without a key. Add a free AI key in Settings to estimate daily micronutrients.');
    return;
  }
  if(aiConfig.shareHealthData === false) {
    status.textContent = 'Enable health and progress data sharing in AI settings to estimate daily micros.';
    status.style.color = 'var(--orange)';
    return;
  }

  button.disabled = true;
  status.textContent = 'Estimating...';
  status.style.color = 'var(--muted)';
  try {
    const foodSummary = entries.map(entry => `${entry.name} (${entry.grams || '?'}g)`).join('\n');
    const response = await callAI([
      { role:'system', content:'You are a nutrition assistant. Return only valid JSON with numeric daily totals. Estimate these nutrients from the listed foods: fiber_g, sodium_mg, potassium_mg, calcium_mg, iron_mg, magnesium_mg, zinc_mg, phosphorus_mg, folate_mcg, vitamin_a_mcg, vitamin_c_mg, vitamin_d_mcg, vitamin_e_mg, vitamin_k_mcg, vitamin_b12_mcg. Do not include explanations.' },
      { role:'user', content:`Estimate total micronutrients for these foods eaten today:\n${foodSummary}\nReturn JSON with exactly these keys: fiber_g, sodium_mg, potassium_mg, calcium_mg, iron_mg, magnesium_mg, zinc_mg, phosphorus_mg, folate_mcg, vitamin_a_mcg, vitamin_c_mg, vitamin_d_mcg, vitamin_e_mg, vitamin_k_mcg, vitamin_b12_mcg.` }
    ]);
    const jsonMatch = response.match(/```(?:json)?\s*([\s\S]*?)\s*```/) || response.match(/(\{[\s\S]*\})/);
    if(!jsonMatch) throw new Error('AI response did not contain JSON.');
    const parsed = JSON.parse(jsonMatch[1].trim());
    const keys = _MICRONUTRIENT_DEFS.map(d => d[2]);
    let validCount = 0;
    const normalized = {};
    keys.forEach(key => {
      const raw = parsed[key];
      const num = (raw === null || raw === undefined || raw === '' || typeof raw === 'boolean') ? NaN : Number(raw);
      if(Number.isFinite(num) && num >= 0) {
        normalized[key] = num;
        validCount++;
      } else {
        normalized[key] = 0;
      }
    });
    if(validCount < 8) throw new Error('Incomplete micronutrient data returned.');
    micronutrientLog[viewDate] = normalized;
    save('fitdash_micronutrient_log', micronutrientLog);
    if (document.getElementById('cal-tracker-content')) {
      renderCalorieTracker();
    } else if (values) {
      values.innerHTML = renderMicronutrientValues(micronutrientLog[viewDate]);
    }
    const freshStatus = document.getElementById('micronutrient-status') || status;
    if (freshStatus) {
      freshStatus.textContent = 'Estimated from logged foods. Values are approximate.';
      if (freshStatus.style) freshStatus.style.color = 'var(--green)';
    }
  } catch(err) {
    const freshStatus = document.getElementById('micronutrient-status') || status;
    if (freshStatus) {
      freshStatus.textContent = `Micronutrient estimate failed: ${err.message.slice(0,120)}`;
      if (freshStatus.style) freshStatus.style.color = 'var(--red)';
    }
  } finally {
    const freshBtn = document.getElementById('micronutrient-btn');
    if (freshBtn) freshBtn.disabled = false;
    if (button) button.disabled = false;
  }
}

async function analyzeLabelPhoto(input) {
  const file = input.files?.[0];
  const status = document.getElementById('label-photo-status');
  if(!file) return;
  if((typeof aiOfflineBlocked === 'function' && aiOfflineBlocked({ provider: 'gemini' })) || navigator.onLine === false) {
    status.textContent = 'You are offline. Label photo scanning needs an internet connection.';
    status.style.color = 'var(--orange)';
    input.value = '';
    return;
  }
  if(!file.type || !file.type.startsWith('image/')) {
    status.textContent = 'Please select a valid image file.';
    status.style.color = 'var(--red)';
    input.value = '';
    return;
  }
  if(file.size > 8 * 1024 * 1024) {
    status.textContent = 'Image is too large (max 8 MB). Please choose a smaller photo.';
    status.style.color = 'var(--red)';
    input.value = '';
    return;
  }
  const geminiKey = getProviderApiKey('gemini');
  if(!geminiKey) {
    status.textContent = 'Photo reading uses Gemini. Add a Gemini API key in Settings (your current provider can stay selected).';
    status.style.color = 'var(--orange)';
    input.value = '';
    return;
  }
  const geminiModel = aiConfig.provider === 'gemini' && aiConfig.model ? aiConfig.model : 'gemini-2.5-flash';
  status.textContent = 'Reading label...';
  status.style.color = 'var(--muted)';
  try {
    const dataUrl = await new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(String(reader.result));
      reader.onerror = () => reject(new Error('Could not read the photo.'));
      reader.readAsDataURL(file);
    });
    const comma = dataUrl.indexOf(',');
    const mimeType = dataUrl.slice(5, comma).split(';')[0];
    const base64 = dataUrl.slice(comma + 1);
    const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(geminiModel)}:generateContent?key=${encodeURIComponent(geminiKey)}`;
    const fetchOpts = {
      method:'POST',
      headers:{'Content-Type':'application/json'},
      body:JSON.stringify({
        contents:[{role:'user',parts:[
          {text:'Read this nutrition label. Return only JSON with productName, calories, servingSizeGrams, protein, carbs, fat. Use numbers for all nutrition fields and do not guess if the label is unreadable.'},
          {inlineData:{mimeType,data:base64}}
        ]}],
        generationConfig:{temperature:0, maxOutputTokens:512}
      })
    };
    let response;
    if(typeof fetchAIWithTimeout === 'function') {
      response = await fetchAIWithTimeout(url, fetchOpts, { provider: 'gemini' });
    } else {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 30000);
      try {
        response = await fetch(url, { ...fetchOpts, signal: controller.signal });
      } finally {
        clearTimeout(timer);
      }
    }
    if(!response.ok) throw new Error(`${response.status}: ${(await response.text()).slice(0,120)}`);
    const result = await response.json();
    const text = result.candidates?.[0]?.content?.parts?.map(part => part.text || '').join('') || '';
    const match = text.match(/```(?:json)?\s*([\s\S]*?)\s*```/) || text.match(/(\{[\s\S]*\})/);
    if(!match) throw new Error('No readable nutrition data found.');
    const parsed = JSON.parse(match[1].trim());
    const fields = { 'label-name':parsed.productName, 'label-cals':parsed.calories, 'label-serving':parsed.servingSizeGrams, 'label-protein':parsed.protein, 'label-carbs':parsed.carbs, 'label-fat':parsed.fat };
    Object.entries(fields).forEach(([id, value]) => { if(value !== undefined && value !== null) document.getElementById(id).value = value; });
    status.textContent = 'Label read. Check the fields before logging.';
    status.style.color = 'var(--green)';
  } catch(err) {
    status.textContent = `Photo reading failed: ${err.message.slice(0,100)}`;
    status.style.color = 'var(--red)';
  } finally {
    input.value = '';
  }
}


// ══ HIGH-VOLUME SATIETY ENGINE ═══════════════════════════════
const HV_FILTERS = {
  region: { label:'📍 Region & Pantry', options:[['all','All'],['bd','🇧🇩 Bangladesh / Deshi'],['sa','🌏 South Asian'],['med','🥗 Mediterranean'],['west','🍳 Western / Global']] },
  budget: { label:'💰 Budget Tier', options:[['all','All'],['budget','💸 Budget / Student-Friendly'],['moderate','⚖️ Moderate'],['premium','💎 Flexible / Premium']] },
  diet:   { label:'🍗 Dietary Preference', options:[['halal','Halal All'],['veg','High-Protein Vegetarian'],['pesc','Eggetarian + Fish (Pescetarian)'],['dairyfree','Dairy-Free']] },
  prep:   { label:'⏱️ Prep Time', options:[['all','Any'],['quick','⚡ Under 10 Mins'],['medium','🍳 15–25 Mins'],['prep','🥘 Meal Prep']] },
};
const HV_BUDGET_RANK = { budget:1, moderate:2, premium:3 };
const HV_BUDGET_HINTS = {
  budget: 'eggs, lentils/dal, seasonal gourds (lau, papaya), soya chunks, muri, oats, tilapia/pangash, tok doi',
  moderate: 'chicken breast, rui/katla, paneer or cottage cheese, chia/flax, peanut butter',
  premium: 'lean beef, salmon/tuna, whey isolate, Greek yogurt, berries',
};
const HV_SLOTS = [['breakfast','🌅 Breakfast'],['lunch','☀️ Lunch'],['dinner','🌙 Dinner'],['snack','🍬 Snacks']];

function regionFromCuisinePref(pref) {
  const p = String(pref || 'both').toLowerCase();
  if(p === 'bangladeshi' || p === 'bd') return 'bd';
  if(p.startsWith('int')) return 'west';
  return 'all';
}

function getNutritionPrefs() {
  const saved = safeLoad('fitdash_nutrition_prefs', null);
  const prefs = { region: regionFromCuisinePref(userGoals.cuisinePref), budget:'all', diet:'halal', prep:'all', ...(saved && typeof saved === 'object' ? saved : {}) };
  Object.keys(HV_FILTERS).forEach(k => {
    if(!HV_FILTERS[k].options.some(([v]) => v === prefs[k])) prefs[k] = HV_FILTERS[k].options[0][0];
  });
  return prefs;
}

function setNutritionPref(group, value) {
  if(!HV_FILTERS[group] || !HV_FILTERS[group].options.some(([v]) => v === value)) return;
  const prefs = { ...getNutritionPrefs(), [group]: value };
  save('fitdash_nutrition_prefs', prefs);
  if(group === 'region') {
    // Keep the quick food picker and AI prompts in step with the chosen pantry.
    userGoals.cuisinePref = value === 'bd' ? 'bangladeshi' : (value === 'med' || value === 'west') ? 'international' : 'both';
    save('fitdash_goals', userGoals);
    if(typeof renderCalorieTracker === 'function') renderCalorieTracker();
  }
  renderHVFilters();
  renderHVRecipes();
}

function recipeMatchesDiet(recipe, diet) {
  const has = recipe.contains || [];
  if(diet === 'veg') return !has.some(x => x === 'meat' || x === 'fish' || x === 'egg');
  if(diet === 'pesc') return !has.includes('meat');
  if(diet === 'dairyfree') return !has.includes('dairy');
  return true;
}

function filterHVRecipes(prefs) {
  return HV_RECIPES.filter(r =>
    (prefs.region === 'all' || r.region.includes(prefs.region)) &&
    (prefs.budget === 'all' || HV_BUDGET_RANK[r.budget] <= HV_BUDGET_RANK[prefs.budget]) &&
    recipeMatchesDiet(r, prefs.diet) &&
    (prefs.prep === 'all' || r.prep === prefs.prep));
}

function hvCostLabel(costBdt, costUsd, region) {
  const useBdt = region === 'bd' || region === 'sa' || region === 'all';
  const hasBdt = costBdt !== null && costBdt !== undefined && costBdt !== '' && typeof costBdt !== 'boolean' && Number.isFinite(Number(costBdt));
  const hasUsd = costUsd !== null && costUsd !== undefined && costUsd !== '' && typeof costUsd !== 'boolean' && Number.isFinite(Number(costUsd));
  if(useBdt && hasBdt) return `≈ ৳${Math.round(Number(costBdt))}`;
  if(hasUsd) {
    const usd = Number(costUsd);
    return `≈ $${usd.toFixed(usd < 10 ? 1 : 0)}`;
  }
  return '';
}

const HV_SUMMARY_LABELS = {
  region: { bd: 'Bangladesh', sa: 'South Asian', med: 'Mediterranean', west: 'Western' },
  budget: { budget: 'Budget', moderate: 'Moderate', premium: 'Flexible' },
  diet:   { veg: 'Vegetarian', pesc: 'Eggetarian + Fish', dairyfree: 'Dairy-Free' },
  prep:   { quick: 'Under 10m', medium: '15–25m', prep: 'Meal Prep' },
};

function updateHVFiltersSummary(prefs) {
  const summaryEl = document.getElementById('hv-filters-summary');
  if (!summaryEl) return;
  const p = prefs || getNutritionPrefs();
  const active = [];
  if (p.region && p.region !== 'all') active.push(HV_SUMMARY_LABELS.region[p.region] || p.region);
  if (p.diet && p.diet !== 'halal') active.push(HV_SUMMARY_LABELS.diet[p.diet] || p.diet);
  if (p.budget && p.budget !== 'all') active.push(HV_SUMMARY_LABELS.budget[p.budget] || p.budget);
  if (p.prep && p.prep !== 'all') active.push(HV_SUMMARY_LABELS.prep[p.prep] || p.prep);
  summaryEl.textContent = active.length
    ? `🎛️ Filters · ${active.join(' · ')}`
    : '🎛️ Filter Recipes (All)';
}

function renderHVFilters() {
  const prefs = getNutritionPrefs();
  updateHVFiltersSummary(prefs);
  const el = document.getElementById('hv-filters');
  if(!el) return;
  el.innerHTML = Object.entries(HV_FILTERS).map(([group, f]) => `
    <div class="hv-filter-group">
      <div class="hv-filter-label">${f.label}</div>
      <div class="hv-chip-row" role="radiogroup" aria-label="${escapeHtml(f.label)}">
        ${f.options.map(([v, label]) => `<button class="chip-btn${prefs[group] === v ? ' active' : ''}" role="radio" aria-checked="${prefs[group] === v}" onclick="setNutritionPref('${group}','${v}')">${escapeHtml(label)}</button>`).join('')}
      </div>
    </div>`).join('') +
    (prefs.budget !== 'all' ? `<div class="hv-filter-hint">🛒 ${escapeHtml(prefs.budget === 'budget' ? HV_BUDGET_HINTS.budget : prefs.budget === 'moderate' ? HV_BUDGET_HINTS.budget + ' + ' + HV_BUDGET_HINTS.moderate : 'Everything, incl. ' + HV_BUDGET_HINTS.premium)}</div>` : '') +
    (prefs.diet === 'halal' ? '<div class="hv-filter-hint">✅ Every Reprix recipe is pork- and alcohol-free.</div>' : '');
}

let _hvActiveSlotFilter = 'all';

function _normalizeHVSlotFilter(slot) {
  const key = String(slot || '').trim().toLowerCase();
  if (key === 'snack' || key === 'snacks') return 'snacks';
  if (key === 'breakfast' || key === 'lunch' || key === 'dinner') return key;
  return 'all';
}

function setHVSlotFilter(slot) {
  _hvActiveSlotFilter = _normalizeHVSlotFilter(slot);
  renderHVRecipes();
  return _hvActiveSlotFilter;
}

function hvRecipeCardHtml(r, region) {
  const cost = hvCostLabel(r.costBdt, r.costUsd, region);
  const prepLabel = (HV_FILTERS.prep.options.find(([v]) => v === r.prep) || [,''])[1];
  return `
    <div class="meal-card hv-card" id="hv-${r.id}">
      <div class="meal-card-header" onclick="toggleMeal('hv-${r.id}')">
        <div class="meal-icon">${r.emoji}</div>
        <div class="meal-name">
          ${escapeHtml(r.name)}
          <div class="hv-card-meta">
            <span class="cal-macro-pill p hv-pro-badge">P ${escapeHtml(String(r.protein))}g</span>
            <span class="hv-card-sub">${escapeHtml(prepLabel)}${cost ? ' · ' + escapeHtml(cost) : ''}</span>
          </div>
        </div>
        <div class="meal-cals">${escapeHtml(String(r.kcal))} cal</div>
        <div class="meal-chevron">▼</div>
      </div>
      <div class="meal-card-body">
        <div class="hv-macros"><span class="cal-macro-pill p">P ${r.protein}g</span><span class="cal-macro-pill c">C ${r.carbs}g</span><span class="cal-macro-pill f">F ${r.fat}g</span></div>
        <div class="hv-section-title">Ingredients</div>
        <ul class="hv-ingredients">${r.ingredients.map(([item, g]) => `<li><span>${escapeHtml(item)}</span><strong>${g} g</strong></li>`).join('')}</ul>
        <div class="hv-section-title">Steps</div>
        <ol class="hv-steps">${r.steps.map(s => `<li>${escapeHtml(s)}</li>`).join('')}</ol>
        <div class="hv-swap">🔁 <strong>Volume Swap:</strong> ${escapeHtml(r.swap)}</div>
        <div class="hv-log-row">
          <select class="settings-select hv-portion" id="hv-portion-${r.id}" aria-label="Portion size">
            <option value="0.75">¾ portion</option><option value="1" selected>1 portion</option><option value="1.25">1¼ portions</option><option value="1.5">1½ portions</option><option value="2">2 portions</option>
          </select>
          <button class="btn-red" onclick="logHVRecipe('${r.id}', this)">➕ Log to Today's Calories</button>
        </div>
      </div>
    </div>`;
}

function renderHVRecipes() {
  const el = document.getElementById('hv-recipes');
  if(!el) return;
  const prefs = getNutritionPrefs();
  const list = filterHVRecipes(prefs);
  const activeFilter = _normalizeHVSlotFilter(_hvActiveSlotFilter);
  const slotTabDefs = [
    { key: 'all', label: '🍽️ All', count: list.length },
    ...HV_SLOTS.map(([slot, title]) => ({
      key: slot === 'snack' ? 'snacks' : slot,
      label: title,
      count: list.filter(r => r.slot === slot).length,
    })),
  ];

  const tabsHtml = `
    <div id="hv-slot-tabs" class="hv-slot-tabs" role="group" aria-label="Filter recipes by meal slot">
      ${slotTabDefs.map(tab => {
        const isActive = activeFilter === tab.key;
        return `<button type="button" class="hv-slot-tab${isActive ? ' active' : ''}" data-hv-slot="${escapeHtml(tab.key)}" aria-pressed="${isActive ? 'true' : 'false'}" onclick="setHVSlotFilter(this.dataset.hvSlot)"><span>${escapeHtml(tab.label)}</span><span class="hv-slot-count">${escapeHtml(String(tab.count))}</span></button>`;
      }).join('')}
    </div>`;

  const visibleSlots = activeFilter === 'all'
    ? HV_SLOTS
    : HV_SLOTS.filter(([slot]) => (slot === 'snack' ? 'snacks' : slot) === activeFilter);

  const sectionsHtml = visibleSlots.map(([slot, title]) => {
    const items = list.filter(r => r.slot === slot);
    const range = items.length ? `${items.length} recipe${items.length > 1 ? 's' : ''} · ${Math.min(...items.map(r => r.kcal))}–${Math.max(...items.map(r => r.kcal))} cal` : 'No match';
    const canonicalSlot = slot === 'snack' ? 'snacks' : slot;
    return `<div class="meal-section" data-hv-section="${escapeHtml(canonicalSlot)}">
      <div class="meal-header"><div class="meal-title">${title}</div><div class="meal-kcal">${range}</div></div>
      ${items.length ? `<div class="hv-recipe-grid">${items.map(r => hvRecipeCardHtml(r, prefs.region)).join('')}</div>` : '<div class="hv-empty">No recipe matches these filters. Loosen one filter or tap “🤖 Generate Custom High-Volume Meal with AI”.</div>'}
    </div>`;
  }).join('');

  el.innerHTML = tabsHtml + sectionsHtml;
  if(typeof renderPlanPreview === 'function') renderPlanPreview();
}

function logHVRecipe(id, btn) {
  const r = HV_RECIPES.find(x => x.id === id);
  if(!r) return;
  const factor = Number(document.getElementById(`hv-portion-${id}`)?.value) || 1;
  const grams = r.ingredients.reduce((s, [, g]) => s + g, 0) * factor;
  const country = r.region.includes('bd') ? 'BD' : 'INT';
  addFoodEntry(factor === 1 ? r.name : `${r.name} (×${factor})`, grams, r.kcal * factor, r.protein * factor, r.carbs * factor, r.fat * factor, 'recipe', country);
  if(btn) { btn.textContent = `✓ Logged ${Math.round(r.kcal * factor)} cal`; setTimeout(() => { btn.textContent = "➕ Log to Today's Calories"; }, 2500); }
}

function hvRemainingToday() {
  const entries = calorieLog[getLocalDateStr()] || [];
  const eaten = entries.reduce((s, e) => s + (e.calories || 0), 0);
  const protein = entries.reduce((s, e) => s + (e.protein || 0), 0);
  const latestWeight = weights.length ? weights.reduce((l, e) => (!l || e.date > l.date) ? e : l, null) : null;
  const proteinTarget = userGoals.proteinTarget || (latestWeight ? Math.round(latestWeight.val * 1.6) : 120);
  return { kcal: Math.max(0, getTodayCalorieTarget() - eaten), protein: Math.max(0, proteinTarget - protein) };
}

function normalizeAIRecipe(raw) {
  if(!raw || typeof raw !== 'object') return null;
  const r = raw.recipe && typeof raw.recipe === 'object' ? raw.recipe : raw;
  const num = v => { const m = String(v ?? '').match(/\d+(?:\.\d+)?/); return m ? Number(m[0]) : 0; };
  const ingredients = (Array.isArray(r.ingredients) ? r.ingredients : []).map(i => {
    if(typeof i === 'string') return [i, 0];
    return [String(i.item || i.name || 'Ingredient'), num(i.grams ?? i.g ?? i.weight)];
  }).filter(([item]) => item);
  const steps = (Array.isArray(r.steps) ? r.steps : []).map(String).filter(Boolean);
  if(!r.name || !ingredients.length) return null;
  return {
    name: String(r.name).slice(0, 80), emoji: r.emoji ? String(r.emoji).slice(0, 4) : '🤖',
    kcal: Math.round(num(r.kcal ?? r.calories)), protein: Math.round(num(r.protein)), carbs: Math.round(num(r.carbs)), fat: Math.round(num(r.fat)),
    cost: String(r.costEstimate || r.cost || '').slice(0, 40), ingredients, steps, swap: String(r.volumeSwap || r.swap || '').slice(0, 240),
  };
}

let hvLastAIRecipe = null;

function renderHVAIRecipe(recipe) {
  const el = document.getElementById('hv-ai-result');
  if(!el) return;
  hvLastAIRecipe = recipe;
  el.innerHTML = `<div class="hv-ai-card">
    <div class="hv-ai-head"><span style="font-size:22px">${escapeHtml(recipe.emoji)}</span><div style="flex:1;min-width:0"><strong>${escapeHtml(recipe.name)}</strong>
      <div class="hv-card-sub">${recipe.kcal} cal · P ${recipe.protein}g · C ${recipe.carbs}g · F ${recipe.fat}g${recipe.cost ? ' · ' + escapeHtml(recipe.cost) : ''}</div></div><span class="tag tag-blue">AI</span></div>
    <div class="hv-section-title">Ingredients</div>
    <ul class="hv-ingredients">${recipe.ingredients.map(([item, g]) => `<li><span>${escapeHtml(item)}</span><strong>${g ? g + ' g' : ''}</strong></li>`).join('')}</ul>
    ${recipe.steps.length ? `<div class="hv-section-title">Steps</div><ol class="hv-steps">${recipe.steps.map(s => `<li>${escapeHtml(s)}</li>`).join('')}</ol>` : ''}
    ${recipe.swap ? `<div class="hv-swap">🔁 <strong>Volume Swap:</strong> ${escapeHtml(recipe.swap)}</div>` : ''}
    <div class="hv-log-row">
      <button class="btn-red" onclick="logAIRecipe(hvLastAIRecipe, this)">➕ Log to Today's Calories</button>
      <button class="btn-ghost" onclick="saveAIRecipeAsDish(hvLastAIRecipe, this)">💾 Save dish</button>
    </div>
  </div>`;
}

function logAIRecipe(recipe, btn) {
  if(!recipe) return;
  const grams = recipe.ingredients.reduce((s, [, g]) => s + (Number(g) || 0), 0);
  addFoodEntry(recipe.name, grams, recipe.kcal, recipe.protein, recipe.carbs, recipe.fat, 'ai', regionFromCuisinePref(userGoals.cuisinePref) === 'bd' ? 'BD' : 'INT');
  if(btn) { btn.textContent = '✓ Logged!'; btn.disabled = true; }
}

function saveAIRecipeAsDish(recipe, btn) {
  if(!recipe) return;
  customDishes.unshift({ name: recipe.name, servings: 1, ingredients: recipe.ingredients.map(([item, g]) => g ? `${g}g ${item}` : item), steps: recipe.steps, calories: recipe.kcal, protein: recipe.protein, carbs: recipe.carbs, fat: recipe.fat });
  customDishes = customDishes.slice(0, 20);
  save('fitdash_custom_dishes', customDishes);
  renderSavedCustomDishes();
  if(btn) { btn.textContent = '✓ Saved to Custom Dishes'; btn.disabled = true; }
}

function setHVStatus(text, color) {
  const el = document.getElementById('hv-ai-status');
  if(el) { el.textContent = text; el.style.color = color || 'var(--muted)'; }
}

async function generateHVMealAI() {
  if(!isNutritionAIReady()) {
    const statusEl = document.getElementById('hv-ai-status');
    const msg = 'AI meal generation needs an AI key. All built-in recipes & offline food tracking work without one — add a free AI key in Settings to unlock it.';
    if(!renderNutritionMissingKeyNotice(statusEl, 'AI meal generation', msg)) {
      setHVStatus(msg, 'var(--orange)');
    }
    return;
  }
  if(aiOfflineBlocked()) { setHVStatus(AI_OFFLINE_MESSAGE, 'var(--orange)'); return; }
  const prefs = getNutritionPrefs();
  const label = (group) => (HV_FILTERS[group].options.find(([v]) => v === prefs[group]) || [,''])[1].replace(/^[^A-Za-z]+/, '');
  const left = hvRemainingToday();
  const share = aiConfig.shareHealthData !== false;
  const target = share ? `Remaining today: about ${left.kcal} kcal and ${left.protein} g protein. Fit one meal into that (roughly 30–45% of the remaining calories, at least 30 g protein if possible).` : 'Aim for a 450–550 kcal meal with at least 30 g protein.';
  const btn = document.getElementById('hv-ai-btn');
  if(btn) btn.disabled = true;
  setHVStatus('🤖 Building a high-volume meal for your pantry...');
  try {
    const response = await callAI([
      { role:'system', content:'You are Reprix\'s nutrition coach. Follow the Reprix High-Volume Satiety Principle: lean protein plus a large volume of low-calorie vegetables, measured starch, minimal oil. Use locally available, affordable ingredients for the chosen region and budget. All food must be halal. Reply with one short sentence, then exactly |||FITDASH_PLAN|||{JSON}|||END_PLAN||| where JSON = {"kind":"recipe","name":string,"emoji":string,"kcal":number,"protein":number,"carbs":number,"fat":number,"costEstimate":string (local currency),"ingredients":[{"item":string,"grams":number}],"steps":[string],"volumeSwap":string}.' },
      { role:'user', content:`Region & pantry: ${label('region')}. Budget: ${label('budget')}${prefs.budget !== 'all' ? ` (${HV_BUDGET_HINTS[prefs.budget]})` : ''}. Diet: ${label('diet')}. Prep time: ${label('prep')}. ${target} Give ingredient weights in grams, a cost estimate, 3–5 numbered steps and one practical volume swap.` },
    ]);
    const recipe = normalizeAIRecipe(extractFitdashPlanJSON(response));
    if(!recipe) throw new Error('The AI reply did not include a recipe. Try again.');
    renderHVAIRecipe(recipe);
    setHVStatus('✅ Recipe ready. Review it, then log it in one tap.', 'var(--green)');
  } catch(err) {
    setHVStatus(typeof friendlyAIError === 'function' ? friendlyAIError(err) : `Meal generation failed: ${err.message}`, 'var(--red)');
  } finally {
    if(btn) btn.disabled = false;
  }
}

// ══ MICRONUTRIENT HELPERS, FOOD SEARCH & THEMEALDB EXPLORER ═════════

const _NUI_FALLBACK_MICRO_KEYS = [
  'fiber_g', 'sodium_mg', 'potassium_mg', 'calcium_mg', 'iron_mg',
  'magnesium_mg', 'zinc_mg', 'phosphorus_mg', 'folate_mcg', 'vitamin_a_mcg',
  'vitamin_c_mg', 'vitamin_d_mcg', 'vitamin_e_mg', 'vitamin_k_mcg', 'vitamin_b12_mcg',
];

function _nuiMicroKeys() {
  return (typeof NUTRITION_MICRO_KEYS !== 'undefined' && Array.isArray(NUTRITION_MICRO_KEYS))
    ? NUTRITION_MICRO_KEYS
    : _NUI_FALLBACK_MICRO_KEYS;
}

function _nuiEmptyMicros() {
  if (typeof createEmptyMicros === 'function') return createEmptyMicros();
  const out = {};
  for (const k of _nuiMicroKeys()) out[k] = 0;
  return out;
}

function _nuiSafeHttpsUrl(raw) {
  if (typeof raw !== 'string') return '';
  const trimmed = raw.trim();
  if (!trimmed || trimmed.length > 500 || !/^https:\/\//i.test(trimmed)) return '';
  if (typeof URL === 'function') {
    try {
      const parsed = new URL(trimmed);
      return parsed.protocol === 'https:' ? parsed.href : '';
    } catch (_) {
      return '';
    }
  }
  return /^https:\/\/[a-z0-9.-]+(?::\d+)?(?:\/[^\s"'<>]*)?$/i.test(trimmed) ? trimmed : '';
}

function _scaleMicros(micros, factor) {
  const keys = _nuiMicroKeys();
  const mult = (Number.isFinite(Number(factor)) && Number(factor) >= 0) ? Number(factor) : 0;
  const rawScaled = _nuiEmptyMicros();
  if (micros && typeof micros === 'object' && !Array.isArray(micros)) {
    for (const k of keys) {
      const v = micros[k];
      if (v === null || v === undefined || v === '' || typeof v === 'boolean') continue;
      const n = Number(v);
      if (Number.isFinite(n) && n >= 0) {
        rawScaled[k] = Math.round(((n * mult) + Number.EPSILON) * 100) / 100;
      }
    }
  }
  if (typeof sanitizeNutritionTotals === 'function') {
    return sanitizeNutritionTotals({ micros: rawScaled }).micros;
  }
  return rawScaled;
}

function _sumLoggedEntryMicros(entries) {
  if (!Array.isArray(entries) || !entries.length) {
    return { micros: null, count: 0 };
  }
  const keys = _nuiMicroKeys();
  const acc = _nuiEmptyMicros();
  let count = 0;
  for (const entry of entries) {
    const m = entry && entry.micros;
    if (!m || typeof m !== 'object' || Array.isArray(m)) continue;
    let hasValidKey = false;
    for (const k of keys) {
      const raw = m[k];
      if (raw === null || raw === undefined || raw === '' || typeof raw === 'boolean') continue;
      const num = Number(raw);
      if (Number.isFinite(num) && num >= 0) {
        acc[k] += num;
        hasValidKey = true;
      }
    }
    if (hasValidKey) count++;
  }
  if (!count) return { micros: null, count: 0 };
  const cleaned = typeof sanitizeNutritionTotals === 'function'
    ? sanitizeNutritionTotals({ micros: acc }).micros
    : _scaleMicros(acc, 1);
  return { micros: cleaned, count };
}

function _nuiRound1(val) {
  const n = Number(val);
  if (!Number.isFinite(n) || n < 0) return 0;
  return Math.round((n + Number.EPSILON) * 10) / 10;
}

function _nuiDbStatusText() {
  if (typeof getNutritionDbStatus !== 'function') return 'Local nutrition database ready';
  const st = getNutritionDbStatus();
  return `${st.offlineFoodCount} offline foods · ${st.cachedFoodCount} cached online · ${st.cachedRecipeCount} cached recipes`;
}

// ── FOOD SEARCH & BARCODE MODAL ──────────────────────────────

const FOOD_SEARCH_ONLINE_DEBOUNCE_MS = 450;
let _foodSearchResults = new Map();
let _foodSearchMode = 'log';
let _foodSearchEscBound = false;
let _foodSearchDebounceTimer = null;
let _foodSearchOnlineReqId = 0;
let _foodSearchLastScheduledQuery = '';
let _foodSearchLastOnlineQuery = '';
let _foodSearchLastOnlineCountry = '';
let _foodSearchLastOnlineItems = null;

function _isFoodSearchModalOpen() {
  const modal = (typeof document !== 'undefined' && typeof document.getElementById === 'function')
    ? document.getElementById('food-search-modal')
    : null;
  if (!modal) return false;
  return Boolean(
    (modal.style && modal.style.display === 'flex') ||
    (modal.classList && typeof modal.classList.contains === 'function' && modal.classList.contains('open'))
  );
}

function _cancelPendingFoodSearchOnline({ advanceSeq = true } = {}) {
  if (_foodSearchDebounceTimer !== null) {
    clearTimeout(_foodSearchDebounceTimer);
    _foodSearchDebounceTimer = null;
  }
  if (advanceSeq) {
    _foodSearchOnlineReqId++;
  }
}

function _scheduleFoodSearchOnlineLookup(query) {
  const q = String(query || '').trim();
  if (q && q.length >= 2 && q === _foodSearchLastScheduledQuery) {
    return false;
  }

  _cancelPendingFoodSearchOnline({ advanceSeq: true });
  _foodSearchLastScheduledQuery = '';
  _foodSearchLastOnlineQuery = '';
  _foodSearchLastOnlineCountry = '';
  _foodSearchLastOnlineItems = null;

  if (!q || q.length < 2) return false;
  const isOnline = typeof navigator === 'undefined' || navigator.onLine !== false;
  if (!isOnline || typeof fetch !== 'function' || typeof searchOpenFoodFacts !== 'function') return false;
  if (!_isFoodSearchModalOpen()) return false;

  _foodSearchLastScheduledQuery = q;
  const reqId = _foodSearchOnlineReqId;
  _foodSearchDebounceTimer = setTimeout(() => {
    _foodSearchDebounceTimer = null;
    _runAutoOpenFoodFactsSearch(q, reqId);
  }, FOOD_SEARCH_ONLINE_DEBOUNCE_MS);
  return true;
}

async function _runAutoOpenFoodFactsSearch(query, reqId) {
  if (reqId !== _foodSearchOnlineReqId || !_isFoodSearchModalOpen()) return null;
  const curQuery = (document.getElementById('ndb-food-query')?.value || '').trim();
  if (curQuery !== query) return null;
  const isOnline = typeof navigator === 'undefined' || navigator.onLine !== false;
  if (!isOnline || typeof fetch !== 'function' || typeof searchOpenFoodFacts !== 'function') return null;

  const statusEl = document.getElementById('ndb-food-status');
  if (statusEl) {
    statusEl.textContent = 'Searching online foods...';
    statusEl.style.color = 'var(--muted2)';
  }

  try {
    const res = await searchOpenFoodFacts(query, { limit: 15 });
    if (reqId !== _foodSearchOnlineReqId || !_isFoodSearchModalOpen()) return null;
    const latestQuery = (document.getElementById('ndb-food-query')?.value || '').trim();
    if (latestQuery !== query) return null;

    _refreshFoodSearchMeta();
    if (res && res.ok) {
      const items = Array.isArray(res.items) ? res.items : [];
      _foodSearchLastOnlineQuery = query;
      _foodSearchLastOnlineCountry = document.getElementById('ndb-food-country')?.value || '';
      _foodSearchLastOnlineItems = items;
      renderFoodSearchResults(items, { appendOnline: true });
      if (statusEl) {
        statusEl.textContent = items.length
          ? `Showing local + ${items.length} Open Food Facts match(es).`
          : '';
        statusEl.style.color = items.length ? 'var(--green)' : 'var(--muted2)';
      }
      return res;
    }
    if (statusEl && statusEl.textContent === 'Searching online foods...') {
      statusEl.textContent = '';
    }
    return res || null;
  } catch (_) {
    if (reqId === _foodSearchOnlineReqId && statusEl && statusEl.textContent === 'Searching online foods...') {
      statusEl.textContent = '';
    }
    return null;
  }
}

function _refreshFoodSearchMeta() {
  const metaEl = document.getElementById('ndb-food-db-meta');
  if (metaEl) metaEl.textContent = _nuiDbStatusText();
}

function openFoodSearchModal(mode = 'log') {
  _foodSearchMode = mode === 'ingredient' ? 'ingredient' : 'log';
  let modal = document.getElementById('food-search-modal');
  if (!modal) {
    modal = document.createElement('div');
    modal.id = 'food-search-modal';
    modal.className = 'swap-modal ndb-modal';
    modal.addEventListener('click', e => { if (e.target === modal) closeFoodSearchModal(); });
    document.body.appendChild(modal);
  }

  if (!modal.dataset || modal.dataset.ndbFoodInit !== '1') {
    modal.innerHTML = `
      <div class="swap-dialog ndb-dialog" role="dialog" aria-modal="true" aria-labelledby="ndb-food-title">
        <button type="button" class="swap-close" onclick="closeFoodSearchModal()" aria-label="Close">×</button>
        <div class="ndb-head">
          <div style="display:flex;align-items:center;justify-content:space-between;gap:8px;flex-wrap:wrap;padding-right:36px">
            <div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap;min-width:0">
              <h3 id="ndb-food-title" style="margin:0">🔎 Food Search &amp; Barcode</h3>
              <span id="ndb-food-slot-pill" class="ndb-slot-pill" hidden></span>
            </div>
            <button type="button" class="module-ai-btn" onclick="openAIWithContext()" aria-label="Ask AI Coach about foods">✨ Ask AI</button>
          </div>
          <div id="ndb-food-db-meta" class="exlib-count-meta"></div>
        </div>
        <div class="ndb-filters">
          <input type="search" class="settings-input" id="ndb-food-query" placeholder="Search BD &amp; global foods..." oninput="renderFoodSearchResults()" aria-label="Search food database">
          <select class="settings-select" id="ndb-food-country" onchange="renderFoodSearchResults()" aria-label="Filter by region">
            <option value="">All Regions</option>
            <option value="BD">Bangladesh (BD)</option>
            <option value="INT">Global (INT)</option>
          </select>
          <input type="number" class="settings-input" id="ndb-food-grams" min="1" step="1" value="100" placeholder="Grams" oninput="renderFoodSearchResults()" aria-label="Portion size in grams">
          <button type="button" class="btn-primary" id="ndb-off-search-btn" onclick="runOpenFoodFactsSearch()">☁️ Search Online</button>
        </div>
        <div class="ndb-barcode-row">
          <input type="text" class="settings-input" id="ndb-barcode-input" inputmode="numeric" placeholder="Barcode number (EAN / UPC)..." aria-label="Product barcode">
          <button type="button" class="btn-ghost" id="ndb-barcode-btn" onclick="runBarcodeLookup()">📦 Lookup Barcode</button>
        </div>
        <div id="ndb-food-status" class="ndb-status" aria-live="polite"></div>
        <div id="ndb-food-results" class="ndb-list"></div>
      </div>`;
    if (modal.dataset) modal.dataset.ndbFoodInit = '1';
  }

  if (!_foodSearchEscBound) {
    _foodSearchEscBound = true;
    document.addEventListener('keydown', e => {
      if (e.key !== 'Escape') return;
      const foodModal = document.getElementById('food-search-modal');
      if (foodModal && foodModal.style.display === 'flex') {
        e.stopImmediatePropagation();
        closeFoodSearchModal();
      }
    }, true);
  }

  modal.style.display = 'flex';
  if (modal.classList && typeof modal.classList.add === 'function') modal.classList.add('open');
  _cancelPendingFoodSearchOnline({ advanceSeq: true });
  _foodSearchLastScheduledQuery = '';
  _foodSearchLastOnlineQuery = '';
  _foodSearchLastOnlineCountry = '';
  _foodSearchLastOnlineItems = null;
  _refreshFoodSearchMeta();
  _syncFoodSearchSlotPill();
  const statusEl = document.getElementById('ndb-food-status');
  if (statusEl) {
    statusEl.textContent = _foodSearchMode === 'ingredient'
      ? 'Tap + Builder to add foods with full 15-micronutrient data.'
      : '';
    statusEl.style.color = 'var(--muted2)';
  }
  renderFoodSearchResults();

  if (typeof hydrateNutritionDbFromIDB === 'function' && typeof getNutritionDbStatus === 'function' && !getNutritionDbStatus().hydrated) {
    hydrateNutritionDbFromIDB().then(() => {
      if (_isFoodSearchModalOpen()) {
        _refreshFoodSearchMeta();
        renderFoodSearchResults(null, { skipAutoSearch: true });
      }
    }).catch(() => {});
  }

  const queryEl = document.getElementById('ndb-food-query');
  if (queryEl && typeof queryEl.focus === 'function') {
    try { queryEl.focus({ preventScroll: true }); } catch (_) {}
  }
  if (typeof notifyAppContextChange === 'function') notifyAppContextChange();
}

function closeFoodSearchModal() {
  _cancelPendingFoodSearchOnline({ advanceSeq: true });
  _foodSearchLastScheduledQuery = '';
  _foodSearchLastOnlineQuery = '';
  _foodSearchLastOnlineCountry = '';
  _foodSearchLastOnlineItems = null;
  const modal = document.getElementById('food-search-modal');
  if (modal) {
    modal.style.display = 'none';
    if (modal.classList && typeof modal.classList.remove === 'function') modal.classList.remove('open');
  }
  if (typeof notifyAppContextChange === 'function') notifyAppContextChange();
}

function _getFoodSearchGrams() {
  const raw = Number(document.getElementById('ndb-food-grams')?.value);
  return (Number.isFinite(raw) && raw > 0) ? raw : 100;
}

function _foodSearchDedupKey(item) {
  const name = String((item && item.name) || '').trim().toLowerCase().replace(/\s+/g, ' ');
  const brand = String((item && item.brand) || '').trim().toLowerCase().replace(/\s+/g, ' ');
  return name ? `${name}|${brand}` : '';
}

function renderFoodSearchResults(onlineItems = null, options = {}) {
  const listEl = document.getElementById('ndb-food-results');
  if (!listEl) return;

  const query = (document.getElementById('ndb-food-query')?.value || '').trim();
  const country = document.getElementById('ndb-food-country')?.value || '';
  const grams = _getFoodSearchGrams();
  const factor = grams / 100;
  const appendOnline = Boolean(options && options.appendOnline);
  const skipAutoSearch = Boolean(options && options.skipAutoSearch);

  const offlineMatches = typeof searchOfflineFoods === 'function'
    ? searchOfflineFoods({ query, country, limit: 30 })
    : [];

  let activeOnlineItems = Array.isArray(onlineItems) ? onlineItems : null;
  let useAppend = appendOnline;
  if (
    !activeOnlineItems &&
    query &&
    query === _foodSearchLastOnlineQuery &&
    country === _foodSearchLastOnlineCountry &&
    Array.isArray(_foodSearchLastOnlineItems) &&
    _foodSearchLastOnlineItems.length
  ) {
    activeOnlineItems = _foodSearchLastOnlineItems;
    useAppend = true;
  }

  const merged = [];
  const seenIds = new Set();
  const seenKeys = new Set();
  const pushUnique = item => {
    if (!item || !item.id) return;
    const idKey = String(item.id);
    if (seenIds.has(idKey)) return;
    const dedupKey = _foodSearchDedupKey(item);
    if (dedupKey && seenKeys.has(dedupKey)) return;
    seenIds.add(idKey);
    if (dedupKey) seenKeys.add(dedupKey);
    merged.push(item);
  };

  if (useAppend) {
    for (const item of offlineMatches) pushUnique(item);
    if (Array.isArray(activeOnlineItems)) {
      for (const item of activeOnlineItems) pushUnique(item);
    }
  } else {
    if (Array.isArray(activeOnlineItems)) {
      for (const item of activeOnlineItems) pushUnique(item);
    }
    for (const item of offlineMatches) pushUnique(item);
  }

  _foodSearchResults = new Map();
  for (const item of merged) _foodSearchResults.set(String(item.id), item);

  if (!merged.length) {
    listEl.innerHTML = '<div class="exlib-empty">No matching foods found locally. Try Search Online or Lookup Barcode.</div>';
  } else {
    const logBtnCls = _foodSearchMode === 'log' ? 'btn-primary' : 'btn-ghost';
    const builderBtnCls = _foodSearchMode === 'ingredient' ? 'btn-primary' : 'btn-ghost';

    listEl.innerHTML = merged.map(item => {
      const kcal = Math.round((item.kcal || 0) * factor);
      const p = _nuiRound1((item.protein || 0) * factor);
      const c = _nuiRound1((item.carbs || 0) * factor);
      const f = _nuiRound1((item.fat || 0) * factor);
      const countryCode = item.country === 'BD' ? 'BD' : 'INT';
      const sourceLabel = item.source === 'offline' ? 'Offline' : 'Open Food Facts';
      const brandText = item.brand ? ` · ${escapeHtml(item.brand)}` : '';
      const safeId = escapeHtml(String(item.id));
      return `
        <div class="ndb-food-row">
          <div class="ndb-food-main">
            <div class="ndb-food-title">${escapeHtml(item.name)}<span class="ndb-food-brand">${brandText}</span></div>
            <div class="ndb-food-meta">
              <span class="ndb-pill">${escapeHtml(countryCode)}</span>
              <span class="ndb-pill">${escapeHtml(sourceLabel)}</span>
              <span>${_nuiRound1(grams)}g · <strong>${kcal} kcal</strong> · P ${p}g · C ${c}g · F ${f}g</span>
            </div>
          </div>
          <div class="ndb-actions">
            <button type="button" class="${logBtnCls}" data-food-id="${safeId}" onclick="logFoodFromSearch(this.dataset.foodId)">+ Log</button>
            <button type="button" class="${builderBtnCls}" data-food-id="${safeId}" onclick="addFoodFromSearchToBuilder(this.dataset.foodId)">+ Builder</button>
          </div>
        </div>`;
    }).join('');
  }

  if (onlineItems === null && !skipAutoSearch) {
    _scheduleFoodSearchOnlineLookup(query);
  }
}

async function runOpenFoodFactsSearch() {
  _cancelPendingFoodSearchOnline({ advanceSeq: true });
  const reqId = _foodSearchOnlineReqId;
  const query = (document.getElementById('ndb-food-query')?.value || '').trim();
  const statusEl = document.getElementById('ndb-food-status');
  const btn = document.getElementById('ndb-off-search-btn');

  if (!query) {
    if (statusEl) {
      statusEl.textContent = 'Enter a food name to search Open Food Facts.';
      statusEl.style.color = 'var(--orange)';
    }
    return { ok: false, items: [], fromCache: false, error: 'Empty query' };
  }
  if (typeof searchOpenFoodFacts !== 'function') {
    if (statusEl) {
      statusEl.textContent = 'Online food search is unavailable right now.';
      statusEl.style.color = 'var(--orange)';
    }
    return { ok: false, items: [], fromCache: false, error: 'Provider unavailable' };
  }

  _foodSearchLastScheduledQuery = query;
  if (btn) btn.disabled = true;
  if (statusEl) {
    statusEl.textContent = 'Searching Open Food Facts...';
    statusEl.style.color = 'var(--muted2)';
  }

  try {
    const res = await searchOpenFoodFacts(query, { limit: 15 });
    if (reqId !== _foodSearchOnlineReqId) {
      return res || { ok: false, items: [], fromCache: false, error: 'Superseded' };
    }
    _refreshFoodSearchMeta();
    if (res && res.ok) {
      const items = Array.isArray(res.items) ? res.items : [];
      _foodSearchLastOnlineQuery = query;
      _foodSearchLastOnlineCountry = document.getElementById('ndb-food-country')?.value || '';
      _foodSearchLastOnlineItems = items;
      if (statusEl) {
        statusEl.textContent = items.length
          ? `Found ${items.length} Open Food Facts match(es), cached for offline use.`
          : 'No Open Food Facts matches found — showing local database results.';
        statusEl.style.color = items.length ? 'var(--green)' : 'var(--muted2)';
      }
      renderFoodSearchResults(items);
      return res;
    }
    const errText = (res && res.error) ? res.error : 'Network unavailable';
    if (statusEl) {
      statusEl.textContent = `Offline/network fallback (${errText}) — showing local & cached foods.`;
      statusEl.style.color = 'var(--orange)';
    }
    renderFoodSearchResults(res && Array.isArray(res.items) ? res.items : null, { skipAutoSearch: true });
    return res || { ok: false, items: [], fromCache: true, error: errText };
  } catch (err) {
    const msg = err && err.message ? String(err.message) : 'Search failed';
    if (reqId !== _foodSearchOnlineReqId) {
      return { ok: false, items: [], fromCache: true, error: msg };
    }
    if (statusEl) {
      statusEl.textContent = `Offline/network fallback (${msg}) — showing local & cached foods.`;
      statusEl.style.color = 'var(--orange)';
    }
    renderFoodSearchResults(null, { skipAutoSearch: true });
    return { ok: false, items: [], fromCache: true, error: msg };
  } finally {
    if (btn) btn.disabled = false;
  }
}

async function runBarcodeLookup() {
  _cancelPendingFoodSearchOnline({ advanceSeq: true });
  const barcode = (document.getElementById('ndb-barcode-input')?.value || '').trim();
  const statusEl = document.getElementById('ndb-food-status');
  const btn = document.getElementById('ndb-barcode-btn');

  if (!barcode) {
    if (statusEl) {
      statusEl.textContent = 'Enter a barcode number to look up.';
      statusEl.style.color = 'var(--orange)';
    }
    return { ok: false, item: null, fromCache: false, error: 'Empty barcode' };
  }
  if (typeof lookupOpenFoodFactsBarcode !== 'function') {
    if (statusEl) {
      statusEl.textContent = 'Barcode lookup is unavailable right now.';
      statusEl.style.color = 'var(--orange)';
    }
    return { ok: false, item: null, fromCache: false, error: 'Provider unavailable' };
  }

  if (btn) btn.disabled = true;
  if (statusEl) {
    statusEl.textContent = 'Looking up barcode...';
    statusEl.style.color = 'var(--muted2)';
  }

  try {
    const res = await lookupOpenFoodFactsBarcode(barcode);
    _refreshFoodSearchMeta();
    if (res && res.ok && res.item) {
      if (statusEl) {
        statusEl.textContent = `Found ${res.item.name}${res.fromCache ? ' (cached)' : ''}.`;
        statusEl.style.color = 'var(--green)';
      }
      renderFoodSearchResults([res.item]);
      return res;
    }
    const errText = (res && res.error) ? res.error : 'Product not found';
    if (statusEl) {
      statusEl.textContent = `Barcode lookup: ${errText}.`;
      statusEl.style.color = 'var(--orange)';
    }
    return res || { ok: false, item: null, fromCache: false, error: errText };
  } catch (err) {
    const msg = err && err.message ? String(err.message) : 'Lookup failed';
    if (statusEl) {
      statusEl.textContent = `Barcode lookup error: ${msg}.`;
      statusEl.style.color = 'var(--orange)';
    }
    return { ok: false, item: null, fromCache: false, error: msg };
  } finally {
    if (btn) btn.disabled = false;
  }
}

function _findFoodSearchItem(foodId) {
  const key = String(foodId || '');
  if (!key) return null;
  if (_foodSearchResults.has(key)) return _foodSearchResults.get(key);
  if (typeof OFFLINE_FOODS !== 'undefined' && Array.isArray(OFFLINE_FOODS)) {
    return OFFLINE_FOODS.find(f => String(f.id) === key) || null;
  }
  return null;
}

function logFoodFromSearch(foodId) {
  const item = _findFoodSearchItem(foodId);
  if (!item) return null;
  const grams = _getFoodSearchGrams();
  const factor = grams / 100;
  const kcal = (item.kcal || 0) * factor;
  const protein = (item.protein || 0) * factor;
  const carbs = (item.carbs || 0) * factor;
  const fat = (item.fat || 0) * factor;
  const micros = _scaleMicros(item.micros, factor);
  const sourceTag = item.source === 'offline' ? 'offline-db' : 'off';

  const result = addFoodEntry(
    item.name,
    grams,
    kcal,
    protein,
    carbs,
    fat,
    sourceTag,
    item.country || 'INT',
    { micros, foodId: item.id }
  );

  if (typeof showUndoToast === 'function' && result && result.date) {
    const loggedDate = result.date;
    const loggedRef = result.entry;
    showUndoToast(`Logged ${item.name} (${result.entry.calories} cal)`, () => {
      const dayList = calorieLog[loggedDate];
      if (!Array.isArray(dayList)) return;
      const idx = dayList.lastIndexOf(loggedRef);
      if (idx >= 0) {
        dayList.splice(idx, 1);
        save('fitdash_calorie_log', calorieLog);
        renderCalorieTracker();
      }
    });
  }

  const statusEl = document.getElementById('ndb-food-status');
  if (statusEl) {
    statusEl.textContent = `✓ Logged ${item.name} (${Math.round(grams)}g · ${result.entry.calories} kcal + 15 micros).`;
    statusEl.style.color = 'var(--green)';
  }
  return result;
}

function addFoodFromSearchToBuilder(foodId) {
  const item = _findFoodSearchItem(foodId);
  if (!item) return null;
  const grams = _getFoodSearchGrams();
  const factor = grams / 100;
  const micros = _scaleMicros(item.micros, factor);

  const builderItem = {
    name: item.name,
    grams: _nuiRound1(grams),
    calories: Math.max(0, (item.kcal || 0) * factor),
    protein: Math.max(0, (item.protein || 0) * factor),
    carbs: Math.max(0, (item.carbs || 0) * factor),
    fat: Math.max(0, (item.fat || 0) * factor),
    per: 100,
    country: item.country || 'INT',
    micros,
  };

  ingredientBuilder.items.push(builderItem);
  ingredientBuilder.aiMicros = null;
  _ibDraftVersion++;
  renderIngredientBuilder();

  const statusEl = document.getElementById('ndb-food-status');
  if (statusEl) {
    statusEl.textContent = `✓ Added ${item.name} (${_nuiRound1(grams)}g) to Ingredient Builder.`;
    statusEl.style.color = 'var(--green)';
  }
  return builderItem;
}

// ── THEMEALDB RECIPE EXPLORER & DETAIL MODAL ─────────────────

let _mealDbItems = new Map();
let _mealDbActiveRecipe = null;
let _mealDbDetailSeq = 0;
let _mealDbAiEvalSeq = 0;
let _mealDbMakeoverSeq = 0;
let _mealDbSearchReqId = 0;
let _mealDbRenderedCount = 0;
let _ndbEscBound = false;
let _mealDbDraftState = { swaps: {}, excluded: new Set(), makeover: null, aiOverride: null };

function _resetMealDbDraftState() {
  _mealDbMakeoverSeq++;
  _mealDbDraftState = { swaps: {}, excluded: new Set(), makeover: null, aiOverride: null };
}

function _hasMealDbDraftEdits() {
  if (!_mealDbDraftState) return false;
  const swapCount = _mealDbDraftState.swaps ? Object.keys(_mealDbDraftState.swaps).length : 0;
  const exclCount = _mealDbDraftState.excluded ? _mealDbDraftState.excluded.size : 0;
  return swapCount > 0 || exclCount > 0;
}

function _buildActiveMealDbIngredients(recipe) {
  const base = Array.isArray(recipe && recipe.ingredients) ? recipe.ingredients : [];
  const swaps = (_mealDbDraftState && _mealDbDraftState.swaps) || {};
  const excluded = (_mealDbDraftState && _mealDbDraftState.excluded) || new Set();
  const out = [];
  for (let idx = 0; idx < base.length; idx++) {
    if (excluded.has(idx)) continue;
    const orig = base[idx];
    if (!orig || typeof orig !== 'object') continue;
    const sw = swaps[idx];
    if (sw) {
      const item = {
        ingredientIndex: idx,
        name: sw.name || orig.name,
        measure: sw.measure || '',
        ...(sw.foodId ? { foodId: sw.foodId } : {}),
        ...(Number.isFinite(Number(sw.grams)) && Number(sw.grams) > 0 ? { grams: Number(sw.grams) } : {}),
      };
      out.push(item);
    } else {
      out.push({
        ingredientIndex: idx,
        name: orig.name,
        measure: orig.measure || '',
        ...(Number.isFinite(Number(orig.grams)) && Number(orig.grams) > 0 ? { grams: Number(orig.grams) } : {}),
      });
    }
  }
  return out;
}

function getActiveMealDbEvaluation() {
  const recipe = _mealDbActiveRecipe;
  if (!recipe) return null;
  if (!_hasMealDbDraftEdits()) {
    return recipe.evaluation || null;
  }
  if (_mealDbDraftState && _mealDbDraftState.aiOverride) {
    return _mealDbDraftState.aiOverride;
  }
  if (typeof evaluateIngredientsOffline !== 'function') {
    return recipe.evaluation || null;
  }
  const activeIngs = _buildActiveMealDbIngredients(recipe);
  return evaluateIngredientsOffline(activeIngs, {
    servings: recipe.servings || 1,
    recipeContext: recipe,
  });
}

function _bindMealDbEscapeOnce() {
  if (_ndbEscBound) return;
  _ndbEscBound = true;
  document.addEventListener('keydown', e => {
    if (e.key !== 'Escape') return;
    const detailEl = document.getElementById('ndb-recipe-detail-modal');
    if (detailEl && detailEl.style.display === 'flex') {
      e.stopImmediatePropagation();
      closeMealDbRecipeDetail();
      return;
    }
    const explorerEl = document.getElementById('mealdb-explorer-modal');
    if (explorerEl && explorerEl.style.display === 'flex') {
      e.stopImmediatePropagation();
      closeMealDbExplorerModal();
    }
  }, true);
}

function _refreshMealDbMeta() {
  const metaEl = document.getElementById('ndb-recipe-db-meta');
  if (metaEl) metaEl.textContent = _nuiDbStatusText();
}

function _isMealDbHalalOnly() {
  const cb = document.getElementById('ndb-halal-only');
  return cb ? Boolean(cb.checked) : true;
}

function _getCachedMealDbList() {
  const halalOnly = _isMealDbHalalOnly();
  if (typeof _ndbFilterCachedRecipes === 'function') {
    return _ndbFilterCachedRecipes({ halalOnly, limit: 20 });
  }
  return [];
}

function _isMealDbExplorerModalOpen() {
  const modal = (typeof document !== 'undefined' && typeof document.getElementById === 'function')
    ? document.getElementById('mealdb-explorer-modal')
    : null;
  if (!modal) return false;
  return Boolean(
    (modal.style && modal.style.display === 'flex') ||
    (modal.classList && typeof modal.classList.contains === 'function' && modal.classList.contains('open'))
  );
}

async function _loadInitialMealDbDiscovery() {
  const isOnline = typeof navigator === 'undefined' || navigator.onLine !== false;
  if (!isOnline || typeof fetch !== 'function' || typeof searchMealDbRecipes !== 'function') return null;

  const halalOnly = _isMealDbHalalOnly();
  const reqId = ++_mealDbSearchReqId;
  const statusEl = document.getElementById('ndb-recipe-status');
  if (statusEl) {
    statusEl.textContent = halalOnly
      ? 'Loading starter Halal recipes...'
      : 'Loading starter recipes...';
    statusEl.style.color = 'var(--muted2)';
  }

  try {
    const res = await searchMealDbRecipes({ category: 'Chicken', halalOnly });
    if (reqId !== _mealDbSearchReqId || !_isMealDbExplorerModalOpen()) return null;
    _refreshMealDbMeta();
    const items = (res && Array.isArray(res.items)) ? res.items : [];
    if (res && res.ok && items.length) {
      renderMealDbResults(items);
      if (statusEl) {
        statusEl.textContent = `Showing ${items.length} ${halalOnly ? 'Halal ' : ''}starter recipe(s). Search by name, ingredient, or category for more.`;
        statusEl.style.color = 'var(--muted2)';
      }
      return res;
    }
    const cached = _getCachedMealDbList();
    if (cached.length) {
      renderMealDbResults(cached);
      if (statusEl) {
        statusEl.textContent = `Showing ${cached.length} cached offline recipe(s). Search to discover more.`;
        statusEl.style.color = 'var(--muted2)';
      }
    } else if (statusEl) {
      statusEl.textContent = 'Search TheMealDB by recipe name, ingredient, or category.';
      statusEl.style.color = 'var(--muted2)';
    }
    return res || { ok: false, items: cached, fromCache: true };
  } catch (_) {
    if (reqId !== _mealDbSearchReqId || !_isMealDbExplorerModalOpen()) return null;
    const cached = _getCachedMealDbList();
    if (cached.length) {
      renderMealDbResults(cached);
      if (statusEl) {
        statusEl.textContent = `Showing ${cached.length} cached offline recipe(s). Search to discover more.`;
        statusEl.style.color = 'var(--muted2)';
      }
    } else if (statusEl) {
      statusEl.textContent = 'Search TheMealDB by recipe name, ingredient, or category.';
      statusEl.style.color = 'var(--muted2)';
    }
    return { ok: false, items: cached, fromCache: true };
  }
}

function openMealDbExplorerModal() {
  let modal = document.getElementById('mealdb-explorer-modal');
  if (!modal) {
    modal = document.createElement('div');
    modal.id = 'mealdb-explorer-modal';
    modal.className = 'swap-modal ndb-modal';
    modal.addEventListener('click', e => { if (e.target === modal) closeMealDbExplorerModal(); });
    document.body.appendChild(modal);
  }

  if (!modal.dataset || modal.dataset.ndbExplorerInit !== '1') {
    modal.innerHTML = `
      <div class="swap-dialog ndb-dialog" role="dialog" aria-modal="true" aria-labelledby="ndb-recipe-title">
        <button type="button" class="swap-close" onclick="closeMealDbExplorerModal()" aria-label="Close">×</button>
        <div class="ndb-head">
          <div style="display:flex;align-items:center;justify-content:space-between;gap:8px;flex-wrap:wrap;padding-right:36px">
            <h3 id="ndb-recipe-title" style="margin:0">🌍 Recipe Explorer</h3>
            <button type="button" class="module-ai-btn" onclick="openAIWithContext()" aria-label="Ask AI Coach about recipes">✨ Ask AI</button>
          </div>
          <div id="ndb-recipe-db-meta" class="exlib-count-meta"></div>
        </div>
        <div class="ndb-filters">
          <input type="search" class="settings-input" id="ndb-recipe-query" placeholder="Search recipes (e.g. Chicken, Salmon, Curry)..." aria-label="Search recipes">
          <select class="settings-select" id="ndb-recipe-mode" aria-label="Search mode">
            <option value="name">By Name</option>
            <option value="ingredient">By Ingredient</option>
            <option value="category">By Category</option>
          </select>
          <label class="ndb-check-label">
            <input type="checkbox" id="ndb-halal-only" checked onchange="onMealDbHalalFilterChange()">
            <span>Halal only</span>
          </label>
          <button type="button" class="btn-primary" id="ndb-recipe-search-btn" onclick="runMealDbRecipeSearch()">Search</button>
        </div>
        <div id="ndb-recipe-status" class="ndb-status" aria-live="polite"></div>
        <div id="ndb-recipe-results" class="ndb-recipe-grid"></div>
      </div>`;
    if (modal.dataset) modal.dataset.ndbExplorerInit = '1';
  }

  _bindMealDbEscapeOnce();
  modal.style.display = 'flex';
  if (modal.classList && typeof modal.classList.add === 'function') modal.classList.add('open');
  _refreshMealDbMeta();

  const cached = _getCachedMealDbList();
  const statusEl = document.getElementById('ndb-recipe-status');
  const gridEl = document.getElementById('ndb-recipe-results');
  const hasDisplayedResults = Boolean(
    _mealDbRenderedCount > 0 &&
    gridEl &&
    String(gridEl.innerHTML || '').includes('ndb-recipe-card')
  );

  if (cached.length) {
    if (statusEl) {
      statusEl.textContent = `Showing ${cached.length} cached offline recipe(s). Search to discover more.`;
      statusEl.style.color = 'var(--muted2)';
    }
    renderMealDbResults(cached);
  } else if (!hasDisplayedResults) {
    if (statusEl) {
      statusEl.textContent = 'Search TheMealDB by recipe name, ingredient, or category.';
      statusEl.style.color = 'var(--muted2)';
    }
    renderMealDbResults([]);
    const isOnline = typeof navigator === 'undefined' || navigator.onLine !== false;
    if (isOnline && typeof fetch === 'function' && typeof searchMealDbRecipes === 'function') {
      _loadInitialMealDbDiscovery().catch(() => {});
    }
  }

  if (typeof hydrateNutritionDbFromIDB === 'function' && typeof getNutritionDbStatus === 'function' && !getNutritionDbStatus().hydrated) {
    hydrateNutritionDbFromIDB().then(() => {
      _refreshMealDbMeta();
      if (_mealDbItems.size === 0 && _mealDbRenderedCount === 0) {
        const hydratedCached = _getCachedMealDbList();
        if (hydratedCached.length) renderMealDbResults(hydratedCached);
      }
    }).catch(() => {});
  }

  const queryEl = document.getElementById('ndb-recipe-query');
  if (queryEl && typeof queryEl.focus === 'function') {
    try { queryEl.focus({ preventScroll: true }); } catch (_) {}
  }
  if (typeof notifyAppContextChange === 'function') notifyAppContextChange();
}

function closeMealDbExplorerModal() {
  _mealDbSearchReqId++;
  const modal = document.getElementById('mealdb-explorer-modal');
  if (modal) {
    modal.style.display = 'none';
    if (modal.classList && typeof modal.classList.remove === 'function') modal.classList.remove('open');
  }
  if (typeof notifyAppContextChange === 'function') notifyAppContextChange();
}

function closeMealDbRecipeDetail() {
  _mealDbDetailSeq++;
  _mealDbMakeoverSeq++;
  const modal = document.getElementById('ndb-recipe-detail-modal');
  if (modal) modal.style.display = 'none';
  if (typeof notifyAppContextChange === 'function') notifyAppContextChange();
}

function onMealDbHalalFilterChange() {
  const detailModal = document.getElementById('ndb-recipe-detail-modal');
  if (detailModal && detailModal.style.display === 'flex' && _mealDbActiveRecipe) {
    _applyMealDbDetailHalalGuard(_mealDbActiveRecipe);
  }
}

function _applyMealDbDetailHalalGuard(recipe) {
  const halalBlocked = _isMealDbHalalOnly() && recipe && recipe.halal === false;
  const warnEl = document.getElementById('ndb-detail-halal-warn');
  const logBtn = document.getElementById('ndb-detail-log-btn');
  const saveBtn = document.getElementById('ndb-detail-save-btn');
  if (warnEl) warnEl.style.display = halalBlocked ? 'block' : 'none';
  if (logBtn) logBtn.disabled = halalBlocked;
  if (saveBtn) saveBtn.disabled = halalBlocked;
  return halalBlocked;
}

async function runMealDbRecipeSearch() {
  const reqId = ++_mealDbSearchReqId;
  const query = (document.getElementById('ndb-recipe-query')?.value || '').trim();
  const mode = document.getElementById('ndb-recipe-mode')?.value || 'name';
  const halalOnly = _isMealDbHalalOnly();
  const statusEl = document.getElementById('ndb-recipe-status');
  const btn = document.getElementById('ndb-recipe-search-btn');

  if (typeof searchMealDbRecipes !== 'function') {
    if (statusEl) {
      statusEl.textContent = 'Recipe explorer database is unavailable right now.';
      statusEl.style.color = 'var(--orange)';
    }
    return { ok: false, items: [], fromCache: false, error: 'Provider unavailable' };
  }

  const params = { halalOnly, limit: 20 };
  if (mode === 'ingredient') params.ingredient = query;
  else if (mode === 'category') params.category = query;
  else params.query = query;

  if (btn) btn.disabled = true;
  if (statusEl) {
    statusEl.textContent = 'Searching recipes...';
    statusEl.style.color = 'var(--muted2)';
  }

  try {
    const res = await searchMealDbRecipes(params);
    if (reqId !== _mealDbSearchReqId) {
      return res || { ok: false, items: [], fromCache: false, error: 'Superseded' };
    }
    _refreshMealDbMeta();
    const items = (res && Array.isArray(res.items)) ? res.items : [];
    renderMealDbResults(items);

    if (res && res.ok) {
      if (statusEl) {
        statusEl.textContent = items.length
          ? `Found ${items.length} recipe(s). Tap View & Log for macros & 15 micronutrients.`
          : 'No recipes matched your search.';
        statusEl.style.color = items.length ? 'var(--green)' : 'var(--muted2)';
      }
      return res;
    }

    const errText = (res && res.error) ? res.error : 'Network unavailable';
    if (statusEl) {
      statusEl.textContent = `Offline/network fallback (${errText}) — showing ${items.length} cached recipe(s).`;
      statusEl.style.color = 'var(--orange)';
    }
    return res || { ok: false, items, fromCache: true, error: errText };
  } catch (err) {
    const msg = err && err.message ? String(err.message) : 'Search failed';
    if (reqId !== _mealDbSearchReqId) {
      return { ok: false, items: [], fromCache: true, error: msg };
    }
    const cached = _getCachedMealDbList();
    renderMealDbResults(cached);
    if (statusEl) {
      statusEl.textContent = `Offline/network fallback (${msg}) — showing ${cached.length} cached recipe(s).`;
      statusEl.style.color = 'var(--orange)';
    }
    return { ok: false, items: cached, fromCache: true, error: msg };
  } finally {
    if (btn) btn.disabled = false;
  }
}

function renderMealDbResults(items) {
  const gridEl = document.getElementById('ndb-recipe-results');
  if (!gridEl) return;

  const list = Array.isArray(items) ? items : [];
  _mealDbRenderedCount = list.length;
  for (const item of list) {
    if (item && item.idMeal) {
      const idKey = String(item.idMeal);
      const existing = _mealDbItems.get(idKey);
      if (!existing || existing.stub || !item.stub) {
        _mealDbItems.set(idKey, item);
      }
    }
  }

  if (!list.length) {
    gridEl.innerHTML = '<div class="exlib-empty" style="grid-column:1/-1">No recipes to show yet. Search by name, ingredient, or category.</div>';
    return;
  }

  gridEl.innerHTML = list.map(item => {
    const safeThumb = _nuiSafeHttpsUrl(item.thumb);
    const thumbHtml = safeThumb
      ? `<img class="ndb-thumb" src="${escapeHtml(safeThumb)}" alt="${escapeHtml(item.name)}" loading="lazy">`
      : '';
    const pills = [];
    if (item.category) pills.push(`<span class="ndb-pill">${escapeHtml(item.category)}</span>`);
    if (item.area) pills.push(`<span class="ndb-pill">${escapeHtml(item.area)}</span>`);

    let macroLine = '<div class="ndb-card-sub">Tap View &amp; Log to load full ingredients &amp; nutrition</div>';
    if (!item.stub && item.evaluation && item.evaluation.perServing) {
      const ps = item.evaluation.perServing;
      const cov = Math.round(item.evaluation.coveragePct || 0);
      pills.push(`<span class="ndb-pill">${cov}% offline</span>`);
      macroLine = `<div class="ndb-card-sub"><strong>${Math.round(ps.kcal || 0)} kcal</strong>/srv · P ${_nuiRound1(ps.protein)}g · C ${_nuiRound1(ps.carbs)}g · F ${_nuiRound1(ps.fat)}g</div>`;
    }

    const safeMealId = escapeHtml(String(item.idMeal));
    return `
      <div class="ndb-recipe-card">
        ${thumbHtml}
        <div class="ndb-recipe-body">
          <div class="ndb-recipe-title">${escapeHtml(item.name)}</div>
          ${pills.length ? `<div class="ndb-pill-row">${pills.join('')}</div>` : ''}
          ${macroLine}
          <div class="ndb-actions">
            <button type="button" class="btn-primary" data-meal-id="${safeMealId}" onclick="openMealDbRecipeDetail(this.dataset.mealId)">View &amp; Log</button>
          </div>
        </div>
      </div>`;
  }).join('');
}

function _getMealDbIngredientSwapOptions(recipe, idx, baseSuggestions) {
  const rawOpts = (baseSuggestions && Array.isArray(baseSuggestions[idx])) ? baseSuggestions[idx].slice() : [];
  if (!rawOpts.length) return [];
  const hasHalf = rawOpts.some(o => /half/i.test(String((o && o.name) || '')));
  const ing = Array.isArray(recipe && recipe.ingredients) ? recipe.ingredients[idx] : null;
  if (!hasHalf && ing && typeof findOfflineFood === 'function') {
    const food = findOfflineFood(ing.name);
    if (food && (food.kcal >= 150 || (food.micros && food.micros.sodium_mg >= 400))) {
      const baseMatched = recipe.evaluation && Array.isArray(recipe.evaluation.matchedItems)
        ? recipe.evaluation.matchedItems.find(m => m && m.ingredientIndex === idx)
        : null;
      const origG = baseMatched
        ? Number(baseMatched.grams)
        : (typeof parseIngredientMeasureToGrams === 'function' ? parseIngredientMeasureToGrams(ing.measure, food).grams : 0);
      if (origG >= 10) {
        const halfG = _nuiRound1(origG * 0.5);
        rawOpts.push({
          name: `${food.name} (Half Portion)`,
          foodId: food.id,
          grams: halfG,
          measure: `${halfG}g`,
          reason: 'Cuts calories and fat/sodium from this ingredient in half',
        });
      }
    }
  }
  return rawOpts;
}

function _renderMealDbHealthBannerHtml(recipe, activeEv) {
  if (!recipe || typeof assessRecipeHealth !== 'function') return '';
  const activeIngs = _hasMealDbDraftEdits() ? _buildActiveMealDbIngredients(recipe) : recipe.ingredients;
  const assessment = assessRecipeHealth({ ...recipe, ingredients: activeIngs, evaluation: activeEv });
  const grade = assessment.grade === 'heavy' ? 'heavy' : (assessment.grade === 'moderate' ? 'moderate' : 'balanced');
  const titleMap = {
    heavy: '⚠️ Heavy / Indulgent Profile',
    moderate: '⚖️ Moderate Profile',
    balanced: '✓ Balanced & Satiety-Friendly',
  };
  const flagsHtml = Array.isArray(assessment.flags) && assessment.flags.length
    ? `<div class="ndb-pill-row" style="margin-top:6px">${assessment.flags.map(f => `<span class="ndb-pill${f.severity === 'high' ? ' ndb-pill-warn' : ''}">${escapeHtml(f.label)}</span>`).join('')}</div>`
    : '<div style="font-size:12px;color:var(--muted2);margin-top:4px">Strong macro balance with reasonable fat and sodium per serving.</div>';
  const oilNote = activeEv && activeEv.oilAbsorptionApplied
    ? '<div style="font-size:11px;color:var(--muted2);margin-top:6px">🛢️ Deep-frying oil modeled as realistic absorbed oil (~8–12% absorbed vs. full frying vat).</div>'
    : '';
  const swapCount = (_mealDbDraftState && _mealDbDraftState.swaps) ? Object.keys(_mealDbDraftState.swaps).length : 0;
  const exclCount = (_mealDbDraftState && _mealDbDraftState.excluded) ? _mealDbDraftState.excluded.size : 0;
  const editNote = (swapCount > 0 || exclCount > 0)
    ? `<div style="font-size:11px;color:var(--green);margin-top:6px">✓ Live swaps active (${swapCount} swapped, ${exclCount} excluded) — macros, micros &amp; logging updated.</div>`
    : '';
  return `
    <div class="ndb-health-banner is-${grade}">
      <div style="font-size:13px;font-weight:700">${titleMap[grade]}</div>
      ${flagsHtml}
      ${oilNote}
      ${editNote}
    </div>`;
}

function _renderMealDbIngredientsHtml(recipe, activeEv) {
  const ingredients = Array.isArray(recipe && recipe.ingredients) ? recipe.ingredients : [];
  const matchedList = Array.isArray(activeEv && activeEv.matchedItems) ? activeEv.matchedItems : [];
  const unmatchedList = Array.isArray(activeEv && activeEv.unmatchedItems) ? activeEv.unmatchedItems : [];

  if (!ingredients.length) {
    const mRows = matchedList.map(m => `
      <li class="ndb-ing-row">
        <span>✓ ${escapeHtml(m.name)}${m.measure ? ` <small class="ndb-ing-measure">(${escapeHtml(m.measure)})</small>` : ''}</span>
        <strong>${_nuiRound1(m.grams)}g</strong>
      </li>`);
    const uRows = unmatchedList.map(u => `
      <li class="ndb-ing-row ndb-ing-miss">
        <span>? ${escapeHtml(u.name)}${u.measure ? ` <small class="ndb-ing-measure">(${escapeHtml(u.measure)})</small>` : ''} <em>(unmatched)</em></span>
        <strong>${_nuiRound1(u.grams)}g</strong>
      </li>`);
    return mRows.join('') + uRows.join('');
  }

  const matchedByIdx = new Map();
  const unmatchedByIdx = new Map();
  for (const m of matchedList) {
    if (m && Number.isInteger(m.ingredientIndex)) matchedByIdx.set(m.ingredientIndex, m);
  }
  for (const u of unmatchedList) {
    if (u && Number.isInteger(u.ingredientIndex)) unmatchedByIdx.set(u.ingredientIndex, u);
  }

  const baseSuggestions = typeof assessRecipeHealth === 'function'
    ? (assessRecipeHealth(recipe).swapSuggestions || {})
    : {};
  const swaps = (_mealDbDraftState && _mealDbDraftState.swaps) || {};
  const excluded = (_mealDbDraftState && _mealDbDraftState.excluded) || new Set();

  return ingredients.map((ing, idx) => {
    const ingName = (ing && ing.name) ? String(ing.name) : '';
    const ingMeasure = (ing && ing.measure) ? String(ing.measure) : '';
    const isExcluded = excluded.has(idx);
    const activeSwap = swaps[idx] || null;
    const matched = matchedByIdx.get(idx) || null;
    const unmatched = unmatchedByIdx.get(idx) || null;
    const swapOpts = _getMealDbIngredientSwapOptions(recipe, idx, baseSuggestions);

    let weightHtml = '—';
    if (isExcluded) {
      weightHtml = '0g';
    } else if (matched && matched.absorbed && matched.rawGrams) {
      weightHtml = `${_nuiRound1(matched.grams)}g absorbed <small class="ndb-ing-measure">(from ${_nuiRound1(matched.rawGrams)}g)</small>`;
    } else if (matched) {
      weightHtml = `${_nuiRound1(matched.grams)}g`;
    } else if (unmatched) {
      weightHtml = `${_nuiRound1(unmatched.grams)}g`;
    }

    let labelHtml;
    if (activeSwap && !isExcluded) {
      labelHtml = `⇄ <strong>${escapeHtml(activeSwap.name)}</strong>${activeSwap.measure ? ` <small class="ndb-ing-measure">(${escapeHtml(activeSwap.measure)})</small>` : ''} <small class="ndb-ing-measure">was ${escapeHtml(ingName)}</small>`;
    } else if (unmatched && !isExcluded) {
      labelHtml = `? ${escapeHtml(ingName)}${ingMeasure ? ` <small class="ndb-ing-measure">(${escapeHtml(ingMeasure)})</small>` : ''} <em>(unmatched)</em>`;
    } else {
      labelHtml = `${isExcluded ? '✕' : '✓'} ${escapeHtml(ingName)}${ingMeasure ? ` <small class="ndb-ing-measure">(${escapeHtml(ingMeasure)})</small>` : ''}`;
    }

    let swapSelectHtml = '';
    if (swapOpts.length && !isExcluded) {
      let selectedIdx = -1;
      if (activeSwap) {
        if (Number.isInteger(activeSwap._optIdx) && swapOpts[activeSwap._optIdx]) {
          selectedIdx = activeSwap._optIdx;
        } else {
          selectedIdx = swapOpts.findIndex(o => o.foodId === activeSwap.foodId && o.name === activeSwap.name);
        }
      }
      const optionsHtml = [
        `<option value="">Original: ${escapeHtml(ingName)}</option>`,
        ...swapOpts.map((opt, oIdx) => {
          const amtText = opt.measure || `${_nuiRound1(opt.grams)}g`;
          return `<option value="${oIdx}"${selectedIdx === oIdx ? ' selected' : ''}>↻ ${escapeHtml(opt.name)} (${escapeHtml(String(amtText))})</option>`;
        }),
      ].join('');
      swapSelectHtml = `<select class="ndb-swap-select" data-ing-idx="${idx}" onchange="swapMealDbIngredient(Number(this.dataset.ingIdx), this.value)" aria-label="Healthier swap for ${escapeHtml(ingName)}">${optionsHtml}</select>`;
    }

    const rowCls = `ndb-ing-row${isExcluded ? ' ndb-ing-excluded' : ''}${(!isExcluded && !activeSwap && unmatched) ? ' ndb-ing-miss' : ''}`;
    return `
      <li class="${rowCls}">
        <div class="ndb-ing-main">
          <span>${labelHtml}</span>
          <strong>${weightHtml}</strong>
        </div>
        <div class="ndb-ing-controls">
          ${swapSelectHtml}
          <button type="button" class="btn-ghost" data-ing-idx="${idx}" onclick="toggleMealDbIngredient(Number(this.dataset.ingIdx))">${isExcluded ? 'Restore' : 'Exclude'}</button>
        </div>
      </li>`;
  }).join('');
}

function _renderMealDbMakeoverCardHtml(beforeEv, makeover) {
  if (!makeover || !makeover.evaluation || !makeover.evaluation.perServing) return '';
  const bPs = (beforeEv && beforeEv.perServing) || { kcal: 0, protein: 0, carbs: 0, fat: 0, micros: _nuiEmptyMicros() };
  const aPs = makeover.evaluation.perServing;
  const bSod = Math.round((bPs.micros && bPs.micros.sodium_mg) || 0);
  const aSod = Math.round((aPs.micros && aPs.micros.sodium_mg) || 0);

  const deltaFmt = (after, before, unit, lowerBetter) => {
    const diff = Math.round((after - before) * 10) / 10;
    if (Math.abs(diff) < 0.1) return `<small style="color:var(--muted2)">0${unit}</small>`;
    const improved = lowerBetter ? diff < 0 : diff > 0;
    const sign = diff > 0 ? '+' : '';
    const valStr = Number.isInteger(diff) ? String(diff) : String(diff.toFixed(1));
    return `<small style="color:${improved ? 'var(--green)' : 'var(--orange)'}">${sign}${escapeHtml(valStr)}${escapeHtml(unit)}</small>`;
  };

  const highlightsHtml = Array.isArray(makeover.swapHighlights) && makeover.swapHighlights.length
    ? `<ul style="margin:8px 0 0;padding-left:18px;font-size:12px;color:var(--muted2)">${makeover.swapHighlights.map(h => `<li>${escapeHtml(h)}</li>`).join('')}</ul>`
    : '';

  const stepsPreviewHtml = Array.isArray(makeover.steps) && makeover.steps.length
    ? `<details style="margin-top:8px"><summary style="font-size:12px;font-weight:700;cursor:pointer">Preview Healthier Steps (${makeover.steps.length})</summary><ol class="hv-steps" style="margin-top:6px">${makeover.steps.map(s => `<li>${escapeHtml(s)}</li>`).join('')}</ol></details>`
    : '';

  return `
    <div class="ndb-makeover-card">
      <div style="display:flex;align-items:center;justify-content:space-between;gap:8px;flex-wrap:wrap">
        <strong style="font-size:14px">🥗 ${escapeHtml(makeover.name)}</strong>
        <span class="ndb-pill ndb-pill-ok">AI Healthier Makeover</span>
      </div>
      ${makeover.summary ? `<div style="font-size:12px;color:var(--muted2);margin-top:6px">${escapeHtml(makeover.summary)}</div>` : ''}
      <div class="ndb-diff-grid">
        <div><span>Calories</span><strong>${Math.round(bPs.kcal || 0)} → ${Math.round(aPs.kcal || 0)} kcal</strong>${deltaFmt(Math.round(aPs.kcal || 0), Math.round(bPs.kcal || 0), ' kcal', true)}</div>
        <div><span>Protein</span><strong>${_nuiRound1(bPs.protein)} → ${_nuiRound1(aPs.protein)}g</strong>${deltaFmt(_nuiRound1(aPs.protein), _nuiRound1(bPs.protein), 'g', false)}</div>
        <div><span>Fat</span><strong>${_nuiRound1(bPs.fat)} → ${_nuiRound1(aPs.fat)}g</strong>${deltaFmt(_nuiRound1(aPs.fat), _nuiRound1(bPs.fat), 'g', true)}</div>
        <div><span>Sodium</span><strong>${bSod} → ${aSod} mg</strong>${deltaFmt(aSod, bSod, ' mg', true)}</div>
      </div>
      ${highlightsHtml}
      ${stepsPreviewHtml}
      <div class="ndb-actions" style="margin-top:10px">
        <button type="button" class="btn-primary" id="ndb-apply-makeover-btn" onclick="applyMealDbHealthierMakeover()">✓ Apply Healthier Version</button>
      </div>
    </div>`;
}

function _refreshMealDbDetailLive() {
  const recipe = _mealDbActiveRecipe;
  if (!recipe) return null;
  const activeEv = getActiveMealDbEvaluation() || recipe.evaluation || {
    total: { grams: 0, kcal: 0, protein: 0, carbs: 0, fat: 0, micros: _nuiEmptyMicros() },
    perServing: { grams: 0, kcal: 0, protein: 0, carbs: 0, fat: 0, micros: _nuiEmptyMicros() },
    matchedCount: 0,
    totalCount: 0,
    coveragePct: 0,
    matchedItems: [],
    unmatchedItems: [],
  };

  const healthEl = document.getElementById('ndb-detail-health');
  if (healthEl) healthEl.innerHTML = _renderMealDbHealthBannerHtml(recipe, activeEv);

  const covEl = document.getElementById('ndb-detail-coverage');
  if (covEl) covEl.innerHTML = _renderMealDbCoverageInner(activeEv);

  const ingEl = document.getElementById('ndb-detail-ingredients');
  if (ingEl) ingEl.innerHTML = _renderMealDbIngredientsHtml(recipe, activeEv);

  const resetWrap = document.getElementById('ndb-detail-reset-wrap');
  if (resetWrap) {
    resetWrap.innerHTML = _hasMealDbDraftEdits()
      ? '<button type="button" class="btn-ghost" id="ndb-reset-swaps-btn" onclick="resetMealDbIngredientSwaps()">↺ Reset Swaps</button>'
      : '';
  }

  const totals = updateMealDbDetailTotals();
  if (typeof notifyAppContextChange === 'function') notifyAppContextChange();
  return { evaluation: activeEv, totals };
}

function swapMealDbIngredient(idx, val) {
  const recipe = _mealDbActiveRecipe;
  const index = Number(idx);
  if (!recipe || !Array.isArray(recipe.ingredients) || !Number.isInteger(index) || index < 0 || index >= recipe.ingredients.length) {
    return null;
  }
  if (!_mealDbDraftState) _resetMealDbDraftState();
  _mealDbDraftState.aiOverride = null;

  if (val === '' || val === null || val === undefined || val === 'original') {
    delete _mealDbDraftState.swaps[index];
  } else if (typeof val === 'object') {
    _mealDbDraftState.excluded.delete(index);
    _mealDbDraftState.swaps[index] = {
      name: String(val.name || val.foodId || 'Swap'),
      foodId: val.foodId ? String(val.foodId) : '',
      grams: Number(val.grams) > 0 ? _nuiRound1(Number(val.grams)) : undefined,
      measure: val.measure != null ? String(val.measure) : '',
      reason: val.reason != null ? String(val.reason) : '',
    };
  } else {
    const strVal = String(val).trim();
    const baseSuggestions = typeof assessRecipeHealth === 'function'
      ? (assessRecipeHealth(recipe).swapSuggestions || {})
      : {};
    const opts = _getMealDbIngredientSwapOptions(recipe, index, baseSuggestions);
    let chosen = null;
    if (/^\d+$/.test(strVal) && opts[Number(strVal)]) {
      chosen = { ...opts[Number(strVal)], _optIdx: Number(strVal) };
    } else {
      const byIdIdx = opts.findIndex(o => o && o.foodId === strVal);
      if (byIdIdx >= 0) {
        chosen = { ...opts[byIdIdx], _optIdx: byIdIdx };
      } else if (typeof _ndbAllFoods === 'function') {
        const food = _ndbAllFoods().find(f => f.id === strVal) || (typeof findOfflineFood === 'function' ? findOfflineFood(strVal) : null);
        if (food) {
          const origIng = recipe.ingredients[index];
          const origMatched = recipe.evaluation && Array.isArray(recipe.evaluation.matchedItems)
            ? recipe.evaluation.matchedItems.find(m => m && m.ingredientIndex === index)
            : null;
          const origG = origMatched
            ? Number(origMatched.grams)
            : (typeof parseIngredientMeasureToGrams === 'function' ? parseIngredientMeasureToGrams(origIng.measure, food).grams : (food.unitGrams || 100));
          const resolvedG = _nuiRound1(origG > 0 ? origG : (food.unitGrams || 100));
          chosen = {
            name: food.name,
            foodId: food.id,
            grams: resolvedG,
            measure: `${resolvedG}g`,
            reason: 'Healthier ingredient swap',
          };
        }
      }
    }
    if (!chosen) return null;
    _mealDbDraftState.excluded.delete(index);
    _mealDbDraftState.swaps[index] = chosen;
  }

  return _refreshMealDbDetailLive();
}

function toggleMealDbIngredient(idx) {
  const recipe = _mealDbActiveRecipe;
  const index = Number(idx);
  if (!recipe || !Array.isArray(recipe.ingredients) || !Number.isInteger(index) || index < 0 || index >= recipe.ingredients.length) {
    return null;
  }
  if (!_mealDbDraftState) _resetMealDbDraftState();
  _mealDbDraftState.aiOverride = null;
  if (_mealDbDraftState.excluded.has(index)) {
    _mealDbDraftState.excluded.delete(index);
  } else {
    _mealDbDraftState.excluded.add(index);
  }
  return _refreshMealDbDetailLive();
}

function resetMealDbIngredientSwaps() {
  if (!_mealDbActiveRecipe) return null;
  if (!_mealDbDraftState) _resetMealDbDraftState();
  _mealDbDraftState.swaps = {};
  _mealDbDraftState.excluded = new Set();
  _mealDbDraftState.aiOverride = null;
  return _refreshMealDbDetailLive();
}

async function makeMealDbRecipeHealthierWithAI() {
  const recipe = _mealDbActiveRecipe;
  if (!recipe) return null;

  const statusEl = document.getElementById('ndb-detail-status');
  const btn = document.getElementById('ndb-detail-healthier-btn');
  if (typeof generateHealthierRecipeWithAI !== 'function') {
    if (statusEl) {
      statusEl.textContent = 'AI healthier recipe makeover is unavailable. Instant offline swaps remain active.';
      statusEl.style.color = 'var(--orange)';
    }
    return null;
  }

  const reqSeq = ++_mealDbMakeoverSeq;
  if (btn) btn.disabled = true;
  if (statusEl) {
    statusEl.textContent = '🥗 Creating a healthier high-protein, lower-oil version with AI...';
    statusEl.style.color = 'var(--muted2)';
  }

  const beforeEv = getActiveMealDbEvaluation() || recipe.evaluation || null;
  try {
    const makeover = await generateHealthierRecipeWithAI(recipe, { activeEvaluation: beforeEv });
    if (reqSeq !== _mealDbMakeoverSeq || _mealDbActiveRecipe !== recipe) return null;

    if (!_mealDbDraftState) _resetMealDbDraftState();
    _mealDbDraftState.makeover = makeover;

    const makeoverEl = document.getElementById('ndb-detail-makeover');
    if (makeoverEl) {
      makeoverEl.innerHTML = _renderMealDbMakeoverCardHtml(beforeEv, makeover);
    }

    const liveStatusEl = document.getElementById('ndb-detail-status') || statusEl;
    if (liveStatusEl) {
      liveStatusEl.textContent = '✓ Healthier AI makeover ready! Review the comparison above and tap Apply Healthier Version.';
      liveStatusEl.style.color = 'var(--green)';
    }
    if (typeof notifyAppContextChange === 'function') notifyAppContextChange();
    return makeover;
  } catch (err) {
    if (_mealDbActiveRecipe !== recipe || reqSeq !== _mealDbMakeoverSeq) return null;
    const msg = typeof friendlyAIError === 'function'
      ? friendlyAIError(err)
      : (err && err.message ? String(err.message) : 'AI makeover failed');
    const liveStatusEl = document.getElementById('ndb-detail-status') || statusEl;
    if (liveStatusEl) {
      liveStatusEl.textContent = `AI makeover unavailable (${msg}). Offline nutrition & swaps remain active.`;
      liveStatusEl.style.color = 'var(--orange)';
    }
    return null;
  } finally {
    if (_mealDbActiveRecipe === recipe && reqSeq === _mealDbMakeoverSeq) {
      if (btn) btn.disabled = false;
      const liveBtn = document.getElementById('ndb-detail-healthier-btn');
      if (liveBtn) liveBtn.disabled = false;
    }
  }
}

function applyMealDbHealthierMakeover() {
  const recipe = _mealDbActiveRecipe;
  const mk = _mealDbDraftState && _mealDbDraftState.makeover;
  if (!recipe || !mk) return null;

  const updatedIngredients = Array.isArray(mk.ingredients)
    ? mk.ingredients.map(i => ({
        name: String(i.name || ''),
        measure: String(i.measure || ''),
        ...(Number.isFinite(Number(i.grams)) && Number(i.grams) > 0 ? { grams: Number(i.grams) } : {}),
      })).filter(i => i.name)
    : (recipe.ingredients || []);
  const updatedSteps = Array.isArray(mk.steps) && mk.steps.length ? mk.steps.slice() : (recipe.steps || []);
  const updatedName = mk.name ? String(mk.name) : recipe.name;

  const contains = typeof _ndbDetectDietaryContains === 'function'
    ? _ndbDetectDietaryContains(updatedName, recipe.category || '', '', updatedIngredients)
    : (recipe.contains || []);
  const halal = !contains.includes('pork') && !contains.includes('alcohol');

  const updatedRecipe = {
    ...recipe,
    name: updatedName,
    ingredients: updatedIngredients,
    steps: updatedSteps,
    contains,
    halal,
    evaluation: mk.evaluation,
  };

  _mealDbActiveRecipe = updatedRecipe;
  if (updatedRecipe.idMeal) _mealDbItems.set(String(updatedRecipe.idMeal), updatedRecipe);
  _mealDbDraftState = { swaps: {}, excluded: new Set(), makeover: null, aiOverride: null };

  const titleEl = document.getElementById('ndb-detail-title');
  if (titleEl) titleEl.textContent = updatedRecipe.name;
  const makeoverEl = document.getElementById('ndb-detail-makeover');
  if (makeoverEl) makeoverEl.innerHTML = '';
  const stepsWrap = document.getElementById('ndb-detail-steps');
  if (stepsWrap) {
    stepsWrap.innerHTML = updatedSteps.length
      ? `<div class="hv-section-title">Instructions</div><ol class="hv-steps">${updatedSteps.map(s => `<li>${escapeHtml(s)}</li>`).join('')}</ol>`
      : '';
  }

  _applyMealDbDetailHalalGuard(updatedRecipe);
  _refreshMealDbDetailLive();

  const statusEl = document.getElementById('ndb-detail-status');
  if (statusEl) {
    statusEl.textContent = `✓ Applied healthier version "${updatedRecipe.name}" — ready to log or save!`;
    statusEl.style.color = 'var(--green)';
  }
  return updatedRecipe;
}

async function openMealDbRecipeDetail(idMeal) {
  const cleanId = String(idMeal || '').replace(/^mealdb_/i, '').trim();
  if (!cleanId) return null;

  const reqSeq = ++_mealDbDetailSeq;
  const statusEl = document.getElementById('ndb-recipe-status');
  let recipe = _mealDbItems.get(cleanId) || null;

  if (!recipe || recipe.stub || !recipe.evaluation) {
    if (typeof lookupMealDbRecipeById !== 'function') {
      if (statusEl) {
        statusEl.textContent = 'Recipe lookup is unavailable right now.';
        statusEl.style.color = 'var(--orange)';
      }
      return null;
    }
    if (statusEl) {
      statusEl.textContent = 'Loading full recipe & evaluating micronutrients...';
      statusEl.style.color = 'var(--muted2)';
    }
    const res = await lookupMealDbRecipeById(cleanId);
    _refreshMealDbMeta();
    if (res && res.ok && res.recipe) {
      _mealDbItems.set(cleanId, res.recipe);
    }
    if (reqSeq !== _mealDbDetailSeq) return null;
    if (!res || !res.ok || !res.recipe) {
      if (statusEl) {
        statusEl.textContent = `Could not load recipe: ${(res && res.error) || 'unavailable'}.`;
        statusEl.style.color = 'var(--orange)';
      }
      return null;
    }
    recipe = res.recipe;
    if (statusEl) statusEl.textContent = '';
  }

  _mealDbActiveRecipe = recipe;
  _resetMealDbDraftState();
  _bindMealDbEscapeOnce();

  let detailModal = document.getElementById('ndb-recipe-detail-modal');
  if (!detailModal) {
    detailModal = document.createElement('div');
    detailModal.id = 'ndb-recipe-detail-modal';
    detailModal.className = 'swap-modal ndb-modal ndb-detail-modal';
    detailModal.addEventListener('click', e => { if (e.target === detailModal) closeMealDbRecipeDetail(); });
    document.body.appendChild(detailModal);
  }

  const safeThumb = _nuiSafeHttpsUrl(recipe.thumb);
  const safeYoutube = _nuiSafeHttpsUrl(recipe.youtube);
  const containsList = Array.isArray(recipe.contains) ? recipe.contains : [];
  const flaggedNonHalal = containsList.filter(c => c === 'pork' || c === 'alcohol');
  const halalBlocked = _isMealDbHalalOnly() && recipe.halal === false;

  const ev = getActiveMealDbEvaluation() || {
    total: { grams: 0, kcal: 0, protein: 0, carbs: 0, fat: 0, micros: _nuiEmptyMicros() },
    perServing: { grams: 0, kcal: 0, protein: 0, carbs: 0, fat: 0, micros: _nuiEmptyMicros() },
    matchedCount: 0,
    totalCount: 0,
    coveragePct: 0,
    matchedItems: [],
    unmatchedItems: [],
  };

  const pills = [];
  if (recipe.category) pills.push(`<span class="ndb-pill">${escapeHtml(recipe.category)}</span>`);
  if (recipe.area) pills.push(`<span class="ndb-pill">${escapeHtml(recipe.area)}</span>`);
  pills.push(`<span class="ndb-pill">${recipe.servings || 1} serving(s)</span>`);
  pills.push(recipe.halal === false
    ? '<span class="ndb-pill ndb-pill-warn">⚠️ Non-Halal</span>'
    : '<span class="ndb-pill ndb-pill-ok">✓ Halal</span>');
  if (safeYoutube) {
    pills.push(`<a class="ndb-pill ndb-yt-link" href="${escapeHtml(safeYoutube)}" target="_blank" rel="noopener noreferrer">▶ YouTube</a>`);
  }

  const coverageInner = _renderMealDbCoverageInner(ev);
  const coverageHtml = `<div id="ndb-detail-coverage" class="ndb-coverage">${coverageInner}</div>`;
  const healthBannerHtml = _renderMealDbHealthBannerHtml(recipe, ev);
  const ingredientsInner = _renderMealDbIngredientsHtml(recipe, ev);

  const stepsHtml = Array.isArray(recipe.steps) && recipe.steps.length
    ? `<div class="hv-section-title">Instructions</div><ol class="hv-steps">${recipe.steps.map(s => `<li>${escapeHtml(s)}</li>`).join('')}</ol>`
    : '';

  detailModal.innerHTML = `
    <div class="swap-dialog ndb-dialog" role="dialog" aria-modal="true" aria-labelledby="ndb-detail-title">
      <button type="button" class="swap-close" onclick="closeMealDbRecipeDetail()" aria-label="Close">×</button>
      <div class="ndb-head">
        <div style="display:flex;align-items:center;justify-content:space-between;gap:8px;flex-wrap:wrap;padding-right:36px">
          <h3 id="ndb-detail-title" style="margin:0">${escapeHtml(recipe.name)}</h3>
          <button type="button" class="module-ai-btn" onclick="openAIWithContext()" aria-label="Ask AI Coach about ${escapeHtml(recipe.name)}">✨ Ask AI</button>
        </div>
        <div class="ndb-pill-row">${pills.join('')}</div>
      </div>
      ${safeThumb ? `<img class="ndb-thumb ndb-detail-thumb" src="${escapeHtml(safeThumb)}" alt="${escapeHtml(recipe.name)}" loading="lazy">` : ''}
      <div id="ndb-detail-halal-warn" class="ndb-halal-warn" style="display:${halalBlocked ? 'block' : 'none'}">
        <strong>⚠️ Non-Halal ingredient flagged:</strong> Contains <strong>${escapeHtml(flaggedNonHalal.join(', ') || 'non-halal ingredients')}</strong>. Logging and saving are disabled while Halal-only is active — uncheck Halal-only in the Explorer to override.
      </div>
      <div class="ndb-servings-row">
        <label for="ndb-detail-servings">Portion (servings):</label>
        <input type="number" id="ndb-detail-servings" class="settings-input" min="0.5" step="0.5" value="1" oninput="updateMealDbDetailTotals()" aria-label="Servings to log">
      </div>
      <div id="ndb-detail-macros" class="ndb-macro-summary"></div>
      <div id="ndb-detail-health">${healthBannerHtml}</div>
      <div id="ndb-detail-makeover"></div>
      ${coverageHtml}
      <div class="hv-section-title">Micronutrients (scaled)</div>
      <div id="ndb-detail-micros" class="ndb-micro-grid"></div>
      <div style="display:flex;align-items:center;justify-content:space-between;gap:8px;flex-wrap:wrap">
        <div class="hv-section-title" style="margin:0">Ingredients</div>
        <div id="ndb-detail-reset-wrap"></div>
      </div>
      <ul id="ndb-detail-ingredients" class="ndb-ing-list">${ingredientsInner}</ul>
      <div id="ndb-detail-steps">${stepsHtml}</div>
      <div id="ndb-detail-status" class="ndb-status" aria-live="polite"></div>
      <div class="ndb-actions">
        <button type="button" class="btn-primary" id="ndb-detail-log-btn" onclick="logMealDbRecipe()"${halalBlocked ? ' disabled' : ''}>➕ Log Serving</button>
        <button type="button" class="btn-ghost" id="ndb-detail-save-btn" onclick="saveMealDbRecipeAsDish()"${halalBlocked ? ' disabled' : ''}>💾 Save to Dishes</button>
        <button type="button" class="btn-secondary" id="ndb-detail-healthier-btn" onclick="makeMealDbRecipeHealthierWithAI()">🥗 Make Healthier with AI</button>
        <button type="button" class="btn-secondary" id="ndb-detail-ai-btn" onclick="evaluateMealDbRecipeWithAI()">${ev.needsAIEvaluation ? '✨ AI Live Evaluate (Recommended)' : '✨ AI Live Evaluate'}</button>
      </div>
    </div>`;

  detailModal.style.display = 'flex';
  const covEl = document.getElementById('ndb-detail-coverage');
  if (covEl) covEl.innerHTML = coverageInner;
  const healthEl = document.getElementById('ndb-detail-health');
  if (healthEl) healthEl.innerHTML = healthBannerHtml;
  const ingEl = document.getElementById('ndb-detail-ingredients');
  if (ingEl) ingEl.innerHTML = ingredientsInner;
  _applyMealDbDetailHalalGuard(recipe);
  updateMealDbDetailTotals();
  if (typeof notifyAppContextChange === 'function') notifyAppContextChange();
  return recipe;
}

function updateMealDbDetailTotals() {
  const recipe = _mealDbActiveRecipe;
  if (!recipe) return null;

  const rawServings = Number(document.getElementById('ndb-detail-servings')?.value);
  const factor = (Number.isFinite(rawServings) && rawServings > 0) ? rawServings : 1;
  const activeEv = getActiveMealDbEvaluation();
  const ps = (activeEv && activeEv.perServing) || {
    grams: 0, kcal: 0, protein: 0, carbs: 0, fat: 0, micros: _nuiEmptyMicros(),
  };

  const grams = _nuiRound1((ps.grams || 0) * factor);
  const kcal = Math.round((ps.kcal || 0) * factor);
  const protein = _nuiRound1((ps.protein || 0) * factor);
  const carbs = _nuiRound1((ps.carbs || 0) * factor);
  const fat = _nuiRound1((ps.fat || 0) * factor);
  const micros = _scaleMicros(ps.micros, factor);

  const macroEl = document.getElementById('ndb-detail-macros');
  if (macroEl) {
    macroEl.innerHTML = `
      <div class="ndb-macro-stat"><strong>${kcal}</strong><span>kcal</span></div>
      <div class="ndb-macro-stat"><strong>${protein}g</strong><span>Protein</span></div>
      <div class="ndb-macro-stat"><strong>${carbs}g</strong><span>Carbs</span></div>
      <div class="ndb-macro-stat"><strong>${fat}g</strong><span>Fat</span></div>
      <div class="ndb-macro-stat"><strong>${grams}g</strong><span>Est. Weight</span></div>`;
  }

  const microEl = document.getElementById('ndb-detail-micros');
  if (microEl) {
    microEl.innerHTML = renderMicronutrientValues(micros);
  }

  return { factor, grams, kcal, protein, carbs, fat, micros };
}

function logMealDbRecipe() {
  const recipe = _mealDbActiveRecipe;
  if (!recipe) return null;
  if (_applyMealDbDetailHalalGuard(recipe)) {
    const st = document.getElementById('ndb-detail-status');
    if (st) {
      st.textContent = 'Logging disabled while Halal-only filter is enabled.';
      st.style.color = 'var(--orange)';
    }
    return null;
  }

  const rawServings = Number(document.getElementById('ndb-detail-servings')?.value);
  const factor = (Number.isFinite(rawServings) && rawServings > 0) ? rawServings : 1;
  const activeEv = getActiveMealDbEvaluation();
  const ps = (activeEv && activeEv.perServing) || {
    grams: 0, kcal: 0, protein: 0, carbs: 0, fat: 0, micros: _nuiEmptyMicros(),
  };

  const grams = (ps.grams || 0) * factor;
  const kcal = (ps.kcal || 0) * factor;
  const protein = (ps.protein || 0) * factor;
  const carbs = (ps.carbs || 0) * factor;
  const fat = (ps.fat || 0) * factor;
  const micros = _scaleMicros(ps.micros, factor);
  const baseLabel = _hasMealDbDraftEdits() ? `${recipe.name} (Swapped)` : recipe.name;
  const label = factor === 1 ? baseLabel : `${baseLabel} (×${factor})`;

  const result = addFoodEntry(
    label,
    grams,
    kcal,
    protein,
    carbs,
    fat,
    'mealdb',
    'INT',
    { micros, mealdbId: recipe.idMeal, servingsLogged: factor }
  );

  if (typeof showUndoToast === 'function' && result && result.date) {
    const loggedDate = result.date;
    const loggedRef = result.entry;
    showUndoToast(`Logged ${label} (${result.entry.calories} cal)`, () => {
      const dayList = calorieLog[loggedDate];
      if (!Array.isArray(dayList)) return;
      const idx = dayList.lastIndexOf(loggedRef);
      if (idx >= 0) {
        dayList.splice(idx, 1);
        save('fitdash_calorie_log', calorieLog);
        renderCalorieTracker();
      }
    });
  }

  const st = document.getElementById('ndb-detail-status');
  if (st) {
    st.textContent = `✓ Logged ${label} (${result.entry.calories} kcal + 15 micros).`;
    st.style.color = 'var(--green)';
  }
  const btn = document.getElementById('ndb-detail-log-btn');
  if (btn) btn.textContent = `✓ Logged ${result.entry.calories} kcal`;
  return result;
}

function saveMealDbRecipeAsDish() {
  const recipe = _mealDbActiveRecipe;
  if (!recipe) return null;
  if (_applyMealDbDetailHalalGuard(recipe)) {
    const st = document.getElementById('ndb-detail-status');
    if (st) {
      st.textContent = 'Saving disabled while Halal-only filter is enabled.';
      st.style.color = 'var(--orange)';
    }
    return null;
  }

  const activeEv = getActiveMealDbEvaluation();
  const ps = (activeEv && activeEv.perServing) || {
    grams: 0, kcal: 0, protein: 0, carbs: 0, fat: 0, micros: _nuiEmptyMicros(),
  };
  const activeIngs = _hasMealDbDraftEdits()
    ? _buildActiveMealDbIngredients(recipe)
    : (recipe.ingredients || []);

  const dish = {
    name: recipe.name,
    servings: recipe.servings || 1,
    ingredients: activeIngs.map(i => i.measure ? `${i.measure} ${i.name}`.trim() : i.name),
    steps: Array.isArray(recipe.steps) ? recipe.steps.slice() : [],
    calories: Math.round(ps.kcal || 0),
    protein: Math.round(ps.protein || 0),
    carbs: Math.round(ps.carbs || 0),
    fat: Math.round(ps.fat || 0),
    micros: _scaleMicros(ps.micros, 1),
    source: 'mealdb',
    mealdbId: recipe.idMeal,
  };

  if (typeof customDishes !== 'undefined' && Array.isArray(customDishes)) {
    customDishes.unshift(dish);
    customDishes = customDishes.slice(0, 20);
    save('fitdash_custom_dishes', customDishes);
  } else {
    const existing = safeLoad('fitdash_custom_dishes', []);
    const next = [dish, ...(Array.isArray(existing) ? existing : [])].slice(0, 20);
    save('fitdash_custom_dishes', next);
  }
  if (typeof renderSavedCustomDishes === 'function') renderSavedCustomDishes();

  const st = document.getElementById('ndb-detail-status');
  if (st) {
    st.textContent = `✓ Saved "${recipe.name}" to Custom Dishes.`;
    st.style.color = 'var(--green)';
  }
  const btn = document.getElementById('ndb-detail-save-btn');
  if (btn) btn.textContent = '✓ Saved to Dishes';
  return dish;
}

function _renderMealDbCoverageInner(ev) {
  if (ev && ev.source === 'ai') {
    const noteHtml = ev.note ? `<div class="ndb-coverage-note">${escapeHtml(ev.note)}</div>` : '';
    return `<strong>✨ AI Live Evaluation:</strong> ${ev.matchedCount}/${ev.totalCount} ingredients evaluated (100% live AI).${noteHtml}`;
  }
  if (ev && ev.source === 'ai-healthier') {
    const noteHtml = ev.note ? `<div class="ndb-coverage-note">${escapeHtml(ev.note)}</div>` : '';
    return `<strong>🥗 Healthier AI Makeover:</strong> ${ev.matchedCount}/${ev.totalCount} ingredients evaluated (${Math.round((ev && ev.coveragePct) || 100)}%).${noteHtml}`;
  }
  const unmatchedNames = (ev && Array.isArray(ev.unmatchedItems) ? ev.unmatchedItems : [])
    .map(u => escapeHtml(u.name))
    .filter(Boolean);
  return `<strong>Offline Evaluation:</strong> ${ev ? ev.matchedCount : 0}/${ev ? ev.totalCount : 0} ingredients matched (${Math.round((ev && ev.coveragePct) || 0)}% offline).${unmatchedNames.length ? `<div class="ndb-coverage-miss">Unmatched: ${unmatchedNames.join(', ')}</div>` : ''}`;
}

async function evaluateMealDbRecipeWithAI() {
  const recipe = _mealDbActiveRecipe;
  if (!recipe) return null;

  const statusEl = document.getElementById('ndb-detail-status');
  const btn = document.getElementById('ndb-detail-ai-btn');
  if (typeof evaluateNutritionWithAI !== 'function') {
    if (statusEl) {
      statusEl.textContent = 'AI live evaluator is unavailable. Offline evaluation remains active.';
      statusEl.style.color = 'var(--orange)';
    }
    return null;
  }

  const reqSeq = ++_mealDbAiEvalSeq;
  if (btn) btn.disabled = true;
  if (statusEl) {
    statusEl.textContent = '✨ Running AI live macro & 15-micronutrient evaluation...';
    statusEl.style.color = 'var(--muted2)';
  }

  const hasDraftEdits = _hasMealDbDraftEdits();
  const prevEval = getActiveMealDbEvaluation() || recipe.evaluation || null;
  const evalIngredients = hasDraftEdits ? _buildActiveMealDbIngredients(recipe) : (recipe.ingredients || []);
  try {
    const aiEval = await evaluateNutritionWithAI(recipe.name, evalIngredients, { servings: recipe.servings || 1 });
    if (reqSeq !== _mealDbAiEvalSeq) return null;
    const mergedEval = {
      ...aiEval,
      matchedItems: (prevEval && Array.isArray(prevEval.matchedItems)) ? prevEval.matchedItems : [],
      unmatchedItems: [],
    };
    if (hasDraftEdits && _mealDbDraftState) {
      _mealDbDraftState.aiOverride = mergedEval;
    } else {
      recipe.evaluation = mergedEval;
      if (recipe.idMeal) _mealDbItems.set(String(recipe.idMeal), recipe);
    }

    if (_mealDbActiveRecipe !== recipe) return mergedEval;

    const covEl = document.getElementById('ndb-detail-coverage');
    if (covEl) covEl.innerHTML = _renderMealDbCoverageInner(mergedEval);
    const healthEl = document.getElementById('ndb-detail-health');
    if (healthEl) healthEl.innerHTML = _renderMealDbHealthBannerHtml(recipe, mergedEval);
    updateMealDbDetailTotals();
    if (typeof notifyAppContextChange === 'function') notifyAppContextChange();

    const liveStatusEl = document.getElementById('ndb-detail-status') || statusEl;
    if (liveStatusEl) {
      liveStatusEl.textContent = '✓ AI live evaluation applied — macros and all 15 micronutrients updated.';
      liveStatusEl.style.color = 'var(--green)';
    }
    const liveBtn = document.getElementById('ndb-detail-ai-btn') || btn;
    if (liveBtn) liveBtn.textContent = '✨ AI Live Evaluate';
    return mergedEval;
  } catch (err) {
    if (_mealDbActiveRecipe !== recipe || reqSeq !== _mealDbAiEvalSeq) return null;
    const msg = typeof friendlyAIError === 'function'
      ? friendlyAIError(err)
      : (err && err.message ? String(err.message) : 'AI evaluation failed');
    const liveStatusEl = document.getElementById('ndb-detail-status') || statusEl;
    if (liveStatusEl) {
      liveStatusEl.textContent = `AI evaluation unavailable (${msg}). Offline evaluation remains active.`;
      liveStatusEl.style.color = 'var(--orange)';
    }
    return null;
  } finally {
    if (_mealDbActiveRecipe === recipe && reqSeq === _mealDbAiEvalSeq) {
      if (btn) btn.disabled = false;
      const liveBtn = document.getElementById('ndb-detail-ai-btn');
      if (liveBtn) liveBtn.disabled = false;
    }
  }
}
