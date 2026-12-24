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

import fastifyFormbody from '@fastify/formbody';
import fastifyMultipart from '@fastify/multipart';
import fastifyRateLimit from '@fastify/rate-limit';
import fastifyStatic from '@fastify/static';
import Fastify, { type FastifyBaseLogger, type FastifyInstance, LogController } from 'fastify';
import { join, resolve } from 'node:path';
import { pino, type DestinationStream } from 'pino';
import pretty from 'pino-pretty';
import { EmailLogger } from './alerts/emailLogger.ts';
import { registerSession } from './auth/session.ts';
import type { Config } from './config.ts';
import type { Pool } from './db.ts';
import { newAddress } from './legacyAddresses.ts';
import { fileLogger, localIsoTime, PRETTY_OPTIONS } from './logging.ts';
import { createMailer, type Mailer } from './mail/mailer.ts';
import { MailService } from './mail/service.ts';
import { addPrefixToAnswers, withoutPrefix } from './pathPrefix.ts';
import { packageDir, projectRoot } from './paths.ts';
import { accountRoutes } from './routes/account.tsx';
import { adminRoutes } from './routes/admin.tsx';
import { registerErrorPages } from './routes/errors.tsx';
import { eventRoutes } from './routes/events.tsx';
import { waypointRoutes } from './routes/waypoints.tsx';
import { groupRoutes } from './routes/groups.tsx';
import { homeRoutes } from './routes/home.tsx';
import { identityRoutes } from './routes/identity.tsx';
import { mapRoutes } from './routes/map.tsx';
import { pageRoutes } from './routes/pages.ts';
import { privacyRoutes } from './routes/privacy.tsx';
import { settingsRoutes } from './routes/settings.tsx';
import { themeOf, themeRoutes } from './routes/theme.ts';
import { Tracking } from './tracking/tracking.ts';
import { trustedProxyCheck } from './clientAddress.ts';
import { appVersion } from './version.ts';

/**
 * The footer's links that depend on the settings (`Layout` has no config): "Email us" gets the
 * address of MAIL_CONTACT_ADDRESS, and either goes when its setting is not there.
 */
const FOOTER_CONTACT = '<a href="mailto:ft-contact">Email us</a>';
const FOOTER_VERSION = '<span class="ft-version">ft-version</span>';
const FOOTER_PRIVACY = '<a href="/privacy">Privacy policy</a>';

/**
 * ENVIRONMENT_LABEL's ribbon, across the top-left corner of every page, the map's included: fixed,
 * above everything, and letting clicks through. Styled inline, since the map page has its own CSS.
 * The label needs no escaping: the config allows only plain characters in it.
 */
const ribbon = (label: string) =>
  '<div class="ft-env-ribbon" aria-hidden="true" style="position:fixed;top:12px;left:-38px;' +
  'z-index:2147483647;width:120px;transform:rotate(-45deg);pointer-events:none;' +
  'background:rgba(198,40,40,.85);color:#fff;box-shadow:0 1px 4px rgba(0,0,0,.4);text-align:center;' +
  `font:bold 11px/18px system-ui,sans-serif;letter-spacing:.08em">${label}</div>`;

/** LOG_FORMAT, or by default JSON lines in production (for log tools), readable ones otherwise. */
const jsonStdout = (config: Config) =>
  (config.LOG_FORMAT ?? (config.NODE_ENV === 'production' ? 'json' : 'readable')) === 'json';

/** Readable lines: production ones run for days, so they carry the date too. */
const prettyOptions = (config: Config) =>
  config.NODE_ENV === 'production'
    ? { ...PRETTY_OPTIONS, translateTime: 'SYS:yyyy-mm-dd HH:MM:ss' }
    : PRETTY_OPTIONS;

/** Where the lines for stdout go next to the files. */
async function stdoutStream(config: Config): Promise<DestinationStream> {
  if (jsonStdout(config)) return pino.destination(1);
  return pretty(prettyOptions(config));
}

/** The files a page is made of (styles, scripts, images): neither logged nor counted as requests. */
const isPageFile = (path: string) => path.startsWith('/assets/') || path.startsWith('/vendor/');

/**
 * `mailer` can be replaced (tests capture the messages); by default it comes from the SMTP_*
 * settings. `logStream` makes the app write its JSON log lines there (tests read them).
 */
export async function buildApp(
  config: Config,
  pool: Pool,
  mailer?: Mailer,
  logStream?: NodeJS.WritableStream,
): Promise<FastifyInstance> {
  // Log files only when LOG_DIR is set, and never in tests:
  const files =
    config.LOG_DIR && !logStream && config.NODE_ENV !== 'test'
      ? await fileLogger(resolve(projectRoot(), config.LOG_DIR), await stdoutStream(config))
      : null;
  const app = Fastify({
    ...(files
      ? { loggerInstance: files.logger as FastifyBaseLogger }
      : {
          // JSON lines or readable ones (LOG_FORMAT), nothing in tests.
          logger: logStream
            ? { level: 'info', stream: logStream }
            : config.NODE_ENV === 'test'
              ? false
              : jsonStdout(config)
                ? { level: 'info', timestamp: localIsoTime }
                : { transport: { target: 'pino-pretty', options: prettyOptions(config) } },
        }),
    // Fastify's own two lines per request are replaced by the one line per page request below.
    logController: new LogController({ disableRequestLogging: true }),
    // Only the proxies named in TRUST_PROXY: anybody else could claim any address in
    // X-Forwarded-For, and so get round the rate limits.
    trustProxy: config.TRUST_PROXY ?? false,
    rewriteUrl: withoutPrefix,
  });

  // A request from a trusted proxy that did not say who its visitor was (no X-Forwarded-For): every
  // visitor behind that proxy gets its address, so the rate limits are raised for it
  // (`limitPerMinute` in routes/util.ts) and an alert says the proxy needs fixing
  // (not for the files of a page: one visit would count a dozen times).
  const isTrustedProxy = trustedProxyCheck(config.TRUST_PROXY);
  app.decorateRequest('visitorUnknown', false);
  app.addHook('onRequest', async (request) => {
    if (!isTrustedProxy(request.ip)) return;
    request.visitorUnknown = true;
    const path = request.url.split('?')[0]!;
    if (isPageFile(path)) return;
    request.server.alerts.throttle(
      'proxy-no-forwarded-for',
      `${request.ip} sent no X-Forwarded-For: ${request.method} ${path}`,
    );
  });

  // The legacy site's addresses, in links and bookmarks everywhere, lead to the new pages.
  app.addHook('onRequest', async (request, reply) => {
    if (request.method !== 'GET' && request.method !== 'HEAD') return;
    if (isPageFile(request.url)) return;
    const address = newAddress(request.url);
    if (address) return reply.redirect(address, 301);
  });

  // Every HTML page gets the visitor's theme (Bootstrap's `data-bs-theme`) on <html>, so the right
  // colours are there from the first paint, and a test site's label (ENVIRONMENT_LABEL). Done here,
  // once, instead of in every page.
  const label = config.ENVIRONMENT_LABEL;
  const version = `<span class="ft-version">v${appVersion(config)}</span>`;
  app.addHook('onSend', async (request, reply, payload) => {
    if (
      typeof payload === 'string' &&
      String(reply.getHeader('content-type') ?? '').startsWith('text/html')
    )
      return payload
        .replace('<html lang="en">', `<html lang="en" data-bs-theme="${themeOf(request.cookies)}">`)
        .replace('<title>', () => (label ? `<title>[${label}] ` : '<title>'))
        .replace('</body>', () => (label ? `${ribbon(label)}</body>` : '</body>'))
        .replace(FOOTER_CONTACT, () =>
          config.MAIL_CONTACT_ADDRESS
            ? FOOTER_CONTACT.replace('ft-contact', config.MAIL_CONTACT_ADDRESS)
            : '',
        )
        .replace(FOOTER_PRIVACY, config.PRIVACY_PAGE_FILE ? FOOTER_PRIVACY : '')
        .replace(FOOTER_VERSION, () => version);

    return payload;
  });
  addPrefixToAnswers(app);

  // One line per page request: "GET /register 200 14ms". Static files (CSS, JS, fonts, images) are
  // skipped, and the query string is left out because it can hold one-time tokens (emailed links)
  // and typed usernames or emails.
  app.addHook('onResponse', async (request, reply) => {
    const path = request.url.split('?')[0]!;
    if (isPageFile(path)) return;
    request.log.info(
      { user: request.user?.username },
      `${request.method} ${path} ${reply.statusCode} ${Math.round(reply.elapsedTime)}ms`,
    );
  });

  // Static files first: routes registered before the session plugin do not run its per-request user
  // lookup.
  await app.register(fastifyStatic, { root: join(projectRoot(), 'public'), prefix: '/assets/' });
  await app.register(fastifyStatic, {
    root: join(packageDir('bootstrap'), 'dist'),
    prefix: '/vendor/bootstrap/',
    decorateReply: false,
  });
  await app.register(fastifyStatic, {
    root: packageDir('@fortawesome/fontawesome-free'),
    prefix: '/vendor/fontawesome/',
    decorateReply: false,
  });
  // The map page's script (`public/js/map/main.js`, from the legacy site) needs jQuery.
  await app.register(fastifyStatic, {
    root: join(packageDir('jquery'), 'dist'),
    prefix: '/vendor/jquery/',
    decorateReply: false,
  });

  await app.register(fastifyFormbody);
  // File uploads (waypoint files): one small file per request.
  await app.register(fastifyMultipart, {
    limits: { fileSize: 4 * 1024 * 1024, files: 1, fields: 5 },
  });
  await app.register(fastifyRateLimit, { global: false });
  await registerSession(app, config, pool);
  registerErrorPages(app);
  const theMailer = mailer ?? createMailer(config, app.log);
  if (theMailer.kind === 'log')
    app.log.warn(
      'SMTP is not configured (SMTP_HOST): no email is sent, each one goes to the log with its links, which log in to the account',
    );
  const alerts = new EmailLogger(config.ALERT_EMAILS, theMailer, app.log, files?.emailLog ?? null);
  app.decorate('alerts', alerts);
  const mail = new MailService(config, pool, theMailer, app.log, alerts);
  app.decorate('mail', mail);
  await identityRoutes(app, pool, config, mail);
  await accountRoutes(app, pool, config, mail);
  const tracking = new Tracking(pool, app.log, alerts);
  app.decorate('tracking', tracking);
  await adminRoutes(app, pool, mail, tracking, config.ADMIN_LINKS);
  await settingsRoutes(app, pool);
  await themeRoutes(app);
  await groupRoutes(app, pool);
  await eventRoutes(app, pool);
  await waypointRoutes(app, pool);
  await mapRoutes(app, pool, config, tracking);
  await homeRoutes(app, pool);
  await privacyRoutes(app, config);
  await pageRoutes(app);

  app.addHook('onClose', async () => {
    tracking.stop();
    await mail.flush();
    await alerts.flush();
    await pool.end();
    await files?.close();
  });
  return app;
}

declare module 'fastify' {
  interface FastifyRequest {
    /** Came from a trusted proxy that named no visitor (see the onRequest hook above). */
    visitorUnknown: boolean;
  }
  interface FastifyInstance {
    mail: MailService;
    alerts: EmailLogger;
    tracking: Tracking;
  }
}
