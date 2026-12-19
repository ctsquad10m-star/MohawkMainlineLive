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
  const mainSubdivisions = new Set(['ERIE WEST', 'BUFFALO TERMINAL', 'ROCHESTER', 'SYRACUSE TERMINAL', 'MOHAWK', 'SELKIRK', 'CASTLETON', 'CATLETON', 'RIVER', 'BERGEN', 'NORTHERN BRANCH', 'PASSAIC AND HARSIMUS', 'PASSAIC AND HARSIMUS LINE', 'BERKSHIRE', 'BOSTON']);
  function mainRouteFeature(properties = {}) {
    const owner = ['CSXT', 'CSAO'].includes(properties.RROWNER1) || (properties.STATEAB === 'MA' && properties.SUBDIV === 'BOSTON' && properties.RROWNER1 === 'MBTA');
    return ['NY', 'NJ', 'PA', 'MA'].includes(properties.STATEAB) && owner && mainSubdivisions.has(properties.SUBDIV);
  }
  function withinRouteEnds(lat, lon) {
    // Approximately one mile of tolerance at North East PA and the South Kearny terminal.
    return Number.isFinite(lat) && Number.isFinite(lon) && lon >= -79.86 && lat >= 40.72 && (lat >= 40.76 || lon >= -74.14);
  }
  function alertSegments(geojson) {
    if (geojson?.type !== 'FeatureCollection' || !Array.isArray(geojson.features) || !geojson.features.length || geojson.exceededTransferLimit) throw new Error('Alert route geometry unavailable');
    return geojson.features.filter(feature => mainRouteFeature(feature.properties)).flatMap(feature => {
      const geometry = feature.geometry;
      const paths = geometry?.type === 'LineString' ? [geometry.coordinates] : geometry?.type === 'MultiLineString' ? geometry.coordinates : [];
      return paths.flatMap(path => path.slice(1).map((end, index) => ({ start: path[index], end, name: feature.properties.SUBDIV, favoriteAlert: true })));
    });
  }
  function nearAlertRoute(lat, lon, segments) {
    if (!withinRouteEnds(lat, lon)) return null;
    const scale = Math.cos(lat * Math.PI / 180);
    let best = null, bestDistance = 1;
    for (const segment of segments) {
      if (!segment.favoriteAlert) continue;
      const ax = (segment.start[0] - lon) * scale * 69.17, ay = (segment.start[1] - lat) * 69.17;
      const bx = (segment.end[0] - lon) * scale * 69.17, by = (segment.end[1] - lat) * 69.17;
      if (Math.min(Math.abs(ax), Math.abs(bx)) > 3 && ax * bx > 0) continue;
      if (Math.min(Math.abs(ay), Math.abs(by)) > 3 && ay * by > 0) continue;
      const dx = bx - ax, dy = by - ay, length = dx * dx + dy * dy;
      const t = length ? Math.max(0, Math.min(1, -(ax * dx + ay * dy) / length)) : 0;
      const distance = Math.hypot(ax + t * dx, ay + t * dy);
      if (distance < bestDistance) { bestDistance = distance; best = segment.name; }
    }
    return best;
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
  function blueSegments(geojson) {
    if (geojson?.type !== 'FeatureCollection' || !Array.isArray(geojson.features) || !geojson.features.length) throw new Error('Blue corridor geometry unavailable');
    return geojson.features.flatMap(feature => {
      const g = feature.geometry;
      const paths = g?.type === 'LineString' ? [g.coordinates] : g?.type === 'MultiLineString' ? g.coordinates : [];
      return paths.flatMap(path => path.slice(1).map((end, i) => ({ start: path[i], end, name: 'Fairport–Amsterdam blue corridor', favoriteAlert: true })));
    });
  }
  function nearBlueRoute(lat, lon, segments) {
    return lon >= -77.46 && lon <= -74.18 ? nearAlertRoute(lat, lon, segments) : null;
  }
  const uticaLongitude = -75.223937;
  const westOfUtica = new Set(['ROM', 'SYR', 'ROC', 'BUF', 'BFX', 'NFL']);
  const eastOfUtica = new Set(['AMS', 'SDY', 'ALB']);
  function approachingUtica(train) {
    if (!Array.isArray(train?.stations) || !Number.isFinite(train.lon)) return false;
    if (train.trainState && String(train.trainState).toLowerCase() !== 'active') return false;
    const stopStatus = stop => String(stop?.status ?? '').trim().toLowerCase();
    const uticaIndex = train.stations.findIndex(stop => stop?.code === 'UCA');
    if (uticaIndex <= 0 || stopStatus(train.stations[uticaIndex]) !== 'enroute') return false;
    if (train.stations.slice(uticaIndex + 1).some(stop => ['departed', 'station'].includes(stopStatus(stop)))) return false;

    // The stop order is more reliable than a compass heading on a curve or at another station.
    const priorCorridorStop = train.stations.slice(0, uticaIndex).reverse().find(stop =>
      westOfUtica.has(stop?.code) || eastOfUtica.has(stop?.code));
    const offset = train.lon - uticaLongitude;
    if (Math.abs(offset) <= 0.004) return true; // Allow small position errors at the platform.
    if (priorCorridorStop) return westOfUtica.has(priorCorridorStop.code) ? offset < 0 : offset > 0;
    const heading = String(train.heading ?? '').trim().toUpperCase();
    if (/^[NSEW]{1,3}$/.test(heading)) return heading.includes(offset < 0 ? 'E' : 'W');
    return heading.includes(offset < 0 ? 'EAST' : 'WEST');
  }
  return { unitKey, unitLabel, entryKey, mainRouteFeature, withinRouteEnds, alertSegments, nearAlertRoute, blueSegments, nearBlueRoute, approachingUtica, createWatcher };
});
