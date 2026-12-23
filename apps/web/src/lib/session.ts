'use client';

import { useSyncExternalStore } from 'react';

/**
 * The signed-in doctor, shared by the header, the gate and the API client.
 *
 * The API decides who may see what; this only holds the token and what the
 * API last said about it, so editing localStorage changes nothing but labels.
 */

export interface SessionUser { full_name: string; role: 'doctor' | 'admin' }
interface Session { ready: boolean; required: boolean; user: SessionUser | null }

const KEY = 'pharma-agent-lab:token';
const BASE = process.env.NEXT_PUBLIC_API_URL ?? 'http://localhost:4000';
const INITIAL: Session = { ready: false, required: false, user: null };

let session = INITIAL;
const listeners = new Set<() => void>();
const publish = (next: Session) => { session = next; listeners.forEach((l) => l()); };

export function getToken(): string | null {
  try { return localStorage.getItem(KEY); } catch { return null; }
}

const VISITOR_KEY = 'pharma-agent-lab:visitor';

/** Random id that lets the API count free questions without an account. */
export function getVisitorId(): string | undefined {
  try {
    const existing = localStorage.getItem(VISITOR_KEY);
    if (existing) return existing;
    const id = Array.from(crypto.getRandomValues(new Uint8Array(16)), (b) => b.toString(16).padStart(2, '0')).join('');
    localStorage.setItem(VISITOR_KEY, id);
    return id;
  } catch {
    return undefined;
  }
}

function setToken(token: string | null) {
  try {
    if (token) localStorage.setItem(KEY, token); else localStorage.removeItem(KEY);
  } catch { /* storage blocked: the visitor stays signed out */ }
}

const call = (path: string, method = 'GET') => fetch(`${BASE}/api${path}`, {
  method,
  cache: 'no-store',
  headers: getToken() ? { authorization: `Bearer ${getToken()}` } : {},
});

export async function refreshSession(): Promise<void> {
  try {
    const me = await (await call('/auth/me')).json() as { required: boolean; user: SessionUser | null };
    if (!me.user) setToken(null);
    publish({ ready: true, required: me.required, user: me.user });
  } catch {
    // API unreachable: HealthBanner already says so, and every request fails anyway.
    publish({ ...session, ready: true });
  }
}

export async function signIn(token: string): Promise<void> {
  setToken(token);
  await refreshSession();
}

export async function signOut(): Promise<void> {
  await call('/auth/logout', 'POST').catch(() => undefined);
  setToken(null);
  await refreshSession();
}

export function useSession(): Session {
  return useSyncExternalStore(
    (l) => { listeners.add(l); return () => { listeners.delete(l); }; },
    () => session,
    () => INITIAL,
  );
}
