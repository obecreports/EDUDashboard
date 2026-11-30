'use client';

import { Suspense, useEffect, useState } from 'react';
import {
  getGlobalLoadingCount,
  subscribeGlobalLoading,
} from '@/lib/ui/global-loading';

function readHeader(
  headers: HeadersInit | undefined,
  name: string
): string | null {
  if (!headers) return null;
  const target = name.toLowerCase();
  if (typeof Headers !== 'undefined' && headers instanceof Headers) {
    return headers.get(name);
  }
  if (Array.isArray(headers)) {
    for (const [k, v] of headers) {
      if (k.toLowerCase() === target) return v;
    }
    return null;
  }
  for (const [k, v] of Object.entries(headers)) {
    if (k.toLowerCase() === target && typeof v === 'string') return v;
  }
  return null;
}

function getRequestHeader(
  input: RequestInfo | URL,
  init: RequestInit | undefined,
  name: string
): string | null {
  const fromInit = readHeader(init?.headers, name);
  if (fromInit != null) return fromInit;
  if (typeof Request !== 'undefined' && input instanceof Request) {
    return input.headers.get(name);
  }
  return null;
}

function getRequestUrl(input: RequestInfo | URL): string {
  if (typeof input === 'string') return input;
  if (typeof URL !== 'undefined' && input instanceof URL) return input.href;
  if (typeof Request !== 'undefined' && input instanceof Request) return input.url;
  return '';
}

/** True when the request targets the page the user is already on. */
function isSamePathRequest(url: string): boolean {
  try {
    const target = new URL(url, window.location.href);
    return (
      target.origin === window.location.origin &&
      target.pathname === window.location.pathname
    );
  } catch {
    return false;
  }
}

/**
 * Loading model:
 * - Page change  -> route skeletons (loading.tsx); no spinner here.
 * - Same page    -> spinner for Server Actions, mutating fetches, and RSC
 *                   refreshes of the current path (router.refresh()).
 */
function shouldTrackFetch(
  input: RequestInfo | URL,
  init: RequestInit | undefined
): boolean {
  const url = getRequestUrl(input);
  if (url.includes('/_next/') || url.includes('/__nextjs')) return false;
  if (getRequestHeader(input, init, 'x-no-global-pending') === '1') return false;

  const method = (
    init?.method ||
    (typeof Request !== 'undefined' && input instanceof Request
      ? input.method
      : 'GET')
  ).toUpperCase();

  const hasNextAction = getRequestHeader(input, init, 'Next-Action') != null;
  const isMutatingMethod =
    method === 'POST' ||
    method === 'PUT' ||
    method === 'PATCH' ||
    method === 'DELETE';

  if (hasNextAction || isMutatingMethod) return true;

  const isRsc = getRequestHeader(input, init, 'RSC') === '1';
  if (isRsc) {
    // Background prefetches (including <Link prefetch> full prefetch) are sent
    // with priority "low"; only real navigations / refreshes use auto/high.
    const priority = (init as { priority?: string } | undefined)?.priority;
    const isPrefetch =
      priority === 'low' ||
      getRequestHeader(input, init, 'Next-Router-Prefetch') != null ||
      getRequestHeader(input, init, 'Next-Router-Segment-Prefetch') != null ||
      getRequestHeader(input, init, 'Purpose') === 'prefetch' ||
      Boolean(getRequestHeader(input, init, 'Sec-Purpose')?.includes('prefetch'));
    if (!isPrefetch && isSamePathRequest(url)) return true;
  }

  return false;
}

function PendingNavInner() {
  const [fetchCount, setFetchCount] = useState(0);
  const [manualCount, setManualCount] = useState(() => getGlobalLoadingCount());

  useEffect(() => subscribeGlobalLoading(setManualCount), []);

  useEffect(() => {
    if (typeof window === 'undefined' || typeof window.fetch !== 'function') {
      return;
    }
    const originalFetch = window.fetch;
    let activeLocal = 0;
    // setState from inside Next's startTransition is deferred until the
    // transition finishes, so the spinner would never paint. Publish the
    // counter on a macrotask so it commits while the request is still open.
    const publishFetchCount = (next: number) => {
      setTimeout(() => setFetchCount(next), 0);
    };

    const wrappedFetch: typeof window.fetch = async (input, init) => {
      if (!shouldTrackFetch(input, init)) {
        return originalFetch.call(window, input, init);
      }
      activeLocal += 1;
      publishFetchCount(activeLocal);
      try {
        return await originalFetch.call(window, input, init);
      } finally {
        activeLocal = Math.max(0, activeLocal - 1);
        publishFetchCount(activeLocal);
      }
    };

    window.fetch = wrappedFetch;
    return () => {
      if (window.fetch === wrappedFetch) {
        window.fetch = originalFetch;
      }
    };
  }, []);

  const visible = fetchCount > 0 || manualCount > 0;
  if (!visible) return null;

  return (
    <div
      className="nav-pending"
      role="status"
      aria-live="polite"
      aria-busy="true"
      aria-label="กำลังโหลด"
      data-html2canvas-ignore="true"
    >
      <div className="nav-pending__card">
        <span className="nav-pending__spinner" aria-hidden />
      </div>
    </div>
  );
}

/**
 * Global icon-only loading modal for work that keeps the user on the same page:
 * Server Actions, mutating requests, refreshes, Storage uploads, PDF exports.
 * Page changes show route skeletons instead (see `loading.tsx` files).
 */
export function PendingNav() {
  return (
    <Suspense fallback={null}>
      <PendingNavInner />
    </Suspense>
  );
}
