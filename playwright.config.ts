import { defineConfig, devices } from '@playwright/test';

// PW_PORT gives a run its own port, so runs from different worktrees never share a server.
const port = Number(process.env.PW_PORT ?? 4173);
const origin = `http://localhost:${String(port)}`;

export default defineConfig({
  testDir: 'e2e',
  forbidOnly: !!process.env.CI,
  // Every test stands alone, with its own page and storage.
  fullyParallel: true,
  // No second try: a test that only passes the second time is a bug to find, not a pass.
  retries: 0,
  // One browser per CI machine: two software-3D browsers on one runner slow each other's frames.
  ...(process.env.CI && { workers: 1 }),
  // CI draws the yard in software, a few frames a second, and a slow frame plays at most
  // timing.maxStepS of game time. So a one-second scoop can take many real seconds.
  timeout: 420_000,
  expect: { timeout: 45_000 },
  reporter: process.env.CI ? [['github'], ['list'], ['html', { open: 'never' }]] : [['list']],
  use: {
    baseURL: origin,
    // Each test loads the build it was given. tests/offline.test.ts covers the kept copy.
    serviceWorkers: 'block',
    // The level's pinned to what a phone starts with. Left to pick, a slow machine would time itself down to Low in
    // the middle of a test (e2e/graphics.spec.ts has that to itself).
    storageState: {
      cookies: [],
      origins: [
        {
          origin,
          localStorage: [{ name: 'snow-day-graphics', value: JSON.stringify({ pick: 'medium' }) }],
        },
      ],
    },
    trace: 'retain-on-failure',
    screenshot: 'only-on-failure',
    // Local runs draw 3D on the machine's GPU (ANGLE on Vulkan, as a phone does), and a machine
    // with no GPU falls back to software anyway. PW_SOFTWARE=1 does what CI does.
    ...(!process.env.CI &&
      !process.env.PW_SOFTWARE && {
        launchOptions: {
          args: [
            '--use-angle=vulkan',
            '--enable-features=Vulkan',
            '--ignore-gpu-blocklist',
            '--enable-gpu',
          ],
        },
      }),
  },
  // A phone on its side, the way the game is played. The page is laid out at full size, but drawn at
  // half the pixels each way: in software, at 1x, a frame took seconds and a single scoop 45 s.
  projects: [{ name: 'phone', use: { ...devices['Pixel 7 landscape'], deviceScaleFactor: 0.5 } }],
  webServer: {
    command: `npm run build && npm run preview -- --port ${String(port)} --strictPort`,
    port,
    reuseExistingServer: !process.env.CI,
  },
});
