# 08 · Export options (research only)

> **Status 2026-12-12:** the single-invoice PDF is built with `pdfmake` 0.3.16 (T087). Six reports with print, PDF (`pdfmake`) and Excel (`exceljs` 4.4.0) are built (T088); CSV was not built. Export auditing (recording who exported what) is still open.

Status: **research, nothing built.** The PDF layout is still undecided (doc 04, decision 10), so no library is added yet.
Versions below come from public pages read on 2026-12-11; check the npm page and the project's releases before pinning one.

## What is needed

| Need | Example | Where it should run |
|---|---|---|
| Single-invoice export | One tax invoice as PDF (also useful: print, image) | API (so every client gets the same file), or the browser for a quick print |
| Reports | Lists and totals as CSV / Excel, and a printable PDF | API (large data, streaming); the Reports page only triggers the download |

The API is NestJS (Node 24) and the web is Next.js 16 with React 19. The invoice data is already complete in the invoice document
(customer snapshot, lines, tax split, totals), so an exporter only needs layout.

## PDF candidates

| Option | How it works | Fits | Watch out for |
|---|---|---|---|
| `pdfmake` (0.3.x; 0.3.16 reported Dec 2026) | Declarative document definition (tables, columns, headers) rendered to PDF in Node or the browser | **Best match for invoices and report tables**: no browser engine, small, good table layout, page headers/footers, embedded fonts | Use a current 0.3.x (an older beta had a published high-severity advisory). Fonts (Roboto, and one with the ₹ glyph) must be bundled. |
| `@react-pdf/renderer` (compatible with React 19 from 4.1.0) | Describe the PDF with React components | Good if the team prefers JSX and wants one component for preview and file | Own layout engine (flexbox subset); long tables across pages need care. Next.js 16 support is not stated on its compatibility page, so test it in a Next route. |
| `pdfkit` | Low-level drawing API (pdfmake is built on it) | Full control | You write all layout yourself: slowest to build |
| `jsPDF` + `jspdf-autotable` | Browser-side drawing plus a table plugin | Quick "Download" with no server | Layout done in the browser, harder to keep identical to a server copy; large tables slow |
| `pdf-lib` | Create or modify existing PDFs | Stamping a "CANCELLED" watermark on a PDF, merging | Not a layout tool |
| Headless Chromium (`puppeteer` or `playwright`, `page.pdf()`) | Render an HTML page, print it to PDF | Pixel-exact to the web design; reuse HTML/CSS | Heavy: a browser in the Docker image (hundreds of MB), more memory, slower start, extra hardening |
| `html2canvas` / `html-to-image` / `html2pdf.js` | Screenshot the page, put it in a PDF | Very quick demo | Text becomes an image (not selectable or searchable), blurry when printed, breaks across pages: **not recommended for tax documents** |
| Browser print + `@media print` CSS | The user presses Print / Save as PDF | Zero dependencies, ready in a day | Output depends on the browser and its header/footer settings; no server file; cannot be e-mailed by the API later |

## Excel / CSV / Word candidates

| Option | Notes |
|---|---|
| `exceljs` (MIT) | Rich formatting, formulas, **streaming writer** for big reports. npm releases have been infrequent; check activity before relying on it. |
| SheetJS `xlsx` (Apache-2.0) | Fast read/write and conversion. The public npm package is frozen at 0.18.5 (2022); current builds come from SheetJS's own download site, which complicates pinning and Docker builds. |
| `papaparse` / `fast-csv` / hand-written CSV | CSV is simple enough to write by hand; use a library only for reading imports. Add a UTF-8 BOM so Excel shows ₹ and Indian names correctly, and quote cells starting with `= + - @` (CSV formula injection). |
| `docx` | Word documents; only if a letter-style output is asked for. Not needed now. |

## Charts in a PDF report

`chart.js` with `chartjs-node-canvas` renders a PNG on the server (needs a native canvas), or draw simple bars/lines as inline SVG and
embed them (pdfmake accepts SVG). For a first version, tables of totals are enough.

## Recommendation (for discussion)

1. **Single invoice:** server-side PDF with **`pdfmake`** from `GET /invoices/:id/pdf`, using the stored invoice (not live customer data) so a re-download
   is identical. Add a print stylesheet on the invoice View tab as the no-download fallback.
2. **Reports:** **CSV** first (no dependency), then **XLSX with `exceljs`** (streaming) if formatting is wanted, and report PDFs with the same `pdfmake`
   helpers. Report queries run in the API, never in the browser.
3. **Avoid** screenshot-based PDFs and, for now, a bundled Chromium (image size and memory) unless the invoice must match the web page pixel for pixel.

### Effects on the project

| Choice | Dependency / image impact | Security notes |
|---|---|---|
| pdfmake | One pure-JS package + font files in the API image | Keep updated; build documents from stored, escaped data only |
| exceljs | One package, streaming keeps memory low | Never trust file names or cell text from users in formulas (prefix `'`) |
| Chromium | +300–500 MB image, needs `--no-sandbox` handling in containers | Renders HTML: any unescaped customer text becomes a script risk |

### Decisions still open

- PDF structure: one page or many, paper size (A4), what goes in the footer (notes, bank details, signature).
- Whether the invoice number (up to 17 characters with the default template) needs to be shortened to meet the GST 16-character limit.
- Whether reports need PDF at all, or CSV/XLSX only.
- Whether exports are audited (recommended: record who exported what).

### Sources

- [react-pdf compatibility page](https://react-pdf.org/compatibility)
- [pdfmake on npm](https://npmjs.com/package/pdfmake) and [OX Security's pdfmake page](https://www.ox.security/ox-radar/npm/pdfmake/)
- [SheetJS vs ExcelJS comparison (pkgpulse)](https://www.pkgpulse.com/guides/sheetjs-vs-exceljs-vs-node-xlsx-excel-files-node-2026) and [npm-compare](https://npm-compare.com/exceljs,xlsx)
