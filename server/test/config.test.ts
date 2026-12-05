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

// Settings that may be left out, so that the app starts with no .env to fill in.
import { mkdtempSync, readFileSync, rmSync, statSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { sessionSecret } from '../src/auth/sessionSecret.ts';
import { DEV_DATABASE_URL, legacyExcludedUsers, loadConfig } from '../src/config.ts';

const BASE = { DATABASE_URL: 'postgres://x@127.0.0.1/x_dev' };

describe('the session secret', () => {
  let dir: string;
  afterEach(() => rmSync(dir, { recursive: true, force: true }));

  it('is the configured one when there is one, and then no file is made', () => {
    dir = mkdtempSync(join(tmpdir(), 'ft-secret-'));
    expect(sessionSecret('x'.repeat(40), dir)).toBe('x'.repeat(40));
    expect(() => statSync(join(dir, 'session-secret'))).toThrow();
  });

  it('is made at the first start, kept for the owner alone, and the same at the next', () => {
    dir = mkdtempSync(join(tmpdir(), 'ft-secret-'));
    const data = join(dir, 'data'); // made when missing
    const first = sessionSecret(undefined, data);

    expect(first.length).toBeGreaterThanOrEqual(32);
    expect(readFileSync(join(data, 'session-secret'), 'utf8').trim()).toBe(first);
    expect(statSync(join(data, 'session-secret')).mode & 0o777).toBe(0o600);
    expect(sessionSecret(undefined, data)).toBe(first);
  });

  it('may be left out of the settings', () => {
    expect(loadConfig(BASE).SESSION_SECRET).toBeUndefined();
  });
});

describe('the email settings', () => {
  it('need no contact address without SMTP', () => {
    expect(loadConfig(BASE).MAIL_CONTACT_ADDRESS).toBeUndefined();
  });

  it('need one with SMTP', () => {
    const smtp = { ...BASE, SMTP_HOST: 'smtp.example.com', MAIL_FROM_ADDRESS: 'a@example.com' };
    expect(() => loadConfig(smtp)).toThrow(/MAIL_CONTACT_ADDRESS is required/);
    expect(loadConfig({ ...smtp, MAIL_CONTACT_ADDRESS: 'b@example.com' }).SMTP_HOST).toBe(
      'smtp.example.com',
    );
  });
});

describe('DATABASE_URL', () => {
  it('is the Postgres of docker-compose.yml when unset, outside production', () => {
    expect(loadConfig({}).DATABASE_URL).toBe(DEV_DATABASE_URL);
    expect(loadConfig({ DATABASE_URL: '' }).DATABASE_URL).toBe(DEV_DATABASE_URL);
    expect(loadConfig(BASE).DATABASE_URL).toBe(BASE.DATABASE_URL);
  });

  it('is required in production', () => {
    expect(() => loadConfig({ NODE_ENV: 'production' })).toThrow(/DATABASE_URL is required/);
  });
});

describe('LEGACY_EXCLUDE_USERS', () => {
  it('skips the known duplicate email when unset, so the import needs no .env', () => {
    expect(legacyExcludedUsers(loadConfig(BASE))).toEqual(['zawad20']);
    expect(legacyExcludedUsers(loadConfig({ ...BASE, LEGACY_EXCLUDE_USERS: 'a, b' }))).toEqual([
      'a',
      'b',
    ]);
  });
});

describe('LOG_FORMAT', () => {
  it('is json or readable, and may be left out', () => {
    expect(loadConfig({ ...BASE, LOG_FORMAT: 'readable' }).LOG_FORMAT).toBe('readable');
    expect(loadConfig({ ...BASE, LOG_FORMAT: '' }).LOG_FORMAT).toBeUndefined();
    expect(() => loadConfig({ ...BASE, LOG_FORMAT: 'pretty' })).toThrow(/LOG_FORMAT/);
  });
});

describe('TRUST_PROXY', () => {
  it('trusts nobody when unset', () => {
    expect(loadConfig({ ...BASE, TRUST_PROXY: '' }).TRUST_PROXY).toBeUndefined();
  });

  it('is a list of addresses and ranges', () => {
    expect(loadConfig({ ...BASE, TRUST_PROXY: '127.0.0.1, 10.0.0.0/8' }).TRUST_PROXY).toEqual([
      '127.0.0.1',
      '10.0.0.0/8',
    ]);
  });
});
