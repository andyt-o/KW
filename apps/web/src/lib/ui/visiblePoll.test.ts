// Tests for the visibility-aware poller: interval ticks, pause while hidden, catch-up on return, and cleanup.
import { afterEach, describe, expect, it, vi } from 'vitest';
import { startVisiblePolling, type PollTarget } from './visiblePoll';

function fakeTarget(): PollTarget & { fire(): void } {
  const listeners = new Set<() => void>();
  const target = {
    hidden: false,
    addEventListener: (_type: 'visibilitychange', listener: () => void) => listeners.add(listener),
    removeEventListener: (_type: 'visibilitychange', listener: () => void) => listeners.delete(listener),
    fire: () => listeners.forEach((listener) => listener()),
  };
  return target;
}

afterEach(() => {
  vi.useRealTimers();
});

describe('startVisiblePolling', () => {
  it('runs the task on each interval while visible', async () => {
    vi.useFakeTimers();
    const task = vi.fn(() => Promise.resolve());
    const stop = startVisiblePolling({ intervalMs: 4000, task, onError: () => undefined, target: fakeTarget() });
    await vi.advanceTimersByTimeAsync(12000);
    expect(task).toHaveBeenCalledTimes(3);
    stop();
  });

  it('pauses while hidden, catches up on return, and stops on cleanup', async () => {
    vi.useFakeTimers();
    const target = fakeTarget();
    const task = vi.fn(() => Promise.resolve());
    const stop = startVisiblePolling({ intervalMs: 4000, task, onError: () => undefined, target });
    target.hidden = true;
    target.fire();
    await vi.advanceTimersByTimeAsync(20000);
    expect(task).toHaveBeenCalledTimes(0);
    target.hidden = false;
    target.fire();
    expect(task).toHaveBeenCalledTimes(1);
    stop();
    await vi.advanceTimersByTimeAsync(20000);
    expect(task).toHaveBeenCalledTimes(1);
  });

  it('passes task failures to onError and keeps polling', async () => {
    vi.useFakeTimers();
    const failure = new Error('offline');
    const onError = vi.fn();
    const task = vi.fn(() => Promise.reject(failure));
    const stop = startVisiblePolling({ intervalMs: 1000, task, onError, target: fakeTarget() });
    await vi.advanceTimersByTimeAsync(2500);
    expect(onError).toHaveBeenCalledWith(failure);
    expect(task.mock.calls.length).toBeGreaterThanOrEqual(2);
    stop();
  });
});
