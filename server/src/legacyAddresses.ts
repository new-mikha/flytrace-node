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

/** Where the pages of the legacy site went (docs/legacy-urls.md has the reasons). */
const PAGES: Record<string, string> = {
  '/login.aspx': '/login',
  '/register.aspx': '/register',
  '/restorepassword.aspx': '/forgot-password',
  '/verification.aspx': '/login',
  '/profile.aspx': '/settings',
  '/privacy-policy.htm': '/privacy',
  '/administration/manageusers.aspx': '/admin',
  '/administration/userinformation.aspx': '/admin',
  '/administration/currenttrackers.aspx': '/admin/trackers',
};

/** The ones with an id, which is still the same: the parameter that holds it, and the new address. */
const PAGES_WITH_ID: Record<string, { param: string; to: (id: string) => string }> = {
  '/map.aspx': { param: 'group', to: (id) => `/map/${id}` },
  '/managegroup.aspx': { param: 'group', to: (id) => `/groups/${id}` },
  '/manageevent.aspx': { param: 'event', to: (id) => `/events/${id}` },
  '/managewaypoints.aspx': { param: 'event', to: (id) => `/events/${id}/waypoints` },
};

/**
 * The new address of a legacy one (without `/Tracker`), or null when it is not one. Paths and
 * parameter names in any case, as IIS took them; a legacy page that is gone goes to the home page.
 */
export function newAddress(url: string): string | null {
  const [rawPath = '', query = ''] = url.split('?', 2);
  const path = rawPath.toLowerCase().replace(/\/+$/, '');
  if (!/\.(aspx|html?)$|^\/(help|administration)(\/|$)/.test(path)) return null;

  const page = PAGES_WITH_ID[path];
  if (!page) return PAGES[path] ?? '/';

  const params = new URLSearchParams(query);
  const name = [...params.keys()].find((key) => key.toLowerCase() === page.param);
  const id = name === undefined ? '' : params.get(name)!.trim();
  if (!/^\d{1,10}$/.test(id)) return '/';
  if (path !== '/map.aspx') return page.to(id);
  // The map's script reads the others (defcoordformat, useautoupdate):
  params.delete(name!);
  return page.to(id) + (params.size > 0 ? `?${params}` : '');
}
