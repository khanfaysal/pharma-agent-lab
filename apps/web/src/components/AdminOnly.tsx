'use client';

import Link from 'next/link';
import { useSession } from '@/lib/session';

/**
 * Developer pages show every visitor's questions and can spend model quota.
 * The API refuses those calls; this is so the reader sees why.
 */
export function AdminOnly({ children }: { children: React.ReactNode }) {
  const { ready, user } = useSession();
  if (!ready) return <div className="min-h-[50vh]" />;
  if (user?.role === 'admin') return <>{children}</>;

  return (
    <div className="mx-auto max-w-md px-6 py-20 text-center">
      <h1 className="h-section">Administrators only</h1>
      <p className="mt-2 text-sm text-slate-500">Developer tools need an administrator account.</p>
      <Link href="/login" className="btn-primary mt-6">Sign in</Link>
    </div>
  );
}
