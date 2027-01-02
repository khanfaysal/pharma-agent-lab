'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useEffect } from 'react';
import { refreshSession, useSession } from '@/lib/session';

/** These pages can be opened without an account. */
const PUBLIC = ['/', '/ask', '/dashboard', '/login', '/register'];

/**
 * Replaces a doctors-only page with a sign-in prompt. The API refuses the data
 * regardless; this is so the reader sees why.
 */
export function AuthGate({ children }: { children: React.ReactNode }) {
  const pathname = usePathname() ?? '/';
  const { ready, required, user } = useSession();

  useEffect(() => { void refreshSession(); }, []);

  if (PUBLIC.includes(pathname)) return <>{children}</>;
  // The medicine directory and its detail pages are public, even when the
  // rest of the catalog is configured for approved doctors only.
  if (pathname === '/browse' || pathname.startsWith('/medicine/') || pathname.startsWith('/brand/')) {
    return <>{children}</>;
  }
  // Pages fetch on mount, so hold them until it is known whether they may.
  if (!ready) return <div className="min-h-[50vh]" />;
  const doctorOnly = pathname === '/diseases' || pathname.startsWith('/diseases/');
  if ((!required && !doctorOnly) || user) return <>{children}</>;

  return (
    <div className="mx-auto max-w-md px-6 py-20 text-center">
      <h1 className="h-section">For registered doctors only</h1>
      <p className="mt-2 text-sm text-slate-500">
        Sign in with your doctor account, or register with your BMDC number.
      </p>
      <div className="mt-6 flex justify-center gap-2">
        <Link href="/login" className="btn-primary">Sign in</Link>
        <Link href="/register" className="btn-ghost">Register</Link>
      </div>
    </div>
  );
}
