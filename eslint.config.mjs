// Analyse statique (npm run lint) : erreurs probables, variables inutilisées, comparaisons laxistes.
import js from '@eslint/js'
import globals from 'globals'

export default [
  { ignores: ['node_modules/**', 'data/**', 'auth/**', 'fonts/**'] },
  js.configs.recommended,
  {
    languageOptions: { ecmaVersion: 2024, sourceType: 'module', globals: { ...globals.node } },
    rules: {
      'no-unused-vars': ['warn', { args: 'none', caughtErrors: 'none' }],
      'no-empty': ['warn', { allowEmptyCatch: true }],
      eqeqeq: ['warn', 'always', { null: 'ignore' }],
      'no-var': 'warn',
      'prefer-const': 'warn',
      'no-eval': 'error',
      'no-new-func': 'error',
      'no-throw-literal': 'warn',
    },
  },
  { files: ['test/**'], rules: { 'no-unused-vars': 'off' } }, // les tests importent largement des outils communs
  { files: ['ecosystem.config.cjs'], languageOptions: { sourceType: 'commonjs' } },
]
