import { hi } from '../locales/hi'

export type Language = 'en' | 'hi'
const KEY = '1tap.language'
let table: Record<string, string> | null = null
export let language: Language = 'en'

export function applyLanguage(l: Language) {
  language = l
  table = l === 'hi' ? hi : null
  localStorage.setItem(KEY, l)
  document.documentElement.lang = l
}
applyLanguage(localStorage.getItem(KEY) === 'hi' ? 'hi' : 'en')

/**
 * Translate an English UI string, as the mobile app's t() does. The English text is the key, so
 * anything untranslated falls back to English. Call it while rendering, never at module level:
 * the language can change at any time.
 */
export function tr(en: string, vars?: Record<string, string | number>): string {
  const s = table?.[en] ?? en
  return vars ? s.replace(/\{(\w+)\}/g, (m, k: string) => (k in vars ? String(vars[k]) : m)) : s
}
/** Pick the singular or plural English form, then translate it. */
export const trn = (n: number, one: string, many: string, vars?: Record<string, string | number>) => tr(n === 1 ? one : many, { n, ...vars })
export const pagesText = (n: number) => trn(n, '{n} page', '{n} pages')
/** For dates shown in the interface; undefined follows the browser. */
export const locale = () => (language === 'hi' ? 'hi-IN' : undefined)
