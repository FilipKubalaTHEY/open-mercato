# CLM 4: Import and Search

> **Status:** Draft. Phase 4 of [`2026-12-08-clm-0-contract-repository-roadmap.md`](2026-12-08-clm-0-contract-repository-roadmap.md) (spec 0), which owns the boundary, ports, ADRs and frozen identifiers.
> **Package:** `@open-mercato/clm` · module id `clm`
> **Depends on:** [`2026-12-08-clm-1-contract-repository.md`](2026-12-08-clm-1-contract-repository.md) (spec 1), [`2026-12-08-clm-2-lifecycle-and-signature.md`](2026-12-08-clm-2-lifecycle-and-signature.md) (spec 2) and [`2026-12-08-clm-3-amendments-and-corrections.md`](2026-12-08-clm-3-amendments-and-corrections.md) (spec 3: its G8 lock function, version void columns and `origin` check); phases ship in order (spec 0).
> **Ports:** uses P1 (document store); defines P4 (text extraction, registry key `clm.textExtraction`) and delivers its built-in adapter `attachments`.
> **Related:** `2026-10-21-document-structure-extraction.md` (the extraction P4 wraps), `2026-09-15-fulltext-driver-list-document-ids.md` (list search contract), `2026-11-03-attachment-direct-reader-owner-access.md` (owner access for the worker principal).

## TLDR

**Key Points:**
- An empty repository has no value, and a full one is useless if nothing can be found by what a contract says. This spec proposes (future behavior) importing existing PDF and Word contracts, each as a Contract Record with its primary document, either as a draft or as a contract already signed outside the system, and extending spec 1's search on number, title and description to counterparty names and the opening text of every document version.
- Text comes through P4, whose built-in adapter wraps `attachmentDocumentStructureService` (OCR where configured). It is copied into an encrypted column on the version and indexed only as hashed tokens; no plaintext leaves the database.
- A signed import records a signature only with evidence: the executed file itself and a signed-on date given by a `clm.sign` holder. Everything else that is missing is listed under "Needs review" until a person confirms the import.

**Scope:** import page and route (one file per request, up to 20 per batch); `confirm_import`; text extraction for every stored version through P4 with status and retry; the records list `search` and global search (spec 1 A42) extended to counterparty names and version text; this phase's additive migration.

**Out of scope:** AI metadata extraction (spec 0, brief non-goals); fulltext or vector stores for contract text; rebuilding legacy amendment histories (E11); external text extractors (later P4 adapters).

## Resolved decisions

Shared decisions are in spec 0 (ADR-1 to ADR-8, D1 to D5), spec 1 (A3 to A41), spec 2 (C1 to C16) and spec 3 (G1 to G15). E-numbers are this phase's own.

| # | Question | Answer | Rationale |
|---|----------|--------|-----------|
| E1 | P4 contract | `ClmTextExtractor` in `lib/ports/`, `globalThis`-backed registry under `clm.textExtraction` (`registerClmTextExtractor`, `getClmTextExtractor()`, one adapter at a time): `key`; `supports(storeKey)`; `request(ctx, { storeKey, storeRef })` → `{ accepted } \| { unavailable: reason }`; `poll(ctx, { storeKey, storeRef })` → `pending` \| `ready { text, truncated }` \| `unavailable { reason }` \| `failed { reason }`. `ctx` carries scope and the acting user. The core never imports an extractor. | Same shape as P1 to P3; a later OCR or AI extractor registers without a core change (spec 0, P4). |
| E2 | Built-in adapter | Key `attachments`, `supports('attachments')` only. `request` → `requestExtraction({ attachmentId: storeRef, scope, ocr: 'auto', force: false })`; `poll` → `getStats`, then `getNormalizedText` in 64 KiB windows up to 500,000 characters. Scope carries `auth` from `buildAttachmentAccessAuth({ userId, tenantId, organizationId })`, so owner access is evaluated as a real user; the principal-less path is denied for owner-protected files. Resolved with `tryResolve('attachmentDocumentStructureService')`; absent → not registered. | Attachments emits no completion event; polling its public service keeps the boundary. |
| E3 | Which versions are extracted | Every version written from this phase on: uploads, new versions, signed copies with their own bytes, imports, and phase 3 replacements. A signed copy reusing another version's `store_ref` (spec 2 C7) copies that version's text columns; `ready` text is never re-extracted. | The same bytes never need extracting twice. |
| E4 | Versions that existed before this phase | The migration sets them `pending` with `text_requested_at` null. The versions drawer offers "Retry text extraction" on any `pending` version whose last request (or `created_at` when never requested) is over 10 minutes old. An upgrade action `clm.versions.requestTextBackfill` (documented in the implementation PR's fragment under `upgrade-notes/unreleased/`) enqueues those versions per organization in batches of 100, through the same request path; it is idempotent and skips `ready` versions. | Root `AGENTS.md` bans one-off CLI commands but allows upgrade actions; clicking retry per version would never cover an existing repository. |
| E5 | Where text lives | `clm_document_versions.search_text`, encrypted, lazy, at most 500,000 characters, never returned by any API. Text columns are derived data: written only by `clm.version.sync_text`, allowed in every state and on signed documents, never bumping the record's `updated_at`. Like phase 3's void columns, they are an exception to spec 1's "versions immutable once written"; file, metadata and signature columns never change. | Keeps contract text inside the module and the database. |
| E6 | Search depth | The tokens strategy indexes the first `maxFieldChars` of a field (`DEFAULT_SEARCH_MAX_FIELD_CHARS = 20_000`, `packages/shared/src/lib/search/config.ts`, platform-wide `OM_SEARCH_MAX_FIELD_CHARS`). Any non-deleted, non-voided version of any non-deleted document is searched, superseded ones included. The search box and drawer say text is searched from the start of each document. **Confirmed.** | Parties, subject, term and price sit at the start; full text is stored so a later design can index the rest without re-extracting. |
| E7 | Import shape | One file per `POST`, the page sends up to 20 one by one. Record type chosen once for the batch, required, active only. Title from the file name. Optional company, person, deal and our legal entity for the batch (omitted entity → default, spec 1 A31). No metadata prefill from text. | Each file is a normal undoable command; no server batch job. |
| E8 | Import columns | This phase adds `clm_records.source` (`manual` \| `import`) and `needs_review`. Draft and signed imports get `source = 'import'`, `needs_review = true`, `legacy_unreviewed = false`. Phase 3's Copy Record (G13) creates a plain draft and uses neither column; a later source widens the `source` check additively. | One flag for metadata entered without a person confirming it. |
| E9 | `needs_review` vs `legacy_unreviewed` | Different questions. `legacy_unreviewed` (spec 2 C13) says the **state** is unknown and only exists on `draft`. `needs_review` says the **metadata** is unconfirmed; the state of an import is known (draft, or derived from a recorded signature). An import never sets `legacy_unreviewed`; the date job treats imports like any record. | Reusing the legacy flag would freeze signed imports in `draft` (its check constraint) and stop the date job. |
| E10 | Signed import, evidence | Per file, `alreadySigned` needs `clm.sign`, a `signedOn` (spec 2 C12) and a PDF, PNG or JPEG file (the sign route's types; a DOCX cannot be the executed copy, `422 fileTypeUnsupported`). The imported file **is** the evidence: version 1 is created once by spec 2's `applySignature` with `origin = 'import'`, `is_signed_copy = true` and `signature_snapshot` (nullable parts allowed), never inserted first and updated later; the document is primary, in the package, `signed` with `signed_on`; the record moves to `deriveDateState`. The completeness guard (spec 2 C10) is reduced to: primary file, `signedOn`, active record type. Missing counterparty or legal entity are listed under "Needs review". No other path sets a signature: no "signed" flag from dates, notes or file names. | Legacy contracts must land as running or ended, not as drafts; a signature without the signed file would be a fake. |
| E11 | Legacy amendments | An import creates a main record only. Signed amending agreements are added as `supporting` documents, current terms entered during review. | Nobody has the dates and values to rebuild a legacy amendment history. |
| E12 | Confirming an import | Action `confirm_import` on the spec 2 transition route: clears `needs_review`, state unchanged, `clm.manage` (`clm.sign` when the record is signed). Undoable while `updated_at` matches. Emits `clm.record.updated`. Offered in `allowedActions` while `needs_review` is true; `PROCESS_FLOW_VERSION` is raised (spec 2 C14). Saving metadata does not clear the flag. | An explicit step: a title edit is not a review of the terms. |
| E13 | Edits during review | This phase extends spec 3's G8 lock function with `isUnderReview(record)` (= `record.needs_review`), exported from `lib/process-flow.ts`. While it is true, the spec 2 C9 branch applies instead of the G8 locks: on a signed import terms change only by `clm.sign` holders, History marks those entries "Edited during import review", and a date change re-evaluates the state. A main record under review cannot get amendments (`409 clm.errors.reviewRequired`, checked in `clm.record.amendment_create` and the amendments route). Once confirmed the G8 locks (amendments, Data Correction) apply. | A legacy contract's metadata is usually wrong on day one; fixing it should not need an amendment. |
| E14 | Search sources | Two token-only entities join spec 1's `clm:contract_record` (A42): `clm:contract_record_counterparty` (names, per kind feature) and `clm:contract_document_version` (`search_text`). Our legal entity is not a token source; the spec 1 filter covers it. | Counterparty names stay gated per kind (spec 1 A16). |
| E15 | Amendments in search | Hits from the two new sources map to their record and follow spec 3 G15: list `search` honours `relationType`; global search labels amendments "Amendment to {number}". | One rule for every search source. |
| E16 | Worker and queue | Queue `clm-version-text`, worker `workers/clm-version-text.ts`, metadata `{ queue: 'clm-version-text', id: 'clm:version-text', concurrency: 2 }`. **Default.** | Text belongs to versions; the name says what the job processes. |

## Problem Statement

1. Existing contracts are scanned PDFs and Word files; without text they can only be found by file name.
2. Moving dozens of files in one form at a time is too slow to happen.
3. Legacy contracts are already signed and running; importing them as drafts makes every list, state filter and CRM tab wrong.
4. Users search by words from the contract or a customer name, which spec 1's search on number, title and description does not reach.

## Proposed Solution

- **Import:** compound command `clm.record.import` (spec 1 create, spec 1 document create through P1, and for E10 the signing step of spec 2's `clm.record.sign`) behind `POST /api/clm/records/import` and an import page.
- **Text:** commands request extraction through P4 after commit; a worker polls P4 and writes the text through `clm.version.sync_text`.
- **Search:** two new `tokens` entries in spec 1's `search.ts`; the two entities become further sources of spec 1's `findEntityIdsBySearchTokensAcrossSources` call (`packages/shared/src/lib/search/tokenLookup.ts`) behind the list `search`.

| Alternative | Why rejected |
|-------------|--------------|
| Import every file as a draft | Running contracts would show as in preparation for weeks (Problem 3). |
| Full completeness guard on signed imports | Most legacy material lacks some metadata; the contract would never enter the system (E10). |
| Reuse `legacy_unreviewed` for imports | Wrong meaning and blocks the date job (E9). |
| Index sections through `attachments:attachment_document_section` | Needs a partition opt-in that sends plaintext section text to fulltext and vector stores. |
| Fulltext or vector search for contract text | Plaintext egress to an external store; needs its own opt-in design. |
| A new "extraction completed" event in attachments | Cross-module contract change outside this series. |
| Call `attachmentDocumentStructureService` directly from the core | Ties the core to one extractor; P4 exists for this (spec 0). |

## Architecture

```mermaid
flowchart LR
  subgraph clm["@open-mercato/clm"]
    IMP["POST /api/clm/records/import"] --> CMD["record.import, document.create,<br/>add_version, record.sign,<br/>version.sync_text"]
    CMD -->|after commit| Q["queue clm-version-text"] --> W["worker"] --> CMD
    CMD --> P4["P4 registry"] --> A4["adapter: attachments"]
    W --> P4
    S["search.ts (tokens, extended)"]
  end
  A4 --> DSS["attachmentDocumentStructureService (unchanged)"]
  CMD -->|index side effects| QI["query index + search_tokens"]
  S --> QI
```

Takeaway: commands and the worker talk to P4 only; attachments and search are reused unchanged.

### Commands

| Command | Effect | Undo |
|---------|--------|------|
| `clm.record.import` | One transaction inside P1 `store`'s `onStored`: number claimed first (spec 1 A14), record id generated before storage; inserts the record (`source = 'import'`, `needs_review = true`, E7 defaults, `state = 'draft'`), a primary `contract` document in the package and version 1 (`origin = 'import'`). With E10 version 1 is not inserted here: in the same transaction spec 2's `applySignature` creates it as the signed copy with its snapshot, with the reduced guard, sets the document `signed` and the state `deriveDateState`; the audit entry carries `signatureSource: 'import'`. Uploads refused while an unguarded reader exists (spec 1). Emits `clm.record.created`, `clm.document.created`, `clm.document.version_added`, and for E10 `clm.document.signed` and `clm.record.state_changed` (`actor: 'user'`). | Soft-deletes record, document and version (bytes kept) while `updated_at` equals the after-state; removes their tokens. |
| `clm.version.sync_text` | System command for the worker and the retry route: writes `search_text`, `text_status`, `text_status_reason`, `text_extractor_key`, `text_synced_at` or `text_requested_at` on one version, then emits its index side effect. Allowed in every state (E5). | Not undoable (derived data). |
| `clm.record.transition` (extended) | Action `confirm_import` (E12). | Restores the flag. |
| `clm.record.update` (extended) | E13: C9 branch and marker while `needs_review`, through the extended G8 lock function. | Spec 2. |
| `clm.record.amendment_create` (extended) | `409 clm.errors.reviewRequired` on a main record under review (E13). | Spec 3. |
| `clm.document.create`, `add_version`, `sign` (extended), phase 3 replacements | After commit, per E3: P4 `request`, set `text_requested_at`, enqueue `clm-version-text`. | Unchanged. |

Extraction requests run after commit; a failure leaves the version `pending` with the retry path.

### Text sync worker

Payload `{ versionId, tenantId, organizationId, actorUserId, attempt }`.

1. Load the version with `findOneWithDecryption` (`id`, scope, `deletedAt: null` in the `where`, `search_text` not loaded). Skip when missing or `ready`. Idempotent.
2. No P4 adapter, or `supports(store_key)` false → `unavailable` (`extraction_unavailable`).
3. `poll` (the adapter maps the service's `processing` to `pending` and `partial` to `ready` with reason `partial`; windowed reads stop at `charCount`, past which `getNormalizedText` returns null): `pending` → re-enqueue with `delayMs = min(30s × 2^attempt, 10 min)`, up to 24 attempts, then `failed` (`timeout`); `ready` → `sync_text` with `ready` (reason `truncated` when capped); `unavailable` → the reason (`unsupported_type`, `no_text_layer_ocr_disabled`, `too_large`, `encrypted_pdf`, the skip reasons of `packages/core/src/modules/attachments/lib/documentStructure/types.ts`); `failed` → `extraction_failed`, or `not_readable` when the adapter cannot read the object as the actor (the service returns `null` for both missing and denied).
4. A queue driver rejecting the delay (`unsupported_delay`, `packages/queue/src/driver.ts`) leaves the version `pending`; retry after 10 minutes. Errors are recorded with `reportError`.

### Search (`search.ts`, extended)

Spec 1's `clm:contract_record` entry is unchanged and carries no counterparty name. Two entries are added:

- `clm:contract_record_counterparty`: tokens on `company_name`, `person_name`, `deal_title`; `shouldIndex` when the row and record are live. `aclFeatures: ['customers.companies.view', 'customers.people.view', 'customers.deals.view']` with `aclFeaturesMode: 'any'` keeps it out of queries for callers with none; `filterResults` keeps a hit only when the viewer holds `clm.view` and the feature of the row's `kind` (`authorizeFeatures`, wildcard-aware, in the row's organization) and drops unknown kinds, as `sales:sales_note` does (`packages/core/src/modules/sales/search.ts`). `SearchService` drops every result of the entity when the hook throws or there is no viewer.
- `clm:contract_document_version`: tokens on `search_text` as a long-text field, `aclFeatures: ['clm.view']`; `shouldIndex` through one function `isVersionSearchable` (`text_status = 'ready'`, version, document and record live, `voided_at is null`; phase 3's version correction re-indexes the voided version); `formatResult` shows number, title, document title and version number, never text.
- No `buildSource` text for any entity (`packages/search/AGENTS.md`: no encrypted fields there). Deletes and undos re-index through the existing side effects.

## Data Models

This phase's columns only, additively (spec 0 ADR-7), in the migration of its implementation PR (Implementation Plan), with snapshot and encryption backfill for `search_text`.

| Table | Added columns | Constraints and indexes |
|-------|---------------|-------------------------|
| `clm_records` | `source` varchar(20) not null default `manual`; `needs_review` boolean not null default false | Check `source in ('manual','import')`; partial `(organization_id, tenant_id, needs_review) where deleted_at is null and needs_review` |
| `clm_document_versions` | `text_status` varchar(20) not null default `pending`; `text_status_reason` varchar(40) null; `text_extractor_key` varchar(50) null; `search_text` text null encrypted, lazy; `text_requested_at`, `text_synced_at` timestamptz null | Check `text_status in ('pending','ready','failed','unavailable')`; check `text_status_reason is null or text_status <> 'pending'`; `origin` check widened to `('upload','signed_copy','correction','import')`; partial `(organization_id, tenant_id, text_status) where deleted_at is null and text_status = 'pending'` |

Existing rows: records get `source = 'manual'`, `needs_review = false`; versions get `pending` (E4). No signature column is touched. Encryption: add `search_text` to `clm:contract_document_version`.

## API Contracts

Conventions as in spec 1; writes to existing records take the record's `updatedAt` lock header.

| Route | Feature | Notes |
|-------|---------|-------|
| `POST /api/clm/records/import` | `clm.manage` (+ `clm.sign` with `alreadySigned`, else 403) | Multipart via `attachmentService.readUploadForm`: `file` (PDF or DOCX; PDF, PNG or JPEG when signed), `recordTypeId`, `title?`, `companyId?`, `personId?`, `dealId?`, `ourLegalEntityId?`, `alreadySigned?` (default false), `signedOn?` (required when signed), `effectiveDate?`, `expirationDate?`. Validation as spec 1 create. `201 { id, recordNumber, documentId, versionId, state, ourLegalEntityId, textStatus, updatedAt }`. |
| `POST /api/clm/records/:id/transition` (extended) | per E12 | `action: 'confirm_import'`; `409 invalidTransition` when `needs_review` is false. |
| `GET /api/clm/records` (extended) | `clm.view` | `search` (spec 1 A42) gains sources in the same `findEntityIdsBySearchTokensAcrossSources` call: `clm:contract_document_version` (mapped to `record_id`) and, when the caller sees at least one kind, `clm:contract_record_counterparty` with `fields` limited to the kinds the caller may see (spec 1 A16, wildcard-aware), also mapped to `record_id`. Merging into `ids`, the empty page and the ban on `ilike` over ciphertext stay as spec 1 defines them. Filters `needsReview`, `source`. Items add `needsReview`, `source`. |
| `GET …/documents/:docId/versions` (extended) | `clm.view` | Items add `textStatus`, `textStatusReason`, `textRequestedAt`, `textSyncedAt`. `GET …/documents` adds `textStatus` to `currentVersion`. `search_text` is never selected. |
| `POST …/versions/:versionId/text-sync` | `clm.manage` | Resets to `pending` with `text_requested_at = now()` and enqueues with the caller as actor. Every state, signed documents included, no lock header (E5). `409 textAlreadyReady`. `202 { textStatus, textRequestedAt }`. |

**Error keys** (`clm.errors.*`): new `signedOnRequired` 422, `textAlreadyReady` 409, `reviewRequired` 409; reused `recordTypeInvalid`, `recordTypeInactive`, `legalEntityInvalid`, `crmUnavailable`, `fileTypeUnsupported`, `dateRangeInvalid` 422 and `attachmentGuardUnavailable` 503 (spec 1); `signedOnInFuture` 422, `invalidTransition` 409 (spec 2).

## Internationalization (i18n)

Adds under `clm.*` in all locales: import page (batch record type, "Already signed", signed-on, dates, per-file states), "Needs review" chip, filter and notice with the missing items, `confirm_import` action, History marker "Edited during import review", text statuses and reasons (`unsupported_type`, `no_text_layer_ocr_disabled`, `too_large`, `encrypted_pdf`, `timeout`, `extraction_unavailable`, `extraction_failed`, `not_readable`, `truncated`), "Retry text extraction", `clm.search.textDepthHint` ("Contract text is searched in the first {count} characters of each document"), global search labels for counterparty and version hits, the three new error keys.

## UI/UX

Design-system rules as in spec 1.

- **Import** `/backend/clm/records/import` (`clm.manage`): batch settings (record type required, optional company, person, deal, our legal entity preselected); `FileUploadArea`, up to 20 files; per file a `FileUploadCard` with title, an "Already signed" switch for `clm.sign` holders revealing signed-on (required), Effective and Expiration Dates, and status (waiting, uploading, done with state badge, error with retry). After the batch, a link to the list filtered by "Needs review". Entry from the list toolbar and empty state. No active record type → the page links to settings.
- **Records list:** spec 1's search box gains the depth hint and a placeholder naming contract text and counterparty names; "Needs review" chip and filter.
- **Workspace:** a "Needs review" notice listing missing items (counterparty, legal entity, dates) with "Confirm import"; the versions drawer shows text status, an `Alert` with the reason for `failed` and `unavailable`, retry per E4, the depth hint on long `ready` versions, and polls every 10 seconds for at most 10 minutes while a version is `pending`.

Client islands: `RecordImportClient` (new, under 300 lines); the text status lives in spec 1's `DocumentVersionsDrawer`. Writes use `useGuardedMutation(...).runMutation(...)`.

## Configuration

No new environment variables. Depends on the OCR configuration of attachments (`OCR_MODEL`, `OM_ATTACHMENT_TEXT_EXTRACTION_*`), queue delay support and `OM_SEARCH_*`.

## Migration & Compatibility

- An additive migration (Data Models). No column removed or renamed; no existing route, event or ACL feature changes meaning.
- New STABLE surfaces: `POST /api/clm/records/import` and `…/text-sync`; the `needsReview` and `source` list parameters, the wider reach of the spec 1 `search` parameter, and the new response fields; action `confirm_import`; `source` values `manual` and `import`; version `origin = 'import'`; text status codes and reasons; queue `clm-version-text`; search entity registrations for `clm:contract_record_counterparty` and `clm:contract_document_version`; the P4 registry key `clm.textExtraction`, adapter key `attachments` and the exported `ClmTextExtractor` type; i18n key `clm.search.textDepthHint`.
- Existing installations: versions stored earlier are queued by the upgrade action `clm.versions.requestTextBackfill` and can also be retried one by one (E4); the action is a STABLE surface. Building tokens for existing counterparty rows uses the existing `search` reindex command; both are noted in the implementation PR's fragment under `upgrade-notes/unreleased/` (`UPGRADE_NOTES.md` → Adding Upgrade Notes in a PR).

## Implementation Plan

Each step leaves the app building with its tests passing; each PR reports the SQL statement count of the routes it adds (spec 1). One implementation PR is planned; if it is split, each PR brings its own additive migration (spec 0, Phasing).

1. Migration, entity columns, encryption entry. Test: `yarn db:generate` clean; existing rows get the defaults; the `origin` and `source` checks accept the new values.
2. P4 port, registry and the `attachments` adapter. Test: registry survives a second module instance; adapter units for each extraction status, windowed read, cap, denied principal; `module-decoupling.test.ts` without the structure service.
3. Extraction requests in document commands and `sign`, worker, `clm.version.sync_text`, text-sync route, drawer status. Upgrade action (E4). Test: worker units (backoff, `unsupported_delay`, missing adapter, copied `ready` text, `processing` and `partial` mapping, read stops at `charCount`); TC-CLM-030, TC-CLM-031.
4. `search.ts` entries for counterparties and version text; the two new sources of the list `search`. Test: `filterResults` units (each kind with and without its feature, no `clm.view`, wildcard, unknown kind, other organization); TC-CLM-032, TC-CLM-033.
5. `clm.record.import` (draft) and route. Test: TC-CLM-034.
6. Signed import (E10), `confirm_import`, `isUnderReview` in the G8 lock function, the E13 marker and the amendment refusal. Test: TC-CLM-035.
7. Import page, list and workspace extensions, i18n. Test: TC-CLM-036.

### Integration tests (Playwright, `packages/clm/src/modules/clm/__integration__/`)

Self-contained as in spec 1. Phase 4 owns TC-CLM-030 to TC-CLM-036.

| Id | Covers |
|----|--------|
| TC-CLM-030 | Text sync: a text PDF version reaches `ready`; an unsupported type `unavailable`; an uploaded signed copy is extracted; a signed copy on a `ready` version's `store_ref` is `ready` at once with no new request; retry on a signed document of a `closed` record works without a lock header; retry on `ready` 409; `textRequestedAt` set and retry hidden for 10 minutes. |
| TC-CLM-031 | Versions from before the migration are `pending` with no request; the upgrade action queues them and a second run queues nothing new; one can be retried by hand; a voided version (phase 3 correction) is not found by its text; `search_text` absent from every response. |
| TC-CLM-032 | `GET /api/clm/records?search=` over the new sources: words only in version 1 after version 2 was uploaded; a word beyond `OM_SEARCH_MAX_FIELD_CHARS` not found; counterparty names per kind feature (company only, all three, none, `customers.*` wildcard); without `clm.view` 403; a record found only by version text not found after delete, found after undo; no cross-organization hits on text or names. |
| TC-CLM-033 | Global search: a `clm.view`-only caller finds nothing by company name; with `customers.companies.view` a counterparty hit opens the record and the person name finds nothing; a version-text hit opens the record; without `clm.view` nothing at all. |
| TC-CLM-034 | Draft import: PDF and DOCX create `draft` records with `source = 'import'`, `needsReview`, `legacyUnreviewed` false, the batch type, the default entity, a primary package document and version 1 `origin = 'import'`, not signed; missing or inactive type 422; inactive entity 422; undo removes record, document and version. |
| TC-CLM-035 | Signed import: without `clm.sign` 403; without `signedOn` 422 `signedOnRequired`; DOCX 422; no dates → `active`, future Effective Date → `awaiting_effective_date`, past Expiration Date → `expired`, each with a signed primary and a signed-copy version 1 with snapshot; no company still succeeds and lists it under review; a `clm.sign` holder moving the Expiration Date into the past re-evaluates to `expired` with "Edited during import review" in History, a `clm.manage`-only holder gets 403; creating an amendment while under review 409 `reviewRequired`; `confirm_import` (listed in `allowedActions`) clears the flag and its undo restores it; after confirming, a `PUT` of the value 409 `amendmentRequired` and an amendment can be created; a second `confirm_import` 409. |
| TC-CLM-036 | UI: batch with the record type required, one file marked signed, per-file state badges, a failed file retried; the "Needs review" filter lists the imports; "Confirm import" from the workspace; search box finds an import by a word of its text once `ready`. |

## Edge Cases & Failure Scenarios

| Scenario | What the user sees |
|----------|-------------------|
| Scanned PDF, no OCR configured | `unavailable` (`no_text_layer_ocr_disabled`); still found by number, title, description (spec 1) and counterparty names. |
| Extraction stuck or driver without delays | `pending`, then `failed` (`timeout`) or retry after 10 minutes. |
| Encrypted PDF | `unavailable` (`encrypted_pdf`); downloadable. |
| Uploader loses access before sync | `failed` (`not_readable`); a retry runs as the current user. |
| Very large file | Text capped at 500,000 characters, `ready` with `truncated`. |
| Words beyond the indexed start | Not found; box and drawer say so (E6). |
| Sync while a user edits | No conflict: sync never bumps the record's `updated_at`. |
| Signed import with a past Expiration Date | Lands `expired`; closing it is a separate action. |
| Signed import without legal entity or counterparty | Imported; snapshot parts null; listed under "Needs review". |
| A DOCX marked signed | 422; the page suggests the signed PDF or scan. |
| One file of a batch fails | Its card shows the error and retry; others unaffected. |
| Store without a P4 adapter (later P1 adapter) | `unavailable` (`extraction_unavailable`); search on number, title, description and counterparty names works. |

## Risks & Impact Review

| Risk | Severity | Mitigation | Residual |
|------|----------|------------|----------|
| Contract text visible beyond record viewers | High | Tokens only (hashes); `aclFeatures` on every entity; counterparty names only through the gated entity with `filterResults`; list search names only visible kinds; `search_text` never returned; TC-CLM-032, 033 | Organization-wide visibility for `clm.view` (spec 1 A6); `filterResults` can shorten a global search page |
| Signed import recorded without real evidence | High | `clm.sign` required, the file itself becomes the signed copy, PDF or image only, `signedOn` required, nothing else sets a signature (E10) | An importer can still upload a wrong file; review notice and immediate undo |
| Wrong dates or parties on signed imports | Medium | `needs_review` with missing items; edits by signers re-evaluate state, marked in History (E13) | The snapshot keeps what the importer chose |
| Import review used to bypass phase 3 locks | Medium | Only until `confirm_import`; terms only by `clm.sign` holders, every change marked in History (E13); the signed copy and snapshot never change | A signer can change terms of an unconfirmed import |
| Text never becomes searchable | Medium | Visible status, retry, bounded backoff | Imports during a worker outage need a retry each |
| OCR cost on bulk imports | Low | Existing attachments OCR limits; one file per request | |

Tenant isolation: the worker carries scope in its payload and acts as a real user; tokens are scoped by tenant and organization. Rollback: disable the module; columns remain.

## Final Compliance Report — 2026-12-08

Reviewed: root `AGENTS.md`, `packages/core/AGENTS.md`, `packages/core/src/modules/attachments/AGENTS.md`, `packages/search/AGENTS.md`, `packages/queue/AGENTS.md`, `.ai/specs/AGENTS.md`, `.ai/qa/AGENTS.md`, `BACKWARD_COMPATIBILITY.md`. Names checked in code: `attachmentDocumentStructureService` (`requestExtraction`, `getStats`, `getNormalizedText`), `buildAttachmentAccessAuth`, `findEntityIdsBySearchTokensAcrossSources`, `DEFAULT_SEARCH_MAX_FIELD_CHARS`, `aclFeaturesMode`, `filterResults`, `readUploadForm`, `unsupported_delay`.

| Rule | Status |
|------|--------|
| Tenant and organization scoping (worker, lookups, import) | Compliant |
| Writes through commands, side effects after commit | Compliant (worker writes through `clm.version.sync_text`) |
| Soft-optional peers via `tryResolve`; core depends on ports only | Compliant (P4) |
| No encrypted fields in `buildSource`; `aclFeatures` on search entities | Compliant |
| Idempotent workers; `reportError` in recording catches | Compliant |
| No one-off upgrade commands | Compliant (E4) |
| Additive migration only; new surfaces listed | Compliant |
| Integration tests ship with the feature | Compliant (TC-CLM-030 to 036) |

Verdict: ready for implementation after specs 1, 2 and 3. E16 is a default.

## Changelog

### 2026-12-08
- Initial specification of phase 4: P4 text extraction port with the `attachments` adapter, text sync worker and upgrade action for existing versions, draft and signed import with `needs_review` and `confirm_import`, `isUnderReview` in the spec 3 lock function, the spec 1 list and global token search extended to counterparty names and version text.
