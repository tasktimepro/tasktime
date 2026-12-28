## December 25 Deep Core Audit Agent Hardening — locally validated, uncommitted

Hardened the local agent bridge and browser/agent command parity as part of the
deep core audit remediation (`HIGH-20`, `HIGH-21`, `CRIT-11`, `CRIT-13`,
`HIGH-19`, `MED-10`, `MED-16`, `MED-20`, `LOW-06`, `LOW-17`):
- Replaced the stateless WebSocket text frame decoder in
  `src/agent/bridge/server.ts` with a stateful RFC 6455 `WebSocketFrameParser`
  handling TCP chunk reassembly, continuation frames, mandatory client masking,
  Ping/Pong/Close control frames, and a 16 MiB payload cap (`1009`), plus
  SHA-256 `timingSafeEqual` token checks and optional `Authorization: Bearer`
  handshake support.
- Added 5-attempt pairing lockout, constant-time pairing code comparison, and
  expired-challenge pruning in `src/agent/bridge/pairing.ts`; defaulted CLI
  origins to `PRODUCTION_ALLOWED_TASKTIME_ORIGINS`; permanently blocked
  wipe/restore/cascade-delete commands from trusted auto-approval grants; and
  required an explicit `session.agentId` before delivering stored grants in
  `AgentBridgeContext.jsx`.
- Aligned agent command parity with UI for archive-aware settings/tax/invoice
  mutations, recurrence FK cleanup, task archive/completion timer guards,
  `pause_timer` future-timestamp validation, `resume_timer` idempotency,
  rejected-Promise eviction in `withIdempotency`, and IndexedDB handle cleanup.

Rebuilt `agent-bridge/dist/tasktime-agent-bridge.mjs`, synced both vendored
copies (`integrations/openclaw/tasktime/vendor/tasktime-agent-bridge.mjs` and
`integrations/claude/tasktime/vendor/tasktime-agent-bridge.mjs`), and verified
`npm run release:agent` in Docker: `build:agent-bridge`, `build:openclaw-plugin`,
`smoke:agent-bridge`, `smoke:agent-bundles` (exact byte parity + native OpenClaw
+ managed OpenClaw/Claude launchers), and `smoke:agent-live` (live Chromium
pairing, timer, invoice draft/finalize/cancel lifecycle) all passed. All edits
remain uncommitted and unpublished; when authorized, publish bridge/MCP
(`1.2.2` candidate), OpenClaw (`1.2.2` candidate), and Claude plugin (`1.2.2` /
marketplace `1.4.2` candidate) alongside core `v1.6.10`. Standalone ClawHub
skill (`1.3.0`) did not change.

## November 2 agent v1.2.1 — published and independently verified

Bridge/MCP v1.2.1 and OpenClaw npm/ClawHub v1.2.1 are published from clean
core source `5782df7f54f6cfb610521eb94067f8981eed0d9e`. Claude ships plugin
v1.2.1 / marketplace v1.4.1 from that source and the `agents-v1.2.1` GitHub
release. The patched bundled validator and canonical app URL are included;
public command schemas, pairing, approvals and persisted work remain compatible.
Both npm tarballs match every reviewed source file (four bridge, eleven
OpenClaw). All eleven ClawHub files also match, with official publisher,
source-linked commit/path and clean package scan state. This is artifact/source
metadata verification, not a claim of independent registry source attestation.

Exact-source CI `41533114460`, the full local bridge/managed/live-MCP gate and
read-only publication verifier `41538270537` pass. Initial OpenClaw/ClawHub
visibility checks timed out after accepted uploads; the later independent
verification supersedes them without republishing immutable versions. The
standalone skill is unchanged at v1.3.0; its existing optional `card.missing`
warning remains, with matching artifact, publisher and passing security result.

## September 16 approved agent publications

Bridge/MCP 1.2.0 and OpenClaw npm/native-plugin 1.2.0 are published. Public registry
readbacks confirm versions; the bridge's published executable matches local bytes,
and all 11 ClawHub plugin files match the reviewed package. npm and ClawHub expose
the same OpenClaw artifact integrity. ClawHub scans are clean and downloads are
not blocked. The skill is published as 1.3.0 under tasktimepro with matching source
bytes and a clean scan; its optional generated card/import provenance remains
unavailable, so it is not claimed as independently registry-attested. Claude is
available from core main as plugin 1.2.0 / marketplace 1.4.0.

Immediate registry readback failed during npm/ClawHub processing; later public
verification supersedes those failures without republishing immutable versions.
The native plugin first rejected a SHA used as its OIDC ref; a red/green shell
argument regression now preserves GITHUB_REF separately from GITHUB_SHA. The
corrected publication was accepted from 3616ccc. Core v1.6.0 is tagged/released at
`cbe52a0` after the final app rollout and live checks. The publication verifier now accepts only a clean, hash-matched skill with the
specific optional `card.missing` result; other failures remain blocking. A
read-only verification workflow checks already published artifacts without
republishing. Four shell regressions pass, including red/green coverage of
the missing-card failure. No published artifact contents changed.

# Agent Integration Status

## Current focus

- Final audit and authorized local checkpoint (2026-09-14): invoice preparation,
  editing, client-only expense refresh, deletion and finalization share the UI's
  guarded operations. Public refresh metadata now names both project/client
  scope and the saved billing period. Canonical, OpenClaw and Claude bridge bytes
  match; `smoke:agent-bundles` now rejects stale vendors before launcher checks.
  Full local agent and app gates pass; evidence and release scope are in
  `app-status.md`. Historical notes below about an older Claude vendor or an
  uncommitted implementation are superseded by this checkpoint. The site snapshot
  is promoted separately from the clean committed core revision and checked for
  exact public-payload parity. Installed agents and published packages remain
  unchanged; Phase 4 owns versions, MCP metadata and artifact publication.

- Saved invoice drafts (2026-09-15, local/uncommitted): UI and agent commands now
  share guarded save/refresh/delete/finalize operations, fixed source selections,
  composer/canonical line adapters, and automatic/manual number handling.
  Added read/write, approval-required `refresh_invoice_draft` and
  `delete_invoice_draft`; existing update/finalize commands support both draft
  representations. Canonical bridge, native OpenClaw registrations and both
  vendored bridges are rebuilt locally. The live MCP smoke now exercises draft
  edit, explicit refresh and confirmed deletion before finalization/cancellation.
  Final local gate evidence is recorded in `app-status.md`. A future approved
  release needs core feature versioning, bridge/MCP metadata, changed OpenClaw
  and Claude bundles, and the reviewed public-site contract snapshot. The
  separately owned site's snapshot promotion is recorded in its `STATUS.md`
  against an approved committed core source. No installed agent,
  published package or production service was changed.

- Core dependency remediation (2026-09-11, local/uncommitted) passes canonical
  bridge/native OpenClaw builds, bridge and managed-bundle smokes, and the
  isolated live browser/MCP timer/invoice/cancellation journey. Public tool,
  discovery and version contracts are unchanged, and site snapshot parity
  passes. The generated bridge still matches the existing OpenClaw vendor;
  this dependency-only slice adds no agent publication beyond the broader
  checkpoint train below. Its pre-existing Claude vendor refresh remains a
  Phase 4 release-preparation step. No installed agent or published package was
  changed. Core evidence is in `app-status.md`.

- Public documentation distribution moved to independent `tasktime-site/`
  (2026-09-11, uncommitted). Core retains all runtime/package sources and the
  discovery manifest at `agent-bridge/discovery/tasktime-agent.json`; site pins
  the generated public contract and owns domain-proof hosting. Tool catalog,
  skill output, discovery and registry proof match the pre-extraction bytes.
  This move alone requires no agent republish; the broader checkpoint release
  assessment below still applies. See `contracts/site-distribution.md` and the
  updated public-docs/key-rotation sections of `docs/agent-release-runbook.md`.

- Local checkpoint release assessment (2026-09-11): the pending recurrence and
  expense-category work changes bridge tool schemas/descriptions and generated
  OpenClaw artifacts, so the broader checkpoint is not core-only. A future
  approved release must include bridge/MCP Registry and OpenClaw updates, refresh
  the Claude vendored bridge from the same canonical build, and include that
  changed Claude bundle. The current OpenClaw vendor matches the local bridge
  build; the Claude vendor is still the preceding version. The unchanged ClawHub
  skill needs no additional publication solely for this checkpoint. Keep the
  existing unpublished candidate versions until release preparation; no artifact
  is published here. Dated `uncommitted` entries below describe their earlier
  validation state and are included in this local checkpoint.

- [x] Harden queued active-client entitlement checks (2026-09-10, uncommitted).
  Browser-owned command contexts retain live plan reads through app-session
  scope adaptation, and the client application lock rechecks plan as well as
  count before commit. Regressions cover a pending Pro command becoming
  unresolved before lock acquisition and the universally Free first-client
  slot. Public command/wire schemas and published agent artifacts are unchanged;
  this is browser/core-app implementation only. See `app-status.md` for audit gates.
- [x] Add the local subscription policy surface to the command registry:
  argument-aware Free `get_report_summary`, Pro report exports, hosted Send,
  read-only email-attempt status, active-client transitions, stable entitlement
  errors, and generated bridge schemas. Artifact publication/versioning remains
  a separate approval-gated release train.
- [x] Pass the subscription-aware agent release gate and align unpublished local
  candidates at bridge/MCP `1.2.0`, OpenClaw `1.2.0`, Claude `1.2.0`, and
  ClawHub skill `1.3.0`. No package, registry, marketplace, plugin, or skill was
  published by Program Phase 1.
- [ ] Complete the remaining installed native-plugin write/timer journey: inspect/create task, start timer, later stop the same timer, and verify one time entry. Migration, pairing/read, refresh/reopen, and restart recovery are complete.
- [x] Configure and verify the `CLAWHUB_TOKEN` GitHub Actions secret without exposing its value; dry runs require no secret.
- [x] Publish native OpenClaw `1.1.0` to ClawHub through its GitHub Actions trusted publisher and independently verify owner `tasktimepro`, clean scan state, repository/path, and immutable source SHA `f952ee0`. The unchanged skill required no republication.
- [x] Publish and verify agent bridge `1.1.0` on npm and MCP Registry, and publish OpenClaw `1.1.0` publicly on npm with exact source commit `5d4d02c`. The OpenClaw workflow's former access-mutation post-step failed after the package was already public; the local release fix replaces it with a read-only version check.
- [x] Keep bridge package, vendored bundles, generated tool catalogs, public docs, and MCP Registry metadata synchronized for the provider-neutral release.
- [x] Add canonical provider-neutral cloud sync/backup commands for the Dropbox implementation, retain already-shipped Drive-named commands only as deprecated Google-only compatibility aliases, route hosted email through the active Google Drive or Dropbox session, and prepare the additive bridge `1.1.0`, OpenClaw `1.1.0`, Claude `1.1.0`, and Claude marketplace `1.3.0` artifacts. The npm bridge/OpenClaw and MCP Registry records are published; the repository-backed Claude artifacts ship through `main`; the unchanged ClawHub skill remains `1.2.1`.
- [x] Add approval-required, billing-scoped `cancel_invoice` with shared replay-safe behavior, canceled list/report schemas, sanitized failures, and live UI/agent parity coverage.
- [x] Enforce current paid-only eligibility for `mark_invoice_unpaid` and current cancellation eligibility at first commit, returning sanitized conflicts without partial mutation.
- [x] Add explicit free/no-account/offline/open-source/browser-storage/aggregate-metrics facts and canonical first-party ClawHub source metadata to discovery surfaces without hard-coding the tool count in promotional copy.
- [x] Include the cancellation agent surfaces in the locally tagged `v1.2.0` train: agent bridge/MCP Registry `0.3.0`, ClawHub skill `1.1.0`, OpenClaw/Claude bundles `0.3.0`, and Claude marketplace `1.1.0`; leave remote package, registry, marketplace, and directory publication pending separate approval.
- [x] Record the prior ClawHub provenance gap and require repository/commit/path plus post-publish provenance verification for any authorized future release.
- [x] Add a dry-run-first ClawHub release workflow that publishes the explicit `SKILL.md` version from the canonical GitHub commit and verifies server-resolved source provenance; keep real publication approval-gated.
- [x] Migrate the live aligned OpenClaw profile from the legacy MCP owner and shadowing standalone skill to the locally packed native `@tasktimepro/openclaw@1.0.0` candidate with a private recoverable backup, one Gateway-owned bridge, production pairing/read verification, and no plugin diagnostics.
- [x] Validate installed-plugin browser continuity against the current local app: refresh and same-profile close/reopen preserved bridge PID/instance and passed read-only tool calls; verify truthful stale-proof rejection and fresh re-pair after Gateway restart.
- [x] Route timer/time-entry/task/project/client command behavior through the same domain operations used by the browser UI without removing or renaming commands; add only the optional `stop_timer.idempotencyKey` retry field.
- [x] Align duplicate-create conflicts, expense deletion guards, FX snapshot ordering, and complete-history canonical unbilled queries with browser behavior.
- [x] Clear agent bridge/command TypeScript diagnostics and pass the packaged bridge, bundle, and live MCP release flow.
- [x] Refresh the OpenClaw and Claude vendored bridges from the verified `0.3.0` build and align affected bundle versions at `0.3.0`.
- [x] Implement the durability v1 candidate: secret-free lifecycle-managed discovery, same-tab and same-profile browser continuity, Gateway-owned native OpenClaw service, duplicate-owner blocking, explicit validated migration guidance, shutdown cleanup, and synchronized public/source-of-truth docs.
- [x] Pass `make release-gate`, `release:agent`, focused lifecycle/plugin tests, isolated and live OpenClaw install/inspect/doctor, package dry-runs, and aligned `2026.7.1-2` native Gateway migration/rollback checks; keep only the installed native write/timer leg pending.
- [x] Align the shell CLI and Gateway at OpenClaw `2026.7.1-2`, update the drifted official Codex plugin, and verify healthy loopback Gateway connectivity with no plugin diagnostics.
- [x] Prepare the earlier durability-only candidate as core app `1.4.0`, agent bridge/MCP Registry `1.0.0`, OpenClaw and Claude bundles `1.0.0`, and ClawHub skill/Claude marketplace `1.2.0`; the current provider-neutral release train above supersedes that unpublished candidate.

## Production baseline

- [x] Browser-owned command context and scoped command registry
- [x] Loopback-only MCP bridge with pairing, sessions, approvals, revocation, and rate limiting
- [x] npm bridge package plus OpenClaw and Claude Code bundles
- [x] Public agent docs, discovery manifests, and generated tool catalog
- [x] Unit, protocol, bundle, smoke, and live-validation paths

Publishing details remain governed by `docs/agent-release-runbook.md`.

The provider-neutral bridge `1.1.0`, OpenClaw npm bundle `1.1.0`, MCP Registry
record, repository-backed Claude artifacts, and native OpenClaw ClawHub `1.1.0`
record are published. npm artifacts resolve to app release commit `5d4d02c`;
ClawHub resolves to the later workflow-only source commit `f952ee0` and retains
the verified `tasktimepro/tasktime` package path and trusted-publisher binding.
