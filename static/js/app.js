/**
 * FitRecipe — Logica frontend della dashboard.
 *
 * Gestisce lo stato di schede, giorni e pasti, il catalogo alimenti,
 * le chiamate alle API Flask, il tema chiaro/scuro e le interazioni UI.
 */

/**
 * Stato applicativo condiviso tra le funzioni di rendering.
 * @type {{plans: Array, activePlan: Object|null, activeDayId: number|null, foods: Array}}
 */
const state = {
  plans: [],
  activePlan: null,
  activeDayId: null,
  foods: [],
};

// =========================================================
// UTILITÀ E TEMA CHIARO / SCURO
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
 * Aggiorna il tema visivo e salva la preferenza in localStorage.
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

/**
 * Inverte il tema corrente tra chiaro e scuro.
 */
function toggleTheme() {
  const current = document.documentElement.getAttribute("data-theme") || "light";
  updateThemeUI(current === "light" ? "dark" : "light");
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
/**
 * Carica l'elenco delle schede dal backend e aggiorna la panoramica.
 */
async function loadPlansOverview() {
  try {
    state.plans = await apiFetch("/api/plans");
    renderPlansOverview();
  } catch (err) {
    showToast(err.message, true);
  }
}

/**
 * Renderizza la lista delle schede e mostra/nasconde il form di creazione.
 */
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
    if (!state.activePlan.days || state.activePlan.days.length === 0) {
      state.activeDayId = null;
    } else if (preserveDayId && state.activePlan.days.some((d) => d.id === preserveDayId)) {
      state.activeDayId = preserveDayId;
    } else {
      state.activeDayId = state.activePlan.days[0].id;
    }
    renderActivePlanWorkspace();
  } catch (err) {
    showToast(err.message, true);
  }
}

/**
 * Chiude la scheda attiva e torna alla panoramica delle schede.
 */
function closePlanWorkspace() {
  state.activePlan = null;
  state.activeDayId = null;
  loadPlansOverview();
}

/**
 * Renderizza il workspace della scheda attiva: giorni, riepilogo e pasti.
 */
function renderActivePlanWorkspace() {
  const plan = state.activePlan;
  if (!plan) return;

  // Isola completamente la scheda aperta nascondendo l'elenco delle altre
  document.getElementById("plansOverviewView").classList.add("hidden");
  document.getElementById("activePlanView").classList.remove("hidden");

  document.getElementById("activePlanTitle").textContent = plan.name;
  document.getElementById("activePlanAvgKcal").textContent = `Media scheda: ~${plan.avg_kcal} kcal/giorno`;

  // Render Tab Giorni
  const dayTabsEl = document.getElementById("dayTabsContainer");
  dayTabsEl.innerHTML = plan.days
    .map(
      (day) => `
      <div class="day-tab ${day.id === state.activeDayId ? "active" : ""}" data-select-day="${day.id}">
        <span>${escapeHtml(day.name)}</span>
        ${
          plan.days.length > 1
            ? `<span class="delete-day-x" data-delete-day="${day.id}" title="Elimina giorno">✕</span>`
            : ""
        }
      </div>
    `
    )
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

  mealsContainer.innerHTML = activeDay.meals
    .map((meal) => {
      const mTotals = meal.total_macros || meal.totals || { kcal: 0, protein: 0, carbs: 0, fats: 0 };
      const itemsHtml =
        meal.items && meal.items.length > 0
          ? `<ul class="meal-items-list">
              ${meal.items
                .map((item) => {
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
                      <button type="button" class="icon-btn-sm danger" data-remove-item="${item.id}" title="Rimuovi alimento">✕</button>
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
              <button type="button" class="icon-btn-sm danger" data-delete-meal="${meal.id}" title="Elimina pasto">🗑</button>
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
}

// =========================================================
// CATALOGO ALIMENTI (SIDEBAR DESTRA)
// =========================================================
/**
 * Carica il catalogo alimenti, eventualmente filtrato per nome.
 * @param {string} [searchQuery=""] Testo di ricerca.
 */
async function loadFoodsCatalog(searchQuery = "") {
  try {
    const url = searchQuery ? `/api/foods?q=${encodeURIComponent(searchQuery)}` : "/api/foods";
    state.foods = await apiFetch(url);
    renderFoodsCatalog();
  } catch (err) {
    showToast(err.message, true);
  }
}

/**
 * Renderizza le card degli alimenti nella sidebar destra.
 */
function renderFoodsCatalog() {
  const listEl = document.getElementById("foodsCatalogList");
  document.getElementById("foodsCountBadge").textContent = state.foods.length;

  if (state.foods.length === 0) {
    listEl.innerHTML = `<div class="empty-state">Nessun alimento trovato nel database.</div>`;
    return;
  }

  listEl.innerHTML = state.foods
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
        <button type="button" class="icon-btn-sm danger" data-delete-food="${food.id}" title="Elimina alimento">🗑</button>
      </div>
    `
    )
    .join("");
}

// =========================================================
// MODALE AGGIUNTA ALIMENTO AL PASTO & ANTEPRIMA MACRO LIVE
// =========================================================
/**
 * Apre la modale per aggiungere un alimento a un pasto.
 * @param {number|string} mealId Id del pasto di destinazione.
 * @param {string} mealName Nome del pasto mostrato nel titolo.
 */
function openAddFoodToMealModal(mealId, mealName) {
  if (state.foods.length === 0) {
    showToast("Crea prima almeno un alimento nella barra Alimenti a destra.", true);
    return;
  }

  document.getElementById("targetMealIdInput").value = mealId;
  document.getElementById("addFoodModalTitle").textContent = `Aggiungi a: ${mealName}`;

  const dropdown = document.getElementById("selectFoodDropdown");
  dropdown.innerHTML = state.foods
    .map((f) => `<option value="${f.id}">${escapeHtml(f.name)} (${f.kcal_100g} kcal/100g)</option>`)
    .join("");

  document.getElementById("itemQuantityInput").value = 100;
  document.getElementById("itemUnitSelect").value = "g";
  updateAddFoodModalPreview();

  document.getElementById("addFoodToMealModal").classList.remove("hidden");
}

/**
 * Aggiorna l'anteprima dei macro in base ad alimento, quantità e unità scelti.
 */
function updateAddFoodModalPreview() {
  const foodId = Number(document.getElementById("selectFoodDropdown").value);
  const food = state.foods.find((f) => f.id === foodId);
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

  // Switch Tema Chiaro/Scuro
  document.getElementById("themeToggleBtn").addEventListener("click", toggleTheme);

  // Torna alla home cliccando sul logo
  document.getElementById("brandHomeBtn").addEventListener("click", closePlanWorkspace);
  document.getElementById("closeActivePlanBtn").addEventListener("click", closePlanWorkspace);

  // Sidebar Alimenti su mobile
  document.getElementById("toggleFoodsSidebarBtn").addEventListener("click", () => {
    document.getElementById("foodsSidebar").classList.toggle("open");
  });
  document.getElementById("closeFoodsSidebarBtn").addEventListener("click", () => {
    document.getElementById("foodsSidebar").classList.remove("open");
  });

  // Ricerca alimenti
  document.getElementById("foodSearchInput").addEventListener("input", (e) => {
    loadFoodsCatalog(e.target.value.trim());
  });

  // Crea nuova scheda nutrizionale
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

  // Delegazione click su elenco schede (apri / elimina)
  document.getElementById("plansAccordionList").addEventListener("click", async (e) => {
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
      openPlanWorkspace(state.activePlan.id, state.activeDayId);
    } catch (err) {
      showToast(err.message, true);
    }
  });

  // Aggiungi Giorno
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

  // Selezione / Eliminazione Tab Giorno
  document.getElementById("dayTabsContainer").addEventListener("click", async (e) => {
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
      renderActivePlanWorkspace();
    }
  });

  // Aggiungi Pasto (form + chip rapidi)
  document.getElementById("addMealForm").addEventListener("submit", async (e) => {
    e.preventDefault();
    if (!state.activeDayId) return;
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

  // Azioni dentro i Pasti (apri modale aggiungi alimento, rimuovi alimento, elimina pasto)
  document.getElementById("mealsContainer").addEventListener("click", async (e) => {
    const addItemBtn = e.target.closest("[data-open-add-item]");
    if (addItemBtn) {
      openAddFoodToMealModal(addItemBtn.dataset.openAddItem, addItemBtn.dataset.mealName);
      return;
    }

    const removeItemBtn = e.target.closest("[data-remove-item]");
    if (removeItemBtn) {
      try {
        await apiFetch(`/api/meal-items/${removeItemBtn.dataset.removeItem}`, { method: "DELETE" });
        await openPlanWorkspace(state.activePlan.id, state.activeDayId);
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
        await openPlanWorkspace(state.activePlan.id, state.activeDayId);
      } catch (err) {
        showToast(err.message, true);
      }
    }
  });

  // Modale: aggiungi alimento al pasto
  document.getElementById("selectFoodDropdown").addEventListener("change", updateAddFoodModalPreview);
  document.getElementById("itemQuantityInput").addEventListener("input", updateAddFoodModalPreview);
  document.getElementById("itemUnitSelect").addEventListener("change", updateAddFoodModalPreview);

  document.getElementById("addFoodToMealForm").addEventListener("submit", async (e) => {
    e.preventDefault();
    const mealId = document.getElementById("targetMealIdInput").value;
    const food_id = Number(document.getElementById("selectFoodDropdown").value);
    const quantity = parseFloat(document.getElementById("itemQuantityInput").value);
    const unit_type = document.getElementById("itemUnitSelect").value;

    try {
      await apiFetch(`/api/meals/${mealId}/items`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ food_id, quantity, unit_type }),
      });
      document.getElementById("addFoodToMealModal").classList.add("hidden");
      await openPlanWorkspace(state.activePlan.id, state.activeDayId);
    } catch (err) {
      showToast(err.message, true);
    }
  });

  // Modale: crea alimento personalizzato con foto
  document.getElementById("openCreateFoodModalBtn").addEventListener("click", () => {
    document.getElementById("createFoodForm").reset();
    document.getElementById("imagePreviewBox").classList.add("hidden");
    document.getElementById("createFoodModal").classList.remove("hidden");
  });

  document.getElementById("foodImageInput").addEventListener("change", (e) => {
    const file = e.target.files[0];
    const previewBox = document.getElementById("imagePreviewBox");
    if (!file) {
      previewBox.classList.add("hidden");
      return;
    }
    const reader = new FileReader();
    reader.onload = (ev) => {
      document.getElementById("imagePreviewImg").src = ev.target.result;
      previewBox.classList.remove("hidden");
    };
    reader.readAsDataURL(file);
  });

  document.getElementById("createFoodForm").addEventListener("submit", async (e) => {
    e.preventDefault();
    const formData = new FormData(e.target);

    try {
      await apiFetch("/api/foods", {
        method: "POST",
        body: formData,
      });
      document.getElementById("createFoodModal").classList.add("hidden");
      showToast("Alimento salvato nel catalogo!");
      loadFoodsCatalog(document.getElementById("foodSearchInput").value.trim());
    } catch (err) {
      showToast(err.message, true);
    }
  });

  // Elimina alimento dal catalogo
  document.getElementById("foodsCatalogList").addEventListener("click", async (e) => {
    const deleteBtn = e.target.closest("[data-delete-food]");
    if (!deleteBtn) return;
    if (!confirm("Eliminare questo alimento dal catalogo? Verrà rimosso anche dai pasti che lo contengono.")) return;

    try {
      await apiFetch(`/api/foods/${deleteBtn.dataset.deleteFood}`, { method: "DELETE" });
      showToast("Alimento eliminato");
      await loadFoodsCatalog(document.getElementById("foodSearchInput").value.trim());
      if (state.activePlan) {
        await openPlanWorkspace(state.activePlan.id, state.activeDayId);
      }
    } catch (err) {
      showToast(err.message, true);
    }
  });

  // Chiusura modali
  document.querySelectorAll("[data-close-modal]").forEach((btn) => {
    btn.addEventListener("click", () => {
      document.getElementById(btn.dataset.closeModal).classList.add("hidden");
    });
  });
});
