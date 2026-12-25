"""OneDrive import: IT's Purchase_Planning folder -> the app's js/ data files.

Downloads OC_2XL_Purchase_Sales_Stock_Analysis.xlsx and PO Logistic Status.xlsx
through the folder's "anyone with the link" share link, reshapes the 2XL sheets
into the layout stock_import.py already reads, runs it, and copies the result
into js/. OC HOME sheets are ignored.

The link lives ONLY in ../../onedrive-link.txt (next to the repo, never in git).
Downloads and caches go to ../../onedrive-cache/.

usage: python tools/onedrive_import.py [--no-download | --keep-book | --check-only [old-js-dir]] [--reread-history] [--biz oc]   (--read is internal: step 1 only)
  --keep-book    download only the logistics and CDGSP files, reuse the cached workbook (admin's one-file refresh)
  --biz oc       OC Home (user, 10-Dec-2026): the OC HOME sheets of the same workbook -> oc/js/, its own
                 work files in onedrive-cache/oc/. Never downloads the workbook or touches js/ or the
                 2XL cache: it reads the copy the last 2XL refresh downloaded.
  --no-download  reuse the files already in onedrive-cache/
  --check-only   re-run the checks on the last build (onedrive-cache/out) vs js/

Every build is checked (see check()) before it is copied into js/; a failed
check stops the refresh and leaves js/ as it was. The report is printed and
saved to onedrive-cache/check-report.txt.

Reshaping (the only differences from the old "2XL Data" workbook):
  2XL-Stock Report      -> "Raw - Stock Data" as is (same 133 columns)
  2XL AE/OM sales sheets -> "Sales YYYY": one row per sale line as before (Live = this
                           year, PREVIOUS = last year, PRIOR = the year before); the
                           line's Date adds Year Name + Month Name (Date stays,
                           for the weekly sales)
  2XL -GRN Report        -> "GRN Data" as is
  2XL -PO Data           -> "PO Data" as is
  PO Logistic Status     -> "Logistics Status": header row 4, B:E = PO No,
                           Sataus, New ETD, New ETA. No Correction column any
                           more (logistics fixes split POs before uploading).
Stops before building anything if a month is missing for UAE or Oman."""
import sys, os, json, re, shutil, pickle, zipfile, subprocess, datetime, time, collections
import urllib.request, urllib.parse, http.cookiejar
BIZ = '2xl' if '--biz' not in sys.argv else (sys.argv[sys.argv.index('--biz') + 1:] + [''])[0]
if BIZ not in ('2xl', 'oc'): sys.exit('--biz takes 2xl or oc')
os.environ['BIZ'] = BIZ   # read by stocklogic (and every step run from here) to pick the business's stores
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from derive import SALES_COLUMNS, Lines, LinesWriter
from xlsx import load_workbook   # stdlib reader, same values as openpyxl (the server's Python 3.6 has none)

TOOLS = os.path.dirname(os.path.abspath(__file__))
REPO = os.path.dirname(TOOLS)
LINK_FILE = os.environ.get('ONEDRIVE_LINK') or os.path.join(REPO, '..', 'onedrive-link.txt')
# the web folders the data goes into: on the server the live sites (set by the cron line,
# 23-Dec-2026), elsewhere this repo. 2XL data -> SITE_2XL/js, OC Home's -> SITE_OC/oc/js
SITE, OC_SITE = os.environ.get('SITE_2XL') or REPO, os.environ.get('SITE_OC') or REPO
CACHE = os.path.join(REPO, '..', 'onedrive-cache')
WEB = 'https://2xlhome3333-my.sharepoint.com/personal/it_2xlme_com'
FOLDER = '/personal/it_2xlme_com/Documents/Purchase_Planning'
BOOK, LOGI = 'OC_2XL_Purchase_Sales_Stock_Analysis.xlsx', '2XL-PO Logistic Status.xlsx'   # was PO Logistic Status.xlsx until 10-Dec-2026
OC_LOGI, OC_WORK = 'OC-PO Logistic Status.xlsx', os.path.join(CACHE, 'oc')   # OC Home's own logistics file (from 10-Dec-2026), its work folder
# Option CDGSP (user, 8-Dec-2026: the sheet lives in this folder, no more admin upload): optional, the last
# copy is kept when it isn't there. Option Count takes its rows and benchmarks from js/cdgsp.js.
CDGSP = '2XL-CDGSP.xlsx'
CDGSP_COLS = ('Catg Code', 'Category', 'Department Code', 'Department Desc', 'Group Code', 'Group Desc',
              'Sub Group Code', 'Sub Group Desc', 'PUDA Code', 'PUDA Desc', 'Benchmark Options')
# Closed years (user, 1-Dec-2026): PRIOR = the year before last, PREVIOUS = last year. Every
# January IT moves them on (PREVIOUS -> PRIOR, the old Live year -> PREVIOUS). Until the
# workbook has them, the old one-sheet "24-25" history is read instead.
SALES_SHEETS = {'2XL AE Sales PRIOR': 'UAE', '2XL AE Sales PREVIOUS': 'UAE', '2XL AE-Sales Report - Live': 'UAE',
                '2XL OM Sales PRIOR': 'Oman', '2XL OM Sales PREVIOUS': 'Oman', '2XL OM-Sales Report - Live': 'Oman'}
OLD_SALES_SHEETS = {'2XL AE Sales 24-25': 'UAE', '2XL AE-Sales Report - Live': 'UAE',
                    '2XL OM Sales 24-25': 'Oman', '2XL OM-Sales Report - Live': 'Oman'}
HISTORY_AGE = {'PRIOR': 2, 'PREVIOUS': 1}   # years before this one
SHEETS = {'stock': '2XL-Stock Report', 'grn': '2XL -GRN Report', 'po': '2XL -PO Data'}
WORK, JS = CACHE, os.path.join(SITE, 'js')   # this business's work files and the app folder its data goes to
PO_RENAME = {}
if BIZ == 'oc':
    SALES_SHEETS = {'OC HOME Sales PRIOR': 'UAE', 'OC HOME Sales PREVIOUS': 'UAE', 'OC HOME-Sales Report - Live': 'UAE'}
    OLD_SALES_SHEETS = dict(SALES_SHEETS)   # OC never had the old 24-25 layout
    SHEETS = {'stock': 'OC HOME-Stock Report', 'grn': 'OC HOME -GRN Report', 'po': 'OC HOME -PO DATA'}
    CDGSP = 'OC Home-CDGSP.xlsx'
    WORK, JS, LOGI = OC_WORK, os.path.join(OC_SITE, 'oc', 'js'), OC_LOGI
    # OC's PO sheet names the item columns differently; the build reads 2XL's names
    PO_RENAME = {'Item Category': 'Category Desc', 'Item Department Code': 'Department Code', 'Item Department': 'Department Desc', 'Item Group Code': 'Group Code',
                 'Item Group': 'Group Desc', 'Item Subgroup Code': 'Subgroup Code', 'Item Subgroup': 'Subgroup Desc', 'PUDA': 'PUDA Code'}
def sheet_named(names, want):
    """The workbook's own spelling of a sheet, ignoring case and stray spaces."""
    key = lambda s: re.sub(r'\s+', ' ', s).strip().lower()
    return next((n for n in names if key(n) == key(want)), None)
MON = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December']
DUBAI = datetime.timedelta(hours=4)
t0 = time.time()
def log(*a): print('[%3ds]' % (time.time() - t0), *a, flush=True)

# ---- download ----
def folder_files():
    """(opener, {name: file}) for the Purchase_Planning folder."""
    link = open(LINK_FILE, encoding='utf8').read().strip()
    op = urllib.request.build_opener(urllib.request.HTTPCookieProcessor(http.cookiejar.CookieJar()))
    op.open(link).read()                                   # guest session cookie
    q = "/_api/web/GetFolderByServerRelativeUrl('%s')/Files?$select=Name,UniqueId,TimeLastModified,Length" % FOLDER
    req = urllib.request.Request(WEB + urllib.parse.quote(q, safe="/_()'?$=,&"), headers={'Accept': 'application/json;odata=nometadata'})
    return op, {f['Name']: f for f in json.load(op.open(req))['value']}

def download():
    op, files = folder_files()
    mf = os.path.join(CACHE, 'meta.json')
    keep = '--keep-book' in sys.argv and os.path.exists(os.path.join(CACHE, BOOK)) and os.path.exists(mf)
    meta = json.load(open(mf)) if keep else {}   # keep: the workbook's own date stays (the data's "as of")
    if keep: log('keeping the cached workbook, from', meta.get(BOOK))
    for name in ((LOGI,) if keep else (BOOK, LOGI)):
        if name not in files: sys.exit('STOP: "%s" is not in the OneDrive folder' % name)
        f = files[name]
        log('downloading', name, round(int(f['Length']) / 1e6, 1), 'MB')
        tmp = os.path.join(CACHE, name + '.part')
        with op.open(WEB + '/_layouts/15/download.aspx?UniqueId=' + f['UniqueId']) as r, open(tmp, 'wb') as out:
            shutil.copyfileobj(r, out, 1 << 20)
        if os.path.getsize(tmp) != int(f['Length']): sys.exit('STOP: %s downloaded incomplete' % name)
        os.replace(tmp, os.path.join(CACHE, name))
        meta[name] = f['TimeLastModified']
    if CDGSP in files:
        with op.open(WEB + '/_layouts/15/download.aspx?UniqueId=' + files[CDGSP]['UniqueId']) as r, open(os.path.join(CACHE, CDGSP + '.part'), 'wb') as out:
            shutil.copyfileobj(r, out)
        os.replace(os.path.join(CACHE, CDGSP + '.part'), os.path.join(CACHE, CDGSP))
        meta[CDGSP] = files[CDGSP]['TimeLastModified']
    else: log('note: %s is not in the OneDrive folder, keeping the last copy' % CDGSP)
    json.dump(meta, open(os.path.join(CACHE, 'meta.json'), 'w'))

def download_oc():
    """OC: its logistics and Option CDGSP files, into onedrive-cache/oc/ (when they last changed: oc/meta.json).
    The workbook is the 2XL refresh's copy. A file not in the folder: the last copy is kept."""
    op, files = folder_files()
    mf = os.path.join(WORK, 'meta.json')
    meta = json.load(open(mf)) if os.path.exists(mf) else {}
    for name in (LOGI, CDGSP):
        if name not in files: log('note: %s is not in the OneDrive folder, keeping the last copy' % name); continue
        with op.open(WEB + '/_layouts/15/download.aspx?UniqueId=' + files[name]['UniqueId']) as r, open(os.path.join(WORK, name + '.part'), 'wb') as out:
            shutil.copyfileobj(r, out)
        if os.path.getsize(os.path.join(WORK, name + '.part')) != int(files[name]['Length']): sys.exit('STOP: %s downloaded incomplete' % name)
        os.replace(os.path.join(WORK, name + '.part'), os.path.join(WORK, name))
        meta[name] = files[name]['TimeLastModified']
    json.dump(meta, open(mf, 'w'))

def cdgsp_js(out):
    """onedrive-cache/2XL-CDGSP.xlsx -> out/cdgsp.js: CDGSP = [[catg code, category, dept code, dept,
    group code, group, sub group code, sub group, PUDA code, PUDA desc, benchmark or null], ...]. Header row found
    by name (within the first 30 rows); no file, or a column missing: skipped, js/cdgsp.js stays as it was."""
    src = os.path.join(WORK if BIZ == 'oc' else CACHE, CDGSP)
    if not os.path.exists(src): return log('note: no %s yet, cdgsp.js not built' % CDGSP)
    rows = list(load_workbook(src, read_only=True, data_only=True).worksheets[0].iter_rows(values_only=True))
    txt = lambda v: '' if v is None else str(v).strip()
    hi = next((i for i, r in enumerate(rows[:30]) if 'PUDA Code' in [txt(v) for v in r]), None)
    h = [txt(v) for v in rows[hi]] if hi is not None else []
    gone = [c for c in CDGSP_COLS if c not in h]
    if gone: return log('note: %s is missing column(s) %s, cdgsp.js not rebuilt' % (CDGSP, gone))
    ix = [h.index(c) for c in CDGSP_COLS]
    # a benchmark that isn't a number (the sheet writes "WOS" for Office, Wall Paper and Services) -> null: in CDGSP, no benchmark
    bench = lambda v: round(v) if isinstance(v, (int, float)) else None
    data = [[txt(r[i]) for i in ix[:-1]] + [bench(r[ix[-1]])] for r in rows[hi + 1:] if txt(r[ix[8]])]
    open(os.path.join(out, 'cdgsp.js'), 'w', encoding='utf8').write('const CDGSP = ' + json.dumps(data, ensure_ascii=False, separators=(',', ':')) + ';\n')
    log('cdgsp.js', len(data), 'PUDAs')

# ---- read ----
# Memory (the server has ~1.7 GB free): the reader hands back a new str object for
# every cell, so the same store / category / description is held millions of
# times. One shared copy per distinct value cuts the sales lines to a fraction.
_pool = {}
def shared(r): return tuple(_pool.setdefault(v, v) if type(v) is str else v for v in r)

def rows_of(ws, min_row=1):
    rows = [shared(r) for r in ws.iter_rows(min_row=min_row, values_only=True)]
    while rows and all(v is None or v == '' for v in rows[-1]): rows.pop()
    return rows

SALES_KEEP = ('Date',) + tuple(c for c in SALES_COLUMNS if c not in ('Year Name', 'Month Name'))   # the only columns the build reads

SALES_HEADER = ('Year Name', 'Month Name') + SALES_KEEP

def sales_rows(wb, name):
    """Yields the sheet's lines with Year Name + Month Name added from Date
    (Date is kept for the real weekly sales), only the SALES_KEEP columns, in
    SALES_HEADER order."""
    it = wb[name].iter_rows(values_only=True)
    h = [('' if v is None else str(v).strip()) for v in next(it)]
    gone = [c for c in SALES_KEEP if c not in h]
    if gone: sys.exit('STOP: "%s" is missing column(s) %s' % (name, gone))
    ci = [h.index(c) for c in SALES_KEEP]
    di = ci[0]
    for r in it:
        d = r[di]
        if not hasattr(d, 'year'): continue
        yield shared((str(d.year), MON[d.month - 1]) + tuple(r[i] if i < len(r) else None for i in ci))

def sheet_crc(zf, wb_xml, rels, name):
    rid = re.search(r'<sheet [^>]*name="%s"[^>]*r:id="([^"]+)"' % re.escape(name.replace('&', '&amp;')), wb_xml).group(1)
    tgt = re.search(r'Id="%s"[^>]*Target="([^"]+)"|Target="([^"]+)"[^>]*Id="%s"' % (rid, rid), rels)
    p = (tgt.group(1) or tgt.group(2)).lstrip('/')
    return zf.getinfo(p if p.startswith('xl/') else 'xl/' + p).CRC

# ---- checks: the app is the only calculation now, so every refresh proves itself ----
def js_const(path, name):
    txt = open(path, encoding='utf8').read()
    return json.loads(re.search(r'const %s = (.*?);\n' % name, txt, re.S).group(1))

def check(stock, sales, new, old):
    """Checks the files stock_import.py just built (dir `new`) before they go
    into js/. Returns (errors, notes). Errors stop the refresh:
      1. sales units per month = the raw sales sheets, in ITEMS + SALES_ONLY_ITEMS
         and in SALES_VALUES
      2. fields copied from the raw stock sheet match it item by item
      3. item codes are unique; PO-Qty = the open PO lines
    Notes compare with the previous data (dir `old`, the current js/): closed
    months' sales, item count, L-Cost moves, plan code moves, PO lines."""
    import derive as D
    from stocklogic import xl_round
    from salesval import year_sums
    err, note = [], []
    items = js_const(os.path.join(new, 'data.js'), 'ITEMS')
    only = js_const(os.path.join(new, 'sales-only.js'), 'SALES_ONLY_ITEMS')
    sv = js_const(os.path.join(new, 'sales-values.js'), 'SALES_VALUES')
    po = js_const(os.path.join(new, 'po-data.js'), 'PO_LINES')
    info = os.path.join(new, 'sales-info.js')
    if js_const(info, 'SALES_YEAR_SUMS') != year_sums(sv, js_const(info, 'SALES_SUMS_FROM')): err.append('yearly margins (sales-info.js) do not add up from sales-values.js')

    def item_month_units(its):
        c = collections.Counter()
        for it in its:
            for y, v in it['years'].items():
                for m, q in enumerate(v['sales']):
                    if q: c[(it['Item Code'], (int(y) - 2024) * 12 + m)] += q
        return c
    def month_units(its):
        c = collections.Counter()
        for (_, m), q in item_month_units(its).items(): c[m] += q
        return c
    def mlabel(i): return MON[i % 12][:3] + '-' + str(2024 + i // 12)

    # 1. sales reconcile with the raw sheets
    # per item x month: the app rounds each item-month to whole units, sales
    # values round each (month, band, cons) group, so only item-months with a
    # fractional-qty line get any slack (0.5 per such line)
    raw, frac = collections.Counter(), collections.Counter()
    for y in D.sales_years(sales):
        ix, rs = D.sheet(sales, 'Sales ' + y)
        for r in rs:
            c = D.s(r[ix['Item No']])
            if c:
                k, q = (c, (int(y) - 2024) * 12 + MON.index(D.s(r[ix['Month Name']]))), D.num(r[ix['Tot Sold Quantity']])
                raw[k] += q; frac[k] += q != int(q)
    app = item_month_units(items + only)
    val = collections.Counter()
    for c, rows in sv.items():
        for r in rows: val[(c, r[0])] += r[3]
    off = collections.Counter()
    for k in set(raw) | set(app) | set(val):
        if abs(xl_round(raw[k]) - app[k]) > 0.01 or abs(raw[k] - val[k]) > 0.5 * frac[k] + 0.01: off[k[1]] += 1
    for m in sorted(off): err.append('sales %s: %d items differ from the raw sales sheets' % (mlabel(m), off[m]))
    # weekly sales add back up to the same raw lines, item by item
    wf = os.path.join(new, 'sales-weekly.js')
    if not os.path.exists(wf): err.append('sales-weekly.js was not built')
    else:
        wsum = {c: sum(v[1::2]) for c, v in js_const(wf, 'WEEKLY_SOLD_BY_ITEM').items()}
        rt, rf = collections.Counter(), collections.Counter()
        for (c, _), q in raw.items(): rt[c] += q
        for (c, _), n in frac.items(): rf[c] += n
        kept = {it['Item Code'] for it in items}
        woff = [c for c in kept if abs(wsum.get(c, 0) - rt[c]) > 0.5 * rf[c] + 0.01]
        if woff: err.append('weekly sales differ from the raw sales sheets for %d items (e.g. %s)' % (len(woff), woff[:5]))
        else: note.append('weekly sales add up to the raw sales sheets for all %d items' % len(kept))
    # sales by store (search results) add back up to the raw lines item by item, and to the Sales Dashboard's
    # stores month by month (each group is rounded to the fils, so a little slack per group)
    sf = os.path.join(new, 'store-sales.js')
    if not os.path.exists(sf): err.append('store-sales.js was not built')
    else:
        codes, frm = js_const(sf, 'STORE_SALES_STORES'), js_const(sf, 'STORE_SALES_FROM')
        sq, sg, mine, mg = collections.Counter(), collections.Counter(), collections.defaultdict(lambda: [0.0, 0.0]), collections.Counter()
        for c, v in js_const(sf, 'STORE_SALES').items():
            for i in range(0, len(v), 5):
                st, m = codes[v[i] if v[i] >= 0 else -1 - v[i]], v[i + 1]
                sq[(c, m)] += v[i + 2]; sg[(c, m)] += 1; a = mine[(st, m)]; a[0] += v[i + 3]; a[1] += v[i + 4]; mg[(st, m)] += 1
        uoff = [k for k in set(sq) | {k for k in raw if k[1] >= frm} if abs(raw[k] - sq[k]) > (0.5 * sg[k] if frac[k] else 0.01)]
        dpt = os.path.join(new, 'sales-dept.js')
        dst, theirs, tg = js_const(dpt, 'SALES_STORES'), collections.defaultdict(lambda: [0.0, 0.0]), collections.Counter()
        for r in js_const(dpt, 'SALES_DEPT_ROWS'):
            if r[2] >= frm: a = theirs[(dst[r[1]], r[2])]; a[0] += r[3]; a[1] += r[5]; tg[(dst[r[1]], r[2])] += 1
        voff = ['%s %s' % (k[0], mlabel(k[1])) for k in set(mine) | set(theirs) if any(abs(mine[k][i] - theirs[k][i]) > 0.005 * (mg[k] + tg[k]) + 0.01 for i in (0, 1))]
        if uoff: err.append('sales by store: units differ from the raw sales sheets for %d item-months (e.g. %s)' % (len(uoff), sorted(uoff)[:5]))
        if voff: err.append('sales by store: cost or net differ from the Sales Dashboard\'s stores for %d store-months (e.g. %s)' % (len(voff), sorted(voff)[:5]))
        if not uoff and not voff: note.append('sales by store add up to the raw sales sheets item by item and to the Sales Dashboard\'s %d stores month by month, from %s' % (len(codes), mlabel(frm)))
        del sq, sg, mine
    months = sorted({m for _, m in raw})
    if not off: note.append('sales units reconcile item by item for %d months (%s .. %s), %d units, %d fractional-qty lines rounded'
                % (len(months), mlabel(months[0]), mlabel(months[-1]), round(sum(raw.values())), sum(frac.values())))

    # 2. copied fields match the raw stock sheet
    ix, rs = D.sheet(stock, 'Raw - Stock Data')
    byc = {D.s(r[ix['Item Code']]): r for r in rs}
    copied = {'Vendor Code': ('Vendor Code', D.s), 'Description': ('Description', D.s),
              'L-Cost (Aed)': ('U-Landede Unit Cost (Aed)', lambda v: round(D.num(v), 6)),   # decimals kept (user, 7-Dec-2026)
              'Was (Aed)': ('U-WAS Unit Price (Aed)', lambda v: xl_round(D.num(v), 2)),
              'Now (Aed)': ('U-Now Unit Price (Aed)', lambda v: xl_round(D.num(v), 2)),
              'Latest FOB Cost': ('Latest FOB Cost', lambda v: round(D.num(v), 6)),
              'PO-Qty': ('U-Tot Pending Order Qty', lambda v: round(D.num(v), 6))}   # PO Qty = the stock sheet's pending order qty (user, 7-Dec-2026)
    bad = collections.Counter()
    for it in items:
        r = byc.get(it['Item Code'])
        if r is None: bad['not in raw stock'] += 1; continue
        for f, (c, conv) in copied.items():
            if conv(r[ix[c]]) != it[f]: bad[f] += 1
    for f, k in bad.items(): err.append('%s: %d items differ from the raw stock sheet' % (f, k))
    if not bad: note.append('copied fields match the raw stock for %d items (%s)' % (len(items), ', '.join(copied)))

    # 3. invariants
    codes = [it['Item Code'] for it in items]
    if len(codes) != len(set(codes)): err.append('%d duplicate item codes in ITEMS' % (len(codes) - len(set(codes))))
    both = set(codes) & {it['Item Code'] for it in only}
    if both: err.append('%d items are in both ITEMS and SALES_ONLY_ITEMS' % len(both))
    # PO-Qty no longer has to equal the PO lines (the stock sheet gives it); the gap is reported, not an error
    poq = collections.Counter()
    for l in po: poq[l[1]] += l[3]
    off = [it['Item Code'] for it in items if abs(poq.get(it['Item Code'], 0) - (it['PO-Qty'] or 0)) > 0.5]
    note.append('PO Qty (stock sheet) %s vs open PO lines %s, %d items differ' % (round(sum(it['PO-Qty'] or 0 for it in items)), round(sum(poq.values())), len(off)))

    # run-to-run vs the previous data
    if os.path.exists(os.path.join(old, 'data.js')):
        o_items = js_const(os.path.join(old, 'data.js'), 'ITEMS')
        o_app = month_units(o_items + js_const(os.path.join(old, 'sales-only.js'), 'SALES_ONLY_ITEMS'))
        o_last = js_const(os.path.join(old, 'sales-info.js'), 'SALES_LAST_MONTH')
        n_app = month_units(items + only)
        moved = ['%s %g -> %g' % (mlabel(m), o_app[m], n_app[m]) for m in sorted(o_app) if m < o_last and abs(o_app[m] - n_app[m]) > 0.5]
        note.append('closed months changed since last refresh: ' + (', '.join(moved) if moved else 'none'))
        note.append('items %d -> %d (%+.1f%%)' % (len(o_items), len(items), 100.0 * (len(items) - len(o_items)) / max(len(o_items), 1)))
        ob = {it['Item Code']: it for it in o_items}
        big = [c for c, it in ((it['Item Code'], it) for it in items) if c in ob and ob[c]['L-Cost (Aed)'] and it['L-Cost (Aed)']
               and abs(it['L-Cost (Aed)'] / ob[c]['L-Cost (Aed)'] - 1) > 0.5]
        note.append('L-Cost moved over 50%%: %d items%s' % (len(big), ' (e.g. %s)' % big[:5] if big else ''))
        cpc = collections.Counter('%s->%s' % (ob[it['Item Code']]['Current Plan Code'], it['Current Plan Code']) for it in items
                                  if it['Item Code'] in ob and ob[it['Item Code']]['Current Plan Code'] != it['Current Plan Code'])
        note.append('plan code moves: %s' % (dict(cpc.most_common()) or 'none'))
        note.append('new items %d, gone %d' % (len(set(codes) - set(ob)), len(set(ob) - set(codes))))
        note.append('PO lines %d -> %d' % (len(js_const(os.path.join(old, 'po-data.js'), 'PO_LINES')), len(po)))
    return err, note

def main():
    os.makedirs(WORK, exist_ok=True)
    if '--check-only' in sys.argv:            # re-check the last build in onedrive-cache/out against js/
        stock, sales = (pickle.load(open(os.path.join(WORK, f), 'rb')) for f in ('stock.pkl', 'sales.pkl'))
        err, note = check(stock, sales, os.path.join(WORK, 'out'), sys.argv[sys.argv.index('--check-only') + 1] if len(sys.argv) > sys.argv.index('--check-only') + 1 and not sys.argv[sys.argv.index('--check-only') + 1].startswith('--') else JS)
        print('\n'.join(['CHECK ' + n for n in note] + ['ERROR ' + e for e in err])); return
    if '--read' in sys.argv: return read()
    if BIZ == 'oc':
        if '--no-download' not in sys.argv: download_oc()
    elif '--no-download' not in sys.argv: download()
    # three steps, one after the other, so their memory never adds up:
    # read the workbook (own process) -> stock_import.py (own process) -> checks
    rc = subprocess.run([sys.executable, os.path.abspath(__file__), '--read', '--biz', BIZ] + [a for a in sys.argv if a in ('--reread-history', '--reread-24-25')]).returncode
    if rc: sys.exit(rc)
    b = json.load(open(os.path.join(WORK, 'build-info.json')))
    sp, ap, out = os.path.join(WORK, 'stock.pkl'), os.path.join(WORK, 'sales.pkl'), os.path.join(WORK, 'out')
    subprocess.run([sys.executable, os.path.join(TOOLS, 'stock_import.py'), sp, 'Raw - Stock Data', ap, JS, out,
                    b['asof'], b['src'], b['src'], b['sales_asof'], b['asof'], b.get('logistics', '')], check=True)
    cdgsp_js(out)
    stock, sales = pickle.load(open(sp, 'rb')), pickle.load(open(ap, 'rb'))
    err, note = check(stock, sales, out, JS)
    report = '\n'.join(['CHECK ' + n for n in note] + ['ERROR ' + e for e in err])
    open(os.path.join(WORK, 'check-report.txt'), 'w', encoding='utf8').write(report + '\n')
    print(report, flush=True)
    rel = JS.replace(os.sep, '/') + '/'
    if err: sys.exit('STOP: %d check(s) failed, %s was NOT updated (report in %s)' % (len(err), rel, os.path.relpath(os.path.join(WORK, 'check-report.txt'), os.path.join(REPO, '..')).replace(os.sep, '/')))
    os.makedirs(JS, exist_ok=True)
    for f in os.listdir(out): shutil.copy(os.path.join(out, f), os.path.join(JS, f))
    log('done -> ' + rel, sorted(os.listdir(out)))

def read():
    """The workbook -> onedrive-cache/stock.pkl, sales.pkl, build-info.json."""
    meta = json.load(open(os.path.join(CACHE, 'meta.json')))
    book = os.path.join(CACHE, BOOK)
    modified = datetime.datetime.strptime(meta[BOOK], '%Y-%m-%dT%H:%M:%SZ') + DUBAI
    asof = modified.strftime('%Y-%m-%d')

    zf = zipfile.ZipFile(book)
    wb_xml, rels = zf.read('xl/workbook.xml').decode(), zf.read('xl/_rels/workbook.xml.rels').decode()
    wb = load_workbook(book, read_only=True, data_only=True)
    plan = SALES_SHEETS if all(sheet_named(wb.sheetnames, s) for s in SALES_SHEETS) or not all(sheet_named(wb.sheetnames, s) for s in OLD_SALES_SHEETS) else OLD_SALES_SHEETS
    if plan is OLD_SALES_SHEETS: log('no PREVIOUS / PRIOR sales sheets yet: reading the old 24-25 ones')
    need = list(SHEETS.values()) + list(plan)
    gone = [s for s in need if not sheet_named(wb.sheetnames, s)]
    if gone: sys.exit('STOP: sheet(s) missing from the OneDrive workbook: %s' % gone)
    new_layout = plan is SALES_SHEETS
    plan = {sheet_named(wb.sheetnames, s): c for s, c in plan.items()}

    stock = {'Raw - Stock Data': rows_of(wb[SHEETS['stock']])}
    log('stock rows', len(stock['Raw - Stock Data']) - 1)

    # sales lines go straight to disk, one file per year (derive.Lines), in sheet
    # order. The closed years don't change (the user, 24-Nov-26: IT won't change them),
    # so each history sheet is read once and kept in onedrive-cache/lines/; later runs
    # use that copy even when Excel re-saved the sheet (its CRC changes with any save).
    # A PRIOR / PREVIOUS copy is only used while it holds the year its name stands for,
    # so January's move-along reads the sheets again by itself. --reread-history (old
    # name --reread-24-25) reads them again anyway, if IT ever corrects a closed year.
    today = datetime.date.today()
    reread = '--reread-history' in sys.argv or '--reread-24-25' in sys.argv
    ld = os.path.join(WORK, 'lines'); os.makedirs(ld, exist_ok=True)
    hist = os.path.join(ld, 'history.json')
    cached = json.load(open(hist)) if os.path.exists(hist) else {}
    years, months, last_day = {}, collections.defaultdict(set), None
    for name, country in plan.items():
        crc, keep = sheet_crc(zf, wb_xml, rels, name), os.path.join(ld, re.sub(r'\W+', '_', name) + '.lines')
        age = next((a for k, a in HISTORY_AGE.items() if name.strip().upper().endswith(k)), None)
        history = age is not None or '24-25' in name
        want = [today.year - age] if age else None   # the year this sheet should hold
        c = cached.get(name)
        fresh = c is not None and os.path.exists(keep) and (want is None or isinstance(c, dict) and c.get('years') == want)
        if history and fresh and not reread:
            rows, store = iter(Lines(keep, SALES_HEADER, 0, 1)), None
            log(name, 'from cache' + ('' if (c.get('crc') if isinstance(c, dict) else c) == crc else ' (sheet re-saved in Excel, contents assumed unchanged)'))
        else: rows, store = sales_rows(wb, name), (LinesWriter(keep + '.part', SALES_HEADER) if history else None)
        n, live, seen = 0, 'Live' in name, set()
        for r in rows:
            if r[0] not in years: years[r[0]] = LinesWriter(os.path.join(ld, 'sales-%s.lines' % r[0]), SALES_HEADER)
            years[r[0]].add(r); months[country].add((int(r[0]), MON.index(r[1]))); n += 1
            if store: store.add(r); seen.add(int(r[0]))
            # the day the sales run to: latest Date on the Live sheets (r[2] is Date, see SALES_HEADER)
            if live and (last_day is None or r[2] > last_day): last_day = r[2]
        if store:
            store.close(); os.replace(keep + '.part', keep)
            cached[name] = {'crc': crc, 'years': sorted(seen)}; json.dump(cached, open(hist, 'w'))
            if want and sorted(seen) != want: log('NOTE %s holds %s, expected %s: read again next time' % (name, sorted(seen), want[0]))
        log(name, n, 'lines')
    # every month from January two years back (2024 while it's 2026) to the latest one, for both
    # countries. The latest month is the one still running, so one country may not have it yet
    # (1-Dec-2026: UAE had 1 Dec sales, Oman none yet); it shows 0 there until that country's
    # first sale of the month comes in.
    last = max(max(m) for m in months.values())
    first = today.year - 2 if new_layout else 2024
    running = last == (today.year, today.month - 1)   # only the calendar month we're in gets this pass
    problems = []
    for country, have in months.items():
        need = [(y, m) for y in range(first, last[0] + 1) for m in range(12) if (y, m) < last or (y, m) == last and not running]
        miss = [MON[m][:3] + '-' + str(y) for y, m in need if (y, m) not in have]
        if running and last not in have: log('%s has no sales for %s-%d yet (the running month): counted as 0' % (country, MON[last[1]][:3], last[0]))
        if miss: problems.append('%s sales missing for %s' % (country, ', '.join(miss)))
    if problems: sys.exit('STOP: nothing was built.\n  ' + '\n  '.join(problems))
    if last_day is None: sys.exit('STOP: nothing was built.\n  The Live sales sheets have no sales yet.')
    sales_asof = last_day.strftime('%Y-%m-%d')   # found while reading the Live sheets above (a second pass over them cost ~5 min)

    sales = {'Sales ' + y: years[y].close() for y in sorted(years)}
    sales['GRN Data'] = rows_of(wb[SHEETS['grn']])
    sales['PO Data'] = rows_of(wb[SHEETS['po']])
    if PO_RENAME: sales['PO Data'][0] = tuple(PO_RENAME.get(v, v) for v in sales['PO Data'][0])
    if BIZ == 'oc':
        mf = os.path.join(WORK, 'meta.json')
        meta = dict(meta, **(json.load(open(mf)) if os.path.exists(mf) else {}))   # when OC's logistics file last changed
    if BIZ == 'oc' and not os.path.exists(os.path.join(WORK, LOGI)):   # no OC logistics yet: every OC PO is Pending on IT's own dates
        pickle.dump(stock, open(os.path.join(WORK, 'stock.pkl'), 'wb')); pickle.dump(sales, open(os.path.join(WORK, 'sales.pkl'), 'wb'))
        json.dump({'asof': asof, 'sales_asof': sales_asof, 'src': 'OneDrive ' + BOOK + ' OC HOME sheets (' + modified.strftime('%d-%b-%y %H:%M') + ')', 'logistics': ''},
                  open(os.path.join(WORK, 'build-info.json'), 'w'))
        return log('no %s: every OC PO is Pending | sales to' % LOGI, sales_asof)
    lg = rows_of(load_workbook(os.path.join(WORK, LOGI), read_only=True, data_only=True).active)
    h = [re.sub(r'-FNL$', '', '' if v is None else str(v).strip()) for v in lg[3]]   # 24-Nov-26 logistics renamed them "PO No-FNL" etc., same columns
    if h[1:5] != ['PO No', 'Sataus', 'New ETD', 'New ETA']: sys.exit('STOP: ' + LOGI + ' row 4 should read PO No, Sataus, New ETD, New ETA in B:E, found %s' % h[1:5])
    # old layout for pologic.logistics: header in row 2, A:D, Correction (H) blank
    sales['Logistics Status'] = [(), ('PO No', 'Sataus', 'New ETD', 'New ETA', None, None, None, 'Correction')] + [tuple(r[1:5]) for r in lg[4:] if r[1]]
    log('sales years', {k: len(v) - 1 for k, v in sales.items()}, '| sales to', sales_asof, '| file', modified.strftime('%d-%b-%y %H:%M'))

    sp, ap = os.path.join(WORK, 'stock.pkl'), os.path.join(WORK, 'sales.pkl')
    pickle.dump(stock, open(sp, 'wb')); pickle.dump(sales, open(ap, 'wb'))
    json.dump({'asof': asof, 'sales_asof': sales_asof, 'src': 'OneDrive ' + BOOK + (' OC HOME sheets' if BIZ == 'oc' else '') + ' (' + modified.strftime('%d-%b-%y %H:%M') + ')',
               'logistics': meta.get(LOGI, '')},   # when logistics last saved their file (UTC), shown in the admin console
              open(os.path.join(WORK, 'build-info.json'), 'w'))

if __name__ == '__main__': main()
