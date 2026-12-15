import js from "@eslint/js";
import reactHooks from "eslint-plugin-react-hooks";
import globals from "globals";
import tseslint from "typescript-eslint";

export default tseslint.config(
  {
    ignores: [
      "**/node_modules",
      "**/test-results",
      "**/playwright-report",
      "**/.playwright",
      "dashboard/src/api/schema.ts",
      "website/dist",
      "website/.astro",
    ],
  },
  js.configs.recommended,
  tseslint.configs.strictTypeChecked,
  tseslint.configs.stylisticTypeChecked,
  reactHooks.configs.flat.recommended,
  {
    languageOptions: {
      globals: globals.browser,
      parserOptions: { projectService: true, tsconfigRootDir: import.meta.dirname },
    },
    rules: {
      // Credentials stay in the HttpOnly session cookie and user data stays
      // on the server. Only UI preferences (theme, sidebar) live in the
      // browser, and only through dashboard/src/lib/preferences.ts.
      "no-restricted-globals": [
        "error",
        { name: "localStorage", message: "Only lib/preferences.ts may use browser storage." },
        { name: "sessionStorage", message: "Nothing is stored in the browser session." },
      ],
      "no-restricted-properties": [
        "error",
        {
          object: "window",
          property: "localStorage",
          message: "Only lib/preferences.ts may use browser storage.",
        },
        {
          object: "window",
          property: "sessionStorage",
          message: "Nothing is stored in the browser session.",
        },
        {
          object: "document",
          property: "cookie",
          message: "Only lib/preferences.ts may touch cookies (the theme); the session cookie is HttpOnly.",
        },
      ],
      "no-restricted-syntax": [
        "error",
        {
          selector: "JSXAttribute[name.name='dangerouslySetInnerHTML']",
          message: "Render text; the CSP's Trusted Types forbid HTML strings.",
        },
        {
          selector: "JSXAttribute[name.name='style']",
          message: "Use Tailwind classes; the CSP forbids inline styles.",
        },
      ],
      "@typescript-eslint/restrict-template-expressions": ["error", { allowNumber: true }],
    },
  },
  {
    files: ["**/e2e/**", "**/scripts/**", "**/*.config.ts", "eslint.config.js"],
    languageOptions: { globals: globals.node },
  },
  // Plain JavaScript files belong to no TypeScript project.
  { files: ["**/*.js", "**/*.mjs"], ...tseslint.configs.disableTypeChecked },
);
