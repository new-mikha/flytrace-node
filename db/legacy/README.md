# Legacy data migration

Moves the original Flytrace database (ASP.NET membership + app tables on MSSQL) into the new Postgres schema.

## Files

| File | Purpose |
|---|---|
| `dump-all-tables.sh` | Fetches a fresh CSV dump from the old site (`migration.aspx`, needs `FLYTRACE_DUMP_API_KEY`). |
| `dump/<timestamp>/*.csv` | The dumps. **Gitignored**: they contain emails and password hashes. |
| `orig-mssql-db-script.sql` | Reference copy of the original MSSQL DDL incl. stored procedures. |
| `staging.sql` | `orig_*` tables mirroring the CSVs 1:1. |
| `transform.sql` | `orig_*` -> `users`, `roles`, `user_roles`, `user_profiles`, `events`, `groups`, `group_trackers`, `waypoints`, `tasks`. |
| `verify.sql` | Row-count and sanity checks; a failing check aborts the import. |
| `import-legacy.ts` | Runs the above in one transaction. |
| `legacyDump.ts` | Fetches the tables from the old site for `--from-legacy`, into memory only. |

## Run

```sh
docker exec flytrace-pg dropdb -U flytrace --force flytrace_dev   # only to start again from an empty database
npm run db:setup
npm run db:import-legacy -- db/legacy/dump/20251101_181031
```

The import refuses to run into a database that already has users.

From the Docker image, as on a server: the container makes the tables at each start, so on a new site run the
import before the app has ever been opened (no account registered yet), with the dump folder mounted read-only:

```sh
docker compose up -d --wait db
docker compose run --rm --no-deps app node dist/db/setup.js
docker compose run --rm --no-deps -v ./import/<timestamp>:/app/import:ro app node dist/db/legacy/import-legacy.js import
docker compose up -d --wait
```

Or straight from the old site, with no dump on the server's disk: `--from-legacy` in place of the folder fetches the
same tables as `dump-all-tables.sh`, into memory, before the transaction starts. The key comes from the shell
(`read -rsp 'Key: ' FLYTRACE_DUMP_API_KEY`, so it is in no file and no history), and a failed download names the table
and the reason, never the address, which holds the key:

```sh
FLYTRACE_DUMP_API_KEY="$FLYTRACE_DUMP_API_KEY" docker compose run --rm --no-deps -e FLYTRACE_DUMP_API_KEY app \
  node dist/db/legacy/import-legacy.js --from-legacy
```

It takes about a minute on a laptop, much longer on a small server (wrapping 1375 passwords in argon2id, with a
line at every 5%), all in one transaction: a failure leaves the database
empty, ready to try again. It prints real user names (the renames), so keep its output off shared screens and logs.

## CSV contract

- One file per table, header row, comma separated, UTF-8. Column order as in `staging.sql`.
- Booleans are `True`/`False`; empty fields are NULL; timestamps are `YYYY-MM-DD HH:MM:SS+00:00` (UTC).
- MSSQL "min date" sentinels (`1754-01-01 00:00:00+00:00`) appear in unused membership columns and are not carried over.
- `TrackerType` is `S` (SPOT) or `G` (Garmin inReach). `Altitude` is `m`, `ft` or empty (= don't show).

## Mapping notes

- Original ids are kept: user GUIDs become `users.id`, integer ids stay as they are (identity sequences are advanced afterwards),
  so old `map.aspx?group=N` links can be redirected 1:1.
- Passwords are stored as `flytrace1|<hash>|<format>|<salt>` and verified with the ASP.NET `SqlMembershipProvider`
  algorithm (format 1 = `base64(sha1(salt || utf16le(password)))`). The import then wraps each one in argon2id (`flytrace2|<salt>|<argon2id of the SHA-1 bytes>`, `wrapLegacyHash`), so no SHA-1 stays in the database, and the first login replaces it with a plain argon2id hash of the password.
- `LastLoginDate` equal to `CreateDate` means "never logged in" in the old provider and becomes NULL.
- `users.email` is unique (login accepts username or email). The old data has exactly one duplicate pair,
  `craneman` and `zawad20`, which is why `zawad20` is excluded; the import fails on the unique index if
  another duplicate appears in a newer dump.
- `LEGACY_EXCLUDE_USERS` (default `zawad20`, carried over from the earlier migration scripts) skips those users
  and everything they own. Currently 25 users use their own email as username; none uses another user's email.
  Registration must keep it that way (reject a username equal to someone else's email).
