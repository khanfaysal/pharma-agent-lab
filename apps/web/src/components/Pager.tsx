'use client';

/** Numbered pages with arrows either side. Renders nothing for a single page. */
export function Pager({ total, size, offset, onChange }: {
  total: number; size: number; offset: number; onChange: (offset: number) => void;
}) {
  const last = Math.ceil(total / size);
  if (last < 2) return null;
  const page = Math.floor(offset / size) + 1;

  // First, last and the neighbours of the current page; null marks a gap.
  const near = [1, page - 1, page, page + 1, last].filter((n) => n >= 1 && n <= last);
  const pages = [...new Set(near)].flatMap((n, i, all) => (i > 0 && n - all[i - 1]! > 1 ? [null, n] : [n]));
  const go = (n: number) => onChange((n - 1) * size);

  return (
    <nav aria-label="Pages" className="mt-8 flex flex-wrap items-center justify-center gap-1 text-sm tabular">
      <button type="button" className="pager" disabled={page === 1} onClick={() => go(page - 1)} aria-label="Previous page">
        ←
      </button>
      {pages.map((n, i) => (n === null
        ? <span key={`gap-${i}`} className="px-1 text-slate-500">…</span>
        : (
          <button
            key={n} type="button" onClick={() => go(n)}
            aria-label={`Page ${n}`} aria-current={n === page ? 'page' : undefined}
            className={`pager ${n === page ? 'pager-current' : ''}`}
          >
            {n}
          </button>
        )))}
      <button type="button" className="pager" disabled={page === last} onClick={() => go(page + 1)} aria-label="Next page">
        →
      </button>
    </nav>
  );
}
