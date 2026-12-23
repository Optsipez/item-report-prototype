# Inventory Intelligence

Stock, sales and purchasing reports for the buying and management teams of
**2XL** and **OC Home**. It is one web app for both businesses: a sign-in loads
that business's data.

- **Live:** 2XL at https://2xlme.com/2xlpurchase/, OC Home at
  https://2xlme.com/ocpurchase/ (office network only; IT's `.htaccess` on the
  server blocks other addresses). The address decides the business; a sign-in
  or switch to the other business opens the other site.
- **Data:** refreshed automatically from IT's OneDrive workbooks twice a day
- **Stack:** plain HTML, CSS and JavaScript, plus a few small PHP files on the
  server. There is no build step, no npm and no framework.

---

## Pages

Pages are listed in the left sidebar. `Ctrl+K` searches them, and any page can
be pinned to Favourites. The admin decides who sees each page, table and column
(admin console → Page Access).

| Group | Page | What it's for |
|---|---|---|
| Overview | **Stock Dashboard** | What needs attention: reorder now, out of stock with no PO, late POs, overstock, rising and falling items, POs landing soon, discount banding |
| Sales & Performance | **Sales Dashboard** | Sales by month and department, sales against stock, and stores month on month. Buyers don't see COGS or margin in AED |
| | **Sales Summary** | The furniture sales report's Summary sheet, by store |
| | **Compare** | Up to 6 departments, vendors, items and so on against each other, over any months: what moved net sales and the biggest movers |
| Products & Catalogue | **All Products** | Every item in one grid: monthly sold and received, AVG, stock cover, POs. Has filters and Excel export |
| | **Pictures** | The catalogue as pictures, with stock and prices |
| | **Item Lookup** | One item in depth: prices, stock by branch, open POs |
| | **Product Review** | Last receipt against sold since then, with Excel export |
| | **Range Name Checker** | Check a new range name against every name in use, claim it, and get name ideas; the admin adds or removes many at once |
| Planning & Purchasing | **SIM PIM Summary** | Months of stock cover (SIM) and PO cover (PIM) by category, department and PUDA |
| | **Option Count** | Options in stock per PUDA against the CDGSP benchmark |
| | **PO Data** | Every PO line with status and dates; click a PO to see its detail page |
| | **Trip Requirement** | Sell-through for a vendor's items before a supplier trip, with Excel and PDF export |
| Operations & Tools | **CPC Corrections** | Daily list of plan-code corrections (shown to a few IDs only) |

The **admin** gets a separate console (`js/admin.js`) instead of the report
pages. Its sections are Overview, Users, Page Access, Activity Log, Sign-ins,
PO Data and Option CDGSP (uploads), Refresh Data, Data Changes, Stock Ledger
and Missing Pictures.

---

## How it fits together

```
IT's OneDrive workbooks
      │   tools/onedrive_import.py   (reads, checks, builds)
      ▼
js/*.js  (2XL)   oc/js/*.js  (OC Home)     ← generated data, committed to git
      │   git push
      ▼
GitHub (main)  ──git push cpanel main:master──────►  cPanel  →  public_html/2xlpurchase (no oc/)
               ──git push cpanel-oc main:master───►  cPanel  →  public_html/ocpurchase (oc/ data only)
```

- **The data files are generated; don't edit them by hand.** `data.js` (items),
  `sales-*.js`, `stock-ledger.js`, `po-data.js` and the rest are written by the
  import. `tools/README.md` explains every step and every check.
- **The refresh** (`tools/auto_refresh.py`) runs every 15 minutes from 07:30 to
  09:00 and from 13:00 to 14:00 (UAE time). It runs only when IT has saved a new
  file. When the checks pass, it writes the data straight into both live sites.
  The admin can also start one with **Refresh Data**. It runs on the server
  (cron, since 23-Dec-2026); `tools/README.md` has the cron line.
- **The data files are not in git.** They exist only on the server (and on a PC
  only if you copy them down). Code pushes never touch them.
- **Which business:** the sign-in stores `biz` in `sessionStorage`
  (`empSession`). `index.html` then loads `js/` for 2XL or `oc/js/` for OC Home,
  and `app.js` reads `BIZ` / `IS_OC`.
- **Kept on the server only, never in git:**
  - product pictures (`img/`, made by `tools/images_import.py`)
  - the data files (`js/data.js` and the rest, `oc/js/*.js` except `keep.js`) and `refresh-log.json`
  - everything under `~/2xlpurchase-data/`: PO and CDGSP uploads, range names,
    user access, the activity log, and the admin password hash

---

## Files

| Path | What it is |
|---|---|
| `index.html` | All page markup and the data-loading order |
| `css/styles.css` | All styling; design tokens are at the top |
| `js/app.js` | Core: routing, All Products, Item Lookup, Pictures, Product Review, Trip Requirement, PO Data, shared formulas |
| `js/dashboard.js` | Stock Dashboard, Sales Dashboard, Sales Summary, Compare, SIM PIM Summary, Option Count, CPC Corrections |
| `js/auth.js` | Sign-in, user list, Page Access, the refresh pop-up |
| `js/admin.js` | Admin console |
| `js/nav.js` | Sidebar, favourites, `Ctrl+K` page search |
| `js/range-names.js`, `js/range-name-ideas.js` | Range Name Checker and its pool of name ideas |
| `js/po-upload.js`, `js/option-upload.js` | Admin upload screens for PO Data and CDGSP |
| `js/vendor/` | SheetJS (Excel export) and jsPDF (PDF export) |
| `*.php` | Server endpoints, PHP 5.6: `access.php` (sign-in, user access, refresh requests), `activity.php` (activity log), `po-data.php` + `po-upload.php`, `option-upload.php`, `range-names.php` |
| `tools/` | Python import and refresh scripts ([tools/README.md](tools/README.md)) |
| `oc/js/` | OC Home's generated data |
| `.cpanel.yml` | What cPanel runs after a push: copies the repo into `public_html/2xlpurchase`, or `public_html/ocpurchase` for the `ocpurchase` repo |
| [KNOWN-ERRORS.md](KNOWN-ERRORS.md) | Problems seen so far, how to recognise each one, and the fix |

---

## Where the business rules live

The app is the only calculation; there is no reference Excel to check against.
Each rule has a comment next to it in the code.

| Rule | Where |
|---|---|
| Which items exist (Action-FINAL = Keep-Fnl), CPC correction, Lrcv date/qty | `tools/stocklogic.py`, `tools/stock_import.py` |
| AVG (`U-FNL AVG`, 13-month window; new items from PO Qty) | `avgFnl`, `itemAvg` in `js/app.js` |
| Months of cover on All Products: SIM = SOH ÷ AVG, PIM = PO Qty ÷ AVG (fields SM and PM) | `monthsOfCover` in `js/app.js` |
| SIM PIM page: cover from average sales over the chosen months | `simCompute` in `js/dashboard.js` |
| Recovery % (SOH ≥ Lrcv Qty → 0%, else Sold ÷ Lrcv Qty) | `recoveryPct` in `js/app.js` |
| PO cost (FOB in AED) and All Products L-Cost (landed, else FOB × 1.25) | `fobAed`, `poUnitCost` in `js/app.js` |
| Excel-style rounding | `excelRound` in `js/app.js`, `xl_round` in `tools/derive.py` |
| PO status, ETD and ETA | `tools/pologic.py` (import) and `po-upload.php` (upload) |

---

## Running it locally

Open `index.html` in a browser. It works straight from disk (`file://`).

- Employee sign-in and the report pages work.
- These need the live server: the admin console, uploads, the Range Name
  Checker and pictures. The PHP files don't run from disk, so `Unexpected token
  '<'` in the console is expected.

## Deploying

1. Commit, then `git push origin main`.
2. To publish: `git push cpanel main:master` (2XL) and
   `git push cpanel-oc main:master` (OC Home,
   `ssh://cpanel-2xl/home/a2xlmec/ocpurchase`). It has to be `main:master`; a
   plain push only creates a branch on cPanel.
3. Check that `git ls-remote cpanel refs/heads/master` (and `cpanel-oc`)
   equals `git rev-parse HEAD`.

Data refreshes do steps 1 and 2 on their own. If something goes wrong, see
[KNOWN-ERRORS.md](KNOWN-ERRORS.md).
