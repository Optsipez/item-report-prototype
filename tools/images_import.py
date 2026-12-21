"""Product images: IT's OneDrive Purchase_Planning/2XL_Pics -> the server's img/.

Each file is named by item code (89649.jpg; stray endings like "119756." or
"128693 (2)" are read as the code too). Every image becomes two small JPEGs:
  img/t/<code>.jpg  96 px  (All Products grid, Trip Requirement Photo)
  img/m/<code>.jpg  480 px (Item Lookup; click opens it)
and js/img-index.js lists which codes have one, with a version so a changed
picture isn't served stale from the browser cache.

Only new or changed images are downloaded (tracked in onedrive-cache/img-
manifest.json). The images go to the server by ssh, NOT through git: they
are ~250 MB, and the git deploy only copies files, so img/ survives deploys.
js/img-index.js does go through git, with the normal commit + cPanel push.

OC Home (user, 11-Dec-2026): --biz oc does the same from OC_Pics into the
server's img/oc/ and oc/js/img-index.js, with its own manifest, so the two
never touch each other's pictures.

usage: python tools/images_import.py [--upload] [--upload-all] [--biz oc]
  --upload      also send the new/changed images to the server
  --upload-all  send every image again (e.g. after the server folder was lost)"""
import sys, os, io, re, json, hashlib, tarfile, subprocess, urllib.request, urllib.parse, http.cookiejar, collections
from concurrent.futures import ThreadPoolExecutor
from PIL import Image, ImageOps
sys.argv, _args = sys.argv[:1], sys.argv[1:]
import onedrive_import as O

OC = '--biz' in _args and (_args[_args.index('--biz') + 1:] + [''])[0] == 'oc'
WORK = os.path.join(O.CACHE, 'oc') if OC else O.CACHE
PICS = O.FOLDER + ('/OC_Pics' if OC else '/2XL_Pics')
OUT = os.path.join(WORK, 'img')
MANIFEST = os.path.join(WORK, 'img-manifest.json')
INDEX = os.path.join(O.REPO, 'oc', 'js', 'img-index.js') if OC else os.path.join(O.REPO, 'js', 'img-index.js')
SIZES = {'t': 96, 'm': 480}
SERVER, SERVER_DIR = 'cpanel-2xl', 'public_html/ocpurchase/img/oc' if OC else 'public_html/2xlpurchase/img'   # OC Home's own site since 19-Dec-2026

def session():
    op = urllib.request.build_opener(urllib.request.HTTPCookieProcessor(http.cookiejar.CookieJar()))
    op.open(open(O.LINK_FILE, encoding='utf8').read().strip()).read()
    return op

def listing(op):
    """Every file in 2XL_Pics. Over 5,000 files is past SharePoint's plain
    listing limit, so this pages through RenderListDataAsStream."""
    h = {'Accept': 'application/json;odata=nometadata', 'Content-Type': 'application/json;odata=nometadata'}
    h['X-RequestDigest'] = json.load(op.open(urllib.request.Request(O.WEB + '/_api/contextinfo', data=b'', headers=h)))['FormDigestValue']
    view = ('<View><ViewFields><FieldRef Name="FileLeafRef"/><FieldRef Name="File_x0020_Size"/><FieldRef Name="UniqueId"/>'
            '<FieldRef Name="owshiddenversion"/></ViewFields><RowLimit Paged="TRUE">2000</RowLimit></View>')
    body = json.dumps({'parameters': {'RenderOptions': 2, 'FolderServerRelativeUrl': PICS, 'ViewXml': view}}).encode()
    base = O.WEB + "/_api/web/GetListUsingPath(DecodedUrl=@a)/RenderListDataAsStream?@a='%s'" % urllib.parse.quote('/personal/it_2xlme_com/Documents')
    rows, nxt = [], ''
    while True:
        r = json.load(op.open(urllib.request.Request(base + ('&' + nxt.lstrip('?') if nxt else ''), data=body, headers=h)))
        rows += [x for x in r['Row'] if x.get('FSObjType') == '0']
        nxt = r.get('NextHref')
        if not nxt: return rows

def listing_items(op):
    """Every file in OC_Pics, read from the library's items: RenderListDataAsStream has answered
    0 files for that folder since 14-Dec-2026, though they are all there. Same shape as listing()."""
    lib = urllib.parse.quote('/personal/it_2xlme_com/Documents')
    u = (O.WEB + "/_api/web/GetListUsingPath(DecodedUrl=@a)/items?@a='" + lib +
         "'&$top=2000&$select=Id,GUID,Modified,FileRef,FileLeafRef,OData__UIVersionString")
    rows = []
    while u:
        r = json.load(op.open(urllib.request.Request(u.replace(' ', '%20'), headers={'Accept': 'application/json;odata=nometadata'}), timeout=120))
        for x in r['value']:
            if (x.get('FileRef') or '').startswith(PICS + '/') and '.' in x['FileLeafRef']:
                rows.append({'FileLeafRef': x['FileLeafRef'], 'UniqueId': x['GUID'], 'owshiddenversion': x['OData__UIVersionString'].split('.')[0],
                             'File_x0020_Size': x['Modified'], 'Modified': x['Modified'],
                             'url': O.WEB + "/_api/web/GetFileByServerRelativePath(DecodedUrl=@f)/$value?@f='" + urllib.parse.quote(x['FileRef'].replace("'", "''")) + "'"})
        u = r.get('odata.nextLink')
    return rows

def code_of(name):
    m = re.match(r'\s*([A-Za-z]?\d+)', os.path.splitext(name)[0])
    return m.group(1).upper() if m else None

def shrink(data, code):
    im = ImageOps.exif_transpose(Image.open(io.BytesIO(data))).convert('RGB')
    for d, px in SIZES.items():
        c = im.copy(); c.thumbnail((px, px), Image.LANCZOS)
        c.save(os.path.join(OUT, d, code + '.jpg'), 'JPEG', quality=82, optimize=True, progressive=px > 200)

def main():
    for d in SIZES: os.makedirs(os.path.join(OUT, d), exist_ok=True)
    man = json.load(open(MANIFEST)) if os.path.exists(MANIFEST) else {}
    op = session()
    rows = listing_items(op) if OC else listing(op)
    # one file per code: if a code has two (89649.jpg + 89649.jpeg), the higher version wins
    pick, skipped = {}, []
    for x in rows:
        c = code_of(x['FileLeafRef'])
        if not c: skipped.append(x['FileLeafRef']); continue
        x['ver'] = hashlib.md5((x['UniqueId'] + x.get('owshiddenversion', '') + x.get('File_x0020_Size', '')).encode()).hexdigest()[:6]
        if c not in pick or int(x.get('owshiddenversion') or 0) > int(pick[c].get('owshiddenversion') or 0): pick[c] = x
    todo = [c for c, x in pick.items() if man.get(c, {}).get('ver') != x['ver'] or not os.path.exists(os.path.join(OUT, 't', c + '.jpg'))]
    O.log('images %d files -> %d codes | new or changed %d | unreadable names %s' % (len(rows), len(pick), len(todo), skipped))
    # A listing that suddenly finds nothing, or under half the pictures already listed, is OneDrive not
    # answering properly (OC_Pics, 14-Dec-2026: 0 of its 9,306 items readable, which wiped OC's pictures).
    # Stop and keep the current list; the refresh logs it as PICTURES FAILED.
    if man and len(pick) < len(man) / 2:
        sys.exit('images: the listing found %d pictures against %d already listed -- nothing changed' % (len(pick), len(man)))
    bad = []
    def fetch(c):
        try:
            shrink(op.open(pick[c].get('url') or O.WEB + '/_layouts/15/download.aspx?UniqueId=' + pick[c]['UniqueId'].strip('{}'), timeout=120).read(), c)
            return c, None
        except Exception as e: return c, str(e)[:120]
    with ThreadPoolExecutor(8) as ex:
        for i, (c, err) in enumerate(ex.map(fetch, todo), 1):
            if err: bad.append((c, err))
            else: man[c] = {'ver': pick[c]['ver'], 'up': False}
            if i % 500 == 0: O.log(i, 'done'); json.dump(man, open(MANIFEST, 'w'))
    for c in [c for c in man if c not in pick]: del man[c]   # ponytail: removed pictures just drop out of the index; their files stay on the server
    json.dump(man, open(MANIFEST, 'w'))
    if bad: O.log('could not read %d images: %s' % (len(bad), bad[:10]))

    idx = {c: man[c]['ver'] for c in sorted(man)}
    with open(INDEX, 'w', encoding='utf8', newline='\n') as f:
        f.write('/* PRODUCT IMAGES -- item codes with a picture on the server (img/t = 96 px,\n'
                '   img/m = 480 px), each with a version for cache-busting. From IT\'s OneDrive\n'
                '   %s folder; built by tools/images_import.py. */\n'
                % PICS.rsplit('/', 1)[1] + 'const IMG_VER = ' + json.dumps(idx, separators=(',', ':')) + ';\n')
    O.log('%s: %d items with a picture' % (os.path.relpath(INDEX, O.REPO), len(idx)))

    if '--upload' in _args or '--upload-all' in _args:
        up = sorted(idx) if '--upload-all' in _args else [c for c in idx if not man[c].get('up')]
        for k in range(0, len(up), 1500):          # batches, so a dropped connection loses little
            batch = up[k:k + 1500]
            buf = io.BytesIO()
            with tarfile.open(fileobj=buf, mode='w') as tar:
                for c in batch:
                    for d in SIZES: tar.add(os.path.join(OUT, d, c + '.jpg'), arcname=d + '/' + c + '.jpg')
            subprocess.run(['ssh', SERVER, 'mkdir -p %s && tar -xf - -C %s' % (SERVER_DIR, SERVER_DIR)], input=buf.getvalue(), check=True)
            for c in batch: man[c]['up'] = True
            json.dump(man, open(MANIFEST, 'w'))
            O.log('uploaded', k + len(batch), 'of', len(up))

if __name__ == '__main__': main()
