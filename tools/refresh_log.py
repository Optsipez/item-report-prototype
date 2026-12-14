"""What a refresh added to and removed from the app: items (ITEMS in js/data.js)
and pictures (IMG_VER in js/img-index.js). Kept in refresh-log.json at the repo
root, newest run first, the last 100 runs. The admin console's Data Changes
section shows it (adminChangesHtml in js/admin.js).

OC Home (14-Dec-2026) has its own, oc/refresh-log.json, from oc/js/.

auto_refresh.py calls add() before each refresh commit, comparing HEAD with
the new js/. By hand, for a refresh already committed:
  python tools/refresh_log.py <old commit> <new commit> "<when, YYYY-MM-DDTHH:MM>" "<source>" [--biz oc]
"""
import os, re, sys, json, subprocess

REPO = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
LOG = os.path.join(REPO, 'refresh-log.json')
KEEP = 100

def const(txt, name):
    m = re.search(r'const %s = (.*?);\n' % name, txt, re.S)
    return json.loads(m.group(1)) if m else None

def at_commit(rev, path):
    r = subprocess.run(['git', 'show', '%s:%s' % (rev, path)], cwd=REPO, capture_output=True, text=True, encoding='utf8')
    return r.stdout if r.returncode == 0 else ''

def entry(old_data, old_img, new_data, new_img, at, source):
    """Texts of the old and new js/data.js and js/img-index.js -> one log entry."""
    oi, ni = {i['Item Code']: i for i in const(old_data, 'ITEMS') or []}, {i['Item Code']: i for i in const(new_data, 'ITEMS') or []}
    op, np = const(old_img, 'IMG_VER') or {}, const(new_img, 'IMG_VER') or {}
    row = lambda i: [i['Item Code'], i.get('Description', ''), i.get('Current Plan Code', ''), i.get('Department Desc', '')]
    desc = lambda c: (ni.get(c) or oi.get(c) or {}).get('Description', '')
    srt = lambda codes: sorted(codes, key=lambda c: (len(c), c))
    return {
        'at': at, 'source': source,
        'items': {'before': len(oi), 'after': len(ni),
                  'added': [row(ni[c]) for c in srt(set(ni) - set(oi))],
                  'removed': [row(oi[c]) for c in srt(set(oi) - set(ni))]},
        'pictures': {'before': len(op), 'after': len(np),
                     'added': [[c, desc(c)] for c in srt(set(np) - set(op))],
                     'removed': [[c, desc(c)] for c in srt(set(op) - set(np))],
                     'replaced': [[c, desc(c)] for c in srt(c for c in set(np) & set(op) if np[c] != op[c])]},
    }

def add(e, path=LOG):
    log = json.load(open(path, encoding='utf8')) if os.path.exists(path) else []
    log = [e] + [x for x in log if x.get('at') != e['at']]
    with open(path, 'w', encoding='utf8', newline='\n') as f: json.dump(log[:KEEP], f, ensure_ascii=False, separators=(',', ':'))

if __name__ == '__main__':
    old, new, at, source = sys.argv[1:5]
    pre = 'oc/' if sys.argv[5:7] == ['--biz', 'oc'] else ''
    e = entry(at_commit(old, pre + 'js/data.js'), at_commit(old, pre + 'js/img-index.js'), at_commit(new, pre + 'js/data.js'), at_commit(new, pre + 'js/img-index.js'), at, source)
    add(e, os.path.join(REPO, pre + 'refresh-log.json'))
    print('items +%d -%d | pictures +%d -%d, %d replaced' % (len(e['items']['added']), len(e['items']['removed']),
          len(e['pictures']['added']), len(e['pictures']['removed']), len(e['pictures']['replaced'])))
