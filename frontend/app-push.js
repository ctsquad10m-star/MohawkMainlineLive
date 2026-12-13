(() => {
  'use strict';
  const byId = id => document.getElementById(id);
  const status = byId('phonePushStatus');
  const button = byId('phonePushConnect');
  const direct = byId('phonePushDirect');
  const prompt = byId('phonePushPrompt');
  const install = byId('phonePushInstall');
  const appleMobile = /iPad|iPhone|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
  const installed = navigator.standalone === true || matchMedia('(display-mode: standalone)').matches || matchMedia('(display-mode: fullscreen)').matches;
  direct.href = new URL('map-embed.html#settings', location.href).href;
  let sdk, started = false, loadTimer;

  if (window.top !== window.self) {
    status.textContent = 'Phone notification permission needs the direct UCA TRACKR page. Open it using the button below.';
    install.hidden = !appleMobile;
    return;
  }
  direct.hidden = true;
  if (appleMobile && !installed) {
    status.textContent = 'Add UCA TRACKR to your Home Screen, then open that icon to enable iPhone or iPad notifications.';
    install.hidden = false;
    return;
  }
  if (!isSecureContext || !('serviceWorker' in navigator) || !('PushManager' in window) || !('Notification' in window)) {
    status.textContent = 'Phone push notifications are unavailable in this browser. Try a supported browser outside private browsing.';
    return;
  }
  button.hidden = false;
  status.textContent = 'Connect to load the notification subscription control for this device.';

  function refreshStatus() {
    const subscription = sdk.User.PushSubscription;
    if (subscription.optedIn && subscription.id) {
      status.textContent = 'Phone notifications are enabled for this device. You can now receive test messages sent through OneSignal.';
    } else if (Notification.permission === 'denied') {
      status.textContent = 'Notifications are blocked. Allow UCA TRACKR notifications in your browser or device notification settings, then reopen this page.';
    } else if (Notification.permission === 'granted' && !subscription.id) {
      status.textContent = 'Permission is allowed. Waiting for this device to finish subscribing…';
    } else {
      status.textContent = 'Use the subscription button below to enable or manage phone notifications.';
    }
  }
  function failed() {
    clearTimeout(loadTimer);
    button.hidden = false; button.disabled = false;
    button.textContent = 'Reload notification setup';
    prompt.hidden = true;
    status.textContent = 'The notification service could not connect. Check your connection or content blocker, then reload to try again.';
  }
  button.addEventListener('click', () => {
    if (started) { location.reload(); return; }
    started = true; button.disabled = true;
    status.textContent = 'Connecting to the notification service…';
    window.OneSignalDeferred = window.OneSignalDeferred || [];
    window.OneSignalDeferred.push(async OneSignal => {
      try {
        // Typical Site: worker paths and prompts come from the saved OneSignal dashboard configuration.
        await OneSignal.init({ appId: 'f736e3f4-32bf-4739-8fbc-8a43c8f54fde' });
        sdk = OneSignal;
        clearTimeout(loadTimer);
        prompt.hidden = false; button.hidden = true; button.disabled = false;
        sdk.User.PushSubscription.addEventListener('change', refreshStatus);
        sdk.Notifications.addEventListener('permissionChange', refreshStatus);
        document.addEventListener('visibilitychange', () => { if (!document.hidden) refreshStatus(); });
        refreshStatus();
      } catch (_) { failed(); }
    });
    // The SDK mounts the dashboard's custom-link prompt in the existing container.
    prompt.hidden = false;
    const script = document.createElement('script');
    script.src = 'https://cdn.onesignal.com/sdks/web/v16/OneSignalSDK.page.js';
    script.defer = true;
    script.onerror = failed;
    loadTimer = setTimeout(failed, 25_000);
    document.head.append(script);
  });
})();
