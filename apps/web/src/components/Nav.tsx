'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useEffect, useState } from 'react';
import { api } from '@/lib/api';
import { signOut, useSession } from '@/lib/session';
import { LogoMark } from '@/components/Capsules';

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

/** The pages this reader can open, leaving out what they would be turned away from. */
export function useUserNav() {
  const { user, required } = useSession();
  return USER_NAV.filter(({ href }) => user
    || (href !== '/diseases' && !(required && href === '/browse')));
}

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
  const visible = useUserNav();
  const items = inDev ? DEV_NAV
    : isAdmin ? [...visible, { href: '/admin', label: 'Admin' }]
    : visible;

  const [open, setOpen] = useState(false);
  useEffect(() => setOpen(false), [pathname]);

  const isActive = (href: string) =>
    href === '/' || href === '/dev' ? pathname === href : pathname.startsWith(href);

  const links = items.map((item) => (
    <Link
      key={item.href}
      href={item.href}
      aria-current={isActive(item.href) ? 'page' : undefined}
      className={`nav-link ${isActive(item.href) ? 'nav-link-active' : ''}`}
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
  ));

  const account = (
    <>
      {!inDev && (user ? (
        <>
          <span className="max-w-[10rem] truncate text-sm text-slate-600">{user.full_name}</span>
          <button type="button" onClick={() => void signOut()} className="btn-ghost px-4 py-2">Sign out</button>
        </>
      ) : (
        <Link href="/login" className="btn-primary px-5 py-2">Sign in</Link>
      ))}
      {isAdmin && (
        <Link href={inDev ? '/' : '/dev'} className="whitespace-nowrap text-sm text-slate-600 hover:text-navy-700 hover:underline">
          {inDev ? 'Exit dev tools' : 'Developer tools'}
        </Link>
      )}
    </>
  );

  return (
    <header className={`sticky top-0 z-40 border-b border-slate-200 bg-white ${inDev ? 'border-t-2 border-t-warn-br' : ''}`}>
      <div className={`flex min-h-[4.5rem] items-stretch gap-8 px-6 ${inDev ? 'w-full 2xl:px-10' : 'mx-auto max-w-6xl'}`}>
        <Link href={inDev ? '/dev' : '/'} className="flex items-center gap-2.5">
          <LogoMark />
          <span className="font-display text-xl font-semibold tracking-tight text-navy-700">MedIndex</span>
          {inDev && (
            <span className="rounded bg-warn-bg px-1.5 py-0.5 text-xs font-semibold text-warn-fg">dev</span>
          )}
        </Link>

        <nav aria-label="Main" className="hidden items-stretch gap-6 lg:flex">{links}</nav>
        <div className="ml-auto hidden items-center gap-4 lg:flex">{account}</div>

        <button
          type="button"
          onClick={() => setOpen(!open)}
          aria-expanded={open}
          aria-controls="mobile-menu"
          className="-mr-6 ml-auto flex w-[4.5rem] flex-col items-center justify-center gap-1.5 border-l border-slate-200 lg:hidden"
        >
          <span className="sr-only">{open ? 'Close menu' : 'Open menu'}</span>
          <span className={`h-0.5 w-6 bg-navy-700 transition-transform ${open ? 'translate-y-1 rotate-45' : ''}`} />
          <span className={`h-0.5 w-6 bg-navy-700 transition-transform ${open ? '-translate-y-1 -rotate-45' : ''}`} />
        </button>
      </div>

      {open && (
        <div id="mobile-menu" className="border-t border-slate-200 bg-white px-6 pb-6 pt-2 lg:hidden">
          <nav aria-label="Main" className="flex flex-col">{links}</nav>
          <div className="mt-5 flex flex-wrap items-center gap-4">{account}</div>
        </div>
      )}
    </header>
  );
}
