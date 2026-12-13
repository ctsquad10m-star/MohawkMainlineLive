(() => {
  'use strict';

  const byId = id => document.getElementById(id);
  const escapeHtml = value => String(value ?? '').replace(/[&<>"']/g, char => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
  })[char]);
  const frame = byId('mapFrame');
  const mapOrigin = location.origin === 'null' ? '*' : location.origin;
  let pendingMapFocus;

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
    if (event.detail === 'trains') requestTrains();
    if (event.detail === 'map' && pendingMapFocus) {
      sendToMap({ type: 'mohawk-focus-train', id: pendingMapFocus });
      pendingMapFocus = undefined;
    }
  });
})();
