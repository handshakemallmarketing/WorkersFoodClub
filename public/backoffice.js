(() => {
  'use strict';
  const $ = (id) => document.getElementById(id);
  const view = $('bo-view'), access = $('bo-access'), nav = $('bo-nav'), form = $('bo-search-form'), box = $('bo-q');
  let can = { people: false, things: false, audit: false, roles: false };
  const ERRORS = { 401: 'Sign in with your employee credential to continue.', 403: 'Your account is not permitted to view this section.', 404: 'That record was not found.', 503: 'The backoffice could not load this right now. Try again shortly.' };

  const el = (tag, props = {}, ...kids) => {
    const n = document.createElement(tag);
    for (const [k, v] of Object.entries(props)) { if (k === 'text') n.textContent = v; else if (k === 'onclick') n.addEventListener('click', v); else n.setAttribute(k, v); }
    for (const kid of kids) if (kid != null) n.append(kid);
    return n;
  };
  const when = (iso) => (iso ? new Date(iso).toLocaleString() : '—');
  const state = (text, role) => { view.replaceChildren(el('p', { class: 'state', role: role || 'status', text })); };

  async function api(params) {
    const q = new URLSearchParams(params);
    let r;
    try { r = await fetch('/api/backoffice?' + q.toString(), { headers: { Accept: 'application/json' }, cache: 'no-store' }); }
    catch { throw Object.assign(new Error('NETWORK'), { status: 0 }); }
    const b = await r.json().catch(() => ({}));
    if (!r.ok) throw Object.assign(new Error(b.error || 'FAILED'), { status: r.status, code: b.error });
    return b;
  }
  const explain = (e) => (e.status === 0 ? 'You appear to be offline. Check the connection and try again.' : (ERRORS[e.status] || 'Something went wrong.') + (e.code ? ' (' + e.code + ')' : ''));
  async function show(loader, render) {
    state('Loading…');
    try { render(await loader()); } catch (e) { state(explain(e), 'alert'); }
  }

  function table(headers, rows, onRow) {
    if (!rows.length) return el('p', { class: 'state muted', text: 'Nothing to show.' });
    const t = el('table'); t.append(el('thead', {}, el('tr', {}, ...headers.map((h) => el('th', { scope: 'col', text: h })))));
    const body = el('tbody');
    for (const r of rows) { const tr = el('tr'); for (const c of r.cells) { const td = el('td'); if (c instanceof Node) td.append(c); else td.textContent = c ?? '—'; tr.append(td); } body.append(tr); }
    t.append(body); void onRow; return t;
  }
  const link = (text, fn) => el('button', { type: 'button', class: 'link', onclick: fn, text });

  const personRows = (people) => people.map((p) => ({ cells: [link(p.participantId, () => openPerson(p.participantId)), p.kind, p.state, p.publicMemberId || '—', p.membershipState ? p.membershipState + ' / ' + p.standing : '—', p.employment || '—'] }));
  const thingRows = (things) => things.map((t) => ({ cells: [link(t.sku, () => openThing(t.listingId)), t.displayName, t.categoryName || '—', t.active ? 'Active' : 'Inactive', t.specificationId + '@' + t.specificationVersion] }));
  const PEOPLE_HEAD = ['Participant', 'Kind', 'State', 'Member number', 'Membership', 'Employment'];
  const THING_HEAD = ['SKU', 'Name', 'Category', 'Status', 'Specification'];

  const notice = (text) => el('p', { class: 'state muted', role: 'status', text });
  function relationships(list) {
    if (!list.length) return el('p', { class: 'state muted', text: 'No relationships recorded.' });
    return table(['Type', 'Linked record', 'Scope', 'Status', 'Since', 'Until', 'Recorded by'], list.map((r) => ({ cells: [r.type, (r.label || '') + (r.to ? ' · ' + r.to : ''), r.scope || '—', r.status, when(r.since), when(r.until), r.provenance] })));
  }
  // A failed history read is its own state: it must never read as "no events".
  const settle = (promise) => promise.then((value) => ({ value }), (error) => ({ error }));
  function auditFailed(e) { return el('p', { class: 'state', role: 'alert', text: 'The audit timeline could not be loaded. ' + explain(e) + ' The records above are shown without their history; reload to try again.' }); }
  function history(a) { return a.error ? auditFailed(a.error) : timeline(a.value.events, a.value.truncated); }
  function timeline(events, truncated) {
    if (!events.length) return el('p', { class: 'state muted', text: 'No administrative events recorded.' });
    if (truncated) return el('div', {}, table(['When', 'Source', 'Event', 'Subject', 'By', 'Outcome'], events.map((e) => ({ cells: [when(e.at), e.source, e.event, e.subject, e.actor, e.outcome] }))), notice('Older events exist than are shown here.'));
    return table(['When', 'Source', 'Event', 'Subject', 'By', 'Outcome'], events.map((e) => ({ cells: [when(e.at), e.source, e.event, e.subject, e.actor, e.outcome] })));
  }

  function openPerson(id) {
    show(() => Promise.all([api({ view: 'person', id }), settle(api({ view: 'audit', id }))]), ([d, a]) => {
      const p = d.person;
      view.replaceChildren(
        el('button', { type: 'button', onclick: () => go('people'), text: '← People' }),
        el('h2', { text: p.participantId }),
        el('p', { text: p.kind + ' · ' + p.state + ' · roles: ' + (d.roles.join(', ') || 'none current') + ((d.formerRoles || []).length ? ' · former: ' + d.formerRoles.join(', ') : '') + (d.rolesComplete ? '' : ' (employee authority is not shown to your role)') }),
        ...(d.relationshipsComplete === false ? [notice('Some sections hold more records than are shown: ' + d.truncated.join(', ') + '.')] : []),
        el('h3', { text: 'Memberships' }), table(['Membership', 'Member number', 'State', 'Standing', 'Established', 'Ended'], d.memberships.map((m) => ({ cells: [m.membershipId, m.publicMemberId, m.state, m.standing, when(m.establishedAt), when(m.endedAt)] }))),
        el('h3', { text: 'Relationships' }), relationships(d.relationships),
        el('h3', { text: 'Support cases' }), table(['Case', 'State', 'Category', 'Opened'], d.supportCases.map((c) => ({ cells: [c.caseId, c.state, c.category, when(c.openedAt)] }))),
        el('h3', { text: 'Audit timeline' }), history(a));
    });
  }
  function openThing(id) {
    show(() => Promise.all([api({ view: 'thing', id }), settle(api({ view: 'audit', id }))]), ([d, a]) => {
      const t = d.thing;
      view.replaceChildren(
        el('button', { type: 'button', onclick: () => go('things'), text: '← Things' }),
        el('h2', { text: t.displayName }),
        el('p', { text: 'SKU ' + t.sku + ' · ' + (t.active ? 'Active' : 'Inactive') + ' · ' + (t.categoryName || 'no category') + ' · unit ' + (t.baseUnit || '—') }),
        el('h3', { text: 'Relationships' }), relationships(d.relationships),
        el('h3', { text: 'Offers' }), table(['Offer', 'Status', 'Quantity', 'Fulfilment', 'Price (minor)'], d.offers.map((o) => ({ cells: [o.name, o.status, o.unit, o.fulfillment, o.priceMinor == null ? '—' : o.priceMinor + ' ' + (o.currency || '')] }))),
        el('h3', { text: 'Audit timeline' }), history(a));
    });
  }

  function go(section, extra = {}) {
    for (const b of nav.querySelectorAll('button')) b.toggleAttribute('aria-current', b.dataset.view === section) || b.removeAttribute('aria-current');
    for (const b of nav.querySelectorAll('button')) if (b.dataset.view === section) b.setAttribute('aria-current', 'page');
    if (section === 'people') return show(() => api({ view: 'people', ...extra }), (d) => view.replaceChildren(table(PEOPLE_HEAD, personRows(d.people)), ...(d.nextAfter ? [notice('More people exist than are listed; use search to narrow.')] : [])));
    if (section === 'things') return show(() => api({ view: 'things', ...extra }), (d) => view.replaceChildren(table(THING_HEAD, thingRows(d.things)), ...(d.nextAfter ? [notice('More things exist than are listed; use search to narrow.')] : [])));
    if (section === 'audit') return show(() => api({ view: 'audit' }), (d) => view.replaceChildren(timeline(d.events, d.truncated)));
    return state('Enter at least two characters to search.');
  }

  form.addEventListener('submit', (ev) => {
    ev.preventDefault();
    const q = box.value.trim();
    if (q.length < 2) return state('Enter at least two characters to search.');
    show(() => api({ view: 'search', q }), (d) => {
      const out = [];
      if (d.people) out.push(el('h2', { text: 'People' }), table(PEOPLE_HEAD, personRows(d.people)), ...(d.peopleTruncated ? [notice('More people match than are shown; refine the search.')] : []));
      if (d.things) out.push(el('h2', { text: 'Things' }), table(THING_HEAD, thingRows(d.things)), ...(d.thingsTruncated ? [notice('More things match than are shown; refine the search.')] : []));
      view.replaceChildren(...out);
    });
  });
  nav.addEventListener('click', (ev) => { const b = ev.target.closest('button[data-view]'); if (b) go(b.dataset.view); });

  // Sections load for whoever is signed in now and are withdrawn when sign-in changes or ends. A slower, older
  // answer for a previous identity is discarded rather than shown.
  let loadSeq = 0;
  function withdraw(message) {
    can = { people: false, things: false, audit: false, roles: false };
    nav.hidden = true; form.hidden = true; view.replaceChildren(); access.textContent = message;
    for (const b of nav.querySelectorAll('button')) { b.hidden = false; b.removeAttribute('aria-current'); }
  }
  async function load() {
    const seq = ++loadSeq;
    withdraw('Verifying your authority…');
    try {
      const c = await api({ view: 'capabilities' });
      if (seq !== loadSeq) return;
      can = c.can; access.textContent = 'Signed in. Sections shown match your current authority.';
      nav.hidden = false; form.hidden = false;
      for (const b of nav.querySelectorAll('button')) { const v = b.dataset.view; if ((v === 'people' && !can.people) || (v === 'things' && !can.things) || (v === 'audit' && !can.audit) || (v === 'search' && !can.people && !can.things)) b.hidden = true; }
      go('search');
    } catch (e) { if (seq === loadSeq) withdraw(explain(e)); }
  }
  window.addEventListener('foodclub:auth-state', load);
  load();
})();
