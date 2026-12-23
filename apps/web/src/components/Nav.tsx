'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useEffect, useState } from 'react';
import { api } from '@/lib/api';
import { signOut, useSession } from '@/lib/session';

/**
 * Two navs, one header.
 *
 * The app has two audiences with incompatible needs. A user wants a search box
 * and an answer. A developer wants traces, cost, retrieval internals and the
 * eval harness. Mixing them makes the product look like a debugger, so the
 * developer surface lives entirely under /dev and the header swaps when you
 * cross that boundary.
 */

const USER_NAV = [
  { href: '/', label: 'Home' },
  { href: '/ask', label: 'Assistant' },
  { href: '/diseases', label: 'Diseases' },
  { href: '/browse', label: 'Medicines' },
  { href: '/dashboard', label: 'History' },
];

const DEV_NAV = [
  { href: '/dev', label: 'Overview' },
  { href: '/dev/ask', label: 'Ask + trace' },
  { href: '/dev/compare', label: 'Compare' },
  { href: '/dev/search', label: 'Retrieval' },
  { href: '/dev/eval', label: 'Evaluate' },
  { href: '/dev/runs', label: 'Runs' },
  { href: '/settings', label: 'Settings' },
];

/** Fired by the admin page after a decision, so the count does not lag behind it. */
export const DOCTORS_CHANGED = 'doctors-changed';

/** Registrations waiting for approval. Checked on each page and once a minute. */
function usePendingDoctors(isAdmin: boolean, pathname: string): number {
  const [pending, setPending] = useState(0);

  useEffect(() => {
    if (!isAdmin) { setPending(0); return; }
    // A failed check keeps the last count; the next one corrects it.
    const load = () => {
      api.get<{ pending: number }>('/admin/doctors/pending-count')
        .then((r) => setPending(r.pending)).catch(() => undefined);
    };
    load();
    const timer = setInterval(load, 60_000);
    window.addEventListener(DOCTORS_CHANGED, load);
    return () => { clearInterval(timer); window.removeEventListener(DOCTORS_CHANGED, load); };
  }, [isAdmin, pathname]);

  return pending;
}

export function Nav() {
  const pathname = usePathname() ?? '/';
  const { user } = useSession();
  const isAdmin = user?.role === 'admin';
  const inDev = isAdmin && (pathname === '/dev' || pathname.startsWith('/dev/'));
  const pending = usePendingDoctors(isAdmin, pathname);
  const items = inDev ? DEV_NAV
    : isAdmin ? [...USER_NAV, { href: '/admin', label: 'Admin' }]
    : USER_NAV;

  const isActive = (href: string) =>
    href === '/' || href === '/dev' ? pathname === href : pathname.startsWith(href);

  return (
    <header className={`border-b border-slate-200 bg-white ${inDev ? 'border-t-2 border-t-warn-br' : ''}`}>
      <div
        className={`flex flex-wrap items-center gap-x-6 gap-y-2 py-3 ${
          inDev ? 'w-full px-6 2xl:px-10' : 'mx-auto max-w-6xl px-6'
        }`}
      >
        <Link href={inDev ? '/dev' : '/'} className="flex items-baseline gap-2">
          <span className="font-display text-sm font-semibold tracking-tight text-navy-700">
            MedIndex
          </span>
          {inDev && (
            <span className="rounded bg-warn-bg px-1.5 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-warn-fg">
              dev
            </span>
          )}
        </Link>

        <nav className="flex flex-wrap items-center gap-1">
          {items.map((item) => (
            <Link
              key={item.href}
              href={item.href}
              className={`rounded-md px-3 py-1.5 text-sm transition ${
                isActive(item.href)
                  ? 'bg-navy-50 font-medium text-navy-700'
                  : 'text-slate-600 hover:bg-slate-100 hover:text-navy-700'
              }`}
            >
              {item.label}
              {item.href === '/admin' && pending > 0 && (
                <span
                  className="ml-1.5 inline-block min-w-5 rounded-full bg-critical-fg px-1.5 text-center text-xs font-semibold leading-5 tabular text-white"
                  aria-label={`${pending} waiting for approval`}
                >
                  {pending > 99 ? '99+' : pending}
                </span>
              )}
            </Link>
          ))}
        </nav>

        {!inDev && (
          <div className="ml-auto flex items-center gap-2 text-sm">
            {user ? (
              <>
                <span className="max-w-[12rem] truncate text-slate-600">{user.full_name}</span>
                <button type="button" onClick={() => void signOut()} className="btn-ghost px-3 py-1.5 text-xs">
                  Sign out
                </button>
              </>
            ) : (
              <Link href="/login" className="btn-primary px-3 py-1.5 text-xs">Sign in</Link>
            )}
          </div>
        )}

        {isAdmin && <Link
          href={inDev ? '/' : '/dev'}
          className={`${inDev ? 'ml-auto ' : ''}rounded-md border border-slate-200 px-2.5 py-1 text-xs text-ink-500 hover:bg-ink-100 hover:text-ink-800`}
        >
          {inDev ? 'Exit dev tools' : 'Developer tools'}
        </Link>}
      </div>
    </header>
  );
}
