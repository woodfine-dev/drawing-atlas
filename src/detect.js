// Drawing Atlas: finds the sheet index, detail callouts, equipment tags and
// specification references in a drawing set. Pure functions: the input is the
// positioned text of every page (as api.readPageContent returns it), the
// output is plain data. No host imports, so it runs under node:test as is.
//
// Coordinates are annotation space: page viewport at scale 1, top-left origin,
// y down. A text item's `y` is its baseline, so its box is y - height .. y.

// Discipline prefixes used on North American drawing sets.
const DISC = 'A|AD|AS|AI|C|CS|E|EL|FA|FP|G|I|ID|L|LS|LP|M|MP|P|PL|Q|S|SK|SS|T|TC|V';
const SHEET_RE = new RegExp(`^(?:${DISC})[-_.]?\\d{1,3}(?:[._-]\\d{1,2})?[a-z]?$`);
const TAG_RE = /^[A-Z]{1,4}-\d{1,3}[A-Z]?$/;
const DETAIL_RE = /^(?:\d{1,2}[A-Z]?|[A-Z])$/;
const SPEC_RE = /\b(\d{2})\s?(\d{2})\s?(\d{2})(?:\.\d{2})?\b/g;
const SPEC_HEAD_RE = /^SECTION\s+(\d{2})\s?(\d{2})\s?(\d{2})\b/i;
const TITLE_SKIP = /^(SHEET|SHEET\s*(NO|NUMBER)\.?|DRAWING\s*(NO|NUMBER)\.?|DWG\.?\s*NO\.?|SCALE|DATE|PROJECT|DRAWN|CHECKED|REV(ISION)?|ISSUE|SEAL|NORTH|CLIENT|N\.?T\.?S\.?)[:.]?$/i;

export const DISCIPLINES = {
  G: 'General', C: 'Civil', L: 'Landscape', A: 'Architectural', I: 'Interiors', S: 'Structural',
  M: 'Mechanical', P: 'Plumbing', F: 'Fire protection', E: 'Electrical', T: 'Telecom', Q: 'Equipment', V: 'Survey',
};

export function normSheet(s) {
  return String(s).toUpperCase().replace(/[-_.\s]/g, '');
}

export function disciplineOf(sheet) {
  const c = String(sheet).toUpperCase();
  if (c.startsWith('FP') || c.startsWith('FA')) return 'F';
  if (c.startsWith('ID')) return 'I';
  return DISCIPLINES[c[0]] ? c[0] : 'G';
}

const box = (t) => ({ x: t.x, y: t.y - t.height, width: t.width, height: t.height });
const cx = (t) => t.x + t.width / 2;
const union = (a, b) => {
  const x = Math.min(a.x, b.x), y = Math.min(a.y, b.y);
  return { x, y, width: Math.max(a.x + a.width, b.x + b.width) - x, height: Math.max(a.y + a.height, b.y + b.height) - y };
};
const overlaps = (a, b) => a.x < b.x + b.width && b.x < a.x + a.width && a.y < b.y + b.height && b.y < a.y + a.height;
const pad = (r, p) => ({ x: r.x - p, y: r.y - p, width: r.width + 2 * p, height: r.height + 2 * p });

/** Split text items into words, with an estimated box for each word. */
export function tokenize(items) {
  const out = [];
  for (const it of items) {
    const s = it.text ?? it.str;
    if (typeof s !== 'string' || !s.trim() || !(it.height > 0)) continue;
    const cw = s.length ? it.width / s.length : 0;
    const re = /\S+/g;
    let m;
    while ((m = re.exec(s))) {
      out.push({ text: m[0], x: it.x + m.index * cw, y: it.y, width: m[0].length * cw, height: it.height, line: s });
    }
  }
  return out;
}

/** The sheet number and title of one page, from its title block. */
export function findSheetIdentity(page) {
  const W = page.width, H = page.height;
  const words = page.words || tokenize(page.text);
  let best = null;
  for (const w of words) {
    if (!SHEET_RE.test(w.text)) continue;
    // Title blocks sit at the right or the bottom; the sheet number is the
    // biggest text in them.
    const inBlock = (w.x > W * 0.72 && w.y > H * 0.55) || (w.y > H * 0.88 && w.x > W * 0.5);
    const score = w.height * (inBlock ? 4 : 1);
    if (!best || score > best.score) best = { w, score, inBlock };
  }
  if (!best || (!best.inBlock && best.w.height < 14)) return null;
  const n = best.w;
  let title = '', th = 0;
  for (const it of page.text) {
    const s = (it.text ?? '').trim();
    if (s.length < 4 || it === n || s === n.text || TITLE_SKIP.test(s) || !/[A-Z]{3}/.test(s) || /\d{4}[-/]\d{2}/.test(s)) continue;
    const dy = n.y - it.y, dx = it.x - n.x;
    if (dy < -n.height * 0.5 || dy > H * 0.14 || dx < -W * 0.22 || dx > W * 0.12) continue;
    // Bigger text and text closer above the number win.
    const sc = it.height * 3 - dy / 20 + Math.min(s.length, 30) / 10;
    if (sc > th) { th = sc; title = s; }
  }
  return { number: n.text, rect: box(n), title };
}

/**
 * Build the whole link model.
 * @param {{page:number,width:number,height:number,text:object[]}[]} pages
 * @returns {{ sheets: object[], links: object[] }}
 */
export function buildAtlas(pages) {
  for (const p of pages) p.words = tokenize(p.text);

  // 1. Sheet index.
  const sheets = [];
  const byNum = new Map();
  for (const p of pages) {
    const id = findSheetIdentity(p);
    const isSpec = p.words.some((w, i) => /^SECTION$/i.test(w.text) && /^\d{2}$/.test(p.words[i + 1]?.text || ''))
      || p.text.some((t) => SPEC_HEAD_RE.test((t.text || '').trim()));
    const isSchedule = p.text.some((t) => /SCHEDULE/i.test(t.text || ''));
    const s = {
      page: p.page, number: id?.number || null, title: id?.title || '', rect: id?.rect || null,
      discipline: id ? disciplineOf(id.number) : (isSpec ? 'SPEC' : 'G'), isSpec: !id && isSpec, isSchedule,
    };
    if (id && !byNum.has(normSheet(id.number))) byNum.set(normSheet(id.number), s);
    sheets.push(s);
  }

  const links = [];
  const add = (l) => { l.id = `atlas-${l.kind}-${l.page}-${links.length}`; links.push(l); };

  // Spec sections: "SECTION 07 21 00" headings.
  const specHeads = new Map();
  for (const p of pages) {
    for (const t of p.text) {
      const m = SPEC_HEAD_RE.exec((t.text || '').trim());
      if (m && !specHeads.has(m[1] + m[2] + m[3])) specHeads.set(m[1] + m[2] + m[3], { page: p.page, rect: box(t), label: t.text.trim() });
    }
    // Headings split over several items: SECTION | 07 | 21 | 00
    p.words.forEach((w, i) => {
      if (!/^SECTION$/i.test(w.text)) return;
      const a = p.words.slice(i + 1, i + 4).map((x) => x.text);
      if (a.length === 3 && a.every((x) => /^\d{2}$/.test(x)) && !specHeads.has(a.join(''))) {
        specHeads.set(a.join(''), { page: p.page, rect: union(box(w), box(p.words[i + 3])), label: `SECTION ${a.join(' ')}` });
      }
    });
  }

  // Schedule rows: the first place a tag appears on a schedule sheet.
  const scheduleRows = new Map();
  for (const p of pages) {
    if (!sheets[pages.indexOf(p)].isSchedule) continue;
    for (const w of p.words) {
      if (TAG_RE.test(w.text) && !SHEET_RE.test(w.text) && !scheduleRows.has(w.text)) {
        scheduleRows.set(w.text, { page: p.page, rect: box(w), label: `${w.text} – schedule` });
      }
    }
  }

  // Detail titles, found lazily per target sheet.
  const titleCache = new Map();
  const detailTarget = (sheet, detail) => {
    const key = sheet.page + '|' + detail;
    if (titleCache.has(key)) return titleCache.get(key);
    const p = pages.find((x) => x.page === sheet.page);
    let best = null;
    for (const w of p.words) {
      if (w.text !== detail) continue;
      let sc = 0;
      for (const o of p.words) {
        if (o === w) continue;
        const dx = cx(o) - cx(w), dy = o.y - w.y;
        // Bubble: the sheet number right under the detail number.
        if (Math.abs(dx) < w.height * 2.5 && dy > 0 && dy < w.height * 3) {
          if (normSheet(o.text) === normSheet(sheet.number)) sc += 3;
          else if (SHEET_RE.test(o.text)) sc -= 10; // a callout to another sheet, not a title
        }
        // Title text and scale beside the bubble.
        if (o.x > w.x + w.width && o.x - (w.x + w.width) < w.height * 8 && Math.abs(o.y - w.y) < w.height * 2.2) {
          if (/^[A-Z][A-Z/&-]{3,}$/.test(o.text)) sc += 1;
          if (/^SCALE/i.test(o.text)) sc += 2;
        }
      }
      sc += w.height / 12;
      if (!best || sc > best.sc) best = { w, sc };
    }
    let res = null;
    if (best && best.sc >= 2.5) {
      const w = best.w;
      // Details are drawn above their titles: show that area.
      const vw = p.width * 0.36, vh = p.height * 0.34;
      const view = { x: Math.max(0, w.x - p.width * 0.04), y: Math.max(0, w.y - vh), width: vw, height: vh + w.height * 3 };
      res = { page: sheet.page, rect: pad(box(w), w.height * 0.6), view, label: `Detail ${detail} / ${sheet.number}` };
    }
    titleCache.set(key, res);
    return res;
  };

  pages.forEach((p, pi) => {
    const own = sheets[pi];
    const used = new Set();
    // 2. Callouts and sheet references.
    p.words.forEach((w) => {
      let sheetTxt = w.text, detail = null, r = box(w);
      const slash = /^(\d{1,2}[A-Z]?|[A-Z])\/(.+)$/.exec(w.text);
      if (slash && SHEET_RE.test(slash[2])) { detail = slash[1]; sheetTxt = slash[2]; }
      if (!SHEET_RE.test(sheetTxt)) return;
      const target = byNum.get(normSheet(sheetTxt));
      if (!target) return;
      // The page's own title-block number is not a link.
      if (own.rect && Math.abs(own.rect.x - w.x) < 0.5 && Math.abs(own.rect.y - (w.y - w.height)) < 0.5) return;
      if (!detail) {
        // A bubble: the detail number centred above the sheet number.
        let bestD = null;
        for (const o of p.words) {
          if (o === w || !DETAIL_RE.test(o.text) || used.has(o)) continue;
          const dx = Math.abs(cx(o) - cx(w)), dy = w.y - o.y;
          if (dx < Math.max(w.width, o.width) * 0.9 && dy > w.height * 0.4 && dy < w.height * 3) {
            if (!bestD || dy < bestD.dy) bestD = { o, dy };
          }
        }
        if (bestD) { detail = bestD.o.text; used.add(bestD.o); r = union(r, box(bestD.o)); }
      }
      const tgt = detail ? detailTarget(target, detail) : null;
      // A detail's own title bubble names its own sheet: that is not a link.
      if (tgt && tgt.page === p.page && overlaps(tgt.rect, r)) return;
      add({
        kind: detail ? 'callout' : 'sheet', page: p.page, rect: pad(r, 2),
        label: detail ? `${detail}/${target.number}` : target.number,
        target: tgt || { page: target.page, rect: target.rect, view: null, label: `${target.number} ${target.title}`.trim() },
        exact: Boolean(tgt),
      });
    });

    // 3. Equipment and member tags to their schedule row.
    for (const w of p.words) {
      if (!TAG_RE.test(w.text) || SHEET_RE.test(w.text)) continue;
      const row = scheduleRows.get(w.text);
      if (!row || (row.page === p.page && Math.abs(row.rect.x - w.x) < 0.5 && Math.abs(row.rect.y - (w.y - w.height)) < 0.5)) continue;
      add({ kind: 'tag', page: p.page, rect: pad(box(w), 1.5), label: w.text, target: { ...row, view: null }, exact: true });
    }

    // 4. Notes that cite a specification section.
    if (!own.isSpec) {
      for (const t of p.text) {
        const s = t.text || '';
        SPEC_RE.lastIndex = 0;
        let m;
        while ((m = SPEC_RE.exec(s))) {
          const head = specHeads.get(m[1] + m[2] + m[3]);
          if (!head || head.page === p.page) continue;
          const cw = s.length ? t.width / s.length : 0;
          const r = { x: t.x + m.index * cw, y: t.y - t.height, width: m[0].length * cw, height: t.height };
          add({ kind: 'spec', page: p.page, rect: pad(r, 1.5), label: `${m[1]} ${m[2]} ${m[3]}`, target: { ...head, view: null }, exact: true });
        }
      }
    }
  });

  for (const p of pages) delete p.words;
  return { sheets, links };
}

/** Links that land on `page`: the "referenced by" list. */
export function backlinks(links, page) {
  return links.filter((l) => l.target.page === page && l.page !== page);
}

/** Full-text search over the pages' text. */
export function searchPages(pages, sheets, query, limit = 200) {
  const q = query.trim().toLowerCase();
  if (q.length < 2) return [];
  const hits = [];
  for (const p of pages) {
    const sheet = sheets.find((s) => s.page === p.page);
    for (const t of p.text) {
      const s = t.text || '';
      const i = s.toLowerCase().indexOf(q);
      if (i < 0) continue;
      hits.push({ page: p.page, sheet: sheet?.number || `p.${p.page}`, text: s.trim(), rect: box(t) });
      if (hits.length >= limit) return hits;
    }
  }
  return hits;
}
