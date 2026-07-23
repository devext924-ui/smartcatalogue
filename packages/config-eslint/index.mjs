// Shared ESLint flat config for all TypeScript packages in the monorepo.
// Consumed by each app/package via `eslint.config.mjs`.
//
// The `moduleBoundaries` export is a placeholder for the import-boundary rules
// that keep the modular monolith modular (see FOLDER_STRUCTURE.md §3.2); the
// concrete `no-restricted-imports` zones are added alongside the first feature
// modules in M0.2+.

import js from '@eslint/js';
import tseslint from 'typescript-eslint';
import globals from 'globals';

/** @type {import('typescript-eslint').ConfigArray} */
export const baseConfig = tseslint.config(
  {
    ignores: ['dist/**', 'coverage/**', 'node_modules/**', '**/*.mjs'],
  },
  js.configs.recommended,
  ...tseslint.configs.recommendedTypeChecked,
  {
    languageOptions: {
      globals: { ...globals.node },
      parserOptions: {
        projectService: true,
      },
    },
    rules: {
      '@typescript-eslint/no-unused-vars': [
        'error',
        { argsIgnorePattern: '^_', varsIgnorePattern: '^_' },
      ],
      '@typescript-eslint/no-floating-promises': 'error',
      '@typescript-eslint/consistent-type-imports': 'warn',
    },
  },
  {
    files: ['**/*.spec.ts', '**/*.e2e-spec.ts'],
    rules: {
      '@typescript-eslint/unbound-method': 'off',
    },
  },
);

export default baseConfig;
