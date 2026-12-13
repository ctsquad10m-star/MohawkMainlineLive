(() => {
  'use strict';

  const defaults = { theme: 'dark', accent: '#65bcff', snow: true, reduced: false, alerts: true, favoriteAlerts: true };
  const updateVisibility = () => document.documentElement.toggleAttribute('data-page-hidden', document.hidden);
  document.addEventListener('visibilitychange', updateVisibility);
  updateVisibility();

  const storageKey = 'mohawk-app-preferences-v1';
  const root = document.documentElement;
  const form = document.getElementById('appPreferences');
  const status = document.getElementById('preferencesStatus');
  const frame = document.getElementById('mapFrame');
  const snow = document.getElementById('winterSnow');
  const alert = document.getElementById('heritageAlert');
  const alertText = document.getElementById('heritageAlertText');
  const systemTheme = matchMedia('(prefers-color-scheme: light)');
  const systemMotion = matchMedia('(prefers-reduced-motion: reduce)');
  const mapOrigin = location.origin === 'null' ? '*' : location.origin;
  const controls = form.elements;
  const seenReports = new Set();
  let haveReportBaseline = false;

  function readPreferences() {
    try {
      const saved = JSON.parse(localStorage.getItem(storageKey)) || {};
      return {
        theme: ['dark', 'light', 'system'].includes(saved.theme) ? saved.theme : defaults.theme,
        accent: /^#[0-9a-f]{6}$/i.test(saved.accent) ? saved.accent : defaults.accent,
        snow: typeof saved.snow === 'boolean' ? saved.snow : defaults.snow,
        reduced: saved.reduced === true,
        alerts: typeof saved.alerts === 'boolean' ? saved.alerts : defaults.alerts,
        favoriteAlerts: typeof saved.favoriteAlerts === 'boolean' ? saved.favoriteAlerts : defaults.favoriteAlerts,
      };
    } catch {
      status.textContent = 'Saved preferences are unavailable in this browser.';
      return { ...defaults };
    }
  }
  let preferences = readPreferences();

  function syncMap() {
    frame.contentWindow?.postMessage({
      type: 'mohawk-appearance',
      theme: root.dataset.theme,
      reduced: preferences.reduced || systemMotion.matches,
    }, mapOrigin);
  }

  function applyPreferences() {
    root.dataset.theme = preferences.theme === 'system' ? (systemTheme.matches ? 'light' : 'dark') : preferences.theme;
    root.toggleAttribute('data-reduced-effects', preferences.reduced || systemMotion.matches);
    root.style.setProperty('--app-accent', preferences.accent);
    root.toggleAttribute('data-custom-accent', preferences.accent.toLowerCase() !== defaults.accent);
    snow.hidden = !preferences.snow;
    if (preferences.snow && !snow.childElementCount) {
      for (let i = 0; i < 46; i++) {
        const flake = document.createElement('span');
        const depth = Math.random();
        const duration = 19 - depth * 10 + Math.random() * 4;
        flake.style.setProperty('--x', `${Math.random() * 100}%`);
        flake.style.setProperty('--y', `${Math.random() * 100}%`);
        flake.style.setProperty('--size', `${1.5 + depth * 4.5}px`);
        flake.style.setProperty('--opacity', 0.35 + depth * 0.45);
        flake.style.setProperty('--duration', `${duration}s`);
        flake.style.setProperty('--delay', `-${Math.random() * duration}s`);
        flake.style.setProperty('--drift', `${(5 + Math.random() * 22) * (i % 2 ? 1 : -1)}px`);
        flake.style.setProperty('--sway', `${2.5 + Math.random() * 4}s`);
        snow.append(flake);
      }
    }
    if (!preferences.alerts) dismissAlert();
    document.dispatchEvent(new CustomEvent('mohawk-preferences-change', { detail: { ...preferences } }));
    syncMap();
  }

  function updateControls() {
    controls.theme.value = preferences.theme;
    controls.accent.value = preferences.accent;
    for (const key of ['snow', 'reduced', 'alerts', 'favoriteAlerts']) controls[key].checked = preferences[key];
  }

  function savePreferences() {
    try {
      localStorage.setItem(storageKey, JSON.stringify(preferences));
      status.textContent = 'Preferences saved in this browser.';
    } catch {
      status.textContent = 'Preferences apply for this visit. This browser blocked saving.';
    }
    applyPreferences();
  }

  function dismissAlert() {
    alert.hidden = true;
    alertText.textContent = '';
  }

  form.addEventListener('submit', event => event.preventDefault());
  form.addEventListener('change', () => {
    preferences = {
      theme: controls.theme.value, accent: controls.accent.value,
      snow: controls.snow.checked, reduced: controls.reduced.checked, alerts: controls.alerts.checked,
      favoriteAlerts: controls.favoriteAlerts.checked,
    };
    savePreferences();
  });
  document.getElementById('resetPreferences').addEventListener('click', () => {
    preferences = { ...defaults };
    updateControls();
    savePreferences();
  });
  document.getElementById('dismissHeritageAlert').addEventListener('click', dismissAlert);
  alert.querySelector('a').addEventListener('click', dismissAlert);
  frame.addEventListener('load', syncMap);
  systemTheme.addEventListener('change', applyPreferences);
  systemMotion.addEventListener('change', applyPreferences);

  addEventListener('message', event => {
    if (event.source !== frame.contentWindow || event.origin !== location.origin) return;
    const data = event.data;
    if (data?.type === 'mohawk-map-ready') syncMap();
    if (data?.type !== 'mohawk-train-directory' || !data.heritageReady || !Array.isArray(data.trains)) return;
    const fresh = [];
    for (const entry of data.trains) {
      if (entry.kind !== 'Heritage Units sighting' || seenReports.has(entry.id)) continue;
      seenReports.add(entry.id);
      if (!window.TrainFavorites?.handlesAlert(entry)) fresh.push(entry);
    }
    if (preferences.alerts && haveReportBaseline && fresh.length) {
      alert.hidden = false;
      alertText.textContent = fresh.length === 1
        ? `New Heritage Units report: ${fresh[0].title} near ${fresh[0].subtitle}.`
        : `${fresh.length} new Heritage Units reports. Latest update includes ${fresh[0].title}.`;
    }
    haveReportBaseline = true;
  });
  document.addEventListener('app-page-change', event => {
    root.dataset.appPage = event.detail;
  });
  updateControls();
  applyPreferences();
})();
