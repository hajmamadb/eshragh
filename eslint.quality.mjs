export default [
  {
    files: ['public/**/*.js', 'eslint.quality.mjs'],
    rules: {
      'no-unreachable': 'error',
      'no-constant-condition': 'error',
      'no-duplicate-case': 'error',
      'no-fallthrough': 'error',
      'valid-typeof': 'error',
    },
  },
];
