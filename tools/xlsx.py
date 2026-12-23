"""Read-only .xlsx reader on Python's own zipfile + ElementTree, for the server
(Python 3.6, nothing installed; user, 23-Dec-2026). It stands in for the one
openpyxl call the import uses -- load_workbook(path, read_only=True,
data_only=True) -> sheetnames / wb[name] / worksheets / active, and
iter_rows(min_row=, values_only=True) -- and gives the same values as openpyxl
3.1: int/float numbers, datetime/time/timedelta for date-formatted cells,
shared and inline strings, bools, error text, rows padded to the sheet's
dimension. tools/test_xlsx.py compares it with openpyxl on real workbooks."""
import re, zipfile, datetime
import xml.etree.ElementTree as ET

NS = '{http://schemas.openxmlformats.org/spreadsheetml/2006/main}'
RNS = '{http://schemas.openxmlformats.org/officeDocument/2006/relationships}'
# openpyxl's builtin date formats (styles/numbers.py) and its date tests
BUILTIN_DATES = {14: 'mm-dd-yy', 15: 'd-mmm-yy', 16: 'd-mmm', 17: 'mmm-yy', 18: 'h:mm AM/PM', 19: 'h:mm:ss AM/PM',
                 20: 'h:mm', 21: 'h:mm:ss', 22: 'm/d/yy h:mm', 45: 'mm:ss', 46: '[h]:mm:ss', 47: 'mmss.0'}
STRIP_RE = re.compile(r'".*?"|\[(?!hh?\]|mm?\]|ss?\])[^\]]*\]')
TIMEDELTA_RE = re.compile(r'\[hh?\](:mm(:ss(\.0*)?)?)?|\[mm?\](:ss(\.0*)?)?|\[ss?\](\.0*)?', re.I)
WINDOWS_EPOCH, MAC_EPOCH = datetime.datetime(1899, 12, 30), datetime.datetime(1904, 1, 1)

def is_date(fmt): return re.search(r'(?<!\\)[dmhysDMHYS]', STRIP_RE.sub('', fmt.split(';')[0])) is not None
def is_timedelta(fmt): return TIMEDELTA_RE.search(fmt.split(';')[0]) is not None

def from_excel(v, epoch, td):
    if td:
        d = datetime.timedelta(days=v)
        return datetime.timedelta(seconds=d.total_seconds() // 1, microseconds=round(d.microseconds, -3)) if d.microseconds else d
    day, frac = divmod(v, 1)
    diff = datetime.timedelta(milliseconds=round(frac * 86400000))
    if 0 <= v < 1 and diff.days == 0:
        m, s = divmod(diff.seconds, 60); h, m = divmod(m, 60)
        return datetime.time(h, m, s, diff.microseconds)
    if 0 < v < 60 and epoch == WINDOWS_EPOCH: day += 1
    return epoch + datetime.timedelta(days=day) + diff

def text_of(el):
    """A <si> / <is>: its own <t> plus each rich-text run's <t>; phonetic runs left out."""
    t = el.find(NS + 't')
    parts = [t.text or ''] if t is not None else []
    parts += [(r.findtext(NS + 't') or '') for r in el.findall(NS + 'r')]
    return ''.join(parts)

def col_of(ref):
    n = 0
    for ch in ref:
        if ch.isalpha(): n = n * 26 + ord(ch.upper()) - 64
        else: break
    return n

class Sheet:
    def __init__(self, wb, path): self.wb, self.path = wb, path
    def _dims(self):
        """(max_row, max_col) from <dimension ref="A1:EC9000">, or (None, None) when unsized."""
        with self.wb.zf.open(self.path) as f:
            for _, el in ET.iterparse(f, ('start',)):
                if el.tag == NS + 'dimension':
                    ref = el.get('ref', '')
                    if ':' not in ref: return None, None
                    end = ref.split(':')[1]
                    return int(re.sub(r'\D', '', end)), col_of(end)
                if el.tag == NS + 'sheetData': return None, None
        return None, None
    def iter_rows(self, min_row=1, values_only=True):
        wb, ss = self.wb, self.wb.strings
        max_row, max_col = self._dims()
        empty = (None,) * max_col if max_col else ()
        counter, idx, rc = min_row, 0, 0
        with wb.zf.open(self.path) as f:
            data = None
            for ev, row in ET.iterparse(f, ('start', 'end')):
                if ev == 'start':
                    if row.tag == NS + 'sheetData': data = row
                    continue
                if row.tag != NS + 'row': continue
                r = row.get('r')
                rc = int(float(r)) if r else rc + 1
                idx = rc
                if max_row is not None and idx > max_row: break
                while counter < idx: counter += 1; yield empty
                if counter <= idx:
                    cells, cc = [], 0
                    for c in row.iter(NS + 'c'):
                        ref = c.get('r')
                        cc = col_of(ref) if ref else cc + 1
                        t = c.get('t', 'n')
                        v = None
                        if t == 'inlineStr':
                            i = c.find(NS + 'is')
                            if i is not None: v = text_of(i)
                        else:
                            v = c.findtext(NS + 'v') or None
                            if v is not None:
                                if t == 'n':
                                    v = float(v) if ('.' in v or 'E' in v or 'e' in v) else int(v)
                                    s = int(c.get('s') or 0)
                                    if s in wb.date_styles:
                                        try: v = from_excel(v, wb.epoch, s in wb.td_styles)
                                        except (OverflowError, ValueError): v = '#VALUE!'
                                elif t == 's': v = ss[int(v)]
                                elif t == 'b': v = bool(int(v))
                                elif t == 'd': v = datetime.datetime.strptime(v[:19], '%Y-%m-%dT%H:%M:%S') if 'T' in v else datetime.datetime.strptime(v[:10], '%Y-%m-%d')
                        cells.append((cc, v))
                    width = max_col or (cells[-1][0] if cells else 0)
                    out = [None] * width
                    for cc, v in cells:
                        if 1 <= cc <= width: out[cc - 1] = v
                    counter += 1
                    yield tuple(out)
                if data is not None: data.clear()   # drop finished rows, or millions of empty elements pile up
        if max_row is not None and max_row < idx:   # openpyxl pads to the dimension only when it stopped there
            while counter <= max_row: counter += 1; yield empty

class Workbook:
    def __init__(self, path):
        self.zf = zf = zipfile.ZipFile(path)
        wbx = ET.fromstring(zf.read('xl/workbook.xml'))
        pr = wbx.find(NS + 'workbookPr')
        self.epoch = MAC_EPOCH if pr is not None and pr.get('date1904') in ('1', 'true') else WINDOWS_EPOCH
        rels = {r.get('Id'): r.get('Target') for r in ET.fromstring(zf.read('xl/_rels/workbook.xml.rels'))}
        def part(t): t = t.lstrip('/'); return t if t.startswith('xl/') else 'xl/' + t
        self._paths = [(s.get('name'), part(rels[s.get(RNS + 'id')])) for s in wbx.iter(NS + 'sheet')]
        self.sheetnames = [n for n, _ in self._paths]
        view = wbx.find(NS + 'bookViews/' + NS + 'workbookView')
        self._active = int(view.get('activeTab', 0)) if view is not None else 0
        # shared strings: one str object per entry, so repeated values share memory
        self.strings = []
        if 'xl/sharedStrings.xml' in zf.namelist():
            with zf.open('xl/sharedStrings.xml') as f:
                for _, el in ET.iterparse(f):
                    if el.tag == NS + 'si': self.strings.append(text_of(el).replace('x005F_', '')); el.clear()
        # which cell styles (cellXfs index) are dates / timedeltas
        self.date_styles, self.td_styles = set(), set()
        if 'xl/styles.xml' in zf.namelist():
            st = ET.fromstring(zf.read('xl/styles.xml'))
            custom = {int(n.get('numFmtId')): n.get('formatCode') for n in st.iter(NS + 'numFmt')}
            xfs = st.find(NS + 'cellXfs')
            for i, xf in enumerate(xfs if xfs is not None else []):
                fid = int(xf.get('numFmtId', 0))
                fmt = custom.get(fid, BUILTIN_DATES.get(fid))
                if fmt is None: continue
                if is_date(fmt): self.date_styles.add(i)
                if is_timedelta(fmt): self.td_styles.add(i)
    def __getitem__(self, name): return Sheet(self, dict(self._paths)[name])
    @property
    def worksheets(self): return [Sheet(self, p) for _, p in self._paths]
    @property
    def active(self): return self.worksheets[self._active]

def load_workbook(path, read_only=True, data_only=True): return Workbook(path)
