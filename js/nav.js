/* Left navigation (10-Dec-2026): groups, favourites, Ctrl+K page search, collapse / phone drawer.
   The page buttons themselves are the old top-bar ones (same ids): app.js still routes them and
   toggles .active, Page Access still hides them by data-acc, so this file only arranges and finds them. */
(function(){
  const nav = document.getElementById('sideNav');
  const body = document.body;
  const store = {
    get(k, d){ try { const v = localStorage.getItem(k); return v == null ? d : JSON.parse(v); } catch(e){ return d; } },
    set(k, v){ try { localStorage.setItem(k, JSON.stringify(v)); } catch(e){} }
  };
  const favKey = () => 'ii.navFavs.' + (typeof CURRENT_EMPLOYEE_ID !== 'undefined' && CURRENT_EMPLOYEE_ID || '');
  const STAR = '<svg viewBox="0 0 24 24"><path d="M12 3.5l2.6 5.3 5.9.9-4.3 4.1 1 5.8-5.2-2.7-5.2 2.7 1-5.8-4.3-4.1 5.9-.9z"/></svg>';
  const pageBtns = () => [...nav.querySelectorAll('.sn-grp:not(.sn-favs) .sn-row > button[id]')];
  const groupOf = b => b.closest('.sn-grp').querySelector('.sn-head span').textContent;
  const nameOf = b => b.title || b.textContent.trim();
  const shown = b => !b.hidden && getComputedStyle(b.closest('.sn-row')).display !== 'none';

  // a pin button beside every page
  pageBtns().forEach(b => {
    const s = document.createElement('button');
    s.type = 'button'; s.className = 'sn-star'; s.dataset.for = b.id; s.innerHTML = STAR;
    b.after(s);
  });
  // collapsed sidebar: each group's name heads its fly-out list
  nav.querySelectorAll('.sn-grp:not(.sn-favs) .sn-items').forEach(it => {
    const t = document.createElement('div'); t.className = 'sn-fly-title';
    t.textContent = it.parentElement.querySelector('.sn-head span').textContent; it.prepend(t);
  });

  /* ---- groups: always open, the heading is a title not a switch (user, 15-Dec-2026) ---- */
  nav.querySelectorAll('.sn-grp[data-grp]').forEach(g => g.classList.add('open'));

  /* ---- favourites ---- */
  function favs(){ return store.get(favKey(), []).filter(id => document.getElementById(id)); }
  nav.addEventListener('click', e => {
    const s = e.target.closest('.sn-star');
    if(s){
      const id = s.dataset.for, f = favs(), i = f.indexOf(id);
      i < 0 ? f.push(id) : f.splice(i, 1);
      store.set(favKey(), f); navSync(); return;
    }
    const go = e.target.closest('[data-go]');
    if(go) document.getElementById(go.dataset.go).click();
    if(e.target.closest('.sn-row > button') && isPhone()) drawer(false);
  });

  /* ---- collapse (desktop) / drawer (phone) ---- */
  const isPhone = () => matchMedia('(max-width:900px)').matches;
  const collapseBtn = document.getElementById('navCollapse');
  let animT;
  function setCollapsed(c, animate){
    if(animate){ body.classList.add('nav-anim'); clearTimeout(animT); animT = setTimeout(() => { body.classList.remove('nav-anim'); window.dispatchEvent(new Event('resize')); }, 260); }
    body.classList.toggle('nav-collapsed', c);
    collapseBtn.setAttribute('aria-label', c ? 'Expand navigation' : 'Collapse navigation');
    collapseBtn.querySelector('span').textContent = c ? 'Expand' : 'Collapse';
    collapseBtn.title = c ? 'Expand navigation' : '';
    if(typeof syncTopbarWidth === 'function') requestAnimationFrame(() => { syncTopbarWidth(); if(typeof syncStickyHeader === 'function') syncStickyHeader(); });
    window.dispatchEvent(new Event('resize'));   // charts and frozen tables re-measure
  }
  setCollapsed(store.get('ii.navCollapsed', true));   // collapsed unless the person has expanded it (user, 10-Dec-2026)
  collapseBtn.addEventListener('click', () => { const c = !body.classList.contains('nav-collapsed'); store.set('ii.navCollapsed', c); setCollapsed(c, true); });

  const toggle = document.getElementById('navToggle'), backdrop = document.getElementById('navBackdrop');
  function drawer(open){
    body.classList.toggle('nav-open', open);
    backdrop.hidden = !open;
    toggle.setAttribute('aria-expanded', open);
    if(open) (nav.querySelector('.sn-row > button.active') || nav.querySelector('button')).focus();
  }
  toggle.addEventListener('click', () => drawer(!body.classList.contains('nav-open')));
  backdrop.addEventListener('click', () => drawer(false));

  /* ---- profile menu ---- */
  const pBtn = document.getElementById('profileBtn'), pMenu = document.getElementById('profileMenu');
  function menu(open){ pMenu.hidden = !open; pBtn.setAttribute('aria-expanded', open); if(open) pMenu.querySelector('button').focus(); }
  pBtn.addEventListener('click', e => { e.stopPropagation(); menu(pMenu.hidden); });
  pMenu.addEventListener('click', () => menu(false));
  document.addEventListener('click', e => { if(!pMenu.hidden && !e.target.closest('.topbar-user')) menu(false); });

  /* ---- Ctrl+K search: page names, and sentences read by smart-search.js (23-Dec-2026) ---- */
  const ov = document.getElementById('pageSearch'), inp = document.getElementById('pageSearchInput'), list = document.getElementById('pageSearchList');
  let hits = [], cur = 0;
  const VIEW_BTN = { all: 'navAll', gallery: 'navGallery', dashboard: 'navDash', sales: 'navSales', salessum: 'navSsum', compare: 'navCompare', simpim: 'navSim', options: 'navOpt', podata: 'navPOData', trip: 'navTrip', review: 'navReview', ranges: 'navRanges', cpcfix: 'navCpc' };
  // the box (24-Dec-2026): recent searches and examples when empty, names that start with the word being typed
  // (Tab takes the first), "did you mean" for words it doesn't know
  const EXAMPLES = ['sofas with stock under 10', 'how many kids items are out of stock', 'best sellers online last month', 'sofas vs beds', 'when will lamps run out'];   // all five read on 2XL and OC Home
  const sugg = document.createElement('div'); sugg.className = 'ps-sugg'; sugg.hidden = true; inp.parentNode.after(sugg);
  let sugs = [];
  function smartRow(q, i){
    const E = smartSearch.esc, b = q.view && document.getElementById(VIEW_BTN[q.view]);
    const read = q.who ? [VENDOR_CODE_TO_NAME[q.who] ? 'Vendor: ' + q.who + ' · ' + VENDOR_CODE_TO_NAME[q.who] : 'No vendor with code ' + q.who] : q.read;   // one exact code: its name for everyone, as the Menu lookup
    const tags = (b ? [nameOf(b)] : []).concat(read);
    const dym = q.skipped.map(w => [w, smartSearch.didYouMean(w)]).filter(x => x[1].length);
    return '<li role="option" class="ps-smart' + (i === cur ? ' on' : '') + '" id="psOpt' + i + '" data-i="' + i + '" aria-selected="' + (i === cur) + '"><b>Search</b><div class="ps-tags">' + tags.map(t => '<i>' + E(t) + '</i>').join('') + '</div>' +
      (q.fixed.length ? '<em>Read ' + E(q.fixed.join(', ')) + '</em>' : '') +
      (q.skipped.length ? '<em class="bad">Not understood: ' + E(q.skipped.join(', ')) + '</em>' : '') +
      (dym.length ? '<em>Did you mean: ' + dym.map(([w, ks]) => ks.map(k => '<a href="#" data-fix="' + E(w) + '" data-to="' + E(k) + '">' + E(k) + '</a>').join(', ')).join(' · ') + '</em>' : '') +
      (q.notes.length ? '<em class="bad">' + E(q.notes.join(' ')) + '</em>' : '') + '</li>';
  }
  function draw(){
    const words = inp.value.toLowerCase().split(/\s+/).filter(Boolean), E = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
    hits = pageBtns().filter(shown).filter(b => { const t = (nameOf(b) + ' ' + groupOf(b)).toLowerCase(); return words.every(w => t.includes(w)); });
    const q = words.length && window.smartSearch ? smartSearch.parse(inp.value) : null;
    if(q && q.useful) words.length === 1 && hits.length ? hits.push({ smart: q }) : hits.unshift({ smart: q });   // one word that names a page: the page first
    if(!words.length && window.smartSearch){ const r = smartSearch.recent().slice(0, 5); hits = r.map(t => ({ again: t, k: 'Recent' })).concat((r.length ? [] : EXAMPLES).map(t => ({ again: t, k: 'Try' }))).concat(hits); }
    sugs = words.length && window.smartSearch ? smartSearch.suggest(inp.value) : [];
    sugg.hidden = !sugs.length;
    sugg.innerHTML = sugs.map((s, i) => '<button type="button" data-s="' + i + '"' + (i ? '' : ' title="Tab"') + '>' + E(s.label) + '</button>').join('') + (sugs.length ? '<span>Tab</span>' : '');
    cur = Math.min(cur, Math.max(0, hits.length - 1));
    list.innerHTML = hits.length ? hits.map((b, i) => b.smart ? smartRow(b.smart, i) : '<li role="option" id="psOpt' + i + '" data-i="' + i + '" aria-selected="' + (i === cur) + '"' + (b.again ? ' class="ps-again' + (i === cur ? ' on' : '') + '"' : i === cur ? ' class="on"' : '') + '><b>' + (b.again ? b.k : nameOf(b)) + '</b><span>' + (b.again ? E(b.again) : groupOf(b)) + '</span></li>').join('')
      : '<li class="none">' + (q && (q.skipped.length || q.notes.length) ? 'Not understood: “' + inp.value.replace(/[<&]/g, '') + '”. Try a vendor code, item code, department, group, colour, or e.g. “SOH under 50”.' : 'No page matches “' + inp.value.replace(/[<&]/g, '') + '”') + '</li>';
    inp.setAttribute('aria-activedescendant', hits.length ? 'psOpt' + cur : '');
    const on = list.querySelector('.on'); if(on) on.scrollIntoView({ block: 'nearest' });
  }
  function openSearch(){ if(!CURRENT_ROLE || CURRENT_ROLE === 'admin') return; ov.hidden = false; inp.value = ''; cur = 0; draw(); inp.focus(); }
  let stopVoice = () => {};
  function closeSearch(){ ov.hidden = true; stopVoice(); }
  const fill = t => { inp.value = t; cur = 0; draw(); inp.focus(); };
  function pick(i){ const b = hits[i]; if(!b) return; if(b.again) return fill(b.again); closeSearch(); drawer(false); if(b.smart) smartSearch.run(b.smart); else b.click(); }
  document.getElementById('navSearchBtn').addEventListener('click', openSearch);
  inp.addEventListener('input', () => { cur = 0; draw(); });
  inp.addEventListener('keydown', e => {
    if(e.key === 'ArrowDown' || e.key === 'ArrowUp'){ e.preventDefault(); if(hits.length){ cur = (cur + (e.key === 'ArrowDown' ? 1 : hits.length - 1)) % hits.length; draw(); } }
    else if(e.key === 'Enter'){ e.preventDefault(); pick(cur); }
    else if(e.key === 'Tab' && !e.shiftKey && sugs.length){ e.preventDefault(); fill(sugs[0].text); }
  });
  sugg.addEventListener('mousedown', e => e.preventDefault());   // keep the cursor in the box
  sugg.addEventListener('click', e => { const s = e.target.closest('[data-s]'); if(s) fill(sugs[+s.dataset.s].text); });
  list.addEventListener('click', e => {
    const fx = e.target.closest('[data-fix]');
    if(fx){ e.preventDefault(); fill(inp.value.replace(new RegExp('(^|[^a-z0-9])' + fx.dataset.fix.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '(?![a-z0-9])', 'i'), (m, p) => p + fx.dataset.to)); return; }
    const li = e.target.closest('li[data-i]'); if(li) pick(+li.dataset.i);
  });
  ov.addEventListener('mousedown', e => { if(e.target === ov) closeSearch(); });
  document.addEventListener('keydown', e => {
    if((e.ctrlKey || e.metaKey) && !e.altKey && e.key.toLowerCase() === 'k'){ e.preventDefault(); ov.hidden ? openSearch() : closeSearch(); }
    else if(e.key === 'Escape'){ if(!ov.hidden) closeSearch(); else if(!pMenu.hidden){ menu(false); pBtn.focus(); } else if(body.classList.contains('nav-open')) drawer(false); }
  });

  /* ---- voice (25-Dec-2026): speech to text on this computer only (user's choice): the browser's own speech pack
     does it. A browser that can't keep it on the computer (no processLocally) gets no mic, so the sound is never sent
     to an outside service. What was heard goes into the box and is read as it is typed; Enter runs it. ---- */
  const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
  if(SR && typeof SR.available === 'function' && typeof SR.install === 'function' && 'processLocally' in SR.prototype){
    const mic = document.createElement('button');
    mic.type = 'button'; mic.className = 'ps-mic'; mic.title = 'Say it: the sound stays on this computer'; mic.setAttribute('aria-label', 'Search by voice'); mic.setAttribute('aria-pressed', 'false');
    mic.innerHTML = '<svg viewBox="0 0 24 24"><rect x="9" y="3" width="6" height="11" rx="3"/><path d="M5 11a7 7 0 0 0 14 0M12 18v3"/></svg>';
    inp.after(mic);
    let rec = null;
    stopVoice = () => { if(rec) rec.abort(); };
    // the first language whose speech pack is on this computer; else offer the download, once asked
    async function voiceLang(){
      const st = [];
      for(const l of ['en-IN', 'en-US']){ let a = 'unavailable'; try { a = await SR.available({ langs: [l], processLocally: true }); } catch(e){} if(a === 'available') return l; st.push([l, a]); }
      if(st.some(x => x[1] === 'downloading')){ uiToast('The speech pack is still downloading. Press the mic again in a minute.'); return null; }
      const dl = st.find(x => x[1] === 'downloadable');
      if(!dl){ mic.remove(); uiToast('Voice search is not available in this browser on this computer.', 'bad'); return null; }
      if(!(await uiConfirm('Download the speech pack?', 'Voice search needs a one-time download into this browser (about 60 MB). After that, what you say is turned into text on this computer: the sound is never sent anywhere.', { ok: 'Download' }))) return null;
      uiToast('Downloading the speech pack. Press the mic again once it is ready.');
      SR.install({ langs: [dl[0]], processLocally: true }).then(ok => ok ? uiToast('Speech pack ready: press the mic and speak.') : uiToast('The speech pack could not be downloaded.', 'bad'), () => uiToast('The speech pack could not be downloaded.', 'bad'));
      return null;
    }
    mic.addEventListener('click', async () => {
      if(rec){ rec.stop(); return; }
      const lang = await voiceLang();
      if(!lang || ov.hidden){ if(!ov.hidden) inp.focus(); return; }
      const r = rec = new SR(), before = inp.value.trim();
      r.lang = lang; r.processLocally = true; r.interimResults = true; r.maxAlternatives = 1;
      r.onresult = e => { inp.value = (before ? before + ' ' : '') + [...e.results].map(x => x[0].transcript).join(' ').trim(); cur = 0; draw(); };
      r.onerror = e => uiToast(e.error === 'not-allowed' || e.error === 'service-not-allowed' ? 'The microphone is blocked for this site: allow it from the browser’s address bar.' : e.error === 'no-speech' ? 'Nothing heard. Press the mic and speak.' : e.error === 'aborted' ? '' : 'Voice search stopped (' + e.error + ').', 'bad');
      r.onend = () => { if(rec === r) rec = null; mic.classList.remove('on'); mic.setAttribute('aria-pressed', 'false'); if(!ov.hidden) inp.focus(); };
      mic.classList.add('on'); mic.setAttribute('aria-pressed', 'true');
      try { r.start(); } catch(e){ r.onend(); }
    });
  }

  /* ---- keep everything in step with the page showing (app.js setView calls this) ---- */
  const CRUMB_EXTRA = { po: ['navPOData', 'PO'], results: ['navAll', 'Search results'] };
  window.navSync = function(view){
    const btns = pageBtns();
    // groups with nothing switched on for this person drop out
    nav.querySelectorAll('.sn-grp[data-grp]').forEach(g => {
      g.hidden = ![...g.querySelectorAll('.sn-row > button[id]')].some(shown);
    });
    // favourites
    const f = favs().filter(id => shown(document.getElementById(id)));
    document.getElementById('navFavs').innerHTML = f.map(id => { const b = document.getElementById(id); return '<div class="sn-row"><button type="button" data-go="' + id + '"' + (b.classList.contains('active') ? ' class="active" aria-current="page"' : '') + '>' + nameOf(b) + '</button></div>'; }).join('');
    document.getElementById('navFavGrp').hidden = !f.length;
    nav.querySelectorAll('.sn-star').forEach(s => {
      const on = f.includes(s.dataset.for), n = nameOf(document.getElementById(s.dataset.for));
      s.classList.toggle('on', on); s.setAttribute('aria-pressed', on);
      s.setAttribute('aria-label', (on ? 'Unpin ' : 'Pin ') + n + ' ' + (on ? 'from' : 'to') + ' Favourites'); s.title = on ? 'Remove from Favourites' : 'Add to Favourites';
    });
    btns.forEach(b => b.classList.contains('active') ? b.setAttribute('aria-current', 'page') : b.removeAttribute('aria-current'));
    // breadcrumb: module › page
    const a = btns.find(b => b.classList.contains('active')), extra = CRUMB_EXTRA[view];
    const base = a || (extra && document.getElementById(extra[0]));
    document.getElementById('pageCrumb').innerHTML = base ? '<span>' + groupOf(base) + '</span><i>›</i><b>' + nameOf(base) + '</b>' + (!a && extra ? '<i>›</i><b>' + extra[1] + '</b>' : '') : '';
    // profile
    const lbl = document.getElementById('topbarUserLabel').textContent;
    const nm = lbl.split('·').pop().trim();
    document.getElementById('profileAvatar').textContent = nm.split(/\s+/).map(w => w[0] || '').join('').slice(0, 2).toUpperCase();
    document.getElementById('profileMenuName').textContent = lbl;
  };
  navSync();
})();
