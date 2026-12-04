// Smoke test for @waytogether/backend module definition.
import { describe, expect, it } from "vitest";
import { AppModule } from "./app.module";

describe("AppModule", () => {
  it("is defined", () => {
    expect(AppModule).toBeDefined();
  });
});
