(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.CameraStream = api;
})(globalThis, () => {
  'use strict';
  const safetyDelay = 12;
  const config = {
    enableWorker: true,
    lowLatencyMode: false,
    liveSyncDuration: safetyDelay,
    liveMaxLatencyDuration: Infinity,
    maxLiveSyncPlaybackRate: 1,
    liveSyncOnStallIncrease: 1,
    maxBufferLength: 60,
    maxMaxBufferLength: 90,
    maxBufferSize: 24 * 1024 * 1024,
    backBufferLength: 180,
    liveBackBufferLength: 180,
    capLevelToPlayerSize: true,
    maxBufferHole: .5,
    nudgeMaxRetry: 5,
  };
  function playbackRange(video) {
    const buffered = video.buffered;
    const seekable = video.seekable;
    // MSE retains already downloaded media even after it leaves the origin playlist.
    const ranges = buffered.length ? buffered : seekable;
    if (!ranges.length) return null;
    const start = ranges.start(0), end = ranges.end(ranges.length - 1);
    return end > start ? { start, end, ranges } : null;
  }
  function seekTarget(video, target) {
    const range = playbackRange(video);
    if (!range) return null;
    const clamped = Math.max(range.start + .05, Math.min(range.end - .1, target));
    for (let i = 0; i < range.ranges.length; i++) {
      if (clamped <= range.ranges.end(i)) return Math.max(clamped, range.ranges.start(i) + .05);
    }
    return range.end - .1;
  }
  function bufferedAhead(video) {
    for (let i = 0; i < video.buffered.length; i++) {
      if (video.currentTime >= video.buffered.start(i) - .1 && video.currentTime < video.buffered.end(i)) {
        return video.buffered.end(i) - video.currentTime;
      }
    }
    return 0;
  }
  const durationText = seconds => {
    const whole = Math.max(0, Math.floor(seconds));
    return Math.floor(whole / 60) + ':' + String(whole % 60).padStart(2, '0');
  };
  function create({ video, url, Hls, controls, setStatus }) {
    const { play: playButton, live, slider, info, retry } = controls;
    const listeners = new AbortController();
    const on = (target, event, handler) => target.addEventListener(event, handler, { signal: listeners.signal });
    let hls, closed = false, wantsPlayback = true, needsGesture = false, started = false, scrubbing = false;
    let pendingPlay = false, generation = 0, retryTimer, attempts = 0;
    let sourceStarted = Date.now(), lastProgress = Date.now(), lastRecovery = 0, lastTime = -1, lastFrames = -1;
    const tracksFrames = typeof video.getVideoPlaybackQuality === 'function';
    let reliableFrameTracking = false;

    function draw() {
      if (closed) return;
      playButton.textContent = wantsPlayback && !needsGesture ? 'Pause' : 'Play';
      playButton.setAttribute('aria-label', playButton.textContent + ' camera');
      const range = playbackRange(video);
      live.disabled = slider.disabled = !range;
      if (!range) { info.textContent = 'Connecting…'; return; }
      if (!scrubbing) {
        slider.min = String(range.start);
        slider.max = String(Math.max(range.start, range.end - .1));
        slider.value = String(Math.max(range.start, Math.min(range.end - .1, video.currentTime)));
      }
      const text = durationText(range.end - video.currentTime) + ' behind feed';
      slider.setAttribute('aria-valuetext', text);
      info.textContent = text;
    }
    function requestPlay() {
      if (closed || !wantsPlayback || needsGesture || pendingPlay) return;
      const requestGeneration = generation;
      pendingPlay = true;
      Promise.resolve(video.play()).then(() => {
        if (requestGeneration === generation) pendingPlay = false;
      }).catch(error => {
        if (closed || requestGeneration !== generation) return;
        pendingPlay = false;
        if (error.name === 'NotAllowedError') {
          needsGesture = true;
          setStatus('Tap play');
          draw();
        } else if (error.name !== 'AbortError') queueRecovery(true);
      });
    }
    function maybePlay() {
      if (closed || !wantsPlayback || needsGesture || scrubbing || video.seeking) return;
      const range = playbackRange(video);
      if (!range) return;
      if (video.currentTime < range.start || video.currentTime >= range.end) {
        video.currentTime = seekTarget(video, range.end - safetyDelay);
      }
      const ahead = bufferedAhead(video);
      // Allow startup on a short native window. Once started, let new segments
      // resume the decoder immediately instead of imposing another pause.
      const ready = started ? ahead > .25 : ahead >= safetyDelay ||
        Date.now() - sourceStarted >= 10000 && ahead >= 3;
      if (ready && (video.paused || !started)) requestPlay();
    }
    function queueRecovery(refresh = false) {
      if (closed || !wantsPlayback || needsGesture || retryTimer) return;
      setStatus('Reconnecting', '', true);
      const delay = Math.min(15000, 2000 * 2 ** Math.min(attempts++, 3));
      retryTimer = setTimeout(() => {
        retryTimer = undefined;
        if (closed || !wantsPlayback) return;
        lastRecovery = Date.now();
        if (refresh || !hls || attempts > 2) restart();
        else { hls.startLoad(video.currentTime, true); maybePlay(); }
      }, delay);
    }
    function restart() {
      if (closed) return;
      clearTimeout(retryTimer);
      retryTimer = undefined;
      generation++;
      pendingPlay = false;
      started = false;
      hls?.destroy();
      hls = undefined;
      sourceStarted = lastProgress = Date.now();
      lastTime = lastFrames = -1;
      reliableFrameTracking = false;
      setStatus(wantsPlayback ? 'Connecting' : 'Paused');
      if (Hls?.isSupported()) {
        hls = new Hls(config);
        hls.on(Hls.Events.ERROR, (_, data) => {
          if (closed || !data.fatal || !wantsPlayback) return;
          if (data.type === Hls.ErrorTypes.MEDIA_ERROR && Date.now() - lastRecovery >= 10000) {
            lastRecovery = Date.now();
            setStatus('Recovering', '', true);
            hls.recoverMediaError();
          } else queueRecovery();
        });
        hls.on(Hls.Events.FRAG_BUFFERED, () => { maybePlay(); draw(); });
        hls.loadSource(url);
        hls.attachMedia(video);
      } else if (video.canPlayType('application/vnd.apple.mpegurl')) {
        video.src = url;
        video.load();
      } else {
        setStatus('Unsupported', 'This browser cannot play this camera feed.', true);
      }
    }
    on(video, 'playing', () => {
      if (closed) return;
      if (!wantsPlayback) { video.pause(); return; }
      started = true;
      attempts = 0;
      clearTimeout(retryTimer);
      retryTimer = undefined;
      lastProgress = Date.now();
      setStatus('Playing');
      draw();
    });
    on(video, 'waiting', () => { if (wantsPlayback) setStatus('Buffering'); });
    on(video, 'stalled', () => { if (wantsPlayback) setStatus('Buffering'); });
    on(video, 'pause', () => {
      // Only the explicit Play/Pause control changes intent. Source reloads and
      // browser-generated pauses must not prevent automatic recovery.
      if (!wantsPlayback) setStatus('Paused');
      draw();
    });
    on(video, 'error', () => queueRecovery(true));
    on(video, 'ended', () => queueRecovery(true));
    for (const event of ['progress', 'loadedmetadata', 'canplay', 'seeked']) on(video, event, maybePlay);
    on(video, 'timeupdate', () => {
      if (Math.abs(video.currentTime - lastTime) > .1) {
        lastTime = video.currentTime;
        if (!reliableFrameTracking) lastProgress = Date.now();
      }
    });
    on(playButton, 'click', () => {
      if (needsGesture || !wantsPlayback) {
        wantsPlayback = true;
        needsGesture = false;
        lastProgress = Date.now();
        requestPlay();
      } else {
        wantsPlayback = false;
        clearTimeout(retryTimer);
        retryTimer = undefined;
        video.pause();
        setStatus('Paused');
      }
      draw();
    });
    on(live, 'click', () => {
      const range = playbackRange(video);
      if (!range) return;
      video.currentTime = seekTarget(video, range.end - safetyDelay);
      wantsPlayback = true;
      needsGesture = false;
      lastProgress = Date.now();
      requestPlay();
    });
    on(slider, 'pointerdown', () => { scrubbing = true; });
    on(slider, 'input', () => { scrubbing = true; });
    on(slider, 'change', () => {
      const target = seekTarget(video, Number(slider.value));
      if (target !== null) video.currentTime = target;
      scrubbing = false;
      lastProgress = Date.now();
      if (wantsPlayback) requestPlay();
    });
    for (const event of ['pointerup', 'pointercancel', 'blur']) on(slider, event, () => { scrubbing = false; });
    on(retry, 'click', () => { wantsPlayback = true; needsGesture = false; restart(); draw(); });
    const monitor = setInterval(() => {
      if (closed) return;
      const now = Date.now();
      if (tracksFrames) {
        const frames = video.getVideoPlaybackQuality().totalVideoFrames;
        if (frames > 0) reliableFrameTracking = true;
        if (reliableFrameTracking && frames !== lastFrames) { lastFrames = frames; lastProgress = now; }
      }
      maybePlay();
      if (!document.hidden) draw();
      if (!wantsPlayback || needsGesture || scrubbing || video.seeking) return;
      const stalledFor = now - lastProgress;
      // New network data cannot conceal a decoder that has stopped advancing.
      if (stalledFor >= 25000 && now - lastRecovery >= 10000) {
        queueRecovery(true);
      } else if (hls && stalledFor >= 10000 && now - lastRecovery >= 10000) {
        lastRecovery = now;
        hls.startLoad(video.currentTime, true);
        maybePlay();
      }
    }, 1000);
    restart();
    draw();
    return {
      destroy() {
        closed = true;
        generation++;
        listeners.abort();
        clearInterval(monitor);
        clearTimeout(retryTimer);
        hls?.destroy();
      },
    };
  }
  return { create, config, playbackRange, seekTarget, bufferedAhead };
});
