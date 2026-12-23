'use client';

import Link from 'next/link';
import { useEffect, useState } from 'react';
import { api, type DiseaseRow } from '@/lib/api';

type Result = { results: DiseaseRow[]; total: number; fuzzy: boolean };

/** Disease name in, matching diseases out. Empty shows the largest ones. */
export function DiseaseSearch({ limit = 8 }: { limit?: number }) {
  const [q, setQ] = useState('');
  const [data, setData] = useState<Result | null>(null);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    // A slow early response must not overwrite the answer to later typing.
    let stale = false;
    const t = setTimeout(() => {
      api.get<Result>(`/diseases?limit=${limit}&q=${encodeURIComponent(q.trim())}`)
        .then((r) => { if (!stale) { setData(r); setFailed(false); } })
        .catch(() => { if (!stale) setFailed(true); });
    }, q ? 250 : 0);
    return () => { stale = true; clearTimeout(t); };
  }, [q, limit]);

  return (
    <div>
      <input
        className="input h-12 rounded-xl px-4 text-base"
        placeholder="e.g. gastric ulcer, hypertension, diabetes"
        aria-label="Search by disease"
        value={q}
        onChange={(e) => setQ(e.target.value)}
      />

      {failed && <p className="mt-3 text-sm text-critical-fg">The disease list could not be loaded.</p>}
      {data?.fuzzy && (
        <p className="mt-3 text-sm text-caution-fg">
          No disease named “{q.trim()}”. These are the closest spellings.
        </p>
      )}
      {data && data.results.length === 0 && (
        <p className="mt-3 text-sm text-slate-500">
          No disease matched. Try the English medical name.
        </p>
      )}

      <ul className="mt-3 grid gap-2 sm:grid-cols-2">
        {data?.results.map((d) => (
          <li key={d.id}>
            <Link href={`/diseases/${d.id}`} className="card card-hover flex items-center justify-between gap-3 px-4 py-3">
              <span className="min-w-0 text-sm font-semibold text-navy-700">{d.name}</span>
              <span className="shrink-0 text-xs tabular text-slate-500">
                {d.brand_count.toLocaleString()} {d.brand_count === 1 ? 'brand' : 'brands'}
              </span>
            </Link>
          </li>
        ))}
      </ul>
      {data && data.total > data.results.length && (
        <p className="mt-3 text-xs text-slate-500">
          Showing {data.results.length} of {data.total.toLocaleString()} diseases. Type more to narrow it down.
        </p>
      )}
    </div>
  );
}
