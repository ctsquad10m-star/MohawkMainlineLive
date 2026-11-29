(() => {
  "use strict";

  const REFRESH_MS = 60_000;
  const map = L.map("map", { zoomControl: true, attributionControl: false }).setView([43.1, -76.1], 8);
  const amtrakLayer = L.layerGroup().addTo(map);
  const heritageLayer = L.layerGroup().addTo(map);
  let routeBounds;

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

  function drawAmtrak(data) {
    amtrakLayer.clearLayers();
    const trains = Array.isArray(data.trains) ? data.trains : [];
    for (const train of trains) {
      if (!Number.isFinite(Number(train.latitude)) || !Number.isFinite(Number(train.longitude))) continue;
      L.marker([train.latitude, train.longitude], { icon: markerIcon("amtrak", train.direction), keyboard: true, title: `Amtrak ${train.trainNum}` })
        .bindPopup(popup(`Amtrak ${train.trainNum}`, [["Route", train.route], ["Direction", train.direction === "E" ? "Eastbound" : "Westbound"], ["Next stop", train.nextStop], ["Status", train.status]], "Live passenger position • Amtraker / Amtrak"))
        .addTo(amtrakLayer);
    }
    document.getElementById("amtrakCount").textContent = trains.length;
    return trains.length;
  }

  function drawHeritage(data) {
    heritageLayer.clearLayers();
    const trains = Array.isArray(data.trains) ? data.trains : [];
    for (const train of trains) {
      if (!Number.isFinite(Number(train.latitude)) || !Number.isFinite(Number(train.longitude))) continue;
      L.marker([train.latitude, train.longitude], { icon: markerIcon("heritage", train.direction), keyboard: true, title: `${train.provider || "Freight"} ${train.trainNum}` })
        .bindPopup(popup(`${train.provider || "Freight"} ${train.trainNum}`, [["Reported location", train.location], ["Direction", train.direction === "E" ? "Eastbound" : train.direction === "W" ? "Westbound" : train.direction], ["Locomotive", (train.locomotives || []).join(", ") || "Not reported"], ["Report time", train.spottedOn ? formatTime(train.spottedOn * 1000) : "Not reported"]], "Heritage Units sighting report; not a dispatch or guaranteed live position."))
        .addTo(heritageLayer);
    }
    document.getElementById("heritageCount").textContent = trains.length;
    return trains.length;
  }

  async function refresh() {
    const status = document.getElementById("mapStatus");
    status.textContent = "Refreshing…";
    const [amtrak, heritage] = await Promise.all([fetchJson("data/trains.json"), fetchJson("data/freight.json")]);
    const amtrakCount = drawAmtrak(amtrak);
    const heritageCount = drawHeritage(heritage);
    const refreshed = new Date();
    document.getElementById("updatedAt").textContent = formatTime(refreshed);
    status.textContent = `${amtrakCount} Amtrak • ${heritageCount} Heritage Units • refreshed ${formatTime(refreshed)}`;
  }

  document.getElementById("toggleAmtrak").addEventListener("change", event => event.target.checked ? amtrakLayer.addTo(map) : map.removeLayer(amtrakLayer));
  document.getElementById("toggleHeritage").addEventListener("change", event => event.target.checked ? heritageLayer.addTo(map) : map.removeLayer(heritageLayer));
  document.getElementById("fitRoute").addEventListener("click", () => routeBounds?.isValid() && map.fitBounds(routeBounds, { padding: [28, 28] }));

  Promise.all([loadRoute(), refresh()]).catch(error => {
    console.error(error);
    document.getElementById("mapStatus").textContent = "Live data is temporarily unavailable. Retrying automatically.";
  });
  setInterval(() => refresh().catch(error => { console.error(error); document.getElementById("mapStatus").textContent = "Refresh failed; retrying automatically."; }), REFRESH_MS);
})();
