(() => {
  'use strict';
  const byId = id => document.getElementById(id);
  const status = byId('phonePushStatus');
  const button = byId('phonePushConnect');
  const direct = byId('phonePushDirect');
  const prompt = byId('phonePushPrompt');
  const install = byId('phonePushInstall');
  const diagnostics = byId('phonePushDiagnostics');
  const appleMobile = /iPad|iPhone|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
  const installed = navigator.standalone === true || matchMedia('(display-mode: standalone)').matches || matchMedia('(display-mode: fullscreen)').matches;
  let checkedAlerts = false;
  async function checkAlertSender() {
    if (checkedAlerts) return;
    checkedAlerts = true;
    const label = byId('heritagePushStatus');
    try {
      const response = await fetch('data/push-status.json', { cache: 'no-store', signal: AbortSignal.timeout(10_000) });
      if (!response.ok) throw new Error('Status unavailable');
      const data = await response.json();
      label.textContent = !data.configured ? 'Automatic train phone alerts are waiting for activation.'
        : data.state === 'error' ? 'Automatic train phone alerts encountered a service error. Device subscription setup is still available.'
        : data.state === 'no_subscribers' ? 'The report sender is configured, but no subscribed recipients were available on its last attempt.'
        : 'Automatic heritage report sending is configured for all subscribed devices. New qualifying reports will be checked on the data refresh schedule.';
    } catch (_) { label.textContent = 'Automatic train alert availability could not be checked. Device subscription setup is still available.'; }
  }
  document.addEventListener('app-page-change', event => { if (event.detail === 'settings') checkAlertSender(); });
  if ((location.hash || '').toLowerCase() === '#settings') checkAlertSender();
  direct.href = new URL('map-embed.html#settings', location.href).href;
  let sdk, started = false, loadTimer, subscriptionTimer, waitChecks = 0, retrying = false;
  let lastSubscriptionError = '';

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
    const connected = subscription.optedIn && subscription.id && subscription.token;
    button.hidden = true;
    if (connected) {
      clearTimeout(subscriptionTimer); subscriptionTimer = undefined; waitChecks = 0; retrying = false;
      diagnostics.hidden = true;
      status.textContent = 'Phone notifications are enabled for this device. You can now receive test messages sent through OneSignal.';
    } else if (Notification.permission === 'denied') {
      clearTimeout(subscriptionTimer); subscriptionTimer = undefined; waitChecks = 0; retrying = false;
      status.textContent = 'Notifications are blocked. Allow UCA TRACKR notifications in your browser or device notification settings, then reopen this page.';
    } else if (subscription.id && subscription.token && !subscription.optedIn) {
      clearTimeout(subscriptionTimer); subscriptionTimer = undefined; waitChecks = 0; retrying = false;
      diagnostics.hidden = true;
      status.textContent = 'Phone notifications are turned off for this device. Use the subscription button below to turn them on again.';
    } else if (Notification.permission === 'granted') {
      if (waitChecks >= 10) retrying = false;
      status.textContent = waitChecks >= 10
        ? 'Permission is allowed, but the phone has not finished connecting. Tap Finish subscribing to retry. Keep this app open and check your connection.'
        : retrying ? 'Finishing this device’s notification subscription…' : 'Permission is allowed. Connecting this device to phone notifications…';
      if (waitChecks >= 5 || retrying) {
        button.hidden = false; button.disabled = retrying;
        button.textContent = retrying ? 'Connecting…' : 'Finish subscribing';
        diagnostics.hidden = false;
        updateDiagnostics();
      }
      if (waitChecks < 10 && subscriptionTimer === undefined) {
        subscriptionTimer = setTimeout(() => {
          subscriptionTimer = undefined; waitChecks++; refreshStatus();
        }, 2_000);
      }
    } else {
      clearTimeout(subscriptionTimer); subscriptionTimer = undefined; waitChecks = 0; retrying = false;
      status.textContent = 'Use the subscription button below to enable or manage phone notifications.';
    }
  }
  async function updateDiagnostics() {
    const subscription = sdk.User.PushSubscription;
    const lines = [
      `Permission: ${Notification.permission}.`,
      `Opened as: ${installed ? 'Home Screen app' : 'browser page'}.`,
      `Push token: ${subscription.token ? 'received' : 'pending'}.`,
      `OneSignal device registration: ${subscription.id ? 'received' : 'pending'}.`,
    ];
    try {
      const scope = new URL('push/onesignal/', location.href).href;
      const registration = await navigator.serviceWorker.getRegistration(scope);
      lines.push(`Notification worker: ${registration?.active?.state || registration?.installing?.state || 'not registered yet'}.`);
      const nativeSubscription = await registration?.pushManager.getSubscription();
      lines.push(`Phone push channel: ${nativeSubscription ? 'connected' : 'pending'}.`);
    } catch (_) { lines.push('Notification worker status could not be checked.'); }
    if (lastSubscriptionError) lines.push(`Last attempt: ${lastSubscriptionError}`);
    byId('phonePushConnectionDetails').textContent = lines.join(' ');
  }
  function finishSubscription() {
    clearTimeout(subscriptionTimer); subscriptionTimer = undefined; waitChecks = 0; retrying = true;
    lastSubscriptionError = '';
    // Call directly from the tap handler to preserve iPhone's user activation.
    try {
      const request = sdk.User.PushSubscription.optIn();
      refreshStatus();
      Promise.resolve(request).then(() => { retrying = false; refreshStatus(); }).catch(error => {
        lastSubscriptionError = String(error?.message || 'Subscription could not be completed.').slice(0, 200);
        waitChecks = 10; retrying = false; refreshStatus();
      });
    } catch (error) {
      lastSubscriptionError = String(error?.message || 'Subscription could not be completed.').slice(0, 200);
      waitChecks = 10; retrying = false; refreshStatus();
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
    if (sdk) { finishSubscription(); return; }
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
        sdk.User.addEventListener?.('change', refreshStatus);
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
