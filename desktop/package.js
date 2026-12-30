// Makes the finished apps, ready to unzip and play or to hand to Steam: `node package.js demo full --win32 --linux`.
// One folder for each edition and system goes into out/. No Windows machine is needed for the Windows one.

import { execFileSync } from 'node:child_process';
import { readdirSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { flipFuses, FuseV1Options, FuseVersion } from '@electron/fuses';
import { packager } from '@electron/packager';
import { NAMES } from './settings.js';

const HERE = fileURLToPath(new URL('.', import.meta.url));
/** Everything the app is. Whatever isn't named here stays behind. */
const PARTS = [
  'main.js',
  'preload.cjs',
  'saves.js',
  'settings.js',
  'steam.js',
  'package.json',
  'edition.json',
  'page',
];

const asked = process.argv.slice(2);
const systems = asked.filter((a) => a.startsWith('--')).map((a) => a.slice(2));
const editions = asked.filter((a) => a in NAMES);

/** Shuts the ways into Electron that only a developer needs, and has it run nothing but the packed app. */
const shut = (binary) =>
  flipFuses(binary, {
    version: FuseVersion.V1,
    [FuseV1Options.RunAsNode]: false,
    [FuseV1Options.EnableNodeOptionsEnvironmentVariable]: false,
    [FuseV1Options.EnableNodeCliInspectArguments]: false,
    [FuseV1Options.OnlyLoadAppFromAsar]: true,
  });

for (const edition of editions.length ? editions : Object.keys(NAMES)) {
  execFileSync(
    process.execPath,
    [join(HERE, '../node_modules/vite/bin/vite.js'), 'build', '--config', 'vite.config.js'],
    {
      cwd: HERE,
      env: { ...process.env, EDITION: edition },
      stdio: ['ignore', 'ignore', 'inherit'],
    },
  );
  writeFileSync(join(HERE, 'edition.json'), JSON.stringify({ edition }));
  // Windows doesn't care for an exclamation mark or an apostrophe in a file's name as much as a player might.
  const file = NAMES[edition].replace(/[^A-Za-z ]/g, '');
  for (const platform of systems.length ? systems : ['win32']) {
    const [made] = await packager({
      dir: HERE,
      out: join(HERE, 'out'),
      overwrite: true,
      platform,
      arch: 'x64',
      name: file,
      executableName: file,
      asar: true,
      prune: false,
      ignore: (path) =>
        path !== '' && !PARTS.some((p) => path === `/${p}` || path.startsWith(`/${p}/`)),
      icon: join(HERE, 'icon.ico'),
      appCopyright: 'Copyright (C) 2026 QC Failed',
      win32metadata: {
        CompanyName: 'QC Failed',
        ProductName: NAMES[edition],
        FileDescription: NAMES[edition],
      },
    });
    // Players see one language's worth of browser words at most, and those are about 40 MB of the download.
    const words = join(made, 'locales');
    for (const locale of readdirSync(words))
      if (locale !== 'en-US.pak') rmSync(join(words, locale));
    await shut(join(made, platform === 'win32' ? `${file}.exe` : file));
    console.log(made);
  }
}
rmSync(join(HERE, 'edition.json'), { force: true });
