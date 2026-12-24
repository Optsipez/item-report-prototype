/* ============================================================
   DASHBOARD — the landing page after login. Built for the purchasing team:
   it answers "what do I need to do today?" before "how are we doing?".

   - A scope picker (Department / Category / Vendor Code), remembered per
     employee, so each buyer sees their own slice instead of the whole company.
   - Four action lists, each with a count and a button that opens exactly
     those items in All Products:
       Reorder now          stock + open POs run out before a NEW order could
                            arrive (the vendor's real lead time, from past
                            receipts), ranked by monthly sales value at risk
       Out of stock, no PO  selling, none in stock, nothing on order
       Late POs             ETA already passed (vs the data date), still open
       Overstock / slow     6+ months old and 12+ months of cover (or no sales),
                            with price and margin so a markdown can be judged
   - How the scope is trading, monthly sales, rising/falling items, what is
     landing soon, POs expired, units due by month.

   "Selling" is real sales in the last 3 complete months of data — not the
   grid's AVG column, which for brand-new items is only an estimate from the
   PO. Lead times come from js/lead-times.js (measured from past receipts,
   median per vendor). All dates are relative to DATA_AS_OF (the export date,
   in po-data.js), not today's clock. Vendor names are only shown to roles
   allowed to see them (canSeeVendorName).
   ============================================================ */
// Called on each sign-in from auth.js's enterApp.
function resetDashForUser(){
  dashScope = null; dashTab = null; dashHeaderCollapsed = DASH_PHONE;      // the next person gets their own remembered scope
  poDataScope = null; poDataVendorAmbiguous = null;
  simScope = null; simVendorAmbiguous = null;
}

const DAY = 86400000;
let dashTab = null;                // which action list is open
let dashScope = null;              // { dept, cat, vendor } — loaded per employee
let dashCurrentTab = null;
// The frozen header (Show me + Needs attention tiles) can be collapsed down
// to just the greeting line, independently of it being frozen -- freeze
// and collapse are two different axes (pinned-or-not, shown-or-not), not
// a single either/or toggle.
// phones start with the filter boxes folded away (Collapse / Expand still switches them)
const DASH_PHONE = typeof matchMedia === 'function' && matchMedia('(max-width:760px)').matches;
let dashHeaderCollapsed = DASH_PHONE;
// Landing soon: by logistics status, whatever the ETA. Goods at port or awaiting
// GRN have ETAs already past, so a date window would hide them. Closest to the
// warehouse first, then soonest ETA.
const DASH_LANDING_ORDER = ['GRN Pending', 'At Port', 'In Transit', 'Released'];
// Landing soon's two tick-box filters: statuses and vendor codes ([] = all), which
// list is open ('st' | 'vend' | null) and the vendor list's search text.
let dashLandSt = [], dashLandVend = [], dashLandOpen = null, dashLandQ = '';
document.addEventListener('click', e => { if(dashLandOpen && !e.target.closest('.dash-tick')){ dashLandOpen = null; dashLandQ = ''; if(typeof renderDashboard === 'function') renderDashboard(); } });
// One tick-box dropdown: opts = [[value, label, count]]
function dashTickPick(key, label, opts, sel, allText){
  const open = dashLandOpen === key, picked = opts.filter(o => sel.includes(o[0]));
  const sum = !sel.length ? allText : sel.length === 1 ? (picked[0] ? picked[0][1] : sel[0]) : sel.length + ' selected';
  return '<div class="dash-tick" data-tick="' + key + '"><span class="dash-tick-k">' + label + '</span>' +
    '<button type="button" class="dr-ms-btn dash-tick-btn' + (sel.length ? ' dr-ms-active' : '') + '" title="' + dashEsc(picked.map(o => o[1]).join(', ')) + '">' + dashEsc(sum) + '<span class="dr-ms-caret">▾</span></button>' +
    (open ? '<div class="dr-ms-panel dash-tick-panel">' +
      (opts.length > 12 ? '<input type="search" class="dash-tick-search" placeholder="Search…" autocomplete="off" value="' + dashEsc(dashLandQ) + '">' : '') +
      (sel.length ? '<button type="button" class="dr-ms-clear dash-tick-clear">Clear</button>' : '') +
      opts.map(([v, l, n]) => '<label class="dr-ms-opt' + (sel.includes(v) ? ' dr-ms-checked' : '') + '"><input type="checkbox" value="' + dashEsc(v) + '"' + (sel.includes(v) ? ' checked' : '') + '><span class="dr-ms-lbl">' + dashEsc(l) + ' (' + dashInt(n) + ')</span></label>').join('') +
    '</div>' : '') + '</div>';
}
// POs Expired's Status pick: '' = all, else one of logistics' own statuses (dashLogStatus)
// POs Expired: the same two tick-box filters ([] = all)
let dashExpSt = [], dashExpVend = [];
// every card tick-box list: data-tick key -> [get, set]
const DASH_TICKS = { st: [() => dashLandSt, v => { dashLandSt = v; }], vend: [() => dashLandVend, v => { dashLandVend = v; }],
  est: [() => dashExpSt, v => { dashExpSt = v; }], evend: [() => dashExpVend, v => { dashExpVend = v; }] };
const dashTicksSet = () => Object.values(DASH_TICKS).some(([g]) => g().length);
// Logistics' own word for a PO (PO_SHIP[7]) -- Under Process, Short Ship, Next Booking ...,
// all of which the app counts as Pending. Data imported before it was kept: 'Pending'.
function dashLogStatus(po){
  const s = PO_SHIP[po] || [];
  if(s.length < 8) return 'Pending';
  const v = String(s[7] || '').trim();
  return !v ? 'Not in logistics file' : v === 'Under Proces' ? 'Under Process' : v;
}
let dashReorderMode = 'rules';     // 'rules' (the repeat-order steps, default) | 'cover' (SM+PM) | 'recovery' (Recovery%) -- buyer's choice of lens
/* Repeat-order steps (user, 22-Dec-2026), on Plan Codes A, K, C, P only (H, D, N, U, B and the rest ignored),
   checked in this order; the first one an item fails takes it out:
     pim  on order and PIM (PO ÷ AVG) over 4 months: enough already coming
     sim  SIM (SOH ÷ AVG) over 5 months: enough in stock
     avg  AVG under 5 pieces a month: not performing
     d49  Disct% over 49%: highly discounted
     d39  Disct% over 39% and Now × 0.95 (VAT out) ÷ L-Cost 1.8 or less: margin too thin
   AVG is the AVG column at the page's 3/6/9/All window, floored at 1 for SIM / PIM as in Cover. What is left is
   the list; an item already on order (PIM 4 or under) is marked "on order, not enough". */
const DASH_REORDER_OUT = [['pim', 'PIM over 4 months'], ['sim', 'SIM over 5 months'], ['avg', 'AVG under 5'], ['d49', 'Disc over 49%'], ['d39', 'Disc over 39%, margin factor 1.8 or less']];
const dashReorderStep = (it, soh, po, avg) => {
  const m = Math.max(avg, 1), disc = (Number(it['Disct%']) || 0) * 100, lc = Number(it['L-Cost (Aed)']) || 0;
  const mf = lc > 0 ? (Number(it['Now (Aed)']) || 0) * 0.95 / lc : null;
  return po > 0 && po / m > 4 ? 'pim' : soh / m > 5 ? 'sim' : avg < 5 ? 'avg' : disc > 49 ? 'd49' : disc > 39 && mf != null && mf <= 1.8 ? 'd39' : null;
};
// Cover mode's cutoffs, each "under this many months", editable in the UI; null = no limit.
// SIM = SM (stock cover), PIM = PM (on-order cover), TIM = SIM + PIM. Default: SIM under 5.
const DASH_REORDER_LIM_DEFAULT = { sim: 5, pim: null, tim: null };
let dashReorderLim = { ...DASH_REORDER_LIM_DEFAULT };
const DASH_REORDER_LIM_NAMES = [['sim', 'SIM'], ['pim', 'PIM'], ['tim', 'TIM']];
let dashReorderRecoveryPct = 30;   // Recovery mode's cutoff (Recovery% > this), editable in the UI
// Recovery cutoffs, each editable on its own card: Rising needs over up, Falling under down
const DASH_MOVER_CUT_DEFAULT = { up: 70, down: 50 };
const dashMoverCut = { ...DASH_MOVER_CUT_DEFAULT };
const DASH_MOVER_MRG = 1.95;       // Rising needs this year's margin at GSM or better

function dashEsc(s){
  return String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}
function dashSubtitle(){
  if(CURRENT_ROLE === 'ceo' || CURRENT_ROLE === 'admin') return 'The whole business at a glance.';
  if(CURRENT_ROLE === 'manager') return 'How the range is performing, and what needs chasing.';
  return 'What needs your attention, in your area.';
}
const dashInt = n => numFmtOf(0).format(Math.round(n));
function dashCompact(n){
  const a = Math.abs(n);
  if(a >= 1e6) return (n / 1e6).toFixed(a >= 1e7 ? 0 : 1) + 'M';
  if(a >= 1e4) return Math.round(n / 1e3) + 'K';
  return dashInt(n);
}
function dashDate(iso){
  const d = new Date(iso + 'T00:00:00');
  return d.getDate() + ' ' + MONTHS[d.getMonth()] + " '" + String(d.getFullYear()).slice(-2);
}
const dashAsOf = () => new Date(DATA_AS_OF + 'T00:00:00');
// Stock and sales/PO can come from different exports -- say both.
// The one page header (21-Dec-2026): the page's name (the same as in the sidebar), a line on what it shows,
// the data date, then the page's buttons. Static pages (index.html) carry the same markup with [data-asof].
const dashHead = (title, sub, links) => '<div class="dash-hero"><div class="dash-title-block"><h1 class="dash-title">' + dashEsc(title) + '</h1>' +
  '<p class="dash-meta">' + sub + '<span class="dash-meta-dot">·</span><span class="dash-asof">' + dashEsc(dashAsOfText()) + '</span></p></div>' +
  (links ? '<div class="dash-links">' + links + '</div>' : '') + '</div>';
const dashAsOfText = () => STOCK_AS_OF === DATA_AS_OF && SALES_AS_OF === DATA_AS_OF ? 'Data as of ' + dashDate(DATA_AS_OF)
  : SALES_AS_OF === STOCK_AS_OF ? 'Stock & sales as of ' + dashDate(STOCK_AS_OF) + ' · POs to ' + dashDate(DATA_AS_OF)
  : 'Stock as of ' + dashDate(STOCK_AS_OF) + ' · sales to ' + dashDate(SALES_AS_OF) + ' · POs to ' + dashDate(DATA_AS_OF);
const dashLink = code => 'href="#item=' + encodeURIComponent(code) + '"';
const dashPOLink = po => 'href="#po=' + encodeURIComponent(po) + '"';

/* Page Access, Stock Dashboard columns (stage 2): a table tagged data-cols="dashboard.<t>" loses
   each column whose 'dashboard.<t>.c.<key>' is No; key = th[data-k] or its heading's first text,
   letters and digits only. Only for tables without merged cells. The exports drop the same. */
// Vendors never reordered, left out of Reorder now only (user, 8-Dec-2026): V2286 SAPSA BEDS
const DASH_NO_REORDER_VENDORS = ['V2286'];
const DASH_ACC_COLS = [
  ['reorder', 'Reorder now table', [['cpc', 'CPC'], ['vendor', 'Vendor'], ['cover', 'Cover / Recovery%'], ['salesatriskmo', 'Sales at risk / mo']]],
  ['oos', 'Out of stock, no PO table', [['cpc', 'CPC'], ['vendor', 'Vendor'], ['soldmo', 'Sold / mo'], ['sold3mo', 'Sold (3 mo)'], ['leadtime', 'Lead time']]],
  ['late', 'Late POs table', [['vendorcode', 'Vendor code'], ['vendor', 'Vendor'], ['lines', 'Lines'], ['units', 'Units'], ['eta', 'ETA'], ['lateby', 'Late by']]],
  ['over', 'Overstock / slow table', [['stock', 'Stock'], ['cover', 'Cover'], ['age', 'Age'], ['tiedupaed', 'Tied up (AED)'], ['price', 'Price'], ['margin', 'Margin']]],
  ['movers', 'Rising and Falling tables (and their Excel)', [['desc', 'Desc'], ['vendorcode', 'Vendor Code'], ['vendorname', 'Vendor Name'], ['soh', 'SOH'], ['po', 'PO'], ['lastgrn', 'Last GRN'], ['crntst3m', 'Crnt S/T 3M'], ['prvgrn', 'Prv GRN'], ['prvst3m', 'Prv S/T 3M'], ['mrghis', 'Mrg HIS']]],
  ['landing', 'Landing soon table (and its Excel)', [['vendor', 'Vendor'], ['units', 'Units'], ['status', 'Status'], ['eta', 'ETA']]],
  ['expired', 'POs Expired table (and its Excel)', [['vendor', 'Vendor'], ['status', 'Status'], ['etd', 'ETD'], ['days', 'Days'], ['units', 'Units']]],
  // the two discount banding tables, Stock and Sales columns apart (user, 22-Dec-2026)
  ['bands', 'Discount banding table', [['items', 'Items'], ['units', 'Units'], ['atcost', 'At cost'], ['atwas', 'At Was'], ['atnow', 'At Now'], ['ofstock', '% of stock'], ['disc', 'Disc %'], ['marginfactor', 'Margin factor'], ['margin', 'Margin %']]
    .map(([k, l]) => ['stock.' + k, 'Stock: ' + l]).concat([['items', 'Items'], ['units', 'Units'], ['cogs', 'COGS'], ['rsp', 'RSP'], ['netsale', 'Net sale'], ['ofsales', '% of sales'], ['disc', 'Disc %'], ['marginfactor', 'Margin factor'], ['margin', 'Margin %']]
    .map(([k, l]) => ['sales.' + k, 'Sales: ' + l]))],
  ['bandage', 'Discount banding by stock age table', [['stock.items', 'Stock: Items'], ['stock.units', 'Stock: Units'], ['stock.atcost', 'Stock: At cost'], ['stock.ofstock', 'Stock: % of stock'],
    ['sales.units', 'Sales: Units'], ['sales.netsale', 'Sales: Net sale'], ['sales.ofsales', 'Sales: % of sales']]],
];
const accSlug = t => String(t || '').toLowerCase().replace(/[^a-z0-9]+/g, '');
// With a group row above (SIM PIM, Option Count) a column's key is '<group>.<column>', and
// 'base.g.<group>' switches the whole group; group headings shrink or go with their columns.
// a row's cells less the hierarchy bracket cells (class acc-x, Option Count), which no column switch touches
const accCells = r => [...r.cells].filter(c => !c.classList.contains('acc-x'));
const accLeafKeys = t => {
  const rows = [...t.tHead.rows], leaf = rows[rows.length - 1], grp = rows.length > 1 ? rows[0] : null, gOf = [];
  if(grp){ let i = 0; accCells(grp).forEach(th => { const k = th.dataset.k || accSlug(th.textContent); for(let j = 0; j < th.colSpan; j++) gOf[i++] = k; }); }
  return { leaf, grp, keys: accCells(leaf).map((th, i) => [gOf[i] || '', th.dataset.k || accSlug(th.firstChild && th.firstChild.textContent)]) };
};
/* Long tables (21-Dec-2026): only the rows near the screen are on the page; the others stand in as one empty row
   per chunk, as tall as they are, and are filled in and taken out again while scrolling. A laptop froze on PO Data
   with all 5,000 rows on the page. Use: '<tbody>' + lazyRows(list) + '</tbody>', then lazyWire(root) once the html
   is on the page and BEFORE accDropCols.
     list  html of one row, or [html, rows] for rows that must stay together (rowspans)
     sizer a hidden row with each column's longest cell, so the columns keep the full table's widths */
// What a page's html still needs once it is on the page, by id. A redraw can start inside another one (leaving a box
// that was being typed in), so ids are never reused; the oldest are dropped, in case some html was never shown.
function pendingStore(){
  const m = new Map(); let id = 0;
  return { put(v){ m.set(++id, v); if(m.size > 60) m.delete(m.keys().next().value); return id; }, take(i){ const v = m.get(+i); m.delete(+i); return v; } };
}
const LAZY_CHUNK = 60, lazyStore = pendingStore();
let lazyTables = [];
// the widest cell of every column, by its text as drawn; add(row html), then cells()
let lazyPen = null;
function lazySizer(){
  if(!lazyPen){ lazyPen = document.createElement('canvas').getContext('2d'); lazyPen.font = '600 13px Inter, sans-serif'; }
  const best = [], len = [];
  return { add(html){ html.split('</td>').forEach((c, i, a) => { if(i === a.length - 1) return; const n = lazyPen.measureText(c.replace(/<[^>]*>/g, '').replace(/&\w+;/g, '&')).width; if(!(n <= len[i])){ len[i] = n; best[i] = c; } }); },
    cells: () => best.map(c => c.replace(/ rowspan="\d+"/, '') + '</td>').join('') };
}
const lazySizeRow = cells => '<tr class="lazy-size" aria-hidden="true">' + cells + '</tr>';
function lazyRows(list, sizeRow){
  const blocks = list.map(b => Array.isArray(b) ? b : [b, 1]), total = blocks.reduce((n, b) => n + b[1], 0);
  if(total <= LAZY_CHUNK * 3) return blocks.map(b => b[0]).join('');
  if(!sizeRow){ const z = lazySizer(); blocks.forEach(b => z.add(b[0].replace(/^<tr[^>]*>/, ''))); sizeRow = lazySizeRow(z.cells()); }
  const chunks = [];
  let cur = null;
  blocks.forEach(([html, n]) => { if(!cur || cur.n >= LAZY_CHUNK) chunks.push(cur = { html: '', n: 0, els: null }); cur.html += html; cur.n += n; });
  const id = lazyStore.put(chunks);
  return sizeRow + chunks[0].html + chunks.slice(1).map((c, i) => '<tr class="lazy-rows" data-lazy="' + id + '" data-i="' + (i + 1) + '" style="height:' + c.n * 36 + 'px"><td></td></tr>').join('');
}
function lazyWire(root){
  root.querySelectorAll('table').forEach(t => {
    const gaps = t.querySelectorAll('tr.lazy-rows');
    if(!gaps.length) return;
    const chunks = lazyStore.take(gaps[0].dataset.lazy);
    if(!chunks) return;   // wired already
    gaps.forEach(tr => { chunks[tr.dataset.i].gap = tr; });
    lazyTables.push({ t, chunks, cols: t.dataset.cols, head: t.dataset.cols ? t.tHead.cloneNode(true) : null, sized: false });
  });
  requestAnimationFrame(lazyCheck);
}
function lazyFill(L, c){
  const box = document.createElement('div');
  box.innerHTML = '<table' + (L.cols ? ' data-cols="' + L.cols + '"' : '') + '><tbody>' + c.html + '</tbody></table>';
  const t = box.firstChild;
  if(L.head){ t.prepend(L.head.cloneNode(true)); accDropCols(box); }   // the same columns left out as in the table itself
  c.els = [...t.tBodies[0].rows];
  c.gap.replaceWith(...c.els);
}
// fills chunks within a screen or two of the window, empties the ones far away; the first chunk always stays
function lazyCheck(){
  lazyTables = lazyTables.filter(L => L.t.isConnected);
  const near = innerHeight + 600, far = near * 3;
  lazyTables.forEach(L => {
    if(!L.t.offsetParent) return;
    if(!L.sized){   // real row height, from the rows on the page
      L.sized = true;
      const rows = [...L.t.tBodies[0].rows].filter(r => !r.className.startsWith('lazy-')), h = rows.length && (rows[rows.length - 1].getBoundingClientRect().bottom - rows[0].getBoundingClientRect().top) / rows.length;
      if(h) L.chunks.forEach(c => { if(c.gap) c.gap.style.height = Math.round(c.n * h) + 'px'; });
    }
    const at = L.chunks.slice(1).map(c => ({ c, top: (c.els ? c.els[0] : c.gap).getBoundingClientRect().top, bottom: (c.els ? c.els[c.els.length - 1] : c.gap).getBoundingClientRect().bottom }));
    at.forEach(({ c, top, bottom }) => {
      if(!c.els && bottom > -near && top < innerHeight + near) lazyFill(L, c);
      else if(c.els && (bottom < -far || top > innerHeight + far)){
        c.gap.style.height = (bottom - top) + 'px';
        c.els[0].before(c.gap); c.els.forEach(r => r.remove()); c.els = null;
      }
    });
  });
}
let lazyRaf = 0;
const lazySoon = () => { if(!lazyRaf && lazyTables.length) lazyRaf = requestAnimationFrame(() => { lazyRaf = 0; lazyCheck(); }); };
document.addEventListener('scroll', lazySoon, { passive: true, capture: true });   // capture: tables with their own scroll too
window.addEventListener('resize', lazySoon);
function accDropCols(root){
  root.querySelectorAll('table[data-cols]').forEach(t => {
    if(!t.tHead) return;
    const base = t.dataset.cols, { leaf, grp, keys } = accLeafKeys(t);
    const kill = keys.map(([g, k], i) => [i, g ? !canSeeAcc(base + '.g.' + g) || !canSeeAcc(base + '.c.' + g + '.' + k) : !!k && !canSeeAcc(base + '.c.' + k)]).filter(x => x[1]).map(x => x[0]);
    if(!kill.length) return;
    if(grp){ let i = 0; accCells(grp).forEach(th => { const span = th.colSpan, n = kill.filter(k => k >= i && k < i + span).length; i += span; if(n === span) th.remove(); else th.colSpan = span - n; }); }
    kill.reverse(); [leaf, ...[...t.tBodies].flatMap(b => [...b.rows]), ...(t.tFoot ? [...t.tFoot.rows] : [])].forEach(r => { const cs = accCells(r); kill.forEach(i => { if(cs[i]) cs[i].remove(); }); });
  });
}
// Sales Dashboard: hidden in place (its block switches count cells by position). Only headings
// with data-k take part: a column goes when 'base.c.<k>' is No or its group's 'base.g.<k>' is.
function accHideCols(root){
  root.querySelectorAll('table[data-hide-cols]').forEach(t => {
    if(!t.tHead) return;
    const base = t.dataset.hideCols, rows = [...t.tHead.rows], leaf = rows[rows.length - 1], grp = rows.length > 1 ? rows[0] : null, gOf = [];
    if(grp){ let i = 0; [...grp.cells].forEach(th => { th.dataset.span = th.dataset.span || th.colSpan; for(let j = 0; j < +th.dataset.span; j++) gOf[i++] = th.dataset.k || ''; }); }
    const off = new Set([...leaf.cells].map((th, i) => [i, (gOf[i] && !canSeeAcc(base + '.g.' + gOf[i])) || (th.dataset.k && !canSeeAcc(base + '.c.' + th.dataset.k))]).filter(x => x[1]).map(x => x[0]));
    if(!off.size) return;
    [leaf, ...[...t.tBodies].flatMap(b => [...b.rows])].forEach(r => { if([...r.cells].some(c => c.colSpan > 1)) return; off.forEach(i => { if(r.cells[i]) r.cells[i].style.display = 'none'; }); });
    if(grp){ let i = 0; [...grp.cells].forEach(th => { const span = +th.dataset.span, n = [...off].filter(k => k >= i && k < i + span).length; i += span; if(n === span) th.style.display = 'none'; else th.colSpan = span - n; }); }
  });
}
// an export's columns, less the switched-off ones; alias: export heading -> column key ('' = always kept)
function dashFilterExport(base, o, alias){
  const keep = o.header.map(h => { const k = alias && h in alias ? alias[h] : accSlug(h); return !k || canSeeAcc(base + '.c.' + k); });
  const f = a => a && a.filter((_, i) => keep[i]);
  return Object.assign({}, o, { header: f(o.header), types: f(o.types), widths: f(o.widths), rows: o.rows.map(f) });
}

/* ---------- scope (per employee, remembered in this browser) ---------- */
// Same seven fields the All Products filter panel offers (FILTER_FIELD_MAP
// in app.js), so the dashboard can be scoped by anything All Products can
// be filtered by. dept/cat/vendor came first; range/group/puda/plan match
// it up to full parity.
// grp: the All / KAF / WOS range switch ('' = All), see CAT_GROUPS in app.js.
// sub (Sub Group) is only offered on SIM PIM; elsewhere it stays '' and filters nothing
const DASH_SCOPE_DEFAULTS = { grp: '', dept: '', cat: '', vendor: '', range: '', group: '', sub: '', puda: '', plan: '', event: '', life: '', pp: '' };
function dashScopeKey(){ return 'dashScope:' + (CURRENT_EMPLOYEE_ID || 'anon'); }
function dashLoadScope(){
  let s = null;
  try { s = JSON.parse(localStorage.getItem(dashScopeKey()) || 'null'); } catch(e){}
  dashScope = { ...DASH_SCOPE_DEFAULTS, ...(s || {}) };
}
function dashSaveScope(){ try { localStorage.setItem(dashScopeKey(), JSON.stringify(dashScope)); } catch(e){} }
const dashScopeIsSet = (scope = dashScope) => Object.keys(DASH_SCOPE_DEFAULTS).some(k => (scope[k] || '').length);
// PO Data keeps its own Show me filters, saved separately -- picking a Plan
// on the dashboard must not change PO Data, and vice versa.
let poDataScope = null, poDataVendorAmbiguous = null;
const poDataScopeKey = () => 'poDataScope:' + (CURRENT_EMPLOYEE_ID || 'anon');
function poDataLoadScope(){
  let s = null;
  try { s = JSON.parse(localStorage.getItem(poDataScopeKey()) || 'null'); } catch(e){}
  poDataScope = { ...DASH_SCOPE_DEFAULTS, ...(s || {}) };
}
// Each Show me bar reads/writes its own filter state through one of these.
const DASH_SLOT = {
  get: () => dashScope, set: s => { dashScope = s; dashSaveScope(); },
  getAmb: () => dashVendorAmbiguous, setAmb: a => { dashVendorAmbiguous = a; },
};
const PODATA_SLOT = {
  get: () => poDataScope, set: s => { poDataScope = s; try { localStorage.setItem(poDataScopeKey(), JSON.stringify(s)); } catch(e){} },
  getAmb: () => poDataVendorAmbiguous, setAmb: a => { poDataVendorAmbiguous = a; },
};
// PO_LINES carries only [po, item, desc, qty, eta, vendor, dept, cat] — no
// Range Name/Group Desc/PUDA Desc/Plan Code, so a PO line's own item is
// looked up here for those four.
const DASH_ITEM_BY_CODE = (() => {
  const m = {};
  ITEMS.forEach(it => { m[it['Item Code']] = it; });
  return m;
})();
// Vendor code filter accepts a typed vendor NAME too, resolved to its code
// on blur/change -- for every role, buyers included. Buyers must never see
// Vendor Name anywhere (canSeeVendorName()), so this never displays the
// name: the box always ends up showing the code, same as if they'd typed it
// directly. It's the same lookup logic Managers/CEO get, just with the name
// side of it kept invisible for buyers rather than a separate code path.
// VENDOR_CODES / VENDOR_NAME_TO_CODE are defined in app.js (loads first) --
// All Products' own Vendor Code filter search box uses the same two maps.
// "LUM" or "Ingenium" can genuinely match several DIFFERENT vendors, not
// just one -- silently picking the first (old behaviour) could quietly
// filter to the wrong company. This looks up every distinct vendor CODE
// whose name matches (exact tie, else prefix, else "contains" -- never a
// mix of tiers) and reports how many there are, so the caller can refuse to
// guess when there's more than one.
//   { type:'empty' } | { type:'code', code } -- already a real code, as-is
//   { type:'resolved', code } -- exactly one name match
//   { type:'ambiguous', codes:[...] } -- 2+ distinct vendors match
//   { type:'unmatched' } -- no code and no name matches at all
function vendorNameLookup(raw){
  const v = String(raw || '').trim();
  if(!v) return { type: 'empty' };
  if(VENDOR_CODES.has(v.toUpperCase())) return { type: 'code', code: v };
  const lower = v.toLowerCase();
  if(VENDOR_NAME_TO_CODE[lower]) return { type: 'resolved', code: VENDOR_NAME_TO_CODE[lower] };
  const names = Object.keys(VENDOR_NAME_TO_CODE);
  let hits = names.filter(n => n.startsWith(lower));
  if(!hits.length) hits = names.filter(n => n.includes(lower));
  if(!hits.length) return { type: 'unmatched' };
  const codes = [...new Set(hits.map(n => VENDOR_NAME_TO_CODE[n]))];   // same vendor, different name spellings -> not ambiguous
  return codes.length === 1 ? { type: 'resolved', code: codes[0] } : { type: 'ambiguous', codes };
}
// Set by the vendor field's change handler when a typed name matches more
// than one vendor -- { raw: what was typed, codes: [...] } or null. Read by
// dashScopeBar() to flag the box and by dashVendorAmbiguousTip() for its
// tooltip; never lists names for a buyer, only codes (canSeeVendorName()).
let dashVendorAmbiguous = null;
function dashVendorAmbiguousTip(amb = dashVendorAmbiguous){
  if(!amb) return '';
  const showNames = canSeeVendorName();
  const shown = amb.codes.slice(0, 8);
  const list = shown.map(c => {
    if(!showNames) return c;
    const it = ITEMS.find(i => i['Vendor Code'] === c);
    return it ? c + ' (' + it['Vendor Name'] + ')' : c;
  }).join(', ');
  const more = amb.codes.length > shown.length ? ', +' + (amb.codes.length - shown.length) + ' more' : '';
  return 'Matches ' + amb.codes.length + ' vendors: ' + list + more + '. Type the exact code, or more letters to narrow it down.';
}
// The visible list under the box -- the tooltip above is easy to miss since
// nothing prompts you to hover; this is the actual click-to-pick UI.
function dashVendorOptionsHtml(amb = dashVendorAmbiguous){
  if(!amb) return '';
  const showNames = canSeeVendorName();
  const shown = amb.codes.slice(0, 8);
  const more = amb.codes.length - shown.length;
  const opts = shown.map(c => {
    const it = ITEMS.find(i => i['Vendor Code'] === c);
    const label = showNames && it ? c + ' — ' + it['Vendor Name'] : c;
    return '<button type="button" class="dash-vendor-opt" data-code="' + dashEsc(c) + '">' + dashEsc(label) + '</button>';
  }).join('');
  return '<div class="dash-vendor-options">' + opts +
    (more > 0 ? '<div class="dash-vendor-more">+' + more + ' more — type more letters to narrow it down</div>' : '') +
    '</div>';
}
// A scope field is either a single string (dashboard's own Show me bar) or
// an array of selected values (the date-range popup's multi-select
// Department/Category/Plan) -- empty string/array both mean "no filter".
function scopeFieldMatch(val, selected){
  if(Array.isArray(selected)) return selected.length === 0 || selected.includes(val);
  return !selected || val === selected;
}
// scope defaults to dashScope -- the date-range popup's own "Show me" bar
// (app.js) reuses this exact matching logic with its own drScope instead.
// Range Name / Group Desc / PUDA Desc: ignore case and extra spaces. Text
// that IS one of the field's values (e.g. a picked suggestion) matches that
// value only; anything else matches every value containing it -- so typing
// "Comforter Set" finds "A.Soft Furnishing / Comforter Set".
const dashNormText = s => String(s == null ? '' : s).toLowerCase().replace(/\s+/g, ' ').trim();
const DASH_TEXT_FIELD = { range: 'Range Name', group: 'Group Desc', puda: 'PUDA Desc' };
const dashTextValues = {};
function dashTextMatch(key, val, q){
  // a multi-pick (SIM PIM) is a list of exact values
  if(Array.isArray(q)) return !q.length || q.some(v => dashNormText(v) === dashNormText(val));
  if(!q) return true;
  const n = dashNormText(q), v = dashNormText(val);
  if(!dashTextValues[key]) dashTextValues[key] = new Set(ITEMS.map(i => dashNormText(i[DASH_TEXT_FIELD[key]])));
  return dashTextValues[key].has(n) ? v === n : v.includes(n);
}
function dashItemInScope(it, scope){
  scope = scope || dashScope;
  const planVal = String(it['Current Plan Code'] || '').toUpperCase();
  const planSel = Array.isArray(scope.plan) ? scope.plan.map(p => String(p).toUpperCase()) : (scope.plan ? String(scope.plan).toUpperCase() : scope.plan);
  return inCatGroup(it['Catg Code'], scope.grp) &&
    scopeFieldMatch(it['Department Desc'], scope.dept) &&
    scopeFieldMatch(it['Category'], scope.cat) &&
    (Array.isArray(scope.vendor) ? !scope.vendor.length || scope.vendor.some(v => String(v).toUpperCase() === String(it['Vendor Code']).toUpperCase())
      : !scope.vendor || String(it['Vendor Code']).toUpperCase() === scope.vendor.toUpperCase()) &&
    dashTextMatch('range', it['Range Name'], scope.range) &&
    dashTextMatch('group', it['Group Desc'], scope.group) &&
    scopeFieldMatch(it['Sub Group Desc'], scope.sub) &&
    dashTextMatch('puda', it['PUDA Desc'], scope.puda) &&
    scopeFieldMatch(planVal, planSel) &&
    scopeFieldMatch(it['Event'], scope.event) && scopeFieldMatch(it['Lifestyle'], scope.life) && scopeFieldMatch(it['Price Point'], scope.pp);
}
function dashLineInScope(l, scope = dashScope){   // a PO line: [po, item, desc, qty, eta, vendor, dept, cat]
  if(scope.grp){
    const it = DASH_ITEM_BY_CODE[l[1]];
    if(!inCatGroup(it ? it['Catg Code'] : CAT_DESC_CODE[String(l[7]).trim().toLowerCase()], scope.grp)) return false;
  }
  // every field is one value or a list (multi-pick, 15-Dec-2026); empty = no filter
  const on = k => [].concat(scope[k] || []).filter(Boolean).length > 0;
  const any = (k, v) => { const a = [].concat(scope[k] || []).filter(Boolean); return !a.length || a.some(x => String(x).toUpperCase() === String(v).toUpperCase()); };
  if(['range', 'group', 'sub', 'puda', 'plan', 'event', 'life', 'pp'].some(on)){
    const it = DASH_ITEM_BY_CODE[l[1]];
    if(!it) return false;
    if(!dashTextMatch('range', it['Range Name'], scope.range)) return false;
    if(!dashTextMatch('group', it['Group Desc'], scope.group)) return false;
    if(!scopeFieldMatch(it['Sub Group Desc'], scope.sub)) return false;
    if(!dashTextMatch('puda', it['PUDA Desc'], scope.puda)) return false;
    if(!any('plan', it['Current Plan Code'])) return false;
    if(!scopeFieldMatch(it['Event'], scope.event) || !scopeFieldMatch(it['Lifestyle'], scope.life) || !scopeFieldMatch(it['Price Point'], scope.pp)) return false;
  }
  return any('dept', l[6]) && any('cat', l[7]) && any('vendor', l[5]);
}

/* ---------- lead time: the vendor's own measured median, else the overall one ---------- */
function dashLeadDays(vendorCode){
  const v = LEAD_TIMES.vendors[vendorCode];
  return v && v[1] >= LEAD_TIMES.MIN_LEAD_RECEIPTS ? v[0] : LEAD_TIMES.overall;
}
const dashDaysToMonths = d => d / 30.4;

/* ---------- months ---------- */
function dashWindows(){
  const last = MONTH_WINDOW[MONTH_WINDOW_LAST_DATA];
  const months = [];
  let y = last.year, m = last.m;
  for(let i = 0; i < 24; i++){ months.push({ year: y, m }); if(--m < 0){ m = 11; y--; } }
  months.reverse();
  const partial = last.year === REPORT_MONTH.year && last.m === REPORT_MONTH.month;   // latest month still in progress
  const complete = partial ? months.slice(0, 23) : months;
  return { partial, rate: complete.slice(-3), prior: complete.slice(-6, -3), year: complete.slice(-12), lastIdx: MONTH_WINDOW_LAST_DATA };
}
const unitsIn = (it, wins) => wins.reduce((a, mo) => { const yr = it.years[String(mo.year)]; return a + (yr ? (yr.sales[mo.m] || 0) : 0); }, 0);

/* ---------- the numbers ---------- */
/* Reorder / Out of stock / Overstock only look at these Plan Codes (CPC); the rest never show. */
const DASH_PLAN_CODES = new Set(['A', 'K', 'C', 'P']);
const dashPlan = it => String(it['Current Plan Code'] || '').trim().toUpperCase();
const dashPlanCell = it => '<td class="plan-cell dash-cpc">' + dashEsc(dashPlan(it)) + '</td>';

/* Discount bands -- the buying team's Excel formula on an item's Disct%:
   =IF(LEFT(d,1)="N","No Price",IF(d<0.104,"0-10%",IF(d<0.204,"11-20%", ...
   IF(d<0.804,"71-80%",IF(d>0.80401,"Above 80%"))))). Our data stores a
   numeric 0 instead of an "N..." text for items with no price, so "No
   Price" here is an item with neither a Now nor a Was price. The formula
   leaves 0.804-0.80401 in no band; those few go to 71-80%. */
const DASH_DISC_BANDS = ['No Price', '0-10%', '11-20%', '21-30%', '31-40%', '41-50%', '51-60%', '61-70%', '71-80%', 'Above 80%'];
function dashDiscBand(it){
  if(!(Number(it['Now (Aed)']) || 0) && !(Number(it['Was (Aed)']) || 0)) return 'No Price';
  const d = Number(it['Disct%']) || 0;
  if(d < 0.104) return '0-10%';
  if(d < 0.204) return '11-20%';
  if(d < 0.304) return '21-30%';
  if(d < 0.404) return '31-40%';
  if(d < 0.504) return '41-50%';
  if(d < 0.604) return '51-60%';
  if(d < 0.704) return '61-70%';
  if(d <= 0.80401) return '71-80%';
  return 'Above 80%';
}
// Latest GRN vs the one before it: sell-through over the 3 months starting with each
// GRN's month (sold ÷ that GRN's qty). The latest GRN is Lrcv Date/Qty; the one before
// is the previous month with GRN received (monthly, so known to the month). Left out:
// no GRN-sourced Lrcv, no earlier GRN, under 3 months between them, or the latest
// GRN's 3 months not yet complete.
function dashGrnMove(it){
  if(it['Lrcv Src'] !== 'GRN') return null;
  const d = parseLrcvDate(it['Lrcv Date']), q = Number(it['Lrcv Qty']) || 0;
  if(!d || !(q > 0)) return null;
  const k = (y, m) => y * 12 + m, mo = i => ({ year: Math.floor(i / 12), m: i % 12 });
  const rcv = i => { const yr = it.years[String(Math.floor(i / 12))]; return yr ? (yr.stock[i % 12] || 0) : 0; };
  // last complete month = the one before the data date's month (not today's)
  const asOf = new Date(DATA_AS_OF + 'T00:00'), cur = k(d.getFullYear(), d.getMonth());
  if(cur + 2 > k(asOf.getFullYear(), asOf.getMonth()) - 1) return null;
  let prev = cur - 3;
  while(prev >= k(2019, 0) && !(rcv(prev) > 0)) prev--;
  if(prev < k(2019, 0)) return null;
  // an earlier GRN inside those 3 months would make the two windows overlap
  if(rcv(cur - 1) > 0 || rcv(cur - 2) > 0) return null;
  const st = (i, qty) => unitsIn(it, [mo(i), mo(i + 1), mo(i + 2)]) / qty * 100;
  const stCur = st(cur, q), stPrev = st(prev, rcv(prev));
  return {
    it, cur: { date: it['Lrcv Date'], qty: q, st: stCur }, prev: { mon: mo(prev), day: ((it.years[String(Math.floor(prev / 12))] || {}).gday || [])[prev % 12] || 0, qty: rcv(prev), st: stPrev },
    d: stCur - stPrev,
    recovery: recoveryPct(tripSoldSinceReceipt(it), sohValue(it), q),
    mrg: yearSaleMargin(it['Item Code'], REPORT_MONTH.year), mrgPrev: yearSaleMargin(it['Item Code'], REPORT_MONTH.year - 1),
  };
}
// inItem / inLine (smart search's results page, 24-Dec-2026): its own item set instead of the dashboard's filters
function dashCompute(inItem = it => dashItemInScope(it), inLine = l => dashLineInScope(l)){
  const W = dashWindows();
  const vendorName = {};
  ITEMS.forEach(it => { vendorName[it['Vendor Code']] = it['Vendor Name']; });
  const R = {
    W, vendorName, items: 0, sold3: 0, prior3: 0, soh: 0, value: 0,
    reorder: [], reorderOut: Object.fromEntries(DASH_REORDER_OUT.map(([k]) => [k, []])), oos: [], over: [], overValue: 0, movers: [],
    monthTotals: MONTH_WINDOW.map(() => 0),
  };
  ITEMS.forEach(it => {
    if(!inItem(it)) return;
    R.items++;
    const sohRaw = Number(it['SOH']) || 0, soh = Math.max(0, sohRaw), po = Number(it['PO-Qty']) || 0;
    const cost = Number(it['L-Cost (Aed)']) || 0;
    const price = Number(it['Now (Aed)']) || Number(it['Was (Aed)']) || 0;
    const s3 = unitsIn(it, W.rate), p3 = unitsIn(it, W.prior), rate = s3 / 3;
    R.sold3 += s3; R.prior3 += p3; R.soh += soh; R.value += soh * cost;
    MONTH_WINDOW.forEach((w, i) => { R.monthTotals[i] += unitsIn(it, [w]); });
    if(DASH_PLAN_CODES.has(dashPlan(it))){
      if(rate > 0 && sohRaw <= 0 && po <= 0) R.oos.push({ it, rate, s3 });
      // Repeat-order criteria -- buyer picks the lens (dashReorderMode):
      // 'cover': combined cover -- stock (SM) plus what's already on order
      // (PM), both in months at the item's own best-average sales pace --
      // checked against dashReorderLim (SIM / PIM / TIM, default SIM < 5). AVG floored at 1 (not 0)
      // so a zero-sales item with something already on order comes out as
      // a huge, correctly-disqualifying cover number instead of a divide-
      // by-zero. avg > 0 is its own separate gate: without it, an item
      // with no sales history, no stock and nothing on order (soh=po=
      // avg=0) would read as "0 months of cover" and wrongly qualify.
      // 'recovery': Recovery% (recoveryPct() in app.js, same figure as
      // Trip Requirement: 0% if SOH >= Lrcv Qty, else sold since ÷ Lrcv Qty) over
      // dashReorderRecoveryPct (30 by default) -- selling fast enough to
      // be running down its cushion, regardless of cover. Both figures are
      // always computed so switching modes doesn't need a recompute pass.
      const avg = Number(it['AVG']) || 0;
      const sm = soh / Math.max(avg, 1);
      const pm = po / Math.max(avg, 1);
      const soldSinceLrcv = tripSoldSinceReceipt(it);
      const recovery = recoveryPct(soldSinceLrcv, sohValue(it), Number(it['Lrcv Qty']) || 0);
      const step = dashReorderMode === 'rules' && !DASH_NO_REORDER_VENDORS.includes(it['Vendor Code']) ? dashReorderStep(it, soh, po, avg) : null;
      if(step) R.reorderOut[step].push(it['Item Code']);
      const qualifies = dashReorderMode === 'rules' ? !step
        : dashReorderMode === 'recovery'
        ? (recovery != null && recovery > dashReorderRecoveryPct)
        : (avg > 0 && [sm, pm, sm + pm].every((v, i) => { const lim = dashReorderLim[DASH_REORDER_LIM_NAMES[i][0]]; return lim == null || v < lim; }));
      if(qualifies && !DASH_NO_REORDER_VENDORS.includes(it['Vendor Code'])){
        R.reorder.push({ it, soh, po, avg, sm, pm, recovery, atRisk: rate * price });
      }
    }
    // Overstock: same A/K/C/P plan codes as Reorder now / Out of stock.
    const age = soh > 0 && DASH_PLAN_CODES.has(dashPlan(it)) ? stkAgeFor(it) : null;
    if(age && age.sno >= 3 && (rate === 0 || soh / rate > 12)){
      const tied = soh * cost;
      R.over.push({ it, soh, cover: rate > 0 ? soh / rate : null, age: age.label, tied, price, margin: marginPct(price, cost) });
      R.overValue += tied;
    }
    const mv = dashGrnMove(it);
    if(mv) R.movers.push(Object.assign(mv, { s3 }));
  });
  // Sales of items not in ITEMS (dropped by the stock logic): sales only.
  SALES_ONLY_ITEMS.forEach(it => {
    if(!inItem(it)) return;
    const s3 = unitsIn(it, W.rate), p3 = unitsIn(it, W.prior);
    R.sold3 += s3; R.prior3 += p3;
    MONTH_WINDOW.forEach((w, i) => { R.monthTotals[i] += unitsIn(it, [w]); });
  });
  // Least cover first in cover mode (most urgent), highest Recovery% first
  // in recovery mode (recovery is never null here -- the qualifying filter
  // above already requires it in this mode).
  R.reorder.sort((a, b) => dashReorderMode === 'recovery' ? b.recovery - a.recovery : (a.sm + a.pm) - (b.sm + b.pm));
  // Buyers place orders per vendor, so also group the reorder list that way
  // -- vendor + its SKU count is the actual ask here, sorted by SKU count.
  // avgRecovery is only averaged over items that actually have one (cover
  // mode can include items with no Lrcv Date, so recovery may be null).
  const rv = {};
  R.reorder.forEach(x => {
    const v = x.it['Vendor Code'];
    const g = rv[v] = rv[v] || { vendor: v, items: 0, atRisk: 0, coverSum: 0, recoverySum: 0, recoveryCount: 0, plans: new Set() };
    g.plans.add(dashPlan(x.it));
    g.items++; g.atRisk += x.atRisk; g.coverSum += x.sm + x.pm;
    if(x.recovery != null){ g.recoverySum += x.recovery; g.recoveryCount++; }
  });
  R.reorderVendors = Object.values(rv).map(g => ({ ...g,
    avgCover: g.coverSum / g.items,
    avgRecovery: g.recoveryCount ? g.recoverySum / g.recoveryCount : null,
  })).sort((a, b) => b.items - a.items);
  R.reorderAtRisk = R.reorder.reduce((a, x) => a + x.atRisk, 0);
  R.oos.sort((a, b) => b.rate - a.rate);
  R.over.sort((a, b) => b.tied - a.tied);
  // Rising: recovery over the cutoff, the latest GRN selling through faster than the one
  // before, and a good margin this year (GSM, 1.95+; no margin this year = not checked).
  // Falling: the reverse -- recovery under the cutoff and the latest GRN selling slower.
  R.risersAll = R.movers.filter(x => x.recovery > dashMoverCut.up && x.d > 0 && (x.mrg == null || x.mrg >= DASH_MOVER_MRG)).sort((a, b) => b.d - a.d);
  R.fallersAll = R.movers.filter(x => x.recovery < dashMoverCut.down && x.d < 0).sort((a, b) => a.d - b.d);

  // open purchase orders in scope, grouped by PO
  const asOf = DATA_AS_OF, groups = {};
  PO_LINES.filter(l => !poCancelled(l[0]) && inLine(l)).forEach(l => {
    const g = groups[l[0]] = groups[l[0]] || { po: l[0], vendor: l[5], eta: l[4], units: 0, lines: 0, codes: new Set() };
    g.units += l[3]; g.lines++; g.codes.add(l[1]); if(l[4] < g.eta) g.eta = l[4];
  });
  const pos = Object.values(groups);
  const daysFrom = eta => Math.round((new Date(eta + 'T00:00:00') - dashAsOf()) / DAY);
  R.latePOs = pos.filter(p => p.eta < asOf).map(p => ({ ...p, late: -daysFrom(p.eta) })).sort((a, b) => b.late - a.late);
  R.soonPOs = pos.filter(p => p.eta >= asOf && daysFrom(p.eta) <= 30).map(p => ({ ...p, in: daysFrom(p.eta) })).sort((a, b) => a.in - b.in);
  R.landingPOs = pos.map(p => ({ ...p, status: (PO_SHIP[p.po] || [])[2], in: daysFrom(p.eta) })).filter(p => DASH_LANDING_ORDER.includes(p.status))
    .sort((a, b) => DASH_LANDING_ORDER.indexOf(a.status) - DASH_LANDING_ORDER.indexOf(b.status) || a.in - b.in);
  R.onOrderUnits = pos.reduce((a, p) => a + p.units, 0);
  R.lateUnits = R.latePOs.reduce((a, p) => a + p.units, 0);
  R.soonUnits = R.soonPOs.reduce((a, p) => a + p.units, 0);
  // POs Expired: still Pending -- Under Process, Short Ship, Next Booking or no
  // logistics entry all map to Pending -- with its ETD (Fnl ETD: logistics' New ETD,
  // else Revised Ship Date, else Ship Date) more than 15 days ago, i.e. before today
  // minus 15 days (25-Nov -> before 10-Nov): it should have shipped by now. ETD, not
  // ETA (user, 2026-11-12); 15 days before today, not the 15th of the month (user,
  // 2026-11-25). Oldest ETD first.
  const today = new Date(); today.setHours(0, 0, 0, 0);
  const cut = new Date(today); cut.setDate(cut.getDate() - 15);
  R.expiredCutoff = cut.getFullYear() + '-' + String(cut.getMonth() + 1).padStart(2, '0') + '-' + String(cut.getDate()).padStart(2, '0');
  R.expired = pos.map(p => ({ ...p, etd: (PO_SHIP[p.po] || [])[0] || '' }))
    .filter(p => String((PO_SHIP[p.po] || [])[2] || '').trim().toLowerCase() === 'pending' && p.etd && p.etd < R.expiredCutoff)
    .map(p => ({ ...p, age: Math.round((today - new Date(p.etd + 'T00:00:00')) / DAY), log: dashLogStatus(p.po) }))
    .sort((a, b) => a.etd < b.etd ? -1 : a.etd > b.etd ? 1 : 0);
  return R;
}

/* ---------- pieces of markup ---------- */
function dashBarList(rows){
  if(!rows.length) return '<p class="dash-empty">No sales in this selection.</p>';
  const max = Math.max(1, ...rows.map(r => r.value));
  return '<div class="dash-bars">' + rows.map(r =>
    '<div class="dash-bar-row"><span class="dash-bar-k" title="' + dashEsc(r.label) + '">' + dashEsc(r.label) + '</span>' +
      '<span class="dash-bar-track"><span class="dash-bar-fill" style="width:' + Math.max(2, r.value / max * 100).toFixed(1) + '%;background:' + (r.color || 'var(--stock)') + '"></span></span>' +
      '<span class="dash-bar-v">' + dashInt(r.value) + '</span></div>').join('') + '</div>';
}
// Items the stock logic dropped (sales-only.js) still count in sales figures,
// but aren't in ITEMS -- so they're listed without an Item Lookup link.
SALES_ONLY_ITEMS.forEach(it => { it._salesOnly = true; });
const dashItemCell = it => it._salesOnly ? '<td class="l" title="Not in the stock list (dropped by the Stock SetUp keep/drop rules) -- sales only"><b>' + dashEsc(it['Item Code']) + '</b> ' + dashEsc(it['Description']) + ' <small class="muted">· not in stock list</small></td>' : '<td class="l"><a ' + dashLink(it['Item Code']) + '><b>' + dashEsc(it['Item Code']) + '</b> ' + dashEsc(it['Description']) + '</a></td>';

/* ---------- the four action lists ---------- */
function dashActions(R){
  const showVendor = canSeeVendorName();
  const vname = c => showVendor ? (R.vendorName[c] || c) : c;
  const poTable = rows => '<table class="dash-table" data-cols="dashboard.late"><thead><tr><th class="l vcode">Vendor code</th><th class="l po">PO</th><th class="l vend">Vendor</th><th>Lines</th><th>Units</th><th>ETA</th><th>Late by</th></tr></thead><tbody>' +
    rows.map(p =>
      '<tr><td class="l vcode mono">' + dashEsc(p.vendor) + '</td><td class="l po"><a ' + dashPOLink(p.po) + ' title="Open this PO"><b class="mono">' + dashEsc(p.po) + '</b></a></td><td class="l muted" title="' + dashEsc(vname(p.vendor)) + '">' + dashEsc(vname(p.vendor)) + '</td>' +
      '<td>' + p.lines + '</td><td>' + dashInt(p.units) + '</td><td>' + dashEsc(dashDate(p.eta)) + '</td><td class="bad">' + p.late + ' d</td></tr>').join('') + '</tbody></table>';

  const lateCodes = new Set(); R.latePOs.forEach(p => p.codes.forEach(c => lateCodes.add(c)));
  const tabs = [
    { id: 'reorder', title: 'Reorder now', n: R.reorder.length, sub: R.reorderVendors.length + ' vendors \u00b7 AED ' + dashCompact(R.reorderAtRisk) + '/mo sales at risk', tone: 'warn',
      note: dashReorderMode === 'rules'
        ? 'Plan Codes A, K, C and P only. Left out, in this order: on order with PIM over 4 months, SIM over 5 months, AVG under 5 a month, Disc over 49%, and Disc over 39% with margin factor (Now × 0.95 ÷ L-Cost) 1.8 or less. SIM = SOH ÷ AVG, PIM = PO ÷ AVG, at the AVG window picked on this page. “On order” = a PO is there but covers 4 months or less. Ranked by TIM (SIM + PIM), least first.'
        : dashReorderMode === 'recovery'
        ? 'Selling items (Plan Codes A, K, C and P only) with Recovery % (0% if SOH ≥ Lrcv Qty, else sold since the last receipt ÷ Lrcv Qty) over ' + dashReorderRecoveryPct + '% (adjustable below; 30 is the default). Ranked by Recovery%, highest first. Buyers order per vendor; click a vendor to open its items in All Products.'
        : 'Selling items (Plan Codes A, K, C and P only) with ' + (DASH_REORDER_LIM_NAMES.filter(([k]) => dashReorderLim[k] != null).map(([k, n]) => n + ' under ' + dashReorderLim[k]).join(' and ').replace(/$/, ' months') .replace(/^ months$/, 'any cover')) + '. SIM = stock cover, PIM = on-order cover, TIM = SIM + PIM, all in months at the item’s own best-average sales pace. Leave a box empty for no limit (default: SIM under 5). Ranked by TIM, least first. Buyers order per vendor; click a vendor to open its items in All Products.',
      table: '<table class="dash-table" data-cols="dashboard.reorder"><thead><tr><th class="l item">Item</th><th>CPC</th><th class="l vend">Vendor</th><th data-k="cover">' + (dashReorderMode === 'recovery' ? 'Recovery%' : 'Cover') + '</th><th>Sales at risk / mo</th></tr></thead><tbody>' +
          lazyRows(R.reorder.map(x => '<tr>' + dashItemCell(x.it) + dashPlanCell(x.it) + '<td class="l muted">' + dashEsc(vname(x.it['Vendor Code'])) + '</td><td>' + (dashReorderMode === 'recovery' ? (x.recovery == null ? '—' : Math.round(x.recovery) + '%') : (x.sm + x.pm).toFixed(1) + ' mo' + (dashReorderMode === 'rules' && x.po > 0 ? ' <small class="dash-onorder" title="Already on order (PO ' + dashInt(x.po) + '), but it covers only ' + x.pm.toFixed(1) + ' months">on order, not enough</small>' : '')) + '</td><td><b>AED ' + dashCompact(x.atRisk) + '</b></td></tr>')) + '</tbody></table>',
      codes: R.reorder.map(x => x.it['Item Code']), vendors: dashVendorsOf(R.reorder), sort: null },
    { id: 'oos', title: 'Out of stock, no PO', n: R.oos.length, sub: 'selling, none on hand, nothing on order', tone: 'bad',
      note: 'Sold in the last 3 months, no stock, and no open PO: the items losing sales right now. Plan Codes A, K, C and P only.',
      table: '<table class="dash-table" data-cols="dashboard.oos"><thead><tr><th class="l item">Item</th><th>CPC</th><th class="l vend">Vendor</th><th>Sold / mo</th><th>Sold (3 mo)</th><th>Lead time</th></tr></thead><tbody>' +
        lazyRows(R.oos.map(x => '<tr>' + dashItemCell(x.it) + dashPlanCell(x.it) + '<td class="l muted">' + dashEsc(vname(x.it['Vendor Code'])) + '</td><td>' + x.rate.toFixed(1) + '</td><td>' + dashInt(x.s3) + '</td><td>' + dashInt(dashLeadDays(x.it['Vendor Code'])) + ' d</td></tr>')) + '</tbody></table>',
      codes: R.oos.map(x => x.it['Item Code']), sort: null },
    { id: 'late', title: 'Late POs', n: R.latePOs.length, sub: dashInt(R.lateUnits) + ' units past ETA', tone: 'bad',
      note: 'Open POs whose ETA was before ' + dashDate(DATA_AS_OF) + ' (the data date) and are still not received.',
      table: poTable(R.latePOs), codes: [...lateCodes], sort: null },
    { id: 'over', title: 'Overstock / slow', n: R.over.length, sub: 'AED ' + dashCompact(R.overValue) + ' tied up', tone: '',
      note: 'Plan Codes A, K, C and P only: stock 6+ months old with over 12 months of cover at the recent pace, or no sales at all. Largest first. Margin = (price − landed cost) ÷ price at today’s price, so it is also roughly how deep a markdown can go before selling at cost.',
      table: '<table class="dash-table" data-cols="dashboard.over"><thead><tr><th class="l item">Item</th><th>Stock</th><th>Cover</th><th>Age</th><th>Tied up (AED)</th><th>Price</th><th>Margin</th></tr></thead><tbody>' +
        R.over.slice(0, 10).map(x => '<tr>' + dashItemCell(x.it) + '<td>' + dashInt(x.soh) + '</td><td>' + (x.cover == null ? 'no sales' : x.cover.toFixed(0) + ' mo') + '</td><td>' + dashEsc(x.age) + '</td><td><b>' + dashInt(x.tied) + '</b></td><td>' + (x.price ? dashInt(x.price) : '—') + '</td><td class="' + (x.margin != null && x.margin < 0.15 ? 'bad' : '') + '">' + (x.margin == null ? '—' : Math.round(x.margin * 100) + '%') + '</td></tr>').join('') + '</tbody></table>',
      codes: R.over.map(x => x.it['Item Code']), vendors: dashVendorsOf(R.over), sort: [{ field: 'SOH', dir: 'desc' }] },
  ];
  for(let i = tabs.length - 1; i >= 0; i--) if(!canSeeAcc('dashboard.' + tabs[i].id)) tabs.splice(i, 1);   // Page Access
  if(!tabs.length) return { tilesHtml: '', detailHtml: '' };
  if(!tabs.some(t => t.id === dashTab)) dashTab = (tabs.find(t => t.n > 0) || tabs[0]).id;
  const cur = tabs.find(t => t.id === dashTab);
  dashCurrentTab = cur;
  // Split in two -- the tiles and the detail card are placed separately
  // by renderDashboard().
  const tilesHtml = '<div class="dash-tiles">' + tabs.map(t =>
      '<button type="button" class="dash-tile' + (t.id === dashTab ? ' on' : '') + (t.n && t.tone ? ' ' + t.tone : '') + '" data-tab="' + t.id + '">' +
        '<span class="dash-tile-k">' + t.title + '</span><span class="dash-tile-v">' + dashInt(t.n) + '</span><span class="dash-tile-n">' + dashEsc(t.sub) + '</span></button>').join('') + '</div>';
  const detailHtml = '<section class="dash-card dash-detail"><div class="dash-detail-head"><h3>' + cur.title + ' <span>' + (cur.id === 'reorder' ? dashInt(R.reorderVendors.length) + ' vendors, ' + dashInt(cur.n) + ' items' : dashInt(cur.n) + (cur.id === 'late' ? ' POs' : ' items') + (cur.id === 'over' && cur.n > 10 ? ', top 10 shown' : '')) + '</span></h3>' +
      (cur.id === 'reorder' ? '<div class="dash-seg" id="dashReorderModeSeg">' +
          '<button type="button" data-mode="rules" class="' + (dashReorderMode === 'rules' ? 'on' : '') + '" title="The repeat-order steps: PIM, SIM, AVG, discount and margin">Repeat order</button>' +
          '<button type="button" data-mode="cover" class="' + (dashReorderMode === 'cover' ? 'on' : '') + '">Cover</button>' +
          '<button type="button" data-mode="recovery" class="' + (dashReorderMode === 'recovery' ? 'on' : '') + '">Recovery%</button>' +
        '</div>' +
        (dashReorderMode === 'rules' ? '' : dashReorderMode === 'recovery'
          ? '<label class="page-jump" title="Items qualify when Recovery% is over this. Default is 30.">Over<input type="number" id="dashReorderRecoveryInput" min="0" step="1" value="' + dashReorderRecoveryPct + '">%</label>'
          : DASH_REORDER_LIM_NAMES.map(([k, n]) => '<label class="page-jump" title="Items qualify when ' + n + ' is under this many months. Empty = no limit.">' + n + ' &lt;<input type="number" class="dash-reorder-lim" data-lim="' + k + '" min="0" step="0.5" placeholder="any" value="' + (dashReorderLim[k] == null ? '' : dashReorderLim[k]) + '"></label>').join('') + '<span class="page-jump">months</span>' +
            (DASH_REORDER_LIM_NAMES.some(([k]) => dashReorderLim[k] !== DASH_REORDER_LIM_DEFAULT[k]) ? '<button type="button" class="dash-btn ghost filters-active-btn dash-mover-clear" id="dashReorderLimClear" title="Back to SIM < 5, PIM and TIM any">Clear</button>' : '')) : '') +
      (cur.n ? '<button type="button" class="dash-btn" id="dashOpenAll">Open ' + (cur.id === 'late' ? 'their ' + dashInt(cur.codes.length) + ' items' : 'all ' + dashInt(cur.n)) + ' in All Products &rarr;</button>' : '') +
      (cur.n && cur.vendors ? '<button type="button" class="dash-btn ghost" id="dashOpenVendors" title="Every item from the vendors on this list, not just the flagged ones">All items from these ' + dashInt(cur.vendors.length) + ' vendors &rarr;</button>' : '') + '</div>' +
      '<p class="dash-note">' + dashEsc(cur.note) + '</p>' +
      // why the others are left out, step by step; a count opens those items (user, 22-Dec-2026)
      (cur.id === 'reorder' && dashReorderMode === 'rules' ? '<p class="dash-note dash-reorder-out">Left out: ' + DASH_REORDER_OUT.map(([k, l]) => R.reorderOut[k].length
        ? '<button type="button" class="dash-btn ghost sm" data-out="' + k + '" title="Open these items in All Products">' + dashEsc(l) + ' <b>' + dashInt(R.reorderOut[k].length) + '</b></button>' : dashEsc(l) + ' <b>0</b>').join(' ') + '</p>' : '') +
      (cur.n ? (cur.id === 'over' ? cur.table : '<div class="dash-table-scroll">' + cur.table + '</div>') : '<p class="dash-empty">Nothing here for this selection. Good.</p>') + '</section>';
  return { tilesHtml, detailHtml };
}

const dashVendorsOf = list => [...new Set(list.map(x => x.it['Vendor Code']))];
const dashPOCodes = pos => { const s = new Set(); pos.forEach(p => p.codes.forEach(c => s.add(c))); return s; };
function dashMoverTable(rows, up, total, names){   // names: vendor code -> name, null for someone who can't see vendor names
  if(!rows.length) return '<p class="dash-empty">No items meet these rules.</p>';
  // the buyers' layout (2026-11-16): SKU · Desc · SOH · PO · Last GRN · Crnt S/T 3M · Prv GRN · Prv S/T 3M · Mrg HIS;
  // Vendor Code and Vendor Name after Desc (user, 22-Dec-2026), the name only under the vendor name rule
  const pct = v => v == null ? '—' : dashInt(v) + '%', grn = (when, qty) => '<span style="white-space:nowrap">' + dashEsc(when) + ' <small class="muted">· ' + dashInt(qty) + '</small></span>';
  // previous GRN: the last GRN day of its month (gday from the import), else just the month
  const prevWhen = p => (p.day ? String(p.day).padStart(2, '0') + '-' : '') + MONTH_ABBR[p.mon.m] + '-' + String(p.mon.year).slice(2);
  const th = (t, tip, cls) => '<th' + (cls ? ' class="' + cls + '"' : '') + ' title="' + dashEsc(tip) + '">' + t + '</th>';
  return '<div class="dash-table-scroll"><table class="dash-table dash-movers" data-cols="dashboard.movers"><thead><tr>' +
    th('SKU', 'Item code', 'l') + th('Desc', 'Description', 'l') + th('Vendor Code', 'Vendor code', 'l') + (names ? th('Vendor Name', 'Vendor name', 'l') : '') + th('SOH', 'Stock on hand') + th('PO', 'On order: open PO qty') +
    th('Last GRN<br><small>date · qty</small>', 'The latest GRN: date and qty received') + th('Crnt S/T 3M', 'Sold in the 3 months from the latest GRN ÷ its qty') +
    th('Prv GRN<br><small>date · qty</small>', 'The GRN before it: its date and the qty received that month') + th('Prv S/T 3M', 'Sold in the 3 months from the previous GRN ÷ its qty') +
    th('Mrg HIS<br><small>this yr, last yr</small>', 'Margin factor (net sales ÷ COGS): this year, last year. — = no sales that year. Rising checks this year only.') + '</tr></thead><tbody>' +
    lazyRows(rows.map(x => { const it = x.it, code = dashEsc(it['Item Code']);
      return '<tr><td class="l">' + (it._salesOnly ? '<b>' + code + '</b>' : '<a ' + dashLink(it['Item Code']) + '><b>' + code + '</b></a>') + '</td>' +
      '<td class="l">' + dashEsc(it['Description'] || '') + '</td><td class="l mono">' + dashEsc(it['Vendor Code'] || '') + '</td>' +
      (names ? '<td class="l muted">' + dashEsc(names[it['Vendor Code']] || '') + '</td>' : '') + '<td>' + dashInt(Math.max(0, Number(it['SOH']) || 0)) + '</td><td>' + dashInt(Number(it['PO-Qty']) || 0) + '</td>' +
      '<td>' + grn(fmtLrcvDate(x.cur.date), x.cur.qty) + '</td><td class="' + (up ? 'good' : 'bad') + '"><b>' + pct(x.cur.st) + '</b></td>' +
      '<td>' + grn(prevWhen(x.prev), x.prev.qty) + '</td><td>' + pct(x.prev.st) + '</td>' +
      '<td style="white-space:nowrap">' + [x.mrg, x.mrgPrev].map(m => m == null ? '—' : m.toFixed(2)).join(', ') + '</td></tr>'; })) + '</tbody></table></div>' +
    // every item is in the table (it scrolls); the button only opens them in All Products
    '<div class="dash-card-btns"><button type="button" class="dash-btn ghost dash-more" data-movers="' + (up ? 'up' : 'down') + '">Open these ' + dashInt(total) + ' in All Products &rarr;</button>' +
    '<button type="button" class="dash-btn ghost btn-export dash-xl" data-acc="dashboard.export" data-xl="' + (up ? 'up' : 'down') + '">Export to Excel</button></div>';
}
/* Export to Excel for the Rising, Falling, Landing soon and POs Expired cards:
   exactly the rows the card lists (its filters and, for Landing soon, its Status
   pick), with the card's own columns. vcodeName: the dashboard's, so vendor
   names show only for those allowed to see them. */
function dashExportList(kind, R, landing, scopeLine, vcodeName){
  const sub = t => t + '   ·   ' + scopeLine + '   ·   ' + dashAsOfText();
  const day = d => d ? dashDate(d) : '';
  if(kind === 'up' || kind === 'down'){
    const up = kind === 'up', list = up ? R.risersAll : R.fallersAll;
    const prevWhen = p => (p.day ? String(p.day).padStart(2, '0') + '-' : '') + MONTH_ABBR[p.mon.m] + '-' + String(p.mon.year).slice(2);
    const r2 = m => m == null ? null : Math.round(m * 100) / 100, vn = canSeeVendorName(), nm = vn ? [x => R.vendorName[x] || ''] : [];
    return downloadXlsx((up ? 'Rising' : 'Falling') + '.xlsx', up ? 'Rising' : 'Falling', dashFilterExport('dashboard.movers', {
      title: up ? 'Rising' : 'Falling',
      subtitle: sub(dashInt(list.length) + ' items   ·   Recovery ' + (up ? 'over ' + dashMoverCut.up : 'under ' + dashMoverCut.down) + '%'),
      header: ['SKU', 'Description', 'Vendor Code', ...(vn ? ['Vendor Name'] : []), 'SOH', 'PO Qty', 'Last GRN', 'Last GRN Qty', 'Crnt S/T 3M', 'Prv GRN', 'Prv GRN Qty', 'Prv S/T 3M', 'Margin This Yr', 'Margin Last Yr'],
      types: ['center', 'text', 'text', ...(vn ? ['text'] : []), 'int', 'int', 'center', 'int', 'pct', 'center', 'int', 'pct', 'x', 'x'],
      widths: [10, 42, 12, ...(vn ? [26] : []), 9, 9, 12, 11, 11, 12, 11, 11, 13, 13],
      rows: list.map(x => { const it = x.it; return [it['Item Code'], it['Description'] || '', it['Vendor Code'] || '', ...nm.map(f => f(it['Vendor Code'])), Math.max(0, Number(it['SOH']) || 0), Number(it['PO-Qty']) || 0,
        fmtLrcvDate(x.cur.date), x.cur.qty, x.cur.st == null ? null : Math.round(x.cur.st), prevWhen(x.prev), x.prev.qty, x.prev.st == null ? null : Math.round(x.prev.st), r2(x.mrg), r2(x.mrgPrev)]; })
    }, { SKU: '', Description: 'desc', 'PO Qty': 'po', 'Last GRN Qty': 'lastgrn', 'Prv GRN Qty': 'prvgrn', 'Margin This Yr': 'mrghis', 'Margin Last Yr': 'mrghis' }));
  }
  if(kind === 'soon'){
    return downloadXlsx('Landing soon.xlsx', 'Landing soon', dashFilterExport('dashboard.landing', { title: 'Landing soon',
      subtitle: sub(dashInt(landing.length) + ' POs, ' + dashInt(landing.reduce((a, p) => a + p.units, 0)) + ' units   ·   Status: ' + (dashLandSt.join(', ') || 'All') + '   ·   Vendor: ' + (dashLandVend.join(', ') || 'All')),
      header: ['PO', 'Vendor', 'Units', 'Status', 'ETA', 'Days to ETA (- = past)', 'Items'],
      types: ['center', 'text', 'int', 'text', 'center', 'int', 'int'], widths: [12, 34, 10, 14, 12, 12, 8],
      rows: landing.map(p => [p.po, vcodeName(p.vendor), p.units, p.status || '', day(p.eta), p.in, new Set(p.codes).size]) }, { PO: '', 'Days to ETA (- = past)': 'eta', Items: '' }));
  }
  const ex = R.expiredShown || R.expired;
  return downloadXlsx('POs Expired.xlsx', 'POs Expired', dashFilterExport('dashboard.expired', { title: 'POs Expired',
    subtitle: sub(dashInt(ex.length) + ' POs still Pending with an ETD before ' + dashDate(R.expiredCutoff) + '   ·   Status: ' + (dashExpSt.join(', ') || 'All') + '   ·   Vendor: ' + (dashExpVend.join(', ') || 'All')),
    header: ['PO', 'Vendor', 'Status', 'ETD', 'Days since ETD', 'Units', 'Items'],
    types: ['center', 'text', 'text', 'center', 'int', 'int', 'int'], widths: [12, 34, 20, 12, 14, 10, 8],
    rows: ex.map(p => [p.po, vcodeName(p.vendor), p.log, day(p.etd), p.age, p.units, new Set(p.codes).size]) }, { PO: '', 'Days since ETD': 'days', Items: '' }));
}

/* PO money: Total = PO qty x the item's Latest FOB Cost, in that FOB's own
   currency (USD or EUR today). Summed per currency, never across them -- a
   total spanning two currencies shows each one side by side. Shared by the
   PO detail and PO Data pages. */
const dashFmtMoney = n => numFmtOf(2).format(n);
const dashAddMoney = (acc, cur, v) => { if(cur) acc[cur] = (acc[cur] || 0) + v; };
const dashFob = it => ({ fob: it ? Number(it['Latest FOB Cost']) || 0 : 0, cur: it ? String(it['Currency Code'] || '') : '' });
function dashMoneyCells(acc){
  const curs = Object.keys(acc).sort();
  if(!curs.length) return '<td>—</td><td>—</td>';
  if(curs.length === 1) return '<td class="c"><b>' + dashEsc(curs[0]) + '</b></td><td><b>' + dashFmtMoney(acc[curs[0]]) + '</b></td>';
  return '<td class="c"><b>Mixed</b></td><td><b>' + curs.map(k => dashEsc(k) + ' ' + dashFmtMoney(acc[k])).join(' · ') + '</b></td>';
}

/* ---------- PO detail page (reached via #po=<PO No>, e.g. a Late POs row)
   ----------
   PO_LINES carries [po, item, desc, qty, eta, vendor, dept, cat]; the
   per-PO shipment fields (Ship Date, Revised Ship, Status, ports, Container
   Size, Territory) come from PO_SHIP and the create date from PO_CREATED,
   all in po-data.js. Category/Department come straight off the PO line;
   PUDA/Plan Code/FOB are item attributes, joined in via DASH_ITEM_BY_CODE. */
function renderPOPage(poNo){
  const root = document.getElementById('poRoot');
  if(!root) return;
  const lines = PO_LINES.filter(l => l[0] === poNo);
  if(!lines.length){
    root.innerHTML = '<p class="dash-empty">PO ' + dashEsc(poNo) + ' not found.</p>';
    return;
  }
  const [, , , , eta, vendorCode] = lines[0];
  const vendorName = canSeeAcc('podata.c.vendorname') ? VENDOR_CODE_TO_NAME[vendorCode] : null;
  let totalQty = 0;
  const totalMoney = {};
  // The 6 shipment columns are the same for every line on a PO, so -- like
  // the reference sheet's merged cells -- they only print once, on the
  // first row, spanning every line via rowspan.
  const poInfo = { eta, ...poShipInfo(poNo) };
  const shipCells = poShipCells(poInfo, lines.length);
  const rowsHtml = lines.map((l, i) => {
    const [, code, desc, qty, , , dept, cat] = l;
    const it = DASH_ITEM_BY_CODE[code];
    const puda = it ? it['PUDA Desc'] : '';
    const plan = l[8] || (it ? dashPlan(it) : '');
    const { fob, cur } = dashFob(it);
    const value = fob * qty;
    totalQty += qty;
    if(fob) dashAddMoney(totalMoney, cur, value);
    return '<tr>' + (i === 0 ? shipCells : '') + dashItemCell({ 'Item Code': code, Description: desc }) +
      poCell('cat', '<td class="l">' + dashEsc(cat) + '</td>') + poCell('dept', '<td class="l">' + dashEsc(dept) + '</td>') + poCell('puda', '<td class="l puda">' + dashEsc(puda || '—') + '</td>') +
      poCell('cpc', '<td class="plan-cell dash-cpc">' + dashEsc(plan || '—') + '</td>') + poCell('qty', '<td>' + dashInt(qty) + '</td>') + (i === 0 ? poContainerCell(poInfo, lines.length) : '') +
      poCell('currency', '<td class="c">' + dashEsc(cur || '—') + '</td>') + poUnitCell(l, cur) + poCell('total', '<td>' + (fob && cur ? dashFmtMoney(value) : '—') + '</td>') + '</tr>';
  }).join('');
  root.innerHTML =
    dashHead('PO ' + poNo, 'Vendor ' + dashEsc(vendorCode) + (vendorName ? ' — ' + dashEsc(vendorName) : '')) +
    '<div class="dash-detail-head"><h3>Items on this PO <span>' + dashInt(lines.length) + ' lines</span></h3>' +
      '<button type="button" class="dash-btn" id="poOpenAll">Open in All Products &rarr;</button></div>' +
    '<div class="po-table-wrap"><table class="dash-table po-sheet"><thead>' +
      '<tr class="po-grp">' + poGrp(PO_SHIP_KEYS, 'Shipment', 'po-ship-end') + poGrp(['item', 'cat', 'dept', 'puda', 'cpc'], 'Product') + poGrp(PO_ORDER_KEYS, 'Order') + '</tr><tr>' +
      poCell('etd', '<th class="c">Fnl ETD</th>') + poCell('eta', '<th class="c">Fnl ETA</th>') + poCell('status', '<th class="c">Status</th>') + poCell('origin', '<th class="c">Port Of Origin</th>') + poCell('discharge', '<th class="c po-ship-end">Discharge Port</th>') +
      '<th class="l item">Item</th>' + poCell('cat', '<th class="l">Category</th>') + poCell('dept', '<th class="l">Department</th>') + poCell('puda', '<th class="l">PUDA</th>') + poCell('cpc', '<th>CPC</th>') +
      poCell('qty', '<th>Order Qty</th>') + poCell('container', '<th>Container Size</th>') + poCell('currency', '<th class="c">Currency</th>') + poCell('unit', '<th title="FOB Cost on the PO line, PO Data sheet">Unit Cost</th>') + poCell('total', '<th title="Order Qty × Latest FOB Cost">Total</th>') +
    '</tr></thead><tbody>' +
      rowsHtml +
    '</tbody><tfoot><tr class="po-total-row"><td class="l" colspan="' + poSpan(PO_SHIP_KEYS.concat(['item', 'cat', 'dept', 'puda', 'cpc'])) + '"><b>' + dashEsc(poNo) + ' Total</b></td>' + poCell('qty', '<td><b>' + dashInt(totalQty) + '</b></td>') + poCell('container', '<td></td>') + poMoneyCells(totalMoney) + '</tr></tfoot></table></div>';
  const openAll = document.getElementById('poOpenAll');
  if(openAll) openAll.addEventListener('click', () => openGridFocus(poNo, lines.map(l => l[1]), null));
}

/* ---------- PO Data page (reached via #podata, the "PO Data" nav button)
   ----------
   Every open PO, grouped Vendor -> PO No, matching the PO Approval Ship Dt
   sheet's actual merged-cell look -- Vendor and PO No (+ its 6 shipment
   columns) use real rowspan, same as the single-PO page already does for
   shipment fields, just nested one level deeper: PO's rowspan covers only
   its own item rows (its own total row gets its own fresh cells, same as
   the single-PO page); Vendor's rowspan covers its item rows PLUS every
   one of its own POs' total rows (that's genuinely "inside" the vendor),
   stopping right before the vendor's own total row. Territory merges all
   the way across the whole table, down to and including the grand total
   row -- every PO is UAE today; it reads "Mixed" if that ever changes. */
let poDataHeaderCollapsed = DASH_PHONE;
// One item's PO lines only (#podata=<item>, from a PO Qty click in All Products). Its own
// view: the saved filters and dates are left out so none of its POs can be hidden.
let poDataItem = null;
// Items that appear on at least one open PO -- the option pool for PO Data's filters.
let poDataItemsCache = null;
const poDataItems = () => poDataItemsCache || (poDataItemsCache = [...new Set(PO_LINES.map(l => l[1]))].map(c => DASH_ITEM_BY_CODE[c]).filter(Boolean));
// PO Data's three dates -- PO Create Date, Revised ETD, ETA -- one date
// each (Date at local midnight, or null), plus one Backward/Forward choice
// shared by all three. Backward keeps POs whose date is on or before the
// picked date, Forward on or after; every date that's set must pass, and a
// PO with no value for a set date drops out. Same DD-MMM-YY typing +
// calendar as All Products' From/To (parseDMY/formatDMY in app.js).
const PO_DATE_FIELDS = [
  { key: 'created', label: 'PO Create Date' },
  { key: 'etd',     label: 'Fnl ETD' },
  { key: 'eta',     label: 'Fnl ETA' },
];
const poDataDates = { created: null, etd: null, eta: null };
let poDateDir = 'back';   // 'back' (on or before) | 'fwd' (on or after)
// Status dropdown: tick any number of logistics statuses ('No status' = none); [] = every status.
let poStatusPick = [], poStatusOpen = false;
// Search box: matches Item Code or Range Name (case-insensitive, part of the text).
let poSearch = '', poSearchTimer = null;
const poSearchMatch = l => { const q = dashNormText(poSearch); if(!q) return true; const it = DASH_ITEM_BY_CODE[l[1]];
  return dashNormText(l[1]).includes(q) || (!!it && dashNormText(it['Range Name'] || '').includes(q)); };
document.addEventListener('click', e => { if(poStatusOpen && !e.target.closest('.po-status-ms')){ poStatusOpen = false; renderPOData(); } });
const poStatusOf = po => poShipInfo(po).status || 'No status';
const poDatesSet = () => poDateDir !== 'back' || !!poSearch.trim() || poStatusPick.length > 0 || PO_DATE_FIELDS.some(f => poDataDates[f.key]);
// A PO's value for each date column, as YYYY-MM-DD: Revised ETD is the
// revised ship date when there is one, otherwise the original ship date.
function poDateValue(key, po, eta){
  if(key === 'created') return PO_CREATED[po] || null;
  if(key === 'etd') return (PO_SHIP[po] || [])[0] || null;
  return eta || null;
}
function poDatesMatch(po, eta){
  return PO_DATE_FIELDS.every(f => {
    const d = poDataDates[f.key];
    if(!d) return true;
    const v = poDateValue(f.key, po, eta), pick = dateToISO(d);
    return !!v && (poDateDir === 'back' ? v <= pick : v >= pick);
  });
}
const PO_CAL_ICON = '<svg viewBox="0 0 16 16" width="15" height="15" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linecap="round" aria-hidden="true"><rect x="2" y="3" width="12" height="11" rx="2"/><path d="M2 6.5h12M5.5 1.5v3M10.5 1.5v3"/></svg>';
function poDateBar(statusCounts){
  const sts = Object.keys(statusCounts).sort((a, b) => { const i = s => { const k = PO_STATUS_ORDER.indexOf(s); return k < 0 ? 99 : k; }; return i(a) - i(b); });
  poStatusPick.forEach(s => { if(!sts.includes(s)) sts.push(s); });
  const total = Object.values(statusCounts).reduce((a, b) => a + b, 0), sel = poStatusPick;
  const sum = !sel.length ? 'All statuses (' + dashInt(total) + ')' : sel.length === 1 ? sel[0] : sel.length + ' statuses';
  return '<div class="po-dates">' +
    '<input type="search" id="poSearch" class="po-search" placeholder="Item code or range name" title="Search by item code or range name" autocomplete="off" spellcheck="false" value="' + dashEsc(poSearch) + '">' +
    '<div class="po-status-ms" title="Show only POs with the ticked logistics statuses">' +
      '<button type="button" class="dr-ms-btn' + (sel.length ? ' dr-ms-active' : '') + '" id="poStatusBtn">' + dashEsc(sum) + '<span class="dr-ms-caret">▾</span></button>' +
      (poStatusOpen ? '<div class="dr-ms-panel" id="poStatusPanel">' +
        (sel.length ? '<button type="button" class="dr-ms-clear">Clear</button>' : '') +
        sts.map(s => '<label class="dr-ms-opt' + (sel.includes(s) ? ' dr-ms-checked' : '') + '"><input type="checkbox" value="' + dashEsc(s) + '"' + (sel.includes(s) ? ' checked' : '') + '><span class="dr-ms-lbl">' + dashEsc(s) + ' (' + dashInt(statusCounts[s] || 0) + ')</span></label>').join('') +
      '</div>' : '') + '</div>' +
    '<label class="po-date-dir" title="Backward shows POs on or before the dates you pick; Forward shows them on or after">' +
      '<select id="poDateDir"><option value="back"' + (poDateDir === 'back' ? ' selected' : '') + '>Backward</option>' +
      '<option value="fwd"' + (poDateDir === 'fwd' ? ' selected' : '') + '>Forward</option></select></label>' +
    PO_DATE_FIELDS.map(f => {
      const v = poDataDates[f.key];
      const tip = f.label + ': type DD-MMM-YY (for example 05-Mar-26) or pick from the calendar';
      return '<div class="date-field' + (v ? ' dsf-active' : '') + '" data-dk="' + f.key + '" title="' + tip + '">' +
        '<span class="dsf-label">' + f.label + '</span>' +
        '<input type="text" class="date-text" placeholder="DD-MMM-YY" maxlength="11" autocomplete="off" spellcheck="false" aria-label="' + tip + '" value="' + (v ? formatDMY(v) : '') + '">' +
        '<button type="button" class="cal-btn" aria-label="Open calendar" title="Pick from a calendar">' + PO_CAL_ICON + '</button>' +
        '<input type="date" class="cal-native" tabindex="-1" aria-hidden="true">' +
      '</div>';
    }).join('') +
  '</div>';
}
const poDateChips = () => (poSearch.trim() ? dashChip('data-psr="1"', 'Search', poSearch.trim()) : '') + (poStatusPick.length ? dashChip('data-pst="1"', 'Status', poStatusPick.join(', ')) : '') + PO_DATE_FIELDS.filter(f => poDataDates[f.key]).map(f => dashChip('data-dk="' + f.key + '"', f.label, (poDateDir === 'back' ? 'on/before ' : 'on/after ') + formatDMY(poDataDates[f.key]))).join('');
function poWireDateBar(root){
  const dir = root.querySelector('#poDateDir');
  if(dir) dir.addEventListener('change', () => { poDateDir = dir.value; renderPOData(); });
  const sb = root.querySelector('#poSearch');
  if(sb) sb.addEventListener('input', () => { poSearch = sb.value; clearTimeout(poSearchTimer);
    poSearchTimer = setTimeout(() => { renderPOData(); const n = document.getElementById('poSearch'); if(n){ n.focus(); n.setSelectionRange(n.value.length, n.value.length); } }, 250); });
  const stBtn = root.querySelector('#poStatusBtn'), stPanel = root.querySelector('#poStatusPanel');
  if(stBtn) stBtn.addEventListener('click', e => { e.stopPropagation(); poStatusOpen = !poStatusOpen; renderPOData(); });
  if(stPanel){
    stPanel.addEventListener('click', e => e.stopPropagation());
    stPanel.querySelectorAll('input[type=checkbox]').forEach(cb => cb.addEventListener('change', () => {
      poStatusPick = [...stPanel.querySelectorAll('input:checked')].map(x => x.value); renderPOData(); }));
    const clr = stPanel.querySelector('.dr-ms-clear');
    if(clr) clr.addEventListener('click', () => { poStatusPick = []; renderPOData(); });
  }
  root.querySelectorAll('.dash-chips .chip[data-psr]').forEach(chip => chip.addEventListener('click', () => { poSearch = ''; renderPOData(); }));
  root.querySelectorAll('.dash-chips .chip[data-pst]').forEach(chip => chip.addEventListener('click', () => { poStatusPick = []; renderPOData(); }));
  // Registered before the Show me bar's own reset handler (which re-renders),
  // so "Clear all" clears the dates and status too.
  const reset = root.querySelector('#dashReset');
  if(reset) reset.addEventListener('click', () => { poSearch = ''; poStatusPick = []; poStatusOpen = false; poDateDir = 'back'; PO_DATE_FIELDS.forEach(f => { poDataDates[f.key] = null; }); });
  root.querySelectorAll('.dash-chips .chip[data-dk]').forEach(chip => chip.addEventListener('click', () => { poDataDates[chip.dataset.dk] = null; renderPOData(); }));
  root.querySelectorAll('.po-dates .date-field').forEach(box => {
    const key = box.dataset.dk;
    const text = box.querySelector('.date-text'), btn = box.querySelector('.cal-btn'), native = box.querySelector('.cal-native');
    // red on a bad date, brass when set
    // A bad date just turns the box red; a real change re-filters the table.
    const commit = result => {
      if(result.error){ box.classList.add('invalid'); return; }
      const before = poDataDates[key];
      poDataDates[key] = result.date || null;
      if((before && before.getTime()) !== (poDataDates[key] && poDataDates[key].getTime())) renderPOData();
      else text.value = result.date ? formatDMY(result.date) : '';
    };
    const fromText = () => commit(parseDMY(text.value));
    text.addEventListener('blur', fromText);
    text.addEventListener('keydown', e => { if(e.key === 'Enter'){ e.preventDefault(); fromText(); } });
    text.addEventListener('input', () => box.classList.remove('invalid'));
    liveTyping(text, fromText, dateTyped, '.po-dates .date-field[data-dk="' + key + '"] .date-text');
    btn.addEventListener('click', () => {
      try { native.showPicker(); } catch(e){ try { native.focus(); native.click(); } catch(e2){} }
    });
    native.addEventListener('change', () => {
      const v = native.value;
      if(!v){ commit({ empty: true }); return; }
      const [y, mo, d] = v.split('-').map(Number);
      commit({ date: new Date(y, mo - 1, d) });
    });
    if(poDataDates[key]) native.value = dateToISO(poDataDates[key]);
  });
}
// Shipment status order, from the buying team's status key.
// SetUp sheet order (its 0.1, 0.2 ... series).
const PO_STATUS_ORDER = ['GRN Pending', 'At Port', 'Released', 'In Transit', 'Pending', 'Hold', 'Cancelled'];
// Cancelled POs stay listed (PO Data, PO page) but are not open orders.
const poCancelled = po => (PO_SHIP[po] || [])[2] === 'Cancelled';
// Sort for PO Data: null (Vendor then PO No) or { key: 'created'|'eta'|'etd'|'status', dir: 1|-1 }.
// Clicking a sortable header cycles ascending -> descending -> off.
let poDataSort = null;
// Per-PO shipment fields (PO_SHIP in po-data.js): ship = Fnl ETD (logistics
// New ETD, else Revised Ship Date, else Ship Date), status = logistics status.
// IT types the same port several ways (OC's PO file, 14-Dec-2026): one spelling each on screen.
const portName = p => !p ? null : /^J[AE]B[AE]L ALI$/i.test(p.trim()) ? 'JEBEL ALI' : /^SAJJ?AH?( WH)?$/i.test(p.trim()) ? 'SAJJA WH' : p.trim().toUpperCase();
function poShipInfo(po){
  const s = PO_SHIP[po] || [];
  return { ship: s[0] || null, revShip: s[1] || null, status: s[2] || null, territory: s[3] || null, container: s[4] || null, origin: s[5] || null, discharge: portName(s[6]) };
}
// Page Access, PO Data columns (stage 2, 26-Nov-2026): 'podata.c.<key>' per column, the
// PO page included; PO No and Item always show. 'podata.c.vendorname' = vendor names on
// the vendor total rows and the PO page (replaced the old Vendor names switch there).
const PO_COLS = [['terr', 'Territory'], ['vendor', 'Vendor'], ['created', 'PO Create Date'], ['po', 'PO No'], ['etd', 'Fnl ETD'], ['eta', 'Fnl ETA'], ['status', 'Status'], ['origin', 'Port Of Origin'], ['discharge', 'Discharge Port'],
  ['photo', 'Photo'], ['item', 'Item'], ['cat', 'Category'], ['dept', 'Department'], ['puda', 'PUDA'], ['range', 'Range Name'], ['cpc', 'CPC'], ['qty', 'Order Qty'], ['container', 'Container Size'], ['currency', 'Currency'], ['unit', 'Unit Cost'], ['total', 'Total']];
// Unit Cost: the PO line's own FOB Cost (PO Data sheet, PO_LINES [10]), in the PO's
// currency [11] -- that currency is written in front when it isn't the Currency column's.
const poUnitCell = (l, cur) => poCell('unit', '<td>' + (l[10] ? (l[11] && l[11] !== cur ? dashEsc(l[11]) + ' ' : '') + dashFmtMoney(l[10]) : '—') + '</td>');
const PO_ORDER_KEYS = ['qty', 'container', 'currency', 'unit', 'total'];
const poV = k => k === 'po' || k === 'item' || canSeeAcc('podata.c.' + k);
const poCell = (k, html) => poV(k) ? html : '';
const poSpan = keys => keys.filter(poV).length;   // how many of these columns show
// Currency + Total cells of a totals row, each only if its column shows
function poMoneyCells(acc){
  const curs = Object.keys(acc).sort();
  const c = !curs.length ? '<td>—</td>' : '<td class="c"><b>' + (curs.length === 1 ? dashEsc(curs[0]) : 'Mixed') + '</b></td>';
  const t = !curs.length ? '<td>—</td>' : '<td><b>' + (curs.length === 1 ? dashFmtMoney(acc[curs[0]]) : curs.map(k => dashEsc(k) + ' ' + dashFmtMoney(acc[k])).join(' · ')) + '</b></td>';
  return poCell('currency', c) + poCell('unit', '<td></td>') + poCell('total', t);
}
// The merged shipment cells, shared by the PO detail and PO Data pages.
function poShipCells(g, rowspan){
  const d = v => v ? dashDate(v) : '—', t = v => v ? dashEsc(v) : '—';
  return [['etd', d(g.ship)], ['eta', d(g.eta)], ['status', t(g.status)], ['origin', t(g.origin)], ['discharge', t(g.discharge)]].filter(([k]) => poV(k))
    .map(([, v], i, arr) => '<td class="po-ship' + (i === arr.length - 1 ? ' po-ship-end' : '') + '" rowspan="' + rowspan + '">' + v + '</td>').join('');
}
const poContainerCell = (g, rowspan) => poCell('container', '<td class="po-ship c" rowspan="' + rowspan + '">' + (g.container ? dashEsc(g.container) : '—') + '</td>');
// header group cell, left out when none of its columns show
const poGrp = (keys, label, cls) => poSpan(keys) ? '<th colspan="' + poSpan(keys) + '"' + (cls ? ' class="' + cls + '"' : '') + '>' + label + '</th>' : '';
const PO_SHIP_KEYS = ['etd', 'eta', 'status', 'origin', 'discharge'];
const poEtd = g => g.ship || null;   // PO_SHIP[0] is already the Fnl ETD
function poSortValue(g, key){
  if(key === 'eta') return g.eta || null;
  if(key === 'created') return g.created || null;
  if(key === 'etd') return poEtd(g);
  if(key === 'status'){ const i = PO_STATUS_ORDER.indexOf(g.status); return g.status ? (i < 0 ? PO_STATUS_ORDER.length : i) : null; }
  return null;
}
// Ascending or descending, but blanks always last.
function poCompare(a, b, dir){
  if(a === b) return 0;
  if(a === null) return 1;
  if(b === null) return -1;
  return (a < b ? -1 : 1) * dir;
}
function renderPOData(){
  const root = document.getElementById('poDataRoot');
  if(!root) return;
  if(!poDataScope) poDataLoadScope();
  const baseLines = poDataItem ? PO_LINES.filter(l => l[1] === poDataItem) : PO_LINES.filter(l => dashLineInScope(l, poDataScope) && poDatesMatch(l[0], l[4]) && poSearchMatch(l));
  // PO count per status before the status pick, for the dropdown.
  const statusCounts = {};
  new Set(baseLines.map(l => l[0])).forEach(po => { const s = poStatusOf(po); statusCounts[s] = (statusCounts[s] || 0) + 1; });
  const lines = poDataItem || !poStatusPick.length ? baseLines : baseLines.filter(l => poStatusPick.includes(poStatusOf(l[0])));
  const itemOf = poDataItem && DASH_ITEM_BY_CODE[poDataItem];

  const byVendor = {};
  lines.forEach(l => {
    const po = l[0], vendor = l[5];
    if(!byVendor[vendor]) byVendor[vendor] = {};
    if(!byVendor[vendor][po]) byVendor[vendor][po] = { po, eta: l[4], created: PO_CREATED[po] || null, lines: [], ...poShipInfo(po) };
    byVendor[vendor][po].lines.push(l);
  });
  // Sorted: POs order by the chosen field inside each vendor, and vendors
  // order by their first PO under that same sort (ties fall back to code).
  const s = poDataSort;
  const sortedPOs = v => Object.keys(byVendor[v]).sort((a, b) =>
    (s ? poCompare(poSortValue(byVendor[v][a], s.key), poSortValue(byVendor[v][b], s.key), s.dir) : 0) || (a < b ? -1 : a > b ? 1 : 0));
  const vendorCodes = Object.keys(byVendor).sort((a, b) =>
    (s ? poCompare(poSortValue(byVendor[a][sortedPOs(a)[0]], s.key), poSortValue(byVendor[b][sortedPOs(b)[0]], s.key), s.dir) : 0) || (a < b ? -1 : a > b ? 1 : 0));
  const poCount = vendorCodes.reduce((n, v) => n + Object.keys(byVendor[v]).length, 0);
  // Territory is blank for literally every row in the whole file (never
  // imported), so it merges once across the entire table rather than
  // per-vendor -- a single "—" instead of ~4,900 repeats of the same
  // placeholder. Covers every row this function emits, including the
  // grand total row at the very end.
  const territoryRowSpan = lines.length + poCount + vendorCodes.length + 1;
  let territoryCellDone = false;
  // One merged Territory cell for the whole table (every PO is UAE today);
  // if the shown POs ever span several territories it reads "Mixed".
  const terrs = new Set(); vendorCodes.forEach(v => Object.values(byVendor[v]).forEach(g => terrs.add(g.territory || '—')));
  const territoryLabel = terrs.size === 1 ? [...terrs][0] : 'Mixed';

  const PROD_KEYS = ['photo', 'item', 'cat', 'dept', 'puda', 'range', 'cpc'];
  const poTotSpan = poSpan(['created', 'po'].concat(PO_SHIP_KEYS, PROD_KEYS)), vendTotSpan = poSpan(['vendor']) + poTotSpan;
  let grandQty = 0;
  const blocks = [], size = { terr: lazySizer(), vendor: lazySizer(), head: lazySizer(), prod: lazySizer(), qty: lazySizer(), cont: lazySizer(), money: lazySizer() };   // one block per vendor: its cells span its rows
  const part = (k, html) => { size[k].add(html); return html; };
  const grandMoney = {};
  vendorCodes.forEach(vendor => {
    const pos = byVendor[vendor];
    const poNos = sortedPOs(vendor);
    // +1 per PO so the vendor's own merge covers that PO's own total row
    // too (still "inside" the vendor), not just its item lines.
    const vendorRowSpan = poNos.reduce((n, po) => n + pos[po].lines.length + 1, 0);
    let vendorQty = 0, vendorCellDone = false, bodyHtml = '';
    const vendorMoney = {};
    poNos.forEach(po => {
      const group = pos[po];
      const poRowSpan = group.lines.length;
      let poQty = 0;
      const poMoney = {};
      group.lines.forEach((l, i) => {
        const [, code, desc, qty] = l;
        const it = DASH_ITEM_BY_CODE[code];
        const puda = it ? it['PUDA Desc'] : '';
        const plan = l[8] || (it ? dashPlan(it) : '');
        const range = it ? it['Range Name'] : '';
        const cat = l[7], dept = l[6];
        const fob = it ? Number(it['Latest FOB Cost']) || 0 : 0;
        const cur = it ? String(it['Currency Code'] || '') : '';
        const value = fob * qty;
        poQty += qty;
        if(fob) [poMoney, vendorMoney, grandMoney].forEach(acc => dashAddMoney(acc, cur, value));
        let row = '<tr>';
        if(!territoryCellDone){
          row += part('terr', poCell('terr', '<td class="terr" rowspan="' + territoryRowSpan + '">' + dashEsc(territoryLabel) + '</td>'));
          territoryCellDone = true;
        }
        if(!vendorCellDone){
          row += part('vendor', poCell('vendor', '<td class="l mono po-ship" rowspan="' + vendorRowSpan + '">' + dashEsc(vendor) + '</td>'));
          vendorCellDone = true;
        }
        if(i === 0){
          row += part('head', poCell('created', '<td class="po-ship" rowspan="' + poRowSpan + '">' + (group.created ? dashDate(group.created) : '—') + '</td>') +
            '<td class="l po po-ship" rowspan="' + poRowSpan + '"><a ' + dashPOLink(po) + ' title="Open this PO"><b class="mono">' + dashEsc(po) + '</b></a></td>' +
            poShipCells(group, poRowSpan));
        }
        row += part('prod', poCell('photo', '<td class="c po-photo">' + itemThumb(code) + '</td>') + dashItemCell({ 'Item Code': code, Description: desc }) +
          poCell('cat', '<td class="l">' + dashEsc(cat) + '</td>') + poCell('dept', '<td class="l">' + dashEsc(dept) + '</td>') + poCell('puda', '<td class="l">' + dashEsc(puda || '—') + '</td>') + poCell('range', '<td class="l">' + dashEsc(range || '—') + '</td>') +
          poCell('cpc', '<td class="plan-cell dash-cpc">' + dashEsc(plan || '—') + '</td>')) + part('qty', poCell('qty', '<td>' + dashInt(qty) + '</td>')) + (i === 0 ? part('cont', poContainerCell(group, poRowSpan)) : '') +
          part('money', poCell('currency', '<td class="c">' + dashEsc(cur || '—') + '</td>') + poUnitCell(l, cur) + poCell('total', '<td>' + (fob && cur ? dashFmtMoney(value) : '—') + '</td>')) + '</tr>';
        bodyHtml += row;
      });
      vendorQty += poQty;
      // Territory and Vendor are both covered by active rowspans from
      // above -- this row's own cells start at PO Create Date.
      bodyHtml += '<tr class="po-total-row"><td class="l" colspan="' + poTotSpan + '"><b>' + dashEsc(po) + ' Total</b></td>' + poCell('qty', '<td><b>' + dashInt(poQty) + '</b></td>') + poCell('container', '<td></td>') + part('money', poMoneyCells(poMoney)) + '</tr>';
    });
    grandQty += vendorQty;
    const vendorLabel = dashEsc(vendor) + (canSeeAcc('podata.c.vendorname') && VENDOR_CODE_TO_NAME[vendor] ? ' — ' + dashEsc(VENDOR_CODE_TO_NAME[vendor]) : '');
    // Vendor's own rowspan has ended by here, but Territory's table-wide
    // one hasn't -- this row's own cells still start at Vendor.
    bodyHtml += '<tr class="vendor-total-row"><td class="l" colspan="' + vendTotSpan + '"><b>' + vendorLabel + ' · Total</b></td>' + part('qty', poCell('qty', '<td><b>' + dashInt(vendorQty) + '</b></td>')) + poCell('container', '<td></td>') + part('money', poMoneyCells(vendorMoney)) + '</tr>';
    blocks.push([bodyHtml, vendorRowSpan + 1]);
  });
  // Territory's rowspan reaches all the way down to here too, so this
  // row's own span starts one column later than it would otherwise.
  const grandTotalRow = '<tr class="grand-total-row"><td class="l" colspan="' + vendTotSpan + '"><b>Grand Total</b></td>' + part('qty', poCell('qty', '<td><b>' + dashInt(grandQty) + '</b></td>')) + poCell('container', '<td></td>') + part('money', poMoneyCells(grandMoney)) + '</tr>';
  blocks.push([grandTotalRow, 1]);

  const sortTh = (key, label, tip) => {
    const on = s && s.key === key;
    return '<th class="c po-sortable' + (on ? ' sorted' : '') + '" data-sort="' + key + '" title="Sort by ' + dashEsc(tip) + ' (click again to reverse, a third time to clear)">' +
      label + (on ? ' <span class="po-sort-ind">' + (s.dir === 1 ? '&#9650;' : '&#9660;') + '</span>' : '') + '</th>';
  };
  root.innerHTML =
    '<div class="dash-sticky">' +
    dashHead('PO Data', dashInt(lines.length) + ' lines across ' + dashInt(poCount) + ' POs, ' + dashInt(vendorCodes.length) + ' vendors, grouped by vendor, then PO',
      '<button type="button" class="dash-btn ghost" id="poDataHeaderToggle">' + (poDataHeaderCollapsed ? 'Expand &#9662;' : 'Collapse &#9652;') + '</button>') +
    (poDataItem ? '<div class="po-item-bar"><span>Only item <b>' + dashEsc(poDataItem) + '</b>' + (itemOf ? ' · ' + dashEsc(itemOf['Description'] || '') + ' · PO Qty ' + dashInt(Number(itemOf['PO-Qty']) || 0) : '') + '</span>' +
        '<button type="button" class="dash-btn ghost filters-active-btn" id="poDataAll">Show all POs</button></div>'
      : poDataHeaderCollapsed ? '' : dashScopeBar(poDataScope, poDataVendorAmbiguous, { headless: true, multi: true, extra: poDateBar(statusCounts), chips: poDateChips(), listPrefix: 'po', anySet: poDatesSet(), baseItems: poDataItems() })) +
    '</div>' +
    (lines.length ? '' : '<p class="dash-empty">' + (poDataItem ? 'No open PO lines for this item.' : 'No open PO lines match these filters and dates.') + '</p>') +
    (!lines.length ? '' : '<div class="dash-table-scroll podata-scroll"><table class="dash-table po-sheet"><thead>' +
      '<tr class="po-grp">' + poGrp(['terr', 'vendor', 'created', 'po'], 'Purchase Order') + poGrp(PO_SHIP_KEYS, 'Shipment', 'po-ship-end') + poGrp(PROD_KEYS, 'Product') + poGrp(PO_ORDER_KEYS, 'Order') + '</tr><tr>' +
      poCell('terr', '<th class="c terr">Territory</th>') + poCell('vendor', '<th class="l">Vendor</th>') + poCell('created', sortTh('created', 'PO Create Date', 'PO creation date')) + '<th class="l">PO No</th>' +
      poCell('etd', sortTh('etd', 'Fnl ETD', 'Logistics New ETD, else Revised Ship Date, else Ship Date')) + poCell('eta', sortTh('eta', 'Fnl ETA', 'Logistics New ETA, else Arrival Date')) +
      poCell('status', sortTh('status', 'Status', 'In order: ' + PO_STATUS_ORDER.join(', '))) + poCell('origin', '<th class="c">Port Of Origin</th>') + poCell('discharge', '<th class="c po-ship-end">Discharge Port</th>') +
      poCell('photo', '<th class="c">Photo</th>') + '<th class="l item">Item</th>' + poCell('cat', '<th class="l">Category</th>') + poCell('dept', '<th class="l">Department</th>') + poCell('puda', '<th class="l">PUDA</th>') + poCell('range', '<th class="l">Range Name</th>') + poCell('cpc', '<th>CPC</th>') +
      poCell('qty', '<th>Order Qty</th>') + poCell('container', '<th>Container Size</th>') + poCell('currency', '<th class="c">Currency</th>') + poCell('unit', '<th title="FOB Cost on the PO line, PO Data sheet">Unit Cost</th>') + poCell('total', '<th title="Order Qty × Latest FOB Cost">Total</th>') +
    '</tr></thead><tbody>' + lazyRows(blocks, lazySizeRow(Object.values(size).map(s => s.cells()).join('')).replace('<td class="terr"', '<td class="terr" rowspan="2"') + grandTotalRow.replace('class="', 'aria-hidden="true" class="lazy-size ')) + '</tbody></table></div>');
  lazyWire(root);
  if(poDataItem) root.querySelector('#poDataAll').addEventListener('click', () => navigate('podata'));
  else if(!poDataHeaderCollapsed){ poWireDateBar(root); dashWireScopeBar(root, renderPOData, PODATA_SLOT); }
  root.querySelector('#poDataHeaderToggle').addEventListener('click', () => { poDataHeaderCollapsed = !poDataHeaderCollapsed; renderPOData(); });
  root.querySelectorAll('th.po-sortable').forEach(th => th.addEventListener('click', () => {
    const key = th.dataset.sort;
    poDataSort = !poDataSort || poDataSort.key !== key ? { key, dir: 1 } : poDataSort.dir === 1 ? { key, dir: -1 } : null;
    renderPOData();
  }));
}

// opts.headless: no "Show me" heading line -- the reset button sits inline
// after the fields instead (PO Data). opts.extra: HTML for a full-width row
// inside the same card (PO Data's dates). opts.anySet: show the reset button
// even when no Show me field is set (PO Data's dates count too).
// opts.noReset: leave the reset button out -- the caller places it (the
// dashboard puts it in its greeting row).
// One removable chip per set Show me field (same chips as All Products).
// opts.chips: extra chip HTML (PO Data's dates).
const DASH_CHIP_LABELS = [['cat', 'Category'], ['dept', 'Department'], ['vendor', 'Vendor code'], ['range', 'Range Name'], ['group', 'Group Desc'], ['sub', 'Sub Group'], ['puda', 'PUDA Desc'], ['plan', 'Plan Code (CPC)'], ['event', 'Event'], ['life', 'Lifestyle'], ['pp', 'Price Point']];
const dashChip = (attr, k, v) => '<button type="button" class="chip" ' + attr + ' title="Remove this filter"><span class="chip-k">' + k + '</span><span class="chip-v">' + dashEsc(v) + '</span><span class="chip-x">&times;</span></button>';
// a multi-pick gets one chip per value; grp: the Display Filter too, where its switch isn't on screen
const dashScopeChips = (scope, keys = DASH_CHIP_LABELS, grp) => (grp && scope.grp ? dashChip('data-k="grp" data-v="' + scope.grp + '"', 'Display Filter', CAT_GROUP_LABEL[scope.grp] || scope.grp) : '') +
  keys.flatMap(([k, l]) => [].concat(scope[k] || []).map(v => dashChip('data-k="' + k + '" data-v="' + dashEsc(v) + '"', l, k === 'life' ? lifestyleLabel(v) : v))).join('');
// The tags and Clear all of a tick-box bar, also where they show without the bar (Compare folded, Product Review)
function dashWireChips(root, rerender, slot){
  const reset = root.querySelector('#dashReset');
  if(reset) reset.addEventListener('click', () => { dashMsOpen = null; slot.set({ ...DASH_SCOPE_DEFAULTS }); rerender(); });
  root.querySelectorAll('.chip[data-k]').forEach(chip => chip.addEventListener('click', () => {
    const k = chip.dataset.k, s = slot.get();
    slot.set({ ...s, [k]: k === 'grp' ? '' : [].concat(s[k] || []).filter(v => v !== chip.dataset.v) });
    rerender();
  }));
}
// opts.multiPlan: Plan as tick boxes (several codes at once; scope.plan is
// then an array) -- Trip Requirement. Only one such bar exists, so one open
// flag; a click anywhere outside closes it.
let dashPlanOpen = false, dashPlanRerender = null;
// opts.multi (SIM PIM): every field is a tick-box list (scope[key] an array). One
// panel open at a time; its search text is kept across the re-render a tick causes.
let dashMsOpen = null, dashMsQuery = '', dashMsScroll = 0, dashMsRerender = null;
document.addEventListener('click', e => {
  if(dashMsOpen && !e.target.closest('.dash-ms-field')){ dashMsOpen = null; dashMsQuery = ''; if(dashMsRerender) dashMsRerender(); }
});
// Soft edge under the pinned dashboard header, only once the page has scrolled
addEventListener('scroll', () => document.documentElement.classList.toggle('page-scrolled', scrollY > 0), { passive: true });
document.addEventListener('click', e => {
  if(dashPlanOpen && !e.target.closest('.dr-ms-field')){ dashPlanOpen = false; if(dashPlanRerender) dashPlanRerender(); }
});
// Typed filters (Vendor code, Group, PUDA, Range Name): clicking one empties
// it so the full suggestion list shows, with "All" on top -- picking All
// clears the filter, leaving without picking puts the old value back. Capture
// phase, so this runs before each field's own blur/input/Enter handlers.
// allFilterQuiet: set around code's own refocus after a re-render, which
// must keep the value.
let allFilterQuiet = false;
const isAllFilter = el => el && el.matches && el.matches('input[list][placeholder="All"]');
document.addEventListener('focus', e => {
  const el = e.target;
  if(allFilterQuiet || !isAllFilter(el)) return;
  if(el.list && !el.list.querySelector('option[value="All"]')) el.list.insertAdjacentHTML('afterbegin', '<option value="All">');
  el.dataset.prev = el.value; el.dataset.touched = '';
  el.value = '';
  try { el.showPicker(); } catch(_){}
}, true);
document.addEventListener('input', e => {
  const el = e.target;
  if(!isAllFilter(el)) return;
  el.dataset.touched = '1';
  // Vendor code only commits on blur, so leave the field to apply All at once
  if(el.value === 'All'){ el.value = ''; setTimeout(() => el.blur()); }
}, true);
const restoreAllFilter = el => { if(el.value === '' && !el.dataset.touched) el.value = el.dataset.prev || ''; };
document.addEventListener('blur', e => { if(isAllFilter(e.target)) restoreAllFilter(e.target); }, true);
document.addEventListener('keydown', e => { if(e.key === 'Enter' && isAllFilter(e.target)) restoreAllFilter(e.target); }, true);
// opts.noAttr leaves Event, Lifestyle, Price Point out; opts.attrOnly is a bar of just
// those three (SIM PIM puts them above its Event table). Both need opts.multi.
const DASH_ATTR_KEYS = ['event', 'life', 'pp'];
function dashScopeBar(scope = dashScope, amb = dashVendorAmbiguous, opts = {}){
  const show = k => !opts.only || opts.only.includes(k);   // opts.only: just these fields (Sales & Stock, the date-range popup)
  const chipKeys = (opts.attrOnly ? DASH_CHIP_LABELS.filter(([k]) => DASH_ATTR_KEYS.includes(k)) : opts.noAttr ? DASH_CHIP_LABELS.filter(([k]) => !DASH_ATTR_KEYS.includes(k)) : DASH_CHIP_LABELS).filter(([k]) => show(k));
  // opts.noChips: the page shows them elsewhere (Product Review)
  const chips = opts.noChips ? '' : dashScopeChips(scope, chipKeys) + (opts.chips || '');

  const reset = dashScopeIsSet(scope) || opts.anySet ? '<button type="button" class="dash-btn ghost filters-active-btn' + (opts.headless ? ' dash-scope-reset' : '') + '" id="dashReset">Clear all</button>' : '';
  // Cascading options: each field lists only the values found among the items
  // that pass every OTHER field's filter (so Category = Furniture narrows
  // Department, Vendor, Range... and vice versa). opts.baseItems limits the
  // pool (PO Data: only items on an open PO). A value that's currently picked
  // always stays in its own list, so it never silently vanishes while still
  // filtering.
  const base = opts.baseItems || ITEMS;
  // Suggestion lists get a per-page id prefix: the Dashboard and PO Data bars
  // are both in the DOM at once, and list="id" resolves document-wide.
  const lp = opts.listPrefix || '';
  const uniq = (key, f) => {
    const others = { ...scope, [key]: '' };
    const vals = new Set(base.filter(it => dashItemInScope(it, others)).map(i => i[f]).filter(Boolean));
    [].concat(scope[key] || []).forEach(v => vals.add(v));
    return [...vals].sort();
  };
  const opt = (arr, cur) => '<option value="">All</option>' + arr.map(v => '<option' + (v === cur ? ' selected' : '') + '>' + dashEsc(v) + '</option>').join('');
  // Range Name / Group Desc / PUDA Desc run into the hundreds or thousands of
  // values (matching FILTER_SEARCHABLE in app.js) — a plain <select> with
  // that many options is unusable, so these get the same searchable
  // text+datalist combo as Vendor code instead of a dropdown list.
  const search = (id, field, label) => '<label>' + label + '<input id="' + id + '" list="' + lp + id + 'List" value="' + dashEsc(scope[field]) + '" placeholder="All" autocomplete="off"></label>' +
    '<datalist id="' + lp + id + 'List">' + uniq(field, field === 'range' ? 'Range Name' : field === 'group' ? 'Group Desc' : 'PUDA Desc').map(v => '<option value="' + dashEsc(v) + '">').join('') + '</datalist>';
  const planSel = [].concat(scope.plan || []);
  const planField = !opts.multiPlan
    ? '<label>Plan Code (CPC)<select id="dashPlan">' + opt(uniq('plan', 'Current Plan Code'), scope.plan) + '</select></label>'
    : '<label class="dash-vendor-field dr-ms-field">Plan Code (CPC)' +
      '<button type="button" id="dashPlanBtn" class="dr-ms-btn' + (planSel.length ? ' dr-ms-active' : '') + '">' +
        dashEsc(!planSel.length ? 'All' : planSel.length === 1 ? planSel[0] : planSel.length + ' selected') + '<span class="dr-ms-caret">▾</span></button>' +
      (dashPlanOpen ? '<div class="dr-ms-panel" id="dashPlanPanel">' +
        '<button type="button" class="dr-ms-clear" id="dashPlanClear">All</button>' +
        uniq('plan', 'Current Plan Code').map(v => '<label class="dr-ms-opt' + (planSel.includes(v) ? ' dr-ms-checked' : '') + '"><input type="checkbox" value="' + dashEsc(v) + '"' + (planSel.includes(v) ? ' checked' : '') + '><span class="dr-ms-lbl">' + dashEsc(v) + '</span></label>').join('') +
      '</div>' : '') + '</label>';
  // opts.vendorBox: Vendor in its own box at the front, beside Display Filter (SIM PIM)
  const vendorField = '<label class="dash-vendor-field">Vendor code<input id="dashVendor" list="' + lp + 'dashVendorList" class="' + (amb ? 'dash-vendor-ambiguous' : '') + '" value="' +
      dashEsc(amb ? amb.raw : scope.vendor) + '" title="' + dashEsc(dashVendorAmbiguousTip(amb)) + '" placeholder="All" autocomplete="off">' +
      dashVendorOptionsHtml(amb) + '</label>' +
    '<datalist id="' + lp + 'dashVendorList">' + uniq('vendor', 'Vendor Code').map(v => '<option value="' + dashEsc(v) + '">').join('') + '</datalist>';
  // opts.multi: a tick-box list per field; long lists get a search box in the panel
  const vNames = canSeeVendorName();
  const ms = (key, label, f, fmt = v => v) => {
    const sel = [].concat(scope[key] || []).filter(Boolean), vals = uniq(key, f), open = dashMsOpen === key;
    const sum = !sel.length ? 'All' : sel.length === 1 ? fmt(sel[0]) : sel.length + ' selected';
    return '<label class="dash-vendor-field dr-ms-field dash-ms-field">' + label +
      '<button type="button" class="dr-ms-btn dash-ms-btn' + (sel.length ? ' dr-ms-active' : '') + '" data-ms="' + key + '" title="' + dashEsc(sel.map(fmt).join(', ')) + '">' + dashEsc(sum) + '<span class="dr-ms-caret">▾</span></button>' +
      (open ? '<div class="dr-ms-panel dash-ms-panel" data-ms="' + key + '">' +
        (vals.length > 12 ? '<input type="search" class="dash-ms-search" placeholder="Search…" value="' + dashEsc(dashMsQuery) + '" autocomplete="off">' : '') +
        (sel.length ? '<button type="button" class="dr-ms-clear dash-ms-clear">Clear</button>' : '') +
        vals.map(v => '<label class="dr-ms-opt' + (sel.includes(v) ? ' dr-ms-checked' : '') + '"><input type="checkbox" value="' + dashEsc(v) + '"' + (sel.includes(v) ? ' checked' : '') + '><span class="dr-ms-lbl">' + dashEsc(fmt(v)) + '</span></label>').join('') +
      '</div>' : '') + '</label>';
  };
  const M = opts.multi;
  const vendorMs = M && ms('vendor', 'Vendor code', 'Vendor Code', c => vNames && VENDOR_CODE_TO_NAME[c] ? c + ' — ' + VENDOR_CODE_TO_NAME[c] : c);
  const rangeField = M ? ms('range', 'Range Name', 'Range Name') : search('dashRange', 'range', 'Range Name');
  const attrMs = () => (show('event') ? ms('event', 'Event', 'Event') : '') + (show('life') ? ms('life', 'Lifestyle', 'Lifestyle', lifestyleLabel) : '') + (show('pp') ? ms('pp', 'Price Point', 'Price Point') : '');
  if(opts.attrOnly) return '<div class="dash-scope dash-scope-attr">' + attrMs() + (chips ? '<div class="filter-chips dash-chips">' + chips + '</div>' : '') + '</div>';
  const NA = opts.noAttr;
  // multi (every sheet since 15-Dec-2026): the hierarchy in order -- Category > Department > Group > (Sub Group) > PUDA > CPC --
  // then Vendor and Range (unless they sit in the vendor box), then Event, Lifestyle, Price Point
  if(M) return '<div class="dash-scope dash-scope-grid' + (opts.vendorBox ? ' has-vendor-box' : '') + (opts.only ? ' dash-scope-only' : '') + '">' + (opts.headless ? '' : '<div class="dash-scope-head"><span class="dash-scope-t">Show me</span>' + reset + '</div>') +
    (show('grp') ? '<div class="dash-grp-field"><span class="dash-grp-k">Display Filter</span>' + catGroupSeg('dashGrpSeg', scope.grp) + (opts.grpExtra || '') + '</div>' : '') +
    (opts.vendorBox ? '<div class="dash-vendor-box">' + vendorMs + rangeField + '</div>' : '') +
    (show('cat') ? ms('cat', 'Category', 'Category') : '') + (show('dept') ? ms('dept', 'Department', 'Department Desc') : '') + (show('group') ? ms('group', 'Group Desc', 'Group Desc') : '') +
    (opts.subGroup ? ms('sub', 'Sub Group', 'Sub Group Desc') : '') + (show('puda') ? ms('puda', 'PUDA Desc', 'PUDA Desc') : '') + (show('plan') ? ms('plan', 'Plan Code (CPC)', 'Current Plan Code') : '') +
    (opts.vendorBox ? '' : (show('vendor') ? vendorMs : '') + (show('range') ? rangeField : '')) +
    (NA ? '' : attrMs()) +
    (opts.extra ? '<span class="dash-scope-break"></span>' + opts.extra : '') + (opts.headless && !opts.noReset ? reset : '') +
    (chips ? '<div class="filter-chips dash-chips">' + chips + '</div>' : '') +
    '</div>';
  return '<div class="dash-scope dash-scope-grid' + (opts.vendorBox ? ' has-vendor-box' : '') + '">' + (opts.headless ? '' : '<div class="dash-scope-head"><span class="dash-scope-t">Show me</span>' + reset + '</div>') +
    // Range toggle spans both rows on the left; the 10 filters fill a 5 + 5 grid beside it:
    // Category, Department, Group, Vendor, PUDA on top; Plan, Range Name, Event, Lifestyle, Price Point below.
    '<div class="dash-grp-field"><span class="dash-grp-k">Display Filter</span>' + catGroupSeg('dashGrpSeg', scope.grp) + (opts.grpExtra || '') + '</div>' +
    // the vendor box also holds Range Name, under Vendor code
    (opts.vendorBox ? '<div class="dash-vendor-box">' + (M ? vendorMs : vendorField) + rangeField + '</div>' : '') +
    (M ? ms('cat', 'Category', 'Category') : '<label>Category<select id="dashCat">' + opt(uniq('cat', 'Category'), scope.cat) + '</select></label>') +
    (M ? ms('dept', 'Department', 'Department Desc') : '<label>Department<select id="dashDept">' + opt(uniq('dept', 'Department Desc'), scope.dept) + '</select></label>') +
    (M ? ms('group', 'Group Desc', 'Group Desc') : search('dashGroup', 'group', 'Group Desc')) +
    (opts.subGroup ? ms('sub', 'Sub Group', 'Sub Group Desc') : '') +
    (opts.vendorBox ? '' : M ? vendorMs : vendorField) +
    (M ? ms('puda', 'PUDA Desc', 'PUDA Desc') : search('dashPuda', 'puda', 'PUDA Desc')) +
    (M ? ms('plan', 'Plan Code (CPC)', 'Current Plan Code') : planField) +
    (opts.vendorBox ? '' : rangeField) +
    (NA ? '' : M ? attrMs() :
      '<label>Event<select id="dashEvent">' + opt(uniq('event', 'Event'), scope.event) + '</select></label>' +
      '<label>Lifestyle<select id="dashLife"><option value="">All</option>' + uniq('life', 'Lifestyle').map(v => '<option value="' + dashEsc(v) + '"' + (v === scope.life ? ' selected' : '') + '>' + dashEsc(lifestyleLabel(v)) + '</option>').join('') + '</select></label>' +
      '<label>Price Point<select id="dashPP">' + opt(uniq('pp', 'Price Point'), scope.pp) + '</select></label>') +
    (opts.extra ? '<span class="dash-scope-break"></span>' + opts.extra : '') + (opts.headless && !opts.noReset ? reset : '') +
    (chips ? '<div class="filter-chips dash-chips">' + chips + '</div>' : '') +
    '</div>';
}

/* ---------- Discount banding (Stock ↔ Sales, and by stock age) ----------
   Stock side: every in-scope item's units on hand at L-Cost / Was / Now,
   banded by its current Was-vs-Now discount (dashDiscBand).
   Sales side: SALES_VALUES (sales-values.js), banded by the discount each
   sale actually went out at, over the chosen period: rolling 3/6/9/12
   months or everything on record, ending at the latest month on file
   (SALES_LAST_MONTH), or a custom From/To month range.
   Consignment (Cons. Status = Yes) is kept out of every band, total and
   margin -- its value shows on a separate line instead, so it can't skew
   the margins.
     Discount %     = 1 - Now / Was                (sales: discount / RSP)
     Margin factor  = Now / Cost                   (sales: net / COGS)
     Margin %       = (Now - Cost) / Now           (sales: (net - COGS) / net)
     Contribution % = band's share of total stock at cost (sales: of net sales)
   Bands use the existing DASH_DISC_BANDS boundaries (0-10% means up to 10%). */
let dashBandPeriod = { mode: '3', from: null, to: null };
const dashBandOpenAges = new Set();
const DASH_BAND_LABEL = { 'No Price': 'No price', '0-10%': '0–10%', 'Above 80%': 'Above 80%' };
const dashBandLabel = b => DASH_BAND_LABEL[b] || b.replace('-', '–');
const dashMonthLabel = i => MONTHS[i % 12] + " '" + String(2024 + Math.floor(i / 12)).slice(-2);
function dashBandRange(){
  const last = SALES_LAST_MONTH, p = dashBandPeriod;
  if(p.mode === 'custom'){
    const from = p.from == null ? Math.max(0, last - 2) : p.from, to = p.to == null ? last : p.to;
    return from <= to ? [from, to] : [to, from];
  }
  return p.mode === 'all' ? [0, last] : [Math.max(0, last - Number(p.mode) + 1), last];
}
const DASH_AGE_SALES_ONLY = 'Not in stock list';
function dashBanding(){
  const [from, to] = dashBandRange();
  const blank = () => ({ items: 0, units: 0, cost: 0, was: 0, now: 0, sItems: 0, sUnits: 0, cogs: 0, rsp: 0, net: 0, disc: 0, codes: new Set(), sCodes: new Set() });
  const bands = DASH_DISC_BANDS.map(blank), cons = blank();
  const ages = {};   // age label -> { sno, bands: [...] }
  // ITEMS give stock and sales; SALES_ONLY_ITEMS (dropped from stock) only
  // sales, under their own 'Not in stock list' row in the age table.
  ITEMS.concat(SALES_ONLY_ITEMS).forEach(it => {
    if(!dashItemInScope(it)) return;
    const code = it['Item Code'], isCons = CONS_ITEMS.has(code), salesOnly = it._salesOnly;
    const soh = Math.max(0, Number(it['SOH']) || 0);
    const bi = DASH_DISC_BANDS.indexOf(dashDiscBand(it));
    const age = salesOnly ? { label: DASH_AGE_SALES_ONLY, sno: 99 } : stkAgeFor(it);
    const A = ages[age.label] || (ages[age.label] = { sno: age.sno, bands: DASH_DISC_BANDS.map(blank) });
    const stock = (b) => {
      b.items++; b.units += soh; b.codes.add(code);
      b.cost += soh * (Number(it['L-Cost (Aed)']) || 0); b.was += soh * (Number(it['Was (Aed)']) || 0); b.now += soh * (Number(it['Now (Aed)']) || 0);
    };
    if(salesOnly){} else if(isCons) stock(cons); else { stock(bands[bi]); stock(A.bands[bi]); }
    (SALES_VALUES[code] || []).forEach(r => {
      if(r[0] < from || r[0] > to) return;
      const add = b => { b.sUnits += r[3]; b.cogs += r[4]; b.rsp += r[5]; b.net += r[6]; b.disc += r[7]; b.sCodes.add(code); };
      if(r[2] || isCons) add(cons); else { add(bands[r[1]]); add(A.bands[r[1]]); }
    });
  });
  const total = arr => arr.reduce((t, b) => {
    for(const k in t) if(typeof t[k] === 'number') t[k] += b[k];
    b.codes.forEach(c => t.codes.add(c)); b.sCodes.forEach(c => t.sCodes.add(c));
    return t;
  }, blank());
  [...bands, cons].forEach(b => { b.sItems = b.sCodes.size; });
  Object.values(ages).forEach(A => A.bands.forEach(b => { b.sItems = b.sCodes.size; }));
  const T = total(bands); T.sItems = T.sCodes.size; T.items = T.codes.size;
  return { from, to, bands, cons, total: T,
    ages: Object.entries(ages).sort((a, b) => a[1].sno - b[1].sno).map(([label, A]) => ({ label, bands: A.bands, total: total(A.bands) })) };
}
const dashPct = (v, t) => t ? v / t * 100 : null;
const dashFmtPct = (p, d = 1) => p == null || !isFinite(p) ? '—' : p.toFixed(d) + '%';
const dashFmtX = v => v == null || !isFinite(v) || !v ? '—' : v.toFixed(2) + 'x';
const dashAed = v => '<span title="AED ' + dashInt(v) + '">' + dashCompact(v) + '</span>';
function dashBandCells(b, T, excluded){
  const shareBar = (p, cls) => '<td class="dash-band-share">' + (p == null ? '—' : '<span class="dash-band-bar ' + cls + '"><i style="width:' + Math.max(0, Math.min(100, p)).toFixed(1) + '%"></i></span><span class="dash-band-pct">' + p.toFixed(1) + '%</span>') + '</td>';
  const view = (n, side) => n ? '<button type="button" class="dash-band-view" data-side="' + side + '" title="Show these items in All Products">' + dashInt(n) + '</button>' : '0';
  const m = (a, b2) => excluded ? '<td class="muted">—</td>' : '<td>' + a + '</td>';
  return '<td>' + view(b.items, 'stock') + '</td><td>' + dashInt(b.units) + '</td><td>' + dashAed(b.cost) + '</td><td>' + dashAed(b.was) + '</td><td>' + dashAed(b.now) + '</td>' +
    (excluded ? '<td class="muted">—</td>' : shareBar(dashPct(b.cost, T.cost), 'stock')) +
    m(dashFmtPct(b.was ? (1 - b.now / b.was) * 100 : null)) + m(dashFmtX(b.cost ? b.now / b.cost : null)) + m(dashFmtPct(b.now ? (b.now - b.cost) / b.now * 100 : null)) +
    '<td class="band-split">' + view(b.sItems, 'sales') + '</td><td>' + dashInt(b.sUnits) + '</td><td>' + dashAed(b.cogs) + '</td><td>' + dashAed(b.rsp) + '</td><td>' + dashAed(b.net) + '</td>' +
    (excluded ? '<td class="muted">—</td>' : shareBar(dashPct(b.net, T.net), 'sold')) +
    m(dashFmtPct(b.rsp ? b.disc / b.rsp * 100 : null)) + m(dashFmtX(b.cogs ? b.net / b.cogs : null)) + m(dashFmtPct(b.net ? (b.net - b.cogs) / b.net * 100 : null));
}
function dashBandPeriodBar(B){
  const opt = (v, l) => '<option value="' + v + '"' + (dashBandPeriod.mode === v ? ' selected' : '') + '>' + l + '</option>';
  const months = (sel, id) => '<select id="' + id + '">' + Array.from({ length: SALES_LAST_MONTH + 1 }, (_, i) => '<option value="' + i + '"' + (i === sel ? ' selected' : '') + '>' + dashMonthLabel(i) + '</option>').join('') + '</select>';
  return '<div class="band-period"><label>Sales period<select id="dashBandMode">' + opt('3', 'Last 3 months') + opt('6', 'Last 6 months') + opt('9', 'Last 9 months') + opt('12', 'Last 12 months') + opt('all', 'All on record') + opt('custom', 'Custom…') + '</select></label>' +
    (dashBandPeriod.mode === 'custom' ? '<label>From' + months(B.from, 'dashBandFrom') + '</label><label>To' + months(B.to, 'dashBandTo') + '</label>' : '') +
    '<span class="band-period-note">' + dashEsc(dashMonthLabel(B.from) + ' – ' + dashMonthLabel(B.to)) + (B.to === SALES_LAST_MONTH ? ' (sales to ' + dashEsc(dashDate(SALES_AS_OF)) + ')' : '') + '</span></div>';
}
function dashBandTables(){
  const B = dashBanding(), T = B.total, per = dashMonthLabel(B.from) + ' – ' + dashMonthLabel(B.to);
  const head = '<thead><tr class="band-grp"><th></th><th colspan="9" data-k="stock">Stock on hand (today)</th><th colspan="9" class="band-split" data-k="sales">Sales · ' + dashEsc(per) + '</th></tr><tr><th class="l">Discount band</th>' +
    '<th>Items</th><th>Units</th><th>At cost</th><th>At Was</th><th>At Now</th><th>% of stock</th><th>Disc %</th><th>Margin factor</th><th>Margin %</th>' +
    '<th class="band-split">Items</th><th>Units</th><th>COGS</th><th>RSP</th><th>Net sale</th><th>% of sales</th><th>Disc %</th><th>Margin factor</th><th>Margin %</th></tr></thead>';
  const row = (b, i) => '<tr data-band="' + i + '"><td class="l"><b>' + dashBandLabel(DASH_DISC_BANDS[i]) + '</b></td>' + dashBandCells(b, T) + '</tr>';
  const main = '<section class="dash-card wide tone-warn dash-bands"><h3>Stock ↔ Sales discount banding <span>consignment excluded from bands and margins</span></h3>' +
    dashBandPeriodBar(B) +
    '<div class="band-wrap"><table class="dash-table band-table" data-cols="dashboard.bands">' + head + '<tbody>' + B.bands.map(row).join('') +
    '<tr class="band-total" data-band="total"><td class="l"><b>Total</b></td>' + dashBandCells(T, T) + '</tr>' +
    '<tr class="band-cons" data-band="cons"><td class="l">Consignment <small>(excluded from margin)</small></td>' + dashBandCells(B.cons, T, true) + '</tr>' +
    '</tbody></table></div></section>';
  // consolidated: per stock-age bracket, the bands' share of all stock (at cost) vs of all net sales
  const share = (v, t) => dashFmtPct(dashPct(v, t));
  const ageRow = (b, label, cls, attrs) => '<tr class="' + cls + '"' + attrs + '><td class="l">' + label + '</td><td>' + (b.codes.size || b.items ? '<button type="button" class="dash-band-view" data-side="stock">' + dashInt(b.codes.size || b.items) + '</button>' : '0') + '</td><td>' + dashInt(b.units) + '</td><td>' + dashAed(b.cost) + '</td><td class="band-pct">' + share(b.cost, T.cost) + '</td>' +
    '<td class="band-split">' + dashInt(b.sUnits) + '</td><td>' + dashAed(b.net) + '</td><td class="band-pct">' + share(b.net, T.net) + '</td></tr>';
  const ageBody = B.ages.map((A, ai) => {
    const open = dashBandOpenAges.has(A.label);
    return ageRow(A.total, '<button type="button" class="band-age-toggle" aria-expanded="' + open + '">' + (open ? '&#9662;' : '&#9656;') + '</button><b>' + dashEsc(A.label === '24 Above' ? '24+ months' : /^New/.test(A.label) || A.label === DASH_AGE_SALES_ONLY ? A.label : A.label + ' months') + '</b>', 'band-age', ' data-age="' + ai + '"') +
      (open ? A.bands.map((b, i) => (b.items || b.sUnits) ? ageRow(b, dashBandLabel(DASH_DISC_BANDS[i]), 'band-age-band', ' data-age="' + ai + '" data-band="' + i + '"') : '').join('') : '');
  }).join('');
  const aging = '<section class="dash-card wide tone-stock dash-bands"><h3>Discount banding by stock age <span>share of all stock (at cost) vs share of net sales, ' + dashEsc(per) + '</span></h3>' +
    '<div class="band-age-tools"><button type="button" class="dash-btn ghost" id="dashBandAgesAll">' + (dashBandOpenAges.size === B.ages.length ? 'Collapse all' : 'Expand all') + '</button></div>' +
    '<div class="band-wrap"><table class="dash-table band-table band-age-table" data-cols="dashboard.bandage"><thead><tr class="band-grp"><th></th><th colspan="4" data-k="stock">Stock on hand</th><th colspan="3" class="band-split" data-k="sales">Sales · ' + dashEsc(per) + '</th></tr>' +
    '<tr><th class="l">Stock age / discount band</th><th>Items</th><th>Units</th><th>At cost</th><th>% of stock</th><th class="band-split">Units</th><th>Net sale</th><th>% of sales</th></tr></thead><tbody>' + ageBody +
    '<tr class="band-total"><td class="l"><b>Total</b></td><td>' + dashInt(T.items) + '</td><td>' + dashInt(T.units) + '</td><td>' + dashAed(T.cost) + '</td><td class="band-pct">100%</td><td class="band-split">' + dashInt(T.sUnits) + '</td><td>' + dashAed(T.net) + '</td><td class="band-pct">100%</td></tr>' +
    '</tbody></table></div></section>';
  return { html: accTag('dashboard.bands', main) + accTag('dashboard.bands', aging), B };
}
// Until the sales history is here: the Dashboard shows everything else, and the bands fill in when it lands
const dashBandWait = t => accTag('dashboard.bands', '<section class="dash-card wide tone-warn" id="dashBandWait"><h3>Stock ↔ Sales discount banding</h3><p class="dash-empty" role="status">' + t + '</p></section>');
function dashBandsLater(root, suffix){
  if(canSeeAcc('dashboard.bands')) needData('sales', ok => {
    const box = document.getElementById('dashBandWait');
    if(!box || !viewOn('viewDash')) return;
    if(!ok){ box.outerHTML = dashBandWait('The sales history could not be loaded. Please open this page again.'); return; }
    const t = dashBandTables();
    box.outerHTML = t.html;
    accDropCols(root);   // Page Access columns (the tables already done have nothing left to drop)
    dashWireBands(root, t.B, suffix);
    placeAgain();
  });
}
/* ---------- SIM PIM Summary (its own page, #simpim) ----------
   Vendor sits in its own box at the front of the Show me bar: pick one and
   every other list narrows to what that vendor supplies (each list already
   shows only what the other picks leave).
   Rows: one per value of the next filter not yet picked (Category, Department,
   Group, Sub Group, PUDA, CPC); all picked -> items. Range Name only filters. A second table under it does
   the same with Event, Lifestyle, Price Point.
   Rows don't click through: drilling is done in the filters.
     Stock    SOH units, and at L-Cost
     On order the item's PO Qty (stock sheet's pending order qty) and PO Cost
              (that x landed cost, else FOB in AED without x 1.25, see simPO)
     Avg      units and COGS sold per month over the last 3/6/9/12 complete
              months (a month still in progress would drag the average down)
     SIM      stock / avg (Qty: units, Value: cost / COGS), in months
     PIM      on order / avg, the same two ways
   Charts to the right of the table, in their own cards: stock, on order and
   avg COGS at cost; share of stock against share of sales -- every row,
   biggest stock first.
   Items dropped from the stock list (SALES_ONLY_ITEMS) still count in sales. */
let simScope = null, simVendorAmbiguous = null, simMonths = 3, simHeaderCollapsed = DASH_PHONE;
const simScopeKey = () => 'simScope:' + (CURRENT_EMPLOYEE_ID || 'anon');
const SIM_SLOT = {
  get: () => simScope, set: s => { simScope = s; try { localStorage.setItem(simScopeKey(), JSON.stringify(s)); } catch(e){} },
  getAmb: () => simVendorAmbiguous, setAmb: a => { simVendorAmbiguous = a; },
};
// The main table drills the hierarchy; Event, Lifestyle and Price Point get their own
// table under it (user, 2026-11-12), inside whatever the top filters pick. Range Name
// is a filter only (under Vendor code), not a level.
const SIM_LEVELS = [
  ['cat', 'Category', it => it['Category']], ['dept', 'Department', it => it['Department Desc']], ['group', 'Group Desc', it => it['Group Desc']],
  ['sub', 'Sub Group', it => it['Sub Group Desc']], ['puda', 'PUDA Desc', it => it['PUDA Desc']], ['plan', 'Plan Code (CPC)', it => dashPlan(it)],
];
let simPoByItem = null;   // item code -> { qty, cost } on open POs
function simPO(){
  if(simPoByItem) return simPoByItem;
  simPoByItem = {};
  // On order = the item's PO Qty (the stock sheet's pending order qty, app.js); PO Cost =
  // that x FOB to AED (fobAed): always FOB, never landed, no x 1.25, decimals kept (user, 7-Dec-2026).
  // SIM PIM and the Sales Dashboard; PO Data keeps its own Total from the PO lines.
  STOCK_ITEMS_ALL.forEach(it => {   // consignment items too, for the Consignment + Mattress dropdown's All
    const qty = Number(it['PO-Qty']) || 0;
    if(qty) simPoByItem[it['Item Code']] = { qty, cost: qty * fobAed(it) };
  });
  return simPoByItem;
}
const dashMonthEnd = i => new Date(Date.UTC(2024 + Math.floor(i / 12), i % 12 + 1, 0)).toISOString().slice(0, 10);
/* Average sales a month, the Avg the SIM and PIM divide by. simMonths picks it:
     3 / 6 / 9 / 12  the plain average of the last N complete months
     'best'          Best of average, as in the buyers' COGS sheet: per department
                     line, the mean of five numbers -- the 3, 6, 9 and 12 month
                     averages and the best single month since January last year --
                     and a row (or total) is the sum of its department lines.
   The month still in progress never counts. simProRata then scales whichever
   average is picked (1 = as is, 0.9 = 10% down, 1.1 = 10% up), units and COGS alike. */
let simProRata = 1;
// Consignment + Mattress dropdown under Display Filter, for All, KAF and WOS (user, 8-Dec-2026; was a
// KAF-only tick box). 'out' (default): consignment items (Cons. Status = Yes, kept apart as CONS_STOCK_ITEMS),
// consignment sales lines and the Mattress department are left out of stock, orders and sales; 'all' counts them.
let simCons = 'out';
const simDropConsMat = () => simCons === 'out';
const SIM_CONS_CODES = new Set((typeof CONS_STOCK_ITEMS === 'undefined' ? [] : CONS_STOCK_ITEMS).map(it => it['Item Code']));
const SIM_BEST_N = [3, 6, 9, 12];
function simMonthRange(){
  const done = SALES_AS_OF >= dashMonthEnd(SALES_LAST_MONTH) ? SALES_LAST_MONTH : SALES_LAST_MONTH - 1;
  // Best of average: the best month is looked for from January of last year
  if(simMonths === 'best') return [Math.max(0, (Math.floor(done / 12) - 1) * 12), done];
  return [Math.max(0, done - simMonths + 1), done];
}
function simCompute(scope, levels = SIM_LEVELS){
  const level = levels.find(([k]) => !(scope[k] || '').length);
  const [from, to] = simMonthRange(), po = simPO(), best = simMonths === 'best';
  // Best of average reads back 12 months for its longest average, or further for the best month
  const start = best ? Math.max(0, Math.min(from, to - 11)) : from, span = to - start + 1;
  const keyOf = level ? level[2] : it => it['Item Code'];
  // cmNet: consignment + Mattress net sales; nNet / nCogs: everything else, for its margin
  const blank = () => ({ units: 0, cost: 0, poQty: 0, poCost: 0, sUnits: 0, cogs: 0, cmNet: 0, nNet: 0, nCogs: 0 });
  const rows = {}, lines = {}, T = blank();
  const dropCM = simDropConsMat();
  consItemsFor(simCons).concat(SALES_ONLY_ITEMS).forEach(it => {
    // items with no category in the master (e.g. VAR23-2) are left out
    if(!(it['Category'] || '').trim() || !dashItemInScope(it, scope)) return;
    // consignment + Mattress: out of stock, orders and sales when dropped, but their
    // net sales still feed the Calculated COGS column
    const itemCM = CONS_ITEMS.has(it['Item Code']) || SIM_CONS_CODES.has(it['Item Code']) || it['Department Desc'] === 'Mattress', gone = dropCM && itemCM;
    const k = keyOf(it) || '', r = rows[k] || (rows[k] = Object.assign({ k, it }, blank()));
    if(!it._salesOnly && !gone){
      const soh = Math.max(0, Number(it['SOH']) || 0), p = po[it['Item Code']];
      r.units += soh; r.cost += soh * (Number(it['L-Cost (Aed)']) || 0);
      if(p){ r.poQty += p.qty; r.poCost += p.cost; }
    }
    // Plan U lines count in average COGS but not in average units (user, 2026-11-12;
    // before that they counted as 0 in both)
    const planU = dashPlan(it) === 'U';
    // Best of average works month by month on each row's department lines
    const lk = k + '\u0001' + (it['Department Desc'] || '');
    const ln = best ? (lines[lk] || (lines[lk] = { r, u: Array(span).fill(0), c: Array(span).fill(0), cn: Array(span).fill(0) })) : null;
    (SALES_VALUES[it['Item Code']] || []).forEach(s => {
      if(s[0] < start || s[0] > to) return;
      const i = s[0] - start;
      if(itemCM || s[2]){
        if(ln) ln.cn[i] += s[6]; else r.cmNet += s[6];
        if(dropCM) return;
      } else if(s[0] >= from){ r.nNet += s[6]; r.nCogs += s[4]; }
      const u = planU ? 0 : s[3];
      if(ln){ ln.u[i] += u; ln.c[i] += s[4]; }
      else { r.sUnits += u; r.cogs += s[4]; }
    });
  });
  if(best){
    // mean of the four averages and the best month (months before the data starts count as 0)
    const bestOf = a => (SIM_BEST_N.reduce((t, n) => t + a.slice(-n).reduce((x, y) => x + y, 0) / n, 0) + Math.max(0, ...a.slice(from - start))) / (SIM_BEST_N.length + 1);
    Object.values(lines).forEach(ln => { ln.r.sUnits += bestOf(ln.u); ln.r.cogs += bestOf(ln.c); ln.r.cmNet += bestOf(ln.cn); });
  }
  const n = best ? 1 : to - from + 1;   // Best of average is already a monthly figure
  const list = Object.values(rows).filter(r => r.units || r.poQty || r.sUnits || r.cogs || r.cmNet).sort((a, b) => b.cost - a.cost || String(a.k).localeCompare(String(b.k)));
  list.forEach(r => { r.sUnits *= simProRata; r.cogs *= simProRata; r.cmNet *= simProRata; for(const f in T) T[f] += r[f]; });
  // Calculated COGS for consignment + Mattress: their net sales x 25% x the non-consignment
  // margin -- the row's own, or the overall one when the row has nothing else; totals add up
  const mrg = x => x.nNet > 0 ? (x.nNet - x.nCogs) / x.nNet : null, allMrg = mrg(T) ?? 0;
  T.calc = 0;
  list.forEach(r => { r.mrgOwn = mrg(r) != null; r.mrg = mrg(r) ?? allMrg; r.calc = r.cmNet * 0.25 * r.mrg; T.calc += r.calc; });
  T.mrgOwn = true; T.mrg = T.cmNet ? T.calc / (T.cmNet * 0.25) : allMrg;
  return { level, list, T, from, to, n };
}
// The table and, beside it, the two charts for one block.
function simReportHtml(C){
  const T = C.T, n = C.n, L = C.level, label = L ? L[1] : 'Item';
  const months = v => v == null || !isFinite(v) ? '—' : v.toFixed(1);
  const ratio = (a, b) => b > 0 ? a / b : null;
  // more than a year of stock reads red, under 2 months amber
  const tone = v => v == null || !isFinite(v) ? '' : v > 12 ? ' bad' : v < 2 ? ' warn' : '';
  const bar = (p, cls) => '<td class="dash-band-share' + (cls === 'stock' ? ' band-split' : '') + '">' + (p == null ? '—' : '<span class="dash-band-bar ' + cls + '"><i style="width:' + Math.max(0, Math.min(100, p)).toFixed(1) + '%"></i></span><span class="dash-band-pct">' + p.toFixed(1) + '%</span>') + '</td>';
  const cells = r => {
    const aU = r.sUnits / n, aC = r.cogs / n, sq = ratio(r.units, aU), sv = ratio(r.cost, aC), pq = ratio(r.poQty, aU), pv = ratio(r.poCost, aC), cc = r.calc / n;
    return '<td>' + dashInt(r.units) + '</td><td>' + dashAed(r.cost) + '</td>' +
      '<td class="band-split">' + dashInt(r.poQty) + '</td><td>' + dashAed(r.poCost) + '</td>' +
      '<td class="band-split">' + dashInt(aU) + '</td><td>' + dashAed(aC) + '</td>' +
      '<td class="band-split"' + (cc ? ' data-tip="' + dashEsc('Consignment + Mattress net ' + dashInt(r.cmNet / n) + ' / month\n× 25% × ' + (r.mrg * 100).toFixed(1) + '% non-consignment margin' + (r === T ? ' (rows added up)' : r.mrgOwn ? '' : ' (overall, this row has no other sales)')) + '"' : '') + '>' + (cc ? dashAed(cc) : '–') + '</td>' +
      '<td class="band-split sim-m' + tone(sq) + '">' + months(sq) + '</td><td class="sim-m' + tone(sv) + '">' + months(sv) + '</td>' +
      '<td class="band-split sim-m">' + months(pq) + '</td><td class="sim-m">' + months(pv) + '</td>' +
      bar(dashPct(r.cost, T.cost), 'stock') + bar(dashPct(r.cogs, T.cogs), 'sold');
  };
  const name = r => !L ? r.k : L[0] === 'life' ? lifestyleLabel(r.k) : r.k || '(blank)';
  const rowName = r => !L ? '<b class="mono">' + dashEsc(r.k) + '</b> ' + dashEsc(r.it['Description'] || '') : '<b>' + dashEsc(name(r)) + '</b>';
  const table = '<div class="band-wrap"><table class="dash-table band-table sim-table" data-cols="simpim.main"><thead><tr class="band-grp"><th></th><th colspan="2">Stock</th><th colspan="2" class="band-split">On order</th><th colspan="2" class="band-split">Avg sales / month</th><th class="band-split" title="Consignment + Mattress">Cons + Mattress</th><th colspan="2" class="band-split">SIM (months)</th><th colspan="2" class="band-split">PIM (months)</th><th colspan="2" class="band-split">Contribution</th></tr>' +
    '<tr><th class="l">' + dashEsc(label) + '</th><th>Qty</th><th>Cost</th><th class="band-split">Qty</th><th>PO Cost</th><th class="band-split">Qty</th><th>COGS</th><th class="band-split" title="Net sales × 25% × non-consignment margin, a month">Calculated COGS</th><th class="band-split">Qty</th><th>Value</th><th class="band-split">Qty</th><th>Value</th><th class="band-split">% of stock</th><th>% of sales</th></tr></thead><tbody>' +
    C.list.map(r => '<tr><td class="l">' + rowName(r) + '</td>' + cells(r) + '</tr>').join('') + '<tr class="band-total"><td class="l"><b>Total</b></td>' + cells(T) + '</tr></tbody></table></div>';
  return { table };
}
/* The two graphs under the filters (user's brief, 26-Nov-2026): the same rows as one of
   the tables (simChartSet), every row, biggest stock first, in two panels:
     How Long Will Our Stock Last?   stock months (blue) + on-order months (gold) stacked,
        at cost against avg COGS a month, over the 2-12 month target band; total at the
        bar's end; status Low Cover (<2) / Within Target (2-12) / Excess Cover (>12)
     Are We Holding the Right Amount of Stock?   share of total stock (blue) and of total
        sales (purple) as two bars on one scale; difference = stock share - sales share in
        points: > +0.5 More Stock Than Sales, < -0.5 Sales Ahead of Stock, else Balanced
   Clicking a row (or hovering it) marks the same row in both panels (simChartSel). */
// The graphs' own grouping (user, 26-Nov-2026): Category / Department / Group / Sub Group / PUDA,
// always inside the top filters (the table keeps its own drill-down)
const SIM_CHART_LEVELS = [['cat', 'Category'], ['dept', 'Department'], ['group', 'Group'], ['sub', 'Sub Group'], ['puda', 'PUDA']];
let simChartSet = 'cat', simChartSel = null;
// Quantity / Value switch under Display Filter (27-Nov-2026): what the two graphs measure
let simBasis = 'value';
// the agreed department order (memory: department-order): category F, A, K, M, W, O, S, then department code
const simDeptRank = r => { const cat = salesCatOf(r.it['Catg Code'], r.k), ci = SALES_SCOPES.ALL.cats.indexOf(cat);
  return (ci < 0 ? 99 : ci) * 1000 + (Number((SALES_DEPTS.find(d => d[0] === r.it['Catg Code'] && d[3] === r.k) || [])[2]) || 999); };
const simDeptSort = list => list.slice().sort((a, b) => simDeptRank(a) - simDeptRank(b));
// The filters picked at the top, joined, for the graphs' heading (user, 26-Nov-2026):
// KAF/WOS, then Category ... CPC, vendor and range, each value as picked
function simFilterLine(sc){
  const vals = k => [].concat(sc[k] || []).filter(Boolean);
  const vend = c => canSeeVendorName() && VENDOR_CODE_TO_NAME[c] ? c + ' — ' + VENDOR_CODE_TO_NAME[c] : c;
  return [].concat(sc.grp ? [sc.grp] : [], vals('cat'), vals('dept'), vals('group'), vals('sub'), vals('puda'), vals('plan').map(p => 'CPC ' + p), vals('vendor').map(vend), vals('range')).join(' · ');
}
function simChartHtml(D, filters){
  const n = D.n, L = D.level;
  if(!D.list.length) return '';
  const nm = r => !L ? r.k + ' ' + (r.it['Description'] || '') : L[0] === 'life' ? lifestyleLabel(r.k) : r.k || '(blank)';
  // every row, biggest stock first (user, 26-Nov-2026: the old top-15 cut hid most Groups and Sub Groups)
  // By Department: the Sales Dashboard's order (user, 26-Nov-2026): category F, A, K, M, W, O, S,
  // then department code inside each; every other level: biggest stock first
  // Value: stock / orders at cost against average COGS; Quantity: units against average units sold
  const Q = simBasis === 'qty', stk = r => Q ? r.units : r.cost, ord = r => Q ? r.poQty : r.poCost, sold = r => Q ? r.sUnits : r.cogs;
  // Hierarchy (27-Nov-2026): below By Category, rows are grouped under brackets for every level
  // above them (By Group: Category bracket, then Department bracket). Categories and departments
  // keep the agreed order (F, A, K, M, W, O, S, then department code); groups and sub groups go
  // biggest stock first inside their parent, and so do the rows inside each bracket. A row's
  // parents come from its first item (a name used in two departments sits under the first).
  const depth = Math.max(0, SIM_CHART_LEVELS.findIndex(([k]) => k === simChartSet));
  const catCode = it => salesCatOf(it['Catg Code'], it['Department Desc']);
  const catRank = it => { const i = SALES_SCOPES.ALL.cats.indexOf(catCode(it)); return i < 0 ? 99 : i; };
  const PARENT = [
    { key: catCode, label: it => (SALES_DEPTS.find(d => d[0] === catCode(it)) || [])[1] || (catCode(it) === 'M' ? 'Mattress' : it['Category'] || catCode(it)), rank: catRank },
    { key: it => it['Department Desc'] || '', label: it => it['Department Desc'] || '(blank)', rank: it => Number(it['Department Code']) || 999 },
    { key: it => it['Group Desc'] || '', label: it => it['Group Desc'] || '(blank)' },
    { key: it => it['Sub Group Desc'] || '', label: it => it['Sub Group Desc'] || '(blank)' },
  ].slice(0, depth);
  const path = r => PARENT.map(P => P.key(r.it));
  const tot = {}; D.list.forEach(r => { const pth = path(r); pth.forEach((_, j) => { const k = pth.slice(0, j + 1).join('\u0001'); tot[k] = (tot[k] || 0) + stk(r); }); });
  const ordered = !depth ? D.list : D.list.slice().sort((a, b) => {
    const pa = path(a), pb = path(b);
    for(let j = 0; j < PARENT.length; j++){
      if(pa[j] === pb[j]) continue;
      const P = PARENT[j], d = P.rank ? P.rank(a.it) - P.rank(b.it) : tot[pb.slice(0, j + 1).join('\u0001')] - tot[pa.slice(0, j + 1).join('\u0001')];
      return d || String(pa[j]).localeCompare(String(pb[j]));
    }
    // the rows themselves: departments in department-code order, everything else biggest stock first
    return simChartSet === 'dept' ? simDeptRank(a) - simDeptRank(b) : stk(b) - stk(a);
  });
  const rows = ordered.map((r, i) => { const a = sold(r) / n;
    return { i, r, name: nm(r), sim: a > 0 ? stk(r) / a : null, pim: a > 0 ? ord(r) / a : null, s: dashPct(stk(r), stk(D.T)) || 0, c: dashPct(sold(r), sold(D.T)) || 0 }; });
  const top = Math.max(0, ...rows.map(x => x.sim == null ? 0 : x.sim + x.pim));
  const cMax = [12, 18, 24, 36, 48].find(v => v >= top) || 48, cStep = cMax > 24 ? 12 : 6;
  const sMax = [5, 10, 20, 25, 50, 75, 100].find(v => v >= Math.max(1, ...rows.map(x => Math.max(x.s, x.c))));
  const pc = (v, max) => (Math.min(100, Math.max(0, v / max * 100))).toFixed(2) + '%';
  const marks = (max, step) => { let h = ''; for(let v = 0; v <= max + 1e-9; v += step) h += '<i class="simv-gl" style="left:' + pc(v, max) + '"></i>'; return h; };
  const axis = (max, step, unit, cls = '') => { let h = ''; for(let v = 0; v <= max + 1e-9; v += step) h += '<span style="left:' + pc(v, max) + '">' + v + unit + '</span>'; return '<div class="simv-axis' + cls + '">' + h + '</div>'; };
  const m1 = v => v.toFixed(1);
  const pill = (cls, icon, t) => '<span class="simv-pill ' + cls + '"><i aria-hidden="true">' + icon + '</i>' + t + '</span>';
  const name = x => '<div class="simv-name" title="' + dashEsc(x.name) + '"><b>' + dashEsc(x.name) + '</b><small>' + (Q ? dashInt(x.r.units) + ' units · ' + dashInt(x.r.sUnits / n) + ' sold/mo' : dashCompact(x.r.cost) + ' stock · ' + dashCompact(x.r.cogs / n) + ' sales/mo') + '</small></div>';
  const row = (x, cells) => '<div class="simv-row' + (simChartSel === x.i ? ' sel' : '') + '" data-row="' + x.i + '">' + name(x) + cells + '</div>';
  // Graph 1
  const cover = x => {
    if(x.sim == null) return '<div class="simv-track">' + marks(cMax, cStep) + '<span class="simv-none">No sales in the period</span></div><div class="simv-val">—</div>';
    // the total is the sum of the two shown figures, so 4.5 + 6.6 reads 11.1, not 11.0
    const tot = Math.round(x.sim * 10) / 10 + Math.round(x.pim * 10) / 10, sv = Math.min(x.sim, cMax), p = Math.max(0, Math.min(x.pim, cMax - sv)), end = Math.min(tot, cMax);
    // no target band or status any more (user, 27-Nov-2026)
    const tip = x.name + '\nStock: ' + m1(x.sim) + (Q ? ' months (stock units ÷ avg units sold a month)\nOn order: ' + m1(x.pim) + ' months (open PO units ÷ avg units sold a month)' : ' months (stock at cost ÷ avg COGS a month)\nOn order: ' + m1(x.pim) + ' months (open POs at cost ÷ avg COGS a month)') + '\nTotal cover: ' + m1(tot) + ' months' + (tot > cMax ? '\n(bar cut at ' + cMax + ')' : '');
    return '<div class="simv-track" data-tip="' + dashEsc(tip) + '">' + marks(cMax, cStep) +
      (sv > 0 ? '<b class="simv-seg stock" style="width:' + pc(sv, cMax) + '"></b>' : '') +
      (p > 0 ? '<b class="simv-seg order" style="left:' + pc(sv, cMax) + ';width:' + pc(p, cMax) + '"></b>' : '') +
      '<em class="simv-tot' + (end / cMax > 0.82 ? ' in' : '') + '" style="left:' + pc(end, cMax) + '">' + m1(tot) + (tot > cMax ? ' ▸' : '') + '</em></div>' +
      '<div class="simv-val"><span class="simv-k stock"></span>' + m1(x.sim) + ' <span class="simv-k order"></span>' + m1(x.pim) + '</div>';
  };
  // Graph 2
  const share = x => {
    // from the shown (1-decimal) shares, so 42.5% − 31.3% reads +11.2, never +11.1
    const sr = Math.round(x.s * 10) / 10, cr = Math.round(x.c * 10) / 10, d = Math.round((sr - cr) * 10) / 10;
    const st = d > 0.5 ? ['high', '▲', 'Stock Share Higher', 'Review excess'] : d < -0.5 ? ['low', '▼', 'Sales Share Higher', 'Review replenishment'] : ['bal', '=', 'Balanced', ''];
    const tip = x.name + '\nShare of total stock' + (Q ? ' units' : '') + ': ' + sr.toFixed(1) + '%\nShare of total ' + (Q ? 'units sold' : 'sales') + ': ' + cr.toFixed(1) + '%\nDifference: ' + sr.toFixed(1) + ' − ' + cr.toFixed(1) + ' = ' + (d > 0 ? '+' : '') + d.toFixed(1) + ' points · ' + st[2] + (st[3] ? ' (' + st[3].toLowerCase() + ')' : '');
    return '<div class="simv-track simv-pair" data-tip="' + dashEsc(tip) + '">' + marks(sMax, sMax / 5) +
      '<b class="simv-bar stock" style="width:' + pc(x.s, sMax) + '"><em>' + sr.toFixed(1) + '%</em></b>' +
      '<b class="simv-bar sold" style="width:' + pc(x.c, sMax) + '"><em>' + cr.toFixed(1) + '%</em></b></div>' +
      '<div class="simv-val simv-diff ' + st[0] + '">' + (d > 0 ? '+' : d < 0 ? '−' : '') + Math.abs(d).toFixed(1) + ' pts</div>' +
      '<div class="simv-st">' + pill(st[0], st[1], st[2]) + (st[3] ? '<small class="simv-hint">' + st[3] + '</small>' : '') + '</div>';
  };
  const which = 'all ' + D.list.length + (depth ? ', grouped by ' + SIM_CHART_LEVELS.slice(0, depth).map(([, l]) => l.toLowerCase()).join(' and ') : ', biggest stock first');
  // the brackets: one column per parent level, outermost (Category) on the left; each bracket spans
  // the run of rows sharing that parent
  const W = 26, brackets = () => { let h = '';
    PARENT.forEach((P, j) => { let start = 0;
      rows.forEach((x, i) => {
        const k = path(x.r).slice(0, j + 1).join('\u0001'), last = i === rows.length - 1 || path(rows[i + 1].r).slice(0, j + 1).join('\u0001') !== k;
        if(!last) return;
        const lbl = P.label(rows[start].r.it);
        h += '<div class="simv-br lv' + j + '" style="grid-column:' + (j + 1) + ';grid-row:' + (start + 1) + ' / ' + (i + 2) + '" title="' + dashEsc(SIM_CHART_LEVELS[j][1] + ': ' + lbl) + '"><span>' + dashEsc(lbl) + '</span></div>';
        start = i + 1; }); });
    return h; };
  const bodyOf = cells => !depth ? rows.map(x => row(x, cells(x))).join('')
    : '<div class="simv-body" style="grid-template-columns:repeat(' + depth + ',' + W + 'px) minmax(0,1fr)">' + brackets() +
      rows.map((x, i) => row(x, cells(x)).replace('<div class="simv-row', '<div style="grid-column:' + (depth + 1) + ';grid-row:' + (i + 1) + '" class="simv-row')).join('') + '</div>';
  const seg = (k, l) => '<button type="button" data-set="' + k + '"' + (simChartSet === k ? ' class="on"' : '') + '>By ' + dashEsc(l) + '</button>';
  const key = (cls, t) => '<span><i class="simv-key ' + cls + '"></i>' + dashEsc(t) + '</span>';
  // the heading block (title, legend, axis) stays in view while the rows scroll, inside its own graph only
  const panel = (title, sub, legend, ax, colHead, body, cls) => '<div class="simv-panel' + (cls ? ' ' + cls : '') + '"><div class="simv-phead"><h4>' + title + '</h4><p class="simv-sub">' + sub + '</p><div class="simv-legend">' + legend + '</div>' +
    '<div class="simv-row simv-headrow"' + (depth ? ' style="margin-left:' + depth * W + 'px"' : '') + '><div class="simv-ch">' + dashEsc((SIM_CHART_LEVELS.find(([k]) => k === simChartSet) || SIM_CHART_LEVELS[0])[1]) + '</div><div class="simv-axcell">' + ax + '</div>' + colHead.map(h => '<div class="simv-ch">' + h + '</div>').join('') + '</div></div>' + body + '</div>';
  // one header line: level switch on the left, title in the middle, hint on the right
  return '<section class="dash-card wide simv-card"><div class="simv-top"><div class="dash-seg">' + SIM_CHART_LEVELS.map(([k, l]) => seg(k, l)).join('') + '</div>' +
    '<h3>Stock cover and balance' + (filters ? ' <b class="simv-filters">· ' + dashEsc(filters) + '</b>' : '') + '</h3>' +
    '<span class="simv-hint">' + dashEsc(which) + ' · inside the filters above · click a row to mark it in both · hover for the figures</span></div>' +
    '<div class="simv-panels">' +
      panel('How Long Will Our Stock Last?', Q ? 'Months of cover: stock and open order units ÷ average units sold a month.' : 'Months of cover: stock and open orders at cost ÷ average monthly COGS.',
        key('stock', 'Stock in hand') + key('order', 'On order (open POs)'), axis(cMax, cStep, ' mo'), ['Stock · On order'],
        bodyOf(cover), 'simv-nost') +
      panel('Are We Holding the Right Amount of Stock?', Q ? 'Each row’s share of total stock units against its share of total units sold. Difference = stock share − sales share.' : 'Each row’s share of total stock against its share of total sales. Difference = stock share − sales share.',
        key('stock', 'Share of stock') + key('sold', 'Share of sales'), axis(sMax, sMax / 5, '%', ' share'), ['Difference', 'Status'],
        bodyOf(share)) +
    '</div></section>';
}
function renderSimPim(){
  const root = document.getElementById('simRoot');
  if(!root || !salesReady(root, renderSimPim)) return;
  if(!simScope){
    let s = null;
    try { s = JSON.parse(localStorage.getItem(simScopeKey()) || 'null'); } catch(e){}
    simScope = { ...DASH_SCOPE_DEFAULTS, ...(s || {}) };
  }
  // the table starts at the graphs' level (user, 26-Nov-2026: clicking By Department changes the
  // table too) and drills on from there; By Category is the full drill as before
  const C = simCompute({ ...simScope, event: '', life: '', pp: '' }, SIM_LEVELS.slice(Math.max(0, SIM_LEVELS.findIndex(([k]) => k === simChartSet)))), L = C.level;
  if(L && L[0] === 'dept') C.list = simDeptSort(C.list);
  const R = simReportHtml(C);
  const per = dashMonthLabel(C.from) + (C.from === C.to ? '' : ' – ' + dashMonthLabel(C.to));
  const avgOpts = [3, 6, 9, 12].map(m => [m, m + ' months']).concat([['best', 'Best of average']]);
  const note = (simMonths === 'best' ? 'Mean of the 3, 6, 9 and 12 month averages and the best month (' + per + '), per department'
    : 'Average over ' + per) + ' · complete months only' + (simProRata !== 1 ? ' · pro-rata ×' + simProRata : '') + ' · Plan U lines count in COGS, not in Qty';
  const vs = [].concat(simScope.vendor || []).filter(Boolean);
  const vName = vs.length > 1 ? vs.length + ' vendors · ' : vs.length && canSeeVendorName() && VENDOR_CODE_TO_NAME[vs[0]] ? vs[0] + ' — ' + VENDOR_CODE_TO_NAME[vs[0]] + ' · ' : vs.length ? vs[0] + ' · ' : '';
  const card = '<section class="dash-card wide tone-pos dash-bands"><h3>' + dashEsc(vName) + 'By ' + dashEsc(L ? L[1] : 'Item') + ' <span>SIM = stock ÷ avg monthly sales · PIM = on order ÷ avg monthly sales, in months</span></h3>' +
    '<div class="band-period"><label>Avg sales<select id="simAvgSel">' + avgOpts.map(([v, l]) => '<option value="' + v + '"' + (v === simMonths ? ' selected' : '') + '>' + l + '</option>').join('') + '</select></label>' +
      '<label title="Scales the average: 1 = as is, 0.9 = 10% down, 1.1 = 10% up">Pro-rata<input type="number" id="simProRata" class="sim-prorata" min="0.1" max="5" step="0.05" value="' + simProRata + '"></label>' +
      '<span class="band-period-note">' + dashEsc(note) + '</span></div>' +
    (C.list.length ? R.table : '<p class="dash-empty">Nothing matches these filters.</p>') + '</section>';
  // the graphs group by their own level; the key is renamed so a filter on that same level
  // (say one Department picked) narrows the rows instead of turning the grouping off
  const lvl = SIM_LEVELS.find(([k]) => k === simChartSet) || SIM_LEVELS[0];
  const CG = simCompute({ ...simScope, event: '', life: '', pp: '' }, [['chart_' + lvl[0], lvl[1], lvl[2]]]);
  root.innerHTML =
    '<div class="dash-sticky">' +
    dashHead('SIM PIM Summary', 'Stock and orders in months of sales. The table shows the next level inside what you pick',
      '<button type="button" class="dash-btn ghost" id="simHeaderToggle">' + (simHeaderCollapsed ? 'Expand &#9662;' : 'Collapse &#9652;') + '</button>') +
    (simHeaderCollapsed ? '' : dashScopeBar({ ...simScope, event: '', life: '', pp: '' }, simVendorAmbiguous, { headless: true, listPrefix: 'sim', vendorBox: true, multi: true, noAttr: true, subGroup: true,
      grpExtra: '<div class="dash-seg sim-basis" id="simBasisSeg" role="group" aria-label="Quantity or value">' + [['qty', 'Quantity', 'Graphs in units'], ['value', 'Value', 'Graphs at cost and COGS']].map(([v, l, t]) => '<button type="button" data-b="' + v + '" title="' + t + '" class="' + (simBasis === v ? 'on' : '') + '">' + l + '</button>').join('') + '</div>' + consSelect('simConsSel', simCons, 'Consignment + Mattress', 'Out (default): consignment items and the Mattress department are left out of stock, orders and sales. All: both count.') })) +
    '</div>' +
    '<div class="sim-stack">' + accTag('simpim.chart', simChartHtml(CG, simFilterLine(simScope))) + accTag('simpim.main', card) + '</div>';
  accDropCols(root);   // Page Access columns
  if(!root.dataset.tips){ root.dataset.tips = '1'; salesWireTips(root); }
  if(!simHeaderCollapsed) dashWireScopeBar(root, renderSimPim, SIM_SLOT);   // the top filters (none to wire when collapsed)
  root.querySelector('#simHeaderToggle').addEventListener('click', () => { simHeaderCollapsed = !simHeaderCollapsed; renderSimPim(); });
  root.querySelectorAll('.simv-card [data-set]').forEach(b => b.addEventListener('click', () => { simChartSet = b.dataset.set; simChartSel = null; renderSimPim(); }));
  // a row clicked (or hovered) in one graph is marked in the other too
  const simRows = root.querySelectorAll('.simv-row[data-row]'), mark = (cls, i) => simRows.forEach(r => r.classList.toggle(cls, r.dataset.row === i));
  simRows.forEach(r => {
    r.addEventListener('click', () => { simChartSel = simChartSel === +r.dataset.row ? null : +r.dataset.row; mark('sel', simChartSel == null ? '' : String(simChartSel)); root.querySelector('.simv-panels').classList.toggle('has-sel', simChartSel != null); });
    r.addEventListener('mouseenter', () => mark('hov', r.dataset.row)); r.addEventListener('mouseleave', () => mark('hov', ''));
  });
  const sp = root.querySelector('.simv-panels'); if(sp) sp.classList.toggle('has-sel', simChartSel != null);
  root.querySelectorAll('#simBasisSeg button').forEach(b => b.addEventListener('click', () => { simBasis = b.dataset.b; renderSimPim(); }));
  // graph headings stick just under the page's frozen header, whatever its height
  // ...and the bracket names stick just under the graph headings, so they travel down a long bracket
  // the two graphs line up (user, 27-Nov-2026): each row as tall as the taller of the pair, and the
  // heading blocks the same height (the spare room goes above the axis line)
  const simAlign = () => {
    const heads = [...root.querySelectorAll('.simv-phead')], rws = [...root.querySelectorAll('.simv-row[data-row]')];
    heads.concat(rws).forEach(e => { e.style.minHeight = ''; });
    const hh = Math.max(0, ...heads.map(e => e.getBoundingClientRect().height)); heads.forEach(e => { e.style.minHeight = hh + 'px'; });
    const tall = {}; rws.forEach(r => { tall[r.dataset.row] = Math.max(tall[r.dataset.row] || 0, r.getBoundingClientRect().height); });
    rws.forEach(r => { r.style.minHeight = tall[r.dataset.row] + 'px'; });
  };
  const simStickTop = () => { simAlign(); const st = root.querySelector('.dash-sticky'), top = st ? st.getBoundingClientRect().height + 56 : 56;
    const ph = Math.max(0, ...[...root.querySelectorAll('.simv-phead')].map(h => h.getBoundingClientRect().height));
    root.style.setProperty('--simv-top', top + 'px'); root.style.setProperty('--simv-lbl-top', (top + ph + 6) + 'px'); };
  simStickTop();
  // the first draw can happen before the page is on screen (heights read 0) or before the fonts
  // load: measure again whenever the graphs change size, e.g. when they first appear
  if(document.fonts && document.fonts.ready) document.fonts.ready.then(simStickTop);
  const simPanels = root.querySelector('.simv-panels');
  if(root._simRO) root._simRO.disconnect();
  if(simPanels && window.ResizeObserver){ let last = ''; root._simRO = new ResizeObserver(([e]) => { const k = Math.round(e.contentRect.width) + 'x' + Math.round(e.contentRect.height); if(k !== last){ last = k; simStickTop(); } }); root._simRO.observe(simPanels); }
  if(!root.dataset.simStick){ root.dataset.simStick = '1'; window.addEventListener('resize', simStickTop); }
  const cm = root.querySelector('#simConsSel');
  if(cm) cm.addEventListener('change', () => { simCons = cm.value; renderSimPim(); });
  root.querySelector('#simAvgSel').addEventListener('change', e => { simMonths = e.target.value === 'best' ? 'best' : Number(e.target.value); renderSimPim(); });
  const pr = root.querySelector('#simProRata');
  const commitPr = () => { const v = Number(pr.value), next = v > 0 ? Math.round(v * 1000) / 1000 : 1; if(next !== simProRata){ simProRata = next; renderSimPim(); } else pr.value = simProRata; };
  pr.addEventListener('change', commitPr);
  liveTyping(pr, commitPr, v => Number(v) > 0);
  pr.addEventListener('keydown', e => { if(e.key === 'Enter'){ e.preventDefault(); commitPr(); } });
}
/* ---------- Option Count (its own page, #options) ----------
   From the buyers' "PUDA Sim Pim" sheet (Book1 (2).xlsx) and its walkthrough, 2026-11-13.
   Per item (stock list only):
     Avg       the All Products AVG over 13 months; CPC N: on-order qty x 30%
               (poQtyAvgRate), as everywhere else
     3M Avg    units sold a month over the last 3 complete months
     Option    CPC N: 0 (no stock option). U counts like any other (user,
               2026-11-16). Else 1 when SOH is at least
               round(60% of Avg), 0 when it's below -- it would sell out in under
               ~18 days. SOH 0 is never an option.
   Rolled up by the filters' hierarchy (Category > Department > Group > Sub Group >
   PUDA > items), every figure a plain sum. SIM@3M = SOH / 3M Avg, SIM = SOH / Avg,
   PIM = on order / Avg, all to 1 decimal.
   Orders: every open PO line counts as 1 option. Upcoming = by logistics status
   (GRN Pending, At Port, In Transit, Released); Future = Pending lines by Fnl ETA
   month: Old-PO (before this month), this month and the next 5, then Later.
   Benchmark options (Option CDGSP) aren't in yet: Need, Cont %, priority and
   "Bal option to arrange" show once they are. */
let optScope = null, optVendorAmbiguous = null, optHeaderCollapsed = DASH_PHONE;
let optCons = 'out';   // Consignment switch under Display Filter: 'out' (default) or 'all' (consItemsFor in app.js)
const optScopeKey = () => 'optScope:' + (CURRENT_EMPLOYEE_ID || 'anon');
const OPT_SLOT = {
  get: () => optScope, set: s => { optScope = s; try { localStorage.setItem(optScopeKey(), JSON.stringify(s)); } catch(e){} },
  getAmb: () => optVendorAmbiguous, setAmb: a => { optVendorAmbiguous = a; },
};
const OPT_LEVELS = SIM_LEVELS.filter(([k]) => k !== 'plan');   // Category ... PUDA, as in the sheet
const OPT_UPCOMING = PO_UPCOMING;   // app.js, shared with All Products' PO columns
const OPT_MIN_SHARE = 0.6;   // an option needs SOH of at least 60% of a month's sales
const optAvg = it => dashPlan(it) === 'N'
  ? excelRound((Number(it['PO-Qty']) || 0) * poQtyAvgRate(Number(it['PO-Qty']) || 0))
  : avgFnl(it, AVG_ANCHOR, 13);
const optIsOption = (it, soh, avg) => {
  const p = dashPlan(it);
  return p !== 'N' && soh > 0 && soh >= excelRound(avg * OPT_MIN_SHARE) ? 1 : 0;
};
// Option CDGSP (user, 8-Dec-2026): the 2XL-CDGSP sheet in the OneDrive folder, built into js/cdgsp.js by
// the import (was the admin's upload). It decides the table: an item whose PUDA isn't in it is left out,
// and a PUDA in it with no item gets its own row with Need "Not AVBL". Matched on PUDA Code, else on
// PUDA Desc without the category letter. Benchmark null (the sheet's "WOS"): in CDGSP, no benchmark.
// No cdgsp.js (local copy without it): every item shows, no benchmarks.
let optBench = null;
const optBenchName = s => String(s || '').trim().replace(/^[a-z]\.\s*/i, '').replace(/\s+/g, ' ').toLowerCase();
function optLoadBench(){
  optBench = { code: new Map(), name: new Map(), rows: typeof CDGSP === 'undefined' ? [] : CDGSP };
  optBench.rows.forEach(r => { if(!optBench.code.has(r[8])) optBench.code.set(r[8], r); const n = optBenchName(r[9]); if(n && !optBench.name.has(n)) optBench.name.set(n, r); });
}
const optCdOf = it => { const c = String(it['PUDA Code'] || '').trim();
  return optBench.code.get(c) || optBench.name.get(optBenchName(it['PUDA Desc'])); };
// a CDGSP PUDA with no item, as an item-like row so the filters, levels and brackets work on it
const optCdItem = r => ({ 'Catg Code': r[0], 'Category': r[1], 'Department Code': r[2], 'Department Desc': r[3], 'Group Code': r[4], 'Group Desc': r[5],
  'Sub Group Code': r[6], 'Sub Group Desc': r[7], 'PUDA Code': r[8], 'PUDA Desc': r[9], 'Item Code': '' });
// Future buckets: Old-PO, this month and the next 5, Later
const optMonths = poFutureMonths;   // app.js
// By Category / Department / Group / Sub Group / PUDA (30-Nov-2026, as on SIM PIM): the table
// starts at that level and the filters drill on from there; By Category is the full drill
let optTableSet = 'cat';
// Need sort: 1 smallest first (most short), -1 biggest first, null = biggest SOH first; rows with no benchmark stay last
let optSort = null;
function optCompute(scope, levels = OPT_LEVELS){
  const level = levels.find(([k]) => !(scope[k] || '').length);
  const keyOf = level ? level[2] : it => it['Item Code'];
  const done = SALES_AS_OF >= dashMonthEnd(SALES_LAST_MONTH) ? SALES_LAST_MONTH : SALES_LAST_MONTH - 1, from3 = done - 2;
  const M = optMonths(), nF = M.list.length + 2;   // Old-PO + months + Later
  const blank = () => ({ items: 0, soh: 0, po: 0, avg: 0, opt: 0, avg3: 0, optB: 0, bp: new Map(), upO: [0, 0, 0, 0], upQ: [0, 0, 0, 0], fuO: Array(nF).fill(0), fuQ: Array(nF).fill(0) });
  const rows = {}, T = blank(), inScope = new Map(), useCd = optBench.rows.length > 0, hit = new Set();
  consItemsFor(optCons).forEach(it => {
    if(!(it['Category'] || '').trim()) return;
    const cd = useCd ? optCdOf(it) : null;
    if(useCd && !cd) return;   // not in CDGSP: left out
    if(cd) hit.add(cd);
    if(!dashItemInScope(it, scope)) return;
    const k = keyOf(it) || '', r = rows[k] || (rows[k] = Object.assign({ k, it }, blank()));
    inScope.set(it['Item Code'], r);
    const soh = Math.max(0, Number(it['SOH']) || 0), avg = optAvg(it);
    let u3 = 0;
    (SALES_VALUES[it['Item Code']] || []).forEach(s => { if(s[0] >= from3 && s[0] <= done) u3 += s[3]; });
    const o = optIsOption(it, soh, avg), b = cd ? cd[10] : null;
    r.items++; r.soh += soh; r.avg += avg; r.avg3 += u3 / 3; r.opt += o;
    // benchmark: once per PUDA; Need and Cont % only count options in PUDAs that have one
    if(b != null){ const pk = it['PUDA Code'] || it['PUDA Desc']; r.bp.set(pk, b); T.bp.set(pk, b); r.optB += o; T.optB += o; }
  });
  PO_LINES.forEach(l => {
    const r = inScope.get(l[1]);
    if(!r || poCancelled(l[0])) return;
    r.po += l[3];
    const st = (PO_SHIP[l[0]] || [])[2] || 'Pending', u = OPT_UPCOMING.indexOf(st);
    if(u >= 0){ r.upO[u]++; r.upQ[u] += l[3]; return; }
    if(st !== 'Pending') return;   // Hold and the like sit in neither block
    const mk = String(l[4] || '').slice(0, 7), i = !mk || mk < M.first ? 0 : M.list.findIndex(x => x.k === mk) + 1 || nF - 1;
    r.fuO[i]++; r.fuQ[i] += l[3];
  });
  // CDGSP PUDAs no item matched: a row each at their level (merged into a row that has items, they add nothing)
  if(level) optBench.rows.forEach(cr => { if(hit.has(cr)) return;
    const it = optCdItem(cr);
    if(!dashItemInScope(it, scope)) return;
    const k = keyOf(it) || '', r = rows[k] || (rows[k] = Object.assign({ k, it }, blank()));
    if(cr[10] != null) (r.naB || (r.naB = new Map())).set(cr[8], cr[10]);
  });
  const list = Object.values(rows).filter(r => r.soh || r.po || r.avg || r.opt || !r.items).sort((a, b) => b.soh - a.soh || String(a.k).localeCompare(String(b.k)));
  list.forEach(r => { ['items', 'soh', 'po', 'avg', 'opt', 'avg3'].forEach(f => { T[f] += r[f]; });
    ['upO', 'upQ', 'fuO', 'fuQ'].forEach(f => r[f].forEach((v, i) => { T[f][i] += v; })); });
  // item rows share their PUDA's benchmark, so only the total carries it there
  [...(level ? list : []), T].forEach(r => { r.bench = r.bp.size ? [...r.bp.values()].reduce((a, b) => a + b, 0) : null; });
  // a row made only of unmatched CDGSP PUDAs: Need "Not AVBL", its benchmark still shown
  list.forEach(r => { if(!r.items){ r.na = true; r.bench = r.naB ? [...r.naB.values()].reduce((a, b) => a + b, 0) : null; } });
  return { level, list, T, M, from3, done };
}
function optTableHtml(C){
  const L = C.level, T = C.T, fut = ['Old-PO', ...C.M.list.map(x => x.label), 'Later'];
  const cover = (a, b) => b > 0 ? (Math.round(a / b * 10) / 10).toFixed(1) : '—';
  const n0 = v => v ? dashInt(v) : '<span class="opt-zero">0</span>';
  const name = r => !L ? '<b class="mono">' + dashEsc(r.k) + '</b> ' + dashEsc(r.it['Description'] || '') : '<b>' + dashEsc(L[0] === 'life' ? lifestyleLabel(r.k) : r.k || '(blank)') + '</b>';
  // Need = options − benchmark (Cont % removed, user 1-Dec-2026); Bal Options 2 arrange (was Bal to arrange) as the sheet's
  // W column: upcoming options cover the shortfall -> Up-Come, else Ok if they leave it positive,
  // else what is still short
  const has = r => r.bench != null;
  // headed Over / short (21-Dec-2026; was Need, which read as "1,171 needed" when it was 1,171 too many)
  const overText = n => (n > 0 ? '+' : n < 0 ? '−' : '') + dashInt(Math.abs(n)), overTip = n => n > 0 ? dashInt(n) + ' more options than the benchmark' : n < 0 ? dashInt(-n) + ' options short of the benchmark' : 'Exactly the benchmark';
  // whole columns tinted, not just the headers (user, 1-Dec-2026)
  const bmCells = r => r.na ? '<td class="opt-bh' + (has(r) ? '' : ' opt-bm') + '">' + (has(r) ? dashInt(r.bench) : '—') + '</td><td class="opt-nd opt-na">Not AVBL</td>' : !has(r) ? '<td class="opt-bm opt-bh">—</td><td class="opt-bm opt-nd">—</td>' :
    '<td class="opt-bh">' + dashInt(r.bench) + '</td><td class="opt-nd ' + (r.optB < r.bench ? 'bad' : 'good') + '" title="' + overTip(r.optB - r.bench) + '">' + overText(r.optB - r.bench) + '</td>';
  const balCell = r => {
    if(r.na || !has(r)) return '<td class="opt-bm opt-bal">—</td>';
    const need = r.optB - r.bench, up = r.upO.reduce((a, b) => a + b, 0);
    return need < 0 && up >= -need ? '<td class="opt-bal">Up-Come</td>' : up + need > 0 ? '<td class="opt-bal">Ok</td>' : '<td class="opt-bal bad">' + dashInt(up + need) + '</td>';
  };
  const cells = r => '<td>' + dashInt(r.items) + '</td><td>' + dashInt(r.soh) + '</td><td>' + dashInt(r.po) + '</td><td>' + dashInt(r.avg) + '</td><td>' + dashInt(r.avg3) + '</td>' +
    '<td class="band-split opt-num opt-av">' + dashInt(r.opt) + '</td>' + bmCells(r) +
    '<td class="band-split">' + cover(r.soh, r.avg3) + '</td><td>' + cover(r.soh, r.avg) + '</td><td>' + cover(r.po, r.avg) + '</td>' + balCell(r) +
    [[r.upO, 'opt-up'], [r.fuO, 'opt-fu'], [r.upQ, 'opt-up'], [r.fuQ, 'opt-fu']].map(([a, tone]) =>
      a.map((v, i) => '<td class="' + (i ? '' : 'band-split ') + tone + '">' + n0(v) + '</td>').join('')).join('');
  const th = (t, tip, cls) => '<th' + (cls ? ' class="' + cls + '"' : '') + (tip ? ' title="' + dashEsc(tip) + '"' : '') + '>' + t + '</th>';
  // upcoming blocks light green, future blocks light gold (user, 30-Nov-2026)
  const heads = (list, tone) => list.map((t, i) => th(t, '', (i ? '' : 'band-split ') + tone)).join('');
  const needTh = '<th class="po-sortable opt-nd' + (optSort ? ' sorted' : '') + '" data-k="need" title="Available options − benchmark, only PUDAs with a benchmark.\n+ = more than the benchmark, − = still short of it.\nClick to sort (again to reverse, a third time to clear)">Over / short' +
    (optSort ? ' <span class="po-sort-ind">' + (optSort === 1 ? '&#9650;' : '&#9660;') + '</span>' : '') + '</th>';
  // Hierarchy brackets (user, 8-Dec-2026, as on the SIM PIM graphs): below By Category every row sits under a
  // bracket per level above it, Category outermost. Categories F, A, K, M, W, O, S, departments by code, the
  // other levels biggest SOH first; inside a bracket the rows keep their own order (SOH, or the Need sort).
  const depth = L ? Math.max(0, OPT_LEVELS.findIndex(([k]) => k === L[0])) : OPT_LEVELS.length;
  const catCode = it => salesCatOf(it['Catg Code'], it['Department Desc']);
  const PARENT = [
    { key: catCode, label: it => (SALES_DEPTS.find(d => d[0] === catCode(it)) || [])[1] || (catCode(it) === 'M' ? 'Mattress' : it['Category'] || catCode(it)), rank: it => { const i = SALES_SCOPES.ALL.cats.indexOf(catCode(it)); return i < 0 ? 99 : i; } },
    { key: it => it['Department Desc'] || '', label: it => it['Department Desc'] || '(blank)', rank: it => Number(it['Department Code']) || 999 },
    { key: it => it['Group Desc'] || '', label: it => it['Group Desc'] || '(blank)' },
    { key: it => it['Sub Group Desc'] || '', label: it => it['Sub Group Desc'] || '(blank)' },
    { key: it => it['PUDA Desc'] || '', label: it => it['PUDA Desc'] || '(blank)' },
  ].slice(0, depth);
  const path = r => PARENT.map(P => P.key(r.it)), pk = (r, j) => path(r).slice(0, j + 1).join('\u0001');
  const tot = {}; C.list.forEach(r => PARENT.forEach((_, j) => { tot[pk(r, j)] = (tot[pk(r, j)] || 0) + r.soh; }));
  const pos = new Map(C.list.map((r, i) => [r, i]));
  const list = !depth ? C.list : C.list.slice().sort((a, b) => {
    const pa = path(a), pb = path(b);
    for(let j = 0; j < PARENT.length; j++){
      if(pa[j] === pb[j]) continue;
      const d = PARENT[j].rank ? PARENT[j].rank(a.it) - PARENT[j].rank(b.it) : tot[pk(b, j)] - tot[pk(a, j)];
      return d || String(pa[j]).localeCompare(String(pb[j]));
    }
    return !optSort && L && L[0] === 'dept' ? simDeptRank(a) - simDeptRank(b) : pos.get(a) - pos.get(b);
  });
  const run = (i, j) => { let n = 1; while(i + n < list.length && pk(list[i + n], j) === pk(list[i], j)) n++; return n; };
  const brCells = i => PARENT.map((P, j) => i && pk(list[i - 1], j) === pk(list[i], j) ? '' :
    '<td class="acc-x opt-br lv' + j + '" rowspan="' + run(i, j) + '" style="left:' + j * 26 + 'px" title="' + dashEsc(OPT_LEVELS[j][1] + ': ' + P.label(list[i].it)) + '"><div><span>' + dashEsc(P.label(list[i].it)) + '</span></div></td>').join('');
  const brHead = depth ? '<th class="acc-x opt-br-h" colspan="' + depth + '"></th>' : '';
  const nameLeft = depth ? ' style="left:' + depth * 26 + 'px"' : '';
  return '<div class="band-wrap opt-wrap"><table class="dash-table band-table opt-table' + (depth ? ' opt-tree' : '') + '" data-cols="options.table"><thead>' +
    '<tr class="band-grp">' + brHead + '<th></th><th colspan="5">Stock &amp; sales</th><th colspan="3" class="band-split">Options</th><th colspan="4" class="band-split">Cover (months)</th>' +
      '<th colspan="4" class="band-split opt-up">Upcoming order options</th><th colspan="' + fut.length + '" class="band-split opt-fu">Future order options (Pending, by ETA)</th>' +
      '<th colspan="4" class="band-split opt-up">Upcoming order qty</th><th colspan="' + fut.length + '" class="band-split opt-fu">Future order qty (Pending, by ETA)</th></tr>' +
    '<tr>' + brHead + '<th class="l"' + nameLeft + '>' + dashEsc(L ? L[1] : 'Item') + '</th>' + th('Items') + th('SOH') + th('On order', 'Open PO qty, cancelled POs left out') + th('Avg sold', 'All Products AVG (13 months); CPC N: on-order qty × 30%') + th('3M Avg', 'Units a month, last 3 complete months') +
      th('Avbl options', 'Items with SOH at least 60% of their Avg; CPC N never counts', 'band-split opt-av') + th('Bench&shy;mark', 'Benchmark options per PUDA (2XL-CDGSP sheet, OneDrive); summed for the levels above', 'opt-bh') + needTh +
      th('SIM@3M', 'SOH ÷ 3M Avg', 'band-split') + th('SIM', 'SOH ÷ Avg sold') + th('PIM', 'On order ÷ Avg sold') + '<th data-k="baltoarrange" class="opt-bal" title="Options still to find locally, after upcoming orders">Bal Options 2 arrange</th>' +
      heads(OPT_UPCOMING, 'opt-up') + heads(fut, 'opt-fu') + heads(OPT_UPCOMING, 'opt-up') + heads(fut, 'opt-fu') + '</tr></thead><tbody>' +
    list.map((r, i) => '<tr>' + brCells(i) + '<td class="l"' + nameLeft + '>' + name(r) + '</td>' + cells(r) + '</tr>').join('') +
    '<tr class="band-total">' + (depth ? '<td class="acc-x opt-br-t" colspan="' + depth + '"></td>' : '') + '<td class="l"' + nameLeft + '><b>Total</b></td>' + cells(T) + '</tr></tbody></table></div>';
}
function renderOptions(){
  const root = document.getElementById('optRoot');
  if(!root || !salesReady(root, renderOptions)) return;
  if(!optScope){
    let s = null;
    try { s = JSON.parse(localStorage.getItem(optScopeKey()) || 'null'); } catch(e){}
    optScope = { ...DASH_SCOPE_DEFAULTS, ...(s || {}) };
  }
  if(!optBench) optLoadBench();
  const C = optCompute(optScope, OPT_LEVELS.slice(Math.max(0, OPT_LEVELS.findIndex(([k]) => k === optTableSet)))), L = C.level;
  if(optSort){ const need = r => r.na || r.bench == null ? null : r.optB - r.bench;
    C.list.sort((a, b) => (need(a) == null) - (need(b) == null) || optSort * (need(a) - need(b))); }
  const vs = [].concat(optScope.vendor || []).filter(Boolean);
  const vName = vs.length > 1 ? vs.length + ' vendors · ' : vs.length && canSeeVendorName() && VENDOR_CODE_TO_NAME[vs[0]] ? vs[0] + ' — ' + VENDOR_CODE_TO_NAME[vs[0]] + ' · ' : vs.length ? vs[0] + ' · ' : '';
  const per = dashMonthLabel(C.from3) + ' – ' + dashMonthLabel(C.done);
  root.innerHTML =
    '<div class="dash-sticky">' +
    dashHead('Option Count', 'Options in stock and on order. The table shows the next level inside what you pick',
      '<button type="button" class="dash-btn ghost" id="optHeaderToggle">' + (optHeaderCollapsed ? 'Expand &#9662;' : 'Collapse &#9652;') + '</button>') +
    (optHeaderCollapsed ? '' : dashScopeBar(optScope, optVendorAmbiguous, { headless: true, listPrefix: 'opt', vendorBox: true, multi: true, subGroup: true, grpExtra: consSelect('optConsSel', optCons) })) +
    '</div>' +
    '<section class="dash-card wide tone-pos dash-bands"><h3>' + dashEsc(vName) + 'By ' + dashEsc(L ? L[1] : 'Item') +
      ' <span>An item is an option when its SOH is at least 60% of its monthly Avg · CPC N never counts · 3M Avg over ' + dashEsc(per) + ' · each open PO line = 1 option</span></h3>' +
      '<div class="band-period"><div class="dash-seg" id="optSetSeg">' + SIM_CHART_LEVELS.map(([k, l]) => '<button type="button" data-set="' + k + '"' + (optTableSet === k ? ' class="on"' : '') + '>By ' + dashEsc(l) + '</button>').join('') + '</div>' +
        '<label class="sales-freeze opt-freeze"><input type="checkbox" id="optFreeze"' + (optFrozen ? ' checked' : '') + '> Freeze on this table: scrolling moves only the table, not the page</label></div>' +
      (optBench.code.size ? '' : '<p class="band-period-note opt-note">Benchmark, Over / short and Bal Options 2 arrange fill in once the 2XL-CDGSP sheet is in the OneDrive folder (read at the next data refresh).</p>') +
      (C.list.length ? optTableHtml(C) : '<p class="dash-empty">Nothing matches these filters.</p>') + '</section>';
  if(!optHeaderCollapsed) dashWireScopeBar(root, renderOptions, OPT_SLOT);   // collapsed: no filter bar to wire (wiring it threw and left every button dead)
  accDropCols(root);   // Page Access columns
  root.querySelector('#optHeaderToggle').addEventListener('click', () => { optHeaderCollapsed = !optHeaderCollapsed; renderOptions(); });
  const cs = root.querySelector('#optConsSel'); if(cs) cs.addEventListener('change', () => { optCons = cs.value; renderOptions(); });
  root.querySelectorAll('.opt-table th.po-sortable').forEach(th => th.addEventListener('click', () => { optSort = optSort === 1 ? -1 : optSort === -1 ? null : 1; renderOptions(); }));
  root.querySelectorAll('#optSetSeg [data-set]').forEach(b => b.addEventListener('click', () => { optTableSet = b.dataset.set; renderOptions(); }));
  root.querySelector('#optFreeze').addEventListener('change', e => { optFrozen = e.target.checked; salesApplyFreeze(); optBrFollow(); });
  salesApplyFreeze();
  optBrFollow();
}
// Bracket names follow the page scroll, as on the SIM PIM graphs (user, 8-Dec-2026): each name stays just
// under the sticky filters while its bracket is on screen. Not frozen, the table box scrolls sideways, so CSS
// sticky can't follow the page; frozen, the box scrolls itself and the CSS sticky does it.
function optBrFollow(){
  const root = document.getElementById('optRoot');
  if(!root || !viewOn('viewOpt')) return;
  const frozen = document.documentElement.classList.contains('sales-frozen'), s = root.querySelector('.dash-sticky');
  const top = 56 + (s ? s.offsetHeight : 0) + 8, th = root.querySelector('.opt-table thead');
  if(th) root.style.setProperty('--opt-head-h', th.offsetHeight + 6 + 'px');   // frozen: names stick just under the table's headers
  root.querySelectorAll('#optRoot td.opt-br span').forEach(sp => {
    const r = sp.closest('td').getBoundingClientRect(), y = frozen ? 0 : Math.max(0, Math.min(r.height - sp.offsetHeight - 8, top - r.top));
    sp.style.transform = y ? 'translateY(' + Math.round(y) + 'px) rotate(180deg)' : '';
  });
}
let optBrRaf = 0;
window.addEventListener('scroll', () => { if(!optBrRaf) optBrRaf = requestAnimationFrame(() => { optBrRaf = 0; optBrFollow(); }); }, { passive: true });
/* ---------- Sales Dashboard: department sales, K+A+F, W+O+S or ALL ----------
   From sales-dept.js. Summary: Jan to the chosen complete month, this year vs
   last, like for like (the same months, every store), then last full year. The
   same again by month per
   category.
     Margin %  = (Net - Cost) / Net
     Cont %    = share of the category, on Net;
                 category total rows: share of K+A+F
     Rank      = by Net, within the category (months: within the category's months)
     L4L Growth = this year's Net / last year's Net - 1, same months and stores
     YTD Growth = this year's like-for-like Net / last full year's Net - 1, as the workbook has it */
const SALES_SCOPES = IS_OC ? {   // OC Home (14-Dec-2026): F, H (Homeware), K, W (Wall Paper), S (Service); Mattress apart, as in 2XL
  KAF: { label: 'F+H+K', cats: ['F', 'H', 'K'], sub: 'Furniture, Homeware and Kids, without Mattress', note: ', without Mattress' },
  WOS: { label: 'W+S', cats: ['W', 'S'], sub: 'Wall Paper & Window Decor and Service', note: '' },
  ALL: { label: 'ALL', cats: ['F', 'H', 'K', 'M', 'W', 'S'], sub: 'Every category, Mattress included', note: '' }
} : {
  KAF: { label: 'K+A+F', cats: ['F', 'A', 'K'], sub: 'Furniture, Accessories and Kids, without Mattress', note: ', without Mattress' },
  WOS: { label: 'W+O+S', cats: ['W', 'O', 'S'], sub: 'Wall Paper & Window Décor, Office Furniture and Services', note: '' },
  ALL: { label: 'ALL', cats: ['F', 'A', 'K', 'M', 'W', 'O', 'S'], sub: 'Every category, Mattress included', note: '' }
};
let salesScope = 'KAF';
const salesCatOf = (cat, dept) => dept === 'Mattress' ? 'M' : cat;   // Mattress stands apart from Furniture
let salesToMonth = null;   // 0-11, null = the running month till date (else the latest complete month)
// runTo: the running month (sales not yet to its end), pickable as "till date" when it's in
// the same year as the last complete month. lyPart: it's picked, so last year's same month
// counts only to the same day (SALES_*_LYTD, see salesLyBucket). ponytail: in January the
// running month is in the next year and isn't offered; add a year switch if that's needed.
function salesPeriod(){
  const done = SALES_AS_OF >= dashMonthEnd(SALES_LAST_MONTH) ? SALES_LAST_MONTH : SALES_LAST_MONTH - 1;
  const cy = 2024 + Math.floor(done / 12), lastTo = done % 12;
  const run = cmpPartial(), runTo = run >= 0 && 2024 + Math.floor(run / 12) === cy ? run % 12 : -1;
  // not picked: the running month till date when there is one (user, 26-Nov-2026: November up to today), else the last complete month
  const to = salesToMonth == null ? (runTo >= 0 ? runTo : lastTo) : salesToMonth === runTo ? runTo : Math.min(salesToMonth, lastTo);
  return { done, cy, y0: (cy - 2024) * 12, lastTo, to, runTo, lyPart: to === runTo && runTo >= 0 && cmpLy() >= 0 && typeof SALES_DEPT_LYTD !== 'undefined' };
}
// last year to the same day goes into prev (salesBucket leaves that month's full figure out)
function salesLyBucket(T, P, cost, rsp, net, cCost, cNet){
  if(P.lyPart){ const b = T.prev; b.cost += cost; b.rsp += rsp; b.net += net; b.cCost += cCost; b.cNet += cNet; }
}
function salesCompute(){
  const { cy, y0, lastTo, to, lyPart } = salesPeriod();
  const blank = () => ({ cost: 0, rsp: 0, net: 0 });
  // mCur / mPrev: COGS by month, this year and last; mCurN / mPrevN: Net Sales by month;
  // mCurCG, mCurCN, mPrevCG, mPrevCN: the consignment part of each
  const MK = ['mCur', 'mPrev', 'mCurN', 'mPrevN', 'mCurCG', 'mCurCN', 'mPrevCG', 'mPrevCN'];
  const months = () => { const o = {}; MK.forEach(k => { o[k] = Array(12).fill(0); }); return o; };
  const rows = SALES_DEPTS.map((d, i) => Object.assign({ i, cat: d[0], catName: d[1], code: d[2], name: d[3], cur: blank(), prev: blank(), fy: blank() }, months()));
  const byMonth = {};
  SALES_SCOPES[salesScope].cats.forEach(c => { byMonth[c] = MONTHS.map(name => ({ name, cur: blank(), prev: blank(), fy: blank() })); });
  const add = (b, r) => { b.cost += r[3]; b.rsp += r[4]; b.net += r[5]; };
  SALES_DEPT_ROWS.forEach(r => {
    const R = rows[r[0]], m = r[2], M = byMonth[salesCatOf(R.cat, R.name)];
    if(m >= y0 && m <= y0 + to) { add(R.cur, r); if(M) add(M[m - y0].cur, r); }
    if(m >= y0 - 12 && m <= y0 - 12 + to && !(lyPart && m === y0 - 12 + to)) { add(R.prev, r); if(M) add(M[m - y0 + 12].prev, r); }
    if(m >= y0 - 12 && m < y0) { add(R.fy, r); R.mPrev[m - y0 + 12] += r[3]; R.mPrevN[m - y0 + 12] += r[5]; R.mPrevCG[m - y0 + 12] += r[6] || 0; R.mPrevCN[m - y0 + 12] += r[7] || 0; if(M) add(M[m - y0 + 12].fy, r); }
    if(m >= y0 && m < y0 + 12) { R.mCur[m - y0] += r[3]; R.mCurN[m - y0] += r[5]; R.mCurCG[m - y0] += r[6] || 0; R.mCurCN[m - y0] += r[7] || 0; }
  });
  // running month picked: last year's same month only to the same day
  if(lyPart) SALES_DEPT_LYTD.forEach(r => {
    const R = rows[r[0]], M = byMonth[salesCatOf(R.cat, R.name)], x = [0, 0, 0, r[2], r[3], r[4]];
    add(R.prev, x); if(M) add(M[to].prev, x);
  });
  const sumBlocks = list => {
    const T = Object.assign({ cur: blank(), prev: blank(), fy: blank() }, months());
    list.forEach(R => {
      ['cur', 'prev', 'fy'].forEach(k => { for(const f in T[k]) T[k][f] += R[k][f]; });
      MK.forEach(k => R[k].forEach((v, m) => { T[k][m] += v; }));
    });
    return T;
  };
  const cats = SALES_SCOPES[salesScope].cats.map(c => {
    const list = rows.filter(R => salesCatOf(R.cat, R.name) === c).sort((a, b) => a.code.localeCompare(b.code));
    return { code: c, name: c === 'M' ? 'Mattress' : list.length ? list[0].catName : c, list, months: byMonth[c], T: sumBlocks(list) };
  }).filter(c => c.list.length);
  return { cy, to, lastTo, cats, T: sumBlocks(cats.flatMap(c => c.list)) };
}
const salesPct = (a, b, d) => b ? (a / b * 100).toFixed(d) + '%' : '—';
const salesGrowth = (cur, prev) => {
  if(!(prev > 0)) return '<td class="sales-g">—</td>';
  const g = (cur / prev - 1) * 100;
  return '<td class="sales-g' + (g < 0 ? ' neg' : '') + '">' + (g > 0 ? '+' : '') + g.toFixed(1) + '%</td>';
};
const salesMoney = v => Math.round(v) ? dashInt(v) : '–';
const salesRanks = (list, k) => { const by = [...list].sort((a, b) => b[k].net - a[k].net); return R => by.indexOf(R) + 1; };
const salesRankBy = list => ({ cur: salesRanks(list.filter(x => x.cur.net), 'cur'), prev: salesRanks(list.filter(x => x.prev.net), 'prev'), fy: salesRanks(list.filter(x => x.fy.net), 'fy') });

/* The two wider reports share these three blocks. Margin leaves consignment
   sales out (cCost, cNet); every value and Cont % keeps them in. */
const salesSection = (label, cols) => '<tr class="sales-section"><td class="l">' + dashEsc(label) + '</td><td colspan="' + (cols - 1) + '"></td></tr>';
const salesReportHead = (title, sub) => '<div class="sales-report-head"><h2>' + dashEsc(title) + '</h2><p>' + dashEsc(sub) + '</p></div>';
const salesKpi = (k, v, n, tone, title) => '<div class="dash-kpi' + (tone ? ' ' + tone : '') + '"' + (title ? ' title="' + dashEsc(title) + '"' : '') + '><span class="dash-kpi-k">' + dashEsc(k) + '</span><span class="dash-kpi-v">' + dashEsc(v) + '</span><span class="dash-kpi-n">' + dashEsc(n) + '</span></div>';
const salesGrowthKpi = (k, cur, prev, n) => { const g = prev > 0 ? (cur / prev - 1) * 100 : null;
  return salesKpi(k, g == null ? '—' : (g > 0 ? '+' : '') + g.toFixed(1) + '%', n, g == null ? '' : g < 0 ? 'down' : 'up'); };
// One box: the main KPI on the left, smaller ones as compact lines on its right
// (salesKpi / salesGrowthKpi markup inside; each figure keeps its own colour)
const salesKpiJoin = (main, ...subs) => { const part = p => p.replace('<div class="dash-kpi', '<div class="sales-kpi-part');
  return '<div class="dash-kpi sales-kpi-join">' + part(main) + '<div class="sales-kpi-subs">' + subs.map(part).join('') + '</div></div>'; };
/* Charts sit above each report's table, which stays the place for every number.
   Colours (--chart-a/-b, --chart-up/-down) pass the colour-blind palette check.
   data-tip carries the hover text, shown by salesWireTips(). */
const salesLegend = items => '<div class="sales-legend">' + items.map(([n, c]) => '<span><i style="background:var(' + c + ')"></i>' + dashEsc(n) + '</span>').join('') + '</div>';
const salesChartCard = (title, sub, body) => '<section class="dash-card sales-chart"><h3>' + dashEsc(title) + ' <span>' + dashEsc(sub) + '</span></h3>' + body + '</section>';
// Net Sales by month, last year's line (user, 26-Nov-2026): the running month counts last year only
// to the same day, as the tables do (lyPart puts that into .prev); every other month is its full .fy.
// month(m) -> { cur, prev, fy } buckets for month m; returns [last year's values, hover notes]
function salesLyLine(P, month){
  const day = typeof SALES_AS_OF !== 'undefined' ? Number(String(SALES_AS_OF).slice(8, 10)) : '';
  const vals = MONTHS.map((_, m) => P.lyPart && m === P.to ? month(m).prev.net : month(m).fy.net);
  const notes = MONTHS.map((name, m) => P.lyPart && m === P.to ? { head: name + ' till date: 1–' + day + ' ' + name + ', both years', foot: (P.cy - 1) + ' full month: ' + dashInt(month(m).fy.net) } : null);
  return [vals, notes];
}
// Graphs drawn at the width they really have and redrawn when it changes (browser zoom, window, side menu), never
// stretched from a fixed size, so zooming in enlarges them with the rest of the page (21-Dec-2026).
// fitChart(kind, draw): draw(width) -> svg; put its html on the page, then fitWire(root).
const fitDraws = pendingStore(), fitLast = {};
const fitChart = (kind, draw) => '<div class="fit-chart ' + kind + '" data-kind="' + kind + '" data-fit="' + fitDraws.put(draw) + '">' + draw(fitLast[kind] || 700) + '</div>';
function fitWire(root){
  root.querySelectorAll('.fit-chart').forEach(box => {
    const kind = box.dataset.kind, draw = fitDraws.take(box.dataset.fit);
    if(!draw) return;   // wired already
    fitWatch(box, fitLast[kind] || 700, w => { fitLast[kind] = w; box.innerHTML = draw(w); });
  });
}
function fitWatch(box, drawn, redraw){
  if(window.ResizeObserver) new ResizeObserver(() => { const w = box.clientWidth; if(w && w !== drawn){ drawn = w; redraw(w); } }).observe(box);
}
// notes: optional text per month, added to that month's hover (the running month's to-the-day comparison)
const salesLineChart = (labels, series, notes) => salesLegend(series.map(s => [s.name, s.color])) + fitChart('sales-fit', w => salesLineSvg(labels, series, notes, w));
function salesLineSvg(labels, series, notes, W){
  const H = Math.round(Math.min(330, Math.max(240, W * 0.434))), L = 52, Rt = 14, Tp = 14, B = 26, top = Math.max(1, ...series.flatMap(s => s.vals));
  const step = Math.pow(10, Math.floor(Math.log10(top))), tick = [1, 2, 2.5, 5, 10].map(k => k * step).find(t => top / t <= 5);
  const max = Math.ceil(top / tick) * tick, x = i => L + (W - L - Rt) * (i + .5) / labels.length, y = v => Tp + (H - Tp - B) * (1 - v / max);
  let grid = '';
  for(let v = 0; v <= max + tick / 2; v += tick) grid += '<line x1="' + L + '" x2="' + (W - Rt) + '" y1="' + y(v) + '" y2="' + y(v) + '" class="' + (v ? 'grid' : 'base') + '"/><text x="' + (L - 8) + '" y="' + (y(v) + 4) + '" class="ax end">' + (v ? dashCompact(v) : '0') + '</text>';
  const every = Math.ceil(labels.length * 24 / (W - L - Rt));
  const months = labels.map((m, i) => i % every ? '' : '<text x="' + x(i) + '" y="' + (H - 7) + '" class="ax mid">' + dashEsc(m) + '</text>').join('');
  const lines = series.map(s => { const pts = s.vals.map((v, i) => v ? [x(i), y(v)] : null).filter(Boolean);
    return '<polyline points="' + pts.map(p => p.join(',')).join(' ') + '" class="ln" style="stroke:var(' + s.color + ')"/>' + pts.map(p => '<circle cx="' + p[0] + '" cy="' + p[1] + '" r="4" class="pt" style="fill:var(' + s.color + ')"/>').join(''); }).join('');
  const hits = labels.map((m, i) => '<rect x="' + (x(i) - (W - L - Rt) / labels.length / 2) + '" y="' + Tp + '" width="' + ((W - L - Rt) / labels.length) + '" height="' + (H - Tp - B) + '" class="hit" data-tip="' + dashEsc((notes && notes[i] ? notes[i].head : m) + '\n' + series.map(s => s.name + ': ' + (s.vals[i] ? dashInt(s.vals[i]) : '–')).join('\n') + (notes && notes[i] ? '\n' + notes[i].foot : '')) + '"/>').join('');
  return '<svg class="sales-line" viewBox="0 0 ' + W + ' ' + H + '" role="img">' + grid + months + lines + hits + '</svg>';
}
// Rows with a .grp (their category) come out under a bracket per category, the name written
// beside it (27-Nov-2026, as in the SIM PIM graphs); rows must already be grouped together.
function salesBarsBox(rows, html){
  if(!rows.some(r => r.grp)) return '<div class="sales-bars">' + html.join('') + '</div>';
  let br = '', start = 0;
  rows.forEach((r, i) => { if(i < rows.length - 1 && rows[i + 1].grp === r.grp) return;
    br += '<div class="simv-br lv0" style="grid-column:1;grid-row:' + (start + 1) + ' / ' + (i + 2) + '" title="' + dashEsc(r.grp) + '"><span>' + dashEsc(r.grp) + '</span></div>'; start = i + 1; });
  return '<div class="sales-bars grouped">' + br + html.map((h, i) => h.replace('<div class="sb-row', '<div style="grid-column:2;grid-row:' + (i + 1) + '" class="sb-row')).join('') + '</div>';
}
// a department row's category, for the brackets: agreed order F, A, K, M, W, O, S
const salesDeptGrp = R => { const c = salesCatOf(R.cat, R.name), i = SALES_SCOPES.ALL.cats.indexOf(c);
  return { grp: (SALES_DEPTS.find(d => d[0] === c) || [])[1] || (c === 'M' ? 'Mattress' : c), grpRank: i < 0 ? 99 : i }; };
// keeps each chart's own order inside a category (sort is stable)
const salesByGrp = rows => rows.slice().sort((a, b) => a.grpRank - b.grpRank);
function salesMultiBars(rows, series){   // rows: { label, vals: [...], texts: [...], grp? }, one bar per series
  const max = Math.max(1, ...rows.flatMap(r => r.vals));
  const bar = (v, c, text, name, label) => '<div class="sb-line" data-tip="' + dashEsc(label + '\n' + name + ': ' + text) + '"><span class="sb-fill" style="width:' + (Math.max(0, v) / max * 100).toFixed(1) + '%;background:var(' + c + ')"></span><em>' + dashEsc(text) + '</em></div>';
  return salesLegend(series) + salesBarsBox(rows, rows.map(r => '<div class="sb-row' + (r.on ? ' sales-pick' : '') + '"><span class="sb-k" title="' + dashEsc(r.label) + '">' + dashEsc(r.label) + '</span><div>' + series.map((s, i) => bar(r.vals[i], s[1], r.texts[i], s[0], r.label)).join('') + '</div></div>'));
}
const salesPairBars = (rows, a, b) => salesMultiBars(rows.map(r => ({ label: r.label, vals: [r.a, r.b], texts: [r.aText, r.bText], grp: r.grp, on: r.on })), [a, b]);
function salesStackBars(rows, a, b){   // rows: { label, a, b, grp? } in months
  const max = Math.max(1, ...rows.map(r => r.a + r.b));
  return salesLegend([a, b]) + salesBarsBox(rows, rows.map(r => '<div class="sb-row single" data-tip="' + dashEsc(r.label + '\n' + a[0] + ': ' + r.a.toFixed(1) + '\n' + b[0] + ': ' + r.b.toFixed(1)) + '"><span class="sb-k" title="' + dashEsc(r.label) + '">' + dashEsc(r.label) + '</span><div class="sb-line"><span class="sb-stack" style="width:' + ((r.a + r.b) / max * 100).toFixed(1) + '%"><i style="flex:' + r.a.toFixed(2) + ';background:var(' + a[1] + ')"></i><i style="flex:' + r.b.toFixed(2) + ';background:var(' + b[1] + ')"></i></span><em>' + (r.a + r.b).toFixed(1) + '</em></div></div>'));
}
// A department with next to nothing last year can show +17,000%, which would
// squash every other bar to a sliver. Growth past GROWTH_CLIP draws full width
// with a break mark (the label keeps the real figure); the rest scale to each other.
const GROWTH_CLIP = 300;
function salesGrowthBars(rows){   // rows: { label, g } in %, ranked; left of the axis is down, right is up
  const max = Math.max(1, ...rows.map(r => Math.abs(r.g)).filter(g => g <= GROWTH_CLIP));
  return '<div class="sales-bars growth">' + rows.map(r => { const clip = Math.abs(r.g) > GROWTH_CLIP, w = clip ? '50' : (Math.abs(r.g) / max * 50).toFixed(1), t = (r.g > 0 ? '+' : '') + r.g.toFixed(1) + '%';
    return '<div class="sb-row single" data-tip="' + dashEsc(r.label + '\nL-4-L Growth: ' + t + (clip ? '\nBar cut short: last year’s sales were very small' : '')) + '"><span class="sb-k" title="' + dashEsc(r.label) + '">' + dashEsc(r.label) + '</span><div class="sb-axis"><span' + (clip ? ' class="clip"' : '') + ' style="' + (r.g < 0 ? 'right:50%' : 'left:50%') + ';width:' + w + '%;background:var(' + (r.g < 0 ? '--chart-down' : '--chart-up') + ')"></span></div><em>' + t + '</em></div>'; }).join('') + '</div>';
}
const salesGrowthRows = list => list.filter(R => R.prev.net > 0).map(R => ({ label: R.name, g: (R.cur.net / R.prev.net - 1) * 100 })).sort((a, b) => b.g - a.g);
function salesWireTips(root){
  let tip = document.getElementById('salesTip');
  if(!tip){ tip = document.createElement('div'); tip.id = 'salesTip'; tip.className = 'sales-tip'; document.body.appendChild(tip); }
  root.addEventListener('mousemove', e => {
    const el = e.target.closest && e.target.closest('[data-tip],[data-tip-html]');
    tip.style.display = el ? 'block' : 'none';
    if(!el) return;
    // data-tip-html: markup the app builds itself (values escaped), for coloured figures; data-tip: plain text
    if(el.dataset.tipHtml != null){ tip.innerHTML = el.dataset.tipHtml; tip.classList.add('html'); } else { tip.textContent = el.dataset.tip; tip.classList.remove('html'); }
    tip.style.left = Math.min(e.clientX + 14, innerWidth - tip.offsetWidth - 8) + 'px';
    tip.style.top = (e.clientY + 14) + 'px';
  });
  root.addEventListener('mouseleave', () => { tip.style.display = 'none'; });
}
/* Buyers get the Sales Dashboard without COGS: no Sales Cost / COGS figures and no
   margin (Net Sales and margin together give COGS back). Managers, CEO and admin get
   the full one, titled Sales Dashboard (Management). One page, switched by role, so a
   buyer can't reach the full one by link. */
// The User Access "COGS & Margin AED" switch (not set: buyers No, everyone else Yes). Margin % always shows.
const salesNoCogs = () => typeof canSeeCogs === 'function' && !canSeeCogs();
const salesTitle = () => salesNoCogs() ? 'Sales Dashboard' : 'Sales Dashboard (Management)';
const salesBlockCols = () => salesNoCogs() ? 5 : 6;   // Sales Cost, Was, Now, Margin %, Cont %, Rank (COGS off: no Sales Cost)
const salesMarginCell = (m, n) => { const v = n ? m / n * 100 : null; return '<td' + (v < 0 ? ' class="sales-neg"' : '') + '>' + (v == null ? '—' : v.toFixed(1) + '%') + '</td>'; };
const salesPerLabel = P => MONTHS[0] + (P.to ? '–' + MONTHS[P.to] : '') + ' ' + P.cy;
const salesBlank = () => ({ cost: 0, rsp: 0, net: 0, cCost: 0, cNet: 0 });
const salesTriple = () => ({ cur: salesBlank(), prev: salesBlank(), fy: salesBlank() });
const salesSumInto = (T, R) => ['cur', 'prev', 'fy'].forEach(k => { for(const f in T[k]) T[k][f] += R[k][f]; });
function salesBucket(T, m, P, cost, rsp, net, cCost, cNet){   // adds one month's sales to whichever blocks it belongs in
  const add = b => { b.cost += cost; b.rsp += rsp; b.net += net; b.cCost += cCost; b.cNet += cNet; };
  if(m >= P.y0 && m <= P.y0 + P.to) add(T.cur);
  if(m >= P.y0 - 12 && m <= P.y0 - 12 + P.to && !(P.lyPart && m === P.y0 - 12 + P.to)) add(T.prev);
  if(m >= P.y0 - 12 && m < P.y0) add(T.fy);
}
function salesWideCells(R, base, rk){
  const block = k => { const b = R[k], n = b.net - b.cNet;
    const nc = salesNoCogs();
    return (nc ? '' : '<td class="band-split">' + salesMoney(b.cost) + '</td>') + '<td' + (nc ? ' class="band-split"' : '') + '>' + salesMoney(b.rsp) + '</td><td><b>' + salesMoney(b.net) + '</b></td>' + salesMarginCell(n - (b.cost - b.cCost), n) + '<td>' + salesPct(b.net, base[k].net, 0) + '</td><td>' + ((rk && rk[k](R)) || '') + '</td>'; };
  return block('cur') + salesGrowth(R.cur.net, R.prev.net) + block('prev') + block('fy') + salesGrowth(R.cur.net, R.fy.net);
}
function salesWideHead(was, now){
  const P = salesPeriod(), per = MONTHS[0] + (P.to ? '–' + MONTHS[P.to] : '');
  const nc = salesNoCogs(), n = salesBlockCols();
  const h = (nc ? '' : '<th class="band-split" data-k="cost">Sales Cost</th>') + '<th' + (nc ? ' class="band-split"' : '') + ' data-k="rsp">' + was + '</th><th data-k="net">' + now + '</th><th data-k="margin">Margin %</th><th data-k="cont">Cont %</th><th data-k="rank">Rank</th>';
  return { grp: '<th colspan="' + (n + 1) + '" class="band-split" data-k="cy">Sales L-4-L · ' + dashEsc(per) + ' ' + P.cy + '</th><th colspan="' + n + '" class="band-split" data-k="ly">Sales L-4-L · ' + dashEsc(per) + ' ' + (P.cy - 1) + '</th><th colspan="' + (n + 1) + '" class="band-split" data-k="ytd">YTD Sales · Jan–Dec ' + (P.cy - 1) + '</th>',
    cols: h + '<th data-k="l4l">L4L Growth</th>' + h + h + '<th data-k="ytdg">YTD Growth</th>' };
}

/* ---------- Sales & Stock: category and department, with a filtered copy ----------
   Item by item (SALES_VALUES, ITEMS), so the copy can narrow every number.
     Avg Sold Qty, Avg COGS = plain average of the last 3/6/9/12 complete months
     SIM = stock / average, PIM = open PO / average (qty and COGS); x = no average
     Stock Rank, Cont % = SOH Cost within the category; K, A, F against K+A+F
     Options = items above the workbook's cut: [any other category, Accessory] */
const SALES_OPT_CUT = { soh: [5, 15], po: [4, 4], wh: [2, 5], sr: [0, 3] };
const SALES_STOCK_FIELDS = ['avgQ', 'avgC', 'sC', 'pC', 'wC', 'rC', 'sQ', 'pQ', 'wQ', 'rQ', 'oS', 'oP', 'oW', 'oR'];
let salesTab = 'summary', salesAvgMonths = 3, salesStoreShow = '', salesSummaryView = 'margin';
// [name, first column, columns]; buyers' table has no COGS columns, so fewer
function salesStockBlocks(){
  const n = salesBlockCols(), lens = [['SIM / PIM', salesNoCogs() ? 3 : 7], ['Sales this year', n + 1], ['Sales last year', n], ['YTD', n + 1], ['Stock Cost', 6], ['Stock Qty', 4], ['Options', 4]];
  let at = 1;
  return lens.map(([name, len]) => { const b = [name, at, len]; at += len; return b; });
}
const salesHiddenBlocks = new Set();
function salesApplyBlocks(root){
  const off = new Set(), offGrp = new Set();
  salesStockBlocks().forEach(([n, from, len], g) => { if(salesHiddenBlocks.has(n)){ offGrp.add(g + 1); for(let i = 0; i < len; i++) off.add(from + i); } });
  root.querySelectorAll('table.sales-stock tr').forEach(tr => {
    if(tr.classList.contains('sales-section')) return;
    const hide = tr.classList.contains('band-grp') ? offGrp : off;
    [...tr.cells].forEach((c, i) => { c.style.display = hide.has(i) ? 'none' : ''; });
  });
}
let salesStockScope = { cat: '', dept: '', group: '', puda: '', plan: '', range: '', life: '', event: '' };
const SALES_STOCK_SLOT = { get: () => salesStockScope, set: s => { salesStockScope = s; }, getAmb: () => null, setAmb: () => {} };
function salesStockCompute(scope){
  const P = salesPeriod(), avgFrom = P.done - salesAvgMonths + 1, po = simPO();
  const blank = () => { const R = salesTriple(); SALES_STOCK_FIELDS.forEach(f => { R[f] = 0; }); return R; };
  const rows = {};
  ITEMS.concat(SALES_ONLY_ITEMS).forEach(it => {
    if(!dashItemInScope(it, scope)) return;
    const cat = it['Catg Code'], dept = it['Department Desc'], key = cat + '|' + dept;
    const R = rows[key] || (rows[key] = Object.assign(blank(), { cat, name: dept, code: (SALES_DEPTS.find(d => d[0] === cat && d[3] === dept) || [])[2] || '' }));
    if(!it._salesOnly){
      const wh = Math.max(0, whSohValue(it)), sr = srQtyValue(it), soh = wh + sr, cost = Number(it['L-Cost (Aed)']) || 0, p = po[it['Item Code']] || { qty: 0, cost: 0 };
      const cut = k => SALES_OPT_CUT[k][cat === SMALL_CAT ? 1 : 0];
      R.sC += soh * cost; R.wC += wh * cost; R.rC += sr * cost; R.pC += p.cost;
      R.sQ += soh; R.wQ += wh; R.rQ += sr; R.pQ += p.qty;
      if(soh > cut('soh')) R.oS++;
      if(p.qty > cut('po')) R.oP++;
      if(wh > cut('wh')) R.oW++;
      if(sr > cut('sr')) R.oR++;
    }
    (SALES_VALUES[it['Item Code']] || []).forEach(s => {
      salesBucket(R, s[0], P, s[4], s[5], s[6], s[2] ? s[4] : 0, s[2] ? s[6] : 0);
      if(s[0] >= avgFrom && s[0] <= P.done){ R.avgQ += s[3]; R.avgC += s[4]; }
    });
    if(P.lyPart) (SALES_VALUES_LYTD[it['Item Code']] || []).forEach(s => salesLyBucket(R, P, s[3], s[4], s[5], s[1] ? s[3] : 0, s[1] ? s[5] : 0));
  });
  const list = Object.values(rows);
  list.forEach(R => { R.avgQ /= salesAvgMonths; R.avgC /= salesAvgMonths; });
  const sum = sub => { const T = blank(); sub.forEach(R => { salesSumInto(T, R); SALES_STOCK_FIELDS.forEach(f => { T[f] += R[f]; }); }); return T; };
  const inGroup = g => g === 'M' ? list.filter(R => R.name === 'Mattress') : list.filter(R => R.cat === g && R.name !== 'Mattress');
  const group = (g, name) => { const sub = inGroup(g).filter(R => SALES_STOCK_FIELDS.some(f => R[f]) || R.cur.net || R.prev.net || R.fy.net).sort((a, b) => Number(a.code) - Number(b.code)); return { g, name, list: sub, T: sum(sub) }; };
  const catName = c => (SALES_DEPTS.find(d => d[0] === c) || [])[1] || c;
  const kaf = [SMALL_CAT, 'F', 'K'].map(c => group(c, catName(c))), other = [group('M', 'Mattress'), ...SALES_SCOPES.WOS.cats.map(c => group(c, catName(c)))];
  return { kaf, other, K: sum(kaf.map(g => g.T)), G: sum(list) };
}
function salesStockTable(S){
  const num = v => Math.round(v) ? dashInt(v) : '–';
  const cover = (a, b) => b > 0 ? (a / b).toFixed(1) : 'x';
  const stockRanks = l => { const by = l.filter(x => x.sC > 0).sort((a, b) => b.sC - a.sC); return R => by.indexOf(R) + 1 || ''; };
  const nc = salesNoCogs(), cols = 1 + salesStockBlocks().reduce((a, b) => a + b[2], 0);
  const cells = (R, base, rk, sr) => '<td>' + num(R.avgQ) + '</td><td>' + cover(R.sQ, R.avgQ) + '</td><td>' + cover(R.pQ, R.avgQ) + '</td>' + (nc ? '' : '<td>' + cover(R.sC, R.avgC) + '</td><td>' + cover(R.pC, R.avgC) + '</td><td>' + salesPct(R.avgC, base.avgC, 0) + '</td><td>' + num(R.avgC) + '</td>') +
    salesWideCells(R, base, rk) + '<td class="band-split">' + ((sr && sr(R)) || '') + '</td><td>' + salesPct(R.sC, base.sC, 0) + '</td><td>' + num(R.sC) + '</td><td>' + num(R.pC) + '</td><td>' + num(R.wC) + '</td><td>' + num(R.rC) + '</td>' +
    '<td class="band-split">' + num(R.sQ) + '</td><td>' + num(R.pQ) + '</td><td>' + num(R.wQ) + '</td><td>' + num(R.rQ) + '</td><td class="band-split">' + num(R.oS) + '</td><td>' + num(R.oP) + '</td><td>' + num(R.oW) + '</td><td>' + num(R.oR) + '</td>';
  const row = (label, R, base, rk, sr) => '<tr><td class="l">' + dashEsc(label) + '</td>' + cells(R, base, rk, sr) + '</tr>';
  const total = (label, R, base) => '<tr class="band-total"><td class="l"><b>' + dashEsc(label) + '</b></td>' + cells(R, base) + '</tr>';
  const kaf = S.kaf.filter(g => g.list.length), other = S.other.filter(g => g.list.length), kafT = kaf.map(g => g.T), rk = salesRankBy(kafT), sr = stockRanks(kafT);
  if(!kaf.length && !other.length) return '<p class="band-period-note">No items match these filters.</p>';
  const section = g => { const r = salesRankBy(g.list), s = stockRanks(g.list);
    return salesSection(g.name + ' departments', cols) + g.list.map(R => row((R.code ? Number(R.code) + ' ' : '') + R.name, R, g.T, r, s)).join('') + total(g.name + ' Total', g.T, g.T); };
  const H = salesWideHead('Sales Was', 'Sales Now');
  return '<div class="band-wrap"><table class="dash-table band-table sales-table sales-stock" data-hide-cols="sales"><thead><tr class="band-grp"><th></th><th colspan="' + (nc ? 3 : 7) + '" class="band-split" data-k="simpim">SIM / PIM · ' + salesAvgMonths + '-month average</th>' + H.grp + '<th colspan="6" class="band-split" data-k="stockcost">Stock Cost</th><th colspan="4" class="band-split" data-k="stockqty">Stock Qty</th><th colspan="4" class="band-split" data-k="stockopt">Stock Options</th></tr>' +
    '<tr><th class="l">Department</th><th class="band-split">Avg Sold Qty</th><th>SIM Qty</th><th>PIM Qty</th>' + (nc ? '' : '<th>SIM COGS</th><th>PIM COGS</th><th>Avg Cont %</th><th>Avg COGS</th>') + H.cols +
    '<th class="band-split">Stock Rank</th><th>Stock Cont %</th><th>SOH Cost</th><th>PO Cost</th><th>W-H Cost</th><th>S-R Cost</th><th class="band-split">SOH</th><th>PO</th><th>W-H</th><th>S-R</th><th class="band-split">SOH</th><th>PO</th><th>W-H</th><th>S-R</th></tr></thead><tbody>' +
    (kaf.length ? salesSection('Categories', cols) + kaf.map((g, i) => row(g.name, kafT[i], S.K, rk, sr)).join('') + total(SALES_SCOPES.KAF.label + ' Total', S.K, S.K) : '') +
    (other.length ? salesSection('Other categories', cols) + other.map(g => row(g.name, g.T, S.G)).join('') + total('Grand Total', S.G, S.G).replace('band-total', 'band-total sales-grand') : '') +
    kaf.concat(other.filter(g => g.g !== 'M')).map(section).join('') +
    '</tbody></table></div>';
}
function salesStockHtml(){
  const sc = salesStockScope, pool = ITEMS.concat(SALES_ONLY_ITEMS);
  const P = salesPeriod(), S = salesStockCompute(sc);
  // with a filter on Mattress or W, O, S there is no K+A+F, so the tiles and charts follow what is left
  const kafDepts = S.kaf.flatMap(g => g.list), K = kafDepts.length ? S.K : S.G, scopeName = kafDepts.length ? SALES_SCOPES.KAF.label : 'Selected';
  const sj = (k, pre, f = v => v) => { const a = [].concat(sc[k] || []).filter(Boolean); return a.length ? (pre || '') + a.map(f).join(', ') : ''; };
  const picked = [sj('cat'), sj('dept'), sj('group'), sj('puda'), sj('plan', 'CPC '), sj('range'), sj('life', '', lifestyleLabel), sj('event')].filter(Boolean).join(' · ');
  const kn = K.cur.net - K.cur.cNet, share = (a, b) => b ? a / b * 100 : 0, nc = salesNoCogs();
  const depts = (kafDepts.length ? kafDepts : S.other.flatMap(g => g.list)).sort((a, b) => b.cur.net - a.cur.net);
  return salesReportHead('Sales & Stock Report', (IS_OC ? 'F+H+K by category and department, with Mattress, Wall Paper and Service below · ' : 'K+A+F by category and department, with Mattress, Wall Paper, Office and Services below · ') + salesPerLabel(P) + ' against last year') +
    // the shared filter bar, tick boxes, each list narrowed by the others (15-Dec-2026); same fields as before
    '<section class="dash-card wide sales-filter-card"><div id="salesStockBar">' + dashScopeBar(sc, null, { headless: true, multi: true, listPrefix: 'sst', baseItems: pool,
      only: ['cat', 'dept', 'group', 'puda', 'plan', 'range', 'life', 'event'] }) + '</div></section>' +
    '<div class="dash-kpis">' + salesKpi(scopeName + ' Net Sales', dashCompact(K.cur.net), salesPerLabel(P), '', 'AED ' + dashInt(K.cur.net)) + salesGrowthKpi('L-4-L Growth', K.cur.net, K.prev.net, 'on the same months last year') +
      (nc ? salesKpi('Stock at cost', dashCompact(K.sC), 'SIM ' + (K.avgQ > 0 ? (K.sQ / K.avgQ).toFixed(1) : 'x') + ' months of sold qty', '', 'AED ' + dashInt(K.sC)) + salesKpi('Open POs at cost', dashCompact(K.pC), 'PIM ' + (K.avgQ > 0 ? (K.pQ / K.avgQ).toFixed(1) : 'x') + ' months of sold qty', '', 'AED ' + dashInt(K.pC))
        : salesKpi('Stock at cost', dashCompact(K.sC), 'SIM ' + (K.avgC > 0 ? (K.sC / K.avgC).toFixed(1) : 'x') + ' months of COGS', '', 'AED ' + dashInt(K.sC)) + salesKpi('Open POs at cost', dashCompact(K.pC), 'PIM ' + (K.avgC > 0 ? (K.pC / K.avgC).toFixed(1) : 'x') + ' months of COGS', '', 'AED ' + dashInt(K.pC))) + '</div>' +
    '<div class="dash-grid sales-charts">' +
      salesChartCard('Share of sales vs share of stock', scopeName + ' departments, at cost for stock', salesPairBars(salesByGrp(depts.map(R => ({ ...salesDeptGrp(R), label: R.name, a: share(R.cur.net, K.cur.net), b: share(R.sC, K.sC), aText: share(R.cur.net, K.cur.net).toFixed(1) + '%', bText: share(R.sC, K.sC).toFixed(1) + '%' }))), ['Share of Net Sales', '--chart-a'], ['Share of SOH Cost', '--chart-b'])) +
      (nc ? salesChartCard('Months of cover', 'stock and open POs against the ' + salesAvgMonths + '-month average sold qty', salesStackBars(salesByGrp(depts.filter(R => R.avgQ > 0).map(R => ({ ...salesDeptGrp(R), label: R.name, a: R.sQ / R.avgQ, b: R.pQ / R.avgQ })).sort((a, b) => (b.a + b.b) - (a.a + a.b))), ['SIM Qty', '--chart-b'], ['PIM Qty', '--chart-a']))
        : salesChartCard('Months of cover', 'stock and open POs against the ' + salesAvgMonths + '-month average COGS', salesStackBars(salesByGrp(depts.filter(R => R.avgC > 0).map(R => ({ ...salesDeptGrp(R), label: R.name, a: R.sC / R.avgC, b: R.pC / R.avgC })).sort((a, b) => (b.a + b.b) - (a.a + a.b))), ['SIM @ COGS', '--chart-b'], ['PIM @ COGS', '--chart-a']))) +
    '</div>' +
    '<section class="dash-card wide tone-pos dash-bands"><h3>' + dashEsc(picked || 'All categories and departments') + ' <span>Margin ' + dashEsc(salesPct(kn - (K.cur.cost - K.cur.cCost), kn, 1)) + ' on ' + scopeName + '</span>' + '</h3>' +
      '<div class="sales-ctl sales-blocks"><span>Columns</span><div class="dash-seg" id="salesBlocks">' + salesStockBlocks().map(([n]) => '<button type="button" data-b="' + dashEsc(n) + '" class="' + (salesHiddenBlocks.has(n) ? '' : 'on') + '">' + dashEsc(n) + '</button>').join('') + '</div></div>' + salesStockTable(S) +
      '<p class="band-period-note sales-foot">' + 'Margin leaves consignment sales out, all values keep them in · ' + 'Cont %, Rank: within the category; categories against ' + SALES_SCOPES.KAF.label + '; other categories against the Grand Total.</p></section>';
}

/* ---------- Stores month on month: every category, all stores then each one ---------- */
const SALES_STORE_NAMES = IS_OC ? [['DHMAL', 'DHMAL'], ['ALAIN', 'ALAIN'], ['MCCML', 'MCCML'], ['KLDYA', 'KLDYA'], ['DALML', 'DALML'], ['ZAHYA', 'ZAHYA'],
  ['OUTLT', 'OUTLT'], ['OUTDR', 'OUTDR'], ['BKOFM', 'BACK OFC'], ['BKOFD', 'BACK OFC D'], ['WEBSTR', 'U-ONLINE'], ['OMNWEB', 'M-ONLINE']] : [['GALER', 'GALER'], ['BRSHA', 'BARSHA'], ['DALMA', 'DALMA'], ['REGUS', 'REGUS'], ['ZAHIA', 'ZAHIA'], ['JUMRA', 'JUMRA'], ['MARIN', 'MARIN'], ['ALNML', 'ALNML'], ['RAKMA', 'RAKMA'], ['PARKC', 'PARKC'], ['CLRNC', 'CLRNC'], ['BKOF1', 'BACK OFC'], ['WEBSTR', 'U-ONLINE'], ['MOMAN', 'MUSCAT'], ['OMNWEB', 'M-ONLINE']];
function salesStoresHtml(){
  const P = salesPeriod();
  const blank = name => ({ name, months: MONTHS.map(m => Object.assign(salesTriple(), { name: m })), T: salesTriple() });
  const known = SALES_STORE_NAMES.map(x => x[0]);
  const stores = SALES_STORE_NAMES.concat(SALES_STORES.filter(s => !known.includes(s)).map(s => [s, s])).map(([code, name]) => Object.assign(blank(name), { code }));
  const all = blank('All Stores'), byCode = {};
  stores.forEach(s => { byCode[s.code] = s; });
  SALES_DEPT_ROWS.forEach(r => {
    const m = r[2], mi = m % 12, s = byCode[SALES_STORES[r[1]]];
    [s.months[mi], s.T, all.months[mi], all.T].forEach(T => salesBucket(T, m, P, r[3], r[4], r[5], r[6] || 0, r[7] || 0));
  });
  if(P.lyPart) SALES_DEPT_LYTD.forEach(r => {
    const s = byCode[SALES_STORES[r[1]]];
    [s.months[P.to], s.T, all.months[P.to], all.T].forEach(T => salesLyBucket(T, P, r[2], r[3], r[4], r[5] || 0, r[6] || 0));
  });
  const section = (s, base, no) => { const rk = salesRankBy(s.months);
    return salesSection((no ? no + ' · ' : '') + s.name, 3 * salesBlockCols() + 3) + s.months.map(M => '<tr><td class="l">' + dashEsc(M.name) + '</td>' + salesWideCells(M, s.T, rk) + '</tr>').join('') +
      '<tr class="band-total' + (no ? '' : ' sales-grand') + '"><td class="l"><b>' + dashEsc(s.name) + ' Total</b></td>' + salesWideCells(s.T, base) + '</tr>'; };
  const pick = byCode[salesStoreShow], T = (pick || all).T, an = T.cur.net - T.cur.cNet;   // the cards follow the store picked in Show (21-Dec-2026)
  const ranked = [...stores].sort((a, b) => b.T.cur.net - a.T.cur.net), top = ranked[0];
  const traded = stores.filter(s => s.T.prev.net > 0), up = traded.filter(s => s.T.cur.net > s.T.prev.net);
  // the store picked in Show is bolded wherever it appears on the page (user, 8-Dec-2026)
  const shown = stores.map((s, i) => s.code === salesStoreShow ? section(s, all.T, i + 1).replace('<tr class="sales-section">', '<tr class="sales-section sales-pick">') : '').join('');
  const lineOf = byCode[salesStoreShow] || all;
  const lineCard = (salesStoreShow ? html => html.replace('<span>' + dashEsc(lineOf.name) + ',', '<span><b class="sales-pick">' + dashEsc(lineOf.name) + '</b>,') : html => html);
  const charts = '<div class="dash-grid sales-charts">' +
    lineCard(salesChartCard('Net Sales by month', lineOf.name + ', this year vs last', salesLineChart(MONTHS, [{ name: String(P.cy), color: '--chart-a', vals: lineOf.months.map(M => M.cur.net) }, { name: String(P.cy - 1), color: '--chart-b', vals: salesLyLine(P, m => lineOf.months[m])[0] }], salesLyLine(P, m => lineOf.months[m])[1]))) +
    salesChartCard('Net Sales by store', salesPerLabel(P) + ' against the same months last year', salesPairBars([...stores].sort((a, b) => b.T.cur.net - a.T.cur.net).map(s => ({ label: s.name, a: s.T.cur.net, b: s.T.prev.net, aText: dashCompact(s.T.cur.net), bText: dashCompact(s.T.prev.net), on: s.code === salesStoreShow })), [String(P.cy), '--chart-a'], [String(P.cy - 1), '--chart-b'])) +
  '</div>';
  const H = salesWideHead('RSP Sales', 'Net Sales');
  return salesReportHead('Month on Month Sales Report', (IS_OC ? 'F+H+K+W+S' : 'K+A+F+W+O+S') + ', all stores and each store · ' + salesPerLabel(P) + ' against last year') +
    '<div class="dash-kpis">' + salesKpi((pick ? pick.name : 'All Stores') + ' Net Sales', dashCompact(T.cur.net), salesPerLabel(P), '', 'AED ' + dashInt(T.cur.net)) + salesGrowthKpi('L-4-L Growth', T.cur.net, T.prev.net, 'on the same months last year') +
      salesKpi('Margin', salesPct(an - (T.cur.cost - T.cur.cCost), an, 1), 'without consignment sales') + (pick ? salesKpi('Share of all stores', salesPct(T.cur.net, all.T.cur.net, 1), 'No. ' + (ranked.indexOf(pick) + 1) + ' of ' + ranked.length + ' stores by Net Sales')
        : salesKpi('Top store', top.name, dashCompact(top.T.cur.net) + ' Net · ' + up.length + ' of ' + traded.length + ' stores growing')) + '</div>' + charts +
    '<section class="dash-card wide tone-pos dash-bands"><h3>' + (salesStoreShow ? '<b class="sales-pick">' + dashEsc((byCode[salesStoreShow] || {}).name || '') + '</b> by month' : 'All stores, then each store') + ' <span>Jan to Dec, every category</span></h3><div class="band-wrap"><table class="dash-table band-table sales-table" data-hide-cols="sales"><thead><tr class="band-grp"><th></th>' + H.grp + '</tr><tr><th class="l">Month</th>' + H.cols + '</tr></thead><tbody>' +
    (salesStoreShow ? shown : section(all, all.T) + stores.map((s, i) => section(s, all.T, i + 1)).join('')) + '</tbody></table></div>' +
    '<p class="band-period-note sales-foot">' + 'Margin leaves consignment sales out, all values keep them in · ' + 'Months: Cont % and Rank within the store · Store totals: Cont % of all stores · YTD Growth: this year so far against all of last year, so months not reached show -100%.</p></section>';
}
/* ---------- Sales Summary page (user, 10-Dec-2026; its own page, not a Sales Dashboard tab): the first table of the "Summary" sheet in
   "2XL FURNITURE SALES REPORT 2026", built from our data so it follows every refresh.
     Store picker (Total or one store) -> by month: this year, last year, Var % = this / last - 1
     ("x" when last year is 0). Sales = Net (Tot NET, MOMAN x 9.6), every line (SALES_DEPT_ROWS).
     GP% is the company's, whatever store is picked, as on the sheet: per day 1 - cost / net over
     the UAE stores without consignment lines (SALES_DAY_GP), to 4 decimals as the sheet types it;
     a month = the plain average of its days, the Total = the plain average of the months.
     Last year is its full month and full year (the sheet's way, no like for like). ---------- */
let salesSumStore = '', ssumView = 'net', ssumMonth = null;   // ssumView: 'net' | 'gp'; ssumMonth: 0-11 picked in the graph or table
// One set of numbers for the tiles, the graph and the table (the rules above, unchanged)
function ssumData(){
  const cy = Number(String(SALES_AS_OF).slice(0, 4)), ly = cy - 1, mi = (y, m) => (y - 2024) * 12 + m;
  const net = {}, gpDays = {};
  SALES_DEPT_ROWS.forEach(r => { if(!salesSumStore || SALES_STORES[r[1]] === salesSumStore) net[r[2]] = (net[r[2]] || 0) + r[5]; });
  Object.entries(typeof SALES_DAY_GP === 'undefined' ? {} : SALES_DAY_GP).forEach(([d, [n, c]]) => {
    if(!(n > 0)) return;
    const k = mi(Number(d.slice(0, 4)), Number(d.slice(5, 7)) - 1);
    (gpDays[k] || (gpDays[k] = [])).push(Math.round((1 - c / n) * 10000) / 10000);
  });
  const avg = a => a && a.length ? a.reduce((x, y) => x + y, 0) / a.length : null;
  const gp = (y, m) => avg(gpDays[mi(y, m)]);
  const runM = SALES_AS_OF < dashMonthEnd(SALES_LAST_MONTH) && Math.floor(SALES_LAST_MONTH / 12) + 2024 === cy ? SALES_LAST_MONTH % 12 : -1;
  // the running month's same days last year (user, 10-Dec-2026): SALES_DEPT_LYTD, Net = r[4]
  const prevTo = runM < 0 || typeof SALES_DEPT_LYTD === 'undefined' ? null :
    SALES_DEPT_LYTD.reduce((a, r) => a + (!salesSumStore || SALES_STORES[r[1]] === salesSumStore ? r[4] : 0), 0);
  // a month this year not reached yet has no value (null), never 0
  const months = MONTHS.map((name, m) => { const on = mi(cy, m) <= SALES_LAST_MONTH;
    return { m, name, cur: on ? net[mi(cy, m)] || 0 : null, prev: net[mi(ly, m)] || 0, gpCur: on ? gp(cy, m) : null, gpPrev: gp(ly, m), partial: m === runM, prevTo: m === runM ? prevTo : null }; });
  const tc = months.reduce((a, r) => a + (r.cur || 0), 0), tl = months.reduce((a, r) => a + r.prev, 0);
  const gpAvg = k => avg(months.map(r => r[k]).filter(v => v != null));
  const store = salesSumStore ? (SALES_STORE_NAMES.find(x => x[0] === salesSumStore) || [salesSumStore, salesSumStore])[1] : 'Total';
  return { cy, ly, months, tc, tl, gpC: gpAvg('gpCur'), gpL: gpAvg('gpPrev'), store, runDay: Number(String(SALES_AS_OF).slice(8, 10)) };
}
const ssumPct = v => v == null ? '—' : (v * 100).toFixed(2) + '%';
const ssumVar = (a, b) => a == null ? null : b > 0 ? (a / b - 1) * 100 : NaN;   // null: not reached; NaN: "x"
const ssumVarText = v => isNaN(v) ? 'x' : (v < 0 ? '▼ ' : v > 0 ? '▲ +' : '') + v.toFixed(1) + '%';
// Monthly Performance (spec 10-Dec-2026): Net Sales = grouped columns this year (blue) / last year (grey) on one
// scale; GP% = two lines. Months not reached are missing, not 0. The running month is partial: hatched column,
// hollow point, a note. Hover gives the month's figures; click picks the month (also picked from the table).
const SSUM_CUR = '#a3781d', SSUM_PREV = '#0284c7';
// value on top of a bar (user, 10-Dec-2026): millions to 1 decimal, thousands to none
const ssumBarLabel = v => Math.abs(v) >= 1e6 ? (v / 1e6).toFixed(1) + 'M' : Math.abs(v) >= 1e3 ? Math.round(v / 1e3) + 'K' : String(Math.round(v));   // this year gold, last year blue: the app's chart colours (--chart-a / --chart-b)
// Drawn at the width it really has (ssumW, kept by the observer in renderSalesSum), not stretched from a fixed
// size, so zooming in enlarges its text and bars with the rest of the page (21-Dec-2026)
let ssumW = 1000;
function ssumChart(D){
  const W = Math.max(640, ssumW), H = Math.round(Math.min(440, Math.max(340, W * 0.36))), L = 60, R = 16, T = 26, B = 30, n = 12, gw = (W - L - R) / n;
  const x = i => L + gw * i, y0 = H - B;
  const run = D.months.find(r => r.partial);
  const tipVar = r => { const v = ssumVar(r.cur, r.prev); return v == null ? '' : '<div>Var %: <b class="' + (isNaN(v) ? '' : v < 0 ? 'neg' : 'pos') + '">' + ssumVarText(v) + '</b>' + (r.partial ? ' <i>(partial month)</i>' : '') + '</div>'; };
  const head = r => '<div class="tt-h">' + dashEsc(r.name) + (r.partial ? ' · ' + D.cy + ': 1–' + D.runDay + ' ' + dashEsc(r.name) + ' only' : '') + '</div>';
  // the same figures in both views, whatever is on file for the month
  const tip = r => head(r) + '<div>' + D.cy + ' Net Sales: <b>' + (r.cur == null ? 'not yet' : 'AED ' + dashInt(r.cur)) + '</b></div><div>' + D.ly + ' Net Sales: <b>AED ' + dashInt(r.prev) + '</b></div>' +
    (r.prevTo != null ? '<div>' + D.ly + ' 1–' + D.runDay + ' ' + dashEsc(r.name) + ': <b>AED ' + dashInt(r.prevTo) + '</b></div>' : '') + tipVar(r) +
    '<div>GP% ' + D.cy + ': <b>' + ssumPct(r.gpCur) + '</b> · ' + D.ly + ': <b>' + ssumPct(r.gpPrev) + '</b></div>';
  let scale, grid = '', marks = '';
  if(ssumView === 'net'){
    const top = Math.max(1, ...D.months.flatMap(r => [r.cur || 0, r.prev]));
    const step = Math.pow(10, Math.floor(Math.log10(top))), tick = [1, 2, 2.5, 5, 10].map(k => k * step).find(t => top / t <= 5), max = Math.ceil(top / tick) * tick;
    scale = v => T + (y0 - T) * (1 - v / max);
    for(let v = 0; v <= max + tick / 2; v += tick) grid += '<line x1="' + L + '" x2="' + (W - R) + '" y1="' + scale(v) + '" y2="' + scale(v) + '" class="' + (v ? 'grid' : 'base') + '"/><text x="' + (L - 8) + '" y="' + (scale(v) + 4) + '" class="ax end">' + (v ? dashCompact(v) : '0') + '</text>';
    const bw = Math.min(46, gw * 0.43), fs = 'style="font-size:' + Math.min(12, Math.max(8, bw * 0.335)).toFixed(1) + 'px"';   // values as large as fit over a bar
    // top corners rounded, bottom square on the axis
    const bar = (cx, v, fill, cls) => { if(v == null || v <= 0) return ''; const h = y0 - scale(v), r = Math.min(4, h, bw / 2), x0 = cx, x1 = cx + bw;
      return '<path class="' + cls + '" d="M' + x0 + ',' + y0 + 'V' + (y0 - h + r) + 'Q' + x0 + ',' + (y0 - h) + ' ' + (x0 + r) + ',' + (y0 - h) + 'H' + (x1 - r) + 'Q' + x1 + ',' + (y0 - h) + ' ' + x1 + ',' + (y0 - h + r) + 'V' + y0 + 'Z" style="fill:' + fill + '"/>'; };
    const val = (cx, v) => v == null || v <= 0 ? '' : '<text x="' + (cx + bw / 2) + '" y="' + (scale(v) - 5) + '" ' + fs + ' class="val">' + ssumBarLabel(v) + '</text>';
    // last year's running month: the whole month, with the same days as this year shaded inside it, from the axis up
    // its value sits inside the shaded part (haloed so the stripes don't cut it), or just above it on the solid bar when too short
    const sameDays = (cx, v) => { if(v == null || v <= 0) return ''; const top = scale(v), inside = y0 - top >= 16;
      return '<rect class="col" x="' + cx + '" y="' + top + '" width="' + bw + '" height="' + (y0 - top) + '" style="fill:url(#ssumHatchPrev)"/>' +
        '<text x="' + (cx + bw / 2) + '" y="' + (inside ? top + 12 : top - 4) + '" ' + fs + ' class="val' + (inside ? ' in' : ' on-bar') + '">' + ssumBarLabel(v) + '</text>'; };
    marks = D.months.map(r => { const c = x(r.m) + gw / 2;
      return bar(c - bw - 1, r.cur, r.partial ? 'url(#ssumHatch)' : SSUM_CUR, 'col' + (r.partial ? ' part' : '')) + bar(c + 1, r.prev, SSUM_PREV, 'col') + sameDays(c + 1, r.prevTo) +
        val(c - bw - 1, r.cur) + val(c + 1, r.prev) +
        (r.partial && r.cur != null ? '<text x="' + (c - bw / 2 - 1) + '" y="' + (scale(r.cur) - 19) + '" class="ax mid ann">1–' + D.runDay + '</text>' : ''); }).join('');
  } else {
    const vals = D.months.flatMap(r => [r.gpCur, r.gpPrev]).filter(v => v != null).map(v => v * 100);
    const lo = vals.length ? Math.floor(Math.min(...vals) / 2) * 2 - 2 : 0, hi = vals.length ? Math.ceil(Math.max(...vals) / 2) * 2 + 2 : 100, tick = hi - lo > 16 ? 5 : 2;
    scale = v => T + (y0 - T) * (1 - (v - lo) / (hi - lo));
    for(let v = Math.ceil(lo / tick) * tick; v <= hi; v += tick) grid += '<line x1="' + L + '" x2="' + (W - R) + '" y1="' + scale(v) + '" y2="' + scale(v) + '" class="grid"/><text x="' + (L - 8) + '" y="' + (scale(v) + 4) + '" class="ax end">' + v + '%</text>';
    const line = (k, color) => { const pts = D.months.filter(r => r[k] != null).map(r => ({ r, px: x(r.m) + gw / 2, py: scale(r[k] * 100) }));
      // a gap stays a gap: the line breaks where a month is missing
      let d = '', prev = null; pts.forEach(p => { d += (prev !== null && p.r.m === prev + 1 ? 'L' : 'M') + p.px + ',' + p.py; prev = p.r.m; });
      return '<path d="' + d + '" class="ln" style="stroke:' + color + '"/>' + pts.map(p => '<circle cx="' + p.px + '" cy="' + p.py + '" r="4.5" class="pt' + (p.r.partial && k === 'gpCur' ? ' part' : '') + '" style="' + (p.r.partial && k === 'gpCur' ? 'stroke:' + color : 'fill:' + color) + '"/>').join(''); };
    marks = line('gpPrev', SSUM_PREV) + line('gpCur', SSUM_CUR) +
      (run && run.gpCur != null ? '<text x="' + (x(run.m) + gw / 2) + '" y="' + (scale(run.gpCur * 100) - 10) + '" class="ax mid ann">1–' + D.runDay + '</text>' : '');
  }
  const sel = ssumMonth == null ? '' : '<rect x="' + x(ssumMonth) + '" y="' + T + '" width="' + gw + '" height="' + (y0 - T) + '" class="sel"/>';
  const labels = D.months.map(r => '<text x="' + (x(r.m) + gw / 2) + '" y="' + (H - 9) + '" class="ax mid' + (r.m === ssumMonth ? ' on' : '') + '">' + dashEsc(r.name.slice(0, 3)) + (r.partial ? '*' : '') + '</text>').join('');
  const hits = D.months.map(r => '<rect x="' + x(r.m) + '" y="' + T + '" width="' + gw + '" height="' + (y0 - T + B) + '" class="hit" data-m="' + r.m + '" data-tip-html="' + dashEsc(tip(r)) + '"/>').join('');
  const defs = '<defs><pattern id="ssumHatch" width="6" height="6" patternUnits="userSpaceOnUse" patternTransform="rotate(45)"><rect width="6" height="6" fill="' + SSUM_CUR + '" fill-opacity=".28"/><line x1="0" y1="0" x2="0" y2="6" stroke="' + SSUM_CUR + '" stroke-width="2.5"/></pattern>' +
    '<pattern id="ssumHatchPrev" width="6" height="6" patternUnits="userSpaceOnUse" patternTransform="rotate(45)"><rect width="6" height="6" fill="#fff"/><rect width="6" height="6" fill="' + SSUM_PREV + '" fill-opacity=".28"/><line x1="0" y1="0" x2="0" y2="6" stroke="' + SSUM_PREV + '" stroke-width="2.5"/></pattern></defs>';
  const legend = '<div class="sales-legend"><span><i style="background:' + SSUM_CUR + '"></i>' + D.cy + (ssumView === 'gp' ? ' GP%' : ' Net Sales') + '</span><span><i style="background:' + SSUM_PREV + '"></i>' + D.ly + (ssumView === 'gp' ? ' GP%' : ' Net Sales') + '</span>' +
    (run ? '<span><i class="ssum-key-part' + (ssumView === 'gp' ? ' pt' : '') + '"></i>' + dashEsc(run.name) + ' ' + D.cy + ': 1–' + D.runDay + ' ' + dashEsc(run.name) + ' (partial)</span>' : '') +
    (run && run.prevTo != null && ssumView === 'net' ? '<span><i class="ssum-key-part prev"></i>' + dashEsc(run.name) + ' ' + D.ly + ': 1–' + D.runDay + ' ' + dashEsc(run.name) + ' (same days)</span>' : '') + '</div>';
  return legend + '<div class="ssum-chart-box"><svg class="sales-line ssum-chart" viewBox="0 0 ' + W + ' ' + H + '" role="img" aria-label="Monthly ' + (ssumView === 'gp' ? 'GP%' : 'Net Sales') + ', ' + D.cy + ' against ' + D.ly + '">' + defs + sel + grid + marks + labels + hits + '</svg></div>' +
    (run ? '<p class="band-period-note ssum-note">* ' + dashEsc(run.name) + ' ' + D.cy + ' covers 1–' + D.runDay + ' ' + dashEsc(run.name) + ' only, against the whole of ' + dashEsc(run.name) + ' ' + D.ly + ': not a like-for-like month.' +
      (run.prevTo != null && ssumView === 'net' ? ' The shaded part of the ' + D.ly + ' bar is 1–' + D.runDay + ' ' + dashEsc(run.name) + ' ' + D.ly + ', the same days.' : '') + '</p>' : '');
}
function salesSummaryMonthsHtml(){
  const D = ssumData(), cy = D.cy, ly = D.ly;
  const gp = canSeeAcc('salessum.gp'), col = (k, h) => gp || !/^gp/.test(k) ? h : '';   // GP% off: its card, graph button and columns go
  if(!gp) ssumView = 'net';
  const vr = v => v == null ? '<td class="sales-g">—</td>' : isNaN(v) ? '<td class="sales-g">x</td>' : '<td class="sales-g ' + (v < 0 ? 'neg' : 'pos') + '">' + ssumVarText(v) + '</td>';
  const rows = D.months.map(r => '<tr data-m="' + r.m + '"' + (r.m === ssumMonth ? ' class="ssum-sel"' : '') + '><td class="l">' + dashEsc(r.name) + (r.partial ? ' <span class="band-period-note">till ' + dashEsc(dashDate(SALES_AS_OF)) + '</span>' : '') + '</td>' +
    '<td><b>' + (r.cur == null ? '—' : salesMoney(r.cur)) + '</b></td><td>' + salesMoney(r.prev) + '</td>' + vr(ssumVar(r.cur, r.prev)) +
    col('gpcy', '<td class="band-split">' + ssumPct(r.gpCur) + '</td>') + col('gply', '<td>' + ssumPct(r.gpPrev) + '</td>') + '</tr>').join('');
  const diff = D.tc - D.tl;
  return (canSeeAcc('salessum.cards') ? '<div class="dash-kpis ssum-kpis">' + salesKpi(D.store + ' · Net Sales ' + cy, 'AED ' + dashCompact(D.tc), 'AED ' + dashInt(D.tc) + ' · Jan to ' + dashDate(SALES_AS_OF)) +
      salesKpi(D.store + ' · Net Sales ' + ly, 'AED ' + dashCompact(D.tl), 'AED ' + dashInt(D.tl) + ' · full year') +
      salesGrowthKpi('Var % ' + cy + ' vs ' + ly, D.tc, D.tl, (diff < 0 ? '−' : '+') + 'AED ' + dashInt(Math.abs(diff)) + ' · so far against all of ' + ly) +
      (gp ? salesKpi('GP% ' + cy + ' · company', ssumPct(D.gpC), ly + ': ' + ssumPct(D.gpL) + ' · ' + (D.gpC != null && D.gpL != null ? ((D.gpC - D.gpL) * 100 >= 0 ? '+' : '−') + Math.abs((D.gpC - D.gpL) * 100).toFixed(2) + ' pts' : '')) : '') + '</div>' : '') +
    (canSeeAcc('salessum.graph') ? '<section class="dash-card wide ssum-perf"><h3>Monthly Performance <span>' + dashEsc(D.store) + (ssumView === 'gp' ? ' · GP% is the company\'s, whichever store is picked' : ' · Net Sales by month') + '</span></h3>' +
      '<div class="dash-seg ssum-seg" id="ssumViewSeg" role="group" aria-label="Graph">' + [['net', 'Net Sales'], ['gp', 'Gross Profit %']].filter(([k]) => gp || k === 'net').map(([k, l]) => '<button type="button" data-v="' + k + '" class="' + (ssumView === k ? 'on' : '') + '">' + l + '</button>').join('') + '</div>' +
      ssumChart(D) + '</section>' : '') +
    (canSeeAcc('salessum.table') ? '<section class="dash-card wide tone-pos dash-bands"><h3>' + (IS_OC ? 'OC Home' : '2XL Home') + ': monthly store sales summary, ' + cy + ' <span>' + dashEsc(D.store) + ' · Net Sales by month · click a month to mark it in the graph</span></h3>' +
    '<div class="band-wrap"><table class="dash-table band-table sales-table sales-msum" data-hide-cols="salessum"><thead><tr><th class="l">Monthly sales</th><th data-k="cy"><i class="ssum-key" style="background:' + SSUM_CUR + '"></i>' + cy + '</th><th data-k="ly"><i class="ssum-key" style="background:' + SSUM_PREV + '"></i>' + ly + '</th><th data-k="var">Var %</th>' + col('gpcy', '<th class="band-split" data-k="gpcy"><i class="ssum-key" style="background:' + SSUM_CUR + '"></i>GP% : ' + cy + '</th>') + col('gply', '<th data-k="gply"><i class="ssum-key" style="background:' + SSUM_PREV + '"></i>GP% : ' + ly + '</th>') + '</tr></thead><tbody>' +
      rows + '<tr class="band-total sales-grand"><td class="l"><b>Total</b></td><td><b>' + salesMoney(D.tc) + '</b></td><td><b>' + salesMoney(D.tl) + '</b></td>' + vr(ssumVar(D.tc, D.tl)) +
      col('gpcy', '<td class="band-split"><b>' + ssumPct(D.gpC) + '</b></td>') + col('gply', '<td><b>' + ssumPct(D.gpL) + '</b></td>') + '</tr></tbody></table></div></section>' : '');
}

function renderSalesSum(){
  const root = document.getElementById('ssumRoot');
  if(!root) return;
  root.innerHTML =
    dashHead('Sales Summary', (IS_OC ? 'OC Home' : '2XL Home') + ' monthly store sales summary') +
    '<div class="band-period sales-controls"><label>Store<select id="salesSumStore"><option value="">Total</option>' +
      SALES_STORE_NAMES.map(([c, n]) => '<option value="' + c + '"' + (c === salesSumStore ? ' selected' : '') + '>' + dashEsc(n) + '</option>').join('') + '</select></label></div>' +
    salesSummaryMonthsHtml();
  root.querySelector('#salesSumStore').addEventListener('change', e => { salesSumStore = e.target.value; renderSalesSum(); });
  root.querySelectorAll('#ssumViewSeg button').forEach(b => b.addEventListener('click', () => { ssumView = b.dataset.v; renderSalesSum(); }));
  // the same month picked in the graph or the table, again to clear; kept across store and graph switches
  const pick = m => { ssumMonth = ssumMonth === m ? null : m; renderSalesSum(); };
  accHideCols(root);   // Page Access columns
  const box = root.querySelector('.ssum-chart-box');
  if(box) box.addEventListener('click', e => { const h = e.target.closest('.hit'); if(h) pick(Number(h.dataset.m)); });
  // zoom, window size, side menu: redraw the graph alone at its new width
  if(box) fitWatch(box, ssumW, w => {
    ssumW = w;
    const t = document.createElement('div');
    t.innerHTML = ssumChart(ssumData());
    box.replaceChildren(t.querySelector('.ssum-chart'));
  });
  root.querySelectorAll('table.sales-msum tbody tr[data-m]').forEach(tr => tr.addEventListener('click', () => pick(Number(tr.dataset.m))));
  if(!root.dataset.tips){ root.dataset.tips = '1'; salesWireTips(root); }
}

/* Net Sales, COGS, Cont % and Margin % by month, four lines per department.
     Cont Yr   the line's year against its category
     Cont %    each month's share of the line's year, on Net Sales or COGS (the toggle)
     Margin %  (Net Sales - COGS) / Net Sales, month by month; leaves consignment
               sales out of both unless switched to include them
   Category / Department narrow it, as the full list runs long. */
const SALES_MG_DEFAULTS = { cat: '', dept: '', on: 'net', last: false, cons: false, lvl: 'dept' };
let salesMg = { ...SALES_MG_DEFAULTS };
// By Category / Department / Group / Sub Group / PUDA (30-Nov-2026, as the SIM PIM buttons).
// Category and Department come from sales-dept.js as before; the finer levels add up the
// items' own sales (SALES_VALUES), which agree with the department figures to a few dirhams.
const SALES_MG_LEVELS = [['cat', 'Category'], ['dept', 'Department'], ['group', 'Group', 'Group Desc'], ['sub', 'Sub Group', 'Sub Group Desc'], ['puda', 'PUDA', 'PUDA Desc']];
function salesMgItemRows(C, field){
  const y0 = (C.cy - 2024) * 12, MK = ['mCur', 'mPrev', 'mCurN', 'mPrevN', 'mCurCG', 'mCurCN', 'mPrevCG', 'mPrevCN'];
  const by = {};   // category code -> name -> row
  ITEMS.concat(SALES_ONLY_ITEMS).forEach(it => {
    const c = salesCatOf(it['Catg Code'], it['Department Desc']);
    if(!SALES_SCOPES[salesScope].cats.includes(c) || (salesMg.dept && it['Department Desc'] !== salesMg.dept)) return;
    const sv = SALES_VALUES[it['Item Code']];
    if(!sv) return;
    const name = String(it[field] || '').trim() || '(blank)', g = by[c] || (by[c] = {});
    const R = g[name] || (g[name] = Object.assign({ name }, ...MK.map(k => ({ [k]: Array(12).fill(0) }))));
    sv.forEach(s => {
      const cur = s[0] >= y0 && s[0] < y0 + 12, prev = s[0] >= y0 - 12 && s[0] < y0;
      if(!cur && !prev) return;
      const m = s[0] - (cur ? y0 : y0 - 12), p = cur ? 'mCur' : 'mPrev';
      R[p][m] += s[4]; R[p + 'N'][m] += s[6];
      if(s[2]){ R[p + 'CG'][m] += s[4]; R[p + 'CN'][m] += s[6]; }
    });
  });
  // biggest Net Sales of the year shown first, inside each category
  const yr = R => (salesMg.last ? R.mPrevN : R.mCurN).reduce((a, v) => a + v, 0);
  return c => Object.values(by[c] || {}).filter(R => yr(R)).sort((a, b) => yr(b) - yr(a));
}
function salesMonthlyMarginHtml(C, partial){
  const year = salesMg.last ? C.cy - 1 : C.cy, kN = salesMg.last ? 'mPrevN' : 'mCurN', kG = salesMg.last ? 'mPrev' : 'mCur';
  const kCN = salesMg.last ? 'mPrevCN' : 'mCurCN', kCG = salesMg.last ? 'mPrevCG' : 'mCurCG';
  const mark = salesMg.last ? -1 : partial, sum = a => a.reduce((s, v) => s + v, 0);
  const cat = C.cats.find(c => c.code === salesMg.cat), cats = cat ? [cat] : C.cats;
  const dept = cats.flatMap(c => c.list).find(R => R.name === salesMg.dept);
  // COGS & Margin AED switched off: the same table with the COGS row left out
  const nc = salesNoCogs(), onNet = nc || salesMg.on === 'net';
  const onLabel = onNet ? 'Net Sales' : 'COGS';
  const lines = (catName, name, o, base, cls) => {
    const n = o[kN], g = o[kG], on = onNet ? n : g, onYear = sum(on);
    const mN = salesMg.cons ? n : n.map((v, m) => v - o[kCN][m]), mG = salesMg.cons ? g : g.map((v, m) => v - o[kCG][m]);
    const td = v => '<td>' + v + '</td>';
    const tr = (sub, label, yr, cells, end) => '<tr class="mg-line' + (sub ? ' mg-sub' : '') + (end ? ' mg-end' : '') + (cls ? ' ' + cls : '') + '"><td class="sales-cat">' + (sub ? '' : dashEsc(catName)) + '</td><td class="l">' + (sub ? dashEsc(label) : '<b>' + dashEsc(name) + '</b><small>' + dashEsc(label) + '</small>') + '</td>' + td(yr) + cells + '</tr>';
    return tr(false, 'Net Sales', salesPct(sum(n), sum(base[kN]), 0), n.map(v => td(salesMoney(v))).join('') + td('<b>' + salesMoney(sum(n)) + '</b>')) +
      (nc ? '' : tr(true, 'COGS', salesPct(sum(g), sum(base[kG]), 0), g.map(v => td(salesMoney(v))).join('') + td('<b>' + salesMoney(sum(g)) + '</b>'))) +
      tr(true, 'Cont % on ' + onLabel, '', on.map(v => td(v ? salesPct(v, onYear, 1) : '–')).join('') + td(salesPct(onYear, onYear, 0))) +
      tr(true, 'Margin %', '', mN.map((v, m) => v ? salesMarginCell(v - mG[m], v) : td('–')).join('') + salesMarginCell(sum(mN) - sum(mG), sum(mN)), true);
  };
  const catOf = cats.find(c => c.list.includes(dept)) || {};
  const lvl = SALES_MG_LEVELS.find(([k]) => k === salesMg.lvl) || SALES_MG_LEVELS[1];
  const grand = cat ? '' : lines(SALES_SCOPES[salesScope].label, 'Total', C.T, C.T, 'band-total sales-grand');
  let body;
  if(lvl[0] === 'cat') body = (dept ? lines(catOf.name, dept.name, dept, catOf.T) : cats.map(c => lines(c.name, c.name, c.T, C.T)).join('') + grand);
  else if(lvl[2]){
    // a department picked: its rows, then that department's total
    const rowsOf = salesMgItemRows(C, lvl[2]);
    body = (dept ? [catOf] : cats).map(c => rowsOf(c.code).map(R => lines(c.name, R.name, R, c.T)).join('') +
      (dept ? lines(c.name, dept.name + ' Total', dept, c.T, 'band-total') : lines(c.name, 'Total', c.T, c.T, 'band-total'))).join('') + (dept ? '' : grand);
  }
  else body = dept ? lines(catOf.name, dept.name, dept, catOf.T)
    : cats.map(c => c.list.map(R => lines(c.name, R.name, R, c.T)).join('') + lines(c.name, 'Total', c.T, c.T, 'band-total')).join('') + grand;
  const pick = (id, cur, opts, all) => '<select id="' + id + '"><option value="">' + all + '</option>' + opts.map(([v, l]) => '<option value="' + dashEsc(v) + '"' + (v === cur ? ' selected' : '') + '>' + dashEsc(l) + '</option>').join('') + '</select>';
  const seg = (id, opts, cur) => '<div class="dash-seg" id="' + id + '">' + opts.map(([v, l]) => '<button type="button" data-v="' + v + '" class="' + (v === cur ? 'on' : '') + '">' + dashEsc(l) + '</button>').join('') + '</div>';
  return '<section class="dash-card wide tone-pos dash-bands"><h3>' + (nc ? 'Net Sales and margin by month, ' : 'Net Sales, COGS and margin by month, ') + year + ' <span>all stores' + dashEsc(SALES_SCOPES[salesScope].note) + '</span></h3>' +
    '<div class="band-period sales-filters mg-controls"><div class="sales-ctl"><span>Show</span>' + seg('salesMgLvl', SALES_MG_LEVELS.map(([k, l]) => [k, 'By ' + l]), lvl[0]) + '</div><label>Category' + pick('salesMgCat', salesMg.cat, C.cats.map(c => [c.code, c.name]), 'All') + '</label>' +
      '<label>Department' + pick('salesMgDept', dept ? dept.name : '', cats.flatMap(c => c.list).map(R => [R.name, R.name]), 'All') + '</label>' +
      (nc ? '' : '<div class="sales-ctl"><span>Cont % on</span>' + seg('salesMgOn', [['net', 'Net Sales'], ['cogs', 'COGS']], salesMg.on) + '</div>') +
      '<div class="sales-ctl"><span>Margin %</span>' + seg('salesMgCons', [['0', 'Without consignment'], ['1', 'With consignment']], salesMg.cons ? '1' : '0') + '</div>' +
      '<div class="sales-ctl"><span>Year</span>' + seg('salesMgYear', [['0', String(C.cy)], ['1', String(C.cy - 1)]], salesMg.last ? '1' : '0') + '</div></div>' +
    '<div class="band-wrap"><table class="dash-table band-table sales-table has-cat mg-table"><thead><tr><th class="sales-cat">Category</th><th class="l">' + dashEsc(lvl[1]) + '</th><th>Cont Yr</th>' +
      MONTHS.map((m, i) => '<th>' + m + (i === mark ? '*' : '') + '</th>').join('') + '<th>Year</th></tr></thead><tbody>' + body + '</tbody></table></div>' +
    '<p class="band-period-note sales-foot">Cont Yr: the line’s year against its category · Cont %: each month’s share of the year, on ' + onLabel + ' · Margin %: (Net Sales − COGS) ÷ Net Sales, ' + (salesMg.cons ? 'with consignment sales' : 'without consignment sales') + (nc ? ' · Net Sales lines always include them' : ' · Net Sales and COGS lines always include them') +
      (mark >= 0 ? ' · * ' + MONTHS[mark] + ' runs to ' + dashEsc(dashDate(SALES_AS_OF)) : '') + '.</p></section>';
}
function salesSummaryHtml(){
  const C = salesCompute(), per = MONTHS[0] + (C.to ? '–' + MONTHS[C.to] : ''), SC = SALES_SCOPES[salesScope], scopeEsc = dashEsc(SC.label);
  // one month across the categories shown, for the month chart
  const sumMonth = m => { const f = k => ({ net: C.cats.reduce((a, c) => a + c.months[m][k].net, 0) }); return { cur: f('cur'), prev: f('prev'), fy: f('fy') }; };
  const pct = salesPct, growth = salesGrowth, money = salesMoney, ranks = salesRanks;
  const nc = salesNoCogs(), nb = salesBlockCols();
  const block = (b, base, rank) => (nc ? '' : '<td class="band-split">' + money(b.cost) + '</td>') + '<td' + (nc ? ' class="band-split"' : '') + '>' + money(b.rsp) + '</td><td><b>' + money(b.net) + '</b></td>' + salesMarginCell(b.net - b.cost, b.net) + '<td>' + pct(b.net, base, 0) + '</td><td>' + (rank || '') + '</td>';
  const rowCells = (R, base, rk) => growth(R.cur.net, R.prev.net) + block(R.cur, base.cur.net, rk && rk.cur(R)) + block(R.prev, base.prev.net, rk && rk.prev(R)) + block(R.fy, base.fy.net, rk && rk.fy(R)) + growth(R.cur.net, R.fy.net);
  const summary = C.cats.map(c => {
    const rk = { cur: ranks(c.list, 'cur'), prev: ranks(c.list, 'prev'), fy: ranks(c.list, 'fy') };
    const catTd = '<td class="sales-cat">' + dashEsc(c.name) + '</td>';
    return c.list.map(R => '<tr>' + catTd + '<td class="l">' + dashEsc(R.name) + '</td>' + rowCells(R, c.T, rk) + '</tr>').join('') +
      '<tr class="band-total">' + catTd + '<td class="l"><b>Total</b></td>' + rowCells(c.T, c.T) + '</tr>';
  }).join('') + '<tr class="band-total sales-grand"><td class="sales-cat">' + scopeEsc + '</td><td class="l"><b>Total</b></td>' + rowCells(C.T, C.T) + '</tr>';
  const rankBy = salesRankBy;
  const catRank = rankBy(C.cats.map(c => c.T));
  const byMonth = salesSection('Categories', 3 * nb + 3) + C.cats.map(c => '<tr><td class="l">' + dashEsc(c.name) + '</td>' + rowCells(c.T, C.T, catRank) + '</tr>').join('') +
    '<tr class="band-total sales-grand"><td class="l"><b>' + scopeEsc + ' Total</b></td>' + rowCells(C.T, C.T) + '</tr>' +
    C.cats.map(c => {
      const rk = rankBy(c.months);
      return salesSection(c.name + ' by month', 3 * nb + 3) + c.months.map(M => '<tr><td class="l">' + dashEsc(M.name) + '</td>' + rowCells(M, c.T, rk) + '</tr>').join('') +
        '<tr class="band-total"><td class="l"><b>' + dashEsc(c.name) + ' Total</b></td>' + rowCells(c.T, c.T) + '</tr>';
    }).join('');
  const blockHead = (nc ? '' : '<th class="band-split" data-k="cost">Sales Cost</th>') + '<th' + (nc ? ' class="band-split"' : '') + ' data-k="rsp">RSP Sales</th><th data-k="net">Net Sales</th><th data-k="margin">Margin %</th><th data-k="cont">Cont %</th><th data-k="rank">Rank</th>';
  const partial = C.cy === 2024 + Math.floor(SALES_LAST_MONTH / 12) && SALES_LAST_MONTH % 12 > C.lastTo ? SALES_LAST_MONTH % 12 : -1;
  const summaryTable = (first, body, hasCat) => '<div class="band-wrap"><table class="dash-table band-table sales-table' + (hasCat ? ' has-cat' : '') + '" data-hide-cols="sales"><thead><tr class="band-grp">' + (hasCat ? '<th></th>' : '') + '<th></th><th></th><th colspan="' + nb + '" class="band-split" data-k="cy">Sales L-4-L · ' + dashEsc(per) + ' ' + C.cy + '</th><th colspan="' + nb + '" class="band-split" data-k="ly">Sales L-4-L · ' + dashEsc(per) + ' ' + (C.cy - 1) + '</th><th colspan="' + (nb + 1) + '" class="band-split" data-k="ytd">YTD Sales · Jan–Dec ' + (C.cy - 1) + '</th></tr>' +
      '<tr>' + (hasCat ? '<th class="sales-cat">Category</th>' : '') + '<th class="l">' + first + '</th><th data-k="l4l">L4L Growth</th>' + blockHead + blockHead + blockHead + '<th data-k="ytdg">YTD Growth</th></tr></thead><tbody>' + body + '</tbody></table></div>';
  const T = C.T;
  // After the charts, one table at a time, switched by boxes as on the Stock Dashboard
  const thisYear = T.mCurN.reduce((a, v) => a + v, 0), deptCount = C.cats.reduce((a, c) => a + c.list.length, 0);
  // the department and month boxes show no count, only their note (user, 8-Dec-2026)
  const views = [
    { id: 'margin', title: nc ? 'Net Sales and margin by month' : 'Net Sales, COGS and margin by month', value: dashCompact(thisYear), note: 'Net Sales ' + C.cy + ' so far, month by month', html: () => salesMonthlyMarginHtml(C, partial) },
    { id: 'dept', title: 'Sales by department', value: '', note: 'Departments, ' + per + ' ' + C.cy + ' against ' + (C.cy - 1), html: () => '<section class="dash-card wide tone-pos dash-bands"><h3>Sales by department <span>' + dashEsc(per) + ' ' + C.cy + ' and ' + (C.cy - 1) + ', then full year ' + (C.cy - 1) + '</span></h3>' + summaryTable('Department', summary, true) + '</section>' },
    { id: 'month', title: 'Sales by month', value: '', note: (C.cats.length === 1 ? 'Category' : 'Categories') + ' month by month, against ' + (C.cy - 1), html: () => '<section class="dash-card wide tone-pos dash-bands"><h3>Sales by month <span>' + dashEsc(per) + ' ' + C.cy + ' and ' + (C.cy - 1) + ', then full year ' + (C.cy - 1) + '</span></h3>' + summaryTable('Month', byMonth) + '</section>' },
  ].filter(Boolean);
  for(let i = views.length - 1; i >= 0; i--) if(!views[i] || !canSeeAcc('sales.' + views[i].id)) views.splice(i, 1);   // Page Access
  if(views.length && !views.some(v => v.id === salesSummaryView)) salesSummaryView = views[0].id;
  return salesReportHead(SC.label + ' Sales Summary', SC.sub + ' · ' + salesPerLabel(C) + ' against last year') +
    '<div class="dash-kpis">' + salesKpiJoin(salesKpi(SC.label + ' Net Sales', dashCompact(T.cur.net), salesPerLabel(C), '', 'AED ' + dashInt(T.cur.net)), salesGrowthKpi('L-4-L Growth', T.cur.net, T.prev.net, 'on the same months last year'),
      salesGrowthKpi('YTD Growth', T.cur.net, T.fy.net, 'against all of ' + (C.cy - 1) + ', ' + dashCompact(T.fy.net) + ' Net'),
      salesKpi('Margin', pct(T.cur.net - T.cur.cost, T.cur.net, 1), 'was ' + pct(T.prev.net - T.prev.cost, T.prev.net, 1) + ' last year')) + '</div>' +
    // The graphs sit above the tables, or beside them on a wide screen (CSS)
    '<div class="sales-sum-split"><div class="sales-sum-main">' +
    '<h2 class="dash-h">Tables <span class="dash-note">Click the boxes below to switch between the ' + views.length + ' tables.</span></h2>' +
    '<div class="dash-tiles sales-view-tiles">' + views.map(v => '<button type="button" class="dash-tile sales-view' + (v.id === salesSummaryView ? ' on' : '') + '" data-view="' + v.id + '"><span class="dash-tile-k">' + dashEsc(v.title) + '</span>' + (v.value ? '<span class="dash-tile-v">' + dashEsc(v.value) + '</span>' : '') + '<span class="dash-tile-n">' + dashEsc(v.note) + '</span></button>').join('') + '</div>' +
    (views.length ? views.find(v => v.id === salesSummaryView).html() : '<p class="dash-empty">No tables here are switched on for you.</p>') + '</div>' +
    '<div class="dash-grid sales-charts">' +
      salesChartCard('Net Sales by month', SC.label + ', this year vs last', salesLineChart(MONTHS, [{ name: String(C.cy), color: '--chart-a', vals: MONTHS.map((_, m) => C.cats.reduce((a, c) => a + c.months[m].cur.net, 0)) }, { name: String(C.cy - 1), color: '--chart-b', vals: salesLyLine(salesPeriod(), sumMonth)[0] }], salesLyLine(salesPeriod(), sumMonth)[1])) +
      salesChartCard('L-4-L Growth by department', per + ' ' + C.cy + ' vs ' + (C.cy - 1) + ', best first', salesGrowthBars(salesGrowthRows(C.cats.flatMap(c => c.list)))) +
    '</div></div>';
}
/* ---------- Compare: up to 6 of anything against each other, over any months ----------
   Compare PUDA v PUDA, vendor v vendor, store v store and so on, inside the Show
   me filters, on any measure, against an earlier period. Top down: the answer in
   words, a scorecard per pick, the chart, what moved it, the biggest movers, the numbers.
     Item sales (SALES_VALUES) hold no store and the store sales (SALES_DEPT_ROWS)
     hold no item or units, so Store takes only the Category, Department and KAF/WOS
     filters, and has no Units, Discount % or Avg price.
     Sales are monthly on file: there is no day-level data. Per day = the period's
     figure / its days (the running month counts only to SALES_AS_OF).
     Margin leaves consignment sales out, as on the other wide reports; values keep them. */
const CMP_DIMS = [
  ['puda', 'PUDA', it => it['PUDA Desc']], ['dept', 'Department', it => it['Department Desc']], ['cat', 'Category', it => it['Category']],
  ['group', 'Group', it => it['Group Desc']], ['vendor', 'Vendor', it => it['Vendor Code']], ['plan', 'Plan Code (CPC)', it => dashPlan(it)],
  ['range', 'Range', it => it['Range Name']], ['life', 'Lifestyle', it => it['Lifestyle']], ['event', 'Event', it => it['Event']], ['pp', 'Price Point', it => it['Price Point']],
  ['item', 'Item', it => it['Item Code']], ['band', 'Discount band', null], ['store', 'Store', null],
];
const CMP_MEASURES = [
  ['net', 'Net Sales'], ['qty', 'Units'], ['cost', 'COGS'], ['rsp', 'RSP Sales'], ['gm', 'Margin AED'],
  ['mPct', 'Margin %', true], ['disc', 'Discount %', true], ['asp', 'Avg price', true],
];   // third value: a ratio, so it can't be added up, shared or put per day
const CMP_SHOW = [['value', 'Actual'], ['perday', 'Per day'], ['running', 'Running total'], ['share', 'Share of all'], ['growth', 'Growth']];
// Against: like for like = the same months a year back; All = the whole calendar year before the period's end.
// Per period (chart, monthly growth) both use the same month a year back; All changes the totals only.
const CMP_VS = [['ly', 'Like for like'], ['fy', 'All']];
const cmpVsText = () => cmp.vs === 'fy' ? 'all of ' + (2023 + Math.floor(cmp.to / 12))
  : 'the same months last year' + (cmpLy() >= 0 && cmp.from <= cmpLy() && cmp.to >= cmpLy() ? ' (1–' + dashDate(SALES_LY_TO) + ')' : '');
const CMP_MAX = 10, CMP_F = ['qty', 'cost', 'rsp', 'net', 'disc', 'cCost', 'cNet'], CMP_GROWTH_CLIP = 300;
const CMP_COLORS = Array.from({ length: CMP_MAX }, (_, i) => '--cmp-' + (i + 1));
let cmp = { dim: 'puda', picks: [], auto: true, measure: 'net', show: 'value', from: null, to: null, grain: 'm', vs: 'ly', scope: { ...DASH_SCOPE_DEFAULTS }, amb: null, filtersOpen: false, earlierLines: false };
const CMP_SLOT = { get: () => cmp.scope, set: s => { cmp.scope = s; }, getAmb: () => cmp.amb, setAmb: a => { cmp.amb = a; } };
const cmpMeasure = () => CMP_MEASURES.find(m => m[0] === cmp.measure);
const cmpMonths = () => SALES_LAST_MONTH + 1;
const cmpPartial = () => SALES_AS_OF >= dashMonthEnd(SALES_LAST_MONTH) ? -1 : SALES_LAST_MONTH;
// Running month: like for like takes the same month last year only up to the same day.
// Those figures sit in one extra month slot after the real ones (index cmpMonths()).
// cmpLy() = the running month when that's on file, else -1.
const cmpLy = () => cmpPartial() >= 12 && typeof SALES_LY_TO !== 'undefined' && SALES_LY_TO ? cmpPartial() : -1;
const cmpDays = m => m === cmpPartial() || m === cmpMonths() ? Number(SALES_AS_OF.slice(8, 10)) : new Date(Date.UTC(2024 + Math.floor(m / 12), m % 12 + 1, 0)).getUTCDate();
// value -> 7 numbers a month, for the whole filter (remembered: this is the slow part)
let cmpCache = { key: '', data: null };
function cmpData(){
  const key = cmp.dim + JSON.stringify(cmp.scope);
  if(cmpCache.key === key) return cmpCache.data;
  const M = cmpMonths(), N = CMP_F.length, sc = cmp.scope, vals = new Map(), all = new Float64Array((M + 1) * N), desc = {};   // + 1: last year to the day (cmpLy)
  const stock = cmp.dim === 'store' || cmp.dim === 'band' ? null : new Map();   // value -> stock at cost, last 3 complete months' COGS
  const ly = cmpLy() >= 0;
  const add = (v, m, f) => {
    if(m > M) return;
    let a = vals.get(v);
    if(!a){ a = new Float64Array((M + 1) * N); vals.set(v, a); }
    f.forEach((x, i) => { a[m * N + i] += x; all[m * N + i] += x; });
  };
  if(cmp.dim === 'store'){
    SALES_DEPT_ROWS.forEach(r => {
      const d = SALES_DEPTS[r[0]];
      if(!inCatGroup(d[0], sc.grp) || !scopeFieldMatch(d[1], sc.cat) || !scopeFieldMatch(d[3], sc.dept)) return;
      add(SALES_STORES[r[1]], r[2], [0, r[3], r[4], r[5], 0, r[6] || 0, r[7] || 0]);
    });
    if(ly && typeof SALES_DEPT_LYTD !== 'undefined') SALES_DEPT_LYTD.forEach(r => {
      const d = SALES_DEPTS[r[0]];
      if(!inCatGroup(d[0], sc.grp) || !scopeFieldMatch(d[1], sc.cat) || !scopeFieldMatch(d[3], sc.dept)) return;
      add(SALES_STORES[r[1]], M, [0, r[2], r[3], r[4], 0, r[5] || 0, r[6] || 0]);
    });
  } else {
    const keyOf = (CMP_DIMS.find(d => d[0] === cmp.dim) || [])[2];
    const done = salesPeriod().done;
    ITEMS.concat(SALES_ONLY_ITEMS).forEach(it => {
      if(!dashItemInScope(it, sc)) return;
      const rows = SALES_VALUES[it['Item Code']] || [];
      if(cmp.dim === 'item') desc[it['Item Code']] = it['Description'] || '';
      const own = keyOf ? keyOf(it) || '(blank)' : null;
      if(stock){
        const st = stock.get(own) || { cost: 0, cogs3: 0 };
        stock.set(own, st);
        if(!it._salesOnly) st.cost += Math.max(0, Number(it['SOH']) || 0) * (Number(it['L-Cost (Aed)']) || 0);
        if(dashPlan(it) !== 'U') rows.forEach(s => { if(s[0] > done - 3 && s[0] <= done) st.cogs3 += s[4]; });
      }
      rows.forEach(s => add(own == null ? DASH_DISC_BANDS[s[1]] : own, s[0], [s[3], s[4], s[5], s[6], s[7] || 0, s[2] ? s[4] : 0, s[2] ? s[6] : 0]));
      if(ly) (SALES_VALUES_LYTD[it['Item Code']] || []).forEach(s => add(own == null ? DASH_DISC_BANDS[s[0]] : own, M, [s[2], s[3], s[4], s[5], s[6] || 0, s[1] ? s[3] : 0, s[1] ? s[5] : 0]));
    });
  }
  cmpCache = { key, data: { vals, all, desc, stock } };
  return cmpCache.data;
}
function cmpLabel(v, D){
  if(cmp.dim === 'vendor') return canSeeAcc('compare.vendorname') && VENDOR_CODE_TO_NAME[v] ? v + ' — ' + VENDOR_CODE_TO_NAME[v] : v;
  if(cmp.dim === 'life') return v === '(blank)' ? v : lifestyleLabel(v);
  if(cmp.dim === 'item') return v + (D.desc[v] ? ' — ' + D.desc[v] : '');
  if(cmp.dim === 'store') return (SALES_STORE_NAMES.find(s => s[0] === v) || [, v])[1];
  return v;
}
function cmpSum(a, ms){
  const b = { qty: 0, cost: 0, rsp: 0, net: 0, disc: 0, cCost: 0, cNet: 0, days: 0 };
  ms.forEach(m => { CMP_F.forEach((f, i) => { b[f] += a[m * CMP_F.length + i]; }); b.days += cmpDays(m); });
  return b;
}
function cmpVal(b, k){
  const n = b.net - b.cNet;
  return k === 'gm' ? n - (b.cost - b.cCost)
    : k === 'mPct' ? (n ? (n - (b.cost - b.cCost)) / n * 100 : null)
    : k === 'disc' ? (b.rsp ? b.disc / b.rsp * 100 : null)
    : k === 'asp' ? (b.qty ? b.net / b.qty : null)
    : b[k];
}
function cmpBuckets(){
  const out = [], partial = cmpPartial();
  for(let m = cmp.from; m <= cmp.to; m++){
    const y = 2024 + Math.floor(m / 12), key = cmp.grain === 'm' ? m : cmp.grain === 'q' ? y * 10 + Math.floor(m % 12 / 3) : y;
    let b = out[out.length - 1];
    if(!b || b.key !== key){
      b = { key, ms: [], label: cmp.grain === 'm' ? dashMonthLabel(m) : cmp.grain === 'q' ? 'Q' + (Math.floor(m % 12 / 3) + 1) + " '" + String(y).slice(-2) : String(y) };
      out.push(b);
    }
    b.ms.push(m);
    if(m === partial) b.star = true;
  }
  // a year back; the running month maps to last year's same month only to the same day
  const shift = 12, ly = cmpLy(), back = m => m === ly ? cmpMonths() : m - shift;
  out.forEach(b => { b.pm = b.ms[0] - shift >= 0 ? b.ms.map(back) : null; });
  const allMs = out.flatMap(b => b.ms), y0 = (Math.floor(cmp.to / 12) - 1) * 12;
  const allPm = cmp.vs === 'fy' ? (y0 >= 0 ? Array.from({ length: 12 }, (_, i) => y0 + i) : null)
    : allMs[0] - shift >= 0 ? allMs.map(back) : null;
  return { list: out, shift, allMs, allPm };
}
// what one cell shows for this measure and Show choice
function cmpShown(b, allB, prevB){
  const k = cmp.measure, v = cmpVal(b, k), ratio = cmpMeasure()[2];
  if(v == null) return null;
  if(cmp.show === 'perday') return b.days ? v / b.days : null;
  if(cmp.show === 'share'){ const t = cmpVal(allB, k); return t ? v / t * 100 : null; }
  if(cmp.show === 'growth'){
    const p = prevB ? cmpVal(prevB, k) : null;
    return p == null ? null : ratio ? v - p : p > 0 ? (v / p - 1) * 100 : null;
  }
  return v;
}
// one row: the shown figure per period, the same for the earlier period, and over all of it
function cmpRow(a, allA, B){
  const running = cmp.show === 'running';
  let run = 0, prun = 0;
  const vals = B.list.map(b => { const v = cmpShown(cmpSum(a, b.ms), cmpSum(allA, b.ms), b.pm && cmpSum(a, b.pm)); if(!running) return v; run += v || 0; return run; });
  const prev = B.shift && cmp.show !== 'growth' ? B.list.map(b => {
    if(!b.pm) return null;
    const v = cmpShown(cmpSum(a, b.pm), cmpSum(allA, b.pm), null);
    if(!running) return v; prun += v || 0; return prun; }) : null;
  const T = cmpSum(a, B.allMs), P = B.allPm ? cmpSum(a, B.allPm) : null;
  const total = cmpShown(T, cmpSum(allA, B.allMs), P);
  const prevTotal = P && cmp.show !== 'growth' ? cmpShown(P, cmpSum(allA, B.allPm), null) : null;
  return { a, vals, prev, T, P, total, prevTotal };
}
function cmpFmt(v){
  if(v == null || !isFinite(v)) return '—';
  const ratio = cmpMeasure()[2], m = cmp.measure;
  if(cmp.show === 'growth') return (v > 0 ? '+' : '') + v.toFixed(1) + (ratio ? ' pts' : '%');
  if(cmp.show === 'share' || m === 'mPct' || m === 'disc') return v.toFixed(1) + '%';
  if(m === 'asp') return v.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  if(cmp.show === 'perday' && m === 'qty') return v.toFixed(1);
  return dashInt(v);
}
const cmpAxisFmt = v => cmp.show === 'growth' || cmp.show === 'share' || cmp.measure === 'mPct' || cmp.measure === 'disc' ? v.toFixed(Number.isInteger(v) ? 0 : 1) + (cmp.show === 'growth' && cmpMeasure()[2] ? '' : '%')
  : cmp.measure === 'asp' ? dashInt(v) : dashCompact(v);
function cmpLineChart(labels, series, width){   // series: { name, color, vals, dash }; a null leaves a gap; huge growth is pinned to the top
  const W = Math.max(560, width), H = Math.round(Math.min(440, Math.max(340, W * 0.44))), L = 62, Rt = 14, Tp = 14, B = 26, clip = cmp.show === 'growth' && !cmpMeasure()[2];
  const seen = series.flatMap(s => s.vals).filter(v => v != null).map(v => clip ? Math.min(v, CMP_GROWTH_CLIP) : v);
  const pinZero = true;   // bars always stand on 0
  let lo = seen.length ? Math.min(...seen, ...(pinZero ? [0] : [])) : 0, hi = seen.length ? Math.max(...seen, ...(pinZero ? [0] : [])) : 1;
  if(hi === lo) hi = lo + 1;
  const raw = (hi - lo) / 5, mag = Math.pow(10, Math.floor(Math.log10(raw))), tick = [1, 2, 2.5, 5, 10].map(k => k * mag).find(t => t >= raw);
  const min = Math.floor(lo / tick) * tick, max = Math.ceil(hi / tick) * tick;
  const x = i => L + (W - L - Rt) * (i + .5) / labels.length, y = v => Tp + (H - Tp - B) * (1 - (v - min) / (max - min));
  let grid = '';
  for(let v = min; v <= max + tick / 2; v += tick){ const z = Math.abs(v) < tick / 1e3; grid += '<line x1="' + L + '" x2="' + (W - Rt) + '" y1="' + y(v) + '" y2="' + y(v) + '" class="' + (z ? 'base' : 'grid') + '"/><text x="' + (L - 8) + '" y="' + (y(v) + 4) + '" class="ax end">' + dashEsc(z ? '0' : cmpAxisFmt(v)) + '</text>'; }
  const every = Math.ceil(labels.length * 46 / (W - L - Rt));
  const xs = labels.map((m, i) => i % every ? '' : '<text x="' + x(i) + '" y="' + (H - 7) + '" class="ax mid">' + dashEsc(m) + '</text>').join('');
  // Grouped bars: one per pick in each period, rising from 0 with a rounded end;
  // an earlier-period series (dash) is drawn as a dark tick across its pick's bar
  const bw = (W - L - Rt) / labels.length, picks = series.filter(s => !s.dash), gw = bw * .78, gap = Math.min(2, gw / picks.length * .3), w = Math.max(1, gw / picks.length - gap);
  const cy = v => y(clip ? Math.min(v, CMP_GROWTH_CLIP) : v), y0 = y(Math.max(min, Math.min(0, max)));
  const lines = picks.map((s, j) => {
    const bx = i => x(i) - gw / 2 + j * (w + gap) + gap / 2, prev = series.find(e => e.dash && e.slot === s.slot);
    let out = '';
    s.vals.forEach((v, i) => {
      if(v == null) return;
      const top = cy(v), h = Math.abs(y0 - top), r = Math.min(4, w / 2, h), up = top <= y0, X = bx(i), e = top;
      if(h > 0) out += '<path class="bar" style="fill:var(' + s.color + ')" d="M' + X + ',' + y0 + 'V' + (up ? e + r : e - r) + 'Q' + X + ',' + e + ' ' + (X + r) + ',' + e + 'H' + (X + w - r) + 'Q' + (X + w) + ',' + e + ' ' + (X + w) + ',' + (up ? e + r : e - r) + 'V' + y0 + 'Z"/>';
    });
    if(prev) prev.vals.forEach((v, i) => { if(v != null) out += '<line class="ev" x1="' + (bx(i) - 1) + '" x2="' + (bx(i) + w + 1) + '" y1="' + cy(v) + '" y2="' + cy(v) + '"/>'; });
    return '<g class="cmp-g" data-s="' + s.slot + '">' + out + '</g>'; }).join('');
  const hits = labels.map((m, i) => '<rect x="' + (x(i) - bw / 2) + '" y="' + Tp + '" width="' + bw + '" height="' + (H - Tp - B) + '" class="hit" data-tip="' + dashEsc(m + '\n' + [...series].sort((a, b) => (b.vals[i] == null ? -Infinity : b.vals[i]) - (a.vals[i] == null ? -Infinity : a.vals[i])).map(s => s.name + ': ' + cmpFmt(s.vals[i])).join('\n')) + '"/>').join('');
  return '<svg class="sales-line" viewBox="0 0 ' + W + ' ' + H + '" role="img">' + grid + xs + lines + hits + '</svg>';
}
const cmpSigned = v => (v < 0 ? '−' : '+') + dashCompact(Math.abs(v));
const cmpArrow = v => v < 0 ? '▼' : '▲';
// Months of stock at the last 3 complete months' COGS, as on SIM PIM
const cmpSim = (D, v) => { const s = D.stock && D.stock.get(v); return s && s.cogs3 > 0 ? s.cost / (s.cogs3 / 3) : null; };
const cmpSimTone = m => m == null ? '' : m > 12 ? ' bad' : m < 2 ? ' warn' : '';
// The change in Net Sales split in two; they add up to the change exactly.
//   Units = change in units x the earlier avg price; Avg price = the rest (discount, price and mix)
function cmpDrivers(T, P){
  const p0 = P.qty ? P.net / P.qty : T.qty ? T.net / T.qty : 0, vol = (T.qty - P.qty) * p0;
  return { change: T.net - P.net, vol, price: T.net - P.net - vol };
}
// A small this-against-earlier chart for one pick, on its own scale: the shape, not the size
function cmpSpark(r, labels){
  const n = labels.length, W = 220, H = 46, on = r.vals.concat(r.prev || []).filter(v => v != null);
  if(n < 2 || !on.length) return '';
  let lo = Math.min(...on), hi = Math.max(...on);
  if(hi === lo){ hi += 1; lo -= 1; }
  const x = i => 3 + (W - 6) * i / (n - 1), y = v => 4 + (H - 8) * (1 - (v - lo) / (hi - lo));
  const line = (vals, cls, style) => { let seg = [], out = ''; const flush = () => { if(seg.length > 1) out += '<polyline points="' + seg.join(' ') + '" class="' + cls + '" style="' + style + '"/>'; seg = []; };
    vals.forEach((v, i) => { if(v == null) flush(); else seg.push(x(i) + ',' + y(v)); }); flush(); return out; };
  const last = r.vals.map((v, i) => [v, i]).filter(p => p[0] != null).pop();
  const bw = (W - 6) / (n - 1);
  const hits = labels.map((l, i) => '<rect x="' + (x(i) - bw / 2) + '" y="0" width="' + bw + '" height="' + H + '" class="hit" data-tip="' + dashEsc(l + '\n' + cmpFmt(r.vals[i]) + (r.prev ? '\nEarlier: ' + cmpFmt(r.prev[i]) : '')) + '"/>').join('');
  return '<svg class="cmp-spark sales-line" viewBox="0 0 ' + W + ' ' + H + '" role="img">' + (r.prev ? line(r.prev, 'cmp-spark-was', '') : '') + line(r.vals, 'ln', 'stroke:var(' + r.color + ')') +
    (last ? '<circle cx="' + x(last[1]) + '" cy="' + y(last[0]) + '" r="3.5" class="pt" style="fill:var(' + r.color + ')"/>' : '') + hits + '</svg>';
}
// Page Access (stage 2): 'compare.d.<dim>' per Compare choice, 'compare.m.<measure>' per measure
// (COGS + Margin AED replaced the old COGS & Margin AED switch here), 'compare.c.<col>' for the
// table's Share / Margin % / Stock cost + SIM / Best in (also on the cards and in the export).
const cmpCol = k => canSeeAcc('compare.c.' + k);
function cmpHtml(){
  const dims = CMP_DIMS.filter(d => canSeeAcc('compare.d.' + d[0]));
  if(!dims.length) return '<p class="dash-empty">Nothing to compare is switched on for you. Please ask the admin.</p>';
  if(!dims.some(d => d[0] === cmp.dim)){ cmp.dim = dims[0][0]; cmp.picks = []; cmp.auto = true; }
  const P = salesPeriod(), D = cmpData(), last = cmpMonths() - 1;
  // First visit: To = the current month (till date when still running), From = 11 months before
  // (user, 8-Dec-2026; was the last 12 complete months, so To sat on last month)
  if(cmp.from == null){ cmp.from = Math.max(0, last - 11); cmp.to = last; }
  cmp.to = Math.min(cmp.to, last); cmp.from = Math.min(cmp.from, cmp.to);
  const isStore = cmp.dim === 'store', hasStock = D.stock && D.stock.size > 0;
  const measures = CMP_MEASURES.filter(m => (!isStore || !['qty', 'disc', 'asp'].includes(m[0])) && canSeeAcc('compare.m.' + m[0]));
  if(!measures.length) return '<p class="dash-empty">No measure is switched on for you. Please ask the admin.</p>';
  if(!measures.some(m => m[0] === cmp.measure)) cmp.measure = measures[0][0];
  if(cmpMeasure()[2] && !['value', 'growth'].includes(cmp.show)) cmp.show = 'value';
  const B = cmpBuckets(), ranked = [...D.vals.keys()].map(v => [v, cmpSum(D.vals.get(v), B.allMs).net]).sort((a, b) => b[1] - a[1]);
  // Top 10 follows the filters and months until picks are changed by hand; colours stay with the pick
  // cmp.rankAt (30-Nov-2026): that rank and the 9 above it, e.g. 47 -> ranks 38-47; under 10 it's just
  // the top 10, and past the end it stops at the last rank. Empty = the top 10.
  const rankAt = cmp.rankAt ? Math.min(Math.max(cmp.rankAt, CMP_MAX), ranked.length) : 0;
  const winFrom = rankAt ? Math.max(0, rankAt - CMP_MAX) : 0;
  const rankOf = new Map(ranked.map(([v], i) => [v, i + 1]));
  if(cmp.auto) cmp.picks = ranked.slice(winFrom, winFrom + CMP_MAX).map(([v], i) => ({ v, slot: i }));
  const picks = cmp.picks.filter(p => D.vals.has(p.v));
  const rows = picks.map(p => Object.assign(cmpRow(D.vals.get(p.v), D.all, B), { p, name: cmpLabel(p.v, D), color: CMP_COLORS[p.slot] }));
  const sortKey = r => r.total == null ? -Infinity : r.total;
  rows.sort((a, b) => sortKey(b) - sortKey(a));
  const all = cmpRow(D.all, D.all, B), n = B.list.length, partial = B.list.some(b => b.star);
  const dimName = CMP_DIMS.find(d => d[0] === cmp.dim)[1], mName = cmpMeasure()[1], ratio = cmpMeasure()[2];
  const vsLow = cmpVsText();
  const perText = B.list[0].label + (n > 1 ? ' – ' + B.list[n - 1].label : '');
  const hasEarlier = !!B.allPm, showVs = hasEarlier && cmp.show !== 'growth';
  const labels = B.list.map(b => b.label + (b.star ? '*' : ''));
  const margin = r => { const x = r.T.net - r.T.cNet; return x > 0 ? (x - (r.T.cost - r.T.cCost)) / x * 100 : null; };
  const change = r => r.P && r.P.net > 0 ? (r.T.net / r.P.net - 1) * 100 : null;
  const signedPct = v => (v > 0 ? '+' : v < 0 ? '−' : '') + Math.abs(v).toFixed(1) + '%';
  // Heading
  const hero = dashHead('Compare', dashEsc(dimName) + ' vs ' + dashEsc(dimName) + ', ' + dashEsc(perText) + (hasEarlier ? ' against ' + dashEsc(vsLow) : ''));
  // Control bar: what, how much, when, against what. Filters stay folded away until asked for.
  const opt = (arr, cur) => arr.map(([v, l]) => '<option value="' + dashEsc(v) + '"' + (String(v) === String(cur) ? ' selected' : '') + '>' + dashEsc(l) + '</option>').join('');
  const seg = (id, arr, cur, off) => '<div class="dash-seg" id="' + id + '">' + arr.map(([v, l]) => '<button type="button" data-v="' + v + '" class="' + (v === cur ? 'on' : '') + '"' + (off && off(v) ? ' disabled' : '') + '>' + dashEsc(l) + '</button>').join('') + '</div>';
  const monthOpts = Array.from({ length: cmpMonths() }, (_, m) => [m, dashMonthLabel(m) + (m === cmpPartial() ? '*' : '')]);
  const quick = cmpQuick(P), qOn = (quick.find(q => q.from === cmp.from && q.to === cmp.to) || { k: 'custom' }).k;
  const scopeOn = DASH_CHIP_LABELS.flatMap(([k]) => [].concat(cmp.scope[k] || []).map(v => k === 'life' ? lifestyleLabel(v) : v));
  if(cmp.scope.grp) scopeOn.unshift(cmp.scope.grp);
  const controls = '<section class="dash-card wide cmp-bar' + (cmp.filtersOpen ? '' : ' stuck') + '">' +
    '<div class="sales-filters cmp-bar-row">' +
      '<div class="sales-ctl"><span>Narrow</span><button type="button" class="dash-btn ghost cmp-filter-btn' + (scopeOn.length ? ' set' : '') + '" id="cmpFilters"><svg viewBox="0 0 16 16" aria-hidden="true"><path d="M1.5 2h13l-5 6.2V14l-3-1.6V8.2z" fill="currentColor"/></svg>Filters' + (scopeOn.length ? ' (' + scopeOn.length + ')' : '') + ' ' + (cmp.filtersOpen ? '▴' : '▾') + '</button></div>' +
      '<label>Compare<select id="cmpDim">' + opt(dims, cmp.dim) + '</select></label>' +
      '<label>Measure<select id="cmpMeasure">' + opt(measures, cmp.measure) + '</select></label>' +
      '<label>Period<select id="cmpQuick">' + opt(quick.map(q => [q.k, q.l]).concat(qOn === 'custom' ? [['custom', 'Custom']] : []), qOn) + '</select></label>' +
      '<label>From<select id="cmpFrom">' + opt(monthOpts, cmp.from) + '</select></label><label>To<select id="cmpTo">' + opt(monthOpts, cmp.to) + '</select></label>' +
      '<label>Against<select id="cmpVs" title="Like for like: the same months last year. All: the whole of last year.">' + opt(CMP_VS, cmp.vs) + '</select></label>' +
      // Clear all stays here whether the filters are open or folded (21-Dec-2026)
      (scopeOn.length ? '<button type="button" class="dash-btn ghost filters-active-btn cmp-clear-btn" id="dashReset" title="Clear every filter">Clear all</button>' : '') + '</div>' +
    (!cmp.filtersOpen && scopeOn.length ? '<div class="filter-chips dash-chips">' + dashScopeChips(cmp.scope, DASH_CHIP_LABELS, true) + '</div>' : '') + '</section>';
  const filters = cmp.filtersOpen ? dashScopeBar(cmp.scope, cmp.amb, { headless: true, noReset: true, multi: true, listPrefix: 'cmp', baseItems: ITEMS.concat(SALES_ONLY_ITEMS) }) : '';
  if(!D.vals.size) return hero + controls + filters + '<p class="dash-empty">No sales match these filters.</p>';
  // The answer in words, always on Net Sales
  const net = rows.reduce((s, r) => s + r.T.net, 0), allT = all.T.net;
  const leader = [...rows].sort((a, b) => b.T.net - a.T.net)[0];
  const say = [], aed = v => Math.abs(v) >= 1e6 ? (v / 1e6).toFixed(1) + 'M' : dashCompact(v);
  if(leader){
    say.push('<b>' + dashEsc(leader.name) + '</b> leads on Net Sales with <b>AED ' + aed(leader.T.net) + '</b>' + (rows.length > 1 ? '. Together these ' + rows.length + ' make ' + (allT ? (net / allT * 100).toFixed(1) : 0) + '% of all sales here' : '') + '.');
    const moved = rows.filter(r => change(r) != null).sort((a, b) => change(b) - change(a));
    if(moved.length){
      const up = moved.filter(r => change(r) > 0), down = moved.filter(r => change(r) < 0);
      if(up.length) say.push('<b>' + dashEsc(up[0].name) + '</b> is growing fastest (<b>' + signedPct(change(up[0])) + '</b>).');
      if(down.length) say.push('<b>' + dashEsc(down[down.length - 1].name) + '</b> is ' + (down.length === moved.length ? 'falling most' : down.length === 1 ? 'the only one falling' : 'falling most') + ' (<b>' + signedPct(change(down[down.length - 1])) + '</b>).');
      if(!down.length && moved.length > 1) say.push('All of them are up.');
    }
    if(hasStock){
      const sims = rows.map(r => [r, cmpSim(D, r.p.v)]).filter(x => x[1] != null);
      const thin = sims.filter(x => x[1] < 2 && (change(x[0]) == null || change(x[0]) > 0)).sort((a, b) => a[1] - b[1])[0];
      const heavy = sims.filter(x => x[1] > 12).sort((a, b) => b[1] - a[1])[0];
      if(thin) say.push('Watch <b>' + dashEsc(thin[0].name) + '</b>: only <b>' + thin[1].toFixed(1) + ' months</b> of stock.');
      if(heavy) say.push('<b>' + dashEsc(heavy[0].name) + '</b> is heavy on stock at <b>' + heavy[1].toFixed(1) + ' months</b>.');
    }
  }
  const verdict = say.length ? '<p class="cmp-verdict">' + say.join(' ') + '</p>' : '';
  // One scorecard per pick, biggest first, each with this period against the earlier one
  const avail = ranked.filter(([v]) => !picks.some(p => p.v === v)).slice(0, 3000);
  const addRow = '<div class="cmp-list-add">' + (picks.length < CMP_MAX ? '<input id="cmpAdd" list="cmpAddList" placeholder="Add a ' + dashEsc(dimName) + '…" autocomplete="off"><datalist id="cmpAddList">' + avail.map(([v]) => '<option value="' + dashEsc(cmpLabel(v, D)) + '">').join('') + '</datalist>' : '<span class="cmp-add-k">' + CMP_MAX + ' at most</span>') +
    '<button type="button" class="dash-btn ghost" id="cmpTop">Top ' + CMP_MAX + '</button>' + (picks.some(p => p.added) ? '<button type="button" class="dash-btn ghost filters-active-btn" id="cmpClear" title="Take off the ones you added; the top ' + CMP_MAX + ' stay">Remove added</button>' : '') + '</div>';
  // One slim row per pick, so all ten sit level with the chart; the rank turns into × on hover to remove it
  const card = (r, i) => {
    const delta = showVs && r.total != null && r.prevTotal != null ? (ratio ? r.total - r.prevTotal : r.prevTotal > 0 ? (r.total / r.prevTotal - 1) * 100 : null) : null;
    const sim = hasStock ? cmpSim(D, r.p.v) : null, m = margin(r);
    return '<div class="cmp-row" data-focus="' + r.p.slot + '" style="--c:var(' + r.color + ')" title="' + dashEsc(r.name) + '">' +
      '<button type="button" class="cmp-card-x cmp-rank" data-v="' + dashEsc(r.p.v) + '" aria-label="Remove ' + dashEsc(r.name) + '"><b>' + (cmp.rankAt ? rankOf.get(r.p.v) : i + 1) + '</b><i>&times;</i></button>' +
      '<div class="cmp-row-n"><span>' + dashEsc(r.name) + '</span><small>' + [cmpCol('share') ? (allT ? (r.T.net / allT * 100).toFixed(1) + '%' : '—') + ' share' : '', cmpCol('margin') ? (m == null ? '—' : m.toFixed(1) + '%') + ' margin' : '', hasStock && cmpCol('stock') ? 'SIM <b class="sim-m' + cmpSimTone(sim) + '">' + (sim == null ? '—' : sim.toFixed(1)) + '</b>' : ''].filter(Boolean).join(' · ') + '</small></div>' +
      (cmpSpark(r, labels) || '<span></span>') +
      '<div class="cmp-row-v"><b>' + cmpFmt(r.total) + '</b><small class="' + (delta == null ? '' : delta < 0 ? 'down' : 'up') + '">' + (delta == null ? '' : cmpArrow(delta) + ' ' + Math.abs(delta).toFixed(1) + (ratio ? ' pts' : '%')) + '</small></div></div>';
  };
  // beside the heading: a divider, the rank box and what it does
  const rankBox = '<i class="cmp-rank-sep"></i><input type="number" id="cmpRankAt" class="cmp-rank-at" min="1" max="' + ranked.length + '" step="1" placeholder="#" value="' + (cmp.rankAt || '') + '" title="Type a rank (1 = biggest Net Sales) to see it and the 9 above it; empty = top 10">' +
    '<small class="cmp-rank-k">rank + 9 above</small>';
  const cards = '<section class="dash-card cmp-list"><h3><span class="cmp-list-t">' + (!cmp.auto ? 'Your picks' : rankAt ? 'Ranks ' + (winFrom + 1) + '–' + Math.min(winFrom + CMP_MAX, ranked.length) : 'Top ' + rows.length) + rankBox + '</span> <span>' + dashEsc(mName) + (showVs ? ' · change vs earlier' : '') + '</span></h3><div class="cmp-rows">' + rows.map(card).join('') + '</div>' + addRow + '</section>';
  // Main chart: one solid line per pick; the earlier period is on the cards, and here on request
  const main = rows.length ? (() => {
    const earlier = cmp.earlierLines && rows[0].prev;
    const series = rows.flatMap(r => [{ name: r.name, color: r.color, vals: r.vals, slot: r.p.slot }].concat(earlier ? [{ name: r.name + ' (earlier)', color: r.color, vals: r.prev, dash: true, slot: r.p.slot }] : []));
    const clipped = cmp.show === 'growth' && !ratio && rows.some(r => r.vals.some(v => v > CMP_GROWTH_CLIP));
    const head = '<div class="cmp-chart-tools">' + seg('cmpGrain', [['m', 'Month'], ['q', 'Quarter'], ['y', 'Year']], cmp.grain) + seg('cmpShow', CMP_SHOW, cmp.show, v => ratio && !['value', 'growth'].includes(v)) +
      (showVs ? '<button type="button" class="dash-btn ghost' + (cmp.earlierLines ? ' cmp-on' : '') + '" id="cmpEarlier">Earlier period marks</button>' : '') + '</div>';
    const legend = '<div class="sales-legend">' + rows.map(r => '<span data-focus="' + r.p.slot + '"><i style="background:var(' + r.color + ')"></i>' + dashEsc(r.name) + '</span>').join('') + '</div>';
    return salesChartCard(mName + ' over time', (earlier ? 'dark ticks: the same months last year' : 'hover a name to pick out its bars') + (clipped ? ' · above ' + CMP_GROWTH_CLIP + '% pinned to the top' : ''), head + legend + fitChart('cmp-chart', w => cmpLineChart(labels, series, w)));
  })() : '';
  // What moved it: units against avg price (needs units, so not for stores)
  const canSplit = hasEarlier && !isStore && rows.length;
  let drivers = '';
  if(canSplit){
    const ds = rows.map(r => Object.assign({ r }, cmpDrivers(r.T, r.P)));
    const top = Math.max(1, ...ds.flatMap(d => [Math.abs(d.vol), Math.abs(d.price)]));
    const axis = (k, v, name) => '<div class="sb-row single" data-tip="' + dashEsc(name + '\n' + k + ': ' + cmpSigned(v) + ' Net Sales') + '"><span class="sb-k">' + k + '</span><div class="sb-axis"><span style="' + (v < 0 ? 'right:50%' : 'left:50%') + ';width:' + (Math.abs(v) / top * 50).toFixed(1) + '%;background:var(' + (v < 0 ? '--chart-down' : '--chart-up') + ')"></span></div><em>' + cmpSigned(v) + '</em></div>';
    drivers = salesChartCard('What moved Net Sales', 'against ' + vsLow, '<div class="cmp-drivers">' + ds.map(d => '<div class="cmp-driver"><div class="cmp-driver-head"><i class="cmp-dot" style="background:var(' + d.r.color + ')"></i><span title="' + dashEsc(d.r.name) + '">' + dashEsc(d.r.name) + '</span><b class="' + (d.change < 0 ? 'down' : 'up') + '">' + cmpSigned(d.change) + '</b></div><div class="sales-bars growth">' + axis('Units', d.vol, d.r.name) + axis('Avg price', d.price, d.r.name) + '</div></div>').join('') + '</div><p class="band-period-note cmp-note">Units: more or fewer sold, at the earlier avg price. Avg price: the rest, meaning discount, price and mix.</p>');
  }
  // Risers and fallers across everything in the filter, ready to add
  let movers = '';
  if(hasEarlier){
    const allMoves = [...D.vals.keys()].map(v => { const a = D.vals.get(v), t = cmpSum(a, B.allMs).net, p = cmpSum(a, B.allPm).net; return { v, t, p, d: t - p }; });
    const row = m => { const on = picks.some(x => x.v === m.v), name = cmpLabel(m.v, D);
      return '<div class="cmp-move"><span class="cmp-move-n" title="' + dashEsc(name) + '">' + dashEsc(name) + '</span><span class="cmp-move-d ' + (m.d < 0 ? 'down' : 'up') + '">' + cmpArrow(m.d) + ' ' + dashCompact(Math.abs(m.d)) + '</span><span class="cmp-move-p">' + (m.p > 0 ? signedPct((m.t / m.p - 1) * 100) : 'new') + '</span>' +
        (on ? '<span class="cmp-move-in">Added</span>' : picks.length < CMP_MAX ? '<button type="button" class="cmp-move-add" data-v="' + dashEsc(m.v) + '" aria-label="Add ' + dashEsc(name) + '">+ Add</button>' : '<span class="cmp-move-in"></span>') + '</div>'; };
    const risers = allMoves.filter(m => m.d > 0).sort((a, b) => b.d - a.d).slice(0, 6), fallers = allMoves.filter(m => m.d < 0).sort((a, b) => a.d - b.d).slice(0, 6);
    movers = '<section class="dash-card wide cmp-movers"><h3>Biggest movers on Net Sales <span>every ' + dashEsc(dimName) + ' in the filter, against ' + dashEsc(vsLow) + '</span></h3><div class="cmp-movers-grid">' +
      '<div><h4 class="up">▲ Rising</h4>' + (risers.map(row).join('') || '<p class="band-period-note">None.</p>') + '</div><div><h4 class="down">▼ Falling</h4>' + (fallers.map(row).join('') || '<p class="band-period-note">None.</p>') + '</div></div></section>';
  }
  if(!rows.length) return hero + controls + filters + cards + movers;
  // Table: darker cell = that row's stronger period; Best in = periods it topped among the picks
  const showName = (CMP_SHOW.find(s => s[0] === cmp.show) || [])[1];
  const wins = rows.map(() => 0);
  B.list.forEach((_, i) => { let top = -1, best = -Infinity; rows.forEach((r, j) => { if(r.vals[i] != null && r.vals[i] > best){ best = r.vals[i]; top = j; } }); if(top >= 0) wins[top]++; });
  const heat = r => { const m = Math.max(0, ...r.vals.filter(v => v != null).map(Math.abs)); return v => v == null || !m ? '' : ' style="background:color-mix(in srgb,var(--cmp-1) ' + (Math.abs(v) / m * 22).toFixed(0) + '%,transparent)"'; };
  const num = v => '<td' + (v != null && v < 0 ? ' class="sales-neg"' : '') + '>' + cmpFmt(v) + '</td>';
  const chg = (a, b) => a == null || b == null ? '<td class="sales-g">—</td>' : ratio ? '<td class="sales-g' + (a - b < 0 ? ' neg' : '') + '">' + (a - b > 0 ? '+' : '') + (a - b).toFixed(1) + ' pts</td>' : b > 0 ? salesGrowth(a, b) : '<td class="sales-g">—</td>';
  const stockTds = (v, isAll) => { if(!hasStock || !cmpCol('stock')) return ''; const s = isAll ? [...D.stock.values()].reduce((t, x) => ({ cost: t.cost + x.cost, cogs3: t.cogs3 + x.cogs3 }), { cost: 0, cogs3: 0 }) : D.stock.get(v) || { cost: 0, cogs3: 0 }, m = s.cogs3 > 0 ? s.cost / (s.cogs3 / 3) : null; return '<td>' + dashCompact(s.cost) + '</td><td class="sim-m' + cmpSimTone(m) + '">' + (m == null ? '—' : m.toFixed(1)) + '</td>'; };
  const tail = (r, w, v, isAll) => num(r.total) + (showVs ? num(r.prevTotal) + chg(r.total, r.prevTotal) : '') + (cmpCol('share') ? '<td>' + salesPct(r.T.net, all.T.net, 1) + '</td>' : '') + (cmpCol('margin') ? '<td>' + (margin(r) == null ? '—' : margin(r).toFixed(1) + '%') + '</td>' : '') + stockTds(v, isAll) + (cmpCol('best') ? '<td>' + (w == null ? '' : w + ' of ' + n) + '</td>' : '');
  const body = rows.map((r, j) => { const h = heat(r); return '<tr><td class="l"><i class="cmp-dot" style="background:var(' + r.color + ')"></i>' + dashEsc(r.name) + '</td>' + r.vals.map(v => '<td' + h(v) + (v != null && v < 0 ? ' class="sales-neg"' : '') + '>' + cmpFmt(v) + '</td>').join('') + tail(r, wins[j], r.p.v) + '</tr>'; }).join('');
  const colsAfter = (showVs ? 2 : 0) + ['share', 'margin', 'best'].filter(cmpCol).length + (hasStock && cmpCol('stock') ? 2 : 0);
  const gap = rows.length === 2 && !ratio && cmp.show !== 'growth' && cmp.show !== 'share' ? '<tr class="band-total"><td class="l">Gap: first less second</td>' + rows[0].vals.map((v, i) => num(v == null || rows[1].vals[i] == null ? null : v - rows[1].vals[i])).join('') + num(rows[0].total == null || rows[1].total == null ? null : rows[0].total - rows[1].total) + '<td colspan="' + colsAfter + '"></td></tr>' : '';
  const allRow = '<tr class="band-total sales-grand"><td class="l"><b>All ' + dashEsc(dimName) + 's in the filter</b></td>' + all.vals.map(num).join('') + tail(all, null, null, true) + '</tr>';
  const totalHead = cmp.show === 'perday' ? 'Per day' : cmp.show === 'share' ? 'Share' : cmp.show === 'growth' ? 'Growth' : 'Total';
  const table = '<section class="dash-card wide tone-pos dash-bands"><h3>The numbers <span>' + dashEsc(mName) + (cmp.show === 'value' ? '' : ', ' + dashEsc(showName.toLowerCase())) + ' · darker cell: the row’s stronger period</span><button type="button" class="dash-btn ghost btn-export cmp-export" id="cmpExport" data-acc="compare.export">Export to Excel</button></h3>' +
    '<div class="band-wrap"><table class="dash-table band-table sales-table cmp-table"><thead><tr><th class="l">' + dashEsc(dimName) + '</th>' + labels.map(l => '<th>' + dashEsc(l) + '</th>').join('') + '<th class="band-split">' + totalHead + '</th>' + (showVs ? '<th>Earlier</th><th>Change</th>' : '') + (cmpCol('share') ? '<th>Share of Net</th>' : '') + (cmpCol('margin') ? '<th>Margin %</th>' : '') + (hasStock && cmpCol('stock') ? '<th>Stock cost</th><th>SIM</th>' : '') + (cmpCol('best') ? '<th>Best in</th>' : '') + '</tr></thead><tbody>' + body + gap + allRow + '</tbody></table></div>' +
    '<p class="band-period-note sales-foot">Sales are held by month, so there is no true day-by-day: Per day is the period’s figure ÷ its days.' + (partial ? ' * ' + MONTHS[cmpPartial() % 12] + ' runs to ' + dashEsc(dashDate(SALES_AS_OF)) + (cmpLy() >= 0 ? '; like for like puts it against ' + MONTHS[cmpPartial() % 12] + ' last year to ' + dashEsc(dashDate(SALES_LY_TO)) + '.' : ', so compare it on Per day.') : '') + ' Margin leaves consignment sales out, values keep them in.' + (hasStock ? ' SIM: months of stock at the last 3 complete months’ COGS, as on SIM PIM.' : '') + (isStore ? ' Store sales are held by department, so only KAF/WOS, Category and Department filters apply here.' : '') + '</p></section>';
  cmpExportData = { dimName, mName, perText, showName, labels, rows, all, showVs, wins, margin };
  // The picks down the left, the charts on the right
  return hero + controls + filters + verdict + '<div class="cmp-layout">' + accTag('compare.picks', cards) + accTag('compare.chart', main) + accTag('compare.drivers', drivers) + '</div>' + accTag('compare.movers', movers) + accTag('compare.table', table);
}
// Period choices, from the latest complete month back; All = 13 months rolling (12 + 1)
function cmpQuick(P){
  const q = [[3, '3M'], [6, '6M'], [9, '9M'], [12, '12M'], [13, 'All']].map(([n, l]) => ({ k: String(n), l, from: Math.max(0, P.done - n + 1), to: P.done }));
  // the running month, till date (like for like: the same month last year to the same day)
  const run = cmpPartial();
  return run >= 0 ? [{ k: 'mtd', l: dashMonthLabel(run) + ' till date', from: run, to: run }].concat(q) : q;
}
let cmpExportData = null;
function cmpExport(){
  const X = cmpExportData;
  const isPct = cmp.show === 'growth' || cmp.show === 'share' || cmp.measure === 'mPct' || cmp.measure === 'disc';
  const type = isPct ? 'pct1' : cmp.measure === 'asp' ? 'num2' : 'int', round = v => v == null || !isFinite(v) ? '' : Math.round(v * 100) / 100;
  // the switchable tail columns: [show, header, value, width, type]
  const T = [[cmpCol('share'), 'Share of Net %', r => round(r.T.net / X.all.T.net * 100), 13, 'pct1'], [cmpCol('margin'), 'Margin %', r => round(X.margin(r)), 10, 'pct1'],
    [cmpCol('best'), 'Best in (periods)', (r, w) => w == null ? '' : w, 12, 'int']].filter(t => t[0]);
  const line = (name, r, w) => [name, ...r.vals.map(round), round(r.total), ...(X.showVs ? [round(r.prevTotal)] : []), ...T.map(t => t[2](r, w))];
  const header = [X.dimName, ...X.labels, 'Total', ...(X.showVs ? ['Earlier'] : []), ...T.map(t => t[1])];
  downloadXlsx('Compare ' + X.dimName + ' ' + X.perText.replace(/[^\w ]+/g, '') + '.xlsx', 'Compare', {
    title: X.dimName + ' vs ' + X.dimName + ' · ' + X.mName + (cmp.show === 'value' ? '' : ' · ' + X.showName), subtitle: X.perText + ' · ' + dashAsOfText(),
    header, rows: X.rows.map((r, j) => line(r.name, r, X.wins[j])).concat([line('All in the filter', X.all, null)]),
    widths: [34, ...X.labels.map(() => 12), 13, ...(X.showVs ? [13] : []), ...T.map(t => t[3])],
    types: ['text', ...X.labels.map(() => type), type, ...(X.showVs ? [type] : []), ...T.map(t => t[4])],
  });
}
function cmpAddPick(v){
  const used = cmp.picks.map(p => p.slot);
  // added: picked by hand, the only ones Remove added takes off (the top 10 stay)
  cmp.picks.push({ v, slot: CMP_COLORS.findIndex((_, i) => !used.includes(i)), added: true });
  cmp.auto = false;
}
function cmpWire(root){
  const $ = id => root.querySelector('#' + id);
  const set = (k, v) => { cmp[k] = v; renderCompare(); };
  if(cmp.filtersOpen) dashWireScopeBar(root, renderCompare, CMP_SLOT); else dashWireChips(root, renderCompare, CMP_SLOT);
  $('cmpFilters').addEventListener('click', () => set('filtersOpen', !cmp.filtersOpen));
  $('cmpDim').addEventListener('change', e => { cmp.dim = e.target.value; cmp.picks = []; cmp.auto = true; renderCompare(); });
  $('cmpMeasure').addEventListener('change', e => set('measure', e.target.value));
  $('cmpVs').addEventListener('change', e => set('vs', e.target.value));
  $('cmpFrom').addEventListener('change', e => { cmp.from = Number(e.target.value); if(cmp.to < cmp.from) cmp.to = cmp.from; renderCompare(); });
  $('cmpTo').addEventListener('change', e => { cmp.to = Number(e.target.value); if(cmp.from > cmp.to) cmp.from = cmp.to; renderCompare(); });
  root.querySelectorAll('#cmpShow button').forEach(b => b.addEventListener('click', () => set('show', b.dataset.v)));
  root.querySelectorAll('#cmpGrain button').forEach(b => b.addEventListener('click', () => set('grain', b.dataset.v)));
  $('cmpQuick').addEventListener('change', e => {
    const q = cmpQuick(salesPeriod()).find(x => x.k === e.target.value);
    if(q){ cmp.from = q.from; cmp.to = q.to; renderCompare(); }
  });
  root.querySelectorAll('.cmp-card-x').forEach(c => c.addEventListener('click', () => { cmp.picks = cmp.picks.filter(p => p.v !== c.dataset.v); cmp.auto = false; renderCompare(); }));
  root.querySelectorAll('.cmp-move-add').forEach(b => b.addEventListener('click', () => { cmpAddPick(b.dataset.v); renderCompare(); }));
  const add = $('cmpAdd');
  if(add) add.addEventListener('change', () => {
    const D = cmpData(), t = add.value.trim().toLowerCase();
    if(!t) return;
    const v = [...D.vals.keys()].find(k => cmpLabel(k, D).toLowerCase() === t || String(k).toLowerCase() === t);
    if(v == null || cmp.picks.some(p => p.v === v)){ add.value = ''; add.placeholder = 'No match, try again…'; return; }
    cmpAddPick(v);
    renderCompare();
    const again = root.querySelector('#cmpAdd');
    if(again) again.focus();
  });
  const top = $('cmpTop');
  if(top) top.addEventListener('click', () => { cmp.auto = true; cmp.rankAt = 0; renderCompare(); });
  const rankIn = $('cmpRankAt');
  if(rankIn){
    const goRank = () => { const n = Math.max(0, Math.floor(Number(rankIn.value)) || 0); if(n === (cmp.rankAt || 0) && cmp.auto) return; cmp.rankAt = n; cmp.auto = true; renderCompare(); };
    rankIn.addEventListener('change', goRank);
    liveTyping(rankIn, goRank);
  }
  const clear = $('cmpClear');
  if(clear) clear.addEventListener('click', () => { cmp.picks = cmp.picks.filter(p => !p.added); renderCompare(); });
  const earlier = $('cmpEarlier');
  if(earlier) earlier.addEventListener('click', () => set('earlierLines', !cmp.earlierLines));
  const exp = $('cmpExport');
  if(exp) exp.addEventListener('click', () => withExportPassword(cmpExport, 'compare.export'));
  // Hover a card or legend name: its line stands out, the others step back
  const chart = root.querySelector('.cmp-chart');
  if(chart) root.querySelectorAll('[data-focus]').forEach(el => {
    el.addEventListener('mouseenter', () => { chart.classList.add('has-focus'); chart.querySelectorAll('.cmp-g').forEach(g => g.classList.toggle('on', g.dataset.s === el.dataset.focus)); });
    el.addEventListener('mouseleave', () => chart.classList.remove('has-focus'));
  });
}
// Compare's own page (#compare, top menu and home box)
function renderCompare(){
  const root = document.getElementById('compareRoot');
  if(!root || !salesReady(root, renderCompare)) return;
  root.innerHTML = cmpHtml();
  fitWire(root);
  if(!root.dataset.tips){ root.dataset.tips = '1'; salesWireTips(root); }
  cmpWire(root);
}
// The one Clear: every filter and choice on every tab of the Sales Dashboard back to
// its start, staying on the tab that's open.
const salesDefaultView = () => salesNoCogs() ? 'dept' : 'margin';
const salesIsClear = () => !salesFrozen && salesScope === 'KAF' && salesSummaryView === salesDefaultView() && salesToMonth == null && salesAvgMonths === 3 && !salesStoreShow && !salesHiddenBlocks.size &&
  !Object.values(salesStockScope).some(v => [].concat(v || []).filter(Boolean).length) && Object.keys(SALES_MG_DEFAULTS).every(k => salesMg[k] === SALES_MG_DEFAULTS[k]);
/* Freeze: the table's card is brought up under the top bar, the table fills the rest
   of the screen, the page stops moving, and scrolling anywhere moves the table (its
   headers are already held in place). Let go when leaving this page or unticking. */
let salesFrozen = false, optFrozen = false, rnFrozen = false;   // Option Count has the same Freeze (user, 7-Dec-2026), and the Range Name Checker's register (21-Dec-2026)
const viewOn = id => document.getElementById(id).classList.contains('active');
const salesFrozenWrap = () => salesFrozen && viewOn('viewSales') ? document.querySelector('#salesRoot .sales-vtable > .band-wrap')
  : optFrozen && viewOn('viewOpt') ? document.querySelector('#optRoot .opt-wrap')
  : rnFrozen && viewOn('viewRanges') ? document.querySelector('#rangeRoot .rn-table-wrap') : null;
// Option Count, not frozen: the table box is as tall as the table, growing and shrinking with
// the selection (user, 8-Dec-2026); Freeze gives it a screen-high box with pinned headers instead.
function optFitWrap(){
  const w = document.querySelector('#optRoot .opt-wrap');
  if(w) w.style.maxHeight = '';
}
function salesApplyFreeze(){
  const html = document.documentElement, wrap = salesFrozenWrap();
  if(!wrap){
    html.classList.remove('sales-frozen');
    document.querySelectorAll('#salesRoot .sales-vtable > .band-wrap').forEach(w => { w.style.maxHeight = ''; });
    const rw = document.querySelector('#rangeRoot .rn-table-wrap'); if(rw) rw.style.maxHeight = '';
    optFitWrap();
    if(typeof syncTopbarWidth === 'function') syncTopbarWidth();
    return;
  }
  // into place first: a locked page can't be moved. A sticky filter bar (Option Count)
  // stays on screen, so the table's card goes just under it.
  html.classList.remove('sales-frozen');
  wrap.style.maxHeight = '';
  const sticky = wrap.closest('.dash').querySelector('.dash-sticky');
  // the register keeps its Check name availability box on screen above it (user, 22-Dec-2026; on a phone it would fill the screen, so there it goes up to its search row), and its paging bar under the table
  const sec = wrap.closest('section'), top = (innerWidth > 760 && sec.parentNode.querySelector('.rn-checkcard')) || sec.querySelector('.rn-tools') || sec, foot = sec.querySelector('.rn-foot');
  window.scrollTo({ top: window.scrollY + top.getBoundingClientRect().top - (sticky ? 56 + sticky.offsetHeight + 8 : 64), behavior: 'instant' });   // the page scrolls smoothly otherwise
  html.classList.add('sales-frozen');
  if(typeof syncTopbarWidth === 'function') syncTopbarWidth();
  wrap.style.maxHeight = Math.max(top.classList.contains('rn-checkcard') ? 100 : 240, window.innerHeight - wrap.getBoundingClientRect().top - 14 - (foot ? foot.offsetHeight : 0)) + 'px';
}
window.addEventListener('hashchange', salesApplyFreeze);
window.addEventListener('resize', salesApplyFreeze);
window.addEventListener('wheel', e => {
  if(!document.documentElement.classList.contains('sales-frozen') || !e.target.closest || e.target.closest('.primary-overlay,.login-overlay,.colf-pop,.rn-table-wrap,.band-wrap,.dash-sticky,.sales-sum-split > .sales-charts')) return;
  const wrap = salesFrozenWrap(), unit = e.deltaMode === 1 ? 16 : e.deltaMode === 2 ? window.innerHeight : 1;
  if(!wrap) return;
  e.preventDefault();
  wrap.scrollTop += e.deltaY * unit;
  wrap.scrollLeft += e.deltaX * unit;
}, { passive: false });
function salesClearAll(){
  salesFrozen = false;
  salesScope = 'KAF'; salesSummaryView = salesDefaultView(); salesToMonth = null; salesAvgMonths = 3; salesStoreShow = '';
  salesHiddenBlocks.clear();
  Object.keys(salesStockScope).forEach(k => { salesStockScope[k] = ''; });
  salesMg = { ...SALES_MG_DEFAULTS };
  renderSales();
}
function renderSales(){
  const root = document.getElementById('salesRoot');
  if(!root) return;
  const P = salesPeriod();
  const tabs = [['summary', SALES_SCOPES[salesScope].label + ' Summary'], ['stock', 'Sales & Stock'], ['stores', 'Stores Month on Month']].filter(t => canSeeAcc('sales.' + t[0]));   // Page Access
  if(!tabs.length){ root.innerHTML = '<p class="dash-empty">Nothing on this page is switched on for you. Please ask the admin.</p>'; return; }
  if(!tabs.some(t => t[0] === salesTab)) salesTab = tabs[0][0];
  // Sales & Stock, and the margin table below Department, are worked out item by item; the rest is sales-dept.js
  if((salesTab === 'stock' || (salesTab === 'summary' && !['cat', 'dept'].includes(salesMg.lvl))) && !salesReady(root, renderSales)) return;
  const avgPer = dashMonthLabel(P.done - salesAvgMonths + 1) + ' – ' + dashMonthLabel(P.done);
  const extra = salesTab === 'stock'
    ? '<div class="sales-ctl"><span>Average</span><div class="dash-seg" id="salesAvgSeg">' + [3, 6, 9, 12].map(m => '<button type="button" data-m="' + m + '" class="' + (m === salesAvgMonths ? 'on' : '') + '">' + m + 'M</button>').join('') + '</div></div><span class="band-period-note">Average over ' + dashEsc(avgPer) + ', complete months only</span>'
    : salesTab === 'stores'
      ? '<label>Show<select id="salesStore"><option value="">All stores, then each store</option>' + SALES_STORE_NAMES.map(([c, n]) => '<option value="' + c + '"' + (c === salesStoreShow ? ' selected' : '') + '>' + dashEsc(n) + '</option>').join('') + '</select></label>'
      : '<div class="sales-ctl"><span>Show</span><div class="dash-seg" id="salesScopeSeg">' + Object.keys(SALES_SCOPES).map(k => '<button type="button" data-s="' + k + '" class="' + (k === salesScope ? 'on' : '') + '">' + dashEsc(SALES_SCOPES[k].label) + '</button>').join('') + '</div></div>';
  root.innerHTML =
    dashHead(salesTitle(), salesNoCogs() ? 'Sales and stock reports' : 'Sales, margin and stock reports',
      salesIsClear() ? '' : '<button type="button" class="dash-btn ghost filters-active-btn" id="salesClearAll" title="Reset every filter and choice on this dashboard">Clear all</button>') +
    '<div class="tabs" id="salesTabs">' + tabs.map(([k, l]) => '<button type="button" data-t="' + k + '" class="tab-btn' + (k === salesTab ? ' active' : '') + '">' + dashEsc(l) + '</button>').join('') + '</div>' +
    '<div class="band-period sales-controls"><label>January to<select id="salesTo">' + MONTHS.slice(0, P.lastTo + 1).map((m, i) => '<option value="' + i + '"' + (i === P.to ? ' selected' : '') + '>' + m + '</option>').join('') +
      (P.runTo >= 0 ? '<option value="' + P.runTo + '"' + (P.to === P.runTo ? ' selected' : '') + '>' + MONTHS[P.runTo] + ' (till ' + dashEsc(dashDate(SALES_AS_OF)) + ')</option>' : '') + '</select></label>' +
    extra + '<span class="band-period-note">L-4-L: the same months in both years, every store' + (P.lyPart ? '; ' + MONTHS[P.to] + ' last year only to ' + dashEsc(dashDate(SALES_LY_TO)) : '') + '</span></div>' +
    (salesTab === 'stock' ? salesStockHtml() : salesTab === 'stores' ? salesStoresHtml() : salesSummaryHtml());
  salesApplyBlocks(root);
  accHideCols(root);   // Page Access columns (after the block switches, which reset cells)
  // Every table also carries its heading down its left side, read bottom to top
  root.querySelectorAll('section.dash-bands .band-wrap').forEach(w => {
    const title = w.closest('section').querySelector('h3').firstChild.textContent.trim(), box = document.createElement('div');
    box.className = 'sales-vtable';
    box.innerHTML = '<div class="sales-vtitle" title="' + dashEsc(title) + '"><span>' + dashEsc(title) + '</span></div>';
    w.replaceWith(box);
    box.appendChild(w);
    box.insertAdjacentHTML('beforebegin', '<label class="sales-freeze"><input type="checkbox" class="sales-freeze-box"' + (salesFrozen ? ' checked' : '') + '> Freeze on this table: scrolling moves only the table, not the page</label>');
  });
  root.querySelectorAll('.sales-freeze-box').forEach(b => b.addEventListener('change', () => { salesFrozen = b.checked; salesApplyFreeze(); }));
  fitWire(root);
  salesApplyFreeze();
  if(!root.dataset.tips){ root.dataset.tips = '1'; salesWireTips(root); }
  root.querySelectorAll('#salesBlocks button').forEach(b => b.addEventListener('click', () => { const n = b.dataset.b; if(salesHiddenBlocks.has(n)) salesHiddenBlocks.delete(n); else salesHiddenBlocks.add(n); renderSales(); }));
  root.querySelector('#salesTo').addEventListener('change', e => { salesToMonth = Number(e.target.value); renderSales(); });
  root.querySelectorAll('#salesTabs button').forEach(b => b.addEventListener('click', () => { salesTab = b.dataset.t; renderSales(); }));
  root.querySelectorAll('#salesScopeSeg button').forEach(b => b.addEventListener('click', () => { salesScope = b.dataset.s; renderSales(); }));
  root.querySelectorAll('#salesAvgSeg button').forEach(b => b.addEventListener('click', () => { salesAvgMonths = Number(b.dataset.m); renderSales(); }));
  const mgCat = root.querySelector('#salesMgCat'), mgDept = root.querySelector('#salesMgDept');
  if(mgCat) mgCat.addEventListener('change', () => { salesMg.cat = mgCat.value; salesMg.dept = ''; renderSales(); });
  if(mgDept) mgDept.addEventListener('change', () => { salesMg.dept = mgDept.value; renderSales(); });
  root.querySelectorAll('#salesMgLvl button').forEach(b => b.addEventListener('click', () => { salesMg.lvl = b.dataset.v; renderSales(); }));
  root.querySelectorAll('#salesMgOn button').forEach(b => b.addEventListener('click', () => { salesMg.on = b.dataset.v; renderSales(); }));
  root.querySelectorAll('#salesMgYear button').forEach(b => b.addEventListener('click', () => { salesMg.last = b.dataset.v === '1'; renderSales(); }));
  root.querySelectorAll('#salesMgCons button').forEach(b => b.addEventListener('click', () => { salesMg.cons = b.dataset.v === '1'; renderSales(); }));
  const clearAll = root.querySelector('#salesClearAll');
  if(clearAll) clearAll.addEventListener('click', salesClearAll);
  root.querySelectorAll('.sales-view').forEach(b => b.addEventListener('click', () => { salesSummaryView = b.dataset.view; renderSales(); }));
  const store = root.querySelector('#salesStore');
  if(store) store.addEventListener('change', () => { salesStoreShow = store.value; renderSales(); });
  if(root.querySelector('#salesStockBar')) dashWireScopeBar(root.querySelector('#salesStockBar'), renderSales, SALES_STOCK_SLOT);
}
function dashWireBands(root, B, scopeSuffix){
  const $ = id => root.querySelector('#' + id);
  const mode = $('dashBandMode');
  if(mode) mode.addEventListener('change', () => {
    dashBandPeriod = { ...dashBandPeriod, mode: mode.value };
    if(mode.value === 'custom' && dashBandPeriod.from == null){ dashBandPeriod.from = B.from; dashBandPeriod.to = B.to; }
    renderDashboard();
  });
  ['From', 'To'].forEach(k => { const el = $('dashBand' + k); if(el) el.addEventListener('change', () => { dashBandPeriod = { ...dashBandPeriod, [k.toLowerCase()]: Number(el.value) }; renderDashboard(); }); });
  const all = $('dashBandAgesAll');
  if(all) all.addEventListener('click', () => {
    if(dashBandOpenAges.size === B.ages.length) dashBandOpenAges.clear(); else B.ages.forEach(A => dashBandOpenAges.add(A.label));
    renderDashboard();
  });
  root.querySelectorAll('.band-age-toggle').forEach(btn => btn.addEventListener('click', () => {
    const A = B.ages[btn.closest('tr').dataset.age];
    if(dashBandOpenAges.has(A.label)) dashBandOpenAges.delete(A.label); else dashBandOpenAges.add(A.label);
    renderDashboard();
  }));
  const per = dashMonthLabel(B.from) + '–' + dashMonthLabel(B.to);
  root.querySelectorAll('.dash-band-view').forEach(btn => btn.addEventListener('click', () => {
    const tr = btn.closest('tr'), side = btn.dataset.side, band = tr.dataset.band, ageI = tr.dataset.age;
    const A = ageI != null ? B.ages[ageI] : null;
    const b = band === 'total' ? B.total : band === 'cons' ? B.cons : band != null ? (A ? A.bands[band] : B.bands[band]) : A.total;
    const what = band === 'total' ? 'All bands' : band === 'cons' ? 'Consignment' : band != null ? 'Discount ' + dashBandLabel(DASH_DISC_BANDS[band]) : 'All bands';
    const label = (A ? 'Age ' + A.label + ' · ' : '') + what + (side === 'sales' ? ' · sold ' + per : ' · in stock') + scopeSuffix;
    openGridFocus(label, [...(side === 'sales' ? b.sCodes : b.codes)], null);
  }));
}
function renderDashboard(){
  const root = document.getElementById('dashRoot');
  if(!root) return;
  if(!dashScope) dashLoadScope();
  const R = dashCompute(), W = R.W;
  // Landing soon: each list counts the POs that pass the other list's ticks
  const stOk = p => !dashLandSt.length || dashLandSt.includes(p.status), vOk = p => !dashLandVend.length || dashLandVend.includes(p.vendor);
  const landing = R.landingPOs.filter(p => stOk(p) && vOk(p));
  const landStOpts = DASH_LANDING_ORDER.map(st => [st, st, R.landingPOs.filter(p => p.status === st && vOk(p)).length]).filter(o => o[2] || dashLandSt.includes(o[0]));
  const landVCount = {}; R.landingPOs.filter(stOk).forEach(p => { landVCount[p.vendor] = (landVCount[p.vendor] || 0) + 1; });
  dashLandVend.forEach(v => { if(!(v in landVCount)) landVCount[v] = 0; });
  // POs Expired, the same way: each list counts what passes the other list's ticks
  const eStOk = p => !dashExpSt.length || dashExpSt.includes(p.log), eVOk = p => !dashExpVend.length || dashExpVend.includes(p.vendor);
  const expired = R.expiredShown = R.expired.filter(p => eStOk(p) && eVOk(p));
  const expSC = {}, expVC = {};
  R.expired.filter(eVOk).forEach(p => { expSC[p.log] = (expSC[p.log] || 0) + 1; });
  R.expired.filter(eStOk).forEach(p => { expVC[p.vendor] = (expVC[p.vendor] || 0) + 1; });
  dashExpSt.forEach(v => { if(!(v in expSC)) expSC[v] = 0; }); dashExpVend.forEach(v => { if(!(v in expVC)) expVC[v] = 0; });
  const showVendor = canSeeVendorName();
  const vname = c => showVendor ? (R.vendorName[c] || c) : c;
  const vcodeName = c => c + (showVendor && R.vendorName[c] ? ' — ' + R.vendorName[c] : '');
  const delta = R.prior3 > 0 ? (R.sold3 - R.prior3) / R.prior3 * 100 : null;
  const cover = R.sold3 > 0 ? R.soh / (R.sold3 / 3) : null;
  const typicalLead = dashDaysToMonths(LEAD_TIMES.overall);
  const winLabel = monthColLabel(W.rate[0]) + '–' + monthColLabel(W.rate[2]);
  const moverCut = (k, tip) => '<span class="dash-mover-cutbox"><label class="page-jump" title="' + tip + '">Recovery cutoff<input type="number" class="dash-mover-cut" data-cut="' + k + '" min="0" step="5" value="' + dashMoverCut[k] + '">%</label>' +
    // Clear: back to the default cutoff (shown only once it's been changed)
    (dashMoverCut[k] !== DASH_MOVER_CUT_DEFAULT[k] ? '<button type="button" class="dash-btn ghost filters-active-btn dash-mover-clear" data-cut="' + k + '" title="Back to ' + DASH_MOVER_CUT_DEFAULT[k] + '%">Clear</button>' : '') + '</span>';
  const kpi = (k, v, n, tone) => '<div class="dash-kpi' + (tone ? ' ' + tone : '') + '"><span class="dash-kpi-k">' + k + '</span><span class="dash-kpi-v">' + v + '</span><span class="dash-kpi-n">' + n + '</span></div>';


  const sv = k => [].concat(dashScope[k] || []).filter(Boolean), sj = (k, pre, f = v => v) => sv(k).length ? (pre || '') + sv(k).map(f).join(', ') : '';
  const scopeParts = [
    dashScope.grp, sj('cat'), sj('dept'), sj('group'), sj('puda'), sj('plan', 'Plan '), sj('vendor', 'Vendor '),
    sj('range'), sj('event'), sj('life', '', lifestyleLabel), sj('pp', 'Price point '),
  ].filter(Boolean);
  const scopeLine = (scopeParts.length ? scopeParts.join(' · ') + ' · ' : 'All ') + dashInt(R.items) + ' items';

  const actions = dashActions(R);
  const bandT = LATER_IN.sales() ? dashBandTables() : { html: dashBandWait('Loading the sales history…') };
  root.innerHTML =
    '<div class="dash-sticky">' +
    // only Clear all turns orange; the two links stay calm (they still carry the filters)
    dashHead('Stock Dashboard', dashEsc(dashSubtitle().replace(/\.$/, '')),
      (!dashHeaderCollapsed && (dashScopeIsSet() || dashBandPeriod.mode !== '3' || dashTicksSet()) ? '<button type="button" class="dash-btn ghost filters-active-btn" id="dashReset">Clear all</button>' : '') + '<a class="dash-btn ghost" href="#products">All Products &rarr;</a><a class="dash-btn ghost" href="#lookup">Item Lookup &rarr;</a>' +
        '<button type="button" class="dash-btn ghost" id="dashHeaderToggle" title="' + (dashHeaderCollapsed ? 'Show the Show me bar and Needs attention tiles' : 'Hide the Show me bar and Needs attention tiles, keep just this line') + '">' + (dashHeaderCollapsed ? 'Expand &#9662;' : 'Collapse &#9652;') + '</button>') +
    (dashHeaderCollapsed ? '' : '<p class="dash-scope-note dash-note">These filters apply to the whole dashboard.</p>' + dashScopeBar(dashScope, dashVendorAmbiguous, { headless: true, noReset: true, multi: true })) +
    '</div>' +
    // Only the title and filters stay pinned; Needs attention scrolls with the page
    // Needs attention: its heading, the 4 tiles and the table they switch, in one box
    '<div class="dash-attn">' +
    (dashHeaderCollapsed ? '' : '<h2 class="dash-h">Needs attention <span>' + dashEsc(scopeLine) + '</span> <span class="dash-note">Click the boxes below to switch between the 4 tables.</span></h2>' + actions.tilesHtml) +
    actions.detailHtml + '</div>' +
    '<h2 class="dash-h" data-acc="dashboard.trading">How it’s trading <span>last 3 complete months (' + dashEsc(winLabel) + ') vs the 3 before</span></h2>' +
    '<div class="dash-kpis" data-acc="dashboard.trading">' +
      kpi('Units sold', dashCompact(R.sold3), delta == null ? 'no prior period' : (delta >= 0 ? '&#9650; ' : '&#9660; ') + Math.abs(delta).toFixed(0) + '% vs the 3 before', delta == null ? '' : (delta >= 0 ? 'up' : 'down')) +
      kpi('Stock cover', cover == null ? '—' : cover.toFixed(1) + ' mo', 'vs ' + typicalLead.toFixed(1) + ' mo typical vendor lead time', cover != null && cover < typicalLead ? 'down' : '') +
      kpi('On order', dashCompact(R.onOrderUnits), dashInt(R.soonUnits) + ' due within 30 days', '') +
      kpi('Late on order', dashCompact(R.lateUnits), dashInt(R.latePOs.length) + ' POs past ETA', R.lateUnits ? 'warn' : '') +
    '</div>' +
    '<div class="dash-grid">' +
      '<section class="dash-card wide tone-pos" data-acc="dashboard.rising"><h3>Rising <span>' + moverCut('up', 'Rising needs Recovery over this. Default is 70.') + '</span></h3>' +
        '<p class="dash-note">Recovery over ' + dashMoverCut.up + '%, the latest GRN selling through faster in its first 3 months than the GRN before it, and this year’s margin 1.95 or more (not checked when there’s no margin this year). Only items with two GRNs at least 3 months apart and 3 complete months since the latest.</p>' +
        dashMoverTable(R.risersAll, true, R.risersAll.length, showVendor ? R.vendorName : null) + '</section>' +
      '<section class="dash-card wide tone-neg" data-acc="dashboard.falling"><h3>Falling <span>' + moverCut('down', 'Falling needs Recovery under this. Default is 50.') + '</span></h3>' +
        '<p class="dash-note">Recovery under ' + dashMoverCut.down + '% and the latest GRN selling through slower in its first 3 months than the GRN before it.</p>' +
        dashMoverTable(R.fallersAll, false, R.fallersAll.length, showVendor ? R.vendorName : null) + '</section>' +
      '<section class="dash-card tone-stock" data-acc="dashboard.landing"><h3>Landing soon <span>' + dashInt(landing.reduce((a, p) => a + p.units, 0)) + ' units on ' + dashInt(landing.length) + (landing.length === 1 ? ' PO' : ' POs') + '</span></h3>' +
        '<div class="dash-ticks">' + dashTickPick('st', 'Status', landStOpts, dashLandSt, 'All statuses') +
          dashTickPick('vend', 'Vendor', Object.keys(landVCount).sort().map(v => [v, vcodeName(v), landVCount[v]]), dashLandVend, 'All vendors') + '</div>' +
        (landing.length ? '<div class="dash-table-scroll"><table class="dash-table" data-cols="dashboard.landing"><thead><tr><th class="l po">PO</th><th class="l vend">Vendor</th><th>Units</th><th class="l dash-landing-st">Status</th><th>ETA</th></tr></thead><tbody>' +
          landing.map(p => '<tr class="dash-pick dash-po" data-po="' + dashEsc(p.po) + '" title="Show the items on this PO"><td class="l po"><b class="mono">' + dashEsc(p.po) + '</b></td><td class="l muted">' + dashEsc(vname(p.vendor)) + '</td><td>' + dashInt(p.units) + '</td><td class="l dash-landing-st">' + dashEsc(p.status) + '</td><td>' + dashEsc(dashDate(p.eta)) + ' <small>(' + (p.in < 0 ? -p.in + ' d ago' : p.in + ' d') + ')</small></td></tr>').join('') + '</tbody></table></div>' +
            '<div class="dash-card-btns"><button type="button" class="dash-btn ghost dash-more" data-list="soon">See all ' + dashInt(landing.length) + ' POs (' + dashInt(dashPOCodes(landing).size) + ' items) &rarr;</button>' +
            '<button type="button" class="dash-btn ghost btn-export dash-xl" data-acc="dashboard.export" data-xl="soon">Export to Excel</button></div>'
          : '<p class="dash-empty">No POs for these filters.</p>') + '</section>' +
      '<section class="dash-card tone-warn" data-acc="dashboard.expired"><h3>POs Expired <span>still Pending, ETD before ' + dashEsc(dashDate(R.expiredCutoff)) + '</span></h3>' +
        (R.expired.length ? '<div class="dash-ticks">' + dashTickPick('est', 'Status', Object.keys(expSC).sort().map(k => [k, k, expSC[k]]), dashExpSt, 'All statuses') +
          dashTickPick('evend', 'Vendor', Object.keys(expVC).sort().map(v => [v, vcodeName(v), expVC[v]]), dashExpVend, 'All vendors') + '</div>' : '') +
        (expired.length ? '<div class="dash-table-scroll"><table class="dash-table" data-cols="dashboard.expired"><thead><tr><th class="l po">PO</th><th class="l vend">Vendor</th><th class="l dash-landing-st">Status</th><th title="Logistics’ New ETD, else the Revised Ship Date, else the Ship Date">ETD</th><th title="Days since the ETD">Days</th><th>Units</th></tr></thead><tbody>' +
          expired.map(p => '<tr class="dash-pick dash-po" data-po="' + dashEsc(p.po) + '" title="Show the items on this PO"><td class="l po"><b class="mono">' + dashEsc(p.po) + '</b></td><td class="l">' + dashEsc(vcodeName(p.vendor)) + '</td><td class="l dash-landing-st">' + dashEsc(p.log) + '</td><td>' + dashEsc(dashDate(p.etd)) + '</td><td class="bad">' + (p.age > 0 ? p.age + ' d ago' : 'in ' + -p.age + ' d') + '</td><td>' + dashInt(p.units) + '</td></tr>').join('') + '</tbody></table></div>' +
            '<div class="dash-card-btns"><button type="button" class="dash-btn ghost dash-more" data-list="expired">See all ' + dashInt(expired.length) + ' POs (' + dashInt(dashPOCodes(expired).size) + ' items) &rarr;</button>' +
            '<button type="button" class="dash-btn ghost btn-export dash-xl" data-acc="dashboard.export" data-xl="expired">Export to Excel</button></div>'
          : '<p class="dash-empty">' + (R.expired.length ? 'No POs for these filters.' : 'No Pending POs with an ETD more than 15 days ago.') + '</p>') + '</section>' +
      bandT.html +
    '</div>';

  lazyWire(root);
  accDropCols(root);   // Page Access columns
  // wiring
  const $ = id => document.getElementById(id);
  root.querySelectorAll('.dash-tile').forEach(b => b.addEventListener('click', () => { dashTab = b.dataset.tab; renderDashboard(); }));
  root.querySelectorAll('.dash-tick').forEach(box => {
    const key = box.dataset.tick, set = list => { DASH_TICKS[key][1](list); renderDashboard(); };
    box.querySelector('.dash-tick-btn').addEventListener('click', e => { e.stopPropagation(); dashLandOpen = dashLandOpen === key ? null : key; dashLandQ = ''; renderDashboard(); });
    const panel = box.querySelector('.dash-tick-panel');
    if(!panel) return;
    panel.addEventListener('click', e => e.stopPropagation());
    panel.querySelectorAll('input[type=checkbox]').forEach(cb => cb.addEventListener('change', () => set([...panel.querySelectorAll('input[type=checkbox]:checked')].map(x => x.value))));
    const clr = panel.querySelector('.dash-tick-clear');
    if(clr) clr.addEventListener('click', () => set([]));
    const q = panel.querySelector('.dash-tick-search');
    if(q){
      const filter = () => { const t = dashNormText(dashLandQ); panel.querySelectorAll('.dr-ms-opt').forEach(o => { o.style.display = !t || dashNormText(o.textContent).includes(t) ? '' : 'none'; }); };
      q.addEventListener('input', () => { dashLandQ = q.value; filter(); });
      filter(); q.focus();
    }
  });
  root.querySelectorAll('.dash-po').forEach(tr => tr.addEventListener('click', () => {
    const p = R.landingPOs.concat(R.expired).find(x => x.po === tr.dataset.po);
    if(p) openGridFocus(p.po, p.codes, null);
  }));
  root.querySelectorAll('.dash-pick:not(.dash-po)').forEach(tr => tr.addEventListener('click', () => {
    dashScope = { ...dashScope, vendor: tr.dataset.vendor }; dashSaveScope();
    dashTab = tr.dataset.goto || 'late';
    renderDashboard();
  }));
  const bandSfx = scopeParts.length ? ' – ' + scopeParts.join(' · ') : '';
  if(bandT.B) dashWireBands(root, bandT.B, bandSfx); else dashBandsLater(root, bandSfx);
  root.querySelectorAll('.dash-more').forEach(b => b.addEventListener('click', () => {
    const suffix = scopeParts.length ? ' – ' + scopeParts.join(' · ') : '';
    if(b.dataset.list){
      const soon = b.dataset.list === 'soon';
      openGridFocus((soon ? 'Landing soon' : 'POs Expired') + suffix, dashPOCodes(soon ? landing : expired), null);
      return;
    }
    const up = b.dataset.movers === 'up', list = up ? R.risersAll : R.fallersAll;
    openGridFocus((up ? 'Rising' : 'Falling') + suffix, list.map(x => x.it['Item Code']), null);
  }));
  root.querySelectorAll('.dash-xl').forEach(b => b.addEventListener('click', () => withExportPassword(() => dashExportList(b.dataset.xl, R, landing, scopeLine, vcodeName))));
  // Reorder now's lens (Cover vs Recovery%) and its threshold -- the
  // threshold field uses the same blur + Enter commit pattern as the
  // grid's own "Go to page" number field, not live-as-you-type (a full
  // dashboard recompute on every keystroke would both be wasteful and keep
  // kicking focus out of the field mid-type).
  root.querySelectorAll('[data-out]').forEach(b => b.addEventListener('click', () => {
    const k = b.dataset.out, l = DASH_REORDER_OUT.find(x => x[0] === k)[1];
    openGridFocus('Reorder now, left out: ' + l + (scopeParts.length ? ' – ' + scopeParts.join(' · ') : ''), R.reorderOut[k], null);
  }));
  const reorderModeSeg = $('dashReorderModeSeg');
  if(reorderModeSeg) reorderModeSeg.querySelectorAll('button').forEach(b => b.addEventListener('click', () => {
    dashReorderMode = b.dataset.mode;
    renderDashboard();
  }));
  root.querySelectorAll('.dash-reorder-lim').forEach(inp => {
    const commit = () => {
      const s = inp.value.trim(), v = Number(s), next = s === '' || !(v > 0) ? null : v;
      if(next === dashReorderLim[inp.dataset.lim]) return;
      dashReorderLim = { ...dashReorderLim, [inp.dataset.lim]: next };
      renderDashboard();
    };
    inp.addEventListener('blur', commit);
    liveTyping(inp, commit, v => v === '' || Number(v) > 0, '.dash-reorder-lim[data-lim="' + inp.dataset.lim + '"]');
    inp.addEventListener('keydown', e => { if(e.key === 'Enter'){ e.preventDefault(); commit(); } });
  });
  const reorderLimClear = $('dashReorderLimClear');
  if(reorderLimClear) reorderLimClear.addEventListener('click', () => { dashReorderLim = { ...DASH_REORDER_LIM_DEFAULT }; renderDashboard(); });
  root.querySelectorAll('.dash-mover-clear[data-cut]').forEach(b => b.addEventListener('click', () => { dashMoverCut[b.dataset.cut] = DASH_MOVER_CUT_DEFAULT[b.dataset.cut]; renderDashboard(); }));
  root.querySelectorAll('.dash-mover-cut').forEach(inp => {
    const k = inp.dataset.cut;
    const commit = () => { const v = inp.value === '' ? NaN : Number(inp.value), next = v >= 0 ? v : DASH_MOVER_CUT_DEFAULT[k];
      if(next !== dashMoverCut[k]){ dashMoverCut[k] = next; renderDashboard(); } else inp.value = next; };
    inp.addEventListener('blur', commit);
    liveTyping(inp, commit, v => v !== '' && Number(v) >= 0, '.dash-mover-cut[data-cut="' + k + '"]');
    inp.addEventListener('keydown', e => { if(e.key === 'Enter'){ e.preventDefault(); commit(); } });
  });
  const reorderRecoveryInput = $('dashReorderRecoveryInput');
  if(reorderRecoveryInput){
    const commitReorderRecovery = () => {
      const v = Number(reorderRecoveryInput.value), next = v >= 0 ? v : 30;
      if(next === dashReorderRecoveryPct) return;
      dashReorderRecoveryPct = next;
      renderDashboard();
    };
    reorderRecoveryInput.addEventListener('blur', commitReorderRecovery);
    liveTyping(reorderRecoveryInput, commitReorderRecovery, v => v !== '' && Number(v) >= 0);
    reorderRecoveryInput.addEventListener('keydown', e => { if(e.key === 'Enter'){ e.preventDefault(); commitReorderRecovery(); } });
  }
  // Every item (any plan code still shown in the app, ignoring Show me)
  // from the vendors behind the current list.
  const openVendors = $('dashOpenVendors');
  if(openVendors) openVendors.addEventListener('click', () => {
    const c = dashCurrentTab, vs = new Set(c.vendors);
    const codes = ITEMS.filter(it => vs.has(it['Vendor Code'])).map(it => it['Item Code']);
    openGridFocus('All items from ' + dashInt(vs.size) + ' ' + c.title + ' vendors', codes, null);
  });
  const open = $('dashOpenAll');
  if(open) open.addEventListener('click', () => {
    const c = dashCurrentTab;
    openGridFocus(c.title + (scopeParts.length ? ' – ' + scopeParts.join(' · ') : ''), c.codes, c.sort);
  });
  // The whole Show me bar is absent from the DOM when the header's
  // collapsed (see dashHeaderCollapsed above) -- every lookup in this
  // block assumes its field exists, so skip it entirely rather than
  // guarding each one. Without this, the first collapse-triggered
  // re-render throws partway through (e.g. $('dashDept').addEventListener
  // on null) and never reaches the toggle's own re-wiring below it,
  // silently breaking the second click.
  // Clear all also puts the banding period back to the last 3 months --
  // registered first, since the scope bar's own reset handler re-renders.
  const resetBtn = $('dashReset');
  if(resetBtn) resetBtn.addEventListener('click', () => { dashBandPeriod = { mode: '3', from: null, to: null }; Object.values(DASH_TICKS).forEach(([, set]) => set([])); dashLandOpen = null; });
  if(!dashHeaderCollapsed) dashWireScopeBar(root, renderDashboard, DASH_SLOT);
  const headerToggle = $('dashHeaderToggle');
  if(headerToggle) headerToggle.addEventListener('click', () => { dashHeaderCollapsed = !dashHeaderCollapsed; renderDashboard(); });
}

// Wires a dashScopeBar() rendered inside `root`. Shared by the Dashboard and
// PO Data pages, each with its own filter state (`slot`: DASH_SLOT or
// PODATA_SLOT). Both keep their markup in the DOM at once, so lookups are
// scoped to root rather than document-wide (the ids repeat).
function dashWireScopeBar(root, rerender, slot){
  const $ = id => root.querySelector('#' + id);
  // opts.multi bar (SIM PIM): tick-box lists only
  if(root.querySelector('.dash-ms-btn')){
    dashMsRerender = rerender;
    const setKey = (key, list) => { slot.set({ ...slot.get(), [key]: list }); rerender(); };
    root.querySelectorAll('.dash-ms-btn').forEach(btn => btn.addEventListener('click', e => {
      e.preventDefault(); e.stopPropagation();
      dashMsOpen = dashMsOpen === btn.dataset.ms ? null : btn.dataset.ms; dashMsQuery = ''; dashMsScroll = 0;
      rerender();
    }));
    const panel = root.querySelector('.dash-ms-panel');
    if(panel){
      const key = panel.dataset.ms, search = panel.querySelector('.dash-ms-search');
      const filter = () => { const q = dashNormText(dashMsQuery); panel.querySelectorAll('.dr-ms-opt').forEach(o => { o.style.display = !q || dashNormText(o.textContent).includes(q) ? '' : 'none'; }); };
      panel.addEventListener('click', e => e.stopPropagation());
      panel.querySelectorAll('input[type=checkbox]').forEach(cb => cb.addEventListener('change', () => {
        dashMsScroll = panel.scrollTop;
        setKey(key, [...panel.querySelectorAll('input[type=checkbox]:checked')].map(x => x.value));
      }));
      const clear = panel.querySelector('.dash-ms-clear');
      if(clear) clear.addEventListener('click', e => { e.preventDefault(); setKey(key, []); });
      if(search){
        search.addEventListener('input', () => { dashMsQuery = search.value; filter(); });
        filter(); search.focus();
      }
      panel.scrollTop = dashMsScroll;
    }
    root.querySelectorAll('#dashGrpSeg button').forEach(b => b.addEventListener('click', e => { e.preventDefault(); setKey('grp', b.dataset.g); }));
    dashWireChips(root, rerender, slot);
    return;
  }
  const change = () => {
    const raw = $('dashVendor').value;
    const lookup = vendorNameLookup(raw);
    let vendor = '';
    if(lookup.type === 'code') vendor = raw.trim();
    else if(lookup.type === 'resolved'){ vendor = lookup.code; $('dashVendor').value = vendor; }   // box shows the code, never the typed name
    else if(lookup.type === 'unmatched') vendor = raw.trim();   // leave as typed -- filters to nothing, same as before
    // 'ambiguous' and 'empty' both leave vendor === '' (don't guess which of several matches was meant)
    slot.setAmb(lookup.type === 'ambiguous' ? { raw, codes: lookup.codes } : null);
    slot.set({
      grp: slot.get().grp || '', dept: $('dashDept').value, cat: $('dashCat').value, vendor,
      range: $('dashRange').value.trim(), group: $('dashGroup').value.trim(),
      puda: $('dashPuda').value.trim(),
      plan: $('dashPlan') ? $('dashPlan').value : slot.get().plan,
      event: $('dashEvent').value, life: $('dashLife').value, pp: $('dashPP').value,
    });
    rerender();
  };
  ['dashDept', 'dashCat', 'dashPlan', 'dashEvent', 'dashLife', 'dashPP'].forEach(id => { if($(id)) $(id).addEventListener('change', change); });
  root.querySelectorAll('#dashGrpSeg button').forEach(b => b.addEventListener('click', e => {
    e.preventDefault();
    slot.set({ ...slot.get(), grp: b.dataset.g });
    rerender();
  }));
  const planBtn = $('dashPlanBtn');
  if(planBtn){
    dashPlanRerender = rerender;
    const setPlan = plan => { slot.set({ ...slot.get(), plan }); rerender(); };
    planBtn.addEventListener('click', e => { e.stopPropagation(); dashPlanOpen = !dashPlanOpen; rerender(); });
    const panel = $('dashPlanPanel');
    if(panel){
      panel.addEventListener('click', e => e.stopPropagation());
      panel.querySelectorAll('input[type=checkbox]').forEach(cb => cb.addEventListener('change', () =>
        setPlan([...panel.querySelectorAll('input:checked')].map(x => x.value))));
      const clear = $('dashPlanClear');
      if(clear) clear.addEventListener('click', () => setPlan([]));
    }
  }
  root.querySelectorAll('.dash-vendor-opt').forEach(btn => btn.addEventListener('click', () => {
    $('dashVendor').value = btn.dataset.code;
    change();
  }));
  // The 4 free-text fields (esp. Vendor code, since it silently rewrites
  // whatever you typed into a code) can't rely on 'change' alone -- a
  // script-set value doesn't always carry the "dirty" flag browsers use to
  // decide whether blur should fire it, and datalist-backed inputs are
  // inconsistent about this across browsers. blur + Enter fire regardless,
  // same as the From/To date fields already do above.
  ['dashVendor', 'dashRange', 'dashGroup', 'dashPuda'].forEach(id => {
    const el = $(id);
    el.addEventListener('blur', change);
    // Picking a suggestion applies it straight away (typing still waits for
    // blur/Enter) -- the browser marks a datalist pick as replacement text.
    if(id !== 'dashVendor') el.addEventListener('input', e => { if(e.inputType === 'insertReplacementText' || !e.inputType) change(); });
    el.addEventListener('keydown', e => { if(e.key === 'Enter'){ e.preventDefault(); change(); } });
  });
  // Live, as-you-type narrowing for Vendor code -- while a typed name is
  // still ambiguous or matches nothing yet, just refresh the floating
  // options list in place (cheap -- renderDashboard() rebuilds the whole
  // page, which would otherwise drop focus out of the field on every
  // keystroke). Only once it resolves to one vendor or a real code does it
  // commit via the full change()/re-render, same as blur always did, with
  // its focus/caret restored right after (see refocusCaret() in app.js).
  (() => {
    const vendorInput = $('dashVendor');
    vendorInput.addEventListener('input', () => {
      const raw = vendorInput.value;
      const lookup = vendorNameLookup(raw);
      if(lookup.type === 'ambiguous' || lookup.type === 'empty' || lookup.type === 'unmatched'){
        slot.setAmb(lookup.type === 'ambiguous' ? { raw, codes: lookup.codes } : null);
        vendorInput.classList.toggle('dash-vendor-ambiguous', !!slot.getAmb());
        vendorInput.title = dashVendorAmbiguousTip(slot.getAmb());
        const field = vendorInput.closest('.dash-vendor-field');
        const old = field.querySelector('.dash-vendor-options');
        if(old) old.remove();
        field.insertAdjacentHTML('beforeend', dashVendorOptionsHtml(slot.getAmb()));
        field.querySelectorAll('.dash-vendor-opt').forEach(btn => btn.addEventListener('click', () => {
          vendorInput.value = btn.dataset.code;
          change();
        }));
      } else {
        const pos = vendorInput.selectionStart;
        change();
        const el = $('dashVendor');
        if(el){ allFilterQuiet = true; el.focus(); allFilterQuiet = false; try { el.setSelectionRange(pos, pos); } catch(e){} }
      }
    });
  })();
  const reset = $('dashReset');
  if(reset) reset.addEventListener('click', () => { slot.set({ ...DASH_SCOPE_DEFAULTS }); rerender(); });
  root.querySelectorAll('.dash-chips .chip[data-k]').forEach(chip => chip.addEventListener('click', () => {
    const k = chip.dataset.k, cur = slot.get()[k];
    if(k === 'vendor') slot.setAmb(null);
    slot.set({ ...slot.get(), [k]: Array.isArray(cur) ? cur.filter(v => v !== chip.dataset.v) : '' });
    rerender();
  }));
}
/* ---------- CPC Corrections (user, 8-Dec-2026; only CPC_FIX_IDS, auth.js) ----------
   CPC_FIX (js/cpc-fix.js, built by the import): every raw item but service codes whose CPC
   should change. N and SOH > 0 -> A; B and SOH > 0 -> U; D/H/U and SOH <= 0 -> B, or ? when
   PO Qty > 0 (a PO is open, so it can't be blocked: check it). H/D with SOH 1 to the category's limit
   (Furniture / Kids Furniture 6, Accessory / other Kids 14, Mattress 4) -> U. WOS and SAPSA (V2286) are
   left off (user, 8-Dec-2026). Exported daily for updating. */
const CPC_FIX_KINDS = [['', 'All'], ['N>A', 'N to A'], ['B>U', 'B to U'], ['HD>U', 'H / D low stock to U'], ['>B', 'D / H / U to B'], ['?', '? (no stock, PO open)']];
const cpcKind = r => r[8] === '?' ? '?' : r[8] === 'B' ? '>B' : r[8] === 'U' && r[7] !== 'B' ? 'HD>U' : r[7] + '>' + r[8];
let cpcPick = '', cpcSearch = '';
function cpcRows(){
  const q = cpcSearch.trim().toLowerCase(), order = { 'N>A': 0, 'B>U': 1, 'HD>U': 2, '>B': 3, '?': 4 };
  return (typeof CPC_FIX === 'undefined' ? [] : CPC_FIX)
    .filter(r => (!cpcPick || cpcKind(r) === cpcPick) && (!q || r[0].toLowerCase().includes(q) || r[3].toLowerCase().includes(q)))
    .sort((a, b) => order[cpcKind(a)] - order[cpcKind(b)] || a[1].localeCompare(b[1]) || a[2].localeCompare(b[2]) || a[0].localeCompare(b[0], undefined, { numeric: true }));
}
function cpcBodyHtml(rows){
  if(!rows.length) return '<tr><td colspan="9" class="dash-empty">Nothing to correct here.</td></tr>';
  const n = v => v ? dashInt(v) : '0';
  return rows.map(r => '<tr><td class="l">' + dashEsc(r[1]) + '</td><td class="l">' + dashEsc(r[2]) + '</td><td class="l mono">' + dashEsc(r[0]) + '</td><td class="l">' + dashEsc(r[3]) + '</td>' +
    '<td>' + n(r[4]) + '</td><td>' + n(r[5]) + '</td><td>' + n(r[6]) + '</td>' +
    '<td class="c"><b>' + dashEsc(r[7]) + '</b></td><td class="c cpc-to' + (r[8] === '?' ? ' cpc-q' : '') + '"><b>' + dashEsc(r[8]) + '</b></td></tr>').join('');
}
function renderCpcFix(){
  const root = document.getElementById('cpcRoot');
  if(!root) return;
  const all = typeof CPC_FIX === 'undefined' ? [] : CPC_FIX, cnt = {};
  all.forEach(r => { const k = cpcKind(r); cnt[k] = (cnt[k] || 0) + 1; });
  const rows = cpcRows();
  root.innerHTML =
    dashHead('CPC Corrections', 'Items whose CPC should change') +
    '<p class="dash-sub cpc-rules">N with stock becomes A · B with stock becomes U · H or D with low stock (' + (IS_OC ? '1 to 6 Furniture / Kids Furniture, 1 to 14 Homeware / other Kids' : '1 to 6 Furniture / Kids Furniture, 1 to 14 Accessory / other Kids, 1 to 4 Mattress') + ') becomes U · D, H or U with no stock becomes B, or ? when a PO is still open (check it). ' + (IS_OC ? 'W and S are left out. ' : 'WOS and SAPSA are left out. ') +
      'SOH is the app\'s SOH, a negative location counted as 0; PO Qty is IT\'s pending order qty.</p>' +
    '<section class="dash-card wide cpc-card"><div class="band-period">' +
      '<div class="dash-seg" id="cpcSeg">' + CPC_FIX_KINDS.map(([k, l]) => '<button type="button" data-k="' + k + '"' + (cpcPick === k ? ' class="on"' : '') + '>' + dashEsc(l) + ' <span class="cpc-n">' + dashInt(k ? cnt[k] || 0 : all.length) + '</span></button>').join('') + '</div>' +
      '<input type="search" id="cpcSearch" class="cpc-search" placeholder="Item code or description…" autocomplete="off" value="' + dashEsc(cpcSearch) + '">' +
      '<button type="button" class="dash-btn ghost btn-export" id="cpcExport">Export to Excel</button></div>' +
      '<div id="cpcChips"></div><div class="dash-table-scroll cpc-scroll"><table class="dash-table cpc-table"><thead><tr><th class="l">Category</th><th class="l">Department</th><th class="l">SKU</th><th class="l">Description</th>' +
        '<th>Navision Qty</th><th>SOH</th><th>PO Qty</th><th class="c">CPC</th><th class="c">Corrected CPC</th></tr></thead>' +
        '<tbody id="cpcBody">' + cpcBodyHtml(rows) + '</tbody></table></div></section>';
  root.querySelectorAll('#cpcSeg [data-k]').forEach(b => b.addEventListener('click', () => { cpcPick = b.dataset.k; renderCpcFix(); }));
  const box = root.querySelector('#cpcSearch'), tags = root.querySelector('#cpcChips');
  const search = () => {
    cpcSearch = box.value; root.querySelector('#cpcBody').innerHTML = cpcBodyHtml(cpcRows());
    tags.innerHTML = !cpcSearch.trim() && !cpcPick ? '' : '<div class="filter-chips dash-chips">' + (cpcPick ? dashChip('data-c="pick"', 'Show', (CPC_FIX_KINDS.find(k => k[0] === cpcPick) || [])[1]) : '') +
      (cpcSearch.trim() ? dashChip('data-c="q"', 'Search', cpcSearch.trim()) : '') + '<button type="button" class="dash-btn ghost filters-active-btn" data-c="all">Clear all</button></div>';
  };
  box.addEventListener('input', search);
  tags.addEventListener('click', e => { const c = e.target.closest('[data-c]'); if(!c) return;
    if(c.dataset.c !== 'q') cpcPick = ''; if(c.dataset.c !== 'pick') cpcSearch = ''; renderCpcFix(); });
  search();
  root.querySelector('#cpcExport').addEventListener('click', () => withExportPassword(() => {
    const list = cpcRows(), label = (CPC_FIX_KINDS.find(k => k[0] === cpcPick) || CPC_FIX_KINDS[0])[1];
    downloadXlsx('CPC Corrections ' + STOCK_AS_OF + '.xlsx', 'CPC Corrections', { title: 'CPC Corrections',
      subtitle: dashInt(list.length) + ' items   ·   ' + label + (cpcSearch.trim() ? '   ·   Search: ' + cpcSearch.trim() : '') + '   ·   ' + dashAsOfText(),
      header: ['Category', 'Department', 'SKU', 'Description', 'Navision Qty', 'SOH', 'PO Qty', 'CPC', 'Corrected CPC'],
      types: ['text', 'text', 'center', 'text', 'int', 'int', 'int', 'center', 'center'], widths: [18, 24, 11, 46, 12, 10, 10, 7, 13],
      rows: list.map(r => [r[1], r[2], r[0], r[3], r[4], r[5], r[6], r[7], r[8]]) });
  }));
}

/* A refresh keeps the place (21-Dec-2026): the address keeps the page, this keeps the scroll and the filters that
   live in memory only (the other pages' filters are remembered per person already). Written as the tab goes away,
   read back once, only after a refresh, by the same person in the same business. */
function placeSave(){
  if(!CURRENT_EMPLOYEE_ID || CURRENT_ROLE === 'admin') return;
  const day = d => d ? dateToISO(d) : '';
  try { sessionStorage.setItem('place', JSON.stringify({ id: CURRENT_EMPLOYEE_ID, biz: BIZ, at: [scrollY, scrollX],
    trip: tripScope, tripHidden: [...tripHidden], review: { scope: prScope, mode: prMode, from: prFrom, to: prTo }, compare: { ...cmp, amb: null },
    sales: [salesTab, salesScope, salesToMonth, salesAvgMonths, salesStoreShow, salesSummaryView, salesStockScope],
    all: { ticks: Object.entries(activeFilters).map(([k, s]) => [k, [...s]]), cat: gridCatGroup, cons: gridCons, sort: gridSort, page: gridPage, win: statsWindow,
      focus: gridFocus && { ...gridFocus, codes: [...gridFocus.codes] }, cols: [...gridColFilters].map(([f, c]) => [f, { ...c, keep: c.keep && [...c.keep] }]),
      mode: gridDateRangeMode, from: day(gridDateRange.from), to: day(gridDateRange.to) } })); } catch(e){}
}
function placeRestore(){
  let P = null;
  try { P = JSON.parse(sessionStorage.getItem('place')); sessionStorage.removeItem('place'); } catch(e){}
  const nav = performance.getEntriesByType('navigation')[0];
  if(!P || !nav || nav.type !== 'reload' || P.id !== CURRENT_EMPLOYEE_ID || P.biz !== BIZ || CURRENT_ROLE === 'admin') return null;
  try {
    if(P.trip){ tripScope = P.trip; tripHidden = new Set(P.tripHidden); }
    if(P.review.from){ prScope = P.review.scope; prMode = P.review.mode; prFrom = P.review.from; prTo = P.review.to; }
    Object.assign(cmp, P.compare);
    [salesTab, salesScope, salesToMonth, salesAvgMonths, salesStoreShow, salesSummaryView, salesStockScope] = P.sales;
    const A = P.all, $ = id => document.getElementById(id), day = s => s ? prDate(s) : null;
    A.ticks.forEach(([k, vals]) => vals.forEach(v => activeFilters[k] && activeFilters[k].add(v)));
    document.querySelectorAll('.filter-opt input[data-filter]').forEach(cb => { cb.checked = activeFilters[cb.dataset.filter].has(filterKey(cb.dataset.filter, cb.value)); cb.closest('.filter-opt').classList.toggle('checked', cb.checked); });
    setGridCatGroup(A.cat); gridCons = $('gridConsSel').value = A.cons; gridSort = A.sort;
    if(A.focus){ gridFocus = { ...A.focus, codes: new Set(A.focus.codes) }; if(A.focus.typed) $('gridItemSearch').value = A.focus.typed; }
    A.cols.forEach(([f, c]) => gridColFilters.set(f, { ...c, keep: c.keep && new Set(c.keep) }));
    gridDateRangeMode = $('dateRangeModeSelect').value = A.mode;
    if(A.win !== 'all'){ $('statsWindowSelect').value = A.win; $('statsWindowSelect').dispatchEvent(new Event('change')); }
    updateFilterCounts(); updateFilterAvailability();
    if(A.from || A.to) gridDatesSet(day(A.from), day(A.to)); else renderFilterChips();
    gridPage = A.page; lastGridQuerySig = gridQuerySignature();   // same query, so the same page of it
  } catch(e){ console.error(e); }
  return P.at;
}
window.addEventListener('pagehide', placeSave);

document.querySelectorAll('[data-asof]').forEach(e => { e.textContent = dashAsOfText(); });   // the pages whose header sits in index.html
// Restore whatever the URL points at -- here rather than in app.js because
// this is the last script to load, so every view's renderer now exists.
// Not for the admin, whose console covers the app: drawing a page behind it only slows a business switch.
const placeAt = placeRestore();
if(CURRENT_ROLE !== 'admin') applyRoute(routeFromHash());
document.body.classList.remove('page-loading');
let placeGot = null;   // where the page really got to: shorter than asked while the sales history is still loading
if(placeAt) requestAnimationFrame(() => requestAnimationFrame(() => { window.scrollTo({ top: placeAt[0], left: placeAt[1], behavior: 'instant' }); placeGot = scrollY; }));
// the rest of the way once it has landed, unless the person has scrolled meanwhile
function placeAgain(){
  if(placeGot != null && scrollY === placeGot && placeGot < placeAt[0]) window.scrollTo({ top: placeAt[0], left: placeAt[1], behavior: 'instant' });
  placeGot = null;
}
// The launcher may already be up showing "Loading data…" -- fill its counts.
fillPrimaryStats();
