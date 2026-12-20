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

import type { IncomingMessage } from 'node:http';
import type { FastifyInstance, FastifyRequest } from 'fastify';

/**
 * The site answers at the root and, at the same time, under `/Tracker`, where the legacy one lived on
 * hosts whose root is another site: the web server in front passes `/Tracker/...` on as it is. Nothing
 * else knows about it: the prefix is taken off a request before the routes see it (`request.url` has
 * none) and put back into the answer's addresses, so views and routes just write `/groups/5`.
 */
const PREFIX = '/Tracker';

/** In any case, as IIS took it. */
const PREFIXED = /^\/tracker(?=[/?]|$)/i;

/** Fastify's `rewriteUrl`. */
export function withoutPrefix(req: IncomingMessage): string {
  const url = req.url ?? '/';
  if (!PREFIXED.test(url)) return url;
  const rest = url.replace(PREFIXED, '');
  return rest.startsWith('/') ? rest : `/${rest}`;
}

const prefixOf = (request: FastifyRequest) => (PREFIXED.test(request.originalUrl) ? PREFIX : '');

/**
 * The attributes that hold an address of ours. Not `value`: what a person typed stays as it is, and
 * the hidden `returnUrl` is one for the server. Quotes in texts are escaped, so only real attributes match.
 */
const ADDRESSES = /(\s(?:href|src|srcset|action|data-confirm-action)=")(?=\/(?!\/))/g;

/**
 * Puts the prefix back. Scripts that make addresses themselves find it in `data-ft-base` on <html>.
 * Register it after the hooks that fill in parts of the page.
 */
export function addPrefixToAnswers(app: FastifyInstance): void {
  app.addHook('onSend', async (request, reply, payload) => {
    const prefix = prefixOf(request);
    if (!prefix) return payload;

    const location = reply.getHeader('location');
    if (typeof location === 'string' && /^\/(?!\/)/.test(location))
      reply.header('location', prefix + location);

    if (
      typeof payload === 'string' &&
      String(reply.getHeader('content-type') ?? '').startsWith('text/html')
    )
      return payload
        .replace(ADDRESSES, `$1${prefix}`)
        .replace('<html ', `<html data-ft-base="${prefix}" `);
    return payload;
  });
}
