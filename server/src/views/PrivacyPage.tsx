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

import type { CurrentUser } from '../auth/service.ts';
import { Layout } from './Layout.tsx';

/**
 * The privacy policy: the text comes from the site's own file (PRIVACY_PAGE_FILE), written by
 * whoever runs it, so it is put in as it is.
 */
export function PrivacyPage({
  user,
  path,
  html,
}: {
  user: CurrentUser | null;
  path: string;
  html: string;
}) {
  return (
    <Layout title="Privacy policy" user={user} path={path} card="medium">
      <div dangerouslySetInnerHTML={{ __html: html }} />
    </Layout>
  );
}
