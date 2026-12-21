// ARM Portfolio Web : langue de l'interface (anglais par défaut, français en option, ?lang=fr|en dans l'adresse)
// Principe : l'interface est écrite en français ; en anglais, chaque texte affiché est traduit
// à la volée grâce au dictionnaire en.js (les nombres variables sont remplacés par {0}, {1}...).
import { EN, EN_RX } from './en.js?v=32';

export let LANG = (() => { try { const q = new URLSearchParams(location.search).get('lang'); if (q === 'fr' || q === 'en') { localStorage.setItem('arm-lang', q); return q; } return localStorage.getItem('arm-lang') === 'fr' ? 'fr' : 'en'; } catch (e) { return 'en'; } })();
if (typeof document !== 'undefined') document.documentElement.lang = LANG;
export const LOC = () => (LANG === 'en' ? 'en-GB' : 'fr-FR');
export function setLang(l) { LANG = l === 'en' ? 'en' : 'fr'; try { localStorage.setItem('arm-lang', LANG); } catch (e) { } document.documentElement.lang = LANG; }

const NUM = /[-+−]?\d(?:[\d  ,.]|\s(?=\d{3}(?!\d)))*/g;
const TPL = new Map(Object.entries(EN));
const RX = EN_RX.map(([p, r]) => [new RegExp(p, 's'), r]);

// typographie anglaise : pas d'espace avant %, et le symbole € ne se sépare jamais du nombre
const fin = x => x.replace(/(\d)[ \u00A0\u202F]%/g, '$1%').replace(/ €/g, '\u00A0€');
// traduit une chaîne entière (les espaces autour sont conservés)
export function tr(s) {
  if (globalThis.__TRLOG && s != null) globalThis.__TRLOG.add(String(s)); // collecte des textes (outil de traduction)
  if (s == null) return s;
  if (LANG !== 'en') return typeof s === 'string' ? s.replace(/(\d) (?=[%€])/g, '$1\u00A0').replace(/ (?=[:?!;»](\s|$))/g, '\u00A0') : s; // espaces insécables du français
  const str = String(s), raw = str.trim(); if (!raw) return str; if (!/[A-Za-zÀ-ÿ]/.test(raw)) return fin(str);
  const t = raw.replace(/\u00A0(?=[€%])/g, ' ').replace(/(\d)%/g, '$1 %');
  let out = TPL.get(t);
  if (out == null) {
    const nums = []; const key = t.replace(NUM, m => `{${nums.push(m) - 1}}`);
    const tpl = nums.length ? TPL.get(key) : null;
    if (tpl != null) out = tpl.replace(/\{(\d+)\}/g, (_, i) => nums[+i] ?? '');
    else for (const [re, rep] of RX) if (re.test(t)) { out = t.replace(re, (...m) => rep.replace(/\$(\d)/g, (_, k) => tr(m[+k] ?? ''))); break; }
  }
  return out == null ? fin(str) : str.replace(raw, () => fin(out));
}

const ATTRS = ['placeholder', 'title', 'aria-label'];
function walk(root) {
  if (!root) return;
  if (root.nodeType === 3) { const v = tr(root.nodeValue); if (v !== root.nodeValue) root.nodeValue = v; return; }
  if (root.nodeType !== 1 || root.closest?.('[data-notr], textarea, script, style')) return;
  for (const a of ATTRS) if (root.hasAttribute?.(a)) { const v = tr(root.getAttribute(a)); if (v !== root.getAttribute(a)) root.setAttribute(a, v); }
  const it = document.createTreeWalker(root, NodeFilter.SHOW_TEXT | NodeFilter.SHOW_ELEMENT, { acceptNode: n => { if (n.nodeType === 1 && n.matches('textarea[placeholder]')) n.placeholder = tr(n.placeholder); return n.nodeType === 1 && n.matches('[data-notr], textarea, script, style') ? NodeFilter.FILTER_REJECT : NodeFilter.FILTER_ACCEPT; } });
  let n; while ((n = it.nextNode())) {
    if (n.nodeType === 3) { const v = tr(n.nodeValue); if (v !== n.nodeValue) n.nodeValue = v; }
    else for (const a of ATTRS) if (n.hasAttribute(a)) { const v = tr(n.getAttribute(a)); if (v !== n.getAttribute(a)) n.setAttribute(a, v); }
  }
}
export function translatePage() { walk(document.body); }
let obs;
export function startObserver() {
  if (obs) return;
  obs = new MutationObserver(list => { for (const m of list) { if (m.type === 'characterData') walk(m.target); else m.addedNodes.forEach(walk); } });
  obs.observe(document.body, { childList: true, subtree: true, characterData: true });
}
