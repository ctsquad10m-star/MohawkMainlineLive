(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.CameraStream = api;
})(globalThis, () => {
  'use strict';
  const safetyDelay = 30;
  const resumeBuffer = 12;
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
    const { rewind, live, slider, info, retry } = controls;
    const listeners = new AbortController();
    const on = (target, event, handler) => target.addEventListener(event, handler, { signal: listeners.signal });
    let hls, closed = false, started = false, scrubbing = false, userPaused = false;
    let rebuildingBuffer = false, internalPause = false, bufferWaitStarted = 0;
    let retryTimer, reconnectCount = 0, lastMediaRecovery = 0, sourceStarted = Date.now();
    let lastTime = -1, lastProgress = Date.now(), lastData = Date.now(), lastRecovery = 0;
    function bufferGoal(allowResumeGoal = true) {
      if (hls) return allowResumeGoal && started && rebuildingBuffer ? resumeBuffer : safetyDelay;
      const ranges = video.seekable;
      const windowLength = ranges.length ? ranges.end(ranges.length - 1) - ranges.start(0) : 15;
      return Math.max(4, Math.min(12, windowLength * .75));
    }
    function prepareBuffer() {
      rebuildingBuffer = true;
      bufferWaitStarted = Date.now();
      setStatus('Preparing delay', 'Restoring the playback safety buffer…');
      if (!video.paused) {
        internalPause = true;
        video.pause();
      }
    }
    function play() {
      const promise = video.play();
      promise?.catch(() => {
        if (!closed) setStatus('Tap play', 'Playback is ready. Press play to start.');
      });
    }
    function seek(time) {
      const target = seekTarget(video, time);
      if (target === null) return;
      video.currentTime = target;
      userPaused = false;
      play();
    }
    function draw() {
      if (closed) return;
      const range = playbackRange(video);
      rewind.disabled = live.disabled = slider.disabled = !range;
      if (!range) {
        info.textContent = 'Building playback buffer…';
        return;
      }
      if (!scrubbing) {
        slider.min = String(range.start);
        slider.max = String(Math.max(range.start, range.end - .1));
        slider.value = String(Math.max(range.start, Math.min(range.end - .1, video.currentTime)));
      }
      const behind = Math.max(0, range.end - video.currentTime);
      const text = (!started || rebuildingBuffer ? 'Preparing ' + durationText(bufferGoal()) + ' delay · ' : '') +
        durationText(behind) + ' behind feed · ' + durationText(range.end - range.start) + ' available to rewind';
      slider.setAttribute('aria-valuetext', text);
      info.textContent = text;
    }
    function maybeStart() {
      if (closed || (started && !rebuildingBuffer) || userPaused) return;
      const range = playbackRange(video);
      if (!range) return;
      if (video.currentTime < range.start || video.currentTime >= range.end) {
        video.currentTime = seekTarget(video, range.start + .1);
      }
      const waited = Date.now() - (rebuildingBuffer ? bufferWaitStarted : sourceStarted);
      if (bufferedAhead(video) >= bufferGoal() || !hls && waited > 15000 && bufferedAhead(video) > 3) {
        started = true;
        rebuildingBuffer = false;
        play();
      }
    }
    function scheduleRetry(message) {
      if (closed || retryTimer) return;
      setStatus('Reconnecting', message || 'The feed paused. Retrying automatically…', true);
      const delay = Math.min(30000, 2000 * 2 ** Math.min(reconnectCount++, 4));
      retryTimer = setTimeout(() => {
        retryTimer = undefined;
        if (closed) return;
        lastRecovery = Date.now();
        if (hls) hls.startLoad(-1);
        else restart();
      }, delay);
    }
    function restart() {
      if (closed) return;
      clearTimeout(retryTimer);
      retryTimer = undefined;
      hls?.destroy();
      hls = undefined;
      started = false;
      rebuildingBuffer = false;
      sourceStarted = Date.now();
      lastProgress = Date.now();
      lastData = Date.now();
      setStatus('Connecting', 'Refreshing the camera connection…');
      if (Hls?.isSupported()) {
        setStatus('Preparing delay', 'Collecting about 30 seconds of footage for smoother playback…');
        hls = new Hls(config);
        hls.on(Hls.Events.ERROR, (_, data) => {
          if (closed || !data.fatal) return;
          if (data.type === Hls.ErrorTypes.MEDIA_ERROR && Date.now() - lastMediaRecovery >= 8000) {
            lastMediaRecovery = Date.now();
            setStatus('Recovering', 'Recovering video playback…');
            hls.recoverMediaError();
          } else scheduleRetry();
        });
        hls.on(Hls.Events.FRAG_BUFFERED, () => { lastData = Date.now(); maybeStart(); draw(); });
        hls.loadSource(url);
        hls.attachMedia(video);
      } else if (video.canPlayType('application/vnd.apple.mpegurl')) {
        video.src = url;
        video.load();
      } else {
        setStatus('Unsupported', 'This browser cannot play this camera feed. Try a browser with HLS video support.', true);
      }
    }
    on(video, 'error', () => scheduleRetry('The camera connection was interrupted. Retrying…'));
    on(video, 'playing', () => {
      if (closed) return;
      started = true;
      rebuildingBuffer = false;
      reconnectCount = 0;
      clearTimeout(retryTimer);
      retryTimer = undefined;
      lastProgress = Date.now();
      setStatus('Delayed');
    });
    on(video, 'waiting', () => {
      setStatus('Buffering', 'Waiting for the camera to fill the playback safety buffer…');
      if (started && !userPaused && !video.paused && !video.seeking) {
        prepareBuffer();
      }
    });
    on(video, 'stalled', () => setStatus('Buffering', 'Waiting for the camera feed…'));
    on(video, 'pause', () => {
      if (internalPause) { internalPause = false; return; }
      if (started && !video.ended && !video.error) { userPaused = true; setStatus('Paused'); }
    });
    on(video, 'play', () => { userPaused = false; });
    on(video, 'ended', () => scheduleRetry('The camera stopped sending video. Checking for a fresh connection…'));
    on(video, 'progress', () => { lastData = Date.now(); maybeStart(); draw(); });
    on(video, 'loadedmetadata', maybeStart);
    on(video, 'canplay', maybeStart);
    on(video, 'timeupdate', () => {
      if (Math.abs(video.currentTime - lastTime) > .1) {
        lastTime = video.currentTime;
        lastProgress = Date.now();
        if (!video.paused) setStatus('Delayed');
      }
    });
    on(rewind, 'click', () => seek(video.currentTime - 10));
    on(live, 'click', () => {
      const range = playbackRange(video);
      if (!range) return;
      const target = seekTarget(video, range.end - bufferGoal(false));
      video.currentTime = target;
      userPaused = false;
      if (bufferedAhead(video) >= bufferGoal()) play();
      else prepareBuffer();
    });
    on(slider, 'pointerdown', () => { scrubbing = true; });
    on(slider, 'input', () => { scrubbing = true; });
    on(slider, 'change', () => { seek(Number(slider.value)); scrubbing = false; });
    on(slider, 'pointerup', () => { scrubbing = false; });
    on(slider, 'pointercancel', () => { scrubbing = false; });
    on(retry, 'click', () => { userPaused = false; restart(); });
    const monitor = setInterval(() => {
      if (closed) return;
      maybeStart();
      if (!document.hidden) draw();
      if (userPaused || video.seeking || scrubbing) return;
      if (started && !rebuildingBuffer && !video.paused && bufferedAhead(video) < (hls ? 6 : 2)) {
        prepareBuffer();
      }
      // Collecting the deliberate delay is healthy while fresh footage arrives.
      if ((!started || rebuildingBuffer) && Date.now() - lastData < 45000) return;
      const stalledFor = Date.now() - lastProgress;
      if (stalledFor >= 45000 && Date.now() - lastRecovery >= 30000) {
        // A fresh master playlist also refreshes expiring camera session URLs.
        lastRecovery = Date.now();
        restart();
      } else if (stalledFor >= 20000 && Date.now() - lastRecovery >= 10000) {
        lastRecovery = Date.now();
        scheduleRetry();
      }
    }, 1000);
    restart();
    return {
      destroy() {
        closed = true;
        listeners.abort();
        clearInterval(monitor);
        clearTimeout(retryTimer);
        hls?.destroy();
      },
    };
  }
  return { create, config, playbackRange, seekTarget, bufferedAhead };
});
