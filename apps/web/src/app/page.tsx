'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useEffect, useState } from 'react';
import { api, money, type GenericRow, type Health } from '@/lib/api';
import { AgentOrb } from '@/components/Agent';
import { CapsuleField } from '@/components/Capsules';
import { DiseaseSearch } from '@/components/DiseaseSearch';
import { SponsorSlot } from '@/components/SponsorSlot';
import { useSession } from '@/lib/session';

/**
 * Home.
 *
 * The agent is the headline, but the directory bones stay visible underneath --
 * a search box, browse-by-letter, a route into the catalog. Someone who does
 * not want to talk to an AI can still use this as the medicine directory they
 * came for, which is the whole reason the agent is layered on rather than put
 * in the way.
 */

const SUGGESTIONS = [
  'What is the cheapest alternative to Seclo?',
  'Can I take Napa with Ciprofloxacin?',
  'What is the renal dose of Ciprofloxacin?',
  'Which brands contain Paracetamol?',
];

export default function HomePage() {
  const router = useRouter();
  const session = useSession();
  // Hidden until known, so a visitor never sees sections that then fail to load.
  const directory = session.ready && (!session.required || session.user !== null);
  // Visitors are not given dosing, so do not suggest asking for it.
  const suggestions = directory ? SUGGESTIONS : SUGGESTIONS.filter((s) => !/dose/i.test(s));
  const [question, setQuestion] = useState('');
  const [health, setHealth] = useState<Health | null>(null);
  const [popular, setPopular] = useState<GenericRow[]>([]);

  useEffect(() => {
    if (!directory) return;
    api.get<{ results: GenericRow[] }>('/browse/generics?limit=8&class=Non-steroidal')
      .then((r) => setPopular(r.results))
      .catch(() => setPopular([]));
  }, [directory]);

  useEffect(() => {
    api.get<Health>('/health').then(setHealth).catch(() => setHealth(null));
  }, []);

  function ask(q: string) {
    const trimmed = q.trim();
    if (!trimmed) return;
    router.push(`/ask?q=${encodeURIComponent(trimmed)}`);
  }

  return (
    <div>
      {/* ------------------------------------------------------- hero */}
      <section className="mx-auto grid max-w-6xl items-center gap-10 px-6 pb-16 pt-10 lg:grid-cols-[1.15fr_1fr] lg:gap-14 lg:pb-24 lg:pt-14">
        <div>
          <div className="mb-5 flex items-center gap-2 text-sm font-semibold text-agent-ink">
            <AgentOrb size={18} />
            AI assistant
          </div>
          <h1 className="text-balance font-display text-[2.6rem] font-light leading-[1.08] tracking-tight text-navy-700 sm:text-6xl">
            Ask anything about a medicine
          </h1>
          <p className="mt-5 max-w-lg text-lg leading-relaxed text-slate-600">
            Brands, generics, {directory && 'dosing, '}interactions and prices, answered from
            the catalog with the sources shown.
          </p>

          <form
            onSubmit={(e) => { e.preventDefault(); ask(question); }}
            className="mt-8 flex max-w-lg items-center rounded-full border border-slate-300 bg-white p-1.5 focus-within:border-navy-500 focus-within:ring-2 focus-within:ring-navy-100"
          >
            <input
              className="h-11 min-w-0 flex-1 bg-transparent px-4 text-base outline-none placeholder:text-slate-400"
              placeholder="Type a medicine, brand or question"
              aria-label="Your question"
              value={question}
              onChange={(e) => setQuestion(e.target.value)}
            />
            <button type="submit" className="btn-primary h-11 shrink-0 px-6" disabled={!question.trim()}>
              Ask
            </button>
          </form>

          <ul className="mt-4 flex flex-col items-start lg:mt-5 lg:gap-2">
            {suggestions.slice(0, 3).map((s) => (
              <li key={s}>
                <button type="button" onClick={() => ask(s)} className="link text-left text-sm">{s}</button>
              </li>
            ))}
          </ul>
        </div>
        <CapsuleField className="h-52 w-full rounded-3xl rounded-tr-[6rem] sm:h-72 lg:h-[30rem] lg:rounded-tr-[10rem]" />
      </section>

      {/* ---------------------------------------------------- coverage */}
      <section className="rounded-tr-[4rem] bg-navy-50 sm:rounded-tr-[7rem]">
        <div className="mx-auto max-w-6xl px-6 py-16 lg:py-20">
          <h2 className="h-section max-w-2xl">Every answer comes from one catalog of the Bangladesh market</h2>
          <dl className="mt-10 grid gap-8 sm:grid-cols-3">
            {[
              ['Brands', health?.counts.brands],
              ['Active ingredients', health?.counts.generics],
              ['Manufacturers', health?.counts.companies],
            ].map(([label, n]) => (
              <div key={label} className="flex flex-col-reverse">
                <dt className="mt-2 text-base text-slate-600">{label}</dt>
                <dd className="font-display text-6xl font-light tabular tracking-tight text-navy-600 lg:text-7xl">
                  {n === undefined ? '—' : n.toLocaleString()}
                </dd>
              </div>
            ))}
          </dl>
        </div>
      </section>

      {!directory && session.ready && (
        <section className="mx-auto grid max-w-6xl items-center gap-10 px-6 py-16 lg:grid-cols-2 lg:py-24">
          <div>
            <h2 className="h-section">More for registered doctors</h2>
            <p className="mt-3 max-w-md text-base leading-relaxed text-slate-600">
              Register with your BMDC number. An administrator checks it before you can sign in.
            </p>
            <div className="mt-7 flex flex-wrap gap-3">
              <Link href="/register" className="btn-primary">Register</Link>
              <Link href="/login" className="btn-ghost">Sign in</Link>
            </div>
          </div>
          <ul className="divide-y divide-slate-200 border-y border-slate-200">
            {[
              ['Disease search', 'Every brand listed for a condition'],
              ['Alternative brands', 'The same ingredient from other companies'],
              ['Full monographs', 'Dosing, renal dosing and safety'],
              ['Unlimited questions', 'No daily limit on the assistant'],
            ].map(([title, body]) => (
              <li key={title} className="py-4">
                <p className="font-semibold text-navy-700">{title}</p>
                <p className="mt-0.5 text-sm text-slate-600">{body}</p>
              </li>
            ))}
          </ul>
        </section>
      )}

      {/* --------------------------------------------------- directory */}
      {directory && <section className="mx-auto max-w-6xl space-y-20 px-6 py-16 lg:py-20">
        {session.user && <div className="grid grid-cols-1 gap-10 lg:grid-cols-[1fr_20rem]">
          <div>
            <h2 className="h-section">Find medicines by disease</h2>
            <p className="mb-6 mt-3 text-base text-slate-600">
              Type a condition to see every brand listed for it.
            </p>
            <DiseaseSearch />
          </div>
          <div><SponsorSlot placement="home" /></div>
        </div>}

        <div>
          <h2 className="h-section">Browse the directory</h2>
          <div className="mt-8 grid gap-5 sm:grid-cols-3">
            {[
              { href: '/browse', title: 'By generic', body: 'Active ingredients from A to Z, with brand counts and lowest prices.' },
              { href: '/browse?view=brands', title: 'By brand', body: 'Trade names with manufacturer, form, strength and price.' },
              { href: '/browse?view=classes', title: 'By therapeutic class', body: 'NSAIDs, antibiotics, antihypertensives and other drug families.' },
            ].map((c) => (
              <Link key={c.href} href={c.href} className="card card-hover card-band p-6 pt-8">
                <h3 className="text-xl font-medium">{c.title}</h3>
                <p className="mt-2 text-base leading-relaxed text-slate-600">{c.body}</p>
              </Link>
            ))}
          </div>
        </div>

        {popular.length > 0 && (
          <div>
            <h2 className="h-sub">Pain relievers (NSAIDs)</h2>
            <ul className="mt-4 grid gap-x-10 sm:grid-cols-2">
              {popular.map((g) => (
                <li key={g.generic_id} className="border-b border-slate-200">
                  <Link
                    href={`/medicine/${g.generic_id}`}
                    className="flex items-baseline justify-between gap-3 py-3.5 text-navy-700 hover:text-navy-500"
                  >
                    <span className="truncate font-medium">{g.generic_name}</span>
                    <span className="shrink-0 text-sm tabular text-slate-600">
                      from {money(g.cheapest_brand_price)}
                    </span>
                  </Link>
                </li>
              ))}
            </ul>
          </div>
        )}
      </section>}
    </div>
  );
}
