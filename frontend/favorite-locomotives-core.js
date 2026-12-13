(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.LocomotiveFavorites = api;
})(typeof globalThis === 'object' ? globalThis : this, () => {
  'use strict';
  const aliases = { CSXT: 'CSX', CSX: 'CSX', 'NYS&W': 'NYSW', NYSW: 'NYSW', AMTRAK: 'AMTK', AMTK: 'AMTK', BNSF: 'BNSF' };
  function unitKey(value) {
    const match = String(value ?? '').trim().toUpperCase().match(/^(CSXT|CSX|NYS&W|NYSW|AMTRAK|AMTK|BNSF)[\s#-]*(\d{1,6})(?=$|[\s:()\-–—])/);
    return match ? aliases[match[1]] + Number(match[2]) : null;
  }
  const unitLabel = key => String(key).replace(/(\D+)(\d+)$/, '$1 $2');
  const entryKey = entry => entry?.kind === 'Heritage Units sighting' ? unitKey(entry.title) : null;
  const mainSubdivisions = new Set(['ERIE WEST', 'BUFFALO TERMINAL', 'ROCHESTER', 'SYRACUSE TERMINAL', 'MOHAWK', 'SELKIRK', 'CASTLETON', 'CATLETON', 'RIVER', 'BERGEN', 'NORTHERN BRANCH', 'PASSAIC AND HARSIMUS', 'PASSAIC AND HARSIMUS LINE']);
  function mainRouteFeature(properties = {}) {
    return ['NY', 'NJ', 'PA'].includes(properties.STATEAB) && ['CSXT', 'CSAO'].includes(properties.RROWNER1) && mainSubdivisions.has(properties.SUBDIV);
  }
  function withinRouteEnds(lat, lon) {
    // Approximately one mile of tolerance at North East PA and the South Kearny terminal.
    return Number.isFinite(lat) && Number.isFinite(lon) && lon >= -79.86 && lat >= 40.72 && (lat >= 40.76 || lon >= -74.14);
  }
  function createWatcher() {
    let baseline = false;
    const seen = new Set();
    const highlighted = new Map();
    return {
      update(entries, units, ready, enabled = true, now = Date.now()) {
        const alerts = [];
        const favorites = new Set(units);
        for (const [id, value] of highlighted) if (now - value.at > 600_000 || !favorites.has(value.unit)) highlighted.delete(id);
        if (!ready) return { alerts, newReports: [...highlighted.keys()] };
        for (const entry of entries) {
          const unit = entryKey(entry);
          if (!unit) continue;
          const token = JSON.stringify([unit, entry.id, entry.reportedAt]);
          if (seen.has(token)) continue;
          seen.add(token);
          const age = now - entry.reportedAt;
          const fresh = Number.isFinite(entry.reportedAt) && age >= -300_000 && age <= 86_400_000;
          if (!baseline || !favorites.has(unit) || !fresh) continue;
          highlighted.set(entry.id, { unit, at: now });
          if (enabled && entry.favoriteAlertEligible === true) alerts.push(entry);
        }
        while (seen.size > 4000) seen.delete(seen.values().next().value);
        baseline = true;
        return { alerts, newReports: [...highlighted.keys()] };
      },
    };
  }
  return { unitKey, unitLabel, entryKey, mainRouteFeature, withinRouteEnds, createWatcher };
});
