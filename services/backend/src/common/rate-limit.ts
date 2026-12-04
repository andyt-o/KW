// In-memory fixed-window limiter for guest password attempts, auth routes, and geocoding.
import { Injectable } from "@nestjs/common";

interface Window {
  start: number;
  count: number;
}

@Injectable()
export class RateLimiter {
  private readonly windows = new Map<string, Window>();

  check(key: string, limit: number, windowMs: number, now: number = Date.now()): number | null {
    const current = this.windows.get(key);
    if (!current || now - current.start >= windowMs) {
      this.windows.set(key, { start: now, count: 1 });
      return null;
    }
    if (current.count >= limit) {
      return Math.max(1, Math.ceil((current.start + windowMs - now) / 1000));
    }
    current.count += 1;
    return null;
  }

  reset(key: string): void {
    this.windows.delete(key);
  }
}
