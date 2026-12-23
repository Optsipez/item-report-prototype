"""tools/xlsx.py must give exactly what openpyxl gives (values and types), row by row.
usage (on a PC with openpyxl): python tools/test_xlsx.py <book.xlsx> [--rows N] [sheet ...]
  --rows N  compare only the first N rows of each sheet; sheets default to all."""
import sys, time, itertools, openpyxl
import xlsx
a = sys.argv[1:]
n = int(a[a.index('--rows') + 1]) if '--rows' in a else None
if '--rows' in a: del a[a.index('--rows'):a.index('--rows') + 2]
path, names = a[0], a[1:]
ox, mine = openpyxl.load_workbook(path, read_only=True, data_only=True), xlsx.load_workbook(path)
assert ox.sheetnames == mine.sheetnames, (ox.sheetnames, mine.sheetnames)
assert ox.active.title == mine.sheetnames[mine._active]
bad = 0
for name in names or ox.sheetnames:
    t = time.time()
    rows = 0
    for i, (x, y) in enumerate(itertools.zip_longest(itertools.islice(ox[name].iter_rows(values_only=True), n),
                                                     itertools.islice(mine[name].iter_rows(values_only=True), n)), 1):
        rows = i
        if x != y or [type(v) for v in x or ()] != [type(v) for v in y or ()]:
            bad += 1
            print('MISMATCH', name, 'row', i, '\n  openpyxl', x, '\n  xlsx    ', y); break
    print('%-30s %8d rows  %5.0fs' % (name, rows, time.time() - t), flush=True)
sys.exit('FAIL' if bad else None)
