const { test } = require('node:test');
const assert = require('node:assert/strict');
const { chromium } = require('playwright');

for (const [locale, timezoneId, expected] of [
  ['de-DE', 'Europe/Berlin', '12/11/2026, 14:03:00'],
  ['en-NZ', 'Pacific/Auckland', '13/11/2026, 02:03:00 am'],
]) {
  test(`refresh during Ack in ${timezoneId}`, { timeout: 15000 }, async t => {
    const browser = await chromium.launch();
    t.after(() => browser.close());
    const page = await browser.newPage({ locale, timezoneId });
    const incident = { id: 'A', openedAt: '2026-11-12T13:03:00.000Z', severity: 'sev2',
      service: 'exports', region: 'eu', summary: 'timeout' };
    let count = 0;
    const initial = Promise.withResolvers();
    const response = Promise.withResolvers();
    await page.route('**/incidents?*', async route => {
      await initial.promise;
      count++;
      const incidents = count === 1 ? [incident] : [
        { ...incident, id: 'B', openedAt: '2026-11-12T13:04:00.000Z' }, incident,
      ];
      await route.fulfill({ json: { incidents, cursor: String(count) } });
    });
    let target;
    await page.route('**/ack?*', async route => {
      target = new URL(route.request().url()).searchParams.get('id');
      await response.promise;
      await route.fulfill({ json: { id: target } });
    });
    await page.goto(process.env.BOARD_URL || 'http://localhost:3000');
    await page.getByTestId('loader').waitFor();
    initial.resolve();
    const row = page.locator('[data-id="A"]');
    await row.getByTestId('ack').click();
    assert.equal(await page.getByTestId('loader').count(), 0);
    const time = row.locator('time');
    assert.equal(await time.getAttribute('datetime'), incident.openedAt);
    assert.equal((await time.innerText()).replace(/\s/g, ' '), expected);
    await page.locator('[data-id="B"]').waitFor({ timeout: 3500 });
    assert.equal(await page.getByTestId('incident-row').first().getAttribute('data-id'), 'B');
    response.resolve();
    await row.getByTestId('acked').waitFor();
    assert.equal(target, 'A');
    assert.ok(await page.locator('[data-id="B"]').getByTestId('ack').isEnabled());
  });
}
