import { query } from '../db.js';
import {
  type AgentTool, type Citation, type ToolResult,
  asInt, asNumber, asString,
} from './types.js';
import {
  conditionTerms, isNonLatin, isStrength, searchTerms, strengthPattern,
} from './searchTerms.js';

/**
 * Typed, parameterised SQL tools.
 *
 * Deliberately NOT text-to-SQL. Generated SQL over 15 tables with a misspelled
 * join column (`therapitic_id`) fails in the worst way: it runs, returns
 * plausible rows, and answers a different question than the one asked. These
 * tools give up some flexibility to make failures visible -- a tool either
 * matches or reports `empty`, and every row carries a citable primary key.
 *
 * Every value reaches PostgreSQL as a bound parameter; no user or model text
 * is ever concatenated into SQL.
 */

/** Row cap per tool call, so one broad query cannot blow the context budget. */
const MAX_ROWS = 50;

/**
 * Three-tier name matching, mirroring the behaviour documented in
 * db/docs/product-documentation.md: exact, then prefix, then trigram-fuzzy.
 * Returning the tier lets the answer say "no exact match, showing similar".
 */
function nameMatchSql(column: string, paramIndex: number) {
  return {
    where: `(
      lower(${column}) = lower($${paramIndex})
      OR ${column} ILIKE $${paramIndex} || '%'
      OR ${column} ILIKE '%' || $${paramIndex} || '%'
      OR similarity(${column}, $${paramIndex}) > 0.3
    )`,
    rank: `CASE
      WHEN lower(${column}) = lower($${paramIndex}) THEN 0
      WHEN ${column} ILIKE $${paramIndex} || '%'     THEN 1
      WHEN ${column} ILIKE '%' || $${paramIndex} || '%' THEN 2
      ELSE 3
    END`,
  };
}

const brandCitation = (r: { brand_id: number; brand_name: string; company_name?: string }): Citation => ({
  kind: 'sql',
  ref: `brand:${r.brand_id}`,
  label: r.company_name ? `${r.brand_name} (${r.company_name})` : r.brand_name,
});

const genericCitation = (r: { generic_id: number; generic_name: string }): Citation => ({
  kind: 'sql',
  ref: `generic:${r.generic_id}`,
  label: r.generic_name,
});

const empty = (what: string): ToolResult => ({
  summary: `No matching ${what}. ` + (isNonLatin(what)
    ? 'The catalog is in English only: translate or transliterate the term and search again.'
    : 'Try a different spelling, or the generic name instead of the brand name.'),
  data: [],
  citations: [],
  empty: true,
});

const SPACELESS_STRENGTH = `replace(lower(b.strength), ' ', '')`;

/**
 * Closest ingredient to a name that matched nothing as written.
 *
 * A name that merely has extra words after a real ingredient ("Omeprazole
 * capsules") is tried before trigram similarity, which would otherwise be free
 * to prefer a different drug with a longer common tail. Callers must say in the
 * summary that a substitution happened: silently answering about a neighbouring
 * drug is worse than answering nothing.
 */
async function closestGeneric(name: string): Promise<string | null> {
  const rows = await query<{ generic_name: string }>(
    `SELECT generic_name FROM generic
      WHERE lower($1) LIKE lower(generic_name) || ' %' OR similarity(generic_name, $1) > 0.4
      ORDER BY (lower($1) LIKE lower(generic_name) || ' %') DESC,
               similarity(generic_name, $1) DESC
      LIMIT 1`,
    [name],
  );
  return rows[0]?.generic_name ?? null;
}

/** The brand a name refers to, with its ingredient: exact, prefix, then fuzzy. */
async function resolveBrand(name: string) {
  const rows = await query<{ brand_name: string; generic_name: string; fuzzy: boolean }>(
    `SELECT b.brand_name, g.generic_name,
            NOT (b.brand_name ILIKE $1 || '%') AS fuzzy
       FROM brand b JOIN generic g ON g.generic_id = b.generic_id
      WHERE b.brand_name ILIKE $1 || '%' OR similarity(b.brand_name, $1) > 0.4
      ORDER BY (lower(b.brand_name) = lower($1)) DESC,
               (b.brand_name ILIKE $1 || '%') DESC,
               similarity(b.brand_name, $1) DESC, b.brand_id
      LIMIT 1`,
    [name],
  );
  return rows[0] ?? null;
}

/* ================================================================== *
 * search_brands
 * ================================================================== */

const searchBrands: AgentTool = {
  group: 'sql',
  schema: {
    name: 'search_brands',
    description:
      'Search marketed medicine brands (trade names) by brand name, generic name, or manufacturer. '
      + 'Supports filtering by dosage form, strength, price range and company. '
      + 'Use this for "who makes X", "what forms does X come in", "what does X cost".',
    parameters: {
      type: 'object',
      properties: {
        query: { type: 'string', description: 'Brand name, generic name, or manufacturer, in English. May include a strength or form, e.g. "Napa 500mg". Optional when company or generic_name is given.' },
        company: { type: 'string', description: 'Restrict to this manufacturer.' },
        form: { type: 'string', description: 'Dosage form, e.g. Tablet, Syrup, Injection, Capsule.' },
        generic_name: { type: 'string', description: 'Restrict to brands of this active ingredient.' },
        max_price: { type: 'number', description: 'Only brands at or below this price.' },
        min_price: { type: 'number', description: 'Only brands at or above this price.' },
        sort: { type: 'string', enum: ['relevance', 'price_asc', 'price_desc'], description: 'Default relevance.' },
        limit: { type: 'integer', description: 'Max rows, 1-50. Default 15.' },
      },
      required: [],
    },
  },

  async run(args) {
    const genericName = asString(args.generic_name);
    const company = asString(args.company);

    // Models often send only a filter. "Every brand of Paracetamol" is a valid
    // question, so the filter becomes the search term.
    const q = asString(args.query) || genericName || company;
    if (!q) return empty('brands (no search term given)');

    const limit = asInt(args.limit, 15, { max: MAX_ROWS });
    const terms = searchTerms(q);
    const params: unknown[] = [];
    const bind = (value: unknown): string => `$${params.push(value)}`;

    const conditions: string[] = [];

    const push = (value: unknown, sql: (i: number) => string) => {
      params.push(value);
      conditions.push(sql(params.length));
    };

    if (company && company !== q) push(company, (i) => `c.company_name ILIKE '%' || $${i} || '%'`);

    const form = asString(args.form);
    if (form) push(form, (i) => `b.form ILIKE '%' || $${i} || '%'`);

    // Word-start, so "Omeprazole" does not also admit Esomeprazole.
    if (genericName && genericName !== q) {
      push(genericName, (i) => `' ' || g.generic_name ILIKE '% ' || $${i} || '%'`);
    }

    const maxPrice = asNumber(args.max_price);
    if (maxPrice !== null) push(maxPrice, (i) => `b.price_min <= $${i}`);

    const minPrice = asNumber(args.min_price);
    if (minPrice !== null) push(minPrice, (i) => `b.price_min >= $${i}`);

    const sort = asString(args.sort, 'relevance');
    const priceOrder = sort === 'price_asc' ? 'price_min ASC NULLS LAST, '
                     : sort === 'price_desc' ? 'price_min DESC NULLS LAST, '
                     : '';

    type BrandRow = {
      brand_id: number; brand_name: string; company_name: string; generic_name: string;
      form: string | null; strength: string | null; packsize: string | null;
      price_min: number | null; is_sponsored: boolean; generic_id: number; total: number;
    };

    /**
     * Within one rank, show each brand once before repeating any, widest range
     * of packs first. Ordering by name match and price alone put Napa 77th for
     * "Paracetamol", behind every product with the ingredient in its own name.
     * Range is a fact about the catalog, not a popularity figure.
     */
    const select = (match: string, rank: string, values: unknown[]) => query<BrandRow>(
      `WITH hits AS (
         SELECT b.brand_id, b.brand_name, c.company_name, g.generic_name, g.generic_id,
                b.form, b.strength, b.packsize, b.price_min,
                (b.is_sponsored = 1) AS is_sponsored,
                ${rank} AS rank
           FROM brand b
           JOIN company c ON c.company_id = b.company_id
           JOIN generic g ON g.generic_id = b.generic_id
          WHERE ${[match, ...conditions].join(' AND ')}
       ), ranked AS (
         SELECT *, count(*) OVER ()::int AS total,
                count(*) OVER (PARTITION BY rank, lower(brand_name)) AS packs,
                row_number() OVER (PARTITION BY rank, lower(brand_name)
                                   ORDER BY price_min NULLS LAST, brand_id) AS pack_no
           FROM hits
       )
       SELECT brand_id, brand_name, company_name, generic_name, generic_id,
              form, strength, packsize, price_min, is_sponsored, total
         FROM ranked
        ORDER BY ${priceOrder}rank, pack_no, packs DESC, brand_name, brand_id
        LIMIT $${values.length}`,
      values,
    );

    const filterCount = params.length;

    // Every term has to match something on the row, but not all the same column:
    // "Napa 500mg", "Napa Beximco" and "Napa syrup" each span two.
    const match = terms.map((term) => {
      const p = bind(term);
      const columns = [
        `b.brand_name ILIKE '%' || ${p} || '%'`,
        `' ' || g.generic_name ILIKE '% ' || ${p} || '%'`,
        `' ' || c.company_name ILIKE '% ' || ${p} || '%'`,
        `b.form ILIKE '%' || ${p} || '%'`,
      ];
      if (isStrength(term)) columns.push(`${SPACELESS_STRENGTH} ~ ${bind(strengthPattern(term))}`);
      return `(${columns.join(' OR ')})`;
    }).join(' AND ');

    const whole = bind(q);
    const each = bind(terms);
    let rows = await select(match, `CASE
        WHEN lower(b.brand_name) = lower(${whole}) OR lower(g.generic_name) = lower(${whole}) THEN 0
        WHEN lower(b.brand_name) = ANY(${each}::text[]) OR lower(g.generic_name) = ANY(${each}::text[]) THEN 1
        WHEN b.brand_name ILIKE ${whole} || '%' THEN 2
        WHEN b.brand_name ILIKE '%' || ${whole} || '%' OR g.generic_name ILIKE ${whole} || '%' THEN 3
        ELSE 4
      END`, [...params, limit]);

    let fuzzy = false;
    if (!rows.length) {
      // Nothing as written: assume a misspelt name. Strengths are left out, as
      // they only dilute the similarity score.
      const name = terms.filter((t) => !isStrength(t)).join(' ') || q;
      const values = [...params.slice(0, filterCount), name];
      const p = `$${values.length}`;
      rows = await select(
        `(similarity(b.brand_name, ${p}) > 0.3 OR similarity(g.generic_name, ${p}) > 0.4)`,
        `-round(greatest(similarity(b.brand_name, ${p}), similarity(g.generic_name, ${p}))::numeric, 2)`,
        [...values, limit],
      );
      fuzzy = rows.length > 0;
    }

    if (!rows.length) return empty(`brands for "${q}"`);

    const total = rows[0]!.total;
    return {
      summary: (fuzzy
        ? `No exact match for "${q}"; showing the closest spellings -- say so in the answer. `
        : '')
        + (total > rows.length
          ? `Showing ${rows.length} of ${total} packs matching "${q}".`
          : `${rows.length} brand(s) matching "${q}".`),
      data: rows.map(({ total: _total, ...row }) => row),
      citations: rows.map(brandCitation),
    };
  },
};

/* ================================================================== *
 * search_generics
 * ================================================================== */

const searchGenerics: AgentTool = {
  group: 'sql',
  schema: {
    name: 'search_generics',
    description:
      'Search active ingredients (generic names) and return a summary of each: '
      + 'indication, therapeutic class, pregnancy category, how many brands exist and the cheapest price. '
      + 'Use this to find the right ingredient before drilling into a full monograph.',
    parameters: {
      type: 'object',
      properties: {
        query: { type: 'string', description: 'Generic/active ingredient name, or part of one.' },
        therapeutic_class: { type: 'string', description: 'Restrict to this drug class, e.g. "Proton pump inhibitor".' },
        limit: { type: 'integer', description: 'Max rows, 1-50. Default 10.' },
      },
      required: ['query'],
    },
  },

  async run(args) {
    const q = asString(args.query);
    if (!q) return empty('generics (no search term given)');

    const limit = asInt(args.limit, 10, { max: MAX_ROWS });
    const match = nameMatchSql('g.generic_name', 1);
    const params: unknown[] = [q];
    const conditions = [match.where];

    const cls = asString(args.therapeutic_class);
    if (cls) {
      params.push(cls);
      conditions.push(`EXISTS (
        SELECT 1 FROM therapeutic_generic tg
          JOIN therapeutic_class tc ON tc.therapitic_id = tg.therapitic_id
         WHERE tg.generic_id = g.generic_id
           AND tc.therapitic_name ILIKE '%' || $${params.length} || '%')`);
    }

    params.push(limit);

    const rows = await query<Record<string, unknown>>(
      `SELECT g.generic_id, g.generic_name,
              left(g.indication, 300)  AS indication,
              left(g.mode_of_action, 250) AS mode_of_action,
              pc.pregnancy_name AS pregnancy_category,
              (SELECT count(*)::int FROM brand b WHERE b.generic_id = g.generic_id)   AS brand_count,
              (SELECT min(b.price_min) FROM brand b WHERE b.generic_id = g.generic_id) AS cheapest_price,
              (SELECT string_agg(DISTINCT tc.therapitic_name, ', ')
                 FROM therapeutic_generic tg
                 JOIN therapeutic_class tc ON tc.therapitic_id = tg.therapitic_id
                WHERE tg.generic_id = g.generic_id) AS therapeutic_classes
         FROM generic g
         LEFT JOIN pregnancy_category pc ON pc.pregnancy_id = g.pregnancy_category_id
        WHERE ${conditions.join(' AND ')}
        ORDER BY ${match.rank}, g.generic_name
        LIMIT $${params.length}`,
      params,
    );

    if (!rows.length) return empty(`generics for "${q}"`);

    return {
      summary: `${rows.length} generic(s) matching "${q}"`,
      data: rows,
      citations: rows.map((r) => genericCitation(r as { generic_id: number; generic_name: string })),
    };
  },
};

/* ================================================================== *
 * get_generic_detail
 * ================================================================== */

const getGenericDetail: AgentTool = {
  group: 'sql',
  schema: {
    name: 'get_generic_detail',
    description:
      'Fetch the full clinical monograph for one active ingredient: indication, adult dose, child dose, '
      + 'renal dose, administration, contraindication, precaution, interaction, side effects, mode of action '
      + 'and pregnancy category. Use this for dosing, safety and interaction questions.',
    parameters: {
      type: 'object',
      properties: {
        generic_name: { type: 'string', description: 'Exact or near-exact active ingredient name.' },
        generic_id: { type: 'integer', description: 'Use when a previous tool call returned an id.' },
      },
      required: [],
    },
  },

  async run(args) {
    const id = asNumber(args.generic_id);
    const name = asString(args.generic_name);
    if (id === null && !name) return empty('monograph (give generic_name or generic_id)');

    const rows = await query<Record<string, unknown>>(
      id !== null
        ? `SELECT * FROM v_generic_full WHERE generic_id = $1`
        : `SELECT * FROM v_generic_full
            WHERE lower(generic_name) = lower($1)
               OR generic_name ILIKE $1 || '%'
               OR similarity(generic_name, $1) > 0.4
            ORDER BY CASE WHEN lower(generic_name) = lower($1) THEN 0 ELSE 1 END,
                     similarity(generic_name, $1) DESC
            LIMIT 1`,
      [id ?? name],
    );

    let row = rows[0];
    let viaBrand = '';
    if (!row && name) {
      // "Side effects of Napa" names a brand; the monograph is the ingredient's.
      const brand = await resolveBrand(name);
      if (brand && !brand.fuzzy) {
        [row] = await query<Record<string, unknown>>(
          'SELECT * FROM v_generic_full WHERE generic_name = $1 LIMIT 1',
          [brand.generic_name],
        );
        viaBrand = `${brand.brand_name} is a brand of ${brand.generic_name}. `;
      }
    }
    if (!row) return empty(`monograph for "${name || id}"`);

    // Long free-text fields are truncated before they enter the model context.
    // The full text stays available through the REST API for the UI.
    const TRUNCATE_AT = 1200;
    const trimmed: Record<string, unknown> = {};
    for (const [key, value] of Object.entries(row)) {
      trimmed[key] = typeof value === 'string' && value.length > TRUNCATE_AT
        ? `${value.slice(0, TRUNCATE_AT)}... [truncated]`
        : value;
    }

    return {
      summary: `${viaBrand}Monograph for ${row.generic_name} (${row.brand_count} brand(s) on the market)`,
      data: trimmed,
      citations: [genericCitation(row as { generic_id: number; generic_name: string })],
    };
  },
};

/* ================================================================== *
 * compare_brand_prices
 * ================================================================== */

const compareBrandPrices: AgentTool = {
  group: 'sql',
  schema: {
    name: 'compare_brand_prices',
    description:
      'List every marketed brand of one active ingredient, sorted by price, to find the cheapest '
      + 'equivalent. Accepts either a generic name or a brand name -- given a brand it first resolves '
      + 'which ingredient that brand contains. Use for "cheapest alternative to X".',
    parameters: {
      type: 'object',
      properties: {
        generic_name: { type: 'string', description: 'Active ingredient to compare across.' },
        brand_name: { type: 'string', description: 'Brand name; its ingredient is resolved first.' },
        form: { type: 'string', description: 'Restrict to one dosage form so the comparison is like-for-like.' },
        strength: { type: 'string', description: 'Restrict to one strength, e.g. "500mg".' },
        limit: { type: 'integer', description: 'Max rows, 1-50. Default 20.' },
      },
      required: [],
    },
  },

  async run(args) {
    const limit = asInt(args.limit, 20, { max: MAX_ROWS });
    let genericName = asString(args.generic_name);
    let resolvedFrom: string | null = null;
    let note = '';

    // Resolve brand -> generic first; comparing prices across brand names that
    // contain different ingredients would be meaningless.
    const brandName = asString(args.brand_name);
    if (!genericName && brandName) {
      const hit = await resolveBrand(brandName);
      if (!hit) return empty(`brand "${brandName}"`);
      genericName = hit.generic_name;
      resolvedFrom = hit.brand_name;
      if (hit.fuzzy) note = `No brand spelt "${brandName}"; using the closest, ${hit.brand_name} -- say so in the answer.`;
    } else if (genericName) {
      const known = await query(
        `SELECT 1 FROM generic WHERE generic_name ILIKE $1 || '%' LIMIT 1`, [genericName],
      );
      if (!known.length) {
        const closest = await closestGeneric(genericName);
        if (!closest) return empty(`ingredient "${genericName}"`);
        note = `No ingredient named "${genericName}"; using the closest, ${closest} -- say so in the answer.`;
        genericName = closest;
      }
    }

    if (!genericName) return empty('price comparison (give generic_name or brand_name)');

    const params: unknown[] = [genericName];
    const conditions = [
      `(lower(g.generic_name) = lower($1) OR g.generic_name ILIKE $1 || '%')`,
    ];

    const form = asString(args.form);
    if (form) { params.push(form); conditions.push(`b.form ILIKE '%' || $${params.length} || '%'`); }

    const strength = asString(args.strength);
    if (strength) { params.push(strengthPattern(strength)); conditions.push(`${SPACELESS_STRENGTH} ~ $${params.length}`); }

    params.push(limit);

    const rows = await query<{
      brand_id: number; brand_name: string; company_name: string;
      form: string | null; strength: string | null; packsize: string | null;
      price_min: number | null; is_sponsored: boolean;
    }>(
      `SELECT b.brand_id, b.brand_name, c.company_name, b.form, b.strength,
              b.packsize, b.price_min, (b.is_sponsored = 1) AS is_sponsored
         FROM brand b
         JOIN company c ON c.company_id = b.company_id
         JOIN generic g ON g.generic_id = b.generic_id
        WHERE ${conditions.join(' AND ')}
        ORDER BY b.price_min ASC NULLS LAST
        LIMIT $${params.length}`,
      params,
    );

    if (!rows.length) return empty(`brands of "${genericName}"`);

    const priced = rows.filter((r) => r.price_min !== null);
    const cheapest = priced[0];
    const dearest = priced[priced.length - 1];

    return {
      summary: [
        note,
        resolvedFrom ? `${resolvedFrom} contains ${genericName}.` : '',
        `${rows.length} brand(s) of ${genericName}.`,
        cheapest ? `Cheapest: ${cheapest.brand_name} (${cheapest.company_name}) at ${cheapest.price_min} per ${cheapest.packsize ?? 'pack'}.` : '',
        dearest && dearest !== cheapest ? `Dearest: ${dearest.brand_name} at ${dearest.price_min}.` : '',
        'Prices are per the pack size shown, not per unit -- compare like-for-like pack sizes.',
      ].filter(Boolean).join(' '),
      data: { generic_name: genericName, resolved_from: resolvedFrom, brands: rows },
      citations: rows.map(brandCitation),
    };
  },
};

/* ================================================================== *
 * search_companies
 * ================================================================== */

const searchCompanies: AgentTool = {
  group: 'sql',
  schema: {
    name: 'search_companies',
    description:
      'Look up pharmaceutical manufacturers and their portfolio statistics: how many brands and '
      + 'distinct ingredients they market, and their price range.',
    parameters: {
      type: 'object',
      properties: {
        query: { type: 'string', description: 'Company name or part of one.' },
        limit: { type: 'integer', description: 'Max rows, 1-50. Default 10.' },
      },
      required: ['query'],
    },
  },

  async run(args) {
    const q = asString(args.query);
    if (!q) return empty('companies (no search term given)');
    const limit = asInt(args.limit, 10, { max: MAX_ROWS });
    const match = nameMatchSql('company_name', 1);

    const rows = await query<{ company_id: number; company_name: string }>(
      `SELECT * FROM v_company_stats
        WHERE ${match.where}
        ORDER BY ${match.rank}, brand_count DESC
        LIMIT $2`,
      [q, limit],
    );

    if (!rows.length) return empty(`companies for "${q}"`);

    return {
      summary: `${rows.length} manufacturer(s) matching "${q}"`,
      data: rows,
      citations: rows.map((r) => ({
        kind: 'sql' as const,
        ref: `company:${r.company_id}`,
        label: r.company_name,
      })),
    };
  },
};

/* ================================================================== *
 * search_by_indication
 * ================================================================== */

const searchByIndication: AgentTool = {
  group: 'sql',
  schema: {
    name: 'search_by_indication',
    description:
      'Find active ingredients used to treat a condition, with an example brand and price for each. '
      + 'Use for "what is used for hypertension", "which medicines treat X".',
    parameters: {
      type: 'object',
      properties: {
        indication: { type: 'string', description: 'Condition in English medical terms, e.g. "hypertension", "peptic ulcer". Translate Bangla first.' },
        limit: { type: 'integer', description: 'Max rows, 1-50. Default 15.' },
      },
      required: ['indication'],
    },
  },

  async run(args) {
    const q = asString(args.indication);
    if (!q) return empty('indications (no condition given)');
    const limit = asInt(args.limit, 15, { max: MAX_ROWS });

    const select = (terms: string[], where: string) => query<{
      generic_id: number; generic_name: string; total: number;
    }>(
      // Curated conditions outrank a mention in the free text, and an exact one
      // outranks a partial: "fever" should lead with drugs indicated for Fever,
      // not with antibiotics whose text mentions typhoid fever. Ordering by id
      // used to leave Paracetamol 44th of 74, outside every default limit.
      //
      // Conditions are matched once up front; doing it per generic took 3s.
      `WITH matched AS MATERIALIZED (
         SELECT ig.generic_id,
                count(*) FILTER (WHERE lower(i.indication_name) = ANY($1::text[])) AS exact,
                (array_agg(i.indication_name ORDER BY
                   (lower(i.indication_name) = ANY($1::text[])) DESC,
                   length(i.indication_name)))[1] AS matched_indication
           FROM indication i
           JOIN indication_generic ig ON ig.indication_id = i.indication_id
          WHERE i.indication_name ILIKE ANY($2::text[])
          GROUP BY ig.generic_id
       ), hits AS (
         SELECT g.generic_id, g.generic_name, m.matched_indication,
                coalesce(m.exact, 0) AS exact,
                left(g.indication, 250) AS indication_text,
                (SELECT count(*)::int FROM brand b WHERE b.generic_id = g.generic_id) AS brand_count,
                (SELECT min(b.price_min) FROM brand b WHERE b.generic_id = g.generic_id) AS cheapest_price
           FROM generic g
           LEFT JOIN matched m ON m.generic_id = g.generic_id
          WHERE ${where}
       )
       SELECT generic_id, generic_name, matched_indication, indication_text,
              brand_count, cheapest_price, count(*) OVER ()::int AS total
         FROM hits
        ORDER BY exact DESC, (matched_indication IS NOT NULL) DESC, brand_count DESC, generic_name
        LIMIT $3`,
      [terms, terms.map((t) => `%${t}%`), limit],
    );

    const phrase = conditionTerms(q);
    let rows = await select(phrase, `(m.matched_indication IS NOT NULL OR g.indication ILIKE ANY($2::text[]))`);

    const words = searchTerms(q);
    if (!rows.length && words.length > 1) {
      // "cough and cold" is two conditions to the catalog, not one phrase.
      rows = await select(words, `NOT EXISTS (
        SELECT 1 FROM unnest($2::text[]) AS w(pattern)
         WHERE NOT coalesce(g.indication ILIKE w.pattern, false)
           AND NOT EXISTS (
             SELECT 1 FROM indication_generic ig
               JOIN indication i ON i.indication_id = ig.indication_id
              WHERE ig.generic_id = g.generic_id AND i.indication_name ILIKE w.pattern))`);
    }

    if (!rows.length) return empty(`medicines for "${q}"`);

    return {
      summary: (rows[0]!.total > rows.length
        ? `Showing ${rows.length} of ${rows[0]!.total} active ingredients associated with "${q}". `
        : `${rows.length} active ingredient(s) associated with "${q}". `)
        + 'This is a reference listing, not a treatment recommendation.',
      data: rows.map(({ total: _total, ...row }) => row),
      citations: rows.map(genericCitation),
    };
  },
};

/* ================================================================== *
 * database_overview
 * ================================================================== */

const databaseOverview: AgentTool = {
  group: 'sql',
  schema: {
    name: 'database_overview',
    description:
      'Report what the database contains: table row counts and the largest manufacturers. '
      + 'Use when asked about coverage, scope, or "how many X do you have".',
    parameters: { type: 'object', properties: {}, required: [] },
  },

  async run() {
    const [counts] = await query<Record<string, number>>(
      `SELECT (SELECT count(*)::int FROM company)        AS companies,
              (SELECT count(*)::int FROM generic)        AS generics,
              (SELECT count(*)::int FROM brand)          AS brands,
              (SELECT count(*)::int FROM herbal_generic) AS herbal_generics,
              (SELECT count(*)::int FROM herbal_brand)   AS herbal_brands,
              (SELECT count(*)::int FROM indication)     AS indications,
              (SELECT count(*)::int FROM therapeutic_class) AS therapeutic_classes`,
    );
    const top = await query(
      `SELECT company_name, brand_count FROM v_company_stats
        ORDER BY brand_count DESC LIMIT 10`,
    );

    return {
      summary: `Database holds ${counts?.brands ?? 0} brands across ${counts?.generics ?? 0} `
        + `generics from ${counts?.companies ?? 0} manufacturers.`,
      data: { counts, top_companies: top },
      citations: [],
    };
  },
};

export const sqlTools: AgentTool[] = [
  searchBrands,
  searchGenerics,
  getGenericDetail,
  compareBrandPrices,
  searchCompanies,
  searchByIndication,
  databaseOverview,
];
