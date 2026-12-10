# CLM: Roadmap & Boundaries (spec 0)

> **Status:** Draft, proposed. This is the only spec in its PR. Phase specs follow in their own PRs once this one is accepted.
> **Package:** `@open-mercato/clm` (new workspace package, MIT) · module id `clm`
> **Brief:** [`briefs/2026-12-08-clm-contract-repository.md`](briefs/2026-12-08-clm-contract-repository.md)
> **Precedent:** [`2026-10-03-tax-providers-roadmap.md`](2026-10-03-tax-providers-roadmap.md) (an umbrella spec with ADRs, a provider registry and child specs).
> **Phase specs:** the four files `2026-12-08-clm-1-…` to `2026-12-08-clm-4-…` predate this roadmap and are re-cut to the phases below (see "Phasing"). Where they disagree with this file, this file wins.

## TLDR

**Key Points:**
- Sales teams keep contracts in mailboxes and shared drives, outside the CRM that already holds the companies, people and deals those contracts belong to. Nobody can quickly say where the signed copy is, who owns the contract, what state it is in, or which of our companies signed it.
- This roadmap proposes (future behavior) a contract lifecycle module, `clm`, built as a small **core** with **ports**: the core owns the Contract Record, its lifecycle and its history; everything that can live somewhere else (the files, the counterparty, the signature, the extracted text) is reached through a port with one built-in adapter.
- The first adapters reuse what Open Mercato already has: `attachments` for files, `customers` for counterparties, a manual upload for signatures, the attachments document-structure extraction for text. Google Drive, SharePoint, DocuSign or another CRM become adapters later, without touching the core.
- Delivery is split into four phases. Each phase is one spec, one PR, its own additive migration, and leaves a module someone can use.

**What this PR asks reviewers to accept:** the core/port boundary, the four ports, the identifiers that become frozen on first release (module id, table prefix, entity ids, ACL features, event ids, API paths), the phase order, and the roadmap of later specs in the Spec Breakdown. Data models, commands and UI are detailed in the phase specs, not here.

## Resolved decisions

Decided on 2026-12-10, before the phase specs are re-cut. Each replaces or narrows something in the current phase specs.

| # | Question | Decision | Rationale |
|---|----------|----------|-----------|
| D1 | Who owns the migrations? | Each phase adds only its own tables and columns, additively (ADR-7). Replaces A1 of the current spec 1 ("spec 1 creates every table of the series"). | The first PR's reviewers no longer have to review the whole series. |
| D2 | Where do amendments and Data Corrections land? | Phase 3. ADR-5 keeps the direction: an amendment is a linked record, never an in-place edit of signed terms. Reverses the 2026-12-09 decision to move amendments into the first slice. | They need the lifecycle and signature of phase 2; the direction is fixed here, so the data model leaves the door open. |
| D3 | Where is the open-source line? | Phases 0 to 4, the four ports and the built-in adapters are MIT in this repository. External adapters (DocuSign, Google Drive, SharePoint, other CRMs) are separate provider packages, licence decided per package. The side of the later product specs (templates and editor, approvals, procurement, renewals and obligations, Contract Request) is decided in each one's brief. | Nothing is closed before the product exists. |
| D4 | Which module is the first document store? | The private `attachments` partition with a `clm` access resolver, as `documents` does. `documents` stays untouched. | Matches the brief's non-goals and how `documents` itself stores files. |
| D5 | Do the CRM tabs move into phase 1? | Yes. The current spec 4 folds into phase 1. | Small (widget injection on the v2 CRM detail pages) and puts phase 1 where sales teams already work. |

## Problem Statement

1. **No home for contracts.** Finding the signed version depends on who remembers where it went.
2. **No state.** Nobody sees whether a contract is drafted, out for signature, running, expired or terminated.
3. **No link to the customer.** From a company or a deal, a user cannot see which contracts exist.
4. **No trace of changes or handovers.** Nobody knows who changed a value, or who handed a contract to whom.
5. **Files live elsewhere already.** Many organizations keep contracts in SharePoint or Google Drive and will not move them on day one. A module that only works with files stored in Open Mercato excludes them.
6. **Review cost.** One spec for the whole MVP took one PR of about 1,900 lines across four files. Reviews of that size are slow and lose detail.

## Proposed Solution

A core module with ports, delivered in phases.

- **Core (`clm`).** Contract Record, Contract Record Type, our legal entities, owner and handover, Contract State lifecycle, history with configuration version, amendments and corrections. Every write is a command with an audit entry.
- **Ports.** Four TypeScript contracts in `packages/clm/src/modules/clm/lib/ports/`, each with a `globalThis`-backed registry (the tax provider registry precedent, ADR-12 of the tax roadmap, and the lesson `.ai/lessons/global-registries-in-publishable-packages-must-use.md`).
- **Built-in adapters.** One per port, in the same package, registered at module load.
- **Provider packages (later).** `packages/clm-<provider>` registering adapters into the same registries.

### Alternatives considered

| Alternative | Why rejected |
|-------------|--------------|
| Extend the `documents` module | Another team's module whose non-goals (approvals, task assignment, external access) are core to contracts. Brief, non-goals. |
| Hard-wire files to `attachments` with no port | Works for the MVP, but every external store (SharePoint, Drive) then means a rewrite of document commands and the version table. |
| One spec and one PR for the whole MVP | The current state. Too large to review; see Problem 6. |
| Ports for everything, including legal entities and record types | More surface than the MVP needs. Legal entities stay a module table; promotion to `directory` later is a data move (spec 1, A29). |

## Module Inventory

| Module | Role in CLM | Must not own |
|--------|-------------|--------------|
| `clm` (new) | Core, ports, registries, built-in adapters, settings pages, API, backend pages | Files, CRM data, vendor code |
| `attachments` | Built-in document store adapter (private partition, `clm:contract_record` owner, access resolver), text extraction source | Contract rules |
| `customers` | Built-in counterparty adapter (companies, people, deals through `queryEngine`, soft-optional), CRM tab spots | Contract data |
| `currencies` | Contract value currency (soft-optional) | |
| `auth`, `directory`, `audit_logs` | Users and owner checks, organization scope, history | |
| `search`, `scheduler` | Phase 4 search, phase 2 date-driven transitions (soft-optional) | |
| `clm-<provider>` packages (later) | External adapters | Core rules, state |

## Dependency Direction

```mermaid
flowchart LR
  subgraph clm["@open-mercato/clm"]
    CORE["core<br/>records, lifecycle, history"] --> PORTS["ports + registries"]
    PORTS --> BUILTIN["built-in adapters"]
  end
  BUILTIN --> ATT["attachments"]
  BUILTIN --> CUS["customers (soft)"]
  EXT["clm-docusign, clm-sharepoint,<br/>clm-gdrive (later)"] -->|register adapters| PORTS
```

Takeaway: the core never imports an adapter and never reads another module's entities. Adapters point at the core's registries; provider packages point at the core, never the reverse. Every cross-module edge is an FK id plus a DI-resolved service, and optional peers degrade gracefully (`packages/core/AGENTS.md` → Cross-Module Coupling).

## Ports

Each port states what the core asks, the built-in adapter, later adapters, and what happens when no adapter answers. Exact type signatures belong to the phase spec that first uses the port.

### P1. Document store (phase 1)

- **The core asks:** store a file for a record, read it, return its metadata, and say whether the stored bytes are immutable.
- **What the core keeps:** a reference per document version: `store_key` (the adapter's registry key) and `store_ref` (an opaque id the adapter returns, for the built-in adapter the attachment id). This replaces the `attachment_id` column of the current spec 1, so the version table does not change when a second store arrives.
- **Built-in adapter:** `attachments`, private partition, owner `clm:contract_record`, access resolver and `protectedAttachmentTargets` as in the current spec 2 (B9).
- **Later:** Google Drive, SharePoint. Whether they link to files in place or copy them in is decided in their own specs.
- **Rule for signed copies:** a version marked as the signed copy is always held by an adapter that declares its bytes immutable. If the configured store does not, the core keeps the signed copy in the built-in store. The signed document is the evidence and must not change under the record.
- **No adapter:** the record still works without documents; upload actions are hidden.

### P2. Counterparty directory (phase 1)

- **The core asks:** does this company, person or deal exist in scope, what is its display name, and may this caller see that name.
- **Built-in adapter:** `customers` through `queryEngine`, with the feature-gated name visibility of the current spec 1 (A16).
- **Later:** an external CRM or ERP.
- **No adapter:** records save without counterparty links; the counterparty becomes required only for signature (phase 2).

### P3. Signature (phase 2)

- **The core asks:** record that a set of documents was signed, with the signed file and the date. The core owns the Contract State; an adapter only reports.
- **Built-in adapter:** manual. The user downloads the contract and uploads the signed file.
- **Later:** DocuSign as a provider package with an envelope table keyed by record id. Document signature status gains `sent` and `declined` additively.

### P4. Text extraction (phase 4)

- **The core asks:** give me the text of this stored version, or tell me why not.
- **Built-in adapter:** the attachments document-structure extraction (`attachmentDocumentStructureService`), polled by a `clm` job, as in the current spec 3.
- **Later:** AI extraction of metadata (not in the MVP, brief non-goals).

## Architecture Decisions

These bind the phase specs. Each is one sentence of decision and one of reason; the detail is in the phase spec named.

| # | Decision | Reason | Detailed in |
|---|----------|--------|-------------|
| ADR-1 | New workspace package `packages/clm`, MIT, registered in `apps/mercato` and the create-app template but disabled by default behind `OM_ENABLE_CLM`, like `marketing_automation`. | Keeps `@open-mercato/core` free of later editor dependencies; apps opt in. | Phase 1 |
| ADR-2 | The Contract Record is the contract's workspace for life; documents and versions live inside it. | One id, one history and one row in lists and CRM tabs per contract. | Phase 1 |
| ADR-3 | Contract State belongs to the record; Signature Status belongs to each document. | Signing is one event in the lifecycle, not its end. | Phase 2 |
| ADR-4 | Contract Record Type is an entity with an immutable code, required on every record. | It is the anchor for later per-type fields, templates and process flows. | Phase 1 |
| ADR-5 | An amendment is a Contract Record linked to a signed parent, never an in-place edit of signed terms; a wrong value is fixed by a Data Correction with a reason. | Keeps the evidence of what changed and under which signed document. | Phase 3 |
| ADR-6 | Every command writes the configuration version it ran under into its audit entry. | "Under which rules did this happen" cannot be answered later for entries written without it. | Phase 1 |
| ADR-7 | Each phase adds only its own tables and columns, additively (D1). | Each PR is reviewable on its own. Additive schema changes are allowed by `BACKWARD_COMPATIBILITY.md`. | All |
| ADR-8 | Ports with `globalThis`-backed registries; the core depends on ports only. | Lets external stores and signature providers arrive as packages without a core change. | Phase 1 (P1, P2) |

## Frozen on first release

These are `BACKWARD_COMPATIBILITY.md` contract surfaces. They are fixed here so later phases only add to them.

| Surface | Value |
|---------|-------|
| Package, module id | `@open-mercato/clm`, `clm`. An exception to the plural module-name rule; needs maintainer sign-off. |
| Table prefix | `clm_` |
| Entity ids (phase 1) | `clm:contract_record`, `clm:contract_record_counterparty`, `clm:contract_record_type`, `clm:contract_document`, `clm:contract_document_version`, `clm:legal_entity`; `clm:contract_record_sequence` is generated but used by no route, index or search config |
| ACL features | `clm.view`, `clm.manage`, `clm.delete`, `clm.settings.manage` (phase 1); `clm.sign` (phase 2); `clm.correct` (phase 3) |
| Event ids | `clm.<entity>.<past-tense action>`, payloads carry ids and scope only, never contract values or names. Each phase declares its own events. |
| API and pages | `/api/clm/...`, `/backend/clm/...`, `/backend/config/clm/...` |
| Port registry keys | `clm.documentStore`, `clm.counterparty`, `clm.signature`, `clm.textExtraction`; built-in adapter keys `attachments`, `customers`, `manual`, `attachments` |

## Phasing

Each phase ships a usable module. Each is one spec of about 400 lines at most, carrying only its own assumptions, data model delta, API, UI, tests and risks.

| Phase | Delivers | Who can use it for what | Ports and adapters | Source in the current files |
|-------|----------|-------------------------|--------------------|-----------------------------|
| 1. Repository | Contract Record with number, metadata, value, dates, notice period; record types; our legal entities; owner and handover; CRM links; documents and versions (upload, download, history); list with filters and sort; History; Contracts tab on CRM company, person and deal pages | A sales team answers "where is this contract, with whom, who owns it" from the CRM | P1 with `attachments`, P2 with `customers` | spec 1 without A9 locks, A35, A36, A39; the documents part of spec 2; spec 4 |
| 2. Lifecycle and signature | Contract State and the transition table, Signature Package, manual signature with a signed-copy snapshot of both parties, date-driven transitions, an interim edit rule (terms frozen while out for signature, edited after it only by signers, marked in History) | The team sees what state each contract is in and where the signed copy is | P3 with `manual` | spec 2 without amendments |
| 3. Amendments and corrections | Amendments (change, termination, extension) applied to the parent on their Effective Date, voiding, Data Correction, document correction, Copy Record, edit locks after signature | Signed terms change only with evidence; recording errors are fixed with a reason | none new | A9, A35, A36, A39 from spec 1; amendment and correction parts of spec 2 |
| 4. Import and search | Import of existing PDF and DOCX as draft or signed, text extraction per version, list and global search | An organization moves its existing contracts in and finds them by content | P4 with `attachments` | spec 3 |

Phase 1 stores documents but does not yet mark a signed copy. Until phase 2, a user finds the signed file by its version note.

## Spec Breakdown

Every spec of the series, including those not written yet. Only this file is in the current PR. File names marked "working" get their date when written. "OSS side" follows D3: MIT in this repository, a separate provider package whose licence is decided per package, or "per brief" for a spec whose side is decided in its own brief.

| # | Spec (file name) | Status | Depends on | Scope | Ports and adapters | OSS side |
|---|------------------|--------|------------|-------|--------------------|----------|
| 0 | `2026-12-08-clm-0-contract-repository-roadmap.md` | written, this PR | none | Boundary, ports, ADRs, frozen identifiers, phases and this breakdown. No code. | Defines P1 to P4 | MIT |
| 1 | `2026-12-08-clm-1-records-and-legal-entities.md` | re-cut 2026-12-10 from clm-1, the documents part of clm-2 and clm-4; not in this PR | 0 | Records, record types, our legal entities, owner and handover, CRM links, documents and versions, list, History, CRM tabs. | P1 + `attachments`, P2 + `customers` | MIT |
| 2 | `2026-12-08-clm-2-files-and-lifecycle.md` (name kept; title "Lifecycle and Signature") | re-cut 2026-12-10; not in this PR | 1 | Contract State, transition table, Signature Package, manual signature with snapshot, date-driven transitions, interim edit rule, backfill of phase 1 records. | P3 + `manual` | MIT |
| 3 | `2026-12-10-clm-3-amendments-and-corrections.md` | written 2026-12-10 from A9 to A11, A15, A35, A36, A39 of the 2026-12-09 clm-1 and the amendment and correction parts of the 2026-12-09 clm-2; not in this PR | 2 | Amendments applied on their Effective Date, termination and extension, voiding, Data Correction, document correction, Copy Record, edit locks after signature. | none new | MIT |
| 4 | `2026-12-08-clm-3-import-and-search.md` (name kept; title "CLM 4: Import and Search") | re-cut 2026-12-10; not in this PR | 1, 2, 3 (review hook and version `origin` check) | Import as draft or signed, text extraction per version, list and global search. | P4 + `attachments` | MIT |
| 5 | `{date}-clm-templates-and-editor.md` (working) | to write, own brief | 1, 2 | Templates per record type, TipTap editor with a contract UI, placeholders from CRM, DOCX and PDF import and export, edit locking. Versions get `origin = 'generated'`. | P1 for generated versions | per brief |
| 6 | `{date}-clm-docusign.md` (working) | to write, own brief | 2 | Send the Signature Package, envelope status, signed file back through the sign command. | P3 adapter in `packages/clm-docusign` | provider package |
| 7 | `{date}-clm-external-document-stores.md` (working) | to write, own brief | 1 | Google Drive and SharePoint: link in place or copy in, access mapping, the immutable signed-copy rule. | P1 adapters in `packages/clm-gdrive`, `packages/clm-sharepoint` | provider packages |
| 8 | `{date}-clm-approvals.md` (working) | to write, own brief | 2 | Independent, parallel approval flows on a record subject (record, document version, document, delegation, other), rounds on change of version or value, thresholds across currencies. | none new | per brief |
| 9 | `{date}-clm-procurement.md` (working) | to write, own brief | 1, 2 | Purchase contracts (`direction` column), procurement role, record types per direction. | none new | per brief |
| 10 | `{date}-clm-renewals-and-obligations.md` (working) | to write, own brief | 2 | Renewal reminders, auto-renewal in the date job, obligations proposed by AI and confirmed by a person. | P4 for AI suggestions | per brief |
| 11 | `{date}-clm-contract-request.md` (working) | to write, own brief | 2 | Intake form and owner queue as an early state of the same record. | none new | per brief |

How each later spec fits the data model without a rebuild is listed in the current spec 1, "Room for later slices", which moves into the phase 1 spec.

## Delivery and review

1. This spec goes to review alone.
2. While it is in review, phase 1 is implemented on a fork branch against this spec, so review time is not idle time.
3. Each phase spec opens its own PR once the previous phase spec is accepted, and its implementation PR references it as `Source doc:`.
4. A phase spec states which ports it uses and which adapters it delivers in its header, and refers here instead of repeating the boundary, the ADRs and the frozen identifiers.

## Risks & Impact Review

| Risk | Impact | Mitigation |
|------|--------|------------|
| Ports add code the MVP does not need | More surface to review and maintain | Four ports only, one adapter each, no selection UI until a second adapter exists |
| An external store changes a signed file | The evidence no longer matches what was signed | Signed copies always live in an immutable store (P1 rule) |
| Frozen identifiers chosen wrong | Renaming needs the deprecation protocol | They are listed in one table above and are the main thing this PR asks reviewers to check |
| The product is renamed later | `clm` stays as the module id | `clm` is a category name, not a brand; user-facing names come from i18n |
| Phase 1 is used before signatures exist | Users mark signed files by hand in notes | Stated in Phasing; phase 2 follows directly |

## Implementation Plan

This spec ships no code.

1. Re-cut the phase specs to the table in "Phasing", each within about 400 lines, each referring here for boundaries, ADRs and frozen identifiers.
2. Phase 1 spec and implementation, then phases 2, 3 and 4 in order, each leaving the module working.

## Changelog

### 2026-12-10
- Rewritten from a four-line index into the roadmap of the series: core and ports, four ports with built-in adapters, ADRs, frozen identifiers, four phases with user value, and Open Questions Q1 to Q5. Prompted by the ports-and-adapters approach of a partner's manufacturing module (contribute the skeleton first, implementations as adapters) and by the size of the previous PR.
- Added the Spec Breakdown: every spec of the series with working file name, status, dependencies, scope, ports and OSS side, including the later specs not in this PR.
- Open Questions Q1 to Q5 answered and replaced by Resolved decisions D1 to D5: each phase owns its migrations, amendments and corrections in phase 3, phases 0 to 4 MIT with the side of later specs decided per brief, `attachments` as the first document store, CRM tabs in phase 1.
- Phase 2 re-cut: edit locks after signature move to phase 3 with amendments and corrections; phase 2 carries an interim edit rule (C9, confirmed). Spec 2 keeps its file name.
- Phases 3 and 4 written or re-cut; the 2026-12-08 CRM tabs spec is marked superseded (folded into phases 1 and 2) and kept for traceability. Integration test ids: phase 1 TC-CLM-001 to 010, phase 2 011 to 017, phase 3 018 to 029, phase 4 from 030.

### 2026-12-09
- Index of the four-spec series.
