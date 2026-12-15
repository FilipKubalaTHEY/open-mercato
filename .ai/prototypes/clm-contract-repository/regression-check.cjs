/* Focused regression checks for the CLM prototype (phase 3 review fixes 2026-12-14, phase 4 review fixes 2026-12-15).
 * Run from the repository root: node --test .ai/prototypes/clm-contract-repository/regression-check.cjs
 * Uses node:test and the jsdom already installed at the repository root. No browser, no network.
 */
'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const { JSDOM, VirtualConsole } = require('jsdom');

const INDEX = path.join(__dirname, 'index.html');
const ROLES = ['admin', 'employee', 'signer', 'team', 'restricted', 'noclm'];

async function boot() {
  const errors = [];
  const virtualConsole = new VirtualConsole();
  virtualConsole.on('jsdomError', (err) => errors.push(err));
  const dom = await JSDOM.fromFile(INDEX, {
    runScripts: 'dangerously',
    resources: 'usable',
    pretendToBeVisual: true,
    virtualConsole,
    beforeParse(window) {
      window.HTMLElement.prototype.scrollIntoView = function () {};
    },
  });
  await new Promise((resolve) => {
    if (dom.window.document.readyState === 'complete') resolve();
    else dom.window.addEventListener('load', resolve);
  });
  const { window } = dom;
  assert.ok(window.__clmApi, 'prototype API hook is exposed');
  const S = window.__clmState();
  const ctx = {
    window,
    doc: window.document,
    api: window.__clmApi,
    S,
    errors,
    rec: (id) => S.records.find((r) => r.id === id),
    frame: (key) => window.document.querySelector('[data-frame="' + key + '"]'),
    open(id) { S.currentId = id; S.editDraft = null; S.editErrors = {}; window.__clmRender(); },
    role(r) { S.role = r; window.__clmRender(); },
    close() { window.close(); },
  };
  return ctx;
}

function openOf(ctx, parentId) {
  return ctx.S.records.filter((a) => !a.deleted && a.parentId === parentId && a.state !== 'applied' && a.state !== 'cancelled');
}

test('1. system cancellation moves the parent, so a stale undo of close fails', async () => {
  const c = await boot();
  try {
    const closed = c.api.transition('r113', 'close', { closureReason: 'Plant closed early' });
    assert.ok(closed.ok, 'close succeeds');
    const revAfterClose = c.rec('r113').rev;
    c.S.today = '2027-07-01';
    c.api.runJob();
    assert.equal(c.rec('r125').state, 'cancelled');
    assert.equal(c.rec('r125').cancelReason, 'parent_not_accepting');
    assert.ok(c.rec('r113').rev > revAfterClose, 'parent rev moved by the system cancellation');
    const undo = c.api.undoTransition(closed.key);
    assert.ok(undo.error, 'undo of close is refused');
    assert.equal(undo.error.status, 409);
    assert.equal(c.rec('r113').state, 'closed');
  } finally { c.close(); }
});

test('2a. amendment cancel moves the parent; its undo needs the parent unchanged and moves it again', async () => {
  const c = await boot();
  try {
    const rev0 = c.rec('r113').rev;
    const cancelled = c.api.transition('r126', 'cancel');
    assert.ok(cancelled.ok);
    const rev1 = c.rec('r113').rev;
    assert.ok(rev1 > rev0, 'cancel moved the parent');
    const undo = c.api.undoTransition(cancelled.key);
    assert.ok(undo.ok, 'undo succeeds while the parent is unchanged');
    assert.equal(c.rec('r126').state, 'draft');
    assert.ok(c.rec('r113').rev > rev1, 'undo moved the parent again');

    const again = c.api.transition('r126', 'cancel');
    assert.ok(again.ok);
    const corr = c.api.correct('r113', { title: 'Ceramic glaze supply (corrected)', reason: 'Typo' });
    assert.ok(corr.ok, 'parent changed after the cancel');
    const stale = c.api.undoTransition(again.key);
    assert.ok(stale.error);
    assert.equal(stale.error.status, 409);
    assert.match(stale.error.msg, /CR-000113 changed/);
    assert.equal(c.rec('r126').state, 'cancelled');
  } finally { c.close(); }
});

test('2b. signature undo refuses to revive an amendment with outdated parties', async () => {
  const c = await boot();
  try {
    c.rec('r126').effective = '2027-02-01';
    const signed = c.api.sign('r126');
    assert.ok(signed.ok && signed.key, 'signed into awaiting_effective_date');
    assert.equal(c.rec('r126').state, 'awaiting_effective_date');
    const corr = c.api.correct('r113', { counterpartyId: 'cp1', reason: 'Wrong profile linked' });
    assert.ok(corr.ok, 'parent counterparty corrected');
    assert.equal(c.rec('r126').counterpartyId, 'cp3', 'a signed amendment keeps what was signed');
    const undo = c.api.undoSign(signed.key);
    assert.ok(undo.error);
    assert.equal(undo.error.status, 409);
    assert.match(undo.error.msg, /outdated parties/);
    assert.equal(c.rec('r126').state, 'awaiting_effective_date');
  } finally { c.close(); }
});

test('2c. signature undo still works when the parent parties are unchanged', async () => {
  const c = await boot();
  try {
    c.rec('r126').effective = '2027-02-01';
    const signed = c.api.sign('r126');
    const undo = c.api.undoSign(signed.key);
    assert.ok(undo.ok);
    assert.equal(c.rec('r126').state, 'draft');
  } finally { c.close(); }
});

test('3a. delete moves the record lock, so an older undo fails after a cascade restore', async () => {
  const c = await boot();
  try {
    const review = c.api.transition('r126', 'start_review');
    assert.ok(review.ok);
    const rev = c.rec('r126').rev;
    const del = c.api.del('r113');
    assert.ok(del.ok);
    assert.ok(c.rec('r126').deleted && c.rec('r126').rev > rev, 'cascade bumped the amendment');
    assert.ok(c.api.undoDelete('r113').ok);
    assert.equal(c.rec('r126').deleted, false);
    const stale = c.api.undoTransition(review.key);
    assert.ok(stale.error);
    assert.equal(stale.error.status, 409);
  } finally { c.close(); }
});

test('3b. undo of an amendment delete refuses an orphan when the parent is deleted', async () => {
  const c = await boot();
  try {
    assert.ok(c.api.del('r126').ok);
    assert.ok(c.api.del('r113').ok);
    const undo = c.api.undoDelete('r126');
    assert.ok(undo.error);
    assert.equal(undo.error.status, 409);
    assert.match(undo.error.msg, /parent contract was deleted/);
    assert.equal(c.rec('r126').deleted, true);
  } finally { c.close(); }
});

test('6. an unsigned amendment of a closed parent stays open and routes to manual cancel', async () => {
  const c = await boot();
  try {
    const created = c.api.createAmendment('r117', 'change');
    assert.ok(created.ok);
    const aid = created.amendment.id;
    assert.ok(c.api.transition('r117', 'close').ok);
    assert.equal(openOf(c, 'r117').length, 1, 'closing the parent does not cancel the unsigned amendment');
    const sign = c.api.sign(aid);
    assert.ok(sign.error);
    assert.equal(sign.error.status, 422);
    const guard = (sign.guard || []).find((g) => g.key === 'parentNotAccepting');
    assert.ok(guard, 'guard names parentNotAccepting');
    assert.equal(guard.go, 's22', 'guard links to the cancel dialog');
    const rev = c.rec('r117').rev;
    assert.ok(c.api.transition(aid, 'cancel').ok);
    assert.equal(openOf(c, 'r117').length, 0, 'manual cancel clears in_amendment');
    assert.ok(c.rec('r117').rev > rev);
  } finally { c.close(); }
});

test('7. copy note for a missing entity, archive notices and close from Terminated', async () => {
  const c = await boot();
  try {
    c.rec('r124').entityId = null;
    const copy = c.api.copy('r124');
    assert.ok(copy.ok);
    assert.match(copy.plan.entityNote, /has no legal entity/);
    assert.doesNotMatch(copy.plan.entityNote, /inactive/);

    c.rec('r113').archived = true;
    c.open('r113');
    assert.match(c.frame('s4').querySelector('[data-banner="archived"]').textContent, /copy/i);
    assert.match(c.frame('s21').querySelector('[data-notice="archived-dialog"]').textContent, /except copy, delete and unarchive/);
    c.rec('r113').archived = false;
    c.rec('r126').archived = true;
    c.open('r126');
    assert.doesNotMatch(c.frame('s21').querySelector('[data-notice="archived-dialog"]').textContent, /copy/i);
    assert.doesNotMatch(c.frame('s4').querySelector('[data-banner="archived"]').textContent, /copy/i);

    c.open('r110');
    assert.equal(c.rec('r110').state, 'terminated');
    assert.equal(c.frame('s21').querySelector('[data-notice="state-mismatch"]'), null, 'close accepts Terminated');
  } finally { c.close(); }
});

test('8. Data Correction validates the notice period like update and never propagates NaN', async () => {
  const c = await boot();
  try {
    for (const bad of ['abc', '5.5', '-1', '3651']) {
      const res = c.api.correct('r113', { noticeValue: bad, noticeUnit: 'months', reason: 'Fix notice' });
      assert.ok(res.error, 'refused for ' + bad);
      assert.equal(res.error.status, 422);
      assert.ok(res.fieldErrors && res.fieldErrors.noticeValue, 'inline error for ' + bad);
    }
    assert.equal(c.rec('r113').noticeValue, 2);
    assert.equal(c.rec('r126').noticeValue, 2);
    assert.equal(c.rec('r126').base.noticeValue, 2);

    const ok = c.api.correct('r113', { noticeValue: '3', noticeUnit: 'months', reason: 'Fix notice' });
    assert.ok(ok.ok);
    assert.equal(c.rec('r113').noticeValue, 3);
    assert.equal(c.rec('r126').base.noticeValue, 3, 'baseline follows the correction');
    assert.equal(c.rec('r126').noticeValue, 3, 'an unchanged proposed field follows too');
    assert.ok(!Number.isNaN(c.rec('r126').noticeValue));

    c.open('r113');
    const form = c.frame('s27').querySelector('form[data-form="correct"]');
    form.querySelector('#co-noticeValue').value = 'x7';
    form.querySelector('#co-reason').value = 'Typo';
    c.frame('s27').querySelector('[data-act="correctSubmit"]').click();
    const input = c.frame('s27').querySelector('#co-noticeValue');
    assert.equal(input.getAttribute('aria-invalid'), 'true');
    assert.match(c.frame('s27').textContent, /whole number from 0 to 3650/);
    assert.equal(c.rec('r113').noticeValue, 3, 'nothing written');
  } finally { c.close(); }
});

test('9 + six roles. profile change stored as IDs, names only for profile viewers', async () => {
  const c = await boot();
  try {
    const names = c.S.profiles.map((p) => p.name);
    const from = c.S.profiles.find((p) => p.id === 'cp3').name;
    const to = c.S.profiles.find((p) => p.id === 'cp1').name;
    const res = c.api.correct('r113', { counterpartyId: 'cp1', reason: 'Wrong profile linked' });
    assert.ok(res.ok);
    const entry = c.S.history.r113[c.S.history.r113.length - 1];
    assert.equal(JSON.stringify(entry.profileChange), JSON.stringify({ from: 'cp3', to: 'cp1' }));
    const stored = JSON.stringify(c.S.history);
    for (const n of names) assert.ok(!stored.includes(n), 'no profile name persisted in History: ' + n);

    const expect = { admin: 'names', employee: 'names', signer: 'names', restricted: 'redacted', team: 'denied', noclm: 'denied' };
    c.open('r113');
    for (const role of ROLES) {
      c.role(role);
      const frames = Array.from(c.doc.querySelectorAll('[data-frame]'));
      assert.ok(frames.every((f) => f.innerHTML.trim().length > 0), role + ': every frame renders');
      const ids = Array.from(c.doc.querySelectorAll('[id]')).map((e) => e.id);
      const dup = ids.filter((id, i) => ids.indexOf(id) !== i);
      assert.deepEqual(dup, [], role + ': no duplicate ids');
      const s7 = c.frame('s7');
      const pc = s7.querySelector('[data-hist-profile]');
      if (expect[role] === 'denied') {
        assert.equal(pc, null, role + ': no History access');
      } else if (expect[role] === 'names') {
        assert.equal(pc.getAttribute('data-redacted'), 'false', role);
        assert.ok(pc.textContent.includes(from) && pc.textContent.includes(to), role + ': names resolved');
      } else {
        assert.equal(pc.getAttribute('data-redacted'), 'true', role);
        for (const n of names) assert.ok(!s7.textContent.includes(n), role + ': name hidden ' + n);
      }
      const s4 = c.frame('s4');
      const correctBtn = s4.querySelector('[data-p3="correct"]');
      assert.equal(!!correctBtn, role === 'admin', role + ': Correct data only for clm.correct');
    }
    c.role('admin');
    assert.equal(c.frame('s7').querySelector('[data-hist-profile]').getAttribute('data-redacted'), 'false', 'role switch back shows names again');
    assert.deepEqual(c.errors, [], 'no script errors');
  } finally { c.close(); }
});

test('phase 4. mixed import, review permissions and signed evidence', async () => {
  const c = await boot();
  try {
    const form = () => c.frame('s31').querySelector('form');
    const select = (name, value) => { form().elements[name].value = value; };
    const click = (action) => form().querySelector('[data-act="' + action + '"]').click();
    select('typeId', 't2');
    select('counterpartyId', 'cp1');
    click('addImportFile');
    select('sample', '2');
    click('addImportFile');
    select('sample', '4');
    click('addImportFile');
    const signed = form().elements['im-1-signed'];
    signed.checked = true;
    signed.dispatchEvent(new c.window.Event('change', { bubbles: true }));
    select('im-1-signedOn', '2026-12-01');
    form().dispatchEvent(new c.window.Event('submit', { bubbles: true, cancelable: true }));
    const rows = c.S.importBatch.rows;
    const draft = c.rec(rows[0].recordId), executed = c.rec(rows[1].recordId);
    assert.equal(draft.state, 'draft');
    assert.equal(executed.state, 'active');
    assert.equal(executed.needsReview, true);
    assert.equal(rows[2].error.status, 413);
    assert.equal(c.S.records.filter((r) => r.source === 'import').length, 2);
    const file = c.S.documents.find((d) => d.recordId === executed.id);
    assert.equal(file.versions.length, 1);
    assert.equal(file.versions[0].origin, 'import');
    assert.equal(file.versions[0].snapshot.counterparty.id, 'cp1');
    assert.equal(c.api.createAmendment(executed.id, 'change').error.key, 'clm.errors.reviewRequired');
    c.role('employee');
    assert.equal(c.api.transition(executed.id, 'confirm_import').error.status, 403);
    c.role('admin');
    const confirmed = c.api.transition(executed.id, 'confirm_import');
    assert.ok(confirmed.ok);
    assert.equal(executed.needsReview, false);
    assert.ok(c.api.undoTransition(confirmed.key).ok);
    assert.equal(executed.needsReview, true);
    assert.deepEqual(c.errors, []);
  } finally { c.close(); }
});

test('phase 4. list search respects profile access, archive and voided versions', async () => {
  const c = await boot();
  try {
    const search = (value) => {
      const field = c.frame('s1').querySelector('#list-search');
      field.value = value;
      field.dispatchEvent(new c.window.Event('input', { bubbles: true }));
      c.window.__clmRender();
      return !!c.frame('s1').querySelector('[data-id="r123"][data-act="openRecord"]');
    };
    assert.equal(search('rail freight'), false);
    c.doc.querySelector('[data-act="runTextWorker"]').click();
    assert.equal(search('rail freight'), false, 'the worker alone never touches versions stored before phase 4');
    c.doc.querySelector('[data-act="runTextBackfill"]').click();
    c.doc.querySelector('[data-act="runTextWorker"]').click();
    assert.equal(search('rail freight'), true);
    const version = c.S.documents.find((d) => d.id === 'dA').versions[0];
    version.voided = { reason: 'Corrected', by: 'u1', at: '2026-12-12', replacedBy: 2 };
    assert.equal(search('rail freight'), false);
    assert.equal(search('Velloran Foods S.A.'), true);
    c.role('restricted');
    assert.equal(search('Velloran Foods S.A.'), false);
    c.role('admin');
    c.rec('r123').archived = true;
    assert.equal(search('Velloran Foods S.A.'), false);
    c.S.list.view = 'archived';
    assert.equal(search('Velloran Foods S.A.'), true);
    assert.deepEqual(c.errors, []);
  } finally { c.close(); }
});

test('phase 4. signed import refuses missing parties and retries extraction without editing the record', async () => {
  const c = await boot();
  try {
    const form = () => c.frame('s31').querySelector('form');
    form().elements.typeId.value = 't2';
    form().elements.sample.value = '3';
    form().querySelector('[data-act="addImportFile"]').click();
    const signed = form().elements['im-0-signed'];
    signed.checked = true;
    signed.dispatchEvent(new c.window.Event('change', { bubbles: true }));
    form().elements['im-0-signedOn'].value = '2026-12-01';
    const submit = () => form().dispatchEvent(new c.window.Event('submit', { bubbles: true, cancelable: true }));
    submit();
    const row = c.S.importBatch.rows[0];
    assert.equal(row.error.key, 'clm.errors.counterpartyRequired');
    assert.equal(row.recordId, undefined);
    assert.equal(c.S.records.filter((r) => r.source === 'import').length, 0);
    form().elements.counterpartyId.value = 'cp1';
    form().elements.entityId.value = '';
    submit();
    assert.equal(row.error.key, 'clm.errors.legalEntityRequired');
    form().elements.entityId.value = 'default';
    submit();
    const r = c.rec(row.recordId);
    assert.ok(r);
    const d = c.S.documents.find((doc) => doc.recordId === r.id);
    const v = d.versions[0], rev = r.rev;
    const runWorker = () => c.doc.querySelector('[data-act="runTextWorker"]').click();
    runWorker();
    assert.equal(v.textStatus, 'failed');
    c.open(r.id);
    const retry = c.frame('s16').querySelector('[data-act="retryText"]');
    assert.ok(retry);
    retry.click();
    assert.equal(v.textStatus, 'pending');
    runWorker();
    assert.equal(v.textStatus, 'ready');
    assert.equal(r.rev, rev);
    assert.deepEqual(c.errors, []);
  } finally { c.close(); }
});

function importForm(c) { return c.frame('s31').querySelector('form'); }
function addRows(c, typeId, counterpartyId, samples) {
  importForm(c).elements.typeId.value = typeId;
  importForm(c).elements.counterpartyId.value = counterpartyId;
  for (const sample of samples) {
    importForm(c).elements.sample.value = String(sample);
    importForm(c).querySelector('[data-act="addImportFile"]').click();
  }
}
function submitBatch(c) {
  importForm(c).dispatchEvent(new c.window.Event('submit', { bubbles: true, cancelable: true }));
}
function openDrawer(c, recordId) {
  c.open(recordId);
  c.S.drawerDocId = c.S.documents.find((d) => d.recordId === recordId).id;
  c.window.__clmRender();
  return c.frame('s16');
}

test('phase 4 review. an imported draft is not sent or signed before confirm_import', async () => {
  const c = await boot();
  try {
    addRows(c, 't2', 'cp1', [0, 0, 0]);
    submitBatch(c);
    const [a, b, d] = c.S.importBatch.rows.map((row) => c.rec(row.recordId));
    assert.ok(a && b && d, 'three drafts imported');
    assert.ok(c.api.transition(a.id, 'start_review').ok, 'review may start before confirmation');
    c.open(a.id);
    const s4 = c.frame('s4');
    assert.equal(s4.querySelector('[data-lc="send_to_signature"]'), null, 'Send is not offered under review');
    assert.equal(s4.querySelector('[data-lc="record_signature"]'), null, 'Record signature is not offered under review');
    assert.match(s4.querySelector('[data-banner="import-review"]').textContent, /before sending it for signature or recording a signature/);
    const send = c.api.transition(a.id, 'send_to_signature');
    assert.equal(send.error.status, 409);
    assert.equal(send.error.key, 'clm.errors.reviewRequired');
    const docA = c.S.documents.find((x) => x.recordId === a.id);
    const before = docA.versions.length;
    const sign = c.api.sign(a.id);
    assert.equal(sign.error.status, 409);
    assert.equal(sign.error.key, 'clm.errors.reviewRequired');
    assert.equal(docA.versions.length, before, 'nothing stored by the refused signature');
    assert.equal(a.state, 'in_review');
    assert.ok(c.api.transition(a.id, 'confirm_import').ok);
    assert.ok(c.api.transition(a.id, 'send_to_signature').ok, 'Send works once the import is confirmed');

    assert.ok(c.api.transition(b.id, 'cancel').ok);
    assert.equal(c.api.transition(b.id, 'confirm_import').error.key, 'clm.errors.recordReadOnly');
    c.open(b.id);
    assert.equal(c.frame('s4').querySelector('[data-banner="import-review"]'), null, 'no review notice on a cancelled import');
    c.S.list.filters = { needsReview: '1' };
    c.window.__clmRender();
    assert.equal(c.frame('s1').querySelector('[data-id="' + b.id + '"][data-act="openRecord"]'), null, 'cancelled imports leave the Needs review filter');
    assert.ok(c.frame('s1').querySelector('[data-id="' + d.id + '"][data-act="openRecord"]'));

    d.archived = true;
    assert.equal(c.api.transition(d.id, 'confirm_import').error.key, 'clm.errors.recordArchived');
    assert.deepEqual(c.errors, []);
  } finally { c.close(); }
});

test('phase 4 review. deleted import rows offer restore or a new import, and the settings link opens screen 9', async () => {
  const c = await boot();
  try {
    c.S.flags.noType = true;
    c.window.__clmRender();
    const link = c.frame('s31').querySelector('[data-notice="import-no-type"] a[data-goto]');
    assert.equal(link.getAttribute('data-goto'), 's9');
    assert.equal(link.getAttribute('href'), '#s9');
    assert.ok(c.doc.getElementById('s9'), 'the target section exists');
    c.role('employee');
    assert.equal(c.frame('s31').querySelector('[data-notice="import-no-type"] a'), null);
    assert.match(c.frame('s31').querySelector('[data-notice="import-no-type"]').textContent, /Ask an administrator/);
    c.role('admin');
    c.S.flags.noType = false;
    c.window.__clmRender();

    const count = () => c.S.records.filter((r) => r.source === 'import').length;
    const card = () => c.frame('s31').querySelector('[data-import-row="0"]');
    addRows(c, 't2', 'cp1', [0]);
    submitBatch(c);
    const id = c.S.importBatch.rows[0].recordId;
    assert.ok(c.api.del(id).ok);
    assert.equal(card().getAttribute('data-row-state'), 'deleted');
    assert.match(card().textContent, /deleted afterwards/);
    submitBatch(c);
    assert.equal(count(), 1, 'the batch skips the deleted row');
    assert.ok(c.frame('s31').querySelector('[data-notice="import-deleted-rows"]'));
    assert.equal(c.api.importRow(0).key, 'clm.errors.importDeleted', 'a direct retry says why it is refused');

    card().querySelector('[data-act="restoreImported"]').click();
    c.window.__clmRender();
    assert.equal(c.rec(id).deleted, false);
    assert.equal(card().getAttribute('data-row-state'), 'done');

    assert.ok(c.api.del(id).ok);
    c.role('employee');
    assert.equal(card().querySelector('[data-act="restoreImported"]'), null, 'restore needs clm.delete');
    c.role('admin');
    card().querySelector('[data-act="reimportRow"]').click();
    c.window.__clmRender();
    assert.equal(card().getAttribute('data-row-state'), 'waiting');
    submitBatch(c);
    assert.equal(count(), 2);
    assert.notEqual(c.S.importBatch.rows[0].recordId, id, 'a new contract with a new import key');
    assert.deepEqual(c.errors, []);
  } finally { c.close(); }
});

test('phase 4 review. a lost import response replays the same contract and guards the key', async () => {
  const c = await boot();
  try {
    const count = () => c.S.records.filter((r) => r.source === 'import').length;
    addRows(c, 't2', 'cp1', [0, 1]);
    c.S.flags.importLost = true;
    submitBatch(c);
    const [first, second] = c.S.importBatch.rows;
    assert.equal(first.error.status, 0);
    assert.equal(first.recordId, undefined);
    assert.equal(count(), 2, 'the server committed both files');
    c.S.flags.importLost = false;

    c.role('noclm');
    const denied = c.api.importRow(0);
    assert.equal(denied.status, 403);
    assert.doesNotMatch(denied.msg, /CR-/, 'a replay without permission reveals nothing');
    c.role('admin');

    importForm(c).elements['im-1-effective'].value = '2027-01-01';
    submitBatch(c);
    assert.equal(count(), 2, 'no second contract for the same key');
    assert.ok(first.replayed);
    assert.equal(c.rec(first.recordId).importKey, first.importKey);
    assert.equal(second.error.key, 'clm.errors.idempotencyKeyReused');
    assert.equal(second.recordId, undefined);
    assert.deepEqual(c.errors, []);
  } finally { c.close(); }
});

test('phase 4 review. backfill queues earlier versions once; the worker only runs requests', async () => {
  const c = await boot();
  try {
    const doc = (id) => c.S.documents.find((d) => d.id === id);
    const draftText = doc('dA').versions[0];
    c.api.textWorker();
    assert.equal(draftText.textStatus || 'pending', 'pending');
    assert.equal(draftText.textRequestedAt || null, null, 'no request before the backfill');
    doc('dK').versions[0].by = 'u5';
    doc('dS').versions[1].voided = { reason: 'Wrong annex', by: 'u1', at: '2026-12-12', replacedBy: 3 };
    const first = c.api.textBackfill();
    assert.ok(first.requested > 0);
    assert.equal(doc('dL').versions[0].textStatus, 'failed');
    assert.equal(doc('dL').versions[0].textReason, 'no_authorized_actor');
    assert.equal(doc('dK').versions[0].textActor, 'u3', 'the owner acts when the uploader lost access');
    assert.equal(draftText.textActor, 'u2', 'the uploader acts while authorized');
    assert.equal(doc('dS').versions[1].textRequestedAt || null, null, 'voided versions are not queued');
    const jobs = c.S.textJobs.length;
    assert.equal(JSON.stringify(c.api.textBackfill()), JSON.stringify({ requested: 0, joined: 0, copied: 0, noActor: 0 }), 'a second run is a no-op');
    assert.equal(c.S.textJobs.length, jobs);
    c.api.textWorker();
    assert.equal(draftText.textStatus, 'ready');

    const s16 = openDrawer(c, 'r116');
    s16.querySelector('[data-act="retryText"][data-n="1"]').click();
    assert.equal(doc('dL').versions[0].textActor, 'u1', 'a retry runs as the current user');
    assert.equal(doc('dL').versions[0].textStatus, 'pending');
    assert.deepEqual(c.errors, []);
  } finally { c.close(); }
});

test('phase 4 review. a signed copy of pending bytes joins the open request; corrections are queued', async () => {
  const c = await boot();
  try {
    const dA = c.S.documents.find((d) => d.id === 'dA');
    const signed = c.api.sign('r123', { source: 'pick', version: 'dA:3' });
    assert.ok(signed.ok, JSON.stringify(signed.error));
    const picked = dA.versions[2], copy = dA.versions[3];
    assert.ok(copy.signedCopy);
    assert.equal(copy.storeRef, picked.storeRef, 'the signed copy reuses the bytes');
    assert.ok(copy.textRequestId);
    assert.equal(copy.textRequestId, picked.textRequestId, 'one request covers both versions');
    const forBytes = () => c.S.textJobs.filter((j) => j.storeRef === picked.storeRef).length;
    assert.equal(forBytes(), 1);
    c.api.textBackfill();
    assert.equal(forBytes(), 1, 'the backfill does not ask again for the same bytes');
    c.api.textWorker();
    assert.equal(picked.textStatus, 'ready');
    assert.equal(copy.textStatus, 'ready');
    assert.equal(forBytes(), 1);

    const replaced = c.api.replaceVersion('r113', 'dS', 2, '0', 'Wrong annex attached');
    assert.ok(replaced.ok, JSON.stringify(replaced.error));
    assert.equal(replaced.version.textStatus, 'pending');
    assert.ok(replaced.version.textRequestedAt, 'the correction is requested when written');
    c.api.textWorker();
    assert.equal(replaced.version.textStatus, 'ready');
    assert.deepEqual(c.errors, []);
  } finally { c.close(); }
});

test('phase 4 review. slow extraction stays pending; a retry makes the earlier result stale', async () => {
  const c = await boot();
  try {
    addRows(c, 't2', 'cp1', [5, 0]);
    submitBatch(c);
    const [birchRow, juniperRow] = c.S.importBatch.rows;
    const firstVersion = (row) => c.S.documents.find((d) => d.recordId === row.recordId).versions[0];
    const birch = firstVersion(birchRow), juniper = firstVersion(juniperRow);
    const oldRequest = juniper.textRequestId;
    assert.equal(openDrawer(c, juniperRow.recordId).querySelector('[data-act="retryText"]'), null, 'no retry while the request is fresh');
    c.S.flags.textStale = true;
    openDrawer(c, juniperRow.recordId).querySelector('[data-act="retryText"]').click();
    assert.notEqual(juniper.textRequestId, oldRequest, 'the retry is a new request');
    c.S.flags.textStale = false;
    const tick = c.api.textWorker();
    assert.equal(tick.ignored, 1, 'the superseded request writes nothing');
    assert.equal(juniper.textStatus, 'ready');
    assert.equal(birch.textStatus, 'pending', 'no extraction row yet is pending, not denied');
    assert.equal(birch.textReason || null, null);
    c.api.textWorker();
    assert.equal(birch.textStatus, 'ready');
    assert.equal(birch.textReason, null, 'partial and truncated are flags, not a status reason');
    assert.equal(birch.textPartial, true);
    assert.equal(birch.textTruncated, true);
    const s16 = openDrawer(c, birchRow.recordId);
    assert.ok(s16.querySelector('[data-text-flag="partial"]'));
    assert.ok(s16.querySelector('[data-text-flag="truncated"]'));
    assert.deepEqual(c.errors, []);
  } finally { c.close(); }
});

test('phase 4 review. list search: all words in one source, depth limits, live join after void and delete', async () => {
  const c = await boot();
  try {
    c.api.textBackfill();
    c.api.textWorker();
    const ids = (q) => Array.from(c.api.searchIds(q));
    assert.ok(ids('rail freight').includes('r123'));
    assert.ok(!ids('velloran freight').includes('r123'), 'a title word and a text word do not combine');
    assert.ok(ids('vell').includes('r123'), 'metadata matches word beginnings');
    assert.ok(!ids('frei').includes('r123'), 'contract text matches whole words only');
    assert.deepEqual(ids('ra'), [], 'words under three characters are ignored');
    assert.deepEqual(ids('office'), [], 'only the profile name is searched, not its email');

    const v1 = c.S.documents.find((d) => d.id === 'dA').versions[0];
    v1.voided = { reason: 'Wrong file', by: 'u1', at: '2026-12-12', replacedBy: 4 };
    assert.ok(c.S.textIndex[v1.textRowId], 'the token row has not been reindexed yet');
    assert.ok(!ids('rail freight').includes('r123'), 'the live join drops the voided version');
    v1.voided = null;
    assert.ok(ids('rail freight').includes('r123'));
    assert.ok(c.api.del('r123').ok);
    assert.ok(!ids('rail freight').includes('r123'), 'a deleted record never matches');
    assert.ok(c.api.undoDelete('r123').ok);
    assert.ok(ids('rail freight').includes('r123'), 'undo brings the match back');

    addRows(c, 't2', '', [5]);
    submitBatch(c);
    c.api.textWorker();
    c.api.textWorker();
    const birch = c.S.importBatch.rows[0].recordId;
    assert.ok(ids('seismic bracing').includes(birch));
    assert.ok(!ids('zeppelin').includes(birch), 'words past the first 20,000 characters are not indexed');
    assert.deepEqual(c.errors, []);
  } finally { c.close(); }
});
