///////////////////////////////////////////////////////////////////////////////
//  Flytrace, online viewer for GPS trackers.
//  Copyright (C) 2011-2026 Mikhail Karmazin
//
//  This file is part of Flytrace.
//
//  Flytrace is free software: you can redistribute it and/or modify
//  it under the terms of the GNU Affero General Public License as
//  published by the Free Software Foundation, either version 3 of the
//  License, or (at your option) any later version.
//
//  Flytrace is distributed in the hope that it will be useful,
//  but WITHOUT ANY WARRANTY; without even the implied warranty of
//  MERCHANTABILITY or FITNESS FOR A PARTICULAR PURPOSE.  See the
//  GNU Affero General Public License for more details.
//
//  You should have received a copy of the GNU Affero General Public License
//  along with Flytrace.  If not, see <http://www.gnu.org/licenses/>.
///////////////////////////////////////////////////////////////////////////////

// Imports a CSV dump of the original Flytrace (MSSQL) database into the new schema.
//
//   npm run db:import-legacy -- db/legacy/dump/20251101_181031
//   FLYTRACE_DUMP_API_KEY=... node dist/db/legacy/import-legacy.js --from-legacy   (straight from the old site)
//
// Everything runs in one transaction: create staging tables, COPY the CSVs in, transform into the
// real tables, run verify.sql. Any failed check rolls the whole thing back. On success the staging
// tables are dropped. Usernames listed in LEGACY_EXCLUDE_USERS (and everything they own) are
// skipped.
import { createReadStream } from 'node:fs';
import { access, readFile } from 'node:fs/promises';
import { dirname, join, resolve } from 'node:path';
import { Readable } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import { fileURLToPath } from 'node:url';
import { from as copyFrom } from 'pg-copy-streams';
import { wrapLegacyHash } from '../../server/src/auth/password.ts';
import { legacyExcludedUsers, loadConfig } from '../../server/src/config.ts';
import { type Client, createPool, withTransaction } from '../../server/src/db.ts';
import { fetchLegacyTables, LegacyDumpError } from './legacyDump.ts';

const here = dirname(fileURLToPath(import.meta.url));

// CSV file name (as produced by dump-all-tables.sh) -> staging table.
const TABLES = [
  'aspnet_Applications',
  'aspnet_Membership',
  'aspnet_Roles',
  'aspnet_SchemaVersions',
  'aspnet_Users',
  'aspnet_UsersInRoles',
  'Event',
  'Group',
  'GroupTracker',
  'Task',
  'UserProfile',
  'Waypoint',
] as const;

interface Check {
  check_name: string;
  expected: string;
  actual: string;
  ok: boolean;
}

async function copyCsv(client: Client, table: string, csv: Readable): Promise<number> {
  const stream = client.query(
    copyFrom(`COPY orig_${table} FROM STDIN WITH (FORMAT csv, HEADER true)`),
  );
  await pipeline(csv, stream);
  return stream.rowCount ?? 0;
}

/**
 * Lists the rows whose name was changed because the old data had duplicates (see transform.sql).
 */
async function reportRenames(client: Client): Promise<void> {
  const { rows } = await client.query<{
    entity: string;
    id: number;
    context: string;
    old_name: string;
    new_name: string;
  }>('SELECT entity, id, context, old_name, new_name FROM legacy_renames ORDER BY entity, id');
  const counts = new Map<string, number>();
  for (const r of rows) counts.set(r.entity, (counts.get(r.entity) ?? 0) + 1);
  const summary = [...counts]
    .map(([entity, n]) => `${n} ${entity}${n === 1 ? '' : 's'}`)
    .join(', ');
  console.log(
    `\nRenamed ${rows.length} duplicate name${rows.length === 1 ? '' : 's'}${
      summary ? ` (${summary})` : ''
    }:`,
  );
  for (const r of rows)
    console.log(
      `  ${r.entity.padEnd(8)} ${String(r.id).padStart(6)} (${r.context}): ${JSON.stringify(
        r.old_name,
      )} -> ${JSON.stringify(r.new_name)}`,
    );
}

/** No SHA-1 stays in the real tables (see `wrapLegacyHash`). After verify.sql, which reads them. */
async function wrapPasswords(client: Client): Promise<void> {
  const { rows } = await client.query<{ id: string; password_hash: string }>(
    `SELECT id, password_hash FROM users WHERE password_hash LIKE 'flytrace1|%'`,
  );
  // Slow on purpose (argon2id), minutes on a small machine: a line at every 5% shows it moving.
  // They start with "Wrapped", like the line at the end, so a filter for the counts keeps them.
  let shown = 0;
  console.log(`\nWrapped 0 of ${rows.length} passwords (0%): slow on purpose, a line every 5%`);
  // Four at a time, the size of Node's thread pool, which argon2 runs on:
  for (let i = 0; i < rows.length; i += 4) {
    const chunk = rows.slice(i, i + 4);
    const hashes = await Promise.all(chunk.map((r) => wrapLegacyHash(r.password_hash)));
    await client.query(
      `UPDATE users u SET password_hash = w.hash
       FROM unnest($1::uuid[], $2::text[]) AS w(id, hash) WHERE u.id = w.id`,
      [chunk.map((r) => r.id), hashes],
    );
    const done = i + chunk.length;
    const percent = Math.floor((done * 20) / rows.length) * 5;
    if (percent > shown && percent < 100) {
      shown = percent;
      console.log(`Wrapped ${done} of ${rows.length} passwords (${percent}%)`);
    }
  }
  console.log(`\nWrapped ${rows.length} legacy passwords in argon2id.`);
}

async function main(): Promise<void> {
  const dumpArg = process.argv[2];
  if (!dumpArg) {
    console.error(
      'Usage: npm run db:import-legacy -- <path-to-dump-dir>\n' +
        '       FLYTRACE_DUMP_API_KEY=... npm run db:import-legacy -- --from-legacy',
    );
    process.exit(2);
  }
  const fromLegacy = dumpArg === '--from-legacy';
  const dumpDir = fromLegacy ? '' : resolve(dumpArg);
  if (!fromLegacy) for (const t of TABLES) await access(join(dumpDir, `${t}.csv`));

  const config = loadConfig();
  const excluded = legacyExcludedUsers(config);
  const pool = createPool(config.DATABASE_URL);
  try {
    const {
      rows: [existing],
    } = await pool.query<{ n: string }>('SELECT count(*) AS n FROM users');
    if (Number(existing?.n) > 0) {
      console.error(
        `Target database already has ${existing?.n} users; import only into an empty database (see
          db/legacy/README.md).`,
      );
      process.exit(1);
    }

    // All of it before the transaction: a download that fails leaves the database as it was.
    const fetched = fromLegacy
      ? await fetchLegacyTables(TABLES, process.env.FLYTRACE_DUMP_API_KEY)
      : null;
    const csvOf = (t: string): Readable =>
      fetched ? Readable.from([fetched.get(t)!]) : createReadStream(join(dumpDir, `${t}.csv`));

    const checks = await withTransaction(pool, async (client) => {
      await client.query(await readFile(join(here, 'staging.sql'), 'utf8'));
      for (const name of excluded)
        await client.query(
          'INSERT INTO legacy_exclude (username) VALUES ($1) ON CONFLICT DO NOTHING',
          [name],
        );

      for (const t of TABLES) {
        const n = await copyCsv(client, t, csvOf(t));
        console.log(`staged ${t.padEnd(22)} ${String(n).padStart(6)} rows`);
      }
      await client.query(await readFile(join(here, 'transform.sql'), 'utf8'));
      await reportRenames(client);
      const { rows } = await client.query<Check>(await readFile(join(here, 'verify.sql'), 'utf8'));

      console.log('\nVerification:');
      for (const c of rows)
        console.log(
          `  ${c.ok ? 'ok  ' : 'FAIL'} ${c.check_name.padEnd(44)} expected ${String(
            c.expected,
          ).padStart(6)}  actual ${String(c.actual).padStart(6)}`,
        );

      if (rows.some((c) => !c.ok)) throw new Error('Verification failed; transaction rolled back.');

      await wrapPasswords(client);

      for (const t of TABLES) await client.query(`DROP TABLE orig_${t}`);
      await client.query('DROP TABLE legacy_exclude');
      return rows;
    });

    console.log(
      `\nImported ${checks.find((c) => c.check_name === 'users')?.actual} users from ${
        fromLegacy ? 'the old site' : dumpDir
      }.`,
    );
  } finally {
    await pool.end();
  }
}

try {
  await main();
} catch (err) {
  // Only the message: a download error says what went wrong without the address and its key.
  if (!(err instanceof LegacyDumpError)) throw err;
  console.error(err.message);
  process.exitCode = 1;
}
