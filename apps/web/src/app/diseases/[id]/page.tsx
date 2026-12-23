'use client';

import Link from 'next/link';
import { useParams } from 'next/navigation';
import { useEffect, useState } from 'react';
import { api, money, type Article, type BrandRow } from '@/lib/api';
import { AnswerBody } from '@/components/AnswerBody';
import { SponsorSlot } from '@/components/SponsorSlot';

interface Detail {
  disease: { id: number; name: string };
  generics: Array<{ generic_id: number; generic_name: string; brand_count: number; cheapest_brand_price: number | null }>;
  articles: Article[];
}

const PAGE = 50;
const GENERICS_SHOWN = 8;

export default function DiseasePage() {
  const { id } = useParams<{ id: string }>();
  const [detail, setDetail] = useState<Detail | null>(null);
  const [notFound, setNotFound] = useState(false);
  const [showAll, setShowAll] = useState(false);

  const [generic, setGeneric] = useState('');
  const [sort, setSort] = useState<'name' | 'price'>('name');
  const [q, setQ] = useState('');
  const [term, setTerm] = useState('');
  const [offset, setOffset] = useState(0);
  const [brands, setBrands] = useState<{ results: BrandRow[]; total: number } | null>(null);

  useEffect(() => {
    api.get<Detail>(`/diseases/${id}`).then(setDetail).catch(() => setNotFound(true));
  }, [id]);

  useEffect(() => {
    const t = setTimeout(() => { setTerm(q.trim()); setOffset(0); }, 250);
    return () => clearTimeout(t);
  }, [q]);

  useEffect(() => {
    let stale = false;
    const params = new URLSearchParams({ limit: String(PAGE), offset: String(offset), sort });
    if (generic) params.set('generic_id', generic);
    if (term) params.set('q', term);
    api.get<{ results: BrandRow[]; total: number }>(`/diseases/${id}/brands?${params}`)
      .then((r) => { if (!stale) setBrands(r); })
      .catch(() => { if (!stale) setBrands({ results: [], total: 0 }); });
    return () => { stale = true; };
  }, [id, generic, sort, term, offset]);

  if (notFound) {
    return (
      <div className="mx-auto max-w-3xl px-6 py-16 text-center">
        <p className="text-sm text-slate-500">That disease is not in the catalog.</p>
        <Link href="/diseases" className="link mt-2 inline-block text-sm">Search diseases</Link>
      </div>
    );
  }
  if (!detail) {
    return <div className="mx-auto max-w-6xl px-6 py-8"><div className="h-40 animate-pulse rounded-xl bg-slate-100" /></div>;
  }

  const { disease, generics, articles } = detail;
  const pubmed = (filter: string) =>
    `https://pubmed.ncbi.nlm.nih.gov/?term=${encodeURIComponent(`${disease.name} AND ${filter}`)}`;

  return (
    <div className="mx-auto max-w-6xl px-6 py-8">
      <nav className="mb-4 text-xs text-slate-500">
        <Link href="/diseases" className="hover:text-navy-600">Diseases</Link>
        <span className="mx-1.5">/</span>
        <span className="text-slate-600">{disease.name}</span>
      </nav>
      <h1 className="h-page mb-6">{disease.name}</h1>

      <div className="grid gap-6 lg:grid-cols-[1fr_20rem]">
        <div className="min-w-0 space-y-6">
          <section className="card overflow-hidden">
            <div className="card-head">
              <h2 className="card-title">Brands</h2>
              <span className="chip">{(brands?.total ?? 0).toLocaleString()}</span>
            </div>
            <div className="flex flex-wrap gap-3 border-b border-slate-200 p-4">
              <input
                className="input max-w-[14rem]" placeholder="Brand or company" aria-label="Filter brands"
                value={q} onChange={(e) => setQ(e.target.value)}
              />
              <select
                className="input max-w-[16rem]" aria-label="Ingredient"
                value={generic} onChange={(e) => { setGeneric(e.target.value); setOffset(0); }}
              >
                <option value="">All ingredients</option>
                {generics.filter((g) => g.brand_count > 0).map((g) => (
                  <option key={g.generic_id} value={g.generic_id}>{g.generic_name} ({g.brand_count})</option>
                ))}
              </select>
              <select
                className="input max-w-[10rem]" aria-label="Sort"
                value={sort} onChange={(e) => { setSort(e.target.value as 'name' | 'price'); setOffset(0); }}
              >
                <option value="name">Name A–Z</option>
                <option value="price">Lowest price</option>
              </select>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead>
                  <tr className="border-b border-slate-200">
                    <th className="th">#</th>
                    <th className="th">Brand / company</th>
                    <th className="th">Ingredient</th>
                    <th className="th">Form / strength</th>
                    <th className="th text-right">Price</th>
                  </tr>
                </thead>
                <tbody>
                  {brands?.results.map((b, i) => (
                    <tr key={b.brand_id} className="border-b border-slate-100 last:border-0 hover:bg-slate-50">
                      <td className="td tabular text-slate-500">{offset + i + 1}</td>
                      <td className="td">
                        <Link href={`/brand/${b.brand_id}`} className="link font-medium">{b.brand_name}</Link>
                        <div className="text-xs text-slate-500">{b.company_name}</div>
                      </td>
                      <td className="td"><Link href={`/medicine/${b.generic_id}`} className="link">{b.generic_name}</Link></td>
                      <td className="td text-slate-500">{[b.form, b.strength].filter(Boolean).join(' · ') || '—'}</td>
                      <td className="td whitespace-nowrap text-right tabular">{money(b.price_min)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
              {brands?.results.length === 0 && (
                <p className="px-4 py-8 text-center text-sm text-slate-500">No brands match these filters.</p>
              )}
            </div>
            {brands && brands.total > PAGE && (
              <div className="flex items-center justify-center gap-3 border-t border-slate-200 p-3">
                <button type="button" className="btn-ghost text-xs" disabled={offset === 0}
                  onClick={() => setOffset(Math.max(0, offset - PAGE))}>Previous</button>
                <span className="text-xs tabular text-slate-500">
                  {offset + 1}–{Math.min(offset + PAGE, brands.total)} of {brands.total.toLocaleString()}
                </span>
                <button type="button" className="btn-ghost text-xs" disabled={offset + PAGE >= brands.total}
                  onClick={() => setOffset(offset + PAGE)}>Next</button>
              </div>
            )}
          </section>

          <section className="card overflow-hidden">
            <div className="card-head"><h2 className="card-title">Articles and deep study</h2></div>
            <div className="space-y-4 px-5 py-4 text-sm">
              {articles.map((a) => (
                <details key={a.id} className="border-b border-slate-100 pb-4">
                  <summary className="cursor-pointer font-semibold text-navy-700">
                    {a.title}
                    {a.kind === 'deep_study' && <span className="chip ml-2">Deep study</span>}
                  </summary>
                  <div className="mt-3"><AnswerBody markdown={a.body} /></div>
                  <p className="mt-3 text-xs text-slate-500">
                    By {a.author}. Source: <span className="break-words">{a.source}</span>
                  </p>
                </details>
              ))}
              {articles.length === 0 && (
                <p className="text-slate-500">No article has been added for this disease yet.</p>
              )}
              <div>
                <p className="text-slate-600">Published research on PubMed:</p>
                <ul className="mt-2 flex flex-wrap gap-x-5 gap-y-1">
                  {[
                    ['Practice guidelines', 'practice guideline[pt]'],
                    ['Systematic reviews', 'systematic review[pt]'],
                    ['Clinical trials', 'randomized controlled trial[pt]'],
                  ].map(([label, filter]) => (
                    <li key={label}>
                      <a className="link" href={pubmed(filter!)} target="_blank" rel="noopener noreferrer">{label}</a>
                    </li>
                  ))}
                </ul>
              </div>
            </div>
          </section>
        </div>

        <div className="space-y-6">
          <SponsorSlot placement="disease" diseaseId={disease.id} />
          <section className="card overflow-hidden">
            <div className="card-head">
              <h2 className="card-title">Ingredients</h2>
              <span className="chip">{generics.length}</span>
            </div>
            <ul className="divide-y divide-slate-100 px-4">
              {(showAll ? generics : generics.slice(0, GENERICS_SHOWN)).map((g) => (
                <li key={g.generic_id} className="flex items-baseline justify-between gap-2 py-2 text-sm">
                  <Link href={`/medicine/${g.generic_id}`} className="link min-w-0">{g.generic_name}</Link>
                  <span className="shrink-0 text-xs tabular text-slate-500">{g.brand_count} brands</span>
                </li>
              ))}
            </ul>
            {generics.length > GENERICS_SHOWN && (
              <button type="button" className="link px-4 py-3 text-sm" onClick={() => setShowAll(!showAll)}>
                {showAll ? 'Show fewer' : `Show all ${generics.length}`}
              </button>
            )}
          </section>
        </div>
      </div>
    </div>
  );
}
