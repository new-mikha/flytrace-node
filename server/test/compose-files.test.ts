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

// docker-compose.image.yml (the published image) has the same Postgres as docker-compose.yml (built
// from the source), so that both run the site alike. Compared as text: no YAML parser needed.
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { projectRoot } from '../src/paths.ts';

const read = (file: string) => readFileSync(join(projectRoot(), file), 'utf8');

/** The lines of a service, from `  <name>:` to the next service or top-level key. */
function service(yaml: string, name: string): string[] {
  const lines = yaml.split('\n');
  const start = lines.indexOf(`  ${name}:`);
  if (start < 0) throw new Error(`no service ${name}`);
  const end = lines.findIndex((l, i) => i > start && /^ {0,2}\S/.test(l));
  return lines.slice(start, end < 0 ? undefined : end).filter((l) => l.trim() !== '');
}

/** Leaves out a setting and the list under it, if any. */
function without(lines: string[], key: string): string[] {
  const at = lines.findIndex((l) => l.trim().startsWith(`${key}:`));
  if (at < 0) return lines;
  const indent = lines[at]!.search(/\S/);
  let end = at + 1;
  while (end < lines.length && lines[end]!.search(/\S/) > indent) end++;
  return [...lines.slice(0, at), ...lines.slice(end)];
}

describe('the compose files', () => {
  it('have the same db service, but for the dev container name and published port', () => {
    const dev = without(
      without(service(read('docker-compose.yml'), 'db'), 'container_name'),
      'ports',
    );
    expect(service(read('docker-compose.image.yml'), 'db')).toEqual(dev);
  });
});
