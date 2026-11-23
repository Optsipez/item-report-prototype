"""Scheduled refresh: run by Windows Task Scheduler every 15 min, 07:30-09:00
and 13:00-14:00 (see tools/README.md). Each run:

1. asks SharePoint when the data workbook and PO Logistic Status were last
   saved; if either is newer than the last import (onedrive-cache/meta.json),
   runs onedrive_import.py (download, build, checks; a failed check leaves js/
   alone, and the same file is not retried because meta.json already has it)
2. runs images_import.py --upload (only new or changed pictures)
3. if anything in js/ changed: commits js/ and pushes to GitHub and cPanel,
   then checks cPanel's master is this commit.

Everything is logged to onedrive-cache/auto-refresh.log. Runs nothing if
js/ already has uncommitted changes (someone is working on it) or another run
is still going."""
import sys, os, json, time, subprocess, datetime, traceback
import onedrive_import as O

LOG = os.path.join(O.CACHE, 'auto-refresh.log')
LOCK = os.path.join(O.CACHE, 'auto-refresh.lock')

def log(*a):
    with open(LOG, 'a', encoding='utf8') as f: print(datetime.datetime.now().strftime('%Y-%m-%d %H:%M'), *a, file=f)

def run(*cmd):
    r = subprocess.run(cmd, cwd=O.REPO, capture_output=True, text=True, encoding='utf8', errors='replace')
    with open(LOG, 'a', encoding='utf8') as f: f.write(r.stdout[-4000:] + r.stderr[-4000:])
    return r

def git(*a): return run('git', *a)

def main():
    if git('branch', '--show-current').stdout.strip() != 'main': return log('SKIP: not on main')
    if git('status', '--porcelain', 'js/').stdout.strip(): return log('SKIP: js/ has uncommitted changes')

    op, files = O.folder_files()
    meta = json.load(open(os.path.join(O.CACHE, 'meta.json')))
    new = [n for n in (O.BOOK, O.LOGI) if n in files and files[n]['TimeLastModified'] != meta.get(n)]
    what = []
    if new:
        log('new on SharePoint:', new, '-> importing')
        if run(sys.executable, os.path.join(O.TOOLS, 'onedrive_import.py')).returncode: log('IMPORT FAILED, nothing published (see onedrive-cache/check-report.txt)')
        else: what.append('Data refresh ' + (datetime.datetime.strptime(files[O.BOOK]['TimeLastModified'], '%Y-%m-%dT%H:%M:%SZ') + O.DUBAI).strftime('%d-%b %H:%M'))
    if run(sys.executable, os.path.join(O.TOOLS, 'images_import.py'), '--upload').returncode: log('PICTURES FAILED')
    elif git('status', '--porcelain', 'js/img-index.js').stdout.strip(): what.append('new pictures')

    if not git('status', '--porcelain', 'js/').stdout.strip(): return log('no change')
    if not what: what.append('Data refresh')
    if git('add', 'js/').returncode or git('commit', '-q', '-m', ', '.join(what), '--', 'js/').returncode: return log('COMMIT FAILED')
    head = git('rev-parse', 'HEAD').stdout.strip()
    if git('push', '-q', 'origin', 'main').returncode: log('GITHUB PUSH FAILED')
    if git('push', '-q', 'cpanel', 'main:master').returncode: return log('CPANEL PUSH FAILED')
    live = git('ls-remote', 'cpanel', 'refs/heads/master').stdout.split('\t')[0]
    log('LIVE %s: %s' % (head[:7], ', '.join(what)) if live == head else 'CPANEL REF MISMATCH %s vs %s' % (live[:7], head[:7]))

if __name__ == '__main__':
    os.makedirs(O.CACHE, exist_ok=True)
    if os.path.exists(LOCK) and time.time() - os.path.getmtime(LOCK) < 3600: log('SKIP: previous run still going'); sys.exit()
    open(LOCK, 'w').close()
    try: main()
    except Exception: log('ERROR\n' + traceback.format_exc())
    finally: os.remove(LOCK)
