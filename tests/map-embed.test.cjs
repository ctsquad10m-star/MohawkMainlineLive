const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');

const html = fs.readFileSync('frontend/map-embed.html', 'utf8');
const source = fs.readFileSync('frontend/map-embed.js', 'utf8');
const elements = Object.fromEntries([...html.matchAll(/id="([^"]+)"/g)].map(match => [match[1], { textContent: '', addEventListener() {} }]));
const layers = [];
const map = { fitBounds() {}, removeLayer() {} };
const leaflet = {
  map: () => ({ ...map, setView() { return this; } }),
  layerGroup: () => { const layer = { markers: [], addTo() { return this; }, clearLayers() { this.markers = []; } }; layers.push(layer); return layer; },
  tileLayer: () => ({ addTo() {} }),
  geoJSON: () => ({ addTo() { return this; }, getBounds: () => ({ isValid: () => true }) }),
  divIcon: options => options,
  marker: (position, options) => ({ position, options, bindPopup(content) { this.content = content; return this; }, addTo(layer) { layer.markers.push(this); } })
};
const corridor = { type: 'FeatureCollection', features: [{ properties: { SUBDIV: 'Test line' }, geometry: { type: 'LineString', coordinates: [[-75.24, 43.1], [-75.22, 43.1]] } }] };
const heritage = { updated: 'test snapshot', raw: { map: [
  { lat: 43.1, lon: -75.23, name: 'Utica', reports: [{ loco: 'CSXT1', train: null, spottedOn: 1780000000 }, { loco: 'CSXT2', train: 'M001', spottedOn: 1780000000 }] },
  { lat: 40, lon: -80, name: 'Distant', reports: [{ loco: 'OTHER' }] },
  { lat: 43.1, lon: -75.23, name: 'Phase II', reports: [{ loco: 'AMTK145 - Phase II' }] },
  { lat: 43.1, lon: -75.23, name: 'Phase III', reports: [{ loco: 'AMTK160 - Dash 8 Phase III' }] },
  { lat: 43.1, lon: -75.23, name: 'Phase IV', reports: [{ loco: 'AMTK100 - Phase IV' }] },
  { lat: 43.1, lon: -75.23, name: 'Mixed schemes', reports: [{ loco: 'AMTK145 - Phase II' }, { loco: 'AMTK100 - Phase IV' }] }
] } };
const amtrak = { a: [{ trainNum: '48', lat: 43.1, lon: -75.23, stations: [{ code: 'UCA' }] }], b: [{ trainNum: '99', lat: 42, lon: -74, stations: [{ code: 'NYP' }] }] };
const fetch = async url => ({ ok: true, json: async () => url.includes('heritage-corridors') ? corridor : url.includes('heritage_raw') ? heritage : url.includes('amtraker') ? amtrak : { type: 'FeatureCollection', features: [] } });
const context = { L: leaflet, document: { getElementById: id => elements[id] }, fetch, console, setInterval() {}, Date, Math };
vm.runInNewContext(source, context);
setTimeout(() => {
  assert.equal(layers[0].markers.length, 1, 'only trains serving Utica are shown');
  assert.match(layers[0].markers[0].options.icon.className, /railroad-amtrak/);
  assert.match(layers[0].markers[0].options.icon.html, />48</);
  assert.equal(layers[1].markers.length, 5, 'only nearby sightings are shown');
  assert.match(layers[1].markers[0].content, /CSXT1/);
  assert.match(layers[1].markers[0].content, /CSXT2/);
  assert.match(layers[1].markers[0].content, /Not reported/);
  assert.match(layers[1].markers[0].options.icon.className, /railroad-csx/);
  assert.match(layers[1].markers[0].options.icon.html, /2 REPORTS/);
  assert.match(layers[0].markers[0].options.icon.html, /amtrak-standard\.png/);
  assert.match(layers[1].markers[1].options.icon.html, /amtrak-phase-ii-iii\.png/);
  assert.match(layers[1].markers[2].options.icon.html, /amtrak-phase-ii-iii\.png/);
  assert.match(layers[1].markers[3].options.icon.html, /amtrak-standard\.png/);
  assert.match(layers[1].markers[4].options.icon.className, /railroad-mixed/);
  assert.equal(elements.heritageCount.textContent, 7);
  console.log('Map data filtering and grouped sightings passed.');
}, 50);
