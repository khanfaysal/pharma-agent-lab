'use client';

import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import { Suspense, useCallback, useEffect, useRef, useState } from 'react';
import { api, ApiError, type AgentRunResult } from '@/lib/api';
import { AnswerBody } from '@/components/AnswerBody';
import { recordRun } from '@/lib/history';
import { getVisitorId, useSession } from '@/lib/session';
import { toChatBody, useSettings } from '@/lib/settings';
import {
  AgentDisclaimer, AgentOrb, FailureNotice, ReasoningTrace, Sources, narrate, type TraceLine,
} from '@/components/Agent';

/**
 * The conversational surface.
 *
 * Multi-turn is real, not cosmetic: every request carries a conversationId and
 * the API replays the last few exchanges into the transcript, so "what does it
 * cost?" resolves against the drug named two turns ago. Before that existed
 * this view would have looked like a chat and behaved like a search box, which
 * is worse than not offering it.
 */

interface Turn {
  id: string;
  question: string;
  run?: AgentRunResult;
  error?: string;
  /** Out of free questions for today. */
  limited?: boolean;
  pending: boolean;
}

const newConversationId = () =>
  `web-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;

function AskView() {
  const params = useSearchParams();
  const seeded = params.get('q') ?? '';
  const { settings } = useSettings();

  const [conversationId, setConversationId] = useState(newConversationId);
  const [turns, setTurns] = useState<Turn[]>([]);
  const [draft, setDraft] = useState('');
  const busy = turns.some((t) => t.pending);

  const session = useSession();
  const isGuest = session.ready && session.required && !session.user;
  const remaining = turns.some((t) => t.limited) ? 0
    : turns.findLast((t) => t.run?.guest)?.run?.guest?.remaining;

  const endRef = useRef<HTMLDivElement>(null);
  const seededRef = useRef(false);

  const send = useCallback(async (q: string, convId: string) => {
    const trimmed = q.trim();
    if (!trimmed) return;

    const id = `${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
    setTurns((prev) => [...prev, { id, question: trimmed, pending: true }]);
    setDraft('');

    try {
      const run = await api.post<AgentRunResult>('/chat', {
        ...toChatBody(trimmed, settings),
        conversationId: convId,
        visitorId: getVisitorId(),
      });
      setTurns((prev) => prev.map((t) => (t.id === id ? { ...t, run, pending: false } : t)));
      if (run.status !== 'error') recordRun(run);
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      const limited = err instanceof ApiError && err.status === 429;
      setTurns((prev) => prev.map((t) => (t.id === id ? { ...t, error: message, limited, pending: false } : t)));
    }
  }, [settings]);

  // A question handed over from the home page starts the conversation.
  useEffect(() => {
    if (seeded && !seededRef.current) {
      seededRef.current = true;
      void send(seeded, conversationId);
    }
  }, [seeded, conversationId, send]);

  useEffect(() => {
    endRef.current?.scrollIntoView({ behavior: 'smooth', block: 'end' });
  }, [turns]);

  function reset() {
    setConversationId(newConversationId());
    setTurns([]);
    setDraft('');
  }

  return (
    <div className="mx-auto flex min-h-[calc(100vh-8rem)] max-w-3xl flex-col px-6 pb-8 pt-12">
      <header className="mb-6 flex items-center justify-between gap-3">
        <div className="flex items-center gap-4">
          <AgentOrb size={36} thinking={busy} />
          <div>
            <h1 className="font-display text-3xl font-light leading-tight sm:text-4xl">Assistant</h1>
            <p className="mt-1 text-sm text-slate-600">
              {busy ? 'Checking the catalog…'
                : `Ask about a brand, ${isGuest ? '' : 'a dose, '}an interaction or a price, then follow up.`}
            </p>
          </div>
        </div>
        {turns.length > 0 && (
          <button type="button" onClick={reset} className="btn-ghost text-xs">
            New conversation
          </button>
        )}
      </header>

      <div className="flex-1 space-y-6 pb-4">
        {turns.map((turn) => (
          <div key={turn.id} className="space-y-3">
            <div className="flex">
              <p className="bubble-user">{turn.question}</p>
            </div>

            {turn.pending && (
              <div className="bubble-agent">
                <ReasoningTrace lines={[]} thinking />
              </div>
            )}

            {turn.limited && (
              <div className="flag-caution">
                {turn.error}{' '}
                <Link href="/login" className="underline">Sign in</Link> or{' '}
                <Link href="/register" className="underline">register</Link>.
              </div>
            )}
            {turn.error && !turn.limited && <FailureNotice error={turn.error} />}

            {turn.run && <AgentTurn run={turn.run} />}
          </div>
        ))}

        <div ref={endRef} />
      </div>

      {isGuest && remaining !== 0 && (
        <p className="text-sm text-slate-600">
          {remaining === undefined
            ? '3 free questions a day without signing in.'
            : `${remaining} free ${remaining === 1 ? 'question' : 'questions'} left today.`}
        </p>
      )}
      <form
        onSubmit={(e) => { e.preventDefault(); void send(draft, conversationId); }}
        className="sticky bottom-0 z-10 mt-3 flex gap-2 bg-canvas pb-5 pt-3"
      >
        <input
          className="input h-12 rounded-full px-5"
          placeholder={turns.length ? 'Ask a follow-up…' : 'Ask about a medicine…'}
          value={draft}
          onChange={(e) => setDraft(e.target.value)}
          disabled={busy}
        />
        <button type="submit" className="btn-primary h-12 shrink-0" disabled={busy || !draft.trim()}>
          {busy ? '…' : 'Send'}
        </button>
      </form>
    </div>
  );
}

/** One agent reply: trace, then answer, then sources and the caveat. */
function AgentTurn({ run }: { run: AgentRunResult }) {
  const lines: TraceLine[] = narrate(run.steps, run.route);

  if (run.status === 'error') return <FailureNotice error={run.error} />;

  return (
    <div className="space-y-2 [&_.bubble-agent]:max-w-none">
      {lines.length > 0 && (
        <div className="pl-1">
          <ReasoningTrace lines={lines} />
        </div>
      )}

      <div className="bubble-agent">
        <AnswerBody markdown={run.answer} />
        <AgentDisclaimer className="mt-4 border-t border-slate-100 pt-3" />
        <Sources citations={run.citations} />
      </div>
    </div>
  );
}

export default function AskPage() {
  return (
    <Suspense fallback={<div className="mx-auto max-w-3xl px-6 py-8 text-sm text-slate-400">Loading…</div>}>
      <AskView />
    </Suspense>
  );
}
