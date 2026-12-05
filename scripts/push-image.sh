#!/usr/bin/env bash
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

# Builds the app's image from the current commit and pushes it, for amd64 and arm64, tagged with the
# commit and `latest`:
#   scripts/push-image.sh <user>/<repo>     (after `docker login`)
# The build gets `git archive HEAD`, not this folder, so only committed files can go in, whatever the
# working tree holds. The commit must be on GitHub already: a published image must come with its
# source (AGPL). All the tests run first (the database ones need Postgres, the browser ones Chrome):
# nothing is built or pushed unless they pass.
set -euo pipefail
cd "$(dirname "$0")/.."

image=${1:?usage: scripts/push-image.sh <user>/<repo>}

if [[ -n $(git status --porcelain --untracked-files=no) ]]; then
  echo "Uncommitted changes: they would not be in the image. Commit (and push) them, or stash them." >&2
  exit 1
fi
git fetch --quiet origin
if [[ -z $(git branch -r --contains HEAD) ]]; then
  echo "HEAD is not on GitHub yet: push it first, so that the image's source is published." >&2
  exit 1
fi

# The tracked files are the commit's (checked above), so this tests what is built:
echo "Testing $(git log -1 --format='%h %s')"
if ! { npm run typecheck && npm test && npm run test:e2e; }; then
  echo "The tests failed: nothing was built or pushed." >&2
  exit 1
fi

# Docker's default builder may not build two platforms at once: this one can (made on the first run).
builder=flytrace-multiarch
docker buildx inspect "$builder" >/dev/null 2>&1 ||
  docker buildx create --name "$builder" --driver docker-container >/dev/null

sha=$(git rev-parse --short HEAD)
echo "Building $image:$sha and $image:latest from $(git log -1 --format='%h %s')"
git archive --format=tar HEAD |
  docker buildx build - \
    --builder "$builder" \
    --platform linux/amd64,linux/arm64 \
    --label org.opencontainers.image.source=https://github.com/new-mikha/flytrace-node \
    --label org.opencontainers.image.revision="$(git rev-parse HEAD)" \
    --label org.opencontainers.image.licenses=AGPL-3.0-or-later \
    --tag "$image:$sha" --tag "$image:latest" \
    --push
echo "Pushed $image:$sha and $image:latest"
