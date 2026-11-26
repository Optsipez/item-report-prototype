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
  refresh: '<path d="M20 11a8 8 0 1 0-2.3 5.7"/><path d="M20 4.5V11h-6.5"/>',
  changes: '<path d="M4 6.5h9M4 12h9M4 17.5h6"/><path d="M18 4v6M15 7h6M15 17.5h6"/>',
  pageacc: '<rect x="4" y="10.5" width="16" height="10" rx="2"/><path d="M8 10.5V7.5a4 4 0 0 1 8 0v3"/><circle cx="12" cy="15.5" r="1.4"/>',
};
const admIcon = k => '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' + ADMIN_ICON[k] + '</svg>';
// k: section; panel/open: an existing panel shown in the main area
const ADMIN_SECTIONS = [
  { k: 'overview', label: 'Overview', group: '', title: 'Overview', sub: 'People, sign-ins and data, at a glance' },
  { k: 'users', label: 'Users', group: 'People', title: 'Users', sub: 'Who can sign in, what each person sees, passwords', panel: 'accessOverlay', open: 'openAccessScreen' },
  { k: 'pageacc', label: 'Page Access', group: 'People', title: 'Page Access', sub: 'Per person: which sheets, and which tables and dashboards in them, they can see' },
  { k: 'signins', label: 'Sign-ins', group: 'People', title: 'Sign-ins', sub: 'When and from where everyone last signed in' },
  { k: 'po', label: 'PO Data', group: 'Data', title: 'Upload PO Data', sub: 'PO Data from IT and Logistics Status from logistics, each when it comes', panel: 'poUpOverlay', open: 'openPoUpload', needsData: true },
  { k: 'cdgsp', label: 'Option CDGSP', group: 'Data', title: 'Upload Option CDGSP', sub: 'Benchmark options per PUDA, for the Option Count page', panel: 'poUpOverlay', open: 'openOptUpload', needsData: true },
  { k: 'refresh', label: 'Refresh Data', group: 'Data', title: 'Refresh data now', sub: 'Bring in a corrected workbook or logistics file from SharePoint outside the automatic windows' },
  { k: 'changes', label: 'Data Changes', group: 'Data', title: 'Data Changes', sub: 'What each data refresh added to and removed from the app: items and pictures' },
  { k: 'pics', label: 'Missing Pictures', group: 'Data', title: 'Missing Pictures', sub: 'Items with no product picture yet; the list empties as pictures are added', panel: 'picsOverlay', open: 'openMissingPics', needsData: true },
];
const ADMIN_PANELS = ['accessOverlay', 'poUpOverlay', 'picsOverlay'];
let adminSection = 'overview', adminState = null, adminLoading = null, adminSigninFilter = 'all';
const admEsc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const admN = v => Number(v || 0).toLocaleString('en-US');
const admRoleName = r => r === 'ceo' ? 'CEO' : r === 'manager' ? 'Manager' : r === 'admin' ? 'Admin' : 'Buyer';
const admRole = e => e.title ? e.title + ' · ' + admRoleName(e.role) + ' access' : admRoleName(e.role);
const admDataLoaded = () => typeof ITEMS !== 'undefined' && typeof STOCK_AS_OF !== 'undefined';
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
    '<aside class="adm-side"><div class="adm-brand"><span class="adm-dot"></span><div><b>Inventory Intelligence</b><small>Admin console</small></div></div>' +
      '<nav class="adm-nav" aria-label="Admin">' + groups + '</nav>' +
      '<div class="adm-me"><span class="adm-avatar">A</span><div class="adm-me-t"><b>Admin</b><small id="admMeSub">Signed in</small></div>' +
        '<button type="button" class="adm-icon-btn" id="admLogout" title="Log out" aria-label="Log out">' + admIcon('logout') + '</button></div></aside>' +
    '<div class="adm-main"><header class="adm-head"><div><h1 id="admTitle"></h1><p id="admSub"></p></div>' +
      '<div class="adm-head-r"><span class="adm-today" id="admToday"></span><button type="button" class="adm-btn ghost" id="admRefresh">' + admIcon('refresh') + 'Refresh</button></div></header>' +
      '<div class="adm-body"><section id="admPage"></section><section id="admHost" class="adm-host"></section></div></div>';
  document.body.appendChild(el);
  el.querySelectorAll('.adm-nav-btn').forEach(b => b.addEventListener('click', () => adminGo(b.dataset.k)));
  el.querySelector('#admLogout').onclick = () => { const b = document.getElementById('logoutBtn'); if(b) b.click(); else location.reload(); };
  el.querySelector('#admRefresh').onclick = () => { adminState = null; adminGo(adminSection); };
  // links inside the pages: data-go="section"
  el.querySelector('#admPage').addEventListener('click', e => { const g = e.target.closest('[data-go]'); if(g) adminGo(g.dataset.go); });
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
function adminLoad(){
  if(adminState) return Promise.resolve(adminState);
  if(adminLoading) return adminLoading;
  const get = url => fetch(url, { cache: 'no-store' }).then(r => r.json()).catch(() => null);
  adminLoading = Promise.all([get(ACCESS_URL), get(ACCESS_URL + '?alerts=0'), get('po-upload.php'), get('option-upload.php')])
    .then(([access, alerts, po, opt]) => { adminLoading = null; adminState = { access, alerts: (alerts && alerts.alerts) || [], po, opt }; return adminState; });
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
  if(S.k === 'pageacc'){ adminLoad().then(st => { if(adminSection === 'pageacc') adminPageAccess(st); }); return; }
  if(S.k === 'changes'){
    fetch('refresh-log.json?t=' + Date.now(), { cache: 'no-store' }).then(r => r.ok ? r.json() : []).catch(() => null)
      .then(log => { if(adminSection === 'changes') page.innerHTML = adminChangesHtml(log); });
    return;
  }
  adminLoad().then(st => { if(adminSection === S.k) page.innerHTML = S.k === 'signins' ? adminSigninsHtml(st) : adminOverviewHtml(st); adminBadges(st); if(S.k === 'signins') adminWireSignins(st); });
}
// The data scripts load after the console shows: redraw what depends on them
function adminDataReady(){
  if(!document.getElementById('adminConsole') || document.getElementById('adminConsole').hidden) return;
  const S = ADMIN_SECTIONS.find(s => s.k === adminSection);
  if(adminSection === 'overview' || adminSection === 'pageacc' || (S && S.panel && !document.getElementById('admHost').dataset.k)) adminGo(adminSection);
}
window.addEventListener('load', adminDataReady);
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
  const row = (name, detail, t, age, go) => '<div class="adm-feed"><i class="adm-dot-s ' + t + '"></i><div class="adm-feed-t"><b>' + name + '</b><small>' + detail + '</small></div><span class="adm-feed-age ' + t + '">' + age + '</span>' +
    (go ? '<button type="button" class="adm-btn sm" data-go="' + go + '">Upload</button>' : '<span></span>') + '</div>';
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
    row('Stock', data ? 'Stock as of ' + admDate(STOCK_AS_OF) + ' · OneDrive import' : 'Loading…', tone(dStock, 1, 3), ageText(dStock)) +
    row('Sales', data ? 'Sales to ' + admDate(SALES_AS_OF) + ' · ' + admN(ITEMS.length) + ' items' : 'Loading…', tone(dSales, 2, 4), ageText(dSales)) +
    row('PO Data (IT)', poText, dPo != null ? tone(dPo, 3, 7) : 'off', ageText(dPo), 'po') +
    row('Logistics Status', logText, dLog != null ? tone(dLog, 7, 14) : 'off', ageText(dLog), 'po') +
    row('Option CDGSP', opt.live ? admEsc(opt.live.name) + ' · ' + admN(opt.live.rows) + ' PUDAs · uploaded ' + admWhen(opt.live.at) : st.opt ? 'Not uploaded yet: Option Count has no benchmark' : 'Server not reached', opt.live ? 'good' : st.opt ? 'bad' : 'off', opt.live ? 'set' : st.opt ? 'missing' : '', 'cdgsp') +
    row('Product pictures', typeof IMG_VER !== 'undefined' ? admN(Object.keys(IMG_VER).length) + ' pictures on the server' +
      (missing ? ' · ' + admN(ITEMS.length - missing.length) + ' match current items · ' + admN(Object.keys(IMG_VER).length - ITEMS.length + missing.length) + ' for items no longer in the list' : '') : 'Loading…', 'good', '') + '</div>';
  // Recent sign-ins
  const recent = P.filter(p => p.last).sort((a, b) => new Date(b.last.t) - new Date(a.last.t)).slice(0, 7);
  const person = p => '<div class="adm-person"><span class="adm-av">' + admEsc((p.name || p.id).trim().charAt(0).toUpperCase()) + '</span><div class="adm-person-t"><b>' + admEsc(p.name || p.id) + '</b><small>' + admEsc(admRole(p)) + ' · ' + admEsc(placeText(p.last)) + '</small></div>' +
    '<span class="adm-person-w' + (p.last.country && p.last.country !== 'AE' ? ' bad' : '') + '" title="' + admEsc(admWhen(p.last.t)) + '">' + admAgo(p.last.t) + '</span></div>';
  const signins = '<div class="adm-card"><div class="adm-card-h"><h3>Latest sign-ins</h3><button type="button" class="adm-link" data-go="signins">See everyone →</button></div>' +
    (offline ? '<p class="adm-empty">Can’t reach the server. Sign-ins only show on the live site.</p>' : recent.length ? recent.map(person).join('') : '<p class="adm-empty">No sign-ins recorded yet.</p>') + '</div>';
  // Needs attention: one line each, with where to fix it
  const todo = [];
  if(dStock != null && dStock > 1) todo.push(['warn', 'Stock data is ' + ageText(dStock), 'Run the OneDrive import on the PC', null]);
  if(dPo != null && dPo > 7) todo.push(['warn', 'The PO file is ' + ageText(dPo), 'IT’s workbook hasn’t brought new PO data; check with IT, or upload it by hand', 'po']);
  if(dLog != null && dLog > 7) todo.push(['warn', 'Logistics Status is ' + ageText(dLog), 'Logistics haven’t saved a new PO Logistic Status on SharePoint; ask them, or upload it by hand', 'po']);
  if(st.opt && !opt.live) todo.push(['bad', 'Option CDGSP not uploaded', 'Option Count shows no benchmark until it is', 'cdgsp']);
  away30.slice(-3).reverse().forEach(a => todo.push(['bad', admEsc(a.name || a.id) + ' signed in from ' + admEsc(placeText(a)), admWhen(a.t), 'signins']));
  const off = P.filter(p => !p.on);
  if(off.length) todo.push(['off', admN(off.length) + ' ' + (off.length === 1 ? 'person is' : 'people are') + ' switched off', off.slice(0, 4).map(p => admEsc(p.name || p.id)).join(', ') + (off.length > 4 ? '…' : ''), 'users']);
  const never = P.filter(p => !p.last);
  if(never.length) todo.push(['off', admN(never.length) + ' never signed in', never.slice(0, 4).map(p => admEsc(p.name || p.id)).join(', ') + (never.length > 4 ? '…' : ''), 'signins']);
  if(missing){ const live = missing.filter(i => 'ACK'.includes(i['Current Plan Code'] || '?')).length; if(live) todo.push(['warn', admN(live) + ' items on sale have no picture', 'CPC A, C and K', 'pics']); }
  const attention = '<div class="adm-card"><div class="adm-card-h"><h3>Needs attention</h3><span>' + (todo.length ? todo.length + (todo.length === 1 ? ' item' : ' items') : 'all clear') + '</span></div>' +
    (todo.length ? todo.map(([t, a, b, go]) => '<div class="adm-todo"><i class="adm-dot-s ' + t + '"></i><div><b>' + a + '</b><small>' + b + '</small></div>' + (go ? '<button type="button" class="adm-link" data-go="' + go + '">Open →</button>' : '<span></span>') + '</div>').join('') : '<p class="adm-empty">Nothing needs attention.</p>') + '</div>';
  return (offline ? '<p class="adm-alert">Can’t reach the server, so people, sign-ins and uploads can’t be shown. They only work on the live site.</p>' : '') +
    kpis + '<div class="adm-grid"><div class="adm-col">' + attention + '</div><div class="adm-col">' + signins + '</div></div>' + feeds;
}

/* ---------- Page Access ----------
   One person at a time: a Yes/No per sheet (ACC_TREE in auth.js) and per table /
   dashboard in it. Only the No's are saved (access.php action "view"), so anything
   added to the app later starts as Yes. A sheet set to No hides it whole; its tables
   keep their own settings for when it's switched back on. */
let admAccWho = '', admAccOpen = new Set();
function adminPageAccess(st){
  const page = document.getElementById('admPage');
  const A = st.access || {}, people = accessPeople(A);
  if(!st.access){ page.innerHTML = '<p class="adm-alert">Can’t reach the server. Page Access only works on the live site.</p>'; return; }
  if(!people.some(e => e.id === admAccWho)) admAccWho = people.length ? people[0].id : '';
  const offOf = id => ((A.view || {})[String(id).toUpperCase()] || []).slice();
  const off = offOf(admAccWho), on = k => !off.includes(k);
  const sw = (k, yes, dis) => '<button type="button" class="adm-acc-sw' + (yes ? ' on' : '') + '" data-k="' + k + '"' + (dis ? ' disabled' : '') + ' aria-pressed="' + yes + '">' + (yes ? 'Yes' : 'No') + '</button>';
  const opt = (sel) => people.map(e => '<option value="' + admEsc(e.id) + '"' + (e.id === sel ? ' selected' : '') + '>' + admEsc((e.name || e.id) + ' · ' + e.id + ' · ' + admRole(e)) + '</option>').join('');
  const nOff = id => offOf(id).length;
  page.innerHTML = '<div class="adm-card"><div class="adm-acc-top">' +
      '<label>Person<select id="admAccWho">' + opt(admAccWho) + '</select></label>' +
      '<label>Copy settings from<select id="admAccFrom"><option value="">Pick a person…</option>' + people.filter(e => e.id !== admAccWho).map(e => '<option value="' + admEsc(e.id) + '">' + admEsc((e.name || e.id) + ' · ' + e.id + (nOff(e.id) ? ' (' + nOff(e.id) + ' off)' : ' (all Yes)')) + '</option>').join('') + '</select></label>' +
      '<button type="button" class="adm-btn ghost sm" id="admAccCopy">Copy</button>' +
      '<button type="button" class="adm-btn ghost sm" id="admAccAll"' + (off.length ? '' : ' disabled') + '>Everything Yes</button>' +
      '<span class="adm-acc-sum">' + (off.length ? admN(off.length) + ' switched off' : 'Sees everything') + '</span></div>' +
    '<p class="adm-note">Changes reach the person on their next page change or refresh. Everything is set here now: the old Vendor names, Export, FOB, L-Cost and COGS &amp; Margin AED switches have moved in, sheet by sheet. Every sheet now has its columns here; the discount-banding tables on the Stock Dashboard switch as a whole.</p></div>' +
    ACC_TREE.map(P => {
      const pOn = on(P.k);
      return '<div class="adm-card adm-acc-sheet' + (pOn ? '' : ' off') + '"><div class="adm-acc-row adm-acc-head"><b>' + admEsc(P.label) + '</b>' + sw(P.k, pOn) + '</div>' +
        (P.items.length ? P.items.map(([k, l]) => '<div class="adm-acc-row"><span>' + admEsc(l) + '</span>' + sw(P.k + '.' + k, on(P.k + '.' + k), !pOn) + '</div>').join('')
          : P.cols ? '' : '<p class="adm-acc-one">One table: the sheet switch covers it.</p>') +
        (P.cols ? (() => { const G = P.cols(), keys = G.flatMap(g => g.cols.map(c => c[0])), nOffC = keys.filter(k => !on(k)).length;
          return '<details class="adm-acc-cols"' + (admAccOpen.has(P.k) ? ' open' : '') + ' data-sheet="' + P.k + '"><summary>Columns <em>' + admN(keys.length) + (nOffC ? ' · ' + admN(nOffC) + ' off' : ' · all Yes') + '</em></summary>' +
            G.map(g => '<p class="adm-acc-grp">' + admEsc(g.title) + '</p>' + g.cols.map(([k, l]) => '<div class="adm-acc-row"><span>' + admEsc(l) + '</span>' + sw(k, on(k), !pOn) + '</div>').join('')).join('') + '</details>'; })() : '') + '</div>';
    }).join('');
  const save = list => {
    page.querySelectorAll('.adm-acc-sw, #admAccCopy, #admAccAll').forEach(b => { b.disabled = true; });
    fetch(ACCESS_URL, { method: 'POST', cache: 'no-store', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ token: getAdminPass(), action: 'view', id: admAccWho, off: list }) })
      .then(r => r.json()).then(j => { if(j.error) throw new Error(j.error); st.access = j; adminPageAccess(st); })
      .catch(e => { alert(e.message || 'Could not save'); adminPageAccess(st); });
  };
  page.querySelectorAll('.adm-acc-cols').forEach(d => d.addEventListener('toggle', () => { if(d.open) admAccOpen.add(d.dataset.sheet); else admAccOpen.delete(d.dataset.sheet); }));
  page.querySelector('#admAccWho').onchange = e => { admAccWho = e.target.value; adminPageAccess(st); };
  page.querySelector('#admAccCopy').onclick = () => { const f = page.querySelector('#admAccFrom').value; if(f) save(offOf(f)); };
  page.querySelector('#admAccAll').onclick = () => save([]);
  page.querySelectorAll('.adm-acc-sw').forEach(b => b.onclick = () => { const k = b.dataset.k; save(on(k) ? off.concat(k) : off.filter(x => x !== k)); });
}

/* ---------- Refresh Data ----------
   "Refresh now" leaves a request on the server (access.php, action refreshNow).
   tools/auto_refresh.py looks for it every 15 min, all day, and then imports the
   latest workbook + logistics file from SharePoint, even outside 07:30-09:00 and
   13:00-14:00. Its progress shows in refresh-status.json, the same file behind
   the users' "Data refreshed" popup. */
let admRefreshTimer = null;
function adminRefreshPage(){
  const page = document.getElementById('admPage');
  const get = url => fetch(url, { cache: 'no-store' }).then(r => r.ok ? r.json() : null).catch(() => null);
  clearTimeout(admRefreshTimer);
  Promise.all([get(ACCESS_URL + '?refresh=1'), get('refresh-status.json?t=' + Date.now()), get('refresh-log.json?t=' + Date.now())]).then(([req, st, log]) => {
    if(adminSection !== 'refresh') return;
    const asked = req && req.request, running = st && st.state === 'running' && Date.now() - Date.parse(st.since) < 3600000;
    const last = log && log[0];
    const time = t => new Date(t).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' });
    const now = !req ? ['bad', 'Can’t reach the server. Refresh now only works on the live site.']
      : running ? ['warn', 'A refresh is running now (started ' + time(st.since) + '). It takes about 10–15 minutes.']
      : asked ? ['warn', 'Asked at ' + time(asked) + '. Waiting for the refresh to start: it checks every 15 minutes.']
      : ['good', 'Nothing waiting.'];
    page.innerHTML = '<div class="adm-card"><div class="adm-card-h"><h3>Refresh now</h3><span>' + (last ? 'last refresh live ' + admWhen(last.at) + ' (' + admAgo(last.at) + ')' : '') + '</span></div>' +
      '<p class="adm-refresh-now"><span class="adm-pill ' + now[0] + '">' + (now[0] === 'good' ? 'Ready' : now[0] === 'warn' ? 'In progress' : 'Offline') + '</span> ' + admEsc(now[1]) + '</p>' +
      '<button type="button" class="adm-btn" id="admRefreshNow"' + (!req || asked || running ? ' disabled' : '') + '>' + admIcon('refresh') + 'Refresh now</button>' +
      '<p class="adm-note">Use this when IT or logistics saved a corrected file on SharePoint after the automatic windows (07:30–09:00 and 13:00–14:00). ' +
      'Within 15 minutes the latest workbook and PO Logistic Status are imported from SharePoint, checked and put live, about 10–15 minutes in all, and signed-in users get the usual “Data refreshed” note. ' +
      'Save the file on SharePoint first. The refresh runs on the PC that does the automatic refreshes, so that PC must be switched on.</p></div>';
    const btn = document.getElementById('admRefreshNow');
    if(btn) btn.onclick = () => {
      btn.disabled = true;
      fetch(ACCESS_URL, { method: 'POST', cache: 'no-store', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ token: getAdminPass(), action: 'refreshNow' }) })
        .then(r => r.json()).then(j => { if(j.error) throw new Error(j.error); adminRefreshPage(); })
        .catch(e => { btn.disabled = false; alert(e.message || 'Could not reach the server'); });
    };
    if(asked || running) admRefreshTimer = setTimeout(() => { if(adminSection === 'refresh') adminRefreshPage(); }, 30000);   // follow it until it's done
  });
}

/* ---------- Data Changes ----------
   refresh-log.json, written by tools/refresh_log.py on every data refresh:
   newest run first; per run the items and pictures added and removed. */
function adminChangesHtml(log){
  if(log === null) return '<p class="adm-alert">Can’t load the change log.</p>';
  if(!log.length) return '<div class="adm-card"><p class="adm-empty">No data refresh recorded yet.</p></div>';
  const chip = (n, label, tone) => '<span class="adm-pill ' + (n ? tone : 'off') + '">' + (tone === 'good' ? '+' : tone === 'bad' ? '−' : '') + admN(n) + ' ' + label + '</span>';
  const list = (title, rows, cols, empty) => '<div class="adm-chg-list"><h4>' + title + ' <em>' + admN(rows.length) + '</em></h4>' +
    (rows.length ? '<div class="adm-table-wrap"><table class="adm-table"><thead><tr>' + cols.map((c, i) => '<th' + (i === 1 ? ' class="l"' : '') + '>' + c + '</th>').join('') + '</tr></thead><tbody>' +
      rows.map(r => '<tr>' + r.map((v, i) => '<td' + (i === 0 ? ' class="mono"' : i === 1 ? ' class="l"' : '') + '>' + (i === 0 ? '<b>' + admEsc(v) + '</b>' : admEsc(v)) + '</td>').join('') + '</tr>').join('') + '</tbody></table></div>'
      : '<p class="adm-empty">' + empty + '</p>') + '</div>';
  const IC = ['Code', 'Description', 'CPC', 'Department'], PC = ['Code', 'Description'];
  return log.map((e, i) => {
    const it = e.items, pi = e.pictures;
    return '<details class="adm-card adm-chg"' + (i === 0 ? ' open' : '') + '><summary class="adm-card-h"><div><h3>' + admWhen(e.at) + (i === 0 ? ' <span class="adm-pill good">Latest</span>' : '') + '</h3><small>' + admEsc(e.source) + '</small></div>' +
        '<div class="adm-chg-chips">' + chip(it.added.length, 'items', 'good') + chip(it.removed.length, 'items', 'bad') + chip(pi.added.length, 'pictures', 'good') + chip(pi.removed.length, 'pictures', 'bad') +
        (pi.replaced.length ? chip(pi.replaced.length, 'replaced', 'warn') : '') + '</div></summary>' +
      '<p class="adm-chg-sum">Items ' + admN(it.before) + ' → <b>' + admN(it.after) + '</b> · Pictures ' + admN(pi.before) + ' → <b>' + admN(pi.after) + '</b></p>' +
      '<div class="adm-chg-grid">' + list('Items added', it.added, IC, 'No new items') + list('Items removed', it.removed, IC, 'No items removed') +
        list('Pictures added', pi.added, PC, 'No new pictures') + list('Pictures removed', pi.removed, PC, 'No pictures removed') +
        (pi.replaced.length ? list('Pictures replaced', pi.replaced, PC, '') : '') + '</div></details>';
  }).join('');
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
  return '<div class="adm-card"><div class="adm-card-h"><div class="adm-seg" id="admSigninSeg">' + ADMIN_SIGNIN_FILTERS.map(([k, l]) => '<button type="button" data-f="' + k + '" class="' + (k === adminSigninFilter ? 'on' : '') + '">' + l + ' <em>' + count(k) + '</em></button>').join('') + '</div>' +
      '<input id="admSigninQ" class="adm-search" type="search" placeholder="Name, ID or role…" value="' + admEsc(q) + '" autocomplete="off"></div>' +
      '<div class="adm-table-wrap"><table class="adm-table"><thead><tr><th class="l">Name</th><th>ID</th><th class="l">Role</th><th class="l">Last sign-in</th><th class="l">When</th><th class="l">From</th><th>Access</th></tr></thead><tbody>' +
      (rows.length ? rows.map(tr).join('') : '<tr><td colspan="7" class="adm-empty">Nobody matches.</td></tr>') + '</tbody></table></div></div>' +
    '<div class="adm-card"><div class="adm-card-h"><h3>Sign-ins from outside the UAE</h3><span>the latest 50 are kept</span></div>' +
      (alerts.length ? '<div class="adm-table-wrap"><table class="adm-table"><thead><tr><th class="l">Name</th><th>ID</th><th class="l">When</th><th class="l">From</th></tr></thead><tbody>' +
        alerts.map(a => '<tr><td class="l"><b>' + admEsc(a.name || a.id) + '</b></td><td class="mono">' + admEsc(a.id) + '</td><td class="l">' + admWhen(a.t) + ' · ' + admAgo(a.t) + '</td><td class="l adm-bad">' + admEsc(placeText(a)) + '</td></tr>').join('') + '</tbody></table></div>'
        : '<p class="adm-empty">None so far.</p>') +
      '<p class="adm-note">Places: <a href="https://db-ip.com" target="_blank" rel="noopener">IP Geolocation by DB-IP</a>, from the internet address, so emirate or state level, not exact.</p></div>';
}
function adminWireSignins(st){
  const page = document.getElementById('admPage');
  page.querySelectorAll('#admSigninSeg button').forEach(b => b.onclick = () => { adminSigninFilter = b.dataset.f; page.innerHTML = adminSigninsHtml(st); adminWireSignins(st); });
  const q = document.getElementById('admSigninQ');
  if(q) q.oninput = () => { const pos = q.selectionStart; page.innerHTML = adminSigninsHtml(st); adminWireSignins(st); const n = document.getElementById('admSigninQ'); n.focus(); n.setSelectionRange(pos, pos); };
}
