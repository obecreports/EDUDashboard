'use client';

type Listener = (count: number) => void;

let activeCount = 0;
const listeners = new Set<Listener>();

function notify() {
  for (const fn of listeners) {
    fn(activeCount);
  }
}

export function getGlobalLoadingCount(): number {
  return activeCount;
}

export function beginGlobalLoading(): () => void {
  activeCount += 1;
  notify();
  let ended = false;
  return () => {
    if (ended) return;
    ended = true;
    activeCount = Math.max(0, activeCount - 1);
    notify();
  };
}

export async function withGlobalLoading<T>(fn: () => Promise<T>): Promise<T> {
  const done = beginGlobalLoading();
  try {
    return await fn();
  } finally {
    done();
  }
}

export function subscribeGlobalLoading(listener: Listener): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}
