# Deploy to Vercel + Render

This repository includes a Vercel configuration at `apps/frontend/vercel.json` and a Render Blueprint at `render.yaml`. These files prepare the deployment; they do not create accounts, connect GitHub, provision Atlas, or publish the application automatically.

## Architecture

```text
Browser → https://YOUR-FRONTEND.vercel.app
          ├── pages: Next.js on Vercel
          └── /api/* → https://YOUR-API.onrender.com/*
                        ├── NestJS API + calendar job worker
                        ├── MongoDB Atlas
                        ├── Google Calendar API
                        └── Cloudinary
```

The `/api` proxy keeps authentication cookies on the frontend origin, so the default `vercel.app` and `onrender.com` hostnames work together with SameSite=Lax. Google consent must return to the frontend's `/api/google-calendar/callback` for the state cookie to accompany the callback. Both session cookies and the OAuth nonce remain HttpOnly. API responses are marked `private, no-store`.

No custom domain is required for this setup. Keep using one stable frontend production URL: `FRONTEND_URL` is an exact allowed origin, without a trailing slash. Arbitrary Vercel preview domains are intentionally not authorized against the production API; use a separate staging backend/database for previews.

## 1. Push the repository to GitHub

Commit the source, `package-lock.json`, `render.yaml`, and `apps/frontend/vercel.json`. Do not commit `.env`, `.env.local`, `.env.production`, `.local/`, or generated deployment credentials. The ignore rules cover those paths. The production example files contain placeholders only.

The application targets Node.js 24 through package `engines`, `.node-version`, and the Render Blueprint.

## 2. Prepare MongoDB Atlas

Create an Atlas cluster and an application database user. Copy its driver connection string, insert its credentials and an explicit database name such as `everafter`. Percent-encode special characters in usernames/passwords. Allow the Render service's outbound IP ranges in Atlas Network Access (Render shows them in the service dashboard). Use a database separate from development/tests.

Use Atlas for persistent production data. Do not use `npm run db`, `mongodb-memory-server`, or the demo seed script as a hosting startup command.

## 3. Create the Vercel project and choose its production URL

Import the GitHub repository into Vercel:

| Setting                                     | Value                                                  |
| ------------------------------------------- | ------------------------------------------------------ |
| Framework                                   | Next.js                                                |
| Root Directory                              | `apps/frontend`                                        |
| Include source files outside Root Directory | Enabled (shared workspace and root lockfile)           |
| Node.js                                     | 24.x                                                   |
| Install command                             | Set by vercel.json: `cd ../.. && npm ci --include=dev` |
| Build command                               | Set by vercel.json: `npm run build`                    |
| Output                                      | `.next`                                                |

Reserve/record the project's stable production domain. You can finish its environment values and deploy after creating Render. If the first Vercel build starts before `API_PROXY_URL` is set, it intentionally fails with a configuration message; set it and redeploy.

## 4. Create the Render backend from the Blueprint

In Render, choose **New → Blueprint**, connect the GitHub repository and use the root `render.yaml`. It creates one **paid Starter web service** named `everafter-api`. Review Render's current pricing before creating the service. Starter keeps the API/worker running; changing it to Free allows idle suspension, which pauses calendar synchronization.

The Blueprint sets:

- Build: `npm ci --include=dev && npm run build -w @everafter/backend`
- Start: `npm run start -w @everafter/backend`
- Root: repository root (leave Render's Root Directory empty)
- Health check: `/health`, which checks MongoDB connectivity
- `NODE_ENV=production`, Node 24, one instance
- Independent generated JWT access and refresh secrets

Supply these prompted environment variables:

| Variable                      | Value                              |
| ----------------------------- | ---------------------------------- |
| `MONGODB_URI`                 | Your Atlas connection string       |
| `FRONTEND_URL`                | `https://YOUR-FRONTEND.vercel.app` |
| `GOOGLE_TOKEN_ENCRYPTION_KEY` | 64 hex characters, generated once  |

Generate the encryption key locally, then paste it into Render's secret environment field:

```sh
node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"
```

Keep that encryption key stable across deployments so stored Google tokens remain readable. Never use Render's generic generated string for this variable: the app specifically expects 32 bytes encoded as hex. JWT secrets are generated automatically and do not have that encoding requirement.

Render supplies `PORT`; the API listens on `0.0.0.0`. You do not need `BACKEND_URL` for this deployment. Optional integration variables can be added later; login and event planning work before those integrations are configured.

Wait for `https://YOUR-API.onrender.com/health` to return `{"status":"ok"}`. If it does not, check Atlas connectivity, environment variables and build logs.

### In-app invitations (no email setup required)

The event invitation form defaults to **In-app invitation**. The owning team enters the guest's account email; the guest signs in and opens **Invitations** in the navigation to accept and join. New guests can register with the invited address and then see their invitations. No message is sent to their email inbox, and no Gmail, Resend, SMTP or DNS configuration is required.

Only the matching account can view or accept an in-app invitation. Joined guests disappear from the pending list, repeated invitations share one record, and ended/deleted events are excluded. The optional **Email invitation** delivery method continues to use the providers below. Existing email-only invitations are not automatically converted; the host can send an in-app invitation to the same address.

Deploy both the updated frontend and backend. The new optional invitation field and index are additive; no data migration is required.

### Invitation email using Gmail API (no custom domain)

Render Free can send through Gmail over HTTPS. This uses one app-owned sender account for all invitations; guests do not need to connect Gmail. Google Calendar authorization is independent.

1. In [Google Cloud](https://console.cloud.google.com/), enable **Gmail API** in the project containing your OAuth client. You can reuse the existing Web application client by adding another redirect URI, or create a separate client/project for mail.
2. Configure Google Auth Platform consent for the sending account. For a new sender-only project, Google documents **Personal** audience mode, which restricts authorization to the project creator and avoids the seven-day testing-token expiry. Do not change the existing Calendar project to a sender-only audience. If using an External project in Testing, add the sender as a test user; its Gmail authorization expires after seven days. For durable authorization, use the appropriate Personal or production setup and comply with any verification requirements shown by Google. Recipients do not need to be OAuth test users.
3. Use a **Web application** OAuth client. Add this exact authorized redirect URI, retaining existing Calendar redirects:

   ```text
   http://127.0.0.1:53682/oauth2/callback
   ```

4. In your local `apps/backend/.env`, set `GMAIL_CLIENT_ID`, `GMAIL_CLIENT_SECRET`, and `GMAIL_FROM` to the plain Gmail address you will authorize (for example `vedantkhamar975@gmail.com`). The client ID/secret must belong to the same client used for authorization. These variables are separate from Calendar settings even if you copy the same client credentials.
5. From the repository root run `npm run gmail:authorize`. Open its URL in a browser on the same computer, sign in to the configured sending account, and grant the requested send permission. The helper uses a loopback callback, state and PKCE, checks the signed account identity, and saves the refresh token to `.local/gmail.env` with owner-only permissions. It does not send an email. The file is ignored by Git. For reauthorization, remove the old file first; the helper will not overwrite it.
6. Copy these four values privately into **Render → backend → Environment**:

   ```dotenv
   GMAIL_CLIENT_ID=your_oauth_client_id
   GMAIL_CLIENT_SECRET=your_oauth_client_secret
   GMAIL_REFRESH_TOKEN=token_from_local_gmail_env
   GMAIL_FROM=vedantkhamar975@gmail.com
   ```

7. Deploy the updated backend, then send an invitation to a guest you intend to invite. Unlike Resend’s test sender, Gmail API can send to other recipients, subject to Gmail account limits. Check the sender’s Sent folder and the recipient’s inbox/spam folder.

A nonempty `GMAIL_REFRESH_TOKEN` selects Gmail before Resend or SMTP. The app requires the other Gmail fields and never falls back to another provider after a failed send. Remove obsolete Resend/SMTP secrets from Render after switching. `EMAIL_FROM` and `SMTP_FROM` do not control Gmail delivery.

The helper requests Gmail send permission plus OpenID/email to verify the sender, not inbox access. Keep tokens and client secrets private. A Gmail authorization HTTP 400 can indicate an expired/revoked refresh token; rerun the helper. A delivery HTTP 403 can indicate the Gmail API is disabled, missing send permission, or an account restriction. Account limits still apply; this is intended for small-volume invitations, not bulk mail. Provider acceptance is not an inbox-delivery guarantee.

References: [Gmail sending API](https://developers.google.com/workspace/gmail/api/guides/sending), [Google audience settings and token lifetime](https://support.google.com/cloud/answer/15549945).

### Alternative: invitation email using Resend

Render Free [blocks outbound SMTP ports 25, 465 and 587](https://render.com/docs/free).
Use the Resend HTTPS integration for invitations:

1. Create a Resend account, [verify a domain you own](https://resend.com/domains), and create an API key with sending permission.
2. In the Render backend's Environment settings, add `RESEND_API_KEY` and `EMAIL_FROM`, for example `Ever After <events@yourdomain.com>` (no surrounding quotes in the dashboard).
3. Deploy the updated backend and resend an invitation after its one-minute cooldown.

`EMAIL_FROM` must use your verified domain; your Gmail address cannot be the sender.
For an initial test only, `Ever After <onboarding@resend.dev>` can send to the email address associated with your Resend account. Sending to other guests requires domain verification.

When Gmail is unset and `RESEND_API_KEY` is set, the app uses Resend HTTPS and ignores SMTP settings. Without it, the existing SMTP integration remains available for local development or paid hosting. A failed API request does not fall back to SMTP. Remove unused SMTP credentials from Render and revoke any exposed app password.

Failures leave the invitation marked FAILED. Backend logs include the Resend HTTP status without email content or secrets: 401 indicates an API key problem; 403 can indicate sender/domain or account restrictions; 429 indicates a rate limit. Check the Resend dashboard for delivery details. Provider acceptance does not guarantee inbox delivery.

## 5. Finish Vercel environment setup and deploy

Set these in Vercel's **Production** environment:

```dotenv
API_PROXY_URL=https://YOUR-API.onrender.com
NEXT_PUBLIC_API_URL=/api
```

`API_PROXY_URL` is a server/build-time value containing the Render HTTPS origin only, with no credentials, query or path. `NEXT_PUBLIC_API_URL` is browser-visible and must remain `/api` for this architecture. Do not put database credentials, JWT secrets, Google secrets or Cloudinary secrets in Vercel/public variables.

Deploy or redeploy Vercel. Rewrites and public environment values are compiled during the build; changing them requires another deployment. Visit `https://YOUR-FRONTEND.vercel.app/api/health` and confirm the same healthy response. Then register and sign in through the frontend.

## 6. Enable Google Calendar, location maps and image uploads

In Render, add:

```dotenv
GOOGLE_CLIENT_ID=your-client-id
GOOGLE_CLIENT_SECRET=your-client-secret
GOOGLE_REDIRECT_URI=https://YOUR-FRONTEND.vercel.app/api/google-calendar/callback
CLOUDINARY_CLOUD_NAME=your-cloud-name
CLOUDINARY_API_KEY=your-api-key
CLOUDINARY_API_SECRET=your-api-secret
```

Enable Google Calendar API and configure the OAuth consent screen. Add the **exact frontend callback URL above** to the Google Web Application OAuth client's authorized redirect URIs. Use your test Google account while the consent screen is in testing mode. The backend automatically scopes the nonce cookie to `/api/google-calendar` for this callback.

Do not set the callback to the Render domain when using the Vercel proxy: that domain will not receive the browser's frontend OAuth state cookie. When changing domains, update Render's `FRONTEND_URL`, `GOOGLE_REDIRECT_URI`, and Google's authorized redirect URI together, then reconnect from a fresh consent attempt.

The dashboard shows due reminders for upcoming events on your team or that you have joined. While the workspace is open, it checks for new reminders once a minute and shows a notification. The default lead time is one day, and event editors can change it or turn reminders off. For connected attendees, Calendar entries use a popup at the chosen lead time and include the current pending wishlist in the event description. To update entries synced before this release, run **Settings → Sync joined events** once after deploying.

Interactive event and wishlist maps use Leaflet with OpenStreetMap tiles. No Maps API key, map ID, or billing account is required. Redeploy the frontend after installing the updated dependencies. You can remove the obsolete `NEXT_PUBLIC_GOOGLE_MAPS_API_KEY` and `NEXT_PUBLIC_GOOGLE_MAPS_MAP_ID` variables from Vercel and local configuration. Google Calendar OAuth settings remain required for calendar sync.

Click the map to save a pin, drag it to adjust, use current location, or enter coordinates. Existing saved coordinates and optional addresses remain compatible; no database migration is needed. Address search opens OpenStreetMap in a separate tab; there is no address autocomplete. Selecting a pin, dragging it, using current location, or entering coordinates fills the location text immediately with coordinates and then the nearest available address. Manual edits cancel pending lookups. Existing “Open Google Maps” links still open the saved coordinates without using a paid API.

Maps load only when opened and display OpenStreetMap attribution. Browser tile caching remains enabled; there is no offline download or prefetch feature. Public tiles have best-effort availability and must follow the [OpenStreetMap tile usage policy](https://operations.osmfoundation.org/policies/tiles/). Use a dedicated tile provider if traffic outgrows the public service. If tiles fail, address text, current location, and manual coordinates remain available.

Upload credentials remain on Render. Image content is sent through Vercel's external rewrite to the API; verify a real JPEG/PNG/WebP upload after hosting. The API accepts up to 5 MB; platform proxy/request limits can impose a smaller effective limit and must be checked on the deployed service.

## 7. Hosted smoke checks

1. Direct Render `/health` and proxied Vercel `/api/health` return 200.
2. Register one Groom and one Bride user; sign out/in and refresh the page.
3. Create an event, edit a same-team wishlist, verify opposite-team writes return 403, and join/leave from both teams.
4. In browser Network tools, requests use the frontend `/api/...` paths. Session cookies are HttpOnly, Secure and SameSite=Lax, without an explicit shared Domain.
5. Connect Google, join an event and verify one entry appears. Edit, leave/rejoin, and delete while checking the calendar. Verify state-cookie cleanup after callback.
6. Upload a real image. Check oversize/type rejection and actual image display.
7. Check that private API responses have `Cache-Control: private, no-store` and that two browsers never share profile data.
8. Inspect Render's rate-limit behavior through the deployed Vercel/Render proxy chain. Proxy IP forwarding must be verified before enabling broad production traffic; the current default guard uses the request IP and does not blindly trust arbitrary forwarding headers.

Local proxy regression:

```sh
# Terminal 1
npm run db
# Terminal 2 (environment overrides the existing local .env files)
NEXT_PUBLIC_API_URL=/api API_PROXY_URL=http://localhost:4000 GOOGLE_REDIRECT_URI=http://localhost:3000/api/google-calendar/callback npm run dev
# Terminal 3
TEST_API_PROXY=1 PLAYWRIGHT_CHANNEL=chrome npm run test:e2e -- e2e/deployment-proxy.spec.ts
```

The proxy regression creates a timestamped test account in the development database. Run it against development only. Automated tests cannot verify hosted TLS/cookie forwarding, external consent, billing or successful Cloudinary storage.

## Scope and remaining work

These configurations do not close the transaction and calendar-worker concurrency findings in [REQUIREMENTS-AUDIT.md](REQUIREMENTS-AUDIT.md). Keep one backend instance and treat the first hosted deployment as staging until those findings and live integrations are signed off. Render deployments can briefly overlap processes during handover, so a single configured instance is not proof against every worker race.

The existing Docker configuration remains available for local/container hosting; Vercel and this Render Blueprint use native Node builds. Neither service should run MongoDB locally. No hosting credentials or real secrets are stored in deployment files.

Official references:

- [Vercel monorepos](https://vercel.com/docs/monorepos)
- [Vercel configuration](https://vercel.com/docs/project-configuration/vercel-json)
- [Vercel external rewrites](https://vercel.com/docs/routing/rewrites)
- [Render Blueprint specification](https://render.com/docs/blueprint-spec)
- [Render Node.js versions](https://render.com/docs/node-version)
- [Render free-service limits](https://render.com/docs/free)

## Local verification of these deployment changes

Both production builds passed, all 37 backend tests passed, and the dedicated Chrome proxy test passed. The browser test verified `/api/health`, separate Set-Cookie headers, registration/profile/logout, rejected untrusted Origin requests, and no-store headers through the real Next.js-to-NestJS proxy. Production Vercel configuration was checked for the HTTPS rewrite and output mode. JSON/YAML parsing passed. These checks do not claim that a hosted Vercel or Render deployment has been created or tested.

### Address lookup for location pins

Deploy the backend and frontend together for automatic address text. Authenticated `/locations/reverse` requests go through Render, which uses Nominatim reverse geocoding. No API key is needed. It is used only for user-selected points, never background scans or autocomplete. A MongoDB lease limits outbound requests across replicas to at most one per second (with a cooldown after completion); successful results are cached for 30 days and missing addresses for one hour. The UI debounces changes and retains coordinates when the provider is unavailable or busy. Old saved addresses are not rewritten merely by opening an edit form.

Optional Render settings:

```dotenv
GEOCODING_ENABLED=true
GEOCODING_BASE_URL=https://nominatim.openstreetmap.org/
```

Set `GEOCODING_ENABLED=false` to keep coordinate-only autofill, or change the base URL to a Nominatim-compatible service without a code update. The public service is suitable only for moderate usage under its [usage policy](https://operations.osmfoundation.org/policies/nominatim/): one request per second across the app, identifying User-Agent, attribution, no autocomplete/bulk requests, and no confidential data. Render identifies requests using `FRONTEND_URL`. Addresses are nearest-feature estimates and remain editable. Use a dedicated provider for higher traffic; do not bypass the shared limiter by giving replicas separate databases.
