// The Atlas pane: a second, linked view beside the main drawing view. It shows
// the target of a callout zoomed to the detail, with its own back/forward,
// clickable links on the shown sheet, a sheet index, search and the list of
// sheets that refer to the current one. Movable, resizable, and it can be
// popped out to its own window on another screen (desktop).

import { DISCIPLINES } from './detect.js';

const CSS = `
.dax{position:fixed;z-index:900;display:flex;flex-direction:column;background:#fff;border:1px solid #d4d4d4;
  box-shadow:0 4px 18px rgba(0,0,0,.18);font:12px "Segoe UI",system-ui,sans-serif;color:#1e1e1e;min-width:320px;min-height:260px}
.dax.popped{position:static;inset:auto;width:100vw!important;height:100vh!important;border:0;box-shadow:none}
.dax-bar{display:flex;align-items:center;height:28px;padding:0 0 0 8px;background:linear-gradient(#ffffff,#f5f5f5);border-bottom:1px solid #d4d4d4;user-select:none}
.dax-bar b{font-weight:600;flex:1;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.dax-bar button{width:34px;height:27px;border:0;background:none;font:14px "Segoe UI",system-ui;color:#333}
.dax-bar button:hover{background:#e5e5e5}.dax-bar .x:hover{background:#e81123;color:#fff}
.dax-tools{display:flex;align-items:center;gap:2px;padding:3px 4px;border-bottom:1px solid #e3e3e3;background:#fafafa}
.dax-tools button{height:24px;min-width:26px;border:1px solid transparent;background:none;padding:0 6px;font:12px "Segoe UI",system-ui}
.dax-tools button:hover:not(:disabled){border-color:#cce4f7;background:#e5f1fb}
.dax-tools button:disabled{color:#a0a0a0}
.dax-tools .lbl{flex:1;min-width:0;padding:0 6px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;font-weight:600}
.dax-view{position:relative;flex:1;min-height:120px;overflow:hidden;background:#6d6d6d;cursor:grab;touch-action:none}
.dax-view.drag{cursor:grabbing}
.dax-view img{position:absolute;left:0;top:0;transform-origin:0 0;user-select:none;-webkit-user-drag:none;background:#fff}
.dax-ov{position:absolute;inset:0;transform-origin:0 0}
.dax-l{position:absolute;border:1.5px solid #2f80ed;background:rgba(47,128,237,.14);cursor:pointer}
.dax-l:hover{background:rgba(47,128,237,.38)}
.dax-l.sheet{border-style:dashed}.dax-l.tag{border-color:#12a589;background:rgba(18,165,137,.14)}
.dax-l.spec{border-color:#8e5bd9;background:rgba(142,91,217,.14)}
.dax-hl{position:absolute;border:2.5px solid #f29b00;background:rgba(255,181,71,.25);pointer-events:none;animation:daxp 1.6s ease-out 2}
@keyframes daxp{0%{box-shadow:0 0 0 0 rgba(242,155,0,.9)}100%{box-shadow:0 0 0 36px rgba(242,155,0,0)}}
.dax-empty{position:absolute;inset:0;display:flex;align-items:center;justify-content:center;text-align:center;color:#eee;padding:24px;pointer-events:none}
.dax-busy{position:absolute;right:8px;bottom:8px;background:rgba(0,0,0,.55);color:#fff;padding:2px 6px;display:none}
.dax-split{height:5px;background:#e3e3e3;cursor:row-resize;flex:none}
.dax-low{height:220px;flex:none;display:flex;flex-direction:column;min-height:60px}
.dax-tabs{display:flex;border-bottom:1px solid #d4d4d4;background:#f5f5f5}
.dax-tabs button{border:0;border-right:1px solid #e3e3e3;background:none;padding:4px 10px;font:12px "Segoe UI",system-ui}
.dax-tabs button.on{background:#fff;box-shadow:inset 0 -2px #2f80ed}
.dax-list{flex:1;overflow:auto}
.dax-q{margin:4px;padding:3px 5px;border:1px solid #c8c8c8;font:12px "Segoe UI",system-ui;width:calc(100% - 8px);box-sizing:border-box}
.dax-g{padding:6px 8px 2px;font-weight:600;color:#555;text-transform:uppercase;font-size:11px}
.dax-r{display:flex;gap:8px;padding:3px 8px 3px 14px;cursor:default;align-items:baseline}
.dax-r:hover{background:#e5f1fb}.dax-r.cur{background:#cce4f7}
.dax-r .n{font-family:Consolas,monospace;font-weight:600;min-width:58px}
.dax-r .t{color:#555;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;flex:1}
.dax-r mark{background:#ffe08a}
.dax-r .k{font-size:11px;color:#888}
.dax-note{padding:8px;color:#666}
.dax-grip{position:absolute;left:-4px;top:0;bottom:0;width:7px;cursor:ew-resize}
.dax-grip2{position:absolute;left:-4px;bottom:-4px;width:12px;height:12px;cursor:nesw-resize}
`;

const esc = (s) => String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

export function createPane({ api, atlas, onClose, onStatus }) {
  const doc0 = document;
  const style = doc0.createElement('style');
  style.textContent = CSS;
  doc0.head.appendChild(style);

  const root = doc0.createElement('div');
  root.className = 'dax';
  const W0 = Math.min(560, Math.round(innerWidth * 0.42));
  Object.assign(root.style, { right: '12px', top: '150px', width: W0 + 'px', height: Math.max(320, innerHeight - 190) + 'px' });
  root.innerHTML = `
    <div class="dax-grip"></div><div class="dax-grip2"></div>
    <div class="dax-bar"><b>Drawing Atlas – linked view</b><button class="pop" title="Move to its own window">⧉</button><button class="x" title="Close">✕</button></div>
    <div class="dax-tools">
      <button data-a="back" title="Back (Alt+←)">◀</button><button data-a="fwd" title="Forward (Alt+→)">▶</button>
      <span class="lbl"></span>
      <button data-a="out" title="Zoom out">−</button><button data-a="in" title="Zoom in">+</button>
      <button data-a="fit" title="Whole sheet">Fit</button>
      <button data-a="main" title="Show this sheet in the main view">Open in main view</button>
    </div>
    <div class="dax-view"><img alt=""><div class="dax-ov"></div><div class="dax-empty">Click a callout, tag or spec note on the drawing to see where it leads.</div><div class="dax-busy">rendering…</div></div>
    <div class="dax-split"></div>
    <div class="dax-low">
      <div class="dax-tabs"><button data-t="refs" class="on">Referenced by</button><button data-t="sheets">Sheets</button><button data-t="search">Search</button><button data-t="here">Links here</button></div>
      <div class="dax-list"></div>
    </div>`;
  doc0.body.appendChild(root);

  const $ = (s) => root.querySelector(s);
  const view = $('.dax-view'), img = $('.dax-view img'), ov = $('.dax-ov'), empty = $('.dax-empty'), busy = $('.dax-busy');
  const list = $('.dax-list'), lbl = $('.dax-tools .lbl');

  let cur = null; // { page, view:{x,y,width,height}, hl }
  const hist = [], fut = [];
  let tab = 'refs', query = '', mainPage = 1;
  let pageSize = new Map();
  let rendered = null; // { vx, vy, s } the view the img shows
  let renderTimer = null, renderSeq = 0, abort = null, popup = null;

  // ---------- geometry ----------
  async function sizeOf(page) {
    if (!pageSize.has(page)) {
      const info = await api.getPageInfo(page);
      pageSize.set(page, { width: info.width, height: info.height });
    }
    return pageSize.get(page);
  }
  const box = () => ({ w: view.clientWidth || 1, h: view.clientHeight || 1 });
  // The scale and origin that fit `v` in the pane, centred.
  function fitOf(v) {
    const { w, h } = box();
    const s = Math.min(w / v.width, h / v.height);
    return { s, vx: v.x + v.width / 2 - w / s / 2, vy: v.y + v.height / 2 - h / s / 2 };
  }

  // ---------- rendering ----------
  function schedule(delay = 90) {
    clearTimeout(renderTimer);
    renderTimer = setTimeout(render, delay);
  }

  async function render() {
    if (!cur) return;
    const seq = ++renderSeq;
    abort?.abort();
    abort = new AbortController();
    const { width: PW, height: PH } = await sizeOf(cur.page);
    const f = fitOf(cur.view);
    const { w, h } = box();
    // Visible part of the page, clipped.
    const x0 = Math.max(0, f.vx), y0 = Math.max(0, f.vy);
    const x1 = Math.min(PW, f.vx + w / f.s), y1 = Math.min(PH, f.vy + h / f.s);
    if (x1 <= x0 || y1 <= y0) return;
    const rw = x1 - x0, rh = y1 - y0;
    const dpr = (view.ownerDocument.defaultView || window).devicePixelRatio || 1;
    let scale = f.s * dpr;
    scale = Math.min(scale, 2040 / rw, 2040 / rh, Math.sqrt(3_990_000 / (rw * rh)));
    busy.style.display = 'block';
    try {
      const tile = await api.renderPageTile(cur.page, { x: x0, y: y0, width: rw, height: rh }, { scale, signal: abort.signal });
      if (seq !== renderSeq) return;
      const url = URL.createObjectURL(tile.blob);
      await new Promise((res) => { img.onload = res; img.onerror = res; img.src = url; });
      if (img.dataset.url) URL.revokeObjectURL(img.dataset.url);
      img.dataset.url = url;
      rendered = { vx: f.vx, vy: f.vy, s: f.s };
      img.style.width = rw * f.s + 'px';
      img.style.height = rh * f.s + 'px';
      img.style.left = (x0 - f.vx) * f.s + 'px';
      img.style.top = (y0 - f.vy) * f.s + 'px';
      img.style.transform = ov.style.transform = '';
      drawOverlay(f);
    } catch (e) {
      if (e?.name !== 'AbortError') console.warn('[drawing-atlas] render', e);
    } finally {
      if (seq === renderSeq) busy.style.display = 'none';
    }
  }

  function drawOverlay(f) {
    const a = atlas();
    const pos = (r) => `left:${(r.x - f.vx) * f.s}px;top:${(r.y - f.vy) * f.s}px;width:${r.width * f.s}px;height:${r.height * f.s}px`;
    let html = '';
    for (const l of a?.links || []) {
      if (l.page !== cur.page || !a.show[l.kind === 'sheet' ? 'callout' : l.kind]) continue;
      html += `<div class="dax-l ${l.kind}" data-id="${esc(l.id)}" title="${esc(l.label)} → ${esc(l.target.label)}" style="${pos(l.rect)}"></div>`;
    }
    if (cur.hl) html += `<div class="dax-hl" style="${pos(cur.hl)}"></div>`;
    ov.innerHTML = html;
  }

  // Live preview while panning/zooming: move the bitmap, re-render after.
  function preview() {
    if (!rendered || !cur) return;
    const f = fitOf(cur.view);
    const k = f.s / rendered.s;
    const t = `translate(${(rendered.vx - f.vx) * f.s}px,${(rendered.vy - f.vy) * f.s}px) scale(${k})`;
    img.style.transform = t;
    ov.style.transform = t;
    schedule();
  }

  // ---------- navigation ----------
  async function show(target, { push = true } = {}) {
    const { width: PW, height: PH } = await sizeOf(target.page);
    let v = target.view;
    if (!v && target.rect && target.zoom !== false) {
      // Zoom to the target with room around it.
      const r = target.rect, m = Math.max(r.width, r.height) * 6 + 120;
      v = { x: r.x + r.width / 2 - m, y: r.y + r.height / 2 - m * 0.7, width: m * 2, height: m * 1.4 };
    }
    if (!v) v = { x: 0, y: 0, width: PW, height: PH };
    if (push && cur) { hist.push(cur); fut.length = 0; }
    cur = { page: target.page, view: { ...v }, hl: target.rect || null, label: target.label || '' };
    empty.style.display = 'none';
    rendered = null;
    img.removeAttribute('src');
    ov.innerHTML = '';
    refreshTools();
    if (tab === 'here') refreshList();
    render();
  }

  function back() { if (hist.length) { fut.push(cur); cur = hist.pop(); afterJump(); } }
  function fwd() { if (fut.length) { hist.push(cur); cur = fut.pop(); afterJump(); } }
  function afterJump() { rendered = null; refreshTools(); if (tab === 'here') refreshList(); render(); }

  function sheetLabel(page) {
    const s = atlas()?.sheets.find((x) => x.page === page);
    return s?.number ? `${s.number}  ${s.title}` : `Page ${page}`;
  }

  function refreshTools() {
    root.querySelector('[data-a=back]').disabled = !hist.length;
    root.querySelector('[data-a=fwd]').disabled = !fut.length;
    for (const a of ['in', 'out', 'fit', 'main']) root.querySelector(`[data-a=${a}]`).disabled = !cur;
    lbl.textContent = cur ? `${sheetLabel(cur.page)}${cur.label && !cur.label.startsWith(sheetLabel(cur.page).split(' ')[0]) ? ' · ' + cur.label : ''}` : '';
    lbl.title = lbl.textContent;
    onStatus?.({ back: hist.length > 0, fwd: fut.length > 0 });
  }

  async function zoom(k, px, py) {
    if (!cur) return;
    const f = fitOf(cur.view);
    const { w, h } = box();
    px ??= w / 2; py ??= h / 2;
    const ax = f.vx + px / f.s, ay = f.vy + py / f.s;
    const v = cur.view;
    const nw = Math.max(40, Math.min(v.width / k, 20000)), nh = v.height * (nw / v.width);
    cur.view = { x: ax - (ax - v.x) * (nw / v.width), y: ay - (ay - v.y) * (nh / v.height), width: nw, height: nh };
    preview();
  }

  // ---------- lists ----------
  function refreshList() {
    const a = atlas();
    for (const b of root.querySelectorAll('.dax-tabs button')) b.classList.toggle('on', b.dataset.t === tab);
    if (!a) { list.innerHTML = '<div class="dax-note">Run <b>Scan set</b> on the Drawing Atlas tab to find sheets and links.</div>'; return; }
    let html = '';
    if (tab === 'sheets') {
      const groups = new Map();
      for (const s of a.sheets) {
        const g = s.discipline === 'SPEC' ? 'Specifications' : (DISCIPLINES[s.discipline] || 'Other');
        if (!groups.has(g)) groups.set(g, []);
        groups.get(g).push(s);
      }
      for (const [g, arr] of groups) {
        html += `<div class="dax-g">${esc(g)}</div>`;
        for (const s of arr) {
          const n = a.links.filter((l) => l.target.page === s.page && l.page !== s.page).length;
          html += `<div class="dax-r${s.page === mainPage ? ' cur' : ''}" data-page="${s.page}" title="Click: show here · Double-click: open in main view"><span class="n">${esc(s.number || 'p.' + s.page)}</span><span class="t">${esc(s.title || (s.isSpec ? 'Specification' : ''))}</span><span class="k">${n ? n + ' refs' : ''}</span></div>`;
        }
      }
    } else if (tab === 'search') {
      html += `<input class="dax-q" placeholder="Search all sheets…" value="${esc(query)}">`;
      const hits = query.trim().length >= 2 ? a.search(query) : [];
      const q = query.trim().toLowerCase();
      for (const [i, h] of hits.entries()) {
        const j = h.text.toLowerCase().indexOf(q);
        const t = esc(h.text.slice(0, j)) + '<mark>' + esc(h.text.slice(j, j + q.length)) + '</mark>' + esc(h.text.slice(j + q.length));
        html += `<div class="dax-r" data-hit="${i}"><span class="n">${esc(h.sheet)}</span><span class="t">${t}</span></div>`;
      }
      if (q.length >= 2 && !hits.length) html += '<div class="dax-note">No matches.</div>';
      list.innerHTML = html;
      const inp = list.querySelector('.dax-q');
      inp.oninput = () => { query = inp.value; const p = inp.selectionStart; refreshList(); const n = list.querySelector('.dax-q'); n.focus(); n.setSelectionRange(p, p); };
      list._hits = hits;
      return;
    } else {
      const page = tab === 'refs' ? mainPage : cur?.page;
      const arr = page == null ? [] : (tab === 'refs' ? a.links.filter((l) => l.target.page === page && l.page !== page) : a.links.filter((l) => l.page === page));
      html += `<div class="dax-note">${tab === 'refs' ? `Places that refer to <b>${esc(sheetLabel(page))}</b> (main view)` : (page ? `Links on <b>${esc(sheetLabel(page))}</b> (this pane)` : 'Nothing shown yet.')}</div>`;
      for (const l of arr) {
        const other = tab === 'refs' ? l.page : l.target.page;
        html += `<div class="dax-r" data-link="${esc(l.id)}"><span class="n">${esc(l.label)}</span><span class="t">${tab === 'refs' ? 'on ' : '→ '}${esc(sheetLabel(other))}</span><span class="k">${l.kind}</span></div>`;
      }
    }
    list.innerHTML = html;
  }

  // ---------- events ----------
  root.querySelector('.x').onclick = () => onClose();
  root.querySelector('.pop').onclick = () => popOut();
  root.querySelector('.dax-tools').onclick = (e) => {
    const a = e.target.closest('button')?.dataset.a;
    if (a === 'back') back();
    else if (a === 'fwd') fwd();
    else if (a === 'in') zoom(1.4);
    else if (a === 'out') zoom(1 / 1.4);
    else if (a === 'fit' && cur) sizeOf(cur.page).then((s) => { cur.view = { x: 0, y: 0, ...s }; rendered = null; render(); });
    else if (a === 'main' && cur) goMain(cur.page);
  };
  root.querySelector('.dax-tabs').onclick = (e) => {
    const t = e.target.closest('button')?.dataset.t;
    if (t) { tab = t; refreshList(); }
  };
  list.onclick = (e) => {
    const r = e.target.closest('.dax-r');
    if (!r) return;
    const a = atlas();
    if (r.dataset.page) {
      const p = +r.dataset.page;
      show({ page: p, rect: null, view: null, label: '' });
    } else if (r.dataset.hit) {
      const h = list._hits[+r.dataset.hit];
      show({ page: h.page, rect: h.rect, label: `“${h.text}”` });
    } else if (r.dataset.link) {
      const l = a.links.find((x) => x.id === r.dataset.link);
      if (!l) return;
      if (tab === 'refs') show({ page: l.page, rect: l.rect, label: `${l.label} on ${sheetLabel(l.page)}` });
      else show(l.target);
    }
  };
  list.ondblclick = (e) => {
    const r = e.target.closest('.dax-r[data-page]');
    if (r) goMain(+r.dataset.page);
  };
  ov.onclick = (e) => {
    const el = e.target.closest('.dax-l');
    if (!el || moved) return;
    const l = atlas()?.links.find((x) => x.id === el.dataset.id);
    if (l) show(l.target);
  };

  let drag = null, moved = false;
  view.onpointerdown = (e) => {
    if (!cur || e.button !== 0) return;
    drag = { x: e.clientX, y: e.clientY, v: { ...cur.view } };
    moved = false;
  };
  view.onpointermove = (e) => {
    if (!drag) return;
    const dx = e.clientX - drag.x, dy = e.clientY - drag.y;
    if (!moved && Math.hypot(dx, dy) < 4) return;
    // Capture only once a drag starts: capturing on press would retarget the
    // click away from a link box.
    if (!moved) view.setPointerCapture(e.pointerId);
    moved = true;
    view.classList.add('drag');
    const s = fitOf(drag.v).s;
    cur.view = { ...drag.v, x: drag.v.x - dx / s, y: drag.v.y - dy / s };
    preview();
  };
  view.onpointerup = () => { drag = null; view.classList.remove('drag'); setTimeout(() => { moved = false; }, 0); };
  view.onwheel = (e) => {
    e.preventDefault();
    const r = view.getBoundingClientRect();
    zoom(e.deltaY < 0 ? 1.18 : 1 / 1.18, e.clientX - r.left, e.clientY - r.top);
  };
  const onKey = (e) => {
    if (!e.altKey) return;
    if (e.key === 'ArrowLeft') { back(); e.preventDefault(); }
    if (e.key === 'ArrowRight') { fwd(); e.preventDefault(); }
  };
  root.addEventListener('keydown', onKey);
  root.tabIndex = -1;

  // Move by the title bar; resize by the left edge, the corner and the list splitter.
  function dragger(el, fn) {
    el.onpointerdown = (e) => {
      if (e.target.closest('button') || root.classList.contains('popped')) return;
      const r = root.getBoundingClientRect(), st = { x: e.clientX, y: e.clientY, r, low: $('.dax-low').offsetHeight };
      el.setPointerCapture(e.pointerId);
      el.onpointermove = (m) => fn(m.clientX - st.x, m.clientY - st.y, st);
      el.onpointerup = () => { el.onpointermove = null; schedule(30); };
    };
  }
  dragger($('.dax-bar'), (dx, dy, st) => {
    root.style.right = 'auto';
    root.style.left = Math.max(0, Math.min(innerWidth - 80, st.r.left + dx)) + 'px';
    root.style.top = Math.max(0, Math.min(innerHeight - 40, st.r.top + dy)) + 'px';
  });
  const widen = (dx, st) => {
    const w = Math.max(320, st.r.width - dx);
    root.style.right = 'auto';
    root.style.left = st.r.right - w + 'px';
    root.style.width = w + 'px';
  };
  dragger($('.dax-grip'), (dx, dy, st) => { widen(dx, st); preview(); });
  dragger($('.dax-grip2'), (dx, dy, st) => { widen(dx, st); root.style.height = Math.max(260, st.r.height + dy) + 'px'; preview(); });
  dragger($('.dax-split'), (dx, dy, st) => { $('.dax-low').style.height = Math.max(60, st.low - dy) + 'px'; preview(); });
  const ro = new ResizeObserver(() => preview());
  ro.observe(view);

  function popOut() {
    if (popup && !popup.closed) return;
    const w = window.open('', 'drawing-atlas', 'popup=yes,width=760,height=900');
    if (!w) { alert('This build cannot open a separate window. Drag the pane instead.'); return; }
    popup = w;
    const st = w.document.createElement('style');
    st.textContent = CSS + 'html,body{margin:0;height:100%;overflow:hidden}';
    w.document.head.appendChild(st);
    w.document.title = 'Drawing Atlas';
    root.classList.add('popped');
    w.document.body.appendChild(root);
    root.querySelector('.pop').style.display = 'none';
    w.addEventListener('keydown', onKey);
    w.addEventListener('beforeunload', dock);
    preview();
  }
  function dock() {
    if (!root.classList.contains('popped')) return;
    root.classList.remove('popped');
    root.querySelector('.pop').style.display = '';
    doc0.body.appendChild(root);
    popup = null;
    preview();
  }
  async function closePopup() {
    if (!popup) return;
    try {
      const WebviewWindow = window.__TAURI__?.webviewWindow?.WebviewWindow;
      const win = WebviewWindow ? await WebviewWindow.getByLabel('extensie-venster') : null;
      await win?.close();
    } catch { /* not in Tauri: a plain window */ }
    try { popup.close(); } catch { /* already gone */ }
    popup = null;
  }

  async function goMain(page) {
    const info = api.getDocumentInfo();
    if (info) await api.navigateToPage({ documentId: info.id, page });
  }

  refreshTools();
  refreshList();

  return {
    show,
    back,
    fwd,
    canBack: () => hist.length > 0,
    canFwd: () => fut.length > 0,
    setMainPage(p) { mainPage = p; if (tab === 'refs' || tab === 'sheets') refreshList(); },
    refresh() { pageSize = new Map(); refreshList(); refreshTools(); if (cur) render(); },
    reset() { cur = null; hist.length = fut.length = 0; pageSize = new Map(); rendered = null; img.removeAttribute('src'); ov.innerHTML = ''; empty.style.display = 'flex'; refreshTools(); refreshList(); },
    focus() { root.focus(); },
    destroy() {
      ro.disconnect();
      abort?.abort();
      clearTimeout(renderTimer);
      if (popup) { dock(); closePopup(); }
      if (img.dataset.url) URL.revokeObjectURL(img.dataset.url);
      root.remove();
      style.remove();
    },
  };
}
