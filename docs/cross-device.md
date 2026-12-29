# Phase 10 test record

Tested a disposable Android API 37 emulator and an isolated Edge profile against the Phase 9 staging services. All records were synthetic.

## Build the side-by-side APK

From frontend with the normal web environment and dependencies installed, run:

```powershell
npm.cmd run build
npm.cmd run android:sync
Set-Location android
.\gradlew.bat assembleStaging
```

The debug-signed package at `app/build/outputs/apk/staging/app-staging.apk` uses `com.taskly.personal.staging` and the staging HTTPS endpoint. Use sample accounts only. Its storage is separate from the normal app. Do not uninstall the normal app to test it.

## Results

- Installed staging fresh. Separately upgraded the previous normal debug build in place on the emulator. A guest task and forest theme survived.
- Created a task on the website and completed it offline in Android. One queued change became one completed task with the same UUID on both clients and no pending changes.
- Exercised the app's data services for a list rename, subtask completion, reminder change, deletion, habit rename and check-in. Five queued operations survived an offline process restart. After reconnect and Retry connection, both clients matched and displayed a two-day streak. Signed-in cold startup requires a connection for session renewal.
- Switched to a second synthetic account on both clients. Only its default list appeared after sync, with no tasks or habits from the first account.
- Reproduced a stale SQLite connection after WebView reload. After the fix and an in-place staging update, reloaded without reseeding. The task and habit log persisted. Guest widget snapshots refreshed after task completion. Signed-in records stay out of the guest widget cache. Launcher rendering and physical phone behavior were not tested.
- Rechecked account sync with the fixed APK. Both clients showed two completed tasks and zero pending changes. All three frontend automated tests passed.

