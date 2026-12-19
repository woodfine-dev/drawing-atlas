# Drawing Atlas – an extension for Open PDF Studio

Drawing Atlas turns a construction drawing set into a linked atlas. It works like the Alliston Apartments drawing viewer:

- **Detail callouts lead to the detail.** A split bubble (`3` over `A301`), or `3/A301`, opens sheet A301 zoomed to the title of detail 3. A sheet number on its own, such as `SEE A501` or a line in the drawing list, opens that sheet.
- **Tags lead to their schedule row.** `AHU-1` on a plan opens the row for `AHU-1` on the sheet that holds the equipment schedule.
- **Spec notes lead to the spec section.** `PER SPEC 07 21 00` opens the page headed `SECTION 07 21 00`.
- **Linked view (split view).** A second view sits beside the drawing. When you click a link, it shows where the link leads, highlighted, and the sheet you are working on stays put. The links inside the linked view work too, so you can follow a chain of links. It has back and forward (Alt+← / Alt+→), zoom, pan, and "Open in main view". You can drag it, resize it, or move it into its own window on another screen with ⧉.
- **Referenced by.** For the sheet in the main view, this lists every callout or reference on other sheets that points to it.
- **Sheets.** The sheet index, grouped by discipline (Architectural, Structural, Mechanical, and so on), with a count of incoming references for each sheet.
- **Search.** Finds any text on any sheet. Click a result to see it in the linked view.
- **Add PDF links.** Writes the same links as standard PDF links, so the set also navigates in other PDF readers and on a tablet.

## Install

1. Download `drawing-atlas.oppx`.
2. In Open PDF Studio (desktop), go to **File → Extensions → Install from file** and pick the `.oppx` file. No restart is needed.
3. A **Drawing Atlas** tab appears in the ribbon.

## Use

1. Open the drawing set as one PDF. Specifications can be in the same PDF.
2. **Drawing Atlas → Scan set.** Scanning reads every page's text, finds the sheet numbers in the title blocks, and links the callouts, tags and spec notes. The status line shows what it found. Scanning is one undo step.
3. Click any blue, teal or purple box on a drawing. Its target opens in the linked view.
4. Use **Show** to hide callouts, tags or specs. Use **Open links in** to make a click jump the main view instead.
5. Save. The links are stored in the PDF with the document. When you reopen the file, the sheet index and search rebuild themselves, so you don't need to scan again.

## What it needs from the drawings

- **Vector PDFs** with real text, which is what CAD and Revit exports produce. On a scanned set, run Recognize Text (OCR) first.
- **Sheet numbers** in the title block, at the bottom right or along the bottom edge, in the usual form: `A101`, `A-101`, `S4.1`, `M200`, `E2_01`, `C-102`, `FP-1`, and so on.
- **Tags** with a hyphen, such as `AHU-1`, `EF-2` or `RTU-3`, and a schedule sheet with the word "SCHEDULE" on it.
- **Spec sections** in MasterFormat numbering (`07 21 00`), headed `SECTION 07 21 00`.

Callouts it cannot pin to a detail title still link to the right sheet, shown with a dashed outline. It finds the detail title by the bubble, the title text and "SCALE" next to it. Unusual title styles fall back to showing the whole sheet.

## Limits

- One PDF at a time. Links between separate PDFs (drawings in one file, specs in another) are not made yet.
- The linked view floats over the window. Open PDF Studio has a built-in split view, but its extension API does not offer it yet. A small upstream change (`api.splitView.show(page, rect)`) would let this use it directly.
- No 3D/4D model link. The Alliston viewer's model side has no equivalent here.

## Build and test

```bash
npm install
node build.mjs            # dist/drawing-atlas.oppx
node --test test/*.test.mjs
python3 test/make-sample.py   # regenerates test/sample-set.pdf
```

`test/e2e.mjs` loads the extension into a running Open PDF Studio web dev server (`npx vite --port 5199` in `open-pdf-studio/open-pdf-studio`). It then scans the sample set, clicks a callout and checks the linked view, the history, the lists, the toggles and the clean-up when the extension is unloaded.

## Files

| File | Role |
|---|---|
| `plugin.json` | Manifest (id `drawing-atlas`) |
| `src/index.js` | Ribbon tab, scanning, the `atlasLink` annotation type, following links |
| `src/detect.js` | Sheet index, callout/tag/spec detection (pure, unit-tested) |
| `src/pane.js` | The linked view with its lists |
| `build.mjs`, `zip.mjs` | Bundle into one `index.js` and pack the `.oppx` |

MIT licence.
