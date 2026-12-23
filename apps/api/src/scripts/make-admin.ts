/**
 * Promote a registered account to administrator:
 *
 *   npm run make-admin -w @lab/api -- someone@example.com
 *
 * The first admin has to come from outside the app, since approving accounts
 * is itself an admin action. The person registers normally and keeps their own
 * password; this script never sees one.
 */
import { pool, queryOne } from '../db.js';

const email = process.argv[2]?.trim().toLowerCase();
if (!email) {
  console.error('Usage: npm run make-admin -w @lab/api -- <email>');
  process.exitCode = 1;
} else {
  const row = await queryOne<{ full_name: string }>(
    `UPDATE doctor_account SET role = 'admin', status = 'approved'
      WHERE lower(email) = $1 RETURNING full_name`,
    [email],
  );
  if (row) {
    console.log(`${row.full_name} is now an administrator.`);
  } else {
    console.error('No account with that email. Register on the site first.');
    process.exitCode = 1;
  }
}
await pool.end();
