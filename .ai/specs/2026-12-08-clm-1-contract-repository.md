# CLM 1: Contract Repository

> **Status:** Draft. Phase 1 of [`2026-12-08-clm-0-contract-repository-roadmap.md`](2026-12-08-clm-0-contract-repository-roadmap.md) (spec 0), which owns the boundary, the ports, the ADRs and the frozen identifiers. This spec does not repeat them.
> **Package:** `@open-mercato/clm` · module id `clm`
> **Ports:** uses P1 (document store) and P2 (counterparty directory); delivers the built-in adapters `attachments` (P1) and `customers` (P2).
> **Next:** phase 2, lifecycle and signature (spec 0, Phasing).

## TLDR

**Key Points:**
- A sales team cannot say where a contract is, with whom it was made, who owns it or which of our companies signs it. This spec proposes (future behavior) the first usable CLM: a **Contract Record** with a record number, metadata and CRM links, its documents and every version of them, an owner with handover, change history, a list with filters and search on record number, title and description, a global search entry, and a Contracts tab on CRM company, person and deal pages.
- Files go through the document store port (P1) to its built-in `attachments` adapter. Counterparties go through the counterparty port (P2) to its built-in `customers` adapter. Title and description are encrypted, so search runs on hashed tokens only (A42).
- No lifecycle yet: phase 1 records have no Contract State and no signature. Phase 2 adds both (spec 0, Phasing).

**Scope:** records (create, edit, owner handover, delete); record types and our legal entities as settings; documents and versions inside the record (upload, new version, download, rename, remove); list filters, sort and `search`; the `clm:contract_record` global search entry; History; the CRM Contracts tab; the two ports with one adapter each.

**Out of scope (later phases, spec 0):** Contract State, Signature Package and signature (phase 2); amendments, Data Correction, Copy Record and edit locks after signature (phase 3); import, text extraction, search on version text and counterparty names (phase 4).

## Resolved assumptions

Numbers are stable identifiers referenced by later phases; gaps are intentional. Package placement, ports and phase split are spec 0 (ADR-1, ADR-7, ADR-8).

| # | Question | Answer | Rationale |
|---|----------|--------|-----------|
| A3 | Ids | Tables `clm_records`, `clm_record_counterparties`, `clm_record_sequences`, `clm_record_types`, `clm_documents`, `clm_document_versions`, `clm_legal_entities`. Entity classes `ContractRecord`, `ContractRecordCounterparty`, `ContractRecordType`, `ContractDocument`, `ContractDocumentVersion`, `ContractLegalEntity` give the entity ids frozen in spec 0 (`clm:contract_legal_entity` for `clm_legal_entities`). The `Contract` prefix avoids a clash with `documents`' `DocumentVersion` in the shared ORM metadata. | Entity ids derive from class names (`packages/cli/src/lib/generators/entity-ids.ts`) and are frozen once released. |
| A4 | What is a Contract Record? | The workspace of one contract for its whole life: metadata, parties, owner, documents with their versions, history. One id for life (spec 0 ADR-2). | A record per document state splits one contract across ids. |
| A6 | Visibility | Organization-scoped and feature-gated: every `clm.view` holder in the organization sees every record. | Platform norm. A record team is later. |
| A12 | Record type | Entity `clm_record_types`, per organization: immutable `code`, `name`, `description`, `is_active`, `sort_order`, `config_version`. Seeded NDA, Master Service Agreement, Sales Contract, Other. Required on every record; not deletable while used (409); deactivatable. | Anchor for later per-type configuration (spec 0 ADR-4). |
| A13 | Per-type fields | Later: custom-field fieldsets per type plus an additive `custom_fieldset_code` on types. | Reuses an existing primitive. |
| A14 | Record number | `CR-` + zero-padded per-organization sequence (`CR-000123`), immutable, never reused, gaps allowed. Claimed by one atomic upsert on `clm_record_sequences` outside the create transaction, as `warranty_claims` does (`services/claimNumberGenerator.ts`). The integer is kept in `record_sequence` for sorting. | Unique under concurrency without depending on `sales` internals; creates never wait for each other's commit. |
| A16 | Counterparty | Nullable `company_id`, `person_id`, `deal_id` validated through P2, plus encrypted display names in `clm_record_counterparties`, one row per linked kind, refreshed on every save. A name is returned only to callers holding the matching `customers.*.view` feature; otherwise `null` with the id kept. Choosing a deal prefills an empty company (exactly one linked) and person (primary or only one). | FK id plus snapshot is the sanctioned cross-module pattern; the snapshot must not leak CRM data the CRM itself hides. Separate rows let phase 4 gate name search per kind. |
| A17 | History | Command audit log and `VersionHistoryPanel`, covering metadata, handovers with notes, documents and versions. Snapshots carry counterparty ids, never names. | Every write is already a command. |
| A18 | Notice period | `notice_period_value` plus `notice_period_unit` (`days`, `weeks`, `months`). | Later reminders need calendar months. |
| A20 | Dates | `effective_date`, `expiration_date`; comparisons use the UTC calendar date. | No organization timezone exists. |
| A27 | ACL | `clm.view`, `clm.manage` (records, documents, handover), `clm.delete`, `clm.settings.manage` (types, legal entities). Grants: `admin: ['clm.*']`; `employee: ['clm.view', 'clm.manage']` plus the declared read grant `currencies.view`. | Phase 2 adds `clm.sign`, phase 3 `clm.correct` (spec 0). |
| A29 | Our legal entities | Module table `clm_legal_entities` (`ContractLegalEntity`), several per organization, exactly one default. The boundary with `directory` and any later adoption follow spec 0, Module Inventory. | The proposed `directory` `legal_entity` config is not implemented and holds one value per tenant. |
| A30 | Default entity | The first entity becomes default; promoting another demotes the current one in the same transaction; the default cannot be unset, deactivated or deleted while others exist. | Mirrors the base-currency invariant in `currencies`. |
| A31 | Entity on new records | Omitted `ourLegalEntityId` assigns the default; explicit `null` keeps none. | One server rule for every entry point. |
| A32 | Entity in use | Not deletable while referenced (409); deactivatable; inactive entities cannot be newly chosen; records keep them with a warning. | Reversible retirement. |
| A34 | Scope | Types and entities are per organization, like records. | Configuration and records never cross organizations. |
| A37 | Value | Platform `Money` in an active currency of the organization from `currencies` (`resolveMoney`, `422 clm.errors.currencyInvalid`), fitting its minor units (`422 clm.errors.amountPrecision`). Without the `currencies` module no value can be set; records still save. | One money type and one currency list across the platform. |
| A38 | Configuration stamp | Every `clm` command writes `{ clmConfig: { recordTypeId, recordTypeConfigVersion } }` into the action log context; `config_version` rises on every type update. Phase 2 adds `processFlowVersion` to the same object. | Cannot be filled in later (spec 0 ADR-6). |
| A40 | Documents in phase 1 | A record holds documents (`kind`: `contract`, `schedule`, `supporting`, `other`), each with immutable, numbered versions. Phase 1 has no Signature Package, no primary document and no signature status; phase 2 adds them as columns. | Answers "where is the contract file" from day one; the package and signature rules belong with the lifecycle. |
| A41 | Where files live | Through P1. A version stores `store_key` (adapter registry key, `attachments` in this phase) and `store_ref` (the adapter's opaque id, here the attachment id). Phase 1 registers only the built-in adapter; there is no store selection setting. | A second store later adds an adapter, not a column change (spec 0, P1). |
| A42 | Search | Record number, title and description, token strategy only. The records list `search` resolves ids through `findEntityIdsBySearchTokensAcrossSources` (`@open-mercato/shared/lib/search/tokenLookup`) with one source `{ entityType: 'clm:contract_record', fields: ['record_number', 'title', 'description'] }`, in a clm-local helper that never falls back to `ilike` on ciphertext; the source shape follows the customers companies list (`customers/api/companies/route.ts`). The QueryEngine `$ilike` rewrite that `packages/shared/AGENTS.md` → Search Tokens recommends for single-entity lists is not used, because phase 4 adds child sources mapped to the record with `mapToEntityIds`, which that rewrite cannot express. Global search gets a `clm:contract_record` entry in `search.ts`. Tokens come from the query index (`indexer: clm:contract_record`), which tokenizes every text column of the record; the `search` module is soft-optional: without it the global entry is absent. Phase 4 adds version text and counterparty names. | Users look up a contract by number or by words of its title; title and description are encrypted (A3, Encryption). |

## Problem Statement

1. **No home for contracts.** Files sit in mailboxes and shared drives; finding the right version depends on memory.
2. **No link to the customer.** From a company or a deal nobody sees which contracts exist.
3. **No owner trail.** When an owner leaves, nobody knows who took over.
4. **Unclear signing party on our side.** Organizations that trade through several registered companies do not record which one signs.

## Proposed Solution

A `clm` module with records, types, legal entities and documents built on `makeCrudRoute`, commands with undo and audit, `CrudForm` and `DataTable`; two ports (P1, P2) with `globalThis`-backed registries and one built-in adapter each; token search on records (A42); one injection widget for the CRM tabs.

| Alternative | Why rejected |
|-------------|--------------|
| `attachment_id` on versions, no port | Every later store becomes a rewrite of document commands and the version table (spec 0, P1). |
| Our legal entity as a CRM company | Mixes our companies with customers in CRM lists and pipelines. |
| Record type as a dictionary value | No id to attach later configuration to (A12). |
| Reuse the sales document number generator | Bound to sales settings and document kinds (A14). |
| Section on the customers pages instead of a widget | Couples customers to contracts; widget injection is the extension point. |

## Architecture

```mermaid
flowchart LR
  subgraph clm["@open-mercato/clm (new)"]
    UI["records, settings pages<br/>CRM tab widget"] --> API["/api/clm/*"] --> CMD["commands clm.*"]
    CMD --> DB[("clm_* tables")]
    CMD --> P1["P1 document store registry"] --> A1["adapter: attachments"]
    CMD --> P2["P2 counterparty registry"] --> A2["adapter: customers"]
  end
  A1 --> ATT["attachments (core, unchanged)"]
  A2 --> QE["queryEngine: customers (soft-optional)"]
  CMD --> AUD["audit_logs"]
```

Takeaway: commands talk to ports, never to `attachments` or `customers` directly. `index.ts` declares `requires: ['auth', 'directory', 'attachments']`; `customers`, `currencies` and `search` are soft-optional (`tryResolve`; `search.ts` is only read when `search` is enabled).

### Search (`search.ts`)

- `clm:contract_record`: `strategies: ['tokens']`, `aclFeatures: ['clm.view']`; `notice_period_unit` and `value_currency_code` in `fieldPolicy.enumFields`, dates, money amount and sequence columns in `fieldPolicy.nonSearchableMetadataFields` (both apply to plaintext columns; ids and `_at` columns are never tokenized). The query index tokenizes every other text column of the record, encrypted ones included, and no module-level setting excludes an encrypted column, so global search matches any of them for `clm.view` holders; the list `search` stays limited to `record_number`, `title` and `description` by its `fields` (A42). Operators can exclude a column with an entity-scoped `OM_SEARCH_FIELD_BLOCKLIST` entry. `formatResult` shows number, title and record type (`packages/search/AGENTS.md`: required for tokens); `resolveUrl` `/backend/clm/records/<id>`.
- No `buildSource`: no encrypted field may reach it (`packages/search/AGENTS.md`). Counterparty names are not part of this entry; record writes, deletes and undos re-index through the command side effects.

### Ports (`lib/ports/`)

Both registries store state on `globalThis` under a stable key (`.ai/lessons/global-registries-in-publishable-packages-must-use.md`). Adapters register at module load from `di.ts`.

**P1 `ClmDocumentStore`** (`registerClmDocumentStore(adapter)`, `getClmDocumentStore(key)`):
- `key: string`, `immutable: boolean`
- `validateUpload(ctx, file)`: size and type limits; throws a translated 413/422.
- `store(ctx, { recordId, file }, onStored: (tx, stored) => Promise<T>): Promise<T>`: stores the bytes and calls `onStored` inside a transaction with `stored = { storeRef, fileName, mimeType, size }`, where `fileName` is sanitized and `mimeType` sniffed by the adapter, so the version row is written from the same values the store keeps. `onStored` signals expected failures only as `CrudHttpError` (409, 422). If `onStored` throws, the adapter rethrows that original error unchanged and no stored object stays referenced; deleting the orphaned bytes is best effort and logged.
- `open(ctx, { recordId, storeRef, download })`: returns the file response (not necessarily streamed); the adapter enforces that the object belongs to this record.
- `ctx` carries tenant, organization, user and the request container.

Built-in `attachments` adapter:
- `validateUpload` → `attachmentService.validateUpload`.
- `store` → `attachmentService.createScoped` with `partitionCode: 'privateAttachments'` (as `packages/documents/src/modules/documents/commands/attachments.ts`), owner `clm:contract_record` / `recordId`, `skipTextExtraction: true` (the partition's `requiresOcr` follows an environment default; extraction belongs to phase 4, P4), and `persistLink(tx, attachmentId)` calling `onStored`. Because `createScoped` turns any non-`CrudHttpError` from `persistLink` into a generic 500 (`attachments/lib/scoped-upload-service.ts`), the adapter keeps the error thrown by `onStored` in a closure and rethrows it after `createScoped` rejects. File name and MIME type come from the attachments helpers it already uses (`sanitizeUploadedFileName`, `detectAttachmentMimeType`).
- `open` → `attachmentService.readScoped({ expectedOwner: { entityId: 'clm:contract_record', recordId }, requirePrivatePartition: true, forceDownload })`, which loads the file into memory; acceptable at contract file sizes.
- `immutable: true`.
- Access resolver (`data/attachment-access.ts`) exports `attachmentAccessResolvers` and `protectedAttachmentTargets` like `packages/documents/src/modules/documents/data/attachment-access.ts`: `read`, `render`, `metadata`, `export` for `clm.view` holders when a live version of a live document of a live record in scope references the attachment; `reassign` and `delete` denied. Declaring the owner protected keeps files denied when the module is disabled and the resolver is missing.
- Uploads are refused with `503 clm.errors.attachmentGuardUnavailable` while `listUnguardedAttachmentReaders()` (`attachments/lib/access-readers.ts`) is not empty. A direct reader listed there serves files without asking resolvers, so a contract file stored while one exists could be read without `clm.view`. No module gates uploads this way yet; `documents` does not. This is deliberate for contract files.

**P2 `ClmCounterpartyDirectory`** (`registerClmCounterpartyDirectory`, `getClmCounterpartyDirectory()`; one adapter at a time):
- `resolve(ctx, { kind, id })`: `{ displayName } | null` when missing, out of scope or not visible to the caller (indistinguishable).
- `visibleKinds(ctx)`: the kinds whose names the caller may see.
- `dealDefaults(ctx, dealId)`: `{ companyId?, personId? }` per A16.

Built-in `customers` adapter: `queryEngine` on `customers:customer_entity` (kind-checked) and `customers:customer_deal`, and for `dealDefaults` on `customers:customer_deal_company_link` (company only when exactly one is linked) and `customers:customer_deal_person_link` (the `is_primary` person, else the only person), returning only ids the caller may see; feature checks `customers.companies.view`, `customers.people.view`, `customers.deals.view` (wildcard-aware, one `rbacService` lookup per request). Registered only when `customers` is registered. With no adapter, any link id answers `422 clm.errors.crmUnavailable` and records without links still save.

### Commands

All writes are commands with an audit entry, the A38 stamp, and side effects (events, query index, cache) after commit. Loaders put `tenantId`, `organizationId` and `deletedAt: null` in the `where` of `findWithDecryption`.

| Command | Effect | Undo |
|---------|--------|------|
| `clm.record.create` | Claims a number (before the transaction), creates the record with an active type, default legal entity when omitted (A31), caller as owner when omitted; writes counterparty rows via P2. | Soft-deletes it; the number is not reused. |
| `clm.record.update` | Updates metadata, links and legal entity; refreshes counterparty rows (insert, update or soft-delete per kind). Owner is not an input. | Restores the before snapshot while `updated_at` equals the after-state, else 409. |
| `clm.record.reassign_owner` | Sets the owner (active user of the organization holding `clm.view`, `422 clm.errors.ownerInvalid`; same owner `422 clm.errors.ownerUnchanged`); note in the audit entry. | Restores the previous owner (same freshness rule). |
| `clm.record.delete` | Soft-deletes the record with its counterparty, document and version rows. Stored files are kept. | Restores exactly the rows it deleted, freshness rule. |
| `clm.document.create` | Through P1 `store`: in `onStored`, re-checks the record's expected `updatedAt`, inserts the document and version 1 (`origin = 'upload'`), sets `current_version_id`, bumps the record. | Soft-deletes document and version; file kept. |
| `clm.document.add_version` | Same path; locks the document row; inserts version `max + 1` over all versions including deleted ones; moves `current_version_id`. | Soft-deletes the version; points back to the previous live version. |
| `clm.document.update` | Changes `title`, `kind`. | Restores the before snapshot. |
| `clm.document.delete` | Soft-deletes the document and its versions. | Restores them. |
| `clm.record_type.create` / `update` / `delete` | Code unique per organization and immutable (`422 clm.errors.recordTypeCodeImmutable`); `update` raises `config_version`; `delete` refused while used (`409 clm.errors.recordTypeInUse` with the count). | Restores; `409 clm.errors.recordTypeCodeTaken` if the code was taken meanwhile; `config_version` is never lowered. |
| `clm.legal_entity.create` / `update` / `delete` | Default invariant (A30) under a transaction-scoped advisory lock on `(tenant_id, organization_id)` taken before reading the default, as `lockBaseCurrencyScope` in `currencies`; demote flushed before promote. Unset or deactivate the default → 422; delete in use or default with others → 409. | Restores the entity and any demoted default. |

**Document lock rule.** Every document and version write, creates included, sends the record's `updatedAt` as the lock header and bumps it, so two document writes cannot both succeed against the same state. Document undos use the same rule as record undos: only while the record's `updated_at` equals the command's after-state, otherwise 409. Removing a document needs `clm.manage` rather than `clm.delete` because it is part of working on a draft and is undoable; deleting a whole record stays with `clm.delete`.

**Validation and error keys** (all translated, all under `clm.errors.*`):

| Key | Status | When |
|-----|--------|------|
| `recordTypeInvalid`, `recordTypeInactive` | 422 | Type missing, out of scope or inactive on create, or a changed type that is inactive |
| `legalEntityInvalid` | 422 | Entity missing, out of scope or inactive when newly chosen |
| `crmUnavailable` | 422 | A link id with no P2 adapter |
| `ownerInvalid`, `ownerUnchanged` | 422 | Handover and create owner rules |
| `currencyInvalid`, `amountPrecision` | 422 | A37 |
| `dateRangeInvalid` | 422 | Expiration Date before Effective Date |
| `recordTypeCodeTaken` | 409 | Duplicate code, or `clm_record_types_code_uq` violation |
| `recordTypeCodeImmutable` | 422 | Changed code |
| `recordTypeInUse`, `legalEntityInUse` | 409 | Delete while referenced, with `recordCount` |
| `legalEntityDefaultUnset`, `legalEntityDefaultInactive` | 422 | Clearing or deactivating the default |
| `legalEntityDefaultDelete` | 409 | Deleting the default while others exist |
| `legalEntityDefaultConflict` | 409 | `clm_legal_entities_default_uq` violation |
| `attachmentGuardUnavailable` | 503 | Upload while an unguarded direct reader exists |
| `fileTypeUnsupported` | 422 | Not PDF, DOCX, PNG or JPEG by sniffed type and extension |

Any other constraint violation is an internal error.

### Events

`createModuleEvents`, ids and scope only, no values or names: `clm.record.created|updated|deleted`, `clm.record.owner_changed` (adds `previousOwnerUserId`, `ownerUserId`), `clm.document.created`, `clm.document.version_added`, `clm.record_type.created|updated|deleted`, `clm.legal_entity.created|updated|deleted`. The entity segment follows spec 0's `clm.<entity>.<action>` rule with the class's `Contract` prefix dropped, as in command ids (`ContractRecord` → `record`, `ContractRecordType` → `record_type`, `ContractLegalEntity` → `legal_entity`). Undo adds `undone: true`. Nothing subscribes in this phase. Document edit and delete emit no event of their own (adding them later is additive).

## Data Models

All tables: `id uuid pk`, `tenant_id`, `organization_id`, `created_at`, `updated_at`, `deleted_at` (not on `clm_record_sequences`). Constraints and partial indexes are declared with MikroORM `@Check` / `@Index` decorators and named `clm_*`, so `yarn db:generate` stays clean. Same-module relations use `@ManyToOne(..., { mapToPk: true })`; cross-module ids are plain uuid columns. This phase's tables only (spec 0 ADR-7), in two migrations, one per implementation PR (Implementation Plan).

**`clm_records`** (`ContractRecord`, optimistic lock ON): `record_number` varchar(30) immutable plaintext; `record_sequence` int; `title` text encrypted; `description` text null encrypted; `record_type_id` uuid; `our_legal_entity_id` uuid null; `company_id`, `person_id`, `deal_id` uuid null; `owner_user_id` uuid; `value` as nullable `MoneyColumns` embed (prefix `value_`); `effective_date`, `expiration_date` date null; `notice_period_value` int null (0 to 3650); `notice_period_unit` varchar(10) null; `created_by_user_id` uuid. Unique `clm_records_number_uq (organization_id, tenant_id, record_number)`; indexes on `record_sequence`, `record_type_id`, `our_legal_entity_id`, `company_id`, `person_id`, `deal_id`, `owner_user_id`, partial `(organization_id, tenant_id, expiration_date) where deleted_at is null`. Checks: value columns all null or all set, `value_amount >= 0`, `expiration_date >= effective_date` when both set, `notice_period_unit` in the three values and set exactly when `notice_period_value` is.

**`clm_record_counterparties`** (`ContractRecordCounterparty`, written only by record commands): `record_id`, `kind` (`company` \| `person` \| `deal`), `company_name` \| `person_name` \| `deal_title` encrypted (exactly the column of its kind is set). Partial unique `(record_id, kind) where deleted_at is null`.

**`clm_record_sequences`** (`ContractRecordSequence`, as `WarrantyClaimSequence` in `warranty_claims`, so `yarn db:generate` sees it): `next_number` int; unique `clm_record_sequences_scope_uq (tenant_id, organization_id)`; claimed with `insert … on conflict … do update set next_number = next_number + 1 returning next_number - 1` on its own connection. The generated entity id `clm:contract_record_sequence` is used by no route, index or search config. No API.

**`clm_record_types`** (`ContractRecordType`, optimistic lock ON): `code` varchar(50) `^[a-z0-9_]+$`, `name` varchar(200), `description` text null, `is_active`, `sort_order`, `config_version` int default 1, `created_by_user_id` null. Partial unique `clm_record_types_code_uq (organization_id, tenant_id, code) where deleted_at is null`.

**`clm_legal_entities`** (`ContractLegalEntity`, optimistic lock ON): `legal_name` text (1–300, plaintext for sort and search), `legal_form` varchar(100) null, `registration_number` (≤ 100) and `tax_id` (≤ 50) text null encrypted with keyed hashes `registration_number_hash`, `tax_id_hash` (`requireKeyedHash: true`), `address_street` (≤ 500) encrypted, `address_city` varchar(150), `address_postal_code` varchar(20), `address_country` varchar(2) validated against `ISO_COUNTRIES` (`@open-mercato/shared/lib/location/countries`), `contact_email` encrypted, `is_default`, `is_active`, `created_by_user_id`. Identifiers are stored normalized by one function in `lib/legal-entity-identifiers.ts` (trim, uppercase, remove spaces, hyphens, dots and slashes), used by validators and search, so the stored hash equals the hash of a normalized search term. Indexes: `(organization_id, tenant_id, deleted_at)`, `(organization_id, tenant_id, tax_id_hash)`, `(organization_id, tenant_id, registration_number_hash)`, partial unique `clm_legal_entities_default_uq (organization_id, tenant_id) where is_default and deleted_at is null`; check `not (is_default and not is_active)`.

**`clm_documents`** (`ContractDocument`, guarded by the record's lock): `record_id`, `title` encrypted (defaults to the file name without extension), `kind` varchar(20), `current_version_id` uuid null (no database FK, readers fall back to the highest live version), `created_by_user_id`. Indexes `(record_id, deleted_at)`, unique `(id, record_id)` as the versions' composite FK target. Check `kind in ('contract', 'schedule', 'supporting', 'other')`.

**`clm_document_versions`** (`ContractDocumentVersion`, immutable once written): `document_id`, `record_id` (composite FK `(document_id, record_id)` to `clm_documents (id, record_id)`), `version_number` int (unique `clm_versions_number_uq (document_id, version_number)` over all rows, deleted included; next number computed with the document row locked), `store_key` varchar(50), `store_ref` text, `file_name` encrypted, `mime_type` varchar(150), `file_size` bigint, `note` text null encrypted (≤ 2,000), `origin` varchar(20), `uploaded_by_user_id`. Indexes `(record_id, deleted_at)`, `(store_key, store_ref)`. Check `origin in ('upload')`, widened by later phases.

**Encryption** (`encryption.ts`, with `buildEncryptionMapBackfillSql` in the migration): record `title`, `description`; counterparty names; document `title`; version `file_name`, `note`; legal entity `contact_email`, `address_street`, `tax_id`, `registration_number`. Title sort is not offered (ciphertext order); `recordNumber` sort covers lookup.

**Money:** entity `MoneyColumns`; commands `Money` via `moneyToColumns` / `moneyFromColumns`; payloads `MoneyInput` `{ amount, currencyCode }` read with `resolveMoney`, written with `serializeMoney`; audit snapshots `MoneySnapshot`. No entity embeds `MoneyColumns` yet, so step 2 adds a round-trip test of the nullable embed.

## API Contracts

Every route exports `openApi`, declares `requireAuth` and `requireFeatures`, validates with zod in `data/validators.ts`, runs `runRouteMutationGuards` on custom writes, and requires the optimistic-lock header on writes to existing rows (`409 optimistic_lock_conflict`). Errors use `clm.errors.*`.

| Route | Feature | Notes |
|-------|---------|-------|
| `GET /api/clm/records` | `clm.view` | `makeCrudRoute`, `indexer: clm:contract_record`. `search` (A42): matching ids merged into the `ids` filter; no match, or tokens not consulted, gives an empty page. Filters: `ids`, `id`, `recordNumber`, `recordTypeId`, `ownerUserId`, `companyId`, `personId`, `dealId`, `ourLegalEntityId`, `currency` with `valueMin` / `valueMax` (range without `currency` → 400), `effectiveFrom/To`, `expirationFrom/To`. Sort: `updatedAt` (default), `createdAt`, `recordNumber` (by `record_sequence`), `effectiveDate`, `expirationDate`, `valueAmount`. `pageSize` ≤ 100. Items add `recordType`, `ourLegalEntity`, `ownerName`, `counterparty` names per A16 and `documentCount`, resolved once per page in `afterList`. |
| `POST /api/clm/records` | `clm.manage` | `title` (1–500), `recordTypeId` (active), `description?`, `companyId?`, `personId?`, `dealId?`, `ourLegalEntityId?`, `ownerUserId?`, `value?`, `effectiveDate?`, `expirationDate?`, `noticePeriodValue?`, `noticePeriodUnit?`. Links through P2 (`422`, not revealing existence). `201 { id, recordNumber, ourLegalEntityId, updatedAt }`. |
| `PUT /api/clm/records` | `clm.manage` | Create fields except owner (strict schema; `ownerUserId` or `recordNumber` → 400). An unchanged value in a since-deactivated currency is kept. |
| `DELETE /api/clm/records` | `clm.delete` | Soft delete, undoable. |
| `POST /api/clm/records/:id/reassign-owner` | `clm.manage` | `ownerUserId`, `note?` (≤ 2,000). |
| `GET /api/clm/owners` | `clm.view` | Active users of the organization holding `clm.view`; `search`, `ids`, `pageSize` ≤ 50; one batched feature check, following `warranty_claims` assignees. |
| `GET /api/clm/records/:id/documents` | `clm.view` | Documents with `currentVersion` and `versionCount`, newest first, paged at 100. |
| `POST /api/clm/records/:id/documents` | `clm.manage` | Multipart `file` (PDF, DOCX, PNG, JPEG by sniffed type and extension), `kind`, `title?`, `note?`. `201 { documentId, versionId, updatedAt }`. |
| `PUT` / `DELETE /api/clm/records/:id/documents/:docId` | `clm.manage` | `title?`, `kind?` / soft delete. |
| `GET` / `POST /api/clm/records/:id/documents/:docId/versions` | `clm.view` / `clm.manage` | List newest first; upload a new version with `note?`. |
| `GET …/versions/:versionId/download` | `clm.view` | Returns the file through P1 `open`. |
| `GET` / `POST` / `PUT` / `DELETE /api/clm/record-types` | `clm.view` read, `clm.settings.manage` write | `search` on code and name, `isActive`; detail adds `recordCount`. |
| `GET` / `POST` / `PUT` / `DELETE /api/clm/legal-entities` | `clm.view` read, `clm.settings.manage` write | `search` on `legal_name` plus exact keyed-hash match on normalized tax id and registration number; detail adds `recordCount`. |

## Internationalization (i18n)

Keys under `clm.*` in `en` and every shipped locale (`de`, `es`, `ko`, `pl`), checked with `yarn i18n:check-values`: navigation (`clm.nav.title` "Contracts", settings entries), field labels, document kinds, notice units, default and inactive chips, handover dialog, empty states with settings links, hidden counterparty labels (`clm.counterparty.hidden.company|person|deal`), the list search placeholder (`clm.records.search.placeholder`, "Search by number, title or description"), the global search entity label and result subtitle, the CRM tab, and the `clm.errors.*` keys named above. Seeded type names are tenant data. Internal errors are prefixed `[internal]`.

## UI/UX

Shared primitives only (`Page`, `DataTable`, `CrudForm`, `apiCall`, `StatusBadge` with semantic tokens), lucide icons, `aria-label` on icon buttons, every dialog `Cmd/Ctrl+Enter` / `Escape`. Writes outside `CrudForm` use `useGuardedMutation(...).runMutation(...)` with the lock header and `surfaceRecordConflict`.

- **Records list** `/backend/clm/records` (sidebar under Customers, `clm.view`): `DataTable` `clm.records.list`; columns number, title, type, counterparty, our legal entity, value, effective and expiration dates, owner, documents, updated; search box (`search`, A42) and the filters above; "New contract"; row delete with `useConfirmDialog`.
- **Create** `/backend/clm/records/create`: `CrudForm` groups Record (type, title, description), Parties (legal entity preselected; company, person, deal pickers with deal prefill), Commercial terms (money field hidden without `currencies`; dates; notice period), Ownership (owner picker from `/api/clm/owners`). Alerts with settings links when no legal entity or no active type exists (the latter blocks submit). Query parameters `companyId`, `personId`, `dealId` prefill links.
- **Workspace** `/backend/clm/records/[id]`: header with number, title, type, owner and actions Hand over (`OwnerHandoverDialog`), History, Delete. Tabs: **Details** (edit `CrudForm`, `initialValues.updatedAt`; inactive type or entity shows a warning; hidden names render as "Linked company" etc.), **Documents** (`RecordDocumentsSection`: documents by kind with current version, upload document, upload new version with note, versions drawer `DocumentVersionsDrawer`, rename, remove), **History** (`VersionHistoryPanel`, `resourceKind: 'clm.contract_record'`, `includeRelated: true`).
- **Settings** under Settings → Module Configs (`clm.settings.manage`): record types (`clm.record_types.list`; code read-only in edit) and legal entities (`clm.legal_entities.list`; "Set as default" row action; default switch read-only on the default).
- **CRM Contracts tab:** injection widget `clm.injection.crm-contracts` on `detail:customers.person:tabs`, `detail:customers.company:tabs`, `detail:customers.deal:tabs` (`kind: 'tab'`, `groupId: 'contracts'`, `features: ['clm.view']`, `requiredModules: ['clm', 'customers']`, metadata in `widget.ts`, host id in `context.ts`, client in `widget.client.tsx` via `next/dynamic`, as `documents`' `related-documents`). Compact table: number and title (link), type, owner, Expiration Date, documents; 20 newest by `updatedAt`, "View all" to the filtered list, "New contract" (`clm.manage`) with the CRM id prefilled. No state column or state filter until phase 2.

Frontend contract: page roots are server components; client islands `RecordsListClient`, `RecordFormClient`, `RecordWorkspaceClient`, `RecordDocumentsSection`, `DocumentVersionsDrawer`, `OwnerHandoverDialog`, the four settings list and form clients, and the CRM widget client, each under 300 lines, no heavy libraries; `yarn check:client-boundaries` clean.

## Migration & Compatibility

- New package registered behind `OM_ENABLE_CLM` (default `false`) in `apps/mercato/src/modules.ts`, `apps/mercato/package.json`, both `.env.example` files and the create-app template (`yarn template:sync:fix`), as `OM_ENABLE_MARKETING_AUTOMATION`.
- Two additive migrations for the seven tables of this phase, one per implementation PR (Implementation Plan), each with snapshot and encryption backfill. No existing table, route, event, DI name, ACL feature or widget spot changes.
- `setup.ts` grants per A27, with `currencies.view` declared as a cross-module read grant (the `warranty_claims` `connectedIntakeFeatures` precedent); seeds the four record types in `seedDefaults` and `onOrganizationCreated`, only for codes the organization never had (deleted ones included). No legal entities are seeded.
- Enabling on an existing installation needs `yarn mercato auth sync-role-acls` and `yarn mercato seed:defaults --module clm`; both go into the module README and each implementation PR's fragment under `upgrade-notes/unreleased/` (`UPGRADE_NOTES.md` → Adding Upgrade Notes in a PR).
- New FROZEN and STABLE surfaces (spec 0, Frozen on first release): module id `clm`; the entity ids of A3; ACL features of A27; the event ids above; the routes in API Contracts with the list `search` parameter, and the pages in UI/UX; the `clm:contract_record` search entity registration; the P1 and P2 registry keys `clm.documentStore` and `clm.counterparty`, adapter keys `attachments` and `customers`, and the exported `ClmDocumentStore` and `ClmCounterpartyDirectory` types; the injection widget id `clm.injection.crm-contracts`; the `clm.errors.*` keys above.

### Contract for the phase 2 backfill

Phase 1 data will exist in production before phase 2 ships, and some of it will be contracts that are already signed. Phase 2 must follow these rules when it adds its columns; its spec details them.

1. **State.** Every record existing at the phase 2 migration gets `state = 'draft'` and a flag marking it as created before the lifecycle existed (working name `legacy_unreviewed`). The date job never moves a flagged record. A user clears the flag by confirming the record's real state, which may be a signed state when they also pick the signed copy, under `clm.sign`.
2. **Primary document and package.** `is_primary` and package membership are never set by the migration. Records with zero or several `contract` documents stay valid; the "exactly one primary" rule applies only when a user sends a record for signature or records a signature.
3. **Signature.** No document gets a signature status other than `not_signed` and no version becomes a signed copy automatically. A version note saying "signed" is not evidence.
4. **Expired dates.** A past Expiration Date on a flagged record changes nothing until the user confirms the record (rule 1).

Phase 1 deliberately adds no "signed" marker of its own: a marker without the signature rules would be migrated as if it were evidence.

## Room for later

How the later phases and specs (spec 0, Spec Breakdown) attach to this model without a rebuild. Each row is additive.

| Later need | How it attaches |
|------------|-----------------|
| Lifecycle and signature (phase 2) | `state`, `state_changed_at`, flag of the backfill contract on `clm_records`; `in_signature_package`, `is_primary`, `package_order`, `signature_status`, `signed_on` on `clm_documents`; `is_signed_copy`, `signature_snapshot` on versions; `origin` gains `signed_copy` |
| Amendments, corrections, copy (phase 3) | `parent_record_id`, `relation_type`, `amendment_kind`, `in_amendment`, `termination_date`, `applied_at`, `applied_changes`, `cancel_reason`, void columns on `clm_records`; version void columns and `origin = 'correction'` |
| Import and search (phase 4) | Text status columns on versions and a `clm_version_texts` table keyed by version, behind P4; `source` and `needs_review` on `clm_records`; `origin = 'import'`; new `search.ts` entries for version text and for counterparty names gated per kind (A16), added as sources of the same list `search` lookup (A42) |
| Per-type configuration | Keyed by `record_type_id`: custom-field fieldsets (A13), templates, process flows, notifications |
| Templates and editor | `clm_templates` per type; versions with `origin = 'generated'` through P1 |
| External stores | New P1 adapters; versions already carry `store_key` and `store_ref` |
| E-signature | A P3 adapter package with `clm_signature_envelopes` keyed by `record_id` |
| Approvals, tasks, team | `clm_approval_flows`, `clm_tasks`, `clm_record_members` keyed by `record_id`; events carry ids and scope for them to react to |
| Hierarchies, purchase contracts, multi-party | `parent_record_id` with a new relation type; `direction` column; `clm_parties` |
| Shared legal entities | Adoption of a later `directory` entity per spec 0, Module Inventory (A29) |

## Implementation Plan

Each step leaves the app building with its tests passing. Each PR reports the SQL statement count of every list, detail and write route it adds (`.ai/skills/om-code-review/SKILL.md`, request-path gate).

One spec, two implementation PRs, each with its own additive migration, to keep each review small. **PR A** (steps 1 to 8) ships records, settings, P2, search and the CRM tab, with a migration for the five record and settings tables, and is already a usable module without files. **PR B** (steps 9 to 11) ships documents, P1 and the access resolver, with its own migration for `clm_documents` and `clm_document_versions`.

**PR A**
1. Scaffold `packages/clm` after `packages/documents` (build of `.ts` and `.tsx`, export map for generated page and widget paths); `index.ts`, `acl.ts`, `setup.ts`, `events.ts`; env-gated registration in the app and template. Test: `yarn generate`, `yarn build:app`, idempotent seed that never recreates a deleted type.
2. Entities for records, counterparties, sequences, types and legal entities; validators; `encryption.ts`; migration. Test: validator units (identifier normalization), the `MoneyColumns` round trip, generated entity ids match A3, `yarn db:generate` clean, a clm-local guard test for `updated_at` on `ContractRecord`, `ContractRecordType`, `ContractLegalEntity`.
3. P2 with its registry and the `customers` adapter. Test: registry survives a second module instance; name visibility per kind; `dealDefaults` with one and several linked companies and with a primary person; `module-decoupling.test.ts` for `clm` without `customers`.
4. `lib/record-number.ts`. Test: format, parallel creates give unique increasing numbers per organization, a failed create leaves a gap.
5. Record type and legal entity commands and routes. Test: command units (code rules, default invariant, concurrent promotion, undo); TC-CLM-004, TC-CLM-005.
6. Record commands and routes, owners route, list `search` and `search.ts` (A42). Test: command units with undo; `search.ts` unit for `formatResult` and the token field set; TC-CLM-001, TC-CLM-002, TC-CLM-006, TC-CLM-008.
7. Records list with search box, create, workspace (Details, History, Hand over), settings pages, navigation, i18n. Test: TC-CLM-003, TC-CLM-009.
8. CRM tab widget. Test: widget unit test for the gate and the three filters; TC-CLM-010.

**PR B**
9. Document and version entities, encryption entries, migration. Test: `yarn db:generate` clean; version number unique over deleted rows.
10. P1 with its registry, the `attachments` adapter and the access resolver. Test: `onStored` throwing a `CrudHttpError` reaches the client unchanged and leaves no attachment row; owner check on `open`; uploads refused while an unguarded reader is listed; text extraction skipped.
11. Document commands and routes; the Documents tab and versions drawer. Test: TC-CLM-007.

### Integration tests (Playwright, `packages/clm/src/modules/clm/__integration__/`)

Self-contained: each test creates its own types, entities, CRM records, users and records through the API and removes them in `finally`. Phase 1 owns TC-CLM-001 to TC-CLM-010; later phases continue the numbering.

| Id | Covers |
|----|--------|
| TC-CLM-001 | Records CRUD: `CR-` number unique per organization; value as `{ amount, currencyCode }` stored exactly, invalid currency 422, precision 422, numeric amount 400; audit entry carries `clmConfig`; soft delete and undo; stale lock 409; inactive type 422; another organization cannot read, write or share the number series. |
| TC-CLM-002 | List filters and sorts above; range without currency 400; `pageSize > 100` rejected; link to another organization's CRM record or without the CRM view feature 422. `search` (A42) on an encrypted fixture: finds by record number, a title word and a description word; deleted record not found, found again after undo; no cross-organization hits. Global search: a `clm.view` holder finds the record by title and opens it; without `clm.view` nothing. |
| TC-CLM-003 | UI as an employee with default grants: list with search box and filters, create with the currency picker and owner picker (users without `clm.view` not listed), edit with conflict dialog, History, delete. |
| TC-CLM-004 | Legal entities: first is default, promote demotes, unset or deactivate default 422, delete default with others 409, delete in use 409 with count, keyed-hash search exact only, `clm.view` reads but cannot write, isolation, undo of promotion. |
| TC-CLM-005 | Record types: duplicate code 409, changed code 422, deactivate in use, delete in use 409, undo; four seeded types in a new organization. |
| TC-CLM-006 | Records with legal entities: default assigned, explicit `null`, inactive or foreign entity 422, record keeps a later-deactivated entity. |
| TC-CLM-007 | Documents: upload creates document and version 1; new version gets number 2 and moves the current version; download works for `clm.view` and is denied through generic attachment routes without it and after the record is deleted; rename, remove and undo; unsupported type 422; stale record lock 409; another organization 404. |
| TC-CLM-008 | Handover: note in audit, `clm.record.owner_changed` emitted, target without `clm.view` or inactive 422, same owner 422, `PUT` with owner 400, undo; owners route lists only eligible users. |
| TC-CLM-009 | Counterparty name visibility (A16) in list, detail and the Details tab for users with all, some and none of the `customers.*.view` features. |
| TC-CLM-010 | CRM tab on person, company and deal: linked records listed, deleted and foreign records excluded, hidden without `clm.view`, "New contract" hidden without `clm.manage` and prefilling the link and default entity. |

## Edge Cases & Failure Scenarios

| Scenario | What the user sees |
|----------|-------------------|
| No legal entity, or no active record type | Form alert with a settings link; without an active type the form cannot submit and the API answers 422. |
| Type or entity deactivated while used | Records keep it with a warning; new choices cannot pick it. |
| Type or entity deleted while used | 409 with the count; the settings page suggests deactivating. |
| Two admins set different defaults at once | One wins; the other gets a conflict and reloads. |
| Parallel creates | Different, increasing numbers; a failed create leaves a gap. |
| Linked CRM record deleted or not visible | Snapshot name without a link, or "Linked company" when the name is not visible; the id stays. |
| `customers` or `currencies` disabled | Link fields or money field hidden; records still work; stored values still display. |
| Storage succeeds but the database write fails | P1 compensates the stored object; the user sees the 409/422 and no half-written document. |
| An unguarded attachment reader exists | Uploads refused with 503 and a translated message; downloads unaffected. |
| Two users upload to the same record at once | The second gets the conflict dialog and retries. |
| Owner later loses `clm.view` | The record keeps the owner; a new handover is possible. |

## Risks & Impact Review

| Risk | Severity | Mitigation | Residual |
|------|----------|------------|----------|
| Wrong signing entity left as default | Medium | Entity shown in Parties, list and workspace; editable and audited | Phase 2 freezes it at signature |
| Legal entity edits change what earlier records show | Low in phase 1 | Records show the live entity by design; phase 2 snapshots it on the signed copy | None after phase 2 |
| Port adds indirection | Low | Two ports, one adapter each, no selection UI | Slight extra code |
| Files remain after delete | Medium | Soft delete hides records and blocks file access through the resolver; files kept for undo | No in-product hard erasure until a retention slice |
| Users treat phase 1 as signed-contract evidence | Medium | Phase 2 follows directly (spec 0); version notes can mark the executed file meanwhile | No signature status until phase 2 |
| Encrypted title or description leaks through search | High | Tokens only (keyed hashes), no `buildSource`, `aclFeatures: ['clm.view']`, never `ilike` on ciphertext; TC-CLM-002 | Organization-wide visibility for `clm.view` (A6) |
| Search returns nothing because tokens are missing | Medium | `indexer` on every write path, side effects after commit and on undo; empty page instead of a ciphertext fallback | Records written while indexing was down need the existing `search` reindex command |

Tenant isolation: every table and query filters by `tenant_id` and `organization_id`; a foreign id is indistinguishable from a missing one. Rollback: disable the module; tables remain.

## Final Compliance Report — 2026-12-08

Reviewed: root `AGENTS.md`, `packages/core/AGENTS.md`, `packages/core/src/modules/customers/AGENTS.md`, `packages/core/src/modules/currencies/AGENTS.md`, `packages/shared/AGENTS.md` (Search Tokens), `packages/search/AGENTS.md`, `packages/ui/AGENTS.md`, `.ai/specs/AGENTS.md`, `.ai/qa/AGENTS.md`, `BACKWARD_COMPATIBILITY.md`; precedents `packages/documents`, `warranty_claims`.

| Rule | Status |
|------|--------|
| No cross-module ORM relations; scope by organization; soft-optional peers | Compliant (ports, plain uuid columns, `tryResolve`) |
| Optimistic locking on new user-editable entities | Compliant (records, types, entities; documents parent-guarded; versions immutable) |
| Money value objects for new monetary values | Compliant (`MoneyColumns` embed, per-layer shapes) |
| Encryption maps with backfill; keyed hashes for lookups | Compliant |
| Token search on encrypted fields, no encrypted fields in `buildSource`, `formatResult` and `aclFeatures` on the search entity | Compliant (A42) |
| Commands for writes, side effects after commit, `makeCrudRoute` with `indexer`, `openApi` | Compliant |
| i18n, DS tokens, dialog keys | Compliant |
| Integration tests ship with the feature | Compliant (TC-CLM-001 to 010) |
| Template sync for app registration | Compliant (step 1) |
| Module names plural | Exception: `clm`, needs maintainer sign-off (spec 0) |

Verdict: ready for implementation once spec 0 is accepted and the module-id exception is signed off.

## Changelog

### 2026-12-08
- Initial specification of phase 1: records, record types, our legal entities, owner and handover, CRM links, documents and versions, list with token search on number, title and description, the `clm:contract_record` global search entry, History, the CRM Contracts tab, ports P1 and P2 with built-in adapters, the contract for the phase 2 backfill, two implementation PRs each with its own additive migration.
