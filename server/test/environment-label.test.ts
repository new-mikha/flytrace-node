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

// ENVIRONMENT_LABEL: a test site's ribbon and title prefix, on every kind of HTML page.
import type { FastifyInstance } from 'fastify';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { buildApp } from '../src/app.ts';
import { type Config, loadConfig } from '../src/config.ts';
import { createPool, type Pool } from '../src/db.ts';

const USER = `__test_label_${Math.random().toString(36).slice(2, 8)}`;

let config: Config;
let pool: Pool;
let group: number;
const apps: FastifyInstance[] = [];

// Each app its own pool: closing an app ends the pool it was given.
async function appWith(label: string | undefined): Promise<FastifyInstance> {
  const built = await buildApp(
    { ...config, ENVIRONMENT_LABEL: label },
    createPool(config.DATABASE_URL),
  );
  apps.push(built);
  return built;
}

beforeAll(async () => {
  config = loadConfig();
  pool = createPool(config.DATABASE_URL);
  const user = await pool.query<{ id: string }>(
    `INSERT INTO users (username, password_hash) VALUES ($1, 'x') RETURNING id`,
    [USER],
  );
  const created = await pool.query<{ id: number }>(
    `INSERT INTO groups (name, user_id) VALUES ('Label test', $1) RETURNING id`,
    [user.rows[0]!.id],
  );
  group = created.rows[0]!.id;
});

afterAll(async () => {
  for (const each of apps) await each.close();
  await pool.query('DELETE FROM users WHERE username = $1', [USER]);
  await pool.end();
});

describe('ENVIRONMENT_LABEL', () => {
  const pages = () => [
    { url: '/login', title: '<title>[UAT] Log in - Flytrace</title>' },
    { url: `/map/${group}`, title: '<title>[UAT] Label test - Multi Tracker View</title>' },
    { url: '/no/such/page', title: '<title>[UAT] ' },
  ];

  it('puts the ribbon and the title prefix on the pages, the map and error pages included', async () => {
    const app = await appWith('UAT');
    for (const { url, title } of pages()) {
      const { body } = await app.inject({ url, headers: { accept: 'text/html' } });
      expect(body, url).toContain(title);
      expect(body, url).toMatch(/<div class="ft-env-ribbon"[^>]*>UAT<\/div><\/body>/);
    }
  });

  it('leaves the pages alone when unset', async () => {
    const app = await appWith(undefined);
    for (const { url } of pages()) {
      const { body } = await app.inject({ url, headers: { accept: 'text/html' } });
      expect(body, url).not.toContain('ft-env-ribbon');
      expect(body, url).not.toContain('[UAT]');
      expect(body, url).not.toMatch(/<title>\[/);
    }
  });

  it('refuses a label that would need escaping', () => {
    expect(() => loadConfig({ ENVIRONMENT_LABEL: '<b>UAT</b>' })).toThrow(/ENVIRONMENT_LABEL/);
    expect(loadConfig({ ENVIRONMENT_LABEL: 'UAT 2' }).ENVIRONMENT_LABEL).toBe('UAT 2');
  });
});
