export default [
  {
    ignores: ["node_modules/**", "apps/web/.next/**", "apps/web/.open-next/**", "apps/web/.wrangler/**", "**/dist/**"],
  },
  {
    files: ["**/*.{js,mjs,cjs}"],
    languageOptions: {
      ecmaVersion: "latest",
      sourceType: "module",
      globals: {
        console: "readonly",
        process: "readonly",
      },
    },
    rules: {
      "no-constant-condition": "error",
      "no-debugger": "error",
      "no-duplicate-imports": "error",
      "no-unreachable": "error",
      "no-unused-vars": ["warn", { args: "none" }],
    },
  },
];
