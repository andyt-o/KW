// Unit tests for scrypt password hashing and verification in auth/password.ts.
import { describe, expect, it } from "vitest";
import { hashPassword, verifyPassword } from "./password";

describe("password hashing", () => {
  it("stores a scrypt$salt$key formatted hash", async () => {
    const stored = await hashPassword("correct-horse-battery");
    const parts = stored.split("$");
    expect(parts).toHaveLength(3);
    expect(parts[0]).toBe("scrypt");
    expect(stored).not.toContain("correct-horse-battery");
  });

  it("verifies the right password and rejects a wrong one", async () => {
    const stored = await hashPassword("correct-horse-battery");
    await expect(verifyPassword("correct-horse-battery", stored)).resolves.toBe(true);
    await expect(verifyPassword("wrong-password-value", stored)).resolves.toBe(false);
  });

  it("uses a fresh salt so equal passwords hash differently", async () => {
    const first = await hashPassword("same-password-value");
    const second = await hashPassword("same-password-value");
    expect(first).not.toBe(second);
  });
});
