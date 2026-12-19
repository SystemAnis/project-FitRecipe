/**
 * FitRecipe — Logica frontend della dashboard.
 *
 * Autore: Anis Ravera
 * Data: 19/12/2026
 * Versione: 1.0.7
 *
 * Gestisce stato di schede, giorni e pasti, catalogo alimenti, chiamate alle
 * API Flask, tema chiaro/scuro, drawer mobile e riordino con frecce.
 */

/**
 * Stato condiviso della dashboard.
 * @type {{
 *   plans: Array<Object>,
 *   activePlan: Object|null,
 *   activeDayId: number|null,
 *   allFoods: Array<Object>,
 *   editingFoodId: number|null,
 *   editingMealItemId: number|null,
 *   isReordering: boolean
 * }}
 */
const state = {
  plans: [],
  activePlan: null,
  activeDayId: null,
  allFoods: [],
  editingFoodId: null,
  editingMealItemId: null,
  isReordering: false,
};

/** Media query usata per distinguere telefono/tablet da desktop. */
const mobileMedia = window.matchMedia("(max-width: 960px)");

// =========================================================
// UTILITÀ, TEMA CHIARO/SCURO E DRAWER MOBILE
// =========================================================

/**
 * Effettua l'escape dei caratteri HTML per evitare injection nei template.
 * @param {*} str Valore da sanitizzare.
 * @returns {string} Testo sicuro da inserire nell'HTML.
 */
function escapeHtml(str) {
  if (str === null || str === undefined) return "";
  return String(str)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

/**
 * Mostra un toast temporaneo in basso a destra.
 * @param {string} message Messaggio da mostrare.
 * @param {boolean} [isError=false] True per applicare lo stile di errore.
 */
function showToast(message, isError = false) {
  const toast = document.getElementById("toastNotification");
  toast.textContent = message;
  toast.classList.toggle("error", isError);
  toast.classList.remove("hidden");
  clearTimeout(toast._timer);
  toast._timer = setTimeout(() => toast.classList.add("hidden"), 3200);
}

/**
 * Applica il tema visivo e salva la preferenza in localStorage.
 * @param {"light"|"dark"} theme Tema da applicare.
 */
function updateThemeUI(theme) {
  document.documentElement.setAttribute("data-theme", theme);
  localStorage.setItem("fitrecipe-theme", theme);
  const isDark = theme === "dark";
  document.getElementById("iconSun").classList.toggle("hidden", isDark);
  document.getElementById("iconMoon").classList.toggle("hidden", !isDark);
  document.getElementById("themeLabel").textContent = isDark ? "Tema Chiaro" : "Tema Scuro";
}

/** Inverte il tema corrente tra chiaro e scuro. */
function toggleTheme() {
  const current = document.documentElement.getAttribute("data-theme") || "light";
  updateThemeUI(current === "light" ? "dark" : "light");
}

/**
 * Imposta lo stato aperto/chiuso del drawer alimenti su mobile.
 * @param {boolean} isOpen True per mostrare drawer e backdrop.
 */
function setFoodsDrawerOpen(isOpen) {
  document.getElementById("foodsSidebar").classList.toggle("open", isOpen);
  document.getElementById("sidebarBackdrop").classList.toggle("hidden", !isOpen);
  document.body.classList.toggle("drawer-open", isOpen);
  document.getElementById("toggleFoodsSidebarBtn").setAttribute("aria-expanded", String(isOpen));
}

/** Apre il drawer alimenti solo su schermi mobile/tablet. */
function openFoodsDrawer() {
  if (!mobileMedia.matches) return;
  setFoodsDrawerOpen(true);
}

/** Chiude il drawer alimenti e sblocca lo scroll della pagina. */
function closeFoodsDrawer() {
  setFoodsDrawerOpen(false);
}

/**
 * Restituisce un'emoji coerente con il nome del pasto.
 * @param {string} mealName Nome del pasto.
 * @returns {string} Emoji da mostrare nella card del pasto.
 */
function getMealEmoji(mealName) {
  const lower = mealName.toLowerCase();
  if (lower.includes("colazion") || lower.includes("pasto 1")) return "☀️";
  if (lower.includes("pranz")) return "🍽️";
  if (lower.includes("spuntin") || lower.includes("merend")) return "🍏";
  if (lower.includes("cen") || lower.includes("nanna")) return "🌙";
  return "📝";
}

/**
 * Esegue una chiamata fetch e normalizza gli errori restituiti dalle API.
 * @param {string} url Endpoint da chiamare.
 * @param {RequestInit} [options={}] Opzioni fetch (method, body, headers...).
 * @returns {Promise<any>} Dati JSON restituiti dal backend.
 * @throws {Error} Se la risposta HTTP non è ok.
 */
async function apiFetch(url, options = {}) {
  const response = await fetch(url, options);
  const data = await response.json().catch(() => ({}));
  if (!response.ok) {
    throw new Error(data.error || `Errore HTTP ${response.status}`);
  }
  return data;
}

// =========================================================
// GESTIONE DELLE 4 SCHEDE (APERTURA ESCLUSIVA)
// =========================================================

/** Carica l'elenco delle schede dal backend e aggiorna la panoramica. */
async function loadPlansOverview() {
  try {
    state.plans = await apiFetch("/api/plans");
    renderPlansOverview();
  } catch (err) {
    showToast(err.message, true);
  }
}

/** Renderizza la lista delle schede e gestisce il limite di 4. */
function renderPlansOverview() {
  document.getElementById("plansOverviewView").classList.remove("hidden");
  document.getElementById("activePlanView").classList.add("hidden");

  const listEl = document.getElementById("plansAccordionList");
  const counterEl = document.getElementById("plansCounterLabel");
  const createForm = document.getElementById("createPlanForm");

  counterEl.textContent = `${state.plans.length} / 4 schede`;
  createForm.classList.toggle("hidden", state.plans.length >= 4);

  if (state.plans.length === 0) {
    listEl.innerHTML = `<div class="empty-state">Nessuna scheda nutrizionale salvata. Creane una qui sotto per iniziare!</div>`;
    return;
  }

  const canDuplicate = state.plans.length < 4;

  listEl.innerHTML = state.plans
    .map(
      (plan) => `
      <div class="plan-accordion-card" data-open-plan="${plan.id}">
        <div class="plan-card-main">
          <div class="plan-card-title">${escapeHtml(plan.name)}</div>
          <div class="plan-card-meta">
            Media giornaliera: <strong>~${plan.avg_kcal} kcal</strong> • ${plan.days_count} ${plan.days_count === 1 ? "giorno" : "giorni"}
          </div>
        </div>
        <div class="plan-card-actions">
          <button
            type="button"
            class="icon-btn-sm"
            data-duplicate-plan="${plan.id}"
            data-plan-name="${escapeHtml(plan.name)}"
            title="${canDuplicate ? "Duplica scheda" : "Limite massimo di 4 schede raggiunto"}"
            ${canDuplicate ? "" : "disabled"}
          >⧉</button>
          <button type="button" class="icon-btn-sm danger" data-delete-plan="${plan.id}" title="Elimina scheda">🗑</button>
          <span class="chevron-btn" title="Apri scheda">
            <svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round">
              <polyline points="6 9 12 15 18 9"></polyline>
            </svg>
          </span>
        </div>
      </div>
    `
    )
    .join("");
}

/**
 * Apre una scheda e seleziona il giorno attivo.
 * @param {number} planId Id della scheda da aprire.
 * @param {number|null} [preserveDayId=null] Giorno da mantenere selezionato.
 */
async function openPlanWorkspace(planId, preserveDayId = null) {
  try {
    state.activePlan = await apiFetch(`/api/plans/${planId}`);
    state.editingMealItemId = null;

    if (!state.activePlan.days || state.activePlan.days.length === 0) {
      state.activeDayId = null;
    } else if (preserveDayId && state.activePlan.days.some((d) => d.id === preserveDayId)) {
      state.activeDayId = preserveDayId;
    } else {
      state.activeDayId = state.activePlan.days[0].id;
    }

    closeFoodsDrawer();
    renderActivePlanWorkspace();
  } catch (err) {
    showToast(err.message, true);
  }
}

/** Chiude la scheda attiva e torna alla panoramica delle schede. */
function closePlanWorkspace() {
  state.activePlan = null;
  state.activeDayId = null;
  state.editingMealItemId = null;
  closeFoodsDrawer();
  loadPlansOverview();
}

/** Renderizza il workspace della scheda attiva: giorni, riepilogo e pasti. */
function renderActivePlanWorkspace() {
  const plan = state.activePlan;
  if (!plan) return;

  document.getElementById("plansOverviewView").classList.add("hidden");
  document.getElementById("activePlanView").classList.remove("hidden");

  document.getElementById("activePlanTitle").textContent = plan.name;
  document.getElementById("activePlanAvgKcal").textContent = `Media scheda: ~${plan.avg_kcal} kcal/giorno`;

  // Tab dei giorni: il giorno attivo mostra rinomina/duplica, gli altri solo elimina.
  const dayTabsEl = document.getElementById("dayTabsContainer");
  dayTabsEl.innerHTML = plan.days
    .map((day) => {
      const isActive = day.id === state.activeDayId;
      return `
        <div class="day-tab ${isActive ? "active" : ""}" data-select-day="${day.id}">
          <span>${escapeHtml(day.name)}</span>
          ${
            isActive
              ? `<span class="day-tab-action" data-rename-day="${day.id}" data-day-name="${escapeHtml(day.name)}" title="Rinomina giorno">✎</span>
                 <span class="day-tab-action" data-duplicate-day="${day.id}" data-day-name="${escapeHtml(day.name)}" title="Duplica giorno">⧉</span>`
              : ""
          }
          ${
            plan.days.length > 1
              ? `<span class="day-tab-action delete-day-x" data-delete-day="${day.id}" title="Elimina giorno">✕</span>`
              : ""
          }
        </div>
      `;
    })
    .join("");

  const activeDay = plan.days.find((d) => d.id === state.activeDayId);
  const summaryBar = document.getElementById("daySummaryBar");
  const mealsContainer = document.getElementById("mealsContainer");
  const addMealBox = document.getElementById("addMealBox");

  if (!activeDay) {
    summaryBar.classList.add("hidden");
    addMealBox.classList.add("hidden");
    mealsContainer.innerHTML = `<div class="empty-state">Aggiungi un giorno per iniziare a scrivere i tuoi pasti.</div>`;
    return;
  }

  summaryBar.classList.remove("hidden");
  addMealBox.classList.remove("hidden");

  const dayTotals = activeDay.total_macros || activeDay.totals || { kcal: 0, protein: 0, carbs: 0, fats: 0 };
  document.getElementById("summaryDayName").textContent = `Totale ${activeDay.name}:`;
  document.getElementById("summaryKcal").textContent = `${dayTotals.kcal} kcal`;
  document.getElementById("summaryProtein").textContent = `${dayTotals.protein}g`;
  document.getElementById("summaryCarbs").textContent = `${dayTotals.carbs}g`;
  document.getElementById("summaryFats").textContent = `${dayTotals.fats}g`;

  if (!activeDay.meals || activeDay.meals.length === 0) {
    mealsContainer.innerHTML = `<div class="empty-state">Nessun pasto registrato per ${escapeHtml(activeDay.name)}. Aggiungine uno qui sotto!</div>`;
    return;
  }

  const mealsCount = activeDay.meals.length;

  mealsContainer.innerHTML = activeDay.meals
    .map((meal, mealIdx) => {
      const mTotals = meal.total_macros || meal.totals || { kcal: 0, protein: 0, carbs: 0, fats: 0 };
      const itemsCount = meal.items ? meal.items.length : 0;

      const itemsHtml =
        itemsCount > 0
          ? `<ul class="meal-items-list">
              ${meal.items
                .map((item, itemIdx) => {
                  // Riga in modifica inline: quantità e unità modificabili.
                  if (item.id === state.editingMealItemId) {
                    const food = state.allFoods.find((f) => f.id === item.food_id);
                    const canUsePieces = Boolean(food && food.unit_weight_g);
                    return `
                      <li class="meal-item-row">
                        <form class="inline-edit-form" data-inline-edit-form="${item.id}">
                          <span class="bullet-dash">-</span>
                          <span class="inline-food-name">${escapeHtml(item.food_name)}</span>
                          <input
                            type="number"
                            class="inline-qty-input"
                            name="quantity"
                            step="0.1"
                            min="0.1"
                            value="${item.quantity}"
                            required
                          />
                          <select class="inline-unit-select" name="unit_type">
                            <option value="g" ${item.unit_type === "g" ? "selected" : ""}>g</option>
                            <option value="pz" ${item.unit_type === "pz" ? "selected" : ""} ${canUsePieces ? "" : "disabled"}>pz</option>
                          </select>
                          <button type="submit" class="inline-save-btn" title="Salva (Invio)">✓</button>
                          <button type="button" class="icon-btn-sm" data-cancel-inline-edit title="Annulla (Esc)">✕</button>
                        </form>
                      </li>
                    `;
                  }

                  const qtyLabel =
                    item.unit_type === "pz"
                      ? `${item.quantity} ${escapeHtml(item.food_name)} (${item.effective_grams}g)`
                      : `${item.quantity}g ${escapeHtml(item.food_name)}`;

                  return `
                    <li class="meal-item-row">
                      <div class="meal-item-text">
                        <span class="bullet-dash">-</span>
                        <span>${qtyLabel}</span>
                        <span class="item-kcal">— ${item.macros.kcal} kcal</span>
                        <span class="item-submacros">[P: ${item.macros.protein}g | C: ${item.macros.carbs}g | G: ${item.macros.fats}g]</span>
                      </div>
                      <div class="meal-item-actions">
                        <button
                          type="button"
                          class="icon-btn-sm"
                          data-move-item="up"
                          data-meal-id="${meal.id}"
                          data-item-id="${item.id}"
                          title="Sposta su"
                          ${itemIdx === 0 || state.isReordering ? "disabled" : ""}
                        >↑</button>
                        <button
                          type="button"
                          class="icon-btn-sm"
                          data-move-item="down"
                          data-meal-id="${meal.id}"
                          data-item-id="${item.id}"
                          title="Sposta giù"
                          ${itemIdx === itemsCount - 1 || state.isReordering ? "disabled" : ""}
                        >↓</button>
                        <button type="button" class="icon-btn-sm" data-edit-item="${item.id}" title="Modifica quantità">✎</button>
                        <button type="button" class="icon-btn-sm danger" data-remove-item="${item.id}" title="Rimuovi alimento">✕</button>
                      </div>
                    </li>
                  `;
                })
                .join("")}
            </ul>`
          : `<p class="form-hint" style="margin-bottom: 0.75rem;">Nessun alimento inserito in questo pasto.</p>`;

      return `
        <article class="meal-card">
          <div class="meal-header">
            <div class="meal-title-group">
              <span class="meal-emoji">${getMealEmoji(meal.name)}</span>
              <h3 class="meal-title">${escapeHtml(meal.name)}</h3>
            </div>
            <div class="meal-badges">
              <span class="meal-macro-pill">
                ${mTotals.kcal} kcal • P: ${mTotals.protein}g | C: ${mTotals.carbs}g | G: ${mTotals.fats}g
              </span>
              <div class="meal-order-controls">
                <button
                  type="button"
                  class="icon-btn-sm"
                  data-move-meal="up"
                  data-meal-id="${meal.id}"
                  title="Sposta pasto su"
                  ${mealIdx === 0 || state.isReordering ? "disabled" : ""}
                >↑</button>
                <button
                  type="button"
                  class="icon-btn-sm"
                  data-move-meal="down"
                  data-meal-id="${meal.id}"
                  title="Sposta pasto giù"
                  ${mealIdx === mealsCount - 1 || state.isReordering ? "disabled" : ""}
                >↓</button>
                <button type="button" class="icon-btn-sm" data-rename-meal="${meal.id}" data-meal-name="${escapeHtml(meal.name)}" title="Rinomina pasto">✎</button>
                <button type="button" class="icon-btn-sm danger" data-delete-meal="${meal.id}" title="Elimina pasto">🗑</button>
              </div>
            </div>
          </div>

          ${itemsHtml}

          <div class="meal-footer-actions">
            <button type="button" class="add-item-inline-btn" data-open-add-item="${meal.id}" data-meal-name="${escapeHtml(meal.name)}">
              + Aggiungi alimento
            </button>
          </div>
        </article>
      `;
    })
    .join("");

  if (state.editingMealItemId !== null) {
    const qtyInput = mealsContainer.querySelector(".inline-qty-input");
    if (qtyInput) {
      qtyInput.focus();
      qtyInput.select();
    }
  }
}

// =========================================================
// RIORDINO PASTI E ALIMENTI (FRECCE ↑ / ↓)
// =========================================================

/**
 * Sposta un pasto su o giù salvando l'intero ordine sul backend.
 * @param {number} mealId Id del pasto da spostare.
 * @param {"up"|"down"} direction Direzione dello spostamento.
 */
async function moveMeal(mealId, direction) {
  if (!state.activePlan || state.isReordering) return;
  const activeDay = state.activePlan.days.find((d) => d.id === state.activeDayId);
  if (!activeDay) return;

  const ids = activeDay.meals.map((m) => m.id);
  const currentIdx = ids.indexOf(mealId);
  const targetIdx = direction === "up" ? currentIdx - 1 : currentIdx + 1;
  if (currentIdx === -1 || targetIdx < 0 || targetIdx >= ids.length) return;

  [ids[currentIdx], ids[targetIdx]] = [ids[targetIdx], ids[currentIdx]];

  state.isReordering = true;
  try {
    const updatedDay = await apiFetch(`/api/days/${activeDay.id}/meals/reorder`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ meal_ids: ids }),
    });
    if (state.activePlan) {
      const dayIdx = state.activePlan.days.findIndex((d) => d.id === activeDay.id);
      if (dayIdx !== -1) state.activePlan.days[dayIdx] = updatedDay;
    }
  } catch (err) {
    showToast(err.message, true);
  } finally {
    state.isReordering = false;
    renderActivePlanWorkspace();
  }
}

/**
 * Sposta un alimento su o giù dentro un pasto salvando l'ordine sul backend.
 * @param {number} mealId Id del pasto.
 * @param {number} itemId Id della riga pivot da spostare.
 * @param {"up"|"down"} direction Direzione dello spostamento.
 */
async function moveMealItem(mealId, itemId, direction) {
  if (!state.activePlan || state.isReordering) return;
  const activeDay = state.activePlan.days.find((d) => d.id === state.activeDayId);
  if (!activeDay) return;
  const meal = activeDay.meals.find((m) => m.id === mealId);
  if (!meal || !meal.items) return;

  const ids = meal.items.map((item) => item.id);
  const currentIdx = ids.indexOf(itemId);
  const targetIdx = direction === "up" ? currentIdx - 1 : currentIdx + 1;
  if (currentIdx === -1 || targetIdx < 0 || targetIdx >= ids.length) return;

  [ids[currentIdx], ids[targetIdx]] = [ids[targetIdx], ids[currentIdx]];

  state.isReordering = true;
  try {
    const updatedMeal = await apiFetch(`/api/meals/${mealId}/items/reorder`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ item_ids: ids }),
    });
    const mealIdx = activeDay.meals.findIndex((m) => m.id === mealId);
    if (mealIdx !== -1) activeDay.meals[mealIdx] = updatedMeal;
  } catch (err) {
    showToast(err.message, true);
  } finally {
    state.isReordering = false;
    renderActivePlanWorkspace();
  }
}

// =========================================================
// CATALOGO ALIMENTI (SIDEBAR DESTRA)
// =========================================================

/** Carica l'intero catalogo alimenti dal backend. */
async function loadFoodsCatalog() {
  try {
    state.allFoods = await apiFetch("/api/foods");
    renderFoodsCatalog();
  } catch (err) {
    showToast(err.message, true);
  }
}

/** Renderizza il catalogo alimenti applicando il filtro della ricerca. */
function renderFoodsCatalog() {
  const listEl = document.getElementById("foodsCatalogList");
  const query = document.getElementById("foodSearchInput").value.trim().toLowerCase();
  const filteredFoods = query
    ? state.allFoods.filter((f) => f.name.toLowerCase().includes(query))
    : state.allFoods;

  document.getElementById("foodsCountBadge").textContent = state.allFoods.length;

  if (filteredFoods.length === 0) {
    listEl.innerHTML = `<div class="empty-state">Nessun alimento trovato nel database.</div>`;
    return;
  }

  listEl.innerHTML = filteredFoods
    .map(
      (food) => `
      <div class="food-card">
        ${
          food.image_url
            ? `<img class="food-thumb" src="${escapeHtml(food.image_url)}" alt="${escapeHtml(food.name)}" />`
            : `<div class="food-thumb">🥗</div>`
        }
        <div class="food-card-info">
          <div class="food-card-name" title="${escapeHtml(food.name)}">${escapeHtml(food.name)}</div>
          <div class="food-card-kcal">per 100g: <strong>${food.kcal_100g} kcal</strong></div>
          <div class="food-card-macros">P: ${food.protein_100g}g • C: ${food.carbs_100g}g • G: ${food.fats_100g}g</div>
          ${food.unit_weight_g ? `<span class="food-unit-tag">1 pz = ${food.unit_weight_g}g</span>` : ""}
        </div>
        <div class="food-card-actions">
          <button type="button" class="icon-btn-sm" data-edit-food="${food.id}" title="Modifica alimento">✎</button>
          <button type="button" class="icon-btn-sm danger" data-delete-food="${food.id}" title="Elimina alimento">🗑</button>
        </div>
      </div>
    `
    )
    .join("");
}

// =========================================================
// MODALE ALIMENTO (CREAZIONE + MODIFICA)
// =========================================================

/** Apre la modale per creare un nuovo alimento. */
function openCreateFoodModal() {
  state.editingFoodId = null;
  document.getElementById("createFoodForm").reset();
  document.getElementById("foodModalTitle").textContent = "Nuovo Alimento Personalizzato";
  document.getElementById("foodModalSubmitBtn").textContent = "Salva nel Database";
  document.getElementById("imagePreviewBox").classList.add("hidden");
  document.getElementById("removeImageWrapper").classList.add("hidden");
  document.getElementById("createFoodModal").classList.remove("hidden");
}

/**
 * Apre la modale di modifica precompilata con i dati dell'alimento.
 * @param {number} foodId Id dell'alimento da modificare.
 */
function openEditFoodModal(foodId) {
  const food = state.allFoods.find((f) => f.id === foodId);
  if (!food) return;

  state.editingFoodId = food.id;
  document.getElementById("createFoodForm").reset();
  document.getElementById("foodModalTitle").textContent = "Modifica Alimento";
  document.getElementById("foodModalSubmitBtn").textContent = "Salva Modifiche";

  document.getElementById("foodNameInput").value = food.name;
  document.getElementById("foodProteinInput").value = food.protein_100g;
  document.getElementById("foodCarbsInput").value = food.carbs_100g;
  document.getElementById("foodFatsInput").value = food.fats_100g;
  document.getElementById("foodKcalInput").value = food.kcal_100g ?? "";
  document.getElementById("foodUnitWeightInput").value = food.unit_weight_g ?? "";

  const previewBox = document.getElementById("imagePreviewBox");
  const removeWrapper = document.getElementById("removeImageWrapper");
  const removeCheckbox = document.getElementById("removeFoodImageCheckbox");
  removeCheckbox.checked = false;

  if (food.image_url) {
    document.getElementById("imagePreviewImg").src = food.image_url;
    previewBox.classList.remove("hidden");
    removeWrapper.classList.remove("hidden");
  } else {
    previewBox.classList.add("hidden");
    removeWrapper.classList.add("hidden");
  }

  document.getElementById("createFoodModal").classList.remove("hidden");
}

/** Chiude la modale alimento e azzera lo stato di modifica. */
function closeFoodModal() {
  state.editingFoodId = null;
  document.getElementById("createFoodModal").classList.add("hidden");
}

// =========================================================
// MODALE AGGIUNTA ALIMENTO AL PASTO + RICERCA RAPIDA
// =========================================================

/**
 * Filtra il menu a tendina della modale in base alla ricerca rapida.
 * @param {string} [searchQuery=""] Testo digitato nella ricerca.
 */
function populateModalFoodDropdown(searchQuery = "") {
  const dropdown = document.getElementById("selectFoodDropdown");
  const countEl = document.getElementById("modalFoodMatchCount");
  const submitBtn = document.querySelector('#addFoodToMealForm button[type="submit"]');
  const previousFoodId = Number(dropdown.value) || null;

  const trimmed = searchQuery.trim().toLowerCase();
  const filtered = trimmed
    ? state.allFoods.filter((f) => f.name.toLowerCase().includes(trimmed))
    : state.allFoods;

  if (trimmed) {
    countEl.textContent =
      filtered.length === 0
        ? `Nessun alimento trovato per "${searchQuery.trim()}"`
        : `${filtered.length} di ${state.allFoods.length} alimenti`;
  } else {
    countEl.textContent = `${state.allFoods.length} ${state.allFoods.length === 1 ? "alimento disponibile" : "alimenti disponibili"}`;
  }

  if (filtered.length === 0) {
    dropdown.innerHTML = `<option value="">Nessun risultato</option>`;
    dropdown.disabled = true;
    submitBtn.disabled = true;
    document.getElementById("unitHintText").textContent = "";
    document.getElementById("liveMacroPreview").textContent = "Modifica la ricerca per selezionare un alimento.";
    return;
  }

  dropdown.disabled = false;
  submitBtn.disabled = false;
  dropdown.innerHTML = filtered
    .map((f) => `<option value="${f.id}">${escapeHtml(f.name)} (${f.kcal_100g} kcal/100g)</option>`)
    .join("");

  // Mantiene la selezione precedente se è ancora tra i risultati filtrati.
  if (previousFoodId && filtered.some((f) => f.id === previousFoodId)) {
    dropdown.value = String(previousFoodId);
  }
  updateAddFoodModalPreview();
}

/**
 * Apre la modale per aggiungere un alimento a un pasto.
 * @param {number|string} mealId Id del pasto di destinazione.
 * @param {string} mealName Nome del pasto mostrato nel titolo.
 */
function openAddFoodToMealModal(mealId, mealName) {
  if (state.allFoods.length === 0) {
    showToast("Crea prima almeno un alimento nella barra Alimenti a destra.", true);
    return;
  }

  document.getElementById("targetMealIdInput").value = mealId;
  document.getElementById("addFoodModalTitle").textContent = `Aggiungi a: ${mealName}`;
  document.getElementById("itemQuantityInput").value = 100;
  document.getElementById("itemUnitSelect").value = "g";

  const searchInput = document.getElementById("modalFoodSearchInput");
  searchInput.value = "";
  populateModalFoodDropdown("");

  document.getElementById("addFoodToMealModal").classList.remove("hidden");

  // Su desktop il focus va sulla ricerca; su telefono evita di aprire la tastiera.
  if (!mobileMedia.matches) {
    requestAnimationFrame(() => searchInput.focus());
  }
}

/** Aggiorna l'anteprima dei macro in base ad alimento, quantità e unità scelti. */
function updateAddFoodModalPreview() {
  const foodId = Number(document.getElementById("selectFoodDropdown").value);
  const food = state.allFoods.find((f) => f.id === foodId);
  if (!food) return;

  const unitSelect = document.getElementById("itemUnitSelect");
  const pzOption = unitSelect.querySelector('option[value="pz"]');
  const hintEl = document.getElementById("unitHintText");

  if (food.unit_weight_g) {
    pzOption.disabled = false;
    hintEl.textContent = `Peso unitario configurato: 1 pezzo = ${food.unit_weight_g}g`;
  } else {
    pzOption.disabled = true;
    if (unitSelect.value === "pz") unitSelect.value = "g";
    hintEl.textContent = "Questo alimento non ha un peso unitario: inserisci la quantità in grammi.";
  }

  const qty = parseFloat(document.getElementById("itemQuantityInput").value) || 0;
  const effectiveGrams = unitSelect.value === "pz" && food.unit_weight_g ? qty * food.unit_weight_g : qty;
  const factor = effectiveGrams / 100.0;

  const kcal = Math.round(food.kcal_100g * factor);
  const p = (food.protein_100g * factor).toFixed(1);
  const c = (food.carbs_100g * factor).toFixed(1);
  const f = (food.fats_100g * factor).toFixed(1);

  document.getElementById("liveMacroPreview").textContent =
    `Anteprima (${Math.round(effectiveGrams)}g): ${kcal} kcal • P: ${p}g | C: ${c}g | G: ${f}g`;
}

// =========================================================
// EVENT LISTENERS
// =========================================================

document.addEventListener("DOMContentLoaded", () => {
  updateThemeUI(localStorage.getItem("fitrecipe-theme") || "light");
  loadPlansOverview();
  loadFoodsCatalog();

  // Tema chiaro/scuro
  document.getElementById("themeToggleBtn").addEventListener("click", toggleTheme);

  // Torna alla panoramica schede
  document.getElementById("brandHomeBtn").addEventListener("click", closePlanWorkspace);
  document.getElementById("closeActivePlanBtn").addEventListener("click", closePlanWorkspace);

  // Drawer alimenti su mobile, con chiusura da backdrop o resize a desktop
  document.getElementById("toggleFoodsSidebarBtn").addEventListener("click", () => {
    if (!mobileMedia.matches) {
      document.getElementById("foodSearchInput").focus();
      return;
    }
    const isOpen = document.getElementById("foodsSidebar").classList.contains("open");
    if (isOpen) {
      closeFoodsDrawer();
    } else {
      openFoodsDrawer();
    }
  });
  document.getElementById("closeFoodsSidebarBtn").addEventListener("click", closeFoodsDrawer);
  document.getElementById("sidebarBackdrop").addEventListener("click", closeFoodsDrawer);
  mobileMedia.addEventListener("change", (e) => {
    if (!e.matches) closeFoodsDrawer();
  });

  // Ricerca nel catalogo della sidebar
  document.getElementById("foodSearchInput").addEventListener("input", renderFoodsCatalog);

  // Creazione nuova scheda
  document.getElementById("createPlanForm").addEventListener("submit", async (e) => {
    e.preventDefault();
    const input = document.getElementById("newPlanNameInput");
    const name = input.value.trim();
    if (!name) return;

    try {
      const created = await apiFetch("/api/plans", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name }),
      });
      input.value = "";
      showToast("Scheda creata!");
      await openPlanWorkspace(created.id);
    } catch (err) {
      showToast(err.message, true);
    }
  });

  // Click sulle card scheda: duplica, elimina o apri
  document.getElementById("plansAccordionList").addEventListener("click", async (e) => {
    if (e.target.closest("button:disabled")) return;

    const duplicateBtn = e.target.closest("[data-duplicate-plan]");
    if (duplicateBtn) {
      e.stopPropagation();
      const planId = duplicateBtn.dataset.duplicatePlan;
      const suffix = " (Copia)";
      const defaultName = `${duplicateBtn.dataset.planName.slice(0, 100 - suffix.length).trimEnd()}${suffix}`;
      const newName = prompt("Nome della scheda duplicata:", defaultName);
      if (newName === null) return;

      try {
        const copied = await apiFetch(`/api/plans/${planId}/duplicate`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ name: newName.trim() || defaultName }),
        });
        showToast("Scheda duplicata!");
        await openPlanWorkspace(copied.id);
      } catch (err) {
        showToast(err.message, true);
      }
      return;
    }

    const deleteBtn = e.target.closest("[data-delete-plan]");
    if (deleteBtn) {
      e.stopPropagation();
      const planId = deleteBtn.dataset.deletePlan;
      if (!confirm("Eliminare definitivamente questa scheda nutrizionale?")) return;
      try {
        await apiFetch(`/api/plans/${planId}`, { method: "DELETE" });
        showToast("Scheda eliminata");
        loadPlansOverview();
      } catch (err) {
        showToast(err.message, true);
      }
      return;
    }

    const card = e.target.closest("[data-open-plan]");
    if (card) {
      openPlanWorkspace(Number(card.dataset.openPlan));
    }
  });

  // Rinomina scheda attiva
  document.getElementById("renamePlanBtn").addEventListener("click", async () => {
    if (!state.activePlan) return;
    const newName = prompt("Nuovo nome della scheda:", state.activePlan.name);
    if (!newName || !newName.trim()) return;
    try {
      await apiFetch(`/api/plans/${state.activePlan.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name: newName.trim() }),
      });
      await openPlanWorkspace(state.activePlan.id, state.activeDayId);
      showToast("Scheda rinominata");
    } catch (err) {
      showToast(err.message, true);
    }
  });

  // Aggiungi giorno
  document.getElementById("addDayBtn").addEventListener("click", async () => {
    if (!state.activePlan) return;
    const defaultName = `Giorno ${state.activePlan.days.length + 1}`;
    const name = prompt("Nome del nuovo giorno:", defaultName);
    if (name === null) return;

    try {
      const newDay = await apiFetch(`/api/plans/${state.activePlan.id}/days`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name: name.trim() || defaultName }),
      });
      await openPlanWorkspace(state.activePlan.id, newDay.id);
    } catch (err) {
      showToast(err.message, true);
    }
  });

  // Azioni sui tab giorno: duplica, rinomina, elimina, seleziona
  document.getElementById("dayTabsContainer").addEventListener("click", async (e) => {
    const duplicateBtn = e.target.closest("[data-duplicate-day]");
    if (duplicateBtn) {
      e.stopPropagation();
      const dayId = Number(duplicateBtn.dataset.duplicateDay);
      const suffix = " (Copia)";
      const defaultName = `${duplicateBtn.dataset.dayName.slice(0, 80 - suffix.length).trimEnd()}${suffix}`;
      const newName = prompt("Nome del giorno duplicato:", defaultName);
      if (newName === null) return;

      try {
        const copiedDay = await apiFetch(`/api/days/${dayId}/duplicate`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ name: newName.trim() || defaultName }),
        });
        showToast("Giorno duplicato!");
        await openPlanWorkspace(state.activePlan.id, copiedDay.id);
      } catch (err) {
        showToast(err.message, true);
      }
      return;
    }

    const renameBtn = e.target.closest("[data-rename-day]");
    if (renameBtn) {
      e.stopPropagation();
      const dayId = Number(renameBtn.dataset.renameDay);
      const currentName = renameBtn.dataset.dayName;
      const newName = prompt("Nuovo nome del giorno:", currentName);
      if (!newName || !newName.trim()) return;
      try {
        await apiFetch(`/api/days/${dayId}`, {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ name: newName.trim() }),
        });
        await openPlanWorkspace(state.activePlan.id, state.activeDayId);
        showToast("Giorno rinominato");
      } catch (err) {
        showToast(err.message, true);
      }
      return;
    }

    const deleteX = e.target.closest("[data-delete-day]");
    if (deleteX) {
      e.stopPropagation();
      const dayId = Number(deleteX.dataset.deleteDay);
      if (!confirm("Eliminare questo giorno e tutti i suoi pasti?")) return;
      try {
        await apiFetch(`/api/days/${dayId}`, { method: "DELETE" });
        await openPlanWorkspace(state.activePlan.id);
      } catch (err) {
        showToast(err.message, true);
      }
      return;
    }

    const tab = e.target.closest("[data-select-day]");
    if (tab) {
      state.activeDayId = Number(tab.dataset.selectDay);
      state.editingMealItemId = null;
      renderActivePlanWorkspace();
    }
  });

  // Aggiungi pasto da form o chip rapido
  document.getElementById("addMealForm").addEventListener("submit", async (e) => {
    e.preventDefault();
    if (!state.activeDayId || !state.activePlan) return;
    const input = document.getElementById("newMealNameInput");
    const name = input.value.trim();
    if (!name) return;

    try {
      await apiFetch(`/api/days/${state.activeDayId}/meals`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name }),
      });
      input.value = "";
      await openPlanWorkspace(state.activePlan.id, state.activeDayId);
    } catch (err) {
      showToast(err.message, true);
    }
  });

  document.querySelectorAll(".preset-chip").forEach((chip) => {
    chip.addEventListener("click", () => {
      document.getElementById("newMealNameInput").value = chip.dataset.meal;
      document.getElementById("addMealForm").requestSubmit();
    });
  });

  // Azioni dentro i pasti: riordino, modifica inline, aggiungi, rimuovi, rinomina, elimina
  const mealsContainer = document.getElementById("mealsContainer");

  mealsContainer.addEventListener("click", async (e) => {
    if (e.target.closest("button:disabled")) return;

    const moveMealBtn = e.target.closest("[data-move-meal]");
    if (moveMealBtn) {
      await moveMeal(Number(moveMealBtn.dataset.mealId), moveMealBtn.dataset.moveMeal);
      return;
    }

    const moveItemBtn = e.target.closest("[data-move-item]");
    if (moveItemBtn) {
      await moveMealItem(
        Number(moveItemBtn.dataset.mealId),
        Number(moveItemBtn.dataset.itemId),
        moveItemBtn.dataset.moveItem
      );
      return;
    }

    const addItemBtn = e.target.closest("[data-open-add-item]");
    if (addItemBtn) {
      openAddFoodToMealModal(addItemBtn.dataset.openAddItem, addItemBtn.dataset.mealName);
      return;
    }

    const editItemBtn = e.target.closest("[data-edit-item]");
    if (editItemBtn) {
      state.editingMealItemId = Number(editItemBtn.dataset.editItem);
      renderActivePlanWorkspace();
      return;
    }

    if (e.target.closest("[data-cancel-inline-edit]")) {
      state.editingMealItemId = null;
      renderActivePlanWorkspace();
      return;
    }

    const removeItemBtn = e.target.closest("[data-remove-item]");
    if (removeItemBtn) {
      try {
        await apiFetch(`/api/meal-items/${removeItemBtn.dataset.removeItem}`, { method: "DELETE" });
        if (state.activePlan) {
          await openPlanWorkspace(state.activePlan.id, state.activeDayId);
        }
      } catch (err) {
        showToast(err.message, true);
      }
      return;
    }

    const renameMealBtn = e.target.closest("[data-rename-meal]");
    if (renameMealBtn) {
      const mealId = renameMealBtn.dataset.renameMeal;
      const currentName = renameMealBtn.dataset.mealName;
      const newName = prompt("Nuovo nome del pasto:", currentName);
      if (!newName || !newName.trim()) return;
      try {
        await apiFetch(`/api/meals/${mealId}`, {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ name: newName.trim() }),
        });
        if (state.activePlan) {
          await openPlanWorkspace(state.activePlan.id, state.activeDayId);
        }
        showToast("Pasto rinominato");
      } catch (err) {
        showToast(err.message, true);
      }
      return;
    }

    const deleteMealBtn = e.target.closest("[data-delete-meal]");
    if (deleteMealBtn) {
      if (!confirm("Eliminare questo pasto?")) return;
      try {
        await apiFetch(`/api/meals/${deleteMealBtn.dataset.deleteMeal}`, { method: "DELETE" });
        if (state.activePlan) {
          await openPlanWorkspace(state.activePlan.id, state.activeDayId);
        }
      } catch (err) {
        showToast(err.message, true);
      }
    }
  });

  // Salvataggio della modifica inline di una riga pasto
  mealsContainer.addEventListener("submit", async (e) => {
    const form = e.target.closest("[data-inline-edit-form]");
    if (!form) return;
    e.preventDefault();

    const itemId = Number(form.dataset.inlineEditForm);
    const quantity = parseFloat(form.querySelector('[name="quantity"]').value);
    const unit_type = form.querySelector('[name="unit_type"]').value;

    if (!Number.isFinite(quantity) || quantity <= 0) {
      showToast("Inserisci una quantità maggiore di 0", true);
      return;
    }

    try {
      await apiFetch(`/api/meal-items/${itemId}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ quantity, unit_type }),
      });
      if (state.activePlan) {
        await openPlanWorkspace(state.activePlan.id, state.activeDayId);
      }
      showToast("Quantità aggiornata");
    } catch (err) {
      showToast(err.message, true);
    }
  });

  // Modale aggiunta alimento: ricerca rapida e anteprima macro live
  document.getElementById("modalFoodSearchInput").addEventListener("input", (e) => {
    populateModalFoodDropdown(e.target.value);
  });
  document.getElementById("selectFoodDropdown").addEventListener("change", updateAddFoodModalPreview);
  document.getElementById("itemQuantityInput").addEventListener("input", updateAddFoodModalPreview);
  document.getElementById("itemUnitSelect").addEventListener("change", updateAddFoodModalPreview);

  document.getElementById("addFoodToMealForm").addEventListener("submit", async (e) => {
    e.preventDefault();
    const selectedFood = document.getElementById("selectFoodDropdown").value;
    if (!selectedFood) {
      showToast("Seleziona un alimento valido", true);
      return;
    }

    const mealId = document.getElementById("targetMealIdInput").value;
    const food_id = Number(selectedFood);
    const quantity = parseFloat(document.getElementById("itemQuantityInput").value);
    const unit_type = document.getElementById("itemUnitSelect").value;

    if (!Number.isFinite(quantity) || quantity <= 0) {
      showToast("Inserisci una quantità maggiore di 0", true);
      return;
    }

    try {
      await apiFetch(`/api/meals/${mealId}/items`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ food_id, quantity, unit_type }),
      });
      document.getElementById("addFoodToMealModal").classList.add("hidden");
      if (state.activePlan) {
        await openPlanWorkspace(state.activePlan.id, state.activeDayId);
      }
    } catch (err) {
      showToast(err.message, true);
    }
  });

  // Modale alimento: apertura creazione, anteprima foto e rimozione immagine
  document.getElementById("openCreateFoodModalBtn").addEventListener("click", openCreateFoodModal);

  document.getElementById("foodImageInput").addEventListener("change", (e) => {
    const file = e.target.files[0];
    const previewBox = document.getElementById("imagePreviewBox");
    const removeCheckbox = document.getElementById("removeFoodImageCheckbox");

    if (!file) {
      if (state.editingFoodId) {
        const food = state.allFoods.find((f) => f.id === state.editingFoodId);
        if (food && food.image_url && !removeCheckbox.checked) {
          document.getElementById("imagePreviewImg").src = food.image_url;
          previewBox.classList.remove("hidden");
          return;
        }
      }
      previewBox.classList.add("hidden");
      return;
    }

    removeCheckbox.checked = false;
    const reader = new FileReader();
    reader.onload = (ev) => {
      document.getElementById("imagePreviewImg").src = ev.target.result;
      previewBox.classList.remove("hidden");
    };
    reader.readAsDataURL(file);
  });

  document.getElementById("removeFoodImageCheckbox").addEventListener("change", (e) => {
    const fileInput = document.getElementById("foodImageInput");
    const previewBox = document.getElementById("imagePreviewBox");
    if (e.target.checked && !fileInput.files.length) {
      previewBox.classList.add("hidden");
    } else if (!e.target.checked && state.editingFoodId && !fileInput.files.length) {
      const food = state.allFoods.find((f) => f.id === state.editingFoodId);
      if (food && food.image_url) {
        document.getElementById("imagePreviewImg").src = food.image_url;
        previewBox.classList.remove("hidden");
      }
    }
  });

  document.getElementById("createFoodForm").addEventListener("submit", async (e) => {
    e.preventDefault();
    const formData = new FormData(e.target);
    const isEditing = state.editingFoodId !== null;
    const url = isEditing ? `/api/foods/${state.editingFoodId}` : "/api/foods";
    const method = isEditing ? "PATCH" : "POST";

    try {
      await apiFetch(url, { method, body: formData });
      closeFoodModal();
      showToast(isEditing ? "Alimento aggiornato!" : "Alimento salvato nel catalogo!");
      await loadFoodsCatalog();
      if (isEditing && state.activePlan) {
        await openPlanWorkspace(state.activePlan.id, state.activeDayId);
      }
    } catch (err) {
      showToast(err.message, true);
    }
  });

  // Catalogo alimenti: modifica ed eliminazione
  document.getElementById("foodsCatalogList").addEventListener("click", async (e) => {
    const editBtn = e.target.closest("[data-edit-food]");
    if (editBtn) {
      openEditFoodModal(Number(editBtn.dataset.editFood));
      return;
    }

    const deleteBtn = e.target.closest("[data-delete-food]");
    if (!deleteBtn) return;
    if (!confirm("Eliminare questo alimento dal catalogo? Verrà rimosso anche dai pasti che lo contengono.")) return;

    try {
      await apiFetch(`/api/foods/${deleteBtn.dataset.deleteFood}`, { method: "DELETE" });
      showToast("Alimento eliminato");
      await loadFoodsCatalog();
      if (state.activePlan) {
        await openPlanWorkspace(state.activePlan.id, state.activeDayId);
      }
    } catch (err) {
      showToast(err.message, true);
    }
  });

  // Chiusura modali tramite pulsanti, backdrop e tasto Escape
  document.querySelectorAll("[data-close-modal]").forEach((btn) => {
    btn.addEventListener("click", () => {
      if (btn.dataset.closeModal === "createFoodModal") {
        closeFoodModal();
      } else {
        document.getElementById(btn.dataset.closeModal).classList.add("hidden");
      }
    });
  });

  document.addEventListener("keydown", (e) => {
    if (e.key !== "Escape") return;

    const addModal = document.getElementById("addFoodToMealModal");
    const foodModal = document.getElementById("createFoodModal");

    if (!addModal.classList.contains("hidden")) {
      addModal.classList.add("hidden");
    } else if (!foodModal.classList.contains("hidden")) {
      closeFoodModal();
    } else if (state.editingMealItemId !== null) {
      state.editingMealItemId = null;
      renderActivePlanWorkspace();
    } else if (document.getElementById("foodsSidebar").classList.contains("open")) {
      closeFoodsDrawer();
    }
  });
});
