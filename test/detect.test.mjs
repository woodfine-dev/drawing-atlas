// node --test test/
// Reads test/sample-set.pdf the way Open PDF Studio's readPageContent does
// (pdf.js text, viewport at scale 1, baseline y, top-left origin) and checks
// the link model.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { getDocument } from 'pdfjs-dist/legacy/build/pdf.mjs';
import { buildAtlas, backlinks, searchPages, tokenize } from '../src/detect.js';

async function readSet(file) {
  const pdf = await getDocument({ data: new Uint8Array(fs.readFileSync(file)) }).promise;
  const pages = [];
  for (let n = 1; n <= pdf.numPages; n++) {
    const page = await pdf.getPage(n);
    const vp = page.getViewport({ scale: 1 });
    const tc = await page.getTextContent();
    const text = tc.items.filter((i) => i.str).map((i) => {
      const [x, y] = vp.convertToViewportPoint(i.transform[4], i.transform[5]);
      return { text: i.str, x, y, width: i.width, height: i.height };
    });
    pages.push({ page: n, width: vp.width, height: vp.height, text });
  }
  return pages;
}

const pages = await readSet(new URL('./sample-set.pdf', import.meta.url));
const { sheets, links } = buildAtlas(structuredClone(pages));
const find = (kind, page, label) => links.find((l) => l.kind === kind && l.page === page && l.label === label);

test('sheet index from title blocks', () => {
  assert.deepEqual(sheets.map((s) => s.number), ['G001', 'A101', 'A301', 'A501', 'M601', null]);
  assert.equal(sheets[1].title, 'GROUND FLOOR PLAN');
  assert.equal(sheets[2].title, 'WALL SECTIONS');
  assert.equal(sheets[5].isSpec, true);
  assert.equal(sheets[4].isSchedule, true);
});

test('detail callouts land on the detail title', () => {
  const c = find('callout', 2, '3/A301');
  assert.ok(c, 'callout 3/A301 on A101');
  assert.equal(c.target.page, 3);
  assert.equal(c.exact, true);
  // Detail 3 title is at x=330 (left), detail 2 at x=1130.
  assert.ok(c.target.rect.x < 400, `detail 3 found at x=${c.target.rect.x}`);
  const c2 = find('callout', 2, '2/A301');
  assert.ok(c2.target.rect.x > 1000, `detail 2 found at x=${c2.target.rect.x}`);
  const c5 = find('callout', 2, '5/A501');
  assert.equal(c5.target.page, 4);
  assert.ok(find('callout', 3, '5/A501'), 'callout from A301 to A501');
});

test('detail titles are not callouts, title blocks are not links', () => {
  assert.equal(links.filter((l) => l.page === 3 && l.label.endsWith('A301')).length, 0);
  assert.equal(links.filter((l) => l.page === 4 && l.label.endsWith('A501')).length, 0);
});

test('sheet references in notes and the drawing list', () => {
  assert.ok(find('sheet', 2, 'A501'), 'SEE A501 in a note');
  const list = links.filter((l) => l.page === 1 && l.kind === 'sheet').map((l) => l.label).sort();
  assert.deepEqual(list, ['A101', 'A301', 'A501', 'M601']);
});

test('tags link to their schedule row', () => {
  const t = find('tag', 2, 'AHU-1');
  assert.equal(t.target.page, 5);
  assert.ok(find('tag', 2, 'EF-2'));
  assert.equal(links.filter((l) => l.kind === 'tag' && l.page === 5).length, 0, 'the row itself is no link');
});

test('spec notes link to the spec section', () => {
  const s = find('spec', 2, '07 21 00');
  assert.ok(s);
  assert.equal(s.target.page, 6);
});

test('backlinks and search', () => {
  const into3 = backlinks(links, 3).map((l) => l.label).sort();
  assert.deepEqual(into3, ['2/A301', '3/A301', 'A301']);
  const hits = searchPages(pages, sheets, 'exhaust');
  assert.equal(hits[0].sheet, 'M601');
});

test('tokenize splits multi-word items', () => {
  const t = tokenize([{ text: 'SEE 3/A301', x: 0, y: 10, width: 100, height: 10 }]);
  assert.equal(t[1].text, '3/A301');
  assert.equal(t[1].x, 40);
});
