# CLM: Roadmap & Boundaries (spec 0)

> **Status:** Draft, proposed. Each phase spec follows in its own PR once this spec is accepted.
> **Package:** `@open-mercato/clm` (new workspace package, MIT) · module id `clm`
> **Brief:** [`briefs/2026-12-08-clm-contract-repository.md`](briefs/2026-12-08-clm-contract-repository.md). The brief's slice 1 is delivered as phases 1 to 4 below; its later slices map to Spec Breakdown rows 5, 6 and 8 to 11.
> **Precedent:** [`2026-10-03-tax-providers-roadmap.md`](2026-10-03-tax-providers-roadmap.md) (an umbrella spec with ADRs, a provider registry and child specs).

## TLDR

**Key Points:**
- Sales teams keep contracts in mailboxes and shared drives, without a shared profile for each contracting organization. Nobody can quickly say where the signed copy is, who owns the contract, what state it is in, or which of our companies signed it.
- This roadmap proposes (future behavior) a contract lifecycle module, `clm`, built as a small **core** with **ports**: the core owns Counterparty Profiles, the Contract Record, its lifecycle and its history; everything that can live somewhere else (the files, directory lookups, the signature, the extracted text) is reached through a port with one built-in adapter.
- The first adapters reuse what Open Mercato already has: `attachments` for files, the local CLM directory for counterparties, a manual upload for signatures, the attachments document-structure extraction for text. Google Drive, SharePoint, DocuSign or another CRM become adapters later, without touching the core.
- Delivery is split into four phases. Each phase is one spec with one or more implementation PRs; each PR brings its own additive migration and leaves a module someone can use.

**What this spec fixes:** the core/port boundary, the four ports, the identifiers that become frozen on first release (module id, table prefix, entity ids, ACL features, event ids, API paths), the phase order, and the roadmap of later specs in the Spec Breakdown. Data models, commands and UI are detailed in the phase specs, not here.

## Overview

`clm` is a new, opt-in workspace package. This umbrella spec ships no code: it binds four phase specs (records and documents, lifecycle and signature, amendments and corrections, import and search) and the later specs listed in the Spec Breakdown to one boundary, one set of ports and one set of frozen identifiers, so each phase can be reviewed and merged on its own.

## Resolved decisions

| # | Question | Decision | Rationale |
|---|----------|----------|-----------|
| D1 | Who owns the migrations? | Each phase adds only its own tables and columns, additively (ADR-7). | Each phase spec is reviewable without the rest of the series. |
| D2 | Where do amendments and Data Corrections land? | Phase 3. ADR-5 fixes the direction: an amendment is a linked record, never an in-place edit of signed terms. | They need the lifecycle and signature of phase 2; the direction is fixed here, so the data model leaves the door open. |
| D3 | Where is the open-source line? | Phases 0 to 4, the four ports and the built-in adapters are MIT in this repository. External adapters (DocuSign, Google Drive, SharePoint, other CRMs) are separate provider packages, licence decided per package. The side of the later product specs (templates and editor, approvals, procurement, renewals and obligations, Contract Request) is decided in each one's brief. | Nothing is closed before the product exists. |
| D4 | Which module is the first document store? | The private `attachments` partition with a `clm` access resolver, as `documents` does. `documents` stays untouched. | Matches the brief's non-goals and how `documents` itself stores files. |
| D5 | Where do users see contracts for an organization? | On its Counterparty Profile in CLM, and through the Counterparty filter of the Contracts list. | The same organization can be a supplier, customer or partner. No CRM dependency or widget. |
| D6 | Where does CLM sit in the backend? | Its own sidebar group "Contracts", first by default (an app-level `groupOrder` override, not a change to `auth`), and its own settings section. Not under Customers. | The Contracts table is the main CLM table; CRM deals, companies and people play no part in it. |
| D7 | Who defines roles and their reach? | The platform. CLM ships features and seeds Admin and Employee; customers create further roles, tick CLM features per role, limit each role to organizations, and add users (`RoleAcl`, `UserAcl`). | The platform's RBAC already answers "what may this role do, and for which organizations"; a second role system would diverge from it. Record-level teams stay a later spec (row 8). |
| D8 | How does CLM relate to CRM records? | A Counterparty Profile may link to one existing `customers` company, person and deal, all optional. Contracts never link to CRM records; they reference the profile only. Links are ids, `customers` stays optional and unchanged (no widget, tab or write there). | A deal can exist before a supplier is chosen and a person may not sign, so CRM records cannot stand for the contracting organization; the profile maps them in one place. |

## Problem Statement

1. **No home for contracts.** Finding the signed version depends on who remembers where it went.
2. **No state.** Nobody sees whether a contract is drafted, out for signature, running, expired or terminated.
3. **Fragmented party data.** Teams repeat contact and screening details across contracts.
4. **No trace of changes or handovers.** Nobody knows who changed a value, or who handed a contract to whom.
5. **Files live elsewhere already.** Many organizations keep contracts in SharePoint or Google Drive and will not move them on day one. A module that only works with files stored in Open Mercato excludes them.
6. **Review cost.** One spec and one PR for the whole MVP would bundle independently shippable capabilities and be too large to review well.

## Proposed Solution

A core module with ports, delivered in phases.

- **Core (`clm`).** Contract Record, Contract Record Type, our legal entities, owner and handover, Contract State lifecycle, history with configuration version, amendments and corrections. Every write is a command with an audit entry.
- **Ports.** Four TypeScript contracts in `packages/clm/src/modules/clm/lib/ports/`, each with a `globalThis`-backed registry, following the catalog pricing resolver registry (`packages/core/src/modules/catalog/lib/pricing.ts`), ADR-12 of the tax roadmap, and the lesson `.ai/lessons/global-registries-in-publishable-packages-must-use.md`.
- **Built-in adapters.** One per port, in the same package, registered at module load.
- **Provider packages (later).** `packages/clm-<provider>` registering adapters into the same registries.

### Alternatives considered

| Alternative | Why rejected |
|-------------|--------------|
| Extend the `documents` module | Another team's module whose non-goals (approvals, task assignment, external access) are core to contracts. Brief, non-goals. |
| Hard-wire files to `attachments` with no port | Works for the MVP, but every external store (SharePoint, Drive) then means a rewrite of document commands and the version table. |
| One spec and one PR for the whole MVP | Too large to review (Problem 6). |
| Ports for everything, including legal entities and record types | More surface than the MVP needs. Our legal entities stay a `clm` table (see Module Inventory for the boundary with `directory`). |
| Reuse a platform legal entity | None exists: `directory` holds only tenants and organizations, and the proposed `directory` `legal_entity` setting ([`2026-08-18-tenant-legal-documents-and-consent-versioning.md`](2026-08-18-tenant-legal-documents-and-consent-versioning.md)) is one data-controller identity per tenant, while contracts need several signing entities per organization with tax and registration numbers and a default. |

## Module Inventory

| Module | Role in CLM | Must not own |
|--------|-------------|--------------|
| `clm` (new) | Core, ports, registries, built-in adapters, settings pages, API, backend pages | Files, CRM data, vendor code |
| `attachments` | Built-in document store adapter (private partition, `clm:contract_record` owner, access resolver), text extraction source | Contract rules |

| `currencies` | Contract value currency (soft-optional) | |
| `customers` | Optional CRM links on a Counterparty Profile: one company, person and deal by id (soft-optional, D8); read-only checks and display names | Profiles, contract data; CLM writes nothing to `customers` and injects nothing into it |
| `auth`, `directory`, `audit_logs` | Users and owner checks, organization scope, history | `directory`: our signing legal entities (owned by `clm` as `clm:contract_legal_entity`). The tenant's data-controller identity proposed in `2026-08-18-tenant-legal-documents-and-consent-versioning.md` stays separate: one value per tenant for legal documents and consent, not a contract party. If `directory` later gains a general multi-entity legal entity, `clm` adopts it through a new `directory` entity with a bridged route and the `clm` id deprecated per the deprecation protocol. |
| `search`, `scheduler` | Phase 1 list search on number, title and description, phase 4 list search on version text and counterparty names (global contract search is post-MVP); phase 2 date-driven transitions (soft-optional) | |
| `clm-<provider>` packages (later) | External adapters | Core rules, state |

## Architecture

### Dependency Direction

```mermaid
flowchart LR
  subgraph clm["@open-mercato/clm"]
    CORE["core<br/>records, lifecycle, history"] --> PORTS["ports + registries"]
    PORTS --> BUILTIN["built-in adapters"]
  end
  BUILTIN --> ATT["attachments"]
  BUILTIN --> CP["CLM Counterparty Profiles"]
  EXT["clm-docusign, clm-sharepoint,<br/>clm-gdrive (later)"] -->|register adapters| PORTS
```

Takeaway: the core never imports an adapter and never imports another module's code or entity classes. Its only read of another module's data is the optional CRM link check of D8: `customers:customer_entity` and `customers:customer_deal` through the DI-resolved query engine with decryption (`tryResolve`), by id and scope only. Adapters point at the core's registries; provider packages point at the core, never the reverse. Every cross-module edge is an FK id plus a DI-resolved service, and optional peers degrade gracefully (`packages/core/AGENTS.md` → Cross-Module Coupling).

### Ports

Each port states what the core asks, the built-in adapter, later adapters, and what happens when no adapter answers. Exact type signatures belong to the phase spec that first uses the port.

#### P1. Document store (phase 1)

- **The core asks:** store a file for a record, read it, return its metadata, say whether the stored bytes are immutable, and state the per-file size limit it enforces (`limits`), so the upload dialog can show it and refuse a larger file before sending.
- **What the core keeps:** a reference per document version: `store_key` (the adapter's registry key) and `store_ref` (an opaque id the adapter returns, for the built-in adapter the attachment id). The version table does not change when a second store arrives.
- **Built-in adapter:** `attachments`, private partition, owner `clm:contract_record`, access resolver and `protectedAttachmentTargets`, as `packages/documents/src/modules/documents/data/attachment-access.ts`.
- **Later:** Google Drive, SharePoint. Whether they link to files in place or copy them in is decided in their own specs.
- **Rule for signed copies:** a version marked as the signed copy is always held by an adapter that declares its bytes immutable. If the configured store does not, the core keeps the signed copy in the built-in store. The signed document is the evidence and must not change under the record.
- **No adapter:** the record still works without documents; upload actions are hidden.

#### P2. Counterparty directory (phase 1)

- CLM owns one reusable organization profile per counterparty in tenant and organization scope. P2 resolves local profile ids and authorized display names through the built-in `local` adapter. A profile may hold optional ids of one `customers` company, person and deal (D8), validated and named only when `customers` is enabled and the user can view them; no CRM write, widget or hard dependency. An unavailable directory must never clear a stored reference.
- A Contract Record carries only nullable `counterparty_id` for the external party. Drafts and RFP documents can precede supplier selection. From Send for signature onward a valid profile is mandatory, including import as signed. Freeze the selected identity when sent and retain the signed snapshot independently of subsequent profile edits. Our legal entity remains separate.
- Functional specification §3.10: name, email, address, contacts and negotiation representatives, screening flag and validity, separate read/write grants, duplicate checks, history and linked contracts. Representatives exchange drafts by email/DOCX. Signature Package recipients are explicitly designated internal/external signers. A contact gains neither signing authority nor login access.
- Later: profile attachments, configurable fields, external data synchronization, duplicate merging, parent/child organizations and separate financial, safety, worker welfare and local questionnaires. Hierarchy never implies shared permissions or screening.
- Business Flow (§4): configurable conditions can require a profile at an earlier task or route missing/expired screening to the Counterparty Data Team as blocking Work Delegation. Re-evaluate on profile changes and expiry, remove obsolete unsent tasks from the plan, flag in-progress tasks as Condition No Longer Met for review and retain completed tasks in history. Screening alone creates no universal signature block.

#### P3. Signature (phase 2)

- **The core asks:** record that a set of documents was signed, with the signed file and the date. The core owns the Contract State; an adapter only reports.
- **Built-in adapter:** manual. The user downloads the contract and uploads the signed file.
- **Later:** DocuSign as a provider package with an envelope table keyed by record id. Document signature status gains `sent` and `declined` additively.

#### P4. Text extraction (phase 4)

- **The core asks:** give me the text of this stored version, or tell me why not.
- **Built-in adapter:** the attachments document-structure extraction (`attachmentDocumentStructureService`), polled by a `clm` job (detailed in phase 4).
- **Later:** AI extraction of metadata (not in the MVP, brief non-goals).

## Architecture Decisions

These bind the phase specs. Each is one sentence of decision and one of reason; the detail is in the phase spec named.

| # | Decision | Reason | Detailed in |
|---|----------|--------|-------------|
| ADR-1 | New workspace package `packages/clm`, MIT, registered in `apps/mercato` and the create-app template but disabled by default behind `OM_ENABLE_CLM`, like `marketing_automation`. | Keeps `@open-mercato/core` free of later editor dependencies; apps opt in. | Phase 1 |
| ADR-2 | The Contract Record is the contract's workspace for life; documents and versions live inside it. | One id, one history and one row in lists and profile views per contract. | Phase 1 |
| ADR-3 | Contract State belongs to the record; Signature Status belongs to each document. | Signing is one event in the lifecycle, not its end. | Phase 2 |
| ADR-4 | Contract Record Type is an entity with an immutable code, required on every record. | It is the anchor for later per-type fields, templates and process flows. | Phase 1 |
| ADR-5 | An amendment is a Contract Record linked to a signed parent, never an in-place edit of signed terms; a wrong value is fixed by a Data Correction with a reason. | Keeps the evidence of what changed and under which signed document. | Phase 3 |
| ADR-6 | Commands audit the configuration version they use. Standalone profile writes log the profile version independently of record types. | "Under which rules did this happen" cannot be answered later for entries written without it. | Phase 1 |
| ADR-7 | Each phase adds only its own tables and columns, additively (D1). | Each PR is reviewable on its own. Additive schema changes are allowed by `BACKWARD_COMPATIBILITY.md`. | All |
| ADR-8 | Ports with `globalThis`-backed registries; the core depends on ports only. | Lets external stores and signature providers arrive as packages without a core change. | Phase 1 (P1, P2) |

## Frozen on first release

These are `BACKWARD_COMPATIBILITY.md` contract surfaces. They are fixed here so later phases only add to them.

| Surface | Value |
|---------|-------|
| Package, module id | `@open-mercato/clm`, `clm`. An exception to the plural module-name rule; needs maintainer sign-off. |
| Table prefix | `clm_` |
| Entity ids (phase 1) | `clm:contract_record`, `clm:contract_counterparty`, `clm:contract_record_type`, `clm:contract_document`, `clm:contract_document_version`, `clm:contract_legal_entity` (class `ContractLegalEntity`, table `clm_legal_entities`); `clm:contract_record_sequence` is generated but used by no route, index or search config |
| Entity ids (phase 4) | `clm:contract_version_text` (class `ContractVersionText`, table `clm_version_texts`), `clm:contract_import_request` (table `clm_import_requests`); queue `clm-version-text`; attachments partition code `clmContracts` (STABLE, spec 4 E18) |
| ACL features | `clm.view`, `clm.manage`, `clm.delete`, `clm.settings.manage`, `clm.counterparties.view`, `clm.counterparties.manage` (phase 1); `clm.sign` (phase 2); `clm.correct` (phase 3) |
| Event ids | `clm.<entity>.<past-tense action>`, payloads carry ids and scope only, never contract values or names. Each phase declares its own events. |
| API and pages | `/api/clm/...`, `/backend/clm/...`, `/backend/config/clm/...` |
| Port registry keys | `clm.documentStore`, `clm.counterparty`, `clm.signature`, `clm.textExtraction`; built-in adapter keys `attachments`, `local`, `manual`, `attachments` |

## Data Models

This umbrella defines no entity. Each phase spec defines its own tables and columns (ADR-7); this roadmap fixes their owners:

| Concept | Owning module | Table prefix |
|---|---|---|
| Records, record types, legal entities, shared counterparty profiles, record sequences, documents and versions (phase 1); lifecycle, package and signature columns (phase 2); amendment, correction and void columns (phase 3); import and version text columns (phase 4) | `clm` | `clm_` |
| Stored files of the built-in document store | `attachments` | existing tables |

| Provider adapter state (envelopes, external file links) | the provider package | its own prefix |

No phase spec introduces an entity under a prefix owned by another module.

## API Contracts

This umbrella specifies no endpoint. Route prefixes and their owners:

| Surface | Owner | Phase |
|---|---|---|
| `/api/clm/records` (including list `search` on number, title and description), `/api/clm/counterparties`, `/api/clm/owners`, `/api/clm/record-types`, `/api/clm/legal-entities`, record documents and versions | `clm` | 1 |
| Record transition and sign routes, document order, `/api/clm/signature-providers` | `clm` | 2 |
| Amendment, correct, void, copy and version replace routes | `clm` | 3 |
| Record import, version text sync, list `search` extended to version text and counterparty names | `clm` | 4 |
| Backend pages `/backend/clm/*`, settings `/backend/config/clm/*` | `clm` | 1 to 4 |

Every route declares `requireAuth` and `requireFeatures` with the ACL features above and exports `openApi`.

## Phasing

Each phase ships a usable module. Each is one spec of about 400 lines at most, implemented in one or more PRs that each bring their own additive migration, carrying only its own assumptions, data model delta, API, UI, tests and risks.

| Phase | Delivers | Who can use it for what | Ports and adapters | Integration tests |
|-------|----------|-------------------------|--------------------|-------------------|
| 1. Repository | Contract Record with number, metadata, value, dates, notice period; record types; our legal entities; owner and handover, one record or many at once; Counterparty Profiles with optional CRM links (D8); documents and versions (upload, download, history); list with filters, sort and search on number, title and description (list `search` only; global contract search is post-MVP); History; contracts by profile | A sales team answers "where is this contract, with whom, who owns it" in CLM | P1 with `attachments`, P2 with `local` | TC-CLM-001 to 011 |
| 2. Lifecycle and signature | Contract State and the transition table, required counterparty at send, Signature Package, manual signature with a signed-copy snapshot of both parties, date-driven transitions, an interim edit rule (terms frozen while out for signature, edited after it only by signers, marked in History) | The team sees what state each contract is in and where the signed copy is | P3 with `manual` | TC-CLM-012 to 018 |
| 3. Amendments and corrections | Amendments (change, termination, extension) applied to the parent on their Effective Date, voiding, Data Correction, document correction, Copy Record, edit locks after signature | Signed terms change only with evidence; recording errors are fixed with a reason | none new | TC-CLM-019 to 030 |
| 4. Import and search | Import of existing PDF and DOCX as draft or signed, text extraction per version, list search extended to version text and counterparty names | An organization moves its existing contracts in and finds them by content | P4 with `attachments` | TC-CLM-031 onward |

Phase 1 stores documents but does not yet mark a signed copy. Until phase 2, a user finds the signed file by its version note.

## Spec Breakdown

Every spec of the series, including those not written yet. File names marked "working" get their date when written. "OSS side" follows D3: MIT in this repository, a separate provider package whose licence is decided per package, or "per brief" for a spec whose side is decided in its own brief.

| # | Spec (file name) | Status | Depends on | Scope | Ports and adapters | OSS side |
|---|------------------|--------|------------|-------|--------------------|----------|
| 0 | `2026-12-08-clm-0-contract-repository-roadmap.md` | this spec | none | Boundary, ports, ADRs, frozen identifiers, phases and this breakdown. No code. | Defines P1 to P4 | MIT |
| 1 | `2026-12-08-clm-1-contract-repository.md` | planned, own PR | 0 | Records, record types, our legal entities, owner and handover, Counterparty Profiles with optional CRM links, documents and versions, list with search on number, title and description, History, profile views. | P1 + `attachments`, P2 + `local` | MIT |
| 2 | `2026-12-08-clm-2-lifecycle-and-signature.md` | planned, own PR | 1 | Contract State, transition table, Signature Package, manual signature with snapshot, date-driven transitions, interim edit rule, backfill of phase 1 records. | P3 + `manual` | MIT |
| 3 | `2026-12-08-clm-3-amendments-and-corrections.md` | planned, own PR | 2 | Amendments applied on their Effective Date, termination and extension, voiding, Data Correction, document correction, Copy Record, edit locks after signature. | none new | MIT |
| 4 | `2026-12-08-clm-4-import-and-search.md` | planned, own PR | 1, 2, 3 (edit locks and version `origin` check) | Import as draft or signed, text extraction per version, search extended to version text and counterparty names. | P4 + `attachments` | MIT |
| 5 | `{date}-clm-templates-and-editor.md` (working) | to write, own brief | 1, 2 | Templates per record type, TipTap editor with a contract UI, placeholders from CLM profiles, DOCX and PDF import and export, edit locking. Versions get `origin = 'generated'`. | P1 for generated versions | per brief |
| 6 | `{date}-clm-docusign.md` (working) | to write, own brief | 2 | Send the Signature Package, envelope status, signed file back through the sign command. | P3 adapter in `packages/clm-docusign` | provider package |
| 7 | `{date}-clm-external-document-stores.md` (working) | to write, own brief | 1 | Google Drive and SharePoint: link in place or copy in, access mapping, the immutable signed-copy rule. | P1 adapters in `packages/clm-gdrive`, `packages/clm-sharepoint` | provider packages |
| 8 | `{date}-clm-approvals.md` (working) | to write, own brief | 2 | Independent, parallel approval flows on a record subject (record, document version, document, delegation, other), rounds on change of version or value, thresholds across currencies. | none new | per brief |
| 9 | `{date}-clm-procurement.md` (working) | to write, own brief | 1, 2 | Purchase contracts (`direction` column), procurement role, record types per direction. | none new | per brief |
| 10 | `{date}-clm-renewals-and-obligations.md` (working) | to write, own brief | 2, 3, 4 | Renewal reminders, auto-renewal in the date job as an `extension` amendment (ADR-5, phase 3), obligations proposed by AI from extracted text (phase 4) and confirmed by a person. | P4 for AI suggestions | per brief |
| 11 | `{date}-clm-contract-request.md` (working) | to write, own brief | 2 | Intake form and owner queue as an early state of the same record. | none new | per brief |
| 12 | `{date}-clm-master-data-and-conditions.md` (working) | to write, own brief | 1 | Customer-defined master data tables (for example countries, entities per country, approvers with role and authority threshold), one settings view that lists them, and references to their columns from conditions: filtered pickers (entities of the chosen country; approvers of our organization above the threshold for the estimated value), field and task visibility. Our legal entities is the first such table. Evaluate custom entities (`core` → Custom Fields) before new tables. Key part of the per-customer configuration engine; not in the MVP. | none new | per brief |

Phase 1 lists how each later spec attaches to its data model without a rebuild.

## Delivery and review

1. This spec goes to review alone.
2. Implementation of a phase may start once its spec is accepted.
3. Each phase spec opens its own PR once the previous phase spec is accepted, and its implementation PR references it as `Source doc:`.
4. A phase spec states which ports it uses and which adapters it delivers in its header, and refers here instead of repeating the boundary, the ADRs and the frozen identifiers.

## Migration & Backward Compatibility

Classification per `BACKWARD_COMPATIBILITY.md`. Every item is new and additive; nothing follows the Deprecation Protocol.

| Category | Phases |
|---|---|
| Auto-discovery files, validators | New module `clm` (phase 1); later phases add files and optional fields |
| Type definitions, function signatures | New exported port types per phase (P1, P2 in phase 1; P3 in phase 2; P4 in phase 4); no existing signature changes |
| Import paths | New package `@open-mercato/clm` |
| Event IDs (FROZEN) | New `clm.*` ids declared per phase; no existing id changes |
| Widget injection spot IDs (FROZEN) | None used or added |
| API route URLs | New `/api/clm/*` routes per phase |
| Database schema (ADDITIVE-ONLY) | New `clm_*` tables in phase 1; columns and widened checks in phases 2 to 4 |
| DI service names | New `clm` services per phase |
| ACL feature IDs (FROZEN) | New `clm.*` features per the frozen table |
| Module naming | `clm` is an exception to the plural module-name rule; needs maintainer sign-off |

Upgrade notes: nothing for this spec; each phase's implementation PR adds its own fragment under `upgrade-notes/unreleased/` (see `UPGRADE_NOTES.md`) for ACL sync, seeds and behaviour changes.

## Risks & Impact Review

| Risk | Severity | Impact | Mitigation | Residual |
|------|----------|--------|------------|----------|
| Ports add code the MVP does not need | Low | More surface to review and maintain | Four ports only, one adapter each, no selection UI until a second adapter exists | Slight extra indirection |
| An external store changes a signed file | High | The evidence no longer matches what was signed | Signed copies always live in an immutable store (P1 rule) | Depends on each external adapter declaring immutability correctly |
| Frozen identifiers chosen wrong | Medium | Renaming needs the deprecation protocol | They are listed in one table above and are the main thing this spec asks reviewers to check | Later renames still cost a deprecation cycle |
| The product is renamed later | Low | `clm` stays as the module id | `clm` is a category name, not a brand; user-facing names come from i18n | None |
| Phase 1 is used before signatures exist | Medium | Users mark signed files by hand in notes | Stated in Phasing; phase 2 backfills phase 1 records as unreviewed so no note is treated as evidence | Until phase 2 ships, no signature status |

Write operations, tenant isolation and cache risks are covered in each phase spec.

## Implementation Plan

This spec ships no code.

1. Phase specs 1 to 4, each in its own PR, each within about 400 lines, referring here for boundaries, ADRs and frozen identifiers.
2. Implementation per phase, in order, each leaving the module working.

## Final Compliance Report — 2026-12-08

### AGENTS.md Files Reviewed

Root `AGENTS.md`, `.ai/specs/AGENTS.md`, `packages/core/AGENTS.md` (Cross-Module Coupling, Access Control, Events), `packages/core/src/modules/customers/AGENTS.md`, `packages/core/src/modules/attachments/AGENTS.md`, `BACKWARD_COMPATIBILITY.md`; precedent `.ai/specs/2026-10-03-tax-providers-roadmap.md`.

### Compliance Matrix

| Rule | Status | Note |
|---|---|---|
| No direct ORM relations between modules | Compliant | FK ids plus DI-resolved services through ports |
| Tenant and organization scoping | Compliant | Required of every phase; detailed per phase |
| Provider code outside core modules | Compliant | External adapters in `packages/clm-<provider>` |
| Global registries in publishable packages on `globalThis` | Compliant | ADR-8 |
| Additive schema changes only | Compliant | ADR-7 |
| Module names plural | Exception | `clm`, needs maintainer sign-off |
| API contracts match UI/UX section | N/A | umbrella; no UI |
| Risks cover all write operations | N/A | the umbrella owns no write; routed to the phase specs |
| Cache strategy covers all read APIs | N/A | routed to the phase specs |
| Integration tests ship with the feature | N/A | ranges assigned per phase in Phasing |

### Internal Consistency Check

Ports P1 to P4 match the frozen registry keys and the phase columns of Phasing and the Spec Breakdown; ADR "Detailed in" phases match Phasing; integration test ranges do not overlap.

### Non-Compliant Items

None besides the module-name exception.

### Verdict

Ready for review once the module-id exception is accepted by a maintainer.

## Changelog

### 2026-12-08
- Initial roadmap: core and ports P1 to P4 with built-in adapters, ADR-1 to ADR-8, resolved decisions D1 to D5, frozen identifiers, four phases with integration test ranges, and the Spec Breakdown of the series.

### 2026-12-11
- P2: every record carries a counterparty kind (`none`, `company`, `person`, `deal`); `none` needs no id. Without an adapter new links use `none` only and an unchanged stored link is kept.
- P2 core asks: the deal ids of a company or person (bounded, gated by deal visibility), so a company's or person's contracts include those of its deals; the companies and people of a deal, for a read-only hint.
- P1 core asks: the per-file size limit (`limits`).
- Global contract search is post-MVP; phases 1 and 4 extend the records list search only.
- P2: a counterparty (kind other than `none`) is required from send for signature on, unconditionally; not on a draft.

### 2026-12-14
- Supersedes the December 11 P2 decisions. CLM owns Counterparty Profiles and links contracts by one optional id. Signature requires a profile. CRM integration is outside this scope.
- Prototype feedback: D6 (own sidebar group, first by default, not under Customers), D7 (roles and their organizations come from the platform RBAC), bulk handover in phase 1, Spec Breakdown row 12 for master data and conditions.
- D8: Counterparty Profile links optionally to one existing CRM company, person and deal; contracts keep only the profile reference. Replaces "CRM integration is outside this scope" for these three links.
- Review fixes: `customers` in the Module Inventory as soft-optional (D8) and the dependency takeaway names the one cross-module read; phase 1 owns TC-CLM-001 to 011, later ranges shift by one (012 to 018, 019 to 030, 031 onward).

### 2026-12-15
- Phase 4 review fixes: the frozen table lists the phase 4 entity ids `clm:contract_version_text` and `clm:contract_import_request`, the `clm-version-text` queue and the `clmContracts` partition code (spec 4 E17, E18).
