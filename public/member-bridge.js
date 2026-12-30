// Shows the state of the member's account pages (announcements, events, account) on the offers page.
// It does not open the club session: member-auth.js owns that single, awaited request (POST /api/club-session) and reports the outcome in the
// foodclub:auth-state event as detail.clubSession (none | pending | ok | review | restricted | denied | unavailable | unmounted).
// "My account" is shown only when that outcome is "ok"; every other outcome says what happened instead of looking signed in.
(() => {
  const NOTES = {
    review: 'A club account with your details needs a staff check before it can be linked. Your membership is not affected.',
    restricted: 'Your account pages open once your membership is active.',
    denied: 'Your club account is disabled. Contact support.',
    unavailable: 'We could not open your account pages. Your member session is fine.',
    unmounted: 'The account pages are not available yet.',
  };
  const note = (text) => {
    let n = document.getElementById('club-bridge-note');
    if (!text) { n?.remove(); return; }
    if (!n) { n = document.createElement('p'); n.id = 'club-bridge-note'; n.setAttribute('role', 'status'); n.className = 'bootstrap-status'; (document.querySelector('main') || document.body).prepend(n); }
    n.textContent = text;
    if (document.body.dataset.clubSession === 'unavailable') {
      let b = document.getElementById('club-bridge-retry');
      if (!b) { b = document.createElement('button'); b.id = 'club-bridge-retry'; b.type = 'button'; b.className = 'secondary'; b.textContent = 'Try again'; b.onclick = () => window.FoodClubAuth?.retryClub?.(); n.after(b); }
    } else document.getElementById('club-bridge-retry')?.remove();
  };
  const setLink = (signedIn) => {
    const link = document.getElementById('authlink');
    if (link) { link.textContent = signedIn ? 'My account' : 'Member sign in'; link.href = signedIn ? '/account' : '/signin'; }
    const nav = document.querySelector('.sidebar nav'), existing = document.getElementById('club-link');
    if (signedIn && nav && !existing) { const a = document.createElement('a'); a.id = 'club-link'; a.className = 'nav-item'; a.href = '/account'; a.style.textDecoration = 'none'; a.textContent = 'My account & announcements'; nav.appendChild(a); }
    if (!signedIn && existing) existing.remove();
  };
  window.addEventListener('foodclub:auth-state', (e) => {
    const state = e.detail?.clubSession || 'none';
    setLink(state === 'ok' || e.detail?.clubSignedIn === true); note(NOTES[state] || '');   // clubSignedIn: the browser's club cookie signs someone in even though this page holds no member credential (another tab's account)
  });
})();
