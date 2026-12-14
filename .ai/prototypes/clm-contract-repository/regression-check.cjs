/* Focused regression checks for the CLM prototype (phase 3 review fixes, 2026-12-14).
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
