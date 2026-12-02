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

// The first account of a new site is its admin. The dev database has accounts already, so this runs
// on an empty schema of its own, dropped at the end.
import pg from 'pg';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { runMigrations } from '../../db/migrate.ts';
import { registerUser } from '../src/auth/accounts.ts';
import { loadConfig } from '../src/config.ts';

const schema = `test_first_user_${Math.random().toString(36).slice(2, 8)}`;
const { DATABASE_URL } = loadConfig();
let pool: pg.Pool;

const roles = async (userId: string) =>
  (
    await pool.query<{ name: string }>(
      `SELECT r.name FROM user_roles ur JOIN roles r ON r.id = ur.role_id WHERE ur.user_id = $1`,
      [userId],
    )
  ).rows.map((r) => r.name);

const account = (name: string) => ({
  username: name,
  email: `${name}@example.com`,
  password: 'correct horse battery',
});

beforeAll(async () => {
  const admin = new pg.Pool({ connectionString: DATABASE_URL, max: 1 });
  await admin.query(`CREATE SCHEMA ${schema}`);
  await admin.end();
  // citext stays in public, where the dev database has it:
  pool = new pg.Pool({
    connectionString: DATABASE_URL,
    max: 4,
    options: `-c search_path=${schema},public`,
  });
  await runMigrations(pool);
});

afterAll(async () => {
  await pool.query(`DROP SCHEMA ${schema} CASCADE`);
  await pool.end();
});

describe('registration on a new site', () => {
  it('makes the first account an admin, and only the first, even when two come at once', async () => {
    const results = await Promise.all([
      registerUser(pool, account('first')),
      registerUser(pool, account('second')),
    ]);
    const ok = results.map((r) => {
      if (!r.ok) throw new Error(r.message);
      return r;
    });
    expect(ok.filter((r) => r.admin)).toHaveLength(1);
    for (const r of ok) expect(await roles(r.userId)).toEqual(r.admin ? ['Admins'] : []);

    const third = await registerUser(pool, account('third'));
    expect(third).toMatchObject({ ok: true, admin: false });
  });
});
