/* ============================================================
   RANGE NAME CHECKER (#ranges, user 17-Dec-2026)
   A buyer proposes a range name for a new product: Check -> if it is taken (in the register) they
   are told by whom; if it is free they enter it again to confirm (typed or pasted, 18-Dec-2026)
   and Add claims it. The register is the only source (user, 18-Dec-2026): the agreed range name
   list (Book2, 2XL and OC Home separately, loaded on the server as Javaid's, dated 1-Nov-2026)
   plus every name claimed here since; range names in the item data are NOT checked. It lives on the server
   (range-names.php, one per business) and is re-read every 10 s while the page is open, so a
   name another buyer just took shows up on everyone's screen, and the server refuses the
   second of two buyers adding the same name at once. Names match ignoring case and repeated
   spaces; a name one letter away from an existing one is allowed but flagged.
   Only Javaid (3111) may remove a name.
   Ideas (18-Dec-2026): after a letter or two, three free names that start with them are offered
   from RN_IDEAS (js/range-name-ideas.js, never Arabic names); click one to check it, or type your own.
   Duplicates (18-Dec-2026): the uploaded list can hold a name twice (a claim never can); a counter
   beside the name count shows the extra copies, and clicking it lists them so Javaid can remove one.
   ============================================================ */
const RN_URL = 'range-names.php' + (IS_OC ? '?biz=oc' : '');
const RN_REMOVERS = ['3111'];
const RN_POLL_MS = 10000, RN_PAGE = 50;
let rnList = [], rnRev = -1, rnLoaded = false, rnError = '';
// step: type -> checking -> free (confirm) -> saving -> added | taken | raced (claimed by someone else mid-confirm) | invalid
let rnState = { step: 'type', name: '' };
let rnIdeaFor = '', rnIdeaShift = 0, rnIdeaCache = { key: '', list: [] };
let rnFilter = { q: '', from: '', to: '', dup: false }, rnSort = { k: 'at', dir: -1 }, rnPage = 0, rnStale = false;
let rnPollTimer = null, rnIdx = { list: null, map: new Map(), keys: [] };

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

// The register indexed once per version (~9,000 names): key -> its entries (more than one = a duplicate)
function rnIndex(){
  if(rnIdx.list !== rnList){
    const map = new Map();
    rnList.forEach(e => { const k = rnKey(e.name); if(map.has(k)) map.get(k).push(e); else map.set(k, [e]); });
    rnIdx = { list: rnList, map, keys: [...map.keys()] };
  }
  return rnIdx;
}
const rnCopies = e => (rnIndex().map.get(rnKey(e.name)) || []).length;
// Where a name is taken, or null if free
function rnFind(name){
  const m = rnIndex().map.get(rnKey(name));
  return m ? { entry: m[0] } : null;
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
  const { map, keys } = rnIndex();
  return keys.filter(x => rnNear(k, x)).slice(0, 6).map(x => map.get(x)[0].name);
}
const rnTakenText = f => 'Added by <b>' + rnEsc(f.entry.by) + '</b> on ' + rnEsc(rnWhen(f.entry.at)) + '.';

function rnLoad(quiet){
  const hadErr = rnError;
  return fetch(RN_URL + (RN_URL.includes('?') ? '&' : '?') + 'since=' + rnRev, { cache: 'no-store' })
    .then(r => { if(!r.ok) throw new Error('HTTP ' + r.status); return r.json(); })
    .then(j => { rnLoaded = true; rnError = ''; if(!j.same){ rnList = j.names || []; rnRev = j.rev; rnChanged(); } else if(hadErr) rnRender(); })
    .catch(() => { const was = rnError; rnError = 'Could not reach the server, so the register may be out of date. Retrying every 10 seconds.'; if(!quiet || !was) rnRender(); });
}
// a fresh list arrived: if the name being confirmed was just taken by someone else, say so
function rnChanged(){
  if(rnState.step === 'free'){
    const f = rnFind(rnState.name);
    if(f) rnState = { step: 'raced', name: rnState.name, f };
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

// ---- the check card ----
const rnPill = (cls, txt) => '<span class="rn-pill ' + cls + '">' + txt + '</span>';
function rnResultHtml(){
  const s = rnState, nm = '“' + rnEsc(s.f ? s.f.entry.name : s.name) + '”';
  if(s.step === 'checking') return '<div class="rn-result info">' + rnPill('info', 'Checking') + '<p>Checking ' + nm + ' against the latest register…</p></div>';
  if(s.step === 'invalid') return '<div class="rn-result bad">' + rnPill('bad', 'Not allowed') + '<p>A range name is 1 to 60 characters, without &lt; &gt; " or \\.</p></div>';
  if(s.step === 'taken') return '<div class="rn-result bad">' + rnPill('bad', 'Taken') + '<p><b>' + nm + '</b> is not available. ' + rnTakenText(s.f) + ' Choose a different name.</p></div>';
  if(s.step === 'raced') return '<div class="rn-result bad raced">' + rnPill('bad', 'Claimed by someone else') +
    '<p>Another buyer claimed <b>' + nm + '</b> while you were confirming it. ' + rnTakenText(s.f) + ' Choose a different name.</p></div>';
  if(s.step === 'added') return '<div class="rn-result ok">' + rnPill('ok', 'Claimed') + '<p><b>' + nm + '</b> is now in the register under your name. You can give it to data entry.</p></div>';
  if(s.step !== 'free' && s.step !== 'saving') return '';
  const sim = rnSimilar(s.name), saving = s.step === 'saving';
  return '<div class="rn-result ok">' + rnPill('ok', 'Available') + '<p><b>' + nm + '</b> is free. Enter it again to confirm, then claim it.</p></div>' +
    (rnStale ? '<div class="rn-result warn"><p>The register could not be refreshed just now. The server still refuses a name that is already taken when you claim it.</p></div>' : '') +
    (sim.length ? '<div class="rn-result warn">' + rnPill('warn', 'Similar names') + '<p>One letter away from: ' + sim.map(n => '<b class="rn-sim">' + rnEsc(n) + '</b>').join(' ') +
      '<br>Make sure it is not the same range. You can still claim it.</p></div>' : '') +
    '<div class="rn-confirm"><label class="rn-field"><span>Confirm range name</span><input id="rnConfirm" type="text" maxlength="60" autocomplete="off" spellcheck="false" placeholder="Enter the name again"' + (saving ? ' disabled' : '') + '></label>' +
      '<button type="button" id="rnAdd" class="rn-btn primary" disabled>' + (saving ? 'Claiming…' : 'Claim name') + '</button>' +
      '<button type="button" id="rnCancel" class="rn-btn"' + (saving ? ' disabled' : '') + '>Cancel</button></div>' +
    (s.err ? '<div class="rn-result bad">' + rnPill('bad', 'Not saved') + '<p>' + rnEsc(s.err) + '</p></div>' : '');
}
function rnRender(){
  const root = document.getElementById('rangeRoot');
  if(!root) return;
  const inp = document.getElementById('rnName'), keepName = inp ? inp.value : rnState.name, conf = document.getElementById('rnConfirm');
  const keepConf = conf ? conf.value : '', focus = document.activeElement && document.activeElement.id;
  const checking = rnState.step === 'checking', biz = IS_OC ? 'OC Home' : '2XL';
  root.innerHTML =
    '<header class="rn-head"><div><h1>Range Name Checker</h1><p>Check availability before assigning a new range name to a product.</p></div>' +
      '<span class="rn-biz" title="2XL and OC Home keep separate registers">' + biz + ' register</span></header>' +
    '<section class="rn-card rn-checkcard" aria-labelledby="rnCheckH">' +
      '<div class="rn-main"><h2 id="rnCheckH">Check name availability</h2>' +
        '<div class="rn-form"><label class="rn-field"><span>Proposed range name</span><input id="rnName" type="text" maxlength="60" autocomplete="off" spellcheck="false" placeholder="e.g. Rafa"></label>' +
        '<button type="button" id="rnCheck" class="rn-btn primary"' + (rnLoaded && !checking ? '' : ' disabled') + '>' + (checking ? 'Checking…' : rnLoaded ? 'Check availability' : 'Loading…') + '</button></div>' +
        '<div class="rn-ideas" id="rnIdeas" aria-live="polite"></div>' +
        '<div class="rn-results" aria-live="polite">' + rnResultHtml() + '</div></div>' +
      '<aside class="rn-info"><h3>What gets checked</h3><ul>' +
        '<li>Type a letter or two for three free name ideas, or use your own</li>' +
        '<li>Every range name in the ' + biz + ' register <b>(' + (rnLoaded ? rnList.length.toLocaleString() : '…') + ')</b>: the agreed list plus names claimed since</li>' +
        '<li>Capitals and extra spaces are ignored: “Rafa” and “ RAFA ” are the same name</li>' +
        '<li>Names one letter apart are flagged so you can double-check</li></ul></aside>' +
    '</section>' +
    rnListHtml();
  document.getElementById('rnName').value = keepName;
  rnShowIdeas();
  const ci = document.getElementById('rnConfirm'); if(ci) ci.value = keepConf;
  if(focus && document.getElementById(focus) && !document.getElementById(focus).disabled) document.getElementById(focus).focus();
  rnWire();
  rnSyncAdd();
}

// ---- name ideas ----
// the same letters always give the same order (FNV hash), so ideas don't jump about while typing
const rnHash = s => { let h = 2166136261; for(let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619); return h >>> 0; };
// free ideas starting with p: not in the register, not one letter from a name in it; worked out
// once per letters typed and register version
function rnIdeaList(p){
  const key = p + '|' + rnRev;
  if(rnIdeaCache.key !== key){
    const m = RN_IDEAS.filter(n => { const k = n.toLowerCase(); return k !== p && k.startsWith(p); });
    m.sort((a, b) => rnHash(p + a) - rnHash(p + b));
    rnIdeaCache = { key, list: m.filter(n => !rnFind(n) && !rnSimilar(n).length) };
  }
  return rnIdeaCache.list;
}
function rnShowIdeas(){
  const box = document.getElementById('rnIdeas'), inp = document.getElementById('rnName');
  if(!box || !inp) return;
  const p = rnKey(inp.value);
  if(!p || !rnLoaded || typeof RN_IDEAS === 'undefined' || !['type', 'taken', 'raced', 'invalid'].includes(rnState.step)){ box.innerHTML = ''; return; }
  if(p !== rnIdeaFor){ rnIdeaFor = p; rnIdeaShift = 0; }
  const all = rnIdeaList(p), n = all.length;
  if(!n){ box.innerHTML = p.length <= 2 ? '<span class="rn-ideas-none">No ideas start with “' + rnEsc(rnClean(inp.value)) + '”. Type your own name.</span>' : ''; return; }
  const start = (rnIdeaShift * 3) % n, pick = [];
  for(let i = 0; i < Math.min(3, n); i++) pick.push(all[(start + i) % n]);
  box.innerHTML = '<span class="rn-ideas-l">Ideas</span>' +
    pick.map(x => '<button type="button" class="rn-idea" data-idea="' + rnEsc(x) + '" title="Check ' + rnEsc(x) + '">' + rnEsc(x) + '</button>').join('') +
    (n > 3 ? '<button type="button" class="rn-btn ghost sm rn-idea-more" title="Show three other ideas">More ideas</button>' : '');
}

// ---- the register ----
// Added By is filtered from its header, Excel-style (user, 18-Dec-2026): the All Products column filter
// (openColFilter in app.js) pointed at this table. rnColf: 'by' -> { col, keep: Set of buyer names }
const rnColf = new Map(), RN_BY = { field: 'by', label: 'Added By' };
const RN_COLF = { filters: rnColf, rows: () => rnRows(), text: r => r.by,
  done: () => { rnPage = 0; rnRelist(); }, sort: (col, dir) => { rnSort = { k: 'by', dir: dir === 'asc' ? 1 : -1 }; rnPage = 0; rnRelist(); } };
function rnRows(){
  const f = rnFilter, q = rnKey(f.q), by = rnColf.get('by');
  const rows = rnList.filter(e => (!q || rnKey(e.name).includes(q)) && (!f.from || rnDay(e.at) >= f.from) && (!f.to || rnDay(e.at) <= f.to) && (!by || by.keep.has(e.by)) && (!f.dup || rnCopies(e) > 1))
    .map(e => ({ name: e.name, by: e.by, at: e.at, copies: rnCopies(e) }));
  const { k, dir } = rnSort;
  rows.sort((a, b) => (k === 'at' ? (a.at < b.at ? -1 : a.at > b.at ? 1 : 0) : rnColl.compare(String(a[k]), String(b[k]))) * dir || rnColl.compare(a.name, b.name));
  return rows;
}
const rnColl = new Intl.Collator(undefined, { sensitivity: 'base', numeric: true });   // one collator: ~9,000 rows sort in a blink
function rnListHtml(){
  const f = rnFilter, filtered = !!(f.q || f.from || f.to || rnColf.size || f.dup), rm = rnCanRemove();
  const dups = rnLoaded ? rnList.length - rnIndex().map.size : 0;   // extra copies: removing one of a pair leaves the name once
  const rows = rnLoaded ? rnRows() : [], total = rows.length, pages = Math.max(1, Math.ceil(total / RN_PAGE));
  if(rnPage >= pages) rnPage = pages - 1;
  const start = rnPage * RN_PAGE, slice = rows.slice(start, start + RN_PAGE);
  const th = (k, l, colf) => { const on = rnSort.k === k; return '<th' + (on ? ' aria-sort="' + (rnSort.dir > 0 ? 'ascending' : 'descending') + '"' : '') + '><div class="rn-th"><button type="button" class="rn-sort' + (on ? ' on' : '') + '" data-sort="' + k + '">' + l +
    '<span class="rn-sort-i" aria-hidden="true">' + (on ? (rnSort.dir > 0 ? '▲' : '▼') : '↕') + '</span></button>' +
    (colf ? '<span class="colf-btn' + (rnColf.has(k) ? ' on' : '') + '" data-colf="' + k + '" role="button" tabindex="0" aria-label="Filter ' + l + '" title="Filter this column"><svg viewBox="0 0 16 16" aria-hidden="true"><path d="M1.5 2h13l-5 6.2V14l-3-1.6V8.2z" fill="currentColor"/></svg></span>' : '') + '</div></th>'; };
  const body = slice.map(r => '<tr><td class="rn-n">' + rnEsc(r.name) +
        (r.copies > 1 ? ' <span class="rn-src dup" title="In the register ' + r.copies + ' times">Duplicate</span>' : '') + '</td>' +
      '<td>' + rnEsc(r.by) + '</td><td class="rn-d">' + rnEsc(rnWhen(r.at)) + '</td>' +
      (rm ? '<td class="rn-x"><button type="button" class="rn-btn danger sm" data-rm="' + rnEsc(r.name) + '">Remove</button></td>' : '') + '</tr>').join('');
  let content;
  if(!rnLoaded) content = '<div class="rn-empty">' + (rnError ? 'The register could not be loaded. Retrying…' : 'Loading the register…') + '</div>';
  else if(!total) content = '<div class="rn-empty">' + (f.dup && !dups ? 'No name is in the register more than once.' : filtered ? 'No range names match these filters.' : 'No range names have been claimed yet.') + '</div>';
  else content = '<div class="rn-table-wrap"><table class="rn-table"><thead><tr>' + th('name', 'Range Name') + th('by', 'Added By', true) + th('at', 'Date Added') + (rm ? '<th class="rn-x">Action</th>' : '') +
      '</tr></thead><tbody>' + body + '</tbody></table></div>' +
    '<div class="rn-foot"><span>' + (total > RN_PAGE ? 'Showing ' + (start + 1).toLocaleString() + '–' + Math.min(start + RN_PAGE, total).toLocaleString() + ' of ' + total.toLocaleString() : total.toLocaleString() + ' name' + (total === 1 ? '' : 's')) + '</span>' +
      (pages > 1 ? '<span class="rn-pager"><button type="button" class="rn-btn sm" id="rnPrev"' + (rnPage ? '' : ' disabled') + '>Previous</button><span>Page ' + (rnPage + 1) + ' of ' + pages + '</span>' +
        '<button type="button" class="rn-btn sm" id="rnNext"' + (rnPage < pages - 1 ? '' : ' disabled') + '>Next</button></span>' : '') + '</div>';
  return '<section class="rn-card" id="rnRegister" aria-labelledby="rnRegH">' +
    '<div class="rn-reghead"><h2 id="rnRegH">Range Name Register</h2><div class="rn-stat"><b>' + (rnLoaded ? rnList.length.toLocaleString() : '–') + '</b><span>name' + (rnList.length === 1 ? '' : 's') + '</span>' +
      // always shown, for everyone (user, 18-Dec-2026): grey at 0, red when there is something to remove
      '<button type="button" id="rnDup" class="rn-dup' + (f.dup ? ' on' : '') + (dups ? '' : ' zero') + '" aria-pressed="' + f.dup + '" title="' + (f.dup ? 'Show every name again' : 'Show the names that are in the register more than once') + '"><b>' +
        (rnLoaded ? dups.toLocaleString() : '–') + '</b> duplicate' + (dups === 1 ? '' : 's') + '</button></div></div>' +
    (rnError ? '<div class="rn-result warn rn-banner"><p>' + rnEsc(rnError) + '</p></div>' : '') +
    (f.dup && dups ? '<div class="rn-result warn rn-banner"><p>These names are in the register more than once. ' +
      (rm ? 'Remove the extra copy to keep one of each.' : 'Javaid can remove the extra copies.') + '</p></div>' : '') +
    '<div class="rn-tools">' +
      '<label class="rn-field rn-search"><span>Search</span><input id="rnQ" type="search" placeholder="Search range names" value="' + rnEsc(f.q) + '"></label>' +
      '<div class="rn-field rn-range" role="group" aria-labelledby="rnRangeL"><span id="rnRangeL">Date added</span><div class="rn-range-box">' +
        '<input id="rnFrom" type="date" aria-label="Added from" value="' + f.from + '"><span aria-hidden="true">to</span><input id="rnTo" type="date" aria-label="Added to" value="' + f.to + '"></div></div>' +
      (filtered ? '<button type="button" id="rnClear" class="rn-btn ghost">Clear filters</button>' : '') +
    '</div>' + content + '</section>';
}

// redraw just the register (filters, sort, page) and wire it again
function rnRelist(){
  const el = document.getElementById('rnRegister');
  if(el){ el.outerHTML = rnListHtml(); rnWire(); }
}
function rnSyncAdd(){
  const c = document.getElementById('rnConfirm'), b = document.getElementById('rnAdd');
  if(!c || !b) return;
  const same = rnClean(c.value) !== '' && rnKey(c.value) === rnKey(rnState.name);
  b.disabled = !same || rnState.step === 'saving';
  c.classList.toggle('mismatch', rnClean(c.value) !== '' && !same);
  b.title = same ? '' : 'Type the same range name again to confirm';
}
function rnCheck(){
  const name = rnClean(document.getElementById('rnName').value);
  if(!name) return;
  if(name.length > 60 || /[<>"\\]/.test(name)){ rnState = { step: 'invalid', name }; rnRender(); return; }
  rnState = { step: 'checking', name }; rnRender();
  rnLoad(true).finally(() => {   // check against the very latest list
    if(rnState.step !== 'checking' || rnState.name !== name) return;   // the name was edited meanwhile
    rnStale = !!rnError;
    const f = rnFind(name);
    rnState = f ? { step: 'taken', name, f } : { step: 'free', name };
    rnRender();
    const c = document.getElementById('rnConfirm'); if(c) c.focus(); else document.getElementById('rnName').focus();
  });
}
function rnAdd(){
  const name = rnState.name;
  rnState = { step: 'saving', name }; rnRender();
  fetch(RN_URL, { method: 'POST', headers: { 'Content-Type': 'application/json' }, cache: 'no-store',
    body: JSON.stringify({ action: 'add', id: CURRENT_EMPLOYEE_ID, by: CURRENT_EMPLOYEE_NAME || CURRENT_EMPLOYEE_ID, name }) })
    .then(r => r.json().then(j => ({ status: r.status, j })))
    .then(({ status, j }) => {
      if(status === 409 && j.exists){
        rnState = { step: 'raced', name, f: { entry: j.entry } };
        return rnLoad(true).then(rnRender);
      }
      if(!j.ok) throw new Error(j.error || 'Could not claim it');
      rnList = j.names; rnRev = j.rev; rnError = '';
      rnState = { step: 'added', name, f: { entry: j.entry } };
      document.getElementById('rnName').value = '';
      rnRender();
    })
    .catch(e => { rnState = { step: 'free', name, err: (e && e.message && !/JSON|fetch/i.test(e.message) ? e.message : 'Could not reach the server') + '. Your name was not claimed; please try again.' }; rnRender(); });
}
async function rnRemove(name){
  if(!(await uiConfirm('Remove range name?', '“' + name + '” will be taken off the register, so anyone can claim it again.', { ok: 'Remove', danger: true }))) return;
  fetch(RN_URL, { method: 'POST', headers: { 'Content-Type': 'application/json' }, cache: 'no-store', body: JSON.stringify({ action: 'remove', id: CURRENT_EMPLOYEE_ID, name }) })
    .then(r => r.json())
    .then(j => { if(!j.ok) throw new Error(j.error || 'Could not remove it'); rnList = j.names; rnRev = j.rev; rnError = ''; rnRender(); if(typeof uiToast === 'function') uiToast('“' + name + '” removed', 'good'); })
    .catch(e => { rnError = e.message || 'Could not remove it'; rnRender(); });
}
function rnWire(){
  const $ = id => document.getElementById(id);
  $('rnCheck').onclick = rnCheck;
  $('rnName').onkeydown = e => { if(e.key === 'Enter'){ e.preventDefault(); if(!$('rnCheck').disabled) rnCheck(); } };
  $('rnName').oninput = () => { if(rnState.step !== 'type'){ rnState = { step: 'type', name: '' }; rnRender(); } else rnShowIdeas(); };
  $('rnIdeas').onclick = e => {
    const b = e.target.closest('[data-idea]');
    if(b){ $('rnName').value = b.dataset.idea; rnCheck(); return; }
    if(e.target.closest('.rn-idea-more')){ rnIdeaShift++; rnShowIdeas(); const m = $('rnIdeas').querySelector('.rn-idea-more'); if(m) m.focus(); }
  };
  if($('rnConfirm')){
    $('rnConfirm').oninput = rnSyncAdd;
    $('rnConfirm').onkeydown = e => { if(e.key === 'Enter' && !$('rnAdd').disabled){ e.preventDefault(); rnAdd(); } };
    $('rnAdd').onclick = rnAdd;
    $('rnCancel').onclick = () => { rnState = { step: 'type', name: '' }; rnRender(); $('rnName').focus(); };
  }
  const relist = keepFocus => { const f = keepFocus && document.activeElement && document.activeElement.id;
    rnRelist();
    if(f && $(f)){ $(f).focus(); if($(f).type === 'search'){ const v = $(f).value; $(f).setSelectionRange(v.length, v.length); } } };
  $('rnQ').oninput = e => { rnFilter.q = e.target.value; rnPage = 0; relist(true); };
  $('rnFrom').onchange = e => { rnFilter.from = e.target.value; rnPage = 0; relist(true); };
  $('rnTo').onchange = e => { rnFilter.to = e.target.value; rnPage = 0; relist(true); };
  document.querySelectorAll('#rangeRoot [data-colf]').forEach(b => {
    const open = e => { e.stopPropagation(); const had = document.querySelector('.colf-pop[data-f="by"]'); closeColFilter(); if(!had) openColFilter(b, RN_BY, true, RN_COLF); };
    b.onmousedown = e => e.stopPropagation(); b.onclick = open;
    b.onkeydown = e => { if(e.key === 'Enter' || e.key === ' '){ e.preventDefault(); open(e); } };
  });
  if($('rnDup')) $('rnDup').onclick = () => { rnFilter.dup = !rnFilter.dup; rnPage = 0; relist(); if($('rnDup')) $('rnDup').focus(); };
  if($('rnClear')) $('rnClear').onclick = () => { rnFilter = { q: '', from: '', to: '', dup: false }; rnColf.clear(); rnPage = 0; relist(); $('rnQ').focus(); };
  if($('rnPrev')) $('rnPrev').onclick = () => { rnPage--; relist(); $('rnRegister').scrollIntoView({ block: 'nearest' }); };
  if($('rnNext')) $('rnNext').onclick = () => { rnPage++; relist(); $('rnRegister').scrollIntoView({ block: 'nearest' }); };
  document.querySelectorAll('#rangeRoot [data-sort]').forEach(b => b.onclick = () => {
    const k = b.dataset.sort; rnSort = rnSort.k === k ? { k, dir: -rnSort.dir } : { k, dir: k === 'at' ? -1 : 1 }; rnPage = 0; relist();
    const nb = document.querySelector('#rangeRoot [data-sort="' + k + '"]'); if(nb) nb.focus(); });
  document.querySelectorAll('#rangeRoot [data-rm]').forEach(b => b.onclick = () => rnRemove(b.dataset.rm));
}
document.getElementById('navRanges').addEventListener('click', () => navigate('ranges'));
