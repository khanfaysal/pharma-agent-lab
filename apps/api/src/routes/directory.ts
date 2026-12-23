import { Router, type NextFunction, type Request, type Response } from 'express';
import { query, queryOne } from '../db.js';
import { requireAccount } from './auth.js';
import { conditionTerms } from '../tools/searchTerms.js';

/**
 * Disease-first browsing, articles and the branding slots. Plain SQL over the
 * catalog -- no agent, and nothing here is read by one.
 */
export const directoryRouter = Router();

// Disease pages always need an account, even when the rest is open.
directoryRouter.use('/diseases', requireAccount);

const wrap = (fn: (req: Request, res: Response) => Promise<unknown>) =>
  (req: Request, res: Response, next: NextFunction) => { fn(req, res).catch(next); };

const text = (v: unknown): string => (typeof v === 'string' ? v.trim() : '');
const int = (v: unknown, fallback: number, max = 2 ** 31 - 1): number => {
  const raw = text(v);
  const n = Number(raw);
  return raw && Number.isInteger(n) && n >= 0 ? Math.min(n, max) : fallback;
};
/** Bound as a LIKE pattern, so a typed % or _ is a character, not a wildcard. */
const contains = (v: string): string => `%${v.replace(/[\\%_]/g, '\\$&')}%`;

const GENERICS_FOR = 'SELECT generic_id FROM indication_generic WHERE indication_id';

interface DiseaseRow { id: number; name: string; generic_count: number; brand_count: number; total: number }

/**
 * Conditions with at least one marketed brand. One without is a dead end for
 * someone who came looking for a medicine.
 */
const listDiseases = (where: string, order: string, values: unknown[]) => query<DiseaseRow>(
  `WITH per_generic AS (
     SELECT generic_id, count(*)::int AS brands FROM brand GROUP BY generic_id
   ), disease AS (
     SELECT i.indication_id AS id, i.indication_name AS name,
            count(*)::int AS generic_count, sum(p.brands)::int AS brand_count
       FROM indication i
       JOIN (SELECT DISTINCT indication_id, generic_id FROM indication_generic) ig
         ON ig.indication_id = i.indication_id
       JOIN per_generic p ON p.generic_id = ig.generic_id
      WHERE ${where}
      GROUP BY i.indication_id, i.indication_name
   )
   SELECT *, count(*) OVER ()::int AS total FROM disease
    ORDER BY ${order} LIMIT $1 OFFSET $2`,
  values,
);

directoryRouter.get('/diseases', wrap(async (req, res) => {
  const q = text(req.query.q);
  const letter = text(req.query.letter).slice(0, 1);
  const limit = int(req.query.limit, 40, 100) || 40;
  const offset = int(req.query.offset, 0);

  let rows: DiseaseRow[];
  let fuzzy = false;
  if (q) {
    // Shared with the agent's tool, so "high blood pressure" finds the same
    // condition whether it is typed here or asked of the assistant.
    const terms = conditionTerms(q);
    rows = await listDiseases(
      'i.indication_name ILIKE ANY($3::text[])',
      '(lower(name) = ANY($4::text[])) DESC, generic_count DESC, name',
      [limit, offset, terms.map(contains), terms],
    );
    if (!rows.length && offset === 0) {
      rows = await listDiseases(
        'similarity(i.indication_name, $3) > 0.35',
        'similarity(name, $3) DESC, generic_count DESC, name',
        [limit, offset, q],
      );
      fuzzy = rows.length > 0;
    }
  } else if (letter) {
    rows = await listDiseases('upper(left(i.indication_name, 1)) = upper($3)', 'name', [limit, offset, letter]);
  } else {
    rows = await listDiseases('true', 'generic_count DESC, name', [limit, offset]);
  }

  res.json({
    results: rows.map(({ total: _total, ...row }) => row),
    total: rows[0]?.total ?? 0,
    // The page has to say so: a near-miss on a disease name is not the disease.
    fuzzy,
  });
}));

directoryRouter.get('/diseases/:id', wrap(async (req, res) => {
  const id = int(req.params.id, 0);
  const disease = id && await queryOne(
    'SELECT indication_id AS id, indication_name AS name FROM indication WHERE indication_id = $1', [id],
  );
  if (!disease) { res.status(404).json({ error: 'disease not found' }); return; }

  const [generics, articles] = await Promise.all([
    query(
      `SELECT g.generic_id, g.generic_name,
              count(b.brand_id)::int AS brand_count,
              min(b.price_min) AS cheapest_brand_price
         FROM generic g
         LEFT JOIN brand b ON b.generic_id = g.generic_id
        WHERE g.generic_id IN (${GENERICS_FOR} = $1)
        GROUP BY g.generic_id, g.generic_name
        ORDER BY count(b.brand_id) DESC, g.generic_name`,
      [id],
    ),
    query(
      `SELECT id, kind, title, body, source, author, created_at
         FROM disease_article WHERE indication_id = $1 AND is_published
        ORDER BY created_at DESC`,
      [id],
    ),
  ]);
  res.json({ disease, generics, articles });
}));

directoryRouter.get('/diseases/:id/brands', wrap(async (req, res) => {
  const limit = int(req.query.limit, 50, 100) || 50;
  const offset = int(req.query.offset, 0);
  const values: unknown[] = [limit, offset, int(req.params.id, 0)];
  const where = [`b.generic_id IN (${GENERICS_FOR} = $3)`];

  const generic = int(req.query.generic_id, 0);
  if (generic) where.push(`b.generic_id = $${values.push(generic)}`);
  const q = text(req.query.q);
  if (q) {
    const p = `$${values.push(contains(q))}`;
    where.push(`(b.brand_name ILIKE ${p} OR c.company_name ILIKE ${p} OR g.generic_name ILIKE ${p})`);
  }

  // Alphabetical or by price only. There is no popularity data to rank by, and
  // a sponsor's brands get no better place here than anyone else's.
  const order = text(req.query.sort) === 'price'
    ? 'b.price_min ASC NULLS LAST, b.brand_name, b.brand_id'
    : 'b.brand_name, b.price_min ASC NULLS LAST, b.brand_id';

  const rows = await query<{ total: number }>(
    `SELECT b.brand_id, b.brand_name, c.company_name, g.generic_id, g.generic_name,
            b.form, b.strength, b.packsize, b.price_min, count(*) OVER ()::int AS total
       FROM brand b
       JOIN company c ON c.company_id = b.company_id
       JOIN generic g ON g.generic_id = b.generic_id
      WHERE ${where.join(' AND ')}
      ORDER BY ${order} LIMIT $1 OFFSET $2`,
    values,
  );
  res.json({ results: rows.map(({ total: _total, ...row }) => row), total: rows[0]?.total ?? 0 });
}));

/**
 * One brand, with every other brand of the same ingredient. Same form and
 * strength comes first: those are the packs a prescriber could actually swap.
 */
directoryRouter.get('/brands/:id', wrap(async (req, res) => {
  const id = int(req.params.id, 0);
  const columns = `b.brand_id, b.brand_name, b.company_id, c.company_name, g.generic_id, g.generic_name,
            b.form, b.strength, b.packsize, b.price_min`;
  const from = `FROM brand b
       JOIN company c ON c.company_id = b.company_id
       JOIN generic g ON g.generic_id = b.generic_id`;

  const brand = id && await queryOne<{
    brand_name: string; company_id: number; generic_id: number; form: string | null; strength: string | null;
  }>(`SELECT ${columns}, g.indication, g.adult_dose, g.contra_indication ${from} WHERE b.brand_id = $1`, [id]);
  if (!brand) { res.status(404).json({ error: 'brand not found' }); return; }

  const [packs, related] = await Promise.all([
    query(
      `SELECT ${columns} ${from}
        WHERE lower(b.brand_name) = lower($1) AND b.company_id = $2 AND b.brand_id <> $3
        ORDER BY b.form, b.strength LIMIT 30`,
      [brand.brand_name, brand.company_id, id],
    ),
    query<{ total: number }>(
      `SELECT ${columns},
              (lower(b.form) = lower($3)
                AND replace(lower(b.strength), ' ', '') = replace(lower($4), ' ', '')) IS TRUE AS same_pack,
              count(*) OVER ()::int AS total
         ${from}
        WHERE b.generic_id = $1 AND NOT (lower(b.brand_name) = lower($2) AND b.company_id = $5)
        ORDER BY same_pack DESC, b.brand_name, b.price_min NULLS LAST, b.brand_id
        LIMIT 200`,
      [brand.generic_id, brand.brand_name, brand.form, brand.strength, brand.company_id],
    ),
  ]);
  res.json({
    brand,
    packs,
    related: related.map(({ total: _total, ...row }) => row),
    related_total: related[0]?.total ?? 0,
  });
}));

/**
 * The live sponsor for one placement, with that company's own brands for the
 * page being read. `slot` is null when the space is unsold.
 */
directoryRouter.get('/sponsor/:placement', wrap(async (req, res) => {
  const slot = await queryOne<{ company_id: number | null }>(
    `SELECT company_id, name, headline, logo_path, link_url
       FROM sponsor_slot WHERE placement = $1 AND is_active`,
    [req.params.placement],
  );

  const disease = int(req.query.disease_id, 0);
  const generic = int(req.query.generic_id, 0);
  const brands = slot?.company_id && (disease || generic)
    ? await query(
      `SELECT b.brand_name, g.generic_id, g.generic_name, min(b.brand_id) AS brand_id,
              min(b.price_min) AS price_min
         FROM brand b JOIN generic g ON g.generic_id = b.generic_id
        WHERE b.company_id = $1
          AND ${disease ? `b.generic_id IN (${GENERICS_FOR} = $2)` : 'b.generic_id = $2'}
        GROUP BY 1, 2, 3 ORDER BY 1 LIMIT 6`,
      [slot.company_id, disease || generic],
    )
    : [];
  res.json({ slot, brands });
}));
