# CLM contract repository for Open Mercato (slice 1 of the CLM MVP)

- Date: 2026-12-08
- Category: feature
- Priority signal: high — first slice of a new contract lifecycle management (CLM) module for Open Mercato
- Risk signal: medium — new module, entities and migrations; reuses existing attachments OCR and CLM profile data rather than new infrastructure
- Routing: Next: om-auto-write-spec "CLM contract repository for Open Mercato (slice 1 of the CLM MVP) — brief: .ai/specs/briefs/2026-12-08-clm-contract-repository.md"

## Problem

Companies keep signed contracts scattered across mailboxes, shared drives, SharePoint and desktops. Nobody can say quickly where the signed version is, who owns it or what state it is in. Teams need a shared directory of contracting organizations alongside their agreements. Public case studies of CLM products name "nobody knows where the signed contract is" and "nobody sees where a contract stands" as the most frequent pains, and most rollouts start by importing legacy contracts, because an empty repository is worthless.

## Agreed direction

Build a Contract Lifecycle Management (CLM) module in the main `open-mercato` repository, MIT licensed, as a new module of its own. Do not extend or fork the existing `documents` module. This brief covers slice 1 only: a contract repository with a local counterparty directory, delivered as phases 1 to 4 of [`2026-12-08-clm-0-contract-repository-roadmap.md`](../2026-12-08-clm-0-contract-repository-roadmap.md).

Slice 1 delivers:

- A contract record with a single optional `counterpartyId` referencing a reusable CLM organization profile. A draft can be prepared for an RFP before selection. A profile is required from send for signature onward. Core metadata: title, contract type, owner, value with any active currency from the `currencies` dictionary, effective date, expiration date, notice period, contract state.
- A contract state lifecycle separate from the signature status of documents, with documents and versions kept inside the record.
- Amendments as linked records with their own documents, signature and Effective Date, which update the parent on that date. Termination is a special amendment with a Termination Letter; an extension option used by one party is an amendment confirmed without signature. Signed commercial terms are never edited in place by a new agreement; data recorded wrongly is fixed by an admin Data Correction with a reason, which is not an amendment.
- A contract list with filters, sorting and free-text search (search over metadata and extracted document text).
- Import of existing contracts from PDF and DOCX: the file is stored, its text is extracted with the existing attachments OCR and document-structure extraction, and the user fills or confirms the metadata. No AI extraction of metadata.
- Manual signature: download the contract, upload the signed file.
- Change history with a timestamp and the configuration version for each change.
- Counterparty Profiles contain organization name, address, email, contacts, representatives, screening flag and validity. Separate viewing and management grants, duplicate checks, history and a list of linked contracts. Representatives negotiate by email. Internal and external signers are selected separately.
- Later extensions include profile attachments and configurable fields, screening tasks driven by conditions, questionnaires, organization hierarchies and integrations.

Later slices, each with its own brief, spec and PR, in this order (the row of the roadmap's Spec Breakdown in brackets):

1. **Templates and editor** (row 5). Template list with filters, sorting and free-text search; a built-in editor on TipTap with a contract-specific UI owned by the CLM module (not the Documents UI); placeholders filled from CLM profile data; creating a contract from a template; importing templates and contracts into the editor (DOCX/PDF to editor) and exporting to DOCX and PDF; locking a contract while one user edits it.
2. **DocuSign** (row 6). A dedicated provider package per the repository's integration rules: send a contract for signature, signer notification, status and signed file back into the contract.
3. **Procurement and process** (rows 8 to 11). Purchase contracts, a procurement role, and further items from the domain requirements (approvals by contract value as independent, parallel flows on the record, a document version, internal documentation, a delegation or another aspect of the process, each with the data it covers, renewal reminders and auto-renewal, Contract Request intake form, obligations, dashboard).

Rejected: extending the `documents` module (another team's module whose stated non-goals, approval workflows, task assignment and external access, are core to CLM); building an editor from scratch; reusing Documents as the editing layer underneath (its UI was judged unsuitable for contract work); customer-portal co-editing in the MVP; one spec for the whole MVP (it bundles independently shippable capabilities). Build nothing was rejected because Open Mercato has no place for contracts today and a module is the goal.

## Resolved unknowns

| Question | Answer (from the conversation) |
|----------|--------------------------------|
| Why build it | A contract module in Open Mercato; all contracts in one place in CLM instead of mail and shared drives; a base for extensions and custom contract workflows. Open Mercato targets enterprise, where contract negotiation can run for years. |
| Which contracts first | Sales contracts. Purchase contracts and a procurement role come in a later slice. |
| Where it lives | Main `open-mercato` repository, MIT, as its own module. Exact package and module id are for the spec to decide, following the `documents` workspace-package precedent and the repository's module conventions. |
| Does the counterparty log in | Not in the MVP. The employee sends the draft manually; signing later goes through DocuSign notifications. Portal access is out of scope. |
| Relation to `documents` | Separate module, no changes to `documents`. The later editor slice uses TipTap directly, at the same versions `documents` pins, with its own UI. |
| Search, filters, sort | Required on the contract list in slice 1, and on the template list in the editor slice. |
| Renewal reminders | Not in the MVP. Slice 1 stores end date and notice period; reminders come later. |
| Domain requirement | The data model must leave room for later growth without a rebuild, in particular independent tasks that can run in parallel on one contract record (e.g. supplier screening alongside document review), amendments updating the parent record, templates, editor content, signature envelopes and purchase contracts. |
| Delivery | The spec is written and approved as a PR, then handed to developers to implement. Dates are out of scope for the spec. |

## Non-goals

- Customer-portal access, counterparty comments or co-editing.
- The built-in editor, templates, placeholders and DOCX/PDF conversion into the editor (templates and editor slice).
- DocuSign or any e-signature integration (DocuSign slice).
- Purchase contracts, procurement role, approvals, renewal reminders and auto-renewal, Contract Request, AI metadata extraction, obligations, dashboards (later slices).
- Any change to the `documents` module.

## Affected areas (if known)

- New CLM module and its entities, migrations, ACL features, backend pages and API routes.
- `packages/core/src/modules/attachments` OCR and document-structure extraction, consumed for import.
- The CLM directory owns profile data. A profile may link optionally to one existing `customers` company, person and deal (ids only, validated when `customers` is enabled). No CRM module changes or injected tabs; contracts reference only the profile.
- `currencies` for contract value.
- Search configuration for contract metadata and extracted text.
