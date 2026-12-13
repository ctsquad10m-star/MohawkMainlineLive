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
  const yardButton = document.getElementById('viewYard2455');

  function nearbyBuildingDetails(buildings, view) {
    const features = [];
    const xScale = 81400;
    const yScale = 111100;
    for (const { geometry, properties: { h, c } } of buildings.features) {
      const polygons = geometry.type === 'Polygon' ? [geometry.coordinates] : geometry.coordinates;
      const [lon, lat] = polygons[0][0][0];
      if (!view.contains([lon, lat])) continue;
      // The station district already has its own close-up geometry.
      if (lon > -75.239 && lon < -75.211 && lat > 43.096 && lat < 43.111) continue;
      for (const [ring, ...holes] of polygons) {
        const points = ring.map(([x, y]) => [(x - lon) * xScale, (y - lat) * yScale]);
        const signedArea = points.slice(1).reduce((sum, [x, y], i) =>
          sum + points[i][0] * y - points[i][1] * x, 0);
        let longestEdge;
        function rectangle(x, y, dx, dy, width, depth, b, top, color) {
          const corners = [[0, 0], [width, 0], [width, depth], [0, depth], [0, 0]]
            .map(([u, v]) => [lon + (x + u * dx - v * dy) / xScale, lat + (y + u * dy + v * dx) / yScale]);
          features.push({ type: 'Feature', properties: { b, h: top, c: color },
            geometry: { type: 'Polygon', coordinates: [corners] } });
        }
        for (let i = 1; i < points.length; i++) {
          const [x, y] = points[i - 1];
          const [endX, endY] = points[i];
          const length = Math.hypot(endX - x, endY - y);
          if (length < 4) continue;
          const dx = (endX - x) / length, dy = (endY - y) / length;
          if (!longestEdge || length > longestEdge.length) longestEdge = { x, y, dx, dy, length };
          const outside = signedArea > 0 ? -.24 : .04;
          const bays = Math.min(12, Math.floor(length / 3));
          for (let bay = 0; bay < bays; bay++) {
            const offset = (bay + .5) * length / bays - .55;
            const windowX = x + dx * offset - dy * outside;
            const windowY = y + dy * offset + dx * outside;
            for (let sill = 1.15; sill + 1.15 < h; sill += 2.9) {
              rectangle(windowX, windowY, dx, dy, 1.1, .20, sill, sill + 1.15, '#314953');
              if (length >= 13) rectangle(windowX - dx * .12, windowY - dy * .12,
                dx, dy, 1.34, .22, sill - .12, sill, '#b4ac9d');
            }
          }
          const trimOffset = signedArea > 0 ? -.15 : .01;
          if (length >= 8) rectangle(x - dy * trimOffset, y + dx * trimOffset,
            dx, dy, length, .14, h - .23, h + .03, '#aaa496');
        }
        if (!longestEdge || holes.length) continue;
        // Keep equipment on the roof even on irregular footprints.
        const { x, y, dx, dy, length } = longestEdge;
        const inward = signedArea > 0 ? 1 : -1;
        const width = Math.min(length * .28, 6);
        const depth = Math.min(length * .14, 3);
        const start = (length - width) / 2;
        const offset = inward > 0 ? .65 : -.65 - depth;
        const roofX = x + dx * start - dy * offset, roofY = y + dy * start + dx * offset;
        const fits = [[0,0],[width,0],[width,depth],[0,depth],[width/2,depth/2]].every(([u, v]) => {
          const px = roofX + u * dx - v * dy, py = roofY + u * dy + v * dx;
          let inside = false;
          for (let i = 1; i < points.length; i++) {
            const [a, b] = points[i - 1], [d, e] = points[i];
            if ((b > py) !== (e > py) && px < (d - a) * (py - b) / (e - b) + a) inside = !inside;
          }
          return inside;
        });
        if (fits) {
          const largeRoof = length >= 17;
          rectangle(roofX, roofY, dx, dy, width, depth, h, h + .35, '#535452');
          rectangle(roofX + dx * width * .2, roofY + dy * width * .2, dx, dy, width * .6, depth,
            h + .35, h + (largeRoof ? 1.05 : .85), largeRoof ? '#abab9f' : c);
          if (largeRoof) rectangle(roofX + dx * width * .38 - dy * depth * .26,
            roofY + dy * width * .38 + dx * depth * .26, dx, dy, width * .25, depth * .48,
            h + 1.05, h + 1.22, '#535c5c');
        }
      }
    }
    return { type: 'FeatureCollection', features };
  }

  function setupUticaBuildings(map) {
    const layers = [
      { id: cityBuildingLayer, minZoom: 14, bounds: [-75.293, 43.064, -75.161, 43.133] },
      { id: 'utica-district-detail', minZoom: 16.4, bounds: [-75.239, 43.096, -75.211, 43.111] },
      { id: stationDetailLayer, minZoom: 16, bounds: [-75.228, 43.100, -75.219, 43.108] },
    ];
    const neighborhoodId = 'utica-neighborhood-detail';
    const transportId = 'utica-transport';
    const buildingsUrl = 'data/utica-buildings.geojson?v=utica-neighborhoods';
    let buildings;
    let loadingBuildings = false;
    const yardLayer = 'utica-yard-2455';
    const yardArea = [-75.21692, 43.103426285];
    let yardModelRequest;
    function loadYardModel() {
      yardModelRequest ??= import('./yard-2455.js?v=c430-cab').catch(error => {
        yardModelRequest = undefined;
        throw error;
      });
      return yardModelRequest;
    }
    let mountingYardModel = false;
    function syncYard(view) {
      if (reducedEffects || map.getPitch() < 10 || map.getZoom() < 17.5 || !view.contains(yardArea) ||
        mountingYardModel || map.getLayer(yardLayer)) return;
      mountingYardModel = true;
      loadYardModel().then(model => map.addLayer(model.createYard2455Layer(
        current => !reducedEffects && current.getPitch() >= 10 && current.getBounds().contains(yardArea),
      ))).catch(error => console.warn('Utica yard model unavailable', error))
        .finally(() => { mountingYardModel = false; });
    }
    function syncTransport(view) {
      const visible = !reducedEffects && map.getPitch() >= 10 && map.getZoom() >= 15 &&
        view.getEast() >= -75.293 && view.getWest() <= -75.161 &&
        view.getNorth() >= 43.064 && view.getSouth() <= 43.133;
      const ids = [transportId + '-streets', transportId + '-rail', transportId + '-bridges'];
      if (map.getSource(transportId)) {
        for (const id of ids) map.setLayoutProperty(id, 'visibility', visible ? 'visible' : 'none');
        return;
      }
      if (!visible) return;
      map.addSource(transportId, { type: 'geojson', data: 'data/utica-transport.geojson?v=1', maxzoom: 17,
        attribution: '<a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener">OpenStreetMap</a>' });
      const beneathBuildings = map.getLayer(cityBuildingLayer) ? cityBuildingLayer : undefined;
      map.addLayer({ id: ids[0], source: transportId, type: 'line', minzoom: 15,
        filter: ['in', ['get', 'kind'], ['literal', ['main-road', 'street']]],
        paint: { 'line-color': ['match', ['get', 'kind'], 'main-road', '#515d65', '#38454d'],
          'line-width': ['interpolate', ['exponential', 2], ['zoom'], 15, 1.25, 20, 22],
          'line-opacity': .80 },
        layout: { 'line-cap': 'round', 'line-join': 'round' } }, beneathBuildings);
      map.addLayer({ id: ids[1], source: transportId, type: 'line', minzoom: 15,
        filter: ['in', ['get', 'kind'], ['literal', ['track', 'old-track']]],
        paint: { 'line-color': ['match', ['get', 'kind'], 'old-track', '#817160', '#ad9c85'],
          'line-width': ['interpolate', ['exponential', 2], ['zoom'], 15, .85, 20, 9],
          'line-opacity': .86 } }, beneathBuildings);
      map.addLayer({ id: ids[2], source: transportId, type: 'fill-extrusion', minzoom: 15,
        filter: ['==', ['geometry-type'], 'Polygon'],
        paint: { 'fill-extrusion-height': ['get', 'h'], 'fill-extrusion-base': ['get', 'b'],
          'fill-extrusion-color': ['get', 'c'] } });
    }
    function syncNeighborhood(view) {
      const visible = !reducedEffects && map.getPitch() >= 10 && map.getZoom() >= 17 &&
        view.getEast() >= -75.293 && view.getWest() <= -75.161 &&
        view.getNorth() >= 43.064 && view.getSouth() <= 43.133;
      const source = map.getSource(neighborhoodId);
      if (!visible) {
        if (source) map.setLayoutProperty(neighborhoodId, 'visibility', 'none');
        return;
      }
      if (!buildings) {
        if (loadingBuildings) return;
        loadingBuildings = true;
        fetch(buildingsUrl).then(response => {
          if (!response.ok) throw new Error('Utica building footprints unavailable');
          return response.json();
        }).then(data => {
          buildings = data;
          sync();
        }).catch(error => console.warn(error)).finally(() => { loadingBuildings = false; });
        return;
      }
      const data = nearbyBuildingDetails(buildings, view);
      if (source) {
        source.setData(data);
        map.setLayoutProperty(neighborhoodId, 'visibility', 'visible');
      } else {
        map.addSource(neighborhoodId, { type: 'geojson', data, maxzoom: 17 });
        map.addLayer({ id: neighborhoodId, source: neighborhoodId, type: 'fill-extrusion', minzoom: 17,
          paint: { 'fill-extrusion-height': ['get', 'h'], 'fill-extrusion-base': ['get', 'b'],
            'fill-extrusion-color': ['get', 'c'] } });
      }
    }
    function sync() {
      if (!map.bridgeReady) return;
      const view = map.getBounds();
      for (const { id, minZoom, bounds: [west, south, east, north] } of layers) {
        const visible = !reducedEffects && map.getPitch() >= 10 && map.getZoom() >= minZoom &&
          view.getEast() >= west && view.getWest() <= east &&
          view.getNorth() >= south && view.getSouth() <= north;
        if (map.getLayer(id)) {
          map.setLayoutProperty(id, 'visibility', visible ? 'visible' : 'none');
        } else if (visible) {
          map.addSource(id, { type: 'geojson', data: id === cityBuildingLayer ? buildingsUrl : `data/${id}.geojson?v=utica-city-detail`, maxzoom: 17,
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
      syncTransport(view);
      syncNeighborhood(view);
      syncYard(view);
    }
    whenReady(map, sync);
    map.on('moveend', sync);
    stationButton.addEventListener('click', () => {
      stationButton.closest('details').open = false;
      map.easeTo({ center: stationCenter, pitch: 57, bearing: -28, zoom: 17.35 });
    });
    yardButton.addEventListener('click', () => {
      yardButton.closest('details').open = false;
      map.easeTo({ center: yardArea, zoom: 21.4, pitch: 58, bearing: 165 });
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
    { name: 'Fostoria, OH', position: [-83.40773, 41.15346] },
    { name: 'Lake Shore Railway Museum', position: [-79.83864, 42.20965] },
    { name: 'Bergenfield, NJ', position: [-73.999881, 40.914212] },
    { name: 'Chester, MA', position: [-72.978436, 42.280085] },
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
      element.classList.toggle('favorite-marker', Boolean(item.isFavorite));
      element.classList.toggle('new-favorite-marker', Boolean(item.hasNewFavoriteReport));
      if (item.previewId) {
        element.dataset.p42Id = item.previewId;
        element.classList.toggle('p42-model-active', this.map.getZoom() >= p42Model?.consistMinZoom && item.previewId === selectedP42?.id);
      }
      element.setAttribute('aria-label', `${item.isFavorite ? 'Favorite locomotive · ' : ''}${item.hasNewFavoriteReport ? 'New report · ' : ''}${item.title}`); element.title = item.title;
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
      const map = new maplibregl.Map({ container: id, style: { version: 8, sources: { base: { type: 'raster', tiles: [baseTile(currentTheme)], tileSize: 256, maxzoom: 19, attribution: '© <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener">OpenStreetMap</a> contributors © <a href="https://carto.com/attributions" target="_blank" rel="noopener">CARTO</a>' } }, layers: [{ id: 'base', type: 'raster', source: 'base' }] }, center: [-76.1, 43.1], zoom: 8, pitch: 45, maxZoom: Math.max(22, options.maxZoom ?? 0), attributionControl: false });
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
      window.initPlaceSearch?.(map, () => reducedEffects);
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
