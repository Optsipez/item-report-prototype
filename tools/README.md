# Data import

Rebuilds the app's data files in `js/` from a "2XL Data" workbook. Not loaded by the app.

## OneDrive refresh (current source), `onedrive_import.py`

```
python tools/onedrive_import.py          # download from IT's OneDrive folder, build, copy into js/ (~8 min first run)
python tools/onedrive_import.py --no-download   # rebuild from the files already downloaded
```

Reads IT's Purchase_Planning folder through its share link, kept only in `../onedrive-link.txt` next to the repo (never commit it). Downloads go to `../onedrive-cache/`. The 2XL sheets of `OC_2XL_Purchase_Sales_Stock_Analysis.xlsx` and `PO Logistic Status.xlsx` are reshaped into the old "2XL Data" layout (see the script's docstring) and run through `stock_import.py`, so every rule below still applies. It also stops if a month of UAE or Oman sales is missing. GRN history starts in 2024 (IT's official backup); older receipts will come as a separate dump.

## Scheduled refresh, `auto_refresh.py`

Runs on the server since 23-Dec-2026, from cron every 15 min (UAE time), with the server's own Python 3.6 and nothing installed:

```
*/15 * * * * TZ=Asia/Dubai ONEDRIVE_LINK=$HOME/2xlpurchase-data/onedrive-link.txt SITE_2XL=$HOME/public_html/2xlpurchase SITE_OC=$HOME/public_html/ocpurchase LANG=en_US.UTF-8 PYTHONIOENCODING=utf8 PYTHONDONTWRITEBYTECODE=1 nice -n 19 python3 $HOME/2xlpurchase/tools/auto_refresh.py
```

It runs the code in `~/2xlpurchase`, the 2XL deploy's copy of `main`. It refreshes from 07:30 to 09:00 and from 13:00 to 14:00, and at other times only when the admin presses Refresh Data. Each run asks SharePoint whether the workbook or PO Logistic Status was saved since the last import. If so, it runs `onedrive_import.py`, which writes straight into the live site's `js/` (OC Home's: `ocpurchase/oc/js/`) once its checks pass. Either way, it runs `images_import.py`. A failed check publishes nothing, and the same file is not retried. The log is in `~/onedrive-cache/auto-refresh.log`, and a line starting `LIVE` means the update was published. The excel files are read by `xlsx.py`, a stand-in for openpyxl that uses only Python's own modules; `test_xlsx.py` compares the two on a PC that has openpyxl.

**The data files are not in git** (from 23-Dec-2026; `.gitignore`), so a code push never puts old data back, and GitHub holds code only. `oc/js/keep.js` must stay: the OC deploy deletes `js/<name>` for every `oc/js/*.js`, and with no file there that pattern would delete all of the OC site's `js/`. To work on a PC with real data, copy the files down from the server.

Signed-in users see a popup at the top right. "New data being refreshed" appears while a new file is imported. "Data refreshed" appears when it's live. The app reads this from `refresh-status.json` in each web folder. Each refresh also stamps a new `?v=` on the data scripts in both sites' `index.html`, so Ctrl+R can't load a cached copy.

## Product images, `images_import.py`

```
python3 tools/images_import.py   # new/changed pictures from OneDrive 2XL_Pics -> the site's img/ and js/img-index.js (on the server)
```

The pictures are named by item code. Each becomes `img/t/<code>.jpg` (96 px, used in the All Products Photo column and Trip Requirement) and `img/m/<code>.jpg` (480 px, used in Item Lookup; clicking any picture opens this one).

The pictures are made by ImageMagick (`convert`) on the server, straight into the site's `img/`, which is in `.gitignore`. The cPanel deploy only copies files, so it never deletes them. `js/img-index.js` lists which codes have a picture, also written on the server. Only new or changed pictures are downloaded, tracked in `onedrive-cache/img-manifest.json`; delete that file to make every picture again.

## Import checks

`stock_import.py` stops before building anything (`check_sources` in `derive.py`) when:
- a raw stock column is missing or new (`RAW_COLUMNS` in `stocklogic.py`). A new store or location is a new column: add it to the stock logic and the app first, then to the list.
- a column the Sales, GRN or PO sheets need is missing, or Logistics Status's columns have moved.
- the Sales sheets have an unknown store (`SALES_STORES_KNOWN` in `derive.py`).
- a Sales year is missing or empty. Every `Sales YYYY` sheet from 2024 on is read, so `Sales 2027` needs no code change; add it to the `merge_pkl.py` line.

`python tools/test_import_checks.py` tests them.

There is no reference workbook any more; the app's numbers are the only calculation. So every OneDrive build is also checked after it is built, before anything is copied into `js/` (`check()` in `onedrive_import.py`). If a check fails, js/ is not touched. These checks fail the refresh:
- **Sales units:** checked per item per month against the raw sales sheets, both in ITEMS + SALES_ONLY_ITEMS and in SALES_VALUES. The only slack is rounding on lines with a fractional quantity.
- **Copied fields:** Vendor Code, Description, L-Cost, Was, Now and Latest FOB must match the raw stock sheet item by item.
- **Basic consistency:** item codes are unique, no item is in both ITEMS and SALES_ONLY_ITEMS, and PO-Qty equals the sum of the open PO lines.

It also prints notes comparing the build with the previous data. Read them, but they don't stop the refresh:
- closed months whose sales changed
- item count, new items and gone items
- L-Cost moves over 50%
- plan code moves
- PO line count

The report is saved to `onedrive-cache/check-report.txt`. `--check-only [old-js-dir]` re-runs the checks on the last build.

## Stock (raw IT stock → app), `stock_import.py` + `stocklogic.py`

**Stock ledger (7-Dec-2026): the one source of stock.** `stock_import.py` writes `js/stock-ledger.js`: every raw item with stock anywhere (plus every kept item) × every stock column of the raw sheet (58 locations + M-Tot Pending Order Qty), raw qty with negatives, each location marked in or out of the app's SOH, each item with its status (Keep, Consignment, or the Action-3 that dropped it) and IT's U-SOH / M-SOH. `app.js` builds `BRANCH_BY_ITEM`, `SR_QTY_OMAN_BY_ITEM` and `NAV_STK_BY_ITEM` from it; they are no longer in `data.js`. Out of SOH: damaged (-DG), workshop, reserve, project, transit, SPA. The admin console's **Stock Ledger** page shows it by location and downloads it as Excel (Lines, Items, Locations). Any stock figure, on a page or in an answer, is a sum over these lines.

`stocklogic.py` is the workbook's **Stock SetUp** sheet done in code. From one raw IT stock row (the "Raw - Stock Data" layout) it works out:
- the stock rollups: U-WH Stk, U-Stores, U-PO, U-WH (Prj+Rvs+Exta), display, SOH TOT and Stock+PO Total
- **U-Lrcv**
- **Action-1/2/3/FINAL**
- the **2XL CPC correction**

Excel's quirks are kept on purpose; for example, the projects/reserve bucket takes the *first* positive location, not the sum. It was checked against every value Stock SetUp calculated, for all 29,514 items of the 22-Oct workbook, with no differences.

`stock_import.py` turns the raw stock into the app's items:
- **Which items:** only items with Action-FINAL = Keep-Fnl exist in the app (`ITEMS`).
- **Plan code:** "Current Plan Code" is the CPC correction, shown as **CPC**. Then, so sales sit under the same CPC as the stock (stock vs sale correction, 2026-11-12): **B → U**, and an **N** item that has sold → **A**. This applies to every item, kept or sales-only (sales-only items get the corrected CPC too). The import prints how many changed (22-Oct: 12,661 B → U, all no-stock items).
- **Lrcv Date:** U-Lrcv: a date, `New`, `No-Stk`, or 01-01-2015.
- **Lrcv Qty:** the GRN quantity on that date, otherwise IT's U-Purchase Quantity.
- **Prices:** IT's own values. **SOH:** built in app.js from the location columns, as before.
- **PO-Qty:** the total from the current `js/po-data.js`.
- **Sales:** taken from the sales workbook for **every** item. Items the stock rules drop still sell, so they go to `SALES_ONLY_ITEMS` (`sales-only.js`): attributes plus monthly sales. Dashboard sales figures add them in; stock figures don't.

It writes `data.js`, `item-attrs.js`, `branch-monthly.js`, `sales-info.js` (sales dates, yearly totals per item), `sales-values.js` (the sales history), `sales-dept.js` (Sales Dashboard), `store-sales.js` (search results: net sales and margin per item and store, from January last year), `sales-only.js`, `lead-times.js` (from GRN) and, when the sales lines carry a Date (OneDrive), `sales-weekly.js` (real Mon–Sun weekly sold per item and per store). `po-data.js` is left alone. GRN: the header row is found automatically (the 22-Oct sheet has a stale header in row 1) and the quantity is "Posted Quantity" (or "Quantity" in older files). "Actual P.O Qty" equals Posted Quantity on every 2024+ row and is not used.

```sh
python tools/dump.py "../2XL Data 22-Oct-26.xlsm" /tmp/x22.pkl     # newest workbook
python tools/dump.py "../2XL Data 25-Sep-26.xlsm" /tmp/x25.pkl     # older one (has Sales 2024/2025)
# one sales source: sheets can come from different workbooks (22-Oct's Sales 2024/2025 are empty)
python tools/merge_pkl.py /tmp/sales.pkl "Sales 2024=/tmp/x25.pkl" "Sales 2025=/tmp/x25.pkl" "Sales 2026=/tmp/x22.pkl" "GRN Data=/tmp/x22.pkl" "PO Data=/tmp/x25.pkl"
python tools/stock_import.py /tmp/x22.pkl "Raw - Stock Data" /tmp/sales.pkl js /tmp/out 2026-10-22 "2XL Data 22-Oct-26.xlsm" "22-Oct (Sales 2026, GRN) + 25-Sep (Sales 2024-25)" 2026-10-22
cp /tmp/out/*.js js/
```

Arguments, in order:
1. stock cache and sheet
2. sales cache
3. current `js/` folder (for PO quantities)
4. output folder
5. stock date
6. stock source name
7. sales source name
8. sales date

The sales date becomes `SALES_AS_OF`. The app shows it separately from the stock date (`STOCK_AS_OF`) and the PO date (`DATA_AS_OF`).

`merge_pkl.py` stops with an error if a sheet you name is empty, so an empty sheet can't silently wipe history.

**Lrcv Date / Qty** (replaces U-Lrcv). Each step applies only if the one before found nothing:
1. **CPC N:** `New Launch`, qty 0.
2. **GRN:** the latest day an item was received (all that day's lines added up) with at least the category's minimum (`grn_min`, 2026-11-12): Furniture, Office Furniture and Kids Furniture **7+** ("more than 6"); Accessory and the other Kids departments **15+** ("more than 14"); everything else 5+. If no day reaches it, use the latest day. (22-Oct: changed 41 items from the old flat 5.)
3. **No GRN record:** IT's U-Last Purchase Date, else U-Last Purchase Date Old. The transfer dates are never used, because a recent transfer would look like a fresh receipt and break the ageing. The qty is the item's current SOH, set by the app.
4. **Nothing at all:** 01-01-2015, qty = SOH.

`Lrcv Src` records the source. The app colours steps 3 and 4 (`lrcv-est`), since those dates aren't real GRN receipts.

**POs** (`pologic.py`, the PO Data sheet's formulas) are rebuilt whenever the sales cache has **PO Data**. The SetUp status table is built into `pologic.py` (`SETUP_STATUS` -- edit it there if SetUp changes). Without a **Logistics Status** sheet the import warns and treats every line as Pending on IT's own dates. With no PO Data sheet it warns and keeps `js/po-data.js` as it is. It also works out S-Yr / S-Mon / Mon-Year (PO Data H:J, the month buckets for a PO month-on-month report); the app does not use them yet.
- **Status:** the Logistics Status entry (PO numbers cleaned of split-shipment suffixes like PO-20453-2), mapped through SetUp D:G (Under Proces / Short Ship / Next Booking → Pending; no entry → Pending).
- **Fnl ETD:** logistics' New ETD, else Revised Ship Date, else Ship Date.
- **Fnl ETA:** logistics' New ETA, else Arrival Date.
- **CPC:** the corrected stock CPC, else the PO's own.
- **Tot Order Cost AED** (FOB Cost LCY × PO Qty) is still stored as the 10th field of each `PO_LINES` row, but no page uses it any more. Since 7-Dec-2026 PO Cost on SIM PIM and the Sales Dashboard is PO Qty × the FOB in AED, always FOB (never landed), no × 1.25, decimals kept (`fobAed` in js/app.js, `simPO` in js/dashboard.js). Fields 11 and 12 are the PO line's own FOB Cost and currency, shown as Unit Cost on PO Data.

Checked against all 4,185 lines of the 22-Oct workbook: identical, except 7 lines whose CPC is deliberately the corrected one (N → A). Cancelled POs stay listed, but don't count as open PO quantity. The PO date is the last (10th) argument.

```sh
python tools/merge_pkl.py /tmp/sales.pkl "Sales 2024=/tmp/x25.pkl" "Sales 2025=/tmp/x25.pkl" "Sales 2026=/tmp/x22.pkl" "GRN Data=/tmp/x22.pkl" "PO Data=/tmp/x22.pkl" "Logistics Status=/tmp/x22.pkl" "SetUp=/tmp/x22.pkl"
python tools/stock_import.py /tmp/x22.pkl "Raw - Stock Data" /tmp/sales.pkl js /tmp/out 2026-10-22 "2XL Data 22-Oct-26.xlsm" "2XL Data 22-Oct-26.xlsm (Sales 2024-25 from 25-Sep)" 2026-10-22 2026-10-22
```

It prints the counts: kept, dropped, sales-only, and the Action-3 breakdown. Compare them with the workbook's own pivot.

**Note:** `build_js.py` (below) predates this. It rewrites `data.js` from the *current* items, so for a sales or PO refresh run `stock_import.py` again with the new sales workbook rather than `build_js.py`'s data.js. `build_js.py` is still the way to rebuild `po-data.js` / `lead-times.js`.

## Sales, GRN and PO (older full refresh), `build_js.py`

| Script | What it does |
|---|---|
| `dump.py` | Reads every sheet of a workbook into a `.pkl` cache. This is the slow step, about 10 min per file. |
| `derive.py` | Builds the GRN, PO and sales-derived data: monthly sold/received, branch sales, PO lines/dates/shipping, lead times. |
| `salesval.py` | Builds the sales values for Discount Banding: qty, COGS, RSP, net and discount per item, month, actual discount band and consignment flag. |
| `build_js.py` | Writes `data.js`, `branch-monthly.js`, `po-data.js`, `lead-times.js` and `sales-values.js`. |

**Stock Data is never re-read.** Every stock field already in `js/data.js` (item list, prices, SOH, branch stock, Lrcv, PO-Qty, …) is kept as it is. A workbook with a new Stock sheet needs its own stock import, which doesn't exist yet. `item-attrs.js` is also stock-derived and is not touched.

`derive.py` was checked to reproduce the 16-Sep data exactly. The rules it encodes:
- Quantities round to 0 decimals and prices to 2, Excel-style (`xl_round`).
- Lead times: only receipts 7–400 days after the order; medians rounded half up.
- PO descriptions: double spaces collapsed.
- Ports: uppercase.

## Refresh

Needs Python 3 with `openpyxl` (`dump.py` only). Run from the project root, and keep the `.pkl` files outside the project (they're large).

```sh
# 1. cache the new workbook (and the workbook the stock comes from, if it isn't cached already)
python tools/dump.py "../2XL Data 25-Sep-26.xlsm" /tmp/x25.pkl
python tools/dump.py "../2XL Data 16-Sep-26.xlsx" /tmp/x16.pkl

# 2. build into a scratch folder:
#    new workbook, current js dir, out dir, as-of date, source name, stock workbook
mkdir /tmp/out
python tools/build_js.py /tmp/x25.pkl js /tmp/out 2026-09-25 "2XL Data 25-Sep-26.xlsm" /tmp/x16.pkl

# 3. check the printed counts, then copy over and test the app
cp /tmp/out/*.js js/
```

`build_js.py` prints the counts: items, sales-values items, last sales month, consignment items, PO lines and lead-time vendors. A sudden drop in any of them means the workbook's columns changed.

Column names it relies on:
- **Sales:** `Item No`, `Year Name`, `Month Name`, `Store No`, `Territorry`, `Tot Sold Quantity`, `Tot Sales Cost`, `Tot RSP`, `Tot NET`, `Tot Discount Amount`, `Cons. Status`
- **GRN:** `SKU`, `GRN DATE`, `Order Date`, `Quantity`
- **PO:** see `derive.py`

## Sign-in locations (User Access)

`access.php` turns each sign-in's internet address into a country and emirate/state using DB-IP's free **IP to City Lite** database (CC BY 4.0, free for business use, credited on the User Access screen). It lives on the server outside the web folder, in `/home/a2xlmec/2xlpurchase-geo/`. DB-IP publishes a new file on the 1st of each month; refreshing it now and then keeps places accurate:

```bash
curl -O https://download.db-ip.com/free/dbip-city-lite-YYYY-MM.csv.gz
python tools/geo_build.py dbip-city-lite-YYYY-MM.csv.gz /tmp/geo   # prints ranges, places and two test lookups
scp /tmp/geo/ipv4.bin /tmp/geo/locs.json cpanel-2xl:2xlpurchase-geo/
```

## PO uploads from the app (admin)

Admin's **Upload PO Data** takes the PO Data sheet (IT) and the Logistics Status sheet (logistics), together or apart, and `po-upload.php` works out the PO lines the way `pologic.py` does. Everything is kept in `/home/a2xlmec/2xlpurchase-data/` on the server, outside the web folder and **not in git**: `po-data.js`, `po-raw.json` (the last copy of each sheet), `upload-pw.hash`, and `.prev` copies for Undo.

Admin's **Upload CDGSP** takes the Option CDGSP sheet (benchmark options per PUDA) for the Option Count page. `js/option-upload.js` finds the "PUDA Code" header and the benchmark column (a header with "Bench" in it, else column O), and `option-upload.php` keeps the rows in `2xlpurchase-data/option-bench.json` (with a `.prev` copy for Undo), behind the same upload password. Option Count matches on PUDA Code, else on PUDA name without the category letter in front.

- The app loads `po-data.php`, which serves the upload unless `js/po-data.js` has a later `DATA_AS_OF`. So a deploy can't overwrite an upload, and a newer full import takes over from it.
- Before a full import, copy the live data down if GitHub should have it: `scp cpanel-2xl:2xlpurchase-data/po-data.js js/po-data.js`.
- PO Qty on All Products is worked out from `PO_LINES` when the app loads. An item on a PO but not in the stock data only appears there after the next full import.
