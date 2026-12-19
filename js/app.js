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
