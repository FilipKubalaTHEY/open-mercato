# CLM 2: Lifecycle and Signature

> **Status:** Draft. Phase 2 of [`2026-12-08-clm-0-contract-repository-roadmap.md`](2026-12-08-clm-0-contract-repository-roadmap.md) (spec 0), which owns the boundary, ports, ADRs and frozen identifiers. Documents and versions belong to phase 1.
> **Package:** `@open-mercato/clm` · module id `clm`
> **Depends on:** [`2026-12-08-clm-1-contract-repository.md`](2026-12-08-clm-1-contract-repository.md) (spec 1), including its "Contract for the phase 2 backfill".
> **Ports:** uses P1 (signed copies); delivers P3 (signature) with the built-in adapter `manual`.
> **Next:** phase 3, amendments and corrections (spec 0, Phasing).

## TLDR

**Key Points:**
- After phase 1 a team knows where a contract is, but not what state it is in or which file was signed. This spec proposes (future behavior) the **Contract State** of a record, the **Signature Package** (the documents signed together, in order), and **recording a signature**: the executed file becomes a signed-copy version with a frozen snapshot of both parties, every package document becomes `signed`, and the record moves on.
- Dates drive `awaiting_effective_date`, `active` and `expired` through a daily scheduler job and on every save; people drive everything else.
- Signed documents are immutable. Terms are frozen while out for signature; after signature they can be edited only by `clm.sign` holders, marked "Edited after signature" in History, until phase 3 brings amendments and Data Corrections as the only ways (C9).
- Records created in phase 1 are migrated by the rules spec 1 fixed. Archive (spec 1 A43) stays independent of the lifecycle: an archived record refuses every user action but delete and unarchive, while dates still move its state (C17).

**Scope:** Contract State and the transition table; Signature Package and its freeze; manual signature through P3; signed-copy snapshot; daily date job; close and cancel; the interim edit rules after signature (C9) and read-only rules for `closed` and `cancelled`; how lifecycle actions treat archived records (C17); the phase 1 backfill; the workspace, list and CRM tab gain state.

**Out of scope:** termination and `terminated`, amendments, extensions, Data Correction, document correction, Copy Record, edit locks on signed terms (phase 3); import and search on version text and counterparty names (phase 4); global contract search (post-MVP, spec 1 A42); e-signature providers (spec 0, Spec Breakdown 6).

## Resolved assumptions

Shared decisions are in spec 1 (A3 to A44) and spec 0 (ADR-1 to ADR-8, D1 to D5). C-numbers are this phase's own.

| # | Question | Answer | Rationale |
|---|----------|--------|-----------|
| C1 | States | `draft`, `in_review`, `in_signature`, `awaiting_effective_date`, `active`, `expired`, `closed`, `cancelled`. `closed` and `cancelled` are terminal; only the immediate undo of `cancel` leaves `cancelled`. Phase 3 adds `terminated` (and `applied` for amendments) by widening the check constraint. | Signing is one step in the middle of a contract's life, not its end (spec 0 ADR-3). |
| C2 | Where the rules live | `lib/process-flow.ts` exports the transition table, `deriveDateState(record, today)`, the completeness guard, `SIGNED_STATES` and `PROCESS_FLOW_VERSION`. Commands, routes, the job and `allowedActions` all call it. | A later per-type flow replaces the table behind the same functions. |
| C3 | Transition API | One route `POST /api/clm/records/:id/transition` with `{ action, … }`; signature has its own route `POST /api/clm/records/:id/sign`. The UI renders the `allowedActions` the server returns. | New actions need no new routes; signing is a multipart write with its own feature. |
| C4 | Paper signature | `record_signature` is allowed from `draft` and `in_review` too (`clm.sign`), with the same completeness guard; the uploaded signed copy satisfies the primary-document rule. | An NDA signed on the spot should not need two empty clicks; History shows the direct move. |
| C5 | Undo | Undoable while the record's `updated_at` equals the after-state: `start_review`, `return_to_draft`, `send_to_signature`, `return_to_review`, `cancel`, `confirm_reviewed`, and `record_signature` (only from the flash right after the action: soft-deletes the signed-copy version and a primary the sign created, restores package statuses, state and `legacy_unreviewed`; the stored bytes stay). Not undoable: `close`, date-driven moves. | Nothing legal has happened before signature. A signature recorded on the wrong record must be reversible at once, and the lock check makes it impossible once anything else touched the record. |
| C6 | Date-driven moves | A daily job per organization through the scheduler (`schedulerService.register`, cron `15 0 * * *`, UTC, queue `clm-state-sweep`), as `warranty_claims` registers its sweep; soft-optional through `hasRegistration('schedulerService')`. Metadata saves re-evaluate in the same transaction. List and detail expose `stateSyncPending` when the stored state lags the dates. | The scheduler is the platform's recurring-job module; the flag makes a missed run visible. |
| C7 | Signed copy | Always a new version row with `origin = 'signed_copy'`, `is_signed_copy = true` and `signature_snapshot`, whether the file is uploaded in the dialog or picked. A picked version's `store_key` and `store_ref` are reused and the picked row is not modified. The `versionId` may be any live version of a `contract`-kind document of the record; `clm.record.sign` makes that document primary and puts it in the package first, so phase 1 records with no primary can be signed from their existing file. Spec 0 P1 rule: when the version's store is not immutable, the core copies the bytes into the built-in store; in this phase only the immutable `attachments` store exists. | Versions stay insert-only; no bytes are duplicated in the common case. |
| C8 | Package during and after signature | While `in_signature` the package is frozen: no new package documents, versions, edits, removal or reorder of package documents; other documents stay editable; `return_to_review` unfreezes. After signature no document can join the package. Signing marks **every** package document `signed` with `signed_on`; only the primary document gets the executed file as its signed copy, and the signature dialog says so before confirming. | The package that went out must be the one that comes back signed; a paper signature usually comes back as one scan. |
| C9 | Editing terms (interim rule until phase 3) | **Confirmed.** Signed documents and their versions never change. The terms (value, dates, notice period, counterparty kind and link, legal entity, record type) are frozen while `in_signature` (`409 clm.errors.termsFrozen`), like the package. After signature they can be changed through `PUT` only by `clm.sign` holders (`403` otherwise); each such entry is marked "Edited after signature" in History with before and after values, and a date change re-evaluates the state in the same transaction. Title, description and `clm.manage` edits of other fields stay as in phase 1. `cancelled` is read-only (`409 clm.errors.recordReadOnly`), handover included; in `closed` only title and description change, and handover stays allowed. Archive and unarchive stay allowed in every state (C17). Phase 3 replaces this rule with final edit locks, amendments and Data Corrections (spec 0 ADR-5). | Locks without amendments or corrections would leave a typo unfixable for a whole phase; limiting the edit to those trusted to sign and marking it keeps the evidence intent of spec 0 ADR-5. |
| C10 | Completeness guard | For `send_to_signature` and `record_signature`: title, record type, owner; a `counterparty_kind` other than `none` (company, person or deal), whether or not a P2 adapter is registered (spec 0 P2); our legal entity set on the record, active and not deleted (spec 1 allows none, an inactive one or a soft-deleted one on a record, A31, A32; its `legal_name` and `address_country` are always set, spec 1 Data Models); a primary `contract` document with at least one version (for `record_signature` the uploaded signed copy counts); a version on every other package document. One 422 field error per unmet item. The counterparty is not required in `draft` or `in_review`; from `send_to_signature` on it stays required: a C9 edit after signature cannot set kind `none` (`422 counterpartyRequired`), and later phases ask for it on every step that needs the other party. Without a P2 adapter no new link can be set, so a record with kind `none` cannot be sent or signed; a stored link is kept and counts. | A record can start with almost nothing but cannot go out incomplete; a signed contract always has another party, and a signature names a party of ours that still exists in our settings. |
| C11 | Snapshot | When a version becomes the signed copy, `signature_snapshot` freezes our legal entity (legal name, form, registration number, tax id, address, contact email), the counterparty as `{ kind, id, name }` of the record's one kind (company name, person name or deal title from the record's counterparty row; C10 rules out `none`), and `signedOn`. The companies and people of a linked deal are not snapshotted: they are a live hint, never record data (spec 1 A16). The guard runs in the signing transaction, so the entity snapshotted is always active and live; deactivating or deleting it later leaves the snapshot unchanged while the record shows the live entity with its badge. The counterparty name in the snapshot follows the per-kind visibility rule of spec 1 A16 in responses. | What was signed is a fact about the signed copy, not about the record. |
| C12 | `signedOn` | Default today; not later than the UTC date plus one day (`422 clm.errors.signedOnInFuture`). | No organization timezone (spec 1 A20). |
| C13 | Phase 1 records | Per spec 1, "Contract for the phase 2 backfill": `state = 'draft'`, `legacy_unreviewed = true`, no primary document, no package, no signature. The workspace shows a banner "Created before contract states existed: confirm its state" with "Mark as reviewed" and "Record signature" (which can pick the existing file, C7). The flag clears on the first transition or signature, or through `confirm_reviewed`. A flagged record is `draft`, so the date job never touches it. | Real signed contracts uploaded in phase 1 cannot be told apart from drafts; only a person can. |
| C16 | Delete in later states | Spec 1 delete (`clm.delete`, soft delete, undoable) stays allowed in every state. Soft delete keeps every version row and its bytes; the resolver denies the files while the record is deleted; undo restores them unchanged, so the signed copy is never altered. Phase 3 refuses delete for records with applied amendments. | Removing a duplicate signed record must stay possible; soft delete changes no evidence. |
| C14 | Configuration stamp (A38) | The action-log context gains `processFlowVersion` from `PROCESS_FLOW_VERSION`, raised whenever the table or `deriveDateState` changes. | History can say which rules a move ran under. |
| C15 | P3 contract | `ClmSignatureProvider` in `lib/ports/`, `globalThis`-backed registry: `key`, `label`, `mode` (`manual` \| `envelope`). Every provider records a signature only through the core service `clmSignatureService.recordSignature(ctx, { recordId, signedCopy, signedOn, providerKey, note })`, which runs `clm.record.sign`. The built-in `manual` provider is the sign route with an upload or a picked version. Envelope providers (DocuSign, spec 0 Spec Breakdown 6) add their own send and status flow and call the same service. | The core owns the state; a provider only reports that signing happened. |
| C17 | Archived records | Archive and unarchive (spec 1 A43, `clm.manage`) are allowed in every state, `in_signature`, `closed` and `cancelled` included, and change neither state nor package. On an archived record every user write of this phase (transitions, `confirm_reviewed`, sign and its undo, `PUT`, handover, document, package and order writes) answers `409 clm.errors.recordArchived`; delete stays with `clm.delete` (C16). `recordArchived` is checked before every state rule, so a record both archived and `closed`, `cancelled` or `in_signature` answers `recordArchived`, never `recordReadOnly`, `termsFrozen`, `packageFrozen`, `documentSigned` or `invalidTransition`. `allowedActions` is empty while archived. The date job still applies `apply_dates` to archived records: read-only covers user writes, and a state derived from dates must stay true whether the record is archived or not; unarchiving needs no catch-up. | Archive adds no lifecycle logic: it neither pauses the dates nor opens a way around the state rules. |

## Problem Statement

1. Nobody sees whether a contract is being drafted, out for signature, waiting to start, running or expired.
2. The signed copy is the file most often lost, and nobody knows which version was signed.
3. A signed document gets overwritten in place.
4. Expiry is noticed late because no one tracks dates.

## Proposed Solution

```mermaid
stateDiagram-v2
  [*] --> draft: create (phase 1 records via backfill)
  draft --> in_review: start_review
  in_review --> draft: return_to_draft
  in_review --> in_signature: send_to_signature (guard)
  in_signature --> in_review: return_to_review
  draft --> signed_check: record_signature (paper)
  in_review --> signed_check: record_signature (paper)
  in_signature --> signed_check: record_signature
  state signed_check <<choice>>
  signed_check --> awaiting_effective_date: Effective Date in future
  signed_check --> active: otherwise
  signed_check --> expired: Expiration Date passed
  awaiting_effective_date --> active: date reached (system)
  awaiting_effective_date --> expired: both dates passed (system)
  active --> expired: Expiration Date passed (system)
  expired --> active: Expiration Date moved later (re-evaluation)
  active --> awaiting_effective_date: Effective Date moved later (re-evaluation)
  awaiting_effective_date --> closed: close
  active --> closed: close
  expired --> closed: close
  draft --> cancelled: cancel
  in_review --> cancelled: cancel
  in_signature --> cancelled: cancel
  closed --> [*]
  cancelled --> [*]
```

Takeaway: dates move a signed record between `awaiting_effective_date`, `active` and `expired`; people do everything else. Expiry never closes a record. Until phase 3 there is no termination; a contract called off or ended early, before or after its Effective Date, is recorded by `close` with a reason.

### Transition table (`lib/process-flow.ts`)

| Action | From | To | Feature | Guard | Undo | Actor |
|--------|------|----|---------|-------|------|-------|
| `start_review` | `draft` | `in_review` | `clm.manage` | none | yes | user |
| `return_to_draft` | `in_review` | `draft` | `clm.manage` | none | yes | user |
| `send_to_signature` | `in_review` | `in_signature` | `clm.manage` | C10 | yes | user |
| `return_to_review` | `in_signature` | `in_review` | `clm.manage` | none | yes | user |
| `record_signature` | `draft`, `in_review`, `in_signature` | `deriveDateState` | `clm.sign` | C10, C12, signed copy | immediate only (C5) | user |
| `close` | `awaiting_effective_date`, `active`, `expired` | `closed` | `clm.manage` | optional `closureReason` (≤ 2,000) | no | user |
| `cancel` | `draft`, `in_review`, `in_signature` | `cancelled` | `clm.manage` | none | yes | user |
| `confirm_reviewed` | `draft` with `legacy_unreviewed` | `draft` (flag cleared) | `clm.manage` | none | yes | user |
| `apply_dates` | `awaiting_effective_date`, `active`, `expired` | `deriveDateState` | none | due by date | no | system |

`deriveDateState(record, today)`, `today` the UTC date: `effective_date` after today → `awaiting_effective_date`; else `expiration_date` before today → `expired`; else `active`. The last day is still `active`. Phase 3 adds the termination branch first.

### Alternatives considered

| Alternative | Why rejected |
|-------------|--------------|
| Signature status as the record status (`finalized`, `signed`) | The lifecycle continues after signature (C1). |
| One route per transition | Every per-type action would need a route and a client change (C3). |
| Flag the picked version as the signed copy | Breaks version immutability (C7). |
| Lock signed terms already in this phase | No amendment or correction exists yet to fix or change them (C9). |
| Automatic closure on expiry | Expiry is not settlement; closing is deliberate. |
| Mark phase 1 records as signed from their dates | Dates say nothing about signature; a guess would be migrated as evidence (C13). |
| A contracts-owned timer | Duplicates the scheduler (C6). |

## Architecture

```mermaid
flowchart LR
  subgraph clm["@open-mercato/clm"]
    R["transition, sign routes"] --> CMD["clm.record.transition<br/>clm.record.sign<br/>clm.record.apply_date_state"]
    CMD --> PF["lib/process-flow.ts"]
    P3["P3 registry, provider: manual"] --> SVC["clmSignatureService"] --> CMD
    CMD --> P1["P1 document store"]
    W["worker clm-state-sweep"] --> CMD
  end
  SCH["scheduler (soft-optional)"] -->|daily, per organization| W
```

Takeaway: every way of signing goes through one service and one command; the job and the routes share the same table.

### Commands

All record and document writes check and bump the record's `updatedAt` (spec 1, document lock rule).

| Command | Effect | Undo |
|---------|--------|------|
| `clm.record.transition` | Applies one manual action: archived record → `409 clm.errors.recordArchived` (C17); allowed from the current state for the caller's features (`409 clm.errors.invalidTransition`, 403), runs the guard, writes `state`, `state_changed_at`, `closure_reason` or clears `legacy_unreviewed`. Any transition clears `legacy_unreviewed`. Emits `clm.record.state_changed` (`from`, `to`, `actor: 'user'`). | C5. Restores state, fields and the flag. |
| `clm.record.sign` | Refuses an archived record (C17), then runs C10 and C12 before any bytes are stored, and again inside the transaction. An upload goes through P1 `validateUpload` and `store` exactly as a phase 1 upload (limits, `413 fileTooLarge`, `413 storageQuotaExceeded`, spec 1 A44); everything runs inside `store`'s `onStored`: stores the executed file as a `signed_copy` version on the primary document (creating a primary `contract` package document when none exists, paper path); with a picked version it runs in one transaction, promotes the version's document to primary and into the package when needed, and creates a signed-copy version on the same `store_ref` (C7). Writes `signature_snapshot` (C11), sets every package document `signed` with `signed_on`, clears `legacy_unreviewed`, moves the record to `deriveDateState`. Emits `clm.document.version_added`, `clm.document.created` when a primary was created, `clm.document.signed` per document, `clm.record.state_changed`. The writes after the guard live in one internal step `applySignature(tx, record, { versionInput, origin, signedOn })` in `lib/signature.ts`, which itself creates the signed-copy version (with `origin` `signed_copy` here, `import` in phase 4) and its snapshot, so phase 4's signed import calls the same step with its own reduced guard and never writes onto an existing version. | Immediate undo only (C5). |
| `clm.record.apply_date_state` | System command (`auth: null`): locks the record row, computes `deriveDateState`, writes only on change; archived records included (C17). Emits `clm.record.state_changed` (`actor: 'system'`). | Not undoable. |
| `clm.document.update` (extended) | Also `in_signature_package`, `is_primary`. Promoting demotes the previous primary in its own flushed phase first (the partial unique index cannot be deferred). | Restores, demote first. |
| `clm.document.reorder` (new) | Sets `package_order` for the full ordered package (`422 clm.errors.packageOrderMismatch` when the list differs). | Restores the order. |
| `clm.document.create` (extended) | `inSignaturePackage` defaults to true for `contract` and `schedule` while the record is `draft` or `in_review`, false otherwise; the first `contract` document in the package becomes primary with `package_order` 0. | Spec 1. |
| `clm.record.create` (extended) | Sets `state = 'draft'` and `state_changed_at`. | Spec 1. |
| `clm.record.update` (extended) | Archived → `409 recordArchived` first (spec 1, C17); then C9 rules and, after signature, no kind `none` (C10); after the fields, a record in `awaiting_effective_date`, `active` or `expired` is re-evaluated with `deriveDateState` in the same transaction, emitting `clm.record.state_changed` (`actor: 'user'`) on change. | Restores fields and state. |
| `clm.record.reassign_owner` (extended) | Archived → `409 recordArchived` (spec 1); otherwise `cancelled` → `409 clm.errors.recordReadOnly`; allowed in every other state (C9). | Spec 1. |
| `clm.record.archive` / `unarchive` | Unchanged from spec 1, allowed in every state (C17). | Spec 1. |

**Document write rules** (one function for every document command, removal and reorder included), checked in this order: record archived → `409 clm.errors.recordArchived` (C17); record `closed` or `cancelled` → `409 clm.errors.recordReadOnly`; document `signed` → `409 clm.errors.documentSigned`; record `in_signature` and the write touches a package document or the package composition → `409 clm.errors.packageFrozen`; record past signature and the write adds a document to the package → `422 clm.errors.packageClosed`; a primary document must stay kind `contract` and in the package (`422 clm.errors.primaryDocumentInvalid`). Removing a document keeps spec 1's confirmation and platform undo; before signature, removing the primary leaves the record without one until another `contract` package document is promoted, and the guard asks for it (C10). Undo of a removal restores the row with its package fields; the record lock rule guarantees nothing changed in between. Phase 3's document correction is the only future exception for signed documents.

### Date job (`workers/clm-state-sweep.ts`)

- Registration in `setup.ts` `seedDefaults` and `onOrganizationCreated`: `schedulerService.register` with id = RFC 4122 v5 UUID of `clm:state-sweep:<organizationId>` (passes the scheduler's `z.uuid()`; lesson `deterministic-schedule-ids-must-pass-scheduler-validators`), `scopeType: 'organization'`, `scheduleType: 'cron'`, `scheduleValue: '15 0 * * *'`, `timezone: 'UTC'`, `targetType: 'queue'`, `targetQueue: 'clm-state-sweep'`, `sourceType: 'module'`, `sourceModule: 'clm'`, no `scope` in the target payload. Skipped with an info log when the scheduler is absent; registration errors are reported, never fail setup. A unit test round-trips the generated id through `z.uuid()` (the lesson asks for it; the `warranty_claims` sha256 form is the anti-pattern).
- Worker metadata `{ queue: 'clm-state-sweep', id: 'clm:state-sweep', concurrency: 1 }`: the scheduler dispatches a module row only to a worker of its `sourceModule` on that queue (`safeQueueTargets.ts`). The worker reads `tenantId` and `organizationId` from the payload root, where the scheduler puts them, and runs the system command with that scope pinned in `ctx`. It selects due live records 100 at a time, archived or not (C17) (`awaiting_effective_date` with `effective_date <= today`; `active` with `expiration_date < today`) and runs `clm.record.apply_date_state` for each. A failure on one record is reported with `reportError` and does not stop the batch. Idempotent.
- `today` comes from one clock provider in `lib/process-flow.ts`, injectable in tests.

### Events

First emitted here: `clm.record.state_changed` (adds `from`, `to`, `actor`), `clm.document.signed`. Declared here as new ids, frozen on release. Payloads carry ids and scope only.

## Data Models

This phase's columns only, additively (spec 0 ADR-7), in the migration of its implementation PR (Implementation Plan), with snapshot and encryption backfill for the new encrypted columns.

| Table | Added columns | Constraints and indexes |
|-------|---------------|-------------------------|
| `clm_records` | `state` varchar(30) not null default `draft`; `state_changed_at` timestamptz not null (added nullable, backfilled, then set not null); `closure_reason` text null encrypted; `legacy_unreviewed` boolean not null default false | Check `state in (…eight codes…)`; check `closure_reason is null or state = 'closed'`; check `not legacy_unreviewed or state = 'draft'`; `(organization_id, tenant_id, state)`; partial `(organization_id, tenant_id, state, effective_date) where deleted_at is null`; partial `(organization_id, tenant_id, state, expiration_date) where deleted_at is null` |
| `clm_documents` | `in_signature_package` boolean default false; `is_primary` boolean default false; `package_order` int null; `signature_status` varchar(20) default `not_signed`; `signed_on` date null | Partial unique `clm_documents_primary_uq (record_id) where is_primary and deleted_at is null`; `(record_id, in_signature_package, package_order)`; checks `signature_status in ('not_signed','signed')`, `not is_primary or (kind = 'contract' and in_signature_package)`, `package_order is null or in_signature_package`, `signed_on is null or signature_status = 'signed'` |
| `clm_document_versions` | `is_signed_copy` boolean default false; `signature_snapshot` jsonb null encrypted (fixed zod shape, fields nullable) | `origin` check widened to `('upload','signed_copy')`; check `origin <> 'signed_copy' or is_signed_copy`; partial unique `clm_versions_signed_copy_uq (document_id) where is_signed_copy and deleted_at is null` |

**Backfill in the same migration** (spec 1 contract): every existing record, soft-deleted ones included (so an undo of a phase 1 delete restores a flagged record), gets `state = 'draft'`, `state_changed_at = updated_at`, `legacy_unreviewed = true`; every existing document keeps `in_signature_package = false`, `is_primary = false`, `signature_status = 'not_signed'`; no version becomes a signed copy. The migration runs once; its update statements touch only rows whose `state_changed_at` is null, so a manual re-run is harmless. Records created after the migration get `legacy_unreviewed = false` and `state_changed_at` from `clm.record.create`.

**Encryption:** add `closure_reason` to `clm:contract_record` and `signature_snapshot` to `clm:contract_document_version`.

**Search (spec 1 A42):** `state` joins `fieldPolicy.enumFields` of the policy-only `clm:contract_record` entry, which stays `enabled: false` with no `formatResult` or `resolveUrl`; records stay out of global search, which is post-MVP. The query index also tokenizes the encrypted `closure_reason`, like every text column of the record, but no search reads those tokens: the list `search` keeps its `fields` `record_number`, `title`, `description`. Operators can exclude the column with an entity-scoped `OM_SEARCH_FIELD_BLOCKLIST` entry (spec 1, Search).

## API Contracts

Conventions as in spec 1. Every write here takes the **record's** `updatedAt` as the lock header. Out-of-scope ids answer 404. Every write here except delete answers `409 recordArchived` on an archived record before any other rule of this phase (C17).

| Route | Feature | Notes |
|-------|---------|-------|
| `GET /api/clm/records` (extended) | `clm.view` | Filters `state` (comma list), `legacyUnreviewed`, both combined with spec 1's `archived` sub-tab filter; sort `state`, `stateChangedAt`. Items add `state`, `stateChangedAt`, `legacyUnreviewed`, `signedOn` (primary document's), `stateSyncPending` (records in date-driven states whose stored state differs from `deriveDateState` today; computed in `afterList`, no write; archived records included). Detail adds `allowedActions` for the caller, empty while archived. |
| `PUT /api/clm/records` (extended) | `clm.manage` (terms after signature: also `clm.sign`) | C9; response adds `state`. |
| `POST /api/clm/records/:id/reassign-owner` (extended) | `clm.manage` | `409 recordArchived` when archived (spec 1), else `409 recordReadOnly` on `cancelled` records (C9). |
| `POST /api/clm/records/:id/transition` | `clm.manage` | `{ action, closureReason? }`, action one of `start_review`, `return_to_draft`, `send_to_signature`, `return_to_review`, `close`, `cancel`, `confirm_reviewed`. Response `{ state, stateChangedAt, updatedAt }`. |
| `POST /api/clm/records/:id/sign` | `clm.sign` | Multipart `file` (PDF, PNG, JPEG, otherwise `422 clm.errors.fileTypeUnsupported`) + `signedOn?` + `note?`, or JSON `{ versionId, signedOn? }` with a live version of any `contract`-kind document of the record (C7). The upload reuses spec 1's P1 path: the per-file limit from P1 `limits` (the documents route's `uploadLimits.maxBytes`), `413 fileTooLarge`, `413 storageQuotaExceeded`, `503 attachmentGuardUnavailable` (A44). Response `{ state, documentId, versionId, signedDocumentIds, updatedAt }`. |
| `GET /api/clm/signature-providers` | `clm.view` | Registered P3 providers `{ key, label, mode }`; in this phase only `manual`. |
| `GET /api/clm/records/:id/documents` (extended) | `clm.view` | Items add `inSignaturePackage`, `isPrimary`, `packageOrder`, `signatureStatus`, `signedOn`; package documents first in order. |
| `PUT /api/clm/records/:id/documents/:docId` (extended) | `clm.manage` | Adds `inSignaturePackage?`, `isPrimary?`. |
| `PUT /api/clm/records/:id/documents/order` | `clm.manage` | `{ documentIds }`, the full package in the new order. The static `order` segment wins over `[docId]`. |
| `GET …/versions` (extended) | `clm.view` | Items add `isSignedCopy`, `signatureSnapshot` (signed copies only, names per A16). |

**Error keys** (`clm.errors.*`): `invalidTransition` 409 (also a second `record_signature`); `recordReadOnly` 409; `termsFrozen` 409; `documentSigned` 409; `packageFrozen` 409; `packageClosed` 422; `packageOrderMismatch` 422; `primaryDocumentInvalid` 422; guard field errors 422: `legalEntityRequired` (none set), `legalEntityUnavailable` (inactive or deleted), `counterpartyRequired` (spec 1 key, here for kind `none` on send, sign and a `PUT` after signature), `primaryDocumentRequired`, `packageDocumentEmpty`; `signedOnInFuture` 422; from spec 1: `recordArchived` 409, `fileTypeUnsupported` 422, `fileTooLarge` 413, `storageQuotaExceeded` 413, `attachmentGuardUnavailable` 503.

**Refusal order** for a write on an existing record, after scope (404), route feature (403) and the lock header: `recordArchived`; then `recordReadOnly` or `invalidTransition`; then `termsFrozen` and the C9 `403` for terms without `clm.sign`; then `documentSigned`, `packageFrozen`, `packageClosed`; then the 422 guard and field errors.

## Internationalization (i18n)

Adds under `clm.*` in all locales: state labels `clm.state.*`, action labels `clm.action.*`, signature statuses, version origin `signed_copy`, tab titles (Contract Package), the legacy banner and action ("Created before contract states existed. Confirm its state." / "Mark as reviewed"), dialog texts (send for signature summary; signature summary with `clm.signature.packageMarkedSigned` "All {count} documents of the package will be marked as signed. The file you upload is stored as the signed copy of {primary}."; "Signed documents cannot be changed afterwards"; closure reason; History marker "Edited after signature"; cancel confirmation), chips ("State update pending", "Primary", "Signed"), History label "System", CRM tab state groups, and the new error keys above. The signature dialog reuses spec 1's upload limit caption, `fileTooLarge`, `storageQuotaExceeded` and archived-alert texts.

## UI/UX

Design-system rules as in spec 1. Contract State uses `StatusBadge`: `draft`, `closed`, `cancelled`, `expired` neutral; `in_review`, `awaiting_effective_date` info; `in_signature` warning; `active` success. Signature status: `not_signed` neutral, `signed` success.

- **Workspace header**: state badge, "State update pending" chip with a tooltip about the daily job, action buttons from `allowedActions`. A legacy banner with "Mark as reviewed" and "Record signature" on flagged records. On an archived record the state badge stays, no state actions or banner actions show, and spec 1's archived alert with "Unarchive" applies to the Contract Package tab too (C17).
- **Contract Package tab** (`ContractPackageSection`): package documents in order with keyboard-accessible move up and down buttons, "Primary" chip, signature status, signed on, current version, and actions download, new version, versions drawer, edit, remove. Actions hide on signed documents and on every package document while `in_signature`, with the notice "The package is out for signature. Return it to review to change it." "Add document" hides after signature. Remove keeps spec 1's confirmation naming the document and its version count.
- **Documents tab** (spec 1): lists the documents outside the package; same row actions.
- **Versions drawer** (spec 1): "Signed copy" marker with the frozen party snapshot.
- **Dialogs** (`Cmd/Ctrl+Enter`, `Escape`): Send for signature (our legal entity, the counterparty of the record's kind with spec 1's deal hint for kind deal, package list, unmet guard items with links); Record signature (`RecordSignatureDialog`: upload or pick a primary version with inline preview, the upload limit caption from `uploadLimits.maxBytes` with an oversized file refused before sending (spec 1 A44), signed-on date, note, summary of both parties and the documents that become signed, the C8 statement, the resulting state, warning that signed documents cannot change); Close (optional reason); Cancel (confirmation naming the record).
- **Records list** (extended): state column and filter, "State update pending" chip, "Not reviewed" filter for legacy records, in both the "Contracts" and "Archived Contracts" sub-tabs.
- **CRM tab** (extended): state column with the chips above, and a segmented filter All, In preparation (`draft`, `in_review`, `in_signature`), In force (`awaiting_effective_date`, `active`), Ended (`expired`, `closed`, `cancelled`), applied inside each spec 1 sub-tab and to deal-matched rows alike; the tab count still counts active (not archived) records only.

Writes go through `useGuardedMutation(...).runMutation(...)` with the record's lock header and `surfaceRecordConflict`. New client islands: `ContractPackageSection`, `RecordStateActions`, `SendForSignatureDialog`, `RecordSignatureDialog`, each under 300 lines; reorder uses buttons, not a drag-and-drop library.

## Configuration

No new environment variables. Without the scheduler module, states move only on save and `stateSyncPending` shows the lag.

## Migration & Compatibility

- An additive migration with the backfill above. No column is removed or renamed.
- ACL: new feature `clm.sign`, granted to `admin` (through `clm.*`) and `employee`. Existing tenants run `yarn mercato auth sync-role-acls`.
- Installations already on phase 1 run `yarn mercato seed:defaults --module clm` once to register the per-organization schedule; it is idempotent and does not re-seed deleted record types (spec 1). Both commands go into the implementation PR's fragment under `upgrade-notes/unreleased/` (`UPGRADE_NOTES.md` → Adding Upgrade Notes in a PR).
- New STABLE surfaces: the transition, sign, order and signature-providers routes; the eight state codes and the action names (filter and API values); queue `clm-state-sweep` and the schedule id scheme; event ids `clm.record.state_changed` and `clm.document.signed`; the P3 registry key `clm.signature`, provider key `manual`, the exported `ClmSignatureProvider` type, the DI key `clmSignatureService` and the `recordSignature` signature; the new `clm.errors.*` keys above.
- Disabling the module: the scheduler skips rows whose source module is unavailable (`sourceModuleAvailability.ts`), so the schedule stays registered but idle; the README documents unregistering it.

## Implementation Plan

Each step leaves the app working with its tests passing; each PR reports the SQL statement count of the routes it adds (spec 1). One implementation PR is planned; if it is split, each PR brings its own additive migration (spec 0, Phasing).

1. Migration with backfill; entity columns; encryption entries. Test: backfill on fixture rows (flag set, nothing signed, re-run touches nothing); `yarn db:generate` clean.
2. `lib/process-flow.ts`: table, `deriveDateState`, guard, `SIGNED_STATES`, `PROCESS_FLOW_VERSION`, clock provider. Test: every action from every state; every date combination.
3. Package: document create defaults, update and reorder, write rules. Test: TC-CLM-012 (the cases before signature).
4. `clm.record.transition`, route, `allowedActions`, the stamp. Test: TC-CLM-011.
5. P3 registry, `clmSignatureService`, `manual` provider, signature-providers route, `clm.record.sign`, its undo and route; update re-evaluation, C9 rules, the handover rule on `cancelled`, the archived refusals and refusal order (C17). Test: TC-CLM-013, TC-CLM-015, the rest of TC-CLM-012, TC-CLM-016.
6. Date job and registration, `stateSyncPending`. Test: worker unit tests with an injected clock (each due case, an archived due record moved too, idempotency, a failing record does not stop the batch, `auth: null` entry, schedule id through `z.uuid()`); TC-CLM-014.
7. Workspace, dialogs, list and CRM tab extensions, i18n. Test: TC-CLM-017.

### Integration tests (Playwright, `packages/clm/src/modules/clm/__integration__/`)

Self-contained as in spec 1. Phase 2 owns TC-CLM-011 to TC-CLM-017.

| Id | Covers |
|----|--------|
| TC-CLM-011 | Transitions: `start_review` and `return_to_draft`, also for a record with kind `none`; `send_to_signature` 422 per missing item and success when complete; `return_to_review`; undo of `send_to_signature`, `cancel` and `confirm_reviewed`; invalid actions 409; without `clm.manage` 403; another organization 404; `state_changed` payload. |
| TC-CLM-012 | Package: first `contract` package document becomes primary; promoting another demotes the first; reorder and mismatched list 422; while `in_signature` a package version, edit, reorder or removal 409 `packageFrozen` while a non-package document still takes versions, and a new `contract` document lands outside the package; after signature adding a document to the package 422. |
| TC-CLM-013 | Sign: from `in_signature` with an upload and no dates → `active`, primary has a `signed_copy` version with a snapshot, every package document `signed`; future Effective Date → `awaiting_effective_date`; past Expiration Date → `expired`; picking a version creates a signed copy on the same `store_ref`; from `draft` with no documents creates the primary (paper path); guard 422, including kind `none` (`counterpartyRequired`), no legal entity (`legalEntityRequired`) and a soft-deleted or inactive one (`legalEntityUnavailable`); with kind `deal` the snapshot holds the deal title and no deal parties; future `signedOn` 422; wrong file type 422; a file over `uploadLimits.maxBytes` 413 `fileTooLarge` with nothing stored; second signature 409; immediate undo restores the previous state and statuses, and undo after another write 409; new version, edit or delete on a signed document 409; editing, then soft-deleting the legal entity afterwards leaves the snapshot unchanged; deleting the signed record and undoing it leaves the signed copy unchanged and downloadable; without `clm.sign` 403; another organization 404; `GET /api/clm/signature-providers` returns only `{ key: 'manual', mode: 'manual' }` with its label for a `clm.view` holder and 403 without `clm.view`. |
| TC-CLM-014 | Date job: the schedule is registered and can be triggered; on current fixtures it changes nothing and `stateSyncPending` stays false; moving a signed record's Expiration Date into the past through `PUT` (as a `clm.sign` holder) re-evaluates it to `expired` and back to `active` when moved later. |
| TC-CLM-015 | Edit rules: while `in_signature` a `PUT` of value or dates 409 `termsFrozen`, of title succeeds; after signature a `PUT` of the value by a `clm.manage` holder without `clm.sign` 403, by a `clm.sign` holder 200 with "Edited after signature" in History, and setting kind `none` 422 `counterpartyRequired`; `cancelled` rejects `PUT`, document writes and handover (409); `closed` accepts title and description, rejects dates and other fields (409) and document writes, accepts handover; `close` from `awaiting_effective_date`, `active` and `expired` with a reason, from `in_review` 409. Archive (C17): archive and unarchive succeed on `in_signature` and `cancelled` records; on an archived record a transition, sign, `PUT`, handover, document write and reorder answer 409 `recordArchived`, also when the record is `cancelled` or `in_signature`; delete succeeds; unarchive restores the previous behaviour. |
| TC-CLM-016 | Phase 1 records after the migration: listed as `draft` with `legacyUnreviewed`; "Mark as reviewed" clears the flag; recording a signature on one with `versionId` of its existing `contract` document makes that document primary and in the package, creates the signed copy and clears the flag; a soft-deleted phase 1 record restored by undo is flagged. |
| TC-CLM-017 | UI: package order, new version with note, start review, Send for signature shows unmet items, complete and send, record the signature and see Active and Signed with no upload action left on signed documents; close an expired fixture; the CRM tab shows the state column and the In force group; an archived signed record shows its state badge, no state actions and the archived alert. |

## Edge Cases & Failure Scenarios

| Scenario | What the user sees |
|----------|-------------------|
| Send for signature with no legal entity on the record (no default exists, spec 1 A31) | 422 `legalEntityRequired`; field error linking to Details, plus a settings link for admins. |
| Record names an inactive or soft-deleted legal entity (spec 1 A32) | 422 `legalEntityUnavailable` on send or sign; the user picks an active entity in Details first. |
| Legal entity deactivated or deleted while out for signature | `record_signature` answers 422 `legalEntityUnavailable`; terms are frozen, so the user returns the record to review, picks another entity and sends again. |
| Archived record out for signature, or `closed` / `cancelled` | Every action answers 409 `recordArchived` until Unarchive; dates still move a signed archived record (C17). |
| Upload races a send for signature | One of the two gets 409 (both carry the record `updatedAt`). |
| Version needed on a package document while out for signature | 409 `packageFrozen`; the UI says to return to review. |
| Mistaken pre-signature move or cancel | Undo from the flash. |
| Signature recorded on the wrong record or with the wrong file | Undo from the flash right after (C5). Later, until phase 3's document correction, the signed copy stays; a note on a new non-package document records the problem. Stated in the signature dialog warning. |
| Wrong date or value on a signed record | A `clm.sign` holder edits it, marked "Edited after signature" (C9); the state is re-evaluated. Phase 3 moves this to Data Correction. |
| Contract called off before its Effective Date, or ended early | `close` with a reason; no Termination Date until phase 3. |
| `customers` module absent (no P2 adapter) | No new counterparty can be linked, so a record with kind `none` cannot be sent or signed (422 `counterpartyRequired`, C10); a record with a stored link is kept, can be sent and signed, and its snapshot uses the stored name. |
| Signer tries to clear the counterparty after signature | 422 `counterpartyRequired`; another kind and link can be chosen by a `clm.sign` holder (C9, C10). |
| Signed copy over the upload limit or tenant quota full | Refused in the dialog before sending, or 413 `fileTooLarge` / `storageQuotaExceeded` (spec 1 A44); nothing stored, state unchanged. |
| Scheduler disabled or worker down | Stored states stay; "State update pending" shows; the next run or save fixes it. |
| User edits, or unarchives, while the job moves the record | Conflict dialog; reload shows the new state. |
| Phase 1 record that was really signed | Banner; "Record signature" with the existing file and the real signed-on date. |
| Encrypted PDF as signed copy | Stored and downloadable. |

## Risks & Impact Review

| Risk | Severity | Mitigation | Residual |
|------|----------|------------|----------|
| A signed document changes through some path | High | One write-rule function; versions insert-only; sign not undoable; resolver denies generic writes; partial unique index on the signed copy; TC-CLM-013 checks every write path | Database-level edits by administrators |
| Signed terms edited without an amendment in this phase | Medium | Frozen while out for signature; after it only `clm.sign` holders, every change marked in History; the signed copy and its snapshot never change; phase 3 adds locks (C9) | A deliberate change by a signer between phase 2 and 3 is visible but allowed |
| Stale states when the job does not run | Medium | Idempotent daily job, re-evaluation on save, `stateSyncPending` | Filters by state can lag by a day |
| Phase 1 records misread as drafts | Medium | Flag, banner, filter, dedicated action (C13) | Until a person reviews them |
| Wrong scan recorded as signed | Medium | Preview and summary in the dialog; immediate undo; warning that it cannot be changed later | After the undo window, fixed only by phase 3's document correction |
| Package changed while out for signature | Medium | Freeze (C8) | Paper signatures from `draft` or `in_review` skip the freeze by design (C4) |
| Archive used to bypass state rules | Medium | `recordArchived` checked before every state rule; archive changes neither state nor package; one refusal order (C17) | Expiry of an archived contract is visible only in its state column, as for any record |
| Signature names a party that no longer exists in our settings | Low | Guard requires an active, live legal entity inside the signing transaction (C10); the snapshot keeps it after any later delete (C11) | None |

Tenant isolation: every route checks record, document and version in scope; the job carries its scope from the scheduler and processes only that organization.

## Final Compliance Report — 2026-12-11

Reviewed: spec 0 and spec 1 as of 2026-12-11, root `AGENTS.md`, `packages/core/AGENTS.md`, `packages/core/src/modules/attachments/AGENTS.md`, `packages/queue/AGENTS.md`, `packages/ui/AGENTS.md`, `.ai/specs/AGENTS.md`, `.ai/qa/AGENTS.md`, `BACKWARD_COMPATIBILITY.md`; precedents `warranty_claims` (sweep, schedule id), `packages/scheduler`.

| Rule | Status |
|------|--------|
| Optimistic locking: record lock header on every document, transition and sign write; system command locks the row | Compliant |
| Tenant and organization scoping in routes, commands and job | Compliant |
| Writes through commands, side effects after commit, `runRouteMutationGuards` on action routes | Compliant |
| Soft-optional scheduler | Compliant |
| Idempotent workers; `reportError` in catches that record errors | Compliant |
| Additive migration only; new surfaces listed | Compliant |
| Integration tests ship with the feature | Compliant (TC-CLM-011 to 017) |
| DS tokens, dialog keys | Compliant |

Verdict: ready for implementation after spec 1.

## Changelog

### 2026-12-08
- Initial specification of phase 2: Contract State and transition table, Signature Package and its freeze, manual signature through the P3 port with signed-copy snapshot, daily date job, close and cancel, the interim edit rule (C9), the backfill of phase 1 records (C13), state on the workspace, list and CRM tab.

### 2026-12-11
- Aligned with spec 1 of 2026-12-11: no global contract search (policy-only search entry, `state` in its field policy only); guard requires a counterparty kind other than `none` unconditionally from send for signature on (not in `draft` or `in_review`; a post-signature edit cannot clear it; without a P2 adapter a record with kind `none` cannot go out) and an active, live legal entity (`legalEntityUnavailable`); snapshot holds the counterparty of the record's one kind; signed-copy upload reuses P1 limits and the 413 keys; archived records (C17): `recordArchived` before every state rule, archive allowed in every state, date job still moves archived records; refusal order; document removal confirmation kept.
