// Root ESLint 9 flat configuration for Wayfinder workspaces.
export default [
  {
    ignores: ["**/node_modules/**", "**/dist/**", "**/.svelte-kit/**"],
  },
  {
    files: ["**/*.js", "**/*.mjs", "**/*.cjs"],
    rules: {},
  },
];
