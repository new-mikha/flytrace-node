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

// ADMIN_LINKS: pages outside the app, linked on the admins' users list (each in a new tab).
import type { FastifyInstance } from 'fastify';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { buildApp } from '../src/app.ts';
import { hashPassword } from '../src/auth/password.ts';
import { loadConfig } from '../src/config.ts';
import { createPool, type Pool } from '../src/db.ts';

const run = Math.random().toString(36).slice(2, 8);
const ADMIN = `__test_lnk_a_${run}`;
const PASSWORD = 'correct horse';
const form = { 'content-type': 'application/x-www-form-urlencoded' };
const LINKS =
  'Backups|https://origin.example.com/backup-status, Other one|http://example.org/a?b=1&c=2';

let pool: Pool;
let withLinks: FastifyInstance;
let without: FastifyInstance;

async function adminPage(app: FastifyInstance, remoteAddress: string): Promise<string> {
  const login = await app.inject({
    method: 'POST',
    url: '/login',
    remoteAddress,
    headers: form,
    payload: new URLSearchParams({ username: ADMIN, password: PASSWORD }).toString(),
  });
  const cookie = login.cookies.find((c) => c.name === 'flytrace.sid')!;
  const res = await app.inject({
    url: '/admin',
    remoteAddress,
    cookies: { [cookie.name]: cookie.value },
  });
  expect(res.statusCode).toBe(200);
  return res.body;
}

beforeAll(async () => {
  const config = { ...loadConfig(), SMTP_HOST: undefined };
  pool = createPool(config.DATABASE_URL);
  withLinks = await buildApp({ ...config, ...loadConfig({ ADMIN_LINKS: LINKS }) }, pool);
  // each app ends its own pool when it closes
  without = await buildApp({ ...config, ADMIN_LINKS: [] }, createPool(config.DATABASE_URL));
  const {
    rows: [u],
  } = await pool.query<{ id: number }>(
    'INSERT INTO users (username, password_hash) VALUES ($1, $2) RETURNING id',
    [ADMIN, await hashPassword(PASSWORD)],
  );
  await pool.query(
    `INSERT INTO user_roles (user_id, role_id) SELECT $1, id FROM roles WHERE name = 'Admins'`,
    [u!.id],
  );
});

afterAll(async () => {
  await pool.query('DELETE FROM users WHERE username = $1', [ADMIN]);
  await withLinks.close();
  await without.close();
});

describe('ADMIN_LINKS', () => {
  it('reads "Label|address" pairs separated by commas', () => {
    expect(loadConfig({ ADMIN_LINKS: LINKS }).ADMIN_LINKS).toEqual([
      { label: 'Backups', url: 'https://origin.example.com/backup-status' },
      { label: 'Other one', url: 'http://example.org/a?b=1&c=2' },
    ]);
    expect(loadConfig({ ADMIN_LINKS: '' }).ADMIN_LINKS).toEqual([]);
    expect(loadConfig({}).ADMIN_LINKS).toEqual([]);
  });

  it('refuses a pair without a label or with an address that is not http(s)', () => {
    expect(() => loadConfig({ ADMIN_LINKS: 'https://example.com/x' })).toThrow(/ADMIN_LINKS/);
    expect(() => loadConfig({ ADMIN_LINKS: '|https://example.com/x' })).toThrow(/ADMIN_LINKS/);
    expect(() => loadConfig({ ADMIN_LINKS: 'Bad|javascript:alert(1)' })).toThrow(/ADMIN_LINKS/);
    expect(() => loadConfig({ ADMIN_LINKS: 'Bad|not an address' })).toThrow(/ADMIN_LINKS/);
  });

  it('puts the links next to "Trackers in memory", each in a new tab, as they are', async () => {
    const body = await adminPage(withLinks, '10.79.0.1');
    expect(body).toContain(
      '<a href="https://origin.example.com/backup-status" target="_blank" rel="noopener">Backups',
    );
    expect(body).toContain('href="http://example.org/a?b=1&amp;c=2" target="_blank"');
  });

  it('shows none when unset', async () => {
    const body = await adminPage(without, '10.79.0.2');
    expect(body).toContain('href="/admin/trackers"');
    expect(body).not.toContain('target="_blank" rel="noopener">');
  });
});
