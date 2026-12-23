/**
 * Turning what a model (or a person) types into terms the catalog can match.
 *
 * The tools used to compare the whole argument against one column, so "Napa
 * tablet price" and "cough and cold" returned nothing while the rows were
 * there. The model reads an empty result as "not in the database".
 */

/** Words that describe the request rather than the medicine. */
const NOISE = new Set([
  'a', 'an', 'the', 'of', 'for', 'in', 'by', 'to', 'and', 'or', 'with', 'is', 'are',
  'price', 'prices', 'cost', 'costs', 'medicine', 'medicines', 'drug', 'drugs',
  'brand', 'brands', 'generic', 'who', 'what', 'which', 'makes', 'make',
]);

const PLURAL_FORMS = /^(tablet|capsule|syrup|injection|suspension|cream|ointment|gel|inhaler)s$/;

/**
 * Split a search phrase into terms that must all match somewhere on the row.
 *
 * A number is glued to its unit ("500 mg" -> "500mg") because the catalog
 * stores both spellings; see strengthPattern().
 */
export function searchTerms(raw: string): string[] {
  const all = raw
    .toLowerCase()
    .replace(/(\d)\s+(mg|mcg|µg|g|ml|iu)\b/g, '$1$2')
    // Dropping % and _ also keeps LIKE wildcards out of the bound values.
    .split(/[^\p{L}\p{M}\p{N}.+/-]+/u)
    .map((t) => t.replace(/^[.+/-]+|[.+/-]+$/g, '').replace(PLURAL_FORMS, '$1'))
    .filter(Boolean);
  const kept = all.filter((t) => !NOISE.has(t));
  return [...new Set(kept.length ? kept : all)];
}

export const isStrength = (term: string): boolean => /^\d/.test(term);

/**
 * Regex for a strength, to run against `replace(lower(strength), ' ', '')`.
 * Bounded on both sides so "50mg" does not match "250mg" and "50" not "500mg".
 */
export function strengthPattern(raw: string): string {
  const compact = raw.toLowerCase().replace(/\s+/g, '').replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  return `(^|[^0-9.])${compact}(?![0-9])`;
}

/**
 * Everyday words for conditions, mapped to the wording the catalog uses. Also
 * covers US/UK spelling, which the source data mixes. Only names that exist in
 * the `indication` table belong here.
 */
const CONDITION_ALIASES: Record<string, string[]> = {
  'high blood pressure': ['hypertension'],
  'high bp': ['hypertension'],
  'low blood pressure': ['hypotension'],
  'high blood sugar': ['diabetes'],
  'heart attack': ['myocardial infarction'],
  'high cholesterol': ['high cholesterol', 'hypercholesterol', 'hyperlipid', 'dyslipid'],
  'loose motion': ['diarrhoea', 'diarrhea'],
  diarrhea: ['diarrhoea', 'diarrhea'],
  diarrhoea: ['diarrhoea', 'diarrhea'],
  anemia: ['anaemia', 'anemia'],
  anaemia: ['anaemia', 'anemia'],
  worms: ['worm infection', 'helminth'],
};

export function conditionTerms(raw: string): string[] {
  const key = raw.toLowerCase().trim().replace(/\s+/g, ' ');
  return CONDITION_ALIASES[key] ?? [key];
}

/** The catalog holds no Bangla text, so such a term can only miss. */
export const isNonLatin = (raw: string): boolean => /[^\p{Script=Latin}\p{Script=Common}\p{Script=Greek}\p{Script=Inherited}]/u.test(raw);
