// Runs a task on an interval while the page is visible, and stops while it is hidden. Used by the map chat page.
export interface PollTarget {
  hidden: boolean;
  addEventListener(type: 'visibilitychange', listener: () => void): void;
  removeEventListener(type: 'visibilitychange', listener: () => void): void;
}

export interface PollOptions {
  intervalMs: number;
  task: () => Promise<void>;
  onError: (error: unknown) => void;
  target?: PollTarget;
}

export function startVisiblePolling(options: PollOptions): () => void {
  const target = options.target ?? document;
  let timer: ReturnType<typeof setInterval> | null = null;
  let inFlight = false;

  function tick(): void {
    if (inFlight) {
      return;
    }
    inFlight = true;
    options
      .task()
      .catch(options.onError)
      .finally(() => {
        inFlight = false;
      });
  }

  function start(): void {
    if (timer === null) {
      timer = setInterval(tick, options.intervalMs);
    }
  }

  function stop(): void {
    if (timer !== null) {
      clearInterval(timer);
      timer = null;
    }
  }

  function onVisibilityChange(): void {
    if (target.hidden) {
      stop();
    } else {
      tick();
      start();
    }
  }

  target.addEventListener('visibilitychange', onVisibilityChange);
  if (!target.hidden) {
    start();
  }

  return () => {
    stop();
    target.removeEventListener('visibilitychange', onVisibilityChange);
  };
}
