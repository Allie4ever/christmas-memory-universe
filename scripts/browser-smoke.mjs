import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { mkdir, writeFile } from 'node:fs/promises';
import { pathToFileURL } from 'node:url';

const { chromium } = await import(pathToFileURL(process.env.CMU_PLAYWRIGHT).href);
const base = 'http://localhost:4173/';
const server = spawn(process.execPath, ['scripts/serve.mjs', '--production'], { stdio: 'inherit' });
const results = [];
let browser;
await mkdir('preview', { recursive: true });

try {
  for (let elapsed = 0; elapsed < 5000; elapsed += 100) {
    if (await fetch(base).then(response => response.ok, () => false)) break;
    if (elapsed === 4900) throw new Error('The production server did not start.');
    await new Promise(resolve => setTimeout(resolve, 100));
  }
  browser = await chromium.launch({ args: ['--enable-unsafe-swiftshader'] });
  const context = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  const page = await context.newPage();
  page.setDefaultTimeout(9000);
  const faults = [], uploads = [];
  page.on('pageerror', error => faults.push(error.message));
  page.on('request', request => { if (!['GET', 'HEAD'].includes(request.method())) uploads.push(request.url()); });
  await page.goto(base);
  await page.locator('#envelope-to').filter({ hasText: 'To My Dearest Friend' }).waitFor();
  await page.screenshot({ path: 'preview/envelope.png' });
  await page.locator('#seal').click();
  await page.locator('#opening').waitFor({ state: 'hidden' });
  await page.locator('#stage[data-renderer="three"] canvas').waitFor();
  await page.screenshot({ path: 'preview/tree.png' });
  results.push('Envelope opens and Three.js WebGL renders the memory tree.');

  await page.getByRole('button', { name: 'Explore memories' }).click();
  await page.getByRole('button', { name: 'Gather the tree' }).waitFor();
  await page.mouse.move(1050, 470);
  await page.mouse.down();
  await page.mouse.move(1200, 520, { steps: 12 });
  await page.mouse.up();
  await page.mouse.wheel(0, -130);
  await page.waitForTimeout(850);
  await page.screenshot({ path: 'preview/universe.png' });
  await page.getByRole('button', { name: 'View photos' }).click();
  const before = await page.locator('#photo-index').textContent();
  await page.getByRole('button', { name: 'Next photo' }).click();
  assert.notEqual(await page.locator('#photo-index').textContent(), before);
  await page.waitForFunction(() => document.querySelector('#focused-card').getAnimations().length === 0);
  await page.screenshot({ path: 'preview/polaroid.png' });
  await page.getByRole('button', { name: 'Close photo' }).click();
  await page.locator('#photo-modal').waitFor({ state: 'hidden' });
  await page.getByRole('button', { name: 'One last letter' }).click();
  await page.locator('#letter-modal[open]').waitFor();
  await page.getByRole('button', { name: 'Close letter' }).click();
  results.push('Scatter, drag, zoom, photo navigation, and closing letter work.');

  const fixture = Buffer.from(await page.evaluate(() => {
    const canvas = document.createElement('canvas');
    canvas.width = 320;
    canvas.height = 480;
    const ctx = canvas.getContext('2d');
    ctx.fillStyle = '#a773a9';
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    return canvas.toDataURL('image/png').split(',')[1];
  }), 'base64');
  const testPhoto = { name: 'synthetic-test.png', mimeType: 'image/png', buffer: fixture };
  await page.getByRole('button', { name: 'Edit album' }).click();
  await page.getByRole('button', { name: 'Remove sample photos' }).click();
  await page.locator('#photo-files').setInputFiles([testPhoto, testPhoto]);
  await page.locator('#editor-status').filter({ hasText: 'Added 2 photo(s).' }).waitFor();
  await page.locator('#photo-list summary').first().click();
  await page.locator('#photo-list details[open]').getByLabel('Photo title').fill('A test memory');
  await page.locator('#photo-list details[open]').getByLabel('Date', { exact: true }).fill('2026-12-03');
  await page.locator('#photo-list details[open]').getByLabel('Replace photo').setInputFiles(testPhoto);
  await page.locator('#editor-status').filter({ hasText: 'Photo replaced.' }).waitFor();
  const expanded = page.locator('#photo-list details[open]').filter({ has: page.locator('summary', { hasText: 'A test memory' }) });
  await expanded.getByLabel('Memory', { exact: true }).fill('A synthetic winter story.');
  const later = expanded.getByRole('button', { name: 'Move later' });
  await later.scrollIntoViewIfNeeded();
  assert.ok(await later.evaluate(button => {
    const box = button.getBoundingClientRect();
    return button.contains(document.elementFromPoint(box.x + box.width / 2, box.y + box.height / 2));
  }), 'The reorder control must be reachable by pointer.');
  await later.click();
  assert.match(await page.locator('#photo-list summary').nth(1).innerText(), /A test memory/);
  await page.locator('#photo-list summary').first().click();
  await page.locator('#photo-list details').first().getByRole('button', { name: 'Delete photo' }).click();
  await page.getByLabel('Friend’s name').fill('A test recipient');
  await page.locator('#editor-status').filter({ hasText: 'Saved in this browser.' }).waitFor();
  await page.reload();
  await page.getByText('To A test recipient', { exact: true }).waitFor();
  await page.locator('#seal').click();
  await page.getByRole('button', { name: 'Edit album' }).click();
  await page.locator('#photo-list summary').filter({ hasText: 'A test memory' }).waitFor();
  assert.equal(await page.locator('#photo-list summary').count(), 1);
  // A one-second silent PCM clip exercises decoding without publishing any music.
  const wav = Buffer.alloc(44 + 16000);
  wav.write('RIFF'); wav.writeUInt32LE(wav.length - 8, 4); wav.write('WAVEfmt ', 8);
  wav.writeUInt32LE(16, 16); wav.writeUInt16LE(1, 20); wav.writeUInt16LE(1, 22);
  wav.writeUInt32LE(8000, 24); wav.writeUInt32LE(16000, 28);
  wav.writeUInt16LE(2, 32); wav.writeUInt16LE(16, 34);
  wav.write('data', 36); wav.writeUInt32LE(16000, 40);
  await page.locator('#music-file').setInputFiles({ name: 'silence.wav', mimeType: 'audio/wav', buffer: wav });
  const zipReady = page.waitForEvent('download');
  await page.locator('#offline-export').click();
  const zip = await zipReady;
  const { execFileSync } = await import('node:child_process');
  const { mkdtemp } = await import('node:fs/promises');
  const { tmpdir } = await import('node:os');
  const { join } = await import('node:path');
  const directory = await mkdtemp(join(tmpdir(), 'cmu-gift-'));
  const htmlReady = page.waitForEvent('download');
  await page.locator('#personal-export').click();
  const giftPath = join(directory, 'Synthetic-Gift.html');
  await (await htmlReady).saveAs(giftPath);
  const giftContext = await browser.newContext({ offline: true });
  const gift = await giftContext.newPage();
  const network = [];
  gift.on('request', request => { if (/^https?:/.test(request.url())) network.push(request.url()); });
  gift.on('pageerror', error => faults.push(error.message));
  await gift.goto(pathToFileURL(giftPath).href);
  await gift.getByText('To A test recipient', { exact: true }).waitFor();
  assert.ok(await gift.locator('#gift-import').isHidden());
  await gift.locator('#seal').click();
  await gift.locator('#stage[data-renderer="three"] canvas').waitFor();
  assert.ok(await gift.locator('#edit').isHidden());
  await gift.getByRole('button', { name: 'View photos' }).click();
  await gift.locator('#photo-title').filter({ hasText: 'A test memory' }).waitFor();
  assert.deepEqual(network, []);
  await giftContext.close();
  results.push('Self-contained HTML opened offline with the synthetic recipient, photo and WebGL renderer.');
  execFileSync('unzip', ['-q', await zip.path(), '-d', directory]);
  const offlineServer = spawn('python3', ['-m', 'http.server', '4174', '--bind', '127.0.0.1', '--directory', directory]);
  try {
    const deadline = Date.now() + 10000;
    while (!await fetch('http://127.0.0.1:4174/index.html').then(r => r.ok, () => false)) {
      if (Date.now() >= deadline || offlineServer.exitCode !== null) throw new Error('Offline gift server failed to start.');
      await new Promise(resolve => setTimeout(resolve, 100));
    }
    const offlinePage = await context.newPage();
    await offlinePage.route('**/*', route => route.request().url().startsWith('http://127.0.0.1:4174/') ? route.continue() : route.abort());
    await offlinePage.goto('http://127.0.0.1:4174/?offline');
    await offlinePage.getByText('To A test recipient', { exact: true }).waitFor();
    await offlinePage.locator('#seal').click();
    await offlinePage.waitForFunction(() => document.querySelector('audio').currentTime > 0);
    offlinePage.on('pageerror', error => faults.push(error.message));
    await offlinePage.locator('#music-controls summary').click();
    const toggle = offlinePage.locator('#music-play');
    await toggle.click();
    await toggle.click();
    await offlinePage.waitForFunction(() => {
      const audio = document.querySelector('audio');
      return !audio.paused && Math.abs(audio.volume - 0.45) < 0.001;
    });
    await toggle.click();
    await offlinePage.waitForFunction(() => document.querySelector('audio').paused);
    await offlinePage.getByRole('button', { name: 'View photos' }).click();
    assert.equal(await offlinePage.locator('#photo-title').innerText(), 'A test memory');
    await offlinePage.close();
  } finally { offlineServer.kill(); }
  const pending = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Export album', exact: true }).click();
  const path = await (await pending).path();
  assert.ok(path);
  results.push('Photo batch, replacement, reordering, deletion, and IndexedDB reload passed.');

  const mobile = await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
  const recipient = await mobile.newPage();
  recipient.on('pageerror', error => faults.push(error.message));
  recipient.on('request', request => { if (!['GET', 'HEAD'].includes(request.method())) uploads.push(request.url()); });
  await recipient.goto(base);
  await recipient.getByRole('button', { name: 'Import an album' }).click();
  await recipient.locator('#album-file').setInputFiles(path);
  await recipient.getByText('To A test recipient', { exact: true }).waitFor();
  await recipient.locator('#seal').tap();
  await recipient.locator('#opening').waitFor({ state: 'hidden' });
  await recipient.screenshot({ path: 'preview/mobile-gift.png' });
  assert.equal(await recipient.getByRole('button', { name: 'Edit album' }).count(), 0);
  await recipient.getByRole('button', { name: 'View photos' }).tap();
  await recipient.locator('#photo-title').filter({ hasText: 'A test memory' }).waitFor();
  assert.equal(await recipient.locator('#photo-story').innerText(), 'A synthetic winter story.');
  assert.equal(await recipient.locator('#photo-date').innerText(), '2026-12-03');
  assert.deepEqual(faults, []);
  assert.deepEqual(uploads, []);
  results.push('Fresh mobile-sized Chromium context imported the gift and browsed the real photo with touch. No browser exceptions or upload requests.');
  await mobile.close();
  await page.bringToFront();
  await page.getByRole('button', { name: 'Back to album' }).click();
  await page.evaluate(() => Object.defineProperty(navigator.mediaDevices, 'getUserMedia', {
    configurable: true, value: () => Promise.reject(new DOMException('Test denial', 'NotAllowedError'))
  }));
  await page.locator('#camera-toggle').click();
  await page.getByText('Camera permission was declined.').waitFor();
  await page.locator('#camera-stop').click();
  await page.evaluate(() => {
    const canvas = document.createElement('canvas');
    canvas.width = canvas.height = 32;
    const stream = canvas.captureStream(5);
    const tick = setInterval(() => canvas.getContext('2d').fillRect(0, 0, 32, 32), 100);
    setTimeout(() => clearInterval(tick), 5000);
    window.testTrack = stream.getVideoTracks()[0];
    Object.defineProperty(navigator.mediaDevices, 'getUserMedia', { value: async () => stream });
  });
  await page.route('https://cdn.jsdelivr.net/**', route => route.abort());
  await page.locator('#camera-toggle').click();
  await page.locator('#camera-state').filter({ hasText: 'Hand tracking could not start' }).waitFor();
  assert.equal(await page.evaluate(() => window.testTrack.readyState), 'ended');
  await page.locator('#camera-stop').click();
  await page.getByRole('button', { name: 'Edit album' }).click();
  await page.locator('#photo-files').setInputFiles(Array.from({ length: 39 }, (_, i) => ({ ...testPhoto, name: 'winter-' + i + '.png' })));
  await page.locator('#editor-status').filter({ hasText: 'Added 39 photo(s).' }).waitFor({ timeout: 60000 });
  for (const width of [390, 768, 1440]) {
    await page.setViewportSize({ width, height: 800 });
    const last = page.locator('#photo-list details').last();
    if (!(await last.getAttribute('open') === '')) await last.locator('summary').click();
    await last.getByRole('button', { name: 'Move earlier' }).click();
    assert.equal(await page.locator('#photo-list details').count(), 40);
  }
  assert.deepEqual(faults, []);
  assert.deepEqual(uploads, []);
  await page.locator('#projects summary').click();
  page.once('dialog', dialog => dialog.accept('Disposable test gift'));
  await page.locator('#project-new').click();
  await page.waitForURL(/project=[a-f0-9-]{36}/);
  await page.locator('#projects summary').click();
  await page.waitForFunction(() => document.querySelector('#project-list')?.selectedOptions[0]?.text === 'Disposable test gift');
  page.once('dialog', dialog => dialog.dismiss());
  await page.locator('#project-delete').click();
  assert.equal(await page.locator('#project-list option:checked').innerText(), 'Disposable test gift');
  page.once('dialog', dialog => dialog.accept());
  await page.locator('#project-delete').click();
  await page.waitForURL(/project=current/);
  await page.locator('#projects summary').click();
  await page.waitForFunction(() => document.querySelector('#project-list')?.options.length > 0);
  assert.equal(await page.locator('#project-list option').allTextContents().then(names => names.includes('Disposable test gift')), false);
  assert.equal(await page.locator('#photo-list details').count(), 40);
  console.log(results.join('\n'));
} catch (error) {
  results.push(String(error));
  throw error;
} finally {
  await writeFile('preview/browser-results.txt', results.join('\n') + '\n');
  await browser?.close();
  server.kill();
}
