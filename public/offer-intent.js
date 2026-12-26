// "I'd want this": a no-payment interest signal on each offer. It never commits or pays for anything.
// Guests give a name and phone number first; members tap once. Everything typed is written with textContent only.
(() => {
  const grid = document.getElementById('offer-grid');
  if (!grid) return;
  let shown = [];
  const viewed = new Set();

  const send = async (path, body) => {
    try {
      const r = await fetch(path, { method: 'POST', headers: { 'Content-Type': 'application/json', Accept: 'application/json' }, body: JSON.stringify(body) });
      return { status: r.status, body: await r.json().catch(() => ({})) };
    } catch { return { status: 0, body: {} }; }
  };
  const el = (tag, attrs = {}, text) => {
    const n = document.createElement(tag);
    for (const [k, v] of Object.entries(attrs)) n.setAttribute(k, v);
    if (text !== undefined) n.textContent = text;
    return n;
  };
  const field = (label, attrs) => {
    const wrap = el('label', { class: 'intent-field' });
    wrap.append(el('span', {}, label));
    const input = el('input', attrs);
    wrap.append(input);
    return { wrap, input };
  };
  const SAVE_ERRORS = {
    NAME_REQUIRED: 'Please enter your name.',
    PHONE_INVALID: 'That phone number does not look right.',
    QUANTITY_INVALID: 'Quantity must be more than zero.',
    OFFER_NOT_OPEN: 'This offer is not open for interest right now.',
    OFFER_INTENT_DISABLED_IN_PRODUCTION: 'This feature is not switched on yet.'
  };

  function countViews() {
    if (!document.getElementById('catalog')?.classList.contains('active')) return;
    for (const offer of shown) {
      if (viewed.has(offer.offerId)) continue;
      viewed.add(offer.offerId);
      send('/api/offer-view', { offerId: offer.offerId });
    }
  }
  window.addEventListener('foodclub:offers-rendered', event => { shown = Array.isArray(event.detail) ? event.detail : []; countViews(); });
  document.addEventListener('click', event => { if (event.target.closest?.('[data-view="catalog"],[data-go="catalog"]')) setTimeout(countViews, 0); });

  function openGuestForm(box, offerId) {
    box.querySelector('[data-intent-form]')?.remove();
    const form = el('div', { 'data-intent-form': offerId, class: 'intent-form' });
    const name = field('Your name', { type: 'text', maxlength: '120', autocomplete: 'name' });
    const phone = field('Phone number', { type: 'tel', maxlength: '20', autocomplete: 'tel' });
    const qty = field('How many (optional)', { type: 'number', min: '1', max: '100000' });
    const save = el('button', { type: 'button', class: 'primary small' }, 'Save my answer');
    const message = el('p', { class: 'intent-message', 'aria-live': 'polite' });
    save.disabled = true;
    const refresh = () => { save.disabled = !(name.input.value.trim() && phone.input.value.trim()); };
    name.input.addEventListener('input', refresh);
    phone.input.addEventListener('input', refresh);
    save.addEventListener('click', async () => {
      save.disabled = true;
      const body = { offerId, name: name.input.value.trim(), phone: phone.input.value.trim() };
      if (qty.input.value.trim()) body.quantity = Number(qty.input.value);
      const r = await send('/api/offer-intent', body);
      if (r.status === 200 && r.body.ok === true) { message.textContent = r.body.message || 'Thanks, we have your answer.'; showCodeStep(form, phone.input.value.trim(), message); return; }
      message.textContent = SAVE_ERRORS[r.body.error] || 'We could not save that. Please try again.';
      refresh();
    });
    form.append(name.wrap, phone.wrap, qty.wrap, save, message);
    box.append(form);
    name.input.focus();
  }

  function showCodeStep(form, phone, message) {
    for (const n of [...form.children]) if (n !== message) n.remove();
    const code = field('Code we sent you (optional)', { type: 'text', inputmode: 'numeric', maxlength: '6', autocomplete: 'one-time-code' });
    const verify = el('button', { type: 'button', class: 'secondary small' }, 'Confirm my number');
    verify.addEventListener('click', async () => {
      verify.disabled = true;
      const r = await send('/api/offer-intent-verify', { phone, code: code.input.value.trim() });
      if (r.status === 200 && r.body.verified === true) { message.textContent = 'Thank you. Your number is confirmed.'; code.wrap.remove(); verify.remove(); return; }
      message.textContent = r.status === 429 ? 'Too many tries. Please come back later.' : 'That code did not match.';
      verify.disabled = false;
    });
    form.prepend(code.wrap, verify);
  }

  grid.addEventListener('click', async event => {
    const button = event.target.closest('[data-intent-offer]');
    if (!button) return;
    const offerId = button.dataset.intentOffer, box = button.closest('[data-intent-box]');
    if (!box) return;
    if (window.FoodClubAuth?.memberAccessAvailable === true) {
      button.disabled = true;
      const r = await send('/api/offer-intent', { offerId });
      button.textContent = r.status === 200 && r.body.saved === true ? 'Noted. Thank you' : "I'd want this";
      button.disabled = r.status === 200;
      return;
    }
    openGuestForm(box, offerId);
  });
})();
