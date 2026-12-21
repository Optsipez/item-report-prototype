"""Scheduled refresh: Windows Task Scheduler starts this every 15 min, all day.
It does a refresh in the windows 07:30-09:00 and 13:00-14:00 (WINDOWS below),
and outside them only when the admin pressed "Refresh now" (admin console >
Refresh data: a request file on the server, see access.php), then always imports.
Each run:

1. asks SharePoint when the data workbook and PO Logistic Status were last
   saved; if either is newer than the last import (onedrive-cache/meta.json),
   tells the app a refresh is running and runs onedrive_import.py (download,
   build, checks; a failed check leaves js/ alone, and the same file is not
   retried because meta.json already has it)
   then the same for OC Home (onedrive_import.py --biz oc -> oc/js/), whose
   failure is logged and never stops the 2XL refresh
2. runs images_import.py --upload (only new or changed pictures), then the
   same with --biz oc for OC_Pics
3. if anything in js/ changed: stamps a new ?v= on the data scripts in
   index.html (so Ctrl+R can't use a cached copy), commits js/ + index.html,
   pushes to GitHub and both cPanel sites (2XL: remote cpanel, OC Home: remote
   cpanel-oc, its own site since 19-Dec-2026), waits for cPanel to copy the
   files, then tells the app the refresh is done.

The app learns about it from refresh-status.json in both web folders
(written over ssh, not in git): {"state": "running"|"idle", "since": ..., "done":
<id of the last refresh that went live>}; see checkRefreshStatus() in auth.js.

Everything is logged to onedrive-cache/auto-refresh.log. Runs nothing if js/
or index.html already has uncommitted changes (someone is working on it) or
another run is still going."""
import sys, os, re, json, time, hashlib, subprocess, datetime, traceback
import onedrive_import as O
import refresh_log as L

LOG = os.path.join(O.CACHE, 'auto-refresh.log')
LOCK = os.path.join(O.CACHE, 'auto-refresh.lock')
STATUS = os.path.join(O.CACHE, 'refresh-status.json')   # local copy of what the server has
SERVER, WEBDIR, OC_WEBDIR = 'cpanel-2xl', 'public_html/2xlpurchase', 'public_html/ocpurchase'
WINDOWS = ((7 * 60 + 30, 9 * 60), (13 * 60, 14 * 60))   # minutes of the day, both ends included
REQUEST = '2xlpurchase-data/refresh-request.json'        # on the server, written by access.php
DATA_JS = ('data', 'stock-ledger', 'cpc-fix', 'cdgsp', 'branch-monthly', 'sales-weekly', 'po-data', 'lead-times', 'sales-info', 'sales-values', 'sales-dept', 'sales-only', 'item-attrs', 'img-index')

def log(*a):
    with open(LOG, 'a', encoding='utf8') as f: print(datetime.datetime.now().strftime('%Y-%m-%d %H:%M'), *a, file=f)

# The task starts pythonw (no window), but pythonw drops its children's output,
# so the import steps run under python.exe in a hidden console instead.
PY = sys.executable.replace('pythonw.exe', 'python.exe')

def run(*cmd, **kw):
    r = subprocess.run(cmd, cwd=O.REPO, creationflags=getattr(subprocess, 'CREATE_NO_WINDOW', 0), capture_output=True, text=True, encoding='utf8', errors='replace', **kw)
    with open(LOG, 'a', encoding='utf8') as f: f.write(r.stdout[-4000:] + r.stderr[-4000:])
    return r

def git(*a): return run('git', *a)

# The admin's Refresh Data page reads this too (26-Nov-2026): stage = how far a running
# refresh is (STAGES), and history = the last 30 runs, each { at, ok, how, msg, took }.
STAGES = ['Checking SharePoint', 'Importing the data (download, read, build, checks)', 'Pictures', 'Publishing (GitHub and cPanel)', 'Live on the site']
RUN = {'start': None, 'how': 'scheduled'}
def utcnow(): return datetime.datetime.now(datetime.timezone.utc).isoformat()
def set_status(state, done=None, stage=None, result=None):
    s = json.load(open(STATUS)) if os.path.exists(STATUS) else {}
    s.update(state=state, since=utcnow())
    if done: s['done'] = done
    s['stage'] = stage   # index into STAGES while running, else None
    s['stages'] = STAGES
    s['pc'] = utcnow()   # the PC was here just now
    if result is not None:
        took = round((time.time() - RUN['start']) / 60, 1) if RUN['start'] else None
        s['history'] = [dict(at=utcnow(), how=RUN['how'], took=took, **result)] + s.get('history', [])[:29]
        s['last'] = s['history'][0]
    if run('ssh', SERVER, 'tee %s/refresh-status.json > %s/refresh-status.json' % (WEBDIR, OC_WEBDIR), input=json.dumps(s)).returncode: return log('STATUS NOT SENT', state)
    json.dump(s, open(STATUS, 'w'))

def stamp_index(v):
    p = os.path.join(O.REPO, 'index.html')
    txt = open(p, encoding='utf8').read()
    txt = re.sub(r'(js/(?:%s)\.js)(?:\?v=\w+)?' % '|'.join(map(re.escape, DATA_JS)), r'\1?v=' + v, txt)
    open(p, 'w', encoding='utf8', newline='').write(txt)

def deployed(head, wait=600, webdir=WEBDIR):
    """True once cPanel has copied this commit's index.html into the web folder (the deploy is queued, not instant)."""
    want = hashlib.md5(subprocess.run(['git', 'show', 'HEAD:index.html'], cwd=O.REPO, capture_output=True, text=True, encoding='utf8').stdout.replace('\r', '').encode('utf8')).hexdigest()
    for _ in range(wait // 20):
        if run('ssh', SERVER, "tr -d '\\r' < %s/index.html | md5sum" % webdir).stdout.split(' ')[0] == want: return True
        time.sleep(20)
    return False

def in_window():
    t = datetime.datetime.now(); m = t.hour * 60 + t.minute
    return any(a <= m <= b for a, b in WINDOWS)

# Refresh one file (admin console, 15-Dec-2026): what each choice runs. 'all' is the old Refresh now.
ONE = {'all': 'everything', 'book': 'the IT workbook (2XL and OC)', '2xl-logi': '2XL-PO Logistic Status', '2xl-cdgsp': '2XL-CDGSP',
       'oc-logi': 'OC-PO Logistic Status', 'oc-cdgsp': 'OC Home-CDGSP', '2xl-pics': '2XL pictures', 'oc-pics': 'OC pictures'}

def admin_request():
    """(time, what) the admin asked for a refresh, or (None, None). Taken off the server as it's read."""
    beat = json.dumps({'at': utcnow()}).replace('"', '\\"')
    r = run('ssh', SERVER, 'echo "%s" > 2xlpurchase-data/refresh-pc.json; cat %s 2>/dev/null && rm -f %s' % (beat, REQUEST, REQUEST))
    try: j = json.loads(r.stdout) if r.returncode == 0 and r.stdout.strip() else {}
    except ValueError: j = {}
    return j.get('at'), j.get('what') if j.get('what') in ONE else 'all'

def main(force=False, only='all'):
    if git('branch', '--show-current').stdout.strip() != 'main': return log('SKIP: not on main')
    if git('status', '--porcelain', 'js/', 'oc/', 'index.html', 'refresh-log.json').stdout.strip(): return log('SKIP: js/, oc/, index.html or refresh-log.json has uncommitted changes')

    op, files = O.folder_files()
    meta = json.load(open(os.path.join(O.CACHE, 'meta.json')))   # stage 0, checking SharePoint, is this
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
    # OC Home (user, 10-Dec-2026): after 2XL, from the workbook copy 2XL downloaded, into oc/js/ only; also
    # on its own when only OC's logistics file changed. A failure is logged and changes nothing of the 2XL
    # refresh; oc/js/ keeps its last good data.
    if run_oc:
        if not new: log('OC import:', ONE[only] if force and only != 'all' else O.OC_LOGI); RUN['start'] = time.time(); set_status('running', stage=1)
        oc = run(PY, os.path.join(O.TOOLS, 'onedrive_import.py'), '--biz', 'oc')
        if oc.returncode: log('OC IMPORT FAILED (2XL not affected): ' + (oc.stderr.strip().splitlines() or ['?'])[-1][:240])
        elif git('status', '--porcelain', 'oc/').stdout.strip(): what.append('OC Home data')
    if new or run_oc: set_status('running', stage=2)
    if '2xl' in pics:
        if run(PY, os.path.join(O.TOOLS, 'images_import.py'), '--upload').returncode: log('PICTURES FAILED')
        elif git('status', '--porcelain', 'js/img-index.js').stdout.strip(): what.append('new pictures')
    if 'oc' in pics:
        if run(PY, os.path.join(O.TOOLS, 'images_import.py'), '--upload', '--biz', 'oc').returncode: log('OC PICTURES FAILED (2XL not affected)')
        elif git('status', '--porcelain', 'oc/js/img-index.js').stdout.strip(): what.append('new OC pictures')

    if not git('status', '--porcelain', 'js/', 'oc/').stdout.strip():
        if new or run_oc or (force and only != 'all'): set_status('idle', result=None if failed_import(new) else {'ok': True, 'msg': 'Imported; nothing in the data changed, so nothing to publish.'})
        return log('no change')
    if not what: what.append('Data refresh')
    stamp_index(datetime.datetime.now().strftime('%Y%m%d%H%M'))
    # what this refresh added/removed (admin console > Data Changes)
    ft = lambda n: (datetime.datetime.strptime(files[n]['TimeLastModified'], '%Y-%m-%dT%H:%M:%SZ') + O.DUBAI).strftime('%d-%b %H:%M') if n in files else '?'
    rd = lambda p: open(os.path.join(O.REPO, p), encoding='utf8').read()
    if git('status', '--porcelain', 'js/').stdout.strip():   # 2XL's own entry only when 2XL changed (an OC-only run left an empty one, 14-Dec-2026)
      L.add(L.entry(L.at_commit('HEAD', 'js/data.js'), L.at_commit('HEAD', 'js/img-index.js'), rd('js/data.js'), rd('js/img-index.js'),
                    datetime.datetime.now().strftime('%Y-%m-%dT%H:%M'), 'IT workbook %s · PO Logistic Status %s' % (ft(O.BOOK), ft(O.LOGI))))
    # OC Home's own (14-Dec-2026), when its items or pictures changed: oc/refresh-log.json
    if git('status', '--porcelain', 'oc/js/data.js', 'oc/js/img-index.js').stdout.strip():
        L.add(L.entry(L.at_commit('HEAD', 'oc/js/data.js'), L.at_commit('HEAD', 'oc/js/img-index.js'), rd('oc/js/data.js'), rd('oc/js/img-index.js'),
                      datetime.datetime.now().strftime('%Y-%m-%dT%H:%M'), 'IT workbook %s · OC PO Logistic Status %s' % (ft(O.BOOK), ft(O.OC_LOGI))), os.path.join(O.REPO, 'oc', 'refresh-log.json'))
    if new or what: RUN['start'] = RUN['start'] or time.time(); set_status('running', stage=3)
    if git('add', 'js/', 'oc/', 'index.html', 'refresh-log.json').returncode or git('commit', '-q', '-m', ', '.join(what), '--', 'js/', 'oc/', 'index.html', 'refresh-log.json').returncode:
        set_status('idle', result={'ok': False, 'msg': 'Could not save the new data on the PC (git commit failed). Nothing was published.'}); return log('COMMIT FAILED')
    head = git('rev-parse', 'HEAD').stdout.strip()
    if git('push', '-q', 'origin', 'main').returncode: log('GITHUB PUSH FAILED')
    if git('push', '-q', 'cpanel', 'main:master').returncode: set_status('idle', result={'ok': False, 'msg': 'Could not send the new data to the website (cPanel push failed). The site keeps the previous data.'}); return log('CPANEL PUSH FAILED')
    live = git('ls-remote', 'cpanel', 'refs/heads/master').stdout.split('\t')[0]
    if live != head: set_status('idle', result={'ok': False, 'msg': 'The website did not take the new data (version mismatch). The site keeps the previous data.'}); return log('CPANEL REF MISMATCH %s vs %s' % (live[:7], head[:7]))
    oc_pushed = not git('push', '-q', 'cpanel-oc', 'main:master').returncode   # OC Home's own site; a failure never stops 2XL's
    if not oc_pushed: log('OC CPANEL PUSH FAILED (2XL not affected)')
    set_status('running', stage=4)
    if not deployed(head): set_status('idle', result={'ok': False, 'msg': 'cPanel did not copy the files within 10 minutes; the new data may appear late.'}); return log('CPANEL DEPLOY NOT SEEN within 10 min for %s' % head[:7])
    if oc_pushed and not deployed(head, 300, OC_WEBDIR): log('OC CPANEL DEPLOY NOT SEEN within 5 min for %s' % head[:7])
    set_status('idle', done=head[:7], result={'ok': True, 'msg': 'Live: ' + ', '.join(what) + '.'})
    log('LIVE %s: %s' % (head[:7], ', '.join(what)))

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
    except OSError: return 'it failed before the checks (see the log on the PC).'
def failed_import(new):   # this round's import already reported its failure
    s = json.load(open(STATUS)) if os.path.exists(STATUS) else {}
    return bool(new) and s.get('last') and not s['last'].get('ok') and s['last'].get('at', '') >= datetime.datetime.fromtimestamp(RUN['start'] or 0, datetime.timezone.utc).isoformat()

def newer_on_sharepoint():
    """True if the workbook or logistics file was saved again since the last import."""
    files = O.folder_files()[1]
    meta = json.load(open(os.path.join(O.CACHE, 'meta.json')))
    return any(n in files and files[n]['TimeLastModified'] != meta.get(n) for n in (O.BOOK, O.LOGI)) or         O.OC_LOGI in files and files[O.OC_LOGI]['TimeLastModified'] != oc_meta().get(O.OC_LOGI)
def oc_meta():   # when OC's own files were last downloaded (onedrive_import.py --biz oc)
    f = os.path.join(O.OC_WORK, 'meta.json')
    return json.load(open(f)) if os.path.exists(f) else {}

if __name__ == '__main__':
    os.makedirs(O.CACHE, exist_ok=True)
    if os.path.exists(LOCK) and time.time() - os.path.getmtime(LOCK) < 3600:
        if in_window(): log('SKIP: previous run still going')
        sys.exit()   # an admin request stays on the server for the next tick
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
        try: set_status('idle', result={'ok': False, 'msg': 'The refresh stopped with an error on the PC: ' + traceback.format_exc().strip().splitlines()[-1][:200]})
        except Exception: pass
    finally: os.remove(LOCK)
