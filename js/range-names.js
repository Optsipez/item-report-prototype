/* ============================================================
   RANGE NAME CHECKER (#ranges, user 17-Dec-2026)
   A buyer proposes a range name for a new product: Check -> if it is taken (in the item data,
   or already claimed on this page) they are told by whom; if it is free they type it again to
   confirm (like a password) and Add claims it. The claimed list lives on the server
   (range-names.php, one per business) and is re-read every 10 s while the page is open, so a
   name another buyer just took shows up on everyone's screen, and the server refuses the
   second of two buyers adding the same name at once. Names match ignoring case and repeated
   spaces; a name one letter away from an existing one is allowed but flagged.
   Only Javaid (3111) may remove a claimed name. Names from the item data can't be removed.
   ============================================================ */
const RN_URL = 'range-names.php' + (IS_OC ? '?biz=oc' : '');
const RN_REMOVERS = ['3111'];
const RN_POLL_MS = 10000, RN_SHOW_MAX = 500;
let rnList = [], rnRev = -1, rnLoaded = false, rnError = '';
let rnState = { step: 'type', name: '', note: '' };   // step: type -> free (confirm) | taken
let rnFilter = { q: '', from: '', to: '', data: false };
let rnPollTimer = null, rnDataIdx = null;

const rnClean = s => String(s || '').replace(/\s+/g, ' ').trim();
const rnKey = s => rnClean(s).toLowerCase();
const rnEsc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const rnCanRemove = () => RN_REMOVERS.includes(String(CURRENT_EMPLOYEE_ID || ''));
// Dubai time for the list: dates are stored in UTC
const rnLocal = iso => new Date(new Date(iso).getTime() + 4 * 3600 * 1000);
const rnDay = iso => rnLocal(iso).toISOString().slice(0, 10);
function rnWhen(iso){
  const d = rnLocal(iso), mon = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'][d.getUTCMonth()];
  return String(d.getUTCDate()).padStart(2, '0') + '-' + mon + '-' + String(d.getUTCFullYear()).slice(2) + ' ' +
    String(d.getUTCHours()).padStart(2, '0') + ':' + String(d.getUTCMinutes()).padStart(2, '0');
}

// Range names in the item data (stock items, consignment, sales-only): key -> {name, items}
function rnDataNames(){
  if(rnDataIdx) return rnDataIdx;
  rnDataIdx = new Map();
  const add = it => {
    const n = rnClean(it && it['Range Name']);
    if(!n || n === '-') return;
    const k = n.toLowerCase(), e = rnDataIdx.get(k);
    if(e) e.items++; else rnDataIdx.set(k, { name: n, items: 1 });
  };
  [typeof ITEMS !== 'undefined' ? ITEMS : [], typeof CONS_STOCK_ITEMS !== 'undefined' ? CONS_STOCK_ITEMS : [],
   typeof SALES_ONLY_ITEMS !== 'undefined' ? SALES_ONLY_ITEMS : []].forEach(list => list.forEach(add));
  return rnDataIdx;
}
// Where a name is taken, or null if free
function rnFind(name){
  const k = rnKey(name);
  const claimed = rnList.find(e => rnKey(e.name) === k);
  if(claimed) return { kind: 'claimed', entry: claimed };
  const d = rnDataNames().get(k);
  return d ? { kind: 'data', entry: d } : null;
}
// one edit apart (insert, delete or change one letter): Rafa ~ Rafaa ~ Raffa
function rnNear(a, b){
  if(a === b || Math.abs(a.length - b.length) > 1) return false;
  let i = 0, j = 0, edits = 0;
  while(i < a.length && j < b.length){
    if(a[i] === b[j]){ i++; j++; continue; }
    if(++edits > 1) return false;
    if(a.length > b.length) i++; else if(b.length > a.length) j++; else { i++; j++; }
  }
  return edits + (a.length - i) + (b.length - j) <= 1;
}
function rnSimilar(name){
  const k = rnKey(name);
  if(k.length < 4) return [];
  const out = [];
  rnList.forEach(e => { if(rnNear(k, rnKey(e.name))) out.push(e.name); });
  rnDataNames().forEach((e, dk) => { if(rnNear(k, dk)) out.push(e.name); });
  return [...new Set(out)].slice(0, 6);
}
function rnTakenText(f){
  return f.kind === 'claimed'
    ? 'was added by <b>' + rnEsc(f.entry.by) + '</b> on ' + rnEsc(rnWhen(f.entry.at))
    : 'is already used in the item data (' + f.entry.items + ' item' + (f.entry.items === 1 ? '' : 's') + ')';
}

function rnLoad(quiet){
  return fetch(RN_URL + (RN_URL.includes('?') ? '&' : '?') + 'since=' + rnRev, { cache: 'no-store' })
    .then(r => { if(!r.ok) throw new Error('HTTP ' + r.status); return r.json(); })
    .then(j => { rnLoaded = true; rnError = ''; if(!j.same){ rnList = j.names || []; rnRev = j.rev; rnChanged(); } })
    .catch(() => { rnError = 'Could not reach the server, so the claimed list may be out of date. It will retry.'; if(!quiet) rnRender(); });
}
// a fresh list arrived: if the name being confirmed was just taken by someone else, say so
function rnChanged(){
  if(rnState.step === 'free'){
    const f = rnFind(rnState.name);
    if(f){ rnState = { step: 'taken', name: rnState.name, note: 'Someone else just took it: “' + rnEsc(rnState.name) + '” ' + rnTakenText(f) + '. Please choose a new one.' }; }
  }
  rnRender();
}
function rnPoll(){
  clearTimeout(rnPollTimer);
  rnPollTimer = setTimeout(() => {
    if(document.getElementById('viewRanges').classList.contains('active') && !document.hidden) rnLoad(true).finally(rnPoll);
    else rnPoll();
  }, RN_POLL_MS);
}

function renderRangeNames(){
  rnRender();
  rnLoad(false).finally(rnPoll);
}
function rnRender(){
  const root = document.getElementById('rangeRoot');
  if(!root) return;
  const s = rnState, inp = document.getElementById('rnName'), keepName = inp ? inp.value : s.name, conf = document.getElementById('rnConfirm');
  const keepConf = conf ? conf.value : '', focus = document.activeElement && document.activeElement.id;
  let msg = '';
  if(s.step === 'taken') msg = '<div class="rn-msg bad" role="alert"><b>This range name exists.</b> ' + s.note + '</div>';
  if(s.step === 'free'){
    const sim = rnSimilar(s.name);
    msg = '<div class="rn-msg ok" role="status"><b>“' + rnEsc(s.name) + '” is free.</b> Type it again below to confirm, then add it.</div>' +
      (sim.length ? '<div class="rn-msg warn">Close to existing name' + (sim.length > 1 ? 's' : '') + ': <b>' + sim.map(rnEsc).join('</b>, <b>') + '</b>. Make sure it is not the same range.</div>' : '') +
      '<div class="rn-row"><label class="rn-field"><span>Confirm range name</span><input id="rnConfirm" type="text" maxlength="60" autocomplete="off" spellcheck="false" placeholder="Type it again"></label>' +
      '<button type="button" id="rnAdd" class="rn-btn primary" disabled>Add range name</button><button type="button" id="rnCancel" class="rn-btn">Cancel</button></div>';
  }
  if(s.step === 'added') msg = '<div class="rn-msg ok" role="status"><b>Added.</b> ' + s.note + '</div>';
  root.innerHTML =
    '<div class="dash-hero"><div class="dash-hero-line"><div class="dash-date">Range Name Checker</div>' +
      '<h1 class="dash-greet">Is this range name free?</h1>' +
      '<p class="dash-sub">Check a new range name before giving it to data entry. It is checked against every range name in the item data and every name added here' + (IS_OC ? ' for OC Home' : ' for 2XL') + '.</p></div></div>' +
    (rnError ? '<div class="rn-msg warn">' + rnEsc(rnError) + '</div>' : '') +
    '<section class="rn-card"><h2>Check a range name</h2>' +
      '<div class="rn-row"><label class="rn-field"><span>Range name</span><input id="rnName" type="text" maxlength="60" autocomplete="off" spellcheck="false" placeholder="e.g. Rafa"></label>' +
      '<button type="button" id="rnCheck" class="rn-btn primary"' + (rnLoaded ? '' : ' disabled title="Loading the list…"') + '>Check</button></div>' +
      msg +
    '</section>' +
    rnListHtml();
  const ni = document.getElementById('rnName'); ni.value = keepName;
  const ci = document.getElementById('rnConfirm'); if(ci) ci.value = keepConf;
  if(focus && document.getElementById(focus)) document.getElementById(focus).focus();
  rnWire();
  rnSyncAdd();
}
function rnListHtml(){
  const f = rnFilter, q = rnKey(f.q);
  let rows = rnList.slice().reverse().filter(e => (!q || rnKey(e.name).includes(q)) && (!f.from || rnDay(e.at) >= f.from) && (!f.to || rnDay(e.at) <= f.to));
  const nAdded = rows.length;
  let dataRows = [];
  if(f.data && !f.from && !f.to){
    rnDataNames().forEach((e, k) => { if(!q || k.includes(q)) dataRows.push(e); });
    dataRows.sort((a, b) => a.name.localeCompare(b.name));
  }
  const total = nAdded + dataRows.length, shown = Math.min(total, RN_SHOW_MAX), rm = rnCanRemove();
  const body = rows.slice(0, RN_SHOW_MAX).map(e =>
      '<tr><td class="rn-n">' + rnEsc(e.name) + '</td><td>' + rnEsc(e.by) + '</td><td class="rn-d">' + rnEsc(rnWhen(e.at)) + '</td>' +
      (rm ? '<td class="rn-x"><button type="button" class="rn-btn danger sm" data-rm="' + rnEsc(e.name) + '">Remove</button></td>' : '') + '</tr>').join('') +
    dataRows.slice(0, Math.max(0, RN_SHOW_MAX - nAdded)).map(e =>
      '<tr class="rn-data"><td class="rn-n">' + rnEsc(e.name) + '</td><td>Item data · ' + e.items + ' item' + (e.items === 1 ? '' : 's') + '</td><td class="rn-d">—</td>' + (rm ? '<td></td>' : '') + '</tr>').join('');
  return '<section class="rn-card"><div class="rn-list-head"><h2>Range names added</h2><span class="rn-count">' +
      (total > shown ? 'Showing ' + shown + ' of ' + total.toLocaleString() : total.toLocaleString() + ' name' + (total === 1 ? '' : 's')) + '</span></div>' +
    '<div class="rn-row rn-filters">' +
      '<label class="rn-field"><span>Search</span><input id="rnQ" type="search" placeholder="Part of a name" value="' + rnEsc(f.q) + '"></label>' +
      '<label class="rn-field rn-date"><span>Added from</span><input id="rnFrom" type="date" value="' + f.from + '"></label>' +
      '<label class="rn-field rn-date"><span>Added to</span><input id="rnTo" type="date" value="' + f.to + '"></label>' +
      '<label class="rn-check" title="Also list the range names already in the item data (they have no buyer or date, so a date search leaves them out)"><input id="rnData" type="checkbox"' + (f.data ? ' checked' : '') + '> Include item data names</label>' +
      ((f.q || f.from || f.to) ? '<button type="button" id="rnClear" class="rn-btn">Clear</button>' : '') +
    '</div>' +
    (total ? '<div class="rn-table-wrap"><table class="rn-table"><thead><tr><th>Range name</th><th>Added by</th><th>Date added</th>' + (rm ? '<th></th>' : '') + '</tr></thead><tbody>' + body + '</tbody></table></div>'
      : '<p class="rn-empty">' + (rnLoaded ? (rnList.length ? 'No range names match.' : 'No range names added yet.') : 'Loading…') + '</p>') +
  '</section>';
}
function rnSyncAdd(){
  const c = document.getElementById('rnConfirm'), b = document.getElementById('rnAdd');
  if(!c || !b) return;
  const same = rnClean(c.value) !== '' && rnKey(c.value) === rnKey(rnState.name);
  b.disabled = !same;
  c.classList.toggle('mismatch', rnClean(c.value) !== '' && !same);
  b.title = same ? '' : 'Type the same range name again to confirm';
}
function rnCheck(){
  const name = rnClean(document.getElementById('rnName').value);
  if(!name) return;
  if(name.length > 60 || /[<>"\\]/.test(name)){ rnState = { step: 'taken', name, note: 'A range name is 1 to 60 characters, without &lt; &gt; " or \\.' }; rnRender(); return; }
  rnLoad(true).finally(() => {   // check against the very latest list
    const f = rnFind(name);
    rnState = f ? { step: 'taken', name, note: '“' + rnEsc(f.entry.name) + '” ' + rnTakenText(f) + '. Select a new one.' } : { step: 'free', name, note: '' };
    rnRender();
    const c = document.getElementById('rnConfirm'); if(c) c.focus();
  });
}
function rnAdd(){
  const b = document.getElementById('rnAdd'); if(b){ b.disabled = true; b.textContent = 'Adding…'; }
  const name = rnState.name;
  fetch(RN_URL, { method: 'POST', headers: { 'Content-Type': 'application/json' }, cache: 'no-store',
    body: JSON.stringify({ action: 'add', id: CURRENT_EMPLOYEE_ID, by: CURRENT_EMPLOYEE_NAME || CURRENT_EMPLOYEE_ID, name }) })
    .then(r => r.json().then(j => ({ status: r.status, j })))
    .then(({ status, j }) => {
      if(status === 409 && j.exists){
        rnState = { step: 'taken', name, note: 'Someone else just took it: “' + rnEsc(j.entry.name) + '” was added by <b>' + rnEsc(j.entry.by) + '</b> on ' + rnEsc(rnWhen(j.entry.at)) + '. Please choose a new one.' };
        return rnLoad(true).then(rnRender);
      }
      if(!j.ok) throw new Error(j.error || 'Could not add it');
      rnList = j.names; rnRev = j.rev;
      rnState = { step: 'added', name: '', note: '“' + rnEsc(j.entry.name) + '” is now on the list under your name. Give it to data entry.' };
      document.getElementById('rnName').value = '';
      rnRender();
    })
    .catch(e => { rnState.note = ''; rnError = e.message || 'Could not add it. Please try again.'; rnRender(); });
}
async function rnRemove(name){
  if(!(await uiConfirm('Remove range name?', '“' + name + '” will be taken off the list, so anyone can use it again.', { ok: 'Remove', danger: true }))) return;
  fetch(RN_URL, { method: 'POST', headers: { 'Content-Type': 'application/json' }, cache: 'no-store', body: JSON.stringify({ action: 'remove', id: CURRENT_EMPLOYEE_ID, name }) })
    .then(r => r.json())
    .then(j => { if(!j.ok) throw new Error(j.error || 'Could not remove it'); rnList = j.names; rnRev = j.rev; rnError = ''; rnRender(); })
    .catch(e => { rnError = e.message; rnRender(); });
}
function rnWire(){
  const $ = id => document.getElementById(id);
  $('rnCheck').onclick = rnCheck;
  $('rnName').onkeydown = e => { if(e.key === 'Enter'){ e.preventDefault(); rnCheck(); } };
  $('rnName').oninput = () => { if(rnState.step !== 'type'){ rnState = { step: 'type', name: '', note: '' }; rnRender(); } };
  if($('rnConfirm')){
    $('rnConfirm').oninput = rnSyncAdd;
    $('rnConfirm').onkeydown = e => { if(e.key === 'Enter' && !$('rnAdd').disabled){ e.preventDefault(); rnAdd(); } };
    $('rnConfirm').onpaste = e => e.preventDefault();   // typed again, like a password
    $('rnAdd').onclick = rnAdd;
    $('rnCancel').onclick = () => { rnState = { step: 'type', name: '', note: '' }; rnRender(); $('rnName').focus(); };
  }
  const relist = () => { const sec = document.querySelector('#rangeRoot .rn-card:last-child'), f = document.activeElement && document.activeElement.id;
    sec.outerHTML = rnListHtml(); rnWire(); if(f && $(f)){ $(f).focus(); if($(f).type === 'search'){ const v = $(f).value; $(f).setSelectionRange(v.length, v.length); } } };
  $('rnQ').oninput = e => { rnFilter.q = e.target.value; relist(); };
  $('rnFrom').onchange = e => { rnFilter.from = e.target.value; relist(); };
  $('rnTo').onchange = e => { rnFilter.to = e.target.value; relist(); };
  $('rnData').onchange = e => { rnFilter.data = e.target.checked; relist(); };
  if($('rnClear')) $('rnClear').onclick = () => { rnFilter = { q: '', from: '', to: '', data: rnFilter.data }; relist(); };
  document.querySelectorAll('#rangeRoot [data-rm]').forEach(b => b.onclick = () => rnRemove(b.dataset.rm));
}
document.getElementById('navRanges').addEventListener('click', () => navigate('ranges'));
