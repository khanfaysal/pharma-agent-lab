import { createHash, randomBytes, scrypt, timingSafeEqual } from 'node:crypto';
import { promisify } from 'node:util';
import { Router, type NextFunction, type Request, type Response } from 'express';
import { z } from 'zod';
import { config } from '../config.js';
import { query, queryOne } from '../db.js';

/**
 * Doctor accounts.
 *
 * A bearer token rather than a cookie: the web app and the API are deployed on
 * different domains, where browsers increasingly drop third-party cookies.
 */
export const authRouter = Router();

const wrap = (fn: (req: Request, res: Response) => Promise<unknown>) =>
  (req: Request, res: Response, next: NextFunction) => { fn(req, res).catch(next); };

const SESSION_DAYS = 14;
const scryptAsync = promisify(scrypt) as (pw: string, salt: Buffer, len: number) => Promise<Buffer>;
const sha256 = (v: string): string => createHash('sha256').update(v).digest('hex');

export async function hashPassword(password: string): Promise<string> {
  const salt = randomBytes(16);
  return `${salt.toString('hex')}:${(await scryptAsync(password, salt, 64)).toString('hex')}`;
}

async function verifyPassword(password: string, stored: string): Promise<boolean> {
  const [salt = '', hash = ''] = stored.split(':');
  const expected = Buffer.from(hash, 'hex');
  const actual = await scryptAsync(password, Buffer.from(salt, 'hex'), 64);
  return expected.length === actual.length && timingSafeEqual(expected, actual);
}

// Compared against when the email is unknown, so a miss takes as long as a
// wrong password and response time does not reveal who has an account.
const decoyHash = hashPassword(randomBytes(16).toString('hex'));

interface Account { id: number; full_name: string; email: string; role: 'doctor' | 'admin'; status: string }

const bearer = (req: Request): string =>
  /^Bearer (\S+)$/.exec(req.headers.authorization ?? '')?.[1] ?? '';

/**
 * Cloudflare fronts the deployed API and sets this header itself; the
 * forwarded-for chain can be written by the caller.
 */
export const clientAddress = (req: Request): string =>
  req.get('cf-connecting-ip') ?? req.ip ?? 'unknown';

/** The approved account behind this request. Revoking approval ends access at once. */
async function currentAccount(req: Request): Promise<Account | null> {
  const token = bearer(req);
  if (!token) return null;
  return queryOne<Account>(
    `SELECT a.id, a.full_name, a.email, a.role, a.status
       FROM doctor_session s JOIN doctor_account a ON a.id = s.account_id
      WHERE s.token_hash = $1 AND s.expires_at > now() AND a.status = 'approved'`,
    [sha256(token)],
  );
}

/**
 * With AUTH_REQUIRED on, AI search and medicine browsing stay public; disease
 * pages and other protected routes require an approved doctor.
 */
export function requireDoctor(req: Request, res: Response, next: NextFunction): void {
  const publicMedicineRead = req.method === 'GET' && (
    req.path === '/browse' || req.path.startsWith('/browse/')
    || req.path === '/generics' || req.path.startsWith('/generics/')
    || req.path === '/brands' || req.path.startsWith('/brands/')
  );
  const open = req.path === '/health' || req.path.startsWith('/auth/')
    || publicMedicineRead
    || (req.method === 'POST' && req.path === '/chat');
  if (!config.auth.required || open) { next(); return; }
  requireAccount(req, res, next);
}

/** Any approved account, doctor or administrator, whatever AUTH_REQUIRED says. */
export function requireAccount(req: Request, res: Response, next: NextFunction): void {
  currentAccount(req)
    .then((account) => (account ? next() : res.status(401).json({ error: 'Please sign in with a doctor account.' })))
    .catch(next);
}

/** Whether to apply the public AI search's limits. With AUTH_REQUIRED off there are none. */
export async function isGuest(req: Request): Promise<boolean> {
  return config.auth.required && (await currentAccount(req)) === null;
}

/** Always on, whatever AUTH_REQUIRED says: admin actions and developer tools. */
export function requireAdmin(req: Request, res: Response, next: NextFunction): void {
  currentAccount(req)
    .then((account) => (account?.role === 'admin'
      ? next()
      : res.status(account ? 403 : 401).json({ error: 'Administrator access only.' })))
    .catch(next);
}

/* ------------------------------------------------------------ throttle */

const WINDOW_MS = 15 * 60_000;
const MAX_FAILURES = 8;
const failures = new Map<string, { count: number; resetAt: number }>();

function isThrottled(key: string): boolean {
  const entry = failures.get(key);
  if (entry && entry.resetAt < Date.now()) { failures.delete(key); return false; }
  return (entry?.count ?? 0) >= MAX_FAILURES;
}
function recordFailure(key: string): void {
  if (failures.size > 5000) failures.clear();
  const entry = failures.get(key) ?? { count: 0, resetAt: Date.now() + WINDOW_MS };
  failures.set(key, { ...entry, count: entry.count + 1 });
}

/* ------------------------------------------------------------- account */

const invalid = (res: Response, error: z.ZodError) =>
  res.status(400).json({ error: error.issues[0]?.message ?? 'invalid body' });

const personSchema = z.object({
  full_name: z.string().trim().min(3, 'Enter your full name.').max(150),
  email: z.string().trim().toLowerCase().email('Enter a valid email address.').max(200),
  password: z.string().min(8, 'Use at least 8 characters for the password.').max(200),
});

const doctorSchema = personSchema.extend({
  bmdc_no: z.string().trim().regex(/^[A-Za-z]?-?\d{3,8}$/, 'Enter your BMDC registration number, e.g. A-12345.'),
  specialty_id: z.number().int().positive().nullable().default(null),
});
const adminSchema = personSchema.extend({
  admin_code: z.string('Enter the administrator code.').trim().min(1, 'Enter the administrator code.').max(200),
});

const MIN_CODE_LENGTH = 12;

/** Hashing first gives timingSafeEqual the equal lengths it needs. */
const sameSecret = (a: string, b: string): boolean =>
  timingSafeEqual(Buffer.from(sha256(a), 'hex'), Buffer.from(sha256(b), 'hex'));

authRouter.get('/auth/specialties', wrap(async (_req, res) => {
  res.json({ specialties: await query('SELECT id, specialty AS name FROM specialty ORDER BY specialty') });
}));

authRouter.post('/auth/register', wrap(async (req, res) => {
  if (req.body?.role === 'admin') { await registerAdmin(req, res); return; }

  const parsed = doctorSchema.safeParse(req.body);
  if (!parsed.success) { invalid(res, parsed.error); return; }
  const d = parsed.data;

  const row = await queryOne(
    `INSERT INTO doctor_account (full_name, email, bmdc_no, specialty_id, password_hash)
     VALUES ($1, $2, $3, $4, $5) ON CONFLICT (lower(email)) DO NOTHING RETURNING id`,
    [d.full_name, d.email, d.bmdc_no.toUpperCase(), d.specialty_id, await hashPassword(d.password)],
  );
  if (!row) { res.status(409).json({ error: 'An account with this email already exists.' }); return; }
  res.status(201).json({ status: 'pending' });
}));

/** An administrator needs no BMDC number and no approval: the code is the approval. */
async function registerAdmin(req: Request, res: Response): Promise<void> {
  const parsed = adminSchema.safeParse(req.body);
  if (!parsed.success) { invalid(res, parsed.error); return; }
  const d = parsed.data;

  if (config.auth.adminCode.length < MIN_CODE_LENGTH) {
    res.status(403).json({ error: 'Administrator registration is turned off on this site.' });
    return;
  }
  const key = `admin-code:${clientAddress(req)}`;
  if (isThrottled(key)) {
    res.status(429).json({ error: 'Too many failed attempts. Try again in 15 minutes.' });
    return;
  }
  if (!sameSecret(d.admin_code, config.auth.adminCode)) {
    recordFailure(key);
    res.status(403).json({ error: 'The administrator code is incorrect.' });
    return;
  }

  const row = await queryOne(
    `INSERT INTO doctor_account (full_name, email, bmdc_no, password_hash, role, status)
     VALUES ($1, $2, '', $3, 'admin', 'approved') ON CONFLICT (lower(email)) DO NOTHING RETURNING id`,
    [d.full_name, d.email, await hashPassword(d.password)],
  );
  if (!row) { res.status(409).json({ error: 'An account with this email already exists.' }); return; }
  res.status(201).json({ status: 'approved' });
}

const loginSchema = z.object({
  email: z.string().trim().toLowerCase().min(1, 'Enter your email.').max(200),
  password: z.string().min(1, 'Enter your password.').max(200),
});

authRouter.post('/auth/login', wrap(async (req, res) => {
  const parsed = loginSchema.safeParse(req.body);
  if (!parsed.success) { invalid(res, parsed.error); return; }
  const { email, password } = parsed.data;

  if (isThrottled(email)) {
    res.status(429).json({ error: 'Too many failed attempts. Try again in 15 minutes.' });
    return;
  }

  const account = await queryOne<Account & { password_hash: string }>(
    'SELECT id, full_name, email, role, status, password_hash FROM doctor_account WHERE lower(email) = $1',
    [email],
  );
  const ok = await verifyPassword(password, account?.password_hash ?? await decoyHash);
  if (!account || !ok) {
    recordFailure(email);
    res.status(401).json({ error: 'Email or password is incorrect.' });
    return;
  }
  failures.delete(email);

  if (account.status !== 'approved') {
    res.status(403).json({
      error: account.status === 'pending'
        ? 'Your registration is waiting for approval.'
        : 'This registration was not approved.',
    });
    return;
  }

  const token = randomBytes(32).toString('base64url');
  await query('DELETE FROM doctor_session WHERE expires_at < now()');
  await query(
    `INSERT INTO doctor_session (token_hash, account_id, expires_at)
     VALUES ($1, $2, now() + make_interval(days => $3))`,
    [sha256(token), account.id, SESSION_DAYS],
  );
  res.json({ token, user: { full_name: account.full_name, role: account.role } });
}));

authRouter.post('/auth/logout', wrap(async (req, res) => {
  await query('DELETE FROM doctor_session WHERE token_hash = $1', [sha256(bearer(req))]);
  res.json({ ok: true });
}));

authRouter.get('/auth/me', wrap(async (req, res) => {
  const account = await currentAccount(req);
  res.json({
    required: config.auth.required,
    user: account ? { full_name: account.full_name, role: account.role } : null,
  });
}));

/* --------------------------------------------------------------- admin */

authRouter.get('/admin/doctors', requireAdmin, wrap(async (_req, res) => {
  res.json({
    doctors: await query(
      `SELECT a.id, a.full_name, a.email, a.bmdc_no, a.role, a.status, a.created_at, s.specialty
         FROM doctor_account a LEFT JOIN specialty s ON s.id = a.specialty_id
        ORDER BY (a.status = 'pending') DESC, a.created_at DESC LIMIT 200`,
    ),
  });
}));

authRouter.get('/admin/doctors/pending-count', requireAdmin, wrap(async (_req, res) => {
  res.json(await queryOne(`SELECT count(*)::int AS pending FROM doctor_account WHERE status = 'pending'`));
}));

authRouter.post('/admin/doctors/:id/status', requireAdmin, wrap(async (req, res) => {
  const parsed = z.object({ status: z.enum(['approved', 'rejected']) }).safeParse(req.body);
  const id = Number(req.params.id);
  if (!parsed.success || !Number.isInteger(id)) { res.status(400).json({ error: 'invalid request' }); return; }
  // Admins are managed from the command line, so nobody can lock the last one out here.
  const row = await queryOne(
    `UPDATE doctor_account SET status = $2 WHERE id = $1 AND role = 'doctor' RETURNING id`,
    [id, parsed.data.status],
  );
  if (!row) { res.status(404).json({ error: 'doctor not found' }); return; }
  res.json({ ok: true });
}));

const articleSchema = z.object({
  indication_id: z.number('Choose a disease.').int().positive('Choose a disease.'),
  kind: z.enum(['article', 'deep_study']),
  title: z.string().trim().min(5, 'Enter a title.').max(250),
  body: z.string().trim().min(50, 'The article is too short.').max(100_000),
  source: z.string().trim().min(5, 'Give the source of this article.').max(2000),
  author: z.string().trim().min(3, 'Enter the author or reviewer.').max(150),
});

authRouter.post('/admin/articles', requireAdmin, wrap(async (req, res) => {
  const parsed = articleSchema.safeParse(req.body);
  if (!parsed.success) { invalid(res, parsed.error); return; }
  const a = parsed.data;
  const known = await queryOne('SELECT 1 FROM indication WHERE indication_id = $1', [a.indication_id]);
  if (!known) { res.status(400).json({ error: 'Choose a disease from the list.' }); return; }

  const row = await queryOne(
    `INSERT INTO disease_article (indication_id, kind, title, body, source, author, is_published)
     VALUES ($1, $2, $3, $4, $5, $6, true) RETURNING id`,
    [a.indication_id, a.kind, a.title, a.body, a.source, a.author],
  );
  res.status(201).json(row);
}));
