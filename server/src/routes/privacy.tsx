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

import type { FastifyInstance } from 'fastify';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import type { Config } from '../config.ts';
import { projectRoot } from '../paths.ts';
import { PrivacyPage } from '../views/PrivacyPage.tsx';
import { sendHtml } from '../views/render.tsx';

/**
 * The privacy policy, from PRIVACY_PAGE_FILE: each site writes its own, since it depends on where
 * and how the site is run. Read once, at startup, so that a missing file stops the app at once
 * rather than on the first visit. No setting, no page (and `app.ts` drops the footer's link).
 */
export async function privacyRoutes(app: FastifyInstance, config: Config): Promise<void> {
  if (!config.PRIVACY_PAGE_FILE) return;
  const file = resolve(projectRoot(), config.PRIVACY_PAGE_FILE);
  let html: string;
  try {
    html = readFileSync(file, 'utf8');
  } catch (err) {
    throw new Error(`PRIVACY_PAGE_FILE: cannot read ${file}: ${(err as Error).message}`);
  }
  app.get('/privacy', (request, reply) =>
    sendHtml(reply, <PrivacyPage user={request.user ?? null} path="/privacy" html={html} />),
  );
}
