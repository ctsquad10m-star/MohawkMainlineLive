(() => {
  'use strict';

  const byId = id => document.getElementById(id);
  const escapeHtml = value => String(value ?? '').replace(/[&<>"']/g, char => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
  })[char]);
  const sheetEndpoint = 'https://docs.google.com/spreadsheets/d/1yDrFVGKd3U5iLUW11Rh5yXFyzbAKwg3mJr2WVbjyOoA/gviz/tq';
  const pageSize = 10;
  const frame = byId('mapFrame');
  const mapOrigin = location.origin === 'null' ? '*' : location.origin;
  const refresh = byId('trainLogRefresh');
  let page = 0;
  let log = [];
  let logChecked = 0;
  let requestId = 0;
  let activeLogTab = false;
  let pendingMapFocus;

  function readCell(row, index) {
    const cell = row?.c?.[index];
    return String(cell?.f ?? cell?.v ?? '').replace(/\s+/g, ' ').trim();
  }

  function clockMinutes(row) {
    const raw = row?.c?.[1]?.v;
    if (Array.isArray(raw)) return raw[0] * 60 + raw[1];
    const match = /^(\d{1,2}):(\d{2})(?::\d{2})?\s*(AM|PM)?$/i.exec(readCell(row, 1));
    if (!match) return -1;
    const hour = Number(match[1]);
    return (match[3] ? hour % 12 + (match[3].toUpperCase() === 'PM' ? 12 : 0) : hour) * 60 + Number(match[2]);
  }

  function readLog(payload) {
    if (payload?.status !== 'ok') throw new Error('Train log data unavailable');
    const rows = payload.table?.rows || [];
    const header = rows.findIndex(row => readCell(row, 2).toUpperCase() === 'RR' && readCell(row, 3).toUpperCase() === 'SYMBOL');
    if (header < 0) throw new Error('Train log headers unavailable');
    const dateRow = rows.find(row => readCell(row, 4).toUpperCase() === 'UTICA, NY TRAIN LOG');
    const entries = rows.slice(header + 1).map(row => ({
      time: readCell(row, 1), minutes: clockMinutes(row), railroad: readCell(row, 2),
      symbol: readCell(row, 3), origin: readCell(row, 4), destination: readCell(row, 6),
      frequency: readCell(row, 7), type: readCell(row, 8), direction: readCell(row, 9),
    })).filter(row => row.railroad && row.symbol);
    return { dateLabel: readCell(dateRow, 6), entries: entries.sort((a, b) => b.minutes - a.minutes) };
  }

  function logTime(train) {
    if (train.minutes < 0) return train.time || 'Time unavailable';
    const hours = Math.floor(train.minutes / 60);
    const minutes = String(train.minutes % 60).padStart(2, '0');
    return `${hours % 12 || 12}:${minutes} ${hours < 12 ? 'AM' : 'PM'}`;
  }

  const trainName = train => escapeHtml(`${train.railroad} ${train.symbol}`);
  const route = train => escapeHtml(`${train.origin || 'Origin unavailable'} → ${train.destination || 'Destination unavailable'}`);
  function renderLogPage() {
    const pages = Math.max(1, Math.ceil(log.length / pageSize));
    page = Math.min(page, pages - 1);
    const start = page * pageSize;
    const rows = byId('trainLogRows');
    rows.start = start + 1;
    rows.innerHTML = log.slice(start, start + pageSize).map(train => `
      <li><span class="train-tag">${escapeHtml(logTime(train))}</span>
      <div><strong>${trainName(train)}</strong><span>${route(train)}</span>
      <small>${escapeHtml([train.type, train.frequency].filter(Boolean).join(' · '))}</small></div>
      <span class="train-tag">${escapeHtml(train.direction || 'Unknown')}</span></li>`).join('');
    byId('trainLogPages').hidden = pages <= 1;
    byId('trainLogPage').textContent = `Page ${page + 1} of ${pages}`;
    byId('trainLogPrevious').disabled = page === 0;
    byId('trainLogNext').disabled = page + 1 >= pages;
  }

  function renderLog(payload) {
    const { entries, dateLabel } = readLog(payload);
    log = entries;
    const count = new Map();
    for (const train of log) {
      const direction = train.direction.toUpperCase();
      count.set(direction, (count.get(direction) || 0) + 1);
    }
    const railroads = new Set(log.map(train => train.railroad.toUpperCase())).size;
    byId('trainLogSummary').innerHTML = [
      [log.length, 'Logged trains'], [`${count.get('EB') || 0} / ${count.get('WB') || 0}`, 'Eastbound / westbound'],
      [railroads, 'Railroads'],
    ].map(([value, label]) => `<div><strong>${value}</strong><span>${label}</span></div>`).join('');
    const latest = byId('trainLogLatest');
    latest.hidden = !log.length;
    if (log.length) {
      latest.innerHTML = `<span>Last train recorded</span><strong>${trainName(log[0])} · ${escapeHtml(logTime(log[0]))}</strong><small>${route(log[0])}</small>`;
    }
    byId('trainLogDate').textContent = dateLabel;
    logChecked = Date.now();
    byId('trainLogStatus').textContent = log.length
      ? `Source checked at ${new Date(logChecked).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })}`
      : 'The source contains no train entries.';
    renderLogPage();
  }

  function checkLog() {
    if (refresh.disabled) return;
    refresh.disabled = true;
    byId('trainLogStatus').textContent = 'Checking the public train log…';
    const callback = `mohawkLog${Date.now()}_${++requestId}`;
    const script = document.createElement('script');
    function finish(payload) {
      clearTimeout(timeout);
      delete window[callback];
      script.remove();
      refresh.disabled = false;
      try { renderLog(payload); } catch {
        byId('trainLogStatus').textContent = log.length
          ? 'Could not refresh the log. Showing the last loaded entries.'
          : 'The train log is unavailable here. Try Check source or open the original log.';
      }
    }
    const timeout = setTimeout(() => finish(), 15000);
    window[callback] = finish;
    script.onerror = () => finish();
    script.src = `${sheetEndpoint}?tqx=out:json;responseHandler:${callback}&_=${Date.now()}`;
    document.head.append(script);
  }

  function sendToMap(message) {
    frame.contentWindow?.postMessage(message, mapOrigin);
  }

  function renderRouteProgress(progress) {
    if (!progress) return '';
    const { completed, total } = progress;
    if (!Number.isInteger(total) || total <= 0 || !Number.isInteger(completed) || completed < 0 || completed > total) {
      return '<p class="map-train-progress">Route progress unavailable</p>';
    }
    const percent = Math.round(completed / total * 100);
    return `<div class="map-train-progress">
      <div><strong>Route progress</strong><small>${completed} of ${total} stops departed</small><strong>${percent}%</strong></div>
      <progress value="${completed}" max="${total}" aria-label="Route progress" aria-valuetext="${completed} of ${total} stops departed, ${percent}%"></progress>
    </div>`;
  }

  function renderMapTrains(trains, status) {
    byId('mapTrainListStatus').textContent = status || (trains.length
      ? `${trains.length} live trains and sightings on the map`
      : 'No trains or sightings are currently available on the map.');
    renderMapTrainResults();
  }

  const trainSearch = byId('mapTrainSearch');
  const searchStatus = byId('mapTrainSearchStatus');
  const railroadNames = new Map(Object.entries({
    NYSW: 'New York Susquehanna and Western',
    NS: 'Norfolk Southern',
    CSX: 'CSXT CSX Transportation',
    BNSF: 'Burlington Northern Santa Fe',
    CN: 'Canadian National',
    CPKC: 'Canadian Pacific Kansas City',
    UP: 'Union Pacific',
    MHWA: 'Mohawk Adirondack and Northern',
    AMTRAK: 'Amtrak AMTK',
  }));
  const normalizeSearch = value => String(value ?? '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
  let mapTrains = [];

  function renderMapTrainResults() {
    const query = normalizeSearch(trainSearch.value);
    const terms = query.split(' ');
    const trains = query ? mapTrains.filter(train => {
      const fields = [train.title, train.subtitle, train.kind, train.railroad, railroadNames.get(train.railroad),
        train.details.find(([label]) => label === 'Train symbol')?.[1]].map(normalizeSearch);
      return terms.every(term => fields.some(field => field.includes(term) || field.replaceAll(' ', '').includes(term)));
    }) : mapTrains;
    searchStatus.hidden = !query;
    searchStatus.textContent = query ? (trains.length
      ? `${trains.length} of ${mapTrains.length} trains and sightings match`
      : 'No trains or sightings match your search.') : '';
    const list = byId('mapTrainList');
    const focusedTrain = document.activeElement?.dataset.trainId;
    const expanded = new Set([...list.querySelectorAll('details[open]')].map(details => details.dataset.trainId));
    list.innerHTML = trains.map(train => `
      <article class="map-train">
        <figure><img src="${escapeHtml(train.image)}" alt="" loading="lazy"><figcaption>Representative image</figcaption></figure>
        <div class="map-train-details">
          <div class="map-train-heading"><h3>${escapeHtml(train.title)}</h3><span class="train-tag">${escapeHtml(train.kind)}</span></div>
          <p>${escapeHtml(train.subtitle)}</p>
          <dl>${train.details.map(([label, value]) => `<div><dt>${escapeHtml(label)}</dt><dd>${escapeHtml(value || 'Unavailable')}</dd></div>`).join('')}</dl>
          ${renderRouteProgress(train.progress)}
          <div class="map-train-actions">
            ${train.stops?.length ? `<details data-train-id="${escapeHtml(train.id)}"${expanded.has(train.id) ? ' open' : ''}><summary>Upcoming stops</summary><ul>${train.stops.map(([name, time]) => `<li>${escapeHtml(name)} · ${escapeHtml(time)}</li>`).join('')}</ul></details>` : ''}
            <button type="button" data-train-id="${escapeHtml(train.id)}" aria-label="Show ${escapeHtml(train.title)} on map">Show on map</button>
          </div>
        </div>
      </article>`).join('');
    if (focusedTrain) [...list.querySelectorAll('button')].find(button => button.dataset.trainId === focusedTrain)?.focus({ preventScroll: true });
  }

  addEventListener('message', event => {
    if (event.source !== frame.contentWindow || event.origin !== location.origin) return;
    if (event.data?.type !== 'mohawk-train-directory' || !Array.isArray(event.data.trains)) return;
    mapTrains = event.data.trains;
    renderMapTrains(mapTrains, event.data.status);
  });
  trainSearch.addEventListener('input', renderMapTrainResults);
  byId('mapTrainList').addEventListener('click', event => {
    const button = event.target.closest('button[data-train-id]');
    if (!button) return;
    pendingMapFocus = button.dataset.trainId;
    location.hash = 'map';
  });
  const requestTrains = () => sendToMap({ type: 'mohawk-request-trains' });
  frame.addEventListener('load', requestTrains);
  document.addEventListener('app-page-change', event => {
    activeLogTab = event.detail === 'train-log';
    if (event.detail === 'trains') requestTrains();
    if (activeLogTab && Date.now() - logChecked >= 60000) checkLog();
    if (event.detail === 'map' && pendingMapFocus) {
      sendToMap({ type: 'mohawk-focus-train', id: pendingMapFocus });
      pendingMapFocus = undefined;
    }
  });
  byId('trainLogPrevious').addEventListener('click', () => { page--; renderLogPage(); });
  byId('trainLogNext').addEventListener('click', () => { page++; renderLogPage(); });
  refresh.addEventListener('click', checkLog);
  function refreshVisibleLog() {
    if (activeLogTab && !document.hidden && Date.now() - logChecked >= 60000) checkLog();
  }
  setInterval(refreshVisibleLog, 60000);
  document.addEventListener('visibilitychange', refreshVisibleLog);
})();
