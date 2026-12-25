import { readFile } from 'node:fs/promises';
import { expect, test } from '@playwright/test';
import { openYard, scoopAndThrow } from './yard';

interface Saved {
  build: string;
  events: { t: number; type: string; data?: Record<string, unknown> }[];
}

test('Settings saves the playtest log to a file, with the play so far in it', async ({ page }) => {
  // Without a share sheet, so the file comes down as a download the test can read.
  await page.addInitScript(() => {
    Object.defineProperty(navigator, 'canShare', { value: () => false });
  });
  await openYard(page);
  await scoopAndThrow(page);
  await page.getByRole('button', { name: 'Settings' }).tap();
  const settings = page.getByRole('region', { name: 'Settings' });
  await settings.locator('.save-log').scrollIntoViewIfNeeded();
  await test.info().attach('settings', { body: await page.screenshot(), contentType: 'image/png' });
  const coming = page.waitForEvent('download');
  await settings.locator('.save-log').tap();
  const file = await coming;
  expect(file.suggestedFilename()).toMatch(/^snow-day-log-.*\.json\.txt$/);

  const log = JSON.parse(await readFile(await file.path(), 'utf8')) as Saved;
  const types = log.events.map((e) => e.type);
  for (const type of ['session.start', 'job.start', 'snow.scoop', 'snow.throw', 'perf.frames'])
    expect(types).toContain(type);
  // How quick the drawing was, for when these tests start to creep.
  const start = log.events[0]?.t ?? 0;
  for (const e of log.events)
    console.log(((e.t - start) / 1000).toFixed(1), e.type, JSON.stringify(e.data ?? {}));
  await expect(settings.locator('.save-log')).toHaveText('Saved to Downloads');
  await test.info().attach('playtest-log', { path: await file.path() });
});
