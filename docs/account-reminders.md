# Account management and reminders

## Deployment

Apply migration `0006` using the [staging procedure](staging.md) before deploying the updated API. The migration adds optional profile and link fields and defaults reminders to enabled. Existing accounts retain sign-in access without verification. Verification is available from Profile.

Configure the following on the backend only.

| Variable | Value |
| --- | --- |
| WEB_ORIGIN | Canonical HTTPS frontend origin from ALLOWED_ORIGINS, without a trailing slash |
| MAIL_FROM | Sender on a verified Resend domain |
| RESEND_API_KEY | A sending key from Resend |

[Render free services](https://render.com/docs/free) restrict common SMTP ports. Taskly uses the [Resend HTTPS endpoint](https://resend.com/docs/api-reference/emails/send-email). Disable link tracking for these messages. Without mail settings the request returns 503. A 202 response accepts a request for background processing and does not guarantee delivery. Delivery failures log a generic error. After deploying, test both email flows with an authorized mailbox.

## Account behavior

All routes use the existing /api/v1 prefix. Profile and account operations use a bearer token. Public email actions use the same client and origin checks as login.

| Method and route | Behavior |
| --- | --- |
| POST /auth/forgot | Accept an email address and give a generic response |
| POST /users/me/verify | Request a link for the signed-in address |
| POST /auth/verify | Consume a verification token |
| POST /auth/reset | Consume a recovery token, set a new password and revoke all sessions |
| PATCH /users/me | Edit display_name or reminders_enabled independently |
| POST /users/me/revoke | Revoke all sessions, including this device |
| DELETE /users/me | Require the current password and deactivate the account |

A link expires in 30 minutes. A newer request supersedes the previous link of the same kind. Only digests are stored. The browser reads the token from the fragment, removes it from history and requires a form submission. Recovery also confirms ownership of the email address.

Signing out leaves edits on the device. Sign back in with the same account to resume syncing. Profile offers a private JSON snapshot of local workspace records including pending operations and recovery copies. Store the file securely. It is not an automatic restore mechanism.

Deletion is a soft deletion. It removes the login identity, revokes sessions and retains workspace rows and local copies. Registering the address again creates a distinct account. This is not permanent data erasure. The app blocks deletion with local pending operations or conflicts. Other devices may hold unsynced edits that the current device cannot detect. Sync and export on every device first. Guest data remains separate.

## Alerts

Settings separates the account preference from the device notification grant. Guest preferences and appearance stay local. Changes from another device take effect after profile refresh. Remote session changes also require connectivity. No remote push service is used.

Android stores the current schedule and uses an inexact alarm for the nearest UTC instant. Task updates, sync, boot and timezone changes reconcile the schedule. Battery management can delay delivery. Android stops scheduling after sign-out. The browser checks while the app is open. Background throttling, closed tabs or sleep can delay alerts. Delivery is tracked per workspace, task and instant on each device. Distinct devices may each notify once.

## Verification

Local PostgreSQL 17 preserved an existing synthetic user and list across 0005 to 0006. Tests covered invalid, expired, reused and wrong-purpose tokens, session revocation, profile updates, deletion and mock mail delivery. An isolated browser exercised the account lifecycle. The Android API 37 emulator retained an existing guest task through upgrade. The same scheduled instant survived an India to New York timezone change, fired once and retained the same notification timestamp after reload and timezone restoration.
