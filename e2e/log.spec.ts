import { readFile } from 'node:fs/promises';
import { expect, test } from '@playwright/test';
import { openYard, scoopAndThrow } from './yard';

interface Saved {
  build: string;
  events: { type: string; data?: Record<string, unknown> }[];
}

test('Settings sends the playtest log or saves it to a file, with the play so far in it', async ({
  page,
}) => {
  // Without a share sheet, so the file comes down as a download the test can read.
  await page.addInitScript(() => {
    Object.defineProperty(navigator, 'canShare', { value: () => false });
  });
  // Never the real thing: a test doesn't upload.
  let answer = { status: 200, json: { code: 'K7QX', key: 'x' } as object };
  let sent: Saved | undefined;
  await page.route('**/api/logs', async (route) => {
    sent = route.request().postDataJSON() as Saved;
    await route.fulfill(answer);
  });
  await openYard(page);
  await scoopAndThrow(page);
  await page.getByRole('button', { name: 'Settings' }).tap();
  const settings = page.getByRole('region', { name: 'Settings' });
  await settings.locator('.save-log').scrollIntoViewIfNeeded();
  await test.info().attach('settings', { body: await page.screenshot(), contentType: 'image/png' });
  const said = settings.getByRole('status');
  await settings.locator('.send-log').tap();
  await expect(said).toContainText('K7QX');
  expect(sent?.events.map((e) => e.type)).toContain('snow.scoop');
  answer = { status: 500, json: { error: 'No LOGS KV binding' } };
  await settings.locator('.send-log').tap();
  await expect(said).toContainText("isn't set up yet");

  const coming = page.waitForEvent('download');
  await settings.locator('.save-log').tap();
  const file = await coming;
  expect(file.suggestedFilename()).toMatch(/^snow-day-log-.*\.json\.txt$/);

  const log = JSON.parse(await readFile(await file.path(), 'utf8')) as Saved;
  const types = log.events.map((e) => e.type);
  for (const type of ['session.start', 'job.start', 'snow.scoop', 'snow.throw', 'perf.frames'])
    expect(types).toContain(type);
  // How quick the drawing was here, for when these tests start to creep.
  const drawn = log.events.find((e) => e.type === 'perf.frames');
  console.log('Drawing speed on this machine:', JSON.stringify(drawn?.data));
  await expect(said).toHaveText('Saved to Downloads.');
  await test.info().attach('playtest-log', { path: await file.path() });
});
