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

import type { CurrentUser } from '../auth/service.ts';
import { Layout } from './Layout.tsx';

/**
 * What the site really does with people's data, in plain words. Change it with the code: a new
 * cookie, a new outside service or a new kind of stored data belongs here, with a new date.
 */
export function PrivacyPage({
  user,
  path,
  contact,
}: {
  user: CurrentUser | null;
  path: string;
  /** `MAIL_CONTACT_ADDRESS`. */
  contact: string;
}) {
  return (
    <Layout title="Privacy policy" user={user} path={path} card="medium">
      <h1 class="h4">Privacy policy</h1>
      <p class="text-body-secondary">Last updated on 25 November 2026.</p>

      <p>
        Flytrace shows the positions of GPS trackers on a map. This page says what we keep, why, for
        how long, and what you can do about it. We have no advertising, and we do not sell or trade
        anybody's data.
      </p>
      <p>
        Flytrace is run by its owners, and the data is stored on a server in the EU. For anything
        about your data, write to <a href={`mailto:${contact}`}>{contact}</a>.
      </p>

      <h2 class="h5 mt-4">If you have an account</h2>
      <p>We keep what the site needs to work for you:</p>
      <ul>
        <li>your user name and email address;</li>
        <li>your password, as a hash and never as plain text;</li>
        <li>the secret and recovery codes of two-factor login, if you turn it on;</li>
        <li>when the account was created and when you last logged in;</li>
        <li>
          your settings, and the groups, events and waypoints you create, with the names and feed
          addresses of your trackers (for inReach that can include the device's IMEI number).
        </li>
      </ul>
      <p>
        We write to your email address only with the messages the account needs: confirming the
        address, resetting the password, and the like. The notices described under "Cookies, logs
        and notices" also hold it. Accounts from the old Flytrace site were carried over to this
        one.
      </p>
      <p>
        We keep your account until you delete it or ask us to. We do not remove accounts for being
        inactive: your groups and the links to their maps stay as they were when you come back.
      </p>

      <h2 class="h5 mt-4">Positions of trackers</h2>
      <p>
        Positions, altitudes and messages come from the SPOT and Garmin inReach services, through
        the feeds that group owners add. Those services have their own privacy policies. We read a
        feed once when a tracker is added, and after that only while somebody has a map open.
      </p>
      <p>
        Tracks are held in the memory of the server, up to 48 hours back, and are gone about 20
        minutes after the last viewer leaves. They are not written to the database. The one
        exception: for each group the database keeps its newest position and its time, which the
        list of public maps goes by.
      </p>
      <p>
        <strong>A map is public.</strong> Anybody with the address of a group's map can see the
        names given to its trackers, their positions, tracks and messages, and that goes for
        unlisted groups too. Public groups can also appear in a list on the home page.
      </p>
      <p>
        <strong>If you are on a map without having an account here:</strong> your name and position
        got here because a group owner added your tracker. If you add somebody else's tracker, you
        must have their agreement. If you want to be taken off a map, ask the group's owner or write
        to us.
      </p>

      <h2 class="h5 mt-4">Why we may use this data</h2>
      <ul>
        <li>Your account and your groups: to give you the service you signed up for.</li>
        <li>
          Showing trackers on a map: the legitimate interest of pilots, their teams and their
          followers in following a flight, and in finding a pilot who needs help.
        </li>
        <li>Logs and notices: our legitimate interest in keeping the site running and secure.</li>
      </ul>

      <h2 class="h5 mt-4">Who else sees the data</h2>
      <ul>
        <li>
          <strong>Google Maps.</strong> Map pages load the map and its fonts from Google, in the
          USA, so Google receives your IP address and the area of the map you look at. See{' '}
          <a href="https://policies.google.com/privacy">Google's privacy policy</a>.
        </li>
        <li>
          <strong>Administrators, and a few people they trust,</strong> can see accounts or groups,
          to run the site and to help when something goes wrong.
        </li>
        <li>
          <strong>Oracle Cloud Infrastructure</strong> hosts the server, in Frankfurt, Germany. The
          data is on its disks, encrypted by Oracle, which also holds the keys. See{' '}
          <a href="https://www.oracle.com/legal/privacy/">Oracle's privacy policy</a>.
        </li>
        <li>
          <strong>A web server run by a third party</strong> sits in front of the site. It passes
          your requests on, so it sees them as you send them, including what you type when you log
          in, and it keeps its own logs with IP addresses.
        </li>
        <li>
          <strong>The delivery of email</strong>, when the site sends you a message, or sends us a
          notice, and the mailboxes where we receive the notices.
        </li>
      </ul>
      <p>
        The site is also looked after from outside the EU, and it uses Google, so your data can
        leave your country and the EU.
      </p>

      <h2 class="h5 mt-4">Cookies, logs and notices</h2>
      <p>All the cookies are our own. None is used for advertising or to follow you elsewhere:</p>
      <ul>
        <li>
          <code>flytrace.sid</code>: keeps you logged in, and carries you through the login and its
          messages, for 7 days after your last visit;
        </li>
        <li>
          <code>ft-theme</code>: the day or night theme you chose, for a year;
        </li>
        <li>
          <code>flytrace_coord_format</code> and <code>numAllTracksAlertShown</code>: the
          coordinates format you chose on the map, and that a warning there was already shown, for
          four months.
        </li>
      </ul>
      <p>
        The browser also keeps the scroll position and the position of the map for a moment, in the
        tab, when a page reloads.
      </p>
      <p>
        Our logs note the pages asked for, with the user name when logged in, what changed in an
        account, and which tracker feeds were read. They hold IP addresses for failed logins, and
        the notices below, with email addresses. We keep our logs for 90 days. The third party's web
        server keeps its own logs, and how long it keeps them is not up to us.
      </p>
      <p>
        The site also emails notices to the people who run it, so that we notice attacks and
        failures: about new accounts and the messages sent to users, with the user name, the email
        address and the subject but not the text, and about errors, with technical details such as
        feed addresses. These notices stay in our mailboxes until we delete them.
      </p>

      <h2 class="h5 mt-4">Your choices</h2>
      <ul>
        <li>
          Change your details, download your data or delete your account in{' '}
          <a href="/settings">Settings</a>. The download holds your account, settings, groups,
          trackers, events, waypoints and tasks.
        </li>
        <li>
          Deleting your account removes it with all of that at once. Some traces last a little
          longer: your user name and email address in our logs for up to 90 days, and in the notices
          in our mailboxes until we delete them, a tracker in memory for up to 20 minutes, the time
          a feed was last read until the server next restarts, and copies in backups until those
          backups are replaced.
        </li>
        <li>
          You can write to us to see, correct or remove your data, to limit how we use it, or to
          object to it. You can also complain to the data protection authority where you live.
        </li>
      </ul>

      <h2 class="h5 mt-4">Changes to this page</h2>
      <p>When this page changes, the date at the top changes with it.</p>
    </Layout>
  );
}
