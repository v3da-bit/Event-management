# Application workflow and event lifecycle

The in-app user guide lives at `/about`, reached through the top-bar **About this app** info icon on every signed-in screen. It explains the product, permissions, steps and troubleshooting with locally bundled screenshots.

## How the application works

- **Frontend:** Next.js App Router pages compose feature components inside `Shell`. `Providers` loads the signed-in user and supplies React Query caching. The shared API client sends cookies and deduplicates session-refresh requests. Protected screens redirect signed-out visitors to login.
- **Backend:** NestJS controllers validate requests and call services. Authentication guards resolve the current database user; event ownership checks allow the hosting team or an administrator to manage events. MongoDB/Mongoose stores users, sessions, events, wishlist items, participation, invitations and calendar jobs. Shared TypeScript interfaces describe frontend/backend responses.
- **Account:** Registration permanently assigns Bride or Groom. Profile changes update name/image; password changes revoke sessions. Calendar authorization is separate from app sign-in.
- **Discovery:** Overview combines event lists, aggregated team/task counts and reminders. All events, My team events and Joined events query different scopes; search matches titles. Upcoming/Past use the end time. Calendar loads event starts within the displayed range, with pagination, and displays Asia/Kolkata times.
- **Locations and images:** Events and tasks support optional text locations and coordinates. The location picker supports venue/map selection. Cloudinary handles validated JPEG/PNG/WebP uploads up to 5 MB; the app can work without images.

## Event lifecycle

1. **Creation:** The API validates dates/timezone, assigns the creator’s team, saves the event, creates the creator’s participation and queues calendar synchronization. Initial wishlist items are separate requests; a partial failure keeps the saved event available for repair. There is no draft/publish state.
2. **Preparation:** Hosting-team members and admins edit event details and manage tasks. Task completion records attribution/time; reopening clears them. Event and wishlist changes mark participant synchronization pending and enqueue updates.
3. **Attendance:** Any signed-in member can join an event that has not ended. The unique user/event record supports repeated joins without duplicate participation. Leaving marks participation inactive and queues calendar removal. Membership of a team is independent of attendance.
4. **Invitations:** Authorized hosts choose in-app delivery or email. In-app invitations appear for the matching signed-in email, including accounts registered later. Email delivery uses SMTP and signed links bound to the invited email, expiring after seven days or at event end. Acceptance uses the event join workflow. Pending invitees and active participants have separate UI lists; invitations do not grant editing access. Email errors can be retried after the cooldown.
5. **Reminders:** The API selects future starts within the configured reminder window for the user’s team or joined events and attaches pending tasks. The frontend polls while signed in, shows dashboard reminders and deduplicates toast notifications during the page session. No reminder means disabled; these are not email notifications.
6. **In progress and past:** An ongoing event remains in Upcoming until its end. Once it ends it appears under Past and new joins/invitations are blocked. Ending does not complete wishlist tasks, delete the event or automatically remove its calendar entry. Existing participants may leave. Authorized users may still edit/delete past events.
7. **Deletion:** The service marks the event deleted, deactivates participation, deletes its wishlist and queues calendar cleanup. Reads exclude deleted events. Tombstones/participation records remain for reliable cleanup; the UI has no restore workflow.

## Google Calendar lifecycle

Connecting Google authorizes synchronization of joined events to the user's primary calendar. Encrypted credentials stay on the backend. A persistent leased job worker processes inserts, updates and deletes with retries and deterministic provider IDs; reconciliation recovers interrupted scheduling. Participant status is PENDING, SYNCED or FAILED. This is independent of event timing and wishlist progress.

Event edits and wishlist changes queue updates. Leaving, event deletion and explicit disconnection queue removal of app-created entries. Disconnection preserves participation and retains authorization for cleanup before erasing it. Revoked access may require reconnection. Settings supports reconnecting and requesting synchronization. This is one-way synchronization from Ever After to Google.

## Guide screenshots and verification

`e2e/user-guide.spec.ts` renders actual application screens using intercepted fictional API responses. No user accounts or database records are read or changed. Fixed browser time keeps example dates consistent. The six PNGs in `apps/frontend/public/guide/` are committed assets; production never uses the fixtures.

With the frontend running at localhost:3000:

```sh
# Refresh screenshots after relevant UI changes, and check the guide.
UPDATE_GUIDE_SCREENSHOTS=1 npx playwright test e2e/user-guide.spec.ts
# Check info-icon navigation, section anchors, image loading and mobile layout.
npx playwright test e2e/user-guide.spec.ts
```

The browser test checks the guide UI with fixtures; it does not establish external email, image upload or Google OAuth availability. The user-facing guide intentionally describes those features without exposing backend setup details.
