'use client';

import { useEffect } from 'react';
import { createPortal } from 'react-dom';

/**
 * Full-screen lock shown while signing in and redirecting.
 * Every other direct child of <body> is made `inert`, so menus, links and keyboard
 * focus elsewhere on the page cannot be used until the lock is released
 * (or the browser navigates away).
 */
export function AuthLockOverlay({ active }: { active: boolean }) {
  useEffect(() => {
    if (!active) return;
    const locked: Element[] = [];
    for (const el of Array.from(document.body.children)) {
      if (el.hasAttribute('data-auth-lock')) continue;
      if (el.tagName === 'SCRIPT' || el.tagName === 'STYLE') continue;
      if (el.hasAttribute('inert')) continue;
      el.setAttribute('inert', '');
      locked.push(el);
    }
    const focused = document.activeElement;
    if (focused instanceof HTMLElement) focused.blur();
    return () => {
      for (const el of locked) el.removeAttribute('inert');
    };
  }, [active]);

  if (!active || typeof document === 'undefined') return null;

  return createPortal(
    <div
      className="nav-pending auth-lock"
      data-auth-lock="1"
      role="status"
      aria-live="polite"
      aria-busy="true"
      aria-label="กำลังเข้าสู่ระบบ"
    >
      <div className="nav-pending__card">
        <span className="nav-pending__spinner" aria-hidden />
      </div>
    </div>,
    document.body
  );
}
