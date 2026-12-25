/* ============================================================
   ADMIN CONSOLE (admin only, user's call 20-Nov-2026). The admin gets this
   instead of the report Menu: a sidebar with Overview, Users, Sign-ins and the
   data uploads, no report pages. Users, the uploads and Missing Pictures are
   the existing panels (auth.js, po-upload.js, option-upload.js, app.js),
   moved into the console's main area rather than popped up over the app.
   Loaded before auth.js, which calls showAdminConsole() on sign-in.
   ============================================================ */
const ADMIN_ICON = {
  overview: '<rect x="3" y="3" width="7" height="9" rx="1.5"/><rect x="14" y="3" width="7" height="5" rx="1.5"/><rect x="14" y="12" width="7" height="9" rx="1.5"/><rect x="3" y="16" width="7" height="5" rx="1.5"/>',
  users: '<circle cx="9" cy="8" r="3.5"/><path d="M2.5 20c.6-3.6 3.3-5.5 6.5-5.5s5.9 1.9 6.5 5.5"/><path d="M16 4.6a3.5 3.5 0 0 1 0 6.8M18.5 14.8c1.7.8 2.8 2.5 3 5.2"/>',
  signins: '<path d="M12 21s-7-6.2-7-11.5a7 7 0 0 1 14 0C19 14.8 12 21 12 21z"/><circle cx="12" cy="9.5" r="2.5"/>',
  po: '<path d="M12 15V4M7.5 8.5 12 4l4.5 4.5"/><path d="M4 14v4.5A1.5 1.5 0 0 0 5.5 20h13a1.5 1.5 0 0 0 1.5-1.5V14"/>',
  cdgsp: '<circle cx="12" cy="12" r="8.5"/><circle cx="12" cy="12" r="4.5"/><circle cx="12" cy="12" r="1"/>',
  pics: '<rect x="3" y="4.5" width="18" height="15" rx="2"/><circle cx="8.5" cy="10" r="1.8"/><path d="m21 16-5-5-9 8.5"/>',
  logout: '<path d="M15 4h3.5A1.5 1.5 0 0 1 20 5.5v13a1.5 1.5 0 0 1-1.5 1.5H15"/><path d="M10 16.5 14.5 12 10 7.5M14.5 12H4"/>',
  ranges: '<path d="M3.5 12.2V5A1.5 1.5 0 0 1 5 3.5h7.2L20.5 12 12 20.5z"/><circle cx="8" cy="8" r="1.4"/>',
  refresh: '<path d="M20 11a8 8 0 1 0-2.3 5.7"/><path d="M20 4.5V11h-6.5"/>',
  changes: '<path d="M4 6.5h9M4 12h9M4 17.5h6"/><path d="M18 4v6M15 7h6M15 17.5h6"/>',
  activity: '<path d="M4 5h16M4 10h16M4 15h10M4 20h7"/><circle cx="18.5" cy="18.5" r="3"/><path d="M18.5 17v1.6l1 .9"/>',
  ledger: '<path d="M5 4h11l3 3v13H5z"/><path d="M8 10h8M8 13.5h8M8 17h5"/>',
  pageacc: '<rect x="4" y="10.5" width="16" height="10" rx="2"/><path d="M8 10.5V7.5a4 4 0 0 1 8 0v3"/><circle cx="12" cy="15.5" r="1.4"/>',
};
const admIcon = k => '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' + ADMIN_ICON[k] + '</svg>';
// k: section; panel/open: an existing panel shown in the main area
const ADMIN_SECTIONS = [
  { k: 'overview', label: 'Overview', group: '', title: 'Overview', sub: 'People, sign-ins and data, at a glance' },
  { k: 'users', label: 'Users', group: 'People', title: 'Users', sub: 'Who can sign in, what each person sees, passwords', panel: 'accessOverlay', open: 'openAccessScreen' },
  { k: 'pageacc', label: 'Page Access', group: 'People', title: 'Page Access', sub: 'Per person: which sheets, and which tables and dashboards in them, they can see' },
  { k: 'activity', label: 'Activity Log', group: 'People', title: 'Activity Log', sub: 'Who changed what and when: users, Page Access, uploads and admin sign-ins, with the old and new values' },
  { k: 'signins', label: 'Sign-ins', group: 'People', title: 'Sign-ins', sub: 'Everyone’s last sign-in, and the history of every attempt' },
  { k: 'po', label: 'PO Data', group: 'Data', title: 'Upload PO Data', sub: 'PO Data from IT and Logistics Status from logistics, each when it comes', panel: 'poUpOverlay', open: 'openPoUpload', needsData: true },
  { k: 'cdgsp', label: 'Option CDGSP', group: 'Data', title: 'Upload Option CDGSP', sub: 'Benchmark options per PUDA, for the Option Count page', panel: 'poUpOverlay', open: 'openOptUpload', needsData: true },
  { k: 'ranges', label: 'Range Names', group: 'Data', title: 'Range Names', sub: 'Add or remove many names at once in the Range Name Checker’s register' },
  { k: 'refresh', label: 'Refresh Data', group: 'Data', title: 'Refresh data now', sub: 'Bring in a corrected workbook or logistics file from SharePoint outside the automatic windows' },
  { k: 'changes', label: 'Data Changes', group: 'Data', title: 'Data Changes', sub: 'What each data refresh added to and removed from the app: items and pictures' },
  { k: 'ledger', label: 'Stock Ledger', group: 'Data', title: 'Stock Ledger', sub: 'Every item × every stock location, raw and as counted in SOH: the one source all stock figures come from' },
  { k: 'pics', label: 'Missing Pictures', group: 'Data', title: 'Missing Pictures', sub: 'Items with no product picture yet; the list empties as pictures are added', panel: 'picsOverlay', open: 'openMissingPics', needsData: true },
];   // OC Home has every section too (14-Dec-2026): its uploads (?biz=oc) and change log (oc/refresh-log.json) are its own
const ADMIN_PANELS = ['accessOverlay', 'poUpOverlay', 'picsOverlay'];
let adminSection = 'overview', adminState = null, adminLoading = null, adminSigninFilter = 'all';
const admEsc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const admN = v => Number(v || 0).toLocaleString('en-US', { maximumFractionDigits: 0 });
const admRoleName = r => r === 'ceo' ? 'CEO' : r === 'manager' ? 'Manager' : r === 'admin' ? 'Admin' : 'Buyer';
const admRole = e => e.title ? e.title + ' · ' + admRoleName(e.role) + ' access' : admRoleName(e.role);
const admDataLoaded = () => typeof ITEMS !== 'undefined' && typeof STOCK_AS_OF !== 'undefined' && typeof SALES_AS_OF !== 'undefined';   // SALES_AS_OF: sales-info.js loads after data.js
// "5 min ago", "3 h ago", "2 days ago"
function admAgo(t){
  const s = (Date.now() - new Date(t).getTime()) / 1000;
  if(!isFinite(s)) return '';
  if(s < 90) return 'just now';
  if(s < 3600) return Math.round(s / 60) + ' min ago';
  if(s < 86400) return Math.round(s / 3600) + ' h ago';
  const d = Math.round(s / 86400);
  return d === 1 ? 'yesterday' : d < 60 ? d + ' days ago' : Math.round(d / 30) + ' months ago';
}
// whole days between a YYYY-MM-DD and today
const admDaysOld = iso => iso ? Math.max(0, Math.floor((Date.now() - new Date(iso + 'T00:00:00').getTime()) / 864e5)) : null;
const admDate = iso => iso ? new Date(iso.length > 10 ? iso : iso + 'T00:00:00').toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' }) : '';
const admWhen = t => t ? new Date(t).toLocaleString('en-GB', { day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' }) : '';

// The spreadsheet reader/writer, fetched the first time it is needed (this console and both upload screens)
const loadXlsx = () => typeof XLSX !== 'undefined' ? Promise.resolve() : new Promise((ok, no) => { const s = document.createElement('script'); s.src = 'js/vendor/xlsx.full.min.js'; s.onload = ok; s.onerror = () => no(new Error('Could not load the spreadsheet reader')); document.head.appendChild(s); });

/* One admin, two businesses (user, 11-Dec-2026): BIZ_NAME, pickBiz() and switchBiz() are in auth.js
   (Javaid gets the same choice); the console shows only the picked business's people. */
// a sign-in, alert or log entry about this ID belongs to the business on screen (the admin's
// own and IDs nobody has show in both)
function admMine(id, access){
  const k = String(id || '').toUpperCase();
  if(!k || k === 'ADMIN') return true;
  const p = accessPeople(access || (adminState && adminState.access) || {}, true).find(e => e.id.toUpperCase() === k);
  return !p || p.biz === 'both' || (p.biz || '2xl') === BIZ;
}

function buildAdminConsole(){
  if(document.getElementById('adminConsole')) return;
  let groups = '', last = null;
  ADMIN_SECTIONS.forEach(s => {
    if(s.group !== last){ groups += (s.group ? '<p class="adm-nav-group">' + s.group + '</p>' : ''); last = s.group; }
    groups += '<button type="button" class="adm-nav-btn" data-k="' + s.k + '">' + admIcon(s.k) + '<span>' + s.label + '</span><em class="adm-badge" data-badge="' + s.k + '"></em></button>';
  });
  const el = document.createElement('div');
  el.id = 'adminConsole'; el.className = 'adm'; el.hidden = true;
  el.innerHTML =
    '<aside class="adm-side"><div class="adm-brand"><span class="adm-dot"></span><div><b>Inventory Intelligence</b><small>Admin · ' + BIZ_NAME[BIZ] + '</small></div></div>' +
      '<nav class="adm-nav" aria-label="Admin">' + groups + '</nav>' +
      '<div class="adm-biz" role="radiogroup" aria-label="Business"><span class="adm-biz-thumb' + (IS_OC ? ' oc' : '') + '"></span>' +
        ['2xl', 'oc'].map(b => '<button type="button" role="radio" data-b="' + b + '" aria-checked="' + (b === BIZ) + '"' + (b === BIZ ? ' class="on"' : '') + '>' + BIZ_NAME[b] + '</button>').join('') + '</div>' +
      '<div class="adm-me"><span class="adm-avatar">A</span><div class="adm-me-t"><b>Admin</b><small id="admMeSub">Signed in</small></div>' +
        '<button type="button" class="adm-icon-btn" id="admLogout" title="Log out" aria-label="Log out">' + admIcon('logout') + '</button></div></aside>' +
    '<div class="adm-main"><header class="adm-head"><div><h1 id="admTitle"></h1><p id="admSub"></p></div>' +
      '<div class="adm-head-r"><span class="adm-today" id="admToday"></span><button type="button" class="adm-btn ghost" id="admRefresh">' + admIcon('refresh') + 'Refresh</button></div></header>' +
      '<div class="adm-body"><section id="admPage"></section><section id="admHost" class="adm-host"></section></div></div>';
  document.body.appendChild(el);
  el.querySelectorAll('.adm-nav-btn').forEach(b => b.addEventListener('click', () => adminGo(b.dataset.k)));
  el.querySelectorAll('.adm-biz button').forEach(b => b.onclick = () => {
    if(b.dataset.b === BIZ) return;
    el.querySelectorAll('.adm-biz button').forEach(x => { x.classList.toggle('on', x === b); x.setAttribute('aria-checked', x === b); });
    el.querySelector('.adm-biz-thumb').classList.toggle('oc', b.dataset.b === 'oc');   // the pill slides across, then the screen fades
    setTimeout(() => switchBiz(b.dataset.b), 160);
  });
  el.querySelector('#admLogout').onclick = () => { const b = document.getElementById('logoutBtn'); if(b) b.click(); else location.reload(); };
  el.querySelector('#admRefresh').onclick = () => { adminState = null; admActData = null; admRn = null; adminGo(adminSection); };
  // links inside the pages: data-go="section"
  el.querySelector('#admPage').addEventListener('click', e => { const g = e.target.closest('[data-go]'); if(g){ admPreset(g.dataset.pre, g.dataset.q); adminGo(g.dataset.go); } });
  new MutationObserver(() => adminA11y(el)).observe(el, { childList: true, subtree: true });
}
function showAdminConsole(){
  buildAdminConsole();
  const pr = document.getElementById('primaryOverlay');
  if(pr) pr.hidden = true;
  document.getElementById('adminConsole').hidden = false;
  document.body.classList.add('adm-on');
  document.getElementById('admToday').textContent = new Date().toLocaleDateString('en-GB', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });
  let k = 'overview';
  try { k = sessionStorage.getItem('adminSection') || k; } catch(e){}
  adminGo(ADMIN_SECTIONS.some(s => s.k === k) ? k : 'overview');
}
// Server figures: people + switches + last sign-ins, outside-UAE alerts, PO and CDGSP upload status
// Overview links that open a page with its filters already set
function admPreset(pre, q){
  if(!pre) return;
  const sin = (o) => { adminSigninView = 'history'; admSinData = null; admSinF = Object.assign({ q: '', res: '', where: '', from: '', to: '', sort: 'at', dir: -1, page: 0 }, o); };
  if(pre === 'sin-fail') sin({ res: 'fail', q: q || '' });
  else if(pre === 'sin-away') sin({ where: 'away', q: q || '' });
  else if(pre === 'sin-never'){ adminSigninView = 'people'; adminSigninFilter = 'never'; }
  else if(pre === 'users-off') openAccessScreen.f = { q: '', role: '', access: 'off', sort: 'name', dir: 1 };
  else if(pre === 'pics-high') picsF = { q: '', cpc: new Set(['A', 'C', 'K']), stock: true, sort: 'pri', dir: 1 };
}
function adminLoad(){
  if(adminState) return Promise.resolve(adminState);
  if(adminLoading) return adminLoading;
  const get = url => fetch(url, { cache: 'no-store' }).then(r => r.json()).catch(() => null);
  adminLoading = Promise.all([get(ACCESS_URL), get(ACCESS_URL + '?alerts=0'), get('po-upload.php' + (IS_OC ? '?biz=oc' : '')), get('option-upload.php' + (IS_OC ? '?biz=oc' : '')),   // po-upload.js loads after this can run
    get(ACCESS_URL + '?refresh=1'), get('refresh-status.json?t=' + Date.now()),
    get(ACCESS_URL + '?signins=500&token=' + encodeURIComponent(getAdminPass()))])
    .then(([access, alerts, po, opt, req, rs, sins]) => { adminLoading = null;
      const mine = e => admMine(e.id, access || {});
      adminState = { access, alerts: ((alerts && alerts.alerts) || []).filter(mine), po, opt, req, rs: rs || {}, sins: sins && sins.signins && sins.signins.filter(mine) }; return adminState; });
  return adminLoading;
}
function adminGo(k){
  const S = ADMIN_SECTIONS.find(s => s.k === k) || ADMIN_SECTIONS[0];
  adminSection = S.k;
  try { sessionStorage.setItem('adminSection', S.k); } catch(e){}
  document.querySelectorAll('#adminConsole .adm-nav-btn').forEach(b => { b.classList.toggle('on', b.dataset.k === S.k); b.setAttribute('aria-current', b.dataset.k === S.k ? 'page' : 'false'); });
  document.getElementById('admTitle').textContent = S.title;
  document.getElementById('admSub').textContent = S.sub;
  const page = document.getElementById('admPage'), host = document.getElementById('admHost');
  // an embedded panel: the existing one, moved here and opened; the others put away
  ADMIN_PANELS.forEach(id => { const p = document.getElementById(id); if(p && S.panel !== id) p.hidden = true; });
  if(S.panel){
    page.innerHTML = '';
    delete host.dataset.k;
    // the panels' scripts and the item data load after the console first shows
    if(typeof window[S.open] !== 'function' || (S.needsData && !admDataLoaded())){ page.innerHTML = '<div class="adm-card adm-wait">Loading the item data…</div>'; return; }
    host.appendChild(document.getElementById(S.panel));
    host.dataset.k = S.k;
    window[S.open]();
    return;
  }
  delete host.dataset.k;
  page.innerHTML = '<div class="adm-card adm-wait">Loading…</div>';
  if(S.k === 'refresh'){ adminRefreshPage(); return; }
  if(S.k === 'ranges'){ if(typeof rnLoad === 'function') adminRangesPage(); return; }   // range-names.js loads after the console first shows
  if(S.k === 'ledger'){ adminLedgerPage(); return; }
  if(S.k === 'activity'){ adminActivityPage(); return; }
  if(S.k === 'pageacc'){ adminLoad().then(st => { if(adminSection === 'pageacc') adminPageAccess(st); }); return; }
  if(S.k === 'changes'){
    fetch((IS_OC ? 'oc/' : '') + 'refresh-log.json?t=' + Date.now(), { cache: 'no-store' }).then(r => r.ok ? r.json() : []).catch(() => null)
      .then(log => { if(adminSection === 'changes') adminChangesPage(log); });
    return;
  }
  adminLoad().then(st => { if(adminSection !== S.k) return adminBadges(st); if(S.k === 'signins') adminSigninsPage(st); else page.innerHTML = adminOverviewHtml(st); adminBadges(st); });
}
// The data scripts load after the console shows: redraw what depends on them
function adminDataReady(){
  if(!document.getElementById('adminConsole') || document.getElementById('adminConsole').hidden) return;
  const S = ADMIN_SECTIONS.find(s => s.k === adminSection);
  if(adminSection === 'overview' || adminSection === 'pageacc' || adminSection === 'ledger' || adminSection === 'ranges' || (S && S.panel && !document.getElementById('admHost').dataset.k)) adminGo(adminSection);
}
window.addEventListener('load', adminDataReady);
// Phase 3 (27-Nov-2026), on whatever a page draws: an error box gets "Try again"; sortable headings
// can be reached with Tab and sorted with Enter or Space; buttons showing only a symbol get a name.
function adminA11y(root){
  root.querySelectorAll('.adm-alert:not([data-r])').forEach(a => { a.dataset.r = '1';
    const b = document.createElement('button'); b.type = 'button'; b.className = 'adm-btn ghost sm adm-retry'; b.textContent = 'Try again';
    b.onclick = () => { adminState = null; admActData = null; admSinData = null; adminGo(adminSection); }; a.appendChild(b); });
  root.querySelectorAll('th.adm-sort:not([tabindex]), th.pics-sort:not([tabindex]), .access-table th[data-sort]:not([tabindex])').forEach(h => { h.tabIndex = 0; h.setAttribute('role', 'button'); });
  root.querySelectorAll('button:not([aria-label])').forEach(b => { if(!/[A-Za-z0-9]/.test(b.textContent) && b.title) b.setAttribute('aria-label', b.title); });
}
document.addEventListener('keydown', e => {
  if((e.key === 'Enter' || e.key === ' ') && e.target.matches && e.target.matches('#adminConsole th[tabindex]')){ e.preventDefault(); e.target.click(); }
});
function adminPeople(st){
  const A = st.access || {}, last = A.last || {}, blocked = (A.blocked || []).map(String);
  return accessPeople(A).map(e => { const id = e.id.toUpperCase(); return Object.assign({}, e, { key: id, last: last[id] || null, on: !blocked.includes(id) }); });
}
function adminBadges(st){
  const set = (k, v, tone) => { const b = document.querySelector('#adminConsole [data-badge="' + k + '"]'); if(b){ b.textContent = v || ''; b.className = 'adm-badge' + (tone ? ' ' + tone : ''); } };
  if(st.access) set('users', String(adminPeople(st).length));
  const away = st.alerts.filter(a => Date.now() - new Date(a.t) < 30 * 864e5).length;
  set('signins', away ? String(away) : '', 'bad');
  if(typeof IMG_VER !== 'undefined' && admDataLoaded()) set('pics', admN(ITEMS.filter(i => !IMG_VER[i['Item Code']]).length));
  set('cdgsp', st.opt && !st.opt.live ? '!' : '', 'bad');
}

/* ---------- Overview ---------- */
function adminOverviewHtml(st){
  const offline = !st.access;
  const P = offline ? [] : adminPeople(st), on = P.filter(p => p.on);
  const week = P.filter(p => p.last && Date.now() - new Date(p.last.t) < 7 * 864e5), today = P.filter(p => p.last && new Date(p.last.t).toDateString() === new Date().toDateString());
  const away30 = st.alerts.filter(a => Date.now() - new Date(a.t) < 30 * 864e5);
  const roles = ['buyer', 'manager', 'ceo'].map(r => [r, P.filter(p => p.role === r).length]).filter(x => x[1]);
  const data = admDataLoaded(), missing = data && typeof IMG_VER !== 'undefined' ? ITEMS.filter(i => !IMG_VER[i['Item Code']]) : null;
  const pct = missing ? Math.round((1 - missing.length / ITEMS.length) * 100) : null;
  const kpi = (label, value, foot, tone, go) => '<button type="button" class="adm-kpi' + (tone ? ' ' + tone : '') + '"' + (go ? ' data-go="' + go + '"' : '') + '><span class="adm-kpi-k">' + label + '</span><b class="adm-kpi-v">' + value + '</b><span class="adm-kpi-f">' + foot + '</span></button>';
  const kpis = '<div class="adm-kpis">' +
    kpi('People with access', offline ? '—' : admN(on.length) + '<small> / ' + admN(P.length) + '</small>', offline ? 'Server not reached' : (P.length - on.length ? admN(P.length - on.length) + ' switched off · ' : '') + roles.map(([r, n]) => n + ' ' + admRoleName(r) + (n > 1 && r !== 'ceo' ? 's' : '')).join(' · '), '', 'users') +
    kpi('Signed in this week', offline ? '—' : admN(week.length), offline ? '' : today.length + ' today · ' + P.filter(p => !p.last).length + ' never signed in', '', 'signins') +
    kpi('Sign-ins outside the UAE', offline ? '—' : admN(away30.length), away30.length ? 'Last 30 days · latest ' + admEsc(away30[away30.length - 1].name || away30[away30.length - 1].id) + ', ' + admAgo(away30[away30.length - 1].t) : 'None in the last 30 days', away30.length ? 'bad' : 'good', 'signins') +
    kpi('Items with a picture', pct == null ? '—' : pct + '%', missing ? admN(missing.length) + ' of ' + admN(ITEMS.length) + ' items still need one' : 'Loading the item data…', '', 'pics') + '</div>';
  // Data status: how old each feed is
  const tone = (days, okUpTo, warnUpTo) => days == null ? 'off' : days <= okUpTo ? 'good' : days <= warnUpTo ? 'warn' : 'bad';
  const ageText = days => days == null ? '' : days === 0 ? 'today' : days === 1 ? '1 day old' : days + ' days old';
  const FRESH = { good: 'Up to date', warn: 'Getting old', bad: 'Out of date', off: 'Unknown' };
  const row = (name, detail, t, age, go, label) => '<div class="adm-feed"><i class="adm-dot-s ' + t + '"></i><div class="adm-feed-t"><b>' + name + '</b><small>' + detail + '</small></div><span class="adm-feed-age ' + t + '"><span class="adm-pill ' + t + '">' + (label || FRESH[t]) + '</span>' + (age ? '<small>' + age + '</small>' : '') + '</span>' +
    (go ? '<button type="button" class="adm-btn sm" data-go="' + go + '">' + (go === 'po' || go === 'cdgsp' ? 'Upload' : 'Open') + '</button>' : '<span></span>') + '</div>';
  const po = st.po || {}, opt = st.opt || {};
  const dStock = data ? admDaysOld(STOCK_AS_OF) : null, dSales = data ? admDaysOld(SALES_AS_OF) : null;
  // PO Data and Logistics come in with the automatic import (IT's workbook + the PO Logistic
  // Status file on SharePoint) or by hand from Upload PO Data: show whichever is newer.
  const autoPo = typeof DATA_AS_OF !== 'undefined' && (!po.po || DATA_AS_OF > po.po.asOf) ? DATA_AS_OF : null;
  const autoLog = typeof LOGISTICS_AS_OF !== 'undefined' && LOGISTICS_AS_OF && (!po.log || new Date(LOGISTICS_AS_OF) > new Date(po.log.at)) ? LOGISTICS_AS_OF : null;
  const localDay = t => { const d = new Date(t); return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0'); };
  const dPo = autoPo ? admDaysOld(autoPo) : po.po ? admDaysOld(po.po.asOf) : null;
  const dLog = autoLog ? admDaysOld(localDay(autoLog)) : po.log ? admDaysOld(localDay(po.log.at)) : null;
  const poText = autoPo ? 'PO Data sheet of IT’s workbook · file date ' + admDate(autoPo) + ' · automatic import'
    : po.po ? admEsc(po.po.name) + ' · file date ' + admDate(po.po.asOf) + ' · uploaded ' + admWhen(po.po.at) : st.po ? 'Not uploaded here yet' : 'Server not reached';
  const logText = autoLog ? 'PO Logistic Status on SharePoint · saved by logistics ' + admWhen(autoLog) + ' · automatic import'
    : po.log ? admEsc(po.log.name) + ' · uploaded ' + admWhen(po.log.at) : st.po ? 'Not uploaded here yet' : 'Server not reached';
  const feeds = '<div class="adm-card"><div class="adm-card-h"><h3>Data status</h3><span>what the app is running on</span></div>' +
    row('Stock', data ? 'Stock as of ' + admDate(STOCK_AS_OF) + ' · OneDrive import · expected every morning' : 'Loading…', tone(dStock, 1, 3), ageText(dStock)) +
    row('Sales', data ? 'Sales to ' + admDate(SALES_AS_OF) + ' · ' + admN(ITEMS.length) + ' items · normally runs to yesterday' : 'Loading…', tone(dSales, 2, 4), ageText(dSales)) +
    row('PO Data (IT)', poText + ' · expected weekly at least', dPo != null ? tone(dPo, 3, 7) : 'off', ageText(dPo), 'po') +
    row('Logistics Status', logText + ' · expected every week or two', dLog != null ? tone(dLog, 7, 14) : 'off', ageText(dLog), 'po') +
    (IS_OC ? row('Option CDGSP', typeof CDGSP !== 'undefined' && CDGSP.length ? 'OC Home-CDGSP on OneDrive · ' + admN(CDGSP.length) + ' PUDAs · automatic import' + (opt.live ? ' · last upload here ' + admEsc(opt.live.name) + ', ' + admWhen(opt.live.at) : '') : 'Not in the OneDrive folder: Option Count has no benchmark', typeof CDGSP !== 'undefined' && CDGSP.length ? 'good' : 'bad', '', 'cdgsp', typeof CDGSP !== 'undefined' && CDGSP.length ? 'In place' : 'Missing') :
    row('Option CDGSP', opt.live ? admEsc(opt.live.name) + ' · ' + admN(opt.live.rows) + ' PUDAs · uploaded ' + admWhen(opt.live.at) : st.opt ? 'Not uploaded yet: Option Count has no benchmark' : 'Server not reached', opt.live ? 'good' : st.opt ? 'bad' : 'off', '', 'cdgsp', opt.live ? 'In place' : st.opt ? 'Missing' : '')) +
    (() => { const rs = st.rs || {}, seen = [st.req && st.req.pc, rs.pc].filter(Boolean).sort().pop(), on = seen && Date.now() - Date.parse(seen) < 20 * 6e4, last = rs.last;
      const t = !st.req ? 'off' : on && (!last || last.ok) ? 'good' : 'bad';
      return row('Refresh server', (seen ? (on ? 'Online · ' : 'Offline · ') + 'last checked in ' + admWhen(seen) : 'Not seen yet') + (last ? ' · last refresh ' + (last.ok ? 'OK' : 'FAILED') + ' ' + admAgo(last.at) : ''), t, seen ? admAgo(seen) : '', 'refresh',
        !st.req ? '' : !on ? 'Offline' : last && !last.ok ? 'Last run failed' : 'Working'); })() +
    row('Product pictures', typeof IMG_VER !== 'undefined' ? admN(Object.keys(IMG_VER).length) + ' pictures on the server' +
      (missing ? ' · ' + admN(ITEMS.length - missing.length) + ' match current items · ' + admN(Object.keys(IMG_VER).length - ITEMS.length + missing.length) + ' for items no longer in the list' : '') : 'Loading…', 'good', '', 'pics', 'In place') + '</div>';
  // Recent sign-ins
  const recent = P.filter(p => p.last).sort((a, b) => new Date(b.last.t) - new Date(a.last.t)).slice(0, 7);
  const person = p => '<div class="adm-person"><span class="adm-av">' + admEsc((p.name || p.id).trim().charAt(0).toUpperCase()) + '</span><div class="adm-person-t"><b>' + admEsc(p.name || p.id) + '</b><small>' + admEsc(admRole(p)) + ' · ' + admEsc(placeText(p.last)) + '</small></div>' +
    '<span class="adm-person-w' + (p.last.country && p.last.country !== 'AE' ? ' bad' : '') + '" title="' + admEsc(admWhen(p.last.t)) + '">' + admAgo(p.last.t) + '</span></div>';
  const signins = '<div class="adm-card"><div class="adm-card-h"><h3>Latest sign-ins</h3><button type="button" class="adm-link" data-go="signins">See everyone →</button></div>' +
    (offline ? '<p class="adm-empty">Can’t reach the server. Sign-ins only show on the live site.</p>' : recent.length ? recent.map(person).join('') : '<p class="adm-empty">No sign-ins recorded yet.</p>') + '</div>';
  // Needs attention: one line each, with where to fix it
  const todo = [];
  if(dStock != null && dStock > 1) todo.push([dStock > 3 ? 'bad' : 'warn', 'Stock data is ' + ageText(dStock), 'Stock as of ' + admDate(STOCK_AS_OF) + '. Every page shows old stock until the refresh brings new data', 'refresh', '', 'See the refresh']);
  if(dSales != null && dSales > 2) todo.push([dSales > 4 ? 'bad' : 'warn', 'Sales data is ' + ageText(dSales), 'Sales run to ' + admDate(SALES_AS_OF) + '. Sales Dashboard and sell-through figures are behind', 'refresh', '', 'See the refresh']);
  { const rs = st.rs || {}, seen = [st.req && st.req.pc, rs.pc].filter(Boolean).sort().pop();
    if(st.req && seen && Date.now() - Date.parse(seen) > 20 * 6e4) todo.push(['bad', 'The refresh server has stopped checking in', 'Last checked in ' + admWhen(seen) + '. No refreshes happen until it checks in again', 'refresh']);
    if(rs.last && !rs.last.ok) todo.push(['bad', 'The last data refresh failed', admEsc(rs.last.msg || '') + ' (' + admAgo(rs.last.at) + ')', 'refresh']); }
  if(dPo != null && dPo > 7) todo.push(['warn', 'The PO file is ' + ageText(dPo), 'IT’s workbook hasn’t brought new PO data; check with IT, or upload it by hand', 'po']);
  if(dLog != null && dLog > 7) todo.push(['warn', 'Logistics Status is ' + ageText(dLog), 'Logistics haven’t saved a new PO Logistic Status on SharePoint; ask them, or upload it by hand', 'po']);
  if(!IS_OC && st.opt && !opt.live) todo.push(['bad', 'Option CDGSP not uploaded', 'Option Count shows no benchmark until it is', 'cdgsp']);
  away30.slice(-3).reverse().forEach(a => todo.push(['bad', admEsc(a.name || a.id) + ' signed in from ' + admEsc(placeText(a)), admWhen(a.t) + ' (' + admAgo(a.t) + '). If it wasn’t them, switch their sign-in off on Users', 'signins', 'sin-away', 'See their sign-ins', a.id]));
  // failed sign-ins in the last 24 hours (sign-in history): 3+ for one ID is urgent
  if(st.sins){
    const fails = st.sins.filter(e => !e.ok && Date.now() - Date.parse(e.at) < 864e5), by = {};
    fails.forEach(e => { const k = String(e.id).toUpperCase(); (by[k] = by[k] || []).push(e); });
    const name = k => { const p = P.find(x => String(x.id).toUpperCase() === k); return p ? p.name || p.id : k; };
    Object.entries(by).filter(([, l]) => l.length >= 3).forEach(([k, l]) => todo.push(['bad', l.length + ' failed sign-ins for ' + admEsc(name(k)), 'Last ' + admAgo(l[0].at) + ' from ' + admEsc(placeText(l[0])) + ' (' + admEsc(l[0].ip || '') + '). Someone may be guessing the password', 'signins', 'sin-fail', 'See the attempts', k]));
    const rest = fails.filter(e => by[String(e.id).toUpperCase()].length < 3);
    if(rest.length) todo.push(['off', rest.length + ' failed sign-in' + (rest.length > 1 ? 's' : '') + ' in the last 24 hours', 'Usually a mistyped password: ' + [...new Set(rest.map(e => admEsc(name(String(e.id).toUpperCase()))))].slice(0, 4).join(', '), 'signins', 'sin-fail', 'See them']);
  }
  const off = P.filter(p => !p.on);
  if(off.length) todo.push(['off', admN(off.length) + ' ' + (off.length === 1 ? 'person is' : 'people are') + ' switched off', off.slice(0, 4).map(p => admEsc(p.name || p.id)).join(', ') + (off.length > 4 ? '…' : ''), 'users', 'users-off', 'Show them']);
  const never = P.filter(p => !p.last);
  if(never.length) todo.push(['off', admN(never.length) + ' never signed in', never.slice(0, 4).map(p => admEsc(p.name || p.id)).join(', ') + (never.length > 4 ? '…' : ''), 'signins', 'sin-never', 'Show them']);
  if(missing){ const high = missing.filter(i => 'ACK'.includes(i['Current Plan Code'] || '?') && (+i['SOH'] || 0) > 0).length;
    if(high) todo.push(['warn', admN(high) + ' items in stock and on sale have no picture', 'CPC A, C or K with stock on hand; ' + admN(missing.length) + ' items have no picture in all', 'pics', 'pics-high', 'Show these ' + admN(high)]); }
  // most urgent first, under a heading per level
  const LV = [['bad', 'Urgent'], ['warn', 'Check soon'], ['off', 'For information']], nOf = t => todo.filter(x => x[0] === t).length;
  todo.sort((a, b) => LV.findIndex(l => l[0] === a[0]) - LV.findIndex(l => l[0] === b[0]));
  todo.forEach((x, i) => { if(!i || todo[i - 1][0] !== x[0]) x.head = (LV.find(l => l[0] === x[0]) || [])[1]; });
  const attention = '<div class="adm-card"><div class="adm-card-h"><h3>Needs attention</h3><span>' + (todo.length ? LV.filter(([t]) => nOf(t)).map(([t, l]) => '<span class="adm-pill ' + (t === 'off' ? 'off' : t) + '">' + nOf(t) + ' ' + l.toLowerCase() + '</span>').join(' ') : 'all clear') + '</span></div>' +
    (todo.length ? todo.map(([t, a, b, go], i) => (todo[i].head ? '<p class="adm-todo-h ' + t + '">' + todo[i].head + '</p>' : '') + '<div class="adm-todo"><i class="adm-dot-s ' + t + '"></i><div><b>' + a + '</b><small>' + b + '</small></div>' + (go ? '<button type="button" class="adm-link" data-go="' + go + '"' + (todo[i][4] ? ' data-pre="' + todo[i][4] + '"' : '') + (todo[i][6] ? ' data-q="' + admEsc(todo[i][6]) + '"' : '') + '>' + (todo[i][5] || 'Open') + ' →</button>' : '<span></span>') + '</div>').join('') : '<p class="adm-empty">Nothing needs attention.</p>') + '</div>';
  return (offline ? '<p class="adm-alert">Can’t reach the server, so people, sign-ins and uploads can’t be shown. They only work on the live site.</p>' : '') +
    kpis + '<div class="adm-grid"><div class="adm-col">' + attention + '</div><div class="adm-col">' + signins + '</div></div>' + feeds;
}

/* ---------- Page Access ----------
   One person at a time: Yes/No per sheet (ACC_TREE in auth.js), per table / dashboard in it
   and per column. Only the No's are saved (access.php action "view"), so anything added to
   the app later starts as Yes. A sheet set to No hides it whole; its tables keep their own
   settings for when it's switched back on.
   Layout (26-Nov-2026): a summary bar, a search, each sheet folding open, and All Yes / All No
   for a sheet and for each group inside it. */
let admAccWho = '', admAccOpen = new Set(), admAccQ = '', admAccMsg = '';
let admAccPick = '';   // the highlighted line: click a line to follow it, kept when the person changes (user, 22-Dec-2026)
// a sheet's switch groups: [{ title, keys: [[key, label]] }] (tables first, then its column groups)
function admAccGroups(P){
  const g = [];
  if(P.items.length) g.push({ title: 'Tables and dashboards', keys: P.items.map(([k, l]) => [P.k + '.' + k, l]) });
  if(P.cols) P.cols().forEach(c => g.push({ title: c.title, keys: c.cols }));
  return g;
}
function adminPageAccess(st){
  const page = document.getElementById('admPage');
  const A = st.access || {}, people = accessPeople(A);
  if(!st.access){ page.innerHTML = '<p class="adm-alert">Can’t reach the server. Page Access only works on the live site.</p>'; return; }
  if(!people.some(e => e.id === admAccWho)) admAccWho = people.length ? people[0].id : '';
  const offOf = id => ((A.view || {})[String(id).toUpperCase()] || []).slice();
  const off = offOf(admAccWho), on = k => !off.includes(k);
  const q = admAccQ.trim().toLowerCase(), hit = t => !q || String(t).toLowerCase().includes(q);
  const sw = (k, yes, dis) => '<button type="button" class="adm-acc-sw' + (yes ? ' on' : '') + '" data-k="' + k + '"' + (dis ? ' disabled' : '') + ' aria-pressed="' + yes + '" aria-label="' + (yes ? 'Yes' : 'No') + '">' + (yes ? 'Yes' : 'No') + '</button>';
  const bulk = (keys, what) => '<span class="adm-acc-bulk"><button type="button" class="adm-btn ghost xs" data-bulk="on" data-keys="' + admEsc(keys.join(' ')) + '" data-what="' + admEsc(what) + '">All Yes</button>' +
    '<button type="button" class="adm-btn ghost xs" data-bulk="off" data-keys="' + admEsc(keys.join(' ')) + '" data-what="' + admEsc(what) + '">All No</button></span>';
  const person = people.find(e => e.id === admAccWho) || {};
  // totals for the summary
  const sheets = ACC_TREE.filter(P => !(person.biz === 'oc' && OC_HIDDEN.includes(P.k))).map(P => { const G = admAccGroups(P), keys = G.flatMap(g => g.keys.map(x => x[0])); return { P, G, keys, nOff: keys.filter(k => !on(k)).length + (on(P.k) ? 0 : 1), total: keys.length + 1 }; });
  const total = sheets.reduce((a, x) => a + x.total, 0), nOff = sheets.reduce((a, x) => a + x.nOff, 0);
  const opt = sel => people.map(e => '<option value="' + admEsc(e.id) + '"' + (e.id === sel ? ' selected' : '') + '>' + admEsc((e.name || e.id) + ' · ' + e.id + ' · ' + admRole(e)) + '</option>').join('');
  const top = '<div class="adm-card adm-acc-headcard"><div class="adm-acc-top">' +
      '<label>Person<select id="admAccWho">' + opt(admAccWho) + '</select></label>' +
      '<label>Copy settings from<select id="admAccFrom"><option value="">Pick a person…</option>' + people.filter(e => e.id !== admAccWho).map(e => '<option value="' + admEsc(e.id) + '">' + admEsc((e.name || e.id) + ' · ' + e.id + (offOf(e.id).length ? ' (' + offOf(e.id).length + ' off)' : ' (all Yes)')) + '</option>').join('') + '</select></label>' +
      '<button type="button" class="adm-btn ghost sm" id="admAccCopy">Copy</button>' +
      '<button type="button" class="adm-btn ghost sm" id="admAccAll"' + (nOff ? '' : ' disabled') + '>Everything Yes</button></div>' +
    '<div class="adm-acc-summary"><div class="adm-acc-stat"><b>' + admN(total - nOff) + '</b><span>switched on</span></div><div class="adm-acc-stat' + (nOff ? ' off' : '') + '"><b>' + admN(nOff) + '</b><span>switched off</span></div>' +
      '<div class="adm-acc-chips">' + (nOff ? sheets.filter(x => x.nOff).map(x => '<button type="button" class="adm-acc-chip" data-open="' + x.P.k + '">' + admEsc(x.P.label) + ' <em>' + admN(x.nOff) + ' off</em></button>').join('') : '<span class="adm-acc-all">' + admEsc(person.name || admAccWho) + ' sees everything</span>') + '</div></div>' +
    '<div class="adm-acc-searchrow"><input type="search" id="admAccQ" class="adm-search" placeholder="Search sheets, tables and columns…" value="' + admEsc(admAccQ) + '" autocomplete="off">' +
      '<button type="button" class="adm-btn ghost sm" id="admAccOpenAll">Open all</button><button type="button" class="adm-btn ghost sm" id="admAccCloseAll">Close all</button>' +
      (admAccMsg ? '<span class="adm-acc-msg" role="status">' + admEsc(admAccMsg) + '</span>' : '') + '</div>' +
    '<p class="adm-note">Changes save straight away and reach the person on their next page change or refresh. A sheet set to No disappears for them whole.</p></div>';
  let shown = 0;
  const body = sheets.map(({ P, G, keys, nOff: so, total: st2 }) => {
    const pOn = on(P.k), sheetHit = hit(P.label);
    // with a search: groups and rows that match (a matching sheet name shows all of it)
    const groups = G.map(g => ({ g, rows: sheetHit || hit(g.title) ? g.keys : g.keys.filter(([, l]) => hit(l)) })).filter(x => x.rows.length);
    if(q && !sheetHit && !groups.length) return '';
    shown++;
    const open = q ? true : admAccOpen.has(P.k);
    return '<details class="adm-card adm-acc-sheet' + (pOn ? '' : ' off') + '" data-sheet="' + P.k + '"' + (open ? ' open' : '') + '>' +
      '<summary class="adm-acc-head"><span class="adm-acc-caret" aria-hidden="true">▸</span><b>' + admEsc(P.label) + '</b><em class="adm-acc-count' + (so ? ' off' : '') + '">' + admN(st2 - so) + ' of ' + admN(st2) + ' on</em>' +
        (keys.length ? bulk(keys, P.label) : '') + sw(P.k, pOn) + '</summary>' +
      (groups.length ? groups.map(({ g, rows }) => '<div class="adm-acc-group"><div class="adm-acc-grp"><span>' + admEsc(g.title) + '</span>' + (rows.length > 1 ? bulk(rows.map(r => r[0]), P.label + ' · ' + g.title) : '') + '</div>' +
          rows.map(([k, l]) => '<div class="adm-acc-row' + (k === admAccPick ? ' pick' : '') + '" data-row="' + k + '"><span>' + admEsc(l) + '</span>' + sw(k, on(k), !pOn) + '</div>').join('') + '</div>').join('')
        : '<p class="adm-acc-one">One table: the sheet switch covers it.</p>') + '</details>';
  }).join('');
  page.innerHTML = top + (q && !shown ? '<div class="adm-card"><p class="adm-empty">Nothing matches “' + admEsc(admAccQ) + '”.</p></div>' : body);
  admAccMsg = '';
  const save = (list, msg) => {
    page.querySelectorAll('.adm-acc-sw, #admAccCopy, #admAccAll, [data-bulk]').forEach(b => { b.disabled = true; });
    fetch(ACCESS_URL, { method: 'POST', cache: 'no-store', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ token: getAdminPass(), action: 'view', id: admAccWho, off: [...new Set(list)] }) })
      .then(r => r.json()).then(j => { if(j.error) throw new Error(j.error); st.access = j; admAccMsg = '✓ Saved' + (msg ? ': ' + msg : ''); uiToast('Saved' + (msg ? ': ' + msg : '')); adminPageAccess(st); })
      .catch(e => { admAccMsg = ''; uiToast('Not saved: ' + (e.message || 'could not reach the server'), 'bad'); adminPageAccess(st); });
  };
  const who = admEsc(person.name || admAccWho);
  page.querySelectorAll('details.adm-acc-sheet').forEach(d => d.addEventListener('toggle', () => { if(q) return; if(d.open) admAccOpen.add(d.dataset.sheet); else admAccOpen.delete(d.dataset.sheet); }));
  // buttons inside a sheet's header must not fold it
  page.querySelectorAll('summary .adm-acc-sw, summary [data-bulk]').forEach(b => b.addEventListener('click', e => e.preventDefault(), true));
  page.querySelector('#admAccWho').onchange = e => { admAccWho = e.target.value; adminPageAccess(st); };
  page.querySelector('#admAccCopy').onclick = () => { const f = page.querySelector('#admAccFrom').value, src = people.find(e => e.id === f);
    if(!f) return uiToast('Pick the person to copy from first.', 'bad');
    uiConfirm('Copy settings to ' + (person.name || admAccWho) + '?', 'They get exactly the same Page Access as ' + ((src && src.name) || f) + '. Their current settings are replaced.', { ok: 'Copy settings' }).then(yes => { if(yes) save(offOf(f), 'copied from ' + ((src && src.name) || f)); }); };
  page.querySelector('#admAccAll').onclick = () => uiConfirm('Switch everything on for ' + (person.name || admAccWho) + '?', 'They will see every sheet, table and column, including vendor names, costs and exports.', { ok: 'Switch everything on' }).then(yes => { if(yes) save([], 'everything on'); });
  page.querySelectorAll('[data-bulk]').forEach(b => b.onclick = () => {
    const keys = b.dataset.keys.split(' '), yes = b.dataset.bulk === 'on';
    uiConfirm((yes ? 'Switch on' : 'Switch off') + ' all ' + keys.length + '?', b.dataset.what + ', for ' + (person.name || admAccWho) + '.', { ok: yes ? 'Switch all on' : 'Switch all off', danger: !yes }).then(go => {
      if(go) save(yes ? off.filter(k => !keys.includes(k)) : off.concat(keys), b.dataset.what + (yes ? ' all on' : ' all off')); });
  });
  page.querySelectorAll('.adm-acc-row').forEach(r => r.onclick = e => { if(e.target.closest('.adm-acc-sw')) return;
    admAccPick = admAccPick === r.dataset.row ? '' : r.dataset.row;
    page.querySelectorAll('.adm-acc-row').forEach(x => x.classList.toggle('pick', x.dataset.row === admAccPick)); });
  page.querySelectorAll('.adm-acc-sw').forEach(b => b.onclick = () => { const k = b.dataset.k; if(b.closest('.adm-acc-row')) admAccPick = k; save(on(k) ? off.concat(k) : off.filter(x => x !== k)); });
  page.querySelectorAll('[data-open]').forEach(b => b.onclick = () => { admAccQ = ''; admAccOpen.add(b.dataset.open); adminPageAccess(st); const d = page.querySelector('details[data-sheet="' + b.dataset.open + '"]'); if(d) d.scrollIntoView({ block: 'start', behavior: 'smooth' }); });
  page.querySelector('#admAccOpenAll').onclick = () => { ACC_TREE.forEach(P => admAccOpen.add(P.k)); adminPageAccess(st); };
  page.querySelector('#admAccCloseAll').onclick = () => { admAccOpen.clear(); admAccQ = ''; adminPageAccess(st); };
  const qi = page.querySelector('#admAccQ');
  let qt = null;
  qi.oninput = () => { clearTimeout(qt); qt = setTimeout(() => { admAccQ = qi.value; adminPageAccess(st); const n = document.getElementById('admAccQ'); n.focus(); n.setSelectionRange(n.value.length, n.value.length); }, 200); };
}

/* ---------- Activity Log ----------
   access.php ?activity=N (admin pass): every admin action, newest first (activity.php on
   the server). Search, a type filter and 50 per page; Page Access keys read as names. */
let admActF = { q: '', type: '', page: 0 }, admActData = null;
const ADM_ACT_TYPES = [['', 'Everything'], ['user', 'Users'], ['access', 'Page Access'], ['upload', 'Uploads'], ['range', 'Range names'], ['search', 'Search: words not understood'], ['admin', 'Admin sign-in, password, refresh']];
const admActType = a => /^Page Access|^Switch /.test(a) ? 'access' : /^Range name/.test(a) ? 'range' : /^Search /.test(a) ? 'search' : /upload|CDGSP|PO /.test(a) ? 'upload' : /^User |^Sign in|^Password/.test(a) ? 'user' : 'admin';
// 'all.c.vendorname' -> 'All Products › Vendor Name'
function admAccLabel(k){
  const P = ACC_TREE.find(p => k === p.k || k.indexOf(p.k + '.') === 0);
  if(!P) return k;
  if(k === P.k) return P.label + ' (whole sheet)';
  const hit = admAccGroups(P).flatMap(g => g.keys).find(x => x[0] === k);
  return P.label + ' › ' + (hit ? hit[1] : k.slice(P.k.length + 1));
}
function admActValue(v){
  if(v == null || v === '') return '';
  if(typeof v !== 'object') return admEsc(String(v));
  return Object.entries(v).filter(([, x]) => x != null && x !== '' && !(Array.isArray(x) && !x.length)).map(([k, x]) =>
    '<span class="adm-act-kv"><em>' + admEsc(({ lines: 'PO lines', pos: 'POs', qty: 'Units', cost: 'PO cost AED', off: 'Switched off in all', name: 'Name', role: 'Role', title: 'Role name', file: 'File', words: 'Not understood', search: 'Search' })[k] || k) + '</em> ' + (Array.isArray(x) ? x.map(y => /^[a-z0-9.]+$/.test(y) && y.indexOf('.') > 0 || ACC_TREE.some(P => P.k === y) ? admEsc(admAccLabel(y)) : admEsc(y)).join(', ') : typeof x === 'number' ? admN(x) : admEsc(String(x))) + '</span>').join('');
}
function adminActivityPage(){
  const page = document.getElementById('admPage');
  const load = admActData ? Promise.resolve(admActData) : fetch(ACCESS_URL + '?activity=2000&token=' + encodeURIComponent(getAdminPass()), { cache: 'no-store' }).then(r => r.json()).catch(() => null);
  load.then(j => {
    if(adminSection !== 'activity') return;
    if(!j || j.error){ page.innerHTML = '<p class="adm-alert">' + admEsc(j && j.error ? j.error : 'Can’t reach the server. The Activity Log only works on the live site.') + '</p>'; return; }
    admActData = j;
    const people = {}; adminState && adminState.access ? accessPeople(adminState.access).forEach(e => { people[e.id.toUpperCase()] = e.name || e.id; }) : EMPLOYEES.forEach(e => { people[e.id.toUpperCase()] = e.name || e.id; });
    const who = t => t ? (people[String(t).toUpperCase()] ? people[String(t).toUpperCase()] + ' (' + t + ')' : t) : '—';
    const q = admActF.q.trim().toLowerCase();
    const mineAll = j.activity.filter(e => admMine(e.target));
    const rows = mineAll.filter(e => (!admActF.type || admActType(e.action) === admActF.type) &&
      (!q || [e.action, e.target, who(e.target), e.by, JSON.stringify(e.before), JSON.stringify(e.after)].some(v => String(v || '').toLowerCase().includes(q))));
    const per = 50, pages = Math.max(1, Math.ceil(rows.length / per)); admActF.page = Math.min(admActF.page, pages - 1);
    const shown = rows.slice(admActF.page * per, admActF.page * per + per);
    const tone = a => /failed|removed|switched off/i.test(a) ? 'bad' : /undone|not understood/i.test(a) ? 'warn' : 'good';
    page.innerHTML = '<div class="adm-card"><div class="adm-act-tools"><input type="search" id="admActQ" class="adm-search" placeholder="Search action, person, file or value…" value="' + admEsc(admActF.q) + '" autocomplete="off">' +
        '<select id="admActType" class="adm-select">' + ADM_ACT_TYPES.map(([v, l]) => '<option value="' + v + '"' + (v === admActF.type ? ' selected' : '') + '>' + l + '</option>').join('') + '</select>' +
        '<span class="adm-act-count">' + admN(rows.length) + ' of ' + admN(mineAll.length) + ' entries</span></div>' +
      (shown.length ? '<div class="adm-table-wrap"><table class="adm-table adm-act"><thead><tr><th class="l">When</th><th class="l">By</th><th class="l">What</th><th class="l">Person or file</th><th class="l">Before</th><th class="l">After</th></tr></thead><tbody>' +
        shown.map(e => '<tr><td class="l"><b>' + admWhen(e.at) + '</b><small>' + admAgo(e.at) + '</small></td><td class="l">' + admEsc(e.by || '') + (e.ip ? '<small>' + admEsc(e.ip) + '</small>' : '') + '</td>' +
          '<td class="l"><span class="adm-pill ' + tone(e.action) + '">' + admEsc(e.action) + '</span></td><td class="l">' + admEsc(who(e.target)) + '</td><td class="l">' + admActValue(e.before) + '</td><td class="l">' + admActValue(e.after) + '</td></tr>').join('') +
        '</tbody></table></div>' : '<p class="adm-empty">' + (mineAll.length ? 'Nothing matches.' : 'Nothing recorded yet. Every change from now on appears here.') + '</p>') +
      (pages > 1 ? '<div class="adm-pager"><button type="button" class="adm-btn ghost sm" id="admActPrev"' + (admActF.page ? '' : ' disabled') + '>‹ Newer</button><span>Page ' + (admActF.page + 1) + ' of ' + pages + '</span><button type="button" class="adm-btn ghost sm" id="admActNext"' + (admActF.page < pages - 1 ? '' : ' disabled') + '>Older ›</button></div>' : '') +
      '</div><p class="adm-note">Kept on the server outside the web folder. Passwords are never recorded, only that one was set. Uploads are made with the shared upload password, so they show “Upload password” rather than a name.</p>';
    const qi = document.getElementById('admActQ'); let t = null;
    qi.oninput = () => { clearTimeout(t); t = setTimeout(() => { admActF.q = qi.value; admActF.page = 0; adminActivityPage(); const n = document.getElementById('admActQ'); n.focus(); n.setSelectionRange(n.value.length, n.value.length); }, 200); };
    document.getElementById('admActType').onchange = e => { admActF.type = e.target.value; admActF.page = 0; adminActivityPage(); };
    const pv = document.getElementById('admActPrev'), nx = document.getElementById('admActNext');
    if(pv) pv.onclick = () => { admActF.page--; adminActivityPage(); };
    if(nx) nx.onclick = () => { admActF.page++; adminActivityPage(); };
  });
}

/* ---------- Range Names ----------
   Bulk upload and bulk remove for the Range Name Checker (user, 21-Dec-2026): one name at a time is on
   the checker's own page. Names come from a spreadsheet column or are pasted in, are compared with the
   register, and nothing is saved until the admin confirms; range-names.php checks everything again. */
let admRn = null;   // { mode: 'add' | 'remove', file, cols: [{ label, names }], col, text, plan, last }
const admRnNew = mode => ({ mode, file: '', cols: [], col: 0, text: '', plan: null, last: admRn ? admRn.last : null });
const admRnPost = body => fetch(RN_URL, { method: 'POST', cache: 'no-store', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(Object.assign({ token: getAdminPass() }, body)) })
  .catch(() => { throw new Error('Could not reach the server. Nothing was changed.'); })
  .then(r => r.json().catch(() => { throw new Error('The server did not answer properly. Press Refresh to see the register as it is now.'); }).then(j => { if(!r.ok || j.error) throw new Error(j.error || 'The server refused this'); return j; }));
// Every column with text in it, on every sheet: the names under a "Range Name" heading (first 20 rows), else all of it.
// The agreed list has 2XL in one column and OC Home in another, so the line above the heading is shown too.
function admRnColumns(wb){
  const cols = [], txt = v => typeof v === 'string' || typeof v === 'number' ? rnClean(v) : '';
  wb.SheetNames.forEach(s => {
    const rows = XLSX.utils.sheet_to_json(wb.Sheets[s], { header: 1, raw: true, defval: null }), wide = rows.reduce((m, r) => Math.max(m, r.length), 0);
    for(let c = 0; c < wide; c++){
      const cell = rows.map(r => txt(r[c])), head = cell.slice(0, 20).findIndex(v => /^(range\s*)?names?$|^ranges?$/i.test(v));
      const names = cell.slice(head + 1).filter(Boolean), above = head > 0 ? cell.slice(0, head).filter(v => /[a-z]/i.test(v)).pop() || '' : '';
      if(names.length) cols.push({ names, head: head >= 0, above, label: (wb.SheetNames.length > 1 ? s + ', c' : 'C') + 'olumn ' + XLSX.utils.encode_col(c) + (head >= 0 ? ' “' + (above ? above + ' / ' : '') + cell[head] + '”' : ', no heading') + ' · ' + admN(names.length) + ' names' });
    }
  });
  return cols;
}
// The column to start on: a Range Name heading for this business, then any Range Name heading, then the first
const admRnBest = cols => { const mine = IS_OC ? /\boc\b/i : /2xl/i, rank = c => c.head ? (mine.test(c.above) ? 0 : c.above ? 2 : 1) : 3;
  return cols.reduce((b, c, i) => rank(c) < rank(cols[b]) ? i : b, 0); };
// What pressing the button would do, from the register as it is now
// ponytail: every new name is held against the whole register for near matches, ~4 s for 5,000 new names; index by length if lists that big become usual
function admRnPlan(mode, text){
  const P = { todo: [], other: [], bad: [], again: 0, near: [], odd: [], claims: [], n: 0 }, seen = new Set();
  text.split(/[\r\n\t]+/).map(rnClean).filter(Boolean).forEach(name => {
    const k = rnKey(name), hits = rnIndex().map.get(k); P.n++;
    if(name.length > 60 || /[<>"\\]/.test(name)) return P.bad.push([name]);
    if(seen.has(k)) return P.again++;
    seen.add(k);
    if(mode === 'add'){
      if(hits) return P.other.push([name, hits[0].by, rnWhen(hits[0].at)]);
      P.todo.push([name]);
      if(!/\p{L}/u.test(name)) P.odd.push([name]);
      const sim = rnSimilar(name); if(sim.length) P.near.push([name, sim.join(', ')]);
    } else if(!hits) P.other.push([name]);
    else hits.forEach(e => { P.todo.push([e.name, e.by, rnWhen(e.at)]); if(rnSrc(e) !== 'Agreed list') P.claims.push([e.name, e.by, rnWhen(e.at)]); });
  });
  return P;
}
function adminRangesPage(){
  if(!admRn){ admRn = admRnNew('add'); admRnPost({ action: 'bulkLast' }).then(j => { admRn.last = j.last; }, () => {}).then(() => { if(adminSection === 'ranges') adminRangesPage(); }); }
  if(!rnLoaded && !rnError) return rnLoad(true).then(() => { if(adminSection === 'ranges') adminRangesPage(); });
  const page = document.getElementById('admPage'), $ = id => document.getElementById(id), S = admRn, P = S.plan, add = S.mode === 'add', biz = BIZ_NAME[BIZ];
  if(!rnLoaded){ rnError = ''; page.innerHTML = '<p class="adm-alert">Can’t load the range names. This page only works on the live site.</p>'; return; }
  const list = (title, rows, head, cls) => rows.length ? '<details class="po-up-issue ' + cls + '"' + (rows.length <= 5 ? ' open' : '') + '><summary><b>' + admN(rows.length) + '</b> ' + title + '</summary><div class="adm-rn-list"><table class="adm-table"><thead><tr>' + head.map(h => '<th class="l">' + h + '</th>').join('') + '</tr></thead><tbody>' +
    rows.slice(0, 500).map(r => '<tr>' + r.map((v, i) => '<td class="l">' + (i ? '' : '<b>') + admEsc(v) + (i ? '' : '</b>') + '</td>').join('') + '</tr>').join('') + '</tbody></table></div>' + (rows.length > 500 ? '<p class="adm-note">and ' + admN(rows.length - 500) + ' more</p>' : '') + '</details>' : '';
  const WHO = ['Range name', 'Added by', 'Date added'], n = P ? P.todo.length : 0, names = x => admN(x) + ' range name' + (x === 1 ? '' : 's');
  page.innerHTML = '<div class="adm-card"><div class="adm-card-h"><h3>' + biz + ' register: ' + admN(rnList.length) + ' names</h3>' +
      '<div class="adm-seg" role="group" aria-label="What to do">' + [['add', 'Bulk upload'], ['remove', 'Bulk remove']].map(([k, l]) => '<button type="button" data-mode="' + k + '" aria-pressed="' + (k === S.mode) + '"' + (k === S.mode ? ' class="on"' : '') + '>' + l + '</button>').join('') + '</div></div>' +
      (S.last ? '<div class="adm-rn-last"><span>Last bulk change: <b>' + (S.last.type === 'add' ? 'added ' : 'removed ') + names(S.last.n) + '</b> · ' + admEsc(S.last.file) + ' · ' + admWhen(S.last.at) + '</span><button type="button" class="adm-btn ghost sm" id="admRnUndo">Undo</button></div>' : '') +
      '<p class="adm-rn-hint">' + (add ? 'Names already in the ' + biz + ' register are skipped.' : 'Every name in your list comes off the ' + biz + ' register, and anyone can claim it again.') + '</p>' +
      '<div class="adm-rn-in"><div><label class="login-label" for="admRnFile">Spreadsheet</label><input id="admRnFile" type="file" accept=".xlsx,.xlsm,.xlsb,.xls,.csv">' +
        (S.file ? '<p class="adm-note">Read from <b>' + admEsc(S.file) + '</b>. The names are in the box: you can still change them.</p>' : '<p class="adm-note">One column of names, with or without a “Range Name” heading.</p>') +
        (S.cols.length > 1 ? '<label class="login-label" for="admRnCol">Column to use</label><select id="admRnCol" class="adm-select">' + S.cols.map((c, i) => '<option value="' + i + '"' + (i === S.col ? ' selected' : '') + '>' + admEsc(c.label) + '</option>').join('') + '</select>' : '') + '</div>' +
      '<div><label class="login-label" for="admRnText">Range names, one per line</label><textarea id="admRnText" rows="9" spellcheck="false" placeholder="Paste names here, or choose a spreadsheet"></textarea></div></div>' +
      '<div class="adm-rn-go"><button type="button" class="adm-btn' + (P ? ' ghost' : '') + '" id="admRnCheck">Check names</button>' + (S.text ? '<button type="button" class="adm-btn ghost" id="admRnClear">Clear</button>' : '') + '<span class="adm-rn-msg" id="admRnMsg" role="alert"></span></div></div>' +
    (P ? '<div class="adm-card" id="admRnPlan"><div class="adm-card-h"><h3>' + (n ? (add ? 'Ready to add ' : 'Ready to remove ') + names(n) : add ? 'Nothing to add' : 'Nothing to remove') + '</h3><span>' + admN(P.n) + ' in your list</span></div>' +
      '<div class="adm-chg-chips">' + [[n, add ? 'new' : 'to remove', add ? 'good' : 'bad'], [P.other.length, add ? 'already in the register' : 'not in the register', 'warn'], [P.again, 'repeated in your list', 'warn'], [P.bad.length, 'not allowed', 'bad']]
        .map(([x, l, t]) => '<span class="adm-pill ' + (x ? t : 'off') + '">' + admN(x) + ' ' + l + '</span>').join('') + '</div>' +
      (add ? list('will be added', P.todo, ['Range name'], '') + list('already in the register: skipped', P.other, WHO, 'warn') + list('one letter away from a name in the register: still added', P.near, ['Range name', 'In the register'], 'warn') +
          list('with no letters: check this is the right column', P.odd, ['Range name'], 'warn')
        : list('will be removed', P.todo, WHO, '') + list('claimed by a buyer: check they no longer need it', P.claims, WHO, 'warn') + list('not in the register: skipped', P.other, ['Range name'], 'warn')) +
      list('not allowed (over 60 characters, or has < > " or \\): skipped', P.bad, ['Range name'], 'bad') +
      (n ? '<div class="adm-rn-go"><button type="button" class="adm-btn' + (add ? '' : ' danger') + '" id="admRnApply">' + (add ? 'Add ' : 'Remove ') + names(n) + '</button></div>' : '') + '</div>' : '');
  const say = t => { $('admRnMsg').textContent = t || ''; }, busy = (b, on) => { if(b){ b.disabled = on; b.classList.toggle('is-busy', on); } };
  const ta = $('admRnText'); ta.value = S.text;
  // the list was changed by hand: the check below no longer describes it
  ta.oninput = () => { S.text = ta.value; if(S.plan){ S.plan = null; $('admRnPlan').remove(); $('admRnCheck').classList.remove('ghost'); } };
  page.querySelectorAll('[data-mode]').forEach(b => b.onclick = () => { if(b.dataset.mode !== S.mode){ admRn = admRnNew(b.dataset.mode); adminRangesPage(); } });
  if($('admRnClear')) $('admRnClear').onclick = () => { admRn = admRnNew(S.mode); adminRangesPage(); };
  if($('admRnCol')) $('admRnCol').onchange = e => { S.col = +e.target.value; S.text = S.cols[S.col].names.join('\n'); S.plan = null; adminRangesPage(); };
  $('admRnFile').onchange = e => {
    const f = e.target.files[0];
    if(!f) return;
    if(f.size > 20e6) return say('That file is over 20 MB. Save just the range names as their own file.');
    say('Reading ' + f.name + '…');
    loadXlsx().then(() => f.arrayBuffer()).then(buf => {
      const cols = admRnColumns(XLSX.read(buf, { type: 'array', cellFormula: false, cellHTML: false, cellText: false, bookVBA: false }));
      if(!cols.length) throw new Error('No names found in ' + f.name + '.');
      S.file = f.name; S.cols = cols; S.col = admRnBest(cols); S.text = cols[S.col].names.join('\n'); S.plan = null;
      if(admRn === S && adminSection === 'ranges') adminRangesPage();
    }).catch(x => { if($('admRnMsg')) say(x.message || 'Could not read that file.'); });
  };
  // compare with the register as it is this second
  const check = () => rnLoad(true).then(() => { if(rnError) throw new Error('Could not reach the server, so the names were not checked.'); S.plan = admRnPlan(S.mode, S.text); });
  $('admRnCheck').onclick = () => {
    if(!S.text.trim()) return say('Choose a spreadsheet or paste some names first.');
    busy($('admRnCheck'), true);
    check().then(() => { if(admRn !== S || adminSection !== 'ranges') return; adminRangesPage(); $('admRnPlan').scrollIntoView({ block: 'start', behavior: 'smooth' }); }).catch(x => { busy($('admRnCheck'), false); say(x.message); });
  };
  // after a change: the new register, a message, and the empty form with Undo
  const finished = (msg, kind) => rnLoad(true).then(() => admRnPost({ action: 'bulkLast' })).then(j => { admRn = admRnNew(S.mode); admRn.last = j.last; }, () => { admRn = null; }).then(() => { admActData = null; if(adminSection === 'ranges') adminRangesPage(); uiToast(msg, kind); });
  if($('admRnApply')) $('admRnApply').onclick = async () => {
    const what = add ? 'They go into the ' + biz + ' register as part of the agreed list, added by Admin.' : 'They come off the ' + biz + ' register, which has ' + admN(rnList.length) + ' names' + (P.claims.length ? '. ' + admN(P.claims.length) + ' of them ' + (P.claims.length === 1 ? 'was' : 'were') + ' claimed by a buyer' : '') + '.';
    if(!(await uiConfirm((add ? 'Add ' : 'Remove ') + names(n) + '?', what + '\nYou can undo this until the next bulk change.', { ok: add ? 'Add names' : 'Remove names', danger: !add }))) return;
    busy($('admRnApply'), true);
    admRnPost({ action: add ? 'bulkAdd' : 'bulkRemove', file: S.file, names: S.text.split(/[\r\n\t]+/).map(rnClean).filter(Boolean) })
      .then(j => finished(names(j.n) + (add ? ' added' : ' removed'))).catch(x => { busy($('admRnApply'), false); say(x.message); $('admRnMsg').scrollIntoView({ block: 'nearest' }); });
  };
  if($('admRnUndo')) $('admRnUndo').onclick = async () => {
    const L = S.last, wasAdd = L.type === 'add';
    if(!(await uiConfirm('Undo the last bulk ' + (wasAdd ? 'upload' : 'remove') + '?', wasAdd ? 'The ' + names(L.n) + ' it added come off the register again.' : 'The ' + names(L.n) + ' it removed go back on the register. A name somebody has claimed since then stays theirs.', { ok: 'Undo it', danger: wasAdd }))) return;
    busy($('admRnUndo'), true);
    admRnPost({ action: 'bulkUndo' }).then(j => finished(names(j.n) + (j.type === 'add' ? ' taken off again' : ' put back') + (j.n < j.of ? ' (' + admN(j.of - j.n) + (j.type === 'add' ? ' already removed' : ' claimed since') + ')' : ''))).catch(x => { busy($('admRnUndo'), false); say(x.message); });
  };
}

/* ---------- Refresh Data ----------
   "Refresh now" leaves a request on the server (access.php, action refreshNow).
   tools/auto_refresh.py looks for it every 15 min, all day, and then imports the
   latest workbook + logistics file from SharePoint, even outside 07:30-09:00 and
   13:00-14:00. Its progress shows in refresh-status.json, the same file behind
   the users' "Data refreshed" popup. */
let admRefreshTimer = null;
// Refresh one file (15-Dec-2026): what the Refresh now button asks for (access.php checks the same keys,
// tools/auto_refresh.py ONE runs them). Logistics / CDGSP reuse the workbook already downloaded.
const ADM_REFRESH_WHAT = [['all', 'Everything', 'the IT workbook, both PO Logistic Status files, both CDGSP sheets and new pictures'],
  ['book', 'IT workbook: OC_2XL_Purchase_Sales_Stock_Analysis.xlsx', 'stock, sales, GRN and POs, for 2XL and OC Home (about 15 minutes)'],
  ['2xl-logi', '2XL-PO Logistic Status.xlsx', '2XL’s PO statuses and ETAs (keeps the workbook already downloaded)'],
  ['2xl-cdgsp', '2XL-CDGSP.xlsx', '2XL’s Option Count benchmarks (keeps the workbook already downloaded)'],
  ['oc-logi', 'OC-PO Logistic Status.xlsx', 'OC Home’s PO statuses and ETAs'],
  ['oc-cdgsp', 'OC Home-CDGSP.xlsx', 'OC Home’s Option Count benchmarks'],
  ['2xl-pics', '2XL_Pics folder', 'new or changed 2XL pictures only (a few minutes)'],
  ['oc-pics', 'OC_Pics folder', 'new or changed OC Home pictures only (a few minutes)']];
let admRefreshWhat = 'all';
const admRefreshLabel = k => (ADM_REFRESH_WHAT.find(w => w[0] === k) || ADM_REFRESH_WHAT[0])[1];
// Monitoring (26-Nov-2026): is the refresh server there (it checks in every 15 min), what is
// happening now, how far a running refresh is, and the last 30 runs (refresh-status.json).
function adminRefreshPage(){
  const page = document.getElementById('admPage');
  const get = url => fetch(url, { cache: 'no-store' }).then(r => r.ok ? r.json() : null).catch(() => null);
  clearTimeout(admRefreshTimer);
  Promise.all([get(ACCESS_URL + '?refresh=1'), get('refresh-status.json?t=' + Date.now())]).then(([req, st]) => {
    if(adminSection !== 'refresh') return;
    st = st || {};
    const asked = req && req.request, running = st.state === 'running' && Date.now() - Date.parse(st.since) < 3600000;
    const time = t => new Date(t).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' });
    const mins = t => Math.round((Date.now() - Date.parse(t)) / 60000);
    // the server: its last check-in (heartbeat), or the status it last wrote, whichever is newer
    const seen = [req && req.pc, st.pc, running ? st.since : null].filter(Boolean).sort().pop();
    const pcState = !req ? ['off', 'Unknown', 'Can’t reach the server. This page only works on the live site.']
      : !seen ? ['bad', 'Not seen yet', 'The refresh server hasn’t checked in yet. It checks in every 15 minutes.']
      : mins(seen) <= 20 ? ['good', 'Online', 'Last checked in ' + time(seen) + ' (' + admAgo(seen) + '). It checks every 15 minutes.']
      : ['bad', 'Offline', 'Last checked in ' + admWhen(seen) + ' (' + admAgo(seen) + '). It checks every 15 minutes, so its scheduled job has stopped. Refreshes and Refresh now wait until it runs again.'];
    const stages = st.stages || ['Checking SharePoint', 'Importing the data (download, read, build, checks)', 'Pictures', 'Publishing (GitHub and cPanel)', 'Live on the site'];
    const cur = running ? (st.stage == null ? 1 : st.stage) : -1;
    const steps = '<ol class="adm-steps">' + stages.map((t, i) => '<li class="' + (running ? (i < cur ? 'done' : i === cur ? 'now' : '') : '') + '"><i>' + (running && i < cur ? '✓' : i + 1) + '</i><span>' + admEsc(t) + '</span></li>').join('') + '</ol>';
    const now = running ? ['warn', 'Running', 'Step ' + (cur + 1) + ' of ' + stages.length + ': ' + stages[cur] + '. Started ' + time(st.since) + '; a full refresh takes about 10–15 minutes.']
      : asked ? ['warn', 'Waiting', 'Refresh now (' + admRefreshLabel(req.what || 'all') + ') was pressed at ' + time(asked) + '. The server picks it up at its next check (every 15 minutes).']
      : ['good', 'Idle', 'Nothing running. Automatic refreshes: 07:30–09:00 and 13:00–14:00.'];
    const last = st.last;
    const lastBox = last ? '<div class="adm-result ' + (last.ok ? 'good' : 'bad') + '"><b>' + (last.ok ? '✓ Last refresh succeeded' : '✕ Last refresh failed') + '</b><span>' + admWhen(last.at) + ' · ' + admEsc(last.how || '') + (last.took != null ? ' · ' + last.took + ' min' : '') + '</span><p>' + admEsc(last.msg || '') + '</p></div>' : '';
    const hist = (st.history || []);
    const histTable = hist.length ? '<div class="adm-table-wrap"><table class="adm-table adm-hist"><thead><tr><th class="l">When</th><th class="l">Started by</th><th>Took</th><th class="l">Result</th></tr></thead><tbody>' +
      hist.map(h => '<tr><td class="l">' + admWhen(h.at) + '</td><td class="l">' + admEsc(h.how || '') + '</td><td>' + (h.took != null ? h.took + ' min' : '—') + '</td><td class="l"><span class="adm-pill ' + (h.ok ? 'good' : 'bad') + '">' + (h.ok ? 'OK' : 'Failed') + '</span> ' + admEsc(h.msg || '') + '</td></tr>').join('') +
      '</tbody></table></div>' : '<p class="adm-empty">No runs recorded yet. They appear here from the next refresh on.</p>';
    page.innerHTML =
      '<div class="adm-mon">' +
        '<div class="adm-card adm-mon-box"><h3>Refresh server</h3><p class="adm-refresh-now"><span class="adm-pill ' + pcState[0] + '">' + pcState[1] + '</span></p><p class="adm-mon-text">' + admEsc(pcState[2]) + '</p></div>' +
        '<div class="adm-card adm-mon-box"><h3>Right now</h3><p class="adm-refresh-now"><span class="adm-pill ' + now[0] + '">' + now[1] + '</span></p><p class="adm-mon-text">' + admEsc(now[2]) + '</p>' +
          '<label class="adm-refresh-what">What to refresh<select id="admRefreshWhat"' + (!req || asked || running ? ' disabled' : '') + '>' + ADM_REFRESH_WHAT.map(([k, l]) => '<option value="' + k + '"' + (k === admRefreshWhat ? ' selected' : '') + '>' + admEsc(l) + '</option>').join('') + '</select></label>' +
          '<p class="adm-mon-text adm-refresh-what-note" id="admRefreshWhatNote">' + admEsc(ADM_REFRESH_WHAT.find(w => w[0] === admRefreshWhat)[2]) + '</p>' +
          '<button type="button" class="adm-btn" id="admRefreshNow"' + (!req || asked || running ? ' disabled' : '') + '>' + admIcon('refresh') + 'Refresh now</button></div>' +
      '</div>' +
      '<div class="adm-card"><div class="adm-card-h"><h3>Progress</h3><span>' + (running ? 'updates every 20 seconds' : 'shown while a refresh runs') + '</span></div>' + steps + lastBox + '</div>' +
      '<div class="adm-card"><div class="adm-card-h"><h3>History</h3><span>the last ' + hist.length + ' runs</span></div>' + histTable + '</div>' +
      '<p class="adm-note">Refresh now: use it when IT or logistics saved a corrected file on SharePoint, or new pictures were added to 2XL_Pics or OC_Pics, after the automatic windows. Pick just that file to save time: a logistics or CDGSP file alone skips the big workbook download. Save the file on SharePoint first.</p>';
    const btn = document.getElementById('admRefreshNow'), sel = document.getElementById('admRefreshWhat');
    if(sel) sel.onchange = () => { admRefreshWhat = sel.value; document.getElementById('admRefreshWhatNote').textContent = ADM_REFRESH_WHAT.find(w => w[0] === sel.value)[2]; };
    if(btn) btn.onclick = () => {
      const w = ADM_REFRESH_WHAT.find(x => x[0] === admRefreshWhat);
      uiConfirm(w[0] === 'all' ? 'Ask for a full data refresh now?' : 'Refresh ' + w[1] + ' now?', 'The server takes ' + (w[0] === 'all' ? 'the latest files and new pictures' : w[1]) + ' from SharePoint within 15 minutes and puts it live.\n' + w[2].charAt(0).toUpperCase() + w[2].slice(1) + '.\nSave the corrected file on SharePoint first.', { ok: 'Refresh now' }).then(yes => { if(!yes) return;
      btn.disabled = true; btn.classList.add('is-busy');
      fetch(ACCESS_URL, { method: 'POST', cache: 'no-store', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ token: getAdminPass(), action: 'refreshNow', what: admRefreshWhat }) })
        .then(r => r.json()).then(j => { if(j.error) throw new Error(j.error); uiToast('Refresh requested. The server picks it up within 15 minutes.'); adminRefreshPage(); })
        .catch(e => { btn.disabled = false; btn.classList.remove('is-busy'); uiToast('Not sent: ' + (e.message || 'could not reach the server'), 'bad'); });
      });
    };
    admRefreshTimer = setTimeout(() => { if(adminSection === 'refresh') adminRefreshPage(); }, running || asked ? 20000 : 60000);   // follow it live
  });
}

/* ---------- Data Changes ----------
   refresh-log.json, written by tools/refresh_log.py on every data refresh:
   newest run first; per run the items and pictures added and removed. */
// Filters (26-Nov-2026): search, a date range, and which kinds of change to show; Excel export of
// exactly what is shown. Each refresh keeps its five sections, each with its own count.
const ADM_CHG_TYPES = [['ia', 'Items added', 'items', 'added', 'good'], ['ir', 'Items removed', 'items', 'removed', 'bad'],
  ['pa', 'Pictures added', 'pictures', 'added', 'good'], ['pr', 'Pictures removed', 'pictures', 'removed', 'bad'], ['pp', 'Pictures replaced', 'pictures', 'replaced', 'warn']];
let admChgF = { q: '', from: '', to: '', types: new Set(ADM_CHG_TYPES.map(t => t[0])) };
function adminChangesPage(log){
  const page = document.getElementById('admPage');
  if(log === null){ page.innerHTML = '<p class="adm-alert">Can’t load the change log.</p>'; return; }
  if(!log.length){ page.innerHTML = '<div class="adm-card"><p class="adm-empty">No data refresh recorded yet.</p></div>'; return; }
  const F = admChgF, q = F.q.trim().toLowerCase(), day = e => String(e.at).slice(0, 10);
  const rowsOf = (e, t) => ((e[t[2]] || {})[t[3]] || []).filter(r => !q || r.join(' ').toLowerCase().includes(q));
  const runs = log.filter(e => (!F.from || day(e) >= F.from) && (!F.to || day(e) <= F.to))
    .map(e => ({ e, parts: ADM_CHG_TYPES.filter(t => F.types.has(t[0])).map(t => ({ t, rows: rowsOf(e, t) })) }))
    .filter(r => !(q || F.types.size < ADM_CHG_TYPES.length) || r.parts.some(x => x.rows.length));
  const total = t => runs.reduce((a, r) => a + ((r.parts.find(x => x.t[0] === t[0]) || {}).rows || []).length, 0);
  const IC = ['Code', 'Description', 'CPC', 'Department'], PC = ['Code', 'Description'];
  const table = (rows, cols) => '<div class="adm-table-wrap"><table class="adm-table"><thead><tr>' + cols.map((c, i) => '<th' + (i === 1 ? ' class="l"' : '') + '>' + c + '</th>').join('') + '</tr></thead><tbody>' +
    rows.map(r => '<tr>' + cols.map((_, i) => '<td' + (i === 0 ? ' class="mono"' : i === 1 ? ' class="l"' : '') + '>' + (i === 0 ? '<b>' + admEsc(r[i]) + '</b>' : admEsc(r[i] == null ? '' : r[i])) + '</td>').join('') + '</tr>').join('') + '</tbody></table></div>';
  const chip = (n, label, tone) => '<span class="adm-pill ' + (n ? tone : 'off') + '">' + admN(n) + ' ' + label.toLowerCase() + '</span>';
  page.innerHTML = '<div class="adm-card adm-chg-tools"><div class="adm-act-tools">' +
      '<input type="search" id="admChgQ" class="adm-search" placeholder="Search item or picture code, description, CPC or department…" value="' + admEsc(F.q) + '" autocomplete="off">' +
      '<label class="adm-date">From<input type="date" id="admChgFrom" value="' + F.from + '"></label><label class="adm-date">To<input type="date" id="admChgTo" value="' + F.to + '"></label>' +
      '<button type="button" class="adm-btn ghost sm" id="admChgClear">Clear all</button><button type="button" class="adm-btn sm" id="admChgXl">Export to Excel</button></div>' +
      '<div class="adm-chg-types">' + ADM_CHG_TYPES.map(t => '<button type="button" class="adm-type' + (F.types.has(t[0]) ? ' on ' + t[4] : '') + '" data-t="' + t[0] + '" aria-pressed="' + F.types.has(t[0]) + '">' + t[1] + ' <em>' + admN(total(t)) + '</em></button>').join('') +
      '<span class="adm-act-count">' + admN(runs.length) + ' of ' + admN(log.length) + ' refreshes</span></div></div>' +
    (runs.length ? runs.map(({ e, parts }, i) => {
      const it = e.items, pi = e.pictures, n = t => ((parts.find(x => x.t[0] === t) || {}).rows || []).length;
      return '<details class="adm-card adm-chg"' + (i === 0 || q ? ' open' : '') + '><summary class="adm-card-h"><div><h3>' + admWhen(e.at) + (e === log[0] ? ' <span class="adm-pill good">Latest</span>' : '') + '</h3><small>' + admEsc(e.source) + '</small></div>' +
          '<div class="adm-chg-chips">' + ADM_CHG_TYPES.filter(t => F.types.has(t[0])).map(t => chip(n(t[0]), t[1], t[4])).join('') + '</div></summary>' +
        '<p class="adm-chg-sum">Items ' + admN(it.before) + ' → <b>' + admN(it.after) + '</b> · Pictures ' + admN(pi.before) + ' → <b>' + admN(pi.after) + '</b></p>' +
        parts.map(({ t, rows }) => '<section class="adm-chg-sec ' + t[4] + '"><h4>' + t[1] + ' <em>' + admN(rows.length) + '</em></h4>' + (rows.length ? table(rows, t[2] === 'items' ? IC : PC) : '<p class="adm-empty">None' + (q ? ' matching' : '') + '.</p>') + '</section>').join('') + '</details>';
    }).join('') : '<div class="adm-card"><p class="adm-empty">No refresh matches these filters.</p></div>');
  const redraw = () => adminChangesPage(log);
  const qi = document.getElementById('admChgQ'); let tm = null;
  qi.oninput = () => { clearTimeout(tm); tm = setTimeout(() => { F.q = qi.value; redraw(); const n = document.getElementById('admChgQ'); n.focus(); n.setSelectionRange(n.value.length, n.value.length); }, 250); };
  document.getElementById('admChgFrom').onchange = e => { F.from = e.target.value; redraw(); };
  document.getElementById('admChgTo').onchange = e => { F.to = e.target.value; redraw(); };
  document.getElementById('admChgClear').onclick = () => { admChgF = { q: '', from: '', to: '', types: new Set(ADM_CHG_TYPES.map(t => t[0])) }; redraw(); };
  page.querySelectorAll('.adm-type').forEach(b => b.onclick = () => { const t = b.dataset.t; if(F.types.has(t)){ if(F.types.size > 1) F.types.delete(t); } else F.types.add(t); redraw(); });
  document.getElementById('admChgXl').onclick = () => {
    const rows = runs.flatMap(({ e, parts }) => parts.flatMap(({ t, rows }) => rows.map(r => [admWhen(e.at), e.source, t[1], r[0], r[1] || '', r[2] || '', r[3] || ''])));
    if(!rows.length) return uiToast('Nothing to export with these filters.', 'bad');
    downloadXlsx('Data Changes.xlsx', 'Data Changes', { title: 'Data Changes', subtitle: 'DATA REFRESHES   ·   ' + admN(runs.length) + ' refreshes · ' + admN(rows.length) + ' changes' + (F.from || F.to ? '   ·   ' + (F.from || '…') + ' to ' + (F.to || '…') : '') + (q ? '   ·   search “' + F.q + '”' : ''),
      header: ['Refresh', 'Source', 'Change', 'Code', 'Description', 'CPC', 'Department'], rows, widths: [20, 40, 18, 12, 46, 6, 22], types: ['text', 'text', 'text', 'center', 'text', 'center', 'text'] });
  };
}

/* Stock Ledger (user, 7-Dec-2026): stock-ledger.js, the one source of stock, as totals by
   location and as Excel. Counted = what the app's SOH adds up: an item the app shows (Keep,
   Consignment), a location in SOH, a negative counted as 0, Oman in (the Oman switch's default). */
const ledgerGroup = c => CAT_GROUPS.KAF.includes(c) ? CAT_GROUP_LABEL.KAF : CAT_GROUPS.WOS.includes(c) ? CAT_GROUP_LABEL.WOS : c || '—';
function ledgerLines(){
  const out = [];
  for(let i = 0; i < LEDGER.length; i += 3){
    const it = LEDGER_ITEMS[LEDGER[i]], loc = LEDGER_LOCS[LEDGER[i + 1]], raw = LEDGER[i + 2];
    out.push({ it, loc, raw, counted: (it[1] === 'Keep' || it[1] === 'Consignment') && loc[2] ? Math.max(0, raw) : 0 });
  }
  return out;
}
// per location: [KAF counted, WOS counted, counted, raw of Keep items, raw of every item], Keep items (= All Products)
function ledgerByLoc(lines){
  const by = new Map(LEDGER_LOCS.map(l => [l, [0, 0, 0, 0, 0]]));
  lines.forEach(({ it, loc, raw, counted }) => { const r = by.get(loc), keep = it[1] === 'Keep';
    if(keep){ r[ledgerGroup(it[2]) === CAT_GROUP_LABEL.WOS ? 1 : 0] += counted; r[2] += counted; r[3] += raw; } r[4] += raw; });
  return by;
}
function adminLedgerPage(){
  const page = document.getElementById('admPage');
  if(typeof LEDGER === 'undefined' || !admDataLoaded()){ page.innerHTML = '<div class="adm-card adm-wait">Loading the item data…</div>'; return; }
  const lines = ledgerLines(), by = ledgerByLoc(lines), st = {};
  LEDGER_ITEMS.forEach(it => { st[it[1]] = (st[it[1]] || 0) + 1; });
  const T = [0, 0, 0, 0, 0]; by.forEach(r => r.forEach((v, i) => { T[i] += v; }));
  const nav = LEDGER_ITEMS.reduce((a, it) => it[1] === 'Keep' ? a + it[5] + it[6] : a, 0);
  const n = v => v ? admN(v) : '<span class="adm-muted">–</span>';
  page.innerHTML = '<div class="adm-card"><div class="adm-card-h"><div><h3>Stock as of ' + admDate(STOCK_AS_OF) + '</h3><small>' + admN(lines.length) + ' lines · ' + admN(LEDGER_ITEMS.length) + ' items: ' +
      Object.entries(st).sort((a, b) => b[1] - a[1]).map(([k, v]) => admEsc(k) + ' ' + admN(v)).join(' · ') + '</small></div>' +
      '<button type="button" class="adm-btn sm" id="admLedgerXl">Export to Excel</button></div>' +
      '<p class="adm-chg-sum">The app\'s SOH counts the Keep items at the locations marked “In SOH”, a negative counted as 0. ' +
      'Counted, Keep items: <b>' + admN(T[2]) + '</b> (= All Products SOH) · Raw, Keep items, every location: <b>' + admN(T[3]) + '</b> · Navision U-SOH + M-SOH, Keep items: <b>' + admN(nav) + '</b></p></div>' +
    '<div class="adm-card"><div class="adm-table-wrap"><table class="adm-table"><thead><tr><th class="l">Location</th><th class="l">Type</th><th>In SOH</th><th>' + CAT_GROUP_LABEL.KAF + ' counted</th><th>' + CAT_GROUP_LABEL.WOS + ' counted</th><th>Counted</th><th>Raw, Keep items</th><th>Raw, every item</th></tr></thead><tbody>' +
      [...by].map(([l, r]) => '<tr><td class="l mono"><b>' + admEsc(l[0]) + '</b></td><td class="l">' + admEsc(l[1]) + '</td><td>' + (l[2] ? 'Yes' : 'No') + '</td>' + r.map(n).map(v => '<td>' + v + '</td>').join('') + '</tr>').join('') +
      '<tr class="adm-total"><td class="l"><b>Total</b></td><td></td><td></td>' + T.map(v => '<td><b>' + admN(v) + '</b></td>').join('') + '</tr></tbody></table></div></div>';
  document.getElementById('admLedgerXl').onclick = () => ledgerExport(lines, by);
}
function ledgerExport(lines, by){
  const go = () => {
    const wb = XLSX.utils.book_new();
    const sheet = (name, head, rows, widths) => { const ws = XLSX.utils.aoa_to_sheet([head].concat(rows)); ws['!cols'] = widths.map(w => ({ wch: w })); ws['!autofilter'] = { ref: ws['!ref'] }; XLSX.utils.book_append_sheet(wb, ws, name); };
    const desc = it => [it[0], it[4], it[2], ledgerGroup(it[2]), it[3], it[1]];
    sheet('Lines', ['Item Code', 'Description', 'Catg', CAT_GROUP_LABEL.KAF + '/' + CAT_GROUP_LABEL.WOS, 'Department', 'Status', 'Location', 'Location type', 'In SOH', 'Raw qty', 'Counted in SOH'],
      lines.map(({ it, loc, raw, counted }) => desc(it).concat([loc[0], loc[1], loc[2] ? 'Yes' : 'No', raw, counted])), [12, 44, 6, 9, 22, 12, 12, 18, 8, 10, 14]);
    const per = new Map(LEDGER_ITEMS.map(it => [it, [0, 0, 0]]));
    lines.forEach(({ it, loc, raw, counted }) => { const p = per.get(it); p[0] += counted; if(loc[2]) p[1] += raw; p[2] += raw; });
    sheet('Items', ['Item Code', 'Description', 'Catg', CAT_GROUP_LABEL.KAF + '/' + CAT_GROUP_LABEL.WOS, 'Department', 'Status', 'SOH (counted)', 'Raw, In-SOH locations', 'Raw, every location', 'Navision U-SOH', 'Navision M-SOH', 'Navision total', 'Navision - raw every location', 'PO Qty (U-Tot Pending Order Qty)'],
      [...per].map(([it, p]) => desc(it).concat([p[0], p[1], p[2], it[5], it[6], it[5] + it[6], it[5] + it[6] - p[2], it[7] || 0])), [12, 44, 6, 9, 22, 12, 13, 13, 13, 12, 12, 12, 14, 16]);
    sheet('Locations', ['Location', 'Type', 'In SOH', CAT_GROUP_LABEL.KAF + ' counted', CAT_GROUP_LABEL.WOS + ' counted', 'Counted', 'Raw, Keep items', 'Raw, every item'],
      [...by].map(([l, r]) => [l[0], l[1], l[2] ? 'Yes' : 'No'].concat(r)), [14, 18, 8, 12, 12, 12, 14, 14]);
    XLSX.writeFile(wb, 'Stock Ledger ' + STOCK_AS_OF + '.xlsx', { compression: true });
  };
  loadXlsx().then(go, () => uiToast('Could not load the spreadsheet writer.', 'bad'));
}

/* ---------- Sign-ins ---------- */
const ADMIN_SIGNIN_FILTERS = [['all', 'Everyone'], ['week', 'This week'], ['quiet', 'Not in 30 days'], ['never', 'Never'], ['away', 'Outside the UAE']];
function adminSigninsHtml(st){
  if(!st.access) return '<p class="adm-alert">Can’t reach the server. Sign-ins only show on the live site.</p>';
  const P = adminPeople(st), q = (document.getElementById('admSigninQ') || {}).value || '';
  const test = { all: () => true, week: p => p.last && Date.now() - new Date(p.last.t) < 7 * 864e5, quiet: p => p.last && Date.now() - new Date(p.last.t) >= 30 * 864e5,
    never: p => !p.last, away: p => p.last && p.last.country && p.last.country !== 'AE' };
  const count = k => P.filter(test[k]).length;
  const rows = P.filter(test[adminSigninFilter]).filter(p => !q || (p.name + ' ' + p.id + ' ' + admRole(p)).toLowerCase().includes(q.toLowerCase()))
    .sort((a, b) => (b.last ? new Date(b.last.t) : 0) - (a.last ? new Date(a.last.t) : 0) || String(a.name).localeCompare(String(b.name)));
  const tr = p => { const away = p.last && p.last.country && p.last.country !== 'AE';
    return '<tr><td class="l"><span class="adm-av sm">' + admEsc((p.name || p.id).trim().charAt(0).toUpperCase()) + '</span><b>' + admEsc(p.name || p.id) + '</b></td><td class="mono">' + admEsc(p.id) + '</td><td class="l">' + admEsc(admRole(p)) + '</td>' +
      '<td class="l">' + (p.last ? admWhen(p.last.t) : '<span class="adm-muted">Never</span>') + '</td><td class="l">' + (p.last ? admAgo(p.last.t) : '') + '</td>' +
      '<td class="l' + (away ? ' adm-bad' : '') + '">' + (p.last ? admEsc(placeText(p.last)) : '') + '</td><td><span class="adm-pill ' + (p.on ? 'good' : 'bad') + '">' + (p.on ? 'Can sign in' : 'Switched off') + '</span></td></tr>'; };
  const alerts = st.alerts.slice().reverse();
  return admSigninTabs() + '<div class="adm-card"><div class="adm-card-h"><div class="adm-seg" id="admSigninSeg">' + ADMIN_SIGNIN_FILTERS.map(([k, l]) => '<button type="button" data-f="' + k + '" class="' + (k === adminSigninFilter ? 'on' : '') + '">' + l + ' <em>' + count(k) + '</em></button>').join('') + '</div>' +
      '<input id="admSigninQ" class="adm-search" type="search" placeholder="Name, ID or role…" value="' + admEsc(q) + '" autocomplete="off"></div>' +
      '<div class="adm-table-wrap"><table class="adm-table"><thead><tr><th class="l">Name</th><th>ID</th><th class="l">Role</th><th class="l">Last sign-in</th><th class="l">When</th><th class="l">From</th><th>Access</th></tr></thead><tbody>' +
      (rows.length ? rows.map(tr).join('') : '<tr><td colspan="7" class="adm-empty">Nobody matches.</td></tr>') + '</tbody></table></div></div>' +
    '<div class="adm-card"><div class="adm-card-h"><h3>Sign-ins from outside the UAE</h3><span>the latest 50 are kept</span></div>' +
      (alerts.length ? '<div class="adm-table-wrap"><table class="adm-table"><thead><tr><th class="l">Name</th><th>ID</th><th class="l">When</th><th class="l">From</th></tr></thead><tbody>' +
        alerts.map(a => '<tr><td class="l"><b>' + admEsc(a.name || a.id) + '</b></td><td class="mono">' + admEsc(a.id) + '</td><td class="l">' + admWhen(a.t) + ' · ' + admAgo(a.t) + '</td><td class="l adm-bad">' + admEsc(placeText(a)) + '</td></tr>').join('') + '</tbody></table></div>'
        : '<p class="adm-empty">None so far.</p>') +
      '<p class="adm-note">Places: <a href="https://db-ip.com" target="_blank" rel="noopener">IP Geolocation by DB-IP</a>, from the internet address, so emirate or state level, not exact.</p></div>';
}
// Two views: People (last sign-in each) and History (every attempt, from access.php ?signins=N)
let adminSigninView = 'people', admSinData = null;
let admSinF = { q: '', res: '', where: '', from: '', to: '', sort: 'at', dir: -1, page: 0 };
const admSigninTabs = () => '<div class="adm-seg adm-sin-tabs" id="admSinTabs">' + [['people', 'People'], ['history', 'History']].map(([k, l]) => '<button type="button" data-v="' + k + '" class="' + (k === adminSigninView ? 'on' : '') + '">' + l + '</button>').join('') + '</div>';
function adminSigninsPage(st){
  const page = document.getElementById('admPage');
  if(adminSigninView === 'history') adminSigninHistory(st); else { page.innerHTML = adminSigninsHtml(st); adminWireSignins(st); }
  page.querySelectorAll('#admSinTabs button').forEach(b => b.onclick = () => { adminSigninView = b.dataset.v; if(b.dataset.v === 'history') admSinData = null; adminSigninsPage(st); });
}
// 'Mozilla/5.0 (Windows NT 10.0…) … Chrome/…' -> 'Chrome on Windows'
function admDevice(ua){
  if(!ua) return '';
  const b = /Edg\//.test(ua) ? 'Edge' : /OPR\//.test(ua) ? 'Opera' : /SamsungBrowser/.test(ua) ? 'Samsung Internet' : /CriOS|Chrome\//.test(ua) ? 'Chrome' : /FxiOS|Firefox\//.test(ua) ? 'Firefox' : /Safari\//.test(ua) ? 'Safari' : 'A browser';
  const o = /iPhone/.test(ua) ? 'iPhone' : /iPad/.test(ua) ? 'iPad' : /Android/.test(ua) ? 'Android' : /Windows/.test(ua) ? 'Windows' : /Mac OS X|Macintosh/.test(ua) ? 'Mac' : /CrOS/.test(ua) ? 'Chromebook' : /Linux/.test(ua) ? 'Linux' : 'an unknown device';
  return b + ' on ' + o;
}
function adminSigninHistory(st){
  const page = document.getElementById('admPage');
  const load = admSinData ? Promise.resolve(admSinData) : fetch(ACCESS_URL + '?signins=3000&token=' + encodeURIComponent(getAdminPass()), { cache: 'no-store' }).then(r => r.json()).catch(() => null);
  load.then(j => {
    if(adminSection !== 'signins' || adminSigninView !== 'history') return;
    const wire = () => page.querySelectorAll('#admSinTabs button').forEach(b => b.onclick = () => { adminSigninView = b.dataset.v; adminSigninsPage(st); });
    if(!j || j.error){ page.innerHTML = admSigninTabs() + '<p class="adm-alert">' + admEsc(j && j.error ? j.error : 'Can’t reach the server. The sign-in history only works on the live site.') + '</p>'; return wire(); }
    admSinData = j;
    const F = admSinF, all = j.signins.filter(e => admMine(e.id, st.access)), people = {};
    (st.access ? accessPeople(st.access) : EMPLOYEES).forEach(e => { people[String(e.id).toUpperCase()] = e.name || e.id; });
    const name = e => e.name || people[String(e.id).toUpperCase()] || (String(e.id).toUpperCase() === 'ADMIN' ? 'Admin' : '');
    const where = e => !e.country ? 'unknown' : e.country === 'AE' ? 'ae' : 'away';
    const day = e => admLocalDay(e.at), q = F.q.trim().toLowerCase();
    const base = all.filter(e => (!F.from || day(e) >= F.from) && (!F.to || day(e) <= F.to) &&
      (!q || [e.id, name(e), e.ip, placeText(e), admDevice(e.ua), e.why].some(v => String(v || '').toLowerCase().includes(q))));
    const cnt = (k, v) => base.filter(e => k === 'res' ? (v === 'ok' ? e.ok : !e.ok) : where(e) === v).length;
    const SORT = { at: e => e.at, who: e => (name(e) || e.id).toLowerCase(), res: e => (e.ok ? 1 : 0), place: e => placeText(e), dev: e => admDevice(e.ua), ip: e => e.ip || '' };
    const rows = base.filter(e => (!F.res || (F.res === 'ok') === !!e.ok) && (!F.where || where(e) === F.where))
      .sort((a, b) => { const x = SORT[F.sort](a), y = SORT[F.sort](b); return (x < y ? -1 : x > y ? 1 : 0) * F.dir || (a.at < b.at ? 1 : -1); });
    const per = 50, pages = Math.max(1, Math.ceil(rows.length / per)); F.page = Math.min(F.page, pages - 1);
    const shown = rows.slice(F.page * per, F.page * per + per);
    // worth a look: 3+ failures for one ID in the last 24 hours
    const fails = {}; all.forEach(e => { if(!e.ok && Date.now() - Date.parse(e.at) < 864e5){ const k = String(e.id).toUpperCase(); fails[k] = (fails[k] || 0) + 1; } });
    const many = Object.entries(fails).filter(([, n]) => n >= 3).sort((a, b) => b[1] - a[1]);
    const seg = (k, opts) => '<div class="adm-seg" data-k="' + k + '">' + opts.map(([v, l, n]) => '<button type="button" data-v="' + v + '" class="' + (F[k] === v ? 'on' : '') + '">' + l + (n == null ? '' : ' <em>' + admN(n) + '</em>') + '</button>').join('') + '</div>';
    const th = (k, l) => '<th class="l adm-sort' + (F.sort === k ? ' on' : '') + '" data-s="' + k + '">' + l + (F.sort === k ? (F.dir < 0 ? ' ▾' : ' ▴') : '') + '</th>';
    page.innerHTML = admSigninTabs() +
      (many.length ? '<div class="adm-card adm-sin-alert"><b>Worth a look:</b> ' + many.map(([id, n]) => '<button type="button" class="adm-link" data-q="' + admEsc(id) + '">' + admEsc(people[id] ? people[id] + ' (' + id + ')' : id) + '</button> ' + n + ' failed attempts').join(' · ') + ' in the last 24 hours</div>' : '') +
      '<div class="adm-card"><div class="adm-act-tools"><input type="search" id="admSinQ" class="adm-search" placeholder="Name, ID, IP, place or device…" value="' + admEsc(F.q) + '" autocomplete="off">' +
        '<label class="adm-date">From<input type="date" id="admSinFrom" value="' + F.from + '"></label><label class="adm-date">To<input type="date" id="admSinTo" value="' + F.to + '"></label>' +
        '<button type="button" class="adm-btn ghost sm" id="admSinClear">Clear filters</button></div>' +
        '<div class="adm-act-tools">' + seg('res', [['', 'All attempts', base.length], ['ok', 'Signed in', cnt('res', 'ok')], ['fail', 'Failed', cnt('res', 'fail')]]) +
          seg('where', [['', 'Anywhere'], ['ae', 'UAE', cnt('where', 'ae')], ['away', 'Outside the UAE', cnt('where', 'away')], ['unknown', 'Place unknown', cnt('where', 'unknown')]]) +
          '<span class="adm-act-count">' + admN(rows.length) + ' of ' + admN(all.length) + ' attempts</span></div>' +
        (shown.length ? '<div class="adm-table-wrap"><table class="adm-table adm-act"><thead><tr>' + th('at', 'When') + th('who', 'Person') + th('res', 'Result') + th('place', 'Place') + th('dev', 'Device') + th('ip', 'IP address') + '</tr></thead><tbody>' +
          shown.map(e => '<tr><td class="l"><b>' + admWhen(e.at) + '</b><small>' + admAgo(e.at) + '</small></td>' +
            '<td class="l"><b>' + admEsc(name(e) || '—') + '</b><small class="mono">' + admEsc(e.id) + '</small></td>' +
            '<td class="l"><span class="adm-pill ' + (e.ok ? 'good' : 'bad') + '">' + (e.ok ? 'Signed in' : 'Failed') + '</span>' + (e.ok ? '' : '<small>' + admEsc(e.why || '') + (e.src === 'browser' ? ' · reported by the browser' : '') + '</small>') + '</td>' +
            '<td class="l' + (where(e) === 'away' ? ' adm-bad' : '') + '">' + admEsc(placeText(e)) + '</td><td class="l">' + admEsc(admDevice(e.ua) || '—') + '</td><td class="l mono">' + admEsc(e.ip || '') + '</td></tr>').join('') +
          '</tbody></table></div>' : '<p class="adm-empty">' + (all.length ? 'Nothing matches.' : 'Nothing recorded yet. Every sign-in attempt from now on appears here.') + '</p>') +
        (pages > 1 ? '<div class="adm-pager"><button type="button" class="adm-btn ghost sm" id="admSinPrev"' + (F.page ? '' : ' disabled') + '>‹ Previous</button><span>Page ' + (F.page + 1) + ' of ' + pages + '</span><button type="button" class="adm-btn ghost sm" id="admSinNext"' + (F.page < pages - 1 ? '' : ' disabled') + '>Next ›</button></div>' : '') +
      '</div><p class="adm-note">The newest 3,000 attempts are shown. Most people are still on their original password, which is checked in the browser, so those failures are reported by the browser (“reported by the browser”) and someone tampering with the page could hide them. Changed passwords and the admin password are checked, and logged, on the server. Places: <a href="https://db-ip.com" target="_blank" rel="noopener">IP Geolocation by DB-IP</a>, emirate or state level.</p>';
    wire();
    const redraw = () => adminSigninHistory(st);
    const qi = document.getElementById('admSinQ'); let tm = null;
    qi.oninput = () => { clearTimeout(tm); tm = setTimeout(() => { F.q = qi.value; F.page = 0; redraw(); const n = document.getElementById('admSinQ'); n.focus(); n.setSelectionRange(n.value.length, n.value.length); }, 250); };
    document.getElementById('admSinFrom').onchange = e => { F.from = e.target.value; F.page = 0; redraw(); };
    document.getElementById('admSinTo').onchange = e => { F.to = e.target.value; F.page = 0; redraw(); };
    document.getElementById('admSinClear').onclick = () => { admSinF = { q: '', res: '', where: '', from: '', to: '', sort: 'at', dir: -1, page: 0 }; redraw(); };
    page.querySelectorAll('.adm-seg[data-k] button').forEach(b => b.onclick = () => { F[b.parentNode.dataset.k] = b.dataset.v; F.page = 0; redraw(); });
    page.querySelectorAll('th.adm-sort').forEach(h => h.onclick = () => { const k = h.dataset.s; F.dir = F.sort === k ? -F.dir : (k === 'at' ? -1 : 1); F.sort = k; F.page = 0; redraw(); });
    page.querySelectorAll('.adm-sin-alert [data-q]').forEach(b => b.onclick = () => { F.q = b.dataset.q; F.res = 'fail'; F.page = 0; redraw(); });
    const pv = document.getElementById('admSinPrev'), nx = document.getElementById('admSinNext');
    if(pv) pv.onclick = () => { F.page--; redraw(); };
    if(nx) nx.onclick = () => { F.page++; redraw(); };
  });
}
// a sign-in time as the local calendar day, for the date filters
const admLocalDay = t => { const d = new Date(t); return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0'); };
function adminWireSignins(st){
  const page = document.getElementById('admPage');
  page.querySelectorAll('#admSigninSeg button').forEach(b => b.onclick = () => { adminSigninFilter = b.dataset.f; adminSigninsPage(st); });
  const q = document.getElementById('admSigninQ');
  if(q) q.oninput = () => { const pos = q.selectionStart; adminSigninsPage(st); const n = document.getElementById('admSigninQ'); n.focus(); n.setSelectionRange(pos, pos); };
}
