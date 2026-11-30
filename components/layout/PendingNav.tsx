'use client';

import { Suspense, useEffect, useRef, useState } from 'react';
import { usePathname, useSearchParams } from 'next/navigation';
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

function shouldTrackFetch(
  input: RequestInfo | URL,
  init: RequestInit | undefined
): { track: boolean; isMutationOrAction: boolean } {
  const url = getRequestUrl(input);
  if (url.includes('/_next/') || url.includes('/__nextjs')) {
    return { track: false, isMutationOrAction: false };
  }
  if (getRequestHeader(input, init, 'x-no-global-pending') === '1') {
    return { track: false, isMutationOrAction: false };
  }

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

  if (hasNextAction || isMutatingMethod) {
    return { track: true, isMutationOrAction: true };
  }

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
    if (!isPrefetch) {
      return { track: true, isMutationOrAction: false };
    }
  }

  return { track: false, isMutationOrAction: false };
}

function PendingNavInner() {
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const searchKey = searchParams?.toString() ?? '';

  const [navPending, setNavPending] = useState(false);
  const [fetchCount, setFetchCount] = useState(0);
  const [manualCount, setManualCount] = useState(() => getGlobalLoadingCount());
  const clearTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const settleTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    setNavPending(false);
    if (clearTimer.current) {
      clearTimeout(clearTimer.current);
      clearTimer.current = null;
    }
    if (settleTimer.current) {
      clearTimeout(settleTimer.current);
      settleTimer.current = null;
    }
  }, [pathname, searchKey]);

  useEffect(() => subscribeGlobalLoading(setManualCount), []);

  useEffect(() => {
    const armPending = () => {
      setTimeout(() => {
        setNavPending(true);
        if (clearTimer.current) clearTimeout(clearTimer.current);
        clearTimer.current = setTimeout(() => setNavPending(false), 12000);
      }, 0);
    };

    const onClick = (e: MouseEvent) => {
      if (e.defaultPrevented || e.button !== 0) return;
      if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
      const el = (e.target as Element | null)?.closest?.(
        'a[href]'
      ) as HTMLAnchorElement | null;
      if (!el) return;
      if (
        el.dataset.noPending === '1' ||
        el.getAttribute('data-no-pending') === '1'
      ) {
        return;
      }
      const href = el.getAttribute('href');
      if (
        !href ||
        href.startsWith('#') ||
        href.startsWith('mailto:') ||
        href.startsWith('tel:') ||
        href.startsWith('javascript:') ||
        href.startsWith('blob:') ||
        href.startsWith('data:')
      ) {
        return;
      }
      if (el.target === '_blank' || el.hasAttribute('download')) return;
      try {
        const url = new URL(href, window.location.href);
        if (url.origin !== window.location.origin) return;
        if (
          url.pathname === window.location.pathname &&
          url.search === window.location.search
        ) {
          return;
        }
      } catch {
        return;
      }
      armPending();
    };

    const onSubmit = (e: Event) => {
      if (e.defaultPrevented) return;
      const form = e.target as HTMLFormElement | null;
      if (!form || form.tagName !== 'FORM') return;
      if (
        form.dataset.noPending === '1' ||
        form.getAttribute('data-no-pending') === '1' ||
        form.getAttribute('data-nopending') === '1'
      ) {
        return;
      }
      armPending();
    };

    const onPopState = () => {
      setNavPending(false);
    };

    document.addEventListener('click', onClick, true);
    document.addEventListener('submit', onSubmit, true);
    window.addEventListener('popstate', onPopState);
    return () => {
      document.removeEventListener('click', onClick, true);
      document.removeEventListener('submit', onSubmit, true);
      window.removeEventListener('popstate', onPopState);
      if (clearTimer.current) clearTimeout(clearTimer.current);
      if (settleTimer.current) clearTimeout(settleTimer.current);
    };
  }, []);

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
      const { track, isMutationOrAction } = shouldTrackFetch(input, init);
      if (!track) {
        return originalFetch.call(window, input, init);
      }

      const startHref = window.location.pathname + window.location.search;
      activeLocal += 1;
      publishFetchCount(activeLocal);
      try {
        return await originalFetch.call(window, input, init);
      } finally {
        activeLocal = Math.max(0, activeLocal - 1);
        publishFetchCount(activeLocal);
        if (isMutationOrAction && activeLocal === 0) {
          if (settleTimer.current) clearTimeout(settleTimer.current);
          settleTimer.current = setTimeout(() => {
            const nowHref = window.location.pathname + window.location.search;
            if (nowHref === startHref && activeLocal === 0) {
              setNavPending(false);
            }
          }, 180);
        }
      }
    };

    window.fetch = wrappedFetch;
    return () => {
      if (window.fetch === wrappedFetch) {
        window.fetch = originalFetch;
      }
    };
  }, []);

  const visible = navPending || fetchCount > 0 || manualCount > 0;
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
 * Global icon-only loading modal shown on internal link navigations,
 * form submissions, Server Actions, Storage uploads, and PDF exports.
 */
export function PendingNav() {
  return (
    <Suspense fallback={null}>
      <PendingNavInner />
    </Suspense>
  );
}
