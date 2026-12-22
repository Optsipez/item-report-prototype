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
   Only Javaid (3111) may remove a name here; the admin adds or removes many at once (admin.js, 21-Dec-2026).
   Ideas (18-Dec-2026): after a letter or two, three free names that start with them are offered
   from RN_IDEAS (js/range-name-ideas.js, never Arabic names); click one to check it, or type your own.
   Duplicates (18-Dec-2026): the uploaded list can hold a name twice (a claim never can); a counter
   beside the name count shows the extra copies, and clicking it lists them so Javaid can remove one.
   Second UI refinement (18-Dec-2026, look only): How it works panel, suggestion chips, result
   colours, Total/Duplicates metrics, Live badge, DD-MMM-YYYY date boxes, 25/50/100 rows, no inner scroll.
   Final polish (18-Dec-2026): Source column (agreed list vs buyer claim), green "No duplicates", plain
   dates for the agreed list (no 00:00), a footer bar with matching / total counts and paging.
   ============================================================ */
const RN_URL = 'range-names.php' + (IS_OC ? '?biz=oc' : '');
const RN_REMOVERS = ['3111'];
const RN_POLL_MS = 10000, RN_MON = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
let rnList = [], rnRev = -1, rnLoaded = false, rnError = '', rnSyncedAt = null;
// step: type -> checking -> free (confirm) -> saving -> added | taken | raced (claimed by someone else mid-confirm) | invalid
let rnState = { step: 'type', name: '' };
let rnIdeaFor = '', rnIdeaShift = 0, rnIdeaCache = { key: '', list: [] };
// from/to: the ISO day once a valid date is entered; rnDates: the date boxes as typed (DD-MMM-YYYY)
let rnFilter = { q: '', from: '', to: '', dup: false }, rnDates = { from: '', to: '' }, rnSort = { k: 'at', dir: -1 }, rnPage = 0, rnPer = 50, rnStale = false;
let rnPollTimer = null, rnIdx = { list: null, map: new Map(), keys: [] };

const rnClean = s => String(s || '').replace(/\s+/g, ' ').trim();
const rnKey = s => rnClean(s).toLowerCase();
const rnEsc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const rnCanRemove = () => RN_REMOVERS.includes(String(CURRENT_EMPLOYEE_ID || ''));
// Dubai time for the list: dates are stored in UTC
const rnLocal = iso => new Date(new Date(iso).getTime() + 4 * 3600 * 1000);
const rnDay = iso => rnLocal(iso).toISOString().slice(0, 10);
const rnDayText = day => { const [y, m, d] = day.split('-'); return d + '-' + RN_MON[m - 1] + '-' + y; };   // 2026-11-01 -> 01-Nov-2026
const rnDate = iso => rnDayText(rnDay(iso));
// '' when the value is a plain date (midnight to the second, as the agreed list is stored), else HH:MM
const rnTime = iso => { const t = rnLocal(iso).toISOString().slice(11, 19); return t === '00:00:00' ? '' : t.slice(0, 5); };
const rnWhen = iso => (rnDate(iso) + ' ' + rnTime(iso)).trim();
// Source: the agreed list (Book2) was loaded with one stamp, 1-Nov-2026 00:00 Dubai; the admin's bulk uploads carry src
// 'list' (21-Dec-2026); a claim has neither
const RN_LIST_AT = Date.parse('2026-10-31T20:00:00Z');
const rnSrc = e => e.src === 'list' || Date.parse(e.at) === RN_LIST_AT ? 'Agreed list' : 'Buyer claim';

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
const rnOwner = f => '<dl class="rn-owner"><div><dt>Source</dt><dd>' + rnSrc(f.entry) + '</dd></div><div><dt>Added by</dt><dd>' + rnEsc(f.entry.by) + '</dd></div>' +
  '<div><dt>Date added</dt><dd>' + rnEsc(rnWhen(f.entry.at)) + '</dd></div></dl>';
const rnLiveTip = () => 'The register updates every 10 seconds' + (rnSyncedAt ? '. Last checked ' + rnSyncedAt.toTimeString().slice(0, 8) : '');

function rnLoad(quiet){
  const hadErr = rnError;
  return fetch(RN_URL + (RN_URL.includes('?') ? '&' : '?') + 'since=' + rnRev, { cache: 'no-store' })
    .then(r => { if(!r.ok) throw new Error('HTTP ' + r.status); return r.json(); })
    .then(j => { rnLoaded = true; rnError = ''; rnSyncedAt = new Date();
      if(!j.same){ rnList = j.names || []; rnRev = j.rev; rnChanged(); } else if(hadErr) rnRender();
      else { const lv = document.getElementById('rnLive'); if(lv) lv.title = rnLiveTip(); } })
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
  const box = (cls, pill, body) => '<div class="rn-result ' + cls + '">' + rnPill(cls, pill) + '<div class="rn-rbody">' + body + '</div></div>';
  if(s.step === 'checking') return box('info', 'Checking', '<p>Checking ' + nm + ' against the latest register…</p>');
  if(s.step === 'invalid') return box('bad', 'Not allowed', '<p>A range name is 1 to 60 characters, without &lt; &gt; " or \\.</p>');
  // raced: another buyer claimed it while this one was confirming; it reads as Taken, with what happened
  if(s.step === 'taken' || s.step === 'raced') return box('bad', 'Taken', '<p><b>' + nm + '</b> ' +
    (s.step === 'raced' ? 'was just claimed by another buyer while you were confirming it.' : 'is already in the register.') + ' Choose a different name.</p>' + rnOwner(s.f));
  if(s.step === 'added') return box('ok', 'Claimed', '<p><b>' + nm + '</b> is now in the register under your name. You can give it to data entry.</p>');
  if(s.step !== 'free' && s.step !== 'saving') return '';
  const sim = rnSimilar(s.name), saving = s.step === 'saving';
  return box('ok', 'Available', '<p><b>' + nm + '</b> is not in the register. You can claim it.</p>') +
    (rnStale ? box('warn', 'Not refreshed', '<p>The register could not be refreshed just now. The server still refuses a name that is already taken when you claim it.</p>') : '') +
    (sim.length ? box('warn', 'Similar names', '<p>One letter away from ' + (sim.length === 1 ? 'a name' : 'names') + ' already in the register. Make sure it is not the same range; you can still claim it.</p>' +
      '<ul class="rn-sims">' + sim.map(n => '<li class="rn-sim">' + rnEsc(n) + '</li>').join('') + '</ul>') : '') +
    '<div class="rn-confirm" role="group" aria-labelledby="rnConfirmH"><div class="rn-confirm-h"><b id="rnConfirmH">Confirm your claim</b><span>Enter ' + nm + ' again, then claim it.</span></div>' +
      '<div class="rn-confirm-row"><div class="rn-field"><label for="rnConfirm">Confirm range name</label><input id="rnConfirm" type="text" maxlength="60" autocomplete="off" spellcheck="false" placeholder="Enter the name again"' + (saving ? ' disabled' : '') + '></div>' +
      '<button type="button" id="rnAdd" class="rn-btn primary" disabled>' + (saving ? 'Claiming…' : 'Claim name') + '</button>' +
      '<button type="button" id="rnCancel" class="rn-btn"' + (saving ? ' disabled' : '') + '>Cancel</button></div></div>' +
    (s.err ? box('bad', 'Not saved', '<p>' + rnEsc(s.err) + '</p>') : '');
}
function rnRender(){
  const root = document.getElementById('rangeRoot');
  if(!root) return;
  const inp = document.getElementById('rnName'), keepName = inp ? inp.value : rnState.name, conf = document.getElementById('rnConfirm');
  const keepConf = conf ? conf.value : '', focus = document.activeElement && document.activeElement.id;
  const checking = rnState.step === 'checking', biz = IS_OC ? 'OC Home' : '2XL';
  const at = (root.querySelector('.rn-table-wrap') || {}).scrollTop || 0;   // frozen table: the 10-second sync keeps the place
  root.innerHTML =
    '<header class="rn-head"><div class="dash-title-block"><h1 class="dash-title">Range Name Checker</h1><p class="dash-meta">Check availability before assigning a new range name to a product.</p></div>' +
      '<span class="rn-biz" title="2XL and OC Home keep separate registers">' + biz + ' register</span></header>' +
    '<section class="rn-card rn-checkcard" aria-labelledby="rnCheckH">' +
      '<div class="rn-main"><h2 id="rnCheckH">Check name availability</h2>' +
        '<div class="rn-form"><div class="rn-field"><label for="rnName">Proposed range name</label><input id="rnName" type="text" maxlength="60" autocomplete="off" spellcheck="false" placeholder="e.g. Rafa"></div>' +
        '<button type="button" id="rnCheck" class="rn-btn primary"' + (rnLoaded && !checking ? '' : ' disabled') + '>' + (checking ? 'Checking…' : rnLoaded ? 'Check availability' : 'Loading…') + '</button></div>' +
        '<div class="rn-ideas" id="rnIdeas" aria-live="polite"></div>' +
        '<div class="rn-results" aria-live="polite">' + rnResultHtml() + '</div></div>' +
      '<aside class="rn-info" aria-labelledby="rnHowH"><h3 id="rnHowH">How it works</h3><ul>' +
        '<li><b>Check</b> a name, or pick a suggestion</li>' +
        '<li><b>Register</b>: ' + (rnLoaded ? rnList.length.toLocaleString() : '…') + ' ' + biz + ' names (agreed + claims)</li>' +
        '<li><b>Same name</b>: capitals and spaces ignored</li>' +
        '<li><b>Similar</b>: one letter apart is flagged</li>' +
        '<li><b>Claim</b>: enter the name again to confirm</li></ul>' +
        '<p class="rn-info-f">Only Javaid or the admin can remove a name.</p></aside>' +
    '</section>' +
    rnListHtml();
  document.getElementById('rnName').value = keepName;
  rnShowIdeas();
  const ci = document.getElementById('rnConfirm'); if(ci) ci.value = keepConf;
  const fe = focus && document.getElementById(focus);
  if(fe && !fe.disabled){ fe.focus(); if(fe.type === 'text' || fe.type === 'search') fe.setSelectionRange(fe.value.length, fe.value.length); }
  rnWire();
  rnSyncAdd();
  rnRefit(at);
}

// frozen: the table is resized to the room left under the check box, which grows with ideas and results; keeps its place
function rnRefit(at){
  const w = rnFrozen && document.querySelector('#rangeRoot .rn-table-wrap');
  if(!w) return;
  if(at == null) at = w.scrollTop;
  salesApplyFreeze(); w.scrollTop = at;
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
    rnIdeaCache = { key, list: m.filter(n => !rnFind(n) && !rnSimilar(n).length), seen: new Set(m.map(n => n.toLowerCase())), gi: 0 };
  }
  return rnIdeaCache.list;
}
// Invented names after the hand-picked ones (user 22-Dec-2026: the list would run out in months), so More ideas
// never ends. Soft European syllables only (no c, h, k, q, w, y, z: no kh / gh / q sounds), then anything that
// sounds like a name or word in RN_NOT, or has an RN_RUDE word inside it, is dropped.
const RN_ON = ['b', 'd', 'f', 'g', 'l', 'm', 'n', 'p', 'r', 's', 't', 'v'],
  RN_V = ['a', 'e', 'i', 'o'],
  RN_END_V = ['lo', 'na', 'ra', 'no', 'ssa', 'tta', 'llo', 'ndo', 'rin', 'ven', 'ne', 'lla', 'sto', 'via'],
  RN_END_C = ['elo', 'ella', 'ino', 'ora', 'etta', 'ano', 'enne', 'ello', 'oni', 'ette', 'ara', 'ovo', 'ent', 'iel'];
// spelling folded so variants meet: Sameer = Samir, Walid = Valid, Khalid = Kalid
const rnSound = s => s.toLowerCase().replace(/[^a-z]/g, '').replace(/ph/g, 'f').replace(/[cq]/g, 'k').replace(/e/g, 'a')
  .replace(/o/g, 'u').replace(/y/g, 'i').replace(/w/g, 'v').replace(/h/g, '').replace(/(.)\1+/g, '$1');
let rnNot = null;
function rnArabic(name){
  if(!rnNot) rnNot = { names: RN_NOT.map(rnSound), rude: RN_RUDE.map(rnSound) };
  const s = rnSound(name);
  return /^(al|el|abd|abu|bin|um)|kh|gh|dh|q|(..)\2/.test(name.toLowerCase()) || rnNot.rude.some(a => s.includes(a)) ||
    rnNot.names.some(a => a === s || (a.length >= 4 && rnNear(s, a)) || (a.length >= 5 && s.includes(a)));
}
// the i-th invented name for p: p, then syllables, then an ending; 5 to 8 letters (or p plus 2 to 4)
function rnInvent(p, i){
  let h = rnHash(p + '#' + i);
  const pick = a => a[(h = rnHash(String(h))) % a.length], want = Math.max(p.length + 2, 5 + h % 4);
  let s = p;
  while(s.length < want - 3) s += (/[aeiou]$/.test(s) ? pick(RN_ON) : '') + pick(RN_V);
  s += pick(/[aeiou]$/.test(s) ? RN_END_V : RN_END_C);
  return s[0].toUpperCase() + s.slice(1);
}
// grow the idea list to n names with free invented ones (gives up after 50 tries a name)
function rnIdeaFill(p, n){
  const c = rnIdeaCache;
  if(!/^[a-z]+$/.test(p)) return;
  for(let tries = 0; c.list.length < n && tries < 50 * n; tries++){
    const x = rnInvent(p, c.gi++), k = x.toLowerCase();
    if(c.seen.has(k)) continue;
    c.seen.add(k);
    if(!rnArabic(x) && !rnFind(x) && !rnSimilar(x).length) c.list.push(x);
  }
}
function rnShowIdeas(){ rnIdeasDraw(); rnRefit(); }
function rnIdeasDraw(){
  const box = document.getElementById('rnIdeas'), inp = document.getElementById('rnName');
  if(!box || !inp) return;
  const p = rnKey(inp.value);
  if(!p || !rnLoaded || typeof RN_IDEAS === 'undefined' || !['type', 'taken', 'raced', 'invalid'].includes(rnState.step)){ box.innerHTML = ''; return; }
  if(p !== rnIdeaFor){ rnIdeaFor = p; rnIdeaShift = 0; }
  const all = rnIdeaList(p);
  rnIdeaFill(p, rnIdeaShift * 3 + 6);
  const n = all.length;
  if(!n){ box.innerHTML = p.length <= 2 ? '<span class="rn-ideas-none">No ideas start with “' + rnEsc(rnClean(inp.value)) + '”. Type your own name.</span>' : ''; return; }
  const start = (rnIdeaShift * 3) % n, pick = [];
  for(let i = 0; i < Math.min(3, n); i++) pick.push(all[(start + i) % n]);
  box.innerHTML = '<div class="rn-ideas-h"><svg viewBox="0 0 16 16" aria-hidden="true"><path d="M8 1.5l1.6 4.4 4.4 1.6-4.4 1.6L8 13.5 6.4 9.1 2 7.5l4.4-1.6z" fill="currentColor"/></svg>Available name suggestions</div>' +
    '<div class="rn-ideas-row">' + pick.map(x => '<button type="button" class="rn-idea" data-idea="' + rnEsc(x) + '" title="Check ' + rnEsc(x) + '">' + rnEsc(x) + '</button>').join('') +
    (n > 3 ? '<button type="button" class="rn-btn ghost sm rn-idea-more" title="Show three other suggestions"><svg viewBox="0 0 16 16" aria-hidden="true"><path d="M13.5 8a5.5 5.5 0 1 1-1.6-3.9M13.5 2v3.2h-3.2" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"/></svg>More ideas</button>' : '') + '</div>';
}

// ---- the register ----
// Added By is filtered from its header, Excel-style (user, 18-Dec-2026): the All Products column filter
// (openColFilter in app.js) pointed at this table. rnColf: 'by' -> { col, keep: Set of buyer names }
const rnColf = new Map(), RN_BY = { field: 'by', label: 'Added By' };
const RN_COLF = { filters: rnColf, rows: () => rnRows(), text: r => r.by,
  done: () => { rnPage = 0; rnRelist(); }, sort: (col, dir) => { rnSort = { k: 'by', dir: dir === 'asc' ? 1 : -1 }; rnPage = 0; rnRelist(); } };
function rnRows(){
  const f = rnFilter, q = rnKey(f.q), by = rnColf.get('by');
  const rows = rnList.filter(e => (!q || rnKey(e.name).includes(q)) && (!f.from || rnDay(e.at) >= f.from) && (!f.to || rnDay(e.at) <= f.to) && (!by || colfHas(by, e.by)) && (!f.dup || rnCopies(e) > 1))
    .map(e => ({ name: e.name, src: rnSrc(e), by: e.by, at: e.at, copies: rnCopies(e) }));
  const { k, dir } = rnSort;
  rows.sort((a, b) => (k === 'at' ? (a.at < b.at ? -1 : a.at > b.at ? 1 : 0) : rnColl.compare(String(a[k]), String(b[k]))) * dir || rnColl.compare(a.name, b.name));
  return rows;
}
const rnColl = new Intl.Collator(undefined, { sensitivity: 'base', numeric: true });   // one collator: ~9,000 rows sort in a blink
// a date box: type DD-MMM-YYYY (05-Nov-2026, 5 nov 26 …) or pick it from the calendar; red when it is not a date
// or the range runs backwards
function rnDateBox(k, label){
  const t = rnDates[k], bad = (!!t.trim() && !!parseDMY(t).error) || !!(rnFilter.from && rnFilter.to && rnFilter.from > rnFilter.to && rnFilter[k]);
  const lim = k === 'from' ? (rnFilter.to ? ' max="' + rnFilter.to + '"' : '') : (rnFilter.from ? ' min="' + rnFilter.from + '"' : '');
  return '<div class="rn-field rn-dfield"><label for="rnD' + k + '">' + label + '</label>' +
    '<span class="rn-date' + (bad ? ' bad' : rnFilter[k] ? ' on' : '') + '"' + (bad ? ' title="' + (t.trim() && parseDMY(t).error ? 'Not a date. Use DD-MMM-YYYY, for example 05-Nov-2026.' : 'The From date is after the To date.') + '"' : '') + '>' +
      '<input id="rnD' + k + '" class="rn-dt" type="text" maxlength="11" placeholder="DD-MMM-YYYY" autocomplete="off" spellcheck="false" value="' + rnEsc(t) + '"' + (bad ? ' aria-invalid="true"' : '') + '>' +
      '<button type="button" class="rn-cal" id="rnC' + k + '" aria-label="Pick the ' + label.toLowerCase() + ' date from a calendar" title="Pick from a calendar">' +
        '<svg viewBox="0 0 16 16" aria-hidden="true"><rect x="2" y="3" width="12" height="11" rx="2" fill="none" stroke="currentColor" stroke-width="1.4"/><path d="M2 6.5h12M5.5 1.5v3M10.5 1.5v3" stroke="currentColor" stroke-width="1.4" stroke-linecap="round"/></svg></button>' +
      '<input type="date" class="rn-cal-n" id="rnN' + k + '" tabindex="-1" aria-hidden="true" value="' + rnFilter[k] + '"' + lim + '></span></div>';
}
function rnListHtml(){
  const dups = rnLoaded ? rnList.length - rnIndex().map.size : 0;   // extra copies: removing one of a pair leaves the name once
  if(rnLoaded && !dups) rnFilter.dup = false;   // the last extra copy went: back to every name
  const f = rnFilter, filtered = !!(f.q || f.from || f.to || rnDates.from || rnDates.to || rnColf.size || f.dup), rm = rnCanRemove();
  const all = rnList.length, agreed = rnLoaded ? rnList.filter(e => rnSrc(e) === 'Agreed list').length : 0;
  const rows = rnLoaded ? rnRows() : [], total = rows.length, pages = Math.max(1, Math.ceil(total / rnPer));
  if(rnPage >= pages) rnPage = pages - 1;
  const start = rnPage * rnPer, slice = rows.slice(start, start + rnPer), n = x => x.toLocaleString();
  const live = rnError ? ['off', 'Offline · retrying', 'Could not reach the server. Retrying every 10 seconds.'] : rnLoaded ? ['on', 'Live · updates every 10 s', rnLiveTip()] : ['wait', 'Connecting…', 'Loading the register…'];
  const th = (k, l, colf, cls) => { const on = rnSort.k === k; return '<th' + (cls ? ' class="' + cls + '"' : '') + (on ? ' aria-sort="' + (rnSort.dir > 0 ? 'ascending' : 'descending') + '"' : '') + '><div class="rn-th"><button type="button" class="rn-sort' + (on ? ' on' : '') + '" data-sort="' + k + '">' + l +
    '<span class="rn-sort-i" aria-hidden="true">' + (on ? (rnSort.dir > 0 ? '▲' : '▼') : '↕') + '</span></button>' +
    (colf ? '<span class="colf-btn' + (rnColf.has(k) ? ' on' : '') + '" data-colf="' + k + '" role="button" tabindex="0" aria-label="Filter ' + l + '" title="Filter this column"><svg viewBox="0 0 16 16" aria-hidden="true"><path d="M1.5 2h13l-5 6.2V14l-3-1.6V8.2z" fill="currentColor"/></svg></span>' : '') + '</div></th>'; };
  const srcPill = s => '<span class="rn-orig ' + (s === 'Agreed list' ? 'list' : 'claim') + '">' + s + '</span>';
  const body = slice.map(r => { const tm = rnTime(r.at);
    return '<tr><td class="rn-n">' + rnEsc(r.name) +
        (r.copies > 1 ? ' <span class="rn-src dup" title="In the register ' + r.copies + ' times">Duplicate</span>' : '') +
        '<span class="rn-orig-m">' + r.src + '</span></td>' +   // the Source column folds under the name on a phone
      '<td class="rn-o">' + srcPill(r.src) + '</td><td>' + rnEsc(r.by) + '</td><td class="rn-d">' + rnDate(r.at) + (tm ? ' <span class="rn-tm">' + tm + '</span>' : '') + '</td>' +
      (rm ? '<td class="rn-x"><button type="button" class="rn-btn danger sm" data-rm="' + rnEsc(r.name) + '">Remove</button></td>' : '') + '</tr>'; }).join('');
  const per = '<label class="rn-per">Rows per page <select id="rnPer">' + [25, 50, 100].map(x => '<option' + (x === rnPer ? ' selected' : '') + '>' + x + '</option>').join('') + '</select></label>';
  // footer: what is showing, matching vs the whole register, rows per page, pages
  const foot = '<div class="rn-foot"><span class="rn-count">' +
      (total ? 'Showing <b>' + n(start + 1) + '–' + n(Math.min(start + rnPer, total)) + '</b> of <b>' + n(total) + '</b>' + (filtered ? ' matching' : '') + ' name' + (total === 1 ? '' : 's') : 'No matching names') +
      (filtered ? '<span class="rn-of"> · ' + n(all) + ' in the register</span>' : '') + '</span>' +
    '<div class="rn-foot-r">' + per + '<span class="rn-pager"><button type="button" class="rn-btn sm" id="rnPrev"' + (rnPage ? '' : ' disabled') + '>Previous</button>' +
      '<span>Page ' + n(rnPage + 1) + ' of ' + n(pages) + '</span><button type="button" class="rn-btn sm" id="rnNext"' + (rnPage < pages - 1 ? '' : ' disabled') + '>Next</button></span></div></div>';
  let content;
  if(!rnLoaded) content = '<div class="rn-empty solo">' + (rnError ? 'The register could not be loaded. Retrying…' : 'Loading the register…') + '</div>';
  else content = '<label class="sales-freeze rn-freeze"><input type="checkbox" id="rnFreeze"' + (rnFrozen ? ' checked' : '') + '> Freeze on this table: scrolling moves only the table, not the page</label>' +
    '<div class="rn-table-wrap">' + (total ? '<table class="rn-table"><thead><tr>' + th('name', 'Range Name') + th('src', 'Source', false, 'rn-o') + th('by', 'Added By', true) + th('at', 'Date Added') +
      (rm ? '<th class="rn-x">Action</th>' : '') + '</tr></thead><tbody>' + body + '</tbody></table>' :
      '<div class="rn-empty">' + (filtered ? 'No range names match these filters.' : 'No range names in the register yet.') + '</div>') + '</div>' + foot;
  // Duplicates: a quiet green "No duplicates", or an amber box that lists them when clicked (user, 18-Dec-2026)
  const dupBox = !rnLoaded ? '<div class="rn-metric dup"><span>Duplicates</span><b>–</b></div>'
    : dups ? '<button type="button" id="rnDup" class="rn-metric dup has' + (f.dup ? ' on' : '') + '" aria-pressed="' + f.dup + '" title="' + (f.dup ? 'Show every name again' : 'List the names that are in the register more than once') + '">' +
        '<span>Duplicates</span><span class="rn-metric-v"><b>' + n(dups) + '</b><span class="rn-dup-act">' + (f.dup ? 'Show all names' : 'View duplicates') + ' <span aria-hidden="true">→</span></span></span></button>'
    : '<div class="rn-metric dup none"><span>Duplicates</span><span class="rn-none"><svg viewBox="0 0 16 16" aria-hidden="true"><circle cx="8" cy="8" r="6.5" fill="none" stroke="currentColor" stroke-width="1.5"/><path d="M5.2 8.2l1.9 1.9 3.7-3.9" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"/></svg>No duplicates</span></div>';
  return '<section class="rn-card" id="rnRegister" aria-labelledby="rnRegH">' +
    '<div class="rn-reghead"><div class="rn-reg-t"><h2 id="rnRegH">Range Name Register</h2>' +
        '<span id="rnLive" class="rn-live ' + live[0] + '" title="' + rnEsc(live[2]) + '"><i aria-hidden="true"></i>' + live[1] + '</span></div>' +
      // the whole register of this business: the agreed list plus every claim since
      '<div class="rn-metrics"><div class="rn-metric"><span>Total names</span><b>' + (rnLoaded ? n(all) : '–') + '</b>' +
        (rnLoaded ? '<small>' + n(agreed) + ' agreed · ' + n(all - agreed) + ' claimed</small>' : '') + '</div>' + dupBox + '</div></div>' +
    (rnError ? '<div class="rn-result warn rn-banner"><div class="rn-rbody"><p>' + rnEsc(rnError) + '</p></div></div>' : '') +
    (f.dup && dups ? '<div class="rn-result warn rn-banner"><div class="rn-rbody"><p>These names are in the register more than once. ' +
      (rm ? 'Remove the extra copy to keep one of each.' : 'Javaid can remove the extra copies.') + '</p></div></div>' : '') +
    '<div class="rn-tools">' +
      '<div class="rn-field rn-search"><label for="rnQ">Search</label><span class="rn-q"><svg viewBox="0 0 16 16" aria-hidden="true"><circle cx="7" cy="7" r="4.5" fill="none" stroke="currentColor" stroke-width="1.6"/><path d="M10.5 10.5l3.5 3.5" stroke="currentColor" stroke-width="1.6" stroke-linecap="round"/></svg>' +
        '<input id="rnQ" type="search" placeholder="Search range names" value="' + rnEsc(f.q) + '"></span></div>' +
      rnDateBox('from', 'Added from') + rnDateBox('to', 'Added to') +
      (filtered ? '<button type="button" id="rnClear" class="rn-btn filters-active-btn">Clear all</button>' : '') +
    '</div>' + (filtered ? '<div class="filter-chips rn-chips">' +
      [['q', 'Search', f.q.trim()], ['from', 'Added from', f.from && rnDates.from], ['to', 'Added to', f.to && rnDates.to],
        ['by', 'Added by', rnColf.size && [...rnColf.get('by').keep].join(', ')], ['dup', 'Show', f.dup && 'Duplicates']]
        .filter(c => c[2]).map(([k, l, v]) => dashChip('data-rnf="' + k + '"', l, v)).join('') + '</div>' : '') + content + '</section>';
}

// redraw just the register (filters, sort, page) and wire it again
function rnRelist(){
  const el = document.getElementById('rnRegister');
  if(el){ el.outerHTML = rnListHtml(); rnWire(); if(rnFrozen) salesApplyFreeze(); }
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
    if(f && $(f)){ $(f).focus(); if($(f).type === 'search' || $(f).type === 'text'){ const v = $(f).value; $(f).setSelectionRange(v.length, v.length); } } };
  $('rnQ').oninput = e => { rnFilter.q = e.target.value; rnPage = 0; relist(true); };
  ['from', 'to'].forEach(k => {
    const t = $('rnD' + k), n = $('rnN' + k);
    // a valid date filters and is rewritten as DD-MMM-YYYY; anything else stays as typed, in red, and filters nothing.
    // Redrawn a tick later so Tab has already moved focus on (it is put back by id).
    const commit = v => { const r = parseDMY(v), iso = r.date ? dateToISO(r.date) : '', txt = r.date ? rnDayText(iso) : r.error ? rnClean(v) : '';
      if(iso === rnFilter[k] && txt === t.defaultValue) return;   // nothing new (Enter, then the change event)
      rnFilter[k] = iso; rnDates[k] = txt; rnPage = 0; setTimeout(() => relist(true)); };
    t.oninput = () => { rnDates[k] = t.value; };   // kept if the 10-second sync redraws the page mid-typing
    liveTyping(t, () => commit(t.value), dateTyped);
    t.onchange = () => commit(t.value);
    t.onkeydown = e => { if(e.key === 'Enter'){ e.preventDefault(); commit(t.value); } };
    $('rnC' + k).onclick = () => { try { n.showPicker(); } catch(e){ n.focus(); n.click(); } };
    n.onchange = () => commit(n.value ? rnDayText(n.value) : '');
  });
  if($('rnFreeze')) $('rnFreeze').onchange = e => { rnFrozen = e.target.checked; salesApplyFreeze(); };   // dashboard.js
  if($('rnPer')) $('rnPer').onchange = e => { rnPer = +e.target.value; rnPage = 0; relist(true); };
  document.querySelectorAll('#rangeRoot [data-colf]').forEach(b => {
    const open = e => { e.stopPropagation(); const had = document.querySelector('.colf-pop[data-f="by"]'); closeColFilter(); if(!had) openColFilter(b, RN_BY, true, RN_COLF); };
    b.onmousedown = e => e.stopPropagation(); b.onclick = open;
    b.onkeydown = e => { if(e.key === 'Enter' || e.key === ' '){ e.preventDefault(); open(e); } };
  });
  if($('rnDup')) $('rnDup').onclick = () => { rnFilter.dup = !rnFilter.dup; rnPage = 0; relist(); if($('rnDup')) $('rnDup').focus(); };
  document.querySelectorAll('#rangeRoot [data-rnf]').forEach(c => c.onclick = () => { const k = c.dataset.rnf;
    if(k === 'by') rnColf.clear(); else if(k === 'dup') rnFilter.dup = false; else { rnFilter[k] = ''; if(k !== 'q') rnDates[k] = ''; }
    rnPage = 0; relist(); });
  if($('rnClear')) $('rnClear').onclick = () => { rnFilter = { q: '', from: '', to: '', dup: false }; rnDates = { from: '', to: '' }; rnColf.clear(); rnPage = 0; relist(); $('rnQ').focus(); };
  // the table no longer scrolls inside itself, so a new page starts from the register's top if that is off screen
  const toTop = () => { if(rnFrozen) return; const r = $('rnRegister'); if(r.getBoundingClientRect().top < 0) r.scrollIntoView({ block: 'start' }); };
  if($('rnPrev')) $('rnPrev').onclick = () => { rnPage--; relist(); toTop(); };
  if($('rnNext')) $('rnNext').onclick = () => { rnPage++; relist(); toTop(); };
  document.querySelectorAll('#rangeRoot [data-sort]').forEach(b => b.onclick = () => {
    const k = b.dataset.sort; rnSort = rnSort.k === k ? { k, dir: -rnSort.dir } : { k, dir: k === 'at' ? -1 : 1 }; rnPage = 0; relist();
    const nb = document.querySelector('#rangeRoot [data-sort="' + k + '"]'); if(nb) nb.focus(); });
  document.querySelectorAll('#rangeRoot [data-rm]').forEach(b => b.onclick = () => rnRemove(b.dataset.rm));
}
document.getElementById('navRanges').addEventListener('click', () => navigate('ranges'));
