import js from '@eslint/js';
import { fixupPluginRules } from '@eslint/compat';
import tseslint from 'typescript-eslint';
import reactPlugin from 'eslint-plugin-react';
import reactHooksPlugin from 'eslint-plugin-react-hooks';
import reactNativePlugin from 'eslint-plugin-react-native';

const EXACT_HEX_RE = /^#([0-9a-fA-F]{3}|[0-9a-fA-F]{4}|[0-9a-fA-F]{6}|[0-9a-fA-F]{8})$/;
const EMBEDDED_COLOR_RE =
  /(#[0-9a-fA-F]{6}(?:[0-9a-fA-F]{2})?\b|rgba?\(\s*\d{1,3}\s*,\s*\d{1,3}\s*,\s*\d{1,3})/i;

function containsColorLiteral(text) {
  return EXACT_HEX_RE.test(text.trim()) || EMBEDDED_COLOR_RE.test(text);
}

const quickcutPlugin = {
  rules: {
    'no-color-literals': {
      meta: {
        type: 'suggestion',
        docs: {
          description:
            'Disallow hard-coded hex and rgb/rgba color literals outside packages/shared/src/theme'
        },
        schema: []
      },
      create(context) {
        const checkValue = (node, value) => {
          if (typeof value === 'string' && containsColorLiteral(value)) {
            context.report({
              node,
              message:
                'Avoid color literal "{{val}}"; use semantic theme tokens from @quickcut/ui or @quickcut/shared instead.',
              data: { val: value.slice(0, 40) }
            });
          }
        };

        return {
          Literal(node) {
            checkValue(node, node.value);
          },
          TemplateElement(node) {
            checkValue(node, node.value?.raw ?? '');
          }
        };
      }
    }
  }
};

const fixedReact = fixupPluginRules(reactPlugin);
const fixedReactNative = fixupPluginRules(reactNativePlugin);

export default tseslint.config(
  {
    ignores: [
      '.system_generated/**',
      '**/node_modules/**',
      '**/dist/**',
      '**/build/**',
      '**/.expo/**',
      '**/web-build/**',
      'supabase/**',
      'scripts/**'
    ]
  },
  js.configs.recommended,
  ...tseslint.configs.recommended,
  {
    files: ['**/*.{ts,tsx,js,jsx}'],
    plugins: {
      react: fixedReact,
      'react-hooks': reactHooksPlugin,
      'react-native': fixedReactNative,
      quickcut: quickcutPlugin
    },
    languageOptions: {
      ecmaVersion: 2022,
      sourceType: 'module',
      parserOptions: {
        ecmaFeatures: {
          jsx: true
        }
      },
      globals: {
        __DEV__: 'readonly',
        __dirname: 'readonly',
        __filename: 'readonly',
        console: 'readonly',
        module: 'readonly',
        require: 'readonly',
        process: 'readonly',
        setTimeout: 'readonly',
        clearTimeout: 'readonly',
        setInterval: 'readonly',
        clearInterval: 'readonly',
        fetch: 'readonly',
        window: 'readonly',
        document: 'readonly',
        alert: 'readonly'
      }
    },
    settings: {
      react: {
        version: 'detect'
      }
    },
    rules: {
      ...reactPlugin.configs.recommended.rules,
      'react-hooks/rules-of-hooks': 'error',
      'react/react-in-jsx-scope': 'off',
      'react/prop-types': 'off',
      'react/no-unescaped-entities': 'off',
      '@typescript-eslint/no-explicit-any': 'warn',
      '@typescript-eslint/no-unused-vars': [
        'warn',
        { argsIgnorePattern: '^_', varsIgnorePattern: '^_' }
      ],
      '@typescript-eslint/no-require-imports': 'off',
      'react-hooks/exhaustive-deps': 'warn',
      'react-native/no-unused-styles': 'warn',
      'react-native/no-inline-styles': 'off',
      'react-native/no-color-literals': 'off'
    }
  },
  {
    files: ['apps/**/*.{ts,tsx,js,jsx}', 'packages/ui/src/components/**/*.{ts,tsx}'],
    rules: {
      'quickcut/no-color-literals': 'warn'
    }
  },
  {
    files: ['packages/shared/src/theme/**'],
    rules: {
      'quickcut/no-color-literals': 'off'
    }
  }
);
