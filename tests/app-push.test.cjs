const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const code = fs.readFileSync('frontend/app-push.js', 'utf8');

function setup({ embedded = false, apple = false, ipadDesktop = false, installed = false, supported = true } = {}) {
  const elements = Object.fromEntries(['phonePushStatus', 'phonePushConnect', 'phonePushDirect', 'phonePushPrompt', 'phonePushInstall'].map(id => [id, { hidden: id !== 'phonePushStatus' && id !== 'phonePushDirect', textContent: '', addEventListener(type, handler) { this[type] = handler; } }]));
  const scripts = [], observers = {}, timers = new Map();
  const sdk = { initCount: 0, User: { PushSubscription: { id: null, optedIn: false, addEventListener(event, listener) { observers.subscription = listener; } } }, Notifications: { addEventListener(event, listener) { observers.permission = listener; } }, async init(options) { this.initCount++; this.options = options; } };
  const window = { self: {} }; window.top = embedded ? {} : window.self;
  if (supported) { window.PushManager = {}; window.Notification = {}; }
  const context = {
    window, navigator: { userAgent: apple ? 'iPhone' : 'browser', platform: ipadDesktop ? 'MacIntel' : '', maxTouchPoints: ipadDesktop ? 5 : 0, ...(supported ? { serviceWorker: {} } : {}) },
    document: { getElementById: id => elements[id], createElement: () => ({}), head: { append(script) { scripts.push(script); } }, addEventListener(event, listener) { observers.visibility = listener; } },
    Notification: { permission: 'default' }, location: { href: 'https://ctsquad10m-star.github.io/MohawkMainlineLive/map-embed.html#settings', reload() {} },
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
  assert.match(page.elements.phonePushStatus.textContent, /Waiting/);
  Object.assign(page.sdk.User.PushSubscription, { id: 'test-device', optedIn: true });
  page.observers.subscription();
  assert.match(page.elements.phonePushStatus.textContent, /enabled for this device/);
  Object.assign(page.sdk.User.PushSubscription, { id: 'test-device', optedIn: false });
  page.context.Notification.permission = 'denied';
  page.observers.permission();
  assert.match(page.elements.phonePushStatus.textContent, /blocked/);
  assert.equal(page.timers.size, 0);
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
