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

// `npm run db:setup`, for a new site: creates the database named in DATABASE_URL when it is missing,
// then its tables. Safe to run again: whatever is there already is left alone.
import pg from 'pg';
import { loadConfig } from '../server/src/config.ts';
import { createPool, databaseName } from '../server/src/db.ts';
import { runMigrations } from './migrate.ts';

const config = loadConfig();
const dbName = databaseName(config.DATABASE_URL);
const quote = (name: string) => `"${name.replace(/"/g, '""')}"`;
const code = (err: unknown) => (err as { code?: string }).code;

async function databaseExists(): Promise<boolean> {
  const client = new pg.Client({ connectionString: config.DATABASE_URL });
  try {
    await client.connect();
    return true;
  } catch (err) {
    if (code(err) === '3D000') return false; // invalid_catalog_name: no such database
    throw err;
  } finally {
    await client.end().catch(() => undefined);
  }
}

if (await databaseExists()) {
  console.log(`Database ${dbName} is there.`);
} else {
  // Created from the server's own database `postgres`, with the same user:
  const adminUrl = new URL(config.DATABASE_URL);
  adminUrl.pathname = '/postgres';
  const admin = new pg.Client({ connectionString: adminUrl.toString() });
  await admin.connect();
  try {
    await admin.query(`CREATE DATABASE ${quote(dbName)}`);
    console.log(`Created database ${dbName}.`);
  } catch (err) {
    if (code(err) !== '42501') throw err; // insufficient_privilege
    const user = decodeURIComponent(adminUrl.username) || '<the user of DATABASE_URL>';
    console.error(
      `The user ${user} may not create databases. Ask someone who may (such as the user postgres) ` +
        `to run:\n\n  psql -U postgres -c 'CREATE DATABASE ${quote(dbName)} OWNER ${quote(user)}'\n\n` +
        'then run npm run db:setup again.',
    );
    process.exit(1);
  } finally {
    await admin.end();
  }
}

const pool = createPool(config.DATABASE_URL);
try {
  const ran = await runMigrations(pool);
  console.log(ran.length ? `Applied: ${ran.join(', ')}` : 'The tables are up to date.');
} finally {
  await pool.end();
}
