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

// LinkRequestLimiter: 5 emailed links in 20 minutes for each name or email typed.
import { describe, expect, it } from 'vitest';
import { LinkRequestLimiter } from '../src/auth/linkRequestLimiter.ts';

const MIN = 60_000;

function limiter() {
  let now = 1_000_000;
  const l = new LinkRequestLimiter(5, 20 * MIN, () => now);
  return { l, at: (ms: number) => (now = 1_000_000 + ms) };
}

describe('LinkRequestLimiter', () => {
  it('allows five in 20 minutes, then says how long to wait', () => {
    const { l, at } = limiter();
    for (let k = 0; k < 5; k++) {
      at(k * MIN);
      expect(l.take('password', 'mikha')).toEqual({ ok: true });
    }
    at(5 * MIN);
    expect(l.take('password', 'mikha')).toEqual({ ok: false, retryAfterMs: 15 * MIN });
    at(20 * MIN - 1);
    expect(l.take('password', 'mikha').ok).toBe(false);
    // the first one is 20 minutes old: one more is allowed
    at(20 * MIN);
    expect(l.take('password', 'mikha')).toEqual({ ok: true });
    expect(l.take('password', 'mikha').ok).toBe(false);
  });

  it('refused requests do not count', () => {
    const { l, at } = limiter();
    for (let k = 0; k < 5; k++) l.take('password', 'mikha');
    for (let k = 1; k <= 30; k++) {
      at(k * 1000);
      expect(l.take('password', 'mikha').ok).toBe(false);
    }
    at(20 * MIN);
    expect(l.take('password', 'mikha').ok).toBe(true);
  });

  it('ignores case and spaces, and keeps kinds and typed texts apart', () => {
    const { l } = limiter();
    for (let k = 0; k < 5; k++) l.take('password', 'Mikha');
    expect(l.take('password', '  mikha ').ok).toBe(false);
    expect(l.take('confirm', 'mikha').ok).toBe(true);
    expect(l.take('password', 'mikha@example.com').ok).toBe(true);
  });

  it('forgets old entries', () => {
    const { l, at } = limiter();
    l.take('password', 'a');
    at(41 * MIN); // a sweep, once per window, drops what is past it
    l.take('password', 'b');
    expect((l as unknown as { seen: Map<string, number[]> }).seen.size).toBe(1);
  });
});
