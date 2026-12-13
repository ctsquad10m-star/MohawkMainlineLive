/* Town and city lookup, loaded only by the map page. */
(() => {
  'use strict';
  window.initPlaceSearch = (map, reducedEffects = () => false) => {
    const panel = document.getElementById('placeSearch');
    const form = document.getElementById('placeSearchForm');
    const input = document.getElementById('placeSearchInput');
    const results = document.getElementById('placeSearchResults');
    const status = document.getElementById('placeSearchStatus');
    const submit = form.querySelector('button[type="submit"]');
    const summary = panel.querySelector('summary');
    const cache = new Map();
    let request, revision = 0, marker;
    const hint = 'Try a town or city with its state.';

    function cancel() {
      revision++;
      request?.abort();
      request = undefined;
      form.setAttribute('aria-busy', 'false');
      submit.disabled = false;
    }
    function close(restoreFocus = false) {
      panel.open = false;
      cancel();
      if (restoreFocus) summary.focus({ preventScroll: true });
    }
    function showPlaces(features) {
      results.replaceChildren();
      const seen = new Set();
      for (const feature of features) {
        const p = feature?.properties, point = feature?.geometry?.coordinates;
        if (!p?.name || feature.geometry?.type !== 'Point' || !Array.isArray(point) ||
            !Number.isFinite(point[0]) || !Number.isFinite(point[1]) ||
            Math.abs(point[0]) > 180 || Math.abs(point[1]) > 90) continue;
        const region = [...new Set([p.state || p.county, p.country].filter(Boolean))].join(', ');
        const key = [p.name, region].join('|').toLowerCase();
        if (seen.has(key)) continue;
        seen.add(key);
        const item = document.createElement('li');
        const button = document.createElement('button');
        button.type = 'button';
        const name = document.createElement('strong');
        const detail = document.createElement('span');
        name.textContent = p.name;
        detail.textContent = region;
        button.append(name, detail);
        button.addEventListener('click', () => {
          const zoom = p.osm_value === 'city' ? 11 : 12;
          map.stop();
          map.easeTo({ center: point.slice(0, 2), zoom, duration: reducedEffects() ||
            matchMedia('(prefers-reduced-motion: reduce)').matches ? 0 : 650 });
          marker?.remove();
          const pin = document.createElement('div');
          pin.className = 'place-search-marker';
          pin.title = [p.name, region].filter(Boolean).join(', ');
          pin.setAttribute('role', 'img');
          pin.setAttribute('aria-label', pin.title);
          marker = new maplibregl.Marker({ element: pin }).setLngLat(point.slice(0, 2)).addTo(map);
          input.value = [p.name, p.state].filter(Boolean).join(', ');
          close(true);
        });
        item.append(button);
        results.append(item);
        if (seen.size === 6) break;
      }
      status.textContent = seen.size ? `${seen.size} ${seen.size === 1 ? 'place' : 'places'} found. Select one to view.` :
        'No towns or cities found. Try adding the state.';
    }

    form.addEventListener('submit', async event => {
      event.preventDefault();
      cancel();
      results.replaceChildren();
      const query = input.value.trim().replace(/\s+/g, ' ');
      if (query.length < 2) {
        status.textContent = 'Enter at least two characters.';
        input.focus();
        return;
      }
      const key = query.toLowerCase();
      if (cache.has(key)) { showPlaces(cache.get(key)); return; }
      const current = revision;
      const controller = new AbortController();
      request = controller;
      const timeout = setTimeout(() => controller.abort(), 10000);
      status.textContent = 'Searching…';
      form.setAttribute('aria-busy', 'true');
      submit.disabled = true;
      try {
        const url = new URL(form.dataset.geocoderUrl);
        url.search = new URLSearchParams({ q: query, limit: '6', lang: 'en' }).toString();
        for (const place of ['city', 'town', 'village', 'hamlet']) url.searchParams.append('osm_tag', 'place:' + place);
        const center = map.getCenter();
        url.searchParams.set('lat', String(center.lat));
        url.searchParams.set('lon', String(center.lng));
        const response = await fetch(url, { signal: controller.signal, credentials: 'omit' });
        if (!response.ok) throw new Error('Search unavailable');
        const data = await response.json();
        if (current !== revision || !panel.open) return;
        if (!Array.isArray(data.features)) throw new Error('Search unavailable');
        cache.set(key, data.features);
        if (cache.size > 30) cache.delete(cache.keys().next().value);
        showPlaces(data.features);
      } catch {
        if (current === revision && panel.open) status.textContent = 'Search is unavailable right now. Please try again.';
      } finally {
        clearTimeout(timeout);
        if (current === revision) {
          request = undefined;
          submit.disabled = false;
          form.setAttribute('aria-busy', 'false');
        }
      }
    });
    input.addEventListener('input', () => {
      cancel();
      results.replaceChildren();
      status.textContent = hint;
      if (!input.value) { marker?.remove(); marker = undefined; }
    });
    input.addEventListener('keydown', event => {
      if (event.key === 'ArrowDown' && results.querySelector('button')) {
        event.preventDefault(); results.querySelector('button').focus();
      }
    });
    results.addEventListener('keydown', event => {
      if (!['ArrowDown', 'ArrowUp'].includes(event.key)) return;
      const buttons = [...results.querySelectorAll('button')];
      const next = buttons.indexOf(document.activeElement) + (event.key === 'ArrowDown' ? 1 : -1);
      event.preventDefault();
      (buttons[Math.min(buttons.length - 1, next)] || input).focus();
    });
    panel.addEventListener('keydown', event => {
      if (event.key === 'Escape') { event.preventDefault(); close(true); }
    });
    panel.addEventListener('toggle', () => {
      if (panel.open) input.focus({ preventScroll: true });
      else { cancel(); if (!results.children.length) status.textContent = hint; }
    });
    document.getElementById('closePlaceSearch').addEventListener('click', () => close(true));
    document.addEventListener('pointerdown', event => {
      if (panel.open && !panel.contains(event.target)) close();
    });
  };
})();
