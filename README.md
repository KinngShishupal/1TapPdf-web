# 1TapPdf

A PDF editor that runs entirely in the browser. Files are never uploaded.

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
- Undo/redo, autosave on this device, `Ctrl K` for every action, `?` for shortcuts, four mat colours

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
| `src/lib/actions.ts` | What buttons do: open, place, find, export |
| `src/components/PageView.tsx` | Drawing, dragging and editing on a page |
| `src/components/ObjectBody.tsx` | On-screen look of objects; keep in step with `drawObject` in `export.ts` |
