// Cold navigation on a local fixture, not a carrier or hardware benchmark.
const target = 'http://127.0.0.1:8207/?source_channel=poster';
const origin = new URL(target).origin;
const profile = {
  offline: false, latency: 150, connectionType: 'cellular4g',
  downloadThroughput: 1_600_000 / 8, uploadThroughput: 750_000 / 8,
};
const device = { viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true };
const limit = 2000;
const metrics = ['fcp_ms', 'lcp_ms', 'ready_ms', 'first_screen_ms', 'wire_bytes'];
const report = {
  node: process.version, os: process.platform, arch: process.arch, device,
  cpu: 'host, unthrottled', network: 'CDP emulation, latency ms, throughput bytes/s',
  profile, cache: 'new context per run, HTTP cache disabled, service workers blocked',
  sample: 'navigation start through load + visible controls + 1000 ms observation',
  limit_ms: limit, runs: [], pass: false,
};

// Record in page time. Polling from the test process would add driver latency.
function observeScreen() {
  const state = window.__coldScreen = { lcp: 0, ready: 0 };
  function record(entries) {
    for (const e of entries) state.lcp = Math.max(state.lcp, e.startTime);
  }
  const po = new PerformanceObserver(list => record(list.getEntries()));
  po.observe({ type: 'largest-contentful-paint', buffered: true });
  function visible(el, hitTest = false) {
    if (!el?.checkVisibility({ checkOpacity: true, checkVisibilityCSS: true })) return false;
    const r = el.getBoundingClientRect();
    if (!r.width || !r.height || r.top < 0 || r.left < 0 ||
        r.bottom > innerHeight || r.right > innerWidth) return false;
    return !hitTest || el.contains(document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2));
  }
  state.valid = () => {
    const title = document.querySelector('h1');
    const box = document.querySelector('input[type=checkbox][data-testid=consent]');
    const start = document.querySelector('button[data-testid=start]');
    return visible(title) && /\p{Script=Han}/u.test(title.innerText) &&
      visible(box, true) && !box.checked && !box.matches(':disabled') &&
      visible(start) && start.matches(':disabled') && !!start.innerText.trim();
  };
  state.read = () => {
    record(po.takeRecords());
    return { fcp_ms: performance.getEntriesByName('first-contentful-paint')[0]?.startTime,
      lcp_ms: state.lcp, ready_ms: state.ready, valid: state.valid() };
  };
  let previous = false;
  function measure() {
    const valid = state.valid();
    if (valid && previous) state.ready = performance.now();
    else { previous = valid; requestAnimationFrame(measure); }
  }
  requestAnimationFrame(measure);
}

async function trial(browser, run) {
  const result = { run, pass: false, blocked: 0, wire_bytes: 0, responses: 0 };
  report.runs.push(result);
  let context, stage = 'context';
  try {
    context = await browser.newContext({ ...device, serviceWorkers: 'block' });
    await context.route('**/*', route => {
      if (new URL(route.request().url()).origin === origin) return route.continue();
      result.blocked++;
      return route.abort();
    });
    await context.routeWebSocket('**/*', socket => { result.blocked++; return socket.close(); });
    await context.addInitScript(observeScreen);
    const page = await context.newPage();
    const cdp = await context.newCDPSession(page);
    stage = 'cdp';
    await cdp.send('Network.enable');
    await cdp.send('Network.setCacheDisabled', { cacheDisabled: true });
    await cdp.send('Network.emulateNetworkConditions', profile);
    result.cdp_ack = true;
    const local = new Set();
    cdp.on('Network.requestWillBeSent', ({ requestId, request, redirectResponse }) => {
      if (local.delete(requestId)) result.wire_bytes += redirectResponse?.encodedDataLength ?? 0;
      if (new URL(request.url).origin === origin) local.add(requestId);
    });
    cdp.on('Network.loadingFinished', ({ requestId, encodedDataLength }) => {
      if (local.delete(requestId)) { result.wire_bytes += encodedDataLength; result.responses++; }
    });
    stage = 'navigation';
    const response = await page.goto(target, { waitUntil: 'load', timeout: 15000 });
    if (!response?.ok() || page.url() !== target) throw Error();
    stage = 'first_screen';
    await page.waitForFunction(() => window.__coldScreen?.ready > 0, null, { timeout: 7000 });
    await page.waitForTimeout(1000);
    const { valid, ...timing } = await page.evaluate(() => window.__coldScreen.read());
    Object.assign(result, timing);
    result.pending = local.size;
    if (!valid || result.blocked || !result.wire_bytes || !result.responses ||
        !Object.values(timing).every(n => Number.isFinite(n) && n > 0)) throw Error();
    result.first_screen_ms = Math.max(...Object.values(timing));
    result.pass = result.first_screen_ms <= limit;
    if (!result.pass) result.error = 'over_limit';
  } catch (error) {
    result.error = stage + (error.name === 'TimeoutError' ? '_timeout' : '_failed');
  } finally {
    await context?.close();
  }
}

let browser;
try {
  const { chromium } = await import('playwright-core');
  browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH || '/usr/bin/chromium',
    headless: true, args: ['--disable-background-networking', '--disable-component-update'] });
  report.chromium = browser.version();
  for (let i = 1; i <= 3; i++) await trial(browser, i);
  report.summary = {};
  for (const metric of metrics) {
    const values = report.runs.map(r => r[metric]).sort((a, b) => a - b);
    report.summary[metric] = values.every(Number.isFinite) ? { median: values[1], worst: values[2] } : null;
  }
  report.pass = report.runs.every(r => r.pass);
} catch {
  report.error = browser ? 'runner_failed' : 'playwright_or_chromium_unavailable';
} finally {
  try { await browser?.close(); } catch { report.pass = false; report.error = 'close_failed'; }
  console.log(JSON.stringify(report, (_, v) => typeof v === 'number' ? Math.ceil(v * 100) / 100 : v));
  if (!report.pass) process.exitCode = 1;
}
