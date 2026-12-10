"""Sales values per item x month x actual-discount band x consignment, from a
parsed workbook. Band = Tot Discount Amount / Tot RSP on each sales line, using
the same thresholds as the Dashboard's DASH_DISC_BANDS (dashDiscBand)."""
import collections
from derive import sheet, s, num, MON, sales_years
from stocklogic import xl_round, BIZ

# Oman's MOMAN lines are in OMR: cost, RSP, NET and discount become AED here (user, 01-Dec-2026: 1 OMR = 9.6 AED).
# OMNWEB (Oman online) is already in AED and is NOT converted (user, same day). Quantities and bands (a ratio)
# are unchanged. A new Oman store must be decided here too (derive.check_sources stops on unknown stores).
OMR_STORES, OMR_TO_AED = {'MOMAN'}, 9.6
def aed(r, ix): return OMR_TO_AED if s(r[ix['Store No']]) in OMR_STORES else 1

BANDS = ['No Price', '0-10%', '11-20%', '21-30%', '31-40%', '41-50%', '51-60%', '61-70%', '71-80%', 'Above 80%']
def band(disc, rsp):
    if rsp == 0: return 0
    d = disc / rsp   # a return has negative RSP and discount: same ratio as the sale it reverses
    for i, cut in enumerate((0.104, 0.204, 0.304, 0.404, 0.504, 0.604, 0.704)):
        if d < cut: return i + 1
    return 8 if d <= 0.80401 else 9

def till_day(r, ix, ly):
    """ly = (monthIdx, day): is this line in that month, on or before that day?
    For Compare's like for like on a running month: same month last year, to the same day."""
    if not ly: return False
    ym = (int(s(r[ix['Year Name']])) - 2024) * 12 + MON.index(s(r[ix['Month Name']]))
    d = r[ix['Date']]
    return ym == ly[0] and hasattr(d, 'day') and d.day <= ly[1]

def sales_values(D, item_codes, ly=None):
    """-> (item -> rows, last monthIdx, item -> last-year-till-day rows [band, cons, qty, cost, rsp, net, disc])."""
    agg = collections.defaultdict(lambda: [0.0, 0.0, 0.0, 0.0, 0.0])   # (item, ym, band, cons) -> qty, cost, rsp, net, disc
    lagg = collections.defaultdict(lambda: [0.0, 0.0, 0.0, 0.0, 0.0])  # (item, band, cons) -> same, last year to the day
    last_month = 0
    for y in sales_years(D):
        ix, rows = sheet(D, 'Sales ' + y)
        for r in rows:
            c = s(r[ix['Item No']])
            if not c or c not in item_codes: continue
            ym = (int(s(r[ix['Year Name']])) - 2024) * 12 + MON.index(s(r[ix['Month Name']]))
            rsp, k = num(r[ix['Tot RSP']]), aed(r, ix)
            b, cons = band(num(r[ix['Tot Discount Amount']]), rsp), 1 if s(r[ix['Cons. Status']]).lower() == 'yes' else 0
            f = (num(r[ix['Tot Sold Quantity']]), num(r[ix['Tot Sales Cost']]) * k, rsp * k, num(r[ix['Tot NET']]) * k, num(r[ix['Tot Discount Amount']]) * k)
            for a in [agg[(c, ym, b, cons)]] + ([lagg[(c, b, cons)]] if till_day(r, ix, ly) else []):
                for i, v in enumerate(f): a[i] += v
            last_month = max(last_month, ym)
    out, lyt = collections.defaultdict(list), collections.defaultdict(list)
    for (c, ym, b, cons), a in agg.items():
        out[c].append([ym, b, cons, xl_round(a[0])] + [xl_round(v, 2) for v in a[1:]])
    for (c, b, cons), a in lagg.items():
        lyt[c].append([b, cons, xl_round(a[0])] + [xl_round(v, 2) for v in a[1:]])
    return out, last_month, lyt

def dept_store_months(D, ly=None):
    """Sales per department x store x month, every line on the Sales sheets: the Sales Dashboard's data.
    Also -> [dept, store, ...same figures] for last year to the day (see till_day)."""
    depts, stores = {}, {}
    agg, lagg = (collections.defaultdict(lambda: [0.0, 0.0, 0.0, 0.0, 0.0]) for _ in range(2))   # cost, rsp, net, consignment cost, consignment net
    for y in sales_years(D):
        ix, rows = sheet(D, 'Sales ' + y)
        for r in rows:
            dk = (s(r[ix['Category Code']]), s(r[ix['Category Desc']]), s(r[ix['Department Code']]), s(r[ix['Department Desc']]))
            d, st = depts.setdefault(dk, len(depts)), stores.setdefault(s(r[ix['Store No']]), len(stores))
            ym = (int(s(r[ix['Year Name']])) - 2024) * 12 + MON.index(s(r[ix['Month Name']]))
            k = aed(r, ix)
            for a in [agg[(d, st, ym)]] + ([lagg[(d, st)]] if till_day(r, ix, ly) else []):
                a[0] += num(r[ix['Tot Sales Cost']]) * k; a[1] += num(r[ix['Tot RSP']]) * k; a[2] += num(r[ix['Tot NET']]) * k
                if s(r[ix['Cons. Status']]).lower() == 'yes': a[3] += num(r[ix['Tot Sales Cost']]) * k; a[4] += num(r[ix['Tot NET']]) * k
    rnd = lambda a: [xl_round(v, 2) for v in (a if a[3] or a[4] else a[:3])]
    return list(depts), list(stores), [[*k, *rnd(a)] for k, a in agg.items()], [[*k, *rnd(a)] for k, a in lagg.items()]

# Sales Summary's GP% (user's "2XL FURNITURE SALES REPORT 2026", 10-Dec-2026): the sheet types in one GP% a
# day and averages the days. It works out exactly as 1 - cost / net over the UAE stores (Oman's MOMAN and
# OMNWEB left out) without consignment lines, so the build keeps those two sums per day.
GP_LEAVE_OUT = {'MOMAN', 'OMNWEB'}
if BIZ == 'oc': GP_LEAVE_OUT = {'OMNWEB'}   # OC Home (user, 10-Dec-2026)
def daily_gp(D):
    """-> {'YYYY-MM-DD': [net, cost]}, UAE stores, consignment lines left out, every day on the Sales sheets."""
    agg = collections.defaultdict(lambda: [0.0, 0.0])
    for y in sales_years(D):
        ix, rows = sheet(D, 'Sales ' + y)
        for r in rows:
            d = r[ix['Date']]
            if not hasattr(d, 'strftime') or s(r[ix['Store No']]) in GP_LEAVE_OUT or s(r[ix['Cons. Status']]).lower() == 'yes': continue
            a = agg[d.strftime('%Y-%m-%d')]; a[0] += num(r[ix['Tot NET']]); a[1] += num(r[ix['Tot Sales Cost']])
    return {k: [xl_round(a[0], 2), xl_round(a[1], 2)] for k, a in sorted(agg.items())}
