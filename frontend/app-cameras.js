(() => {
  'use strict';

  const feeds = [
    { name: 'Fairport', youtube: 'XWxyuL9dctA' },
    { name: 'I-481', stream: 'https://s51.nysdot.skyvdn.com/rtplive/R3_003/playlist.m3u8' },
    { name: 'Sauquoit', stream: 'https://s7.nysdot.skyvdn.com/rtplive/R2_035/playlist.m3u8' },
    { name: 'Utica Station', youtube: '5w9O6E5-l1w' },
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
  let autoplayCamera;
  let collapsed = false;
  let onCameraPage = false;
  let hlsLibrary;
  const players = feeds.map(feed => {
    const tile = template.content.firstElementChild.cloneNode(true);
    tile.querySelector('h2').textContent = feed.name;
    grid.append(tile);
    return { tile, screen: tile.querySelector('.camera-screen'), error: tile.querySelector('.camera-error') };
  });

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
    player.hls?.destroy();
    player.hls = undefined;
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
    if (feed.youtube) {
      const frame = document.createElement('iframe');
      const url = new URL('https://www.youtube.com/embed/' + feed.youtube);
      url.searchParams.set('playsinline', '1');
      if (autoplayCamera === index) {
        url.searchParams.set('autoplay', '1');
        url.searchParams.set('mute', '1');
      }
      frame.title = feed.name + ' live camera';
      frame.allow = 'autoplay; encrypted-media; picture-in-picture';
      frame.allowFullscreen = true;
      frame.referrerPolicy = 'strict-origin-when-cross-origin';
      frame.src = url.href;
      player.media = frame;
      player.screen.prepend(frame);
      return;
    }

    const video = document.createElement('video');
    video.controls = video.autoplay = video.muted = video.playsInline = true;
    video.setAttribute('aria-label', feed.name + ' live camera');
    player.media = video;
    player.screen.prepend(video);
    const showError = () => {
      if (player.media === video) player.error.hidden = false;
    };
    video.addEventListener('error', showError);
    try {
      if (video.canPlayType('application/vnd.apple.mpegurl')) {
        video.src = feed.stream;
      } else {
        const Hls = await loadHls();
        if (player.media !== video) return;
        if (!Hls?.isSupported()) throw new Error('HLS is unsupported');
        const hls = player.hls = new Hls();
        hls.on(Hls.Events.ERROR, (_, data) => {
          if (data.fatal) showError();
        });
        hls.loadSource(feed.stream);
        hls.attachMedia(video);
      }
      video.play().catch(() => {});
    } catch {
      showError();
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
    autoplayCamera = undefined;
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
    miniCamera = autoplayCamera = index;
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
    miniCamera = autoplayCamera = index;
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
