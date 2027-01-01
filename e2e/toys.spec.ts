import { expect, type Page, test } from '@playwright/test';
import { everyLesson, everywhere, holdDown, nextFrame, openMain, skipDrive, turnTo } from './yard';

const picture = async (page: Page, name: string): Promise<void> => {
  await test.info().attach(name, { body: await page.screenshot(), contentType: 'image/png' });
};

test('a firecracker gets lit and thrown by thumb, and lit and put out again by keys', async ({
  page,
}) => {
  const errors: string[] = [];
  page.on('pageerror', (error) => errors.push(error.message));
  await page.addInitScript(() => {
    localStorage.setItem('snow-day-settings', JSON.stringify({ full: false }));
  });
  // This link starts out in the yard with one in hand.
  await page.goto('/?firecrackers');
  const body = page.locator('body');
  await expect(body).toHaveAttribute('data-view', 'ready');
  await expect(body).toHaveAttribute('data-main', 'Light it');
  // Down on the big button till it's lit, and up to throw it. There's no lighting another till that one's gone off.
  await holdDown(page, page.locator('#hud .main'), async () => {
    await expect(body).toHaveAttribute('data-main', 'Let go');
    await picture(page, 'lit');
  });
  await expect(body).toHaveAttribute('data-main', 'Wait for it');
  await expect(body).toHaveAttribute('data-main', 'Light it');
  await picture(page, 'bang');
  await page.keyboard.down('KeyV');
  await expect(body).toHaveAttribute('data-main', 'Let go');
  await page.keyboard.press('KeyF', { delay: 400 });
  // Put out, so it's never thrown, and there's nothing to wait for.
  await expect(body).toHaveAttribute('data-main', 'Light it');
  await page.keyboard.up('KeyV');
  await expect(body).toHaveAttribute('data-main', 'Light it');
  expect(errors).toEqual([]);
});

test('in Career each throw is one less in their pocket, and the last one leaves none', async ({
  page,
}) => {
  await page.addInitScript(
    (text) => {
      localStorage.setItem('snow-day-career', text);
    },
    JSON.stringify({
      ...{
        version: 1,
        day: 2,
        money: 0,
        tools: ['red'],
        load: ['red'],
        worked: [],
        taught: everyLesson,
      },
      ...{ storm: 'fresh', night: 2, done: ['alder'], everybody: 2, calls: ['hawthorn'] },
      ...{ been: everywhere, stash: { firecracker: 1 } },
    }),
  );
  await openMain(page);
  await page.getByRole('button', { name: 'Career' }).tap();
  await page.getByRole('region', { name: 'Job board' }).locator('.call').first().tap();
  await skipDrive(page);
  const body = page.locator('body');
  await expect(body).toHaveAttribute('data-main', 'Shovel');
  await page.keyboard.press('KeyB');
  await expect(body).toHaveAttribute('data-main', 'Light it');
  const left = page.locator('.cost');
  await expect(left).toHaveClass(/on/);
  await expect(left).toContainText('1left');
  await page.keyboard.down('KeyV');
  await expect(body).toHaveAttribute('data-main', 'Let go');
  await page.keyboard.up('KeyV');
  await expect(left).toContainText('0left');
  await expect(body).toHaveAttribute('data-main', 'None left');
  await picture(page, 'none-left');
});

test('a switch in Settings puts them in Arcade, where a controller finds them on the wheel', async ({
  page,
}) => {
  const errors: string[] = [];
  page.on('pageerror', (error) => errors.push(error.message));
  await page.addInitScript(() => {
    const buttons = Array.from({ length: 17 }, () => ({ pressed: false, value: 0 }));
    const pad = { id: 'Pro Controller', mapping: '', index: 0, connected: true, buttons };
    Object.assign(window, { pad: { ...pad, axes: [0, 0, 0, 0] } });
    navigator.getGamepads = () => [(window as unknown as { pad: Gamepad }).pad];
  });
  const press = (button: number, on: boolean): Promise<void> =>
    page.evaluate(
      ([b, down]) => {
        const { pad } = window as unknown as { pad: { buttons: object[] } };
        pad.buttons[b] = { pressed: down, value: Number(down) };
      },
      [button, on] as const,
    );
  const stickDown = (by: number): Promise<void> =>
    page.evaluate((y) => {
      (window as unknown as { pad: { axes: number[] } }).pad.axes[1] = y;
    }, by);
  await openMain(page);
  await page.getByRole('button', { name: 'Settings' }).tap();
  const game = await turnTo(page, 'Game');
  const unlock = game.getByRole('checkbox', { name: 'Unlock everything' });
  await expect(unlock).not.toBeChecked();
  await unlock.tap();
  await expect(unlock).toBeChecked();
  await page.keyboard.press('Escape');
  await page.getByRole('button', { name: 'Arcade' }).tap();
  const storms = page.getByRole('region', { name: 'Pick your storm' });
  await storms.locator('.card').first().tap();
  await expect(storms).toBeHidden();
  const body = page.locator('body');
  await expect(body).toHaveAttribute('data-main', 'Shovel');
  // The first press only says there's a controller. Then X held is the wheel, and straight down on a stick is where they are.
  await press(10, true);
  await nextFrame(page);
  await press(10, false);
  await nextFrame(page);
  await press(3, true);
  await expect(body).toHaveAttribute('data-wheel', 'open');
  await stickDown(1);
  await expect(body).toHaveAttribute('data-wheel', 'firecracker');
  await expect(page.locator('#hud .wheel b')).toHaveText('Firecrackers');
  await picture(page, 'the wheel');
  await press(3, false);
  await stickDown(0);
  await expect(body).toHaveAttribute('data-main', 'Light it');
  // ZR lights it and throws it.
  await press(7, true);
  await expect(body).toHaveAttribute('data-main', 'Let go');
  await expect(page.locator('#hud .tips')).toContainText('ZR');
  await picture(page, 'lit, with a controller');
  await press(7, false);
  await expect(body).toHaveAttribute('data-main', 'Wait for it');
  await expect(body).toHaveAttribute('data-main', 'Light it');
  expect(errors).toEqual([]);
});
