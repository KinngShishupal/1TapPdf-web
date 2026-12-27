// pdf.js needs these at runtime for CJK text, un-embedded fonts and JPEG2000/JBIG2 scans.
import { cpSync, existsSync, readFileSync, writeFileSync } from 'node:fs'
const from = 'node_modules/pdfjs-dist', to = 'public/pdfjs'
const { version } = JSON.parse(readFileSync(`${from}/package.json`, 'utf8'))
const mark = `${to}/.version`
if (!existsSync(mark) || readFileSync(mark, 'utf8') !== version) {
  for (const d of ['cmaps', 'standard_fonts', 'wasm', 'iccs']) cpSync(`${from}/${d}`, `${to}/${d}`, { recursive: true })
  writeFileSync(mark, version)
}
