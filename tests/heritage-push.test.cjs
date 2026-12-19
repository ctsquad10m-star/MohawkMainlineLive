const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs'), os = require('node:os'), path = require('node:path');
const core = require('../frontend/favorite-locomotives-core.js');
const { allowedReport, collectEvents, collectAmtrak, messageFor, run } = require('../backend/heritage-push.cjs');
const now = Date.now();
const report = (id, extra = {}) => ({ id, loco: 'CSXT1976 - Heritage', train: 'CSX M001', direction: 'East', spottedOn: Math.floor(now / 1000) - 60, ...extra });
const location = (reports, extra = {}) => ({ lat: 43.104, lon: -75.224, name: 'Utica, NY', reports, ...extra });
const data = locations => ({ raw: { map: locations } });
const geometry = { type: 'FeatureCollection', features: [
  { properties: { STATEAB: 'NY', SUBDIV: 'MOHAWK', RROWNER1: 'CSXT' }, geometry: { type: 'LineString', coordinates: [[-75.24, 43.104], [-75.20, 43.104]] } },
  { properties: { STATEAB: 'MA', SUBDIV: 'BOSTON', RROWNER1: 'MBTA' }, geometry: { type: 'LineString', coordinates: [[-71.07, 42.352], [-71.04, 42.352]] } },
] };
function fixture(t) {
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'mohawk-heritage-push-'));
  t.after(() => { for (const name of fs.readdirSync(directory)) fs.unlinkSync(path.join(directory, name)); fs.rmdirSync(directory); });
  const options = { dataFile: path.join(directory, 'reports.json'), geometryFile: path.join(directory, 'route.json'), stateFile: path.join(directory, 'history.json'), statusFile: path.join(directory, 'status.json'), now, apiKey: 'private-test-key', log() {} };
  fs.writeFileSync(options.geometryFile, JSON.stringify(geometry));
  const setData = value => fs.writeFileSync(options.dataFile, JSON.stringify(value));
  return { options, setData, status: () => JSON.parse(fs.readFileSync(options.statusFile)), state: () => JSON.parse(fs.readFileSync(options.stateFile)) };
}
const accepted = async () => ({ ok: true, json: async () => ({ id: 'notification-id' }) });
test('report collection uses blue-corridor positions and the locomotive railroad', () => {
  const segments = core.alertSegments(geometry);
  const events = collectEvents(data([
    location([report('utica'), report('utica'), report('ns', { loco: 'NS8104' }), report('ns-operator', { train: 'NS 269' }), report('unknown-time', { spottedOn: null })]),
    location([report('boston', { loco: 'BNSF537' })], { lat: 42.352, lon: -71.055, name: 'Boston, MA' }),
    location([report('outside')], { lat: 44, lon: -76 }),
  ]), segments);
  assert.deepEqual(events.map(event => event.unit).sort(), ['CSX1976', 'CSX1976'], 'A train symbol does not suppress an eligible locomotive sighting');
  assert.equal(allowedReport(report('foreign', { loco: 'BNSF537' })), true);
  assert.equal(allowedReport(report('outside-choices', { loco: 'UP1988' })), false);
  const event = events.find(event => event.train === 'CSX M001');
  assert.equal(event.key, collectEvents(data([location([report('utica')])]), segments)[0].key);
  const payload = messageFor(event);
  assert.equal(payload.included_segments, undefined, 'preference filters replace the broad all-user broadcast');
  assert.equal(payload.target_channel, 'push');
  assert.equal(payload.filters[0].key, 'uca_reports_v1', 'targets saved source/railroad choices');
  assert.equal(payload.isIos, undefined, 'no platform restriction excludes web iPhone or Windows subscribers');
  assert.match(payload.contents.en, /CSX 1976 reported near Utica, NY.*East/);
  assert.match(payload.idempotency_key, /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/);
  assert.equal(messageFor(event).idempotency_key, payload.idempotency_key);
});
test('first run baselines silently; new reports notify once and state does not expose credentials', async t => {
  const f = fixture(t); let sends = 0;
  f.setData(data([location([report('initial')])]));
  const fetcher = async (url, request) => { sends++; assert.equal(request.headers.Authorization, 'Key private-test-key'); return accepted(); };
  assert.equal((await run({ ...f.options, fetcher })).state, 'baseline');
  assert.equal(sends, 0);
  f.setData(data([location([report('initial'), report('new')])]));
  assert.equal((await run({ ...f.options, fetcher })).submitted, 1);
  assert.equal((await run({ ...f.options, fetcher })).submitted, 0);
  assert.equal(sends, 1);
  assert.doesNotMatch(JSON.stringify(f.status()) + JSON.stringify(f.state()), /private-test-key|Authorization/);
});
test('missing key and stale/future reports never generate a backlog of notifications', async t => {
  const f = fixture(t); let sends = 0;
  const fetcher = async () => { sends++; return accepted(); };
  f.setData(data([location([report('seen-without-key')])]));
  assert.equal((await run({ ...f.options, apiKey: '', fetcher })).state, 'needs_key');
  f.setData(data([location([
    report('seen-without-key'), report('old', { spottedOn: Math.floor(now / 1000) - 12 * 3600 - 1 }),
    report('future', { spottedOn: Math.ceil(now / 1000) + 301 }),
    report('other-railroad', { loco: 'UP1988' }),
  ])]));
  await run({ ...f.options, fetcher });
  assert.equal(sends, 0);
});
test('network uncertainty reuses the same message key; partial successes remain recorded', async t => {
  const f = fixture(t); f.setData(data([])); await run(f.options);
  f.setData(data([location([report('a'), report('b')])]));
  const keys = []; let calls = 0;
  const failed = async (url, request) => { keys.push(JSON.parse(request.body).idempotency_key); if (++calls === 2) throw new Error('timeout'); return accepted(); };
  await assert.rejects(run({ ...f.options, fetcher: failed }), /could not be reached/);
  assert.equal(f.status().state, 'error');
  assert.equal(Object.keys(f.state().seen).length, 1);
  await run({ ...f.options, fetcher: async (url, request) => { keys.push(JSON.parse(request.body).idempotency_key); return accepted(); } });
  assert.equal(keys[1], keys[2], 'ambiguous request retry cannot create a second push');
  assert.equal(Object.keys(f.state().seen).length, 2);
});
test('HTTP credential errors do not consume reports; zero subscribers are handled without replay', async t => {
  const f = fixture(t); f.setData(data([])); await run(f.options);
  f.setData(data([location([report('new')])]));
  await assert.rejects(run({ ...f.options, fetcher: async () => ({ ok: false, status: 401 }) }), /HTTP 401/);
  assert.equal(Object.keys(f.state().seen).length, 0);
  const noSubscribers = async () => ({ ok: true, json: async () => ({ id: '', errors: ['All included players are not subscribed'] }) });
  assert.equal((await run({ ...f.options, fetcher: noSubscribers })).state, 'no_subscribers');
  let sends = 0;
  await run({ ...f.options, fetcher: async () => { sends++; return accepted(); } });
  assert.equal(sends, 0);
});
test('bursts are bounded per refresh and remaining fresh reports drain on subsequent refreshes', async t => {
  const f = fixture(t); f.setData(data([])); await run(f.options);
  f.setData(data([location(Array.from({ length: 12 }, (_, i) => report('new-' + i)))]));
  assert.equal((await run({ ...f.options, fetcher: accepted })).submitted, 10);
  assert.equal((await run({ ...f.options, fetcher: accepted })).submitted, 2);
});
test('malformed source never produces notifications and publishes a service error status', async t => {
  const f = fixture(t); f.setData({ raw: { map: null } });
  await assert.rejects(run({ ...f.options, fetcher: accepted }), /no valid map reports/);
  assert.equal(f.status().state, 'error');
  assert.equal(fs.existsSync(f.options.stateFile), false);
});

test('live Amtrak alerts on both approaches to Utica with fresh positions and one identity per service', () => {
 const segments=core.blueSegments(geometry);
 const train={trainNum:48, trainID:'48-service', lat:43.104,lon:-75.234,lastValTS:new Date(now).toISOString(),stations:[{code:'SYR',status:'Departed',schDep:'2026-12-13T14:00:00Z'},{code:'UCA',status:'Enroute'},{code:'AMS',status:'Enroute'}],heading:'NE',routeName:'Lake Shore Limited'};
 const first=collectAmtrak({48:[train]},segments,now);
 assert.equal(first.length,1);
 assert.equal(first[0].railroad,'AMTRAK');
 assert.equal(collectAmtrak({48:[{...train,lastValTS:new Date(now+60000).toISOString()}]},segments,now)[0].key,first[0].key);
 const [syracuse, utica, amsterdam] = train.stations;
 const westbound = { ...train, lon: -75.214, heading: 'NW', stations: [{ ...amsterdam, status: 'Departed' }, utica, { ...syracuse, status: 'Enroute' }] };
 assert.equal(collectAmtrak({ 63: [westbound] }, segments, now).length, 1);
 for(const patch of [
   {lon:-71.055,lat:42.352}, {lon:-75.214}, {trainState:'Completed'},
   {lastValTS:new Date(now-900001).toISOString()}, {stations:[]},
   {stations:[syracuse,{...utica,status:'Departed'},amsterdam]},
   {stations:[syracuse,{...utica,status:'Station'},amsterdam]},
   {stations:[syracuse,utica,{...amsterdam,status:'Departed'}]},
 ]) assert.equal(collectAmtrak({48:[{...train,...patch}]},segments,now).length,0);
 assert.match(messageFor(first[0]).contents.en,/Amtrak 48 is approaching Utica/);
});
test('Amtrak upgrade baselines silently and later services notify only once; bad Amtrak does not block heritage', async t=>{
 const f=fixture(t), requests=[];
 const fetcher=async(url,request)=>{requests.push(JSON.parse(request.body));return accepted();};
 f.setData(data([location([report('initial')])]));
 await run({...f.options,fetcher});
 const train={trainNum:48,trainID:'first',lat:43.104,lon:-75.224,lastValTS:new Date(now).toISOString(),stations:[{code:'SYR',status:'Departed',schDep:'2026-12-13'},{code:'UCA',status:'Enroute'}]};
 await run({...f.options,fetcher,amtrakData:{48:[train]}});
 assert.equal(requests.length,0);
 const amtrakData={48:[train,{...train,trainID:'second',trainNum:49}]};
 assert.equal((await run({...f.options,fetcher,amtrakData})).submitted,1);
 assert.equal((await run({...f.options,fetcher,amtrakData})).submitted,0);
 assert.equal(requests[0].data.source,'amtrak');
 f.setData(data([location([report('initial'),report('fresh')])]));
 const result=await run({...f.options,fetcher,amtrakData:{error:'bad'}});
 assert.equal(result.amtrak_error,true);assert.equal(result.submitted,1);
});

test('an unseen Heritage sighting survives a delayed poll and alerts once', async t => {
  const f = fixture(t);
  f.setData(data([]));
  await run(f.options);
  const fiveHoursAgo = Math.floor(now / 1000) - 5 * 3600;
  f.setData(data([location([report('delayed', { spottedOn: fiveHoursAgo, train: 'NS 269' })])]));
  assert.deepEqual((await run({ ...f.options, fetcher: accepted })).submitted_by_source, { amtrak: 0, heritage: 1 });
  assert.equal((await run({ ...f.options, fetcher: accepted })).submitted, 0);
});

test('a failed Heritage refresh does not suppress approaching Amtrak or send a stale Heritage file', async t => {
  const f = fixture(t);
  f.setData(data([]));
  await run({ ...f.options, amtrakData: {} });
  f.setData(data([location([report('stale-file')])]));
  const train = { trainNum: 48, lat: 43.104, lon: -75.234, lastValTS: new Date(now).toISOString(),
    stations: [{ code: 'SYR', status: 'Departed' }, { code: 'UCA', status: 'Enroute' }] };
  const result = await run({ ...f.options, amtrakData: { 48: [train] }, heritageUnavailable: true, fetcher: accepted });
  assert.equal(result.heritage_error, true);
  assert.deepEqual(result.submitted_by_source, { amtrak: 1, heritage: 0 });
});
