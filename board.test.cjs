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
    const bar = page.getByTestId('new-bar');
    await bar.waitFor({ timeout: 3500 });
    assert.equal(await bar.innerText(), '1 new');
    assert.equal(await page.getByTestId('incident-row').count(), 1);
    await bar.click();
    assert.ok(await bar.isHidden());
    assert.equal(await page.getByTestId('incident-row').first().getAttribute('data-id'), 'B');
    response.resolve();
    await row.getByTestId('acked').waitFor();
    assert.equal(target, 'A');
    assert.ok(await page.locator('[data-id="B"]').getByTestId('ack').isEnabled());
  });
}

test('a refresh cannot put a different Ack under a stationary pointer', { timeout: 15000 }, async t => {
  const browser = await chromium.launch();
  t.after(() => browser.close());
  const page = await browser.newPage();
  const original = { id: 'INC-4919', openedAt: '2026-11-12T13:03:00.000Z',
    severity: 'sev2', service: 'exports', region: 'eu-central', summary: 'login loop on mobile' };
  const incoming = { ...original, id: 'INC-7643', openedAt: '2026-11-12T13:04:00.000Z' };
  let count = 0;
  await page.route('**/incidents?*', route => {
    const incidents = ++count === 1 ? [original] : [incoming, original];
    return route.fulfill({ json: { incidents, cursor: String(count) } });
  });
  const targets = [];
  await page.route('**/ack?*', route => {
    const id = new URL(route.request().url()).searchParams.get('id');
    targets.push(id);
    return route.fulfill({ json: { id } });
  });
  await page.goto(process.env.BOARD_URL || 'http://localhost:3000');
  const button = page.locator('[data-id="INC-4919"] button');
  await button.hover();
  const { x, y, width, height } = await button.boundingBox();
  await page.getByTestId('new-bar').waitFor({ timeout: 3500 });
  await page.mouse.click(x + width / 2, y + height / 2);
  await page.getByTestId('acked').waitFor({ timeout: 2500 });
  assert.deepEqual(targets, [original.id]);
  await page.getByTestId('new-bar').click();
  assert.ok(await page.locator('[data-id="INC-4919"] [data-testid="acked"]').isVisible());
});
