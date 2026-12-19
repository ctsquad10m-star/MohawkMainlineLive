// Runs only on the server/workflow. Never copy API credentials into frontend files.
'use strict';
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const core = require('../frontend/favorite-locomotives-core.js');
const preferences = require('../frontend/report-preferences-core.js');
const APP_ID = 'f736e3f4-32bf-4739-8fbc-8a43c8f54fde';
const SITE = 'https://ctsquad10m-star.github.io/MohawkMainlineLive';
const HERITAGE_MAX_AGE = 12 * 3_600_000, RETENTION = 7 * 86_400_000;
const area = 'Fairport NY–Amsterdam NY blue corridor';
const clean = value => String(value ?? '').replace(/[\u0000-\u001f\u007f]/g, ' ').trim().slice(0, 120);

function allowedReport(report) {
  // Subscribers select the reported locomotive's railroad, regardless of its train symbol.
  return Boolean(core.unitKey(report?.loco));
}
function collectEvents(data, segments) {
  if (!Array.isArray(data?.raw?.map)) throw new Error('Heritage source has no valid map reports');
  const events = new Map();
  for (const location of data.raw.map) {
    if (!Number.isFinite(location?.lat) || !Number.isFinite(location?.lon)) continue;
    const corridor = core.nearBlueRoute(location.lat, location.lon, segments);
    if (!corridor) continue;
    for (const report of Array.isArray(location.reports) ? location.reports : []) {
      if (!allowedReport(report)) continue;
      const reportedAt = Number(report.spottedOn) * 1000;
      if (!Number.isFinite(reportedAt) || reportedAt <= 0) continue;
      const unit = core.unitKey(report.loco);
      const identity = [unit, report.id ?? [location.lat, location.lon, clean(report.train)], reportedAt];
      const key = crypto.createHash('sha256').update(JSON.stringify(identity)).digest('hex');
      events.set(key, { key, unit, source: 'heritage', railroad: unit.match(/^[A-Z]+/)[0] === 'AMTK' ? 'AMTRAK' : unit.match(/^[A-Z]+/)[0], reportedAt, location: clean(location.name) || corridor, direction: clean(report.direction), train: clean(report.train), corridor });
    }
  }
  return [...events.values()].sort((a, b) => b.reportedAt - a.reportedAt || a.key.localeCompare(b.key));
}
function collectAmtrak(data, segments, now) {
  if (!data || typeof data !== 'object' || Array.isArray(data) || !Object.values(data).every(Array.isArray)) throw new Error('Invalid live Amtrak feed');
  return Object.values(data).flat().filter(train => core.approachingUtica(train) && core.nearBlueRoute(train.lat, train.lon, segments)).flatMap(train => {
    const reportedAt = Date.parse(train.lastValTS);
    if (!Number.isFinite(reportedAt) || now - reportedAt > 900_000 || reportedAt > now + 300_000) return [];
    const serviceDate = String(train.stations[0]?.schDep || train.stations[0]?.schArr || train.lastValTS).slice(0, 10);
    const key = crypto.createHash('sha256').update(JSON.stringify(['amtrak', train.trainID || train.trainNum, serviceDate])).digest('hex');
    return [{ key, source: 'amtrak', railroad: 'AMTRAK', unit: `Amtrak ${clean(train.trainNum)}`, reportedAt,
      location: 'the Fairport–Amsterdam corridor', direction: clean(train.heading), train: clean(train.routeName) }];
  });
}
function messageFor(event) {
  // A stable RFC UUIDv4-shaped hash protects retries even if a runner dies before saving its history.
  const bytes = crypto.createHash('sha256').update(APP_ID + ':heritage-report-v1:' + event.key).digest().subarray(0, 16);
  bytes[6] = (bytes[6] & 15) | 64; bytes[8] = (bytes[8] & 63) | 128;
  const hex = bytes.toString('hex');
  const idempotencyKey = `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
  const reported = new Intl.DateTimeFormat('en-US', { hour: 'numeric', minute: '2-digit', timeZone: 'America/New_York', timeZoneName: 'short' }).format(event.reportedAt);
  return {
    app_id: APP_ID, target_channel: 'push', filters: preferences.filters(event.source || 'heritage', event.railroad || (event.unit.startsWith('AMTK') ? 'AMTRAK' : event.unit.match(/^[A-Z]+/)[0])),
    headings: { en: event.source === 'amtrak' ? 'UCA TRACKR · Amtrak approaching Utica' : 'UCA TRACKR · Heritage unit report' },
    contents: { en: `${event.source === 'amtrak' ? `${event.unit} is approaching Utica in ${event.location}` : `${core.unitLabel(event.unit)} reported near ${event.location}`}${event.direction ? ` · ${event.direction}` : ''}${event.train ? ` · ${event.train}` : ''}. Reported ${reported}.` },
    url: `${SITE}/map-embed.html#trains`, chrome_web_icon: `${SITE}/icons/icon-256.png`,
    ttl: 900, idempotency_key: idempotencyKey,
    data: { source: event.source || 'heritage', railroad: event.railroad || (event.unit.startsWith('AMTK') ? 'AMTRAK' : event.unit.match(/^[A-Z]+/)[0]) },
  };
}
function writeJson(file, data) {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  const temporary = file + '.tmp';
  fs.writeFileSync(temporary, JSON.stringify(data)); fs.renameSync(temporary, file);
}
function readState(file) {
  try {
    const state = JSON.parse(fs.readFileSync(file, 'utf8'));
    if (state.version === 1 && Number.isFinite(state.initializedAt) && state.seen && typeof state.seen === 'object' && !Array.isArray(state.seen)) return state;
  } catch (_) { /* Missing or invalid history starts with a silent baseline. */ }
  return null;
}
async function run({ dataFile, geometryFile, stateFile, statusFile, apiKey = '', now = Date.now(), fetcher = fetch, amtrakData, amtrakError, heritageUnavailable = false, log = console.log }) {
  const status = { configured: Boolean(apiKey.trim()), state: 'checking', checked_at: new Date(now).toISOString(), area, submitted: 0, submitted_by_source: { amtrak: 0, heritage: 0 }, no_subscribers: 0 };
  let state;
  try {
    const geometry = JSON.parse(fs.readFileSync(geometryFile, 'utf8'));
    const segments = core.blueSegments(geometry);
    if (!segments.length) throw new Error('Alert route has no matching segments');
    let amtrakEvents = [];
    if (amtrakData) {
      try { amtrakEvents = collectAmtrak(amtrakData, segments, now); }
      catch (_) { amtrakError = true; amtrakData = undefined; }
    }
    let heritageEvents = [];
    if (!heritageUnavailable) {
      try { heritageEvents = collectEvents(JSON.parse(fs.readFileSync(dataFile, 'utf8')), segments); }
      catch (error) {
        if (!amtrakData) throw error;
        heritageUnavailable = true;
      }
    }
    const events = [...amtrakEvents, ...heritageEvents];
    if (amtrakError) status.amtrak_error = true;
    if (heritageUnavailable) status.heritage_error = true;
    state = readState(stateFile);
    if (!state || !status.configured) {
      state = { version: 1, initializedAt: state?.initializedAt || now, amtrakInitialized: Boolean(amtrakData), heritageInitialized: !heritageUnavailable, seen: Object.fromEntries(events.map(event => [event.key, event.reportedAt])) };
      status.state = status.configured ? 'baseline' : 'needs_key';
      log(status.configured ? 'Push history initialized without replaying existing reports.' : 'Phone alert sender is waiting for ONESIGNAL_APP_API_KEY. Existing reports were baselined.');
      return status;
    }
    if (amtrakData && !state.amtrakInitialized) {
      for (const event of amtrakEvents) state.seen[event.key] = event.reportedAt;
      state.amtrakInitialized = true;
    }
    if (!heritageUnavailable && state.heritageInitialized === false) {
      for (const event of heritageEvents) state.seen[event.key] = event.reportedAt;
      state.heritageInitialized = true;
    }
    let attempts = 0;
    for (const event of events) {
      if (Object.hasOwn(state.seen, event.key)) continue;
      const age = now - event.reportedAt;
      if (event.source === 'heritage' && (age > HERITAGE_MAX_AGE || age < -300_000)) {
        state.seen[event.key] = event.reportedAt;
        continue;
      }
      if (attempts >= 10) continue; // A burst drains across subsequent data refreshes.
      attempts++;
      let response;
      try {
        response = await fetcher('https://api.onesignal.com/notifications', {
          method: 'POST', headers: { Authorization: `Key ${apiKey.trim()}`, 'Content-Type': 'application/json' },
          body: JSON.stringify(messageFor(event)), signal: AbortSignal.timeout(20_000),
        });
      } catch (_) { throw new Error('Push service could not be reached. The same report will retry without creating a second message.'); }
      if (!response.ok) throw new Error(`Push service returned HTTP ${response.status}. Check the OneSignal app API key and service availability.`);
      const result = await response.json();
      if (typeof result.id === 'string' && result.id) {
        status.submitted++;
        status.submitted_by_source[event.source]++;
        state.lastAcceptedAt = now;
      } else if (/not subscribed|no (?:subscribed|eligible|subscribers)/i.test(JSON.stringify(result.errors || ''))) {
        status.no_subscribers++;
      } else { throw new Error('Push service did not accept the message. Check the app configuration in OneSignal.'); }
      state.seen[event.key] = event.reportedAt;
      writeJson(stateFile, state); // Preserve partial success before trying another report.
    }
    status.state = status.no_subscribers && !status.submitted ? 'no_subscribers' : 'watching';
    log(`Phone alerts: ${status.submitted} requests accepted; ${status.no_subscribers} reports had no subscribed recipients.`);
    return status;
  } catch (error) {
    status.state = 'error'; status.message = error.message;
    throw error;
  } finally {
    if (state) {
      state.seen = Object.fromEntries(Object.entries(state.seen).filter(([, time]) => Number.isFinite(time) && time >= now - RETENTION).sort((a, b) => b[1] - a[1]).slice(0, 8000));
      writeJson(stateFile, state);
    }
    writeJson(statusFile, status);
  }
}
module.exports = { allowedReport, collectEvents, collectAmtrak, messageFor, run };
if (require.main === module) {
  const root = path.resolve(__dirname, '..');
  (async () => {
  let amtrakData, amtrakError = false;
  try { const response = await fetch('https://api.amtraker.com/v3/trains', { signal: AbortSignal.timeout(20_000) }); if (!response.ok) throw new Error('Amtrak unavailable'); amtrakData = await response.json(); } catch (_) { amtrakError = true; }
  return run({ amtrakData, amtrakError, heritageUnavailable: process.env.HERITAGE_REFRESHED === 'false', dataFile: path.join(root, 'frontend/data/heritage_raw.json'), geometryFile: path.join(root, 'frontend/data/mohawk.geojson'),
    stateFile: path.join(root, '.push-state/state.json'), statusFile: path.join(root, 'frontend/data/push-status.json'), apiKey: process.env.ONESIGNAL_APP_API_KEY || '' })
  })().catch(error => { console.error(error.message); process.exitCode = 1; });
}
