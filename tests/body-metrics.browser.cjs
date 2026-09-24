// Run with Playwright available; serve the project and set BODY_METRICS_URL if needed.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const { chromium } = require('playwright');
const { toCSV, parseCSV } = require('../body-metrics.js');
const base = process.env.BODY_METRICS_URL || 'http://127.0.0.1:8765';
const key = 'everyday_toolkit_body_metrics_v1';
(async () => {
  const browser = await chromium.launch({ headless: true, executablePath: process.env.CHROME_PATH });
  try {
    const context = await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, deviceScaleFactor: 1 });
    const page = await context.newPage();
    const errors = [];
    page.on('pageerror', error => errors.push(error.message));
    const records = () => page.evaluate(key => JSON.parse(localStorage.getItem(key))?.records || [], key);
    const tapMetric = id => page.locator(`[data-metric="${id}"]`).click();
    const focused = id => page.evaluate(id => document.activeElement.id === id, id);
    const upload = text => page.locator('#csv-file').setInputFiles({ name: 'measurements.csv', mimeType: 'text/csv', buffer: Buffer.from(text) });
    await page.goto(base + '/index.html');
    await page.getByRole('link', { name: /身体记录/ }).click();
    assert.equal(await page.locator('.metric-button').count(), 10);
    assert.equal(await page.locator('[data-metric="hip_circumference"]').count(), 0);
    for (const [metric, value] of [['iliac_circumference', 93.2], ['abdomen1', 84.1]]) {
      await tapMetric(metric);
      assert(await focused('value-first'));
      assert(await page.locator('#side-controls').isHidden());
      await page.locator('#value-first').fill(String(value));
      await page.locator('#save-entry').click();
      const [saved] = await records();
      assert.deepEqual([saved.metric, saved.value, saved.unit, saved.side], [metric, value, 'cm', '']);
      await page.locator('#undo-save').click();
      assert.equal((await records()).length, 0);
    }
    await tapMetric('chest_circumference');
    assert(await focused('value-first'));
    assert.equal(await page.locator('#value-first').getAttribute('inputmode'), 'decimal');
    await page.locator('#save-entry').click();
    assert.match(await page.locator('#entry-error').innerText(), /数字/);
    await page.locator('#value-first').fill('94.5');
    await page.locator('#save-entry').click();
    assert.equal((await records())[0].value, 94.5);
    assert.equal((await records())[0].condition, 'relaxed');
    await page.reload();
    assert.match(await page.locator('#recent-list').innerText(), /94.5/);

    await tapMetric('grip_strength');
    await page.locator('#value-first').fill('42.5');
    await page.locator('#save-entry').click();
    assert(await focused('value-second'));
    assert.equal((await records()).length, 1);
    await page.locator('#value-second').fill('45.2');
    if (process.env.BODY_METRICS_SCREENSHOTS) await page.screenshot({ path: process.env.BODY_METRICS_SCREENSHOTS + '/body-entry.png' });
    await page.locator('#save-entry').click();
    let stored = await records();
    assert.equal(stored.length, 3);
    assert.deepEqual(stored.slice(-2).map(row => row.side), ['L', 'R']);
    assert.equal(stored[1].timestamp, stored[2].timestamp);
    await page.locator('#undo-save').click();
    assert.equal((await records()).length, 1);

    await tapMetric('forearm_circumference');
    await page.locator('[data-side="R"]').click();
    assert(await focused('value-second'));
    await page.locator('#value-second').fill('27,5');
    await page.locator('#save-entry').click();
    stored = await records();
    assert.equal(stored[1].side, 'R'); assert.equal(stored[1].value, 27.5);

    await page.locator('#add-metric').click();
    await page.locator('#custom-name').fill('肩围');
    await page.locator('#custom-metric').fill('shoulder_circumference');
    await page.locator('#custom-unit').fill('cm');
    await page.getByRole('button', { name: '创建并录入' }).click();
    assert(await focused('value-first'));
    await page.locator('#value-first').fill('110');
    await page.locator('summary').click();
    await page.locator('#note').fill('休息后, "自然站立"\n第二行');
    await page.locator('#save-entry').click();
    await page.reload();
    assert.equal(await page.locator('[data-metric="shoulder_circumference"]').count(), 1);
    const downloadPromise = page.waitForEvent('download');
    await page.locator('#export-csv').click();
    const download = await downloadPromise;
    const csv = fs.readFileSync(await download.path(), 'utf8');
    assert.equal(parseCSV(csv).length, 3);
    assert.equal(parseCSV(csv)[2].note, '休息后, "自然站立"\n第二行');
    await upload(csv);
    await page.waitForFunction(() => document.getElementById('data-feedback').textContent.includes('跳过 3'));
    assert.equal((await records()).length, 3);
    const imported = { timestamp: '2026-09-18T12:00:00+08:00', metric: 'test_metric', value: 123, unit: 'cm', side: '', condition: '', device: '', note: '<img src=x onerror=alert(1)>\n包含,逗号' };
    await upload(toCSV([imported]));
    await page.waitForFunction(() => document.getElementById('data-feedback').textContent.includes('已导入 1'));
    assert.equal((await records()).length, 4);
    assert.equal(await page.locator('#recent-list img').count(), 0);
    assert.match(await page.locator('#recent-list').innerText(), /<img/);
    await upload(toCSV([imported, { ...imported, value: -1 }]));
    await page.waitForFunction(() => document.getElementById('data-feedback').textContent.includes('无效'));
    assert.equal((await records()).length, 4);

    // Keyboard-sized viewport: save must remain inside the visible dialog.
    await page.setViewportSize({ width: 390, height: 360 });
    await tapMetric('grip_strength');
    const rect = await page.locator('#save-entry').boundingBox();
    assert(rect.y >= 0 && rect.y + rect.height <= 360, JSON.stringify(rect));
    await page.locator('#close-entry').click();
    for (const width of [320, 375, 430, 1000]) {
      await page.setViewportSize({ width, height: 844 });
      assert(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), 'Overflow at ' + width);
    }
    await page.setViewportSize({ width: 390, height: 844 });
    if (process.env.BODY_METRICS_SCREENSHOTS) await page.screenshot({ path: process.env.BODY_METRICS_SCREENSHOTS + '/body-home.png', fullPage: true });

    // Storage failure must not close the form or report successful saving.
    await tapMetric('chest_circumference');
    await page.locator('#value-first').fill('95');
    await page.evaluate(() => { Storage.prototype.setItem = () => { throw new DOMException('Full', 'QuotaExceededError'); }; });
    await page.locator('#save-entry').click();
    assert.match(await page.locator('#entry-error').innerText(), /保存失败/);
    assert.equal(await page.locator('#value-first').inputValue(), '95');
    assert.equal((await records()).length, 4);
    await page.reload();
    await page.evaluate(key => localStorage.setItem(key, '{broken'), key);
    await page.reload();
    assert(await page.locator('#storage-error').isVisible());
    await tapMetric('chest_circumference');
    await page.locator('#value-first').fill('96');
    await page.locator('#save-entry').click();
    assert.equal(await page.evaluate(key => localStorage.getItem(key), key), '{broken');
    assert.deepEqual(errors, []);
    console.log('Mobile entry, pair timestamps, single side, undo, persistence, custom metrics, CSV import/export, duplicate handling, malformed imports, XSS rendering, small viewports, and storage failures passed.');
  } finally { await browser.close(); }
})().catch(error => { console.error(error); process.exitCode = 1; });
