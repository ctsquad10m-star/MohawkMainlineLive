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
  divIcon: () => ({}),
  marker: (position, options) => ({ position, options, bindPopup(content) { this.content = content; return this; }, addTo(layer) { layer.markers.push(this); } })
};
const corridor = { type: 'FeatureCollection', features: [{ properties: { SUBDIV: 'Test line' }, geometry: { type: 'LineString', coordinates: [[-75.24, 43.1], [-75.22, 43.1]] } }] };
const heritage = { updated: 'test snapshot', raw: { map: [
  { lat: 43.1, lon: -75.23, name: 'Utica', reports: [{ loco: 'CSXT1', train: null, spottedOn: 1780000000 }, { loco: 'CSXT2', train: 'M001', spottedOn: 1780000000 }] },
  { lat: 40, lon: -80, name: 'Distant', reports: [{ loco: 'OTHER' }] }
] } };
const amtrak = { a: [{ trainNum: '48', lat: 43.1, lon: -75.23, stations: [{ code: 'UCA' }] }], b: [{ trainNum: '99', lat: 42, lon: -74, stations: [{ code: 'NYP' }] }] };
const fetch = async url => ({ ok: true, json: async () => url.includes('heritage-corridors') ? corridor : url.includes('heritage_raw') ? heritage : url.includes('amtraker') ? amtrak : { type: 'FeatureCollection', features: [] } });
const context = { L: leaflet, document: { getElementById: id => elements[id] }, fetch, console, setInterval() {}, Date, Math };
vm.runInNewContext(source, context);
setTimeout(() => {
  assert.equal(layers[0].markers.length, 1, 'only trains serving Utica are shown');
  assert.equal(layers[1].markers.length, 1, 'only nearby sightings are shown');
  assert.match(layers[1].markers[0].content, /CSXT1/);
  assert.match(layers[1].markers[0].content, /CSXT2/);
  assert.match(layers[1].markers[0].content, /Not reported/);
  assert.equal(elements.heritageCount.textContent, 2);
  console.log('Map data filtering and grouped sightings passed.');
}, 50);
