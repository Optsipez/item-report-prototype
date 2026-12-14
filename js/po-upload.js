/* ============================================================
   UPLOAD PO DATA (admin only, from the home screen). Takes a spreadsheet with
   a PO Data sheet (from IT), a Logistics Status sheet (from the logistics
   team), or both, and finds which is which by its headers. Reads it here in
   the browser and sends plain rows to po-upload.php, which works out the PO
   lines and puts them live; the sheet not sent stays as last uploaded.
   ============================================================ */
const PO_UP_URL = 'po-upload.php' + (IS_OC ? '?biz=oc' : ''), PO_UP_MAX_MB = 60;   // OC Home keeps its own upload (14-Dec-2026)
// OC's PO sheet names two columns its own way (as tools/onedrive_import.py's PO_RENAME)
const PO_UP_ALIAS = { 'Item Category': 'Category Desc', 'Item Department': 'Department Desc' };
const PO_UP_COLS = { po: 'PO No', item: 'Item Code', desc: 'Description', qty: 'PO Qty', created: 'PO Creation Date', ship: 'Ship Date', rev: 'Revised Ship Date', arr: 'Arrival Date',
  fob: 'FOB Cost LCY', plan: 'Current Plan Code', vendor: 'Vendor Code', dept: 'Department Desc', cat: 'Category Desc', terr: 'Territorry', cont: 'Container Size', porto: 'Port Origin', portd: 'Port Of Discharge' };
const PO_UP_DATES = ['created', 'ship', 'rev', 'arr'];
const poUpText = v => v == null ? '' : String(v).trim();
// A date cell is an Excel day number; 0 or blank means no date. Text is counted so the preview can warn.
const poUpDate = (v, bad) => {
  if(typeof v === 'number') return v > 0 ? new Date(Date.UTC(1899, 11, 30) + v * 864e5).toISOString().slice(0, 10) : null;
  if(poUpText(v)) bad.n++;
  return null;
};
const poUpNum = v => typeof v === 'number' ? v : poUpText(v) !== '' && isFinite(Number(v)) ? Number(v) : null;
function poUpReadSheets(wb){
  const out = { missing: [] }, bad = { n: 0 };
  let plan = null;
  wb.SheetNames.forEach(name => {
    const rows = XLSX.utils.sheet_to_json(wb.Sheets[name], { header: 1, raw: true, defval: null, blankrows: true });
    // headers may end in "-FNL" (logistics renamed theirs that way on 24-Nov-26)
    const hdr = r => (r || []).map(v => { const t = poUpText(v).replace(/-FNL$/i, ''); return PO_UP_ALIAS[t] || t; });
    const headAt = test => { for(let i = Math.min(4, rows.length - 1); i >= 0; i--) if(test(hdr(rows[i]))) return i; return -1; };
    const poAt = headAt(h => h.includes('PO No') && h.includes('PO Qty'));
    if(poAt >= 0 && !out.po){
      const h = hdr(rows[poAt]), ix = {};
      Object.keys(PO_UP_COLS).forEach(k => { ix[k] = h.indexOf(PO_UP_COLS[k]); if(ix[k] < 0) out.missing.push(PO_UP_COLS[k]); });
      if(out.missing.length) return;
      // CPC: the item's corrected stock CPC, else the PO's own
      if(!plan){ plan = {}; ITEMS.concat(SALES_ONLY_ITEMS).forEach(it => { plan[it['Item Code']] = dashPlan(it); }); }
      out.po = rows.slice(poAt + 1).filter(r => r && poUpText(r[ix.po])).map(r => {
        const o = {};
        ['po', 'item', 'desc', 'vendor', 'dept', 'cat', 'terr', 'cont', 'porto', 'portd'].forEach(k => { o[k] = poUpText(r[ix[k]]); });
        PO_UP_DATES.forEach(k => { o[k] = poUpDate(r[ix[k]], bad); });
        o.qty = poUpNum(r[ix.qty]); o.fob = poUpNum(r[ix.fob]);
        o.cpc = plan[o.item] || poUpText(r[ix.plan]);
        return o;
      });
      out.poSheet = name; out.poHead = poAt + 1;
      return;
    }
    // Logistics Status: PO No, Sataus, New ETD, New ETA side by side, wherever PO No is
    // (column A in the old layout, B since "CHK Rem" came first); Correction 7 columns
    // after PO No when the sheet still has it (the old layout's column H).
    const logCol = h => { const c = h.indexOf('PO No'); return c >= 0 && /^(sataus|status)$/i.test(h[c + 1] || '') && h[c + 2] === 'New ETD' && h[c + 3] === 'New ETA' ? c : -1; };
    const logAt = headAt(h => logCol(h) >= 0);
    if(logAt >= 0 && !out.log){
      const h = hdr(rows[logAt]), c = logCol(h), corr = h[c + 7] === 'Correction' ? c + 7 : -1;
      out.log = rows.slice(logAt + 1).filter(r => r && poUpText(r[c])).map(r => [poUpText(r[c]), poUpText(r[c + 1]), poUpDate(r[c + 2], bad), poUpDate(r[c + 3], bad), corr < 0 ? null : poUpNum(r[corr])]);
      out.logSheet = name; out.logHead = logAt + 1; out.logCol = XLSX.utils.encode_col(c);
    }
  });
  out.badDates = bad.n;
  return out;
}
// Checks on what was read (26-Nov-2026): counts and a few examples of anything odd, for the
// warnings before upload. None of these stop the upload; they tell you what to look at.
function poUpValidate(read){
  const w = [], ex = (list, f) => list.slice(0, 3).map(f).join(', ') + (list.length > 3 ? '…' : '');
  if(read.po){
    const noItem = read.po.filter(r => !r.item), noQty = read.po.filter(r => !(r.qty > 0)), noFob = read.po.filter(r => !(r.fob > 0));
    const seen = {}, dup = []; read.po.forEach(r => { const k = r.po + '|' + r.item; if(seen[k]) dup.push(r); seen[k] = 1; });
    if(noItem.length) w.push(noItem.length + ' PO line(s) have no item code (' + ex(noItem, r => r.po) + ').');
    if(noQty.length) w.push(noQty.length + ' PO line(s) have no quantity or zero (' + ex(noQty, r => r.po + ' / ' + r.item) + ').');
    if(dup.length) w.push(dup.length + ' PO line(s) repeat the same PO and item (' + ex(dup, r => r.po + ' / ' + r.item) + '); all are kept, so the quantities add up.');
    if(noFob.length) w.push(noFob.length + ' PO line(s) have no FOB cost, so they add nothing to PO Cost (' + ex(noFob, r => r.po + ' / ' + r.item) + ').');
  }
  if(read.log){
    const noSt = read.log.filter(r => !r[1]), seen = {}, dup = []; read.log.forEach(r => { if(seen[r[0]]) dup.push(r); seen[r[0]] = 1; });
    if(noSt.length) w.push(noSt.length + ' logistics row(s) have no status (' + ex(noSt, r => r[0]) + ').');
    if(dup.length) w.push(dup.length + ' PO(s) appear more than once in the logistics sheet; the first row counts (' + ex(dup, r => r[0]) + ').');
  }
  if(read.badDates) w.push(read.badDates + ' date cell(s) are text, not real dates, and were left blank.');
  return w;
}
// The first few records found, so you can see the file was read the right way round
function poUpPreview(read){
  const t = (head, rows) => '<div class="po-up-prev"><table class="po-up-table"><thead><tr>' + head.map(h => '<th>' + h + '</th>').join('') + '</tr></thead><tbody>' + rows.map(r => '<tr>' + r.map(v => '<td>' + dashEsc(v == null || v === '' ? '—' : v) + '</td>').join('') + '</tr>').join('') + '</tbody></table></div>';
  return (read.po ? '<p class="po-up-sub">PO Data, first ' + Math.min(6, read.po.length) + ' of ' + read.po.length.toLocaleString('en-US') + ' lines</p>' + t(['PO', 'Item', 'Description', 'Qty', 'FOB', 'Ship date'], read.po.slice(0, 6).map(r => [r.po, r.item, String(r.desc).slice(0, 34), r.qty, r.fob, r.ship])) : '') +
    (read.log ? '<p class="po-up-sub">Logistics Status, first ' + Math.min(6, read.log.length) + ' of ' + read.log.length.toLocaleString('en-US') + ' rows</p>' + t(['PO', 'Status', 'New ETD', 'New ETA'], read.log.slice(0, 6).map(r => r.slice(0, 4))) : '');
}
/* For whoever does the upload next: the header row and first line of each sheet,
   copied from the real files of 24-Nov-26. */
const PO_UP_EXAMPLE = (() => {
  const t = (head, row) => '<div class="po-up-eg-wrap"><table class="po-up-eg-table"><thead><tr>' + head.map(h => '<th>' + h + '</th>').join('') +
    '</tr></thead><tbody><tr>' + row.map(v => '<td>' + v + '</td>').join('') + '</tr></tbody></table></div>';
  return '<details class="po-up-eg"><summary>What the sheets should look like</summary>' +
    '<p><b>PO Data (from IT)</b>: the header row first, one line per PO line below it. These 17 columns must be there with exactly these names; ' +
    'the order does not matter and any other columns are ignored. Dates must be real Excel dates, not text.</p>' +
    t(Object.values(PO_UP_COLS),
      ['PO-23270', '129022', 'Blanes Console 200X50X80 Brown/Grey', '30', '12-Nov-26', '27-May-27', '(blank)', '26-Jun-27', '1146.288', 'A', 'V0740', 'Living', 'Furniture', 'UAE', '3X40HQ', 'ID110-SHJ', 'SHARJAH']) +
    '<p><b>Logistics Status (from logistics)</b>: PO No, Sataus, New ETD, New ETA next to each other in that order, header within the first 5 rows ' +
    '(the file has it in row 4, with the file date above). Names may end in "-FNL"; other columns are ignored.</p>' +
    t(['CHK Rem', 'PO No-FNL', 'Sataus-FNL', 'New ETD-FNL', 'New ETA-FNL'], ['8', 'PO-20155', 'In Transit', '23-Nov-26', '23-Jan-27']) +
    '</details>';
})();
function openPoUpload(){
  const overlay = document.getElementById('poUpOverlay'), $ = id => document.getElementById(id);
  const body = $('poUpBody'), err = $('poUpError');
  $('poUpTitle').textContent = 'Upload PO Data';
  $('poUpSub').textContent = 'PO Data from IT and Logistics Status from logistics, each when it comes.';
  const say = (msg, ok) => { err.textContent = msg; err.classList.toggle('ok', !!ok); };
  const money = v => Math.round(v).toLocaleString('en-US');
  const when = t => t ? new Date(t).toLocaleString('en-GB', { day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' }) : '';
  const post = obj => fetch(PO_UP_URL, { method: 'POST', cache: 'no-store', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(obj) })
    .then(r => r.json()).then(j => { if(j.error) throw new Error(j.error); return j; });
  let read = null, fileName = '', status = null;
  const payload = action => {
    const p = { password: $('poUpPw').value, action };
    if(read.po) p.po = { name: fileName, asOf: $('poUpAsOf').value, rows: read.po };
    if(read.log) p.log = { name: fileName, rows: read.log };
    return p;
  };
  // What is live now: the last upload of each file, and whether the automatic import is newer
  const statusLine = () => {
    if(!status) return '';
    const autoPo = typeof DATA_AS_OF !== 'undefined' && (!status.po || DATA_AS_OF > status.po.asOf) ? DATA_AS_OF : null;
    const autoLog = typeof LOGISTICS_AS_OF !== 'undefined' && LOGISTICS_AS_OF && (!status.log || new Date(LOGISTICS_AS_OF) > new Date(status.log.at)) ? LOGISTICS_AS_OF : null;
    const box = (title, up, auto, autoText, extra) => '<div><span>' + title + '</span>' +
      (auto ? '<b>Automatic import</b><small>' + autoText + '</small><small class="po-up-live">● Live on the site</small>' + (up ? '<small class="po-up-old">Last upload here: ' + dashEsc(up.name) + ', ' + when(up.at) + ' (older)</small>' : '')
        : up ? '<b>' + dashEsc(up.name) + '</b><small>Uploaded ' + when(up.at) + extra(up) + ' · ' + Number(up.rows || 0).toLocaleString('en-US') + ' rows</small><small class="po-up-live">● Live on the site</small>' : '<b>Not uploaded yet</b>') + '</div>';
    return '<div class="po-up-now">' + box('PO Data (IT)', status.po, autoPo, autoPo ? 'IT’s workbook, file date ' + autoPo + ' · ' + PO_LINES.length.toLocaleString('en-US') + ' PO lines' : '', u => ' · file date ' + dashEsc(u.asOf)) +
      box('Logistics Status', status.log, autoLog, autoLog ? 'PO Logistic Status on SharePoint, saved ' + when(autoLog) : '', () => '') + '</div>';
  };
  const form = () => {
    read = null;
    body.innerHTML = statusLine() + '<label class="login-label" for="poUpFile">Spreadsheet</label><input id="poUpFile" type="file" accept=".xlsx,.xlsm,.xlsb,.xls,.csv">' +
      '<p class="po-up-hint">PO Data, Logistics Status, or one file with both. Under ' + PO_UP_MAX_MB + ' MB, so not the full workbook.</p>' + PO_UP_EXAMPLE;
    $('poUpFile').onchange = e => pick(e.target.files[0]);
    actions('');
  };
  const actions = html => {
    $('poUpActions').innerHTML = html + (status && status.canUndo ? '<button type="button" id="poUpUndo" class="po-up-ghost">Undo last upload</button>' : '') + '<button type="button" id="poUpClose" class="po-up-ghost">Close</button>';
    $('poUpClose').onclick = () => { overlay.hidden = true; };
    const u = $('poUpUndo');
    if(u) u.onclick = () => askPwThen('Undo the last upload?', 'undo');
  };
  const pwRow = '<label class="login-label" for="poUpPw">Upload password</label><input id="poUpPw" type="password" autocomplete="off">';
  const askPwThen = (title, action) => {
    body.innerHTML = '<p class="po-up-title">' + dashEsc(title) + '</p>' + pwRow;
    actions('<button type="button" id="poUpGo">Yes</button>');
    $('poUpGo').onclick = () => { $('poUpGo').disabled = true; post({ password: $('poUpPw').value, action }).then(() => finished('Undone. Refresh the app to see it.')).catch(x => { $('poUpGo').disabled = false; say(x.message); }); };
    $('poUpPw').focus();
  };
  const loadReader = () => typeof XLSX !== 'undefined' ? Promise.resolve() : new Promise((ok, no) => { const s = document.createElement('script'); s.src = 'js/vendor/xlsx.full.min.js'; s.onload = ok; s.onerror = () => no(new Error('Could not load the spreadsheet reader')); document.head.appendChild(s); });
  function pick(file){
    say('');
    if(!file) return;
    if(file.size > PO_UP_MAX_MB * 1048576) return say('That file is ' + Math.round(file.size / 1048576) + ' MB. Save just the PO Data or Logistics Status sheet into its own file and upload that.');
    say('Reading ' + file.name + '…', true);
    fileName = file.name;
    loadReader().then(() => file.arrayBuffer()).then(buf => {
      read = poUpReadSheets(XLSX.read(buf, { type: 'array', cellFormula: false, cellHTML: false, cellText: false, bookVBA: false }));
      if(read.missing.length) throw new Error('The PO sheet is missing column(s): ' + read.missing.join(', '));
      if(!read.po && !read.log) throw new Error('No PO Data or Logistics Status sheet found. PO Data needs "PO No" and "PO Qty" headers; Logistics Status needs PO No, Sataus, New ETD, New ETA side by side. See "What the sheets should look like" below the file picker.');
      if(read.po && !read.po.length) throw new Error('The PO sheet has no lines.');
      if(read.log && !read.log.length) throw new Error('The Logistics Status sheet has no rows.');
      say('');
      body.innerHTML = '<p class="po-up-title">Found in ' + dashEsc(file.name) + '</p><ul class="po-up-found">' +
        (read.po ? '<li><b>PO Data</b>: ' + read.po.length.toLocaleString('en-US') + ' lines · worksheet “' + dashEsc(read.poSheet) + '”, header row ' + read.poHead + ', all ' + Object.keys(PO_UP_COLS).length + ' columns found</li>' : '<li>PO Data: not in this file, the last upload stays</li>') +
        (read.log ? '<li><b>Logistics Status</b>: ' + read.log.length.toLocaleString('en-US') + ' rows · worksheet “' + dashEsc(read.logSheet) + '”, header row ' + read.logHead + ', PO No in column ' + read.logCol + '</li>' : '<li>Logistics Status: not in this file, the last upload stays</li>') + '</ul>' +
        (() => { const w = poUpValidate(read); return w.length ? '<div class="po-up-checks"><b>Worth a look (' + w.length + ')</b>' + w.map(x => '<p class="po-up-warn">' + dashEsc(x) + '</p>').join('') + '</div>' : '<p class="po-up-good">✓ No problems found in the file.</p>'; })() +
        poUpPreview(read) +
        (read.po ? '<label class="login-label" for="poUpAsOf">Date of this PO file</label><input id="poUpAsOf" type="date" value="' + new Date().toISOString().slice(0, 10) + '">' : '') + pwRow;
      actions('<button type="button" id="poUpCheck">Check the figures</button>');
      $('poUpCheck').onclick = check;
      $('poUpPw').focus();
    }).catch(x => { read = null; say(x.message); });
  }
  function check(){
    $('poUpCheck').disabled = true; say('Working it out…', true);
    post(payload('preview')).then(j => {
      say('');
      const row = (k, a, b) => '<tr><td class="l">' + k + '</td><td>' + a + '</td><td><b>' + b + '</b></td></tr>', B = j.before || {}, A = j.after;
      const num = v => v == null ? '—' : money(v);
      const known = new Set(ITEMS.map(i => i['Item Code'])), newItems = j.items.filter(c => !known.has(c)).length;
      const warn = [];
      if(j.before && A.lines < j.before.lines * 0.7) warn.push('PO lines fall by more than 30%. Check this is the full file.');
      if(j.noLog) warn.push(j.noLog + ' PO(s) have no logistics entry, so they count as Pending.');
      if(newItems) warn.push(newItems + ' item(s) on these POs are not in the stock data yet, so they will not show on All Products until the next full import.');
      const statuses = Object.keys(A.status).sort().map(k => dashEsc(k) + ' ' + A.status[k]).join(' · ');
      // which POs come and go, against the PO list live in the app now
      let poDiff = '';
      if(read.po && typeof PO_LINES !== 'undefined'){
        const was = new Set(PO_LINES.map(l => l[0])), now = new Set(read.po.map(r => r.po)), add = [...now].filter(x => !was.has(x)), gone = [...was].filter(x => !now.has(x));
        const ls = l => l.slice(0, 6).map(dashEsc).join(', ') + (l.length > 6 ? ' and ' + (l.length - 6) + ' more' : '');
        poDiff = '<p class="po-up-hint"><b>POs added:</b> ' + (add.length ? add.length + ' (' + ls(add) + ')' : 'none') + '<br><b>POs no longer listed:</b> ' + (gone.length ? gone.length + ' (' + ls(gone) + ')' : 'none') + '</p>';
      }
      body.innerHTML = '<p class="po-up-title">Before it goes live</p><table class="po-up-table"><thead><tr><th></th><th>Now</th><th>After upload</th></tr></thead><tbody>' +
        row('PO lines', num(B.lines), num(A.lines)) + row('POs', num(B.pos), num(A.pos)) + row('Units on order', num(B.qty), num(A.qty)) + row('PO Cost AED', num(B.cost), num(A.cost)) + '</tbody></table>' +
        '<p class="po-up-hint"><b>Status:</b> ' + statuses + '<br><b>File date:</b> ' + dashEsc(j.asOf) + '</p>' + poDiff + warn.map(w => '<p class="po-up-warn">' + dashEsc(w) + '</p>').join('') +
        '<input id="poUpPw" type="hidden" value="' + dashEsc(pwKept) + '">' + (read.po ? '<input id="poUpAsOf" type="hidden" value="' + dashEsc(dateKept) + '">' : '');
      actions('<button type="button" id="poUpApply">Put it live</button><button type="button" id="poUpBack" class="po-up-ghost">Cancel</button>');
      $('poUpBack').onclick = form;
      $('poUpApply').onclick = apply;
    }).catch(x => { const b = $('poUpCheck'); if(b) b.disabled = false; say(x.message); });
    const pwKept = $('poUpPw').value, dateKept = read.po ? $('poUpAsOf').value : '';
  }
  function apply(){
    uiConfirm('Put this file live now?', 'It replaces the live ' + [read.po && 'PO Data', read.log && 'Logistics Status'].filter(Boolean).join(' and ') + ' for everyone. You can undo it afterwards.', { ok: 'Put it live' }).then(yes => { if(!yes) return;
    $('poUpApply').disabled = true; say('Putting it live…', true);
    post(payload('apply')).then(() => finished('Live. Everyone gets the new PO figures when they next refresh or open the app.')).catch(x => { const b = $('poUpApply'); if(b) b.disabled = false; say(x.message); });
    });
  }
  function finished(msg){
    refresh().then(() => { form(); say(msg, true); actions('<button type="button" id="poUpReload">Refresh the app now</button>'); $('poUpReload').onclick = () => location.reload(); });
  }
  const refresh = () => fetch(PO_UP_URL, { cache: 'no-store' }).then(r => r.json()).then(j => { status = j; });
  say(''); body.innerHTML = '<p class="login-sub">Loading…</p>'; $('poUpActions').innerHTML = ''; overlay.hidden = false;
  refresh().then(form).catch(() => { body.innerHTML = ''; say('Can’t reach the server. Upload PO Data only works on the live site.'); status = null; actions(''); });
}
