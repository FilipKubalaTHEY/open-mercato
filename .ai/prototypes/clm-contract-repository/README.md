# CLM phases 1 and 2: Contract Repository, lifecycle and signature — interactive backend prototype

A static, pre-implementation prototype of phases 1 and 2 of the `clm` module. It shows the flow and layout for review and anchored comments. **All data is fictitious** (companies, people, users, identifiers). The prototype **does not show that users want this, and it does not show that the spec is ready to implement**. It is a rejectable proposal for how the spec could look on screen.

## Sources

- `.ai/specs/2026-12-08-clm-2-lifecycle-and-signature.md` (phase 2, TC-CLM-012..018)
- `.ai/specs/2026-12-08-clm-1-contract-repository.md` (spec 1, phase 1: UI/UX, API Contracts, error keys, A-numbers, TC-CLM-001..011)
- `.ai/specs/2026-12-08-clm-0-contract-repository-roadmap.md` (spec 0: boundary, phasing, what is not in phase 1)
- `.ai/specs/briefs/2026-12-08-clm-contract-repository.md` (brief)

The decisions taken during the prototype review were applied to spec 1 and spec 0 on 2026-12-11 and updated for Counterparty Profiles on 2026-12-14 (see their Changelogs). The story map below exists only in this README.

## Actors, starting conditions, success outcome

- **Actors:** admin, signer (record signatures and edit signed terms), employee (select profiles), Counterparty Data Team (maintain profiles without contract access), contract editor without profile view, and user without CLM access.
- **Starting conditions (fixtures):** one organization. Seeded record types (NDA, Master Service Agreement, Sales Contract, Other) plus an inactive tenant type (Distribution Agreement). Three of our legal entities: Arcmoor Systems Sp. z o.o. (default), Arcmoor Systems GmbH, and Arcmoor Trading Ltd (inactive). Five local profiles with current, expired and missing screening. Eight contracts CR-000116 to CR-000124. CR-000120 is missing on purpose: numbers can have gaps. CR-000116 is owned by Karol Mich, who has no `clm.view` (former owner, C-9). No contract starts archived. Active currencies are EUR, PLN and USD. The signed-in user is Anna Nowicka (admin).
- **Success outcome of the primary journey:** a contract exists with a CR number, our legal entity, one organization profile (or none), value, dates and owner. Its files sit inside it with numbered versions. Ownership changed hands with a note that History shows. The contract can be found from the list search and from the linked profile. Global contract search is post-MVP (C-4).

## How to open and reset

Open `index.html` directly in a browser, or serve this directory on localhost:

```bash
python3 -m http.server 8899 --bind 127.0.0.1
```

Keep the server attached to the terminal and stop it when you finish. **Reset** in the toolbar, or on screen 13, restores all fixtures and the admin role. State lives only in memory: a page reload also resets it. The only thing kept between reloads is review comments, through the template's comment engine.

Prototype-only controls sit in dashed amber boxes labelled **Test state**: the role selector, Reset, and per-screen switches that simulate server conditions such as a conflict, the upload guard, a file too large, a full storage quota, a missing legal entity or no active record type. Phase 2 adds: the **Today** date (toolbar and screen 13b) with "Hold the daily job"; quick-open buttons for each state on screen 4; "stale request" controls on screens 4 and 4c that send what a stale tab would (to show the server refusals); and a stale-dialog switch on screen 4e. They are not product UI.

## Review

The toolbar supports click-through, presentation and comment modes. In presentation mode Back (button) and Backspace follow the visited-screen history. Comments are not live collaboration. They stay in the browser until a reviewer chooses **Export for repository**, replaces `comments.js` and commits the result. The operation-log format keeps independent replies and deletion tombstones when reviewers merge exports.

## Screen and state map

Screen ids are stable. Comment anchors depend on them.

| Id | Screen | Action | Next state | Refs |
|----|--------|--------|------------|------|
| s1 | Contracts list `/backend/clm/records` | Search, Filters (currency unlocks the value range), sort headers, remove filter chip | List narrowed or reordered; no match shows an empty state | UI/UX Records list, A42, A37, TC-CLM-002/003 |
| s1 | | Value header | Disabled with the hint "Choose a currency to sort by value" until a currency filter is set; then sorts; removing the currency falls back to updated | C-2 |
| s1 | | Owner filter | Eligible users plus every current owner; former owners marked "no access" (CR-000116 · Karol Mich) | C-9 |
| s1 | | Sub-tab Contracts / Archived Contracts | Main list without archived records / only archived records (empty state when none) | C-8 |
| s1 | | Test state: no active legal entity / no active record type | Info banner with settings link above the list (only `clm.settings.manage`), creating still works / New contract disabled with a hint (settings link for admins, "Ask an administrator to enable a contract type" for others) | C-10 |
| s1 | | New contract | s3 | |
| s1 | | Number, title or open icon | s4 for that record | |
| s1 | | Row delete (admin only) | s8 | |
| s1 | | Row checkboxes → Hand over (`clm.manage`, Contracts sub-tab) | Bulk dialog: selected numbers, one owner, one note; each contract gets a History entry, toast with the count; a selected contract already owned by the new owner is named (`ownerUnchanged`). The prototype-only select "Simulate at save" skips the first contract with a chosen reason (changed by someone else, archived meanwhile, already owned by the new owner, no longer available): the others are handed over, a warning alert lists the skipped one with its reason, and a link except for "no longer available" (Q-1). No Undo in the toast (Q-2) | A46 |
| s1 | | Sidebar | Group "Contracts" first: Contracts, Counterparties; Customers and Sales are host groups below; settings section "Contracts" | A45 |
| s2 | 2a first run, 2b no results, 2c no access | Settings link in the info banner (admins only) / New contract / Clear search / — | s10 / s3 / s1 | Edge cases, A27, C-10 |
| s3 | New contract `/backend/clm/records/create` | Create with errors | Inline `dateRangeInvalid`, `currencyInvalid`, `amountPrecision`, then correct and save | A14, A16, A31, A37, TC-CLM-001/006 |
| s3 | | Create valid | Record CR-000125 (next) added; s4 with toast | |
| s3 | | Counterparty | Optional profile, including when preparing an RFP. Required at signature in phase 2. | A16 |
| s4 | Workspace · Details | Save | Saved + History entry; or inline errors; with the conflict test state on, s17. Without profile view the field is read-only and the existing link is kept unchanged | UI/UX Workspace, TC-CLM-003/009, C-1 |
| s4 | | Hand over (next to the Owner field) / Archive / Delete / tabs | s5 / archived (below) / s8 / s6, s7. No Hand over and no History action in the header | C-3, A46 |
| s4 | | Archive (`clm.manage`) | "Archived" badge, Details disabled, no Hand over, upload, rename or remove; record moves to Archived Contracts; History entry | C-8 |
| s4 | | Unarchive (header or alert) | Editable again, back in the main list; History entry | C-8 |
| s4 | | Record whose legal entity was deleted | "Deleted" badge in the header; picker keeps it selected as "(deleted)" and saves it unchanged | C-7 |
| s17 | Conflict dialog (409) | Reload latest / Keep editing (Esc) | s4 with fresh data / s4 with draft | optimistic lock |
| s5 | Hand over dialog | Hand over (Cmd/Ctrl+Enter) | Owner changed, History entry, s4; or `ownerUnchanged` / `ownerInvalid` | TC-CLM-008 |
| s6 | Workspace · Documents | Upload document / New version | s15 | A40, TC-CLM-007 |
| s6 | | Versions | s16 | |
| s6 | | Rename | Modal in s6 | |
| s6 | | Remove | Confirmation naming the document and its version count (Cmd/Ctrl+Enter removes, Esc cancels); then removed with Undo toast | C-8 |
| s6 | | Download | Illustrative toast only | |
| s15 | Upload dialog | Upload (Cmd/Ctrl+Enter) | New document v1, or version N+1, s6; or "File exceeds 25 MB." before sending (Board_pack_full_scan.pdf) / `fileTypeUnsupported` (HEIC/XLSX) / 503 `attachmentGuardUnavailable` / test state "File too large" → 413 `fileTooLarge` / test state "Storage quota exceeded" → 413 `storageQuotaExceeded`. Caption "Max 25 MB" | P1, C-6 |
| s16 | Versions drawer | Download / Upload new version / Close (Esc) | toast / s15 / s6 | A40 |
| s7 | Workspace · History | — | Entries with actor, time, changes, note, config stamp | A17, A38 |
| s8 | Delete dialog | Delete (Cmd/Ctrl+Enter) | s1 with "deleted · Undo"; Undo restores | TC-CLM-001 |
| s9 | Record types list + form | Edit, New, Deactivate/Activate, Delete | Saved (config version +1); duplicate code 409; delete in use 409 with count and Deactivate button; unused delete with Undo | A12, TC-CLM-005 |
| s10 | Legal entities list + form | Set as default, Remove default, Deactivate, Delete, Edit, New | Promote/demote with Undo; Remove default leaves no default, with Undo (create form then preselects no entity); default deactivate 422; default delete blocked ("remove the default or set another entity as default first"); every delete opens a confirmation (in use: contract count and the user's responsibility; unused: plain), Cmd/Ctrl+Enter / Esc, then soft delete with Undo | A30, A32, TC-CLM-004, C-7, A-26, A-27 |
| s11 | Counterparty | Select a profile | Contacts, negotiation representatives, address, email, screening, CRM links (company, person, deal; "Linked …" without CRM view), history and active or archived contracts | A16, A47 |
| s11 | | New counterparty / Edit profile | Manage contacts, screening and optional CRM links (pickers only for kinds the role can view; others kept unchanged). Check possible duplicates on create. | TC-CLM-010, TC-CLM-011 |
| s11 | | Contract link / View all / New contract | s4 / s1 filtered by profile and archive state / s3 prefilled | D5 |
| s12 | Global contract search: post-MVP note | Links to the list search and s14 | s1 / s14. No search palette, no contract hits | C-4 |
| s13 | Test state: roles | Pick role, Reset | All screens re-render for the role. A note explains that columns are Open Mercato roles; customers add their own with CLM features and organizations per role | A27, A16, D7 |
| s18 | Workspace · Contract Package | Move up / Move down, Make primary, Move to Documents, New version, Edit, Remove, Versions, Add document | Reordered (focus kept), primary changed, removed with Undo; frozen notice while In signature, Signed badges and no write actions after signature; Test state · stale document write → `packageFrozen` / `documentSigned` / `packageClosed` / `recordArchived` | Document write rules, C7, C8, TC-CLM-013 |
| s19 | Send for signature | Send (Cmd/Ctrl+Enter), guard links | In signature with Undo; or 422 per unmet item (`counterpartyRequired`, `legalEntityRequired`, `legalEntityUnavailable`, `primaryDocumentRequired`) | C8, C10, TC-CLM-012 |
| s20 | Record signature | Upload / pick a version, Signed on, Note, Record (Cmd/Ctrl+Enter) | Signed copy + snapshot, package Signed, Awaiting / Active / Expired, Undo; or `fileTooLarge` (client), `fileTypeUnsupported`, `packageFrozen` (stale pick), `signedOnInFuture`, 413 `fileTooLarge` / `storageQuotaExceeded`, 503 guard, guard 422s, `invalidTransition`, `recordArchived` | Sign refusal order, C4, C8, C11, C12, TC-CLM-014/016 |
| s21 | Close contract | Reason (2,000), Close (Cmd/Ctrl+Enter) | Closed with reason, Undo | C1, C5, TC-CLM-016 |
| s22 | Cancel contract | Cancel contract (Cmd/Ctrl+Enter), Keep contract (Esc) | Cancelled, read-only, Undo | C1, C5, TC-CLM-016 |
| s23 | Test state: Today and the daily job | Today date, Hold the daily job, Run daily job now | States move by date with a "System" History entry; held job shows "State update pending" | C6, C17, TC-CLM-015, A-29 |
| s14 | Phase boundary | See marker | s1 / s2 / s3 / s4 / s6 / s12 (global contract search, post-MVP) | Spec 1 Out of scope, spec 0 Phasing, C-4, C-11 |

Excluded destinations (not drawn, clicking does nothing): the notifications bell, the topbar avatar menu, the topbar search (host global search; contracts are not indexed in the MVP, C-4), pagination beyond page 1, and the sidebar search. Dashed "Outside this prototype" markers (Import, State filter, From template, Send for signature, Amend, Contract state, Signature status, Per-type fields) are notes, not buttons.

## Story map (derived from spec 1 for this prototype; not an accepted requirement)

Spec 1 has no user stories. This map was derived from its UI/UX, API Contracts, Edge Cases and TC-CLM sections so that the screens can be traced. Nobody has accepted it as a requirement.

### Epic A — Find a contract

| Id | Story | UX acceptance criteria | Spec refs |
|----|-------|------------------------|-----------|
| US-A1 | As a sales employee, I want one list of all contracts with number, title, type, counterparty, our legal entity, value, dates, owner and document count, so that I can see what exists without opening each one. | Default sort is updated, newest first. Value shows amount and currency. An inactive type or entity shows a badge. No state column. | UI/UX Records list, A16, A37, TC-CLM-003 |
| US-A2 | As a sales employee, I want to search by record number, title or description words, so that I find a contract I half remember. | Placeholder "Search by number, title or description". No match shows an empty state with Clear. Never searches document text or counterparty names in phase 1. | A42, TC-CLM-002 |
| US-A3 | As a sales employee, I want to filter by type, owner, counterparty, our legal entity, currency and value range, and effective/expiration ranges, and to sort, so that I can narrow a long list. | Value range is locked until a currency is chosen (API 400 otherwise). Value sorting is offered only with a currency filter (C-2). The owner filter also lists former owners, marked "no access" (C-9). Active filters show as removable chips. Title is not sortable. | API GET /records, TC-CLM-002 |
| US-A4 | As a first user, I want the empty list to tell me what to do next, so that I can start. | Empty state "No contracts yet" with New contract. No active legal entity: info banner with a settings link, only for `clm.settings.manage`; creating still works. No active type: New contract disabled with a hint (settings link for admins, "Ask an administrator to enable a contract type" for others). | Edge cases, C-10 |
| US-A5 | As a user without Contracts access, I want a clear no-access page, so that I know why I can't see contracts. | No sidebar entry. A direct URL shows access denied naming `clm.view`. | A27 |
| US-A6 | **Post-MVP (C-4).** As a sales employee, I want global search to find a contract by number or title, so that I can jump to it from anywhere. | Not in phase 1; s12 is a note and s14 lists it. | Search, TC-CLM-002 |
| US-A7 | As a sales employee, I want archived contracts out of my main list but still reachable, so that the list shows what is current. | Sub-tab "Archived Contracts" next to the main list. | C-8 |

### Epic B — Record a new contract

| Id | Story | UX acceptance criteria | Spec refs |
|----|-------|------------------------|-----------|
| US-B1 | As a sales employee, I want to create a contract with a type and title, so that it gets a permanent CR number. | Type and title are required. The number is assigned on save, never reused, and may have gaps. Submit is blocked with an alert when no active type exists. | A12, A14, Edge cases |
| US-B2 | Prepare a draft before supplier selection. | Default our legal entity when configured. Allow an empty Counterparty and selection later. | A16, A31 |
| US-B3 | As a sales employee, I want to enter value, dates and notice period with immediate correction hints, so that saved terms are valid. | Inline errors `dateRangeInvalid`, `currencyInvalid`, `amountPrecision`. The form keeps my values; correct and save again works. Notice is 0 to 3650 in days, weeks or months. | A18, A20, A37 |
| US-B4 | As a sales employee, I want to choose the owner from eligible users only, so that ownership is valid. | Only active users with `clm.view` are listed; the default is me. | A27, API owners |

### Epic C — Work on a contract

| Id | Story | UX acceptance criteria | Spec refs |
|----|-------|------------------------|-----------|
| US-C1 | As a sales employee, I want a workspace header with number, title, type and owner and tabs Details, Documents, History, so that one page holds the whole contract. | Actions shown per permission: Archive / Unarchive (`clm.manage`), Delete (`clm.delete`). Hand over sits next to the Owner field in Details (A46). No History action; History is a tab (C-3). | UI/UX Workspace, A4, C-3 |
| US-C2 | As a sales employee, I want to edit the details, so that the record stays correct. | Owner is not editable here (Hand over instead). Saving adds a History entry. Cancel discards the draft. | PUT /records |
| US-C3 | As a sales employee, I want to be warned when the record's type or entity is inactive, so that I understand why it is not offered elsewhere. | Warning alert; the record keeps the value; a changed value must be active. | A32, Edge cases |
| US-C4 | As a sales employee, I want to know when someone else saved first, so that I don't overwrite their work silently. | 409 opens a dialog: Reload latest (discards my draft) or Keep editing. Keyboard: Cmd/Ctrl+Enter reloads, Esc keeps editing. | optimistic lock, TC-CLM-003 |
| US-C5 | As a contract owner, I want to hand the contract over with a note, so that the next owner and History know why. | Only eligible users are listed. Same owner gives 422 `ownerUnchanged`; ineligible gives 422 `ownerInvalid`. Note up to 2,000 characters. Cmd/Ctrl+Enter submits, Esc cancels. Opened from the Owner field. | reassign-owner, TC-CLM-008 |
| US-C8 | As a manager whose colleague leaves, I want to hand over many contracts at once with one reason, so that the portfolio moves in one step. | List checkboxes in the Contracts sub-tab (`clm.manage`), selection bar with the count, one owner and one note for all, a History entry on each contract, toast with the count. Archived rows not selectable. A contract someone else changed meanwhile is skipped and never overwritten; the others go through and the skipped ones are listed (Q-1). Undo per contract only (Q-2). | A46, bulk reassign-owner, TC-CLM-003, TC-CLM-008 |
| US-C6 | As an administrator, I want to delete a contract with a chance to undo, so that mistakes are reversible. | Confirm dialog states that documents are hidden and files kept. Undo toast on the list. Hidden without `clm.delete`. | clm.record.delete |
| US-C7 | As a sales employee, I want to archive a contract and unarchive it later, so that finished contracts leave the main list without being deleted. | Needs `clm.manage`. Archived: "Archived" badge, read-only Details and Documents, Unarchive in the header and in an alert. History records both. | C-8 |

### Epic D — Keep the contract files

| Id | Story | UX acceptance criteria | Spec refs |
|----|-------|------------------------|-----------|
| US-D1 | As a sales employee, I want to upload a file as a document of a kind (contract, schedule, supporting, other), so that files sit in the contract. | Title defaults to the file name. A note is optional. Documents are grouped by kind with their current version. | A40, POST documents |
| US-D2 | As a sales employee, I want to upload a new version with a note, so that the history of the file is kept. | The next number covers every earlier version. The current version moves. Earlier versions stay. | clm.document.add_version |
| US-D3 | As a sales employee, I want to see and download every version, so that I can retrieve what was sent when. | Drawer lists versions newest first with uploader, date, note and download. Esc closes. | DocumentVersionsDrawer |
| US-D4 | As a sales employee, I want to rename a document or change its kind, so that the list stays tidy. | Modal; Cmd/Ctrl+Enter saves. | clm.document.update |
| US-D5 | As a sales employee, I want to remove a wrong document and undo it, so that mistakes are cheap. | Needs `clm.manage`. Confirmation naming the document and its version count. Undo toast (platform undo). | Document lock rule, C-8 |
| US-D6 | As a sales employee, I want a clear message when an upload is refused, so that I know what to do. | "Max 25 MB" caption; a larger file is refused before sending ("File exceeds 25 MB."). Unsupported type gives 422 `fileTypeUnsupported` under the file field. Server 413 gives `fileTooLarge` or `storageQuotaExceeded` (contact an administrator). An unguarded reader gives a 503 alert; nothing is stored. | P1, error keys, C-6 |

### Epic E — Trace what happened

| Id | Story | UX acceptance criteria | Spec refs |
|----|-------|------------------------|-----------|
| US-E1 | As an owner or manager, I want History to list metadata changes, handovers with notes, and document and version events, so that I can reconstruct the contract's story. | Each entry shows actor, timestamp and changes. Counterparty changes appear without names. | A17 |
| US-E2 | As an auditor, I want each entry stamped with the record type and its configuration version, so that I know under which rules it happened. | Stamp "Type · config vN". Editing the type raises N for later entries. | A38, ADR-6 |

### Epic F — Counterparty Profiles

| Id | Story | UX acceptance criteria | Spec refs |
|----|-------|------------------------|-----------|
| US-F1 | Reuse a profile across contracts. | Active and archived contracts listed separately with contract view. | TC-CLM-010 |
| US-F2 | Maintain contacts and screening independently of contracts. | Separate grants, duplicate check, profile history. Representatives are not automatically signers. | A27 |
| US-F3 | Edit metadata without profile access. | Hide profile details and preserve the existing link. | TC-CLM-009 |

### Epic G — Configure contracts

| Id | Story | UX acceptance criteria | Spec refs |
|----|-------|------------------------|-----------|
| US-G1 | As an administrator, I want to maintain record types, so that every contract has a meaningful type. | Code is set on create only (pattern, unique, 409 when taken) and read-only in edit. Save raises the config version. Deactivate or activate. | A12, TC-CLM-005 |
| US-G2 | As an administrator, I want deleting a used type to explain what to do, so that I don't break records. | 409 with record count and a Deactivate action. Unused delete has Undo. | recordTypeInUse |
| US-G3 | As an administrator, I want to record our legal entities with one default, so that new contracts name the signing company. | Default chip. Set as default promotes and demotes in one step with Undo. Remove default leaves no default, with Undo (A-26). The first entity becomes default. | A29, A30, TC-CLM-004 |
| US-G4 | As an administrator, I want guards against breaking the default or used entities, so that records stay consistent. | Deactivating the default gives 422. The default can't be deleted (remove the default or set another first). Every delete asks for confirmation; for one in use it states the contract count and the user's responsibility; contracts keep showing it with a "Deleted" badge. | A30, A32, C-7 |

### Epic H — Cross-cutting rules

| Id | Rule | Refs |
|----|------|------|
| US-H1 | Roles: admin `clm.*`; employee `clm.view` + `clm.manage` + `clm.counterparties.view`; menus and actions follow features, never role names; visibility is organization-wide for `clm.view` holders. | A6, A27 |
| US-H2 | No later-phase capability is presented as working. Markers show where it would appear. | Spec 1 Out of scope, spec 0 Phasing |
| — | Every dialog: Cmd/Ctrl+Enter submits, Escape cancels. Icon buttons have aria-labels. Focus moves into a dialog when it opens. | UI/UX |
| — | Every write to an existing record carries the lock; conflicts surface as a dialog, never a silent overwrite. Undo exists for create, update, handover, delete and document writes. | Commands, API Contracts |
| — | Error messages are specific and translated; the `clm.errors.*` key is in each message's tooltip for reviewers only. | Validation and error keys |

### Epic I — Lifecycle and signature (derived from spec 2)

| Id | Story | Acceptance (as drawn) | Refs |
|----|-------|----------------------|------|
| US-L1 | As an employee, I want to move a contract through review, so that everyone sees where it stands. | Header shows the state badge and only the allowed actions; Start review / Return to draft / Return to review apply at once with Undo; a stale request gets 409 `invalidTransition`. | Transition table, C5 |
| US-L2 | As an employee, I want to put the signed documents in order and send them out, so that the right package is signed. | Contract Package tab with keyboard reordering and a primary; Send for signature lists unmet items with links to the fix; sending freezes the package and the terms. | C7, C8, C10, TC-CLM-012/013 |
| US-L3 | As a signer, I want to record a signature with the executed file and date, so that the contract becomes binding in the system. | Upload or pick a PDF/PNG/JPEG version; signed on not later than tomorrow; summary names both parties and the documents; result Awaiting / Active / Expired; Undo right after. | C4, C8, C11, C12, TC-CLM-014 |
| US-L4 | As a user, I want signed documents protected, so that the signed record cannot drift. | Signed documents have no write actions; stale writes get `documentSigned`, `packageFrozen`, `packageClosed`; reads stay. | Document write rules |
| US-L5 | As an employee, I want to close a signed contract or cancel one that will not be signed, so that ended work is marked. | Close with an optional reason; Cancel with a named confirmation; both undoable; Cancelled is read-only. | C1, C9, TC-CLM-016 |
| US-L6 | As a user, I want the state to follow the dates, so that I see which contracts are in force. | Daily job moves Awaiting → Active → Expired; "State update pending" when it lags; a date edit re-evaluates at once. | C6, C17, TC-CLM-015 |
| US-L7 | As a user, I want to find contracts by state, so that I can work through a group. | State column and filter in the list (both sub-tabs), "Not reviewed" filter, profile segmented filter. | Spec 2 UI/UX |
| US-L8 | As a user of phase 1, I want old contracts marked for review, so that their state is confirmed once. | Banner with Mark as reviewed and Record signature; picking the existing executed file works. | C13, TC-CLM-017 |

## Assumptions (not decided by the spec)

Each item is a guess made only to draw the screen. Reject it freely.

| Id | Assumption | Why it was needed | How to check |
|----|-----------|-------------------|--------------|

| [ASSUMPTION A-02] | The prototype search matches substrings; the product matches tokens (whole words, possibly prefixes). | Token semantics (prefix or exact word) are not stated. | Check `findEntityIdsBySearchTokensAcrossSources` behavior. |
| [ASSUMPTION A-03] | Settings links in alerts appear only for `clm.settings.manage`; others read "ask an administrator". | Spec says "settings link" without a permission rule. | Review with UX. |
| [ASSUMPTION A-04] | The owner picker defaults to the current user. | Spec: caller is owner when omitted; UI default not stated. | Product decision. |
| [ASSUMPTION A-05] | The notice unit defaults to months and is stored only with a value. | No UI default given. | Product decision. |
| [ASSUMPTION A-06] | PLN (the fictional organization's base currency) is preselected for value. | No default currency rule. | Check `currencies` base-currency conventions. |
| [ASSUMPTION A-07] | Conflict dialog wording and its two actions (Reload latest, Keep editing). | Spec only names `surfaceRecordConflict`. | Compare with the platform helper. |
| [ASSUMPTION A-08] | Delete actions are hidden, not disabled, without `clm.delete`. | Not stated. | DS/UX convention. |
| [ASSUMPTION A-09] | Superseded by C-8 (2026-12-11): Remove now asks for confirmation, then shows the Undo toast. | — | — |
| [ASSUMPTION A-10] | Upload kind defaults to Contract; title defaults to the file name without extension (that part is in the spec). | Kind default not stated. | Product decision. |
| [ASSUMPTION A-11] | History shows counterparty changes as "changed" without names. | Snapshots carry ids only (A17); the wording is not given. | Check what `VersionHistoryPanel` renders for ids. |


| [ASSUMPTION A-14] | Undo toasts stay until dismissed in the prototype; the product's undo window is unknown. | Not stated. | Check the platform undo toast. |
| [ASSUMPTION A-15] | The value range inputs are disabled until a currency is chosen. | The API answers 400; preventing it in the UI is a choice. | UX review. |
| [ASSUMPTION A-16] | List filters offer inactive types and entities, marked "(inactive)". | Not stated. | Product decision. |
| [ASSUMPTION A-17] | Settings appear in a sidebar group "Settings · Contracts" (own settings section, spec 1 A45). | The real product has a separate settings area; placement in the prototype is for click-through. | Compare with `Settings → Module Configs` navigation. |
| [ASSUMPTION A-18] | Obsolete: global contract search is post-MVP (C-4); s12 no longer draws a search palette. | — | — |
| [ASSUMPTION A-19] | Superseded by C-10: the list shows an info banner for a missing active legal entity, only to `clm.settings.manage` holders. | — | — |
| [ASSUMPTION A-20] | The handover picker includes the current owner, marked, so `ownerUnchanged` can occur. | Alternative: exclude the current owner. | UX review. |

| [ASSUMPTION A-22] | Superseded by C-9: the owner filter lists eligible users plus every current owner; former owners carry a "no access" badge. | — | — |

| A-24 | The profile separates active and archived contracts. | Same pattern as the main list. | A43 |
| [ASSUMPTION A-25] | **Confirmed 2026-12-11 (product owner), applied to the prototype and spec 1 (2026-12-11):** Delete stays available on an archived contract for `clm.delete` holders; Archive has no confirmation and shows no Undo toast (Unarchive reverses it; undo stays available through command history). Spec 1 states the same in A43 and UI/UX Workspace. | C-8 lists read-only behaviour but not delete or confirmation. | — |
| [ASSUMPTION A-26] | **Decided 2026-12-11 (product owner), applied to the prototype and spec 1 (2026-12-11):** an administrator can set and unset the default ("Set as default" / "Remove default", or the form switch), with Undo for unset. With no default the create form preselects no entity (the entity is optional). The default still can't be deleted; the message says to remove the default or set another entity as default first. Once unset it can be deleted like any other entity. | C-7 (1) stated the rule without saying whether the default can be removed. | — |
| [ASSUMPTION A-27] | **Decided 2026-12-11 (product owner), applied to the prototype and spec 1 (2026-12-11):** deleting a legal entity always asks for confirmation (Cmd/Ctrl+Enter, Escape). Unused: a plain confirmation; in use: the contract count and the user's responsibility. Undo after delete. | C-7 (3) only required confirmation for entities in use. | — |
| [ASSUMPTION A-28] | The Employee role has `clm.view` + `clm.manage` but **not** `clm.sign`; a separate Signer role holds `clm.sign`. | Spec 2 grants `clm.sign` to employee by default; the prototype needs a user who can prepare but not sign, to show the 403 and the read-only signed terms. | **Decided 2026-12-13 (product owner):** employees do not sign; spec 2 now grants `clm.sign` by default to admin only. |
| [ASSUMPTION A-29] | A "Today" test control stands in for the daily date job: changing it runs the job at once unless "Hold the daily job" is on; then the stale states show "State update pending" until "Run daily job now". | The job runs in the background; the prototype has no clock. | — (prototype-only) |
| [ASSUMPTION A-30] | The profile segmented filter sits inside each sub-tab (Contracts / Archived Contracts); sub-tab counts stay unfiltered; "View all" carries the chosen group into the list state filter. | Spec 2 names the segments but not their interaction with the archived sub-tab or View all. | UX review. |
| [ASSUMPTION A-31] | Seed data covers every state, and CR-000123 is the one phase 1 ("Not reviewed") record, with no package, so the main journey starts there. | Fixtures only. | — |
| [ASSUMPTION A-32] | Only the manual provider exists; envelope providers (DocuSign and others) are "Outside this prototype" on s14. | Spec 2 ships `manual` only; later providers are spec 6. | — |
| [ASSUMPTION A-33] | Write actions (new version, edit, remove, reorder, add to package) are **hidden** on signed or frozen package documents; read actions (Download, Versions) stay. The server refusals are shown through the stale-request test controls. | Spec 2 states the refusals, not whether the UI hides or disables the actions. | UX review. |
| [ASSUMPTION A-34] | The State column sits right after Title in the list and after Contract in the profile contracts panel; the "Not reviewed" and "State update pending" chips share the State cell. | Column order not stated. | UX review. |
| [ASSUMPTION A-35] | Upload from the Documents tab follows the spec default (Contract and Schedule join the package while Draft or In review; after that they stay outside); "Add document" on the package tab always joins. Removing the primary before signature is allowed and leaves no primary until another is made primary. | Spec 2 states membership defaults; the second part is inferred from `primaryDocumentRequired` existing as a guard. | Spec owner. |
| [ASSUMPTION A-36] | Undo of a transition or signature is offered only in the toast right after it and refused with 409 once the record has changed since (a per-record revision counter in the prototype). | C5 requires "nothing changed since"; the check mechanism is not drawn. | Check against command undo in the platform. |
| [ASSUMPTION A-37] | Cancel takes no reason, only the confirmation naming the record; Close has the optional reason (up to 2,000 characters). This follows spec 2 (transition table, UI/UX Dialogs); the reason is not shown anywhere for a cancelled contract. | The prototype brief mentioned a reason for both dialogs; spec 2 stores `closure_reason` only for `closed`. | **Decided 2026-12-13 (product owner):** Cancel has no reason. |
| [ASSUMPTION A-38] | "Signed on" defaults to Today and may be at most tomorrow, to allow for time zones (C12). | Spec states the bound; the default is not stated. | — |

### Proposed changes from the prototype review

- **P-2 (2026-12-14, review comments)** Applied: Contracts is its own sidebar group, first by default, not under Customers; Counterparties in the same group; own settings section (spec 1 A45, spec 0 D6). Hand over next to the Owner field plus a bulk hand over in the list (A46). Roles screen explains that roles are Open Mercato roles with features and organizations per role (spec 0 D7). No deal on the contract (removed by P-1); the Counterparty Profile may link one existing CRM deal, company and person (A47). Recorded for later, not drawn: master data tables with conditions (spec 0 row 12), History search, filters and CSV export (spec 1 Room for later).
- **Answered Q-1** (2026-12-14) Bulk hand over: per contract. A contract changed by someone else since the list loaded, or archived or deleted meanwhile, is skipped and never overwritten; the others are handed over; the list names the skipped ones.
- **Answered Q-2** (2026-12-14) Undo per contract only, no batch undo.
- **Open Q-3** Live edit lock: while someone has a contract open in edit mode, should others see it read-only, or is the optimistic lock enough (the second save is refused, nothing overwritten)? Not drawn.
- **P-1 (2026-12-14)** The only external party field on a contract is nullable `counterpartyId`. See screen 11 and spec 1 A16. The profile belongs to CLM. Profile attachments, configurable fields, integrations, hierarchies, questionnaires and conditional tasks are future scope. This phase simulates profile history and duplicate review in memory. Signature actions belong to phase 2.

## Contradictions or missing decisions found while drawing

These were gaps in the spec. Decisions taken on 2026-12-11 are recorded per item; the prototype and spec 1 apply them (2026-12-11).

1. **C-1 Profile visibility.** Without profile access the picker is locked and editing preserves the stored reference.
2. **C-2 Sorting by value across currencies.** `valueAmount` sort is offered without a currency filter, which orders 1,000 USD and 1,000 PLN as equal. **Decided 2026-12-11 (spec owner), applied to the prototype and spec 1 (2026-12-11):** `sort=valueAmount` without `currency` returns 400, matching the value range rule. In the UI the Value header is sortable only after a currency is chosen, with a hint on the header.
3. **C-3 "History" action and History tab.** The workspace header lists a History action and a History tab. The spec does not say what the action does beyond the tab (drawer? scroll?). **Decided 2026-12-11 (spec owner), applied to the prototype and spec 1 (2026-12-11):** remove the History action from the workspace header; keep only the History tab.
4. **C-4 Two searches, two field sets.** The list `search` covers number, title and description. Global search tokenizes every text column of the record, encrypted ones included (Search section). Users can get a global hit that the list search does not return, and the spec does not say whether that is intended. Finding: in phase 1 `clm_records` has only three free-text columns (`record_number`, `title`, `description`), so both searches cover the same fields apart from possible enum hits. **Decided 2026-12-11 (spec owner), applied to the prototype and spec 1 (2026-12-11):** remove global search for contracts from the MVP (s12 and the global-search parts of US-A2 go out of scope) and implement it later. The list `search` (A42) stays. How spec 1 implements this: it keeps a policy-only `clm:contract_record` entry in `search.ts` with `enabled: false`. The query index writes the search tokens for the record whether or not such an entry exists, so the list search works either way; the entry applies the field policy to those tokens and keeps contracts out of global search for every caller, superadmins included (without any entry, superadmins would get untitled hits). TC-CLM-002 asserts that the global search endpoint returns no contract hits.
5. **C-5 Counterparty column.** Show the authorized profile name, a generic linked label or a dash.
6. **C-6 Upload size limit.** The 413 comes from the attachments service. The limit users see is not stated, so the error copy can't name it. Finding: attachments returns 413 for two cases, per-file size (default 25 MB, `OM_ATTACHMENT_MAX_UPLOAD_MB`, `resolveDefaultAttachmentMaxUploadBytes()` in `attachments/lib/upload-limits.ts`, code `max_upload_size`) and tenant quota (default 512 MB, `OM_ATTACHMENT_TENANT_QUOTA_MB`, code `quota_exceeded`). **Decided 2026-12-11 (spec owner), applied to the prototype and spec 1 (2026-12-11):** (1) P1 exposes the limit (e.g. `limits(ctx)` → `{ maxBytes }`); the upload dialog shows "Max 25 MB" and rejects an oversized file in the browser before sending. (2) Two error keys: `clm.errors.fileTooLarge` naming the limit, and `clm.errors.storageQuotaExceeded` telling the user to contact an administrator. (3) No CLM-specific limit in phase 1; the attachments limit applies. Prototype: limit caption on s15 and two test-state switches instead of one.
7. **C-7 Error precedence for legal entity delete.** For the default entity that is also in use while others exist, both `legalEntityDefaultDelete` and `legalEntityInUse` apply. The order is not stated; the prototype reports the default rule first. **Decided 2026-12-11 (product owner), applied to the prototype and spec 1 (2026-12-11):** (1) The default entity cannot be deleted; the message tells the user to set another entity as default first. (2) An entity in use by contracts **can** be deleted; `legalEntityInUse` as a delete block goes. Contracts keep the deleted entity's data (soft delete, the row stays readable for display); an administrator can change the entity later in the contract's Details. (3) Before deleting an in-use entity the confirmation dialog states the number of contracts using it and that updating those contracts is the user's responsibility. Implied, to confirm in spec 1: the Details picker does not offer deleted entities but keeps an unchanged deleted one on save (as with deactivated currencies); list and Details show a "deleted" badge next to it.
8. **C-8 Document removal policy.** Removal needs `clm.manage` and is undoable. The spec does not decide confirmation or the undo window. **Decided 2026-12-11 (product owner), applied to the prototype and spec 1 (2026-12-11):** (1) Remove asks for confirmation naming the document and its version count; Cmd/Ctrl+Enter and Escape. (2) Undo of Remove uses the platform's standard undo (toast and command history), no CLM-specific window. (3) Once confirmed, Remove is final; no extra retention or archive behaviour for removed documents. (4) **Archive** is a separate, contract-level action: it moves the contract out of the main list and can be reversed at any time (Unarchive), after which the user works on the active contract as before. Archived contracts appear in a separate sub-tab of the contracts list named **"Archived Contracts"**. Settled the same day: an archived contract is read-only until unarchived; Archive and Unarchive need `clm.manage`; a contract can be archived at any time, with no extra logic tied to phase 2 lifecycle states; the platform undo of Remove works until the files are finally deleted.
9. **C-9 Owner filter and former owners.** An owner who loses `clm.view` keeps their records (Edge cases), but `/api/clm/owners` lists only eligible users. The spec does not say how the owner filter finds those records. **Decided 2026-12-11 (spec owner), applied to the prototype and spec 1 (2026-12-11):** the owner filter lists eligible users plus every user who currently owns at least one record; former owners carry a "no access" badge. `/api/clm/owners?for=filter` returns that set; without the parameter the endpoint stays as is, so the hand-over dialog (s5) offers only eligible users.
10. **C-10 First-run list.** Empty states "with settings links" are listed in i18n, but the list page behavior with no types or entities is only specified for the form. **Decided 2026-12-11 (spec owner), applied to the prototype and spec 1 (2026-12-11):** (1) no records: empty state "No contracts yet" with New contract (as s2a). (2) No active legal entity: an info banner above the list with a link to legal-entity settings, shown only to `clm.settings.manage` holders; creating contracts still works (the entity is optional). (3) No active record type: New contract is disabled with a hint; admins get a link to type settings, others "Ask an administrator to enable a contract type".
11. **C-11 Expectation gap with the brief.** The brief's slice 1 lists contract state, document-text search and import. Spec 1 (phase 1) defers them to phases 2 and 4, consistent with spec 0. Readers of the brief may expect more than phase 1 delivers. Screen 14 states this. **Decided 2026-12-11 (product owner):** the brief stays as it is (already in an open PR); later phases are expected to follow quickly. Screen 14 remains the place that states the gap, and now also lists global contract search as post-MVP (C-4; applied to the prototype).
12. **C-12 Prefill.** Start a contract from a profile to select it in Create.

## Verification

### Browser walk: not performed

A real browser could not launch in this sandbox. Playwright Chromium (`chromium_headless_shell-1228`, and `chromium-1228` with `--single-process`) aborted at startup with `FATAL: mach_port_rendezvous_mac.cc: bootstrap_check_in ... Permission denied (1100)` and crashpad `bootstrap_check_in ... Permission denied`. The macOS Seatbelt sandbox denies Mach port registration. **No screen was seen rendered. Themes, clipping, focus rings and pin placement were not checked visually.**

### Merged prototype

Send freezes the profile name, address and email. Edit the profile on s11 before signing, then inspect the signed version on s16. Return to review and resend to capture a newer identity. Direct signing uses the current profile. Screening and CRM links are optional.

The merged prototype passed jsdom checks for six roles, all seeded contracts, missing profile refusal, profile rename between send and signature, signature undo, resend and bulk handover with a cancelled contract.

### Earlier non-visual DOM check (jsdom 26.1, not a browser)

On 2026-12-14, jsdom checks passed for an unassigned draft, profile prefill, assignment and clearing, role restrictions, preserving a hidden reference, profile reuse and rename, duplicate review, contacts and screening expiry. Signature is outside this prototype. A second run the same day passed for the review comments: the "Contracts" group first with Contracts above Counterparties, no "Customers" breadcrumb, Hand over only at the Owner field, bulk hand over of two contracts with one note (History entry on each, `ownerUnchanged` when the new owner already owns one), a simulated conflict that skips one contract while the other two are handed over (skipped alert, toast without Undo), no checkboxes in Archived Contracts or for a role without `clm.manage`, and the roles note on screen 13.

The following checks are historical results from 2026-12-11, before the profile revision. Superseded scenarios have been removed. The prototype uses simulated in-memory data. jsdom does not verify layout or paint.

| Check | Result |
|-------|--------|
| All 27 frames render (21 before phase 2), no script errors, no duplicate ids (also with the remove and entity-delete dialogs open and with an archived record), icon-only buttons have aria-labels | Pass |
| Theme toggle sets `.dark` (visual result not seen) | Pass (logic only) |
| Presentation mode; sidebar → list → create → workspace → documents → history | Pass |
| Search, no-results, clear; filter with currency lock and value range; filter chips; sort | Pass |
| C-2: Value header disabled with "Choose a currency to sort by value", inert on click; enabled and sorting with a currency filter; falls back to updated when the currency chip is removed | Pass |
| C-9: fixture CR-000116 with "No access"; owner filter lists eligible users plus Karol Mich "· no access" and not the inactive non-owner; filter gives one row with a "(no access)" chip; hand-over picker offers only eligible users | Pass |
| C-10: no-entity banner with settings link for admin, absent for employee, New contract still enabled; no-type disables New contract (s1, s2a) with settings link for admin and "Ask an administrator to enable a contract type" for employee | Pass |
| C-3: no History action in the header, History tab kept. C-4: no search palette, s12 is a post-MVP note, topbar search does not navigate, s14 lists global contract search as post-MVP | Pass |
| C-6: "Max 25 MB" caption; 31.4 MB file refused before sending with "File exceeds 25 MB."; "File too large" switch → `fileTooLarge`; "Storage quota exceeded" switch → `storageQuotaExceeded` alert; nothing stored in each case | Pass |
| C-8: Remove confirmation names the document and version count (4 versions / 1 version); Escape cancels; Cmd+Enter removes; Undo restores | Pass |
| C-8: Archive → badge, Unarchive button, Details fieldset disabled, no Save / Hand over / upload / new version / rename / remove; gone from the main list, listed under Archived Contracts; History entries for archive and unarchive; employee can archive | Pass |


| A-26: default row offers Remove default; unset leaves no default with Undo; create form then preselects no entity; the former default opens the delete confirmation (no block); Undo restores; the form switch can unset the default; Set as default again | Pass |
| A-27: unused entity delete shows a plain confirmation (no count, no responsibility text); Escape cancels; Cmd+Enter deletes with Undo | Pass |
| C-7: default delete blocked with "Remove the default or set another entity as default first"; in-use delete confirmation with count and responsibility; Escape cancels; Ctrl+Enter soft-deletes with Undo; list and Details show "Deleted"; create picker omits it; unchanged save keeps it | Pass |

| Create: invalid fill → `currencyInvalid` + `dateRangeInvalid` → `amountPrecision` → corrected → CR-000125 created and listed | Pass |

| Upload: HEIC 422, guard 503 stores nothing, Cmd+Enter uploads v4; remove (after confirmation) + undo; versions drawer, Esc closes | Pass |
| Handover: `ownerUnchanged`, `ownerInvalid`, Esc cancels, Ctrl+Enter succeeds, History shows note and config stamp | Pass |
| Conflict dialog on stale save; Reload latest discards the draft; edit `dateRangeInvalid` inline | Pass |

| Delete dialog → list Undo toast → restored | Pass |
| Back button and Backspace (presentation mode) follow history | Pass |
| Record types: delete in use 409 with count; code read-only; config version +1; duplicate code 409 | Pass |
| Legal entities: default deactivate 422; set default (unset and delete rules: see A-26, A-27 and C-7 above) | Pass |
| Inactive type and entity warnings on CR-000118 | Pass |

| Reset restores fixtures (8 records, no archived record, entity restored, main list view) | Pass |
| Comments: create, reply, namespaced localStorage key, export to `comments.js`, pin element created | Pass |
| Reload persistence (fresh document seeded with the stored log) and isolation from another prototype's key on the same origin | Pass |
| Phase 2 seeds: eight states, StatusBadge tones, one "Not reviewed" record; Signer role and `clm.sign` row on s13 | Pass |
| Phase 2 list: State column and sort, state filter (multi, chip), "Not reviewed" filter in both sub-tabs | Pass |
| Header actions per state (Draft, In review, In signature, Awaiting, Active, Expired, Closed, Cancelled) and per role (employee without `clm.sign`, Signer); none while archived | Pass |
| Legacy banner: Mark as reviewed + Undo; TC-CLM-017 pick of the existing executed PDF from Draft (dA promoted to primary) + Undo | Pass |
| Main journey on CR-000123: Start review, empty package, Send blocked by `primaryDocumentRequired` with link, Add to package (primary at 1, schedule at 2), Documents tab lists only outside documents, Move up/down with focus kept, primary kind change 422 `primaryDocumentInvalid`, remove primary + Undo, Send (Ctrl+Enter) + Undo, Send again | Pass |
| Frozen package: notice, no write actions, stale new version / reorder 409 `packageFrozen`, outside documents editable, new Contract upload lands outside; frozen terms (title saves, stale PUT 409 `termsFrozen`); close from In signature 409 `invalidTransition` | Pass |
| Record signature: "Max 25 MB", focus in dialog, pick limited to the primary while In signature, stale pick 409 `packageFrozen`, DOCX pick and DOCX/HEIC upload 422 `fileTypeUnsupported`, oversize refused before sending, 413 `storageQuotaExceeded`, `signedOnInFuture`, summary with C8 sentence; upload → Awaiting with signed copy + snapshot, package Signed; Undo; pick → new signed-copy row; stale Undo 409 | Pass |
| Versions drawer "Signed copy" with entity and counterparty snapshot; after signature Signed badges, stale writes `documentSigned` / `packageClosed`; second signature 409 `invalidTransition` | Pass |
| Today / daily job: Active by date with "System" History; held job shows "State update pending" in list, header (tooltip) and profile contracts panel; Run daily job; dates back; archived record moves too (C17) | Pass |
| C9: employee read-only terms, title saves, stale PUT 403; Signer edits value with "Edited after signature", 422 `counterpartyRequired` and `legalEntityRequired`, date edit re-evaluates Active ↔ Expired | Pass |
| Close dialog: focus on reason, Escape, counter, Ctrl+Enter with reason, Undo; closed: stale PUT 409 `recordReadOnly`, cancel 409 `invalidTransition`. Cancel dialog: names the record, focus, Escape, Cmd+Enter, read-only, hand-over and PUT 409 `recordReadOnly`, stale Undo button still restores while unchanged | Pass |
| Guards: no counterparty / entity listed with fix links (+ settings link), 422 `counterpartyRequired`; inactive entity → `legalEntityUnavailable` in Send and Record signature, sign refused with nothing stored | Pass |
| TC-CLM-014: In review upload joins the package after the primary; Move to Documents; pick of the outside PDF (DOCX primary filtered) promotes it, demotes dK, Active; Undo restores primary, membership, order, versions | Pass |
| Paper path: new Draft without documents → Record signature by upload creates the primary in the package, Active; Undo removes it | Pass |
| C17 archived precedence: no state actions, transition / PUT / package write / sign / hand-over (also cancelled) → `recordArchived`; state filter and profile segment in the archived sub-tabs; unarchive restores actions; archive keeps state | Pass |
| profile segmented filter: All / In preparation / In force / Ended, empty group message, counts unfiltered, View all carries the group | Pass |
| s14 included / outside rows; no phase 2 "Outside this prototype" markers left; dialogs wired for Cmd/Ctrl+Enter and Escape; no duplicate ids and labelled icon buttons; Reset restores phase 2 fixtures and Today | Pass |

**Not verified:** visual rendering in light and dark themes; dialog and drawer clipping; real Tab order and visible focus; Enter/Space activating native links (browser behavior, not emulated by jsdom); pin coordinates, re-anchoring and deletion tombstones; the file download produced by export. A reviewer should open `index.html` in a browser and walk through screens 1 to 14 and 4c to 4g, 13b in both themes before relying on this prototype. Phase 2 visuals not seen: the Contract Package rows with move buttons, the wide Record signature dialog and its preview, the segmented control's pressed state, the badges in the State cell.

## Limitations

- The HTML illustrates flow and layout; it is not a production implementation.
- Icons use an embedded SVG sprite instead of `lucide-react`.
- Text is hardcoded instead of translated through `useT()`; no `apiCall`, no `CrudForm`, no `DataTable` code.
- Sample records are synthetic and fictional.
- `tokens.css` is generated. Refresh it with the skill's `sync-tokens.mjs` script rather than editing it (checked current on 2026-12-11).
- Illustrative only: downloads, the file picker (a fixed list of fictional files, one of them over 25 MB), the conflict, the upload guard, the server 413 cases and the missing entity or type (test switches), the CHF currency deactivated after load, and list search matching (substring, not tokens). Phase 2: the Today date and daily job, the stale-request controls, the signature file preview (an icon, not the file), and Undo validity (a revision counter instead of `updated_at`).
- `app.js` and `clm.css` are prototype additions next to the template files; `prototype.js` is unchanged.
