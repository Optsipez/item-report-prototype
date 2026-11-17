"""OneDrive import: IT's Purchase_Planning folder -> the app's js/ data files.

Downloads OC_2XL_Purchase_Sales_Stock_Analysis.xlsx and PO Logistic Status.xlsx
through the folder's "anyone with the link" share link, reshapes the 2XL sheets
into the layout stock_import.py already reads, runs it, and copies the result
into js/. OC HOME sheets are ignored.

The link lives ONLY in ../../onedrive-link.txt (next to the repo, never in git).
Downloads and caches go to ../../onedrive-cache/.

usage: python tools/onedrive_import.py [--no-download]
  --no-download  reuse the files already in onedrive-cache/

Reshaping (the only differences from the old "2XL Data" workbook):
  2XL-Stock Report      -> "Raw - Stock Data" as is (same 133 columns)
  2XL AE/OM sales sheets -> "Sales YYYY": one row per sale line as before; the
                           line's Date becomes Year Name + Month Name
  2XL -GRN Report        -> "GRN Data" as is
  2XL -PO Data           -> "PO Data" as is
  PO Logistic Status     -> "Logistics Status": header row 4, B:E = PO No,
                           Sataus, New ETD, New ETA. No Correction column any
                           more (logistics fixes split POs before uploading).
Stops before building anything if a month is missing for UAE or Oman."""
import sys, os, json, re, shutil, pickle, zipfile, subprocess, datetime, time, collections
import urllib.request, urllib.parse, http.cookiejar
import openpyxl

TOOLS = os.path.dirname(os.path.abspath(__file__))
REPO = os.path.dirname(TOOLS)
LINK_FILE = os.path.join(REPO, '..', 'onedrive-link.txt')
CACHE = os.path.join(REPO, '..', 'onedrive-cache')
WEB = 'https://2xlhome3333-my.sharepoint.com/personal/it_2xlme_com'
FOLDER = '/personal/it_2xlme_com/Documents/Purchase_Planning'
BOOK, LOGI = 'OC_2XL_Purchase_Sales_Stock_Analysis.xlsx', 'PO Logistic Status.xlsx'
SALES_SHEETS = {'2XL AE Sales 24-25': 'UAE', '2XL AE-Sales Report - Live': 'UAE',
                '2XL OM Sales 24-25': 'Oman', '2XL OM-Sales Report - Live': 'Oman'}
MON = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December']
DUBAI = datetime.timedelta(hours=4)
t0 = time.time()
def log(*a): print('[%3ds]' % (time.time() - t0), *a, flush=True)

# ---- download ----
def download():
    link = open(LINK_FILE, encoding='utf8').read().strip()
    op = urllib.request.build_opener(urllib.request.HTTPCookieProcessor(http.cookiejar.CookieJar()))
    op.open(link).read()                                   # guest session cookie
    q = "/_api/web/GetFolderByServerRelativeUrl('%s')/Files?$select=Name,UniqueId,TimeLastModified,Length" % FOLDER
    req = urllib.request.Request(WEB + urllib.parse.quote(q, safe="/_()'?$=,&"), headers={'Accept': 'application/json;odata=nometadata'})
    files = {f['Name']: f for f in json.load(op.open(req))['value']}
    meta = {}
    for name in (BOOK, LOGI):
        if name not in files: sys.exit('STOP: "%s" is not in the OneDrive folder' % name)
        f = files[name]
        log('downloading', name, round(int(f['Length']) / 1e6, 1), 'MB')
        tmp = os.path.join(CACHE, name + '.part')
        with op.open(WEB + '/_layouts/15/download.aspx?UniqueId=' + f['UniqueId']) as r, open(tmp, 'wb') as out:
            shutil.copyfileobj(r, out, 1 << 20)
        if os.path.getsize(tmp) != int(f['Length']): sys.exit('STOP: %s downloaded incomplete' % name)
        os.replace(tmp, os.path.join(CACHE, name))
        meta[name] = f['TimeLastModified']
    json.dump(meta, open(os.path.join(CACHE, 'meta.json'), 'w'))

# ---- read ----
def rows_of(ws, min_row=1):
    rows = list(ws.iter_rows(min_row=min_row, values_only=True))
    while rows and all(v is None or v == '' for v in rows[-1]): rows.pop()
    return rows

def sales_rows(wb, name):
    """Rows with Date -> Year Name + Month Name (header first). The 24-25 sheets
    don't change between refreshes, so their result is cached by the sheet's
    CRC inside the .xlsx."""
    it = wb[name].iter_rows(values_only=True)
    h = [('' if v is None else str(v).strip()) for v in next(it)]
    while h and not h[-1]: h.pop()                         # blank columns on the end (OM Live has 3)
    di = h.index('Date')
    keep = [i for i, x in enumerate(h) if i != di]
    out = [('Year Name', 'Month Name') + tuple(h[i] for i in keep)]
    for r in it:
        d = r[di]
        if not hasattr(d, 'year'): continue
        out.append((str(d.year), MON[d.month - 1]) + tuple(r[i] for i in keep))
    return out

def sheet_crc(zf, wb_xml, rels, name):
    rid = re.search(r'<sheet [^>]*name="%s"[^>]*r:id="([^"]+)"' % re.escape(name.replace('&', '&amp;')), wb_xml).group(1)
    tgt = re.search(r'Id="%s"[^>]*Target="([^"]+)"|Target="([^"]+)"[^>]*Id="%s"' % (rid, rid), rels)
    p = (tgt.group(1) or tgt.group(2)).lstrip('/')
    return zf.getinfo(p if p.startswith('xl/') else 'xl/' + p).CRC

def main():
    os.makedirs(CACHE, exist_ok=True)
    if '--no-download' not in sys.argv: download()
    meta = json.load(open(os.path.join(CACHE, 'meta.json')))
    book = os.path.join(CACHE, BOOK)
    modified = datetime.datetime.strptime(meta[BOOK], '%Y-%m-%dT%H:%M:%SZ') + DUBAI
    asof = modified.strftime('%Y-%m-%d')

    zf = zipfile.ZipFile(book)
    wb_xml, rels = zf.read('xl/workbook.xml').decode(), zf.read('xl/_rels/workbook.xml.rels').decode()
    wb = openpyxl.load_workbook(book, read_only=True, data_only=True)
    need = ['2XL-Stock Report', '2XL -GRN Report', '2XL -PO Data'] + list(SALES_SHEETS)
    gone = [s for s in need if s not in wb.sheetnames]
    if gone: sys.exit('STOP: sheet(s) missing from the OneDrive workbook: %s' % gone)

    stock = {'Raw - Stock Data': rows_of(wb['2XL-Stock Report'])}
    log('stock rows', len(stock['Raw - Stock Data']) - 1)

    hist = os.path.join(CACHE, 'sales-history.pkl')
    cached = pickle.load(open(hist, 'rb')) if os.path.exists(hist) else {}
    by_year, months, last_day = collections.defaultdict(list), collections.defaultdict(set), None
    header = None
    for name, country in SALES_SHEETS.items():
        crc = sheet_crc(zf, wb_xml, rels, name)
        if name in cached and cached[name][0] == crc: rows = cached[name][1]; log(name, 'unchanged, from cache')
        else:
            rows = sales_rows(wb, name); log(name, len(rows) - 1, 'lines')
            if '24-25' in name: cached[name] = (crc, rows); pickle.dump(cached, open(hist, 'wb'))
        if header is None: header = rows[0]
        elif rows[0] != header: sys.exit('STOP: "%s" has different columns from the other sales sheets' % name)
        di = rows[0].index('Month Name')
        for r in rows[1:]:
            by_year[r[0]].append(r); months[country].add((int(r[0]), MON.index(r[di])))
    # every month from Jan 2024 to the latest one, for both countries
    last = max(max(m) for m in months.values())
    problems = []
    for country, have in months.items():
        miss = [MON[m][:3] + '-' + str(y) for y in range(2024, last[0] + 1) for m in range(12) if (y, m) <= last and (y, m) not in have]
        if miss: problems.append('%s sales missing for %s' % (country, ', '.join(miss)))
    if problems: sys.exit('STOP: nothing was built.\n  ' + '\n  '.join(problems))
    # the day the sales run to
    di = None
    for name in SALES_SHEETS:
        if 'Live' in name:
            for r in wb[name].iter_rows(min_row=2, max_col=1, values_only=True):
                if hasattr(r[0], 'year') and (last_day is None or r[0] > last_day): last_day = r[0]
    sales_asof = last_day.strftime('%Y-%m-%d')

    sales = {'Sales ' + y: [header] + by_year[y] for y in sorted(by_year)}
    sales['GRN Data'] = rows_of(wb['2XL -GRN Report'])
    sales['PO Data'] = rows_of(wb['2XL -PO Data'])
    lg = rows_of(openpyxl.load_workbook(os.path.join(CACHE, LOGI), read_only=True, data_only=True).active)
    h = [('' if v is None else str(v).strip()) for v in lg[3]]
    if h[1:5] != ['PO No', 'Sataus', 'New ETD', 'New ETA']: sys.exit('STOP: PO Logistic Status row 4 should read PO No, Sataus, New ETD, New ETA in B:E, found %s' % h[1:5])
    # old layout for pologic.logistics: header in row 2, A:D, Correction (H) blank
    sales['Logistics Status'] = [(), ('PO No', 'Sataus', 'New ETD', 'New ETA', None, None, None, 'Correction')] + [tuple(r[1:5]) for r in lg[4:] if r[1]]
    log('sales years', {k: len(v) - 1 for k, v in sales.items()}, '| sales to', sales_asof, '| file', modified.strftime('%d-%b-%y %H:%M'))

    sp, ap = os.path.join(CACHE, 'stock.pkl'), os.path.join(CACHE, 'sales.pkl')
    pickle.dump(stock, open(sp, 'wb')); pickle.dump(sales, open(ap, 'wb'))
    out = os.path.join(CACHE, 'out')
    src = 'OneDrive ' + BOOK + ' (' + modified.strftime('%d-%b-%y %H:%M') + ')'
    subprocess.run([sys.executable, os.path.join(TOOLS, 'stock_import.py'), sp, 'Raw - Stock Data', ap, os.path.join(REPO, 'js'), out,
                    asof, src, src, sales_asof, asof], check=True)
    for f in os.listdir(out): shutil.copy(os.path.join(out, f), os.path.join(REPO, 'js', f))
    log('done -> js/', sorted(os.listdir(out)))

if __name__ == '__main__': main()
