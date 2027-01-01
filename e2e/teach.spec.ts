import { expect, type Page, test } from '@playwright/test';
import {
  beenAround,
  everywhere,
  getUp,
  holdDown,
  logPicture,
  newsOf,
  nextFrame,
  openMain,
  putAway,
  scoopAndThrow,
  seeCalls,
  takeFirstJob,
  turnTo,
} from './yard';

/** One that's wrong doesn't stop the rest being looked at. */
const softly = expect.configure({ soft: true });

const SIZES = [
  [986, 443],
  [740, 360],
  [568, 320],
] as const;

/** In the page: what's wrong with where the step is, if anything. */
function wrongWith(press: readonly string[]): string[] {
  const step = document.querySelector('.coach')?.getBoundingClientRect();
  if (!step?.width) return ['no step'];
  const out = step.left < 0 || step.top < 0 || step.right > innerWidth || step.bottom > innerHeight;
  const covers = press.flatMap((other) =>
    [...document.querySelectorAll(`#hud ${other}`)]
      .filter((el) => getComputedStyle(el).visibility !== 'hidden')
      .filter((el) => {
        const b = el.getBoundingClientRect();
        const across = Math.min(step.right, b.right) - Math.max(step.left, b.left);
        const down = Math.min(step.bottom, b.bottom) - Math.max(step.top, b.top);
        return b.width > 0 && across > 0 && down > 0;
      })
      .map((el) => `covers ${other}: ${el.textContent.trim()}`),
  );
  return out ? ['off the screen', ...covers] : covers;
}

/** A right thumb on the garage, sliding till they've turned to something. */
async function turnUntil(page: Page, at: string): Promise<void> {
  const garage = page.getByRole('region', { name: 'Garage' });
  const thumb = await page.context().newCDPSession(page);
  let x = 480;
  const touchPoints = (): { x: number; y: number }[] => [{ x, y: 150 }];
  await thumb.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: touchPoints() });
  await expect(async () => {
    x += 12;
    await thumb.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: touchPoints() });
    await nextFrame(page);
    await expect(garage).toHaveAttribute('data-at', at, { timeout: 200 });
  }).toPass({ intervals: [50] });
  await thumb.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
}

/** On any phone the step's all on the screen, and covers nothing that can be pressed. */
async function looksRight(page: Page, name: string, press: readonly string[]): Promise<void> {
  for (const [width, height] of SIZES) {
    await page.setViewportSize({ width, height });
    const size = `${name} ${String(width)}`;
    // It looks again at where everything is a few times a second. All measured in one go, since a slow machine takes its time
    // over each thing it's asked.
    await softly.poll(() => page.evaluate(wrongWith, press), { message: size }).toEqual([]);
    await logPicture(page, size);
  }
  await page.setViewportSize({ width: 844, height: 390 });
}

test('a new Career says what is going on, and then how to do each thing, till it has been done', async ({
  page,
}) => {
  const errors: string[] = [];
  page.on('pageerror', (error) => errors.push(error.message));
  await openMain(page, '/', true);
  await page.getByRole('button', { name: 'Career' }).tap();
  await page
    .getByRole('region', { name: 'Alarm' })
    .getByRole('button', { name: 'Shut it off' })
    .tap();
  // They get a look at the garage, and then why they're up at this hour.
  const news = newsOf(page);
  await expect(news).toContainText('It snowed all night', { timeout: 60_000 });
  for (const [width, height] of SIZES) {
    await page.setViewportSize({ width, height });
    const box = await news.locator('article').boundingBox();
    expect.soft((box?.y ?? -1) + (box?.height ?? 0), String(width)).toBeLessThanOrEqual(height);
    expect.soft(box?.y ?? -1, String(width)).toBeGreaterThanOrEqual(0);
    await logPicture(page, `why ${String(width)}`);
  }
  await putAway(page);
  const step = page.locator('.coach');
  await expect(step).toContainText('who called?');
  await looksRight(page, 'garage step', ['.shed button', '.shed .news']);
  // Out of the way, it's a question mark, and what it's about is still lit. A tap on that brings the words back.
  await step.getByRole('button', { name: 'Hide this tip' }).tap();
  await expect(step).not.toContainText('who called?', { useInnerText: true });
  await looksRight(page, 'garage step small', ['.shed button', '.shed .news']);
  const back = step.getByRole('button', { name: 'Show this tip' });
  await back.tap();
  await expect(step).toContainText('who called?', { useInnerText: true });
  // Once they're looking at the board it's about the button for that. Small, that's still lit.
  await turnUntil(page, 'calls');
  await expect(step).toContainText('There it is!', { useInnerText: true });
  await looksRight(page, 'found the board', ['.shed button', '.shed .news', '.shed .ware']);
  await step.getByRole('button', { name: 'Hide this tip' }).tap();
  const see = page.locator('.shed .look-here');
  await expect(see).toContainText('See who called');
  await see.tap();
  // The next one's there in full.
  await expect(step).toContainText('Take the job', { useInnerText: true });
  await looksRight(page, 'board step', ['.board button', '.board .purse']);
  await page.getByRole('region', { name: 'Job board' }).locator('.call').first().tap();
  // At the wheel, with a word on that as well. It's still there a good while later.
  await expect(step).toContainText('Left thumb drives');
  await expect(page.locator('.look-here')).toHaveClass(/stick/);
  await looksRight(page, 'wheel step', ['.round', '.nav canvas', '.nav p', '.pill']);
  await page.waitForTimeout(8000);
  await expect(step).toContainText('Left thumb drives');
  // Small, it's off the road, and not had.
  await step.getByRole('button', { name: 'Hide this tip' }).tap();
  await expect(page.locator('.look-here')).toHaveClass(/stick/);
  await looksRight(page, 'wheel step small', ['.round', '.nav canvas', '.nav p', '.pill']);
  // Any of it can be read again, off the Help page in Settings, and there's a way out of the rest.
  await page.getByRole('button', { name: 'Settings' }).tap();
  await expect(step).toBeHidden();
  await turnTo(page, 'Help');
  await page.getByRole('button', { name: 'Lessons' }).tap();
  const list = page.getByRole('region', { name: 'Lessons' });
  await expect(list.locator('li')).toHaveCount(1);
  await logPicture(page, 'lessons');
  await list.getByRole('button', { name: 'Why you shovel' }).tap();
  await expect(news).toContainText('It snowed all night');
  await putAway(page);
  await expect(list).toBeVisible();
  await list.getByRole('button', { name: 'Skip the rest' }).tap();
  await list.getByRole('button', { name: 'Done' }).tap();
  await page.getByRole('button', { name: 'Back to the yard' }).tap();
  await expect(page.locator('body')).toHaveAttribute('data-main', 'Drift');
  await nextFrame(page);
  await expect(step).toBeHidden();
  expect(errors).toEqual([]);
});

test('in the yard a card says what the job is, and the steps how to shovel it', async ({
  page,
}) => {
  await beenAround(page, everywhere, ['walk', 'fill', 'throw', 'more']);
  await openMain(page, '/', true);
  await getUp(page);
  await takeFirstJob(page);
  await expect(newsOf(page)).toContainText("This is Mrs. Alder's walk", { timeout: 60_000 });
  await logPicture(page, 'what a job is');
  await putAway(page);
  const step = page.locator('.coach');
  const press = ['.round', '.main', '.pill', '.clip'];
  await expect(step).toContainText('hold Shovel to fill up');
  await looksRight(page, 'fill step', press);
  // Done, each makes way for the next, whether or not it was out of the way.
  await step.getByRole('button', { name: 'Hide this tip' }).tap();
  await scoopAndThrow(page);
  await expect(step).toContainText('it adds up here');
  await looksRight(page, 'more step', press);
});

test('a few throws in, a step says how to see the snow that is left', async ({ page }) => {
  await beenAround(page, everywhere, ['look']);
  await openMain(page);
  await getUp(page);
  await takeFirstJob(page);
  const step = page.locator('.coach');
  const press = ['.round', '.main', '.pill', '.clip'];
  // Each throw leaves them turned to a fresh bit of snow.
  await scoopAndThrow(page, -60);
  await scoopAndThrow(page, -60);
  await scoopAndThrow(page);
  await expect(step).toContainText("the snow that's left lights up");
  await looksRight(page, 'look step', press);
  await page.locator('#hud .clip').tap();
  await expect(page.locator('.look-here')).toHaveCount(0);
});

test('the line to follow is explained on the way, beside the small map', async ({ page }) => {
  await beenAround(page, [], ['line']);
  await openMain(page, '/', true);
  await getUp(page);
  await page.getByRole('region', { name: 'Job board' }).locator('.call').first().tap();
  await expect(page.locator('.coach')).toContainText('Follow the green line to Mrs. Alder');
  await looksRight(page, 'line step', ['.round', '.nav canvas', '.nav p', '.pill']);
});

test('somebody who has played before can skip the lot from the first card', async ({ page }) => {
  await openMain(page, '/', true);
  await page.getByRole('button', { name: 'Career' }).tap();
  await page
    .getByRole('region', { name: 'Alarm' })
    .getByRole('button', { name: 'Shut it off' })
    .tap();
  await expect(newsOf(page)).toContainText('It snowed all night', { timeout: 60_000 });
  // It asks first. Keeping them is one tap, and there's the card again.
  const news = newsOf(page);
  const skip = news.getByRole('button', { name: 'Hold to skip the lessons' });
  const asked = (): Promise<void> => expect(news).toContainText('First time playing?');
  await expect(skip).toBeEnabled();
  await holdDown(page, skip, asked);
  for (const [width, height] of SIZES) {
    await page.setViewportSize({ width, height });
    const box = await news.locator('article').boundingBox();
    expect.soft((box?.y ?? -1) + (box?.height ?? 0), String(width)).toBeLessThanOrEqual(height);
    expect.soft(box?.y ?? -1, String(width)).toBeGreaterThanOrEqual(0);
    await logPicture(page, `sure ${String(width)}`);
  }
  await news.getByRole('button', { name: 'Keep the lessons' }).tap();
  await expect(news).toContainText('It snowed all night');
  await holdDown(page, skip, asked);
  await putAway(page, 'Hold to skip them all');
  const step = page.locator('.coach');
  await expect(step).toBeHidden();
  await seeCalls(page);
  await expect(page.getByRole('region', { name: 'Job board' })).toBeVisible();
  await expect(step).toBeHidden();
});
