# apps/web

React and TypeScript client built with Vite. Owner agent: `typescript-web` (`.kiro/agents/typescript-web.md`).

## Layout

- `src/routes/`: pages
- `src/components/`: reusable UI, one folder per component
- `src/api/`: typed API calls, using types generated from `packages/contracts/`

Create `package.json` and `tsconfig.json` (strict mode) before running these commands.

## Commands

- Dev server: `npm run dev`
- Lint: `npm run lint`
- Type check: `npm run typecheck`
- Build: `npm run build`
- Test: `npm run test` (only when a task asks for tests)
