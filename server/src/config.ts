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

import 'dotenv/config';
import { z } from 'zod';

/**
 * Env vars arrive as strings and an unset-but-listed one (`SMTP_HOST=`) as ''; treat '' as "not
 * set".
 */
const optional = <T extends z.ZodType>(type: T) =>
  z.preprocess((v) => (v === '' ? undefined : v), type.optional());
const flag = (fallback: boolean) =>
  z
    .preprocess(
      (v) => (v === '' || v === undefined ? undefined : v),
      z.enum(['true', 'false', '1', '0']).optional(),
    )
    .transform((v) => (v === undefined ? fallback : v === 'true' || v === '1'));

function isTimeZone(name: string): boolean {
  try {
    new Intl.DateTimeFormat('en', { timeZone: name });
    return true;
  } catch {
    return false;
  }
}

/**
 * A true/false setting that may be left unset (unlike `flag`, there is no fallback to apply here).
 */
const optionalFlag = z
  .preprocess((v) => (v === '' ? undefined : v), z.enum(['true', 'false', '1', '0']).optional())
  .transform((v) => (v === undefined ? undefined : v === 'true' || v === '1'));

const schema = z.object({
  DATABASE_URL: z.string().min(1),
  PORT: z.coerce.number().int().positive().default(3000),
  // Signs the session cookie. Unset: the app makes one at first start and keeps it in
  // data/session-secret (`auth/sessionSecret.ts`).
  SESSION_SECRET: optional(z.string().min(32, 'SESSION_SECRET must be at least 32 characters')),
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  // Time zone for log times and for the times shown on pages, e.g. Europe/Berlin. Unset: the host's
  // time zone.
  LOG_TIMEZONE: optional(
    z.string().refine(isTimeZone, 'must be a time zone name such as Europe/Berlin or UTC'),
  ),
  // Folder for the log files (info, warn and error, a new file each day, 90 days kept), relative to
  // the project folder or absolute. Unset: stdout only.
  LOG_DIR: optional(z.string()),
  // stdout: `json` lines (for log tools) or `readable` ones. Unset: json in production, readable
  // otherwise. The log files are readable either way.
  LOG_FORMAT: optional(z.enum(['json', 'readable'])),
  // Comma-separated usernames to skip when importing the legacy dump. The default is the one known
  // duplicate email (db/legacy/README.md), so the import works with no .env, as in a container.
  LEGACY_EXCLUDE_USERS: z.string().default('zawad20'),

  // Whether the session cookie is marked Secure (sent over HTTPS only). Default: yes in production,
  // no otherwise. The session library does not send a Secure cookie at all over plain HTTP, so set
  // false only to try the site over HTTP on a home network.
  COOKIE_SECURE: optionalFlag,
  // The proxies in front of the app whose X-Forwarded-For and X-Forwarded-Proto are believed:
  // comma-separated addresses or ranges, e.g. 127.0.0.1 or 10.0.0.0/8. Unset: none, so the
  // visitor's address is the one that connected.
  TRUST_PROXY: optional(
    z.string().transform((v) =>
      v
        .split(',')
        .map((a) => a.trim())
        .filter(Boolean),
    ),
  ),

  // Set by the image build of the deploy workflow, nobody else (see version.ts): its run number and
  // the short commit. Unset: the version shows as "2.0.dev".
  APP_BUILD: optional(z.string().regex(/^[0-9]{1,9}$/, 'a build number')),
  APP_COMMIT: optional(z.string().regex(/^[0-9a-f]{7,40}$/, 'a commit hash')),

  // Public address of the site, used for the links in emails (no trailing slash needed).
  PUBLIC_BASE_URL: optional(z.url()),
  // The name of a test site, e.g. UAT: a red ribbon with it in the top-left corner of every page,
  // the map included, and "[UAT]" before each page's title, so the site cannot be taken for the
  // real one. Unset: neither. Plain characters only, as it goes into the pages as it is.
  ENVIRONMENT_LABEL: optional(
    z
      .string()
      .regex(
        /^[A-Za-z0-9 ._-]{1,12}$/,
        'at most 12 letters, digits, spaces, dots, hyphens or underscores',
      ),
  ),
  // true: a user must confirm the email address before logging in.
  REQUIRE_CONFIRMED_EMAIL: flag(false),

  // Outgoing email. Without SMTP_HOST nothing is sent: the message is written to the server log
  // instead.
  SMTP_HOST: optional(z.string()),
  SMTP_PORT: optional(z.coerce.number().int().positive()),
  // true: TLS from the first byte (usually port 465). false: plain connection upgraded with
  // STARTTLS (587).
  SMTP_SECURE: flag(false),
  SMTP_USER: optional(z.string()),
  SMTP_PASSWORD: optional(z.string()),
  MAIL_FROM_ADDRESS: optional(z.email()),
  MAIL_FROM_NAME: z.string().default('Flytrace'),
  // The address to write to with questions: "Email us" at the foot of every page, and the emails.
  // Needed with SMTP_HOST; unset, neither shows one.
  MAIL_CONTACT_ADDRESS: optional(z.email()),
  // The privacy policy: a file with the HTML of its text (no <html> or <body>, the site puts its
  // own page around it), relative to the project folder or absolute, read at startup. Unset: no
  // /privacy page and no link to it. A sample: docs/privacy-policy.sample.html.
  PRIVACY_PAGE_FILE: optional(z.string()),
  // Where the alerts go (`EmailLogger`): comma-separated addresses, not shown to anybody. Empty: the
  // alerts are only logged.
  ALERT_EMAILS: z
    .string()
    .default('')
    .transform((v) =>
      v
        .split(',')
        .map((a) => a.trim())
        .filter(Boolean),
    )
    .pipe(z.array(z.email())),

  // Links for the admins, on the users list next to "Trackers in memory", each opening in a new tab:
  // pages that are not the app's own (e.g. the backups' status, which the hosting serves).
  // "Label|https://address", several separated by commas. Unset: none.
  ADMIN_LINKS: z
    .string()
    .default('')
    .transform((v) =>
      v
        .split(',')
        .map((l) => l.trim())
        .filter(Boolean)
        .map((l) => {
          const bar = l.indexOf('|');
          if (bar < 0) return { label: '', url: l }; // refused below: the label is missing
          return { label: l.slice(0, bar).trim(), url: l.slice(bar + 1).trim() };
        }),
    )
    .pipe(
      z.array(
        z.object({
          label: z.string().min(1, 'Label|https://address: the label is missing').max(40),
          url: z.url({
            protocol: /^https?$/,
            error: 'Label|https://address: not an http(s) address',
          }),
        }),
      ),
    ),

  // The map page (Google Maps JavaScript API): a browser key limited to this site's addresses, and the
  // Map ID that the map's advanced markers need. Both are needed in production. Without them the map
  // still works, to try the site: Google's DEMO_MAP_ID is used, and with no key the map is
  // watermarked and shows a dialog saying that the page can't load Google Maps correctly (it can be
  // closed).
  GOOGLE_MAPS_API_KEY: optional(z.string()),
  GOOGLE_MAPS_MAP_ID: optional(z.string()),
});

export type Config = z.infer<typeof schema>;

/**
 * The Postgres of docker-compose.yml (`docker compose up -d db`): outside production, DATABASE_URL
 * may be left out, so that no .env is needed to start.
 */
export const DEV_DATABASE_URL = 'postgres://flytrace:flytrace@127.0.0.1:5433/flytrace_dev';

export function loadConfig(env: NodeJS.ProcessEnv = process.env): Config {
  if (!env.DATABASE_URL) {
    if (env.NODE_ENV === 'production')
      throw new Error('Invalid environment:\nDATABASE_URL is required in production');
    env = { ...env, DATABASE_URL: DEV_DATABASE_URL };
  }
  const parsed = schema.safeParse(env);
  if (!parsed.success) throw new Error(`Invalid environment:\n${z.prettifyError(parsed.error)}`);
  const config = parsed.data;
  if (config.SMTP_HOST && !config.MAIL_FROM_ADDRESS)
    throw new Error('Invalid environment:\nMAIL_FROM_ADDRESS is required when SMTP_HOST is set');
  if (config.SMTP_HOST && !config.MAIL_CONTACT_ADDRESS)
    throw new Error('Invalid environment:\nMAIL_CONTACT_ADDRESS is required when SMTP_HOST is set');
  if (config.REQUIRE_CONFIRMED_EMAIL && config.NODE_ENV === 'production' && !config.SMTP_HOST)
    throw new Error(
      'Invalid environment:\nREQUIRE_CONFIRMED_EMAIL=true needs SMTP_HOST, otherwise no one can confirm',
    );

  return config;
}

/** Site address for links in emails; falls back to the local dev server. */
export function baseUrl(config: Config): string {
  return (config.PUBLIC_BASE_URL ?? `http://127.0.0.1:${config.PORT}`).replace(/\/+$/, '');
}

export function legacyExcludedUsers(config: Config): string[] {
  return config.LEGACY_EXCLUDE_USERS.split(',')
    .map((s) => s.trim())
    .filter(Boolean);
}
