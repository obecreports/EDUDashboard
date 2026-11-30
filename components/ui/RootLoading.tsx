'use client';

import { usePathname } from 'next/navigation';
import { LandingSkeleton, PageSkeleton } from '@/components/ui/PageSkeleton';

/**
 * Root fallback for routes without their own loading.tsx:
 * the landing page (`/`) gets its content-shaped skeleton, every other route the generic one.
 */
export function RootLoading() {
  const pathname = usePathname();
  if (pathname === '/') return <LandingSkeleton />;
  return <PageSkeleton rows={8} />;
}
