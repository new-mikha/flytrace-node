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

# The app's image. What goes into the build is only what .dockerignore lets through: the image may
# become public, so nothing secret or personal may get in.

# Compiles the TypeScript (needs the dev dependencies).
FROM node:22-bookworm-slim AS build
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci
COPY tsconfig.json ./
COPY server ./server
COPY db ./db
RUN npm run build

# What runs: the compiled code, the runtime dependencies and the static files.
FROM node:22-bookworm-slim
ENV NODE_ENV=production
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci --omit=dev && npm cache clean --force
COPY --from=build /app/dist ./dist
COPY public ./public
# data/ holds the generated session secret, logs/ the log files when LOG_DIR=logs: both are for
# volumes, and writable by the user the app runs as.
RUN mkdir data logs && chown node:node data logs
USER node
EXPOSE 3000
CMD ["node", "dist/server/src/index.js"]
