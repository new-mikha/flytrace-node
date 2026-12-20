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

// Fetches the tables of the old site's database (its `migration.aspx`), as dump-all-tables.sh does,
// for `import-legacy.ts --from-legacy`: straight into memory, so no copy of them is left on disk.
// The key is part of the address, so neither the address nor a fetch error (which may hold it) is
// ever shown: only the table and what went wrong.

const DUMP_URL = 'https://spot.flytrace.com/Tracker/migration.aspx';
const TIMEOUT_MS = 120_000; // per table; the largest are a few MB

export class LegacyDumpError extends Error {}

export async function fetchLegacyTables(
  tables: readonly string[],
  key: string | undefined,
  log: (line: string) => void = console.log,
  fetchImpl: typeof fetch = fetch,
): Promise<Map<string, Buffer>> {
  if (!key) throw new LegacyDumpError("Set FLYTRACE_DUMP_API_KEY (the old site's dump key).");
  const result = new Map<string, Buffer>();
  for (const table of tables) {
    const url = `${DUMP_URL}?${new URLSearchParams({ appKey: key, table })}`;
    let response: Response;
    let body: Buffer;
    try {
      response = await fetchImpl(url, { signal: AbortSignal.timeout(TIMEOUT_MS) });
      body = Buffer.from(await response.arrayBuffer());
    } catch (err) {
      const reason =
        err instanceof Error && err.name === 'TimeoutError'
          ? `no answer in ${TIMEOUT_MS / 1000} s`
          : (codeOf(err) ?? 'no connection');
      throw new LegacyDumpError(`Could not get ${table} from the old site: ${reason}.`);
    }
    if (!response.ok)
      throw new LegacyDumpError(
        `Could not get ${table} from the old site: it answered ${response.status}` +
          (response.status === 403 || response.status === 401 ? ' (a wrong key?).' : '.'),
      );
    result.set(table, body);
    log(`fetched ${table.padEnd(21)} ${String(body.length).padStart(9)} bytes`);
  }
  return result;
}

/** A network error's code (ENOTFOUND, ECONNRESET, ...), never its message, which may hold the address. */
function codeOf(err: unknown): string | undefined {
  const cause = err instanceof Error ? (err.cause as { code?: unknown } | undefined) : undefined;
  const code = cause?.code ?? (err as { code?: unknown } | undefined)?.code;
  return typeof code === 'string' && /^[A-Z_]+$/.test(code) ? code : undefined;
}
