(() => {
  'use strict';
  const core = window.ReportPreferenceCore, key = 'uca-report-preferences-v1';
  const fieldset = document.getElementById('reportChoices');
  const frame = document.getElementById('mapFrame');
  let value = read();
  function read() { try { return core.normalize(JSON.parse(localStorage.getItem(key))); } catch (_) { return core.normalize(); } }
  const source = entry => entry.kind === 'Live Amtrak' ? 'amtrak' : 'heritage';
  window.ReportPreferences = {
    get: () => ({ ...value }),
    allows: entry => core.allows(value, source(entry), entry.railroad),
    notifies: entry => value.enabled && core.allows(value, source(entry), entry.railroad),
  };
  function apply() {
    fieldset.querySelectorAll('[data-report-setting]').forEach(input => { input.checked = value[input.dataset.reportSetting]; });
    document.documentElement.toggleAttribute('data-notifications-off', !value.enabled);
    for (const id of ['heritageAlert', 'favoriteUnitAlert', 'cameraApproachAlert']) document.getElementById(id).hidden = true;
    frame.contentWindow?.postMessage({ type: 'mohawk-report-preferences', value }, location.origin);
    document.dispatchEvent(new CustomEvent('report-preferences-change', { detail: { ...value } }));
  }
  fieldset.addEventListener('change', event => {
    event.stopPropagation();
    const input = event.target.closest('[data-report-setting]');
    if (!input) return;
    value = { ...value, [input.dataset.reportSetting]: input.checked };
    try { localStorage.setItem(key, JSON.stringify(value)); document.getElementById('reportChoicesStatus').textContent = 'Report choices saved on this device.'; }
    catch (_) { document.getElementById('reportChoicesStatus').textContent = 'Choices apply for this visit; saving is blocked in this browser.'; }
    apply();
  });
  document.getElementById('resetPreferences').addEventListener('click', () => {
    value = core.normalize();
    try { localStorage.setItem(key, JSON.stringify(value)); } catch (_) {}
    apply();
  });
  frame.addEventListener('load', apply);
  addEventListener('storage', event => { if (event.key === key || event.key === null) { value = read(); apply(); } });
  addEventListener('message', event => { if (event.source === frame.contentWindow && event.origin === location.origin && event.data?.type === 'mohawk-map-ready') apply(); });
  apply();
})();
