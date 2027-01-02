"use client";

import { Pager } from "@/components/Pager";
import { api, money, type BrandRow, type GenericRow } from "@/lib/api";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { Suspense, useCallback, useEffect, useState } from "react";

/**
 * The directory proper. No agent, no generated text -- every row here is a
 * database record, and that is the point: it is the surface a reader can check
 * the assistant against.
 */

const LETTERS = "ABCDEFGHIJKLMNOPQRSTUVWXYZ".split("");
const PAGE = 40;

function BrowseView() {
  const params = useSearchParams();
  const [view, setViewState] = useState<"generics" | "brands">(
    params.get("view") === "generics" ? "generics" : "brands",
  );
  const [letter, setLetterState] = useState("A");
  const [cls, setClsState] = useState("");
  const [q, setQ] = useState("");
  /** `q` is what is typed; `term` is what gets fetched. */
  const [term, setTerm] = useState("");

  // One request per pause, not one per keystroke. Every response used to
  // change the result count and therefore the page height.
  useEffect(() => {
    const t = setTimeout(() => {
      setTerm(q.trim());
      // Batched with setTerm, so this is still one render and one fetch.
      setOffset(0);
    }, 250);
    return () => clearTimeout(t);
  }, [q]);

  // Changing a filter resets paging. Doing this here rather than in an effect
  // keeps it to a single fetch -- an effect that reset offset after the fact
  // fired a second request with the old offset first.
  const setView = (v: "generics" | "brands") => {
    setViewState(v);
    setOffset(0);
  };
  const setLetter = (l: string) => {
    setLetterState(l);
    setOffset(0);
  };
  const setCls = (c: string) => {
    setClsState(c);
    setOffset(0);
  };

  const [generics, setGenerics] = useState<GenericRow[]>([]);
  const [brands, setBrands] = useState<BrandRow[]>([]);
  const [classes, setClasses] = useState<Array<{ name: string; n: number }>>(
    [],
  );
  const [counts, setCounts] = useState<Record<string, number>>({});
  const [total, setTotal] = useState(0);
  const [offset, setOffset] = useState(0);
  const [loading, setLoading] = useState(false);
  const [fuzzy, setFuzzy] = useState(false);
  const [ready, setReady] = useState(false);

  useEffect(() => {
    api
      .get<{ letters: Array<{ letter: string; n: number }> }>("/browse/letters")
      .then((r) =>
        setCounts(Object.fromEntries(r.letters.map((l) => [l.letter, l.n]))),
      )
      .catch(() => setCounts({}));
    api
      .get<{ classes: Array<{ name: string; n: number }> }>("/browse/classes")
      .then((r) => setClasses(r.classes))
      .catch(() => setClasses([]));
  }, []);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      if (view === "brands") {
        // The brand list is search-driven; there is no useful A-Z over 28k rows.
        const searchTerm = term || letter;
        const r = await api.get<{ results: BrandRow[]; fuzzy: boolean }>(
          `/brands?q=${encodeURIComponent(searchTerm)}&limit=60`,
        );
        setBrands(r.results);
        setFuzzy(r.fuzzy);
        setTotal(r.results.length);
      } else {
        const params = new URLSearchParams({
          limit: String(PAGE),
          offset: String(offset),
        });
        if (term) params.set("q", term);
        else if (!cls) params.set("letter", letter);
        if (cls) params.set("class", cls);

        const r = await api.get<{ results: GenericRow[]; total: number }>(
          `/browse/generics?${params}`,
        );
        setGenerics(r.results);
        setTotal(r.total);
      }
    } catch {
      setGenerics([]);
      setBrands([]);
      setTotal(0);
    } finally {
      setLoading(false);
      setReady(true);
    }
  }, [view, letter, cls, term, offset]);

  useEffect(() => {
    void load();
  }, [load]);

  return (
    <div className="page mx-auto max-w-6xl px-6 pb-8 pt-12">
      <h1 className="h-page">Medicines</h1>

      <input
        type="search"
        className="input mt-8 h-14 rounded-full px-6 text-lg"
        placeholder={
          view === "brands"
            ? "Search by brand, ingredient or manufacturer"
            : "Search active ingredients"
        }
        aria-label="Search medicines"
        value={q}
        onChange={(e) => setQ(e.target.value)}
      />

      {/* ------------------------------------------------- controls */}
      <div className="mt-6 flex flex-wrap items-center gap-x-6 gap-y-3 rounded-2xl border border-slate-200 bg-white p-2 pr-3">
        <div className="flex gap-1">
          {(
            [
              ["brands", "Brands"],
              ["generics", "Active ingredients"],
            ] as const
          ).map(([v, label]) => (
            <button
              key={v}
              type="button"
              onClick={() => setView(v)}
              aria-pressed={view === v}
              className={`rounded-xl px-4 py-2.5 text-sm font-semibold transition ${
                view === v
                  ? "bg-navy-600 text-white"
                  : "text-navy-700 hover:bg-navy-50"
              }`}
            >
              {label}
            </button>
          ))}
        </div>
        {view === "generics" && (
          <select
            className="input w-full border-transparent sm:ml-auto lg:text-sm sm:w-auto sm:max-w-xs"
            aria-label="Therapeutic class"
            value={cls}
            onChange={(e) => setCls(e.target.value)}
          >
            <option value="">All therapeutic classes</option>
            {classes.map((c) => (
              <option key={c.name} value={c.name}>
                {c.name} ({c.n})
              </option>
            ))}
          </select>
        )}
      </div>

      {!q.trim() && !cls && (
        <div
          className="mt-5 flex flex-wrap gap-x-0.5 gap-y-1"
          role="group"
          aria-label="Starting letter"
        >
          {LETTERS.map((l) => {
            const n = view === "brands" ? 1 : (counts[l] ?? 0);
            return (
              <button
                key={l}
                type="button"
                disabled={n === 0}
                onClick={() => setLetter(l)}
                aria-pressed={letter === l}
                className={`pager ${letter === l ? "pager-current" : ""}`}
              >
                {l}
              </button>
            );
          })}
        </div>
      )}

      {/* ---------------------------------------------------- results */}
      {!ready ? (
        <div className="mt-10 space-y-3">
          {Array.from({ length: 8 }).map((_, i) => (
            <div
              key={i}
              className="h-16 animate-pulse rounded-lg bg-slate-100"
            />
          ))}
        </div>
      ) : (
        <div
          className={`mt-8 transition-opacity ${loading ? "pointer-events-none opacity-60" : ""}`}
        >
          {view === "generics" ? (
            <>
              <p className="text-sm text-slate-600">
                {total.toLocaleString()}{" "}
                {total === 1 ? "ingredient" : "ingredients"}
              </p>
              <ul className="mt-4 border-t border-slate-200">
                {generics.map((g) => (
                  <li key={g.generic_id} className="border-b border-slate-200">
                    <Link
                      href={`/medicine/${g.generic_id}`}
                      className="list-row group"
                    >
                      <span className="min-w-0">
                        <span className="list-title">{g.generic_name}</span>
                        {g.therapeutic_classes && (
                          <span className="mt-1 block text-sm text-slate-600">
                            {g.therapeutic_classes}
                          </span>
                        )}
                      </span>
                      <span className="list-aside">
                        <span className="text-slate-600">
                          {g.brand_count || "No"}{" "}
                          {g.brand_count === 1 ? "brand" : "brands"}
                        </span>
                        {g.cheapest_brand_price !== null && (
                          <span className="font-medium tabular text-navy-700">
                            from {money(g.cheapest_brand_price)}
                          </span>
                        )}
                      </span>
                    </Link>
                  </li>
                ))}
              </ul>
              <Pager
                total={total}
                size={PAGE}
                offset={offset}
                onChange={(o) => {
                  setOffset(o);
                  window.scrollTo({ top: 0 });
                }}
              />
            </>
          ) : (
            <>
              <p className="text-sm text-slate-600">
                {fuzzy
                  ? "No exact match. Showing the closest spellings."
                  : `Showing ${brands.length} packs`}
              </p>
              <ul className="mt-4 border-t border-slate-200">
                {brands.map((b) => (
                  <li key={b.brand_id} className="border-b border-slate-200">
                    <Link
                      href={`/brand/${b.brand_id}`}
                      className="list-row group"
                    >
                      <span className="min-w-0">
                        <span className="list-title">{b.brand_name}</span>
                        <span className="mt-1 block text-sm text-slate-600">
                          {b.generic_name}
                        </span>
                        <span className="block text-sm text-slate-600">
                          {b.company_name}
                        </span>
                      </span>
                      <span className="list-aside">
                        <span className="text-slate-600">
                          {[b.form, b.strength].filter(Boolean).join(", ")}
                        </span>
                        <span className="font-medium tabular text-navy-700">
                          {money(b.price_min)}
                        </span>
                      </span>
                    </Link>
                  </li>
                ))}
              </ul>
              {brands.length === 0 && (
                <p className="py-10 text-center text-slate-600">
                  No brands matched. Try a different spelling.
                </p>
              )}
            </>
          )}
        </div>
      )}
    </div>
  );
}

export default function BrowsePage() {
  return (
    <Suspense
      fallback={
        <div className="mx-auto max-w-6xl px-6 py-8 text-sm text-slate-400">
          Loading…
        </div>
      }
    >
      <BrowseView />
    </Suspense>
  );
}
