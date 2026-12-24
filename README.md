# Flytrace (Node + Postgres rewrite)

A rewrite of Flytrace on Node, TypeScript and Postgres. The original Flytrace (https://github.com/new-mikha/flytrace)
is an ASP.NET WebForms app, running at https://www.flytrace.com/tracker.

This app shows the satellite trackers of a group of people (SPOT messengers and Garmin inReach devices,
carried by paraglider and hang glider pilots, hikers, sailors) live on one Google map, with their tracks of the
last hours and their messages. A group's owner adds the trackers, then shares the link of the map, which anyone
can open with no account. An owner can also load waypoints and set a task (a route of turnpoints, drawn on the
map), for a competition or a day out. Positions and tracks are never stored: they are asked from SPOT and Garmin
while somebody watches the map.

## Quick start

The app can be started and/or built from sources in a few different ways, from simple to more
involved. In each case the first account registered on an empty database becomes the site's admin.

### Docker image pull

Needs only Docker with Compose, and no copy of the project: one command fetches the compose file and runs the
published image ([`mikha/flytrace`](https://hub.docker.com/r/mikha/flytrace) on Docker Hub, amd64 and arm64) with
Postgres 16:

```sh
curl -fsSL https://raw.githubusercontent.com/new-mikha/flytrace-node/main/docker-compose.image.yml | docker compose -f - up -d --wait
# The app should be available at http://127.0.0.1:3000 then
```

Then open http://127.0.0.1:3000 and register: the first account is the admin. The app creates its tables at the
start.

- The file is `docker-compose.image.yml` in this repository. Its project is named `flytrace`, so these work from any
  folder: `docker compose -p flytrace logs app` (the log; until SMTP is set up, emails go there, links included),
  `docker compose -p flytrace down` (stops it; the data stays in Docker volumes, `down -v` deletes them too).
- A newer image: the same command with `--pull always` at the end.
- To change settings, download the file, put a `docker-compose.override.yml` next to it as in the section below, and
  run `docker compose -f docker-compose.image.yml -f docker-compose.override.yml up -d --wait` (with `-f`, Compose
  does not pick up the override by itself).

### Building & starting everything inside Docker

Needs only Docker with Compose (Docker Desktop has both). Check out the project, then:

```sh
docker compose up -d --wait
# The app should be available at http://127.0.0.1:3000 then
```

The first start builds the app's image (a minute or two), then starts Postgres and the app, which creates its
tables. `--wait` returns once the app answers. Open the link and register: the first account is the admin.

- `docker compose down` stops it all; the data stays in Docker volumes (`down -v` deletes them too).
- `docker compose up -d --build`: after a change to the code, or a `git pull`. Without `--build`, `up` starts the
  image it built before, even after a `docker compose down`, so the old code would run. The tables are updated at the
  start.
- To change or add settings (see below and `.env.example`), make a `docker-compose.override.yml` next to it
  (gitignored), which Compose merges in by itself, then `docker compose up -d`:

  ```yaml
  services:
    app:
      ports: !override # replaces the port, instead of adding one
        - '127.0.0.1:3001:3000'
      environment:
        SMTP_HOST: smtp.example.com
        # ...
  ```

  A path in a setting, such as `PRIVACY_PAGE_FILE`, is read inside the container: mount the file with
  `volumes:` there too.

- Until SMTP is set up (`SMTP_HOST`), no email is sent: the text of each, links included, goes to
  the app's log (`docker compose logs app`).

### Building & starting locally, connecting to a Docker-run Postgres database

Needs Docker and Node.js 22 or later. The way to work on the code:

```sh
# DB in Docker, and the app runs locally:
docker compose up -d db
npm install
npm run db:setup
npm run dev
```

- `.env` is optional. To change a setting, copy `.env.example` to `.env` and edit it.
- Until SMTP is set up (`SMTP_HOST`), no email is sent: the text of each, links included, goes to
  the app's log (the output of `npm run dev`).
- After a `git pull` that brings a new migration (in `db/migrations/`), run `npm run db:setup` again: it adds
  what is new and leaves the rest alone.
- `db` matters in `docker compose up -d db`: without it Compose also starts the app in a container, on the same
  port 3000.

The npm scripts, all of those in `package.json`:

- `npm run dev`: the app on http://127.0.0.1:3000 (`PORT` to change it), restarted on every change to its code.
- `npm run db:setup`: creates the database of `DATABASE_URL` if it is missing, then the tables not made yet. Needs
  the Postgres server running, like every script below that uses the database.
- `npm test`: the tests. They need the Postgres server of `DATABASE_URL` running, but not the app:
  `docker compose up -d db` starts the Docker one, which is what they use with no `.env` (or with `DATABASE_URL`
  unset in it). They do not touch the database there: each run makes a database of its own on that server (`flytrace_dev_test_<random>`),
  with the tables, and drops it at the end. A run that is killed half way leaves its database behind; drop it with
  `dropdb` (`docker exec flytrace-pg dropdb -U flytrace <name>` for the Docker one).
- `npm run test:e2e`: the browser tests. They start an app of their own on a free port, get a database of their
  own like `npm test`, and need Google Chrome.
- `npm run typecheck`: the TypeScript checks alone, nothing is written.
- `npm run format`: lays out the code (ESLint's fixes, then Prettier), before a commit; `npm run format:check` only
  reports.
- `npm run build`: compiles into `dist/`, with the migrations and the import's SQL; `npm start` then runs the built
  app (as the Docker image does, after `node dist/db/setup.js`).
- `npm run db:import-legacy -- <dump folder>`: fills an empty database from a dump of the old site, or with
  `--from-legacy` straight from the old site (the key in `FLYTRACE_DUMP_API_KEY`), see `db/legacy/README.md`.
- `npm run user:create -- <username> <password> [role]`: makes an account by hand, such as a second admin
  (`Admins`); the first account registered on the site is the admin already.

### Building & starting locally, connecting to your instance of Postgres database

Needs Node.js 22 or later and a Postgres server of your own (tested with Postgres 16), with its `citext`
extension, which the usual packages include.

As the server's admin (for example `postgres`), make a user for the app that may create its database:

```sh
psql -U postgres -c "CREATE ROLE flytrace LOGIN CREATEDB PASSWORD 'choose-a-password'"
```

Copy `.env.example` to `.env` and set `DATABASE_URL` there to that user and the database to make, for example
`postgres://flytrace:choose-a-password@127.0.0.1:5432/flytrace`. Then:

```sh
npm install
npm run db:setup
npm run dev
```

- `npm run db:setup`: see the list of npm scripts above. For a user that may not create databases (no `CREATEDB`)
  it prints the line to ask the server's admin for instead (`CREATE DATABASE ... OWNER ...`); then run it again.
- In `DATABASE_URL`, write `127.0.0.1` rather than `localhost` (on macOS a new connection to `localhost` sometimes
  waits 5 seconds), and URL-encode a password with characters such as `@`, `:` or `/`.
- Emails, `git pull` and the npm scripts: as in the section above. The tests' own databases are made on this
  server, which is why the user needs `CREATEDB` even when the app's database is made by the admin.

## Settings that may stay unset

The app starts with none of these, so that it is easy to try:

- `DATABASE_URL`: outside production, the Postgres of `docker compose up -d db`
  (`postgres://flytrace:flytrace@127.0.0.1:5433/flytrace_dev`). Required in production.
- `SESSION_SECRET`: made at the first start and kept in `data/session-secret` (mode 600, gitignored). Losing it logs
  everybody out, nothing more.
- `SMTP_HOST`: no email is sent; each one is written to the log as a WARN, **with its links**, which log in to the
  account (reset password, confirm email). Fine on your own computer, not on a public server. With `SMTP_HOST` set,
  `MAIL_FROM_ADDRESS` and `MAIL_CONTACT_ADDRESS` are needed too.
- `MAIL_CONTACT_ADDRESS`: no "Email us" in the footer, and no "write to" line in the emails.
- `PRIVACY_PAGE_FILE`: no `/privacy` page and no link to it. A site open to the public needs one, and it depends on how
  the site is run (hosting, proxy, email, backups), so each site writes its own; `docs/privacy-policy.sample.html`
  describes what the code does and is the place to start. The file is the HTML of the text alone, read at startup (a
  missing file stops the app).
- `TRUST_PROXY`: the addresses of the proxies in front of the app (e.g. `127.0.0.1` for an nginx on the same machine).
  Unset, nobody's `X-Forwarded-For` is believed, so behind a proxy every visitor would seem to come from the proxy
  (one rate limit for all of them, the proxy's address in the log).
- `GOOGLE_MAPS_API_KEY`, `GOOGLE_MAPS_MAP_ID`: the map works with Google's demo Map ID, watermarked "For development
  purposes only", with a dialog that can be closed.
- `APP_BUILD`, `APP_COMMIT`: the version shows as `2.0.dev` (in the footer and the startup log). The deploy workflow
  sets both in the image (its run number and the short commit), which makes it `2.0.<run>+<commit>`; nothing else needs to.
- `ADMIN_LINKS`: links for the admins to pages outside the app (e.g. a backups status page the hosting serves),
  `Label|https://address`, several separated by commas. They show on `/admin` next to "Trackers in memory", each
  opening in a new tab. Unset: none.

## Secrets

What a site holds or needs that must stay private, where each one lives and when it comes into being. Where a site is
hosted adds its own (machine access, the proxy, backups): keep that list with the hosting setup.

| Secret | Name | Where | When |
| --- | --- | --- | --- |
| Session signing secret | `SESSION_SECRET`, or else the file `data/session-secret` | `.env`, or the file, which the app makes (mode 600; `/app/data` in the image, so keep it in a volume) | At the first start. Losing it logs everybody out, nothing more |
| SMTP password | `SMTP_PASSWORD` (with `SMTP_USER`) | `.env` | By hand, when email is set up. Until then each email goes to the log, links included |
| Google Maps key | `GOOGLE_MAPS_API_KEY` (with `GOOGLE_MAPS_MAP_ID`) | `.env` | By hand. Browsers see it, so restrict it to the site's addresses in Google Cloud |
| Database password | `POSTGRES_PASSWORD` (the database container), and the same inside `DATABASE_URL` (the app) | The compose files, as a fixed `flytrace`: their Postgres is reachable only inside Docker's network | Your own Postgres: a real password, in `DATABASE_URL` in `.env` |
| What the database holds | `users.password_hash` (argon2id), `users.two_factor_secret` (unencrypted), `recovery_codes.code_hash`, `sessions`, `user_tokens.token_hash` (emailed links, hashed) | The database | As the site is used. A backup is as secret as the database |
| Logs | User names, the address of each failed login, and, while `SMTP_HOST` is unset, emailed links | `logs/` (`LOG_DIR`) and stdout | Kept 90 days |
| Old site's dump key | `FLYTRACE_DUMP_API_KEY` | The shell of whoever runs `dump-all-tables.sh` or `import-legacy --from-legacy` (`read -rsp`), never a file | Given by the old site's owner; useless once the old site is gone |
| Legacy dump (production emails and legacy password hashes) | `db/legacy/dump/<timestamp>/` | The developer's machine only (gitignored) | Destroyed once the production import has been checked |

GitHub Actions secrets of `.github/workflows/deploy.yml`, set under the repository's *Settings, Secrets and variables,
Actions* before the first push that should deploy: `DOCKERHUB_USERNAME` and `DOCKERHUB_TOKEN` (a Docker Hub access
token, to push the image), `DEPLOY_SSH_KEY` (a private key whose line on the server can only run the deploy script),
`DEPLOY_KNOWN_HOSTS` (the server's host keys) and `DEPLOY_HOST` (its address); the last two are not secret.

Never in git, nor in the image (`.gitignore`, `.dockerignore`): `.env` (only `.env.example` is committed), `data/`,
`logs/` and the dump.

## Layout

- `server/src/` Fastify app: `auth/` (legacy + argon2 password verification, Postgres-backed sessions, `requireLogin` / `requireRole` guards), `mail/` (SMTP via nodemailer; logs instead when `SMTP_HOST` is empty), `routes/` one file per area: `identity.tsx` (log in with optional authenticator code, register, confirm email, forgot/reset password), `account.tsx` and `settings.tsx` (Settings), `home.tsx`, `groups.tsx` (the group editor), `events.tsx` and `waypoints.tsx` (tasks and waypoints), `map.tsx` (the map page and its two requests), `admin.tsx` (users and trackers in memory), `privacy.tsx`, `errors.tsx`.
- `server/src/views/` Preact (JSX) pages and components, rendered to HTML on the server; `server/src/repo/` SQL queries; `public/` our own CSS, JS and images (served at `/assets/`). Bootstrap and Font Awesome come from `node_modules` (served at `/vendor/`).
- `server/src/tracking/` the polling of the SPOT and inReach feeds and what the map page is sent (`wire.ts`, `mapResponses.ts`); the map page itself is `routes/map.tsx`, `views/MapPage.tsx` and `public/js/map/` (the legacy script, little changed). Run the app as one process only: the polling lives in it, so a second one would hit every feed twice.
- `db/migrations/*.sql` schema, applied by `npm run db:setup`, which also creates a missing database (tracked in `schema_migrations`).
- `db/legacy/` migration from the original MSSQL database; `db/legacy/dump/` is gitignored (personal data).
- `server/test/` vitest tests, many of them on a database of the run's own (`npm test`, `server/test/test-database.ts`); `server/e2e/` browser tests (`npm run test:e2e`).

## Logs

Logs are kept for 90 days, and no longer. The app writes to stdout, and with `LOG_DIR` set (.env, e.g. `logs`, relative to
the project folder) also to daily files there: `info.<date>.log` (everything), `warn.<date>.log` (WARN and up) and
`error.<date>.log` (ERROR and up) and `email-logger.<date>.log` (the alerts), readable lines (stdout is JSON in production, unless `LOG_FORMAT=readable`); a day with no line for a file leaves none. After a restart, a file of the same day is renamed to
`info.<date>.1.log` (`.2`, ... for later restarts) when the new run writes its first line there. The app deletes its own files after 90 days; whatever keeps stdout in production
(journald, Docker) and the web server's logs must be limited to 90 days as well.

## Alerts

`ALERT_EMAILS` (.env, comma-separated) get an email for every new account and every email the site sends (at most 10 a day,
then summaries), and counted summaries of crashes, failed emails and feed failures (after a minute, then 10 minutes, an hour,
a day). Empty, or without SMTP, they are only logged.

## Legacy system reference

`docs/legacy-system.md` describes the original ASP.NET application in detail (data model, stored procedures, auth,
every page and feature, the map client, the SPOT/inReach feed clients, the polling scheduler and the incremental-update
protocol), plus the current migration status and the remaining work. Read it before porting any feature.

## License

Flytrace is free software under the GNU Affero General Public License, version 3 or (at your option) any later version
(`LICENSE`), the same as the original ASP.NET site. Every source file (`.ts`, `.tsx`, `.js`, `.css`, `.sql`, `.sh`) starts with the
license header; copy it from any file when adding one (a test checks that).

The license applies to the whole repository including its history: commits made before the `LICENSE` file was added are licensed
under the same terms.
