'use client';

import Link from 'next/link';
import { useParams } from 'next/navigation';
import { useEffect, useState } from 'react';
import { api, money, type BrandRow } from '@/lib/api';
import { SponsorSlot } from '@/components/SponsorSlot';

/**
 * One brand and the other brands of the same ingredient -- the page someone
 * expects after clicking a trade name in a search result.
 */

type Related = BrandRow & { same_pack: boolean };
interface Detail {
  brand: BrandRow & {
    generic_id: number; indication: string | null; adult_dose: string | null; contra_indication: string | null;
  };
  packs: BrandRow[];
  related: Related[];
  related_total: number;
}

const pack = (b: BrandRow) => [b.form, b.strength, b.packsize].filter(Boolean).join(' · ') || '—';

function BrandTable({ rows }: { rows: BrandRow[] }) {
  return (
    <div className="overflow-x-auto">
      <table className="table-stack w-full text-sm">
        <thead>
          <tr className="border-b border-slate-200">
            <th className="th">Brand</th>
            <th className="th">Company</th>
            <th className="th">Form / strength</th>
            <th className="th text-right">Price</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((b) => (
            <tr key={b.brand_id} className="border-b border-slate-100 last:border-0 hover:bg-slate-50">
              <td className="td font-medium"><Link href={`/brand/${b.brand_id}`} className="link">{b.brand_name}</Link></td>
              <td className="td text-slate-500">{b.company_name}</td>
              <td className="td text-slate-500">{pack(b)}</td>
              <td className="td whitespace-nowrap text-right tabular">{money(b.price_min)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

export default function BrandPage() {
  const { id } = useParams<{ id: string }>();
  const [data, setData] = useState<Detail | null>(null);
  const [notFound, setNotFound] = useState(false);

  useEffect(() => {
    api.get<Detail>(`/brands/${id}`).then(setData).catch(() => setNotFound(true));
  }, [id]);

  if (notFound) {
    return (
      <div className="mx-auto max-w-3xl px-6 py-16 text-center">
        <p className="text-sm text-slate-500">That brand is not in the catalog.</p>
        <Link href="/browse" className="link mt-2 inline-block text-sm">Browse all medicines</Link>
      </div>
    );
  }
  if (!data) {
    return <div className="page mx-auto max-w-6xl px-6 pb-8 pt-12"><div className="h-40 animate-pulse rounded-xl bg-slate-100" /></div>;
  }

  const { brand, packs, related, related_total: total } = data;
  const same = related.filter((r) => r.same_pack);
  const other = related.filter((r) => !r.same_pack);

  return (
    <div className="page mx-auto max-w-6xl px-6 pb-8 pt-12">
      <nav className="mb-4 text-xs text-slate-500">
        <Link href="/browse" className="hover:text-navy-600">Medicines</Link>
        <span className="mx-1.5">/</span>
        <Link href={`/medicine/${brand.generic_id}`} className="hover:text-navy-600">{brand.generic_name}</Link>
        <span className="mx-1.5">/</span>
        <span className="text-slate-600">{brand.brand_name}</span>
      </nav>

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-[1fr_20rem]">
        <div className="contents lg:block lg:min-w-0 lg:space-y-6">
          <header className="flex flex-wrap items-end justify-between gap-4">
            <div>
              <h1 className="h-page">{brand.brand_name}</h1>
              <p className="mt-2 text-sm text-slate-600">
                <Link href={`/medicine/${brand.generic_id}`} className="link font-medium">{brand.generic_name}</Link>
              </p>
              <p className="mt-0.5 text-sm text-slate-500">{brand.company_name}</p>
              <p className="mt-0.5 text-sm text-slate-500">{pack(brand)}</p>
            </div>
            <div className="stat-value">{money(brand.price_min)}</div>
          </header>
          {packs.length > 0 && (
            <div>
              <h2 className="text-sm text-slate-500">Also available as</h2>
              <ul className="mt-2 flex flex-wrap gap-2">
                {packs.map((p) => (
                  <li key={p.brand_id}>
                    <Link href={`/brand/${p.brand_id}`} className="btn-ghost px-3 py-1.5 text-xs">{pack(p)}</Link>
                  </li>
                ))}
              </ul>
            </div>
          )}

          <section className="card order-2 overflow-hidden">
            <div className="card-head">
              <h2 className="card-title">Alternative brands</h2>
              <span className="chip">{total}</span>
            </div>
            {total === 0 && (
              <p className="px-5 py-4 text-sm text-slate-500">No other company lists this ingredient.</p>
            )}
            {same.length > 0 && (
              <>
                <h3 className="px-5 pt-4 text-sm font-semibold text-navy-700">Same form and strength</h3>
                <BrandTable rows={same} />
              </>
            )}
            {other.length > 0 && (
              <details open={same.length === 0} className="border-t border-slate-200">
                <summary className="cursor-pointer px-5 py-3 text-sm font-semibold text-navy-700">
                  Other forms and strengths ({other.length})
                </summary>
                <BrandTable rows={other} />
              </details>
            )}
            {total > related.length && (
              <p className="border-t border-slate-200 px-5 py-3 text-xs text-slate-500">
                Showing {related.length} of {total}.
              </p>
            )}
          </section>

          {[
            ['Indications', brand.indication, ''],
            ['Adult dose', brand.adult_dose, ''],
            ['Contraindications', brand.contra_indication, 'card-spine-critical'],
          ].filter(([, body]) => body).map(([title, body, spine]) => (
            <section key={title} className={`card order-2 overflow-hidden ${spine}`}>
              <div className="card-head"><h2 className="card-title">{title}</h2></div>
              <p className="whitespace-pre-wrap px-5 py-4 text-sm leading-relaxed text-slate-600">{body}</p>
            </section>
          ))}
          <Link href={`/medicine/${brand.generic_id}`} className="link order-2 inline-block text-sm">
            Full information on {brand.generic_name}
          </Link>
        </div>

        {/* Beside the brand name; on a phone, straight after it, not below 200 alternatives. */}
        <div className="order-1 lg:order-none"><SponsorSlot placement="medicine" genericId={brand.generic_id} /></div>
      </div>
    </div>
  );
}
