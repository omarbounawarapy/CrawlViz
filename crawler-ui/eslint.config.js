import js from "@eslint/js";
import globals from "globals";
import reactHooks from "eslint-plugin-react-hooks";
import reactRefresh from "eslint-plugin-react-refresh";
import jsxA11y from "eslint-plugin-jsx-a11y";
import tseslint from "typescript-eslint";
import { defineConfig, globalIgnores } from "eslint/config";
import { featureBoundaryConfigs } from "./src/lint/featureBoundaries.js";

export default defineConfig([
  globalIgnores(["dist"]),
  {
    files: ["**/*.{js,jsx}"],
    extends: [
      js.configs.recommended,
      reactHooks.configs.flat.recommended,
      reactRefresh.configs.vite,
      jsxA11y.flatConfigs.recommended,
    ],
    languageOptions: {
      ecmaVersion: 2020,
      globals: globals.browser,
      parserOptions: {
        ecmaVersion: "latest",
        ecmaFeatures: { jsx: true },
        sourceType: "module",
      },
    },
    rules: {
      "no-unused-vars": ["error", { varsIgnorePattern: "^[A-Z_]" }],
    },
  },
  {
    // New code is TypeScript (TS-1): strict rules with type information, no `any`.
    files: ["**/*.{ts,tsx}"],
    extends: [
      tseslint.configs.strictTypeChecked,
      reactHooks.configs.flat.recommended,
      reactRefresh.configs.vite,
      jsxA11y.flatConfigs.recommended,
    ],
    languageOptions: {
      globals: globals.browser,
      parserOptions: { projectService: true, tsconfigRootDir: import.meta.dirname },
    },
  },
  ...featureBoundaryConfigs,
  {
    // A component holds at most 250 lines (ARCH-3). A warning until the large ones are split.
    files: ["src/**/*.{jsx,tsx}"],
    ignores: ["src/**/*.test.{jsx,tsx}"],
    rules: {
      "max-lines": ["warn", { max: 250, skipBlankLines: true, skipComments: true }],
    },
  },
  {
    // Numbers, times and scores are formatted only in shared/lib/format.ts (I18N-1). A warning
    // until every caller has moved, then an error.
    files: ["src/**/*.{js,jsx,ts,tsx}"],
    ignores: ["src/shared/lib/format.ts", "src/**/*.test.{js,jsx,ts,tsx}"],
    rules: {
      "no-restricted-syntax": [
        "warn",
        {
          selector: "CallExpression[callee.property.name=/^(toFixed|toLocaleString)$/]",
          message: "Format numbers and dates through shared/lib/format.ts.",
        },
        {
          selector: "NewExpression[callee.object.name='Intl']",
          message: "Only shared/lib/format.ts creates Intl formatters.",
        },
      ],
    },
  },
]);
