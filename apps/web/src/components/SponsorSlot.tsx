'use client';

import Link from 'next/link';
import { useEffect, useState } from 'react';
import { api, money, type SponsorSlotData } from '@/lib/api';

/**
 * Branding space. Always labelled, and always its own box: a reader must be
 * able to tell paid space from catalog results at a glance. Renders nothing
 * when the placement is unsold.
 */
export function SponsorSlot({ placement, diseaseId, genericId }: {
  placement: 'home' | 'disease' | 'medicine';
  diseaseId?: number;
  genericId?: number;
}) {
  const [data, setData] = useState<SponsorSlotData | null>(null);

  useEffect(() => {
    const params = new URLSearchParams();
    if (diseaseId) params.set('disease_id', String(diseaseId));
    if (genericId) params.set('generic_id', String(genericId));
    api.get<SponsorSlotData>(`/sponsor/${placement}?${params}`).then(setData).catch(() => setData(null));
  }, [placement, diseaseId, genericId]);

  if (!data?.slot) return null;
  const { slot, brands } = data;

  return (
    <aside className="card overflow-hidden" aria-label={`Sponsored by ${slot.name}`}>
      <div className="border-b border-slate-200 px-4 py-2.5">
        <span className="stat-label">Sponsored</span>
      </div>
      <a href={slot.link_url} target="_blank" rel="noopener noreferrer sponsored" className="block px-4 pt-4">
        {/* The supplied file has wide blank margins; the crop trims them without altering it. */}
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src={slot.logo_path} alt={slot.name} className="mx-auto aspect-[1231/240] w-full max-w-72 object-cover" />
      </a>
      <div className="px-4 pb-4 pt-2">
        {/* The headline promises brands; without any, the logo stands alone. */}
        {(brands.length > 0 || placement === 'home') && (
          <p className="text-sm text-slate-600">{slot.headline}</p>
        )}
        {brands.length > 0 && (
          <ul className="mt-2 divide-y divide-slate-100 max-lg:[&>li:nth-child(n+4)]:hidden">
            {brands.map((b) => (
              <li key={`${b.brand_name}-${b.generic_id}`} className="flex items-baseline justify-between gap-2 py-1.5">
                <Link href={`/brand/${b.brand_id}`} className="min-w-0 text-sm">
                  <span className="font-semibold text-navy-700">{b.brand_name}</span>
                  <span className="block truncate text-xs text-slate-500">{b.generic_name}</span>
                </Link>
                <span className="shrink-0 text-xs tabular text-slate-500">{money(b.price_min)}</span>
              </li>
            ))}
          </ul>
        )}
      </div>
    </aside>
  );
}
