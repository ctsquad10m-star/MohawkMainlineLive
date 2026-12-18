(() => {
  'use strict';

  const feeds = [
    { name: 'Fairport', youtube: 'XWxyuL9dctA' },
    { name: 'I-481', stream: 'https://s51.nysdot.skyvdn.com/rtplive/R3_003/playlist.m3u8' },
    { name: 'Sauquoit', stream: 'https://s7.nysdot.skyvdn.com/rtplive/R2_035/playlist.m3u8' },
    { name: 'Utica Station', youtube: 'Inps1N-cAqQ' },
    { name: 'Deshler, OH', youtube: 'Y28qU7UsFko' },
    { name: 'Springfield, MA', youtube: '8U0M_mionOs' },
    { name: 'Westfield, MA', youtube: 'e3AB9nAhqjA' },
    { name: 'Fostoria, OH', youtube: '05MkbHUuVNM' },
    { name: 'Lake Shore Railway Museum', youtube: 'QzsJeFEQglo' },
    { name: 'Bergenfield, NJ', youtube: 'yDSZcjG4x0Y' },
    { name: 'Chester, MA', youtube: 'fWCn2TOopUM' },
  ];
  const panel = document.getElementById('panel-cameras');
  const heading = document.getElementById('title-cameras');
  const pin = document.getElementById('cameraPin');
  const toggle = document.getElementById('cameraToggle');
  const close = document.getElementById('cameraClose');
  const body = document.getElementById('cameraBody');
  const size = document.getElementById('cameraSize');
  const grid = document.getElementById('cameraGrid');
  const template = document.getElementById('cameraTemplate');
  const empty = document.getElementById('cameraEmpty');
  const buttons = [...panel.querySelectorAll('[data-camera]')];
  const selected = new Set([0]);
  let pinned = false;
  let miniCamera;
  let collapsed = false;
  let onCameraPage = false;
  let hlsLibrary;
  let youtubeLibrary;
  const players = feeds.map(feed => {
    const tile = template.content.firstElementChild.cloneNode(true);
    tile.querySelector('h2').textContent = feed.name;
    grid.append(tile);
    return { tile, screen: tile.querySelector('.camera-screen'), error: tile.querySelector('.camera-error'), badge: tile.querySelector('.camera-live') };
  });

  function loadYouTube() {
    if (window.YT?.Player) return Promise.resolve(window.YT);
    youtubeLibrary ??= new Promise((resolve, reject) => {
      const script = document.createElement('script');
      script.src = 'https://www.youtube.com/iframe_api';
      window.onYouTubeIframeAPIReady = () => resolve(window.YT);
      script.onerror = () => reject(new Error('YouTube controls unavailable'));
      document.head.append(script);
    });
    return youtubeLibrary;
  }

  function loadHls() {
    hlsLibrary ??= new Promise((resolve, reject) => {
      const script = document.createElement('script');
      script.src = 'https://cdn.jsdelivr.net/npm/hls.js@1.6.15/dist/hls.min.js';
      script.onload = () => resolve(window.Hls);
      script.onerror = () => {
        script.remove();
        hlsLibrary = undefined;
        reject(new Error('Could not load HLS playback'));
      };
      document.head.append(script);
    });
    return hlsLibrary;
  }

  function stopPlayer(player) {
    player.youtube?.destroy();
    player.youtube = undefined;
    player.stream?.destroy();
    player.stream = undefined;
    player.controls?.remove();
    player.controls = undefined;
    if (player.media instanceof HTMLVideoElement) {
      player.media.pause();
      player.media.removeAttribute('src');
      player.media.load();
    }
    player.media?.remove();
    player.media = undefined;
  }

  async function startPlayer(index) {
    const player = players[index];
    const feed = feeds[index];
    player.error.hidden = true;
    player.badge.lastChild.textContent = 'Live';
    player.badge.setAttribute('aria-label', 'Live feed');
    if (feed.youtube) {
      player.tile.classList.add('camera-feed-youtube');
      const frame = document.createElement('iframe');
      const url = new URL('https://www.youtube.com/embed/' + feed.youtube);
      url.searchParams.set('playsinline', '1');
      url.searchParams.set('mute', '1');
      url.searchParams.set('enablejsapi', '1');
      if (location.origin !== 'null') url.searchParams.set('origin', location.origin);
      frame.title = feed.name + ' live camera';
      frame.allow = 'autoplay; encrypted-media; picture-in-picture';
      frame.allowFullscreen = true;
      frame.referrerPolicy = 'strict-origin-when-cross-origin';
      frame.src = url.href;
      player.media = frame;
      player.screen.prepend(frame);
      try {
        const youtube = await loadYouTube();
        if (player.media !== frame) return;
        player.youtube = new youtube.Player(frame, {
          events: {
            onReady({ target }) {
              if (player.media !== frame) return;
              target.mute();
              const play = document.createElement('button');
              play.type = 'button';
              play.className = 'camera-play-muted';
              play.textContent = 'Play muted';
              play.setAttribute('aria-label', 'Play ' + feed.name + ' muted');
              play.addEventListener('click', () => {
                target.mute();
                target.playVideo();
              });
              player.controls = play;
              player.tile.querySelector('.camera-feed-heading').append(play);
            },
          },
        });
      } catch {
        // The embedded player's own Play and mute controls remain available.
      }
      return;
    }

    const video = document.createElement('video');
    video.controls = false;
    video.muted = video.playsInline = true;
    video.preload = 'auto';
    video.setAttribute('aria-label', feed.name + ' camera');
    player.media = video;
    player.screen.prepend(video);
    const controls = document.createElement('div');
    controls.className = 'camera-playback';
    controls.innerHTML = '<div class="camera-playback-bar"><button type="button" data-play>Pause</button><input type="range" min="0" max="1" step="0.1" value="0" disabled aria-label="Rewind within available camera footage"><button type="button" data-live disabled title="Return to the current camera feed with a short safety delay">Live</button><button type="button" data-fullscreen aria-label="Full screen camera" title="Full screen">⛶</button><button type="button" data-retry hidden>Retry</button></div><p data-playback-info>Connecting…</p>';
    player.controls = controls;
    player.screen.after(controls);
    let previousStatus;
    const setStatus = (status, message = '', showRetry = false) => {
      if (player.media !== video) return;
      const nextStatus = JSON.stringify([status, message, showRetry]);
      if (previousStatus === nextStatus) return;
      previousStatus = nextStatus;
      player.badge.lastChild.textContent = status;
      player.badge.setAttribute('aria-label', feed.name + ' camera ' + status.toLowerCase());
      player.error.hidden = !message;
      player.error.textContent = message;
      controls.querySelector('[data-retry]').hidden = !showRetry;
    };
    controls.querySelector('[data-fullscreen]').addEventListener('click', async () => {
      try {
        if (document.fullscreenElement) await document.exitFullscreen();
        else if (player.tile.requestFullscreen) await player.tile.requestFullscreen();
        else if (video.webkitEnterFullscreen) video.webkitEnterFullscreen();
        else setStatus('Playing', 'Full screen is unavailable in this browser.');
      } catch {
        setStatus('Playing', 'Full screen is unavailable here. Use the camera page for a larger view.');
      }
    });
    setStatus('Connecting');
    try {
      let Hls;
      if (window.MediaSource || window.ManagedMediaSource || !video.canPlayType('application/vnd.apple.mpegurl')) {
        try { Hls = await loadHls(); }
        catch (error) { if (!video.canPlayType('application/vnd.apple.mpegurl')) throw error; }
      }
      if (player.media !== video) return;
      player.stream = window.CameraStream.create({
        video, url: feed.stream, Hls, setStatus,
        controls: {
          play: controls.querySelector('[data-play]'), live: controls.querySelector('[data-live]'),
          slider: controls.querySelector('input'), info: controls.querySelector('[data-playback-info]'),
          retry: controls.querySelector('[data-retry]'),
        },
      });
    } catch {
      setStatus('Retry', 'The camera player could not load. Retry the connection.', true);
      const retryPlayer = () => { stopPlayer(player); startPlayer(index); };
      controls.querySelector('[data-play]').onclick = retryPlayer;
      controls.querySelector('[data-retry]').onclick = retryPlayer;
    }
  }

  function updatePanel() {
    const primary = miniCamera ?? [...selected].at(-1);
    const mini = !onCameraPage && pinned && primary !== undefined;
    const stowed = mini && collapsed;
    panel.hidden = !onCameraPage && !mini;
    panel.classList.toggle('camera-mini', mini);
    panel.classList.toggle('camera-stowed', stowed);
    body.inert = stowed;
    toggle.setAttribute('aria-expanded', String(!stowed));
    toggle.textContent = stowed ? 'Show camera' : 'Hide camera';
    pin.setAttribute('aria-pressed', String(pinned));
    pin.textContent = pinned ? 'Mini-player on' : 'Mini-player';
    heading.textContent = mini ? feeds[primary].name : 'Cameras';
    pin.disabled = selected.size === 0;
    empty.hidden = selected.size !== 0;
    players.forEach((player, index) => {
      const enabled = selected.has(index);
      const visible = onCameraPage ? enabled : mini && index === primary;
      buttons[index].setAttribute('aria-pressed', String(enabled));
      player.tile.hidden = !visible;
      if (!visible && player.media) stopPlayer(player);
    });
    players.forEach((player, index) => {
      if (!player.tile.hidden && !player.media) startPlayer(index);
    });
  }

  buttons.forEach((button, index) => button.addEventListener('click', () => {
    if (selected.has(index)) selected.delete(index);
    else selected.add(index);
    miniCamera = undefined;
    if (!selected.size) pinned = false;
    updatePanel();
  }));
  pin.addEventListener('click', () => {
    pinned = !pinned;
    miniCamera = undefined;
    collapsed = false;
    updatePanel();
  });
  function stepCamera(direction) {
    const current = miniCamera ?? [...selected].at(-1);
    if (current === undefined) return;
    miniCamera = (current + direction + feeds.length) % feeds.length;
    updatePanel();
  }
  document.getElementById('cameraPrevious').addEventListener('click', () => stepCamera(-1));
  document.getElementById('cameraNext').addEventListener('click', () => stepCamera(1));
  toggle.addEventListener('click', () => {
    collapsed = !collapsed;
    updatePanel();
  });
  close.addEventListener('click', () => {
    pinned = false;
    updatePanel();
    document.querySelector('[aria-current="page"]')?.focus();
  });
  const mapFrame = document.getElementById('mapFrame');
  const approachAlert = document.getElementById('cameraApproachAlert');
  const approachText = document.getElementById('cameraApproachText');
  const seenApproaches = new Map();
  let approach;
  let approachTimer;

  function dismissApproach() {
    clearTimeout(approachTimer);
    approach = undefined;
    approachAlert.hidden = true;
    approachText.textContent = '';
  }

  function showApproachAlert(alerts) {
    if (window.ReportPreferences?.notifies({ kind: 'Live Amtrak', railroad: 'AMTRAK' }) === false) { dismissApproach(); return; }
    const now = Date.now();
    if (approach && (approach.expires <= now || !alerts.some(item => item.id === approach.id))) dismissApproach();
    if (approach || document.hidden) return;
    for (const [id, expires] of seenApproaches) {
      if (expires <= now) seenApproaches.delete(id);
    }
    const next = alerts.find(item => item.expires > now && !seenApproaches.has(item.id) &&
      feeds.some((feed, index) => feed.name === item.name && !(onCameraPage && selected.has(index))));
    if (!next) return;
    approach = next;
    seenApproaches.set(next.id, now + 4 * 60 * 60_000);
    approachAlert.hidden = false;
    approachText.textContent = `Amtrak ${next.number} is heading ${next.direction.toLowerCase()} toward ${next.name}. Watch it pass on the camera?`;
    approachTimer = setTimeout(dismissApproach, next.expires - now);
  }

  document.getElementById('dismissCameraApproach').addEventListener('click', dismissApproach);
  document.getElementById('watchApproachingTrain').addEventListener('click', () => {
    if (!approach || approach.expires <= Date.now()) {
      dismissApproach();
      return;
    }
    const index = feeds.findIndex(feed => feed.name === approach.name);
    dismissApproach();
    selected.clear();
    selected.add(index);
    miniCamera = index;
    collapsed = false;
    if (onCameraPage) updatePanel();
    else location.hash = 'cameras';
  });
  window.addEventListener('message', event => {
    if (event.source !== mapFrame.contentWindow || event.origin !== location.origin) return;
    if (event.data?.type === 'mohawk-camera-approaches' && Array.isArray(event.data.alerts)) {
      showApproachAlert(event.data.alerts);
      return;
    }
    if (event.data?.type !== 'mohawk-open-camera' || document.documentElement.dataset.appPage !== 'map') return;
    const index = feeds.findIndex(feed => feed.name === event.data.name);
    if (index < 0) return;
    miniCamera = index;
    pinned = true;
    collapsed = false;
    updatePanel();
  });
  size.addEventListener('input', () => panel.style.setProperty('--camera-width', size.value + 'px'));
  document.addEventListener('app-page-change', event => {
    onCameraPage = event.detail === 'cameras';
    updatePanel();
  });
})();
