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

// A proxy in TRUST_PROXY that sends no X-Forwarded-For: the visitor is unknown, so an alert, and
// ten times the rate limit (its visitors all share its address).
import type { FastifyInstance } from 'fastify';
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { buildApp } from '../src/app.ts';
import { trustedProxyCheck } from '../src/clientAddress.ts';
import { loadConfig } from '../src/config.ts';
import { createPool } from '../src/db.ts';
import { limitPerMinute } from '../src/routes/util.ts';

const PROXY = '10.77.0.1';

let app: FastifyInstance;

beforeAll(async () => {
  const config = { ...loadConfig(), SMTP_HOST: undefined, TRUST_PROXY: [PROXY, '172.30.0.10'] };
  app = await buildApp(config, createPool(config.DATABASE_URL));
  app.get('/__test/limited', { config: limitPerMinute(2) }, async () => 'ok');
});

afterEach(() => {
  vi.restoreAllMocks();
});

afterAll(async () => {
  await app.close();
});

/** Requests until the first 429; how many got through. */
async function allowed(request: { remoteAddress: string; headers?: Record<string, string> }) {
  for (let n = 0; n < 100; n++) {
    const res = await app.inject({ method: 'GET', url: '/__test/limited?q=secret', ...request });
    if (res.statusCode === 429) return n;
    expect(res.statusCode).toBe(200);
  }
  return 100;
}

describe('a trusted proxy that names no visitor', () => {
  it('gets ten times the limit, and an alert with the path but not the query', async () => {
    const throttle = vi.spyOn(app.alerts, 'throttle');
    expect(await allowed({ remoteAddress: PROXY })).toBe(20);
    expect(throttle).toHaveBeenCalledWith(
      'proxy-no-forwarded-for',
      `${PROXY} sent no X-Forwarded-For: GET /__test/limited`,
    );
  });

  it('raises no alert for the files of a page', async () => {
    const throttle = vi.spyOn(app.alerts, 'throttle');
    for (const url of ['/assets/js/app.js?v=1', '/vendor/jquery/jquery.min.js']) {
      const res = await app.inject({ method: 'GET', url, remoteAddress: PROXY });
      expect(res.statusCode).toBe(200);
    }
    expect(throttle).not.toHaveBeenCalled();
  });

  it('is unknown also behind Caddy, which adds only the proxy to the header', async () => {
    const throttle = vi.spyOn(app.alerts, 'throttle');
    const res = await app.inject({
      method: 'GET',
      url: '/',
      remoteAddress: '172.30.0.10',
      headers: { 'x-forwarded-for': PROXY },
    });
    expect(res.statusCode).toBe(200);
    expect(throttle).toHaveBeenCalledWith(
      'proxy-no-forwarded-for',
      `${PROXY} sent no X-Forwarded-For: GET /`,
    );
  });
});

describe('a known visitor', () => {
  it('through the proxy keeps the normal limit, and no alert', async () => {
    const throttle = vi.spyOn(app.alerts, 'throttle');
    const headers = { 'x-forwarded-for': '198.51.100.20' };
    expect(await allowed({ remoteAddress: PROXY, headers })).toBe(2);
    expect(throttle).not.toHaveBeenCalled();
  });

  it('coming straight in keeps the normal limit, whatever header it sends', async () => {
    const throttle = vi.spyOn(app.alerts, 'throttle');
    const headers = { 'x-forwarded-for': PROXY };
    expect(await allowed({ remoteAddress: '198.51.100.30', headers })).toBe(2);
    expect(throttle).not.toHaveBeenCalled();
  });
});

describe('trustedProxyCheck', () => {
  it('trusts nothing when TRUST_PROXY is unset, and matches ranges', () => {
    expect(trustedProxyCheck(undefined)('127.0.0.1')).toBe(false);
    const check = trustedProxyCheck(['172.30.0.0/24', '203.0.113.1']);
    expect(check('172.30.0.7')).toBe(true);
    expect(check('203.0.113.1')).toBe(true);
    expect(check('198.51.100.1')).toBe(false);
  });
});
