# Known errors and how to fix them

A log of the problems we have hit while building and running Inventory Intelligence (2XL and OC Home). Each entry covers what you see, why it happens, and what to do. Newest first within each section.

Places referred to below:
- **Site**: https://2xlme.com/2xlpurchase/ (cPanel server, folder `public_html/2xlpurchase`)
- **Refresh log**: `onedrive-cache/auto-refresh.log` on the refresh PC (next to the repo)
- **Check report**: `onedrive-cache/check-report.txt` (2XL) and `onedrive-cache/oc/check-report.txt` (OC Home)

---

## Website and server

### Site will not open at all, but cPanel still works (9 to 11 Dec 2026)
- **What you see:** the browser can't connect, for both http and https. Then the connection opens and drops straight away. cPanel (port 2083) and SSH still work, and the domain still points to the server (67.23.235.254).
- **Cause:** a security update on the hosting server disabled the web-serving feature, so the web server stopped answering. Nothing in our code or data caused it. The server could not even load its own site from inside (localhost).
- **How to tell it's this:** `curl -v https://2xlme.com/` connects and then gets "Connection was reset" (or no answer). `git ls-remote cpanel refs/heads/master` still works.
- **Fix:** the hosting company or IT re-enables the web service and checks the firewall. Our account can't restart services. Pushes to cPanel still land while the site is down and show once it's back.
- **Message to send IT** (this is what pointed them to the fix in Dec 2026):

  > 2xlme.com (67.23.235.254): HTTP/HTTPS on ports 80 and 443 accept the connection and immediately reset it, including from the server itself (localhost). cPanel on 2083 and SSH work. Please check and restart the web server service and the firewall in front of it.

  It's worth mentioning any security update applied to the server just before the outage. That was the trigger this time.

### 403 Forbidden from outside the office
- **What you see:** every page returns 403 Forbidden.
- **Cause:** this is by design. IT's `public_html/2xlpurchase/.htaccess` only lets the office IP in (`Require all denied` / `Require ip ...`). It isn't in our repo.
- **Fix:** none needed. Open the site from the office network. Don't edit that file without IT's go-ahead.

### Pushing to cPanel "works" but nothing changes on the site
- **Cause:** the cPanel repo has `master` checked out, not `main`. A plain `git push cpanel main` only creates a branch.
- **Fix:** always use `git push cpanel main:master`. Then check that `git ls-remote cpanel refs/heads/master` equals `git rev-parse HEAD`.

### Testing on the server: curl gets "Killed"
- **Cause:** the account's jailshell kills curl and local PHP clients.
- **Fix:** test from the PC instead. For PHP, run `php -S` over an `ssh -L` tunnel.

### Admin can't sign in after a deploy
- **Cause:** the admin password hash is server-only, in `~/2xlpurchase-data/admin-pw.hash`. If it's missing, nobody can sign in as admin.
- **Fix:** create the hash on the server before deploying admin changes. Never put the real admin password in code.

---

## Automatic data refresh

### Refresh failed with "--biz takes oc" (11 Dec 2026)
- **What you see:** at 09:00 the log says `IMPORT FAILED`, preceded by `--biz takes oc`. The site keeps the previous data.
- **Cause:** a bug added on 10 Dec with the OC Home switch. The import passes `--biz 2xl` to its own reading step, and the new check only accepted `oc`.
- **Fix:** fixed in commit `38edce5`, which accepts `2xl` and `oc`. If anything changes in how the import starts, test a **full** run (`python tools/onedrive_import.py --no-download`), not just its parts.

### A failed refresh is not retried by itself
- **Cause:** after a download, `meta.json` already records that file's timestamp, so the next tick thinks nothing is new.
- **Fix:** after fixing the cause, run `python tools/onedrive_import.py --no-download` (add `--biz oc` for OC). Then commit `js/` / `oc/js/` and push. Alternatively, press **Refresh now** in the admin console.

### "STOP: ... is not in the OneDrive folder" or "sheet(s) missing"
- **Cause:** IT renamed or removed a file or sheet. The import finds them by exact name. For example, on 10 Dec 2026 `PO Logistic Status.xlsx` became `2XL-PO Logistic Status.xlsx`, plus a new `OC-PO Logistic Status.xlsx`.
- **Fix:** update the names at the top of `tools/onedrive_import.py`: `BOOK`, `LOGI`, `OC_LOGI`, `CDGSP`, `SALES_SHEETS` and `SHEETS`.

### "STOP: Sales: unknown store(s) [...]"
- **Cause:** a store code appears in the sales sheets that the app doesn't know. On 10 Dec 2026, OC's old years had BKOFD and OUTDR.
- **Fix:** decide with the business how the store counts. Then add it to `SALES_STORES_KNOWN` in `tools/derive.py` (there's a separate OC set), and give it a name in `SALES_STORE_NAMES` in `js/dashboard.js`.

### "STOP: Raw stock: unknown column(s)" or "missing column(s)"
- **Cause:** IT added, renamed or moved a stock column, often a new store. A renamed column would otherwise silently read as 0.
- **Fix:** add the column to the stock rules in `tools/stocklogic.py` (`STORES`, `DISPLAY`, `WH_OTHER`) and to `RAW_COLUMNS` (separate for OC). Then add it to the store lists in `js/app.js` if it is a shop.

### "STOP: ... row 4 should read PO No, Sataus, New ETD, New ETA"
- **Cause:** logistics changed the layout of their file (header row 4, columns B to E). A "-FNL" suffix on the headers is already accepted.
- **Fix:** ask logistics to restore the layout, or update the check in `read()` in `tools/onedrive_import.py`.

### "STOP: ... sales missing for <month>"
- **Cause:** a whole month is missing from the sales sheets. The running month is allowed to be missing for one country for a few days.
- **Fix:** ask IT to restore the month. Nothing is published until it's back.

### A check fails and the data is not published
- **Cause:** the build doesn't reconcile with the raw sheets (sales units, copied stock fields, duplicates).
- **Fix:** read the check report. Note that an early STOP never rewrites `check-report.txt`, so a passing report from an earlier run can sit there. Trust the STOP text in the log first.

### Refresh skipped: "uncommitted changes"
- **Cause:** `js/`, `oc/`, `index.html` or `refresh-log.json` has edits that haven't been committed. The refresh steps aside so it doesn't overwrite someone's work.
- **Fix:** commit or discard those edits.

### Status stuck on "Publishing", no runs for an hour
- **Cause:** the PC went to sleep or shut down mid-run and left a stale `auto-refresh.lock`.
- **Fix:** delete `onedrive-cache/auto-refresh.lock` and set the status back to idle.

### Missed morning refresh
- **Cause:** the PC was off or asleep during the window (07:30 to 09:00, 13:00 to 14:00).
- **Fix:** the task's "run when available" setting catches up once the PC is on. Otherwise use **Refresh now**.

### "ssh: Could not resolve hostname 2xlme.com" in the log
- **Cause:** the PC's internet or DNS dropped for a moment (seen 10 Dec 2026).
- **Fix:** none. The next tick retries.

---

## In the app

### Old data after a refresh
- **Cause:** the browser cached the previous data files.
- **Fix:** every data refresh stamps a new `?v=` version on the data files in `index.html`. Ask users to press Ctrl+R if the refresh pop-up tells them to.

### Pictures don't show when opening the app from the PC
- **Cause:** product images live only on the server (`img/`, not in git).
- **Fix:** none needed. They show on the live site.

### "Unexpected token '<'" in the browser console when opened from disk
- **Cause:** opened as a file (`file://`), PHP files like `po-data.php` aren't run, so the browser reads PHP source.
- **Fix:** harmless locally. On the server PHP runs normally.

### OC Home user lands on 2XL data
- **Cause:** the app picks the business from the browser's session storage at load. An OC sign-in reloads the page to load OC data. A browser that blocks storage can't keep that, so it stays on 2XL.
- **Fix:** allow site storage for 2xlme.com. Users added in the admin's User Access are 2XL unless they are marked as OC in `js/auth.js` (`biz: 'oc'`).

### Moving the site to another host with a file-size limit
- **Cause:** some hosts cap the size of one file (Cloudflare Pages: 25 MB). `js/data.js` was 38.8 MB in Oct 2026. The largest file is now about 12 MB (`js/data.js` and `js/sales-values.js`), so it fits today, but the data grows.
- **Fix:** check the largest file in `js/` and `oc/js/` against the new host's limit before moving.
