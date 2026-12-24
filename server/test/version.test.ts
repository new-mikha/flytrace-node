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

// The version: 2.0 from package.json, the build and commit from the image; in the footer.
import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { FastifyInstance } from 'fastify';
import { afterAll, describe, expect, it } from 'vitest';
import { buildApp } from '../src/app.ts';
import { type Config, loadConfig } from '../src/config.ts';
import { createPool } from '../src/db.ts';
import { appVersion } from '../src/version.ts';

const apps: FastifyInstance[] = [];
async function appWith(settings: Partial<Config>): Promise<FastifyInstance> {
  const config = loadConfig();
  const built = await buildApp({ ...config, ...settings }, createPool(config.DATABASE_URL));
  apps.push(built);
  return built;
}
afterAll(async () => {
  for (const each of apps) await each.close();
});

function rootWith(version: string): string {
  const dir = mkdtempSync(join(tmpdir(), 'ft-version-'));
  writeFileSync(join(dir, 'package.json'), JSON.stringify({ version }));
  return dir;
}

describe('appVersion', () => {
  it('is major.minor from package.json, then the build, then + the commit', () => {
    const root = rootWith('2.0.0');
    expect(appVersion({ APP_BUILD: '57', APP_COMMIT: '538789a' }, root)).toBe('2.0.57+538789a');
    expect(appVersion({ APP_BUILD: '57', APP_COMMIT: undefined }, root)).toBe('2.0.57');
    expect(appVersion({ APP_BUILD: '3', APP_COMMIT: 'abc1234' }, rootWith('3.1.9'))).toBe(
      '3.1.3+abc1234',
    );
  });

  it('says dev when not built by the workflow', () => {
    expect(appVersion({ APP_BUILD: undefined, APP_COMMIT: '538789a' }, rootWith('2.0.0'))).toBe(
      '2.0.dev',
    );
  });

  it('takes this repository package.json', () => {
    expect(appVersion({ APP_BUILD: undefined, APP_COMMIT: undefined })).toMatch(/^\d+\.\d+\.dev$/);
  });

  it('refuses a build or commit that is not one', () => {
    expect(loadConfig({ APP_BUILD: '57', APP_COMMIT: '538789a' })).toMatchObject({
      APP_BUILD: '57',
      APP_COMMIT: '538789a',
    });
    expect(loadConfig({ APP_BUILD: '', APP_COMMIT: '' }).APP_BUILD).toBeUndefined();
    expect(() => loadConfig({ APP_BUILD: 'x1' })).toThrow(/APP_BUILD/);
    expect(() => loadConfig({ APP_COMMIT: '<b>' })).toThrow(/APP_COMMIT/);
  });
});

describe('the footer', () => {
  it('shows the version on every page', async () => {
    const app = await appWith({ APP_BUILD: '57', APP_COMMIT: '538789a' });
    for (const url of ['/', '/login', '/no-such-page']) {
      const res = await app.inject({ url, headers: { accept: 'text/html' } });
      expect(res.body).toContain('<span class="ft-version">v2.0.57+538789a</span>');
      expect(res.body).not.toContain('>ft-version<');
    }
  });

  it('shows dev on a local build', async () => {
    const app = await appWith({ APP_BUILD: undefined, APP_COMMIT: undefined });
    const res = await app.inject({ url: '/login', headers: { accept: 'text/html' } });
    expect(res.body).toMatch(/<span class="ft-version">v\d+\.\d+\.dev<\/span>/);
  });
});
