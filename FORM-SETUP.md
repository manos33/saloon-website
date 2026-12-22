# Saloon reservations

## What runs where

Guests use the website at `saloonbeachbar.com`. Staff use `https://saloonbeachbar.com/admin/` with their existing Supabase email and password. Menu editing, price changes, combinations, translations and settings are in the same dashboard. The menu project remains responsible for displaying the menu and hosting its own images.

The website submits JSON to `/api/reservations`. A Netlify Function validates the request and saves it to the existing Supabase project. Booking data and mail jobs are inserted in one database transaction. There is no Web3Forms fallback.

## Supabase setup

The configured project reference is **sxurflrazvrjvuswlavs**. Compare it with the dashboard project URL before running SQL. The matching local files do not establish which migrations have run online. Export the database and separately copy Storage files before changing the project. Never put backups or keys in Git.

1. In Supabase SQL Editor run [check-project.sql](supabase/check-project.sql). This only reads metadata. Choose one path below.
   - **Existing combined dashboard** with bookings already installed and no booking_tools yet. Apply [upgrade-admin.sql](supabase/upgrade-admin.sql) once before deploying. It contains both December 22 migrations. If using a migration runner, apply the two numbered migrations in order instead. Check the project again before deploying.
   - **Existing Menu Studio** with collections, staff and menu_editor true and bookings false. Run [the reservations migration](supabase/migrations/202612210001_reservations.sql) once. This preserves current menus, uploads, users and history. Then run [upgrade-admin.sql](supabase/upgrade-admin.sql).
   - **Existing V3 menu** with menu_v3 true and collections false. Follow MENU-ADMIN.md in the correct menu repository first. Apply supabase_studio_v4.sql, supabase_catalog_v5.sql, supabase_service_v6.sql and supabase_analytics_v7.sql in order. Then apply the reservations migration once followed by [upgrade-admin.sql](supabase/upgrade-admin.sql). For earlier or partially upgraded menus, identify the applied scripts before proceeding. Never run the original seed on an existing menu.
   - **Empty project** with all checks false. Run [clean-install.sql](supabase/clean-install.sql) once as a single transaction. It contains menu setup through V7, the original menu seed, the menu-images bucket, reservations and the dashboard upgrades. Skip all individual migrations. Review the draft, prices, hours and links before publishing. The seed cannot restore previous custom edits or uploaded photos.
   - **Bookings already present**. If all checks are true skip the installation. If booking_access or delivery_tracking is missing, compare schemas before upgrading. Do not rerun creation scripts or delete tables.
2. Enable email/password sign-in, disable public signups for this staff-only project and create or locate your account under Authentication → Users. Copy its UUID. Run [first-owner.sql](supabase/first-owner.sql) with that UUID. Colleagues can only update availability. An owner also needs a row in public.reservation_staff to manage bookings. To revoke booking permission, delete that user's reservation_staff row. In **Settings → Staff access**, assign **Reservations only** to dedicated booking staff. This role grants booking access without a reservation_staff row and replaces the previous role. Remove the role to revoke access. Only owners with booking access can set limits.
3. Rerun the check. All fields should be true. In Authentication → URL Configuration set the site URL to https://saloonbeachbar.com and allow https://saloonbeachbar.com/admin/ for staff redirects. Leave the private saloon schema outside the exposed Data API schemas. The server calls functions in public.

### If you want a complete reset

Keep the existing project until a replacement is working. Create a separate empty project and use the empty-project path. Update the URL and public browser key in admin/index.html and admin/menu/cms-loader.js here and in admin.html and cms-loader.js in the menu repository. Update the URL in server/reservations.mjs and replace the server key. Recreate staff, copy needed images, check stored URLs and test both sites before retiring the old project. Deleting the project also destroys Auth, Storage, keys and hosted backups. [Supabase deletion guide](https://supabase.com/docs/guides/platform/delete-project) and [backups](https://supabase.com/docs/guides/platform/backups).

## When ready to deploy

1. In [Resend](https://resend.com/domains), verify the sending domain using the DNS records Resend provides. Create a sending key restricted to that domain. Keep existing inbound mail records intact.
2. In the **main site's** Netlify project, add these environment variables for Functions in the production context. Never place secrets in the public HTML, browser scripts, chat or Git. Use separate resources for test deployments.

   | Variable | Value |
   | --- | --- |
   | `SUPABASE_SERVICE_ROLE_KEY` | Server-only secret key for the same project. The legacy service role key also works. |
   | `RESEND_WEBHOOK_SECRET` | Signing secret for the Resend delivery webhook |
   | `RESEND_API_KEY` | Resend sending key |
   | `RESEND_FROM` | For example, `Saloon Beach Bar <reservations@saloonbeachbar.com>` after domain verification |
   | `SALOON_STAFF_EMAIL` | Monitored staff mailbox, for example `saloonbeachbar@gmail.com`. Guest replies go here. |

Configure a [signed Resend webhook](https://resend.com/docs/webhooks/verify-webhooks-requests) at https://saloonbeachbar.com/api/reservation-delivery for email.delivered, email.delivery_delayed, email.failed, email.bounced, email.complained and email.suppressed. Only events tagged for Saloon reservations update the queue. A permanent rejection or complaint needs attention, never automatic resending.

3. Deploy the main site with `netlify.toml`. The public files are in `dist` and all three functions are required. Verify that staff can log in at `/admin/` and read the reservation list. Check the scheduled function in Netlify. The copy of Supabase JS in `admin/` is version 2.120.1. The dashboard uses the public anonymous project key for login and menu operations.
4. After checking the main dashboard, deploy the menu project after copying cutover/_redirects to its repository root as _redirects. The three rules redirect the old admin URLs to the main domain. They use forced redirects to override the existing static page. Existing sessions on the menu origin will require a new login on the main site.
5. For an authorized live check, submit a test request with an inbox you control. Check for the staff notification, pending receipt and decision email. Verify both the Resend activity log and the destination inbox. A provider acceptance does not prove delivery.

## Staff workflow

- **Pending** shows new requests. A badge and a notice indicate changes. The dashboard checks every 30 seconds while visible. Use Refresh to check immediately. The Today filter follows the service date in Kos. The midnight slot belongs to the preceding service date and emails show its actual calendar date.
- Select a calendar date to see all visits that day. Confirmed and completed visits count towards guest totals. Pending requests are shown separately. **Capacity** sets separate guest limits for tables and sunbeds, by arrival hour or service day. Blank means unlimited. Zero prevents new confirmations. Capacity does not model seating duration or individual table assignments. Enter exact numbers for 6+ requests before confirming with a limit.
- **New booking** records phone or walk-in guests as confirmed. Walk-ins can use the current arrival hour. Manual bookings never send guest emails. Use **Edit** on pending or confirmed bookings. Changes do not trigger a new email, so contact the guest directly about updates.
- For website bookings, **Confirm**, **Decline** and **Cancel booking** queue the corresponding guest email. Expired arrivals cannot be confirmed. Edit the time if the guest agrees to a new slot.
- **Collections → History → Staff activity** shows the last 100 staff actions across menu collections, availability, access and reservations. Booking entries use reference numbers.
- After the scheduled arrival, **Mark completed** records attendance without sending an email. **No-show** ends the workflow without a review invitation.
- For website bookings under **Completed**, choose **Send thank-you** and confirm to email the guest once, or **Close without email** to skip it permanently. The review link comes from the menu's feedback page. Ask for honest feedback and follow [Google's review policy](https://support.google.com/contributionpolicy/answer/7400114) when choosing whom to invite.
- Guest emails follow the selected website language. Staff alerts are in English. Reply to an alert to contact that guest.

## Mail and operations

The site tries to send queued mail immediately. The scheduled function checks every five minutes and retries with increasing delays. Each message uses a stable Resend idempotency key. Only the server can authorize state changes. Duplicate decisions cannot generate duplicate jobs. Obsolete pending notices and confirmations are skipped when the booking moves on.

The dashboard reports queued, retry pending, accepted, delivered, delayed, bounced, failed, suppressed, complained, superseded or needs attention. If a message needs attention, inspect the Resend log before contacting the guest manually. Automatic attempts stop after nine claims or 23 hours. Do not retry expired jobs blindly. The provider's [idempotency window](https://resend.com/docs/dashboard/emails/idempotency-keys) is 24 hours. If volume approaches the [sending limit](https://resend.com/docs/knowledge-base/account-quotas-and-limits), check the queue and plan capacity before the busy season.

The form limits repeat requests by email and hashed IP address. Guest information remains in Supabase until deleted. Set an appropriate retention period for reservations and remove staff access when roles change. Deleting a reservation also removes its associated email jobs.
