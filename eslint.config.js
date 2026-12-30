import js from '@eslint/js';
import prettier from 'eslint-config-prettier';
import globals from 'globals';
import tseslint from 'typescript-eslint';

const renderingLibraries = {
  patterns: [
    {
      group: ['phaser', 'phaser/*', 'three', 'three/*'],
      message: 'Rules, core and data code must stay renderer-free.',
    },
  ],
};

export default tseslint.config(
  {
    ignores: [
      'dist',
      'playwright-report',
      'test-results',
      'tools',
      '.claude',
      '**/*.tmp.mjs',
      'e2e-timings',
      'e2e-times',
      'desktop/page',
      'desktop/out',
    ],
  },
  js.configs.recommended,
  ...tseslint.configs.strictTypeChecked,
  {
    rules: {
      '@typescript-eslint/restrict-template-expressions': ['error', { allowNumber: true }],
    },
  },
  {
    languageOptions: {
      globals: { ...globals.browser },
      parserOptions: { projectService: true, tsconfigRootDir: import.meta.dirname },
    },
  },
  {
    files: ['*.config.{js,ts}'],
    languageOptions: { globals: { ...globals.node } },
  },
  {
    files: ['eslint.config.js', 'public/*.js', 'src/view/snowRing.js'],
    ...tseslint.configs.disableTypeChecked,
  },
  {
    files: ['desktop/**'],
    ...tseslint.configs.disableTypeChecked,
  },
  {
    files: ['desktop/**'],
    languageOptions: { globals: { ...globals.node } },
    rules: { '@typescript-eslint/no-require-imports': 'off' },
  },
  {
    files: ['public/*.js'],
    languageOptions: { globals: { ...globals.serviceworker } },
  },
  {
    // A drawing kept as it came, so its next version can replace it.
    files: ['src/view/snowRing.js'],
    rules: { '@typescript-eslint/no-unused-expressions': 'off' },
  },
  {
    // Add each new rules folder here (e.g. src/<mini game>/logic/**).
    files: ['src/core/**', 'src/data/**', 'src/tuning/**', 'src/coop/**', 'src/report/**'],
    rules: { 'no-restricted-imports': ['error', renderingLibraries] },
  },
  prettier,
);
