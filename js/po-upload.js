/* ============================================================
   UPLOAD PO DATA (admin only, from the home screen). Takes a spreadsheet with
   a PO Data sheet (from IT), a Logistics Status sheet (from the logistics
   team), or both, and finds which is which by its headers. Reads it here in
   the browser and sends plain rows to po-upload.php, which works out the PO
   lines and puts them live; the sheet not sent stays as last uploaded.
   ============================================================ */
const PO_UP_URL = 'po-upload.php', PO_UP_MAX_MB = 60;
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
    const headAt = test => { for(let i = Math.min(4, rows.length - 1); i >= 0; i--) if(test((rows[i] || []).map(poUpText))) return i; return -1; };
    const poAt = headAt(h => h.includes('PO No') && h.includes('PO Qty'));
    if(poAt >= 0 && !out.po){
      const h = rows[poAt].map(poUpText), ix = {};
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
      out.poSheet = name;
      return;
    }
    // Logistics Status is read by position: A PO No, B status, C New ETD, D New ETA, H Correction
    const logAt = headAt(h => h[0] === 'PO No' && /^(sataus|status)$/i.test(h[1] || '') && h[2] === 'New ETD' && h[3] === 'New ETA');
    if(logAt >= 0 && !out.log){
      out.log = rows.slice(logAt + 1).filter(r => r && poUpText(r[0])).map(r => [poUpText(r[0]), poUpText(r[1]), poUpDate(r[2], bad), poUpDate(r[3], bad), poUpNum(r[7])]);
      out.logSheet = name;
    }
  });
  out.badDates = bad.n;
  return out;
}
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
  const statusLine = () => !status ? '' : '<div class="po-up-now"><div><span>PO Data (IT)</span><b>' + (status.po ? dashEsc(status.po.name) : 'Not uploaded yet') + '</b><small>' + (status.po ? when(status.po.at) + ' · file date ' + dashEsc(status.po.asOf) : '') + '</small></div>' +
    '<div><span>Logistics Status</span><b>' + (status.log ? dashEsc(status.log.name) : 'Not uploaded yet') + '</b><small>' + (status.log ? when(status.log.at) : '') + '</small></div></div>';
  const form = () => {
    read = null;
    body.innerHTML = statusLine() + '<label class="login-label" for="poUpFile">Spreadsheet</label><input id="poUpFile" type="file" accept=".xlsx,.xlsm,.xlsb,.xls,.csv">' +
      '<p class="po-up-hint">PO Data, Logistics Status, or one file with both. Under ' + PO_UP_MAX_MB + ' MB, so not the full workbook.</p>';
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
      if(!read.po && !read.log) throw new Error('No PO Data or Logistics Status sheet found. PO Data needs "PO No" and "PO Qty" headers; Logistics Status needs PO No, Sataus, New ETD, New ETA in columns A to D.');
      if(read.po && !read.po.length) throw new Error('The PO sheet has no lines.');
      if(read.log && !read.log.length) throw new Error('The Logistics Status sheet has no rows.');
      say('');
      body.innerHTML = '<p class="po-up-title">Found in ' + dashEsc(file.name) + '</p><ul class="po-up-found">' + (read.po ? '<li><b>PO Data</b>: ' + read.po.length.toLocaleString('en-US') + ' lines</li>' : '<li>PO Data: not in this file, the last upload stays</li>') +
        (read.log ? '<li><b>Logistics Status</b>: ' + read.log.length.toLocaleString('en-US') + ' rows</li>' : '<li>Logistics Status: not in this file, the last upload stays</li>') + '</ul>' +
        (read.badDates ? '<p class="po-up-warn">' + read.badDates + ' date cell(s) are text, not real dates, and were left blank.</p>' : '') +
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
      body.innerHTML = '<p class="po-up-title">Before it goes live</p><table class="po-up-table"><thead><tr><th></th><th>Now</th><th>After upload</th></tr></thead><tbody>' +
        row('PO lines', num(B.lines), num(A.lines)) + row('POs', num(B.pos), num(A.pos)) + row('Units on order', num(B.qty), num(A.qty)) + row('PO Cost AED', num(B.cost), num(A.cost)) + '</tbody></table>' +
        '<p class="po-up-hint"><b>Status:</b> ' + statuses + '<br><b>File date:</b> ' + dashEsc(j.asOf) + '</p>' + warn.map(w => '<p class="po-up-warn">' + dashEsc(w) + '</p>').join('') +
        '<input id="poUpPw" type="hidden" value="' + dashEsc(pwKept) + '">' + (read.po ? '<input id="poUpAsOf" type="hidden" value="' + dashEsc(dateKept) + '">' : '');
      actions('<button type="button" id="poUpApply">Put it live</button><button type="button" id="poUpBack" class="po-up-ghost">Cancel</button>');
      $('poUpBack').onclick = form;
      $('poUpApply').onclick = apply;
    }).catch(x => { const b = $('poUpCheck'); if(b) b.disabled = false; say(x.message); });
    const pwKept = $('poUpPw').value, dateKept = read.po ? $('poUpAsOf').value : '';
  }
  function apply(){
    $('poUpApply').disabled = true; say('Putting it live…', true);
    post(payload('apply')).then(() => finished('Live. Everyone gets the new PO figures when they next refresh or open the app.')).catch(x => { const b = $('poUpApply'); if(b) b.disabled = false; say(x.message); });
  }
  function finished(msg){
    refresh().then(() => { form(); say(msg, true); actions('<button type="button" id="poUpReload">Refresh the app now</button>'); $('poUpReload').onclick = () => location.reload(); });
  }
  const refresh = () => fetch(PO_UP_URL, { cache: 'no-store' }).then(r => r.json()).then(j => { status = j; });
  say(''); body.innerHTML = '<p class="login-sub">Loading…</p>'; $('poUpActions').innerHTML = ''; overlay.hidden = false;
  refresh().then(form).catch(() => { body.innerHTML = ''; say('Can’t reach the server. Upload PO Data only works on the live site.'); status = null; actions(''); });
}
