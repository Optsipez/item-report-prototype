/* ============================================================
   UPLOAD OPTION CDGSP (admin only, from the home screen): benchmark options per
   PUDA for the Option Count page. Finds the "PUDA Code" header and takes the
   benchmark from a header with "Bench" in it, else column O (5 to the right of
   PUDA Code, as the buyers' VLOOKUP(J, 'Option CDGSP'!J:O, 6) does). With no
   header at all it reads J (code), K (desc), O (benchmark). Shares the PO
   upload's pop-up, reader and password; option-upload.php keeps the rows.
   ============================================================ */
const OPT_UP_URL = 'option-upload.php' + (IS_OC ? '?biz=oc' : '');   // OC Home keeps its own upload (14-Dec-2026)
// Header row = the first of the top 30 rows with a "PUDA Code" or "Bench..." cell
// (any case or spacing). PUDA Code column by its header, else the column whose
// values look like PUDA codes (A01005). Returns { error } listing the headers it
// saw when nothing usable is found, so a new layout is quick to diagnose.
const OPT_PUDA_RE = /^[A-Z]\d{5}$/;
function optUpReadSheet(wb){
  let seen = '';
  for(const name of wb.SheetNames){
    const rows = XLSX.utils.sheet_to_json(wb.Sheets[name], { header: 1, raw: true, defval: null });
    const norm = r => (r || []).map(v => poUpText(v).replace(/\s+/g, ' ').toLowerCase());
    let at = -1, code = 9, desc = 10, bench = 14;
    for(let i = 0; i < Math.min(30, rows.length); i++){
      const h = norm(rows[i]), b = h.findIndex(x => x.includes('bench')), c = h.findIndex(x => /^puda ?code$/.test(x));
      if(b < 0 && c < 0) continue;
      at = i;
      code = c >= 0 ? c : -1;
      if(code < 0){   // no PUDA Code header: the column most of whose values look like PUDA codes
        const n = {};
        rows.slice(i + 1, i + 200).forEach(r => (r || []).forEach((v, j) => { if(OPT_PUDA_RE.test(poUpText(v))) n[j] = (n[j] || 0) + 1; }));
        const best = Object.keys(n).sort((a, z) => n[z] - n[a])[0];
        code = best == null ? -1 : +best;
      }
      const d = h.findIndex(x => /^puda ?desc/.test(x));
      desc = d >= 0 ? d : code + 1;
      bench = b >= 0 ? b : code + 5;
      if(!seen) seen = '"' + name + '" row ' + (i + 1) + ': ' + (rows[i] || []).map(poUpText).filter(Boolean).join(', ');
      break;
    }
    if(code < 0) continue;
    // every data row, with why a row is skipped (26-Nov-2026: shown before publishing)
    const col = i => XLSX.utils.encode_col(i), head = at >= 0 ? rows[at] || [] : [];
    const det = { headerRow: at >= 0 ? at + 1 : null, cols: [['PUDA code', code], ['PUDA description', desc], ['Benchmark', bench]].map(([k, i]) => ({ k, col: col(i), title: poUpText(head[i]) })),
      read: 0, skipped: [], noDesc: [], badCode: [] };
    const out = [];
    rows.slice(at + 1).forEach((r, n) => {
      if(!r || !r.some(v => poUpText(v) !== '')) return;   // empty line
      det.read++;
      const line = at + 2 + n, c = poUpText(r[code]), raw = r[bench], b = poUpNum(typeof raw === 'string' ? raw.replace(/,/g, '') : raw);
      if(!c && b == null) return det.read--;   // a note or total line with neither: not a record
      if(!c) return det.skipped.push([line, 'no PUDA code', poUpText(raw)]);
      if(b == null) return det.skipped.push([line, poUpText(raw) === '' ? 'no benchmark' : 'benchmark is not a number (' + poUpText(raw).slice(0, 20) + ')', c]);
      if(!poUpText(r[desc])) det.noDesc.push([line, c]);
      if(!OPT_PUDA_RE.test(c)) det.badCode.push([line, c]);
      out.push([c, poUpText(r[desc]), b]);
    });
    if(out.length) return { sheet: name, rows: out, header: at >= 0, det };
  }
  return { error: 'No PUDA benchmarks found. The sheet needs a PUDA Code column and a number in the benchmark column.' +
    (seen ? ' Headers found in ' + seen + '.' : ' No "PUDA Code" or "Benchmark" header in the first 30 rows of any sheet.') };
}
function openOptUpload(){
  const overlay = document.getElementById('poUpOverlay'), $ = id => document.getElementById(id);
  const body = $('poUpBody'), err = $('poUpError');
  $('poUpTitle').textContent = 'Upload Option CDGSP';
  $('poUpSub').textContent = 'Benchmark options per PUDA for the Option Count page.';
  const say = (msg, ok) => { err.textContent = msg; err.classList.toggle('ok', !!ok); };
  const when = t => t ? new Date(t).toLocaleString('en-GB', { day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' }) : '';
  const post = obj => fetch(OPT_UP_URL, { method: 'POST', cache: 'no-store', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(obj) })
    .then(r => r.json()).then(j => { if(j.error) throw new Error(j.error); return j; });
  const pwRow = '<label class="login-label" for="poUpPw">Upload password</label><input id="poUpPw" type="password" autocomplete="off">';
  let status = null;
  const actions = html => {
    $('poUpActions').innerHTML = html + (status && status.canUndo ? '<button type="button" id="poUpUndo" class="po-up-ghost">Undo last upload</button>' : '') + '<button type="button" id="poUpClose" class="po-up-ghost">Close</button>';
    $('poUpClose').onclick = () => { overlay.hidden = true; };
    const u = $('poUpUndo');
    if(u) u.onclick = () => {
      body.innerHTML = '<p class="po-up-title">Undo the last upload?</p>' + pwRow;
      actions('<button type="button" id="poUpGo">Yes</button>');
      $('poUpGo').onclick = () => { $('poUpGo').disabled = true; post({ password: $('poUpPw').value, action: 'undo' }).then(() => finished('Undone.')).catch(x => { $('poUpGo').disabled = false; say(x.message); }); };
    };
  };
  const form = () => {
    const L = status && status.live;
    body.innerHTML = '<div class="po-up-now"><div><span>Option CDGSP</span><b>' + (L ? dashEsc(L.name) : 'Not uploaded yet') + '</b><small>' + (L ? when(L.at) + ' · ' + L.rows + ' PUDAs' : '') + '</small></div></div>' +
      '<label class="login-label" for="poUpFile">Spreadsheet</label><input id="poUpFile" type="file" accept=".xlsx,.xlsm,.xlsb,.xls,.csv">' +
      '<p class="po-up-hint">A sheet with a PUDA Code column and the benchmark in a column whose header has "Bench" in it (e.g. "Benchmark Options"), header row within the first 30 rows.</p>';
    $('poUpFile').onchange = e => pick(e.target.files[0]);
    actions('');
  };
  const loadReader = () => typeof XLSX !== 'undefined' ? Promise.resolve() : new Promise((ok, no) => { const s = document.createElement('script'); s.src = 'js/vendor/xlsx.full.min.js'; s.onload = ok; s.onerror = () => no(new Error('Could not load the spreadsheet reader')); document.head.appendChild(s); });
  function pick(file){
    say('');
    if(!file) return;
    say('Reading ' + file.name + '…', true);
    loadReader().then(() => file.arrayBuffer()).then(buf => {
      const got = optUpReadSheet(XLSX.read(buf, { type: 'array', cellFormula: false, cellHTML: false, cellText: false, bookVBA: false }));
      if(got.error) throw new Error(got.error);
      // how many of these PUDAs the stock data knows, by code, else by name
      const codes = new Set(), names = new Set();
      ITEMS.forEach(it => { codes.add(String(it['PUDA Code'] || '').trim()); names.add(optBenchName(it['PUDA Desc'])); });
      const byCode = got.rows.filter(r => codes.has(r[0])).length, byName = got.rows.filter(r => !codes.has(r[0]) && names.has(optBenchName(r[1]))).length;
      // checks (26-Nov-2026): duplicates, negatives, zeros; then before vs after against what's live
      const seen = {}, dup = [], neg = got.rows.filter(r => r[2] < 0), zero = got.rows.filter(r => r[2] === 0);
      got.rows.forEach(r => { if(seen[r[0]]) dup.push(r[0]); seen[r[0]] = 1; });
      const ex = l => l.slice(0, 4).map(dashEsc).join(', ') + (l.length > 4 ? '…' : '');
      const checks = [].concat(dup.length ? [dup.length + ' PUDA code(s) appear more than once (' + ex(dup) + '); the first one counts.'] : [],
        neg.length ? [neg.length + ' benchmark(s) are below zero (' + ex(neg.map(r => r[0])) + ').'] : [],
        got.rows.length - byCode - byName ? [(got.rows.length - byCode - byName) + ' PUDA(s) match nothing in the stock data, so their benchmark will not show.'] : [],
        got.header ? [] : ['No "PUDA Code" header found: read columns J (code), K (name) and O (benchmark).']);
      return fetch(OPT_UP_URL + (IS_OC ? '&' : '?') + 'data=1', { cache: 'no-store' }).then(r => r.json()).catch(() => []).then(live => {
        const was = {}; (live || []).forEach(r => { if(!(r[0] in was)) was[r[0]] = r[2]; });
        const now = {}; got.rows.forEach(r => { if(!(r[0] in now)) now[r[0]] = r[2]; });
        const add = Object.keys(now).filter(k => !(k in was)), gone = Object.keys(was).filter(k => !(k in now)), chg = Object.keys(now).filter(k => k in was && was[k] !== now[k]);
        const sum = o => Object.values(o).reduce((a, b) => a + (+b || 0), 0);
        const t = (head, rows) => '<div class="po-up-prev"><table class="po-up-table"><thead><tr>' + head.map(h => '<th>' + h + '</th>').join('') + '</tr></thead><tbody>' + rows.map(r => '<tr>' + r.map(v => '<td>' + dashEsc(v == null ? '—' : v) + '</td>').join('') + '</tr>').join('') + '</tbody></table></div>';
        say('');
        // what the reader detected, and every row it had trouble with
        const D = got.det, issues = D.skipped.length + dup.length + neg.length + D.noDesc.length + D.badCode.length;
        const detBox = '<div class="po-up-det"><p class="po-up-sub">What the reader found</p><table class="po-up-table"><tbody>' +
          '<tr><td class="l">Worksheet</td><td class="l"><b>' + dashEsc(got.sheet) + '</b></td></tr>' +
          '<tr><td class="l">Header row</td><td class="l"><b>' + (D.headerRow ? 'Row ' + D.headerRow : 'None found: read by position') + '</b></td></tr>' +
          D.cols.map(c => '<tr><td class="l">' + c.k + ' column</td><td class="l"><b>' + c.col + '</b>' + (c.title ? ' “' + dashEsc(c.title) + '”' : '') + '</td></tr>').join('') +
          '<tr><td class="l">Rows read</td><td class="l"><b>' + D.read + '</b></td></tr><tr><td class="l">Records recognised</td><td class="l"><b>' + got.rows.length + '</b></td></tr>' +
          '<tr><td class="l">Rows skipped</td><td class="l"><b class="' + (D.skipped.length ? 'bad' : '') + '">' + D.skipped.length + '</b></td></tr></tbody></table></div>';
        const lst = (title, l, cls) => l.length ? '<details class="po-up-issue ' + cls + '"' + (l.length <= 5 ? ' open' : '') + '><summary><b>' + l.length + '</b> ' + title + '</summary><table class="po-up-table"><tbody>' + l.slice(0, 50).map(r => '<tr>' + r.map(v => '<td class="l">' + dashEsc(v) + '</td>').join('') + '</tr>').join('') + '</tbody></table>' + (l.length > 50 ? '<p class="po-up-hint">and ' + (l.length - 50) + ' more</p>' : '') + '</details>' : '';
        const issueBox = issues ? '<div class="po-up-checks"><b>' + issues + ' thing(s) to check before publishing</b>' +
          lst('row(s) skipped, not published (row, reason, value)', D.skipped, 'bad') + lst('duplicate PUDA code(s): the first one counts', dup.map(c => [c]), 'warn') +
          lst('benchmark(s) below zero', neg.map(r => [r[0], r[2]]), 'warn') + lst('PUDA code(s) not in the usual A01005 form (row, code)', D.badCode, 'warn') +
          lst('record(s) with no PUDA description (row, code)', D.noDesc, 'warn') + '</div>' : '<p class="po-up-good">✓ Every row was read. No duplicates, gaps or bad values.</p>';
        body.innerHTML = '<p class="po-up-title">Found in ' + dashEsc(file.name) + ' (' + dashEsc(got.sheet) + ')</p>' + detBox + issueBox + '<ul class="po-up-found">' +
          '<li><b>' + got.rows.length + '</b> PUDAs with a benchmark' + (zero.length ? ' (' + zero.length + ' of them 0)' : '') + '</li><li>' + byCode + ' match our PUDA codes, ' + byName + ' more match by PUDA name</li></ul>' +
          (got.rows.length - byCode - byName ? '<p class="po-up-warn">' + (got.rows.length - byCode - byName) + ' PUDA(s) match nothing in the stock data, so their benchmark will not show.</p>' : '') +
          '<p class="po-up-sub">First ' + Math.min(6, got.rows.length) + ' rows</p>' + t(['PUDA Code', 'PUDA', 'Benchmark'], got.rows.slice(0, 6)) +
          '<p class="po-up-title">Before it goes live</p><table class="po-up-table"><thead><tr><th></th><th>Now</th><th>After upload</th></tr></thead><tbody>' +
            '<tr><td class="l">PUDAs</td><td>' + Object.keys(was).length + '</td><td><b>' + Object.keys(now).length + '</b></td></tr>' +
            '<tr><td class="l">Benchmark options, total</td><td>' + sum(was) + '</td><td><b>' + sum(now) + '</b></td></tr></tbody></table>' +
          '<p class="po-up-hint"><b>Added:</b> ' + (add.length ? add.length + ' (' + ex(add) + ')' : 'none') + '<br><b>No longer in the file:</b> ' + (gone.length ? gone.length + ' (' + ex(gone) + ')' : 'none') + '<br><b>Benchmark changed:</b> ' + (chg.length ? chg.length : 'none') + '</p>' +
          (chg.length ? t(['PUDA Code', 'Now', 'After'], chg.slice(0, 12).map(k => [k, was[k], now[k]])) + (chg.length > 12 ? '<p class="po-up-hint">and ' + (chg.length - 12) + ' more</p>' : '') : '') +
          (!add.length && !gone.length && !chg.length && live && live.length ? '<p class="po-up-good">This file is the same as the live benchmarks.</p>' : '') + pwRow;
        actions('<button type="button" id="poUpApply">Put it live</button><button type="button" id="poUpBack" class="po-up-ghost">Cancel</button>');
        $('poUpBack').onclick = form;
        $('poUpApply').onclick = () => {
          const pw = $('poUpPw').value;
          uiConfirm('Put these ' + got.rows.length + ' benchmarks live now?', (issues ? issues + ' thing(s) were flagged above' + (D.skipped.length ? ', including ' + D.skipped.length + ' skipped row(s) that will not be published' : '') + '.\n' : '') + 'They replace the live Option CDGSP for everyone. You can undo it afterwards.', { ok: issues ? 'Publish anyway' : 'Put it live', danger: !!D.skipped.length }).then(yes => { if(!yes) return;
          $('poUpApply').disabled = true; say('Putting it live…', true);
          post({ password: pw, action: 'apply', name: file.name, rows: got.rows }).then(() => finished('Live. Option Count shows the new benchmarks.')).catch(x => { const b = $('poUpApply'); if(b) b.disabled = false; say(x.message); });
          });
        };
        $('poUpPw').focus();
      });
    }).catch(x => say(x.message));
  }
  function finished(msg){
    optBench = null;   // reload on the next Option Count render
    refresh().then(() => { form(); say(msg, true); });
  }
  const refresh = () => fetch(OPT_UP_URL, { cache: 'no-store' }).then(r => r.json()).then(j => { status = j; });
  say(''); body.innerHTML = '<p class="login-sub">Loading…</p>'; $('poUpActions').innerHTML = ''; overlay.hidden = false;
  refresh().then(form).catch(() => { body.innerHTML = ''; say('Can’t reach the server. Upload Option CDGSP only works on the live site.'); status = null; actions(''); });
}
