/* ============================================================
   UPLOAD OPTION CDGSP (admin only, from the home screen): benchmark options per
   PUDA for the Option Count page. Finds the "PUDA Code" header and takes the
   benchmark from a header with "Bench" in it, else column O (5 to the right of
   PUDA Code, as the buyers' VLOOKUP(J, 'Option CDGSP'!J:O, 6) does). With no
   header at all it reads J (code), K (desc), O (benchmark). Shares the PO
   upload's pop-up, reader and password; option-upload.php keeps the rows.
   ============================================================ */
const OPT_UP_URL = 'option-upload.php';
function optUpReadSheet(wb){
  for(const name of wb.SheetNames){
    const rows = XLSX.utils.sheet_to_json(wb.Sheets[name], { header: 1, raw: true, defval: null });
    let at = -1, code = 9, desc = 10, bench = 14;
    for(let i = 0; i < Math.min(10, rows.length); i++){
      const h = (rows[i] || []).map(poUpText), c = h.indexOf('PUDA Code');
      if(c < 0) continue;
      at = i; code = c;
      desc = h.indexOf('PUDA Desc') >= 0 ? h.indexOf('PUDA Desc') : c + 1;
      bench = h.findIndex(x => /bench/i.test(x)) >= 0 ? h.findIndex(x => /bench/i.test(x)) : c + 5;
      break;
    }
    const out = rows.slice(at + 1).map(r => r && [poUpText(r[code]), poUpText(r[desc]), poUpNum(r[bench])]).filter(r => r && r[0] && r[2] != null);
    if(out.length) return { sheet: name, rows: out, header: at >= 0 };
  }
  return null;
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
      '<p class="po-up-hint">A sheet with a PUDA Code column and the benchmark in a "Bench mark" column (or column O).</p>';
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
      if(!got) throw new Error('No PUDA benchmarks found. The sheet needs a PUDA Code column and a number in the benchmark column.');
      // how many of these PUDAs the stock data knows, by code, else by name
      const codes = new Set(), names = new Set();
      ITEMS.forEach(it => { codes.add(String(it['PUDA Code'] || '').trim()); names.add(optBenchName(it['PUDA Desc'])); });
      const byCode = got.rows.filter(r => codes.has(r[0])).length, byName = got.rows.filter(r => !codes.has(r[0]) && names.has(optBenchName(r[1]))).length;
      say('');
      body.innerHTML = '<p class="po-up-title">Found in ' + dashEsc(file.name) + ' (' + dashEsc(got.sheet) + ')</p><ul class="po-up-found">' +
        '<li><b>' + got.rows.length + '</b> PUDAs with a benchmark</li><li>' + byCode + ' match our PUDA codes, ' + byName + ' more match by PUDA name</li></ul>' +
        (got.rows.length - byCode - byName ? '<p class="po-up-warn">' + (got.rows.length - byCode - byName) + ' PUDA(s) match nothing in the stock data, so their benchmark will not show.</p>' : '') +
        (got.header ? '' : '<p class="po-up-warn">No "PUDA Code" header found: read columns J (code), K (name) and O (benchmark).</p>') + pwRow;
      actions('<button type="button" id="poUpApply">Put it live</button><button type="button" id="poUpBack" class="po-up-ghost">Cancel</button>');
      $('poUpBack').onclick = form;
      $('poUpApply').onclick = () => {
        $('poUpApply').disabled = true; say('Putting it live…', true);
        post({ password: $('poUpPw').value, action: 'apply', name: file.name, rows: got.rows }).then(() => finished('Live. Option Count shows the new benchmarks.')).catch(x => { const b = $('poUpApply'); if(b) b.disabled = false; say(x.message); });
      };
      $('poUpPw').focus();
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
