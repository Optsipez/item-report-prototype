/* Smart search (23-Dec-2026): type a sentence, get the app's own filters. No AI and no outside service:
   the words are matched against the data's own names (departments, groups, PUDA, ranges, colours,
   vendors, item codes...) and a fixed list of field / comparison / time words, English and Hinglish.
   parse() says how it read the sentence (tags) and lists every word it did not understand, so nothing is
   dropped silently. run() sets All Products / Pictures' filters, or another page's Show me filters.
   Used by the Ctrl+K box (nav.js). Numbers the user writes are never invented: "high stock" sorts, it
   does not pick a threshold. */
(function(){
  const esc = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
  const sing = w => w.length < 4 || /\d/.test(w) ? w : /ies$/.test(w) ? w.slice(0, -3) + 'y' : /(ches|shes|sses|xes)$/.test(w) ? w.slice(0, -2) : /[^su]s$/.test(w) ? w.slice(0, -1) : w;
  function words(s){
    return String(s == null ? '' : s).normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase()
      .replace(/(\d),(?=\d{3}\b)/g, '$1')                        // 1,000
      .replace(/(\d+(?:\.\d+)?)\s*k\b/g, (m, n) => String(+n * 1000))   // 5k
      .replace(/(\d)\s*-\s*(\d)/g, '$1 to $2')                   // 10-50
      .replace(/'(\d{2})\b/g, ' $1')                             // nov'26
      .replace(/>=|=>|≥/g, ' >= ').replace(/<=|=<|≤/g, ' <= ').replace(/([^<>=])([<>=])(?!=)/g, '$1 $2 ').replace(/^([<>=])/, '$1 ')
      .replace(/(\d)\s*%/g, '$1 % ').replace(/(\d)\+/g, '$1 + ')
      .replace(/(\D)\.|\.(\D)|\.$/g, '$1 $2')
      .split(/[^a-z0-9.%+<>=]+/).filter(Boolean);
  }
  const keyOf = ws => ws.filter(w => w !== 'and').map(sing).join(' ');

  /* ---------- fixed words ---------- */
  const F = {};   // key -> token
  const put = (list, tok) => list.split('|').forEach(p => { F[keyOf(words(p))] = tok; });
  const FIELDS = [
    ['SOH', 'SOH', 'soh|stock|stocks|stock on hand|on hand|inventory|qty on hand|closing stock|stk|maal'],
    ['Nav Stock', 'Nav Stock', 'nav stock|nav stk|nav'],
    ['__whsoh', 'WH SOH', 'wh soh|warehouse stock|warehouse|wh stock|wh qty'],
    ['SR Qty', 'SR Qty', 'sr qty|store stock|showroom stock|store qty|showroom qty|shop stock'],
    ['PO-Qty', 'PO Qty', 'po|po qty|pos|order qty|pending order|pending po|open po|purchase order|po quantity|order'],
    ['AVG', 'AVG', 'avg|average|average sale|average sales|avg sale|avg sales|monthly sale|monthly sales|rate of sale|ros|fnl avg|final average|final avg'],
    ['SM', 'SIM', 'sim|stock in month|stock in months|month of stock|months of stock|stock cover|cover'],
    ['PM', 'PIM', 'pim|po in month|po in months'],
    ['YTD Sold', 'Sold', 'sold|sale|sales|ytd|ytd sold|units sold|qty sold|sold qty|selling|sell|bika|bikri'],
    ['__totalRcvd', 'Total Received', 'received|total received|received qty|rcvd|grn qty'],
    ['Store Count', 'Store count', 'store count|stores|branches|branch count|number of stores|no of stores|showrooms'],
    ['L-Cost (Aed)', 'L-Cost', 'cost|l cost|lcost|landed cost|landed|l-cost'],
    ['Was (Aed)', 'Was', 'was|was price|original price|old price|mrp'],
    ['Now (Aed)', 'Now', 'now|now price|price|selling price|retail|retail price|current price|rate|daam|keemat|kimat'],
    ['Disct%', 'Discount %', 'discount|disc|disct|markdown|off'],
    ['Mrg 2Y', 'Margin', 'margin|mrg|margin factor|hist margin|mrg factor|factor'],
    ['Lrcv Qty', 'Lrcv Qty', 'lrcv qty|last received qty|last receipt qty|last grn qty'],
    ['First FOB', 'First FOB', 'first fob'],
    ['Previous FOB Cost', 'Previous FOB', 'previous fob|prev fob'],
    ['Latest FOB Cost', 'Latest FOB', 'fob|latest fob|fob cost|fob price'],
  ];
  const FLABEL = {};
  FIELDS.forEach(([f, l, ws]) => { FLABEL[f] = l; put(ws, { k: 'field', f }); });
  FLABEL['Lrcv Date'] = 'Lrcv Date';
  // comparisons; post: may follow the number ("50 se kam", "50 or more")
  put('>|over|above|more than|greater than|higher than|bigger than|exceeding|exceed|exceeds|beyond|zyada|jyada|adhik|upar', { k: 'op', op: 'gt' });
  put('se zyada|se jyada|se upar|se adhik|se bada|se badi|se jada|plus|+', { k: 'op', op: 'gt', post: true });
  put('>=|at least|atleast|min|minimum|not less than|no less than', { k: 'op', op: 'gte' });
  put('or more|and above|and more|or above|or higher|and up|ya zyada|ya usse zyada', { k: 'op', op: 'gte', post: true });
  put('<|under|below|less than|lower than|fewer than|smaller than|kam|neeche|niche', { k: 'op', op: 'lt' });
  put('se kam|se neeche|se niche|se chota|se choti', { k: 'op', op: 'lt', post: true });
  put('<=|at most|atmost|max|maximum|up to|upto|not more than|no more than|till|tak', { k: 'op', op: 'lte' });
  put('or less|and below|and less|or below|or lower|or fewer|ya kam|tak hi', { k: 'op', op: 'lte', post: true });
  put('=|equal to|equals|equal|exactly|is exactly', { k: 'op', op: 'eq' });
  put('between|beech|bich', { k: 'between' });
  put('to|and|-', { k: 'and' });
  put('%|percent|pct|per cent|percentage', { k: 'unit', u: '%' });
  put('aed|dirham|dirhams|dhs|dh|aed.', { k: 'unit', u: 'aed' });
  put('pcs|pieces|piece|units|unit|nos|qty', { k: 'unit', u: 'pcs' });
  put('month|months|mahine|mahina|mo|mos|mth|mths', { k: 'unit', u: 'm' });
  put('week|weeks|hafte|hafta|wk|wks', { k: 'unit', u: 'w' });
  put('day|days|din', { k: 'unit', u: 'd' });
  put('year|years|saal|yr|yrs', { k: 'unit', u: 'y' });
  put('last|past|previous|pichle|pichhle|pichla|recent|recently|trailing', { k: 'last' });
  put('this month|is mahine|current month', { k: 'rel', r: 'thism' });
  put('last month|previous month|pichle mahine|pichla mahina', { k: 'rel', r: 'lastm' });
  put('this year|is saal|current year|ytd this year', { k: 'rel', r: 'thisy' });
  put('last year|previous year|pichle saal|pichla saal', { k: 'rel', r: 'lasty' });
  put('since|from|after|starting|se', { k: 'since' });
  put('before|until|till date|prior to|older than|earlier than|pehle', { k: 'before' });
  put('during|in the month of', { k: 'during' });
  put('not|no|without|except|excluding|exclude|excl|other than|but not|apart from|minus|bina|nahi|nahin|na|non|leave out|hata ke|chhod ke|chod ke', { k: 'neg' });
  // pages (Page Access is checked when it runs)
  put('picture|pictures|photo|photos|image|images|pic|pics|gallery|slides|slide|tasveer|photo dikhao', { k: 'page', v: 'gallery' });
  put('stock dashboard|dashboard|overview|home page', { k: 'page', v: 'dashboard' });
  put('sales dashboard|sales report|sales page', { k: 'page', v: 'sales' });
  put('sales summary|summary', { k: 'page', v: 'salessum' });
  put('compare|comparison|vs|versus', { k: 'page', v: 'compare' });
  put('sim pim|simpim|sim pim summary|sim and pim', { k: 'page', v: 'simpim' });
  put('option count|options|option', { k: 'page', v: 'options' });
  put('po data|po list|po lines|po detail|po details|purchase orders|po page', { k: 'page', v: 'podata' });
  put('trip|trip requirement|trip list', { k: 'page', v: 'trip' });
  put('review|product review', { k: 'page', v: 'review' });
  put('range checker|range name checker|range names|range name check', { k: 'page', v: 'ranges' });
  put('lookup|item lookup|details|detail|item details|full details', { k: 'page', v: 'lookup' });
  put('cpc corrections|cpc correction|cpcfix', { k: 'page', v: 'cpcfix' });
  put('all products|products|product list|grid|table|sheet', { k: 'page', v: 'all' });
  // field cues: the next name is looked up in that field only
  put('range|range name|collection', { k: 'cue', d: 'range' });
  put('group|group desc|grp', { k: 'cue', d: 'group' });
  put('sub group|subgroup|sub grp|sub group desc', { k: 'cue', d: 'sub' });
  put('department|dept|departments|dept desc|department desc', { k: 'cue', d: 'dept' });
  put('category|categories|catg|cat', { k: 'cue', d: 'cat' });
  put('puda|puda desc|product type|type', { k: 'cue', d: 'puda' });
  put('color|colour|colors|colours|rang', { k: 'cue', d: 'color' });
  put('event', { k: 'cue', d: 'event' });
  put('lifestyle|life style|style', { k: 'cue', d: 'life' });
  put('price point', { k: 'cue', d: 'pp' });
  put('fabric|material', { k: 'cue', d: 'fabric' });
  put('origin|country|country of origin|made in|from country|coo', { k: 'cue', d: 'origin' });
  put('vendor|vendors|supplier|suppliers|vendor code|supplier code|vendor name|company', { k: 'cue', d: 'vendor' });
  put('cpc|plan|plan code|plan codes|current plan code|cpcs', { k: 'cue', d: 'plan' });
  put('item code|item codes|sku|skus|code|codes|article|item no|item number', { k: 'cue', d: 'item' });
  // sorting / top N
  put('top|best|first|highest|most|biggest|largest|maximum sale', { k: 'sort', dir: 'desc' });
  put('bottom|worst|lowest|least|smallest|fewest|minimum sale', { k: 'sort', dir: 'asc' });
  put('sort by|order by|sorted by|sort|arrange by|ordered by|rank by|ranked by', { k: 'sortby' });
  put('high to low|descending|desc|largest first|highest first|zyada se kam', { k: 'dir', dir: 'desc' });
  put('low to high|ascending|asc|smallest first|lowest first|kam se zyada', { k: 'dir', dir: 'asc' });
  put('by', { k: 'by' });
  // fixed meanings (only zero edges, never an invented threshold)
  const st = (read, conds, extra) => Object.assign({ k: 'state', read, conds: conds || [] }, extra);
  put('out of stock|no stock|zero stock|nil stock|stock out|oos|without stock|not in stock|stock nahi|nahi stock|stockout|0 stock', st('No stock (SOH 0 or less)', [['SOH', { to: 0 }]]));
  put('in stock|with stock|have stock|has stock|available|stock available|stock hai|having stock|instock', st('In stock (SOH above 0)', [['SOH', { from: 0, fx: true }]], { f: 'SOH' }));
  put('negative stock|minus stock|negative soh|stock negative|negative', st('Negative stock (SOH below 0)', [['SOH', { to: 0, tx: true }]]));
  put('no po|without po|not on order|no order|no pending order|po nahi|zero po|nil po|no open po|no purchase order', st('No PO (PO Qty 0)', [['PO-Qty', { to: 0 }]]));
  put('on order|with po|has po|have po|po pending|incoming|coming|ordered|po hai|having po|open order', st('On order (PO Qty above 0)', [['PO-Qty', { from: 0, fx: true }]], { f: 'PO-Qty' }));
  put('not sold|unsold|never sold|no sales|zero sales|no sale|not selling|non moving|nonmoving|non-moving|bika nahi|nahi bika|no movement|zero sold|nil sales', st('Not sold (Sold 0)', [['YTD Sold', { to: 0 }]]));
  put('dead stock|dead|dead items', st('Dead stock (in stock, Sold 0)', [['SOH', { from: 0, fx: true }], ['YTD Sold', { to: 0 }]]));
  put('discounted|on sale|on discount|marked down|with discount|in sale|sale items', st('Discounted (Discount above 0)', [['Disct%', { from: 0, fx: true }]], { f: 'Disct%' }));
  put('full price|no discount|not discounted|without discount|zero discount|regular price', st('Full price (Discount 0)', [['Disct%', { to: 0 }]]));
  put('best seller|best sellers|top seller|top sellers|fast moving|fast movers|fast mover|best selling|top selling|hot selling|zyada bikne wale|most sold|highest sales', st('Best sellers first', [], { sort: ['YTD Sold', 'desc'] }));
  put('slow moving|slow movers|slow mover|slow sellers|slow seller|worst sellers|worst selling|least sold|lowest sales|kam bikne wale', st('Slow sellers first (in stock)', [['SOH', { from: 0, fx: true }]], { sort: ['YTD Sold', 'asc'] }));
  put('new arrivals|new arrival|newest|latest arrivals|just arrived|recently received|latest items|new items|naya maal', st('Newest received first', [], { sort: ['Lrcv Date', 'desc'] }));
  put('oldest|old stock|oldest first|purana maal', st('Oldest received first', [], { sort: ['Lrcv Date', 'asc'] }));
  put('active|active items|active codes', st('Active (CPC A, K, C, P)', [], { plans: ['A', 'K', 'C', 'P'] }));
  put('with consignment|including consignment|incl consignment|consignment|consignment items|plus consignment|all consignment', st('Consignment included', [], { cons: 'all' }));
  put('without consignment|no consignment|excluding consignment|consignment out', st('Consignment out', [], { cons: 'out' }));
  put('kaf', { k: 'grp', v: 'KAF' }); put('wos', { k: 'grp', v: 'WOS' });
  if(IS_OC){ put('fhk', { k: 'grp', v: 'KAF' }); put('ws', { k: 'grp', v: 'WOS' }); }
  put('2xl|oc|oc home|ochome', { k: 'biz' });
  put('sold in|sales in|sale in', { k: 'field', f: 'YTD Sold', verb: true });
  put('received in|arrived|arrived in|came|came in|aaya|aaye|grn|lrcv|lrcv date|received on|stock in|stocked|receipt', { k: 'recv' });
  // words that carry no meaning here
  put('but|yet|though|whereas|while|however|show|me|give|get|find|list|display|see|view|open|want|need|please|pls|plz|kindly|all|every|any|the|a|an|of|for|with|where|which|that|whose|who|those|these|there|here|is|are|was|were|be|been|has|have|having|had|do|does|did|can|could|would|should|will|i|we|you|my|our|your|us|it|its|in|on|at|than|then|also|too|just|only|item|items|product|thing|things|stuff|one|ones|line|lines|what|how|many|much|number|count|total|quantity|nos|hai|hain|ho|tha|thi|the|ka|ki|ke|ko|wala|wali|wale|jo|jinka|jinki|jinke|jiska|jiski|jiske|unka|unki|sab|sabhi|saare|sare|mujhe|hume|dikhao|dikha|dikhado|batao|bata|do|de|dedo|chahiye|kitne|kitna|kitni|kaun|konse|kaunse|kon|aur|ya|or|mein|me|main|par|pe|wo|ye|yeh|ab|abhi|tell|which ones|whats|what is|list of|show me|give me|let me see|currently|current|right|still|being|each|per|so|far|like|such|as|about|around|approx|approximately|nearly|almost|level|levels|value|values|figure|data|report|wise|vala|vali|wale items|are there|sa|wise|is there|do we have|we have|have we', { k: 'fill' });

  /* ---------- names from the data (built on first use) ---------- */
  let D = null;
  const DIMS = [   // priority when one name sits in several fields: the wider field wins
    ['cat', 'Category'], ['dept', 'Department'], ['group', 'Group'], ['sub', 'Sub Group'], ['puda', 'PUDA'],
    ['color', 'Colour'], ['life', 'Lifestyle'], ['event', 'Event'], ['pp', 'Price Point'], ['fabric', 'Fabric'], ['origin', 'Origin'], ['range', 'Range'],
  ];
  const DIM_LABEL = Object.fromEntries(DIMS);
  DIM_LABEL.vendor = 'Vendor'; DIM_LABEL.plan = 'CPC'; DIM_LABEL.item = 'Item';
  const RAW = { cat: 'Catg Code', dept: 'Department Desc', group: 'Group Desc', sub: 'Sub Group Desc', puda: 'PUDA Desc', color: 'Item Color Name', life: 'Lifestyle', event: 'Event', pp: 'Price Point', fabric: 'Fabric', origin: 'Country Of Origin', range: 'Range Name' };
  const dimVal = (d, it) => { const v = it[RAW[d]]; return v == null ? '' : d === 'puda' ? pudaProductName(v) : d === 'cat' || d === 'plan' ? String(v).trim().toUpperCase() : String(v).trim(); };
  function data(){
    if(D) return D;
    D = { keys: new Map(), vals: {}, label: {}, desc: new Set(), items: new Set(), known: new Set(Object.keys(F).flatMap(k => k.split(' '))) };
    const pool = STOCK_ITEMS_ALL;
    const region = (() => { try { return new Intl.DisplayNames(['en'], { type: 'region' }); } catch(e){ return null; } })();
    const add = (d, v, name) => {
      const k = keyOf(words(name));
      if(!k || /^\d+$/.test(k) || k.length < 2 || F[k]) return;
      if(!D.keys.has(k)) D.keys.set(k, []);
      const L = D.keys.get(k); if(!L.some(e => e.d === d && e.v === v)) L.push({ d, v });
      k.split(' ').forEach(w => D.known.add(w));
    };
    DIMS.forEach(([d]) => {
      const vals = new Set(); pool.forEach(it => { const v = dimVal(d, it); if(v) vals.add(v); });
      D.vals[d] = vals;
      vals.forEach(v => {
        let name = v;
        if(d === 'cat'){ const it = pool.find(i => dimVal('cat', i) === v); name = it && it['Category'] || v; D.label[d + v] = name; add(d, v, FILTER_VALUE_LABELS['Category Code'][v] || name); }
        if(d === 'life'){ name = LIFESTYLE_LABELS[v.toUpperCase()] || v; D.label[d + v] = name; add(d, v, v); }
        if(d === 'origin' && region){ try { name = region.of(v.toUpperCase()); } catch(e){} D.label[d + v] = name; }
        add(d, v, name);
        if(d === 'cat' && /&/.test(name)) name.split('&').forEach(p => add(d, v, p));   // "Wall Paper" / "Window Décor"
      });
    });
    const ORIGIN_ALIAS = { AE: 'uae|emirates|dubai|local', US: 'usa|america|us', GB: 'uk|england|britain', CN: 'china|chinese', IN: 'india|indian', TR: 'turkey|turkiye|turkish', VN: 'vietnam', IT: 'italy|italian', ID: 'indonesia', MY: 'malaysia', TH: 'thailand', HK: 'hong kong|hk', TW: 'taiwan', ES: 'spain', DE: 'germany', BE: 'belgium', PH: 'philippines' };
    Object.entries(ORIGIN_ALIAS).forEach(([c, a]) => { if(D.vals.origin.has(c)) a.split('|').forEach(n => add('origin', c, n)); });
    pool.forEach(it => { D.items.add(String(it['Item Code']).toUpperCase()); words(it['Description']).forEach(w => { D.desc.add(w); D.known.add(w); }); });
    return D;
  }
  // one edit (two for long words) away -- spelling slips like "furnture", "accesories"
  function near(a, b, max){
    if(Math.abs(a.length - b.length) > max) return false;
    let prev2 = null, prev = Array.from({ length: b.length + 1 }, (_, i) => i);
    for(let i = 1; i <= a.length; i++){
      const cur = [i]; let best = i;
      for(let j = 1; j <= b.length; j++){
        cur[j] = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
        if(prev2 && i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) cur[j] = Math.min(cur[j], prev2[j - 2] + 1);
        best = Math.min(best, cur[j]);
      }
      if(best > max) return false; prev2 = prev; prev = cur;
    }
    return prev[b.length] <= max;
  }
  function fix(w){
    if(w.length < 4 || /\d/.test(w) || D.known.has(w) || D.known.has(sing(w))) return null;
    const max = w.length >= 8 ? 2 : 1;
    const pool = [...Object.keys(F), ...D.keys.keys()].filter(k => !k.includes(' ') && k.length >= 4);
    return pool.find(k => near(sing(w), k, max)) || null;
  }

  /* ---------- parse ---------- */
  const MONTH_WORDS = ['jan|january', 'feb|february|febuary', 'mar|march', 'apr|april', 'may', 'jun|june', 'jul|july', 'aug|august', 'sep|sept|september', 'oct|october', 'nov|november', 'dec|december'];
  const MONTH_OF = {}; MONTH_WORDS.forEach((s, m) => s.split('|').forEach(w => { MONTH_OF[w] = m; }));
  const SOFT = new Set(['fill', 'unit']);
  function parse(text){
    data();
    const Q = { text: String(text).trim(), view: null, dims: {}, conds: [], sort: null, top: 0, window: null, dates: null, cons: null, grp: null, items: [], desc: [], noSaleSince: null, read: [], notes: [], skipped: [], fixed: [] };
    const raw = words(text);
    const T = [];
    // 1. words -> tokens, longest phrase first
    for(let i = 0; i < raw.length;){
      const w = raw[i];
      if(/^v\d{1,4}$/.test(w) || (w === 'v' && /^\d{1,4}$/.test(raw[i + 1] || ''))){
        const n = w === 'v' ? raw[++i] : w.slice(1);
        T.push({ k: 'vendor', code: 'V' + n.padStart(4, '0'), raw: 'V' + n }); i++; continue;
      }
      if(/^p\d{3,}$/.test(w) && D.items.has(w.toUpperCase())){ T.push({ k: 'item', code: w.toUpperCase() }); i++; continue; }
      let long = null;   // names of 2+ words first, also ones starting with a number ("3 seater")
      for(let n = Math.min(6, raw.length - i); n >= 2 && !long; n--){
        const ws = raw.slice(i, i + n), k = keyOf(ws);
        if(ws[0] === 'and' || ws[n - 1] === 'and') continue;
        if(F[k]) long = { ...F[k], n, raw: ws.join(' ') };
        else if(D.keys.has(k)) long = { k: 'dim', c: D.keys.get(k), n, raw: ws.join(' ') };
      }
      if(long){ T.push(long); i += long.n; continue; }
      if(/^\d+(\.\d+)?$/.test(w)){ T.push({ k: 'num', v: +w, raw: w }); i++; continue; }
      if(MONTH_OF[w] != null && !(w === 'may' && !/^\d/.test(raw[i + 1] || '') && T.length && T[T.length - 1].k !== 'since' && T[T.length - 1].k !== 'during')){
        let y = null; const nx = raw[i + 1];
        if(/^\d{2}$/.test(nx || '') || /^20\d{2}$/.test(nx || '')){ y = nx.length === 2 ? 2000 + +nx : +nx; i++; }
        T.push({ k: 'mon', m: MONTH_OF[w], y, raw: w }); i++; continue;
      }
      const k1 = keyOf([w]);
      let hit = F[k1] ? { ...F[k1], n: 1, raw: w } : D.keys.has(k1) ? { k: 'dim', c: D.keys.get(k1), n: 1, raw: w } : null;
      if(!hit){
        const f = fix(w);
        if(f){ Q.fixed.push(w + ' → ' + f); hit = F[f] ? { ...F[f], n: 1, raw: f } : { k: 'dim', c: D.keys.get(f), n: 1, raw: f }; }
      }
      if(hit){ T.push(hit); i += hit.n; } else { T.push({ k: 'word', raw: w }); i++; }
    }
    const at = j => T[j] || {};
    const use = (...js) => js.forEach(j => { if(T[j]) T[j].used = true; });
    const skipSoft = (j, dir) => { while(T[j] && !T[j].used && (T[j].k === 'fill' || (T[j].k === 'unit' && T[j].u === 'pcs'))) j += dir; return j; };
    const addCond = (f, r, read) => {
      const c = Q.conds.find(x => x.f === f);
      if(c){ if(r.from != null){ c.from = r.from; c.fx = r.fx; } if(r.to != null){ c.to = r.to; c.tx = r.tx; } }
      else Q.conds.push({ f, ...r, read });
    };
    const opRange = (op, n) => op === 'gt' ? { from: n, fx: true } : op === 'gte' ? { from: n } : op === 'lt' ? { to: n, tx: true } : op === 'lte' ? { to: n } : { from: n, to: n };
    const monthsAgo = n => { const d = new Date(REPORT_MONTH.year, REPORT_MONTH.month - n, 1); return d; };
    const monDate = t => { let y = t.y; if(y == null){ y = REPORT_MONTH.year; if(t.m > REPORT_MONTH.month) y--; } return { from: new Date(y, t.m, 1), to: new Date(y, t.m + 1, 0) }; };
    const winIdx = (y, m) => MONTH_WINDOW.findIndex(w => w.year === y && w.m === m);

    // 2. questions: "how many", "total stock", "which vendor sells most", "vendor wise", "by month"
    const low = ' ' + raw.join(' ') + ' ';
    const WHICH = /^(which|kaunsa|konsa|kaun|kon|kaunse|konse|kis|what|top|best)$/;
    T.forEach((t, j) => {
      if(t.k !== 'cue' || (t.d === 'item' && !WHICH.test(at(j - 1).raw || ''))) return;
      const nx = at(j + 1), pv = at(j - 1);
      if(WHICH.test(pv.raw || '') && !(nx.k === 'vendor' || nx.k === 'num')){ Q.ask = { kind: 'which', dim: t.d }; use(j); }
      else if(nx.raw === 'wise' || pv.k === 'by' || pv.raw === 'per' || /^(breakdown|split)$/.test(pv.raw || '')){ Q.ask = { kind: 'by', dim: t.d }; use(j); if(nx.raw === 'wise') use(j + 1); if(pv.k === 'by' || pv.raw === 'per') use(j - 1); }
    });
    if(!Q.ask && / (by month|monthly|month wise|month on month|monthwise|per month|trend|mahine wise|mahina wise|over time) /.test(low)) Q.ask = { kind: 'month' };
    if(!Q.ask && / (how many|kitne|kitni|number of|count of|count|no of) /.test(low)) Q.ask = { kind: 'count' };
    if(!Q.ask && / (how much|total|sum of|sum|kitna|overall|what is|whats|what s|batao|tell me) /.test(low)) Q.ask = { kind: 'total' };
    if(!Q.ask && /\?\s*$/.test(String(text))) Q.ask = { kind: 'total' };
    T.forEach((t, j) => { if(t.k === 'fill' && t.raw === 'wise') use(j); });
    // 3. pages, groups, consignment, fixed meanings
    T.forEach((t, j) => {
      if(t.k === 'page'){ Q.view = Q.view && Q.view !== 'all' && t.v === 'all' ? Q.view : t.v; use(j); }
      else if(t.k === 'grp'){ Q.grp = t.v; use(j); }
      else if(t.k === 'biz'){ use(j); Q.notes.push('This search looks at ' + (IS_OC ? 'OC Home' : '2XL') + ' data only; the other business has its own site.'); }
    });
    // 3. time: "last 3 months", "last month", "this year"
    T.forEach((t, j) => {
      if(t.used) return;
      if(t.k === 'last' && at(j + 1).k === 'num' && at(j + 2).k === 'unit' && 'mwdy'.includes(at(j + 2).u)){
        const n = at(j + 1).v, u = at(j + 2).u, months = u === 'm' ? n : u === 'w' ? Math.round(n / 4.345) : u === 'd' ? Math.round(n / 30.4) : n * 12;
        use(j, j + 1, j + 2); setWindow(months, t.raw + ' ' + at(j + 1).raw + ' ' + at(j + 2).raw);
      } else if(t.k === 'before' && at(j + 1).k === 'num' && at(j + 2).k === 'unit' && 'mwdy'.includes(at(j + 2).u)){   // "older than 6 months"
        const n = at(j + 1).v, u = at(j + 2).u, months = u === 'm' ? n : u === 'w' ? n / 4.345 : u === 'd' ? n / 30.4 : n * 12;
        use(j, j + 1, j + 2);
        const d = new Date(); d.setDate(d.getDate() - Math.round(months * 30.4));
        Q.dates = { from: null, to: d, raw: t.raw + ' ' + at(j + 1).raw + ' ' + at(j + 2).raw, recv: true };
      } else if(t.k === 'rel'){
        use(j);
        const y = REPORT_MONTH.year, m = REPORT_MONTH.month;
        const r = { thism: [new Date(y, m, 1), null], lastm: [new Date(y, m - 1, 1), new Date(y, m, 0)], thisy: [new Date(y, 0, 1), null], lasty: [new Date(y - 1, 0, 1), new Date(y - 1, 11, 31)] }[t.r];
        Q.dates = { from: r[0], to: r[1], raw: t.raw };
      }
    });
    function setWindow(months, raw){
      const w = { 3: '3', 6: '6', 9: '9', 12: 'all', 13: 'all' }[months];
      if(w) Q.window = w;
      else Q.notes.push('“' + raw + '”: the stats window offers the last 3, 6, 9 or all 12 months only.');
    }
    // 4. top N / sorting
    T.forEach((t, j) => {
      if(t.used) return;
      if(t.k === 'sort' || t.k === 'sortby'){
        let n = 0, k = j + 1;
        if(t.k === 'sort' && at(k).k === 'num' && !(at(k + 1).k === 'unit' && 'mwdy'.includes(at(k + 1).u))){ n = at(k).v; use(k); k++; }
        let f = null, dir = t.dir || null;
        for(let s = k, c = 0; T[s] && c < 6 && !f; s++, c++){
          const x = T[s]; if(x.used) continue;
          if(x.k === 'field'){ f = x.f; use(s); } else if(x.k === 'dir'){ dir = x.dir; use(s); } else if(!['by', 'fill', 'unit', 'word', 'dim', 'vendor', 'item', 'page', 'and'].includes(x.k)) break;
          if(x.k === 'by') use(s);
        }
        if(!f && t.k === 'sort' && T[j - 1] && T[j - 1].k === 'field' && !T[j - 1].used){ f = T[j - 1].f; use(j - 1); }
        if(t.k === 'sort' && !n && !f && at(j + 1).k !== 'dim' && at(j + 1).k !== 'word') return;   // "top" alone: leave it
        use(j);
        if(f) Q.lastField = f;
        f = f || 'YTD Sold';
        Q.sort = [f, dir || 'desc'];
        if(n) Q.top = Math.round(n);
      } else if(t.k === 'dir' && !Q.sort){ use(j); Q.sortDir = t.dir; }
    });
    // 5. number conditions
    let lastF = null;
    const between = (j) => {   // between A and B / from A to B / A to B
      let a = j, f = null;
      if(at(a).k === 'between' || (at(a).k === 'since' && at(a + 1).k === 'num')) a++;
      if(at(a).k !== 'num' || at(a + 1).k !== 'and' || at(a + 2).k !== 'num') return false;
      if(at(j).k !== 'between' && at(j).k !== 'since' && at(a + 1).raw !== 'to') return false;
      let lo = at(a).v, hi = at(a + 2).v, end = a + 2, unit = null;
      if(at(end + 1).k === 'unit'){ unit = at(end + 1).u; end++; use(end); }
      const l = skipSoft(j - 1, -1);
      if(at(l).k === 'field' && !at(l).used){ f = at(l).f; use(l); }
      else { const r = skipSoft(end + 1, 1); if(at(r).k === 'field' && !at(r).used){ f = at(r).f; use(r); } }
      f = f || (unit === '%' ? 'Disct%' : unit === 'aed' ? 'Now (Aed)' : unit === 'm' ? 'SM' : null);
      if(!f){ use(j, a, a + 1, a + 2); Q.notes.push('“' + lo + ' to ' + hi + '”: which figure? Say e.g. SOH, PO, AVG, sold, discount or price with it.'); return true; }
      if(lo > hi) [lo, hi] = [hi, lo];
      use(j, a, a + 1, a + 2); addCond(f, { from: lo, to: hi }); lastF = f; return true;
    };
    T.forEach((t, j) => {
      if(t.used) return;
      if((t.k === 'between' || t.k === 'since' || t.k === 'num') && between(j)) return;
      if(t.k !== 'num') return;
      let op = null, f = null, unit = null, l = j - 1, r = j + 1;
      const took = [j];
      if(at(r).k === 'unit' && !at(r).used){ unit = at(r).u; took.push(r); r++; }
      if(at(r).k === 'op' && at(r).post && !at(r).used){ op = at(r).op; took.push(r); r++; }
      if(at(l).k === 'unit' && at(l).u === 'aed'){ unit = 'aed'; took.push(l); l--; }
      if(!op && at(l).k === 'op' && !at(l).used){ op = at(l).op; took.push(l); l--; }
      l = skipSoft(l, -1);
      if(at(l).k === 'field' && !at(l).used){ f = at(l).f; took.push(l); }
      else if(at(l).k === 'state' && at(l).f && op && !at(l).used){ f = at(l).f; took.push(l); if(op === 'lt' || op === 'lte') addCond(f, { from: 0, fx: true }); }   // "with stock under 50": 1 to 49
      else { const r2 = skipSoft(r, 1); if(at(r2).k === 'field' && !at(r2).used){ f = at(r2).f; took.push(r2); r = r2 + 1; } }
      if(!f && op && lastF && (at(l).k === 'and' || (T[l] && T[l].used))) f = lastF;
      if(!op && !f) return;
      if(!op && D.items.has(t.raw.toUpperCase())) return;   // "stock of 100004": an item code
      if(unit && 'mwdy'.includes(unit) && f !== 'SM' && f !== 'PM' && !op) return;   // "6 months" is a time, not a figure
      if(!op) op = 'eq';
      f = f || (unit === '%' ? 'Disct%' : unit === 'aed' ? 'Now (Aed)' : unit === 'm' ? 'SM' : null);
      use(...took);
      if(!f){ Q.notes.push('“' + (t.raw) + '”: which figure? Say e.g. SOH, PO, AVG, sold, discount or price with it.'); return; }
      // a month next to "sold" / "received": that month's column
      if(f === 'YTD Sold' || f === '__totalRcvd'){
        for(const s of [r, skipSoft(r, 1), r + 1, l - 1]){
          const x = at(s); if(x.k === 'during' || (x.k === 'fill' && x.raw === 'in')) continue;
          if(x.k === 'mon' && !x.used){ const md = monDate(x), i = winIdx(md.from.getFullYear(), md.from.getMonth()); if(i >= 0){ use(s); f = (f === 'YTD Sold' ? '__sold_' : '__stock_') + i; } break; }
        }
      }
      addCond(f, opRange(op, t.v)); lastF = f;
    });
    // 6. dates by month name: "since October", "in November", "from Oct to Dec", "before March", a bare year
    T.forEach((t, j) => {
      if(t.used) return;
      if(t.k === 'num' && t.v >= 2015 && t.v <= 2035 && Number.isInteger(t.v)){ use(j); Q.dates = { from: new Date(t.v, 0, 1), to: new Date(t.v, 11, 31), raw: String(t.v) }; return; }
      if(t.k !== 'mon') return;
      const md = monDate(t), p = at(j - 1);
      if(p.k === 'since' && at(j + 1).k === 'and' && at(j + 2).k === 'mon'){ use(j - 1, j, j + 1, j + 2); Q.dates = { from: md.from, to: monDate(at(j + 2)).to, raw: p.raw + ' ' + t.raw + ' to ' + at(j + 2).raw }; }
      else if(p.k === 'between' && at(j + 1).k === 'and' && at(j + 2).k === 'mon'){ use(j - 1, j, j + 1, j + 2); Q.dates = { from: md.from, to: monDate(at(j + 2)).to, raw: t.raw + ' to ' + at(j + 2).raw }; }
      else if(at(j + 1).k === 'since' && at(j + 1).raw === 'se'){ use(j, j + 1); Q.dates = { from: md.from, to: null, raw: t.raw + ' se' }; }
      else if(p.k === 'since'){ use(j - 1, j); Q.dates = { from: md.from, to: null, raw: 'since ' + t.raw }; }
      else if(p.k === 'before' || (p.k === 'op' && (p.op === 'lt' || p.op === 'lte'))){ use(j - 1, j); Q.dates = { from: null, to: p.op === 'lte' ? md.to : new Date(md.from.getTime() - 864e5), raw: 'before ' + t.raw }; }
      else { use(j); if(p.k === 'during') use(j - 1); Q.dates = { from: md.from, to: md.to, raw: t.raw }; }
    });
    // leftover "for 6 months" / "6 mahine se" -> the stats window
    T.forEach((t, j) => {
      if(t.used || t.k !== 'num' || at(j + 1).k !== 'unit' || !'mwdy'.includes(at(j + 1).u)) return;
      const u = at(j + 1).u, n = t.v; use(j, j + 1);
      setWindow(u === 'm' ? n : u === 'w' ? Math.round(n / 4.345) : u === 'd' ? Math.round(n / 30.4) : n * 12, t.raw + ' ' + at(j + 1).raw);
    });
    // what kind of date: sold or received
    const soldCtx = T.some(t => (t.k === 'field' && t.f === 'YTD Sold') || (t.k === 'state' && /sold|sell/i.test(t.read)));
    const recvCtx = T.some(t => t.k === 'recv' || (t.k === 'field' && t.f === '__totalRcvd' && !t.used));
    T.forEach((t, j) => { if(t.k === 'recv') use(j); });
    if(Q.dates) Q.dates.mode = Q.dates.recv || recvCtx || !soldCtx ? 'lrcv' : 'sales';

    // 7. names, vendors, items, CPC, negation
    let neg = false, cue = null, next = -1;
    const keep = j => { next = j + 1; };   // a "not" or a field word carries on through a list: "not V1892, V0742 or V1000"
    const addDim = (d, v) => {
      const o = Q.dims[d] || (Q.dims[d] = { inc: [], exc: [] });
      const L = neg ? o.exc : o.inc; if(!L.includes(v)) L.push(v);
    };
    const contains = (d, raw) => { const q = keyOf(words(raw)), hits = [...D.vals[d]].filter(v => keyOf(words(D.label[d + v] || v)).includes(q)); return hits.length && hits.length <= 60 ? hits : null; };
    for(let j = 0; j < T.length; j++){
      const t = T[j];
      if(j !== next){ neg = false; cue = null; }
      if(t.used) continue;
      if(t.k === 'neg'){ neg = true; use(j); keep(j); continue; }
      if(t.k === 'cue'){ cue = t.d; use(j); keep(j); continue; }
      if(cue === 'plan' && ['word', 'fill', 'dim'].includes(t.k)){
        const plans = FULL_VALUE_LISTS['Current Plan Code'], s = t.raw.replace(/\s+/g, '').toUpperCase();
        if(s.length <= 6 && [...s].every(c => plans.includes(c))){ use(j); [...s].forEach(c => addDim('plan', c)); keep(j); continue; }
      }
      if(t.k === 'and' || (t.k === 'fill' && /^(or|ya|aur|is|are|of|the|a|an|=|ka|ki|ke|named|called|like)$/.test(t.raw) && (neg || cue))){ use(j); if(neg || cue) keep(j); continue; }
      if(t.k === 'state'){
        use(j);
        if(neg && t.conds.length === 1 && /In stock|On order|Discounted/.test(t.read)){   // "not in stock" etc.
          const [f, r] = t.conds[0]; addCond(f, r.from != null ? { to: 0 } : { from: 0, fx: true }, 'Not ' + t.read.replace(/ \(.*/, '').toLowerCase()); Q.read.push('Not ' + t.read.replace(/ \(.*/, '').toLowerCase());
        } else {
          t.conds.forEach(([f, r]) => addCond(f, { ...r }, t.read));
          if(t.sort && !Q.sort){ Q.sort = t.sort; Q.sortSaid = true; }
          if(t.plans) t.plans.forEach(p => addDim('plan', p));
          if(t.cons) Q.cons = t.cons;
          Q.read.push(t.read);
        }
        continue;
      }
      if(t.k === 'vendor'){ use(j); addDim('vendor', t.code); keep(j); continue; }
      if(t.k === 'item'){ use(j); addDim('item', t.code); keep(j); continue; }
      if(t.k === 'num'){
        const code = t.raw.toUpperCase();
        if(cue === 'vendor' && t.raw.length <= 4){ use(j); addDim('vendor', 'V' + t.raw.padStart(4, '0')); keep(j); continue; }
        if(D.items.has(code)){ use(j); addDim('item', code); keep(j); continue; }
        continue;
      }
      if(cue === 'vendor' && ['word', 'dim', 'fill', 'field'].includes(t.k)){
        let got = null, n = 0;
        for(let m = 4; m >= 1 && got == null; m--){
          const ws = T.slice(j, j + m); if(ws.length < m || ws.some(x => x.used || !['word', 'dim', 'fill', 'field'].includes(x.k))) continue;
          const r = vendorNameLookup(ws.map(x => x.raw).join(' '));
          if(r.type === 'code' || r.type === 'resolved'){ got = r.code; n = m; }
          else if(r.type === 'ambiguous' && m === 1){ use(j); Q.notes.push('Vendor “' + t.raw + '” matches ' + r.codes.length + ' vendors (' + r.codes.slice(0, 6).join(', ') + (r.codes.length > 6 ? '…' : '') + '). Type the code.'); got = ''; }
        }
        if(got){ for(let m = 0; m < n; m++) use(j + m); addDim('vendor', got.toUpperCase()); keep(j + n - 1); continue; }
        if(got === '') continue;
        if(t.k === 'word'){ use(j); Q.notes.push('No vendor matches “' + t.raw + '”.'); continue; }
      }
      if(t.k === 'dim'){
        let c = t.c;
        if(cue && RAW[cue]){
          const only = c.filter(e => e.d === cue);
          if(only.length) c = only;
          else { const h = contains(cue, t.raw); if(h){ use(j); h.forEach(v => addDim(cue, v)); keep(j); continue; } }
        }
        const top = DIMS.find(([d]) => c.some(e => e.d === d));
        use(j); c.filter(e => e.d === top[0]).forEach(e => addDim(e.d, e.v)); keep(j); continue;
      }
      if(t.k === 'word' && cue && RAW[cue]){   // "range zind": any value containing it
        const h = contains(cue, t.raw);
        if(h){ use(j); h.forEach(v => addDim(cue, v)); keep(j); continue; }
      }
      if(t.k === 'field'){
        use(j); Q.lastField = t.f;
        if(neg){ addCond(t.f, { to: 0 }, 'No ' + FLABEL[t.f]); Q.read.push('No ' + FLABEL[t.f]); }
        else if(t.f === 'YTD Sold' && /^(sold|selling|sell|bika|sold in|sales in|sale in)$/.test(t.raw)){ if(!Q.dates) addCond('YTD Sold', { from: 0, fx: true }); }
        else if(t.f === '__totalRcvd' && Q.dates){}   // "received since October": the dates say it
        else if(!Q.sort) Q.sort = [t.f, Q.sortDir || 'desc'];
        continue;
      }
      if(t.k !== 'word'){ use(j); continue; }   // fillers, stray time / comparison words
      // a vendor's full name typed without "vendor"
      if(t.raw.length >= 5 && VENDOR_NAME_TO_CODE[t.raw]){ use(j); addDim('vendor', VENDOR_NAME_TO_CODE[t.raw].toUpperCase()); keep(j); continue; }
    }
    // "not sold since October": no sales in those months
    if(Q.dates && Q.dates.mode === 'sales' && Q.conds.some(c => c.f === 'YTD Sold' && c.to === 0 && !c.from)){
      Q.noSaleSince = Q.dates; Q.dates = null; Q.conds = Q.conds.filter(c => !(c.f === 'YTD Sold' && c.to === 0 && !c.from));
    }
    // names from different levels with no item in common mean either one ("lighting and kids"): say it at the
    // deepest level named, so every page's filters can hold it
    const LV = ['cat', 'dept', 'group', 'sub', 'puda'].filter(d => Q.dims[d] && Q.dims[d].inc.length);
    if(LV.length > 1){
      const sets = LV.map(d => { const w = new Set(Q.dims[d].inc); return STOCK_ITEMS_ALL.filter(it => w.has(dimVal(d, it))); });
      const codes = sets.map(a => new Set(a.map(it => it['Item Code'])));
      if(!sets[0].some(it => codes.every(c => c.has(it['Item Code'])))){
        const deep = LV[LV.length - 1], vals = new Set();
        sets.forEach(a => a.forEach(it => vals.add(dimVal(deep, it))));
        Q.either = LV.map(d => Q.dims[d].inc.map(v => D.label[d + v] || v).join(', ')).join(' or ');
        LV.forEach(d => { const exc = Q.dims[d].exc; delete Q.dims[d]; if(exc.length) Q.dims[d] = { inc: [], exc }; });
        Q.dims[deep] = { inc: [...vals], exc: (Q.dims[deep] || {}).exc || [], either: true };
      }
    }
    // 8. what's left: words in item descriptions, else not understood
    let run = [];
    const flush = () => { if(run.length) Q.desc.push(run.join(' ')); run = []; };
    T.forEach((t, j) => {
      if(t.used){ flush(); return; }
      if(t.k === 'word' && (D.desc.has(t.raw) || D.desc.has(sing(t.raw)))){ run.push(t.raw); return; }
      if(t.k === 'num' && at(j + 1).k === 'word' && D.desc.has(at(j + 1).raw)){ run.push(t.raw); return; }
      flush();
      if(t.k === 'word' || t.k === 'num') Q.skipped.push(t.raw);
    });
    flush();
    describe(Q);
    return Q;
  }
  function describe(Q){
    const R = Q.read;
    const lab = (d, v) => d === 'vendor' ? v : d === 'plan' ? v : (D.label[d + v] || v);
    if(Q.either) R.push(Q.either);
    Object.entries(Q.dims).forEach(([d, o]) => {
      if(o.inc.length && !o.either) R.push(DIM_LABEL[d] + ': ' + o.inc.slice(0, 8).map(v => lab(d, v)).join(', ') + (o.inc.length > 8 ? ' +' + (o.inc.length - 8) : ''));
      if(o.exc.length) R.push(DIM_LABEL[d] + ' not ' + o.exc.slice(0, 8).map(v => lab(d, v)).join(', '));
    });
    Q.conds.filter(c => !c.read).forEach(c => R.push(condText(c)));
    if(Q.window) R.push('Stats window: ' + (Q.window === 'all' ? 'all 12 months' : 'last ' + Q.window + ' months'));
    if(Q.dates) R.push((Q.dates.mode === 'sales' ? 'Sold ' : 'Received ') + dateText(Q.dates));
    if(Q.noSaleSince) R.push('No sales ' + dateText(Q.noSaleSince));
    if(Q.desc.length) R.push('Description has: ' + Q.desc.join(', '));
    if(Q.grp) R.push(CAT_GROUP_LABEL[Q.grp]);
    if(Q.sort && (Q.top || !Q.sortSaid)) R.push((Q.top ? 'Top ' + Q.top + ' by ' : 'Sorted by ') + fieldLabel(Q.sort[0]) + (Q.sort[0] === 'Lrcv Date' ? (Q.sort[1] === 'desc' ? ', newest first' : ', oldest first') : Q.sort[1] === 'desc' ? ', highest first' : ', lowest first'));
    Q.useful = R.length > 0;
  }
  function fieldLabel(f){
    const m = /^__(sold|stock)_(\d+)$/.exec(f);
    if(m) return (m[1] === 'sold' ? 'Sold ' : 'Received ') + monthColLabel(MONTH_WINDOW[+m[2]]);
    return FLABEL[f] || f;
  }
  function condText(c){
    const f = v => v.toLocaleString('en-US'), L = fieldLabel(c.f);
    if(c.from != null && c.to != null) return c.from === c.to ? L + ' = ' + f(c.from) : c.fx || c.tx ? L + (c.fx ? ' more than ' : ' at least ') + f(c.from) + (c.tx ? ', under ' : ', up to ') + f(c.to) : L + ' ' + f(c.from) + ' to ' + f(c.to);
    if(c.from != null) return L + (c.fx ? ' more than ' : ' at least ') + f(c.from);
    return L + (c.tx ? ' under ' : ' up to ') + f(c.to);
  }
  function dateText(d){ return !d.to ? 'from ' + formatDMY(d.from) : !d.from ? 'up to ' + formatDMY(d.to) : formatDMY(d.from) + ' – ' + formatDMY(d.to); }

  /* ---------- run ---------- */
  const AP_DIM = { cat: 'Category Code', dept: 'Department Desc', group: 'Group Desc', puda: 'PUDA Desc', plan: 'Current Plan Code', vendor: 'Vendor Code', range: 'Range Name', event: 'Event', life: 'Lifestyle', pp: 'Price Point' };
  const SCOPE_DIM = { cat: 'cat', dept: 'dept', group: 'group', sub: 'sub', puda: 'puda', plan: 'plan', vendor: 'vendor', range: 'range', event: 'event', life: 'life', pp: 'pp' };
  const HASH = { all: 'products', gallery: 'pictures', dashboard: 'dashboard', sales: 'sales', salessum: 'salessum', compare: 'compare', simpim: 'simpim', options: 'options', podata: 'podata', trip: 'trip', review: 'review', ranges: 'ranges', lookup: 'lookup', cpcfix: 'cpcfix' };
  const allVals = d => d === 'plan' ? FULL_VALUE_LISTS['Current Plan Code'] : d === 'vendor' ? [...VENDOR_CODES] : [...D.vals[d]];
  const pick = (d, o) => { const inc = o.inc.length ? o.inc : allVals(d); return o.exc.length ? inc.filter(v => !o.exc.includes(v)) : inc; };
  const itemDim = (d, it) => d === 'plan' ? String(it['Current Plan Code'] || '').toUpperCase() : d === 'vendor' ? String(it['Vendor Code']).toUpperCase() : d === 'item' ? String(it['Item Code']).toUpperCase() : dimVal(d, it);

  function run(Q){
    const notes = Q.notes.slice();
    let view = Q.view || (canSeeAcc('all') ? 'results' : 'all');   // no page named: the results page for the sentence (24-Dec-2026)
    const items = Q.dims.item ? pick('item', Q.dims.item) : [];
    const onlyItem = items.length === 1 && Object.keys(Q.dims).length === 1 && !Q.conds.length && !Q.dates && !Q.desc.length && !Q.ask;
    if((view === 'lookup' && items.length) || (onlyItem && (view === 'all' || view === 'results'))){
      navigate('item=' + encodeURIComponent(items[0]));
      if(items.length > 1) notes.push('Item Lookup shows one item at a time: opened ' + items[0] + '.');
      return done(notes);
    }
    if((view === 'cpcfix' && !canSeeCpcFix()) || view === 'lookup') view = 'all';
    const accKey = view === 'gallery' ? 'gallery' : view;
    if(typeof canSeeAcc === 'function' && !canSeeAcc(accKey)){ notes.push('That page is switched off for you; showing All Products.'); view = 'all'; }
    if(view === 'results'){ window.smartSearch.last = { text: Q.text, Q }; try { sessionStorage.setItem('ii.lastSearch', Q.text); } catch(e){} navigate('results'); return done(notes); }
    if(view === 'all' || view === 'gallery') runGrid(Q, notes);
    else runScope(Q, view, notes);
    navigate(HASH[view]);
    return done(notes);
  }
  function done(notes){ if(notes.length) uiToast(notes.join(' '), 'bad'); return notes; }

  function runGrid(Q, notes){
    const cols = activeColumnLayout().flatMap(e => e.type === 'core' ? [e] : e.cols), colOf = f => cols.find(c => c.field === f);
    // start clean (Clear all, without its redraw)
    gridFocus = null; gridColFilters.clear();
    Object.keys(activeFilters).forEach(k => activeFilters[k].clear());
    document.querySelectorAll('.filter-search').forEach(s => { if(s.value){ s.value = ''; s.dispatchEvent(new Event('input')); } });
    const win = Q.window || 'all', ws = document.getElementById('statsWindowSelect');
    if(ws && ws.value !== win){ ws.value = win; ws.dispatchEvent(new Event('change')); }
    gridCons = Q.cons || 'out'; const cs = document.getElementById('gridConsSel'); if(cs) cs.value = gridCons;
    setGridCatGroup(Q.grp || '');
    gridPage = 0;
    const tests = [], parts = [];
    // names
    Object.entries(Q.dims).forEach(([d, o]) => {
      if(d === 'item') return;
      if(!o.inc.length){ const x = new Set(o.exc); tests.push(it => !x.has(itemDim(d, it))); parts.push(DIM_LABEL[d] + ' not ' + o.exc.slice(0, 4).map(v => D.label[d + v] || v).join(', ')); return; }
      const vals = pick(d, o);
      if(AP_DIM[d]){ const L = AP_DIM[d]; vals.forEach(v => activeFilters[L].add(filterKey(L, d === 'puda' ? v : v))); return; }
      const col = colOf(RAW[d]);
      if(!col){ notes.push(DIM_LABEL[d] + ' is not a column you can see; left out.'); return; }
      const want = new Set(vals), keep = new Set();
      STOCK_ITEMS_ALL.forEach(it => { if(want.has(dimVal(d, it))) keep.add(gridCellText(it, col)); });
      gridColFilters.set(col.field, { col, keep });
    });
    document.querySelectorAll('.filter-opt input[data-filter]').forEach(cb => {
      const on = activeFilters[cb.dataset.filter].has(filterKey(cb.dataset.filter, cb.value));
      cb.checked = on; cb.closest('.filter-opt').classList.toggle('checked', on);
    });
    updateFilterCounts(); updateFilterAvailability();
    // figures
    Q.conds.forEach(c => {
      const col = colOf(c.f);
      if(!col){ notes.push(fieldLabel(c.f) + ' is not a column you can see; “' + condText(c) + '” left out.'); return; }
      gridColFilters.set(c.f, { col, range: { from: c.from == null ? null : c.from, to: c.to == null ? null : c.to, fx: !!c.fx, tx: !!c.tx } });
    });
    // sort
    gridSort = [];
    if(Q.sort){ if(colOf(Q.sort[0]) || Q.sort[0] === 'Lrcv Date') gridSort = [{ field: Q.sort[0], dir: Q.sort[1] }]; else notes.push('Cannot sort by ' + fieldLabel(Q.sort[0]) + ': not a column you can see.'); }
    // what the filters can't say: item lists, description words, "no sales since", top N
    if(Q.dims.item){ const s = new Set(pick('item', Q.dims.item)); tests.push(it => s.has(String(it['Item Code']).toUpperCase())); parts.push((Q.dims.item.inc.length ? '' : 'not ') + [...(Q.dims.item.inc.length ? Q.dims.item.inc : Q.dims.item.exc)].slice(0, 4).join(', ')); }
    Q.desc.forEach(p => { const n = p.toLowerCase(); tests.push(it => words(it['Description']).join(' ').includes(n)); parts.push('“' + p + '”'); });
    if(Q.noSaleSince){ const ms = monthsBetween(Q.noSaleSince.from || new Date(2024, 0, 1), Q.noSaleSince.to || new Date()); tests.push(it => rangeSum(it, ms, 'sales') === 0); parts.push('no sales ' + dateText(Q.noSaleSince)); }
    if(tests.length){
      const codes = STOCK_ITEMS_ALL.filter(it => tests.every(t => t(it))).map(it => it['Item Code']);
      gridFocus = { label: 'Search: ' + parts.join(', '), codes: new Set(codes) };
    }
    // dates last: gridDatesSet redraws the tags and the table
    const mode = Q.dates ? Q.dates.mode : 'lrcv', ms = document.getElementById('dateRangeModeSelect');
    gridDateRangeMode = mode; if(ms) ms.value = mode;
    if(Q.top){
      if(Q.dates) Object.assign(gridDateRange, { from: Q.dates.from, to: Q.dates.to });
      const top = sortGridItems(getFilteredItems()).slice(0, Q.top).map(it => it['Item Code']);
      gridFocus = { label: 'Top ' + Q.top + ' by ' + fieldLabel(gridSort[0] ? gridSort[0].field : 'YTD Sold') + (gridFocus ? ' · ' + gridFocus.label.replace(/^Search: /, '') : ''), codes: new Set(top) };
    }
    gridDatesSet(Q.dates ? Q.dates.from : null, Q.dates ? Q.dates.to : null);
    renderFilterChips();
  }

  function runScope(Q, view, notes){
    const left = [];
    if(Q.conds.length) left.push(Q.conds.map(condText).join(', '));
    if(Q.dates || Q.noSaleSince) left.push('dates');
    if(Q.desc.length) left.push('description words');
    if(Q.dims.item) left.push('item codes');
    if(Q.sort) left.push('sorting');
    ['color', 'origin', 'fabric'].forEach(d => { if(Q.dims[d]) left.push(DIM_LABEL[d]); });
    const slot = { dashboard: DASH_SLOT, simpim: SIM_SLOT, options: OPT_SLOT, podata: PODATA_SLOT, review: PR_SLOT, trip: TRIP_SLOT, compare: CMP_SLOT, sales: SALES_STOCK_SLOT }[view];
    if(slot){
      if(view === 'podata' && !poDataScope) poDataLoadScope();
      const s = view === 'sales' ? { cat: '', dept: '', group: '', puda: '', plan: '', range: '', life: '', event: '' } : { ...DASH_SCOPE_DEFAULTS };
      if(view !== 'sales') s.grp = Q.grp || '';
      Object.entries(Q.dims).forEach(([d, o]) => {
        const k = SCOPE_DIM[d]; if(!k || !(k in s)) return;
        let vals = pick(d, o);
        if(d === 'cat') vals = vals.map(v => D.label['cat' + v] || v);
        if(d === 'puda'){ const want = new Set(vals); vals = [...new Set(ITEMS.filter(it => want.has(pudaProductName(it['PUDA Desc']))).map(it => it['PUDA Desc']))]; }
        s[k] = vals;
      });
      if(view === 'simpim' && (Q.dims.event || Q.dims.life || Q.dims.pp)) left.push('Event / Lifestyle / Price Point');
      if(view === 'sales'){ ['vendor', 'sub', 'pp'].forEach(d => { if(Q.dims[d]) left.push(DIM_LABEL[d]); }); salesTab = 'stock'; }
      slot.set(s);
      if(slot.setAmb) slot.setAmb(null);
    } else if(Object.keys(Q.dims).length) left.push('filters');
    if(left.length) notes.push('This page can’t use: ' + left.join('; ') + '. Leave the page name out to see them on All Products.');
  }

  window.smartSearch = { parse, run, esc, apply: runGrid, fieldLabel, condText, dimLabel: d => DIM_LABEL[d], valLabel: (d, v) => (data(), D.label[d + v] || v), dimVal, RAW };
})();
