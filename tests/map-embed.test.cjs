const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');

const html = fs.readFileSync('frontend/map-view.html', 'utf8');
const source = fs.readFileSync('frontend/map-embed.js', 'utf8');
const elements = Object.fromEntries([...html.matchAll(/id="([^"]+)"/g)].map(match => [match[1], { textContent: '', checked: true, addEventListener(type, callback) { this[type] = callback; } }]));
const layers = [];
const fittedBounds = [];
const map = { fitBounds(bounds, options) { fittedBounds.push({bounds, options}); }, removeLayer() {} };
const leaflet = {
  map: () => ({ ...map, setView() { return this; } }),
  layerGroup: () => { const layer = { markers: [], addTo() { return this; }, clearLayers() { this.markers = []; }, eachLayer(callback) { this.markers.forEach(callback); }, addLayer(marker) { this.markers.push(marker); } }; layers.push(layer); return layer; },
  tileLayer: () => ({ addTo() {} }),
  geoJSON: () => ({ addTo() { return this; }, getBounds: () => ({ isValid: () => true }) }),
  divIcon: options => options,
  marker: (position, options) => ({ position, options, bindPopup(content) { this.content = content; return this; }, addTo(layer) { layer.markers.push(this); return this; } })
};
const corridor = { type: 'FeatureCollection', features: [{ properties: { SUBDIV: 'Test line' }, geometry: { type: 'LineString', coordinates: [[-75.24, 43.1], [-75.22, 43.1]] } }] };
const publishedCorridors = JSON.parse(fs.readFileSync('frontend/data/heritage-corridors.geojson', 'utf8'));
const publishedSegments = publishedCorridors.features.flatMap(feature => {
  const paths = feature.geometry.type === 'LineString' ? [feature.geometry.coordinates] : feature.geometry.coordinates;
  return paths.flatMap(path => path.slice(1).map((end, index) => ({start:path[index],end,name:feature.properties.SUBDIV})));
});
const matchPublishedCorridor = vm.runInNewContext('const corridorSegments = ' + JSON.stringify(publishedSegments) + ';\n' +
  source.slice(source.indexOf('  function nearbyCorridor('),source.indexOf('  function stopTime(')) + '\nnearbyCorridor');
for (const [name, lat, lon, corridorName] of [
  ['Berea',41.3758,-81.8599,/CLEVELAND SHORT LINE/],
  ['Fostoria',41.1535,-83.4077,/FOSTORIA|WILLARD|PEMBERVILLE/],
  ['Lake Shore Railway Museum',42.2100,-79.8390,/ERIE WEST/],
  ['Fostoria north connection',41.22255,-83.42039,/PEMBERVILLE/],
]) assert.match(matchPublishedCorridor(lat,lon) || '',corridorName,name + ' supports corridor sighting matching');
assert.equal(publishedCorridors.features.filter(f=>f.properties.SUBDIV==='FOSTORIA').length,4);
assert.equal(publishedCorridors.features.filter(f=>f.properties.SUBDIV==='PEMBERVILLE').length,11);
const nyswSightings = [
  { id: 379672, lat: 42.2376, lon: -75.846347, name: 'Utica Main' },
  { id: 379483, lat: 41.066465, lon: -74.6659, name: 'New Jersey line' },
  { id: 381612, lat: 41.99863, lon: -75.585518, name: 'Pennsylvania Southern Tier' },
];
for (const sighting of nyswSightings) {
  const segment = publishedCorridors.features.find(feature => feature.properties.FRAARCID === sighting.id);
  assert.ok(segment, `Published geometry includes ${sighting.name}`);
  corridor.features.push(segment);
}
const heritage = { updated: 'test snapshot', raw: { map: [
  { lat: 43.1, lon: -75.23, name: 'Utica', reports: [{ loco: 'CSXT1', train: null, spottedOn: 1780000000 }, { loco: 'CSXT2', train: 'M001', direction: 'East', spottedOn: 1780000000 }] },
  { lat: 40, lon: -80, name: 'Distant', reports: [{ loco: 'OTHER' }] },
  { lat: 43.1, lon: -75.23, name: 'Phase II', reports: [{ loco: 'AMTK145 - Phase II' }] },
  { lat: 43.1, lon: -75.23, name: 'Phase III', reports: [{ loco: 'AMTK160 - Dash 8 Phase III' }] },
  { lat: 43.1, lon: -75.23, name: 'Phase IV', reports: [{ loco: 'AMTK100 - Phase IV' }] },
  { lat: 43.1, lon: -75.23, name: 'Mixed schemes', reports: [{ loco: 'AMTK145 - Phase II' }, { loco: 'AMTK100 - Phase IV' }] },
  { lat: 43.1, lon: -75.23, name: 'Union Pacific', reports: [{ loco: 'UP7627 - UP paint' }] },
  { lat: 43.1, lon: -75.23, name: 'Canadian National', reports: [{ loco: 'CN2925 - CN paint' }] },
  { lat: 43.1, lon: -75.23, name: 'BNSF', reports: [{ loco: 'BNSF4617 - BNSF paint' }] },
  { lat: 43.1, lon: -75.23, name: 'Other railroad', reports: [{ loco: 'NYSW1234 - NYSW paint' }] },
  { lat: 43.1, lon: -75.23, name: 'Mixed railroads', reports: [{ loco: 'UP7627' }, { loco: 'CSXT295' }] }
] } };
heritage.raw.map.push(...nyswSightings.map(({ lat, lon, name }) => ({
  lat, lon, name, reports: [{ loco: 'BNSF4617', train: null, spottedOn: 1780000000 }],
})));
const artworkCases = [
  ['NYS&W 3010', 'nysw.webp'],
];
heritage.raw.map.push(...artworkCases.map(([loco]) => ({
  lat: 43.1, lon: -75.23, name: 'Utica', reports: [{ loco }],
})));
const excludedReports = [
  { loco: 'NS9999 - Heritage' }, { loco: 'ns #8104' },
  { loco: 'WE101 - P&WV Heritage', train: 'WE 262' }, { loco: 'WLE 6982' },
  { loco: 'Norfolk Southern 8104' }, { loco: 'Wheeling & Lake Erie 101' },
  { loco: 'Wheeling and Lake Erie 101' },
  { loco: 'CSXT295', train: 'NS 269' }, { loco: 'UP7627', train: 'WLE 262' },
  { loco: 'MHWA 2026 - America250' }, { loco: 'MHWA250' },
  { loco: 'MHWA #2455 - BC Rail Heritage' }, { loco: 'MHWA 24550' },
  { loco: 'CPKC2816', train: 'CSX M001' }, { loco: 'NJT4500' },
  { loco: 'UNKNOWN', train: 'BNSF 123' }, {}, null,
  { loco: 'CSXT295', train: 'CN 123' }, { loco: 'BNSF4617', train: 'UP ZLAAI' },
];
heritage.raw.map.push(...excludedReports.map(report => ({
  lat:43.1, lon:-75.23, name:'Excluded railroad', reports:[report],
})));
heritage.raw.map[0].reports.push({loco:'NS8104',train:'NS 269'}, {loco:'WE101',train:'WE 262'});
const amtrak = { a: [{ trainNum: '48', routeName: 'Lake Shore Limited', lat: 43.1, lon: -75.23, stations: [{ code: 'SYR', name: 'Syracuse', status: 'Departed' }, { code: 'UCA', name: 'Utica', status: 'Enroute', tz: 'America/New_York', schArr: '2026-11-30T10:00:00-05:00', arr: '2026-11-30T10:15:00-05:00' }, { code: 'SDY', name: 'Schenectady', status: 'Enroute', schArr: '2026-11-30T11:00:00-05:00', arr: '2026-11-30T10:55:00-05:00' }, { code: 'X', name: 'Canceled stop', status: 'Canceled' }] }], b: [{ trainNum: '99', lat: 42, lon: -74, stations: [{ code: 'NYP' }] }] };
const fetch = async url => ({ ok: true, json: async () => url.includes('heritage-corridors') ? corridor : url.includes('heritage_raw') ? heritage : url.includes('amtraker') ? amtrak : { type: 'FeatureCollection', features: [] } });
const window = { ReportPreferenceCore: require('../frontend/report-preferences-core.js'), LocomotiveFavorites: require('../frontend/favorite-locomotives-core.js') };
const directoryMessages = [];
let onMapMessage;
const context = {
  L: leaflet,
  document: { getElementById: id => elements[id], addEventListener() {} },
  location: { origin: 'https://example.test' },
  window,
  parent: { postMessage(message) { directoryMessages.push(message); } },
  addEventListener(type, listener) { if (type === 'message') onMapMessage = listener; },
  fetch,
  console,
  setInterval() {},
  Date,
  Math,
};
vm.runInNewContext(source, context);
const excludesReport = vm.runInNewContext(source.slice(source.indexOf('  const railroadFor ='),source.indexOf('  const amtrakPhaseScheme ='))+'\nisExcludedHeritageReport');
for (const loco of ['CSX 295','CSXT295','BNSF4617','NYSW3010','NYS&W 3010','AMTK145','Amtrak 48',' nysw #3010 ']) {
  assert.equal(excludesReport({loco}),false,loco+' remains visible');
}
for (const report of [...excludedReports,{loco:'UP7627',train:'CSX M001'},{loco:'CN2925'},{loco:'NYSWISH123'},{loco:'CSXISH295'}]) {
  assert.equal(excludesReport(report),true,'Other and unidentified railroads stay hidden');
}
assert.equal(excludesReport({loco:'BNSF4617',train:'CSX M001'}),false,'Allowed foreign power on an allowed train remains visible');
setTimeout(() => {
  elements.fitWesternRailcams.click();
  assert.equal(fittedBounds.at(-1).options.maxZoom,9,'Western railcam control fits the new viewing area');
  assert.equal(layers[0].markers.length, 1, 'only trains serving Utica are shown');
  assert.match(layers[0].markers[0].options.icon.className, /railroad-amtrak/);
  assert.match(layers[0].markers[0].options.icon.html, />48</);
  const livePopup = layers[0].markers[0].content;
  assert.match(livePopup, /15 min late/);
  assert.match(livePopup, /5 min early/);
  assert.match(livePopup, /1 of 3 stops departed/);
  assert.match(livePopup, /Upcoming stops/);
  assert.match(livePopup, /Utica arrival/);
  assert.doesNotMatch(layers[1].markers[0].content, /Utica arrival/);
  assert.doesNotMatch(livePopup, /Canceled stop/);
  assert.match(layers[1].markers[0].content, /Heritage|sightings/);
  assert.doesNotMatch(layers[1].markers[0].content, /Route progress|Upcoming stops/);
  assert.equal(layers[1].markers.length, 11 + artworkCases.length, 'only nearby sightings from the four allowed railroads are shown');
  for (const marker of layers[1].markers.slice(8, 11)) {
    assert.match(marker.content, /Near NYS&amp;W/);
    assert.match(marker.content, /BNSF4617/);
    assert.match(marker.content, /Not reported/);
  }
  assert.match(layers[1].markers[0].content, /CSXT1/);
  assert.match(layers[1].markers[0].content, /CSXT2/);
  for (const marker of layers[1].markers) assert.doesNotMatch(marker.content, /NS8104|WE101|UP7627|CN2925|MHWA|Excluded railroad/);
  const directory = directoryMessages.filter(message=>message.type==='mohawk-train-directory').at(-1);
  assert.ok(directory, 'The Trains tab receives the filtered directory');
  assert.ok(directory.trains.length > 0);
  assert.ok(directory.trains.every(train=>['NYSW','CSX','AMTRAK','BNSF'].includes(train.railroad)), 'The Trains tab only receives the four allowed railroads');
  assert.match(layers[1].markers[0].content, /CSXT2[^]*?data-route-choice="1">Show M001<\/button>[^]*?<\/article>/);
  assert.doesNotMatch(layers[1].markers[0].content, /data-route-choice="0"/);
  assert.match(layers[1].markers[0].content, /Not reported/);
  assert.match(layers[1].markers[0].options.icon.className, /railroad-csx/);
  assert.match(layers[1].markers[0].options.icon.html, /heritage-csx\.png/);
  assert.match(layers[1].markers[0].options.icon.html, /2 REPORTS/);
  assert.match(layers[0].markers[0].options.icon.html, /amtrak-standard-front-102\.png/);
  assert.match(layers[1].markers[1].options.icon.html, /amtrak-phase-front-145\.png/);
  assert.match(layers[1].markers[2].options.icon.html, /amtrak-phase-front-145\.png/);
  assert.match(layers[1].markers[3].options.icon.html, /amtrak-standard-front-102\.png/);
  assert.match(layers[1].markers[4].content, /amtrak-phase-front-145\.png/);
  assert.match(layers[1].markers[4].content, /amtrak-standard-front-102\.png/);
  assert.match(layers[1].markers[4].options.icon.className, /railroad-mixed/);
  assert.match(layers[1].markers[4].options.icon.html, /heritage-default\.png/);
  for (const [index, name] of [[5, 'bnsf'], [7, 'csx']]) {
    assert.match(layers[1].markers[index].options.icon.html, new RegExp(`heritage-${name}\\.png`));
  }
  for (const name of ['bnsf', 'csx', 'default']) {
    assert.ok(fs.existsSync(`frontend/images/heritage-${name}.png`), `${name} image is present`);
  }
  assert.ok(layers[1].markers[6].options.icon.html.includes('heritage-nysw.webp'));
  assert.match(layers[1].markers[7].content, /CSXT295/, 'The allowed report survives in a mixed-railroad location');
  assert.match(layers[1].markers[7].options.icon.className, /railroad-csx/);
  artworkCases.forEach(([, filename], index) => {
    const marker = layers[1].markers[11 + index];
    const asset = `images/heritage-${filename}`;
    assert.ok(fs.existsSync(`frontend/${asset}`));
    assert.ok(marker.options.icon.html.includes(asset));
    if (filename !== 'default.png') assert.ok(marker.content.includes(asset));
  });
  assert.equal(layers[2].markers.length, 12 + artworkCases.length, 'both sources contribute to the visible marker group');
  elements.toggleHeritage.checked = false;
  elements.toggleHeritage.change();
  assert.equal(layers[2].markers.length, 1, 'disabling Heritage removes its markers');
  elements.toggleHeritage.checked = true;
  elements.toggleHeritage.change();
  assert.equal(layers[2].markers.length, 12 + artworkCases.length, 're-enabling Heritage restores only allowed markers');
  assert.match(layers[0].markers[0].options.icon.html, /previousElementSibling\.style\.visibility='hidden'/, 'image hides its placeholder when loaded');
  const favoriteEntry = directoryMessages.at(-1).trains.find(entry => entry.title === 'CSXT1');
  onMapMessage({ source: context.parent, origin: context.location.origin, data: { type: 'mohawk-favorite-units', units: ['CSX1'], newReports: [favoriteEntry.id] } });
  assert.equal(layers[1].markers[0].isFavorite, true, 'grouped marker highlights a followed unit');
  assert.equal(layers[1].markers[0].hasNewFavoriteReport, true, 'grouped marker highlights new favorite reports');
  assert.equal(layers[0].markers[0].isFavorite, undefined, 'live service marker is not a favorite locomotive');
  onMapMessage({ source: context.parent, origin: context.location.origin, data: { type: 'mohawk-favorite-units', units: [], newReports: [] } });
  assert.equal(layers[1].markers[0].isFavorite, false, 'unfollow removes map highlighting');
  onMapMessage({source:context.parent,origin:context.location.origin,data:{type:'mohawk-report-preferences',value:{amtrak:false,CSX:false}}});
  assert.equal(layers[0].markers.length,0,'source switch hides live Amtrak markers');
  assert.equal(directoryMessages.at(-1).trains.some(train=>train.railroad==='CSX'),false,'railroad switch filters grouped reports and directory');
  onMapMessage({source:context.parent,origin:context.location.origin,data:{type:'mohawk-report-preferences',value:{enabled:false}}});
  assert.equal(layers[0].markers.length,1,'master off preserves report visibility');
  console.log('Map data filtering and grouped sightings passed.');
}, 50);

const timingCode = source.slice(source.indexOf('  function timingStatus('), source.indexOf('  function amtrakPopup('));
const routeDecoder = vm.runInNewContext(source.slice(source.indexOf('  function decodeRoute('), source.indexOf('  async function showRoute(')) + '\ndecodeRoute');
assert.deepEqual(JSON.parse(JSON.stringify(routeDecoder('_p~iF~ps|U_ulLnnqC_mqNvxq`@'))),
  [[-120.2, 38.5], [-120.95, 40.7], [-126.453, 43.252]]);
assert.throws(() => routeDecoder('_'));
const heading = vm.runInNewContext(source.slice(source.indexOf('  function headingBearing('), source.indexOf('  const hasDirection')) + '\nheadingBearing');
assert.equal(heading('N'), 0);
assert.equal(heading('E'), 90);
assert.equal(heading('S'), 180);
assert.equal(heading('WNW'), 292.5);
assert.equal(heading('360'), 0);
assert.equal(heading('Unknown'), null);
const timing = vm.runInNewContext(`${timingCode}\ntimingStatus`);
assert.equal(timing({ schArr: '2026-11-30T10:00:00Z', arr: '2026-11-30T10:00:00Z' }).label, 'On time');
assert.equal(timing({ schArr: '2026-11-30T10:00:00Z', arr: '2026-11-30T09:55:00Z' }).label, '5 min early');
assert.equal(timing({ schArr: '2026-11-30T10:00:00Z', arr: '2026-11-30T10:15:00Z' }).label, '15 min late');
assert.equal(timing({ schArr: '2026-11-30T10:00:00Z' }).label, 'Timing unavailable');

const countdownCode = source.slice(source.indexOf("  function arrivalCountdown("), source.indexOf("  function amtrakPopup("));
const countdown = vm.runInNewContext(`${countdownCode}\narrivalCountdown`);
const now = Date.parse("2026-11-30T10:00:00Z");
assert.equal(countdown("2026-11-30T10:25:00Z", now), "About 25 min");
assert.equal(countdown("2026-11-30T11:05:00Z", now), "About 1 hr 5 min");
assert.equal(countdown("2026-11-30T09:59:00Z", now), "Estimated arrival time passed");
assert.equal(countdown(null, now), "Estimate unavailable");

const popupCode = source.slice(source.indexOf("  function stopTime("), source.indexOf("  function drawAmtrak("));
const popupForTest = vm.runInNewContext(`const escapeHtml = value => String(value ?? "—");\n${popupCode}\namtrakPopup`);
const trainWithUtica = status => ({ trainNum: "48", stations: [{ code: "UCA", name: "Utica", status, arr: "2027-01-01T10:00:00Z" }] });
assert.match(popupForTest(trainWithUtica("Enroute")), /Utica arrival/);
for (const status of ["Departed", "Station", "Canceled"]) assert.doesNotMatch(popupForTest(trainWithUtica(status)), /Utica arrival/);
