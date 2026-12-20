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

// Fetching the old site's tables for the import (db/legacy/legacyDump.ts): the key is in the
// address, so whatever goes wrong, it must not appear in anything shown.
import { describe, expect, it } from 'vitest';
import { fetchLegacyTables, LegacyDumpError } from '../../db/legacy/legacyDump.ts';

const KEY = 'sEcReT-key/with&odd=chars';
const TABLES = ['aspnet_Users', 'Group'];

const fake = (answer: (url: URL) => Response | Promise<Response>) => {
  const asked: URL[] = [];
  const impl = (async (input: string | URL | Request) => {
    const url = new URL(String(input));
    asked.push(url);
    return answer(url);
  }) as typeof fetch;
  return { asked, impl };
};

/** What would be shown of a failure: the message and the stack. */
async function shown(promise: Promise<unknown>): Promise<string> {
  try {
    await promise;
  } catch (err) {
    expect(err).toBeInstanceOf(LegacyDumpError);
    return `${(err as Error).message}\n${(err as Error).stack}`;
  }
  throw new Error('it did not fail');
}

describe('fetching the legacy tables', () => {
  it('asks for each table with the key, and keeps what came back', async () => {
    const lines: string[] = [];
    const { asked, impl } = fake((url) => new Response(`csv of ${url.searchParams.get('table')}`));
    const tables = await fetchLegacyTables(TABLES, KEY, (l) => lines.push(l), impl);

    expect(
      asked.map((u) => [u.hostname, u.searchParams.get('appKey'), u.searchParams.get('table')]),
    ).toEqual([
      ['spot.flytrace.com', KEY, 'aspnet_Users'],
      ['spot.flytrace.com', KEY, 'Group'],
    ]);
    expect(tables.get('Group')!.toString()).toBe('csv of Group');
    expect(lines.join('\n')).not.toContain(KEY);
  });

  it('refuses to start without a key', async () => {
    expect(await shown(fetchLegacyTables(TABLES, undefined))).toContain('FLYTRACE_DUMP_API_KEY');
  });

  it.each([
    ['a refusal', () => new Response('denied', { status: 403 }), 'answered 403 (a wrong key?)'],
    ['a server error', () => new Response('oops', { status: 500 }), 'answered 500'],
    [
      'no connection, with the address in the error',
      () => {
        throw new TypeError(`fetch failed for https://x/?appKey=${KEY}`, {
          cause: Object.assign(new Error(`getaddrinfo ENOTFOUND ${KEY}`), { code: 'ENOTFOUND' }),
        });
      },
      'ENOTFOUND',
    ],
    [
      'a timeout',
      () => {
        throw new DOMException(`timed out: ${KEY}`, 'TimeoutError');
      },
      'no answer in 120 s',
    ],
  ])('says which table and why for %s, never the key', async (_, answer, reason) => {
    const { impl } = fake(answer);
    const text = await shown(fetchLegacyTables(TABLES, KEY, () => {}, impl));
    expect(text).toContain(`Could not get aspnet_Users from the old site: `);
    expect(text).toContain(reason);
    expect(text).not.toContain(KEY);
    expect(text).not.toContain('appKey');
  });
});
