## December 25 DebugBundle cloud merge and Browser SDK 3.6.0 — published and verified

Site source `6209434` passed Site CI `51764360997`, preparation `51766823635`
(archive SHA-256
`c4c0ce4b58bdab524822b52cac8a45a6726a41662209895a17594c044c0b41e2`), and
archive-only promotion `51767381346`, with GitHub release
`site-2026.12.25-debugbundle-v3.6` published. Clean reviewed `v1.6.9`
core/recovery pins are active with unchanged `reader.js` bytes; live routes,
static 404, IndexNow key, and diagnostics JS byte parity (`3.6.0`) pass.

The public site DebugBundle project was merged into the single canonical
**TaskTime Pro** (`slug: tasktime`) cloud project under service `Site`
(`input_name: tasktime-site`), keeping the existing site project token, origin
allowlist, health check, funnels, and capture rules active. Site now pins
`@debugbundle/sdk-browser` `3.6.0` (up from `3.2.0`), adding tab-scoped session
continuity across multi-page navigation/reloads and default automated-browser
bot filtering while preserving site error capture.

Independent full Docker release gate passes on Node `v22.24.0`: **0** audit
vulnerabilities (`astro@7.5.3`, `@astrojs/markdown-remark@7.4.0`,
`@astrojs/rss@4.0.20`, plus patched ESM `css-select`/`css-what`/`domutils`
overrides verified with `svgo`), 17/17 native tests, 54-page build, and 28/28
Chromium browser checks with production diagnostics enabled. All edits remain
uncommitted; see `tasktime-site/STATUS.md`.

## November 4 anonymous visitor analytics — published and verified

Site source `b2aadbb` passed exact-source CI, preparation and archive-only
promotion, with GitHub release `site-2026.11.04-analytics`. Its policy describes
the stored random browser identifier and project-specific hash; account and
website/app identity linking remain excluded. Clean core/recovery pins identify
v1.6.7, with unchanged reader bytes.

All 281 served files match the reviewed archive with only recorded Cloudflare
transformations. Twenty responsive live checks and policy/catalogue visual review
pass. Real hosted analytics accepts all observed events and preserves one visitor
hash across refreshes/navigation. Aligned hourly reports contain the verification
traffic; this is not an audience-growth claim. Health/incident monitoring is
unchanged, and the previous archive is retained and verified. Site source CI,
production gates and documentation follow-up CI pass. Core app v1.6.7 is now
independently published and verified; no Worker or agent distribution changed.
See the site's `STATUS.md` and private infrastructure for provenance and rollback.

## November 3 standard anonymous site analytics — locally validated, unreleased

The owner approved standard mode and a brief, accurate policy disclosure.
SDK 3.2.0 stores a random project-scoped first-party browser identifier and sends
its hash to recognise repeat browsers. No account identity or app linking is
added; the three existing intent funnels retain their meaning. Sessions still
restart on full page loads, so visitor hashes measure browser reach. Hosted site
settings are standard with consent_required false; only privacy_mode changed.
The currently published client remains strict until this source is released.

The full independent gate passes: zero dependency findings, 17 native checks,
53 built pages and 27 browser checks, including real SDK visitor continuity
across reloads and navigation. Final policy/config assertions also pass. Source
remains uncommitted and unpublished. Publish this site policy/runtime before the
independent app patch. No dependency, agent, Worker or discovery snapshot change.

## September 27 blog updates — published and verified

The complete site-only blog update is live: 36 posts, relevant dark WebP covers,
Owen Far bylines, title-first tag chips, conditional revision footers, and the
Gemini CLI/Muse Code guides. Source `4d69b33` passed CI `36286263184` and
preparation `36286283910` (zero audit findings, 17 native and 26 browser checks).
Deployment `36286453437` published the exact reviewed archive. All 281 live
files match, with only Cloudflare HTML transformations normalized; live phone
and desktop article review and real branded 404 pass. Private infrastructure
retains the deployment receipt and previous archive for rollback. Search Console
indexing remains an existing separate follow-up. No app/Worker/agent release.
The older unpublished entries below are historical checkpoints.

# Public Site Status

## September 27 Gemini CLI and Muse Code posts — validated locally

Added two human-tone workflow guides with distinct task management, time
tracking and invoicing titles, practical prompts, verified client configuration
references and dark Agent Access covers. The user confirmed Muse Code. The
articles describe the standard paired stdio bridge, permissions, approvals,
hosted-model data sharing and Free/Pro boundaries. No native client integration
test or dedicated plugin release is claimed. The site now has 36 posts and
53 pages. Docker audit, 17 native tests and all 25 applicable browser checks
pass; phone/desktop article captures were reviewed. Source is uncommitted and
unpublished; see `tasktime-site/STATUS.md` for evidence. No core/agent change.

## September 27 related dark blog covers — validated locally

All 34 articles have relevant covers from 20 synthetic-workspace captures,
resized to 1200×600 WebP. Blog covers use only `coverImage` with descriptive
alt text and render the same dark image in both site themes. Active timer
captures show eight seconds. Original article bodies, URLs and dates remain
unchanged. The full Docker site gate passes: zero audit findings, 17 native
tests, 51 pages and 25 browser checks (optional diagnostics disabled). Cover
gallery/archive review is complete. Source remains uncommitted and unpublished;
see `tasktime-site/STATUS.md`. No core app or agent release is required.

## September 27 revision dates — validated locally

Blog cards and article bylines show publication dates only. A recorded revision
date appears after the article body as "Last updated on"; posts without one
omit the note. Search metadata and original dates are preserved. The Docker
site gate passes: zero audit findings, 17 native tests, 51 pages and 25 browser
checks (optional diagnostics disabled). The mobile article capture was reviewed.
Source remains uncommitted and unpublished; evidence is in `tasktime-site/STATUS.md`.

## September 27 blog tag chips — validated locally

Titles and descriptions now precede a shared category/tag chip row on blog
cards and articles. The original bordered chip treatment is restored, with
author/date bylines below. The Docker site gate passes: zero audit findings,
17 native tests, 51 pages and 25 browser checks (optional diagnostics disabled).
Phone/desktop captures in both themes were reviewed. Source remains uncommitted
and unpublished; evidence is in `tasktime-site/STATUS.md`.

## September 26 blog heroes and author bylines — validated locally

The independent site adds main heroes, archive previews, Owen Far's local
portrait/name and semantic publication/revision dates to all 34 articles.
Article bodies, URLs and original dates are preserved. Author/image metadata,
responsive light/dark delivery and authoring guidance are updated. Docker
validation verifies 17 native tests, 51 built pages, all 25 applicable Chromium
checks and zero audit findings. The all-page metadata check now parses served
HTML instead of repeatedly navigating; its renewed publication suite passes.
The optional diagnostics check is skipped with its token disabled after
automatic approval review rejected the fixture run over possible external
transmission. See `tasktime-site/STATUS.md` for the serial-run evidence and
visual review. Source is uncommitted and unpublished, with no core app or agent
artifact change.

## September 25 production publication — DebugBundle v3 and site analytics

Independent site source `649a9ac5d541a9c1767b7a9d4eb004a150ae3e76`
passed CI `36158850548` and production preparation `36159183927`. The
prepared archive SHA-256 was
`ecfe5d0d522917fbc00888012918431fe8ea05208b2759a7ed5d8ec86409963f`;
Pages deployment `36167418680` succeeded with billing mode `off`. The live
privacy page contains the analytics disclosure and direct DebugBundle link;
the served diagnostics JavaScript matched the prepared archive byte for byte.
The hosted site check passed HTTP 200 after deployment, and the site had no
active DebugBundle incident. Email/Slack alert rules remain enabled; no
synthetic outage or delivery test was performed. Live traction measurements
need actual visits after publication and may undercount browser blockers.

## September 25 DebugBundle traction candidate — local, unreleased

The independent site pins browser SDK 3.0.0 and adds privacy-strict aggregate
site analytics with three named intent funnels. Its dedicated hosted project has
matching saved funnels and a passing homepage availability check. The optional
Cloudflare beacon failure is now a narrowly demoted capture rule; the previous
site incident was resolved. No live usage data has arrived, because the new
site artifact has not been published. The full site Docker gate passes (12
native tests, 51 pages, 21 Chromium checks and zero audit findings). See the
independent `tasktime-site/STATUS.md` for detail. Legal/privacy review and
separate site publication remain pending.

September 25 follow-up: the site check now has enabled owner-email and alerts
Slack routes for both a new availability incident and a later regression. The
three-failure/two-recovery check thresholds remain. The site gives named intent
events up to 250 ms to flush before ordinary same-tab app navigation, with
native modified/download/new-tab behavior preserved. The updated Docker site
gate passes 15 native tests, 51 pages and 21 Chromium checks; notification
delivery has not been simulated. The owner approved the privacy wording and
DebugBundle link and requested publication. The final gate was refreshed after
the link change with zero audit findings and the same passing test counts.
Read-only production D1 usage queries on September 25 provide an app baseline:
7 days had 3 active devices, approximately 2 people and 13 sessions; 30 days
had 8 devices, approximately 6 people and 120 sessions. These count days with
at least two meaningful actions, can undercount blocked telemetry, and do not
measure public-site acquisition or the new funnels.

## September 15 diagnostics, VAT copy and social metadata — uncommitted

The independent site now includes optional DebugBundle `1.7.1` capture using its
own `tasktime-site` service/project, with no app hydration/storage or analytics.
Public pricing states that VAT is included where applicable. The generic social
image uses the owner's 1200×630 JPEG and large-image cards; repeated article
icon overrides were removed so they inherit the common default. The supplied
artwork is unchanged. All 50 public metadata pages use its URL and JPEG type;
blog defaults resolve in the layout to avoid retaining stale cached images.
The owner requested no commits. The refreshed site gate passes with 10 native and
16 Chromium tests, zero audit findings and 51 built pages. A final clean core
contract review/pin and separate owner approval remain publication gates.


## Current focus

- [x] Complete the local homepage capture/layout audit (2026-09-14). The supplied
  light/dark Dashboard, Planner and mobile images are integrated in the separate
  site repository. Invoice captures were refreshed from this fictional fixture
  through an isolated UI import so they show Drafts and Continue Draft instead
  of the old draft/payment actions. Both themes, desktop hero containment and
  narrow mobile layouts pass the site gate. The site's own `STATUS.md` records
  capture dimensions, final validation and the reviewed clean core-contract pin.
  This user-authorized local checkpoint prepares Phase 4; publication and live
  content/policy review remain separate. Earlier capture-pending notes below
  describe the original fixture handoff.

- [x] Prepare the fictional Paperplane Studio screenshot import (2026-09-12,
  local/uncommitted) in `test-data/screenshots/`, with dated tasks, coordinated
  client/project/category colors, planner items, expenses, time history and
  invoice previews. A disposable Chromium UI import/export preserves all 133
  entity IDs; Dashboard, Planner, Expenses and the paid invoice preview were
  checked without changing existing browser/provider data. The capture guide
  records the date anchor and replacement-import behavior. Owner captures and
  homepage asset replacement remain open; no app runtime or site assets changed.
  Follow-up (2026-09-13): corrected the fixture's saved auto-sync mode from
  backup to recommended sync, keeping auto-sync disabled. The old fixture
  overrode the app's already-correct sync default and caused the backup warning
  on first enable. Both provider regressions reproduced that warning before
  correction; all 61 sync-settings/preferences/fixture/foreground tests and
  lint pass. Intentionally saved backup preferences retain their confirmation;
  already-imported browser/cloud data was not rewritten.

- [x] Retain site source privately under `tasktimepro/tasktime-site` through the
  user-approved transfer (2026-09-11); existing history, branches and PRs are
  preserved and local `origin` is updated. Core remains public and independent.
  Site `STATUS.md` records verification; Phase 4 retains protection/CI access,
  clean provenance, main promotion and deployment approval.
- [x] Reconcile historical Free/Pro, reports, hosted-email and legal/pricing
  claims locally (2026-09-11, uncommitted). Free-first copy preserves invoices,
  PDFs/manual delivery and workspace ownership; optional Pro and Stripe billing
  are disclosed without inventing live quotas or legal policy. Root Privacy
  and README agree with site; article URLs and the old email section anchor
  remain stable. The independent site gate passes: zero audit findings,
  7 native tests, 52 HTML pages and 6 Chromium tests. Core security remediation
  also passes; remaining program work is UI plus Phase 4 review/promotion and
  commercial/legal/operational approval. Details: `tasktime-site/STATUS.md` and
  `docs/subscription-claim-inventory.md`.
- [x] Complete the local final migration sweep (2026-09-11, uncommitted): static
  404, all-page metadata/assets/sitemap checks, app-only PWA ownership and install
  guidance, preserved canonicals and matching square-image cards. Site gate:
  zero audit findings, 4 native tests, 52 HTML pages, 6 Chromium checks. Detailed
  evidence and unresolved content/SEO/publication gates live in the site's
  `STATUS.md`. The follow-up above resolves the core security and historical
  copy blockers; real screenshots/UI and Phase 4 approvals remain open.
- [x] Include the optional site's own Compose service in the core `tasktime`
  local group on port 3102 beside app 3101 (2026-09-11, uncommitted). Builds and
  releases remain independent. Site `STATUS.md` and core `app-status.md` record
  isolated generated-state validation and the data-preserving group restart.
- [x] Remediate the extracted site's inherited Astro advisories locally
  (2026-09-11, uncommitted): Astro 7.3.2, zero known audit findings, independent
  release gate and 51-page upgrade parity verified. No core dependency/runtime
  changes. `tasktime-site/STATUS.md` owns detailed evidence; Phase 4 still requires
  a fresh candidate audit, remote monitoring/CI activation and content approvals.
- [x] Extract the site into the independent ignored `tasktime-site/` repository
  (2026-09-11, uncommitted). The active site work register is now that checkout's
  `STATUS.md`; core retains this coordination pointer and historical evidence.
  Ownership and snapshot compatibility are defined in
  `contracts/site-distribution.md`. Core/site gates pass independently; initial
  source retention is complete. Main promotion, security/content approval and
  live launch remain in Program Phase 4. Entries below predate extraction;
  their references to shared icons and core-owned `blog/` describe that history.

## Historical local checkpoints before repository extraction

- [x] Standardize homepage, pricing, shared site-description, and onboarding
  backup copy on the full TaskTime Pro product name. App-opening homepage/pricing
  CTAs read “Open TaskTime Pro”; pricing keeps Free and Pro as plan labels and
  distinguishes “the Pro plan” from the product name. Update the existing CTA
  assertion. Production build and generated-copy checks pass; browser review
  remains with the user.
- [x] Replace handwritten homepage UI icons with shared Lucide exports rendered
  through `ProductIcon.astro`: hero chips, repeated shield, screenshot placeholders,
  checklist checks, link arrows, and header theme controls. Local-first and app
  onboarding share `ShieldCheckIcon`; offline uses the app's `WifiOffIcon`.
  Brand artwork is unchanged. Build, lint, and typecheck pass. Generated HTML
  contains 25 decorative Lucide icons with standard strokes, matching hero/card
  shields, and no external scripts or hydrated islands. Browser review remains
  with the user; no browser tests were run for this refinement.
- [x] Replace the ownership section's flat grey fill with soft neutral corner
  gradients and a defined border, using existing semantic tokens. Keep the neutral
  cards and theme-aware text. The production build passes; browser review is
  left to the user as requested.
- [x] Refine homepage capability and ownership cards with the app's exact Lucide
  icon exports and the shared Local-first shield for “Start in your browser”,
  with consistent icon tiles, padding, and type sizes. Replace the
  aggregate-metrics card with “Take your work with you” export/restore copy;
  privacy policy and telemetry behavior are unchanged. Projects uses the shared
  closed-folder icon across app and site. Icons render as decorative static SVG
  without adding a browser React runtime. Ownership cards use readable rows at
  tablet widths, with three columns on desktop and stacked cards on mobile.
  Red/green card-icon accessibility checks pass with all four PWA tests, the
  50-page production build, lint, typecheck, and 63 focused app component tests.
  Browser review covered dark desktop cards, light mobile cards, the revised
  tablet rows, and the app's Projects navigation/empty-state icons. Built homepage
  HTML contains no external scripts or hydrated React islands. These changes
  are included in the local Phase 3 checkpoint with the dashboard and project
  icons; no publication or deployment is included. Final checkpoint validation
  is recorded in `app-status.md`.
- [x] Prepare the approval-gated Phase 4 hosting transition: keep the existing
  root Pages project on combined `dist` while one permanent `dist-app` project
  is canaried, then deploy `dist-site` to the existing root only after both users
  and active devices are verified. The private execution template also requires
  legacy root service-worker retirement, exact rollback artifacts, one
  deployment authority per project, and final no-orphan resource inventory. No
  live Pages, DNS, OAuth, Worker, or user action occurred.
- [x] Refine the static root homepage around “Run your freelance business. From task to invoice.” while preserving its centered hero, single primary app action, trust chips, and responsive screenshot placeholders. Move “You’re solo. Your workload isn’t.” directly after the product visual and promote optional personal-AI help after billing, with unbilled-time and invoice-draft examples linked to the existing AI invoicing guide. Shorten capability copy and explain optional own-provider sync alongside privacy. Copy advertises current assistant access, not future delegation/review states or on-device AI processing. Final product captures remain pending.
- [x] Validate the positioning update locally: red regressions reproduced the old headline/section order; `make test-e2e-pwa-smoke` rebuilt the 50-page site and passed all four tests, including 320px overflow, 1440px hero composition, keyboard navigation to the guide, offline app boot, and public-route separation. `make lint`, `make typecheck`, and `git diff --check` pass. Browser visual review covered desktop, tablet, and narrow mobile. Included in the local Phase 3 checkpoint; publication remains pending.
- [x] Prepare an unpublished `/pricing/` review candidate with exactly Free and Pro, the approved `EUR 39/year` founding and `EUR 59/year` standard offers, an accessible comparison, local-first/downgrade reassurance, FAQ copy, public navigation, sitemap output, and static-route/PWA protection. Publication remains launch-gated.
- [ ] Continue investigating blog indexing visibility.
- [ ] Keep SEO terminology useful without weakening product clarity or accuracy.
- [x] Add staggered, search-intent-focused posts for AI-agent task/time management, invoicing, expense management, and open-source task/time/invoice workflows.
- [ ] Deploy the release-gated OpenClaw native-plugin install, migration, lifecycle, and troubleshooting documentation only with the coordinated v1 publication approval.
- [x] Align homepage, README, `llms.txt`, agent docs, skill positioning, and public privacy content around explicit free, open-source, no-account, offline-capable, browser-local core use, aggregate metrics, and direct browser-to-Google Drive sync.
- [x] Reconcile OpenClaw, quickstart, debugging, security, Claude, generated skill, and release-runbook guidance with Gateway-owned bridge lifecycle, refresh/reopen continuity, secret-free discovery, and explicit legacy migration/rollback behavior; integrated app/blog and PWA gates pass.

## Production baseline

- [x] Astro blog and legal pages
- [x] Agent quickstart, security, tooling, OpenClaw, Claude, and debugging documentation
- [x] RSS, sitemap, `llms.txt`, tool JSON, skill output, and discovery manifests
- [x] Integrated app/blog production build and local preview paths

Public-site changes must preserve the Vite route denylist and service-worker navigation behavior.
