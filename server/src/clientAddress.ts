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

import proxyAddr from '@fastify/proxy-addr';

/**
 * Tells whether an address is one of the proxies of `TRUST_PROXY`, with the matcher Fastify itself
 * uses for `request.ip`. When `request.ip` is a trusted proxy, Fastify found no untrusted address
 * in X-Forwarded-For: the proxy did not say who its visitor was. Unset: nothing is trusted.
 */
export function trustedProxyCheck(trustProxy: string[] | undefined): (ip: string) => boolean {
  if (!trustProxy?.length) return () => false;
  const trusted = proxyAddr.compile(trustProxy);
  return (ip) => trusted(ip, 0);
}
