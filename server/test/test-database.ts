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

// Vitest's global setup (both configs): every run gets a database of its own, made on the Postgres
// server of DATABASE_URL (the dev one by default) and dropped at the end, so the tests never touch the
// data there. A run that is killed leaves its database behind: `flytrace_dev_test_<random>`.
import { randomBytes } from 'node:crypto';
import pg from 'pg';
import { runMigrations } from '../../db/migrate.ts';
import { DEV_DATABASE_URL } from '../src/config.ts';
import { createPool, databaseName } from '../src/db.ts';

/** The same server and user, another database. */
function withDatabase(url: string, name: string): string {
  const u = new URL(url);
  u.pathname = `/${encodeURIComponent(name)}`;
  return u.toString();
}

async function onServer(url: string, sql: string): Promise<void> {
  const admin = new pg.Client({ connectionString: withDatabase(url, 'postgres') });
  await admin.connect();
  try {
    await admin.query(sql);
  } finally {
    await admin.end();
  }
}

export default async function setup(): Promise<() => Promise<void>> {
  const base = process.env.DATABASE_URL || DEV_DATABASE_URL;
  const name = `${databaseName(base)}_test_${randomBytes(3).toString('hex')}`;
  const url = withDatabase(base, name);
  try {
    await onServer(base, `CREATE DATABASE "${name}"`);
  } catch (err) {
    if ((err as { code?: string }).code !== 'ECONNREFUSED') throw err;
    const { hostname, port } = new URL(base);
    throw new Error(
      `No Postgres answers at ${hostname}:${port || 5432} (DATABASE_URL). ` +
        'For the Docker one: docker compose up -d db',
    );
  }
  const pool = createPool(url);
  try {
    await runMigrations(pool);
  } finally {
    await pool.end();
  }
  process.env.DATABASE_URL = url; // read by loadConfig() in the test files
  return () => onServer(base, `DROP DATABASE "${name}" WITH (FORCE)`);
}
