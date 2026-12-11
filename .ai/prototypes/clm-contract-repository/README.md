# CLM phase 1: Contract Repository — interactive backend prototype

A static, pre-implementation prototype of phase 1 of the `clm` module. It shows the flow and layout for review and anchored comments. **All data is fictitious** (companies, people, users, identifiers). The prototype **does not show that users want this, and it does not show that the spec is ready to implement**. It is a rejectable proposal for how the spec could look on screen.

## Sources

- `.ai/specs/2026-12-08-clm-1-contract-repository.md` (spec 1, phase 1: UI/UX, API Contracts, error keys, A-numbers, TC-CLM-001..010)
- `.ai/specs/2026-12-08-clm-0-contract-repository-roadmap.md` (spec 0: boundary, phasing, what is not in phase 1)
- `.ai/specs/briefs/2026-12-08-clm-contract-repository.md` (brief)

The decisions taken during the prototype review were applied to spec 1 and spec 0 on 2026-12-11 (see their Changelogs). The story map below exists only in this README.

## Actors, starting conditions, success outcome

- **Actors:** a sales employee (`clm.view` + `clm.manage`), an administrator (all `clm.*`, including `clm.delete` and `clm.settings.manage`), a user with company and person view but without `customers.deals.view` (role "No deals view"), a user without CRM view features, and a CRM user without `clm.view`.
- **Starting conditions (fixtures):** one organization. Seeded record types (NDA, Master Service Agreement, Sales Contract, Other) plus an inactive tenant type (Distribution Agreement). Three of our legal entities: Arcmoor Systems Sp. z o.o. (default), Arcmoor Systems GmbH, and Arcmoor Trading Ltd (inactive). Five CRM companies, five people, three deals. Eight contracts CR-000116 to CR-000124. CR-000120 is missing on purpose: numbers can have gaps. CR-000116 is owned by Karol Mich, who has no `clm.view` (former owner, C-9). No contract starts archived. Active currencies are EUR, PLN and USD. The signed-in user is Anna Nowicka (admin).
- **Success outcome of the primary journey:** a contract exists with a CR number, our legal entity, one CRM counterparty (or none), value, dates and owner. Its files sit inside it with numbered versions. Ownership changed hands with a note that History shows. The contract can be found from the list search and from the linked CRM record. Global contract search is post-MVP (C-4).

## How to open and reset

Open `index.html` directly in a browser, or serve this directory on localhost:

```bash
python3 -m http.server 8899 --bind 127.0.0.1
```

Keep the server attached to the terminal and stop it when you finish. **Reset** in the toolbar, or on screen 13, restores all fixtures and the admin role. State lives only in memory: a page reload also resets it. The only thing kept between reloads is review comments, through the template's comment engine.

Prototype-only controls sit in dashed amber boxes labelled **Test state**: the role selector, Reset, and per-screen switches that simulate server conditions such as a conflict, the upload guard, a file too large, a full storage quota, a missing legal entity or no active record type. They are not product UI.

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
| s2 | 2a first run, 2b no results, 2c no access | Settings link in the info banner (admins only) / New contract / Clear search / — | s10 / s3 / s1 | Edge cases, A27, C-10 |
| s3 | New contract `/backend/clm/records/create` | Create with errors | Inline `dateRangeInvalid`, `currencyInvalid`, `amountPrecision`, then correct and save | A14, A16, A31, A37, TC-CLM-001/006 |
| s3 | | Create valid | Record CR-000125 (next) added; s4 with toast | |
| s3 | | Contract concerns set to Company / Person / Deal | One CRM picker for that kind appears; changing the kind clears the previous pick; a deal shows its companies and people as a hint | A-23, P-1 |
| s4 | Workspace · Details | Save | Saved + History entry; or inline errors; with the conflict test state on, s17. Without CRM view the kind and picker are read-only and the existing link is kept unchanged | UI/UX Workspace, TC-CLM-003/009, C-1 |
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
| s11 | CRM company/person/deal · Contracts tab | Sub-tabs Contracts / Archived Contracts | Linked active contracts / linked archived contracts only | C-8, A-24 |
| s11 | | Company or person host | Also lists contracts linked to its deals with "via deal <title>" (Velloran Foods: CR-000123 through "Velloran 2027 supply renewal"; Marta Kielan: the same). Role "No deals view": direct links only | P-1, spec 1 A16 deal matching |
| s11 | | Contract link / View all / New contract | s4 / s1 filtered by the CRM id (same sub-tab, same rows; a deal-matched row shows the company or person with "via deal <title>" in the counterparty column) / s3 prefilled; New contract disabled with a hint when no type is active | TC-CLM-010, C-10 |
| s12 | Global contract search: post-MVP note | Links to the list search and s14 | s1 / s14. No search palette, no contract hits | C-4 |
| s13 | Test state: roles | Pick role, Reset | All screens re-render for the role | A27, A16 |
| s14 | Phase boundary | See marker | s1 / s2 / s3 / s4 / s6 / s12 (global contract search, post-MVP) | Spec 1 Out of scope, spec 0 Phasing, C-4, C-11 |

Excluded destinations (not drawn, clicking does nothing): host CRM tabs other than Contracts (Overview, People, Deals, Activities), the notifications bell, the topbar avatar menu, the topbar search (host global search; contracts are not indexed in the MVP, C-4), pagination beyond page 1, and the sidebar search. Dashed "Outside this prototype" markers (Import, State filter, From template, Send for signature, Amend, Contract state, Signature status, Per-type fields) are notes, not buttons.

## Story map (derived from spec 1 for this prototype; not an accepted requirement)

Spec 1 has no user stories. This map was derived from its UI/UX, API Contracts, Edge Cases and TC-CLM sections so that the screens can be traced. Nobody has accepted it as a requirement.

### Epic A — Find a contract

| Id | Story | UX acceptance criteria | Spec refs |
|----|-------|------------------------|-----------|
| US-A1 | As a sales employee, I want one list of all contracts with number, title, type, counterparty, our legal entity, value, dates, owner and document count, so that I can see what exists without opening each one. | Default sort is updated, newest first. Value shows amount and currency. An inactive type or entity shows a badge. No state column. | UI/UX Records list, A16, A37, TC-CLM-003 |
| US-A2 | As a sales employee, I want to search by record number, title or description words, so that I find a contract I half remember. | Placeholder "Search by number, title or description". No match shows an empty state with Clear. Never searches document text or counterparty names in phase 1. | A42, TC-CLM-002 |
| US-A3 | As a sales employee, I want to filter by type, owner, company/person/deal, our legal entity, currency and value range, and effective/expiration ranges, and to sort, so that I can narrow a long list. | Value range is locked until a currency is chosen (API 400 otherwise). Value sorting is offered only with a currency filter (C-2). The owner filter also lists former owners, marked "no access" (C-9). Active filters show as removable chips. Title is not sortable. | API GET /records, TC-CLM-002 |
| US-A4 | As a first user, I want the empty list to tell me what to do next, so that I can start. | Empty state "No contracts yet" with New contract. No active legal entity: info banner with a settings link, only for `clm.settings.manage`; creating still works. No active type: New contract disabled with a hint (settings link for admins, "Ask an administrator to enable a contract type" for others). | Edge cases, C-10 |
| US-A5 | As a user without Contracts access, I want a clear no-access page, so that I know why I can't see contracts. | No sidebar entry. A direct URL shows access denied naming `clm.view`. | A27 |
| US-A6 | **Post-MVP (C-4).** As a sales employee, I want global search to find a contract by number or title, so that I can jump to it from anywhere. | Not in phase 1; s12 is a note and s14 lists it. | Search, TC-CLM-002 |
| US-A7 | As a sales employee, I want archived contracts out of my main list but still reachable, so that the list shows what is current. | Sub-tab "Archived Contracts" next to the main list. | C-8 |

### Epic B — Record a new contract

| Id | Story | UX acceptance criteria | Spec refs |
|----|-------|------------------------|-----------|
| US-B1 | As a sales employee, I want to create a contract with a type and title, so that it gets a permanent CR number. | Type and title are required. The number is assigned on save, never reused, and may have gaps. Submit is blocked with an alert when no active type exists. | A12, A14, Edge cases |
| US-B2 | As a sales employee, I want our signing entity preselected and CRM links offered, so that parties are recorded with little typing. | The default entity is preselected; "None" keeps none. "Contract concerns" (None, Company, Person, Deal) comes first; then one picker for that kind is shown. Choosing a kind without a pick is an inline error. Kinds whose CRM names the user cannot view are not offered. Warning when no entity exists. | A16 (changed, P-1), A31 |
| US-B3 | As a sales employee, I want to enter value, dates and notice period with immediate correction hints, so that saved terms are valid. | Inline errors `dateRangeInvalid`, `currencyInvalid`, `amountPrecision`. The form keeps my values; correct and save again works. Notice is 0 to 3650 in days, weeks or months. | A18, A20, A37 |
| US-B4 | As a sales employee, I want to choose the owner from eligible users only, so that ownership is valid. | Only active users with `clm.view` are listed; the default is me. | A27, API owners |

### Epic C — Work on a contract

| Id | Story | UX acceptance criteria | Spec refs |
|----|-------|------------------------|-----------|
| US-C1 | As a sales employee, I want a workspace header with number, title, type and owner and tabs Details, Documents, History, so that one page holds the whole contract. | Actions shown per permission: Hand over and Archive / Unarchive (`clm.manage`), Delete (`clm.delete`). No History action; History is a tab (C-3). | UI/UX Workspace, A4, C-3 |
| US-C2 | As a sales employee, I want to edit the details, so that the record stays correct. | Owner is not editable here (Hand over instead). Saving adds a History entry. Cancel discards the draft. | PUT /records |
| US-C3 | As a sales employee, I want to be warned when the record's type or entity is inactive, so that I understand why it is not offered elsewhere. | Warning alert; the record keeps the value; a changed value must be active. | A32, Edge cases |
| US-C4 | As a sales employee, I want to know when someone else saved first, so that I don't overwrite their work silently. | 409 opens a dialog: Reload latest (discards my draft) or Keep editing. Keyboard: Cmd/Ctrl+Enter reloads, Esc keeps editing. | optimistic lock, TC-CLM-003 |
| US-C5 | As a contract owner, I want to hand the contract over with a note, so that the next owner and History know why. | Only eligible users are listed. Same owner gives 422 `ownerUnchanged`; ineligible gives 422 `ownerInvalid`. Note up to 2,000 characters. Cmd/Ctrl+Enter submits, Esc cancels. | reassign-owner, TC-CLM-008 |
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

### Epic F — Contracts from CRM

| Id | Story | UX acceptance criteria | Spec refs |
|----|-------|------------------------|-----------|
| US-F1 | As a sales employee on a company, person or deal page, I want a Contracts tab, so that I see that customer's contracts. | The 20 newest by update, with number+title link, type, owner, expiration and documents. A company or person tab also lists contracts of its deals, marked "via deal <title>", for users who can view deals. Absent without `clm.view`. | CRM tab, A16, TC-CLM-010 |
| US-F2 | As a sales employee, I want "New contract" and "View all" from that tab, so that I start or browse in context. | New contract is hidden without `clm.manage` and prefills the CRM id and default entity. View all opens the list filtered by that id. | CRM tab |
| US-F3 | As a user without CRM view features, I want to see that a link exists without its name, so that nothing the CRM hides leaks. | "Linked company / person / deal" in the list, workspace and form. | A16, TC-CLM-009 |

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
| US-H1 | Roles: admin `clm.*`; employee `clm.view` + `clm.manage`; menus and actions follow features, never role names; visibility is organization-wide for `clm.view` holders. | A6, A27 |
| US-H2 | No later-phase capability is presented as working. Markers show where it would appear. | Spec 1 Out of scope, spec 0 Phasing |
| — | Every dialog: Cmd/Ctrl+Enter submits, Escape cancels. Icon buttons have aria-labels. Focus moves into a dialog when it opens. | UI/UX |
| — | Every write to an existing record carries the lock; conflicts surface as a dialog, never a silent overwrite. Undo exists for create, update, handover, delete and document writes. | Commands, API Contracts |
| — | Error messages are specific and translated; the `clm.errors.*` key is in each message's tooltip for reviewers only. | Validation and error keys |

## Assumptions (not decided by the spec)

Each item is a guess made only to draw the screen. Reject it freely.

| Id | Assumption | Why it was needed | How to check |
|----|-----------|-------------------|--------------|
| [ASSUMPTION A-01] | The counterparty column shows the one linked company, person or deal, with its kind as a second line; under a company or person filter a deal-matched row shows that company or person with "via deal <title>". | Follows P-1 (one link per record) and the deal-matching decision; now in spec 1 UI/UX. | — |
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
| [ASSUMPTION A-12] | "New contract" from a CRM tab sets Contract concerns to that tab's kind and preselects the CRM record. | Spec: "CRM id prefilled"; P-1 links one kind. | Product decision. |
| [ASSUMPTION A-13] | Without CRM view features, Contract concerns and the CRM picker are read-only and the existing link is kept unchanged on save (sent as hidden values in the prototype). | Confirmed by C-1 (2026-12-11). | — |
| [ASSUMPTION A-14] | Undo toasts stay until dismissed in the prototype; the product's undo window is unknown. | Not stated. | Check the platform undo toast. |
| [ASSUMPTION A-15] | The value range inputs are disabled until a currency is chosen. | The API answers 400; preventing it in the UI is a choice. | UX review. |
| [ASSUMPTION A-16] | List filters offer inactive types and entities, marked "(inactive)". | Not stated. | Product decision. |
| [ASSUMPTION A-17] | Settings appear in a sidebar group "Settings · Module configs". | The real product has a separate settings area; placement in the prototype is for click-through. | Compare with `Settings → Module Configs` navigation. |
| [ASSUMPTION A-18] | Obsolete: global contract search is post-MVP (C-4); s12 no longer draws a search palette. | — | — |
| [ASSUMPTION A-19] | Superseded by C-10: the list shows an info banner for a missing active legal entity, only to `clm.settings.manage` holders. | — | — |
| [ASSUMPTION A-20] | The handover picker includes the current owner, marked, so `ownerUnchanged` can occur. | Alternative: exclude the current owner. | UX review. |
| [ASSUMPTION A-21] | Details uses the same Contract concerns control as create; changing the kind on an existing record clears the old link when saved. | Follows P-1. | Spec owner. |
| [ASSUMPTION A-22] | Superseded by C-9: the owner filter lists eligible users plus every current owner; former owners carry a "no access" badge. | — | — |
| [ASSUMPTION A-23] | **Decided 2026-12-11 (product owner), applied to the prototype and spec 1:** a record links at most one CRM counterparty: a company, a person or a deal. With kind Deal and a deal picked, Create and Details show a read-only hint listing the deal's companies and people (P2 `dealParties`, `GET /api/clm/deal-parties`, names gated by their view features); nothing derived is stored. | Product owner's direction during the prototype review (P-1). | — |
| [ASSUMPTION A-24] | **Decided 2026-12-11 (product owner), applied to the prototype and spec 1 (2026-12-11):** the CRM Contracts tab has its own sub-tabs "Contracts" and "Archived Contracts" (same pattern as the main list); archived contracts appear only in the second. | C-8 only said they leave the main list. | — |
| [ASSUMPTION A-25] | **Confirmed 2026-12-11 (product owner), applied to the prototype and spec 1 (2026-12-11):** Delete stays available on an archived contract for `clm.delete` holders; Archive has no confirmation and shows no Undo toast (Unarchive reverses it; undo stays available through command history). Spec 1 states the same in A43 and UI/UX Workspace. | C-8 lists read-only behaviour but not delete or confirmation. | — |
| [ASSUMPTION A-26] | **Decided 2026-12-11 (product owner), applied to the prototype and spec 1 (2026-12-11):** an administrator can set and unset the default ("Set as default" / "Remove default", or the form switch), with Undo for unset. With no default the create form preselects no entity (the entity is optional). The default still can't be deleted; the message says to remove the default or set another entity as default first. Once unset it can be deleted like any other entity. | C-7 (1) stated the rule without saying whether the default can be removed. | — |
| [ASSUMPTION A-27] | **Decided 2026-12-11 (product owner), applied to the prototype and spec 1 (2026-12-11):** deleting a legal entity always asks for confirmation (Cmd/Ctrl+Enter, Escape). Unused: a plain confirmation; in use: the contract count and the user's responsibility. Undo after delete. | C-7 (3) only required confirmation for entities in use. | — |

### Proposed changes from the prototype review

- **P-1 One counterparty kind per record** (product owner, 2026-12-11, applied to the prototype and spec 1 (2026-12-11)). The form asks first what the contract concerns (None, Company, Person, Deal) and then shows one picker. It replaces A16's three independent links with deal prefill. Checked against the CRM model: a person has an optional company (`customer_person_profiles.company_entity_id`) and may be linked to several companies (`customer_person_company_links` with `is_primary` and `employment_status`); a deal links several companies and several people (`customer_deal_companies`, `customer_deal_people`). Consequences, as decided: (1) a contract linked to a deal **does** appear on the Contracts tab of each of the deal's companies and people, marked "via deal <title>", for users holding `customers.deals.view` and the view feature of that tab's kind; others see direct links only (spec 1 A16, deal matching through P2 `dealIdsFor`, at most 200 deals per company or person, the most recently updated first, with a hint above the cap); (2) the `company_id` / `person_id` / `deal_id` columns stay, with `counterparty_kind` deciding which one is required; (3) the list filters `companyId` and `personId` **include** deal-linked contracts under the same rule as (1); (4) `dealDefaults` in P2 is no longer needed; P2 gains `dealParties` for the read-only deal hint (A-23).
  - **Storage decided 2026-12-11 (product owner), applied to spec 1 (2026-12-11):** one `counterparty_kind` column plus the three id columns `company_id`, `person_id`, `deal_id` kept. The id matching the kind is required unless kind is `none`. The three columns stay so that a later phase can make more than one link required or optional without a migration.
  - **Details decided 2026-12-11 (product owner), applied to the prototype and spec 1 (2026-12-11):** `counterparty_kind` is required, with values `none`, `company`, `person`, `deal`. `none` shows no picker and all three id columns stay null. Any other kind shows one required picker for that kind, and the id matching the kind is required. `counterparty_kind` and all three id columns ship in phase 1; the UI fills only the column of the chosen kind. A user without CRM view features can create a contract only with `none`; a kind is offered only with its `customers.*.view` feature. Editing an existing link without CRM view follows C-1 (the link is kept unchanged). This also covers phase 4 import of contracts without a recognized counterparty (`none`).

## Contradictions or missing decisions found while drawing

These were gaps in the spec. Decisions taken on 2026-12-11 are recorded per item; the prototype and spec 1 apply them (2026-12-11).

1. **C-1 Editing a linked record without CRM view.** TC-CLM-002 rejects a link "without the CRM view feature" with 422, and `PUT` carries the create fields. The spec keeps an unchanged value in a deactivated currency, but says nothing about unchanged CRM links. A user with `clm.manage` but without `customers.*.view` (the A16 case) may be unable to save any linked record. The spec also does not say whether omitting the field clears the link. **Decided 2026-12-11 (spec owner), applied to the prototype and spec 1 (2026-12-11):** carry the currency rule over to CRM links. An unchanged link is kept without the CRM view check; 422 only when a link is set or changed. A field absent from `PUT` means "unchanged"; explicit `null` clears the link. The UI keeps the picker read-only (A-13). With P-1 this applies to the single kind + id pair.
2. **C-2 Sorting by value across currencies.** `valueAmount` sort is offered without a currency filter, which orders 1,000 USD and 1,000 PLN as equal. **Decided 2026-12-11 (spec owner), applied to the prototype and spec 1 (2026-12-11):** `sort=valueAmount` without `currency` returns 400, matching the value range rule. In the UI the Value header is sortable only after a currency is chosen, with a hint on the header.
3. **C-3 "History" action and History tab.** The workspace header lists a History action and a History tab. The spec does not say what the action does beyond the tab (drawer? scroll?). **Decided 2026-12-11 (spec owner), applied to the prototype and spec 1 (2026-12-11):** remove the History action from the workspace header; keep only the History tab.
4. **C-4 Two searches, two field sets.** The list `search` covers number, title and description. Global search tokenizes every text column of the record, encrypted ones included (Search section). Users can get a global hit that the list search does not return, and the spec does not say whether that is intended. Finding: in phase 1 `clm_records` has only three free-text columns (`record_number`, `title`, `description`), so both searches cover the same fields apart from possible enum hits. **Decided 2026-12-11 (spec owner), applied to the prototype and spec 1 (2026-12-11):** remove global search for contracts from the MVP (s12 and the global-search parts of US-A2 go out of scope) and implement it later. The list `search` (A42) stays. How spec 1 implements this: it keeps a policy-only `clm:contract_record` entry in `search.ts` with `enabled: false`. The query index writes the search tokens for the record whether or not such an entry exists, so the list search works either way; the entry applies the field policy to those tokens and keeps contracts out of global search for every caller, superadmins included (without any entry, superadmins would get untitled hits). TC-CLM-002 asserts that the global search endpoint returns no contract hits.
5. **C-5 Counterparty column.** In spec 1 a record can link a company, a person and a deal, and the single "counterparty" column does not say which name(s) to show. P-1 resolves this if accepted. **Closed 2026-12-11:** resolved by P-1; the column shows the linked record named by `counterparty_kind`, with the kind as a second line.
6. **C-6 Upload size limit.** The 413 comes from the attachments service. The limit users see is not stated, so the error copy can't name it. Finding: attachments returns 413 for two cases, per-file size (default 25 MB, `OM_ATTACHMENT_MAX_UPLOAD_MB`, `resolveDefaultAttachmentMaxUploadBytes()` in `attachments/lib/upload-limits.ts`, code `max_upload_size`) and tenant quota (default 512 MB, `OM_ATTACHMENT_TENANT_QUOTA_MB`, code `quota_exceeded`). **Decided 2026-12-11 (spec owner), applied to the prototype and spec 1 (2026-12-11):** (1) P1 exposes the limit (e.g. `limits(ctx)` → `{ maxBytes }`); the upload dialog shows "Max 25 MB" and rejects an oversized file in the browser before sending. (2) Two error keys: `clm.errors.fileTooLarge` naming the limit, and `clm.errors.storageQuotaExceeded` telling the user to contact an administrator. (3) No CLM-specific limit in phase 1; the attachments limit applies. Prototype: limit caption on s15 and two test-state switches instead of one.
7. **C-7 Error precedence for legal entity delete.** For the default entity that is also in use while others exist, both `legalEntityDefaultDelete` and `legalEntityInUse` apply. The order is not stated; the prototype reports the default rule first. **Decided 2026-12-11 (product owner), applied to the prototype and spec 1 (2026-12-11):** (1) The default entity cannot be deleted; the message tells the user to set another entity as default first. (2) An entity in use by contracts **can** be deleted; `legalEntityInUse` as a delete block goes. Contracts keep the deleted entity's data (soft delete, the row stays readable for display); an administrator can change the entity later in the contract's Details. (3) Before deleting an in-use entity the confirmation dialog states the number of contracts using it and that updating those contracts is the user's responsibility. Implied, to confirm in spec 1: the Details picker does not offer deleted entities but keeps an unchanged deleted one on save (as with deactivated currencies); list and Details show a "deleted" badge next to it.
8. **C-8 Document removal policy.** Removal needs `clm.manage` and is undoable. The spec does not decide confirmation or the undo window. **Decided 2026-12-11 (product owner), applied to the prototype and spec 1 (2026-12-11):** (1) Remove asks for confirmation naming the document and its version count; Cmd/Ctrl+Enter and Escape. (2) Undo of Remove uses the platform's standard undo (toast and command history), no CLM-specific window. (3) Once confirmed, Remove is final; no extra retention or archive behaviour for removed documents. (4) **Archive** is a separate, contract-level action: it moves the contract out of the main list and can be reversed at any time (Unarchive), after which the user works on the active contract as before. Archived contracts appear in a separate sub-tab of the contracts list named **"Archived Contracts"**. Settled the same day: an archived contract is read-only until unarchived; Archive and Unarchive need `clm.manage`; a contract can be archived at any time, with no extra logic tied to phase 2 lifecycle states; the platform undo of Remove works until the files are finally deleted.
9. **C-9 Owner filter and former owners.** An owner who loses `clm.view` keeps their records (Edge cases), but `/api/clm/owners` lists only eligible users. The spec does not say how the owner filter finds those records. **Decided 2026-12-11 (spec owner), applied to the prototype and spec 1 (2026-12-11):** the owner filter lists eligible users plus every user who currently owns at least one record; former owners carry a "no access" badge. `/api/clm/owners?for=filter` returns that set; without the parameter the endpoint stays as is, so the hand-over dialog (s5) offers only eligible users.
10. **C-10 First-run list.** Empty states "with settings links" are listed in i18n, but the list page behavior with no types or entities is only specified for the form. **Decided 2026-12-11 (spec owner), applied to the prototype and spec 1 (2026-12-11):** (1) no records: empty state "No contracts yet" with New contract (as s2a). (2) No active legal entity: an info banner above the list with a link to legal-entity settings, shown only to `clm.settings.manage` holders; creating contracts still works (the entity is optional). (3) No active record type: New contract is disabled with a hint; admins get a link to type settings, others "Ask an administrator to enable a contract type".
11. **C-11 Expectation gap with the brief.** The brief's slice 1 lists contract state, document-text search and import. Spec 1 (phase 1) defers them to phases 2 and 4, consistent with spec 0. Readers of the brief may expect more than phase 1 delivers. Screen 14 states this. **Decided 2026-12-11 (product owner):** the brief stays as it is (already in an open PR); later phases are expected to follow quickly. Screen 14 remains the place that states the gap, and now also lists global contract search as post-MVP (C-4; applied to the prototype).
12. **C-12 Deal prefill on edit.** A16 says "choosing a deal prefills"; whether this applies when editing an existing record is open in spec 1. P-1 removes the prefill if accepted. **Closed 2026-12-11:** resolved by P-1; there is no deal prefill.

## Verification

### Browser walk: not performed

A real browser could not launch in this sandbox. Playwright Chromium (`chromium_headless_shell-1228`, and `chromium-1228` with `--single-process`) aborted at startup with `FATAL: mach_port_rendezvous_mac.cc: bootstrap_check_in ... Permission denied (1100)` and crashpad `bootstrap_check_in ... Permission denied`. The macOS Seatbelt sandbox denies Mach port registration. **No screen was seen rendered. Themes, clipping, focus rings and pin placement were not checked visually.**

### Non-visual DOM check (jsdom 26.1, not a browser)

The prototype scripts (engine + `app.js`) were run in jsdom on an `http://127.0.0.1` origin. Clicks and keys were driven by dispatched events. jsdom does no layout or paint. Results: **158 of 158 checks passed** (rerun 2026-12-11 after adding deal matching on CRM tabs and list filters; before that 146 of 146 after applying C-1 to C-10, the P-1 details and the product owner's decisions on A-24 to A-27; previously 81 of 81). Earlier runs found and fixed two defects (duplicate element ids from the Details form behind dialogs, and modal heading ids colliding with `up-title` / `rn-title`). jsdom logs one "navigation not implemented" message when the comment export clicks its `blob:` download link; that is the template engine's download, not a check failure.

| Check | Result |
|-------|--------|
| All 21 frames render, no script errors, no duplicate ids (also with the remove and entity-delete dialogs open and with an archived record), icon-only buttons have aria-labels | Pass |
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
| Deal matching (P-1 consequences 1 and 3): Velloran Foods tab lists direct CR-000117 and CR-000123 "via deal Velloran 2027 supply renewal" (count 3 with CR-000126); the company filter shows CR-000123 with the company as first line and "via deal …" as second; person Marta Kielan's tab and `personId` filter list CR-000123 via deal; the deal's own tab lists it without the line; Kestrelmoor sees CR-000119 via deal d2 next to its direct CR-000122; role "No deals view": company tab and filter show direct links only (2), person tab empty, Contract concerns offers no Deal | Pass |
| A-24: CRM Contracts tab main table excludes the archived contract (deal-linked CR-000123 still counted); "Contracts 2 / Archived Contracts 1" sub-tabs; archived sub-tab lists only it; View all opens the archived list | Pass |
| A-26: default row offers Remove default; unset leaves no default with Undo; create form then preselects no entity; the former default opens the delete confirmation (no block); Undo restores; the form switch can unset the default; Set as default again | Pass |
| A-27: unused entity delete shows a plain confirmation (no count, no responsibility text); Escape cancels; Cmd+Enter deletes with Undo | Pass |
| C-7: default delete blocked with "Remove the default or set another entity as default first"; in-use delete confirmation with count and responsibility; Escape cancels; Ctrl+Enter soft-deletes with Undo; list and Details show "Deleted"; create picker omits it; unchanged save keeps it | Pass |
| C-1 / P-1 (role "No CRM view"): kind select disabled showing Deal, hidden value kept; create offers only None; unchanged save gives "No changes to save" with the deal link kept; a title change saves with the link unchanged; create with None stores three empty ids | Pass |
| Create: invalid fill → `currencyInvalid` + `dateRangeInvalid` → `amountPrecision` → corrected → CR-000125 created and listed | Pass |
| Contract concerns: default None, one picker per kind, deal hint, kind switch clears the pick, missing pick shows an inline error | Pass |
| Upload: HEIC 422, guard 503 stores nothing, Cmd+Enter uploads v4; remove (after confirmation) + undo; versions drawer, Esc closes | Pass |
| Handover: `ownerUnchanged`, `ownerInvalid`, Esc cancels, Ctrl+Enter succeeds, History shows note and config stamp | Pass |
| Conflict dialog on stale save; Reload latest discards the draft; edit `dateRangeInvalid` inline | Pass |
| CRM tab (2 rows: direct and via deal) → New contract prefilled (company + default entity + query string) → CR-000126 → View all filtered (3 rows) | Pass |
| Delete dialog → list Undo toast → restored | Pass |
| Back button and Backspace (presentation mode) follow history | Pass |
| Record types: delete in use 409 with count; code read-only; config version +1; duplicate code 409 | Pass |
| Legal entities: default deactivate 422; set default (unset and delete rules: see A-26, A-27 and C-7 above) | Pass |
| Inactive type and entity warnings on CR-000118 | Pass |
| Roles: employee (no settings, no delete), no CRM view (Linked company, read-only pickers), no clm.view (no nav, denied, no CRM tab); s13 radios | Pass |
| Reset restores fixtures (8 records, no archived record, entity restored, main list view) | Pass |
| Comments: create, reply, namespaced localStorage key, export to `comments.js`, pin element created | Pass |
| Reload persistence (fresh document seeded with the stored log) and isolation from another prototype's key on the same origin | Pass |

**Not verified:** visual rendering in light and dark themes; dialog and drawer clipping; real Tab order and visible focus; Enter/Space activating native links (browser behavior, not emulated by jsdom); pin coordinates, re-anchoring and deletion tombstones; the file download produced by export. A reviewer should open `index.html` in a browser and walk through screens 1 to 14 in both themes before relying on this prototype.

## Limitations

- The HTML illustrates flow and layout; it is not a production implementation.
- Icons use an embedded SVG sprite instead of `lucide-react`.
- Text is hardcoded instead of translated through `useT()`; no `apiCall`, no `CrudForm`, no `DataTable` code.
- Sample records are synthetic and fictional.
- `tokens.css` is generated. Refresh it with the skill's `sync-tokens.mjs` script rather than editing it (checked current on 2026-12-11).
- Illustrative only: downloads, the file picker (a fixed list of fictional files, one of them over 25 MB), the conflict, the upload guard, the server 413 cases and the missing entity or type (test switches), the CHF currency deactivated after load, and list search matching (substring, not tokens).
- `app.js` and `clm.css` are prototype additions next to the template files; `prototype.js` is unchanged.
