const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const core = require('../frontend/favorite-locomotives-core.js');

test('unit identities normalize reporting marks without confusing live train numbers', () => {
  for (const [input, expected] of [
    ['CSXT1976 - Heritage', 'CSX1976'], ['csx #01976', 'CSX1976'], ['NYS&W 3010', 'NYSW3010'],
    ['AMTRAK-145 Phase III', 'AMTK145'], ['AMTK145', 'AMTK145'], ['BNSF 537', 'BNSF537'],
  ]) assert.equal(core.unitKey(input), expected);
  for (const value of ['NS8104', 'CSXISH123', 'CSX 19760X', 'CSX', '145', 'AMTK1234567', '<img onerror=alert(1)>']) assert.equal(core.unitKey(value), null, value);
  assert.equal(core.entryKey({ kind: 'Live Amtrak', title: 'Amtrak 145' }), null);
  assert.equal(core.entryKey({ kind: 'Heritage Units sighting', title: 'AMTK145 Phase III' }), 'AMTK145');
});

test('real corridor geometry includes the selected main route and excludes other branches and endpoints', () => {
  const geojson = JSON.parse(fs.readFileSync('frontend/data/heritage-corridors.geojson', 'utf8'));
  const corridorSegments = geojson.features.flatMap(feature => {
    const g = feature.geometry;
    const paths = g.type === 'LineString' ? [g.coordinates] : g.coordinates;
    return paths.flatMap(path => path.slice(1).map((end, i) => ({ start: path[i], end, name: feature.properties.SUBDIV, favoriteAlert: core.mainRouteFeature(feature.properties) })));
  });
  const source = fs.readFileSync('frontend/map-embed.js', 'utf8');
  const nearby = vm.runInNewContext(source.slice(source.indexOf('  function nearbyCorridor('), source.indexOf('  function stopTime(')) + '\nnearbyCorridor', { corridorSegments, favoriteCore: core });
  for (const [place, lat, lon] of [
    ['North East PA museum', 42.20965, -79.83864], ['Buffalo main line', 42.89, -78.79],
    ['Fairport', 43.1027, -77.4412], ['Utica station', 43.104, -75.2239],
    ['Herkimer', 43.023, -74.987], ['Selkirk main line', 42.55571, -73.83332],
    ['Bergenfield', 40.9297, -73.9964], ['South Kearny', 40.742, -74.105],
    ['Westfield MA', 42.125, -72.749], ['Springfield MA', 42.105, -72.594],
    ['Worcester MA', 42.260, -71.794], ['Boston South Station', 42.3519, -71.0552],
  ]) assert.ok(nearby(lat, lon, true), place + ' qualifies');
  for (const [place, lat, lon] of [
    ['Fostoria OH', 41.1535, -83.4077], ['Erie PA west of endpoint', 42.12, -80.08],
    ['NYSW Utica branch', 42.2376, -75.846347], ['NYSW New Jersey', 41.066465, -74.6659],
    ['NYSW Southern Tier', 41.99863, -75.585518], ['Boston unrelated north route', 42.43, -71.04],
    ['Massena', 44.92, -74.89], ['Bayonne south of yard', 40.665, -74.116],
  ]) assert.equal(nearby(lat, lon, true), null, place + ' does not qualify');
  assert.equal(core.mainRouteFeature({ SUBDIV: 'NYS&W / MOHAWK', STATEAB: 'NY', RROWNER1: 'CSXT' }), false);
  assert.equal(core.mainRouteFeature({ SUBDIV: 'RIVER', STATEAB: 'NY', RROWNER1: 'NS' }), false);
});

const now = Date.now();
const sighting = (id, extra = {}) => ({ id, title: 'CSXT1976 - Heritage', kind: 'Heritage Units sighting', reportedAt: now - 60_000, favoriteAlertEligible: true, ...extra });
test('watcher establishes baseline, alerts once per new report, and highlights favorites outside alert area', () => {
  const watcher = core.createWatcher(), units = ['CSX1976'];
  assert.deepEqual(watcher.update([sighting('initial')], units, false, true, now).alerts, []);
  assert.deepEqual(watcher.update([sighting('initial')], units, true, true, now).newReports, []);
  const fresh = sighting('fresh');
  assert.deepEqual(watcher.update([fresh], units, true, true, now).alerts, [fresh]);
  assert.deepEqual(watcher.update([fresh], units, true, true, now).alerts, []);
  const elsewhere = watcher.update([sighting('branch', { favoriteAlertEligible: false })], units, true, true, now);
  assert.deepEqual(elsewhere.alerts, []);
  assert.ok(elsewhere.newReports.includes('branch'));
  const revision = sighting('fresh', { reportedAt: now });
  assert.deepEqual(watcher.update([revision], units, true, true, now).alerts, [revision]);
  assert.deepEqual(watcher.update([], units, true, true, now + 600_001).newReports, []);
});
test('disabled alerts, old timestamps, unsupported sources, and favoriting existing reports do not replay notifications', () => {
  const watcher = core.createWatcher();
  watcher.update([], [], true, true, now);
  const existing = sighting('before-follow');
  watcher.update([existing], [], true, true, now);
  assert.deepEqual(watcher.update([existing], ['CSX1976'], true, true, now).alerts, []);
  assert.deepEqual(watcher.update([sighting('muted')], ['CSX1976'], true, false, now).alerts, []);
  assert.deepEqual(watcher.update([sighting('muted')], ['CSX1976'], true, true, now).alerts, []);
  for (const [id, extra] of [
    ['old', { reportedAt: now - 86_400_001 }], ['future', { reportedAt: now + 300_001 }],
    ['unknown-time', { reportedAt: null }], ['invalid-time', { reportedAt: 'today' }],
    ['live', { kind: 'Live Amtrak', title: 'Amtrak 1976' }], ['other', { title: 'NS8104' }],
    ['unfollowed', { title: 'BNSF537' }],
  ]) assert.deepEqual(watcher.update([sighting(id, extra)], ['CSX1976'], true, true, now).alerts, [], id);
  assert.deepEqual(watcher.update([], [], true, true, now).newReports, []);
});
