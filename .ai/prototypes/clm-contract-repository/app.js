/* CLM phases 1 to 3 prototype: in-memory state and screen rendering.
 * Phase 2 adds Contract State, the Contract Package, manual signature, close/cancel and the daily date job.
 * Phase 3 adds amendments (change, termination, extension), Data Correction, Void, Replace version and Copy.
 * Illustration only. Never copy into production (hardcoded strings, no useT, no apiCall).
 * No storage, no network. Reset restores the fixtures below. All data is fictitious.
 */
(function () {
  'use strict';

  var USERS = {
    u1: { name: 'Anna Nowicka', ini: 'AN', clm: true, active: true },
    u2: { name: 'Tomasz Rędzia', ini: 'TR', clm: true, active: true },
    u3: { name: 'Lena Vogt', ini: 'LV', clm: true, active: true },
    u4: { name: 'Karol Mich', ini: 'KM', clm: false, active: true },
    u5: { name: 'Iga Sulima', ini: 'IS', clm: true, active: false }
  };
  var ROLES = {
    admin: { label: 'Admin', user: 'u1', features: ['clm.*', 'currencies.view', 'customers.companies.view', 'customers.people.view', 'customers.deals.view'], desc: 'All CLM features.' },
    employee: { label: 'Employee', user: 'u2', features: ['clm.view', 'clm.manage', 'clm.counterparties.view', 'currencies.view', 'customers.companies.view', 'customers.people.view', 'customers.deals.view'], desc: 'Manage contracts and select existing profiles.' },
    signer: { label: 'Signer', user: 'u2', features: ['clm.view', 'clm.manage', 'clm.sign', 'clm.counterparties.view', 'currencies.view', 'customers.companies.view', 'customers.people.view', 'customers.deals.view'], desc: 'Record signatures and edit the parties on signed contracts.' },
    team: { label: 'Counterparty Data Team', user: 'u3', features: ['clm.counterparties.view', 'clm.counterparties.manage', 'customers.companies.view', 'customers.people.view'], desc: 'Maintain profiles without contract access; sees CRM companies and people, not deals.' },
    restricted: { label: 'No profile view', user: 'u3', features: ['clm.view', 'clm.manage', 'currencies.view'], desc: 'Edit contracts without viewing or changing the linked organization.' },
    noclm: { label: 'No clm.view', user: 'u4', features: [], desc: 'No Contracts access.' }
  };
  function profile(id, name, email, address, contacts, until, crm) {
    return { id: id, name: name, email: email, address: address, contacts: contacts,
      screened: !!until, screeningValidUntil: until || null, crm: Object.assign({ company: null, person: null, deal: null }, crm || {}), history: [] };
  }
  var CRM = {
    company: { label: 'Company', feature: 'customers.companies.view', path: 'companies', items: [['co1', 'Velloran Foods S.A.'], ['co2', 'Quillbrook Logistics B.V.'], ['co3', 'Tessaline Retail GmbH'], ['co4', 'Orvane Medical Sp. z o.o.']] },
    person: { label: 'Person', feature: 'customers.people.view', path: 'people', items: [['pe1', 'Marta Kielan'], ['pe2', 'Ada Lindqvist-Okoro'], ['pe3', 'Tomasz Wrona']] },
    deal: { label: 'Deal', feature: 'customers.deals.view', path: 'deals', items: [['de1', 'Velloran · 2027 supply tender'], ['de2', 'Quillbrook · warehouse logistics'], ['de3', 'Orvane · clinic rollout']] }
  };
  function crmName(kind, id) { var hit = CRM[kind].items.find(function (i) { return i[0] === id; }); return hit ? hit[1] : null; }
  var CURRENCIES = ['EUR', 'PLN', 'USD'];
  var COUNTRIES = [['PL', 'Poland'], ['DE', 'Germany'], ['GB', 'United Kingdom'], ['NL', 'Netherlands'], ['FR', 'France'], ['CZ', 'Czechia']];
  var KINDS = [['contract', 'Contract'], ['schedule', 'Schedule'], ['supporting', 'Supporting'], ['other', 'Other']];
  var UNITS = [['days', 'days'], ['weeks', 'weeks'], ['months', 'months']];
  var FILES = [
    { name: 'Velloran_supply_agreement_v4.pdf', size: 1340000 },
    { name: 'Schedule_B_volume_rebates.docx', size: 96000 },
    { name: 'Warehouse_site_photo.jpeg', size: 2210000 },
    { name: 'Signed_scan_phone.heic', size: 3100000 },
    { name: 'Pricing_model.xlsx', size: 410000 },
    { name: 'Board_pack_full_scan.pdf', size: 31400000 },
    { name: 'Signed_agreement_scan.pdf', size: 2400000 }
  ];
  var ALLOWED_EXT = ['pdf', 'docx', 'png', 'jpeg', 'jpg'];
  var SIGNED_EXT = ['pdf', 'png', 'jpeg', 'jpg'];
  var MAX_UPLOAD_MB = 25;

  /* phase 2: Contract State (spec 2, C1, transition table, UI/UX StatusBadge colors) */
  var STATES = [
    ['draft', 'Draft', 'neutral'], ['in_review', 'In review', 'info'], ['in_signature', 'In signature', 'warning'],
    ['awaiting_effective_date', 'Awaiting effective date', 'info'], ['active', 'Active', 'success'], ['expired', 'Expired', 'neutral'],
    ['closed', 'Closed', 'neutral'], ['cancelled', 'Cancelled', 'neutral'],
    ['terminated', 'Terminated', 'neutral'], ['applied', 'Applied', 'neutral']
  ];
  var STATE_LABEL = {}, STATE_TONE = {};
  STATES.forEach(function (s) { STATE_LABEL[s[0]] = s[1]; STATE_TONE[s[0]] = s[2]; });
  var DATE_STATES = ['awaiting_effective_date', 'active', 'expired'];
  var MAIN_DATED = DATE_STATES.concat(['terminated']);
  var SIGNED_STATES = ['awaiting_effective_date', 'active', 'expired', 'terminated', 'closed', 'applied'];
  var PRE_SIGN = ['draft', 'in_review', 'in_signature'];
  var TRANSITIONS = {
    start_review: ['draft'], return_to_draft: ['in_review'], return_to_review: ['in_signature'], send_to_signature: ['in_review'],
    record_signature: PRE_SIGN, confirm_reviewed: ['draft'], close: MAIN_DATED, cancel: PRE_SIGN, confirm_extension: ['draft', 'in_review']
  };
  var TARGET = { start_review: 'in_review', return_to_draft: 'draft', send_to_signature: 'in_signature', return_to_review: 'in_review', close: 'closed', cancel: 'cancelled', confirm_reviewed: 'draft' };
  var ACTION_LABEL = { confirm_import: 'Confirm import', start_review: 'Start review', return_to_draft: 'Return to draft', send_to_signature: 'Send for signature', return_to_review: 'Return to review', record_signature: 'Record signature', close: 'Close contract', cancel: 'Cancel contract', confirm_reviewed: 'Mark as reviewed', confirm_extension: 'Confirm extension' };
  var ACTION_DONE = { start_review: 'started the review', return_to_draft: 'returned the contract to draft', send_to_signature: 'sent the contract for signature', return_to_review: 'returned the contract to review', close: 'closed the contract', cancel: 'cancelled the contract', confirm_reviewed: 'marked the contract as reviewed' };
  var PROFILE_GROUPS = { prep: ['draft', 'in_review', 'in_signature'], force: ['awaiting_effective_date', 'active'], ended: ['expired', 'terminated', 'closed', 'cancelled'] };
  var TERM_KEYS = ['typeId', 'entityId', 'counterpartyId', 'amount', 'currency', 'noticeValue', 'noticeUnit', 'effective', 'expiration'];
  var PROCESS_FLOW_VERSION = 1;
  /* phase 3: amendments (spec 3 G1 to G17) */
  var AMEND_KINDS = { change: 'Change', termination: 'Termination', extension: 'Extension' };
  var AMEND_TITLE = { change: 'Amendment to', termination: 'Termination of', extension: 'Extension of' };
  var AMEND_ACCEPT = { change: DATE_STATES, extension: DATE_STATES, termination: ['awaiting_effective_date', 'active'] };
  var OPEN_DONE = ['applied', 'cancelled'];
  var UNSIGNED = PRE_SIGN;
  var FIXTURE_TODAY = '2026-12-11';

  function fixtures() {
    var s = {
      role: 'admin',
      seq: 127,
      currentId: 'r123',
      types: [
        { id: 't1', code: 'nda', name: 'NDA', description: 'Mutual or one-way non-disclosure agreement.', active: true, sort: 10, cv: 1, deleted: false },
        { id: 't2', code: 'master_service_agreement', name: 'Master Service Agreement', description: 'Framework terms for recurring services.', active: true, sort: 20, cv: 2, deleted: false },
        { id: 't3', code: 'sales_contract', name: 'Sales Contract', description: 'Sale of goods or services.', active: true, sort: 30, cv: 1, deleted: false },
        { id: 't4', code: 'other', name: 'Other', description: null, active: true, sort: 90, cv: 1, deleted: false },
        { id: 't5', code: 'distribution', name: 'Distribution Agreement', description: 'Retired in 2026; kept for existing records.', active: false, sort: 50, cv: 3, deleted: false }
      ],
      entities: [
        { id: 'e1', legalName: 'Arcmoor Systems Sp. z o.o.', legalForm: 'Sp. z o.o.', reg: '0000912345', tax: 'PL7770001234', street: 'ul. Fikcyjna 12', city: 'Poznań', postal: '60-001', country: 'PL', email: 'legal@arcmoor.example', isDefault: true, active: true, deleted: false },
        { id: 'e2', legalName: 'Arcmoor Systems GmbH', legalForm: 'GmbH', reg: 'HRB 000417', tax: 'DE000000417', street: 'Beispielweg 4', city: 'Leipzig', postal: '04109', country: 'DE', email: 'recht@arcmoor.example', isDefault: false, active: true, deleted: false },
        { id: 'e3', legalName: 'Arcmoor Trading Ltd', legalForm: 'Ltd', reg: '00000999', tax: 'GB000000999', street: '1 Example Row', city: 'Leeds', postal: 'LS1 0AA', country: 'GB', email: 'legal-uk@arcmoor.example', isDefault: false, active: false, deleted: false }
      ],
      records: [
        rec('r116', 116, 'Cold-chain pilot — Quillbrook', 'Three-month pilot of chilled storage; owner later lost Contracts access.', 't4', 'e2', 'cp2', 'u4', null, null, '2025-01-15', '2025-04-14', null, null, '2025-01-10 10:00', '2025-01-15 09:30'),
        rec('r117', 117, 'Mutual NDA — Velloran product data', 'Exchange of recipe and allergen data before the 2027 tender.', 't1', 'e1', 'cp1', 'u2', null, null, '2025-03-01', '2027-02-28', 30, 'days', '2025-02-20 09:12', '2025-03-02 11:40'),
        rec('r118', 118, 'Distribution terms — Tessaline DACH', 'Exclusive distribution of ceramic lines in Germany, Austria, Switzerland.', 't5', 'e3', 'cp3', 'u3', '120000', 'EUR', '2025-04-01', '2026-06-30', 3, 'months', '2025-03-10 15:03', '2026-05-18 08:20'),
        rec('r119', 119, 'Master Service Agreement — Quillbrook', 'Warehousing and last-mile services, framework with yearly price review.', 't2', 'e2', 'cp2', 'u1', '250000', 'EUR', '2026-01-01', '2028-12-31', 6, 'months', '2025-11-03 10:00', '2026-11-28 16:45'),
        rec('r121', 121, 'Sales Contract — Orvane clinic rollout', 'Hardware and onboarding for 14 clinics.', 't3', 'e1', 'cp4', 'u2', '1480000', 'PLN', '2026-09-15', '2027-09-14', 60, 'days', '2026-08-30 13:30', '2026-12-01 09:05'),
        rec('r122', 122, 'Kestrelmoor kiln parts supply', 'Spare parts for kiln line 3, quarterly deliveries.', 't3', 'e1', 'cp5', 'u3', '86500.50', 'USD', '2026-11-01', '2027-10-31', 4, 'weeks', '2026-10-12 12:00', '2026-12-04 10:10'),
        rec('r123', 123, 'Velloran 2027 supply agreement', 'Supply of packaging film for 2027 to 2029 with volume rebates.', 't2', 'e1', 'cp1', 'u1', '412000', 'PLN', '2027-01-01', '2029-12-31', 3, 'months', '2026-10-14 08:30', '2026-12-09 14:22'),
        rec('r124', 124, 'Pilot evaluation — Tessaline', null, 't4', 'e1', 'cp3', 'u2', null, null, '2027-01-15', '2028-01-14', null, null, '2026-12-08 17:02', '2026-12-08 17:02'),
        rec('r110', 110, 'Fleet telematics services — Orvane', 'Vehicle tracking for the clinic courier fleet.', 't2', 'e1', 'cp4', 'u3', '96000', 'EUR', '2024-04-01', '2027-03-31', 3, 'months', '2024-03-12 10:00', '2026-09-30 00:15'),
        rec('r111', 111, 'Amendment to CR-000110', 'Fleet grows from 40 to 48 vehicles from 2025.', 't2', 'e1', 'cp4', 'u3', '96000', 'EUR', '2025-01-01', '2027-03-31', 3, 'months', '2024-11-05 09:00', '2025-01-01 00:15'),
        rec('r120', 120, 'Termination of CR-000110', 'Orvane moves courier tracking in-house.', 't2', 'e1', 'cp4', 'u3', '96000', 'EUR', '2026-09-30', '2027-03-31', 3, 'months', '2026-06-10 14:00', '2026-09-30 00:15'),
        rec('r113', 113, 'Ceramic glaze supply — Tessaline', 'Framework for glaze and frit deliveries to the Leipzig plant.', 't3', 'e2', 'cp3', 'u2', '58000', 'EUR', '2025-01-01', '2027-12-31', 2, 'months', '2024-11-18 11:00', '2026-12-10 11:15'),
        rec('r125', 125, 'Termination of CR-000113', 'Tessaline closes the Leipzig plant; deliveries end mid-2027.', 't3', 'e2', 'cp3', 'u2', '58000', 'EUR', '2027-06-30', '2027-12-31', 2, 'months', '2026-12-09 08:40', '2026-12-10 10:05'),
        rec('r126', 126, 'Amendment to CR-000113', 'Frit price increase from February 2027.', 't3', 'e2', 'cp3', 'u2', '64500', 'EUR', '2027-02-01', '2027-12-31', 2, 'months', '2026-12-10 11:15', '2026-12-10 11:15')
      ],
      documents: [
        doc('dA', 'r123', 'contract', 'Velloran supply agreement', [
          ver(1, 'Velloran_supply_agreement_draft.docx', 84000, 'u2', '2026-10-14 08:41', 'First draft from the sales team.'),
          ver(2, 'Velloran_supply_agreement_redlines.docx', 91000, 'u2', '2026-10-29 12:10', 'Counterparty redlines accepted except clause 9.'),
          ver(3, 'Velloran_supply_agreement_executed.pdf', 1210000, 'u1', '2026-12-03 09:55', 'Executed copy received by email.')
        ]),
        doc('dB', 'r123', 'schedule', 'Schedule A — 2027 price list', [ver(1, 'Schedule_A_price_list.pdf', 210000, 'u2', '2026-10-29 12:14', null)]),
        doc('dC', 'r123', 'supporting', 'Credit check summary', [ver(1, 'credit_check_summary.png', 340000, 'u1', '2026-11-04 10:02', 'Internal, do not send.')]),
        doc('dD', 'r119', 'contract', 'Quillbrook MSA', [ver(1, 'Quillbrook_MSA.docx', 120000, 'u1', '2025-11-03 10:20', null), ver(2, 'Quillbrook_MSA_final.pdf', 980000, 'u1', '2025-12-18 15:00', 'Final text.')]),
        doc('dE', 'r119', 'schedule', 'Service levels', [ver(1, 'Service_levels.pdf', 150000, 'u1', '2025-12-18 15:02', null)]),
        doc('dF', 'r119', 'other', 'Kick-off notes', [ver(1, 'Kickoff_notes.docx', 40000, 'u3', '2026-01-08 09:00', null)]),
        doc('dG', 'r117', 'contract', 'Mutual NDA', [ver(1, 'Mutual_NDA_Velloran.pdf', 310000, 'u2', '2025-03-02 11:38', null)]),
        doc('dH', 'r121', 'contract', 'Orvane sales contract', [ver(1, 'Orvane_sales_contract.pdf', 760000, 'u2', '2026-09-10 14:00', null)]),
        doc('dI', 'r118', 'contract', 'Distribution agreement', [ver(1, 'Tessaline_distribution.pdf', 640000, 'u3', '2025-03-28 10:00', null)]),
        doc('dJ', 'r118', 'schedule', 'Territory map', [ver(1, 'Territory_map.png', 520000, 'u3', '2025-03-28 10:05', null)]),
        doc('dK', 'r122', 'contract', 'Kiln parts supply terms', [ver(1, 'Kestrelmoor_supply_terms.docx', 88000, 'u3', '2026-10-12 12:30', null)]),
        doc('dL', 'r116', 'contract', 'Cold-chain pilot agreement', [ver(1, 'Cold_chain_pilot.pdf', 410000, 'u4', '2025-01-10 10:20', null)]),
        doc('dM', 'r121', 'supporting', 'Clinic list and opening dates', [ver(1, 'Orvane_clinic_list.pdf', 120000, 'u2', '2026-11-20 11:00', 'Internal planning list.')]),
        doc('dN', 'r124', 'contract', 'Pilot evaluation agreement', [ver(1, 'Tessaline_pilot_evaluation.pdf', 280000, 'u2', '2026-12-02 15:00', null)]),
        doc('dO', 'r117', 'supporting', 'Data exchange log', [ver(1, 'Velloran_data_exchange_log.pdf', 95000, 'u2', '2025-06-12 09:30', 'Which files were shared and when.')]),
        doc('dP', 'r110', 'contract', 'Telematics services agreement', [ver(1, 'Orvane_telematics_agreement.pdf', 720000, 'u3', '2024-03-20 15:00', null)]),
        doc('dQ', 'r111', 'contract', 'Amending agreement no. 1', [ver(1, 'Orvane_amending_agreement_1.pdf', 210000, 'u3', '2024-11-20 10:00', null)]),
        doc('dR', 'r120', 'contract', 'Termination letter', [ver(1, 'Orvane_termination_letter.pdf', 160000, 'u3', '2026-06-12 09:00', null)]),
        doc('dS', 'r113', 'contract', 'Glaze supply agreement', [ver(1, 'Tessaline_glaze_supply.pdf', 640000, 'u2', '2024-12-10 12:00', null), ver(2, 'Tessaline_glaze_supply_annex_scan.pdf', 650000, 'u2', '2024-12-14 16:20', 'Scan with the wrong annex attached.')]),
        doc('dU', 'r125', 'contract', 'Termination letter', [ver(1, 'Tessaline_termination_letter.pdf', 150000, 'u2', '2026-12-09 08:50', null)]),
        doc('dT', 'r126', 'contract', 'Amending agreement no. 1 (draft)', [ver(1, 'Tessaline_amending_agreement_1.docx', 64000, 'u2', '2026-12-10 11:20', 'Price table from the 2027 offer.')])
      ],
      history: {},
      list: { view: 'active', search: '', filters: {}, filterDraft: null, filterOpen: false, filterError: null, sort: { key: 'updated', dir: 'desc' } },
      flags: { noEntity: false, noType: false, conflict: false, guard: false, tooLarge: false, quota: false, ownerLost: false, holdJob: false, staleSign: false, applyFail: false, textStale: false, importLost: false },
      textJobs: [], textIndex: {}, textFailedOnce: {}, textLog: null,
      today: FIXTURE_TODAY,
      lastFrame: null, dialogBack: 's4',
      send: { error: null },
      sign: null,
      closeForm: { reason: '', error: null },
      cancelForm: { error: null },
      undo: {},
      profileSeg: 'all',
      importBatch: { typeId: '', counterpartyId: '', entityId: 'default', sample: 0, rows: [] },
      jobLog: null,
      createDraft: null, createErrors: {}, prefill: null,
      editDraft: null, editErrors: {},
      handover: { ownerId: '', note: '', error: null },
      bulk: { ids: [], open: false, ownerId: '', note: '', error: null },
      upload: { mode: 'new', docId: null, values: { file: '', kind: 'contract', title: '', note: '' }, errors: {}, serverError: null },
      drawerDocId: 'dA',
      renaming: null,
      removing: null,
      typeForm: { id: 't2', values: null, errors: {} },
      entityForm: { id: 'e1', values: null, errors: {}, formError: null },
      entityDelete: null,
      alerts: {},
      toast: null,
      profiles: [
        profile('cp1', 'Velloran Foods S.A.', 'office@velloran.example', '19 Parkowa, Poznań, PL', [
          { name: 'Marta Kielan', email: 'marta@velloran.example', isRepresentative: true },
          { name: 'Jan Lis', email: 'finance@velloran.example', isRepresentative: false }
        ], '2027-10-31', { company: 'co1', person: 'pe1', deal: 'de1' }),
        profile('cp2', 'Quillbrook Logistics B.V.', 'hq@quillbrook.example', '12 Havenweg, Rotterdam, NL', [
          { name: 'Ada Lindqvist-Okoro', email: 'ada@quillbrook.example', isRepresentative: true }
        ], '2026-09-30', { company: 'co2' }),
        profile('cp3', 'Tessaline Retail GmbH', 'info@tessaline.example', '34 Markt, Leipzig, DE', []),
        profile('cp4', 'Orvane Medical Sp. z o.o.', 'office@orvane.example', '11 Morska, Gdańsk, PL', [], '2027-05-01'),
        profile('cp5', 'Kestrelmoor Ceramics Ltd', 'hq@kestrelmoor.example', '12 High Street, Stoke, GB', [])
      ],
      profileId: 'cp1', profileArchived: false, profileDraft: null, profileError: ''
    };
    s.history.r123 = [
      hist('2026-10-14 08:30', 'u2', 'created', 'created the contract', ['Owner: Tomasz Rędzia', 'Our legal entity: Arcmoor Systems Sp. z o.o.'], null, 'Master Service Agreement', 1),
      hist('2026-10-14 08:41', 'u2', 'doc', 'uploaded document “Velloran supply agreement” (v1)', ['Kind: Contract', 'File: Velloran_supply_agreement_draft.docx'], 'First draft from the sales team.', 'Master Service Agreement', 1),
      hist('2026-10-29 12:10', 'u2', 'version', 'uploaded version 2 of “Velloran supply agreement”', ['File: Velloran_supply_agreement_redlines.docx'], 'Counterparty redlines accepted except clause 9.', 'Master Service Agreement', 1),
      hist('2026-10-29 12:14', 'u2', 'doc', 'uploaded document “Schedule A — 2027 price list” (v1)', ['Kind: Schedule'], null, 'Master Service Agreement', 1),
      hist('2026-11-04 10:02', 'u1', 'doc', 'uploaded document “Credit check summary” (v1)', ['Kind: Supporting'], 'Internal, do not send.', 'Master Service Agreement', 2),
      hist('2026-11-20 16:05', 'u2', 'handover', 'handed the contract over to Anna Nowicka', ['Owner: Tomasz Rędzia → Anna Nowicka'], 'Moving to the enterprise team from December; Anna takes over renewals.', 'Master Service Agreement', 2),
      hist('2026-12-03 09:55', 'u1', 'version', 'uploaded version 3 of “Velloran supply agreement”', ['File: Velloran_supply_agreement_executed.pdf'], 'Executed copy received by email.', 'Master Service Agreement', 2),
      hist('2026-12-09 14:22', 'u1', 'updated', 'updated metadata', ['Value: 398,000.00 PLN → 412,000.00 PLN', 'Notice period: 60 days → 3 months'], null, 'Master Service Agreement', 2)
    ];
    function lc(id, st, at, extra) { var r = s.records.find(function (x) { return x.id === id; }); r.state = st; r.stateChangedAt = at; Object.assign(r, extra || {}); }
    lc('r116', 'closed', '2025-04-22 09:00', { closureReason: 'Pilot ended on 14 April 2025; Quillbrook chose not to continue.' });
    lc('r117', 'active', '2025-03-01 00:15');
    lc('r118', 'expired', '2026-07-01 00:15');
    lc('r119', 'cancelled', '2025-12-20 11:00');
    lc('r121', 'in_signature', '2026-12-01 09:05');
    lc('r122', 'in_review', '2026-12-04 10:10');
    lc('r123', 'draft', '2026-12-09 14:22', { legacy: true });
    lc('r124', 'awaiting_effective_date', '2026-12-08 17:02');
    s.records.find(function (r) { return r.id === 'r121'; }).sentParty = snapshotFrom(null, { counterpartyId: 'cp4' }, null, s.profiles).counterparty;
    function pk(id, order, primary) { var d = s.documents.find(function (x) { return x.id === id; }); d.inPackage = true; d.order = order; d.isPrimary = !!primary; }
    function signed(rid, signedOn, docId, fileName, size, by, at) {
      var r = s.records.find(function (x) { return x.id === rid; }), e = s.entities.find(function (x) { return x.id === r.entityId; });
      var d = s.documents.find(function (x) { return x.id === docId; });
      d.versions.push(sver(d.versions.length + 1, fileName, size, by, at, 'Executed copy.', snapshotFrom(e, r, signedOn, s.profiles)));
      s.documents.forEach(function (x) { if (x.recordId === rid && x.inPackage) { x.sig = 'signed'; x.signedOn = signedOn; } });
    }
    pk('dL', 0, true); signed('r116', '2025-01-14', 'dL', 'Cold_chain_pilot_signed.pdf', 460000, 'u4', '2025-01-15 09:30');
    pk('dG', 0, true); signed('r117', '2025-02-27', 'dG', 'Mutual_NDA_Velloran_signed.pdf', 330000, 'u2', '2025-03-02 11:40');
    pk('dI', 0, true); pk('dJ', 1); signed('r118', '2025-03-28', 'dI', 'Tessaline_distribution_signed.pdf', 690000, 'u3', '2025-03-28 16:00');
    pk('dD', 0, true); pk('dE', 1);
    pk('dH', 0, true);
    pk('dK', 0, true);
    pk('dN', 0, true); signed('r124', '2026-12-05', 'dN', 'Tessaline_pilot_signed.jpeg', 1800000, 'u2', '2026-12-08 17:00');
    s.history.r124 = [
      hist('2026-12-08 17:00', 'u2', 'signed', 'recorded the signature', ['Signed on: 2026-12-05', 'Signed copy: Tessaline_pilot_signed.jpeg (v2 of “Pilot evaluation agreement”)', 'Documents marked signed: Pilot evaluation agreement', 'Contract state: In signature → Awaiting effective date'], null, 'Other', 1)
    ];
    s.history.r124[0].flow = PROCESS_FLOW_VERSION;
    /* phase 3 seeds: CR-000110 terminated (applied change CR-000111, applied termination CR-000120); CR-000113 active with a waiting termination CR-000125 and an open draft change CR-000126 */
    function am(id, parentId, kind, base) { var r = s.records.find(function (x) { return x.id === id; }); r.relation = 'amendment'; r.parentId = parentId; r.kind = kind; r.base = base || null; return r; }
    lc('r110', 'terminated', '2026-09-30 00:15', { terminationDate: '2026-09-30' });
    lc('r113', 'active', '2025-01-01 00:15');
    am('r111', 'r110', 'change', { amount: '80000', currency: 'EUR', expiration: '2027-03-31', noticeValue: 3, noticeUnit: 'months' });
    lc('r111', 'applied', '2025-01-01 00:15', { appliedAt: '2025-01-01 00:15', appliedChanges: [{ field: 'value', label: 'Value', from: '80,000.00 EUR', to: '96,000.00 EUR' }] });
    am('r120', 'r110', 'termination');
    lc('r120', 'applied', '2026-09-30 00:15', { appliedAt: '2026-09-30 00:15', appliedChanges: [{ field: 'terminationDate', label: 'Termination date', from: 'none', to: '2026-09-30' }] });
    am('r125', 'r113', 'termination');
    lc('r125', 'awaiting_effective_date', '2026-12-10 10:05');
    am('r126', 'r113', 'change', { amount: '58000', currency: 'EUR', expiration: '2027-12-31', noticeValue: 2, noticeUnit: 'months' });
    lc('r126', 'draft', '2026-12-10 11:15');
    pk('dP', 0, true); signed('r110', '2024-03-28', 'dP', 'Orvane_telematics_signed.pdf', 760000, 'u3', '2024-03-28 17:00');
    pk('dQ', 0, true); signed('r111', '2024-12-02', 'dQ', 'Orvane_amending_agreement_1_signed.pdf', 230000, 'u3', '2024-12-02 11:00');
    pk('dR', 0, true); signed('r120', '2026-06-24', 'dR', 'Orvane_termination_letter_signed.pdf', 170000, 'u1', '2026-06-24 09:30');
    pk('dS', 0, true);
    var dS = s.documents.find(function (x) { return x.id === 'dS'; });
    dS.versions[1].signedCopy = true; dS.versions[1].snapshot = snapshotFrom(s.entities[1], s.records.find(function (x) { return x.id === 'r113'; }), '2024-12-14', s.profiles);
    dS.sig = 'signed'; dS.signedOn = '2024-12-14';
    pk('dU', 0, true); signed('r125', '2026-12-10', 'dU', 'Tessaline_termination_letter_signed.pdf', 160000, 'u3', '2026-12-10 10:05');
    pk('dT', 0, true);
    var cfg = function (n) { return n === 'msa' ? ['Master Service Agreement', 2] : ['Sales Contract', 1]; };
    function h(at, actor, kind, title, lines, note, t, extra) { var x = hist(at, actor, kind, title, lines, note, cfg(t)[0], cfg(t)[1]); return Object.assign(x, extra || {}); }
    s.history.r110 = [
      h('2024-03-12 10:00', 'u3', 'created', 'created the contract', ['Owner: Lena Vogt', 'Our legal entity: Arcmoor Systems Sp. z o.o.'], null, 'msa'),
      h('2024-03-28 17:00', 'u3', 'signed', 'recorded the signature', ['Signed on: 2024-03-28', 'Contract state: In signature → Awaiting effective date'], null, 'msa', { flow: 1 }),
      h('2025-01-01 00:15', 'system', 'amendment', 'changed the contract', ['Value: 80,000.00 EUR → 96,000.00 EUR'], null, 'msa', { flow: 1, source: 'r111' }),
      h('2026-09-30 00:15', 'system', 'amendment', 'terminated the contract', ['Termination date: none → 2026-09-30', 'Contract state: Active → Terminated'], null, 'msa', { flow: 1, source: 'r120' })
    ];
    s.history.r111 = [
      h('2024-11-05 09:00', 'u3', 'created', 'started an amendment of CR-000110', ['Kind: Change', 'Baseline: value 80,000.00 EUR, expiration 2027-03-31, notice 3 months'], null, 'msa'),
      h('2024-12-02 11:00', 'u3', 'signed', 'recorded the signature', ['Signed on: 2024-12-02', 'Contract state: In signature → Awaiting effective date'], null, 'msa', { flow: 1 }),
      h('2025-01-01 00:15', 'system', 'amendment', 'applied the amendment to CR-000110', ['Value: 80,000.00 EUR → 96,000.00 EUR', 'Contract state: Awaiting effective date → Applied'], null, 'msa', { flow: 1 })
    ];
    s.history.r120 = [
      h('2026-06-10 14:00', 'u3', 'created', 'started a termination of CR-000110', ['Kind: Termination'], null, 'msa'),
      h('2026-06-24 09:30', 'u1', 'signed', 'recorded the signature', ['Signed on: 2026-06-24', 'Termination date: 2026-09-30', 'Contract state: In signature → Awaiting effective date'], null, 'msa', { flow: 1 }),
      h('2026-09-30 00:15', 'system', 'amendment', 'applied the termination to CR-000110', ['Termination date: none → 2026-09-30', 'Contract state: Awaiting effective date → Applied'], null, 'msa', { flow: 1 })
    ];
    s.history.r113 = [
      h('2024-11-18 11:00', 'u2', 'created', 'created the contract', ['Owner: Tomasz Rędzia', 'Our legal entity: Arcmoor Systems GmbH'], null, 'sales'),
      h('2024-12-14 16:20', 'u3', 'signed', 'recorded the signature', ['Signed on: 2024-12-14', 'Signed copy: Tessaline_glaze_supply_annex_scan.pdf (v2 of “Glaze supply agreement”)', 'Contract state: In signature → Awaiting effective date'], null, 'sales', { flow: 1 }),
      h('2026-12-09 08:40', 'u2', 'amendment', 'started termination CR-000125', ['Kind: Termination'], null, 'sales', { source: 'r125' }),
      h('2026-12-10 10:05', 'u3', 'amendment', 'termination CR-000125 signed; it terminates the contract on 2027-06-30', ['Termination date: 2027-06-30'], null, 'sales', { flow: 1, source: 'r125' }),
      h('2026-12-10 11:15', 'u2', 'amendment', 'started amendment CR-000126', ['Kind: Change'], null, 'sales', { source: 'r126' })
    ];
    s.history.r125 = [
      h('2026-12-09 08:40', 'u2', 'created', 'started a termination of CR-000113', ['Kind: Termination'], null, 'sales'),
      h('2026-12-10 10:05', 'u3', 'signed', 'recorded the signature', ['Signed on: 2026-12-10', 'Termination date: 2027-06-30', 'Contract state: Draft → Awaiting effective date'], null, 'sales', { flow: 1 })
    ];
    s.history.r126 = [
      h('2026-12-10 11:15', 'u2', 'created', 'started an amendment of CR-000113', ['Kind: Change', 'Baseline: value 58,000.00 EUR, expiration 2027-12-31, notice 2 months'], null, 'sales'),
      h('2026-12-10 11:22', 'u2', 'updated', 'updated the proposed changes', ['Value: 58,000.00 EUR → 64,500.00 EUR', 'Effective date: empty → 2027-02-01'], null, 'sales')
    ];
    return s;
  }
  function snapshotFrom(e, r, signedOn, profiles) {
    var party = r.sentParty || (profiles || state.profiles).find(function (p) { return p.id === r.counterpartyId; });
    return {
      entity: e ? { legalName: e.legalName, legalForm: e.legalForm, reg: e.reg, tax: e.tax, address: [e.street, e.postal + ' ' + e.city, e.country].join(', '), email: e.email } : null,
      counterparty: party ? { id: party.id, name: party.name, address: party.address, email: party.email } : null,
      signedOn: signedOn
    };
  }
  function rec(id, seq, title, description, typeId, entityId, counterpartyId, ownerId, amount, currency, effective, expiration, noticeValue, noticeUnit, createdAt, updatedAt) {
    return { id: id, seq: seq, number: num(seq), title: title, description: description, typeId: typeId, entityId: entityId, counterpartyId: counterpartyId, ownerId: ownerId, amount: amount, currency: currency, effective: effective, expiration: expiration, noticeValue: noticeValue, noticeUnit: noticeUnit, createdAt: createdAt, updatedAt: updatedAt, deleted: false, archived: false, state: 'draft', stateChangedAt: createdAt, legacy: false, closureReason: null, rev: 1,
      relation: 'main', parentId: null, kind: null, base: null, terminationDate: null, appliedAt: null, appliedChanges: null, cancelReason: null, voided: null };
  }
  function doc(id, recordId, kind, title, versions) { return { id: id, recordId: recordId, kind: kind, title: title, versions: versions, deleted: false, inPackage: false, isPrimary: false, order: null, sig: 'not_signed', signedOn: null, current: null }; }
  function ver(n, fileName, size, by, at, note) { return { n: n, fileName: fileName, size: size, by: by, at: at, note: note, signedCopy: false, snapshot: null, origin: 'upload', voided: null }; }
  function sver(n, fileName, size, by, at, note, snapshot) { var v = ver(n, fileName, size, by, at, note); v.signedCopy = true; v.snapshot = snapshot; return v; }
  function hist(at, actor, kind, title, lines, note, typeName, cv) { return { at: at, actor: actor, kind: kind, title: title, lines: lines || [], note: note, stamp: { type: typeName, cv: cv } }; }

  var state = fixtures();

  /* ── helpers ─────────────────────────────────────────────── */
  function esc(v) { return String(v == null ? '' : v).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;'); }
  function icon(n) { return '<svg aria-hidden="true"><use href="#ic-' + n + '"/></svg>'; }
  function num(seq) { return 'CR-' + String(seq).padStart(6, '0'); }
  function roleOf(r) { return ROLES[r || state.role]; }
  function can(f, r) {
    return roleOf(r).features.some(function (g) {
      if (g === f) return true;
      if (g.slice(-2) === '.*') return f.indexOf(g.slice(0, -1)) === 0;
      return false;
    });
  }
  function me(r) { return roleOf(r).user; }
  function pad(n) { return String(n).padStart(2, '0'); }
  function nowStamp() { var d = new Date(); return (state ? state.today : FIXTURE_TODAY) + ' ' + pad(d.getHours()) + ':' + pad(d.getMinutes()); }
  function fmtMoney(a, c) {
    if (a == null || a === '') return '<span class="muted">—</span>';
    return '<span class="num">' + Number(a).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 }) + '</span> ' + esc(c);
  }
  function moneyText(a, c) { return a == null || a === '' ? 'none' : Number(a).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 }) + ' ' + c; }
  function fmtDate(d) { return d ? '<span class="num">' + esc(d) + '</span>' : '<span class="muted">—</span>'; }
  function fmtSize(b) { return b >= 1000000 ? (b / 1000000).toFixed(1) + ' MB' : Math.round(b / 1000) + ' KB'; }
  function ext(name) { var m = /\.([a-z0-9]+)$/i.exec(name || ''); return m ? m[1].toLowerCase() : ''; }
  function stem(name) { return String(name || '').replace(/\.[a-z0-9]+$/i, '').replace(/_/g, ' '); }
  function typeById(id) { return state.types.find(function (t) { return t.id === id; }); }
  function entityById(id) { return state.entities.find(function (e) { return e.id === id; }); }
  function recordById(id) { return state.records.find(function (r) { return r.id === id; }); }
  function docById(id) { return state.documents.find(function (d) { return d.id === id; }); }
  function liveRecords() { return state.records.filter(function (r) { return !r.deleted; }); }
  function liveMains() { return liveRecords().filter(function (r) { return r.relation !== 'amendment'; }); }
  function isAmend(r) { return !!r && r.relation === 'amendment'; }
  function parentOf(r) { return isAmend(r) ? recordById(r.parentId) : null; }
  function amendmentsOf(p) { return liveRecords().filter(function (a) { return a.parentId === p.id; }).sort(function (x, y) { return x.seq - y.seq; }); }
  function openAmendments(p) { return amendmentsOf(p).filter(function (a) { return OPEN_DONE.indexOf(a.state) < 0; }); }
  function inAmendment(p) { return !isAmend(p) && openAmendments(p).length > 0; }
  function waitingTermination(p) { return openAmendments(p).find(function (a) { return a.kind === 'termination' && a.state === 'awaiting_effective_date'; }) || null; }
  function applyFailed(p) { return openAmendments(p).some(function (a) { return a.state === 'awaiting_effective_date' && a.effective && a.effective < state.today; }); }
  function archivedChain(r) { return !!r && (r.archived || (isAmend(r) && !!parentOf(r) && parentOf(r).archived)); }
  function amendKindLabel(r) { return AMEND_KINDS[r.kind] || 'Amendment'; }
  function archivedRefusal(r) {
    if (r.archived) return refuse('recordArchived', 409, 'This ' + (isAmend(r) ? 'amendment' : 'contract') + ' is archived. Unarchive it first; until then only delete and unarchive are possible.');
    return refuse('recordArchived', 409, 'The parent contract is archived: unarchive it to work on this amendment.');
  }
  function liveTypes() { return state.types.filter(function (t) { return !t.deleted; }).sort(function (a, b) { return a.sort - b.sort; }); }
  function activeTypes() { return state.flags.noType ? [] : liveTypes().filter(function (t) { return t.active; }); }
  function liveEntities() { return state.entities.filter(function (e) { return !e.deleted; }); }
  function activeEntities() { return state.flags.noEntity ? [] : liveEntities().filter(function (e) { return e.active; }); }
  function defaultEntity() { return activeEntities().find(function (e) { return e.isDefault; }); }
  function docsFor(rid) { return state.documents.filter(function (d) { return d.recordId === rid && !d.deleted; }); }
  function eligibleOwners() { return Object.keys(USERS).filter(function (k) { return USERS[k].clm && USERS[k].active; }); }
  function isEligible(id) { return eligibleOwners().indexOf(id) >= 0; }
  function filterOwners() {
    var ids = eligibleOwners();
    liveRecords().forEach(function (r) { if (ids.indexOf(r.ownerId) < 0) ids.push(r.ownerId); });
    return ids;
  }
  function noAccessBadge(id) { return isEligible(id) ? '' : ' <span class="badge badge-neutral" title="This user no longer has Contracts access but still owns contracts">No access</span>'; }
  function entityBadge(e) { return e.deleted ? ' <span class="badge badge-warning">Deleted</span>' : !e.active ? ' <span class="badge badge-warning">Inactive</span>' : ''; }
  function archivedBadge(r) { return r.archived ? ' <span class="badge badge-neutral">' + icon('archive') + 'Archived</span>' : ''; }
  function typeName(id) { var t = typeById(id); return t ? t.name : '—'; }
  function entityName(id) { var e = entityById(id); return e ? e.legalName : null; }
  function profileById(id) { return state.profiles.find(function (p) { return p.id === id; }); }
  function profileOptions(empty) {
    return [['', empty]].concat(state.profiles.map(function (p) { return [p.id, p.name]; }));
  }
  function profileLabel(id) {
    if (!id) return '—';
    return can('clm.counterparties.view') && profileById(id) ? profileById(id).name : 'Linked counterparty';
  }
  function screening(p) {
    if (!p.screened) return 'Not screened';
    var expired = p.screeningValidUntil < new Date().toISOString().slice(0, 10);
    return (expired ? 'Expired on ' : 'Current through ') + p.screeningValidUntil;
  }
  function owner(id) { return id === 'system' ? { name: 'System', ini: 'SY' } : USERS[id] || { name: 'Unknown', ini: '?' }; }
  function avatar(id) { var u = owner(id); return '<span class="avatar avatar-sm" aria-hidden="true">' + esc(u.ini) + '</span>'; }
  function addHistory(rid, kind, title, lines, note, opts) {
    var r = recordById(rid); var t = typeById(r.typeId);
    var h = hist(nowStamp(), opts && opts.actor ? opts.actor : me(), kind, title, lines, note, t ? t.name : '—', t ? t.cv : 1);
    if (opts && opts.afterSignature) h.afterSignature = opts.afterSignature;
    if (opts && opts.flow) h.flow = PROCESS_FLOW_VERSION;
    if (opts && opts.source) h.source = opts.source;
    if (opts && opts.reason) h.reason = opts.reason;
    if (opts && opts.profileChange) h.profileChange = { from: opts.profileChange.from || null, to: opts.profileChange.to || null };
    (state.history[rid] = state.history[rid] || []).push(h);
    return h;
  }
  function profileChangeOpt(fromId, toId) { return (fromId || null) === (toId || null) ? null : { from: fromId || null, to: toId || null }; }
  function profileChangeHtml(pc) {
    if (!pc) return '';
    if (!can('clm.counterparties.view')) return '<ul class="tl-lines" data-hist-profile data-redacted="true"><li>Counterparty: changed <span class="t-hint">(you cannot view counterparty profiles)</span></li></ul>';
    function nm(id) { var p = id ? profileById(id) : null; return id ? (p ? p.name : 'Unavailable profile') : 'none'; }
    return '<ul class="tl-lines" data-hist-profile data-redacted="false"><li>Counterparty: ' + esc(nm(pc.from)) + ' → ' + esc(nm(pc.to)) + '</li></ul>';
  }
  function bump(r) { r.updatedAt = nowStamp(); r.rev = (r.rev || 1) + 1; }

  /* ── phase 2 helpers: state, package, guard, refusals ────── */
  function stateLabel(s) { return STATE_LABEL[s] || s; }
  function stateBadge(r) { return '<span class="badge badge-' + STATE_TONE[r.state] + '" data-state="' + r.state + '">' + esc(stateLabel(r.state)) + '</span>'; }
  function addDays(day, n) { var d = new Date(day + 'T00:00:00Z'); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); }
  function dateState(r, today) {
    today = today || state.today;
    if (r.relation !== 'amendment' && r.terminationDate && r.terminationDate <= today) return 'terminated';
    if (r.effective && r.effective > today) return 'awaiting_effective_date';
    if (r.expiration && r.expiration < today) return 'expired';
    return 'active';
  }
  function syncPending(r) { return r.relation !== 'amendment' && MAIN_DATED.indexOf(r.state) >= 0 && dateState(r) !== r.state; }
  function pendingChip(r) {
    if (!syncPending(r)) return '';
    var tip = 'The daily job has not moved this contract yet. By its dates it is ' + stateLabel(dateState(r)) + ' today. The state updates at the next run (00:15 UTC) or on the next save.';
    return ' <span class="badge badge-warning" tabindex="0" role="note" data-pending title="' + esc(tip) + '" aria-label="State update pending. ' + esc(tip) + '">' + icon('history') + 'State update pending</span>';
  }
  function isSigned(r) { return SIGNED_STATES.indexOf(r.state) >= 0; }
  function pkgDocs(rid) { return docsFor(rid).filter(function (d) { return d.inPackage; }).sort(function (a, b) { return a.order - b.order; }); }
  function outDocs(rid) { return docsFor(rid).filter(function (d) { return !d.inPackage; }); }
  function primaryOf(rid) { return docsFor(rid).find(function (d) { return d.isPrimary; }) || null; }
  function renumber(rid) { pkgDocs(rid).forEach(function (d, i) { d.order = i; }); }
  function curVer(d) { return (d.current && d.versions[d.current - 1]) || d.versions[d.versions.length - 1]; }
  function sigBadge(d) { return d.sig === 'signed' ? '<span class="badge badge-success" data-sig="signed">Signed</span>' : '<span class="badge badge-neutral" data-sig="not_signed">Not signed</span>'; }
  function refuse(key, status, msg) { return { key: key ? 'clm.errors.' + key : '', status: status, msg: msg }; }
  function wsFrame(f) { return ['s4', 's6', 's7', 's18', 's24'].indexOf(f) >= 0 ? f : (f === 's15' || f === 's16') ? (state.upload && state.upload.back) || 's6' : 's4'; }
  function readOnlyMsg(r) { return r.state === 'cancelled' ? 'This contract is cancelled and read-only.' : 'This contract is closed: only its title and description can change.'; }
  function g8TermsLocked(r) { return !!r && !isAmend(r) && isSigned(r) && !r.needsReview && r.state !== 'closed'; }
  function partiesFrozenBy(r) { return r && !isAmend(r) ? openAmendments(r).find(function (a) { return a.state === 'in_signature'; }) || null : null; }
  function termsLockedFor(r) { return r.state === 'in_signature' || r.state === 'closed' || (isSigned(r) && !can('clm.sign')); }
  function allowedActions(r) {
    if (!r || r.deleted || archivedChain(r)) return [];
    var out = [];
    Object.keys(TRANSITIONS).forEach(function (a) {
      if (!actionFits(r, a)) return;
      if (reviewBlocks(r, a)) return;
      if (a === 'record_signature' ? can('clm.sign') : can('clm.manage')) out.push(a);
    });
    if (canConfirmImport(r)) out.push('confirm_import');
    return out;
  }
  function reviewBlocks(r, a) { return !!r.needsReview && !isSigned(r) && (a === 'send_to_signature' || a === 'record_signature'); }
  function reviewRefusal() { return refuse('reviewRequired', 409, 'Confirm the import before sending this contract for signature or recording a signature.'); }
  function actionFits(r, a) {
    if (!TRANSITIONS[a] || TRANSITIONS[a].indexOf(r.state) < 0) return false;
    if (a === 'confirm_reviewed') return !isAmend(r) && r.legacy;
    if (a === 'close') return !isAmend(r);
    if (a === 'confirm_extension') return isAmend(r) && r.kind === 'extension';
    if (isAmend(r) && r.kind === 'extension' && (a === 'send_to_signature' || a === 'return_to_review' || a === 'record_signature')) return false;
    return true;
  }
  function guardItem(key, msg, go, fix, settings) { return { key: key, msg: msg, go: go, fix: fix, settings: !!settings }; }
  function guardItems(r, mode) {
    var items = [], settings = can('clm.settings.manage');
    if (!String(r.title || '').trim()) items.push(guardItem('', 'Enter a title.', 's4', 'Open Details'));
    if (!r.ownerId) items.push(guardItem('ownerInvalid', 'Choose an owner.', 's4', 'Open Details'));
    if (!profileById(r.counterpartyId)) items.push(guardItem('counterpartyRequired', 'Choose a counterparty profile.', 's4', 'Set it in Details'));
    var e = entityById(r.entityId);
    if (!r.entityId || !e) items.push(guardItem('legalEntityRequired', 'Our legal entity is not set.', 's4', 'Choose one in Details', settings));
    else if (e.deleted || !e.active) items.push(guardItem('legalEntityUnavailable', '“' + e.legalName + '” is ' + (e.deleted ? 'deleted' : 'inactive') + '. Choose an active legal entity.', 's4', 'Choose another in Details', settings));
    var p = primaryOf(r.id);
    if (mode === 'send' && (!p || !p.versions.length)) items.push(guardItem('primaryDocumentRequired', 'The Contract Package has no primary Contract document.', 's18', 'Open the Contract Package'));
    pkgDocs(r.id).forEach(function (d) { if (!d.versions.length) items.push(guardItem('packageDocumentEmpty', '“' + d.title + '” has no version yet.', 's18', 'Open the Contract Package')); });
    if (isAmend(r)) {
      var par = parentOf(r);
      if (r.kind === 'termination' && !r.effective) items.push(guardItem('terminationDateRequired', 'Set the Termination date.', 's4', 'Set it in Details'));
      else if (r.kind === 'termination' && par && par.expiration && r.effective > par.expiration) items.push(guardItem('terminationAfterExpiration', 'The Termination date is after the contract\'s Expiration date ' + par.expiration + '.', 's4', 'Change it in Details'));
      else if (!parentAccepts(r, par)) items.push(guardItem('parentNotAccepting', (par ? par.number : 'The contract') + ' is ' + stateLabel(par ? par.state : '') + ' and no longer accepts this ' + (r.kind === 'termination' ? 'termination' : 'amendment') + '. An unsigned amendment is never cancelled automatically: cancel it to clear "In amendment".', 's22', 'Cancel this amendment'));
    }
    return items;
  }
  function guardHtml(items, title) {
    if (!items.length) return '';
    return '<div class="alert alert-warning" role="status" data-guard-list>' + icon('warn') + '<div class="grow"><div class="alert-title">' + esc(title) + '</div><ul class="guard-list">' +
      items.map(function (g) {
        return '<li data-guard="' + esc(g.key) + '" title="' + esc(g.key ? 'clm.errors.' + g.key : '') + '">' + esc(g.msg) + ' <a class="link" href="#' + g.go + '" data-goto="' + g.go + '"' + (g.go === 's22' ? ' data-act="openCancel"' : '') + '>' + esc(g.fix) + '</a>' +
          (g.settings ? ' · <a class="link" href="#s10" data-goto="s10">Settings → Our legal entities</a>' : '') + '</li>';
      }).join('') + '</ul></div></div>';
  }
  function errorAlert(err, title) {
    if (!err) return '';
    return '<div class="alert alert-error" role="alert" data-error-key="' + esc(err.key || '') + '" title="' + esc((err.key || '') + (err.status ? ' · ' + err.status : '')) + '">' + icon('warn') + '<div class="grow"><div class="alert-title">' + esc(title || err.title || 'The server refused this') + '</div><div>' + esc(err.msg) + '</div></div></div>';
  }
  function docRule(r, d, op) {
    if (!can('clm.manage')) return refuse('', 403, 'You need clm.manage to change documents.');
    if (r.archived) return refuse('recordArchived', 409, 'This contract is archived, so its documents are read-only. Unarchive it first.');
    if (archivedChain(r)) return archivedRefusal(r);
    if (r.state === 'closed' || r.state === 'cancelled' || r.state === 'applied') return refuse('recordReadOnly', 409, 'This ' + (isAmend(r) ? 'amendment' : 'contract') + ' is ' + stateLabel(r.state).toLowerCase() + ': its documents are read-only.');
    if (isAmend(r) && r.kind === 'extension' && (op === 'addToPkg' || op === 'order')) return refuse('packageClosed', 422, 'An extension has no Contract Package. Keep the Extension Letter on the Additional documents tab.');
    if (d && d.sig === 'signed') return refuse('documentSigned', 409, 'Signed documents and their versions cannot be changed.');
    var touchesPackage = (d && d.inPackage) || op === 'addToPkg' || op === 'order';
    if (r.state === 'in_signature' && touchesPackage) return refuse('packageFrozen', 409, 'The package is out for signature. Return it to review to change it.');
    if (isSigned(r) && op === 'addToPkg') return refuse('packageClosed', 422, 'The contract is signed: no document can join its package.');
    return null;
  }
  function oos(label, phase) {
    return '<span class="oos" role="note" title="Outside this prototype: arrives in ' + esc(phase) + '">' + icon('ban') + esc(label) + ' <small>Outside this prototype · ' + esc(phase) + '</small></span>';
  }
  function sel(name, options, value, attrs) {
    return '<span class="select-field"><select class="select" name="' + name + '" id="' + (attrs && attrs.id ? attrs.id : '') + '"' + (attrs && attrs.disabled ? ' disabled' : '') + (attrs && attrs.invalid ? ' aria-invalid="true"' : '') + '>' +
      options.map(function (o) { return '<option value="' + esc(o[0]) + '"' + (String(o[0]) === String(value == null ? '' : value) ? ' selected' : '') + '>' + esc(o[1]) + '</option>'; }).join('') + '</select>' + icon('chevron-down') + '</span>';
  }
  function field(label, id, control, err, hint, req) {
    return '<div class="field"><label for="' + id + '">' + esc(label) + (req ? ' <span class="req" aria-hidden="true">*</span>' : '') + '</label>' + control +
      (err ? '<p class="field-error" id="' + id + '-err" role="alert" title="' + esc(err.key || '') + '">' + esc(err.msg) + '</p>' : '') +
      (hint ? '<p class="t-hint" style="margin:0">' + hint + '</p>' : '') + '</div>';
  }
  function E(key, msg) { return { key: key ? 'clm.errors.' + key : '', msg: msg }; }

  /* ── shell ───────────────────────────────────────────────── */
  function sidebar(active, r) {
    var items = [];
    if (can('clm.view', r)) items.push(navItem('Contracts', 'scroll', 's1', active === 'contracts', 'data-act="navContracts"'));
    if (can('clm.counterparties.view', r)) items.push(navItem('Counterparties', 'building', 's11', active === 'profiles'));
    var html = '<aside class="sidebar"><div class="sidebar-brand"><span class="brand-mark">OM</span> <span class="ellipsis">Open Mercato</span></div>' +
      '<div class="sidebar-search">' + icon('search') + ' Search</div><nav class="sidebar-nav" aria-label="Main">' +
      '<div class="nav-group"><span>Contracts</span>' + icon('chevron-down') + '</div><div class="nav-items">' + (items.join('') || '<span class="t-hint">No entries for your role</span>') + '</div>' +
      '<div class="nav-sep"></div><div class="nav-group" title="Host navigation, not part of this prototype"><span class="muted">Customers</span>' + icon('chevron-right') + '</div>' +
      '<div class="nav-group" title="Host navigation, not part of this prototype"><span class="muted">Sales</span>' + icon('chevron-right') + '</div>';
    if (can('clm.settings.manage', r)) {
      html += '<div class="nav-sep"></div><div class="nav-group"><span>Settings · Contracts</span>' + icon('chevron-down') + '</div><div class="nav-items">' +
        navItem('Contract record types', 'settings', 's9', active === 'types') + navItem('Our legal entities', 'building', 's10', active === 'entities') + '</div>';
    }
    return html + '</nav></aside>';
  }
  function navItem(label, ic, go, active, extra) {
    return '<a class="nav-item' + (active ? ' active' : '') + '" href="#' + go + '" data-goto="' + go + '" ' + (extra || '') + (active ? ' aria-current="page"' : '') + '>' + icon(ic) + ' ' + esc(label) + '</a>';
  }
  function topbar(crumbs, r) {
    var c = '<a href="#s1" data-goto="s1" class="row" aria-label="Home">' + icon('home') + '</a>' + crumbs.map(function (x, i) {
      var last = i === crumbs.length - 1;
      return icon('chevron-right') + (last ? '<span class="here">' + esc(x[0]) + '</span>' : (x[1] ? '<a href="#' + x[1] + '" data-goto="' + x[1] + '" class="link">' + esc(x[0]) + '</a>' : '<span>' + esc(x[0]) + '</span>'));
    }).join('');
    var u = owner(me(r));
    return '<header class="topbar"><div class="topbar-left"><nav class="crumbs" aria-label="Breadcrumb">' + c + '</nav></div><div class="topbar-right">' +
      '<button type="button" class="topbar-search" aria-label="Global search (host page, not part of this prototype; contracts are not indexed in the MVP)" title="Host global search, not part of this prototype. Contracts are not indexed in the MVP: use the Contracts list search.">' + icon('search') + ' Search <span class="kbd">⌘K</span></button>' +
      '<button type="button" class="icon-btn" aria-label="Notifications">' + icon('bell') + '</button>' +
      '<span class="avatar" title="Signed in as ' + esc(u.name) + ' (' + esc(roleOf(r).label) + ')">' + esc(u.ini) + '</span></div></header>';
  }
  function shell(o) {
    var r = o.role;
    var toast = state.toast && state.toast.screen === o.screen ? toastHtml(state.toast) : '';
    return '<div class="frame-bar"><div class="frame-dots"><i></i><i></i><i></i></div><span class="frame-url">' + esc(o.url) + '</span></div>' +
      '<div class="app' + (o.tall ? ' app-tall' : '') + (o.scrim ? ' ' + o.scrim + '-scrim' : '') + '">' + sidebar(o.nav, r) +
      '<div class="main"' + (o.scrim ? ' inert' : '') + '>' + topbar(o.crumbs, r) + '<main class="page">' + o.body + '</main><footer class="app-foot"><span>Prototype · fictitious data</span></footer></div>' +
      (o.overlay || '') + toast + '</div>';
  }
  function toastHtml(t) {
    return '<div class="toast" role="status"' + (t.key ? ' data-error-key="' + esc(t.key) + '" title="' + esc(t.key) + '"' : '') + (t.tone === 'error' ? ' data-tone="error"' : '') + '>' + icon(t.tone === 'error' ? 'warn' : 'check') + '<span>' + esc(t.text) + '</span>' +
      (t.undo ? '<button type="button" class="btn btn-outline btn-sm" data-act="' + t.undo.act + '" data-id="' + esc(t.undo.id) + '">Undo</button>' : '') +
      '<button type="button" class="icon-btn" data-act="dismissToast" aria-label="Dismiss notification">' + icon('x') + '</button></div>';
  }
  function setToast(screen, text, undo, tone, key) { state.toast = { screen: screen, text: text, undo: undo || null, tone: tone, key: key || null }; }
  function accessDenied(feature) {
    return '<div class="empty access-denied">' + '<div class="empty-icon">' + icon('lock') + '</div><h1 class="t-section">You don\'t have access to this page</h1>' +
      '<p class="muted" style="margin:0">This page needs the <code class="t-mono">' + esc(feature) + '</code> permission. Ask an administrator if you need it.</p></div>';
  }

  /* ── screen 1: list ──────────────────────────────────────── */
  function relationSet() {
    var rel = state.list.filters.relationType || 'main';
    return liveRecords().filter(function (r) { return rel === 'all' || isAmend(r) === (rel === 'amendment'); });
  }
  function filteredRecords() {
    var L = state.list, f = L.filters, q = L.search.trim().toLowerCase();
    if (L.sort.key === 'value' && !f.currency) L.sort = { key: 'updated', dir: 'desc' };
    var archivedView = L.view === 'archived';
    var hits = q ? listSearchIds(q) : null;
    var rows = relationSet().filter(function (r) {
      if (!!r.archived !== archivedView) return false;
      if (f.parentRecordId && r.parentId !== f.parentRecordId) return false;
      if (hits && !hits.has(r.id)) return false;
      if (f.needsReview && !showsReview(r)) return false;
      if (f.source && (r.source || 'manual') !== f.source) return false;
      if (f.typeId && r.typeId !== f.typeId) return false;
      if (f.ownerId && r.ownerId !== f.ownerId) return false;
      if (f.counterpartyId && r.counterpartyId !== f.counterpartyId) return false;
      if (f.entityId && r.entityId !== f.entityId) return false;
      if (f.currency && r.currency !== f.currency) return false;
      if (f.vmin && !(Number(r.amount) >= Number(f.vmin))) return false;
      if (f.vmax && !(Number(r.amount) <= Number(f.vmax))) return false;
      if (f.effFrom && !(r.effective && r.effective >= f.effFrom)) return false;
      if (f.effTo && !(r.effective && r.effective <= f.effTo)) return false;
      if (f.expFrom && !(r.expiration && r.expiration >= f.expFrom)) return false;
      if (f.expTo && !(r.expiration && r.expiration <= f.expTo)) return false;
      if (f.state && f.state.split(',').indexOf(r.state) < 0) return false;
      if (f.legacy && !r.legacy) return false;
      return true;
    });
    var key = L.sort.key, dir = L.sort.dir === 'asc' ? 1 : -1;
    var order = STATES.map(function (s) { return s[0]; });
    var getter = { number: function (r) { return r.seq; }, state: function (r) { return order.indexOf(r.state); }, effective: function (r) { return r.effective; }, expiration: function (r) { return r.expiration; }, value: function (r) { return r.amount == null ? null : Number(r.amount); }, updated: function (r) { return r.updatedAt; } }[key];
    rows.sort(function (a, b) {
      var x = getter(a), y = getter(b);
      if (x == null && y == null) return 0; if (x == null) return 1; if (y == null) return -1;
      return x < y ? -dir : x > y ? dir : 0;
    });
    return rows;
  }
  function sortTh(label, key, right) {
    var s = state.list.sort, on = s.key === key;
    if (key === 'value' && !state.list.filters.currency) {
      var hint = 'Choose a currency to sort by value';
      return '<th' + (right ? ' class="right"' : '') + ' title="' + hint + '"><button type="button" class="sort-btn" data-act="sort" data-k="' + key + '" disabled aria-disabled="true" aria-describedby="value-sort-hint" title="' + hint + '">' + esc(label) + icon('sort') + '</button><span id="value-sort-hint" class="sr-only" style="position:absolute;width:1px;height:1px;overflow:hidden;clip:rect(0 0 0 0)">' + hint + '</span></th>';
    }
    return '<th' + (right ? ' class="right"' : '') + (on ? ' aria-sort="' + (s.dir === 'asc' ? 'ascending' : 'descending') + '"' : '') + '><button type="button" class="sort-btn" data-act="sort" data-k="' + key + '">' + esc(label) + icon(on ? (s.dir === 'asc' ? 'chevron-up' : 'chevron-down') : 'sort') + '</button></th>';
  }
  function filterChips() {
    var f = state.list.filters, chips = [];
    function chip(k, label) { chips.push('<span class="chip chip-active">' + esc(label) + '<button type="button" class="icon-btn" style="width:1rem;height:1rem" data-act="rmFilter" data-k="' + k + '" aria-label="Remove filter ' + esc(label) + '">' + icon('x') + '</button></span>'); }
    if (f.relationType && f.relationType !== 'main') chip('relationType', 'Records: ' + (f.relationType === 'amendment' ? 'Amendments' : 'Contracts and amendments'));
    if (f.parentRecordId) chip('parentRecordId', 'Amendments of ' + ((recordById(f.parentRecordId) || {}).number || '—'));
    if (f.typeId) chip('typeId', 'Type: ' + typeName(f.typeId));
    if (f.ownerId) chip('ownerId', 'Owner: ' + owner(f.ownerId).name + (isEligible(f.ownerId) ? '' : ' (no access)'));
    if (f.counterpartyId) chip('counterpartyId', 'Counterparty: ' + profileLabel(f.counterpartyId));
    if (f.entityId) chip('entityId', 'Our legal entity: ' + entityName(f.entityId));
    if (f.currency) chip('currency', 'Value: ' + f.currency + (f.vmin || f.vmax ? ' ' + (f.vmin || '0') + '–' + (f.vmax || '∞') : ''));
    if (f.effFrom || f.effTo) chip('eff', 'Effective: ' + (f.effFrom || '…') + ' to ' + (f.effTo || '…'));
    if (f.expFrom || f.expTo) chip('exp', 'Expiration: ' + (f.expFrom || '…') + ' to ' + (f.expTo || '…'));
    if (f.state) chip('state', 'State: ' + f.state.split(',').map(stateLabel).join(', '));
    if (f.needsReview) chip('needsReview', 'Needs review');
    if (f.source) chip('source', f.source === 'import' ? 'Imported' : 'Manual');
    if (f.legacy) chip('legacy', 'Not reviewed');
    return chips;
  }
  function filterPanel() {
    var d = state.list.filterDraft || state.list.filters;

    var cur = d.currency || '';
    return '<form class="filter-panel" data-form="filters" aria-label="Filters"><div class="filter-grid">' +
      field('Records', 'flt-relationType', sel('relationType', [['', 'Contracts'], ['amendment', 'Amendments'], ['all', 'Contracts and amendments']], d.relationType || '', { id: 'flt-relationType' }), null, 'Amendments are hidden unless you ask for them; search follows this choice.') +
      (d.parentRecordId ? '<input type="hidden" name="parentRecordId" value="' + esc(d.parentRecordId) + '" />' : '') +
      field('Type', 'flt-typeId', sel('typeId', [['', 'Any']].concat(liveTypes().map(function (t) { return [t.id, t.name + (t.active ? '' : ' (inactive)')]; })), d.typeId, { id: 'flt-typeId' })) +
      field('Owner', 'flt-ownerId', sel('ownerId', [['', 'Any']].concat(filterOwners().map(function (k) { return [k, owner(k).name + (isEligible(k) ? '' : ' · no access')]; })), d.ownerId, { id: 'flt-ownerId' }), null, 'Users with Contracts access, plus anyone who still owns a contract.') +
      field('Our legal entity', 'flt-entityId', sel('entityId', [['', 'Any']].concat(liveEntities().map(function (e) { return [e.id, e.legalName]; })), d.entityId, { id: 'flt-entityId' })) +
      (can('clm.counterparties.view') ? field('Counterparty', 'flt-counterpartyId', sel('counterpartyId', profileOptions('Any'), d.counterpartyId, { id: 'flt-counterpartyId' })) : '') +
      field('Currency', 'flt-currency', sel('currency', [['', 'Any']].concat(CURRENCIES.map(function (c) { return [c, c]; })), cur, { id: 'flt-currency' })) +
      field('Value range', 'flt-vmin', '<div class="range"><input class="input" id="flt-vmin" name="vmin" inputmode="decimal" placeholder="Min" value="' + esc(d.vmin || '') + '"' + (cur ? '' : ' disabled') + ' aria-describedby="flt-vhint" /><input class="input" name="vmax" inputmode="decimal" placeholder="Max" aria-label="Maximum value" value="' + esc(d.vmax || '') + '"' + (cur ? '' : ' disabled') + ' /></div>', state.list.filterError, '<span id="flt-vhint">Choose a currency first</span>') +
      field('Effective from', 'flt-effFrom', '<input class="input" type="date" id="flt-effFrom" name="effFrom" value="' + esc(d.effFrom || '') + '" />') +
      field('Effective to', 'flt-effTo', '<input class="input" type="date" id="flt-effTo" name="effTo" value="' + esc(d.effTo || '') + '" />') +
      field('Expiration from', 'flt-expFrom', '<input class="input" type="date" id="flt-expFrom" name="expFrom" value="' + esc(d.expFrom || '') + '" />') +
      field('Expiration to', 'flt-expTo', '<input class="input" type="date" id="flt-expTo" name="expTo" value="' + esc(d.expTo || '') + '" />') +
      field('Source', 'flt-source', sel('source', [['', 'Any'], ['import', 'Imported'], ['manual', 'Manual']], d.source, { id: 'flt-source' })) +
      field('Import review', 'flt-review', sel('needsReview', [['', 'Any'], ['1', 'Needs review']], d.needsReview, { id: 'flt-review' })) +
      '</div><fieldset class="state-filter mt-2"><legend class="t-label">Contract state</legend><div class="row wrap">' +
      STATES.map(function (s) { var on = (d.state || '').split(',').indexOf(s[0]) >= 0; return '<label class="row"><input type="checkbox" name="st" value="' + s[0] + '"' + (on ? ' checked' : '') + ' /> ' + esc(s[1]) + '</label>'; }).join('') +
      '</div><label class="row mt-2"><input type="checkbox" name="legacy" value="1"' + (d.legacy ? ' checked' : '') + ' /> Not reviewed only <span class="t-hint">(created before contract states existed)</span></label></fieldset><div class="row mt-2"><button type="button" class="btn btn-primary btn-sm" data-act="applyFilters">Apply filters</button><button type="button" class="btn btn-ghost btn-sm" data-act="clearFilters">Clear all</button><span class="t-hint">Dates compare as UTC calendar dates (A20).</span></div></form>';
  }
  function importLink() { return can('clm.manage') ? '<a class="btn btn-outline" href="#s31" data-goto="s31">Import</a>' : ''; }
  function newContractBtn(prefix, act) {
    if (!can('clm.manage')) return '';
    if (activeTypes().length) return '<a class="btn btn-primary" href="#s3" data-goto="s3" data-act="' + (act || 'newContract') + '">' + icon('plus') + ' New contract</a>';
    var hid = prefix + '-nc-hint';
    var hint = can('clm.settings.manage') ? 'No active contract type. <a class="link" href="#s9" data-goto="s9">Enable one in Settings → Record types</a>.' : 'Ask an administrator to enable a contract type.';
    return '<span class="stack-1" style="display:inline-flex;flex-direction:column;align-items:flex-end;gap:0.25rem"><button type="button" class="btn btn-primary" disabled aria-disabled="true" aria-describedby="' + hid + '" data-nc-disabled>' + icon('plus') + ' New contract</button><span class="t-hint" id="' + hid + '">' + hint + '</span></span>';
  }
  function noEntityBanner() {
    if (activeEntities().length || !can('clm.settings.manage')) return '';
    return '<div class="alert alert-info" role="status" data-banner="no-entity">' + icon('info') + '<div><div class="alert-title">No active legal entity</div><div>New contracts can still be created; they are saved without our signing company. <a class="link" href="#s10" data-goto="s10">Add or activate one in Settings → Our legal entities</a>.</div></div></div>';
  }
  function renderS1() {
    var base = { screen: 's1', url: '/backend/clm/records' + (state.list.view === 'archived' ? '?view=archived' : '') + (state.list.search ? (state.list.view === 'archived' ? '&' : '?') + 'search=' + encodeURIComponent(state.list.search) : ''), nav: 'contracts', crumbs: [['Contracts']] };
    if (!can('clm.view')) return shell(Object.assign(base, { body: accessDenied('clm.view') }));
    var rows = filteredRecords(), chips = filterChips(), canDel = can('clm.delete');
    var fcount = chips.length, archivedView = state.list.view === 'archived';
    var archivedCount = relationSet().filter(function (r) { return r.archived; }).length;
    var activeCount = relationSet().length - archivedCount;
    var bulkOn = can('clm.manage') && !archivedView, B = state.bulk;
    B.ids = B.ids.filter(function (id) { var x = recordById(id); return x && !x.deleted && !x.archived && rows.indexOf(x) >= 0; });
    var allOn = bulkOn && rows.length > 0 && B.ids.length === rows.length;
    var selTh = bulkOn ? '<th style="width:2.5rem"><input type="checkbox" data-act="bulkToggleAll" aria-label="Select all contracts on this page"' + (allOn ? ' checked' : '') + ' /></th>' : '';
    var head = '<tr>' + selTh + sortTh('Number', 'number') + '<th>Title</th>' + sortTh('State', 'state') + '<th>Type</th><th>Counterparty</th><th>Our legal entity</th>' + sortTh('Value', 'value', true) + sortTh('Effective', 'effective') + sortTh('Expiration', 'expiration') + '<th>Owner</th><th class="right">Docs</th>' + sortTh('Updated', 'updated') + '<th class="right"><span class="sr-only" style="position:absolute;width:1px;height:1px;overflow:hidden;clip:rect(0 0 0 0)">Actions</span></th></tr>';
    var body = rows.map(function (r) {
      var cp = esc(profileLabel(r.counterpartyId));
      var t = typeById(r.typeId), e = entityById(r.entityId);
      return '<tr' + (B.ids.indexOf(r.id) >= 0 ? ' aria-selected="true"' : '') + '>' + (bulkOn ? '<td><input type="checkbox" data-act="bulkToggle" data-id="' + r.id + '" aria-label="Select ' + r.number + '"' + (B.ids.indexOf(r.id) >= 0 ? ' checked' : '') + ' /></td>' : '') + '<td><a class="link t-mono" href="#s4" data-goto="s4" data-act="openRecord" data-id="' + r.id + '">' + r.number + '</a></td>' +
        '<td><a class="link" href="#s4" data-goto="s4" data-act="openRecord" data-id="' + r.id + '">' + esc(r.title) + '</a>' + archivedBadge(r) + (showsReview(r) ? ' <span class="badge badge-warning" data-needs-review>Needs review</span>' : '') + (isAmend(r) ? '<div class="t-hint" data-amend-of="' + esc(r.parentId) + '">' + esc(amendKindLabel(r)) + ' · ' + esc(AMEND_TITLE[r.kind]) + ' ' + esc((parentOf(r) || {}).number || '—') + '</div>' : '') + '</td>' +
        '<td data-col="state">' + stateBadge(r) + (r.legacy ? ' <span class="badge badge-warning" data-legacy title="Created before contract states existed: confirm its state">Not reviewed</span>' : '') + pendingChip(r) + p3Chips(r, true) + '</td>' +
        '<td>' + esc(t ? t.name : '—') + (t && !t.active ? ' <span class="badge badge-warning">Inactive</span>' : '') + '</td><td>' + cp + '</td>' +
        '<td>' + (e ? esc(e.legalName) + entityBadge(e) : '<span class="muted">—</span>') + '</td>' +
        '<td class="right">' + fmtMoney(r.amount, r.currency) + '</td><td>' + fmtDate(r.effective) + '</td><td>' + fmtDate(r.expiration) + '</td>' +
        '<td><span class="row">' + avatar(r.ownerId) + esc(owner(r.ownerId).name) + noAccessBadge(r.ownerId) + '</span></td><td class="right num">' + docsFor(r.id).length + '</td><td class="num t-hint">' + esc(r.updatedAt) + '</td>' +
        '<td class="right"><span class="inline-actions"><a class="btn btn-ghost btn-icon btn-sm" href="#s4" data-goto="s4" data-act="openRecord" data-id="' + r.id + '" aria-label="Open ' + r.number + '">' + icon('chevron-right') + '</a>' +
        (canDel ? '<button type="button" class="btn btn-ghost btn-icon btn-sm" data-goto="s8" data-act="openRecord" data-id="' + r.id + '" aria-label="Delete ' + r.number + '">' + icon('trash') + '</button>' : '') + '</span></td></tr>';
    }).join('');
    if (!rows.length && archivedView && !state.list.search && !fcount) {
      body = '<tr><td colspan="' + (bulkOn ? 14 : 13) + '"><div class="empty" style="margin:1rem 0"><div class="empty-icon">' + icon('archive') + '</div><strong>No archived contracts</strong><p class="muted" style="margin:0">Archive a contract from its workspace header to move it here. Unarchive brings it back to the main list.</p></div></td></tr>';
    } else if (!rows.length) {
      body = '<tr><td colspan="' + (bulkOn ? 14 : 13) + '"><div class="empty" style="margin:1rem 0"><div class="empty-icon">' + icon('search') + '</div><strong>No contracts match' + (state.list.search ? ' “' + esc(state.list.search) + '”' : ' these filters') + '</strong><p class="muted" style="margin:0">Search looks at record number, title and description words.</p><button type="button" class="btn btn-outline btn-sm" data-act="clearAll">Clear search and filters</button></div></td></tr>';
    }
    var viewTabs = '<div class="tabs" role="tablist" aria-label="Contract lists" style="padding:0 1rem">' +
      '<button type="button" role="tab" data-act="listView" data-v="active" aria-selected="' + !archivedView + '">Contracts <span class="tab-count">' + activeCount + '</span></button>' +
      '<button type="button" role="tab" data-act="listView" data-v="archived" aria-selected="' + archivedView + '">Archived Contracts <span class="tab-count">' + archivedCount + '</span></button></div>';
    var skippedBox = B.skipped && B.skipped.length ? '<div class="alert alert-warning" role="alert" data-bulk-skipped>' + icon('warn') + '<div class="grow"><div class="alert-title">' + B.skipped.length + ' contract' + (B.skipped.length > 1 ? 's were' : ' was') + ' not handed over to ' + esc(B.to) + '</div><div>Your change was not applied to ' + (B.skipped.length > 1 ? 'these contracts' : 'this contract') + '. Open a contract to see its current version, then hand it over again if still needed.</div><ul class="mt-2">' +
      B.skipped.map(function (s) {
        var label = s.code === 'notFound' ? '<span class="muted">A selected contract</span>' : '<a class="link t-mono" href="#s4" data-goto="s4" data-act="openRecord" data-id="' + s.id + '">' + s.number + '</a> ' + esc(s.title);
        return '<li data-skip-code="' + s.code + '" title="clm.errors.' + s.code + '">' + label + ' · <span class="t-hint">' + esc(SKIP_REASONS[s.code].replace('{owner}', B.to)) + '</span></li>';
      }).join('') + '</ul></div><button type="button" class="icon-btn" data-act="bulkDismissSkipped" aria-label="Dismiss">' + icon('x') + '</button></div>' : '';
    var html = noEntityBanner() + skippedBox + '<div class="dt"><div class="dt-head"><div class="dt-head-row"><h1 class="t-table-title">Contracts</h1><div class="dt-head-actions">' + importLink() +
      newContractBtn('s1') + '</div></div>' + viewTabs +
      '<div class="dt-toolbar"><div class="dt-toolbar-row"><div class="dt-search"><input id="list-search" class="input" type="search" placeholder="Search contracts, profiles or document text" title="Search includes the beginning of each searchable document version" aria-label="Search contracts, profiles or document text" value="' + esc(state.list.search) + '" /></div>' +
      '<button type="button" class="btn btn-outline" data-act="toggleFilters" aria-expanded="' + state.list.filterOpen + '">' + icon('filter') + ' Filters' + (fcount ? '<span class="filter-count">' + fcount + '</span>' : '') + '</button>' +
      '<button type="button" class="btn btn-outline btn-sm" data-act="quickLegacy" aria-pressed="' + !!state.list.filters.legacy + '">Not reviewed</button>' +
      '<div class="dt-toolbar-right"><span class="t-hint">Sorted by ' + state.list.sort.key + ', ' + (state.list.sort.dir === 'asc' ? 'ascending' : 'descending') + '</span></div></div></div></div>' +
      (state.list.filterOpen ? filterPanel() : '') + (chips.length ? '<div class="dt-chips">' + chips.join('') + '</div>' : '') +
      (bulkOn && B.ids.length ? '<div class="dt-chips" role="region" aria-label="Bulk actions" data-bulk-bar><strong class="num">' + B.ids.length + ' selected</strong>' +
        '<button type="button" class="btn btn-primary btn-sm" data-act="bulkOpen">' + icon('handover') + ' Hand over</button>' +
        '<button type="button" class="btn btn-ghost btn-sm" data-act="bulkClear">Clear selection</button></div>' : '') +
      '<div class="scroll-x"><table class="table"><thead>' + head + '</thead><tbody>' + body + '</tbody></table></div>' +
      '<div class="dt-foot"><span class="t-hint num">Showing ' + (rows.length ? 1 : 0) + ' to ' + rows.length + ' of ' + rows.length + ' results</span><ul class="pager"><li><button type="button" class="nav" aria-label="Previous page" disabled>' + icon('chevron-left') + '</button></li><li><button type="button" aria-current="page">1</button></li><li><button type="button" class="nav" aria-label="Next page" disabled>' + icon('chevron-right') + '</button></li></ul></div></div>';
    if (bulkOn && B.open && B.ids.length) return shell(Object.assign(base, { body: html, overlay: bulkModal(), scrim: 'modal', tall: true }));
    return shell(Object.assign(base, { body: html }));
  }
  var SKIP_REASONS = {
    recordReadOnly: 'the contract was cancelled',
    recordConflict: 'someone else changed it after you opened the list',
    recordArchived: 'the record or its parent is archived',
    ownerUnchanged: '{owner} already owns it',
    notFound: 'it is no longer available to you'
  };
  function bulkModal() {
    var B = state.bulk;
    var picked = B.ids.map(recordById);
    var opts = [['', 'Choose a user']].concat(eligibleOwners().map(function (k) { return [k, USERS[k].name]; }));
    var list = '<ul class="stack-1" style="margin:0;padding-left:1.25rem;max-height:9rem;overflow:auto">' + picked.map(function (r) {
      return '<li><span class="t-mono">' + r.number + '</span> ' + esc(r.title) + ' <span class="t-hint">· ' + esc(owner(r.ownerId).name) + '</span></li>';
    }).join('') + '</ul>';
    return modal('bho', 'Hand over ' + B.ids.length + ' contract' + (B.ids.length > 1 ? 's' : ''), 'Every selected contract gets the same new owner and the same note.',
      '<form data-form="bulkHandover" novalidate class="stack-4">' + list +
      field('New owner', 'bho-owner', sel('ownerId', opts, B.ownerId, { id: 'bho-owner', invalid: !!B.error }), B.error, 'Only active users with Contracts access are listed.', true) +
      field('Note', 'bho-note', '<textarea class="textarea" id="bho-note" name="note" maxlength="2000" placeholder="Why, for example: Anna leaves the company; Piotr takes over her portfolio">' + esc(B.note) + '</textarea>', null, 'Kept in the history of each contract.') +
      '<p class="t-hint" style="margin:0">Contracts that changed after you opened the list are skipped, never overwritten; the others are handed over. There is no undo for the whole batch; each contract\'s handover is undone on its own.</p>' +
      '<div data-proto-control="bulk-simulate">' + field('Prototype only: simulate at save for ' + picked[0].number, 'bho-simulate', sel('simulate', [['', 'Nothing, all succeed'], ['recordConflict', 'Changed by someone else'], ['recordArchived', 'Archived meanwhile'], ['ownerUnchanged', 'Already handed to the new owner'], ['notFound', 'No longer available (deleted or other organization)']], B.simulate, { id: 'bho-simulate' })) + '</div></form>',
      '<button type="button" class="btn btn-outline" data-act="bulkCancel">Cancel</button><button type="button" class="btn btn-primary" data-act="bulkSubmit">' + icon('handover') + ' Hand over ' + B.ids.length + '</button>', 'bulkSubmit', 'data-cancel="bulkCancel"');
  }

  /* ── screen 2: list states ───────────────────────────────── */
  function dtShell(inner, search, prefix) {
    return '<div class="dt"><div class="dt-head"><div class="dt-head-row"><h1 class="t-table-title">Contracts</h1><div class="dt-head-actions">' + newContractBtn(prefix) + '</div></div>' +
      '<div class="dt-toolbar"><div class="dt-toolbar-row"><div class="dt-search"><input class="input" type="search" placeholder="Search contracts, profiles or document text" title="Search includes the beginning of each searchable document version" aria-label="Search contracts, profiles or document text" value="' + esc(search || '') + '" readonly /></div><button type="button" class="btn btn-outline">' + icon('filter') + ' Filters</button></div></div></div><div style="padding:1rem">' + inner + '</div></div>';
  }
  function renderS2a() {
    var banner = can('clm.settings.manage') ? '<div class="alert alert-info" role="status" data-banner="no-entity">' + icon('info') + '<div><div class="alert-title">No active legal entity</div><div>New contracts can still be created; they are saved without our signing company. <a class="link" href="#s10" data-goto="s10">Add or activate one in Settings → Our legal entities</a>.</div></div></div>' : '';
    var inner = '<div class="empty"><div class="empty-icon">' + icon('scroll') + '</div><strong>No contracts yet</strong><p class="muted" style="margin:0;max-width:40ch">Create the first contract, or start one from a Counterparty Profile. Four record types are ready: NDA, Master Service Agreement, Sales Contract, Other.</p>' +
      newContractBtn('s2a-empty') + '</div>';
    return shell({ screen: 's2a', url: '/backend/clm/records', nav: 'contracts', crumbs: [['Contracts']], body: can('clm.view') ? banner + dtShell(inner, '', 's2a') : accessDenied('clm.view') });
  }
  function renderS2b() {
    var inner = '<div class="empty"><div class="empty-icon">' + icon('search') + '</div><strong>No contracts match “orchard lease”</strong><p class="muted" style="margin:0;max-width:44ch">Search looks at whole words of the record number, title and description. Document text and counterparty names are not searched yet.</p><a class="btn btn-outline btn-sm" href="#s1" data-goto="s1" data-act="clearAll">Clear search</a></div>';
    return shell({ screen: 's2b', url: '/backend/clm/records?search=orchard%20lease', nav: 'contracts', crumbs: [['Contracts']], body: can('clm.view') ? dtShell(inner, 'orchard lease', 's2b') : accessDenied('clm.view') });
  }
  function renderS2c() {
    return shell({ screen: 's2c', role: 'noclm', url: '/backend/clm/records', nav: '', crumbs: [['Contracts']], body: accessDenied('clm.view') });
  }

  /* ── record form (create + details) ──────────────────────── */
  function recordFields(prefix, v, errs, mode, r, termsLocked, lk) {
    lk = lk || {};
    var td = lk.terms ? ' disabled data-g8-locked' : '';
    var typeOpts = [['', 'Choose a type']].concat(activeTypes().map(function (t) { return [t.id, t.name]; }));
    if (mode === 'edit' && r) { var ct = typeById(r.typeId); if (ct && !ct.active) typeOpts.push([ct.id, ct.name + ' (inactive)']); }
    var entOpts = [['', 'None']].concat(activeEntities().map(function (e) { return [e.id, e.legalName + (e.isDefault ? ' (default)' : '')]; }));
    if (mode === 'edit' && r) {
      var ce = entityById(r.entityId);
      if (ce && !entOpts.some(function (o) { return o[0] === ce.id; })) entOpts.push([ce.id, ce.legalName + (ce.deleted ? ' (deleted)' : !ce.active ? ' (inactive)' : '')]);
    }
    var visible = can('clm.counterparties.view');
    var cpId = prefix + '-counterpartyId';
    var cpPicker = field('Counterparty', cpId, visible
      ? sel('counterpartyId', profileOptions('Not selected'), v.counterpartyId, { id: cpId })
      : '<input class="input" id="' + cpId + '" disabled value="' + esc(profileLabel(v.counterpartyId)) + '" />',
      errs.counterpartyId, visible ? 'Optional for drafts and RFPs. Required before signature.' : 'Profile access required to change this field.');
    var owners = eligibleOwners();
    var left = '<div class="form-col">' +
      '<div class="form-group"><div class="title">Record</div>' +
      field('Record type', prefix + '-typeId', sel('typeId', typeOpts, v.typeId, { id: prefix + '-typeId', invalid: !!errs.typeId, disabled: termsLocked || lk.terms || lk.parties }), errs.typeId, lk.terms ? '<span data-lock-hint="recordTypeLocked">Fixed after signature. An admin can change it with Correct data.</span>' : lk.parties ? 'Frozen while an amendment is out for signature.' : null, true) +
      field('Title', prefix + '-title', '<input class="input' + (errs.title ? ' input-invalid' : '') + '" id="' + prefix + '-title" name="title" maxlength="500" value="' + esc(v.title || '') + '"' + (errs.title ? ' aria-invalid="true"' : '') + ' />', errs.title, null, true) +
      field('Description', prefix + '-description', '<textarea class="textarea" id="' + prefix + '-description" name="description">' + esc(v.description || '') + '</textarea>') + '</div>' +
      (termsLocked ? '<fieldset class="terms-fs" disabled data-terms-locked>' : '') +
      (lk.parties ? '<fieldset class="terms-fs" disabled data-parties-locked>' : '') +
      '<div class="form-group"><div class="title">Parties</div><div class="form-grid form-grid-2">' +
      field('Our legal entity', prefix + '-entityId', sel('entityId', entOpts, v.entityId, { id: prefix + '-entityId', invalid: !!errs.entityId }), errs.entityId, 'The company on our side that signs.') +
      cpPicker + '</div></div>' + (lk.parties ? '</fieldset>' : '') +
      '<div class="form-group"' + (lk.terms ? ' data-amend-terms' : '') + '><div class="title">Commercial terms</div>' +
      (lk.terms ? '<p class="t-hint" style="margin:0" data-amend-hint title="clm.errors.amendmentRequired">Signed terms change only through an amendment or a Data Correction.' + (lk.startLink ? ' <a class="link" href="#s25" data-goto="s25" data-act="openStartAmend" data-kind="change" data-start-link>Start amendment</a>' : '') + '</p>' : '') +
      '<div class="form-grid form-grid-2">' +
      field('Value', prefix + '-amount', '<div class="input-group"><input class="input' + (errs.amount ? ' input-invalid' : '') + '" id="' + prefix + '-amount" name="amount" inputmode="decimal" placeholder="0.00" value="' + esc(v.amount || '') + '"' + (errs.amount ? ' aria-invalid="true"' : '') + td + ' />' +
        sel('currency', [['', 'Currency']].concat((v.currency && CURRENCIES.indexOf(v.currency) < 0 ? [[v.currency, v.currency]] : []).concat(CURRENCIES.map(function (c) { return [c, c]; }))), v.currency, { id: prefix + '-currency', invalid: !!errs.currency, disabled: lk.terms }) + '</div>', errs.amount || errs.currency, 'Active currencies of your organization.') +
      field('Notice period', prefix + '-noticeValue', '<div class="input-group"><input class="input" id="' + prefix + '-noticeValue" name="noticeValue" inputmode="numeric" placeholder="e.g. 3" value="' + esc(v.noticeValue == null ? '' : v.noticeValue) + '"' + td + ' />' + sel('noticeUnit', UNITS, v.noticeUnit || 'months', { id: prefix + '-noticeUnit', disabled: lk.terms }) + '</div>', errs.noticeValue) +
      field('Effective date', prefix + '-effective', '<input class="input" type="date" id="' + prefix + '-effective" name="effective" value="' + esc(v.effective || '') + '"' + td + ' />', errs.effective, lk.terms ? '<span data-lock-hint="effectiveDateLocked">Fixed after signature.</span>' : null) +
      field('Expiration date', prefix + '-expiration', '<input class="input' + (errs.expiration ? ' input-invalid' : '') + '" type="date" id="' + prefix + '-expiration" name="expiration" value="' + esc(v.expiration || '') + '"' + (errs.expiration ? ' aria-invalid="true"' : '') + td + ' />', errs.expiration) +
      (r && r.terminationDate ? '<div class="field" data-termination-date><span class="t-label">Termination date</span><span class="num">' + esc(r.terminationDate) + '</span></div>' : '') +
      '</div></div>' + (termsLocked ? '</fieldset>' : '') + '</div>';
    var right = '<div class="form-col">';
    if (mode === 'create') {
      right += '<div class="form-group"><div class="title">Ownership</div>' + field('Owner', prefix + '-ownerId', sel('ownerId', owners.map(function (k) { return [k, USERS[k].name + (k === me() ? ' (you)' : '')]; }), v.ownerId, { id: prefix + '-ownerId' }), errs.ownerId, 'Only active users with Contracts access are listed.') + '</div>' +
        '<div class="form-group"><div class="title">Record number</div><p class="t-hint" style="margin:0">Assigned when you save, in the form CR-000123. Numbers are never reused.</p></div>';
    } else {
      right += '<div class="form-group"><div class="title">Record</div><div class="field"><span class="t-label">Record number</span><span class="t-mono">' + r.number + '</span></div>' +
        '<div class="field"><span class="t-label">Owner</span><span class="row" style="justify-content:space-between;gap:0.5rem"><span class="row">' + avatar(r.ownerId) + esc(owner(r.ownerId).name) + noAccessBadge(r.ownerId) + '</span>' + (can('clm.manage') && !handoverRefusal(r) ? '<a class="btn btn-outline btn-sm" href="#s5" data-goto="s5" data-act="openHandover" data-handover="owner-field">' + icon('handover') + ' Hand over</a>' : '') + '</span></div>' +
        '<div class="field"><span class="t-label">Created</span><span class="num t-hint">' + esc(r.createdAt) + '</span></div><div class="field"><span class="t-label">Last updated</span><span class="num t-hint">' + esc(r.updatedAt) + '</span></div></div>';
    }
    if (mode === 'create') right += '<div class="form-group"><div class="title">Lifecycle</div><p class="t-hint" style="margin:0">New contracts start as <span class="badge badge-neutral">Draft</span>. Move them through review and signature from the workspace header.</p></div></div>';
    else {
      var p = primaryOf(r.id);
      right += '<div class="form-group" data-lifecycle><div class="title">Lifecycle</div><div class="field"><span class="t-label">Contract state</span><span class="row wrap">' + stateBadge(r) + pendingChip(r) + '</span></div>' +
        '<div class="field"><span class="t-label">State changed</span><span class="num t-hint">' + esc(r.stateChangedAt) + '</span></div>' +
        '<div class="field"><span class="t-label">Signed on</span>' + (p && p.signedOn ? '<span class="num">' + esc(p.signedOn) + '</span>' : '<span class="muted">Not signed</span>') + '</div>' +
        (r.closureReason ? '<div class="field"><span class="t-label">Closure reason</span><span>' + esc(r.closureReason) + '</span></div>' : '') + '</div></div>';
    }
    return '<div class="form-layout">' + left + right + '</div>';
  }
  function recordDefaults() {
    var d = defaultEntity();
    var p = state.prefill || {};
    var v = { typeId: '', title: '', description: '', entityId: d ? d.id : '', counterpartyId: p.counterpartyId || '', amount: '', currency: 'PLN', effective: '', expiration: '', noticeValue: '', noticeUnit: 'months', ownerId: eligibleOwners().indexOf(me()) >= 0 ? me() : eligibleOwners()[0] };

    return v;
  }

  function validateRecord(v, mode, r) {
    var e = {};
    var t = typeById(v.typeId);
    if (!v.typeId || !t || t.deleted) e.typeId = E('recordTypeInvalid', 'Choose a record type.');
    else if ((!t.active || state.flags.noType) && !(mode === 'edit' && r && r.typeId === v.typeId)) e.typeId = E('recordTypeInactive', 'This record type is inactive. Choose an active type.');
    if (!String(v.title || '').trim()) e.title = E('', 'Enter a title.');
    if (v.entityId) {
      var en = entityById(v.entityId);
      if ((!en || en.deleted || !en.active) && !(mode === 'edit' && r && r.entityId === v.entityId)) e.entityId = E('legalEntityInvalid', 'Choose an active legal entity.');
    }
    var amt = String(v.amount || '').trim();
    if (amt) {
      if (!/^\d+(\.\d+)?$/.test(amt)) e.amount = E('', 'Enter an amount such as 1200.50.');
      else if (!v.currency) e.currency = E('', 'Choose a currency for the value.');
      else if (CURRENCIES.indexOf(v.currency) < 0) e.currency = E('currencyInvalid', v.currency + ' is not an active currency in your organization. Choose EUR, PLN or USD.');
      else if ((amt.split('.')[1] || '').length > 2) e.amount = E('amountPrecision', v.currency + ' allows at most 2 decimal places.');
    } else if (v.currency && CURRENCIES.indexOf(v.currency) < 0) {
      e.currency = E('currencyInvalid', v.currency + ' is not an active currency in your organization. Choose EUR, PLN or USD.');
    }
    if (v.counterpartyId && !profileById(v.counterpartyId)) e.counterpartyId = E('counterpartyInvalid', 'Choose an available profile.');
    if (v.effective && v.expiration && v.expiration < v.effective) e.expiration = E('dateRangeInvalid', 'Expiration date cannot be before the effective date.');
    var nv = String(v.noticeValue == null ? '' : v.noticeValue).trim();
    if (nv && (!/^\d+$/.test(nv) || Number(nv) > 3650)) e.noticeValue = E('', 'Enter a whole number from 0 to 3650.');
    if (mode === 'create') {
      var u = USERS[v.ownerId];
      if (!u || !u.clm || !u.active) e.ownerId = E('ownerInvalid', 'This user can\'t own contracts.');
    }
    return e;
  }

  /* ── screen 3: create ────────────────────────────────────── */
  function renderS3() {
    var p = state.prefill;
    var q = p ? '?' + Object.keys(p).filter(function (k) { return p[k]; }).map(function (k) { return k + '=' + p[k]; }).join('&') : '';
    var base = { screen: 's3', url: '/backend/clm/records/create' + q, nav: 'contracts', crumbs: [['Contracts', 's1'],['New contract']] };
    if (!can('clm.manage')) return shell(Object.assign(base, { body: accessDenied('clm.manage') }));
    var v = state.createDraft || (state.createDraft = recordDefaults());
    var noType = !activeTypes().length, noEnt = !activeEntities().length, settings = can('clm.settings.manage');
    var alerts = '';
    if (noType) alerts += '<div class="alert alert-error" role="alert">' + icon('warn') + '<div><div class="alert-title">No active record type</div><div>Every contract needs a type, so it can\'t be saved yet. ' + (settings ? '<a class="link" href="#s9" data-goto="s9">Add or activate one in Settings → Record types</a>.' : 'Ask an administrator to add or activate one.') + '</div></div></div>';
    if (noEnt) alerts += '<div class="alert alert-warning" role="status">' + icon('warn') + '<div><div class="alert-title">No legal entity is set up</div><div>The contract will be saved without our signing company. ' + (settings ? '<a class="link" href="#s10" data-goto="s10">Add one in Settings → Our legal entities</a>.' : 'Ask an administrator to add one.') + '</div></div></div>';
    if (p) alerts += '<div class="alert alert-info">Started from ' + esc(profileLabel(p.counterpartyId)) + '</div>';
    var errCount = Object.keys(state.createErrors).length;
    if (errCount) alerts += '<div class="alert alert-error" role="alert">' + icon('warn') + '<div>Fix ' + errCount + ' field' + (errCount > 1 ? 's' : '') + ' below and save again.</div></div>';
    var html = '<div class="page-head"><div><h1 class="t-page-title">New contract</h1><p>Create the contract record first; add files in its Additional documents tab.</p></div></div>' + alerts +
      '<form data-form="create" novalidate>' + recordFields('cr', v, state.createErrors, 'create') +
      '<div class="form-foot mt-2"><div class="actions">' + oos('From template', 'later spec') + '<a class="btn btn-outline" href="#s1" data-goto="s1" data-act="cancelCreate">Cancel</a><button class="btn btn-primary" type="submit"' + (noType ? ' disabled aria-disabled="true"' : '') + '>' + icon('save') + ' Create contract</button></div></div></form>';
    return shell(Object.assign(base, { body: html }));
  }

  /* ── workspace header and screens 4, 4b, 5, 6, 6b, 6c, 7, 8 ─ */
  function current() { return recordById(state.currentId); }
  function recHeader(r, tab) {
    var t = typeById(r.typeId), e = entityById(r.entityId);
    var manage = can('clm.manage');
    var actions = stateActionsHtml(r) + p3HeaderHtml(r) +
      (manage && !handoverRefusal(r) ? '<a class="btn btn-outline" href="#s5" data-goto="s5" data-act="openHandover">' + icon('handover') + ' Hand over</a>' : '') +
      (manage ? (r.archived ? '<button type="button" class="btn btn-outline" data-act="unarchiveRecord" data-id="' + r.id + '">' + icon('archive') + ' Unarchive</button>' : '<button type="button" class="btn btn-outline" data-act="archiveRecord" data-id="' + r.id + '">' + icon('archive') + ' Archive</button>') : '') +
      (can('clm.delete') ? '<a class="btn btn-destructive-outline" href="#s8" data-goto="s8">' + icon('trash') + ' Delete</a>' : '');
    function tabBtn(label, id, key, count) { return '<button type="button" role="tab" data-goto="' + id + '" aria-selected="' + (tab === key) + '">' + label + (count != null ? ' <span class="tab-count">' + count + '</span>' : '') + '</button>'; }
    var noPkg = isAmend(r) && r.kind === 'extension';
    return '<div class="rec-head"><a class="back-link" href="#s1" data-goto="s1">' + icon('chevron-left') + ' Contracts</a><div class="rec-head-top"><div class="stack-2"><div class="rec-number">' + r.number + (isAmend(r) ? ' · ' + esc(amendKindLabel(r)) + ' amendment' : '') + '</div><h1 class="t-page-title">' + esc(r.title) + '</h1>' +
      '<div class="rec-meta">' + stateBadge(r) + pendingChip(r) + p3Chips(r) + '<span class="badge badge-neutral">' + esc(t ? t.name : '—') + '</span>' + (r.archived ? archivedBadge(r).trim() : '') + '<span class="row">' + avatar(r.ownerId) + 'Owner: ' + esc(owner(r.ownerId).name) + noAccessBadge(r.ownerId) + '</span><span class="row">' + icon('building').replace('<svg', '<svg style="width:1rem;height:1rem"') + esc(e ? e.legalName : 'No legal entity') + (e && e.deleted ? entityBadge(e) : '') + '</span><span class="num">Updated ' + esc(r.updatedAt) + '</span></div></div>' +
      '<div class="page-actions">' + actions + '</div></div>' + legacyBanner(r) + importReviewBanner(r) + amendBanner(r) +
      '<div class="tabs" role="tablist" aria-label="Contract sections">' + tabBtn('Details', 's4', 'details') + (noPkg ? '' : tabBtn('Contract Package', 's18', 'package', pkgDocs(r.id).length)) + tabBtn('Additional documents', 's6', 'documents', outDocs(r.id).length) + (showAmendTab(r) ? tabBtn('Amendments', 's24', 'amendments', amendmentsOf(r).length) : '') + tabBtn('History', 's7', 'history', (state.history[r.id] || []).length) + '</div></div>';
  }
  function stateActionsHtml(r) {
    var primary = isAmend(r) && r.kind === 'extension' ? 'confirm_extension' : { draft: 'start_review', in_review: 'send_to_signature', in_signature: 'record_signature' }[r.state];
    var ic = { start_review: 'send', return_to_draft: 'undo', return_to_review: 'undo', send_to_signature: 'send', record_signature: 'signature', close: 'lock', cancel: 'circle-x', confirm_extension: 'check' };
    var dialogs = { send_to_signature: ['s19', 'openSend'], record_signature: ['s20', 'openSign'], close: ['s21', 'openClose'], cancel: ['s22', 'openCancel'], confirm_extension: ['s26', 'openConfirmExt'] };
    return allowedActions(r).filter(function (a) { return a !== 'confirm_reviewed' && a !== 'confirm_import'; }).map(function (a) {
      var cls = a === 'cancel' ? 'btn btn-destructive-outline' : a === primary ? 'btn btn-primary' : 'btn btn-outline';
      var inner = icon(ic[a]) + ' ' + esc(ACTION_LABEL[a]);
      if (dialogs[a]) return '<a class="' + cls + '" href="#' + dialogs[a][0] + '" data-goto="' + dialogs[a][0] + '" data-act="' + dialogs[a][1] + '" data-lc="' + a + '">' + inner + '</a>';
      return '<button type="button" class="' + cls + '" data-act="lc" data-action="' + a + '" data-lc="' + a + '">' + inner + '</button>';
    }).join('');
  }
  function legacyBanner(r) {
    if (!r.legacy) return '';
    var acts = allowedActions(r);
    var btns = (acts.indexOf('confirm_reviewed') >= 0 ? '<button type="button" class="btn btn-outline btn-sm" data-act="lc" data-action="confirm_reviewed">' + icon('check') + ' Mark as reviewed</button>' : '') +
      (acts.indexOf('record_signature') >= 0 ? '<a class="btn btn-outline btn-sm" href="#s20" data-goto="s20" data-act="openSign">' + icon('signature') + ' Record signature</a>' : '');
    return '<div class="alert alert-warning" role="status" data-banner="legacy">' + icon('warn') + '<div class="grow"><div class="alert-title">Created before contract states existed. Confirm its state.</div><div>It is listed as Draft. If it is still being prepared, mark it as reviewed. If it was already signed, record the signature, for example with its existing executed file.</div>' +
      (btns ? '<div class="row mt-2">' + btns + '</div>' : '') + '</div></div>';
  }
  function wsBase(screen, tab, extra) {
    var r = current();
    var o = { screen: screen, url: '/backend/clm/records/' + (r ? r.id.replace('r', '0b7c-') : '…') + (tab === 'documents' ? '?tab=documents' : tab === 'history' ? '?tab=history' : tab === 'package' ? '?tab=package' : tab === 'amendments' ? '?tab=amendments' : ''), nav: 'contracts', crumbs: [['Customers'], ['Contracts', 's1'], [r ? r.number : 'Contract']] };
    return Object.assign(o, extra || {});
  }
  function missingRecord() {
    return '<div class="empty"><div class="empty-icon">' + icon('file') + '</div><strong>This contract does not exist or was deleted</strong><a class="btn btn-outline btn-sm" href="#s1" data-goto="s1">Back to contracts</a></div>';
  }
  function detailsBody(r, prefix) {
    if (isAmend(r)) return amendDetailsBody(r, prefix);
    var v = state.editDraft && state.editDraft.id === r.id ? state.editDraft : Object.assign({ id: r.id }, r);
    var warn = '';
    var t = typeById(r.typeId), e = entityById(r.entityId);
    if (t && !t.active) warn += '<div class="alert alert-warning" role="status">' + icon('warn') + '<div><div class="alert-title">Record type “' + esc(t.name) + '” is inactive</div><div>This contract keeps it. It can\'t be chosen for other contracts; if you change the type, pick an active one.</div></div></div>';
    if (r.archived) warn += '<div class="alert alert-info" role="status" data-banner="archived">' + icon('archive') + '<div class="grow"><div class="alert-title">This contract is archived</div><div>It is read-only and shown only under Archived Contracts. Unarchive it to edit details, hand it over or change documents.' + (isAmend(r) ? '' : ' You can still copy it into a new draft.') + '</div>' +
      (can('clm.manage') ? '<div class="row mt-2"><button type="button" class="btn btn-outline btn-sm" data-act="unarchiveRecord" data-id="' + r.id + '">' + icon('archive') + ' Unarchive</button></div>' : '') + '</div></div>';
    if (e && e.deleted) warn += '<div class="alert alert-warning" role="status">' + icon('warn') + '<div><div class="alert-title">Legal entity “' + esc(e.legalName) + '” was deleted</div><div>This contract still shows it and keeps it when you save. It can\'t be chosen again; updating the contract to another entity is up to you.</div></div></div>';
    else if (e && !e.active) warn += '<div class="alert alert-warning" role="status">' + icon('warn') + '<div><div class="alert-title">Legal entity “' + esc(e.legalName) + '” is inactive</div><div>This contract keeps it. It can\'t be chosen again once you change it.</div></div></div>';
    var errCount = Object.keys(state.editErrors).length;
    if (errCount) warn += '<div class="alert alert-error" role="alert">' + icon('warn') + '<div>Fix ' + errCount + ' field' + (errCount > 1 ? 's' : '') + ' below and save again.</div></div>';
    var termsLocked = termsLockedFor(r);
    if (!r.archived) {
      if (r.state === 'cancelled') warn += '<div class="alert alert-info" role="status" data-notice="cancelled">' + icon('lock') + '<div>' + esc(readOnlyMsg(r)) + ' It cannot be handed over; archive and delete stay available.</div></div>';
      else if (r.state === 'closed') warn += '<div class="alert alert-info" role="status" data-notice="closed">' + icon('lock') + '<div>' + esc(readOnlyMsg(r)) + ' Hand over stays available.</div></div>';
      else if (r.state === 'in_signature') warn += '<div class="alert alert-info" role="status" data-notice="terms-frozen">' + icon('lock') + '<div>The terms are frozen while the contract is out for signature. Return it to review to change them. The title and description stay editable.</div></div>';
      else if (isSigned(r) && !can('clm.sign')) warn += '<div class="alert alert-info" role="status" data-notice="terms-signer-only">' + icon('lock') + '<div>This contract is signed. Value, dates and notice period change only through an amendment or a Data Correction; counterparty and legal entity only by users who can record signatures (<code class="t-mono">clm.sign</code>). You can still edit the title and description.</div></div>';
      else if (isSigned(r) && !r.needsReview) warn += '<div class="alert alert-info" role="status" data-notice="terms-after-signature">' + icon('info') + '<div>This contract is signed. Value, dates, notice period and record type change only through an amendment or a Data Correction. Counterparty and legal entity changes are marked "Edited after signature" in History.</div></div>';
      if (partiesFrozenBy(r)) warn += '<div class="alert alert-info" role="status" data-notice="parties-frozen" title="clm.errors.termsFrozen">' + icon('lock') + '<div>Amendment ' + esc(partiesFrozenBy(r).number) + ' is out for signature, so the counterparty, legal entity and record type are frozen here too. Return it to review to change them.</div></div>';
    }
    if (!prefix) warn += alertBox('s4');
    var canEdit = can('clm.manage') && !r.archived && r.state !== 'cancelled';
    var ro = r.archived ? ' disabled data-readonly="archived"' : r.state === 'cancelled' ? ' disabled data-readonly="cancelled"' : '';
    return recHeader(r, 'details') + warn + '<form data-form="edit" novalidate><fieldset' + ro + ' style="border:0;padding:0;margin:0;min-width:0">' + recordFields(prefix || 'ed', v, state.editErrors, 'edit', r, termsLocked, termsLocked ? {} : { terms: g8TermsLocked(r), parties: !!partiesFrozenBy(r), startLink: !!p3Allowed(r).create_amendment }) + '</fieldset>' +
      '<div class="form-foot mt-2"><div class="actions">' + (can('clm.delete') ? '<a class="btn btn-destructive-outline" href="#s8" data-goto="s8">' + icon('trash') + ' Delete</a>' : '') +
      (canEdit ? '<button type="button" class="btn btn-outline" data-act="cancelEdit">Cancel</button><button class="btn btn-primary" type="submit">' + icon('save') + ' Save</button>' : '') + '</div></div></form>';
  }
  function renderS4() {
    var r = current();
    if (!can('clm.view')) return shell(wsBase('s4', 'details', { body: accessDenied('clm.view') }));
    if (!r || r.deleted) return shell(wsBase('s4', 'details', { body: missingRecord() }));
    return shell(wsBase('s4', 'details', { body: detailsBody(r) }));
  }
  function modal(id, title, sub, bodyHtml, footHtml, submitAct, cancel, wide) {
    return '<div class="modal" role="dialog" aria-modal="true" aria-labelledby="' + id + '-heading" data-dialog data-submit="' + submitAct + '" ' + cancel + (wide ? '' : ' style="width:34rem"') + '>' +
      '<div class="modal-head"><h2 class="t-section" id="' + id + '-heading">' + esc(title) + '</h2>' + (sub ? '<p class="muted" style="margin:0.25rem 0 0">' + sub + '</p>' : '') + '</div>' +
      '<div class="modal-body">' + bodyHtml + '</div><div class="modal-foot"><span class="t-hint"><span class="kbd">⌘/Ctrl</span> + <span class="kbd">Enter</span> confirm · <span class="kbd">Esc</span> cancel</span><div class="row">' + footHtml + '</div></div></div>';
  }
  function renderS17() {
    var r = current();
    if (!can('clm.manage')) return shell(wsBase('s17', 'details', { body: accessDenied('clm.manage') }));
    if (!r || r.deleted) return shell(wsBase('s17', 'details', { body: missingRecord() }));
    var ov = modal('cf', 'This contract was changed by someone else', null,
      '<div class="alert alert-warning">' + icon('warn') + '<div>Lena Vogt saved <span class="t-mono">' + r.number + '</span> after you opened it, so your changes were not saved.</div></div>' +
      '<p style="margin:0">Reload to see the latest version. Your unsaved changes will be lost, so copy anything you need first. Or keep editing and reload later.</p>',
      '<a class="btn btn-outline" href="#s4" data-goto="s4">Keep editing</a><button type="button" class="btn btn-primary" data-act="conflictReload">' + icon('refresh') + ' Reload latest</button>', 'conflictReload', 'data-cancel-goto="s4"');
    return shell(wsBase('s17', 'details', { body: detailsBody(r, 'bg17'), overlay: ov, scrim: 'modal', tall: true }));
  }
  function renderS5() {
    var r = current();
    if (!can('clm.manage')) return shell(wsBase('s5', 'details', { body: accessDenied('clm.manage') }));
    if (!r || r.deleted) return shell(wsBase('s5', 'details', { body: missingRecord() }));
    if (handoverRefusal(r)) return shell(wsBase('s5', 'details', { body: detailsBody(r, 'bg5') }));
    var h = state.handover;
    var opts = [['', 'Choose a user']].concat(eligibleOwners().map(function (k) { return [k, USERS[k].name + (k === r.ownerId ? ' (current owner)' : '')]; }));
    var ov = modal('ho', 'Hand over ' + r.number, 'Current owner: <b>' + esc(owner(r.ownerId).name) + '</b>',
      '<form data-form="handover" novalidate class="stack-4">' +
      field('New owner', 'ho-owner', sel('ownerId', opts, h.ownerId, { id: 'ho-owner', invalid: !!h.error }), h.error, 'Only active users with Contracts access are listed.', true) +
      field('Note', 'ho-note', '<textarea class="textarea" id="ho-note" name="note" maxlength="2000" placeholder="Why, and what the new owner should know">' + esc(h.note) + '</textarea><div class="counter" data-counter="ho-note">' + h.note.length + ' / 2000</div>', null, 'Kept in the contract history.') + '</form>',
      '<a class="btn btn-outline" href="#s4" data-goto="s4" data-act="cancelHandover">Cancel</a><button type="button" class="btn btn-primary" data-act="handoverSubmit">' + icon('handover') + ' Hand over</button>', 'handoverSubmit', 'data-cancel-goto="s4" data-cancel="cancelHandover"');
    return shell(wsBase('s5', 'details', { body: detailsBody(r, 'bg5'), overlay: ov, scrim: 'modal', tall: true }));
  }
  function docMeta(d) {
    var cv = curVer(d);
    return '<div class="t-hint" title="' + (textStatus(cv) === 'ready' ? 'Text searchable' : 'See Versions for text extraction status') + '">' + esc(cv.fileName) + ' · ' + fmtSize(cv.size) + ' · uploaded by ' + esc(owner(cv.by).name) + ' on <span class="num">' + esc(cv.at) + '</span></div>' + (cv.note ? '<div class="t-hint">Note: “' + esc(cv.note) + '”</div>' : '');
  }
  function docActions(r, d, ctx) {
    var canWrite = !docRule(r, d, 'edit');
    var out = '<a class="btn btn-ghost btn-sm" href="#s16" data-goto="s16" data-act="openVersions" data-id="' + d.id + '">' + icon('history') + ' Versions (' + d.versions.length + ')</a>';
    if (canWrite) out += '<a class="btn btn-outline btn-sm" href="#s15" data-goto="s15" data-act="openUploadVersion" data-id="' + d.id + '">' + icon('upload') + ' New version</a>';
    if (canWrite && ctx === 'docs' && !docRule(r, d, 'addToPkg')) out += '<button type="button" class="btn btn-ghost btn-sm" data-act="addToPkg" data-id="' + d.id + '">' + icon('package') + ' Add to package</button>';
    if (canWrite && ctx === 'pkg' && d.kind === 'contract' && !d.isPrimary) out += '<button type="button" class="btn btn-ghost btn-sm" data-act="makePrimary" data-id="' + d.id + '">' + icon('star') + ' Make primary</button>';
    if (canWrite && ctx === 'pkg' && !d.isPrimary) out += '<button type="button" class="btn btn-ghost btn-sm" data-act="removeFromPkg" data-id="' + d.id + '">Move to Additional documents</button>';
    out += '<button type="button" class="btn btn-ghost btn-icon btn-sm" data-act="download" data-id="' + d.id + '" aria-label="Download current version of ' + esc(d.title) + '">' + icon('download') + '</button>';
    if (canWrite) out += '<button type="button" class="btn btn-ghost btn-icon btn-sm" data-act="openRename" data-id="' + d.id + '" aria-label="Edit ' + esc(d.title) + '">' + icon('pencil') + '</button><button type="button" class="btn btn-ghost btn-icon btn-sm" data-act="removeDoc" data-id="' + d.id + '" aria-label="Remove ' + esc(d.title) + '">' + icon('trash') + '</button>';
    return '<div class="inline-actions wrap">' + out + '</div>';
  }
  function docsWritable(r) { return can('clm.manage') && !archivedChain(r) && r.state !== 'closed' && r.state !== 'cancelled' && r.state !== 'applied'; }
  function handoverRefusal(r) {
    if (archivedChain(r)) return E('recordArchived', isAmend(r) && !r.archived ? 'The parent contract is archived. Unarchive it first.' : 'This contract is archived. Unarchive it first.');
    if (r.state === 'cancelled') return E('recordReadOnly', isAmend(r) ? 'This amendment is cancelled and read-only.' : readOnlyMsg(r));
    return null;
  }
  function documentsBody(r) {
    var docs = outDocs(r.id), manage = docsWritable(r);
    var groups = KINDS.map(function (k) {
      var list = docs.filter(function (d) { return d.kind === k[0]; });
      if (!list.length) return '';
      return '<div class="doc-group"><div class="doc-group-head"><span class="t-card-title">' + k[1] + '</span><span class="t-hint">' + list.length + ' document' + (list.length > 1 ? 's' : '') + '</span></div>' +
        list.map(function (d) {
          var cv = curVer(d);
          return '<div class="doc-row" data-doc="' + d.id + '"><span class="doc-icon">' + icon('file') + '</span><div class="grow"><div class="row wrap"><strong>' + esc(d.title) + '</strong><span class="ver-chip" title="Current version">v' + cv.n + '</span><span class="badge badge-neutral">' + esc(ext(cv.fileName).toUpperCase()) + '</span></div>' +
            docMeta(d) + '</div>' + docActions(r, d, 'docs') + '</div>';
        }).join('') + '</div>';
    }).join('');
    var pkgN = pkgDocs(r.id).length;
    if (!docs.length) groups = '<div class="empty"><div class="empty-icon">' + icon('files') + '</div><strong>' + (pkgN ? 'No documents outside the Contract Package' : 'No documents yet') + '</strong><p class="muted" style="margin:0">' + (pkgN ? 'The ' + pkgN + ' package document' + (pkgN === 1 ? ' is' : 's are') + ' on the Contract Package tab.' : 'Upload the contract file and its schedules. Each upload keeps every earlier version.') + '</p>' + (manage ? '<a class="btn btn-primary btn-sm" href="#s15" data-goto="s15" data-act="openUpload">' + icon('upload') + ' Upload document</a>' : '') + '</div>';
    var info = r.archived ? '<div class="alert alert-info" role="status">' + icon('archive') + '<div>This contract is archived, so its documents are read-only. You can still open versions and download.</div></div>' :
      (r.state === 'closed' || r.state === 'cancelled') ? '<div class="alert alert-info" role="status" data-notice="docs-read-only">' + icon('lock') + '<div>' + esc(readOnlyMsg(r)) + ' Documents are read-only.</div></div>' : '';
    var rule = r.state === 'in_signature' ? 'New documents land here while the package is out for signature.' : isSigned(r) ? 'The contract is signed: new documents stay outside the package.' : 'New Contract and Schedule documents join the Contract Package while the contract is in draft or review.';
    return recHeader(r, 'documents') + info + alertBox('s6') + '<div class="between"><p class="t-hint" style="margin:0">Documents outside the Contract Package. PDF, DOCX, PNG or JPEG, max ' + MAX_UPLOAD_MB + ' MB. Versions are numbered and never overwritten. ' + rule + '</p><div class="row">' +
      (manage ? '<a class="btn btn-primary" href="#s15" data-goto="s15" data-act="openUpload">' + icon('upload') + ' Upload document</a>' : '') + '</div></div><div class="stack-3">' + groups + '</div>';
  }
  function docOverlay(r, frame) {
    if (state.renaming && state.renaming.frame === frame) {
      var d = docById(state.renaming.id);
      if (!d) { state.renaming = null; return null; }
      return { scrim: 'modal', ov: modal('rn', 'Edit document', null, '<form data-form="rename" novalidate class="stack-4">' +
        field('Title', 'rn-title', '<input class="input" id="rn-title" name="title" value="' + esc(state.renaming.title) + '" />', state.renaming.error, null, true) +
        field('Kind', 'rn-kind', sel('kind', KINDS, state.renaming.kind, { id: 'rn-kind', invalid: !!state.renaming.kindError }), state.renaming.kindError, d.isPrimary ? 'This is the primary document: it must stay a Contract document.' : null) + '</form>',
        '<button type="button" class="btn btn-outline" data-act="renameCancel">Cancel</button><button type="button" class="btn btn-primary" data-act="renameSave">' + icon('save') + ' Save</button>', 'renameSave', 'data-cancel="renameCancel"') };
    }
    if (state.removing && state.removing.frame === frame) {
      var rd = docById(state.removing.id);
      if (!rd || rd.deleted || rd.recordId !== r.id || docRule(r, rd, 'remove')) { state.removing = null; return null; }
      var vc = rd.versions.length;
      return { scrim: 'modal', ov: modal('rm', 'Remove document “' + rd.title + '”?', null,
        '<p style="margin:0">“' + esc(rd.title) + '” and its <b>' + vc + ' version' + (vc === 1 ? '' : 's') + '</b> will be removed from ' + esc(r.number) + '. You can undo right after removing.</p>' +
        (rd.isPrimary ? '<p class="t-hint" style="margin:0">This is the primary document. The contract has no primary until you make another Contract document in the package primary.</p>' : ''),
        '<button type="button" class="btn btn-outline" data-act="removeCancel">Cancel</button><button type="button" class="btn btn-destructive" id="rm-confirm" data-act="removeConfirm">' + icon('trash') + ' Remove document</button>', 'removeConfirm', 'data-cancel="removeCancel"') };
    }
    return null;
  }
  function renderS6() {
    var r = current();
    if (!can('clm.view')) return shell(wsBase('s6', 'documents', { body: accessDenied('clm.view') }));
    if (!r || r.deleted) return shell(wsBase('s6', 'documents', { body: missingRecord() }));
    var o = docOverlay(r, 's6') || {};
    return shell(wsBase('s6', 'documents', { body: documentsBody(r), overlay: o.ov || '', scrim: o.scrim || null, tall: !!o.scrim }));
  }

  /* ── screen 18: Contract Package tab (phase 2) ───────────── */
  function packageBody(r) {
    var docs = pkgDocs(r.id), manage = can('clm.manage');
    var frozen = r.state === 'in_signature', signedRec = isSigned(r);
    var notice = '';
    if (r.archived) notice = '<div class="alert alert-info" role="status" data-banner="archived">' + icon('archive') + '<div class="grow"><div class="alert-title">This contract is archived</div><div>Its package is read-only until you unarchive it.</div>' + (manage ? '<div class="row mt-2"><button type="button" class="btn btn-outline btn-sm" data-act="unarchiveRecord" data-id="' + r.id + '">' + icon('archive') + ' Unarchive</button></div>' : '') + '</div></div>';
    else if (r.state === 'closed' || r.state === 'cancelled') notice = '<div class="alert alert-info" role="status" data-notice="pkg-read-only">' + icon('lock') + '<div>' + esc(readOnlyMsg(r)) + ' The package is read-only.</div></div>';
    else if (frozen) notice = '<div class="alert alert-warning" role="status" data-notice="frozen">' + icon('lock') + '<div>The package is out for signature. Return it to review to change it.</div></div>';
    else if (signedRec) notice = '<div class="alert alert-success" role="status" data-notice="signed">' + icon('check') + '<div>Signed on <span class="num">' + esc((primaryOf(r.id) || {}).signedOn || '—') + '</span>. Signed documents cannot be changed, and no document can join the package after signature.</div></div>';
    var rows = docs.map(function (d, i) {
      var cv = curVer(d), canWrite = !docRule(r, d, 'edit'), canOrder = manage && !docRule(r, d, 'order');
      var move = canOrder ? '<span class="move-btns"><button type="button" class="btn btn-ghost btn-icon btn-sm" data-act="movePkg" data-dir="up" data-id="' + d.id + '" aria-label="Move “' + esc(d.title) + '” up"' + (i === 0 ? ' disabled' : '') + '>' + icon('arrow-up') + '</button>' +
        '<button type="button" class="btn btn-ghost btn-icon btn-sm" data-act="movePkg" data-dir="down" data-id="' + d.id + '" aria-label="Move “' + esc(d.title) + '” down"' + (i === docs.length - 1 ? ' disabled' : '') + '>' + icon('arrow-down') + '</button></span>' : '';
      return '<div class="doc-row pkg-row" data-pkg-doc="' + d.id + '"><span class="pkg-order num" aria-label="Position ' + (i + 1) + '">' + (i + 1) + '</span>' + move + '<div class="grow"><div class="row wrap"><strong>' + esc(d.title) + '</strong>' +
        (d.isPrimary ? '<span class="chip chip-active" data-primary>' + icon('star') + 'Primary</span>' : '') + '<span class="badge badge-neutral">' + esc(KINDS.find(function (k) { return k[0] === d.kind; })[1]) + '</span>' + sigBadge(d) +
        (d.signedOn ? '<span class="t-hint">Signed on <span class="num">' + esc(d.signedOn) + '</span></span>' : '') + '</div>' +
        '<div class="row wrap"><span class="ver-chip" title="Current version">v' + cv.n + '</span>' + (cv.signedCopy ? '<span class="badge badge-success" data-signed-copy-chip>Signed copy</span>' : '') + '</div>' + docMeta(d) + '</div>' +
        (canWrite ? docActions(r, d, 'pkg') : '<div class="inline-actions"><a class="btn btn-ghost btn-sm" href="#s16" data-goto="s16" data-act="openVersions" data-id="' + d.id + '">' + icon('history') + ' Versions (' + d.versions.length + ')</a><button type="button" class="btn btn-ghost btn-icon btn-sm" data-act="download" data-id="' + d.id + '" aria-label="Download current version of ' + esc(d.title) + '">' + icon('download') + '</button></div>') + '</div>';
    }).join('');
    if (!docs.length) rows = '<div class="empty" data-pkg-empty><div class="empty-icon">' + icon('package') + '</div><strong>No documents in the Contract Package yet</strong><p class="muted" style="margin:0;max-width:48ch">The package holds the documents signed together, in order. Add a Contract document: the first one becomes the primary document that receives the signed copy. You can also use "Add to package" on the Additional documents tab.</p></div>';
    var canAdd = manage && !r.archived && !frozen && !signedRec && r.state !== 'cancelled';
    return recHeader(r, 'package') + notice + alertBox('s18') +
      '<div class="between"><p class="t-hint" style="margin:0">Documents signed together, in this order. The primary document receives the signed copy; every package document is marked signed.</p><div class="row">' +
      (canAdd ? '<a class="btn btn-primary" href="#s15" data-goto="s15" data-act="openUploadPkg">' + icon('plus') + ' Add document</a>' : '') + '</div></div>' +
      '<div class="doc-group" data-pkg-list>' + rows + '</div>';
  }
  function renderS18() {
    var r = current();
    if (!can('clm.view')) return shell(wsBase('s18', 'package', { body: accessDenied('clm.view') }));
    if (!r || r.deleted) return shell(wsBase('s18', 'package', { body: missingRecord() }));
    var o = docOverlay(r, 's18') || {};
    return shell(wsBase('s18', 'package', { body: packageBody(r), overlay: o.ov || '', scrim: o.scrim || null, tall: !!o.scrim }));
  }

  /* ── screens 19 to 22: lifecycle dialogs (phase 2) ───────── */
  function partiesHtml(r) {
    var e = entityById(r.entityId);
    var ent = e ? esc(e.legalName) + entityBadge(e) : '<span class="muted">Not set</span>';
    var cp = r.sentParty && can('clm.counterparties.view') ? esc(r.sentParty.name) + ' · ' + esc(r.sentParty.address) + ' · ' + esc(r.sentParty.email) : esc(profileLabel(r.counterpartyId));

    return '<dl class="kv"><dt>Our legal entity</dt><dd data-party="entity">' + ent + '</dd><dt>Counterparty</dt><dd data-party="counterparty">' + cp + '</dd></dl>';
  }
  function pkgListHtml(r) {
    var docs = pkgDocs(r.id);
    if (!docs.length) return '<p class="muted" style="margin:0" data-pkg-summary>No documents in the package.</p>';
    return '<ol class="pkg-summary" data-pkg-summary>' + docs.map(function (d) { var cv = curVer(d); return '<li><b>' + esc(d.title) + '</b>' + (d.isPrimary ? ' <span class="chip chip-active">Primary</span>' : '') + ' <span class="t-hint">v' + cv.n + ' · ' + esc(cv.fileName) + '</span></li>'; }).join('') + '</ol>';
  }
  function stateMismatch(r, allowed, label) {
    if (isAmend(r) && !r.archived && archivedChain(r)) return '<div class="alert alert-info" role="status" data-notice="archived-dialog">' + icon('archive') + '<div>The parent contract is archived: unarchive it to work on this amendment.</div></div>';
    if (r.archived) return '<div class="alert alert-info" role="status" data-notice="archived-dialog">' + icon('archive') + '<div>' + (isAmend(r) ? 'This amendment is archived. Every action except delete and unarchive is refused until you unarchive it.' : 'This contract is archived. Every action except copy, delete and unarchive is refused until you unarchive it.') + '</div></div>';
    if (allowed.indexOf(r.state) >= 0) return '';
    return '<div class="alert alert-info" role="status" data-notice="state-mismatch">' + icon('info') + '<div>' + esc(label) + ' is available from ' + allowed.map(stateLabel).join(', ') + '. This contract is ' + esc(stateLabel(r.state)) + '.</div></div>';
  }
  function renderS19() {
    var r = current();
    if (!can('clm.manage')) return shell(wsBase('s19', 'package', { body: accessDenied('clm.manage') }));
    if (!r || r.deleted) return shell(wsBase('s19', 'package', { body: missingRecord() }));
    var back = state.dialogBack || 's4', items = guardItems(r, 'send');
    var body = stateMismatch(r, ['in_review'], 'Send for signature') + errorAlert(state.send.error, state.send.error && state.send.error.status === 422 ? 'Fix these items before sending' : null) +
      '<div class="stack-3"><div class="t-label">Parties</div>' + partiesHtml(r) + '<div class="t-label">Contract Package</div>' + pkgListHtml(r) +
      guardHtml(items, 'Before you can send') +
      '<p class="t-hint" style="margin:0">After sending, the package and the terms are frozen until you return the contract to review. Other documents stay editable.</p></div>';
    var ov = modal('sf', 'Send ' + r.number + ' for signature', esc(r.title), body,
      '<a class="btn btn-outline" href="#' + back + '" data-goto="' + back + '">Cancel</a><button type="button" class="btn btn-primary" data-act="sendSubmit">' + icon('send') + ' Send for signature</button>', 'sendSubmit', 'data-cancel-goto="' + back + '"');
    return shell(wsBase('s19', 'package', { body: packageBody(r), overlay: ov, scrim: 'modal', tall: true }));
  }
  function signDefaults() { return { source: 'upload', file: '', version: '', signedOn: state.today, note: '', errors: {}, error: null, guard: null }; }
  function signPickOptions(r) {
    var docs = docsFor(r.id).filter(function (d) { return d.kind === 'contract'; });
    if (r.state === 'in_signature' && !state.flags.staleSign) docs = docs.filter(function (d) { return d.isPrimary; });
    var opts = [];
    docs.forEach(function (d) {
      d.versions.forEach(function (v) {
        if (!state.flags.staleSign && SIGNED_EXT.indexOf(ext(v.fileName)) < 0) return;
        opts.push([d.id + ':' + v.n, d.title + ' · v' + v.n + ' · ' + v.fileName + (d.isPrimary ? ' (primary)' : '')]);
      });
    });
    return opts;
  }
  function signTarget(r, s) {
    if (s.source === 'pick' && s.version) { var d = docById(s.version.split(':')[0]); if (d) return { title: d.title, joins: !d.inPackage, doc: d }; }
    var p = primaryOf(r.id);
    if (p) return { title: p.title, joins: false, doc: p };
    var f = s.file !== '' ? FILES[Number(s.file)] : null;
    return { title: f ? stem(f.name) : 'a new primary Contract document', joins: true, doc: null };
  }
  function renderS20() {
    var r = current();
    if (!can('clm.sign')) return shell(wsBase('s20', 'package', { body: accessDenied('clm.sign') }));
    if (!r || r.deleted) return shell(wsBase('s20', 'package', { body: missingRecord() }));
    var s = state.sign || (state.sign = signDefaults()), back = state.dialogBack || 's18';
    var target = signTarget(r, s);
    var willSign = pkgDocs(r.id).map(function (d) { return d.title; });
    if (target.joins) willSign.unshift(target.title);
    var resulting = dateState(r);
    var fileOpts = [['', 'Choose a file…']].concat(FILES.map(function (f, i) { return [String(i), f.name + ' (' + fmtSize(f.size) + ')']; }));
    var pickOpts = signPickOptions(r);
    var chosen = s.source === 'upload' ? (s.file !== '' ? FILES[Number(s.file)] : null) : (s.version ? (function () { var d = docById(s.version.split(':')[0]); return d && d.versions[Number(s.version.split(':')[1]) - 1]; })() : null);
    var src = '<fieldset class="stack-2" style="border:0;padding:0;margin:0"><legend class="t-label">Signed copy</legend><div class="row wrap">' +
      '<label class="row"><input type="radio" id="rs-src-upload" name="source" value="upload"' + (s.source === 'upload' ? ' checked' : '') + ' /> Upload the signed file</label>' +
      '<label class="row"><input type="radio" id="rs-src-pick" name="source" value="pick"' + (s.source === 'pick' ? ' checked' : '') + ' /> Use an existing version</label></div></fieldset>';
    var srcField = s.source === 'upload' ?
      field('File', 'rs-file', sel('file', fileOpts, s.file, { id: 'rs-file', invalid: !!s.errors.file }), s.errors.file, '<span data-upload-limit>Max ' + MAX_UPLOAD_MB + ' MB</span> · PDF, PNG or JPEG. Simulated picker.', true) :
      field('Version', 'rs-version', sel('version', [['', pickOpts.length ? 'Choose a version…' : 'No PDF, PNG or JPEG version available']].concat(pickOpts), s.version, { id: 'rs-version', invalid: !!s.errors.version }), s.errors.version,
        r.state === 'in_signature' ? 'Only versions of the primary document: the package that went out is the one signed.' : 'PDF, PNG or JPEG versions of Contract documents. A document outside the package becomes the primary.', true);
    var preview = chosen ? '<div class="preview-box" data-preview>' + icon('file') + '<div><b>' + esc(chosen.fileName) + '</b><div class="t-hint">Inline preview (illustrative: the prototype has no files) · ' + fmtSize(chosen.size) + '</div></div></div>' : '';
    var body = stateMismatch(r, PRE_SIGN, 'Record signature') + errorAlert(s.error) +
      guardHtml(s.guard || guardItems(r, 'sign'), s.guard ? 'Fix these items before recording the signature' : 'Before you can record the signature') +
      '<form data-form="sign" novalidate class="stack-3">' + src + srcField + preview +
      '<div class="form-grid form-grid-2">' + field('Signed on', 'rs-signedOn', '<input class="input" type="date" id="rs-signedOn" name="signedOn" value="' + esc(s.signedOn) + '"' + (s.errors.signedOn ? ' aria-invalid="true"' : '') + ' />', s.errors.signedOn, 'Defaults to today. At most tomorrow (UTC date).', true) +
      field('Note', 'rs-note', '<textarea class="textarea" id="rs-note" name="note" maxlength="2000" placeholder="Where the signed copy came from">' + esc(s.note) + '</textarea>') + '</div></form>' +
      '<div class="card card-pad stack-2" data-sign-summary><div class="t-label">Summary</div>' + partiesHtml(r) +
      '<div><span class="t-label">Documents that become signed</span><ol class="pkg-summary">' + willSign.map(function (t) { return '<li>' + esc(t) + '</li>'; }).join('') + '</ol></div>' +
      '<p style="margin:0" data-c8>All ' + willSign.length + ' document' + (willSign.length === 1 ? '' : 's') + ' of the package will be marked as signed. The file you ' + (s.source === 'upload' ? 'upload' : 'pick') + ' is stored as the signed copy of <b>' + esc(target.title) + '</b>.</p>' +
      '<p style="margin:0" data-resulting>Resulting state: <span class="badge badge-' + STATE_TONE[resulting] + '">' + esc(stateLabel(resulting)) + '</span> <span class="t-hint">(from the Effective and Expiration dates, today ' + esc(state.today) + ')</span></p></div>' +
      '<div class="alert alert-warning" role="note">' + icon('warn') + '<div>Signed documents cannot be changed afterwards. If this is the wrong contract or file, use Undo right after recording; later only phase 3\'s document correction can fix it.</div></div>';
    var ov = modal('rs', 'Record signature', esc(r.number) + ' · ' + esc(r.title) + ' · manual signature', body,
      '<a class="btn btn-outline" href="#' + back + '" data-goto="' + back + '">Cancel</a><button type="button" class="btn btn-primary" data-act="signSubmit">' + icon('signature') + ' Record signature</button>', 'signSubmit', 'data-cancel-goto="' + back + '"', true);
    return shell(wsBase('s20', 'package', { body: packageBody(r), overlay: ov, scrim: 'modal', tall: true }));
  }
  function renderS21() {
    var r = current();
    if (!can('clm.manage')) return shell(wsBase('s21', 'details', { body: accessDenied('clm.manage') }));
    if (!r || r.deleted) return shell(wsBase('s21', 'details', { body: missingRecord() }));
    var c = state.closeForm, back = state.dialogBack || 's4';
    var body = stateMismatch(r, MAIN_DATED, 'Close') + errorAlert(c.error) +
      '<p style="margin:0">Closing records a decision: the contract is finished, called off or ended early. It becomes read-only apart from its title and description. Expiry never closes a contract on its own.</p>' +
      '<form data-form="close" novalidate>' + field('Closure reason', 'cl-reason', '<textarea class="textarea" id="cl-reason" name="reason" maxlength="2000" placeholder="Optional: why the contract is closed">' + esc(c.reason) + '</textarea><div class="counter" data-counter="cl-reason">' + c.reason.length + ' / 2000</div>', null, 'Optional, up to 2,000 characters. Kept on the contract and in History.') + '</form>';
    var ov = modal('cl', 'Close ' + r.number + '?', esc(r.title) + ' · ' + esc(stateLabel(r.state)), body,
      '<a class="btn btn-outline" href="#' + back + '" data-goto="' + back + '" data-act="closeReset">Keep open</a><button type="button" class="btn btn-primary" data-act="closeSubmit">' + icon('lock') + ' Close contract</button>', 'closeSubmit', 'data-cancel-goto="' + back + '" data-cancel="closeReset"');
    return shell(wsBase('s21', 'details', { body: detailsBody(r, 'bg21'), overlay: ov, scrim: 'modal', tall: true }));
  }
  function renderS22() {
    var r = current();
    if (!can('clm.manage')) return shell(wsBase('s22', 'details', { body: accessDenied('clm.manage') }));
    if (!r || r.deleted) return shell(wsBase('s22', 'details', { body: missingRecord() }));
    var back = state.dialogBack || 's4';
    var body = stateMismatch(r, PRE_SIGN, 'Cancel') + errorAlert(state.cancelForm.error) +
      '<p style="margin:0" data-cancel-name>Cancel <b>' + esc(r.number) + ' “' + esc(r.title) + '”</b>? It moves to Cancelled and becomes read-only, hand over included.' + (r.state === 'in_signature' ? ' The package that is out for signature is no longer expected back.' : '') + ' You can undo right after.</p>';
    var ov = modal('cn', 'Cancel contract ' + r.number + '?', null, body,
      '<a class="btn btn-outline" href="#' + back + '" data-goto="' + back + '">Keep contract</a><button type="button" class="btn btn-destructive" data-act="cancelSubmit">' + icon('circle-x') + ' Cancel contract</button>', 'cancelSubmit', 'data-cancel-goto="' + back + '"');
    return shell(wsBase('s22', 'details', { body: detailsBody(r, 'bg22'), overlay: ov, scrim: 'modal', tall: true }));
  }
  function renderS15() {
    var r = current();
    if (!can('clm.manage')) return shell(wsBase('s15', 'documents', { body: accessDenied('clm.manage') }));
    if (!r || r.deleted) return shell(wsBase('s15', 'documents', { body: missingRecord() }));
    var u = state.upload, back = u.back || 's6';
    var bgBody = function () { return back === 's18' ? packageBody(r) : documentsBody(r); };
    if (!docsWritable(r)) return shell(wsBase('s15', back === 's18' ? 'package' : 'documents', { body: bgBody() }));
    var v = u.values, isVer = u.mode === 'version' && docById(u.docId);
    var d = isVer ? docById(u.docId) : null;
    var fileOpts = [['', 'Choose a file…']].concat(FILES.map(function (f, i) { return [String(i), f.name + ' (' + fmtSize(f.size) + ')']; }));
    var chosen = v.file !== '' ? FILES[Number(v.file)] : null;
    var where = u.mode === 'package' ? 'It joins the Contract Package at the end; the first Contract document becomes the primary.' : r.state === 'draft' || r.state === 'in_review' ? 'Contract and Schedule documents join the Contract Package; other kinds stay under Additional documents.' : 'It stays under Additional documents, outside the package.';
    var body = (u.serverError ? '<div class="alert alert-error" role="alert" data-error-key="' + esc(u.serverError.key) + '" title="' + esc(u.serverError.key) + '">' + icon('warn') + '<div><div class="alert-title">' + esc(u.serverError.title || 'Uploads are unavailable right now') + '</div><div>' + esc(u.serverError.msg) + '</div></div></div>' : '') +
      '<form data-form="upload" novalidate class="stack-4">' +
      (isVer ? '<div class="alert alert-info">' + icon('info') + '<div>New version of <b>' + esc(d.title) + '</b>. It becomes <b>v' + (d.versions.length + 1) + '</b>; v' + d.versions.length + ' stays available.</div></div>' : '<p class="t-hint" style="margin:0" data-upload-where>' + esc(where) + '</p>') +
      field('File', 'up-file', sel('file', fileOpts, v.file, { id: 'up-file', invalid: !!u.errors.file }), u.errors.file, '<span data-upload-limit>Max ' + MAX_UPLOAD_MB + ' MB</span> · PDF, DOCX, PNG or JPEG. Simulated picker.', true) +
      (isVer ? '' : '<div class="form-grid form-grid-2">' + field('Kind', 'up-kind', sel('kind', KINDS, v.kind, { id: 'up-kind' }), null, null, true) +
        field('Title', 'up-title', '<input class="input" id="up-title" name="title" placeholder="' + esc(chosen ? stem(chosen.name) : 'Defaults to the file name') + '" value="' + esc(v.title) + '" />') + '</div>') +
      field('Note', 'up-note', '<textarea class="textarea" id="up-note" name="note" maxlength="2000" placeholder="What changed in this file">' + esc(v.note) + '</textarea>', null, 'Up to 2,000 characters. Kept with the version.') + '</form>';
    var ov = modal('up', isVer ? 'Upload new version' : u.mode === 'package' ? 'Add document to the Contract Package' : 'Upload document', esc(r.number) + ' · ' + esc(r.title), body,
      '<a class="btn btn-outline" href="#' + back + '" data-goto="' + back + '" data-act="cancelUpload">Cancel</a><button type="button" class="btn btn-primary" data-act="uploadSubmit">' + icon('upload') + ' Upload</button>', 'uploadSubmit', 'data-cancel-goto="' + back + '" data-cancel="cancelUpload"');
    return shell(wsBase('s15', back === 's18' ? 'package' : 'documents', { body: bgBody(), overlay: ov, scrim: 'modal', tall: true }));
  }
  function snapshotHtml(sn) {
    if (!sn) return '';
    var e = sn.entity, c = sn.counterparty;
    var cpText = !c ? 'None' : can('clm.counterparties.view') ? esc(c.name) + ' · ' + esc(c.address) + ' · ' + esc(c.email) : 'Linked counterparty';
    return '<div class="snapshot" data-snapshot><div class="t-label">Frozen at signature · signed on <span class="num">' + esc(sn.signedOn) + '</span></div><dl class="kv">' +
      '<dt>Our legal entity</dt><dd data-snap="entity">' + (e ? esc(e.legalName) + '<div class="t-hint">' + esc([e.legalForm, e.reg, e.tax].filter(Boolean).join(' · ')) + '</div><div class="t-hint">' + esc(e.address) + ' · ' + esc(e.email) + '</div>' : '<span class="muted">—</span>') + '</dd>' +
      '<dt>Counterparty</dt><dd data-snap="counterparty">' + cpText + '</dd></dl><p class="t-hint" style="margin:0">The snapshot never changes, even if the legal entity or the CRM record changes later.</p></div>';
  }
  function renderS16() {
    var r = current();
    var back = state.drawerBack || 's6', tab = back === 's18' ? 'package' : 'documents';
    if (!can('clm.view')) return shell(wsBase('s16', tab, { body: accessDenied('clm.view') }));
    if (!r || r.deleted) return shell(wsBase('s16', tab, { body: missingRecord() }));
    var d = docById(state.drawerDocId);
    if (!d || d.recordId !== r.id || d.deleted) d = docsFor(r.id)[0];
    var cv = d ? curVer(d) : null;
    var inner = d ? d.versions.slice().reverse().map(function (v) {
      var canRep = !replaceRefusal(r, d, v);
      return '<div class="card card-pad stack-2" data-ver="' + v.n + '"' + (v.signedCopy ? ' data-signed-copy' : '') + '><div class="between"><div class="row wrap"><strong>Version ' + v.n + '</strong>' + (v === cv ? '<span class="badge badge-info">Current</span>' : '') + (v.signedCopy ? '<span class="badge badge-success">' + icon('signature') + 'Signed copy</span>' : '') + (v.origin === 'correction' ? '<span class="badge badge-neutral" data-origin="correction">Correction</span>' : '') + (v.voided ? '<span class="badge badge-neutral" data-ver-voided>Voided</span>' : '') + '</div><div class="inline-actions">' +
        (canRep ? '<a class="btn btn-outline btn-sm" href="#s29" data-goto="s29" data-act="openReplace" data-id="' + d.id + '" data-n="' + v.n + '" aria-label="Replace version ' + v.n + '">' + icon('refresh') + ' Replace</a>' : '') +
        '<button type="button" class="btn btn-outline btn-sm" data-act="download" data-id="' + d.id + '" aria-label="Download version ' + v.n + '">' + icon('download') + ' Download</button></div></div>' +
        '<div class="t-hint">' + esc(v.fileName) + ' · ' + fmtSize(v.size) + '</div><div class="t-hint">Uploaded by ' + esc(owner(v.by).name) + ' on <span class="num">' + esc(v.at) + '</span></div>' + (v.note ? '<div class="tl-note">' + esc(v.note) + '</div>' : '') +
        (v.voided ? '<div class="tl-note" data-void-note>Voided by ' + esc(owner(v.voided.by).name) + ' on <span class="num">' + esc(v.voided.at) + '</span>: ' + esc(v.voided.reason) + ' Replaced by version ' + v.voided.replacedBy + '.</div>' : '') + snapshotHtml(v.snapshot) + textStatusHtml(d, v) + '</div>';
    }).join('') : '<div class="empty">No documents.</div>';
    var canVer = d && !docRule(r, d, 'version');
    var ov = '<div class="drawer" role="dialog" aria-modal="true" aria-labelledby="vd-title" data-dialog data-cancel-goto="' + back + '"><div class="drawer-head"><div class="grow"><h2 class="t-section" id="vd-title">Versions</h2><p class="muted" style="margin:0">' + esc(d ? d.title : '') + ' · immutable, newest first' + (d && d.sig === 'signed' ? ' · signed' : '') + '</p></div>' +
      '<a class="btn btn-ghost btn-icon btn-sm" href="#' + back + '" data-goto="' + back + '" aria-label="Close versions">' + icon('x') + '</a></div><div class="drawer-body" style="gap:0.75rem">' + inner + '</div><div class="drawer-foot">' + (canVer ? '<a class="btn btn-primary btn-sm" href="#s15" data-goto="s15" data-act="openUploadVersion" data-id="' + d.id + '">' + icon('upload') + ' Upload new version</a>' : '') + '<a class="btn btn-outline btn-sm" href="#' + back + '" data-goto="' + back + '">Close</a></div></div>';
    return shell(wsBase('s16', tab, { body: back === 's18' ? packageBody(r) : documentsBody(r), overlay: ov, scrim: 'drawer', tall: true }));
  }
  function renderS7() {
    var r = current();
    if (!can('clm.view')) return shell(wsBase('s7', 'history', { body: accessDenied('clm.view') }));
    if (!r || r.deleted) return shell(wsBase('s7', 'history', { body: missingRecord() }));
    var items = (state.history[r.id] || []).slice().reverse();
    var ic = { created: 'plus', updated: 'pencil', handover: 'handover', doc: 'file', version: 'upload', docRenamed: 'pencil', docRemoved: 'trash', restored: 'refresh', deleted: 'trash', archived: 'archive', unarchived: 'archive', state: 'send', signed: 'signature', system: 'calendar', pkg: 'package', undo: 'undo', amendment: 'scroll', corrected: 'pencil', voided: 'ban', copied: 'files' };
    var list = items.map(function (h) {
      var src = h.source ? recordById(h.source) : null;
      return '<li class="tl-item" data-hist-kind="' + esc(h.kind) + '"><span class="tl-dot">' + icon(ic[h.kind] || 'history') + '</span><div><div class="between"><div><strong>' + esc(owner(h.actor).name) + '</strong> ' + esc(h.title) + (h.afterSignature ? ' <span class="badge badge-warning" data-after-signature>' + (h.afterSignature === 'import' ? 'Edited during import review' : 'Edited after signature') + '</span>' : '') +
        (src && src.id !== r.id ? ' <a class="link t-hint" href="#s4" data-goto="s4" data-act="openRecord" data-id="' + src.id + '" data-hist-source="' + src.id + '">' + (isAmend(src) ? 'From amendment ' : 'From ') + esc(src.number) + (src.deleted ? ' (deleted)' : '') + '</a>' : '') + '</div><span class="t-hint num">' + esc(h.at) + '</span></div>' +
        (h.reason ? '<div class="tl-note" data-hist-reason><span class="t-hint">' + esc(h.kind === 'voided' ? 'Voided' : 'Correction') + '</span><br />' + esc(h.reason) + '</div>' : '') +
        (h.lines.length ? '<ul class="tl-lines">' + h.lines.map(function (l) { return '<li>' + esc(l) + '</li>'; }).join('') + '</ul>' : '') + profileChangeHtml(h.profileChange) + (h.note ? '<div class="tl-note"><span class="t-hint">Note</span><br />' + esc(h.note) + '</div>' : '') +
        '<div class="mt-2 row wrap"><span class="badge badge-neutral" title="clmConfig stamp: record type and its configuration version at the time of the change">' + icon('settings') + esc(h.stamp.type) + ' · config v' + h.stamp.cv + '</span>' +
        (h.flow ? '<span class="badge badge-neutral" title="processFlowVersion: the version of the state rules this move ran under (C14)">Process flow v' + h.flow + '</span>' : '') + '</div></div></li>';
    }).join('');
    if (!items.length) list = '<li class="t-hint">No changes recorded for this contract yet. Records created before the audit log existed show none.</li>';
    return shell(wsBase('s7', 'history', { body: recHeader(r, 'history') + '<div class="card"><div class="card-head"><h2 class="t-card-title">History</h2><span class="t-hint">Metadata, owner handovers, documents, versions, state changes and signatures</span></div><div class="card-body"><ol class="timeline">' + list + '</ol></div></div>' }));
  }
  function renderS8() {
    var r = current();
    if (!can('clm.delete')) return shell(wsBase('s8', 'details', { body: accessDenied('clm.delete') }));
    if (!r || r.deleted) return shell(wsBase('s8', 'details', { body: missingRecord() }));
    var n = docsFor(r.id).length;
    var ov = modal('dl', 'Delete contract ' + r.number + '?', null,
      '<p style="margin:0">“' + esc(r.title) + '” and its ' + n + ' document' + (n === 1 ? '' : 's') + ' with all versions will be hidden from lists, profile lists and search. Stored files are kept so you can undo right after.</p><p class="t-hint" style="margin:0">The number ' + r.number + ' is never reused.</p>',
      '<a class="btn btn-outline" href="#s4" data-goto="s4">Cancel</a><button type="button" class="btn btn-destructive" data-act="deleteConfirm">' + icon('trash') + ' Delete contract</button>', 'deleteConfirm', 'data-cancel-goto="s4"');
    return shell(wsBase('s8', 'details', { body: detailsBody(r, 'bg8'), overlay: ov, scrim: 'modal', tall: true }));
  }

  /* ── screen 9: record types ──────────────────────────────── */
  function alertBox(key) {
    var a = state.alerts[key];
    if (!a) return '';
    return '<div class="alert alert-error" role="alert" title="' + esc(a.key || '') + '">' + icon('warn') + '<div class="grow"><div class="alert-title">' + esc(a.title) + '</div><div>' + esc(a.text) + '</div>' +
      (a.action ? '<div class="row mt-2"><button type="button" class="btn btn-outline btn-sm" data-act="' + a.action.act + '" data-id="' + esc(a.action.id) + '">' + esc(a.action.label) + '</button></div>' : '') +
      (a.links && current() ? '<div class="row mt-2" data-alert-links>' + (p3Allowed(current()).create_amendment ? '<a class="btn btn-outline btn-sm" href="#s25" data-goto="s25" data-act="openStartAmend" data-kind="change">' + icon('plus') + ' New amendment</a>' : '') + (p3Allowed(current()).correct ? '<a class="btn btn-outline btn-sm" href="#s27" data-goto="s27" data-act="openCorrect">' + icon('pencil') + ' Correct data</a>' : '') + '</div>' : '') +
      '</div><button type="button" class="icon-btn" data-act="dismissAlert" data-k="' + key + '" aria-label="Dismiss">' + icon('x') + '</button></div>';
  }
  function countBy(field, id) { return liveRecords().filter(function (r) { return r[field] === id; }).length; }
  function renderS9list() {
    var base = { screen: 's9', url: '/backend/config/clm/record-types', nav: 'types', crumbs: [['Settings'], ['Module configs'], ['Contract record types']] };
    if (!can('clm.settings.manage')) return shell(Object.assign(base, { body: accessDenied('clm.settings.manage') }));
    var rows = liveTypes().map(function (t) {
      return '<tr><td class="t-mono">' + esc(t.code) + '</td><td><button type="button" class="link" data-act="editType" data-id="' + t.id + '">' + esc(t.name) + '</button></td><td class="t-hint">' + esc(t.description || '—') + '</td>' +
        '<td>' + (t.active ? '<span class="badge badge-success">Active</span>' : '<span class="badge badge-neutral">Inactive</span>') + '</td><td class="num right">' + t.sort + '</td><td class="num right">' + countBy('typeId', t.id) + '</td><td class="num right">v' + t.cv + '</td>' +
        '<td class="right"><span class="inline-actions"><button type="button" class="btn btn-ghost btn-icon btn-sm" data-act="editType" data-id="' + t.id + '" aria-label="Edit ' + esc(t.name) + '">' + icon('pencil') + '</button>' +
        '<button type="button" class="btn btn-ghost btn-sm" data-act="toggleType" data-id="' + t.id + '">' + icon('power') + (t.active ? ' Deactivate' : ' Activate') + '</button>' +
        '<button type="button" class="btn btn-ghost btn-icon btn-sm" data-act="deleteType" data-id="' + t.id + '" aria-label="Delete ' + esc(t.name) + '">' + icon('trash') + '</button></span></td></tr>';
    }).join('');
    var html = alertBox('s9') + '<div class="dt"><div class="dt-head"><div class="dt-head-row"><h1 class="t-table-title">Contract record types</h1><div class="dt-head-actions">' + oos('Per-type fields', 'later spec') + '<button type="button" class="btn btn-primary" data-act="newType">' + icon('plus') + ' New record type</button></div></div></div>' +
      '<div class="scroll-x"><table class="table"><thead><tr><th>Code</th><th>Name</th><th>Description</th><th>Status</th><th class="right">Order</th><th class="right">Contracts</th><th class="right">Config</th><th class="right"><span style="position:absolute;width:1px;height:1px;overflow:hidden;clip:rect(0 0 0 0)">Actions</span></th></tr></thead><tbody>' + rows + '</tbody></table></div></div>';
    return shell(Object.assign(base, { body: html }));
  }
  function switchHtml(name, on, label, disabled, hint) {
    return '<div class="field"><div class="row"><input type="hidden" name="' + name + '" value="' + (on ? '1' : '') + '" /><button type="button" class="switch" role="switch" aria-checked="' + !!on + '" aria-label="' + esc(label) + '" data-act="toggleSwitch"' + (disabled ? ' disabled aria-disabled="true" style="cursor:not-allowed;opacity:0.6"' : '') + '></button><span class="t-label">' + esc(label) + '</span></div>' + (hint ? '<p class="t-hint" style="margin:0">' + hint + '</p>' : '') + '</div>';
  }
  function renderS9form() {
    var tf = state.typeForm, t = tf.id ? typeById(tf.id) : null;
    var base = { screen: 's9f', url: t ? '/backend/config/clm/record-types/' + t.id : '/backend/config/clm/record-types/create', nav: 'types', crumbs: [['Settings'], ['Module configs'], ['Contract record types', 's9'], [t ? t.name : 'New']] };
    if (!can('clm.settings.manage')) return shell(Object.assign(base, { body: accessDenied('clm.settings.manage') }));
    if (tf.id && (!t || t.deleted)) { tf.id = null; t = null; }
    var v = tf.values || (t ? { code: t.code, name: t.name, description: t.description || '', sort: t.sort, active: t.active } : { code: '', name: '', description: '', sort: 100, active: true });
    var e = tf.errors;
    var html = '<div class="form-head"><div class="row"><a class="back-link" href="#s9" data-goto="s9">' + icon('chevron-left') + ' Record types</a><span class="title">' + (t ? 'Edit ' + esc(t.name) : 'New record type') + '</span></div>' + (t ? '<span class="badge badge-neutral">Config v' + t.cv + ' · next save makes v' + (t.cv + 1) + '</span>' : '') + '</div>' +
      '<form data-form="type" novalidate><div class="form-layout"><div class="form-col"><div class="form-group"><div class="title">Record type</div>' +
      field('Code', 'tf-code', '<input class="input' + (e.code ? ' input-invalid' : '') + '" id="tf-code" name="code" value="' + esc(v.code) + '"' + (t ? ' readonly aria-readonly="true"' : '') + ' />', e.code, t ? icon('lock').replace('<svg', '<svg style="width:0.75rem;height:0.75rem;vertical-align:-1px"') + ' Can\'t be changed after creation.' : 'Lowercase letters, digits and underscores. Can\'t be changed later.', true) +
      field('Name', 'tf-name', '<input class="input' + (e.name ? ' input-invalid' : '') + '" id="tf-name" name="name" maxlength="200" value="' + esc(v.name) + '" />', e.name, null, true) +
      field('Description', 'tf-desc', '<textarea class="textarea" id="tf-desc" name="description">' + esc(v.description) + '</textarea>') + '</div></div>' +
      '<div class="form-col"><div class="form-group"><div class="title">Availability</div>' + switchHtml('active', v.active, 'Active', false, 'Inactive types stay on existing contracts but can\'t be chosen for new ones.') +
      field('Sort order', 'tf-sort', '<input class="input" id="tf-sort" name="sort" inputmode="numeric" value="' + esc(v.sort) + '" />') + '</div></div></div>' +
      '<div class="form-foot mt-2"><div class="actions">' + (t ? '<button type="button" class="btn btn-destructive-outline" data-act="deleteType" data-id="' + t.id + '">' + icon('trash') + ' Delete</button>' : '') + '<button type="button" class="btn btn-outline" data-act="cancelType">Cancel</button><button type="submit" class="btn btn-primary">' + icon('save') + ' Save</button></div></div></form>';
    return shell(Object.assign(base, { body: html }));
  }

  /* ── screen 10: legal entities ───────────────────────────── */
  function renderS10list() {
    var base = { screen: 's10', url: '/backend/config/clm/legal-entities', nav: 'entities', crumbs: [['Settings'], ['Module configs'], ['Our legal entities']] };
    if (!can('clm.settings.manage')) return shell(Object.assign(base, { body: accessDenied('clm.settings.manage') }));
    var rows = liveEntities().map(function (e) {
      return '<tr><td><button type="button" class="link" data-act="editEntity" data-id="' + e.id + '">' + esc(e.legalName) + '</button>' + (e.isDefault ? ' <span class="badge badge-info">' + icon('star') + 'Default</span>' : '') + '</td><td>' + esc(e.legalForm || '—') + '</td><td class="t-mono">' + esc(e.reg || '—') + '</td><td class="t-mono">' + esc(e.tax || '—') + '</td><td>' + esc(e.country) + '</td>' +
        '<td>' + (e.active ? '<span class="badge badge-success">Active</span>' : '<span class="badge badge-neutral">Inactive</span>') + '</td><td class="num right">' + countBy('entityId', e.id) + '</td>' +
        '<td class="right"><span class="inline-actions"><button type="button" class="btn btn-ghost btn-icon btn-sm" data-act="editEntity" data-id="' + e.id + '" aria-label="Edit ' + esc(e.legalName) + '">' + icon('pencil') + '</button>' +
        (e.isDefault ? '<button type="button" class="btn btn-ghost btn-sm" data-act="unsetDefault" data-id="' + e.id + '">' + icon('star') + ' Remove default</button>' : e.active ? '<button type="button" class="btn btn-ghost btn-sm" data-act="setDefault" data-id="' + e.id + '">' + icon('star') + ' Set as default</button>' : '') +
        '<button type="button" class="btn btn-ghost btn-sm" data-act="toggleEntity" data-id="' + e.id + '">' + icon('power') + (e.active ? ' Deactivate' : ' Activate') + '</button>' +
        '<button type="button" class="btn btn-ghost btn-icon btn-sm" data-act="deleteEntity" data-id="' + e.id + '" aria-label="Delete ' + esc(e.legalName) + '">' + icon('trash') + '</button></span></td></tr>';
    }).join('');
    if (!rows) rows = '<tr><td colspan="8"><div class="empty" style="margin:1rem 0"><strong>No legal entities yet</strong><p class="muted" style="margin:0">The first one you add becomes the default for new contracts.</p></div></td></tr>';
    var html = alertBox('s10') + '<div class="dt"><div class="dt-head"><div class="dt-head-row"><h1 class="t-table-title">Our legal entities</h1><div class="dt-head-actions"><button type="button" class="btn btn-primary" data-act="newEntity">' + icon('plus') + ' New legal entity</button></div></div>' +
      '<div class="dt-toolbar"><div class="dt-toolbar-row"><div class="dt-search"><input class="input" type="search" placeholder="Search by name, or exact tax ID / registration number" aria-label="Search legal entities" readonly /></div></div></div></div>' +
      '<div class="scroll-x"><table class="table"><thead><tr><th>Legal name</th><th>Legal form</th><th>Registration no.</th><th>Tax ID</th><th>Country</th><th>Status</th><th class="right">Contracts</th><th class="right"><span style="position:absolute;width:1px;height:1px;overflow:hidden;clip:rect(0 0 0 0)">Actions</span></th></tr></thead><tbody>' + rows + '</tbody></table></div></div>';
    var del = state.entityDelete && entityById(state.entityDelete.id);
    if (del && !del.deleted) {
      var n = countBy('entityId', del.id);
      var ov = modal('led', 'Delete “' + del.legalName + '”?', null,
        (n ? '<div class="alert alert-warning">' + icon('warn') + '<div><b>' + n + ' contract' + (n === 1 ? ' uses' : 's use') + ' this legal entity.</b> They keep showing it, marked as deleted. Updating those contracts to another entity is your responsibility.</div></div>' : '<p style="margin:0">No contracts use this legal entity.</p>') +
        '<p style="margin:0">The entity can\'t be chosen for new contracts or in Details after it is deleted. You can undo right after.</p>',
        '<button type="button" class="btn btn-outline" data-act="entityDeleteCancel">Cancel</button><button type="button" class="btn btn-destructive" id="led-confirm" data-act="entityDeleteConfirm">' + icon('trash') + ' Delete legal entity</button>', 'entityDeleteConfirm', 'data-cancel="entityDeleteCancel"');
      return shell(Object.assign(base, { body: html, overlay: ov, scrim: 'modal', tall: true }));
    }
    return shell(Object.assign(base, { body: html }));
  }
  function renderS10form() {
    var ef = state.entityForm, en = ef.id ? entityById(ef.id) : null;
    var base = { screen: 's10f', url: en ? '/backend/config/clm/legal-entities/' + en.id : '/backend/config/clm/legal-entities/create', nav: 'entities', crumbs: [['Settings'], ['Module configs'], ['Our legal entities', 's10'], [en ? en.legalName : 'New']] };
    if (!can('clm.settings.manage')) return shell(Object.assign(base, { body: accessDenied('clm.settings.manage') }));
    if (ef.id && (!en || en.deleted)) { ef.id = null; en = null; }
    var firstOne = !liveEntities().length;
    var v = ef.values || (en ? Object.assign({}, en) : { legalName: '', legalForm: '', reg: '', tax: '', street: '', city: '', postal: '', country: 'PL', email: '', isDefault: firstOne, active: true });
    var e = ef.errors, isDef = en && en.isDefault;
    function inp(label, name, id, req, hint, extra) { return field(label, id, '<input class="input' + (e[name] ? ' input-invalid' : '') + '" id="' + id + '" name="' + name + '" value="' + esc(v[name] || '') + '" ' + (extra || '') + ' />', e[name], hint, req); }
    var html = '<div class="form-head"><div class="row"><a class="back-link" href="#s10" data-goto="s10">' + icon('chevron-left') + ' Legal entities</a><span class="title">' + (en ? 'Edit ' + esc(en.legalName) : 'New legal entity') + '</span></div></div>' +
      (ef.formError ? '<div class="alert alert-error" role="alert" title="' + esc(ef.formError.key) + '">' + icon('warn') + '<div>' + esc(ef.formError.msg) + '</div></div>' : '') +
      '<form data-form="entity" novalidate><div class="form-layout"><div class="form-col"><div class="form-group"><div class="title">Company</div><div class="form-grid form-grid-2">' +
      inp('Legal name', 'legalName', 'le-name', true, null, 'maxlength="300"') + inp('Legal form', 'legalForm', 'le-form', false, 'e.g. Sp. z o.o., GmbH, Ltd') +
      inp('Registration number', 'reg', 'le-reg', false, 'Stored normalized; searchable by exact value.') + inp('Tax ID', 'tax', 'le-tax', false, 'Stored normalized; searchable by exact value.') + '</div></div>' +
      '<div class="form-group"><div class="title">Address and contact</div><div class="form-grid form-grid-2">' + inp('Street', 'street', 'le-street') + inp('City', 'city', 'le-city') + inp('Postal code', 'postal', 'le-postal') +
      field('Country', 'le-country', sel('country', COUNTRIES, v.country, { id: 'le-country' })) + inp('Contact email', 'email', 'le-email', false, null, 'type="email"') + '</div></div></div>' +
      '<div class="form-col"><div class="form-group"><div class="title">Use</div>' +
      switchHtml('isDefault', v.isDefault, 'Default for new contracts', !en && firstOne, isDef ? 'This is the default. Turn this off to have no default: new contracts then start without a legal entity.' : firstOne ? 'The first legal entity is always the default.' : 'Turning this on makes this entity the default and removes the flag from the current one.') +
      switchHtml('active', v.active, 'Active', false, 'Inactive entities stay on existing contracts but can\'t be chosen again.') + '</div></div></div>' +
      '<div class="form-foot mt-2"><div class="actions">' + (en ? '<button type="button" class="btn btn-destructive-outline" data-act="deleteEntity" data-id="' + en.id + '">' + icon('trash') + ' Delete</button>' : '') + '<button type="button" class="btn btn-outline" data-act="cancelEntity">Cancel</button><button type="submit" class="btn btn-primary">' + icon('save') + ' Save</button></div></div></form>';
    return shell(Object.assign(base, { body: html }));
  }

  /* ── screen 11: shared counterparty profiles ─────────────── */
  function beginProfile(p) {
    state.profileDraft = JSON.parse(JSON.stringify(p));
    state.profileError = '';
    state.duplicate = '';
  }
  function readProfile(v) {
    var p = state.profileDraft;
    p.name = v.name.trim();
    p.address = v.address.trim();
    p.email = v.email.trim();
    p.screened = !!v.screened;
    p.screeningValidUntil = p.screened ? v.until || null : null;
    Object.keys(CRM).forEach(function (k) { if (can(CRM[k].feature) && ('crm_' + k) in v) p.crm[k] = v['crm_' + k] || null; });
    p.contacts = p.contacts.map(function (_, i) {
      return { name: v['name' + i].trim(), email: v['email' + i].trim(), isRepresentative: !!v['rep' + i] };
    });
  }
  function saveProfile(form) {
    if (!can('clm.counterparties.manage') || !can('clm.counterparties.view')) return;
    var v = collect(form), p = state.profileDraft;
    readProfile(v);
    var duplicate = !p.id && state.profiles.find(function (other) {
      return other.name.toLowerCase() === p.name.toLowerCase() ||
        (p.email && other.email.toLowerCase() === p.email.toLowerCase());
    });
    state.profileError = '';
    if (!p.name || p.contacts.some(function (c) { return !c.name; })) state.profileError = 'Enter the organization and all contact names.';
    else if (p.screened && !p.screeningValidUntil) state.profileError = 'Choose a screening validity date.';
    else if (duplicate && (!v.confirmDistinct || state.duplicate !== duplicate.id)) {
      state.duplicate = duplicate.id;
      state.profileError = 'Possible duplicate: ' + duplicate.name + ' · ' + duplicate.email + '. Check the existing profile before creating another.';
    }
    if (state.profileError) { renderAll(); return; }
    var previous = profileById(p.id);
    var changes = previous ? ['name', 'address', 'email', 'contacts', 'screened', 'screeningValidUntil', 'crm'].filter(function (key) {
      return JSON.stringify(p[key]) !== JSON.stringify(previous[key]);
    }) : [];
    if (!previous || changes.length) {
      p.history.unshift(nowStamp() + ' · ' + owner(me()).name + ' · ' +
        (previous ? 'Updated ' + changes.join(', ') : 'Created profile') + ' · ' + screening(p));
    }
    if (previous) Object.assign(previous, p);
    else { p.id = 'cp' + (state.profiles.length + 1); state.profiles.push(p); }
    state.profileId = p.id;
    state.profileDraft = null;
    state.profileArchived = false;
    setToast('s11', 'Profile saved.');
    renderAll();
  }
  function crmLinkHtml(kind, id) {
    if (!id) return '<span class="muted">Not linked</span>';
    if (!can(CRM[kind].feature)) return '<span class="muted" title="No ' + CRM[kind].feature + '">Linked ' + CRM[kind].label.toLowerCase() + '</span> <span class="badge badge-neutral">No access</span>';
    var name = crmName(kind, id);
    return name ? '<a class="link" href="#s11" title="/backend/customers/' + CRM[kind].path + '/' + id + ' (host CRM, not part of this prototype)">' + esc(name) + '</a>' : '<span class="muted">Deleted</span>';
  }
  function crmLinksView(p) {
    return '<div class="form-group" data-crm-links><div class="title">CRM links</div><dl class="stack-2" style="margin:0">' + Object.keys(CRM).map(function (k) {
      return '<div class="row"><dt style="min-width:6rem" class="muted">' + CRM[k].label + '</dt><dd style="margin:0" data-crm="' + k + '">' + crmLinkHtml(k, p.crm[k]) + '</dd></div>';
    }).join('') + '</dl><p class="t-hint" style="margin:0">Optional. Contracts link to this profile only, never to CRM records.</p></div>';
  }
  function crmFormGroup(p) {
    return '<div class="form-group" data-crm-form><div class="title">CRM links (optional)</div><div class="form-grid form-grid-2">' + Object.keys(CRM).map(function (k) {
      var c = CRM[k];
      if (!can(c.feature)) return field(c.label, 'cp-crm-' + k, '<div class="row" style="min-height:2.25rem;align-items:center">' + crmLinkHtml(k, p.crm[k]) + '</div>', null, p.crm[k] ? 'Kept unchanged; you cannot view CRM ' + c.path + '.' : 'You cannot view CRM ' + c.path + '.');
      return field(c.label, 'cp-crm-' + k, sel('crm_' + k, [['', 'Not linked']].concat(c.items), p.crm[k], { id: 'cp-crm-' + k }));
    }).join('') + '</div><p class="t-hint" style="margin:0">Existing records from the CRM module. Each link is optional.</p></div>';
  }
  function profileForm(p) {
    function input(label, key, value, type, required) {
      return field(label, 'cp-' + key, '<input class="input" type="' + type + '" id="cp-' + key +
        '" name="' + key + '"' + (key === 'name' ? ' maxlength="300"' : '') + ' value="' + esc(value) + '"' + (required ? ' required' : '') + ' />', null, null, required);
    }
    var contacts = p.contacts.map(function (c, i) {
      return '<div class="form-grid form-grid-2">' + input('Contact name', 'name' + i, c.name, 'text', true) +
        input('Contact email', 'email' + i, c.email, 'email') +
        '<label><input type="checkbox" name="rep' + i + '"' + (c.isRepresentative ? ' checked' : '') + '> Negotiation representative</label>' +
        '<button class="btn btn-outline" type="button" data-act="removeContact" data-index="' + i + '">Remove contact</button></div>';
    }).join('');
    return '<form class="stack-4" data-form="profile"><h2>' + (p.id ? 'Edit' : 'New') + ' counterparty</h2>' +
      '<div class="form-group"><div class="form-grid form-grid-2">' + input('Organization', 'name', p.name, 'text', true) +
      input('Email', 'email', p.email, 'email') + input('Address', 'address', p.address, 'text') +
      field('Screening', 'profile-screened', '<label class="row" style="min-height:2.25rem;align-items:center;cursor:pointer"><input type="checkbox" id="profile-screened" name="screened"' + (p.screened ? ' checked' : '') + '> Screened</label>') +
      (p.screened ? input('Valid through', 'until', p.screeningValidUntil, 'date', true) : '') + '</div></div>' +
      '<div class="form-group"><div class="title">Contacts</div>' + contacts +
      '<button class="btn btn-outline" type="button" data-act="addContact">Add contact</button></div>' + crmFormGroup(p) +
      (state.profileError ? '<div class="alert alert-error" role="alert">' + esc(state.profileError) + '</div>' : '') +
      (state.duplicate ? '<label><input type="checkbox" name="confirmDistinct"> This is a different organization</label>' : '') +
      '<div class="row"><button class="btn btn-primary" type="submit">Save profile</button>' +
      '<button class="btn btn-outline" type="button" data-act="cancelProfile">Cancel</button></div></form>';
  }
  function profileContracts(p) {
    var linked = liveRecords().filter(function (r) { return !isAmend(r) && r.counterpartyId === p.id; });
    var archived = state.profileArchived;
    function tab(label, flag) {
      return '<button type="button" role="tab" data-act="profileTab" data-view="' + (flag ? 'archived' : 'active') +
        '" aria-selected="' + (archived === flag) + '">' + label + ' (' +
        linked.filter(function (r) { return r.archived === flag; }).length + ')</button>';
    }
    var groups = [['all', 'All'], ['prep', 'In preparation'], ['force', 'In force'], ['ended', 'Ended']];
    var segments = groups.map(function (g) {
      return '<button type="button" class="btn btn-outline btn-sm" data-act="profileSeg" data-v="' + g[0] + '" aria-pressed="' + (state.profileSeg === g[0]) + '">' + g[1] + '</button>';
    }).join('');
    var rows = linked.filter(function (r) {
      return r.archived === archived && (state.profileSeg === 'all' || PROFILE_GROUPS[state.profileSeg].indexOf(r.state) >= 0);
    }).map(function (r) {
      return '<a class="link" href="#s4" data-goto="s4" data-act="openRecord" data-id="' + r.id + '">' +
        esc(r.number + ' · ' + r.title) + '</a> ' + stateBadge(r) + pendingChip(r) + p3Chips(r, true);
    }).join('');
    return noEntityBanner() + '<div class="form-group"><div class="tabs" role="tablist">' + tab('Contracts', false) + tab('Archived Contracts', true) +
      '</div><div class="row">' + segments + '</div>' + (rows || '<p class="muted">No contracts in this view.</p>') +
      '<div class="row"><a class="btn btn-outline" href="#s1" data-goto="s1" data-act="viewAll">View all</a>' +
      newContractBtn('s11', 'profileNew') + '</div></div>';
  }
  function renderS11() {
    var base = { screen: 's11', url: '/backend/clm/counterparties', nav: 'profiles', crumbs: [['Counterparties']] };
    if (!can('clm.counterparties.view')) return shell(Object.assign(base, { body: accessDenied('clm.counterparties.view') }));
    if (state.profileDraft) return shell(Object.assign(base, { body: profileForm(state.profileDraft) }));
    var p = profileById(state.profileId);
    var contacts = p.contacts.map(function (c) {
      return '<div><strong>' + esc(c.name) + '</strong> ' + (c.isRepresentative ? '<span class="badge badge-neutral">Representative</span>' : '') +
        '<div class="muted">' + esc(c.email) + '</div></div>';
    }).join('');
    base.body = '<div class="stack-4"><div class="row">' +
      '<label for="profile-select">Counterparty</label>' + sel('profile', profileOptions('').slice(1), p.id, { id: 'profile-select' }) +
      (can('clm.counterparties.manage') ? '<button class="btn btn-outline" data-act="editProfile">Edit profile</button>' +
        '<button class="btn btn-primary" data-act="newProfile">New counterparty</button>' : '') +
      '</div><div class="form-grid form-grid-2"><div class="form-group"><div class="title">' + esc(p.name) + '</div>' +
      '<div>' + esc(p.address || 'No address') + '</div><div>' + esc(p.email || 'No email') + '</div>' +
      '<div><strong>Screening</strong> · ' + esc(screening(p)) + '</div></div>' +
      '<div class="form-group"><div class="title">Contacts</div>' + (contacts || 'No contacts yet') +
      '<p class="t-hint">Representatives negotiate by email. Signers are selected separately.</p></div></div>' + crmLinksView(p) +
      (can('clm.view') ? profileContracts(p) : '') +
      '<details><summary>Profile history</summary>' + (p.history.map(function (h) { return '<p>' + esc(h) + '</p>'; }).join('') || 'No changes yet.') +
      '</details></div>';
    return shell(base);
  }

  /* ── screen 12: global contract search, post-MVP note (C-4) ─ */
  function renderS12() {
    return '<div class="frame-bar"><div class="frame-dots"><i></i><i></i><i></i></div><span class="frame-url">prototype · post-MVP note (not product UI)</span></div>' +
      '<div style="padding:1.5rem" class="stack-4"><div class="alert alert-info">' + icon('info') + '<div><div class="alert-title">Global contract search is post-MVP</div><div>Phase 1 has only a policy-only <code class="t-mono">search.ts</code> entry for contracts (<code class="t-mono">enabled: false</code>), so the host global search returns no contract hits, for superadmins too. Users find contracts with the Contracts list search (number, title, description words) and from the Counterparty Profile.</div></div></div>' +
      '<div class="row wrap">' + oos('Global contract search', 'post-MVP') + '<a class="link" href="#s1" data-goto="s1">Go to the Contracts list search</a><a class="link" href="#s14" data-goto="s14">See the phase boundary</a></div></div>';
  }

  /* ── screen 13: role panel (prototype only) ──────────────── */
  function renderS13() {
    var caps = [
      ['Contracts in sidebar, list, workspace', 'clm.view'], ['Create, edit, hand over, upload documents', 'clm.manage'], ['Review, send for signature, close, cancel', 'clm.manage'], ['Record a signature; edit counterparty and legal entity after signature', 'clm.sign'], ['Start amendments, confirm extensions, copy a contract', 'clm.manage'], ['Correct data, void an applied amendment, replace a signed version', 'clm.correct'], ['Delete a contract', 'clm.delete'], ['Settings: record types, legal entities', 'clm.settings.manage'],
      ['Read and select profiles', 'clm.counterparties.view'], ['Maintain profiles (also requires view)', 'clm.counterparties.manage']
    ];
    var keys = Object.keys(ROLES);
    var head = '<tr><th>Capability (feature)</th>' + keys.map(function (k) { return '<th' + (k === state.role ? ' aria-current="true" style="background:var(--accent)"' : '') + '>' + esc(ROLES[k].label) + '</th>'; }).join('') + '</tr>';
    var rows = caps.map(function (c) {
      return '<tr><td>' + esc(c[0]) + ' <span class="t-mono t-hint">' + esc(c[1]) + '</span></td>' + keys.map(function (k) { return '<td' + (k === state.role ? ' style="background:var(--accent)"' : '') + '>' + (can(c[1], k) ? '<span class="yes">Yes</span>' : '<span class="no">No</span>') + '</td>'; }).join('') + '</tr>';
    }).join('');
    var radios = keys.map(function (k) {
      return '<label class="row" style="cursor:pointer"><input type="radio" name="role13" value="' + k + '" data-act="setRole" data-role="' + k + '"' + (k === state.role ? ' checked' : '') + ' /> <span><b>' + esc(ROLES[k].label) + '</b> — ' + esc(owner(ROLES[k].user).name) + '<br /><span class="t-hint">' + esc(ROLES[k].desc) + '</span></span></label>';
    }).join('');
    return '<div class="frame-bar"><div class="frame-dots"><i></i><i></i><i></i></div><span class="frame-url">prototype · test state (not product UI)</span></div>' +
      '<div style="padding:1.5rem" class="stack-4"><div class="alert alert-warning">' + icon('warn') + '<div><div class="alert-title">Test state</div><div>This panel exists only in the prototype to review role variants. It is not a screen of the product.</div></div></div>' +
      '<div class="alert alert-info" data-roles-note>' + icon('info') + '<div><div class="alert-title">Roles are Open Mercato roles, not a CLM list</div><div>CLM ships the features in this table and seeds two roles: Admin and Employee. A customer defines further roles or groups (for example Counterparty Data Team or No profile view) in Settings → Roles, ticks the CLM features for each, limits each role to chosen organizations, and adds users to roles. Users can also get personal additions. Nothing in CLM changes for a new role.</div></div></div>' +
      '<div class="split split-side"><div class="card"><div class="card-head"><h2 class="t-card-title">What each role can do</h2></div><div class="scroll-x"><table class="table matrix"><thead>' + head + '</thead><tbody>' + rows + '</tbody></table></div></div>' +
      '<div class="card card-pad stack-3"><h2 class="t-card-title">Signed-in role</h2><fieldset style="border:0;padding:0;margin:0" class="stack-3"><legend class="sr-only" style="position:absolute;width:1px;height:1px;overflow:hidden;clip:rect(0 0 0 0)">Role</legend>' + radios + '</fieldset>' +
      '<button type="button" class="btn btn-outline btn-sm" data-act="reset">' + icon('refresh') + ' Reset fixtures and role</button></div></div></div>';
  }

  /* ── screen 14: boundary ─────────────────────────────────── */
  function renderS14() {
    var included = [
      ['Import as draft or signed, then confirm metadata', 'Phase 4', 'Import batch and Needs review', 's31'],
      ['Search profile names and version text (list search only)', 'Phase 4', 'Contracts list', 's1'],
      ['Text extraction per version, backfill of earlier versions, retry', 'Phase 4', 'Versions drawer; toolbar test state', 's16'],
      ['Contract State (eight states) and the transition table; actions from allowedActions', 'Phase 2', 'Workspace header, list and profile state column, state filters', 's4'],
      ['Contract Package: order, primary document, signature status, freeze while out for signature', 'Phase 2', 'Contract Package tab', 's18'],
      ['Send for signature with the completeness guard', 'Phase 2', '"Send for signature" in the header (In review)', 's19'],
      ['Manual signature with a signed copy and a frozen party snapshot', 'Phase 2', '"Record signature" in the header or the legacy banner; Versions drawer', 's20'],
      ['Close and cancel, with Undo', 'Phase 2', 'Header actions', 's21'],
      ['Daily date job (awaiting effective date, active, expired) and "State update pending"', 'Phase 2', 'Test state: Today', 's23'],
      ['Phase 1 records flagged "Not reviewed" with Mark as reviewed', 'Phase 2', 'Legacy banner; "Not reviewed" list filter', 's4'],
      ['Amendments (change, termination, extension) with their own lifecycle and the Amendments tab', 'Phase 3', 'Amendments tab; "Start amendment" in the header', 's24'],
      ['Apply on the Effective date by the daily job, terminations first, parent_not_accepting, the Terminated state', 'Phase 3', 'Test state: Today', 's23'],
      ['Edit locks on signed terms (amendmentRequired) replacing the C9 signer edit', 'Phase 3', 'Details of a signed contract', 's4'],
      ['Data Correction', 'Phase 3', '"Correct data" in the header (Admin)', 's27'],
      ['Void of an applied amendment', 'Phase 3', '"Void" on an applied amendment', 's28'],
      ['Document correction (Replace version)', 'Phase 3', 'Versions drawer of a signed document', 's29'],
      ['Copy Record', 'Phase 3', '"Copy" in the header', 's30']
    ].map(function (r) { return '<tr><td>' + esc(r[0]) + '</td><td><span class="badge badge-success">' + esc(r[1]) + '</span></td><td>' + esc(r[2]) + '</td><td><a class="link" href="#' + r[3] + '" data-goto="' + r[3] + '">Open screen</a></td></tr>'; }).join('');
    var rows = [
      ['Per-type configuration of amendable fields (G2 names the four commercial terms for now)', 'Later spec', 'Amendment Details', 's4'],
      ['Global contract search (contract, profile-name or text hits in the host search, enabling the search.ts entries)', 'Post-MVP', 'Topbar search; until then the Contracts list search', 's12'],
      ['Fulltext or vector search of contract text, search beyond the first 20,000 characters, excerpts, AI metadata extraction', 'Later spec', 'Not drawn', null],
      ['Profile attachments, configurable fields, hierarchies, questionnaires and screening tasks', 'Later', 'Counterparty Profile', 's11'],
      ['Templates and editor, placeholders from profiles', 'Later spec (5)', '"From template" on the create form', 's3'],
      ['E-signature (DocuSign), approvals, renewal reminders, obligations, Contract Request, purchase contracts, per-type fields', 'Later specs (6, 8 to 11)', 'Not drawn', null]
    ].map(function (r) { return '<tr><td>' + esc(r[0]) + '</td><td><span class="badge badge-neutral">' + esc(r[1]) + '</span></td><td>' + esc(r[2]) + '</td><td>' + (r[3] ? '<a class="link" href="#' + r[3] + '" data-goto="' + r[3] + '">See marker</a>' : '<span class="muted">—</span>') + '</td></tr>'; }).join('');
    return '<div class="frame-bar"><div class="frame-dots"><i></i><i></i><i></i></div><span class="frame-url">prototype · phase boundary (not product UI)</span></div>' +
      '<div style="padding:1.5rem" class="stack-4"><div class="alert alert-info">' + icon('info') + '<div><div class="alert-title">Phases 1 and 2: store contracts, run their lifecycle up to signature and expiry</div><div>Phase 2 adds states, the Contract Package and manual signature. Phase 1 records arrive as Draft and "Not reviewed"; a version note such as “executed copy” is not evidence of signature until someone records it. Amendments, corrections and termination come in phase 3.</div></div></div>' +
      '<div class="card" data-boundary="included"><div class="card-head"><h2 class="t-card-title">Included in this prototype since phase 2</h2></div><div class="scroll-x"><table class="table"><thead><tr><th>Capability</th><th>Phase</th><th>Where users look</th><th></th></tr></thead><tbody>' + included + '</tbody></table></div></div>' +
      '<div class="card" data-boundary="outside"><div class="card-head"><h2 class="t-card-title">Outside this prototype</h2><span class="t-hint">Markers look like ' + oos('Example', 'phase N') + '</span></div><div class="scroll-x"><table class="table"><thead><tr><th>Capability</th><th>Arrives in</th><th>Where users would look</th><th></th></tr></thead><tbody>' + rows + '</tbody></table></div></div></div>';
  }

  /* ── screen 23: Today and the daily job (prototype only) ─── */
  function renderS23() {
    var waiting = liveRecords().filter(function (a) { return isAmend(a) && a.state === 'awaiting_effective_date'; }).sort(function (x, y) { return x.effective < y.effective ? -1 : 1; });
    var due = dueAmendments().map(function (a) { return a.id; });
    var arows = waiting.map(function (a) {
      var p = parentOf(a);
      return '<tr data-wait-row="' + a.id + '"><td class="t-mono">' + a.number + '</td><td>' + esc(amendKindLabel(a)) + ' of <span class="t-mono">' + esc(p ? p.number : '—') + '</span></td><td>' + fmtDate(a.effective) + '</td><td>' + (due.indexOf(a.id) >= 0 ? '<span class="badge badge-info" data-due>Due: order ' + (due.indexOf(a.id) + 1) + '</span>' : '<span class="muted">Not yet</span>') + '</td><td>' + (p && applyFailed(p) && due.indexOf(a.id) >= 0 && a.effective < state.today ? '<span class="badge badge-error">Amendment could not be applied</span>' : '<span class="muted">No</span>') + '</td></tr>';
    }).join('') || '<tr><td colspan="5" class="muted">No signed amendment is waiting.</td></tr>';
    var rows = liveMains().map(function (r) {
      var dated = MAIN_DATED.indexOf(r.state) >= 0;
      return '<tr data-job-row="' + r.id + '"><td class="t-mono">' + r.number + '</td><td>' + stateBadge(r) + archivedBadge(r) + '</td><td>' + fmtDate(r.effective) + '</td><td>' + fmtDate(r.expiration) + '</td><td>' + (dated ? '<span class="badge badge-' + STATE_TONE[dateState(r)] + '">' + esc(stateLabel(dateState(r))) + '</span>' : '<span class="muted">Not date-driven</span>') + '</td><td>' + (syncPending(r) ? pendingChip(r) : '<span class="muted">No</span>') + '</td></tr>';
    }).join('');
    return '<div class="frame-bar"><div class="frame-dots"><i></i><i></i><i></i></div><span class="frame-url">prototype · test state (not product UI)</span></div>' +
      '<div style="padding:1.5rem" class="stack-4"><div class="alert alert-warning">' + icon('warn') + '<div><div class="alert-title">Test state</div><div>Today is <b class="num" data-today-label>' + esc(state.today) + '</b> (UTC). Change it in the toolbar or on this screen. The product runs the job daily at 00:15 UTC per organization (queue <code class="t-mono">clm-state-sweep</code>); here it runs when Today changes, unless "Hold the daily job" is on.</div></div></div>' +
      (state.jobLog ? '<div class="alert alert-info" role="status" data-job-log>' + icon('calendar') + '<div>' + esc(state.jobLog) + '</div></div>' : '') +
      '<div class="card" data-wait-table><div class="card-head"><h2 class="t-card-title">1. Signed amendments waiting for their Effective date</h2><span class="t-hint">Applied first: oldest date first, terminations before changes and extensions on the same date</span></div><div class="scroll-x"><table class="table"><thead><tr><th>Amendment</th><th>Of</th><th>Effective</th><th>Due today</th><th>Apply failed</th></tr></thead><tbody>' + arows + '</tbody></table></div></div>' +
      '<div class="card"><div class="card-head"><h2 class="t-card-title">2. Stored state and the state the dates give today</h2><button type="button" class="btn btn-outline btn-sm" data-act="runJob">' + icon('refresh') + ' Run daily job now</button></div><div class="scroll-x"><table class="table"><thead><tr><th>Contract</th><th>Stored state</th><th>Effective</th><th>Expiration</th><th>By dates today</th><th>State update pending</th></tr></thead><tbody>' + rows + '</tbody></table></div></div>' +
      '<p class="t-hint" style="margin:0">Only Awaiting effective date, Active, Expired and Terminated move with dates; a Termination date on or before Today gives Terminated. Archived contracts and amendments of archived contracts move too (C17, G16). Draft, review, signature, Closed and Cancelled never move on their own; expiry never closes a contract. An amendment the contract no longer accepts is cancelled by the system (<code class="t-mono">parent_not_accepting</code>).</p></div>';
  }

  /* ── phase 3: amendments, corrections, copy (spec 3) ─────── */
  function numOf(v) { return v == null || v === '' ? null : Number(v); }
  function moneyEq(a1, c1, a2, c2) { return numOf(a1) === numOf(a2) && (numOf(a1) == null || c1 === c2); }
  function noticeText(v, u) { return v != null && v !== '' ? v + ' ' + u : 'none'; }
  var PARTY_KEYS = ['typeId', 'entityId', 'counterpartyId'];
  function partySnapshot(r) { return { typeId: r.typeId, entityId: r.entityId, counterpartyId: r.counterpartyId }; }
  function propagateParties(p, before) {
    if (isAmend(p)) return [];
    var now = partySnapshot(p);
    var changed = PARTY_KEYS.filter(function (k) { return (before[k] || null) !== (now[k] || null); });
    if (!changed.length) return [];
    var out = [];
    openAmendments(p).filter(function (a) { return a.state === 'draft' || a.state === 'in_review'; }).forEach(function (a) {
      changed.forEach(function (k) { a[k] = now[k] || null; });
      bump(a);
      addHistory(a.id, 'updated', 'took the change from ' + p.number, changed.filter(function (k) { return k !== 'counterpartyId'; }).map(function (k) { return ({ typeId: 'Record type', entityId: 'Our legal entity' })[k] + ': changed'; }), null, { source: p.id, profileChange: profileChangeOpt(before.counterpartyId, now.counterpartyId) });
      out.push(a.number);
    });
    return out;
  }
  function rebaseChanges(p, before) {
    var out = [];
    openAmendments(p).filter(function (a) { return a.kind === 'change' && (a.state === 'draft' || a.state === 'in_review') && a.base; }).forEach(function (a) {
      var b = a.base, touched = false;
      if (!moneyEq(before.amount, before.currency, p.amount, p.currency)) { if (moneyEq(a.amount, a.currency, b.amount, b.currency)) { a.amount = p.amount; a.currency = p.currency; } b.amount = p.amount; b.currency = p.currency; touched = true; }
      if ((before.expiration || '') !== (p.expiration || '')) { if ((a.expiration || '') === (b.expiration || '')) a.expiration = p.expiration; b.expiration = p.expiration; touched = true; }
      if (noticeText(before.noticeValue, before.noticeUnit) !== noticeText(p.noticeValue, p.noticeUnit)) { if (noticeText(a.noticeValue, a.noticeUnit) === noticeText(b.noticeValue, b.noticeUnit)) { a.noticeValue = p.noticeValue; a.noticeUnit = p.noticeUnit; } b.noticeValue = p.noticeValue; b.noticeUnit = p.noticeUnit; touched = true; }
      if (touched) { bump(a); addHistory(a.id, 'updated', 'updated the baseline from a correction of ' + p.number, ['Baseline: value ' + moneyText(b.amount, b.currency) + ', expiration ' + (b.expiration || 'none') + ', notice ' + noticeText(b.noticeValue, b.noticeUnit)], null, { source: p.id }); out.push(a.number); }
    });
    return out;
  }
  function showAmendTab(r) { return !!r && !isAmend(r) && (isSigned(r) || amendmentsOf(r).length > 0); }
  function g3Conflict(p, kind, exceptId, signed) {
    var open = openAmendments(p).filter(function (a) { return a.id !== exceptId; });
    return (signed ? null : open.find(function (a) { return UNSIGNED.indexOf(a.state) >= 0; })) ||
      open.find(function (a) { return kind === 'termination' ? a.kind === 'termination' : a.kind !== 'termination'; }) || null;
  }
  function inProgressMsg(c) {
    return UNSIGNED.indexOf(c.state) >= 0 ? c.number + ' (' + amendKindLabel(c).toLowerCase() + ', ' + stateLabel(c.state) + ') is still being negotiated. A contract has one unsigned amendment at a time: finish or cancel it first.' :
      c.number + ' is already an open ' + (c.kind === 'termination' ? 'termination' : 'change or extension') + ' of this contract (' + stateLabel(c.state) + ').';
  }
  function createRefusal(p, kind) {
    if (!can('clm.manage')) return refuse('', 403, 'You need clm.manage to start an amendment.');
    if (!p || p.deleted) return refuse('', 404, 'This contract no longer exists.');
    if (!archivedChain(p) && p.needsReview) return refuse('reviewRequired', 409, 'Confirm the import before starting an amendment.');
    if (archivedChain(p)) return refuse('recordArchived', 409, 'This contract is archived. Unarchive it to start an amendment.');
    if (isAmend(p)) return refuse('amendmentNotAllowed', 409, 'An amendment cannot be amended. Start the new amendment on ' + ((parentOf(p) || {}).number || 'the contract') + '.');
    if (AMEND_ACCEPT[kind].indexOf(p.state) < 0) return refuse('amendmentNotAllowed', 409, kind === 'termination' && p.state === 'expired' ? 'An expired contract cannot be terminated.' : (kind === 'termination' ? 'A termination' : 'An amendment') + ' starts on a signed contract that is ' + AMEND_ACCEPT[kind].map(stateLabel).join(', ').replace(/, ([^,]*)$/, ' or $1') + '. This contract is ' + stateLabel(p.state) + (p.legacy ? ' and not reviewed' : '') + '.');
    if (kind === 'extension' && !p.expiration) return refuse('extensionNotApplicable', 409, 'This contract has no Expiration date, so there is nothing to extend.');
    var c = g3Conflict(p, kind);
    if (c) return Object.assign(refuse('amendmentInProgress', 409, inProgressMsg(c)), { openId: c.id });
    return null;
  }
  function correctable(r) { return isAmend(r) ? (r.state === 'awaiting_effective_date' || r.state === 'applied') : isSigned(r); }
  function p3Allowed(r) {
    var out = {};
    if (!r || r.deleted) return out;
    if (!isAmend(r) && can('clm.manage')) out.copy = true;
    if (archivedChain(r)) return out;
    if (!isAmend(r)) [['change', 'create_amendment'], ['termination', 'create_termination'], ['extension', 'create_extension']].forEach(function (k) { if (!createRefusal(r, k[0])) out[k[1]] = true; });
    if (can('clm.correct') && correctable(r)) out.correct = true;
    if (can('clm.correct') && isAmend(r) && r.state === 'applied' && !r.voided) out['void'] = true;
    return out;
  }
  function p3HeaderHtml(r) {
    var al = p3Allowed(r), out = '';
    var first = al.create_amendment ? 'change' : al.create_termination ? 'termination' : al.create_extension ? 'extension' : null;
    if (first) out += '<a class="btn btn-outline" href="#s25" data-goto="s25" data-act="openStartAmend" data-kind="' + first + '" data-p3="create">' + icon('plus') + ' Start amendment</a>';
    if (al.correct) out += '<a class="btn btn-outline" href="#s27" data-goto="s27" data-act="openCorrect" data-p3="correct">' + icon('pencil') + ' Correct data</a>';
    if (al['void']) out += '<a class="btn btn-destructive-outline" href="#s28" data-goto="s28" data-act="openVoid" data-p3="void">' + icon('ban') + ' Void</a>';
    if (al.copy) out += '<a class="btn btn-outline" href="#s30" data-goto="s30" data-act="openCopy" data-p3="copy">' + icon('files') + ' Copy</a>';
    return out;
  }
  function p3Chips(r, withOpen) {
    var out = '';
    if (!r) return out;
    if (!isAmend(r)) {
      if (inAmendment(r)) out += ' <a class="badge badge-info" href="#s24" data-goto="s24"' + (withOpen ? ' data-act="openRecord" data-id="' + r.id + '"' : '') + ' data-chip="in-amendment" title="Open amendments: ' + esc(openAmendments(r).map(function (a) { return a.number; }).join(', ')) + '">In amendment</a>';
      var wt = waitingTermination(r);
      if (wt) out += ' <span class="badge badge-info" data-chip="terminates">Terminates on <span class="num">' + esc(wt.effective) + '</span></span>';
      if (applyFailed(r)) out += ' <span class="badge badge-error" data-chip="apply-failed" tabindex="0" role="note" title="A signed amendment is past its Effective date and was not applied. The daily job retries at its next run; the error was reported.">Amendment could not be applied</span>';
    } else if (r.voided) out += ' <span class="badge badge-neutral" data-chip="voided" title="' + esc('Voided: ' + r.voided.reason) + '">Voided</span>';
    return out;
  }
  function changesHtml(list, empty) {
    if (!list || !list.length) return '<span class="muted">' + esc(empty || 'No changes yet') + '</span>';
    return '<ul class="tl-lines" data-changes style="margin:0">' + list.map(function (c) { return '<li data-change="' + esc(c.field) + '">' + esc(c.label) + ': ' + esc(c.from) + ' → ' + esc(c.to) + '</li>'; }).join('') + '</ul>';
  }
  function proposedChanges(a) {
    if (a.state === 'applied' && a.appliedChanges) return a.appliedChanges;
    var p = parentOf(a);
    if (a.kind === 'termination') return [{ field: 'terminationDate', label: 'Termination date', from: (p && p.terminationDate) || 'none', to: a.effective || 'not set' }];
    if (a.kind === 'extension') return [{ field: 'expiration', label: 'Expiration date', from: (p && p.expiration) || 'none', to: a.expiration || 'not set' }];
    var b = a.base || {}, out = [];
    if (!moneyEq(a.amount, a.currency, b.amount, b.currency)) out.push({ field: 'value', label: 'Value', from: moneyText(b.amount, b.currency), to: moneyText(a.amount, a.currency) });
    if ((a.expiration || '') !== (b.expiration || '')) out.push({ field: 'expiration', label: 'Expiration date', from: b.expiration || 'none', to: a.expiration || 'none' });
    if (noticeText(a.noticeValue, a.noticeUnit) !== noticeText(b.noticeValue, b.noticeUnit)) out.push({ field: 'notice', label: 'Notice period', from: noticeText(b.noticeValue, b.noticeUnit), to: noticeText(a.noticeValue, a.noticeUnit) });
    return out;
  }
  function amendBanner(r) {
    if (!isAmend(r)) return '';
    var p = parentOf(r), pn = p ? p.number : '—';
    var link = p ? '<a class="link" href="#s4" data-goto="s4" data-act="openRecord" data-id="' + p.id + '" data-parent-link>' + esc(pn) + ' · ' + esc(p.title) + '</a>' : '';
    var out = '';
    if (p && p.archived) out += '<div class="alert alert-info" role="status" data-banner="parent-archived">' + icon('archive') + '<div class="grow"><div class="alert-title">The parent contract is archived: unarchive it to work on this amendment</div><div>' + link + '</div>' +
      (can('clm.manage') ? '<div class="row mt-2"><button type="button" class="btn btn-outline btn-sm" data-act="unarchiveRecord" data-id="' + p.id + '">' + icon('archive') + ' Unarchive ' + esc(pn) + '</button></div>' : '') + '</div></div>';
    var body;
    if (r.state === 'applied') body = '<div data-applied>Applied to ' + esc(pn) + ' on <span class="num">' + esc((r.appliedAt || '').slice(0, 10)) + '</span>.</div>' + changesHtml(r.appliedChanges);
    else if (r.state === 'cancelled' && r.cancelReason === 'parent_not_accepting') body = '<div data-not-applied>Not applied: ' + esc(pn) + ' no longer accepts this change. The system cancelled it on its Effective date.</div>';
    else if (r.state === 'awaiting_effective_date') body = '<div>Signed. It changes ' + esc(pn) + ' on <span class="num">' + esc(r.effective) + '</span>.</div>' + changesHtml(proposedChanges(r));
    else body = '<div>Counterparty, our legal entity and record type come from ' + esc(pn) + '. ' + (r.kind === 'extension' ? 'Confirm the extension when the option is exercised; nothing is signed.' : 'Review and sign it like a contract; it changes ' + esc(pn) + ' on its Effective date.') + '</div>';
    out += '<div class="alert ' + (r.voided ? 'alert-warning' : 'alert-info') + '" role="status" data-banner="amendment">' + icon(r.voided ? 'ban' : 'info') + '<div class="grow"><div class="alert-title">' + esc(AMEND_TITLE[r.kind] + ' ' + pn) + '</div><div>' + link + '</div>' + body +
      (r.voided ? '<div class="mt-2" data-voided-reason><b>Voided</b> by ' + esc(owner(r.voided.by).name) + ' on <span class="num">' + esc(r.voided.at) + '</span>: ' + esc(r.voided.reason) + ' The changes stay on ' + esc(pn) + '; a Data Correction fixes the contract.</div>' : '') + '</div></div>';
    return out;
  }
  function amendLock(r) {
    if (archivedChain(r)) return { all: true, terms: true, key: 'recordArchived' };
    if (r.state === 'cancelled') return { all: true, terms: true, key: 'recordReadOnly' };
    if (r.state === 'applied') return { terms: true, key: 'recordReadOnly' };
    if (r.state === 'awaiting_effective_date') return { terms: true, key: 'amendmentSigned' };
    if (r.state === 'in_signature') return { terms: true, key: 'termsFrozen' };
    return { terms: !can('clm.manage') };
  }
  function amendLockRefusal(a) {
    if (!can('clm.manage')) return refuse('', 403, 'You need clm.manage to change an amendment.');
    if (archivedChain(a)) return archivedRefusal(a);
    var lk = amendLock(a);
    var msgs = { recordReadOnly: a.state === 'cancelled' ? 'This amendment is cancelled and read-only.' : 'This amendment is applied: only its title and description can change.', amendmentSigned: 'This amendment is signed: its terms and Effective date are fixed until it applies.', termsFrozen: 'The terms are frozen while the amendment is out for signature. Return it to review to change them.' };
    if (lk.key && msgs[lk.key]) return refuse(lk.key, 409, msgs[lk.key]);
    return null;
  }
  function amendPartiesRefusal(a) {
    return amendLockRefusal(a) || refuse('amendmentFieldLocked', 409, 'The counterparty, legal entity and record type of an amendment come from its contract. Change them on ' + ((parentOf(a) || {}).number || 'the contract') + '.');
  }
  function amendTermsRefusal(a) {
    var lr = amendLockRefusal(a);
    if (lr) return lr;
    if (a.kind !== 'change') return refuse('amendmentFieldLocked', 409, 'A' + (a.kind === 'termination' ? ' termination' : 'n extension') + ' does not change the value. ' + (a.kind === 'termination' ? 'Only its Termination date' : 'Only its Effective and Expiration dates') + ', title and description can change.');
    return null;
  }
  function amendDetailsBody(r, prefix) {
    var pre = prefix || 'ed', p = parentOf(r), lk = amendLock(r);
    var v = state.editDraft && state.editDraft.id === r.id ? state.editDraft : Object.assign({ id: r.id }, r);
    var errs = state.editErrors, warn = '';
    var notices = { recordReadOnly: r.state === 'cancelled' ? 'This amendment is cancelled and read-only.' : 'This amendment is applied: only its title and description can change.', amendmentSigned: 'This amendment is signed: its terms and Effective date are fixed until it applies. Delete it to withdraw it before its date.', termsFrozen: 'The terms are frozen while the amendment is out for signature. Return it to review to change them.' };
    if (!archivedChain(r) && lk.key && notices[lk.key]) warn += '<div class="alert alert-info" role="status" data-notice="amend-' + lk.key + '" title="clm.errors.' + lk.key + '">' + icon('lock') + '<div>' + esc(notices[lk.key]) + '</div></div>';
    if (r.archived) warn += '<div class="alert alert-info" role="status" data-banner="archived">' + icon('archive') + '<div class="grow"><div class="alert-title">This amendment is archived</div><div>It is read-only until you unarchive it. Its Effective date still applies.</div>' + (can('clm.manage') ? '<div class="row mt-2"><button type="button" class="btn btn-outline btn-sm" data-act="unarchiveRecord" data-id="' + r.id + '">' + icon('archive') + ' Unarchive</button></div>' : '') + '</div></div>';
    var errCount = Object.keys(errs).length;
    if (errCount) warn += '<div class="alert alert-error" role="alert">' + icon('warn') + '<div>Fix ' + errCount + ' field' + (errCount > 1 ? 's' : '') + ' below and save again.</div></div>';
    if (!prefix) warn += alertBox('s4');
    var dis = lk.terms ? ' disabled' : '';
    function dateField(label, name, hint) { return field(label, pre + '-' + name, '<input class="input" type="date" id="' + pre + '-' + name + '" name="' + name + '" value="' + esc(v[name] || '') + '"' + dis + (errs[name] ? ' aria-invalid="true"' : '') + ' />', errs[name], hint); }
    var terms = '';
    if (r.kind === 'change') {
      terms = field('Value', pre + '-amount', '<div class="input-group"><input class="input" id="' + pre + '-amount" name="amount" inputmode="decimal" value="' + esc(v.amount || '') + '"' + dis + (errs.amount ? ' aria-invalid="true"' : '') + ' />' + sel('currency', [['', 'Currency']].concat(CURRENCIES.map(function (c) { return [c, c]; })), v.currency, { id: pre + '-currency', disabled: lk.terms }) + '</div>', errs.amount || errs.currency, 'Baseline ' + esc(moneyText((r.base || {}).amount, (r.base || {}).currency)) + '.') +
        dateField('Expiration date', 'expiration', 'Baseline ' + esc((r.base || {}).expiration || 'none') + '.') +
        field('Notice period', pre + '-noticeValue', '<div class="input-group"><input class="input" id="' + pre + '-noticeValue" name="noticeValue" inputmode="numeric" value="' + esc(v.noticeValue == null ? '' : v.noticeValue) + '"' + dis + ' />' + sel('noticeUnit', UNITS, v.noticeUnit || 'months', { id: pre + '-noticeUnit', disabled: lk.terms }) + '</div>', errs.noticeValue, 'Baseline ' + esc(noticeText((r.base || {}).noticeValue, (r.base || {}).noticeUnit)) + '.') +
        dateField('Effective date', 'effective', 'The day the changes reach ' + esc(p ? p.number : 'the contract') + '. Empty: applied at signature.');
    } else if (r.kind === 'termination') {
      var after = p && p.expiration && v.effective && v.effective > p.expiration;
      terms = dateField('Termination date', 'effective', after ? '<span data-warn="terminationAfterExpiration">After the contract\'s Expiration date ' + esc(p.expiration) + ': sending and signing answer 422.</span>' : 'Required before sending or signing. Not after ' + esc(p && p.expiration ? p.expiration : 'the Expiration date') + '.') +
        '<div class="field"><span class="t-label">Terms</span><span class="t-hint">The contract\'s terms stay as they are and read-only here: value ' + esc(p ? moneyText(p.amount, p.currency) : '—') + ', expiration ' + esc(p ? p.expiration || 'none' : '—') + ', notice ' + esc(p ? noticeText(p.noticeValue, p.noticeUnit) : '—') + '.</span></div>';
    } else {
      var notLater = p && v.expiration && p.expiration && v.expiration <= p.expiration;
      terms = dateField('New expiration date', 'expiration', notLater ? '<span data-warn="extensionNotLater">Not later than the current ' + esc(p.expiration) + ': confirming answers 422.</span>' : 'Must be later than the current ' + esc(p && p.expiration ? p.expiration : '—') + '.') +
        dateField('Effective date', 'effective', 'When the option is exercised. Empty or today or earlier: applied at confirmation.');
    }
    var t = typeById(r.typeId);
    var left = '<div class="form-col"><div class="form-group"><div class="title">' + esc(amendKindLabel(r)) + ' amendment</div>' +
      field('Title', pre + '-title', '<input class="input" id="' + pre + '-title" name="title" maxlength="500" value="' + esc(v.title || '') + '"' + (errs.title ? ' aria-invalid="true"' : '') + ' />', errs.title, null, true) +
      field('Description', pre + '-description', '<textarea class="textarea" id="' + pre + '-description" name="description">' + esc(v.description || '') + '</textarea>') + '</div>' +
      '<div class="form-group"><div class="title">' + (r.kind === 'termination' ? 'Termination' : 'Proposed terms') + '</div><div class="form-grid form-grid-2">' + terms + '</div></div>' +
      '<div class="form-group" data-mirrors><div class="title">From the contract ' + esc(p ? p.number : '') + ' (read-only)</div><div class="field"><span class="t-label">Record type</span><span>' + esc(t ? t.name : '—') + (t && !t.active ? ' <span class="badge badge-warning">Inactive</span>' : '') + '</span></div>' + partiesHtml(r) +
      '<p class="t-hint" style="margin:0">Changed on the contract while this amendment is Draft or In review, they change here too. While it is In signature the contract\'s parties and type are frozen; once signed it keeps what was signed.</p></div></div>';
    var pc = proposedChanges(r);
    var right = '<div class="form-col"><div class="form-group" data-proposed><div class="title">' + (r.state === 'applied' ? 'Applied changes' : 'Proposed changes') + '</div>' + changesHtml(pc, r.kind === 'change' ? 'Nothing differs from the baseline yet' : null) +
      (r.kind === 'change' ? '<p class="t-hint" style="margin:0">Compared with the baseline taken from ' + esc(p ? p.number : 'the contract') + ' when this amendment started. Only fields that differ are written to the contract; the others keep its current values.</p>' : '') + '</div>' +
      '<div class="form-group" data-lifecycle><div class="title">Lifecycle</div><div class="field"><span class="t-label">State</span><span class="row wrap">' + stateBadge(r) + p3Chips(r) + '</span></div>' +
      '<div class="field"><span class="t-label">Owner</span><span class="row">' + avatar(r.ownerId) + esc(owner(r.ownerId).name) + '</span></div>' +
      (r.appliedAt ? '<div class="field"><span class="t-label">Applied</span><span class="num">' + esc(r.appliedAt) + '</span></div>' : '') +
      (r.cancelReason ? '<div class="field"><span class="t-label">Cancelled by</span><span>System: the parent no longer accepted it (<code class="t-mono">parent_not_accepting</code>)</span></div>' : '') + '</div></div>';
    var canEdit = can('clm.manage') && !lk.all;
    var ro = lk.all ? ' disabled data-readonly="' + (archivedChain(r) ? 'archived' : r.state) + '"' : '';
    return recHeader(r, 'details') + warn + '<form data-form="edit" novalidate><fieldset' + ro + ' style="border:0;padding:0;margin:0;min-width:0"><div class="form-layout">' + left + right + '</div></fieldset>' +
      '<div class="form-foot mt-2"><div class="actions">' + (can('clm.delete') ? '<a class="btn btn-destructive-outline" href="#s8" data-goto="s8">' + icon('trash') + ' Delete</a>' : '') +
      (canEdit ? '<button type="button" class="btn btn-outline" data-act="cancelEdit">Cancel</button><button class="btn btn-primary" type="submit">' + icon('save') + ' Save</button>' : '') + '</div></div></form>';
  }
  function saveAmendment(a, v) {
    var lk = amendLock(a), e = {}, lines = [];
    if (lk.all) return;
    state.editDraft = Object.assign({ id: a.id }, a, v);
    if (!String(v.title || '').trim()) e.title = E('', 'Enter a title.');
    if (!lk.terms && a.kind === 'change') {
      var amt = String(v.amount || '').trim();
      if (amt && !/^\d+(\.\d+)?$/.test(amt)) e.amount = E('', 'Enter an amount such as 1200.50.');
      else if (amt && !v.currency) e.currency = E('', 'Choose a currency for the value.');
      else if (amt && (amt.split('.')[1] || '').length > 2) e.amount = E('amountPrecision', v.currency + ' allows at most 2 decimal places.');
      var nv = String(v.noticeValue == null ? '' : v.noticeValue).trim();
      if (nv && (!/^\d+$/.test(nv) || Number(nv) > 3650)) e.noticeValue = E('', 'Enter a whole number from 0 to 3650.');
    }
    state.editErrors = e;
    if (Object.keys(e).length) { renderAll(); focusFirstError('s4'); return; }
    function setText(f, label) { if (!(f in v)) return; var after = String(v[f] || '').trim(); if ((a[f] || '') === after) return; lines.push(label + (f === 'description' ? ': changed' : ': ' + (a[f] || 'empty') + ' → ' + (after || 'empty'))); a[f] = nn(after); }
    setText('title', 'Title'); setText('description', 'Description');
    if (!lk.terms) {
      if (a.kind === 'change') {
        if ('amount' in v) { var na = nn(String(v.amount || '').trim()), nc = na ? v.currency : null; if (!moneyEq(na, nc, a.amount, a.currency)) { lines.push('Value: ' + moneyText(a.amount, a.currency) + ' → ' + moneyText(na, nc)); a.amount = na; a.currency = nc; } }
        if ('noticeValue' in v) { var nvv = v.noticeValue ? Number(v.noticeValue) : null, nu = v.noticeValue ? v.noticeUnit : null; if (noticeText(nvv, nu) !== noticeText(a.noticeValue, a.noticeUnit)) { lines.push('Notice period: ' + noticeText(a.noticeValue, a.noticeUnit) + ' → ' + noticeText(nvv, nu)); a.noticeValue = nvv; a.noticeUnit = nu; } }
      }
      if (a.kind !== 'termination') setText('expiration', 'Expiration date');
      setText('effective', a.kind === 'termination' ? 'Termination date' : 'Effective date');
    }
    state.editDraft = null;
    if (lines.length) { bump(a); addHistory(a.id, 'updated', 'updated the amendment', lines); setToast('s4', 'Amendment saved.'); }
    else setToast('s4', 'No changes to save.');
    renderAll();
  }
  function apiCreateAmendment(p, kind) {
    var err = createRefusal(p, kind);
    if (err) return { error: err };
    var seq = state.seq++, id = 'r' + seq + '-' + Date.now().toString(36);
    var a = rec(id, seq, AMEND_TITLE[kind] + ' ' + p.number, null, p.typeId, p.entityId, p.counterpartyId, me(), p.amount, p.currency, null, p.expiration, p.noticeValue, p.noticeUnit, nowStamp(), nowStamp());
    a.relation = 'amendment'; a.parentId = p.id; a.kind = kind;
    if (kind === 'change') a.base = { amount: p.amount, currency: p.currency, expiration: p.expiration, noticeValue: p.noticeValue, noticeUnit: p.noticeUnit };
    state.records.push(a);
    addHistory(a.id, 'created', 'started ' + (kind === 'termination' ? 'a termination' : kind === 'extension' ? 'an extension' : 'an amendment') + ' of ' + p.number, ['Kind: ' + AMEND_KINDS[kind], 'Owner: ' + owner(a.ownerId).name].concat(a.base ? ['Baseline: value ' + moneyText(a.base.amount, a.base.currency) + ', expiration ' + (a.base.expiration || 'none') + ', notice ' + noticeText(a.base.noticeValue, a.base.noticeUnit)] : []));
    bump(p);
    addHistory(p.id, 'amendment', 'started ' + AMEND_KINDS[kind].toLowerCase() + ' amendment ' + a.number, ['Kind: ' + AMEND_KINDS[kind]], null, { source: a.id });
    var key = 'u' + (++undoSeq);
    state.undo[key] = { type: 'amendCreate', id: a.id, rev: a.rev };
    return { ok: true, key: key, amendment: a };
  }
  function parentAccepts(a, p) {
    if (!p || p.deleted || isAmend(p)) return false;
    if (AMEND_ACCEPT[a.kind].indexOf(p.state) < 0) return false;
    if (a.kind === 'extension' && !(a.expiration && p.expiration && a.expiration > p.expiration)) return false;
    if (a.kind === 'termination' && p.expiration && a.effective && a.effective > p.expiration) return false;
    return true;
  }
  function applyAmendment(a, actor) {
    var p = parentOf(a), opts = { actor: actor, flow: true };
    if (!p || p.deleted || a.deleted) return { skipped: true };
    if (!parentAccepts(a, p)) {
      var from0 = a.state;
      a.state = 'cancelled'; a.cancelReason = 'parent_not_accepting'; a.stateChangedAt = nowStamp(); bump(a); bump(p);
      addHistory(a.id, 'system', 'cancelled the amendment: ' + p.number + ' no longer accepts this change', [stateLine(from0, 'cancelled', 'parent_not_accepting')], null, opts);
      addHistory(p.id, 'amendment', 'did not apply ' + a.number + ': the contract no longer accepts this change', ['Amendment ' + a.number + ' cancelled by the system'], null, Object.assign({ source: a.id }, opts));
      return { cancelled: true };
    }
    var applied = [];
    proposedChanges(a).forEach(function (c) {
      if (c.field === 'value') { applied.push({ field: 'value', label: 'Value', from: moneyText(p.amount, p.currency), to: moneyText(a.amount, a.currency) }); p.amount = a.amount; p.currency = a.currency; }
      else if (c.field === 'expiration') { applied.push({ field: 'expiration', label: 'Expiration date', from: p.expiration || 'none', to: a.expiration || 'none' }); p.expiration = a.expiration; }
      else if (c.field === 'notice') { applied.push({ field: 'notice', label: 'Notice period', from: noticeText(p.noticeValue, p.noticeUnit), to: noticeText(a.noticeValue, a.noticeUnit) }); p.noticeValue = a.noticeValue; p.noticeUnit = a.noticeUnit; }
      else if (c.field === 'terminationDate') { applied.push({ field: 'terminationDate', label: 'Termination date', from: p.terminationDate || 'none', to: a.effective }); p.terminationDate = a.effective; }
    });
    var lines = applied.map(function (c) { return c.label + ': ' + c.from + ' → ' + c.to; });
    var ns = dateState(p);
    if (MAIN_DATED.indexOf(p.state) >= 0 && ns !== p.state) { lines.push(stateLine(p.state, ns)); p.state = ns; p.stateChangedAt = nowStamp(); }
    var fromA = a.state;
    a.state = 'applied'; a.appliedAt = nowStamp(); a.appliedChanges = applied; a.stateChangedAt = nowStamp();
    bump(a); bump(p);
    addHistory(a.id, 'amendment', 'applied the ' + (a.kind === 'termination' ? 'termination' : a.kind === 'extension' ? 'extension' : 'amendment') + ' to ' + p.number, lines.concat([stateLine(fromA, 'applied')]), null, opts);
    addHistory(p.id, 'amendment', a.kind === 'termination' ? 'terminated the contract' : 'changed the contract', lines, null, Object.assign({ source: a.id }, opts));
    return { applied: true, changes: applied };
  }
  function extGuard(a) {
    var items = [], p = parentOf(a), e = entityById(a.entityId), settings = can('clm.settings.manage');
    if (!String(a.title || '').trim()) items.push(guardItem('', 'Enter a title.', 's4', 'Open Details'));
    if (!a.typeId) items.push(guardItem('recordTypeInvalid', 'The record type is not set.', 's4', 'Open Details'));
    if (!a.ownerId) items.push(guardItem('ownerInvalid', 'Choose an owner.', 's4', 'Open Details'));
    if (!profileById(a.counterpartyId)) items.push(guardItem('counterpartyRequired', 'The contract has no counterparty.', 's4', 'Open Details'));
    if (!e) items.push(guardItem('legalEntityRequired', 'Our legal entity is not set.', 's4', 'Open Details', settings));
    else if (e.deleted || !e.active) items.push(guardItem('legalEntityUnavailable', '“' + e.legalName + '” is ' + (e.deleted ? 'deleted' : 'inactive') + '. Change the contract\'s legal entity; it reaches this amendment.', 's4', 'Open Details', settings));
    if (!a.expiration || !p || !p.expiration || a.expiration <= p.expiration) items.push(guardItem('extensionNotLater', 'The new Expiration date must be later than the current ' + (p && p.expiration ? p.expiration : '—') + '.', 's4', 'Open Details'));
    else if (!parentAccepts(a, p)) items.push(guardItem('parentNotAccepting', (p ? p.number : 'The contract') + ' is ' + stateLabel(p ? p.state : '') + ' and no longer accepts an extension. An unsigned extension is never cancelled automatically: cancel it to clear "In amendment".', 's22', 'Cancel this extension'));
    return items;
  }
  function apiConfirmExtension(a) {
    if (!can('clm.manage')) return { error: refuse('', 403, 'You need clm.manage to confirm an extension.') };
    if (archivedChain(a)) return { error: archivedRefusal(a) };
    if (!isAmend(a) || a.kind !== 'extension' || ['draft', 'in_review'].indexOf(a.state) < 0) return { error: refuse('invalidTransition', 409, '“Confirm extension” is not possible while the amendment is ' + stateLabel(a.state) + '.') };
    var g = extGuard(a);
    if (g.length) return { error: Object.assign(refuse(g[0].key, 422, g.map(function (x) { return x.msg; }).join(' ')), { guard: g }) };
    var from = a.state;
    if (a.effective && a.effective > state.today) {
      a.state = 'awaiting_effective_date'; a.stateChangedAt = nowStamp(); bump(a);
      addHistory(a.id, 'signed', 'confirmed the extension', ['Effective date: ' + a.effective, stateLine(from, a.state)], null, { flow: true });
      return { ok: true, applied: false };
    }
    addHistory(a.id, 'signed', 'confirmed the extension', ['Applied at confirmation'], null, { flow: true });
    applyAmendment(a, me());
    return { ok: true, applied: true };
  }
  function renderS24() {
    var r = current();
    if (!can('clm.view')) return shell(wsBase('s24', 'amendments', { body: accessDenied('clm.view') }));
    if (!r || r.deleted) return shell(wsBase('s24', 'amendments', { body: missingRecord() }));
    return shell(wsBase('s24', 'amendments', { body: amendmentsBody(r) }));
  }
  function amendmentsBody(r) {
    if (isAmend(r)) {
      var pa = parentOf(r);
      return recHeader(r, 'amendments') + '<div class="alert alert-info" role="status">' + icon('info') + '<div>Amendments are listed on their contract. ' + (pa ? '<a class="link" href="#s24" data-goto="s24" data-act="openRecord" data-id="' + pa.id + '">Open the Amendments tab of ' + esc(pa.number) + '</a>' : '') + '</div></div>';
    }
    var list = amendmentsOf(r), al = p3Allowed(r);
    var btns = [['create_amendment', 'change', 'Start amendment'], ['create_termination', 'termination', 'Start termination'], ['create_extension', 'extension', 'Start extension']].filter(function (b) { return al[b[0]]; })
      .map(function (b) { return '<a class="btn ' + (b[1] === 'change' ? 'btn-primary' : 'btn-outline') + ' btn-sm" href="#s25" data-goto="s25" data-act="openStartAmend" data-kind="' + b[1] + '" data-p3="' + b[0] + '">' + icon('plus') + ' ' + b[2] + '</a>'; }).join('');
    var why = '';
    if (!btns && can('clm.manage') && !archivedChain(r)) {
      var reasons = ['change', 'termination', 'extension'].map(function (k) { return createRefusal(r, k); }).filter(Boolean);
      var ip = reasons.find(function (x) { return x.key === 'clm.errors.amendmentInProgress'; });
      why = '<p class="t-hint" style="margin:0" data-why-no-create title="' + esc((ip || reasons[0] || {}).key || '') + '">' + esc((ip || reasons[0] || { msg: '' }).msg) + '</p>';
    }
    var rows = list.map(function (a) {
      return '<tr data-amend-row="' + a.id + '"><td><span class="badge badge-neutral" data-kind="' + a.kind + '">' + esc(amendKindLabel(a)) + '</span></td><td><a class="link" href="#s4" data-goto="s4" data-act="openRecord" data-id="' + a.id + '"><span class="t-mono">' + a.number + '</span> · ' + esc(a.title) + '</a>' + archivedBadge(a) + '</td>' +
        '<td>' + stateBadge(a) + p3Chips(a) + (a.cancelReason ? '<div class="t-hint">Not applied: the contract no longer accepted it</div>' : '') + '</td><td>' + fmtDate(a.effective) + '</td><td>' + changesHtml(proposedChanges(a), a.kind === 'change' ? 'Nothing differs from the baseline yet' : null) +
        (a.voided ? '<div class="t-hint" data-void-reason>Voided: ' + esc(a.voided.reason) + '</div>' : '') + '</td></tr>';
    }).join('');
    if (!rows) rows = '<tr><td colspan="5"><div class="empty" style="margin:0.5rem 0"><strong>No amendments yet</strong><p class="muted" style="margin:0">Change the value, Expiration date or notice period, terminate the contract or record an extension through an amendment.</p></div></td></tr>';
    var archivedNote = r.archived ? '<div class="alert alert-info" role="status" data-banner="archived">' + icon('archive') + '<div>This contract is archived: no amendment can be started or worked on until you unarchive it. Signed amendments still apply on their date. You can still copy the contract into a new draft.</div></div>' : '';
    var html = recHeader(r, 'amendments') + archivedNote + alertBox('s24') + '<div class="between"><p class="t-hint" style="margin:0">Signed terms change only through an amendment or a Data Correction. Each amendment is a record of its own with documents, review, signature and an Effective date.</p><div class="row">' + btns + '</div></div>' + why +
      '<div class="dt"><div class="scroll-x"><table class="table"><thead><tr><th>Kind</th><th>Amendment</th><th>State</th><th>Effective date</th><th>Proposed or applied changes</th></tr></thead><tbody>' + rows + '</tbody></table></div>' +
      '<div class="dt-foot"><span class="t-hint">' + list.length + ' amendment' + (list.length === 1 ? '' : 's') + '</span><a class="link t-hint" href="#s1" data-goto="s1" data-act="viewAmendments" data-id="' + r.id + '">Show in the Contracts list</a></div></div>';
    return html;
  }
  var KIND_HELP = {
    change: 'Changes the value, Expiration date or notice period from its Effective date. Reviewed and signed like a contract.',
    termination: 'Ends the contract on its Termination date with a signed Termination Letter.',
    extension: 'Records the use of an extension option: a later Expiration date. Confirmed, not signed; no Contract Package.'
  };
  function renderS25() {
    var r = current();
    if (!can('clm.manage')) return shell(wsBase('s25', 'amendments', { body: accessDenied('clm.manage') }));
    if (!r || r.deleted) return shell(wsBase('s25', 'amendments', { body: missingRecord() }));
    var p = r, f = state.amendForm || (state.amendForm = { kind: 'change', error: null });
    var radios = ['change', 'termination', 'extension'].map(function (k) {
      var why = createRefusal(p, k);
      return '<label class="row" style="align-items:flex-start;gap:0.5rem" data-kind-option="' + k + '"><input type="radio" id="sa-kind-' + k + '" name="kind" value="' + k + '"' + (f.kind === k ? ' checked' : '') + ' /><span><b>' + AMEND_KINDS[k] + '</b><br /><span class="t-hint">' + esc(KIND_HELP[k]) + '</span>' +
        (why ? '<br /><span class="t-hint" data-kind-blocked title="' + esc(why.key) + '">' + icon('ban').replace('<svg', '<svg style="width:0.75rem;height:0.75rem;vertical-align:-1px"') + ' ' + esc(why.msg) + '</span>' : '') + '</span></label>';
    }).join('');
    var err = f.error ? errorAlert(f.error) + (f.error.openId ? '<p style="margin:0"><a class="link" href="#s4" data-goto="s4" data-act="openRecord" data-id="' + f.error.openId + '" data-open-amendment>Open ' + esc(recordById(f.error.openId).number) + '</a></p>' : '') : '';
    var body = err + '<form data-form="startAmend" novalidate class="stack-3"><fieldset class="stack-3" style="border:0;padding:0;margin:0"><legend class="t-label">Kind</legend>' + radios + '</fieldset></form>' +
      '<p class="t-hint" style="margin:0">The new amendment starts as Draft with ' + esc(p.number) + '\'s record type, counterparty, legal entity and terms. You become its owner. You can undo right after.</p>';
    var ov = modal('sa', 'Start an amendment of ' + p.number, esc(p.title) + ' · ' + esc(stateLabel(p.state)), body,
      '<a class="btn btn-outline" href="#' + (state.dialogBack || 's24') + '" data-goto="' + (state.dialogBack || 's24') + '" data-act="startAmendReset">Cancel</a><button type="button" class="btn btn-primary" data-act="startAmendSubmit">' + icon('plus') + ' Start</button>', 'startAmendSubmit', 'data-cancel-goto="' + (state.dialogBack || 's24') + '" data-cancel="startAmendReset"');
    return shell(wsBase('s25', 'amendments', { body: isAmend(r) ? detailsBody(r, 'bg25') : amendmentsBody(r), overlay: ov, scrim: 'modal', tall: true }));
  }
  function renderS26() {
    var r = current();
    if (!can('clm.manage')) return shell(wsBase('s26', 'details', { body: accessDenied('clm.manage') }));
    if (!r || r.deleted) return shell(wsBase('s26', 'details', { body: missingRecord() }));
    var p = parentOf(r), f = state.extForm || (state.extForm = { error: null });
    var isExt = isAmend(r) && r.kind === 'extension';
    var body = (isExt ? '' : '<div class="alert alert-info" role="status" data-notice="state-mismatch">' + icon('info') + '<div>Confirm extension is available only on an extension amendment in Draft or In review.</div></div>') +
      (isExt ? stateMismatch(r, ['draft', 'in_review'], 'Confirm extension') : '') + errorAlert(f.error) +
      (isExt ? '<dl class="kv" data-ext-summary><dt>Contract</dt><dd>' + esc(p ? p.number + ' · ' + p.title : '—') + '</dd><dt>Expiration date</dt><dd><span class="num">' + esc(p && p.expiration || 'none') + '</span> → <b class="num">' + esc(r.expiration || 'not set') + '</b></dd><dt>Effective date</dt><dd>' + (r.effective ? '<span class="num">' + esc(r.effective) + '</span>' : '<span class="muted">Not set: applied at once</span>') + '</dd></dl>' +
        guardHtml(f.guard || extGuard(r), 'Before you can confirm') +
        '<p style="margin:0" data-ext-result>' + (r.effective && r.effective > state.today ? 'It waits until ' + esc(r.effective) + ', then the contract\'s Expiration date changes.' : 'The contract\'s Expiration date changes now' + (p && p.state === 'expired' ? ' and it becomes Active again' : '') + '.') + ' Confirming cannot be undone; delete a waiting extension to withdraw it.</p>' +
        '<p class="t-hint" style="margin:0">Nothing is signed. Attach the Extension Letter on the Additional documents tab if there is one.</p>' : '');
    var back = state.dialogBack || 's4';
    var ov = modal('ce', 'Confirm extension ' + r.number, esc(r.title), body,
      '<a class="btn btn-outline" href="#' + back + '" data-goto="' + back + '">Cancel</a><button type="button" class="btn btn-primary" data-act="confirmExtSubmit">' + icon('check') + ' Confirm extension</button>', 'confirmExtSubmit', 'data-cancel-goto="' + back + '"');
    return shell(wsBase('s26', 'details', { body: detailsBody(r, 'bg26'), overlay: ov, scrim: 'modal', tall: true }));
  }

  /* ── phase 3: Data Correction, Void, Replace version ─────── */
  var CORR_LABEL = { title: 'Title', description: 'Description', typeId: 'Record type', entityId: 'Our legal entity', counterpartyId: 'Counterparty', amount: 'Value', noticeValue: 'Notice period', effective: 'Effective date', expiration: 'Expiration date', terminationDate: 'Termination date' };
  var AMEND_CORR = ['title', 'description', 'typeId'];
  function corrFields(r) {
    if (isAmend(r)) return AMEND_CORR;
    var out = ['title', 'description', 'typeId', 'entityId', 'counterpartyId', 'amount', 'noticeValue', 'effective', 'expiration'];
    if (r.state === 'terminated' || r.state === 'closed' || r.terminationDate) out.push('terminationDate');
    return out;
  }
  function corrReasonError(reason) {
    var t = String(reason || '').trim();
    if (!t) return E('correctionReasonRequired', 'Enter the reason for the correction.');
    if (t.length > 2000) return E('correctionReasonRequired', 'The reason can have at most 2,000 characters.');
    return null;
  }
  function corrDisplay(r, f) {
    if (f === 'amount') return moneyText(r.amount, r.currency);
    if (f === 'noticeValue') return noticeText(r.noticeValue, r.noticeUnit);
    if (f === 'typeId') return typeName(r.typeId) || 'none';
    if (f === 'entityId') return entityName(r.entityId) || 'none';
    if (f === 'description') return r.description ? '“' + r.description + '”' : 'empty';
    return r[f] || 'none';
  }
  function corrNotice(r, v) {
    var raw = v.noticeValue == null ? '' : String(v.noticeValue).trim();
    if (!raw) return { raw: raw, value: null, unit: null, valid: true };
    var unit = UNITS.some(function (u) { return u[0] === v.noticeUnit; }) ? v.noticeUnit : (r.noticeUnit || 'months');
    var valid = /^\d+$/.test(raw) && Number(raw) <= 3650;
    return { raw: raw, value: valid ? Number(raw) : null, unit: valid ? unit : null, valid: valid };
  }
  function corrDiff(r, v) {
    var sv = function (x) { return x == null ? '' : String(x).trim(); }, out = [];
    corrFields(r).forEach(function (f) {
      if (!(f in v)) return;
      if (f === 'amount') { if (!moneyEq(nn(sv(v.amount)), sv(v.amount) ? v.currency : null, r.amount, r.currency)) out.push('amount'); return; }
      if (f === 'noticeValue') { var cn = corrNotice(r, v); if (!cn.valid || noticeText(cn.value, cn.unit) !== noticeText(r.noticeValue, r.noticeUnit)) out.push('noticeValue'); return; }
      if (sv(v[f]) !== sv(r[f])) out.push(f);
    });
    return out;
  }
  function apiCorrect(r, v) {
    if (!can('clm.correct')) return { error: refuse('', 403, 'You need clm.correct to correct data.') };
    if (!r || r.deleted) return { error: refuse('', 404, 'This contract no longer exists.') };
    if (archivedChain(r)) return { error: archivedRefusal(r) };
    if (!correctable(r)) return { error: refuse('correctionNotAllowed', 409, isAmend(r) ? 'Only a signed waiting or an applied amendment can be corrected.' : 'Only a signed contract can be corrected. Edit a ' + stateLabel(r.state) + ' contract in Details.') };
    var fe = {};
    var bad = Object.keys(v).filter(function (f) { return f !== 'reason' && f !== 'currency' && f !== 'noticeUnit' && corrFields(r).indexOf(f) < 0 && CORR_LABEL[f]; });
    if (bad.length) return { error: refuse('correctionFieldNotAllowed', 422, isAmend(r) ? 'On an amendment only the title, description and record type can be corrected; it never changes its contract again.' : CORR_LABEL[bad[0]] + ' cannot be corrected here.') };
    var re = corrReasonError(v.reason);
    if (re) fe.reason = re;
    var changed = corrDiff(r, v);
    if (!changed.length && !re) return { error: refuse('correctionNoChanges', 422, 'Nothing differs from the stored values. Change at least one field.') };
    if (changed.indexOf('title') >= 0 && !String(v.title || '').trim()) fe.title = E('', 'Enter a title.');
    if (changed.indexOf('typeId') >= 0) { var t = typeById(v.typeId); if (!t || t.deleted || !t.active) fe.typeId = E('recordTypeInactive', 'Choose an active record type.'); }
    if (!isAmend(r)) {
      if (changed.indexOf('counterpartyId') >= 0) {
        if (!v.counterpartyId) fe.counterpartyId = E('counterpartyRequired', 'A signed contract needs a counterparty.');
        else if (!can('clm.counterparties.view') || !profileById(v.counterpartyId)) fe.counterpartyId = E('counterpartyInvalid', 'Choose an available profile.');
      }
      if (changed.indexOf('entityId') >= 0) { var en = entityById(v.entityId); if (!v.entityId) fe.entityId = E('legalEntityRequired', 'A signed contract needs our legal entity.'); else if (!en || en.deleted || !en.active) fe.entityId = E('legalEntityInvalid', 'Choose an active legal entity.'); }
      var amt = String(v.amount == null ? '' : v.amount).trim();
      if (changed.indexOf('amount') >= 0 && amt && !/^\d+(\.\d{1,2})?$/.test(amt)) fe.amount = E('', 'Enter an amount such as 1200.50.');
      if (changed.indexOf('amount') >= 0 && amt && !v.currency) fe.amount = E('', 'Choose a currency for the value.');
      if (changed.indexOf('noticeValue') >= 0 && !corrNotice(r, v).valid) fe.noticeValue = E('', 'Enter a whole number from 0 to 3650.');
      var exp = 'expiration' in v ? nn(String(v.expiration || '').trim()) : r.expiration, eff = 'effective' in v ? nn(String(v.effective || '').trim()) : r.effective, term = 'terminationDate' in v ? nn(String(v.terminationDate || '').trim()) : r.terminationDate;
      if (eff && exp && exp < eff) fe.expiration = E('', 'The Expiration date cannot be before the Effective date.');
      if (term && exp && term > exp) fe.terminationDate = E('terminationAfterExpiration', 'The Termination date cannot be after the Expiration date ' + exp + '.');
      var partyChange = changed.some(function (f) { return PARTY_KEYS.indexOf(f) >= 0; });
      var fz = partyChange && partiesFrozenBy(r);
      if (fz) return { error: refuse('termsFrozen', 409, 'Amendment ' + fz.number + ' is out for signature: the counterparty, legal entity and record type are frozen until it returns to review.') };
    }
    if (Object.keys(fe).length) return { error: refuse(fe[Object.keys(fe)[0]].key.replace('clm.errors.', ''), 422, 'Fix the fields below.'), fieldErrors: fe };
    var snap = JSON.parse(JSON.stringify(r)), terms0 = { amount: r.amount, currency: r.currency, expiration: r.expiration, noticeValue: r.noticeValue, noticeUnit: r.noticeUnit };
    var amendSnaps = amendmentsOf(r).map(function (a) { return JSON.parse(JSON.stringify(a)); });
    var parties0 = partySnapshot(r), lines = [];
    var partyMoved = !isAmend(r) && changed.some(function (f) { return PARTY_KEYS.indexOf(f) >= 0; });
    changed.forEach(function (f) {
      var before = corrDisplay(r, f);
      if (f === 'amount') { var a2 = nn(String(v.amount || '').trim()); r.amount = a2; r.currency = a2 ? v.currency : null; }
      else if (f === 'noticeValue') { var cn = corrNotice(r, v); r.noticeValue = cn.value; r.noticeUnit = cn.unit; }
      else r[f] = nn(String(v[f] == null ? '' : v[f]).trim());
      if (f !== 'counterpartyId') lines.push(CORR_LABEL[f] + ': ' + before + ' → ' + corrDisplay(r, f));
    });
    if (!isAmend(r) && MAIN_DATED.indexOf(r.state) >= 0) { var ns = dateState(r); if (ns !== r.state) { lines.push(stateLine(r.state, ns, 're-evaluated from the dates')); r.state = ns; r.stateChangedAt = nowStamp(); } }
    var reached = isAmend(r) ? [] : propagateParties(r, parties0).concat(rebaseChanges(r, terms0));
    bump(r);
    addHistory(r.id, 'corrected', 'corrected data', lines.concat(reached.length ? ['Also changed on ' + reached.filter(function (x, i, arr) { return arr.indexOf(x) === i; }).join(', ')] : []), null, { reason: String(v.reason).trim(), flow: true, profileChange: profileChangeOpt(parties0.counterpartyId, r.counterpartyId) });
    var touched = amendSnaps.map(function (s) {
      var a = recordById(s.id);
      if (!a || a.rev === s.rev) return null;
      var fields = {};
      CORR_PROPAGATED.forEach(function (k) { if (JSON.stringify(s[k] == null ? null : s[k]) !== JSON.stringify(a[k] == null ? null : a[k])) fields[k] = s[k] == null ? null : JSON.parse(JSON.stringify(s[k])); });
      return { id: a.id, fields: fields, rev: a.rev };
    }).filter(Boolean);
    var key = 'u' + (++undoSeq);
    state.undo[key] = { type: 'correct', id: r.id, snap: snap, touched: touched, partyMoved: partyMoved, rev: r.rev };
    return { ok: true, key: key, changed: changed };
  }
  var CORR_PROPAGATED = PARTY_KEYS.concat(['amount', 'currency', 'expiration', 'noticeValue', 'noticeUnit', 'base']);
  function undoCorrect(key) {
    var u = state.undo[key], r = u && recordById(u.id);
    if (!u) return { error: refuse('', 409, 'Nothing to undo.') };
    var err = undoGuard(u, r);
    if (err) return { error: err };
    var fz = u.partyMoved && partiesFrozenBy(r);
    if (fz) return { error: refuse('termsFrozen', 409, 'Undo is no longer possible: amendment ' + fz.number + ' is out for signature with the corrected counterparty, legal entity and record type. Return it to review first.') };
    var stale = u.touched.filter(function (t) { var a = recordById(t.id); return !a || a.deleted || (a.state !== 'draft' && a.state !== 'in_review') || a.rev !== t.rev; })[0];
    if (stale) return { error: refuse('', 409, 'Undo is no longer possible: amendment ' + ((recordById(stale.id) || {}).number || '') + ' changed after the correction reached it. Correct the contract again if needed.') };
    var revNow = r.rev;
    Object.keys(u.snap).forEach(function (k) { r[k] = u.snap[k]; });
    r.rev = revNow;
    u.touched.forEach(function (t) {
      var a = recordById(t.id), keys = Object.keys(t.fields);
      keys.forEach(function (k) { a[k] = t.fields[k] == null ? null : JSON.parse(JSON.stringify(t.fields[k])); });
      bump(a);
      addHistory(a.id, 'undo', 'took back the undone correction of ' + r.number, keys.filter(function (k) { return k !== 'currency' && k !== 'noticeUnit'; }).map(function (k) { return (k === 'base' ? 'Baseline' : CORR_LABEL[k] || k) + ': restored'; }), null, { source: r.id });
    });
    bump(r); delete state.undo[key];
    addHistory(r.id, 'undo', 'undid the data correction', ['Fields restored to their values before the correction'].concat(u.touched.length ? ['Also restored on ' + u.touched.map(function (t) { return recordById(t.id).number; }).join(', ')] : []), null, { flow: true });
    return { ok: true };
  }
  function apiVoid(a, reason) {
    if (!can('clm.correct')) return { error: refuse('', 403, 'You need clm.correct to void an amendment.') };
    if (!a || a.deleted) return { error: refuse('', 404, 'This amendment no longer exists.') };
    if (archivedChain(a)) return { error: archivedRefusal(a) };
    if (!isAmend(a)) return { error: refuse('correctionNotAllowed', 409, 'Main contracts are never voided. Use Correct data or Close.') };
    if (a.voided) return { error: refuse('amendmentAlreadyVoided', 409, 'This amendment is already voided.') };
    if (a.state !== 'applied') return { error: refuse('correctionNotAllowed', 409, 'Only an applied amendment can be voided. ' + (UNSIGNED.indexOf(a.state) >= 0 ? 'Cancel it instead.' : 'Delete it to withdraw it before its date.')) };
    var re = corrReasonError(reason);
    if (re) return { error: refuse('correctionReasonRequired', 422, re.msg), fieldErrors: { reason: re } };
    a.voided = { by: me(), at: nowStamp(), reason: String(reason).trim() };
    bump(a);
    var p = parentOf(a);
    addHistory(a.id, 'voided', 'voided the amendment', ['Applied changes stay on ' + (p ? p.number : 'the contract')], null, { reason: a.voided.reason });
    if (p) addHistory(p.id, 'voided', 'voided amendment ' + a.number, ['The contract keeps its values; correct them with Correct data if needed'], null, { reason: a.voided.reason, source: a.id });
    var key = 'u' + (++undoSeq);
    state.undo[key] = { type: 'void', id: a.id, rev: a.rev };
    return { ok: true, key: key };
  }
  function undoVoid(key) {
    var u = state.undo[key], a = u && recordById(u.id);
    if (!u) return { error: refuse('', 409, 'Nothing to undo.') };
    var err = undoGuard(u, a);
    if (err) return { error: err };
    a.voided = null; bump(a); delete state.undo[key];
    addHistory(a.id, 'undo', 'undid the void', ['Voided flag removed'], null);
    return { ok: true };
  }
  function replaceRefusal(r, d, v) {
    if (!can('clm.correct')) return refuse('', 403, 'You need clm.correct to replace a version.');
    if (archivedChain(r)) return archivedRefusal(r);
    if (r.state === 'cancelled') return refuse('recordReadOnly', 409, readOnlyMsg(r));
    if (!d || d.deleted || d.sig !== 'signed') return refuse('documentCorrectionNotAllowed', 409, 'Only versions of signed documents can be replaced. Upload a new version instead.');
    if (!v || v.voided) return refuse('documentCorrectionNotAllowed', 409, 'This version is already voided and replaced.');
    return null;
  }
  function apiReplaceVersion(r, d, n, fileIdx, reason) {
    var v = d && d.versions[Number(n) - 1];
    var err = replaceRefusal(r, d, v);
    if (err) return { error: err };
    var fe = {};
    var re = corrReasonError(reason);
    if (re) fe.reason = re;
    if (fileIdx === '' || fileIdx == null) fe.file = E('', 'Choose the corrected file.');
    if (Object.keys(fe).length) return { error: refuse(fe.reason ? 'correctionReasonRequired' : '', 422, 'Fix the fields below.'), fieldErrors: fe };
    var f = FILES[Number(fileIdx)];
    if (state.flags.guard) return { error: Object.assign(refuse('attachmentGuardUnavailable', 503, 'An attachment reader without access checks is installed, so the file can\'t be stored safely. Nothing was stored. Ask an administrator.'), { title: 'Uploads are unavailable right now' }) };
    if (v.signedCopy && SIGNED_EXT.indexOf(ext(f.name)) < 0) return { error: refuse('fileTypeUnsupported', 422, 'A signed copy can only be replaced by a PDF, PNG or JPEG file.'), fieldErrors: { file: E('fileTypeUnsupported', 'Choose a PDF, PNG or JPEG file.') } };
    if (f.size > MAX_UPLOAD_MB * 1000000 || state.flags.tooLarge) return { error: refuse('fileTooLarge', 413, 'File exceeds ' + MAX_UPLOAD_MB + ' MB. Nothing was stored.'), fieldErrors: { file: E('fileTooLarge', 'File exceeds ' + MAX_UPLOAD_MB + ' MB.') } };
    if (state.flags.quota) return { error: Object.assign(refuse('storageQuotaExceeded', 413, 'No file storage left for your organization. Contact an administrator.'), { title: 'File storage is full' }) };
    var wasCurrent = curVer(d) === v, prevCurrent = d.current;
    var nv = ver(d.versions.length + 1, f.name, f.size, me(), nowStamp(), 'Correction of version ' + v.n + '.');
    nv.origin = 'correction';
    if (v.signedCopy) { nv.signedCopy = true; nv.snapshot = v.snapshot; }
    d.versions.push(nv);
    requestText(d, nv, me());
    v.voided = { by: me(), at: nowStamp(), reason: String(reason).trim(), replacedBy: nv.n };
    d.current = wasCurrent ? nv.n : (d.current || d.versions.length - 1);
    bump(r);
    addHistory(r.id, 'version', 'replaced version ' + v.n + ' of “' + d.title + '”', ['Version ' + v.n + ' (' + v.fileName + ') voided, kept and downloadable', 'Version ' + nv.n + ': ' + f.name + (nv.signedCopy ? ' (signed copy, same snapshot)' : '') + (wasCurrent ? ', now current' : '')], null, { reason: String(reason).trim() });
    var key = 'u' + (++undoSeq);
    state.undo[key] = { type: 'replace', id: r.id, doc: d.id, n: v.n, prevCurrent: prevCurrent, rev: r.rev };
    return { ok: true, key: key, version: nv };
  }
  function undoReplace(key) {
    var u = state.undo[key], r = u && recordById(u.id);
    if (!u) return { error: refuse('', 409, 'Nothing to undo.') };
    var err = undoGuard(u, r);
    if (err) return { error: err };
    var d = docById(u.doc);
    d.versions.pop(); d.versions[u.n - 1].voided = null; d.current = u.prevCurrent;
    bump(r); delete state.undo[key];
    addHistory(r.id, 'undo', 'undid the version replacement', ['Version ' + u.n + ' of “' + d.title + '” restored'], null);
    return { ok: true };
  }
  function apiDelete(r) {
    if (!can('clm.delete')) return { error: refuse('', 403, 'You need clm.delete to delete a contract.') };
    if (!r || r.deleted) return { error: refuse('', 404, 'This contract no longer exists.') };
    if (isAmend(r) && r.state === 'applied') return { error: refuse('appliedAmendmentNotDeletable', 409, 'An applied amendment cannot be deleted: its changes are on ' + ((parentOf(r) || {}).number || 'the contract') + '. Void it instead.') };
    if (!isAmend(r) && amendmentsOf(r).some(function (a) { return a.state === 'applied'; })) return { error: refuse('recordHasAppliedAmendments', 409, 'This contract has applied amendments, so it cannot be deleted. Archive it instead.') };
    var cascade = isAmend(r) ? [] : amendmentsOf(r);
    cascade.forEach(function (a) { a.deleted = true; bump(a); });
    r.deleted = true; bump(r); r.cascade = cascade.map(function (a) { return a.id; });
    var p = parentOf(r);
    if (p) { bump(p); r.parentRevAtDelete = p.rev; addHistory(p.id, 'deleted', 'deleted amendment ' + r.number, [amendKindLabel(r) + ', ' + stateLabel(r.state)], null, { source: r.id }); }
    return { ok: true, cascade: cascade.map(function (a) { return a.number; }) };
  }
  function apiUndoDelete(r) {
    if (!r || !r.deleted) return { error: refuse('', 409, 'Nothing to undo.') };
    if (isAmend(r)) {
      var p = parentOf(r);
      if (!p || p.deleted) return { error: refuse('', 409, 'Undo is no longer possible: the parent contract was deleted, so the amendment cannot come back on its own. Restore the contract first.') };
      if (archivedChain(r)) return { error: archivedRefusal(r) };
      if (p && r.parentRevAtDelete != null && p.rev !== r.parentRevAtDelete) return { error: refuse('', 409, 'Undo is no longer possible: ' + p.number + ' changed after the amendment was deleted. Reload to see its current state.') };
      if (OPEN_DONE.indexOf(r.state) < 0) { var c = g3Conflict(p, r.kind, r.id, UNSIGNED.indexOf(r.state) < 0); if (c) return { error: refuse('amendmentInProgress', 409, 'Undo is no longer possible: ' + inProgressMsg(c)) }; }
      r.deleted = false; r.parentRevAtDelete = null; bump(r); bump(p);
      addHistory(p.id, 'restored', 'restored amendment ' + r.number + ' (undo of delete)', [], null, { source: r.id });
      return { ok: true, restored: [] };
    }
    r.deleted = false; bump(r);
    var restored = (r.cascade || []).map(recordById).filter(Boolean);
    restored.forEach(function (a) { a.deleted = false; bump(a); });
    r.cascade = null;
    addHistory(r.id, 'restored', 'restored the contract (undo of delete)', restored.length ? ['Amendments restored: ' + restored.map(function (a) { return a.number; }).join(', ')] : []);
    return { ok: true, restored: restored.map(function (a) { return a.number; }) };
  }
  function copyPlan(r) {
    var t = typeById(r.typeId), e = entityById(r.entityId), def = defaultEntity();
    var carry = !r.counterpartyId || (can('clm.counterparties.view') && profileById(r.counterpartyId));
    var entOk = e && !e.deleted && e.active;
    var why = !e ? 'This contract has no legal entity' : 'The legal entity “' + e.legalName + '” is ' + (e.deleted ? 'deleted' : 'inactive');
    return {
      typeOk: !!t && !t.deleted && t.active, type: t,
      entityId: entOk ? e.id : def ? def.id : null, entityNote: entOk ? null : def ? why + ': the copy gets the default “' + def.legalName + '”.' : why + ' and there is no active default: the copy has none.',
      counterpartyId: carry ? r.counterpartyId : null, profileNote: carry ? null : 'The counterparty profile cannot be copied. Select an available profile before sending.'
    };
  }
  function apiCopy(r) {
    if (!can('clm.manage')) return { error: refuse('', 403, 'You need clm.manage to copy a contract.') };
    if (!r || r.deleted) return { error: refuse('', 404, 'This contract no longer exists.') };
    if (isAmend(r)) return { error: refuse('copyNotAllowed', 409, 'An amendment cannot be copied. Copy its contract or start a new amendment.') };
    var pl = copyPlan(r);
    if (!pl.typeOk) return { error: refuse('recordTypeInactive', 422, 'The record type “' + (pl.type ? pl.type.name : '') + '” is inactive, so the copy cannot be created. Activate it in Settings or ask an administrator.') };
    var seq = state.seq++, id = 'r' + seq + '-' + Date.now().toString(36);
    var c = rec(id, seq, r.title, r.description, r.typeId, pl.entityId, pl.counterpartyId, me(), r.amount, r.currency, r.effective, r.expiration, r.noticeValue, r.noticeUnit, nowStamp(), nowStamp());
    state.records.push(c);
    addHistory(c.id, 'copied', 'created the contract as a copy', ['Copied from ' + r.number, 'Owner: ' + owner(c.ownerId).name, 'Our legal entity: ' + (entityName(c.entityId) || 'none')].concat(pl.entityNote ? [pl.entityNote] : []).concat(pl.profileNote ? [pl.profileNote] : []), null, { source: r.id });
    var key = 'u' + (++undoSeq);
    state.undo[key] = { type: 'copy', id: c.id, rev: c.rev };
    return { ok: true, key: key, record: c, plan: pl };
  }
  function undoCopy(key) {
    var u = state.undo[key], c = u && recordById(u.id);
    if (!u) return { error: refuse('', 409, 'Nothing to undo.') };
    var err = undoGuard(u, c);
    if (err) return { error: err };
    c.deleted = true; delete state.undo[key];
    return { ok: true };
  }
  function renderS30() {
    var r = current();
    if (!can('clm.manage')) return shell(wsBase('s30', 'details', { body: accessDenied('clm.manage') }));
    if (!r || r.deleted) return shell(wsBase('s30', 'details', { body: missingRecord() }));
    var f = state.copyForm || (state.copyForm = { error: null });
    var pl = isAmend(r) ? null : copyPlan(r);
    var carried = ['Title and description', 'Record type' + (pl && !pl.typeOk ? ' (inactive: the copy is refused)' : ''), 'Value, Effective and Expiration dates, notice period', 'Counterparty' + (pl && pl.profileNote ? ' (not carried, see below)' : ''), 'Our legal entity' + (pl && pl.entityNote ? ' (replaced, see below)' : ''), 'You as the owner'];
    var notCarried = ['Documents and versions', 'Signature and state (the copy starts as Draft)', 'Termination and closure', 'Archive', 'History', 'Amendments'];
    var body = (isAmend(r) ? '<div class="alert alert-info" role="status" data-notice="copy-blocked" title="clm.errors.copyNotAllowed">' + icon('info') + '<div>An amendment cannot be copied.</div></div>' : '') + errorAlert(f.error) +
      (pl ? '<div class="form-grid form-grid-2"><div data-carried><div class="t-label">Carried</div><ul class="pkg-summary">' + carried.map(function (x) { return '<li>' + esc(x) + '</li>'; }).join('') + '</ul></div><div data-not-carried><div class="t-label">Not carried</div><ul class="pkg-summary">' + notCarried.map(function (x) { return '<li>' + esc(x) + '</li>'; }).join('') + '</ul></div></div>' +
        (pl.entityNote ? '<div class="alert alert-warning" role="status" data-copy-note="entity">' + icon('warn') + '<div>' + esc(pl.entityNote) + '</div></div>' : '') +
        (pl.profileNote ? '<div class="alert alert-warning" role="status" data-copy-note="counterparty">' + icon('warn') + '<div>' + esc(pl.profileNote) + '</div></div>' : '') +
        '<p class="t-hint" style="margin:0">The copy is a new Draft with a new number. It is not a revision or an amendment of ' + esc(r.number) + (r.archived ? ', and it is not archived' : '') + '. You can undo right after.</p>' : '');
    var back = state.dialogBack || 's4';
    var ov = modal('cp', 'Copy ' + r.number, esc(r.title), body,
      '<a class="btn btn-outline" href="#' + back + '" data-goto="' + back + '">Cancel</a><button type="button" class="btn btn-primary" data-act="copySubmit">' + icon('files') + ' Create copy</button>', 'copySubmit', 'data-cancel-goto="' + back + '"');
    return shell(wsBase('s30', 'details', { body: detailsBody(r, 'bg30'), overlay: ov, scrim: 'modal', tall: true }));
  }
  function corrInputs(r, f) {
    var v = f.values || {}, errs = f.errors || {}, out = '';
    function val(k) { return k in v ? v[k] : (r[k] == null ? '' : r[k]); }
    function inp(k, type) { return field(CORR_LABEL[k], 'co-' + k, '<input class="input" id="co-' + k + '" name="' + k + '"' + (type ? ' type="' + type + '"' : '') + ' value="' + esc(val(k)) + '"' + (errs[k] ? ' aria-invalid="true"' : '') + ' />', errs[k]); }
    var fs = corrFields(r);
    out += inp('title');
    out += field('Description', 'co-description', '<textarea class="textarea" id="co-description" name="description">' + esc(val('description')) + '</textarea>');
    out += field('Record type', 'co-typeId', sel('typeId', liveTypes().filter(function (t) { return t.active || t.id === r.typeId; }).map(function (t) { return [t.id, t.name + (t.active ? '' : ' (inactive)')]; }), val('typeId'), { id: 'co-typeId', invalid: !!errs.typeId }), errs.typeId);
    if (fs.indexOf('entityId') >= 0) {
      var ents = [['', 'None']].concat(activeEntities().map(function (e) { return [e.id, e.legalName]; }));
      var ce = entityById(r.entityId); if (ce && !ents.some(function (o) { return o[0] === ce.id; })) ents.push([ce.id, ce.legalName + (ce.deleted ? ' (deleted)' : ' (inactive)')]);
      out += field('Our legal entity', 'co-entityId', sel('entityId', ents, val('entityId'), { id: 'co-entityId', invalid: !!errs.entityId }), errs.entityId);
      if (can('clm.counterparties.view')) out += field('Counterparty', 'co-counterpartyId', sel('counterpartyId', profileOptions('Not selected'), val('counterpartyId'), { id: 'co-counterpartyId' }), errs.counterpartyId);
      out += field('Value', 'co-amount', '<div class="input-group"><input class="input" id="co-amount" name="amount" inputmode="decimal" value="' + esc(val('amount')) + '"' + (errs.amount ? ' aria-invalid="true"' : '') + ' />' + sel('currency', [['', 'Currency']].concat(CURRENCIES.map(function (c) { return [c, c]; })), val('currency'), { id: 'co-currency' }) + '</div>', errs.amount);
      out += field('Notice period', 'co-noticeValue', '<div class="input-group"><input class="input" id="co-noticeValue" name="noticeValue" inputmode="numeric" value="' + esc(val('noticeValue')) + '"' + (errs.noticeValue ? ' aria-invalid="true"' : '') + ' />' + sel('noticeUnit', UNITS, val('noticeUnit') || 'months', { id: 'co-noticeUnit' }) + '</div>', errs.noticeValue, 'Whole number from 0 to 3650.');
      out += inp('effective', 'date') + inp('expiration', 'date');
      if (fs.indexOf('terminationDate') >= 0) out += field('Termination date', 'co-terminationDate', '<input class="input" type="date" id="co-terminationDate" name="terminationDate" value="' + esc(val('terminationDate')) + '"' + (errs.terminationDate ? ' aria-invalid="true"' : '') + ' />', errs.terminationDate, 'Clear it to return a terminated contract to its dates.');
    }
    return out;
  }
  function renderS27() {
    var r = current();
    if (!can('clm.correct')) return shell(wsBase('s27', 'details', { body: accessDenied('clm.correct') }));
    if (!r || r.deleted) return shell(wsBase('s27', 'details', { body: missingRecord() }));
    var f = state.corrForm || (state.corrForm = { values: null, errors: {}, error: null });
    var blocked = archivedChain(r) ? archivedRefusal(r) : !correctable(r) ? refuse('correctionNotAllowed', 409, 'Only a signed contract, or a waiting or applied amendment, can be corrected.') : null;
    var errs = f.errors || {};
    var body = (blocked ? '<div class="alert alert-info" role="status" data-notice="correct-blocked" title="' + esc(blocked.key) + '">' + icon('info') + '<div>' + esc(blocked.msg) + '</div></div>' : '') + errorAlert(f.error) +
      '<p style="margin:0">' + (isAmend(r) ? 'On an amendment only the title, description and record type can be corrected. It never changes ' + esc((parentOf(r) || {}).number || 'its contract') + ' again.' : 'Fix what was entered wrong. Only the fields you change are saved, with your reason, in History. The signature snapshot is never rewritten.') + '</p>' +
      '<form data-form="correct" novalidate class="stack-3"><div class="form-grid form-grid-2">' + corrInputs(r, f) + '</div>' +
      field('Reason', 'co-reason', '<textarea class="textarea" id="co-reason" name="reason" maxlength="2000"' + (errs.reason ? ' aria-invalid="true"' : '') + '>' + esc((f.values || {}).reason || '') + '</textarea>', errs.reason, 'Required. Shown in History next to each field\'s before and after.', true) + '</form>';
    var back = state.dialogBack || 's4';
    var ov = modal('co', 'Correct data of ' + r.number, esc(r.title) + ' · ' + esc(stateLabel(r.state)), body,
      '<a class="btn btn-outline" href="#' + back + '" data-goto="' + back + '" data-act="correctReset">Cancel</a><button type="button" class="btn btn-primary" data-act="correctSubmit">' + icon('save') + ' Save correction</button>', 'correctSubmit', 'data-cancel-goto="' + back + '" data-cancel="correctReset"', true);
    return shell(wsBase('s27', 'details', { body: detailsBody(r, 'bg27'), overlay: ov, scrim: 'modal', tall: true }));
  }
  function renderS28() {
    var r = current();
    if (!can('clm.correct')) return shell(wsBase('s28', 'details', { body: accessDenied('clm.correct') }));
    if (!r || r.deleted) return shell(wsBase('s28', 'details', { body: missingRecord() }));
    var f = state.voidForm || (state.voidForm = { reason: '', error: null, errors: {} });
    var p = parentOf(r);
    var blocked = !isAmend(r) ? 'Main contracts are never voided. Use Correct data or Close.' : archivedChain(r) ? archivedRefusal(r).msg : r.voided ? 'This amendment is already voided.' : r.state !== 'applied' ? 'Only an applied amendment can be voided.' : null;
    var body = (blocked ? '<div class="alert alert-info" role="status" data-notice="void-blocked">' + icon('info') + '<div>' + esc(blocked) + '</div></div>' : '') + errorAlert(f.error) +
      (isAmend(r) ? '<dl class="kv"><dt>Amendment</dt><dd>' + esc(r.number + ' · ' + r.title) + '</dd><dt>Applied to</dt><dd>' + esc(p ? p.number : '—') + (r.appliedAt ? ' on <span class="num">' + esc(r.appliedAt.slice(0, 10)) + '</span>' : '') + '</dd><dt>Changes</dt><dd>' + changesHtml(r.appliedChanges) + '</dd></dl>' : '') +
      '<p style="margin:0" data-void-effect>Void marks the amendment as wrong. It stays Applied with its documents; the changes it made stay on ' + esc(p ? p.number : 'the contract') + '. To fix the contract, use Correct data on it.</p>' +
      '<form data-form="void" novalidate>' + field('Reason', 'vo-reason', '<textarea class="textarea" id="vo-reason" name="reason" maxlength="2000"' + (f.errors.reason ? ' aria-invalid="true"' : '') + '>' + esc(f.reason) + '</textarea>', f.errors.reason, 'Required, up to 2,000 characters.', true) + '</form>';
    var back = state.dialogBack || 's4';
    var ov = modal('vo', 'Void amendment ' + r.number + '?', esc(r.title), body,
      '<a class="btn btn-outline" href="#' + back + '" data-goto="' + back + '" data-act="voidReset">Cancel</a><button type="button" class="btn btn-destructive" data-act="voidSubmit">' + icon('ban') + ' Void amendment</button>', 'voidSubmit', 'data-cancel-goto="' + back + '" data-cancel="voidReset"');
    return shell(wsBase('s28', 'details', { body: detailsBody(r, 'bg28'), overlay: ov, scrim: 'modal', tall: true }));
  }
  function renderS29() {
    var r = current();
    if (!can('clm.correct')) return shell(wsBase('s29', 'documents', { body: accessDenied('clm.correct') }));
    if (!r || r.deleted) return shell(wsBase('s29', 'documents', { body: missingRecord() }));
    var f = state.replForm || (state.replForm = { docId: null, n: null, file: '', reason: '', error: null, errors: {} });
    var d = docById(f.docId) || docsFor(r.id).find(function (x) { return x.sig === 'signed'; }) || docsFor(r.id)[0];
    var v = d ? (f.n ? d.versions[f.n - 1] : curVer(d)) : null;
    var blocked = replaceRefusal(r, d, v);
    var body = (blocked ? '<div class="alert alert-info" role="status" data-notice="replace-blocked" title="' + esc(blocked.key) + '">' + icon('info') + '<div>' + esc(blocked.msg) + '</div></div>' : '') + errorAlert(f.error) +
      (v ? '<div class="preview-box">' + icon('file') + '<div><b>' + esc(d.title) + '</b> · version ' + v.n + (v.signedCopy ? ' · <span class="badge badge-success">Signed copy</span>' : '') + '<div class="t-hint">' + esc(v.fileName) + ' · ' + fmtSize(v.size) + '</div></div></div>' : '') +
      '<form data-form="replace" novalidate class="stack-3">' +
      field('Corrected file', 'rp-file', sel('file', [['', 'Choose a file']].concat(FILES.map(function (x, i) { return [String(i), x.name + ' · ' + fmtSize(x.size)]; })), f.file, { id: 'rp-file', invalid: !!f.errors.file }), f.errors.file, 'Max ' + MAX_UPLOAD_MB + ' MB.' + (v && v.signedCopy ? ' A signed copy is replaced by a PDF, PNG or JPEG file; the signature snapshot is copied unchanged.' : ''), true) +
      field('Reason', 'rp-reason', '<textarea class="textarea" id="rp-reason" name="reason" maxlength="2000"' + (f.errors.reason ? ' aria-invalid="true"' : '') + '>' + esc(f.reason) + '</textarea>', f.errors.reason, 'Required. The replaced version stays, marked Voided with this reason.', true) + '</form>' +
      '<p class="t-hint" style="margin:0">The new version becomes current if the replaced one was. State, signature data and amendments are not touched.</p>';
    var ov = modal('rp', 'Replace version' + (v ? ' ' + v.n : ''), esc(d ? d.title : ''), body,
      '<a class="btn btn-outline" href="#s16" data-goto="s16" data-act="replaceReset">Cancel</a><button type="button" class="btn btn-primary" data-act="replaceSubmit">' + icon('refresh') + ' Replace version</button>', 'replaceSubmit', 'data-cancel-goto="s16" data-cancel="replaceReset"');
    return shell(wsBase('s29', 'documents', { body: documentsBody(r), overlay: ov, scrim: 'modal', tall: true }));
  }

  /* ── rendering ───────────────────────────────────────────── */
  /* Phase 4 uses only fictional files. The extraction button simulates a worker tick. */
  var IMPORT_FILES = [
    { name: 'Juniper freight framework.pdf', size: 781000, text: 'Pallet pooling and intermodal freight. Delivery windows include overnight consolidation.' },
    { name: 'Maple maintenance terms.docx', size: 67000, text: 'Preventive maintenance includes a vibration survey and quarterly calibration.' },
    { name: 'Larkspur executed scan.pdf', size: 1730000, unavailable: 'No text layer. OCR is disabled.' },
    { name: 'Cedar service addendum.pdf', size: 340000, failOnce: true, text: 'Emergency callouts cover chilled storage and refrigeration servicing.' },
    { name: 'Oversize contract scan.pdf', size: 31400000 },
    { name: 'Birch tender bundle.pdf', size: 2400000, slow: true, partial: true, truncated: true, text: 'Tender bundle for cold storage racking with seismic bracing and spare parts.', tail: 'Penalty schedule for zeppelin freight.' }
  ];

  function importFile(batch, row) {
    if (!can('clm.manage') || (row.signed && !can('clm.sign'))) return refuse('', 403, 'You do not have permission to import this file.');
    var replay = importReplay(batch, row);
    if (replay && replay.error) return replay.error;
    if (replay) { row.recordId = replay.record.id; row.undoKey = replay.undoKey; row.replayed = true; return null; }
    var file = IMPORT_FILES[row.file], type = activeTypes().find(function (t) { return t.id === batch.typeId; });
    var entity = batch.entityId === 'default' ? defaultEntity() : entityById(batch.entityId);
    var profile = can('clm.counterparties.view') ? profileById(batch.counterpartyId) : null;
    if (!file) return refuse('fileTypeUnsupported', 422, 'Choose a sample file.');
    if (!type) return refuse('recordTypeInvalid', 422, 'Choose an active record type for the batch.');
    if (batch.counterpartyId && !profile) return refuse('counterpartyInvalid', 422, 'Choose an available counterparty profile.');
    if (entity && (!entity.active || entity.deleted || state.flags.noEntity)) return refuse('legalEntityUnavailable', 422, 'Choose an active legal entity.');
    if (batch.entityId && batch.entityId !== 'default' && !entity) return refuse('legalEntityInvalid', 422, 'Choose an available legal entity.');
    if ((row.signed ? SIGNED_EXT : ['pdf', 'docx']).indexOf(ext(file.name)) < 0) return refuse('fileTypeUnsupported', 422, row.signed ? 'Use an executed PDF or scan.' : 'Use a PDF or DOCX.');
    if (row.signed && !row.signedOn) return refuse('signedOnRequired', 422, 'Enter the signed-on date.');
    if (row.signed && row.signedOn > addDays(state.today, 1)) return refuse('signedOnInFuture', 422, 'The signed-on date cannot be later than tomorrow.');
    if (row.signed && !profile) return refuse('counterpartyRequired', 422, 'Choose a counterparty profile for the signed import.');
    if (row.signed && !entity) return refuse('legalEntityRequired', 422, 'Choose our legal entity for the signed import.');
    if (row.effective && row.expiration && row.expiration < row.effective) return refuse('dateRangeInvalid', 422, 'Expiration must be on or after the Effective Date.');
    if (state.flags.guard) return refuse('attachmentGuardUnavailable', 503, 'File storage is unavailable. Retry once access checks are restored.');
    if (file.size > MAX_UPLOAD_MB * 1000000 || state.flags.tooLarge) return refuse('fileTooLarge', 413, 'File exceeds the ' + MAX_UPLOAD_MB + ' MB limit.');
    if (state.flags.quota) return refuse('storageQuotaExceeded', 413, 'The workspace storage quota has been reached.');

    var seq = state.seq++, id = 'r' + seq, at = nowStamp();
    var r = rec(id, seq, stem(file.name), null, type.id, entity ? entity.id : null, profile ? profile.id : null, me(), null, null, row.effective || null, row.expiration || null, null, null, at, at);
    r.source = 'import';
    r.needsReview = true;
    r.importKey = row.importKey;
    r.importBy = me();
    r.importFingerprint = importFingerprint(batch, row);
    var v = row.signed ? sver(1, file.name, file.size, me(), at, null, snapshotFrom(entity, r, row.signedOn)) : ver(1, file.name, file.size, me(), at, null);
    v.origin = 'import';
    var d = doc('import-' + id, id, 'contract', r.title, [v]);
    d.inPackage = true;
    d.isPrimary = true;
    d.order = 1;
    if (row.signed) {
      d.sig = 'signed';
      d.signedOn = row.signedOn;
      r.state = dateState(r);
    }
    state.records.push(r);
    state.documents.push(d);
    requestText(d, v, me());
    addHistory(id, 'created', row.signed ? 'imported the executed contract' : 'imported a draft contract', [file.name, 'Needs review'], null);
    var key = 'u' + (++undoSeq);
    state.undo[key] = { type: 'import', id: id, rev: r.rev };
    if (state.flags.importLost) return refuse('', 0, 'No response from the server. Retry: the same import key is sent, so this file is not imported twice.');
    row.undoKey = key;
    row.recordId = id;
    return null;
  }

  var importKeySeq = 0;
  function newImportKey() { return 'ik-' + (++importKeySeq) + '-' + Date.now().toString(36); }
  function importFingerprint(batch, row) {
    return JSON.stringify([row.file, batch.typeId, batch.counterpartyId || '', batch.entityId || '', !!row.signed, row.signed ? row.signedOn || '' : '', row.effective || '', row.expiration || '']);
  }
  function importReplay(batch, row) {
    var prior = state.records.find(function (x) { return x.importKey && x.importKey === row.importKey && x.importBy === me(); });
    if (!prior) return null;
    if (prior.importFingerprint !== importFingerprint(batch, row)) return { error: refuse('idempotencyKeyReused', 409, 'This file was already sent with other settings and imported as ' + prior.number + '. Restore those settings to see it, or clear the row to import the file again.') };
    if (prior.deleted) return { error: refuse('importDeleted', 409, prior.number + ' was imported from this file and later deleted. Restore it or import the file again as a new contract.') };
    var undoKey = Object.keys(state.undo).find(function (k) { return state.undo[k].type === 'import' && state.undo[k].id === prior.id; });
    return { record: prior, undoKey: undoKey || null };
  }
  function importRowDeleted(row) { var r = row.recordId && recordById(row.recordId); return !!r && r.deleted; }

  function importRowHtml(row, i) {
    var file = IMPORT_FILES[row.file], r = row.recordId && recordById(row.recordId), prefix = 'im-' + i;
    var done = r && !r.deleted;
    if (r && r.deleted) {
      return '<fieldset class="card card-pad stack-2" data-import-row="' + i + '" data-row-state="deleted"><legend>' + esc(file.name) + '</legend>' +
        '<div class="row wrap"><span class="t-hint">' + fmtSize(file.size) + '</span><span class="badge badge-neutral">Deleted</span></div>' +
        '<p class="t-hint" style="margin:0">' + esc(r.number) + ' was imported from this file and deleted afterwards. Restore it, or import the file again as a new contract.</p>' + errorAlert(row.error) +
        '<div class="row">' + (can('clm.delete') && !isAmend(r) ? '<button type="button" class="btn btn-outline btn-sm" data-act="restoreImported" data-i="' + i + '">Restore ' + esc(r.number) + '</button>' : '') +
        '<button type="button" class="btn btn-ghost btn-sm" data-act="reimportRow" data-i="' + i + '">Import again as a new contract</button></div></fieldset>';
    }
    return '<fieldset class="card card-pad stack-2" data-import-row="' + i + '" data-row-state="' + (done ? 'done' : row.error ? 'failed' : 'waiting') + '"><legend>' + esc(file.name) + '</legend>' +
      '<div class="row wrap"><span class="t-hint">' + fmtSize(file.size) + '</span>' +
      (done ? stateBadge(r) + '<a class="link" href="#s4" data-goto="s4" data-act="openRecord" data-id="' + r.id + '">' + r.number + '</a>' +
        (state.undo[row.undoKey] ? '<button type="button" class="btn btn-outline btn-sm" data-act="undoImport" data-i="' + i + '">Undo import</button>' : '') :
        '<span class="badge badge-' + (row.error ? 'warning">Failed' : 'neutral">Waiting') + '</span>') + '</div>' +
      (done ? '' : '<div class="form-grid form-grid-2">' +
        (can('clm.sign') ? '<label><input type="checkbox" id="' + prefix + '-signed" name="' + prefix + '-signed"' + (row.signed ? ' checked' : '') + '> Already signed</label>' : '') +
        (row.signed && can('clm.sign') ? importDate(prefix + '-signedOn', 'Signed on', row.signedOn) : '') +
        importDate(prefix + '-effective', 'Effective date', row.effective) + importDate(prefix + '-expiration', 'Expiration date', row.expiration) + '</div>' +
        errorAlert(row.error) + '<div class="row"><button type="button" class="btn btn-outline btn-sm" data-act="importOne" data-i="' + i + '">' + (row.error ? 'Retry file' : 'Import file') + '</button>' +
        '<button type="button" class="btn btn-ghost btn-sm" data-act="removeImportFile" data-i="' + i + '">Remove</button></div>') + '</fieldset>';
  }

  function importDate(id, label, value) {
    return field(label, id, '<input class="input" type="date" id="' + id + '" name="' + id + '" value="' + esc(value || '') + '">');
  }

  function renderS31() {
    var base = { screen: 's31', nav: 'contracts', url: '/backend/clm/records/import', crumbs: [['Contracts', 's1'], ['Import']] };
    if (!can('clm.manage')) return shell(Object.assign(base, { body: accessDenied('clm.manage') }));
    var b = state.importBatch, types = activeTypes();
    var body = '<div class="stack-4"><h1 class="page-title">Import contracts</h1><p class="muted">Add up to 20 files. Import drafts from PDF or DOCX, or record an executed PDF or scan.</p>' +
      alertBox('s31') + (!types.length ? '<div class="alert alert-warning" data-notice="import-no-type">No active record type. ' + (can('clm.settings.manage') ? '<a class="link" href="#s9" data-goto="s9">Enable one in Settings → Record types</a>.' : 'Ask an administrator to enable a contract type.') + '</div>' : '') +
      '<form data-form="importBatch" class="stack-4"><div class="form-grid form-grid-2">' +
      field('Record type', 'im-type', sel('typeId', [['', 'Choose a record type']].concat(types.map(function (t) { return [t.id, t.name]; })), b.typeId, { id: 'im-type' })) +
      (can('clm.counterparties.view') ? field('Counterparty profile', 'im-cp', sel('counterpartyId', profileOptions('Not selected'), b.counterpartyId, { id: 'im-cp' })) : '') +
      field('Our legal entity', 'im-entity', sel('entityId', [['default', (defaultEntity() || {}).legalName || 'Use default if available'], ['', 'None']].concat(activeEntities().map(function (e) { return [e.id, e.legalName]; })), b.entityId, { id: 'im-entity' })) +
      '</div><div class="test-state row wrap"><strong>Test state</strong>' +
      field('Sample file', 'im-sample', sel('sample', IMPORT_FILES.map(function (f, i) { return [String(i), f.name]; }), b.sample, { id: 'im-sample' })) +
      '<button class="btn btn-outline" type="button" data-act="addImportFile"' + (b.rows.length >= 20 ? ' disabled' : '') + '>Add sample file</button></div>' +
      '<div class="stack-3">' + (b.rows.length ? b.rows.map(importRowHtml).join('') : '<p class="muted">No files in this batch. Add a sample to start.</p>') + '</div>' +
      '<div class="row wrap"><button class="btn btn-primary" type="submit"' + (b.rows.every(function (r) { return r.recordId; }) ? ' disabled' : '') + '>Import batch</button>' +
      (b.rows.some(importRowDeleted) ? '<span class="t-hint" data-notice="import-deleted-rows">Rows whose contract was deleted are skipped. Restore each one or import it again.</span>' : '') +
      '<a class="btn btn-outline" href="#s1" data-goto="s1" data-act="reviewImports">View imports needing review</a><a class="link" href="#s1" data-goto="s1">Back to contracts</a></div></form></div>';
    return shell(Object.assign(base, { body: body }));
  }

  function captureImport(form) {
    var b = state.importBatch, v = collect(form);
    b.typeId = v.typeId || '';
    b.counterpartyId = can('clm.counterparties.view') ? v.counterpartyId || '' : '';
    b.entityId = v.entityId == null ? 'default' : v.entityId;
    b.sample = Number(v.sample || 0);
    b.rows.forEach(function (row, i) {
      if (row.recordId) return;
      var prefix = 'im-' + i + '-';
      row.signed = can('clm.sign') && !!form.elements[prefix + 'signed'] && form.elements[prefix + 'signed'].checked;
      ['signedOn', 'effective', 'expiration'].forEach(function (k) {
        if (form.elements[prefix + k]) row[k] = v[prefix + k] || '';
      });
    });
  }

  function importsForm() { return document.querySelector('form[data-form="importBatch"]'); }

  function showsReview(r) { return !!r.needsReview && r.state !== 'cancelled'; }
  function importReviewBanner(r) {
    if (!showsReview(r)) return '';
    var fields = [];
    if (!r.counterpartyId) fields.push('counterparty');
    if (!r.entityId) fields.push('our legal entity');
    if (!r.effective) fields.push('effective date');
    if (!r.expiration) fields.push('expiration date');
    var blocked = isSigned(r) ? 'starting an amendment' : 'sending it for signature or recording a signature';
    var who = canConfirmImport(r) || archivedChain(r) ? '' : '<div class="t-hint" data-review-who>' + (isSigned(r) ? 'A user with clm.sign confirms a signed import.' : 'A user with clm.manage confirms the import.') + '</div>';
    return '<div class="alert alert-warning" role="status" data-banner="import-review"><div class="grow"><strong>Needs review</strong><div>' +
      (fields.length ? 'Missing metadata: ' + fields.join(', ') + '. ' : '') + 'Check the imported metadata, then confirm the import before ' + blocked + '.</div>' + who + '</div>' +
      (canConfirmImport(r) ? '<button class="btn btn-outline btn-sm" type="button" data-act="confirmImport">Confirm import</button>' : '') + '</div>';
  }

  function canConfirmImport(r) { return !!r && !r.deleted && !!r.needsReview && r.state !== 'cancelled' && !archivedChain(r) && can('clm.manage') && (!isSigned(r) || can('clm.sign')); }
  function textStatus(v) { return v.textStatus || 'pending'; }

  /* Phase 4 text pipeline (spec 4 E1 to E5, E16). A version written in phase 4 is requested at once;
   * versions stored earlier wait for the backfill. A request is a generation: a worker result is
   * written only to versions still carrying that generation, so a retry or a void makes it stale. */
  var TEXT_REASON = {
    unsupported_type: 'This file type has no extractable text.',
    no_text_layer_ocr_disabled: 'No text layer, and OCR is disabled.',
    too_large: 'The file is too large to extract.',
    encrypted_pdf: 'The PDF is encrypted.',
    timeout: 'Extraction did not finish in time.',
    extraction_unavailable: 'No text extractor serves this store.',
    extraction_failed: 'The extraction failed.',
    not_readable: 'The file could not be read as the requesting user.',
    no_authorized_actor: 'Neither the uploader nor the owner can view contracts any more. A retry runs as you.'
  };
  var TEXT_MAX_POLLS = 3;
  var textReqSeq = 0, textRowSeq = 0;
  function storeRefOf(d, v) { if (!v.storeRef) v.storeRef = d.id + ':' + v.n; return v.storeRef; }
  function versionLive(d, v) { var r = d && recordById(d.recordId); return !!(r && !r.deleted && !d.deleted && v && d.versions.indexOf(v) >= 0 && !v.voided); }
  function sameBytes(ref) {
    var out = [];
    state.documents.forEach(function (d) { d.versions.forEach(function (v) { if (storeRefOf(d, v) === ref) out.push({ d: d, v: v }); }); });
    return out;
  }
  function canActAs(userId) { var u = USERS[userId]; return !!u && u.clm && u.active; }
  function openTextJob(ref) { return state.textJobs.find(function (j) { return !j.done && j.storeRef === ref; }) || null; }
  function textStale(v) {
    if (textStatus(v) !== 'pending') return false;
    return !v.textRequestedAt || state.flags.textStale || !state.textJobs.some(function (j) { return !j.done && j.id === v.textRequestId; });
  }
  function setTextPending(v, job) {
    v.textStatus = 'pending'; v.textReason = null; v.textRequestedAt = job.requestedAt; v.textRequestId = job.id; v.textActor = job.actor;
    v.textTruncated = false; v.textPartial = false; v.extractedText = null;
    if (v.textRowId) { delete state.textIndex[v.textRowId]; v.textRowId = null; }
  }
  function writeTextRow(d, v) {
    if (v.textRowId) delete state.textIndex[v.textRowId];
    v.textRowId = 'vt' + (++textRowSeq);
    state.textIndex[v.textRowId] = { docId: d.id, n: v.n, tokens: indexTokens(v.extractedText, true) };
  }
  function copyText(d, v, src) {
    v.textStatus = textStatus(src); v.textReason = src.textReason || null; v.extractedText = src.extractedText || null;
    v.textTruncated = !!src.textTruncated; v.textPartial = !!src.textPartial;
    v.textRequestedAt = src.textRequestedAt || null; v.textRequestId = src.textRequestId || null; v.textSyncedAt = nowStamp();
    if (v.textStatus === 'ready') writeTextRow(d, v);
  }
  function requestText(d, v, actor, force) {
    if (!versionLive(d, v) || textStatus(v) === 'ready') return null;
    var ref = storeRefOf(d, v);
    var twin = sameBytes(ref).find(function (x) { return x.v !== v && textStatus(x.v) === 'ready' && versionLive(x.d, x.v); });
    if (twin) { copyText(d, v, twin.v); return 'copied'; }
    var job = force ? null : openTextJob(ref);
    if (job) { setTextPending(v, job); return 'joined'; }
    job = { id: 'tx' + (++textReqSeq), storeRef: ref, actor: actor, requestedAt: nowStamp(), polls: 0, done: false };
    state.textJobs.push(job);
    setTextPending(v, job);
    sameBytes(ref).forEach(function (x) { if (x.v !== v && versionLive(x.d, x.v) && textStatus(x.v) === 'pending' && !x.v.textRequestedAt) setTextPending(x.v, job); });
    return 'requested';
  }
  function reuseText(target, sv, pickDoc, pickVer) {
    sv.storeRef = storeRefOf(pickDoc, pickVer);
    var status = textStatus(pickVer), job = pickVer.textRequestId && state.textJobs.find(function (j) { return !j.done && j.id === pickVer.textRequestId; });
    if (status === 'ready' || status === 'failed' || status === 'unavailable') copyText(target, sv, pickVer);
    else if (job) setTextPending(sv, job);
    else requestText(target, sv, me());
  }
  function pollText(job, v) {
    var file = IMPORT_FILES.find(function (f) { return f.name === v.fileName; });
    if (!canActAs(job.actor)) return { status: 'failed', reason: 'not_readable' };
    if (file && file.slow && job.polls === 0) return { status: 'pending' };
    if (file && file.failOnce && !state.textFailedOnce[job.storeRef]) { state.textFailedOnce[job.storeRef] = true; return { status: 'failed', reason: 'extraction_failed' }; }
    if ((file && file.unavailable) || ['png', 'jpeg', 'jpg'].indexOf(ext(v.fileName)) >= 0) return { status: 'unavailable', reason: 'no_text_layer_ocr_disabled' };
    var text = file ? file.text || '' : v.fileName === 'Velloran_supply_agreement_draft.docx' ? 'Rail freight and reusable transit packaging.' : v.fileName.replace(/[_\.]/g, ' ');
    if (file && file.tail) text += ' ' + new Array(3501).join('annex ') + file.tail;
    return { status: 'ready', text: text.slice(0, 500000), truncated: !!(file && file.truncated), partial: !!(file && file.partial) };
  }
  function applyTextResult(d, v, res) {
    v.textSyncedAt = nowStamp();
    if (res.status === 'ready') {
      v.textStatus = 'ready'; v.textReason = null; v.extractedText = res.text; v.textTruncated = res.truncated; v.textPartial = res.partial;
      writeTextRow(d, v);
      return;
    }
    v.textStatus = res.status; v.textReason = res.reason; v.extractedText = null;
  }
  function textMembers(job) {
    var out = [];
    state.documents.forEach(function (d) { d.versions.forEach(function (v) { if (v.textRequestId === job.id && textStatus(v) === 'pending' && versionLive(d, v)) out.push({ d: d, v: v }); }); });
    return out;
  }
  function runTextWorker() {
    var counts = { ready: 0, failed: 0, unavailable: 0, pending: 0, ignored: 0 };
    state.textJobs.forEach(function (job) {
      if (job.done) return;
      var members = textMembers(job);
      if (!members.length) { job.done = true; counts.ignored++; return; }
      var res = pollText(job, members[0].v);
      if (res.status === 'pending') {
        job.polls++;
        if (job.polls < TEXT_MAX_POLLS) { counts.pending++; return; }
        res = { status: 'failed', reason: 'timeout' };
      }
      job.done = true;
      members.forEach(function (m) { applyTextResult(m.d, m.v, res); });
      counts[res.status]++;
    });
    state.textLog = 'Text worker: ' + counts.ready + ' ready, ' + counts.failed + ' failed, ' + counts.unavailable + ' unavailable, ' + counts.pending + ' still pending, ' + counts.ignored + ' stale results ignored.';
    return counts;
  }
  function runTextBackfill() {
    var out = { requested: 0, joined: 0, copied: 0, noActor: 0 };
    state.documents.forEach(function (d) {
      var r = recordById(d.recordId);
      d.versions.forEach(function (v) {
        if (!versionLive(d, v) || textStatus(v) !== 'pending' || v.textRequestedAt) return;
        var actor = canActAs(v.by) ? v.by : r && canActAs(r.ownerId) ? r.ownerId : null;
        if (!actor) { v.textStatus = 'failed'; v.textReason = 'no_authorized_actor'; v.textSyncedAt = nowStamp(); out.noActor++; return; }
        var how = requestText(d, v, actor);
        if (how) out[how]++;
      });
    });
    state.textLog = 'Backfill: ' + out.requested + ' requested, ' + out.joined + ' joined a request for the same file, ' + out.copied + ' copied from ready text, ' + out.noActor + ' without an authorized actor.';
    return out;
  }
  function textStatusHtml(d, v) {
    var status = textStatus(v), label = { pending: 'Text pending', ready: 'Text searchable', failed: 'Extraction failed', unavailable: 'Text unavailable' }[status];
    var stale = textStale(v), live = versionLive(d, v);
    var retry = can('clm.manage') && live && (status === 'failed' || status === 'unavailable' || stale);
    var note = status === 'pending' ? (v.textRequestedAt ? 'Requested ' + v.textRequestedAt + (stale ? '; no result after 10 minutes.' : '.') : 'Stored before text extraction; queued by the backfill.') : v.textReason ? TEXT_REASON[v.textReason] || v.textReason : '';
    return '<div class="row wrap" data-text-status="' + status + '"' + (v.textReason ? ' data-text-reason="' + esc(v.textReason) + '"' : '') + '><span class="badge badge-' + (status === 'ready' ? 'success' : status === 'failed' ? 'warning' : 'neutral') + '">' + label + '</span>' +
      (status === 'ready' && v.textPartial ? '<span class="badge badge-neutral" data-text-flag="partial" title="The extractor read only part of the file">Partial text</span>' : '') +
      (status === 'ready' && v.textTruncated ? '<span class="badge badge-neutral" data-text-flag="truncated" title="Stored text stops at 500,000 characters">Truncated</span>' : '') +
      (note && live ? '<span class="t-hint">' + esc(note) + '</span>' : '') +
      (status === 'ready' && live ? '<span class="t-hint">Search reads the first 20,000 characters of each version.</span>' : '') +
      (retry ? '<button class="btn btn-outline btn-sm" type="button" data-act="retryText" data-id="' + d.id + '" data-n="' + v.n + '">Retry text extraction</button>' : '') + '</div>';
  }

  /* List search (spec 4 E6, E14, E15): one lookup per source, all query words inside that source,
   * then a live scoped join to records. Record and profile tokens are rewritten by their own
   * commands; text rows can lag after a void or delete, so the join decides visibility. */
  var SEARCH = { minToken: 3, maxFieldChars: 20000, maxTokensPerField: 5000, maxQueryTerms: 10 };
  function searchWords(text) { return (String(text || '').toLowerCase().match(/[\p{L}\p{N}]+/gu) || []).filter(function (w) { return w.length >= SEARCH.minToken; }); }
  function indexTokens(text, longText) {
    var out = new Set(), list = searchWords(String(text || '').slice(0, SEARCH.maxFieldChars));
    for (var i = 0; i < list.length && out.size < SEARCH.maxTokensPerField; i++) {
      if (longText) { out.add(list[i]); continue; }
      for (var len = SEARCH.minToken; len <= list[i].length; len++) out.add(list[i].slice(0, len));
    }
    return out;
  }
  function queryTerms(q) {
    var seen = [];
    searchWords(q).forEach(function (w) { if (seen.indexOf(w) < 0) seen.push(w); });
    return seen.slice(0, SEARCH.maxQueryTerms);
  }
  function coversAll(tokens, terms) { return terms.every(function (t) { return tokens.has(t); }); }
  function listSearchIds(q) {
    var terms = queryTerms(q), ids = new Set();
    if (!terms.length) return ids;
    var live = liveRecords();
    live.forEach(function (r) { if (coversAll(indexTokens([r.number, r.title, r.description || ''].join(' '), false), terms)) ids.add(r.id); });
    Object.keys(state.textIndex).forEach(function (rowId) {
      var row = state.textIndex[rowId];
      if (!coversAll(row.tokens, terms)) return;
      var d = docById(row.docId), v = d && d.versions[row.n - 1];
      if (!v || v.textRowId !== rowId || textStatus(v) !== 'ready' || !versionLive(d, v)) return;
      ids.add(d.recordId);
    });
    if (can('clm.counterparties.view')) {
      state.profiles.forEach(function (p) {
        if (p.deleted || !coversAll(indexTokens(p.name, false), terms)) return;
        live.forEach(function (r) { if (r.counterpartyId === p.id) ids.add(r.id); });
      });
    }
    return ids;
  }

  var R = { s31: renderS31, s1: renderS1, s2a: renderS2a, s2b: renderS2b, s2c: renderS2c, s3: renderS3, s4: renderS4, s17: renderS17, s5: renderS5, s6: renderS6, s15: renderS15, s16: renderS16, s7: renderS7, s8: renderS8, s9list: renderS9list, s9form: renderS9form, s10list: renderS10list, s10form: renderS10form, s11: renderS11, s12: renderS12, s13: renderS13, s14: renderS14, s18: renderS18, s19: renderS19, s20: renderS20, s21: renderS21, s22: renderS22, s23: renderS23, s24: renderS24, s25: renderS25, s26: renderS26, s27: renderS27, s28: renderS28, s29: renderS29, s30: renderS30 };
  function renderFrame(key) {
    var el = document.querySelector('[data-frame="' + key + '"]');
    if (!el) return;
    var layer = el.querySelector('.anno-pin-layer');
    el.innerHTML = R[key]();
    if (layer) el.appendChild(layer);
  }
  function renderAll() {
    Object.keys(R).forEach(renderFrame);
    var rs = document.getElementById('role-select'); if (rs) rs.value = state.role;
    document.querySelectorAll('[data-flag]').forEach(function (cb) { cb.checked = !!state.flags[cb.getAttribute('data-flag')]; });

    try { window.dispatchEvent(new Event('resize')); } catch (err) { return; }
  }
  function go(id) {
    var frame = document.querySelector('.frame');
    var a = document.createElement('a');
    a.setAttribute('data-goto', id); a.href = '#' + id; a.style.display = 'none';
    frame.appendChild(a); a.click(); a.remove();
    focusDialogSoon(id);
  }
  function focusDialogSoon(id) {
    setTimeout(function () {
      var sec = document.getElementById(id);
      var dlg = sec && sec.querySelector('[data-dialog]');
      if (!dlg) return;
      var f = dlg.querySelector('input:not([type=hidden]):not([readonly]), select, textarea, button');
      if (f) f.focus({ preventScroll: true });
    }, 60);
  }
  function collect(form) {
    var o = {};
    new FormData(form).forEach(function (v, k) { o[k] = typeof v === 'string' ? v : ''; });
    return o;
  }
  function refocus(id) {
    var el = document.getElementById(id);
    if (!el) return;
    el.focus({ preventScroll: true });
    var len = el.value.length;
    try { el.setSelectionRange(len, len); } catch (err) { return; }
  }

  /* ── phase 2 commands (simulated server: refusal order of spec 2 API Contracts) ── */
  var undoSeq = 0;
  function stateLine(from, to, why) { return 'Contract state: ' + stateLabel(from) + ' → ' + stateLabel(to) + (why ? ' (' + why + ')' : ''); }
  function apiTransition(r, action, extra) {
    if (!can('clm.manage')) return { error: refuse('', 403, 'You need clm.manage for this action.') };
    if (archivedChain(r)) return { error: archivedRefusal(r) };
    if (action === 'confirm_import') {
      if (!r.needsReview) return { error: refuse('invalidTransition', 409, 'This contract has no import to confirm.') };
      if (r.state === 'cancelled') return { error: refuse('recordReadOnly', 409, readOnlyMsg(r)) };
      if (!canConfirmImport(r)) return { error: refuse('', 403, 'A signer must confirm a signed import.') };
      var importKey = 'u' + (++undoSeq);
      r.needsReview = false;
      bump(r);
      state.undo[importKey] = { type: 'transition', id: r.id, action: action, before: { needsReview: true, state: r.state }, rev: r.rev };
      addHistory(r.id, 'updated', 'confirmed the import', ['Needs review cleared'], null);
      return { ok: true, key: importKey };
    }
    if (action === 'record_signature' || action === 'confirm_extension' || !actionFits(r, action)) {
      return { error: refuse('invalidTransition', 409, '“' + (ACTION_LABEL[action] || action) + '” is not possible while the contract is ' + stateLabel(r.state) + (action === 'confirm_reviewed' && r.state === 'draft' ? ' and already reviewed' : '') + '. Reload to see its current state.') };
    }
    if (reviewBlocks(r, action)) return { error: reviewRefusal() };
    if (action === 'send_to_signature') {
      var g = guardItems(r, 'send');
      if (g.length) return { error: Object.assign(refuse(g[0].key, 422, g.map(function (x) { return x.msg; }).join(' ')), { guard: g }) };
    }
    var reason = extra && extra.closureReason ? String(extra.closureReason).trim() : '';
    if (action === 'close' && reason.length > 2000) return { error: refuse('', 422, 'The closure reason can have at most 2,000 characters.') };
    var before = { sentParty: r.sentParty || null, state: r.state, stateChangedAt: r.stateChangedAt, legacy: r.legacy, closureReason: r.closureReason };
    if (action === 'send_to_signature') r.sentParty = snapshotFrom(null, r, null).counterparty;
    if (action === 'return_to_review' || action === 'cancel') r.sentParty = null;
    if (action !== 'confirm_reviewed') { r.state = TARGET[action]; r.stateChangedAt = nowStamp(); }
    r.legacy = false;
    if (action === 'close') r.closureReason = reason || null;
    bump(r);
    var lines = action === 'confirm_reviewed' ? ['Not reviewed flag cleared; stays Draft'] : [stateLine(before.state, r.state)];
    if (before.legacy && action !== 'confirm_reviewed') lines.push('Not reviewed flag cleared');
    addHistory(r.id, 'state', ACTION_DONE[action], lines, action === 'close' ? reason || null : null, { flow: true });
    var parentRev = null, pa = action === 'cancel' && parentOf(r);
    if (pa) {
      bump(pa); parentRev = pa.rev;
      addHistory(pa.id, 'amendment', 'cancelled amendment ' + r.number, [amendKindLabel(r) + ', ' + stateLine(before.state, 'cancelled')].concat(inAmendment(pa) ? [] : ['No open amendment left: "In amendment" cleared']), null, { source: r.id });
    }
    var key = 'u' + (++undoSeq);
    state.undo[key] = { type: 'transition', id: r.id, action: action, before: before, rev: r.rev, parentRev: parentRev };
    return { ok: true, key: key };
  }
  function undoGuard(u, r) {
    if (!r || r.deleted) return refuse('', 404, 'This contract no longer exists.');
    if (archivedChain(r)) return archivedRefusal(r);
    if (r.rev !== u.rev) return refuse('', 409, 'Undo is no longer possible: the contract changed after this action. Reload to see its current state.');
    var pa = parentOf(r);
    if (isAmend(r) && (u.parentRev != null || (u.before && UNSIGNED.indexOf(u.before.state) >= 0))) {
      if (!pa || pa.deleted) return refuse('', 409, 'Undo is no longer possible: the parent contract no longer exists.');
      if (u.parentRev != null && pa.rev !== u.parentRev) return refuse('', 409, 'Undo is no longer possible: ' + pa.number + ' changed after this action. Reload to see its current state.');
      if (u.before && UNSIGNED.indexOf(u.before.state) >= 0) {
        var staleKeys = PARTY_KEYS.filter(function (k) { return (r[k] || null) !== (pa[k] || null); });
        if (staleKeys.length) return refuse('', 409, 'Undo is no longer possible: the counterparty, legal entity or record type of ' + pa.number + ' changed after this action, so the amendment would come back with outdated parties. Start a new amendment instead.');
      }
    }
    if (isAmend(r) && u.before && UNSIGNED.indexOf(u.before.state) >= 0 && OPEN_DONE.concat(['awaiting_effective_date']).indexOf(r.state) >= 0) {
      var c = g3Conflict(parentOf(r), r.kind, r.id);
      if (c) return Object.assign(refuse('amendmentInProgress', 409, 'Undo is no longer possible: ' + inProgressMsg(c)), { openId: c.id });
    }
    return null;
  }
  function undoTransition(key) {
    var u = state.undo[key], r = u && recordById(u.id);
    if (!u) return { error: refuse('', 409, 'Nothing to undo.') };
    var err = undoGuard(u, r);
    if (err) return { error: err };
    if (u.action === 'confirm_import' && (!can('clm.manage') || (isSigned(r) && !can('clm.sign')))) return { error: refuse('', 403, 'You do not have permission to undo this confirmation.') };
    var from = r.state;
    Object.assign(r, u.before);
    bump(r); delete state.undo[key];
    addHistory(r.id, 'undo', 'undid “' + ACTION_LABEL[u.action] + '”', [u.action === 'confirm_reviewed' ? 'Not reviewed flag restored' : stateLine(from, r.state, 'undo')], null, { flow: true });
    var pa = u.parentRev != null && parentOf(r);
    if (pa) { bump(pa); addHistory(pa.id, 'amendment', 'restored amendment ' + r.number + ' (undo of cancel)', ['"In amendment" set again'], null, { source: r.id }); }
    return { ok: true };
  }
  function promote(r, d) {
    var old = primaryOf(r.id);
    if (old && old !== d) old.isPrimary = false;
    var others = pkgDocs(r.id).filter(function (x) { return x !== d; });
    d.inPackage = true; d.isPrimary = true;
    [d].concat(others).forEach(function (x, i) { x.order = i; });
  }
  function addDocToPackage(r, d) {
    d.inPackage = true; d.order = pkgDocs(r.id).filter(function (x) { return x !== d; }).length;
    if (d.kind === 'contract' && !primaryOf(r.id)) promote(r, d);
    renumber(r.id);
  }
  function apiSign(r, s) {
    if (!can('clm.sign')) return { error: refuse('', 403, 'You need clm.sign to record a signature.') };
    if (r.archived) return { error: refuse('recordArchived', 409, 'This contract is archived. Unarchive it first.') };
    if (archivedChain(r)) return { error: archivedRefusal(r) };
    if (isAmend(r) && r.kind === 'extension') return { error: refuse('invalidTransition', 409, 'An extension is confirmed, not signed. Use Confirm extension.') };
    if (PRE_SIGN.indexOf(r.state) < 0) return { error: refuse('invalidTransition', 409, 'A signature can only be recorded in Draft, In review or In signature. This contract is ' + stateLabel(r.state) + (isSigned(r) ? ': it is already signed.' : '.')) };
    if (reviewBlocks(r, 'record_signature')) return { error: reviewRefusal() };
    var pickDoc = null, pickVer = null;
    if (s.source === 'pick') {
      var parts = String(s.version || '').split(':');
      pickDoc = docById(parts[0]);
      pickVer = pickDoc && !pickDoc.deleted && pickDoc.recordId === r.id && pickDoc.kind === 'contract' ? pickDoc.versions[Number(parts[1]) - 1] : null;
      if (!pickVer) return { error: refuse('', 404, 'That version is not a live version of a Contract document of this contract.'), field: 'version' };
      if (SIGNED_EXT.indexOf(ext(pickVer.fileName)) < 0) return { error: refuse('fileTypeUnsupported', 422, 'The signed copy must be a PDF, PNG or JPEG file. ' + ext(pickVer.fileName).toUpperCase() + ' versions cannot be used.'), field: 'version' };
      if (r.state === 'in_signature' && !pickDoc.isPrimary) return { error: refuse('packageFrozen', 409, 'The package is out for signature: only a version of the primary document “' + ((primaryOf(r.id) || {}).title || '') + '” can be the signed copy.'), field: 'version' };
    }
    var g = guardItems(r, 'sign');
    var signedOn = s.signedOn || state.today, fe = {};
    if (signedOn > addDays(state.today, 1)) fe.signedOn = E('signedOnInFuture', 'The signed-on date cannot be later than tomorrow (UTC date).');
    if (g.length || fe.signedOn) return { error: refuse(g.length ? g[0].key : 'signedOnInFuture', 422, 'Fix the items below.'), guard: g.length ? g : null, fieldErrors: fe };
    var f = null;
    if (s.source === 'upload') {
      f = FILES[Number(s.file)];
      if (state.flags.guard) return { error: Object.assign(refuse('attachmentGuardUnavailable', 503, 'An attachment reader without access checks is installed, so the signed copy can\'t be stored safely. Nothing was stored. Ask an administrator.'), { title: 'Uploads are unavailable right now' }) };
      if (SIGNED_EXT.indexOf(ext(f.name)) < 0) return { error: refuse('fileTypeUnsupported', 422, 'The signed copy must be a PDF, PNG or JPEG file.'), field: 'file' };
      if (state.flags.tooLarge) return { error: refuse('fileTooLarge', 413, 'File exceeds ' + MAX_UPLOAD_MB + ' MB.'), field: 'file' };
      if (state.flags.quota) return { error: Object.assign(refuse('storageQuotaExceeded', 413, 'No file storage left for your organization. Contact an administrator.'), { title: 'File storage is full' }) };
    }
    var snap = docsFor(r.id).map(function (d) { return { id: d.id, inPackage: d.inPackage, isPrimary: d.isPrimary, order: d.order, sig: d.sig, signedOn: d.signedOn, n: d.versions.length }; });
    var before = { sentParty: r.sentParty || null, state: r.state, stateChangedAt: r.stateChangedAt, legacy: r.legacy };
    var target, created = null, fileName, size, note = (s.note || '').trim() || null;
    if (pickDoc) {
      if (!pickDoc.isPrimary) promote(r, pickDoc);
      target = pickDoc; fileName = pickVer.fileName; size = pickVer.size; note = note || 'Signed copy of v' + pickVer.n + '.';
    } else {
      target = primaryOf(r.id); fileName = f.name; size = f.size;
      if (!target) {
        created = doc('d' + Date.now().toString(36), r.id, 'contract', stem(f.name), []);
        state.documents.push(created); promote(r, created); target = created;
      }
    }
    var e = entityById(r.entityId);
    var signedVersion = sver(target.versions.length + 1, fileName, size, me(), nowStamp(), note, snapshotFrom(e, r, signedOn));
    target.versions.push(signedVersion);
    if (pickVer) reuseText(target, signedVersion, pickDoc, pickVer);
    else requestText(target, signedVersion, me());
    var signedTitles = [];
    pkgDocs(r.id).forEach(function (d) { d.sig = 'signed'; d.signedOn = signedOn; signedTitles.push(d.title); });
    var amendNow = isAmend(r) && !(r.effective && r.effective > state.today);
    var ns = isAmend(r) ? (amendNow ? 'applied' : 'awaiting_effective_date') : dateState(r);
    if (!amendNow) { r.state = ns; r.stateChangedAt = nowStamp(); }
    r.legacy = false; bump(r);
    var lines = ['Signed on: ' + signedOn, 'Signed copy: ' + fileName + ' (v' + target.versions.length + ' of “' + target.title + '”)', 'Documents marked signed: ' + signedTitles.join(', ')].concat(amendNow ? ['Applied at signature'] : [stateLine(before.state, ns)]);
    r.sentParty = null;
    if (before.legacy) lines.push('Not reviewed flag cleared');
    if (created) lines.push('Primary document created: “' + created.title + '”');
    addHistory(r.id, 'signed', 'recorded the signature', lines, note, { flow: true });
    if (amendNow) { applyAmendment(r, me()); return { ok: true, applied: true }; }
    var key = 'u' + (++undoSeq);
    state.undo[key] = { type: 'sign', id: r.id, before: before, docs: snap, created: created ? created.id : null, rev: r.rev };
    return { ok: true, key: key };
  }
  function undoSign(key) {
    var u = state.undo[key], r = u && recordById(u.id);
    if (!u) return { error: refuse('', 409, 'Nothing to undo.') };
    var err = undoGuard(u, r);
    if (err) return { error: err };
    var from = r.state;
    if (u.created) docById(u.created).deleted = true;
    u.docs.forEach(function (x) { var d = docById(x.id); d.isPrimary = false; });
    u.docs.forEach(function (x) { var d = docById(x.id); Object.assign(d, { inPackage: x.inPackage, isPrimary: x.isPrimary, order: x.order, sig: x.sig, signedOn: x.signedOn }); d.versions.length = x.n; });
    Object.assign(r, u.before); bump(r); delete state.undo[key];
    addHistory(r.id, 'undo', 'undid the signature', [stateLine(from, r.state, 'undo'), 'Signed copy removed from the record; the stored file is kept', 'Package documents back to their previous status'], null, { flow: true });
    return { ok: true };
  }
  function termsRefusal(r) {
    if (r.archived) return refuse('recordArchived', 409, 'This contract is archived. Unarchive it first.');
    if (r.state === 'cancelled' || r.state === 'closed') return refuse('recordReadOnly', 409, readOnlyMsg(r));
    if (r.state === 'in_signature') return refuse('termsFrozen', 409, 'The terms are frozen while the contract is out for signature. Return it to review to change them.');
    if (g8TermsLocked(r)) return Object.assign(refuse('amendmentRequired', 409, 'Signed terms change only through an amendment or a Data Correction.'), { links: true });
    return null;
  }
  function g8Refusal(cur, v) {
    var sv = function (x) { return x == null ? '' : String(x).trim(); };
    var partyMoved = ['entityId', 'counterpartyId'].some(function (f) { return sv(cur[f]) !== sv(v[f]); });
    if (partyMoved || sv(v.typeId) !== sv(cur.typeId)) {
      var fz = partiesFrozenBy(cur);
      if (fz) return refuse('termsFrozen', 409, 'Amendment ' + fz.number + ' is out for signature: the counterparty, legal entity and record type are frozen until it returns to review.');
    }
    if (g8TermsLocked(cur)) {
      var amtMoved = !moneyEq(nn(sv(v.amount)), v.amount ? v.currency : null, cur.amount, cur.currency);
      var noticeMoved = noticeText(v.noticeValue ? Number(v.noticeValue) : null, v.noticeValue ? v.noticeUnit : null) !== noticeText(cur.noticeValue, cur.noticeUnit);
      if (amtMoved || noticeMoved || sv(v.expiration) !== sv(cur.expiration)) return termsRefusal(cur);
      if (sv(v.effective) !== sv(cur.effective)) return refuse('effectiveDateLocked', 409, 'The Effective date of a signed contract is fixed. An admin can change it with Correct data.');
      if (sv(v.typeId) !== sv(cur.typeId)) return refuse('recordTypeLocked', 409, 'The record type of a signed contract is fixed. An admin can change it with Correct data.');
    }
    return null;
  }
  function partiesRefusal(r) {
    if (r.archived) return refuse('recordArchived', 409, 'This contract is archived. Unarchive it first.');
    if (r.state === 'cancelled' || r.state === 'closed') return refuse('recordReadOnly', 409, readOnlyMsg(r));
    if (r.state === 'in_signature') return refuse('termsFrozen', 409, 'The terms are frozen while the contract is out for signature. Return it to review to change them.');
    var fz = partiesFrozenBy(r);
    if (fz) return refuse('termsFrozen', 409, 'Amendment ' + fz.number + ' is out for signature: the counterparty and legal entity are frozen until it returns to review.');
    if (isSigned(r) && !can('clm.sign')) return refuse('', 403, 'Only users with clm.sign can change the counterparty or legal entity of a signed contract.');
    return null;
  }
  function dueAmendments() {
    return state.records.filter(function (a) { return !a.deleted && isAmend(a) && a.state === 'awaiting_effective_date' && a.effective && a.effective <= state.today; })
      .sort(function (x, y) { return x.effective < y.effective ? -1 : x.effective > y.effective ? 1 : (x.kind === 'termination' ? 0 : 1) - (y.kind === 'termination' ? 0 : 1) || x.seq - y.seq; });
  }
  function runJob() {
    var moved = [], failed = [];
    dueAmendments().forEach(function (a) {
      var p = parentOf(a);
      if (!p || p.deleted) return;
      if (state.flags.applyFail) { failed.push(a.number + ' not applied: technical failure, retried at the next run (error reported)'); return; }
      var res = applyAmendment(a, 'system');
      if (res.applied) moved.push(a.number + ' applied to ' + p.number);
      else if (res.cancelled) moved.push(a.number + ' cancelled by the system: ' + p.number + ' no longer accepts it');
    });
    state.records.forEach(function (r) {
      if (r.deleted || isAmend(r) || MAIN_DATED.indexOf(r.state) < 0) return;
      var ns = dateState(r);
      if (ns === r.state) return;
      var from = r.state; r.state = ns; r.stateChangedAt = nowStamp(); bump(r);
      addHistory(r.id, 'system', 'moved the contract state (daily job)', [stateLine(from, ns, 'dates on ' + state.today)], null, { actor: 'system', flow: true });
      moved.push(r.number + ' ' + stateLabel(from) + ' → ' + stateLabel(ns));
    });
    state.jobLog = 'Daily job for ' + state.today + ': ' + (moved.length ? moved.length + ' moved (' + moved.join('; ') + ').' : 'nothing to move.') + (failed.length ? ' ' + failed.length + ' failed (' + failed.join('; ') + ').' : '');
    moved.failed = failed;
    return moved;
  }
  function backFrame() { return wsFrame(state.lastFrame); }
  function lcToast(screen, res, okText, undoAct) {
    if (res.error) setToast(screen, res.error.msg, null, 'error', res.error.key);
    else setToast(screen, okText, res.key ? { act: undoAct, id: res.key } : null);
  }

  /* ── actions ─────────────────────────────────────────────── */
  var A = {
    addImportFile: function () {
      var b = state.importBatch;
      captureImport(importsForm());
      if (b.rows.length < 20) b.rows.push({ file: b.sample, importKey: newImportKey() });
    },
    removeImportFile: function (el) {
      captureImport(importsForm());
      state.importBatch.rows.splice(Number(el.dataset.i), 1);
    },
    importOne: function (el) {
      captureImport(importsForm());
      var b = state.importBatch, row = b.rows[Number(el.dataset.i)];
      if (!row) return;
      if (importRowDeleted(row)) row.error = refuse('importDeleted', 409, recordById(row.recordId).number + ' was imported from this file and later deleted. Restore it or import the file again as a new contract.');
      else if (!row.recordId) row.error = importFile(b, row);
    },
    restoreImported: function (el) {
      var row = state.importBatch.rows[Number(el.dataset.i)], r = row && recordById(row.recordId);
      if (!r || !r.deleted) return;
      if (!can('clm.delete')) { row.error = refuse('', 403, 'You need clm.delete to restore a deleted contract.'); return; }
      var res = apiUndoDelete(r);
      if (res.error) { row.error = res.error; return; }
      row.error = null;
      setToast('s31', r.number + ' restored.');
    },
    reimportRow: function (el) {
      var row = state.importBatch.rows[Number(el.dataset.i)];
      if (!row || !importRowDeleted(row)) return;
      row.recordId = null; row.undoKey = null; row.error = null; row.replayed = false;
      row.importKey = newImportKey();
    },
    undoImport: function (el) {
      var row = state.importBatch.rows[Number(el.dataset.i)], u = state.undo[row.undoKey], r = u && recordById(u.id);
      if (!u || !r || !can('clm.manage') || (row.signed && !can('clm.sign'))) return;
      var err = undoGuard(u, r);
      if (err) { setToast('s31', err.msg, null, 'error', err.key); return; }
      r.deleted = true;
      bump(r);
      docsFor(r.id).forEach(function (d) { d.deleted = true; });
      delete state.undo[row.undoKey];
      row.recordId = null;
      row.error = null;
      row.importKey = newImportKey();
      setToast('s31', 'Import undone.');
    },
    reviewImports: function () {
      state.list.view = 'active';
      state.list.search = '';
      state.list.filters = { needsReview: '1', source: 'import' };
    },
    confirmImport: function () {
      lcToast(backFrame(), apiTransition(current(), 'confirm_import'), 'Import confirmed.', 'undoLc');
    },
    retryText: function (el) {
      var d = docById(el.dataset.id), v = d && d.versions.find(function (x) { return x.n === Number(el.dataset.n); });
      if (!can('clm.manage') || !v || !versionLive(d, v) || textStatus(v) === 'ready') return;
      if (textStatus(v) === 'pending' && !textStale(v)) return;
      requestText(d, v, me(), textStatus(v) === 'pending');
    },
    runTextWorker: function () { runTextWorker(); },
    runTextBackfill: function () { runTextBackfill(); },
    lc: function (el) {
      var r = current(), action = el.getAttribute('data-action'), screen = backFrame();
      if (!r) return;
      var res = apiTransition(r, action);
      lcToast(screen, res, r.number + ': ' + (action === 'confirm_reviewed' ? 'marked as reviewed.' : stateLabel(r.state) + '.'), 'undoLc');
    },
    undoLc: function (el) {
      var screen = (el.closest('[data-frame]') || { getAttribute: function () { return 's4'; } }).getAttribute('data-frame');
      var res = undoTransition(el.getAttribute('data-id')), r = current();
      lcToast(screen, res, 'Undone. ' + (r ? r.number + ' is ' + stateLabel(r.state) + '.' : ''));
    },
    undoSign: function (el) {
      var screen = (el.closest('[data-frame]') || { getAttribute: function () { return 's18'; } }).getAttribute('data-frame');
      var res = undoSign(el.getAttribute('data-id')), r = current();
      lcToast(screen, res, 'Signature undone. ' + (r ? r.number + ' is ' + stateLabel(r.state) + ' again.' : ''));
    },
    openSend: function () { state.dialogBack = backFrame(); state.send = { error: null }; },
    sendSubmit: function () {
      var r = current(), res = apiTransition(r, 'send_to_signature');
      if (res.error) { state.send.error = res.error; return; }
      state.send = { error: null };
      setToast(state.dialogBack, r.number + ' sent for signature. The package and terms are frozen.', { act: 'undoLc', id: res.key });
      renderAll(); go(state.dialogBack);
    },
    openSign: function () { state.dialogBack = backFrame(); state.sign = signDefaults(); },
    signSubmit: function () {
      var r = current(), s = state.sign || (state.sign = signDefaults());
      var form = document.querySelector('[data-frame="s20"] form[data-form="sign"]');
      if (form) captureDraft(form);
      s.errors = {}; s.error = null; s.guard = null;
      if (s.source === 'upload') {
        if (s.file === '') { s.errors.file = E('', 'Choose the signed file.'); return; }
        if (FILES[Number(s.file)].size > MAX_UPLOAD_MB * 1000000) { s.errors.file = E('fileTooLarge', 'File exceeds ' + MAX_UPLOAD_MB + ' MB.'); s.errors.file.client = true; return; }
      } else if (!s.version) { s.errors.version = E('', 'Choose a version.'); return; }
      var res = apiSign(r, s);
      if (res.error) {
        if (res.field) s.errors[res.field] = { key: res.error.key, msg: res.error.msg };
        else if (res.guard || res.fieldErrors) { s.guard = res.guard; Object.assign(s.errors, res.fieldErrors || {}); }
        else s.error = res.error;
        return;
      }
      var back = state.dialogBack || 's18';
      state.sign = signDefaults();
      if (res.applied) setToast(back, 'Signature recorded. ' + r.number + ' was applied to ' + (parentOf(r) || {}).number + ' at once; this cannot be undone.');
      else setToast(back, 'Signature recorded. ' + r.number + ' is ' + stateLabel(r.state) + (isAmend(r) ? ': it changes ' + (parentOf(r) || {}).number + ' on ' + r.effective : '') + '.', { act: 'undoSign', id: res.key });
      renderAll(); go(back);
    },
    openClose: function () { state.dialogBack = backFrame(); state.closeForm = { reason: '', error: null }; },
    closeReset: function () { state.closeForm = { reason: '', error: null }; },
    closeSubmit: function () {
      var r = current(), form = document.querySelector('[data-frame="s21"] form[data-form="close"]');
      if (form) state.closeForm.reason = collect(form).reason || '';
      var res = apiTransition(r, 'close', { closureReason: state.closeForm.reason });
      if (res.error) { state.closeForm.error = res.error; return; }
      state.closeForm = { reason: '', error: null };
      setToast(state.dialogBack, r.number + ' closed.', { act: 'undoLc', id: res.key });
      renderAll(); go(state.dialogBack);
    },
    openCancel: function () { state.dialogBack = backFrame(); state.cancelForm = { error: null }; },
    cancelSubmit: function () {
      var r = current(), res = apiTransition(r, 'cancel');
      if (res.error) { state.cancelForm.error = res.error; return; }
      state.cancelForm = { error: null };
      setToast(state.dialogBack, r.number + ' cancelled. It is read-only now.', { act: 'undoLc', id: res.key });
      renderAll(); go(state.dialogBack);
    },
    addToPkg: function (el) {
      var r = current(), d = docById(el.getAttribute('data-id')), screen = backFrame(), err = docRule(r, d, 'addToPkg');
      if (err) { setToast(screen, err.msg, null, 'error', err.key); return; }
      addDocToPackage(r, d); bump(r);
      addHistory(r.id, 'pkg', 'added “' + d.title + '” to the Contract Package', ['Position: ' + (d.order + 1)].concat(d.isPrimary ? ['Primary document'] : []));
      setToast(screen, '“' + d.title + '” added to the Contract Package' + (d.isPrimary ? ' as the primary document.' : '.'));
    },
    removeFromPkg: function (el) {
      var r = current(), d = docById(el.getAttribute('data-id')), err = docRule(r, d, 'order');
      if (!err && d.isPrimary) err = refuse('primaryDocumentInvalid', 422, 'The primary document must stay in the package. Make another Contract document primary first.');
      if (err) { setToast('s18', err.msg, null, 'error', err.key); return; }
      d.inPackage = false; d.order = null; renumber(r.id); bump(r);
      addHistory(r.id, 'pkg', 'moved “' + d.title + '” out of the Contract Package', []);
      setToast('s18', '“' + d.title + '” moved to Additional documents.');
    },
    makePrimary: function (el) {
      var r = current(), d = docById(el.getAttribute('data-id')), err = docRule(r, d, 'order');
      if (!err && d.kind !== 'contract') err = refuse('primaryDocumentInvalid', 422, 'Only a Contract document can be primary.');
      var old = primaryOf(r.id);
      if (!err && old && old.sig === 'signed') err = refuse('documentSigned', 409, 'Signed documents cannot be changed.');
      if (err) { setToast('s18', err.msg, null, 'error', err.key); return; }
      promote(r, d); bump(r);
      addHistory(r.id, 'pkg', 'made “' + d.title + '” the primary document', old ? ['Previous primary: “' + old.title + '”'] : []);
      setToast('s18', '“' + d.title + '” is now the primary document.');
    },
    movePkg: function (el) {
      var r = current(), d = docById(el.getAttribute('data-id')), dir = el.getAttribute('data-dir'), err = docRule(r, d, 'order');
      if (err) { setToast('s18', err.msg, null, 'error', err.key); return; }
      var list = pkgDocs(r.id), i = list.indexOf(d), j = dir === 'up' ? i - 1 : i + 1;
      if (j < 0 || j >= list.length) return;
      list[i] = list[j]; list[j] = d; list.forEach(function (x, k) { x.order = k; }); bump(r);
      addHistory(r.id, 'pkg', 'reordered the Contract Package', [list.map(function (x, k) { return (k + 1) + '. ' + x.title; }).join(' · ')]);
      state.focusMove = { id: d.id, dir: dir };
    },
    staleTransition: function () {
      var r = current(), sel2 = document.getElementById('stale-action');
      if (!r || !sel2) return;
      var res = apiTransition(r, sel2.value);
      if (res.error) state.alerts.s4 = { key: res.error.key, title: 'Server answered ' + res.error.status, text: res.error.msg };
      else { delete state.alerts.s4; setToast('s4', r.number + ': ' + stateLabel(r.state) + '.', { act: 'undoLc', id: res.key }); }
    },
    stalePut: function () {
      var r = current(); if (!r) return;
      var err = isAmend(r) ? amendTermsRefusal(r) : termsRefusal(r);
      if (err) state.alerts.s4 = { key: err.key, title: 'Server answered ' + err.status, text: err.msg, links: !!err.links };
      else { delete state.alerts.s4; setToast('s4', 'The server would accept this change of the value. Use the form to make it.'); }
    },
    stalePutParties: function () {
      var r = current(); if (!r) return;
      var err = isAmend(r) ? amendPartiesRefusal(r) : partiesRefusal(r);
      if (err) state.alerts.s4 = { key: err.key, title: 'Server answered ' + err.status, text: err.msg };
      else { delete state.alerts.s4; setToast('s4', 'The server would accept this change of the legal entity' + (isSigned(r) ? ' (marked "Edited after signature")' : '') + '. Use the form to make it.'); }
    },
    stalePutEffective: function () {
      var r = current(); if (!r) return;
      var err = isAmend(r) ? amendTermsRefusal(r) : r.archived ? refuse('recordArchived', 409, 'This contract is archived. Unarchive it first.') : g8TermsLocked(r) ? refuse('effectiveDateLocked', 409, 'The Effective date of a signed contract is fixed. An admin can change it with Correct data.') : termsRefusal(r);
      if (err) state.alerts.s4 = { key: err.key, title: 'Server answered ' + err.status, text: err.msg };
      else { delete state.alerts.s4; setToast('s4', 'The server would accept this change of the Effective date. Use the form to make it.'); }
    },
    staleHandover: function () {
      var r = current(); if (!r) return;
      var hr = handoverRefusal(r), err = hr ? refuse(hr.key.replace('clm.errors.', ''), 409, hr.msg) : null;
      if (err) state.alerts.s4 = { key: err.key, title: 'Server answered ' + err.status, text: err.msg };
      else { delete state.alerts.s4; setToast('s4', 'The server would accept a hand-over. Use Hand over to make it.'); }
    },
    staleDocWrite: function () {
      var r = current(), op = (document.getElementById('stale-doc-op') || {}).value || 'version';
      if (!r) return;
      var d = op === 'addToPkg' ? outDocs(r.id)[0] || null : pkgDocs(r.id)[0] || null;
      var err = docRule(r, d, op);
      if (err) state.alerts.s18 = { key: err.key, title: 'Server answered ' + err.status, text: err.msg };
      else { delete state.alerts.s18; setToast('s18', 'The server would accept this write' + (d ? ' on “' + d.title + '”' : '') + '. Use the row actions to make it.'); }
    },
    openStartAmend: function (el) { state.dialogBack = backFrame(); state.amendForm = { kind: el.getAttribute('data-kind') || 'change', error: null }; },
    startAmendReset: function () { state.amendForm = null; },
    startAmendSubmit: function () {
      var p = current(), f = state.amendForm || (state.amendForm = { kind: 'change', error: null });
      var checked = document.querySelector('[data-frame="s25"] input[name="kind"]:checked');
      if (checked) f.kind = checked.value;
      var res = apiCreateAmendment(p, f.kind);
      if (res.error) { f.error = res.error; return; }
      state.amendForm = null; state.currentId = res.amendment.id; state.editDraft = null; state.editErrors = {};
      setToast('s4', res.amendment.number + ' started as Draft. Set the proposed terms, then review and ' + (f.kind === 'extension' ? 'confirm' : 'sign') + ' it.', { act: 'undoAmendCreate', id: res.key });
      renderAll(); go('s4');
    },
    undoAmendCreate: function (el) {
      var u = state.undo[el.getAttribute('data-id')], a = u && recordById(u.id), p = a && parentOf(a);
      var err = !u ? refuse('', 409, 'Nothing to undo.') : archivedChain(a) ? archivedRefusal(a) : a.rev !== u.rev || a.state !== 'draft' ? refuse('', 409, 'Undo is no longer possible: the amendment changed after it was started.') : null;
      if (err) { setToast('s4', err.msg, null, 'error', err.key); return; }
      a.deleted = true; delete state.undo[el.getAttribute('data-id')]; bump(p);
      addHistory(p.id, 'undo', 'undid the start of ' + a.number, ['Amendment ' + a.number + ' removed'], null, { source: a.id });
      state.currentId = p.id;
      setToast('s24', 'Undone. ' + a.number + ' was removed; ' + p.number + (inAmendment(p) ? ' is still in amendment.' : ' is no longer in amendment.'));
      go('s24');
    },
    openConfirmExt: function () { state.dialogBack = backFrame(); state.extForm = { error: null, guard: null }; },
    confirmExtSubmit: function () {
      var a = current(), f = state.extForm || (state.extForm = { error: null });
      var res = apiConfirmExtension(a);
      if (res.error) { f.error = res.error; f.guard = res.error.guard || null; return; }
      state.extForm = { error: null };
      setToast(state.dialogBack || 's4', 'Extension ' + a.number + ' confirmed. ' + (res.applied ? (parentOf(a) || {}).number + ' now expires on ' + a.expiration + '.' : 'It applies on ' + a.effective + '.'));
      renderAll(); go(state.dialogBack || 's4');
    },
    openCorrect: function () { state.dialogBack = backFrame(); state.corrForm = { values: null, errors: {}, error: null }; delete state.alerts.s4; },
    correctReset: function () { state.corrForm = null; },
    correctSubmit: function () {
      var r = current(), f = state.corrForm || (state.corrForm = { values: null, errors: {}, error: null });
      var form = document.querySelector('[data-frame="s27"] form[data-form="correct"]');
      if (form) f.values = collect(form);
      var res = apiCorrect(r, f.values || {});
      if (res.error) { f.error = res.fieldErrors ? null : res.error; f.errors = res.fieldErrors || {}; return; }
      state.corrForm = null;
      var back = state.dialogBack || 's4';
      setToast(back, 'Correction saved: ' + res.changed.map(function (x) { return CORR_LABEL[x]; }).join(', ') + '.', { act: 'undoCorrect', id: res.key });
      renderAll(); go(back);
    },
    undoCorrect: function (el) { var res = undoCorrect(el.getAttribute('data-id')); lcToast(state.dialogBack || 's4', res, 'Correction undone.'); },
    openVoid: function () { state.dialogBack = backFrame(); state.voidForm = { reason: '', error: null, errors: {} }; },
    voidReset: function () { state.voidForm = null; },
    voidSubmit: function () {
      var a = current(), f = state.voidForm || (state.voidForm = { reason: '', error: null, errors: {} });
      var form = document.querySelector('[data-frame="s28"] form[data-form="void"]');
      if (form) f.reason = collect(form).reason || '';
      var res = apiVoid(a, f.reason);
      if (res.error) { f.error = res.fieldErrors ? null : res.error; f.errors = res.fieldErrors || {}; return; }
      state.voidForm = null;
      var back = state.dialogBack || 's4';
      setToast(back, a.number + ' voided. Its changes stay on ' + (parentOf(a) || {}).number + '.', { act: 'undoVoid', id: res.key });
      renderAll(); go(back);
    },
    undoVoid: function (el) { var res = undoVoid(el.getAttribute('data-id')); lcToast(state.dialogBack || 's4', res, 'Void undone.'); },
    openReplace: function (el) { state.replForm = { docId: el.getAttribute('data-id'), n: Number(el.getAttribute('data-n')), file: '', reason: '', error: null, errors: {} }; },
    replaceReset: function () { state.replForm = null; },
    replaceSubmit: function () {
      var r = current(), f = state.replForm || (state.replForm = { docId: null, n: null, file: '', reason: '', error: null, errors: {} });
      var form = document.querySelector('[data-frame="s29"] form[data-form="replace"]');
      if (form) { var cv = collect(form); f.file = cv.file || ''; f.reason = cv.reason || ''; }
      var d = docById(f.docId) || docsFor(r.id).find(function (x) { return x.sig === 'signed'; });
      var res = apiReplaceVersion(r, d, f.n || (d ? curVer(d).n : 1), f.file, f.reason);
      if (res.error) { f.error = res.fieldErrors ? null : res.error; f.errors = res.fieldErrors || {}; return; }
      state.replForm = null; state.drawerDocId = d.id;
      setToast('s16', 'Version replaced. Version ' + res.version.n + ' is ' + (curVer(d) === res.version ? 'now current' : 'added') + '; the old one is voided and kept.', { act: 'undoReplace', id: res.key });
      renderAll(); go('s16');
    },
    undoReplace: function (el) { var res = undoReplace(el.getAttribute('data-id')); lcToast('s16', res, 'Replacement undone.'); },
    openCopy: function () { state.dialogBack = backFrame(); state.copyForm = { error: null }; },
    copySubmit: function () {
      var r = current(), f = state.copyForm || (state.copyForm = { error: null });
      var res = apiCopy(r);
      if (res.error) { f.error = res.error; return; }
      state.copyForm = null; state.currentId = res.record.id; state.editDraft = null; state.editErrors = {};
      setToast('s4', res.record.number + ' created as a Draft copy of ' + r.number + '.' + (res.plan.entityNote ? ' ' + res.plan.entityNote : '') + (res.plan.profileNote ? ' ' + res.plan.profileNote : ''), { act: 'undoCopy', id: res.key });
      renderAll(); go('s4');
    },
    undoCopy: function (el) {
      var u = state.undo[el.getAttribute('data-id')], c = u && recordById(u.id), src = c && (state.history[c.id] || [])[0];
      var res = undoCopy(el.getAttribute('data-id'));
      if (res.error) { setToast('s4', res.error.msg, null, 'error', res.error.key); return; }
      if (src && src.source) state.currentId = src.source;
      setToast('s4', 'Copy removed.');
    },
    viewAmendments: function (el) { state.list.filters = { relationType: 'amendment', parentRecordId: el.getAttribute('data-id') }; state.list.search = ''; state.list.view = 'active'; state.list.filterOpen = false; },
    runJob: function () { var m = runJob(); setToast('s23', state.jobLog); if (window.__clmFlash) window.__clmFlash((m.length ? m.length + ' contract state(s) moved.' : 'Daily job: nothing to move.') + (m.failed.length ? ' ' + m.failed.length + ' amendment(s) could not be applied.' : '')); },
    quickLegacy: function () { if (state.list.filters.legacy) delete state.list.filters.legacy; else state.list.filters.legacy = '1'; },
    profileSeg: function (el) { state.profileSeg = el.getAttribute('data-v'); },
    navContracts: function () { },
    dismissToast: function () { state.toast = null; },
    dismissAlert: function (el) { delete state.alerts[el.getAttribute('data-k')]; },
    openRecord: function (el) { state.currentId = el.getAttribute('data-id'); state.editDraft = null; state.editErrors = {}; state.removing = null; state.renaming = null; state.handover = { ownerId: '', note: '', error: null }; state.send = { error: null }; state.sign = null; state.closeForm = { reason: '', error: null }; state.cancelForm = { error: null }; state.amendForm = null; state.extForm = null; delete state.alerts.s4; delete state.alerts.s18; delete state.alerts.s6; delete state.alerts.s24; },
    listView: function (el) { state.list.view = el.getAttribute('data-v') === 'archived' ? 'archived' : 'active'; },
    archiveRecord: function (el) {
      var r = recordById(el.getAttribute('data-id'));
      if (!r || r.archived || !can('clm.manage')) return;
      r.archived = true; bump(r); state.editDraft = null; state.editErrors = {}; state.removing = null; state.renaming = null;
      var openA = isAmend(r) ? [] : openAmendments(r);
      addHistory(r.id, 'archived', isAmend(r) ? 'archived the amendment' : 'archived the contract', [isAmend(r) ? 'Read-only until unarchived; its Effective date still applies' : 'Moved to Archived Contracts; read-only until unarchived'].concat(openA.length ? ['Open amendments read-only too: ' + openA.map(function (a) { return a.number; }).join(', ') + '; signed ones still apply on their date'] : []));
      setToast(backFrame() || 's4', (isAmend(r) ? 'Amendment ' + r.number + ' archived.' : 'Contract ' + r.number + ' archived. It now appears under Archived Contracts.') + (openA.length ? ' Its amendments ' + openA.map(function (a) { return a.number; }).join(', ') + ' are read-only until you unarchive it.' : ''));
    },
    unarchiveRecord: function (el) {
      var r = recordById(el.getAttribute('data-id'));
      if (!r || !r.archived || !can('clm.manage')) return;
      r.archived = false; bump(r);
      addHistory(r.id, 'unarchived', isAmend(r) ? 'unarchived the amendment' : 'unarchived the contract', [isAmend(r) ? 'Editable again' : 'Back in the main Contracts list']);
      setToast(backFrame() || 's4', (isAmend(r) ? 'Amendment ' : 'Contract ') + r.number + ' unarchived.');
    },
    newContract: function () { state.prefill = null; state.createDraft = null; state.createErrors = {}; },
    cancelCreate: function () { state.createDraft = null; state.createErrors = {}; state.prefill = null; },
    fillInvalid: function () {
      state.createDraft = Object.assign(recordDefaults(), { typeId: 't3', title: 'Annual packaging film supply', amount: '1200.505', currency: 'CHF', effective: '2027-03-01', expiration: '2027-01-31', noticeValue: '30', noticeUnit: 'days' });
      state.createErrors = {};
      go('s3');
    },
    sort: function (el) { var k = el.getAttribute('data-k'), s = state.list.sort; if (s.key === k) s.dir = s.dir === 'asc' ? 'desc' : 'asc'; else { s.key = k; s.dir = k === 'updated' ? 'desc' : 'asc'; } },
    toggleFilters: function () { state.list.filterOpen = !state.list.filterOpen; state.list.filterDraft = null; state.list.filterError = null; },
    applyFilters: function (el) {
      var form = el.closest('form'), v = collectFilters(form);
      if ((v.vmin || v.vmax) && !v.currency) { state.list.filterDraft = v; state.list.filterError = { key: '', msg: 'Choose a currency to filter by value.' }; return; }
      Object.keys(v).forEach(function (k) { if (!v[k]) delete v[k]; });
      state.list.filters = v; state.list.filterDraft = null; state.list.filterError = null; state.list.filterOpen = false;
    },
    clearFilters: function () { state.list.filters = {}; state.list.filterDraft = null; state.list.filterError = null; },
    rmFilter: function (el) {
      var k = el.getAttribute('data-k'), f = state.list.filters;
      if (k === 'currency') { delete f.currency; delete f.vmin; delete f.vmax; } else if (k === 'eff') { delete f.effFrom; delete f.effTo; } else if (k === 'exp') { delete f.expFrom; delete f.expTo; } else delete f[k];
    },
    clearAll: function () { state.list.search = ''; state.list.filters = {}; },
    cancelEdit: function () { state.editDraft = null; state.editErrors = {}; },
    conflictReload: function () {
      var r = current(); state.editDraft = null; state.editErrors = {}; state.flags.conflict = false;
      if (r) { bump(r); r.noticeValue = 90; r.noticeUnit = 'days'; addHistory(r.id, 'updated', 'updated metadata', ['Notice period: changed (by the other user, simulated)']); state.history[r.id][state.history[r.id].length - 1].actor = 'u3'; }
      setToast('s4', 'Latest version loaded. Your unsaved changes were discarded.');
      go('s4');
    },
    openHandover: function () { state.handover = { ownerId: '', note: '', error: null }; },
    cancelHandover: function () { state.handover = { ownerId: '', note: '', error: null }; },
    handoverSubmit: function () {
      var r = current(), h = state.handover;
      var form = document.querySelector('[data-frame="s5"] form[data-form="handover"]');
      if (form) { var v = collect(form); h.ownerId = v.ownerId || ''; h.note = v.note || ''; }
      var hr = handoverRefusal(r);
      if (hr) { h.error = hr; return; }
      if (!h.ownerId) { h.error = E('', 'Choose the new owner.'); return; }
      if (h.ownerId === r.ownerId) { h.error = E('ownerUnchanged', owner(r.ownerId).name + ' already owns this contract. Choose someone else.'); return; }
      if (state.flags.ownerLost && h.ownerId === 'u3') { h.error = E('ownerInvalid', 'Lena Vogt can\'t own contracts: the user is inactive or has no Contracts access.'); return; }
      var prev = r.ownerId; r.ownerId = h.ownerId; bump(r);
      addHistory(r.id, 'handover', 'handed the contract over to ' + owner(h.ownerId).name, ['Owner: ' + owner(prev).name + ' → ' + owner(h.ownerId).name], h.note.trim() || null);
      setToast('s4', 'Owner changed to ' + owner(h.ownerId).name + '.');
      state.handover = { ownerId: '', note: '', error: null };
      go('s4');
    },
    openUpload: function () { state.upload = { mode: 'new', docId: null, back: 's6', values: { file: '', kind: 'contract', title: '', note: '' }, errors: {}, serverError: null }; },
    openUploadPkg: function () { state.upload = { mode: 'package', docId: null, back: 's18', values: { file: '', kind: 'contract', title: '', note: '' }, errors: {}, serverError: null }; },
    openUploadVersion: function (el) {
      var f = state.lastFrame, back = f === 's16' ? state.drawerBack || 's6' : f === 's18' ? 's18' : 's6';
      state.upload = { mode: 'version', docId: el.getAttribute('data-id'), back: back, values: { file: '', kind: 'contract', title: '', note: '' }, errors: {}, serverError: null };
    },
    cancelUpload: function () { var back = state.upload.back; A.openUpload(); state.upload.back = back; },
    bulkToggle: function (el) {
      var id = el.getAttribute('data-id'), ids = state.bulk.ids, i = ids.indexOf(id);
      if (i >= 0) ids.splice(i, 1); else ids.push(id);
    },
    bulkToggleAll: function () {
      var rows = filteredRecords();
      state.bulk.ids = state.bulk.ids.length === rows.length ? [] : rows.map(function (r) { return r.id; });
    },
    bulkClear: function () { state.bulk = { ids: [], open: false, ownerId: '', note: '', error: null }; },
    bulkOpen: function () { if (!can('clm.manage')) return; Object.assign(state.bulk, { open: true, ownerId: '', note: '', error: null, simulate: '', skipped: [] }); focusDialogSoon('s1'); },
    bulkCancel: function () { Object.assign(state.bulk, { open: false, ownerId: '', note: '', error: null }); },
    bulkSubmit: function () {
      var B = state.bulk;
      var form = document.querySelector('[data-frame="s1"] form[data-form="bulkHandover"]');
      if (form) { var v = collect(form); B.ownerId = v.ownerId || ''; B.note = v.note || ''; B.simulate = v.simulate || ''; }
      if (!can('clm.manage') || !B.ids.length) return;
      if (!B.ownerId) { B.error = E('', 'Choose the new owner.'); return; }
      var same = B.ids.map(recordById).filter(function (r) { return r.ownerId === B.ownerId; });
      if (same.length) { B.error = E('ownerUnchanged', owner(B.ownerId).name + ' already owns ' + same.map(function (r) { return r.number; }).join(', ') + '. Clear those from the selection or choose someone else.'); return; }
      var note = B.note.trim() || null, to = owner(B.ownerId).name;
      var picked = B.ids.map(recordById), code = SKIP_REASONS[B.simulate] ? B.simulate : '', skipped = code ? picked.slice(0, 1) : [];
      if (code === 'recordArchived') { skipped[0].archived = true; bump(skipped[0]); }
      if (code === 'ownerUnchanged') { skipped[0].ownerId = B.ownerId; bump(skipped[0]); }
      picked.forEach(function (r) {
        if (handoverRefusal(r) && skipped.indexOf(r) < 0) skipped.push(r);
      });
      var done = picked.filter(function (r) { return skipped.indexOf(r) < 0; }), n = done.length;
      done.forEach(function (r) {
        var prev = r.ownerId; r.ownerId = B.ownerId; bump(r);
        addHistory(r.id, 'handover', 'handed the contract over to ' + to + ' (bulk, ' + n + ' contracts)', ['Owner: ' + owner(prev).name + ' → ' + to], note);
      });
      state.bulk = { ids: [], open: false, ownerId: '', note: '', error: null, simulate: '', skipped: skipped.map(function (r) { return { id: r.id, number: r.number, title: r.title, code: archivedChain(r) ? 'recordArchived' : r.state === 'cancelled' ? 'recordReadOnly' : code }; }), to: to };
      setToast('s1', n ? n + ' contract' + (n > 1 ? 's' : '') + ' handed over to ' + to + '.' :'No contracts handed over.', null, n ? null : 'error');
    },
    bulkDismissSkipped: function () { state.bulk.skipped = []; },
    uploadSubmit: function () {
      var r = current(), u = state.upload;
      var form = document.querySelector('[data-frame="s15"] form[data-form="upload"]');
      if (form) Object.assign(u.values, collect(form));
      u.errors = {}; u.serverError = null;
      if (r.archived) return;
      var vd = u.mode === 'version' ? docById(u.docId) : null;
      var ruleErr = docRule(r, vd, u.mode === 'package' ? 'addToPkg' : vd ? 'version' : 'create');
      if (ruleErr) { u.serverError = Object.assign({}, ruleErr, { title: 'The server refused this upload' }); return; }
      if (u.values.file === '') { u.errors.file = E('', 'Choose a file.'); return; }
      var f = FILES[Number(u.values.file)];
      var tooLarge = E('fileTooLarge', 'File exceeds ' + MAX_UPLOAD_MB + ' MB.');
      if (f.size > MAX_UPLOAD_MB * 1000000) { u.errors.file = tooLarge; u.errors.file.client = true; return; }
      if (state.flags.guard) { u.serverError = E('attachmentGuardUnavailable', 'An attachment reader without access checks is installed, so contract files can\'t be stored safely. Nothing was uploaded. Ask an administrator; downloads still work.'); return; }
      if (ALLOWED_EXT.indexOf(ext(f.name)) < 0) { u.errors.file = E('fileTypeUnsupported', 'This file type can\'t be uploaded. Use PDF, DOCX, PNG or JPEG.'); return; }
      if (state.flags.tooLarge) { u.errors.file = tooLarge; return; }
      if (state.flags.quota) { u.serverError = Object.assign(E('storageQuotaExceeded', 'No file storage left for your organization. Contact an administrator.'), { title: 'File storage is full' }); return; }
      var note = (u.values.note || '').trim() || null, back = u.back || 's6';
      if (u.mode === 'version' && docById(u.docId)) {
        var d = docById(u.docId), n = d.versions.length + 1;
        d.versions.push(ver(n, f.name, f.size, me(), nowStamp(), note));
        requestText(d, d.versions[n - 1], me());
        addHistory(r.id, 'version', 'uploaded version ' + n + ' of “' + d.title + '”', ['File: ' + f.name], note);
        setToast(back, 'Version ' + n + ' of “' + d.title + '” uploaded.');
      } else {
        var title = (u.values.title || '').trim() || stem(f.name), kind = u.values.kind || 'contract';
        var nd = doc('d' + Date.now().toString(36), r.id, kind, title, [ver(1, f.name, f.size, me(), nowStamp(), note)]);
        state.documents.push(nd);
        requestText(nd, nd.versions[0], me());
        var joins =u.mode === 'package' || ((kind === 'contract' || kind === 'schedule') && (r.state === 'draft' || r.state === 'in_review'));
        if (joins) addDocToPackage(r, nd);
        addHistory(r.id, 'doc', 'uploaded document “' + title + '” (v1)', ['Kind: ' + kind, 'File: ' + f.name].concat(joins ? ['Contract Package: position ' + (nd.order + 1) + (nd.isPrimary ? ', primary' : '')] : []), note);
        back = joins ? 's18' : 's6';
        setToast(back, '“' + title + '” uploaded as version 1' + (joins ? ' and added to the Contract Package' + (nd.isPrimary ? ' as the primary document.' : '.') : '.'));
      }
      bump(r); A.openUpload(); go(back);
    },
    openVersions: function (el) { state.drawerDocId = el.getAttribute('data-id'); state.drawerBack = state.lastFrame === 's18' ? 's18' : 's6'; },
    download: function () { setToast(currentScreenOfToast(), 'Download is illustrative: the prototype has no files.'); },
    openRename: function (el) { var d = docById(el.getAttribute('data-id')); state.removing = null; state.renaming = { id: d.id, title: d.title, kind: d.kind, error: null, kindError: null, frame: backFrame() === 's18' ? 's18' : 's6' }; setTimeout(function () { refocus('rn-title'); }, 30); },
    renameCancel: function () { state.renaming = null; },
    renameSave: function () {
      var form = document.querySelector('form[data-form="rename"]'), v = collect(form), rn = state.renaming;
      rn.title = v.title; rn.kind = v.kind; rn.error = null; rn.kindError = null;
      var d = docById(rn.id), r = current(), lines = [];
      var err = docRule(r, d, 'edit');
      if (err) { rn.error = err; return; }
      if (!v.title.trim()) { rn.error = E('', 'Enter a title.'); return; }
      if (d.isPrimary && v.kind !== 'contract') { rn.kindError = E('primaryDocumentInvalid', 'The primary document must stay a Contract document in the package.'); return; }
      if (d.title !== v.title.trim()) lines.push('Title: “' + d.title + '” → “' + v.title.trim() + '”');
      if (d.kind !== v.kind) lines.push('Kind: ' + d.kind + ' → ' + v.kind);
      d.title = v.title.trim(); d.kind = v.kind;
      if (lines.length) { bump(r); addHistory(r.id, 'docRenamed', 'changed document details', lines); }
      var fr = rn.frame;
      state.renaming = null; setToast(fr, 'Document updated.');
    },
    removeDoc: function (el) { var r = current(); if (r && r.archived) return; state.renaming = null; state.removing = { id: el.getAttribute('data-id'), frame: backFrame() === 's18' ? 's18' : 's6' }; },
    removeCancel: function () { state.removing = null; },
    removeConfirm: function () {
      var d = state.removing && docById(state.removing.id), r = current(), fr = state.removing ? state.removing.frame : 's6';
      state.removing = null;
      if (!d || d.deleted || !r || docRule(r, d, 'remove')) return;
      d.deleted = true; bump(r); addHistory(r.id, 'docRemoved', 'removed document “' + d.title + '”', ['Versions removed with it: ' + d.versions.length].concat(d.isPrimary ? ['It was the primary document'] : []));
      state.undo['rm-' + d.id] = { rev: r.rev };
      setToast(fr, '“' + d.title + '” removed.', { act: 'undoRemoveDoc', id: d.id });
    },
    undoRemoveDoc: function (el) {
      var d = docById(el.getAttribute('data-id')), r = recordById(d.recordId), u = state.undo['rm-' + d.id];
      var screen = (el.closest('[data-frame]') || { getAttribute: function () { return 's6'; } }).getAttribute('data-frame');
      var err = u ? undoGuard(u, r) : null;
      if (err) { setToast(screen, err.msg, null, 'error', err.key); return; }
      if (d.isPrimary && primaryOf(r.id) && primaryOf(r.id) !== d) d.isPrimary = false;
      d.deleted = false; bump(r); addHistory(r.id, 'restored', 'restored document “' + d.title + '” (undo)', []);
      delete state.undo['rm-' + d.id];
      setToast(screen, '“' + d.title + '” restored.');
    },
    deleteConfirm: function () {
      var r = current(), res = apiDelete(r);
      if (res.error) { state.alerts.s4 = { key: res.error.key, title: 'Server answered ' + res.error.status, text: res.error.msg }; go('s4'); return; }
      var p = parentOf(r);
      if (p) { state.currentId = p.id; setToast('s24', 'Amendment ' + r.number + ' deleted.', { act: 'undoDelete', id: r.id }); go('s24'); return; }
      setToast('s1', 'Contract ' + r.number + ' deleted' + (res.cascade.length ? ' with its amendments ' + res.cascade.join(', ') : '') + '.', { act: 'undoDelete', id: r.id });
      go('s1');
    },
    undoDelete: function (el) {
      var r = recordById(el.getAttribute('data-id')), res = apiUndoDelete(r), back = isAmend(r) ? 's24' : 's1';
      if (res.error) { setToast(back, res.error.msg, null, 'error', res.error.key); return; }
      setToast(back, (isAmend(r) ? 'Amendment ' : 'Contract ') + r.number + ' restored' + (res.restored.length ? ' with ' + res.restored.join(', ') : '') + '.');
    },
    editProfile: function () { beginProfile(profileById(state.profileId)); },
    newProfile: function () { beginProfile(profile('', '', '', '', [])); },
    cancelProfile: function () { state.profileDraft = null; },
    addContact: function () { state.profileDraft.contacts.push({ name: '', email: '', isRepresentative: false }); },
    removeContact: function (el) { state.profileDraft.contacts.splice(Number(el.dataset.index), 1); },
    profileTab: function (el) { state.profileArchived = el.dataset.view === 'archived'; },
    viewAll: function () {
      state.list.filters = { counterpartyId: state.profileId };
      if (state.profileSeg !== 'all') state.list.filters.state = PROFILE_GROUPS[state.profileSeg].join(',');
      state.list.sort = { key: 'updated', dir: 'desc' };
      state.list.search = ''; state.list.filterOpen = false;
      state.list.view = state.profileArchived ? 'archived' : 'active';
    },
    profileNew: function () { A.newContract(); state.prefill = { counterpartyId: state.profileId }; },
    newType: function () { state.typeForm = { id: null, values: null, errors: {} }; scrollToFrame('s9form', 'tf-code'); },
    editType: function (el) { state.typeForm = { id: el.getAttribute('data-id'), values: null, errors: {} }; scrollToFrame('s9form', 'tf-name'); },
    cancelType: function () { state.typeForm.values = null; state.typeForm.errors = {}; },
    toggleType: function (el) {
      var t = typeById(el.getAttribute('data-id')); t.active = !t.active; t.cv += 1; delete state.alerts.s9;
      setToast('s9', '“' + t.name + '” ' + (t.active ? 'activated' : 'deactivated') + '. Config version is now v' + t.cv + '.');
    },
    deactivateType: function (el) { var t = typeById(el.getAttribute('data-id')); if (t.active) { t.active = false; t.cv += 1; } delete state.alerts.s9; setToast('s9', '“' + t.name + '” deactivated. Existing contracts keep it.'); },
    deleteType: function (el) {
      var t = typeById(el.getAttribute('data-id')), n = countBy('typeId', t.id);
      if (n) { state.alerts.s9 = { key: 'clm.errors.recordTypeInUse', title: 'Can\'t delete “' + t.name + '”', text: n + ' contract' + (n > 1 ? 's use' : ' uses') + ' this record type. Deactivate it instead: existing contracts keep it and it can\'t be chosen for new ones.', action: t.active ? { act: 'deactivateType', id: t.id, label: 'Deactivate “' + t.name + '”' } : null }; scrollToFrame('s9list'); return; }
      t.deleted = true; delete state.alerts.s9; setToast('s9', 'Record type “' + t.name + '” deleted.', { act: 'undoType', id: t.id }); scrollToFrame('s9list');
    },
    undoType: function (el) {
      var t = typeById(el.getAttribute('data-id'));
      var taken = state.types.some(function (x) { return x !== t && !x.deleted && x.code === t.code; });
      if (taken) { state.alerts.s9 = { key: 'clm.errors.recordTypeCodeTaken', title: 'Can\'t restore “' + t.name + '”', text: 'Another record type now uses the code ' + t.code + '.' }; state.toast = null; return; }
      t.deleted = false; setToast('s9', '“' + t.name + '” restored.');
    },
    newEntity: function () { state.entityForm = { id: null, values: null, errors: {}, formError: null }; scrollToFrame('s10form', 'le-name'); },
    editEntity: function (el) { state.entityForm = { id: el.getAttribute('data-id'), values: null, errors: {}, formError: null }; scrollToFrame('s10form', 'le-name'); },
    cancelEntity: function () { state.entityForm.values = null; state.entityForm.errors = {}; state.entityForm.formError = null; },
    setDefault: function (el) {
      var e = entityById(el.getAttribute('data-id')), prev = liveEntities().find(function (x) { return x.isDefault; });
      if (prev) prev.isDefault = false; e.isDefault = true; delete state.alerts.s10;
      setToast('s10', '“' + e.legalName + '” is now the default.' + (prev ? ' “' + prev.legalName + '” is no longer default.' : ''), prev ? { act: 'undoDefault', id: prev.id + '|' + e.id } : null);
    },
    undoDefault: function (el) {
      var ids = el.getAttribute('data-id').split('|'); entityById(ids[1]).isDefault = false; entityById(ids[0]).isDefault = true;
      setToast('s10', 'Default restored to “' + entityById(ids[0]).legalName + '”.');
    },
    unsetDefault: function (el) {
      var e = entityById(el.getAttribute('data-id'));
      if (!e || !e.isDefault) return;
      e.isDefault = false; delete state.alerts.s10;
      setToast('s10', '“' + e.legalName + '” is no longer the default. New contracts start without a legal entity.', { act: 'undoUnsetDefault', id: e.id });
    },
    undoUnsetDefault: function (el) {
      var e = entityById(el.getAttribute('data-id'));
      if (!e || e.deleted) return;
      liveEntities().forEach(function (x) { x.isDefault = false; }); e.isDefault = true;
      setToast('s10', 'Default restored to “' + e.legalName + '”.');
    },
    toggleEntity: function (el) {
      var e = entityById(el.getAttribute('data-id'));
      if (e.isDefault && e.active) { state.alerts.s10 = { key: 'clm.errors.legalEntityDefaultInactive', title: 'Can\'t deactivate the default legal entity', text: 'Remove the default or set another active entity as default first, then deactivate “' + e.legalName + '”.' }; scrollToFrame('s10list'); return; }
      e.active = !e.active; delete state.alerts.s10; setToast('s10', '“' + e.legalName + '” ' + (e.active ? 'activated' : 'deactivated') + '.');
    },
    deleteEntity: function (el) {
      var e = entityById(el.getAttribute('data-id'));
      if (e.isDefault) { state.alerts.s10 = { key: 'clm.errors.legalEntityDefaultDelete', title: 'Can\'t delete the default legal entity', text: 'Remove the default or set another entity as default first, then delete “' + e.legalName + '”.' }; scrollToFrame('s10list'); return; }
      delete state.alerts.s10;
      state.entityDelete = { id: e.id }; scrollToFrame('s10list');
    },
    entityDeleteCancel: function () { state.entityDelete = null; },
    entityDeleteConfirm: function () {
      var e = state.entityDelete && entityById(state.entityDelete.id);
      state.entityDelete = null;
      if (e && !e.deleted && !e.isDefault) finishEntityDelete(e);
    },
    undoEntity: function (el) { entityById(el.getAttribute('data-id')).deleted = false; setToast('s10', 'Legal entity restored.'); },
    toggleSwitch: function (el) {
      var on = el.getAttribute('aria-checked') !== 'true'; el.setAttribute('aria-checked', String(on));
      var hidden = el.parentElement.querySelector('input[type=hidden]'); if (hidden) hidden.value = on ? '1' : '';
      var form = el.closest('form'); if (form) captureDraft(form);
      return 'noRender';
    },
    setRole: function (el) { setRole(el.getAttribute('data-role')); },
    reset: function () { resetAll(); }
  };
  function finishEntityDelete(e) {
    var n = countBy('entityId', e.id);
    e.deleted = true; delete state.alerts.s10;
    if (state.entityForm.id === e.id) state.entityForm = { id: null, values: null, errors: {}, formError: null };
    setToast('s10', '“' + e.legalName + '” deleted.' + (n ? ' ' + n + ' contract' + (n === 1 ? ' still shows' : 's still show') + ' it as deleted.' : ''), { act: 'undoEntity', id: e.id });
    scrollToFrame('s10list');
  }
  function currentScreenOfToast() { var sec = document.activeElement && document.activeElement.closest && document.activeElement.closest('.screen'); return sec ? (sec.id === 's16' ? 's16' : sec.id) : 's6'; }
  function scrollToFrame(key, focusId) {
    setTimeout(function () {
      var el = document.querySelector('[data-frame="' + key + '"]');
      if (el && !document.body.classList.contains('proto-focus')) el.scrollIntoView({ behavior: 'smooth', block: 'start' });
      if (focusId) refocus(focusId);
    }, 30);
  }
  function setRole(role) {
    A.bulkClear();
    state.role = role; state.toast = null; state.createDraft = null; state.editDraft = null; state.createErrors = {}; state.editErrors = {};
    state.profileDraft = null; state.prefill = null;
    if (!can('clm.counterparties.view')) state.importBatch.counterpartyId = '';
    if (!can('clm.sign')) state.importBatch.rows.forEach(function (row) { if (!row.recordId) row.signed = false; });
    delete state.list.filters.counterpartyId;
    state.list.filterDraft = null; state.list.filterOpen = false;
    renderAll();
  }
  function resetAll() {
    state = fixtures();
    renderAll();
    if (window.__clmFlash) window.__clmFlash('Fixtures restored.');
  }

  /* ── forms ───────────────────────────────────────────────── */
  function captureDraft(form) {
    var k = form.getAttribute('data-form'), v = collect(form);
    if (k === 'profile') readProfile(v);
    else if (k === 'create') state.createDraft = Object.assign(state.createDraft || {}, v);
    else if (k === 'edit') state.editDraft = Object.assign({ id: state.currentId }, state.editDraft && state.editDraft.id === state.currentId ? state.editDraft : current(), v);
    else if (k === 'handover') { state.handover.ownerId = v.ownerId || ''; state.handover.note = v.note || ''; }
    else if (k === 'bulkHandover') { state.bulk.ownerId = v.ownerId || ''; state.bulk.note = v.note || ''; state.bulk.simulate = v.simulate || ''; }
    else if (k === 'upload') Object.assign(state.upload.values, v);
    else if (k === 'type') state.typeForm.values = Object.assign({}, v, { active: !!v.active });
    else if (k === 'entity') state.entityForm.values = Object.assign({}, v, { isDefault: !!v.isDefault, active: !!v.active });
    else if (k === 'filters') state.list.filterDraft = collectFilters(form);
    else if (k === 'rename' && state.renaming) { state.renaming.title = v.title; state.renaming.kind = v.kind; }
    else if (k === 'sign') { var s = state.sign || (state.sign = signDefaults()); ['source', 'file', 'version', 'signedOn', 'note'].forEach(function (f) { if (f in v) s[f] = v[f]; }); }
    else if (k === 'close') state.closeForm.reason = v.reason || '';
    else if (k === 'startAmend' && state.amendForm) state.amendForm.kind = v.kind || state.amendForm.kind;
    else if (k === 'correct' && state.corrForm) state.corrForm.values = v;
    else if (k === 'void' && state.voidForm) state.voidForm.reason = v.reason || '';
    else if (k === 'replace' && state.replForm) { state.replForm.file = v.file || ''; state.replForm.reason = v.reason || ''; }
  }
  function collectFilters(form) {
    var v = collect(form);
    delete v.st;
    var sts = Array.prototype.slice.call(form.querySelectorAll('input[name=st]:checked')).map(function (i) { return i.value; });
    if (sts.length) v.state = sts.join(','); else delete v.state;
    var lg = form.querySelector('input[name=legacy]');
    if (lg && lg.checked) v.legacy = '1'; else delete v.legacy;
    return v;
  }
  function mergeLockedTerms(v, cur, allowPartyEdit) {
    TERM_KEYS.forEach(function (key) {
      if (allowPartyEdit && (key === 'counterpartyId' || key === 'entityId')) return;
      v[key] = cur[key] == null ? '' : String(cur[key]);
    });
    return v;
  }
  function nn(v) { return v === '' || v == null ? null : v; }

  function onSubmit(form) {
    var k = form.getAttribute('data-form'), v = collect(form);
    if (k === 'importBatch') {
      captureImport(form);
      var b = state.importBatch;
      b.rows.forEach(function (row) { if (!row.recordId) row.error = importFile(b, row); });
      renderAll();
      return;
    }
    if (k === 'profile') { saveProfile(form); return; }
    if ((k === 'create' || k === 'edit') && !can('clm.counterparties.view')) v.counterpartyId = k === 'edit' && current() ? current().counterpartyId : null;
    var p3Submit = { correct: 'correctSubmit', 'void': 'voidSubmit', replace: 'replaceSubmit', startAmend: 'startAmendSubmit' }[k];
    if (p3Submit) { A[p3Submit](); renderAll(); return; }
    if (k === 'edit' && current() && isAmend(current())) { saveAmendment(current(), v); return; }
    if (k === 'edit' && current() && (current().archived || current().state === 'cancelled')) return;
    if (k === 'edit' && current()) {
      if (termsLockedFor(current())) mergeLockedTerms(v, current());
      else if (g8TermsLocked(current())) mergeLockedTerms(v, current(), !partiesFrozenBy(current()));
    }
    if (k === 'create') {
      state.createDraft = v;
      if (!activeTypes().length) return;
      var errs = validateRecord(v, 'create'); state.createErrors = errs;
      if (Object.keys(errs).length) { renderAll(); focusFirstError('s3'); return; }
      var seq = state.seq++, id = 'r' + seq + '-' + Date.now().toString(36);
      var r = rec(id, seq, v.title.trim(), nn(v.description), v.typeId, nn(v.entityId), nn(v.counterpartyId), v.ownerId, nn(v.amount), v.amount ? v.currency : null, nn(v.effective), nn(v.expiration), v.noticeValue ? Number(v.noticeValue) : null, v.noticeValue ? v.noticeUnit : null, nowStamp(), nowStamp());
      state.records.push(r);
      state.currentId = id;
      addHistory(id, 'created', 'created the contract', ['Owner: ' + owner(r.ownerId).name, 'Our legal entity: ' + (entityName(r.entityId) || 'none')]);
      state.createDraft = null; state.createErrors = {}; state.prefill = null;
      setToast('s4', 'Contract ' + r.number + ' created.');
      renderAll(); go('s4');
    } else if (k === 'edit') {
      var cur = current();
      var g8 = g8Refusal(cur, v);
      if (g8) { state.alerts.s4 = { key: g8.key, title: 'Server answered ' + g8.status, text: g8.msg, links: !!g8.links }; state.editDraft = null; renderAll(); return; }
      state.editDraft = Object.assign({ id: cur.id }, cur, v);
      var e2 = validateRecord(v, 'edit', cur);
      if (isSigned(cur)) {
        if (!v.counterpartyId) e2.counterpartyId = E('counterpartyRequired', 'A signed contract needs a counterparty profile.');
        if (!v.entityId) e2.entityId = E('legalEntityRequired', 'A signed contract needs our legal entity. Choose an active one.');
      }
      state.editErrors = e2;
      if (Object.keys(e2).length) { renderAll(); focusFirstError('s4'); return; }
      if (state.flags.conflict) { renderAll(); go('s17'); return; }
      var labels = { typeId: 'Record type', title: 'Title', description: 'Description', entityId: 'Our legal entity', counterpartyId: 'Counterparty', effective: 'Effective date', expiration: 'Expiration date' };
      var lines = [], partiesBefore = partySnapshot(cur);
      Object.keys(labels).forEach(function (f) {
        var before = cur[f] == null ? '' : String(cur[f]), after = v[f] == null ? '' : String(v[f]).trim();
        if (before === after) return;
        if (f === 'counterpartyId') lines.push(labels[f] + ': changed');
        else if (f === 'typeId') lines.push('Record type: ' + typeName(cur.typeId) + ' → ' + typeName(v.typeId));
        else if (f === 'entityId') lines.push('Our legal entity: ' + (entityName(cur.entityId) || 'none') + ' → ' + (entityName(v.entityId) || 'none'));
        else if (f === 'description') lines.push('Description: changed');
        else lines.push(labels[f] + ': ' + (before || 'empty') + ' → ' + (after || 'empty'));
        cur[f] = nn(after);
      });
      var newAmt = nn(v.amount), newCur = v.amount ? v.currency : null;
      if (String(newAmt) !== String(cur.amount) || newCur !== cur.currency) { lines.push('Value: ' + moneyText(cur.amount, cur.currency) + ' → ' + moneyText(newAmt, newCur)); cur.amount = newAmt; cur.currency = newCur; }
      var nvv = v.noticeValue ? Number(v.noticeValue) : null, nu = v.noticeValue ? v.noticeUnit : null;
      if (nvv !== cur.noticeValue || nu !== cur.noticeUnit) { lines.push('Notice period: ' + (cur.noticeValue != null ? cur.noticeValue + ' ' + cur.noticeUnit : 'none') + ' → ' + (nvv != null ? nvv + ' ' + nu : 'none')); cur.noticeValue = nvv; cur.noticeUnit = nu; }
      state.editDraft = null;
      var termChanged = lines.some(function (l) { return !/^(Title|Description):/.test(l); });
      var afterSig = isSigned(cur) && termChanged;
      if (DATE_STATES.indexOf(cur.state) >= 0) {
        var ns = dateState(cur);
        if (ns !== cur.state) { lines.push(stateLine(cur.state, ns, 're-evaluated from the dates')); cur.state = ns; cur.stateChangedAt = nowStamp(); }
      }
      var reached = lines.length ? propagateParties(cur, partiesBefore) : [];
      var pcEdit = profileChangeOpt(partiesBefore.counterpartyId, cur.counterpartyId);
      if (lines.length) { bump(cur); addHistory(cur.id, 'updated', 'updated metadata', lines.filter(function (l) { return !pcEdit || l !== 'Counterparty: changed'; }).concat(reached.length ? ['Also changed on ' + reached.join(', ')] : []), null, { afterSignature: afterSig ? (cur.needsReview ? 'import' : true) : false, flow: afterSig, profileChange: pcEdit }); setToast('s4', (afterSig ? 'Contract saved. The change is marked "' + (cur.needsReview ? 'Edited during import review' : 'Edited after signature') + '" in History.' : 'Contract saved.') + (reached.length ? ' It reached ' + reached.join(', ') + '.' : '')); }
      else setToast('s4', 'No changes to save.');
      renderAll();
    } else if (k === 'type') {
      var tf = state.typeForm, t = tf.id ? typeById(tf.id) : null, te = {};
      v.active = !!v.active;
      tf.values = v;
      if (!t) {
        if (!/^[a-z0-9_]+$/.test(v.code || '')) te.code = E('', 'Use lowercase letters, digits and underscores only.');
        else if (state.types.some(function (x) { return !x.deleted && x.code === v.code; })) te.code = E('recordTypeCodeTaken', 'A record type with the code “' + v.code + '” already exists.');
      }
      if (!String(v.name || '').trim()) te.name = E('', 'Enter a name.');
      tf.errors = te;
      if (Object.keys(te).length) { renderAll(); return; }
      if (t) { t.name = v.name.trim(); t.description = nn(v.description); t.sort = Number(v.sort) || 0; t.active = v.active; t.cv += 1; setToast('s9f', '“' + t.name + '” saved. Config version is now v' + t.cv + '.'); }
      else { var nt = { id: 't' + Date.now().toString(36), code: v.code, name: v.name.trim(), description: nn(v.description), active: v.active, sort: Number(v.sort) || 0, cv: 1, deleted: false }; state.types.push(nt); tf.id = nt.id; setToast('s9f', 'Record type “' + nt.name + '” created.'); }
      tf.values = null; renderAll();
    } else if (k === 'entity') {
      var ef = state.entityForm, en = ef.id ? entityById(ef.id) : null, ee = {};
      v.isDefault = !!v.isDefault; v.active = !!v.active; ef.values = v; ef.formError = null;
      if (!String(v.legalName || '').trim()) ee.legalName = E('', 'Enter the legal name.');
      if (v.email && !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(v.email)) ee.email = E('', 'Enter a valid email address.');
      ef.errors = ee;
      if (Object.keys(ee).length) { renderAll(); return; }
      if (en && en.isDefault && v.isDefault && !v.active) { ef.formError = E('legalEntityDefaultInactive', 'The default legal entity can\'t be deactivated. Set another entity as default first.'); renderAll(); return; }
      var first = !liveEntities().length;
      var target = en || { id: 'e' + Date.now().toString(36), deleted: false, isDefault: false };
      ['legalName', 'legalForm', 'reg', 'tax', 'street', 'city', 'postal', 'country', 'email'].forEach(function (f) { target[f] = (v[f] || '').trim(); });
      target.reg = target.reg.toUpperCase(); target.tax = target.tax.replace(/[\s.\-/]/g, '').toUpperCase();
      target.active = v.active;
      if (!en) state.entities.push(target);
      if (en && en.isDefault && !v.isDefault) target.isDefault = false;
      if ((v.isDefault || first) && !target.isDefault) {
        if (!target.active) { ef.formError = E('legalEntityDefaultInactive', 'An inactive entity can\'t be the default.'); if (!en) state.entities.pop(); renderAll(); return; }
        liveEntities().forEach(function (x) { x.isDefault = false; }); target.isDefault = true;
      }
      ef.id = target.id; ef.values = null; setToast('s10f', '“' + target.legalName + '” saved.' + (target.isDefault ? ' It is the default.' : ''));
      renderAll();
    }
  }
  function focusFirstError(sid) {
    setTimeout(function () {
      var el = document.querySelector('#' + sid + ' [aria-invalid="true"], #' + sid + ' .field-error');
      if (el && el.classList.contains('field-error')) el = el.parentElement.querySelector('input, select, textarea');
      if (el) el.focus({ preventScroll: false });
    }, 30);
  }

  /* ── events ──────────────────────────────────────────────── */
  document.addEventListener('click', function (ev) {
    var el = ev.target.closest('[data-act]');
    var gotoEl = ev.target.closest('[data-goto]');
    if (el && !el.disabled) {
      var act = el.getAttribute('data-act');
      if (el.tagName === 'INPUT' && el.type === 'radio') { if (act === 'setRole') { setRole(el.getAttribute('data-role')); } return; }
      if (A[act]) {
        if (!gotoEl && el.tagName !== 'INPUT') ev.preventDefault();
        var fr = el.closest('[data-frame]');
        state.lastFrame = fr ? fr.getAttribute('data-frame') : null;
        var res = A[act](el);
        if (res !== 'noRender') {
          renderAll();
          if (act === 'openRename') refocus('rn-title');
          if (act === 'removeDoc') refocus('rm-confirm');
          if (act === 'deleteEntity') refocus('led-confirm');
          if (act === 'movePkg' && state.focusMove) {
            var fm = state.focusMove; state.focusMove = null;
            var mb = document.querySelector('[data-frame="s18"] [data-act="movePkg"][data-id="' + fm.id + '"][data-dir="' + fm.dir + '"]');
            if (!mb || mb.disabled) mb = document.querySelector('[data-frame="s18"] [data-act="movePkg"][data-id="' + fm.id + '"]:not([disabled])');
            if (mb) mb.focus({ preventScroll: true });
          }
        }
      }
    }
    if (gotoEl) focusDialogSoon(gotoEl.getAttribute('data-goto'));
  });
  document.addEventListener('submit', function (ev) {
    var form = ev.target.closest('form[data-form]');
    if (!form) return;
    ev.preventDefault();
    onSubmit(form);
  });
  document.addEventListener('input', function (ev) {
    var t = ev.target;
    if (t.id === 'list-search') { state.list.search = t.value; renderFrame('s1'); refocus('list-search'); return; }
    if (t.id === 'ho-note') { var c = document.querySelector('[data-counter="ho-note"]'); if (c) c.textContent = t.value.length + ' / 2000'; }
    if (t.id === 'cl-reason') { var c2 = document.querySelector('[data-counter="cl-reason"]'); if (c2) c2.textContent = t.value.length + ' / 2000'; }
    if (t.hasAttribute && t.hasAttribute('data-today')) return;
    var form = t.closest && t.closest('form[data-form]');
    if (form) captureDraft(form);
  });
  document.addEventListener('change', function (ev) {
    var t = ev.target;
    if (t.closest && t.closest('form[data-form="importBatch"]')) {
      captureImport(importsForm());
      if (/-signed$/.test(t.name)) { renderFrame('s31'); refocus(t.name); }
      return;
    }
    if (t.id === 'role-select') { setRole(t.value); return; }
    if (t.hasAttribute && t.hasAttribute('data-today')) {
      if (!/^\d{4}-\d{2}-\d{2}$/.test(t.value)) return;
      state.today = t.value;
      if (state.flags.holdJob) state.jobLog = 'Today is ' + state.today + '. The daily job is held: contracts whose dates moved on show "State update pending".';
      else runJob();
      setToast('s23', state.jobLog);
      renderAll(); return;
    }
    if (t.hasAttribute && t.hasAttribute('data-stale')) return;
    if (t.hasAttribute && t.hasAttribute('data-flag')) {
      state.flags[t.getAttribute('data-flag')] = t.checked;
      if (t.getAttribute('data-flag') === 'noEntity' || t.getAttribute('data-flag') === 'noType') state.createDraft = null;
      renderAll(); return;
    }
    if (t.id === 'profile-select') { state.profileId = t.value; state.profileArchived = false; renderAll(); return; }
    var form = t.closest && t.closest('form[data-form]');
    if (!form) return;
    if (t.name === 'currency' && form.getAttribute('data-form') === 'filters') {
      form.querySelectorAll('input[name=vmin], input[name=vmax]').forEach(function (i) { i.disabled = !t.value; });
    }
    var fk = form.getAttribute('data-form');
    if (fk === 'profile' && t.name === 'screened') {
      captureDraft(form);
      if (!t.checked) state.profileDraft.screeningValidUntil = null;
      renderAll(); refocus('profile-screened'); return;
    }
    if (fk === 'sign' && (t.name === 'source' || t.name === 'file' || t.name === 'version')) {
      captureDraft(form);
      state.sign.errors = {}; state.sign.error = null;
      renderAll(); refocus(t.id); return;
    }
    if (t.name === 'file' && form.getAttribute('data-form') === 'upload') {
      var title = form.querySelector('input[name=title]');
      if (title && t.value !== '') title.placeholder = stem(FILES[Number(t.value)].name);
    }
    captureDraft(form);
  });
  document.addEventListener('keydown', function (ev) {
    var dlg = ev.target.closest && ev.target.closest('[data-dialog]');
    if (!dlg) return;
    var dfr = dlg.closest('[data-frame]');
    if (dfr) state.lastFrame = dfr.getAttribute('data-frame');
    if (ev.key === 'Escape') {
      ev.preventDefault(); ev.stopPropagation();
      var cancel = dlg.getAttribute('data-cancel'), cg = dlg.getAttribute('data-cancel-goto');
      if (cancel && A[cancel]) A[cancel](dlg);
      renderAll();
      if (cg) go(cg);
      return;
    }
    if (ev.key === 'Enter' && (ev.metaKey || ev.ctrlKey)) {
      ev.preventDefault();
      var s = dlg.getAttribute('data-submit');
      if (s && A[s]) { A[s](dlg); renderAll(); }
    }
  });
  document.getElementById('reset-state').addEventListener('click', resetAll);

  window.__clmFlash = function (text) {
    var t = document.createElement('div');
    t.className = 'toast proto-toast'; t.setAttribute('role', 'status'); t.textContent = text;
    document.body.appendChild(t);
    setTimeout(function () { t.remove(); }, 2400);
  };
  window.__clmState = function () { return state; };
  window.__clmRender = renderAll;
  window.__clmApi = {
    createAmendment: function (id, kind) { var res = apiCreateAmendment(recordById(id), kind); renderAll(); return res; },
    confirmExtension: function (id) { var res = apiConfirmExtension(recordById(id)); renderAll(); return res; },
    transition: function (id, action, extra) { var res = apiTransition(recordById(id), action, extra); renderAll(); return res; },
    sign: function (id, s) { var res = apiSign(recordById(id), Object.assign({ source: 'upload', file: 6, signedOn: state.today }, s || {})); renderAll(); return res; },
    undoSign: function (key) { var res = undoSign(key); renderAll(); return res; },
    undoTransition: function (key) { var res = undoTransition(key); renderAll(); return res; },
    runJob: function () { var res = runJob(); renderAll(); return res; },
    correct: function (id, v) { var res = apiCorrect(recordById(id), v); renderAll(); return res; },
    undoCorrect: function (key) { var res = undoCorrect(key); renderAll(); return res; },
    voidAmendment: function (id, reason) { var res = apiVoid(recordById(id), reason); renderAll(); return res; },
    undoVoid: function (key) { var res = undoVoid(key); renderAll(); return res; },
    replaceVersion: function (id, docId, n, file, reason) { var res = apiReplaceVersion(recordById(id), docById(docId), n, file, reason); renderAll(); return res; },
    undoReplace: function (key) { var res = undoReplace(key); renderAll(); return res; },
    copy: function (id) { var res = apiCopy(recordById(id)); renderAll(); return res; },
    undoCopy: function (key) { var res = undoCopy(key); renderAll(); return res; },
    del: function (id) { var res = apiDelete(recordById(id)); renderAll(); return res; },
    undoDelete: function (id) { var res = apiUndoDelete(recordById(id)); renderAll(); return res; },
    importRow: function (i) { var b = state.importBatch, row = b.rows[i], err = importFile(b, row); row.error = err; renderAll(); return err; },
    textWorker: function () { var res = runTextWorker(); renderAll(); return res; },
    textBackfill: function () { var res = runTextBackfill(); renderAll(); return res; },
    searchIds: function (q) { return Array.from(listSearchIds(String(q).toLowerCase())).sort(); }
  };

  renderAll();
})();
