// Signs a verified canonical member into the club pages (announcements, events, account, preferences) with the one member session.
// Runs once per sign-in. It never creates an account from a name or unverified email: a conflicting club account answers 409 and waits for staff review.
(() => {
  let attempted = false;
  const status = (text) => { let n = document.getElementById('club-bridge-note'); if (!n) { n = document.createElement('p'); n.id = 'club-bridge-note'; n.setAttribute('role', 'status'); n.className = 'bootstrap-status'; (document.querySelector('main') || document.body).prepend(n); } n.textContent = text; };
  window.addEventListener('foodclub:auth-state', async (e) => {
    if (e.detail?.memberAccessAvailable !== true || attempted) return; attempted = true;
    try {
      const r = await fetch('/api/club-session', { method: 'POST', headers: { Accept: 'application/json' }, credentials: 'same-origin' });
      if (r.ok) {
        const nav = document.querySelector('.sidebar nav'); if (nav && !document.getElementById('club-link')) { const a = document.createElement('a'); a.id = 'club-link'; a.className = 'nav-item'; a.href = '/account'; a.style.textDecoration = 'none'; a.textContent = 'My account & announcements'; nav.appendChild(a); }
        const link = document.getElementById('authlink'); if (link) { link.textContent = 'My account'; link.href = '/account'; }
      } else if (r.status === 409) status('A club account with your details needs a staff check before it can be linked. Your membership is not affected.');
      else if (r.status === 404) status('The club pages are not available yet.');
    } catch { /* the member area keeps working without the club pages */ }
  });
})();
