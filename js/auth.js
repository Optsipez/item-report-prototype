/* ============================================================
   LOGIN GATE — employee ID + password, role-based (buyer / manager /
   ceo). This app is static (no backend — data.js ships the whole
   dataset straight to the browser), so this is NOT real security:
   anyone who opens this file or the browser's dev tools can read the
   credentials and the data regardless of login state. It's a
   lightweight gate to keep casual/wrong-department access out and
   route each role to the right view — nothing more.

   Each entry can carry a display name (shown in the top bar as
   "ID · Name"); leave it '' to show the role instead.

   EDIT EMPLOYEES BELOW with the real employee IDs and passwords
   before real use — these are placeholders. Every Buyer ID shares one
   password; Manager 1 and CEO each have their own. Role names used
   elsewhere (see activeColumnLayout() in app.js): 'buyer', 'manager',
   'ceo'.
   ============================================================ */
const EMPLOYEES = [
  { id: '3068', name: 'Dyan', password: 'Buy@4567', role: 'buyer' },
  { id: '3067', name: 'Zindy', password: 'Buy@4567', role: 'buyer' },
  { id: '3055', name: 'Manily', password: 'Buy@4567', role: 'buyer' },
  { id: '3066', name: 'Fred', password: 'Buy@4567', role: 'buyer' },
  { id: '7191', name: 'Cris', password: 'Buy@4567', role: 'buyer' },
  { id: '3065', name: 'Angel', password: 'Buy@4567', role: 'buyer' },
  { id: '7448', name: 'Priyanka', password: 'Buy@4567', role: 'buyer' },
  { id: '3014', name: 'Jenny', password: 'Buy@4567', role: 'buyer' },
  { id: '3060', name: 'Alka', password: 'Buy@4567', role: 'buyer' },
  { id: '3039', name: 'Jane', password: 'Buy@4567', role: 'buyer' },
  { id: '3035', name: 'Chell', password: 'Buy@4567', role: 'buyer' },
  { id: '3082', name: 'Marifor', password: 'Buy@4567', role: 'buyer' },
  { id: '4027', name: 'Yahya', password: 'Buy@4567', role: 'buyer' },
  // add/remove Buyer IDs here, same password as the ones above
  { id: '3111', name: 'Javaid', password: 'Jav@1113', role: 'manager', biz: 'both' },   // both: 2XL and OC Home (user, 11-Dec-2026)
  { id: 'CEO', name: 'CEO', password: 'CEO', role: 'ceo' },
  // OC Home (user, 10-Dec-2026): biz 'oc' signs in to OC's data (oc/js/). Placeholder until the real OC list comes.
  { id: 'OC1', name: 'OC Test', password: 'Oc@1234', role: 'manager', biz: 'oc' },
  // The admin's login is not here: only the server knows its password (access.php)
];

// Asked before every Excel/PDF export (withExportPassword in app.js), same for
// every role. Like the logins above, this is a gate and not real security.
const EXPORT_PASSWORD = 'export@2xl';

// Who may sign in is switched yes/no by the admin (User Access on the menu)
// and kept on the server by access.php, so it applies without a code change.
// Checked at sign-in and on every page load, so a "no" signs someone out the
// next time they open or refresh the app. If the server can't be reached (a
// local copy, PHP down) everyone with a valid password gets in. Like the
// passwords, a gate, not real security.
const ACCESS_URL = 'access.php';
// Vendor code -> name lookup (Menu tiles screen + top of All Products, user 15/17-Dec-2026): one exact code, one name,
// for EVERYONE -- buyers included, even with every Vendor names switch off.
function wireVendorLookup(vin, vout){
  if(!vin || !vout) return;
  vin.oninput = () => {
    const q = vin.value.trim().toUpperCase(), code = /^\d+$/.test(q) ? 'V' + q.padStart(4, '0') : q;   // "1892" finds V1892
    if(!q){ vout.textContent = ''; vout.className = ''; return; }
    if(typeof VENDOR_CODE_TO_NAME === 'undefined'){ vout.textContent = 'Still loading the data…'; vout.className = 'none'; return; }
    const name = VENDOR_CODE_TO_NAME[code];
    vout.textContent = name ? code + ' · ' + name : 'No vendor with code ' + q;
    vout.className = name ? 'hit' : 'none';
    vout.title = vout.textContent;   // a long name is cut short with … in a tight toolbar
  };
  vin.oninput();
  // Leaving the lookup clears it (user, 18-Dec-2026): a click outside its box, or Tab / Esc out of the field.
  // A click on the name inside the box keeps it, so the name can still be selected and copied.
  if(vin.dataset.clears) return;   // the Menu wires its box again on every render
  vin.dataset.clears = '1';
  const box = vin.parentElement, clear = () => { if(vin.value){ vin.value = ''; vin.oninput(); } };
  document.addEventListener('mousedown', e => { if(!box.contains(e.target)) clear(); });
  vin.addEventListener('focusout', e => { if(e.relatedTarget && !box.contains(e.relatedTarget)) clear(); });
}
function checkAccess(id){
  return fetch(ACCESS_URL + '?id=' + encodeURIComponent(id), { cache: 'no-store' })
    .then(r => { if(!r.ok) throw 0; return r.json(); }).catch(() => ({ allowed: true, offline: true }));   // offline: no answer, keep the switches already held
}
// Sign-in: the server says whether this person is switched off and, if the
// admin has changed their password, whether it matches. Not changed -> the
// password in EMPLOYEES. Server unreachable -> EMPLOYEES only, as before.
function checkLogin(id, password){
  return fetch(ACCESS_URL, { method: 'POST', cache: 'no-store', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ action: 'login', id, password }) })
    .then(r => r.json()).catch(() => ({ allowed: true, changed: false }));
}
const ACCESS_OFF_MSG = 'Your access is switched off. Please ask the admin.';
// After a sign-in the server notes where it came from (country, emirate/state,
// from the IP address); User Access shows it per person.
// A failed sign-in the server didn't check itself (original passwords are checked here), for the
// admin's sign-in history. Best effort: nothing waits for it.
function reportSignInFailed(id, why){
  fetch(ACCESS_URL, { method: 'POST', cache: 'no-store', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ action: 'signinFailed', id, why }) }).catch(() => {});
}
function recordSignIn(id){
  fetch(ACCESS_URL, { method: 'POST', cache: 'no-store', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ action: 'signedin', id }) }).catch(() => {});
}
const placeText = p => {
  if(!p || !p.country) return 'place unknown';
  let c = p.country;
  try { c = new Intl.DisplayNames(['en'], { type: 'region' }).of(p.country) || c; } catch(e){}
  return (p.region ? p.region + ', ' : '') + c;
};
const whenText = t => new Date(t).toLocaleString('en-GB', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });
// Sign-ins from outside the UAE pop up for Javaid and the admin account while
// they have the app open: checked every minute and on every page change. Each
// shows once per person (the last one seen is remembered in this browser).
const SIGNIN_ALERT_IDS = ['3111'];
let signInAlertTimer = null;
function checkSignInAlerts(){
  if(!CURRENT_EMPLOYEE_ID || !(CURRENT_ROLE === 'admin' || SIGNIN_ALERT_IDS.includes(CURRENT_EMPLOYEE_ID))) return;
  if(!signInAlertTimer) signInAlertTimer = setInterval(checkSignInAlerts, 60000);
  const key = 'signInAlertSeen:' + CURRENT_EMPLOYEE_ID;
  let seen = 0;
  try { seen = Number(localStorage.getItem(key)) || 0; } catch(e){}
  fetch(ACCESS_URL + '?alerts=' + seen, { cache: 'no-store' }).then(r => r.json()).then(j => {
    const list = (j.alerts || []).slice(-5);
    if(!list.length) return;
    try { localStorage.setItem(key, String(list[list.length - 1].n)); } catch(e){}
    let box = document.getElementById('signInAlerts');
    if(!box){ box = document.createElement('div'); box.id = 'signInAlerts'; box.className = 'signin-alerts'; document.body.appendChild(box); }
    list.forEach(a => {
      const emp = findEmployee(a.id), nm = a.name || (emp && emp.name), who = nm ? nm + ' (' + a.id + ')' : a.id;
      const el = document.createElement('div');
      el.className = 'signin-alert'; el.setAttribute('role', 'alert');
      el.innerHTML = '<b>Sign-in from outside the UAE</b><span></span><button type="button" aria-label="Close">&times;</button>';
      el.querySelector('span').textContent = who + ' · ' + placeText(a) + ' · ' + whenText(a.t);
      el.querySelector('button').onclick = () => el.remove();
      box.appendChild(el);
    });
  }).catch(() => {});
}
// Data refresh popup (top right, signed-in people only). The scheduled refresh
// (tools/auto_refresh.py) writes refresh-status.json on the server: state
// "running" while a new file is being imported, and `done` = the id of the
// last refresh that went live. A `done` different from the one this page
// loaded with means the page is showing old data.
let refreshSeen, refreshTimer = null, refreshClosed = '';   // refreshClosed: the note closed by hand, not shown again
function checkRefreshStatus(){
  if(!refreshTimer) refreshTimer = setInterval(() => { checkRefreshStatus(); signOutIfSwitchedOff(); }, 60000);   // a person switched off or removed is signed out within a minute
  fetch('refresh-status.json?t=' + Date.now(), { cache: 'no-store' }).then(r => r.ok ? r.json() : {}).then(j => {   // no file yet = nothing refreshed yet
    if(refreshSeen === undefined) refreshSeen = j.done || '';
    const running = j.state === 'running' && Date.now() - Date.parse(j.since) < 3600000;   // a run that died doesn't stay "running"
    const state = !CURRENT_EMPLOYEE_ID ? null : j.done && j.done !== refreshSeen ? 'done' : running ? 'running' : null;
    let el = document.getElementById('refreshNote');
    const key = state + (j.done || '');
    if(!state || refreshClosed === key){ if(el) el.remove(); return; }
    if(el && el.dataset.state === state) return;
    if(!el){ el = document.createElement('div'); el.id = 'refreshNote'; el.setAttribute('role', 'status'); document.body.appendChild(el); }
    el.dataset.state = state; el.className = 'refresh-note refresh-' + state;
    el.innerHTML = state === 'done' ? '<div><b>Data refreshed</b><span>You stay on this page' + (CURRENT_ROLE === 'admin' ? '' : ', with your filters') + '</span></div><button type="button" class="refresh-go">Show new data</button><button type="button" class="refresh-x" aria-label="Close">&times;</button>'
                                    : '<div><b>New data being refreshed</b><span>This can take up to 30 minutes</span></div><button type="button" class="refresh-x" aria-label="Close">&times;</button>';
    el.querySelector('.refresh-x').onclick = () => { refreshClosed = key; el.remove(); };
    const go = el.querySelector('.refresh-go');
    if(go) go.onclick = () => location.reload();
  }).catch(() => {});
}
function signOutIfSwitchedOff(){
  const id = CURRENT_EMPLOYEE_ID;
  if(!id) return;
  checkAccess(id).then(j => {
    if(CURRENT_EMPLOYEE_ID !== id) return;
    if(j.allowed !== false){ if(!j.offline) setPerms(j); return; }
    clearSession();
    CURRENT_ROLE = null; CURRENT_EMPLOYEE_ID = null; CURRENT_EMPLOYEE_NAME = ''; CURRENT_PERMS = permsFrom(null);
    hidePrimaryOverlay();
    showLoginOverlay(ACCESS_OFF_MSG);
  });
}

let CURRENT_ROLE = null;
let CURRENT_EMPLOYEE_ID = null;
let CURRENT_EMPLOYEE_NAME = '';
// Per person, switched by the admin in User Access (access.php): sees vendor names,
// may export. null = not set, so the default: vendor names for everyone but buyers,
// export, FOB and L-Cost for everyone. The admin always has all. A gate, not real security.
const PERM_KEYS = ['vendor', 'export', 'fob', 'lcost', 'cogs'];
let CURRENT_PERMS = { vendor: null, export: null, fob: null, lcost: null, cogs: null, off: [] };
// Since Page Access (26-Nov-2026) these read the sheet on screen's own switch; the old
// per-person Vendor names / Export / COGS switches are gone from the Users page.
function accSheet(){
  const h = decodeURIComponent(location.hash.replace(/^#/, ''));
  if(h === '' || h === 'dashboard') return 'dashboard';
  if(h.indexOf('item=') === 0 || h === 'lookup') return 'lookup';
  if(h.indexOf('po=') === 0 || h.indexOf('podata') === 0) return 'podata';
  return { pictures: 'gallery', simpim: 'simpim', options: 'options', sales: 'sales', compare: 'compare', trip: 'trip', cpcfix: 'cpcfix', salessum: 'salessum', review: 'review', ranges: 'ranges' }[h] || 'all';
}
const ACC_VENDOR_KEY = { all: 'all.c.vendorname', podata: 'podata.c.vendorname', lookup: 'lookup.f.vendorname' };
function canSeeVendorName(){ const s = accSheet(); return CURRENT_ROLE === 'admin' || canSeeAcc(ACC_VENDOR_KEY[s] || s + '.vendorname'); }
function canExport(){ return CURRENT_ROLE === 'admin' || canSeeAcc(accSheet() + '.export'); }
function canSeeFob(){ return CURRENT_ROLE === 'admin' || CURRENT_PERMS.fob !== false; }
function canSeeLCost(){ return CURRENT_ROLE === 'admin' || CURRENT_PERMS.lcost !== false; }
// COGS & Margin AED (Sales Dashboard, Compare; Margin % stays): not set = everyone but buyers
function canSeeCogs(){ return CURRENT_ROLE === 'admin' || canSeeAcc('sales.cogs'); }
const permsFrom = j => Object.assign(Object.fromEntries(PERM_KEYS.map(k => [k, j && typeof j[k] === 'boolean' ? j[k] : null])), { off: j && Array.isArray(j.off) ? j.off.filter(k => typeof k === 'string') : [] });

/* Page Access (admin console, user's call 26-Nov-2026): per person, Yes/No for each
   sheet and each table / dashboard in it (columns come in later stages). Only the
   No's are stored (access.php "view"), so anything new starts as Yes. A sheet's key
   is its route ('dashboard', 'sales' ...); a table's is 'sheet.table'. Hiding: the
   tagged elements get display:none from one generated style sheet (accApplyStyle);
   tabs and tiles are left out where they're built. A gate, not real security. */
const ACC_TREE = [
  { k: 'dashboard', label: 'Stock Dashboard', items: [['reorder', 'Needs attention: Reorder now'], ['oos', 'Needs attention: Out of stock, no PO'], ['late', 'Needs attention: Late POs'], ['over', 'Needs attention: Overstock / slow'],
      ['trading', 'How it’s trading'], ['rising', 'Rising'], ['falling', 'Falling'], ['landing', 'Landing soon'], ['expired', 'POs Expired'], ['bands', 'Discount banding tables'], ['export', 'Export to Excel buttons']],
    cols: () => typeof DASH_ACC_COLS === 'undefined' ? [] : DASH_ACC_COLS.map(([t, title, cols]) => ({ title, cols: cols.map(([k, l]) => ['dashboard.' + t + '.c.' + k, l]) }))
      .concat([{ title: 'Vendor names', cols: [['dashboard.vendorname', 'Vendor names (tables, filters, exports)']] }]) },
  { k: 'simpim', label: 'SIM PIM Summary', items: [['chart', 'Stock cover and balance graphs'], ['main', 'SIM PIM table'], ['vendorname', 'Vendor names (filters and headings)']],
    cols: () => [{ title: 'SIM PIM table columns', cols: [['simpim.main.c.stock.qty', 'Stock · Qty'], ['simpim.main.c.stock.cost', 'Stock · Cost'], ['simpim.main.c.onorder.qty', 'On order · Qty'], ['simpim.main.c.onorder.pocost', 'On order · PO Cost'], ['simpim.main.c.avgsalesmonth.qty', 'Avg sales / month · Qty'], ['simpim.main.c.avgsalesmonth.cogs', 'Avg sales / month · COGS'], ['simpim.main.c.consmattress.calculatedcogs', 'Cons + Mattress · Calculated COGS'], ['simpim.main.c.simmonths.qty', 'SIM · Qty'], ['simpim.main.c.simmonths.value', 'SIM · Value'], ['simpim.main.c.pimmonths.qty', 'PIM · Qty'], ['simpim.main.c.pimmonths.value', 'PIM · Value'], ['simpim.main.c.contribution.ofstock', 'Contribution · % of stock'], ['simpim.main.c.contribution.ofsales', 'Contribution · % of sales']] }] },
  { k: 'options', label: 'Option Count', items: [['vendorname', 'Vendor names (filters and headings)']],
    cols: () => [{ title: 'Columns', cols: [['options.table.c.stocksales.items', 'Items'], ['options.table.c.stocksales.soh', 'SOH'], ['options.table.c.stocksales.onorder', 'On order'], ['options.table.c.stocksales.avgsold', 'Avg sold'], ['options.table.c.stocksales.3mavg', '3M Avg'], ['options.table.c.options.avbloptions', 'Avbl options'], ['options.table.c.options.benchmark', 'Benchmark'], ['options.table.c.options.need', 'Over / short'], ['options.table.c.covermonths.sim3m', 'SIM@3M'], ['options.table.c.covermonths.sim', 'SIM'], ['options.table.c.covermonths.pim', 'PIM'], ['options.table.c.covermonths.baltoarrange', 'Bal Options 2 arrange']] },
      { title: 'Month-by-month blocks (one switch each)', cols: [['options.table.g.upcomingorderoptions', 'Upcoming order options'], ['options.table.g.futureorderoptionspendingbyeta', 'Future order options'], ['options.table.g.upcomingorderqty', 'Upcoming order qty'], ['options.table.g.futureorderqtypendingbyeta', 'Future order qty']] }] },
  { k: 'sales', label: 'Sales Dashboard', items: [['summary', 'Summary tab'], ['margin', 'Summary: Net Sales, COGS and margin by month'], ['dept', 'Summary: Sales by department'], ['month', 'Summary: Sales by month'],
      ['stock', 'Sales & Stock tab'], ['stores', 'Stores Month on Month tab'], ['cogs', 'COGS and Margin AED (No = the buyers’ “Sales Dashboard”; Margin % stays)'], ['vendorname', 'Vendor names (filters)']],
    cols: () => [{ title: 'Blocks (every Sales table)', cols: [['sales.g.cy', 'Sales L-4-L, this year'], ['sales.g.ly', 'Sales L-4-L, last year'], ['sales.g.ytd', 'YTD Sales, last year'], ['sales.g.simpim', 'SIM / PIM (Sales & Stock tab)'], ['sales.g.stockcost', 'Stock Cost (Sales & Stock tab)'], ['sales.g.stockqty', 'Stock Qty (Sales & Stock tab)'], ['sales.g.stockopt', 'Stock Options (Sales & Stock tab)']] },
      { title: 'Measures (in every block they appear in)', cols: [['sales.c.cost', 'Sales Cost'], ['sales.c.rsp', 'RSP Sales / Sales Was'], ['sales.c.net', 'Net Sales / Sales Now'], ['sales.c.margin', 'Margin %'], ['sales.c.cont', 'Cont %'], ['sales.c.rank', 'Rank'], ['sales.c.l4l', 'L4L Growth'], ['sales.c.ytdg', 'YTD Growth']] }] },
  { k: 'salessum', label: 'Sales Summary', items: [['cards', 'Summary cards'], ['graph', 'Monthly Performance graph'], ['table', 'Monthly sales table'], ['gp', 'GP% (cards, graph and table)']],
    cols: () => [{ title: 'Monthly sales table', cols: [['salessum.c.cy', 'Net Sales this year'], ['salessum.c.ly', 'Net Sales last year'], ['salessum.c.var', 'Var %'], ['salessum.c.gpcy', 'GP% this year'], ['salessum.c.gply', 'GP% last year']] }] },
  { k: 'compare', label: 'Compare', items: [['picks', 'Top list / your picks'], ['chart', 'Chart over time'], ['drivers', 'What moved Net Sales'], ['movers', 'Biggest movers'], ['table', 'The numbers table'], ['export', 'Export to Excel button']],
    cols: () => typeof CMP_DIMS === 'undefined' ? [] : [{ title: 'Compare by (the Compare list)', cols: CMP_DIMS.map(d => ['compare.d.' + d[0], d[1]]) },
      { title: 'Measures (COGS and Margin AED replace the old COGS & Margin AED switch here)', cols: CMP_MEASURES.map(m => ['compare.m.' + m[0], m[1]]) },
      { title: 'Columns (table, cards and Excel)', cols: [['compare.c.share', 'Share of Net'], ['compare.c.margin', 'Margin %'], ['compare.c.stock', 'Stock cost and SIM'], ['compare.c.best', 'Best in']] },
      { title: 'Vendor names', cols: [['compare.vendorname', 'Vendor names when comparing vendors']] }] },
  { k: 'all', label: 'All Products', items: [['export', 'Export to Excel button']], cols: () => typeof accColumnsAll === 'function' ? accColumnsAll() : [] },
  { k: 'gallery', label: 'Pictures', items: [], cols: () => [{ title: 'On each picture', cols: [['gallery.f.cpc', 'CPC tag (also opens the big picture)'], ['gallery.f.class', 'Category and Department'], ['gallery.f.desc', 'Description'], ['gallery.f.stock', 'SOH and PO'], ['gallery.f.prices', 'Was and Now'], ['gallery.f.cost', 'Cost (L-Cost; the L-Cost switch must be on too)'], ['gallery.f.disc', 'Discount'], ['gallery.f.mrg', 'Margin Factor (MRG)'], ['gallery.f.fob', 'FOB (currency and Latest FOB)']] },
      { title: 'Vendor names', cols: [['gallery.vendorname', 'Vendor name next to each vendor code']] }] },
  { k: 'lookup', label: 'Item Lookup', items: [['pricing', 'Pricing'], ['stock', 'Stock & Orders'], ['fob', 'FOB Cost'], ['class', 'Classification'], ['branch', 'Branch Wise tab'], ['po', 'Open POs (beside Branch Wise)'], ['overview', 'Overview tab']],
    cols: () => [
      { title: 'Pricing', cols: [['lookup.f.lcost', 'L-Cost'], ['lookup.f.was', 'Was'], ['lookup.f.now', 'Now'], ['lookup.f.disct', 'Disct%'], ['lookup.f.mrgpctwas', 'Margin% (Was)'], ['lookup.f.mrgpctnow', 'Margin% (Now)'], ['lookup.f.mrgfctwas', 'Margin Fct (Was)'], ['lookup.f.mrgfctnow', 'Margin Fct (Now)'], ['lookup.f.mrg', 'Hist Mrg Factor']] },
      { title: 'Stock & Orders', cols: [['lookup.f.soh', 'SOH'], ['lookup.f.poqty', 'PO Qty'], ['lookup.f.lrcvqty', 'Lrcv Qty'], ['lookup.f.lrcvdate', 'Lrcv Date'], ['lookup.f.lastsold', 'Last Sold']] },
      { title: 'FOB Cost', cols: [['lookup.f.firstfob', 'First FOB'], ['lookup.f.prevfob', 'Previous'], ['lookup.f.latestfob', 'Latest'], ['lookup.f.currency', 'Currency']] },
      { title: 'Classification', cols: [['lookup.f.category', 'Category'], ['lookup.f.dept', 'Department'], ['lookup.f.group', 'Group'], ['lookup.f.plan', 'CPC']] },
      { title: 'Item details (Overview tab and the item header)', cols: [['lookup.f.color', 'Color'], ['lookup.f.lifestyle', 'Lifestyle'], ['lookup.f.puda', 'PUDA'], ['lookup.f.vendorcode', 'Vendor Code'], ['lookup.f.vendorname', 'Vendor Name (also the header tag)'], ['lookup.f.origin', 'Country of Origin (also the header tag)']] }] },
  { k: 'trip', label: 'Trip Requirement', items: [['summary', 'Summary'], ['table', 'Requirement table'], ['export', 'Export to Excel and PDF buttons']],
    cols: () => typeof TRIP_COLS === 'undefined' ? [] : [{ title: 'Columns (page, Excel and PDF; the item code always shows)', cols: TRIP_COLS.map(([k, l]) => ['trip.c.' + k, l]) },
      { title: 'Vendor names', cols: [['trip.vendorname', 'Vendor name in the heading and the exports']] }] },
  { k: 'review', label: 'Product Review', items: [['export', 'Export to Excel button']] },
  { k: 'ranges', label: 'Range Name Checker', items: [] },
  { k: 'podata', label: 'PO Data', items: [['po', 'PO page (opened by clicking a PO)']],
    cols: () => typeof PO_COLS === 'undefined' ? [] : [{ title: 'Columns (PO Data and the PO page)', cols: PO_COLS.filter(([k]) => k !== 'po' && k !== 'item').map(([k, l]) => ['podata.c.' + k, l]) },
      { title: 'Vendor names', cols: [['podata.c.vendorname', 'Vendor name on vendor total rows and the PO page']] }] },
];
// A styled confirmation (26-Nov-2026), in place of the browser's own box: title, what will
// happen, and the button to go ahead (red for risky ones). Resolves true / false.
// A short note of what just happened (phase 3, 27-Nov-2026): kind 'good' or 'bad'; gone after a
// few seconds, errors stay twice as long; also read out by screen readers.
function uiToast(text, kind = 'good'){
  if(!text) return;
  let box = document.querySelector('.ui-toasts');
  if(!box){ box = document.createElement('div'); box.className = 'ui-toasts'; box.setAttribute('aria-live', 'polite'); document.body.appendChild(box); }
  const t = document.createElement('div');
  t.className = 'ui-toast ' + kind; t.setAttribute('role', kind === 'bad' ? 'alert' : 'status');
  t.innerHTML = '<i aria-hidden="true">' + (kind === 'bad' ? '!' : '✓') + '</i><span></span><button type="button" aria-label="Dismiss">×</button>';
  t.querySelector('span').textContent = text;
  const gone = () => t.remove();
  t.querySelector('button').onclick = gone;
  box.appendChild(t);
  setTimeout(gone, kind === 'bad' ? 9000 : 4500);
  return t;
}
function uiConfirm(title, body, { ok = 'Yes, go ahead', danger = false } = {}){
  return new Promise(done => {
    const w = document.createElement('div');
    w.className = 'ui-confirm'; w.setAttribute('role', 'dialog'); w.setAttribute('aria-modal', 'true');
    const esc = t => String(t).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
    const was = document.activeElement;
    w.setAttribute('aria-labelledby', 'uiConfirmT');
    w.innerHTML = '<div class="ui-confirm-box' + (danger ? ' danger' : '') + '"><h3 id="uiConfirmT">' + esc(title) + '</h3>' + (body ? '<p>' + esc(body).replace(/\n/g, '<br>') + '</p>' : '') +
      '<div class="ui-confirm-btns"><button type="button" class="adm-btn ghost" data-v="0">Cancel</button><button type="button" class="adm-btn' + (danger ? ' danger' : '') + '" data-v="1">' + esc(ok) + '</button></div></div>';
    const close = v => { document.removeEventListener('keydown', key); w.remove(); if(was && was.focus) was.focus(); done(v); };
    // Escape cancels; Tab stays inside the dialog
    const key = e => { if(e.key === 'Escape') close(false);
      if(e.key === 'Tab'){ const b = [...w.querySelectorAll('button')], i = b.indexOf(document.activeElement); e.preventDefault(); b[(i + (e.shiftKey ? b.length - 1 : 1)) % b.length].focus(); } };
    w.addEventListener('click', e => { const b = e.target.closest('[data-v]'); if(b) close(b.dataset.v === '1'); else if(e.target === w) close(false); });
    document.addEventListener('keydown', key);
    document.body.appendChild(w);
    w.querySelector(danger ? '[data-v="0"]' : '[data-v="1"]').focus();
  });
}
// OC Home: sheets switched off for every OC login (list their keys, e.g. 'sales', 'trip', 'podata').
// Sales Dashboard, Trip Requirement and PO Data were off 11-Dec-2026, back on 14-Dec-2026 (user).
const OC_HIDDEN = [], OC_OFF = IS_OC ? OC_HIDDEN : [];   // OC_HIDDEN also leaves them out of the admin's Page Access for OC people
function canSeeAcc(k){ return !OC_OFF.includes(k) && (CURRENT_ROLE === 'admin' || !(CURRENT_PERMS.off || []).includes(k)); }
// CPC Corrections page (user, 8-Dec-2026): only these people, by employee ID (3111 Javaid, 2122 Test, OC1 the OC Home
// test login, user 14-Dec-2026). A gate, not real security.
const CPC_FIX_IDS = ['3111', '2122', 'OC1'];
const canSeeCpcFix = () => CPC_FIX_IDS.includes(String(CURRENT_EMPLOYEE_ID || ''));
// html's first tag gets data-acc="k", so the style sheet below can hide it
const accTag = (k, html) => String(html || '').replace(/^(\s*<[a-zA-Z0-9]+)/, '$1 data-acc="' + k + '"');
function accApplyStyle(){
  let el = document.getElementById('accStyle');
  if(!el){ el = document.createElement('style'); el.id = 'accStyle'; document.head.appendChild(el); }
  const off = OC_OFF.concat(CURRENT_ROLE === 'admin' ? [] : CURRENT_PERMS.off || []).filter(k => /^[a-z0-9.]+$/.test(k));
  el.textContent = off.length ? off.map(k => '[data-acc="' + k + '"]').join(',') + '{display:none !important}' : '';
}
// the first sheet this person may open ('' = none)
const accFirstPage = () => (ACC_TREE.find(p => canSeeAcc(p.k)) || {}).k || '';
// A change made by the admin reaches an open tab on its next page change or refresh
function setPerms(j){
  const p = permsFrom(j);
  if(PERM_KEYS.every(k => p[k] === CURRENT_PERMS[k]) && p.off.join() === (CURRENT_PERMS.off || []).join()) return;
  CURRENT_PERMS = p;
  saveSession({ id: CURRENT_EMPLOYEE_ID, name: CURRENT_EMPLOYEE_NAME, role: CURRENT_ROLE });
  applyRoleClass();
  if(typeof applyRoute === 'function' && typeof routeFromHash === 'function') applyRoute(routeFromHash());   // redraw whatever page is showing
}

/* Two businesses, one sign-in (user, 11-Dec-2026): the admin and anyone with biz 'both' (Javaid) pick
   2XL Home or OC Home after signing in, and can switch at any time (admin sidebar, profile menu). Each business has its own data, so a
   switch reloads the page (index.html loads BIZ's data); the screen fades to the business's
   name and back (html[data-switch], index.html + styles.css) so it reads as one move. */
const BIZ_NAME = { '2xl': '2XL Home', oc: 'OC Home' };
function switchBiz(to){
  if(to === BIZ) return;
  try {
    const s = JSON.parse(sessionStorage.getItem('empSession')) || {};
    s.biz = to; sessionStorage.setItem('empSession', JSON.stringify(s)); sessionStorage.setItem('bizSwitch', to);
  } catch(e){ return uiToast('This browser blocks session storage, so the business can’t be switched.', 'bad'); }
  document.documentElement.setAttribute('data-switch', BIZ_NAME[to]);
  setTimeout(() => openBiz(to), 280);   // the fade-in's length (styles.css)
}
// Each business has its own site (19-Dec-2026, index.html BIZ_HOME); both are on 2xlme.com, so the tab's session goes along.
// On a PC copy (no site in the address) the session's biz picks the data, so a reload does it.
function openBiz(to){ if(BIZ_SITE && to !== BIZ) location.href = BIZ_HOME[to] + location.hash; else location.reload(); }
// A session brought from the other site in the same tab: someone with both businesses carries on here,
// anyone else goes back to their own site.
function sessionFitsSite(){
  let s; try { s = JSON.parse(sessionStorage.getItem('empSession')); } catch(e){ return true; }
  if(!BIZ_SITE || !s || (s.biz || '2xl') === BIZ) return true;
  if(!canSwitchBiz()){ location.replace(BIZ_HOME[s.biz || '2xl'] + location.hash); return false; }
  s.biz = BIZ; try { sessionStorage.setItem('empSession', JSON.stringify(s)); } catch(e){}
  return true;
}
// May this person open both businesses?
const canSwitchBiz = () => CURRENT_ROLE === 'admin' || (findEmployee(CURRENT_EMPLOYEE_ID) || {}).biz === 'both';
// After the sign-in: the login card turns into the choice of business
function pickBiz(name, done){
  const ov = document.getElementById('loginOverlay'), form = document.getElementById('loginForm');
  const card = document.createElement('div');
  card.className = 'login-card biz-pick'; card.setAttribute('role', 'dialog'); card.setAttribute('aria-labelledby', 'bizPickT');
  card.innerHTML = '<h2 id="bizPickT">Welcome, ' + accessEsc(String(name || '').split(/\s+/)[0] || 'back') + '</h2><p class="login-sub">Which business do you want to open?</p>' +
    ['2xl', 'oc'].map(b => '<button type="button" class="biz-opt" data-b="' + b + '"><span class="biz-mono ' + b + '">' + (b === 'oc' ? 'OC' : '2XL') + '</span>' +
      '<span class="biz-opt-t"><b>' + BIZ_NAME[b] + '</b><small>' + (b === 'oc' ? 'OC Home’s ' : '2XL’s ') + (CURRENT_ROLE === 'admin' ? 'people, data and pictures' : 'stock, sales, orders and pictures') + '</small></span><span class="biz-go" aria-hidden="true">→</span></button>').join('') +
    '<p class="biz-note">You can switch at any time from ' + (CURRENT_ROLE === 'admin' ? 'the sidebar' : 'your profile menu, top right') + '.</p>';
  form.hidden = true; ov.appendChild(card);
  card.querySelector('[data-b="' + BIZ + '"]').focus();
  card.querySelectorAll('.biz-opt').forEach(b => b.onclick = () => {
    card.querySelectorAll('.biz-opt').forEach(x => { x.disabled = true; x.classList.toggle('on', x === b); });
    if(b.dataset.b !== BIZ) return done(b.dataset.b);
    card.classList.add('leaving');
    setTimeout(() => { card.remove(); form.hidden = false; done(BIZ); }, 180);
  });
}
function findEmployee(id){
  const norm = String(id || '').trim().toUpperCase();
  if(!norm) return null;
  return EMPLOYEES.find(e => e.id.toUpperCase() === norm) || null;
}

function saveSession(emp){
  try { sessionStorage.setItem('empSession', JSON.stringify({ id: emp.id, name: emp.name || '', role: emp.role, perms: CURRENT_PERMS, biz: emp.biz === 'oc' || emp.biz === '2xl' ? emp.biz : BIZ })); } catch(e){}
}
function clearSession(){
  try { sessionStorage.removeItem('empSession'); sessionStorage.removeItem('adminPass'); } catch(e){}
  adminPass = '';
}
// The server's 12-hour pass from the admin's sign-in; admin changes send it, not a password
let adminPass = '';
function saveAdminPass(t){ adminPass = t; try { sessionStorage.setItem('adminPass', t); } catch(e){} }
function getAdminPass(){ if(!adminPass){ try { adminPass = sessionStorage.getItem('adminPass') || ''; } catch(e){} } return adminPass; }
// Trusts the session for the tab's lifetime rather than re-checking
// EMPLOYEES on every load — simplest option for a gate that's explicitly
// not meant to be bypass-proof. An edited/removed ID takes effect on that
// employee's next login, not retroactively on an already-open tab.
function restoreSession(){
  let raw;
  try { raw = sessionStorage.getItem('empSession'); } catch(e){ raw = null; }
  if(!raw) return false;
  let saved;
  try { saved = JSON.parse(raw); } catch(e){ return false; }
  if(!saved || !saved.id || !saved.role) return false;
  CURRENT_ROLE = saved.role;
  CURRENT_EMPLOYEE_ID = saved.id;
  CURRENT_EMPLOYEE_NAME = saved.name || '';
  CURRENT_PERMS = permsFrom(saved.perms);
  return true;
}

// Primary dashboard / launcher — role-gated front door, shown full-screen
// (nothing of the app visible underneath) right after sign-in and
// reopenable via the topbar's Menu button. Laid out as a showroom-style
// set of boxed destinations under a greeting. Every role gets every view for now; restrict one
// later by trimming its `roles` array.
const PRIMARY_VIEWS = [
  { label: 'Stock Dashboard',  desc: 'Sales, stock cover and what needs attention', hash: 'dashboard', roles: ['buyer', 'manager', 'ceo'] },
  { label: 'SIM PIM Summary',  desc: 'Stock and orders in months of sales',          hash: 'simpim',    roles: ['buyer', 'manager', 'ceo'] },
  { label: 'Option Count',     desc: 'Options in stock and on order, by PUDA',       hash: 'options',   roles: ['buyer', 'manager', 'ceo'] },
  // One page, two versions by role (salesNoCogs() in dashboard.js): buyers get it without COGS or margin
  { label: 'Sales Dashboard',  desc: 'Sales, margin and stock by department',       hash: 'sales',     roles: ['buyer', 'manager', 'ceo'] },
  { label: 'Sales Summary',    desc: 'Monthly store sales, this year against last, with GP%', hash: 'salessum', roles: ['buyer', 'manager', 'ceo'] },
  { label: 'Compare',          desc: 'PUDA vs PUDA, vendor vs vendor, store vs store', hash: 'compare',   roles: ['buyer', 'manager', 'ceo'] },
  { label: 'All Products',    desc: 'Every item with its stock, sales and pricing', hash: 'products',  roles: ['buyer', 'manager', 'ceo'] },
  { label: 'Pictures',         desc: 'Item pictures with stock and orders, by filter', hash: 'pictures', roles: ['buyer', 'manager', 'ceo'] },
  { label: 'Trip Requirement', desc: 'Plan the next order with a vendor',            hash: 'trip',      roles: ['buyer', 'manager', 'ceo'] },
  { label: 'Product Review',   desc: 'Items received or sold between two dates: sold, margin, recovery', hash: 'review', roles: ['buyer', 'manager', 'ceo'] },
  { label: 'Range Name Checker', desc: 'Check a new range name is free, then claim it', hash: 'ranges', roles: ['buyer', 'manager', 'ceo'] },
  { label: 'Item Lookup',      desc: 'Everything about a single item',               hash: 'lookup',    roles: ['buyer', 'manager', 'ceo'] },
  { label: 'PO Data',          desc: 'Every open purchase order, by vendor',         hash: 'podata',    roles: ['buyer', 'manager', 'ceo'] },
  { label: 'CPC Corrections',  desc: 'Items whose CPC should change, for updating',  hash: 'cpcfix',    roles: ['buyer', 'manager', 'ceo'], only: () => canSeeCpcFix() },
];   // the admin gets the admin console instead (js/admin.js)
// Home-screen greeting: a random line from a pool that changes with the time
// of day and the day of the week (UAE weekend = Sat/Sun), never the same
// line twice in a row.
function pickGreeting(){
  const n = String(CURRENT_EMPLOYEE_NAME || '').trim().split(/\s+/)[0] || 'there';
  const now = new Date(), h = now.getHours(), day = now.getDay();
  const pool = ['Welcome back, ' + n + '.', 'Hi ' + n + ', good to see you.', n + ', here’s where things stand.', 'Good to have you back, ' + n + '.', 'Ready when you are, ' + n + '.'];
  if(h < 5 || h >= 22) pool.push('Working late, ' + n + '?', 'Burning the midnight oil, ' + n + '?', 'Still at it, ' + n + '? Here’s the latest.');
  else if(h < 12) pool.push('Good morning, ' + n + '.', 'Morning, ' + n + '. Coffee first?', 'Rise and shine, ' + n + '.', 'Morning, ' + n + '. Let’s get started.');
  else if(h < 17) pool.push('Good afternoon, ' + n + '.', 'Afternoon, ' + n + '. Let’s keep it moving.', 'Hope lunch was good, ' + n + '.');
  else pool.push('Good evening, ' + n + '.', 'Evening, ' + n + '. Wrapping up the day?', 'One last look for today, ' + n + '?');
  if(day === 1) pool.push('Fresh week ahead, ' + n + '.', 'Happy Monday, ' + n + '.');
  if(day === 3) pool.push('Halfway through the week, ' + n + '.');
  if(day === 4) pool.push('Almost the weekend, ' + n + '.');
  if(day === 5) pool.push('Happy Friday, ' + n + '.', 'Friday already, ' + n + '.');
  if(day === 0 || day === 6) pool.push('Weekend shift, ' + n + '? Thanks for checking in.', 'Happy weekend, ' + n + '.');
  let last = null;
  try { last = sessionStorage.getItem('lastGreeting'); } catch(e){}
  const fresh = pool.filter(g => g !== last);
  const g = fresh[Math.floor(Math.random() * fresh.length)];
  try { sessionStorage.setItem('lastGreeting', g); } catch(e){}
  return g;
}
function renderPrimaryOverlay(){
  const grid = document.getElementById('primaryGrid');
  if(!grid) return;
  const accOf = { products: 'all', pictures: 'gallery' };
  grid.innerHTML = PRIMARY_VIEWS.filter(v => v.roles.includes(CURRENT_ROLE) && (!v.only || v.only()) && canSeeAcc(accOf[v.hash] || v.hash)).map(v =>
    '<button type="button" class="primary-row" data-hash="' + v.hash + '">' +
      '<span class="primary-row-name">' + (v.hash === 'sales' && canSeeCogs() ? 'Sales Dashboard (Management)' : v.label) + '</span>' +
      '<span class="primary-row-desc">' + v.desc + '</span>' +
      '<span class="primary-row-stat" data-stat="' + v.hash + '"></span>' +
    '</button>'
  ).join('');
  fillPrimaryStats();
  grid.querySelectorAll('.primary-row').forEach(btn => btn.addEventListener('click', () => {
    hidePrimaryOverlay();
    // This overlay shows before the 38MB data.js and app.js have finished
    // downloading. Clicked that early, navigate() doesn't exist yet -- set
    // the hash anyway so the first route applied on load picks it up.
    if(typeof navigate === 'function') navigate(btn.dataset.hash);
    else location.hash = btn.dataset.hash;
  }));
  // Vendor code -> name box above the tiles (user, 15-Dec-2026): one exact code, one name, for EVERYONE --
  // buyers included, even with every Vendor names switch off; that's the one place they may see a name.
  wireVendorLookup(document.getElementById('primaryVendorIn'), document.getElementById('primaryVendorOut'));
  const greet = document.getElementById('primaryGreeting');
  if(greet) greet.textContent = pickGreeting();
  const date = document.getElementById('primaryDate');
  if(date) date.textContent = new Date().toLocaleDateString('en-GB', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });
  const user = document.getElementById('primaryUser');
  if(user){
    const roleLabel = CURRENT_ROLE === 'ceo' ? 'CEO' : CURRENT_ROLE === 'manager' ? 'Manager' : CURRENT_ROLE === 'admin' ? 'Admin' : 'Buyer';
    user.textContent = CURRENT_EMPLOYEE_NAME || roleLabel;
    user.title = 'Signed in as ' + CURRENT_EMPLOYEE_ID;
  }
}
// The box figures. The overlay can show before the 38MB data.js has
// loaded, so this no-ops until ITEMS/PO_LINES exist and runs again from the
// end of dashboard.js once everything is in.
let primaryStats = null;
function fillPrimaryStats(){
  if(typeof ITEMS === 'undefined' || typeof PO_LINES === 'undefined') return;
  if(!primaryStats){
    const n = v => v.toLocaleString('en-US');
    const vendors = new Set(ITEMS.map(i => i['Vendor Code'])).size;
    const pos = new Set(PO_LINES.map(l => l[0])).size;
    const late = new Set(PO_LINES.filter(l => l[4] < DATA_AS_OF && (PO_SHIP[l[0]] || [])[2] !== 'Cancelled').map(l => l[0])).size;
    primaryStats = {
      dashboard: n(late) + ' late POs to follow up',
      products: n(ITEMS.length) + ' items',
      pictures: n(typeof IMG_VER === 'undefined' ? 0 : ITEMS.filter(i => IMG_VER[i['Item Code']]).length) + ' items with pictures',
      lookup: 'Search ' + n(ITEMS.length) + ' items',
      trip: n(vendors) + ' vendors',
      podata: n(pos) + ' open',
      simpim: n(PO_LINES.length) + ' PO lines costed',
      options: 'Stock vs benchmark options',
      sales: 'L-4-L, year on year',
      compare: 'Any 6, any months',
      foot: (typeof dashAsOfText === 'function' ? dashAsOfText() : 'Figures as of ' + DATA_AS_OF),
    };
  }
  if(typeof adminDataReady === 'function') adminDataReady();
  document.querySelectorAll('#primaryGrid [data-stat]').forEach(el => { el.textContent = primaryStats[el.dataset.stat] || ''; });
  const foot = document.getElementById('primaryFoot');
  if(foot) foot.textContent = primaryStats.foot;
}

function showPrimaryOverlay(){
  // The admin gets the admin console (js/admin.js) instead of the report Menu
  if(CURRENT_ROLE === 'admin' && typeof showAdminConsole === 'function') return showAdminConsole();
  renderPrimaryOverlay();
  const overlay = document.getElementById('primaryOverlay');
  if(overlay) overlay.hidden = false;
}
function hidePrimaryOverlay(){
  const overlay = document.getElementById('primaryOverlay');
  if(overlay) overlay.hidden = true;
}

// User Access (admin only): everyone in EMPLOYEES plus anyone added here, less anyone
// removed, each with a Yes/No switch, all saved straight to the server. The admin
// account itself can't be switched off or removed.
// Everyone who can be given access: EMPLOYEES (less the admin and anyone removed) plus anyone added on the server
// Only the business on screen's people (biz 'oc', 'both', or none = 2XL), unless all is set
function accessPeople(state, all){
  const added = (state.users || []).map(u => Object.assign({ added: true }, u)), gone = (state.removed || []).concat(added.map(u => u.id.toUpperCase()));
  return EMPLOYEES.filter(e => e.role !== 'admin' && !gone.includes(e.id.toUpperCase())).concat(added).filter(e => all || e.biz === 'both' || (e.biz || '2xl') === BIZ);
}
const accessEsc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
function openAccessScreen(){
  const overlay = document.getElementById('accessOverlay'), list = document.getElementById('accessList');
  const err = document.getElementById('accessError');
  const people = () => accessPeople(state);
  const nameOf = id => { const p = people().find(e => e.id === id); return (p && p.name) || id; };
  const roleLabel = r => r === 'ceo' ? 'CEO' : r === 'manager' ? 'Manager' : 'Buyer';
  // Password opens a box under that person: Save sets a new password, "Use
  // original" puts them back on the one in EMPLOYEES.
  let state = { blocked: [], changed: [], last: {}, users: [], removed: [], perms: {} }, pwOpen = null, note = '';
  // Sign in / Vendor names / Export: Yes-No switches; the last two show the default until set
  const sw = (idE, key, on, label) => '<span class="access-sw">' + (label ? '<small>' + label + '</small>' : '') + '<button type="button" class="access-switch' + (on ? ' on' : '') + '" data-id="' + idE + '"' + (key ? ' data-key="' + key + '"' : '') + ' aria-pressed="' + on + '">' + (on ? 'Yes' : 'No') + '</button></span>';
  // a searchable, sortable table (26-Nov-2026): filters by role and access, click a heading to sort
  const UF = openAccessScreen.f || (openAccessScreen.f = { q: '', role: '', access: '', sort: 'name', dir: 1 });
  const draw = () => {
    const changed = state.changed.map(String), last = state.last || {};
    const rows = people().map(e => { const id = e.id.toUpperCase(), L = last[id]; return { e, id, on: !state.blocked.includes(id), ch: changed.includes(id), L, t: L ? new Date(L.t).getTime() : 0 }; });
    const q = UF.q.trim().toLowerCase();
    const shown = rows.filter(r => (!q || [r.e.name, r.e.id, r.e.title, roleLabel(r.e.role)].some(v => String(v || '').toLowerCase().includes(q)))
      && (!UF.role || r.e.role === UF.role) && (!UF.access || (UF.access === 'on' ? r.on : UF.access === 'off' ? !r.on : !r.L)));
    const key = { name: r => (r.e.name || r.e.id).toLowerCase(), id: r => r.e.id.toLowerCase(), role: r => roleLabel(r.e.role), signin: r => r.on ? 0 : 1, last: r => -r.t }[UF.sort];
    shown.sort((a, b) => (key(a) < key(b) ? -1 : key(a) > key(b) ? 1 : 0) * UF.dir);
    const th = (k, label) => '<th class="sortable' + (UF.sort === k ? ' sorted' : '') + '" data-sort="' + k + '" title="Sort by ' + label + '">' + label + (UF.sort === k ? (UF.dir === 1 ? ' ▲' : ' ▼') : '') + '</th>';
    const opt = (v, l, cur) => '<option value="' + v + '"' + (v === cur ? ' selected' : '') + '>' + l + '</option>';
    const nOff = rows.filter(r => !r.on).length, nNever = rows.filter(r => !r.L).length;
    list.innerHTML = '<div class="access-filters"><input type="search" class="access-search" placeholder="Search name, ID or role…" value="' + accessEsc(UF.q) + '" autocomplete="off">' +
        '<select class="access-f" data-f="role">' + opt('', 'All roles', UF.role) + opt('buyer', 'Buyer', UF.role) + opt('manager', 'Manager', UF.role) + opt('ceo', 'CEO', UF.role) + '</select>' +
        '<select class="access-f" data-f="access">' + opt('', 'Any access', UF.access) + opt('on', 'Can sign in', UF.access) + opt('off', 'Switched off (' + nOff + ')', UF.access) + opt('never', 'Never signed in (' + nNever + ')', UF.access) + '</select>' +
        '<span class="access-count">' + shown.length + ' of ' + rows.length + ' people</span></div>' +
      '<div class="access-table-wrap"><table class="access-table"><thead><tr>' + th('name', 'Name') + th('id', 'ID') + th('role', 'Role') + th('signin', 'Sign in') + th('last', 'Last sign-in') + '<th></th></tr></thead><tbody>' +
      (shown.length ? shown.map(({ e, id, on, ch, L }) => {
        const idE = accessEsc(e.id), nameE = accessEsc(e.name || e.id);
        return '<tr class="' + (on ? '' : 'is-off') + '"><td><b>' + nameE + '</b>' + (e.added ? '<span class="access-tag">added here</span>' : ch ? '<span class="access-tag">password changed</span>' : '') + '</td>' +
          '<td class="mono">' + idE + '</td><td>' + (e.title ? accessEsc(e.title) + ' <small>(' + roleLabel(e.role) + ' access)</small>' : roleLabel(e.role)) + '</td>' +
          '<td>' + sw(idE, '', on, '') + '</td>' +
          '<td class="access-last' + (L && L.country && L.country !== 'AE' ? ' away' : '') + '">' + (L ? whenText(L.t) + '<small>' + accessEsc(placeText(L)) + '</small>' : '<small>Never</small>') + '</td>' +
          '<td class="access-acts"><button type="button" class="access-pw-btn" data-id="' + idE + '">Password</button><button type="button" class="access-remove" data-id="' + idE + '" aria-label="Remove ' + nameE + '" title="Remove ' + nameE + '">&times;</button></td></tr>' +
          (pwOpen === e.id ? '<tr class="access-pw-row"><td colspan="6"><form class="access-pw-form" data-id="' + idE + '"><input type="text" class="access-pw-input" placeholder="New password for ' + nameE + '" autocomplete="off">' +
            '<button type="submit">Save</button>' + (ch && !e.added ? '<button type="button" class="access-pw-reset">Use original</button>' : '') + '</form></td></tr>' : '');
      }).join('') : '<tr><td colspan="6" class="access-none">Nobody matches.</td></tr>') + '</tbody></table></div>';
    const input = list.querySelector('.access-pw-input');
    if(input) input.focus();
    const sq = list.querySelector('.access-search'); let t = null;
    sq.oninput = () => { clearTimeout(t); t = setTimeout(() => { UF.q = sq.value; draw(); const n = list.querySelector('.access-search'); n.focus(); n.setSelectionRange(n.value.length, n.value.length); }, 200); };
    list.querySelectorAll('.access-f').forEach(f => f.onchange = () => { UF[f.dataset.f] = f.value; draw(); });
    list.querySelectorAll('th[data-sort]').forEach(h => h.onclick = () => { if(UF.sort === h.dataset.sort) UF.dir = -UF.dir; else { UF.sort = h.dataset.sort; UF.dir = 1; } draw(); });
    err.textContent = note; err.classList.toggle('ok', !!note); if(note) uiToast(note); note = '';
  };
  const fail = msg => { err.textContent = msg; err.classList.remove('ok'); uiToast(msg, 'bad'); };
  const save = (body, done) => fetch(ACCESS_URL, { method: 'POST', cache: 'no-store', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(Object.assign({ token: getAdminPass() }, body)) })
    .then(r => r.json()).then(j => { if(j.error) throw new Error(j.error); state = j; if(done) done(); draw(); })
    .catch(x => { list.querySelectorAll('button').forEach(b => { b.disabled = false; }); fail('Not saved: ' + (x.message || 'server error')); });
  fail(''); list.innerHTML = '<p class="login-sub">Loading…</p>'; overlay.hidden = false;
  fetch(ACCESS_URL, { cache: 'no-store' }).then(r => r.json()).then(j => { state = j; draw(); })
    .catch(() => { list.innerHTML = ''; fail('Can’t reach the server. User Access only works on the live site.'); });
  list.onclick = e => {
    const sw = e.target.closest('.access-switch'), pw = e.target.closest('.access-pw-btn'), reset = e.target.closest('.access-pw-reset'), rm = e.target.closest('.access-remove');
    if(rm){
      const id = rm.dataset.id, nm = nameOf(id);
      uiConfirm('Remove ' + nm + ' (' + id + ')?', 'They can no longer sign in, and an app they have open signs them out within a minute. Their Page Access settings are deleted too.', { ok: 'Remove', danger: true }).then(yes => {
        if(!yes) return;
        rm.disabled = true; fail('');
        save({ action: 'removeUser', id }, () => { pwOpen = null; note = nm + ' has been removed.'; });
      });
      return;
    }
    if(pw){ pwOpen = pwOpen === pw.dataset.id ? null : pw.dataset.id; draw(); return; }
    if(!sw && !reset) return;
    (sw || reset).disabled = true; fail('');
    if(sw && sw.dataset.key) save({ action: 'perm', id: sw.dataset.id, key: sw.dataset.key, value: !sw.classList.contains('on') });
    else if(sw){ const turnOff = sw.classList.contains('on'), nm = nameOf(sw.dataset.id);
      (turnOff ? uiConfirm('Switch off ' + nm + '?', 'They can no longer sign in, and an app they have open signs them out within a minute. You can switch them back on at any time.', { ok: 'Switch off', danger: true }) : Promise.resolve(true)).then(yes => {
        if(!yes){ sw.disabled = false; return; }
        save({ id: sw.dataset.id, allowed: !turnOff }, () => { note = nm + (turnOff ? ' is switched off and will be signed out within a minute.' : ' can sign in again.'); });
      }); }
    else { const id = reset.closest('form').dataset.id; save({ id, newPassword: '' }, () => { pwOpen = null; note = nameOf(id) + ' is back on the original password.'; }); }
  };
  list.onsubmit = e => {
    e.preventDefault();
    const form = e.target, id = form.dataset.id, pwVal = form.querySelector('input').value;
    if(pwVal.length < 4) return fail('Use at least 4 characters.');
    form.querySelector('button[type=submit]').disabled = true;
    save({ id, newPassword: pwVal }, () => { pwOpen = null; note = 'Password changed for ' + nameOf(id) + '.'; });
  };
  const addForm = document.getElementById('accessAddForm');
  document.getElementById('accessAddBtn').onclick = () => { addForm.hidden = !addForm.hidden; fail(''); if(!addForm.hidden) addForm.elements.id.focus(); };
  addForm.onreset = () => { addForm.hidden = true; };
  addForm.onsubmit = e => {
    e.preventDefault();
    const f = addForm.elements, id = f.id.value.trim();
    if(people().some(p => p.id.toUpperCase() === id.toUpperCase()) || id.toUpperCase() === 'ADMIN') return fail('That ID is already in use.');
    // A typed role is only the name shown; access follows the Role picked (user's rule, 20-Nov-2026)
    const name = f.name.value.trim(), title = f.roleName.value.trim();
    save({ action: 'addUser', id, name, role: f.role.value, title, userPassword: f.userPassword.value, biz: BIZ }, () => { addForm.reset(); note = name + ' has been added and can sign in now.'; });
  };
  // Change the admin's own password: needs the current one, and signs the admin in again
  const pwForm = document.getElementById('accessAdminForm');
  document.getElementById('accessAdminBtn').onclick = () => { pwForm.hidden = !pwForm.hidden; addForm.hidden = true; fail(''); if(!pwForm.hidden) pwForm.elements.current.focus(); };
  document.getElementById('accessAddBtn').addEventListener('click', () => { pwForm.hidden = true; });
  pwForm.onreset = () => { pwForm.hidden = true; };
  pwForm.onsubmit = e => {
    e.preventDefault();
    const f = pwForm.elements;
    if(f.next.value !== f.again.value) return fail('The two new passwords don’t match.');
    fail('');
    fetch(ACCESS_URL, { method: 'POST', cache: 'no-store', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ action: 'adminPassword', password: f.current.value, newPassword: f.next.value }) })
      .then(r => r.json()).then(j => { if(j.error) throw new Error(j.error); clearSession(); location.reload(); })
      .catch(x => fail('Not changed: ' + (x.message || 'server error')));
  };
  document.getElementById('accessClose').onclick = () => { overlay.hidden = true; };
}

function showLoginOverlay(msg){
  const overlay = document.getElementById('loginOverlay');
  if(!overlay) return;
  overlay.hidden = false;
  const err = document.getElementById('loginError');
  if(err) err.textContent = msg || '';
  // Only on an actual rejection (msg set), not the plain "show the login
  // screen" call at page load. Clearing + refocusing the password field
  // avoids a confusing case: typing over a rejected password without
  // first selecting it all inserts new characters into the old ones
  // instead of replacing them, so the retry silently fails too and shows
  // the exact same error text -- looking exactly like nothing happened.
  if(msg){
    const pwField = document.getElementById('loginPassword');
    if(pwField){ pwField.value = ''; pwField.focus(); }
  }
}
function hideLoginOverlay(){
  const overlay = document.getElementById('loginOverlay');
  if(overlay) overlay.hidden = true;
}
// Lets CSS hide restricted bits (see .vendor-name-only and the export buttons in styles.css).
function applyRoleClass(){
  const ns = document.getElementById('navSales');
  // the top bar has no room for the full "(Management)" on a laptop screen; the page title and Menu tile carry it
  if(ns){ const m = CURRENT_ROLE && canSeeCogs(); ns.title = m ? 'Sales Dashboard (Management)' : ''; }
  document.body.classList.toggle('role-admin', CURRENT_ROLE === 'admin'); accApplyStyle(); }
function updateTopbarUser(){
  const label = document.getElementById('topbarUserLabel');
  if(!label || !CURRENT_ROLE) return;
  const roleLabel = CURRENT_ROLE === 'ceo' ? 'CEO' : CURRENT_ROLE === 'manager' ? 'Manager' : CURRENT_ROLE === 'admin' ? 'Admin' : 'Buyer';
  // Shows the person's name when one is set in EMPLOYEES, else their role.
  label.textContent = CURRENT_EMPLOYEE_ID + ' · ' + (CURRENT_EMPLOYEE_NAME || roleLabel);
}
// Applies a successful login WITHOUT reloading the page. Used to reload
// here and rely on restoreSession() picking the session back up from
// sessionStorage on the fresh load — but some browsers/security
// extensions block Web Storage entirely, which silently turned every
// correct login into a loop straight back to the login screen (the
// reload happened, then restoreSession() found nothing and re-showed the
// overlay). Applying the role in place, live in the already-loaded page,
// works regardless of whether storage is available. saveSession() is
// still called (best-effort) purely so a later *manual* refresh can skip
// the login screen on browsers where storage does work.
function enterApp(emp){
  CURRENT_ROLE = emp.role;
  CURRENT_EMPLOYEE_ID = emp.id;
  CURRENT_EMPLOYEE_NAME = emp.name || '';
  hideLoginOverlay();
  updateTopbarUser();
  applyRoleClass();
  initProfileBiz();
  showPrimaryOverlay();
  // app.js already ran its first render before login happened (with
  // CURRENT_ROLE still null, which activeColumnLayout() treats as
  // full access) — re-render now that the real role is known, so e.g.
  // a Buyer's hidden Vendor Name column actually takes effect.
  // Only the view that is actually showing needs redrawing (the dashboard
  // is the default landing page; the grid is only built when opened).
  if(typeof resetDashForUser === 'function') resetDashForUser();
  rerenderForUser();
}
// Redraws what's showing after the role or the vendor-name switch changes
function rerenderForUser(){
  if(typeof renderDashboard === 'function' && document.getElementById('viewDash').classList.contains('active')) renderDashboard();
  if(typeof renderGrid === 'function' && document.getElementById('viewAll').classList.contains('active')) renderGrid();
  // The Item Lookup report may already be showing (e.g. a #item= link).
  if(typeof selectedItem !== 'undefined' && selectedItem && typeof renderReport === 'function') renderReport(selectedItem);
}

// The business switch in the profile menu (index.html #profileBiz), for those who may open both
function initProfileBiz(){
  const box = document.getElementById('profileBiz');
  if(!box) return;
  box.hidden = !canSwitchBiz();
  if(box.hidden) return;
  box.innerHTML = '<span class="tb-biz-l">Business</span><span class="tb-biz" role="radiogroup" aria-label="Business"><span class="tb-biz-thumb' + (IS_OC ? ' oc' : '') + '"></span>' +
    ['2xl', 'oc'].map(b => '<button type="button" role="radio" data-b="' + b + '" aria-checked="' + (b === BIZ) + '"' + (b === BIZ ? ' class="on"' : '') + '>' + BIZ_NAME[b] + '</button>').join('') + '</span>';
  box.querySelectorAll('button').forEach(b => b.onclick = e => {
    e.stopPropagation();   // keep the menu open while the pill slides
    if(b.dataset.b === BIZ) return;
    box.querySelectorAll('button').forEach(x => { x.classList.toggle('on', x === b); x.setAttribute('aria-checked', x === b); });
    box.querySelector('.tb-biz-thumb').classList.toggle('oc', b.dataset.b === 'oc');
    setTimeout(() => switchBiz(b.dataset.b), 160);
  });
}

(function initAuth(){
  if(IS_OC){ document.body.classList.add('biz-oc'); const b = document.querySelector('.brand'); if(b) b.lastChild.textContent = 'Inventory Intelligence · OC Home'; document.title = 'OC Home · ' + document.title; }
  checkRefreshStatus();
  if(restoreSession() && sessionFitsSite()){
    hideLoginOverlay();
    updateTopbarUser();
    applyRoleClass();
    initProfileBiz();
    // A refresh stays on the page it was on (21-Dec-2026); the start page is for a fresh sign-in or a business switch.
    // page-loading: a plain "Loading" screen until dashboard.js has drawn the page.
    if(CURRENT_ROLE !== 'admin' && location.hash.length > 1 && !document.documentElement.hasAttribute('data-switch')) document.body.classList.add('page-loading');
    else showPrimaryOverlay();
    signOutIfSwitchedOff();
    checkSignInAlerts();
  } else {
    showLoginOverlay();
  }
  // Also on every page change and Menu open, so a "no" takes effect in an
  // already-open tab as soon as the person moves anywhere.
  window.addEventListener('hashchange', () => { signOutIfSwitchedOff(); checkSignInAlerts(); });

  const openPrimaryBtn = document.getElementById('openPrimaryBtn');
  if(openPrimaryBtn) openPrimaryBtn.addEventListener('click', () => { showPrimaryOverlay(); signOutIfSwitchedOff(); });

  const form = document.getElementById('loginForm');
  if(form){
    form.addEventListener('submit', e => {
      e.preventDefault();
      const idVal = document.getElementById('loginId').value;
      const pwVal = document.getElementById('loginPassword').value;
      const known = findEmployee(idVal), loginId = known ? known.id : idVal.trim();
      const wrong = () => showLoginOverlay('Incorrect employee ID or password.');
      if(!loginId) return wrong();
      checkLogin(loginId, pwVal).then(j => {
        const emp = j.user || known;   // someone added in User Access is only known to the server
        if(j.removed){ reportSignInFailed(loginId, 'removed'); return wrong(); }
        if(!emp && !j.changed){ reportSignInFailed(loginId, 'unknown ID'); return wrong(); }
        if(!emp) return wrong();   // a server-checked password that was wrong: already logged there
        if(!(j.changed ? j.ok === true : emp.password === pwVal)){ if(!j.changed) reportSignInFailed(loginId, 'wrong password'); return wrong(); }
        if(j.allowed === false){ reportSignInFailed(loginId, 'switched off'); return showLoginOverlay(ACCESS_OFF_MSG); }
        CURRENT_PERMS = permsFrom(j);
        const own = emp.role === 'admin' || emp.biz === 'both' ? BIZ : emp.biz || '2xl';   // no biz = 2XL, wherever they signed in
        saveSession(Object.assign({}, emp, { biz: own }));
        saveAdminPass(j.token || '');   // only the admin's sign-in gets a pass
        recordSignIn(emp.id);
        // the admin and anyone with both businesses pick one first; a switch reloads with that business's data
        if(emp.role === 'admin' || emp.biz === 'both'){ CURRENT_ROLE = emp.role; CURRENT_EMPLOYEE_ID = emp.id; return pickBiz(emp.name, to => { if(to !== BIZ) return switchBiz(to); enterApp(emp); checkSignInAlerts(); }); }
        if(own !== BIZ) return openBiz(own);   // the other business's site (or, on a PC copy, its data)
        enterApp(emp);
        checkSignInAlerts();
      });
    });
  }

  const logoutBtn = document.getElementById('logoutBtn');
  if(logoutBtn){
    logoutBtn.addEventListener('click', () => {
      clearSession();
      // Drop the #item=... / #lookup part of the address too, otherwise the
      // next person to sign in lands on whatever product the last one left.
      try { history.replaceState(null, '', location.pathname + location.search); } catch(e){}
      location.reload();
    });
  }
})();
