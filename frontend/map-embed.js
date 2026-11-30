(() => {
  "use strict";

  const REFRESH_MS = 60_000;
  const map = L.map("map", { zoomControl: true, attributionControl: false }).setView([43.1, -76.1], 8);
  const amtrakLayer = L.layerGroup().addTo(map);
  const heritageLayer = L.layerGroup().addTo(map);
  let routeBounds;
  let networkBounds;
  let corridorSegments = [];

  L.tileLayer("https://{s}.basemaps.cartocdn.com/dark_all/{z}/{x}/{y}{r}.png?key=cb1_28s6_2_927343ab0c211e0b246e6fbf", {
    maxZoom: 19,
    subdomains: "abcd",
    attribution: "© OpenStreetMap contributors © CARTO"
  }).addTo(map);

  const escapeHtml = value => String(value ?? "—").replace(/[&<>'"]/g, char => ({ "&":"&amp;", "<":"&lt;", ">":"&gt;", "'":"&#39;", '"':"&quot;" }[char]));
  const directionAngle = direction => ({ E: 90, W: 270, N: 0, S: 180, NE: 45, NW: 315, SE: 135, SW: 225 }[String(direction || "").toUpperCase()] ?? 45);
  const formatTime = value => {
    const date = value ? new Date(value) : null;
    return date && !Number.isNaN(date.valueOf()) ? date.toLocaleTimeString([], { hour: "numeric", minute: "2-digit" }) : "Unavailable";
  };
  const markerIcon = (kind, direction) => L.divIcon({
    className: `train-icon ${kind}`,
    html: `<div class="marker" style="--heading:${directionAngle(direction)}deg"><span>➤</span></div>`,
    iconSize: [30, 30], iconAnchor: [15, 15]
  });
  const popup = (title, values, note) => `<section><h2 class="popup-title">${escapeHtml(title)}</h2><dl class="popup-grid">${values.map(([label, value]) => `<dt>${escapeHtml(label)}</dt><dd>${escapeHtml(value)}</dd>`).join("")}</dl>${note ? `<p class="popup-note">${escapeHtml(note)}</p>` : ""}</section>`;

  async function fetchJson(path) {
    const response = await fetch(`${path}${path.includes("?") ? "&" : "?"}t=${Date.now()}`, { cache: "no-store" });
    if (!response.ok) throw new Error(`${path} returned ${response.status}`);
    return response.json();
  }

  async function loadRoute() {
    const geojson = await fetchJson("data/mohawk.geojson");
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
      return paths.flatMap(path => path.slice(1).map((end, index) => ({ start: path[index], end, name: feature.properties.SUBDIV || "Selected corridor" })));
    });
  }

  function nearbyCorridor(lat, lon) {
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

  function drawAmtrak(data) {
    amtrakLayer.clearLayers();
    const trains = Object.values(data).flat().filter(train => train && Array.isArray(train.stations) && train.stations.some(station => station.code === "UCA") && Number.isFinite(train.lat) && Number.isFinite(train.lon));
    for (const train of trains) {
      const next = train.stations.find(station => !["departed", "cancelled", "canceled"].includes(String(station.status || "").toLowerCase()));
      const utica = train.stations.find(station => station.code === "UCA");
      L.marker([train.lat, train.lon], { icon: markerIcon("amtrak", train.heading), keyboard: true, title: `Amtrak ${train.trainNum}` })
        .bindPopup(popup(`Amtrak ${train.trainNum}`, [["Route", train.routeName], ["Next stop", next?.name || "Unavailable"], ["Utica status", utica.status || "Unavailable"], ["Position updated", train.lastValTS ? new Date(train.lastValTS).toLocaleString() : "Unavailable"]], "Passenger train with Utica in its stop list • Amtraker / Amtrak"))
        .addTo(amtrakLayer);
    }
    document.getElementById("amtrakCount").textContent = trains.length;
    return trains.length;
  }

  function drawHeritage(data) {
    if (!Array.isArray(data.raw?.map)) throw new Error("Heritage source has no map reports");
    heritageLayer.clearLayers();
    const locations = data.raw.map;
    let count = 0;
    for (const location of locations) {
      if (!Number.isFinite(location.lat) || !Number.isFinite(location.lon)) continue;
      const corridor = nearbyCorridor(location.lat, location.lon);
      if (!corridor) continue;
      const reports = Array.isArray(location.reports) ? location.reports : [];
      if (!reports.length) continue;
      const cards = reports.map(report => {
        const loco = report.loco || "Locomotive not reported";
        const direction = String(report.direction || "Unknown");
        const time = report.spottedOn ? new Date(Number(report.spottedOn) * 1000) : null;
        return popup(loco, [["Train", report.train || "Not reported"], ["Direction", direction], ["Reported", time && !Number.isNaN(time.valueOf()) ? time.toLocaleString() : "Not reported"]], "");
      });
      L.marker([location.lat, location.lon], { icon: markerIcon("heritage"), keyboard: true, title: `${reports.length} Heritage Units reports at ${location.name}` })
        .bindPopup(`<div><strong>${escapeHtml(location.name)}</strong><p>Near ${escapeHtml(corridor)} · ${reports.length} report(s)</p>${cards.join("<hr>")}<p class="popup-note">Within approximately one mile of a selected rail segment. The actual track is not verified; these are sightings, not live positions.</p></div>`, { maxHeight: 300 })
        .addTo(heritageLayer);
      count += reports.length;
    }
    document.getElementById("heritageCount").textContent = count;
    return count;
  }

  async function refresh() {
    const status = document.getElementById("mapStatus");
    if (!corridorSegments.length) throw new Error("Corridor geometry has not loaded");
    status.textContent = "Refreshing…";
    const [amtrak, heritage] = await Promise.allSettled([fetchJson("https://api.amtraker.com/v3/trains"), fetchJson("data/heritage_raw.json")]);
    let amtrakMessage = "Amtrak unavailable", heritageMessage = "Heritage feed unavailable";
    if (amtrak.status === "fulfilled") {
      try { amtrakMessage = `${drawAmtrak(amtrak.value)} Amtrak`; } catch (error) { console.error(error); }
    } else console.error(amtrak.reason);
    if (heritage.status === "fulfilled") {
      try {
        heritageMessage = `${drawHeritage(heritage.value)} Heritage reports · snapshot ${heritage.value.updated || "time unavailable"}`;
      } catch (error) { console.error(error); }
    } else console.error(heritage.reason);
    const refreshed = new Date();
    document.getElementById("updatedAt").textContent = formatTime(refreshed);
    status.textContent = `${amtrakMessage} • ${heritageMessage} • checked ${formatTime(refreshed)}`;
  }

  document.getElementById("toggleAmtrak").addEventListener("change", event => event.target.checked ? amtrakLayer.addTo(map) : map.removeLayer(amtrakLayer));
  document.getElementById("toggleHeritage").addEventListener("change", event => event.target.checked ? heritageLayer.addTo(map) : map.removeLayer(heritageLayer));
  document.getElementById("fitRoute").addEventListener("click", () => routeBounds?.isValid() && map.fitBounds(routeBounds, { padding: [28, 28] }));
  document.getElementById("fitNetwork").addEventListener("click", () => networkBounds?.isValid() && map.fitBounds(networkBounds, { padding: [28, 28] }));

  Promise.all([loadRoute(), loadCorridors()]).then(refresh).catch(error => {
    console.error(error);
    document.getElementById("mapStatus").textContent = "Live data is temporarily unavailable. Retrying automatically.";
  });
  setInterval(() => (corridorSegments.length ? refresh() : Promise.all([loadRoute(), loadCorridors()]).then(refresh)).catch(error => { console.error(error); document.getElementById("mapStatus").textContent = "Refresh failed; retrying automatically."; }), REFRESH_MS);
})();
