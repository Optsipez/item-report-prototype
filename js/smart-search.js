/* Smart search (23-Dec-2026, widened 24-Dec): type a sentence, get the app's own filters. No AI and no
   outside service: the words are matched against the data's own names (departments, groups, PUDA, ranges,
   colours, sizes, currencies, vendors, stores, item codes, PO numbers...) and fixed lists of field /
   comparison / time words, English and Hinglish, number words included ("top ten", "5 lakh").
   parse() says how it read the sentence (tags) and lists every word it did not understand, so nothing is
   dropped silently. run() sets All Products / Pictures' filters, another page's Show me filters, or opens
   the search results page (search-results.js). Numbers the user writes are never invented: "high stock"
   sorts, it does not pick a threshold; Reorder now, Overstock, Rising / Falling, late POs are the Stock
   Dashboard's own rules (dashCompute). Used by the Ctrl+K box (nav.js). */
(function(){
  const esc = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
  const sing = w => w.length < 4 || /\d/.test(w) ? w : /ies$/.test(w) ? w.slice(0, -3) + 'y' : /(ches|shes|sses|xes)$/.test(w) ? w.slice(0, -2) : /[^su]s$/.test(w) ? w.slice(0, -1) : w;
  // number words -> digits: "top ten", "under fifty", "two thousand five hundred", "5 lakh", "a dozen"
  const NUM1 = {};
  'one two three four five six seven eight nine ten eleven twelve thirteen fourteen fifteen sixteen seventeen eighteen nineteen'.split(' ').forEach((w, i) => { NUM1[w] = i + 1; });
  'twenty thirty forty fifty sixty seventy eighty ninety'.split(' ').forEach((w, i) => { NUM1[w] = (i + 2) * 10; });
  Object.assign(NUM1, { fourty: 40, paanch: 5, panch: 5, saat: 7, aath: 8, das: 10, bees: 20, pachas: 50, pachaas: 50 });
  const SCALE = { hundred: 100, sau: 100, thousand: 1e3, hazaar: 1e3, hazar: 1e3, hajar: 1e3, hajaar: 1e3, lakh: 1e5, lakhs: 1e5, lac: 1e5, lacs: 1e5, crore: 1e7, crores: 1e7, million: 1e6, dozen: 12 };
  const LEAD1 = /^(top|bottom|first|last|past|best|worst|under|over|above|below|than|upto|within)$/;   // "one" is a number only after these
  const isNum = x => /^\d+(\.\d+)?$/.test(x || '');
  function numWords(a){
    const out = [];
    for(let i = 0; i < a.length;){
      const w = a[i], nx = a[i + 1];
      const start = (NUM1[w] != null && (w !== 'one' || SCALE[nx] || LEAD1.test(out[out.length - 1] || ''))) || (SCALE[w] && w !== 'dozen' && w !== 'million') || ((w === 'a' || isNum(w)) && SCALE[nx]);
      if(!start){ out.push(w); i++; continue; }
      let total = 0, cur = 0, j = i;
      for(; j < a.length; j++){
        const x = a[j];
        if(j === i && isNum(x)) cur = +x;
        else if(j === i && x === 'a') cur = 1;
        else if(NUM1[x] != null && (j === i || SCALE[a[j - 1]] || a[j - 1] === 'and' || (NUM1[a[j - 1]] >= 20 && NUM1[x] < 10))) cur += NUM1[x];
        else if(SCALE[x]){ const s = SCALE[x]; if(s >= 1e3){ total += (cur || 1) * s; cur = 0; } else cur = (cur || 1) * s; }
        else if(x === 'and' && SCALE[a[j - 1]] && NUM1[a[j + 1]] != null) continue;
        else break;
      }
      out.push(String(Math.round((total + cur) * 100) / 100)); i = j;
    }
    return out;
  }
  function words(s){
    return numWords(String(s == null ? '' : s).normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase()
      .replace(/(\d),(?=\d{3}\b)/g, '$1')                        // 1,000
      .replace(/(\d+(?:\.\d+)?)\s*k\b/g, (m, n) => String(+n * 1000))   // 5k
      .replace(/(\d)\s*-\s*(\d)/g, '$1 to $2')                   // 10-50
      .replace(/'(\d{2})\b/g, ' $1')                             // nov'26
      .replace(/>=|=>|≥/g, ' >= ').replace(/<=|=<|≤/g, ' <= ').replace(/([^<>=])([<>=])(?!=)/g, '$1 $2 ').replace(/^([<>=])/, '$1 ')
      .replace(/(\d)\s*%/g, '$1 % ').replace(/(\d)\+/g, '$1 + ')
      .replace(/(\D)\.|\.(\D)|\.$/g, '$1 $2')
      .split(/[^a-z0-9.%+<>=]+/).filter(Boolean));
  }
  const keyOf = ws => ws.filter(w => w !== 'and').map(sing).join(' ');
  const MONTH_WORDS = ['jan|january', 'feb|february|febuary', 'mar|march', 'apr|april', 'may', 'jun|june', 'jul|july', 'aug|august', 'sep|sept|september', 'oct|october', 'nov|november', 'dec|december'];
  const MONTH_OF = {}; MONTH_WORDS.forEach((s, m) => s.split('|').forEach(w => { MONTH_OF[w] = m; }));
  // exact days -> one dtYYYYMMDD word: "1 Oct", "1st October 2026", "Oct 1", "01/10/2026", "2026-10-01", "1-Oct-26"
  const MON_RE = 'jan(?:uary)?|feb(?:ruary|uary)?|mar(?:ch)?|apr(?:il)?|may|june?|july?|aug(?:ust)?|sep(?:t(?:ember)?)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?';
  const dtTok = (y, m, d) => { const x = new Date(y, m, d); return x.getFullYear() === y && x.getMonth() === m && x.getDate() === d ? ' dt' + y + String(m + 1).padStart(2, '0') + String(d).padStart(2, '0') + ' ' : null; };
  const yy = s => s.length === 2 ? 2000 + +s : +s;
  const lastY = (m, d) => { const t = new Date(), y = t.getFullYear(); return new Date(y, m, d) > t ? y - 1 : y; };   // no year: the last one that has passed
  function dateWords(s){
    return s
      .replace(/\b(20\d{2})-(\d{1,2})-(\d{1,2})\b/g, (m, y, mo, d) => dtTok(+y, mo - 1, +d) || m)
      .replace(/\b(\d{1,2})[\/.](\d{1,2})[\/.](20\d{2}|2\d|3[0-5])\b/g, (m, d, mo, y) => dtTok(yy(y), mo - 1, +d) || m)
      .replace(/\b(\d{1,2})-(\d{1,2})-(20\d{2})\b/g, (m, d, mo, y) => dtTok(+y, mo - 1, +d) || m)
      .replace(new RegExp('\\b(\\d{1,2})(?:st|nd|rd|th)?[\\s\\-\\/]*(' + MON_RE + ')\\b\\.?(?:[\\s\\-\\/,\']+(20\\d{2}|2\\d|3[0-5])\\b)?', 'g'), (m, d, mo, y) => { const mi = MONTH_OF[mo]; return dtTok(y ? yy(y) : lastY(mi, +d), mi, +d) || m; })
      .replace(new RegExp('\\b(' + MON_RE + ')\\b\\.?\\s+(\\d{1,2})(st|nd|rd|th)?\\b(?:,?\\s*(20\\d{2})\\b)?', 'g'), (m, mo, d, th, y) => {
        if(!y && !th && /^2[4-6]$/.test(d)) return m;   // "nov 26" stays November 2026
        const mi = MONTH_OF[mo]; return dtTok(y ? +y : lastY(mi, +d), mi, +d) || m;
      });
  }

  /* ---------- fixed words ---------- */
  const F = {};   // key -> token
  const put = (list, tok) => list.split('|').forEach(p => { F[keyOf(words(p))] = tok; });
  const FIELDS = [
    ['SOH', 'SOH', 'soh|stock|stocks|stock on hand|on hand|inventory|qty on hand|closing stock|stk|maal'],
    ['Nav Stock', 'Nav Stock', 'nav stock|nav stk|nav'],
    ['__whsoh', 'WH SOH', 'wh soh|warehouse stock|warehouse|wh stock|wh qty'],
    ['SR Qty', 'SR Qty', 'sr qty|store stock|showroom stock|store qty|showroom qty|shop stock|stock in store|stock in all store|stock in shop|stock in showroom|stock in mall|stock at store|stock at all store'],
    ['PO-Qty', 'PO Qty', 'po|po qty|pos|order qty|pending order|pending po|open po|purchase order|po quantity|order'],
    ['AVG', 'AVG', 'avg|average|average sale|average sales|avg sale|avg sales|monthly sale|monthly sales|rate of sale|ros|fnl avg|final average|final avg'],
    ['SM', 'SIM', 'sim|stock in month|stock in months|month of stock|months of stock|stock cover|cover'],
    ['PM', 'PIM', 'pim|po in month|po in months'],
    ['__tim', 'TIM', 'tim|sim + pim|sim plus pim|total cover|cover with po|cover including po|cover incl po|total in months'],
    ['YTD Sold', 'Sold', 'sold|sale|sales|ytd|ytd sold|units sold|qty sold|sold qty|selling|sell|bika|bikri|seller|sellers'],
    ['__net', 'Net sales', 'net sales|net sale|sales value|sale value|sales aed|revenue|turnover|value of sales|sales amount|sold value|sales in aed|net amount'],
    ['__mrgpct', 'Margin %', 'margin %|margin percent|margin percentage|gp|gp %|gross profit|gross margin|gm %|profit margin|profit|profitable|profitability|munafa'],
    ['__totalRcvd', 'Total Received', 'received|total received|received qty|rcvd|grn qty'],
    ['__rec', 'Recovery %', 'recovery|recovery %|recovery percent|recovery percentage|sell through|sell thru|sellthrough|sell through %'],
    ['Store Count', 'Store count', 'store count|branch count|number of stores|no of stores|sr count|showroom count|stores count'],
    ['L-Cost (Aed)', 'L-Cost', 'cost|l cost|lcost|landed cost|landed|l-cost'],
    ['Was (Aed)', 'Was', 'was|was price|original price|old price|mrp'],
    ['Now (Aed)', 'Now', 'now|now price|price|selling price|retail|retail price|current price|rate|daam|keemat|kimat'],
    ['Disct%', 'Discount %', 'discount|disc|disct|markdown|off'],
    ['Mrg 2Y', 'Margin', 'margin|mrg|margin factor|hist margin|mrg factor|factor'],
    ['Lrcv Qty', 'Lrcv Qty', 'lrcv qty|last received qty|last receipt qty|last grn qty'],
    ['__age', 'Stock age', 'stock age|stk age|age|aging|ageing|aged|age of stock'],
    ['__lead', 'Lead time', 'lead time|leadtime|lead days|lead time days|delivery time|supply time|production time'],
    ['First FOB', 'First FOB', 'first fob'],
    ['Previous FOB Cost', 'Previous FOB', 'previous fob|prev fob'],
    ['Latest FOB Cost', 'Latest FOB', 'fob|latest fob|fob cost|fob price'],
  ];
  const FLABEL = {};
  FIELDS.forEach(([f, l, ws]) => { FLABEL[f] = l; put(ws, { k: 'field', f }); });
  FLABEL['Lrcv Date'] = 'Lrcv Date'; FLABEL.__ps = 'Sold'; FLABEL.__sk = 'Stock';
  // comparisons; post: may follow the number ("50 se kam", "50 or more")
  put('>|over|above|more than|greater than|higher than|bigger than|exceeding|exceed|exceeds|beyond|zyada|jyada|adhik|upar', { k: 'op', op: 'gt' });
  put('se zyada|se jyada|se upar|se adhik|se bada|se badi|se jada', { k: 'op', op: 'gt', post: true });
  put('>=|at least|atleast|min|minimum|not less than|no less than', { k: 'op', op: 'gte' });
  put('or more|or above|or higher|ya zyada|ya usse zyada|plus|+', { k: 'op', op: 'gte', post: true });   // "and above" / "and below": the tokenizer ("and" is no key word)
  put('<|under|below|less than|lower than|fewer than|smaller than|kam|neeche|niche', { k: 'op', op: 'lt' });
  put('se kam|se neeche|se niche|se chota|se choti', { k: 'op', op: 'lt', post: true });
  put('<=|at most|atmost|max|maximum|up to|upto|not more than|no more than|till|tak', { k: 'op', op: 'lte' });
  put('or less|or below|or lower|or fewer|ya kam|tak hi', { k: 'op', op: 'lte', post: true });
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
  put('last year|previous year|pichle saal|pichla saal|ly', { k: 'rel', r: 'lasty' });
  put('this week|is hafte|current week|is week', { k: 'rel', r: 'thisw' });
  put('last week|previous week|past week|pichle hafte|pichla hafta', { k: 'rel', r: 'lastw' });
  put('today|aaj', { k: 'rel', r: 'today' });
  put('yesterday', { k: 'rel', r: 'yday' });
  put('this quarter|current quarter|is quarter', { k: 'rel', r: 'thisq' });
  put('last quarter|previous quarter|pichla quarter', { k: 'rel', r: 'lastq' });
  put('q1|quarter 1|first quarter|1st quarter', { k: 'qtr', w: 'q1' }); put('q2|quarter 2|second quarter|2nd quarter', { k: 'qtr', w: 'q2' });
  put('q3|quarter 3|third quarter|3rd quarter', { k: 'qtr', w: 'q3' }); put('q4|quarter 4|fourth quarter|4th quarter|last quarter of', { k: 'qtr', w: 'q4' });
  put('h1|first half|1st half', { k: 'qtr', w: 'h1' }); put('h2|second half|2nd half', { k: 'qtr', w: 'h2' });
  put('since|from|after|starting|se', { k: 'since' });
  put('before|until|till date|prior to|older than|earlier than|pehle', { k: 'before' });
  put('during|in the month of', { k: 'during' });
  put('not|no|without|except|excluding|exclude|excl|other than|but not|apart from|minus|bina|nahi|nahin|na|non|leave out|hata ke|chhod ke|chod ke', { k: 'neg' });
  // pages (Page Access is checked when it runs)
  put('picture|pictures|photo|photos|image|images|pic|pics|gallery|slides|slide|tasveer|photo dikhao', { k: 'page', v: 'gallery' });
  put('stock dashboard|dashboard|overview|home page', { k: 'page', v: 'dashboard' });
  put('sales dashboard|sales report|sales page', { k: 'page', v: 'sales' });
  put('sales summary|summary', { k: 'page', v: 'salessum' });
  put('compare|comparison|compare page', { k: 'page', v: 'compare' });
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
  put('size|size master|sizes', { k: 'cue', d: 'size' });
  put('currency|currencies', { k: 'cue', d: 'cur' });
  put('origin|country|country of origin|made in|from country|coo', { k: 'cue', d: 'origin' });
  put('vendor|vendors|supplier|suppliers|vendor code|supplier code|vendor name|company', { k: 'cue', d: 'vendor' });
  put('cpc|plan|plan code|plan codes|current plan code|cpcs', { k: 'cue', d: 'plan' });
  put('item code|item codes|sku|skus|code|codes|article|item no|item number', { k: 'cue', d: 'item' });
  put('store|stores|branch|branches|showroom|showrooms|shop|shops|location|locations|dukan|mall|malls', { k: 'cue', d: 'store' });
  // sorting / top N
  put('top|best|first|highest|most|biggest|largest|maximum sale', { k: 'sort', dir: 'desc' });
  put('bottom|worst|lowest|least|smallest|fewest|minimum sale', { k: 'sort', dir: 'asc' });
  put('sort by|order by|sorted by|sort|arrange by|ordered by|rank by|ranked by', { k: 'sortby' });
  put('high to low|descending|desc|largest first|highest first|zyada se kam', { k: 'dir', dir: 'desc' });
  put('low to high|ascending|asc|smallest first|lowest first|kam se zyada', { k: 'dir', dir: 'asc' });
  put('by', { k: 'by' });
  // fixed meanings (only zero edges and the app's own rules, never an invented threshold)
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
  put('best seller|best sellers|top seller|top sellers|fast moving|fast movers|fast mover|best selling|top selling|hot selling|zyada bikne wale|most sold|highest sales|fast|fast selling|fast sellers', st('Best sellers first', [], { sort: ['YTD Sold', 'desc'] }));
  put('slow moving|slow movers|slow mover|slow sellers|slow seller|worst sellers|worst selling|least sold|lowest sales|kam bikne wale|slow|slow selling', st('Slow sellers first (in stock)', [['SOH', { from: 0, fx: true }]], { sort: ['YTD Sold', 'asc'] }));
  put('new arrivals|new arrival|newest|latest arrivals|just arrived|recently received|latest items|new items|naya maal', st('Newest received first', [], { sort: ['Lrcv Date', 'desc'] }));
  put('oldest|old stock|oldest first|purana maal', st('Oldest received first', [], { sort: ['Lrcv Date', 'asc'] }));
  put('expensive|costly|priciest|most expensive|highest price|high price|high priced|pricey|mehnga|mehenga|mehngi|mehnge', st('Most expensive first', [], { sort: ['Now (Aed)', 'desc'] }));
  put('cheap|cheapest|cheaper|lowest price|low price|low priced|affordable|inexpensive|sasta|saste|sasti', st('Cheapest first (priced items)', [['Now (Aed)', { from: 0, fx: true }]], { sort: ['Now (Aed)', 'asc'] }));
  put('running out|run out|runs out|will run out|run out of stock|khatam|finishing|about to run out|running low', st('Running out first (in stock and selling, lowest SIM first)', [['SOH', { from: 0, fx: true }], ['AVG', { from: 0, fx: true }]], { sort: ['SM', 'asc'], runout: true }));
  put('active|active items|active codes', st('Active (CPC A, K, C, P)', [], { plans: ['A', 'K', 'C', 'P'] }));
  put('with consignment|including consignment|incl consignment|consignment|consignment items|plus consignment|all consignment', st('Consignment included', [], { cons: 'all' }));
  put('without consignment|no consignment|excluding consignment|consignment out', st('Consignment out', [], { cons: 'out' }));
  put('consignment only|only consignment|just consignment|consignment items only', st('Consignment only', [], { cons: 'all', test: 'consonly' }));
  // lists worked out by the app's own rules or plain yes / no facts (TEST below)
  put('reorder|reorder now|to reorder|re order|need reorder|needs reorder|should reorder|repeat order|repeat orders|reorder list|need to order', st('Reorder now (the Stock Dashboard’s rules)', [], { test: 'reorder' }));
  put('overstock|overstocked|over stock|over stocked|excess stock|excess|too much stock|surplus', st('Overstock / slow (the Stock Dashboard’s rules)', [], { test: 'over' }));
  put('rising|risers|rising items|trending up|picking up|growing|improving', st('Rising (the Stock Dashboard’s rules)', [], { test: 'rising' }));
  put('falling|fallers|falling items|trending down|declining|slowing|slowing down|dropping|getting slower', st('Falling (the Stock Dashboard’s rules)', [], { test: 'falling' }));
  put('late|late po|late pos|delayed|delayed po|delayed pos|overdue|past eta|late order|late orders', st('On a late PO (past its ETA)', [], { test: 'late' }));
  put('arriving|landing|arriving soon|coming soon|due soon|landing soon|eta soon|arrive soon', st('On a PO arriving within 30 days', [], { test: 'soon' }));
  put('expired|expired po|expired pos|po expired|expired order|expired orders', st('On an expired PO (still Pending 15+ days after ETD)', [], { test: 'expired' }));
  put('below cost|under cost|less than cost|selling below cost|loss making|loss|at a loss|in loss|negative margin|price below cost|lower than cost|selling at loss|nuksan|ghata', st('Price below cost (Now under L-Cost)', [], { test: 'belowcost' }));
  put('no price|without price|unpriced|price missing|missing price|not priced|zero price|no now price|price nahi', st('No price (no Now, no Was)', [], { test: 'noprice' }));
  put('no picture|no pictures|no photo|no photos|no image|no images|without picture|without pictures|without photo|without photos|missing picture|missing pictures|missing photo|missing photos|picture missing|photo missing|no pic|no pics|without pic', st('No picture', [], { test: 'nopic' }));
  put('with picture|with pictures|with photo|with photos|with image|with images|has picture|has photo|having picture|having photo|with pic|with pics', st('Has a picture', [], { test: 'pic' }));
  put('never received|not received|no grn|no receipt|never arrived|not yet received|no lrcv|no receipt date|no lrcv date', st('No receipt on file (Lrcv Date is the 01-Jan-2015 default)', [], { test: 'norcv' }));
  put('fob up|fob increased|fob increase|fob went up|fob higher|fob rise|fob rose|fob hike', st('FOB up (Latest FOB above Previous)', [], { test: 'fobup' }));
  put('fob down|fob decreased|fob decrease|fob went down|fob lower|fob dropped|fob drop|fob reduced', st('FOB down (Latest FOB below Previous)', [], { test: 'fobdown' }));
  put('fob changed|fob change|new fob|fob revised|fob different', st('FOB changed (Latest FOB not Previous)', [], { test: 'fobchg' }));
  put('kaf', { k: 'grp', v: 'KAF' }); put('wos', { k: 'grp', v: 'WOS' });
  if(IS_OC){ put('fhk', { k: 'grp', v: 'KAF' }); put('ws', { k: 'grp', v: 'WOS' }); }
  put('2xl|oc|oc home|ochome', { k: 'biz' });
  put('sold in|sales in|sale in|sold at|sales at|sale at', { k: 'field', f: 'YTD Sold', verb: true });
  put('received in|arrived|arrived in|came|came in|aaya|aaye|grn|lrcv|lrcv date|received on|stock in|stocked|receipt', { k: 'recv' });
  // "same range as 100004", "similar to 100004", "other colours of 100004"
  put('same range as|same range|same collection as|same collection', { k: 'same', d: 'range' });
  put('same vendor as|same vendor|same supplier as|same supplier', { k: 'same', d: 'vendor' });
  put('same puda as|same puda|same type as|same product type as', { k: 'same', d: 'puda' });
  put('same group as|same group', { k: 'same', d: 'group' });
  put('same sub group as|same sub group|same subgroup as|same subgroup', { k: 'same', d: 'sub' });
  put('same department as|same department|same dept as|same dept', { k: 'same', d: 'dept' });
  put('same category as|same category', { k: 'same', d: 'cat' });
  put('same colour as|same color as|same colour|same color', { k: 'same', d: 'color' });
  put('similar to|similar|similar items to|alternative to|alternatives to|alternative for|alternatives for|substitute for|substitutes for|replacement for|instead of', { k: 'same', d: 'similar' });
  put('other colours of|other colors of|other colours|other colors|other colour|other color|colours of|colors of|colour options of|color options of|colour options|color options|variants of|variants|variant|other sizes of|other sizes|sizes of', { k: 'same', d: 'variants' });
  put('export|download|excel|xlsx|xls|in excel|to excel|as excel|excel file|excel sheet', { k: 'export' });
  put('clear|reset|clear all|clear filters|reset filters|remove filters|remove all filters|start over|start again|clear search|reset all', { k: 'clear' });
  // words that carry no meaning here
  put('but|yet|though|whereas|while|however|show|me|give|get|find|list|display|see|view|open|want|need|please|pls|plz|kindly|all|every|any|the|a|an|of|for|with|where|which|that|whose|who|those|these|there|here|is|are|was|were|be|been|has|have|having|had|do|does|did|can|could|would|should|will|i|we|you|my|our|your|us|it|its|in|on|at|than|then|also|too|just|only|item|items|product|thing|things|stuff|one|ones|line|lines|what|how|many|much|number|count|total|quantity|nos|hai|hain|ho|tha|thi|the|ka|ki|ke|ko|wala|wali|wale|jo|jinka|jinki|jinke|jiska|jiski|jiske|unka|unki|sab|sabhi|saare|sare|mujhe|hume|dikhao|dikha|dikhado|batao|bata|do|de|dedo|chahiye|kitne|kitna|kitni|kaun|konse|kaunse|kon|aur|ya|or|mein|me|main|par|pe|wo|ye|yeh|ab|abhi|tell|which ones|whats|what is|list of|show me|give me|let me see|currently|current|right|still|being|each|per|so|far|like|such|as|about|around|approx|approximately|nearly|almost|level|levels|value|values|figure|data|report|wise|vala|vali|wale items|are there|sa|wise|is there|do we have|we have|have we|when|kab|long|last till|go|going|get|will be|by when|growth|grew|grow|yoy|y o y|year on year|like for like|lfl|monthly|trend|month wise|monthwise|month on month|mahine wise|mahina wise|over time|breakdown|split|why|kyun|kyon|kyu|reason|reasons|explain|happened|drove|driven|driving|down|up|drop|dropped|fell|fall|falls|fallen|rose|went|increase|increased|decrease|decreased|decline|declined|change|changed|gire|gira|giri|gir|ghati|ghate|badhi|badhe|badha|hui|hua|hue|gaya|gayi|gaye', { k: 'fill' });   // question words: the questions step reads them from the sentence

  /* ---------- names from the data (built on first use) ---------- */
  let D = null;
  const DIMS = [   // priority when one name sits in several fields: the wider field wins
    ['cat', 'Category'], ['dept', 'Department'], ['group', 'Group'], ['sub', 'Sub Group'], ['puda', 'PUDA'],
    ['color', 'Colour'], ['life', 'Lifestyle'], ['event', 'Event'], ['pp', 'Price Point'], ['fabric', 'Fabric'], ['origin', 'Origin'], ['size', 'Size'], ['cur', 'Currency'], ['range', 'Range'],
  ];
  const DIM_LABEL = Object.fromEntries(DIMS);
  DIM_LABEL.vendor = 'Vendor'; DIM_LABEL.plan = 'CPC'; DIM_LABEL.item = 'Item'; DIM_LABEL.store = 'Store';
  const RAW = { cat: 'Catg Code', dept: 'Department Desc', group: 'Group Desc', sub: 'Sub Group Desc', puda: 'PUDA Desc', color: 'Item Color Name', life: 'Lifestyle', event: 'Event', pp: 'Price Point', fabric: 'Fabric', origin: 'Country Of Origin', size: 'Size Master', cur: 'Currency Code', range: 'Range Name' };
  const CODE_OF = { dept: 'Department Code', group: 'Group Code', sub: 'Sub Group Code', puda: 'PUDA Code' };   // "dept 11", "group 049"
  const dimVal = (d, it) => { const v = it[RAW[d]]; return v == null ? '' : d === 'puda' ? pudaProductName(v) : d === 'cat' || d === 'plan' ? String(v).trim().toUpperCase() : String(v).trim(); };
  // other words for the same thing, used only when the target is in this business's data and the word itself is not
  const SYN = { couch: 'sofa', couches: 'sofa', settee: 'sofa', settees: 'sofa', divan: 'sofa', cutlery: 'flatware', silverware: 'flatware', carpet: 'rug', carpets: 'rug', bedsheet: 'bedlinen', bedsheets: 'bedlinen',
    comforter: 'duvet', quilt: 'duvet', almirah: 'wardrobe', almari: 'wardrobe', almira: 'wardrobe', cupboard: 'wardrobe', kursi: 'chair', mez: 'table', mej: 'table', palang: 'bed', parda: 'curtain', parde: 'curtain',
    drapes: 'curtain', takiya: 'cushion', chadar: 'bedlinen', ghadi: 'clock', aaina: 'mirror', aina: 'mirror', shisha: 'mirror', kaleen: 'rug', kalin: 'rug', dari: 'rug', bartan: 'dinnerware', crockery: 'dinnerware', diya: 'candle', lantern: 'lantern' };
  const ONLINE = 'online|web|website|webstore|web store|ecommerce|e commerce';
  function data(){
    if(D) return D;
    D = { keys: new Map(), vals: {}, label: {}, desc: new Set(), descText: new Map(), descAlias: {}, items: new Set(), stores: new Map(), storeName: {}, pos: new Set(), codes: {}, known: new Set(Object.keys(F).flatMap(k => k.split(' '))) };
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
        if(/^(0|nil|nill|empty|nap|na|n a)$/i.test(v)) return;   // blanks and "not applicable" are no names
        if(d === 'cat'){ const it = pool.find(i => dimVal('cat', i) === v); name = it && it['Category'] || v; D.label[d + v] = name; add(d, v, FILTER_VALUE_LABELS['Category Code'][v] || name); }
        if(d === 'life'){ name = LIFESTYLE_LABELS[v.toUpperCase()] || v; D.label[d + v] = name; add(d, v, v); }
        if(d === 'origin' && region){ try { name = region.of(v.toUpperCase()); } catch(e){} D.label[d + v] = name; }
        add(d, v, name);
        if(d === 'cat' && /&/.test(name)) name.split('&').forEach(p => add(d, v, p));   // "Wall Paper" / "Window Décor"
      });
    });
    Object.entries(CODE_OF).forEach(([d, c]) => { D.codes[d] = new Map(); pool.forEach(it => { const k = String(it[c] || '').trim().toUpperCase(), v = dimVal(d, it); if(k && v) D.codes[d].set(k, v); }); });
    const ORIGIN_ALIAS = { AE: 'uae|emirates|dubai|local', US: 'usa|america|us', GB: 'uk|england|britain', CN: 'china|chinese', IN: 'india|indian', TR: 'turkey|turkiye|turkish', VN: 'vietnam', IT: 'italy|italian', ID: 'indonesia', MY: 'malaysia', TH: 'thailand', HK: 'hong kong|hk', TW: 'taiwan', ES: 'spain', DE: 'germany', BE: 'belgium', PH: 'philippines' };
    Object.entries(ORIGIN_ALIAS).forEach(([c, a]) => { if(D.vals.origin.has(c)) a.split('|').forEach(n => add('origin', c, n)); });
    pool.forEach(it => {
      D.items.add(String(it['Item Code']).toUpperCase());
      const w = words(it['Description']); D.descText.set(it['Item Code'], ' ' + w.join(' ') + ' ');
      w.forEach(x => { D.desc.add(x); D.known.add(x); });
    });
    Object.entries(SYN).forEach(([s, t]) => {
      if(D.keys.has(s) || D.desc.has(s) || F[s]) return;
      if(D.keys.has(t)){ D.keys.set(s, D.keys.get(t)); D.known.add(s); }
      else if(D.desc.has(t)){ D.descAlias[s] = t; D.known.add(s); }
    });
    // stores: their codes and the Sales Dashboard's names ("barsha", "muscat"), "online" for the web store
    const storeOk = new Set([...UAE_STORES, ...SALES_STORE_NAMES.map(s => s[0]), ...LEDGER_LOCS.filter(l => l[2] && /^(Store|Warehouse|Clearance)/.test(l[1]) && !/-/.test(l[0])).map(l => l[0])]);
    const addStore = (name, code) => { const k = keyOf(words(name)); if(k && !F[k] && !D.keys.has(k) && !D.stores.has(k)){ D.stores.set(k, code); k.split(' ').forEach(w => D.known.add(w)); } };
    storeOk.forEach(c => { addStore(c, c); D.storeName[c] = c; });
    SALES_STORE_NAMES.forEach(([c, n]) => { addStore(n, c); D.storeName[c] = n; });
    if(storeOk.has('WEBSTR')) ONLINE.split('|').forEach(n => addStore(n, 'WEBSTR'));
    if(storeOk.has('CLRNC')) addStore('clearance', 'CLRNC');
    if(IS_OC){ if(storeOk.has('OUTLT')) addStore('outlet', 'OUTLT'); if(storeOk.has('ALAIN')) addStore('al ain', 'ALAIN'); }
    if(typeof PO_LINES !== 'undefined') PO_LINES.forEach(l => D.pos.add(String(l[0]).toUpperCase()));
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
  const onePool = () => D.pool1 || (D.pool1 = [...Object.keys(F), ...D.keys.keys(), ...D.stores.keys()].filter(k => !k.includes(' ') && k.length >= 4));
  function fix(w){
    if(w.length < 4 || /\d/.test(w) || D.known.has(w) || D.known.has(sing(w))) return null;
    const max = w.length >= 8 ? 2 : 1;
    return onePool().find(k => near(sing(w), k, max)) || null;
  }
  const hitOf = (k, n, raw) => F[k] ? { ...F[k], n, raw } : D.keys.has(k) ? { k: 'dim', c: D.keys.get(k), n, raw } : D.stores.has(k) ? { k: 'store', code: D.stores.get(k), n, raw } : null;

  /* ---------- time ---------- */
  const today0 = () => { const d = new Date(); d.setHours(0, 0, 0, 0); return d; };
  const addD = (d, n) => { const x = new Date(d); x.setDate(x.getDate() + n); return x; };
  function relSpan(r){
    const y = REPORT_MONTH.year, m = REPORT_MONTH.month, t = today0(), mon = mondayOf(t), q = Math.floor(m / 3);
    return { thism: [new Date(y, m, 1), null], lastm: [new Date(y, m - 1, 1), new Date(y, m, 0)], thisy: [new Date(y, 0, 1), null], lasty: [new Date(y - 1, 0, 1), new Date(y - 1, 11, 31)],
      thisw: [mon, null], lastw: [addD(mon, -7), addD(mon, -1)], today: [t, t], yday: [addD(t, -1), addD(t, -1)],
      thisq: [new Date(y, q * 3, 1), null], lastq: [new Date(y, q * 3 - 3, 1), new Date(y, q * 3, 0)] }[r];
  }
  function qtrSpan(w, y){   // q1..q4, h1, h2; with no year, the latest one that has started
    const len = w[0] === 'h' ? 6 : 3, m0 = (+w[1] - 1) * len;
    if(y == null){ y = REPORT_MONTH.year; if(m0 > REPORT_MONTH.month) y--; }
    return [new Date(y, m0, 1), new Date(y, m0 + len, 0)];
  }
  const monthAligned = d => (!d.from || d.from.getDate() === 1) && (!d.to || d.to.getDate() === new Date(d.to.getFullYear(), d.to.getMonth() + 1, 0).getDate());
  const fmtDay = d => d.getDate() + ' ' + MONTHS[d.getMonth()];
  function weeksOf(d){   // a sales span that is not whole months: the Mon-Sun weeks it touches (sales are kept by week)
    const from = mondayOf(d.from || new Date(2024, 0, 1)), last = d.to && d.to < WEEK_ANCHOR ? d.to : WEEK_ANCHOR, to = mondayOf(last);
    const end = addD(to, 6) < WEEK_ANCHOR ? addD(to, 6) : WEEK_ANCHOR;
    const text = (+from === +end ? '' : fmtDay(from) + ' – ') + fmtDay(end) + (from.getFullYear() !== end.getFullYear() || end.getFullYear() !== REPORT_MONTH.year ? ' ' + end.getFullYear() : '');
    const exact = d.from && +d.from === +from && d.to && +d.to === +end;
    return { from: weekNo(from), to: weekNo(to), text, note: exact ? null : 'Sales are kept by week (Mon–Sun) and run to ' + formatDMY(WEEK_ANCHOR) + ': read as ' + text + '.' };
  }

  /* ---------- parse ---------- */
  const VS_RE = /^(.*?\S)\s+(?:vs\.?|versus|v\/s|compared\s+(?:to|with)|against|muqabla|mukabla|banam)\s+(\S.*)$/i;
  const CMP_RE = /^compare\s+(.+?)\s+(?:with|and|to|against)\s+(.+)$/i;
  // "why did dalma sell less than barsha", "why did beds sell more in october than september": a why's "than" is a "vs"
  // ("than last year" and "than 35" stay in the sentence)
  const WHY_THAN_RE = /^(.*?\S)\s+than\s+(?!(?:the\s+)?(?:last|previous|pichle|pichla)\s+(?:year|saal)\b|ly\b|\d)(\S.*)$/i;
  function parse(text){
    text = String(text == null ? '' : text);
    const s = text.trim(), m = CMP_RE.exec(s) || VS_RE.exec(s);
    if(m && !/^compare(\s+page)?$/i.test(s)) return parseVs(s, m[1], m[2]);
    const w = WHY_THAN_RE.exec(s), a = w && parseOne(w[1]);
    return a && a.ask && a.ask.kind === 'why' ? parseVs(s, w[1], w[2]) : parseOne(text);
  }
  const RN_RES = [   // Range Name Checker: "is zindy taken", "check range name zindy", "range zindy available"
    /^(?:is|are)\s+(?:the\s+)?(?:range\s+name\s+|range\s+|name\s+)?(.+?)\s+(?:already\s+)?(?:taken|claimed|booked|used|in use)(?:\s+(?:already|or not|yet))?$/,
    /^(?:check|claim|book)\s+(?:the\s+)?(?:range\s+name|range|name)\s+(.+)$/,
    /^(?:range\s+name|range)\s+(.+?)\s+(?:available|taken|free|claimed|booked)(?:\s+(?:or not|hai|kya|hai kya))?$/,
    /^(?:can|may)\s+(?:i|we)\s+(?:use|claim|take|book)\s+(?:the\s+)?(?:range\s+name|range|name)\s+(.+)$/,
    /^(.+?)\s+(?:range\s+name\s+)?(?:taken|claimed|booked)(?:\s+(?:hai|kya|hai kya|or not))?$/,
  ];
  const WHO_RE = /^(?:who\s+is|who's|whos|what\s+is|whats|what's|name\s+of|vendor\s+name\s+(?:of|for)|which\s+vendor\s+is)\s+(?:vendor\s+)?v?\s?(\d{1,4})$|^(?:vendor\s+)?v?\s?(\d{1,4})\s+(?:kaun\s+hai|kon\s+hai|who|name|vendor\s+name|ka\s+naam|ka\s+name|kaun)$/;
  function parseOne(text){
    data();
    const Q = { text: String(text).trim(), view: null, dims: {}, conds: [], sort: null, top: 0, window: null, dates: null, cons: null, grp: null, items: [], desc: [], tests: [], stores: [], pos: [], same: [], read: [], notes: [], skipped: [], fixed: [] };
    const low0 = Q.text.toLowerCase().replace(/[?!.]+$/, '').replace(/["“”]/g, '').replace(/\s+/g, ' ').trim();
    // the Range Name Checker and "who is V1892" read the whole sentence
    if(typeof canSeeAcc === 'function' && canSeeAcc('ranges')) for(const re of RN_RES){
      const r = re.exec(low0);
      if(r && r[1] && r[1].length <= 60 && !/^(it|this|that|the name|name|range)$/.test(r[1])){
        Q.view = 'ranges'; Q.rangeCheck = r[1].replace(/\b\w/g, c => c.toUpperCase()); Q.read.push('Range Name Checker: is “' + Q.rangeCheck + '” free?'); Q.useful = true; delete Q.stores; return Q;
      }
    }
    const who = WHO_RE.exec(low0);
    const whoC = who && 'V' + (who[1] || who[2]).padStart(4, '0');
    if(who && (VENDOR_CODES.has(whoC) || /\bv\s?\d/.test(low0))){ Q.who = whoC; Q.dims.vendor = { inc: [whoC], exc: [] }; delete Q.stores; describe(Q); return Q; }   // an unknown V code: "No vendor with code", as the Menu lookup
    // "exact words" in quotes: a description phrase, read as is
    const quoted = [];
    const raw = words(dateWords(String(text).replace(/["“”]([^"“”]{2,60})["“”]/g, (m0, p) => { quoted.push(words(p).join(' ')); return ' '; }).toLowerCase()));
    const T = [];
    // 1. words -> tokens, longest phrase first
    for(let i = 0; i < raw.length;){
      const w = raw[i];
      const dm = /^dt(\d{4})(\d{2})(\d{2})$/.exec(w);
      if(dm){ const d = new Date(+dm[1], dm[2] - 1, +dm[3]); T.push({ k: 'span', from: d, to: d, raw: formatDMY(d) }); i++; continue; }
      if(/^v\d{1,4}$/.test(w) || (w === 'v' && /^\d{1,4}$/.test(raw[i + 1] || ''))){
        const n = w === 'v' ? raw[++i] : w.slice(1);
        T.push({ k: 'vendor', code: 'V' + n.padStart(4, '0'), raw: 'V' + n }); i++; continue;
      }
      if(/^p\d{3,}$/.test(w) && D.items.has(w.toUpperCase())){ T.push({ k: 'item', code: w.toUpperCase() }); i++; continue; }
      const skip = w === 'po' && /^(no|number)$/.test(raw[i + 1] || '') ? 1 : 0;   // "PO-23557", "po 23557", "po no 23557"
      const po = /^po\d{3,}$/.test(w) ? w.slice(2) : w === 'po' && /^\d{3,}$/.test(raw[i + 1 + skip] || '') ? raw[i + 1 + skip] : null;
      if(po && D.pos.has('PO-' + po)){ T.push({ k: 'pono', no: 'PO-' + po, raw: 'PO-' + po }); i += w === 'po' ? 2 + skip : 1; continue; }
      const andOp = w === 'and' && !/^(\d|than$)/.test(raw[i + 2] || '') && /^(above|more|up|over|higher|below|less|under|lower|fewer)$/.exec(raw[i + 1] || '');   // "50 and above", not "over 10 and under 50"
      if(andOp){ T.push({ k: 'op', op: /^(above|more|up|over|higher)$/.test(andOp[0]) ? 'gte' : 'lte', post: true, raw: 'and ' + andOp[0] }); i += 2; continue; }
      let long = null;   // names of 2+ words first, also ones starting with a number ("3 seater")
      for(let n = Math.min(6, raw.length - i); n >= 2 && !long; n--){
        const ws = raw.slice(i, i + n);
        if(ws[0] === 'and' || ws[n - 1] === 'and') continue;
        long = hitOf(keyOf(ws), n, ws.join(' '));
      }
      if(long){ T.push(long); i += long.n; }
      else if(/^\d+(\.\d+)?$/.test(w)){ T.push({ k: 'num', v: +w, raw: w }); i++; continue; }
      else if(MONTH_OF[w] != null && !(w === 'may' && !/^\d/.test(raw[i + 1] || '') && T.length && T[T.length - 1].k !== 'since' && T[T.length - 1].k !== 'during')){
        let y = null; const nx = raw[i + 1];
        if(/^\d{2}$/.test(nx || '') || /^20\d{2}$/.test(nx || '')){ y = nx.length === 2 ? 2000 + +nx : +nx; i++; }
        T.push({ k: 'mon', m: MONTH_OF[w], y, raw: w }); i++; continue;
      } else {
        let hit = hitOf(keyOf([w]), 1, w);
        if(!hit){ const f = fix(w); if(f){ Q.fixed.push(w + ' → ' + f); hit = hitOf(f, 1, f); } }
        if(hit){ T.push(hit); i += hit.n; } else { T.push({ k: 'word', raw: w }); i++; }
      }
      // time words become date spans here, so "since last month" and "from Q3" read like "since October"
      const t = T[T.length - 1];
      if(t.k === 'rel'){ const r = relSpan(t.r); Object.assign(t, { k: 'span', from: r[0], to: r[1], rel: t.r }); }
      else if(t.k === 'qtr'){ let y = null; if(/^20\d{2}$/.test(raw[i] || '')){ y = +raw[i]; i++; } const r = qtrSpan(t.w, y); Object.assign(t, { k: 'span', from: r[0], to: r[1], raw: t.w.toUpperCase() + ' ' + r[0].getFullYear() }); }
      if(t.k === 'store' && T.length > 1 && T[T.length - 2].k === 'recv' && T[T.length - 2].raw === 'stock in') T[T.length - 2] = { k: 'field', f: 'SOH', raw: 'stock' };   // "stock in Dalma"
    }
    // "average stock", "avg price": that figure averaged over the items, not the AVG column ("average sales" stays AVG)
    let mean = false;
    for(let j = T.length - 2; j >= 0; j--) if(T[j].k === 'field' && T[j].f === 'AVG' && /^(average|avg)$/.test(T[j].raw) && T[j + 1].k === 'field' && T[j + 1].f !== 'AVG'){ T.splice(j, 1); mean = true; }
    // a sentence that opens with a figure and "for" / "of" asks for it: "average sales for sofas", "stock of lighting"
    const lead = T.findIndex(t => t.k !== 'fill'), askLead = !!T[lead] && T[lead].k === 'field' && /^(for|of)$/.test((T[lead + 1] || {}).raw || '');
    const at = j => T[j] || {};
    const use = (...js) => js.forEach(j => { if(T[j]) T[j].used = true; });
    const skipSoft = (j, dir) => { while(T[j] && !T[j].used && (T[j].k === 'fill' || (T[j].k === 'unit' && T[j].u === 'pcs'))) j += dir; return j; };
    const addCond = (f, r, read) => {
      const c = Q.conds.find(x => x.f === f);
      if(c){ if(r.from != null){ c.from = r.from; c.fx = r.fx; } if(r.to != null){ c.to = r.to; c.tx = r.tx; } }
      else Q.conds.push({ f, ...r, read });
    };
    const opRange = (op, n) => op === 'gt' ? { from: n, fx: true } : op === 'gte' ? { from: n } : op === 'lt' ? { to: n, tx: true } : op === 'lte' ? { to: n } : { from: n, to: n };
    const monDate = t => { let y = t.y; if(y == null){ y = REPORT_MONTH.year; if(t.m > REPORT_MONTH.month) y--; } return { from: new Date(y, t.m, 1), to: new Date(y, t.m + 1, 0) }; };
    const span = t => t.k === 'mon' ? monDate(t) : t.k === 'span' ? t : null;
    const winIdx = (y, m) => MONTH_WINDOW.findIndex(w => w.year === y && w.m === m);

    // 2. questions: "how many", "total stock", "which vendor sells most", "top 10 vendors", "vendor wise", "by month",
    //    "how many vendors", "when will it run out", "growth"
    const low = ' ' + raw.join(' ') + ' ';
    const WHICH = /^(which|kaunsa|konsa|kaun|kon|kaunse|konse|kis|what|top|best|bottom|worst|biggest|largest)$/;
    T.forEach((t, j) => {
      if(t.k !== 'cue' || Q.ask) return;
      const nx = at(j + 1), pv = at(j - 1), p2 = at(j - 2);
      if((pv.raw === 'many' && p2.raw === 'how') || /^(kitne|kitni|kitna)$/.test(pv.raw || '') || (pv.raw === 'of' && /^(number|count|no)$/.test(p2.raw || ''))){ if(t.d !== 'item'){ Q.ask = { kind: 'distinct', dim: t.d }; use(j); } return; }
      if(t.d === 'item' && !WHICH.test(pv.raw || '') && !(pv.k === 'num' && WHICH.test(p2.raw || ''))) return;
      if(t.d !== 'item' && !['vendor', 'num', 'dim', 'word', 'item', 'store'].includes(nx.k) && ((pv.k === 'state' && pv.sort) || (pv.k === 'field' && (p2.k === 'sort' || WHICH.test(p2.raw || ''))))){ Q.ask = { kind: 'which', dim: t.d, plural: /s$/.test(t.raw || '') && t.raw !== t.d }; use(j); return; }   // "most profitable vendors", "best selling groups"
      if(pv.k === 'num' && Number.isInteger(pv.v) && pv.v > 0 && pv.v <= 100 && WHICH.test(p2.raw || '')){ Q.ask = { kind: 'which', dim: t.d, n: pv.v, asc: p2.k === 'sort' && p2.dir === 'asc' }; use(j, j - 1); if(p2.k === 'sort') p2.dirSaid = true; return; }
      if(WHICH.test(pv.raw || '') && !(nx.k === 'vendor' || nx.k === 'num')){ Q.ask = { kind: 'which', dim: t.d, plural: /s$/.test(t.raw || '') && t.raw !== t.d, asc: pv.k === 'sort' && pv.dir === 'asc' }; use(j); }
      else if(nx.raw === 'wise' || pv.k === 'by' || pv.raw === 'per' || /^(breakdown|split)$/.test(pv.raw || '')){ Q.ask = { kind: 'by', dim: t.d }; use(j); if(nx.raw === 'wise') use(j + 1); if(pv.k === 'by' || pv.raw === 'per') use(j - 1); }
    });
    if(!Q.ask && /^ (which|what|whats|kaunsa|konsa) /.test(low) && T.some(t => t.k === 'state' && t.sort) && !T.some(t => t.k === 'cue')) Q.ask = { kind: 'which', dim: 'item' };   // "which sofa is the cheapest"
    if(!Q.ask && / (when|kab|how long|kitne din|kitne mahine|till when|by when) /.test(low) && / (run out|runs out|running out|will last|stock last|it last|they last|lasts|khatam|finish|finishes|will finish|be over) |\blast $/.test(low)) Q.ask = { kind: 'runout' };
    if(!Q.ask && / (run out date|runout date|stock out date) /.test(low)) Q.ask = { kind: 'runout' };
    // "why are sofa sales down": what the change in net sales is made of (a why with no sales or change word, "why is V1892
    // out of stock", stays a plain search, as does a change in stock or price: "why is stock low"); "than last year" is
    // like for like, not 2025's months. The change words are the question's, not filters ("falling", "slow", "less")
    const CHG = / (down|up|drop|dropped|dropping|fell|fall|falling|rose|rise|rising|grew|grow|growing|growth|decline|declined|declining|increase|increased|decrease|decreased|lower|higher|less|low|high|kam|zyada|slow|slower|weak|weaker|bad|poor|better|worse|change|changed|gire|gira|giri|ghati|ghate|badhi|badhe|badha) /;
    const saleW = / (sales?|sold|sell|sells|selling|revenue|turnover|business|margin) /.test(low);
    if(!Q.ask && / (why|kyun|kyon|kyu|reason|reasons|explain|what happened|what drove) /.test(low) && (saleW || CHG.test(low))){
      if(saleW || !/ (stock|stocks|soh|inventory|qty|quantity|pcs|pieces|order|orders|po|pos|cover|price|prices|cost|costs|fob|discount|discounts|maal) /.test(low)){
        Q.ask = { kind: 'why' };
        T.forEach((t, j) => { if(t.k === 'span' && t.rel === 'lasty' && (/(^| )(than|vs|versus|against|on|from|over|to|compared|with)$/.test(at(j - 1).raw || '') || at(j + 1).raw === 'se')){ use(j); if(at(j + 1).raw === 'se') use(j + 1); Q.ask.ly = true; } });
      }
      // a why about stock or price stays a plain search, its change words no description words ("why is stock low")
      T.forEach((t, j) => { if(!t.used && ((t.k === 'op' && !t.post && at(j + 1).k !== 'num') || (Q.ask && t.k === 'state' && (/^(falling|rising)$/.test(t.test || '') || /^Slow sellers/.test(t.read))) || (t.k === 'word' && (CHG.test(' ' + t.raw + ' ') || t.raw === 'more')))) use(j); });
    }
    if(!Q.ask && / (growth|grew|grow|yoy|y o y|year on year|like for like|lfl|than last year|last year se|vs ly|versus ly) /.test(low)) Q.ask = { kind: 'growth' };
    if(!Q.ask && / (by month|monthly|month wise|month on month|monthwise|per month|trend|mahine wise|mahina wise|over time) /.test(low)) Q.ask = { kind: 'month' };
    if(!Q.ask && / (how many|kitne|kitni|number of|count of|count|no of) /.test(low)) Q.ask = { kind: 'count' };
    if(!Q.ask && / (how much|total|sum of|sum|kitna|overall|what is|whats|what s|batao|tell me) /.test(low)) Q.ask = { kind: 'total' };
    if(!Q.ask && (/\?\s*$/.test(String(text)) || mean || askLead)) Q.ask = { kind: 'total' };
    if(mean && Q.ask.kind === 'total') Q.ask.mean = true;
    T.forEach((t, j) => { if(t.k === 'fill' && t.raw === 'wise') use(j); });
    // 3. pages, groups, consignment, fixed meanings
    T.forEach((t, j) => {
      if(t.k === 'page'){ Q.view = Q.view && Q.view !== 'all' && t.v === 'all' ? Q.view : t.v; use(j); }
      else if(t.k === 'grp'){ Q.grp = t.v; use(j); }
      else if(t.k === 'biz'){ use(j); Q.notes.push('This search looks at ' + (IS_OC ? 'OC Home' : '2XL') + ' data only; the other business has its own site.'); }
      else if(t.k === 'export'){ use(j); Q.export = true; }
      else if(t.k === 'clear'){ use(j); Q.clear = true; }
    });
    // 3. time: "last 3 months" (the stats window), "last 2 weeks", "older than 6 months"
    T.forEach((t, j) => {
      if(t.used) return;
      if(t.k === 'last' && at(j + 1).k === 'num' && at(j + 2).k === 'unit' && 'mwdy'.includes(at(j + 2).u)){
        const n = at(j + 1).v, u = at(j + 2).u, months = u === 'm' ? n : u === 'y' ? n * 12 : null, rw = t.raw + ' ' + at(j + 1).raw + ' ' + at(j + 2).raw;
        use(j, j + 1, j + 2);
        if({ 3: 1, 6: 1, 9: 1, 12: 1, 13: 1 }[months]) setWindow(months, rw);
        else if(months) Q.dates = { from: new Date(REPORT_MONTH.year, REPORT_MONTH.month - months, 1), to: null, raw: rw };   // months before this one, plus this one, like the window
        else Q.dates = { from: addD(today0(), -Math.round(u === 'w' ? n * 7 : n)), to: null, raw: rw };
      } else if(t.k === 'before' && at(j + 1).k === 'num' && at(j + 2).k === 'unit' && 'mwdy'.includes(at(j + 2).u)){   // "older than 6 months"
        const n = at(j + 1).v, u = at(j + 2).u, months = u === 'm' ? n : u === 'w' ? n / 4.345 : u === 'd' ? n / 30.4 : n * 12;
        use(j, j + 1, j + 2);
        const d = new Date(); d.setDate(d.getDate() - Math.round(months * 30.4));
        Q.dates = { from: null, to: d, raw: t.raw + ' ' + at(j + 1).raw + ' ' + at(j + 2).raw, recv: true };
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
        let n = 0, k = j + 1, pct = false;
        if(t.k === 'sort' && at(k).k === 'num' && !at(k).used && !(at(k + 1).k === 'unit' && 'mwdy'.includes(at(k + 1).u))){ n = at(k).v; use(k); k++; if(at(k).k === 'unit' && at(k).u === '%'){ pct = true; use(k); k++; } }
        let f = null, dir = t.dir || null;
        for(let s = k, c = 0; T[s] && c < 6 && !f; s++, c++){
          const x = T[s]; if(x.used) continue;
          if(x.k === 'field'){ f = x.f; use(s); } else if(x.k === 'dir'){ dir = x.dir; use(s); }
          else if(x.k === 'state' && x.sort){ f = x.sort[0]; dir = dir && t.k === 'sortby' ? dir : x.sort[1]; }
          else if(!['by', 'fill', 'unit', 'word', 'dim', 'vendor', 'item', 'page', 'and', 'store'].includes(x.k)) break;
          if(x.k === 'by') use(s);
        }
        if(!f && t.k === 'sort' && T[j - 1] && T[j - 1].k === 'field' && !T[j - 1].used){ f = T[j - 1].f; use(j - 1); }
        if(t.k === 'sort' && !n && !f && at(j + 1).k !== 'dim' && at(j + 1).k !== 'word') return;   // "top" alone: leave it
        use(j);
        if(f) Q.lastField = f;
        f = f || 'YTD Sold';
        if(f === 'Mrg 2Y' && pct) f = '__mrgpct';
        Q.sort = [f, dir || 'desc'];
        if(n && pct) Q.topPct = n; else if(n) Q.top = Math.round(n);
      } else if(t.k === 'dir' && !Q.sort){ use(j); Q.sortDir = t.dir; }
      else if(t.k === 'state' && t.sort && at(j - 1).k === 'num' && !at(j - 1).used && Number.isInteger(at(j - 1).v) && at(j - 1).v > 0 && at(j - 1).v <= 1000 && !['op', 'field', 'between', 'and', 'since', 'unit'].includes(at(j - 2).k)){ use(j - 1); Q.top = at(j - 1).v; }   // "a dozen best sellers", "20 cheapest"
    });
    if(Q.ask && Q.ask.kind === 'which' && Q.sort) Q.ask.asc = Q.sort[1] === 'asc';
    if(Q.ask && Q.ask.kind === 'which' && Q.top && !Q.ask.n){ Q.ask.n = Q.top; Q.top = 0; }   // "top 5 most profitable vendors": five vendors, not five items
    // 5. number conditions
    let lastF = null;
    const unitFix = (f, unit, v) => {   // the figure a unit points at, and the number in that figure's own unit
      if(f === 'Mrg 2Y' && unit === '%') return ['__mrgpct', v];
      if(f === 'YTD Sold' && unit === 'aed') return ['__net', v];
      if(f === '__lead' && unit && 'mwy'.includes(unit)) return [f, Math.round(v * (unit === 'm' ? 30.4 : unit === 'w' ? 7 : 365))];
      if(f === '__age' && unit && 'dwy'.includes(unit)) return [f, Math.round(v * (unit === 'd' ? 1 / 30.4 : unit === 'w' ? 1 / 4.345 : 12) * 10) / 10];
      return [f, v];
    };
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
      [f, lo] = unitFix(f, unit, lo); hi = unitFix(f === '__mrgpct' ? 'Mrg 2Y' : f, unit, hi)[1];
      if(lo > hi) [lo, hi] = [hi, lo];
      use(j, a, a + 1, a + 2); addCond(f, { from: lo, to: hi }); lastF = f; return true;
    };
    const TIMEISH = new Set(['SM', 'PM', '__tim', '__age', '__lead']);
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
      if(at(l).k === 'store') l = skipSoft(l - 1, -1);   // "stock in Barsha more than 5": the store is read later
      if(at(l).k === 'field' && !at(l).used){ f = at(l).f; took.push(l); }
      else if(at(l).k === 'state' && at(l).f && op && !at(l).used){ f = at(l).f; took.push(l); if(op === 'lt' || op === 'lte') addCond(f, { from: 0, fx: true }); }   // "with stock under 50": 1 to 49
      else { const r2 = skipSoft(r, 1); if(at(r2).k === 'field' && !at(r2).used){ f = at(r2).f; took.push(r2); r = r2 + 1; } else if(at(r2).k === 'cue' && at(r2).d === 'store' && !at(r2).used && op){ f = 'Store Count'; took.push(r2); } }   // "in more than 5 stores"
      if(!f && op && lastF && (at(l).k === 'and' || (T[l] && T[l].used))) f = lastF;
      if(!op && !f) return;
      if(!op && D.items.has(t.raw.toUpperCase())) return;   // "stock of 100004": an item code
      if(unit && 'mwdy'.includes(unit) && !TIMEISH.has(f) && !op) return;   // "6 months" is a time, not a figure
      if(!op) op = 'eq';
      f = f || (unit === '%' ? 'Disct%' : unit === 'aed' ? 'Now (Aed)' : unit === 'm' ? 'SM' : null);
      use(...took);
      if(!f){ Q.notes.push('“' + (t.raw) + '”: which figure? Say e.g. SOH, PO, AVG, sold, discount or price with it.'); return; }
      let v = t.v; [f, v] = unitFix(f, unit, v);
      // a month next to "sold" / "received": that month's column
      if(f === 'YTD Sold' || f === '__totalRcvd'){
        for(const s of [r, skipSoft(r, 1), r + 1, l - 1]){
          const x = at(s); if(x.k === 'during' || (x.k === 'fill' && x.raw === 'in')) continue;
          if(x.k === 'mon' && !x.used){ const md = monDate(x), i = winIdx(md.from.getFullYear(), md.from.getMonth()); if(i >= 0){ use(s); f = (f === 'YTD Sold' ? '__sold_' : '__stock_') + i; } break; }
        }
      }
      addCond(f, opRange(op, v)); lastF = f;
    });
    // 6. dates: "since October", "in November", "from 1 Oct to 15 Nov", "before March", "last week", "Q3", a bare year
    const DAY = 864e5;
    T.forEach((t, j) => {
      if(t.used) return;
      if(t.k === 'num' && t.v >= 2015 && t.v <= 2035 && Number.isInteger(t.v)){ use(j); Q.dates = { from: new Date(t.v, 0, 1), to: new Date(t.v, 11, 31), raw: String(t.v) }; return; }
      const S = span(t); if(!S) return;
      const p = at(j - 1), n1 = at(j + 1), S2 = n1.k === 'and' && !at(j + 2).used ? span(at(j + 2)) : null, rw = x => x.raw;
      if(S2 && (p.k === 'since' || p.k === 'between')){ use(j - 1, j, j + 1, j + 2); Q.dates = { from: S.from, to: S2.to || null, raw: (p.k === 'since' ? p.raw + ' ' : '') + rw(t) + ' to ' + rw(at(j + 2)) }; }
      else if(S2 && n1.raw === 'to'){ use(j, j + 1, j + 2); Q.dates = { from: S.from, to: S2.to || null, raw: rw(t) + ' to ' + rw(at(j + 2)) }; }
      else if(n1.k === 'since' && n1.raw === 'se'){ use(j, j + 1); Q.dates = { from: S.from, to: null, raw: rw(t) + ' se' }; }
      else if(p.k === 'since'){ use(j - 1, j); Q.dates = { from: p.raw === 'after' && S.to ? new Date(S.to.getTime() + DAY) : S.from, to: null, raw: p.raw + ' ' + rw(t) }; }
      else if(p.k === 'before' || (p.k === 'op' && (p.op === 'lt' || p.op === 'lte'))){ use(j - 1, j); Q.dates = { from: null, to: p.op === 'lte' || /^(until|till date)$/.test(p.raw) ? (S.to || today0()) : new Date(S.from.getTime() - DAY), raw: p.raw + ' ' + rw(t) }; }
      else if(p.k === 'op' && (p.op === 'gt' || p.op === 'gte')){ use(j - 1, j); Q.dates = { from: p.op === 'gt' && S.to ? new Date(S.to.getTime() + DAY) : S.from, to: null, raw: p.raw + ' ' + rw(t) }; }
      else { use(j); if(p.k === 'during') use(j - 1); Q.dates = { from: S.from, to: S.to || null, raw: rw(t) }; }
    });
    // leftover "for 6 months" / "6 mahine se" -> the stats window
    T.forEach((t, j) => {
      if(t.used || t.k !== 'num' || at(j + 1).k !== 'unit' || !'mwdy'.includes(at(j + 1).u)) return;
      const u = at(j + 1).u, n = t.v; use(j, j + 1);
      setWindow(u === 'm' ? n : u === 'w' ? Math.round(n / 4.345) : u === 'd' ? Math.round(n / 30.4) : n * 12, t.raw + ' ' + at(j + 1).raw);
    });
    // what kind of date: sold or received
    const soldCtx = T.some(t => (t.k === 'field' && (t.f === 'YTD Sold' || t.f === '__net' || t.f === '__mrgpct')) || (t.k === 'state' && /sold|sell/i.test(t.read)) || /^__sold_/.test(t.f || ''));
    const recvCtx = T.some(t => t.k === 'recv' || (t.k === 'field' && t.f === '__totalRcvd' && !t.used));
    T.forEach((t, j) => { if(t.k === 'recv') use(j); });
    if(Q.dates) Q.dates.mode = Q.dates.recv || recvCtx || !soldCtx ? 'lrcv' : 'sales';

    // 7. names, vendors, items, stores, CPC, negation
    let neg = false, cue = null, same = null, next = -1;
    const keep = j => { next = j + 1; };   // a "not" or a field word carries on through a list: "not V1892, V0742 or V1000"
    const addDim = (d, v) => {
      const o = Q.dims[d] || (Q.dims[d] = { inc: [], exc: [] });
      const L = neg ? o.exc : o.inc; if(!L.includes(v)) L.push(v);
    };
    const contains = (d, raw) => { const q = keyOf(words(raw)), hits = [...D.vals[d]].filter(v => keyOf(words(D.label[d + v] || v)).includes(q)); return hits.length && hits.length <= 60 ? hits : null; };
    const anItem = code => { if(same){ Q.same.push({ d: same, code }); same = null; } else addDim('item', code); };
    for(let j = 0; j < T.length; j++){
      const t = T[j];
      if(j !== next){ neg = false; cue = null; same = null; }
      if(t.used) continue;
      if(t.k === 'neg'){ neg = true; use(j); keep(j); continue; }
      if(t.k === 'cue'){ cue = t.d; use(j); keep(j); continue; }
      if(t.k === 'same'){ same = t.d; use(j); keep(j); continue; }
      if(cue === 'plan' && ['word', 'fill', 'dim'].includes(t.k)){
        const plans = FULL_VALUE_LISTS['Current Plan Code'], s = t.raw.replace(/\s+/g, '').toUpperCase();
        if(s.length <= 6 && [...s].every(c => plans.includes(c))){ use(j); [...s].forEach(c => addDim('plan', c)); keep(j); continue; }
      }
      if(t.k === 'and' || (t.k === 'fill' && /^(or|ya|aur|is|are|of|the|a|an|=|ka|ki|ke|named|called|like|as|item|code|to)$/.test(t.raw) && (neg || cue || same))){ use(j); if(neg || cue || same) keep(j); continue; }
      if(t.k === 'state'){
        use(j);
        if(t.test){ Q.tests.push((neg ? '!' : '') + t.test); Q.read.push(neg ? 'Not: ' + t.read : t.read); if(t.cons) Q.cons = t.cons; continue; }
        if(neg && t.conds.length === 1 && /In stock|On order|Discounted/.test(t.read)){   // "not in stock" etc.
          const [f, r] = t.conds[0]; addCond(f, r.from != null ? { to: 0 } : { from: 0, fx: true }, 'Not ' + t.read.replace(/ \(.*/, '').toLowerCase()); Q.read.push('Not ' + t.read.replace(/ \(.*/, '').toLowerCase());
        } else {
          // "when will lamps run out" is over every selling lamp, as Cover: only the list "lamps running out" keeps to the ones in stock
          const roAsk = t.runout && Q.ask && Q.ask.kind === 'runout';
          if(!roAsk) t.conds.forEach(([f, r]) => addCond(f, { ...r }, t.read));
          if(t.sort && !Q.sort){ Q.sort = t.sort.slice(); Q.sortSaid = true; }   // a copy: the word list's own array is shared by every search
          if(t.plans) t.plans.forEach(p => addDim('plan', p));
          if(t.cons) Q.cons = t.cons;
          if(t.runout) Q.runout = true;
          Q.read.push(roAsk ? 'Running out first (lowest SIM first)' : t.read);
        }
        continue;
      }
      if(t.k === 'vendor'){ use(j); if(same){ Q.notes.push('“Same … as” needs an item code after it.'); same = null; } addDim('vendor', t.code); keep(j); continue; }
      if(t.k === 'item'){ use(j); anItem(t.code); keep(j); continue; }
      if(t.k === 'store'){ use(j); if(!Q.stores.includes(t.code)) Q.stores.push(t.code); if(neg) Q.notes.push('“not ' + t.raw + '”: say “no stock at ' + t.raw + '” or “not sold at ' + t.raw + '” instead.'); keep(j); continue; }
      if(t.k === 'pono'){ use(j); if(!Q.pos.includes(t.no)) Q.pos.push(t.no); keep(j); continue; }
      if(t.k === 'num'){
        const code = t.raw.toUpperCase();
        if(cue === 'vendor' && t.raw.length <= 4){ use(j); addDim('vendor', 'V' + t.raw.padStart(4, '0')); keep(j); continue; }
        if(cue && D.codes[cue]){ const v = D.codes[cue].get(code) || D.codes[cue].get(code.padStart(cue === 'dept' ? 2 : 3, '0')); if(v){ use(j); addDim(cue, v); keep(j); continue; } }
        if(D.items.has(code)){ use(j); anItem(code); keep(j); continue; }
        continue;
      }
      if(t.k === 'word' && cue === 'puda' && D.codes.puda.has(t.raw.toUpperCase())){ use(j); addDim('puda', D.codes.puda.get(t.raw.toUpperCase())); keep(j); continue; }   // "puda F10208"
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
        else if(t.f === 'YTD Sold' && /^(sold|selling|sell|bika|sold in|sales in|sale in|sold at|sales at|sale at)$/.test(t.raw)){ if(!Q.dates) addCond('YTD Sold', { from: 0, fx: true }); }
        else if(t.f === '__totalRcvd' && Q.dates){}   // "received since October": the dates say it
        else if(t.f === 'PO-Qty' && T.some(x => /^(late|soon|expired)$/.test(x.test || ''))){}   // "POs arriving soon": the PO list says it
        else if(!Q.sort) Q.sort = [t.f, Q.sortDir || 'desc'];
        continue;
      }
      if(t.k !== 'word'){ use(j); continue; }   // fillers, stray time / comparison words
      // a vendor's full name typed without "vendor", one to four words
      let vn = 0;
      for(let m = 4; m >= 1 && !vn; m--){ const ws = T.slice(j, j + m); if(ws.length === m && ws.every(x => !x.used && ['word', 'dim', 'fill'].includes(x.k)) && VENDOR_NAME_TO_CODE[ws.map(x => x.raw).join(' ')] && (m > 1 || t.raw.length >= 5)) vn = m; }
      if(vn){ const nm = T.slice(j, j + vn).map(x => x.raw).join(' '); for(let m = 0; m < vn; m++) use(j + m); addDim('vendor', VENDOR_NAME_TO_CODE[nm].toUpperCase()); keep(j + vn - 1); continue; }
    }
    // "same range as 100004": that item's value; "similar to" = same PUDA, "other colours of" = same range and PUDA
    Q.same.forEach(({ d, code }) => {
      const it = STOCK_ITEMS_ALL.find(x => String(x['Item Code']).toUpperCase() === code);
      if(!it){ Q.notes.push(code + ' is not in the stock list.'); return; }
      const ds = d === 'similar' ? ['puda'] : d === 'variants' ? ['range', 'puda'] : [d];
      const got = ds.map(x => [x, x === 'vendor' ? String(it['Vendor Code']).toUpperCase() : dimVal(x, it)]).filter(([, v]) => v);
      if(!got.length){ Q.notes.push(code + ' has no ' + ds.map(x => DIM_LABEL[x].toLowerCase()).join(' / ') + '.'); return; }
      got.forEach(([x, v]) => { const o = Q.dims[x] || (Q.dims[x] = { inc: [], exc: [] }); if(!o.inc.includes(v)) o.inc.push(v); });
      if(d === 'similar' || d === 'variants'){ const o = Q.dims.item || (Q.dims.item = { inc: [], exc: [] }); if(!o.exc.includes(code)) o.exc.push(code); }
      Q.read.push((d === 'similar' ? 'Like ' + code + ' (same PUDA)' : d === 'variants' ? 'Other colours / sizes of ' + code + ' (same range and PUDA)' : 'Same ' + DIM_LABEL[d].toLowerCase() + ' as ' + code));
    });
    // no sales in a period ("not sold since October") and sold figures over a period, a store or weeks
    const span0 = Q.dates && Q.dates.mode === 'sales' ? Q.dates : null;
    if(span0 && !monthAligned(span0)){ Q.weeks = weeksOf(span0); Q.dates = null; if(Q.weeks.note) Q.notes.push(Q.weeks.note); }
    else if(span0) Q.months = monthsBetween(span0.from || new Date(2024, 0, 1), span0.to || new Date());
    if(!Q.stores.length) delete Q.stores;
    const byPeriod = Q.weeks || Q.months || Q.stores;
    const zero = Q.conds.find(c => c.f === 'YTD Sold' && c.to === 0 && c.from == null);
    const retag = (c, f) => { if(c.read && !/Dead/.test(c.read)){ const i = Q.read.indexOf(c.read); if(i >= 0 && !Q.conds.some(x => x !== c && x.read === c.read)) Q.read.splice(i, 1); c.read = null; } c.f = f; };   // its tag now says the period / store
    if(span0 && zero){ retag(zero, '__ps'); Q.dates = null; }
    if(byPeriod){
      Q.conds.forEach(c => { if(c.f === 'YTD Sold' && (Q.weeks || Q.stores || c !== zero && (c.from > 0 || c.to != null))) retag(c, '__ps'); });
      if(Q.sort && Q.sort[0] === 'YTD Sold') Q.sort[0] = '__ps';
    }
    if(Q.weeks && !Q.conds.some(c => c.f === '__ps')) Q.conds.push({ f: '__ps', from: 0, fx: true, auto: true });   // sold in those weeks (the grid's dates are by month)
    if(Q.weeks && Q.conds.concat(Q.sort ? [{ f: Q.sort[0] }] : []).some(c => c.f === '__net' || c.f === '__mrgpct')) Q.notes.push('Net sales and margin are kept by month, not by week: say a month, e.g. “in November”.');
    if(Q.stores){
      const stockSaid = Q.conds.some(c => c.f === 'SOH');
      Q.conds.forEach(c => { if(c.f === 'SOH') retag(c, '__sk'); });
      if(soldCtx && !Q.conds.some(c => c.f === '__ps') && !stockSaid) Q.conds.push({ f: '__ps', from: 0, fx: true, auto: true });
      // a store named alone is what it holds or has sold: over its stock alone "dalma" showed 56,133 sold against the
      // store's 93,087 (24-Dec-2026). Stock words and "how many" keep to what it holds
      if(!soldCtx && !Q.conds.some(c => c.f === '__sk')) Q.conds.push({ f: T.some(t => t.k === 'field' && t.f === 'SOH') || (Q.ask && Q.ask.kind === 'count') ? '__sk' : '__ss', from: 0, fx: true, dflt: true });
      if(Q.sort && Q.sort[0] === 'SOH') Q.sort[0] = '__sk';
    }
    if(Q.months && Q.conds.some(c => c.f === '__ps')) Q.dates = null;   // the sold figure over those months says it
    // a total of what sold ("sales of sofas last month") is over every item, returns too: no "sold in it" filter
    // (3 sofas with returns in Nov-26 made it 1,124 against 1,120, 24-Dec-2026)
    if(Q.ask && Q.ask.kind === 'total' && /^(YTD Sold|__ps|__net)$/.test(Q.lastField || '')){ Q.conds = Q.conds.filter(c => !c.auto); if(Q.dates && Q.dates.mode === 'sales' && Q.months) Q.dates = null; }
    // growth and "why" are over every item: an item sold last year and not this year (or held nowhere now) is part of the
    // change, so a store's own sales say the store, not "in stock or sold there" (25-Dec-2026)
    if(Q.ask && Q.ask.kind === 'growth'){ Q.dates = null; delete Q.months; delete Q.weeks; Q.conds = Q.conds.filter(c => !(c.f === '__ps' && c.from === 0 && c.fx && c.to == null) && !c.dflt); }
    if(Q.ask && Q.ask.kind === 'why'){
      // a period is the sales' ("why are beds down at barsha this year" read as received this year), unless it says received
      if(Q.dates && !recvCtx){ if(!Q.months) Q.months = monthsBetween(Q.dates.from || new Date(2024, 0, 1), Q.dates.to || new Date()); Q.dates = null; }
      // "over the last 3 months": the 3 complete months against the 3 before, as the findings' units line; not the stats window
      if(Q.window && !Q.months){ const n = Q.window === 'all' ? 12 : +Q.window; Q.months = monthsBetween(new Date(REPORT_MONTH.year, REPORT_MONTH.month - n, 1), new Date(REPORT_MONTH.year, REPORT_MONTH.month, 0)); delete Q.window; }
      if(Q.weeks){ Q.notes.push('Net sales are kept by month: read as this year against the same days last year.'); delete Q.weeks; }
      Q.conds = Q.conds.filter(c => !c.auto && !c.dflt && !(c.f === 'YTD Sold' && c.from === 0 && c.fx && c.to == null));
    }
    if(Q.ask && /^(growth|why)$/.test(Q.ask.kind) && !Q.top && !Q.topPct) Q.sort = null;   // "sales" there is what it is about, not a sort
    Q.recvSaid = recvCtx;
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
    // 8. what's left: words in item descriptions (other words for them too: "couch" -> sofa), else not understood
    let run = [];
    const flush = () => { if(run.length) Q.desc.push(run.join(' ')); run = []; };
    T.forEach((t, j) => {
      if(t.used){ flush(); return; }
      if(t.k === 'word' && D.descAlias[t.raw]){ Q.fixed.push(t.raw + ' → ' + D.descAlias[t.raw]); run.push(D.descAlias[t.raw]); return; }
      if(t.k === 'word' && (D.desc.has(t.raw) || D.desc.has(sing(t.raw)))){ run.push(D.desc.has(t.raw) ? t.raw : sing(t.raw)); return; }
      if(t.k === 'num' && at(j + 1).k === 'word' && D.desc.has(at(j + 1).raw)){ run.push(t.raw); return; }
      flush();
      if(t.k === 'word' || t.k === 'num') Q.skipped.push(t.raw);
    });
    flush();
    quoted.forEach(p => { if(p) Q.desc.push(p); });
    if(Q.who) Q.useful = true;
    if(Q.tests.some(x => /^(late|soon|expired)$/.test(x)) && !Q.ask) Q.ask = { kind: 'po', which: Q.tests.find(x => /^(late|soon|expired)$/.test(x)) };
    if(Q.runout && !Q.ask) Q.ask = { kind: 'runout' };
    describe(Q);
    return Q;
  }
  // "sofas vs beds", "V1892 vs V0742", "November vs October", "this year vs last year": two searches side by side.
  // Names stay with their side; figures, dates and the window said on one side only apply to both.
  function parseVs(text, a, b){
    const A = parseOne(a), B = parseOne(b), named = q => Object.keys(q.dims).length || q.desc.length || (q.stores || []).length || q.tests.length;
    const per = q => q.dates || q.months || q.weeks, nA = named(A), nB = named(B);
    const isLY = q => !!q.dates && (/^(last year|ly|previous year|pichle saal|pichla saal)$/.test(q.dates.raw) || q.dates.raw === String(REPORT_MONTH.year - 1)) && !nB;
    const isTY = q => !per(q) || (!!q.dates && (/^(this year|is saal|current year)$/.test(q.dates.raw) || q.dates.raw === String(REPORT_MONTH.year)));
    // "why are sofa sales down vs last year": the why answer, like for like over the months said (else this year).
    // "why did beds sell more in october than september": those months against the ones said; against nothing named or
    // dated ("than expected") the why alone; against a name ("than barsha") the side-by-side compare
    const why = () => { A.text = String(text).trim(); A.notes = A.notes.concat(B.notes); A.skipped = A.skipped.concat(B.skipped); A.useful = true; return A; };
    if(A.ask && A.ask.kind === 'why' && isLY(B)){ A.ask.ly = true; return why(); }
    if(A.ask && A.ask.kind === 'why' && !nB){
      const d = B.dates, mb = B.months || (d && d.from && d.to && monthAligned(d) ? monthsBetween(d.from, d.to) : null);
      if(A.months && mb) A.ask.vs = mb;
      if(!per(B) || A.ask.vs) return why();
    }
    if(!nB && nA){ B.dims = JSON.parse(JSON.stringify(A.dims)); B.desc = A.desc.slice(); B.tests = A.tests.slice(); if(A.stores) B.stores = A.stores.slice(); }
    if(!nA && nB){ A.dims = JSON.parse(JSON.stringify(B.dims)); A.desc = B.desc.slice(); A.tests = B.tests.slice(); if(B.stores) A.stores = B.stores.slice(); }
    ['window', 'cons', 'grp'].forEach(k => { if(A[k] == null) A[k] = B[k]; if(B[k] == null) B[k] = A[k]; });
    // a store said on one side only is both sides' ("sofas vs beds at dalma" had no sofas, 24-Dec-2026), unless it is all
    // that tells them apart ("sofas at dalma vs sofas")
    const bareC = c => c.from === 0 && c.fx && c.to == null, stC = q => q.conds.find(c => /^__(sk|ss|ps)$/.test(c.f) && bareC(c));
    const rest = q => JSON.stringify([q.dims, q.desc, q.tests]);
    if(!A.stores !== !B.stores && rest(A) !== rest(B)){ const [s, t] = A.stores ? [A, B] : [B, A]; t.stores = s.stores.slice(); }
    [[A, B], [B, A]].forEach(([s, t]) => { const c = stC(s); if(c && t.stores && !stC(t)){ t.conds.push({ ...c, dflt: true }); t.read.push(condText(c, t)); } });
    // figures said on one side only are both sides' (not a bare "sold" or "at the store", see next; a store's only where there is one)
    const cp = (s, t) => { if(t.conds.some(c => !c.dflt)) return; s.conds.filter(c => !c.dflt && !(bareC(c) && /^__(ps|sk|ss)$/.test(c.f)) && (t.stores || !/^__s[ks]$/.test(c.f))).forEach(c => { t.conds.push(JSON.parse(JSON.stringify(c))); const r = c.read || condText(c, t); if(!t.read.includes(r)) t.read.push(r); }); };
    cp(B, A); cp(A, B);
    // "sold at dalma vs barsha": stock or sold said at one store is the other's too, over its own default (in stock or sold there)
    const sa = A.stores && B.stores && stC(A), sb = sa && stC(B);
    if(sb && (sa.f === '__ss') !== (sb.f === '__ss')){ const [d, x, q] = sa.f === '__ss' ? [sa, sb, A] : [sb, sa, B], was = condText(d, q); d.f = x.f; q.read = q.read.map(r => r === was ? condText(d, q) : r); }
    const sig = q => JSON.stringify([q.dims, q.desc, q.stores || [], q.tests]), same = sig(A) === sig(B);
    let kind = same && (per(A) || per(B)) ? 'period' : 'names';
    if(same && isLY(B) && isTY(A)) kind = 'growth';
    const Q = { text: String(text).trim(), view: A.view || B.view || null, vs: { kind, A, B }, dims: {}, conds: [], tests: [], desc: [], read: [], notes: A.notes.concat(B.notes), skipped: A.skipped.concat(B.skipped), fixed: A.fixed.concat(B.fixed), useful: true };
    if(Q.view === 'compare') Q.view = null;
    if(kind === 'growth'){   // "sofas vs last year", "this year vs last year": the growth answer, like for like
      const G = A, gone = G.conds.filter(c => c.f === '__ps' || c.dflt).map(c => condText(c, G)); G.ask = { kind: 'growth' }; G.dates = null; delete G.months; delete G.weeks; G.conds = G.conds.filter(c => c.f !== '__ps' && !c.dflt); G.text = Q.text;
      G.read = G.read.filter(r => !/^(Sold|Received) /.test(r) && !gone.includes(r)); if(G.stores && !G.read.some(r => /^Store: /.test(r))) G.read.push('Store: ' + G.stores.map(storeName).join(', ')); G.read.unshift('Growth: this year against the same days last year'); G.notes = Q.notes; G.skipped = Q.skipped; G.useful = true; return G;
    }
    // a period said on one side of two names is both sides' ("sofas vs beds last month" read as beds received in November, 24-Dec-2026)
    const perN = kind === 'names' && (per(A) || per(B));
    if(perN && !(per(A) && per(B))){ const [s, t] = per(A) ? [A, B] : [B, A]; t.dates = s.dates && { ...s.dates }; t.months = s.months && s.months.slice(); t.weeks = s.weeks && { ...s.weeks }; t.recvSaid = s.recvSaid; }
    if(kind === 'period' || perN){   // two periods for the same items, or two names over one: their sales, not "received in"; the items are not cut by the period
      [A, B].forEach(q => {
        const sold0 = c => c.f === '__ps' && bareC(c) && (kind === 'period' || !q.stores);   // a store's "sold at" stays: it says which items
        const drop = new Set(q.conds.filter(sold0).map(c => condText(c, q)).concat(q.dates ? [(q.dates.mode === 'sales' ? 'Sold ' : 'Received ') + dateText(q.dates)] : []));
        const sc = stC(q), was = sc && condText(sc, q);   // a store's "sold at" / "in stock or sold" tag then says the period itself
        if(q.dates && !q.recvSaid){ const d = q.dates; if(monthAligned(d)) q.months = monthsBetween(d.from || new Date(2024, 0, 1), d.to || new Date()); else { q.weeks = weeksOf(d); if(q.weeks.note && !Q.notes.includes(q.weeks.note)) Q.notes.push(q.weeks.note); } q.dates = null; }
        q.conds = q.conds.filter(c => !sold0(c));
        if(kind === 'period'){ if(!q.months && !q.weeks && !q.dates) q.months = winMonths(); }
        else if(q.dates){ const r = 'Received ' + dateText(q.dates); if(!q.read.includes(r)) q.read.push(r); }
        else { q.read = q.read.filter(r => !drop.has(r)).map(r => sc && r === was ? condText(sc, q) : r); if(!sc || sc.f === '__sk') q.read.push(fieldLabel('__ps', q)); }
      });
    }
    const side = q => q.read.filter(r => !/^(Sold|Received) /.test(r) || kind !== 'period').join(' · ') || 'everything';
    const when = q => q.dates ? 'received ' + dateText(q.dates) : q.weeks ? q.weeks.text : q.months && q.months.length ? (q.months.length === 1 ? monthColLabel(q.months[0]) : monthColLabel(q.months[0]) + ' – ' + monthColLabel(q.months[q.months.length - 1])) : 'the stats window';
    Q.read = kind === 'period' ? ['Compare periods: ' + when(A) + ' vs ' + when(B), side(A)] : ['A: ' + side(A), 'B: ' + side(B)];
    Q.when = [when(A), when(B)];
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
    const atStore = c => c.f === '__ps' || c.f === '__sk' || c.f === '__ss', bare = c => c.from === 0 && c.fx && c.to == null;
    const sortTag = Q.sort && (Q.top || Q.topPct || !Q.sortSaid);
    if(Q.stores && Q.stores.length && !Q.conds.some(c => atStore(c) && !c.read) && !(sortTag && atStore({ f: Q.sort[0] }))) R.push('Store: ' + Q.stores.map(storeName).join(', '));
    if(Q.pos.length) R.push('PO: ' + Q.pos.join(', '));
    const bySort = c => sortTag && Q.sort[0] === c.f && atStore(c) && bare(c);   // "stock in Dalma": one tag, "Stock at DALMA, highest first"
    Q.conds.filter(c => !c.read && !bySort(c)).forEach(c => R.push(condText(c, Q)));
    if(Q.window) R.push('Stats window: ' + (Q.window === 'all' ? 'all 12 months' : 'last ' + Q.window + ' months'));
    if(Q.dates) R.push((Q.dates.mode === 'sales' ? 'Sold ' : 'Received ') + dateText(Q.dates));
    if(Q.desc.length) R.push('Description has: ' + Q.desc.join(', '));
    if(Q.grp) R.push(CAT_GROUP_LABEL[Q.grp]);
    if(sortTag) R.push((Q.topPct ? 'Top ' + Q.topPct + '% by ' : Q.top ? 'Top ' + Q.top + ' by ' : Q.conds.some(bySort) ? '' : 'Sorted by ') + fieldLabel(Q.sort[0], Q) + (Q.sort[0] === 'Lrcv Date' ? (Q.sort[1] === 'desc' ? ', newest first' : ', oldest first') : Q.sort[1] === 'desc' ? ', highest first' : ', lowest first'));
    if(Q.export) R.push('Then export to Excel');
    if(Q.clear && R.length === (Q.export ? 1 : 0)) R.push('Clear all filters');
    if(!R.length && Q.ask && /^(why|growth)$/.test(Q.ask.kind)) R.push('Every item');   // "why are sales down": else the box offered no row to run
    Q.useful = R.length > 0 || !!Q.who;
  }
  const storeName = c => { data(); const n = D.storeName[c]; return n && n !== c ? c + ' (' + n + ')' : c; };
  function fieldLabel(f, Q){
    Q = Q || cur || {};
    const m = /^__(sold|stock)_(\d+)$/.exec(f);
    if(m) return (m[1] === 'sold' ? 'Sold ' : 'Received ') + monthColLabel(MONTH_WINDOW[+m[2]]);
    if(f === '__ps') return 'Sold' + (Q.weeks ? ' ' + Q.weeks.text : Q.months && Q.months.length ? ' ' + (Q.months.length === 1 ? monthColLabel(Q.months[0]) : monthColLabel(Q.months[0]) + '–' + monthColLabel(Q.months[Q.months.length - 1])) : '') + (Q.stores ? ' at ' + Q.stores.map(storeName).join(', ') : Q.weeks || Q.months ? '' : ' (' + ytdSoldLabel() + ')');
    if(f === '__sk') return 'Stock at ' + (Q.stores || []).map(storeName).join(', ');
    if(f === '__ss') return 'In stock or s' + fieldLabel('__ps', Q).slice(1);
    return FLABEL[f] || f;
  }
  const UNIT_OF = { __rec: '%', __mrgpct: '%', __lead: ' days', __age: ' months', __tim: ' months' };
  function condText(c, Q){
    const u = UNIT_OF[c.f] || '', f = v => (c.f === '__net' ? 'AED ' : '') + v.toLocaleString('en-US') + u, L = fieldLabel(c.f, Q);
    if(/^__(ps|sk|ss)$/.test(c.f) && c.from === 0 && c.fx && c.to == null) return L;
    if(c.f === '__ps' && c.to === 0 && c.from == null) return 'No sales' + L.slice(4);
    if(c.from != null && c.to != null) return c.from === c.to ? L + ' = ' + f(c.from) : c.fx || c.tx ? L + (c.fx ? ' more than ' : ' at least ') + f(c.from) + (c.tx ? ', under ' : ', up to ') + f(c.to) : L + ' ' + f(c.from) + ' to ' + f(c.to);
    if(c.from != null) return L + (c.fx ? ' more than ' : ' at least ') + f(c.from);
    return L + (c.tx ? ' under ' : ' up to ') + f(c.to);
  }
  function dateText(d){ return !d.to ? 'from ' + formatDMY(d.from) : !d.from ? 'up to ' + formatDMY(d.to) : +d.from === +d.to ? 'on ' + formatDMY(d.from) : formatDMY(d.from) + ' – ' + formatDMY(d.to); }

  /* ---------- figures worked out per item (not grid columns): All Products filters them as a focus ---------- */
  let cur = null;   // the search being applied: its period, weeks and stores
  const winMonths = () => MONTH_WINDOW.slice(-statsWindowMonthCount());
  let sKey = '', sCache = new Map(), sIdx = null, sSt = null;
  // a store named: net sales and margin there (store-sales.js, from January last year), when its months are all in it
  const atStores = q => !!(q && q.stores && typeof STORE_SALES !== 'undefined' && (q.months || winMonths()).every(w => (w.year - 2024) * 12 + w.m >= STORE_SALES_FROM));
  const storeSet = st => new Set(st.map(s => STORE_SALES_STORES.indexOf(s)));
  function salesOf(it){   // net sales and COGS over the sentence's months, else the stats window (margin leaves consignment out)
    const ms = cur && cur.months || winMonths(), st = atStores(cur) ? cur.stores : null, key = ms.map(w => w.year * 12 + w.m).join(',') + (st ? '@' + st.join(',') : '');
    if(key !== sKey){ sKey = key; sCache = new Map(); sIdx = new Set(ms.map(w => (w.year - 2024) * 12 + w.m)); sSt = st && storeSet(st); }
    const code = it['Item Code'];
    let s = sCache.get(code);
    if(!s){
      s = { net: 0, cogs: 0, nNc: 0, cNc: 0, qty: 0 };
      if(st){ const v = STORE_SALES[code] || []; for(let i = 0; i < v.length; i += 5){ const c = v[i] < 0; if(sSt.has(c ? -1 - v[i] : v[i]) && sIdx.has(v[i + 1])){ s.net += v[i + 4]; s.cogs += v[i + 3]; s.qty += v[i + 2]; if(!c){ s.nNc += v[i + 4]; s.cNc += v[i + 3]; } } } }
      else ((typeof SALES_VALUES !== 'undefined' && SALES_VALUES[code]) || []).forEach(r => { if(sIdx.has(r[0])){ s.net += r[6]; s.cogs += r[4]; s.qty += r[3]; if(!r[2]){ s.nNc += r[6]; s.cNc += r[4]; } } });
      sCache.set(code, s);
    }
    return s;
  }
  function soldIn(it, abs){   // units sold over the sentence's weeks / months / stores, else the stats window; abs: every sale and return counted
    const code = it['Item Code'], stores = cur && cur.stores, wk = cur && cur.weeks, f = abs ? Math.abs : x => x;
    if(wk){
      const sum = flat => { let s = 0; for(let i = 0; i < (flat || []).length; i += 2) if(flat[i] >= wk.from && flat[i] <= wk.to) s += f(flat[i + 1]); return s; };
      if(!stores) return sum(typeof WEEKLY_SOLD_BY_ITEM !== 'undefined' && WEEKLY_SOLD_BY_ITEM[code]);
      const b = (typeof BRANCH_WEEKLY_SOLD_BY_ITEM !== 'undefined' && BRANCH_WEEKLY_SOLD_BY_ITEM[code]) || {};
      return stores.reduce((a, s) => a + sum(b[s]), 0);
    }
    const ms = cur && cur.months || winMonths();
    if(!stores) return cur && cur.months ? rangeSum(it, ms, 'sales') : Number(it['YTD Sold']) || 0;
    const b = (typeof BRANCH_MONTHLY_SOLD_BY_ITEM !== 'undefined' && BRANCH_MONTHLY_SOLD_BY_ITEM[code]) || {};
    return stores.reduce((a, s) => a + ms.reduce((x, w) => x + f((((b[s] || {})[String(w.year)]) || [])[w.m] || 0), 0), 0);
  }
  const LOCS = {};   // a store's stock: the store, its display and its clearance stock, as counted in SOH
  const storeLocs = s => LOCS[s] || (LOCS[s] = LEDGER_LOCS.filter(l => l[2] && (l[0] === s || l[0] === s + '-DM' || l[0] === 'CL-' + s)).map(l => l[0]));
  const stockAt = (it, stores) => { const b = BRANCH_BY_ITEM[it['Item Code']] || {}; return (stores || (cur && cur.stores) || []).reduce((a, s) => a + storeLocs(s).reduce((x, l) => x + (Number(b[l]) || 0), 0), 0); };
  function ageMonths(it){   // as the STK Age column: whole months since Lrcv Date (01-Jan-2015 with none), CPC N is new
    if(String(it['Current Plan Code']).trim().toUpperCase() === 'N') return 0;
    const m = String(it['Lrcv Date'] || '').match(/^(\d{2})-(\d{2})-(\d{4})$/), y = m ? +m[3] : 2015, mo = m ? +m[2] - 1 : 0;
    return (REPORT_MONTH.year - y) * 12 + (REPORT_MONTH.month - mo);
  }
  const CALC = {
    __rec: it => recoveryPct(tripSoldSinceReceipt(it), sohValue(it), Number(it['Lrcv Qty']) || 0),
    __net: it => cur && cur.weeks ? null : salesOf(it).net,
    __mrgpct: it => { if(cur && cur.weeks) return null; const s = salesOf(it); return s.nNc > 0 && s.cNc > 0 ? (s.nNc - s.cNc) / s.nNc * 100 : null; },
    __tim: it => { const a = Number(it['AVG']) || 0; return a > 0 ? (Math.max(0, Number(it['SOH']) || 0) + (Number(it['PO-Qty']) || 0)) / a : null; },
    __age: ageMonths,
    __lead: it => dashLeadDays(String(it['Vendor Code'] || '').toUpperCase()),
    __ps: it => soldIn(it),
    __sk: it => stockAt(it),
    __ss: it => Math.max(stockAt(it), soldIn(it, true)),   // above 0: in stock at the store, or any sale or return there (sold in Feb, back in Mar: its months still count)
  };
  const value = (it, f) => CALC[f] ? CALC[f](it) : null;
  const inRange = (v, c) => v != null && Number.isFinite(v) && (c.from == null || (c.fx ? v > c.from : v >= c.from)) && (c.to == null || (c.tx ? v < c.to : v <= c.to));
  // yes / no lists; the Stock Dashboard's are worked out once per search over everything
  let dashR = null;
  const dashList = k => it => { if(!dashR){ const R = dashCompute(() => true, () => true), s = l => new Set(l.map(x => x.it['Item Code'])), p = l => { const o = new Set(); l.forEach(g => g.codes.forEach(c => o.add(c))); return o; };
    dashR = { reorder: s(R.reorder), over: s(R.over), rising: s(R.risersAll), falling: s(R.fallersAll), late: p(R.latePOs), soon: p(R.soonPOs), expired: p(R.expired) }; } return dashR[k].has(it['Item Code']); };
  const fob = (it, t) => { const l = Number(it['Latest FOB Cost']) || 0, p = Number(it['Previous FOB Cost']) || 0; return l > 0 && p > 0 && t(l, p); };
  const hasPic = it => typeof IMG_VER !== 'undefined' && !!IMG_VER[it['Item Code']];
  let CONS = null;
  const consHas = it => (CONS || (CONS = new Set((typeof CONS_STOCK_ITEMS === 'undefined' ? [] : CONS_STOCK_ITEMS).map(x => x['Item Code'])))).has(it['Item Code']);
  const TEST = {
    belowcost: [it => { const n = Number(it['Now (Aed)']) || 0, c = Number(gridShown(it, 'L-Cost (Aed)').v) || 0; return n > 0 && c > 0 && n < c; }, () => canSeeLCost() || 'L-Cost is switched off for you'],
    noprice: [it => !(Number(it['Now (Aed)']) || 0) && !(Number(it['Was (Aed)']) || 0)],
    nopic: [it => !hasPic(it)], pic: [hasPic],
    norcv: [it => it['Lrcv Src'] === 'Default 2015'],
    fobup: [it => fob(it, (l, p) => l > p), () => canSeeFob() || 'FOB is switched off for you'],
    fobdown: [it => fob(it, (l, p) => l < p), () => canSeeFob() || 'FOB is switched off for you'],
    fobchg: [it => fob(it, (l, p) => l !== p), () => canSeeFob() || 'FOB is switched off for you'],
    consonly: [consHas],
    reorder: [dashList('reorder')], over: [dashList('over')], rising: [dashList('rising')], falling: [dashList('falling')],
    late: [dashList('late')], soon: [dashList('soon')], expired: [dashList('expired')],
  };
  const CALC_NEED = {};   // Margin % stays with the COGS switch off (only COGS and margin AED go, 25-Nov-2026)

  /* ---------- run ---------- */
  const AP_DIM = { cat: 'Category Code', dept: 'Department Desc', group: 'Group Desc', puda: 'PUDA Desc', plan: 'Current Plan Code', vendor: 'Vendor Code', range: 'Range Name', event: 'Event', life: 'Lifestyle', pp: 'Price Point' };
  const SCOPE_DIM = { cat: 'cat', dept: 'dept', group: 'group', sub: 'sub', puda: 'puda', plan: 'plan', vendor: 'vendor', range: 'range', event: 'event', life: 'life', pp: 'pp' };
  const HASH = { all: 'products', gallery: 'pictures', dashboard: 'dashboard', sales: 'sales', salessum: 'salessum', compare: 'compare', simpim: 'simpim', options: 'options', podata: 'podata', trip: 'trip', review: 'review', ranges: 'ranges', lookup: 'lookup', cpcfix: 'cpcfix' };
  const allVals = d => d === 'plan' ? FULL_VALUE_LISTS['Current Plan Code'] : d === 'vendor' ? [...VENDOR_CODES] : [...D.vals[d]];
  const pick = (d, o) => { const inc = o.inc.length ? o.inc : allVals(d); return o.exc.length ? inc.filter(v => !o.exc.includes(v)) : inc; };
  const itemDim = (d, it) => d === 'plan' ? String(it['Current Plan Code'] || '').toUpperCase() : d === 'vendor' ? String(it['Vendor Code']).toUpperCase() : d === 'item' ? String(it['Item Code']).toUpperCase() : dimVal(d, it);
  // data files only some sentences need (store sales, weekly sales, sales values) are fetched first
  function needs(Q){
    const k = new Set();
    [Q].concat(Q.vs ? [Q.vs.A, Q.vs.B] : []).forEach(q => {
      const fs = (q.conds || []).map(c => c.f).concat(q.sort ? [q.sort[0]] : []);
      if(fs.some(f => f === '__net' || f === '__mrgpct') || (q.ask && /^(growth|why)$/.test(q.ask.kind)) || q.vs) k.add('sales');
      if(q.weeks) k.add('weekly');
      if(q.stores || (q.ask && q.ask.dim === 'store')) k.add('branch');
      if(q.stores || (q.ask && q.ask.kind === 'why')) k.add('store');   // a why without a store still shows the stores' part
    });
    return [...k].filter(x => !LATER_IN[x]() && !gone.has(x));
  }
  const gone = new Set();   // a file the server doesn't have (store-sales.js before its first refresh): the page goes on without it
  function ready(Q, cb, more){
    const miss = [...new Set(needs(Q).concat((more || []).filter(x => !LATER_IN[x]() && !gone.has(x))))]; if(!miss.length) return true;
    let left = miss.length; miss.forEach(x => needData(x, ok => { if(!ok) gone.add(x); if(--left === 0) cb(); }));
    return false;
  }
  const recentKey = () => 'ii.recentSearch.' + (typeof CURRENT_EMPLOYEE_ID !== 'undefined' && CURRENT_EMPLOYEE_ID || '');
  const recent = () => { try { return JSON.parse(localStorage.getItem(recentKey()) || '[]'); } catch(e){ return []; } };
  const remember = t => { try { localStorage.setItem(recentKey(), JSON.stringify([t].concat(recent().filter(x => x.toLowerCase() !== t.toLowerCase())).slice(0, 8))); } catch(e){} };

  function run(Q){
    let wait;   // the toast goes once the data is in
    if(!ready(Q, () => { if(wait) wait.remove(); run(Q); })){ wait = uiToast('Loading the data this search needs…'); return []; }
    if(Q.text) remember(Q.text);
    logMiss(Q);
    const notes = Q.notes.slice();
    if(Q.rangeCheck){ navigate('ranges'); checkRange(Q.rangeCheck); return done(notes); }
    let view = Q.view || (canSeeAcc('all') ? 'results' : 'all');   // no page named: the results page for the sentence (24-Dec-2026)
    if(Q.clear && !Object.keys(Q.dims).length && !Q.conds.length && !Q.tests.length && !Q.desc.length && !Q.dates && !Q.vs){ navigate(HASH.all); const b = document.getElementById('clearFiltersBtn'); if(b) b.click(); return done(notes); }
    if(Q.pos && Q.pos.length === 1 && !Object.keys(Q.dims).length && !Q.conds.length && !Q.tests.length && !Q.ask && (!Q.view || Q.view === 'podata')){ navigate('po=' + encodeURIComponent(Q.pos[0])); return done(notes); }
    const items = Q.dims && Q.dims.item ? Q.dims.item.inc.filter(v => !Q.dims.item.exc.includes(v)) : [];
    const onlyItem = items.length === 1 && !Q.dims.item.exc.length && Object.keys(Q.dims).length === 1 && !Q.conds.length && !Q.dates && !Q.desc.length && !Q.ask && !Q.tests.length && !Q.stores && !Q.export;
    if((view === 'lookup' && items.length) || (onlyItem && (view === 'all' || view === 'results'))){
      navigate('item=' + encodeURIComponent(items[0]));
      if(items.length > 1) notes.push('Item Lookup shows one item at a time: opened ' + items[0] + '.');
      return done(notes);
    }
    if((view === 'cpcfix' && !canSeeCpcFix()) || view === 'lookup') view = 'all';
    if(typeof canSeeAcc === 'function' && !canSeeAcc(view === 'results' ? 'all' : view)){ notes.push('That page is switched off for you; showing All Products.'); view = 'all'; }
    if(Q.vs && view !== 'results'){ notes.push('Comparisons open on the search results page.'); view = canSeeAcc('all') ? 'results' : 'all'; }
    // the address is the search itself (#results=...): Copy link, Back and a shared link all open it (25-Dec-2026)
    if(view === 'results'){ window.smartSearch.last = { text: Q.text, Q }; try { sessionStorage.setItem('ii.lastSearch', Q.text); } catch(e){} navigate('results=' + encodeURIComponent(Q.text)); return done(notes); }
    if(view === 'all' || view === 'gallery') runGrid(Q.vs ? Q.vs.A : Q, notes);
    else runScope(Q, view, notes);
    navigate(HASH[view]);
    if(Q.export && view === 'all' && canSeeAcc('all.export')) setTimeout(() => withExportPassword(gridExport, 'all.export'), 300);
    return done(notes);
  }
  function done(notes){ if(notes.length) uiToast(notes.join(' '), 'bad'); return notes; }
  // words it didn't understand go to the admin's Activity Log, once per sentence a session, so the word list can grow (best effort)
  function logMiss(Q){
    if(!Q.skipped.length || !/^https?:$/.test(location.protocol) || typeof ACCESS_URL === 'undefined' || typeof CURRENT_EMPLOYEE_ID === 'undefined' || !CURRENT_EMPLOYEE_ID) return;
    const t = Q.text.slice(0, 200), k = 'ii.searchMiss';
    let seen = []; try { seen = JSON.parse(sessionStorage.getItem(k) || '[]'); } catch(e){}
    if(seen.includes(t)) return;
    try { sessionStorage.setItem(k, JSON.stringify(seen.concat(t).slice(-50))); } catch(e){}
    fetch(ACCESS_URL, { method: 'POST', cache: 'no-store', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ action: 'searchMiss', id: CURRENT_EMPLOYEE_ID, biz: IS_OC ? 'oc' : '2xl', text: t, words: Q.skipped.slice(0, 12) }) }).catch(() => {});
  }
  function checkRange(name, tries = 0){   // the Range Name Checker, filled in and checked once its list is in
    const inp = document.getElementById('rnName'), b = document.getElementById('rnCheck');
    if(!inp || !b || b.disabled){ if(tries < 40) setTimeout(() => checkRange(name, tries + 1), 250); return; }
    inp.value = name; rnCheck();
  }

  function runGrid(Q, notes){
    cur = Q; dashR = null;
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
      if(AP_DIM[d]){ const L = AP_DIM[d]; vals.forEach(v => activeFilters[L].add(filterKey(L, v))); return; }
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
    // figures: grid columns filter as columns; worked-out ones (recovery, net sales, a store's stock...) as a focus
    Q.conds.forEach(c => {
      if(CALC[c.f]){
        const ok = CALC_NEED[c.f] ? CALC_NEED[c.f]() : true;
        if(ok !== true){ notes.push('“' + condText(c, Q) + '” left out: ' + ok + '.'); return; }
        tests.push(it => inRange(CALC[c.f](it), c)); parts.push(condText(c, Q)); return;
      }
      const col = colOf(c.f);
      if(!col){ notes.push(fieldLabel(c.f, Q) + ' is not a column you can see; “' + condText(c, Q) + '” left out.'); return; }
      gridColFilters.set(c.f, { col, range: { from: c.from == null ? null : c.from, to: c.to == null ? null : c.to, fx: !!c.fx, tx: !!c.tx } });
    });
    Q.tests.forEach(k => {
      const n = k[0] === '!', t = TEST[n ? k.slice(1) : k]; if(!t) return;
      const ok = t[1] ? t[1]() : true;
      if(ok !== true){ notes.push('“' + (TEST_LABEL[k.replace('!', '')] || k) + '” left out: ' + ok + '.'); return; }
      tests.push(n ? it => !t[0](it) : t[0]); parts.push((n ? 'not ' : '') + (TEST_LABEL[n ? k.slice(1) : k] || k));
    });
    if(Q.pos && Q.pos.length){ const s = new Set(PO_LINES.filter(l => Q.pos.includes(String(l[0]).toUpperCase())).map(l => l[1])); tests.push(it => s.has(it['Item Code'])); parts.push(Q.pos.join(', ')); }
    // sort
    gridSort = [];
    if(Q.sort){
      const near = SORT_NEAR[Q.sort[0]], f = near ? near[0] : Q.sort[0], dir = near && near[1] ? (Q.sort[1] === 'asc' ? 'desc' : 'asc') : Q.sort[1];   // a worked-out figure sorts by its nearest column
      if(colOf(f) || f === 'Lrcv Date') gridSort = [{ field: f, dir }]; else if(!CALC[Q.sort[0]]) notes.push('Cannot sort by ' + fieldLabel(Q.sort[0], Q) + ': not a column you can see.');
    }
    // what the filters can't say: item lists, description words, top N
    if(Q.dims.item){ const inc = Q.dims.item.inc, exc = new Set(Q.dims.item.exc), s = new Set(inc); tests.push(it => { const c = String(it['Item Code']).toUpperCase(); return (!inc.length || s.has(c)) && !exc.has(c); }); parts.push((inc.length ? inc.slice(0, 4).join(', ') : '') + (exc.size ? (inc.length ? ', ' : '') + 'not ' + [...exc].slice(0, 4).join(', ') : '')); }
    Q.desc.forEach(p => { const n = ' ' + p.toLowerCase(); tests.push(it => { const d = D.descText.get(it['Item Code']) || ''; return d.includes(n + ' ') || d.includes(n + 's ') || d.includes(n + 'es '); }); parts.push('“' + p + '”'); });   // whole words, plurals too
    if(tests.length){
      const codes = STOCK_ITEMS_ALL.filter(it => tests.every(t => t(it))).map(it => it['Item Code']);
      gridFocus = { label: 'Search: ' + parts.join(', '), codes: new Set(codes) };
    }
    // dates last: gridDatesSet redraws the tags and the table
    const mode = Q.dates ? Q.dates.mode : 'lrcv', ms = document.getElementById('dateRangeModeSelect');
    gridDateRangeMode = mode; if(ms) ms.value = mode;
    if(Q.top || Q.topPct){
      if(Q.dates) Object.assign(gridDateRange, { from: Q.dates.from, to: Q.dates.to });
      let list = getFilteredItems();
      const f = Q.sort ? Q.sort[0] : 'YTD Sold', asc = Q.sort && Q.sort[1] === 'asc';
      if(CALC[f]) list = list.filter(it => CALC[f](it) != null).sort((a, b) => asc ? CALC[f](a) - CALC[f](b) : CALC[f](b) - CALC[f](a)); else list = sortGridItems(list);
      const n = Q.topPct ? Math.max(1, Math.ceil(list.length * Q.topPct / 100)) : Q.top, top = list.slice(0, n).map(it => it['Item Code']);
      gridFocus = { label: (Q.topPct ? 'Top ' + Q.topPct + '% (' + n + ')' : 'Top ' + Q.top) + ' by ' + fieldLabel(f, Q) + (gridFocus ? ' · ' + gridFocus.label.replace(/^Search: /, '') : ''), codes: new Set(top) };
    }
    gridDatesSet(Q.dates ? Q.dates.from : null, Q.dates ? Q.dates.to : null);
    renderFilterChips();
  }
  const SORT_NEAR = { __ps: ['YTD Sold'], __sk: ['SOH'], __net: ['YTD Sold'], __age: ['Lrcv Date', true], __tim: ['SM'] };
  const TEST_LABEL = { belowcost: 'price below cost', noprice: 'no price', nopic: 'no picture', pic: 'has a picture', norcv: 'no receipt on file', fobup: 'FOB up', fobdown: 'FOB down', fobchg: 'FOB changed', consonly: 'consignment only', reorder: 'Reorder now', over: 'Overstock', rising: 'Rising', falling: 'Falling', late: 'on a late PO', soon: 'PO arriving in 30 days', expired: 'on an expired PO' };

  function runScope(Q, view, notes){
    const left = [];
    if(Q.conds.length) left.push(Q.conds.map(c => condText(c, Q)).join(', '));
    if(Q.dates) left.push('dates');
    if(Q.desc.length) left.push('description words');
    if(Q.dims.item) left.push('item codes');
    if(Q.sort) left.push('sorting');
    if(Q.tests.length) left.push(Q.tests.map(k => TEST_LABEL[k.replace('!', '')] || k).join(', '));
    if(Q.stores) left.push('stores');
    ['color', 'origin', 'fabric', 'size', 'cur'].forEach(d => { if(Q.dims[d]) left.push(DIM_LABEL[d]); });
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
    if(left.length) notes.push('This page can’t use: ' + left.join('; ') + '. Leave the page name out to see them on the search results.');
  }

  /* ---------- the box: the word being typed, words it doesn't know ---------- */
  function suggest(text){   // names that start with the last word typed: [{ label, text }]
    data();
    const m = /(^|\s)([^\s]{2,})$/.exec(String(text)); if(!m || /\s$/.test(text)) return [];
    const w = m[2].toLowerCase(), head = String(text).slice(0, m.index + m[1].length), out = [], seen = new Set();
    const take = (k, label) => { if(out.length >= 6 || seen.has(k) || k === w) return; seen.add(k); out.push({ label: label || k, text: head + k + ' ' }); };
    for(const [k, L] of D.keys){ if(k.startsWith(w) && !/^\d/.test(k)){ const e = L[0]; take(k, (D.label[e.d + e.v] || e.v) + ' · ' + DIM_LABEL[e.d]); } if(out.length >= 6) break; }
    for(const [k, c] of D.stores) if(k.startsWith(w)) take(k, storeName(c) + ' · Store');
    if(out.length < 6) Object.keys(F).forEach(k => { if(k.startsWith(w) && k.length > w.length + 1 && F[k].k !== 'fill') take(k); });
    return out;
  }
  function didYouMean(w){   // up to 3 names one or two letters away, or that start with it
    data(); w = String(w).toLowerCase(); if(w.length < 3) return [];
    const max = w.length >= 7 ? 2 : 1, pool = onePool().concat([...D.keys.keys()].filter(k => k.includes(' '))), out = [];
    for(const k of pool){ if(out.length >= 3) break; if(k !== w && (near(w, k.split(' ')[0], max) || (k.startsWith(w) && w.length >= 4))) out.push(k); }
    return out;
  }

  window.smartSearch = { parse, run, esc, apply: runGrid, setCur: q => { cur = q; }, ready, value, TEST, TEST_LABEL, salesOf, stockAt, storeLocs, storeName, fieldLabel: (f, Q) => fieldLabel(f, Q), condText: (c, Q) => condText(c, Q), dateText,
    dimLabel: d => DIM_LABEL[d], valLabel: (d, v) => (data(), D.label[d + v] || v), dimVal, RAW, CALC, UNIT_OF, suggest, didYouMean, recent, ageMonths, winMonths, atStores, storeSet };
})();
