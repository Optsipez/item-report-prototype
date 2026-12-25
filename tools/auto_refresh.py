"""Scheduled refresh, on the server since 23-Dec-2026 (cron, every 15 min, all
day; until then Task Scheduler on a PC, which published through git). It does a
refresh in the windows 07:30-09:00 and 13:00-14:00 UAE time (WINDOWS below; the
cron line sets TZ=Asia/Dubai), and outside them only when the admin pressed
"Refresh now" (admin console > Refresh data: a request file written by
access.php), then always imports. Each run:

1. asks SharePoint when the data workbook and PO Logistic Status were last
   saved; if either is newer than the last import (onedrive-cache/meta.json),
   tells the app a refresh is running and runs onedrive_import.py (download,
   build, checks; a failed check leaves the site's js/ alone, and the same file
   is not retried because meta.json already has it). The import writes straight
   into the live site (SITE_2XL/js, see onedrive_import.py).
   then the same for OC Home (onedrive_import.py --biz oc -> SITE_OC/oc/js), whose
   failure is logged and never stops the 2XL refresh
2. runs images_import.py (only new or changed pictures), then the same with
   --biz oc for OC_Pics
3. if any data file changed: stamps a new ?v= on the data scripts in both
   sites' index.html (so Ctrl+R can't use a cached copy), adds the Data Changes
   entry, and tells the app the refresh is done.

The data files are not in git any more (GitHub holds code only, user 23-Dec-2026),
so a code deploy never puts old data back.

The app learns about it from refresh-status.json in both web folders:
{"state": "running"|"idle", "since": ..., "done": <id of the last refresh that
went live>}; see checkRefreshStatus() in auth.js.

Everything is logged to onedrive-cache/auto-refresh.log. Runs nothing while
another run is still going."""
import sys, os, re, json, time, hashlib, subprocess, datetime, traceback
import onedrive_import as O
import refresh_log as L

LOG = os.path.join(O.CACHE, 'auto-refresh.log')
LOCK = os.path.join(O.CACHE, 'auto-refresh.lock')
STATUS = os.path.join(O.CACHE, 'refresh-status.json')   # copy of what the sites have
WINDOWS = ((7 * 60 + 30, 9 * 60), (13 * 60, 14 * 60))   # minutes of the day, both ends included
APPDATA = os.path.expanduser('~/2xlpurchase-data')
REQUEST = os.path.join(APPDATA, 'refresh-request.json')  # written by access.php
BEAT = os.path.join(APPDATA, 'refresh-pc.json')          # "last checked in", read by the admin console (old name kept)
DATA_JS = ('data', 'stock-ledger', 'cpc-fix', 'cdgsp', 'branch-monthly', 'sales-weekly', 'po-data', 'lead-times', 'sales-info', 'sales-values', 'sales-dept', 'sales-only', 'item-attrs', 'img-index', 'store-sales')
JS, OC_JS = os.path.join(O.SITE, 'js'), os.path.join(O.OC_SITE, 'oc', 'js')
PY = sys.executable

def log(*a):
    with open(LOG, 'a', encoding='utf8') as f: print(datetime.datetime.now().strftime('%Y-%m-%d %H:%M'), *a, file=f)

def run(*cmd):
    r = subprocess.run(cmd, cwd=O.REPO, stdout=subprocess.PIPE, stderr=subprocess.PIPE, encoding='utf8', errors='replace')
    with open(LOG, 'a', encoding='utf8') as f: f.write(r.stdout[-4000:] + r.stderr[-4000:])
    return r

def put_json(path, obj):   # whole or not at all: the app may read it at any moment
    with open(path + '.part', 'w', encoding='utf8') as f: json.dump(obj, f)
    os.replace(path + '.part', path)

def snap(d):   # {file: md5} of a data folder, to see what a run changed
    return {f: hashlib.md5(open(os.path.join(d, f), 'rb').read()).hexdigest() for f in os.listdir(d) if f.endswith('.js')} if os.path.isdir(d) else {}

def text(p):
    try: return open(p, encoding='utf8').read()
    except OSError: return ''

# The admin's Refresh Data page reads this too (26-Nov-2026): stage = how far a running
# refresh is (STAGES), and history = the last 30 runs, each { at, ok, how, msg, took }.
STAGES = ['Checking SharePoint', 'Importing the data (download, read, build, checks)', 'Pictures', 'Publishing', 'Live on the site']
RUN = {'start': None, 'how': 'scheduled'}
def utcnow(): return datetime.datetime.now(datetime.timezone.utc).isoformat()
def set_status(state, done=None, stage=None, result=None):
    s = json.load(open(STATUS)) if os.path.exists(STATUS) else {}
    s.update(state=state, since=utcnow())
    if done: s['done'] = done
    s['stage'] = stage   # index into STAGES while running, else None
    s['stages'] = STAGES
    s['pc'] = utcnow()   # the refresh was here just now (key name kept for the admin console)
    if result is not None:
        took = round((time.time() - RUN['start']) / 60, 1) if RUN['start'] else None
        s['history'] = [dict(at=utcnow(), how=RUN['how'], took=took, **result)] + s.get('history', [])[:29]
        s['last'] = s['history'][0]
    for site in {O.SITE, O.OC_SITE}: put_json(os.path.join(site, 'refresh-status.json'), s)
    put_json(STATUS, s)

def stamp_index(v):
    for p in {os.path.join(O.SITE, 'index.html'), os.path.join(O.OC_SITE, 'index.html')}:
        txt = re.sub(r'(js/(?:%s)\.js)(?:\?v=\w+)?' % '|'.join(map(re.escape, DATA_JS)), r'\1?v=' + v, text(p))
        with open(p + '.part', 'w', encoding='utf8', newline='') as f: f.write(txt)
        os.replace(p + '.part', p)

def in_window():
    t = datetime.datetime.now(); m = t.hour * 60 + t.minute
    return any(a <= m <= b for a, b in WINDOWS)

# Refresh one file (admin console, 15-Dec-2026): what each choice runs. 'all' is the old Refresh now.
ONE = {'all': 'everything', 'book': 'the IT workbook (2XL and OC)', '2xl-logi': '2XL-PO Logistic Status', '2xl-cdgsp': '2XL-CDGSP',
       'oc-logi': 'OC-PO Logistic Status', 'oc-cdgsp': 'OC Home-CDGSP', '2xl-pics': '2XL pictures', 'oc-pics': 'OC pictures'}

def admin_request():
    """(time, what) the admin asked for a refresh, or (None, None). Taken off as it's read."""
    put_json(BEAT, {'at': utcnow()})
    raw = text(REQUEST)
    if raw: os.remove(REQUEST)
    try: j = json.loads(raw) if raw.strip() else {}
    except ValueError: j = {}
    return j.get('at'), j.get('what') if j.get('what') in ONE else 'all'

def main(force=False, only='all'):
    op, files = O.folder_files()
    mf = os.path.join(O.CACHE, 'meta.json')
    meta = json.load(open(mf)) if os.path.exists(mf) else {}   # stage 0, checking SharePoint, is this
    new = [n for n in (O.BOOK, O.LOGI) if n in files and files[n]['TimeLastModified'] != meta.get(n)]
    if force and not new: new = ['(admin asked for a refresh)']
    oc_new = O.OC_LOGI in files and files[O.OC_LOGI]['TimeLastModified'] != oc_meta().get(O.OC_LOGI)
    run_oc, pics, keep_book = bool(new or oc_new), ('2xl', 'oc'), False
    if force and only != 'all':   # one file only: the 2XL import (logistics / CDGSP keep the cached workbook), OC's, or one picture folder
        new = ['(admin: %s)' % ONE[only]] if only in ('book', '2xl-logi', '2xl-cdgsp') else []
        keep_book = only in ('2xl-logi', '2xl-cdgsp')
        run_oc = only in ('book', 'oc-logi', 'oc-cdgsp')
        pics = tuple(b for b in ('2xl', 'oc') if only == b + '-pics')
        if pics: RUN['start'] = time.time(); set_status('running', stage=2)
    # the data before this run: what changed, and the Data Changes entry (items and pictures added / removed)
    before = {JS: snap(JS), OC_JS: snap(OC_JS)}
    old = {os.path.join(d, f): text(os.path.join(d, f)) for d in (JS, OC_JS) for f in ('data.js', 'img-index.js')}
    what = []
    if new:
        log('new on SharePoint:', new, '-> importing')
        RUN['start'] = time.time()
        set_status('running', stage=1)
        imp = run(PY, os.path.join(O.TOOLS, 'onedrive_import.py'), *(['--keep-book'] if keep_book else []))
        if imp.returncode:
            log('IMPORT FAILED, nothing published (see onedrive-cache/check-report.txt)')
            set_status('running', stage=2, result={'ok': False, 'msg': 'Import stopped: ' + import_problem(imp.stderr) + ' Nothing was published; the site keeps the previous data.'})
        else: what.append('Data refresh ' + (datetime.datetime.strptime(files[O.BOOK]['TimeLastModified'], '%Y-%m-%dT%H:%M:%SZ') + O.DUBAI).strftime('%d-%b %H:%M'))
    # OC Home (user, 10-Dec-2026): after 2XL, from the workbook copy 2XL downloaded, into its own oc/js/ only;
    # also on its own when only OC's logistics file changed. A failure is logged and changes nothing of the
    # 2XL refresh; oc/js/ keeps its last good data.
    if run_oc:
        if not new: log('OC import:', ONE[only] if force and only != 'all' else O.OC_LOGI); RUN['start'] = time.time(); set_status('running', stage=1)
        oc = run(PY, os.path.join(O.TOOLS, 'onedrive_import.py'), '--biz', 'oc')
        if oc.returncode: log('OC IMPORT FAILED (2XL not affected): ' + (oc.stderr.strip().splitlines() or ['?'])[-1][:240])
        elif snap(OC_JS) != before[OC_JS]: what.append('OC Home data')
    if new or run_oc: set_status('running', stage=2)
    img = lambda d: snap(d).get('img-index.js')
    if '2xl' in pics:
        was = img(JS)
        if run(PY, os.path.join(O.TOOLS, 'images_import.py')).returncode: log('PICTURES FAILED')
        elif img(JS) != was: what.append('new pictures')
    if 'oc' in pics:
        was = img(OC_JS)
        if run(PY, os.path.join(O.TOOLS, 'images_import.py'), '--biz', 'oc').returncode: log('OC PICTURES FAILED (2XL not affected)')
        elif img(OC_JS) != was: what.append('new OC pictures')

    moved = {d for d in (JS, OC_JS) if snap(d) != before[d]}
    if not moved:
        if new or run_oc or (force and only != 'all'): set_status('idle', result=None if failed_import(new) else {'ok': True, 'msg': 'Imported; nothing in the data changed, so nothing to publish.'})
        return log('no change')
    if not what: what.append('Data refresh')
    stamp = datetime.datetime.now().strftime('%Y%m%d%H%M')
    if new or what: RUN['start'] = RUN['start'] or time.time(); set_status('running', stage=3)
    stamp_index(stamp)
    # what this refresh added/removed (admin console > Data Changes): 2XL's own entry only when 2XL changed
    ft = lambda n: (datetime.datetime.strptime(files[n]['TimeLastModified'], '%Y-%m-%dT%H:%M:%SZ') + O.DUBAI).strftime('%d-%b %H:%M') if n in files else '?'
    at = datetime.datetime.now().strftime('%Y-%m-%dT%H:%M')
    for d, logf, src in ((JS, os.path.join(O.SITE, 'refresh-log.json'), 'IT workbook %s · PO Logistic Status %s' % (ft(O.BOOK), ft(O.LOGI))),
                         (OC_JS, os.path.join(O.OC_SITE, 'oc', 'refresh-log.json'), 'IT workbook %s · OC PO Logistic Status %s' % (ft(O.BOOK), ft(O.OC_LOGI)))):
        dp, ip = os.path.join(d, 'data.js'), os.path.join(d, 'img-index.js')
        if d in moved and (d == JS or text(dp) != old[dp] or text(ip) != old[ip]):
            L.add(L.entry(old[dp], old[ip], text(dp), text(ip), at, src), logf)
    set_status('idle', done=stamp, result={'ok': True, 'msg': 'Live: ' + ', '.join(what) + '.'})
    log('LIVE %s: %s' % (stamp, ', '.join(what)))

# why an import stopped, in a line: the import's own STOP message when it stopped early
# (1-Dec-2026: an early stop never rewrites check-report.txt, so reading that file showed an
# old, passing CHECK line), else the first problem in check-report.txt
def import_problem(err=''):
    stop = err[err.rfind('STOP:'):] if 'STOP:' in err else ''
    if stop and 'check(s) failed' not in stop:
        lines = [l.strip() for l in stop.splitlines() if l.strip()]
        return (' '.join(lines[1:] if lines[0] == 'STOP: nothing was built.' else lines)[:240].rstrip('.') + '.')
    try:
        lines = [l.strip() for l in open(os.path.join(O.CACHE, 'check-report.txt'), encoding='utf8') if l.strip()]
        bad = [l for l in lines if not l.startswith('CHECK')] or lines
        return (bad[0][:240] + '.') if bad else 'a check did not pass.'
    except OSError: return 'it failed before the checks (see onedrive-cache/auto-refresh.log on the server).'
def failed_import(new):   # this round's import already reported its failure
    s = json.load(open(STATUS)) if os.path.exists(STATUS) else {}
    return bool(new) and s.get('last') and not s['last'].get('ok') and s['last'].get('at', '') >= datetime.datetime.fromtimestamp(RUN['start'] or 0, datetime.timezone.utc).isoformat()

def newer_on_sharepoint():
    """True if the workbook or logistics file was saved again since the last import."""
    files = O.folder_files()[1]
    mf = os.path.join(O.CACHE, 'meta.json')
    meta = json.load(open(mf)) if os.path.exists(mf) else {}
    return any(n in files and files[n]['TimeLastModified'] != meta.get(n) for n in (O.BOOK, O.LOGI)) or \
        O.OC_LOGI in files and files[O.OC_LOGI]['TimeLastModified'] != oc_meta().get(O.OC_LOGI)
def oc_meta():   # when OC's own files were last downloaded (onedrive_import.py --biz oc)
    f = os.path.join(O.OC_WORK, 'meta.json')
    return json.load(open(f)) if os.path.exists(f) else {}

if __name__ == '__main__':
    os.makedirs(O.CACHE, exist_ok=True)
    if os.path.exists(LOCK) and time.time() - os.path.getmtime(LOCK) < 3600:
        if in_window(): log('SKIP: previous run still going')
        sys.exit()   # an admin request stays for the next tick
    # outside the windows nothing runs unless the admin asked; an ask always imports
    asked, only = admin_request()
    if not in_window() and not asked: sys.exit()
    if asked: log('admin asked for a refresh at', asked, '-', ONE[only])
    FORCE = bool(asked)
    RUN['how'] = ('admin request' + ('' if only == 'all' else ': ' + ONE[only])) if asked else 'scheduled'
    open(LOCK, 'w').close()
    try:
        # An import takes ~15 min and checks falling inside it are skipped, so a file IT
        # saves meanwhile (often the second of the two, minutes after the first) would
        # wait for the next window. Look again when done; a failed import isn't retried
        # (meta.json already has that file), and 3 rounds at most.
        for i in range(3):
            main(force=FORCE and i == 0, only=only)
            if not newer_on_sharepoint(): break
            log('saved again on SharePoint during this run -> another round')
    except Exception:
        log('ERROR\n' + traceback.format_exc())
        try: set_status('idle', result={'ok': False, 'msg': 'The refresh stopped with an error on the server: ' + traceback.format_exc().strip().splitlines()[-1][:200]})
        except Exception: pass
    finally: os.remove(LOCK)
