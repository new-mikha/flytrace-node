# Old addresses and where they go

The legacy site lived under `/Tracker/` (ASP.NET on IIS; the site's own links use the capital `T`, and `/tracker/` works
too), on three host names that all served it: `flytrace.com`,
`www.flytrace.com` and `spot.flytrace.com` (checked on 5 Dec 2026; plain `http://` went to `https://www.`). The
root `/` of those hosts is an umbrella page that is not part of this app and is not served by it: only the
addresses under `/Tracker/` are this site's (the umbrella page itself links to it through `spot.flytrace.com`). The
new addresses below are relative to wherever the new site is served: under `/Tracker/` they keep it (`/Tracker/map/5`). The tracker's links are out in the world:
above all the map links that group owners have shared, in messages, forum posts and bookmarks. When the domain
points at the new site, the web server in front passes `/Tracker/...` on as it is, and the app redirects them
(`server/src/legacyAddresses.ts`); this page says where to.

Group, event and tracker ids were kept by the import, so an old id is the new id.

## Matching

- **On all three host names**, wherever they point at the new site.
- **Paths and parameter names in any case**, with or without the trailing slash. IIS and ASP.NET ignore case: `/Tracker/map.aspx?group=5` is the
  form the site wrote, but `/tracker/map.aspx?group=5` and `/Tracker/Map.aspx?Group=5` work as well, and links
  typed by hand are in circulation.
- **Permanent redirects** (301) for the pages below, so bookmarks and search engines move over.
- **Keep the other query parameters** on the map: the map script still reads `defcoordformat` and `useautoupdate`.
- An id that does not exist any more needs no special case: the new pages handle it (`/map/<id>` goes to the home
  page).

## The list

| Old address (under `/Tracker/`) | New address | Notes |
| --- | --- | --- |
| `map.aspx?group=<id>` | `/map/<id>` | The one that matters most. Keep the other parameters. |
| the folder itself (`/Tracker`, `/Tracker/`), `default.aspx` | `/` | |
| `manageGroup.aspx?group=<id>` | `/groups/<id>` | |
| `manageEvent.aspx?event=<id>` | `/events/<id>` | |
| `manageWaypoints.aspx?event=<id>` | `/events/<id>/waypoints` | |
| `login.aspx` | `/login` | `ReturnUrl` is dropped: it holds old addresses. |
| `register.aspx` | `/register` | |
| `restorePassword.aspx` | `/forgot-password` | |
| `verification.aspx?ID=...` | `/login` | Old confirmation links cannot be honoured (new tokens); logging in offers a new link when one is needed. |
| `profile.aspx` | `/settings` | |
| `privacy-policy.htm` | `/privacy` | |
| `Administration/manageUsers.aspx`, `Administration/userInformation.aspx?user=...` | `/admin` | The old user key was a GUID, not the new id. |
| `Administration/currentTrackers.aspx` | `/admin/trackers` | |
| `help/*` | `/` | The help pages are not ported. |
| any other `.aspx`, `.htm` or `Administration/*` | `/` | `unauthorizedAccess.aspx`, `facelift.aspx`, `Administration/LogConfig.aspx`, ... |

`Service/TrackerService.asmx` (the old map's data requests) needs no redirect: a map page still open from the old
site fails its next request, and reloading it lands on the new map through the first line above.
