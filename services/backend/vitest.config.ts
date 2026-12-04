// Vitest configuration for @waytogether/backend; transpiles TypeScript with decorator metadata so Nest DI works in tests.
import ts from "typescript";
import type { Plugin } from "vitest/config";
import { defineConfig } from "vitest/config";

function decoratorMetadata(): Plugin {
  return {
    name: "waytogether-decorator-metadata",
    enforce: "pre",
    transform(code, id) {
      if (!id.endsWith(".ts") || id.includes("node_modules")) {
        return null;
      }
      const result = ts.transpileModule(code, {
        fileName: id,
        compilerOptions: {
          target: ts.ScriptTarget.ES2022,
          module: ts.ModuleKind.ESNext,
          experimentalDecorators: true,
          emitDecoratorMetadata: true,
          esModuleInterop: true,
        },
      });
      return { code: result.outputText, map: null };
    },
  };
}

export default defineConfig({
  plugins: [decoratorMetadata()],
  esbuild: false,
  test: {
    include: ["src/**/*.spec.ts"],
  },
});
