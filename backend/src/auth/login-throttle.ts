import { Injectable } from '@nestjs/common';

const MAX_FAILURES = 5;
const WINDOW_MS = 15 * 60_000;

@Injectable()
export class LoginThrottle {
  private readonly failures = new Map<string, number[]>();

  /** Recent failure timestamps for a key, pruned to the sliding window. */
  private recent(key: string): number[] {
    const cutoff = Date.now() - WINDOW_MS;
    const kept = (this.failures.get(key) ?? []).filter((t) => t > cutoff);
    if (kept.length) this.failures.set(key, kept);
    else this.failures.delete(key);
    return kept;
  }

  /** True when the key has hit MAX_FAILURES within the window. */
  isBlocked(key: string): boolean {
    return this.recent(key).length >= MAX_FAILURES;
  }

  /** Records one failed attempt for the key. */
  fail(key: string): void {
    this.failures.set(key, [...this.recent(key), Date.now()]);
  }

  /** Clears the key after a successful login. */
  reset(key: string): void {
    this.failures.delete(key);
  }
}
