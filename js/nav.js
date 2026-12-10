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

  /* ---- groups open / closed ---- */
  const closed = new Set(store.get('ii.navClosed', []));
  nav.querySelectorAll('.sn-grp[data-grp]').forEach(g => {
    const h = g.querySelector('.sn-head');
    const set = open => { g.classList.toggle('open', open); h.setAttribute('aria-expanded', open); };
    set(!closed.has(g.dataset.grp));
    h.addEventListener('click', () => {
      if(body.classList.contains('nav-collapsed') && !isPhone()) return;   // collapsed: the fly-out does the work
      const open = !g.classList.contains('open'); set(open);
      open ? closed.delete(g.dataset.grp) : closed.add(g.dataset.grp);
      store.set('ii.navClosed', [...closed]);
    });
  });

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

  /* ---- Ctrl+K page search ---- */
  const ov = document.getElementById('pageSearch'), inp = document.getElementById('pageSearchInput'), list = document.getElementById('pageSearchList');
  let hits = [], cur = 0;
  function draw(){
    const words = inp.value.toLowerCase().split(/\s+/).filter(Boolean);
    hits = pageBtns().filter(shown).filter(b => { const t = (nameOf(b) + ' ' + groupOf(b)).toLowerCase(); return words.every(w => t.includes(w)); });
    cur = Math.min(cur, Math.max(0, hits.length - 1));
    list.innerHTML = hits.length ? hits.map((b, i) => '<li role="option" id="psOpt' + i + '" data-i="' + i + '" aria-selected="' + (i === cur) + '"' + (i === cur ? ' class="on"' : '') + '><b>' + nameOf(b) + '</b><span>' + groupOf(b) + '</span></li>').join('')
      : '<li class="none">No page matches “' + inp.value.replace(/[<&]/g, '') + '”</li>';
    inp.setAttribute('aria-activedescendant', hits.length ? 'psOpt' + cur : '');
    const on = list.querySelector('.on'); if(on) on.scrollIntoView({ block: 'nearest' });
  }
  function openSearch(){ if(!CURRENT_ROLE || CURRENT_ROLE === 'admin') return; ov.hidden = false; inp.value = ''; cur = 0; draw(); inp.focus(); }
  function closeSearch(){ ov.hidden = true; }
  function pick(i){ const b = hits[i]; if(!b) return; closeSearch(); drawer(false); b.click(); }
  document.getElementById('navSearchBtn').addEventListener('click', openSearch);
  inp.addEventListener('input', () => { cur = 0; draw(); });
  inp.addEventListener('keydown', e => {
    if(e.key === 'ArrowDown' || e.key === 'ArrowUp'){ e.preventDefault(); if(hits.length){ cur = (cur + (e.key === 'ArrowDown' ? 1 : hits.length - 1)) % hits.length; draw(); } }
    else if(e.key === 'Enter'){ e.preventDefault(); pick(cur); }
  });
  list.addEventListener('click', e => { const li = e.target.closest('li[data-i]'); if(li) pick(+li.dataset.i); });
  ov.addEventListener('mousedown', e => { if(e.target === ov) closeSearch(); });
  document.addEventListener('keydown', e => {
    if((e.ctrlKey || e.metaKey) && !e.altKey && e.key.toLowerCase() === 'k'){ e.preventDefault(); ov.hidden ? openSearch() : closeSearch(); }
    else if(e.key === 'Escape'){ if(!ov.hidden) closeSearch(); else if(!pMenu.hidden){ menu(false); pBtn.focus(); } else if(body.classList.contains('nav-open')) drawer(false); }
  });

  /* ---- keep everything in step with the page showing (app.js setView calls this) ---- */
  const CRUMB_EXTRA = { po: ['navPOData', 'PO'] };
  window.navSync = function(view){
    const btns = pageBtns();
    // groups with nothing switched on for this person drop out
    nav.querySelectorAll('.sn-grp[data-grp]').forEach(g => {
      g.hidden = ![...g.querySelectorAll('.sn-row > button[id]')].some(shown);
      if(g.querySelector('.sn-row > button.active')) g.classList.add('open'), g.querySelector('.sn-head').setAttribute('aria-expanded', true);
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
