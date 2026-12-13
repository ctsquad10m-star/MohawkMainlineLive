const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const code = fs.readFileSync('frontend/app-push.js', 'utf8');

function setup({ embedded = false, apple = false, ipadDesktop = false, installed = false, supported = true, alertStatus } = {}) {
  const elements = Object.fromEntries(['phonePushStatus', 'phonePushConnect', 'phonePushDirect', 'phonePushPrompt', 'phonePushInstall'].map(id => [id, { hidden: id !== 'phonePushStatus' && id !== 'phonePushDirect', textContent: '', addEventListener(type, handler) { this[type] = handler; } }]));
  const scripts = [], observers = {}, timers = new Map();
  const sdk = { initCount: 0, optInCount: 0, User: { PushSubscription: { id: null, token: null, optedIn: false, optIn() { sdk.optInCount++; }, addEventListener(event, listener) { observers.subscription = listener; } } }, Notifications: { addEventListener(event, listener) { observers.permission = listener; } }, async init(options) { this.initCount++; this.options = options; } };
  const window = { self: {} }; window.top = embedded ? {} : window.self;
  if (supported) { window.PushManager = {}; window.Notification = {}; }
  const context = {
    window, navigator: { userAgent: apple ? 'iPhone' : 'browser', platform: ipadDesktop ? 'MacIntel' : '', maxTouchPoints: ipadDesktop ? 5 : 0, ...(supported ? { serviceWorker: {} } : {}) },
    document: { getElementById: id => elements[id] ||= { hidden: true }, createElement: () => ({}), head: { append(script) { scripts.push(script); } }, addEventListener(event, listener) { observers[event] = listener; } },
    Notification: { permission: 'default' }, location: { href: 'https://ctsquad10m-star.github.io/MohawkMainlineLive/map-embed.html#settings', hash: alertStatus ? '#settings' : '', reload() {} },
    fetch: async () => ({ ok: true, json: async () => alertStatus }), AbortSignal,
    isSecureContext: true, matchMedia: () => ({ matches: installed }), URL,
    setTimeout(fn) { timers.set(1, fn); return 1; }, clearTimeout(id) { timers.delete(id); },
  };
  vm.runInNewContext(code, context);
  return { elements, scripts, sdk, context, observers, timers, async connect() { elements.phonePushConnect.click(); await window.OneSignalDeferred[0](sdk); } };
}
test('embedded and unsupported devices do not load SDK or request permission', () => {
  const embed = setup({ embedded: true });
  assert.equal(embed.elements.phonePushConnect.hidden, true);
  assert.equal(embed.elements.phonePushDirect.hidden, false);
  assert.equal(embed.elements.phonePushDirect.href, 'https://ctsquad10m-star.github.io/MohawkMainlineLive/map-embed.html#settings');
  assert.equal(embed.scripts.length, 0);
  const unsupported = setup({ supported: false });
  assert.equal(unsupported.elements.phonePushConnect.hidden, true);
  assert.match(unsupported.elements.phonePushStatus.textContent, /unavailable/);
});
test('automatic sender availability is independent of device enrollment and reports missing activation or errors', async () => {
  for (const [alertStatus, expected] of [
    [{ configured: false, state: 'needs_key' }, /waiting for activation/],
    [{ configured: true, state: 'watching' }, /configured for all subscribed devices/],
    [{ configured: true, state: 'error' }, /service error/],
    [{ configured: true, state: 'no_subscribers' }, /no subscribed recipients/],
  ]) {
    const page = setup({ alertStatus });
    await new Promise(resolve => setImmediate(resolve));
    assert.match(page.elements.heritagePushStatus.textContent, expected);
    assert.equal(page.scripts.length, 0, 'availability check does not initialize push SDK');
  }
});
test('iPhone and desktop-mode iPad require Home Screen; installed web apps may connect', () => {
  for (const options of [{ apple: true }, { ipadDesktop: true }]) {
    const page = setup(options);
    assert.equal(page.elements.phonePushInstall.hidden, false);
    assert.equal(page.elements.phonePushConnect.hidden, true);
    assert.equal(page.scripts.length, 0);
  }
  assert.equal(setup({ apple: true, installed: true }).elements.phonePushConnect.hidden, false);
});
test('SDK loads only after connecting, initializes once, and tracks actual subscription state', async () => {
  const page = setup();
  assert.equal(page.scripts.length, 0);
  await page.connect();
  assert.equal(page.scripts.length, 1);
  assert.equal(page.scripts[0].src, 'https://cdn.onesignal.com/sdks/web/v16/OneSignalSDK.page.js');
  assert.equal(page.sdk.initCount, 1);
  assert.equal(page.sdk.options.appId, 'f736e3f4-32bf-4739-8fbc-8a43c8f54fde');
  assert.equal(page.elements.phonePushPrompt.hidden, false);
  assert.match(page.elements.phonePushStatus.textContent, /subscription button/);
  page.context.Notification.permission = 'granted';
  page.observers.permission();
  assert.match(page.elements.phonePushStatus.textContent, /Connecting/);
  Object.assign(page.sdk.User.PushSubscription, { id: 'test-device', token: 'test-token', optedIn: true });
  page.observers.subscription();
  assert.match(page.elements.phonePushStatus.textContent, /enabled for this device/);
  Object.assign(page.sdk.User.PushSubscription, { id: 'test-device', optedIn: false });
  page.context.Notification.permission = 'denied';
  page.observers.permission();
  assert.match(page.elements.phonePushStatus.textContent, /blocked/);
  assert.equal(page.timers.size, 0);
});
test('stalled enrollment offers a tap-triggered retry and stops polling; permission alone is not subscription success', async () => {
  const page = setup();
  await page.connect();
  page.context.Notification.permission = 'granted';
  page.observers.permission();
  for (let i = 0; i < 10; i++) {
    const handler = page.timers.get(1); page.timers.delete(1); handler();
  }
  assert.equal(page.timers.size, 0, 'polling is bounded');
  assert.match(page.elements.phonePushStatus.textContent, /has not finished connecting/);
  assert.equal(page.elements.phonePushConnect.hidden, false);
  assert.equal(page.elements.phonePushConnect.textContent, 'Finish subscribing');
  assert.equal(page.sdk.optInCount, 0, 'no automatic opt-in retry');
  page.elements.phonePushConnect.click();
  assert.equal(page.sdk.optInCount, 1, 'retry is called synchronously from the tap');
  Object.assign(page.sdk.User.PushSubscription, { id: 'registered-device', optedIn: true });
  page.observers.subscription();
  assert.doesNotMatch(page.elements.phonePushStatus.textContent, /enabled for this device/);
  page.sdk.User.PushSubscription.token = 'native-push-token';
  page.observers.subscription();
  assert.match(page.elements.phonePushStatus.textContent, /enabled for this device/);
  assert.equal(page.elements.phonePushConnect.hidden, true);
  page.sdk.User.PushSubscription.optedIn = false;
  page.observers.subscription();
  assert.match(page.elements.phonePushStatus.textContent, /turned off/);
  assert.equal(page.timers.size, 0, 'deliberate opt-out does not start enrollment retries');
});
test('failed opt-in stays actionable and does not claim enrollment succeeded', async () => {
  const page = setup();
  await page.connect();
  page.context.Notification.permission = 'granted';
  page.sdk.User.PushSubscription.optIn = () => { throw new Error('Push channel unavailable'); };
  page.elements.phonePushConnect.click();
  assert.match(page.elements.phonePushStatus.textContent, /has not finished connecting/);
  assert.equal(page.elements.phonePushConnect.disabled, false);
});
test('network and SDK failures show recovery without false enrollment success', async () => {
  const page = setup();
  page.elements.phonePushConnect.click(); page.scripts[0].onerror();
  assert.match(page.elements.phonePushStatus.textContent, /could not connect/);
  assert.equal(page.elements.phonePushConnect.disabled, false);
  assert.equal(page.elements.phonePushPrompt.hidden, true);
  const rejected = setup();
  rejected.sdk.init = async () => { throw new Error('Wrong site origin'); };
  await rejected.connect();
  assert.match(rejected.elements.phonePushStatus.textContent, /could not connect/);
});
test('published manifest and worker URLs stay inside the GitHub project directory', () => {
  const manifest = JSON.parse(fs.readFileSync('frontend/manifest.webmanifest', 'utf8'));
  const base = new URL('https://ctsquad10m-star.github.io/MohawkMainlineLive/manifest.webmanifest');
  assert.equal(new URL(manifest.scope, base).pathname, '/MohawkMainlineLive/');
  assert.equal(new URL(manifest.start_url, base).pathname, '/MohawkMainlineLive/map-embed.html');
  assert.equal(manifest.display, 'standalone');
  for (const icon of manifest.icons) assert.ok(fs.existsSync('frontend/' + icon.src));
  for (const name of ['OneSignalSDKWorker.js', 'OneSignalSDKUpdaterWorker.js']) {
    const worker = fs.readFileSync('frontend/push/onesignal/' + name, 'utf8');
    assert.match(worker, /importScripts\('https:\/\/cdn.onesignal.com\/sdks\/web\/v16\/OneSignalSDK.sw.js'\)/);
  }
});
