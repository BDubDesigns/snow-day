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
    files: ['eslint.config.js', 'public/*.js'],
    ...tseslint.configs.disableTypeChecked,
  },
  {
    files: ['public/*.js'],
    languageOptions: { globals: { ...globals.serviceworker } },
  },
  {
    // Add each new rules folder here (e.g. src/<mini game>/logic/**).
    files: ['src/core/**', 'src/data/**'],
    rules: { 'no-restricted-imports': ['error', renderingLibraries] },
  },
  prettier,
);
