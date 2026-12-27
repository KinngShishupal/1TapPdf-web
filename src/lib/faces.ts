import fontkit from '@pdf-lib/fontkit'

/**
 * Real fonts taken from opened PDFs (or, when asked, from this computer), usable on screen and in exports.
 * PDFs usually carry only the letters they use, so one face may lack characters another copy has.
 */
export type Face = { id: string; name: string; bold: boolean; italic: boolean; data: Uint8Array; chars: Set<number>; local: boolean }
export const faces = new Map<string, Face>()

/** "ABCDEF+Calibri-Bold" -> "Calibri-Bold" */
export const cleanName = (n: string) => n.replace(/^[A-Z]{6}\+/, '')
const STYLE = /[-, ]?(regular|bold|italic|oblique|semibold|demi(bold)?|medium|light|black|heavy|roman|book|psmt|ps|mt)+$/i
export const familyName = (n: string) => {
  let f = cleanName(n).split(',')[0]
  for (let p = ''; p !== f;) { p = f; f = f.replace(STYLE, '') || p }
  return f.replace(/([a-z])([A-Z])/g, '$1 $2').replace(/[-_]+/g, ' ').trim()
}
export const faceLabel = (f: Pick<Face, 'name' | 'bold' | 'italic'>) => [familyName(f.name), f.bold && 'Bold', f.italic && 'Italic'].filter(Boolean).join(' ')

const hash = (d: Uint8Array) => {
  let h = 2166136261
  for (let i = 0; i < d.length; i++) h = Math.imul(h ^ d[i], 16777619)
  return (h >>> 0).toString(36) + d.length.toString(36)
}

export async function registerFace(f: Pick<Face, 'name' | 'bold' | 'italic' | 'data'> & { local?: boolean }): Promise<Face | null> {
  const id = `face-${hash(f.data)}`
  if (faces.has(id)) return faces.get(id)!
  try {
    const data = f.data.slice(), chars = new Set<number>(fontkit.create(data).characterSet)
    // Both styles point at the same file so the browser never fakes a slant or extra weight on it.
    // Fixed vertical metrics keep the baseline steady between typing and the finished text.
    const css = { weight: '100 900', ascentOverride: '90.5%', descentOverride: '21.2%', lineGapOverride: '0%' }
    const made = await Promise.all(['normal', 'italic'].map((style) => new FontFace(id, data, { ...css, style }).load()))
    made.forEach((m) => document.fonts.add(m))
    const face: Face = { id, name: cleanName(f.name), bold: f.bold, italic: f.italic, data, chars, local: !!f.local }
    faces.set(id, face)
    return face
  } catch (e) {
    console.warn('This font can’t be reused:', f.name, e)
    return null
  }
}

/** The face itself, then other copies of the same font that may hold letters it lacks. */
export function chain(id: string | undefined): Face[] {
  const first = id && faces.get(id)
  return first ? [first, ...[...faces.values()].filter((f) => f !== first && f.name === first.name)] : []
}
export const missingChars = (text: string, id: string | undefined) => {
  const c = chain(id)
  return [...new Set(text)].filter((ch) => ch.trim() && !c.some((f) => f.chars.has(ch.codePointAt(0)!)))
}

type LocalFont = { family: string; postscriptName: string; style: string; blob: () => Promise<Blob> }
type FontQuery = () => Promise<LocalFont[]>
const localFonts = () => (window as unknown as { queryLocalFonts?: FontQuery }).queryLocalFonts
export const canUseLocal = () => !!localFonts()

/** Find the full version of a font among those installed here. The browser asks the person first. */
export async function loadLocal(name: string, bold: boolean, italic: boolean): Promise<Face | null> {
  const norm = (s: string) => s.toLowerCase().replace(/[^a-z0-9]/g, '')
  const all = await localFonts()!.call(window), want = norm(cleanName(name)), fam = norm(familyName(name))
  const styled = (f: LocalFont) => /bold|black|heavy/i.test(f.style) === bold && /italic|oblique/i.test(f.style) === italic
  const family = all.filter((f) => norm(f.family) === fam || norm(familyName(f.postscriptName)) === fam)
  const hit = all.find((f) => norm(f.postscriptName) === want && styled(f)) ??
    family.find((f) => styled(f) && /^(regular|normal|roman|book|bold|italic|oblique|bold ?italic|bold ?oblique)$/i.test(f.style)) ?? family.find(styled)
  if (!hit) return null
  return registerFace({ name: hit.postscriptName, bold, italic, data: new Uint8Array(await (await hit.blob()).arrayBuffer()), local: true })
}
