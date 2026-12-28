## December 28 Theme Color Presets, Tabbed Client/Project Dashboards & Per-Entity Profitability — locally validated, uncommitted

Added theme color customization, converted Client & Project dashboards into
clean tabbed workspaces with dedicated Profitability & Time views, unified
secondary tab bars across the app, hardened Invoice Templates/Settings guards,
and polished mobile search ergonomics:

- **Theme color system (`src/utils/themeColorUtils.ts`, `src/hooks/useThemeColorPreference.ts`, `src/index.css`, `src/styles/theme.css`, `src/components/Preferences.jsx`, `src/App.jsx`, `src/components/app/MobileBottomNav.jsx`):**
  added optional Yjs-persisted `preferences.themeColor` with curated
  presets (`neutral` default + `blue`, `indigo`, `violet`, `teal`, `orange`) and
  `localStorage` boot caching for flash-free startup. Keeps `--primary`,
  buttons, amount badges, brand logo, semantic status badges/alerts
  (paid/pending/overdue), and user entity tags consistent while unifying
  active navigation icons, primary tab underlines, focus rings, search
  highlights, filter counts, KPI stat cards (matching Dashboard), and a
  3-shade monochromatic chart palette (`--chart-series-1/2/3`) around the
  selected theme hue.
- **Per-Project & Per-Client Profitability (`src/domain/reports/entityProfitability.ts`, `src/components/reports/EntityProfitabilityPanel.jsx`, `src/components/reports/charts/EntityProfitabilityChart.jsx`):**
  added multi-currency-safe Net Profit & margin, Effective Hourly Rate,
  Billable Utilization, pipeline/payment health (including average days to pay
  on clients), lazy-loaded `6M`/`12M` Cashflow & Hours Recharts trends (reusing
  Vite's `charts` chunk), ranked task/project share breakdowns, `MetricsDisplay`,
  and an `Open in Reports` link—gated behind the canonical `reports.access` Pro
  entitlement so Free users retain free `Time Analytics` (`MetricsDisplay`)
  alongside a compact Pro preview card without running profitability
  calculations or FX fetches.
- **Tabbed Client & Project dashboards & secondary tab consistency (`ProjectDashboard.jsx`, `ClientDashboard.jsx`, `ExpensesSection.jsx`, `Expenses.jsx`, `InvoicesList.jsx`):**
  replaced vertical stacked sections and collapsed accordions with primary
  underline tabs (`Tasks` | `Notes` | `Expenses` | `Invoices` | `Profitability`
  on projects; `Projects` | `Expenses` | `Invoices` | `Profitability` on
  clients), opened `ExpensesSection` directly inside tabs, and standardized
  secondary status tabs in `InvoicesList` and `Expenses` to the compact
  segmented pill style used in Reports.
- **Hardening & mobile polish (`InvoiceTemplates.jsx`, `PaymentMethods.jsx`, `BusinessInfo.jsx`, `MobileMoreSheet.jsx`, `GlobalSearchDialog.jsx`, `scripts/generate-demo-data.mjs`):**
  guarded missing `invoiceNumberFormat`, `currentSequentialNumber`, `custom`,
  and `createdAt` fields (fixing an error-boundary crash on legacy/demo
  templates), updated demo seed template fields, and replaced the oversized
  mobile `More` sheet Search card with a compact `44px` search bar.

Full Docker core release gate (`npm run release` + `npm run check:site-contract -- artifacts/site-contract.json`)
passed: `audit:security` (0 high/critical/runtime), ESLint (0 errors/warnings),
TypeScript typecheck (0 errors), 6/6 build-artifact checks, 310/310 unit suites
(3,304 passed, 1 existing skip; 91.99% statements / 84.02% branches / 93.48%
functions / 93.44% lines; all per-file 70%/75% thresholds met), 135/135
Chromium smoke journeys, 5/5 production analytics E2E checks, 7/7 PWA offline
checks, site-contract export/check, and recovery build. Changes remain
uncommitted for owner review.

## December 27 Global Search (`⌘K`), Reports UX Polish, Unified Status Badges & Local Pro Demo — locally validated, uncommitted

Added `⌘K` / `Ctrl+K` Global Search, unified status badges across the app,
polished the `/reports` workspace after live visual review, and added a
dev-only isolated local Pro demo workflow (`make demo` / `make demo-data`):

- **Global Search & Command Palette (`src/domain/search/globalSearch.ts`, `src/components/search/GlobalSearchDialog.jsx`, `src/App.jsx`, `src/components/Invoices.jsx`, `src/components/InvoicesList.jsx`):**
  built a zero-dependency Radix `Dialog` command palette opened via `⌘K` /
  `Ctrl+K` (guarded against onboarding and `contenteditable` editors), desktop
  sidebar trigger (expanded and collapsed), and mobile `More` sheet. Searches
  accent-folded multi-token queries across projects (including quote-stage
  badges), clients, tasks/subtasks, invoices (deep-linking straight to the
  matching status tab and opening `InvoicePreviewModal`), expenses (supplier,
  category, receipt number), pages/report sections, and quick actions, while
  prioritizing active timers and redacting monetary amounts when `totalsHidden`
  is enabled.
- **Unified `<StatusBadge />` (`src/components/ui/status-badge.jsx`):**
  standardized invoice, expense, claim, and quote status badges across
  `InvoicesList`, `ExpenseRow`, `ExpenseViewModal`, `ReportCompactTables`,
  `AdvancedReportsWorkspace`, `ProjectList`, and `GlobalSearchDialog`.
- **Reports visual & responsiveness polish (`src/App.jsx`, `src/components/reports/AdvancedReportsWorkspace.jsx`, `src/components/reports/ReportFilters.jsx`, `src/components/reports/ReportsOverviewExecutive.jsx`):**
  locked the initial reports loader wrapper to eliminate vertical jump on mount,
  latched initial readiness so toggling `6M`/`12M` or changing periods updates
  in place without full-page reloads, right-aligned the filter toolbar with
  contextual inline Client/Project selectors and actionable empty states on
  Client Reports, made Top Breakdown items clickable workspace filters, and
  redesigned the `More filters` popover into a balanced 3-section card layout
  with clear dark/light contrast.
- **Isolated Local Pro Demo (`scripts/generate-demo-data.mjs`, `src/config/localDemoPlugin.js`, `src/utils/localDemoSeed.ts`, `Makefile`):**
  added `make demo` (isolated port `3103`, Pro unlocked, rich 12-month seed
  auto-hydrated on loopback dev servers only; stripped cleanly from production
  builds) and `make demo-data`.
- **Test stability (`src/components/agent/AgentBridgeSettings.test.jsx`):**
  flushed pending fake-timer microtasks before asserting the approval dialog so
  the timeout test is deterministic under heavy parallel test runs.

Full Docker core release gate (`npm run release` + `npm run check:site-contract -- artifacts/site-contract.json`)
passed: `audit:security` (0 high/critical/runtime), ESLint (0 errors/warnings),
TypeScript typecheck (0 errors), 6/6 build-artifact checks, 304/304 unit suites
(3,286 passed, 1 existing skip; 91.98% statements / 84.01% branches / 93.46%
functions / 93.44% lines; all per-file 70%/75% thresholds met), 135/135
Chromium smoke journeys (including new Global Search E2E journey), 5/5
analytics E2E checks, 7/7 PWA offline checks, site-contract export/check, and
recovery build. Changes remain uncommitted alongside the December 25–26 slices.

## December 26 Reports UI Overhaul & Charts — locally validated, uncommitted

Upgraded the `/reports` workspace for both Pro and Free users without adding new
dependencies or breaking any `?section=` routes or entitlement boundaries:

- **Domain & date presets (`src/utils/reportDateUtils.ts`, `src/domain/reports/reportOverviewAnalytics.ts`):**
  added `Last 6 Months` and `Last 12 Months` presets, calendar-aligned previous
  period comparisons, trailing 6M/12M trend windows (extending `billingSourceRange`
  so historical entry years load across year boundaries), multi-currency chart
  safety guards (never summing unconvertible currencies onto one axis), ranked
  share-bar builders, aging distribution & VAT comparison helpers, and
  pluralization formatting.
- **Executive Overview & lazy Recharts visuals (`ReportsOverviewExecutive.jsx`, `charts/ReportsCashflowChart.jsx`, `charts/ReportsHoursTrendChart.jsx`):**
  replaced the 10-card `ReportSummaryCards` grid (deleted) with 4 executive KPI
  cards (with period-over-period deltas, 6M sparklines, and billable utilization
  ring), a Cashflow & Profit composed chart (`Paid`/`Issued` basis and `6M`/`12M`
  lookback toggle), a stacked Billable vs Non-Billable Hours chart, a segmented
  `Clients`/`Projects`/`Expenses` horizontal share-bar card, a compact 4-tile
  financial snapshot strip, and a header `Export` menu.
- **Consolidated navigation, filters, exports, tables & polish (`reportNavigation.ts`, `ReportFilters.jsx`, `ReportExportMenu.jsx`, `ReportMicroVisuals.jsx`, `ReportCompactTables.jsx`, `AdvancedReportsWorkspace.jsx`):**
  tightened 10 top-level tabs into 7 primary tabs (`Overview`, `Monthly`,
  `Invoices` [`Issued Register` | `Outstanding & Aging`], `Expenses`, `Time`
  [`Hours Worked` | `To Invoice`], `Tax`, `Client Reports` [`Client Statement` |
  `Work Summary`]) while keeping all 10 `?section=` deep links valid; added
  active-filter count badge and dismissible chips; consolidated multi-format
  export buttons into `ReportExportMenu`; replaced card-per-row walls with
  compact tables; added `AgingDistributionBar` and `VatComparisonBar`; removed
  the stale `"Read-only in Phase 1"` banner; fixed singular/plural copy; and
  added bottom FAB clearance.
- **Free Overview & Pro Preview (`ReportsShell.tsx`, `ReportsOverview.tsx`, `basicReportsOverview.ts`, `ReportsProPreview.tsx`):**
  aligned Free navigation to the shared 7 primary tabs + sub-view preview
  switcher while preserving the strict current-month local active-doc boundary
  and adding a lightweight local daily tracked-time bar strip.

Full Docker core release gate (`npm run release` + `site-contract.mjs --check`)
passed: `audit:security` (0 high/critical/runtime), ESLint (0 errors/warnings),
TypeScript typecheck (0 errors), 6/6 build-artifact checks, 299/299 unit suites
(3,244 passed, 1 existing skip; 91.96% statements / 84.01% branches / 93.45%
functions / 93.42% lines; all per-file 70%/75% thresholds met), 134/134
Chromium smoke journeys, 5/5 analytics E2E checks, 7/7 PWA offline checks,
site-contract check, and recovery build. Changes remain uncommitted alongside
the December 25 core audit remediation.

## December 25 Deep Core Audit Remediation — locally validated, uncommitted

Closed all 83 deduplicated findings (`CRIT-01`–`CRIT-13`, `HIGH-01`–`HIGH-25`,
`MED-01`–`MED-28`, `LOW-01`–`LOW-18`) in one backwards-compatible phase with
zero destructive schema breaks or user-data reset assumptions:

- **Sync, persistence, restore & transfer:** enforced remote-document readiness
  and pre-merge pulls before `pushFullState`/`compactDoc` overwrites, deferred
  startup auto-archival until cloud sync settles and removed archive-transition
  timestamps from content freshness, disconnected cloud sync cleanly before
  local backup restore, unblocked provider transfer resume after `source-marked`
  / `activated` and added explicit pre-move cancellation, fixed post-"Sync Now"
  `stateVersion` double-increment deadlocks, wired `y-indexeddb` timeout/quota
  error forwarding, serialized Dropbox manifest reload+retry on conflict,
  reconciled/deduplicated archive exports and raw binary rollback snapshots,
  serialized lazy document loaders, ported Google auth storage hardening to
  Dropbox, rotated workspace IDs on moved-workspace replacement, batched bulk
  import/archival mutations, and reset hook archive/year state + cross-tab DB
  channels across in-app resets.
- **Invoicing, finance, VAT & quotes:** persisted full edited draft fields and
  allocated sequential invoice numbers on saved-draft finalization, aligned
  billing-period end-day timestamp matching and backdated unbilled eligibility,
  loaded all entry years for "All Time" invoicing, fixed VAT net sales to
  reflect discounts/shipping and excluded expenses, scaled multi-project
  cross-currency `paymentCurrencySnapshot` allocations, unified integer-cent
  invoice pricing and quote totals/merged subtasks, added historical expense
  payment snapshots and `expenses` FX loading in Advanced Reports, denominated
  Client Statements consistently in billing currency, eliminated cross-surface
  title-collision/canonical-hour/adjustment discrepancies, fixed yearly sequence
  reset, hardened CSV neutralization and FX fetch validation, and removed dead
  `useExpenseMetrics`.
- **Timezones, timers, recurrence & archive parity:** replaced UTC-midnight
  date parsing and `.toISOString().slice(0, 10)` local-date shifts with
  `parseStoredDate`/`toStorageDate` across invoices, emails, Planner, and task
  archiving; cleared active timers on task/subtask archive; unified `TaskTree`
  archive/unarchive through `YjsStore.archiveTask`/`unarchiveTask`; enabled
  editing/deleting and observing loaded `entries-{year}` docs; excluded
  `invoice-adjustment` entries from overlap checks; checked active/paused timer
  overlaps and coupled CRDT timer fields; fixed `getRecurringStatus` `todayStr`,
  short-month/leap-year recurrence clamping, and `stopTimer` fresh-state/lock
  safety; removed legacy `TimeEditModal`, `useTaskState`, and unused plain-object
  collection helpers.
- **Security, integrity & scalability:** HTML-escaped `createInvoiceHTML` and
  sanitized `InvoicePreviewModal` with `DOMPurify`, hardened CSP and production
  dev-origin stripping, validated same-origin service worker notification URLs
  and build-hashed immutable asset caching, enforced task deletion invoice/billed
  guards in `workspaceDeletion.ts`, added archive-aware settings/recurrence FK
  guards (`settingsDeletion.ts`), gated `useInvoices.deleteInvoice` to drafts,
  isolated 1s timer ticks and pre-indexed `TaskTree`/dashboard selectors,
  debounced `ProjectNotesEditor` with remote-update detection, and switched
  `normalizePersistedInvoiceMap` to minimal field-level CRDT diffs.

Full local Docker validation passed after a follow-up 4-domain independent
adversarial diff audit and regression-fix pass: `npm run release`
(`audit:security` 0 high/critical/runtime, ESLint, TypeScript typecheck, 6/6
build-artifact checks, 296/296 unit suites / 3,210 passing / 1 existing skip /
91.92% statements / 84.04% branches / 93.45% functions / 93.39% lines with all
per-file 70%/75% thresholds met, 134/134 Chromium smoke journeys, 5/5 analytics
E2E checks, 7/7 PWA offline checks, site-contract export/check, and recovery
build) plus `npm run release:agent` (recorded in `agent-status.md`). All changes
remain uncommitted and unpublished; release scope when authorized is core patch
`v1.6.10` plus updated bridge/MCP/OpenClaw/Claude bundles (`v1.2.2` candidate).

## December 25 v1.6.9 production release — published and verified

Core app `v1.6.9` is live at `https://app.tasktime.pro` from
`8d4a22af227228e3fdeda7df42134868dd4c619b`, tagged and published as GitHub
release `v1.6.9`. Exact-source CI `51764197544`, live-billing preparation
`51764198023` (archive SHA-256
`4a71608e299993d4efe45cc92243cb023f3c1d3d0cc6c604f039238ad00911da`), and
archive-only promotion `51768573204` passed. Live routes (`/`, `/account`,
`/projects`, `/manifest.json`, `/sw.js`) return HTTP 200; live HTML references
the new bundle, and main/vendor JS (SDK `3.6.0`), `manifest.json`, and `sw.js`
match the prepared archive byte for byte. DebugBundle cloud health checks pass
with the pre-release incident baseline unchanged (`15` open, `0` regressed, `0`
opened today). No shipped agent package or Worker runtime changed.

Consolidated the TaskTime DebugBundle cloud projects into canonical
**TaskTime Pro** (`slug: tasktime`) via `debugbundle project merge` (`App` /
`tasktime-app` and `Site` / `tasktime-site`), retaining both existing project
tokens, passing health checks, funnels, and capture rules with zero breaking
changes to live builds. Private operational IDs and receipts are kept in
gitignored `.debugbundle/local/` and private `tasktime-infra/README.md`.

Core now pins `@debugbundle/sdk-browser` `3.6.0` (up from `3.3.0`) and updates
compatible lockfile dependencies (`es-toolkit`, `parse5`, `vite@7.3.8`,
`vite-plugin-pwa@1.3.0`), clearing all high/critical/runtime audit advisories
(7 moderate dev-tool advisories remain below the release threshold). DebugBundle
skill files under `.agents/skills/debugbundle/` are refreshed to CLI `1.37.0`.
Analytics unit and browser tests verify tab-scoped session continuity on reload,
new sessions in a second tab with shared project-scoped visitor hashes,
automated webdriver bot filtering with preserved exception capture, and blocked
storage/network resilience. The full local Docker release gate passes:
`audit:security`, ESLint, typecheck, 6/6 build-artifact checks, 295 suites /
3,145 passing unit tests (1 existing skip) with per-file coverage
(`debugbundle.js` 86.51% statements / 85.18% branches / 92.3% functions / 86.9%
lines), 134/134 Chromium smoke journeys, 5/5 production analytics E2E checks,
7/7 production PWA offline checks, site-contract export, and recovery build.
Release scope when authorized: core patch `v1.6.9`; no agent package or Worker
runtime changed. All edits remain uncommitted.

## December 5 v1.6.8 production release

The app is live from `ca0ee7a094f7e7534770f0bdde0f285486343a79`, tagged
`v1.6.8`. The updated lockfile cleared the high and critical audit findings.
Exact-source CI `47563128866`, live-billing preparation `47563141994`, and
archive promotion `47566557346` passed. The production gate passed 3,144
unit tests with required coverage, 134 browser smoke tests, four analytics
checks, and seven PWA checks. One existing unit test was skipped.

All 30 served files matched the reviewed archive with the previously verified
Cloudflare robots transformation. Twelve live browser checks passed across
phone, tablet, and desktop sizes. The previous archive passed rollback byte
verification. Signed-in provider and Apple Mail checks remain owner-managed.

The production-build WebKit chart failure fixture generated a resource alert
and a module error during preparation. Both were resolved in DebugBundle.
The fixture now intercepts hosted telemetry, and all seven PWA browser tests
passed with a synthetic project token. The app snapshot after promotion and
incident reconciliation showed 15 open, 18 resolved, and zero regressed.

## December 5 Drive incidents and dashboard recovery

The local patch preserves Google sign-in through unreadable session storage,
retries a dropped token request within its original deadline, and records the
stage of failed document uploads once. DebugBundle browser SDK 3.3.0 can link
a later successful read or write to the captured failure. The dashboard keeps
daily totals available after a chart load failure. Hosted incident lifecycle
and rule changes require separate review after release.

The full local suite passed 3,143 tests with one existing skip and met its
per-file coverage thresholds. Six simulated Drive journeys passed across
Chromium and WebKit, including Sync Now on a phone-sized screen after a dropped
token request and retaining both local and remote edits after an ambiguous
upload. An intercepted production SDK request linked recovery to its original
failure and excluded the fixture's private error text.

## December 4 invoice email confirmation

The local app patch recognises an accepted invoice or reminder after sync
normalises its stored fields. At send time it checks that the normalised record
renders the same PDF source. Later edits still require a matching confirmation.
Existing attempts retain their original evidence.

## November 4 v1.6.7 and site analytics — published and verified

The owner-authorized app v1.6.7 is live from source `394945e`, with its GitHub
release published. The independent site analytics/privacy release is live from
`b2aadbb`, tagged `site-2026.11.04-analytics`. App and site exact-source CI,
production preparation and archive-only promotion passed. The app gate passed
3,127 tests with required coverage, 133 smoke journeys, three analytics checks,
five PWA checks, artifact checks, lint/typecheck and the security threshold.
Site passed 17 native tests, 27 production browser checks and its reviewed pins.

All 30 app and 281 site served files match their reviewed archives, allowing only
recorded Cloudflare transformations. Twelve app and twenty site fresh-browser
checks pass across phone/tablet/desktop sizes; screenshots were inspected. Real
hosted analytics accepted every observed event with HTTP 202 and zero rejections.
Three app page sessions retain one visitor hash, and aggregate reports confirm
visitor recognition. Site continuity is independently verified. No account hash
or raw browser identifier is sent. Website/app identities remain separate.

Worker and saved app health checks pass. Existing production incidents and their
occurrence counts match the pre-release baseline. Prior app/site archives were
retained and verified for rollback; exact provenance and live evidence remain in
private infrastructure. Customer work and provider/account state were not mutated.
The pending TODO edits were committed separately as requested. No shipped agent
artifact or Worker runtime changed, so those distributions were not republished.
Retained signed-in workspace/device acceptance remains owner-managed. Older
unreleased entries below are historical checkpoints; this is a documentation
follow-up to the verified deployed sources, not another runtime release.

## November 3 v1.6.7 and site analytics — release authorized

The owner authorized committing all pending TaskTime changes, pushing and
publishing the affected releases. Core is a compatible v1.6.7 patch; the site
ships its independent analytics/privacy update and reviewed core/recovery pins.
Pending TODO edits are included as a separate planning commit. The complete
local app and site gates passed. Exact-source CI and archive preparation/promotion
are next, with the site disclosure published before the app. No shipped agent
artifact or Worker runtime changed, so neither requires publication.

## November 3 standard anonymous analytics — locally validated, unreleased

Standard mode supersedes the initial strict candidate following owner approval.
The SDK stores its own random project-scoped browser identifier and emits only a
derived visitor hash; no account, metrics-device or provider identity is attached.
This SDK-owned localStorage key is an explicit analytics exception, not product
storage. Existing Yjs data, usage counters, sync and command contracts are unchanged.
Consent prompts remain disabled; automatic app URL capture and journey sampling
remain off. Exact production app-origin gating is retained.

A full reload still starts a new session while preserving the visitor hash; report
browser reach with visitor counts. The timer funnel remains page-session scoped.
Website/app hashes remain separate. Public privacy wording now briefly describes
the stored browser identifier. Both hosted projects were set to standard and read
back, changing only privacy_mode. Current published clients remain strict until
release; there is no new production app capture yet.

Focused tests and all three production-browser analytics cases pass. Checks cover
safe payloads, stable hashes across reloads, separate hashes per project, missing
visitor storage, blocked requests and saved timer/task survival. The final full
Docker core gate passes: 295 suites / 3,127 tests (one existing skip), coverage,
lint/typecheck, six artifact checks, 133 Chromium smoke journeys, all three
analytics browser cases, five PWA checks and contract/recovery builds. The new
helper has 100% coverage. The audit threshold passes with zero high/critical
findings and 26 existing low/moderate development-tool findings. Final independent
site and policy/config checks pass. Private evidence is retained under
`.debugbundle/local/reports/analytics-standard-2026-11-03/`.

Changes remain uncommitted and unpublished. Local builds use test inputs and are
not production promotion artifacts. Release the site policy/runtime first, then
the core patch with exact-source CI/preparation and live verification. No Worker
or agent distribution change; unrelated TODO preserved.

## November 3 core v1.6.6 — published and verified

The owner-authorized release is live from clean source
`5782df7f54f6cfb610521eb94067f8981eed0d9e`, with published GitHub tag/release
`v1.6.6`. Exact-source CI `41533114460` and the separate production preparation
passed. The full app gate includes 3,110 tests with coverage, lint/typecheck,
six artifact checks, 133 Chromium journeys, five production PWA checks and
contract/recovery builds. Focused cross-browser invoice/email/tablet and the
bridge/managed/live-MCP gates also pass; private Worker checks pass 416 tests
and typecheck with only two corrected time-relative trial fixtures.

Production promotion reused the reviewed live-billing archive without rebuilding.
All 30 served files match, allowing only documented Cloudflare HTML/robots
transformations; `/` and `/account` return 200 and reference the expected bundle.
Twelve fresh-browser route/viewport checks pass across Dashboard, Account and
Planner at 390, 768, 1024 and 1440px, with no page errors or document overflow.
Account tabs stay visible and tablet Planner uses the single-day layout. Live
screenshots were reviewed. Worker health passes; the three older sync incidents
and their occurrence counts remain unchanged from the pre-release baseline.

The runtime audit is clear; no high/critical findings remain, while 26 low/moderate
development-tool advisories remain below the configured blocking threshold.
Agent v1.2.1 and the independently approved site update are published and verified;
the unchanged standalone skill remains v1.3.0. No Worker runtime, production
account state or customer data was changed. Exact preparation/deployment receipts,
artifact hashes, verified prior app/site rollback archives and live evidence are
retained privately. Retained authenticated workspace/device acceptance remains
owner-managed; the owner already confirmed all three authorized synthetic emails.
Earlier local/unpublished entries below are historical checkpoints.

## November 2 v1.6.6 and agent v1.2.1 — release authorized; local gate green

The owner authorized publishing the affected TaskTime releases, including
GitHub releases. Core is a compatible v1.6.6 patch. Patched Zod changes the
bridge's shipped bytes, so bridge/MCP/OpenClaw/Claude advance to v1.2.1 and the
Claude marketplace metadata to v1.4.1. Both bridge vendors match the canonical
build. The MCP manifest uses the canonical app origin. The unchanged standalone
ClawHub skill stays at v1.3.0. npm dry runs now verify publisher authentication
before packing, so invalid credentials fail before publication.

The final full local release gate passes: all 293 suites / 3,110 app tests (one
existing skip), coverage thresholds, lint, typecheck, six artifact checks, 133
Chromium smoke cases, five production PWA checks, contract export and recovery
build. The full agent gate, including browser-to-MCP timer/invoice flows, passes.
All 44 private Worker suites / 416 tests pass; its runtime is unchanged. The
gate initially exposed a stale imported-draft preview locator, now reconciled
to Draft Preview and a DRAFT heading without weakening the import assertions.
The dependency audit has zero high/critical findings and retains 26 low/moderate
development-tool findings; runtime audit evidence is recorded above.

Evidence: `/private/tmp/tasktime-v166-release-gate-final.log`,
`/private/tmp/tasktime-v166-agent-gate.log`,
`/private/tmp/tasktime-v166-worker-gate.log`, and
`/private/tmp/tasktime-v166-backup-draft.log`. Exact-source CI, registry dry runs,
package publication, production artifact preparation/promotion and live checks
are pending. The separate site has fresh security findings; automatic approval
review blocked its dependency update and separate owner approval was requested.
Site source remains unchanged. Unrelated TODO and Focus work remains excluded.

## November 2 Planner day-button sizing — locally validated

The owner requested that the compact Planner day row fill its available width
until the buttons reach a maximum, then center. Buttons now grow evenly from
4.5rem to 7rem. A common flex basis keeps selected/outlined buttons the same
outer width, and automatic edge margins center the capped row without clipping
the beginning of an overflowing phone rail. Selection and navigation are unchanged.

The geometry regression failed against the old fixed widths, then six final
light/dark Chromium/Firefox/WebKit cases passed across phone/tablet/desktop
resizing. Assertions cover equal widths, the cap, centered placement, and fully
reachable first/last buttons on phones. The existing selector interaction test
and focused lint pass; stretched/capped screenshots were visually inspected.
Evidence: `/private/tmp/tasktime-planner-day-sizing-{red,browsers-final,unit,lint}.log`.
The prior broader tablet gates below remain the most recent full-suite/build
run. This follow-up changes local presentation only and remains uncommitted.

## November 2 tablet Planner and Account layouts — locally validated

The owner's portrait-tablet examples exposed two width problems: Planner used
seven columns from 768px, and Account's fixed tab row overflowed the content.
Planner now aligns its media-query state and CSS layout at 1280px, reusing day
selection/cards below that width. Selected days survive resizing between layouts.
Compact cards keep project/client menus visible at tablet widths rather than
inheriting desktop hover-only controls, and the day rail retains tablet gutters.
Account tabs wrap without clipping or horizontal page scrolling: compact pills
below 1280px, underlined tabs with a wrapping fallback on wider screens. The
shell's phone navigation breakpoint and persisted contracts remain unchanged.

Red browser checks demonstrated the hidden tablet day selector and Account main
overflow before the fix. Twelve final Chromium/Firefox/WebKit cases pass across
both themes, 390–1440px, portrait/landscape sizes, the 1279/1280px boundary,
day preservation, all six Account tab labels and expanded/collapsed navigation.
The test reads geometry atomically and waits for sidebar transitions so resizing
cannot compare rectangles from different layout frames. Eighteen existing
Account/Planner/sign-in journeys pass, including the updated compact-card menu
checks at 820/1024px and desktop checks at 1280/1440px. Tablet and desktop
screenshots were visually inspected.

All 293 app suites / 3,110 tests (one existing skip), configured coverage, lint,
typecheck and production build pass. Evidence:
`/private/tmp/tasktime-tablet-layout-{red,browsers-final}.log`,
`/private/tmp/tasktime-tablet-related-browsers.log`, and
`/private/tmp/tasktime-tablet-{coverage,lint-final,typecheck,build}.log`.
The local app remains available for owner review. No physical iPad acceptance,
commit or release is implied; unrelated work is preserved.

## November 2 saved-draft action wording — locally validated

The owner found Refresh Work unclear. The button and confirmation now say
**Update with latest work**. The saved-draft notice explains retained work/rates,
and the confirmation describes replacement with current eligible time, tasks and
expenses, including reset selections, edited hours/rates and merged rows. Retained
manual items and invoice settings remain explicit. Result messages agree; no
operation, persistence or agent-interface behavior changed.

The existing browser check failed against the old label, then all four affected
desktop/mobile Chromium flows passed with the new wording. Both component suites
(53 tests) and focused lint pass. Desktop/mobile screenshots were inspected.
Evidence: `/private/tmp/tasktime-draft-wording-{red,browser,unit,lint}.log`.
Changes remain uncommitted and unpublished.

## November 2 invoice preview and draft PDF presentation — locally validated

The owner changed the presentation requirement: unsaved invoice previews should
show the normal Invoice heading, while saved drafts should use Draft in place of
the document heading and number label, with no additional draft box. The composer
now preserves its current document status instead of forcing every preview to
draft. The shared PDF renderer uses that status for labels and always rebuilds
saved drafts, including those with stale stored HTML. Preview modal titles and
fallbacks agree, and default browser/agent draft filenames start with `draft-`;
custom agent filenames remain supported. Quotes, finalization guards, source
billing, provisional numbering and persisted entity shapes retain their existing
behavior. Finalized records return to Invoice wording.

Red/green regressions cover both document layouts, stale draft HTML, unsaved
composer state, saved draft preview/download, fallback labels and agent export.
All 293 app suites / 3,110 tests (one existing skip) and configured coverage
thresholds pass; `pdfUtils.ts` has 92.44% statement coverage. Lint, typecheck and
the production build pass. Twelve browser cases across Chromium/Firefox/WebKit
cover desktop and phone previews, real PDF downloads, continued draft editing,
and finalization back to Invoice. All six PDFs have valid signatures/EOF markers;
desktop/mobile screenshots and a rendered download were visually inspected.
Evidence is in `/private/tmp/tasktime-invoice-draft-{red,green,coverage,lint,typecheck,build}.log`
and `/private/tmp/tasktime-invoice-draft-browser-final.log`. The local app remains
running with these changes for owner review. This slice adds core app behavior
only; the earlier security-related agent distribution scope still applies.
Changes remain uncommitted and unpublished, with unrelated work preserved.

## November 2 invoice email recovery and manual delivery — locally validated

Investigation reproduced two browser defects behind stuck delivery recovery:
WebCrypto hashing after opening an IDB write transaction lets browsers commit
before the write, while publishing a pending marker before the first Send can
let background status acquire the account claim or retain absence evidence
before reservation. Hashing now precedes each affected transaction. Send/status
operations coordinate per attempt using Web Locks and a same-tab send guard.
Repeated release/application confirmations converge without further writes or
change events. Lifecycle, snapshot, terminal-outcome and duplicate-send checks
remain in place; recovery itself never sends a message.

Invoice Send/reminder icons remain visible but disabled while discovery or
recovery runs. The action menu offers confirmed **Mark as sent** for an unsent,
finalized, unpaid, uncanceled invoice. It writes the existing sent timestamp
once, preserves billing/payment state, removes initial Send, and warns that an
unresolved hosted attempt is not canceled. No persisted shape or migration is
needed. Tests retain manual delivery across reload with zero send requests.

Read-only operational checks found the status route enabled and evidence
consistent with a send failing before durable reservation. The original 409
response body was unavailable, so its exact cause and original invoice delivery
are not claimed as proven. An isolated real-D1 Worker harness successfully sent
one active-trial primary plus a complimentary-Pro primary and forward copy after
trial expiry. The owner confirmed all three in the inbox. Exact retries/status
returned the same outcomes without extra mail or quota consumption. Both phases
preserved canonical Pro report/email access, unlimited active clients, cloud
sync, automatic backups and push. No evidence implicates trial expiry in this
incident. Production account settings and product data were not changed.

The owner separately approved security updates after release-readiness review
found four high-severity dependency findings. Vite is now 7.3.7, the browser
diagnostics SDK 3.2.0, and Zod 4.6.7, with compatible minimums and a reviewed lock.
The installed runtime dependency audit reports zero vulnerabilities; the full
audit has no high/critical findings and retains 26 low/moderate development-tool
findings below the repository's configured release-blocking threshold.

The first broad release run caught the upgraded vendor bundle exceeding the
default 2 MiB PWA precache limit. A red build reproduces that failure. Keeping
Zod in a dedicated precached validation chunk fixes it without increasing the
limit or omitting offline assets. The production PWA regression now reloads
existing local records, saves a new project offline, and retains both after
another reload. Persisted validation schemas and the SW cache policy are unchanged.

All local release-gate components now pass: 293 app suites / 3,107 passing tests
(one existing skip), configured coverage thresholds, lint, typecheck, six
artifact checks, 127 Chromium smoke checks, five production PWA checks, contract
export and recovery build. The full run passed through the Chromium suite before
the precache guard failed; after the chunking correction, the affected PWA,
lint/artifact, contract-export and recovery-build checks were rerun green.
All 44 private Worker suites / 416 tests pass with a 15-second default test timeout for the busy
local host; two previously failing fixtures now derive their trial end dates
from their current start times. All 18 focused email browser checks pass across
Chromium, Firefox and WebKit with the approved updates installed, including real
IDB auto-commit timing, repeated absence recovery, cross-tab coordination and
desktop/mobile manual delivery.
Desktop/mobile screenshots were reviewed. The browser helper now recognises
both existing mobile and desktop invoice-card padding.

The bridge embeds Zod, so its canonical build and both OpenClaw/Claude vendored
copies were regenerated. They match SHA-256
`7e8a53abe0988cfcd6a486872d3e231007bf295c1838d9ddef35fa29887a73d9`.
Bridge smoke, both managed launchers and the real browser-to-MCP smoke pass,
including timer and invoice operations. The native OpenClaw runtime and tool
catalog did not change.

Local evidence includes `/private/tmp/tasktime-email-approved-release-gate.log`,
`/private/tmp/tasktime-email-pwa-budget-{red,green}.log`,
`/private/tmp/tasktime-email-approved-{runtime-audit,browsers,bundles,agent-live,contract,recovery}.log`,
`/private/tmp/tasktime-email-worker-final.log`, and
`/private/tmp/tasktime-email-live-test.log`. Private live-test receipts remain
ignored in the infrastructure checkout with a guard against accidental resends.
Release scope is now a core app patch plus patched bridge/MCP and managed
OpenClaw/Claude distributions because their shipped bridge bytes changed.
The standalone ClawHub skill and Worker runtime need no release. The independent
site's pinned recovery reader remains unchanged; adopting the newly rebuilt
reader requires its own review. Version/release metadata, exact-source CI,
artifact preparation, rollback verification, publication and live production
checks remain release steps after owner authorization. Changes remain
uncommitted and unpublished. The unrelated `TODO.md` edit and private Focus-mode
plan remain untouched. Earlier entries below are historical checkpoints.

## October 16 core v1.6.5 Drive recovery — published and verified

The owner-authorized patch is committed and pushed as
`c07fabbece05a207460231b7dde5a69b7ae34ba0`. The correction stays in the Drive
adapter's ambiguous-create recovery path: verify application-data space and
exact content, bound metadata/content reads, and preserve retry state on failure.
Compatible dependency patches clear the security audit. Auth, sync scheduling,
persisted data, Worker, independent site, and agent artifacts are unchanged.

Exact-source CI `38883520166` and production preparation `38883631895` both
passed the full release gate: zero audit vulnerabilities, lint/typecheck,
six artifact tests, 293 unit suites / 3,097 passing tests (one existing skip),
configured coverage, all 123 Chromium smoke journeys, five PWA checks,
site-contract export, and recovery build. The new recovery journey also passed
locally in Chromium, Firefox, and WebKit. Preparation retained `live` billing
mode and produced SHA-256
`5413a49a55d2f06111a7fbffc225b3c414e2f6a2bdf19d01070967534b49645f`.
The release verifier checked its source, infrastructure, workflow provenance,
and bytes before deployment `38886400945` published the same archive without
rebuilding it.

Independent live verification at 10:20 UTC found `/` and `/account` returning
200 and referencing `assets/index-K5fEqmo1.js` (build `1.6.5-1792145781971`).
All 28 served non-HTML static files match the archive byte-for-byte; `_redirects`
is deployment configuration. Fresh anonymous Chromium checks render onboarding
on Dashboard and preferences on Account, with no uncaught errors or failed
assets. A separate DebugBundle homepage test passes HTTP 200. These checks do
not claim an authenticated Google account or retained-browser sync canary.

The five reviewed production incidents were resolved through the authenticated
CLI at 10:23 UTC and independently read back as resolved. The active TaskTime App
queue is empty. The two token-service incidents are closed as recovered network
interruptions supported by the captured evidence and the owner's In sync report;
the two delta-upload incidents and outer sync report are closed after deploying
the verified recovery correction. The precise cause of every historical 409
remains unproven without its missing provider metadata. No capture suppression,
token refresh policy, or user data was changed.

The v1.6.4 rollback archive from preparation `36481193899` was verified against
all 28 pre-release production static files and retained in private operational
evidence with SHA-256
`79b8c4d4d4ac178bd6fdb7d3d74667bcad8fe54f7a0b2b6d41c2b81972ae405b`.
That evidence also retains the new archive, workflow logs, live byte checks,
browser result, and incident lifecycle readbacks. No tag, package, or agent
artifact publication was requested or performed. The unrelated `TODO.md` edit
and private Focus-mode plan remain outside the release commits. Earlier entries
below are historical checkpoints.

## October 16 production-readiness review — local release checks green

The CLI recheck found the same five active TaskTime App incident groups, each
still at one occurrence, no local incidents, and no open runtime improvement
findings. The final homepage check at 08:07 UTC remains passing (HTTP 200), and
the latest incident occurrence is still October 15 at 10:41 UTC. No new captured failure
justifies widening the app patch. Historical token-service network failures
remain distinct from the reproduced Drive create-recovery defect; production
metadata readback is still unavailable, so the exact cause of every captured
409 is not claimed. Incidents remain open until the fix is verified in production.

The second review reproduced one gap in the proposed recovery path: the existing
request helper stopped its timer at response headers, allowing a stalled metadata
or content body to hold recovery open. Two red regressions now pass with a recovery
abort deadline kept active through both reads. Timeout releases the operation,
cleans up its timer, and retains the allocated ID for later retry. The runtime
correction still stays in `GoogleDriveFileStore`; normal auth, sync scheduling,
cloud file names, schemas, and pending-data ownership are unchanged.

The security gate is now clear. Only eight existing lockfile entries changed:
`brace-expansion` 1.1.21/2.1.7/5.0.12, DOMPurify 3.4.17, `fast-uri` 3.1.8,
`serialize-javascript` 7.1.2, and `source-map-js` 1.2.2. All are patch upgrades;
DOMPurify is the only runtime dependency changed and its minimum is raised to
3.4.17. The other affected entries are development dependencies. No new package
or override was added. `audit:security` reports zero vulnerabilities.

The recovery journey now passes Chromium, Firefox, and WebKit, preserving both
remote and local work after reload. WebKit's fixture copies the outgoing Blob
bytes through a browser binding because Playwright omits them from request
inspection; the original fetch and body are sent unchanged. This removes the
prior skipped recovery case without changing app code or claiming a live Google
account canary. Docker checks pass 293 unit suites / 3,097 tests (one existing
skip), configured per-file coverage, lint, typecheck, six artifact checks,
production and recovery builds, site-contract export, five PWA checks, and all
123 Chromium smoke journeys, including PDF sanitization, Manual/Backup/Sync
behavior, multi-device/tab convergence, and expired-session recovery. No local
release blocker remains. Logs are
`/private/tmp/tasktime-oct16-*.log`.

Release scope is core-app v1.6.5, a SemVer patch. Worker, independent site source,
agent protocols, and published agent package metadata are unchanged. The owner
authorized committing, pushing, production deployment, and resolving the five
reviewed incidents. Exact-source CI, prepared production artifact review, and
live verification are pending; incidents will be resolved after those checks.
The unrelated pre-existing `TODO.md` edit is preserved outside this patch.

## October 15 Drive upload recovery — local fix; publication not authorized

The authenticated DebugBundle CLI found no local incidents and five active
production groups. The October 7 token-service incident matches the screenshot
timestamp; its network/DNS failures also affect billing. October 15 token
requests have status zero rather than an HTTP authorization rejection. Separate
delta-upload groups contain Google `409 fileIdInUse`; the outer sync group 52 ms
later appears to report the same failed pass. Metadata readback was not captured,
so the precise production recovery failure remains unproven. The owner reports
the app is now In sync. Read-only recheck at 20:20 UTC found no new occurrences
after 10:41 UTC and a passing homepage check (HTTP 200); this does not independently
verify authenticated sync or absence of data loss.

A local regression reproduced rejection of a valid accepted upload because
`GoogleDriveFileStore` checked `parents` for the `appDataFolder` alias. Recovery
now verifies `spaces`, retains the ID/name/MIME/trashed checks, and downloads the
same file to compare exact bytes before acknowledging success. A second red
regression showed why that byte check is necessary: an allocated ID retained
after an uncertain attempt can contain older bytes on a later call. Mismatched
or unreadable content fails closed, leaving pending work for normal recovery.
Only this adapter changes runtime behavior; auth, scheduling, cloud names,
persisted schemas, and the Worker remain unchanged. Google documents the
[spaces/parents distinction](https://developers.google.com/workspace/drive/api/reference/rest/v3/files)
and [pre-generated-ID retry behavior](https://developers.google.com/workspace/drive/api/guides/manage-uploads).

Docker validation passes 293 unit suites / 3,095 tests (one existing skip),
configured per-file coverage, lint, typecheck, six artifact checks, app and
recovery builds, site-contract export, five PWA checks, and all 123 Chromium
smoke journeys. The new real-app recovery journey passes in Chromium and
Firefox, retaining existing remote work and a new local project through sync
and reload, with one upload for the recovered ID. Its stateful fixture correctly
retains JSON manifest bodies; WebKit is explicitly skipped because Playwright
does not expose the Blob upload bodies needed by this fixture. This is synthetic
provider evidence, not a replay of the owner's live account.

The unchanged dependency tree currently fails `audit:security`: five findings,
including two high-severity packages (`brace-expansion`, `source-map-js`). Resolve
that separate release gate before publication; no dependency updates were folded
into this fix. Logs: `/private/tmp/tasktime-drive-recovery-*.log`. `AGENTS.md`
records the requested CLI-first DebugBundle preference. Changes are uncommitted
and undeployed; live user data and incident lifecycle state were not modified.

## September 28 core v1.6.4 yearly repeat update — published and verified

The shared task repeat picker now offers Every Year with month/day selection in
new and edited top-level task forms, including inline list and kanban creation.
The yearly date control also serves recurring expenses. Following a reproduced
long, unscrollable day menu in that flow, yearly selection now uses twelve
in-dialog month buttons and a bounded numeric day field. Existing yearly task
settings reopen correctly; the persisted recurrence shape and scheduling logic
are unchanged. The browser tests save a yearly task and expense, then verify
their dates after reload. Month/day selection stays within the Repeat dialog at
320px and 1440px; a 667×375 landscape view scrolls inside the dialog. Dark-mode
captures were reviewed at all three sizes. A western-timezone regression first
reproduced a Dec 31 to Dec 30 shift in the expense form; the modal now parses
stored calendar dates locally for yearly and monthly calculations. Focused
task/expense journeys, including the timezone case, pass in Chromium, Firefox,
and WebKit. The final v1.6.4 Docker gate passes: zero audit vulnerabilities,
lint, typecheck, six artifact checks, 293 unit suites / 3,072 passing tests
with one existing skip and per-file coverage, 122 Chromium journeys, five PWA
checks, app/recovery builds, and site-contract export. The gate log is
`/private/tmp/tasktime-yearly-v164-final-gate.log`. Release scope is core app
patch only; agent, Worker, and site source are unchanged. The site's
independently pinned contract requires a separate snapshot review before it
claims the new app version. Core source
`e2cd3e3f30f052d30ec51b603da423e14d352115` passed exact-source CI
`36479411868`; production preparation `36481193899` passed its own gate with
billing mode `live` and produced `pages.tar.gz` SHA-256
`79b8c4d4d4ac178bd6fdb7d3d74667bcad8fe54f7a0b2b6d41c2b81972ae405b`.
Deployment `36485535817` verified its provenance and bytes, then published
that archive to Cloudflare Pages project `tasktime-app`. The live homepage and
Account route return 200 and reference `assets/index-Blc12c2c.js`; all 28
served non-HTML files match the prepared archive byte for byte. `_redirects`
is a deployment configuration file, not a served asset. The v1.6.3 production
archive remains retained in Actions and at
`/private/tmp/tasktime-v163-rollback/pages.tar.gz`, with verified SHA-256
`ed72351721f0369be358c04116e1b4b54b4c041f100d5ad2afeca8a9a09dbaff`;
the pre-release live main JavaScript matched that rollback archive. No tag,
GitHub release, or agent package was published. Authenticated retained-profile
and browser/device acceptance were not exercised on live user data.

## September 25 v1.6.3 production publication

Core source `cc6cf99572d9c0ada9a431e6bd720886d7b42c74` passed exact-source
CI `36158868613` and production preparation `36159732287`. Its prepared
`pages.tar.gz` SHA-256
`ed72351721f0369be358c04116e1b4b54b4c041f100d5ad2afeca8a9a09dbaff`
was deployed to the app Pages project in successful workflow `36167735235`
with billing mode `live`, after the Worker trace-header prerequisite deployed.
The live homepage and Account route reference the tested main JavaScript; that
file, the manifest and service worker matched the prepared archive byte for
byte. The app DebugBundle homepage check passed HTTP 200 after deployment.
Five pre-existing app incidents remain open with no new active group observed;
the reported retained Edge profile remains an owner-managed local check, not
an agent-verified production journey. No tag, GitHub release or agent package
publication was part of this Pages release.

## September 25 retained cloud session recovery — archive fix validated locally; retained-profile acceptance pending

Follow-up local acceptance on September 25 reported concurrent Dropbox archive
uploads returning 409, an unhandled lazy-load rejection and Dashboard history
failure after Account refresh/navigation in a retained Edge tab. Another reload
recovered. The prior gates missed concurrent lazy writers: they waited behind a
full sync but could race each other or a later full sync. This scheduling path
predated the auth-recovery changes and is shared by Drive and Dropbox. The log
and regression support this cause; the exact retained browser session has not
been replayed. No live data reset or cloud mutation was performed.

Connection, full-sync and lazy writers now serialize in both directions. A
separate serial callback queue shares the owning Web Lock and drains before the
outer pass resumes; failed loads cannot poison later work or falsely report
success. Local edits subscribe before lazy I/O/waits. The task hook consumes
archive-load rejection and exposes additive error state. Schemas, cloud names,
conflict protections and mode-specific pull/push rules are unchanged.

Four concurrent-writer regressions failed before the correction (two providers
by ordinary/callback loading), and the task-hook regression exposed the
unhandled rejection. The corrected tests pass, including subsequent edits and
queue recovery after failure. Isolated real-app Account-to-Dashboard browser
journeys now pass for both providers with retained local history, provider
transport fixtures, no overlapping uploads/conflicts and no page errors.
Renewed Docker validation passes: 293 unit suites / 3,071 tests (one existing
skip), all configured per-file coverage thresholds, lint, typecheck, the
production build, 119 Chromium smoke journeys and five PWA checks. The unit
coverage run used two workers and a 30-second test timeout. Both provider
recovery journeys, Manual merge/reconnect, Backup timers, multi-device/tab
convergence and expired-session handling remain green. Logs:
`/private/tmp/tasktime-archive-coverage.log`,
`/private/tmp/tasktime-archive-smoke.log`,
`/private/tmp/tasktime-archive-pwa.log`, and matching lint/typecheck logs.
Owner acceptance on the reported retained Edge profile remains pending before
publication; automated provider fixtures do not verify that live profile.

Read-only production incident evidence showed repeated failed browser requests
to the retired Worker `/drive/files` route. The app's status-check fallback
could select that transport after a transient `/auth/status` failure in a
retained tab; the exact initial status response was not captured. A page refresh
could recover by receiving the current direct transport policy.

`useGoogleAuth` retains the stored session on offline, timeout, rate-limit,
server and network failures while leaving Drive transport unresolved.
`YjsContext` connects only after an explicit supported direct policy; an already
connected provider remains active during a later unresolved status check.
Definitive authorization rejection follows the existing reconnect path.

The follow-up release review reproduced and fixed additional gaps: Dropbox
status failures needed manual recovery; healthy Google online events could
revalidate unnecessarily; late status responses could restore disconnected
sessions; stalled status/token requests lacked a deadline; and transient
initial provider connection failures had no retry. The shared recovery utility
coalesces mounted status consumers and wake signals, attempts at most three
retries (1.5, 5, 15 seconds) while visible and online, and honors Retry-After,
including a deadline extended while a retry timer is pending. A later wake can
start another bounded window. Requests and body reads time out at ten seconds.
Dropbox exhausted network errors now use the common transient category; invalid
token responses and policy failures stay terminal, and token-service Retry-After
survives adapter normalization. Disconnect/provider/session changes fence old
completions and cancel pending connection retries. Manual, backup, sync, dirty-
document scoping and provider-transfer semantics remain unchanged. No IndexedDB,
Yjs or provider-file data is reset or migrated. Cloud sync incidents include a
fixed, sanitized cause category.

Browser Drive fixtures model the current Worker status/token control plane and
Google file APIs; direct multipart uploads update fixture remote state. Four
new real-app Chromium journeys cover temporary status and token-service failure
for each provider, preserving existing local manual work with no automatic
upload, wrong-provider request, or retired proxy call. Unit regressions failed
before their corresponding fixes and pass afterward.

Before the archive correction, Docker validation passed: audit (zero vulnerabilities),
lint, typecheck, six artifact tests, 293 unit suites / 3,060 passing tests plus
one existing skip, the configured per-file coverage gate, 117 Chromium smoke
journeys, five production-preview PWA checks, app/recovery builds and site
contract export. Coverage ran with two workers and a 30-second test timeout.
The shared recovery utility has 100% statements/branches/functions; both auth
hooks exceed the required 75% threshold in each configured metric. Existing
manual reconnect/merge, backup-mode active timers, multi-device and multi-tab
convergence, expired auth and moved-workspace safeguards all passed.
Evidence logs: `/private/tmp/tasktime-review-coverage-final.log`,
`/private/tmp/tasktime-review-smoke.log`, `/private/tmp/tasktime-review-pwa.log`,
plus the matching audit/lint/typecheck/artifact/contract/recovery-build logs.

Release scope is core app patch v1.6.3. Agent bridge, MCP Registry, OpenClaw,
Claude and ClawHub shipped source/metadata are unchanged; they require no
republishing for this slice. No Worker/site source change is needed. No live
account acceptance, commit, push, tag, publication or deployment has occurred.
The unrelated pre-existing `TODO.md` edit remains untouched.

## September 18 account deletion loading feedback — validated locally, unreleased

The Delete All Account Data confirmation now passes its existing `isDeleting`
state to the shared Button `loading`/`loadingText` props. While deletion is
pending, the trash icon becomes the standard spinner and the button remains
disabled. A focused deferred-provider regression covers pending, duplicate
click, and retry states. All 33 Account tests, the Chromium backup/delete/restore
journey, lint, typecheck, and production build pass. The deletion sequence and
failure behavior are unchanged. No commit, push, or deployment has occurred.

## September 18 expense deletion feedback fix — validated locally, unreleased

Yjs `Map.delete` returns `void`. The expense hook treated that return as a
success boolean, so the delete succeeded while the confirmation dialog stayed
open and showed `Expense no longer exists.` The hook now reports success after
finding, validating, and deleting the record; a later request for the same ID
still returns false. The shared collection hook and older Yjs collection
helpers follow the same existence-before-delete rule. The local Yjs type
declaration now reflects the library API, preventing this pattern from passing
TypeScript checks again. No persisted schema or delete protection changed.

Real Yjs hook regressions failed before the fix and pass after it. The complete
Docker unit and per-file coverage gate passes: 292 files, 3,023 tests passed,
one existing skip. Lint, typecheck and the production build pass. Eight Chromium expense journeys
pass, including create-delete-confirmation-close, success toast, no false
error, and persistence across reload. The earlier core integrity audit and
existing orphan recovery boundary remain as described below. No commit, push,
release, or deployment has occurred.

## September 18 core integrity audit — validated locally; existing data recovery open

The historical deletion gap is reproduced and fixed through one store operation
shared by task/project/client hooks and agent commands. It loads lazy years and
archives, rejects unreadable dependencies, pending billing and unapproved
financial scopes before mutation, removes all loaded copies, and persists
leaf/dependent changes before parents. UI success/navigation awaits completion;
client deletion always confirms. Agent expected-ID and stricter billing guards
remain in force, including legacy billed-rate markers and a recheck during
multi-document application.

Manual/backup lazy loads do not prove that cloud history was downloaded. A
read-only provider revision readiness check blocks deletion until Sync Now has
applied known history. It does not silently change either mode's pull policy.

A second reproduced bug was completed invoice-finalization replay recreating a
later-deleted invoice or reclaiming released sources. Replay now respects later
canceled/draft/missing invoices, preserves archived placement, and does not
recreate synthetic adjustments for deleted tasks. Force deletion also blocks an
invoice still claiming moved time or quoted work outside its approved scope.
Completed replay checks current invoice state after all awaited history loading,
so a delete during that loading cannot be undone. Pending invoice
recovery and the existing pricing, precision, billability, currency and immutable
snapshot rules remain unchanged. No persisted schema or dependency was added.

The pre-existing persistence marker was not a data-transaction commit barrier.
Explicit flush now merges persisted and current Yjs updates in one atomic
transaction on the existing data store, awaits commit, and rejects incomplete
loading or aborts. This retains unseen cross-tab updates and deletion markers
without growing a full-state record on every barrier. Commit, abort, incomplete
loading, unreadable data, cross-tab preservation and reload have regression coverage.

The final complete Docker release-check sequence passes: zero audit vulnerabilities,
lint, typecheck, build-artifact checks, 3,021 unit tests (one existing skip), all
per-file coverage thresholds, 111 Chromium journeys, five production-preview PWA
checks, app/recovery builds and site-contract export. The two new reload journeys
verify historical cascade cleanup and preservation of unseen persisted writes.
The source/test hash inventory stayed unchanged through the final sequence.
Four focused reload journeys also pass in Chromium, Firefox and WebKit (12
checks), covering deletion, unseen persisted writes, moved-task billability and
cached currency rates.

The final coverage invocation used two workers and a 30-second per-test runtime
allowance for this loaded development environment; assertions and coverage
thresholds were unchanged. Earlier runs exposed two UI fixture races: report
readiness must wait for its callback effect, and invoice period assertions must
wait for the expected text. Both now pass in the complete suite. The persistence
manager and shared deletion operation are permanently included in the 75%
per-file gate; branch coverage is 91.55% and 93.62% respectively.

Boundaries: this is not a distributed transaction across offline devices. Work
arriving after a completed delete remains retained and diagnosed, not silently
erased; this audit does not repair the previously identified orphaned records
in the owner's Edge workspace.
No live repair, commit, push, release, or deployment is part of this audit.

## September 18 dashboard deletion follow-up — validated locally; existing data recovery open

Read-only inspection of the owner-selected Edge instance confirmed deleted task
records with retained active time entries after sync completes. This is a
persistent relationship issue; the sync validation change correctly reports it.
Dashboard's top-level delete handler supplied empty time-entry and timer lists
to the shared cascade planner. It now passes the actual loaded collections and
includes archived descendants when selecting a subtree. Existing saved orphans
remain untouched; their recovery/removal needs an explicit owner decision.

Three red/green regressions cover active, archived and mixed task subtrees,
matching entry/timer cleanup and unrelated-record preservation. The focused
74-test run and isolated Chromium confirmation/cancel/reload journey pass.
The full Docker release gate passes: zero audit vulnerabilities, lint/typecheck,
artifact checks, 2,970 unit tests (one existing skip), 110 Chromium journeys,
five production-preview PWA checks, app/recovery builds and site-contract export.
Read-only reinspection confirmed the affected live records were unchanged.
This is a local, uncommitted correction to the existing dashboard cascade;
no persisted contract change, automatic orphan repair, live data mutation,
commit or deployment is included.

## September 18 shared cloud-sync connection and validation — validated locally

Moved the Google/Dropbox engine into `providers/CloudSyncProvider.ts`; the old
Google-named module is a compatibility re-export. Provider IDs, lock names,
persistence scopes, stored schemas, and existing facade APIs remain unchanged.
Connection now subscribes before I/O, retains concurrent edits without scheduling
a disconnected sync, retries genuine remaining automatic-mode work after setup,
and includes history opened during downloads or the final manifest write.
Manual pristine bootstrap is strictly pull-only, including concurrent local edits.

Semantic validation runs after complete successful passes and reconciliation,
using applied manifest versions/deltas rather than local document presence alone.
References into unloaded task/invoice archives remain deferred even when the
archive currently exists only in local IndexedDB. Genuine missing references
still warn and retain their records; repeated unresolved warnings are coalesced
and a warning can recur after local repair. Corrupt binary updates still fail
before mutation. No automatic orphan repair, record deletion, or migration.

Red/green regressions cover both providers, all modes, edits during setup,
late document loading, partial pull recovery, base/delta dependencies, absent
local archives, genuine orphaned entries, and diagnostic recovery. The complete
screenshot fixture validates with the reported task/entry pair intact.
The frozen-source Docker release gate passes: zero audit vulnerabilities,
lint/typecheck, artifact checks, 2,967 unit tests (one pre-existing skip),
109 Chromium journeys, five production-preview PWA checks, and app/recovery
builds plus site-contract export. Four focused Firefox/WebKit checks also pass.
The first WebKit upload attempt exposed fixture navigation before the initial
pull finished; the test now awaits In sync and retains all request-failure
assertions. Provider and validator coverage are permanently included in the
75% per-file gate; their lowest metrics are 78.92% and 81.81% branches respectively.
Source hashes remained unchanged through final verification; diff checks pass.

Local and uncommitted. No deployment, live provider/account mutation, or incident
resolution; actual account relationship health remains a separate live check.

## September 18 empty-state punctuation sweep — validated locally

Removed full stops from 53 empty-state strings across 24 components: expenses,
dashboard, clients/projects/tasks, invoice tabs and forms, templates, business and
payment settings, reports, sync backups, and agent activity. Multi-sentence empty
messages now use a semicolon so the copy has no full stops. User content, errors,
loading ellipses, and non-empty explanatory text retain their punctuation.
Updated existing exact-text assertions and the design/acceptance guidance.
The full Docker unit run passed 2,888 tests but hit ten five-second timeouts and
one subsequent assertion failure across ten suites under parallel load. Those
ten suites pass unchanged with two workers and the normal timeout: 310 passed,
one existing skipped test. Across the initial run and recheck all 2,899 runnable
tests pass. Docker lint, repository TypeScript checking, production build, and
diff checks pass. A source audit found no remaining full stops in shared
EmptyState literal titles/descriptions or the replaced custom empty-state copy.
Local and uncommitted; no publication or deployment.

## September 18 empty first-load workspace — validated locally

The category manager now uses the shared EmptyState with a category icon,
"No categories yet" and brief creation guidance. If only archived categories
remain, it says "No active categories" and mentions restoring one. The existing
header Add category action remains the single creation button.
This presentation follow-up passes the three existing category-modal tests,
the empty-category Chromium journey, and Docker lint.

Removed automatic onboarding task and expense-category creation, including the
category seeding option/catalog. Opening or cancelling forms and reloading an
empty collection now remain read-only with respect to workspace records.
Existing saved starter records and category references are preserved; duplicate
cleanup remains an explicit data operation and is not part of startup or sync.
The App regression failed on the seeded task before the fix; Chromium regressions
failed on the saved onboarding task and the 12 categories created by merely
opening an expense form. All 243 focused unit/provider tests pass. The changed
hook meets per-file coverage (95.23% statements, 83.33% branches, 90% functions,
94.73% lines). All 20 onboarding/expense/sync Chromium journeys pass across the
initial run and two focused reruns: the new onboarding readiness locator was
corrected to the actual Dashboard summary region, and an existing direct-sync
test passed unchanged after an aborted dev-server stylesheet reload. The new
restoration journey verifies exact legacy/default/custom/archived records,
including existing duplicates, with zero uploads on pristine Manual restore.
Docker lint, repository TypeScript checking, production build and diff checks
pass. Existing unrelated UI work remains intact.
Local and uncommitted; no deployment or live-account mutation.

## September 18 Disabled Today row dividers — local

Disabled Today task rows now apply opacity to their content instead of the outer
row, leaving list dividers at full border visibility on phones and desktops.
Disabled rows no longer gain a hover fill. Task action and modal lock behavior
is unchanged. The owner asked to handle visual validation, so no browser or
build checks were run. Local and uncommitted.

## September 18 phone content clearance with multiple timers — local

The shared phone content top padding now adds 5px while a visible global timer
stack contains more than one timer, clearing the "+N more" chip on every phone
view. It returns to the prior 4.75rem value with one timer; the no-timer and
desktop padding, timer card, and chip positions remain unchanged. The existing
browser regression expectations were updated for the two states. The owner
asked to handle visual verification, so this follow-up was not run in a browser.
Local and uncommitted.

## September 18 Today desktop duration alignment — local

The desktop Today duration already uses the same text size and flex alignment
as the Tasks widget. The differing element was the clickable overdue badge:
its plain button wrapped an inline-flex badge in an extra line box. That button
now uses inline-flex alignment, matching the badge sizing beside the duration.
The earlier one-pixel duration transform was removed. The owner asked to review
the visual result directly, so this final CSS adjustment was not browser-tested.
Local and uncommitted.

## September 18 Tasks widget phone alignment — local

The phone Tasks widget now centers each checkbox against the title and optional
project/note preview, excluding the schedule and action row. With no preview,
the checkbox stays title-aligned. The project/note preview stops after two
lines, matching Today, and uses plain note text on phones so clipped links
cannot retain hidden focus. Desktop layout and links, recurring rows without
checkboxes, and task actions remain unchanged. The focused Chromium regression
failed before the fix and passes at 320/390px in actual light and dark themes;
it also verifies the desktop note link after resizing to 1024px. Docker lint,
typecheck, and the production build pass. Local and uncommitted.

## September 18 Dashboard phone rows with optional details — local

Today and Upcoming task badges sit at the right below the title or project/note
preview on phones, immediately beside today's timer when present. Expense dates
and eligible Mark Paid actions share a right-aligned row, which moves directly
below the title when supplier/note text is absent. Leading checkboxes and
expense icons center against the title and supporting text when present, or
the title alone otherwise; the action row is excluded from that centering.
Desktop rows and item/action behavior remain unchanged. The missing-detail
Chromium regression failed before the original fix and the badge/action spacing
check failed before this follow-up; both pass at 320/390px in actual light and
dark themes. The existing Today/Upcoming action journey passes at
320/390/768/1440px; the long expense title journey passes at
320/390/1024/1440px. All 88 related component tests, lint, typecheck, and the
production build pass. Local and uncommitted.

## September 18 Upcoming date badges — local

Upcoming now shows the actual occurrence date in the browser's compact
short-month format.
Recurring expenses keep the recurrence icon; dated one-time tasks and expenses
use a calendar icon. Tomorrow retains its relative label. The existing task
selection, completion and expense actions, plus Today/overdue schedule badges,
are unchanged. A missing recurrence record still leaves a generated expense
occurrence recognizable through its stored recurring identity. Before the
locale-format restoration, seven related component test files passed 87 tests;
Chromium checks passed for Today/Upcoming actions at 320/390/768/1440px and a
recurring expense at 320/390/1440px. Docker lint, typecheck, and the production
build also passed before that restoration. The owner asked to skip retesting the
restored browser-locale format. Local and uncommitted.

## September 18 phone rail clearance — local

The Dashboard and Expenses summary rails, project and client metric rails, and
Planner day selector now leave 2px below their cards on phones so the bottom
edges and small shadows are not clipped by horizontal scrolling. Their edge-to-
edge scroll alignment and desktop layouts remain unchanged. Focused Chromium
and WebKit journeys pass for all five rails at phone widths; the existing
Dashboard and Expenses journeys also cover desktop. Lint, typecheck, and the
local production build pass. Local and uncommitted; physical iPhone acceptance
remains separate.

## September 18 v1.6.1 phone UI release live

The Dashboard, Expenses, Projects, Planner, timer, and report-period phone UI
refinements are released from core
`f7d943476e6691a419664ad600cb82767e57bd25` as `v1.6.1`. The local Docker
release gate and exact-source GitHub CI `35275494467` pass. The production
preparation workflow `35275536860` passed with `billing_mode=live`; its archive
SHA-256 is
`cb9168f1db75d8c163e7bf7b139fb2c39538aefaeb90d65fb4fd41781eeceb8c`.
Preparation recorded 102 Chromium journeys passing first try and the existing
mock Drive navigation-abort fixture passing on its second retry, plus five PWA
passes. Local and public CI gates passed without retries.

Owner-approved deployment workflow `35279686536` passed and served the archive
from `https://2e7dcb75.tasktime-app.pages.dev`. At `app.tasktime.pro`, 28 served
files match the tested archive byte for byte. The live index matches after
removing Cloudflare's injected JavaScript-detection snippet. The `/`,
`/projects`, `/clients`, `/invoices`, `/reports`, `/expenses`, and `/account`
routes returned HTTP 200; `tasktime.pro` and its www redirect also responded.
The root site, shared Worker, billing configuration, customer data and published
agent packages were not changed. Physical-phone acceptance remains separate.

## September 17 Dashboard Today and Upcoming actions — local

The full Docker `make release-gate` now passes for this local app candidate:
the security audit found no vulnerabilities, lint/typecheck and configured
coverage passed, all 103 Chromium smoke tests and five production-preview PWA
smoke tests passed, and the public contract export and recovery build completed.
The two smoke tests that blocked the first gate were corrected to use the
remaining Tasks menu and to measure expense footer alignment in one browser
frame after a phone resize. The candidate remains uncommitted and undeployed;
physical-phone acceptance and release approval are separate.

The New Recurring Expense button now fills its phone row, including the empty
state. Eligible expense and recurring-template editors show a named trash-only
delete button on phones, aligned with Cancel and Save, and trash plus text on
desktop; the existing confirmation dialogs remain. Focused modal tests and
responsive Chromium checks pass. Local and uncommitted.

On phones, the Expenses and Recurring top tabs now split the row evenly;
Payment Methods and Your Business are hidden from that row. The recurring tab
uses its shorter label, and the Manage categories menu aligns with the content
left edge. Desktop retains its four tabs and right-aligned menu. The focused
Chromium check passes at 320, 390, 768, and 1440 pixels, including tab
navigation and no page overflow. Local and uncommitted.

Dashboard and Expenses phone summary rails now span both screen edges like the
project, client, and Planner rails. Their first cards remain aligned with the
16px content inset; scroll snapping uses that same inset, letting preceding
cards pass visibly off the left edge. The next card peeks in on the right, and
the last card retains its 16px end inset. Focused Chromium journeys pass at
320 and 390 pixels without page overflow; desktop grids are unchanged. Local
and uncommitted.

Removed the phone-only bottom scroll gutters from the project and client
dashboard metric rails, Planner day selector, and Expenses summary rail. The
Expenses rail now reaches the phone's right edge so the next card is visible;
the last card retains a 16px end inset. Project/client/Planner and Expenses
Chromium viewport checks pass, including horizontal scrolling and no page
overflow. Desktop layouts are unchanged. This remains local and uncommitted.

The Projects list now uses the Clients list's 24px header-to-card spacing on
phones, with the existing 32px desktop spacing. A focused Chromium comparison
passes at 320, 390, and 1024 pixels. This is local and uncommitted.

With a visible global timer on phones, content now starts about 14px below the
collapsed timer card instead of 26px. The mobile "+N more" toggle retains its
original position. The focused Chromium check covers the two-timer label at
390 and 320 pixels and the single-timer state at 320 pixels; the captured phone
screenshot was visually reviewed.

The phone Dashboard summary rail now reaches the screen's right edge, letting
the next card remain visible beyond the dashboard content margin. Removed its
extra 8px bottom padding and the rail's rounded clipping. The rail keeps a
16px end inset when scrolled to the last card, matching the dashboard cards'
right margin. Desktop grid spacing is unchanged. The focused Chromium viewport
journey passes at 320, 390, 768, 1024, and 1440 pixels, including no page
overflow on phones. This remains local and uncommitted.

The Dashboard To Do Today task rows now show the timer shortcut without
the direct time-entry and task-menu buttons. The task title still opens details,
where both actions remain available. Upcoming task rows retain their completion
checkboxes and date badges; checking a task removes it under the existing
Upcoming filter. Timer, time entry, task menu, and expense pay shortcuts remain
available from the task or expense details instead. The focused widget,
Upcoming, and detail tests pass (44 tests), as does the Chromium Dashboard
viewport check at 320, 390, 768, and 1440 pixels. This is a local,
uncommitted app-only change; no deployment or agent artifact changed.

The mobile Today and Upcoming layouts now give task titles and expense
title/total pairs a full first line, with supporting text and dates below.
Task checkboxes and expense icons center vertically beside each row. Today's
timer remains by the date, while Mark Paid sits below the expense date on
narrow screens so supplier text retains space. Desktop composition remains
unchanged. The focused Chromium Dashboard journey checks this at 320 and 390
pixels and passes across 320, 390, 768, and 1440 pixels.
Mobile task project/note previews are now limited to two lines so long notes
do not stretch Today or Upcoming rows. Mobile previews use plain text to avoid
focus on a clipped link; full linked notes remain in task details.
The Dashboard, widget, Upcoming, and expense-card component tests pass (58),
as do lint, typecheck, the long-expense-title Chromium journey, and the two
responsive Dashboard Chromium journeys.

The Reports Overview period selector now shows a calendar icon and period text
on desktop. At phone widths it becomes a calendar-only control aligned to the
right of the heading; its tooltip names the selected period. A focused Chromium
journey passes at 320, 390, 768, and 1440 pixels and verifies selection across
the phone-to-desktop resize.

Expense title and amount text now share one baseline and line height in the
common due-expense card used by Today and Upcoming, including compact and
non-clickable variants. The focused Chromium alignment journey passes at 320,
390, 768, and 1440 pixels; the long-title truncation journey also passes.

## September 16 final app stage and v1.6.0 released

Core `cbe52a0` is tagged/released as `v1.6.0` and deployed with all final browser
billing flags. The complete production artifact gate passes 2,888 unit tests,
per-file coverage, 95 first-pass Chromium journeys plus one successful retry,
and five PWA checks. The mock direct-Drive test retained one aborted manifest
request during its full-page-navigation fixture; all upload/proxy assertions
passed on retry and in three further final-flag runs without retries. Separate
exact-source core CI passes all 96 browser journeys without retries.

All 25 live route/asset/TLS checks match the tested artifact. A disposable live
browser imports the synthetic backup, retains editable email drafts and the Pro
send boundary, and downloads a valid PDF with zero send requests/runtime errors.
That probe waits for import completion before navigating. Edge loads the final
asset, retains four clients and its Pro trial, reports In sync and no billing
warning. The root site and readonly recovery path remain independently deployed.
Rollback/cleanup and broader Dropbox developer-account confirmation stay in the
private operational follow-up record; no customer storage is reset.

## September 16 final email-stage browser fixture

The final flag preflight also exposed legacy `emailService` unit tests that
implicitly depended on email enforcement being off. A focused red run reproduces
17 failures; the compatibility suite now explicitly pins the legacy protocol,
while the separate entitlement suite pins enforcement on. All 2,888 unit tests
and per-file coverage pass with final client/report/email flags enabled. This
changes no runtime behavior or package contents. A new exact-source preparation
must replace the canceled `35077247508` artifact run.

Hosted-email Worker policy is live; signed production status confirms available
Pro quota 100. Reports is also live with 25 route/byte checks and isolated Free
Overview, advanced-tab gating and offline recovery proof. Final browser-artifact
preparation exposed an older smoke expectation for the pre-policy cloud prompt.
A focused red run reproduces that assertion; the corrected test explicitly covers
both policy modes, retained draft fields and zero send requests. No runtime or
agent artifact changes are required. The full final artifact gate must pass
before enabling the browser email flag or publishing the core release tag.

## September 16 client-stage production deployment

Core `2ba528f` is promoted to main and live at `app.tasktime.pro` with client
limits enabled. The exact staged artifact passes 2,888 unit tests (one existing
skip), all 96 Chromium journeys, five PWA checks and static/build checks. All
25 live route/asset/TLS checks pass. Edge shows the expected four active clients
under the confirmed Pro trial and Dropbox in sync. One explicit status refresh
makes one GET (plus its CORS preflight), returns 200 and produces no conflict.
Reports and hosted-email enforcement remain separate pending stages. The public
root now serves the approved site with its readonly migration recovery reader.

## September 16 enforcement-enabled agent fixture correction

Client-stage preparation `35068126974` exposed three command tests that assumed
synchronous, unguarded client writes. Their shared fixture now supplies an
explicit Pro grant and awaits client commands in both flag modes. Duplicate and
identity assertions remain intact, and separate Free/unresolved/concurrency
policy tests remain enforced. All 92 command/policy tests pass with client,
report and email enforcement enabled; lint/typecheck pass. This is test-only
and changes no published agent artifact or app release version.

## September 16 billing refresh correction

The deployed preview exposed a duplicate status request after normal account
refresh/trial actions. The announcer used a separate BroadcastChannel instance,
so its own mounted listener also refreshed. A red regression reproduced two
requests; sharing the sending/listening instance now preserves other-tab updates
without receiving its own announcement. All 38 focused context/status tests,
changed-file lint and core typecheck pass. This compatible runtime fix stays in
the unreleased 1.6.0 app train; no packaged agent content changes. Full artifact
validation and deployment remain pending for this correction.

# App Status

## September 16 billing-enabled release fixture correction

The billing-enabled release gate passed 2,887 unit tests and 95 of 96 browser
checks. The direct Google transport test treated the catalog effect's intentional
StrictMode/reload cancellation as a sync failure. The direct-drive fixture now
returns a deterministic unavailable billing API response instead of contacting
the live Worker. The test excludes only that exact catalog cancellation, retains
all provider/non-cancellation errors, and checks failures again after uploads.
It also verifies the billing fixture was exercised when billing UI is enabled.
Both affected Chromium journeys and focused lint pass; the full release
preparation is being rerun. Production runtime and published agent contents are
unchanged, so the existing core 1.6.0 release train and site pin remain valid.

## September 15 production continuation authorized

The owner approved launch continuation, including root publication and the
retained Cloudflare rollback fallback, with no new expenses and cleanup deferred
until verification. The core 1.6.0 candidate below is being frozen for clean
contract/recovery pins and final CI. No agent artifact contents changed. Source
checkpoint approval does not mark the remaining device, commercial-availability
or production canaries complete; their evidence belongs in the private runbook.

## September 15 temporary root recovery — local candidate validated

`src/recovery/localWorkspaceRecovery.ts` reads only existing old-origin Yjs
updates and decodes them in memory. It reuses the normal portable-backup parser,
includes local archive documents and rejects ambiguous/partial state. It never
creates a database, starts persistence/sync, exports credentials or mutates source
records. Full core gate passes 2,887 unit tests (one existing skip), 96 Chromium
checks and five PWA checks, with audit/lint/typecheck/coverage/build/contracts.
The 17 recovery unit tests cover all five supported sample backup fixtures,
concurrency, pending operations, corrupt data and unfinished timers. All 15
targeted browser tests pass across Chromium, Firefox and WebKit, including a real
YjsStore import on the separate app origin. Recovery coverage exceeds the 75%
per-file requirement. Evidence: `/private/tmp/tasktime-phase4-recovery-core-gate.log`,
`/private/tmp/tasktime-recovery-browser.log` and
`/private/tmp/tasktime-recovery-coverage.log`.

The standalone bundle builds successfully and is locally pinned in the site as
a dirty candidate. The site now uses it for real downloads; its release gate and
the retained old-worker online/offline/reopen rehearsal pass. Final clean pins,
private checkout access, rollback decision and root-profile retirement remain
release work. No agent artifact changed, so no agent package republish is needed.
This remains the core 1.6.0 launch train, with independent site/infra revisions.

## September 15 Phase 4 preflight — validated, awaiting branch commit approval

The app-origin Google disconnect issue is reproduced and fixed locally. Every
mounted auth consumer now clears its signed-in identity when the shared stored
session is removed; account sign-in and cloud connection buttons return without
reloading. No local work is reset or remote grant revoked. The regression, all
92 related tests and a Chromium disconnect journey pass. Changed-hook coverage:
87.79% statements, 76.49% branches, 89.85% functions and 88.39% lines.

The final complete Docker app gate passes: 287 files / 2,870 unit tests plus one
existing timezone skip, 91 Chromium checks, five PWA checks, zero audit findings,
lint/typecheck/coverage/build/contracts. All 790 installed tooling packages match
the lockfile; five private app/site deployment guard tests pass. Logs:
`/private/tmp/tasktime-phase4-final-core-gate.log`,
`/private/tmp/tasktime-phase4-disconnect-green.log`,
`/private/tmp/tasktime-phase4-disconnect-browser.log`.

Fresh Cloudflare/GitHub reads confirm the deployed app and old root are unchanged,
paid controls remain off and required Stripe/licence bindings are not installed.
Core stays public, nested site/infra private and ignored; queried branches are
unprotected. The reviewed public snapshot needs a clean core commit before the
site can pin it. The next proposed step is separate update/launch commits/pushes
and CI/artifact preparation, preserving the earlier no-commit boundary until
explicitly released. No agent artifacts changed in this follow-up. Main promotion,
production billing, root publication and cleanup remain separate decisions.

## September 15 invoice VAT and receipt setup

The owner subsequently chose to leave Stripe Tax registrations unchanged for now.
Registration setup is deferred; live billing remains disabled.

Owner supplied the invoice VAT number; it is now added and verified in the
correct TaskTime Pro live Stripe account. Invoice-default selection, receipt
emails await confirmation of the earlier Dashboard steps. The owner has now
confirmed completing payment recovery: eight attempts over two weeks, final
cancellation, invoice left overdue and failed-payment emails. The API still
reports no TaskTime Tax registrations; an invoice VAT ID is present. The optional first-purchase thank-you copy and delivery contract are
prepared privately; its runtime implementation remains a follow-up. No email
was sent, no code committed, and no Worker/app/site deployment occurred.

## September 15 approved launch policies — local validation complete

The owner approved 100 hosted messages per UTC month, seven-day paid-renewal
grace, 14-day refund requests on annual purchases/renewals, a two-business-day
support response target, 30-day completed-delivery reference retention and
1,095-day trial markers. Local review pricing and the private sandbox now use
the approved allowance; the sandbox also uses the approved grace/retention.
Existing session/signing keys and customer workspace data were preserved.

The Worker removes expired trial markers in bounded sweeps and anchors renewal
markers to first activation. Expired markers are not recreated by identity
transfer. Billing history and accounting records are retained separately;
no blanket tax-data deletion was added. Red/green real-D1 regressions pass.
Validation: all 40 Worker files / 384 tests plus typecheck, the focused core
pricing test, and the site gate (10 native tests, 15 browser tests passed; the
optional token-dependent diagnostics canary was skipped). Local Worker health,
catalog and supported Dropbox auth-status endpoints return 200; the catalog
shows 100 monthly emails and inclusive EUR 39/59 annual offers. Scheduler and
listener remain running. Evidence: `/private/tmp/tasktime-policy-worker-gate.log`,
`/private/tmp/tasktime-policy-core-test.log`, `/private/tmp/tasktime-policy-site-gate.log`.

Updated legal/pricing drafts remain unpublished, version 2026-09-15. The private
candidate records owner-selected settings and refreshed draft hashes with
activation false. The pinned site snapshot needs an immutable core refresh after
an authorized commit. Invoice-default/receipt confirmation and the separate
Stripe Tax registration remain open; recovery settings are owner-confirmed. Shared Resend capacity is owner-managed by explicit
September 15 follow-up and is no longer a separate approval hold. Stripe Dashboard in Edge needs
owner sign-in. Nothing committed, pushed, deployed or enabled in production;
`tasktime.pro` still requires the owner's separate go-ahead.


## September 15 diagnostics and inclusive-price follow-up — uncommitted

The owner explicitly requested leaving this follow-up uncommitted while replacing
the site's social artwork. The existing app SDK and transitive DebugBundle packages
already resolve to npm's latest `1.7.1`. App diagnostic service naming is now
`tasktime-app`; its existing hosted project was renamed with ID/history preserved.
Local review offers now say Tax included, with a changed review catalog version.
New Worker acquisition policy requires inclusive Stripe Prices; historical catalog
and signed state remain readable. Paid production controls remain off.

Validation: full core gate passes 286 files / 2,865 tests plus one existing timezone
skip, 90 Chromium checks, five PWA checks, audit/lint/typecheck/build/coverage and
contract export. The additional local review-price regression passes separately.
The private Worker passes 374 tests and typecheck, including the subsequent
inclusive-price reconciliation regressions. The separate site's full gate
passes with its own SDK, diagnostic canary and 1200×630 social metadata. Source
changes are not deployed. The original root site is unchanged. The owner's
replacement JPEG passes the separate site's full gate and metadata checks.

The previous main follow-up was explicitly approved and pushed at `bcaac6b` before
this new work. Live Stripe write access is resolved: both annual Prices and the
account default are inclusive. Stripe now verifies TaskTime Pro's trading name,
business tax details, head office and active SaaS Tax settings. Invoice tax-ID
and registration setup remain open. The customer Portal is prepared and licence
keys are locally verified but not installed; live billing stays disabled.
The owner completed a synthetic Stripe test payment, but its isolated lifecycle
rehearsal failed before webhook/projection acceptance. Reconciliation still
required legacy Price lookup names; it now recognizes configured immutable Price
IDs while retaining amount/currency/offer checks and the actual lookup name for
audit. Red/green contract and D1 regressions pass for legacy and inclusive names;
the complete inclusive-price real Stripe test-mode lifecycle now passes, including
both Checkouts, webhook reconciliation, Portal cancellation/return, renewal and
failed-payment recovery, disputes and cleanup. This remains isolated test evidence.
The local Worker and scheduler were restored without data/session resets. Edge
now loads Plan & Billing for the connected Dropbox account with its existing
complimentary Pro access. This access is separate from the synthetic payment.
Cloudflare monitoring was explicitly deferred. Operational evidence and mappings
stay private.

The owner observed a short-lived `409` on `/billing/status` after Checkout return.
The exact historical response body could not be recovered from Edge. The
retryable account-operation path reproduces an immediate warning while already
retrying; it now stays quiet during the existing two bounded retries and warns
on exhaustion. Other conflicts still fail visibly, signed local access remains
usable, and stale online actions/usage are withheld. Red/green regressions and
all 69 related billing tests pass; changed-hook coverage is 93.65% statements,
85.92% branches, 91.89% functions and 97.88% lines. Core typecheck/lint pass.
The original browser request is not proven to have this exact response code;
the change is verified against the explicit retryable account-operation contract.
Two subsequent real Edge visits to the local `checkout=success` return route
settled to the connected Dropbox account and complimentary Pro, cleared the
return parameter, and produced no captured warning/error console entries.
These checks reused the return handler without another payment. They do not
prove that a short-lived 409 can never occur: server account-operation fencing
remains in place, and the frontend change controls bounded retry presentation.
Nothing was committed or deployed, and production billing remains disabled.

The owner accepted the return test and asked to continue preparation. A fresh
TaskTime-only Stripe read confirms active inclusive EUR 39/59 annual Prices and
the configured live Portal. Registration and invoice tax-ID lists are still
empty; owner questions for VAT details, live email allowance and paid grace are
pending. Retention and final legal/publication choices remain outstanding.
The review also reproduced trial activation unconditionally rejecting production
despite an approved rollout and explicit retention. It now accepts local or
production with the required configured retention; rollout gates and invalid/
missing-retention rejection remain intact. Ten focused API regressions and the
complete Worker gate pass: 40 files / 384 tests plus typecheck. No live trial,
secret installation, commit, deployment or root-site change was performed.

## September 15 staged launch execution

App `1.6.0` is live at `https://app.tasktime.pro`, deployed from exact core
`fa2287039a8159eb9147b647a396e498f67d6253` by the private app-only workflow.
The original root deployment and DNS are unchanged. Root publication, the
returning-user recovery notice and owner data acceptance remain separate gates;
only an explicit later owner go-ahead permits the root switch. No tag or agent
package has been published.

The successful artifact gate passes 286 files / 2,865 unit tests plus one
existing timezone skip, lint/typecheck/coverage/build/contracts, zero audit
findings, all 90 Chromium scenarios and five PWA checks. One long manual-sync
journey required a retry, passing at 59.7 seconds after two total-budget timeouts.
The two dashboard journeys pass with their total budget increased to 180 seconds;
assertions and individual assertion deadlines are unchanged. A separate test-only
follow-up gives the long sync journey the same budget; both focused convergence
checks and lint pass. That follow-up is not part of the deployed `fa22870` artifact
and requires no application rebuild, version bump or agent artifact release.

All 24 live artifact checks pass. JavaScript, CSS and other checked assets match
the retained archive bytes; served HTML matches after removing only the identified
Cloudflare challenge script. Real Edge tests pass Google consent/callback and
initial sync, plus Dropbox connection and explicit Sync Now. Google showed an
empty test workspace; Dropbox restored its saved sync preferences. These bounded
test-account checks do not substitute for owner acceptance of existing data and
normal invoice/timer workflows.

Google's non-destructive Sync & disconnect completed and retained local data.
The same tab then showed stale account text and hid both connection buttons until
the app was reopened. Track and reproduce this UI state issue before root
promotion; no data reset was used. The final test tab remains connected to Dropbox.

Core main remains `9ab3daa`; its automatic CI passed. Automatic approval review
rejected pushing the subsequent test-only changes to main because of the deferred
root promotion boundary. The app was instead prepared from `update/launch`.
Further main follow-up requires explicit approval and must not deploy the root.
The compatible shared Worker upgrade and additive migrations are complete, with
legacy-value comparison, retained private backups and live origin checks passing.
Exact operational pins and rollback limits remain in the private readiness record.

## September 15 main integration

The app `1.6.0` candidate preserves main releases `1.5.1` and `1.5.2`, including
invoice time precision, serialized numeric values, explicit zero rates and
compatible legacy task-copy reconciliation. It also retains editable saved
drafts and canonical item pricing from the launch branch. The old quantity-save
regression now uses Save Draft and still checks the stored quantity and total.
The isolated merged checkout passes all 309 focused invoice checks and the full
Docker release gate: zero audit findings, lint/typecheck, 286 files / 2,865 unit
tests with one existing timezone skip, 90 Chromium checks, five PWA checks,
build/artifact validation and contract export. Evidence is retained in
`/private/tmp/tasktime-main-merge-release-gate.log`. Main promotion is authorized;
production Worker/app deployment still depends on its separate preflight.

## September 15 launch preparation — branch checkpoint

Core version `1.6.0` and the DebugBundle browser SDK `1.7.1` update pass the full
Docker gate: zero audit findings, lint/typecheck/build and coverage gates, 2,815
unit checks with one existing timezone skip, 90 Chromium and five PWA checks.
The packaged/live local agent gate also passes. Logs are
`/private/tmp/tasktime-launch-core-gate.log` and
`/private/tmp/tasktime-launch-agent-gate.log`. The owner authorized committing
and pushing this preparation to `update/launch`, followed by GitHub CI. This
authorization excludes main promotion, tags, package publication and deployment.
The user's pre-existing `TODO.md` edits are preserved outside the commit.
The independent site's contract pin still refers to its existing clean core
checkpoint and needs review after the final core commit before site publication.

Private preparation now includes a tested deployed-Worker overlap rehearsal
and a shared app/site workflow with separate prepare/deploy runs, exact artifact
approval and fixed targets. The owner-approved database rollback copies are
retained privately and pass local SQLite plus Cloudflare-runtime restore and
additive migration checks with all legacy values preserved. The owner confirmed
the Google/Dropbox app-origin additions; live sign-in remains to be checked.
Production preparation remains gated on migration/configuration
and rollback evidence, and the exact deployment decision. The app origin is first; the root
site and temporary returning-user export notice remain later work requiring
separate root-switch approval. Operational details stay in the private launch
readiness record.

## Current focus

- [x] Final local audit and user-authorized commit checkpoint (2026-09-14).
  The reviewed scope includes saved invoice drafts/UI-agent parity, timer start
  validation and Today/Yesterday editing, Planner menu space, the restored
  Unbilled cards, and independent homepage screenshots. Earlier dated
  `uncommitted` and no-commit notes below describe their original validation state.
  Audit regressions exposed and fixed client-only expense drafts losing eligible
  work during Refresh Work, and new unsaved invoice previews looking issued.
  Refresh now shares project/client expense eligibility, period and currency
  checks; missing conversion data leaves the draft unchanged. Finalizing bills
  only selected sources, so omitted eligible work remains available for a later
  invoice whose selected period includes it. Preview never issues an invoice.
  Phone footer Close remains hidden to fit Save Draft/Finalize; the header close
  control and all footer actions are verified at 320px.
  The full Docker release gate passes: zero audit findings, lint, typecheck,
  282 files / 2,815 unit tests and per-file coverage, 90 Chromium browser checks,
  5 PWA/offline checks, build/artifact validation and public-contract export.
  The one UTC DST skip passes in a separate 50-test Ljubljana timer run. All
  40 focused Firefox/WebKit draft/timer/Unbilled scenarios pass; one WebKit
  navigation crash in the combined run passed three consecutive isolated reruns.
  `release:agent` passes canonical/native builds and local bridge/bundle/live MCP
  journeys. A new bundle gate first reproduced stale vendored bytes, then passed
  after both packages were synchronized byte for byte with the canonical build.
  Final lint/typecheck pass after that guard and metadata reconciliation.
  Evidence: `/private/tmp/tasktime-final-audit-core-gate.log`,
  `/private/tmp/tasktime-final-audit-browsers.log`,
  `/private/tmp/tasktime-final-audit-webkit-retry.log`,
  `/private/tmp/tasktime-final-audit-timers-tz.log`,
  `/private/tmp/tasktime-final-audit-agent.log`, and
  `/private/tmp/tasktime-final-audit-bundle-green.log`.
  Core release scope is the planned `1.6.0` minor plus changed bridge/MCP metadata,
  OpenClaw and Claude artifacts; versions remain unpublished candidates until
  Phase 4 release preparation. Site and infrastructure have separate commits and
  gates. No push, tag, package publication, deployment or real-data change is
  authorized by this local checkpoint. See `TODO.md` for remaining launch gates.

- [x] Restore the original Unbilled dashboard layout (local/uncommitted).
  Per the user's reference, both project and client cards show the heading
  above small left-aligned icon/amount rows, with expenses beneath work when
  present. Visible Work/Expenses labels are removed; screen-reader labels
  remain. Original spacing and font sizes are restored, and mobile cards stay
  equal in height. The updated regression failed before restoration. All 27
  dashboard unit tests pass with 100% shared-component coverage; all 12 browser
  checks pass across Chromium, Firefox and WebKit in both themes and at mobile
  and desktop widths, including no expenses, expense-only and multiple-currency
  states. Screenshots were inspected against the reference. Lint, typecheck,
  local app build and diff checks pass. No commit or deployment.

- [x] Saved invoice drafts in UI and agent workflows (2026-09-15,
  local/uncommitted). Optional Save Draft supports incomplete preparation beside
  Finalize Invoice. Drafts has Continue Draft, explicit Refresh Work and confirmed
  Delete Draft; preview/PDF are marked unissued and send/payment actions require
  finalization. Reopening retains selected sources, currency, prices and manual
  adjustments. Refresh resets linked work deliberately. Shared operations guard
  stale editors, pending operations, complete historical sources, line totals,
  source conflicts and automatic/manual numbering; drafts have no billing,
  project-link or sequence side effects. UI composer and canonical agent shapes
  remain compatible, with one additive optional `draftNumberMode` field.
  Regressions cover partial drafts, later tracked work, hourly/flat/merged work,
  percentage/fixed discounts, expenses across projects, changed/deleted/billed
  sources, property-order-independent stale checks, archived numbers and reload.
  Docker `make release-gate` passed: 282 files / 2,813 unit tests, one existing
  timezone skip, per-file coverage thresholds, audit/lint/types/build/artifact
  checks, 82 browser smokes and 5 PWA/offline checks. All 18 draft browser checks
  passed across Chromium/Firefox/WebKit at 1440px/light and 390px/dark; legacy
  backup import/preview also passed across all three browsers. `release:agent`
  passed with real MCP draft edit/refresh/delete/finalize/cancel calls and both
  matching vendored bridges. Evidence: `/private/tmp/tasktime-drafts-release-gate-final.log`,
  `/private/tmp/tasktime-drafts-firefox-webkit-final.log`, and
  `/private/tmp/tasktime-drafts-agent-gate-final.log`. Generated public contract
  was exported locally; site snapshot promotion and release versioning remain
  part of a separately approved release. Earlier Planner/timer/site work is
  preserved. Nothing was committed, published, deployed or changed in an
  installed agent or the user's active data.

- [x] Simplify the timer editor to Today/Yesterday (2026-09-14,
  local/uncommitted). The user approved replacing the unrestricted calendar
  with a Start Day choice and live interval/duration preview. Existing older
  dates remain selectable, and absolute local draft dates survive midnight,
  month/year boundaries and reload. Running previews advance to now; paused
  previews preserve their endpoint. Invalid/future starts and starts after the
  paused endpoint disable saving and display a compact Notice with an alert
  icon and existing light/dark danger tokens. Historical manual time entries
  remain available through their separate workflow. The shared UI/agent
  validation and persisted timer contract remain intact.
  Six new editor regressions failed before implementation. Browser checks also
  exposed an existing TimePicker bug: focusing and leaving an untouched field
  reset it to zero. Three regressions reproduced that failure; only explicitly
  cleared fields now reset on blur. All 96 focused Ljubljana tests pass with
  coverage above the required thresholds, including midnight, DST, exact
  note-only timestamps, paused endpoints, keyboard/clear/clamp behavior and
  complete-history validation. All 18 desktop/mobile checks pass in Chromium,
  Firefox and WebKit, including edit/reload/stop, archived overlaps and both
  notice themes; text contrast is at least 4.5:1 and icon contrast at least 3:1.
  The final full coverage gate passes 280 files / 2,788 tests with one UTC DST
  skip covered by the focused Ljubljana run. Final lint, typecheck, app build
  and diff check pass. No schema migration, commit or deployment.

- [x] Harden timer start-update validation (2026-09-14, local/uncommitted).
  The reported August/September case is reproduced: the selected date is used,
  but changing only a paused timer's start retains its September endpoint and
  therefore can overlap September work. A timer actually paused in August is
  validated only through that August endpoint. The user chose to simplify the
  quick editor to Today/Yesterday with a duration preview, keeping the existing
  start-only semantics; see the editor follow-up above.
  The audit found real boundary gaps: four UI/agent regressions confirmed that
  direct updates accepted future starts and missed archived overlaps. Both now
  share complete-history validation, archived-task scope, a fresh timer check
  after asynchronous loading, schema validation and one Yjs transaction. The
  editor awaits success, preserves failed drafts, correctly scopes standalone
  tasks, and allows note clearing without changing/revalidating the interval.
  All 12 desktop/mobile date-edit/reload/stop checks pass in Chromium, Firefox
  and WebKit. The full standard coverage gate passes 280 files / 2,773 tests
  with one timezone skip; the final schema guard passes the focused 66-test
  Ljubljana suite without skips. useTimers coverage is 96.21% statements,
  79.77% branches, 100% functions and 97.22% lines; the shared update module is
  96.66% statements, 85.18% branches and 100% functions/lines. Lint, typecheck
  and the app build pass. The full suite under Ljubljana time also reproduced
  six existing failures in expense metrics, notification-date fixtures, the
  agent report summary and recurring-expense creation on the unchanged HEAD
  baseline; unrelated async approval timing failures during concurrent runs
  cleared with bounded test concurrency. No real workspace/provider data,
  persisted schema, commit or deployment changed.

- [x] Reclaim hidden Planner menu space (2026-09-13, local/uncommitted).
  Project/client attachment titles use the full desktop content width until
  hover, keyboard focus within the card, or an open menu reserves the action
  space. Phone menus stay visible beside wrapping titles. Menu keyboard events
  no longer also activate the surrounding card. Browser geometry and keyboard
  regressions failed before the fixes; all 71 related Planner tests pass.
  Chromium checks pass for both entity types at 1440/1024/390/320px, covering
  hover exit, focus, menu-open retention, Escape and phone interaction; lint and
  typecheck pass. No persisted-data changes, commit or deployment.

- Local core checkpoint (2026-09-13): the user approved committing the screenshot
  fixture and the Planner, Dashboard, expense, Account and timer polish below.
  Their dated `uncommitted` labels record validation before this checkpoint.
  These compatible changes join the planned core 1.6.0 launch release; this
  checkpoint changes no separately published agent artifact or package version.
  The local metrics startup fix remains in the independent infrastructure repo.
  Push, tagging, publication and deployment remain separate from this commit.

- [x] Add explicit timer start-date editing and diagnose local sync errors
  (2026-09-13, local/uncommitted). Start Date and Start Time share the first row
  above the note using the existing native date input. Yesterday/23:30 edits
  survive reload; future/invalid dates, DST gaps and overlaps remain guarded,
  while note-only edits preserve the original instant. Paused start corrections
  preserve their pause endpoint through shared UI/agent duration updates. Eight
  UI regressions and the paused-domain regression failed before their fixes.
  All 66 related timer/Dropbox tests plus seven focused agent command tests pass;
  useTimers coverage is 96.47% statements, 80% branches, 100% functions and 97.41%
  lines. Desktop/mobile Chromium edit/reload tests and visual previews pass;
  lint/typecheck pass. No migration, commit or deployment.
  Runtime investigation: DebugBundle had no active local incidents. The running
  local Worker's metrics DB had no tables; applying its existing idempotent
  schema restored a synthetic /metrics/batch request to HTTP 200, then only that
  synthetic row was removed. The private infra Makefile now initializes metrics
  during local preparation, and the exact Make target succeeds on repeat. Dropbox
  manifest HTTP 500s classify as provider-side temporary failures; a matching
  download regression verifies four bounded/backoff attempts without auth
  invalidation. No evidence here establishes the cause or current recovery of
  the user's specific upstream Dropbox request; no real provider data was changed.

- [x] Fix expense-title ellipsis in compact lists (2026-09-13,
  local/uncommitted). Shared ExpenseDueCard bounds its category/title flex group
  and truncates the title text itself, covering Today, Upcoming and due-expense
  groups across desktop, compact/mobile and non-clickable rows. Full-title
  tooltips and fixed-size expense/category icons remain available. Six focused
  regressions failed before the fix; all 55 related card/list/dashboard tests
  and lint pass. Chromium checks verify actual overflowing ellipsis before and
  during hover, payment-action visibility and row containment in Today/Upcoming,
  plus existing main expense-list ellipsis, at 1440/1024/390/320px. No payment,
  date, persisted-data or selection behavior changed; no commit or deployment.

- [x] Stabilize Account authentication action (2026-09-13,
  local/uncommitted). The header follows the existing lifecycle-bound retained
  session instead of cloud transport connectivity: Sign out persists during
  connecting/syncing, offline operation and temporary outages; absent or
  invalidated sessions show Sign in, and initial unresolved identity shows
  disabled Checking account progress. Reconnect remains a Cloud Sync recovery
  concern. Account now observes actual browser online/offline events instead of
  reading a nonexistent Yjs context property. Sign-out confirmation is blocked
  while sync is unavailable/busy, and live connected/idle/no-pending-upload
  checks prevent local deletion after handled auth failures. No auth storage,
  provider requests, entitlement decisions or sync scheduling were changed.
  Red/green Account regressions and all 158 related Account/auth/lifecycle/sync
  tests pass; four disposable Chromium checks cover Google/Dropbox at 1440px and
  390px, including retained-session outages and invalidation. Full lint and
  typecheck pass. Unit tests use the expected public marketing origin instead
  of the dev container's local site override. No live provider mutation, full
  app coverage/build, commit or deployment.

- [x] Remove resolved-item urgency from Today (2026-09-13,
  local/uncommitted). Completed task rows and paid expense rows retain their
  crossed-out confirmation state without date/recurrence/Overdue badges; paid
  expenses also lose any stale overdue details button/opacity. Reopening the
  task or receiving canonical unpaid updates restores the applicable overdue
  badge. Future fixed automatic expense occurrences retain their upcoming
  schedule under the existing paid-display exception. Dates, recurrence,
  selection, payment history and shared task badges elsewhere are unchanged.
  Eight desktop/mobile, ordinary/recurring transition regressions failed before
  the fix. All 140 Dashboard/due-expense/date-badge/auto-payment tests, full lint
  and typecheck pass. The Chromium transition smoke passes at 1440px and 390px,
  including completion/payment, persistence after reload, reopening and retained
  source dates. No full-app coverage/build, commit, publication or deployment.

- [x] Show consistent Upcoming item totals (2026-09-12, local/uncommitted).
  The heading counts all upcoming task and expense rows, including zero, while
  the collapsed list keeps its five-item preview. The button reports the hidden
  count as “Show N more” and becomes “Show less” when expanded; the heading total
  stays fixed. This supersedes the earlier task-only heading interpretation.
  The seven-day selector and item actions are unchanged. Corrected mixed-item
  and expense-only expectations failed before the change; all 100 Dashboard
  unit tests, full lint, and the Chromium responsive Dashboard smoke pass
  (320/390/768/1024/1440px, dark/light). A disposable browser also verifies the
  screenshot fixture: Upcoming (8), five visible rows, Show 3 more revealing
  all eight, and Show less restoring five. No commit or deployment occurred.

- [x] Remove project deadline-status badges from Planner cards (2026-09-12,
  local/uncommitted). Desktop and mobile attached project cards no longer show
  due-date, overdue, or resolved-deadline pills that wrap in narrow columns.
  Quote-stage badges and separate flag-marked deadline items remain; project
  deadlines, scheduling and persisted data are unchanged. Removed unused display
  props/helpers and reconciled planning/acceptance docs. Red/green expectations
  confirmed four failures before the change; all 79 related planner tests now
  pass, alongside full lint/typecheck. Disposable Chromium checks with the
  screenshot fixture pass at 1440px and 390px with no page errors. No commit,
  deployment, full-app coverage or production-build gate was performed.

- [x] Simplify the onboarding welcome step (2026-09-11, local/uncommitted).
  Removed the public-site “Learn more about TaskTime Pro” action and its unused
  origin/button styling dependencies. The step content now owns a responsive
  16px/24px top inset, so the hidden-header modal has deliberate breathing room
  above its icon while the shared modal's header/scroll spacing contract stays
  unchanged. Shared onboarding legal links and the Account footer now use the
  concise Privacy and Terms labels without changing their destinations.
  Red/green coverage checks both the absent link and measured icon spacing:
  5 focused component tests and 2 Chromium onboarding smokes pass, alongside
  core lint, typecheck, 6 build-contract tests and 5 production-PWA checks. No
  onboarding persistence, workspace data, sync, billing or production state
  changed.

- [x] Remediate core dependency advisories (2026-09-11, local/uncommitted).
  Fresh full audit falls from 57 entries (3 critical, 17 high, 36 moderate,
  1 low) to **zero**, including development dependencies. Patched locked
  versions: Tiptap family 3.31.3, jsPDF 4.2.1, DOMPurify 3.4.15,
  Vitest/coverage 4.1.11, Vite 7.3.6, PostCSS 8.5.28, uuid 13.0.2 and
  compatible transitive fixes (including Workbox 7.4.1, Rollup 4.63.1 and
  brace-expansion 1.1.18). Coverage is now correctly a development dependency.
  Direct major versions are unchanged; no forced fix, peer bypass, override,
  advisory suppression or coverage-floor reduction was used. Stale Tiptap lock
  entries required coordinated regeneration; clean `npm ci` and `npm ls --all`
  pass without peer conflicts.
  The real installed editor first failed the upstream prototype-key regression
  on the old version, then passed after updating. Historical version-1 notes
  open without a rewrite, retain task/link formatting, and support edit/undo/redo.
  The full core release gate passes: audit, lint/typecheck, 6 artifact tests,
  **280 files / 2,709 unit tests**, 93.16% statements / 84.61% branches /
  94.35% functions / 94.49% lines, **62 Chromium smokes and 5 production-PWA
  checks**. An additional real-PDF blob/sanitization browser regression and
  fresh lint pass (63 browser scenarios total); invoice/quote downloads remain
  covered. Agent builds, managed bundles and isolated live MCP workflow pass;
  the pinned site contract still matches public semantics.
  A fresh standalone Docker image also audits clean and builds `dist-app`
  without host source mounts, the retired blog, or either nested repository.
  Only the local app was stopped for `npm ci` and restarted: its same container
  and dependency volume now use the patched packages, app/site return HTTP 200,
  and site/Worker/scheduler/Stripe listener containers were not replaced.
  No user-data/schema/sync/entitlement contract or production state changed.
  Evidence: `/private/tmp/tasktime-core-security-copy.fyomiq/` (temporary).
  Exact release-candidate audits and promotion approvals remain in Phase 4.
- [x] Verify app ownership during the final site-migration sweep (2026-09-11,
  uncommitted): manifest/start identity/icons and same-origin worker scope remain
  intact; five production-PWA checks cover installation metadata, offline boot
  and public-route escape. Robots now permits crawling so the existing noindex
  metadata is observable. No app data/sync/runtime dependency changes.
  Lint/typecheck, 6 artifact/security-entry tests, 279 files / 2,707 unit tests
  (93.2% statements) and 62 Chromium smokes pass. Site independently passes its
  full gate. Details: `tasktime-site/STATUS.md`.
- [x] Group local development under `tasktime` for Docker Desktop Stop/Play
  (2026-09-11, uncommitted). The detached group includes app 3101, optional site
  3102, and the existing Worker/scheduler/Stripe test listener. The site's own
  Compose definition is included only when available; app/site links use the
  local pair, with a coordinated `TASKTIME_SITE_PORT` host override. Core tooling
  uses `tasktime-tools`, without optional checkouts or shared runtime dependencies.
  The old `tasktime-dev` containers/network were replaced without deleting
  volumes; Worker bind-mounted state and browser origin remain unchanged. A
  stopped-state backup is retained in `/private/tmp/tasktime-compose-group.mZLMlc/`.
  Stop/start preserved all five containers and restored app/site/Worker HTTP 200;
  this was verified through Compose, not Docker Desktop UI automation (unavailable).
  Red/green covers the old lifecycle and all four optional-checkout combinations.
  Full core release gate passes: lint/typecheck, 5 artifact/export tests, 279 files
  / 2,707 unit tests with coverage (93.2% statements), 62 browser and 4 PWA tests.
  Independent site gate passes, including concurrent validation with container-local
  Astro generated state. No app-domain behavior, persisted schema, dependency
  version, production configuration, commit, push or deployment changed.

- [x] Separate the core build from the public-site repository (2026-09-11,
  uncommitted). Core install/build/test needs neither nested checkout. Astro and
  public assets/content moved to ignored `tasktime-site/`; core retains the
  discovery source and exports an explicitly versioned/checksummed public JSON
  snapshot. Core emits only `dist-app`, with non-indexable metadata/robots,
  generated site-origin redirects and the unchanged app SPA/PWA ownership.
  Legal/account/onboarding links use the exact marketing origin. No persisted
  shape, sync behavior, domain mutation, hosted API or agent runtime changed.
  Pre-ship review caught the partial service-worker public-route exclusion;
  the shared route list now also protects pricing, agents, sitemap and discovery
  from poisoning the offline app shell.
  Final Docker `npm run release`: lint/typecheck, 5 artifact/export tests,
  279 Vitest files / 2,703 tests, 93.2% statements / 84.61% branches / 94.35%
  functions / 94.49% lines with configured coverage floors, 62 browser smoke
  tests and 4 production-PWA tests all passed. A clean app image builds without
  site, infra, the retired blog or host source mounts. Standalone site passes
  its own gate; public generated catalog/discovery/skill bytes match baseline.
  Private assembler has 2 passing negative/compatibility tests and new workflows
  parse locally, but no remote workflow was dispatched. Phase 4 owns remaining
  security/content reviews, source promotion, deployment and user migration.
  This extraction adds no agent publication train beyond the already-planned
  broader checkpoint. No commit/push/tag/remote creation/deploy occurred.

- [x] Task/account/category UI polish (2026-09-09, uncommitted): recurring tasks
  offer Disable recurrence / Enable recurrence only in their three-dot menus,
  with calendar-off/calendar-check icons
  instead of timer pause/play icons. Shared browser/agent state rules retain history and
  establish a local resume boundary without catch-up; scheduling and notification
  consumers honor it, and planner completion history remains visible.
  Expense category add/edit uses a wider separate modal, the existing Color Tag
  picker, and a right-aligned action opposite Active categories. Category color
  is now the only expense accent source: cards use it on the left border without
  a repeated dot, while dashboard/due/activity rows use original-color 8px dots
  with neutral fallbacks. This is covered across the main and recurring expense
  views, dashboard, Planner, client/project sections, reports, and invoice selection.
  Compact category labels now constrain and ellipsize long names before adjacent
  visuals, while keeping the complete name available through the title tooltip.
  The desktop expense status tabs retain horizontal overflow while explicitly
  clipping the unnecessary vertical scrollbar.
  Dashboard project rows use compact colored folder outlines and align their
  metadata with the row edge to distinguish them from expense category dots.
  Planner project attachments now use the folder glyph as well. The Projects
  page places one neutral project icon at the main heading, keeps card titles clean, and
  matches the Clients page's 24px active/archived grid gap. Project detail
  replaces its color dot with the shared folder treatment using project color,
  inherited client color, or a neutral fallback. Project cards also match Client
  card padding, place status tags immediately after the title with the aligned
  menu at the far right, and omit the
  redundant Most recent display while retaining recent-activity sorting. Their
  details and invoice/deadline pills now share a flexible two-column row on both
  the Projects page and Client Dashboard, wrapping only when space runs out.
  Client identity now uses the shared neutral users icon in the Clients heading and a
  client-color/neutral single-user version beside the Client Dashboard title. Project-card
  client names provide isolated pointer and keyboard navigation to that client.
  Planner projects now retain a 4px neutral left identity border when neither
  the project nor its client supplies a color.
  Planner expense items now use a dotted left accent only, retaining their
  category color or neutral fallback while the other card edges remain solid.
  Project and Client list entity totals hide below the `sm` breakpoint to keep
  the existing phone header actions on the same compact row.
  Unbilled metrics were subsequently restored to the reference layout: the
  heading sits above compact left-aligned work and optional expense amount rows.
  Shared three-dot action menus are non-modal and no longer lock page scrolling;
  they close once their trigger moves past an 8px scroll threshold. Unit and
  cross-browser wheel-scroll regressions cover the common primitive.
  The recurrence actions use the same icon spacing as adjacent menu items.
  Disabled schedules replace list recurrence tags with a neutral calendar-off
  `Disabled` tag and show the same tag inline with the repeat description under
  Schedule in task details; task titles stay clean.
  Planner and the global timer now share the animated danger-color running dot.
  Archived category identity is retained, including live color updates in open
  expense details; expenses and recurrence templates reference category IDs, so
  category name/group/color changes render dynamically. Recurrence category edits
  offer an optional counted update for existing linked expenses that still match
  the previous category, preserving individual overrides and every other saved
  field. Referenced-category delete failures open a visible dialog with usage and
  Archive guidance. The inline Manage categories action uses the existing modal stack and
  restores the expense draft and edit context. A follow-up fix scopes that draft
  to the exact expense/recurrence, stops post-save re-persistence, and clears all
  task/project/expense stack drafts at their intentional close boundaries.
  Optional fields survive Yjs
  transfer and legacy records still validate. Sidebar expansion uses one-line ellipsis
  and displays the full title when expanded. Account offers provider sign-in with
  an icon in the header and the same primary provider buttons as Cloud Sync, with
  retained-provider recovery, duplicate/offline guards and
  focus restoration across viewport changes. Project billing/planning sections
  appear only once a client is selected, collapse with summaries, and expand/focus
  invalid fields; flat-rate overrides remain reachable. Dashboard invoice links
  show a pointer when actionable and apply danger text only to overdue invoices;
  Upcoming reuses the vertically centered Today desktop row. Specs, contracts,
  overview/map, and TODOs are reconciled.
  Follow-up review corrected stale task-editor pause/resume fields and stale
  menu actions, missing/zero rate validation in collapsed billing, retained
  Dropbox status retry and cross-consumer auth recovery, and visible errors
  after authentication succeeds but storage connection fails. Red/green
  regressions cover stale recurrence, collapsed billing, and retained-session
  recovery; browser cases also preserve a
  running timer, skip state, and completion history through an open task edit.
  Final review checks before the neutral index-icon follow-up: 277 files / 2,639
  unit tests with per-file coverage, lint, and typecheck passed. All nine affected
  task/account/category/project/sidebar scenarios passed in Chromium, Firefox, and
  WebKit after the complete 59-scenario Chromium smoke gate.
  Light/dark category dialogs, recurring-category propagation, phone sign-in,
  dashboard alignment/category color, and project/sidebar visuals were inspected
  during implementation. Six PWA tests
  and the full production build passed on that
  reviewed baseline. Typecheck, lint, and agent bridge/bundle smoke passed; the
  generated agent artifacts were rebuilt during implementation.
  The follow-up neutral Projects/Clients index headings pass 21 focused component
  tests, their focused Chromium scenario, full lint, and scoped diff checks. The
  broader cross-browser, coverage, PWA, typecheck, and build gates were not rerun
  after this two-class visual refinement.
  The Dashboard running-project lock now reaches every task-details entry point:
  other tasks in the same project use native-disabled title controls across
  Today, Upcoming, and Tasks, and overdue dates no longer remain clickable while
  the row is disabled. The timer-owning task and paused timers remain interactive.
  Red/green validation passes 31 focused component tests. The broader Dashboard
  unit gate passes all 100 tests across 16 files, and all seven Chromium Dashboard
  scenarios pass, including the lock at 1440px and 390px. The focused interaction
  also passes in Firefox and WebKit. Full lint, typecheck, and scoped diff checks
  pass; coverage, PWA, and build were not rerun for this interaction fix.
  A text-only follow-up removes the redundant `Next 7 days` subtitle from the
  Upcoming header while retaining the same scheduling window. All 18 focused
  unit tests, the Chromium multi-width Dashboard scenario, and full lint pass.
  The final review remains local; no OAuth account
  login, provider transfer, publication, version bump, commit, or deployment.
  Release scope: core Phase 3 remains the planned 1.6.0 train. Agent bridge and
  OpenClaw shipped tool metadata now also change (category color and recurrence
  pause); the vendored bridge is regenerated. Assess their release versions at
  the next requested commit/push. Unchanged Claude/ClawHub wrappers need no
  content update for these fields.

- [x] Correct no-client billability and preserve billing through task moves (2026-09-08,
  uncommitted): saved/live dashboard hours, dashboard unbilled estimates and
  project filtering, browser Hours/work-summary/export calculations, and agent
  reports/unbilled queries now share current task/project/client classification.
  A retained or auto-set task flag alone cannot make standalone/personal work
  billable. Missing relationships are non-billable; archived client work remains
  classified normally. Moves/client changes refresh projections without data
  migration, flag rewrites, interval changes, or invoice mutations. Complete
  legacy merged-task evidence is matched before filtering current billability,
  so moving one old source cannot reopen another already-invoiced source.
  Automatic marking in tasks, subtasks, and manual-entry flows now requires
  client-project context; task controls and Kanban badges follow the same rule.
  Sent/paid invoice move regressions cover another client, a personal project,
  and standalone work: entry claims/rates/increments, original invoice context,
  and task billing cutoffs survive; later work follows the destination. Unpaid
  cancellation releases its original claims without moving the task back, and
  paid cancellation remains blocked. Existing timer/hierarchy move guards remain.
  Draft finalization rejects changed source project/client/billability before
  mutation. Additive `agentDraft.projectClientIdAtPreview` retains explicit
  invoice-recipient selection independently of source-client changes; older
  drafts retain context checks. Legacy rate markers now lock manual edits, and
  invoice previews/selectors plus report uninvoiced totals resolve complete
  legacy source evidence before current-project/visible-period filters.
  Red/green regressions cover the defects. Docker `npm run release` passed:
  273 files / 2,566 tests with coverage, lint, typecheck, 50 Chromium smoke,
  six PWA smoke, and app/blog build. The last Kanban-only guard followed the
  Chromium run and was included in the final build; its 32 focused task/board
  tests passed, followed by final lint/typecheck and 273 files / 2,569 tests
  with coverage. Logs: `/private/tmp/tasktime-billability-release-gate.log`
  and `/private/tmp/tasktime-billability-final-coverage.log`.
  No commit, push, release, deployment, or production-data operation occurred.

- [x] Phase 3 continuation commit and thread handoff (2026-09-08): includes all
  current Expenses overview/interactions, dashboard color dots/empty states/axis
  sizing/live tracked-time changes, shared Yjs/Billing context identity fixes,
  tests, specifications, and existing user TODO edits. The original Expenses
  table and tabs remain intact. The homepage checkpoint is already in `faa4441`.
  Final source validation: 270 files / 2,525 unit tests with coverage, eight
  Dashboard/Timer/Reports Chromium scenarios, lint, typecheck, and production
  app build pass. Earlier full 47-scenario smoke and six PWA checks predate the
  final dashboard refinements; they were not rerun for this commit.
  Release assessment: next core-app minor release `1.6.0` from `1.5.0`;
  no published agent artifact contents or metadata changed. This checkpoint
  does not bump versions, tag, push, publish, or deploy. Continue the remaining
  Phase 3 UX work in the next thread, using TODO and these feature definitions.
  No known blocking issue remains; production launch/release gates stay separate.

- [x] Include live timers in Dashboard tracked-time displays (2026-09-08):
  Tracked today and its sparkline, selected-period Tracked time and its time
  trend/billable detail, and Hours tracked include active elapsed time. A
  dashboard-only clock samples each minute while visible and refreshes on timer
  lifecycle changes or focus/visibility return. Paused time stays fixed.
  Period attribution follows the existing local effective-start-date rule.
  No synthetic entries, billing rounding, sync writes, or financial projection
  changes; all other widgets and standalone Reports retain existing behavior.
  Stopped-entry identities suppress duplicate live contributions, including
  legacy timers. Small active-time labels distinguish unsaved contributions.
  Red/green regressions cover sampling, pause/resume/edit/discard, concurrent
  timers, midnight, historical selections, hidden/focus recovery, financial
  object stability, and saved-entry/timer coexistence. Isolated browser proof
  covers real timer controls, minute growth, zero periodic Yjs writes, unchanged
  unbilled amounts, stop and reload. Full Docker gate: 270 files / 2,525 tests
  pass with coverage; the new hook has 100% line/function and 95.23% branch
  coverage. All eight Dashboard/Timer/Reports Chromium scenarios pass, plus
  lint, typecheck, production app compilation and diff checks. Specs,
  overview/map and TODO are reconciled. Included in the Phase 3 continuation checkpoint; undeployed.

- [x] Tighten overview chart presentation (2026-09-08): Expenses and Dashboard
  Hours tracked use Recharts automatic Y-axis width based on formatted labels, replacing the fixed gutter
  and negative left margin. Reports Overview no longer adds an empty-period
  message below Hours tracked. Existing text assertion and design notes updated.
  Installed Recharts support was confirmed; visual review remains with the user
  and no automated checks were run. Included in the Phase 3 continuation checkpoint; undeployed.

- [x] Align widget empty states (2026-09-08): To Do Today now uses the shared
  32px icon size. Expenses By category and Recent activity use centered shared
  empty states with 32px muted icons and existing labels, without descriptions.
  Visual review is left to the user as requested; no automated checks were run
  for this styling-only adjustment. Included in the Phase 3 continuation checkpoint; undeployed.

- [x] Refine project identity in the Dashboard Projects widget (2026-09-09):
  14px folder outlines beside project names preserve the original project color,
  inherit the associated client color when absent, and otherwise fall back to
  neutral. The client/pending-time line now aligns with the folder's left edge,
  matching expense metadata alignment while distinguishing projects from expense
  category dots. Icons remain decorative within the project-name button, with no
  extra keyboard stop. Client links, pending values, filters and row padding are
  preserved; long names truncate. No data fields or other project lists changed.
  Red/green component coverage passes. The focused project navigation/layout
  scenario passes in Chromium, Firefox and WebKit at 1440/390/320px in light and
  dark mode, including exact/inherited colors, 14px sizing and metadata alignment.
  Included in the Phase 3 continuation checkpoint; undeployed.

- [x] Extend project identity across Planner, Projects, and project detail
  (2026-09-10): Planner project attachments use the closed-folder glyph while
  deadline markers retain their flag. The Projects page uses one section-level
  neutral project icon, text-only card titles, and the same 24px active/archived grid
  spacing as Clients. Project detail replaces the title dot with the shared
  project-color folder, preserving project-first, inherited-client, and neutral
  fallback behavior. Cards match Client padding, group their status badge and
  title together while keeping the aligned menu at the far right, and omit the recent-activity label/date while
  retaining the existing sort input. Project-list and client-dashboard cards
  share one responsive details row with text on the left and invoice/deadline
  pills on the right, removing the separate empty footer space while preserving
  narrow-card wrapping. This changes no persisted records. All 59 focused
  component checks, lint, typecheck, and the full 50-page production
  build pass. The initial project-icon/spacing Chromium scenario passed before
  the user reserved further visual review; the final card and column refinements were not
  browser-reviewed. The work remains uncommitted and undeployed.

- [x] Extend matching identity and navigation to clients (2026-09-10): the
  Clients page places the shared users glyph in neutral muted-foreground beside
  its heading, while Client
  Dashboard replaces the former color dot with the Planner's single-user icon using the exact saved
  client color or the neutral fallback. Associated client names in project cards
  are native navigation controls with pointer, underline, focus, and isolated
  click behavior so they open the client without opening the project. No stored
  relationship or color data changes. All 68 related component checks, lint,
  typecheck, and the full 50-page production build pass. The client-name hover
  treatment matches the existing Project Dashboard link without a custom
  underline offset. Final browser review remains with the user. The work remains
  uncommitted and undeployed.

- [x] Trace the Dashboard scrolling console error (2026-09-08): opened the
  user's exact `VM2292:2:19429` source in Edge DevTools. The failing
  `et.reportAllChanges` callback is DevTools' injected INP/Web Vitals reporter
  reading `metric.entries[0].startTime` without an entry. It includes
  `window.devToolsReportSoftNavs` and matches Chromium's live-metrics script;
  the current upstream event builders use optional entry access in
  [spec.ts](https://github.com/ChromeDevTools/devtools-frontend/blob/main/front_end/models/live-metrics/web-vitals-injected/spec/spec.ts).
  No matching reporter exists in app source, the diagnostics SDK, or Recharts,
  and the local DebugBundle incident list is empty. A disposable Chromium
  diagnostic passed 15 scroll gestures at 1280/390px, chart keyboard interaction,
  and three Planner/Dashboard round trips with no runtime or ErrorBoundary
  errors. No app-code patch or error suppression was applied. Closing DevTools
  and reloading avoids its injected reporter; browser-release inclusion of the
  upstream guard was not verified.

- [x] Verify the Reports navigation provider fix locally (2026-09-08). Reproduced the
  reported `useYjs` error by opening Expenses, emitting a shared Modal hot update,
  then opening Reports for the first time with enforcement enabled. Vite loaded
  a new consumer-side context while the original provider remained mounted.
  The same module-identity issue silently dropped Reports' billing context.
  UI-independent context modules preserve both identities without changing
  provider lifecycle, persisted records, routing, or entitlement decisions.
  The exact browser reproduction and the red/green billing-context unit
  regression pass. Earlier cold/default-enforcement smoke checks missed this
  path; the standard browser gate now includes it and catches handled React
  ErrorBoundary errors. Docker-backed validation passes: 268 files / 2,513 unit
  tests with the configured per-file coverage gate, all 47 Chromium smoke
  scenarios, lint, typecheck, the 50-page production build, and six PWA checks.
  The existing localhost workspace also passes fresh Expenses -> Modal HMR ->
  first Reports navigation with advanced report access, retained totals, and
  In sync status. The stopped dev app required a scoped container restart after
  a separate file-watcher ENOMEM; no browser data reset was needed. Docs and
  architecture guidance are reconciled. Included in the Phase 3 continuation checkpoint; undeployed.

- [x] Refine Expenses overview interactions locally (2026-09-08): Show more
  opens the shared Modal with the last 30 local calendar days of recorded
  activity; the widget stays at three rows and retains its next-payment hint.
  Both activity views use padded rows, pointer cursors, and the shared blue
  service-name hover/focus treatment. Detail-modal navigation and close-focus
  restoration are verified; Modal exposes an optional close-autofocus passthrough
  without changing existing callers. Recurring expenses and Upcoming payments
  use full-area native buttons and no bottom links, preserving their destinations.
  Red/green regressions and 35 focused tests pass, with the changed overview files
  above the 75% per-file coverage gate. Four expense Chromium scenarios pass,
  including keyboard activation, card-edge clicks, original payment/reload flows,
  30-day boundaries, nested detail navigation, and modal scrolling at 1440/390/320px.
  Lint, typecheck, the production build, and diff checks pass. Specs are reconciled;
  the original expense list/tabs remain unchanged. Included in the Phase 3 continuation checkpoint; undeployed.

- [x] Complete the Program Phase 3 Expenses overview locally (2026-09-08):
  neutral cards for period paid spend, estimated monthly recurring commitments,
  existing upcoming occurrences, and top category; six-month spending bars,
  category breakdown, and recorded activity. Phones use a summary rail and
  place the original actionable list before stacked analytical panels.
  The attempted list/table redesign was removed at the user's request:
  `ExpenseList`, `ExpenseRow`, the status-tab markup, and list props match the
  preceding commit. Existing sorting, status/date buckets, recurrence previews,
  filters, and payment/edit flows are preserved. Tests now distinguish original
  row headings from the same expense appearing in Recent activity.
  Paid FX snapshots remain authoritative; mixed unavailable currencies never
  become a combined chart/trend. Archived category names remain available in
  summaries. History failures expose retry while preserving existing billing/
  reports completeness gates; nested archived edits refresh overview values.
  Red/green regressions cover projections, history failure/retry, archive
  observation, completeness, and category retention. Docker-backed validation:
  268 files / 2,510 tests and the 75% per-file coverage gate passed; the final
  category wiring also passed the 14-test expense/list integration check.
  All 44 Chromium smoke scenarios and six production PWA checks passed,
  including first Expenses/chart navigation offline. Responsive captures were
  inspected at desktop and 320/390px, with overflow checks through 1440px.
  Final lint, typecheck, the 50-page production build, and diff checks passed.
  Specifications, hook interface docs, architecture summaries, and tracking
  are reconciled. No dependencies or persisted schemas changed. Included in the Phase 3 continuation checkpoint; undeployed. Subsequent
  Phase 3 work remains open.

- [x] Reconcile and validate the complete Phase 3 local checkpoint (2026-09-08):
  dashboard layout/reports and follow-up fixes, homepage presentation/copy,
  product naming, and shared project icons. Specs, acceptance criteria,
  architecture summaries, development guidance, and work tracking match the
  final implementation. Docker-backed lint, typecheck, all 266 files / 2,497
  tests with the 75% per-file coverage gate, all 42 Chromium smoke scenarios,
  the 50-page production build, and all five production PWA checks pass.
  Coverage used `docker compose run --rm app npx vitest run --pool=threads
  --maxWorkers=2 --testTimeout=30000 --coverage`; the PWA checks consumed that
  completed production build. An initial run inside the interactive billing
  sandbox inherited enforcement flags and failed default account-policy
  fixtures; the isolated gate passed without source or assertion changes.
  README now explains the validation environment and dependency-volume boundary.
  Release assessment: next core-app minor release (`1.6.0` from `1.5.0`), with
  no changed published agent artifacts. This is a local commit checkpoint only;
  versions, tags, remote publication, and deployment are not part of it.
  Final homepage captures and the remaining Phase 3/launch work stay pending.

- [x] Complete the Reports Overview refinement locally: bordered chart aligned with the
  four cards, right-aligned legend, neutral preceding-period trends, 8h minimum
  axis ceiling rounded up for larger daily totals, and removal of the upcoming
  estimate note and visible daily-values dropdown. Implementation, 74 focused
  tests with all changed files above 75% coverage, desktop/phone Chromium checks,
  lint, typecheck, and the production build pass. All five production PWA checks
  pass, including first dashboard/chart navigation offline and the keyboard
  tooltip. The stale dropdown interaction in that smoke was replaced with the
  screen-reader table and tooltip assertions. No persisted data or mutation
  contract changed; the refinement is part of the local Phase 3 checkpoint and
  remains undeployed.
  Follow-up crash correction: the Dashboard currency-warning effect still read
  removed `report.upcomingExpenses` after exchange rates loaded successfully.
  The earlier snapshot fixture used null rates and skipped that branch. Updating
  it to successful rates reproduced the exact exception; removing the obsolete
  reference fixes it while preserving conversion warnings. All 75 dashboard
  tests and three Chromium scenarios now pass, including actual asynchronous
  rate loading and a reload with cached rates in an isolated browser context.
  Final presentation refinement removes the chart's duplicate total/trend and
  aligns its legend with the title. Labels use “vs last month”, “vs last 90d”,
  “New”, and “N/A”; trend rows stay on one line with full hover text. All 75
  dashboard tests, three responsive/currency Chromium scenarios, changed-file
  lint, and the repository typecheck pass.

- [x] Complete the Program Phase 3 dashboard readability slice locally
  (2026-09-08). Today and Upcoming share existing task/recurrence/timer/expense
  handlers; Upcoming exposes all items after the first five. Fixed summary cards
  show saved time today, tasks due today, this month's hourly unbilled estimate,
  and all unpaid invoices. A preset selector controls four report metrics and
  the stacked actual billable/non-billable chart. Phone DOM order puts actions
  first, with a horizontal summary rail. Definitions are authoritative in
  `spec/designs/work-and-time.md#dashboard-overview`.
  History observes validated active/archive maps, loads required entry years and
  legacy billing intervals, ignores stale requests, and exposes loading/retry.
  Paid snapshots and canonical eligibility remain authoritative; failed FX
  preserves original currencies without a retry loop. Recharts 3.10.1 and its
  matching React peer are pinned; the chart engine is a separate ~105 KB gzip
  chunk. Total compressed app JavaScript increased by ~109 KB against the local
  pre-change build. The PWA cache tolerates Origin-header variation only for
  manifest-listed public build assets, enabling first dashboard navigation offline.
  Docker validation: 266 files / 2,483 tests and all 75% per-file coverage
  thresholds pass, including the dashboard modules now in the regular coverage
  gate. The busy host required the isolated command
  `npx vitest run --pool=threads --maxWorkers=2 --testTimeout=30000 --coverage`;
  no assertions or persisted timeout defaults were relaxed. All 41 Chromium
  smoke scenarios were verified through the full suite and focused reruns of
  the updated dashboard fixture/payment-snapshot selectors. Keyboard tooltip,
  exact daily values, historical periods, and 320/390/768/1024/1440px layouts
  pass; light/dark screenshots were inspected. Lint, typecheck, the real 50-page
  production build, all five PWA smokes, and diff checks pass. Existing homepage
  edits, recent-widget limits, other actions, routes, `/reports` entitlements,
  Yjs contracts and provider behavior are preserved. These are the initial
  slice's validation results; final checkpoint evidence is recorded above.
  Follow-up runtime verification (2026-09-08): the running full-stack app used
  `tasktime-dev_node_modules`, separate from the validated `tasktime_node_modules`
  volume, and still lacked Recharts. Installed the existing lockfile with
  `docker exec tasktime npm ci` and triggered Vite's config restart without
  stopping the Worker/Stripe stack. The actual server on port 3101 now resolves
  the chart module; a fresh Chromium context renders the dashboard chart with
  zero Vite overlays or page exceptions. The dependency-refresh workflow is
  documented in README; no application source correction was required.
  Follow-up visual refinement: Today/Upcoming now stretch to equal desktop
  heights. Upcoming's centered empty state uses a 32px icon and title only;
  stacked phone panels retain natural heights. All 28 existing focused dashboard
  tests and changed-component lint pass. Fresh Chromium checks against the
  running app verify equal 1440px panel heights, compact 390/320px stacking,
  the smaller icon, no description, no page overflow, and no page exceptions.

- [x] Align Projects with the closed-folder icon through shared `ProjectIcon`,
  including desktop/mobile navigation, onboarding, dashboard summaries, project
  and client empty states, and report filters. The New Task clipboard remains
  unchanged. This visual-only change passes 63 existing focused component tests,
  lint, typecheck, and the production build/PWA gate locally.
- [x] Complete the simplified Program Phase 2 local gate. The focused origin,
  provider-bootstrap, backup/restore, metrics, and agent tests pass alongside
  lint, app and Worker typechecks, the full Worker suite, the real split 50-page
  production build, and agent bridge/bundle smokes. The private runbook now
  contains the supervised per-user reconnect/import, hosted-service verification,
  PWA/Push transition, exact two-Pages-project/one-Worker topology, immutable
  root rollback artifact, deployment-authority checks, ordered stop/go stages,
  reusable private execution-record template, and final Cloudflare/OAuth/DNS
  cleanup inventory. No live change occurred.
- [x] Complete Program Phase 2 Slice 2 locally: emit deterministic `dist-app`
  and `dist-site` release inputs while retaining the existing combined `dist`
  surface and application root. App-only PWA/SPA ownership and site-only Astro/
  discovery/robots ownership are enforced; unequal collisions, missing outputs,
  wrong product canonical links, and missing referenced assets fail the build.
  Five focused red/green tests, the real 50-page build, lint, and typecheck pass.
  No split artifact has been deployed and no live route or domain changed.
- [x] Complete Program Phase 2 origin preparation locally: centralize exact validated
  marketing, application, Worker, and agent-documentation
  origins; add `app.tasktime.pro` compatibility to browser metrics, agent bridge,
  and both Google Drive and Dropbox Worker OAuth paths; and reject malformed,
  credential-bearing, wildcard/suffix, path-bearing, and non-HTTPS non-loopback
  authority while preserving the exact production-preview loopback origin.
  Focused app tests, lint, app/Worker typechecks, the combined build,
  and the complete Worker suite passed at this checkpoint. No live configuration, OAuth-console, domain,
  deployment, or agent-publication change occurred.
- [x] Simplify Program Phase 2 to the supervised two-user path: use the same
  provider's existing pristine-device bootstrap first and the complete validated,
  crash-safe portable backup/import only as fallback. Do not build or retain a
  cross-window migrator, and never copy origin-scoped OAuth, license, Push,
  metrics, or agent-pairing state. Keep the old workspace available until the
  new origin is verified.
- [x] Keep production telemetry provider-neutral by passing the lifecycle-selected Google Drive or Dropbox hosted-service session into the existing privacy-safe active-person dedupe path; reconcile the internal analysis wording without adding provider identity to metric rows. Also confirm successful portable-backup restores with a toast and replace the Dashboard Time Entries widget's hidden 30-day cutoff with a newest-first 10-entry limit while retaining its visible project filter and the separate expense window; when no active entries remain, load the newest available archived year so stale-but-latest work is still shown.
- [x] Implement the Program Phase 1 subscription client locally with every
  production build control false: lifecycle-bound ES256 cache/status, Account
  billing shadow UI and Checkout-return recovery, forward-only one-active-client
  policy, current-month Free Reports Overview/static advanced previews, and
  hosted-email attempt recovery. Modal upgrade prompts are neutral and keep
  their icon-labelled primary action last in the standard right-aligned footer.
  No production feature is enabled or deployed.
- [x] Replace the synthetic billing-state preview with an explicit loopback-only
  pre-production sandbox. The app now uses the normal local Worker-backed
  catalog/status/license/trial/Stripe test Checkout/webhook/reconciliation/Portal
  flow, disables the bundled catalog fallback, waits for a matching connected
  cloud lifecycle before consuming a Checkout return, and exercises hosted Send
  plus delivery-status through the normal Pro entitlement, local quota,
  idempotency, recovery, and configured Resend path without adding sandbox-only
  banners or developer-facing notices to product screens. The local Worker has
  exact localhost return validation, ignored mode-0600 secret/signing material
  preparation, repeatable local D1 migrations and rollout approvals, and a
  bounded Stripe webhook listener command. Production controls/configuration
  remain unchanged and off.
- [x] Collapse the recurring billing-sandbox workflow into the default root
  `make dev` entrypoint. In the operator checkout it prepares local
  configuration/D1 and starts the app, Worker, and Dockerized Stripe webhook
  listener as one attached Compose stack with shared shutdown; an expired Stripe
  test login or missing ignored service credential is reported before startup.
  Lower-level private commands remain for diagnosis rather than normal use.
  Multi-profile Stripe CLI discovery validates
  the exact TaskTime Price instead of assuming `[default]`; attached logs redact
  the local webhook secret, and normal startup installs Worker dependencies once.
  `make dev-billing-sandbox` remains a compatibility alias and `make dev-core`
  retains an isolated public/diagnostic fallback. A local parity regression
  prevents the overlay from disabling production-enabled Worker controls, and
  preparation rejects a missing Resend credential before the UI can encounter a
  hosted-email 503. The attached services run in a dedicated Compose project so
  one-off Docker validation cannot join their lifecycle and stop the stack. The
  same preparation now applies the existing idempotent local Web Push schema
  before the shared scheduled sidecar starts, preventing an empty Push D1 from
  reporting a failure while billing/email recovery succeeds.
- [x] Recover a lifecycle-bound browser email marker whose earlier request was
  rejected before the Worker created a durable attempt. An authenticated
  `ATTEMPT_NOT_FOUND` marks only that local marker rejected and silently restores
  the explicit Send action. Existing attempts and entitled-send `5xx` responses
  are checked automatically, with bounded polling while the modal remains open
  and no manual status button. A genuinely unknown delivery stays visible and
  blocked from duplicate Send; checking never sends, replays, clears unrelated
  attempts, or treats other 404s as safe recovery. Completed and terminal-partial
  markers are also rediscovered when a crash leaves the unchanged invoice
  without its Yjs sent timestamp. Owned status proof reapplies the accepted
  customer delivery once, removes Send, preserves any forward-copy warning, and
  already-sent invoices stop polling.
- [x] Keep the public Free/Pro catalog visible in Plan & Billing before cloud
  setup, defer the Google Drive or Dropbox prerequisite to trial and purchase
  actions with nearby guidance, and distinguish missing cloud identity from a
  previous Cloud Sync connection that only needs reconnecting or a connected
  account whose billing status needs refreshing. Setup/reconnect guidance stays
  neutral and uses the primary icon-labelled action. No billing mutation
  starts before canonical provider-bound status is available. The same Free/Pro
  cards now remain visible after status loads, mark only the verified active
  card as **Current plan**, and contain trial, purchase, Portal, and recovery
  actions without a separate hosted-email usage card. The one-time trial names
  the connected provider email beside its action and uses neutral provider copy
  until that email is available, ties eligibility to the connected TaskTime cloud
  account, and explains that reconnect or verified provider transfer preserves
  it; the stable TaskTime reference now follows that email as an opaque support/
  operator handle rather than an authentication or Stripe identity.
  **Start free trial** itself provides the explicit confirmation without a redundant checkbox. Loopback
  review now renders the same bundled values as `/pricing/` immediately, without a
  blocking loading notice. The founding amount is footnoted as limited to the
  first 250 paid members, while exhausted status displays the unstarred
  standard offer; production catalog authority remains Worker-only.
- [x] Refine the Plan & Billing purchase footer and Dropbox identity fallback.
  Start trial remains on the left; the rocket-led Get Pro action and the
  tax qualifier align right, with the shared loading spinner shown while
  Checkout opens. The qualifier disappears with Get Pro after purchase, and
  **Manage billing** uses the same spinner while Stripe Portal navigation is
  opening. Renewal disclosure remains in hosted Checkout. **Manage billing**
  appears only for verified subscription-backed Pro, even when an
  otherwise-Free account retains a Stripe customer record. Dropbox shows the
  connected email when available and stays quiet for a legacy session without
  one instead of prompting for identity-only reconnection. An expired prior
  Checkout is now retired and retried once from the same explicit Get Pro click
  when the offer remains unchanged; changed offers still require reconfirmation,
  and failed actions never expose internal billing codes.
- [x] Reconcile Stripe Portal returns before presenting subscription changes.
  The fixed return marker triggers a canonical Stripe refresh but is never
  treated as cancellation proof; webhook and scheduled reconciliation remain
  authoritative fallbacks. A verified period-end cancellation displays the
  neutral **Subscription set to end** notice with its effective date and confirms
  continued Pro access without describing the end as "soon." Return handling now
  preserves the exact-bound signed device plan while the selected provider
  reconnects, gates only online status/Stripe work on connection readiness,
  retries a transient failure after canonical status recovery without a tab
  change, and reserves the **You are offline** notice for a browser-reported
  offline state. A known Pro browser never falls back to trial or **Get Pro**
  presentation during that reconnect. The explicit **Refresh status** action now
  requests canonical `user_retry` reconciliation and forces the following signed
  status read so the ordinary foreground cooldown cannot hide a provider change.
- [x] Align entitlement presentation and universally Free client capacity across
  product surfaces (2026-09-10, uncommitted). `BillingContext` now publishes one
  verified plan plus connection-readiness state, while a shared Get Pro policy
  drives both Plan & Billing and the new rocket-led Reports Overview action.
  Cached Pro remains Pro while reconnecting; Reports stays locally available and
  hosted Send distinguishes offline, automatic reconnect, and explicit Cloud
  Sync recovery instead of showing an upgrade prompt.
  Locked advanced Reports previews now use that same state rather than one
  generic account-confirmation fallback: a fresh account-free browser offers
  **Get Pro to unlock** the selected report, explicit reconnect opens Cloud
  Sync, automatic reconnect shows progress, and offline asks the user to go
  online.
  Fresh unresolved browsers can create their first client in both browser and
  agent paths, while a second active client still requires verified Pro status.
  The focused Reports entry-point/preview/policy slice passes 18 tests; the
  complete coverage gate passes 278 files / 2,668 tests with all thresholds,
  plus lint, typecheck, and the 50-page production build. Fresh isolated local
  browser checks confirm the Reports title-row action, the unblocked first-client
  form, and the Monthly preview's new Get Pro state. Production controls remain
  unchanged; no account, provider, billing, deployment, commit, or publication
  action occurred.
- [x] Harden billing-state lifecycle before launch preparation (2026-09-10,
  uncommitted). The pre-ship/security review found and fixed open-tab license
  expiry, response/sleep latency extending signed time, non-finite verification
  clocks, and offline public keys expiring at their one-hour HTTP freshness
  boundary instead of the signed-license window. Expiry/rollback deselects only
  the matching cache binding and leaves product data/license history intact.
  Failed/disconnected canonical status clears stale online actions and usage
  while retaining valid exact-bound Pro. Account-switch guards cover render-time
  plan selection, deferred Checkout/Portal/trial responses, and conditional cache
  writes/cleanup. Moved-source and partial/mismatched hosted identities retain
  reconnect guidance instead of being mistaken for fresh account-free browsers.
  Client-limit, hosted-email, and locked-report notices now share recovery
  classification. Queued client creates/restores re-read the current plan after
  acquiring the lock in both browser and agent paths, including the app-session
  scope adapter. No persisted schema, public wire shape, pricing, trial policy,
  production switch, Worker implementation, or live provider state changed.
  Final app coverage passes 278 files / 2,694 tests with all per-file thresholds;
  lint and app/Worker typechecks pass. Cross-browser Reports/client/account
  checks pass nine scenarios across Chromium, Firefox, and WebKit. The final
  50-page production build and all six PWA checks pass. The unchanged private
  Worker suite passes 37 files / 355 tests with `--maxWorkers=1
  --testTimeout=15000`; the default five-second local D1 test budget timed out
  during preceding runs, so the passing result uses an explicit larger budget
  without changing source or assertions. This is local implementation evidence,
  not production launch approval: exact live configuration/signing/Stripe and
  webhook/return-route validation plus the supervised license/recovery/hosted-
  email canary remain separate release gates. No commit, publish, deployment,
  live billing mutation, or user-data reset occurred.
- [x] Add the locally verified permanent complimentary-Pro path. Plan & Billing
  shows the opaque account reference after the provider email and renders a
  grant-backed plan as **Complimentary Pro** with no paid pricing, tax, purchase,
  or Portal controls. The private owner operation supports preview, issue,
  retained-history review, and revoke with an audit trail and atomic billing-
  profile-deletion revocation. Regression coverage proves trial eligibility,
  founding capacity, and Stripe state are untouched. Production migration,
  Worker/app release, and real grants remain explicit release operations.
- [x] Add an isolated local complimentary-Pro rehearsal that reuses the
  transactional production domain operations and supports the full preview/
  issue/UI refresh/history/revoke loop without access to production state.
  Persistence and simultaneous local-runtime access are regression-covered;
  this local evidence does not authorize release.
- [x] Correct the local Stripe Checkout redirect boundary after the real hosted
  URL exposed opaque fragment state. The browser and Worker now preserve that
  fragment only for the exact credential-free HTTPS Stripe Checkout host, with
  red/green contract coverage. A provider-authenticated browser proof reached
  Stripe test Checkout without entering payment details or completing a
  purchase; Checkout return, webhook, and subscription convergence remain
  separate owner-entered evidence.
- [x] Simplify hosted Checkout after the first browser review. The explicit Get
  Pro action passes the locally verified provider email as optional billing
  contact data only, prefilling new and email-less mapped Stripe Customers while
  preserving an existing Stripe billing email. Checkout keeps automatic tax,
  business tax-ID support, and address/name propagation but no longer forces a
  full billing address or separate TaskTime Terms checkbox. Old clients may omit
  the additive field, and email remains non-authoritative for account, trial,
  transfer, or entitlement decisions. Final production tax and consent approval
  remains open. The final complete candidate evidence is recorded below.
- [x] Pass the local subscription candidate gates. The pre-production sandbox
  candidate now passes 259 app files / 2,437 tests, coverage, lint, repository
  typecheck, 39 Chromium smokes, four PWA smokes, and the 50-page merged
  production app/site build. The finalized private Worker candidate passes 33
  files / 307 tests, Worker typecheck, both migration verifiers, and strict
  current-schema attestation. A fresh authenticated multi-profile
  startup selected the TaskTime account by exact Price, reached the attached
  app/healthy Worker/listener stack, and shut down cleanly with `Ctrl+C`. The earlier
  bounded Stripe lifecycle rehearsal remains separate evidence. A later
  owner-entered browser Checkout completed in Stripe test mode; the scheduled
  reconciler recovered its missed local event, terminalized the attempt and
  founding slot, and the app rendered subscription-backed Pro. A repeated
  scheduler pass made no additional database change.
  The separately recorded real Stripe test-mode lifecycle rehearsal also passed,
  closing Program Phase 1 locally;
  this remains distinct from production deployment or release approval.
- [x] Prepare core app `1.5.2`: normalize browser-serialized invoice hours, rates, flat rates, and quantities before pricing/persistence/finalization; preserve explicit zero rates; keep merged parent/child selection and inherited pricing consistent; and reconcile compatible legacy task/project-breakdown copies while rejecting conflicting or unsupported nested copies before source billing state changes. No agent artifact, backup schema, Worker, or public-site content release is required.
- [x] Validate `1.5.2` with 2,282 Docker-backed tests across 243 files at 93.12% statement coverage, zero-diagnostic typecheck, lint, production app/public-site build, all 39 browser smoke tests, and both PWA smoke tests.
- [x] Prepare core app `1.5.1`: harden invoice time finalization UX by ignoring source seconds in invoice-facing hours and notices while retaining exact billing snapshots, accepting untouched canonical rounding without false reductions or adjustments, aggregating real reductions by task name, and suppressing internal identifiers including legacy title fallbacks. No agent artifact, backup schema, or Worker release is required.
- [x] Validate the invoice hardening with 2,241 Docker-backed tests across 240 files at 93.12% statement coverage, zero-diagnostic typecheck, lint, production app/public-site build, and all 39 browser smoke tests.
- [x] Prepare core app `1.4.1`: correct invoice custom/preset billing ranges so the full local end date is eligible in browser and agent composition, preserve historical snapshot-less invoice matching, and normalize exported custom-report timestamps to inclusive day boundaries. No agent artifact, backup schema, or Worker release is required.
- [x] Make direct Drive sync more responsive without weakening mode boundaries: Backup and Sync modes debounce note edits for 1.5 seconds, pending local work retries with bounded backoff after active-sync/Web Lock contention, Sync mode checks every five minutes only while visible, and Manual mode remains explicit-only.
- [x] Retire the Drive data proxy and temporary staging environment. The active
  edge service now provides direct Drive control-plane sessions only, denies old
  `/drive/*` browser preflight without CORS permission, and permits the exact
  local production-preview origin. The isolated staging resources, local secret
  material, configuration, tests, and runbook are removed. Current privacy,
  terms, contracts, specifications, architecture, contributor guidance, and
  public copy state the direct browser-to-Google Drive boundary.
- [x] Complete the provider-neutral cloud-sync and Dropbox production rollout for approved/current accounts recorded in `status/cloud-sync-provider-expansion.md`. Google Drive and Dropbox now share the direct browser-to-provider data plane, active-provider hosted identity, backup and destructive lifecycles, and explicit transfer flow. The promoted moved-source recovery offers the recorded destination first and permits source reuse only through verified source-only deletion plus a complete push-only seed. The existing production Google Drive session survived the upgrade and returned to In sync; transfer initialization and UI exposure are live, while full two-provider move coverage comes from the real-account local production-preview canaries. Broad new-user Dropbox availability remains gated on App Console production access followed by the non-destructive post-approval sign-in/token/direct-file canary.
- [x] Align connected-account presentation across providers. New/reconnected
  Dropbox grants add only `account_info.read`; the browser reads the verified
  email directly from Dropbox and keeps it in the local auth record, while the
  Worker retains only its pseudonymous subject. Cloud Sync and Plan & Billing
  show the provider email when available and neutral connected-provider copy
  otherwise; the stable `TT-…` reference remains an internal/support contract
  and is never the customer-facing identity. Existing file-scope-only Dropbox
  sessions stay valid and can reconnect explicitly to add the email. Final
  focused billing/Dropbox-auth coverage passes 38 tests; the completed broader
  gate passes 2,344 app tests, 177 Worker tests, lint, both typechecks, and the
  merged app/site build. Local browser review confirms the legacy Dropbox
  connection shows neutral identity copy in Cloud Sync and Plan & Billing.
- [x] Refine provider-transfer hierarchy: show the selected provider's official mark beside its lifecycle-driven title, place transient transfer state first, and expose durable-stage determinate progress with accessible semantics.
- [x] Replace provider-transfer storage jargon with provider-specific plain language and a compact warning that distinguishes closing TaskTime on other devices from disconnecting their authorization.
- [x] Simplify the transfer warning to one title-free instruction and add the destination provider mark to the Connect & transfer action.
- [x] Make transfer progress truthful and transient: hold at zero until the first durable stage, animate a reduced-motion-safe traveling highlight inside the filled line during work, and remove the panel once the success toast and switched provider card take over.
- [x] Make Dropbox a default-on client capability, retain only an explicit false emergency UI opt-out, and make onboarding provider-neutral while preserving truthful Drive-only fallback copy for that opt-out.
- [x] Complete all six invoice-cancellation slices: terminal retained records, replay-safe source release, Canceled UI/PDF safety, zero-contribution financial reporting, agent parity, and backup `1.5` compatibility.
- [x] Expose the existing paid-invoice correction in the browser three-dot menu with explicit confirmation, paid-only eligibility, refund-safe wording, payment-detail clearing, preserved billing-source claims, and Outstanding/Overdue routing.
- [x] Complete pre-ship hardening for cancellation commit races, persisted-plan field constraints, late-arriving owned claims, protected later billing, and theme-aware canceled-state UI tokens.
- [x] Release the completed cancellation scope as `v1.2.0`: core app `1.2.0`, backup contract `1.5`, agent bridge/MCP and OpenClaw/Claude bundles `0.3.0`, ClawHub skill `1.1.0`, and Claude marketplace `1.1.0`; no private Worker change was required.
- [x] Cross-validate critical persistence and billing specifications against implementation and historical fixtures.
- [x] Complete the dependency-ordered remediation and release checklist in `status/critical-path-assurance.md`.
- [ ] Continue gradual TypeScript migration without breaking stable imports or persisted contracts.
- [x] Establish a zero-diagnostic repository-wide TypeScript baseline and enforce it in the release gate.
- [ ] Improve testing infrastructure while preserving the per-file coverage gate for hooks and utilities.
- [x] Centralize timer lifecycle/recovery, manual time-entry protection, recurring task state, and relationship-bearing work-entity writes across UI and agent surfaces.
- [x] Fail closed on duplicate entity creates, protect billed/tax-claimed expense deletion, and commit paid cross-currency expense mutations only after snapshot preparation.
- [x] Align individual dashboard time-entry and Hours-report total/billable durations with the seconds-aware task display so sub-minute work never appears as `0m`.

## Production baseline

- [x] Yjs multi-document storage and IndexedDB persistence
- [x] Manual, backup, and bidirectional Drive sync modes
- [x] Projects, clients, tasks/subtasks, timers, time entries, planner, goals, and notes
- [x] Expenses, recurrences, tax periods, invoices, quotes, payments, reports, and export/import
- [x] Responsive PWA shell, offline indicator, service worker, and mobile navigation

The July 2026 critical-path assurance phase supplies deeper edge-case, historical-compatibility, failure-injection, browser, PWA, and live-agent evidence for this baseline.
## September 25 DebugBundle v3 and incident hygiene — local app candidate

Core now pins `@debugbundle/sdk-browser` 3.0.0. The app keeps console visibility
but removes its duplicate global DebugBundle capture handlers; the SDK already
captures browser errors and unhandled rejections with native context. Handled
sync and application incidents remain explicit. A red regression demonstrated
the duplicate path before removal. The DebugBundle profile was reconciled with
the independent app/site/Worker repositories and validates cleanly.

The complete core Docker gate passes: zero audit vulnerabilities, lint,
typecheck, build-artifact tests, 293 unit suites (3,069 passed, one existing
skip) with per-file coverage, 119 Chromium smoke journeys, five PWA checks,
production app/recovery builds and site contract export. Evidence:
`/private/tmp/tasktime-debugbundle-core-gate.log`.

Hosted DebugBundle now runs a passing 2xx homepage availability check for the
app. An exact third-party Cloudflare beacon resource-error rule demotes that
optional noise, and its existing incident was resolved. Sixteen historical
incidents from retired `tasktime-web` were resolved as obsolete groups while
retaining their records. Five `tasktime-app` incidents remain open: two current
Drive sync groups last seen September 25, an older Drive failure, a remote
Dropbox validation failure and an AbortError lacking source context. The live
1.6.2 Drive bundle shows a timed-out `/auth/access-token` request; the existing
local v1.6.3 recovery work is not production proof. No current sync or AbortError
group was suppressed or marked fixed. This app candidate is uncommitted and
undeployed; retained-profile acceptance and live verification remain open.

September 25 follow-up: the hosted app health check is associated with the
existing email and Slack new-incident rules; service-scoped recurrence rules
now cover its regressed availability incident after recovery. The SDK sends
trace headers only to the configured Worker's `/auth/` path once the private
Worker has deployed additive app-origin CORS support, and attaches the exact
build version as diagnostic deploy context. It does not trace direct provider
file requests. Focused tests passed red/green. The full app release gate is
green for this final candidate: zero audit vulnerabilities, lint, typecheck,
293 unit suites (3,069 passed, one existing skip) with per-file coverage,
119 Chromium checks, five PWA checks, production builds and site contract
export. Evidence: `/private/tmp/tasktime-debugbundle-core-final-gate.log`.
Do not infer production compatibility until the Worker CORS canary and
retained Edge-profile acceptance pass.
