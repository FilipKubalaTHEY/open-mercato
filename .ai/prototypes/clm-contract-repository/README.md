# CLM phases 1–4: Contract Repository, lifecycle, amendments and import

A static, pre-implementation prototype of phases 1 through 4 of the `clm` module. It shows the flow and layout for review and anchored comments. **All data is fictitious** (companies, people, users, identifiers). The prototype **does not show that users want this, and it does not show that the spec is ready to implement**. It is a rejectable proposal for how the spec could look on screen.

## Phase 4 walkthrough

1. Open **Import** from Contracts. Choose an active record type and add the Juniper PDF and Maple DOCX. Pick a profile and use the default legal entity if importing a signed file. The signed switch and date appear for signers.
2. Add the oversized PDF to the same batch. The valid rows link to their new contracts and the failed row shows a retry. Each successful row has its own Undo.
3. Open an imported record and confirm it from the **Needs review** notice. An imported draft cannot be sent for signature or signed before that (409 `reviewRequired`). Until an executed import is confirmed, the signer can correct its signed terms and the workspace refuses new amendments.
4. Each import requests its text when it is written. Use **Run text extraction** in the prototype toolbar, then search for `intermodal`. Open the Versions drawer to see status. Cedar fails once, Larkspur is a scan without a text layer, and Birch needs two ticks and ends as partial, truncated text.
5. Contracts that existed before phase 4 stay pending until **Run text backfill** queues them (spec 4 E4), as their uploader or the current owner. Then run text extraction and search for `rail freight`.

The file picker, storage, clock and worker use fictional local data. The prototype does not read files, perform OCR or test tenant isolation. Search follows spec 4 E14 in a simplified form: words of at least three characters, word beginnings for metadata and profile names, whole words for contract text, all query words inside one source, the first 20,000 characters of each version, and a live join that drops voided versions and deleted records. It does not hash tokens or model organizations.

| Screen | References | States |
|---|---|---|
| s31 Import | E7–E13, E17, TC-CLM-035–037 | Empty, no active type (link to s9), waiting, draft, signed, independent file failure, retry, lost response replay, key reuse 409, undo, deleted contract (restore or import again) |
| s1 Contracts and s4 Details | E6, E12–E15, TC-CLM-033–034 | Profile access, archived and amendment filters, missing metadata, review and confirmation, send and sign blocked under review, cancelled import without review notice |
| s16 Versions | E2–E6, TC-CLM-031–032 | Pending (requested, not yet requested, stale), searchable, partial, truncated, unavailable, failed, no authorized actor, retry |

## Sources

- `.ai/specs/2026-12-08-clm-4-import-and-search.md` (spec 4, TC-CLM-031 to TC-CLM-037)

- `.ai/specs/2026-12-08-clm-1-contract-repository.md` (spec 1, phase 1: UI/UX, API Contracts, error keys, A-numbers, TC-CLM-001..011)
- `.ai/specs/2026-12-08-clm-2-lifecycle-and-signature.md` (spec 2, phase 2: contract states, transition table, Contract Package, manual signature, date job, C1 to C17, refusal orders, TC-CLM-012..018)
- `.ai/specs/2026-12-08-clm-3-amendments-and-corrections.md` (spec 3, phase 3: amendments of kind change, termination and extension, apply by date, the Terminated state, G8 edit locks replacing C9's signer edit, Data Correction, document correction, void, Copy Record, archive and undo rules, G1 to G17, TC-CLM-019..030)
- `.ai/specs/2026-12-08-clm-0-contract-repository-roadmap.md` (spec 0: boundary, phasing, frozen identifiers, what is not in phases 1 to 4)
- `.ai/specs/briefs/2026-12-08-clm-contract-repository.md` (brief)

The decisions taken during the prototype review were applied to spec 1 and spec 0 on 2026-12-11 and updated for Counterparty Profiles on 2026-12-14 (see their Changelogs). The story map below exists only in this README.

## Actors, starting conditions, success outcome

- **Actors:** a sales employee (`clm.view` + `clm.manage`, deliberately without `clm.sign`, A-28), a Signer (`clm.view` + `clm.manage` + `clm.sign`: records signatures and, from phase 3, changes only the counterparty and legal entity of a signed contract), an administrator (all `clm.*`, including `clm.delete`, `clm.settings.manage` and, from phase 3, `clm.correct` for Data Correction, Void and Replace version), the Counterparty Data Team, an editor without profile view and a user without CLM access.
- **Starting conditions (fixtures):** one organization. Seeded record types (NDA, Master Service Agreement, Sales Contract, Other) plus an inactive tenant type (Distribution Agreement). Three of our legal entities: Arcmoor Systems Sp. z o.o. (default), Arcmoor Systems GmbH, and Arcmoor Trading Ltd (inactive). Five CLM profiles with optional CRM links. Eight contracts CR-000116 to CR-000124 (phase 1 and 2). Phase 3 adds two main contracts and four amendments, which share the number sequence (G1): CR-000110 Terminated (Master Service Agreement, its applied change CR-000111 raised the value from 80,000 to 96,000 EUR, its applied termination CR-000120 ended it on 2026-09-30); CR-000113 Active (Sales Contract, 58,000 EUR, "In amendment") with the signed termination CR-000125 waiting for 2027-06-30 and the Draft change CR-000126 (64,500 EUR from 2027-02-01, baseline 58,000 EUR). Amendments are hidden from the main list and the profile contracts panel, so the list shows ten contracts and CR-000120 still looks like a gap there. New records start at CR-000127. CR-000116 is owned by Karol Mich, who has no `clm.view` (former owner, C-9). No contract starts archived. Active currencies are EUR, PLN and USD. The signed-in user is Anna Nowicka (admin). Phase 2: "today" is 2026-12-11 (toolbar Test state). The eight contracts cover all eight states (A-31): CR-000116 Closed, CR-000117 Active, CR-000118 Expired, CR-000119 Cancelled, CR-000121 In signature, CR-000122 In review, CR-000123 Draft and "Not reviewed" (created before contract states existed, no package), CR-000124 Awaiting effective date. Signed records carry a signed-copy version with a party snapshot.
- **Success outcome of the phase 2 journey:** CR-000123 is reviewed, its package holds the primary agreement and the schedule in order, it is sent for signature (package and terms frozen), the signature is recorded with the executed PDF and a signed-on date, every package document is Signed, and the contract is Awaiting effective date, then Active when Today reaches its effective date; it can later be closed with a reason.
- **Success outcome of the phase 3 journey:** on CR-000113 the value is read-only with "Start amendment"; the Draft change CR-000126 is reviewed, sent and signed with an Amending Agreement and waits for its Effective date; on 2027-02-01 the daily job writes 64,500 EUR to CR-000113 (only the field the change changes) and both Histories show "From amendment CR-000126"; on 2027-06-30 the signed termination CR-000125 makes CR-000113 Terminated. An admin fixes a typo with Correct data (reason in History), replaces a wrongly scanned signed copy, voids a wrong applied amendment, and anyone with `clm.manage` copies a contract into a new Draft.
- **Success outcome of the primary journey:** a contract exists with a CR number, our legal entity, one counterparty profile (or none), value, dates and owner. Its files sit inside it with numbered versions. Ownership changed hands with a note that History shows. The contract can be found from the list search and from the linked profile. Global contract search is post-MVP (C-4).

## How to open and reset

Open `index.html` directly in a browser, or serve this directory on localhost:

```bash
python3 -m http.server 8899 --bind 127.0.0.1
```

Keep the server attached to the terminal and stop it when you finish. **Reset** in the toolbar, or on screen 13, restores all fixtures and the admin role. State lives only in memory: a page reload also resets it. The only thing kept between reloads is review comments, through the template's comment engine.

Prototype-only controls sit in dashed amber boxes labelled **Test state**: the role selector, Reset, and per-screen switches that simulate server conditions such as a conflict, the upload guard, a file too large, a full storage quota, a missing legal entity or no active record type. Phase 2 adds: the **Today** date (toolbar and screen 13b) with "Hold the daily job"; quick-open buttons for each state on screen 4; "stale request" controls on screens 4 and 4c that send what a stale tab would (to show the server refusals); and a stale-dialog switch on screen 4e. Phase 3 adds: quick-open buttons for the phase 3 records on screens 4, 4h and 4m; stale requests for an Effective date change and a legal entity change on screen 4; and "Applying amendments fails" on screen 13b. They are not product UI.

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
| s3 | | Create valid | Record CR-000127 (next; CR-000125 and CR-000126 are phase 3 amendments) added; s4 with toast | |
| s3 | | Counterparty | Select a shared profile or leave it empty until send or signature. | C10 |
| s4 | Workspace · Details | Save | Saved + History entry; or inline errors; with the conflict test state on, s17. Without profile view the profile and picker are read-only and the existing link is kept unchanged | UI/UX Workspace, TC-CLM-003/009, C-1 |
| s4 | | Hand over / Archive / Delete / tabs | s5 / archived (below) / s8 / s6, s7. No History action in the header | C-3 |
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
| s13 | Test state: roles | Pick role, Reset | All screens re-render for the role | A27, A16 |
| s14 | Phase boundary | Included (phases 2 through 4) / Outside (later) | Phase 2 rows link to s4, s18 to s21, s23; phase 3 rows to s24, s23, s4, s27 to s30; phase 4 rows to s31, s1, s16; outside: per-type amendable fields, fulltext or vector text search and AI extraction, templates, external signature providers, s12 (global contract search including profile-name and text hits, post-MVP) | Spec 1 to 4 Out of scope, spec 0 Phasing, C-4, C-11 |
| s1 | Phase 2 · Contracts list | State column (sortable), Filters → Contract state (multi) and "Not reviewed only", toolbar "Not reviewed" toggle | Rows narrowed in both sub-tabs; chips "State: …" and "Not reviewed"; "State update pending" and "Not reviewed" chips in the State cell | Spec 2 Records list, C6, C13, TC-CLM-012/018 |
| s4 | Phase 2 · Workspace header | State badge, `allowedActions` buttons | Start review / Return to draft / Return to review / Close / Cancel apply with Undo; Send → s19; Record signature (`clm.sign`) → s20; Close → s21; Cancel → s22; none while archived | Transition table, C5, C17, TC-CLM-012/016 |
| s4 | | Legacy banner (CR-000123) | Mark as reviewed (Undo) / Record signature → s20 | C13, TC-CLM-017 |
| s4 | | Terms (C9 freeze, phase 3 G8 locks) | In signature: frozen (title, description editable); signed (phase 3): value, Expiration date, notice period read-only with "Start amendment" (`amendmentRequired`), Effective date (`effectiveDateLocked`) and record type (`recordTypeLocked`) fixed; counterparty and legal entity for `clm.sign` only, "Edited after signature", `counterpartyRequired` / `legalEntityRequired` 422, reach Draft and In review amendments, frozen while an amendment is In signature (`termsFrozen`); Closed: title and description only; Cancelled: read-only, no hand over | C9, C10, G4, G8, TC-CLM-012/019 |
| s4 | | Test state · stale request | `recordArchived`, `invalidTransition`, `recordReadOnly`, `termsFrozen`, 403, and from phase 3 `amendmentRequired` (with New amendment / Correct data links), `effectiveDateLocked`, `amendmentSigned`, `amendmentFieldLocked` | Refusal order, G8 |
| s4 | Phase 3 · Workspace header | Start amendment / Correct data / Void / Copy; chips "In amendment", "Terminates on", "Amendment could not be applied", "Voided" | s25 / s27 / s28 / s30; on an amendment a banner names the parent ("Amendment to / Termination of / Extension of CR-…"), what it applied, or "Not applied" after a system cancellation; an archived record or an amendment of an archived parent offers only Copy (main records) and unarchive | G3, G6, G16, TC-CLM-029 |
| s4 | Phase 3 · Amendment Details | Save | Change: value, Expiration date, notice period, Effective date with the baseline per field and "Proposed changes"; termination: Termination date only (warning when after the Expiration date); extension: new Expiration date and Effective date; parties and type read-only from the parent (the type follows the parent through negotiation; only an admin Data Correction of a waiting or applied amendment can set its own type, never the parent's); In signature `termsFrozen`, signed `amendmentSigned`, applied title and description only. A parent Closed or Terminated meanwhile does not cancel an unsigned amendment: send, sign and confirm answer 422 `parentNotAccepting` with a "Cancel this amendment" link to s22, and "In amendment" stays until it is cancelled | G2, G5, G6, G8, G10, G17, TC-CLM-021/022 |
| s24 | Workspace · Amendments | Start amendment / termination / extension; row link; "Show in the Contracts list" | s25 / amendment Details / s1 with `relationType=amendment` and `parentRecordId`; hint with `amendmentInProgress` when an unsigned amendment exists | G1, G3, G15, TC-CLM-021/029 |
| s25 | Start amendment | Kind (change, termination, extension) with help and per-kind reason when blocked; Start (Cmd/Ctrl+Enter) | Draft amendment with the parent's values and owner = me, Details, Undo toast; or 409 `amendmentInProgress` (link to the open one), `amendmentNotAllowed`, `extensionNotApplicable`, `recordArchived` | G4, G14, TC-CLM-021 |
| s26 | Confirm extension | Confirm (Cmd/Ctrl+Enter) | Awaiting effective date, or applied at once (an Expired contract becomes Active); guard 422 `extensionNotLater`, `legalEntityUnavailable`, `parentNotAccepting`; no Undo | G5, G6, TC-CLM-024 |
| s27 | Correct data (`clm.correct`) | Fields + mandatory reason, Save (Cmd/Ctrl+Enter) | Changed fields written, History with reason and before → after, state re-evaluated, propagation and G17 baseline update, Undo; or 422 `correctionReasonRequired`, `correctionNoChanges`, `counterpartyRequired`, `legalEntityRequired`, `legalEntityInvalid`, `recordTypeInactive`, `terminationAfterExpiration`, `correctionFieldNotAllowed`, notice period not a whole number from 0 to 3650 (inline, nothing written or propagated); 409 `correctionNotAllowed`, `recordArchived`, `termsFrozen`. A counterparty change is stored as before and after profile IDs; History shows names only to `clm.counterparties.view` holders, at render time, so a role switch redacts it ("Counterparty: changed") | G10, G17, TC-CLM-020 |
| s28 | Void amendment (`clm.correct`) | Reason, Void (Cmd/Ctrl+Enter) | Stays Applied with "Voided" chip and reason, parent untouched, History on both, Undo; or 422 `correctionReasonRequired`, 409 `amendmentAlreadyVoided`, `correctionNotAllowed`, `recordArchived` | G12, TC-CLM-026 |
| s29 | Replace version (`clm.correct`, from the Versions drawer) | File + reason, Replace (Cmd/Ctrl+Enter) | New version (origin correction) current, signed copy with the same snapshot; old version "Voided" with reason and kept; Undo; or 422 `fileTypeUnsupported`, `correctionReasonRequired`, 413 `fileTooLarge` / `storageQuotaExceeded`, 503 guard, 409 `documentCorrectionNotAllowed`, `recordReadOnly` (Cancelled), `recordArchived` | G11, TC-CLM-027 |
| s30 | Copy contract | Create copy (Cmd/Ctrl+Enter) | New Draft CR-000127 with carried fields and owner = me, Undo; dialog lists carried and not carried, notes a replaced legal entity (deleted, inactive, or none on the source) or a counterparty not carried; 409 `copyNotAllowed` (amendment), 422 `recordTypeInactive`. Archived notices mention Copy on main records only | G13, G16, TC-CLM-028 |
| s8 | Phase 3 · Delete | Delete | Applied amendment 409 `appliedAmendmentNotDeletable`; contract with an applied amendment 409 `recordHasAppliedAmendments`; a contract takes its non-applied amendments with it and Undo restores exactly those; a deleted amendment returns to the parent's Amendments tab; Undo refused with `recordArchived` or `amendmentInProgress`, with 409 when the parent changed since or was deleted (no orphan amendment). Delete moves the record's revision, so an older undo of it fails after Undo | G12, G14, TC-CLM-021/026 |
| s16 | Phase 3 · Versions drawer | Replace (signed documents, `clm.correct`) | s29; voided versions keep a "Voided" chip, the reason and "Replaced by version N", and stay downloadable | G11 |
| s1 | Phase 3 · Contracts list | Filters → Records (Contracts / Amendments / both), state filter with Terminated and Applied | Amendments hidden by default; with the filter each row says "Change · Amendment to CR-…"; search follows the filter; chips "In amendment", "Terminates on" in the State cell | G15, TC-CLM-021 |
| s11 | Phase 3 · profile contracts panel | Ended group | Expired, Terminated, Closed, Cancelled; amendments never listed | Spec 3 UI/UX, TC-CLM-029 |
| s23 | Phase 3 · Today | Today, Applying amendments fails, Run daily job now | Due amendments applied first (oldest date first, terminations first on the same date), a change dated on or after a Termination date cancelled by the system (`parent_not_accepting`); with the failure switch they keep waiting and the contract shows "Amendment could not be applied" | G6, G7, TC-CLM-025 |
| s18 | Workspace · Contract Package | Move up / Move down, Make primary, Move to Documents, New version, Edit, Remove, Versions, Add document | Reordered (focus kept), primary changed, removed with Undo; frozen notice while In signature, Signed badges and no write actions after signature; Test state · stale document write → `packageFrozen` / `documentSigned` / `packageClosed` / `recordArchived` | Document write rules, C7, C8, TC-CLM-013 |
| s6 | Phase 2 · Documents | Add to package | Lists only documents outside the package; new Contract and Schedule documents join the package while Draft or In review | C7, A-35 |
| s19 | Send for signature | Send (Cmd/Ctrl+Enter), guard links | In signature with Undo; or 422 per unmet item (`counterpartyRequired`, `legalEntityRequired`, `legalEntityUnavailable`, `primaryDocumentRequired`) | C8, C10, TC-CLM-012 |
| s20 | Record signature | Upload / pick a version, Signed on, Note, Record (Cmd/Ctrl+Enter) | Signed copy + snapshot, package Signed, Awaiting / Active / Expired, Undo; or `fileTooLarge` (client), `fileTypeUnsupported`, `packageFrozen` (stale pick), `signedOnInFuture`, 413 `fileTooLarge` / `storageQuotaExceeded`, 503 guard, guard 422s, `invalidTransition`, `recordArchived` | Sign refusal order, C4, C8, C11, C12, TC-CLM-014/017 |
| s21 | Close contract | Reason (2,000), Close (Cmd/Ctrl+Enter) | From Awaiting effective date, Active, Expired or Terminated: Closed with reason, Undo. A system cancellation of a waiting amendment moves the contract, so a stale Undo of close is refused | C1, C5, G6, TC-CLM-016/023 |
| s22 | Cancel contract | Cancel contract (Cmd/Ctrl+Enter), Keep contract (Esc) | Cancelled, read-only, Undo. On an amendment the parent's revision moves and its History names the cancel; Undo needs the parent live and unchanged, moves it again, and is refused when the parent's counterparty, legal entity or type no longer match (also for signature undo) | C1, C5, G14, TC-CLM-016/021 |
| s16 | Phase 2 · Versions drawer | — | Signed-copy version marked "Signed copy" with the frozen snapshot of both parties; no Upload new version on signed documents | C8, C11 |
| s11 | Phase 2 · profile contracts panel | State column, segmented All / In preparation / In force / Ended | Filtered rows in both sub-tabs; View all carries the group into the state filter | Spec 2 UI/UX, A-30 |
| s13 | Phase 2 · Roles | Signer | `clm.sign` row; Employee without `clm.sign` | A-28 |
| s23 | Test state: Today and the daily job | Today date, Hold the daily job, Run daily job now | States move by date with a "System" History entry; held job shows "State update pending" | C6, C17, TC-CLM-015, A-29 |

Excluded destinations (not drawn, clicking does nothing): the notifications bell, the topbar avatar menu, the topbar search (host global search; contracts are not indexed in the MVP, C-4), pagination beyond page 1, and the sidebar search. Dashed "Outside this prototype" markers (From template, Per-type fields) are notes, not buttons; the phase 2 markers, the phase 3 "Amend" marker and the Import marker are gone because those features are drawn now.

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

Phase 3 note on US-L6: a date edit on a signed contract now goes through an amendment or a Data Correction (G8); the correction re-evaluates the state at once.

### Epic J — Amendments and corrections (derived from spec 3)

| Id | Story | Acceptance (as drawn) | Refs |
|----|-------|----------------------|------|
| US-M1 | As an employee, I want to change the terms of a signed contract through an amendment, so that every new term has its own signed document. | Value, Expiration date and notice period read-only on a signed contract with "Start amendment"; a Draft change copies the parties, type and terms and keeps a baseline; it is reviewed, sent and signed like a contract; the contract changes only in the fields the change changes, on its Effective date, with "From amendment" in History. | G2, G4, G5, G6, G17, TC-CLM-021/022/029 |
| US-M2 | As an employee, I want to record a termination with its signed Termination Letter, so that the contract ends on the right day. | Termination needs its date, not after the Expiration date; while it waits the contract shows "Terminates on"; on its date the contract becomes Terminated (Ended group); a waiting termination is withdrawn by delete. | G7, TC-CLM-023 |
| US-M3 | As an employee, I want to record that an extension option was used, so that the new end date is on the contract without a signature. | Extension without Contract Package; Confirm extension checks the new date is later; applied at once or on its date; an Expired contract becomes Active. | G5, TC-CLM-024 |
| US-M4 | As a user, I want one negotiation at a time per contract, so that two amendments do not fight over one field. | One unsigned amendment, one open change or extension, one open termination; the blocked kind says which amendment is open, with a link. | G3 |
| US-M5 | As a user, I want amendments applied by date even when nobody is looking, so that the contract is right the next morning. | The daily job applies due amendments oldest first, terminations first on the same date, cancels what the contract no longer accepts, and shows "Amendment could not be applied" after a technical failure. | G6, G7, TC-CLM-025 |
| US-M6 | As an admin, I want to fix a wrongly entered value without inventing an amendment, so that the record matches the signed paper. | Correct data with changed fields and a mandatory reason; History shows the reason and each before → after; Undo. | G10, TC-CLM-020/030 |
| US-M7 | As an admin, I want to replace a wrongly scanned signed copy, so that the right file is the signed one. | Replace in the Versions drawer; the old version stays Voided with the reason; the new one keeps the signature snapshot. | G11, TC-CLM-027 |
| US-M8 | As an admin, I want to mark an applied amendment as wrong, so that History says it should not have been applied. | Void with a reason; the amendment stays Applied with a "Voided" chip; the contract keeps its values; applied amendments cannot be deleted. | G12, TC-CLM-026 |
| US-M9 | As an employee, I want to start a new contract from an existing one, so that I type less. | Copy creates a Draft with the carried fields; the dialog says what is not carried and when the entity or counterparty is replaced. | G13, TC-CLM-028 |
| US-M10 | As a user, I want amendments of an archived contract to stay put, so that archive keeps meaning read-only. | Archived parent: the amendment shows the parent-archived banner and refuses writes with `recordArchived`; signed amendments still apply on their date; the parent offers only Copy. | G16 |

## Assumptions (not decided by the spec)

Each item is a guess made only to draw the screen. Reject it freely.

| Id | Assumption | Why it was needed | How to check |
|----|-----------|-------------------|--------------|
| [ASSUMPTION A-02] | The list search simulates tokens per source (spec 4 E14): prefixes for record fields and profile names, whole words for version text; other prototype filters still match substrings. | The simulation skips hashing, scope and the 3-character minimum's edge cases. | Check against `findEntityIdsBySearchTokens` and `fieldPolicy.longTextFields` in the implementation PR. |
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
| [ASSUMPTION A-39] | The Amendments tab shows only on a signed contract or on one that already has amendments, and sits between Documents and History. | Spec 3 names the tab for main records but not when a Draft shows it or where it sits. | UX review. |
| [ASSUMPTION A-40] | The header has one "Start amendment" button that opens the dialog with the first allowed kind preselected; the Amendments tab has one button per allowed kind. | Spec 3 lists the three actions in `allowedActions`, not their layout. | UX review. |
| [ASSUMPTION A-41] | Locked commercial terms stay visible and disabled in Details, with the hint "Signed terms change only through an amendment or a Data Correction" and a "Start amendment" link; Correct data is a header action, not an inline link. | Spec 3 says read-only with a link; where Correct data sits is not stated. | UX review. |
| [ASSUMPTION A-42] | Data Correction offers existing profiles with profile view. Clearing the signed party is refused. | G8, C10 |
| [ASSUMPTION A-43] | With the Records filter on amendments, each list row has a second line "Kind · Amendment to / Termination of / Extension of CR-…". The "In amendment" chip in the list and the profile contracts panel opens the contract's Amendments tab. | Spec 3 says chips as in the header and amendments hidden by default, not how listed amendments name their parent. | UX review. |
| [ASSUMPTION A-44] | Screen 13b lists signed waiting amendments with their apply order, and a test switch "Applying amendments fails" stands in for a technical failure of the job. | The job and its failures are background behaviour. | — (prototype-only) |
| [ASSUMPTION A-45] | Copy opens the new Draft's Details with an Undo toast; Undo returns to the source. Starting an amendment opens the amendment's Details; its Undo returns to the parent's Amendments tab. Deleting an amendment also returns there. | Navigation after these actions is not stated. | UX review. |
| [ASSUMPTION A-46] | Archiving a contract with open amendments says in the toast and in History that they become read-only too and that signed ones still apply. | G16 states the effect, not whether the user is told. | UX review. |
| [ASSUMPTION A-47] | Documents of an applied amendment are read-only (`recordReadOnly`), like a Closed contract's; an extension's documents can never join a package (`packageClosed`). | G8 (3) lists applied with closed for metadata; the document write rules are said to use the same lock function. | Spec owner. |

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

Phase 3 (spec 3), found while drawing; open, interpreted as stated so the screens could be drawn:

13. **C-13 Review steps of an extension.** G5 replaces `send_to_signature`, `return_to_review` and `record_signature` on extensions by `confirm_extension` from Draft or In review, but does not say whether Start review and Return to draft stay. Drawn: they stay, so an extension can be reviewed before it is confirmed.
14. **C-14 Error key for a document correction on a Cancelled record.** G11 allows every state except Cancelled but names no key. Drawn: 409 `recordReadOnly`, as for other writes on a Cancelled record.
15. **C-15 Undo of deleting a signed amendment.** G14 says the restored amendment must "still fit G3". A signed waiting amendment is not unsigned, so only the one-open-per-group rule is checked (a waiting termination can be restored next to a Draft change). Drawn that way.
16. **C-16 Order of the termination guard items.** G7 names `terminationDateRequired` and `terminationAfterExpiration`, and the C10 addition names `parentNotAccepting`; the order is not stated. Drawn: date missing, then date after Expiration, then parent not accepting.
17. **C-17 Counterparty and entity edits of a signed contract by a `clm.sign` holder while the edit form also carries the locked terms.** G8 refuses value, dates and type with 409 but the form sends the whole record. Drawn: unchanged locked fields are ignored; only a changed locked field is refused: value, Expiration date and notice period first (`amendmentRequired`), then the Effective date (`effectiveDateLocked`), then the record type (`recordTypeLocked`).

## Verification

### Browser walk: not performed

A real browser could not launch in this sandbox. Playwright Chromium (`chromium_headless_shell-1228`, and `chromium-1228` with `--single-process`) aborted at startup with `FATAL: mach_port_rendezvous_mac.cc: bootstrap_check_in ... Permission denied (1100)` and crashpad `bootstrap_check_in ... Permission denied`. The macOS Seatbelt sandbox denies Mach port registration. **No screen was seen rendered. Themes, clipping, focus rings and pin placement were not checked visually.**

### Merged prototype

Send freezes the profile name, address and email. Edit the profile on s11 before signing, then inspect the signed version on s16. Return to review and resend to capture a newer identity. Direct signing uses the current profile. Screening and CRM links are optional.

The merged prototype passed jsdom checks for six roles, all seeded contracts, missing profile refusal, profile rename between send and signature, signature undo, resend and bulk handover with a cancelled contract.

Phase 3 jsdom checks also covered copying with and without profile access, inherited profile IDs, propagation and undo on a draft amendment, preservation of a previously signed amendment, refusal of parent changes during signing, and signing after a profile rename.

### Focused regression checks (runnable, jsdom 26.1, not a browser)

`regression-check.cjs` in this folder loads `index.html` in jsdom (the copy already installed at the repository root, no new dependency) and drives the `window.__clmApi` hook and the rendered frames. Run from the repository root:

```bash
node --test .ai/prototypes/clm-contract-repository/regression-check.cjs
```

Result on 2026-12-14 (Node 24.15): 10 tests, 10 passed, about 30 s. The same file against the `app.js` of commit `6d1fa3596c` fails 9 of 10 (the positive signature-undo control passes), so the checks catch each fixed regression.

Result on 2026-12-15 after the phase 4 review fixes: 20 tests, 20 passed, about 110 s. The three earlier phase 4 tests and seven new ones are listed at the end of the table.

| Test | Covers |
|------|--------|
| 1 | A system cancellation (`parent_not_accepting`) moves the parent, so a stale undo of close answers 409 and the contract stays Closed |
| 2a | Amendment cancel moves the parent and writes its History; Undo succeeds while the parent is unchanged and moves it again; after a parent correction Undo answers 409 |
| 2b, 2c | Signature undo of a waiting amendment is refused with 409 after the parent's counterparty was corrected (outdated parties); without that change it still works |
| 3a, 3b | Delete moves the record revision (an older transition undo fails after a cascade delete and its Undo); undo of an amendment delete is refused while its parent is deleted |
| 6 | Closing the parent leaves an unsigned amendment open; sign answers 422 `parentNotAccepting` with a guard link to s22; a manual cancel clears "In amendment" |
| 7 | Copy of a contract without a legal entity says so (not "inactive"); archived notices mention Copy on main records only; the Close dialog accepts Terminated |
| 8 | Data Correction refuses `abc`, `5.5`, `-1`, `3651` as notice period with an inline field error, writes nothing and propagates no `NaN`; `3` is written and rebases the Draft change; the dialog shows the inline error |
| 9 | A counterparty correction stores `{ from, to }` profile IDs and no profile name anywhere in History; for all six roles every frame renders, no duplicate ids, names shown to Admin, Employee and Signer, redacted for "No profile view", no History for the Data Team and "No clm.view"; switching back to Admin shows names again; "Correct data" only for Admin; no script errors |
| Phase 4: mixed import | Draft and signed rows, an independent 413 row, review permissions, `confirm_import` and its Undo, `reviewRequired` on amendments |
| Phase 4: list search | No text before the backfill, text match after backfill and worker, voided version excluded, profile names only with profile view, archived sub-tab |
| Phase 4: signed import refusals | `counterpartyRequired`, `legalEntityRequired` with nothing stored; failure and retry of extraction without changing the record revision |
| Review: import signing locks | Send and Record signature hidden and refused with 409 `reviewRequired` on an imported draft, nothing stored; allowed after `confirm_import`; a cancelled import answers `recordReadOnly`, shows no notice and leaves the Needs review filter; archived answers `recordArchived` |
| Review: deleted rows and settings | The no-type notice links to `#s9` for administrators only; a deleted import shows "Deleted", is skipped by the batch and refused with `importDeleted` on a direct retry; Restore (with `clm.delete`) or Import again with a new key |
| Review: lost response | The server commits while the page gets no answer; a replay with the same key returns the same contract; without permission it answers 403 and names nothing; changed settings answer `idempotencyKeyReused` |
| Review: backfill | The worker ignores versions stored earlier; the backfill queues live versions as uploader or owner, fails `no_authorized_actor` without either, skips voided ones, and a second run does nothing; a retry runs as the current user |
| Review: shared bytes | A signed copy of a pending version joins its request; the backfill and worker never ask twice for the same bytes; a correction is requested when written |
| Review: stale and slow | No retry while fresh; a retry on a stale request makes the old result stale and ignored; a slow extraction stays pending without a reason; partial and truncated are flags on ready text |
| Review: search semantics | Words must fall in one source; metadata matches word beginnings, text only whole words; short words and the profile email do not match; a voided version or deleted record never matches although its token row remains; undo restores; words past 20,000 characters are not found |

### Earlier non-visual DOM check (jsdom 26.1, not a browser)

On 2026-12-14, jsdom checks passed for an unassigned draft, profile prefill, assignment and clearing, role restrictions, preserving a hidden reference, profile reuse and rename, duplicate review, contacts and screening expiry. Signature is outside this prototype. A second run the same day passed for the review comments: the "Contracts" group first with Contracts above Counterparties, no "Customers" breadcrumb, Hand over only at the Owner field, bulk hand over of two contracts with one note (History entry on each, `ownerUnchanged` when the new owner already owns one), a simulated conflict that skips one contract while the other two are handed over (skipped alert, toast without Undo), no checkboxes in Archived Contracts or for a role without `clm.manage`, and the roles note on screen 13.

The following checks are historical results from 2026-12-11, before the profile revision. Superseded scenarios have been removed. The prototype uses simulated in-memory data. jsdom does not verify layout or paint.

| Check | Result |
|-------|--------|
| All 34 frames render (27 before phase 3, 21 before phase 2), no script errors, no duplicate ids (also with the remove and entity-delete dialogs open and with an archived record), icon-only buttons have aria-labels | Pass |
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
| Phase 3 seeds: CR-000110 Terminated with applied CR-000111 and CR-000120, CR-000113 "In amendment" and "Terminates on", amendment banners naming the parent and what was applied | Pass |
| G8 locks (TC-CLM-019): value, dates, notice and type disabled with the amendment hint and link; `amendmentRequired`, `effectiveDateLocked`, `recordTypeLocked`; parties frozen while an amendment is In signature (`termsFrozen`); counterparty and entity edits reach Draft amendments | Pass |
| Start amendment (TC-CLM-021): per-kind availability and reasons, G3 `amendmentInProgress` with link, `amendmentNotAllowed`, `extensionNotApplicable`, Draft copy with baseline, Undo; amendment Details per kind with Proposed changes | Pass |
| Amendment lifecycle and apply (TC-CLM-022/023/025): review, send, sign; apply at signature or by the daily job; only changed fields written; History "From amendment" on both; terminations first; system cancel `parent_not_accepting`; Terminated; "Applying amendments fails" switch; G17 rebase after a correction | Pass |
| Extension (TC-CLM-024): no package tab, Confirm extension guards (`extensionNotLater`, `legalEntityUnavailable`), applied at once or later, Expired → Active, no Undo | Pass |
| Data Correction (TC-CLM-020/030): `clm.correct` only, reason required, `correctionNoChanges`, history with reason and before → after, state re-evaluated, propagation to amendments, Undo | Pass |
| Void and delete (TC-CLM-026): void keeps Applied with chip and reason, `amendmentAlreadyVoided`, Undo; `appliedAmendmentNotDeletable`, `recordHasAppliedAmendments`; cascade delete of non-applied amendments and exact Undo; Undo refused by G3 and archive | Pass |
| Replace version (TC-CLM-027): new current version keeps the snapshot, old one Voided and kept, refusals, Undo | Pass |
| Copy (TC-CLM-028): carried / not carried lists, owner = me, Draft, replaced entity note, `copyNotAllowed` on amendments, `recordTypeInactive`, Undo | Pass |
| Archive (G16, TC-CLM-029): archived parent banner on amendments, writes `recordArchived`, job still applies signed amendments, only Copy offered | Pass |
| List and profile (G15): Records filter (Amendments, chip, search follows it), "Show in the Contracts list" by parent, state filter with Terminated and Applied, profile Ended group, chips in the State cell | Pass |
| s24 to s30 render, dialogs wired for Cmd/Ctrl+Enter and Escape, no duplicate ids, labelled icon buttons | Pass |
| Review fixes (2026-12-14): undo of a correction refused with `termsFrozen` once a reached amendment is In signature, refused with 409 when a reached amendment changed since, otherwise restores only the propagated or rebased fields with a new revision and History on each; undo after a title correction keeps later amendment edits; void on an archived main record `recordArchived` first; replace with the guard switch on answers 503 before `fileTypeUnsupported`; undo of an amendment delete refused after the parent changed; applied amendments allow handover but no document writes, and amendments of an archived parent allow neither; parent PUT moving parties and value while an amendment is In signature answers `termsFrozen` first; amendment party PUT follows the lock order (`recordReadOnly`, `amendmentSigned`, `termsFrozen`, then `amendmentFieldLocked`); termination Details show the parent's terms; failed applies not counted as moved; seed created dates follow the numbers | Pass |

**Not verified:** visual rendering in light and dark themes; dialog and drawer clipping; real Tab order and visible focus; Enter/Space activating native links (browser behavior, not emulated by jsdom); pin coordinates, re-anchoring and deletion tombstones; the file download produced by export. A reviewer should open `index.html` in a browser and walk through screens 1 to 14 and 4c to 4g, 13b in both themes before relying on this prototype. Phase 2 visuals not seen: the Contract Package rows with move buttons, the wide Record signature dialog and its preview, the segmented control's pressed state, the badges in the State cell. Phase 3 visuals not seen: the amendment banner, the chips next to the state badge, the disabled locked fields with their hint, the Proposed changes block, the Correct data dialog, and voided versions in the drawer.

## Limitations

- The HTML illustrates flow and layout; it is not a production implementation.
- Icons use an embedded SVG sprite instead of `lucide-react`.
- Text is hardcoded instead of translated through `useT()`; no `apiCall`, no `CrudForm`, no `DataTable` code.
- Sample records are synthetic and fictional.
- `tokens.css` is generated. Refresh it with the skill's `sync-tokens.mjs` script rather than editing it (checked current on 2026-12-11).
- Illustrative only: downloads, the file picker (a fixed list of fictional files, one of them over 25 MB), the conflict, the upload guard, the server 413 cases and the missing entity or type (test switches), the CHF currency deactivated after load, and list search matching (simplified tokens without hashing or organization scope). Phase 4: the text worker and backfill buttons, the "Requests over 10 min old" and "Response lost" switches, request generations instead of attachment extraction ids, and import keys held in memory instead of a table. Phase 2: the Today date and daily job, the stale-request controls, the signature file preview (an icon, not the file), and Undo validity (a revision counter instead of `updated_at`). Phase 3: the apply failure switch, the order of due amendments shown on 13b, and the `window.__clmApi` hook used only by the DOM checks (including `regression-check.cjs`) to send requests the UI would not offer.
- `app.js`, `clm.css` and `regression-check.cjs` are prototype additions next to the template files; `prototype.js` is unchanged.
