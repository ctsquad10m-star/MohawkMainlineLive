/* Compatibility bridge for the existing train and corridor rendering. */
(() => {
  'use strict';
  let currentMap;
  let currentTheme = 'dark';
  let reducedEffects = false;
  const baseTile = theme => `https://a.basemaps.cartocdn.com/${theme === 'light' ? 'light_all' : 'dark_all'}/{z}/{x}/{y}.png?key=cb1_28s6_2_927343ab0c211e0b246e6fbf`;
  const whenReady = (map, fn) => map.bridgeReady ? fn() : map.once('load', fn);
  const stationCenter = [-75.22324, 43.10416];
  const cityBuildingLayer = 'utica-buildings';
  const stationDetailLayer = 'utica-station-detail';
  const stationButton = document.getElementById('viewUtica3D');

  function setupUticaBuildings(map) {
    const layers = [
      { id: cityBuildingLayer, minZoom: 14, bounds: [-75.293, 43.064, -75.161, 43.133] },
      { id: 'utica-district-detail', minZoom: 16.4, bounds: [-75.239, 43.096, -75.211, 43.111] },
      { id: stationDetailLayer, minZoom: 16, bounds: [-75.228, 43.100, -75.219, 43.108] },
    ];
    const exhibit = document.createElement('button');
    exhibit.type = 'button';
    exhibit.className = 'utica-exhibit';
    exhibit.textContent = 'NYC 6721';
    exhibit.setAttribute('aria-label', 'New York Central 6721 historic display');
    const exhibitLocation = [-75.223585, 43.104508];
    const exhibitPin = new maplibregl.Marker({ element: exhibit, anchor: 'bottom', offset: [0, -10] })
      .setLngLat(exhibitLocation)
      .setPopup(new maplibregl.Popup({ offset: 26 }).setText('New York Central No. 6721 · 1913 ALCO 0-6-0 steam switcher · Static display'));
    let exhibitVisible = false;
    function sync() {
      if (!map.bridgeReady) return;
      const view = map.getBounds();
      const showExhibit = !reducedEffects && map.getPitch() >= 10 && map.getZoom() >= 17 &&
        view.contains(exhibitLocation);
      if (showExhibit !== exhibitVisible) {
        if (showExhibit) exhibitPin.addTo(map);
        else exhibitPin.remove();
        exhibitVisible = showExhibit;
      }
      for (const { id, minZoom, bounds: [west, south, east, north] } of layers) {
        const visible = !reducedEffects && map.getPitch() >= 10 && map.getZoom() >= minZoom &&
          view.getEast() >= west && view.getWest() <= east &&
          view.getNorth() >= south && view.getSouth() <= north;
        if (map.getLayer(id)) {
          map.setLayoutProperty(id, 'visibility', visible ? 'visible' : 'none');
        } else if (visible) {
          map.addSource(id, { type: 'geojson', data: `data/${id}.geojson?v=utica-district-3`, maxzoom: 17,
            attribution: '<a href="https://www.cityofutica.com/maps/gis-maps/index" target="_blank" rel="noopener">Utica GIS</a>' });
          map.addLayer({
            id, source: id, type: 'fill-extrusion', minzoom: minZoom,
            paint: {
              'fill-extrusion-height': ['get', 'h'],
              'fill-extrusion-base': ['coalesce', ['get', 'b'], 0],
              'fill-extrusion-color': ['coalesce', ['get', 'c'], '#667889'],
              'fill-extrusion-opacity': 1,
            },
          });
        }
      }
    }
    whenReady(map, sync);
    map.on('moveend', sync);
    stationButton.addEventListener('click', () => {
      stationButton.closest('details').open = false;
      map.easeTo({ center: stationCenter, pitch: 57, bearing: -28, zoom: 17.35 });
    });
    return sync;
  }
  let syncBuildings;
  const boundsFor = geojson => {
    const bounds = new maplibregl.LngLatBounds();
    const visit = value => {
      if (!Array.isArray(value)) return;
      if (typeof value[0] === 'number' && typeof value[1] === 'number') bounds.extend(value);
      else value.forEach(visit);
    };
    (geojson.features || []).forEach(feature => visit(feature.geometry?.coordinates));
    return { isValid: () => !bounds.isEmpty(), native: bounds };
  };
  let layerId = 0;
  let routeFrame;
  let routeEndpoints = [];
  const routeLayer = 'selected-train-route';
  const emptyRoute = { type: 'FeatureCollection', features: [] };
  const cameraLocations = [
    { name: 'Fairport', position: [-77.440718, 43.102663] },
    { name: 'I-481', position: [-76.051801, 43.063381] },
    { name: 'Sauquoit', position: [-75.280000, 43.119636] },
    { name: 'Utica Station', position: [-75.223937, 43.104344] },
  ];
  const compassDirections = ['North', 'North-northeast', 'Northeast', 'East-northeast', 'East', 'East-southeast', 'Southeast', 'South-southeast', 'South', 'South-southwest', 'Southwest', 'West-southwest', 'West', 'West-northwest', 'Northwest', 'North-northwest'];

  function cameraApproaches(trains, now) {
    const alerts = [];
    for (const train of trains) {
      const age = now - train.positionTime;
      if (!train.number || !Number.isFinite(age) || age < -30_000 || age > 180_000 || train.speed === 0) continue;
      const [lon, lat] = train.position;
      const radians = train.bearing * Math.PI / 180;
      const east = Math.sin(radians), north = Math.cos(radians);
      for (const camera of cameraLocations) {
        const dx = (camera.position[0] - lon) * 69 * Math.cos(lat * Math.PI / 180);
        const dy = (camera.position[1] - lat) * 69;
        const miles = Math.hypot(dx, dy);
        if (miles < .15 || miles > 4 || dx * east + dy * north < miles * .8) continue;
        const travelTime = train.speed > 0 ? miles / train.speed * 3_600_000 : 120_000;
        const expires = Math.min(now + 180_000, train.positionTime + travelTime);
        if (expires <= now) continue;
        alerts.push({
          id: JSON.stringify([train.id, camera.name]), name: camera.name, number: train.number,
          direction: compassDirections[Math.round(train.bearing / 22.5) % 16], miles, expires,
        });
      }
    }
    return alerts.sort((a, b) => a.miles - b.miles);
  }

  window.notifyAmtrakCameraApproaches = trains => {
    if (parent === window || document.hidden) return;
    parent.postMessage({ type: 'mohawk-camera-approaches', alerts: cameraApproaches(trains, Date.now()) },
      location.origin === 'null' ? '*' : location.origin);
  };
  function addCameraPins(map) {
    if (parent === window) return;
    const pins = cameraLocations.map(({ name, position }) => {
      const pin = document.createElement('button');
      pin.type = 'button';
      pin.className = 'map-camera-pin';
      pin.title = `Watch ${name}`;
      pin.setAttribute('aria-label', `Watch ${name} in the mini-player`);
      pin.innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="3" y="6" width="13" height="12" rx="2"/><path d="m16 10 5-3v10l-5-3z"/></svg>';
      pin.addEventListener('click', event => {
        event.stopPropagation();
        parent.postMessage({ type: 'mohawk-open-camera', name }, location.origin === 'null' ? '*' : location.origin);
      });
      return new maplibregl.Marker({ element: pin, anchor: 'center' }).setLngLat(position);
    });
    let shown = false;
    const sync = () => {
      const visible = map.getZoom() >= 9;
      if (visible === shown) return;
      shown = visible;
      pins.forEach(pin => { if (visible) pin.addTo(map); else pin.remove(); });
    };
    map.on('zoom', sync);
    sync();
  }
  let activeMarkerGroup;
  let routeFocusId;
  const exitRouteFocus = document.getElementById('exitRouteFocus');
  exitRouteFocus.addEventListener('click', () => dismissSelectedRoute(currentMap));
  let p42Trains = [];
  let selectedP42;
  let p42Layer;
  let p42Model;
  let p42Request = 0;
  const p42Panel = document.getElementById('p42Preview');
  const p42Status = document.getElementById('p42Status');

  function syncP42Markers() {
    const visibleId = currentMap.getZoom() >= p42Model?.consistMinZoom ? selectedP42?.id : undefined;
    currentMap.getContainer().querySelectorAll('[data-p42-id]').forEach(element => {
      element.classList.toggle('p42-model-active', element.dataset.p42Id === visibleId);
    });
  }

  function closeP42() {
    p42Request++;
    if (p42Layer && currentMap.getLayer(p42Layer.id)) currentMap.removeLayer(p42Layer.id);
    p42Layer = undefined;
    selectedP42 = undefined;
    p42Panel.hidden = true;
    syncP42Markers();
  }

  document.getElementById('closeP42Preview').addEventListener('click', closeP42);
  document.getElementById('toggleAmtrak').addEventListener('change', event => {
    if (!event.target.checked && !p42Panel.hidden) closeP42();
  });
  window.previewAmtrakP42 = async train => {
    if (!train) return;
    if (reducedEffects) {
      p42Status.textContent = 'Turn off reduced effects to open the 3D preview.';
      p42Panel.hidden = false;
      return;
    }
    closeP42();
    const request = p42Request;
    p42Panel.hidden = false;
    p42Status.textContent = 'Loading P42 model…';
    try {
      p42Model ??= await import('./p42-preview.js?v=consist');
      if (request !== p42Request) return;
      const latest = p42Trains.find(item => item.id === train.id);
      if (!latest) {
        p42Status.textContent = 'This train no longer has a reported heading.';
        return;
      }
      p42Layer = p42Model.createP42Layer(latest);
      currentMap.addLayer(p42Layer);
      selectedP42 = latest;
      syncP42Markers();
      p42Status.textContent = `Amtrak ${latest.number} · Representative P42 and five coaches`;
      const canvas = currentMap.getCanvas();
      const size = Math.min(canvas.clientWidth, canvas.clientHeight);
      const zoom = Math.max(p42Model.consistMinZoom, Math.min(18, 17.35 + Math.log2(size / 700)));
      currentMap.jumpTo({ center: p42Model.consistViewCenter(latest), bearing: latest.bearing + 125, pitch: 49, zoom });
    } catch (error) {
      console.error(error);
      if (request === p42Request) {
        closeP42();
        p42Status.textContent = '3D preview unavailable on this device.';
        p42Panel.hidden = false;
      }
    }
  };
  window.updateAmtrakP42 = trains => {
    p42Trains = trains;
    if (!selectedP42) return;
    const next = trains.find(item => item.id === selectedP42.id);
    if (!next) closeP42();
    else {
      const following = currentMap.getCenter().distanceTo(p42Model.consistViewCenter(selectedP42)) < 200;
      selectedP42 = next;
      p42Layer.update(next);
      if (following) currentMap.setCenter(p42Model.consistViewCenter(next));
    }
  };
  const canAnimateRoute = () => !reducedEffects && !matchMedia('(prefers-reduced-motion: reduce)').matches;

  function dismissSelectedRoute(map) {
    document.dispatchEvent(new Event('mohawk-train-route-dismissed'));
    if (routeFocusId) {
      routeFocusId = undefined;
      exitRouteFocus.hidden = true;
      activeMarkerGroup?.render();
    }
    if (!routeEndpoints.length) return;
    cancelAnimationFrame(routeFrame);
    if (!canAnimateRoute()) {
      drawSelectedRoute(map, null);
      return;
    }
    const start = performance.now();
    const lineOpacity = map.getPaintProperty(routeLayer, 'line-opacity');
    const pinOpacity = Number(routeEndpoints[0].getElement().style.opacity || 1);
    const fade = now => {
      const remaining = Math.max(0, 1 - (now - start) / 250);
      if (!remaining) {
        drawSelectedRoute(map, null);
        return;
      }
      map.setPaintProperty(routeLayer, 'line-opacity', lineOpacity * remaining);
      routeEndpoints.forEach(marker => { marker.getElement().style.opacity = String(pinOpacity * remaining); });
      routeFrame = requestAnimationFrame(fade);
    };
    routeFrame = requestAnimationFrame(fade);
  }

  function drawSelectedRoute(map, route) {
    cancelAnimationFrame(routeFrame);
    routeEndpoints.forEach(marker => marker.remove());
    routeEndpoints = [];
    const source = map.getSource(routeLayer);
    if (!route) {
      source?.setData(emptyRoute);
      return;
    }
    if (!source) {
      map.addSource(routeLayer, { type: 'geojson', data: emptyRoute, lineMetrics: true });
      map.addLayer({
        id: routeLayer, type: 'line', source: routeLayer,
        layout: { 'line-cap': 'round', 'line-join': 'round' },
        paint: { 'line-color': '#38df83', 'line-width': 4 },
      });
    }
    const coordinates = route.coordinates;
    map.getSource(routeLayer).setData({
      type: 'Feature', properties: {},
      geometry: { type: 'LineString', coordinates },
    });
    const color = '#38df83';
    const gradient = progress => ['step', ['line-progress'], color, progress, 'rgba(0,0,0,0)'];
    map.setPaintProperty(routeLayer, 'line-gradient', null);
    map.setPaintProperty(routeLayer, 'line-color', color);
    map.setPaintProperty(routeLayer, 'line-dasharray', route.approximate ? [2, 2] : null);
    map.setPaintProperty(routeLayer, 'line-opacity', 1);
    if (canAnimateRoute()) {
      const start = performance.now();
      const reveal = now => {
        const progress = Math.min(1, (now - start) / 1000);
        if (route.approximate) map.setPaintProperty(routeLayer, 'line-opacity', progress);
        else map.setPaintProperty(routeLayer, 'line-gradient', progress === 1 ? null : gradient(Math.max(0.001, progress)));
        if (progress < 1) routeFrame = requestAnimationFrame(reveal);
      };
      if (route.approximate) map.setPaintProperty(routeLayer, 'line-opacity', 0);
      else map.setPaintProperty(routeLayer, 'line-gradient', gradient(0.001));
      routeFrame = requestAnimationFrame(reveal);
    }
    for (const [index, label] of route.cities.entries()) {
      const pin = document.createElement('div');
      pin.className = 'selected-route-city';
      pin.textContent = `${index ? 'Destination' : 'Origin'} · ${label}`;
      routeEndpoints.push(new maplibregl.Marker({ element: pin, anchor: 'bottom' })
        .setLngLat(index ? coordinates.at(-1) : coordinates[0]).addTo(map));
    }
  }

  class LayerGroup {
    constructor() { this.markers = []; }
    clearLayers() { this.markers = []; }
    eachLayer(fn) { this.markers.forEach(fn); }
    addLayer(marker) { this.markers.push(marker); }
  }
  class MarkerGroup extends LayerGroup {
    constructor() { super(); this.displayed = []; this.openGroup = null; }
    addTo(map) {
      this.map = map;
      activeMarkerGroup = this;
      map.on('moveend', () => { this.openGroup = null; this.render(); });
      map.on('resize', () => this.render());
      whenReady(map, () => this.render());
      return this;
    }
    clearLayers() { super.clearLayers(); this.openGroup = null; this.render(); }
    addLayer(marker) { super.addLayer(marker); this.render(); }
    replaceLayers(markers) {
      this.markers = markers;
      this.openGroup = null;
      if (routeFocusId && !markers.some(marker => marker.routeFocusId === routeFocusId)) {
        dismissSelectedRoute(this.map);
        return;
      }
      this.render();
    }
    focusMarker(item) {
      whenReady(this.map, () => {
        if (!this.markers.includes(item)) return;
        if (routeFocusId && item.routeFocusId !== routeFocusId) dismissSelectedRoute(this.map);
        this.map.resize();
        this.map.jumpTo({ center: item.lngLat, zoom: Math.max(12, this.map.getZoom()) });
        this.openGroup = item;
        this.render(item);
      });
    }
    render(focus) {
      if (!this.map || !this.map.bridgeReady) return;
      this.displayed.forEach(marker => marker.remove());
      this.displayed = [];
      const groups = [];
      for (const marker of this.markers) {
        if (routeFocusId && marker.routeFocusId !== routeFocusId) continue;
        const point = this.map.project(marker.lngLat);
        const group = groups.find(item => Math.hypot(item.x - point.x, item.y - point.y) < 40);
        if (group) group.items.push(marker);
        else groups.push({ x: point.x, y: point.y, items: [marker] });
      }
      for (const group of groups) {
        if (group.items.length === 1) this.showMarker(group.items[0], undefined, group.items[0] === focus);
        else if (this.openGroup && group.items.includes(this.openGroup)) {
          group.items.forEach((marker, index) => {
            const angle = 2 * Math.PI * index / group.items.length;
            const radius = Math.max(48, group.items.length * 9);
            this.showMarker(marker, [Math.cos(angle) * radius, Math.sin(angle) * radius], marker === focus);
          });
        } else {
          const button = document.createElement('button');
          button.type = 'button'; button.className = 'train-cluster';
          button.textContent = group.items.length;
          button.setAttribute('aria-label', `${group.items.length} nearby trains and reports; click to expand`);
          button.addEventListener('click', () => { this.openGroup = group.items[0]; this.render(); });
          this.displayed.push(new maplibregl.Marker({ element: button }).setLngLat(group.items[0].lngLat).addTo(this.map));
        }
      }
    }
    showMarker(item, offset = [0, 0], open = false) {
      const element = document.createElement('button');
      element.type = 'button'; element.className = item.icon.className;
      if (item.previewId) {
        element.dataset.p42Id = item.previewId;
        element.classList.toggle('p42-model-active', this.map.getZoom() >= p42Model?.consistMinZoom && item.previewId === selectedP42?.id);
      }
      element.setAttribute('aria-label', item.title); element.title = item.title;
      element.innerHTML = item.icon.html;
      const popup = new maplibregl.Popup({ offset: 22, maxWidth: '340px', closeButton: true }).setHTML(item.content);
      if (item.openRoute) popup.on('open', () => {
        const content = popup.getElement();
        content.querySelector('.maplibregl-popup-close-button')?.addEventListener('click', () => dismissSelectedRoute(this.map), { capture: true, once: true });
        item.openRoute(content, Boolean(routeFocusId));
      });
      const marker = new maplibregl.Marker({ element, offset, anchor: 'center' }).setLngLat(item.lngLat).setPopup(popup).addTo(this.map);
      this.displayed.push(marker);
      if (open) marker.togglePopup();
    }
  }
  window.L = {
    map(id, options) {
      const map = new maplibregl.Map({ container: id, style: { version: 8, sources: { base: { type: 'raster', tiles: [baseTile(currentTheme)], tileSize: 256, attribution: '© <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener">OpenStreetMap</a> contributors © <a href="https://carto.com/attributions" target="_blank" rel="noopener">CARTO</a>' } }, layers: [{ id: 'base', type: 'raster', source: 'base' }] }, center: [-76.1, 43.1], zoom: 8, pitch: 45, maxZoom: options.maxZoom, attributionControl: false });
      map.bridgeReady = false;
      map.once('load', () => { map.bridgeReady = true; });
      syncBuildings = setupUticaBuildings(map);
      addCameraPins(map);
      map.on('zoom', () => { if (selectedP42) syncP42Markers(); });
      map.on('click', event => {
        if (event.originalEvent?.target === map.getCanvas()) dismissSelectedRoute(map);
      });
      map.addControl(new maplibregl.AttributionControl({ compact: false }), 'bottom-right');
      const nativeFit = map.fitBounds.bind(map);
      map.fitBounds = (bounds, opts) => nativeFit(bounds.native || bounds, { padding: 28, pitch: map.getPitch(), duration: 0, ...opts, ...(Array.isArray(opts?.padding) ? {padding: opts.padding[0]} : {}) });
      map.setView = (latlng, zoom) => { map.jumpTo({ center: [latlng[1], latlng[0]], zoom }); return map; };
      currentMap = map;
      return map;
    },
    layerGroup: () => new LayerGroup(),
    markerClusterGroup: () => new MarkerGroup(),
    tileLayer: () => ({ addTo() {} }),
    divIcon: options => options,
    marker(position, options) {
      return { lngLat: [position[1], position[0]], icon: options.icon, title: options.title, bindPopup(content) { this.content = content; return this; }, addTo(layer) { layer.addLayer(this); return this; } };
    },
    geoJSON(data, options) {
      const bounds = boundsFor(data), id = `rail-line-${++layerId}`;
      return { getBounds: () => bounds, addTo(map) {
        whenReady(map, () => {
          if (map.getSource(id)) return;
          map.addSource(id, { type: 'geojson', data });
          map.addLayer({ id, type: 'line', source: id, paint: { 'line-color': options.style.color, 'line-width': options.style.weight, 'line-opacity': options.style.opacity }, layout: { 'line-cap': 'round', 'line-join': 'round' } });
        });
        return this;
      } };
    }
  };
  window.resetMapView = () => currentMap?.easeTo({ pitch: 0, bearing: 0 });
  window.showSelectedTrainRoute = route => drawSelectedRoute(currentMap, route);
  window.fitSelectedTrainRoute = (coordinates, markerId) => {
    const bounds = new maplibregl.LngLatBounds();
    coordinates.forEach(coordinate => bounds.extend(coordinate));
    if (!p42Panel.hidden) closeP42();
    routeFocusId = markerId;
    exitRouteFocus.hidden = false;
    activeMarkerGroup?.render();
    currentMap.fitBounds(bounds, { padding: 56, maxZoom: 13 });
  };
  window.tiltMapView = () => {
    if (!reducedEffects) currentMap?.easeTo({ pitch: 45, bearing: 0 });
  };
  window.setMapAppearance = (theme, reduced) => {
    const wasReduced = reducedEffects;
    reducedEffects = reduced;
    stationButton.disabled = reduced;
    if (reduced && !p42Panel.hidden) closeP42();
    if (reduced !== wasReduced) {
      currentMap.setMaxPitch(reduced ? 0 : 60);
      if (reduced) currentMap.jumpTo({ pitch: 0, bearing: 0 });
      syncBuildings?.();
    }
    if (theme === currentTheme) return;
    currentTheme = theme;
    whenReady(currentMap, () => currentMap.getSource('base').setTiles([baseTile(currentTheme)]));
  };
})();
