# Location tools (foreground foundation, Build 241 staged)

Location check is a user-initiated, one-reading preview in Settings. It does not
automatically save a place, expense tag, workout route, location history or E.V.A. memory. Checkpoint 2 adds a separate reviewed Save visit action.
Nothing runs on app start or in the background. Location is independent of
Bluetooth/watch readings. Device/browser location services may use their own
network-aware providers; LIFE EXP itself does not send readings to a server.

The Android APK uses a native LocationManager bridge instead of enabling
WebView geolocation. The bridge is available only on the bundled local app
page. Android asks for coarse/fine foreground access only on user action;
approximate access is usable for a manual preview, and precise access is never
assumed. The user may cancel or leave the app. The request times out after
30 seconds, stops listening immediately on first valid result or cancellation,
and stops when paused while collecting. A permission dialogue may temporarily
pause the Activity; the gate waits for the matching foreground resume. The
JavaScript token is additionally invalidated on navigation, logout, account
change, app visibility loss and cancellation. Prompts can be completed without
starting a cancelled or expired collection. No background location permission,
service, boot receiver, persistent location consent record or log was added.

The PWA uses a one-shot browser geolocation request only on the real pressed
button, with maximumAge=0 and a bounded timeout. A browser does not expose a
cancel operation for getCurrentPosition; the app discards and ignores any late
result. It never uses continuous watchPosition during this checkpoint. Device
and browser permission settings remain under user control.

A fix must have finite valid latitude, longitude, reported accuracy and a
fresh timestamp. Altitude, speed, heading, device identifiers and provider
metadata are discarded. Accuracy is displayed explicitly as an estimate;
approximate results are not treated as precision GPS. Checkpoint 1 did not add location fields to backup or app storage. Checkpoint 2 adds the explicitly saved diary described below. The separate reusable calculation
core already tests conservative route distances and future manual tag shapes,
but does not perform tracking.

Tests: 358 JavaScript tests; 6 new location controller tests plus 5 foundation
calculation tests; host Java request gate tests and full Android Java compile.
The app UI was tested in 320px dark and 390px light synthetic browser sessions,
using actual browser one-shot synthetic geolocation and a mocked native bridge
for request, approximate result, cancellation, navigation and denial. Actual
Android permission dialogue, GPS fix, OS battery/accuracy behavior and
hardware are not physically verified. No real user data was used.

Next steps: optional transaction tag saved safely with the specific record;
explicit foreground GPS workout route; separately consented count-only E.V.A.
location categories. Do not introduce always-on location collection or
automatically share raw places.


## Checkpoint 2: manually saved visits

- Settings > Location diary > Check location receives only a one-shot preview.
  Selecting Save visit and entering a private label explicitly records that
  preview. Cancel/leave/discard never records it. No hidden observation,
  background permission, route capture, upload or E.V.A. learning is added.
- Each visit has a random local ID, a 1–80 character label and a normalized
  latitude/longitude, reported accuracy and capture timestamp. Maximum 500
  records, no silent eviction. Unreadable/invalid or duplicate-ID storage
  fails closed. Search matches label or local YYYY-MM-DD date.
- The saved list offers reviewed delete and clear-all confirmation. Writes check
  same account and last reviewed storage bytes; storage is not an atomic
  multi-tab CAS. A failed write does not claim success.
- Full save files include location records as an optional section, with an
  explicit sensitive-data warning and export confirmation when visits exist.
  The import review shows saved-visit counts and replacement warning. Older
  files without this section preserve existing local visits. A present empty
  section explicitly clears them after import confirmation. Raw recovery
  warnings cover sensitive location bytes. Backups remain unencrypted.
- Synthetic 320px and 390px light/dark browser tests cover explicit save,
  cancel, label/date search, delete/clear confirmations, backup warning and
  export, and both legacy and new restore. No real coordinates were used.
  Native permission/hardware and APK runtime are not physically tested.

## Optional expense location tags (checkpoint 3)

- Only the ordinary expense form exposes an optional one-shot check. No GPS request occurs when the form opens, when an expense is imported, or when a receipt is scanned. Income, transfers and linked debt payments cannot acquire this tag.
- The current fix is presented locally with estimated accuracy and capture time. It is not assumed to be the place or time of a past purchase. The existing expense Save action is the explicit commit. Closing the draft, switching context, or hiding the page cancels/discards a new location draft. A stored tag is retained until explicit removal and save.
- Location metadata is embedded as `locationTag` on the exact reviewed transaction row, with only latitude, longitude, rounded accuracy and epoch timestamp. No external index, separate coordinate storage or orphan tag is created. The same finance JSON compare/readback write commits both row and tag. Editing preserves the tag, removal or deletion removes it with that record; attaching new coordinates never changes the amount or accounting calculations.
- The location marker in transaction history does not reveal coordinates. Ordinary transactions CSV and receipt image exports exclude the tag; full/finance JSON backups include it only after a sensitive-data warning/confirmation. Full and finance imports strictly validate tags (legacy records without tags remain supported). Raw recovery may include sensitive original bytes and warns before export. Restoring finance replaces the tagged rows rather than merging them.
- No online geocoding or map service, background location, model access, or raw location upload. This remains a synthetic-tested prototype until verified on a physical Android phone and packaged with the full batch.

## Checkpoint 4: foreground outdoor GPS route

Health > Workouts > Outdoor route opens a separate tracker. Only a trusted
Start route button starts capture. There is no collection on launch, viewing
the page, import, E.V.A. observation or background work. The PWA requests a
high-accuracy foreground watchPosition and clears the exact watch on stop or
context change. Android requests a single precise GPS fix at a time via the
bundled local-page bridge, waits ten seconds between successful fixes, and
retains no native history. It does not use network-provider fixes for routes.
Each request has a native 30-second timeout. The Android route is cancelled
on Activity pause, including interruption by a permission prompt: the user
must deliberately start again afterwards. A denied/approximate permission
cannot silently start precise capture. The native one-shot check and expense
tag behavior remain unchanged.

The session stops after at most two hours/2,000 retained points, or earlier
when storage capacity would be reached. Navigation, background/lock,
logout, profile/permission context change and page close discard the unsaved
session. An uncertain GPS movement, bad accuracy (>50m), invalid timestamp,
implausible speed (>35m/s), or stale fix is omitted. Gaps longer than two
minutes create separate segments; their distance is not fabricated. The
local SVG trace uses no map tiles or network. There is no calorie, step,
health diary or watch-workout mutation; possible duplicate activity is
explicitly disclosed. A stopped session must have measurable distance before
the user can explicitly save. Up to 40 routes and 12,000 total retained points;
no automatic eviction. Saved distance is recomputed from exact validated
points, not an imported total. History allows review of each route and
confirmed deletion; exports carry sensitive-coordinate warning and full
restore preserves legacy route bytes when the section is absent. The
finance and watch-only backup formats do not include route history.

Synthetic tests exercise start/stop/save, token isolation, native pause,
time/point limits, invalid data and backup compatibility. Native Java
compilation succeeds; actual Android runtime, GPS accuracy and battery
behavior require physical verification. No actual user coordinates used.

## Checkpoint 5: separately consented E.V.A. routine observations

The E.V.A. settings now offer an optional, separately confirmed routine
count source. It is off by default for both existing and newly created
profiles, even when basic learning is enabled. Select Work, Errands, Exercise
or Personal and explicitly enter a reviewed total for today's category.
Saving replaces that category's daily count (0 removes it); no repeated
increment from re-opening a screen or saving a location. No coordinates,
visit labels, routes, location times, identifiers, expense information or
watch data are passed to this routine source. It does not read a location
storage key at all, infer activity, or collect in the background. The only
retained information is a local calendar day and explicitly recorded
category totals (1–20). Missing categories are unknown. Up to 90 days
retained, with expiry on enabled review; totals are displayed for review.

The optional strict routine field extends the existing scoped v1 learning
record, so existing consent and daily task/meal/workout summaries stay intact.
Routine observations can be paused or erased separately; the main learning
off switch prevents all collection and full memory reset clears both.
Full-save import pauses and clears learning, with the existing exact-byte
failed-restore recovery behavior; backups exclude learning memory. Account,
date, visibility, dialog and stale-storage guards fail closed. This is
deterministic local memory, not a conversational AI model or online learning.
No precise location data is shared with E.V.A. or transmitted.
