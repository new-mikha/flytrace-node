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

import { sha256 } from './tokens.ts';

/** How many links one name or email may ask for, and in how long. */
export const LINK_REQUESTS = { limit: 5, windowMs: 20 * 60_000 };

export type LinkRequestAnswer = { ok: true } | { ok: false; retryAfterMs: number };

/**
 * Counts the requests for an emailed link (a password link, a confirmation link) by what was typed,
 * not by the account, so the answer is the same whether the account exists or not: a sixth in 20
 * minutes is refused for a name nobody has, too. Anybody can ask for these by typing a name, so this
 * is what keeps a stranger from flooding somebody's inbox (the user name and the email address count
 * apart: ten at most). In memory, so a restart forgets them (one app process); only a hash of what
 * was typed is kept, since people paste passwords into that field.
 */
export class LinkRequestLimiter {
  private readonly seen = new Map<string, number[]>();
  private sweptAt = 0;

  constructor(
    private readonly limit = LINK_REQUESTS.limit,
    private readonly windowMs = LINK_REQUESTS.windowMs,
    private readonly now: () => number = Date.now,
  ) {}

  /** Counts this request if it is allowed. */
  take(kind: string, typed: string): LinkRequestAnswer {
    const now = this.now();
    this.sweep(now);
    const key = sha256(`${kind}\0${typed.trim().toLowerCase()}`);
    const times = (this.seen.get(key) ?? []).filter((t) => t > now - this.windowMs);
    if (times.length >= this.limit) {
      this.seen.set(key, times);
      return { ok: false, retryAfterMs: times[0]! + this.windowMs - now };
    }
    times.push(now);
    this.seen.set(key, times);
    return { ok: true };
  }

  // Forgets what is older than the window, once per window.
  private sweep(now: number): void {
    if (now - this.sweptAt < this.windowMs) return;
    this.sweptAt = now;
    for (const [key, times] of this.seen)
      if (times.at(-1)! <= now - this.windowMs) this.seen.delete(key);
  }
}
