(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.ReportPreferenceCore = api;
})(typeof globalThis === 'object' ? globalThis : this, () => {
  'use strict';
  const bits = { enabled: 1, amtrak: 2, heritage: 4, CSX: 8, BNSF: 16, NYSW: 32, AMTRAK: 64 };
  function normalize(value = {}) { return Object.fromEntries(Object.keys(bits).map(key => [key, value?.[key] !== false])); }
  function mask(value) { const prefs = normalize(value); return Object.entries(bits).reduce((total, [key, bit]) => total + (prefs[key] ? bit : 0), 0); }
  function allows(value, source, railroad) { const prefs = normalize(value); return Boolean(prefs[source] && prefs[railroad]); }
  function filters(source, railroad) {
    const required = bits.enabled | bits[source] | bits[railroad];
    const values = Array.from({ length: 128 }, (_, i) => i).filter(value => (value & required) === required);
    return [{ field: 'tag', key: 'uca_reports_v1', relation: 'in_array', value: values.join(',') }];
  }
  return { bits, normalize, mask, allows, filters };
});
