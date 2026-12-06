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

import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    include: ['server/test/**/*.test.{ts,tsx}'],
    // dotenv leaves variables that are set alone, so the owner's .env cannot add alert emails to the
    // ones the tests count (a test that wants them sets them in its config), and an .env with SMTP
    // but no contact address (which the app refuses) still runs the tests, and a test site's label
    // stays out of the pages they read:
    env: {
      NODE_ENV: 'test',
      ALERT_EMAILS: '',
      MAIL_CONTACT_ADDRESS: 'contact@example.com',
      ENVIRONMENT_LABEL: '',
    },
    globalSetup: ['server/test/test-database.ts'], // a database of the run's own, dropped at the end
    fileParallelism: false, // the files share that database
  },
});
