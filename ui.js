// ARM Portfolio Web : outils communs (formats, état calculé, petits composants)
import * as C from './calc.js?v=34';
import { LANG, LOC, tr } from './i18n.js?v=34';
import { store } from './data.js?v=34';

export const $ = (s, r = document) => r.querySelector(s);
export const $$ = (s, r = document) => [...r.querySelectorAll(s)];
export const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

// ---------- Formats ----------
const nf = {};
export const fmt = (x, d = 0, o = {}) => {
  if (x == null || !isFinite(x)) return '';
  const k = LANG + d + JSON.stringify(o); nf[k] ||= new Intl.NumberFormat(LOC(), { minimumFractionDigits: d, maximumFractionDigits: d, ...o });
  const s = nf[k].format(x).replace('-', '−').replace(/\u202f/g, '\u00a0'); // l'espace fine disparaît en gras avec Helvetica Neue
  return /^−[0.,\s]*$/.test(s) ? s.slice(1) : s; // pas de « −0 »
};
export const eur = (x, d = 0) => (x == null || !isFinite(x)) ? '' : fmt(x, d) + '\u00A0€';
export const keur = x => Math.abs(x) >= 1e6 ? fmt(x / 1e6, 2) + '\u00A0M€' : fmt(x / 1000) + '\u00A0k€';
const plus = (x, s) => (x > 0 && /[1-9]/.test(s) ? '+' : '') + s;
export const pct = (x, d = 1, sign = false) => { if (x == null || !isFinite(x)) return ''; const s = fmt(x * 100, d) + (LANG === 'en' ? '%' : '\u00A0%'); return sign ? plus(x, s) : s; };
export const sgnEur = (x, d = 0) => (x == null || !isFinite(x)) ? '' : plus(x, eur(x, d));
export const stl = s => s === 'OK' ? s : String(s).charAt(0) + String(s).slice(1).toLowerCase();
export const tone = x => x > 0 ? 'pos' : x < 0 ? 'neg' : '';
const iso = s => new Date(s.length <= 10 ? s + 'T12:00:00' : s);
export const frDate = s => s ? iso(s).toLocaleDateString(LOC()) : '';
export const dayMonth = s => s ? iso(s).toLocaleDateString(LOC(), { day: '2-digit', month: '2-digit' }) : '';
export const longDate = s => s ? iso(s).toLocaleDateString(LOC(), { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' }) : '';
export const monthName = s => iso(s).toLocaleDateString(LOC(), { month: 'short' });
export const frDateTime = s => s ? new Date(s).toLocaleString(LOC(), { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' }) : '';

export const toast = msg => { const t = document.createElement('div'); t.className = 'toast'; t.setAttribute('role', 'status'); t.setAttribute('aria-live', 'polite'); t.textContent = msg; document.body.appendChild(t); setTimeout(() => t.remove(), 3500); };

// ---------- État calculé ----------
export const S = {};
export function compute() {
  const data = store.data, live = store.view === 'live';
  const mkt = C.buildMarket(data);
  const asOf = store.asOf || C.todayISO();
  const val = C.valuePortfolio(data, mkt, { asOf });
  // en direct, les photos prises avec un cours en retard sont remplacées par un calcul aux clôtures
  const hist = live ? C.rebuildHistory(data, mkt, '2026-12-02', asOf) : data.history;
  if (live && hist.length && hist[hist.length - 1].d <= asOf) { const l = hist[hist.length - 1]; if (l.d === lastSession(mkt)) Object.assign(l, { total: val.total, equity: val.equity, options: val.optMV, futures: val.futPnL, cash: val.cash, sx5e: mkt.spot('SX5E'), sxxp: mkt.spot('SXXP') }); }
  const risk = C.riskModel(data, mkt, val);
  const mand = C.mandate({ ...data, history: hist }, val);
  const prev = hist.length > 1 ? hist[hist.length - 2].total : null;
  Object.assign(S, { data, mkt, val, risk, mand, hist, asOf, live, dayTotal: prev ? val.total - prev : null, dayRet: prev ? val.total / prev - 1 : null, _replay: null });
  return S;
}
export const lastSession = mkt => { const s = mkt.series.get('SX5E'); return s?.length ? s[s.length - 1].d : ''; };

// état du portefeuille séance par séance, calculé une seule fois à la demande
export function replay() {
  return S._replay ||= S.hist.map((h, i) => { const { mkt, val } = C.portfolioAt(S.data, S.mkt, h.d);
    return { d: h.d, h, i, val, mkt, trades: S.data.transactions.filter(t => i ? t.d <= h.d && t.d > S.hist[i - 1].d : t.d === h.d) }; });
}

// ---------- Les quatre temps du projet ----------
export const PHASES = [
  { d: '2026-09-17', name: 'Défensif', title: 'Protéger', text: "Portefeuille de variance minimale sur dix grandes valeurs de la zone euro. Cinq futures vendus ramènent le bêta de 0,39 à 0,02, et un collar protège TotalEnergies." },
  { d: '2026-10-06', name: 'Agressif', title: 'Prendre du risque', text: "Nouveau mandat : la couverture est retirée, l'énergie renforcée, douze futures achetés. Le lendemain, trois futures sont remplacés par douze calls pour que la perte reste bornée." },
  { d: '2026-10-31', name: 'Trois poches', title: 'Séparer le sûr du risqué', text: "10 % en monétaire, 40 % en énergie, 50 % en valeurs très volatiles. Chaque ligne risquée est vendue à −30 % ou à +30 %." },
  { d: '2026-12-01', name: 'Calls', title: 'Parier avec une perte bornée', text: "Après la chute de novembre, Exail est vendue pour acheter des calls sur l'EURO STOXX 50, Infineon et Abivax. La perte maximale est la prime payée." },
];
// bornes de chaque phase dans l'historique : la performance part de la dernière clôture avant les ordres
export function phases() {
  const h = S.hist; const starts = PHASES.map(p => h.findIndex(x => x.d >= p.d));
  return PHASES.map((p, k) => { const i = starts[k]; if (i < 0) return null; const a = Math.max(0, i - 1), next = starts[k + 1]; const b = next > 0 ? next - 1 : h.length - 1;
    const base = k === 0 ? 0 : a; const seg = h.slice(base, b + 1); // la première phase part du capital initial
    return { ...p, k, i, a: base, b, perf: h[b].total / (k ? h[base].total : S.val.set.initial_capital) - 1, idx: h[b].sx5e / h[base].sx5e - 1, idx6: h[b].sxxp / h[base].sxxp - 1, days: seg.length - 1 }; }).filter(Boolean);
}
export const phaseAt = d => [...PHASES].reverse().find(p => p.d <= d) || PHASES[0];
export const marks = () => PHASES.map(p => ({ d: p.d, label: tr(p.name) }));

export const SLEEVES = { DEFENSIF: 'Défensif', INDICE: 'Indice', RISQUEE: 'Risquée', SEMI: 'Semi-conducteurs', ENERGIE: 'Énergie', MONETAIRE: 'Monétaire', PARAPETROLIER: 'Parapétrolier', AUTRE: 'Autre' };
export const sleeveOf = tk => S.mkt.inst.get(tk)?.sleeve || (tk === 'SX5E' ? 'INDICE' : 'AUTRE');

// ---------- Petits composants ----------
export const tkCell = (tk, name, extra = '') => `<a class="tkcell" href="#/titre?tk=${encodeURIComponent(tk)}"><span class="tk">${esc(tk)}${extra}</span><span class="nm">${esc(name)}</span></a>`;
export const kv = rows => `<div class="kv">${rows.filter(Boolean).map(([a, b, c = '', help = '']) => `<div class="${/strong/.test(c) ? 'strong' : ''}">${a}${help ? `<small class="help">${help}</small>` : ''}</div><div class="${c}">${b}</div>`).join('')}</div>`;
export const seg = (id, items, cur, attr = 'k') => `<div class="seg" id="${id}" role="group">${items.map(([k, l]) => `<button type="button" data-${attr}="${esc(k)}" class="${String(k) === String(cur) ? 'on' : ''}" aria-pressed="${String(k) === String(cur)}">${l}</button>`).join('')}</div>`;
export const bindSeg = (id, fn) => $$('#' + id + ' button').forEach(b => b.onclick = () => { $$('#' + id + ' button').forEach(x => { x.classList.toggle('on', x === b); x.setAttribute('aria-pressed', x === b); }); fn(Object.values(b.dataset)[0]); });
export const card = (title, sub, body, o = {}) => `<section class="card ${o.cls || ''}"${o.id ? ` id="${o.id}"` : ''}><header><div><h2>${title}</h2>${sub ? `<p>${sub}</p>` : ''}</div>${o.tools || ''}</header>${body}</section>`;
export const kpi = (l, v, s = '', cls = '', viz = '') => `<div class="kpi"><div class="l">${l}</div><div class="v ${cls}">${v}</div><div class="s">${s}</div>${viz ? `<div class="viz">${viz}</div>` : ''}</div>`;
