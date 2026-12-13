(() => {
  'use strict';
  const core = window.LocomotiveFavorites;
  const byId = id => document.getElementById(id);
  const storageKey = 'mohawk-favorite-locomotives-v1';
  const status = byId('favoriteStatus');
  const frame = byId('mapFrame');
  const watcher = core.createWatcher();
  const alert = byId('favoriteUnitAlert');
  let units = readUnits();
  let entries = [], ready = false, newReports = new Set();
  let enabled = true, onlyFavorites = false;
  let suppressNextDirectory = false;
  document.addEventListener('report-preferences-change', () => { suppressNextDirectory = true; alert.hidden = true; });
  try { enabled = JSON.parse(localStorage.getItem('mohawk-app-preferences-v1'))?.favoriteAlerts !== false; } catch (_) { /* Defaults apply. */ }

  function readUnits() {
    try {
      const saved = JSON.parse(localStorage.getItem(storageKey));
      return new Set(Array.isArray(saved) ? saved.map(core.unitKey).filter(Boolean).slice(0, 100) : []);
    } catch (_) { return new Set(); }
  }
  function syncMap() {
    frame.contentWindow?.postMessage({ type: 'mohawk-favorite-units', units: [...units], newReports: [...newReports] }, location.origin);
  }
  function updateControls() {
    const filter = byId('favoriteTrains');
    filter.textContent = `★ Favorite trains (${units.size})`;
    filter.setAttribute('aria-pressed', String(onlyFavorites));
    const list = byId('favoriteUnitList');
    list.replaceChildren();
    for (const unit of units) {
      const item = document.createElement('li');
      const name = document.createElement('span');
      name.textContent = core.unitLabel(unit);
      const button = document.createElement('button');
      button.type = 'button'; button.dataset.removeUnit = unit;
      button.textContent = 'Unfollow';
      button.setAttribute('aria-label', `Unfollow ${core.unitLabel(unit)}`);
      item.append(name, button); list.append(item);
    }
    byId('favoriteEmpty').hidden = units.size > 0;
  }
  function changed() {
    updateControls(); syncMap();
    document.dispatchEvent(new CustomEvent('favorite-locomotives-change'));
  }
  function save() {
    try {
      localStorage.setItem(storageKey, JSON.stringify([...units]));
      status.textContent = 'Favorites saved in this browser.';
    } catch (_) { status.textContent = 'Favorites apply for this visit. This browser blocked saving.'; }
  }
  function toggle(value) {
    const unit = core.unitKey(value);
    if (!unit) return false;
    if (units.has(unit)) {
      units.delete(unit);
      newReports = new Set([...newReports].filter(id => !entries.some(entry => entry.id === id && core.entryKey(entry) === unit)));
      alert.hidden = true;
    } else {
      if (units.size >= 100) { status.textContent = 'You can follow up to 100 locomotives.'; return false; }
      units.add(unit);
    }
    save(); changed(); return true;
  }
  window.TrainFavorites = {
    key: core.entryKey,
    isFavorite: entry => units.has(core.entryKey(entry)),
    isNew: entry => units.has(core.entryKey(entry)) && newReports.has(entry.id),
    onlyFavorites: () => onlyFavorites,
    handlesAlert: entry => enabled && units.has(core.entryKey(entry)) && entry.favoriteAlertEligible === true,
    toggle,
  };
  byId('favoriteTrains').addEventListener('click', () => { onlyFavorites = !onlyFavorites; changed(); });
  byId('favoriteUnitForm').addEventListener('submit', event => {
    event.preventDefault();
    const input = byId('favoriteUnitInput');
    const unit = core.unitKey(input.value);
    if (!unit) { status.textContent = 'Enter a railroad and locomotive number, for example CSX 1976, AMTK 145, NYSW 3010, or BNSF 537.'; return; }
    if (units.has(unit)) { status.textContent = `You already follow ${core.unitLabel(unit)}.`; return; }
    if (toggle(unit)) input.value = '';
  });
  byId('favoriteUnitList').addEventListener('click', event => {
    const button = event.target.closest('button[data-remove-unit]');
    if (!button) return;
    const next = button.parentElement.nextElementSibling?.querySelector('button') || button.parentElement.previousElementSibling?.querySelector('button');
    const nextUnit = next?.dataset.removeUnit;
    toggle(button.dataset.removeUnit);
    ([...byId('favoriteUnitList').querySelectorAll('button')].find(item => item.dataset.removeUnit === nextUnit) || byId('favoriteUnitInput')).focus({ preventScroll: true });
  });
  byId('dismissFavoriteAlert').addEventListener('click', () => { alert.hidden = true; });
  byId('viewFavoriteTrains').addEventListener('click', () => {
    alert.hidden = true; onlyFavorites = true; changed(); location.hash = 'trains';
  });
  addEventListener('message', event => {
    if (event.source !== frame.contentWindow || event.origin !== location.origin) return;
    if (event.data?.type === 'mohawk-map-ready') syncMap();
    if (event.data?.type !== 'mohawk-train-directory' || !Array.isArray(event.data.trains)) return;
    entries = event.data.trains; ready = event.data.heritageReady === true;
    const result = watcher.update(entries, units, ready, enabled && !suppressNextDirectory && window.ReportPreferences?.get().enabled !== false);
    suppressNextDirectory = false;
    result.alerts = result.alerts.filter(entry => window.ReportPreferences?.notifies(entry) !== false);
    const next = new Set(result.newReports);
    const highlightsChanged = next.size !== newReports.size || [...next].some(id => !newReports.has(id));
    newReports = next;
    if (result.alerts.length) {
      const latest = result.alerts.slice().sort((a, b) => b.reportedAt - a.reportedAt)[0];
      const direction = latest.details?.find(([label]) => label === 'Direction')?.[1];
      byId('favoriteUnitAlertText').textContent = `${result.alerts.length > 1 ? `${result.alerts.length} new favorite-unit reports. Latest: ` : 'New favorite-unit report: '}${core.unitLabel(core.entryKey(latest))} near ${latest.subtitle}${direction ? ` · ${direction}` : ''}. Reported ${new Date(latest.reportedAt).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })}.`;
      alert.hidden = false;
    }
    if (highlightsChanged) changed();
  });
  document.addEventListener('mohawk-preferences-change', event => {
    enabled = event.detail.favoriteAlerts;
    if (!enabled) alert.hidden = true;
  });
  addEventListener('storage', event => {
    if (event.key !== storageKey && event.key !== null) return;
    units = readUnits(); alert.hidden = true; changed();
  });
  frame.addEventListener('load', syncMap);
  updateControls(); syncMap();
})();
