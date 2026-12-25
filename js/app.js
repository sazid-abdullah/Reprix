// ══ INIT ════════════════════════════════════════════════════
renderHVFilters();
renderHVRecipes();
if (!userProfile || !userProfile.height || !userProfile.weight) {
  document.getElementById('onboarding-modal').style.display = 'flex';
} else {
  renderDashboard();
}

function finishOnboarding() {
  const h = parseFloat(document.getElementById('ob-height').value);
  const w = parseFloat(document.getElementById('ob-weight').value);
  const a = parseInt(document.getElementById('ob-age').value, 10);
  const g = document.getElementById('ob-gender').value;
  
  if(isNaN(h) || h < 100 || h > 250) {
    alert("Please enter a valid height (100–250 cm).");
    return;
  }
  if(isNaN(w) || w < 30 || w > 300) {
    alert("Please enter a valid weight (30–300 kg).");
    return;
  }
  if(isNaN(a) || a < 10 || a > 100) {
    alert("Please enter a valid age (10–100).");
    return;
  }
  
  userProfile = { ...(userProfile || {}), height: h, weight: w, age: a, gender: g, activity: (userProfile && userProfile.activity) || 'moderate' };
  save('fitdash_profile', userProfile);
  const today = getLocalDateStr();
  weights = weights.filter(entry => entry.date !== today);
  weights.push({ date: today, val: w });
  save('fitdash_weights', weights);
  document.getElementById('onboarding-modal').style.display = 'none';
  renderDashboard();
  renderCalorieTracker();
  renderBodyComp();
  showPage('dashboard');
}

if('serviceWorker' in navigator && location.protocol !== 'file:' && !window.Capacitor?.isNativePlatform?.()) {
  navigator.serviceWorker.register('./service-worker.js').catch(() => {});
}


// Initialize Phase 1 components after state variables are defined
renderCalorieTracker();
renderIngredientBuilder();
renderSavedCustomDishes();
renderBodyComp();
renderAIPlan();
renderCircHistory();
if (typeof checkPendingWorkoutRecovery === 'function') checkPendingWorkoutRecovery();
if (typeof renderHealthConnectUI === 'function') renderHealthConnectUI();
if (
  typeof getHealthPlugin === 'function' &&
  getHealthPlugin() &&
  typeof healthMeta !== 'undefined' &&
  healthMeta.connected &&
  typeof syncHealthConnect === 'function'
) {
  syncHealthConnect({ force: false });
}

function _isExerciseDbStatusStale(status) {
  if (!status || typeof status !== 'object') return true;
  if (!status.onlineCount || status.onlineCount <= 0) return true;
  if (!status.syncedAt) return true;
  const parsed = Date.parse(status.syncedAt);
  if (!Number.isFinite(parsed)) return true;
  const ttl = typeof EXERCISE_DB_SYNC_TTL_MS === 'number'
    ? EXERCISE_DB_SYNC_TTL_MS
    : 7 * 24 * 60 * 60 * 1000;
  const ageMs = Date.now() - parsed;
  return !Number.isFinite(ageMs) || ageMs < 0 || ageMs >= ttl;
}

async function bootstrapOnlineLibraries() {
  const isOnline = () => typeof navigator === 'undefined' || navigator.onLine !== false;

  const exerciseTask = (async () => {
    try {
      if (typeof hydrateExerciseDbFromIDB === 'function') {
        await hydrateExerciseDbFromIDB();
      }
      const status = typeof getExerciseDbStatus === 'function' ? getExerciseDbStatus() : null;
      const needsSync = !status || status.onlineCount === 0 || _isExerciseDbStatusStale(status);
      if (isOnline() && needsSync && typeof syncOnlineExerciseDb === 'function') {
        const res = typeof syncExerciseDbDeduped === 'function'
          ? await syncExerciseDbDeduped({ force: false })
          : await syncOnlineExerciseDb({ force: false });
        if (res && res.ok) {
          const modal = (typeof document !== 'undefined' && typeof document.getElementById === 'function')
            ? document.getElementById('exercise-library-modal')
            : null;
          const modalOpen = Boolean(
            modal && (
              (modal.classList && typeof modal.classList.contains === 'function' && modal.classList.contains('open')) ||
              (modal.style && modal.style.display === 'flex')
            )
          );
          if (modalOpen) {
            if (typeof refreshExerciseLibraryModal === 'function') {
              refreshExerciseLibraryModal();
            } else {
              if (typeof _exlibRefreshHeader === 'function') _exlibRefreshHeader();
              if (typeof renderExerciseLibraryList === 'function') renderExerciseLibraryList();
            }
          }
        }
        return { synced: Boolean(res && res.ok), result: res || null };
      }
      return { synced: false, skipped: true };
    } catch (_) {
      return { synced: false, error: true };
    }
  })();

  const nutritionTask = (async () => {
    try {
      if (typeof hydrateNutritionDbFromIDB === 'function') {
        await hydrateNutritionDbFromIDB();
      }
      const nutStatus = typeof getNutritionDbStatus === 'function' ? getNutritionDbStatus() : null;
      const hasCachedRecipes = Boolean(nutStatus && nutStatus.cachedRecipeCount > 0);
      if (isOnline() && !hasCachedRecipes && typeof searchMealDbRecipes === 'function') {
        const res = await searchMealDbRecipes({ category: 'Chicken', halalOnly: true, limit: 12 });
        return { prewarmed: Boolean(res && res.ok), result: res || null };
      }
      return { prewarmed: false, skipped: true };
    } catch (_) {
      return { prewarmed: false, error: true };
    }
  })();

  const [exercise, nutrition] = await Promise.all([exerciseTask, nutritionTask]);
  return { exercise, nutrition };
}

if (
  typeof document !== 'undefined' &&
  document.readyState &&
  typeof fetch === 'function' &&
  (typeof navigator === 'undefined' || navigator.onLine !== false)
) {
  bootstrapOnlineLibraries().catch(() => {});
}
