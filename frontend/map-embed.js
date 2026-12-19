(() => {
  "use strict";

  const REFRESH_MS = 60_000;
  const map = L.map("map", { zoomControl: true, attributionControl: false, maxZoom: 19 }).setView([43.1, -76.1], 8);
  const amtrakLayer = L.layerGroup();
  const heritageLayer = L.layerGroup();
  const trainDirectory = { amtrak: [], heritage: [] };
  let reportChoices = window.ReportPreferenceCore?.normalize();
  let lastHeritageData, lastAmtrakData, blueAlertSegments = [];
  const favoriteCore = window.LocomotiveFavorites;
  let favoriteUnits = new Set(), newFavoriteReports = new Set();
  function updateFavoriteMarkers() {
    heritageLayer.eachLayer(marker => { marker.isFavorite = false; marker.hasNewFavoriteReport = false; });
    for (const entry of trainDirectory.heritage) {
      if (!favoriteUnits.has(favoriteCore.entryKey(entry))) continue;
      entry.marker.isFavorite = true;
      if (newFavoriteReports.has(entry.id)) entry.marker.hasNewFavoriteReport = true;
    }
  }
  let directoryStatus = "Waiting for map data…";
  let heritageReady = false, amtrakReady = false;
  const parentOrigin = location.origin === "null" ? "*" : location.origin;
  function sendTrainDirectory() {
    if (parent === window) return;
    const trains = Object.values(trainDirectory).flat().map(({ marker, ...entry }) => entry);
    parent.postMessage({ type: "mohawk-train-directory", trains, status: directoryStatus, heritageReady, amtrakReady }, parentOrigin);
  }
  addEventListener("message", event => {
    if (parent === window || event.source !== parent || event.origin !== location.origin) return;
    if (event.data?.type === "mohawk-appearance") {
      const root = document.documentElement;
      const theme = event.data.theme === "light" ? "light" : "dark";
      const reduced = event.data.reduced === true;
      root.dataset.theme = theme;
      root.toggleAttribute("data-reduced-effects", reduced);
      document.getElementById("tiltView").disabled = reduced;
      window.setMapAppearance(theme, reduced);
    }
    if (event.data?.type === "mohawk-request-trains") sendTrainDirectory();
    if (event.data?.type === 'mohawk-report-preferences' && window.ReportPreferenceCore) {
      reportChoices = window.ReportPreferenceCore.normalize(event.data.value);
      if (lastAmtrakData) drawAmtrak(lastAmtrakData);
      if (lastHeritageData) drawHeritage(lastHeritageData);
      updateMarkerGroups(); sendTrainDirectory();
    }
    if (event.data?.type === "mohawk-favorite-units" && Array.isArray(event.data.units)) {
      favoriteUnits = new Set(event.data.units.slice(0, 100).map(favoriteCore.unitKey).filter(Boolean));
      newFavoriteReports = new Set(Array.isArray(event.data.newReports) ? event.data.newReports.slice(0, 4000) : []);
      updateFavoriteMarkers();
      updateMarkerGroups();
    }
    if (event.data?.type !== "mohawk-focus-train") return;
    const source = Object.keys(trainDirectory).find(key => trainDirectory[key].some(entry => entry.id === event.data.id));
    const entry = source && trainDirectory[source].find(item => item.id === event.data.id);
    if (!entry) {
      document.getElementById("mapStatus").textContent = "This train or report is no longer on the map.";
      return;
    }
    document.getElementById(source === "amtrak" ? "toggleAmtrak" : "toggleHeritage").checked = true;
    updateMarkerGroups();
    requestAnimationFrame(() => markerGroups.focusMarker?.(entry.marker));
  });
  const markerGroups = (L.markerClusterGroup ? L.markerClusterGroup({ maxClusterRadius: 40, showCoverageOnHover: false, spiderfyOnMaxZoom: true, spiderfyDistanceMultiplier: 1.5, removeOutsideVisibleBounds: false }) : L.layerGroup()).addTo(map);
  function updateMarkerGroups() {
    const markers = [];
    if (document.getElementById("toggleAmtrak").checked) amtrakLayer.eachLayer(marker => markers.push(marker));
    if (document.getElementById("toggleHeritage").checked) heritageLayer.eachLayer(marker => markers.push(marker));
    if (markerGroups.replaceLayers) {
      markerGroups.replaceLayers(markers);
    } else {
      markerGroups.clearLayers();
      markers.forEach(marker => markerGroups.addLayer(marker));
    }
  }
  let routeBounds;
  let networkBounds;
  const westernRailcamBounds = L.geoJSON({ type: "FeatureCollection", features: [
    { type: "Feature", properties: {}, geometry: { type: "MultiPoint", coordinates: [
      [-81.8599, 41.3758], [-83.4077, 41.1535], [-79.8390, 42.2100]
    ] } }
  ] }).getBounds();
  let corridorSegments = [];

  L.tileLayer("https://{s}.basemaps.cartocdn.com/dark_all/{z}/{x}/{y}{r}.png?key=cb1_28s6_2_927343ab0c211e0b246e6fbf", {
    maxZoom: 19,
    subdomains: "abcd",
    attribution: "© OpenStreetMap contributors © CARTO"
  }).addTo(map);

  const escapeHtml = value => String(value ?? "—").replace(/[&<>'"]/g, char => ({ "&":"&amp;", "<":"&lt;", ">":"&gt;", "'":"&#39;", '"':"&quot;" }[char]));
  const formatTime = value => {
    const date = value ? new Date(value) : null;
    return date && !Number.isNaN(date.valueOf()) ? date.toLocaleTimeString([], { hour: "numeric", minute: "2-digit" }) : "Unavailable";
  };
  const railroadFor = report => {
    const id = String(report.loco || "").trim().toUpperCase();
    const match = id.match(/^(CSXT|CSX|BNSF|NYSW|NYS&W|AMTK|AMTRAK|MHWA|NS|CN|CPKC|CP|UP)(?=[\s#-]|\d|$)/);
    if (!match) return "OTHER";
    return ({ CSXT: "CSX", "NYS&W": "NYSW", AMTK: "AMTRAK", CP: "CPKC" })[match[1]] || match[1];
  };
  const displayedRailroads = new Set(["NYSW", "CSX", "AMTRAK", "BNSF"]);
  const isExcludedHeritageReport = report => {
    if (!report || typeof report !== "object" || !displayedRailroads.has(railroadFor(report))) return true;
    const operator = railroadFor({ loco: report.train });
    if (operator !== "OTHER" && !displayedRailroads.has(operator)) return true;
    // Keep the earlier removal of explicitly identified NS and W&LE trains.
    const excludedOperator = /^(?:(?:NS|WE|WLE)(?=[\s#:-]|\d|$)|NORFOLK\s+SOUTHERN\b|WHEELING\s*(?:&|AND)\s*LAKE\s*ERIE\b)/i;
    return excludedOperator.test(String(report.train || "").trim());
  };
  const amtrakPhaseScheme = report => railroadFor(report) === "AMTRAK" && /\bphase[\s-]*(?:iii|ii|3|2)(?![a-z0-9])/i.test(String(report.loco || ""));
  const amtrakImage = specialPhase => specialPhase ? "images/amtrak-phase-front-145.png" : "images/amtrak-standard-front-102.png";
  const heritageImages = {
    CSX: "images/heritage-csx.png", BNSF: "images/heritage-bnsf.png",
    CN: "images/heritage-cn.png", UP: "images/heritage-up.png",
    NYSW: "images/heritage-nysw.webp", NS: "images/heritage-ns.webp",
  };
  const defaultHeritageImage = "images/heritage-default.png";
  const reportImage = report => {
    const railroad = railroadFor(report);
    if (railroad === "AMTRAK") return amtrakImage(amtrakPhaseScheme(report));
    if (railroad === "MHWA") {
      const unit = String(report.loco).match(/^MHWA[\s#-]*(\d+)(?![a-z0-9])/i)?.[1];
      if (unit === "2455") return "images/heritage-mhwa-2455.webp";
      if (unit === "2026" || unit === "250") return "images/heritage-mhwa-america250.webp";
    }
    return heritageImages[railroad] || defaultHeritageImage;
  };
  // Original miniature illustrations inspired by common paint schemes; no railroad logos.
  const locomotiveArt = railroad => {
    if (railroad === "AMTRAK") return `<svg viewBox="0 0 100 100" aria-hidden="true"><path d="M18 90 22 39Q24 16 37 10Q50 5 63 10Q76 16 78 39L82 90 69 96H31Z" fill="#c6ced7" stroke="#fff" stroke-width="2.2"/><path d="M24 38Q26 17 38 13Q50 9 62 13Q74 17 76 38L73 46Q50 51 27 46Z" fill="#183e69"/><path d="M29 31Q30 22 37 20L47 20V34L29 35ZM53 20h10q7 2 8 11v4l-18-1Z" fill="#bbd8e2" stroke="#f4f9fa" stroke-width="1.5"/><path d="M22 46Q50 56 78 46L79 56Q50 66 21 56Z" fill="#173c67"/><path d="M21 58Q50 68 79 58L80 63Q50 73 20 63Z" fill="#c74e47"/><path d="M22 66Q50 75 78 66L79 80Q50 87 21 80Z" fill="#bdc7cf"/><circle cx="46" cy="42" r="3" fill="#fff5c1"/><circle cx="54" cy="42" r="3" fill="#fff5c1"/><circle cx="30" cy="70" r="3" fill="#fff5c1"/><circle cx="70" cy="70" r="3" fill="#fff5c1"/><path d="M20 81 31 91H69L80 81M38 90h24v6H38Z" fill="#283542" stroke="#fff" stroke-width="1.8"/></svg>`;
    const schemes = {
      CSX: ["#173b70", "#f4c42e", "#173b70"], BNSF: ["#d7631f", "#d7631f", "#173b2d"],
      NYSW: ["#e4c126", "#e4c126", "#24292e"], NS: ["#252a2e", "#252a2e", "#f0f1ed"],
      CN: ["#242b30", "#bd3736", "#f4f2e8"], CPKC: ["#a83235", "#a83235", "#e9e9df"],
      UP: ["#e4bb34", "#e4bb34", "#b43b3c"], MIXED: ["#5d6470", "#76808b", "#dedbd3"], OTHER: ["#596a78", "#778995", "#d7e0e6"]
    };
    const [cab, nose, stripe] = schemes[railroad] || schemes.OTHER;
    const schemeMarks = railroad === "NS" ? `<path d="M31 54h38v5H31zm0 9h38v5H31zm0 9h38v5H31z" fill="#f4f4ef"/>` : railroad === "BNSF" ? `<path d="M30 64 70 57v6L30 70z" fill="#f1ce55"/><path d="M30 72 70 65v4L30 76z" fill="#20342c"/>` : railroad === "NYSW" ? `<path d="M31 57h38v6H31zm0 13h38v5H31z" fill="#24292e"/>` : `<path d="M31 65h38v5H31z" fill="${stripe}"/>`;
    return `<svg viewBox="0 0 100 100" aria-hidden="true"><path d="M14 88V39L20 23 28 14H72L80 23 86 39V88L76 96H24Z" fill="${cab}" stroke="#f4f7f8" stroke-width="2.5"/><path d="M25 28 31 21H46V38H24ZM54 21H69L75 28 76 38H54Z" fill="#b9d7df" stroke="#e7f0f2" stroke-width="1.7"/><path d="M19 39H81L78 47H22Z" fill="#18212a"/><rect x="24" y="40" width="16" height="5" rx="1" fill="#f3f1d8"/><rect x="60" y="40" width="16" height="5" rx="1" fill="#f3f1d8"/><rect x="46" y="41" width="8" height="6" rx="2" fill="#fff2b4"/><path d="M31 49H69V79H31Z" fill="${nose}" stroke="#e4e9e9" stroke-width="1.4"/>${schemeMarks}<path d="M16 46v34m68-34v34M16 50h11v31M84 50H73v31M16 69h11m46 0h11" fill="none" stroke="#f7f7ed" stroke-width="2"/><circle cx="36" cy="80" r="3.8" fill="#fff3b6" stroke="#efeff0"/><circle cx="64" cy="80" r="3.8" fill="#fff3b6" stroke="#efeff0"/><path d="M16 84H84L75 94H25Z" fill="#252f39" stroke="#f1f4f4" stroke-width="2"/><path d="M41 83h18l-1.5 10h-15Z" fill="#161c21" stroke="#e8eeee" stroke-width="1.8"/><path d="M30 16l2-4h5m33 4-2-4h-5" fill="none" stroke="#e9eeee" stroke-width="2"/></svg>`;
  };
  const markerIcon = (railroad, label, source, imagePath = amtrakImage(false)) => {
    const colorClass = ({ AMTRAK: "amtrak", CSX: "csx", BNSF: "bnsf", NYSW: "nysw", NS: "ns", CN: "cn", CPKC: "cpkc", UP: "up", MIXED: "mixed" })[railroad] || "other";
    const art = locomotiveArt(railroad) + (imagePath ? `<img src="${imagePath}" alt="" onload="this.previousElementSibling.style.visibility='hidden'" onerror="this.hidden=true">` : "");
    return L.divIcon({
      className: `train-icon railroad-${colorClass} source-${source}`,
      html: `<div class="rail-badge"><div class="rail-badge-round">${art}</div><span class="rail-badge-label">${escapeHtml(label || "REPORT")}</span></div>`,
      iconSize: [58, 48], iconAnchor: [29, 19], popupAnchor: [0, -19]
    });
  };
  const popup = (title, values, note) => `<section><h2 class="popup-title">${escapeHtml(title)}</h2><dl class="popup-grid">${values.map(([label, value]) => `<dt>${escapeHtml(label)}</dt><dd>${escapeHtml(value)}</dd>`).join("")}</dl>${note ? `<p class="popup-note">${escapeHtml(note)}</p>` : ""}</section>`;

  async function fetchJson(path) {
    const response = await fetch(`${path}${path.includes("?") ? "&" : "?"}t=${Date.now()}`, { cache: "no-store" });
    if (!response.ok) throw new Error(`${path} returned ${response.status}`);
    return response.json();
  }

  async function loadRoute() {
    const geojson = await fetchJson("data/mohawk.geojson");
    blueAlertSegments = geojson.features?.length ? favoriteCore.blueSegments(geojson) : [];
    const glow = L.geoJSON(geojson, { style: { color: "#1f94ff", weight: 9, opacity: .18 } }).addTo(map);
    const line = L.geoJSON(geojson, { style: { color: "#60baff", weight: 3, opacity: .95 } }).addTo(map);
    routeBounds = line.getBounds();
    if (routeBounds.isValid()) map.fitBounds(routeBounds, { padding: [28, 28] });
    return glow;
  }

  async function loadCorridors() {
    const geojson = await fetchJson("data/heritage-corridors.geojson");
    if (geojson.type !== "FeatureCollection" || !Array.isArray(geojson.features) || !geojson.features.length || geojson.exceededTransferLimit) throw new Error("Corridor geometry unavailable or incomplete");
    const line = L.geoJSON(geojson, { style: { color: "#e8aa5c", weight: 2, opacity: .65 }, interactive: false }).addTo(map);
    networkBounds = line.getBounds();
    corridorSegments = geojson.features.flatMap(feature => {
      const g = feature.geometry;
      if (!g) return [];
      const paths = g.type === "LineString" ? [g.coordinates] : g.type === "MultiLineString" ? g.coordinates : [];
      return paths.flatMap(path => path.slice(1).map((end, index) => ({ start: path[index], end, name: feature.properties.SUBDIV || "Selected corridor", favoriteAlert: favoriteCore.mainRouteFeature(feature.properties) })));
    });
  }

  function nearbyCorridor(lat, lon, favoriteOnly = false) {
    if (favoriteOnly) return favoriteCore.nearAlertRoute(lat, lon, corridorSegments);
    const scale = Math.cos(lat * Math.PI / 180);
    let best = null, bestDistance = 1.0;
    for (const segment of corridorSegments) {
      const ax = (segment.start[0] - lon) * scale * 69.17, ay = (segment.start[1] - lat) * 69.17;
      const bx = (segment.end[0] - lon) * scale * 69.17, by = (segment.end[1] - lat) * 69.17;
      if (Math.min(Math.abs(ax), Math.abs(bx)) > 3 && ax * bx > 0) continue;
      if (Math.min(Math.abs(ay), Math.abs(by)) > 3 && ay * by > 0) continue;
      const dx = bx - ax, dy = by - ay, length = dx * dx + dy * dy;
      const t = length ? Math.max(0, Math.min(1, -(ax * dx + ay * dy) / length)) : 0;
      const distance = Math.hypot(ax + t * dx, ay + t * dy);
      if (distance < bestDistance) { bestDistance = distance; best = segment.name; }
    }
    return best;
  }

  function stopTime(value, timezone) {
    if (!value) return "Unavailable";
    const date = new Date(value);
    if (Number.isNaN(date.valueOf())) return "Unavailable";
    try { return new Intl.DateTimeFormat(undefined, { hour: "numeric", minute: "2-digit", timeZone: timezone || undefined, timeZoneName: "short" }).format(date); }
    catch (_) { return new Intl.DateTimeFormat(undefined, { hour: "numeric", minute: "2-digit", timeZoneName: "short" }).format(date); }
  }

  function timingStatus(stop) {
    if (!stop || !stop.schArr || !stop.arr) return { label: "Timing unavailable", kind: "unknown" };
    const scheduled = Date.parse(stop.schArr), estimate = Date.parse(stop.arr);
    if (!Number.isFinite(scheduled) || !Number.isFinite(estimate)) return { label: "Timing unavailable", kind: "unknown" };
    const minutes = Math.round((estimate - scheduled) / 60000);
    if (minutes > 0) return { label: `${minutes} min late`, kind: "late" };
    if (minutes < 0) return { label: `${Math.abs(minutes)} min early`, kind: "early" };
    return { label: "On time", kind: "on-time" };
  }

  function arrivalCountdown(estimate, now = Date.now()) {
    const arrival = typeof estimate === "number" ? estimate : Date.parse(estimate);
    if (!Number.isFinite(arrival)) return "Estimate unavailable";
    const minutes = Math.ceil((arrival - now) / 60000);
    if (minutes <= 0) return "Estimated arrival time passed";
    if (minutes < 60) return `About ${minutes} min`;
    const hours = Math.floor(minutes / 60), remainder = minutes % 60;
    return `About ${hours} hr${remainder ? ` ${remainder} min` : ""}`;
  }

  function amtrakDetails(train) {
    const stations = train.stations.filter(station => station && typeof station === "object");
    const activeStops = stations.filter(station => !["cancelled", "canceled"].includes(String(station.status || "").toLowerCase()));
    const completed = activeStops.filter(station => String(station.status || "").toLowerCase() === "departed").length;
    const upcoming = activeStops.filter(station => String(station.status || "").toLowerCase() !== "departed").slice(0, 4);
    const next = upcoming[0], utica = stations.find(station => station.code === "UCA");
    const uticaIndex = stations.indexOf(utica);
    const headingToUtica = utica && String(utica.status || "").toLowerCase() === "enroute" && !stations.slice(uticaIndex + 1).some(station => String(station.status || "").toLowerCase() === "departed");
    const uticaArrival = headingToUtica && utica.arr ? Date.parse(utica.arr) : NaN;
    const timing = timingStatus(next);
    return { activeStops, completed, upcoming, next, utica, headingToUtica, uticaArrival, timing };
  }

  function amtrakPopup(train) {
    const { activeStops, completed, upcoming, next, utica, headingToUtica, uticaArrival, timing } = amtrakDetails(train);
    const uticaCountdown = headingToUtica ? `<dt>Utica arrival</dt><dd${Number.isFinite(uticaArrival) ? ` data-utica-arrival="${uticaArrival}"` : ""}>${escapeHtml(arrivalCountdown(utica.arr))}</dd>` : "";
    const percent = activeStops.length ? Math.round(completed / activeStops.length * 100) : 0;
    const positionTime = train.lastValTS && !Number.isNaN(Date.parse(train.lastValTS)) ? new Date(train.lastValTS).toLocaleString() : "Unavailable";
    const stops = upcoming.length ? upcoming.map(stop => {
      const estimate = stopTime(stop.arr, stop.tz), scheduled = stopTime(stop.schArr, stop.tz);
      const state = timingStatus(stop);
      return `<li class="amtrak-stop"><div><strong>${escapeHtml(stop.name || stop.code || "Unnamed stop")}</strong><span>${escapeHtml(stop.status || "Status unavailable")} · ${escapeHtml(state.label)}</span></div><div class="amtrak-stop-time"><strong>${escapeHtml(estimate)}</strong><span>Scheduled ${escapeHtml(scheduled)}</span></div></li>`;
    }).join("") : '<li class="amtrak-empty">No upcoming stops available.</li>';
    return `<div class="amtrak-popup"><div class="amtrak-popup-head"><div><span class="amtrak-kicker">LIVE AMTRAK</span><h2>Train ${escapeHtml(train.trainNum)}</h2><p>${escapeHtml(train.routeName || "Route unavailable")}</p></div><span class="amtrak-timing ${timing.kind}">${escapeHtml(timing.label)}</span></div><p class="amtrak-timing-note">Timing based on next stop’s estimated arrival.</p><div class="amtrak-progress-head"><strong>Route progress</strong><span>${completed} of ${activeStops.length} stops departed</span></div><div class="amtrak-progress" role="progressbar" aria-label="Stops departed" aria-valuemin="0" aria-valuemax="${activeStops.length}" aria-valuenow="${completed}"><span style="width:${percent}%"></span></div><dl class="popup-grid amtrak-details"><dt>Next stop</dt><dd>${escapeHtml(next?.name || "Unavailable")}</dd><dt>Utica status</dt><dd>${escapeHtml(utica?.status || "Unavailable")}</dd>${uticaCountdown}<dt>Position updated</dt><dd>${escapeHtml(positionTime)}</dd></dl><div class="amtrak-stops-head"><strong>Upcoming stops</strong><span>Station local time</span></div><ul class="amtrak-stops">${stops}</ul><p class="popup-note">Passenger train with Utica in its stop list · Amtraker / Amtrak. Estimates may change.</p></div>`;
  }

  let routeSelection = 0;
  let stationLookup;
  let symbolLookup;
  const routeSymbol = report => String(report.train || "").trim().replace(/\s+/g, " ").toUpperCase();
  function headingBearing(heading) {
    const directions = ["N", "NNE", "NE", "ENE", "E", "ESE", "SE", "SSE", "S", "SSW", "SW", "WSW", "W", "WNW", "NW", "NNW"];
    const value = String(heading ?? "").trim().toUpperCase();
    const index = directions.indexOf(value);
    if (index >= 0) return index * 22.5;
    if (/^\d{1,3}(?:\.\d+)?$/.test(value) && Number(value) <= 360) return Number(value) % 360;
    return null;
  }
  const hasDirection = direction => /^(?:[NSEW]|[NS][EW]|(?:(?:north|south)(?:[ -]?(?:east|west))?|east|west)(?:[ -]?bound)?)$/i.test(String(direction || "").trim());

  function decodeRoute(encoded) {
    if (typeof encoded !== "string" || !/^[?-~]+$/.test(encoded)) return [];
    let latitude = 0, longitude = 0, index = 0;
    function readOffset() {
      let value = 0, shift = 0, chunk;
      do {
        if (index >= encoded.length || shift > 25) throw new Error("Invalid route polyline");
        chunk = encoded.charCodeAt(index++) - 63;
        value |= (chunk & 31) << shift;
        shift += 5;
      } while (chunk >= 32);
      return value & 1 ? ~(value >> 1) : value >> 1;
    }
    const coordinates = [];
    while (index < encoded.length) {
      latitude += readOffset();
      longitude += readOffset();
      if (Math.abs(latitude) > 9000000 || Math.abs(longitude) > 18000000) return [];
      coordinates.push([longitude / 100000, latitude / 100000]);
    }
    return coordinates;
  }

  async function showRoute(status, loadRoute, markerId) {
    const selection = ++routeSelection;
    window.showSelectedTrainRoute?.(null);
    status.textContent = loadRoute ? "Loading route…" : "";
    if (!loadRoute) return;
    try {
      const route = await loadRoute();
      if (selection !== routeSelection) return;
      if (!route || route.coordinates.length < 2 || !route.cities.every(Boolean)) {
        status.textContent = "No mapped route is available for this train.";
        return;
      }
      window.showSelectedTrainRoute?.(route);
      status.textContent = route.note;
      if (route.id) {
        const link = document.createElement("a");
        link.href = "https://heritageunits.com/train/symbols/view/" + route.id;
        link.textContent = "Heritage Units symbol";
        link.target = "_blank";
        link.rel = "noopener";
        status.append(" ", link);
      }
      const fit = document.createElement("button");
      fit.type = "button";
      fit.textContent = "Fit route";
      fit.onclick = () => window.fitSelectedTrainRoute?.(route.coordinates, markerId);
      status.append(" ", fit);
    } catch {
      if (selection === routeSelection) status.textContent = "Route data is temporarily unavailable.";
    }
  }

  async function amtrakRoute(train) {
    stationLookup ??= fetchJson("https://api.amtraker.com/v3/stations").catch(error => {
      stationLookup = null;
      throw error;
    });
    const stations = await stationLookup;
    const stops = train.stations.filter(stop => stop && !stop.bus)
      .map(stop => stations[stop.code]);
    if (stops.length < 2 || stops.some(stop => !Number.isFinite(stop?.lon) || !Number.isFinite(stop.lat))) return null;
    const cities = [stops[0].city || stops[0].name, stops.at(-1).city || stops.at(-1).name];
    try {
      const published = await heritageRoute({ train: "AMTK " + train.trainNum, direction: train.heading });
      const near = (point, station) => point && Math.hypot(point[0] - station.lon, point[1] - station.lat) < .15;
      if (published && near(published.coordinates[0], stops[0]) && near(published.coordinates.at(-1), stops.at(-1))) {
        return { ...published, cities };
      }
    } catch {
      // The Amtrak station sequence remains available if the symbol catalog is offline.
    }
    return {
      coordinates: stops.map(stop => [stop.lon, stop.lat]),
      cities,
      approximate: true,
      note: "Scheduled stops · dashed line shows the stop sequence.",
    };
  }

  async function heritageRoute(report) {
    symbolLookup ??= fetchJson("data/heritage-symbol-routes.json").catch(error => {
      symbolLookup = null;
      throw error;
    });
    const routes = await symbolLookup;
    const record = routes[routeSymbol(report)];
    if (!record || !Number.isInteger(record.id)) return null;
    return {
      coordinates: decodeRoute(record.route),
      cities: [record.start?.name?.split(" (")[0], record.end?.name?.split(" (")[0]],
      id: record.id,
      note: "Published symbol route · reported direction: " + report.direction + ".",
    };
  }

  function drawAmtrak(data) {
    if (!data || typeof data !== "object" || Array.isArray(data) || !Object.values(data).every(Array.isArray)) {
      throw new Error("Amtrak feed returned an invalid train directory");
    }
    lastAmtrakData = data;
    const trains = Object.values(data).flat().filter(train => (!reportChoices || window.ReportPreferenceCore.allows(reportChoices, 'amtrak', 'AMTRAK')) && train && Array.isArray(train.stations) && train.stations.some(station => station?.code === "UCA") && Number.isFinite(train.lat) && Number.isFinite(train.lon));
    amtrakLayer.clearLayers();
    const entries = [];
    const previews = [];
    for (const train of trains) {
      const id = JSON.stringify(["amtrak", train.trainID ?? train.trainNum, train.routeName]);
      const bearing = headingBearing(train.heading);
      const positionTime = Date.parse(train.lastValTS);
      const approachingUtica = favoriteCore.approachingUtica(train) && Boolean(favoriteCore.nearBlueRoute(train.lat, train.lon, blueAlertSegments));
      const preview = bearing === null ? null : { id, number: train.trainNum, position: [train.lon, train.lat], bearing };
      if (preview) previews.push({ ...preview, positionTime, approachingUtica, speed: Number(train.velocity ?? NaN) });
      const previewButton = preview ? '<button type="button" class="fit-route p42-preview-button">View 3D train</button>' : '';
      const marker = L.marker([train.lat, train.lon], { icon: markerIcon("AMTRAK", train.trainNum, "passenger"), keyboard: true, title: `Amtrak ${train.trainNum}` })
        .bindPopup(amtrakPopup(train) + previewButton + '<p class="train-route-status" aria-live="polite"></p>', { maxWidth: 340, minWidth: 265, maxHeight: 260 })
        .addTo(amtrakLayer);
      const { next, timing, utica, uticaArrival, upcoming, completed, activeStops } = amtrakDetails(train);
      if (preview) marker.previewId = id;
      marker.routeFocusId = id;
      marker.openRoute = (element, focused) => {
        if (!focused) showRoute(element.querySelector(".train-route-status"), train.trainNum && hasDirection(train.heading) ? () => amtrakRoute(train) : null, id);
        element.querySelector(".p42-preview-button")?.addEventListener("click", () => window.previewAmtrakP42?.(preview));
      };
      entries.push({
        id,
        marker, title: `Amtrak ${train.trainNum}`, subtitle: train.routeName || "Live Amtrak",
        kind: "Live Amtrak", railroad: "AMTRAK", image: amtrakImage(false),
        favoriteAlertEligible: approachingUtica,
        reportedAt: positionTime,
        details: [["Timing", timing.label], ["Next stop", next?.name || next?.code], ["Utica status", utica?.status],
          ["Estimated Utica arrival", Number.isFinite(uticaArrival) ? stopTime(uticaArrival, utica.tz) : null],
          ["Position updated", Number.isFinite(Date.parse(train.lastValTS)) ? new Date(train.lastValTS).toLocaleString() : null]],
        progress: { completed, total: activeStops.length },
        stops: upcoming.map(stop => [stop.name || stop.code, stopTime(stop.arr || stop.schArr, stop.tz)]),
      });
    }
    trainDirectory.amtrak = entries;
    window.updateAmtrakP42?.(previews);
    window.notifyAmtrakCameraApproaches?.(previews.filter(preview => preview.approachingUtica));
    return trains.length;
  }

  function drawHeritage(data) {
    if (!Array.isArray(data.raw?.map)) throw new Error("Heritage source has no map reports");
    lastHeritageData = data;
    heritageLayer.clearLayers();
    const locations = data.raw.map;
    let count = 0;
    const entries = [];
    for (const location of locations) {
      if (!Number.isFinite(location.lat) || !Number.isFinite(location.lon)) continue;
      const corridor = nearbyCorridor(location.lat, location.lon);
      if (!corridor) continue;
      const reports = Array.isArray(location.reports) ? location.reports.filter(report => !isExcludedHeritageReport(report) && (!reportChoices || window.ReportPreferenceCore.allows(reportChoices, 'heritage', railroadFor(report)))) : [];
      if (!reports.length) continue;
      const favoriteAlertEligible = Boolean(favoriteCore.nearBlueRoute(location.lat, location.lon, blueAlertSegments));
      const canShowRoute = report => routeSymbol(report) && hasDirection(report.direction);
      const cards = reports.map((report, index) => {
        const loco = report.loco || "Locomotive not reported";
        const direction = String(report.direction || "Unknown");
        const time = report.spottedOn ? new Date(Number(report.spottedOn) * 1000) : null;
        const path = reportImage(report);
        const image = path === defaultHeritageImage ? "" : `<img class="report-locomotive-image" src="${path}" alt="" loading="lazy">`;
        const card = popup(loco, [["Train", report.train || "Not reported"], ["Direction", direction], ["Reported", time && !Number.isNaN(time.valueOf()) ? time.toLocaleString() : "Not reported"]], "");
        const button = reports.length > 1 && canShowRoute(report)
          ? `<button type="button" data-route-choice="${index}">Show ${escapeHtml(report.train)}</button><p class="train-route-status" aria-live="polite"></p>` : "";
        return `<article class="heritage-report-card">${image}${card}${button}</article>`;
      });
      const railroads = [...new Set(reports.map(railroadFor))];
      const images = new Set(reports.map(reportImage));
      const railroad = railroads.length === 1 && images.size === 1 ? railroads[0] : "MIXED";
      const image = railroad === "MIXED" ? defaultHeritageImage : images.values().next().value;
      const markerId = JSON.stringify(["heritage-location", location.lat, location.lon]);
      const label = reports.length === 1 ? (reports[0].train || String(reports[0].loco || "REPORT").split(" - ")[0]) : `${reports.length} REPORTS`;
      const marker = L.marker([location.lat, location.lon], { icon: markerIcon(railroad, label, "heritage", image), keyboard: true, title: `${reports.length} Heritage Units reports at ${location.name}` })
        .bindPopup(`<div><strong>${escapeHtml(location.name)}</strong><p>Near ${escapeHtml(corridor)} · ${reports.length} report(s)</p><p class="train-route-status" aria-live="polite"></p>${cards.join("<hr>")}<p class="popup-note">Marker images are representative; numbers shown on them may differ from the report. Within approximately one mile of a selected rail segment. The actual track is not verified; these are sightings, not live positions.</p></div>`, { maxHeight: 300 })
        .addTo(heritageLayer);
      marker.routeFocusId = markerId;
      marker.openRoute = (element, focused) => {
        const status = element.querySelector(".train-route-status");
        if (!focused) showRoute(status, reports.length === 1 && canShowRoute(reports[0]) ? () => heritageRoute(reports[0]) : null, markerId);
        const reportStatuses = element.querySelectorAll(".heritage-report-card .train-route-status");
        element.querySelectorAll("[data-route-choice]").forEach(button => {
          button.onclick = () => {
            reportStatuses.forEach(item => { item.textContent = ""; });
            showRoute(button.nextElementSibling, () => heritageRoute(reports[Number(button.dataset.routeChoice)]), markerId);
          };
        });
      };
      reports.forEach((report, index) => {
        const time = new Date(Number(report.spottedOn) * 1000);
        entries.push({
          id: JSON.stringify(["heritage", report.id ?? [location.lat, location.lon, report.loco, report.spottedOn, index]]),
          marker, title: report.loco || "Locomotive not reported", subtitle: location.name || corridor,
          kind: "Heritage Units sighting", railroad: railroadFor(report), image: reportImage(report),
          reportedAt: report.spottedOn && Number.isFinite(+time) ? +time : null,
          favoriteAlertEligible,
          details: [["Train symbol", report.train], ["Direction", report.direction], ["Nearby corridor", corridor],
            ["Reported", report.spottedOn && Number.isFinite(+time) ? time.toLocaleString() : null]],
        });
      });
      count += reports.length;
    }
    trainDirectory.heritage = entries;
    updateFavoriteMarkers();
    return count;
  }

  async function refresh() {
    symbolLookup = null;
    const status = document.getElementById("mapStatus");
    if (!corridorSegments.length) throw new Error("Corridor geometry has not loaded");

    const [amtrak, heritage] = await Promise.allSettled([fetchJson("https://api.amtraker.com/v3/trains"), fetchJson("data/heritage_raw.json")]);
    let amtrakMessage = "Amtrak feed offline · retrying", heritageMessage = "Heritage feed unavailable";
    if (amtrak.status === "fulfilled") {
      try { drawAmtrak(amtrak.value); amtrakMessage = ""; amtrakReady = true; } catch (error) { console.error(error); }
    } else console.error(amtrak.reason);
    if (amtrakMessage && trainDirectory.amtrak.length) amtrakMessage = "Amtrak feed offline · showing last positions";
    if (heritage.status === "fulfilled") {
      try {
        drawHeritage(heritage.value); heritageMessage = ""; heritageReady = true;
      } catch (error) { console.error(error); }
    } else console.error(heritage.reason);
    updateMarkerGroups();
    status.textContent = [amtrakMessage, heritageMessage].filter(Boolean).join(" • ");
    directoryStatus = status.textContent ? `${status.textContent}. Showing any last available entries.` : "";
    sendTrainDirectory();
  }

  document.getElementById("resetView").addEventListener("click", () => window.resetMapView());
  document.getElementById("tiltView").addEventListener("click", () => window.tiltMapView());
  document.getElementById("toggleAmtrak").addEventListener("change", updateMarkerGroups);
  function updateCountdowns() {
    if (document.hidden) return;
    document.querySelectorAll("[data-utica-arrival]").forEach(element => {
      element.textContent = arrivalCountdown(Number(element.dataset.uticaArrival));
    });
  }
  setInterval(updateCountdowns, 30_000);
  document.getElementById("toggleHeritage").addEventListener("change", updateMarkerGroups);
  document.getElementById("fitRoute").addEventListener("click", () => routeBounds?.isValid() && map.fitBounds(routeBounds, { padding: [28, 28] }));
  document.getElementById("fitNetwork").addEventListener("click", () => networkBounds?.isValid() && map.fitBounds(networkBounds, { padding: [28, 28] }));
  document.getElementById("fitWesternRailcams").addEventListener("click", () => westernRailcamBounds.isValid() && map.fitBounds(westernRailcamBounds, { padding: [48, 48], maxZoom: 9 }));

  let lastRefresh = -Infinity;
  let refreshing = false;
  async function refreshWhenVisible() {
    if (document.hidden || refreshing || Date.now() - lastRefresh < REFRESH_MS) return;
    refreshing = true;
    lastRefresh = Date.now();
    try {
      await Promise.all([
        routeBounds || loadRoute(),
        networkBounds || loadCorridors(),
      ]);
      await refresh();
    } catch (error) {
      console.error(error);
      document.getElementById("mapStatus").textContent = "Live data is temporarily unavailable. Retrying automatically.";
      directoryStatus = "Map data is temporarily unavailable.";
      sendTrainDirectory();
    } finally {
      refreshing = false;
    }
  }
  refreshWhenVisible();
  if (parent !== window) parent.postMessage({ type: "mohawk-map-ready" }, parentOrigin);
  setInterval(refreshWhenVisible, REFRESH_MS);
  document.addEventListener("mohawk-train-route-dismissed", () => { routeSelection++; });
  document.addEventListener("visibilitychange", () => {
    updateCountdowns();
    refreshWhenVisible();
  });
})();
