// Random identifiers for new rows. UUID v4 values match the contract's uuid format.
import { randomUUID } from "node:crypto";

export function newId(): string {
  return randomUUID();
}
