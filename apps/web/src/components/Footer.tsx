'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { useUserNav } from '@/components/Nav';
import { useSession } from '@/lib/session';

const LINK = 'text-white underline decoration-navy-400 underline-offset-[6px] hover:decoration-white';

export function Footer() {
  const items = useUserNav();
  const { user } = useSession();
  const router = useRouter();
  const [question, setQuestion] = useState('');

  return (
    <footer className="mt-24 rounded-tl-[4rem] bg-navy-800 text-navy-100 sm:rounded-tl-[7rem]">
      <div className="mx-auto grid max-w-6xl gap-x-16 gap-y-12 px-6 pb-14 pt-16 sm:grid-cols-2 lg:grid-cols-[1.6fr_1fr_1fr]">
        <div className="sm:col-span-2 lg:col-span-1">
          <p className="text-balance font-display text-3xl font-light leading-tight tracking-tight text-white">
            Reference information, not medical advice
          </p>
          <p className="mt-4 max-w-md text-sm leading-relaxed">
            Confirm dosing, interactions and contraindications with a pharmacist or physician
            before acting on anything shown here. Prices and pack sizes change without notice.
          </p>
          <form
            className="mt-7 flex max-w-md items-center rounded-full bg-white p-1.5"
            onSubmit={(e) => {
              e.preventDefault();
              if (!question.trim()) return;
              router.push(`/ask?q=${encodeURIComponent(question.trim())}`);
              setQuestion('');
            }}
          >
            <input
              className="h-10 min-w-0 flex-1 bg-transparent px-4 text-base text-slate-700 outline-none placeholder:text-slate-500"
              placeholder="Ask the assistant" aria-label="Ask the assistant"
              value={question} onChange={(e) => setQuestion(e.target.value)}
            />
            <button type="submit" className="btn-primary h-10 px-5">Ask</button>
          </form>
        </div>

        <nav aria-label="Explore">
          <h2 className="text-base font-semibold text-white">Explore</h2>
          <ul className="mt-4 space-y-3 text-sm">
            {items.map((i) => <li key={i.href}><Link href={i.href} className={LINK}>{i.label}</Link></li>)}
          </ul>
        </nav>

        {!user && (
          <nav aria-label="For doctors">
            <h2 className="text-base font-semibold text-white">For doctors</h2>
            <ul className="mt-4 space-y-3 text-sm">
              <li><Link href="/login" className={LINK}>Sign in</Link></li>
              <li><Link href="/register" className={LINK}>Register</Link></li>
            </ul>
          </nav>
        )}
      </div>
      <div className="mx-auto max-w-6xl px-6 pb-8">
        <p className="border-t border-navy-600 pt-6 text-sm">MedIndex, medicine directory for Bangladesh</p>
      </div>
    </footer>
  );
}
