# UPFORIT admin

## Phone web app

**UpForIt ADMIN** opens at `/mobile` and installs from Safari's Add to Home Screen using `/admin.webmanifest`. Its identity, scope and yellow smiley ADMIN icon are separate from UpForIt SCANNER. Phone visits to `/` (up to 760px) and standalone launches redirect to `/mobile`, preserving query/hash navigation; the desktop console remains at `/` on larger screens.

The phone dock opens Home, Tickets, Analytics, Accounts and More. More includes Bucket, email, competitions, settings, notifications, activity, scanner and test tools. Desktop retains its left sidebar. The graph supports a second series with an independent right-hand scale, keyboard inspection and reduced motion.

Orders use server-side filtering and pagination (25 per page), including sources, test scope, status, search and attention filters. CSV exports use the applied filters and are capped at 50,000 orders. Accounts use server-side pages of 50. Other mobile tables retain local card filtering. No private reports are cached offline.

### Admin push notifications

More → Notifications offers per-device switches for completed paid ticket orders, new Blackley’s Bucket entries and new customer accounts. On iOS 16.4+, open the installed Home Screen app, tap Enable notifications, then Allow. Send test notification confirms delivery on that device. Alerts contain generic text without customer details; tapping opens Tickets, Bucket or Accounts. Explicit sign-out removes this device subscription; expired login sessions require signing in to view details. Admin privileges are checked again before each delivery.

Configure `ADMIN_WEB_PUSH_ENABLED=true`, `ADMIN_WEB_PUSH_PUBLIC_KEY`, `ADMIN_WEB_PUSH_PRIVATE_KEY` and `ADMIN_WEB_PUSH_SUBJECT` (a `mailto:` contact) on Railway ADMIN. Generate a VAPID pair once with `web-push`; keep the private key server-only and preserve keys across releases. Set variables with deployment skipped, then release committed GitHub main. Never commit keys. `/admin-sw.js` is scoped to `/mobile`, handles push/click only and does not cache requests.

`notifications.sql` is applied at startup. The worker checks the shared database every 15 seconds, captures events from its initial enablement onward, and fans out only after each device’s opt-in time. Free orders, simulated purchases and tracked admin live tests are excluded. Saving preferences starts a fresh opt-in window. Events expire for delivery after one hour; transient provider errors retry up to five times, expired endpoints are removed, and stable tags collapse ambiguous retries. Event records are retained for seven days. No historical alert backlog is sent on activation.

Validation: `npm run check`, `npm test`, and `node --env-file=../frontend-next/.env.local scripts/notifications-integration-test.mjs`. The integration script requires a localhost PostgreSQL URL, creates/drops its own disposable database and uses a fake push transport; it does not contact Apple or send real alerts. Real iPhone receipt must be checked with Send test notification after opt-in.

Validation: admin syntax/unit suites, frontend production build, and browser fixture checks at 320px/390px for navigation, charts, search/paging, details, campaign forms, settings and Bucket. Fixture data is fictional and mutations are rejected. Live verification uses read-only dashboard views; installation on a physical phone remains a device check.

## Blackley’s Bucket guest tickets

Use **Bucket → Add a guest-ticket entry** before doors open. The buyer must request entry from their original booking email, verify an UPFORIT account with that email, provide their booking reference and DJ name, confirm they will be at doors with their USB, and understand a slot is not guaranteed. The server matches the paid NYE guest order and verified account, checks current admission eligibility, excludes live tests, and prevents repeat use of an account or booking. The draw rechecks ticket eligibility. The action only adds a draw entry and staff audit; it does not transfer an order, charge anything, or affect guest ticket access.

## Ticket scanner

The phone web app is **UpForIt SCANNER**, installed from `/scan` using Add to Home Screen. Its dedicated manifest and 180/192/512px icons open the camera-first interface in standalone mode. A confirmed admission shows an animated green tick over a dark full-screen overlay for two seconds, then resumes scanning with the camera stream retained. The most recent ticket number stays below the camera. A QR continuously held in view is suppressed until removed. Errors show a red cross and require acknowledgement; uncertain outcomes remain paused until an idempotent retry confirms the result. Future-event rehearsals show a yellow tick and explicitly say “Not admitted”. Manual entry is collapsed, and device management is under the three-dot settings menu. Camera access resumes on foreground return where permitted, with a Start camera fallback. Admission still requires an online server response; no ticket or API responses are cached offline.

`/scan` accepts signed ticket QRs and ticket numbers without selecting an event. The ticket identifies its event; cancelled/completed/ended events, held/refunded orders and void tickets are rejected. Future-event scans are labelled rehearsals until two hours before the published start. An admission is locked and consumed once. Retrying an uncertain scan uses the same request ID and returns its original success only to the same authenticated principal.

Admins use their existing dedicated-admin login. Door devices use the existing scanner enrolment/session tables and a separate host-only, HttpOnly, Strict cookie. The scanner's device controls choose the current/next event automatically for session expiry only; devices can scan any otherwise eligible ticket. Existing devices need a new activation or relink on the admin host, because storefront cookies are not shared across hosts. Existing activation QR links forward their fragment access key to this host without exposing it to server logs. Device revocation and relinking preserve the shared audit trail.

Configure `TICKET_QR_SIGNING_SECRET` as a Railway reference to `FRONTEND.TICKET_QR_SIGNING_SECRET`; reference `TICKET_QR_PREVIOUS_SIGNING_SECRETS` too when rotation overlap is used. `APP_ENV` must match the ticket environment. Production storefront `/scan` forwards here. Other storefront environments retain their existing isolated scanner unless `ADMIN_SCANNER_ORIGIN` explicitly points at an admin instance using that environment's database and keys; never point Testing at production.

Run `DATABASE_URL=postgresql://...@127.0.0.1:PORT/postgres npm run test:scanner` for isolated HTTP/database checks. It creates and removes its own local database and does not call Stripe or SendGrid. `npm run check` includes scanner server/browser syntax and `npm test` includes QR compatibility checks. The camera decoder is served locally from the pinned `@zxing/browser` dependency.

Dedicated production admin service. Uses the existing UPFORIT PostgreSQL users, bcrypt passwords, sessions, ticketing, competition records and Meta credentials. Every API read, export and mutation requires a current verified, enabled administrator. Sessions use a separate host-only HttpOnly cookie, last 12 hours, and are invalidated on logout. Writes require the configured origin; sign-in and mutations are rate limited in PostgreSQL.

## Run

`npm ci`, then `npm start`. For local development set `DATABASE_URL`, `AUTH_RATE_LIMIT_SECRET`, `ADMIN_ORIGIN=http://localhost:4310`. The existing preview link and all sample records have been removed. `DB_SSL=true` enables database TLS for Railway. Production binds to `0.0.0.0:$PORT`; local development binds to loopback.

## Production

Railway project: UPFORIT Events (`f2b0b5dd-cc1f-4b80-b7bd-c0f3939ae013`). Environment: production (`9878dca0-f0ef-4e9c-8d1a-84fe67bef158`). Service: ADMIN (`170b96b4-a69b-4bba-88ac-0aa8106cc5c9`). URL: https://admin-production-7548.up.railway.app

Validate changes, commit and push them to GitHub `main`, and release ADMIN from that committed revision through the GitHub-connected workflow. Never deploy local source using `railway up` or source uploads. If ADMIN is not connected to `main`, report the missing connection rather than bypassing it. Keep ADMIN rooted at `admin-service/` and deployed to the dedicated service above. The order-source update also requires the storefront migration described below.

Railway variables reference FRONTEND values: DATABASE_URL, AUTH_RATE_LIMIT_SECRET, EMAIL_JOB_ENCRYPTION_KEY and META_* analytics credentials. ADMIN_ORIGIN must exactly match the service's public URL. Password recovery links to the existing storefront account flow.

## Data management

Startup transactionally creates three additive tables under an advisory lock: `admin_signup_preferences`, `admin_mix_reviews`, `admin_audit_log`. No existing rows or storefront schemas are rewritten. Existing sign-ups default to Subscribed until explicitly changed. Use the Subscribed export filter for campaigns; the Email campaigns page uses this subscribed audience directly and additionally excludes campaign suppressions. Exports include a status column. The public sign-up endpoint does not undo an admin unsubscribe.

Mix edits and competition settings update existing tables and audit logs; review flags live in the new admin table. Dates are displayed in London time except settings inputs, explicitly labelled UTC to avoid daylight-saving ambiguity. Valid vote totals use the existing verified, enabled voter rules. Uploaded audio can be played; linked mixes open SoundCloud. Ticket confirmation resends enter the existing encrypted email queue. Ticket pricing remains governed by the storefront's release configuration.

## Verification

`npm run check` and `npm test`. `node --env-file=../frontend-next/.env.local scripts/integration-test.mjs` uses and removes an isolated local test database; it refuses non-local database hosts. Covers login, access control, CSRF, persistence, CSV filtering, role revocation and logout. `scripts/production-check.mjs` verifies live schema compatibility read-only without printing credentials.


## Email campaigns

The Email campaigns page saves drafts and previews, snapshots subscribed recipients at send time, and records submission outcomes and SendGrid engagement events. Defaults: UPFORIT <info@upforitevents.co.uk>, 9 Bassett Court, Leighton Buzzard, LU7 1EH. The Blackley banner is served from `/assets/blackley-email-banner.png`.

Delivery requires `SENDGRID_API_KEY` and `SENDGRID_EVENT_WEBHOOK_PUBLIC_KEY`. Configure a separate signed Event Webhook pointing to `https://admin-production-7548.up.railway.app/webhooks/sendgrid` for processed, delivered, open, click, bounce, dropped, deferred, spam_report, unsubscribe and group_unsubscribe. Preserve other brands’ existing webhooks. The server rejects unsigned events, verifies exact raw bytes, ignores unrelated campaigns and deduplicates `sg_event_id`. No event payloads, IPs or user agents are stored. Configure credentials only after approval for the production SendGrid connection.

Sending explicitly requires typing SEND and matching the reviewed audience count. Each message carries campaign/recipient custom arguments; the worker checks current subscription state again before delivery. One-click and confirmation-page unsubscribes feed the same suppression list. Campaign messages use the Email API allowance, not the separate Marketing Campaigns contact store. No contact import is required.

The queue survives restarts. Ambiguous delivery timeouts or interrupted claims become `unknown` and require manual SendGrid activity review; they are never auto-retried. Accepted submissions do not imply delivery. Rejected requests are `failed`; unsubscribed recipients are `skipped`. A campaign with failed/unknown submissions needs attention. Reports show unique recipient opens/clicks, per-link totals and recent events. Open rates may be inflated by privacy protection and bots. Reports cover campaigns sent through this admin; past external sends are not automatically backfilled.

Tests: `npm run check`, `npm test`, and the isolated local integration script. Integration coverage includes audience deduplication, exclusions, send confirmation/count races, concurrent claims, immutable queued campaigns, webhook deduplication, recipient attribution and unsubscribe persistence. No live emails are sent by tests.

## Page analytics

Traffic is recorded directly by the storefront `/api/analytics/hit` endpoint after optional-cookie consent. Client navigation and full page loads count; bots, prefetches, admin/account/API paths and repeated event IDs do not. Random visitor cookies last one year; sessions expire after one minute of inactivity, using the requested one-minute visit window. Queries, IP addresses and personal account identifiers are not stored in page-hit records. Session starts drive visits and landing-page counts; visitors are distinct random browser IDs, not verified people.

Deploy the storefront with migration `018_site_analytics.sql` before ADMIN. The migration records tracking availability; older days remain gaps, with no estimated backfill. The ADMIN database query returns hits, visitors, visits, daily buckets and top pages together, with 30-second caching and in-flight coalescing. Sales and revenue continue to use ticket records. Both Home and Analytics share the yellow area graph, scrolling date labels and keyboard/hover inspection.

## Admin ownership and Blackley’s Bucket

All future admin features belong in this dedicated service, not the frontend account-page admin. Production: https://admin-production-7548.up.railway.app/#bucket. Root `AGENTS.md` records this convention for future tasks.

Blackley’s Bucket reads the shared `bucket_entries` and `bucket_audit` tables installed by storefront migration `012_blackleys_bucket.sql`. The public signup API stays in the storefront; admin reads, CSV exports and live-draw mutations run here under the existing verified admin session, same-origin and rate-limit checks. Invalid/refunded/held tickets and disabled accounts are excluded. Draws serialize on the event row, skip absent names and cap confirmed slots at eight. The old storefront `/admin/bucket` redirects here; its admin API has been removed.

Ticket checkout recovery (20 October 2026): the Tickets & orders dialog offers “Check Stripe checkout” for pending orders. Configure `STRIPE_SECRET_KEY` using the Railway reference `${{FRONTEND.STRIPE_SECRET_KEY}}` in the same environment. Reconciliation never creates a checkout, charges a customer, or issues a refund. It verifies metadata, reference, amount and currency before associating a session, and records an audit entry. An absent session is released only after a complete Stripe listing and the last possible expiry; uncertain or incomplete results remain pending. This action shares the order advisory lock used by the storefront and worker.

Deploy migration `015_checkout_recovery_and_worker_health.sql` through the frontend/worker before deploying this admin revision. The tickets dashboard reports stale/erroring worker lanes and email jobs overdue by five minutes. The worker now retries lane-level failures and records a heartbeat only after successful work; maintenance also runs with `--email-only`.

## Real paid ticket rehearsal

Open `/ticket-test` from Tickets & orders → Live paid test. This uses live Stripe and real money, not the old simulation route. A verified, enabled administrator can buy only for their own account; POSTs retain exact-origin checks and per-admin rate limits. The price is read from the real ticket configuration (including the NYE four-for-three offer), and the admin must review the total and type LIVE PAYMENT. Public sales gates and event publication are unchanged. No marketing conversion consent is manufactured for these tests.

Set ADMIN `ADMIN_LIVE_TICKET_TESTS_ENABLED=true` only with `APP_ENV=production` and a live server-side Stripe key. The switch can disable new/retried test checkouts. Deploy migration `016_admin_live_ticket_tests.sql` and the compatible frontend/worker before enabling the admin. This feature requires those deployments because the normal fulfilment and maintenance paths must recognise the stored per-order authorisation.

The authorisation is created transactionally by the admin for one order, lasts one hour and cannot be supplied through public checkout or Stripe metadata. Its immutable Stripe session expires after 35 minutes. Cancellation, event expiry, ticket sales deadline, payment identity/amount/currency, previous holds and refund/dispute checks remain enforced. Retried submissions use the same Stripe idempotency key and parameters; after the safe creation window use the existing Check Stripe checkout action for reconciliation. The worker keeps an authorised draft-event checkout open. Successful payment goes through the normal signed Stripe webhook, ticket issuance, encrypted email job, production PDF/QR generation and SendGrid delivery. Return and downloads use the normal customer account routes; sign in to the storefront as the same admin account first.

The test page displays order/payment webhook state, issued admissions, email delivery status, merchandise entitlement and refund state. It links to customer tickets, the real scanner and the specific Stripe payment for a manual full refund. Paid test tickets are explicitly recognised by the scanner and consume admission even before event day, so duplicate rejection can be exercised. Ordinary future-event tickets retain rehearsal-only scanning. After a full refund webhook, test tickets are void and rejected. There is no reset or simulated paid state. These are real orders/revenue; refund after rehearsal. Provider accepted/sent is not evidence of inbox receipt; check the received email and its actual QR on a physical scanner.

Validation: run the existing admin HTTP/scanner suites and `DATABASE_URL=postgresql://...@127.0.0.1:PORT/postgres node --import tsx scripts/test-ticket-high-priority.ts --recovery --admin-live-test` from frontend-next. It uses disposable local SQL and a fake Stripe transport, generates a real multi-page PDF, decodes a real generated QR image, and checks fulfilment, email queue, scanning, refunds and unchanged closed sales. No real payment or outbound email is made by automated tests.

Meta reporting excludes the nine retired campaign IDs in `meta-campaigns.mjs` from insight queries, rows and all ad KPI totals. The current Tickets + Bucket live campaign and future campaigns remain included, including if subsequently paused. Meta delivery settings are unchanged.

Overview and Analytics default to seven UK calendar days including today. The 24-hour option is rolling. Meta campaign tables use calendar days, so switching from a rolling day to Meta selects Today. Graphs use hourly points up to 48 hours, then London dates. Period comparisons use the preceding equal duration. Website traffic is sitewide and consented. Mix entries relate to NYE 2026.

## Consented order sources

Deploy storefront migration `020_order_attribution.sql` before ADMIN. After optional-cookie consent, the storefront remembers the latest tagged or externally referred public visit for up to 30 days. Direct/internal/Stripe returns preserve it. Guest and signed-in checkouts snapshot allowlisted fields only while consent remains granted; retries preserve the original snapshot. Declining clears the browser cookie; existing orders retain their snapshot. No full referrer URLs or click identifiers are saved. Existing orders remain un-attributed. Tickets & orders shows source and campaign, with full details in View order. Browser-reported evidence is not proof of an ad-caused sale. The live Meta advert already has `utm_source={{site_source_name}}&utm_medium=paid_social&utm_campaign=nye2026_ticket_launch&utm_content={{placement}}` tags, verified on 24 October.

Public admin assets use ETag revalidation; authenticated JSON remains no-store. Large public artwork uses the existing Cloudinary CDN.

Meta summaries and details use the selected calendar range. The chart uses whole Meta hours and may be unavailable where repeated DST hours cannot be split. Credential errors are surfaced separately from sales and traffic.

## Event reporting

The admin service creates admin_sales_targets on startup. A target is optional, audited and independent of checkout capacity. Projections extend the trailing seven-day ticket pace to the event day. Tier availability reflects reservations, including tests.

Commercial totals exclude simulated and authorised live tests. Paid order count and average use positive-price orders currently paid. Net revenue uses payment date and deducts refunds before fees. Ticket volume includes non-void free tickets. Checkout outcomes group positive-price attempts by creation date, including repeat attempts and later refunds. Recorded campaign information cannot prove causation.

The UI loads /api/briefing, /api/report, /api/orders and /api/section behind the existing admin session checks. /api/dashboard and /api/kpis remain for compatibility. Validate with npm run check, npm test and scripts/integration-test.mjs on disposable localhost PostgreSQL.

### NYE 2026 door sales

On each compatible iPhone, sign into Payment for Stripe with the UPFORIT ticket account and enable Tap to Pay. Confirm the payment method and account before opening doors. For groups in the production scanner, choose Sell, select Early (£10), Main (£15) or Late (£20), adjust the group size (1–10) and tap the total. Staff choose the tier manually. Advance offers and online tickets are separate.

Safari requests automatic return. From the installed Home Screen scanner switch back manually after payment. The scanner keeps a pending reference locally and checks again on return. Use one scanner tab per device. An external app redirect cannot approve entry. Only admit on the animated green confirmation, then press Next sale. If unconfirmed, use Check payment and resolve any uncertainty before retrying a charge. The check covers the most recent 100 charges in ten minutes. A lost confirmation response can show already recorded on retry. Escalate that to the door lead to avoid double admission.

The existing production ADMIN Stripe key must match the app account. Scanner handoffs must match the exact live charge via the sale metadata or the Payment app description containing the unique sale reference, event, tier and quantity, with the expected GBP total. The scanner records verified payments once in admin_door_payments. These records are separate from QR admissions and advance sales reports and do not track subsequent refunds. Test the app handoff, metadata and return with an authorised physical iPhone payment before use.

### Direct Payment for Stripe sales

Use the UPFORIT ticket account. Each successful in-person GBP payment taken directly in Payment for Stripe from 17:00 on 31 December 2026 until 02:00 on 1 January 2027 (UK, end exclusive) counts once. £10 is Early, £15 Main and £20 Late. Choose Products in Payment for Stripe, select NYE Early, NYE Main or NYE Late and set quantity (1–10, one tier per transaction). The scanner uses the linked paid invoice lines or a matching product name in the Stripe charge description. The original charge must still pass all payment checks. Check the first real cart against Stats, especially two Early tickets for £20. If the app omits both the invoice link and product name, use keypad mode instead.

For keypad sales, for one person leave the description blank. For 2–10 people paying the same price enter the combined amount and put the headcount alone in + Description before taking payment. £20 with 2 means two Early entries. £20 alone means one Late entry. £30 with 2 is two Main entries and £30 with 3 is three Early entries. Use separate payments for different tiers. Do not add tips, sell other items at these prices or run live tests at these prices during the window. Check success in the payment app for direct entry. There is no ticket QR to scan for these payments.

The ADMIN process reads charges every ten seconds during the event, even with the scanner closed. It checks the Stripe application ID, live card-present capture, amount, currency and creation time. Failed, disputed and already refunded charges, scanner-tagged handoffs and other values are excluded. Repeated reads use the unique Stripe charge ID. Times shown for direct entries are payment times. Recovery rechecks the full window on startup and periodically through 24 hours after close. If sync is delayed, check Stripe before relying on totals. Later refunds do not undo physical admissions or change gross door sales.

### Door dashboard

Safari and the standalone SCANNER manifest both use /scan. Use Scan to read a QR or enter the full ticket number or just its digits. Scan and payment tones are enabled automatically. If iOS blocks playback, tap anywhere in the scanner before the first guest. Torch appears when supported by the active camera. Manual entry, Sell and Stats pause the camera. Network failures never authorise admission.

Stats refresh every 12 seconds while visible and after successful admissions. NYE totals count recorded advance check-ins and the people in verified door payments. They exclude simulated and admin test orders and do not deduct exits. Scanning continues to accept all eligible events independently. Recent activity shows the latest 20 successful NYE admissions or groups. Only an authenticated admin can see the sales figures and download a CSV snapshot. At close, resolve outstanding payment checks, refresh Stats and download the report. It is a sales summary before fees, not a Stripe payout statement.
