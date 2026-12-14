/* CLM phases 1 and 2 prototype: in-memory state and screen rendering.
 * Phase 2 adds Contract State, the Contract Package, manual signature, close/cancel and the daily date job.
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
    signer: { label: 'Signer', user: 'u2', features: ['clm.view', 'clm.manage', 'clm.sign', 'clm.counterparties.view', 'currencies.view', 'customers.companies.view', 'customers.people.view', 'customers.deals.view'], desc: 'Record signatures and edit signed terms.' },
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
    ['closed', 'Closed', 'neutral'], ['cancelled', 'Cancelled', 'neutral']
  ];
  var STATE_LABEL = {}, STATE_TONE = {};
  STATES.forEach(function (s) { STATE_LABEL[s[0]] = s[1]; STATE_TONE[s[0]] = s[2]; });
  var DATE_STATES = ['awaiting_effective_date', 'active', 'expired'];
  var SIGNED_STATES = ['awaiting_effective_date', 'active', 'expired', 'closed'];
  var PRE_SIGN = ['draft', 'in_review', 'in_signature'];
  var TRANSITIONS = {
    start_review: ['draft'], return_to_draft: ['in_review'], return_to_review: ['in_signature'], send_to_signature: ['in_review'],
    record_signature: PRE_SIGN, confirm_reviewed: ['draft'], close: DATE_STATES, cancel: PRE_SIGN
  };
  var TARGET = { start_review: 'in_review', return_to_draft: 'draft', send_to_signature: 'in_signature', return_to_review: 'in_review', close: 'closed', cancel: 'cancelled', confirm_reviewed: 'draft' };
  var ACTION_LABEL = { start_review: 'Start review', return_to_draft: 'Return to draft', send_to_signature: 'Send for signature', return_to_review: 'Return to review', record_signature: 'Record signature', close: 'Close contract', cancel: 'Cancel contract', confirm_reviewed: 'Mark as reviewed' };
  var ACTION_DONE = { start_review: 'started the review', return_to_draft: 'returned the contract to draft', send_to_signature: 'sent the contract for signature', return_to_review: 'returned the contract to review', close: 'closed the contract', cancel: 'cancelled the contract', confirm_reviewed: 'marked the contract as reviewed' };
  var PROFILE_GROUPS = { prep: ['draft', 'in_review', 'in_signature'], force: ['awaiting_effective_date', 'active'], ended: ['expired', 'closed', 'cancelled'] };
  var TERM_KEYS = ['typeId', 'entityId', 'counterpartyId', 'amount', 'currency', 'noticeValue', 'noticeUnit', 'effective', 'expiration'];
  var PROCESS_FLOW_VERSION = 1;
  var FIXTURE_TODAY = '2026-12-11';

  function fixtures() {
    var s = {
      role: 'admin',
      seq: 125,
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
        rec('r118', 118, 'Distribution terms — Tessaline DACH', 'Exclusive distribution of ceramic lines in Germany, Austria, Switzerland.', 't5', 'e3', 'cp3', 'u3', '120000', 'EUR', '2024-07-01', '2026-06-30', 3, 'months', '2024-06-10 15:03', '2026-05-18 08:20'),
        rec('r119', 119, 'Master Service Agreement — Quillbrook', 'Warehousing and last-mile services, framework with yearly price review.', 't2', 'e2', 'cp2', 'u1', '250000', 'EUR', '2026-01-01', '2028-12-31', 6, 'months', '2025-11-03 10:00', '2026-11-28 16:45'),
        rec('r121', 121, 'Sales Contract — Orvane clinic rollout', 'Hardware and onboarding for 14 clinics.', 't3', 'e1', 'cp4', 'u2', '1480000', 'PLN', '2026-09-15', '2027-09-14', 60, 'days', '2026-08-30 13:30', '2026-12-01 09:05'),
        rec('r122', 122, 'Kestrelmoor kiln parts supply', 'Spare parts for kiln line 3, quarterly deliveries.', 't3', 'e1', 'cp5', 'u3', '86500.50', 'USD', '2026-11-01', '2027-10-31', 4, 'weeks', '2026-10-20 12:00', '2026-12-04 10:10'),
        rec('r123', 123, 'Velloran 2027 supply agreement', 'Supply of packaging film for 2027 to 2029 with volume rebates.', 't2', 'e1', 'cp1', 'u1', '412000', 'PLN', '2027-01-01', '2029-12-31', 3, 'months', '2026-10-14 08:30', '2026-12-09 14:22'),
        rec('r124', 124, 'Pilot evaluation — Tessaline', null, 't4', 'e1', 'cp3', 'u2', null, null, null, null, null, null, '2026-12-08 17:02', '2026-12-08 17:02')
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
        doc('dI', 'r118', 'contract', 'Distribution agreement', [ver(1, 'Tessaline_distribution.pdf', 640000, 'u3', '2024-06-28 10:00', null)]),
        doc('dJ', 'r118', 'schedule', 'Territory map', [ver(1, 'Territory_map.png', 520000, 'u3', '2024-06-28 10:05', null)]),
        doc('dK', 'r122', 'contract', 'Kiln parts supply terms', [ver(1, 'Kestrelmoor_supply_terms.docx', 88000, 'u3', '2026-10-20 12:30', null)]),
        doc('dL', 'r116', 'contract', 'Cold-chain pilot agreement', [ver(1, 'Cold_chain_pilot.pdf', 410000, 'u4', '2025-01-10 10:20', null)]),
        doc('dM', 'r121', 'supporting', 'Clinic list and opening dates', [ver(1, 'Orvane_clinic_list.pdf', 120000, 'u2', '2026-11-20 11:00', 'Internal planning list.')]),
        doc('dN', 'r124', 'contract', 'Pilot evaluation agreement', [ver(1, 'Tessaline_pilot_evaluation.pdf', 280000, 'u2', '2026-12-02 15:00', null)]),
        doc('dO', 'r117', 'supporting', 'Data exchange log', [ver(1, 'Velloran_data_exchange_log.pdf', 95000, 'u2', '2025-06-12 09:30', 'Which files were shared and when.')])
      ],
      history: {},
      list: { view: 'active', search: '', filters: {}, filterDraft: null, filterOpen: false, filterError: null, sort: { key: 'updated', dir: 'desc' } },
      flags: { noEntity: false, noType: false, conflict: false, guard: false, tooLarge: false, quota: false, ownerLost: false, holdJob: false, staleSign: false },
      today: FIXTURE_TODAY,
      lastFrame: null, dialogBack: 's4',
      send: { error: null },
      sign: null,
      closeForm: { reason: '', error: null },
      cancelForm: { error: null },
      undo: {},
      profileSeg: 'all',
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
    pk('dI', 0, true); pk('dJ', 1); signed('r118', '2024-06-28', 'dI', 'Tessaline_distribution_signed.pdf', 690000, 'u3', '2024-06-28 16:00');
    pk('dD', 0, true); pk('dE', 1);
    pk('dH', 0, true);
    pk('dK', 0, true);
    pk('dN', 0, true); signed('r124', '2026-12-05', 'dN', 'Tessaline_pilot_signed.jpeg', 1800000, 'u2', '2026-12-08 17:00');
    s.history.r124 = [
      hist('2026-12-08 17:00', 'u2', 'signed', 'recorded the signature', ['Signed on: 2026-12-05', 'Signed copy: Tessaline_pilot_signed.jpeg (v2 of “Pilot evaluation agreement”)', 'Documents marked signed: Pilot evaluation agreement', 'Contract state: In signature → Awaiting effective date'], null, 'Other', 1)
    ];
    s.history.r124[0].flow = PROCESS_FLOW_VERSION;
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
    return { id: id, seq: seq, number: num(seq), title: title, description: description, typeId: typeId, entityId: entityId, counterpartyId: counterpartyId, ownerId: ownerId, amount: amount, currency: currency, effective: effective, expiration: expiration, noticeValue: noticeValue, noticeUnit: noticeUnit, createdAt: createdAt, updatedAt: updatedAt, deleted: false, archived: false, state: 'draft', stateChangedAt: createdAt, legacy: false, closureReason: null, rev: 1 };
  }
  function doc(id, recordId, kind, title, versions) { return { id: id, recordId: recordId, kind: kind, title: title, versions: versions, deleted: false, inPackage: false, isPrimary: false, order: null, sig: 'not_signed', signedOn: null }; }
  function ver(n, fileName, size, by, at, note) { return { n: n, fileName: fileName, size: size, by: by, at: at, note: note, signedCopy: false, snapshot: null }; }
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
    if (opts && opts.afterSignature) h.afterSignature = true;
    if (opts && opts.flow) h.flow = PROCESS_FLOW_VERSION;
    (state.history[rid] = state.history[rid] || []).push(h);
    return h;
  }
  function bump(r) { r.updatedAt = nowStamp(); r.rev = (r.rev || 1) + 1; }

  /* ── phase 2 helpers: state, package, guard, refusals ────── */
  function stateLabel(s) { return STATE_LABEL[s] || s; }
  function stateBadge(r) { return '<span class="badge badge-' + STATE_TONE[r.state] + '" data-state="' + r.state + '">' + esc(stateLabel(r.state)) + '</span>'; }
  function addDays(day, n) { var d = new Date(day + 'T00:00:00Z'); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); }
  function dateState(r, today) {
    today = today || state.today;
    if (r.effective && r.effective > today) return 'awaiting_effective_date';
    if (r.expiration && r.expiration < today) return 'expired';
    return 'active';
  }
  function syncPending(r) { return DATE_STATES.indexOf(r.state) >= 0 && dateState(r) !== r.state; }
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
  function curVer(d) { return d.versions[d.versions.length - 1]; }
  function sigBadge(d) { return d.sig === 'signed' ? '<span class="badge badge-success" data-sig="signed">Signed</span>' : '<span class="badge badge-neutral" data-sig="not_signed">Not signed</span>'; }
  function refuse(key, status, msg) { return { key: key ? 'clm.errors.' + key : '', status: status, msg: msg }; }
  function wsFrame(f) { return ['s4', 's6', 's7', 's18'].indexOf(f) >= 0 ? f : (f === 's15' || f === 's16') ? (state.upload && state.upload.back) || 's6' : 's4'; }
  function readOnlyMsg(r) { return r.state === 'cancelled' ? 'This contract is cancelled and read-only.' : 'This contract is closed: only its title and description can change.'; }
  function termsLockedFor(r) { return r.state === 'in_signature' || r.state === 'closed' || (isSigned(r) && !can('clm.sign')); }
  function allowedActions(r) {
    if (!r || r.deleted || r.archived) return [];
    var out = [];
    Object.keys(TRANSITIONS).forEach(function (a) {
      if (TRANSITIONS[a].indexOf(r.state) < 0) return;
      if (a === 'confirm_reviewed' && !r.legacy) return;
      if (a === 'record_signature' ? can('clm.sign') : can('clm.manage')) out.push(a);
    });
    return out;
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
    return items;
  }
  function guardHtml(items, title) {
    if (!items.length) return '';
    return '<div class="alert alert-warning" role="status" data-guard-list>' + icon('warn') + '<div class="grow"><div class="alert-title">' + esc(title) + '</div><ul class="guard-list">' +
      items.map(function (g) {
        return '<li data-guard="' + esc(g.key) + '" title="' + esc(g.key ? 'clm.errors.' + g.key : '') + '">' + esc(g.msg) + ' <a class="link" href="#' + g.go + '" data-goto="' + g.go + '">' + esc(g.fix) + '</a>' +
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
    if (r.state === 'closed' || r.state === 'cancelled') return refuse('recordReadOnly', 409, 'This contract is ' + stateLabel(r.state).toLowerCase() + ': its documents are read-only.');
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
    return '<select class="select" name="' + name + '" id="' + (attrs && attrs.id ? attrs.id : '') + '"' + (attrs && attrs.disabled ? ' disabled' : '') + (attrs && attrs.invalid ? ' aria-invalid="true"' : '') + '>' +
      options.map(function (o) { return '<option value="' + esc(o[0]) + '"' + (String(o[0]) === String(value == null ? '' : value) ? ' selected' : '') + '>' + esc(o[1]) + '</option>'; }).join('') + '</select>';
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
  function filteredRecords() {
    var L = state.list, f = L.filters, q = L.search.trim().toLowerCase();
    if (L.sort.key === 'value' && !f.currency) L.sort = { key: 'updated', dir: 'desc' };
    var archivedView = L.view === 'archived';
    var rows = liveRecords().filter(function (r) {
      if (!!r.archived !== archivedView) return false;
      if (q && [r.number, r.title, r.description || ''].join(' ').toLowerCase().indexOf(q) < 0) return false;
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
    if (f.typeId) chip('typeId', 'Type: ' + typeName(f.typeId));
    if (f.ownerId) chip('ownerId', 'Owner: ' + owner(f.ownerId).name + (isEligible(f.ownerId) ? '' : ' (no access)'));
    if (f.counterpartyId) chip('counterpartyId', 'Counterparty: ' + profileLabel(f.counterpartyId));
    if (f.entityId) chip('entityId', 'Our legal entity: ' + entityName(f.entityId));
    if (f.currency) chip('currency', 'Value: ' + f.currency + (f.vmin || f.vmax ? ' ' + (f.vmin || '0') + '–' + (f.vmax || '∞') : ''));
    if (f.effFrom || f.effTo) chip('eff', 'Effective: ' + (f.effFrom || '…') + ' to ' + (f.effTo || '…'));
    if (f.expFrom || f.expTo) chip('exp', 'Expiration: ' + (f.expFrom || '…') + ' to ' + (f.expTo || '…'));
    if (f.state) chip('state', 'State: ' + f.state.split(',').map(stateLabel).join(', '));
    if (f.legacy) chip('legacy', 'Not reviewed');
    return chips;
  }
  function filterPanel() {
    var d = state.list.filterDraft || state.list.filters;

    var cur = d.currency || '';
    return '<form class="filter-panel" data-form="filters" aria-label="Filters"><div class="filter-grid">' +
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
      '</div><fieldset class="state-filter mt-2"><legend class="t-label">Contract state</legend><div class="row wrap">' +
      STATES.map(function (s) { var on = (d.state || '').split(',').indexOf(s[0]) >= 0; return '<label class="row"><input type="checkbox" name="st" value="' + s[0] + '"' + (on ? ' checked' : '') + ' /> ' + esc(s[1]) + '</label>'; }).join('') +
      '</div><label class="row mt-2"><input type="checkbox" name="legacy" value="1"' + (d.legacy ? ' checked' : '') + ' /> Not reviewed only <span class="t-hint">(created before contract states existed)</span></label></fieldset><div class="row mt-2"><button type="button" class="btn btn-primary btn-sm" data-act="applyFilters">Apply filters</button><button type="button" class="btn btn-ghost btn-sm" data-act="clearFilters">Clear all</button><span class="t-hint">Dates compare as UTC calendar dates (A20).</span></div></form>';
  }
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
    var archivedCount = liveRecords().filter(function (r) { return r.archived; }).length;
    var activeCount = liveRecords().length - archivedCount;
    var bulkOn = can('clm.manage') && !archivedView, B = state.bulk;
    B.ids = B.ids.filter(function (id) { var x = recordById(id); return x && !x.deleted && !x.archived && rows.indexOf(x) >= 0; });
    var allOn = bulkOn && rows.length > 0 && B.ids.length === rows.length;
    var selTh = bulkOn ? '<th style="width:2.5rem"><input type="checkbox" data-act="bulkToggleAll" aria-label="Select all contracts on this page"' + (allOn ? ' checked' : '') + ' /></th>' : '';
    var head = '<tr>' + selTh + sortTh('Number', 'number') + '<th>Title</th>' + sortTh('State', 'state') + '<th>Type</th><th>Counterparty</th><th>Our legal entity</th>' + sortTh('Value', 'value', true) + sortTh('Effective', 'effective') + sortTh('Expiration', 'expiration') + '<th>Owner</th><th class="right">Docs</th>' + sortTh('Updated', 'updated') + '<th class="right"><span class="sr-only" style="position:absolute;width:1px;height:1px;overflow:hidden;clip:rect(0 0 0 0)">Actions</span></th></tr>';
    var body = rows.map(function (r) {
      var cp = esc(profileLabel(r.counterpartyId));
      var t = typeById(r.typeId), e = entityById(r.entityId);
      return '<tr' + (B.ids.indexOf(r.id) >= 0 ? ' aria-selected="true"' : '') + '>' + (bulkOn ? '<td><input type="checkbox" data-act="bulkToggle" data-id="' + r.id + '" aria-label="Select ' + r.number + '"' + (B.ids.indexOf(r.id) >= 0 ? ' checked' : '') + ' /></td>' : '') + '<td><a class="link t-mono" href="#s4" data-goto="s4" data-act="openRecord" data-id="' + r.id + '">' + r.number + '</a></td>' +
        '<td><a class="link" href="#s4" data-goto="s4" data-act="openRecord" data-id="' + r.id + '">' + esc(r.title) + '</a>' + archivedBadge(r) + '</td>' +
        '<td data-col="state">' + stateBadge(r) + (r.legacy ? ' <span class="badge badge-warning" data-legacy title="Created before contract states existed: confirm its state">Not reviewed</span>' : '') + pendingChip(r) + '</td>' +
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
    var html = noEntityBanner() + skippedBox + '<div class="dt"><div class="dt-head"><div class="dt-head-row"><h1 class="t-table-title">Contracts</h1><div class="dt-head-actions">' + oos('Import', 'phase 4') +
      newContractBtn('s1') + '</div></div>' + viewTabs +
      '<div class="dt-toolbar"><div class="dt-toolbar-row"><div class="dt-search"><input id="list-search" class="input" type="search" placeholder="Search by number, title or description" aria-label="Search by number, title or description" value="' + esc(state.list.search) + '" /></div>' +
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
    recordArchived: 'it was archived meanwhile',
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
      '<div class="dt-toolbar"><div class="dt-toolbar-row"><div class="dt-search"><input class="input" type="search" placeholder="Search by number, title or description" aria-label="Search by number, title or description" value="' + esc(search || '') + '" readonly /></div><button type="button" class="btn btn-outline">' + icon('filter') + ' Filters</button></div></div></div><div style="padding:1rem">' + inner + '</div></div>';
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
  function recordFields(prefix, v, errs, mode, r, termsLocked) {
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
      field('Record type', prefix + '-typeId', sel('typeId', typeOpts, v.typeId, { id: prefix + '-typeId', invalid: !!errs.typeId, disabled: termsLocked }), errs.typeId, null, true) +
      field('Title', prefix + '-title', '<input class="input' + (errs.title ? ' input-invalid' : '') + '" id="' + prefix + '-title" name="title" maxlength="500" value="' + esc(v.title || '') + '"' + (errs.title ? ' aria-invalid="true"' : '') + ' />', errs.title, null, true) +
      field('Description', prefix + '-description', '<textarea class="textarea" id="' + prefix + '-description" name="description">' + esc(v.description || '') + '</textarea>') + '</div>' +
      (termsLocked ? '<fieldset class="terms-fs" disabled data-terms-locked>' : '') +
      '<div class="form-group"><div class="title">Parties</div><div class="form-grid form-grid-2">' +
      field('Our legal entity', prefix + '-entityId', sel('entityId', entOpts, v.entityId, { id: prefix + '-entityId' }), errs.entityId, 'The company on our side that signs.') +

      cpPicker + '</div></div>' +
      '<div class="form-group"><div class="title">Commercial terms</div><div class="form-grid form-grid-2">' +
      field('Value', prefix + '-amount', '<div class="input-group"><input class="input' + (errs.amount ? ' input-invalid' : '') + '" id="' + prefix + '-amount" name="amount" inputmode="decimal" placeholder="0.00" value="' + esc(v.amount || '') + '"' + (errs.amount ? ' aria-invalid="true"' : '') + ' />' +
        sel('currency', [['', 'Currency']].concat((v.currency && CURRENCIES.indexOf(v.currency) < 0 ? [[v.currency, v.currency]] : []).concat(CURRENCIES.map(function (c) { return [c, c]; }))), v.currency, { id: prefix + '-currency', invalid: !!errs.currency }) + '</div>', errs.amount || errs.currency, 'Active currencies of your organization.') +
      field('Notice period', prefix + '-noticeValue', '<div class="input-group"><input class="input" id="' + prefix + '-noticeValue" name="noticeValue" inputmode="numeric" placeholder="e.g. 3" value="' + esc(v.noticeValue == null ? '' : v.noticeValue) + '" />' + sel('noticeUnit', UNITS, v.noticeUnit || 'months', { id: prefix + '-noticeUnit' }) + '</div>', errs.noticeValue) +
      field('Effective date', prefix + '-effective', '<input class="input" type="date" id="' + prefix + '-effective" name="effective" value="' + esc(v.effective || '') + '" />', errs.effective) +
      field('Expiration date', prefix + '-expiration', '<input class="input' + (errs.expiration ? ' input-invalid' : '') + '" type="date" id="' + prefix + '-expiration" name="expiration" value="' + esc(v.expiration || '') + '"' + (errs.expiration ? ' aria-invalid="true"' : '') + ' />', errs.expiration) +
      '</div></div>' + (termsLocked ? '</fieldset>' : '') + '</div>';
    var right = '<div class="form-col">';
    if (mode === 'create') {
      right += '<div class="form-group"><div class="title">Ownership</div>' + field('Owner', prefix + '-ownerId', sel('ownerId', owners.map(function (k) { return [k, USERS[k].name + (k === me() ? ' (you)' : '')]; }), v.ownerId, { id: prefix + '-ownerId' }), errs.ownerId, 'Only active users with Contracts access are listed.') + '</div>' +
        '<div class="form-group"><div class="title">Record number</div><p class="t-hint" style="margin:0">Assigned when you save, in the form CR-000123. Numbers are never reused.</p></div>';
    } else {
      right += '<div class="form-group"><div class="title">Record</div><div class="field"><span class="t-label">Record number</span><span class="t-mono">' + r.number + '</span></div>' +
        '<div class="field"><span class="t-label">Owner</span><span class="row" style="justify-content:space-between;gap:0.5rem"><span class="row">' + avatar(r.ownerId) + esc(owner(r.ownerId).name) + noAccessBadge(r.ownerId) + '</span>' + (can('clm.manage') && !r.archived && r.state !== 'cancelled' ? '<a class="btn btn-outline btn-sm" href="#s5" data-goto="s5" data-act="openHandover" data-handover="owner-field">' + icon('handover') + ' Hand over</a>' : '') + '</span></div>' +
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
    var html = '<div class="page-head"><div><h1 class="t-page-title">New contract</h1><p>Create the contract record first; add files in its Documents tab.</p></div></div>' + alerts +
      '<form data-form="create" novalidate>' + recordFields('cr', v, state.createErrors, 'create') +
      '<div class="form-foot mt-2"><div class="actions">' + oos('From template', 'later spec') + '<a class="btn btn-outline" href="#s1" data-goto="s1" data-act="cancelCreate">Cancel</a><button class="btn btn-primary" type="submit"' + (noType ? ' disabled aria-disabled="true"' : '') + '>' + icon('save') + ' Create contract</button></div></div></form>';
    return shell(Object.assign(base, { body: html }));
  }

  /* ── workspace header and screens 4, 4b, 5, 6, 6b, 6c, 7, 8 ─ */
  function current() { return recordById(state.currentId); }
  function recHeader(r, tab) {
    var t = typeById(r.typeId), e = entityById(r.entityId);
    var manage = can('clm.manage');
    var actions = stateActionsHtml(r) + oos('Amend', 'phase 3') +
      (manage && !r.archived && r.state !== 'cancelled' ? '<a class="btn btn-outline" href="#s5" data-goto="s5" data-act="openHandover">' + icon('handover') + ' Hand over</a>' : '') +
      (manage ? (r.archived ? '<button type="button" class="btn btn-outline" data-act="unarchiveRecord" data-id="' + r.id + '">' + icon('archive') + ' Unarchive</button>' : '<button type="button" class="btn btn-outline" data-act="archiveRecord" data-id="' + r.id + '">' + icon('archive') + ' Archive</button>') : '') +
      (can('clm.delete') ? '<a class="btn btn-destructive-outline" href="#s8" data-goto="s8">' + icon('trash') + ' Delete</a>' : '');
    function tabBtn(label, id, key, count) { return '<button type="button" role="tab" data-goto="' + id + '" aria-selected="' + (tab === key) + '">' + label + (count != null ? ' <span class="tab-count">' + count + '</span>' : '') + '</button>'; }
    return '<div class="rec-head"><a class="back-link" href="#s1" data-goto="s1">' + icon('chevron-left') + ' Contracts</a><div class="rec-head-top"><div class="stack-2"><div class="rec-number">' + r.number + '</div><h1 class="t-page-title">' + esc(r.title) + '</h1>' +
      '<div class="rec-meta">' + stateBadge(r) + pendingChip(r) + '<span class="badge badge-neutral">' + esc(t ? t.name : '—') + '</span>' + (r.archived ? archivedBadge(r).trim() : '') + '<span class="row">' + avatar(r.ownerId) + 'Owner: ' + esc(owner(r.ownerId).name) + noAccessBadge(r.ownerId) + '</span><span class="row">' + icon('building').replace('<svg', '<svg style="width:1rem;height:1rem"') + esc(e ? e.legalName : 'No legal entity') + (e && e.deleted ? entityBadge(e) : '') + '</span><span class="num">Updated ' + esc(r.updatedAt) + '</span></div></div>' +
      '<div class="page-actions">' + actions + '</div></div>' + legacyBanner(r) +
      '<div class="tabs" role="tablist" aria-label="Contract sections">' + tabBtn('Details', 's4', 'details') + tabBtn('Contract Package', 's18', 'package', pkgDocs(r.id).length) + tabBtn('Documents', 's6', 'documents', outDocs(r.id).length) + tabBtn('History', 's7', 'history', (state.history[r.id] || []).length) + '</div></div>';
  }
  function stateActionsHtml(r) {
    var primary = { draft: 'start_review', in_review: 'send_to_signature', in_signature: 'record_signature' }[r.state];
    var ic = { start_review: 'send', return_to_draft: 'undo', return_to_review: 'undo', send_to_signature: 'send', record_signature: 'signature', close: 'lock', cancel: 'circle-x' };
    var dialogs = { send_to_signature: ['s19', 'openSend'], record_signature: ['s20', 'openSign'], close: ['s21', 'openClose'], cancel: ['s22', 'openCancel'] };
    return allowedActions(r).filter(function (a) { return a !== 'confirm_reviewed'; }).map(function (a) {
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
    var o = { screen: screen, url: '/backend/clm/records/' + (r ? r.id.replace('r', '0b7c-') : '…') + (tab === 'documents' ? '?tab=documents' : tab === 'history' ? '?tab=history' : tab === 'package' ? '?tab=package' : ''), nav: 'contracts', crumbs: [['Contracts', 's1'],[r ? r.number : 'Contract']] };
    return Object.assign(o, extra || {});
  }
  function missingRecord() {
    return '<div class="empty"><div class="empty-icon">' + icon('file') + '</div><strong>This contract does not exist or was deleted</strong><a class="btn btn-outline btn-sm" href="#s1" data-goto="s1">Back to contracts</a></div>';
  }
  function detailsBody(r, prefix) {
    var v = state.editDraft && state.editDraft.id === r.id ? state.editDraft : Object.assign({ id: r.id }, r);
    var warn = '';
    var t = typeById(r.typeId), e = entityById(r.entityId);
    if (t && !t.active) warn += '<div class="alert alert-warning" role="status">' + icon('warn') + '<div><div class="alert-title">Record type “' + esc(t.name) + '” is inactive</div><div>This contract keeps it. It can\'t be chosen for other contracts; if you change the type, pick an active one.</div></div></div>';
    if (r.archived) warn += '<div class="alert alert-info" role="status" data-banner="archived">' + icon('archive') + '<div class="grow"><div class="alert-title">This contract is archived</div><div>It is read-only and shown only under Archived Contracts. Unarchive it to edit details, hand it over or change documents.</div>' +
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
      else if (isSigned(r) && !can('clm.sign')) warn += '<div class="alert alert-info" role="status" data-notice="terms-signer-only">' + icon('lock') + '<div>This contract is signed. Only users who can record signatures (<code class="t-mono">clm.sign</code>) can change its terms. You can still edit the title and description.</div></div>';
      else if (isSigned(r)) warn += '<div class="alert alert-info" role="status" data-notice="terms-after-signature">' + icon('info') + '<div>This contract is signed. Changes to its terms are marked "Edited after signature" in History, and date changes re-evaluate the state. Until phase 3, this is the only way to fix them.</div></div>';
    }
    if (!prefix) warn += alertBox('s4');
    var canEdit = can('clm.manage') && !r.archived && r.state !== 'cancelled';
    var ro = r.archived ? ' disabled data-readonly="archived"' : r.state === 'cancelled' ? ' disabled data-readonly="cancelled"' : '';
    return recHeader(r, 'details') + warn + '<form data-form="edit" novalidate><fieldset' + ro + ' style="border:0;padding:0;margin:0;min-width:0">' + recordFields(prefix || 'ed', v, state.editErrors, 'edit', r, termsLocked) + '</fieldset>' +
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
    if (r.archived || r.state === 'cancelled') return shell(wsBase('s5', 'details', { body: detailsBody(r, 'bg5') }));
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
    return '<div class="t-hint">' + esc(cv.fileName) + ' · ' + fmtSize(cv.size) + ' · uploaded by ' + esc(owner(cv.by).name) + ' on <span class="num">' + esc(cv.at) + '</span></div>' + (cv.note ? '<div class="t-hint">Note: “' + esc(cv.note) + '”</div>' : '');
  }
  function docActions(r, d, ctx) {
    var canWrite = !docRule(r, d, 'edit');
    var out = '<a class="btn btn-ghost btn-sm" href="#s16" data-goto="s16" data-act="openVersions" data-id="' + d.id + '">' + icon('history') + ' Versions (' + d.versions.length + ')</a>';
    if (canWrite) out += '<a class="btn btn-outline btn-sm" href="#s15" data-goto="s15" data-act="openUploadVersion" data-id="' + d.id + '">' + icon('upload') + ' New version</a>';
    if (canWrite && ctx === 'docs' && !docRule(r, d, 'addToPkg')) out += '<button type="button" class="btn btn-ghost btn-sm" data-act="addToPkg" data-id="' + d.id + '">' + icon('package') + ' Add to package</button>';
    if (canWrite && ctx === 'pkg' && d.kind === 'contract' && !d.isPrimary) out += '<button type="button" class="btn btn-ghost btn-sm" data-act="makePrimary" data-id="' + d.id + '">' + icon('star') + ' Make primary</button>';
    if (canWrite && ctx === 'pkg' && !d.isPrimary) out += '<button type="button" class="btn btn-ghost btn-sm" data-act="removeFromPkg" data-id="' + d.id + '">Move to Documents</button>';
    out += '<button type="button" class="btn btn-ghost btn-icon btn-sm" data-act="download" data-id="' + d.id + '" aria-label="Download current version of ' + esc(d.title) + '">' + icon('download') + '</button>';
    if (canWrite) out += '<button type="button" class="btn btn-ghost btn-icon btn-sm" data-act="openRename" data-id="' + d.id + '" aria-label="Edit ' + esc(d.title) + '">' + icon('pencil') + '</button><button type="button" class="btn btn-ghost btn-icon btn-sm" data-act="removeDoc" data-id="' + d.id + '" aria-label="Remove ' + esc(d.title) + '">' + icon('trash') + '</button>';
    return '<div class="inline-actions wrap">' + out + '</div>';
  }
  function docsWritable(r) { return can('clm.manage') && !r.archived && r.state !== 'closed' && r.state !== 'cancelled'; }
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
    if (!docs.length) rows = '<div class="empty" data-pkg-empty><div class="empty-icon">' + icon('package') + '</div><strong>No documents in the Contract Package yet</strong><p class="muted" style="margin:0;max-width:48ch">The package holds the documents signed together, in order. Add a Contract document: the first one becomes the primary document that receives the signed copy. You can also use "Add to package" on the Documents tab.</p></div>';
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
    if (r.archived) return '<div class="alert alert-info" role="status" data-notice="archived-dialog">' + icon('archive') + '<div>This contract is archived. Every action except delete and unarchive is refused until you unarchive it.</div></div>';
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
    var body = stateMismatch(r, DATE_STATES, 'Close') + errorAlert(c.error) +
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
    var where = u.mode === 'package' ? 'It joins the Contract Package at the end; the first Contract document becomes the primary.' : r.state === 'draft' || r.state === 'in_review' ? 'Contract and Schedule documents join the Contract Package; other kinds stay under Documents.' : 'It stays under Documents, outside the package.';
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
    var inner = d ? d.versions.slice().reverse().map(function (v, i) {
      return '<div class="card card-pad stack-2"' + (v.signedCopy ? ' data-signed-copy' : '') + '><div class="between"><div class="row"><strong>Version ' + v.n + '</strong>' + (i === 0 ? '<span class="badge badge-info">Current</span>' : '') + (v.signedCopy ? '<span class="badge badge-success">' + icon('signature') + 'Signed copy</span>' : '') + '</div><button type="button" class="btn btn-outline btn-sm" data-act="download" data-id="' + d.id + '" aria-label="Download version ' + v.n + '">' + icon('download') + ' Download</button></div>' +
        '<div class="t-hint">' + esc(v.fileName) + ' · ' + fmtSize(v.size) + '</div><div class="t-hint">Uploaded by ' + esc(owner(v.by).name) + ' on <span class="num">' + esc(v.at) + '</span></div>' + (v.note ? '<div class="tl-note">' + esc(v.note) + '</div>' : '') + snapshotHtml(v.snapshot) + '</div>';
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
    var ic = { created: 'plus', updated: 'pencil', handover: 'handover', doc: 'file', version: 'upload', docRenamed: 'pencil', docRemoved: 'trash', restored: 'refresh', deleted: 'trash', archived: 'archive', unarchived: 'archive', state: 'send', signed: 'signature', system: 'calendar', pkg: 'package', undo: 'undo' };
    var list = items.map(function (h) {
      return '<li class="tl-item" data-hist-kind="' + esc(h.kind) + '"><span class="tl-dot">' + icon(ic[h.kind] || 'history') + '</span><div><div class="between"><div><strong>' + esc(owner(h.actor).name) + '</strong> ' + esc(h.title) + (h.afterSignature ? ' <span class="badge badge-warning" data-after-signature>Edited after signature</span>' : '') + '</div><span class="t-hint num">' + esc(h.at) + '</span></div>' +
        (h.lines.length ? '<ul class="tl-lines">' + h.lines.map(function (l) { return '<li>' + esc(l) + '</li>'; }).join('') + '</ul>' : '') + (h.note ? '<div class="tl-note"><span class="t-hint">Note</span><br />' + esc(h.note) + '</div>' : '') +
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
      (a.action ? '<div class="row mt-2"><button type="button" class="btn btn-outline btn-sm" data-act="' + a.action.act + '" data-id="' + esc(a.action.id) + '">' + esc(a.action.label) + '</button></div>' : '') + '</div><button type="button" class="icon-btn" data-act="dismissAlert" data-k="' + key + '" aria-label="Dismiss">' + icon('x') + '</button></div>';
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
    var linked = liveRecords().filter(function (r) { return r.counterpartyId === p.id; });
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
        esc(r.number + ' · ' + r.title) + '</a> ' + stateBadge(r) + pendingChip(r);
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
      ['Contracts in sidebar, list, workspace', 'clm.view'], ['Create, edit, hand over, upload documents', 'clm.manage'], ['Delete a contract', 'clm.delete'], ['Settings: record types, legal entities', 'clm.settings.manage'],
      ['Record signatures and edit signed terms', 'clm.sign'],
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
      ['Contract State (eight states) and the transition table; actions from allowedActions', 'Phase 2', 'Workspace header, list and profile state column, state filters', 's4'],
      ['Contract Package: order, primary document, signature status, freeze while out for signature', 'Phase 2', 'Contract Package tab', 's18'],
      ['Send for signature with the completeness guard', 'Phase 2', '"Send for signature" in the header (In review)', 's19'],
      ['Manual signature with a signed copy and a frozen party snapshot', 'Phase 2', '"Record signature" in the header or the legacy banner; Versions drawer', 's20'],
      ['Close and cancel, with Undo', 'Phase 2', 'Header actions', 's21'],
      ['Daily date job (awaiting effective date, active, expired) and "State update pending"', 'Phase 2', 'Test state: Today', 's23'],
      ['Phase 1 records flagged "Not reviewed" with Mark as reviewed', 'Phase 2', 'Legacy banner; "Not reviewed" list filter', 's4']
    ].map(function (r) { return '<tr><td>' + esc(r[0]) + '</td><td><span class="badge badge-success">' + esc(r[1]) + '</span></td><td>' + esc(r[2]) + '</td><td><a class="link" href="#' + r[3] + '" data-goto="' + r[3] + '">Open screen</a></td></tr>'; }).join('');
    var rows = [
      ['Amendments and extensions', 'Phase 3', '"Amend" in the workspace header', 's4'],
      ['Data Correction (replaces the interim "Edited after signature" rule of C9) and final edit locks on signed terms', 'Phase 3', 'Details of a signed contract', 's4'],
      ['Void, termination and the Terminated state', 'Phase 3', 'Workspace header; until then Close with a reason', 's4'],
      ['Copy Record', 'Phase 3', 'Workspace header', 's4'],
      ['Document correction of a signed document', 'Phase 3', 'Contract Package tab (signed documents have no write actions until then)', 's18'],
      ['Import of existing PDF and DOCX contracts, signed import', 'Phase 4', '"Import" next to New contract', 's1'],
      ['Search in document text and counterparty names', 'Phase 4', 'List search box (searches number, title, description only)', 's2'],
      ['Global contract search (contract hits in the host search, enabling the search.ts entry)', 'Post-MVP', 'Topbar search; until then the Contracts list search', 's12'],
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
    var rows = liveRecords().map(function (r) {
      var dated = DATE_STATES.indexOf(r.state) >= 0;
      return '<tr data-job-row="' + r.id + '"><td class="t-mono">' + r.number + '</td><td>' + stateBadge(r) + archivedBadge(r) + '</td><td>' + fmtDate(r.effective) + '</td><td>' + fmtDate(r.expiration) + '</td><td>' + (dated ? '<span class="badge badge-' + STATE_TONE[dateState(r)] + '">' + esc(stateLabel(dateState(r))) + '</span>' : '<span class="muted">Not date-driven</span>') + '</td><td>' + (syncPending(r) ? pendingChip(r) : '<span class="muted">No</span>') + '</td></tr>';
    }).join('');
    return '<div class="frame-bar"><div class="frame-dots"><i></i><i></i><i></i></div><span class="frame-url">prototype · test state (not product UI)</span></div>' +
      '<div style="padding:1.5rem" class="stack-4"><div class="alert alert-warning">' + icon('warn') + '<div><div class="alert-title">Test state</div><div>Today is <b class="num" data-today-label>' + esc(state.today) + '</b> (UTC). Change it in the toolbar or on this screen. The product runs the job daily at 00:15 UTC per organization (queue <code class="t-mono">clm-state-sweep</code>); here it runs when Today changes, unless "Hold the daily job" is on.</div></div></div>' +
      (state.jobLog ? '<div class="alert alert-info" role="status" data-job-log>' + icon('calendar') + '<div>' + esc(state.jobLog) + '</div></div>' : '') +
      '<div class="card"><div class="card-head"><h2 class="t-card-title">Stored state and the state the dates give today</h2><button type="button" class="btn btn-outline btn-sm" data-act="runJob">' + icon('refresh') + ' Run daily job now</button></div><div class="scroll-x"><table class="table"><thead><tr><th>Contract</th><th>Stored state</th><th>Effective</th><th>Expiration</th><th>By dates today</th><th>State update pending</th></tr></thead><tbody>' + rows + '</tbody></table></div></div>' +
      '<p class="t-hint" style="margin:0">Only Awaiting effective date, Active and Expired move with dates. Archived contracts move too (C17). Draft, review, signature, Closed and Cancelled never move on their own; expiry never closes a contract.</p></div>';
  }

  /* ── rendering ───────────────────────────────────────────── */
  var R = { s1: renderS1, s2a: renderS2a, s2b: renderS2b, s2c: renderS2c, s3: renderS3, s4: renderS4, s17: renderS17, s5: renderS5, s6: renderS6, s15: renderS15, s16: renderS16, s7: renderS7, s8: renderS8, s9list: renderS9list, s9form: renderS9form, s10list: renderS10list, s10form: renderS10form, s11: renderS11, s12: renderS12, s13: renderS13, s14: renderS14, s18: renderS18, s19: renderS19, s20: renderS20, s21: renderS21, s22: renderS22, s23: renderS23 };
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
    if (r.archived) return { error: refuse('recordArchived', 409, 'This contract is archived. Unarchive it first; until then only delete and unarchive are possible.') };
    var from = TRANSITIONS[action];
    if (!from || action === 'record_signature' || from.indexOf(r.state) < 0 || (action === 'confirm_reviewed' && !r.legacy)) {
      return { error: refuse('invalidTransition', 409, '“' + (ACTION_LABEL[action] || action) + '” is not possible while the contract is ' + stateLabel(r.state) + (action === 'confirm_reviewed' && r.state === 'draft' ? ' and already reviewed' : '') + '. Reload to see its current state.') };
    }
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
    var key = 'u' + (++undoSeq);
    state.undo[key] = { type: 'transition', id: r.id, action: action, before: before, rev: r.rev };
    return { ok: true, key: key };
  }
  function undoGuard(u, r) {
    if (!r || r.deleted) return refuse('', 404, 'This contract no longer exists.');
    if (r.archived) return refuse('recordArchived', 409, 'This contract is archived. Unarchive it first.');
    if (r.rev !== u.rev) return refuse('', 409, 'Undo is no longer possible: the contract changed after this action. Reload to see its current state.');
    return null;
  }
  function undoTransition(key) {
    var u = state.undo[key], r = u && recordById(u.id);
    if (!u) return { error: refuse('', 409, 'Nothing to undo.') };
    var err = undoGuard(u, r);
    if (err) return { error: err };
    var from = r.state;
    Object.assign(r, u.before);
    bump(r); delete state.undo[key];
    addHistory(r.id, 'undo', 'undid “' + ACTION_LABEL[u.action] + '”', [u.action === 'confirm_reviewed' ? 'Not reviewed flag restored' : stateLine(from, r.state, 'undo')], null, { flow: true });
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
    if (PRE_SIGN.indexOf(r.state) < 0) return { error: refuse('invalidTransition', 409, 'A signature can only be recorded in Draft, In review or In signature. This contract is ' + stateLabel(r.state) + (isSigned(r) ? ': it is already signed.' : '.')) };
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
    target.versions.push(sver(target.versions.length + 1, fileName, size, me(), nowStamp(), note, snapshotFrom(e, r, signedOn)));
    var signedTitles = [];
    pkgDocs(r.id).forEach(function (d) { d.sig = 'signed'; d.signedOn = signedOn; signedTitles.push(d.title); });
    var ns = dateState(r);
    r.state = ns; r.stateChangedAt = nowStamp(); r.legacy = false; bump(r);
    r.sentParty = null;
    var lines = ['Signed on: ' + signedOn, 'Signed copy: ' + fileName + ' (v' + target.versions.length + ' of “' + target.title + '”)', 'Documents marked signed: ' + signedTitles.join(', '), stateLine(before.state, ns)];
    if (before.legacy) lines.push('Not reviewed flag cleared');
    if (created) lines.push('Primary document created: “' + created.title + '”');
    addHistory(r.id, 'signed', 'recorded the signature', lines, note, { flow: true });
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
    if (isSigned(r) && !can('clm.sign')) return refuse('', 403, 'Only users with clm.sign can change the terms of a signed contract.');
    return null;
  }
  function runJob() {
    var moved = [];
    state.records.forEach(function (r) {
      if (r.deleted || DATE_STATES.indexOf(r.state) < 0) return;
      var ns = dateState(r);
      if (ns === r.state) return;
      var from = r.state; r.state = ns; r.stateChangedAt = nowStamp(); bump(r);
      addHistory(r.id, 'system', 'moved the contract state (daily job)', [stateLine(from, ns, 'dates on ' + state.today)], null, { actor: 'system', flow: true });
      moved.push(r.number + ' ' + stateLabel(from) + ' → ' + stateLabel(ns));
    });
    state.jobLog = 'Daily job for ' + state.today + ': ' + (moved.length ? moved.length + ' moved (' + moved.join('; ') + ').' : 'nothing to move.');
    return moved;
  }
  function backFrame() { return wsFrame(state.lastFrame); }
  function lcToast(screen, res, okText, undoAct) {
    if (res.error) setToast(screen, res.error.msg, null, 'error', res.error.key);
    else setToast(screen, okText, res.key ? { act: undoAct, id: res.key } : null);
  }

  /* ── actions ─────────────────────────────────────────────── */
  var A = {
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
      setToast(back, 'Signature recorded. ' + r.number + ' is ' + stateLabel(r.state) + '.', { act: 'undoSign', id: res.key });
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
      setToast('s18', '“' + d.title + '” moved to Documents.');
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
      var err = termsRefusal(r);
      if (err) state.alerts.s4 = { key: err.key, title: 'Server answered ' + err.status, text: err.msg };
      else { delete state.alerts.s4; setToast('s4', 'The server would accept this change of the value' + (isSigned(r) ? ' (marked "Edited after signature")' : '') + '. Use the form to make it.'); }
    },
    staleHandover: function () {
      var r = current(); if (!r) return;
      var err = r.archived ? refuse('recordArchived', 409, 'This contract is archived. Unarchive it first.') : r.state === 'cancelled' ? refuse('recordReadOnly', 409, readOnlyMsg(r)) : null;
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
    runJob: function () { var m = runJob(); setToast('s23', state.jobLog); if (window.__clmFlash) window.__clmFlash(m.length ? m.length + ' contract state(s) moved.' : 'Daily job: nothing to move.'); },
    quickLegacy: function () { if (state.list.filters.legacy) delete state.list.filters.legacy; else state.list.filters.legacy = '1'; },
    profileSeg: function (el) { state.profileSeg = el.getAttribute('data-v'); },
    navContracts: function () { },
    dismissToast: function () { state.toast = null; },
    dismissAlert: function (el) { delete state.alerts[el.getAttribute('data-k')]; },
    openRecord: function (el) { state.currentId = el.getAttribute('data-id'); state.editDraft = null; state.editErrors = {}; state.removing = null; state.renaming = null; state.handover = { ownerId: '', note: '', error: null }; state.send = { error: null }; state.sign = null; state.closeForm = { reason: '', error: null }; state.cancelForm = { error: null }; delete state.alerts.s4; delete state.alerts.s18; delete state.alerts.s6; },
    listView: function (el) { state.list.view = el.getAttribute('data-v') === 'archived' ? 'archived' : 'active'; state.bulk.ids = []; },
    archiveRecord: function (el) {
      var r = recordById(el.getAttribute('data-id'));
      if (!r || r.archived || !can('clm.manage')) return;
      r.archived = true; bump(r); state.editDraft = null; state.editErrors = {}; state.removing = null; state.renaming = null;
      addHistory(r.id, 'archived', 'archived the contract', ['Moved to Archived Contracts; read-only until unarchived']);
      setToast('s4', 'Contract ' + r.number + ' archived. It now appears under Archived Contracts.');
    },
    unarchiveRecord: function (el) {
      var r = recordById(el.getAttribute('data-id'));
      if (!r || !r.archived || !can('clm.manage')) return;
      r.archived = false; bump(r);
      addHistory(r.id, 'unarchived', 'unarchived the contract', ['Back in the main Contracts list']);
      setToast('s4', 'Contract ' + r.number + ' unarchived.');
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
      if (r.archived) { h.error = E('recordArchived', 'This contract is archived. Unarchive it first.'); return; }
      if (r.state === 'cancelled') { h.error = E('recordReadOnly', readOnlyMsg(r)); return; }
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
        if ((r.archived || r.state === 'cancelled') && skipped.indexOf(r) < 0) skipped.push(r);
      });
      var done = picked.filter(function (r) { return skipped.indexOf(r) < 0; }), n = done.length;
      done.forEach(function (r) {
        var prev = r.ownerId; r.ownerId = B.ownerId; bump(r);
        addHistory(r.id, 'handover', 'handed the contract over to ' + to + ' (bulk, ' + n + ' contracts)', ['Owner: ' + owner(prev).name + ' → ' + to], note);
      });
      state.bulk = { ids: [], open: false, ownerId: '', note: '', error: null, simulate: '', skipped: skipped.map(function (r) { return { id: r.id, number: r.number, title: r.title, code: r.archived ? 'recordArchived' : r.state === 'cancelled' ? 'recordReadOnly' : code }; }), to: to };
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
        addHistory(r.id, 'version', 'uploaded version ' + n + ' of “' + d.title + '”', ['File: ' + f.name], note);
        setToast(back, 'Version ' + n + ' of “' + d.title + '” uploaded.');
      } else {
        var title = (u.values.title || '').trim() || stem(f.name), kind = u.values.kind || 'contract';
        var nd = doc('d' + Date.now().toString(36), r.id, kind, title, [ver(1, f.name, f.size, me(), nowStamp(), note)]);
        state.documents.push(nd);
        var joins = u.mode === 'package' || ((kind === 'contract' || kind === 'schedule') && (r.state === 'draft' || r.state === 'in_review'));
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
      var r = current(); r.deleted = true;
      setToast('s1', 'Contract ' + r.number + ' deleted.', { act: 'undoDelete', id: r.id });
      go('s1');
    },
    undoDelete: function (el) {
      var r = recordById(el.getAttribute('data-id')); r.deleted = false; bump(r);
      addHistory(r.id, 'restored', 'restored the contract (undo of delete)', []);
      setToast('s1', 'Contract ' + r.number + ' restored.');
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
  function mergeLockedTerms(v, cur) {
    TERM_KEYS.forEach(function (key) {
      v[key] = cur[key] == null ? '' : String(cur[key]);
    });
    return v;
  }
  function nn(v) { return v === '' || v == null ? null : v; }

  function onSubmit(form) {
    var k = form.getAttribute('data-form'), v = collect(form);
    if (k === 'profile') { saveProfile(form); return; }
    if ((k === 'create' || k === 'edit') && !can('clm.counterparties.view')) v.counterpartyId = k === 'edit' && current() ? current().counterpartyId : null;
    if (k === 'edit' && current()) {
      if (current().archived || current().state === 'cancelled') return;
      if (termsLockedFor(current())) mergeLockedTerms(v, current());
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
      var lines = [];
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
      if (lines.length) { bump(cur); addHistory(cur.id, 'updated', 'updated metadata', lines, null, { afterSignature: afterSig, flow: afterSig }); setToast('s4', afterSig ? 'Contract saved. The change is marked "Edited after signature" in History.' : 'Contract saved.'); }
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

  renderAll();
})();
