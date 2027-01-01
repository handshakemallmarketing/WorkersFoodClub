// One site header for every public, member and employee page. Pages built with public/site.css already carry it (data-site-nav present);
// older application pages get it injected, with its own scoped style, so navigation and the signed-in state read the same everywhere.
(() => {
  if (document.getElementById('wfc-site-header')) return wire();
  const style = document.createElement('style');
  style.textContent = '#wfc-site-header{box-sizing:border-box;width:100%;flex:0 0 100%;display:flex;flex-wrap:wrap;justify-content:space-between;align-items:center;gap:.75rem 1.5rem;padding:.9rem 5vw;background:#faf5ec;color:#1f1a17;border-bottom:2px solid #1f1a17;font-family:system-ui,sans-serif;position:relative;z-index:5}#wfc-site-header a{color:inherit;text-decoration:none}#wfc-site-header .logo{font-weight:800;letter-spacing:.04em;text-transform:uppercase}#wfc-site-header .logo span{color:#d9481c}#wfc-site-header nav{display:flex;flex-wrap:wrap;gap:.25rem 1.25rem}#wfc-site-header nav a{font-weight:600;font-size:.95rem;white-space:nowrap}#wfc-site-header nav a:hover,#wfc-site-header nav a[aria-current]{color:#d9481c}';
  document.head.appendChild(style);
  const host = document.createElement('div'); host.innerHTML = '<header id="wfc-site-header" class="wfc-site"><a class="logo" href="/">Workers <span>Food</span> Club</a><nav aria-label="Main"><a href="/about#how">How it works</a><a href="/about#faq">FAQ</a><a class="pl" href="/prices">Price list</a><a href="/app">Offers</a><a href="/join">Join</a><a href="/employee">Employee</a><a id="authlink" href="/signin">Member sign in</a></nav></header>';
  // Some application pages lay their body out as a flex row; the header must sit above the page, not beside it.
  if (getComputedStyle(document.body).display === 'flex') document.body.style.flexWrap = 'wrap';
  document.body.insertBefore(host.firstElementChild, document.body.firstChild);
  wire();
  function wire() {
    const here = location.pathname;
    for (const a of document.querySelectorAll('#wfc-site-header nav a')) { const p = new URL(a.href, location.origin).pathname; if (!a.hash && p === here) a.setAttribute('aria-current', 'page'); }
    // Signed-in state: the club session cookie is the one browser-visible session (a canonical member gets it through /api/club-session, see member-bridge.js).
    // On /app the member-auth generation guard and member-bridge event own this link. A second cookie lookup could paint a stale signed-in state after logout.
    if (window.FoodClubAuth) return;
    fetch('/api/me', { credentials: 'same-origin', cache: 'no-store' }).then((r) => (r.ok ? r.json() : null)).then((j) => {
      const link = document.getElementById('authlink');
      if (j && j.user && link) { link.textContent = 'My account'; link.href = '/account'; }
    }).catch(() => {});
  }
})();
