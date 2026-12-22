const js = require('@eslint/js');
const globals = require('globals');

module.exports = [
  { ignores: ['node_modules/', 'playwright-report/', 'test-results/', 'web-run/'] },
  js.configs.recommended,
  {
    files: ['**/*.js'],
    languageOptions: { sourceType: 'commonjs', globals: globals.node },
    rules: {
      // Express finds error handlers by their four parameters.
      'no-unused-vars': ['error', { argsIgnorePattern: '^_' }],
    },
  },
  {
    files: ['app/public/js/**'],
    languageOptions: { sourceType: 'module', globals: globals.browser },
  },
  {
    // Playwright fixtures are switched on by naming them, even when the value is not used.
    files: ['tests/**'],
    languageOptions: { globals: { ...globals.node, ...globals.browser } },
    rules: { 'no-unused-vars': ['error', { args: 'none', ignoreRestSiblings: true }] },
  },
];
