(() => {
  'use strict';
  const core = window.DetectorTimer;
  const key = 'uca-detector-timers-v1';
  const colors = ['#72c7ff', '#ffc76b', '#9ee6b6', '#d3b0ff', '#ffa5ae'];
  const form = document.getElementById('detectorForm');
  const select = document.getElementById('detectorSelect');
  const feedback = document.getElementById('detectorFeedback');
  const reports = document.getElementById('detectorReports');
  const dock = document.getElementById('detectorDock');
  const speedSlider = document.getElementById('detectorSpeed');
  const speedValue = document.getElementById('detectorSpeedValue');
  function showSpeed() {
    speedValue.value = speedSlider.value + ' mph';
    speedSlider.setAttribute('aria-valuetext', speedValue.value);
  }
  speedSlider.addEventListener('input', showSpeed);
  showSpeed();
  let data, map, mapReady = false, selectedPage = location.hash.slice(1);
  let state = { reports: [], history: [] };
  let markers = new Map();
  let pins = new Map();
  let loadPromise;
  let loadingMap = false;
  const escape = value => String(value ?? '').replace(/[&<>"']/g, char => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[char]));
  const localTime = stamp => new Date(stamp).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
  function restore() {
    try {
      const saved = JSON.parse(localStorage.getItem(key));
      if (!saved) return;
      state.history = Array.isArray(saved.history) ? saved.history.filter(h => typeof h.detector === 'string' &&
        typeof h.track === 'string' && Number.isFinite(h.mph) && h.mph >= 5 && h.mph <= 100).slice(-150) : [];
      state.reports = Array.isArray(saved.reports) ? saved.reports.filter(r => typeof r.id === 'string' &&
        data.detectors.some(d => d.id === r.detector && d.mp === r.mp) && ['1','2','Other'].includes(r.track) &&
        Number.isFinite(r.started) && r.started <= Date.now() && r.started > Date.now() - 86400000 &&
        Number.isFinite(r.duration) && r.duration > 0 && Number.isFinite(r.earliest) && Number.isFinite(r.latest) &&
        Number.isFinite(r.speedEstimate) && typeof r.notes === 'string' && r.notes.length <= 240 &&
        (!r.pausedAt || Number.isFinite(r.pausedAt) && r.pausedAt >= r.started)).slice(0,5) : [];
      for (const report of state.reports) {
        if (report.timingAdjustment !== 120000) {
          const adjustment = 120000 - (report.timingAdjustment || 0);
          for (const field of ['duration', 'earliest', 'latest']) report[field] += adjustment;
          report.timingAdjustment = 120000;
        }
      }
    } catch { /* A blocked or empty store still allows timers for this visit. */ }
  }
  function save() {
    try { localStorage.setItem(key, JSON.stringify(state)); }
    catch { feedback.textContent = 'Timers are running for this visit. This browser could not save them.'; }
  }
  const detectorFor = report => data.detectors.find(d => d.id === report.detector);
  function countdown(report) {
    const now = report.pausedAt || Date.now();
    const remaining = report.started + report.duration - now;
    if (report.pausedAt) return 'Paused';
    if (remaining <= 0) return 'Estimate elapsed';
    const minutes = Math.floor(remaining / 60000);
    const seconds = Math.floor(remaining / 1000) % 60;
    return minutes >= 60 ? Math.floor(minutes/60) + 'h ' + minutes%60 + 'm' : '~' + minutes + ':' + String(seconds).padStart(2,'0');
  }
  function chooseDetector() {
    const detector = data.detectors.find(d => d.id === select.value);
    for (const [id,pin] of pins) pin.setAttribute('aria-pressed', String(id === select.value));
    feedback.textContent = 'Toward Utica · ' + Math.abs(detector.mp-core.stationMp).toFixed(1) +
      ' rail miles · detector location from DefectDetector.NET.';
  }
  function render() {
    if (!data) return;
    reports.innerHTML = state.reports.length ? state.reports.map((report, index) => {
      const detector = detectorFor(report), color = colors[index], appearance = core.trainAppearance(report.axles);
      return '<article class="detector-report" style="--timer-color:' + color + '"><header class="detector-report-heading"><img class="detector-report-image" src="' + appearance.image + '" alt="Representative ' + appearance.label + ' locomotive" width="54" height="66"><div><h2>' +
        appearance.label + ' · ' + escape(detector.name) + ' · Track ' + escape(report.track) + '</h2><p>QC ' + detector.mp.toFixed(1) + ' → Utica QC 237.5' + '</p><small>Representative image · axle-count estimate</small></div></header><strong data-countdown="' + escape(report.id) + '">' +
        countdown(report) + '</strong><progress max="1" value="' + core.progress(report) + '" aria-label="Estimated progress"></progress><p>' +
        escape(report.basis) + ' · ' + report.speedEstimate.toFixed(1) + ' mph' + (report.sampleCount ? ' · ' + report.sampleCount + ' confirmed passes' : '') +
        '</p><p data-arrival="' + escape(report.id) + '"></p><p>' +
        (report.axles ? escape(report.axles) + ' axles' : 'Axles unspecified') + '</p>' +
        (report.notes ? '<p>' + escape(report.notes) + '</p>' : '') +
        '<div class="report-actions"><button data-action="pause" data-id="' + escape(report.id) + '">' +
        (report.pausedAt ? 'Resume' : 'Pause') + '</button><button data-action="pass" data-id="' + escape(report.id) +
        '">Confirm station pass</button><button data-action="remove" data-id="' + escape(report.id) +
        '">Remove</button></div></article>';
    }).join('') : '<p>No timers yet. Choose a detector and track to add a train.</p>';
    dock.innerHTML = state.reports.map((report, index) => {
      const d = detectorFor(report), appearance = core.trainAppearance(report.axles);
      return '<a href="#scanner" data-timer-widget="' + escape(report.id) + '" style="--timer-color:' + colors[index] + '"><img class="detector-widget-image" src="' + appearance.image + '" alt=""><span>' + appearance.label + ' · ' + escape(d.name) + ' · Track ' +
        escape(report.track) + '</span><strong data-countdown="' + escape(report.id) + '">' + countdown(report) +
        '</strong><small data-milepost="' + escape(report.id) + '"></small></a>';
    }).join('');
    dock.hidden = !state.reports.length || selectedPage === 'scanner';
    document.getElementById('addDetectorTrain').disabled = state.reports.length >= 5;
    syncMarkers();
    tick();
  }
  function tick() {
    if (!data || document.hidden) return;
    for (const report of state.reports) {
      const d = detectorFor(report), fraction = core.progress(report);
      const approaching = core.isApproaching(report);
      document.querySelectorAll('[data-timer-widget]').forEach(widget => {
        if (widget.dataset.timerWidget === report.id) widget.classList.toggle('is-approaching', approaching);
      });
      document.querySelectorAll('[data-countdown]').forEach(el => {
        if (el.dataset.countdown === report.id) el.textContent = countdown(report);
      });
      const card = [...reports.querySelectorAll('[data-arrival]')].find(el => el.dataset.arrival === report.id);
      if (card) {
        card.textContent = report.pausedAt ? 'Estimate paused. Resume when movement is expected.' :
          'Estimated window ' + localTime(report.started+report.earliest) + '–' + localTime(report.started+report.latest) +
          ' · center ' + localTime(report.started+report.duration);
        card.closest('article').querySelector('progress').value = fraction;
        card.closest('article').classList.toggle('is-approaching', approaching);
      }
      const small = [...dock.querySelectorAll('[data-milepost]')].find(el => el.dataset.milepost === report.id);
      if (small) small.textContent = 'Est. QC ' + (d.mp+(core.stationMp-d.mp)*fraction).toFixed(1) + ' → 237.5';
      if (selectedPage === 'scanner') markers.get(report.id)?.setLngLat(core.routePoint(d.route, fraction));
    }
  }
  function syncMarkers() {
    if (!mapReady) return;
    for (const [id,marker] of markers) if (!state.reports.some(r => r.id === id)) { marker.remove(); markers.delete(id); }
    state.reports.forEach((report,index) => {
      const appearance = core.trainAppearance(report.axles);
      let marker = markers.get(report.id);
      if (!marker) {
        const el = document.createElement('div');
        el.className = 'detector-train';
        const image = document.createElement('img');
        image.src = appearance.image;
        image.alt = '';
        image.width = 26; image.height = 32;
        el.append(image);
        el.setAttribute('role', 'img');
        marker = new maplibregl.Marker({element:el}).setLngLat(detectorFor(report).route[0]).addTo(map);
        markers.set(report.id,marker);
      }
      const el = marker.getElement(), image = el.querySelector('img');
      if (image.getAttribute('src') !== appearance.image) image.src = appearance.image;
      el.setAttribute('aria-label', appearance.label + ', ' + detectorFor(report).name + ', track ' + report.track + ', estimated train location');
      el.style.setProperty('--timer-color',colors[index]);
    });
  }
  form.addEventListener('submit', event => {
    event.preventDefault();
    if (!data || state.reports.length >= 5 || !form.reportValidity()) return;
    const detector = data.detectors.find(d => d.id === select.value);
    const speed = Number(document.getElementById('detectorSpeed').value) || null;
    const report = {id:crypto.randomUUID(),detector:detector.id,mp:detector.mp,
      track:document.getElementById('detectorTrack').value,speed,maxSpeed:79,
      axles:Number(document.getElementById('detectorAxles').value)||null,
      notes:document.getElementById('detectorNotes').value.trim(),
      started:Date.now()};
    report.observedAt = report.started;
    const estimate = core.estimate(report,state.history);
    Object.assign(report,{timingAdjustment:120000,duration:estimate.duration,earliest:estimate.earliest,latest:estimate.latest,
      speedEstimate:estimate.speed,basis:'Selected speed + 2 min correction',sampleCount:0});
    state.reports.push(report);
    save(); render();
    feedback.textContent = state.reports.length === 5 ? 'Five timers active. Remove or confirm a pass to add another.' : 'Timer started. The moving train shows estimated progress.';
  });
  reports.addEventListener('click', event => {
    const button = event.target.closest('button[data-action]');
    if (!button) return;
    const report = state.reports.find(r => r.id === button.dataset.id);
    if (!report) return;
    if (button.dataset.action === 'pause') {
      if (report.pausedAt) {
        report.started += Date.now()-report.pausedAt;
        delete report.pausedAt;
      } else report.pausedAt = Date.now();
    } else if (button.dataset.action === 'pass') {
      if (!confirm('Confirm that this train is passing Utica station now? This finishes its timer and records a measured trip.')) return;
      if (!report.pausedAt) {
        const mph = Math.abs(report.mp-core.stationMp) / ((Date.now()-(report.observedAt || report.started))/3600000);
        if (mph >= 5 && mph <= 100) state.history.push({detector:report.detector,track:report.track,mph});
      }
      state.history = state.history.slice(-150);
      state.reports = state.reports.filter(r => r.id !== report.id);
    } else state.reports = state.reports.filter(r => r.id !== report.id);
    save();render();
  });
  async function loadMap() {
    if (map) { map.resize(); return; }
    if (loadingMap) return;
    loadingMap = true;
    try {
      if (!window.maplibregl) {
        await new Promise((resolve,reject) => {
          const css = document.createElement('link');css.rel='stylesheet';
          css.href='https://unpkg.com/maplibre-gl@5.13.0/dist/maplibre-gl.css';document.head.append(css);
          const js = document.createElement('script');js.src='https://unpkg.com/maplibre-gl@5.13.0/dist/maplibre-gl.js';
          js.onload=resolve;js.onerror=reject;document.head.append(js);
        });
      }
      map = new maplibregl.Map({container:'detectorMap',center:data.station.position,zoom:8,
        style:{version:8,sources:{base:{type:'raster',tiles:['https://a.basemaps.cartocdn.com/dark_all/{z}/{x}/{y}.png?key=cb1_28s6_2_927343ab0c211e0b246e6fbf'],tileSize:256,maxzoom:19,
          attribution:'© <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors © <a href="https://carto.com/attributions">CARTO</a>'}},
          layers:[{id:'base',type:'raster',source:'base'}]}});
      map.addControl(new maplibregl.NavigationControl({showCompass:false}),'bottom-right');
      map.on('load',()=>{
        const lines = data.detectors.flatMap(d=>[
          {type:'Feature',properties:{kind:'rail'},geometry:{type:'LineString',coordinates:d.route.slice(1, -1)}},
          {type:'Feature',properties:{kind:'link'},geometry:{type:'LineString',coordinates:[d.position,d.route[1]]}}
        ]);
        map.addSource('detectors',{type:'geojson',data:{type:'FeatureCollection',features:lines}});
        map.addLayer({id:'timer-rail',source:'detectors',type:'line',filter:['==',['get','kind'],'rail'],paint:{'line-color':'#53b8f5','line-width':3}});
        map.addLayer({id:'timer-links',source:'detectors',type:'line',filter:['==',['get','kind'],'link'],paint:{'line-color':'#bfcbd6','line-width':2,'line-dasharray':[2,2]}});
        data.detectors.forEach(d=>{
          const el=document.createElement('button');el.type='button';el.className='detector-pin';
          el.innerHTML='<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M8 21 10 3m6 18L14 3M9 8h6M8.5 13h7M8 18h8M4 8a7 7 0 0 0 0 8m16-8a7 7 0 0 1 0 8"/></svg>';
          el.setAttribute('aria-label',d.name+' detector, QC '+d.mp.toFixed(1));
          el.title=d.name+' · QC '+d.mp.toFixed(1);
          const label=document.createElement('span');label.textContent=el.title;el.append(label);
          el.addEventListener('click',()=>{select.value=d.id;chooseDetector();document.getElementById('detectorTrack').focus({preventScroll:true});});
          const anchor=document.createElement('div');anchor.className='detector-anchor';anchor.append(el);
          new maplibregl.Marker({element:anchor,draggable:false}).setLngLat(d.position).addTo(map);pins.set(d.id,el);
        });
        const station=document.createElement('div');station.className='detector-station';station.setAttribute('role','img');station.setAttribute('aria-label','Utica Union Station, QC 237.5');station.title='Utica Union Station · QC 237.5';
        station.innerHTML='<svg viewBox="0 0 24 24" aria-hidden="true"><path d="m3 10 9-7 9 7M5 9v11h14V9M9 20v-6h6v6M10 9h4"/><circle cx="12" cy="9" r="1.5"/></svg>';
        new maplibregl.Marker({element:station}).setLngLat(data.station.position).addTo(map);
        mapReady=true;syncMarkers();chooseDetector();fit();tick();
      });
      map.on('error',()=>{feedback.textContent='Some map tiles could not load. Detector selection and timers remain available.';});
    } catch { feedback.textContent='Map unavailable. Use the detector dropdown to run timers.'; }
    finally { loadingMap = false; }
  }
  function fit() {
    if (!map) return;
    const bounds = new maplibregl.LngLatBounds();
    data.detectors.forEach(d=>{bounds.extend(d.position);d.route.forEach(p=>bounds.extend(p));});
    bounds.extend(data.station.position);map.fitBounds(bounds,{padding:60,maxZoom:10,duration:0});
  }
  document.getElementById('fitDetectors').addEventListener('click',fit);
  select.addEventListener('change',chooseDetector);
  async function start() {
    loadPromise ??= fetch('data/detector-timer.json?v=fort-plain-200-7').then(response=>{
      if (!response.ok) throw new Error('Detector data unavailable');return response.json();
    }).then(result=>{
      data=result;select.innerHTML=data.detectors.map(d=>'<option value="'+d.id+'">'+d.name+' · QC '+d.mp.toFixed(1)+'</option>').join('');
      restore();chooseDetector();render();
    }).catch(()=>{loadPromise=undefined;feedback.textContent='Detector data could not load. Reopen the Scanner tab to retry.';});
    await loadPromise;
    if (data && selectedPage==='scanner') await loadMap();
  }
  document.addEventListener('app-page-change',event=>{
    selectedPage=event.detail;dock.hidden=!state.reports.length||selectedPage==='scanner';
    if (selectedPage==='scanner') start();
  });
  addEventListener('storage',event=>{if(event.key===key&&data){state={reports:[],history:[]};restore();render();}});
  document.addEventListener('visibilitychange',()=>{if(!document.hidden)tick();});
  setInterval(tick,1000);
  start();
})();
