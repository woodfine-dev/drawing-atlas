// Drawing Atlas for Open PDF Studio.
//
// Turns a drawing set into a linked atlas, like the Alliston Apartments
// drawing viewer: detail callouts lead to their detail, equipment tags to
// their schedule row, spec notes to the spec section, and every sheet knows
// which sheets refer to it. A linked view beside the drawing shows where a
// link leads without leaving the sheet you are on.

import { buildAtlas, searchPages } from './detect.js';
import { createPane } from './pane.js';

export const manifest = {
  id: 'drawing-atlas',
  name: 'Drawing Atlas',
  version: '0.1.1',
};

const TYPE = 'atlasLink';
const COLORS = { callout: '#2f80ed', sheet: '#2f80ed', tag: '#12a589', spec: '#8e5bd9' };
const ICON = {
  scan: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5"><rect x="3" y="3" width="13" height="17"/><circle cx="17" cy="16" r="4"/><line x1="20" y1="19" x2="22" y2="21"/><line x1="6" y1="7" x2="13" y2="7"/><line x1="6" y1="10" x2="11" y2="10"/></svg>',
  pane: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5"><rect x="2" y="4" width="20" height="16"/><line x1="13" y1="4" x2="13" y2="20"/><circle cx="17.5" cy="10" r="2.5"/></svg>',
  back: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5"><polyline points="14,6 8,12 14,18"/></svg>',
  fwd: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5"><polyline points="10,6 16,12 10,18"/></svg>',
  callout: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5"><circle cx="12" cy="12" r="8"/><line x1="4" y1="12" x2="20" y2="12"/></svg>',
  tag: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5"><rect x="3" y="8" width="18" height="8" rx="2"/></svg>',
  spec: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5"><path d="M6 3h9l3 3v15H6z"/><line x1="9" y1="10" x2="15" y2="10"/><line x1="9" y1="14" x2="15" y2="14"/></svg>',
  clear: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5"><path d="M5 7h14M9 7V4h6v3M7 7l1 13h8l1-13"/></svg>',
  export: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5"><path d="M10 14a4 4 0 0 1 0-6l2-2a4 4 0 0 1 6 6l-1 1"/><path d="M14 10a4 4 0 0 1 0 6l-2 2a4 4 0 0 1-6-6l1-1"/></svg>',
};

let api = null, tab = null, pane = null, stops = [], scanAbort = null;
const show = { callout: true, tag: true, spec: true };
let openIn = 'pane';
const atlases = new Map(); // documentId -> { sheets, links, pages, search }
const mainHist = [], mainFut = [];

const docId = () => api.getDocumentInfo()?.id ?? null;
const atlasNow = () => {
  const a = atlases.get(docId());
  return a ? { ...a, show } : null;
};
const status = (text, tone = 'neutral') => tab?.update('status', { text: String(text).slice(0, 40), tone });

// ---------- the link annotation ----------
function visible(a) {
  const k = a.params?.kind === 'sheet' ? 'callout' : a.params?.kind;
  return show[k] !== false;
}
const linkType = {
  create: () => null,
  render(ctx, a) {
    if (!visible(a)) return;
    const c = COLORS[a.params?.kind] || COLORS.callout;
    ctx.save();
    ctx.globalAlpha = 0.16;
    ctx.fillStyle = c;
    ctx.fillRect(a.x, a.y, a.width, a.height);
    ctx.globalAlpha = 0.9;
    ctx.strokeStyle = c;
    ctx.lineWidth = 1.2;
    if (a.params?.kind === 'sheet') ctx.setLineDash([4, 3]);
    ctx.strokeRect(a.x, a.y, a.width, a.height);
    ctx.restore();
  },
  hitTest: (x, y, a, tol = 0) => visible(a) && x >= a.x - tol && x <= a.x + a.width + tol && y >= a.y - tol && y <= a.y + a.height + tol,
  getBounds: (a) => ({ x: a.x, y: a.y, width: a.width, height: a.height }),
};

// ---------- scanning ----------
async function readAll(signal, onPage) {
  const info = api.getDocumentInfo();
  const pages = [];
  for (let p = 1; p <= info.pageCount; p++) {
    const [pi, content] = await Promise.all([api.getPageInfo(p, { signal }), api.readPageContent(p, { signal })]);
    pages.push({ page: p, width: pi.width, height: pi.height, text: content.text.map(({ text, x, y, width, height }) => ({ text, x, y, width, height })) });
    onPage?.(p, info.pageCount);
  }
  return pages;
}

function store(id, pages, model) {
  const a = { sheets: model.sheets, links: model.links, pages, search: (q) => searchPages(pages, model.sheets, q) };
  atlases.set(id, a);
  return a;
}

async function scan() {
  const info = api.getDocumentInfo();
  if (!info) return status('Open a drawing set first', 'warning');
  scanAbort?.abort();
  const ctl = (scanAbort = new AbortController());
  tab.update('scan', { disabled: true });
  try {
    const pages = await readAll(ctl.signal, (p, n) => status(`Reading ${p}/${n}…`));
    const model = buildAtlas(structuredClone(pages));
    status('Writing links…');
    // Replace this extension's links in one undo step.
    for (let p = 1; p <= info.pageCount; p++) await api.waitForPageAnnotations(p, { signal: ctl.signal });
    const ops = api.getAnnotations().filter((a) => a.type === TYPE).map((a) => ({ op: 'delete', id: a.id }));
    for (const l of model.links) {
      ops.push({ op: 'create', annotation: {
        id: l.id, type: TYPE, page: l.page, x: l.rect.x, y: l.rect.y, width: l.rect.width, height: l.rect.height,
        printable: false, subject: `Drawing Atlas: ${l.label}`,
        params: { kind: l.kind, label: l.label, exact: l.exact, target: l.target },
      } });
    }
    if (ops.length) api.applyAnnotationBatch(ops);
    store(info.id, pages, model);
    const n = (k) => model.links.filter((l) => l.kind === k).length;
    const sheets = model.sheets.filter((s) => s.number).length;
    status(`${sheets} sheets · ${n('callout') + n('sheet')} callouts · ${n('tag')} tags · ${n('spec')} specs`, 'success');
    pane?.refresh();
  } catch (e) {
    if (e?.name === 'AbortError') status('Scan cancelled', 'warning');
    else { console.error('[drawing-atlas] scan', e); status('Scan failed: ' + (e.message || e), 'error'); }
  } finally {
    tab.update('scan', { disabled: false });
    if (scanAbort === ctl) scanAbort = null;
  }
}

// A document that was scanned before (its links are saved with it): rebuild
// the sheet index and search without writing anything.
async function indexQuietly() {
  const info = api.getDocumentInfo();
  if (!info || atlases.has(info.id)) return;
  const saved = api.getAnnotations().some((a) => a.type === TYPE);
  if (!saved) return;
  try {
    const ctl = new AbortController();
    const pages = await readAll(ctl.signal);
    if (docId() !== info.id) return;
    const model = buildAtlas(structuredClone(pages));
    // Keep the links as saved (the user may have edited or deleted some).
    const links = api.getAnnotations().filter((a) => a.type === TYPE).map((a) => ({
      id: a.id, page: a.page, rect: { x: a.x, y: a.y, width: a.width, height: a.height }, ...a.params,
    }));
    store(info.id, pages, { sheets: model.sheets, links: links.length ? links : model.links });
    pane?.refresh();
  } catch (e) { console.warn('[drawing-atlas] index', e); }
}

async function clearLinks() {
  const info = api.getDocumentInfo();
  if (!info) return;
  for (let p = 1; p <= info.pageCount; p++) await api.waitForPageAnnotations(p);
  const ops = api.getAnnotations().filter((a) => a.type === TYPE).map((a) => ({ op: 'delete', id: a.id }));
  if (ops.length) api.applyAnnotationBatch(ops);
  atlases.delete(info.id);
  pane?.reset();
  status(`Removed ${ops.length} links`);
}

// Standard, invisible PDF links: they work in every PDF reader.
async function exportPdfLinks() {
  const a = atlases.get(docId());
  if (!a) return status('Scan the set first', 'warning');
  if (!api.features?.pdfLinks) return status('This version cannot add PDF links', 'error');
  const links = a.links.map((l) => ({
    page: l.page, rect: l.rect,
    target: l.target.view ? { page: l.target.page, x: l.target.view.x, y: l.target.view.y }
      : l.target.rect ? { page: l.target.page, x: Math.max(0, l.target.rect.x - 200), y: Math.max(0, l.target.rect.y - 200) }
        : { page: l.target.page },
  }));
  try {
    let added = 0;
    for (let i = 0; i < links.length; i += 5000) added += (await api.addPdfLinks(links.slice(i, i + 5000))).added ?? 0;
    status(`Added ${added} PDF links`, 'success');
  } catch (e) { status('PDF links: ' + (e.message || e), 'error'); }
}

// ---------- following links ----------
function openPane() {
  if (pane) return pane;
  pane = createPane({ api, atlas: atlasNow, onClose: closePane, onStatus: syncNav });
  pane.setMainPage(api.getDocumentInfo()?.currentPage ?? 1);
  tab.update('pane', { active: true });
  return pane;
}
function closePane() {
  pane?.destroy();
  pane = null;
  tab?.update('pane', { active: false });
  syncNav();
}
function syncNav() {
  const inPane = openIn === 'pane' && pane;
  tab?.update('back', { disabled: !(inPane ? pane.canBack() : mainHist.length) });
  tab?.update('fwd', { disabled: !(inPane ? pane.canFwd() : mainFut.length) });
}

async function goMain(page) {
  const info = api.getDocumentInfo();
  if (!info || info.currentPage === page) return;
  mainHist.push(info.currentPage);
  mainFut.length = 0;
  await api.navigateToPage({ documentId: info.id, page });
  syncNav();
}

function follow(a) {
  const t = a.params?.target;
  if (!t) return;
  if (openIn === 'pane') openPane().show(t);
  else goMain(t.page);
}

async function navBack() {
  if (openIn === 'pane' && pane) return pane.back();
  const info = api.getDocumentInfo();
  if (!info || !mainHist.length) return;
  mainFut.push(info.currentPage);
  await api.navigateToPage({ documentId: info.id, page: mainHist.pop() });
  syncNav();
}
async function navFwd() {
  if (openIn === 'pane' && pane) return pane.fwd();
  const info = api.getDocumentInfo();
  if (!info || !mainFut.length) return;
  mainHist.push(info.currentPage);
  await api.navigateToPage({ documentId: info.id, page: mainFut.pop() });
  syncNav();
}

function setShow(kind) {
  show[kind] = !show[kind];
  tab.update(kind, { active: show[kind] });
  api.redrawAnnotations();
  pane?.refresh();
}

// ---------- lifecycle ----------
export async function activate(hostApi) {
  api = hostApi;
  // Check by method, not by feature flag: releases differ in what they offer.
  const missing = ['registerAnnotationType', 'registerRibbonTab', 'getDocumentInfo', 'getPageInfo', 'readPageContent',
    'renderPageTile', 'waitForPageAnnotations', 'getAnnotations', 'applyAnnotationBatch', 'redrawAnnotations',
    'navigateToPage', 'onDocumentEvent'].filter((m) => typeof api[m] !== 'function');
  if (missing.length) throw new Error(`Drawing Atlas needs a newer Open PDF Studio (missing ${missing.join(', ')})`);

  api.registerAnnotationType(TYPE, linkType);

  tab = api.registerRibbonTab({
    id: 'main',
    label: 'Drawing Atlas',
    icon: ICON.pane,
    groups: [
      { id: 'links', label: 'Links', items: [
        { type: 'action', id: 'scan', label: 'Scan set', title: 'Find sheets, detail callouts, tags and spec notes, and link them', icon: ICON.scan, onRun: scan },
        { type: 'action', id: 'export', label: 'Add PDF links', title: 'Also write standard PDF links, which work in any PDF reader', icon: ICON.export, size: 'medium', onRun: exportPdfLinks },
        { type: 'action', id: 'clear', label: 'Remove links', title: 'Remove the Drawing Atlas links from this document', icon: ICON.clear, size: 'medium', onRun: clearLinks },
      ] },
      { id: 'show', label: 'Show', items: [
        { type: 'action', id: 'callout', label: 'Callouts', title: 'Detail callouts and sheet references', icon: ICON.callout, size: 'small', active: true, onRun: () => setShow('callout') },
        { type: 'action', id: 'tag', label: 'Tags', title: 'Equipment and member tags linked to schedules', icon: ICON.tag, size: 'small', active: true, onRun: () => setShow('tag') },
        { type: 'action', id: 'spec', label: 'Specs', title: 'Notes that refer to a specification section', icon: ICON.spec, size: 'small', active: true, onRun: () => setShow('spec') },
      ] },
      { id: 'view', label: 'Navigate', items: [
        { type: 'action', id: 'pane', label: 'Linked view', title: 'Show a second, linked view beside the drawing', icon: ICON.pane, onRun: () => (pane ? closePane() : openPane()) },
        { type: 'action', id: 'back', label: 'Back', title: 'Back', icon: ICON.back, size: 'medium', disabled: true, onRun: navBack },
        { type: 'action', id: 'fwd', label: 'Forward', title: 'Forward', icon: ICON.fwd, size: 'medium', disabled: true, onRun: navFwd },
        { type: 'dropdown', id: 'openin', label: 'Open links in', options: [{ id: 'pane', label: 'Linked view' }, { id: 'main', label: 'Main view' }], value: 'pane',
          onChange: (v) => { openIn = v; syncNav(); } },
        { type: 'status', id: 'status', label: 'Atlas', text: 'Not scanned', tone: 'neutral' },
      ] },
    ],
  });

  if (typeof api.onSelectionChange === 'function') {
    stops.push(api.onSelectionChange((sel) => {
      if (sel.length === 1 && sel[0].type === TYPE) follow(sel[0]);
    }));
  } else {
    // Older releases: a listener per annotation type (null on deselect).
    // The host removes it when the extension is unloaded.
    api.registerSelectionListener(TYPE, (a) => { if (a) follow(a); });
  }
  stops.push(api.onDocumentEvent('pageChanged', () => pane?.setMainPage(api.getDocumentInfo()?.currentPage ?? 1)));
  stops.push(api.onDocumentEvent('documentChanged', () => {
    mainHist.length = mainFut.length = 0;
    pane?.reset();
    pane?.setMainPage(api.getDocumentInfo()?.currentPage ?? 1);
    syncNav();
    const a = atlases.get(docId());
    status(a ? `${a.links.length} links` : 'Not scanned');
    indexQuietly();
  }));
  indexQuietly();
}

export function deactivate() {
  scanAbort?.abort();
  stops.forEach((s) => { try { s(); } catch { /* host already removed it */ } });
  stops = [];
  closePane();
  tab = null;
  atlases.clear();
}
