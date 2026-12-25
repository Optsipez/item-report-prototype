/* Search results (24-Dec-2026): the page a smart-search sentence opens when it names no page.
   The sentence's items (smart-search.js sets All Products' filters, so getFilteredItems() is the set and
   "Open in All Products" shows the same rows), then:
   1. an answer card when the sentence asks something: how many (items, or vendors / ranges / stores...), totals,
      which / top N vendors, groups or stores, X wise, by month, when it runs out, growth on last year, late /
      arriving / expired POs, "who is V1892"; "A vs B" puts two searches, or two periods, side by side;
   2. findings worked out from the numbers -- fixed checks, written as sentences, using the app's own rules
      (Reorder now / Out of stock / Overstock / Late POs come from dashCompute, the Stock Dashboard's);
   3. headline figures, units by month, breakdowns, best / slowest items and the problem lists.
   Sold follows the sentence's weeks, months and stores; net sales and margin its months and, once store-sales.js is
   in, its stores (kept by month; by store from January last year); margin leaves consignment out. "why ..." breaks a
   change in net sales into the parts that add up to it; "received in ..." shows how they sold since they arrived.
   The address is the sentence (#results=...), so a link opens the same search with the viewer's own switches. Cost follows the L-Cost switch, COGS and margin AED the
   COGS switch, vendor names Page Access ("who is V1892" names the vendor for everyone, like the Menu lookup). */
(function(){
  const E = dashEsc, I = n => dashInt(n || 0), pl = n => n === 1 ? '' : 's';
  const SPECIAL = { __whsoh: whSohValue, 'SR Qty': srQtyValue, 'Nav Stock': navStockValue, __totalRcvd: totalReceivedQty };
  const val = (it, f) => {
    if(SPECIAL[f]) return Number(SPECIAL[f](it)) || 0;
    if(smartSearch.CALC[f]) return smartSearch.value(it, f);   // worked out per item; null when there is none
    let v = cellValueForItem(it, f);
    if(v == null || v === ''){ const g = gridShown(it, f); v = g && g.v; }
    const n = Number(v) || 0;
    return f === 'Disct%' && Math.abs(n) <= 1 ? n * 100 : n;
  };
  const SUM = new Set(['SOH', 'Nav Stock', '__whsoh', 'SR Qty', 'PO-Qty', 'AVG', 'YTD Sold', '__totalRcvd', 'Lrcv Qty', '__ps', '__sk', '__net']);
  const isSum = f => SUM.has(f) || /^__(sold|stock)_\d+$/.test(f);
  const PCT = new Set(['Disct%', '__mrgpct', '__rec']);
  const fmtF = (f, v) => v == null || !Number.isFinite(v) ? '—' : PCT.has(f) ? v.toFixed(1) + '%' : f === 'Mrg 2Y' ? v.toFixed(2) : /^(SM|PM|__tim)$/.test(f) ? v.toFixed(1) + ' mo'
    : f === '__age' ? I(v) + ' mo' : f === '__lead' ? I(v) + ' days' : /FOB/.test(f) ? v.toFixed(2) : f === '__net' || (/Aed/.test(f) && !isSum(f)) ? 'AED ' + I(v) : I(v);
  const fmtU = (f, v) => fmtF(f, v) + (isSum(f) && f !== '__net' && v != null ? ' pcs' : '');
  // a 0 price or cost is no price (127 of 410 sofas, 24-Dec-2026), and discounts average over priced items, as the findings
  const priceF = f => /Aed|FOB/.test(f) && !isSum(f);
  const usable = (it, f) => { const v = val(it, f); return v != null && Number.isFinite(v) && !(priceF(f) && v <= 0) && !(f === 'Disct%' && !(val(it, 'Now (Aed)') > 0)); };
  // a figure over a set of items: totals add up, prices and percentages average, SIM / PIM / TIM are stock or PO over AVG
  function agg(items, f){
    if(!items.length) return null;
    if(f === 'SM' || f === 'PM' || f === '__tim'){ const a = items.reduce((s, it) => s + val(it, 'AVG'), 0); return a > 0 ? items.reduce((s, it) => s + (f === 'PM' ? 0 : Math.max(0, val(it, 'SOH'))) + (f === 'SM' ? 0 : val(it, 'PO-Qty')), 0) / a : null; }
    if(f === '__mrgpct'){ let n = 0, c = 0; items.forEach(it => { const s = smartSearch.salesOf(it); n += s.nNc; c += s.cNc; }); return n > 0 && c > 0 ? (n - c) / n * 100 : null; }
    const vs = items.filter(it => usable(it, f)).map(it => val(it, f));
    if(!vs.length) return null;
    const t = vs.reduce((a, b) => a + b, 0);
    return isSum(f) ? t : t / vs.length;
  }
  const canCol = f => !!smartSearch.CALC[f] || activeColumnLayout().some(e => e.field === f || (e.cols || []).some(c => c.field === f));
  const vname = c => canSeeVendorName() && VENDOR_CODE_TO_NAME[c] ? c + ' · ' + VENDOR_CODE_TO_NAME[c] : c;
  const KEY = { vendor: it => String(it['Vendor Code'] || ''), plan: it => dashPlan(it) || '(none)' };
  const keyOf = (d, it) => KEY[d] ? KEY[d](it) : smartSearch.dimVal(d, it) || '(blank)';
  const labelOf = (d, v) => d === 'vendor' ? vname(v) : d === 'plan' ? 'CPC ' + v : smartSearch.valLabel(d, v);
  const dimName = d => d === 'plan' ? 'CPC' : smartSearch.dimLabel(d) || d;
  const dimLow = d => /^[A-Z]+$/.test(dimName(d)) ? dimName(d) : dimName(d).toLowerCase();   // PUDA, CPC stay capitals
  const plural = (w, n) => n === 1 ? w : /y$/.test(w) ? w.slice(0, -1) + 'ies' : w + 's';
  const monthsText = ms => ms.length === 1 ? monthColLabel(ms[0]) : monthColLabel(ms[0]) + '–' + monthColLabel(ms[ms.length - 1]);
  // the words for "sold" and "net sales" in this search: its weeks or months, else the stats window; its stores
  function periods(Q){
    const win = statsWindow === 'all' ? 'last 13 months' : 'last ' + statsWindow + ' months + this month';
    const st = Q.stores && Q.stores.length ? Q.stores : null, ms = Q.months && Q.months.length ? monthsText(Q.months) : null, at = st ? ' at ' + st.map(smartSearch.storeName).join(', ') : '';
    return { win, per: Q.weeks ? Q.weeks.text : ms || win, sold: (Q.weeks ? Q.weeks.text : ms || win) + at, net: (ms || win) + (st ? (smartSearch.atStores(Q) ? at : ', every store') : ''), byPer: !!(Q.weeks || ms || st) };
  }
  const soldByMonth = (items, stores) => MONTH_WINDOW.map((w, i) => items.reduce((a, it) => a + (stores
    ? stores.reduce((x, s) => x + ((((BRANCH_MONTHLY_SOLD_BY_ITEM[it['Item Code']] || {})[s] || {})[String(w.year)] || [])[w.m] || 0), 0)
    : (Number(cellValueForItem(it, '__sold_' + i)) || 0)), 0));
  // per store: items and pcs in stock there (store, display and clearance), items and units sold there over the search's period
  const STORES = () => [...new Set([...(typeof UAE_STORES !== 'undefined' ? UAE_STORES : []), ...SALES_STORE_NAMES.map(s => s[0])])];
  function storeRows(items, Q){
    const rows = [];
    STORES().forEach(s => {
      smartSearch.setCur(Object.assign({}, Q, { stores: [s] }));
      const g = { k: s, n: 0, soh: 0, ns: 0, sold: 0, codes: [] };
      // sold is net, returns too (1 sofa at Barsha was −1: 1,651 against 1,650); "items sold" are the ones above 0
      items.forEach(it => { const k = smartSearch.stockAt(it, [s]), v = smartSearch.value(it, '__ps') || 0; if(k > 0){ g.n++; g.soh += k; } g.sold += v; if(v > 0) g.ns++; if(k > 0 || v > 0) g.codes.push(it['Item Code']); });
      if(g.soh > 0 || g.ns > 0) rows.push(g);
    });
    smartSearch.setCur(Q);
    return rows;
  }
  const storeTable = (rows, by, per, t = rows.reduce((a, g) => a + g[by], 0)) => {   // t: every store's, also when only the top few are listed
    return '<table class="dash-table sr-table"><thead><tr><th class="l">Store</th><th>Items in stock</th><th>Stock</th><th>Items sold</th><th>Sold · ' + E(per) + '</th><th>Share of ' + (by === 'soh' ? 'stock' : 'sold') + '</th></tr></thead><tbody>' +
      rows.map(g => '<tr><td class="l"><a href="#" data-store="' + E(g.k) + '" title="Open these items in All Products">' + E(smartSearch.storeName(g.k)) + '</a></td><td>' + I(g.n) + '</td><td>' + I(g.soh) + '</td><td>' + I(g.ns) + '</td><td>' + I(g.sold) + '</td><td>' + salesPct(g[by], t, 1) + '</td></tr>').join('') + '</tbody></table>'; };
  const poTable = (list, w) => list.length ? '<table class="dash-table sr-table"><thead><tr><th class="l">PO</th><th class="l">Vendor</th><th>Items</th><th>Units</th><th>' + (w === 'late' ? 'Late by' : w === 'soon' ? 'ETA' : 'ETD') + '</th></tr></thead><tbody>' +
    list.slice(0, 15).map(p => '<tr><td class="l"><a ' + dashPOLink(p.po) + '><b class="mono">' + E(p.po) + '</b></a></td><td class="l">' + E(vname(p.vendor)) + '</td><td>' + I(p.codes.size) + '</td><td>' + I(p.units) + '</td><td>' +
      (w === 'late' ? I(p.late) + ' days' : w === 'soon' ? E(dashDate(p.eta)) + ' · in ' + I(p.in) + ' days' : E(dashDate(p.etd)) + ' · ' + I(p.age) + ' days ago') + '</td></tr>').join('') + '</tbody></table>' : '<p class="dash-empty">None.</p>';
  const short = s => s.length > 42 ? s.slice(0, 40) + '…' : s;
  const daysOf = q => q.weeks ? Math.round((Math.min(new Date(2024, 0, 7 + 7 * q.weeks.to), WEEK_ANCHOR) - new Date(2024, 0, 1 + 7 * q.weeks.from)) / 864e5) + 1
    : q.months ? q.months.reduce((s, w) => { const last = new Date(w.year, w.m + 1, 0); return s + (last <= WEEK_ANCHOR ? last.getDate() : w.year === WEEK_ANCHOR.getFullYear() && w.m === WEEK_ANCHOR.getMonth() ? WEEK_ANCHOR.getDate() : 0); }, 0) : null;
  // Sales over time (growth, two periods) need the items no longer in the stock list too: over the stock list alone,
  // everything was up 57% on last year against the Sales Dashboard's 9% (sofas 97% against 10%). They match on
  // names only; null when the search says something they don't carry (stock, price, colour, a word...).
  const SO_DIMS = new Set(['cat', 'dept', 'group', 'sub', 'puda', 'range', 'event', 'life', 'pp', 'vendor', 'plan']);
  function salesOnlyFor(Q){
    if(typeof SALES_ONLY_ITEMS === 'undefined') return [];
    if(Q.conds.length || Q.tests.length || Q.desc.length || (Q.stores && !smartSearch.atStores(Q)) || (Q.pos && Q.pos.length) || Object.keys(Q.dims).some(d => !SO_DIMS.has(d))) return null;
    const ds = Object.entries(Q.dims).map(([d, o]) => [d, new Set(o.inc), new Set(o.exc)]);
    const v = (d, it) => d === 'vendor' ? String(it['Vendor Code'] || '').toUpperCase() : d === 'plan' ? String(it['Current Plan Code'] || '').trim().toUpperCase() : smartSearch.dimVal(d, it);
    return SALES_ONLY_ITEMS.filter(it => (!Q.grp || inCatGroup(it['Catg Code'], Q.grp)) && ds.every(([d, inc, exc]) => { const x = v(d, it); return (!inc.size || inc.has(x)) && !exc.has(x); }));
  }
  const soNote = so => so == null ? ' Items no longer in the stock list are left out (this search names figures or words they don’t carry), so it may read high.' : so.length ? ' Items no longer in the stock list count too (' + I(so.length) + '), as on the Sales Dashboard.' : '';

  /* ---------- two spans of sales per item: growth, "why", like for like (25-Dec-2026) ---------- */
  // one item's rows as [monthIdx, cons, qty, cost, net, rsp, disc]: every store (SALES_VALUES), or the stores in si
  // (STORE_SALES, which has no RSP or discount); lyRowsOf: the running month last year up to the same day
  const stIx = v => v < 0 ? -1 - v : v;
  function rowsOf(code, si){
    if(!si) return (SALES_VALUES[code] || []).map(r => [r[0], r[2], r[3], r[4], r[6], r[5], r[7]]);
    const v = STORE_SALES[code] || [], o = [];
    for(let i = 0; i < v.length; i += 5) if(si.has(stIx(v[i]))) o.push([v[i + 1], v[i] < 0, v[i + 2], v[i + 3], v[i + 4], 0, 0]);
    return o;
  }
  function lyRowsOf(code, si){
    if(!si) return ((typeof SALES_VALUES_LYTD !== 'undefined' && SALES_VALUES_LYTD[code]) || []).map(r => [-1, r[1], r[2], r[3], r[5], r[4], r[6]]);
    const v = (typeof STORE_SALES_LYTD !== 'undefined' && STORE_SALES_LYTD[code]) || [], o = [];
    for(let i = 0; i < v.length; i += 4) if(si.has(stIx(v[i]))) o.push([-1, v[i] < 0, v[i + 1], v[i + 2], v[i + 3], 0, 0]);
    return o;
  }
  const blankS = () => ({ q: 0, net: 0, nNc: 0, cNc: 0, rsp: 0, disc: 0, n: 0 });
  const addS = (b, r) => { b.q += r[2]; b.net += r[4]; b.rsp += r[5]; b.disc += r[6]; if(!r[1]){ b.nNc += r[4]; b.cNc += r[3]; } };
  const sumS = (t, b) => { ['q', 'net', 'nNc', 'cNc', 'rsp', 'disc'].forEach(k => { t[k] += b[k]; }); if(b.q > 0) t.n++; };
  const mrgS = b => b.nNc > 0 && b.cNc > 0 ? (b.nNc - b.cNc) / b.nNc * 100 : null;
  const mIdx = w => (w.year - 2024) * 12 + w.m, mLab = m => monthColLabel({ year: 2024 + Math.floor(m / 12), m: m % 12 });
  const mSpan = ms => ms.length === 1 ? mLab(ms[0]) : mLab(ms[0]) + '–' + mLab(ms[ms.length - 1]);
  // A against B for each item. o.prev: those months against as many just before. Else like for like, as the Sales
  // Dashboard: o.lfl months of this year (default January to the last sales day) against the same months last year, the
  // running month only up to the same day. At the stores named once store-sales.js covers the months, else every store;
  // o.byStore: each store's totals as well (no store named).
  function spans(items, Q, o = {}){
    const SP = salesPeriod(), run = cmpPartial();
    let ma, mb, ly = false;
    if(o.prev){ ma = o.prev.slice().sort((x, y) => x - y); const k = ma[ma.length - 1] - ma[0] + 1; mb = o.vs ? o.vs.slice().sort((x, y) => x - y) : ma.map(m => m - k); }   // o.vs: the months said ("than september")
    else { ma = (o.lfl || Array.from({ length: SP.to + 1 }, (_, i) => SP.y0 + i)).slice().sort((x, y) => x - y); mb = ma.map(m => m - 12); ly = ma.includes(run) && cmpLy() >= 0; }
    const A0 = new Set(ma), B0 = new Set(mb.filter(m => !(ly && m === run - 12))), ok = typeof STORE_SALES !== 'undefined' && mb[0] >= STORE_SALES_FROM;
    const si = Q.stores && ok ? smartSearch.storeSet(Q.stores) : null, st = o.byStore && !Q.stores && ok ? new Map() : null;
    const per = new Map(), A = blankS(), B = blankS(), mA = MONTHS.map(() => 0), mB = MONTHS.map(() => 0);
    const put = (s, k, x) => { const g = st.get(s) || [0, 0]; g[k] += x; st.set(s, g); };
    items.forEach(it => {
      const code = it['Item Code'], a = blankS(), b = blankS();
      rowsOf(code, si).forEach(r => { if(A0.has(r[0])){ addS(a, r); mA[r[0] % 12] += r[4]; } else if(B0.has(r[0])){ addS(b, r); mB[r[0] % 12] += r[4]; } });
      if(ly) lyRowsOf(code, si).forEach(r => { addS(b, r); mB[run % 12] += r[4]; });
      per.set(code, [a, b]); sumS(A, a); sumS(B, b);
      if(st){
        const v = STORE_SALES[code] || []; for(let i = 0; i < v.length; i += 5){ if(A0.has(v[i + 1])) put(stIx(v[i]), 0, v[i + 4]); else if(B0.has(v[i + 1])) put(stIx(v[i]), 1, v[i + 4]); }
        if(ly){ const w = (typeof STORE_SALES_LYTD !== 'undefined' && STORE_SALES_LYTD[code]) || []; for(let i = 0; i < w.length; i += 4) put(stIx(w[i]), 1, w[i + 3]); }
      }
    });
    const to = ly ? ' (to ' + dashDate(SALES_AS_OF).replace(/ '\d+$/, '') + ')' : '';
    return { per, A, B, mA, mB, si, st, SP, ly, la: mSpan(ma) + to, lb: mSpan(mb) + to, where: si ? 'at ' + Q.stores.map(smartSearch.storeName).join(', ') : 'every store',
      basis: o.vs ? mSpan(ma) + ' against ' + mSpan(mb) : o.prev ? mSpan(ma) + ' against the ' + (ma.length === 1 ? 'month' : ma.length + ' months') + ' before' : 'like for like: ' + mSpan(ma) + to + ' against the same days a year before' };
  }
  const stNote = Q => typeof STORE_SALES === 'undefined' ? 'Sales by store are not on the server yet (they come with the next data refresh): this is every store.' : 'Sales by store go back to ' + mLab(STORE_SALES_FROM) + ' only: this is every store.';
  const sgn = v => (v > 0.5 ? '+' : v < -0.5 ? '−' : '') + 'AED ' + I(Math.abs(v)), chg = (a, b) => b > 0 ? (a >= b ? '+' : '−') + Math.abs((a - b) / b * 100).toFixed(1) + '%' : a > 0 ? 'new' : '—';
  const shortAed = v => (v < 0 ? '−' : '+') + 'AED ' + dashCompact(Math.abs(v));

  // "why are sofa sales down": what the change in net sales is made of, each part adding up to it (25-Dec-2026). Basis,
  // said in the answer: months named (complete) against as many just before; the running month, or none named, like for
  // like on last year. Every item, also ones no longer in the stock list; every store unless one is named.
  function whyHtml(items, Q, dims, notes){
    const so = salesOnlyFor(Q), pool = items.concat(so || []), byCode = new Map(pool.map(it => [it['Item Code'], it]));
    const m0 = Q.months && Q.months.length ? Q.months.map(mIdx).filter(m => m <= SALES_LAST_MONTH) : null, ms = m0 && m0.length ? m0 : null, run = cmpPartial();
    const vs = Q.ask.vs ? Q.ask.vs.map(mIdx).filter(m => m <= SALES_LAST_MONTH) : [], vsOk = ms && vs.length && !ms.includes(run) && !vs.includes(run);
    let o = {};
    if(ms && ms.length > 12) notes.push('More than 12 months named: read as this year against the same days last year.');
    else if(vsOk) o = { prev: ms, vs };
    else if(ms && !ms.includes(run) && !Q.ask.ly) o = { prev: ms };   // "than last year": those months against the same ones a year before
    else if(ms) o = { lfl: ms };
    o.byStore = true;
    const S = spans(pool, Q, o), A = S.A, B = S.B, d = A.net - B.net;
    if(Q.ask.vs && !o.vs) notes.push('A month still running is not set against a whole one: read as ' + S.basis + '.');
    const nw = o.vs ? 'in ' + S.la : 'now', bf = o.vs ? 'in ' + S.lb : 'before';   // the months said, either way round
    if(Q.stores && !S.si) notes.push(stNote(Q));
    if(!A.net && !B.net) return big('No sales in either period', S.basis + ', ' + S.where + '.');
    const part = { both: [0, 0], now: [0, 0], was: [0, 0], none: [0, 0] };
    let oos = 0, gone = 0;
    S.per.forEach(([a, b], code) => {
      const x = a.net - b.net, k = a.q > 0 && b.q > 0 ? 'both' : a.q > 0 ? 'now' : b.q > 0 ? 'was' : 'none';
      if(k === 'none' && !x) return;
      part[k][0] += x; part[k][1]++;
      if(k === 'was'){ const it = byCode.get(code); if(it._salesOnly) gone++; else if(!((Q.stores ? smartSearch.stockAt(it, Q.stores) : val(it, 'SOH')) > 0)) oos++; }
    });
    const li = [];
    li.push(['', 'Items that sold both times: ' + sgn(part.both[0]) + ' (' + I(part.both[1]) + ' items).']);
    if(part.was[1]) li.push(['bad', 'Items that sold ' + bf + ' and not ' + nw + ': ' + sgn(part.was[0]) + ' (' + I(part.was[1]) + ' items' + (oos ? '; ' + I(oos) + ' of them out of stock now' + (Q.stores ? ' at ' + Q.stores.join(', ') : '') : '') + (gone ? '; ' + I(gone) + ' no longer in the stock list' : '') + ').']);
    if(part.now[1]) li.push(['good', (o.vs ? 'Items that sold ' + nw + ' and not ' + bf + ': ' : 'Items selling now that did not before: ') + sgn(part.now[0]) + ' (' + I(part.now[1]) + ' items).']);
    if(part.none[1]) li.push(['', 'Returns and adjustments on items with no sales either time: ' + sgn(part.none[0]) + '.']);
    if(A.q > 0 && B.q > 0){
      const pB = B.net / B.q, pA = A.net / A.q, vol = (A.q - B.q) * pB, pr = (pA - pB) * A.q;
      li.push([vol < 0 ? 'bad' : 'good', 'Units sold ' + chg(A.q, B.q) + ' (' + I(A.q) + ' against ' + I(B.q) + '): ' + sgn(vol) + ' at the earlier average of AED ' + I(pB) + ' a unit.']);
      li.push([pr < 0 ? 'bad' : 'good', 'Average net price a unit ' + chg(pA, pB) + ' (AED ' + I(pA) + ' against AED ' + I(pB) + '): ' + sgn(pr) + (A.rsp > 0 && B.rsp > 0 ? '; average discount ' + (A.disc / A.rsp * 100).toFixed(1) + '% against ' + (B.disc / B.rsp * 100).toFixed(1) + '%' : '') + '.']);
    }
    const ma = mrgS(A), mb = mrgS(B);
    if(ma != null && mb != null) li.push(['', 'Margin ' + ma.toFixed(1) + '% against ' + mb.toFixed(1) + '% (' + (ma >= mb ? '+' : '−') + Math.abs(ma - mb).toFixed(1) + ' pts, no consignment).']);
    const groupRows = dd => { const m = new Map(); pool.forEach(it => { const [a, b] = S.per.get(it['Item Code']), k = keyOf(dd, it), g = m.get(k) || { k, a: 0, b: 0 }; g.a += a.net; g.b += b.net; m.set(k, g); }); return [...m.values()]; };
    const movers = (title, rows, lab) => {
      rows.sort((x, y) => Math.abs(y.a - y.b) - Math.abs(x.a - x.b));
      const top = rows.slice(0, 8), rest = rows.slice(8), tA = rows.reduce((s, g) => s + g.a, 0), tB = rows.reduce((s, g) => s + g.b, 0);
      const r = (k, b, a, bold) => '<tr' + (bold ? ' class="sr-total"' : '') + '><td class="l">' + k + '</td><td>' + I(b) + '</td><td>' + I(a) + '</td><td>' + sgn(a - b) + '</td><td>' + chg(a, b) + '</td></tr>';
      return '<h4 class="sr-sub">' + E(title) + '</h4><table class="dash-table sr-table"><thead><tr><th class="l"></th><th>' + E(S.lb) + '</th><th>' + E(S.la) + '</th><th>Change</th><th>%</th></tr></thead><tbody>' +
        top.map(g => r(E(lab(g.k)), g.b, g.a)).join('') + (rest.length ? r('Others (' + rest.length + ')', tB - top.reduce((s, g) => s + g.b, 0), tA - top.reduce((s, g) => s + g.a, 0)) : '') + r('<b>Total</b>', tB, tA, true) + '</tbody></table>';
    };
    const dd = dims.filter(Boolean), first = dd[0] && groupRows(dd[0]).sort((x, y) => (x.a - x.b) - (y.a - y.b));
    const down = first ? first.filter(g => g.a - g.b < -0.5).slice(0, 2) : [], up = first ? first.filter(g => g.a - g.b > 0.5).slice(-2).reverse() : [];
    const say = gs => gs.map(g => labelOf(dd[0], g.k) + ' ' + shortAed(g.a - g.b)).join(', ');
    const lead = (down.length ? 'Biggest falls by ' + dimLow(dd[0]) + ': ' + say(down) : '') + (up.length ? (down.length ? '; biggest rises: ' : 'Biggest rises by ' + dimLow(dd[0]) + ': ') + say(up) : '');
    const ch = []; S.per.forEach(([a, b], code) => { if(Math.abs(a.net - b.net) >= 0.5) ch.push({ it: byCode.get(code), a: a.net, b: b.net, x: a.net - b.net }); });
    const itemT = (title, rows) => rows.length ? '<h4 class="sr-sub">' + E(title) + '</h4><table class="dash-table sr-table"><thead><tr><th></th><th class="l">Item</th><th>' + E(S.lb) + '</th><th>' + E(S.la) + '</th><th>Change</th><th>' + (Q.stores ? 'Stock at ' + E(Q.stores.join(', ')) : 'SOH') + ' now</th></tr></thead><tbody>' +
      rows.map(r => '<tr><td class="sr-pic">' + itemThumb(r.it['Item Code']) + '</td>' + dashItemCell(r.it) + '<td>' + I(r.b) + '</td><td>' + I(r.a) + '</td><td>' + sgn(r.x) + '</td><td>' + (r.it._salesOnly ? '—' : I(Q.stores ? smartSearch.stockAt(r.it, Q.stores) : val(r.it, 'SOH'))) + '</td></tr>').join('') + '</tbody></table>' : '';
    return big(B.net > 0 ? 'Net sales ' + (d >= 0 ? 'up ' : 'down ') + Math.abs(d / B.net * 100).toFixed(1) + '%' : 'Net sales ' + sgn(d), 'AED ' + I(A.net) + ' against AED ' + I(B.net) + ' (' + sgn(d) + ') · ' + E(S.basis) + ', ' + E(S.where) + '.' + E(soNote(so)) + (lead ? ' ' + E(lead) + '.' : '')) +
      '<h4 class="sr-sub">What the change is made of <span class="muted">each line adds up to it</span></h4><ul class="sr-why">' + li.map(([t, x]) => '<li class="' + t + '">' + E(x) + '</li>').join('') + '</ul>' +
      dd.map(x => movers('By ' + dimLow(x), groupRows(x), k => labelOf(x, k))).join('') +
      (S.st && S.st.size ? movers('By store', [...S.st].map(([k, g]) => ({ k: STORE_SALES_STORES[k], a: g[0], b: g[1] })), smartSearch.storeName) : '') +
      itemT('Items that fell most', ch.filter(r => r.x < 0).sort((p, q) => p.x - q.x).slice(0, 8)) + itemT('Items that rose most', ch.filter(r => r.x > 0).sort((p, q) => q.x - p.x).slice(0, 8));
  }

  // "received in November", "arrived since October": how they have sold since (25-Dec-2026), as Trip Requirement and
  // Product Review count it: sold from the receipt's month on, and Recovery % (SOH at or above the Lrcv Qty is 0%)
  // Recovery % is 0 two ways (recoveryPct): SOH still at or above the Lrcv Qty, or nothing sold since that receipt
  function rec0Of(items){
    const z = items.filter(it => smartSearch.value(it, '__rec') === 0), a = z.filter(it => sohValue(it) >= (Number(it['Lrcv Qty']) || 0)).length, b = z.length - a;
    return { n: z.length, why: a && b ? I(a) + ' with SOH still at or above the last receipt (Lrcv Qty), ' + I(b) + ' that sold nothing since it' : a ? 'SOH still at or above the last receipt (Lrcv Qty)' : 'nothing sold since the last receipt (Lrcv Date)' };
  }
  function recvHtml(items, Q){
    const rows = items.map(it => ({ it, q: Number(it['Lrcv Qty']) || 0, s: tripSoldSinceReceipt(it), soh: Math.max(0, val(it, 'SOH')), r: smartSearch.value(it, '__rec') })).filter(r => r.s != null);
    if(!rows.length) return '';
    const q = rows.reduce((a, r) => a + r.q, 0), sold = rows.reduce((a, r) => a + r.s, 0), soh = rows.reduce((a, r) => a + r.soh, 0), none = rows.filter(r => r.s <= 0), zero = rec0Of(items);
    const slow = rows.slice().sort((a, b) => (a.q > 0 ? a.s / a.q : 1e9) - (b.q > 0 ? b.s / b.q : 1e9) || b.soh - a.soh).slice(0, 10);
    return '<section class="dash-card wide sr-answer sr-recv"><h3>Since they arrived <span>received ' + E(smartSearch.dateText(Q.dates)) + '</span></h3>' +
      big(I(sold) + ' sold since they arrived' + (q > 0 ? ' · ' + (sold / q * 100).toFixed(0) + '% of the ' + I(q) + ' received' : ''), I(rows.length) + ' items · ' + I(soh) + ' pcs still in stock · ' + I(none.length) + ' item' + pl(none.length) + ' sold nothing since ' + (none.length === 1 ? 'it' : 'they') + ' arrived · ' + I(zero.n) + ' at 0% recovery' + (zero.n ? ': ' + zero.why : '') + '. Sold counts from the receipt’s month on, and the received figure is each item’s last receipt (Lrcv Qty).') +
      '<table class="dash-table sr-table"><thead><tr><th></th><th class="l">Slowest since they arrived</th><th>Received</th><th>Lrcv Qty</th><th>Sold since</th><th>Recovery %</th><th>SOH</th></tr></thead><tbody>' +
      slow.map(r => '<tr><td class="sr-pic">' + itemThumb(r.it['Item Code']) + '</td>' + dashItemCell(r.it) + '<td>' + E(r.it['Lrcv Date'] || '—') + '</td><td>' + I(r.q) + '</td><td>' + I(r.s) + '</td><td>' + (r.r == null ? '—' : r.r.toFixed(0) + '%') + '</td><td>' + I(r.soh) + '</td></tr>').join('') + '</tbody></table></section>';
  }
  const LINK_BTN = '<button type="button" class="dash-btn ghost" id="srLink" title="Copy a link to this search: it opens with each person’s own access">Copy link</button>';
  const ANS_BTN = '<button type="button" id="srAnsX" data-acc="all.export" class="dash-btn ghost btn-export" title="Download the answer and the findings as an Excel file">Export answer</button>';
  const big = (v, line) => '<div class="sr-big">' + v + '</div>' + (line ? '<p class="sr-line">' + line + '</p>' : '');

  // Export answer: the answer cards top to bottom (their lines, then each table under its own title and header) and the
  // findings by group, as one Excel sheet; figures as numbers
  function exportAnswer(root, L){
    const t = el => (el ? el.textContent : '').replace(/\s+/g, ' ').trim();
    const num = x => { const y = x.replace(/^([+−-]?)AED /, '$1').replace(/,/g, '').replace('−', '-').replace(/^\+/, ''); return /^-?\d+(\.\d+)?$/.test(y) ? +y : x; };
    const rows = [];
    root.querySelectorAll('.sr-answer').forEach(c => {
      const h = c.querySelector('h3'); rows.push([h ? h.firstChild.textContent.trim() + ': ' + L.text : L.text]);
      c.querySelectorAll('.sr-big, .sr-line, .sr-sub, .sr-why li, table').forEach(el => {
        if(el.tagName !== 'TABLE') return rows.push([t(el)]);
        el.querySelectorAll('tr').forEach(tr => rows.push([...tr.children].filter(td => !td.classList.contains('sr-pic')).map(td => num(t(td)))));
        rows.push([]);
      });
      rows.push([]);
    });
    root.querySelectorAll('.sr-fgs > div').forEach(g => { rows.push(['Findings: ' + t(g.querySelector('h4'))]); g.querySelectorAll('li').forEach(li => rows.push([t(li)])); rows.push([]); });
    const w = Math.max(2, ...rows.map(r => r.length)), header = ['Answer'].concat(Array(w - 1).fill(''));
    downloadXlsx('Search answer.xlsx', 'Answer', { title: 'Search: ' + L.text, subtitle: dashAsOfText(), header, rows, widths: header.map((_, i) => i ? 16 : 56), types: header.map((_, i) => i ? 'num' : 'text') });
  }

  function render(q){
    // a link (#results=...) carries the sentence: read with the viewer's own switches, and never a surprise download
    if(typeof q === 'string' && q && !(smartSearch.last && smartSearch.last.text === q)) smartSearch.last = { text: q, Q: smartSearch.parse(q), exported: true };
    const root = document.getElementById('resultsRoot');
    if(!root || !salesReady(root, render)) return;
    let L = smartSearch.last;
    if(!L){ let t = null; try { t = sessionStorage.getItem('ii.lastSearch'); } catch(e){} if(t) L = smartSearch.last = { text: t, Q: smartSearch.parse(t) }; }
    const edit = '<button type="button" class="dash-btn ghost" id="srEdit">Change search</button>';
    if(!L){ root.innerHTML = dashHead('Search results', 'Press Ctrl+K and type what you want to see', edit) + '<p class="dash-empty">No search yet. Try “sofas from V1892 with stock”, “how many kids items are out of stock”, “sofas vs beds” or “when will lamps run out”.</p>'; wire(root); return; }
    if(!smartSearch.ready(L.Q, () => { if(root.closest('.view').classList.contains('active')) render(); }, L.Q.vs ? [] : ['branch'])){
      root.innerHTML = dashHead('Search results', '“' + E(L.text) + '”', edit) + '<p class="dash-empty" role="status">Loading the data this search needs…</p>'; wire(root); return;
    }
    if(L.Q.vs) return renderVs(root, L, edit);
    const Q = L.Q, notes = Q.notes.slice();
    smartSearch.apply(Q, notes);
    const items = getFilteredItems(), codes = new Set(items.map(it => it['Item Code']));
    const buttons = edit + '<button type="button" class="dash-btn ghost" id="srAll">Open in All Products</button>' + (canSeeAcc('gallery') ? '<button type="button" class="dash-btn ghost" id="srPics">Pictures</button>' : '') + LINK_BTN +
      '<button type="button" id="srExport" data-acc="all.export" class="dash-btn ghost btn-export" title="Download these items as an Excel file">Export to Excel</button>' + ANS_BTN;
    const head = dashHead('Search results', '“' + E(L.text) + '” · ' + I(items.length) + ' item' + pl(items.length), buttons);
    const tags = '<div class="sr-tags">' + Q.read.map(t => '<i>' + E(t) + '</i>').join('') +
      (Q.skipped.length ? '<em class="bad">Not understood: ' + E(Q.skipped.join(', ')) + '</em>' : '') + (notes.length ? '<em class="bad">' + E(notes.join(' ')) + '</em>' : '') + '</div>', tagNotes = notes.length;
    const whoName = Q.who && VENDOR_CODE_TO_NAME[Q.who];
    const whoLine = Q.who ? '<section class="dash-card wide sr-answer"><h3>Answer <span>' + E(L.text) + '</span></h3><div class="sr-big">' + (whoName ? E(Q.who) + ' · ' + E(whoName) : 'No vendor with code ' + E(Q.who)) + '</div></section>' : '';
    if(!items.length){ root.innerHTML = head + tags + whoLine + (Q.who && !whoName ? '' : '<p class="dash-empty">No items match all of that. Remove a tag in All Products, or change the search.</p>'); wire(root); return; }

    const P = periods(Q), byPer = P.byPer, winTxt = P.win;
    const S = new Map();   // per item: sold (the search's period / stores), net sales and COGS (its months), without consignment too
    items.forEach(it => { const s = smartSearch.salesOf(it); S.set(it['Item Code'], { sold: byPer ? (smartSearch.value(it, '__ps') || 0) : val(it, 'YTD Sold'), net: s.net, cogs: s.cogs, nNc: s.nNc, cNc: s.cNc }); });
    const st = it => S.get(it['Item Code']);
    const here = it => Q.stores ? Math.max(0, smartSearch.stockAt(it)) : Math.max(0, val(it, 'SOH'));   // stock at the stores named, else SOH
    const tot = { soh: 0, po: 0, sold: 0, net: 0, cogs: 0, nNc: 0, cNc: 0, avg: 0, cost: 0, sk: 0 };
    items.forEach(it => { const s = st(it), soh = Math.max(0, val(it, 'SOH')); tot.soh += soh; tot.po += val(it, 'PO-Qty'); tot.sold += s.sold; tot.net += s.net; tot.cogs += s.cogs; tot.nNc += s.nNc; tot.cNc += s.cNc; tot.avg += val(it, 'AVG'); tot.cost += soh * val(it, 'L-Cost (Aed)'); if(Q.stores) tot.sk += here(it); });
    const lcost = canSeeLCost(), cogsOk = !salesNoCogs();
    const mrgOf = (n, c) => n > 0 && c > 0 ? (n - c) / n * 100 : null, mrg = mrgOf(tot.nNc, tot.cNc);
    const R = dashCompute(it => codes.has(it['Item Code']), l => codes.has(l[1]));
    const soldHead = byPer ? 'Sold' : ytdSoldLabel();
    const inStock = Q.stores ? I(tot.sk) + ' pcs in stock at ' + E(Q.stores.join(', ')) : I(tot.soh) + ' pcs in stock';   // a store named: its own stock, not every store's SOH

    // breakdowns: the level under the deepest one named, and vendor (CPC for one vendor)
    const H = ['cat', 'dept', 'group', 'sub', 'puda'], named = H.filter(d => Q.dims[d] && Q.dims[d].inc.length && !Q.dims[d].either);
    const deep = named.length ? named[named.length - 1] : null, next = { null: 'dept', cat: 'dept', dept: 'group', group: 'puda', sub: 'puda', puda: null }[deep];
    const oneVendor = Q.dims.vendor && Q.dims.vendor.inc.length === 1;
    const ask = Q.ask || null, askDim = ask && (ask.kind === 'by' || ask.kind === 'which') && ask.dim !== 'item' ? ask.dim : null;
    const dims = [...new Set([next, oneVendor ? 'plan' : 'vendor'].filter(d => d && d !== askDim))];
    const groups = (d, f) => {
      const m = new Map();
      items.forEach(it => { const k = keyOf(d, it); if(!m.has(k)) m.set(k, []); m.get(k).push(it); });
      return [...m].map(([k, its]) => {
        const g = { k, its, n: its.length, soh: 0, po: 0, sold: 0, net: 0, nNc: 0, cNc: 0, avg: 0 };
        its.forEach(it => { const s = st(it); g.soh += Math.max(0, val(it, 'SOH')); g.po += val(it, 'PO-Qty'); g.sold += s.sold; g.net += s.net; g.nNc += s.nNc; g.cNc += s.cNc; g.avg += val(it, 'AVG'); });
        if(f) g.f = agg(its, f);
        return g;
      });
    };
    const bdTable = (d, rows, f, lim) => {
      const top = rows.slice(0, lim || 15), rest = lim ? [] : rows.slice(15), byNet = tot.net > 0;
      if(rest.length){ const o = { k: 'Others (' + rest.length + ')', other: true, n: 0, soh: 0, po: 0, sold: 0, net: 0, nNc: 0, cNc: 0, avg: 0 }; rest.forEach(g => ['n', 'soh', 'po', 'sold', 'net', 'nNc', 'cNc', 'avg'].forEach(x => { o[x] += g[x]; })); top.push(o); }
      const extra = f && !['SOH', 'PO-Qty', 'YTD Sold', '__ps', '__net', '__mrgpct'].includes(f);
      return '<table class="dash-table sr-table"><thead><tr>' + (lim ? '<th>#</th>' : '') + '<th class="l">' + E(dimName(d)) + '</th><th>Items</th>' + (extra ? '<th>' + E(smartSearch.fieldLabel(f, Q)) + '</th>' : '') + '<th>SOH</th><th>PO Qty</th><th>' + E(soldHead) + '</th><th>Net sales</th><th>Margin %</th><th>Cover</th><th>' + (byNet ? 'Share of sales' : 'Share of sold') + '</th></tr></thead><tbody>' +
        top.map((g, i) => '<tr>' + (lim ? '<td>' + (i + 1) + '</td>' : '') + '<td class="l">' + (g.other ? E(g.k) : '<a href="#" data-open="' + E(d) + '" data-v="' + E(g.k) + '" title="Open these items in All Products">' + E(labelOf(d, g.k)) + '</a>') + '</td><td>' + I(g.n) + '</td>' + (extra ? '<td>' + (g.other ? '' : fmtF(f, g.f)) + '</td>' : '') + '<td>' + I(g.soh) + '</td><td>' + I(g.po) + '</td><td>' + I(g.sold) + '</td><td>' + I(g.net) + '</td><td>' +
          (mrgOf(g.nNc, g.cNc) == null ? '—' : mrgOf(g.nNc, g.cNc).toFixed(1) + '%') + '</td><td>' + (g.avg > 0 ? (g.soh / g.avg).toFixed(1) + ' mo' : '—') + '</td><td>' + (byNet ? salesPct(g.net, tot.net, 1) : salesPct(g.sold, tot.sold, 1)) + '</td></tr>').join('') + '</tbody></table>';
    };
    const sortG = rows => rows.sort((a, b) => (b.net - a.net) || (b.sold - a.sold));

    // 1. the answer
    let answer = '';
    const one = items.length === 1 ? items[0] : null;
    const soldSaid = Q.conds.some(c => /^(YTD Sold|__ps|__net)$/.test(c.f) || /^__sold_/.test(c.f)) || (Q.sort && /^(YTD Sold|__ps|__net|__mrgpct)$/.test(Q.sort[0])) || /\b(sold|sell|sells|selling|sale|sales|seller|sellers|bika|bikta|bikti)\b/i.test(Q.text);
    const storeMap = {};
    if(Q.who) answer = whoLine.replace(/<\/section>$/, '<p class="sr-line">' + I(items.length) + ' items · ' + inStock + ' · ' + I(tot.po) + ' on order · ' + I(tot.sold) + ' sold (' + E(P.sold) + ')</p></section>');
    else if(ask){
      let f = Q.lastField || (Q.sort && Q.sort[0]) || null;
      if(f === 'Mrg 2Y') f = '__mrgpct';   // the Mrg column holds two years' factors ("1.95, 2.10"), not one figure to add up: Margin %
      if(f && !canCol(f)){ notes.push(smartSearch.fieldLabel(f, Q) + ' is not a column you can see.'); f = null; }
      if(f === 'YTD Sold' && byPer) f = '__ps';
      if(f === 'SOH' && Q.stores) f = '__sk';
      if(ask.kind === 'count') answer = big(I(items.length) + ' item' + pl(items.length), inStock + ' · ' + I(tot.po) + ' on order · ' + I(tot.sold) + ' sold (' + E(P.sold) + ')');
      else if(ask.kind === 'total'){
        if(!f) answer = big(I(items.length) + ' items', inStock + ' · ' + I(tot.po) + ' on order · ' + I(tot.sold) + ' sold (' + E(P.sold) + ') · AED ' + I(tot.net) + ' net sales');
        else {
          const v = agg(items, f), how = isSum(f) ? 'Total ' : /^(SM|PM|__tim|__mrgpct)$/.test(f) ? '' : 'Average ', lab = E(smartSearch.fieldLabel(f, Q));
          const per = !one && isSum(f) && v != null ? v / items.length : null, oneLine = one ? E(one['Item Code'] + ' · ' + one['Description']) : '';
          // AVG is sales a month: the items' AVGs add up to the set's, and per item is shown beside it
          if(f === 'AVG') answer = big('AVG: ' + I(v) + ' a month', oneLine || 'average monthly sales of the ' + I(items.length) + ' items together · ' + per.toFixed(1) + ' a month per item');
          else if(ask.mean && per != null) answer = big('Average ' + lab + ': ' + (f === '__net' ? 'AED ' + I(per) : per.toFixed(1) + ' pcs') + ' per item', 'total ' + E(fmtU(f, v)) + ' over ' + I(items.length) + ' items');
          else {
            const n = isSum(f) || /^(SM|PM|__tim|__mrgpct)$/.test(f) ? items.length : items.filter(it => usable(it, f)).length;
            answer = big((one ? '' : how) + lab + ': ' + E(fmtU(f, v)), oneLine || 'over ' + I(n) + (n < items.length ? ' of the ' + I(items.length) + ' items (' + (priceF(f) || f === 'Disct%' ? 'those with a price' : 'those with a figure') + ')' : ' items'));
          }
        }
      } else if(ask.kind === 'which' && ask.dim === 'item'){
        const fi = f || (byPer ? '__ps' : 'YTD Sold'), asc = Q.sort && Q.sort[1] === 'asc', has = items.filter(it => usable(it, fi));
        const best = has.sort((a, b) => asc ? val(a, fi) - val(b, fi) : val(b, fi) - val(a, fi))[0];
        answer = best ? big('<a ' + dashLink(best['Item Code']) + '>' + E(best['Item Code']) + '</a> · ' + E(best['Description']), E(smartSearch.fieldLabel(fi, Q)) + ': ' + E(fmtU(fi, val(best, fi)))) : big('None', 'No item has ' + E(smartSearch.fieldLabel(fi, Q)) + '.');
      } else if(ask.kind === 'distinct'){
        const d = ask.dim;
        if(d === 'store'){
          const by = soldSaid ? 'sold' : 'soh', have = storeRows(items, Q).filter(g => g[by] > 0).sort((a, b) => b[by] - a[by]);
          have.forEach(g => { storeMap[g.k] = g.codes; });
          answer = big(I(have.length) + ' store' + pl(have.length), by === 'soh' ? 'have these items in stock (store, display and clearance stock)' : 'sold these items, ' + E(P.per)) + (have.length ? storeTable(have, by, P.per) : '');
        } else {
          const rows = sortG(groups(d)), real = rows.filter(g => !/^\((blank|none)\)$/.test(g.k));
          answer = big(I(real.length) + ' ' + E(plural(dimLow(d), real.length)), 'across ' + I(items.length) + ' items' + (rows.length > real.length ? ', plus items with no ' + E(dimLow(d)) : '') + ' · sorted by net sales') + bdTable(d, rows);
        }
      } else if(askDim === 'store'){
        const stockish = !soldSaid && (f === '__sk' || f === 'SOH' || /\b(stock|soh|inventory|maal|have|has)\b/i.test(Q.text));
        const by = soldSaid ? 'sold' : stockish ? 'soh' : 'sold', rows = storeRows(items, Q).sort((a, b) => b[by] - a[by]);
        rows.forEach(g => { storeMap[g.k] = g.codes; });
        const n = ask.n || 0, w = rows[0], t = rows.reduce((a, g) => a + g[by], 0);
        answer = !rows.length ? big('No store', 'None of these items is in stock or sold at a store.')
          : (ask.kind === 'which' ? big(n ? 'Top ' + Math.min(n, rows.length) + ' stores by ' + (by === 'soh' ? 'stock' : 'units sold') : E(smartSearch.storeName(w.k)), (n ? '1. ' + E(smartSearch.storeName(w.k)) + ': ' : '') + (by === 'soh' ? I(w.soh) + ' pcs in stock' : I(w.sold) + ' sold, ' + E(P.per)) + ' · ' + salesPct(w[by], t, 1) + ' of the stores’ ' + (by === 'soh' ? 'stock' : 'units sold')) : '') +
            storeTable(n ? rows.slice(0, n) : rows, by, P.per, t);
      } else if(askDim){
        const fi = f || null, asc = Q.sort && Q.sort[1] === 'asc', rows = groups(askDim, fi);
        if(ask.kind === 'which'){
          const by = fi || (tot.net > 0 ? '__net' : '__ps'), m = g => by === '__net' ? g.net : by === '__ps' || by === 'YTD Sold' ? g.sold : g.f;
          rows.sort((a, b) => { const x = m(a), y = m(b); return x == null ? 1 : y == null ? -1 : asc ? x - y : y - x; });
          const n = ask.n || (ask.plural ? 10 : 0), w = rows[0], mt = by === '__net' ? 'net sales' : by === '__ps' || by === 'YTD Sold' ? 'units sold' : smartSearch.fieldLabel(by, Q);
          const wv = by === '__net' ? 'AED ' + I(w.net) + ' net sales' : by === '__ps' || by === 'YTD Sold' ? I(w.sold) + ' sold' : fmtU(by, w.f);
          const share = by === '__net' ? salesPct(w.net, tot.net, 1) + ' of net sales' : by === '__ps' || by === 'YTD Sold' ? salesPct(w.sold, tot.sold, 1) + ' of units sold' : isSum(by) ? salesPct(w.f, agg(items, by), 1) + ' of all ' + smartSearch.fieldLabel(by, Q) : '';
          answer = big(n ? (asc ? 'Bottom ' : 'Top ') + Math.min(n, rows.length) + ' ' + E(plural(dimLow(askDim), Math.min(n, rows.length))) + ' by ' + E(mt) : E(labelOf(askDim, w.k)), (n ? '1. ' + E(labelOf(askDim, w.k)) + ': ' : '') + E(wv) + (share ? ' · ' + E(share) : '') + ' · ' + I(w.n) + ' items') + bdTable(askDim, rows, fi, n);
        } else answer = bdTable(askDim, sortG(rows), fi);
      } else if(ask.kind === 'month') answer = 'CHART';
      else if(ask.kind === 'runout'){
        const asOf = dashAsOf(), around = m => { const d = new Date(asOf); d.setDate(d.getDate() + Math.round(m * 30.4)); return MONTHS[d.getMonth()] + ' ' + d.getFullYear(); };
        const sell = items.filter(it => val(it, 'AVG') > 0), sohS = sell.reduce((a, it) => a + Math.max(0, val(it, 'SOH')), 0), avgS = sell.reduce((a, it) => a + val(it, 'AVG'), 0), poS = sell.reduce((a, it) => a + val(it, 'PO-Qty'), 0);
        const first = sell.filter(it => val(it, 'SOH') > 0).map(it => ({ it, c: val(it, 'SOH') / val(it, 'AVG'), cp: (val(it, 'SOH') + val(it, 'PO-Qty')) / val(it, 'AVG') })).sort((a, b) => a.c - b.c);
        const gone = sell.length - first.length, idle = items.length - sell.length, m0 = avgS > 0 ? sohS / avgS : null, m1 = avgS > 0 ? (sohS + poS) / avgS : null;
        answer = (m0 == null ? big('No sales rate', 'None of these items has an AVG, so there is no run-out date.')
          : big('About ' + m0.toFixed(1) + ' months · around ' + around(m0), 'SOH ' + I(sohS) + ' ÷ AVG ' + I(avgS) + ' a month, from ' + E(dashDate(DATA_AS_OF)) + (poS > 0 ? '. With the ' + I(poS) + ' on order: ' + m1.toFixed(1) + ' months, around ' + around(m1) : '') + '.' +
            (gone ? ' ' + I(gone) + ' selling item' + pl(gone) + (gone === 1 ? ' is' : ' are') + ' already out of stock.' : '') + (idle ? ' ' + I(idle) + ' item' + pl(idle) + ' with no AVG left out.' : ''))) +
          (first.length ? '<table class="dash-table sr-table"><thead><tr><th></th><th class="l">Runs out first</th><th>SOH</th><th>AVG</th><th>Cover</th><th>Around</th><th>PO Qty</th><th>With PO</th></tr></thead><tbody>' +
            first.slice(0, 10).map(x => '<tr><td class="sr-pic">' + itemThumb(x.it['Item Code']) + '</td>' + dashItemCell(x.it) + '<td>' + I(val(x.it, 'SOH')) + '</td><td>' + val(x.it, 'AVG').toFixed(1) + '</td><td>' + x.c.toFixed(1) + ' mo</td><td>' + around(x.c) + '</td><td>' + I(val(x.it, 'PO-Qty')) + '</td><td>' + (val(x.it, 'PO-Qty') > 0 ? x.cp.toFixed(1) + ' mo' : '—') + '</td></tr>').join('') + '</tbody></table>' : '');
      } else if(ask.kind === 'growth'){
        // like for like, as the Sales Dashboard: this year to the last sales day against the same days last year; every
        // store, or the stores named once store-sales.js is in ("dalma growth", 25-Dec-2026)
        const so = salesOnlyFor(Q), G = spans(items.concat(so || []), Q), SP = G.SP, ty = G.A, ly = G.B, mTY = G.mA, mLY = G.mB;
        if(Q.stores && !G.si) notes.push(stNote(Q));
        const gr = (a, b) => b > 0 ? (a >= b ? '+' : '−') + Math.abs((a - b) / b * 100).toFixed(1) + '%' : a > 0 ? 'new' : '—';
        const mt = mrgS(ty), ml = mrgS(ly), ch = ly.net > 0 ? (ty.net - ly.net) / ly.net * 100 : null;
        const span = MONTHS[0] + (SP.to ? '–' + MONTHS[SP.to] : '') + (G.ly ? ' (to ' + dashDate(SALES_AS_OF).replace(/ '\d+$/, '') + ')' : '');
        const tr = (k, a, b, f, g) => '<tr><td class="l">' + k + '</td><td>' + f(a) + '</td><td>' + f(b) + '</td><td>' + g + '</td></tr>';
        answer = big(ch == null ? (ty.net > 0 ? 'New this year' : 'No sales in either year') : 'Net sales ' + (ch >= 0 ? 'up ' : 'down ') + Math.abs(ch).toFixed(1) + '%', 'Like for like: ' + E(span) + ' ' + SP.cy + ' against the same days of ' + (SP.cy - 1) + ', ' + E(G.where) + '.' + E(soNote(so))) +
          '<table class="dash-table sr-table sr-vs"><thead><tr><th class="l"></th><th>' + SP.cy + '</th><th>' + (SP.cy - 1) + '</th><th>Change</th></tr></thead><tbody>' +
          tr('Net sales', ty.net, ly.net, v => 'AED ' + I(v), gr(ty.net, ly.net)) + tr('Units sold', ty.q, ly.q, I, gr(ty.q, ly.q)) + tr('Items sold', ty.n, ly.n, I, gr(ty.n, ly.n)) +
          tr('Margin % <small class="muted">no consignment</small>', mt, ml, v => v == null ? '—' : v.toFixed(1) + '%', mt == null || ml == null ? '—' : (mt >= ml ? '+' : '−') + Math.abs(mt - ml).toFixed(1) + ' pts') + '</tbody></table>' +
          '<h4 class="sr-sub">Net sales by month</h4>' + salesLineChart(MONTHS.slice(0, SP.to + 1), [{ name: String(SP.cy), color: '--chart-a', vals: mTY.slice(0, SP.to + 1) }, { name: String(SP.cy - 1), color: '--chart-b', vals: mLY.slice(0, SP.to + 1) }]);
      } else if(ask.kind === 'why') answer = whyHtml(items, Q, dims, notes);
      else if(ask.kind === 'po'){
        const w = ask.which, list = w === 'late' ? R.latePOs : w === 'soon' ? R.soonPOs : R.expired, units = list.reduce((a, p) => a + p.units, 0);
        answer = big(I(list.length) + ' PO' + pl(list.length) + ' · ' + I(units) + ' units', (w === 'late' ? 'past their ETA' : w === 'soon' ? 'arriving within 30 days' : 'still Pending 15+ days after their ETD') + ', for these items (the Stock Dashboard’s lists)' + (list.length > 15 ? '; the first 15:' : '')) + poTable(list, w);
      }
      if(answer && answer !== 'CHART') answer = '<section class="dash-card wide sr-answer"><h3>' + (ask.kind === 'why' ? 'Why' : 'Answer') + ' <span>' + E(L.text) + '</span></h3>' + answer + '</section>';
    }
    if(!answer && one){   // one item: what it is, with its picture
      answer = '<section class="dash-card wide sr-answer sr-one">' + itemThumb(one['Item Code']) + '<div>' + big('<a ' + dashLink(one['Item Code']) + '>' + E(one['Item Code']) + '</a> · ' + E(one['Description']),
        'CPC ' + E(dashPlan(one)) + ' · ' + E(vname(String(one['Vendor Code'] || ''))) + ' · Now AED ' + I(val(one, 'Now (Aed)')) + (val(one, 'Was (Aed)') > val(one, 'Now (Aed)') ? ' (was ' + I(val(one, 'Was (Aed)')) + ')' : '') + ' · received ' + E(one['Lrcv Date'] || '—') + ' · <a ' + dashLink(one['Item Code']) + '>Item Lookup</a>') + '</div></section>';
    }
    if(Q.dates && Q.dates.mode === 'lrcv' && Q.dates.from && answer !== 'CHART') answer += recvHtml(items, Q);

    // units by month (at the stores named, if any)
    const labels = MONTH_WINDOW.map(monthColLabel);
    const soldM = soldByMonth(items, Q.stores);
    const recvM = MONTH_WINDOW.map((w, i) => items.reduce((a, it) => a + (Number(cellValueForItem(it, '__stock_' + i)) || 0), 0));
    const chart = salesChartCard('Units by month', 'sold' + (Q.stores ? ' at ' + Q.stores.join(', ') : '') + ' and received, last 13 months', salesLineChart(labels, [{ name: 'Sold' + (Q.stores ? ' at ' + Q.stores.join(', ') : ''), color: '--chart-a', vals: soldM }, { name: 'Received', color: '--chart-b', vals: recvM }]));

    // 2. findings, in four groups (25-Dec-2026): fixed checks written as sentences, each by the app's own rule
    const FG = { Sales: [], Stock: [], Orders: [], Price: [] }, add = (g, t, x) => FG[g].push([t, x]);
    const W = R.W, s3 = items.reduce((a, it) => a + unitsIn(it, W.rate), 0), p3 = items.reduce((a, it) => a + unitsIn(it, W.prior), 0);
    const per = ws => MONTHS[ws[0].m] + '–' + MONTHS[ws[ws.length - 1].m], atS = Q.stores ? ' at ' + Q.stores.join(', ') : '';
    const costOf = list => list.reduce((a, it) => a + here(it) * val(it, 'L-Cost (Aed)'), 0), pcsOf = list => list.reduce((a, it) => a + here(it), 0);
    // sales
    if(p3 > 0){ const ch = (s3 - p3) / p3 * 100; add('Sales', ch >= 0 ? 'good' : 'bad', 'Units sold are ' + (ch >= 0 ? 'up ' : 'down ') + Math.abs(ch).toFixed(0) + '%: ' + I(s3) + ' in ' + per(W.rate) + ' against ' + I(p3) + ' in ' + per(W.prior) + ' (complete months, every store).'); }
    else if(s3 > 0) add('Sales', 'good', I(s3) + ' sold in ' + per(W.rate) + ', none in the 3 months before.');
    // like for like on last year, when the items no longer in the stock list can count too (else last year reads low)
    const so0 = ask && /^(growth|why)$/.test(ask.kind) ? null : salesOnlyFor(Q);
    if(so0){
      const G = spans(items.concat(so0), Q), ch = G.B.net > 0 ? (G.A.net - G.B.net) / G.B.net * 100 : null, ma = mrgS(G.A), mb = mrgS(G.B);
      if(ch != null) add('Sales', ch >= 0 ? 'good' : 'bad', 'Net sales this year are ' + (ch >= 0 ? 'up ' : 'down ') + Math.abs(ch).toFixed(1) + '% like for like: AED ' + I(G.A.net) + ' against AED ' + I(G.B.net) + ' (' + G.la.replace(/ \((to [^)]*)\)$/, ' $1') + ' against the same days a year before, ' + G.where + ')' + (ma != null && mb != null ? '; margin ' + ma.toFixed(1) + '% against ' + mb.toFixed(1) + '%' : '') + '.');
    }
    // best and weakest complete month of the 13 (the running month isn't done), this month's pace against last month's
    const runM = cmpPartial(), full = MONTH_WINDOW.map((w, i) => ({ w, v: soldM[i], m: mIdx(w) })).filter(x => x.m !== runM && x.m <= SALES_LAST_MONTH);
    if(full.length > 1 && full.some(x => x.v > 0)){ const hi = full.reduce((a, x) => x.v > a.v ? x : a), lo = full.reduce((a, x) => x.v < a.v ? x : a); add('Sales', '', 'Best month: ' + monthColLabel(hi.w) + ', ' + I(hi.v) + ' sold; weakest: ' + monthColLabel(lo.w) + ', ' + I(lo.v) + ' (complete months of the last 13' + (atS || ', every store') + ').'); }
    const ri = runM >= 0 ? MONTH_WINDOW.findIndex(w => mIdx(w) === runM) : -1;
    if(ri > 0 && (soldM[ri] > 0 || soldM[ri - 1] > 0)){
      const d = Number(SALES_AS_OF.slice(8, 10)), pw = MONTH_WINDOW[ri - 1], pd = new Date(pw.year, pw.m + 1, 0).getDate(), a = soldM[ri] / d, b = soldM[ri - 1] / pd;
      add('Sales', b > 0 ? (a >= b ? 'good' : 'bad') : '', 'This month so far: ' + I(soldM[ri]) + ' sold in ' + d + ' day' + pl(d) + ', ' + a.toFixed(1) + ' a day against ' + b.toFixed(1) + ' a day in ' + monthColLabel(pw) + (b > 0 ? ' (' + chg(a, b) + ')' : '') + atS + '.');
    }
    if(!Q.stores){ const sr = storeRows(items, Q).filter(g => g.sold > 0).sort((a, b) => b.sold - a.sold), t = sr.reduce((a, g) => a + g.sold, 0); if(sr.length > 1) add('Sales', '', 'Best store: ' + smartSearch.storeName(sr[0].k) + ', ' + salesPct(sr[0].sold, t, 0) + ' of the stores’ units sold (' + P.sold + '); ' + I(sr.length) + ' stores sold these items.'); }
    if(items.length > 5 && tot.sold > 0){ const top3 = items.map(it => st(it).sold).sort((a, b) => b - a).slice(0, 3).reduce((a, b) => a + b, 0); add('Sales', '', 'The top 3 items make ' + (top3 / tot.sold * 100).toFixed(0) + '% of units sold (' + P.sold + ').'); }
    // how few items make most of the money (80%: user, 25-Dec-2026)
    const nets = items.map(it => st(it).net).filter(v => v > 0).sort((a, b) => b - a);
    if(nets.length > 1 && tot.net > 0){ let c = 0, n = 0; while(n < nets.length && c < 0.8 * tot.net) c += nets[n++]; add('Sales', '', I(n) + ' item' + pl(n) + ' (' + salesPct(n, nets.length, 0) + ' of the ' + I(nets.length) + ' that sold) make 80% of net sales (' + P.net + ').'); }
    if(dims[0]){ const g = sortG(groups(dims[0]))[0]; if(g && (tot.net > 0 || tot.sold > 0)) add('Sales', '', 'Biggest ' + dimLow(dims[0]) + ': ' + labelOf(dims[0], g.k) + ', ' + (tot.net > 0 ? salesPct(g.net, tot.net, 0) + ' of net sales' : salesPct(g.sold, tot.sold, 0) + ' of units sold') + '.'); }
    // sold deep: the Sales Dashboard's discount bands (51-60% and up); every store, the store figures carry no discount
    if(!Q.stores && !Q.weeks && tot.net > 0){
      const ms = new Set((Q.months || smartSearch.winMonths()).map(mIdx)); let deep = 0;
      items.forEach(it => (SALES_VALUES[it['Item Code']] || []).forEach(r => { if(r[1] >= 6 && ms.has(r[0])) deep += r[6]; }));
      if(deep > 0) add('Sales', '', salesPct(deep, tot.net, 0) + ' of net sales (AED ' + I(deep) + ') were sold at more than 50% off (' + P.net + ').');
    }
    if(mrg != null) add('Sales', '', 'Margin ' + mrg.toFixed(1) + '% on AED ' + I(tot.nNc) + ' net sales without consignment (' + P.net + ').');
    if(R.risersAll.length || R.fallersAll.length) add('Sales', '', I(R.risersAll.length) + ' item' + pl(R.risersAll.length) + ' rising and ' + I(R.fallersAll.length) + ' falling (the Stock Dashboard’s Rising / Falling rules).');
    // stock
    if(tot.avg > 0) add('Stock', '', 'Stock covers ' + (tot.soh / tot.avg).toFixed(1) + ' months at the current AVG (SOH ' + I(tot.soh) + ' ÷ AVG ' + I(tot.avg) + ' a month)' + (tot.po > 0 ? '; with what is on order, ' + ((tot.soh + tot.po) / tot.avg).toFixed(1) + ' months; on order alone, ' + (tot.po / tot.avg).toFixed(1) + ' months.' : '.'));
    const dead = items.filter(it => here(it) > 0 && st(it).sold <= 0);
    if(dead.length) add('Stock', 'bad', I(dead.length) + ' item' + pl(dead.length) + ' in stock' + atS + ' sold nothing (' + P.sold + '): ' + I(pcsOf(dead)) + ' pcs' + (lcost ? ', AED ' + I(costOf(dead)) + ' at cost.' : '.'));
    // since the last delivery, as Trip Requirement counts it; Recovery %: SOH at or above the Lrcv Qty is 0%
    const since = items.filter(it => { if(!(here(it) > 0)) return false; const x = tripSoldSinceReceipt(it); return x != null && x <= 0; });
    if(since.length) add('Stock', 'bad', I(since.length) + ' item' + pl(since.length) + ' in stock' + atS + ' sold nothing since ' + (since.length === 1 ? 'its' : 'their') + ' last delivery (Lrcv Date): ' + I(pcsOf(since)) + ' pcs' + (lcost ? ', AED ' + I(costOf(since)) + ' at cost.' : '.'));
    const rec0 = rec0Of(items);
    if(rec0.n) add('Stock', 'bad', I(rec0.n) + ' item' + pl(rec0.n) + ' at 0% recovery: ' + rec0.why + '.');
    const old = items.filter(it => (it.__stkAgeSno || 0) >= 5 && here(it) > 0), oldP = pcsOf(old), stT = Q.stores ? tot.sk : tot.soh;
    if(oldP > 0) add('Stock', 'bad', I(oldP) + ' pcs' + atS + ' (' + salesPct(oldP, stT, 0) + ' of the stock) are 12 months old or more (STK Age)' + (lcost ? ', AED ' + I(costOf(old)) + ' at cost.' : '.'));
    if(!Q.stores && tot.soh > 0){
      const wh = items.reduce((a, it) => a + Math.max(0, whSohValue(it)), 0), sr = items.reduce((a, it) => a + Math.max(0, srQtyValue(it)), 0), noSt = items.filter(it => whSohValue(it) > 0 && storeStockValue(it) <= 0).length;
      if(wh + sr > 0) add('Stock', '', salesPct(wh, wh + sr, 0) + ' of the stock is in the warehouse (WH SOH ' + I(wh) + ' pcs), ' + salesPct(sr, wh + sr, 0) + ' in the stores (SR Qty ' + I(sr) + ' pcs).' + (noSt ? ' ' + I(noSt) + ' item' + pl(noSt) + ' with warehouse stock ' + (noSt === 1 ? 'has' : 'have') + ' none in any UAE store.' : ''));
    }
    const neg = items.filter(it => val(it, 'SOH') < 0);
    if(neg.length) add('Stock', 'bad', I(neg.length) + ' item' + pl(neg.length) + ' with SOH below 0 (' + I(neg.reduce((a, it) => a + val(it, 'SOH'), 0)) + ' pcs in all).');
    // new arrivals: the last 3 months (user, 25-Dec-2026)
    const cut3 = new Date(STOCK_AS_OF + 'T00:00:00'); cut3.setMonth(cut3.getMonth() - 3);
    const fresh = items.filter(it => { const d = parseLrcvDate(it['Lrcv Date']); return d && d >= cut3; });
    if(fresh.length){ const q = fresh.reduce((a, it) => a + (Number(it['Lrcv Qty']) || 0), 0), x = fresh.reduce((a, it) => a + (tripSoldSinceReceipt(it) || 0), 0); add('Stock', '', I(fresh.length) + ' item' + pl(fresh.length) + ' arrived in the last 3 months (since ' + formatDMY(cut3) + '): ' + I(q) + ' pcs in their last receipt (Lrcv Qty), ' + I(x) + ' sold since' + (q > 0 ? ' (' + salesPct(x, q, 0) + ')' : '') + '.'); }
    if(R.over.length) add('Stock', 'bad', I(R.over.length) + ' item' + (R.over.length === 1 ? ' is' : 's are') + ' overstocked or slow' + (lcost ? ', AED ' + I(R.overValue) + ' tied up at cost.' : '.'));
    // orders
    if(R.oos.length) add('Orders', 'bad', I(R.oos.length) + ' selling item' + (R.oos.length === 1 ? ' is' : 's are') + ' out of stock with nothing on order (CPC A, K, C, P).');
    if(R.reorder.length) add('Orders', '', I(R.reorder.length) + ' item' + pl(R.reorder.length) + ' would be reordered now (the Stock Dashboard’s Reorder now rules).');
    if(R.latePOs.length) add('Orders', 'bad', I(R.latePOs.length) + ' PO' + (R.latePOs.length === 1 ? ' is' : 's are') + ' past ETA with these items, ' + I(R.lateUnits) + ' units.');
    if(R.soonPOs.length) add('Orders', 'good', I(R.soonPOs.length) + ' PO' + pl(R.soonPOs.length) + ' with these items arriv' + (R.soonPOs.length === 1 ? 'es' : 'e') + ' within 30 days, ' + I(R.soonUnits) + ' units.');
    if(R.expired.length) add('Orders', 'bad', I(R.expired.length) + ' PO' + (R.expired.length === 1 ? ' is' : 's are') + ' still Pending 15+ days after ETD, ' + I(R.expired.reduce((a, p) => a + p.units, 0)) + ' units.');
    const idle = items.filter(it => val(it, 'PO-Qty') > 0 && val(it, 'YTD Sold') <= 0);
    if(idle.length) add('Orders', 'bad', I(idle.length) + ' item' + pl(idle.length) + ' on order sold nothing (' + P.win + '): ' + I(idle.reduce((a, it) => a + val(it, 'PO-Qty'), 0)) + ' pcs on order.');
    // price
    const dItems = items.filter(it => val(it, 'Now (Aed)') > 0);
    if(dItems.length) add('Price', '', 'Average discount ' + (dItems.reduce((a, it) => a + val(it, 'Disct%'), 0) / dItems.length).toFixed(1) + '% (Was to Now) over ' + I(dItems.length) + ' priced items.');
    const TS = smartSearch.TEST, bc = lcost ? items.filter(TS.belowcost[0]).length : 0, np = items.filter(TS.noprice[0]).length;
    if(bc) add('Price', 'bad', I(bc) + ' item' + pl(bc) + ' priced below landed cost (Now under L-Cost).');
    if(np) add('Price', 'bad', I(np) + ' item' + pl(np) + ' with no price (Now and Was both 0).');
    if(canSeeFob()){
      const up = [], dn = [];
      items.forEach(it => { const l = Number(it['Latest FOB Cost']) || 0, p = Number(it['Previous FOB Cost']) || 0; if(l > 0 && p > 0 && l !== p) (l > p ? up : dn).push((l - p) / p * 100); });
      const av = a => Math.abs(a.reduce((x, y) => x + y, 0) / a.length).toFixed(1) + '%';
      if(up.length || dn.length) add('Price', '', 'FOB ' + [up.length ? 'up on ' + I(up.length) + ' item' + pl(up.length) + ' (average +' + av(up) + ')' : '', dn.length ? 'down on ' + I(dn.length) + ' item' + pl(dn.length) + ' (average −' + av(dn) + ')' : ''].filter(Boolean).join(', ') + ': latest against previous FOB.');
    }
    const fgs = Object.entries(FG).filter(([, l]) => l.length);
    const finds = fgs.length ? '<section class="dash-card wide sr-finds"><h3>Findings <span>worked out from the numbers</span></h3><div class="sr-fgs">' +
      fgs.map(([g, l]) => '<div><h4>' + g + '</h4><ul>' + l.map(([t, x]) => '<li class="' + t + '">' + E(x) + '</li>').join('') + '</ul></div>').join('') + '</div></section>' : '';

    // 3. figures, breakdowns, items, problem lists
    const kpis = '<div class="dash-kpis">' + salesKpi('Items', I(items.length), items.length === consItemsFor(gridCons).length ? 'everything' : 'matching the search') +
      salesKpi('SOH', I(tot.soh), Q.stores ? 'pcs in stock, every store' : 'pcs in stock') + (Q.stores ? salesKpi('Stock at ' + Q.stores.join(', '), I(tot.sk), 'pcs, with display and clearance') : '') + salesKpi('PO Qty', I(tot.po), 'pcs on order') + salesKpi(soldHead, I(tot.sold), P.sold) +
      salesKpi('Net sales', dashCompact(tot.net), P.net, '', 'AED ' + I(tot.net)) + salesKpi('Margin %', mrg == null ? '—' : mrg.toFixed(1) + '%', (cogsOk ? 'AED ' + dashCompact(tot.nNc - tot.cNc) + ' margin, ' : '') + 'no consignment') +
      (lcost ? salesKpi('Stock at cost', dashCompact(tot.cost), 'SOH × L-Cost', '', 'AED ' + I(tot.cost)) : '') + salesKpi('Cover', tot.avg > 0 ? (tot.soh / tot.avg).toFixed(1) + ' mo' : '—', 'SOH ÷ AVG') + '</div>';
    const bds = dims.map(d => '<section class="dash-card wide"><h3>By ' + E(dimLow(d)) + ' <span>sorted by net sales · click a name to open its items</span></h3>' + bdTable(d, sortG(groups(d))) + '</section>').join('');
    const atHead = Q.stores ? '<th>At ' + E(Q.stores.join(', ')) + '</th>' : '';
    const itemRows = list => list.length ? '<table class="dash-table sr-table"><thead><tr><th></th><th class="l">Item</th><th>CPC</th><th>SOH</th>' + atHead + '<th>PO</th><th>' + E(soldHead) + '</th><th>AVG</th></tr></thead><tbody>' +
      list.slice(0, 10).map(it => '<tr><td class="sr-pic">' + itemThumb(it['Item Code']) + '</td>' + dashItemCell(it) + dashPlanCell(it) + '<td>' + I(val(it, 'SOH')) + '</td>' + (Q.stores ? '<td>' + I(here(it)) + '</td>' : '') + '<td>' + I(val(it, 'PO-Qty')) + '</td><td>' + I(st(it).sold) + '</td><td>' + (+val(it, 'AVG')).toFixed(1) + '</td></tr>').join('') + '</tbody></table>' : '<p class="dash-empty">None.</p>';
    const best = items.filter(it => st(it).sold > 0).sort((a, b) => st(b).sold - st(a).sold);
    const slow = items.filter(it => here(it) > 0 && st(it).sold > 0).sort((a, b) => st(a).sold - st(b).sold || here(b) - here(a));
    const deadSorted = dead.slice().sort((a, b) => here(b) * (val(b, 'L-Cost (Aed)') || 1) - here(a) * (val(a, 'L-Cost (Aed)') || 1));
    const card = (title, sub, list, key) => '<section class="dash-card"><h3>' + E(title) + ' <span>' + E(sub) + '</span></h3>' + itemRows(list) + (list.length > 10 ? '<button type="button" class="dash-btn ghost sr-more" data-list="' + key + '">Open all ' + I(list.length) + ' in All Products</button>' : '') + '</section>';
    const lists = { best, slow, dead: deadSorted, oos: R.oos.map(x => x.it), reorder: R.reorder.map(x => x.it), over: R.over.map(x => x.it) };
    const LIST_NAME = { best: 'Best sellers', slow: 'Slowest sellers', dead: 'In stock, no sales', oos: 'Out of stock, no PO', reorder: 'Reorder now', over: 'Overstock / slow' };
    const problems = '<div class="dash-grid">' + card('Out of stock, no PO', 'selling, CPC A/K/C/P', lists.oos, 'oos') + card('Reorder now', 'the Stock Dashboard’s rules', lists.reorder, 'reorder') +
      card('Overstock / slow', 'CPC A/K/C/P, aged stock', lists.over, 'over') + '<section class="dash-card"><h3>Late POs <span>past ETA</span></h3>' + poTable(R.latePOs.slice(0, 10), 'late') + '</section></div>';

    if(answer === 'CHART') answer = chart.replace('dash-card', 'dash-card wide sr-answer').replace('<h3>Units by month', '<h3>Answer: units by month');
    root.innerHTML = head + tags + answer + kpis + finds +
      '<div class="dash-grid">' + (ask && ask.kind === 'month' ? '' : chart.replace('dash-card', 'dash-card wide')) + bds + '</div>' +
      '<h2 class="sr-h">Items</h2><div class="dash-grid">' + card('Best sellers', P.sold, best, 'best') + card('Slowest sellers', 'in stock, fewest sold', slow, 'slow') + card('In stock, no sales', P.sold, deadSorted, 'dead') + '</div>' +
      '<h2 class="sr-h">Needs attention</h2>' + problems;
    if(notes.length > tagNotes) root.querySelector('.sr-tags').insertAdjacentHTML('beforeend', '<em class="bad">' + E(notes.slice(tagNotes).join(' ')) + '</em>');   // only the ones added after the tags
    if(!root.querySelector('.sr-answer, .sr-finds li')){ const b = root.querySelector('#srAnsX'); if(b) b.remove(); }
    wire(root, L);
    root.querySelectorAll('[data-open]').forEach(a => a.addEventListener('click', e => {
      e.preventDefault();
      const d = a.dataset.open, v = a.dataset.v;
      openGridFocus(dimName(d) + ': ' + labelOf(d, v), items.filter(it => keyOf(d, it) === v).map(it => it['Item Code']));
    }));
    root.querySelectorAll('[data-store]').forEach(a => a.addEventListener('click', e => { e.preventDefault(); openGridFocus('Store: ' + smartSearch.storeName(a.dataset.store), storeMap[a.dataset.store] || []); }));
    root.querySelectorAll('.sr-more').forEach(b => b.addEventListener('click', () => openGridFocus(LIST_NAME[b.dataset.list], lists[b.dataset.list].map(it => it['Item Code']))));
  }

  // "sofas vs beds", "V1892 vs V0742", "November vs October": two searches (or two periods) side by side
  function renderVs(root, L, edit){
    const Q = L.Q, V = Q.vs, A = V.A, B = V.B, notes = [];
    const setOf = q => { smartSearch.apply(q, notes); return getFilteredItems(); };
    let a = setOf(A), b = setOf(B);
    const so = V.kind === 'period' ? salesOnlyFor(A) : [];
    if(V.kind === 'period'){ const u = new Map(a.concat(b).map(it => [it['Item Code'], it])); a = b = [...u.values()].concat(so || []); }   // the same items in both periods
    const union = [...new Set(a.concat(b).filter(it => !it._salesOnly).map(it => it['Item Code']))];
    // All Products / Pictures / Export: both sides, with the settings they share
    const U = smartSearch.parse(''); U.window = A.window; U.cons = A.cons; U.grp = A.grp === B.grp ? A.grp : null;
    smartSearch.apply(U, []);
    gridFocus = { label: 'Search: ' + L.text, codes: new Set(union) }; gridPage = 0; renderFilterChips();
    const fig = (q, items) => {
      smartSearch.setCur(q);
      const byPer = !!(q.weeks || q.months || q.stores), f = { n: items.length, soh: 0, sk: q.stores ? 0 : null, skc: q.stores ? 0 : null, po: 0, sold: 0, ns: 0, net: 0, nNc: 0, cNc: 0, cost: 0, avg: 0, by: new Map(), weeks: !!q.weeks };
      items.forEach(it => { const s = smartSearch.salesOf(it), u = byPer ? (smartSearch.value(it, '__ps') || 0) : val(it, 'YTD Sold');
        f.sold += u; if(u > 0) f.ns++; f.net += s.net; f.nNc += s.nNc; f.cNc += s.cNc; f.by.set(it['Item Code'], u);
        if(it._salesOnly) return;   // sales only: no stock figures
        const soh = Math.max(0, val(it, 'SOH')); f.soh += soh; f.po += val(it, 'PO-Qty'); f.cost += soh * val(it, 'L-Cost (Aed)'); f.avg += val(it, 'AVG'); if(q.stores){ const k = Math.max(0, smartSearch.stockAt(it)); f.sk += k; f.skc += k * val(it, 'L-Cost (Aed)'); } });
      f.mrg = f.nNc > 0 && f.cNc > 0 ? (f.nNc - f.cNc) / f.nNc * 100 : null;
      f.P = periods(q);
      return f;
    };
    const fa = fig(A, a), fb = fig(B, b);
    smartSearch.setCur(U);
    const la = V.kind === 'period' ? Q.when[0] : (Q.read[0] || 'A').replace(/^A: /, ''), lb = V.kind === 'period' ? Q.when[1] : (Q.read[1] || 'B').replace(/^B: /, '');
    const dif = (x, y, pts) => x == null || y == null ? '—' : pts ? (x >= y ? '+' : '−') + Math.abs(x - y).toFixed(1) + ' pts' : y ? (x >= y ? '+' : '−') + Math.abs((x - y) / y * 100).toFixed(1) + '%' : x ? 'new' : '—';
    const T = [], row = (k, x, y, f, pts) => T.push('<tr><td class="l">' + k + '</td><td>' + (x == null ? '—' : E(f(x))) + '</td><td>' + (y == null ? '—' : E(f(y))) + '</td><td>' + dif(x, y, pts) + '</td></tr>');
    const money = v => 'AED ' + I(v), pc = v => v.toFixed(1) + '%', mo = v => v.toFixed(1) + ' mo';
    // a store named: its own stock beside SOH, which is every store's ("dalma vs barsha" showed 762,420 pcs for Dalma, 24-Dec-2026)
    const atSt = A.stores || B.stores, onlySt = V.kind === 'names' && A.stores && B.stores && JSON.stringify([A.dims, A.desc, A.tests]) === JSON.stringify([B.dims, B.desc, B.tests]);   // "dalma vs barsha"
    if(V.kind === 'names'){ row('Items', fa.n, fb.n, I); if(atSt) row('Stock at the store <small class="muted">with display and clearance</small>', fa.sk, fb.sk, I); if(!onlySt){ row('SOH' + (atSt ? ' <small class="muted">every store</small>' : ''), fa.soh, fb.soh, I); row('PO Qty', fa.po, fb.po, I); } }
    row('Units sold', fa.sold, fb.sold, I);
    const dA = V.kind === 'period' && daysOf(A), dB = V.kind === 'period' && daysOf(B);
    if(dA && dB && dA !== dB) row('Units a day <small class="muted">' + dA + ' days against ' + dB + '</small>', fa.sold / dA, fb.sold / dB, v => v.toFixed(1));
    row('Items sold', fa.ns, fb.ns, I);
    row('Net sales', fa.weeks ? null : fa.net, fb.weeks ? null : fb.net, money);
    row('Margin % <small class="muted">no consignment</small>', fa.weeks ? null : fa.mrg, fb.weeks ? null : fb.mrg, pc, true);
    if(V.kind === 'names'){
      if(canSeeLCost()){ if(atSt) row('Stock at the store at cost', fa.skc, fb.skc, money); if(!onlySt) row('Stock at cost' + (atSt ? ' <small class="muted">every store</small>' : ''), fa.cost, fb.cost, money); }
      if(!onlySt) row('Cover <small class="muted">SOH ÷ AVG</small>', fa.avg > 0 ? fa.soh / fa.avg : null, fb.avg > 0 ? fb.soh / fb.avg : null, mo);
    }
    const same = fa.P.sold === fb.P.sold;
    const how = V.kind === 'period' ? 'The same ' + I(a.length) + ' items in both periods, every store unless one is named' + (fa.weeks || fb.weeks ? '; net sales and margin are kept by month, so not for weeks' : '') + '. Change: the first against the second.' + soNote(so)
      : 'Sold over ' + (same ? fa.P.sold : fa.P.sold + ' (A) and ' + fb.P.sold + ' (B)') + (fa.weeks || fb.weeks ? '; net sales and margin are kept by month, so not for weeks' : '; net sales over ' + (fa.P.net === fb.P.net ? fa.P.net : fa.P.net + ' and ' + fb.P.net)) + '. Change: A against B.';
    // Compare page: both sides one name in the same field
    const cmpPick = q => {
      const ds = Object.entries(q.dims).filter(([, o]) => o.inc.length);
      if(ds.length !== 1 || q.conds.length || q.tests.length || q.desc.length || q.stores) return null;
      const [d, o] = ds[0], C = CMP_DIMS.find(x => x[0] === d && x[2]); if(!C || o.inc.length !== 1 || o.exc.length) return null;
      const raw = new Set(STOCK_ITEMS_ALL.filter(it => d === 'vendor' ? String(it['Vendor Code']).toUpperCase() === o.inc[0] : smartSearch.dimVal(d, it) === o.inc[0]).map(C[2]));
      return raw.size === 1 ? { d, v: [...raw][0] } : null;
    };
    const pa = V.kind === 'names' && cmpPick(A), pb = pa && cmpPick(B), toCmp = pa && pb && pa.d === pb.d && pa.v !== pb.v && canSeeAcc('compare') && canSeeAcc('compare.d.' + pa.d);
    const buttons = edit + (toCmp ? '<button type="button" class="dash-btn ghost" id="srCmp">Open in Compare</button>' : '') + '<button type="button" class="dash-btn ghost" id="srAll">Open in All Products</button>' + (canSeeAcc('gallery') ? '<button type="button" class="dash-btn ghost" id="srPics">Pictures</button>' : '') + LINK_BTN +
      '<button type="button" id="srExport" data-acc="all.export" class="dash-btn ghost btn-export" title="Download both sides’ items as an Excel file">Export to Excel</button>' + ANS_BTN;
    const head = dashHead('Search results', '“' + E(L.text) + '” · ' + (V.kind === 'period' ? I(a.length) + ' item' + pl(a.length) : I(a.length) + ' against ' + I(b.length) + ' items'), buttons);
    const allNotes = [...new Set(Q.notes.concat(notes))];
    const tags = '<div class="sr-tags">' + Q.read.map(t => '<i>' + E(t) + '</i>').join('') + (Q.skipped.length ? '<em class="bad">Not understood: ' + E(Q.skipped.join(', ')) + '</em>' : '') + (allNotes.length ? '<em class="bad">' + E(allNotes.join(' ')) + '</em>' : '') + '</div>';
    const card = '<section class="dash-card wide sr-answer"><h3>' + (V.kind === 'period' ? 'Two periods' : 'Side by side') + ' <span>' + E(L.text) + '</span></h3>' +
      '<table class="dash-table sr-table sr-vs"><thead><tr><th class="l"></th><th>' + E(short(la)) + '</th><th>' + E(short(lb)) + '</th><th>Change</th></tr></thead><tbody>' + T.join('') + '</tbody></table><p class="sr-line">' + E(how) + '</p></section>';
    const chart = V.kind === 'names' ? '<div class="dash-grid">' + salesChartCard('Units sold by month', 'last 13 months', salesLineChart(MONTH_WINDOW.map(monthColLabel), [{ name: short(la), color: '--chart-a', vals: soldByMonth(a, A.stores) }, { name: short(lb), color: '--chart-b', vals: soldByMonth(b, B.stores) }])).replace('dash-card', 'dash-card wide') + '</div>' : '';
    let moves = '';
    if(V.kind === 'period'){
      const ch = a.map(it => ({ it, x: fa.by.get(it['Item Code']) || 0, y: fb.by.get(it['Item Code']) || 0 })).filter(r => r.x !== r.y).sort((p, q) => Math.abs(q.x - q.y) - Math.abs(p.x - p.y)).slice(0, 10);
      moves = '<div class="dash-grid"><section class="dash-card wide"><h3>Biggest changes <span>units sold, ' + E(la) + ' against ' + E(lb) + '</span></h3>' + (ch.length ? '<table class="dash-table sr-table"><thead><tr><th></th><th class="l">Item</th><th>' + E(la) + '</th><th>' + E(lb) + '</th><th>Change</th></tr></thead><tbody>' +
        ch.map(r => '<tr><td class="sr-pic">' + itemThumb(r.it['Item Code']) + '</td>' + dashItemCell(r.it) + '<td>' + I(r.x) + '</td><td>' + I(r.y) + '</td><td>' + (r.x > r.y ? '+' : '−') + I(Math.abs(r.x - r.y)) + '</td></tr>').join('') + '</tbody></table>' : '<p class="dash-empty">Every item sold the same in both.</p>') + '</section></div>';
    }
    const bestOf = (its, f) => its.filter(it => (f.by.get(it['Item Code']) || 0) > 0).sort((x, y) => f.by.get(y['Item Code']) - f.by.get(x['Item Code']));
    const list = (title, its, f, q) => '<section class="dash-card"><h3>Best sellers <span>' + E(short(title)) + '</span></h3>' + (its.length ? '<table class="dash-table sr-table"><thead><tr><th></th><th class="l">Item</th><th>CPC</th><th>SOH</th>' + (q.stores ? '<th>At ' + E(q.stores.join(', ')) + '</th>' : '') + '<th>Sold</th></tr></thead><tbody>' +
      its.slice(0, 10).map(it => '<tr><td class="sr-pic">' + itemThumb(it['Item Code']) + '</td>' + dashItemCell(it) + dashPlanCell(it) + '<td>' + (it._salesOnly ? '—' : I(val(it, 'SOH'))) + '</td>' + (q.stores ? '<td>' + (it._salesOnly ? '—' : I(Math.max(0, smartSearch.stockAt(it, q.stores)))) + '</td>' : '') + '<td>' + I(f.by.get(it['Item Code'])) + '</td></tr>').join('') + '</tbody></table>' : '<p class="dash-empty">Nothing sold.</p>') + '</section>';
    root.innerHTML = head + tags + card + chart + moves + '<h2 class="sr-h">Items</h2><div class="dash-grid">' + list(la, bestOf(a, fa), fa, A) + list(lb, bestOf(b, fb), fb, B) + '</div>';
    wire(root, L);
    const c = root.querySelector('#srCmp');
    if(c) c.addEventListener('click', () => { cmp.dim = pa.d; cmp.picks = [{ v: pa.v, slot: 0 }, { v: pb.v, slot: 1 }]; cmp.auto = false; cmp.scope = { ...DASH_SCOPE_DEFAULTS }; navigate('compare'); });
  }
  function wire(root, L){
    const on = (id, f) => { const b = root.querySelector('#' + id); if(b) b.addEventListener('click', f); };
    on('srEdit', () => { document.getElementById('navSearchBtn').click(); const i = document.getElementById('pageSearchInput'); if(smartSearch.last){ i.value = smartSearch.last.text; i.dispatchEvent(new Event('input')); } });
    on('srAll', () => navigate('products'));
    on('srPics', () => navigate('pictures'));
    on('srExport', () => withExportPassword(gridExport, 'all.export'));
    on('srAnsX', () => withExportPassword(() => exportAnswer(root, L), 'all.export'));
    on('srLink', () => {   // the sentence is the address: whoever opens it sees it with their own switches
      const u = location.href.split('#')[0] + '#results=' + encodeURIComponent(L.text), ok = () => uiToast('Link copied. Whoever opens it sees this search with their own access.');
      const old = () => { const t = document.createElement('textarea'); t.value = u; t.style.position = 'fixed'; t.style.opacity = '0'; document.body.appendChild(t); t.select(); let r = false; try { r = document.execCommand('copy'); } catch(e){} t.remove(); if(r) ok(); else window.prompt('Copy this link:', u); };
      if(navigator.clipboard && window.isSecureContext) navigator.clipboard.writeText(u).then(ok, old); else old();
    });
    fitWire(root);
    if(!root.dataset.tips){ root.dataset.tips = '1'; salesWireTips(root); }
    // "export sofas vs beds to excel": once, after the page is drawn
    if(L && (L.Q.export || (L.Q.vs && (L.Q.vs.A.export || L.Q.vs.B.export))) && !L.exported && canSeeAcc('all.export')){ L.exported = true; setTimeout(() => withExportPassword(gridExport, 'all.export'), 300); }
  }
  window.renderSearchResults = render;
  // a link opened in a new tab: the first route ran before this file was in
  const v = document.getElementById('viewResults');
  if(v && v.classList.contains('active')) render(routeFromHash().q);
})();
