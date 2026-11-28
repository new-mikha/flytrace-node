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

// The privacy policy (PRIVACY_PAGE_FILE) and the footer that leads to it.
import type { FastifyInstance } from 'fastify';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { buildApp } from '../src/app.ts';
import { type Config, loadConfig } from '../src/config.ts';
import { createPool, type Pool } from '../src/db.ts';

const SAMPLE = 'docs/privacy-policy.sample.html';

let config: Config;
let app: FastifyInstance;
const apps: FastifyInstance[] = [];

// Each app its own pool: closing an app ends the pool it was given.
async function appWith(settings: Partial<Config>): Promise<FastifyInstance> {
  const built = await buildApp({ ...config, ...settings }, createPool(config.DATABASE_URL));
  apps.push(built);
  return built;
}

beforeAll(async () => {
  config = loadConfig();
  app = await appWith({ MAIL_CONTACT_ADDRESS: 'someone@example.com', PRIVACY_PAGE_FILE: SAMPLE });
});

afterAll(async () => {
  for (const each of apps) await each.close();
});

describe('the privacy policy', () => {
  it('is there for anybody, with no login, with the text of the file', async () => {
    const res = await app.inject({ url: '/privacy' });

    expect(res.statusCode).toBe(200);
    expect(res.body).toContain('<title>Privacy policy - Flytrace</title>');
    expect(res.body).toContain('<h1 class="h4">Privacy policy</h1>');
  });

  // The sample says what the code does, so it changes with the code:
  it('names every cookie the site sets, in the sample', async () => {
    const { body } = await app.inject({ url: '/privacy' });
    for (const cookie of ['flytrace.sid', 'ft-theme', 'flytrace_coord_format'])
      expect(body).toContain(cookie);
    expect(body).toContain('numAllTracksAlertShown');
  });

  it('is not there without PRIVACY_PAGE_FILE', async () => {
    const without = await appWith({ PRIVACY_PAGE_FILE: undefined });
    const res = await without.inject({ url: '/privacy', headers: { accept: 'text/html' } });

    expect(res.statusCode).toBe(404);
    expect(res.body).not.toContain('href="/privacy"');
  });

  it('stops the app when the file is missing', async () => {
    const pool: Pool = createPool(config.DATABASE_URL);
    await expect(
      buildApp({ ...config, PRIVACY_PAGE_FILE: 'no/such/file.html' }, pool),
    ).rejects.toThrow(/PRIVACY_PAGE_FILE: cannot read .*no\/such\/file\.html/);
    await pool.end();
  });
});

describe('the footer', () => {
  it.each(['/', '/login', '/privacy', '/no-such-page'])('is on %s', async (url) => {
    const res = await app.inject({ url, headers: { accept: 'text/html' } });

    expect(res.body).toContain('<footer class="ft-footer">');
    expect(res.body).toContain('href="/privacy"');
    expect(res.body).toContain('href="mailto:someone@example.com">Email us');
    expect(res.body).not.toContain('ft-contact');
    expect(res.body).toContain('href="https://github.com/new-mikha/flytrace-node"');
  });

  it('has no "Email us" without MAIL_CONTACT_ADDRESS', async () => {
    const without = await appWith({ MAIL_CONTACT_ADDRESS: undefined, PRIVACY_PAGE_FILE: SAMPLE });
    const res = await without.inject({ url: '/login', headers: { accept: 'text/html' } });

    expect(res.body).not.toContain('Email us');
    expect(res.body).not.toContain('ft-contact');
    expect(res.body).toContain('href="/privacy"');
  });
});
