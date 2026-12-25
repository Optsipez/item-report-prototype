/* ============================================================
   ITEM REPORT PROTOTYPE — application logic
   ------------------------------------------------------------
   ITEMS and BRANCH_BY_ITEM are defined in js/data.js, which
   loads before this file.
   ============================================================ */

const NUM0 = { maximumFractionDigits: 0 };   // quantities show as whole numbers; stock keeps IT's decimals underneath (user, 7-Dec-2026)
// one formatter each, kept: toLocaleString builds a new one on every call, seconds over a big table (21-Dec-2026)
const numFmt = {}, numFmtOf = d => numFmt[d] || (numFmt[d] = new Intl.NumberFormat('en-US', { minimumFractionDigits: d, maximumFractionDigits: d }));
const q0 = v => Number.isInteger(v) ? v : Math.round(v);   // a decimal stock qty shown whole, integers untouched
const MONTHS = ['Jan','Feb','Mar','Apr','May','Jun','Jul','Aug','Sep','Oct','Nov','Dec'];

/* Lifestyle codes expand to their full names on display; anything not in this
   map is shown as-is, so new codes still render without a code change. */
const LIFESTYLE_LABELS = {
  TRANS: 'Transitional',
  MIMOD: 'Minimalist Modern',
  CNMOD: 'Contemporary Modern',
  CLASC: 'Classic',
  MODRN: 'Modern (Gnrl)',
  COMMN: 'Common',
  OFICE: 'Office',
};
function lifestyleLabel(code){
  if(code === undefined || code === null || code === '') return code;
  return LIFESTYLE_LABELS[String(code).trim().toUpperCase()] || code;
}

/* Which items exist is decided by the import (tools/stock_import.py): only
   items the Stock SetUp logic keeps (Action-FINAL = Keep-Fnl) are in ITEMS,
   so nothing is filtered out here. */

/* Range groups for the per-page All / KAF / WOS switch, by category code:
   KAF = Kids, Accessory, Furniture; WOS = Wall Paper & Window Décor, Office
   Furniture, Services. '' = All. An item with no category code is only in All.
   OC Home (14-Dec-2026): its categories are F, H (Homeware), K, W (Wall Paper) and S (Service);
   Homeware takes Accessory's place everywhere, so the groups are FHK and WS (user).
   The keys stay KAF / WOS in code; CAT_GROUP_LABEL is what people see. */
const CAT_GROUPS = IS_OC ? { KAF: ['K', 'H', 'F'], WOS: ['W', 'S'] } : { KAF: ['K', 'A', 'F'], WOS: ['W', 'O', 'S'] };
const CAT_GROUP_LABEL = IS_OC ? { KAF: 'FHK', WOS: 'WS' } : { KAF: 'KAF', WOS: 'WOS' };
const CAT_GROUP_TITLE = IS_OC ? { KAF: 'Furniture, Homeware, Kids', WOS: 'Wall Paper, Service' } : { KAF: 'Kids, Accessory, Furniture', WOS: 'Wall Paper, Office Furniture, Services' };
const SMALL_CAT = IS_OC ? 'H' : 'A';   // the small-goods category: Accessory in 2XL, Homeware in OC
const CAT_DESC_CODE = { 'kids': 'K', 'accessory': 'A', 'homeware': 'H', 'furniture': 'F', 'wall paper & window décor': 'W', 'wall paper & window decor': 'W', 'office furniture': 'O', 'services': 'S', 'service': 'S' };
function inCatGroup(code, g){ return !g || CAT_GROUPS[g].includes(String(code || '').trim().toUpperCase()); }
const catGroupSeg = (id, g) => '<div class="dash-seg cat-seg" id="' + id + '" role="group" aria-label="Display filter">' +
  [['', 'All'], ['KAF', CAT_GROUP_LABEL.KAF], ['WOS', CAT_GROUP_LABEL.WOS]].map(([v, l]) => '<button type="button" data-g="' + v + '" class="' + (v === (g || '') ? 'on' : '') + '" title="' + (CAT_GROUP_TITLE[v] || 'Every category') + '">' + l + '</button>').join('') + '</div>';

/* Consignment items that pass every other keep step (tools/stock_import.py). Not in ITEMS:
   All Products and Option Count add them when their Consignment switch is All (default Out).
   They get the same per-item set-up as ITEMS below (STOCK_ITEMS_ALL). */
const CONS_STOCK = typeof CONS_STOCK_ITEMS !== 'undefined' ? CONS_STOCK_ITEMS : [];
const STOCK_ITEMS_ALL = ITEMS.concat(CONS_STOCK);
const consItemsFor = mode => mode === 'all' ? STOCK_ITEMS_ALL : ITEMS;
const consSelect = (id, mode, label = 'Consignment', tip = 'Consignment items (stock Cons. Status = Yes): Out leaves them out, All adds them') => '<label class="cons-sel" title="' + tip + '">' + label + ' ' +
  '<select id="' + id + '"><option value="out"' + (mode === 'all' ? '' : ' selected') + '>Out</option><option value="all"' + (mode === 'all' ? ' selected' : '') + '>All</option></select></label>';

/* Size Master / Fabric / Price Point come from js/item-attrs.js (Stock Data sheet);
   copy them onto each item so they behave like any other field. */
STOCK_ITEMS_ALL.forEach(it => {
  const a = (typeof ITEM_ATTRS !== 'undefined' && ITEM_ATTRS[it['Item Code']]) || [];
  it['Size Master'] = a[0] || '';
  it['Fabric'] = a[1] || '';
  it['Price Point'] = a[2] || 'EMPTY';   // shown and filtered as EMPTY when IT has none
});

/* ============================================================
   AVG — "U-FNL AVG" demand figure
   ------------------------------------------------------------
   Ported verbatim from the Navision sales workbook. Works off a
   rolling 13-month sales window (newest first) ending at the most
   recent month that has any sale anywhere in the data.

   Each sub-average is the mean of only the *non-zero* months in
   its window, rounded (Excel ROUND, half away from zero); an
   empty window is 0. AVG is then the largest of:
     - months 2-4 average
     - months 1-3 avg  (raised to month 1 if that month is higher)
     - months 4-6 avg
     - months 7-9 avg
     - months 10-13 avg
     - months 2-7 avg   ("recent 6")
     - months 8-13 avg  ("old 6")
     - months 4-9 avg   ("middle 6")
   ============================================================ */
function excelRound(x){
  return (x < 0 ? -1 : 1) * Math.floor(Math.abs(x) + 0.5);
}
function nonZeroAvg(win){
  const count = win.reduce((n, v) => n + (v !== 0 ? 1 : 0), 0);
  if(count === 0) return 0;
  return excelRound(win.reduce((a, b) => a + b, 0) / count);
}
function trailingSales(item, anchorYear, anchorMonth, n){
  const s = [];
  let y = anchorYear, m = anchorMonth;
  for(let i = 0; i < n; i++){
    const yr = item.years[String(y)];
    s.push(yr ? (yr.sales[m] || 0) : 0);
    if(--m < 0){ m = 11; y--; }
  }
  return s;
}
// Same walk-back-by-month shape as trailingSales, but over stock RECEIVED
// (GRN) instead of sales — used by Total Received Qty's windowed total.
function trailingStock(item, anchorYear, anchorMonth, n){
  const s = [];
  let y = anchorYear, m = anchorMonth;
  for(let i = 0; i < n; i++){
    const yr = item.years[String(y)];
    s.push(yr ? (yr.stock[m] || 0) : 0);
    if(--m < 0){ m = 11; y--; }
  }
  return s;
}

/* Sell-through = Sold ÷ (Sold + SOH) × 100. Naturally bounded to [0,100]
   whenever soh >= 0 (no stock left = 100%, nothing sold = 0%), so unlike the
   old Sold÷Received version there's no over-100%/999+% case to cap. Both
   zero (nothing sold, nothing on hand) is "no data" (null), not 0%. */
function sellThroughPct(soldTotal, sohTotal){
  const denom = soldTotal + sohTotal;
  return denom > 0 ? (soldTotal / denom) * 100 : null;
}
function sellThroughText(pct){
  return pct == null ? '—' : Math.round(pct) + '%';
}

/* Tiny inline 13-mo Trend cell — a single fill bar (no line/SVG): Sold ÷
   (Sold + SOH), filling left to right. Click opens the full
   period-by-period breakdown. Sold is ytdSold() itself (the same rolling
   window as the YTD Sold column); SOH is the item's current live snapshot
   (sohValue()), not window-dependent, so it's the same number at every
   stats-window setting. */
// The bar markup itself, shared by the grid's 13-mo Trend cell and the
// date-range popup's Trend column below — same visual, different totals in.
function miniVBar(sohTotal, soldTotal, title, emptyTitle){
  return pctBar(sellThroughPct(soldTotal, sohTotal), title, emptyTitle);
}
// Same bar from a ready-made %, filled up to 100 (Recovery % can run past it)
function pctBar(pct, title, emptyTitle){
  if(pct == null) return '<span class="spark-empty" title="' + (emptyTitle || 'No stock or sales activity') + '">—</span>';
  return '<span class="mini-vbar" title="' + title + '">' +
    '<span class="mini-vbar-pct">' + sellThroughText(pct) + '</span>' +
    '<span class="mini-vbar-track">' +
      '<span class="mini-vbar-seg mini-vbar-seg-sale" style="width:' + Math.min(pct, 100).toFixed(1) + '%"></span>' +
    '</span>' +
    '</span>';
}
function trendMiniBar(item){
  const n = statsWindowMonthCount();
  const sohTotal = sohValue(item);
  const soldTotal = ytdSold(item);
  const clickHint = ' — click for the full ' + n + '-month breakdown';
  const pctText = sellThroughText(sellThroughPct(soldTotal, sohTotal));
  const title = 'SOH ' + sohTotal.toLocaleString('en-US', NUM0) + '  ·  ' + ytdSoldLabel() + ' ' + soldTotal.toLocaleString('en-US', NUM0) +
    '  ·  ' + pctText + ' (Sold ÷ (Sold + SOH))' + clickHint;
  return miniVBar(sohTotal, soldTotal, title, 'No stock or sales activity' + clickHint);
}

/* Trend popup — one column per period (current month, then N 3-month
   periods), using the stats window's month count (n) — defaults to all 13
   when n is omitted, e.g. for callers that always want the full history
   regardless of the toggle (totalReceivedQty's 'all' branch). Same
   proportional-fill idea as the mini cell above: each column is always
   fully coloured, Stock (gold) down from the top and Sold (blue) up from
   the bottom, meeting at Sold's actual share of the two that period — plus
   the same fixed white centre line. */
function monthlySeries(item, n){
  const win = n ? MONTH_WINDOW.slice(MONTH_WINDOW.length - n) : MONTH_WINDOW;
  return win.map(w => {
    const yr = item.years[String(w.year)];
    return yr ? (yr.sales[w.m] || 0) : 0;
  });
}
function monthlyStockSeries(item, n){
  const win = n ? MONTH_WINDOW.slice(MONTH_WINDOW.length - n) : MONTH_WINDOW;
  return win.map(w => {
    const yr = item.years[String(w.year)];
    return yr ? (yr.stock[w.m] || 0) : 0;
  });
}
/* Total Received Qty — stock received (GRN) summed over the same rolling
   13-month window as the 13-mo Trend column, not a fixed calendar year. */
function totalReceivedQty(item){
  const n = statsWindowMonthCount();
  if(n >= 13) return monthlyStockSeries(item).reduce((a, b) => a + b, 0);
  return trailingStock(item, REPORT_MONTH.year, REPORT_MONTH.month, n).reduce((a, b) => a + b, 0);
}
// Oldest->newest indices into an n-month window, grouped into 3-month
// chunks with the current (last) month always its own trailing group of 1
// — e.g. n=13 (All) gives [[0,1,2],[3,4,5],[6,7,8],[9,10,11],[12]], the
// original fixed grouping. n-1 is always a multiple of 3 for every stats
// window size (4, 7, 10, 13), so this never leaves an uneven leftover chunk.
function trendBucketIdx(n){
  const idx = [];
  for(let i = 0; i < n - 1; i += 3) idx.push([i, i + 1, i + 2]);
  idx.push([n - 1]);
  return idx; 
}
function trendBars(item){
  const n = statsWindowMonthCount();
  const sold = monthlySeries(item, n), stock = monthlyStockSeries(item, n);
  const windowSlice = MONTH_WINDOW.slice(MONTH_WINDOW.length - n);
  const bars = trendBucketIdx(n).map(idxs => {
    const soldTotal = idxs.reduce((a, i) => a + sold[i], 0);
    const stockTotal = idxs.reduce((a, i) => a + stock[i], 0);
    return {
      soldTotal, stockTotal, monthCount: idxs.length,
      from: windowSlice[idxs[0]], to: windowSlice[idxs[idxs.length - 1]],
    };
  });
  bars.reverse();   // newest -> oldest, current month first, matching the grid's month order
  return bars;
}
// SOH has no historical/per-period equivalent in this app's data (it's
// always a live current snapshot, unlike Sold/Received which are tracked
// per month) — so every period's bar uses the SAME current sohValue(item)
// as its "Sold + SOH" denominator, matching the mini cell's own number.
function buildTrendChart(item){
  const bars = trendBars(item);
  const sohNow = sohValue(item);
  const bLabel = b => b.monthCount === 1 ? monthColLabel(b.from)
    : b.from.year === b.to.year ? monthColLabel(b.from).slice(0, 3) + '–' + monthColLabel(b.to)
    : monthColLabel(b.from) + '–' + monthColLabel(b.to);

  const legend = '<div class="tr-legend">' +
    '<span class="tr-legend-item"><span class="tr-legend-dot tr-legend-dot-sale"></span>Sold ÷ (Sold + SOH now, ' + sohNow.toLocaleString('en-US', NUM0) + ')</span>' +
    '</div>';

  const cols = bars.map(b => {
    const pct = sellThroughPct(b.soldTotal, sohNow);
    const isEmpty = pct == null;
    const fillPct = isEmpty ? 0 : pct.toFixed(1);
    const pctText = sellThroughText(pct);
    const title = bLabel(b) + ': Sold ' + b.soldTotal.toLocaleString('en-US', NUM0) +
      '  ·  Received ' + b.stockTotal.toLocaleString('en-US', NUM0) +
      '  ·  SOH now ' + sohNow.toLocaleString('en-US', NUM0) +
      (isEmpty ? '' : '  ·  ' + pctText);
    // Nothing sold that period and nothing on hand now — nothing to
    // compare, so a neutral empty bar rather than a meaningless 0/0 result.
    const bar = isEmpty
      ? '<div class="tr-vbar tr-vbar-empty"></div>'
      : '<div class="tr-vbar">' +
          '<span class="tr-vbar-seg tr-vbar-seg-sale" style="height:' + fillPct + '%"></span>' +
        '</div>';
    return '<div class="tr-col-item" title="' + title + '">' +
        bar +
        '<div class="tr-col-label">' + bLabel(b) + '</div>' +
        '<div class="tr-col-vals">' +
          '<span class="tr-col-stock">' + (b.stockTotal === 0 ? '—' : b.stockTotal.toLocaleString('en-US', NUM0)) + '</span>' +
          ' / ' +
          '<span class="tr-col-sale">' + (b.soldTotal === 0 ? '—' : b.soldTotal.toLocaleString('en-US', NUM0)) + '</span>' +
        '</div>' +
        '<div class="tr-col-pct">' + (isEmpty
          ? '—'
          : '<span class="tr-col-pct-num">' + pctText + '</span><span class="tr-col-pct-lbl"> sell-thru</span>') + '</div>' +
      '</div>';
  }).join('');

  return '<div class="tr-chart">' + legend + '<div class="tr-cols">' + cols + '</div></div>';
}
let trendModalReturn = null;
function openTrendModal(item){
  if(!item) return;
  document.getElementById('trTitle').textContent = statsWindowMonthCount() + '-month trend — ' + item['Description'];
  document.getElementById('trSub').textContent = item['Item Code'];
  document.getElementById('trBody').innerHTML = buildTrendChart(item);

  const modal = document.getElementById('trendModal');
  modal.hidden = false;
  modal.setAttribute('aria-hidden', 'false');
  document.body.style.overflow = 'hidden';
  trendModalReturn = document.activeElement;
  document.getElementById('trClose').focus();
}
function closeTrendModal(){
  const modal = document.getElementById('trendModal');
  if(modal.hidden) return;
  modal.hidden = true;
  modal.setAttribute('aria-hidden', 'true');
  document.body.style.overflow = '';
  if(trendModalReturn && trendModalReturn.focus) trendModalReturn.focus();
}
(function(){
  const modal = document.getElementById('trendModal');
  if(!modal) return;
  modal.querySelectorAll('[data-tr-close]').forEach(el => el.addEventListener('click', closeTrendModal));
  document.addEventListener('keydown', e => { if(e.key === 'Escape') closeTrendModal(); });
})();

/* Months-of-cover cell: value + a health bar (red <1, amber <2.5, green above). */
/* Colour bands for months-of-cover (SM / PM):
   X or under 3 months -> red, 3–5 -> gold, over 5 -> green. */
function coverCell(v){
  const isX = v === 'X';
  const n = parseFloat(v);
  const cls = isX ? 'cover-crit'
    : !isFinite(n) ? 'cover-flat'
    : n < 3 ? 'cover-crit'
    : n <= 5 ? 'cover-warn'
    : 'cover-ok';
  const w = isX ? 8 : Math.max(6, Math.min(100, (n / 8) * 100));
  return '<span class="cover ' + cls + '">'
    + '<span class="cover-v">' + v + '</span>'
    + '<span class="cover-track"><span class="cover-fill" style="width:' + w.toFixed(0) + '%"></span></span>'
    + '</span>';
}
/* The 8 named sub-windows from the ported U-FNL AVG formula above, as
   [startMonth, endMonth] in the app's 1-indexed "month 1 = current" scheme.
   Generalized so AVG at every stats-window size (3+1/6+1/9+1/All) runs this
   SAME formula — just with whichever sub-windows don't fit inside a smaller
   window dropped, rather than a different simplified rule for the shorter
   settings. A sub-window is used only when its end month is within the
   months actually in scope; at 13 months every one of them fits, so this
   reduces to exactly the original formula unchanged. */
const AVG_SUBWINDOWS = [
  { start: 2, end: 4 },                          // Recent 3
  { start: 1, end: 3, monthOneOverride: true },  // Avg 123M (month 1 can override this one)
  { start: 4, end: 6 },                          // Avg 456M
  { start: 7, end: 9 },                          // Avg 789M
  { start: 10, end: 13 },                        // Avg 10-13M
  { start: 2, end: 7 },                          // Avg 6M (recent 6)
  { start: 8, end: 13 },                         // Avg Old 6M
  { start: 5, end: 10 },                         // Mid Avg
];
function avgFnl(item, anchor, totalMonths){
  const n = totalMonths || 13;
  const s = trailingSales(item, anchor.year, anchor.month, n);
  const candidates = AVG_SUBWINDOWS.filter(w => w.end <= n).map(w => {
    const avg = nonZeroAvg(s.slice(w.start - 1, w.end));
    return w.monthOneOverride ? Math.max(s[0], avg) : avg;
  });
  return excelRound(Math.max(...candidates));
}
function detectAvgAnchor(){
  const years = [...new Set(ITEMS.flatMap(it => Object.keys(it.years).map(Number)))].sort((a, b) => b - a);
  for(const y of years){
    for(let m = 11; m >= 0; m--){
      if(ITEMS.some(it => it.years[String(y)] && (it.years[String(y)].sales[m] || 0) !== 0)){
        return { year: y, month: m };
      }
    }
  }
  return { year: years[0] || new Date().getFullYear(), month: 11 };
}
const AVG_ANCHOR = detectAvgAnchor();

/* ============================================================
   MONTH WINDOW — the 13-month reporting strip
   ------------------------------------------------------------
   From Book1.xlsx "Setup Mon" ("Final Item Month Link"): the anchor is
   MONTH(report date) — the CURRENT month, always, regardless of how much
   data that month has yet. Keep the months from (anchor month, prior
   year) through (anchor month, this year): a rolling 13-month window,
   e.g. run in May 2026 → May 2025 … May 2026; run in September → Sep
   2025 … Sep 2026. The "Sold by Month" / "Stock In by Month" strips
   (grid + Item Lookup) show exactly these 13 months, oldest → newest,
   as one continuous run across the year boundary.
   (Production reads the run date from the export; here it's today.)
   ============================================================ */
const REPORT_MONTH = (function(){
  const d = new Date();
  return { year: d.getFullYear(), month: d.getMonth() };
})();
const MONTH_WINDOW = (function(){
  const out = [];
  let y = REPORT_MONTH.year, m = REPORT_MONTH.month;
  for(let i = 0; i < 13; i++){
    out.push({ year: y, m: m });
    if(--m < 0){ m = 11; y--; }
  }
  return out.reverse();          // oldest first
})();
function monthColLabel(w){ return MONTHS[w.m] + "'" + String(w.year).slice(-2); }

/* Index of the last month in MONTH_WINDOW that any item actually sold in — i.e.
   where the elapsed part of the window ends. The trend sparkline stops here so
   it never draws a phantom drop for a month that hasn't happened yet. */
const MONTH_WINDOW_LAST_DATA = (function(){
  let last = 0;
  MONTH_WINDOW.forEach((w, i) => {
    if(ITEMS.some(it => {
      const yr = it.years[String(w.year)];
      return yr && (yr.sales[w.m] || 0) !== 0;
    })) last = i;
  });
  return last;
})();

/* Column header text/tooltip for the 13-mo Trend column — dynamic because,
   like YTD Sold, its whole window shrinks with the stats-window toggle.
   Unlike YTD Sold, the header text itself doesn't need relabeling (no
   dedicated column name to keep honest, just a plain number of months), so
   only the tooltip changes; label swaps "13-mo" for "N-mo" purely for
   visual consistency with the other dynamic headers. */
function sparkLabel(){
  return statsWindow === 'all' ? '13-mo Trend' : statsWindow + '-Mo Trend';
}
function sparkTip(){
  const n = statsWindowMonthCount();
  const periods = (n - 1) / 3;
  return 'Sell-through = ' + ytdSoldLabel() + ' ÷ (' + ytdSoldLabel() + ' + SOH) × 100 — a single\n' +
    'blue fill bar. SOH is the item\'s current stock on hand (WH SOH + SR\n' +
    'Qty), so it\'s the same number at every stats-window setting, not a\n' +
    'trailing total like ' + ytdSoldLabel() + ' is. The two totals are exactly\n' +
    ytdSoldLabel() + ' and SOH from their own columns, so this bar always\n' +
    'agrees with them.\n' +
    'Click for a full breakdown: the current month, then ' + periods + ' 3-month period' + (periods === 1 ? '' : 's') + '\n' +
    'going backwards, each measured against today\'s SOH (there\'s no\n' +
    'historical SOH to break down period by period).';
}

/* Plan-code-"N" items have no useful sales history (they're new), so their AVG
   is estimated from the incoming PO Qty instead — a percentage that tapers as
   the order gets bigger. Workbook rule:
     IF(plan = "N", ROUND(PO-Qty * rate(PO-Qty)))
   rate: <100 -> 0.30, <300 -> 0.27, <700 -> 0.25, otherwise 0.22 */
function poQtyAvgRate(qty){
  if(qty < 100) return 0.30;
  if(qty < 300) return 0.27;
  if(qty < 700) return 0.25;
  return 0.22;
}
/* Stats window — lets AVG / YTD Sold / Total Received Qty (and anything
   derived from them, i.e. SM/PM) all be recalculated over a shorter trailing
   span instead of the app's full history. 'all' is today's existing
   behavior, unchanged. The other settings mean "N trailing months PLUS the
   current month" — e.g. '3' is a 4-month total window — per how the
   business already counts these (the current month is always included on
   top of however many months back you pick). Changing this needs
   refreshStatsWindowDependents() to recompute the cached fields, then a
   re-render — see the #statsWindowSelect handler. */
let statsWindow = 'all'; // 'all' | '3' | '6' | '9'
function statsWindowMonthCount(){
  if(statsWindow === '3') return 4;
  if(statsWindow === '6') return 7;
  if(statsWindow === '9') return 10;
  return 13;
}
function itemAvg(item){
  if(String(item['Current Plan Code']).trim().toUpperCase() === 'N'){
    const qty = Number(item['PO-Qty']) || 0;
    return excelRound(qty * poQtyAvgRate(qty));
  }
  return avgFnl(item, AVG_ANCHOR, statsWindowMonthCount());
}
/* Months of cover, to one decimal:
     SM = SOH    / AVG
     PM = PO Qty / AVG
   If AVG is 0 (can't divide) or the result works out to 0, show "X". */
/* Margin%  (was/now) = (sell − cost) / sell — margin as a share of the
   selling price.
   Margin Fct (was/now) = sell / cost — the existing "Mrg Factor" field is
   this same ratio at NOW; these are computed fresh here (rather than read
   off a raw column) so WAS gets the equivalent figure too. */
function marginPct(sell, cost){
  if(!sell) return null;
  return (sell - cost) / sell;
}
function marginFactor(sell, cost){
  if(!cost) return null;
  return sell / cost;
}
function fmtMarginFactor(v){
  return v == null || !isFinite(v) ? '—' : v.toFixed(2) + 'x';
}
function monthsOfCover(qty, avg){
  if(!avg) return 'X';
  const r = Math.round((qty / avg) * 10) / 10;
  return r === 0 ? 'X' : r.toFixed(1);
}
/* Navision Stock — Navision U-SOH + M-SOH (UAE stock on hand + Oman market
   stock), per item. Real per-item figures for the full catalog, ingested
   from "2XL Data 16-Sep-26.xlsx" (Stock Data, columns "U-SOH" and "M-SOH")
   into NAV_STK_BY_ITEM in data.js — kept as { u, m } there so the split
   stays visible. */
function navStockValue(item){
  const r = NAV_STK_BY_ITEM[item['Item Code']];
  return r ? r.u + r.m : 0;
}
function mSohValue(item){
  const r = NAV_STK_BY_ITEM[item['Item Code']];
  return r ? r.m : 0;
}
/* Stock comes only from the stock ledger (stock-ledger.js, user 7-Dec-2026): every
   raw item x every stock column, raw qty. The maps the rest of the app reads are
   built from it here, for the items the app shows (Keep + Consignment):
   BRANCH_BY_ITEM the UAE locations in SOH, SR_QTY_OMAN_BY_ITEM the Oman ones,
   NAV_STK_BY_ITEM IT's own U-SOH / M-SOH totals. Locations out of SOH (damaged,
   workshop, reserve, ...) stay in the ledger only, for the export. */
const BRANCH_BY_ITEM = {}, SR_QTY_OMAN_BY_ITEM = {}, NAV_STK_BY_ITEM = {};
const OMAN_LOCS = IS_OC ? ['M-AVNML', 'M-OMNWH'] : ['M-MOMAN', 'M-WHOMN'];   // [store, warehouse]; OC Home's are empty today
(() => {
  const OMAN = { 'M-Tot Pending Order Qty': 'pend', [OMAN_LOCS[0]]: 'moman', [OMAN_LOCS[1]]: 'whomn' };
  const uae = LEDGER_LOCS.filter(l => l[2] && !OMAN[l[0]]).map(l => l[0]);
  const shown = LEDGER_ITEMS.map(it => it[1] === 'Keep' || it[1] === 'Consignment');
  LEDGER_ITEMS.forEach((it, k) => { if(!shown[k]) return;
    BRANCH_BY_ITEM[it[0]] = Object.fromEntries(uae.map(c => [c, 0]));
    SR_QTY_OMAN_BY_ITEM[it[0]] = { pend: 0, moman: 0, whomn: 0 };
    NAV_STK_BY_ITEM[it[0]] = { u: it[5], m: it[6] }; });
  for(let i = 0; i < LEDGER.length; i += 3){
    const k = LEDGER[i], loc = LEDGER_LOCS[LEDGER[i + 1]];
    if(!shown[k] || !loc[2]) continue;
    const code = LEDGER_ITEMS[k][0];
    if(OMAN[loc[0]]) SR_QTY_OMAN_BY_ITEM[code][OMAN[loc[0]]] = LEDGER[i + 2];
    else BRANCH_BY_ITEM[code][loc[0]] = LEDGER[i + 2];
  }
})();
/* UAE retail stores (from the branch data / Stk Data). Excludes the Sharjah
   warehouse + DC (SAJWH, DCSHJ) and the Oman market (M-SOH). "Displayed in a
   store" = holds positive stock there. */
const UAE_STORES = IS_OC ? ['KLDYA','DHMAL','ZAHYA','MCCML','DALML','ALAIN']   // OC Home (user, 10-Dec-2026); MEGML (Mega Mall) closed, out 14-Dec-2026
  : ['REGUS','MARIN','JUMRA','DALMA','ALNML','GALER','RAKMA','ZAHIA','PARKC','BRSHA'];
function uaeStoreCount(item){
  const b = BRANCH_BY_ITEM[item['Item Code']] || {};
  return UAE_STORES.reduce((n, code) => n + ((b[code] || 0) > 0 ? 1 : 0), 0);
}
/* Clearance / web / click-and-collect stock, on top of the 10 UAE stores —
   still part of "everything sitting in/around a store", just not tied to one
   specific store's own bin. Source: Book2.xlsx (Sheet1). */
const SOH_EXTRA_CODES = IS_OC ? ['CLRNC', 'CL-DCSHJ', 'WEBSTR'] : ['CLRNC', 'CL-DCSHJ', 'WEBSTR', 'CL-JUMRA', 'CL-MARIN', 'CL-REGUS'];
/* Store stock = the 10 UAE stores' stock, their display-model ("-DM") stock,
   and the clearance/web/click-and-collect codes above — "everything sitting
   in or around a store". This used to BE the SOH column; it's now just the
   base SR Qty builds on (see below), since SOH itself is now WH SOH + SR
   Qty (see sohValue further down). Source: Book2.xlsx (Sheet1). */
function storeStockValue(item){
  const b = BRANCH_BY_ITEM[item['Item Code']] || {};
  // Each branch/extra code's own qty is floored at 0 first — a negative reading
  // at one store/code shouldn't be able to drag down the total from the rest.
  const stores = UAE_STORES.reduce((sum, code) => sum + Math.max(0, b[code] || 0) + Math.max(0, b[code + '-DM'] || 0), 0);
  const extra = SOH_EXTRA_CODES.reduce((sum, code) => sum + Math.max(0, b[code] || 0), 0);
  return stores + extra;
}
/* SR Qty = store stock (above) + Oman's M-Tot Pending Order Qty + M-MOMAN +
   M-WHOMN. The three Oman fields aren't in BRANCH_BY_ITEM (that's UAE
   store/warehouse data), so they get their own map — SR_QTY_OMAN_BY_ITEM in
   data.js, real per-item figures for the full catalog, ingested from
   "2XL Data 16-Sep-26.xlsx" (Stock Data). */
/* The Oman toggle bar (syncOmanToggle(), above the grid header) controls
   whether the Oman fields (M-Tot Pending Order Qty, M-MOMAN, M-WHOMN) are
   folded into SR Qty, or SR Qty is just store stock. */
let srQtyInclOman = true;
function srQtyValue(item){
  const base = storeStockValue(item);
  if(!srQtyInclOman) return base;
  const r = SR_QTY_OMAN_BY_ITEM[item['Item Code']];
  const extra = r ? Math.max(0, r.pend) + Math.max(0, r.moman) + Math.max(0, r.whomn) : 0;
  return base + extra;
}
/* SOH = WH SOH (the two UAE warehouses) + SR Qty (store stock, plus Oman
   when that's toggled in). Since SR Qty's Oman badge changes SR Qty, SOH
   moves with it too — this is a live formula, not a fixed snapshot, so
   anything showing SOH needs recomputing whenever that toggle flips (see
   refreshSohDependents, called from the toggle's click handler). */
function sohValue(item){
  return whSohValue(item) + srQtyValue(item);
}

/* Units sold in the trailing window — always a rolling total anchored on the
   current month, never a calendar year-to-date. At 'all' that's the full
   13 months (matching the 13-mo Trend / AVG / Total Received Qty columns);
   at 3/6/9 it's that many months plus the current one, same as everywhere
   else the stats-window toggle applies. */
function ytdSold(it){
  const n = statsWindowMonthCount();
  return trailingSales(it, REPORT_MONTH.year, REPORT_MONTH.month, n).reduce((a, b) => a + b, 0);
}
/* Column header text/tooltip for the YTD Sold field — "N-Mo Sold" at every
   setting (13 at 'all'), never "YTD", since it's never a calendar year-to-
   date figure. */
function ytdSoldLabel(){
  return statsWindow === 'all' ? '13-Mo Sold' : statsWindow + '-Mo Sold';
}
function ytdSoldTip(){
  if(statsWindow === 'all') return 'Units sold in the trailing 13 months (the same rolling window as 13-mo Trend).';
  return 'Units sold in the trailing ' + statsWindowMonthCount() + ' months (the ' + statsWindow +
    ' months before now, plus the current month).';
}
// AVG and Total Received Qty keep their header text either way (neither name
// implies a specific period the way "YTD" does), but their tooltips need to
// say which window is actually active or they'd misleadingly always
// describe the 13-month/full-history version.
function avgTip(){
  if(statsWindow === 'all') return 'AVG = U-FNL AVG, the rolling 13-month demand formula (the larger of several weighted sales-history windows).';
  return 'AVG over the trailing ' + statsWindowMonthCount() + ' months (the ' + statsWindow + ' months before now, plus the current month): same U-FNL formula as the 13-month version, using whichever of its sub-windows fit inside this shorter span.';
}
function totalRcvdTip(){
  if(statsWindow === 'all') return 'Total Received Qty = stock received (GRN), summed over the same rolling 13-month window as the 13-mo Trend column.';
  return 'Total Received Qty = stock received (GRN), summed over the trailing ' + statsWindowMonthCount() + ' months (the ' + statsWindow + ' months before now, plus the current month).';
}
/* STK Age — how long the current stock has been sitting, bucketed per the
   Navision "Aging For Stock File" reference table, measured from Lrcv Date
   (last received) against REPORT_MONTH (this app's "today", same anchor as
   AVG/YTD Sold/13-mo Trend). Age is whole calendar months, not days — e.g.
   an item received in August when today is September is 1 month old,
   regardless of which day of either month. __stkAgeSno is the reference
   table's own bucket-order number (0=New … 7=24 Above) — stored only for
   sorting, never displayed.
   Plan Code "N" is its own case, entirely separate from the numeric
   ladder — it's ALWAYS "New" in some form regardless of what the date
   would otherwise compute to: "New*" if Lrcv Date is on file (it just
   hasn't been long enough to matter, or the date's presence itself is
   worth flagging with the asterisk), "New" if there's no date at all.
   Every other Plan Code always runs the real 0–3/3–6/…/24-Above ladder —
   never "New"/"New*", even if the date happens to fall in the current
   month (that no-longer short-circuits to "New" the way it used to; it
   just lands in "0-3" like any other recent date). No Lrcv Date on a
   non-N item is treated as if it were received 01-Jan-2015 — a fixed
   placeholder, not a data patch, so it keeps working once live Navision
   data is connected — and runs through that exact same ladder. */
function stkAgeFor(it){
  const raw = it['Lrcv Date'];
  const m = raw ? String(raw).match(/^(\d{2})-(\d{2})-(\d{4})$/) : null;

  if(String(it['Current Plan Code']).trim().toUpperCase() === 'N'){
    return m ? { label: 'New*', sno: 0 } : { label: 'New', sno: 0 };
  }

  const lrcvYear = m ? Number(m[3]) : 2015, lrcvMonth = m ? Number(m[2]) - 1 : 0;
  const ageMonths = (REPORT_MONTH.year - lrcvYear) * 12 + (REPORT_MONTH.month - lrcvMonth);
  if(ageMonths < 3) return { label: '0-3', sno: 1 };
  if(ageMonths < 6) return { label: '3-6', sno: 2 };
  if(ageMonths < 9) return { label: '6-9', sno: 3 };
  if(ageMonths < 12) return { label: '9-12', sno: 4 };
  if(ageMonths < 18) return { label: '12-18', sno: 5 };
  if(ageMonths < 24) return { label: '18-24', sno: 6 };
  return { label: '24 Above', sno: 7 };
}
/* All Products' L-Cost column (other pages use the raw landed cost). Unit
   cost: landed cost, else the latest, previous, then first non-zero FOB converted
   to AED x 1.25, else 0. FX_TO_AED: the company's USD rate, and the fixed EUR rate
   logistics gave (the bank's actual EUR rate varies). A FOB with no
   currency takes its vendor's (Vendor Currency, tools/stock_import.py); with none
   there either, or one not listed, it gives no cost (blank) rather than a wrong one. */
const FX_TO_AED = { AED: 1, USD: 3.67, EUR: 4.2, GBP: 4.2 };   // USD 3.67, GBP 4.2: user, 7-Dec-2026
const FOB_LANDED_FACTOR = 1.25;
const round2 = v => Math.round(v * 100 + 1e-6) / 100;   // 1e-6: 1001.165 can sit just under its .5 in binary
// FOB (Latest, else Previous, else First) in AED, unrounded, 0 with no FOB or rate.
// PO Cost on SIM PIM and the Sales Dashboard = PO Qty x this (user, 7-Dec-2026: FOB only, never landed)
function fobAed(it){
  const fob = Number(it['Latest FOB Cost']) || Number(it['Previous FOB Cost']) || Number(it['First FOB']) || 0;
  return fob * (FX_TO_AED[it['Currency Code'] || it['Vendor Currency']] || 0);
}
// All Products' L-Cost: landed, else FOB to AED x 1.25
function poUnitCost(it){
  const landed = Number(it['L-Cost (Aed)']) || 0;
  if(landed) return landed;
  const fob = Number(it['Latest FOB Cost']) || Number(it['Previous FOB Cost']) || Number(it['First FOB']) || 0;
  if(!fob) return 0;
  const rate = FX_TO_AED[it['Currency Code'] || it['Vendor Currency']];
  return rate ? round2(fob * rate * FOB_LANDED_FACTOR) : null;
}
// All Products' L-Cost column shows PO Unit Cost; amber when it is the FOB estimate
const lcostEstimated = it => !(Number(it['L-Cost (Aed)']) || 0) && !!it['PO Unit Cost'];
/* User's rule (20-Nov-2026): CPC N items with that estimated L-Cost and no price from IT get
   Was = L-Cost x 2.93 and Now = L-Cost x 0.8, each rounded to 0 (half up). All Products only;
   the raw Was/Now stay as IT gives them for every other page. */
const EST_WAS_FACTOR = 2.93, EST_NOW_FACTOR = 0.8;
function estPrices(it){
  if(String(it['Current Plan Code']).trim().toUpperCase() !== 'N' || !lcostEstimated(it) || Number(it['Was (Aed)']) || Number(it['Now (Aed)'])) return null;
  const was = Math.round(it['PO Unit Cost'] * EST_WAS_FACTOR + 1e-6), now = Math.round(it['PO Unit Cost'] * EST_NOW_FACTOR + 1e-6);
  return { 'Was (Aed)': was, 'Now (Aed)': now, 'Disct%': was ? Math.round((was - now) / was * 1e4) / 1e4 : 0 };
}
// What All Products shows (and exports) for a column: estimates where the rules above give one
function gridShown(it, field){
  if(field === 'L-Cost (Aed)') return { v: it['PO Unit Cost'], est: lcostEstimated(it) && 'No landed cost: FOB converted to AED x 1.25' };
  const e = it['__estPrices'];
  if(e && field in e) return { v: e[field], est: 'CPC N, no price yet: Was = L-Cost x ' + EST_WAS_FACTOR + ', Now = L-Cost x ' + EST_NOW_FACTOR };
  return { v: it[field], est: false };
}
/* PO Qty (user, 7-Dec-2026): the stock sheet's U-Tot Pending Order Qty, from the stock
   ledger -- All Products, PIM, SIM PIM, Sales Dashboard, Trip, Rising/Falling, the CPC N
   avg. Only where a PO No is shown with its item qty (PO Data, the PO page, Item Lookup's
   open POs, All Products' PO Upcoming/Future, Option Count's order blocks, the Stock
   Dashboard's PO lists) do the PO file's lines (PO_LINES) give the qty. */
const PO_PENDING_BY_ITEM = Object.fromEntries(LEDGER_ITEMS.map(it => [it[0], it[7] || 0]));
STOCK_ITEMS_ALL.forEach(it => {
  it['PO-Qty'] = PO_PENDING_BY_ITEM[it['Item Code']] || 0;
  it['PO Unit Cost'] = poUnitCost(it);
  it['__estPrices'] = estPrices(it);
  it['SOH'] = sohValue(it);
  it['AVG'] = itemAvg(it);
  it['SM'] = monthsOfCover(Number(it['SOH']) || 0, it['AVG']);
  it['PM'] = monthsOfCover(Number(it['PO-Qty']) || 0, it['AVG']);
  it['M-SOH'] = mSohValue(it);
  it['Nav Stock'] = navStockValue(it);
  it['YTD Sold'] = ytdSold(it);
  it['Store Count'] = uaeStoreCount(it);
  const age = stkAgeFor(it);
  it['STK Age'] = age.label;
  it['__stkAgeSno'] = age.sno;
  if(lrcvEstimated(it)) it['Lrcv Qty'] = it['SOH'];
  // sales margin (net sales ÷ COGS) this year, last year -- same as Rising / Falling
  it['Mrg 2Y'] = [REPORT_MONTH.year, REPORT_MONTH.year - 1].map(y => { const m = yearSaleMargin(it['Item Code'], y); return m == null ? '—' : m.toFixed(2); }).join(', ');
});
/* SOH (and SM, which is derived from it) are cached on the item rather than
   recomputed on every read — but SOH now moves with the SR Qty Oman toggle,
   so that cache goes stale the moment the toggle flips. Call this right
   after flipping srQtyInclOman, before re-rendering anything that shows
   SOH/SM (the grid, and the Item Lookup metrics band). */
/* Lrcv Date/Qty not taken from a GRN receipt (tools/stock_import.py: Lrcv Src
   is one of IT's purchase/transfer dates or the 2015 default) -- shown in a
   different colour, and their Lrcv Qty is the item's current SOH. */
function lrcvEstimated(it){ const s = it['Lrcv Src']; return !!s && s !== 'GRN' && s !== 'New Launch'; }
const lrcvTip = it => 'Not from GRN — date from ' + (it['Lrcv Src'] === 'Default 2015' ? 'the 01-Jan-2015 default (no date anywhere)' : 'IT’s ' + it['Lrcv Src']) + '; Lrcv Qty = current SOH';
const lrcvCls = it => lrcvEstimated(it) ? ' lrcv-est' : '';
const lrcvTitle = it => lrcvEstimated(it) ? ' title="' + escHtml(lrcvTip(it)) + '"' : '';
function refreshSohDependents(){
  STOCK_ITEMS_ALL.forEach(it => {
    it['SOH'] = sohValue(it);
    if(lrcvEstimated(it)) it['Lrcv Qty'] = it['SOH'];
    it['SM'] = monthsOfCover(Number(it['SOH']) || 0, it['AVG']);
  });
}
/* AVG (and SM/PM, which read it) and YTD Sold are all cached on the item
   rather than recomputed on every read, same reasoning as SOH/SM above —
   but they move with the stats window, so that cache goes stale the moment
   #statsWindowSelect changes. Total Received Qty isn't cached (computed
   fresh on every read via totalReceivedQty()), so it needs nothing here. */
function refreshStatsWindowDependents(){
  STOCK_ITEMS_ALL.forEach(it => {
    it['AVG'] = itemAvg(it);
    it['SM'] = monthsOfCover(Number(it['SOH']) || 0, it['AVG']);
    it['PM'] = monthsOfCover(Number(it['PO-Qty']) || 0, it['AVG']);
    it['YTD Sold'] = ytdSold(it);
  });
}

/* Stock held at a given warehouse/branch code (from the Stk Data / branch sheet). */
function branchQty(item, code){
  const b = BRANCH_BY_ITEM[item['Item Code']];
  const v = b && b[code] ? b[code] : 0;
  return Math.max(0, v);   // a negative branch qty (unprocessed transfer, data error, ...) contributes 0, never a deduction
}
/* WH SOH — warehouse stock on hand across the two UAE warehouses, Sajja
   (SAJWH) and DC Sharjah (DCSHJ). No toggle, no M-SOH — that's Oman stock. */
function whSohValue(item){
  return branchQty(item, 'SAJWH') + branchQty(item, 'DCSHJ');
}

/* ============================================================
   VIEW SWITCHING
   ============================================================ */
const navLookup = document.getElementById('navLookup');
const navAll = document.getElementById('navAll');
const railAll = document.getElementById('railAll');
const viewLookup = document.getElementById('viewLookup');
const viewAll = document.getElementById('viewAll');
const navDash = document.getElementById('navDash');
const viewDash = document.getElementById('viewDash');
const navTrip = document.getElementById('navTrip');
const viewTrip = document.getElementById('viewTrip');
const viewPO = document.getElementById('viewPO');
const navPOData = document.getElementById('navPOData');
const viewPOData = document.getElementById('viewPOData');
const navSim = document.getElementById('navSim');
const viewSim = document.getElementById('viewSim');
const navSales = document.getElementById('navSales');
const viewSales = document.getElementById('viewSales');
const navCompare = document.getElementById('navCompare');
const viewCompare = document.getElementById('viewCompare');
const navOpt = document.getElementById('navOpt');
const viewOpt = document.getElementById('viewOpt');
const navGallery = document.getElementById('navGallery');
const viewGallery = document.getElementById('viewGallery');

function setView(view){
  const isGal = view === 'gallery';
  navGallery.classList.toggle('active', isGal);
  viewGallery.classList.toggle('active', isGal);
  if(!isGal) document.getElementById('galGrid').textContent = '';   // thousands of cards; drawn again on every visit
  const isLookup = view === 'lookup', isDash = view === 'dashboard', isAll = view === 'all', isTrip = view === 'trip', isPO = view === 'po', isPOData = view === 'podata', isSim = view === 'simpim', isSales = view === 'sales', isCompare = view === 'compare', isOpt = view === 'options', isCpc = view === 'cpcfix', isSsum = view === 'salessum', isRev = view === 'review', isRanges = view === 'ranges', isRes = view === 'results';
  document.getElementById('viewResults').classList.toggle('active', isRes);
  document.getElementById('navRanges').classList.toggle('active', isRanges);
  document.getElementById('viewRanges').classList.toggle('active', isRanges);
  document.getElementById('navReview').classList.toggle('active', isRev);
  document.getElementById('viewReview').classList.toggle('active', isRev);
  document.getElementById('navSsum').classList.toggle('active', isSsum);
  document.getElementById('viewSsum').classList.toggle('active', isSsum);
  document.getElementById('navCpc').hidden = !canSeeCpcFix();
  document.getElementById('navCpc').classList.toggle('active', isCpc);
  document.getElementById('viewCpc').classList.toggle('active', isCpc);
  navOpt.classList.toggle('active', isOpt);
  viewOpt.classList.toggle('active', isOpt);
  navDash.classList.toggle('active', isDash);
  navLookup.classList.toggle('active', isLookup);
  navAll.classList.toggle('active', isAll);
  navTrip.classList.toggle('active', isTrip);
  navPOData.classList.toggle('active', isPOData);
  navSim.classList.toggle('active', isSim);
  navSales.classList.toggle('active', isSales);
  navCompare.classList.toggle('active', isCompare);
  railAll.classList.toggle('active', isAll || isGal);   // Pictures uses the All Products filters
  document.body.classList.toggle('filters-top', isAll || isGal);   // their filters sit in a bar across the top
  // All Products keeps them in its Advanced filters drawer instead (16-Dec-2026); Pictures keeps the top bar
  apPlaceFilters(isAll);
  viewDash.classList.toggle('active', isDash);
  viewLookup.classList.toggle('active', isLookup);
  viewAll.classList.toggle('active', isAll);
  viewTrip.classList.toggle('active', isTrip);
  viewPO.classList.toggle('active', isPO);
  viewPOData.classList.toggle('active', isPOData);
  viewSim.classList.toggle('active', isSim);
  viewSales.classList.toggle('active', isSales);
  viewCompare.classList.toggle('active', isCompare);
  // The dashboard (and Trip Requirement / PO Detail / PO Data, same
  // single-column layout) is full-width: no filter rail, no rail-sized
  // left margin.
  document.body.classList.toggle('view-dashboard', isDash || isLookup || isTrip || isPO || isPOData || isSim || isSales || isCompare || isOpt || isCpc || isSsum || isRev || isRanges || isRes);
  // .main's left padding is trimmed to 22px (not the usual 32px) specifically
  // for the grid's frozen columns (see the comment on .main in styles.css) —
  // Item Lookup has no such column to align with, so that tight padding just
  // read as its title/text crowding the rail's edge. .flush restores the
  // fuller padding for this view only, leaving the grid's alignment alone.
  document.querySelector('.main').classList.toggle('flush', isGal || isLookup || isDash || isTrip || isPO || isPOData || isSim || isSales || isCompare || isOpt || isCpc || isSsum || isRev || isRanges || isRes);
  if(isAll || isGal) renderGrid();
  if(isTrip) renderTrip();
  if(typeof syncTopbarWidth === 'function') syncTopbarWidth();
  if(typeof navSync === 'function') navSync(view);
}

/* Drag-to-resize the filter rail — the only way to reclaim screen width
   from it now that it can't be collapsed (a collapse toggle used to do
   that, but it broke the rail's otherwise-straight edge into a "handle"
   sticking out at one spot, which read as a jog while scrolling).
   --rail-w is the single source of truth every dependent measurement reads
   from (.main's margin, the frozen grid columns' sticky offsets — see
   :root and .rail in styles.css), so changing it here is all that's needed
   to keep the whole layout in sync during the drag. */
(function(){
  const resizer = document.getElementById('railResizer');
  if(!resizer) return;
  const MIN_W = 220, MAX_W = 520;
  function currentRailW(){
    const v = getComputedStyle(document.documentElement).getPropertyValue('--rail-w').trim();
    return parseFloat(v) || 323;
  }
  resizer.addEventListener('mousedown', e => {
    e.preventDefault();
    const startX = e.clientX;
    const startW = currentRailW();
    resizer.classList.add('dragging');
    document.body.classList.add('col-resizing');
    function move(ev){
      const w = Math.max(MIN_W, Math.min(MAX_W, startW + (ev.clientX - startX)));
      document.documentElement.style.setProperty('--rail-w', w + 'px');
    }
    function done(){
      document.removeEventListener('mousemove', move);
      document.removeEventListener('mouseup', done);
      resizer.classList.remove('dragging');
      document.body.classList.remove('col-resizing');
      syncStickyHeader();
      syncTopbarWidth();
    }
    document.addEventListener('mousemove', move);
    document.addEventListener('mouseup', done);
  });
})();

/* ============================================================
   HISTORY-AWARE NAVIGATION
   ------------------------------------------------------------
   The current view lives in the URL hash (#products / #lookup /
   #item=<code>) so the browser Back button steps between views
   instead of leaving the page. Clicking a product in All Products
   records it as the "resume" row; Back then lands on the grid with
   that row highlighted and scrolled into view.
   Hash-only — no pushState — so it also works from a file:// open.
   ============================================================ */
let resumeCode = null;

function routeFromHash(){
  const h = decodeURIComponent(location.hash.replace(/^#/, ''));
  if(h.indexOf('item=') === 0) return { view: 'lookup', code: h.slice(5) };
  if(h.indexOf('po=') === 0) return { view: 'po', po: h.slice(3) };
  if(h === 'lookup') return { view: 'lookup', code: null };
  if(h === 'trip') return { view: 'trip' };
  if(h === 'podata') return { view: 'podata' };
  if(h.indexOf('podata=') === 0) return { view: 'podata', item: decodeURIComponent(h.slice(7)) };   // one item's POs (PO Qty click)
  if(h === 'simpim') return { view: 'simpim' };
  if(h === 'options') return { view: 'options' };
  if(h === 'sales') return { view: 'sales' };
  if(h === 'compare') return { view: 'compare' };
  if(h === 'pictures') return { view: 'gallery' };
  if(h === 'cpcfix') return { view: 'cpcfix' };
  if(h === 'salessum') return { view: 'salessum' };
  if(h === 'review') return { view: 'review' };
  if(h === 'ranges') return { view: 'ranges' };
  if(h === 'results') return { view: 'results' };
  if(h.indexOf('results=') === 0) return { view: 'results', q: h.slice(8) };   // a shared search: the sentence itself
  // No hash = a fresh visit or a just-signed-in user: land on the dashboard.
  if(h === '' || h === 'dashboard') return { view: 'dashboard' };
  return { view: 'all' };
}

function applyRoute(route){
  // Page Access: a sheet (or the PO page) switched off for this person goes to the first one they may see
  if(typeof canSeeAcc === 'function' && CURRENT_ROLE && CURRENT_ROLE !== 'admin'){
    const k = route.view === 'po' ? 'podata' : route.view === 'results' ? 'all' : route.view;   // the results page is All Products' items
    if(!canSeeAcc(k) || (route.view === 'po' && !canSeeAcc('podata.po'))){
      const to = route.view === 'po' && canSeeAcc('podata') ? 'podata' : accFirstPage();
      if(to){ navigate(to === 'all' ? 'products' : to === 'gallery' ? 'pictures' : to); return; }
      showLoginOverlay('No sheet in the app is switched on for you. Please ask the admin.'); return;
    }
  }
  if(route.view === 'cpcfix' && CURRENT_ROLE && !canSeeCpcFix()){ navigate('dashboard'); return; }
  if(route.view === 'ranges'){
    renderRangeNames();
    setView('ranges');
    window.scrollTo({ top: 0, left: 0, behavior: 'instant' });
  } else if(route.view === 'results'){
    setView('results');
    if(typeof renderSearchResults === 'function') renderSearchResults(route.q);   // else search-results.js draws it once it loads (a link opened cold)
    window.scrollTo({ top: 0, left: 0, behavior: 'instant' });
  } else if(route.view === 'review'){
    renderProductReview();
    setView('review');
    window.scrollTo({ top: 0, left: 0, behavior: 'instant' });
  } else if(route.view === 'salessum'){
    if(typeof renderSalesSum === 'function') renderSalesSum();
    setView('salessum');
    window.scrollTo({ top: 0, left: 0, behavior: 'instant' });   // instant: the page's smooth scrolling made each new page glide up from where the last one was
  } else if(route.view === 'cpcfix'){
    if(typeof renderCpcFix === 'function') renderCpcFix();
    setView('cpcfix');
    window.scrollTo({ top: 0, left: 0, behavior: 'instant' });   // instant: the page's smooth scrolling made each new page glide up from where the last one was
  } else if(route.view === 'dashboard'){
    setView('dashboard');
    if(typeof renderDashboard === 'function') renderDashboard();
    window.scrollTo({ top: 0, left: 0, behavior: 'instant' });   // instant: the page's smooth scrolling made each new page glide up from where the last one was
  } else if(route.view === 'lookup'){
    if(route.code){
      const item = ITEMS.find(i => i['Item Code'] === route.code);
      if(item){
        selectedItem = item;
        lookupList(false);
        renderReport(item);
      }
    }
    setView('lookup');
    if(selectedItem && !LATER_IN.branch()) buildBranchTable(document.getElementById('branchMatrixWrap'), selectedItem);
  } else if(route.view === 'trip'){
    setView('trip');                      // renders the vendor search + table
  } else if(route.view === 'po'){
    if(typeof renderPOPage === 'function') renderPOPage(route.po);
    setView('po');
    window.scrollTo({ top: 0, left: 0, behavior: 'instant' });   // instant: the page's smooth scrolling made each new page glide up from where the last one was
  } else if(route.view === 'podata'){
    if(typeof poDataItem !== 'undefined') poDataItem = route.item || null;
    if(typeof renderPOData === 'function') renderPOData();
    setView('podata');
    window.scrollTo({ top: 0, left: 0, behavior: 'instant' });   // instant: the page's smooth scrolling made each new page glide up from where the last one was
  } else if(route.view === 'simpim'){
    if(typeof renderSimPim === 'function') renderSimPim();
    setView('simpim');
    window.scrollTo({ top: 0, left: 0, behavior: 'instant' });   // instant: the page's smooth scrolling made each new page glide up from where the last one was
  } else if(route.view === 'options'){
    if(typeof renderOptions === 'function') renderOptions();
    setView('options');
    if(typeof salesApplyFreeze === 'function') salesApplyFreeze();   // sizes the table box, now that the page is showing
    window.scrollTo({ top: 0, left: 0, behavior: 'instant' });   // instant: the page's smooth scrolling made each new page glide up from where the last one was
  } else if(route.view === 'sales'){
    if(typeof renderSales === 'function') renderSales();
    setView('sales');
    window.scrollTo({ top: 0, left: 0, behavior: 'instant' });   // instant: the page's smooth scrolling made each new page glide up from where the last one was
  } else if(route.view === 'gallery'){
    setView('gallery');                   // renderGrid() hands over to renderGallery()
    window.scrollTo({ top: 0, left: 0, behavior: 'instant' });   // instant: the page's smooth scrolling made each new page glide up from where the last one was
  } else if(route.view === 'compare'){
    if(typeof renderCompare === 'function') renderCompare();
    setView('compare');
    window.scrollTo({ top: 0, left: 0, behavior: 'instant' });   // instant: the page's smooth scrolling made each new page glide up from where the last one was
  } else {
    setView('all');                       // rebuilds the grid
    if(resumeCode) flashResumeRow(resumeCode);
  }
}

function navigate(hash){
  if(location.hash === '#' + hash){ applyRoute(routeFromHash()); return; }
  location.hash = hash;                   // fires 'hashchange' -> applyRoute
}

/* Highlight the grid row the user drilled in from and scroll it clear of the
   sticky 2-row header. */
function flashResumeRow(code){
  const gs = document.querySelector('.grid-scroll');
  if(!gs) return;
  const rows = gs.querySelectorAll('tr[data-code="' + CSS.escape(code) + '"]');
  if(!rows.length) return;
  gridShowTo(rows[0]);
  gs.querySelectorAll('tr.row-resume').forEach(r => r.classList.remove('row-resume'));
  rows.forEach(r => r.classList.add('row-resume'));
  requestAnimationFrame(() => {
    const head = gs.querySelector('thead');
    // The header's own rendered bottom edge is the row's "ideal top", whether
    // the header is currently stuck (page scrolled past it) or still in its
    // normal flow position — no need to know which, or guess the topbar's
    // height, just measure where it actually is right now.
    const idealTop = (head ? head.getBoundingClientRect().bottom : 0) + 16;
    const delta = rows[0].getBoundingClientRect().top - idealTop;
    window.scrollTo({ top: Math.max(0, window.scrollY + delta), left: window.scrollX });
  });
}

window.addEventListener('hashchange', () => applyRoute(routeFromHash()));
navLookup.addEventListener('click', () =>
  navigate(selectedItem ? 'item=' + encodeURIComponent(selectedItem['Item Code']) : 'lookup'));
navAll.addEventListener('click', () => navigate('products'));
navGallery.addEventListener('click', () => navigate('pictures'));
navDash.addEventListener('click', () => navigate('dashboard'));
navTrip.addEventListener('click', () => navigate('trip'));
navPOData.addEventListener('click', () => navigate('podata'));
document.getElementById('navCpc').addEventListener('click', () => navigate('cpcfix'));
document.getElementById('navSsum').addEventListener('click', () => navigate('salessum'));
document.getElementById('navReview').addEventListener('click', () => navigate('review'));
navSim.addEventListener('click', () => navigate('simpim'));
navOpt.addEventListener('click', () => navigate('options'));
navSales.addEventListener('click', () => navigate('sales'));
navCompare.addEventListener('click', () => navigate('compare'));
document.querySelector('.topbar .brand').addEventListener('click', () => navigate('dashboard'));

/* ============================================================
   ITEM LOOKUP (search + report) — unchanged behaviour
   ============================================================ */
const searchInput = document.getElementById('searchInput');
const resultList = document.getElementById('resultList');
const emptyState = document.getElementById('emptyState');
const report = document.getElementById('report');

let filtered = ITEMS.slice();
let selectedItem = null;

function fmtMoney(n, decimals){
  if(n === undefined || n === null) return '—';
  return numFmtOf(decimals ?? 2).format(Number(n));
}
function fmtInt(n){
  if(n === undefined || n === null) return '—';
  return numFmtOf(0).format(Number(n));
}
function fmtPct(n){
  if(n === undefined || n === null) return '—';
  return (n*100).toFixed(1) + '%';
}
const MONTH_ABBR = ['Jan','Feb','Mar','Apr','May','Jun','Jul','Aug','Sep','Oct','Nov','Dec'];
// Lrcv Date is ingested as "DD-MM-YYYY" (e.g. "19-06-2024") — reformat to
// "DD-MMM-YY" (e.g. "19-Jun-24").
function fmtLrcvDate(v){
  if(!v) return '—';
  const m = String(v).match(/^(\d{2})-(\d{2})-(\d{4})$/);
  if(!m) return v;
  const mon = MONTH_ABBR[Number(m[2]) - 1];
  return mon ? m[1] + '-' + mon + '-' + m[3].slice(-2) : v;
}
// Last Sold Date is ingested as "Month YYYY" (e.g. "September 2024") — no
// day-of-month exists in the source data, so this reformats to "MMM-YY"
// (e.g. "Sep-24") rather than a full DD-MMM-YY.
function fmtLastSoldDate(v){
  if(!v) return '—';
  const m = String(v).match(/^([A-Za-z]+)\s+(\d{4})$/);
  if(!m) return v;
  const idx = MONTH_ABBR.findIndex(a => m[1].toLowerCase().startsWith(a.toLowerCase()));
  return idx < 0 ? v : MONTH_ABBR[idx] + '-' + m[2].slice(-2);
}
function colorToHex(name){
  const map = {'gold':'#C6A24A','white':'#F2F1EC','silver':'#C7CBCF','antique gold':'#9C7A3B','white/gold':'#E8DFC0'};
  return map[(name||'').toLowerCase()] || '#cbd5e1';
}

const LOOKUP_MAX = 100;   // listed at once: typing narrows them
function renderResults(){
  resultList.innerHTML = !filtered.length ? '<div class="result-empty">No items match that search.</div>'
    : filtered.slice(0, LOOKUP_MAX).map(it => '<button type="button" class="result-row' + (selectedItem === it ? ' selected' : '') + '" data-code="' + escHtml(it['Item Code']) + '">' +
        '<span class="code">' + escHtml(it['Item Code']) + '</span><span class="desc">' + escHtml(it['Description']) + '</span></button>').join('') +
      (filtered.length > LOOKUP_MAX ? '<div class="result-empty">' + fmtInt(filtered.length - LOOKUP_MAX) + ' more. Keep typing to narrow them down.</div>' : '');
}
function lookupList(open){
  resultList.hidden = !open; searchInput.setAttribute('aria-expanded', open);
  if(!open) searchInput.value = '';
}
let lookupCatGroup = '';   // Item Lookup's own All / KAF / WOS switch
function runLookupSearch(){
  const q = searchInput.value.trim().toLowerCase();
  filtered = ITEMS.filter(item => inCatGroup(item['Catg Code'], lookupCatGroup) && (
    item['Item Code'].toLowerCase().includes(q) ||
    item['Description'].toLowerCase().includes(q) ||
    item['Vendor Code'].toLowerCase().includes(q)
  ));
  renderResults();
  lookupList(true);
}
['focus', 'click', 'input'].forEach(e => searchInput.addEventListener(e, runLookupSearch));   // click: the box can still be in focus after a pick
searchInput.addEventListener('keydown', e => {
  if(e.key === 'Enter'){ e.preventDefault(); if(searchInput.value.trim() && filtered[0]) openItem(filtered[0]); }
});
resultList.addEventListener('click', e => { const r = e.target.closest('.result-row'); if(r) openItem(ITEMS.find(i => i['Item Code'] === r.dataset.code)); });
// up / down through the matches, Esc or leaving closes them
document.querySelector('.lookup-box').addEventListener('keydown', e => {
  if(e.key === 'Escape'){ lookupList(false); searchInput.blur(); return; }
  if((e.key !== 'ArrowDown' && e.key !== 'ArrowUp') || resultList.hidden) return;
  e.preventDefault();
  const all = [searchInput, ...resultList.querySelectorAll('.result-row')], n = all[all.indexOf(document.activeElement) + (e.key === 'ArrowDown' ? 1 : -1)];
  if(n) n.focus();
});
document.addEventListener('mousedown', e => { if(!resultList.hidden && !e.target.closest('.lookup-bar')) lookupList(false); });
document.addEventListener('focusin', e => { if(!resultList.hidden && !e.target.closest('.lookup-bar')) lookupList(false); });
(() => {
  const box = document.getElementById('lookupCatSeg');
  if(!box) return;
  box.outerHTML = catGroupSeg('lookupCatSeg', lookupCatGroup);
  document.getElementById('lookupCatSeg').addEventListener('click', e => {
    const b = e.target.closest('button[data-g]'); if(!b) return;
    lookupCatGroup = b.dataset.g;
    document.querySelectorAll('#lookupCatSeg button').forEach(x => x.classList.toggle('on', x === b));
    searchInput.focus(); runLookupSearch();
  });
})();
/* Remaining stock is a running balance, anchored at 0 before Jan of the
   earliest year shown (currently 2024, which has no data yet — once real
   2024 figures land, they'll flow through this same chain automatically).
   Carries continuously across year boundaries: a month with no data at all
   contributes nothing (balance just holds), it doesn't reset to 0. Floored
   at 0 — stock can't go negative, and a month that floors carries 0 forward
   into the next month rather than the raw negative total. */
function runningBalanceMap(item){
  const map = {};
  let balance = 0;
  for(let year = REPORT_MONTH.year - 2; year <= REPORT_MONTH.year; year++){
    const yr = item.years[String(year)];
    for(let m = 0; m <= 11; m++){
      if(yr) balance += (yr.stock[m] || 0) - (yr.sales[m] || 0);
      if(balance <= 0) balance = 0;
      map[year + '-' + m] = balance;
    }
  }
  return map;
}
/* Combined Stock by month / Sold by month / Remaining stock, one shared
   table for all 3 years (current year, then back two more) — a single
   Jan-Dec header on top, with a year label row + 3 data rows per year
   below it, replacing the old separate Stock In / Sold by Month tabs (and
   the earlier version of this section that gave each year its own header).
   Every year always shows the full 12 months; a not-yet-happened month
   (e.g. Oct-Dec of the current year) just carries its already-zero data
   like any other zero month. Years with no data at all (no 2024 in this
   sample) render Stock/Sold as "—" placeholders. */
/* Click a row label ("Stock by month" / "Sold by month" / "Remaining stock")
   to regroup the whole table by that metric instead of by year: all 3
   years' rows for the clicked metric appear together first (one row per
   year, labelled by year), then all 3 years' rows for the next metric, then
   the last. Click the active one again to go back to the default grouping
   (year first, then its 3 metric rows). One shared setting across all 3
   years, kept across re-renders until changed. */
let ovSortKey = null;   // 'stock' | 'sold' | 'remaining' | null
let flipOverviewRows = false;
const OV_ROW_ORDER = ['stock', 'sold', 'remaining'];
const OV_ROW_META = {
  stock: { label: 'Stock by month', wkCell: false },
  sold: { label: 'Sold by month', wkCell: true },
  remaining: { label: 'Remaining stock', wkCell: false },
};
/* One metric's 12 month cells + Total for one year — shared by both the
   year-grouped and metric-grouped layouts below. */
function ovRowData(item, year, balances, key){
  const yr = item.years[String(year)];
  if(!yr) return { cellsHtml: MONTHS.map(() => '<td>—</td>').join(''), totalHtml: '—' };
  if(key === 'remaining'){
    const cellsHtml = MONTHS.map((_, m) => {
      const v = balances[year + '-' + m];
      return `<td class="${v < 0 ? 'neg' : ''}">${v}</td>`;
    }).join('');
    return { cellsHtml, totalHtml: '—' };
  }
  const arr = key === 'stock' ? yr.stock : yr.sales;
  const wkCell = OV_ROW_META[key].wkCell;
  let total = 0;
  const cellsHtml = MONTHS.map((_, m) => {
    const v = arr[m] || 0;
    total += v;
    const cls = [v === 0 ? 'zero' : (v < 0 ? 'neg' : ''), wkCell ? 'wk-cell' : ''].filter(Boolean).join(' ');
    const attrs = wkCell ? ` data-year="${year}" data-month="${m}"` : '';
    return `<td class="${cls}"${attrs}>${v === 0 ? '—' : v}</td>`;
  }).join('');
  return { cellsHtml, totalHtml: `<strong>${total}</strong>` };
}
function buildYearMatrices(wrapEl, item){
  const years = [REPORT_MONTH.year, REPORT_MONTH.year - 1, REPORT_MONTH.year - 2];
  const balances = runningBalanceMap(item);
  const headerCells = MONTHS.map(m => `<th>${m}</th>`).join('');

  // On a flip-driven regroup, the row-entrance animation and the FLIP slide
  // would both drive `transform` on the same rows and jitter — same fix as
  // the grid: skip the entrance (via "no-entrance") and let FLIP own it.
  let rowN = 0;
  const rowExtraCls = flipOverviewRows ? ' no-entrance' : '';
  const rowExtraAttr = () => flipOverviewRows ? '' : ` style="animation-delay:${Math.min(rowN++ * 22, 200)}ms"`;
  let body;
  if(ovSortKey){
    const order = [ovSortKey, ...OV_ROW_ORDER.filter(k => k !== ovSortKey)];
    body = order.map(key => {
      const meta = OV_ROW_META[key];
      const rows = years.map(year => {
        const { cellsHtml, totalHtml } = ovRowData(item, year, balances, key);
        return `<tr class="${rowExtraCls.trim()}" data-key="${key}" data-row-id="${key}-${year}"${rowExtraAttr()}><td class="ov-year-label">${year}</td>${cellsHtml}<td>${totalHtml}</td></tr>`;
      }).join('');
      const activeCls = key === ovSortKey ? ' ov-sorted' : '';
      return `<tr class="year-row${rowExtraCls}"${rowExtraAttr()}><td class="ov-row-label${activeCls}" data-key="${key}" colspan="14">${meta.label}</td></tr>` + rows;
    }).join('');
  } else {
    body = years.map(year => {
      const rows = OV_ROW_ORDER.map(key => {
        const meta = OV_ROW_META[key];
        const { cellsHtml, totalHtml } = ovRowData(item, year, balances, key);
        return `<tr class="${rowExtraCls.trim()}" data-key="${key}" data-row-id="${key}-${year}"${rowExtraAttr()}><td class="ov-row-label" data-key="${key}">${meta.label}</td>${cellsHtml}<td>${totalHtml}</td></tr>`;
      }).join('');
      return `<tr class="year-row${rowExtraCls}"${rowExtraAttr()}><td colspan="14">${year}</td></tr>` + rows;
    }).join('');
  }

  const oldTable = wrapEl.querySelector('table.year-matrix');
  const oldRowTops = flipOverviewRows && oldTable ? captureRowTops(oldTable, 'tr[data-row-id]', 'rowId') : null;

  wrapEl.innerHTML =
    '<div class="matrix-wrap"><table class="matrix year-matrix">' +
    '<thead><tr><th></th>' + headerCells + '<th>Total</th></tr></thead>' +
    '<tbody>' + body + '</tbody></table></div>';
  if(oldRowTops) flipRows(wrapEl.querySelector('table.year-matrix'), 'tr[data-row-id]', 'rowId', oldRowTops);
  flipOverviewRows = false;
  wrapEl.querySelectorAll('td.wk-cell').forEach(td =>
    td.addEventListener('click', e => {
      e.stopPropagation();
      openWeekModal(item, { year: +td.dataset.year, month: +td.dataset.month });
    }));
  wrapEl.querySelectorAll('td.ov-row-label').forEach(td =>
    td.addEventListener('click', () => {
      const key = td.dataset.key;
      ovSortKey = (ovSortKey === key) ? null : key;
      flipOverviewRows = true;
      buildYearMatrices(wrapEl, item);
      flashHeader('td.ov-row-label[data-key="' + key + '"]');
    }));
  // Hovering one metric's row (in any year) highlights that same metric's
  // row in every other year too, so you can trace e.g. "Sold by month"
  // across 2026/2025/2024 even when they're not adjacent (default grouping).
  wrapEl.querySelectorAll('tr[data-key]').forEach(tr => {
    const key = tr.dataset.key;
    tr.addEventListener('mouseenter', () => {
      wrapEl.querySelectorAll('tr[data-key="' + key + '"]').forEach(t => t.classList.add('ov-row-hl'));
    });
    tr.addEventListener('mouseleave', () => {
      wrapEl.querySelectorAll('tr[data-key="' + key + '"]').forEach(t => t.classList.remove('ov-row-hl'));
    });
  });
}

/* ============================================================
   WEEKLY SOLD — month-click popup breakdown
   ------------------------------------------------------------
   Real weekly sales from sales-weekly.js (each sales line's own Date,
   summed per Mon–Sun week by the import). Weeks cross month boundaries
   freely. The newest week runs Mon → SALES_AS_OF, the last day the
   sales file covers, and is marked partial when that isn't a Sunday.
   ============================================================ */
const DAY_MS = 86400000;

/* The weekly view ends on the last day of sales data, not today: the days
   after it haven't been reported yet. elapsed = days Mon..anchor (1-7). */
const WEEK_ANCHOR = (function(){ const [y, m, d] = SALES_AS_OF.split('-').map(Number); return new Date(y, m - 1, d); })();
const WEEK_VIEW = { anchor: WEEK_ANCHOR, elapsed: (WEEK_ANCHOR.getDay() + 6) % 7 + 1 };

function mondayOf(d){
  const x = new Date(d.getFullYear(), d.getMonth(), d.getDate());
  x.setDate(x.getDate() - ((x.getDay() + 6) % 7)); // Mon=0 … Sun=6
  return x;
}
function fmtDay(d){ return d.getDate() + ' ' + MONTHS[d.getMonth()]; }
function fmtDayYear(d){ return fmtDay(d) + " '" + String(d.getFullYear()).slice(-2); }

/* Week number as the import counts it: Mon 1 Jan 2024 = week 0. */
function weekNo(d){ return Math.floor((Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()) - Date.UTC(2024, 0, 1)) / DAY_MS / 7); }
/* Each item has a flat [week, qty, ...] list in WEEKLY_SOLD_BY_ITEM; a branch's
   wrapper (branchWeeklyItem) names its branch, for BRANCH_WEEKLY_SOLD_BY_ITEM. */
function weekUnits(item, weekStart){
  const flat = (item._branch ? (BRANCH_WEEKLY_SOLD_BY_ITEM[item['Item Code']] || {})[item._branch] : WEEKLY_SOLD_BY_ITEM[item['Item Code']]) || [];
  const w = weekNo(weekStart);
  for(let i = 0; i < flat.length; i += 2) if(flat[i] === w) return flat[i + 1];
  return 0;
}
/* Does this week belong to the given month — i.e. do most of its days fall
   there? A week straddling a month boundary (e.g. Mon 23 Feb – Sun 1 Mar)
   only counts for whichever side holds the majority of its days, so it
   doesn't get highlighted for a month it barely touches. Used to mark the
   weeks belonging to whichever month cell was clicked. */
function weekBelongsToMonth(weekStart, dayCount, year, month){
  let count = 0;
  for(let i = 0; i < dayCount; i++){
    const d = new Date(weekStart.getTime() + i * DAY_MS);
    if(d.getFullYear() === year && d.getMonth() === month) count++;
  }
  return count > dayCount / 2;
}
/* With no monthCtx: Mon–Sun weeks for the last 3 calendar months ending at
   the data anchor, newest first, current week partial (the original view).

   With `monthCtx` ({year, month}, 0-indexed month) — the month cell that was
   clicked — the window instead STARTS at that month and runs forward through
   the following two months, oldest (the clicked month) first, so "click
   April" reads left-to-right as April → May → June. It's capped so it never
   runs past the real data anchor; if the anchor falls inside the window,
   that week is the partial one, exactly like the default view. Weeks
   touching the clicked month come back flagged `highlight:true`. */
function weeklyBreakdown(item, monthCtx){
  const anchorMon = mondayOf(WEEK_ANCHOR);
  const isAnchorWeek = ws => ws.getTime() === anchorMon.getTime();
  const weekEntry = ws => {
    const dayCount = isAnchorWeek(ws) ? WEEK_VIEW.elapsed : 7;
    return {
      start: new Date(ws),
      end: new Date(ws.getTime() + (dayCount - 1) * DAY_MS),
      partial: dayCount < 7,
      dayCount,
      units: weekUnits(item, ws),
      highlight: monthCtx ? weekBelongsToMonth(ws, dayCount, monthCtx.year, monthCtx.month) : false,
    };
  };

  const weeks = [];
  if(!monthCtx){
    const firstMon = mondayOf(new Date(WEEK_ANCHOR.getFullYear(), WEEK_ANCHOR.getMonth() - 2, 1));
    for(let ws = new Date(anchorMon); ws >= firstMon; ws = new Date(ws.getTime() - 7 * DAY_MS)) weeks.push(weekEntry(ws));
    return weeks;
  }

  let ws = mondayOf(new Date(monthCtx.year, monthCtx.month, 1));
  const nominalEnd = new Date(monthCtx.year, monthCtx.month + 3, 0);   // clicked month + the next 2
  const cappedEnd = nominalEnd < WEEK_ANCHOR ? nominalEnd : WEEK_ANCHOR;
  const lastMon = mondayOf(cappedEnd);
  if(ws > lastMon) ws = lastMon;         // clicked month is entirely beyond the data anchor
  for(; ws <= lastMon; ws = new Date(ws.getTime() + 7 * DAY_MS)) weeks.push(weekEntry(ws));
  return weeks;
}

/* Turn a Sold-by-Month cell (Item Lookup matrix or All Products grid) into a
   drill-in to the weekly popup, without triggering the grid row's own click.
   `monthCtx` ({year, month}), when the cell represents one specific month,
   re-anchors the popup there and highlights that month's weeks. */
function makeWeeklyCell(td, item, monthCtx){
  td.classList.add('wk-cell');
  td.title = monthCtx ? 'Weekly breakdown, starting ' + MONTHS[monthCtx.month] + ' ' + monthCtx.year : 'Weekly breakdown';
  td.addEventListener('click', e => { e.stopPropagation(); openWeekModal(item, monthCtx); });
}

/* One branch's real weekly sales, wrapped as an item for the same popup. */
function branchWeeklyItem(item, branchCode){
  return {
    'Item Code': item['Item Code'],
    'Description': item['Description'] + ' — ' + branchDisplayLabel(branchCode),
    _branch: branchCode,
  };
}

/* Data files only some pages use (LATER in index.html), fetched the first time they are needed.
   true: it is here. Else it is fetched and done(ok) runs when it lands (only the last done asked for). */
const LATER_IN = { branch: () => typeof BRANCH_MONTHLY_SOLD_BY_ITEM !== 'undefined', weekly: () => typeof WEEKLY_SOLD_BY_ITEM !== 'undefined', sales: () => typeof SALES_VALUES !== 'undefined', store: () => typeof STORE_SALES !== 'undefined' };
const laterWait = {};
function needData(k, done){
  if(LATER_IN[k]()) return true;
  const going = laterWait[k];
  laterWait[k] = done;
  if(!going){
    const s = document.createElement('script');
    s.src = (IS_OC ? 'oc/' : '') + LATER[k];
    s.onload = s.onerror = () => { const d = laterWait[k]; laterWait[k] = null; d(LATER_IN[k]()); };
    document.head.appendChild(s);
  }
  return false;
}
// A page drawn from the sales history (SALES_VALUES): true when it is here; else the page says
// Loading and draw() runs when it lands, if that page is still the one on screen.
function salesReady(root, draw){
  const say = t => { root.innerHTML = '<p class="dash-empty" role="status">' + t + '</p>'; };
  if(needData('sales', ok => { if(!root.closest('.view').classList.contains('active')) return;
      if(ok){ draw(); placeAgain(); } else say('The sales history could not be loaded. Please open this page again.'); })) return true;
  say('Loading the sales history…');
  return false;
}
// once the page is up and quiet, bring them into the browser's cache, unread, so the first use is quick
if(!ADMIN_LITE) window.addEventListener('load', () => setTimeout(() => Object.entries(LATER).forEach(([k, f]) => {
  if(LATER_IN[k]() || laterWait[k] || k === 'store') return;   // store sales: only for searches that name a store or ask why
  const l = document.createElement('link'); l.rel = 'prefetch'; l.as = 'script'; l.href = (IS_OC ? 'oc/' : '') + f; document.head.appendChild(l); }), 4000));

let weekModalReturn = null;
function showWeekModal(){
  const modal = document.getElementById('weekModal');
  if(modal.hidden) weekModalReturn = document.activeElement;
  modal.hidden = false;
  modal.setAttribute('aria-hidden', 'false');
  document.body.style.overflow = 'hidden';
  document.getElementById('wkClose').focus();
}
function openWeekModal(item, monthCtx){
  if(!item) return;
  const wait = t => { document.getElementById('wkBody').innerHTML = '<div class="wk-total" role="status">' + t + '</div>'; };
  if(!needData('weekly', ok => { if(document.getElementById('weekModal').hidden) return;   // closed while waiting
      if(ok) openWeekModal(item, monthCtx); else wait('The weekly sales could not be loaded. Please close this and try again.'); })){
    document.getElementById('wkTitle').textContent = 'Weekly sales — ' + item['Description'];
    document.getElementById('wkSub').textContent = item['Item Code'];
    wait('Loading weekly sales…');
    showWeekModal();
    return;
  }
  const weeks = weeklyBreakdown(item, monthCtx);
  if(!weeks.length) return;
  const total = weeks.reduce((a, w) => a + w.units, 0);
  const max = Math.max(1, ...weeks.map(w => w.units));

  // Endpoints found by min/max rather than array position, since the default
  // (newest-first) and month-anchored (oldest-first) views order weeks
  // opposite ways.
  const rangeStart = weeks.reduce((min, w) => w.start < min ? w.start : min, weeks[0].start);
  const rangeEnd = weeks.reduce((max, w) => w.end > max ? w.end : max, weeks[0].end);
  document.getElementById('wkTitle').textContent = 'Weekly sales — ' + item['Description'];
  document.getElementById('wkSub').textContent =
    item['Item Code'] + '  ·  ' + fmtDayYear(rangeStart) + ' – ' +
    fmtDayYear(rangeEnd) + '  ·  ' + weeks.length + ' weeks';

  // The forward-anchored window can cross a calendar-year boundary (e.g. a
  // click near the end of the year runs into the next one) — the compact
  // per-column label only needs the year stamped where it actually changes,
  // whichever direction the weeks are ordered in.
  let lastYearSeen = null;
  const cols = weeks.map(w => {
    const heat = Math.max(0, w.units / max);
    const cls = ['wk-col', w.partial ? 'wk-col-partial' : '', w.highlight ? 'wk-col-hl' : ''].filter(Boolean).join(' ');
    const yearChanged = lastYearSeen !== null && lastYearSeen !== w.start.getFullYear();
    lastYearSeen = w.start.getFullYear();
    const label = yearChanged ? fmtDayYear(w.start) : fmtDay(w.start);
    return '<div class="' + cls +
        '" title="' + fmtDayYear(w.start) + ' – ' + fmtDayYear(w.end) +
        (w.partial ? ' (' + w.dayCount + ' of 7 days)' : '') + '">' +
        '<div class="wk-col-v">' + (w.units === 0 ? '—' : w.units) + '</div>' +
        '<div class="wk-col-bar"><span style="height:' + (6 + heat * 94).toFixed(0) + '%"></span></div>' +
        '<div class="wk-col-k">' + label + '</div>' +
        (w.partial ? '<div class="wk-col-tag">' + w.dayCount + '/7 d</div>' : '') +
      '</div>';
  }).join('');

  // Only a month-anchored view has anything to distinguish — the default
  // (no cell clicked) view has no highlighted weeks to explain.
  const legend = monthCtx ?
    '<div class="wk-legend">' +
      '<span class="wk-legend-item"><span class="wk-legend-dot wk-legend-dot-hl"></span>' +
        MONTHS[monthCtx.month] + ' ' + monthCtx.year + '</span>' +
      '<span class="wk-legend-item"><span class="wk-legend-dot"></span>Surrounding weeks</span>' +
    '</div>' : '';

  document.getElementById('wkBody').innerHTML =
    legend +
    '<div class="wk-strip">' + cols + '</div>' +
    '<div class="wk-total">' + weeks.length + '-week total <strong>' + total.toLocaleString('en-US', NUM0) + '</strong> units</div>';

  showWeekModal();
}
function closeWeekModal(){
  const modal = document.getElementById('weekModal');
  if(modal.hidden) return;
  modal.hidden = true;
  modal.setAttribute('aria-hidden', 'true');
  document.body.style.overflow = '';
  if(weekModalReturn && weekModalReturn.focus) weekModalReturn.focus();
}
(function(){
  const modal = document.getElementById('weekModal');
  if(!modal) return;
  modal.querySelectorAll('[data-wk-close]').forEach(el => el.addEventListener('click', closeWeekModal));
  document.addEventListener('keydown', e => { if(e.key === 'Escape') closeWeekModal(); });
})();
/* Real per-branch SOLD figures — ingested from "2XL Data 16-Sep-26.xlsx"
   (the Sales sheets' Store No column), keyed by item code the same way as
   BRANCH_BY_ITEM (e.g. {"103641": {"SAJWH": 12, "REGUS": 3, ...}}). Defined
   in data.js; only the 10 UAE retail stores are covered (same scope as
   BRANCH_BY_ITEM's own "which store" concept), so a store or an item with
   no branch-level sales just isn't a key here. */
// One row per branch (not one column) — with ~28 branches, a column-per-branch
// layout needed ~1850px and overflowed the tab panel with no way to see it
// all without horizontal scroll. Transposed so it's tall instead of wide,
// which the page already handles fine (vertical scroll), and never needs
// horizontal scroll no matter how many branches there are.

/* Master branch display order and grouping — given directly (as a hand-laid-
   out spreadsheet) rather than derived from a naming pattern: the first
   group mixes SAJWH/DCSHJ/CLRNC/CL-DCSHJ together, which a plain "strip CL-/
   -DM" rule wouldn't produce, so each group is spelled out exactly. Each
   group also carries its own color (not just alternating two tones) --
   the reference sheet colors its first group tan, the next three blue, and
   the rest a plain grey, not a strict alternation. RAKMA/ZAHIA/WEBSTR
   weren't in the reference sheet — tacked on at the end following the same
   shape (and grey color) as the other trailing groups. */
const BRANCH_GROUPS = IS_OC ? [   // OC Home (user, 10-Dec-2026): warehouse group, then each store with its display stock
  { color: 'tan', codes: ['DCSHJ', 'CLRNC', 'CL-DCSHJ'] },
  ...['KLDYA', 'DHMAL', 'ZAHYA', 'MCCML', 'DALML', 'ALAIN'].map(s => ({ color: 'blue', codes: [s, s + '-DM'] })),
  { color: 'grey', codes: ['WEBSTR'] },
] : [
  { color: 'tan', codes: ['SAJWH', 'DCSHJ', 'CLRNC', 'CL-DCSHJ'] },
  { color: 'blue', codes: ['JUMRA', 'JUMRA-DM', 'CL-JUMRA'] },
  { color: 'blue', codes: ['MARIN', 'MARIN-DM', 'CL-MARIN'] },
  { color: 'blue', codes: ['REGUS', 'REGUS-DM', 'CL-REGUS'] },
  { color: 'grey', codes: ['BRSHA', 'BRSHA-DM'] },
  { color: 'grey', codes: ['GALER', 'GALER-DM'] },
  { color: 'grey', codes: ['ALNML', 'ALNML-DM'] },
  { color: 'grey', codes: ['PARKC', 'PARKC-DM'] },
  { color: 'grey', codes: ['DALMA', 'DALMA-DM'] },
  { color: 'grey', codes: ['RAKMA', 'RAKMA-DM'] },
  { color: 'grey', codes: ['ZAHIA', 'ZAHIA-DM'] },
  { color: 'grey', codes: ['WEBSTR'] },
];
const BRANCH_ORDER = BRANCH_GROUPS.flatMap(g => g.codes);
const BRANCH_RANK = Object.fromEntries(BRANCH_ORDER.map((c, i) => [c, i]));
const BRANCH_GROUP_OF = {};
const BRANCH_COLOR_OF = {};
BRANCH_GROUPS.forEach((g, gi) => g.codes.forEach(c => { BRANCH_GROUP_OF[c] = gi; BRANCH_COLOR_OF[c] = g.color; }));
// A code not in BRANCH_ORDER/BRANCH_GROUPS (e.g. a future branch not yet
// added above) still renders, just sorted after every known one and
// without a group of its own, instead of erroring.
function branchRank(code){ return code in BRANCH_RANK ? BRANCH_RANK[code] : BRANCH_ORDER.length; }
function branchGroupIndex(code){ return code in BRANCH_GROUP_OF ? BRANCH_GROUP_OF[code] : -1; }
function branchColorClass(code){ return 'branch-' + (BRANCH_COLOR_OF[code] || 'grey'); }
// Display only -- the raw "-DM" suffix (display-model stock, see
// storeStockValue above) reads as jargon to buyers. Everywhere a branch
// code is shown as text it goes through this; the raw code (with "-DM")
// stays the lookup key everywhere else -- BRANCH_BY_ITEM, data-branch
// attributes, branchColorClass, etc.
function branchDisplayLabel(code){ return String(code).replace(/-DM$/, '-Disp'); }
/* Real per-branch monthly Sold — from BRANCH_MONTHLY_SOLD_BY_ITEM (see its
   header comment in branch-monthly.js for how it was built). null means
   "this item has no branch-level sales tracking at all" (shows as — );
   anything else means the number IS known, including a real 0 for a
   branch/month with no sales that period. */
function branchMonthlySold(itemCode, branchCode, w){
  const byItem = BRANCH_MONTHLY_SOLD_BY_ITEM[itemCode];
  if(!byItem) return null;
  const arr = byItem[branchCode] && byItem[branchCode][String(w.year)];
  return arr ? arr[w.m] : 0;
}

/* Item Lookup: this item's open POs beside the Branch Wise table (user, 1-Dec-2026).
   One row per PO (its lines for this item summed), earliest Fnl ETA first; cancelled
   POs left out, as in PO Qty. ETD = PO_SHIP's Fnl ETD, ETA = the line's Fnl ETA.
   A PO whose ETA is before the PO export date (DATA_AS_OF) is flagged late. */
const PO_STATUS_TONE = { 'GRN Pending': 'up', 'At Port': 'up', 'In Transit': 'up', 'Released': 'up', 'Pending': 'fu', 'Hold': 'hold' };
function buildItemPoPanel(el, item){
  if(!el) return;
  const code = item['Item Code'], by = new Map();
  (typeof PO_LINES === 'undefined' ? [] : PO_LINES).forEach(l => {
    if(l[1] !== code) return;
    const s = PO_SHIP[l[0]] || [];
    if(s[2] === 'Cancelled') return;
    const p = by.get(l[0]) || (by.set(l[0], { po: l[0], qty: 0, etd: s[0] || null, eta: l[4] || null, status: s[2] || 'Pending' }), by.get(l[0]));
    p.qty += l[3];
    if(l[4] && (!p.eta || l[4] < p.eta)) p.eta = l[4];
  });
  const list = [...by.values()].sort((a, b) => (a.eta || '9') < (b.eta || '9') ? -1 : (a.eta || '9') > (b.eta || '9') ? 1 : a.po < b.po ? -1 : 1);
  const date = v => { const m = String(v || '').match(/^(\d{4})-(\d{2})-(\d{2})/); return m ? +m[3] + ' ' + MONTHS[+m[2] - 1] + " '" + m[1].slice(2) : '—'; };   // dashDate's format; dashboard.js isn't loaded yet on the first report
  const total = list.reduce((a, p) => a + p.qty, 0), next = list.find(p => p.eta);
  el.innerHTML = '<div class="lpo-head"><h5>On order</h5>' +
    (list.length ? '<span class="lpo-sum"><b>' + fmtInt(total) + '</b> units · ' + list.length + ' PO' + (list.length > 1 ? 's' : '') + (next ? ' · next ETA <b>' + date(next.eta) + '</b>' : '') + '</span>' : '') + '</div>' +
    (!list.length ? '<p class="lpo-empty">No open POs for this item.</p>' :
      '<table class="lpo-table"><thead><tr><th class="l">PO No</th><th>Qty</th><th>ETD</th><th>ETA</th><th class="l">Status</th></tr></thead><tbody>' +
      list.map(p => {
        const late = p.eta && p.eta < DATA_AS_OF;
        return '<tr><td class="l"><a class="mono" href="#po=' + encodeURIComponent(p.po) + '" title="Open this PO">' + escHtml(p.po) + '</a></td><td><b>' + fmtInt(p.qty) + '</b></td>' +
          '<td>' + date(p.etd) + '</td><td' + (late ? ' class="lpo-late" title="ETA has passed and the PO is still open"' : '') + '>' + date(p.eta) + (late ? ' <span class="lpo-late-tag">late</span>' : '') + '</td>' +
          '<td class="l"><span class="lpo-st ' + (PO_STATUS_TONE[p.status] || 'hold') + '">' + escHtml(p.status) + '</span></td></tr>';
      }).join('') + '</tbody></table>') +
    (list.length ? '<a class="lpo-all" href="#podata=' + encodeURIComponent(code) + '">See the lines in PO Data &rarr;</a>' : '');
}

function buildBranchTable(wrapEl, item){
  const branch = BRANCH_BY_ITEM[item['Item Code']];
  if(!branch){ wrapEl.innerHTML = '<p class="foot-note">No branch-level data found for this item.</p>'; return; }
  if(!LATER_IN.branch()){   // store sales by month: fetched when Item Lookup is on screen
    wrapEl.innerHTML = '<p class="foot-note" role="status">Loading branch sales…</p>';
    if(viewLookup.classList.contains('active')) needData('branch', ok => { if(ok) buildBranchTable(wrapEl, selectedItem);
      else wrapEl.innerHTML = '<p class="foot-note">The branch sales could not be loaded. Please open the item again.</p>'; });
    return;
  }
  const codes = Object.keys(branch).sort((a, b) => branchRank(a) - branchRank(b));

  // 13 rolling month headers, newest first — same order as the grid's Sold/
  // Stock by Month columns.
  const monthWindow = MONTH_WINDOW.slice().reverse();
  const monthLabels = monthWindow.map(monthColLabel);
  const colCount = 4 + monthLabels.length;
  // Two lines ("Sep" over "'26", like the grid's month columns) so the 13 month columns can be narrow.
  const monthHeaderHtml = monthLabels.map(l => '<th class="branch-month">' + l.replace("'", "<br>'") + '</th>').join('');

  let html = '<table class="matrix branch-matrix"><thead><tr>' +
    '<th class="branch-sno">Sort Order</th><th>Branch Code</th><th>SOH</th><th title="Total sold over the 13 months shown">Sold</th>' +
    monthHeaderHtml + '</tr></thead><tbody>';

  let sno = 0, prevGroup = null, soldTotal = 0;
  codes.forEach((c, ci) => {
    const group = branchGroupIndex(c);
    if(group !== prevGroup){
      if(prevGroup !== null) html += '<tr class="branch-sep" aria-hidden="true"><td colspan="' + colCount + '"></td></tr>';
      prevGroup = group;
    }
    sno++;
    const soh = branch[c];
    // Sold = the sum of the 13 month columns beside it, so the two always agree.
    const monthVals = monthWindow.map(w => branchMonthlySold(item['Item Code'], c, w));
    const soldV = monthVals[0] == null ? null : monthVals.reduce((a, v) => a + v, 0);
    if(soldV != null) soldTotal += soldV;
    // Mark the first/last row of each group so CSS can draw a bold box around it.
    const isFirst = group !== (ci > 0 ? branchGroupIndex(codes[ci - 1]) : null);
    const isLast = ci === codes.length - 1 || group !== branchGroupIndex(codes[ci + 1]);
    html += '<tr class="' + branchColorClass(c) + (isFirst ? ' branch-first' : '') + (isLast ? ' branch-last' : '') + '">';
    html += '<td class="branch-sno">' + sno + '</td>';
    html += '<td>' + branchDisplayLabel(c) + '</td>';
    html += '<td class="' + (soh === 0 ? 'zero' : (soh < 0 ? 'neg' : '')) + '">' + q0(soh) + '</td>';
    html += soldV == null
      ? '<td class="zero" title="No branch-level sales history for this item">—</td>'
      : '<td class="' + (soldV === 0 ? 'zero' : (soldV < 0 ? 'neg' : '')) + '">' + soldV + '</td>';
    html += monthVals.map((v, mi) => {
      const w = monthWindow[mi];
      // A dash (no sales history for this item at all) still opens the popup —
      // all empty weeks — same as All Products does for a zero-sales month.
      return v == null
        ? '<td class="branch-month wk-cell zero" data-branch="' + c + '" data-y="' + w.year + '" data-m="' + w.m + '" title="No sales recorded for this item — click for the (empty) weekly breakdown">—</td>'
        : '<td class="branch-month wk-cell' + (v === 0 ? ' zero' : (v < 0 ? ' neg' : '')) + '" data-branch="' + c + '" data-y="' + w.year + '" data-m="' + w.m + '" title="Weekly breakdown for ' + branchDisplayLabel(c) + ', starting ' + MONTHS[w.m] + ' ' + w.year + '">' + v + '</td>';
    }).join('');
    html += '</tr>';
  });

  // Oman -- M-MOMAN / M-WHOMN / M-Tot Pending Order Qty. Not per-UAE-store
  // SOH (they come from SR_QTY_OMAN_BY_ITEM, not BRANCH_BY_ITEM) and have no
  // monthly sales history of their own, so they get their own small group
  // below the UAE stores rather than folding into the branch-rank list
  // above, with their own colour so they read as a different kind of row.
  // Not included in the Total row below -- that stays the UAE store SOH
  // total, unchanged -- these are just shown for reference alongside it.
  const oman = SR_QTY_OMAN_BY_ITEM[item['Item Code']] || { pend: 0, moman: 0, whomn: 0 };
  const omanRows = [
    { label: OMAN_LOCS[0], v: oman.moman },
    { label: OMAN_LOCS[1], v: oman.whomn },
    { label: 'M-Tot Pend Qty', v: oman.pend },   // M-Tot Pending Order Qty, short form
  ];
  html += '<tr class="branch-sep" aria-hidden="true"><td colspan="' + colCount + '"></td></tr>';
  omanRows.forEach((r, oi) => {
    sno++;
    html += '<tr class="branch-oman' + (oi === 0 ? ' branch-first' : '') + (oi === omanRows.length - 1 ? ' branch-last' : '') + '">';
    html += '<td class="branch-sno">' + sno + '</td>';
    html += '<td>' + r.label + '</td>';
    html += '<td class="' + (r.v === 0 ? 'zero' : (r.v < 0 ? 'neg' : '')) + '">' + q0(r.v) + '</td>';
    html += '<td class="zero" title="Oman quantity — no monthly sales history">—</td>';
    html += '<td class="branch-month zero" title="Oman quantity — no monthly sales history">—</td>'.repeat(monthLabels.length);
    html += '</tr>';
  });

  const sohTotal = codes.reduce((a, c) => a + branch[c], 0);
  const hasSold = !!BRANCH_MONTHLY_SOLD_BY_ITEM[item['Item Code']];
  html += '<tr class="branch-total"><td></td><td><strong>Total</strong></td>' +
    '<td><strong>' + q0(sohTotal) + '</strong></td>' +
    '<td><strong>' + (hasSold ? soldTotal : '—') + '</strong></td>' +
    '<td class="branch-month"></td>'.repeat(monthLabels.length) +
    '</tr>';

  html += '</tbody></table>';
  wrapEl.innerHTML = html;
  // Click a month cell -> the same weekly breakdown popup All Products uses,
  // for just this branch.
  wrapEl.onclick = e => {
    const td = e.target.closest('td.branch-month[data-y]');
    if(!td) return;
    openWeekModal(branchWeeklyItem(item, td.dataset.branch), { year: +td.dataset.y, month: +td.dataset.m });
  };
}

// canSeeVendorName() is in auth.js: the admin's per-person switch, else buyers no,
// everyone else yes.

function renderReport(item){
  emptyState.style.display = 'none';
  report.classList.add('visible');

  const photo = document.getElementById('hPhoto'), big = itemImg(item['Item Code'], 'm');
  photo.hidden = !big;
  if(big) photo.firstElementChild.src = photo.firstElementChild.dataset.big = big;   // hover pops it up bigger
  document.getElementById('hCode').textContent = item['Item Code'];
  document.getElementById('hDesc').textContent = item['Description'];
  document.getElementById('hPlan').textContent = 'Plan ' + item['Current Plan Code'];
  document.getElementById('hVendor').textContent = canSeeAcc('lookup.f.vendorname') ? item['Vendor Name'] : '';
  document.getElementById('hOrigin').textContent = 'Made in: ' + item['Country Of Origin'];
  document.getElementById('hColor').textContent = item['Item Color Name'];
  document.getElementById('hSwatchDot').style.background = colorToHex(item['Item Color Name']);

  document.getElementById('mLCost').textContent = fmtMoney(item['L-Cost (Aed)']);
  document.getElementById('mWas').textContent = fmtMoney(item['Was (Aed)'], 0);
  document.getElementById('mNow').textContent = fmtMoney(item['Now (Aed)'], 0);
  document.getElementById('mDisct').textContent = fmtPct(item['Disct%']);
  document.getElementById('mMrg').textContent = item['MRG Factor'].toFixed(2) + 'x';

  const cost = Number(item['L-Cost (Aed)']) || 0;
  const was = Number(item['Was (Aed)']) || 0;
  const now = Number(item['Now (Aed)']) || 0;
  document.getElementById('mMrgPctWas').textContent = fmtPct(marginPct(was, cost));
  document.getElementById('mMrgPctNow').textContent = fmtPct(marginPct(now, cost));
  document.getElementById('mMrgFctWas').textContent = fmtMarginFactor(marginFactor(was, cost));
  document.getElementById('mMrgFctNow').textContent = fmtMarginFactor(marginFactor(now, cost));

  document.getElementById('mSoh').textContent = fmtInt(item['SOH']);
  document.getElementById('mPoQty').textContent = fmtInt(item['PO-Qty']);
  document.getElementById('mLrcvQty').textContent = fmtInt(item['Lrcv Qty']);
  document.getElementById('mLrcvDate').textContent = fmtLrcvDate(item['Lrcv Date']);
  ['mLrcvQty', 'mLrcvDate'].forEach(id => { const el = document.getElementById(id); el.classList.toggle('lrcv-est', lrcvEstimated(item)); el.title = lrcvEstimated(item) ? lrcvTip(item) : ''; });
  document.getElementById('mLastSold').textContent = fmtLastSoldDate(item['Last Sold Date']) + ' (' + item['Last Sold Qty'] + ')';

  document.getElementById('mFirstFob').textContent = fmtMoney(item['First FOB']);
  document.getElementById('mPrevFob').textContent = fmtMoney(item['Previous FOB Cost']);
  document.getElementById('mLatestFob').textContent = fmtMoney(item['Latest FOB Cost']);
  document.getElementById('mCurrency').textContent = item['Currency Code'];

  document.getElementById('mCategory').textContent = item['Category'] + ' (' + item['Catg Code'] + ')';
  document.getElementById('mDept').textContent = item['Department Desc'];
  document.getElementById('mGroup').textContent = item['Group Desc'];
  document.getElementById('mPlan').textContent = item['Current Plan Code'];

  document.getElementById('oColor').textContent = item['Item Color Name'];
  document.getElementById('oLifestyle').textContent = lifestyleLabel(item['Lifestyle']);
  document.getElementById('oPuda').textContent = item['PUDA Desc'] + ' (' + item['PUDA Code'] + ')';

  document.getElementById('oVendorCode').textContent = item['Vendor Code'];
  document.getElementById('oVendorName').textContent = canSeeAcc('lookup.f.vendorname') ? item['Vendor Name'] : '';
  document.getElementById('oOrigin').textContent = item['Country Of Origin'];

  buildYearMatrices(document.getElementById('yearMatrices'), item);
  buildBranchTable(document.getElementById('branchMatrixWrap'), item);
  buildItemPoPanel(document.getElementById('lookupPo'), item);

  countUpMetrics();
}

/* Roll the purely-numeric metric values up from zero when a report opens.
   A generation counter cancels any still-running roll from a previous item. */
function countUpMetrics(){
  if(window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  // Nothing to see in a hidden tab, and the browser pauses requestAnimationFrame there --
  // skip the roll and leave the real numbers in place.
  if(document.hidden) return;
  const gen = countUpMetrics._gen = (countUpMetrics._gen || 0) + 1;
  document.querySelectorAll('#report .metric-row .v').forEach(el => {
    const finalText = el.textContent.trim();
    const m = finalText.match(/^([\d,]+(?:\.\d+)?)(%|x)?$/);
    if(!m) return;
    const target = parseFloat(m[1].replace(/,/g, ''));
    const suffix = m[2] || '';
    const dec = (m[1].split('.')[1] || '').length;
    if(!isFinite(target) || target === 0) return;
    const t0 = performance.now(), dur = 560;
    el.classList.add('counting');
    const step = () => {
      // Stop the moment this value has been finalised (by the timer below) or a newer
      // roll has taken over -- a late frame must never write an in-between number over it.
      if(countUpMetrics._gen !== gen || !el.classList.contains('counting')) return;
      // performance.now(), the same clock as t0 -- the frame timestamp passed to requestAnimationFrame
      // callbacks can be on a different clock under throttled/remote rendering, reading as "0% done".
      const p = Math.max(0, Math.min(1, (performance.now() - t0) / dur));
      const val = target * (1 - Math.pow(1 - p, 3));
      el.textContent = (dec ? val.toFixed(dec) : Math.round(val).toLocaleString('en-US')) + suffix;
      if(p < 1) requestAnimationFrame(step);
      else { el.textContent = finalText; el.classList.remove('counting'); }
    };
    requestAnimationFrame(step);
    // Safety net: if the browser throttles or pauses animation frames (background tab,
    // remote or wireless display, screen capture), never leave a half-rolled or zero
    // value on screen -- a timer always lands on the real number.
    setTimeout(() => {
      if(countUpMetrics._gen === gen && el.classList.contains('counting')){ el.textContent = finalText; el.classList.remove('counting'); }
    }, dur + 250);
  });
}

/** Open an item in the Item Lookup view (search result, grid row).
    Routes through the hash so the browser Back button returns to where you were. */
function openItem(item){
  navigate('item=' + encodeURIComponent(item['Item Code']));
}

document.querySelectorAll('#viewLookup .tab-btn').forEach(btn => {   // the Sales Dashboard wires its own
  btn.addEventListener('click', () => {
    document.querySelectorAll('#viewLookup .tab-btn').forEach(b => b.classList.toggle('active', b === btn));
    document.querySelectorAll('#viewLookup .tab-panel').forEach(p => p.classList.toggle('active', p.id === 'panel-' + btn.dataset.tab));
  });
});

/* Product photos: img/t/<code>.jpg (96 px) and img/m/<code>.jpg (480 px) on
   the server, listed with a cache-busting version in IMG_VER (js/img-index.js,
   built by tools/images_import.py). No entry = no picture, so nothing 404s.
   OC Home's are in img/oc/, listed in oc/js/img-index.js. */
function itemImg(code, size){
  const v = typeof IMG_VER !== 'undefined' && IMG_VER[code];
  return v ? 'img/' + (IS_OC ? 'oc/' : '') + size + '/' + encodeURIComponent(code) + '.jpg?v=' + v : '';
}
// Small thumbnail (grid, Trip Requirement); hovering pops up the 480 px picture
// (anything with data-big does: also the Item Lookup photo and the CPC tag on
// the Pictures page cards).
function itemThumb(code){
  const t = itemImg(code, 't');
  return t ? '<img class="item-thumb" src="' + t + '" data-big="' + itemImg(code, 'm') + '" loading="lazy" alt="">'
    : '<span class="trip-photo-ph" title="No picture yet"></span>';
}
// One shared pop-up beside the cursor, kept inside the window.
(() => {
  const pop = document.createElement('img');
  pop.className = 'thumb-pop'; pop.alt = ''; pop.hidden = true;
  document.body.appendChild(pop);
  const place = e => {
    const w = pop.offsetWidth || 320, h = pop.offsetHeight || 320, gap = 18;
    let x = e.clientX + gap, y = e.clientY - h / 2;
    if(x + w > innerWidth - 8) x = e.clientX - gap - w;
    pop.style.left = Math.max(8, x) + 'px';
    pop.style.top = Math.max(8, Math.min(y, innerHeight - h - 8)) + 'px';
  };
  document.addEventListener('mouseover', e => {
    const t = e.target.closest && e.target.closest('[data-big]');
    if(!t) return;
    if(pop.getAttribute('src') !== t.dataset.big) pop.src = t.dataset.big;
    pop.hidden = false; place(e);
  });
  document.addEventListener('mousemove', e => { if(!pop.hidden) place(e); });
  document.addEventListener('mouseout', e => { if(e.target.closest && e.target.closest('[data-big]')) pop.hidden = true; });
  addEventListener('scroll', () => { pop.hidden = true; }, true);

  // Click: the picture, larger, over this same page (never a new tab). Closes on a
  // click anywhere, the x or Esc. Caught before the row/cell's own click handlers.
  const box = document.createElement('div');
  box.className = 'pic-view'; box.hidden = true;
  box.innerHTML = '<figure><button type="button" class="pic-view-x" aria-label="Close">&times;</button><img alt=""><figcaption></figcaption></figure>';
  document.body.appendChild(box);
  const close = () => { box.hidden = true; };
  document.addEventListener('click', e => {
    const t = e.target.closest && e.target.closest('[data-big]');
    if(!t) return;
    e.preventDefault(); e.stopPropagation();
    const code = decodeURIComponent((t.dataset.big.match(/\/m\/([^/?]+)\.jpg/) || [])[1] || '');
    const it = (typeof ITEMS !== 'undefined' && ITEMS.find(i => i['Item Code'] === code)) || null;
    box.querySelector('img').src = t.dataset.big;
    box.querySelector('figcaption').textContent = code + (it && it['Description'] ? ' – ' + it['Description'] : '');
    pop.hidden = true; box.hidden = false;
  }, true);
  box.addEventListener('click', close);
  document.addEventListener('keydown', e => { if(e.key === 'Escape' && !box.hidden) close(); });
})();

/* Pictures page (#pictures): the items the All Products filters leave, in the
   grid's order, as picture cards: code - description, then SOH - PO Qty.
   CPC tag in the picture's corner; red when SOH is 0 and nothing is on order.
   Items without a picture are only counted unless "Show items with no
   picture" is ticked, then they come as grey placeholders.
   18-Dec-2026 (user): Category and Department on top of each card; a Cost (L-Cost) line; Cost, FOB and
   Margin (MRG) can each be switched off by anyone with the switches above the cards. */
// what is switched off is remembered in this browser
let galWatch = null; let galSize = null;
function renderGallery(){
  const items = sortGridItems(getFilteredItems());
  const showMissing = document.getElementById('galMissing').checked;
  const nPics = items.filter(it => itemImg(it['Item Code'], 'm')).length, none = items.length - nPics;
  const shown = showMissing ? items : items.filter(it => itemImg(it['Item Code'], 'm'));
  const out = shown.filter(it => (Number(it['SOH']) || 0) <= 0 && (Number(it['PO-Qty']) || 0) <= 0).length;
  document.getElementById('galCount').textContent = fmtInt(nPics) + ' pictures' +
    (none ? ' · ' + fmtInt(none) + ' of the filtered items have no picture yet' : '') +
    (out ? ' · ' + fmtInt(out) + ' shown with no stock and nothing on order' : '');
  // The filters are All Products' own: say so whenever one is on (21-Dec-2026)
  const note = document.getElementById('galNote'), nTags = document.querySelectorAll('#filterChips .chip').length;
  const tag = (id, k, v, tip) => '<button type="button" class="chip" id="' + id + '" title="' + tip + '"><span class="chip-k">' + k + '</span><span class="chip-v">' + v + '</span><span class="chip-x" aria-hidden="true">&times;</span></button>';
  note.innerHTML = (nTags || gridCatGroup || gridCons !== 'out' ? '<span>These filters are shared with All Products: a change here changes both pages.</span>' : '') +
    (gridCatGroup ? tag('galView', 'View', escHtml(document.querySelector('#gridCatSeg button.on').textContent), 'Show every category again') : '') + (gridCons !== 'out' ? tag('galCons', 'Consignment', 'All', 'Leave consignment items out again') : '');
  if(gridCatGroup) document.getElementById('galView').onclick = () => { setGridCatGroup(''); renderGallery(); };
  if(gridCons !== 'out') document.getElementById('galCons').onclick = () => { gridCons = document.getElementById('gridConsSel').value = 'out'; renderGallery(); };
  // Grouped under a header per vendor code (A-Z); inside each vendor by Range Name,
  // then PUDA Desc (blanks last), then the grid's order.
  const vend = it => String(it['Vendor Code'] || '').trim();
  const key = (it, f) => String(it[f] || '').trim() || '￿';
  const nOf = {};
  shown.forEach(it => { nOf[vend(it)] = (nOf[vend(it)] || 0) + 1; });
  const coll = new Intl.Collator('en', { numeric: true }), ks = new Map(shown.map(it => [it, ['Vendor Code', 'Range Name', 'PUDA Desc'].map(f => key(it, f))]));
  shown.sort((a, b) => { const x = ks.get(a), y = ks.get(b); return coll.compare(x[0], y[0]) || coll.compare(x[1], y[1]) || coll.compare(x[2], y[2]); });
  // Cost (L-Cost), FOB, Disc and Margin (MRG): Page Access only, no switches on the page (user, 22-Dec-2026)
  const sw = { cost: canSeeLCost() && canSeeAcc('gallery.f.cost'), fob: canSeeFob() && canSeeAcc('gallery.f.fob'), disc: canSeeAcc('gallery.f.disc'), mrg: canSeeAcc('gallery.f.mrg') };
  const on = k => sw[k];
  // Each vendor: its header, then its cards with the vendor written down the left side too
  // (like the Sales Dashboard's side titles).
  const cards = shown.map((it, i) => {
    const c = it['Item Code'], src = itemImg(c, 'm'), cpc = String(it['Current Plan Code'] || '').trim();
    const soh = Number(it['SOH']) || 0, po = Number(it['PO-Qty']) || 0, v = vend(it);
    const name = v && canSeeAcc('gallery.vendorname') && it['Vendor Name'] ? it['Vendor Name'] : '';
    const label = v ? 'Vendor ' + v : 'No vendor code';
    const first = !i || vend(shown[i - 1]) !== v, last = i === shown.length - 1 || vend(shown[i + 1]) !== v;
    const head = !first ? '' : '<section class="gal-group"><h3 class="gal-vendor">' + escHtml(label) + (name ? ' <span>' + escHtml(name) + '</span>' : '') +
      '<em>' + fmtInt(nOf[v]) + (nOf[v] === 1 ? ' item' : ' items') + '</em></h3>' +
      '<div class="gal-vbody"><div class="sales-vtitle gal-vtitle" title="' + escHtml(label + (name ? ' · ' + name : '')) + '"><span>' + escHtml(label + (name ? ' · ' + name : '')) + '</span></div><div class="gal-grid gal-sub">';
    return head + '<figure class="gal-card' + (soh <= 0 && po <= 0 ? ' gal-out' : '') + '">' +
      '<div class="gal-pic">' + (src ? '<img src="' + src + '" loading="lazy" alt="">' : '<span class="gal-nopic">No picture</span>') +
      (cpc && canSeeAcc('gallery.f.cpc') ? '<span class="gal-cpc"' + (src ? ' data-big="' + src + '"' : ' title="Plan code (CPC)"') + '>' + escHtml(cpc) + '</span>' : '') + '</div>' +
      // Category on top, Department under it, then code - description as before (user, 18-Dec-2026)
      '<figcaption>' + (canSeeAcc('gallery.f.class') ? '<div class="gal-cat">' + escHtml(it['Category'] || '—') + '</div><div class="gal-dept">' + escHtml(it['Department Desc'] || '—') + '</div>' : '') +
      '<div class="gal-name"><b>' + escHtml(c) + '</b>' + (canSeeAcc('gallery.f.desc') ? ' - ' + escHtml(it['Description']) : '') + '</div>' +
      '<div class="gal-qty" data-acc="gallery.f.stock"' + (soh <= 0 && po <= 0 ? ' title="No stock and nothing on order"' : '') + '>SOH <b>' + fmtInt(soh) + '</b> - PO <b>' + fmtInt(po) + '</b></div>' +
      '<div class="gal-qty" data-acc="gallery.f.prices" title="Prices in AED">Was <b>' + (Number(it['Was (Aed)']) ? fmtMoney(it['Was (Aed)'], 0) : '—') + '</b> - Now <b>' + (Number(it['Now (Aed)']) ? fmtMoney(it['Now (Aed)'], 0) : '—') + '</b></div>' +
      (on('cost') ? '<div class="gal-qty" title="L-Cost, in AED">Cost <b>' + (Number(it['L-Cost (Aed)']) ? fmtMoney(it['L-Cost (Aed)']) : '—') + '</b></div>' : '') +
      (on('disc') || on('mrg') ? '<div class="gal-qty">' + [on('disc') ? 'Disc <b>' + fmtPct(it['Disct%']) + '</b>' : '', on('mrg') ? 'MRG <b>' + (Number(it['MRG Factor']) ? Number(it['MRG Factor']).toFixed(2) + 'x' : '—') + '</b>' : ''].filter(Boolean).join(' - ') + '</div>' : '') +
      // Latest FOB only, a dash when it's 0 (user, 30-Nov-2026: no fallback to Previous / First)
      (on('fob') ? '<div class="gal-qty" data-acc="gallery.f.fob" title="Latest FOB Cost, in the item\'s currency">FOB <b>' + (Number(it['Latest FOB Cost']) ? escHtml(it['Currency Code'] || '') + ' ' + fmtMoney(it['Latest FOB Cost']) : '—') + '</b></div>' : '') + '</figcaption>' +
    '</figure>' + (last ? '</div></div></section>' : '');
  });
  // Vendors near the screen are drawn, the others wait as empty boxes of about their height until scrolled near
  const groups = [];
  shown.forEach((it, i) => { if(!i || vend(shown[i - 1]) !== vend(it)) groups.push({ html: '', n: 0 }); const g = groups[groups.length - 1]; g.html += cards[i]; g.n++; });
  const grid = document.getElementById('galGrid');
  let up = 0;
  if(galWatch) galWatch.disconnect();
  if(galSize) galSize.disconnect();
  grid.innerHTML = groups.map((g, i) => { const now = up < 40; up += g.n; return now ? g.html : '<section class="gal-group" data-g="' + i + '"></section>'; }).join('') ||
    '<p class="gal-empty">No ' + (showMissing ? 'items' : 'pictures') + ' for these filters.</p>';
  galWatch = new IntersectionObserver(es => es.forEach(e => { if(e.isIntersecting && e.target.dataset.g){ galWatch.unobserve(e.target); e.target.outerHTML = groups[e.target.dataset.g].html; } }), { rootMargin: '1500px 0px' });
  const waiting = grid.querySelectorAll('.gal-group[data-g]');
  if(!waiting.length) return;
  // sized again when the grid gets wider or narrower (just after arriving, window size, browser zoom)
  let w = 0;
  galSize = new ResizeObserver(() => {
    if(grid.offsetWidth === w || !grid.offsetWidth || !grid.querySelector('.gal-card')) return;
    w = grid.offsetWidth;
    const perRow = getComputedStyle(grid.querySelector('.gal-sub')).gridTemplateColumns.split(' ').length, h = grid.querySelector('.gal-card').offsetHeight + 16;
    waiting.forEach(s => { s.style.height = 26 + Math.ceil(groups[s.dataset.g].n / perRow) * h + 'px'; if(!s.dataset.on){ s.dataset.on = 1; galWatch.observe(s); } });
  });
  galSize.observe(grid);
}
document.getElementById('galMissing').addEventListener('change', renderGallery);

/* Admin > Missing Pictures: every item in ITEMS with no entry in IMG_VER,
   worked out live, so the list empties by itself as pictures are added
   (tools/images_import.py --upload, then push js/img-index.js). Active plan
   codes first, then by item code -- same order as the Excel list. */
const PICS_CPC_ORDER = 'ACKPNHDUWOSB';
function missingPicItems(){
  const has = typeof IMG_VER !== 'undefined' ? IMG_VER : {};
  const rank = c => { const i = PICS_CPC_ORDER.indexOf(c || '?'); return i < 0 ? 99 : i; };
  return ITEMS.filter(it => !has[it['Item Code']])
    .sort((a, b) => rank(a['Current Plan Code']) - rank(b['Current Plan Code']) || a['Item Code'].localeCompare(b['Item Code']));
}
// Phase 2 (26-Nov-2026): CPC chips (several at once), an on-sale filter (stock on hand > 0),
// a priority per item, sortable columns, and two exports (everything / what is shown).
// Priority: High = CPC A, C or K with stock; Medium = A/C/K without stock, or other CPC with
// stock; Low = the rest.
const picsPriority = it => { const live = 'ACK'.includes(it['Current Plan Code'] || '?'), stock = (+it['SOH'] || 0) > 0; return live && stock ? 1 : live || stock ? 2 : 3; };
const PICS_PRI = ['', 'High', 'Medium', 'Low'];
let picsF = { q: '', cpc: new Set(), stock: false, sort: 'pri', dir: 1 };
function openMissingPics(){
  const $ = id => document.getElementById(id), all = missingPicItems(), F = picsF;
  const search = $('picsSearch'), cpcOf = it => it['Current Plan Code'] || '—';
  const byCpc = {}; all.forEach(it => { byCpc[cpcOf(it)] = (byCpc[cpcOf(it)] || 0) + 1; });
  const cpcs = Object.keys(byCpc).sort((a, b) => (PICS_CPC_ORDER.indexOf(a) + 1 || 99) - (PICS_CPC_ORDER.indexOf(b) + 1 || 99));
  search.value = F.q;
  const shown = () => {
    const q = F.q.trim().toLowerCase();
    const SORT = { pri: picsPriority, code: it => it['Item Code'], vendor: it => String(it['Vendor Code'] || ''), desc: it => String(it['Description'] || '').toLowerCase(), cpc: it => PICS_CPC_ORDER.indexOf(cpcOf(it)) + 1 || 99, soh: it => +it['SOH'] || 0 };
    const key = SORT[F.sort], cmp = (x, y) => x < y ? -1 : x > y ? 1 : 0;
    return all.filter(it => (!F.cpc.size || F.cpc.has(cpcOf(it))) && (!F.stock || (+it['SOH'] || 0) > 0) &&
      (!q || (it['Item Code'] + ' ' + it['Vendor Code'] + ' ' + it['Description']).toLowerCase().includes(q)))
      .sort((a, b) => cmp(key(a), key(b)) * F.dir || (F.sort === 'pri' ? (+b['SOH'] || 0) - (+a['SOH'] || 0) : 0) || cmp(a['Item Code'], b['Item Code']));
  };
  let page = 0;
  const PER = 100;   // 100 a page: the full list runs to several thousand rows
  const draw = () => {
    const all2 = shown(), pages = Math.max(1, Math.ceil(all2.length / PER)); page = Math.min(page, pages - 1);
    const rows = all2.slice(page * PER, page * PER + PER);
    const pri = [0, 0, 0, 0]; all.forEach(it => pri[picsPriority(it)]++);
    $('picsSub').textContent = fmtInt(all.length) + ' of ' + fmtInt(ITEMS.length) + ' items have no picture · ' + fmtInt(pri[1]) + ' high priority (on sale, A/C/K, with stock)' +
      (all2.length !== all.length ? ' · ' + fmtInt(all2.length) + ' match' : '') + '.';
    $('picsChips').innerHTML = '<span class="pics-chips-l">CPC</span>' + cpcs.map(c => '<button type="button" class="pics-chip' + (F.cpc.has(c) ? ' on' : '') + ('ACK'.includes(c) ? ' live' : '') + '" data-c="' + escHtml(c) + '">' + escHtml(c) + ' <em>' + fmtInt(byCpc[c]) + '</em></button>').join('') +
      '<button type="button" class="pics-chip stock' + (F.stock ? ' on' : '') + '" id="picsStock" title="Stock on hand above zero">On sale · in stock <em>' + fmtInt(all.filter(it => (+it['SOH'] || 0) > 0).length) + '</em></button>' +
      (F.cpc.size || F.stock || F.q ? '<button type="button" class="pics-chip clear" id="picsClear">Clear all</button>' : '');
    const th = (k, l, cls) => '<th class="pics-sort' + (cls ? ' ' + cls : '') + (F.sort === k ? ' on' : '') + '" data-s="' + k + '">' + l + (F.sort === k ? (F.dir > 0 ? ' ▴' : ' ▾') : '') + '</th>';
    $('picsList').innerHTML = !rows.length ? '<p class="dr-empty">' + (all.length ? 'No items match.' : 'Every item has a picture.') + '</p>'
      : '<table class="matrix dr-table pics-table"><thead><tr>' + th('pri', 'Priority') + th('code', 'Item Code') + th('vendor', 'Vendor Code') + th('desc', 'Item Description', 'l') + th('cpc', 'CPC') + th('soh', 'SOH') + '</tr></thead><tbody>' +
        rows.map(it => { const p = picsPriority(it); return '<tr><td class="c"><span class="pics-pri p' + p + '">' + PICS_PRI[p] + '</span></td><td class="mono">' + escHtml(it['Item Code']) + '</td><td>' + escHtml(it['Vendor Code']) + '</td><td class="l">' + escHtml(it['Description']) + '</td><td class="c">' + escHtml(it['Current Plan Code']) + '</td><td class="r">' + fmtInt(+it['SOH'] || 0) + '</td></tr>'; }).join('') +
        '</tbody></table>' + (pages > 1 ? '<div class="adm-pager"><button type="button" class="adm-btn ghost sm" id="picsPrev"' + (page ? '' : ' disabled') + '>‹ Previous</button><span>' + fmtInt(page * PER + 1) + '–' + fmtInt(Math.min(all2.length, page * PER + PER)) + ' of ' + fmtInt(all2.length) + '</span><button type="button" class="adm-btn ghost sm" id="picsNext"' + (page < pages - 1 ? '' : ' disabled') + '>Next ›</button></div>' : '');
    $('picsExportShown').textContent = 'Export these (' + fmtInt(all2.length) + ')';
    $('picsExportShown').disabled = !all2.length;
    const pv = $('picsPrev'), nx = $('picsNext');
    if(pv) pv.onclick = () => { page--; draw(); };
    if(nx) nx.onclick = () => { page++; draw(); };
    $('picsChips').querySelectorAll('[data-c]').forEach(b => b.onclick = () => { const c = b.dataset.c; F.cpc.has(c) ? F.cpc.delete(c) : F.cpc.add(c); page = 0; draw(); });
    $('picsStock').onclick = () => { F.stock = !F.stock; page = 0; draw(); };
    const cl = $('picsClear'); if(cl) cl.onclick = () => { picsF = { q: '', cpc: new Set(), stock: false, sort: F.sort, dir: F.dir }; openMissingPics(); };
    $('picsList').querySelectorAll('th.pics-sort').forEach(h => h.onclick = () => { const k = h.dataset.s; F.dir = F.sort === k ? -F.dir : (k === 'soh' ? -1 : 1); F.sort = k; page = 0; draw(); });
  };
  search.oninput = () => { F.q = search.value; page = 0; draw(); };
  $('picsClose').onclick = () => { $('picsOverlay').hidden = true; };
  const xl = (rows, what) => withExportPassword(() => {
    const filt = [F.cpc.size ? 'CPC ' + [...F.cpc].join(', ') : '', F.stock ? 'in stock' : '', F.q ? 'search “' + F.q + '”' : ''].filter(Boolean).join(' · ');
    downloadXlsx('Items Without Pictures.xlsx', 'No Picture', { title: 'Items Without Pictures',
      subtitle: 'MISSING PICTURES   ·   ' + what + (what === 'FILTERED' && filt ? ' (' + filt + ')' : '') + '   ·   ' + fmtInt(rows.length) + ' items   ·   ' + dashAsOfText(),
      header: ['Priority', 'Item Code', 'Vendor Code', 'Item Description', 'CPC', 'SOH'],
      rows: rows.map(it => [PICS_PRI[picsPriority(it)], it['Item Code'], it['Vendor Code'], it['Description'], it['Current Plan Code'], +it['SOH'] || 0]),
      widths: [10, 12, 13, 50, 8, 10], types: ['center', 'center', 'center', 'text', 'center', 'int'] });
  });
  $('picsExportShown').onclick = () => xl(shown(), 'FILTERED');
  $('picsExport').onclick = () => xl(all.slice().sort((a, b) => picsPriority(a) - picsPriority(b) || (+b['SOH'] || 0) - (+a['SOH'] || 0) || a['Item Code'].localeCompare(b['Item Code'])), 'ALL');
  draw();
  $('picsOverlay').hidden = false;
  search.focus();
}

/* ============================================================
   ALL PRODUCTS — grid with collapsible column groups + filters
   ============================================================ */

// Open PO lines bucketed as on Option Count: Upcoming by logistics status; Pending lines by
// Fnl ETA month: Old-PO (before this month or none), this month + the next 5, Later.
// Cancelled lines and Hold-type statuses sit in neither. Shared with dashboard.js's optMonths.
const PO_UPCOMING = ['GRN Pending', 'At Port', 'In Transit', 'Released'];
function poFutureMonths(){
  const d = new Date(), y = d.getFullYear(), m = d.getMonth();
  const key = (yy, mm) => yy + '-' + String(mm + 1).padStart(2, '0');
  const list = [];
  for(let i = 0; i < 6; i++){ const mm = (m + i) % 12, yy = y + Math.floor((m + i) / 12); list.push({ k: key(yy, mm), label: MONTHS[mm].slice(0, 3) + ' ' + String(yy).slice(2) }); }
  return { first: list[0].k, list };
}
let ITEM_PO = null;   // Item Code -> { u: [4 statuses], f: [Old-PO, 6 months, Later] }
function itemPoBuckets(code){
  if(!ITEM_PO){
    ITEM_PO = new Map();
    const M = poFutureMonths(), nF = M.list.length + 2;
    (typeof PO_LINES === 'undefined' ? [] : PO_LINES).forEach(l => {
      const st = (PO_SHIP[l[0]] || [])[2] || 'Pending', u = PO_UPCOMING.indexOf(st);
      if(u < 0 && st !== 'Pending') return;
      const b = ITEM_PO.get(l[1]) || (ITEM_PO.set(l[1], { u: [0, 0, 0, 0], f: Array(nF).fill(0) }), ITEM_PO.get(l[1]));
      if(u >= 0){ b.u[u] += l[3]; return; }
      const mk = String(l[4] || '').slice(0, 7);
      b.f[!mk || mk < M.first ? 0 : M.list.findIndex(x => x.k === mk) + 1 || nF - 1] += l[3];
    });
  }
  return ITEM_PO.get(code);
}

// Column layout: identifying + at-a-glance columns are pinned first (frozen
// while scrolling), then classification/pricing/sourcing detail — most of
// which is collapsible — then the monthly time series at the far right.
const COLUMN_LAYOUT = [
  // Product photo (js/img-index.js, see itemImg()) — blank box when the item has none.
  { type:'core', field:'__img', label:'Photo', fz:'fz-img' },
  // Rolling row number — the row's position in the current filtered/sorted/
  // paginated list (1-based, continues across pages: page 2 starts at 201,
  // not back at 1). Computed fresh per render in buildGridBody(), not a
  // real data field or a cached per-item value, since it depends entirely
  // on whatever view you're currently looking at.
  { type:'core', field:'__sno', label:'S.No', fz:'fz-sno' },
  { type:'core', field:'Item Code', label:'Item Code', cls:'item-code mono', fz:'fz-itemcode', stack:true },
  { type:'core', field:'Description', label:'Description', left:true, fz:'fz-desc' },
  { type:'core', field:'Vendor Code', label:'Vendor Code', fz:'fz-vendor', sortable:true },
  { type:'core', field:'Range Name', label:'Range Name', fz:'fz-range', sortable:true },
  { type:'group', key:'class', title:'Classification', short:'Class', cols:[
      { field:'Catg Code', label:'Catg Code' },
      { field:'Category', label:'Category' },
      { field:'Department Code', label:'Dept Code' },
      { field:'Department Desc', label:'Dept Desc' },
      { field:'Group Code', label:'Grp Code' },
      { field:'Group Desc', label:'Grp Desc' },
      { field:'Sub Group Code', label:'SubGrp Code' },
      { field:'Sub Group Desc', label:'SubGrp Desc' } ] },
  { type:'group', key:'puda', title:'PUDA', short:'PUDA', cols:[
      { field:'PUDA Code', label:'PUDA Code', sortable:true },
      { field:'PUDA Desc', label:'PUDA Desc' } ] },
  { type:'core', field:'Current Plan Code', label:'CPC', sortable:true },
  { type:'group', key:'price', title:'Pricing', short:'Pricing', cols:[
      { field:'L-Cost (Aed)', label:'L-Cost', fmt:'money2', sortable:true,
        tip:'Landed cost. Amber = no landed cost yet: latest, previous, then first FOB, converted to AED x 1.25.\nRates: USD 3.67, EUR 4.2, GBP 4.2.' },
      { field:'Was (Aed)', label:'Was', fmt:'money0', sortable:true },
      { field:'Now (Aed)', label:'Now', fmt:'money0', sortable:true },
      { field:'Disct%', label:'Disct%', fmt:'pct', sortable:true },
      { field:'Mrg 2Y', label:'Mrg',
        tip:'Sales margin factor (net sales ÷ COGS): this year, last year. — = no sales that year.' } ] },
  { type:'core', field:'Nav Stock', label:'Nav Stk', sortable:true, stack:true,
    tip:'Navision Stock = Navision U-SOH + M-SOH (UAE stock on hand + Oman market stock).\nCurrently sourced from Book2.xlsx; moves to the live Navision feed later.' },
  { type:'core', field:'SOH', label:'SOH', sortable:true,
    tip:'SOH = WH SOH + SR Qty (store stock, plus Oman when the SR Qty badge has it toggled in).' },
  { type:'core', field:'__whsoh', label:'WH SOH', sortable:true },
  { type:'core', field:'SR Qty', label:'SR QTY', sortable:true, stack:true },
  { type:'core', field:'PO-Qty', label:'PO Qty', sortable:true },
  { type:'core', field:'AVG', label:'AVG', sortable:true },
  { type:'core', field:'SM', label:'SIM', sortable:true },
  { type:'core', field:'PM', label:'PIM', sortable:true },
  { type:'core', field:'YTD Sold', label:'YTD Sold', sortable:true },
  { type:'core', field:'__totalRcvd', label:'Total Received Qty', sortable:true, stack:true },
  { type:'group', key:'sr', title:'SR', short:'SR', cols:[
      { field:'Store Count', label:'SR',
        tip:'SR display — how many of the ' + UAE_STORES.length + ' UAE stores currently hold stock of this item.' } ] },
  { type:'core', field:'STK Age', label:'STK Age', sortable:true, stack:true,
    tip:'How long the current stock has been sitting. Plan Code N is always New* (has an Lrcv Date) or New (no Lrcv Date), regardless of age. Every other plan follows 0-3, 3-6, 6-9, 9-12, 12-18, 18-24, or 24 Above (months) from Lrcv Date, or from 01-Jan-2015 if there\'s no Lrcv Date on file.' },
  { type:'core', field:'__spark', label:'13-mo Trend' },
  { type:'group', key:'attrs', title:'Attributes', short:'Attrs', cols:[
      { field:'Item Color Name', label:'Color' },
      { field:'Lifestyle', label:'Lifestyle', fmt:'lifestyle' },
      { field:'Event', label:'Event' },
      { field:'Vendor Name', label:'Vendor Name' },
      { field:'Country Of Origin', label:'Origin' },
      { field:'Size Master', label:'Size Master' },
      { field:'Fabric', label:'Fabric' },
      { field:'Price Point', label:'Price Point' },
      { field:'Currency Code', label:'Currency' } ] },
  { type:'group', key:'fob', title:'FOB Cost', short:'FOB', cols:[
      { field:'First FOB', label:'First FOB', fmt:'money2' },
      { field:'Previous FOB Cost', label:'Prev FOB', fmt:'money2' },
      { field:'Latest FOB Cost', label:'Latest FOB', fmt:'money2' } ] },
  { type:'group', key:'logi', title:'Receipts &amp; Sales', short:'Rcv/Sold', cols:[
      { field:'Lrcv Date', label:'Lrcv Date', fmt:'lrcvDate', sortable:true },
      { field:'Lrcv Qty', label:'Lrcv Qty' },
      { field:'Last Sold Date', label:'Last Sold Date', fmt:'lastSoldDate' } ] },
  // Displayed current month first, then backwards (newest -> oldest); MONTH_WINDOW
  // itself stays oldest -> newest internally since the trend sparkline / YTD
  // math depend on that order. field:'__sold_'+i still points at the right
  // MONTH_WINDOW entry regardless of the display order below.
  // Each 13-month strip splits into its own recent 7 months — the current
  // month plus 6 trailing, same "N + current month" convention as the
  // stats-window toggle (6+1) — (default open) and its oldest 6 months
  // (default collapsed, own toggle). This is just "the last 6 of the
  // window", so it keeps meaning the same thing as MONTH_WINDOW rolls
  // forward.
  { type:'group', key:'soldby', title:'Sold by Month', short:'Sold',
    cols: MONTH_WINDOW.map((w, i) => ({ field:'__sold_'+i, label: monthColLabel(w) })).reverse().slice(0, 7) },
  { type:'group', key:'soldby-old', title:'Sold by Month — Older', short:'Sold (Older)',
    cols: MONTH_WINDOW.map((w, i) => ({ field:'__sold_'+i, label: monthColLabel(w) })).reverse().slice(7) },
  { type:'group', key:'stockin', title:'Stock In by Month', short:'Stock In',
    cols: MONTH_WINDOW.map((w, i) => ({ field:'__stock_'+i, label: monthColLabel(w) })).reverse().slice(0, 7) },
  { type:'group', key:'stockin-old', title:'Stock In by Month — Older', short:'Stock In (Older)',
    cols: MONTH_WINDOW.map((w, i) => ({ field:'__stock_'+i, label: monthColLabel(w) })).reverse().slice(7) },
  // Open PO qty per item, the Option Count way (user, 1-Dec-2026): see itemPoBuckets()
  { type:'group', key:'poup', title:'PO Upcoming', short:'PO Up',
    cols: PO_UPCOMING.map((s, i) => ({ field:'__po_u' + i, label: s, sortable:true, tip:'Open PO qty with logistics status ' + s })) },
  { type:'group', key:'pofut', title:'PO Future (Pending, by ETA)', short:'PO Future',
    cols: ['Old-PO', ...poFutureMonths().list.map(x => x.label), 'Later'].map((l, i) => ({ field:'__po_f' + i, label: l, sortable:true,
      tip: i === 0 ? 'Pending PO qty with a Fnl ETA before this month (or none)' : l === 'Later' ? 'Pending PO qty due after the months shown' : 'Pending PO qty with Fnl ETA in ' + l })) },
];

const ALL_GROUP_KEYS = COLUMN_LAYOUT.filter(e => e.type === 'group').map(e => e.key);
// Role-filtered view of COLUMN_LAYOUT — the single place both visibleColumns()
// and buildGridHeader() read from, so a role restriction only needs adding
// here once rather than in every render function that touches columns.
// CURRENT_ROLE comes from js/auth.js (loaded before this file).
// Leaves out what this person may not see (User Access): vendor names, the FOB group, L-Cost
// Page Access, columns (stage 2): each column is 'all.c.<field, letters and digits>'; the
// month strips are one switch each, 'all.g.soldby' / 'all.g.stockin'. Item Code always shows.
// This replaced the old Vendor names / FOB / L-Cost switches for this sheet (26-Nov-2026).
const accColSlug = f => String(f).toLowerCase().replace(/[^a-z0-9]+/g, '');
const accMonthGroup = e => /^(soldby|stockin)/.test(e.key) ? e.key.replace(/-old$/, '') : /^po(up|fut)$/.test(e.key) ? 'po' : '';
// PO Upcoming / PO Future are Javaid's only (01-Dec-2026); his Page Access switch still applies
const PO_SECTIONS_IDS = ['3111'];
function activeColumnLayout(){
  const ok = c => c.field === 'Item Code' || canSeeAcc('all.c.' + accColSlug(c.field));
  const okGroup = g => canSeeAcc('all.g.' + g) && (g !== 'po' || PO_SECTIONS_IDS.includes(CURRENT_EMPLOYEE_ID));
  return COLUMN_LAYOUT.filter(e => e.type === 'group' ? !accMonthGroup(e) || okGroup(accMonthGroup(e)) : ok(e))
    .map(e => e.type !== 'group' || accMonthGroup(e) ? e : Object.assign({}, e, { cols: e.cols.filter(ok) }))
    .filter(e => e.type !== 'group' || e.cols.length);
}
// The admin's Page Access list of this sheet's columns: [{ title, cols: [[key, label]] }]
function accColumnsAll(){
  const out = [{ title: 'Main columns', cols: [] }], seen = new Set();
  COLUMN_LAYOUT.forEach(e => {
    if(e.type !== 'group'){ if(e.field !== 'Item Code') out[0].cols.push(['all.c.' + accColSlug(e.field), e.label]); return; }
    const g = accMonthGroup(e);
    if(g){ if(!seen.has(g)){ seen.add(g); out.push(g === 'po' ? { title: 'PO Upcoming and Future', cols: [['all.g.po', 'Both PO sections (one switch)']] }
        : { title: g === 'soldby' ? 'Sold by Month' : 'Stock In by Month', cols: [['all.g.' + g, 'All 13 months (one switch)']] }); } return; }
    out.push({ title: e.title.replace('&amp;', '&'), cols: e.cols.map(c => ['all.c.' + accColSlug(c.field), c.label]) });
  });
  return out;
}
// Sensible default: keep the essentials visible first. soldby-old/stockin-old
// (the oldest 4 of the 13 months) start collapsed on every fresh load —
// this is a plain module-level default, not tied to how the page was
// reached, so it applies the same whether that's a first visit, a shared
// link, or a reload.
let collapsedGroups = new Set(['class','attrs','fob','logi','soldby-old','stockin-old']);

/* Grid ordering has two independent layers that stack:
   - GROUP (categorical): clusters rows that share a value, groups running
     A→Z, with a thin rule between one group and the next. Nothing in
     COLUMN_LAYOUT currently sets a header to trigger this any more — Plan
     and PUDA Code, the two columns that used to (see cycleGroup/
     applyGroupHeader), are both sortable columns now instead — but the
     mechanism (gridGroup, sortGridItems, buildGridBody's group-break rule)
     is left in place in case a future column wants it back.
   - SORT (directional, multi-column): click any sortable header to cycle
     none → high→low → low→high → none for that column. Clicking a column
     that ISN'T already part of the sort appends it as the next-lowest
     priority instead of replacing what's there — click Plan Code then Range
     Name and you get Plan Code as the primary key, Range Name breaking ties
     within it, and so on for as many columns as you click. Re-clicking an
     already-sorted column cycles its own direction in place (keeping its
     rank) until the third click drops it, shifting any lower-priority
     columns up. When 2+ columns are active, each header's arrow gets a
     rank number (▼1, ▲2, …) so the priority order is visible; a single
     active sort just shows the plain arrow.
   There's no standing default order any more — with nothing clicked, rows
   sit in whatever order the underlying data/filter left them in. */
let gridSort = [];    // [{ field, dir: 'desc' | 'asc' }, ...] — index 0 is primary
let gridGroup = null; // { field }
/* Excel-style cell cursor + row highlights.
   - Click any body cell to put the cell cursor (an outlined cell) on it;
     the arrow keys then move it up/down/left/right, and the page scrolls to
     keep it visible (clear of the frozen columns and sticky header). Up/Down
     cross page boundaries. With no cell cursor, Left/Right still step pages.
   - Click an Item Code cell to also toggle that row's highlight — click more
     rows to highlight several, click again to remove, Esc clears both the
     highlights and the cursor. Highlights are tracked by item code, so they
     survive paging/sorting/filtering. Double-click opens Item Lookup — see the
     Item Code cell's own click/dblclick handlers below. */
const selectedRowCodes = new Set();    // every highlighted row
let activeCellCode = null;             // row (item code) the cell cursor is on
let activeColIdx = -1;                 // column index of the cell cursor
function paintSelectedRows(){
  document.querySelectorAll('#gridTable tbody tr.row-item').forEach(tr => {
    tr.classList.toggle('row-selected', selectedRowCodes.has(tr.dataset.code));
  });
}
function paintActiveCell(){
  document.querySelectorAll('#gridTable td.cell-active').forEach(td => td.classList.remove('cell-active'));
  if(activeCellCode == null) return null;
  const tr = document.querySelector('#gridTable tbody tr[data-code="' + CSS.escape(activeCellCode) + '"]');
  const td = tr && tr.children[activeColIdx];
  if(td) td.classList.add('cell-active');
  return td || null;
}
function scrollCellIntoView(td){
  gridShowTo(td.parentElement);
  const fieldRow = document.querySelector('#gridTable thead tr.field-row');
  const headBottom = fieldRow ? fieldRow.getBoundingClientRect().bottom : 56;
  const de = document.documentElement;
  const r = td.getBoundingClientRect();
  let dx = 0, dy = 0;
  if(r.top < headBottom) dy = r.top - headBottom;
  else if(r.bottom > de.clientHeight) dy = r.bottom - de.clientHeight;
  // Frozen columns stay put while the rest scroll under them, so a cell
  // must clear the frozen block's right edge, not just the window's.
  const isFrozen = /\bfz-/.test(td.className);
  if(!isFrozen){
    const fz = td.parentElement.querySelector('td.fz-range');
    const frozenRight = fz ? fz.getBoundingClientRect().right : 0;
    if(r.left < frozenRight) dx = r.left - frozenRight;
    else if(r.right > de.clientWidth) dx = r.right - de.clientWidth;
  }
  if(dx || dy) window.scrollBy({ left: dx, top: dy, behavior: 'instant' });
}
function setActiveCell(code, colIdx, opts){
  activeCellCode = String(code);
  activeColIdx = colIdx;
  const td = paintActiveCell();
  if(opts && opts.scroll && td) scrollCellIntoView(td);
}
function toggleRowHighlight(code){
  code = String(code);
  if(selectedRowCodes.has(code)) selectedRowCodes.delete(code); else selectedRowCodes.add(code);
  paintSelectedRows();
}
function clearGridSelection(){
  selectedRowCodes.clear();
  activeCellCode = null;
  activeColIdx = -1;
  paintSelectedRows();
  paintActiveCell();
}
function moveActiveCell(dRow, dCol){
  const rows = Array.from(document.querySelectorAll('#gridTable tbody tr.row-item'));
  const ri = rows.findIndex(tr => tr.dataset.code === activeCellCode);
  if(ri < 0) return;
  if(dCol){
    const cells = rows[ri].children;
    let c = activeColIdx;
    do { c += dCol; } while(c >= 0 && c < cells.length && cells[c].classList.contains('collapsed-cell'));
    if(c >= 0 && c < cells.length) setActiveCell(activeCellCode, c, { scroll: true });
    return;
  }
  const next = ri + dRow;
  if(next >= 0 && next < rows.length){
    setActiveCell(rows[next].dataset.code, activeColIdx, { scroll: true });
    return;
  }
  // Off the edge of the page: step to the adjacent page and land on its
  // first/last row, so holding the key keeps going through the full list.
  if(next < 0 && gridPage > 0){
    gridPage -= 1;
    renderGrid();
    const last = document.querySelector('#gridTable tbody tr.row-item:last-child');
    if(last) setActiveCell(last.dataset.code, activeColIdx, { scroll: true });
  } else if(next >= rows.length && gridPage < gridTotalPages - 1){
    gridPage += 1;
    renderGrid();
    const first = document.querySelector('#gridTable tbody tr.row-item:first-child');
    if(first) setActiveCell(first.dataset.code, activeColIdx, { scroll: true });
  }
}
// A click anywhere on a body cell puts the cell cursor there. Captured (not
// bubbled) because some cells stop propagation for their own handlers.
document.getElementById('gridTable').addEventListener('click', e => {
  const td = e.target.closest('td');
  if(!td || td.classList.contains('collapsed-cell')) return;
  const tr = td.parentElement;
  if(!tr.classList.contains('row-item')) return;
  setActiveCell(tr.dataset.code, td.cellIndex);
}, true);
function gridKeysActive(){
  const tag = document.activeElement && document.activeElement.tagName;
  if(tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return false;
  if(document.querySelector('.wk-modal:not([hidden])')) return false;
  return document.getElementById('viewAll').classList.contains('active');
}
document.addEventListener('keydown', e => {
  if(!gridKeysActive()) return;
  if(e.key === 'Escape'){
    if(selectedRowCodes.size || activeCellCode != null) clearGridSelection();
    return;
  }
  const dirs = { ArrowUp: [-1, 0], ArrowDown: [1, 0], ArrowLeft: [0, -1], ArrowRight: [0, 1] };
  const d = dirs[e.key];
  if(!d || e.ctrlKey || e.metaKey || e.altKey) return;
  // Only while the cursor cell is actually on screen (otherwise the keys
  // keep their normal job: scrolling, and Left/Right paging).
  if(!document.querySelector('#gridTable td.cell-active')) return;
  e.preventDefault();
  moveActiveCell(d[0], d[1]);
});
/* Pagination — with the full ingested catalog (11,000+ visible rows), building
   every row into the DOM at once froze the tab for real users. Only one
   page's worth of rows is ever built; the rest of the filtered/sorted set
   just isn't in the DOM until you page to it. Resets to page 0 whenever the
   underlying filtered/sorted query actually changes (tracked via a cheap
   signature) — but not when Prev/Next themselves trigger the re-render. */
const GRID_PAGE_SIZE = 200;
let gridPage = 0;
let gridTotalPages = 1;   // kept in sync by renderGrid; used to clamp the "Go to page" input
let lastGridQuerySig = null;
function gridQuerySignature(){
  const filters = Object.keys(activeFilters).sort().map(k => k + ':' + Array.from(activeFilters[k]).sort().join(',')).join('|');
  const sort = gridSort.map(s => s.field + s.dir).join(',');
  const group = gridGroup ? gridGroup.field : '';
  const focus = gridFocus ? gridFocus.label + ':' + gridFocus.codes.size : '';
  const colf = [...gridColFilters].map(([f, cf]) => f + ':' + (cf.range ? colfText(cf) : [...cf.keep].join(','))).join('|');
  const dates = gridDatesOn() ? gridDatesText() : '';
  return [filters, sort, group, srQtyInclOman, statsWindow, focus, colf, dates].join('~~');
}
function groupKeyFor(val){
  return String(val == null ? '' : val).trim().toUpperCase();
}
/* FLIP reorder animation (First-Last-Invert-Play): capture each row's
   screen position keyed by a stable id before the DOM rebuilds, then after
   the rebuild give the matching row (same id, new position) an inverted
   transform back to where it used to be and transition it to zero — so
   rows visibly slide into their new spot instead of just popping there.
   Used for both the grid's sort/group and the Overview metric regroup. */
function captureRowTops(container, selector, keyAttr){
  const map = new Map();
  container.querySelectorAll(selector).forEach(el => {
    const key = el.dataset[keyAttr];
    if(key) map.set(key, el.getBoundingClientRect().top);
  });
  return map;
}
function flipRows(container, selector, keyAttr, oldTops){
  if(!oldTops) return;
  // Movers are staggered by how far up the final list they land — the row
  // that jumps to the very top leads, the rest cascade in just behind it —
  // instead of the whole table snapping into motion in frozen unison.
  const movers = [];
  container.querySelectorAll(selector).forEach(el => {
    const key = el.dataset[keyAttr];
    const oldTop = key ? oldTops.get(key) : null;
    if(oldTop == null) return;
    const newTop = el.getBoundingClientRect().top;
    const dy = oldTop - newTop;
    if(!dy) return;
    movers.push({ el, dy, newTop });
  });
  movers.sort((a, b) => a.newTop - b.newTop);
  movers.forEach(({ el, dy }, i) => {
    const dist = Math.abs(dy);
    const duration = Math.min(560, 300 + dist * 0.55);   // farther jumps run a touch longer
    const delay = Math.min(i * 18, 160);                 // gentle top-to-bottom cascade
    el.style.transition = 'none';
    el.style.transform = 'translateY(' + dy + 'px)';
    el.classList.add('flip-glow');
    requestAnimationFrame(() => {
      el.style.transition = 'transform ' + duration + 'ms cubic-bezier(.3,1.4,.55,1) ' + delay + 'ms';
      el.style.transform = '';
    });
    const cleanup = () => { el.style.transition = ''; el.style.transform = ''; el.classList.remove('flip-glow'); };
    el.addEventListener('transitionend', cleanup, { once: true });
    setTimeout(cleanup, duration + delay + 120);   // safety net if transitionend never fires
  });
}
/* Brief highlight flash on the header that was just clicked, so a sort/group
   change reads as an action you took, not just a table that silently
   changed. Re-triggerable: forces a reflow so clicking the same header
   again (e.g. cycling desc -> asc) restarts the flash instead of no-op'ing. */
function flashHeader(selector){
  const el = document.querySelector(selector);
  if(!el) return;
  el.classList.remove('sort-flash');
  void el.offsetWidth;
  el.classList.add('sort-flash');
}
let flipGridRows = false;
// New column: appended as the next-lowest sort priority (never replaces the
// existing chain). Already in the chain: cycles that column's own direction
// in place, keeping its rank, until the third click drops it — any
// lower-priority columns then shift up to fill the gap.
function cycleSort(field){
  const idx = gridSort.findIndex(s => s.field === field);
  if(idx === -1) gridSort.push({ field: field, dir: 'desc' });
  else if(gridSort[idx].dir === 'desc') gridSort[idx] = { field: field, dir: 'asc' };
  else gridSort.splice(idx, 1);
  flipGridRows = true;
  renderGrid();
  flashHeader('#gridTable thead th[data-col="' + field + '"]');
}
function cycleGroup(field){
  gridGroup = gridGroup && gridGroup.field === field ? null : { field: field };
  flipGridRows = true;
  renderGrid();
  flashHeader('#gridTable thead [data-col="' + field + '"]');
}
// Plan Code sorts by a fixed business hierarchy, not alphabetically — K is
// the highest priority, R the lowest. Mapped to descending numbers (K=9 ...
// R=1) specifically so that a first click (which always starts a column at
// dir:'desc', same as every other sortable column) lands on K-first without
// needing any field-specific direction flip. P is a newly-added code with no
// data yet (it may or may not ever appear) — ranked here regardless, so it
// sorts correctly the moment it does. Anything outside this list (e.g.
// B/O/W/S) sorts after R.
const PLAN_CODE_RANK = { K:9, P:8, C:7, A:6, N:5, H:4, D:3, U:2, R:1 };
// A few fields are computed rather than stored directly (whsoh/SR Qty/total
// received), and Vendor Code / Range Name / PUDA Code sort as text rather
// than numbers — PUDA Code specifically on just its last 3 digits, same as
// the old default order used to, since every real PUDA Code is a letter +
// 3 digits + that distinguishing 3-digit suffix. Everything else sortable
// is a plain number (or a numeric string, e.g. SM/PM's "3.5"/"X").
function sortValueFor(field, item){
  if(field === '__whsoh') return whSohValue(item);
  if(field === 'SR Qty') return srQtyValue(item);
  if(field === '__totalRcvd') return totalReceivedQty(item);
  if(field.startsWith('__po_')) return cellValueForItem(item, field) || 0;
  if(field === 'Vendor Code' || field === 'Range Name') return String(item[field] || '').toLowerCase();
  if(field === 'PUDA Code') return String(item[field] || '').toLowerCase().slice(-3);
  if(field === 'Current Plan Code') return PLAN_CODE_RANK[String(item[field] || '').trim().toUpperCase()] ?? 0;
  if(field === 'STK Age') return item['__stkAgeSno'] ?? 0;
  if(field === 'Lrcv Date'){                          // "DD-MM-YYYY" -> YYYYMMDD; no date -> null (always sorts last)
    const m = String(item[field] || '').match(/^(\d{2})-(\d{2})-(\d{4})$/);
    return m ? Number(m[3] + m[2] + m[1]) : null;
  }
  return Number(gridShown(item, field).v) || 0;   // what the cell shows (L-Cost and CPC N prices can be worked out)
}
function sortGridItems(items){
  const g = gridGroup;
  const sorts = gridSort;
  if(!g && sorts.length === 0) return items.slice();
  const arr = items.slice();
  arr.sort((a, b) => {
    if(g){
      const ga = groupKeyFor(a[g.field]), gb = groupKeyFor(b[g.field]);
      if(ga !== gb) return ga < gb ? -1 : 1;          // groups A→Z
    }
    for(const s of sorts){                            // primary -> secondary -> ...
      const va = sortValueFor(s.field, a), vb = sortValueFor(s.field, b);
      if(va === vb) continue;
      if(va === null) return 1;                       // blanks (e.g. no Lrcv Date) go last either way
      if(vb === null) return -1;
      const cmp = va < vb ? -1 : 1;
      return s.dir === 'asc' ? cmp : -cmp;
    }
    return 0;                                          // Array#sort is stable — ties keep their relative order
  });
  return arr;
}

function fmtCell(v, fmt){
  if(v === undefined || v === null || v === '') return '—';
  if(fmt === 'money2') return fmtMoney(v, 2);
  if(fmt === 'money0') return fmtMoney(v, 0);
  if(fmt === 'pct') return fmtPct(v);
  if(fmt === 'x2') return Number(v).toFixed(2) + 'x';
  if(fmt === 'lifestyle') return lifestyleLabel(v);
  if(fmt === 'lrcvDate') return fmtLrcvDate(v);
  if(fmt === 'lastSoldDate') return fmtLastSoldDate(v);
  return v;
}

function visibleColumns(){
  const out = [];
  activeColumnLayout().forEach(entry => {
    if(entry.type === 'core'){ out.push(entry); return; }
    if(collapsedGroups.has(entry.key)){
      out.push({ type:'collapsed', key:entry.key, title:entry.title });
    } else {
      entry.cols.forEach(c => out.push({ type:'field', field:c.field, label:c.label, fmt:c.fmt, group:entry.key, groupable:c.groupable }));
    }
  });
  return out;
}

function toggleGroup(key){
  if(collapsedGroups.has(key)) collapsedGroups.delete(key); else collapsedGroups.add(key);
  renderGrid();
}
document.getElementById('collapseAllBtn').addEventListener('click', () => {
  collapsedGroups = new Set(ALL_GROUP_KEYS);
  renderGrid();
});
document.getElementById('expandAllBtn').addEventListener('click', () => {
  collapsedGroups = new Set();
  renderGrid();
});
document.getElementById('clearSortBtn').addEventListener('click', () => {
  gridSort = [];
  gridGroup = null;
  renderGrid();
});
// Item code/description search beside the H1 -- ITEMS never changes during
// a session, so the datalist is built once here rather than rebuilt on
// every renderGrid(). Picking a match (or typing an exact code + Enter)
// (or any text) filters the grid through openGridFocus() -- the same
// mechanism every other "jump to X" drill-down in this app already uses,
// so it shows up as the usual removable chip instead of a new UI idiom.
(function(){
  const input = document.getElementById('gridItemSearch');
  const list = document.getElementById('gridItemSearchList');
  if(!input || !list) return;
  // Description goes in the option's value (not just its label) so typing
  // part of a description narrows the suggestions in every browser.
  list.innerHTML = ITEMS.map(it => '<option value="' + escHtml(it['Item Code'] + ' — ' + it['Description']) + '">').join('');
  // Filters as you type (21-Dec-2026): a picked suggestion or a whole code is that one item, anything else every
  // item whose code or description contains it. The text stays in the box; its tag, Clear all or emptying the
  // box takes the search off again (renderFilterChips empties the box when it is no longer the search showing).
  const applySearch = () => {
    const raw = input.value.trim();
    if(raw === (gridFocus && gridFocus.typed || '')) return;
    if(!raw){ clearGridFocus(); return; }
    const q = raw.toLowerCase(), code = raw.split(' — ')[0];
    const one = ITEMS.some(i => i['Item Code'] === code);
    openGridFocus(raw, one ? [code] : ITEMS.filter(i => String(i['Item Code']).toLowerCase().includes(q) || String(i['Description'] || '').toLowerCase().includes(q)).map(i => i['Item Code']), null, raw);
  };
  liveTyping(input, applySearch);
  input.addEventListener('change', applySearch);   // picking a suggestion, or clicking out
  input.addEventListener('keydown', e => { if(e.key === 'Enter'){ e.preventDefault(); applySearch(); } });
})();
/* Scroll the page back to the very top (vertically only) — used whenever
   changing pages should return you to row 1 of the new page. Always jumps
   all the way to 0, not a partial nudge toward the grid's edge — a relative
   adjustment here previously left you partway down the page on a page
   change, which read as "barely moved" rather than a clean jump to the top.
   .grid-scroll has no scroll position of its own to reset (rows scroll with
   the page now, see .grid-scroll in styles.css), so this is just the window. */
function scrollGridIntoView(){
  window.scrollTo({ top: 0, left: window.scrollX });
}
/* "Go to page" — the only way to change pages now (no more Prev/Next
   arrows). Enter or blur jumps; the typed number is clamped to whatever the
   current filtered/sorted set's page range actually is. */
function jumpToPage(){
  const el = document.getElementById('gridPageJump');
  const n = parseInt(el.value, 10);
  if(!isFinite(n)){ el.value = ''; return; }
  gridPage = Math.max(0, Math.min(n - 1, gridTotalPages - 1));
  renderGrid();
  scrollGridIntoView();
  el.value = '';
  el.blur();
}
document.getElementById('gridPageJump').addEventListener('keydown', e => {
  if(e.key === 'Enter') jumpToPage();
});
document.getElementById('gridPageJump').addEventListener('blur', () => {
  if(document.getElementById('gridPageJump').value !== '') jumpToPage();
});
/* Shared by the visible Prev/Next buttons, the Left/Right arrow-key
   shortcut, and anything else that just wants to step one page. */
function stepGridPage(dir){
  const next = gridPage + dir;
  if(next < 0 || next > gridTotalPages - 1) return;
  gridPage = next;
  renderGrid();
  scrollGridIntoView();
}
document.getElementById('gridPrevBtn').addEventListener('click', () => stepGridPage(-1));
document.getElementById('gridNextBtn').addEventListener('click', () => stepGridPage(1));
/* Left/Right arrow keys also step a page at a time — only while the grid
   itself is the active view, and never while typing in an input/textarea
   (so normal text-cursor movement in the filter search boxes, the page-jump
   box, etc. is untouched). */
document.addEventListener('keydown', e => {
  if(e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') return;
  // With a cell cursor on screen, Left/Right move the cursor instead.
  if(document.querySelector('#gridTable td.cell-active')) return;
  const tag = document.activeElement && document.activeElement.tagName;
  if(tag === 'INPUT' || tag === 'TEXTAREA') return;
  if(!document.getElementById('viewAll').classList.contains('active')) return;
  stepGridPage(e.key === 'ArrowLeft' ? -1 : 1);
});

/* ---- Manual column resizing ---- */
const colWidths = {};          // data-col key -> pixel width (set once resizing starts)
let colResizeActive = false;   // becomes true on the first drag; grid then uses fixed layout

function colKey(entry){
  return entry.type === 'collapsed' ? 'grp:' + entry.key : entry.field;
}
function addColResizer(th){
  const grip = document.createElement('span');
  grip.className = 'col-resizer';
  grip.addEventListener('mousedown', e => beginColResize(e, th, grip));
  grip.addEventListener('click', e => e.stopPropagation());
  th.appendChild(grip);
}
// <colgroup> drives the widths — in a fixed table layout only first-row cells (or
// <col>s) size columns, and our leaf headers live in the second header row.
function buildColGroup(cols){
  const cg = document.createElement('colgroup');
  cols.forEach(c => {
    const col = document.createElement('col');
    col.dataset.col = colKey(c);
    cg.appendChild(col);
  });
  return cg;
}
function applyColWidths(table){
  let total = 0;
  table.querySelectorAll('colgroup col').forEach(col => {
    const w = colWidths[col.dataset.col];
    if(w){ col.style.width = w + 'px'; total += w; }
  });
  if(total) table.style.width = total + 'px';
}
// Current on-screen width of a header cell, plus a couple of px of slack so
// switching to a fixed layout doesn't instantly ellipsis-clip everything.
function naturalColWidth(th){
  return Math.ceil(th.getBoundingClientRect().width) + 3;
}
// Freeze current widths and switch the grid to a fixed layout (first drag only).
function ensureColResizeMode(table){
  if(colResizeActive) return;
  table.querySelectorAll('thead th[data-col]').forEach(h => {
    colWidths[h.dataset.col] = naturalColWidth(h);
  });
  colResizeActive = true;
  table.classList.add('resizable');
  applyColWidths(table);
}

function endColDrag(grip, move, done){
  document.removeEventListener('mousemove', move);
  document.removeEventListener('mouseup', done);
  grip.classList.remove('dragging');
  document.body.classList.remove('col-resizing');
  syncStickyHeader();
}

// Drag the edge of an expanded group's header to resize the whole block — every
// column in the group scales together.
function beginGroupResize(e, grip, leafKeys){
  e.preventDefault();
  e.stopPropagation();
  const table = document.getElementById('gridTable');
  ensureColResizeMode(table);
  const starts = leafKeys.map(k => colWidths[k] || 60);
  const startTotal = starts.reduce((a, b) => a + b, 0);
  const startX = e.clientX;
  grip.classList.add('dragging');
  document.body.classList.add('col-resizing');
  function move(ev){
    const target = Math.max(leafKeys.length * 40, startTotal + (ev.clientX - startX));
    const scale = target / startTotal;
    leafKeys.forEach((k, i) => { colWidths[k] = Math.max(40, Math.round(starts[i] * scale)); });
    applyColWidths(table);
  }
  function done(){ endColDrag(grip, move, done); }
  document.addEventListener('mousemove', move);
  document.addEventListener('mouseup', done);
}

function beginColResize(e, th, grip){
  e.preventDefault();
  e.stopPropagation();
  const table = document.getElementById('gridTable');
  ensureColResizeMode(table);
  const key = th.dataset.col;
  const startX = e.clientX;
  const startW = colWidths[key] || Math.round(th.getBoundingClientRect().width);
  grip.classList.add('dragging');
  document.body.classList.add('col-resizing');
  function move(ev){
    colWidths[key] = Math.max(40, startW + (ev.clientX - startX));
    applyColWidths(table);
  }
  function done(){ endColDrag(grip, move, done); }
  document.addEventListener('mousemove', move);
  document.addEventListener('mouseup', done);
}

function addGroupResizer(gth, leafKeys){
  const grip = document.createElement('span');
  grip.className = 'col-resizer';
  grip.addEventListener('mousedown', e => beginGroupResize(e, grip, leafKeys));
  grip.addEventListener('click', e => e.stopPropagation());
  gth.appendChild(grip);
}

const GROUP_ICON =
  '<svg viewBox="0 0 12 12" width="10" height="10" aria-hidden="true">' +
  '<rect x="1" y="1.4" width="10" height="2.2" rx="1"/>' +
  '<rect x="3.5" y="4.9" width="7.5" height="2.2" rx="1"/>' +
  '<rect x="3.5" y="8.4" width="7.5" height="2.2" rx="1"/></svg>';
/* Wire a header cell (core or group-field) as a group-by toggle. */
function applyGroupHeader(th, field){
  th.classList.add('groupable');
  th.title = 'Group rows by ' + th.textContent.trim();
  if(gridGroup && gridGroup.field === field){
    th.classList.add('grouped');
    const ind = document.createElement('span');
    ind.className = 'group-ind';
    ind.innerHTML = GROUP_ICON;
    th.appendChild(ind);
  }
  th.addEventListener('click', () => cycleGroup(field));
}
/* Wire a header cell (core or group-field) as a sort toggle — shared by both
   so a group-nested column (e.g. PUDA Code) gets the exact same multi-sort
   behavior, including the rank badge, as a top-level one (e.g. SOH). */
function applySortableHeader(th, field){
  th.classList.add('sortable');
  const idx = gridSort.findIndex(s => s.field === field);
  if(idx !== -1){
    const s = gridSort[idx];
    th.classList.add('sorted');
    const ind = document.createElement('span');
    ind.className = 'sort-ind';
    const arrow = s.dir === 'asc' ? '▲' : '▼';
    ind.textContent = gridSort.length > 1 ? arrow + (idx + 1) : arrow;
    th.appendChild(ind);
  }
  th.addEventListener('click', () => cycleSort(field));
}

/* Excel-style column filters (user, 1-Dec-2026): a ▾ on each header opens a list of the
   values shown in that column (as displayed), with a search box, Select all and, on
   sortable columns, sort buttons. Values are listed from the rows the other filters
   leave, like Excel. gridColFilters: field -> { col, keep: Set of shown texts }, or on a number
   column { col, range: { from, to } } (21-Dec-2026; null = open end), read off the shown figure. */
const colfNum = t => Number(String(t).replace(/,/g, '').replace(/[%x]$/, ''));
// fx / tx (smart search, 23-Dec-2026): that end is left out ("more than 50", "under 50")
const colfInRange = (r, t) => { const n = colfNum(t); return Number.isFinite(n) && (r.from == null || (r.fx ? n > r.from : n >= r.from)) && (r.to == null || (r.tx ? n < r.to : n <= r.to)); };
const colfHas = (cf, t) => cf.range ? colfInRange(cf.range, t) : cf.keep.has(t);
const colfText = cf => { const r = cf.range, f = v => v.toLocaleString('en-US');
  if(r.from != null && r.from === r.to) return f(r.from);
  const lo = r.from == null ? '' : r.fx ? 'more than ' + f(r.from) : r.to == null ? f(r.from) + ' or more' : f(r.from), hi = r.to == null ? '' : r.tx ? 'under ' + f(r.to) : r.from == null ? 'up to ' + f(r.to) : f(r.to);
  return lo && hi ? lo + (r.fx || r.tx ? ', ' : ' to ') + hi : lo || hi; };
const gridColFilters = new Map();
const COLF_SKIP = new Set(['__sno', '__img', '__spark']);
function gridCellText(item, col){
  const f = col.field, blank = v => v === undefined || v === null || v === '';
  if(col.type === 'core'){
    if(f === '__whsoh') return fmtInt(whSohValue(item));
    if(f === '__totalRcvd') return fmtInt(totalReceivedQty(item));
    if(f === 'SR Qty') return fmtInt(srQtyValue(item));
    if(f === 'Nav Stock') return fmtInt(navStockValue(item));
    const v = cellValueForItem(item, f);
    return blank(v) ? '—' : String(col.fmt && f !== 'SM' && f !== 'PM' ? fmtCell(v, col.fmt) : v);
  }
  if(f.startsWith('__stock_') || f.startsWith('__sold_') || f.startsWith('__po_')){ const v = cellValueForItem(item, f) || 0; return v === 0 ? '—' : String(v); }
  return String(fmtCell(gridShown(item, f).v, col.fmt));
}
function colFiltersPass(item, except){
  for(const [f, cf] of gridColFilters) if(f !== except && !colfHas(cf, gridCellText(item, cf.col))) return false;
  return true;
}
function closeColFilter(){ document.querySelectorAll('.colf-pop').forEach(p => p.remove()); }
document.addEventListener('mousedown', e => { if(e.target.closest && !e.target.closest('.colf-pop, .colf-btn')) closeColFilter(); });
document.addEventListener('keydown', e => { if(e.key === 'Escape') closeColFilter(); });
function addColFilterBtn(th, col, sortable){
  if(COLF_SKIP.has(col.field)) return;
  const b = document.createElement('span');
  b.className = 'colf-btn' + (gridColFilters.has(col.field) ? ' on' : '');
  b.innerHTML = '<svg viewBox="0 0 16 16" aria-hidden="true"><path d="M1.5 2h13l-5 6.2V14l-3-1.6V8.2z" fill="currentColor"/></svg>';
  b.title = 'Filter this column';
  b.addEventListener('mousedown', e => e.stopPropagation());
  b.addEventListener('click', e => { e.stopPropagation(); const had = document.querySelector('.colf-pop[data-f="' + CSS.escape(col.field) + '"]'); closeColFilter(); if(!had) openColFilter(b, col, sortable); });
  th.appendChild(b);
}
// X: the table the popup filters -- All Products' grid by default, Product Review passes its own (15-Dec-2026)
const GRID_COLF = { filters: gridColFilters, rows: () => getFilteredItems(), text: (it, col) => gridCellText(it, col),
  done: () => { renderFilterChips(); renderGrid(); }, sort: (col, dir) => { gridSort = [{ field: col.field, dir }]; flipGridRows = true; renderGrid(); } };
function openColFilter(btn, col, sortable, X = GRID_COLF){
  // values from the rows every OTHER filter leaves (X.rows() minus this column's own)
  const keepNow = X.filters.get(col.field);
  if(keepNow) X.filters.delete(col.field);
  const rows = X.rows();
  if(keepNow) X.filters.set(col.field, keepNow);
  const vals = [...new Set(rows.map(it => X.text(it, col)))];
  const num = colfNum;
  const numeric = vals.every(t => t === '—' || Number.isFinite(num(t)));
  vals.sort((a, b) => (a === '—') - (b === '—') || (numeric ? num(a) - num(b) : a.localeCompare(b, undefined, { numeric: true })));
  const nums = numeric ? vals.filter(t => t !== '—').map(num) : [], ranged = nums.length > 1;   // number columns get From / To on top
  const pop = document.createElement('div');
  pop.className = 'colf-pop';
  pop.dataset.f = col.field;
  const [up, down] = col.field === 'Current Plan Code' ? ['R first', 'K first'] : numeric ? ['smallest to largest', 'largest to smallest'] : ['A to Z', 'Z to A'];
  pop.innerHTML = (sortable ? '<div class="colf-sort"><button type="button" data-dir="asc">Sort ' + up + '</button><button type="button" data-dir="desc">Sort ' + down + '</button></div>' : '') +
    (ranged ? '<div class="colf-range"><label>From<input type="number" step="any" class="colf-from" placeholder="' + nums[0] + '" value="' + (keepNow && keepNow.range && keepNow.range.from != null ? keepNow.range.from : '') + '"></label>' +
      '<label>To<input type="number" step="any" class="colf-to" placeholder="' + nums[nums.length - 1] + '" value="' + (keepNow && keepNow.range && keepNow.range.to != null ? keepNow.range.to : '') + '"></label></div>' : '') +
    '<input type="search" class="colf-search" placeholder="Search">' +
    '<div class="colf-list"><label class="colf-all"><input type="checkbox"> (Select all)</label>' +
    vals.map(v => '<label><input type="checkbox" value="' + escHtml(v) + '"' + (!keepNow || colfHas(keepNow, v) ? ' checked' : '') + '> ' + escHtml(v === '—' ? '(Blanks)' : v) + '</label>').join('') + '</div>' +
    '<div class="colf-foot"><button type="button" class="colf-clear">Clear filter</button><button type="button" class="colf-ok">OK</button></div>';
  document.body.appendChild(pop);
  const r = btn.getBoundingClientRect();
  pop.style.left = Math.max(8, Math.min(r.left, innerWidth - pop.offsetWidth - 8)) + 'px';
  pop.style.top = Math.min(r.bottom + 4, innerHeight - pop.offsetHeight - 8) + 'px';
  const boxes = () => [...pop.querySelectorAll('.colf-list label:not(.colf-all):not([hidden]) input')];
  const all = pop.querySelector('.colf-all input'), ok = pop.querySelector('.colf-ok');
  const sync = () => { const b = boxes(), n = b.filter(x => x.checked).length; all.checked = n === b.length; all.indeterminate = n > 0 && n < b.length; ok.disabled = !n; };
  sync();
  all.addEventListener('change', () => { boxes().forEach(x => x.checked = all.checked); sync(); });
  pop.querySelector('.colf-list').addEventListener('change', e => { if(e.target !== all) sync(); });
  const search = pop.querySelector('.colf-search');
  search.addEventListener('input', () => {
    const q = search.value.trim().toLowerCase();
    pop.querySelectorAll('.colf-list label:not(.colf-all)').forEach(l => { l.hidden = !!q && !l.textContent.toLowerCase().includes(q); if(q) l.querySelector('input').checked = !l.hidden; });
    sync();
  });
  // From / To: the list shows and ticks just the values inside
  const fromEl = pop.querySelector('.colf-from'), toEl = pop.querySelector('.colf-to');
  const range = () => { const v = el => el && el.value !== '' && Number.isFinite(Number(el.value)) ? Number(el.value) : null, r = { from: v(fromEl), to: v(toEl) }; return r.from == null && r.to == null ? null : r; };
  const showRange = () => { const r = range(); search.value = '';
    pop.querySelectorAll('.colf-list label:not(.colf-all)').forEach(l => { const cb = l.querySelector('input'), inside = !r || colfInRange(r, cb.value); l.hidden = !inside; cb.checked = inside; });
    sync(); };
  if(ranged){
    [fromEl, toEl].forEach(el => { el.addEventListener('input', showRange); el.addEventListener('keydown', e => { if(e.key === 'Enter' && !ok.disabled) ok.click(); }); });
    if(range()) showRange();
  }
  (fromEl || search).focus();
  const apply = (keep, r) => {
    if(r) X.filters.set(col.field, { col, range: r });
    else if(keep) X.filters.set(col.field, { col, keep }); else X.filters.delete(col.field);
    closeColFilter(); X.done();
  };
  ok.addEventListener('click', () => {
    const r = range();
    if(r && !search.value.trim() && boxes().every(x => x.checked)) return apply(null, r);   // a range stays a range, also for figures a later filter brings in
    const keep = new Set(boxes().filter(x => x.checked).map(x => x.value));
    apply(keep.size === vals.length && !search.value.trim() ? null : keep);
  });
  search.addEventListener('keydown', e => { if(e.key === 'Enter' && !ok.disabled) ok.click(); });
  pop.querySelector('.colf-clear').addEventListener('click', () => apply(null));
  pop.querySelectorAll('.colf-sort button').forEach(s => s.addEventListener('click', () => {
    closeColFilter(); X.sort(col, s.dataset.dir);
  }));
}

function buildGridHeader(){
  const groupRow = document.createElement('tr');
  groupRow.className = 'group-row';
  const fieldRow = document.createElement('tr');
  fieldRow.className = 'field-row';

  activeColumnLayout().forEach(entry => {
    if(entry.type === 'core'){
      const gth = document.createElement('th');
      gth.className = 'core' + (entry.fz ? ' ' + entry.fz : '');
      gth.rowSpan = 2;
      if(entry.field === '__spark'){
        // Quick visible legend right under the title — the tooltip explains
        // the full gold/blue split, but this saves a hover just to learn
        // which color is which. Label is dynamic (sparkLabel()), not
        // entry.label — this column's own window shrinks with the stats
        // window too, see sparkLabel()/sparkTip().
        gth.appendChild(document.createTextNode(sparkLabel()));
        gth.appendChild(document.createElement('br'));
        const cap = document.createElement('span');
        cap.className = 'spark-head-cap';
        cap.textContent = 'Sell-through is blue';
        gth.appendChild(cap);
      } else if(entry.stack){
        // force one word per line (e.g. ITEM / CODE) so the column can be narrow
        entry.label.split(' ').forEach((word, i) => {
          if(i) gth.appendChild(document.createElement('br'));
          gth.appendChild(document.createTextNode(word));
        });
      } else {
        // YTD Sold's label is dynamic, not entry.label — this column stops
        // being "YTD" the moment #statsWindowSelect picks a shorter window
        // (see ytdSold()/ytdSoldLabel()).
        gth.textContent = entry.field === 'YTD Sold' ? ytdSoldLabel() : entry.label;
      }
      gth.dataset.col = entry.field;
      if(entry.field === 'AVG') gth.classList.add('avg-head');
      if(entry.field === 'SOH') gth.classList.add('soh-head');
      if(entry.field === 'Nav Stock') gth.classList.add('navstock-head');
      if(entry.field === 'PO-Qty' || entry.fmt === 'money2') gth.classList.add('poqty-head');
      if(entry.field === 'Current Plan Code') gth.classList.add('plan-head');
      if(entry.field === 'YTD Sold') gth.title = ytdSoldTip();
      else if(entry.field === 'AVG') gth.title = avgTip();
      else if(entry.field === '__totalRcvd') gth.title = totalRcvdTip();
      else if(entry.field === '__spark') gth.title = sparkTip();
      else if(entry.tip) gth.title = entry.tip;
      if(entry.sortable){
        applySortableHeader(gth, entry.field);
      } else if(entry.groupable){
        applyGroupHeader(gth, entry.field);
      }
      addColFilterBtn(gth, { type: 'core', field: entry.field, fmt: entry.fmt, label: entry.field === 'YTD Sold' ? ytdSoldLabel() : entry.label }, entry.sortable);
      if(entry.field === '__whsoh'){
        gth.classList.add('whsoh-head');
        gth.title = (IS_OC ? 'Warehouse stock = DCSHJ (DC Sharjah).' : 'Warehouse stock = SAJWH (Sajja) + DCSHJ (DC Sharjah), the two UAE warehouses.') + '\nClick the header to sort.';
      }
      if(entry.field === 'SR Qty'){
        // header click still sorts; the Oman include/exclude toggle now
        // lives in its own bar right above the header (syncOmanToggle()),
        // not crammed into this column's title.
        gth.classList.add('sroty-head');
        gth.classList.toggle('incl-om', srQtyInclOman);
        gth.title = (srQtyInclOman
          ? 'SR Qty = store stock + Oman (M-Tot Pending Order Qty + ' + OMAN_LOCS.join(' + ') + ').'
          : 'SR Qty = store stock only (Oman excluded).')
          + '\nSOH = WH SOH + SR Qty, so it moves with this toggle too.'
          + '\nClick the header to sort.';
      }
      addColResizer(gth);
      groupRow.appendChild(gth);
      return;
    }
    // group entry
    if(collapsedGroups.has(entry.key)){
      const gth = document.createElement('th');
      gth.className = 'collapsed';
      gth.rowSpan = 2;
      // entry.short, not entry.title — this text is rotated vertical
      // (writing-mode:vertical-rl), so a longer string directly makes the
      // column taller. The full name still shows on hover.
      gth.innerHTML = `<span class="chev">+</span>${entry.short}`;
      gth.title = 'Click to expand: ' + entry.title;
      gth.dataset.col = 'grp:' + entry.key;
      gth.addEventListener('click', () => toggleGroup(entry.key));
      groupRow.appendChild(gth);
    } else {
      const gth = document.createElement('th');
      gth.colSpan = entry.cols.length;
      gth.classList.add('grp-bar-' + entry.key);
      gth.innerHTML = `<span class="chev">−</span>${entry.title}`;
      gth.title = 'Click to collapse this section';
      gth.addEventListener('click', () => toggleGroup(entry.key));
      addGroupResizer(gth, entry.cols.map(c => c.field));
      groupRow.appendChild(gth);
      entry.cols.forEach((c, i) => {
        const fth = document.createElement('th');
        // Month columns ("Sep'26") stack onto two lines — the month, then the
        // year — so each column only needs to be as wide as "Sep" rather than
        // the whole "Sep'26", letting the Stock/Sold by Month strips shrink.
        const monthSplit = c.label.indexOf("'");
        if(monthSplit >= 0){
          fth.appendChild(document.createTextNode(c.label.slice(0, monthSplit)));
          fth.appendChild(document.createElement('br'));
          fth.appendChild(document.createTextNode(c.label.slice(monthSplit)));
        } else {
          fth.textContent = c.label;
        }
        fth.classList.add('grp-' + entry.key);
        if(i === 0) fth.classList.add('group-start');
        fth.dataset.col = c.field;
        if(c.tip) fth.title = c.tip;
        if(c.sortable) applySortableHeader(fth, c.field);
        else if(c.groupable) applyGroupHeader(fth, c.field);
        addColFilterBtn(fth, { type: 'field', field: c.field, fmt: c.fmt, group: entry.key, label: entry.title + ' · ' + c.label }, c.sortable);
        addColResizer(fth);
        fieldRow.appendChild(fth);
      });
    }
  });

  // Where one group's divider (2px) meets the previous cell's own 1px border we
  // get a fuzzy pale seam — drop the preceding cell's right border so the
  // divider reads as one clean line.
  const fieldThs = Array.from(fieldRow.children);
  fieldThs.forEach((th, i) => {
    if(i > 0 && th.classList.contains('group-start')) fieldThs[i - 1].classList.add('group-end');
  });

  const thead = document.createElement('thead');
  thead.appendChild(groupRow);
  thead.appendChild(fieldRow);
  return thead;
}

function cellValueForItem(item, field){
  if(field.startsWith('__stock_')){
    const w = MONTH_WINDOW[+field.slice(8)];
    const yr = w && item.years[String(w.year)];
    return yr ? yr.stock[w.m] : null;
  }
  if(field.startsWith('__sold_')){
    const w = MONTH_WINDOW[+field.slice(7)];
    const yr = w && item.years[String(w.year)];
    return yr ? yr.sales[w.m] : null;
  }
  if(field.startsWith('__po_')){
    const b = itemPoBuckets(item['Item Code']);
    return b ? b[field[5]][+field.slice(6)] : null;
  }
  return item[field];
}

function buildGridBody(items, cols, pageStart){
  const tbody = document.createElement('tbody');
  // First column of each expanded group gets a visual divider so adjacent
  // groups (e.g. Sold by Month / Stock In by Month, same 13-month strip) aren't ambiguous.
  const groupStartIdx = new Set();
  cols.forEach((col, i) => {
    if(col.type === 'field' && (i === 0 || cols[i-1].group !== col.group)) groupStartIdx.add(i);
  });
  // The cell just before a divider drops its own right border so the 2px
  // divider is a single crisp line, not a doubled-up pale seam.
  const groupEndIdx = new Set();
  groupStartIdx.forEach(i => { if(i > 0) groupEndIdx.add(i - 1); });

  const gField = gridGroup ? gridGroup.field : null;
  let prevGroupVal = null;
  items.forEach((item, itemIdx) => {
    const groupVal = gField ? groupKeyFor(item[gField]) : null;
    const newGroup = gField && itemIdx > 0 && groupVal !== prevGroupVal;
    prevGroupVal = groupVal;

    const tr = document.createElement('tr');
    tr.className = 'row-item';
    tr.dataset.code = item['Item Code'];
    if(newGroup) tr.classList.add('group-break');

    cols.forEach((col, ci) => {
      const td = document.createElement('td');
      if(groupStartIdx.has(ci)) td.classList.add('group-start');
      if(groupEndIdx.has(ci)) td.classList.add('group-end');
      if(col.type === 'collapsed'){
        td.textContent = '';
        td.classList.add('collapsed-cell');
        if(col.key === 'soldby' || col.key === 'soldby-old') makeWeeklyCell(td, item);
      } else if(col.type === 'core'){
        if(col.field === '__sno'){
          if(col.fz) td.classList.add(col.fz);
          td.textContent = (pageStart || 0) + itemIdx + 1;
        } else if(col.field === '__img'){
          td.classList.add(col.fz, 'img-cell');
          td.innerHTML = itemThumb(item['Item Code']);
        } else if(col.field === '__spark'){
          td.classList.add('spark-cell', 'left', 'wk-cell');
          td.innerHTML = trendMiniBar(item);
          td.addEventListener('click', e => { e.stopPropagation(); openTrendModal(item); });
        } else if(col.field === 'SM' || col.field === 'PM'){
          td.classList.add('cover-cell', 'left');
          td.innerHTML = coverCell(item[col.field]);
        } else if(col.field === '__whsoh'){
          td.classList.add('whsoh-cell');
          td.textContent = fmtInt(whSohValue(item));
        } else if(col.field === '__totalRcvd'){
          td.textContent = fmtInt(totalReceivedQty(item));
        } else if(col.field === 'SR Qty'){
          td.classList.add('srqty-cell');
          td.textContent = fmtInt(srQtyValue(item));
        } else if(col.field === 'Nav Stock'){
          td.classList.add('navstock-cell');
          td.textContent = fmtInt(navStockValue(item));
        } else {
          const v = cellValueForItem(item, col.field);
          td.textContent = (v === undefined || v === null || v === '') ? '—' : col.fmt ? fmtCell(v, col.fmt) : typeof v === 'number' && !Number.isInteger(v) ? Math.round(v) : v;   // IT's decimal stock shows whole
          if(col.cls) td.className = col.cls;
          if(col.fz) td.classList.add(col.fz);
          if(col.left) td.classList.add('left');
          if(col.field === 'AVG') td.classList.add('avg-cell');
          if(col.field === 'SOH') td.classList.add('soh-cell');
          if(col.field === 'PO-Qty' || col.fmt === 'money2') td.classList.add('poqty-cell');
          // PO Qty -> that item's open POs on PO Data
          if(col.field === 'PO-Qty' && (Number(item['PO-Qty']) || 0) > 0 && !item._salesOnly){
            td.classList.add('poqty-link'); td.title = 'Open this item’s POs in PO Data';
            td.addEventListener('click', e => { e.stopPropagation(); navigate('podata=' + encodeURIComponent(item['Item Code'])); });
          }
          if(col.field === 'Current Plan Code') td.classList.add('plan-cell');
          if((col.field === 'Lrcv Date' || col.field === 'Lrcv Qty') && lrcvEstimated(item)){ td.classList.add('lrcv-est'); td.title = lrcvTip(item); }
          if(col.field === 'Item Code'){
            // Only this cell has these handlers — everywhere else in the row
            // stays plain text so values can be selected and copied.
            // Click toggles this row's highlight (click several to highlight
            // several; Esc clears); double-click still opens the item.
            td.title = 'Click to highlight this row (click more rows to add, click again to remove) — arrow keys move between cells, Esc clears — double-click to open in Item Lookup';
            td.addEventListener('click', e => { e.stopPropagation(); toggleRowHighlight(item['Item Code']); });
            td.addEventListener('dblclick', e => { e.stopPropagation(); resumeCode = item['Item Code']; openItem(item); });
          }
        }
      } else {
        td.classList.add('grp-' + col.group);
        const isMonthly = col.field.startsWith('__stock_') || col.field.startsWith('__sold_') || col.field.startsWith('__po_');
        if(isMonthly){
          const raw = cellValueForItem(item, col.field);
          const num = raw === null || raw === undefined ? 0 : raw;
          td.textContent = num === 0 ? '—' : num;
          if(num === 0) td.classList.add('zero');
          if(num < 0) td.classList.add('neg');
          if(col.group === 'soldby' || col.group === 'soldby-old'){
            const w = MONTH_WINDOW[+col.field.slice(7)];
            makeWeeklyCell(td, item, w ? { year: w.year, month: w.m } : undefined);
          }
        } else {
          const sh = gridShown(item, col.field);
          td.textContent = fmtCell(sh.v, col.fmt);
          if(sh.est){ td.classList.add('price-est'); td.title = sh.est; }
          if(col.field === 'L-Cost (Aed)') td.classList.add('cell-lcost');
          else if(col.field === 'Now (Aed)') td.classList.add('cell-now');
          else if((col.field === 'Lrcv Date' || col.field === 'Lrcv Qty') && lrcvEstimated(item)){ td.classList.add('lrcv-est'); td.title = lrcvTip(item); }
        }
      }
      tr.appendChild(td);
    });
    tbody.appendChild(tr);
  });
  return tbody;
}

/* From / To date fields (toolbar, next to Collapse/Expand all). Each accepts a typed date in
   DD-MMM-YY (05-Mar-26; also 5 mar 2026, 05/Mar/26 -- month always as a word so 03/05 can
   never be read two ways) or one picked from the calendar button. Typed text is checked when
   you leave the box or press Enter and rewritten in the standard form; a bad date turns the
   box red. The chosen dates are kept in gridDateRange (Date at local midnight, or null) and
   announced with a 'gridDateRangeChange' event, which filters the table (21-Dec-2026; it used
   to open the date-range popup). One date alone is an open end; backwards dates don't filter. */
const gridDateRange = { from: null, to: null };
const gridDatesOn = () => { const { from, to } = gridDateRange; return !!(from || to) && !(from && to && from > to); };
const gridDatesText = () => { const { from, to } = gridDateRange; return (gridDateRangeMode === 'sales' ? 'sold ' : 'received ') + (!to ? 'from ' + formatDMY(from) : !from ? 'up to ' + formatDMY(to) : formatDMY(from) + ' – ' + formatDMY(to)); };
let gridDatesSet = () => {};   // (from, to): fills both boxes and filters; no dates clears them
const MONTH_FULL = ['january','february','march','april','may','june','july','august','september','october','november','december'];
function formatDMY(d){
  return String(d.getDate()).padStart(2, '0') + '-' + MONTHS[d.getMonth()] + '-' + String(d.getFullYear()).slice(-2);
}
function dateToISO(d){
  return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
}
// -> { empty:true } | { date:Date } | { error:true }
function parseDMY(raw){
  const t = String(raw || '').trim();
  if(!t) return { empty: true };
  const m = t.match(/^(\d{1,2})[-\/. ]+([A-Za-z]{3,9})[-\/. ]+(\d{2}|\d{4})$/);
  if(!m) return { error: true };
  const word = m[2].toLowerCase();
  const mon = MONTH_FULL.findIndex(n => n.slice(0, 3) === word.slice(0, 3) && n.startsWith(word));
  if(mon < 0) return { error: true };
  const day = +m[1];
  const yr = m[3].length === 2 ? 2000 + +m[3] : +m[3];
  const d = new Date(yr, mon, day);
  if(d.getFullYear() !== yr || d.getMonth() !== mon || d.getDate() !== day) return { error: true };   // e.g. 31-Feb
  return { date: d };
}
(function setupDateRange(){
  const fields = {
    from: { text: document.getElementById('dateFrom'), btn: document.getElementById('dateFromBtn'), native: document.getElementById('dateFromNative'), box: document.getElementById('dateFromField'), name: 'From' },
    to:   { text: document.getElementById('dateTo'),   btn: document.getElementById('dateToBtn'),   native: document.getElementById('dateToNative'),   box: document.getElementById('dateToField'),   name: 'To' },
  };
  if(!fields.from.text || !fields.to.text) return;
  const tipDefault = { from: fields.from.box.title, to: fields.to.box.title };

  function refresh(){
    const f = gridDateRange.from, t = gridDateRange.to;
    const backwards = f && t && f > t;
    ['from', 'to'].forEach(k => {
      const fld = fields[k], val = gridDateRange[k];
      const bad = fld.box.dataset.bad === '1' || backwards;
      fld.box.classList.toggle('invalid', !!bad);
      fld.box.classList.toggle('dsf-active', !!val && !bad);
      fld.box.title = fld.box.dataset.bad === '1' ? 'Not a valid date. Use DD-MMM-YY, for example 05-Mar-26.'
        : backwards ? 'The From date is after the To date.' : tipDefault[k];
      fld.native.value = val ? dateToISO(val) : '';
    });
    // the calendar itself only offers dates that make a sensible range
    fields.from.native.max = t ? dateToISO(t) : '';
    fields.to.native.min = f ? dateToISO(f) : '';
  }
  function announce(){
    document.dispatchEvent(new CustomEvent('gridDateRangeChange', { detail: { from: gridDateRange.from, to: gridDateRange.to } }));
  }
  function commit(k, result){
    const fld = fields[k];
    fld.box.dataset.bad = result.error ? '1' : '0';
    gridDateRange[k] = result.date || null;
    fld.text.value = result.date ? formatDMY(result.date) : (result.error ? fld.text.value : '');
    refresh();
    announce();
  }
  ['from', 'to'].forEach(k => {
    const fld = fields[k];
    const fromText = () => { const r = parseDMY(fld.text.value); if(String(fld.text.value).trim() || gridDateRange[k]) commit(k, r); };
    fld.text.addEventListener('blur', fromText);
    fld.text.addEventListener('keydown', e => { if(e.key === 'Enter'){ e.preventDefault(); fromText(); } });
    fld.text.addEventListener('input', () => { fld.box.dataset.bad = '0'; fld.box.classList.remove('invalid'); });
    liveTyping(fld.text, fromText, dateTyped);
    fld.btn.addEventListener('click', () => {
      refresh();
      try { fld.native.showPicker(); }
      catch(e){ try { fld.native.focus(); fld.native.click(); } catch(e2){} }
    });
    fld.native.addEventListener('change', () => {
      const v = fld.native.value;
      if(!v){ commit(k, { empty: true }); return; }
      const [y, mo, d] = v.split('-').map(Number);
      commit(k, { date: new Date(y, mo - 1, d) });
    });
  });
  gridDatesSet = (from, to) => {
    Object.assign(gridDateRange, { from: from || null, to: to || null });
    ['from', 'to'].forEach(k => { fields[k].box.dataset.bad = '0'; fields[k].text.value = gridDateRange[k] ? formatDMY(gridDateRange[k]) : ''; });
    refresh();
    announce();
  };
  refresh();
})();

// Match on LRCV (default) or Sales -- picked before or after the dates are typed.
(function(){
  const sel = document.getElementById('dateRangeModeSelect');
  if(!sel) return;
  sel.addEventListener('change', () => {
    gridDateRangeMode = sel.value;
    if(gridDatesOn()){ renderFilterChips(); renderGrid(); }
  });
})();

/* Date-range report -- opened by its button beside the dates once both are
   set. The table's own rows (every filter and the dates). Sold and Received are recalculated for the picked range rather
   than showing the stats-window figures used elsewhere. */
function escHtml(s){
  return String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}
// After a full re-render replaces a text field with a new DOM node (e.g. a
// vendor-code field resolving live, mid-keystroke -- see the three "Vendor
// code" fields' own 'input' listeners), the browser drops focus to <body>.
// Re-focusing the field by id and restoring roughly where the caret was
// keeps typing from feeling like it got interrupted.
function refocusCaret(id, pos){
  const el = document.getElementById(id);
  if(!el) return;
  allFilterQuiet = true; el.focus(); allFilterQuiet = false;   // a refocus, not a fresh click -- keep the value (dashboard.js)
  try { el.setSelectionRange(pos, pos); } catch(e){}
}
/* Typed filter boxes apply by themselves shortly after the last key, like every ticked filter (21-Dec-2026);
   Enter and leaving the box still work. ok(text) false = half typed, wait. A redraw replaces the box, so the
   cursor goes to the end of its new copy (same id, or the selector in `again`). */
function liveTyping(el, commit, ok, again){
  let t;
  el.addEventListener('input', () => {
    clearTimeout(t);
    t = setTimeout(() => {
      if(document.activeElement !== el || (ok && !ok(el.value))) return;
      commit();
      const n = el.isConnected ? null : document.querySelector(again || '#' + el.id);
      if(!n) return;
      n.focus({ preventScroll: true });
      const v = n.value; n.value = ''; n.value = v;
    }, 450);
  });
}
// A whole date, or an emptied box. "05-Mar-20" waits: it is usually 2026 on its way.
function dateTyped(v){ return !v.trim() || (!!parseDMY(v).date && !/\D20$/.test(v.trim())); }
// Every {year, m} the range spans, oldest first -- month-level, so a range
// that starts/ends mid-month still includes that whole month.
function monthsBetween(from, to){
  const out = [];
  let y = from.getFullYear(), m = from.getMonth();
  const endY = to.getFullYear(), endM = to.getMonth();
  while(y < endY || (y === endY && m <= endM)){
    out.push({ year: y, m });
    if(++m > 11){ m = 0; y++; }
  }
  return out;
}
function rangeSum(item, months, field){   // field: 'sales' or 'stock' (stock = GRN received)
  return months.reduce((a, w) => { const yr = item.years[String(w.year)]; return a + (yr ? (yr[field][w.m] || 0) : 0); }, 0);
}
// Lrcv Date is ingested as "DD-MM-YYYY"; local midnight, same shape as gridDateRange.
function parseLrcvDate(v){
  const m = v ? String(v).match(/^(\d{2})-(\d{2})-(\d{4})$/) : null;
  return m ? new Date(+m[3], +m[2] - 1, +m[1]) : null;
}
// 'lrcv' (default): day-precise match against the item's own Lrcv Date.
// 'sales': the item sold anything in any month the range touches -- sales
// data is monthly, not day-precise, so a range landing mid-month still
// counts that whole month, same as monthsBetween()/rangeSum() do everywhere
// else in this popup.
let gridDateRangeMode = 'lrcv';
function dateRangeMatch(item){
  const { from, to } = gridDateRange;   // either may be open
  if(gridDateRangeMode === 'sales'){
    return rangeSum(item, monthsBetween(from || new Date(2024, 0, 1), to || new Date()), 'sales') > 0;   // the sales history starts in Jan 2024
  }
  const d = parseLrcvDate(item['Lrcv Date']);
  return !!d && (!from || d >= from) && (!to || d <= to);
}

/* The popup's filters (15-Dec-2026): the shared bar (dashScopeBar, dashboard.js) with the same 7 fields,
   now tick boxes in hierarchy order, each list narrowed by the others; its own state, apart from the
   dashboard's. dashItemInScope() reads it. */
let drScope = {};
const DR_SLOT = { get: () => drScope, set: s => { drScope = s; }, getAmb: () => null, setAmb: () => {} };
function renderDrScopeBar(){
  const wrap = document.getElementById('drScopeBar');
  if(!wrap) return;
  wrap.innerHTML = dashScopeBar(drScope, null, { headless: true, multi: true, listPrefix: 'dr', only: ['cat', 'dept', 'group', 'puda', 'plan', 'vendor', 'range'] });
  // the tick-box panel rerenders on its outside click, which may be the one that closed the popup
  dashWireScopeBar(wrap, () => { if(document.getElementById('dateRangeModal').hidden) return; renderDrScopeBar(); buildDateRangeTable(); }, DR_SLOT);
}

// All Products' own Classification group (COLUMN_LAYOUT, key:'class'),
// reused here with the same field set and the same collapsed-by-default
// behaviour (collapsedGroups' initial Set also has 'class' in it there).
const DR_CLASS_COLS = [
  { key: 'catgCode', field: 'Catg Code', label: 'Catg Code' },
  { key: 'category', field: 'Category', label: 'Category' },
  { key: 'deptCode', field: 'Department Code', label: 'Dept Code' },
  { key: 'deptDesc', field: 'Department Desc', label: 'Dept Desc' },
  { key: 'grpCode', field: 'Group Code', label: 'Grp Code' },
  { key: 'grpDesc', field: 'Group Desc', label: 'Grp Desc' },
  { key: 'subGrpCode', field: 'Sub Group Code', label: 'SubGrp Code' },
  { key: 'subGrpDesc', field: 'Sub Group Desc', label: 'SubGrp Desc' },
];
let drClassCollapsed = true;

// Sort state for the popup's table -- multi-column, same model as the main
// grid's gridSort: clicking a header ADDS it (doesn't replace), so you can
// sort by Plan then Vendor all at once, primary first. Persists across
// closes and reopens with a new date range, until Clear sort or you cycle
// every column back off one at a time.
let dateRangeSort = [];   // [{ key, dir: 'desc' | 'asc' }, ...] -- index 0 is primary
// Value to sort each row by, for a given column key. Strings compare
// case-insensitively; STK Age by its bucket order (same as the main grid);
// Trend by the raw (uncapped) ratio, with "no data" (null) always last
// regardless of direction, same treatment the main grid gives blanks.
function dateRangeSortValue(row, key){
  // Plain string, not numeric -- item codes are a mix of pure numbers
  // ("101454") and letter-prefixed ones ("P10080"); sorting some rows as
  // Number and others as String mid-sort is a real bug (inconsistent JS
  // coercion), so this matches Vendor/PUDA Code below and sorts as text.
  if(key === 'code') return String(row.it['Item Code'] || '').toLowerCase();
  if(key === 'desc') return String(row.it['Description'] || '').toLowerCase();
  if(key === 'vendor') return String(row.it['Vendor Code'] || '').toLowerCase();
  if(key === 'range') return String(row.it['Range Name'] || '').toLowerCase();
  const classCol = DR_CLASS_COLS.find(c => c.key === key);
  if(classCol) return String(row.it[classCol.field] || '').toLowerCase();
  if(key === 'pudaCode') return String(row.it['PUDA Code'] || '').toLowerCase();
  if(key === 'pudaDesc') return String(row.it['PUDA Desc'] || '').toLowerCase();
  if(key === 'plan') return PLAN_CODE_RANK[String(row.it['Current Plan Code'] || '').trim().toUpperCase()] ?? 0;
  if(key === 'soh') return sohValue(row.it);
  if(key === 'wh') return whSohValue(row.it);
  if(key === 'sr') return srQtyValue(row.it);
  if(key === 'po') return Number(row.it['PO-Qty']) || 0;
  if(key === 'sold') return row.s3;
  if(key === 'lrcv') return parseLrcvDate(row.it['Lrcv Date']);
  if(key === 'received') return row.r3;
  if(key === 'age') return row.age.sno;
  if(key === 'trend') return row.pct;
  const m = /^sold_(\d+)$/.exec(key);
  if(m) return row.monthSales[+m[1]];
  return 0;
}
function dateRangeSortRows(rows){
  if(!dateRangeSort.length) return rows;
  const sorted = rows.slice().sort((a, b) => {
    for(const { key, dir } of dateRangeSort){          // primary -> secondary -> ...
      const va = dateRangeSortValue(a, key), vb = dateRangeSortValue(b, key);
      const blankA = va == null, blankB = vb == null;
      if(blankA || blankB){
        if(blankA !== blankB) return blankA ? 1 : -1;   // blanks always last, on this column
        continue;                                       // both blank here -- tied on this column, try the next
      }
      if(va === vb) continue;
      const cmp = va < vb ? -1 : 1;
      return dir === 'asc' ? cmp : -cmp;
    }
    return 0;                                           // Array#sort is stable -- ties keep their relative order
  });
  return sorted;
}
function buildDateRangeTable(){
  const from = gridDateRange.from, to = gridDateRange.to;
  const months = monthsBetween(from, to);
  const items = getFilteredItems().filter(it => dashItemInScope(it, drScope));   // the table's own rows

  const modeLabel = gridDateRangeMode === 'sales' ? 'matched on sales' : 'matched on LRCV date';
  document.getElementById('drSub').textContent =
    formatDMY(from) + ' – ' + formatDMY(to) + '  ·  ' + modeLabel +
    '  ·  ' + items.length + (items.length === 1 ? ' item' : ' items');

  const body = document.getElementById('drBody');
  const clearSortBtn = document.getElementById('drClearSort');
  if(clearSortBtn) clearSortBtn.hidden = dateRangeSort.length === 0;
  if(!items.length){
    body.innerHTML = '<p class="dr-empty">No items ' + modeLabel + ' in this range.</p>';
    return;
  }

  // Everything a row needs, computed once -- reused for both sorting and
  // rendering rather than recomputed twice.
  let rows = items.map(it => {
    const s3 = rangeSum(it, months, 'sales'), r3 = rangeSum(it, months, 'stock');
    return {
      it, s3, r3,
      age: stkAgeFor(it),
      pct: sellThroughPct(s3, sohValue(it)),
      monthSales: months.map(w => { const yr = it.years[String(w.year)]; return yr ? (yr.sales[w.m] || 0) : 0; }),
    };
  });
  rows = dateRangeSortRows(rows);

  const monthLabel = w => MONTHS[w.m] + "'" + String(w.year).slice(-2);
  const sortInd = key => {
    const idx = dateRangeSort.findIndex(s => s.key === key);
    if(idx === -1) return '';
    const arrow = dateRangeSort[idx].dir === 'asc' ? '▲' : '▼';
    return ' <span class="dr-sort-ind">' + (dateRangeSort.length > 1 ? arrow + (idx + 1) : arrow) + '</span>';
  };
  // Same highlight colours as their All Products counterparts (plan-cell,
  // soh-cell, whsoh-cell, srqty-cell, grp-soldby -- see css/styles.css) so a
  // column reads the same in both places (PO Qty included). Sold/Received
  // (range totals), Age and Trend aren't coloured in All Products either
  // (YTD Sold/Total Received Qty/STK Age are plain there), so they stay
  // plain here too.
  // Classification (All Products' own COLUMN_LAYOUT 'class' group) is the
  // one collapsible group here, collapsed by default -- same idea as that
  // grid's own group bar/collapsed strip, just within this table's single
  // existing header row rather than rebuilding its two-row system wholesale.
  // Expanding it needs a real second header row for the 8 field names, so
  // every OTHER header gets rowspan="2" only while that row exists.
  const twoRow = !drClassCollapsed;
  const sh = (key, html, title, cls) => '<th class="dr-sort' + (cls ? ' ' + cls : '') + '" data-sort-key="' + key + '"' + (title ? ' title="' + title + '"' : '') + (twoRow ? ' rowspan="2"' : '') + '>' + html + sortInd(key) + '</th>';
  const monthHead = (w, kind, key, cls) => sh(key, monthLabel(w).replace("'", "<br>'") + '<br>' + kind, monthLabel(w) + ' ' + kind, cls);
  const classHeader = drClassCollapsed
    ? '<th class="dr-class-toggle" rowspan="2" title="Click to expand: Classification"><span class="chev">+</span>Class</th>'
    : '<th class="dr-class-toggle" colspan="' + DR_CLASS_COLS.length + '" title="Click to collapse this section"><span class="chev">−</span>Classification</th>';
  const classFieldHeaders = twoRow
    ? '<tr>' + DR_CLASS_COLS.map(c => '<th class="dr-sort dr-class-field" data-sort-key="' + c.key + '">' + c.label + sortInd(c.key) + '</th>').join('') + '</tr>'
    : '';
  const cols =
    '<th class="branch-sno"' + (twoRow ? ' rowspan="2"' : '') + '>S.No</th>' + sh('code', 'Item Code') + '<th class="c"' + (twoRow ? ' rowspan="2"' : '') + '>Photo</th>' + sh('desc', 'Description') +
    sh('vendor', 'Vendor', 'Vendor Code') + sh('range', 'Range', 'Range Name') +
    classHeader +
    sh('pudaCode', 'PUDA Code') + sh('pudaDesc', 'PUDA Desc') + sh('plan', 'CPC', null, 'dr-plan') +
    sh('soh', 'SOH', null, 'dr-soh') + sh('wh', 'WH', 'WH SOH', 'dr-wh') + sh('sr', 'SR', 'SR Qty', 'dr-sr') + sh('po', 'PO', 'PO Qty', 'dr-po') +
    sh('sold', 'Sold', 'Sold, this range', 'dr-main3 dr-main3-l') + sh('lrcv', 'LRCV', 'Lrcv Date', 'dr-main3') + sh('received', 'Rcvd', 'Received (GRN), this range', 'dr-main3 dr-main3-r') +
    sh('age', 'Age', 'STK Age') + sh('trend', 'Trend', 'Trend, this range') +
    months.map((w, i) => monthHead(w, 'Sold', 'sold_' + i, 'dr-soldmonth')).join('');

  const rowsHtml = rows.map((row, i) => {
    const { it, s3, r3, age } = row;
    const sohNow = sohValue(it);
    const trendTitle = 'SOH ' + sohNow.toLocaleString('en-US', NUM0) + '  ·  Sold ' + s3.toLocaleString('en-US', NUM0) + ' over this range';
    // The Sold/LRCV/Rcvd box's bottom edge only belongs on the actual last
    // row -- a border on every row would just be a rule under each one.
    const last = i === rows.length - 1 ? ' dr-main3-bottom' : '';
    const classCells = drClassCollapsed
      ? '<td class="collapsed-cell"></td>'
      : DR_CLASS_COLS.map(c => '<td>' + escHtml(it[c.field]) + '</td>').join('');
    return '<tr>' +
      '<td class="branch-sno">' + (i + 1) + '</td>' +
      '<td>' + escHtml(it['Item Code']) + '</td>' +
      '<td class="c">' + itemThumb(it['Item Code']) + '</td>' +   // picture, hover / click to enlarge (user, 15-Dec-2026)
      '<td class="l">' + escHtml(it['Description']) + '</td>' +
      '<td>' + escHtml(it['Vendor Code']) + '</td>' +
      '<td>' + escHtml(it['Range Name']) + '</td>' +
      classCells +
      '<td>' + escHtml(it['PUDA Code']) + '</td>' +
      '<td class="l">' + escHtml(it['PUDA Desc']) + '</td>' +
      '<td class="dr-plan">' + escHtml(it['Current Plan Code']) + '</td>' +
      '<td class="dr-soh">' + fmtInt(sohValue(it)) + '</td>' +
      '<td class="dr-wh">' + fmtInt(whSohValue(it)) + '</td>' +
      '<td class="dr-sr">' + fmtInt(srQtyValue(it)) + '</td>' +
      '<td class="dr-po">' + fmtInt(it['PO-Qty']) + '</td>' +
      '<td class="dr-main3 dr-main3-l' + last + '">' + fmtInt(s3) + '</td>' +
      '<td class="dr-main3' + last + lrcvCls(it) + '"' + lrcvTitle(it) + '>' + fmtLrcvDate(it['Lrcv Date']) + '</td>' +
      '<td class="dr-main3 dr-main3-r' + last + '">' + fmtInt(r3) + '</td>' +
      '<td>' + escHtml(age.label) + '</td>' +
      '<td>' + miniVBar(sohNow, s3, trendTitle, 'No stock or sales activity over this range') + '</td>' +
      row.monthSales.map(v => '<td class="dr-soldmonth">' + (v === 0 ? '—' : fmtInt(v)) + '</td>').join('') +
      '</tr>';
  }).join('');

  body.innerHTML = '<table class="matrix dr-table"><thead><tr>' + cols + '</tr>' + classFieldHeaders + '</thead><tbody>' + rowsHtml + '</tbody></table>';
  body.querySelectorAll('th.dr-sort').forEach(th => th.addEventListener('click', () => {
    const key = th.dataset.sortKey;
    const idx = dateRangeSort.findIndex(s => s.key === key);
    if(idx === -1) dateRangeSort.push({ key, dir: 'desc' });                    // not sorted yet -> add as the newest column
    else if(dateRangeSort[idx].dir === 'desc') dateRangeSort[idx] = { key, dir: 'asc' };
    else dateRangeSort.splice(idx, 1);                                         // third click -> drop this column only
    buildDateRangeTable();
  }));
  const classToggle = body.querySelector('th.dr-class-toggle');
  if(classToggle) classToggle.addEventListener('click', () => {
    drClassCollapsed = !drClassCollapsed;
    buildDateRangeTable();
  });
}

let dateRangeModalReturn = null;
function openDateRangeModal(){
  const modal = document.getElementById('dateRangeModal');
  if(!modal) return;
  document.getElementById('drTitle').textContent = 'Items — ' + formatDMY(gridDateRange.from) + ' to ' + formatDMY(gridDateRange.to);
  renderDrScopeBar();
  buildDateRangeTable();
  modal.hidden = false;
  modal.setAttribute('aria-hidden', 'false');
  document.body.style.overflow = 'hidden';
  dateRangeModalReturn = document.activeElement;
  document.getElementById('drClose').focus();
}
function closeDateRangeModal(){
  const modal = document.getElementById('dateRangeModal');
  if(!modal || modal.hidden) return;
  modal.hidden = true;
  modal.setAttribute('aria-hidden', 'true');
  document.body.style.overflow = '';
  if(dateRangeModalReturn && dateRangeModalReturn.focus) dateRangeModalReturn.focus();
}
(function(){
  const modal = document.getElementById('dateRangeModal');
  if(!modal) return;
  modal.querySelectorAll('[data-dr-close]').forEach(el => el.addEventListener('click', closeDateRangeModal));
  document.getElementById('drClearSort').addEventListener('click', () => { dateRangeSort = []; buildDateRangeTable(); });
  document.addEventListener('keydown', e => { if(e.key === 'Escape') closeDateRangeModal(); });
  const report = document.getElementById('dateReportBtn');
  report.addEventListener('click', openDateRangeModal);
  document.addEventListener('gridDateRangeChange', () => {
    report.hidden = !(gridDatesOn() && gridDateRange.from && gridDateRange.to);
    renderFilterChips();
    renderGrid();
  });
})();

/* ============================================================
   PRODUCT REVIEW (#review, user 15-Dec-2026)
   ------------------------------------------------------------
   The date-range report as its own sheet: items matched on their Lrcv Date
   or on any sales in From-To, the same filter bar, its own columns.
     Sold Qty    units sold in the months From-To touches (sales are monthly)
     Margin %    (Net Sales - COGS) / Net Sales over those months, same as
                 the Sales Dashboard; blank without costed sales
     Recovery %  recoveryPct(): Sold since Lrcv / Lrcv Qty, 0% when SOH >= Lrcv Qty
   ============================================================ */
// The Collapse / Expand button of a filter bar, and what is picked while it's folded (Product Review, Trip Requirement)
const foldBtn = (id, folded) => '<button type="button" class="dash-btn ghost" id="' + id + '" aria-expanded="' + !folded + '">' + (folded ? 'Expand &#9662;' : 'Collapse &#9652;') + '</button>';
const foldReset = scope => dashScopeIsSet(scope) ? '<button type="button" class="dash-btn ghost filters-active-btn" id="dashReset">Clear all</button>' : '';
const foldedTags = scope => dashScopeIsSet(scope) ? '<div class="pr-sel">' + dashScopeChips(scope, DASH_CHIP_LABELS, true) + foldReset(scope) + '</div>' : '';
let prCollapsed = null;   // null: folded on a phone, open elsewhere
let prMode = 'lrcv';
let prFrom = null, prTo = null;                         // 'YYYY-MM-DD' (the date inputs' own format)
let prSort = { key: 'sold', dir: 'desc' };
// Column filters, All Products' ▾ popup (user, 15-Dec-2026): field -> { col, keep: Set of shown texts }; prBase = the rows before them
const prColFilters = new Map();
let prBase = [];
// the oldest 6 of the 13 Sold by Month columns start folded, as All Products' Sold by Month — Older (user, 15-Dec-2026)
let prOldOpen = false;
const prColShown = k => prOldOpen || !/^m[0-5]$/.test(k);
// The Show me bar of SIM PIM / Option Count (dashScopeBar, dashboard.js): Display Filter, Vendor box,
// Category > Department > Group > Sub Group > PUDA > CPC, tick-box lists (user, 15-Dec-2026)
let prScope = null, prAmb = null, prRows = [];   // prRows: the table as last shown, for the Excel export
const PR_SLOT = { get: () => prScope, set: s => { prScope = s; }, getAmb: () => prAmb, setAmb: a => { prAmb = a; } };
const prIso = d => d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
const prDate = s => { const [y, m, d] = s.split('-').map(Number); return new Date(y, m - 1, d); };
// [net sales, COGS] over the given months (SALES_VALUES month 0 = Jan 2024)
function prNetCogs(code, months){
  const idx = new Set(months.map(w => (w.year - 2024) * 12 + w.m));
  let net = 0, cogs = 0;
  (SALES_VALUES[code] || []).forEach(r => { if(idx.has(r[0])){ net += r[6]; cogs += r[4]; } });
  return [net, cogs];
}
const prMargin = (net, cogs) => net > 0 && cogs > 0 ? (net - cogs) / net * 100 : null;
// the column as the filter popup sees it (CPC keeps All Products' field name, so its sort reads K first / R first)
const prColOf = key => ({ key, field: key === 'cpc' ? 'Current Plan Code' : 'pr.' + key });
const PR_COLS = [   // key, header, class, sort value
  ['vendor', 'Vendor Code', 'l', r => String(r.it['Vendor Code'] || '').toLowerCase()],
  ['pic', 'Picture', 'c', null],
  ['range', 'Range', 'l', r => String(r.it['Range Name'] || '').toLowerCase()],
  ['code', 'Item Code', 'l', r => String(r.it['Item Code'] || '').toLowerCase()],
  ['desc', 'Description', 'l', r => String(r.it['Description'] || '').toLowerCase()],
  ['cpc', 'CPC', 'c', r => PLAN_CODE_RANK[String(r.it['Current Plan Code'] || '').trim().toUpperCase()] ?? 0],   // user, 15-Dec-2026
  ['sold', 'Sold Qty', 'pr-sold', r => r.sold],
  ['mrg', 'Margin %', '', r => r.mrg],
  ['soh', 'SOH', 'dr-soh', r => r.soh],
  ['po', 'PO Qty', 'trip-po', r => r.po],
  ['lrcv', 'LRCV Date', 'trip-po', r => parseLrcvDate(r.it['Lrcv Date'])],
  ['lrcvqty', 'LRCV Qty', 'trip-po', r => r.lrcvQty],
  ['rec', 'Recovery %', '', r => r.rec],
  // Sold by Month, the 13-month strip at the end of All Products, newest first (user, 15-Dec-2026)
  ...MONTH_WINDOW.map((w, i) => ['m' + i, monthColLabel(w), 'pr-mon', r => r.mon[i]]).reverse(),
];
// a cell's text as the table shows it -- what the column filters list and match
function prCellText(r, col){
  const it = r.it, k = col.key;
  if(k === 'vendor') return it['Vendor Code'] || '—';
  if(k === 'range') return it['Range Name'] || '—';
  if(k === 'code') return it['Item Code'] || '—';
  if(k === 'desc') return it['Description'] || '—';
  if(k === 'cpc') return it['Current Plan Code'] || '—';
  if(k === 'mrg') return r.mrg == null ? '—' : r.mrg.toFixed(1) + '%';
  if(k === 'lrcv') return fmtLrcvDate(it['Lrcv Date']);
  if(k === 'rec') return r.rec == null ? '—' : sellThroughText(r.rec);
  if(k[0] === 'm' && k !== 'mrg') return r.mon[+k.slice(1)] ? fmtInt(r.mon[+k.slice(1)]) : '—';
  return fmtInt({ sold: r.sold, soh: r.soh, po: r.po, lrcvqty: r.lrcvQty }[k]);
}
// What the table shows, in one line (user, 15-Dec-2026): mode, dates, Display Filter, every picked filter and column filter
function prSelectionParts(){
  const parts = [['Match on', prMode === 'sales' ? 'Sold' : 'LRCV'], ['Dates', formatDMY(prDate(prFrom)) + ' – ' + formatDMY(prDate(prTo))]];
  if(prScope.grp) parts.push(['Display Filter', CAT_GROUP_LABEL[prScope.grp] || prScope.grp]);
  DASH_CHIP_LABELS.forEach(([k, l]) => { const v = [].concat(prScope[k] || []).filter(Boolean); if(v.length) parts.push([l, v.join(', ')]); });
  prColFilters.forEach(cf => { const h = (PR_COLS.find(c => c[0] === cf.col.key) || [])[1] || cf.col.key, v = cf.range ? [colfText(cf)] : [...cf.keep].map(x => x === '—' ? '(Blanks)' : x);
    parts.push([h + ' (column)', v.slice(0, 6).join(', ') + (v.length > 6 ? ' +' + (v.length - 6) + ' more' : '')]); });
  return parts;
}
const prColPass = r => [...prColFilters.values()].every(cf => colfHas(cf, prCellText(r, cf.col)));
const PR_COLF = { filters: prColFilters, rows: () => prBase.filter(prColPass), text: prCellText, done: () => buildProductReview(),
  sort: (col, dir) => { prSort = { key: col.key, dir }; buildProductReview(); } };
function buildProductReview(){
  const body = document.getElementById('prBody');
  if(!body) return;
  if(!prFrom || !prTo || prFrom > prTo){
    document.getElementById('prSel').innerHTML = '';
    body.innerHTML = '<p class="dr-empty">Pick a From and To date' + (prFrom && prTo ? ' — From has to come before To.' : '.') + '</p>';
    return;
  }
  const from = prDate(prFrom), to = prDate(prTo), months = monthsBetween(from, to);
  let rows = ITEMS.filter(it => dashItemInScope(it, prScope)).map(it => {
    const sold = rangeSum(it, months, 'sales');
    if(prMode === 'sales' ? !(sold > 0) : !(d => d && d >= from && d <= to)(parseLrcvDate(it['Lrcv Date']))) return null;
    const soh = sohValue(it), lrcvQty = Number(it['Lrcv Qty']) || 0, since = tripSoldSinceReceipt(it);
    const [net, cogs] = prNetCogs(it['Item Code'], months);
    const mon = MONTH_WINDOW.map((w, i) => Number(cellValueForItem(it, '__sold_' + i)) || 0);
    return { it, sold, mon, soh, lrcvQty, since, net, cogs, po: Number(it['PO-Qty']) || 0, mrg: prMargin(net, cogs), rec: recoveryPct(since, soh, lrcvQty) };
  }).filter(Boolean);
  prBase = rows;
  rows = rows.filter(prColPass);
  const sel = document.getElementById('prSel');
  if(sel){   // mode and dates, then a removable tag per filter
    const P = prSelectionParts(), cols = P.slice(P.length - prColFilters.size), keys = [...prColFilters.keys()];
    // folded: the mode and dates too, which otherwise show in the filters just above
    sel.innerHTML = (prCollapsed ? P.slice(0, 2).map(([k, v]) => '<span class="pr-fact"><i>' + escHtml(k) + '</i> ' + escHtml(v) + '</span>').join('') : '') +
      dashScopeChips(prScope, DASH_CHIP_LABELS, true) + cols.map(([k, v], i) => dashChip('data-col="' + escHtml(keys[i]) + '"', escHtml(k), v)).join('') + (prCollapsed ? foldReset(prScope) : '');
    dashWireChips(sel, renderProductReview, PR_SLOT);
    sel.querySelectorAll('.chip[data-col]').forEach(c => c.addEventListener('click', () => { prColFilters.delete(c.dataset.col); buildProductReview(); }));
  }
  const clr = document.getElementById('prColClear');
  if(clr){ clr.style.display = prColFilters.size ? '' : 'none'; clr.textContent = 'Clear column filters (' + prColFilters.size + ')'; }

  const col = PR_COLS.find(c => c[0] === prSort.key);
  rows.sort((a, b) => {
    const va = col[3](a), vb = col[3](b);
    if(va == null || vb == null) return va == null ? (vb == null ? 0 : 1) : -1;   // blanks last
    return (va < vb ? -1 : va > vb ? 1 : 0) * (prSort.dir === 'asc' ? 1 : -1);
  });

  prRows = rows;
  if(!rows.length){ body.innerHTML = '<p class="dr-empty">No items ' + (prMode === 'sales' ? 'sold' : 'received') + ' in this range' + (dashScopeIsSet(prScope) || prColFilters.size ? ' with these filters' : '') + '.</p>'; return; }

  const lastMon = prOldOpen ? 'm0' : 'm6';
  const head = PR_COLS.filter(c => prColShown(c[0])).map(([k, label, cls, sv]) => '<th class="' + cls + (sv ? ' dr-sort' : '') + '"' + (sv ? ' data-k="' + k + '"' : '') + '>' + label +
    (prSort.key === k ? ' <span class="dr-sort-ind">' + (prSort.dir === 'asc' ? '▲' : '▼') + '</span>' : '') +
    (sv ? '<span class="colf-btn' + (prColFilters.has(prColOf(k).field) ? ' on' : '') + '" data-k="' + k + '" title="Filter this column"><svg viewBox="0 0 16 16" aria-hidden="true"><path d="M1.5 2h13l-5 6.2V14l-3-1.6V8.2z" fill="currentColor"/></svg></span>' : '') +
    (k === lastMon ? '<button type="button" class="pr-mon-tog" title="' + (prOldOpen ? 'Hide the 6 older months' : 'Show the 6 older months') + '">' + (prOldOpen ? '‹ Hide 6' : '+6 older ›') + '</button>' : '') + '</th>').join('');
  const html = lazyRows(rows.map(r => {
    const it = r.it, code = it['Item Code'];
    const recTitle = r.rec == null ? 'No Lrcv Date or Lrcv Qty on record'
      : r.soh >= r.lrcvQty ? 'SOH ' + fmtInt(r.soh) + ' ≥ Lrcv Qty ' + fmtInt(r.lrcvQty) + ', so 0%'
      : 'Sold ' + fmtInt(r.since) + ' since last received ÷ Lrcv Qty ' + fmtInt(r.lrcvQty);
    return '<tr>' +
      '<td class="l">' + escHtml(it['Vendor Code']) + '</td>' +
      '<td class="c">' + itemThumb(code) + '</td>' +
      '<td class="l">' + escHtml(it['Range Name']) + '</td>' +
      '<td class="l"><a class="pr-code" href="#item=' + encodeURIComponent(code) + '">' + escHtml(code) + '</a></td>' +
      '<td class="l">' + escHtml(it['Description']) + '</td>' +
      '<td class="c">' + escHtml(it['Current Plan Code']) + '</td>' +
      '<td class="pr-sold">' + fmtInt(r.sold) + '</td>' +
      '<td class="' + (r.mrg != null && r.mrg < 0 ? 'pr-neg' : '') + '">' + (r.mrg == null ? '—' : r.mrg.toFixed(1) + '%') + '</td>' +
      '<td class="dr-soh">' + fmtInt(r.soh) + '</td>' +
      '<td class="trip-po">' + fmtInt(r.po) + '</td>' +
      '<td class="trip-po' + lrcvCls(it) + '"' + lrcvTitle(it) + '>' + fmtLrcvDate(it['Lrcv Date']) + '</td>' +
      '<td class="trip-po">' + fmtInt(r.lrcvQty) + '</td>' +
      '<td>' + pctBar(r.rec, recTitle, recTitle) + '</td>' +
      r.mon.map(v => '<td class="pr-mon' + (v ? '' : ' zero') + '">' + (v ? fmtInt(v) : '—') + '</td>').reverse().slice(0, prOldOpen ? 13 : 7).join('') +
      '</tr>';
  }));
  body.innerHTML = '<table class="matrix dr-table"><thead><tr>' + head + '</tr></thead><tbody>' + html + '</tbody></table>';
  lazyWire(body);
  body.querySelectorAll('th .colf-btn').forEach(b => {
    b.addEventListener('mousedown', e => e.stopPropagation());
    b.addEventListener('click', e => { e.stopPropagation(); const col = prColOf(b.dataset.k), had = document.querySelector('.colf-pop[data-f="' + CSS.escape(col.field) + '"]'); closeColFilter(); if(!had) openColFilter(b, col, true, PR_COLF); });
  });
  const tog = body.querySelector('.pr-mon-tog');
  if(tog){ tog.addEventListener('mousedown', e => e.stopPropagation()); tog.addEventListener('click', e => { e.stopPropagation(); prOldOpen = !prOldOpen; buildProductReview(); }); }
  body.querySelectorAll('th.dr-sort').forEach(th => th.addEventListener('click', () => {
    const k = th.dataset.k;
    prSort = prSort.key === k ? { key: k, dir: prSort.dir === 'desc' ? 'asc' : 'desc' } : { key: k, dir: 'desc' };
    buildProductReview();
  }));
}
function prExport(){
  if(!prRows.length) return alert('Nothing to export: no items in this range.');
  const picked = prSelectionParts().map(([k, v]) => k + ': ' + v).join('   ·   ');
  downloadXlsx('Product Review.xlsx', 'Product Review', { title: 'Product Review',
    subtitle: 'PRODUCT REVIEW   ·   ' + picked + '   ·   ' + fmtInt(prRows.length) + ' items   ·   ' + dashAsOfText(),
    header: ['Vendor Code', 'Range', 'Item Code', 'Description', 'CPC', 'Sold Qty', 'Margin %', 'SOH', 'PO Qty', 'LRCV Date', 'LRCV Qty', 'Recovery %', ...MONTH_WINDOW.map(w => 'Sold ' + monthColLabel(w)).reverse()],
    rows: prRows.map(r => [r.it['Vendor Code'], r.it['Range Name'], r.it['Item Code'], r.it['Description'], r.it['Current Plan Code'] || '', r.sold, r.mrg == null ? null : Math.round(r.mrg * 10) / 10,
      r.soh, r.po, r.it['Lrcv Date'] ? fmtLrcvDate(r.it['Lrcv Date']) : '', r.lrcvQty, r.rec == null ? null : Math.round(r.rec), ...[...r.mon].reverse()]),
    widths: [12, 18, 12, 44, 7, 10, 10, 10, 10, 12, 10, 11, ...Array(13).fill(9)],
    types: ['text', 'text', 'text', 'text', 'center', 'int', 'pct1', 'soh', 'po', 'center', 'int', 'pct', ...Array(13).fill('int')] });
}
function renderProductReview(){
  const root = document.getElementById('reviewRoot');
  if(!root || !salesReady(root, renderProductReview)) return;
  if(!prScope) prScope = { ...DASH_SCOPE_DEFAULTS };
  if(prCollapsed == null) prCollapsed = DASH_PHONE;
  if(!prFrom){   // first visit: the last three months, up to today
    const now = new Date();
    prFrom = prIso(new Date(now.getFullYear(), now.getMonth() - 2, 1)); prTo = prIso(now);
  }
  root.innerHTML =
    dashHead('Product Review', 'Items received or sold between two dates: what sold, at what margin, what’s left and how much of the last receipt has paid back',
      foldBtn('prHeaderToggle', prCollapsed) + '<button type="button" id="prColClear" class="dash-btn ghost filters-active-btn" style="display:none"></button><button type="button" id="prExport" data-acc="review.export" class="dash-btn ghost btn-export" title="Download the items below as an Excel file">Export to Excel</button>') +
    (prCollapsed ? '' : dashScopeBar(prScope, prAmb, { headless: true, listPrefix: 'pr', vendorBox: true, multi: true, subGroup: true, noAttr: true, noChips: true, extra:
      '<div class="pr-mode"><span class="dash-grp-k">Match on</span><div class="dash-seg" id="prModeSeg" role="group" aria-label="Match on">' +
        [['lrcv', 'LRCV'], ['sales', 'Sold']].map(([k, l]) => '<button type="button" data-v="' + k + '" class="' + (prMode === k ? 'on' : '') + '" title="' + (k === 'lrcv' ? 'Items whose Lrcv Date falls between From and To' : 'Items with any sales in the months From–To touches') + '">' + l + '</button>').join('') + '</div></div>' +
      '<label>From<input type="date" id="prFrom" value="' + prFrom + '"></label>' +
      '<label>To<input type="date" id="prTo" value="' + prTo + '"></label>' })) +
    '<div class="pr-sel" id="prSel" aria-label="What is selected"></div>' +
    '<div id="prBody" class="dr-wrap trip-wrap pr-wrap"></div>';
  root.querySelectorAll('#prModeSeg button').forEach(b => b.addEventListener('click', () => {
    prMode = b.dataset.v;
    root.querySelectorAll('#prModeSeg button').forEach(x => x.classList.toggle('on', x === b));
    buildProductReview();
  }));
  if(!prCollapsed) ['prFrom', 'prTo'].forEach(id => root.querySelector('#' + id).addEventListener('change', e => {
    if(id === 'prFrom') prFrom = e.target.value; else prTo = e.target.value;
    buildProductReview();
  }));
  if(!prCollapsed) dashWireScopeBar(root, renderProductReview, PR_SLOT);
  root.querySelector('#prHeaderToggle').addEventListener('click', () => { prCollapsed = !prCollapsed; renderProductReview(); });
  root.querySelector('#prColClear').addEventListener('click', () => { prColFilters.clear(); buildProductReview(); });
  root.querySelector('#prExport').addEventListener('click', () => withExportPassword(prExport, 'review.export'));
  buildProductReview();
}

/* ============================================================
   TRIP REQUIREMENT — vendor-scoped order-planning sheet
   ------------------------------------------------------------
   Pick any of the Dashboard's Show me filters (Category, Department,
   Vendor code, Range, Group, PUDA, Plan -- dashScopeBar() in dashboard.js)
   to see every matching item: today's SOH, units sold since it was
   last received, and the resulting sell-through (Recovery %) -- the
   numbers a buyer needs before a supplier trip or repeat order,
   replacing a manually rebuilt Excel sheet.
   Vendor Item No., Photo and CPC are placeholders (columns exist,
   values don't -- no such data is ingested yet); Remarks is left out
   entirely, undecided. Recovery % is recoveryPct() below.
   ============================================================ */
// Filter state for the shared Show me bar, in memory only. Nothing is listed
// until at least one field is set.
let tripScope = null;
let tripVendorAmbiguous = null;  // { raw, codes } or null -- see vendorNameLookup()
// Hiding a line is just a printing convenience -- "I don't want to show this
// one to them" -- not a data filter, so it never touches KPIs, only which
// rows the table itself renders. Reset whenever the filters change (see
// TRIP_SLOT.set), not persisted across reloads.
let tripHidden = new Set();      // Item Codes hidden from the printed list
let tripCollapsed = null;        // the filter bar folded away; starts folded on a phone, like the other pages
let tripShowHidden = false;      // true while reviewing/restoring hidden lines
const TRIP_SLOT = {
  get: () => tripScope,
  set: s => {
    if(JSON.stringify(s) !== JSON.stringify(tripScope)){ tripHidden = new Set(); tripShowHidden = false; }
    tripScope = s;
  },
  getAmb: () => tripVendorAmbiguous, setAmb: a => { tripVendorAmbiguous = a; },
};
// Units sold from the item's own Lrcv Date up to today -- null (not 0) when
// there's no recorded Lrcv Date to anchor to, since "sold since it arrived"
// is meaningless without knowing when it arrived.
function tripSoldSinceReceipt(item){
  const d = parseLrcvDate(item['Lrcv Date']);
  if(!d) return null;
  const to = new Date(REPORT_MONTH.year, REPORT_MONTH.month, 1);
  return rangeSum(item, monthsBetween(d, to), 'sales');
}
// Recovery % (manager's rule, 29-Oct-26): if SOH >= Lrcv Qty the last
// receipt hasn't started paying back, so 0%; otherwise Sold since Lrcv ÷
// Lrcv Qty -- can pass 100% when older stock sold too. null without a Lrcv
// Date or Lrcv Qty. Also drives the Stock Dashboard's Recovery% lens.
function recoveryPct(sold, soh, lrcvQty){
  if(sold == null || !(lrcvQty > 0)) return null;
  return soh >= lrcvQty ? 0 : (sold / lrcvQty) * 100;
}
// Sale margin for one calendar year: net sales ÷ COGS (SALES_YEAR_SUMS in
// sales-info.js, this year and last). null when that year has no costed sales.
function yearSaleMargin(code, year){
  const r = SALES_YEAR_SUMS[code] || [], i = (year - SALES_SUMS_FROM) * 2;
  return r[i + 1] > 0 ? r[i] / r[i + 1] : null;
}
// Mrg Rem from the current year's margin only (manager's bands, 29-Oct-26);
// CNA = current year not available (no sales yet this year).
function mrgRem(m){
  if(m == null) return 'CNA';
  return m < 1 ? 'UCS' : m < 1.85 ? 'PSM' : m < 1.95 ? 'ASM' : 'GSM';
}
// "3.0,x" -- this year, last year; x = no sales that year
const mrgHistory = (cur, prev) => [cur, prev].map(m => m == null ? 'x' : m.toFixed(1)).join(',');
// Vendor is a list since the filters went multi (15-Dec-2026): the one vendor when exactly one is picked, else ''
const tripOneVendor = () => { const v = [].concat(tripScope.vendor || []).filter(Boolean); return v.length === 1 ? v[0] : ''; };
function tripRows(scope){
  return ITEMS.filter(it => dashItemInScope(it, scope)).map(it => {
    const soh = sohValue(it);
    const sold = tripSoldSinceReceipt(it);
    const pct = recoveryPct(sold, soh, Number(it['Lrcv Qty']) || 0);
    const code = it['Item Code'];
    const mrgCur = yearSaleMargin(code, REPORT_MONTH.year), mrgPrev = yearSaleMargin(code, REPORT_MONTH.year - 1);
    return { it, soh, sold, pct, mrgCur, mrgPrev };
  });
}
// Headline numbers for the selection, shown as a KPI strip above the
// table -- avgPct only counts items that have a Recovery % (Lrcv Date and Qty).
function tripSummary(rows){
  const items = rows.length;
  const totalSoh = rows.reduce((a, r) => a + r.soh, 0);
  const known = rows.filter(r => r.sold != null);
  const totalSold = known.reduce((a, r) => a + r.sold, 0);
  const withPct = rows.filter(r => r.pct != null);
  const avgPct = withPct.length ? withPct.reduce((a, r) => a + r.pct, 0) / withPct.length : null;
  return { items, totalSoh, totalSold, knownCount: known.length, avgPct };
}
function renderTripSummary(rows){
  const S = tripSummary(rows);
  // Buyers must never see Vendor Name (canSeeVendorName()) -- this heading
  // used to be admin-only so the name was always safe to show; now that
  // every role can open this tab, it needs the same gate as everywhere else.
  const code = tripOneVendor();
  const name = code && canSeeAcc('trip.vendorname') ? VENDOR_CODE_TO_NAME[code] : null;
  const parts = DASH_CHIP_LABELS.filter(([k]) => [].concat(tripScope[k] || []).filter(Boolean).length && !(k === 'vendor' && name)).map(([k]) => [].concat(tripScope[k]).join(', '));
  const kpi = (k, v, n) => '<div class="dash-kpi"><span class="dash-kpi-k">' + k + '</span><span class="dash-kpi-v">' + v + '</span><span class="dash-kpi-n">' + n + '</span></div>';
  const noLrcv = S.items - S.knownCount;
  return '<h2 class="dash-h">' + escHtml(name || 'Your selection') + (parts.length ? ' <span>' + escHtml(parts.join(' · ')) + '</span>' : '') + '</h2>' +
    '<div class="dash-kpis trip-kpis">' +
      kpi('Items', fmtInt(S.items), 'matching these filters') +
      kpi('Total SOH', fmtInt(S.totalSoh), 'units on hand now') +
      kpi('Sold since restock', fmtInt(S.totalSold), noLrcv ? noLrcv + ' item' + (noLrcv === 1 ? '' : 's') + ' with no Lrcv Date' : 'across all ' + S.items + ' items') +
      kpi('Avg Recovery %', S.avgPct == null ? '—' : Math.round(S.avgPct) + '%', 'average of Sold ÷ Lrcv Qty (0% where SOH ≥ Lrcv Qty)') +
    '</div>';
}
// Reuses Item Lookup's own "nothing picked yet" illustration (see
// #emptyState in index.html) -- same idea (search, then see a full report),
// so the same art fits without needing a second one drawn from scratch.
function tripEmptyState(){
  return '<div class="empty-state">' +
    '<svg class="empty-art" viewBox="0 0 120 96" fill="none" aria-hidden="true">' +
      '<rect x="14" y="18" width="72" height="60" rx="6" class="ea-card"/>' +
      '<line x1="26" y1="34" x2="60" y2="34" class="ea-line"/>' +
      '<line x1="26" y1="44" x2="72" y2="44" class="ea-line ea-line-faint"/>' +
      '<line x1="26" y1="54" x2="50" y2="54" class="ea-line ea-line-faint"/>' +
      '<path d="M26 68 L34 60 L42 65 L50 52 L60 58" class="ea-spark"/>' +
      '<circle cx="80" cy="66" r="16" class="ea-lens"/>' +
      '<line x1="91" y1="77" x2="102" y2="88" class="ea-handle"/>' +
    '</svg>' +
    '<h3>Nothing selected yet</h3>' +
    '<p>Pick a vendor, category, range or any other filter above to see those items — stock on hand, units sold since each was last received, and the resulting sell-through.</p>' +
  '</div>';
}
// Page Access (stage 2): 'trip.c.<key>' per column (page, Excel and PDF); the item code
// (2XL Barcode No) always shows. 'trip.vendorname' and 'trip.export' replaced the old
// Vendor names / Export switches on this sheet.
const TRIP_COLS = [['sno', 'No'], ['vendorcode', 'Vendor Code (Excel and PDF)'], ['range', 'Range Name'], ['cpc', 'CPC'], ['pudacode', 'PUDA Code'], ['pudadesc', 'PUDA Desc'], ['photo', 'Photo'],
  ['desc', 'Description'], ['lrcvdate', 'Last Posting Date'], ['poqty', 'Purchase Qty'], ['soh', 'SOH'], ['sold', 'Sold (since Lrcv)'], ['recovery', 'Recovery %'], ['disc', 'Disct%'], ['mrg', 'Sale Mrg'], ['mrgrem', 'Mrg Rem']];
const tripC = (k, html) => canSeeAcc('trip.c.' + k) ? html : '';
function renderTripTable(rows){
  const cols = '<th class="trip-hide-col c">List</th>' + tripC('sno', '<th class="branch-sno">No</th>') + tripC('range', '<th class="l">Range Name</th>') + tripC('cpc', '<th class="c">CPC</th>') + tripC('pudacode', '<th class="l">PUDA Code</th>') + tripC('pudadesc', '<th class="l">PUDA Desc</th>') +
    '<th>2XL Barcode No</th>' + tripC('photo', '<th class="c">Photo</th>') +
    tripC('desc', '<th class="l">Description</th>') + tripC('lrcvdate', '<th class="trip-po">Last Posting Date</th>') + tripC('poqty', '<th class="trip-po">Purchase Qty</th>') +
    tripC('soh', '<th class="dr-soh">SOH</th>') + tripC('sold', '<th>Sold (since Lrcv)</th>') +
    tripC('recovery', '<th>Recovery %</th>') + tripC('disc', '<th>Disct%</th>') + tripC('mrg', '<th title="Net sales ÷ COGS: ' + REPORT_MONTH.year + ',' + (REPORT_MONTH.year - 1) + ' (x = no sales that year)">Sale Mrg</th>') + tripC('mrgrem', '<th class="c">Mrg Rem</th>');
  const body = rows.map((row, i) => {
    const { it, soh, sold, pct, mrgCur, mrgPrev } = row;
    const code = it['Item Code'];
    const hidden = tripHidden.has(code);
    const lrcvQty = Number(it['Lrcv Qty']) || 0;
    const recTitle = pct == null ? 'No Lrcv Date or Lrcv Qty on record'
      : soh >= lrcvQty ? 'SOH ' + soh.toLocaleString('en-US', NUM0) + ' ≥ Lrcv Qty ' + lrcvQty.toLocaleString('en-US', NUM0) + ', so 0%'
      : 'Sold ' + sold.toLocaleString('en-US', NUM0) + ' since last received ÷ Lrcv Qty ' + lrcvQty.toLocaleString('en-US', NUM0);
    const recovery = pctBar(pct, recTitle, recTitle);
    const rem = mrgRem(mrgCur);
    return '<tr class="' + (hidden ? 'trip-row-hidden' : '') + '">' +
      '<td class="trip-hide-col"><button type="button" class="trip-hide-btn" data-code="' + escHtml(code) + '" title="' + (hidden ? 'Put this line back in the list' : 'Take this line out of the list, the Excel and the PDF') + '">' + (hidden ? 'Show' : 'Hide') + '</button></td>' +
      tripC('sno', '<td class="branch-sno">' + (i + 1) + '</td>') +
      tripC('range', '<td class="l">' + escHtml(it['Range Name']) + '</td>') +
      tripC('cpc', '<td class="c">' + escHtml(it['Current Plan Code']) + '</td>') +
      tripC('pudacode', '<td class="l">' + escHtml(it['PUDA Code']) + '</td>') +
      tripC('pudadesc', '<td class="l">' + escHtml(it['PUDA Desc']) + '</td>') +
      '<td>' + escHtml(code) + '</td>' +
      tripC('photo', '<td class="c">' + itemThumb(code) + '</td>') +
      tripC('desc', '<td class="l">' + escHtml(it['Description']) + '</td>') +
      tripC('lrcvdate', '<td class="trip-po' + lrcvCls(it) + '"' + lrcvTitle(it) + '>' + fmtLrcvDate(it['Lrcv Date']) + '</td>') +
      tripC('poqty', '<td class="trip-po">' + fmtInt(it['PO-Qty']) + '</td>') +
      tripC('soh', '<td class="dr-soh">' + fmtInt(soh) + '</td>') +
      tripC('sold', '<td>' + (sold == null ? '—' : fmtInt(sold)) + '</td>') +
      tripC('recovery', '<td>' + recovery + '</td>') +
      tripC('disc', '<td>' + fmtPct(it['Disct%']) + '</td>') +
      tripC('mrg', '<td class="c">' + mrgHistory(mrgCur, mrgPrev) + '</td>') +
      tripC('mrgrem', '<td class="c mrg-rem mrg-' + rem.toLowerCase() + '">' + rem + '</td>') +
      '</tr>';
  }).join('');
  return '<div class="dr-wrap trip-wrap"><table class="matrix dr-table"><thead><tr>' + cols + '</tr></thead><tbody>' + body + '</tbody></table></div>';
}
// Every Excel/PDF export goes through here: run() only after the right password.
// accKey: the sheet's own Page Access export switch (All Products: 'all.export'); without one, the old Export switch
function withExportPassword(run, accKey){
  if(accKey ? !canSeeAcc(accKey) : !canExport()) return alert('Exports are switched off for you. Please ask the admin.');
  const overlay = document.getElementById('exportPwOverlay'), form = document.getElementById('exportPwForm');
  const input = document.getElementById('exportPwInput'), err = document.getElementById('exportPwError');
  input.value = ''; err.textContent = ''; overlay.hidden = false; input.focus();
  form.onreset = () => { overlay.hidden = true; };
  form.onkeydown = e => { if(e.key === 'Escape') form.reset(); };
  form.onsubmit = e => {
    e.preventDefault();
    if(input.value !== EXPORT_PASSWORD){ err.textContent = 'Wrong password'; input.select(); return; }
    form.reset(); run();
  };
}

/* Minimal .xlsx writer -- no library, so it also works offline / where a CDN
   is blocked. One sheet: a navy title band (title + subtitle), then a styled
   table -- slate header row (frozen, with filter arrows, repeated on every
   printed page), thin gridlines, zebra rows. Prints landscape, fit to width.
   `types` sets each column's look: text | center | int | pct | pct1 | x | soh | po | poc
   (number columns keep real numbers, only formatted). The zip is "stored"
   (uncompressed), which Excel opens fine. ponytail: one sheet, no images or
   dates; swap for a library if exports ever need more. */
function downloadXlsx(filename, sheetName, { title, subtitle, header, rows, widths, types }){
  const esc = v => String(v).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/[\x00-\x08\x0b\x0c\x0e-\x1f]/g, '');
  const col = i => { let s = ''; for(i++; i; i = Math.floor((i - 1) / 26)) s = String.fromCharCode(65 + (i - 1) % 26) + s; return s; };
  const sheetTitle = sheetName.replace(/[\\\/?*[\]:]/g, ' ').slice(0, 31);
  const last = col(header.length - 1), HEAD = 4, n = rows.length;   // header sits on row 4

  // styles, registered on first use: fonts/fills/borders/numFmts -> cellXfs index
  const fonts = ['<font><sz val="10"/><name val="Calibri"/></font>'], fills = ['<fill><patternFill patternType="none"/></fill>', '<fill><patternFill patternType="gray125"/></fill>'];
  const borders = ['<border/>', '<border><left style="thin"><color rgb="FFE2E8F0"/></left><right style="thin"><color rgb="FFE2E8F0"/></right><top style="thin"><color rgb="FFE2E8F0"/></top><bottom style="thin"><color rgb="FFE2E8F0"/></bottom></border>'];
  const numFmts = [], xfs = ['<xf/>'], memo = {};
  const idx = (arr, x) => { const i = arr.indexOf(x); return i >= 0 ? i : arr.push(x) - 1; };
  const FMT = { int: 3, pct: '0"%"', pct1: '0.0"%"', x: '0.00"x"' };
  const style = ({ b, sz = 10, color = 'FF0F172A', fill, border, fmt, h, v = 'center', wrap }) => {
    const key = [b, sz, color, fill, border, fmt, h, v, wrap].join('|');
    if(memo[key] != null) return memo[key];
    const fontId = idx(fonts, '<font>' + (b ? '<b/>' : '') + '<sz val="' + sz + '"/><color rgb="' + color + '"/><name val="Calibri"/></font>');
    const fillId = fill ? idx(fills, '<fill><patternFill patternType="solid"><fgColor rgb="' + fill + '"/></patternFill></fill>') : 0;
    let fmtId = 0;
    if(typeof fmt === 'number') fmtId = fmt;
    else if(fmt){ const i = numFmts.indexOf(fmt); fmtId = 164 + (i >= 0 ? i : numFmts.push(fmt) - 1); }
    return memo[key] = xfs.push('<xf numFmtId="' + fmtId + '" fontId="' + fontId + '" fillId="' + fillId + '" borderId="' + (border ? 1 : 0) + '" applyFont="1" applyFill="1" applyBorder="1" applyNumberFormat="1" applyAlignment="1">' +
      '<alignment' + (h ? ' horizontal="' + h + '"' : '') + ' vertical="' + v + '"' + (wrap ? ' wrapText="1"' : '') + '/></xf>') - 1;
  };
  const NAVY = 'FF0F172A';
  const sTitle = style({ b: true, sz: 16, color: 'FFFFFFFF', fill: NAVY });
  const sSub = style({ sz: 10, color: 'FFCBD5E1', fill: NAVY });
  const sBrass = style({ fill: 'FFA3781D' });
  const sHead = style({ b: true, color: 'FFFFFFFF', fill: 'FF1E293B', border: true, h: 'center', wrap: true });
  // soh: teal; po / poc (Trip's Last Posting Date + Purchase Qty): violet, int / centred
  const bodyStyle = (type, zebra) => {
    const po = type === 'po' || type === 'poc';
    const fill = type === 'soh' ? 'FFF0FDFA' : po ? 'FFEDE9FE' : zebra ? 'FFF8FAFC' : null;
    return style({ border: true, fill, b: type === 'soh' || po, color: type === 'soh' ? 'FF0D9488' : po ? 'FF5B21B6' : undefined,
      fmt: FMT[type === 'soh' || type === 'po' ? 'int' : type], h: type === 'text' ? 'left' : type === 'center' || type === 'poc' ? 'center' : 'right' });
  };

  const cell = (v, ref, s) => {
    if(v == null || v === '') return '<c r="' + ref + '" s="' + s + '"/>';
    return typeof v === 'number' && isFinite(v) ? '<c r="' + ref + '" s="' + s + '"><v>' + v + '</v></c>'
      : '<c r="' + ref + '" s="' + s + '" t="inlineStr"><is><t xml:space="preserve">' + esc(v) + '</t></is></c>';
  };
  const band = (r, text, s, ht) => '<row r="' + r + '" ht="' + ht + '" customHeight="1">' + header.map((_, i) => cell(i ? null : text, col(i) + r, s)).join('') + '</row>';
  const sheetRows = band(1, title, sTitle, 34) + band(2, subtitle, sSub, 20) + band(3, null, sBrass, 4) +
    '<row r="' + HEAD + '" ht="32" customHeight="1">' + header.map((h, i) => cell(h, col(i) + HEAD, sHead)).join('') + '</row>' +
    rows.map((row, r) => '<row r="' + (HEAD + 1 + r) + '" ht="18" customHeight="1">' + row.map((v, i) => cell(v, col(i) + (HEAD + 1 + r), bodyStyle(types[i] || 'text', r % 2 === 1))).join('') + '</row>').join('');
  const range = 'A' + HEAD + ':' + last + (HEAD + n);
  const sheet = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">' +
    '<sheetPr><pageSetUpPr fitToPage="1"/></sheetPr>' +
    '<sheetViews><sheetView workbookViewId="0" showGridLines="0"><pane ySplit="' + HEAD + '" topLeftCell="A' + (HEAD + 1) + '" activePane="bottomLeft" state="frozen"/></sheetView></sheetViews>' +
    '<cols>' + header.map((h, i) => '<col min="' + (i + 1) + '" max="' + (i + 1) + '" width="' + ((widths && widths[i]) || 14) + '" customWidth="1"/>').join('') + '</cols>' +
    '<sheetData>' + sheetRows + '</sheetData>' +
    '<autoFilter ref="' + range + '"/>' +
    '<mergeCells count="3"><mergeCell ref="A1:' + last + '1"/><mergeCell ref="A2:' + last + '2"/><mergeCell ref="A3:' + last + '3"/></mergeCells>' +
    '<pageMargins left="0.3" right="0.3" top="0.4" bottom="0.4" header="0.2" footer="0.2"/>' +
    '<pageSetup paperSize="9" orientation="landscape" fitToWidth="1" fitToHeight="0"/>' +
    '<headerFooter><oddFooter>&amp;L' + esc(sheetTitle) + '&amp;RPage &amp;P of &amp;N</oddFooter></headerFooter>' +
    '</worksheet>';
  const files = {
    '[Content_Types].xml': '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/><Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/></Types>',
    '_rels/.rels': '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/></Relationships>',
    'xl/workbook.xml': '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheets><sheet name="' + esc(sheetTitle) + '" sheetId="1" r:id="rId1"/></sheets>' +
      '<definedNames><definedName name="_xlnm._FilterDatabase" localSheetId="0" hidden="1">\'' + esc(sheetTitle) + '\'!$A$' + HEAD + ':$' + last + '$' + (HEAD + n) + '</definedName>' +
      '<definedName name="_xlnm.Print_Titles" localSheetId="0">\'' + esc(sheetTitle) + '\'!$' + HEAD + ':$' + HEAD + '</definedName></definedNames></workbook>',
    'xl/_rels/workbook.xml.rels': '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet1.xml"/><Relationship Id="rId2" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/></Relationships>',
    'xl/worksheets/sheet1.xml': sheet,
  };
  // styles.xml last: the sheet above registered every style it uses
  files['xl/styles.xml'] = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">' +
    (numFmts.length ? '<numFmts count="' + numFmts.length + '">' + numFmts.map((f, i) => '<numFmt numFmtId="' + (164 + i) + '" formatCode="' + esc(f) + '"/>').join('') + '</numFmts>' : '') +
    '<fonts count="' + fonts.length + '">' + fonts.join('') + '</fonts><fills count="' + fills.length + '">' + fills.join('') + '</fills><borders count="' + borders.length + '">' + borders.join('') + '</borders>' +
    '<cellStyleXfs count="1"><xf/></cellStyleXfs><cellXfs count="' + xfs.length + '">' + xfs.join('') + '</cellXfs><cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles></styleSheet>';
  // stored zip: local headers + data, then the central directory
  const crcTable = downloadXlsx.crc || (downloadXlsx.crc = Array.from({ length: 256 }, (_, n) => { for(let k = 0; k < 8; k++) n = n & 1 ? 0xEDB88320 ^ (n >>> 1) : n >>> 1; return n >>> 0; }));
  const crc32 = b => { let x = 0xFFFFFFFF; for(let i = 0; i < b.length; i++) x = crcTable[(x ^ b[i]) & 0xFF] ^ (x >>> 8); return (x ^ 0xFFFFFFFF) >>> 0; };
  const enc = new TextEncoder(), parts = [], central = [];
  let offset = 0;
  for(const [name, text] of Object.entries(files)){
    const nameB = enc.encode(name), data = enc.encode(text), crc = crc32(data);
    const head = (size, sig) => { const d = new DataView(new ArrayBuffer(size)); d.setUint32(0, sig, true); return d; };
    const lh = head(30, 0x04034b50);
    lh.setUint16(4, 20, true); lh.setUint32(14, crc, true); lh.setUint32(18, data.length, true); lh.setUint32(22, data.length, true); lh.setUint16(26, nameB.length, true);
    const ch = head(46, 0x02014b50);
    ch.setUint16(4, 20, true); ch.setUint16(6, 20, true); ch.setUint32(16, crc, true); ch.setUint32(20, data.length, true); ch.setUint32(24, data.length, true); ch.setUint16(28, nameB.length, true); ch.setUint32(42, offset, true);
    parts.push(lh.buffer, nameB, data); central.push(ch.buffer, nameB);
    offset += 30 + nameB.length + data.length;
  }
  const cdSize = central.reduce((a, p) => a + p.byteLength, 0);
  const end = new DataView(new ArrayBuffer(22));
  end.setUint32(0, 0x06054b50, true); end.setUint16(8, Object.keys(files).length, true); end.setUint16(10, Object.keys(files).length, true); end.setUint32(12, cdSize, true); end.setUint32(16, offset, true);
  const blob = new Blob([...parts, ...central, end.buffer], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob); a.download = filename.replace(/[\\\/:*?"<>|]/g, ' ');
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  return blob;
}
// Trip Requirement's table for the Excel/PDF exports -- same columns as the
// page minus the checkbox and the empty Photo placeholder, plus Vendor Code
// when the selection can span vendors (one vendor picked: it's in the title,
// so the column would just repeat). Hidden lines are left out by the caller.
function tripExportRows(rows){
  const all = ['No', 'Vendor Code', 'Range Name', 'CPC', 'PUDA Code', 'PUDA Desc', 'Purchase Qty', '2XL Barcode No', 'Description',
    'SOH', 'Sold (since Lrcv)', 'Recovery %', 'Disct%', 'Sale Mrg', 'Last Posting Date', 'Mrg Rem'];
  const allTypes = ['center', 'text', 'text', 'center', 'text', 'text', 'po', 'center', 'text', 'soh', 'int', 'pct', 'pct1', 'center', 'poc', 'center'];
  const allWidths = [6, 12, 16, 6, 11, 34, 10, 12, 42, 8, 11, 10, 8, 9, 12, 8];
  const num = v => typeof v === 'number' && isFinite(v) ? v : (v === '' || v == null || isNaN(Number(v)) ? null : Number(v));
  const round = (v, d) => v == null ? null : Math.round(v * 10 ** d) / 10 ** d;
  let body = rows.map((r, i) => {
    const it = r.it, disc = num(it['Disct%']);
    return [i + 1, it['Vendor Code'], it['Range Name'], it['Current Plan Code'], it['PUDA Code'], it['PUDA Desc'], num(it['PO-Qty']) || 0,
      String(it['Item Code']), it['Description'], r.soh, r.sold, r.pct == null ? null : Math.round(r.pct),
      disc == null ? null : round(disc * 100, 1), mrgHistory(r.mrgCur, r.mrgPrev), it['Lrcv Date'] ? fmtLrcvDate(it['Lrcv Date']) : null, mrgRem(r.mrgCur)];
  });
  // Same column order as the page: Last Posting Date and Purchase Qty right after Description.
  const ORDER = [0, 1, 2, 3, 4, 5, 7, 8, 14, 6, 9, 10, 11, 12, 13, 15];
  const KEY = ['sno', 'vendorcode', 'range', 'cpc', 'pudacode', 'pudadesc', 'poqty', '', 'desc', 'soh', 'sold', 'recovery', 'disc', 'mrg', 'lrcvdate', 'mrgrem'];   // '' = item code, always kept
  const keep = ORDER.filter(i => !(tripOneVendor() && all[i] === 'Vendor Code') && (!KEY[i] || canSeeAcc('trip.c.' + KEY[i])));
  const pick = arr => keep.map(i => arr[i]);
  return { header: pick(all), types: pick(allTypes), widths: pick(allWidths), body: body.map(pick) };
}
// Title + summary shared by the Excel and PDF exports.
function tripExportHeading(rows){
  const code = tripOneVendor(), name = code && canSeeAcc('trip.vendorname') ? VENDOR_CODE_TO_NAME[code] : null;
  const S = tripSummary(rows);
  return { name, code, title: tripSentence(tripScope, name),
    summary: fmtInt(S.items) + ' items  ·  ' + fmtInt(S.totalSoh) + ' units on hand' + (S.avgPct == null ? '' : '  ·  ' + Math.round(S.avgPct) + '% avg recovery') };
}
function tripExport(rows){
  const { header, body, widths, types } = tripExportRows(rows);
  const H = tripExportHeading(rows);
  const tag = DASH_CHIP_LABELS.flatMap(([k]) => [].concat(tripScope[k] || [])).join(' ');
  return downloadXlsx('Trip Requirement' + (tag ? ' - ' + tag : '') + '.xlsx', 'Trip Requirement', {
    title: H.title, subtitle: 'TRIP REQUIREMENT   ·   ' + H.summary + '   ·   ' + dashAsOfText(),
    header, rows: body, widths, types });
}
// PDF export: a styled table only (no filters/KPIs), downloaded straight
// away. jsPDF + AutoTable are vendored in js/vendor (works offline, no CDN)
// and only loaded the first time someone exports.
const loadScript = src => new Promise((ok, fail) => {
  if(document.querySelector('script[src="' + src + '"]')) return ok();
  const s = Object.assign(document.createElement('script'), { src, onload: ok, onerror: () => fail(new Error('Could not load ' + src)) });
  document.head.appendChild(s);
});
// The picked filters as one sentence, e.g. "Plan A & C Bath Textiles items in
// Furniture › Bedroom from Kimberley International Ltd (V0761), range Axion".
function tripSentence(scope, name){
  const list = (v, f = x => x) => { const a = [].concat(v || []).filter(Boolean).map(f); return a.length > 1 ? a.slice(0, -1).join(', ') + ' & ' + a[a.length - 1] : a.join(''); };
  const noun = [list(scope.group), list(scope.puda)].filter(Boolean).join(' / ');
  let s = (list(scope.plan) ? 'Plan ' + list(scope.plan) + ' ' : '') + (noun ? noun + ' items' : 'items');
  const where = [list(scope.cat), list(scope.dept)].filter(Boolean).join(' › ');
  if(where) s += ' in ' + where;
  const vs = [].concat(scope.vendor || []).filter(Boolean);
  if(vs.length) s += ' from ' + (name ? name + ' (' + vs[0] + ')' : (vs.length > 1 ? 'vendors ' : 'vendor ') + list(vs));
  if(list(scope.range)) s += ', range ' + list(scope.range);
  if(list(scope.event)) s += ', event ' + list(scope.event);
  if(list(scope.life)) s += ', lifestyle ' + list(scope.life, lifestyleLabel);
  if(list(scope.pp)) s += ', price point ' + list(scope.pp);
  return s.charAt(0).toUpperCase() + s.slice(1);
}
async function tripPdf(rows, save = true){
  await loadScript('js/vendor/jspdf.umd.min.js');
  await loadScript('js/vendor/jspdf.plugin.autotable.min.js');
  const { header, body } = tripExportRows(rows);
  const doc = new window.jspdf.jsPDF({ orientation: 'landscape', unit: 'mm', format: 'a4' });
  const W = doc.internal.pageSize.getWidth(), H = doc.internal.pageSize.getHeight(), M = 8;
  const NAVY = [15, 23, 42], SLATE = [30, 41, 59], BRASS = [163, 120, 29], FAINT = [100, 116, 139], TEAL = [13, 148, 136];
  const code = tripOneVendor(), name = code && canSeeAcc('trip.vendorname') ? VENDOR_CODE_TO_NAME[code] : null;
  const sentence = tripSentence(tripScope, name);
  const S = tripSummary(rows);

  // title band (first page)
  doc.setFillColor(...NAVY); doc.rect(0, 0, W, 27, 'F');
  doc.setFillColor(...BRASS); doc.rect(0, 27, W, 0.8, 'F');
  doc.setFont('helvetica', 'bold'); doc.setFontSize(7.5); doc.setTextColor(...BRASS);
  doc.text('TRIP REQUIREMENT', M, 8.5, { charSpace: 0.6 });
  // the selection is the point of the sheet: with no vendor it IS the title;
  // under a vendor name it still gets a large line of its own. Long text
  // shrinks to fit beside the summary on the right.
  const fit = (text, size, min, maxW) => { doc.setFontSize(size); while(size > min && doc.getTextWidth(text) > maxW) doc.setFontSize(size -= 0.5); };
  const maxW = W - 2 * M - 115;
  doc.setTextColor(255, 255, 255);
  fit(sentence, 15, 11, maxW);
  // still too long at 11pt: wrap onto a second line (the band has room for two)
  const lines = doc.splitTextToSize(sentence, maxW).slice(0, 2);
  doc.text(lines, M, lines.length > 1 ? 15 : 17, { lineHeightFactor: 1.25 });
  doc.setFont('helvetica', 'normal'); doc.setFontSize(7.5); doc.setTextColor(203, 213, 225);
  doc.text(dashAsOfText(), W - M, 8.5, { align: 'right' });
  doc.setFont('helvetica', 'bold'); doc.setFontSize(9); doc.setTextColor(255, 255, 255);
  doc.text(fmtInt(S.items) + ' items  ·  ' + fmtInt(S.totalSoh) + ' units on hand' + (S.avgPct == null ? '' : '  ·  ' + Math.round(S.avgPct) + '% avg recovery'), W - M, 16, { align: 'right' });

  const fmt = (v, i) => {
    if(v == null || v === '') return '—';
    const h = header[i];
    if(h === 'Recovery %') return v + '%';
    if(h === 'Disct%') return v.toFixed(1) + '%';
    if(typeof v === 'number' && h !== 'No') return fmtInt(v);
    return String(v);
  };
  const widths = { 'No': 7, 'Vendor Code': 13, 'Range Name': 18, 'CPC': 9, 'PUDA Code': 13, 'PUDA Desc': 42, 'Purchase Qty': 15, '2XL Barcode No': 15,
    'SOH': 11, 'Sold (since Lrcv)': 14, 'Recovery %': 22, 'Disct%': 11, 'Sale Mrg': 13, 'Mrg Rem': 12, 'Last Posting Date': 16 };
  const left = new Set(['Vendor Code', 'Range Name', 'PUDA Code', 'PUDA Desc', 'Description']), center = new Set(['CPC', 'No', 'Sale Mrg', 'Mrg Rem']);
  const iRec = header.indexOf('Recovery %'), iSoh = header.indexOf('SOH'), iPo = [header.indexOf('Last Posting Date'), header.indexOf('Purchase Qty')];
  doc.autoTable({
    head: [header], body: body.map(r => r.map(fmt)),
    startY: 32, margin: { top: 12, left: M, right: M, bottom: 12 },
    theme: 'grid',
    styles: { font: 'helvetica', fontSize: 7, cellPadding: { top: 2, bottom: 2, left: 1.8, right: 1.8 }, lineColor: [226, 232, 240], lineWidth: 0.15, textColor: NAVY, valign: 'middle', halign: 'right', overflow: 'linebreak' },
    headStyles: { fillColor: SLATE, textColor: 255, fontStyle: 'bold', fontSize: 6.5, halign: 'center', lineColor: [51, 65, 85] },
    alternateRowStyles: { fillColor: [248, 250, 252] },
    columnStyles: Object.fromEntries(header.map((h, i) => [i, { cellWidth: widths[h] || 'auto', halign: left.has(h) ? 'left' : center.has(h) ? 'center' : 'right' }])),
    didParseCell: d => {
      if(d.section !== 'body') return;
      if(d.column.index === iSoh){ d.cell.styles.fillColor = [240, 253, 250]; d.cell.styles.textColor = TEAL; d.cell.styles.fontStyle = 'bold'; }
      if(d.column.index === iRec) d.cell.styles.fontStyle = 'bold';
      if(iPo.includes(d.column.index)){ d.cell.styles.fillColor = [237, 233, 254]; d.cell.styles.textColor = [91, 33, 182]; d.cell.styles.fontStyle = 'bold'; }
    },
    // Recovery %: a small sell-through bar to the left of the number, like the page
    didDrawCell: d => {
      if(d.section !== 'body' || d.column.index !== iRec) return;
      const v = parseFloat(d.cell.raw);
      if(isNaN(v)) return;
      const x = d.cell.x + 1.8, y = d.cell.y + d.cell.height / 2 - 0.8, w = 11;
      doc.setFillColor(226, 232, 240); doc.roundedRect(x, y, w, 1.6, 0.8, 0.8, 'F');
      doc.setFillColor(2, 132, 199); doc.roundedRect(x, y, Math.max(0.8, w * Math.min(v, 100) / 100), 1.6, 0.8, 0.8, 'F');
    },
    didDrawPage: d => {
      doc.setDrawColor(226, 232, 240); doc.setLineWidth(0.2); doc.line(M, H - 8, W - M, H - 8);
      doc.setFont('helvetica', 'normal'); doc.setFontSize(7); doc.setTextColor(...FAINT);
      doc.text('Trip Requirement' + (name ? ' · ' + name : '') + (code ? ' (' + code + ')' : ''), M, H - 4.5);
      doc.text('Page ' + d.pageNumber + ' of {total}', W - M, H - 4.5, { align: 'right' });
    },
  });
  doc.putTotalPages('{total}');
  const tag = DASH_CHIP_LABELS.flatMap(([k]) => [].concat(tripScope[k] || [])).join(' ');
  if(save) doc.save(('Trip Requirement' + (tag ? ' - ' + tag : '') + '.pdf').replace(/[\\/:*?"<>|]/g, ' '));
  return doc;
}
function renderTrip(){
  const root = document.getElementById('tripRoot');
  if(!root) return;
  if(!tripScope) tripScope = { ...DASH_SCOPE_DEFAULTS };
  if(tripCollapsed == null) tripCollapsed = DASH_PHONE;
  const picked = dashScopeIsSet(tripScope);
  const rows = picked ? tripRows(tripScope).sort((a, b) => a.it['Description'].localeCompare(b.it['Description'])) : null;
  // Hiding a line is a printing convenience, not a filter -- KPIs above
  // still reflect every matching item (rows), only the table itself drops
  // hidden lines, unless tripShowHidden is on for review/restore.
  const displayRows = rows && !tripShowHidden ? rows.filter(r => !tripHidden.has(r.it['Item Code'])) : rows;
  const hiddenCount = rows ? rows.filter(r => tripHidden.has(r.it['Item Code'])).length : 0;
  const body = !picked ? tripEmptyState()
    : !rows.length ? '<p class="dr-empty">No items match these filters.</p>'
    : accTag('trip.summary', renderTripSummary(rows)) + accTag('trip.table', renderTripTable(displayRows));
  root.innerHTML =
    dashHead('Trip Requirement', 'Plan your next order: stock on hand, units sold since each item was last received, and the sell-through',
      foldBtn('tripHeaderToggle', tripCollapsed) + (!rows || !rows.length ? '' : (hiddenCount ? '<button type="button" id="tripHiddenToggle" class="dash-btn ghost filters-active-btn trip-hidden-toggle">' +
        (tripShowHidden ? 'Hide them again' : 'Show hidden lines (' + hiddenCount + ')') + '</button>' : '') +
      (hiddenCount && tripShowHidden ? '<button type="button" id="tripRestoreAll" class="dash-btn ghost">Restore all ' + hiddenCount + '</button>' : '') +
      '<button type="button" id="tripExport" data-acc="trip.export" class="dash-btn ghost btn-export" title="Download the items below as an Excel file (hidden lines left out)">Export to Excel</button>' +
      '<button type="button" id="tripPdf" data-acc="trip.export" class="dash-btn ghost btn-export" title="Download the items below as a styled PDF table (hidden lines left out)">Export to PDF</button>')) +
    (tripCollapsed ? foldedTags(tripScope) : dashScopeBar(tripScope, tripVendorAmbiguous, { headless: true, listPrefix: 'trip', multi: true })) +
    body;

  if(tripCollapsed) dashWireChips(root, renderTrip, TRIP_SLOT); else dashWireScopeBar(root, renderTrip, TRIP_SLOT);
  const $ = id => document.getElementById(id);
  root.querySelectorAll('.trip-hide-btn').forEach(b => b.addEventListener('click', () => {
    if(!tripHidden.delete(b.dataset.code)) tripHidden.add(b.dataset.code);
    const box = root.querySelector('.trip-wrap'), y = box ? box.scrollTop : 0, x = box ? box.scrollLeft : 0;
    renderTrip();
    const now = root.querySelector('.trip-wrap'); if(now) now.scrollTo({ top: y, left: x, behavior: 'instant' });   // stay at the same line
  }));
  $('tripHeaderToggle').addEventListener('click', () => { tripCollapsed = !tripCollapsed; renderTrip(); });
  const hiddenToggle = $('tripHiddenToggle');
  if(hiddenToggle) hiddenToggle.addEventListener('click', () => { tripShowHidden = !tripShowHidden; renderTrip(); });
  const exportBtn = $('tripExport');
  if(exportBtn) exportBtn.addEventListener('click', () => withExportPassword(() => tripExport(rows.filter(r => !tripHidden.has(r.it['Item Code']))), 'trip.export'));
  const pdfBtn = $('tripPdf');
  if(pdfBtn) pdfBtn.addEventListener('click', () => withExportPassword(() => {
    pdfBtn.disabled = true; pdfBtn.textContent = 'Preparing PDF…';
    tripPdf(rows.filter(r => !tripHidden.has(r.it['Item Code'])))
      .catch(e => alert('Could not make the PDF: ' + e.message))
      .finally(() => { pdfBtn.disabled = false; pdfBtn.textContent = 'Export to PDF'; });
  }, 'trip.export'));
  const restoreAll = $('tripRestoreAll');
  if(restoreAll) restoreAll.addEventListener('click', () => { tripHidden = new Set(); tripShowHidden = false; renderTrip(); });
}

/* "Focus": a specific set of items handed over by the dashboard (e.g. "Reorder
   now", 37 items) so All Products shows exactly those, on top of any filters.
   Shows as a removable chip in the filter bar; cleared by its x or Clear all. */
let gridFocus = null;   // { label, codes: Set of item codes, typed: the search box's text } or null
function openGridFocus(label, codes, sort, typed){
  gridFocus = { label, codes: new Set(codes), typed };
  gridPage = 0;
  if(sort) gridSort = sort;
  // KAF/WOS would hide every focused item (e.g. a Wall Paper item picked in search
  // while KAF is on, which left an empty grid): show them under All instead.
  if(gridCatGroup && gridFocus.codes.size && !ITEMS.some(it => gridFocus.codes.has(it['Item Code']) && inCatGroup(it['Catg Code'], gridCatGroup))) setGridCatGroup('');
  if(!typed) navigate('products');
  renderFilterChips();
  if(document.getElementById('viewAll').classList.contains('active')) renderGrid();
}
function clearGridFocus(){
  gridFocus = null;
  renderFilterChips();
  renderGrid();
}
let gridCatGroup = '';   // All Products' own All / KAF / WOS switch
let gridCons = 'out';     // All Products' Consignment switch: 'out' (default) or 'all'
function setGridCatGroup(g){
  gridCatGroup = g;
  document.querySelectorAll('#gridCatSeg button').forEach(x => x.classList.toggle('on', x.dataset.g === g));
  gridPage = 0;
}
(() => {
  const box = document.getElementById('gridCatSeg');
  if(!box) return;
  box.outerHTML = catGroupSeg('gridCatSeg', gridCatGroup) + consSelect('gridConsSel', gridCons);
  document.getElementById('gridCatSeg').addEventListener('click', e => {
    const b = e.target.closest('button[data-g]'); if(!b) return;
    setGridCatGroup(b.dataset.g);
    renderGrid();
  });
  document.getElementById('gridConsSel').addEventListener('change', e => { gridCons = e.target.value; gridPage = 0; renderGrid(); });
})();
// All Products' Excel export: every column, collapsed or not, for every row the
// filters leave (all pages, in the grid's order). The 13-mo Trend chart is left
// out, its numbers are the monthly columns. activeColumnLayout keeps role limits.
function gridExportRows(items){
  const INT = new Set(['Nav Stock', '__whsoh', 'SR Qty', 'PO-Qty', 'YTD Sold', '__totalRcvd', 'Store Count', 'Lrcv Qty']);
  const WIDTHS = { '__sno': 7, 'Description': 42, 'Range Name': 18, 'Category': 16, 'Department Desc': 18, 'Group Desc': 20, 'Sub Group Desc': 20, 'PUDA Desc': 34, 'Item Color Name': 16, 'Lifestyle': 16, 'Vendor Name': 30 };
  const cols = activeColumnLayout().flatMap(e => e.type === 'core' ? [e] : e.cols.map(c => {
    const prefix = e.key.startsWith('soldby') ? 'Sold ' : e.key.startsWith('stockin') ? 'Stock In ' : e.key === 'poup' ? 'PO ' : e.key === 'pofut' ? 'PO ETA ' : '';
    return prefix ? Object.assign({}, c, { label: prefix + c.label, monthly: true }) : c;
  })).filter(c => c.field !== '__spark' && c.field !== '__img');
  const type = c => c.field === '__sno' || c.field === 'Item Code' || c.field === 'Current Plan Code' ? 'center' : c.field === 'SOH' ? 'soh'
    : c.fmt === 'pct' ? 'pct1' : c.fmt === 'x2' ? 'x' : c.monthly || c.fmt === 'money0' || INT.has(c.field) ? 'int'
    : c.fmt === 'money2' || c.field === 'AVG' || c.field === 'SM' || c.field === 'PM' ? 'num' : 'text';
  const num = v => v == null || v === '' ? null : isNaN(Number(v)) ? v : Number(v);
  const value = (it, c, i) => {
    if(c.field === '__sno') return i + 1;
    if(c.field === '__whsoh') return whSohValue(it);
    if(c.field === '__totalRcvd') return totalReceivedQty(it);
    if(c.field === 'SR Qty') return srQtyValue(it);
    if(c.field === 'Nav Stock') return navStockValue(it);
    const v = c.monthly ? cellValueForItem(it, c.field) : gridShown(it, c.field).v;
    if(c.fmt === 'pct') return v == null || v === '' ? null : Math.round(Number(v) * 1000) / 10;
    if(v == null || v === '' || type(c) === 'text' || type(c) === 'center') return c.fmt === 'lifestyle' || c.fmt === 'lrcvDate' || c.fmt === 'lastSoldDate' ? (v ? fmtCell(v, c.fmt) : null) : v;
    return num(v);
  };
  return { header: cols.map(c => c.field === 'YTD Sold' ? ytdSoldLabel() : c.label), types: cols.map(type), widths: cols.map(c => WIDTHS[c.field] || 12),
    rows: items.map((it, i) => cols.map(c => value(it, c, i))) };
}
function gridExport(){
  const items = sortGridItems(getFilteredItems()), T = gridExportRows(items);
  return downloadXlsx('All Products.xlsx', 'All Products', { title: 'All Products',
    subtitle: 'ALL PRODUCTS   ·   ' + fmtInt(items.length) + (items.length !== consItemsFor(gridCons).length ? ' of ' + fmtInt(consItemsFor(gridCons).length) : '') + ' items   ·   Consignment ' + (gridCons === 'all' ? 'All' : 'Out') + (gridDatesOn() ? '   ·   Items ' + gridDatesText() : '') + '   ·   SR Qty ' + (srQtyInclOman ? 'with' : 'without') + ' Oman   ·   ' + dashAsOfText(),
    header: T.header, rows: T.rows, widths: T.widths, types: T.types });
}
document.getElementById('gridExportBtn').addEventListener('click', e => withExportPassword(() => {
  const btn = e.target;
  btn.disabled = true; btn.textContent = 'Exporting…';
  // let the label paint first: a full export takes a moment
  setTimeout(() => { try { gridExport(); } finally { btn.disabled = false; btn.textContent = 'Export to Excel'; } }, 30);
}, 'all.export'));
function getFilteredItems(ignoreCatGroup){
  const dated = gridDatesOn();
  return consItemsFor(gridCons).filter(item => {
    if(dated && !dateRangeMatch(item)) return false;
    if(gridFocus && !gridFocus.codes.has(item['Item Code'])) return false;
    if(!ignoreCatGroup && !inCatGroup(item['Catg Code'], gridCatGroup)) return false;
    for(const key of Object.keys(activeFilters)){
      const selected = activeFilters[key];
      if(selected.size === 0) continue;
      if(!selected.has(filterKey(key, item[FILTER_FIELD_MAP[key]]))) return false;
    }
    return colFiltersPass(item);
  });
}

/* Splits the (already filtered/sorted) item list into pages, WITHOUT ever
   letting a run of consecutive same-Vendor-Code rows straddle a page break —
   applies to whatever order is currently showing, sorted/grouped or not.
   A page is normally `pageSize` rows. If that cutoff would land inside a
   vendor run, the break instead moves back to where that run started, so
   the whole run defers to the next page (this page ends short). The one
   exception: a run that starts right at the top of a page and is itself
   longer than `pageSize` can't be deferred any further — that page just
   grows to fit the whole run instead of splitting it. */
function computeGridPages(items, pageSize){
  const pages = [];
  let start = 0;
  while(start < items.length){
    let end = Math.min(start + pageSize, items.length);
    if(end < items.length && items[end]['Vendor Code'] === items[end - 1]['Vendor Code']){
      const vendor = items[end]['Vendor Code'];
      let runStart = end - 1;
      while(runStart > start && items[runStart - 1]['Vendor Code'] === vendor) runStart--;
      if(runStart > start){
        end = runStart;                 // defer the whole run to the next page
      } else {
        while(end < items.length && items[end]['Vendor Code'] === vendor) end++;  // oversized run — let this page grow
      }
    }
    pages.push({ start, end });
    start = end;
  }
  return pages.length ? pages : [{ start: 0, end: 0 }];
}

/* All Products shows its first rows at once and the rest of the page of 200 as you scroll near them: 200 rows x 75
   columns took a laptop seconds to draw (21-Dec-2026). The waiting rows are in the table already (.row-wait), so the
   arrow keys and "back to this row" still find them; the ones holding a column's longest value count for the widths. */
const GRID_FIRST = 45;
let gridRest = null;   // the stand-in for the waiting rows' height
function gridHold(table){
  gridRest = null;
  const rows = [...table.tBodies[0].rows], wait = rows.slice(GRID_FIRST);
  if(wait.length < 20) return;
  const len = [], best = [];
  rows.forEach((tr, i) => { const cs = tr.children; for(let c = 0; c < cs.length; c++){ const n = cs[c].textContent.length; if(n > (len[c] || 0)){ len[c] = n; best[c] = i; } } });
  wait.forEach(tr => tr.classList.add('row-wait'));
  new Set(best).forEach(i => { if(i >= GRID_FIRST) rows[i].classList.add('row-size'); });
  const body = document.createElement('tbody');
  body.innerHTML = '<tr class="lazy-rows" aria-hidden="true"><td></td></tr>';
  table.appendChild(body);
  gridRest = { el: body.firstChild, wait, h: 0 };
}
function gridShow(n){   // the next n waiting rows
  if(!gridRest) return;
  gridRest.wait.splice(0, n).forEach(tr => tr.classList.remove('row-wait', 'row-size'));
  if(gridRest.wait.length) gridRest.el.style.height = gridRest.wait.length * gridRest.h + 'px';
  else { gridRest.el.parentElement.remove(); gridRest = null; }
}
const gridShowTo = tr => { if(gridRest && tr.classList.contains('row-wait')) gridShow(gridRest.wait.indexOf(tr) + 15); };
function gridRestCheck(){
  if(!gridRest || !gridRest.el.offsetParent) return;
  if(!gridRest.h){
    const rows = document.querySelectorAll('#gridTable tbody tr.row-item:not(.row-wait)');
    gridRest.h = (rows[rows.length - 1].getBoundingClientRect().bottom - rows[0].getBoundingClientRect().top) / rows.length;
    gridShow(0);
  }
  const gap = innerHeight * 1.8 - gridRest.el.getBoundingClientRect().top;
  if(gap > 0) gridShow(Math.ceil(gap / gridRest.h) + 25);
}
let gridRestRaf = 0;
const gridRestSoon = () => { if(gridRest && !gridRestRaf) gridRestRaf = requestAnimationFrame(() => { gridRestRaf = 0; gridRestCheck(); }); };
document.addEventListener('scroll', gridRestSoon, { passive: true, capture: true });
window.addEventListener('resize', gridRestSoon);

function renderGrid(){
  // every filter change calls renderGrid(); on the Pictures page it redraws the pictures instead
  if(viewGallery.classList.contains('active')) return renderGallery();
  const oldTbody = document.querySelector('#gridTable tbody');
  const oldRowTops = flipGridRows && oldTbody ? captureRowTops(oldTbody, 'tr[data-code]:not(.row-wait)', 'code') : null;

  const items = sortGridItems(getFilteredItems());

  const sig = gridQuerySignature();
  if(sig !== lastGridQuerySig) gridPage = 0;
  lastGridQuerySig = sig;
  const pages = computeGridPages(items, GRID_PAGE_SIZE);
  const totalPages = pages.length;
  gridPage = Math.max(0, Math.min(gridPage, totalPages - 1));
  const { start: pageStart, end: pageEnd } = pages[gridPage];
  const pageItems = items.slice(pageStart, pageEnd);

  const cols = visibleColumns();
  const table = document.getElementById('gridTable');
  table.innerHTML = '';
  table.style.width = '';
  table.classList.remove('resizable');
  const thead = buildGridHeader();
  table.appendChild(buildColGroup(cols));
  table.appendChild(thead);
  table.appendChild(buildGridBody(pageItems, cols, pageStart));
  gridHold(table);
  if(!items.length){   // say why the table is empty
    const why = gridFocus && gridFocus.typed && !gridFocus.codes.size ? 'No item code or description contains “' + gridFocus.typed + '”. Change or empty the search box to see items again.' : 'No items match these filters.';
    table.tBodies[0].innerHTML = '<tr><td class="grid-none" colspan="' + cols.length + '"><span>' + escHtml(why) + '</span></td></tr>';
  }
  // Re-apply the highlighted rows — table.innerHTML = ''
  // above wiped it, along with every other class, on this fresh render.
  if(selectedRowCodes.size) paintSelectedRows();
  if(activeCellCode != null) paintActiveCell();
  const rangeEnd = Math.min(items.length, pageStart + pageItems.length);
  gridTotalPages = totalPages;
  document.getElementById('gridRowCount').textContent = items.length === 0
    ? '0 of ' + consItemsFor(gridCons).length + ' items' + (gridCatGroup && getFilteredItems(true).length ? ' · ' + fmtInt(getFilteredItems(true).length) + ' hidden by ' + document.querySelector('#gridCatSeg button.on').textContent + ', press All' : '')
    : (pageStart + 1) + '–' + rangeEnd + ' of ' + items.length + (items.length !== consItemsFor(gridCons).length ? ' (of ' + consItemsFor(gridCons).length + ')' : '');
  const jumpEl = document.getElementById('gridPageJump');
  jumpEl.max = String(totalPages);
  jumpEl.placeholder = (gridPage + 1) + '/' + totalPages;
  document.getElementById('gridPrevBtn').disabled = gridPage <= 0;
  document.getElementById('gridNextBtn').disabled = gridPage >= totalPages - 1;
  document.getElementById('clearSortBtn').classList.toggle('active', gridSort.length > 0 || !!gridGroup);
  if(oldRowTops) flipRows(table.querySelector('tbody'), 'tr[data-code]:not(.row-wait)', 'code', oldRowTops);
  flipGridRows = false;
  if(colResizeActive){
    // capture the natural width of any column shown for the first time (grid is
    // still auto-laid-out here), then lock it to fixed widths.
    table.querySelectorAll('thead th[data-col]').forEach(th => {
      if(colWidths[th.dataset.col] == null) colWidths[th.dataset.col] = naturalColWidth(th);
    });
    table.classList.add('resizable');
    applyColWidths(table);
  }
  syncOmanToggle();
  syncStickyHeader();
  syncTopbarWidth();
  gridRestCheck();
  // On the very first render web fonts may still be loading; the rotated
  // collapsed-group labels change height once they swap in, which throws the
  // measurement below off until the next re-render. Re-measure after paint and
  // once fonts settle so the two header rows always sit flush.
  requestAnimationFrame(() => { syncStickyHeader(); syncTopbarWidth(); });
  if(document.fonts && document.fonts.ready){
    document.fonts.ready.then(() => requestAnimationFrame(() => { syncStickyHeader(); syncTopbarWidth(); }));
  }
}

/* When a wide grid pushes the page into horizontal scroll, stretch the dark
   top bar (and the now-sticky .grid-toolbar right below it — see there) so
   each one's right edge reaches the document's actual right edge. Without
   this, scrolling right exposes blank page above the grid, or (for the
   toolbar specifically, once rows scroll vertically underneath it) real
   grid content showing through beside a title/button row nowhere near as
   wide as the columns.
   .topbar starts flush at the document's left edge, so its needed width is
   just the document's scrollWidth — .grid-toolbar doesn't (it's offset by
   the rail's width plus its own margin), so its needed width is measured
   from wherever it actually starts, not from the document's edge, or it
   would overshoot and keep growing the page wider on every call.
   Each bar's own width is released before measuring, so a stale wide bar
   can't hold the measurement open. */
function syncTopbarWidth(){
  const de = document.documentElement;
  // .grid-toolbar isn't in this list — it's position:fixed with left+right
  // set, so the browser sizes it without help. Only .topbar (sticky, not
  // fixed) still needs its width stretched by hand.
  const bars = [document.querySelector('.topbar')].filter(Boolean);
  bars.forEach(bar => { bar.style.width = ''; });
  const scrollWidth = de.scrollWidth;                 // forced reflow — pure content width
  bars.forEach(bar => {
    const left = bar.getBoundingClientRect().left + window.scrollX;
    const need = scrollWidth - left;
    bar.style.width = need > de.clientWidth - left ? need + 'px' : '';
  });
}
window.addEventListener('resize', syncTopbarWidth);

/* Oman include/exclude toggle — same compact +OM/−OM button as before, but
   moved out of the cramped SR Qty header title and into the toolbar row
   alongside Collapse/Expand all etc. (styled to match them), nudged over via
   CSS to sit roughly above SR QTY. A fixed position, not a live-tracking
   one — it won't follow the column if you scroll right or resize columns.
   Refreshed here rather than rebuilt inside buildGridHeader() since it's a
   static element outside the table, not torn down and redrawn each render. */
function syncOmanToggle(){
  const btn = document.getElementById('omanToggleBtn');
  if(!btn) return;
  if(IS_OC){ btn.style.display = 'none'; return; }   // OC Home has no Oman stock (user, 14-Dec-2026)
  btn.classList.toggle('incl-om', srQtyInclOman);
  btn.textContent = srQtyInclOman ? '+OM' : '−OM';
  btn.title = 'SR Qty ' + (srQtyInclOman
    ? 'includes Oman (M-Tot Pending Order Qty + ' + OMAN_LOCS.join(' + ') + ') — click to drop it (store stock only).'
    : 'excludes Oman — click to add it back.')
    + '\nSOH = WH SOH + SR Qty, so it moves with this toggle too.';
}
document.getElementById('omanToggleBtn').addEventListener('click', () => {
  srQtyInclOman = !srQtyInclOman;
  refreshSohDependents();
  renderGrid();
  if(selectedItem) renderReport(selectedItem);
});

document.getElementById('statsWindowSelect').addEventListener('change', e => {
  statsWindow = e.target.value;
  e.target.closest('.stats-window-field').classList.toggle('active', statsWindow !== 'all');
  refreshStatsWindowDependents();
  flipGridRows = true;
  renderGrid();
});

// Both header rows' sticky offsets must clear whatever's ALSO stuck above
// them: the dark .topbar (56px, fixed) and, now, .grid-toolbar
// (title/pagination/buttons — see there), whose height varies with content
// (filter chips showing, buttons wrapping to a second row on a narrow
// screen, ...) so it's measured rather than guessed. Same idea for the
// field-row's own offset on top of that — it varies with how tall the
// rotated collapsed labels in the group-row are.
function syncStickyHeader(){
  const thead = document.querySelector('#gridTable thead');
  if(!thead) return;
  const groupRow = thead.querySelector('tr.group-row');
  const fieldRow = thead.querySelector('tr.field-row');
  if(!groupRow || !fieldRow) return;
  const toolbar = document.querySelector('.grid-toolbar');
  const toolbarH = toolbar ? toolbar.getBoundingClientRect().height : 0;
  // .grid-toolbar is position:fixed (pinned through horizontal scroll too,
  // not just vertical), so it no longer holds its own space in the page
  // flow — .grid-scroll needs that space reserved by hand or the table
  // would render right underneath it.
  const gridScroll = document.querySelector('.grid-scroll');
  const toolbarBottom = toolbar ? toolbar.getBoundingClientRect().bottom : 56;
  if(gridScroll){
    // toolbarH alone isn't the right margin — .grid-scroll still flows
    // normally below .main's own top padding, so without correcting for
    // that, it rests ~24px lower than the (fixed, screen-anchored) toolbar's
    // bottom edge, and that gap visibly snaps shut the moment scrolling
    // begins. Measure the real gap instead of assuming it away: zero the
    // margin, see where .grid-scroll actually lands, then add back exactly
    // enough to make it flush with the toolbar.
    gridScroll.style.marginTop = '0px';
    const naturalDocTop = gridScroll.getBoundingClientRect().top + window.scrollY;
    gridScroll.style.marginTop = Math.max(0, toolbarBottom - naturalDocTop) + 'px';
  }
  const base = toolbarBottom; // the toolbar's real bottom edge (below the top filter bar when it shows)
  groupRow.querySelectorAll('th').forEach(th => { th.style.top = base + 'px'; });
  const h = groupRow.getBoundingClientRect().height;
  fieldRow.querySelectorAll('th').forEach(th => { th.style.top = (base + h) + 'px'; });
}
window.addEventListener('resize', syncStickyHeader);
/* ---- All Products: the Advanced filters drawer (16-Dec-2026) ----
   The filter dropdowns (#railAll) live in .rail for Pictures and move into the drawer for All
   Products, so both pages keep one set of filters and one filtering logic. */
function apPlaceFilters(isAll){
  const host = isAll ? document.getElementById('apFilterSlot') : document.querySelector('.rail');
  if(host && railAll.parentElement !== host) host.appendChild(railAll);
  // their tags: inside the drawer on All Products, above the pictures on Pictures (21-Dec-2026)
  document.querySelector(isAll ? '.ap-sec-chips' : '#galChips').appendChild(document.getElementById('filterChips'));
  document.body.classList.toggle('ap-view', isAll);
  if(!isAll) apDrawer(false);
}
wireVendorLookup(document.getElementById('apVendorIn'), document.getElementById('apVendorOut'));   // the Menu's vendor lookup, on All Products too (user, 17-Dec-2026)
// the lookup opens as a small popover under its button (17-Dec-2026); Esc or a click elsewhere closes it
function apVendorPop(open){
  const pop = document.getElementById('apVendor'), btn = document.getElementById('apVendorBtn');
  if(pop.hidden === !open) return;
  pop.hidden = !open; btn.setAttribute('aria-expanded', open); btn.classList.toggle('on', open);
  if(open) document.getElementById('apVendorIn').focus();
}
document.getElementById('apVendorBtn').addEventListener('click', () => apVendorPop(document.getElementById('apVendor').hidden));
document.addEventListener('keydown', e => { if(e.key === 'Escape' && !document.getElementById('apVendor').hidden){ apVendorPop(false); document.getElementById('apVendorBtn').focus(); } });
document.addEventListener('mousedown', e => { if(!e.target.closest('.ap-vwrap')) apVendorPop(false); });
function apDrawer(open){
  const d = document.getElementById('apDrawer'), b = document.getElementById('apFiltersBtn');
  if(!d || d.hidden === !open) return;
  d.hidden = !open; b.setAttribute('aria-expanded', open); b.classList.toggle('on', open);
  if(!open) document.querySelectorAll('#apDrawer .filter-block.open').forEach(x => x.classList.remove('open'));
}
// how many advanced filters are on, on the button, so a closed drawer never hides a filter
// (column filters and focus too: their chips are in the drawer now)
function apFilterCount(){
  const n = Object.values(activeFilters).filter(v => v.size).length + gridColFilters.size + (gridFocus ? 1 : 0)
    + (statsWindow !== 'all' ? 1 : 0) + (gridDatesOn() ? 1 : 0);
  const el = document.getElementById('apFiltersN');
  if(!el) return;
  el.textContent = n; el.hidden = !n;
  document.getElementById('apFiltersBtn').classList.toggle('has', n > 0);
}
document.getElementById('apFiltersBtn').addEventListener('click', () => apDrawer(document.getElementById('apDrawer').hidden));
document.getElementById('apDrawerClose').addEventListener('click', () => { apDrawer(false); document.getElementById('apFiltersBtn').focus(); });
// Clear all, outside the drawer: the same clear as the filter list's own (it hides itself, so focus goes back to the button)
document.getElementById('apClearBtn').addEventListener('click', () => { document.getElementById('clearFiltersBtn').click(); document.getElementById('apFiltersBtn').focus(); });
document.addEventListener('keydown', e => { if(e.key === 'Escape' && !document.getElementById('apDrawer').hidden && !document.querySelector('#apDrawer .filter-block.open')) apDrawer(false); });
document.addEventListener('mousedown', e => {
  if(document.getElementById('apDrawer').hidden || e.target.closest('#apDrawer, #apFiltersBtn, #apClearBtn, .colf-pop')) return;
  apDrawer(false);
});
['statsWindowSelect', 'dateRangeModeSelect'].forEach(id => document.getElementById(id).addEventListener('change', () => setTimeout(apFilterCount)));
document.addEventListener('gridDateRangeChange', () => setTimeout(apFilterCount));
if(typeof ResizeObserver === 'function') new ResizeObserver(() => syncStickyHeader()).observe(document.querySelector('.grid-toolbar'));
// phones / narrow tablets: the table actions fold into a "Table actions" menu (CSS shows the button there)
document.getElementById('apMoreBtn').addEventListener('click', e => {
  const m = document.getElementById('apActions'), open = !m.classList.contains('open');
  m.classList.toggle('open', open); e.currentTarget.setAttribute('aria-expanded', open);
});
document.addEventListener('click', e => {
  const m = document.getElementById('apActions');
  if(m.classList.contains('open') && (!e.target.closest('#apActions, #apMoreBtn') || e.target.closest('#apActions button'))){
    m.classList.remove('open'); document.getElementById('apMoreBtn').setAttribute('aria-expanded', false);
  }
});

// The top filter bar's height (one row, or two on a narrow screen) -> --ftop, which the
// toolbar, the page padding and the Pictures headings sit below.
if(typeof ResizeObserver === 'function') new ResizeObserver(() => {
  const r = document.querySelector('.rail');
  const h = document.body.classList.contains('filters-top') && r ? r.getBoundingClientRect().height : 0;
  document.documentElement.style.setProperty('--ftop', h + 'px');
  syncStickyHeader();
}).observe(document.querySelector('.rail'));

// fetch the fonts now, while the page is small: one arriving with a big table open lays all of it out again
if(document.fonts) document.fonts.forEach(f => { if(/^U\+0+-0*FF/i.test(f.unicodeRange)) f.load().catch(() => {}); });

/* ---- Filters ---- */
// Ordered to match the grid's own column order left-to-right (Vendor Code,
// Range Name, then Classification's Catg Code / Department Desc / Group Desc,
// then PUDA Desc, then Plan) rather than an arbitrary order.
// In hierarchy order (user, 15-Dec-2026): Category > Department > Group > PUDA > CPC, then Vendor and Range, then the rest
const FILTER_FIELD_MAP = {
  'Category Code': 'Catg Code',
  'Department Desc': 'Department Desc',
  'Group Desc': 'Group Desc',
  'PUDA Desc': 'PUDA Desc',
  'Current Plan Code': 'Current Plan Code',
  'Vendor Code': 'Vendor Code',
  'Range Name': 'Range Name',
  'Event': 'Event',
  'Lifestyle': 'Lifestyle',
  'Price Point': 'Price Point',
};
// Some fields have a known master list of codes that's bigger than whatever
// happens to be in the current sample data — show the full list and grey
// out codes that aren't present yet, rather than only listing what's loaded.
const FULL_VALUE_LISTS = {
  'Category Code': IS_OC ? ['F','H','K','S','W'] : ['A','F','K','O','S','W'],
  'Current Plan Code': IS_OC ? ['A','B','C','D','H','K','N','P','T','U'] : ['A','B','C','D','H','K','N','O','P','R','S','U','W'],
};
// Per-filter display names for coded values. The checkbox value stays the raw
// code (that's what the item data holds); only the visible label changes.
const FILTER_VALUE_LABELS = {
  'Category Code': {
    A: 'Accessory',
    F: 'Furniture',
    H: 'Homeware',
    K: 'Kids',
    O: 'Office Furniture',
    S: IS_OC ? 'Service' : 'Services',
    W: 'Wall Paper & Window Décor',
  },
  'Lifestyle': LIFESTYLE_LABELS,
};
// Filters that get a text box to search within their (often long) option list.
const FILTER_SEARCHABLE = new Set(['Vendor Code', 'PUDA Desc', 'Group Desc', 'Range Name']);
// Shared with dashboard.js's own vendor-name search (Show me bar). Vendor
// Code's checkbox label always stays the code -- these two maps let a typed
// NAME find the right code's checkbox without ever displaying the name
// itself, so buyers (who must never see Vendor Name -- canSeeVendorName())
// stay just as blind to it as before.
const VENDOR_CODES = new Set(ITEMS.map(it => it['Vendor Code']).filter(Boolean));
const VENDOR_NAME_TO_CODE = (() => {
  const m = {};
  ITEMS.forEach(it => { const n = it['Vendor Name']; if(n && !m[n.toLowerCase()]) m[n.toLowerCase()] = it['Vendor Code']; });
  return m;
})();
const VENDOR_CODE_TO_NAME = (() => {
  const m = {};
  ITEMS.forEach(it => { if(it['Vendor Code'] && it['Vendor Name'] && !m[it['Vendor Code']]) m[it['Vendor Code']] = it['Vendor Name']; });
  return m;
})();
function filterValueLabel(label, val){
  const map = FILTER_VALUE_LABELS[label];
  return (map && map[val]) || (val === '' ? '(blank)' : val);
}

// Some filters group by a normalised key rather than the raw field value.
// PUDA Desc reads "<area> / <product>" — the option shows the full string but
// filtering is by the product name (everything after the "/").
function pudaProductName(v){
  const s = String(v);
  const i = s.indexOf('/');
  return i === -1 ? s.trim() : s.slice(i + 1).trim();
}
const FILTER_MATCH_KEY = { 'PUDA Desc': pudaProductName };
// Lets a "<X> Desc" filter's search box also match by "<X> Code", without
// ever showing the code itself in the filter list (PUDA Desc / PUDA Code,
// Group Desc / Group Code).
const DESC_CODE_PAIRS = { 'PUDA Desc': 'PUDA Code', 'Group Desc': 'Group Code' };
const DESC_TO_CODES = (() => {
  const out = {};
  Object.entries(DESC_CODE_PAIRS).forEach(([descField, codeField]) => {
    const map = {};
    ITEMS.forEach(it => {
      const desc = it[descField], code = it[codeField];
      (map[desc] || (map[desc] = new Set())).add(code);
    });
    out[descField] = map;
  });
  return out;
})();
function filterKey(label, val){
  const fn = FILTER_MATCH_KEY[label];
  return fn ? fn(val) : String(val);
}
const activeFilters = {};
Object.keys(FILTER_FIELD_MAP).forEach(k => activeFilters[k] = new Set());

function uniqueValues(field){
  const set = new Set(ITEMS.map(i => String(i[field])));
  return Array.from(set).sort();
}

// One small glyph per filter category — plain geometric shapes (no
// hand-drawn paths to typo), masked to a single gold tone so they read as a
// matched set rather than a rainbow of category colors.
const FILTER_ICONS = {
  'Vendor Code': '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 16 16"><polygon points="8,1 15,7 1,7"/><rect x="3" y="7" width="10" height="8"/></svg>',
  'Range Name': '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 16 16"><polygon points="1,1 9,1 15,7 9,13 1,13"/></svg>',
  'Category Code': '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 16 16"><rect x="1" y="1" width="6" height="6"/><rect x="9" y="1" width="6" height="6"/><rect x="1" y="9" width="6" height="6"/><rect x="9" y="9" width="6" height="6"/></svg>',
  'Department Desc': '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 16 16"><rect x="1" y="2" width="14" height="3"/><rect x="1" y="7" width="10" height="3"/><rect x="1" y="12" width="6" height="3"/></svg>',
  'Group Desc': '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 16 16"><circle cx="6" cy="7" r="4.2"/><circle cx="11" cy="7" r="3.4"/></svg>',
  'PUDA Desc': '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 16 16"><circle cx="8" cy="6" r="5"/><polygon points="4,9 12,9 8,15"/></svg>',
  'Current Plan Code': '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 16 16"><rect x="2" y="1" width="2" height="14"/><polygon points="4,2 14,2 11,6 14,10 4,10"/></svg>',
  'Event': '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 16 16"><rect x="1" y="3" width="14" height="12" rx="1"/><rect x="4" y="1" width="2" height="4"/><rect x="10" y="1" width="2" height="4"/></svg>',
  'Lifestyle': '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 16 16"><polygon points="8,1 10,6 15,6 11,9.5 12.5,15 8,11.5 3.5,15 5,9.5 1,6 6,6"/></svg>',
  'Price Point': '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 16 16"><polygon points="1,8 8,1 15,1 15,8 8,15"/></svg>',
};
function filterIconUrl(label){
  const svg = FILTER_ICONS[label];
  return svg ? 'data:image/svg+xml,' + encodeURIComponent(svg) : '';
}

/* Filters are dropdowns in the left rail (user, 2026-11-25: dropdowns, but kept in the
   rail): each one a button (name + how many ticked) that opens its checkbox list right
   under it, with its search box on top where it has one. Still multi-select; one open
   at a time; a click outside the rail's filters or Esc closes it. */
function renderFilterBlocks(){
  const wrap = document.getElementById('filterBlocks');
  wrap.innerHTML = '';
  Object.entries(FILTER_FIELD_MAP).forEach(([label, field]) => {
    const block = document.createElement('div');
    block.className = 'filter-block';
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'filter-btn';
    btn.setAttribute('aria-expanded', 'false');
    const iconUrl = filterIconUrl(label);
    const icon = iconUrl ? `<span class="ico" style="-webkit-mask-image:url('${iconUrl}');mask-image:url('${iconUrl}')"></span>` : '';
    btn.innerHTML = `${icon}<span class="lbl-text">${label}</span><span class="n" data-count-for="${label}"></span><span class="caret" aria-hidden="true">▾</span>`;
    btn.addEventListener('click', () => {
      const open = !block.classList.contains('open');
      closeFilterDrops();
      block.classList.toggle('open', open);
      btn.setAttribute('aria-expanded', String(open));
      if(open){ const s = block.querySelector('.filter-search'); if(s) s.focus(); }
    });
    block.appendChild(btn);
    const pop = document.createElement('div');
    pop.className = 'filter-pop';
    block.appendChild(pop);
    const optsWrap = document.createElement('div');
    optsWrap.className = 'filter-opts';

    const present = new Set(uniqueValues(field));
    const master = FULL_VALUE_LISTS[label];
    const values = master ? master : Array.from(present).sort();

    // one piece of html and one listener per list: thousands of rows built one by one slowed the site's opening
    optsWrap.innerHTML = values.map(val => `<label class="filter-opt"><input type="checkbox" data-filter="${label}" value="${escHtml(val)}"><span class="lbl">${filterValueLabel(label, val)}</span></label>`).join('');
    optsWrap.addEventListener('change', e => {
      const cb = e.target.closest('input[data-filter]');
      if(!cb) return;
      const k = filterKey(label, cb.value);
      if(cb.checked) activeFilters[label].add(k); else activeFilters[label].delete(k);
      cb.closest('.filter-opt').classList.toggle('checked', cb.checked);
      updateFilterCounts();
      updateFilterAvailability();
      renderFilterChips();
      renderGrid();
    });

    if(FILTER_SEARCHABLE.has(label)){
      const search = document.createElement('input');
      search.type = 'text';
      search.className = 'filter-search';
      search.placeholder = 'Search ' + label + '…';
      search.addEventListener('input', () => {
        const q = search.value.trim().toLowerCase();
        optsWrap.querySelectorAll('.filter-opt').forEach(row => {
          const cb = row.querySelector('input');
          let hay = (row.textContent + ' ' + (cb ? cb.value : '')).toLowerCase();
          if(DESC_TO_CODES[label] && cb){
            const codes = DESC_TO_CODES[label][cb.value];
            if(codes) hay += ' ' + Array.from(codes).join(' ').toLowerCase();
          }
          // Vendor Code's checkbox only ever shows the code -- this mixes the
          // vendor's name into what's MATCHED against (never displayed), so
          // typing "Ingenium" finds the right checkbox without buyers (who
          // must never see Vendor Name) ever seeing the name itself.
          if(label === 'Vendor Code' && cb && VENDOR_CODE_TO_NAME[cb.value]){
            hay += ' ' + VENDOR_CODE_TO_NAME[cb.value].toLowerCase();
          }
          row.classList.toggle('nomatch', q !== '' && !hay.includes(q));
        });
      });
      pop.appendChild(search);
    }

    pop.appendChild(optsWrap);
    wrap.appendChild(block);
  });
  updateFilterCounts();
  updateFilterAvailability();
}
function closeFilterDrops(){
  document.querySelectorAll('#filterBlocks .filter-block.open').forEach(b => { b.classList.remove('open'); b.querySelector('.filter-btn').setAttribute('aria-expanded', 'false'); });
}
document.addEventListener('click', e => { if(!e.target.closest || !e.target.closest('#filterBlocks .filter-block')) closeFilterDrops(); });
document.addEventListener('keydown', e => { if(e.key === 'Escape') closeFilterDrops(); });
function updateFilterCounts(){
  document.querySelectorAll('[data-count-for]').forEach(el => {
    const label = el.dataset.countFor;
    const n = activeFilters[label].size;
    el.textContent = n > 0 ? String(n) : '';
    el.closest('.filter-block').classList.toggle('set', n > 0);
  });
}

/* Active-filter chips above the grid — one per ticked option, click to remove. */
function renderFilterChips(){
  const wrap = document.getElementById('filterChips');
  if(!wrap) return;
  const checked = [...document.querySelectorAll('.filter-opt input:checked')];
  wrap.innerHTML = '';
  if(gridFocus){
    const fc = document.createElement('button');
    fc.type = 'button';
    fc.className = 'chip chip-focus';
    fc.innerHTML = '<span class="chip-k">' + (gridFocus.typed ? 'Search' : 'Focus') + '</span><span class="chip-v"></span><span class="chip-x" aria-hidden="true">&times;</span>';
    fc.querySelector('.chip-v').textContent = gridFocus.label + ' (' + gridFocus.codes.size + ')';
    fc.title = 'Remove this and show all items again';
    fc.addEventListener('click', clearGridFocus);
    wrap.appendChild(fc);
  }
  checked.forEach(cb => {
    const opt = cb.closest('.filter-opt');
    const chip = document.createElement('button');
    chip.type = 'button';
    chip.className = 'chip';
    chip.innerHTML = '<span class="chip-k">' + cb.dataset.filter + '</span>'
      + '<span class="chip-v"></span><span class="chip-x" aria-hidden="true">&times;</span>';
    chip.querySelector('.chip-v').textContent = opt.querySelector('.lbl').textContent;
    chip.title = 'Remove filter';
    chip.addEventListener('click', () => { cb.checked = false; cb.dispatchEvent(new Event('change', { bubbles: true })); });
    wrap.appendChild(chip);
  });
  gridColFilters.forEach((cf, f) => {
    const chip = document.createElement('button');
    chip.type = 'button';
    chip.className = 'chip';
    chip.innerHTML = '<span class="chip-k">Column</span><span class="chip-v"></span><span class="chip-x" aria-hidden="true">&times;</span>';
    chip.querySelector('.chip-v').textContent = cf.col.label + (cf.range ? ': ' + colfText(cf) : cf.keep.size === 1 ? ': ' + [...cf.keep][0] : ' (' + cf.keep.size + ' values)');
    chip.title = 'Remove this column filter';
    chip.addEventListener('click', () => { gridColFilters.delete(f); renderFilterChips(); renderGrid(); });
    wrap.appendChild(chip);
  });
  if(gridDatesOn()){
    const chip = document.createElement('button');
    chip.type = 'button';
    chip.className = 'chip';
    chip.innerHTML = '<span class="chip-k">Dates</span><span class="chip-v"></span><span class="chip-x" aria-hidden="true">&times;</span>';
    chip.querySelector('.chip-v').textContent = gridDatesText();
    chip.title = 'Remove the dates';
    chip.addEventListener('click', () => gridDatesSet());
    wrap.appendChild(chip);
  }
  const nColf = gridColFilters.size, dated = gridDatesOn();
  // the chips live in the Advanced filters drawer and Clear all beside its button (user, 18-Dec-2026)
  wrap.hidden = checked.length === 0 && !nColf && !gridFocus && !dated;
  document.querySelector('.ap-sec-chips').hidden = wrap.hidden;
  const box = document.getElementById('gridItemSearch'); if(box && !(gridFocus && gridFocus.typed)) box.value = '';
  const apClear = document.getElementById('apClearBtn'); if(apClear) apClear.hidden = wrap.hidden;
  // The chip row above is easy to miss (or scroll past) -- someone filtering
  // then forgetting a filter is on, and reading a thin/empty result as "no
  // data" rather than "still filtered", is the actual failure this fixes.
  // Recolor the sidebar's own Clear all too, so a filter being on is visible
  // no matter where you're looking. Collapse/Expand all sections are left
  // alone -- they're layout toggles, not filter state.
  const active = !wrap.hidden;
  const clearFiltersBtn = document.getElementById('clearFiltersBtn');
  if(clearFiltersBtn){ clearFiltersBtn.classList.toggle('filters-active-btn', active); clearFiltersBtn.hidden = !active; }
  apFilterCount();
}

// Faceted filtering: an option stays enabled only if choosing it would still
// return rows given every OTHER filter's current selection. A filter ignores
// its own selection so you can keep multi-selecting within it. Already-checked
// options never get disabled.
function itemsMatchingFiltersExcept(exceptLabel){
  return ITEMS.filter(item => {
    for(const key of Object.keys(activeFilters)){
      if(key === exceptLabel) continue;
      const sel = activeFilters[key];
      if(sel.size === 0) continue;
      if(!sel.has(filterKey(key, item[FILTER_FIELD_MAP[key]]))) return false;
    }
    return true;
  });
}
function updateFilterAvailability(){
  Object.entries(FILTER_FIELD_MAP).forEach(([label, field]) => {
    // Only *hide* options once some OTHER filter is narrowing things down.
    // With nothing else selected we keep the old look: full list, with codes
    // that simply aren't in the loaded data greyed out.
    const drivenByOthers = Object.keys(activeFilters).some(k => k !== label && activeFilters[k].size > 0);
    const available = new Set(itemsMatchingFiltersExcept(label).map(i => filterKey(label, i[field])));
    document.querySelectorAll('.filter-opt input[data-filter="' + label + '"]').forEach(cb => {
      const row = cb.closest('.filter-opt');
      const ok = available.has(filterKey(label, cb.value)) || cb.checked;
      row.classList.toggle('unavail', !ok && drivenByOthers);
      row.classList.toggle('disabled', !ok && !drivenByOthers);
      cb.disabled = !ok && !drivenByOthers;
      const tip = !ok && !drivenByOthers ? 'No items with this code in the current data' : '';
      if(row.title !== tip) row.title = tip;
    });
  });
}
document.getElementById('clearFiltersBtn').addEventListener('click', () => {
  gridFocus = null;
  gridColFilters.clear();
  Object.keys(activeFilters).forEach(k => activeFilters[k].clear());
  document.querySelectorAll('.filter-opt input').forEach(cb => { cb.checked = false; cb.closest('.filter-opt').classList.remove('checked'); });
  // Also clear whatever's typed into each filter's own search box (Vendor
  // Code, PUDA Desc, etc.) and re-show whatever rows that search had hidden —
  // otherwise "Clear all" resets the checkboxes but leaves the option list
  // still narrowed down to a stale search term.
  document.querySelectorAll('.filter-search').forEach(input => {
    input.value = '';
    input.dispatchEvent(new Event('input'));
  });
  updateFilterCounts();
  updateFilterAvailability();
  gridDatesSet();   // empties the date boxes, redraws the tags and the table
});

/* ============================================================
   INIT
   ============================================================ */
selectedItem = ITEMS[0];
if(selectedItem) renderReport(selectedItem);
renderFilterBlocks();
renderFilterChips();

/* Shadow the sticky header/frozen columns once scrolled — both axes scroll
   on the page itself now (see .grid-scroll), not inside .grid-scroll. */
(function(){
  const gs = document.querySelector('.grid-scroll');
  if(!gs) return;
  const onScroll = () => {
    gs.classList.toggle('scrolled-y', window.scrollY > 1);
    gs.classList.toggle('scrolled-x', window.scrollX > 1);
  };
  window.addEventListener('scroll', onScroll, { passive: true });
})();

/* The first applyRoute(routeFromHash()) lives at the bottom of dashboard.js,
   not here: Dashboard, Trip, PO and PO Data all need functions from that
   file, which loads after this one. */

// Phones (27-Nov-2026): the All Products / Pictures filter panel folds away under its "Filters"
// heading, so the page starts with the items; tap the heading to open or close it (CSS hides
// the blocks only below 900px, so on a laptop the heading does nothing visible).
(function(){
  const h = document.querySelector('#railAll .filters-head h2'), panel = document.getElementById('railAll');
  if(!h || !panel) return;
  h.setAttribute('role', 'button'); h.tabIndex = 0; h.setAttribute('aria-expanded', 'false');
  const flip = () => h.setAttribute('aria-expanded', String(panel.classList.toggle('m-open')));
  h.addEventListener('click', flip);
  h.addEventListener('keydown', e => { if(e.key === 'Enter' || e.key === ' '){ e.preventDefault(); flip(); } });
})();
