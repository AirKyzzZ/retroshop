import js from '@eslint/js';
import globals from 'globals';

export default [
  // support/ : application separee du support de l'oral (Vite + React), hors du site
  { ignores: ['node_modules/', 'coverage/', '.vitest/', 'support/'] },
  js.configs.recommended,
  {
    // serveur et modules : CommonJS, Node
    files: ['server.js', 'lib/**/*.js', 'scripts/**/*.js'],
    languageOptions: { ecmaVersion: 2022, sourceType: 'commonjs', globals: globals.node },
    rules: { 'no-unused-vars': ['error', { caughtErrors: 'none' }] },
  },
  {
    // server.js d'origine : chaque branche du grand if/else redeclare ses `var`
    // (h, p, i...). A retirer quand server.js sera decoupe en modules (#46).
    files: ['server.js'],
    rules: { 'no-redeclare': 'off' },
  },
  {
    // scripts du navigateur (fonctions appelees depuis le HTML)
    files: ['public/**/*.js'],
    languageOptions: { ecmaVersion: 5, sourceType: 'script', globals: globals.browser },
    rules: { 'no-unused-vars': ['error', { varsIgnorePattern: '^(MM_|defile$|dateDuJour$|favoris$|verif$)' }] },
  },
  {
    files: ['test/**/*.js', '*.mjs'],
    languageOptions: { ecmaVersion: 2024, sourceType: 'module', globals: globals.node },
    rules: { 'no-unused-vars': ['error', { ignoreRestSiblings: true }] },
  },
];
