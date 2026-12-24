/* Search results (24-Dec-2026): the page a smart-search sentence opens when it names no page.
   The sentence's items (smart-search.js sets All Products' filters, so getFilteredItems() is the set and
   "Open in All Products" shows the same rows), then:
   1. an answer card when the sentence asks something ("how many", "total stock", "which vendor sells most",
      "vendor wise", "by month");
   2. findings worked out from the numbers -- fixed checks, written as sentences, using the app's own rules
      (Reorder now / Out of stock / Overstock / Late POs come from dashCompute, the Stock Dashboard's);
   3. headline figures, units by month, breakdowns, best / slowest items and the problem lists.
   Cost figures follow the L-Cost switch, COGS the COGS switch, vendor names Page Access. */
(function(){
  const E = dashEsc, I = n => dashInt(n || 0);
  const SPECIAL = { __whsoh: whSohValue, 'SR Qty': srQtyValue, 'Nav Stock': navStockValue, __totalRcvd: totalReceivedQty };
  const val = (it, f) => {
    if(SPECIAL[f]) return Number(SPECIAL[f](it)) || 0;
    let v = cellValueForItem(it, f);
    if(v == null || v === ''){ const g = gridShown(it, f); v = g && g.v; }
    const n = Number(v) || 0;
    return f === 'Disct%' && Math.abs(n) <= 1 ? n * 100 : n;
  };
  const SUM = new Set(['SOH', 'Nav Stock', '__whsoh', 'SR Qty', 'PO-Qty', 'AVG', 'YTD Sold', '__totalRcvd', 'Lrcv Qty']);
  const isSum = f => SUM.has(f) || /^__(sold|stock)_\d+$/.test(f);
  const UNIT = f => isSum(f) ? ' pcs' : f === 'Disct%' ? '%' : f === 'SM' || f === 'PM' ? ' months' : '';
  const fmtF = (f, v) => v == null ? '—' : f === 'Disct%' ? v.toFixed(1) + '%' : f === 'Mrg 2Y' ? v.toFixed(2) : f === 'SM' || f === 'PM' ? v.toFixed(1) : /Aed|FOB/.test(f) && !isSum(f) ? 'AED ' + I(v) : I(v);
  // a figure over a set of items: totals add up, prices and percentages average, SIM / PIM are stock or PO over AVG
  function agg(items, f){
    if(!items.length) return null;
    if(f === 'SM' || f === 'PM'){ const a = items.reduce((s, it) => s + val(it, 'AVG'), 0); return a > 0 ? items.reduce((s, it) => s + Math.max(0, val(it, f === 'SM' ? 'SOH' : 'PO-Qty')), 0) / a : null; }
    const t = items.reduce((s, it) => s + val(it, f), 0);
    return isSum(f) ? t : t / items.length;
  }
  const canCol = f => activeColumnLayout().some(e => e.field === f || (e.cols || []).some(c => c.field === f));
  const vname = c => canSeeVendorName() && VENDOR_CODE_TO_NAME[c] ? c + ' · ' + VENDOR_CODE_TO_NAME[c] : c;
  const KEY = { vendor: it => String(it['Vendor Code'] || ''), plan: it => dashPlan(it) || '(none)' };
  const keyOf = (d, it) => KEY[d] ? KEY[d](it) : smartSearch.dimVal(d, it) || '(blank)';
  const labelOf = (d, v) => d === 'vendor' ? vname(v) : d === 'plan' ? 'CPC ' + v : smartSearch.valLabel(d, v);
  const dimName = d => d === 'plan' ? 'CPC' : smartSearch.dimLabel(d) || d;
  const dimLow = d => /^[A-Z]+$/.test(dimName(d)) ? dimName(d) : dimName(d).toLowerCase();   // PUDA, CPC stay capitals

  function render(){
    const root = document.getElementById('resultsRoot');
    if(!root || !salesReady(root, render)) return;
    let L = smartSearch.last;
    if(!L){ let t = null; try { t = sessionStorage.getItem('ii.lastSearch'); } catch(e){} if(t) L = smartSearch.last = { text: t, Q: smartSearch.parse(t) }; }
    const edit = '<button type="button" class="dash-btn ghost" id="srEdit">Change search</button>';
    if(!L){ root.innerHTML = dashHead('Search results', 'Press Ctrl+K and type what you want to see', edit) + '<p class="dash-empty">No search yet. Try “sofas from V1892 with stock”, “how many kids items are out of stock” or “which vendor sells most lighting”.</p>'; wire(root); return; }
    const Q = L.Q, notes = Q.notes.slice();
    smartSearch.apply(Q, notes);
    const items = getFilteredItems(), codes = new Set(items.map(it => it['Item Code']));
    const head = dashHead('Search results', '“' + E(L.text) + '” · ' + I(items.length) + ' item' + (items.length === 1 ? '' : 's'),
      edit + '<button type="button" class="dash-btn ghost" id="srAll">Open in All Products</button>' + (canSeeAcc('gallery') ? '<button type="button" class="dash-btn ghost" id="srPics">Pictures</button>' : '') +
      '<button type="button" id="srExport" data-acc="all.export" class="dash-btn ghost btn-export" title="Download these items as an Excel file">Export to Excel</button>');
    const tags = '<div class="sr-tags">' + Q.read.map(t => '<i>' + E(t) + '</i>').join('') +
      (Q.skipped.length ? '<em class="bad">Not understood: ' + E(Q.skipped.join(', ')) + '</em>' : '') + (notes.length ? '<em class="bad">' + E(notes.join(' ')) + '</em>' : '') + '</div>';
    if(!items.length){ root.innerHTML = head + tags + '<p class="dash-empty">No items match all of that. Remove a tag in All Products, or change the search.</p>'; wire(root); return; }

    // the stats window decides "sold" and the sales value months, as on All Products
    const N = statsWindowMonthCount(), months = MONTH_WINDOW.slice(-N), mIdx = new Set(months.map(w => (w.year - 2024) * 12 + w.m));
    const winTxt = statsWindow === 'all' ? 'last 13 months' : 'last ' + statsWindow + ' months + this month';
    const S = new Map();   // per item: sold, net, cogs
    items.forEach(it => {
      let net = 0, cogs = 0;
      (SALES_VALUES[it['Item Code']] || []).forEach(r => { if(mIdx.has(r[0])){ net += r[6]; cogs += r[4]; } });
      S.set(it['Item Code'], { sold: val(it, 'YTD Sold'), net, cogs });
    });
    const st = it => S.get(it['Item Code']);
    const tot = { soh: 0, po: 0, sold: 0, net: 0, cogs: 0, avg: 0, cost: 0 };
    items.forEach(it => { const s = st(it), soh = Math.max(0, val(it, 'SOH')); tot.soh += soh; tot.po += val(it, 'PO-Qty'); tot.sold += s.sold; tot.net += s.net; tot.cogs += s.cogs; tot.avg += val(it, 'AVG'); tot.cost += soh * val(it, 'L-Cost (Aed)'); });
    const lcost = canSeeLCost(), cogsOk = !salesNoCogs();
    const mrg = tot.net > 0 && tot.cogs > 0 ? (tot.net - tot.cogs) / tot.net * 100 : null;
    const R = dashCompute(it => codes.has(it['Item Code']), l => codes.has(l[1]));

    // breakdowns: the level under the deepest one named, and vendor (CPC for one vendor)
    const H = ['cat', 'dept', 'group', 'sub', 'puda'], named = H.filter(d => Q.dims[d] && Q.dims[d].inc.length && !Q.dims[d].either);
    const deep = named.length ? named[named.length - 1] : null, next = { null: 'dept', cat: 'dept', dept: 'group', group: 'puda', sub: 'puda', puda: null }[deep];
    const oneVendor = Q.dims.vendor && Q.dims.vendor.inc.length === 1;
    const ask = Q.ask || null, askDim = ask && (ask.kind === 'by' || ask.kind === 'which') && ask.dim !== 'item' ? (ask.dim === 'item' ? null : ask.dim) : null;
    const dims = [...new Set([next, oneVendor ? 'plan' : 'vendor'].filter(d => d && d !== askDim))];
    const groups = (d, f) => {
      const m = new Map();
      items.forEach(it => { const k = keyOf(d, it); if(!m.has(k)) m.set(k, []); m.get(k).push(it); });
      return [...m].map(([k, its]) => {
        const g = { k, its, n: its.length, soh: 0, po: 0, sold: 0, net: 0, cogs: 0, avg: 0 };
        its.forEach(it => { const s = st(it); g.soh += Math.max(0, val(it, 'SOH')); g.po += val(it, 'PO-Qty'); g.sold += s.sold; g.net += s.net; g.cogs += s.cogs; g.avg += val(it, 'AVG'); });
        if(f) g.f = agg(its, f);
        return g;
      });
    };
    const bdTable = (d, rows, f) => {
      const top = rows.slice(0, 15), rest = rows.slice(15), byNet = tot.net > 0;
      if(rest.length){ const o = { k: 'Others (' + rest.length + ')', other: true, n: 0, soh: 0, po: 0, sold: 0, net: 0, cogs: 0, avg: 0 }; rest.forEach(g => ['n', 'soh', 'po', 'sold', 'net', 'cogs', 'avg'].forEach(x => { o[x] += g[x]; })); top.push(o); }
      const extra = f && !['SOH', 'PO-Qty', 'YTD Sold'].includes(f);
      return '<table class="dash-table sr-table"><thead><tr><th class="l">' + E(dimName(d)) + '</th><th>Items</th>' + (extra ? '<th>' + E(smartSearch.fieldLabel(f)) + '</th>' : '') + '<th>SOH</th><th>PO Qty</th><th>' + E(ytdSoldLabel()) + '</th><th>Net sales</th><th>Margin %</th><th>Cover</th><th>' + (byNet ? 'Share of sales' : 'Share of sold') + '</th></tr></thead><tbody>' +
        top.map(g => '<tr><td class="l">' + (g.other ? E(g.k) : '<a href="#" data-open="' + E(d) + '" data-v="' + E(g.k) + '" title="Open these items in All Products">' + E(labelOf(d, g.k)) + '</a>') + '</td><td>' + I(g.n) + '</td>' + (extra ? '<td>' + (g.other ? '' : fmtF(f, g.f)) + '</td>' : '') + '<td>' + I(g.soh) + '</td><td>' + I(g.po) + '</td><td>' + I(g.sold) + '</td><td>' + I(g.net) + '</td><td>' +
          (g.net > 0 && g.cogs > 0 ? ((g.net - g.cogs) / g.net * 100).toFixed(1) + '%' : '—') + '</td><td>' + (g.avg > 0 ? (g.soh / g.avg).toFixed(1) + ' mo' : '—') + '</td><td>' + (byNet ? salesPct(g.net, tot.net, 1) : salesPct(g.sold, tot.sold, 1)) + '</td></tr>').join('') + '</tbody></table>';
    };
    const sortG = rows => rows.sort((a, b) => (b.net - a.net) || (b.sold - a.sold));

    // 1. the answer
    let answer = '';
    const one = items.length === 1 ? items[0] : null;
    if(ask){
      let f = Q.lastField || (Q.sort && Q.sort[0]) || null;
      if(f && !canCol(f)){ notes.push(smartSearch.fieldLabel(f) + ' is not a column you can see.'); f = null; }
      const big = (v, line) => '<div class="sr-big">' + v + '</div><p class="sr-line">' + line + '</p>';
      if(ask.kind === 'count') answer = big(I(items.length) + ' item' + (items.length === 1 ? '' : 's'), I(tot.soh) + ' pcs in stock · ' + I(tot.po) + ' on order · ' + I(tot.sold) + ' sold (' + winTxt + ')');
      else if(ask.kind === 'total'){
        if(!f) answer = big(I(items.length) + ' items', I(tot.soh) + ' pcs in stock · ' + I(tot.po) + ' on order · ' + I(tot.sold) + ' sold (' + winTxt + ') · AED ' + I(tot.net) + ' net sales');
        else { const v = agg(items, f), how = isSum(f) ? 'Total ' : f === 'SM' || f === 'PM' ? '' : 'Average '; answer = big((one ? '' : how) + E(smartSearch.fieldLabel(f)) + ': ' + E(fmtF(f, v)) + (isSum(f) ? ' pcs' : ''), one ? E(one['Item Code'] + ' · ' + one['Description']) : 'over ' + I(items.length) + ' items'); }
      } else if(ask.kind === 'which' && ask.dim === 'item'){
        const fi = f || 'YTD Sold', asc = Q.sort && Q.sort[1] === 'asc', best = items.slice().sort((a, b) => asc ? val(a, fi) - val(b, fi) : val(b, fi) - val(a, fi))[0];
        answer = big('<a ' + dashLink(best['Item Code']) + '>' + E(best['Item Code']) + '</a> · ' + E(best['Description']), E(smartSearch.fieldLabel(fi)) + ': ' + E(fmtF(fi, val(best, fi))) + UNIT(fi));
      } else if(askDim){
        const fi = f || null, asc = Q.sort && Q.sort[1] === 'asc';
        const rows = groups(askDim, fi);
        if(ask.kind === 'which'){
          const by = fi || (tot.net > 0 ? null : 'YTD Sold');
          rows.sort((a, b) => { const x = by ? (by === 'YTD Sold' ? a.sold : a.f) : a.net, y = by ? (by === 'YTD Sold' ? b.sold : b.f) : b.net; return asc ? x - y : y - x; });
          const w = rows[0], wv = fi ? fmtF(fi, w.f) + UNIT(fi) : by ? I(w.sold) + ' sold' : 'AED ' + I(w.net) + ' net sales';
          const share = fi && isSum(fi) ? salesPct(w.f, agg(items, fi), 1) + ' of all ' + smartSearch.fieldLabel(fi) : fi ? '' : by ? salesPct(w.sold, tot.sold, 1) + ' of units sold' : salesPct(w.net, tot.net, 1) + ' of net sales';
          answer = big(E(labelOf(askDim, w.k)), E(wv) + (share ? ' · ' + E(share) : '') + ' · ' + I(w.n) + ' items') + bdTable(askDim, rows, fi);
        } else answer = bdTable(askDim, sortG(rows), fi);
      } else if(ask.kind === 'month') answer = 'CHART';
      if(answer && answer !== 'CHART') answer = '<section class="dash-card wide sr-answer"><h3>Answer <span>' + E(L.text) + '</span></h3>' + answer + '</section>';
    }

    // units by month
    const labels = MONTH_WINDOW.map(monthColLabel);
    const soldM = MONTH_WINDOW.map((w, i) => items.reduce((a, it) => a + (Number(cellValueForItem(it, '__sold_' + i)) || 0), 0));
    const recvM = MONTH_WINDOW.map((w, i) => items.reduce((a, it) => a + (Number(cellValueForItem(it, '__stock_' + i)) || 0), 0));
    const chart = salesChartCard('Units by month', 'sold and received, last 13 months', salesLineChart(labels, [{ name: 'Sold', color: '--chart-a', vals: soldM }, { name: 'Received', color: '--chart-b', vals: recvM }]));

    // 2. findings
    const F = [], W = R.W, s3 = items.reduce((a, it) => a + unitsIn(it, W.rate), 0), p3 = items.reduce((a, it) => a + unitsIn(it, W.prior), 0);
    const per = ws => MONTHS[ws[0].m] + '–' + MONTHS[ws[ws.length - 1].m];
    if(p3 > 0){ const ch = (s3 - p3) / p3 * 100; F.push([ch >= 0 ? 'good' : 'bad', 'Units sold are ' + (ch >= 0 ? 'up ' : 'down ') + Math.abs(ch).toFixed(0) + '%: ' + I(s3) + ' in ' + per(W.rate) + ' against ' + I(p3) + ' in ' + per(W.prior) + ' (complete months).']); }
    else if(s3 > 0) F.push(['good', I(s3) + ' sold in ' + per(W.rate) + ', none in the 3 months before.']);
    if(items.length > 5 && tot.sold > 0){ const top3 = items.map(it => st(it).sold).sort((a, b) => b - a).slice(0, 3).reduce((a, b) => a + b, 0); F.push(['', 'The top 3 items make ' + (top3 / tot.sold * 100).toFixed(0) + '% of units sold (' + winTxt + ').']); }
    if(dims[0]){ const g = sortG(groups(dims[0]))[0]; if(g && (tot.net > 0 || tot.sold > 0)) F.push(['', 'Biggest ' + dimLow(dims[0]) + ': ' + labelOf(dims[0], g.k) + ', ' + (tot.net > 0 ? salesPct(g.net, tot.net, 0) + ' of net sales' : salesPct(g.sold, tot.sold, 0) + ' of units sold') + '.']); }
    if(tot.avg > 0) F.push(['', 'Stock covers ' + (tot.soh / tot.avg).toFixed(1) + ' months at the current AVG (SOH ' + I(tot.soh) + ' ÷ AVG ' + I(tot.avg) + ' a month)' + (tot.po > 0 ? '; with what is on order, ' + ((tot.soh + tot.po) / tot.avg).toFixed(1) + ' months.' : '.')]);
    const dead = items.filter(it => val(it, 'SOH') > 0 && st(it).sold <= 0);
    if(dead.length) F.push(['bad', I(dead.length) + ' item' + (dead.length === 1 ? '' : 's') + ' in stock sold nothing in the ' + winTxt + ': ' + I(dead.reduce((a, it) => a + val(it, 'SOH'), 0)) + ' pcs' + (lcost ? ', AED ' + I(dead.reduce((a, it) => a + val(it, 'SOH') * val(it, 'L-Cost (Aed)'), 0)) + ' at cost.' : '.')]);
    if(R.oos.length) F.push(['bad', I(R.oos.length) + ' selling item' + (R.oos.length === 1 ? ' is' : 's are') + ' out of stock with nothing on order (CPC A, K, C, P).']);
    if(R.reorder.length) F.push(['', I(R.reorder.length) + ' item' + (R.reorder.length === 1 ? '' : 's') + ' would be reordered now (the Stock Dashboard’s Reorder now rules).']);
    if(R.over.length) F.push(['bad', I(R.over.length) + ' item' + (R.over.length === 1 ? ' is' : 's are') + ' overstocked or slow' + (lcost ? ', AED ' + I(R.overValue) + ' tied up at cost.' : '.')]);
    if(R.latePOs.length) F.push(['bad', I(R.latePOs.length) + ' PO' + (R.latePOs.length === 1 ? ' is' : 's are') + ' past ETA with these items, ' + I(R.lateUnits) + ' units.']);
    if(mrg != null) F.push(['', 'Margin ' + mrg.toFixed(1) + '% on AED ' + I(tot.net) + ' net sales (' + winTxt + ').']);
    const dItems = items.filter(it => val(it, 'Now (Aed)') > 0);
    if(dItems.length) F.push(['', 'Average discount ' + (dItems.reduce((a, it) => a + val(it, 'Disct%'), 0) / dItems.length).toFixed(1) + '% (Was to Now) over ' + I(dItems.length) + ' priced items.']);
    const finds = '<section class="dash-card wide sr-finds"><h3>Findings <span>worked out from the numbers</span></h3><ul>' + F.map(([t, s]) => '<li class="' + t + '">' + E(s) + '</li>').join('') + '</ul></section>';

    // 3. figures, breakdowns, items, problem lists
    const kpis = '<div class="dash-kpis">' + salesKpi('Items', I(items.length), items.length === consItemsFor(gridCons).length ? 'everything' : 'matching the search') +
      salesKpi('SOH', I(tot.soh), 'pcs in stock') + salesKpi('PO Qty', I(tot.po), 'pcs on order') + salesKpi(ytdSoldLabel(), I(tot.sold), winTxt) +
      salesKpi('Net sales', dashCompact(tot.net), winTxt, '', 'AED ' + I(tot.net)) + salesKpi('Margin %', mrg == null ? '—' : mrg.toFixed(1) + '%', cogsOk ? 'AED ' + dashCompact(tot.net - tot.cogs) + ' margin' : winTxt) +
      (lcost ? salesKpi('Stock at cost', dashCompact(tot.cost), 'SOH × L-Cost', '', 'AED ' + I(tot.cost)) : '') + salesKpi('Cover', tot.avg > 0 ? (tot.soh / tot.avg).toFixed(1) + ' mo' : '—', 'SOH ÷ AVG') + '</div>';
    const bds = dims.map(d => '<section class="dash-card wide"><h3>By ' + E(dimName(d).toLowerCase()) + ' <span>sorted by net sales · click a name to open its items</span></h3>' + bdTable(d, sortG(groups(d))) + '</section>').join('');
    const itemRows = (list, cols) => list.length ? '<table class="dash-table sr-table"><thead><tr><th></th><th class="l">Item</th><th>CPC</th><th>SOH</th><th>PO</th><th>' + E(ytdSoldLabel()) + '</th><th>AVG</th></tr></thead><tbody>' +
      list.slice(0, 10).map(it => '<tr><td class="sr-pic">' + itemThumb(it['Item Code']) + '</td>' + dashItemCell(it) + dashPlanCell(it) + '<td>' + I(val(it, 'SOH')) + '</td><td>' + I(val(it, 'PO-Qty')) + '</td><td>' + I(st(it).sold) + '</td><td>' + (+val(it, 'AVG')).toFixed(1) + '</td></tr>').join('') + '</tbody></table>' : '<p class="dash-empty">None.</p>';
    const best = items.filter(it => st(it).sold > 0).sort((a, b) => st(b).sold - st(a).sold);
    const slow = items.filter(it => val(it, 'SOH') > 0 && st(it).sold > 0).sort((a, b) => st(a).sold - st(b).sold || val(b, 'SOH') - val(a, 'SOH'));
    const deadSorted = dead.slice().sort((a, b) => val(b, 'SOH') * (val(b, 'L-Cost (Aed)') || 1) - val(a, 'SOH') * (val(a, 'L-Cost (Aed)') || 1));
    const card = (title, sub, list, key) => '<section class="dash-card"><h3>' + E(title) + ' <span>' + E(sub) + '</span></h3>' + itemRows(list) + (list.length > 10 ? '<button type="button" class="dash-btn ghost sr-more" data-list="' + key + '">Open all ' + I(list.length) + ' in All Products</button>' : '') + '</section>';
    const lists = { best, slow, dead: deadSorted, oos: R.oos.map(x => x.it), reorder: R.reorder.map(x => x.it), over: R.over.map(x => x.it) };
    const LIST_NAME = { best: 'Best sellers', slow: 'Slowest sellers', dead: 'In stock, no sales', oos: 'Out of stock, no PO', reorder: 'Reorder now', over: 'Overstock / slow' };
    const poTable = R.latePOs.length ? '<table class="dash-table sr-table"><thead><tr><th class="l">PO</th><th class="l">Vendor</th><th>Units</th><th>Late by</th></tr></thead><tbody>' +
      R.latePOs.slice(0, 10).map(p => '<tr><td class="l"><a ' + dashPOLink(p.po) + '><b class="mono">' + E(p.po) + '</b></a></td><td class="l">' + E(vname(p.vendor)) + '</td><td>' + I(p.units) + '</td><td>' + I(p.late) + ' days</td></tr>').join('') + '</tbody></table>' : '<p class="dash-empty">None.</p>';
    const problems = '<div class="dash-grid">' + card('Out of stock, no PO', 'selling, CPC A/K/C/P', lists.oos, 'oos') + card('Reorder now', 'the Stock Dashboard’s rules', lists.reorder, 'reorder') +
      card('Overstock / slow', 'CPC A/K/C/P, aged stock', lists.over, 'over') + '<section class="dash-card"><h3>Late POs <span>past ETA</span></h3>' + poTable + '</section></div>';

    if(answer === 'CHART') answer = chart.replace('dash-card', 'dash-card wide sr-answer').replace('<h3>Units by month', '<h3>Answer: units by month');
    root.innerHTML = head + tags + answer + kpis + finds +
      '<div class="dash-grid">' + (ask && ask.kind === 'month' ? '' : chart.replace('dash-card', 'dash-card wide')) + bds + '</div>' +
      '<h2 class="sr-h">Items</h2><div class="dash-grid">' + card('Best sellers', winTxt, best, 'best') + card('Slowest sellers', 'in stock, fewest sold', slow, 'slow') + card('In stock, no sales', winTxt, deadSorted, 'dead') + '</div>' +
      '<h2 class="sr-h">Needs attention</h2>' + problems;
    if(notes.length > Q.notes.length) root.querySelector('.sr-tags').insertAdjacentHTML('beforeend', '<em class="bad">' + E(notes.slice(Q.notes.length).join(' ')) + '</em>');
    wire(root);
    fitWire(root);
    if(!root.dataset.tips){ root.dataset.tips = '1'; salesWireTips(root); }
    root.querySelectorAll('[data-open]').forEach(a => a.addEventListener('click', e => {
      e.preventDefault();
      const d = a.dataset.open, v = a.dataset.v;
      openGridFocus(dimName(d) + ': ' + labelOf(d, v), items.filter(it => keyOf(d, it) === v).map(it => it['Item Code']));
    }));
    root.querySelectorAll('.sr-more').forEach(b => b.addEventListener('click', () => openGridFocus(LIST_NAME[b.dataset.list], lists[b.dataset.list].map(it => it['Item Code']))));
  }
  function wire(root){
    const on = (id, f) => { const b = root.querySelector('#' + id); if(b) b.addEventListener('click', f); };
    on('srEdit', () => { document.getElementById('navSearchBtn').click(); const i = document.getElementById('pageSearchInput'); if(smartSearch.last){ i.value = smartSearch.last.text; i.dispatchEvent(new Event('input')); } });
    on('srAll', () => navigate('products'));
    on('srPics', () => navigate('pictures'));
    on('srExport', () => withExportPassword(gridExport, 'all.export'));
  }
  window.renderSearchResults = render;
})();
