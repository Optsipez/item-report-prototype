"""Stock import: raw IT stock -> the app's item data.

The raw sheet ("Raw - Stock Data" layout) goes through the Stock SetUp formulas
(stocklogic.py). Only Action-FINAL = Keep-Fnl items become the app's ITEMS; the
plan code becomes the 2XL CPC correction; Lrcv Date follows U-Lrcv. Prices are
IT's own, SOH keeps the app's definitions (built in app.js from the location
columns). Sales are kept for every item: items the stock logic drops go to
SALES_ONLY_ITEMS (attributes + monthly sales) so sales totals stay complete.

usage: stock_import.py <stock.pkl> <stock sheet> <sales.pkl> <js dir> <out dir>
                       <stock as-of YYYY-MM-DD> <stock source name> <sales source name> <sales as-of YYYY-MM-DD>
                       [<PO as-of YYYY-MM-DD>]
  stock.pkl / sales.pkl: workbooks cached by dump.py. The sales workbook gives
  the Sales, GRN sheets (sales history, Lrcv Qty); PO quantities come from the
  current js/po-data.js. See README.md."""
import sys, os, json, pickle, re, datetime, collections
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from stocklogic import evaluate, actions, t, n, xl_round, vendor_currencies, BIZ, STORES, OMAN_WH, OMAN_STORE
from derive import derive, MON, sheet, qty_col, sales_years, check_sources
from pologic import status_map, status_sort, logistics, po_line, iso
from salesval import sales_values, dept_store_months, daily_gp, GP_LEAVE_OUT

STOCK_PKL, SHEET, SALES_PKL, SRC, OUT, ASOF, STOCK_NAME, SALES_NAME, SALES_ASOF = sys.argv[1:10]
PO_ASOF = sys.argv[10] if len(sys.argv) > 10 else None   # needed when the sales cache has PO Data + Logistics Status + SetUp
LOG_ASOF = sys.argv[11] if len(sys.argv) > 11 else ''    # when logistics last saved PO Logistic Status (UTC), for the admin console
dump = lambda v: json.dumps(v, separators=(',', ':'), ensure_ascii=False)
def as_num(v):
    if isinstance(v, bool): return int(v)
    if isinstance(v, (int, float)): return v
    x = n(v); return int(x) if x == int(x) else x
def ddmmyyyy(v): return v.strftime('%d-%m-%Y') if isinstance(v, (datetime.datetime, datetime.date)) else t(v)

# ---- raw stock rows ----
SD = pickle.load(open(STOCK_PKL, 'rb'))
rows = SD[SHEET]; hdr = [t(h) for h in rows[0]]
raw = [dict(zip(hdr, r)) for r in rows[1:]]
raw = [r for r in raw if t(r.get('Item Code'))]

SA = pickle.load(open(SALES_PKL, 'rb'))
check_sources(hdr, SA)
evals = {t(r['Item Code']): evaluate(r) for r in raw}

# ---- CPC correction, stock vs sale (user, 2026-11-12) ----
# Sales must sit under the same CPC as the stock: B (no stock left; its stock is
# under U) -> U, and an N item that has sold -> A. Applied to every item's one CPC
# (stock, POs and sales), kept or sales-only. stock_vs_sale() is used again below.
sold_codes = set()
for y in sales_years(SA):
    six, rs = sheet(SA, 'Sales ' + y)
    sold_codes.update(t(r[six['Item No']]) for r in rs)
def stock_vs_sale(cpc, code):
    if cpc == 'B': return 'U'
    if cpc == 'N' and code in sold_codes: return 'A'
    return cpc
cpc_changes = collections.Counter()
def cpc_fix(cpc, code, kind):
    new = stock_vs_sale(cpc, code)
    if new != cpc: cpc_changes[cpc + '->' + new + ' (' + kind + ')'] += 1
    return new
for c, E in evals.items(): E['cpc'] = cpc_fix(E['cpc'], c, 'stock sheet')

BR = ['SAJWH', 'DCSHJ', 'REGUS', 'MARIN', 'JUMRA', 'DALMA', 'ALNML', 'GALER', 'RAKMA', 'ZAHIA', 'PARKC', 'BRSHA', 'CLRNC', 'CL-DCSHJ', 'WEBSTR',
      'REGUS-DM', 'MARIN-DM', 'JUMRA-DM', 'DALMA-DM', 'ALNML-DM', 'GALER-DM', 'RAKMA-DM', 'ZAHIA-DM', 'PARKC-DM', 'BRSHA-DM', 'CL-JUMRA', 'CL-MARIN', 'CL-REGUS']
RETAIL = {'ALNML', 'BRSHA', 'DALMA', 'GALER', 'JUMRA', 'MARIN', 'PARKC', 'RAKMA', 'REGUS', 'ZAHIA'}
if BIZ == 'oc':   # OC Home: warehouse + every store column of stocklogic.STORES (user, 10-Dec-2026)
    BR = ['DCSHJ'] + [c for cols in STORES.values() for c in cols]
    RETAIL = {'KLDYA', 'DHMAL', 'ZAHYA', 'MCCML', 'DALML', 'ALAIN'}   # MEGML (Mega Mall) closed, out (user, 14-Dec-2026)
SOH_IN = set(BR) | {OMAN_STORE, OMAN_WH, 'M-Tot Pending Order Qty'}   # the app's SOH locations
def grn_min(r):
    """Pieces a GRN day needs to count as the Lrcv receipt (2026-11-12): Furniture,
    Office Furniture, Kids Furniture 7+ ("more than 6"); Accessory and the other
    Kids departments 15+ ("more than 14"); everything else 5+."""
    cat, dept = t(r.get('Category Desc')), t(r.get('Department Desc'))
    if cat in ('Furniture', 'Office Furniture') or dept == 'Kids Furniture': return 7
    if cat in ('Accessory', 'Homeware', 'Kids'): return 15   # Homeware = OC's Accessory (14-Dec-2026)
    return 5

# ---- CPC Corrections rules (user, 8-Dec-2026), from IT's own CPC; SOH = the app's SOH (in-SOH
# locations, a negative counted as 0), PO = U-Tot Pending Order Qty. Service codes (Out-Code),
# W/O/S and SAPSA (V2286, 2XL) are left out.
#   N and SOH > 0 -> A;  B and SOH > 0 -> U;  D/H/U and SOH <= 0 -> B, or '?' when PO > 0.
#   H/D with SOH 1 to the category's limit -> U (little stock left, made active to sell through):
#   Furniture / Kids Furniture 6, Accessory or Homeware / other Kids 14, the rest 4 -- grn_min less one.
def cpc_correction_row(r):
    """-> (to, soh, po), or None when the item is off the list or keeps its CPC."""
    if evals[t(r['Item Code'])]['action3'] == 'Out-Code': return None
    if t(r.get('Category Code')).upper() in ('W', 'O', 'S') or t(r.get('Vendor Code')).upper() == 'V2286' and BIZ != 'oc': return None   # SAPSA is a 2XL vendor code
    cpc = t(r.get('Current Plan Code')).upper()
    if cpc not in ('N', 'B', 'D', 'H', 'U'): return None
    soh = round(sum(max(0.0, n(r.get(c))) for c in SOH_IN), 6)
    po = round(n(r.get('U-Tot Pending Order Qty')), 6)
    to = ('A' if cpc == 'N' else 'U' if cpc == 'B' or (cpc in ('H', 'D') and soh <= grn_min(r) - 1) else None) if soh > 0 \
        else (('?' if po > 0 else 'B') if cpc in ('D', 'H', 'U') else None)
    return (to, soh, po) if to else None
# The app shows the corrected CPC too (user, 14-Dec-2026): the A and U results go onto the item's one
# CPC (stock, POs, sales). The B results stay a report: those items have no stock, and the stock vs
# sale rule above puts a B item's sales under U.
for r in raw:
    x = cpc_correction_row(r)
    if x and x[0] in ('A', 'U'):
        E = evals[t(r['Item Code'])]
        if E['cpc'] != x[0]: cpc_changes[E['cpc'] + '->' + x[0] + ' (CPC Corrections)'] += 1; E['cpc'] = x[0]

# ---- POs ----
# With a PO Data sheet: PO lines rebuilt from the raw PO columns via
# pologic.py (logistics status, Fnl ETD/ETA, corrected CPC; the SetUp status
# table is built into pologic). Without a Logistics Status sheet every line is
# "Pending" on IT's own dates. No PO Data sheet: js/po-data.js is kept as it is.
po_built = 'PO Data' in SA
if po_built:
    if 'Logistics Status' not in SA:
        print('WARNING: no "Logistics Status" sheet -- every PO line is Pending, dates from IT\'s Revised Ship / Ship / Arrival Date')
    smap, ssort = status_map(), status_sort()
    log = logistics(SA['Logistics Status']) if 'Logistics Status' in SA else {}
    cpc_of = {c: E['cpc'] for c, E in evals.items()}
    pix, prows = sheet(SA, 'PO Data')
    po_lines, po_created, po_ship = [], collections.defaultdict(set), {}
    for row in prows:
        r = {h: row[i] for h, i in pix.items()}
        po = t(r.get('PO No'))
        if not po: continue
        o = po_line(r, log, smap, cpc_of, ssort)
        q = n(r.get('PO Qty'))
        po_lines.append([po, t(r['Item Code']), ' '.join(t(r.get('Description')).split()), xl_round(q), iso(o['fnl_eta']),
                         t(r.get('Vendor Code')), t(r.get('Department Desc')), t(r.get('Category Desc')), o['cpc'], xl_round(o['cost_aed'], 2),
                         xl_round(n(r.get(' FOB Cost', r.get('FOB Cost'))), 2), t(r.get('Currency Code'))])   # [10] PO unit cost, [11] its currency
        if iso(r.get('PO Creation Date')): po_created[po].add(iso(r.get('PO Creation Date')))
        if po not in po_ship:
            po_ship[po] = [iso(o['fnl_etd']), None, o['status'], t(r.get('Territorry')), t(r.get('Container Size')), t(r.get('Port Origin')), t(r.get('Port Of Discharge')).upper(),
                           (log[po][0] if po in log else '')]   # [7] logistics' own status, '' = not in their file
    po_created = {k: sorted(v)[0] for k, v in po_created.items()}
else:
    print('WARNING: no "PO Data" sheet -- keeping the current js/po-data.js')
    po_txt = open(os.path.join(SRC, 'po-data.js'), encoding='utf8').read()
    po_lines = json.loads(re.search(r'const PO_LINES = (\[.*?\]);\n', po_txt, re.S).group(1))
    po_ship = json.loads(re.search(r'const PO_SHIP = (\{.*?\});\n', po_txt, re.S).group(1))
cancelled = {p for p, s in po_ship.items() if s[2] == 'Cancelled'}
po_qty = collections.defaultdict(float)
for l in po_lines:
    if l[0] not in cancelled: po_qty[l[1]] += l[3]        # open POs only

# ---- GRN receipts per item per day (Lrcv) ----
gix, grows = sheet(SA, 'GRN Data'); qcol = qty_col(gix)
grn_days = collections.defaultdict(lambda: collections.defaultdict(float))
for r in grows:
    d = r[gix['GRN DATE']]
    if isinstance(d, (datetime.datetime, datetime.date)): grn_days[t(r[gix['SKU']])][d.date() if isinstance(d, datetime.datetime) else d] += n(r[qcol])
# Not the transfer dates: a recent transfer would look like a fresh receipt and break the ageing.
LRCV_FALLBACK = ('U-Last Purchase Date', 'U-Last Purchase Date Old')
def last_receipt(code, r, cpc):
    """Lrcv Date, Lrcv Qty, source. 1) CPC N -> New Launch, 0. 2) GRN: the
    latest day (all that day's lines added up) with at least grn_min(r) pieces;
    if no day has that many, the latest. 3) No GRN: IT's U-Last
    Purchase Date, else U-Last Purchase Date Old (never the transfer dates),
    qty = the item's current SOH (filled in by the app, so None here).
    4) 01-01-2015, qty = SOH."""
    if cpc == 'N': return 'New Launch', 0, 'New Launch'
    days = grn_days.get(code)
    if days:
        ds = sorted(days, reverse=True)
        m = grn_min(r)
        d = next((x for x in ds if days[x] >= m), ds[0])
        return d.strftime('%d-%m-%Y'), xl_round(days[d]), 'GRN'
    for c in LRCV_FALLBACK:
        if isinstance(r.get(c), (datetime.datetime, datetime.date)): return ddmmyyyy(r.get(c)), None, c
    return '01-01-2015', None, 'Default 2015'

# OC's Lifestyle is a name, typed in mixed case ('Vogue' / 'vogue'): one spelling each (user, 14-Dec-2026). 2XL's are codes, untouched.
life = (lambda v: t(v).title()) if BIZ == 'oc' else t
TEXT = {'Vendor Code': 'Vendor Code', 'Range Name': 'Range Name', 'Catg Code': 'Category Code', 'Category': 'Category Desc',
        'Department Code': 'Department Code', 'Department Desc': 'Department Desc', 'Group Code': 'Group Code', 'Group Desc': 'Group Desc',
        'Sub Group Code': 'Subgroup Code', 'Sub Group Desc': 'Subgroup Desc', 'PUDA Code': 'PUDA Code', 'PUDA Desc': 'PUDA Desc'}

items, attrs, dropped, outcomes = [], {}, {}, collections.Counter()
cons_list = []   # consignment items the keep rule would keep but for Cons. Status = Yes (user, 01-Dec-2026)
vendor_cur = vendor_currencies(raw)
for r in raw:
    code = t(r['Item Code']); E = evals[code]; outcomes[E['action3']] += 1
    # Out-Consgn items that pass every other keep step: built like ITEMS but shipped apart (CONS_STOCK_ITEMS),
    # for the Consignment All / Out switch on All Products and Option Count. They stay dropped (and sales-only) everywhere else.
    cons_keep = E['action3'] == 'Out-Consgn' and actions(dict(r, **{'Cons. Status': ''}), E, E['cpc'])[3] == 'Keep-Fnl'
    if E['final'] != 'Keep-Fnl':
        dropped[code] = r
        if not cons_keep: continue
    lc, was, now = n(r.get('U-Landede Unit Cost (Aed)')), n(r.get('U-WAS Unit Price (Aed)')), n(r.get('U-Now Unit Price (Aed)'))
    ld, lq, lsrc = last_receipt(code, r, E['cpc'])
    it = {k: t(r.get(c)) for k, c in TEXT.items()}
    it.update({
        'Current Plan Code': E['cpc'],                       # the 2XL CPC correction (shown as "CPC")
        'L-Cost (Aed)': as_num(round(lc, 6)), 'Was (Aed)': xl_round(was, 2), 'Now (Aed)': xl_round(now, 2),
        'Disct%': round((was - now) / was, 4) if was else 0, 'MRG Factor': round(now / lc, 4) if lc else 0,
        'PO-Qty': as_num(round(n(r.get('U-Tot Pending Order Qty')), 6)),   # stock sheet's pending order qty (user, 7-Dec-2026); PO lines only where a PO No is shown
        'Item Code': code, 'Description': t(r.get('Description')), 'Item Color Name': t(r.get('Item Color Name')),
        'Lifestyle': life(r.get('Lifestyle')), 'Event': t(r.get('Event')).upper(),   # IT mixes 'Common'/'COMMON'
        'Vendor Name': t(r.get('Vendor Name')), 'Country Of Origin': t(r.get('Country Of Origin')),
        'Currency Code': t(r.get('Currency Code')), 'First FOB': as_num(round(n(r.get('First FOB')), 6)), 'Previous FOB Cost': as_num(round(n(r.get('Previous FOB Cost')), 6)),
        'Latest FOB Cost': as_num(round(n(r.get('Latest FOB Cost')), 6)),   # FOB decimals kept (user, 7-Dec-2026)
        'Lrcv Date': ld, 'Lrcv Qty': lq, 'Lrcv Src': lsrc,
    })
    if not it['Currency Code'] and it['Vendor Code'] in vendor_cur: it['Vendor Currency'] = vendor_cur[it['Vendor Code']]
    (cons_list if cons_keep else items).append(it)
    a = [t(r.get('Size Master')), t(r.get('Fabric')), t(r.get('Price Point'))]
    if any(a): attrs[code] = a

kept = {it['Item Code'] for it in items}
cons_codes = {it['Item Code'] for it in cons_list}

# ---- the stock ledger (user, 7-Dec-2026): the one place stock comes from ----
# Every raw item x every stock column of the raw sheet, its raw qty (negatives
# kept). Each location is marked in or out of the app's SOH; app.js builds
# BRANCH_BY_ITEM / SR_QTY_OMAN_BY_ITEM / NAV_STK_BY_ITEM from it, so every page
# and every answer adds up the same lines. Items carry why they are in or out.
def loc_type(c):
    if c in ('SAJWH', 'DCSHJ'): return 'Warehouse'
    if c in retail_stores: return 'Store'
    if c.endswith('-DM'): return 'Display'
    if c in ('CLRNC', 'WEBSTR') or c.startswith('CL-'): return 'Clearance / Web'
    if c == 'M-Tot Pending Order Qty': return 'Oman pending order'
    if 'DG' in c or 'DMG' in c: return 'Damaged'
    if c.startswith('M-'): return 'Oman'
    if c.startswith('WRKSH'): return 'Workshop'
    if 'RESRV' in c: return 'Reserve'
    return 'Other'
retail_stores = RETAIL
if BIZ != 'oc': ledger_locs = [c for c in hdr[hdr.index('M-MOMAN'):hdr.index('BRSHA-DM') + 1] if c and c != 'U-B1G1 No.'] + ['M-Tot Pending Order Qty']
else:   # OC's stock columns run from M-AVNML to the end, a few item fields in between
    ledger_locs = [c for c in hdr[hdr.index('M-AVNML'):] if c and c not in ('No_ of Carton Formula', 'Available Colors', 'Mtr SNO', 'Smtr Code', 'Size Master')] + ['M-Tot Pending Order Qty']
missing = SOH_IN - set(ledger_locs)
if missing: sys.exit('Stock ledger: the raw sheet has no ' + ', '.join(sorted(missing)))
ledger_items, ledger = [], []
for r in raw:
    code = t(r['Item Code']); E = evals[code]
    qs = [(i, round(n(r.get(c)), 6)) for i, c in enumerate(ledger_locs)]   # IT's own qty, decimals kept (user, 7-Dec-2026)
    qs = [(i, int(q) if q == int(q) else q) for i, q in qs]
    qs = [(i, q) for i, q in qs if q]
    status = 'Keep' if code in kept else 'Consignment' if code in cons_codes else E['action3']
    pend = round(n(r.get('U-Tot Pending Order Qty')), 6); pend = int(pend) if pend == int(pend) else pend
    if not qs and not pend and status not in ('Keep', 'Consignment'): continue
    k = len(ledger_items)
    ledger_items.append([code, status, t(r.get('Category Code')), t(r.get('Department Desc')), ' '.join(t(r.get('Description')).split()),
                         xl_round(n(r.get('U-SOH'))), xl_round(n(r.get('M-SOH'))), pend])
    for i, q in qs: ledger += [k, i, q]
# ---- CPC Corrections page (user, 8-Dec-2026): every item cpc_correction_row() changes, IT's own CPC -> the new one.
cpc_fix_rows = []
num = lambda v: int(v) if v == int(v) else v
for r in raw:
    x = cpc_correction_row(r)
    if not x: continue
    to, soh, po = x
    cpc_fix_rows.append([t(r['Item Code']), t(r.get('Category Desc')), t(r.get('Department Desc')), ' '.join(t(r.get('Description')).split()),
                         num(round(n(r.get('U-SOH')) + n(r.get('M-SOH')), 6)), num(soh), num(po), t(r.get('Current Plan Code')).upper(), to])
print('CPC corrections', dict(collections.Counter(x[7] + '->' + x[8] for x in cpc_fix_rows)))
stock_codes = kept | cons_codes   # every item built with full stock + history
# ---- sales: kept items get full history; every other item that ever sold becomes sales-only ----
sales_codes = set()
sales_attr = {}
for y in sales_years(SA):
    six, rs = sheet(SA, 'Sales ' + y)
    for r in rs:
        c = t(r[six['Item No']])
        if not c: continue
        sales_codes.add(c)
        if c not in kept and c not in dropped:   # never in the stock sheet: describe it from its sales lines
            sales_attr[c] = {'Item Code': c, 'Description': t(r[six['Description']]), 'Catg Code': t(r[six['Category Code']]),
                             'Category': t(r[six['Category Desc']]), 'Department Desc': t(r[six['Department Desc']]), 'Group Desc': t(r[six['Group Desc']]),
                             'Sub Group Desc': t(r[six['Subgroup Desc']]), 'PUDA Desc': t(r[six['PUDA Desc']]), 'Range Name': t(r[six['Range Name']]), 'Vendor Code': t(r[six['Vendor Code']]),
                             'Current Plan Code': t(r[six['Current Plan Code']]).upper(),
                             'Event': t(r[six['Event']]).upper(), 'Lifestyle': life(r[six['Lifestyle']]), 'Price Point': 'EMPTY'}
only_codes = sales_codes - kept
vend_all = {t(r['Item Code']): t(r.get('Vendor Code')) for r in raw}   # lead times use every item's receipts
R = derive(SA, stock_codes | only_codes, vend_all, RETAIL)
for it in items + cons_list:
    ys = R['years'][it['Item Code']]; it['years'] = ys
    last = None
    for y in sorted(ys):
        for m, q in enumerate(ys[y]['sales']):
            if q != 0: last = (y, m, q)
    it['Last Sold Date'] = MON[last[1]] + ' ' + last[0] if last else ''
    it['Last Sold Qty'] = last[2] if last else 0
sales_only = []
for c in sorted(only_codes):
    ys = {y: {'sales': v['sales']} for y, v in R['years'][c].items() if any(v['sales'])}
    if not ys: continue
    r = dropped.get(c)
    a = ({'Item Code': c, 'Description': t(r.get('Description')), 'Catg Code': t(r.get('Category Code')), 'Category': t(r.get('Category Desc')),
          'Department Desc': t(r.get('Department Desc')), 'Group Desc': t(r.get('Group Desc')), 'Sub Group Desc': t(r.get('Subgroup Desc')),
          'PUDA Desc': t(r.get('PUDA Desc')), 'Range Name': t(r.get('Range Name')), 'Vendor Code': t(r.get('Vendor Code')), 'Current Plan Code': evals[c]['cpc'],   # corrected, as for kept items
          'Event': t(r.get('Event')).upper(), 'Lifestyle': life(r.get('Lifestyle')), 'Price Point': t(r.get('Price Point')) or 'EMPTY'}
         if r else dict(sales_attr[c], **{'Current Plan Code': cpc_fix(sales_attr[c]['Current Plan Code'], c, 'sales sheet only')}))
    a['years'] = ys
    sales_only.append(a)
# Compare's like for like on a running month: the same month last year, to the same day.
# Only while the latest month is still running (sales not yet to its last day).
_a = datetime.date.fromisoformat(SALES_ASOF)
_m = (_a.year - 2024) * 12 + _a.month - 1
_next = datetime.date(_a.year + (_a.month == 12), _a.month % 12 + 1, 1)
LY = (_m - 12, _a.day) if _m >= 12 and (_next - _a).days > 1 else None
LY_TO = datetime.date(_a.year - 1, _a.month, min(_a.day, 28 if _a.month == 2 else _a.day)).isoformat() if LY else ''
sv, last_month, sv_ly = sales_values(SA, kept | only_codes, LY)
cons_yes = {t(r['Item Code']) for r in raw if t(r.get('Cons. Status')) == 'Yes'}
cons_items = sorted(kept & cons_yes)

# ---- write ----
os.makedirs(OUT, exist_ok=True)
w = lambda f, s: open(os.path.join(OUT, f), 'w', encoding='utf8', newline='\n').write(s)
w('data.js', '/* ============================================================\n'
  '   ITEMS -- stock from "' + STOCK_NAME + '" (raw IT stock run through the\n'
  '   Stock SetUp logic in tools/stocklogic.py: only Keep-Fnl items, plan code =\n'
  '   2XL CPC correction, Lrcv Date = U-Lrcv); sales and GRN history from\n'
  '   "' + SALES_NAME + '". Built by tools/stock_import.py.\n'
  '   Globals: ITEMS, CONS_STOCK_ITEMS, BRANCH_SOLD_BY_ITEM, STOCK_AS_OF.\n'
  '   Stock per location is in stock-ledger.js.\n'
  '   ============================================================ */\n\n'
  "const STOCK_AS_OF = '" + ASOF + "';\n\n"
  'const ITEMS = ' + dump(items) + ';\n\n'
  '/* Consignment items (stock Cons. Status = Yes) that pass every other keep step. Not in ITEMS:\n'
  '   only All Products and Option Count add them, when their Consignment switch is All. */\n'
  'const CONS_STOCK_ITEMS = ' + dump(cons_list) + ';\n\n'
  'const BRANCH_SOLD_BY_ITEM = ' + dump({c: b for c, b in R['branch_sold'].items() if c in stock_codes}) + ';\n')
w('stock-ledger.js', '/* ============================================================\n'
  '   STOCK LEDGER -- the one source of stock (user, 7-Dec-2026). From "' + STOCK_NAME + '":\n'
  '   every raw item with stock anywhere (and every kept item) x every stock column,\n'
  '   raw qty as IT gives it, negatives and decimals kept. Built by tools/stock_import.py; app.js reads stock\n'
  '   only from here (BRANCH_BY_ITEM etc. are built from it).\n'
  '   LEDGER_LOCS:  [location, type, in app SOH 1/0]\n'
  '   LEDGER_ITEMS: [item code, status, category code, department, description, U-SOH, M-SOH,\n'
  '                 U-Tot Pending Order Qty = PO Qty wherever no PO No is shown]\n'
  '                 status: Keep | Consignment (All Products / Option Count switch) | the\n'
  '                 Action-3 that dropped it (Out-Code, Out-N-0, Out-MR, Out-BU-0, Out-BDU-0, Out-WOS, Out-Consgn)\n'
  '   LEDGER:       flat [item index, location index, raw qty, ...], zero qty left out\n'
  '   ============================================================ */\n'
  'const LEDGER_LOCS = ' + dump([[c, loc_type(c), int(c in SOH_IN)] for c in ledger_locs]) + ';\n'
  'const LEDGER_ITEMS = ' + dump(ledger_items) + ';\n'
  'const LEDGER = ' + dump(ledger) + ';\n')
w('cpc-fix.js', '/* CPC CORRECTIONS (user, 8-Dec-2026), from "' + STOCK_NAME + '", built by tools/stock_import.py.\n'
  '   Every raw item but service codes; only the ones whose CPC should change:\n'
  '   N and SOH > 0 -> A; B and SOH > 0 -> U; D/H/U and SOH <= 0 -> B, or ? when PO Qty > 0.\n'
  '   SOH = the app\'s SOH (negatives counted as 0); PO = U-Tot Pending Order Qty.\n'
  '   CPC_FIX: [item code, category, department, description, Navision qty (U-SOH + M-SOH), SOH, PO Qty, CPC, corrected CPC] */\n'
  'const CPC_FIX = ' + dump(cpc_fix_rows) + ';\n')
w('item-attrs.js', '/* ============================================================\n'
  '   ITEM ATTRIBUTES -- Size Master, Fabric, Price Point per item, from the raw\n'
  '   stock of "' + STOCK_NAME + '". Shape: { itemCode: [sizeMaster, fabric, pricePoint] }.\n'
  '   Items with all three blank are left out. Merged onto ITEMS by app.js.\n'
  '   ============================================================ */\n'
  'const ITEM_ATTRS = ' + dump(attrs) + ';\n')
w('branch-monthly.js', '/* ============================================================\n'
  '   BRANCH-LEVEL MONTHLY SOLD -- from the Sales sheets of "' + SALES_NAME + '",\n'
  '   per item x branch x year as a 12-slot Jan..Dec array (same shape as an\n'
  '   item\'s years[year].sales). Covers ITEMS only. See branchMonthlySold() in app.js.\n'
  '   ============================================================ */\n'
  'const BRANCH_MONTHLY_SOLD_BY_ITEM = ' + dump({c: b for c, b in R['branch_monthly'].items() if c in stock_codes}) + ';\n')
if R['weekly']:   # only sales sheets with a Date column (OneDrive) have it
    w('sales-weekly.js', '/* ============================================================\n'
      '   REAL WEEKLY SOLD -- from each sales line\'s Date in "' + SALES_NAME + '".\n'
      '   Weeks run Mon-Sun, numbered from Mon 1 Jan 2024 = 0. Per item a flat\n'
      '   [week, qty, week, qty, ...] list, whole units, zero weeks left out.\n'
      '   WEEKLY_SOLD_BY_ITEM: all stores. BRANCH_WEEKLY_SOLD_BY_ITEM: per store.\n'
      '   Covers ITEMS only. Sales run to SALES_AS_OF. See weeklyBreakdown() in app.js.\n'
      '   ============================================================ */\n'
      'const WEEKLY_SOLD_BY_ITEM = ' + dump({c: v for c, v in R['weekly'].items() if c in stock_codes and v}) + ';\n'
      'const BRANCH_WEEKLY_SOLD_BY_ITEM = ' + dump({c: {st: v for st, v in b.items() if v} for c, b in R['branch_weekly'].items() if c in stock_codes}) + ';\n')
w('sales-only.js', '/* ============================================================\n'
  '   SALES-ONLY ITEMS -- items that sold but are not in ITEMS (dropped by the\n'
  '   Stock SetUp keep/drop logic, or not in the stock sheet at all). The keep/\n'
  '   drop rule is for stock only, so their sales still count in every sales\n'
  '   figure. Each: the attributes the filters use + years[year].sales.\n'
  '   Built by tools/stock_import.py.\n'
  '   ============================================================ */\n'
  'const SALES_ONLY_ITEMS = ' + dump(sales_only) + ';\n')
sd, ss, sr, sr_ly = dept_store_months(SA, LY)
w('sales-dept.js', '/* ============================================================\n'
  '   SALES BY DEPARTMENT x STORE x MONTH -- Sales Dashboard. From the Sales\n'
  '   sheets of "' + SALES_NAME + '", every line.\n'
  '   SALES_DEPTS: [catg code, category, dept code, department].\n'
  '   SALES_DEPT_ROWS: [dept index, store index, monthIdx, cost, rsp, net, consignment cost, consignment net];\n'
  '   monthIdx = (year - 2024) * 12 + month. cost = Tot Sales Cost (COGS),\n'
  '   rsp = Tot RSP, net = Tot NET. The consignment pair (Cons. Status = Yes, already\n'
  '   inside cost and net) is left off when zero. Built by tools/stock_import.py.\n'
  '   ============================================================ */\n'
  'const SALES_DEPTS = ' + dump(sd) + ';\nconst SALES_STORES = ' + dump(ss) + ';\nconst SALES_DEPT_ROWS = ' + dump(sr) + ';\n'
  '/* The same month last year up to the same day (SALES_LY_TO in sales-values.js), for\n'
  '   Compare\'s like for like on the running month: [dept index, store index, cost, rsp,\n'
  '   net, consignment cost, consignment net]. Empty when the latest month is complete. */\n'
  'const SALES_DEPT_LYTD = ' + dump(sr_ly) + ';\n'
  '/* Per day, UAE stores only (' + ', '.join(sorted(GP_LEAVE_OUT)) + ' left out), consignment lines left out: [net, cost].\n'
  '   Sales Summary\'s GP% = the average of each day\'s 1 - cost / net, as the sales report does. */\n'
  'const SALES_DAY_GP = ' + dump(daily_gp(SA)) + ';\n')
w('sales-values.js', '/* ============================================================\n'
  '   SALES VALUES -- from the Sales sheets of "' + SALES_NAME + '", for every\n'
  '   item that sold (ITEMS and SALES_ONLY_ITEMS). Per item, one row per\n'
  '   (month, discount band, consignment) group of sales lines:\n'
  '   [monthIdx, band, cons, qty, cost, rsp, net, disc]\n'
  '   monthIdx = (year - 2024) * 12 + month (0 = Jan 2024). band = index into\n'
  '   DASH_DISC_BANDS, from each sales line\'s own Tot Discount Amount / Tot RSP\n'
  '   (the discount it actually sold at; RSP 0 = No Price). cons = 1 when the\n'
  '   line\'s Cons. Status is Yes. cost = Tot Sales Cost (COGS), rsp = Tot RSP,\n'
  '   net = Tot NET (after discount, before VAT), disc = Tot Discount Amount.\n'
  '   SALES_LAST_MONTH: monthIdx of the latest month on file; SALES_AS_OF: the\n'
  '   date the sales run to (that month may be partial).\n'
  '   CONS_ITEMS: ITEMS whose stock Cons. Status is Yes (stock side).\n'
  '   ============================================================ */\n'
  'const SALES_LAST_MONTH = ' + str(last_month) + ';\n'
  "const SALES_AS_OF = '" + SALES_ASOF + "';\n"
  'const CONS_ITEMS = new Set(' + dump(cons_items) + ');\n'
  'const SALES_VALUES = ' + dump(sv) + ';\n'
  '/* Compare\'s like for like on the running month: the same month last year up to the\n'
  '   same day (SALES_LY_TO), per item [band, cons, qty, cost, rsp, net, disc]. Empty\n'
  '   when the latest month is complete. */\n'
  "const SALES_LY_TO = '" + LY_TO + "';\n"
  'const SALES_VALUES_LYTD = ' + dump(sv_ly) + ';\n')
if po_built:
    w('po-data.js', '/* ============================================================\n'
      '   OPEN PURCHASE ORDERS -- from the PO Data + Logistics Status sheets of\n'
      '   "' + SALES_NAME + '", worked out by tools/pologic.py (the PO Data\n'
      '   sheet\'s formulas). One row per PO line:\n'
      '   [PO No, Item Code, Description, PO Qty, Fnl ETA, Vendor Code, Department,\n'
      '    Category, CPC, PO Cost]\n'
      '   PO Cost = Tot Order Cost AED (FOB Cost LCY x PO Qty), in AED.\n'
      '   Fnl ETA = logistics\' New ETA, else the Arrival Date. CPC = the item\'s\n'
      '   corrected stock CPC (2XL CPC correction), else the PO\'s own.\n'
      '   DATA_AS_OF is the PO export date -- a PO whose Fnl ETA is before it and\n'
      '   is still listed here is late. See dashboard.js.\n'
      '   ============================================================ */\n'
      "const DATA_AS_OF = '" + PO_ASOF + "';\n" +
      ("/* When logistics last saved the PO Logistic Status file used here (UTC). */\nconst LOGISTICS_AS_OF = '" + LOG_ASOF + "';\n" if LOG_ASOF else '') +
      'const PO_LINES = ' + dump(po_lines) + ';\n'
      '/* PO Creation Date per PO (earliest if a PO has several). */\n'
      'const PO_CREATED = ' + dump(po_created) + ';\n'
      '/* Per PO: [Fnl ETD, (unused), Status, Territory, Container Size, Port Origin,\n'
      '   Port Of Discharge]. Fnl ETD = logistics\' New ETD, else Revised Ship Date,\n'
      '   else Ship Date. Status = logistics status mapped through SetUp (Under\n'
      '   Proces / Short Ship / Next Booking -> Pending; no logistics entry ->\n'
      '   Pending). Cancelled POs stay listed but are not counted as open. */\n'
      'const PO_SHIP = ' + dump(po_ship) + ';\n')
    print('PO lines', len(po_lines), 'POs', len(po_ship), 'status', dict(collections.Counter(s[2] for s in po_ship.values())), 'cancelled', len(cancelled))
lt = R['lead_times']
w('lead-times.js', '/* ============================================================\n'
  '   SUPPLIER LEAD TIMES -- from the GRN Data sheet of "' + SALES_NAME + '": for\n'
  '   every receipt 7-400 days after its order date, days from order to GRN,\n'
  '   median per vendor (vendor = each SKU\'s Vendor Code in the raw stock, all\n'
  '   items, kept or not). vendors: { VendorCode: [median days, receipts measured] }.\n'
  '   overall: median across every receipt, used when a vendor has too few\n'
  '   (under MIN_LEAD_RECEIPTS) to trust. See dashboard.js.\n'
  '   ============================================================ */\n'
  'const LEAD_TIMES = { overall: ' + str(lt['overall']) + ', MIN_LEAD_RECEIPTS: 3, vendors: ' + dump(lt['vendors']) + ' };\n')
print('lead-time vendors', len(lt['vendors']), 'overall', lt['overall'])
print('raw items', len(raw), '| kept', len(items), '| dropped', len(dropped), '| sales-only', len(sales_only),
      '| Action-3', dict(outcomes.most_common()), '| consignment kept apart', len(cons_list), '| sales last month', last_month)
print('CPC stock vs sale changes', dict(cpc_changes.most_common()))
