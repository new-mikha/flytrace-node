###############################################################################
#  Flytrace, online viewer for GPS trackers.
#  Copyright (C) 2011-2026 Mikhail Karmazin
#
#  This file is part of Flytrace.
#
#  Flytrace is free software: you can redistribute it and/or modify
#  it under the terms of the GNU Affero General Public License as
#  published by the Free Software Foundation, either version 3 of the
#  License, or (at your option) any later version.
#
#  Flytrace is distributed in the hope that it will be useful,
#  but WITHOUT ANY WARRANTY; without even the implied warranty of
#  MERCHANTABILITY or FITNESS FOR A PARTICULAR PURPOSE.  See the
#  GNU Affero General Public License for more details.
#
#  You should have received a copy of the GNU Affero General Public License
#  along with Flytrace.  If not, see <http://www.gnu.org/licenses/>.
###############################################################################

# The app's image. It may become public, so nothing secret or personal may get in: each COPY names
# what it takes, and .dockerignore only keeps secrets out of the build context as well.

# Compiles the TypeScript (needs the dev dependencies).
FROM node:22-bookworm-slim AS build
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci
COPY tsconfig.json ./
COPY server/src ./server/src
COPY db/migrate.ts db/setup.ts ./db/
COPY db/migrations ./db/migrations
# The legacy import, for a site moved from the old one (`npm run build` copies its SQL into dist/):
COPY db/legacy/import-legacy.ts db/legacy/legacyDump.ts db/legacy/staging.sql db/legacy/transform.sql db/legacy/verify.sql ./db/legacy/
RUN npm run build

# What runs: the compiled code, the runtime dependencies and the static files.
FROM node:22-bookworm-slim
ENV NODE_ENV=production
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci --omit=dev && npm cache clean --force
COPY --from=build /app/dist ./dist
COPY public ./public
# The AGPL's text goes with every copy of the program, a published image included:
COPY LICENSE ./
# The version's build number and commit (server/src/version.ts), given by the deploy workflow; late,
# so a new one leaves the layers above in the cache.
ARG APP_BUILD=
ARG APP_COMMIT=
ENV APP_BUILD=$APP_BUILD APP_COMMIT=$APP_COMMIT
# data/ holds the generated session secret, logs/ the log files when LOG_DIR=logs: both are for
# volumes, and writable by the user the app runs as.
RUN mkdir data logs && chown node:node data logs
USER node
EXPOSE 3000
# Creates or updates the tables first (nothing to do when they are up to date), then the app takes
# the shell's place, so that it gets Docker's stop signal itself.
CMD ["sh", "-c", "node dist/db/setup.js && exec node dist/server/src/index.js"]
