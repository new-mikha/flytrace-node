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

// Browser test of the site under /Tracker, as the web server in front passes it on: nothing a page
// loads or asks for may leave the prefix, the scripts' own requests included (the map's, the check of
// a free user name, a form sent in place). See bulk-buttons.e2e.ts for how these run.
import type { FastifyInstance } from 'fastify';
import { type Browser, chromium } from 'playwright-core';
import { afterAll, beforeAll, expect, it } from 'vitest';
import { buildApp } from '../src/app.ts';
import { hashPassword } from '../src/auth/password.ts';
import { loadConfig } from '../src/config.ts';
import { createPool, type Pool } from '../src/db.ts';

const run = Math.random().toString(36).slice(2, 8);
const USER = `__test_e2epp_${run}`;
const PASSWORD = 'correct horse';

let app: FastifyInstance;
let pool: Pool;
let browser: Browser;
let origin: string;
let group: number;

beforeAll(async () => {
  const config = { ...loadConfig(), SMTP_HOST: undefined };
  pool = createPool(config.DATABASE_URL);
  const user = await pool.query<{ id: string }>(
    'INSERT INTO users (username, password_hash) VALUES ($1, $2) RETURNING id',
    [USER, await hashPassword(PASSWORD)],
  );
  const created = await pool.query<{ id: number }>(
    'INSERT INTO groups (name, user_id) VALUES ($1, $2) RETURNING id',
    [`E2E ${run}`, user.rows[0]!.id],
  );
  group = created.rows[0]!.id;
  app = await buildApp(config, pool);
  origin = await app.listen({ port: 0, host: '127.0.0.1' });
  const executablePath = process.env.PLAYWRIGHT_CHROMIUM_PATH;
  browser = await chromium.launch(executablePath ? { executablePath } : { channel: 'chrome' });
});

afterAll(async () => {
  await browser?.close();
  await pool.query('DELETE FROM users WHERE username = $1', [USER]);
  await app?.close();
});

it('stays under /Tracker, whatever the pages and their scripts ask for', async () => {
  const base = `${origin}/Tracker`;
  const page = await browser.newPage();
  const outside: string[] = [];
  const failed: string[] = [];
  page.on('request', (request) => {
    const url = request.url();
    if (url.startsWith(origin) && !url.startsWith(`${base}/`)) outside.push(url);
  });
  page.on('response', (response) => {
    if (response.url().startsWith(origin) && response.status() >= 400) failed.push(response.url());
  });
  try {
    // the registration form asks whether the name is free
    await page.goto(`${base}/register`);
    const check = page.waitForResponse((r) => r.url().includes('/register/check?'));
    await page.fill('main input[name="username"]', `free_${run}`);
    expect((await check).status()).toBe(200);

    await page.goto(`${base}/login`);
    await page.fill('main input[name="username"]', USER);
    await page.fill('main input[name="password"]', PASSWORD);
    await page.click('main button[type="submit"]');
    await page.waitForURL(`${base}/`);

    // a form sent in place
    await page.goto(`${base}/groups/${group}`);
    await page.fill('#settings input[name="name"]', `Renamed ${run}`);
    await page.click('#settings button[type="submit"]');
    await page.waitForFunction((name) => document.title.includes(name), `Renamed ${run}`);
    expect(page.url()).toBe(`${base}/groups/${group}`);

    // an old link to the map, whose script asks for the positions and loads its images
    const positions = page.waitForResponse((r) => r.url().endsWith(`/map/${group}/coordinates`));
    await page.goto(`${base}/map.aspx?group=${group}`);
    expect(page.url()).toBe(`${base}/map/${group}`);
    expect((await positions).status()).toBe(200);

    expect(outside).toEqual([]);
    expect(failed).toEqual([]);
  } finally {
    await page.close();
  }
});
