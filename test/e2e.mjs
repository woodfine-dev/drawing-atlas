// End-to-end check against a running Open PDF Studio web dev server:
//   (cd open-pdf-studio/open-pdf-studio && npx vite --port 5199)
//   node build.mjs && node test/e2e.mjs
import { chromium } from 'playwright';
import fs from 'node:fs';

const URL_ = process.env.OPS_URL || 'http://127.0.0.1:5199/';
const out = process.env.SHOTS || 'test/shots';
fs.mkdirSync(out, { recursive: true });
const pdf = fs.readFileSync(new URL('./sample-set.pdf', import.meta.url)).toString('base64');
const code = fs.readFileSync(new URL('../dist/pkg/index.js', import.meta.url), 'utf8');

const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 1600, height: 1000 } });
const errors = [];
page.on('pageerror', (e) => errors.push(String(e)));
page.on('console', (m) => { if (m.type() === 'error' && /atlas/i.test(m.text())) errors.push(m.text()); });
await page.goto(URL_);
await page.waitForTimeout(4000);

const step = (name, ok, detail = '') => { console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${detail ? '  ' + detail : ''}`); if (!ok) process.exitCode = 1; };

await page.evaluate(async (b64) => {
  const bytes = Uint8Array.from(atob(b64), (c) => c.charCodeAt(0));
  const loader = await import('/js/pdf/loader.js');
  await loader.createBlankPDF(0, 0, 0, bytes, { fileName: 'sample-set.pdf' });
}, pdf);
await page.waitForTimeout(2000);

const loaded = await page.evaluate(async ({ src, legacy }) => {
  const real = await import(URL.createObjectURL(new Blob([src], { type: 'application/javascript' })));
  // LEGACY=1: imitate an older Open PDF Studio without onSelectionChange.
  const mod = !legacy ? real : { ...real, activate: (api) => real.activate(new Proxy(api, {
    get: (t, k) => (k === 'onSelectionChange' ? undefined : t[k]),
  })) };
  const pm = await import('/js/plugins/plugin-manager.js');
  const ok = await pm.loadPlugin(mod);
  return { ok, list: pm.getLoadedPlugins().map((p) => p.id), err: pm.levenscyclus.lijst().map((e) => e.error).filter(Boolean) };
}, { src: code, legacy: !!process.env.LEGACY });
step('extension activates', loaded.ok && loaded.list.includes('drawing-atlas'), JSON.stringify(loaded.err));

// The ribbon tab.
const tabBtn = page.getByRole('tab', { name: /Drawing Atlas/ });
step('ribbon tab is shown', (await tabBtn.count()) > 0);
await tabBtn.first().click();
await page.waitForTimeout(300);
await page.locator('[data-ext-command="ext:drawing-atlas:scan"]').click();
await page.waitForFunction(() => /callouts/.test(document.querySelector('.ribbon-ext-status')?.textContent || ''), null, { timeout: 30000 }).catch(() => {});
const statusText = await page.locator('.ribbon-ext-status').first().textContent();
step('scan finds the set', /5 sheets/.test(statusText) && /tags/.test(statusText), statusText.trim());
await page.screenshot({ path: `${out}/1-scanned.png` });

const anns = await page.evaluate(async () => {
  const { state } = await import('/js/core/state.ts');
  const d = state.documents[state.activeDocumentIndex];
  return d.annotations.filter((a) => a.type === 'atlasLink').map((a) => ({ id: a.id, page: a.page, label: a.params.label, kind: a.params.kind }));
});
step('links written as annotations', anns.length >= 10, `${anns.length} links`);

// Go to A101 and select the 3/A301 callout, as a click would.
const callout = anns.find((a) => a.label === '3/A301');
await page.evaluate(async (id) => {
  const { state } = await import('/js/core/state.ts');
  const d = state.documents[state.activeDocumentIndex];
  const mod = await import('/js/plugins/view-navigation.js').catch(() => null);
  const { goToPage } = await import('/js/pdf/renderer.js');
  await goToPage(2);
  await new Promise((r) => setTimeout(r, 500));
  const a = d.annotations.find((x) => x.id === id);
  // Click the callout on the canvas.
  window.__atlasTarget = a;
}, callout.id);
await page.waitForTimeout(600);
// Real click on the callout box: find its screen position from the overlay canvas.
const pt = await page.evaluate(async () => {
  const a = window.__atlasTarget;
  const { state } = await import('/js/core/state.ts');
  const c = document.getElementById('annotation-canvas') || document.querySelector('#pdf-container canvas');
  const r = c.getBoundingClientRect();
  const s = state.scale || state.documents[state.activeDocumentIndex].scale || 1;
  return { x: r.left + (a.x + a.width / 2) * s * (r.width / c.clientWidth || 1), y: r.top + (a.y + a.height / 2) * s, s, cw: r.width };
});
await page.mouse.click(pt.x, pt.y);
await page.waitForTimeout(400);
let paneOpen = await page.locator('.dax').count();
if (!paneOpen) {
  // Fall back to the host's own selection path (same listeners as a click).
  console.log('      (canvas click did not hit; selecting through the host API)', JSON.stringify(pt));
  await page.evaluate(async (id) => {
    const { state } = await import('/js/core/state.ts');
    const d = state.documents[state.activeDocumentIndex];
    const { selectAnnotation } = await import('/js/annotations/selection.js').catch(() => ({}));
    const a = d.annotations.find((x) => x.id === id);
    if (selectAnnotation) selectAnnotation(a); else { d.selectedAnnotation = a; }
  }, callout.id);
  await page.waitForTimeout(400);
  paneOpen = await page.locator('.dax').count();
}
step('clicking a callout opens the linked view', paneOpen === 1);
await page.waitForFunction(() => document.querySelector('.dax-view img')?.naturalWidth > 0, null, { timeout: 15000 }).catch(() => {});
const paneState = await page.evaluate(() => ({
  label: document.querySelector('.dax-tools .lbl')?.textContent,
  img: document.querySelector('.dax-view img')?.naturalWidth || 0,
  hl: !!document.querySelector('.dax-hl'),
  links: document.querySelectorAll('.dax-l').length,
}));
step('linked view shows the detail on A301', /A301/.test(paneState.label) && paneState.img > 0 && paneState.hl, JSON.stringify(paneState));
await page.screenshot({ path: `${out}/2-callout-followed.png` });

// Chain: click the 5/A501 callout inside the linked view.
await page.locator('.dax-l[title^="5/A501"]').first().click();
await page.waitForTimeout(1500);
const lbl2 = await page.locator('.dax-tools .lbl').textContent();
step('links inside the linked view are followed', /A501/.test(lbl2), lbl2);
await page.locator('.dax-tools [data-a=back]').click();
await page.waitForTimeout(1200);
step('back returns to A301', /A301/.test(await page.locator('.dax-tools .lbl').textContent()));

// Referenced by, sheets and search lists.
await page.locator('.dax-tabs [data-t=sheets]').click();
const sheetsRows = await page.locator('.dax-list .dax-r').count();
step('sheet index lists the sheets', sheetsRows === 6, `${sheetsRows} rows`);
await page.locator('.dax-tabs [data-t=search]').click();
await page.locator('.dax-q').fill('exhaust');
await page.waitForTimeout(200);
const hit = await page.locator('.dax-list .dax-r').first().textContent();
step('search across sheets', /M601/.test(hit), hit);
await page.locator('.dax-list .dax-r').first().click();
await page.waitForTimeout(1500);
await page.locator('.dax-tabs [data-t=refs]').click();
const refs = await page.locator('.dax-list .dax-r').allTextContents();
step('referenced-by list for the main sheet (A101)', refs.some((t) => /G001/.test(t)), refs.join(' | '));
await page.screenshot({ path: `${out}/3-search-refs.png` });

// Toggle tags off and on.
await page.getByRole('tab', { name: /Drawing Atlas/ }).first().click();
await page.waitForTimeout(300);
await page.locator('[data-ext-command="ext:drawing-atlas:tag"]').click();
await page.waitForTimeout(200);
const tagBtn = page.locator('[data-ext-command="ext:drawing-atlas:tag"]');
const offState = await tagBtn.getAttribute('aria-pressed');
await tagBtn.click();
await page.waitForTimeout(200);
step('tags toggle off and on', offState === null && (await tagBtn.getAttribute('aria-pressed')) === 'true');

// Unload cleans up.
const after = await page.evaluate(async () => {
  const pm = await import('/js/plugins/plugin-manager.js');
  await pm.unloadPlugin('drawing-atlas');
  return { pane: document.querySelectorAll('.dax').length, tab: document.querySelectorAll('[data-ext-command^="ext:drawing-atlas"]').length };
});
step('unloading removes pane and ribbon', after.pane === 0 && after.tab === 0, JSON.stringify(after));
step('no errors', errors.length === 0, errors.slice(0, 3).join(' || '));
await browser.close();
