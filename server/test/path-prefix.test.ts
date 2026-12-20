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

// The site under /Tracker and at the root at once (src/pathPrefix.ts): every page is followed from link
// to link both ways, so an address that loses the prefix, or gets one at the root, shows up here.
import type { FastifyInstance } from 'fastify';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { buildApp } from '../src/app.ts';
import { hashPassword } from '../src/auth/password.ts';
import { loadConfig } from '../src/config.ts';
import { createPool, type Pool } from '../src/db.ts';

const USER = `__test_prefix_${Math.random().toString(36).slice(2, 8)}`;
const PASSWORD = 'correct horse';

let app: FastifyInstance;
let pool: Pool;
let group: number;
let event: number;
let ipCounter = 1;

beforeAll(async () => {
  const config = { ...loadConfig(), SMTP_HOST: undefined };
  pool = createPool(config.DATABASE_URL);
  app = await buildApp(config, pool);
  const id = async (sql: string, values: unknown[]) =>
    (await pool.query<{ id: number }>(sql, values)).rows[0]!.id;
  const user = await id(
    'INSERT INTO users (username, password_hash) VALUES ($1, $2) RETURNING id',
    [USER, await hashPassword(PASSWORD)],
  );
  await pool.query(
    `INSERT INTO user_roles (user_id, role_id) SELECT $1, id FROM roles WHERE name = 'Admins'`,
    [user],
  );
  await pool.query(
    'INSERT INTO user_profiles (user_id, is_simple_events_model) VALUES ($1, false)',
    [user],
  );
  event = await id(`INSERT INTO events (user_id, name) VALUES ($1, '/event') RETURNING id`, [user]);
  await pool.query(
    `INSERT INTO waypoints (event_id, name, lat, lon, alt) VALUES ($1, 'ONE', 1, 2, 3)`,
    [event],
  );
  group = await id(`INSERT INTO groups (name, user_id) VALUES ('/group', $1) RETURNING id`, [user]);
  await pool.query(
    `INSERT INTO group_trackers (group_id, name, tracker_type, foreign_id, is_on)
     VALUES ($1, 'Anna', 'S', 'test-feed-of-twenty-chars-1', true)`,
    [group],
  );
});

afterAll(async () => {
  await pool.query('DELETE FROM users WHERE username = $1', [USER]);
  await app.close();
});

/** Logs in through the form at `base`; a GET with that session, from an address of its own. */
async function visitor(base: string, login: boolean) {
  const remoteAddress = `10.78.0.${ipCounter++}`;
  const cookies: Record<string, string> = {};
  if (login) {
    const res = await app.inject({
      method: 'POST',
      url: `${base}/login`,
      remoteAddress,
      headers: { 'content-type': 'application/x-www-form-urlencoded' },
      payload: new URLSearchParams({
        username: USER,
        password: PASSWORD,
        returnUrl: '/',
      }).toString(),
    });
    expect(res.headers.location).toBe(`${base}/`);
    cookies['flytrace.sid'] = res.cookies.find((c) => c.name === 'flytrace.sid')!.value;
  }
  return (url: string) =>
    app.inject({ url, remoteAddress, cookies, headers: { accept: 'text/html' } });
}

/** The pages reached from the home page by links, and every address of ours in them. */
async function crawl(base: string, login: boolean) {
  const get = await visitor(base, login);
  const todo = [`${base}/`, `${base}/map/${group}`];
  const seen = new Set(todo);
  const wrong: string[] = [];
  for (let url = todo.shift(); url !== undefined; url = todo.shift()) {
    const res = await get(url);
    // "Contact us" of the menu has no page yet
    if (res.statusCode >= 400 && url !== `${base}/contact`) wrong.push(`${url}: ${res.statusCode}`);
    const found = res.headers.location ? [['location', res.headers.location]] : [];
    if (String(res.headers['content-type']).startsWith('text/html'))
      // any attribute but the fields' values, so a new one with an address is noticed too
      for (const [, name, value] of res.body.matchAll(/\s([a-z-]+)="(\/[^"]*)"/g))
        if (name !== 'value' && name !== 'data-ft-base') found.push([name!, value!]);
    for (const [name, value] of found) {
      const address = value!.replaceAll('&amp;', '&');
      if (base ? !address.startsWith(`${base}/`) : /^\/tracker/i.test(address)) {
        // names in this test start with a slash, to see that texts are left alone
        if (!/^\/(event|group)$/.test(address)) wrong.push(`${url}: ${name}=${address}`);
        continue;
      }
      if (['href', 'src', 'srcset', 'location'].includes(name!) && !seen.has(address)) {
        seen.add(address);
        todo.push(address);
      }
    }
  }
  return { seen: [...seen].map((url) => url.slice(base.length)).sort(), wrong };
}

describe('every page, followed link by link', () => {
  it('stays under /Tracker, and is the same site as at the root', { timeout: 60_000 }, async () => {
    for (const login of [false, true]) {
      const root = await crawl('', login);
      const prefixed = await crawl('/Tracker', login);
      expect(root.wrong).toEqual([]);
      expect(prefixed.wrong).toEqual([]);
      expect(prefixed.seen).toEqual(root.seen);
      if (login)
        expect(prefixed.seen).toEqual(
          expect.arrayContaining([
            `/groups/${group}`,
            `/events/${event}`,
            `/events/${event}/waypoints`,
            '/account/password',
            '/admin/trackers',
            '/assets/css/flytrace.css',
          ]),
        );
    }
  });
});

describe('the prefix', () => {
  it.each(['/Tracker', '/tracker/', '/TRACKER?a=1'])('is taken in any case: %s', async (url) => {
    const res = await app.inject({ url });
    expect(res.statusCode).toBe(200);
    expect(res.body).toContain('href="/Tracker/assets/css/flytrace.css"');
    expect(res.body).toContain('data-ft-base="/Tracker"');
  });

  it('is only a whole part of the path', async () => {
    expect((await app.inject({ url: '/Trackers' })).statusCode).toBe(404);
  });

  it('leaves the root alone', async () => {
    const res = await app.inject({ url: '/' });
    expect(res.body).not.toContain('data-ft-base');
    expect(res.body).not.toContain('/Tracker/');
  });

  it('comes back after a login that was asked for on the way', async () => {
    const asked = await app.inject({ url: `/Tracker/groups/${group}` });
    expect(asked.headers.location).toBe(
      `/Tracker/login?returnUrl=${encodeURIComponent(`/groups/${group}`)}`,
    );
    const res = await app.inject({
      method: 'POST',
      url: '/Tracker/login',
      remoteAddress: '10.78.1.1',
      headers: { 'content-type': 'application/x-www-form-urlencoded' },
      payload: new URLSearchParams({
        username: USER,
        password: PASSWORD,
        returnUrl: `/groups/${group}`,
      }).toString(),
    });
    expect(res.headers.location).toBe(`/Tracker/groups/${group}`);
  });

  it('never makes a redirect to another site', async () => {
    const res = await app.inject({ url: '/Tracker/theme?set=dark&returnUrl=//example.com/' });
    expect(res.headers.location).toBe('/Tracker/');
  });
});

describe('the legacy addresses', () => {
  it.each([
    ['/Tracker/map.aspx?group=5', '/Tracker/map/5'],
    ['/tracker/Map.aspx?Group=5&useautoupdate=1', '/Tracker/map/5?useautoupdate=1'],
    ['/Tracker/map.aspx/?group=5', '/Tracker/map/5'],
    ['/Tracker/map.aspx', '/Tracker/'],
    ['/Tracker/map.aspx?group=//example.com', '/Tracker/'],
    ['/Tracker/default.aspx', '/Tracker/'],
    ['/Tracker/manageGroup.aspx?group=7', '/Tracker/groups/7'],
    ['/Tracker/manageEvent.aspx?event=7', '/Tracker/events/7'],
    ['/Tracker/manageWaypoints.aspx?event=7', '/Tracker/events/7/waypoints'],
    ['/Tracker/login.aspx?ReturnUrl=%2fTracker%2fprofile.aspx', '/Tracker/login'],
    ['/Tracker/register.aspx', '/Tracker/register'],
    ['/Tracker/restorePassword.aspx', '/Tracker/forgot-password'],
    ['/Tracker/verification.aspx?ID=abc', '/Tracker/login'],
    ['/Tracker/profile.aspx', '/Tracker/settings'],
    ['/Tracker/privacy-policy.htm', '/Tracker/privacy'],
    ['/Tracker/Administration/manageUsers.aspx', '/Tracker/admin'],
    ['/Tracker/Administration/userInformation.aspx?user=x', '/Tracker/admin'],
    ['/Tracker/Administration/currentTrackers.aspx', '/Tracker/admin/trackers'],
    ['/Tracker/help/eventshelp.htm', '/Tracker/'],
    ['/Tracker/unauthorizedAccess.aspx', '/Tracker/'],
    ['/map.aspx?group=5', '/map/5'],
  ])('%s goes to %s', async (url, location) => {
    const res = await app.inject({ url });
    expect(res.statusCode).toBe(301);
    expect(res.headers.location).toBe(location);
  });

  it('are only looked for in a GET', async () => {
    expect((await app.inject({ method: 'POST', url: '/Tracker/map.aspx' })).statusCode).toBe(404);
  });
});
