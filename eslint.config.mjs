// Root ESLint 9 flat configuration for WayTogether workspaces.
export default [
  {
    ignores: ["**/node_modules/**", "**/dist/**", "**/.svelte-kit/**"],
  },
  {
    files: ["**/*.js", "**/*.mjs", "**/*.cjs"],
    rules: {},
  },
];
