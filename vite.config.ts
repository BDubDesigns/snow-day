import { execFileSync } from 'node:child_process';
import { defineConfig } from 'vitest/config';

/** A git answer, or undefined where there's no git (or no repo). */
function git(...args: string[]): string | undefined {
  try {
    return execFileSync('git', args, {
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'ignore'],
    }).trim();
  } catch {
    return undefined;
  }
}

/**
 * The build the playtest log names (`session.start`, and every log sent): its branch and commit.
 * Cloudflare Pages says them as it builds; elsewhere git does.
 */
const branch = process.env['CF_PAGES_BRANCH'] ?? git('rev-parse', '--abbrev-ref', 'HEAD') ?? '';
const commit = process.env['CF_PAGES_COMMIT_SHA'] ?? git('rev-parse', 'HEAD') ?? '';

export default defineConfig({
  // Relative, so the page works from any folder: an artifact link today, Cloudflare Pages later.
  base: './',
  define: {
    'import.meta.env.VITE_BRANCH': JSON.stringify(branch),
    'import.meta.env.VITE_COMMIT': JSON.stringify(commit),
  },
  build: {
    target: 'es2022',
    // three.js alone is about 550 kB minified: that's expected, not a regression.
    chunkSizeWarningLimit: 800,
  },
  test: {
    include: ['tests/**/*.test.ts'],
    // Some of these play whole walks through, which takes a while on a busy machine.
    testTimeout: 20_000,
  },
});
