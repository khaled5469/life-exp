# LIFE EXP

A personal, mobile-first life and finance tracker. The app is a static Progressive Web App hosted on GitHub Pages.

## Run

Open the [live app](https://khaled5469.github.io/life-exp/) in a browser. It can be installed from a supported browser's home-screen / install menu. After a successful online load and service worker installation, the app can reopen offline. Starting with build 201, the installed web app keeps the current complete release together while a newer release downloads. In Settings, tap Check for update, then Update ready and confirm the reload when ready. Close other LIFE EXP tabs and save edits before applying. If upgrading from an older build without this button, close all LIFE EXP tabs and reopen online, then check the build number. APK updates remain separate and preserve compatible local data when installed over the same signed app.

No account connections, paid API, backend or subscription are required by the app. Records live in the browser on the current device. Clearing site data, switching browsers or changing devices can remove access to those records.

## Move your save to another device

Settings → Save Data → Export save data downloads a single JSON file containing profile details, saved avatar and cover images, custom cards, both finance spaces, calendar, meal diary, meal and workout plans, EVA tasks, and appearance preferences. On a new device, create a local login and choose **Import existing save data** on the profile setup page, or use Settings → Save Data → Import save data. The app validates the file before asking you to replace existing save data.

The file includes private receipt photos when attached and is not encrypted; keep it private. A save or finance backup containing receipts requires build 196 or newer. Receipt images are compressed locally and stored in IndexedDB, not uploaded. Your local PIN and login session are intentionally not included. Covers saved as GIF links remain links.

## EVA local briefing

The Dashboard’s EVA card provides a deterministic offline briefing drawn from finance, calendar, meal and workout plans. Its Action center also lets you create dated tasks with priority and area, edit or delete them, mark them complete, and reopen completed tasks. Open tasks appear on the calendar as shortcuts, without creating duplicate calendar records. No connected AI model, automatic actions, or background notifications are used. Save files containing EVA tasks require build 193 or newer to retain those tasks.

## Financial Planner

Finance → Financial Planner projects an available opening balance across 7, 30, 60 or 90 days. Add one-time, weekly or monthly income and expenses, adjust the start date and horizon, and optionally include the next recorded debt due dates. Plan items and projected end-of-day balances never create or change actual transactions. Overdue balances and unbilled usage are displayed separately, not automatically deducted; make a planned catch-up payment if appropriate and avoid duplicate planned debt expenses. Each finance space has its own plan, included in Save Data and Finance Backup.

## Finance

Account Manager → Upload statement reads UTF-8 CSV (1 MB / 500 rows) or a limited set of text PDF transaction tables (10 MB / 40 pages) entirely on the device. Select the columns and date/amount formats, compare the PDF result with the original, exclude transfers and potential duplicates, then confirm. No source file is retained. Scanned, encrypted, unsupported or incomplete PDF table layouts require CSV; no bank-specific format is guaranteed. No bank account is connected. PDF.js 6.5.438 legacy web modules are bundled unmodified under Apache-2.0 (assets/pdf/LICENSE.txt), from the official pdfjs-dist npm package: https://github.com/mozilla/pdf.js.

Personal and Business are separate spaces. Cash Flow tracks transactions, accounts, budgets and reports. The Cash Flow section tabs provide direct access to History (including the net cash flow chart), Accounts, Budgets and Reports. Account management groups accounts by type, shows active balances and linked records, and supports archiving without deleting transaction history. Account statistics are calculated from manual records, not connected banks. Record transfers between accounts in the same space: one record debits the source and credits the destination, with neither side counted as income or expense. Transfers appear in both account histories, the global history and CSV. Archive accounts with linked transfers rather than deleting them. Compare an actual statement balance with the ledger balance as of the statement date; the comparison never changes records. Save files containing transfers require build 192 or newer. Debt supports installment loans and postpaid bills.

- An installment's overdue estimate is the monthly minimum times missed payments, less payments already applied to overdue.
- A postpaid bill separates previous unpaid amounts, current billed amounts and unbilled usage. Monthly plan and included charges are informational and do not get counted again. Update the statement snapshot when unbilled charges appear on the next bill.
- Optional subscription tracking uses the actual start date, first payment due date, and optional paid-through baseline. Monthly dates repeat from the first due day (short months clamp); the estimated overdue is the unpaid current plan price for cycles due before today, less dated plan payments. It is not the provider's actual debt and is never added to Cash Flow. Recorded Debt payments can contribute to the estimate and optionally create a new Cash Flow expense; tracker-only history does neither. Use a paid-through baseline for already settled historical bills. The current plan price is an estimate for all tracked cycles; plan price changes and additional charges require reviewing the actual statement.
- Recording a payment updates the debt balance only. Log the cash movement separately if needed.
- Settings → Finance Backup exports both finance spaces and receipt images to a local JSON file. Restore replaces both finance spaces after confirmation; it does not change your account PIN, profile or photos. Keep backup files private.

## Health and calendar

Health includes an overview, nutrition and workout tabs with a shared week/date navigator, profile-based measurement and BMI cards, plus a manual calorie diary with a user-chosen optional target, daily history and CSV export. Plan meals separately from logged calories, then log a planned meal once; removing the logged entry makes the plan available again. Plan and complete custom workouts with duration, category, difficulty, equipment and notes. A built-in offline catalogue includes bodyweight, dumbbell, gym, mobility, cardio and sports activities; choose multiple exercises and optionally specify your own sets, reps and duration. Record optional manual wearable-reported distance, steps and exercise calories with an Aolon GT6 Pro or other device source. This does not claim direct wearable sync. Completed workouts can include optional manually reported energy burned; it is not automatically estimated or deducted from the calorie diary. No food database or medical recommendation is built in. Progress includes manual drinking-water logging, user-chosen water targets, and one actual weight measurement per date with a 30-day trend. Weight logs do not change profile measurements or the BMI gauge. All records are local to the device. See [design benchmarks](docs/design-benchmarks.md) for the account and health UX research.

Calendar shows manually saved events, open EVA tasks and debt due dates derived from the current Personal and Business balances. The due dates are read-only shortcuts to Debt, not duplicate events or notifications.

## Development

`index.html` contains the interface, styles and app logic. `manifest.json` and `service-worker.js` support installation and offline access. The layout remains in index.html; styles are in assets/app.css and classic scripts are split by responsibility (core, health, finance state, calendar/EVA, finance, portable data, profile and UI/startup). Receipt handling and the exercise library remain in their own modules. Both PWA service worker and Android build package the exact same files. The receipt OCR engine is pinned and bundled locally under assets/ocr, with licenses.

Run the regression tests with Node.js (no packages to install):

```sh
node --test tests/*.test.cjs
```

Test UI changes at mobile screen sizes and verify existing local records remain readable. Increment the Settings build sequence only for committed changes. When changing cached app assets, bump the service worker cache version.

## Android alpha APK

The Android source and reproducible free SDK build are in [android/README.md](android/README.md). The APK bundles the PWA and uses separate local storage. Transfer save data through Settings → Save Data rather than expecting browser data to appear automatically in the APK.

### Synthetic demo data

Generate a clearly fictional portable save for local test profiles: node tests/fixtures/demo-save.cjs 2027-01-01 > demo-save.json. It covers both finance spaces, transactions, transfer, debts, budgets, planner, calendar, meals, workouts, reported exercise energy, water, weight and EVA tasks. Import only into a separate test profile because full import replaces existing data. Never send or publish real user records in test fixtures.

## Receipt snap
In Finance → Cash Flow → Add transaction, choose Camera or Choose image. The on-device Tesseract OCR engine suggests merchant, amount and date using English/Malaysian receipt patterns. Always review the values before pressing Save. The photo is optional, compressed to JPEG locally, and stored only after saving the transaction. Open the transaction later and choose Show receipt snap; removal occurs only after saving the edit. Deleting a transaction also removes its attached photo. Full Save Data and Finance Backup include receipt images and validate all references. For web/PWA offline scanning, allow the service worker to finish caching the local OCR engine on the first online load; the APK bundles the same assets. OCR is best-effort and can fail on blur, handwriting or poor lighting; manual entry and attaching a photo are still possible.

Local PINs use salted PBKDF2-SHA256 on new registration and automatically upgrade legacy PIN hashes on successful login. This protects the PIN better than an unsalted hash but is not full database encryption. Signing out blocks old app screens from reopening through Back. The save file remains plaintext for portability.


### Wearable lab (Android only, experimental)
Health → Workouts → Wearable lab → Inspect watch opens a native diagnostic. It asks for foreground Bluetooth permissions only when Find Aolon / GT6 watch is tapped. It lists connected LE/known paired and nearby named devices, then asks for confirmation before service discovery on a selected device. It reports service and characteristic UUIDs/capability flags, then disconnects its own client. No health-data values are read, no characteristic or descriptor writes are sent, no new pairing is requested, no firmware is installed, and no device address is stored or included in the report. The user can copy the report if desired. This is not wearable synchronization. Keep the official companion app in place and cancel unexpected pairing prompts.

Aolon advertises the GT6 Pro's Bluetooth connectivity and Strava/Apple Health sync, but direct Android Health Connect compatibility and a public GT6 Pro data protocol are not verified. See [Aolon product specifications](https://my.aolon.net/en/products/gt6pro), [Android BLE documentation](https://developer.android.com/develop/connectivity/bluetooth/ble/ble-overview), and [Gadgetbridge device support](https://gadgetbridge.org/gadgets/). Actual watch service discovery needs a physical Android device and watch. The Aolon companion v1.0.9.5 contains UTE service UUIDs and feature-dependent step sync paths, verified via static inspection of a user-provided APK without executing it. If service 55FF and read-capable 56FF/34F1 are present, a separate optional diagnostic action reads the 20-byte UTE hardware capability bitmap and reports only the step-route flag. It does not sync step history. Direct sync requires physical confirmation of the specific watch and packet format.

Watch validation, sync, and display are in assets/wearable.js. The Watch tab displays saved steps, latest heart/oxygen, sleep, and workout sessions by date. Jump directly between dates with saved watch history. Missing is not zero.

The Watch tab includes a read-only 24-hour step breakdown showing local saved records with explicit missing hours, numerical zero, and a partial-day total; manual review stays on the Watch tab when initiated there.

- Watch sleep history includes a stage-total composition (not a timeline) and seven-night selection, distinguishing missing nights from actual recorded sleep.

- Saved heart-rate and blood-oxygen history plots actual minute-stamped observations without interpolation. The numeric scale is shown for each day, and the exact saved readings remain available below each plot.

- Watch workout history includes a seven-day saved-session overview and exact reported duration coverage, excluding clock spans and unavailable durations, separate from manual workout totals.

- Export a selected Watch day as a CSV for private spreadsheet comparison. Only validated saved local-day measurements are emitted (actual zeros retained, unknown fields omitted; watch clock span kept separate from recorded duration); no profile, finance or device identifier. Use the existing watch-only JSON backup for restoration.

- Automatic watch sync preserves unrelated diary data exactly, does not overwrite corrupt affected records, keeps native snapshots pending until a confirmed local save, and acknowledges identical/older retries without rewriting storage.

- Explicit watch preview saves and removals use the same checked raw-storage path: verify an unchanged preview, preserve unrelated diary fields, keep pending previews on failed/unconfirmed saves, and refuse deletion if the reviewed records changed. Local deletion does not erase watch memory and later sync may return those records.

- Watch-only backup merge validates incoming records and affected local arrays, preserves untouched records and diary fields (including absent arrays and existing extensions), and verifies the exact local write before confirming success. A damaged affected array stops the entire merge. A damaged unrelated array is never changed. Equal or older observations do not rewrite storage; no native pending records are acknowledged during import.

- Manual meal, workout, water, weight, and target actions write only their affected validated fields. Invalid affected history stops the change; corrupt or older unrelated fields and exact watch bytes remain untouched. Linked planned-meal logging and deletion update both affected arrays in one checked local save, including stale-target and failed-storage protection.

- Full Save Data accepts a valid watch-only or progress-only diary without inventing meal records, and uses the same limits/validation as watch-only backup. Export checks that the entire file can be restored and that local records did not change during packing; malformed present finance fields are never converted into an empty export. Import rechecks the reviewed local snapshot and exact writes, preserves login credentials, and disconnects the prior watch only after a confirmed restore. Keep existing backups private.

- Watch storage review shows whether each entire saved history field is verified, empty, damaged or over its portability limit (heart and oxygen share an array). A count-only status report contains no readings, dates or device identifiers. With explicit confirmation, export a mergeable subset of whole verified fields; excluded fields remain untouched. A separate private full health recovery copy preserves the original raw diary string, including malformed JSON or unknown fields, for manual recovery; it is not an importable save and must not be shared as a diagnostic.

Watch display integrity: the dashboard, daily watch summary, hourly/weekly charts and review queue use whole validated local history fields. If a field contains malformed, future or duplicate records, its saved readings stay hidden and are not treated as zero or missing. Other valid fields and new native previews remain available. Valid history above portable backup limits is labelled; a private selected-day CSV explicitly lists unavailable fields on confirmation and uses a partial filename when fields are excluded. Raw diary data is unchanged.

Physical watch verification: the Watch tab includes a session-only checklist for connection, reconnection, automatic history saving, steps, heart rate, oxygen, sleep and workouts. Compare equivalent dates/times and coverage on the watch or official Aolon app. Manually record matches, differences or unavailable comparisons. The report includes only self-reported observation labels, protocol state, local integrity and counts. No sensor values or device identifiers are included, no diary writes or watch commands occur, and observations reset on reload, sign-out or a new watch selection. A match is not a medical validation or an automatic-sync permission.

Automatic save evidence: each supported history type shows its session-only last local attempt separately from transport validation and current stored counts. After exact storage verification it reports newly added, refreshed and already-kept records, with native queue acknowledgement or retry pending. Unreadable/invalid/over-limit/unconfirmed attempts do not report saved counts or acknowledge pending data. Diagnostics share status labels and counts only; they reset on sign-out, reload or watch selection change and do not establish medical accuracy or current device coverage.

Build 227 also avoids rewriting unchanged watch status text and result markup on each poll. Acknowledging an already-saved snapshot updates its sync status without rebuilding unrelated diary or dashboard content; actual confirmed new or refreshed readings still repaint the affected view. No Bluetooth cadence or protocol changes.

Watch saved-date browser indexes only validated local watch history, lets you filter by date or recorded metric, and jumps to the selected day without requesting readings or changing diary storage. Missing dates and unavailable fields remain distinct.

The local calendar refreshes on resume and during open sessions. Today follows the device date; explicitly chosen past/future diary dates remain pinned, including a planned date that later becomes today. Date changes wait until forms and saves close, and never add watch requests or rewrite records.

The watch review queue shows pending records for the selected local date separately from other dates, including the preview date span and number of represented dates. Review still opens the full validated native preview; changing the selected day changes only the local display. Unavailable saved fields are independently identified without hiding pending previews. No values or dates are added to shared diagnostics.

Same-origin LIFE EXP tabs now refresh the dashboard and selected Health day after another tab saves, imports or removes local diary records. Updates are coalesced and deferred until visible and forms/confirmations/saves are closed. The current Health tab and selected date are retained, invalid watch fields remain hidden, and display refresh performs no saves or watch requests. Clearing all storage also revokes the local login.

Build 228 improves the local smartwatch review experience: browse validated saved dates and coverage, follow local midnight only when today is selected, distinguish preview records on the selected day from other pending dates, and refresh Health/Dashboard without interrupting drafts or changing the selected tab. Same-origin storage changes (including portable save imports) refresh the visible local view, with damaged fields kept intact and explicitly unavailable. It does not change Bluetooth commands, automatic sync cadence, supported watch models, or the requirement to compare physical readings before claiming device compatibility.

Physical watch verification now offers private selected-day examples (reported step coverage and latest hour, latest timed heart/oxygen samples, sleep stage totals, latest workout details). Browse adjacent validated saved dates or today without changing the Health screen date; changing the comparison date resets the five date-specific self-reports while keeping connection/reconnect/sync observations. Invalid fields and missing readings remain distinct from measured zero; the copied report remains counts/status only.

The Health Watch tab now puts everyday connection, sync, verified manual step reading, saved-day metrics, preview review, sync activity and backup/recovery first. The separate Development & testing section below contains physical verification, wearable lab/diagnostics, compatibility and live tests, and unverified features. Existing routes, status fields, local history and BLE command policy are unchanged.

The bottom navigation includes a sixth E.V.A. destination. Its screen is intentionally empty except for the standard title; the existing Dashboard local briefing remains separate and unchanged. On narrow screens six equal touch areas keep icons and active-only labels readable. No services or assistant functionality are added.

The Watch overview uses three concentric rings for reported local-hour coverage (steps, heart rate and oxygen), not goal completion. The activity card shows only saved steps and same-day watch workout distance/energy subtotals with explicit reporting counts; missing values stay unavailable. Sleep stage composition and compact heart/oxygen point plots use validated saved data only, no interpolation. Stress is marked unverified. Tapping a metric focuses its existing detailed view; connection settings remain available immediately below the overview.

The approved A+B overview adds an actual saved hourly step chart: missing hours use dashes, measured zeros use dots, and positive bars scale to the highest reported hour. A new original vector smartwatch emblem matches LIFE EXP colors. No watch firmware, readings, commands or assistant services are introduced.
 The color-matched hourly coverage legend is vertically listed directly below the rings.

Development & testing is a collapsed native disclosure by default. Its summary can be expanded by touch or keyboard; the unverified Stress card opens it and focuses the summary without issuing a watch command. Collapsed diagnostic actions are excluded from keyboard traversal. Everyday connection, sync, history, preview review and backup remain outside.

Heart-rate and oxygen charts now show thin lines joining only adjacent saved samples no more than ten minutes apart. Missing intervals remain blank, isolated readings have small ticks, and there are no persistent per-reading dots. Tap, drag or use keyboard arrows on the detailed chart to inspect the nearest exact saved time/value, with one active marker only; compact cards open the detailed chart. Sampling and automatic sync cadence, stored readings, and Bluetooth commands are unchanged.

The Watch hub opens dedicated protected Steps, Heart rate, Blood oxygen, Sleep, Watch workouts, Connection settings and Sync activity pages. The standard Back/title layout, selected local date, Health navigation state, existing review/save/delete actions and local refresh behavior are preserved. Unverified Stress still opens the optional Development disclosure, not a fabricated metric history.

Watch hub step, heart-rate and oxygen charts now use the current six-hour local-time window, including prior-date records across midnight. Only actual saved samples are shown; future-minute readings are excluded, missing intervals stay blank, and step bars represent hour starts within the window (current hour may be partial). The range is shown independently of the selected-day values/rings; sleep stage totals and workout sessions remain selected-day data rather than fabricated time-series. Dedicated detail pages keep full selected-day charts and inspection. The existing local refresh check updates the displayed window without a new BLE request or cadence change.

Watch source labels now show each metric’s latest actual saved time across all local dates, or the latest report hour/night/workout start where that is the precision recorded. They distinguish the current six-hour window from older records and unknown/unavailable history; the label does not imply health or medical thresholds, nor freshness from a Bluetooth connection or sync timestamp. Future-time records are excluded from these latest-record labels.

Each dedicated Watch metric page now has Previous/Next recorded-date arrows for that specific validated metric, a normal calendar date chooser (any past day, including genuinely empty days), and Today. Choices share the Health date, skip unrecorded/damaged dates when using arrows, recheck stale targets and clearly distinguish no data from unavailable history. Future dates are disabled in the Watch calendar only; planner calendar behavior remains unchanged.

### Reusable foods
In Health → Nutrition → My foods, add a name, serving unit and your calorie estimate per unit. Choose the saved food in a plan or diary entry, enter quantity (including fractional servings), and the nearest whole kcal is computed. Each saved meal keeps the reviewed quantity and per-unit calories as a snapshot; later edits/removal of a saved food never recalculate existing plans or logs. Planned meals count only after logging. Food definitions and portions are included in Save Data backups.
