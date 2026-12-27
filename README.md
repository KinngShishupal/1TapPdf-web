# 1TapPDF for web

The web version of the 1TapPDF mobile app (`DocKeeper`). It runs entirely in the browser. Files are never uploaded.

```
npm install
npm run dev       # development
npm run build     # typecheck + production build in dist/
npm run preview   # serve the build
```

`dist/` is a static site and can be hosted anywhere.

## What it does

- **Edit** printed text line by line, add text, pictures, shapes, stamps, ticks, notes, links, freehand ink
- **Sign** by drawing, typing or photographing a signature
- **Fill** interactive form fields; optionally lock the answers
- **Pages**: merge, reorder, turn, crop, duplicate, delete, insert blanks, extract, split
- **Find** words or private details (emails, phone, card and ID numbers) and highlight or redact every match
- **Redact** for real: redacted pages are rebuilt as images and the original content is removed from the file
- **Every page**: numbers, header, footer, watermark
- **Export** PDF (original, smaller, smallest, password), PNG, JPG or text; print
- **Tap wheel**: right-click, long-press or press `Q` for eight tools at that exact spot
- Undo/redo, `Ctrl K` for every action, `?` for shortcuts
- **Toolkit** like the app: Edit, Sign, Merge, Compress, Convert, Split
- **Recent**: documents are kept in this browser until deleted; System, Light and Dark themes; English and Hindi

## Matching the app

Colours, radii and type sizes at the top of `src/styles.css` mirror the app's `src/constants/theme.ts` and `src/components/ui.tsx`. Tool names, icons (Ionicons) and gradients in `src/components/kit.tsx` mirror its `src/lib/tools.ts`. Change both together.

Camera scanning is left out on purpose: it belongs on the phone. Not in the web version yet: Word and Excel conversion, voice typing, and searching or renaming in the file list.

## Known limits

- An edited line is painted over and retyped in the PDF's own font. The old text stays in the file underneath; use Redact for secrets.
- PDFs usually carry only the letters they use. Letters the font lacks come from a similar standard font, or from the full font on this computer if you allow it (Chrome and Edge).
- Scans have no text to edit or search (no OCR).
- Scripts outside the embedded fonts (Hindi, Arabic, CJK) are exported as sharp pictures of the text.
- If something is placed on top of a form field, the form is locked on export so it stays visible.

## Where things are

| Path | Purpose |
| --- | --- |
| `src/store.ts` | Document state, undo history, tool settings |
| `src/lib/pdf.ts` | pdf.js: rendering, text lines, form fields |
| `src/lib/faces.ts` | Fonts taken from PDFs, reused for editing and export |
| `src/lib/export.ts` | pdf-lib: writing the output, redaction, compression |
| `src/lib/importer.ts` | Opening PDFs, pictures, locked and damaged files |
| `src/lib/i18n.ts`, `src/locales/hi.ts` | Languages. Wrap new text in `tr('English text')` and add the Hindi |
| `src/lib/persist.ts` | Recent documents, stored in IndexedDB |
| `src/lib/actions.ts` | What buttons do: open, place, find, export |
| `src/components/PageView.tsx` | Drawing, dragging and editing on a page |
| `src/components/ObjectBody.tsx` | On-screen look of objects; keep in step with `drawObject` in `export.ts` |
