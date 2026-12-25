# Offline workspaces and synchronization

Guest mode continues using the original SQLite tables or browser localStorage.
Signing in opens an account-specific workspace. The signed-in snapshot lives
in IndexedDB on web and a separate SQLite sync_state row on Android. The first
open reads the previous account tables and validates list, task and habit
references before saving. The previous tables are retained. Existing account
records queue automatically for that account.

## Import and recovery

On the first sign-in with guest records, review the counts and choose Import
copies or Skip. Reopen Sync details to preview after skipping. Guest IDs are
mapped deterministically per destination account and references follow the
mapping. An import commits its snapshot, backup, queue and completion marker
together. It copies lists as distinct lists, so two lists can share a name.
Guest changes after import stay separate. Signing out keeps pending changes
for the original account. Clearing app storage can destroy unsent changes.

Download recovery copies from Sync details to keep the guest backup and
conflicting versions as JSON. This file contains private data. It is not a
full database export. Neither account sign-out nor sync clears guest data.

## Protocol

Both /api/v1/sync endpoints use the active account from the access token.
Apply Alembic revision 0005 before updating clients. Keep VITE_TEST_WORKSPACE
false. That separate Phase 6 test adapter bypasses the offline queue.

- POST /push accepts an operations array (up to 50). Each operation includes
  operation_id, entity, id, base, data and optionally created_at. Use zero
  for first creation and null data for deletion. The base is the opaque sync
  version from pull or acknowledgement, distinct from ORM row versions.
- An acknowledged operation and its per-user receipt commit together.
  Retrying the same request returns the original acknowledgement. Reusing
  an ID for other content fails. Failed records do not erase other edits.
- GET /pull?cursor=0 returns a full snapshot with reset=true, including
  tombstones. Save the cursor in the same transaction as the merged records.
  A cursor ahead of the head or over 50,000 sequence values behind resets.
  Triggers track both REST and sync updates. Task versions include subtasks
  and reminders. Habit entries have separate versions.
- Account writes and pull snapshots use the same owner lock. Apply parents
  before children and delete children first. A parent delete with surviving
  children is blocked. A stale edit cannot revive a deleted record.
- Dirty rows survive incoming pulls. A version mismatch preserves both
  versions for review. Keeping a local edit retries against the reviewed
  remote version. Choosing the server archives the local copy. Invalid or
  deleted targets cannot be overwritten from stale data.

Launch, foreground, reconnect, manual refresh and active polling trigger sync.
Failures retry with exponential delay capped at one minute. Edits survive
restart, but cold-start sign-in still requires network verification. No
background worker runs while the app is closed. The snapshot is rewritten
as a single unit and the server retains tombstones and receipts. Review
storage usage for large workspaces before release.
