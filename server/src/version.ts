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

import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import type { Config } from './config.ts';
import { projectRoot } from './paths.ts';

/**
 * The site's version, `2.0.<build>+<commit>`: the major and minor numbers from package.json (changed
 * by hand, in a commit), the build number and the short commit from the image (APP_BUILD and
 * APP_COMMIT, which the deploy workflow passes to the build). Built anywhere else: `2.0.dev`, so a
 * local build is never taken for a deployed one.
 */
export function appVersion(
  config: Pick<Config, 'APP_BUILD' | 'APP_COMMIT'>,
  root = projectRoot(),
): string {
  const { version } = JSON.parse(readFileSync(join(root, 'package.json'), 'utf8')) as {
    version: string;
  };
  const majorMinor = version.split('.').slice(0, 2).join('.');
  if (!config.APP_BUILD) return `${majorMinor}.dev`;
  return `${majorMinor}.${config.APP_BUILD}${config.APP_COMMIT ? `+${config.APP_COMMIT}` : ''}`;
}
