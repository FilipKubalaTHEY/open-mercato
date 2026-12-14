/* CLM phase 1 prototype: in-memory state and screen rendering.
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
    { name: 'Board_pack_full_scan.pdf', size: 31400000 }
  ];
  var ALLOWED_EXT = ['pdf', 'docx', 'png', 'jpeg', 'jpg'];
  var MAX_UPLOAD_MB = 25;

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
        doc('dK', 'r122', 'contract', 'Kiln parts supply terms', [ver(1, 'Kestrelmoor_supply_terms.docx', 88000, 'u3', '2026-10-20 12:30', null)])
      ],
      history: {},
      list: { view: 'active', search: '', filters: {}, filterDraft: null, filterOpen: false, filterError: null, sort: { key: 'updated', dir: 'desc' } },
      flags: { noEntity: false, noType: false, conflict: false, guard: false, tooLarge: false, quota: false, ownerLost: false },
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
    return s;
  }
  function rec(id, seq, title, description, typeId, entityId, counterpartyId, ownerId, amount, currency, effective, expiration, noticeValue, noticeUnit, createdAt, updatedAt) {
    return { id: id, seq: seq, number: num(seq), title: title, description: description, typeId: typeId, entityId: entityId, counterpartyId: counterpartyId, ownerId: ownerId, amount: amount, currency: currency, effective: effective, expiration: expiration, noticeValue: noticeValue, noticeUnit: noticeUnit, createdAt: createdAt, updatedAt: updatedAt, deleted: false, archived: false };
  }
  function doc(id, recordId, kind, title, versions) { return { id: id, recordId: recordId, kind: kind, title: title, versions: versions, deleted: false }; }
  function ver(n, fileName, size, by, at, note) { return { n: n, fileName: fileName, size: size, by: by, at: at, note: note }; }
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
  function nowStamp() { var d = new Date(); return '2026-12-11 ' + pad(d.getHours()) + ':' + pad(d.getMinutes()); }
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
  function owner(id) { return USERS[id] || { name: 'Unknown', ini: '?' }; }
  function avatar(id) { var u = owner(id); return '<span class="avatar avatar-sm" aria-hidden="true">' + esc(u.ini) + '</span>'; }
  function addHistory(rid, kind, title, lines, note) {
    var r = recordById(rid); var t = typeById(r.typeId);
    (state.history[rid] = state.history[rid] || []).push(hist(nowStamp(), me(), kind, title, lines, note, t ? t.name : '—', t ? t.cv : 1));
  }
  function bump(r) { r.updatedAt = nowStamp(); }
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
    return '<div class="toast" role="status">' + icon(t.tone === 'error' ? 'warn' : 'check') + '<span>' + esc(t.text) + '</span>' +
      (t.undo ? '<button type="button" class="btn btn-outline btn-sm" data-act="' + t.undo.act + '" data-id="' + esc(t.undo.id) + '">Undo</button>' : '') +
      '<button type="button" class="icon-btn" data-act="dismissToast" aria-label="Dismiss notification">' + icon('x') + '</button></div>';
  }
  function setToast(screen, text, undo, tone) { state.toast = { screen: screen, text: text, undo: undo || null, tone: tone }; }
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
      return true;
    });
    var key = L.sort.key, dir = L.sort.dir === 'asc' ? 1 : -1;
    var getter = { number: function (r) { return r.seq; }, effective: function (r) { return r.effective; }, expiration: function (r) { return r.expiration; }, value: function (r) { return r.amount == null ? null : Number(r.amount); }, updated: function (r) { return r.updatedAt; } }[key];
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
      '</div><div class="row mt-2"><button type="button" class="btn btn-primary btn-sm" data-act="applyFilters">Apply filters</button><button type="button" class="btn btn-ghost btn-sm" data-act="clearFilters">Clear all</button><span class="t-hint">Dates compare as UTC calendar dates (A20).</span></div></form>';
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
    var head = '<tr>' + selTh + sortTh('Number', 'number') + '<th>Title</th><th>Type</th><th>Counterparty</th><th>Our legal entity</th>' + sortTh('Value', 'value', true) + sortTh('Effective', 'effective') + sortTh('Expiration', 'expiration') + '<th>Owner</th><th class="right">Docs</th>' + sortTh('Updated', 'updated') + '<th class="right"><span class="sr-only" style="position:absolute;width:1px;height:1px;overflow:hidden;clip:rect(0 0 0 0)">Actions</span></th></tr>';
    var body = rows.map(function (r) {
      var cp = esc(profileLabel(r.counterpartyId));
      var t = typeById(r.typeId), e = entityById(r.entityId);
      return '<tr' + (B.ids.indexOf(r.id) >= 0 ? ' aria-selected="true"' : '') + '>' + (bulkOn ? '<td><input type="checkbox" data-act="bulkToggle" data-id="' + r.id + '" aria-label="Select ' + r.number + '"' + (B.ids.indexOf(r.id) >= 0 ? ' checked' : '') + ' /></td>' : '') + '<td><a class="link t-mono" href="#s4" data-goto="s4" data-act="openRecord" data-id="' + r.id + '">' + r.number + '</a></td>' +
        '<td><a class="link" href="#s4" data-goto="s4" data-act="openRecord" data-id="' + r.id + '">' + esc(r.title) + '</a>' + archivedBadge(r) + '</td>' +
        '<td>' + esc(t ? t.name : '—') + (t && !t.active ? ' <span class="badge badge-warning">Inactive</span>' : '') + '</td><td>' + cp + '</td>' +
        '<td>' + (e ? esc(e.legalName) + entityBadge(e) : '<span class="muted">—</span>') + '</td>' +
        '<td class="right">' + fmtMoney(r.amount, r.currency) + '</td><td>' + fmtDate(r.effective) + '</td><td>' + fmtDate(r.expiration) + '</td>' +
        '<td><span class="row">' + avatar(r.ownerId) + esc(owner(r.ownerId).name) + noAccessBadge(r.ownerId) + '</span></td><td class="right num">' + docsFor(r.id).length + '</td><td class="num t-hint">' + esc(r.updatedAt) + '</td>' +
        '<td class="right"><span class="inline-actions"><a class="btn btn-ghost btn-icon btn-sm" href="#s4" data-goto="s4" data-act="openRecord" data-id="' + r.id + '" aria-label="Open ' + r.number + '">' + icon('chevron-right') + '</a>' +
        (canDel ? '<button type="button" class="btn btn-ghost btn-icon btn-sm" data-goto="s8" data-act="openRecord" data-id="' + r.id + '" aria-label="Delete ' + r.number + '">' + icon('trash') + '</button>' : '') + '</span></td></tr>';
    }).join('');
    if (!rows.length && archivedView && !state.list.search && !fcount) {
      body = '<tr><td colspan="' + (bulkOn ? 13 : 12) + '"><div class="empty" style="margin:1rem 0"><div class="empty-icon">' + icon('archive') + '</div><strong>No archived contracts</strong><p class="muted" style="margin:0">Archive a contract from its workspace header to move it here. Unarchive brings it back to the main list.</p></div></td></tr>';
    } else if (!rows.length) {
      body = '<tr><td colspan="' + (bulkOn ? 13 : 12) + '"><div class="empty" style="margin:1rem 0"><div class="empty-icon">' + icon('search') + '</div><strong>No contracts match' + (state.list.search ? ' “' + esc(state.list.search) + '”' : ' these filters') + '</strong><p class="muted" style="margin:0">Search looks at record number, title and description words.</p><button type="button" class="btn btn-outline btn-sm" data-act="clearAll">Clear search and filters</button></div></td></tr>';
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
      '<button type="button" class="btn btn-outline" data-act="toggleFilters" aria-expanded="' + state.list.filterOpen + '">' + icon('filter') + ' Filters' + (fcount ? '<span class="filter-count">' + fcount + '</span>' : '') + '</button>' + oos('State filter', 'phase 2') +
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
  function recordFields(prefix, v, errs, mode, r) {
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
      field('Record type', prefix + '-typeId', sel('typeId', typeOpts, v.typeId, { id: prefix + '-typeId', invalid: !!errs.typeId }), errs.typeId, null, true) +
      field('Title', prefix + '-title', '<input class="input' + (errs.title ? ' input-invalid' : '') + '" id="' + prefix + '-title" name="title" maxlength="500" value="' + esc(v.title || '') + '"' + (errs.title ? ' aria-invalid="true"' : '') + ' />', errs.title, null, true) +
      field('Description', prefix + '-description', '<textarea class="textarea" id="' + prefix + '-description" name="description">' + esc(v.description || '') + '</textarea>') + '</div>' +
      '<div class="form-group"><div class="title">Parties</div><div class="form-grid form-grid-2">' +
      field('Our legal entity', prefix + '-entityId', sel('entityId', entOpts, v.entityId, { id: prefix + '-entityId' }), errs.entityId, 'The company on our side that signs.') +

      cpPicker + '</div></div>' +
      '<div class="form-group"><div class="title">Commercial terms</div><div class="form-grid form-grid-2">' +
      field('Value', prefix + '-amount', '<div class="input-group"><input class="input' + (errs.amount ? ' input-invalid' : '') + '" id="' + prefix + '-amount" name="amount" inputmode="decimal" placeholder="0.00" value="' + esc(v.amount || '') + '"' + (errs.amount ? ' aria-invalid="true"' : '') + ' />' +
        sel('currency', [['', 'Currency']].concat((v.currency && CURRENCIES.indexOf(v.currency) < 0 ? [[v.currency, v.currency]] : []).concat(CURRENCIES.map(function (c) { return [c, c]; }))), v.currency, { id: prefix + '-currency', invalid: !!errs.currency }) + '</div>', errs.amount || errs.currency, 'Active currencies of your organization.') +
      field('Notice period', prefix + '-noticeValue', '<div class="input-group"><input class="input" id="' + prefix + '-noticeValue" name="noticeValue" inputmode="numeric" placeholder="e.g. 3" value="' + esc(v.noticeValue == null ? '' : v.noticeValue) + '" />' + sel('noticeUnit', UNITS, v.noticeUnit || 'months', { id: prefix + '-noticeUnit' }) + '</div>', errs.noticeValue) +
      field('Effective date', prefix + '-effective', '<input class="input" type="date" id="' + prefix + '-effective" name="effective" value="' + esc(v.effective || '') + '" />', errs.effective) +
      field('Expiration date', prefix + '-expiration', '<input class="input' + (errs.expiration ? ' input-invalid' : '') + '" type="date" id="' + prefix + '-expiration" name="expiration" value="' + esc(v.expiration || '') + '"' + (errs.expiration ? ' aria-invalid="true"' : '') + ' />', errs.expiration) +
      '</div></div></div>';
    var right = '<div class="form-col">';
    if (mode === 'create') {
      right += '<div class="form-group"><div class="title">Ownership</div>' + field('Owner', prefix + '-ownerId', sel('ownerId', owners.map(function (k) { return [k, USERS[k].name + (k === me() ? ' (you)' : '')]; }), v.ownerId, { id: prefix + '-ownerId' }), errs.ownerId, 'Only active users with Contracts access are listed.') + '</div>' +
        '<div class="form-group"><div class="title">Record number</div><p class="t-hint" style="margin:0">Assigned when you save, in the form CR-000123. Numbers are never reused.</p></div>';
    } else {
      right += '<div class="form-group"><div class="title">Record</div><div class="field"><span class="t-label">Record number</span><span class="t-mono">' + r.number + '</span></div>' +
        '<div class="field"><span class="t-label">Owner</span><span class="row" style="justify-content:space-between;gap:0.5rem"><span class="row">' + avatar(r.ownerId) + esc(owner(r.ownerId).name) + noAccessBadge(r.ownerId) + '</span>' + (can('clm.manage') && !r.archived ? '<a class="btn btn-outline btn-sm" href="#s5" data-goto="s5" data-act="openHandover" data-handover="owner-field">' + icon('handover') + ' Hand over</a>' : '') + '</span></div>' +
        '<div class="field"><span class="t-label">Created</span><span class="num t-hint">' + esc(r.createdAt) + '</span></div><div class="field"><span class="t-label">Last updated</span><span class="num t-hint">' + esc(r.updatedAt) + '</span></div></div>';
    }
    right += '<div class="form-group"><div class="title">Lifecycle</div>' + oos('Contract state', 'phase 2') + '</div></div>';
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
    var actions = oos('Send for signature', 'phase 2') + oos('Amend', 'phase 3') +
      (manage ? (r.archived ? '<button type="button" class="btn btn-outline" data-act="unarchiveRecord" data-id="' + r.id + '">' + icon('archive') + ' Unarchive</button>' : '<button type="button" class="btn btn-outline" data-act="archiveRecord" data-id="' + r.id + '">' + icon('archive') + ' Archive</button>') : '') +
      (can('clm.delete') ? '<a class="btn btn-destructive-outline" href="#s8" data-goto="s8">' + icon('trash') + ' Delete</a>' : '');
    function tabBtn(label, id, key, count) { return '<button type="button" role="tab" data-goto="' + id + '" aria-selected="' + (tab === key) + '">' + label + (count != null ? ' <span class="tab-count">' + count + '</span>' : '') + '</button>'; }
    return '<div class="rec-head"><a class="back-link" href="#s1" data-goto="s1">' + icon('chevron-left') + ' Contracts</a><div class="rec-head-top"><div class="stack-2"><div class="rec-number">' + r.number + '</div><h1 class="t-page-title">' + esc(r.title) + '</h1>' +
      '<div class="rec-meta"><span class="badge badge-neutral">' + esc(t ? t.name : '—') + '</span>' + (r.archived ? archivedBadge(r).trim() : '') + '<span class="row">' + avatar(r.ownerId) + 'Owner: ' + esc(owner(r.ownerId).name) + noAccessBadge(r.ownerId) + '</span><span class="row">' + icon('building').replace('<svg', '<svg style="width:1rem;height:1rem"') + esc(e ? e.legalName : 'No legal entity') + (e && e.deleted ? entityBadge(e) : '') + '</span><span class="num">Updated ' + esc(r.updatedAt) + '</span></div></div>' +
      '<div class="page-actions">' + actions + '</div></div>' +
      '<div class="tabs" role="tablist" aria-label="Contract sections">' + tabBtn('Details', 's4', 'details') + tabBtn('Documents', 's6', 'documents', docsFor(r.id).length) + tabBtn('History', 's7', 'history', (state.history[r.id] || []).length) + '</div></div>';
  }
  function wsBase(screen, tab, extra) {
    var r = current();
    var o = { screen: screen, url: '/backend/clm/records/' + (r ? r.id.replace('r', '0b7c-') : '…') + (tab === 'documents' ? '?tab=documents' : tab === 'history' ? '?tab=history' : ''), nav: 'contracts', crumbs: [['Contracts', 's1'],[r ? r.number : 'Contract']] };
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
    var canEdit = can('clm.manage') && !r.archived;
    return recHeader(r, 'details') + warn + '<form data-form="edit" novalidate><fieldset' + (r.archived ? ' disabled data-readonly="archived"' : '') + ' style="border:0;padding:0;margin:0;min-width:0">' + recordFields(prefix || 'ed', v, state.editErrors, 'edit', r) + '</fieldset>' +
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
    if (r.archived) return shell(wsBase('s5', 'details', { body: detailsBody(r, 'bg5') }));
    var h = state.handover;
    var opts = [['', 'Choose a user']].concat(eligibleOwners().map(function (k) { return [k, USERS[k].name + (k === r.ownerId ? ' (current owner)' : '')]; }));
    var ov = modal('ho', 'Hand over ' + r.number, 'Current owner: <b>' + esc(owner(r.ownerId).name) + '</b>',
      '<form data-form="handover" novalidate class="stack-4">' +
      field('New owner', 'ho-owner', sel('ownerId', opts, h.ownerId, { id: 'ho-owner', invalid: !!h.error }), h.error, 'Only active users with Contracts access are listed.', true) +
      field('Note', 'ho-note', '<textarea class="textarea" id="ho-note" name="note" maxlength="2000" placeholder="Why, and what the new owner should know">' + esc(h.note) + '</textarea><div class="counter" data-counter="ho-note">' + h.note.length + ' / 2000</div>', null, 'Kept in the contract history.') + '</form>',
      '<a class="btn btn-outline" href="#s4" data-goto="s4" data-act="cancelHandover">Cancel</a><button type="button" class="btn btn-primary" data-act="handoverSubmit">' + icon('handover') + ' Hand over</button>', 'handoverSubmit', 'data-cancel-goto="s4" data-cancel="cancelHandover"');
    return shell(wsBase('s5', 'details', { body: detailsBody(r, 'bg5'), overlay: ov, scrim: 'modal', tall: true }));
  }
  function documentsBody(r) {
    var docs = docsFor(r.id), manage = can('clm.manage') && !r.archived;
    var groups = KINDS.map(function (k) {
      var list = docs.filter(function (d) { return d.kind === k[0]; });
      if (!list.length) return '';
      return '<div class="doc-group"><div class="doc-group-head"><span class="t-card-title">' + k[1] + '</span><span class="t-hint">' + list.length + ' document' + (list.length > 1 ? 's' : '') + '</span></div>' +
        list.map(function (d) {
          var cv = d.versions[d.versions.length - 1];
          return '<div class="doc-row"><span class="doc-icon">' + icon('file') + '</span><div class="grow"><div class="row wrap"><strong>' + esc(d.title) + '</strong><span class="ver-chip" title="Current version">v' + cv.n + '</span><span class="badge badge-neutral">' + esc(ext(cv.fileName).toUpperCase()) + '</span></div>' +
            '<div class="t-hint">' + esc(cv.fileName) + ' · ' + fmtSize(cv.size) + ' · uploaded by ' + esc(owner(cv.by).name) + ' on <span class="num">' + esc(cv.at) + '</span></div>' + (cv.note ? '<div class="t-hint">Note: “' + esc(cv.note) + '”</div>' : '') + '</div>' +
            '<div class="inline-actions"><a class="btn btn-ghost btn-sm" href="#s16" data-goto="s16" data-act="openVersions" data-id="' + d.id + '">' + icon('history') + ' Versions (' + d.versions.length + ')</a>' +
            (manage ? '<a class="btn btn-outline btn-sm" href="#s15" data-goto="s15" data-act="openUploadVersion" data-id="' + d.id + '">' + icon('upload') + ' New version</a>' : '') +
            '<button type="button" class="btn btn-ghost btn-icon btn-sm" data-act="download" data-id="' + d.id + '" aria-label="Download current version of ' + esc(d.title) + '">' + icon('download') + '</button>' +
            (manage ? '<button type="button" class="btn btn-ghost btn-icon btn-sm" data-act="openRename" data-id="' + d.id + '" aria-label="Rename ' + esc(d.title) + '">' + icon('pencil') + '</button><button type="button" class="btn btn-ghost btn-icon btn-sm" data-act="removeDoc" data-id="' + d.id + '" aria-label="Remove ' + esc(d.title) + '">' + icon('trash') + '</button>' : '') +
            '</div></div>';
        }).join('') + '</div>';
    }).join('');
    if (!docs.length) groups = '<div class="empty"><div class="empty-icon">' + icon('files') + '</div><strong>No documents yet</strong><p class="muted" style="margin:0">Upload the contract file and its schedules. Each upload keeps every earlier version.</p>' + (manage ? '<a class="btn btn-primary btn-sm" href="#s15" data-goto="s15" data-act="openUpload">' + icon('upload') + ' Upload document</a>' : '') + '</div>';
    return recHeader(r, 'documents') + (r.archived ? '<div class="alert alert-info" role="status">' + icon('archive') + '<div>This contract is archived, so its documents are read-only. You can still open versions and download.</div></div>' : '') + '<div class="between"><p class="t-hint" style="margin:0">PDF, DOCX, PNG or JPEG, max ' + MAX_UPLOAD_MB + ' MB. Versions are numbered and never overwritten.</p><div class="row">' + oos('Signature status', 'phase 2') +
      (manage ? '<a class="btn btn-primary" href="#s15" data-goto="s15" data-act="openUpload">' + icon('upload') + ' Upload document</a>' : '') + '</div></div><div class="stack-3">' + groups + '</div>';
  }
  function renderS6() {
    var r = current();
    if (!can('clm.view')) return shell(wsBase('s6', 'documents', { body: accessDenied('clm.view') }));
    if (!r || r.deleted) return shell(wsBase('s6', 'documents', { body: missingRecord() }));
    var ov = '', scrim = null;
    if (state.renaming) {
      var d = docById(state.renaming.id);
      ov = modal('rn', 'Rename document', null, '<form data-form="rename" novalidate class="stack-4">' +
        field('Title', 'rn-title', '<input class="input" id="rn-title" name="title" value="' + esc(state.renaming.title) + '" />', state.renaming.error, null, true) +
        field('Kind', 'rn-kind', sel('kind', KINDS, state.renaming.kind, { id: 'rn-kind' })) + '</form>',
        '<button type="button" class="btn btn-outline" data-act="renameCancel">Cancel</button><button type="button" class="btn btn-primary" data-act="renameSave">' + icon('save') + ' Save</button>', 'renameSave', 'data-cancel="renameCancel"');
      scrim = 'modal';
      if (!d) state.renaming = null;
    } else if (state.removing) {
      var rd = docById(state.removing.id);
      if (!rd || rd.deleted || rd.recordId !== r.id || r.archived) state.removing = null;
      else {
        var vc = rd.versions.length;
        ov = modal('rm', 'Remove document “' + rd.title + '”?', null,
          '<p style="margin:0">“' + esc(rd.title) + '” and its <b>' + vc + ' version' + (vc === 1 ? '' : 's') + '</b> will be removed from ' + esc(r.number) + '. You can undo right after removing.</p>',
          '<button type="button" class="btn btn-outline" data-act="removeCancel">Cancel</button><button type="button" class="btn btn-destructive" id="rm-confirm" data-act="removeConfirm">' + icon('trash') + ' Remove document</button>', 'removeConfirm', 'data-cancel="removeCancel"');
        scrim = 'modal';
      }
    }
    return shell(wsBase('s6', 'documents', { body: documentsBody(r), overlay: ov, scrim: scrim, tall: !!scrim }));
  }
  function renderS15() {
    var r = current();
    if (!can('clm.manage')) return shell(wsBase('s15', 'documents', { body: accessDenied('clm.manage') }));
    if (!r || r.deleted) return shell(wsBase('s15', 'documents', { body: missingRecord() }));
    if (r.archived) return shell(wsBase('s15', 'documents', { body: documentsBody(r) }));
    var u = state.upload, v = u.values, isVer = u.mode === 'version' && docById(u.docId);
    var d = isVer ? docById(u.docId) : null;
    var fileOpts = [['', 'Choose a file…']].concat(FILES.map(function (f, i) { return [String(i), f.name + ' (' + fmtSize(f.size) + ')']; }));
    var chosen = v.file !== '' ? FILES[Number(v.file)] : null;
    var body = (u.serverError ? '<div class="alert alert-error" role="alert" title="' + esc(u.serverError.key) + '">' + icon('warn') + '<div><div class="alert-title">' + esc(u.serverError.title || 'Uploads are unavailable right now') + '</div><div>' + esc(u.serverError.msg) + '</div></div></div>' : '') +
      '<form data-form="upload" novalidate class="stack-4">' +
      (isVer ? '<div class="alert alert-info">' + icon('info') + '<div>New version of <b>' + esc(d.title) + '</b>. It becomes <b>v' + (d.versions.length + 1) + '</b>; v' + d.versions.length + ' stays available.</div></div>' : '') +
      field('File', 'up-file', sel('file', fileOpts, v.file, { id: 'up-file', invalid: !!u.errors.file }), u.errors.file, '<span data-upload-limit>Max ' + MAX_UPLOAD_MB + ' MB</span> · PDF, DOCX, PNG or JPEG. Simulated picker.', true) +
      (isVer ? '' : '<div class="form-grid form-grid-2">' + field('Kind', 'up-kind', sel('kind', KINDS, v.kind, { id: 'up-kind' }), null, null, true) +
        field('Title', 'up-title', '<input class="input" id="up-title" name="title" placeholder="' + esc(chosen ? stem(chosen.name) : 'Defaults to the file name') + '" value="' + esc(v.title) + '" />') + '</div>') +
      field('Note', 'up-note', '<textarea class="textarea" id="up-note" name="note" maxlength="2000" placeholder="What changed in this file">' + esc(v.note) + '</textarea>', null, 'Up to 2,000 characters. Kept with the version.') + '</form>';
    var ov = modal('up', isVer ? 'Upload new version' : 'Upload document', esc(r.number) + ' · ' + esc(r.title), body,
      '<a class="btn btn-outline" href="#s6" data-goto="s6" data-act="cancelUpload">Cancel</a><button type="button" class="btn btn-primary" data-act="uploadSubmit">' + icon('upload') + ' Upload</button>', 'uploadSubmit', 'data-cancel-goto="s6" data-cancel="cancelUpload"');
    return shell(wsBase('s15', 'documents', { body: documentsBody(r), overlay: ov, scrim: 'modal', tall: true }));
  }
  function renderS16() {
    var r = current();
    if (!can('clm.view')) return shell(wsBase('s16', 'documents', { body: accessDenied('clm.view') }));
    if (!r || r.deleted) return shell(wsBase('s16', 'documents', { body: missingRecord() }));
    var d = docById(state.drawerDocId);
    if (!d || d.recordId !== r.id || d.deleted) d = docsFor(r.id)[0];
    var inner = d ? d.versions.slice().reverse().map(function (v, i) {
      return '<div class="card card-pad stack-2"><div class="between"><div class="row"><strong>Version ' + v.n + '</strong>' + (i === 0 ? '<span class="badge badge-info">Current</span>' : '') + '</div><button type="button" class="btn btn-outline btn-sm" data-act="download" data-id="' + d.id + '" aria-label="Download version ' + v.n + '">' + icon('download') + ' Download</button></div>' +
        '<div class="t-hint">' + esc(v.fileName) + ' · ' + fmtSize(v.size) + '</div><div class="t-hint">Uploaded by ' + esc(owner(v.by).name) + ' on <span class="num">' + esc(v.at) + '</span></div>' + (v.note ? '<div class="tl-note">' + esc(v.note) + '</div>' : '') + '</div>';
    }).join('') : '<div class="empty">No documents.</div>';
    var ov = '<div class="drawer" role="dialog" aria-modal="true" aria-labelledby="vd-title" data-dialog data-cancel-goto="s6"><div class="drawer-head"><div class="grow"><h2 class="t-section" id="vd-title">Versions</h2><p class="muted" style="margin:0">' + esc(d ? d.title : '') + ' · immutable, newest first</p></div>' +
      '<a class="btn btn-ghost btn-icon btn-sm" href="#s6" data-goto="s6" aria-label="Close versions">' + icon('x') + '</a></div><div class="drawer-body" style="gap:0.75rem">' + inner + '</div><div class="drawer-foot">' + (can('clm.manage') && d && !r.archived ?'<a class="btn btn-primary btn-sm" href="#s15" data-goto="s15" data-act="openUploadVersion" data-id="' + d.id + '">' + icon('upload') + ' Upload new version</a>' : '') + '<a class="btn btn-outline btn-sm" href="#s6" data-goto="s6">Close</a></div></div>';
    return shell(wsBase('s16', 'documents', { body: documentsBody(r), overlay: ov, scrim: 'drawer', tall: true }));
  }
  function renderS7() {
    var r = current();
    if (!can('clm.view')) return shell(wsBase('s7', 'history', { body: accessDenied('clm.view') }));
    if (!r || r.deleted) return shell(wsBase('s7', 'history', { body: missingRecord() }));
    var items = (state.history[r.id] || []).slice().reverse();
    var ic = { created: 'plus', updated: 'pencil', handover: 'handover', doc: 'file', version: 'upload', docRenamed: 'pencil', docRemoved: 'trash', restored: 'refresh', deleted: 'trash', archived: 'archive', unarchived: 'archive' };
    var list = items.map(function (h) {
      return '<li class="tl-item"><span class="tl-dot">' + icon(ic[h.kind] || 'history') + '</span><div><div class="between"><div><strong>' + esc(owner(h.actor).name) + '</strong> ' + esc(h.title) + '</div><span class="t-hint num">' + esc(h.at) + '</span></div>' +
        (h.lines.length ? '<ul class="tl-lines">' + h.lines.map(function (l) { return '<li>' + esc(l) + '</li>'; }).join('') + '</ul>' : '') + (h.note ? '<div class="tl-note"><span class="t-hint">Note</span><br />' + esc(h.note) + '</div>' : '') +
        '<div class="mt-2"><span class="badge badge-neutral" title="clmConfig stamp: record type and its configuration version at the time of the change">' + icon('settings') + esc(h.stamp.type) + ' · config v' + h.stamp.cv + '</span></div></div></li>';
    }).join('');
    if (!items.length) list = '<li class="t-hint">No changes recorded for this contract yet. Records created before the audit log existed show none.</li>';
    return shell(wsBase('s7', 'history', { body: recHeader(r, 'history') + '<div class="card"><div class="card-head"><h2 class="t-card-title">History</h2><span class="t-hint">Metadata, owner handovers, documents and versions</span></div><div class="card-body"><ol class="timeline">' + list + '</ol></div></div>' }));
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
    var rows = linked.filter(function (r) { return r.archived === archived; }).map(function (r) {
      return '<a class="link" href="#s4" data-goto="s4" data-act="openRecord" data-id="' + r.id + '">' +
        esc(r.number + ' · ' + r.title) + '</a>';
    }).join('');
    return noEntityBanner() + '<div class="form-group"><div class="tabs" role="tablist">' + tab('Contracts', false) + tab('Archived Contracts', true) +
      '</div>' + (rows || '<p class="muted">No contracts in this view.</p>') +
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
    var rows = [
      ['Contract State (draft, in signature, active, expired, terminated) and transitions', 'Phase 2', 'List column and filter; workspace header; create form', 's1'],
      ['Signature Package, primary document, signature status, manual signed copy', 'Phase 2', 'Documents tab; "Send for signature" in the header', 's6'],
      ['Amendments, termination, extension, Data Correction, Copy Record, edit locks after signature', 'Phase 3', '"Amend" in the workspace header', 's4'],
      ['Import of existing PDF and DOCX contracts', 'Phase 4', '"Import" next to New contract', 's1'],
      ['Search in document text and counterparty names', 'Phase 4', 'List search box (searches number, title, description only)', 's2'],
      ['Global contract search (contract hits in the host search, enabling the search.ts entry)', 'Post-MVP', 'Topbar search; until then the Contracts list search', 's12'],
      ['Profile attachments, configurable fields, hierarchies, questionnaires and screening tasks', 'Later', 'Counterparty Profile', 's11'],
      ['Templates and editor, placeholders from profiles', 'Later spec (5)', '"From template" on the create form', 's3'],
      ['E-signature (DocuSign), approvals, renewal reminders, obligations, Contract Request, purchase contracts, per-type fields', 'Later specs (6, 8 to 11)', 'Not drawn', null]
    ].map(function (r) { return '<tr><td>' + esc(r[0]) + '</td><td><span class="badge badge-neutral">' + esc(r[1]) + '</span></td><td>' + esc(r[2]) + '</td><td>' + (r[3] ? '<a class="link" href="#' + r[3] + '" data-goto="' + r[3] + '">See marker</a>' : '<span class="muted">—</span>') + '</td></tr>'; }).join('');
    return '<div class="frame-bar"><div class="frame-dots"><i></i><i></i><i></i></div><span class="frame-url">prototype · phase boundary (not product UI)</span></div>' +
      '<div style="padding:1.5rem" class="stack-4"><div class="alert alert-info">' + icon('info') + '<div><div class="alert-title">Phase 1 stores contracts; it does not run their lifecycle</div><div>There is no state and no signature in phase 1. A version note such as “executed copy” is not evidence of signature; phase 2 backfills every phase 1 record as draft and unreviewed.</div></div></div>' +
      '<div class="card"><div class="card-head"><h2 class="t-card-title">Outside this prototype</h2><span class="t-hint">Markers look like ' + oos('Example', 'phase N') + '</span></div><div class="scroll-x"><table class="table"><thead><tr><th>Capability</th><th>Arrives in</th><th>Where users would look</th><th></th></tr></thead><tbody>' + rows + '</tbody></table></div></div></div>';
  }

  /* ── rendering ───────────────────────────────────────────── */
  var R = { s1: renderS1, s2a: renderS2a, s2b: renderS2b, s2c: renderS2c, s3: renderS3, s4: renderS4, s17: renderS17, s5: renderS5, s6: renderS6, s15: renderS15, s16: renderS16, s7: renderS7, s8: renderS8, s9list: renderS9list, s9form: renderS9form, s10list: renderS10list, s10form: renderS10form, s11: renderS11, s12: renderS12, s13: renderS13, s14: renderS14 };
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

  /* ── actions ─────────────────────────────────────────────── */
  var A = {
    navContracts: function () { },
    dismissToast: function () { state.toast = null; },
    dismissAlert: function (el) { delete state.alerts[el.getAttribute('data-k')]; },
    openRecord: function (el) { state.currentId = el.getAttribute('data-id'); state.editDraft = null; state.editErrors = {}; state.removing = null; state.renaming = null; state.handover = { ownerId: '', note: '', error: null }; },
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
      var form = el.closest('form'), v = collect(form);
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
      if (!h.ownerId) { h.error = E('', 'Choose the new owner.'); return; }
      if (h.ownerId === r.ownerId) { h.error = E('ownerUnchanged', owner(r.ownerId).name + ' already owns this contract. Choose someone else.'); return; }
      if (state.flags.ownerLost && h.ownerId === 'u3') { h.error = E('ownerInvalid', 'Lena Vogt can\'t own contracts: the user is inactive or has no Contracts access.'); return; }
      var prev = r.ownerId; r.ownerId = h.ownerId; bump(r);
      addHistory(r.id, 'handover', 'handed the contract over to ' + owner(h.ownerId).name, ['Owner: ' + owner(prev).name + ' → ' + owner(h.ownerId).name], h.note.trim() || null);
      setToast('s4', 'Owner changed to ' + owner(h.ownerId).name + '.');
      state.handover = { ownerId: '', note: '', error: null };
      go('s4');
    },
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
      if (!B.ownerId) { B.error = E('', 'Choose the new owner.'); return; }
      var same = B.ids.map(recordById).filter(function (r) { return r.ownerId === B.ownerId; });
      if (same.length) { B.error = E('ownerUnchanged', owner(B.ownerId).name + ' already owns ' + same.map(function (r) { return r.number; }).join(', ') + '. Clear those from the selection or choose someone else.'); return; }
      var note = B.note.trim() || null, to = owner(B.ownerId).name;
      var picked = B.ids.map(recordById), code = SKIP_REASONS[B.simulate] ? B.simulate : '', skipped = code ? picked.slice(0, 1) : [];
      if (code === 'recordArchived') { skipped[0].archived = true; bump(skipped[0]); }
      if (code === 'ownerUnchanged') { skipped[0].ownerId = B.ownerId; bump(skipped[0]); }
      var done = picked.filter(function (r) { return skipped.indexOf(r) < 0; }), n = done.length;
      done.forEach(function (r) {
        var prev = r.ownerId; r.ownerId = B.ownerId; bump(r);
        addHistory(r.id, 'handover', 'handed the contract over to ' + to + ' (bulk, ' + n + ' contracts)', ['Owner: ' + owner(prev).name + ' → ' + to], note);
      });
      state.bulk = { ids: [], open: false, ownerId: '', note: '', error: null, simulate: '', skipped: skipped.map(function (r) { return { id: r.id, number: r.number, title: r.title, code: code }; }), to: to };
      setToast('s1', n ? n + ' contract' + (n > 1 ? 's' : '') + ' handed over to ' + to + '.' :'No contracts handed over.', null, n ? null : 'error');
    },
    bulkDismissSkipped: function () { state.bulk.skipped = []; },
    openUpload: function () { state.upload = { mode: 'new', docId: null, values: { file: '', kind: 'contract', title: '', note: '' }, errors: {}, serverError: null }; },
    openUploadVersion: function (el) { state.upload = { mode: 'version', docId: el.getAttribute('data-id'), values: { file: '', kind: 'contract', title: '', note: '' }, errors: {}, serverError: null }; },
    cancelUpload: function () { A.openUpload(); },
    uploadSubmit: function () {
      var r = current(), u = state.upload;
      var form = document.querySelector('[data-frame="s15"] form[data-form="upload"]');
      if (form) Object.assign(u.values, collect(form));
      u.errors = {}; u.serverError = null;
      if (r.archived) return;
      if (u.values.file === '') { u.errors.file = E('', 'Choose a file.'); return; }
      var f = FILES[Number(u.values.file)];
      var tooLarge = E('fileTooLarge', 'File exceeds ' + MAX_UPLOAD_MB + ' MB.');
      if (f.size > MAX_UPLOAD_MB * 1000000) { u.errors.file = tooLarge; u.errors.file.client = true; return; }
      if (state.flags.guard) { u.serverError = E('attachmentGuardUnavailable', 'An attachment reader without access checks is installed, so contract files can\'t be stored safely. Nothing was uploaded. Ask an administrator; downloads still work.'); return; }
      if (ALLOWED_EXT.indexOf(ext(f.name)) < 0) { u.errors.file = E('fileTypeUnsupported', 'This file type can\'t be uploaded. Use PDF, DOCX, PNG or JPEG.'); return; }
      if (state.flags.tooLarge) { u.errors.file = tooLarge; return; }
      if (state.flags.quota) { u.serverError = Object.assign(E('storageQuotaExceeded', 'No file storage left for your organization. Contact an administrator.'), { title: 'File storage is full' }); return; }
      var note = (u.values.note || '').trim() || null;
      if (u.mode === 'version' && docById(u.docId)) {
        var d = docById(u.docId), n = d.versions.length + 1;
        d.versions.push(ver(n, f.name, f.size, me(), nowStamp(), note));
        addHistory(r.id, 'version', 'uploaded version ' + n + ' of “' + d.title + '”', ['File: ' + f.name], note);
        setToast('s6', 'Version ' + n + ' of “' + d.title + '” uploaded.');
      } else {
        var title = (u.values.title || '').trim() || stem(f.name);
        var id = 'd' + Date.now().toString(36);
        state.documents.push(doc(id, r.id, u.values.kind || 'contract', title, [ver(1, f.name, f.size, me(), nowStamp(), note)]));
        addHistory(r.id, 'doc', 'uploaded document “' + title + '” (v1)', ['Kind: ' + u.values.kind, 'File: ' + f.name], note);
        setToast('s6', '“' + title + '” uploaded as version 1.');
      }
      bump(r); A.openUpload(); go('s6');
    },
    openVersions: function (el) { state.drawerDocId = el.getAttribute('data-id'); },
    download: function () { setToast(currentScreenOfToast(), 'Download is illustrative: the prototype has no files.'); },
    openRename: function (el) { var d = docById(el.getAttribute('data-id')); state.renaming = { id: d.id, title: d.title, kind: d.kind, error: null }; setTimeout(function () { refocus('rn-title'); }, 30); },
    renameCancel: function () { state.renaming = null; },
    renameSave: function () {
      var form = document.querySelector('[data-frame="s6"] form[data-form="rename"]'), v = collect(form), rn = state.renaming;
      rn.title = v.title; rn.kind = v.kind;
      if (!v.title.trim()) { rn.error = E('', 'Enter a title.'); return; }
      var d = docById(rn.id), r = current(), lines = [];
      if (d.title !== v.title.trim()) lines.push('Title: “' + d.title + '” → “' + v.title.trim() + '”');
      if (d.kind !== v.kind) lines.push('Kind: ' + d.kind + ' → ' + v.kind);
      d.title = v.title.trim(); d.kind = v.kind;
      if (lines.length) { bump(r); addHistory(r.id, 'docRenamed', 'changed document details', lines); }
      state.renaming = null; setToast('s6', 'Document updated.');
    },
    removeDoc: function (el) { var r = current(); if (r && r.archived) return; state.renaming = null; state.removing = { id: el.getAttribute('data-id') }; },
    removeCancel: function () { state.removing = null; },
    removeConfirm: function () {
      var d = state.removing && docById(state.removing.id), r = current();
      state.removing = null;
      if (!d || d.deleted || !r || r.archived) return;
      d.deleted = true; bump(r); addHistory(r.id, 'docRemoved', 'removed document “' + d.title + '”', ['Versions removed with it: ' + d.versions.length]);
      setToast('s6', '“' + d.title + '” removed.', { act: 'undoRemoveDoc', id: d.id });
    },
    undoRemoveDoc: function (el) {
      var d = docById(el.getAttribute('data-id')), r = recordById(d.recordId);
      d.deleted = false; bump(r); addHistory(r.id, 'restored', 'restored document “' + d.title + '” (undo)', []);
      setToast('s6', '“' + d.title + '” restored.');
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
    else if (k === 'filters') state.list.filterDraft = v;
    else if (k === 'rename' && state.renaming) { state.renaming.title = v.title; state.renaming.kind = v.kind; }
  }
  function nn(v) { return v === '' || v == null ? null : v; }

  function onSubmit(form) {
    var k = form.getAttribute('data-form'), v = collect(form);
    if (k === 'profile') { saveProfile(form); return; }
    if ((k === 'create' || k === 'edit') && !can('clm.counterparties.view')) v.counterpartyId = k === 'edit' && current() ? current().counterpartyId : null;
    if (k === 'edit' && current() && current().archived) return;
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
      var e2 = validateRecord(v, 'edit', cur); state.editErrors = e2;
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
      if (lines.length) { bump(cur); addHistory(cur.id, 'updated', 'updated metadata', lines); setToast('s4', 'Contract saved.'); }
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
        var res = A[act](el);
        if (res !== 'noRender') {
          renderAll();
          if (act === 'openRename') refocus('rn-title');
          if (act === 'removeDoc') refocus('rm-confirm');
          if (act === 'deleteEntity') refocus('led-confirm');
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
    var form = t.closest && t.closest('form[data-form]');
    if (form) captureDraft(form);
  });
  document.addEventListener('change', function (ev) {
    var t = ev.target;
    if (t.id === 'role-select') { setRole(t.value); return; }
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
    if (t.name === 'file' && form.getAttribute('data-form') === 'upload') {
      var title = form.querySelector('input[name=title]');
      if (title && t.value !== '') title.placeholder = stem(FILES[Number(t.value)].name);
    }
    captureDraft(form);
  });
  document.addEventListener('keydown', function (ev) {
    var dlg = ev.target.closest && ev.target.closest('[data-dialog]');
    if (!dlg) return;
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
