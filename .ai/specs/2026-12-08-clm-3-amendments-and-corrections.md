# CLM 3: Amendments and Corrections

> **Status:** Draft. Phase 3 of [`2026-12-08-clm-0-contract-repository-roadmap.md`](2026-12-08-clm-0-contract-repository-roadmap.md) (spec 0), which owns the boundary, ports, ADRs and frozen identifiers.
> **Package:** `@open-mercato/clm` · module id `clm`
> **Depends on:** [`2026-12-08-clm-1-contract-repository.md`](2026-12-08-clm-1-contract-repository.md) (spec 1) and [`2026-12-08-clm-2-lifecycle-and-signature.md`](2026-12-08-clm-2-lifecycle-and-signature.md) (spec 2).
> **Ports:** uses P1 (amendment documents, corrected versions) and P3 (amendment signature). No new port.
> **Next:** phase 4, import and search (spec 0, Phasing).

## TLDR

**Key Points:**
- After phase 2 a signed contract's terms can be edited in place by a signer, marked in History. This spec proposes (future behavior) the final rule: signed terms change only through an **amendment**, a record of its own with its own documents, review, signature and Effective Date, whose changes reach the parent on that date. Data recorded wrongly is fixed by an admin **Data Correction** with a reason; a wrong file on a signed document by an admin **document correction**.
- Three amendment kinds: `change` (value, Expiration Date, notice period), `termination` (its Termination Letter ends the parent on its Effective Date, new state `terminated`), and `extension` (records the use of an extension option, confirmed instead of signed).
- Applied amendments are evidence: never deleted, only voided by an admin with a reason.
- **Copy Record** speeds up a new draft from an existing one.

**Scope:** amendments and their lifecycle, apply by date, system cancellation, void; edit locks after signature (replacing the phase 2 interim rule C9); Data Correction; document correction; Copy Record; the Amendments tab and dialogs; new states `terminated` and `applied`; this phase's own migration.

**Out of scope:** import and search on version text and counterparty names (phase 4); approvals, renewals and obligations (spec 0, Spec Breakdown); bulk corrections.

## Resolved assumptions

Shared decisions are in spec 1, spec 2 (C1 to C16) and spec 0. G-numbers are this phase's own; each is marked **Confirmed** or **Default**.

| # | Question | Answer | Rationale |
|---|----------|--------|-----------|
| G1 | What is an amendment? | A Contract Record with `relation_type = 'amendment'`, `parent_record_id` pointing at a signed main record, and `amendment_kind` `change`, `termination` or `extension`. Own record number (same sequence), owner, documents, lifecycle and Effective Date. Amendments are never parents and cannot be copied. **Confirmed.** | A related record reuses documents, versions, lifecycle and signature without a second model. |
| G2 | Amendable fields | `value` (amount and currency together), `expiration_date`, `notice_period_value`, `notice_period_unit`. On a `change` they hold the proposed values; on a `termination` they stay the parent's and are read-only, its only change is the Termination Date (its own Effective Date); on an `extension` only `expiration_date` is editable and must be later than the parent's. Counterparty, deal, legal entity, record type and the parent's Effective Date never change through an amendment. Other fields: `409 clm.errors.amendmentFieldLocked`. **Default** (field list). | The amendable list is the commercial terms; later it becomes per-type configuration. |
| G3 | Open-amendment rules | An amendment is **open** until `applied`, `cancelled` or deleted, and **unsigned** while `draft`, `in_review` or `in_signature` (an extension: until confirmed). An `extension` counts as a `change`. A parent has at most one open `change` or `extension`, one open `termination`, and one unsigned amendment of any kind (`409 clm.errors.amendmentInProgress`); three partial unique indexes back this. So a change can be started and signed while a signed termination waits. The parent carries `in_amendment` while any amendment is open; every command that closes one recomputes it. **Confirmed.** | No two changes race for one field; negotiation stays on one document. |
| G4 | Creating | `POST /api/clm/records/:id/amendments` `{ kind }` on a main record in `awaiting_effective_date`, `active` or `expired` (`termination`: `awaiting_effective_date` or `active`; `extension`: only with an Expiration Date, else `409 clm.errors.extensionNotApplicable`). A parent in another state, an amendment as parent, or a termination on an `expired` parent: `409 clm.errors.amendmentNotAllowed`. Creates a `draft` seeded with the parent's type, links, legal entity and amendable values, empty Effective Date, owner = caller, title "Amendment to / Termination of / Extension of {parent number}". While unsigned, a change of the parent's links or legal entity (by `PUT` or correction) is written to it in the same transaction; once signed or confirmed it keeps what was signed. Undoable while an untouched `draft`. **Default.** | The user changes only what the amendment is about. |
| G5 | Lifecycle | The spec 2 table up to signature, through the same P3 service. After signature an amendment goes to `awaiting_effective_date` when its Effective Date is after today, otherwise it is applied in the same transaction and becomes `applied`; no Effective Date means applied at signature. `close` is not offered. An `extension` replaces `send_to_signature`, `return_to_review` and `record_signature` by `confirm_extension` (`clm.manage`): Expiration Date set and later than the parent's (`422 clm.errors.extensionNotLater`), parent accepts; documents optional (an Extension Letter as a non-package document); not undoable. **Confirmed** (extension without signature). | An amendment is a contract with a narrower life; an extension option is exercised by notice, so nothing is signed. |
| G6 | Applying | `clm.record.amendment_apply` (at signature or by the date job, `auth: null`) locks parent and amendment, then checks the parent accepts: `change`/`extension` need `awaiting_effective_date`, `active` or `expired`; `termination` needs `awaiting_effective_date` or `active`. **Accepts:** `change` writes each amendable field that differs (value compared with `moneyEquals`), `extension` writes `expiration_date`, `termination` sets the parent's `termination_date`; the parent is re-evaluated with `deriveDateState`; `applied_changes` (`{ field: { from, to } }`) and `applied_at` are stored; the audit entry names the amendment and shows in both Histories. **Does not accept:** the system cancels it (`cancel_reason = 'parent_not_accepting'`), one audit entry in both Histories, no error. **Technical failure** in the job: the amendment keeps waiting, `reportError`, the parent shows `applyFailed` from the day after, the next run retries; on the signature path a failure rolls back the whole signature. **Confirmed** (system cancellation). | The parent changes only on the date and always names its source. |
| G7 | Termination | A `termination` needs its Effective Date (the Termination Date) before `send_to_signature` and `record_signature` (`422 clm.errors.terminationDateRequired`), not after the parent's Expiration Date (`422 clm.errors.terminationAfterExpiration`). Applied, the parent becomes `terminated`; while it waits the parent shows "Terminates on {date}" (`pendingTermination`). A signed termination is not withdrawn; deleting the waiting amendment (`clm.delete`, undoable) is the way out. Same-day: the job applies terminations before changes; a change dated on or after the Termination Date is cancelled by the system. **Confirmed.** | The Termination Letter is signed evidence with its own date. |
| G8 | Edit locks after signature | Replace the phase 2 interim rule C9. Signed = state in `SIGNED_STATES` (`awaiting_effective_date`, `active`, `expired`, `terminated`, `closed`, `applied`). (1) Signed main record: amendable fields only through an amendment (`409 clm.errors.amendmentRequired`); Effective Date locked (`409 clm.errors.effectiveDateLocked`); record type locked (`409 clm.errors.recordTypeLocked`). (2) Signed or confirmed amendment: amendable fields and Effective Date frozen (`409 clm.errors.amendmentSigned`). (3) `closed` and `applied`: only title and description (`409 clm.errors.recordReadOnly`); `cancelled` read-only. Links and legal entity of signed main records stay editable until `closed`, still only by `clm.sign` holders as in C9; the owner changes through handover. The terms freeze in `in_signature` (C9) stays. All rules live in one lock function in `lib/process-flow.ts`, used by `clm.record.update` and the document write rules. **Confirmed.** | The signed document is the evidence; a new term is a new agreement; a wrong value is a correction. |
| G10 | Data Correction | `POST /api/clm/records/:id/correct` (`clm.correct`, admin by default, assignable), partial fields plus a mandatory reason (1 to 2,000 characters, `422 clm.errors.correctionReasonRequired`). Signed main record: every metadata field, including value, dates, record type, links, legal entity, and the Termination Date of a `terminated` or `closed` record. Amendment in `awaiting_effective_date` or `applied`: only title, description, record type (`422 clm.errors.correctionFieldNotAllowed`); never re-applies to the parent. Unsigned and `cancelled` records: `409 clm.errors.correctionNotAllowed`. Same validation as update without the G8 locks; state re-evaluated; nothing equal to stored values: `422 clm.errors.correctionNoChanges`; undoable; History shows the reason and each field's before and after. The signature snapshot is never rewritten. **Confirmed.** | A typo is not a new agreement; a separate, justified, assignable action keeps corrections rare and visible. |
| G11 | Document correction | `POST …/documents/:docId/versions/:versionId/replace` (`clm.correct`), file plus mandatory reason. Only on documents with `signature_status = 'signed'` and a live, non-voided version (`409 clm.errors.documentCorrectionNotAllowed`); every state except `cancelled`. The wrong version stays with `voided_at`, `voided_by_user_id`, `void_reason`, `replaced_by_version_id`; the new version (`origin = 'correction'`) becomes current when the wrong one was, and the signed copy (snapshot copied unchanged) when the wrong one was. State, signature data and amendments untouched. Undoable while the record lock matches: soft-deletes the new version first, then clears the void columns. **Confirmed.** | A scanning mistake must not force delete and re-create; the wrong file stays visible with its reason. |
| G12 | Void | An applied amendment cannot be deleted (`409 clm.errors.appliedAmendmentNotDeletable`), nor a main record with one (`409 clm.errors.recordHasAppliedAmendments`); this narrows C16. `POST /api/clm/records/:id/void` (`clm.correct`, reason) sets `voided_at`, `voided_by_user_id`, `void_reason`; state stays `applied`, `applied_changes` and documents stay, the parent is untouched (a Data Correction fixes it). Second void: `409 clm.errors.amendmentAlreadyVoided`. Undoable while both locks match. **Confirmed** (void instead of delete). | Applied changes did reach the parent; void records an admin judgement next to that fact. |
| G13 | Copy Record | `POST /api/clm/records/:id/copy` (`clm.manage`) from any state of a main record (`422 clm.errors.copyNotAllowed` on amendments): new `draft` with a new number, metadata, links, type, value, dates, notice period, legal entity (default when the source's is inactive), owner = caller. Not carried: documents, signatures, state, termination, closure, history, amendment columns. The audit entry records the source id; no lineage column. A draft's terms are editable and checked by the completeness guard, so copied dates are verified before signature. **Confirmed.** | Copy only speeds up typing; it is neither a revision nor an amendment. |
| G14 | Undo | Undoable: amendment create (untouched draft), the spec 2 manual moves on amendments, `cancel` and delete of an amendment (both also require the parent's lock and that the restored amendment still fits G3, otherwise `409 clm.errors.amendmentInProgress`), void, Data Correction, document correction, copy. Not undoable: `confirm_extension`, apply, system cancellation, signature of an amendment outside the spec 2 immediate window. | Facts after signature are not rewritten silently. |
| G15 | Amendments in search | The records list `search` (spec 1 A42) follows the list's `relationType` filter (main records by default); global search also returns amendments through the same `clm:contract_record` entry, `formatResult` labelled "Amendment to {number}" with the parent's number. **Default.** | Users look for the contract; the amendment is one click away. |

## Problem Statement

1. Signed terms edited in place lose what changed, when and under which signed document.
2. Terminations and extensions are not recorded, so the end date shown is wrong.
3. A typo in a signed record and a wrong scanned file have no proper fix.
4. Starting a similar contract means typing everything again.

## Proposed Solution

```mermaid
stateDiagram-v2
  [*] --> draft: create amendment (parent gets in_amendment)
  draft --> in_review: start_review
  in_review --> draft: return_to_draft
  in_review --> in_signature: send_to_signature (not extension)
  in_signature --> in_review: return_to_review
  draft --> signed_check: record_signature / confirm_extension
  in_review --> signed_check: record_signature / confirm_extension
  in_signature --> signed_check: record_signature
  state signed_check <<choice>>
  signed_check --> awaiting_effective_date: Effective Date in future
  signed_check --> applied: otherwise (applied at once)
  awaiting_effective_date --> applied: date reached (system)
  awaiting_effective_date --> cancelled: parent no longer accepts (system)
  draft --> cancelled: cancel
  in_review --> cancelled: cancel
  in_signature --> cancelled: cancel
  applied --> [*]
  cancelled --> [*]
```

Takeaway: an amendment is negotiated and signed like a contract; its only job after signature is to change its parent on its date, or to end cleanly when the parent can no longer take it.

Main records gain `terminated`: `awaiting_effective_date` and `active` → `terminated` when a termination applies; `terminated` → `closed` by `close`. `deriveDateState` gains a first branch: `termination_date` on or before today → `terminated` (from `active` and `awaiting_effective_date` only). `terminated`, `closed` and `cancelled` are never derived from dates alone.

### Transition table additions (`lib/process-flow.ts`)

| Action | From | To | Feature | Guard | Undo | Actor |
|--------|------|----|---------|-------|------|-------|
| `confirm_extension` | extension in `draft`, `in_review` | `awaiting_effective_date` or `applied` | `clm.manage` | G5 | no | user |
| `close` (extended) | main record in `awaiting_effective_date`, `active`, `expired`, `terminated` | `closed` | `clm.manage` | as spec 2 | no | user |
| `apply_amendment` | amendment in `awaiting_effective_date` | `applied`, or `cancelled` (G6) | none | Effective Date reached | no | system |

`send_to_signature`, `return_to_review` and `record_signature` are not offered on extensions (`409 clm.errors.invalidTransition`). `close` and `apply_dates` are main-record only. The completeness guard (C10) adds, on amendments: the parent still accepts it (`422 clm.errors.parentNotAccepting`) and a termination has its date (G7). `PROCESS_FLOW_VERSION` is raised.

### Alternatives considered

| Alternative | Why rejected |
|-------------|--------------|
| Edit signed terms plus attach an amendment document | No record of what changed under which document (spec 2 Problem 3). |
| Termination as a direct action on the record | The Termination Letter needs its own document, review and signature (G7). |
| Amendments as a separate entity | Duplicates documents, versions, lifecycle and signature. |
| A `voided` state | Would have to be excluded from every open-amendment index and state group (G12). |
| Corrections through amendments | Invents legal history for a typo (G10). |
| Keep the phase 2 signer edit rule | Signers could still rewrite terms without a document (G8). |

## Architecture

All code stays inside `@open-mercato/clm`. New commands: `clm.record.amendment_create`, `clm.record.amendment_confirm_extension`, `clm.record.amendment_apply` (system), `clm.record.amendment_void`, `clm.record.correct`, `clm.record.copy`, `clm.document.correct_version`. Extended: `clm.record.update` (G8 locks, link propagation to unsigned amendments), `clm.record.transition` (hands `confirm_extension` over, recomputes `in_amendment` on `cancel`), `clm.record.sign` (amendments apply inside the sign transaction), `clm.record.delete` (G12 refusals; deletes a parent's non-applied amendments with it and restores exactly those on undo), `clm.record.apply_date_state` (termination branch). `lib/process-flow.ts` also exports the open-amendment predicates and the G8 lock function.

**Date job** (spec 2 worker, same schedule and queue): first amendments due today (terminations first, then changes and extensions, each through `clm.record.amendment_apply`), then main records through `apply_date_state`. An extension applied on the parent's expiry day therefore keeps it `active`. The main-record pass, the save re-evaluation in `clm.record.update` and `stateSyncPending` are restricted to `relation_type = 'main'`, so a waiting amendment is never moved by `deriveDateState`.

**Search (spec 1 A42, G15):** `relation_type`, `amendment_kind` and `cancel_reason` join `fieldPolicy.enumFields` of the `clm:contract_record` entry. `void_reason` and `applied_changes` are encrypted, so the query index tokenizes them and global search matches a record by them for `clm.view` holders; the list `search` stays limited to its three fields.

**Events** (declared here, frozen on release; an amendment is a `clm:contract_record`, so its events use the `record` entity): `clm.record.amendment_created`, `clm.record.amendment_applied` (changed field names), `clm.record.amendment_cancelled` (with `reason`), `clm.record.amendment_voided`, `clm.record.corrected` (changed field names), `clm.document.version_corrected`. Payloads carry ids and scope only.

## Data Models

This phase's columns only, additively (spec 0 ADR-7), in the migration of its implementation PR (Implementation Plan), with snapshot and encryption backfill.

| Table | Added columns | Constraints and indexes |
|-------|---------------|-------------------------|
| `clm_records` | `relation_type` varchar(20) not null default `main`; `parent_record_id` uuid null; `amendment_kind` varchar(20) null; `in_amendment` boolean default false; `termination_date` date null; `applied_at` timestamptz null; `applied_changes` jsonb null (encrypted, fixed zod shape); `cancel_reason` varchar(40) null; `voided_at` timestamptz null; `voided_by_user_id` uuid null; `void_reason` text null (encrypted) | State check widened with `terminated`, `applied`. Checks: `relation_type in ('main','amendment')`; `(relation_type = 'amendment') = (parent_record_id is not null and amendment_kind is not null)`; `amendment_kind in ('change','termination','extension')`; `state <> 'applied' or relation_type = 'amendment'`; `state <> 'terminated' or relation_type = 'main'`; `voided_at is null or state = 'applied'`; `relation_type = 'main' or state in ('draft','in_review','in_signature','awaiting_effective_date','applied','cancelled')`. `in_amendment` not null. Index `(parent_record_id, deleted_at)`. Partial unique on `parent_record_id` where `relation_type = 'amendment' and deleted_at is null and state not in ('applied','cancelled')`: one for `amendment_kind in ('change','extension')`, one for `'termination'`, one for `state in ('draft','in_review','in_signature')` (G3). |
| `clm_document_versions` | `voided_at` timestamptz null; `voided_by_user_id` uuid null; `void_reason` text null (encrypted); `replaced_by_version_id` uuid null | `origin` check widened with `correction`; signed-copy partial unique index narrowed to `where is_signed_copy and deleted_at is null and voided_at is null`. |

Existing rows get `relation_type = 'main'`; nothing else is backfilled. Phase 2 History entries marked "Edited after signature" stay as they are.

## API Contracts

Conventions as in spec 1 and 2; out-of-scope ids answer 404; every write takes the record's lock header (void and correction on amendments: the amendment's).

| Route | Feature | Notes |
|-------|---------|-------|
| `POST /api/clm/records/:id/amendments` | `clm.manage` | `{ kind }` (G4). Response `{ id, recordNumber, updatedAt, parentUpdatedAt }`. |
| `GET /api/clm/records` (extended) | `clm.view` | Default lists main records only; `relationType=amendment` and `parentRecordId` filters, also applied to `search` (G15). Items add `relationType`, `amendmentKind`, `inAmendment`, `terminationDate`, `pendingTermination`, `applyFailed`, `deletable`. Detail adds `openAmendments` (main), `parent`, `voided`, `proposedChanges` (before apply: differing amendable fields, or only `expirationDate` / `terminationDate` by kind; after: `applied_changes`; value as `MoneyInput`), and `allowedActions` gains `create_amendment`, `create_termination`, `create_extension`, `confirm_extension`, `correct`, `void`, `copy`. Grouped queries per page, no N+1. |
| `POST /api/clm/records/:id/transition` (extended) | `clm.manage` | Adds `confirm_extension`; response adds `applied` and `parentUpdatedAt` for it. |
| `POST /api/clm/records/:id/sign` (extended) | `clm.sign` | Works on `change` and `termination` amendments; response adds `applied`. |
| `POST /api/clm/records/:id/correct` | `clm.correct` | `{ reason, …fields }` (G10). Response `{ changedFields, state, updatedAt }`. |
| `POST /api/clm/records/:id/void` | `clm.correct` | `{ reason }` (G12). Response `{ id, voidedAt, updatedAt, parentUpdatedAt }`. |
| `POST /api/clm/records/:id/copy` | `clm.manage` | No body. Response `{ id, recordNumber }`. |
| `POST /api/clm/records/:id/documents/:docId/versions/:versionId/replace` | `clm.correct` | Multipart `file`, `reason`, `note?` (G11); upload limits and `503 attachmentGuardUnavailable` as spec 1. Response `201 { versionId, versionNumber, replacedVersionId, isSignedCopy, updatedAt }`. |
| `GET …/versions` (extended) | `clm.view` | Items add `voided` (`{ at, byName, reason, replacedByVersionId }`). |

**Error keys** (`clm.errors.*`), all new: `amendmentRequired`, `effectiveDateLocked`, `recordTypeLocked`, `amendmentSigned`, `amendmentFieldLocked`, `amendmentInProgress`, `extensionNotApplicable`, `extensionNotLater`, `terminationDateRequired`, `terminationAfterExpiration`, `parentNotAccepting` (409/422 as stated above); `correctionReasonRequired`, `correctionNoChanges`, `correctionFieldNotAllowed` (422); `amendmentNotAllowed`, `correctionNotAllowed`, `documentCorrectionNotAllowed`, `appliedAmendmentNotDeletable`, `recordHasAppliedAmendments`, `amendmentAlreadyVoided` (409); `copyNotAllowed` (422).

## Internationalization (i18n)

Adds under `clm.*` in all locales: states `terminated`, `applied`; amendment kinds; action labels (`create_amendment`, `create_termination`, `create_extension`, `confirm_extension`, `correct`, `void`, `replace_version`, `copy`); the extension, void, correction and version-correction dialog texts; banners and the global search label "Amendment to {number}", "Termination of {number}", "Applied to {number} on {date}", "Not applied: {number} no longer accepts this change"; chips "Terminates on {date}", "In amendment", "Amendment could not be applied", "Voided"; History labels "From amendment {number}", "Correction: {reason}", "Voided: {reason}", "Version {number} replaced: {reason}"; copy texts (carried / not carried); the error keys above.

## UI/UX

Design-system rules as in spec 1 and 2; `terminated` and `applied` use neutral `StatusBadge`, "Voided" a neutral chip, "Amendment could not be applied" an error chip.

- **Workspace header**: "In amendment" chip linking to open amendments, "Terminates on {date}", "Amendment could not be applied"; on amendments a banner naming the parent and, after apply, what changed. Actions from `allowedActions`.
- **Details tab**: amendable fields on signed main records are read-only with a "Start amendment" link; "Correct data" for `clm.correct` holders opens `DataCorrectionDialog` (changed fields only, mandatory reason).
- **Amendments tab** (main records): kind, number, state, Effective Date, proposed or applied changes, "Voided" chip and reason.
- **Versions drawer**: "Replace version" on signed documents for `clm.correct` holders (`VersionCorrectionDialog`); voided versions keep a chip, the reason and a link to the replacement, and stay downloadable.
- **Dialogs**: `StartAmendmentDialog` (kind, help per kind), `ConfirmExtensionDialog`, `VoidAmendmentDialog`, `CopyRecordDialog` (what is carried); all with `Cmd/Ctrl+Enter` and `Escape`, writes through `useGuardedMutation` with the lock header and `surfaceRecordConflict`. Each island under 300 lines.
- **Records list and CRM tab**: amendments hidden by default; `terminated` in the Ended group; chips as in the header.

## Configuration

No new environment variables. ACL `clm.correct` (frozen in spec 0) is granted to `admin` through `clm.*`.

## Migration & Compatibility

- An additive migration; existing rows become `relation_type = 'main'`. The widened check constraints accept every existing row.
- The phase 2 interim edit rule C9 is withdrawn for signed terms: a `clm.sign` holder who could edit the value after signature gets `409 amendmentRequired` from this phase on. This is a deliberate, documented behaviour change noted in the implementation PR's fragment under `upgrade-notes/unreleased/` (`UPGRADE_NOTES.md` → Adding Upgrade Notes in a PR); `yarn mercato auth sync-role-acls` grants `clm.correct`.
- Delete narrows: records with applied amendments can no longer be deleted (G12).
- The migration widens the version `origin` check from (`upload`, `signed_copy`) by `correction`.
- New STABLE surfaces: the amendments, correct, void, copy and replace routes; states `terminated` and `applied`; kinds and `cancel_reason` codes; the event ids above.

## Implementation Plan

Each step leaves the app working with its tests passing. One implementation PR is planned; if it is split, each PR brings its own additive migration (spec 0, Phasing).

1. Migration, entity columns, encryption entries. Test: existing rows valid; `yarn db:generate` clean.
2. `lib/process-flow.ts`: termination branch, amendment rows, predicates, lock function, version bump. Test: unit tests for every action, kind and state, open-amendment combinations, same-day ordering.
3. Data Correction and G8 locks. Test: TC-CLM-018, TC-CLM-019.
4. Amendment create, update propagation, cancel, delete rules. Test: TC-CLM-020.
5. Sign and apply of `change` amendments, `applied_changes`. Test: TC-CLM-021.
6. Termination. Test: TC-CLM-022.
7. Extension. Test: TC-CLM-023.
8. Date job extension. Test: worker unit tests with an injected clock (apply on date, terminations first, a change after the Termination Date cancelled, parent closed before the date, technical failure and retry with `applyFailed`, idempotency); TC-CLM-024.
9. Void and delete refusals. Test: TC-CLM-025.
10. Document correction. Test: TC-CLM-026.
11. Copy Record. Test: TC-CLM-027.
12. Workspace, tabs, dialogs, list and CRM tab, i18n. Test: TC-CLM-028, TC-CLM-029.

### Integration tests (Playwright, `packages/clm/src/modules/clm/__integration__/`)

Self-contained as in spec 1. Phase 3 owns TC-CLM-018 to TC-CLM-029. Fixtures that need a signed record sign it through the API in setup.

| Id | Covers |
|----|--------|
| TC-CLM-018 | Locks: on a signed active record `PUT` of value, Expiration Date or notice period 409 `amendmentRequired`, Effective Date 409 `effectiveDateLocked`, record type 409 `recordTypeLocked`, title and description 200; `closed` only title and description. |
| TC-CLM-019 | Data Correction: employee 403; no reason 422; admin with several fields 200 with `changedFields`, History with reason and before/after, `clm.record.corrected`; a future Effective Date moves the state; equal values 422; `draft` or `cancelled` 409; stale lock 409; another organization 404; undo. |
| TC-CLM-020 | Create: draft with new number and parent's values, parent `inAmendment`; second change or termination while unsigned 409 `amendmentInProgress`; on a `draft` parent or on an amendment 409 `amendmentNotAllowed`; link change on parent propagates to the unsigned amendment and undo restores both; amendment field locks 409; cancel clears the flag; undo of create; list hides amendments, `parentRecordId` lists them, list `search` by the amendment's title finds it only with `relationType=amendment` and global search shows it as "Amendment to {number}"; deleting a parent deletes its non-applied amendments and undo restores exactly those. |
| TC-CLM-021 | Change applied: signed with a past Effective Date → `applied`, parent's new value and Expiration Date, `applied_changes`, both Histories; future date waits and its terms are frozen 409 `amendmentSigned`; a change extending an expired parent's Expiration Date brings it back to `active`; a Data Correction on the applied amendment: title 200, value 422 `correctionFieldNotAllowed`, parent unchanged. |
| TC-CLM-022 | Termination: missing date 422; date after Expiration Date 422; signed today → parent `terminated`; future → `pendingTermination`, a change can be created and applied next to it; deleting the waiting termination clears it; on an `expired` parent 409 `amendmentNotAllowed`; `close` from `terminated`. |
| TC-CLM-023 | Extension: no Expiration Date 409; only Expiration Date editable; `send_to_signature` and sign 409; not later 422; without `clm.manage` 403; confirmed with a past date applies at once and an `expired` parent becomes `active`, future date waits; Extension Letter as a non-package document. |
| TC-CLM-024 | Date job: triggering the schedule with no due amendments changes nothing; `stateSyncPending` and `applyFailed` false on current fixtures; a title edit on a waiting amendment leaves it `awaiting_effective_date`. |
| TC-CLM-025 | Void and delete: applied amendment delete 409 for admin and for a `clm.delete`-only role, 403 for employee; parent delete 409; void by employee 403, without reason 422, on a non-applied amendment 409, by admin 200 with documents still downloadable and parent unchanged; second void 409; undo. |
| TC-CLM-026 | Document correction: employee 403; no reason 422; unsigned document 409; admin with a PDF 201, new version is current and signed copy with the same snapshot, replaced version voided and downloadable; state unchanged; replacing a voided version 409; stale lock 409; undo. |
| TC-CLM-027 | Copy: from an active record a new `draft` with new number and carried fields, no documents; inactive legal entity replaced by the default; on an amendment 422; undo. |
| TC-CLM-028 | UI amendment: "Start amendment" from the read-only value, change it, upload the Amending Agreement, sign, see the parent's new value, the Amendments tab row and "From amendment" in History; start a termination with a future date and see "Terminates on". |
| TC-CLM-029 | UI corrections: admin "Correct data" with two fields and a reason; "Replace version" in the drawer with the "Voided" chip; employee sees neither action. |

## Edge Cases & Failure Scenarios

| Scenario | What the user sees |
|----------|-------------------|
| A second amendment is needed while one is open | Allowed by G3 combinations, otherwise 409 with a link to the open one. |
| Change signed while a termination waits, dated on or after the Termination Date | On that date the termination applies first and the change is cancelled by the system ("Not applied"). |
| Parent closed, terminated, or expired (for a termination) before the amendment's date | System cancellation; the "In amendment" chip disappears. |
| Apply fails technically | The amendment waits, the error is reported, "Amendment could not be applied" shows, the next run retries. |
| Applied amendment entered against the wrong contract | Cannot be deleted; admin voids it and corrects the parent. |
| Extension confirmed with the wrong date | Before its date: delete the waiting extension and start again; after: correction plus void. |
| Typo in a signed value | Data Correction, never an amendment. |
| Wrong scan recorded as signed, after the undo window | Document correction; the wrong file stays as voided. |
| A signer used the phase 2 edit rule before upgrading | The History keeps the "Edited after signature" entries; nothing is rewritten. |
| User edits while the job applies an amendment | Conflict dialog; reload shows the new values. |

## Risks & Impact Review

| Risk | Severity | Mitigation | Residual |
|------|----------|------------|----------|
| Signed document changed | High | Only write on a signed document is the audited, reasoned document correction; the wrong version is never altered; partial unique signed-copy index excludes voided rows | A `clm.correct` holder can replace a signed file, visibly |
| Amendment applied to the wrong parent state | Medium | G3 indexes, locks, apply locks both rows and writes only differing fields, same-day ordering, History names the source | Non-amendable fields can change while an amendment is open, by design |
| Amendment never applied | Medium | Daily retry, `reportError`, `applyFailed` chip; non-accepting parents end in system cancellation | Old terms shown until the job succeeds |
| Applied amendment removed or reverted | High | Delete refused for it and its parent; void keeps everything; corrections of applied amendments limited to title, description, type | A contract with an applied amendment can never be deleted in the product; erasure waits for a retention capability |
| Extension confirmed without authority | Medium | `clm.manage`, later date required, both Histories, frozen after confirmation | No evidence required by the system |
| Behaviour change for signers upgrading from phase 2 | Low | Upgrade-note fragment, error points to "Start amendment" or "Correct data" | Users must learn the new path |

Tenant isolation: every route checks record, parent, document and version in scope; apply locks rows inside the organization carried by the job payload.

## Final Compliance Report — 2026-12-08

Reviewed: root `AGENTS.md`, `packages/core/AGENTS.md`, `packages/core/src/modules/attachments/AGENTS.md`, `packages/queue/AGENTS.md`, `packages/ui/AGENTS.md`, `.ai/specs/AGENTS.md`, `.ai/qa/AGENTS.md`, `BACKWARD_COMPATIBILITY.md`, `packages/shared` money helpers.

| Rule | Status |
|------|--------|
| Optimistic locking on every write, both locks where a parent changes | Compliant |
| Tenant and organization scoping | Compliant |
| Writes through commands with undo where stated; side effects after commit | Compliant |
| Money compared and stored through `Money` and `MoneyColumns` | Compliant |
| Encryption for reasons and `applied_changes` | Compliant |
| Additive migration; behaviour change documented | Compliant |
| Integration tests ship with the feature | Compliant (TC-CLM-018 to 029) |
| DS tokens, dialog keys | Compliant |

Verdict: ready for implementation after spec 2.

## Changelog

### 2026-12-08
- Initial specification of phase 3: amendments (change, termination, extension) applied on their Effective Date, system cancellation, void, final edit locks after signature in place of the phase 2 interim rule C9, Data Correction, document correction, Copy Record, delete narrowed for applied amendments (C16), amendments in list and global search (G15).
