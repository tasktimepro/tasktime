# Sync, Backup, And Import

## Behavior

- IndexedDB persists every managed Yjs document locally.
- Cloud sync exchanges deltas/manifests directly with the selected Google Drive or Dropbox provider using a short-lived memory-only access token. It uses metadata checks, throttling, and cross-tab locking.
- After an ambiguous Google Drive create response, recovery reads the same pre-generated file ID and verifies its ID, name, MIME type, application-data `spaces` membership, and that it is not marked trashed. It then reads the stored content and requires an exact byte match with the attempted upload before accepting it. The recovery abort deadline stays active through metadata and content response-body reads; a timeout preserves the allocated ID for later retry. The `parents` field contains folder IDs, not the application-data space name. A matching accepted upload is reused without another create; conflicting metadata or content remains an error, preserving pending local work.
- Manual, backup, and sync modes follow the trigger matrix in `AGENTS.md`.
- In automatic modes, rich project-note edits wait for a 1.5-second quiet period and then use the ordinary mode-specific sync pipeline. Manual mode keeps notes local until an explicit sync.
- Sync mode checks the manifest every five minutes while the app is visible; hidden tabs do not run periodic provider checks. Focus and online cooldowns remain separate.
- Automatic uploads that encounter an active sync or occupied cross-tab lock retry only while genuine local work remains pending, using bounded backoff after the lock can be released.
- A retained Google session waits for an explicit direct-transport status policy before cloud connection. Missing or unsupported policy never selects the retired Worker file proxy.
- Both Google Drive and Dropbox keep their sessions and local workspace through temporary status/initial-connection failures. Status and token requests have a ten-second deadline including body reads. Shared recovery makes at most three visible, online retries at 1.5, 5 and 15 seconds, honors Retry-After (capped at one hour), and can resume after a later online/visible signal. Healthy wakes add no Worker requests. Retries use existing manual/backup/sync semantics; disconnect or provider/session changes invalidate stale responses. Auth, permission, policy, invalid-response and data-conflict connection errors require their existing explicit recovery paths.
- An interrupted Google session read retries once on a fresh IndexedDB connection. If storage remains unreadable, keep any known identity, pause new connections and transfers, and recheck storage on the bounded recovery schedule. A successfully read empty record still confirms sign-out.
- An ordinary Google token request may retry one dropped fetch before any HTTP response, within its original ten-second deadline and current session. HTTP refusals, rate limits and explicit refreshes follow their existing handling.
- Failed document writes retain their pending changes and report the file or manifest stage once. A later successful commit for that document can supply DebugBundle recovery evidence. A successful session read can confirm storage recovery. These observations contain opaque, tab-scoped references and identify only the operation that recovered.
- Initial connection captures local edits before provider I/O and defers automatic
  uploads until setup finishes. Documents opened during setup join the pass;
  Manual bootstrap remains pull-only even with concurrent edits.
- Remote integrity diagnostics run after complete successful passes and defer
  task/invoice references until their remote archives are available. Corrupt
  binaries still fail immediately; unresolved references retain their records.
- Concurrent Dashboard/history loads serialize provider writes with each other and with connection/full-sync passes for both Google Drive and Dropbox. Duplicate archive requests do not race manifest revisions. Local edits remain tracked while queued or after failed cloud reads; callback-owned loads complete under the existing sync lock before success is reported.
- Dirty documents changed while disconnected are recorded for full-state upload on reconnect.
- Export produces a portable data backup; import validates and previews before restore. A completed restore closes the import dialog and confirms success with a toast.

## Edge cases

- Pristine-device bootstrap, stale remote manifests, missing remote files, partial uploads/downloads, reconnect, concurrent tabs, historical document names/shapes, and destructive reset propagation.
- Credentials and Worker session data are not part of backups.

## Evidence

Provider/manifest/store validation tests, import/export integration tests, backup fixtures, offline/sync Playwright tests, and account agent backup commands.
