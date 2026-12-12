// ARM Portfolio Web : interface
import * as C from './calc.js?v=8';
import { LANG, LOC, setLang, tr, translatePage, startObserver } from './i18n.js?v=15';
import { store, init, signIn, signOut, openPosition, closePosition, logTrade, addInstrument, upsert, update } from './data.js?v=9';

// ---------- Outils d'affichage ----------
const $ = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => [...r.querySelectorAll(s)];
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const nf = {};
const fmt = (x, d = 0, o = {}) => {
  if (x == null || !isFinite(x)) return '';
  const k = LANG + d + JSON.stringify(o); nf[k] ||= new Intl.NumberFormat(LOC(), { minimumFractionDigits: d, maximumFractionDigits: d, ...o });
  return nf[k].format(x);
};
const eur = (x, d = 0) => (x == null || !isFinite(x)) ? '' : fmt(x, d) + ' €';
const pct = (x, d = 1, sign = false) => (x == null || !isFinite(x)) ? '' : (sign && x > 0 ? '+' : '') + fmt(x * 100, d) + ' %';
const sgnEur = (x, d = 0) => (x > 0 ? '+' : '') + eur(x, d);
const stl = s => s === 'OK' ? s : String(s).charAt(0) + String(s).slice(1).toLowerCase();
const tone = x => x > 0 ? 'pos' : x < 0 ? 'neg' : '';
const frDate = s => s ? new Date(s.length <= 10 ? s + 'T12:00:00' : s).toLocaleDateString(LOC()) : '';
const frDateTime = s => s ? new Date(s).toLocaleString(LOC(), { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' }) : '';
const css = v => getComputedStyle(document.documentElement).getPropertyValue(v).trim();
document.addEventListener('keydown', e => { if (e.key === 'Escape') [...document.querySelectorAll('.modal')].pop()?.remove(); });
const toast = msg => { const t = document.createElement('div'); t.className = 'toast'; t.setAttribute('role', 'status'); t.setAttribute('aria-live', 'polite'); t.textContent = msg; document.body.appendChild(t); setTimeout(() => t.remove(), 3500); };

// ---------- État calculé ----------
let S = null;
function compute() {
  const data = store.data;
  const mkt = C.buildMarket(data);
  const val = C.valuePortfolio(data, mkt);
  const risk = C.riskModel(data, mkt, val);
  const mand = C.mandate(data, val);
  S = { data, mkt, val, risk, mand };
  return S;
}

// ---------- Navigation ----------
const ICONS = {
  dash: '<path d="M3 13h8V3H3zm10 8h8V11h-8zM3 21h8v-6H3zm10-18v6h8V3z"/>',
  pos: '<path d="M4 6h16M4 12h16M4 18h10"/>',
  order: '<path d="M12 5v14M5 12h14"/>',
  risk: '<path d="M3 17l6-6 4 4 8-8"/><path d="M14 7h7v7"/>',
  stress: '<path d="M12 3l9 16H3z"/><path d="M12 10v4M12 17h.01"/>',
  opt: '<path d="M3 20c4 0 6-14 9-14s5 14 9 14"/>',
  hist: '<path d="M12 8v4l3 2"/><circle cx="12" cy="12" r="9"/>',
  mand: '<path d="M12 3l8 4v5c0 5-3.5 8-8 9-4.5-1-8-4-8-9V7z"/>',
  hyp: '<path d="M4 5h16v14H4zM8 9h8M8 13h5"/>',
};
const ROUTES = [
  ['', 'Tableau de bord', 'dash', viewDashboard],
  ['positions', 'Positions', 'pos', viewPositions],
  ['ordre', 'Passer un ordre', 'order', viewOrder],
  ['risque', 'Risque et VaR', 'risk', viewRisk],
  ['stress', 'Stress tests', 'stress', viewStress],
  ['options', 'Options', 'opt', viewOptions],
  ['historique', 'Historique', 'hist', viewHistory],
  ['mandat', 'Mandat et alertes', 'mand', viewMandate],
  ['hypotheses', 'Hypothèses', 'hyp', viewAssumptions],
  ['titre', 'Fiche titre', 'pos', viewTitle, true],
];
const route = () => location.hash.replace(/^#\/?/, '').split('?')[0];
const params = () => new URLSearchParams(location.hash.split('?')[1] || '');
const tkCell = (tk, name, extra = '') => `<a class="tkcell" href="#/titre?tk=${encodeURIComponent(tk)}"><span><span class="tk">${esc(tk)}${extra}</span><span class="nm">${esc(name)}</span></span></a>`;

const lastPx = new Map();
function renderTicker() {
  const el = $('#ticker'); if (!el || !S) return;
  const list = S.data.instruments.filter(i => i.selected !== false && S.mkt.spot(i.ticker)).sort((a, b) => (b.kind === 'index') - (a.kind === 'index') || a.ticker.localeCompare(b.ticker));
  const items = list.map(i => { const p = S.mkt.spot(i.ticker), pc = S.mkt.prevClose(i.ticker); const ch = pc ? p / pc - 1 : null;
    const label = i.kind === 'index' || i.kind === 'fx' ? i.name.replace(' (ETF EXSA)', '') : i.ticker;
    const old = lastPx.get(i.ticker); lastPx.set(i.ticker, p); const fl = old != null && p !== old ? (p > old ? ' flash-up' : ' flash-down') : '';
    return `<a class="tk-item${fl}" href="#/titre?tk=${encodeURIComponent(i.ticker)}"><b>${esc(label)}</b><span class="num">${fmt(p, p < 10 ? 3 : 2)}</span><span class="num ${tone(ch)}">${pct(ch, 2, true)}</span></a>`; }).join('');
  el.innerHTML = `<div class="tk-track" style="animation-duration:${Math.max(30, list.length * 3)}s">${items}${items}</div>`;
}

function renderNav() {
  const r = route() === 'titre' ? 'positions' : route();
  const link = ([k, label, ic]) => `<a href="#/${k}" class="${k === r ? 'on' : ''}">${label}</a>`;
  $('#menu').innerHTML = ROUTES.filter(x => !x[4]).map(link).join('');
  $('#mnav').innerHTML = ROUTES.filter(x => !x[4]).map(([k, label]) => `<a href="#/${k}" class="${k === r ? 'on' : ''}">${label}</a>`).join('');
  const u = store.user;
  renderTicker();
  const name = store.memberName || (u ? u.email.split('@')[0] : '');
  $('#foot').innerHTML = `
    ${store.mode === 'demo' ? '<span class="pill warn">Mode démo</span>' : u ? `<div class="me"><span class="avatar">${esc(name.slice(0, 1).toUpperCase())}</span><span><b data-notr>${esc(name)}</b><span>${store.member ? 'Membre du groupe' : 'Lecture seule'}</span></span></div>` : '<span class="pill">Lecture seule</span>'}
    ${store.mode === 'live' ? (u ? '<button class="btn sm" id="logout">Se déconnecter</button>' : '<button class="btn sm" id="login">Connexion du groupe</button>') : ''}
    <button class="btn sm" id="prefs"><svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" style="vertical-align:-2px;margin-right:6px"><circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z"/></svg>Réglages</button>`;
  $('#login')?.addEventListener('click', loginModal);
  $('#logout')?.addEventListener('click', async () => { await signOut(); toast('Déconnecté'); });
  $('#prefs').addEventListener('click', prefsModal);
}

// ---------- Réglages : langue et thème ----------
function prefsModal() {
  const theme = document.documentElement.dataset.theme || 'auto';
  const m = document.createElement('div'); m.className = 'modal';
  const opt = (name, v, label, cur) => `<label class="choice"><input type="radio" name="${name}" value="${v}" ${v === cur ? 'checked' : ''}><span>${label}</span></label>`;
  m.innerHTML = `<div class="box"><h2>Réglages</h2>
    <div class="prefs"><div class="l">Langue</div><div class="choices">${opt('lang', 'fr', 'Français', LANG)}${opt('lang', 'en', 'English', LANG)}</div>
    <div class="l">Thème</div><div class="choices">${opt('theme', 'light', 'Clair', theme)}${opt('theme', 'dark', 'Sombre', theme)}${opt('theme', 'auto', 'Automatique', theme)}</div></div>
    <p class="muted" style="font-size:12px;margin:14px 0 0">Ces réglages sont propres à ce navigateur.</p>
    <div class="qrbox"><div id="qr" aria-label="QR code du site"></div><div><b>Ouvrir sur un téléphone</b><p class="muted" style="margin:4px 0 0;font-size:12px">Scanne ce code avec l'appareil photo. Il ouvre le site dans la langue choisie ici.</p><p style="margin:6px 0 0;font-size:12px;word-break:break-all" data-notr>${esc(location.origin + location.pathname)}</p></div></div>
    <div class="actions"><button class="btn primary" id="px">Fermer</button></div></div>`;
  document.body.appendChild(m);
  import('https://cdn.jsdelivr.net/npm/qrcode-generator@1.4.4/+esm').then(({ default: qrcode }) => {
    const q = qrcode(0, 'M'); q.addData(location.origin + location.pathname + '?lang=' + LANG); q.make();
    const box = $('#qr', m); if (box) box.innerHTML = q.createSvgTag({ cellSize: 4, margin: 2, scalable: true });
  }).catch(() => { const box = $('#qr', m); if (box) box.remove(); });
  $('#px', m).onclick = () => m.remove();
  m.addEventListener('click', e => { if (e.target === m) m.remove(); });
  $$('input[name=theme]', m).forEach(i => i.onchange = () => {
    if (i.value === 'auto') { delete document.documentElement.dataset.theme; try { localStorage.removeItem('arm-theme'); } catch (e) { } }
    else { document.documentElement.dataset.theme = i.value; try { localStorage.setItem('arm-theme', i.value); } catch (e) { } }
    render();
  });
  $$('input[name=lang]', m).forEach(i => i.onchange = () => { if (i.value === LANG) return; setLang(i.value); location.reload(); });
}

let charts = [];
let viewDirty = false;
function render() {
  viewDirty = false;
  charts.forEach(c => c.destroy()); charts = [];
  renderNav();
  const r = ROUTES.find(x => x[0] === route()) || ROUTES[0];
  const el = $('#view');
  try { r[3](el); } catch (e) { console.error(e); el.innerHTML = `<div class="banner">Erreur d'affichage : ${esc(e.message)}</div>`; }
}

// compte à rebours des options ouvertes (dashboard)
function optCountdown(val) {
  const os = val.options; if (!os.length) return '';
  const days = Math.min(...os.map(o => Math.round(o.T * 365)));
  const mat = os.reduce((m, o) => (!m || o.maturity < m ? o.maturity : m), '');
  const paid = o => (o.side === 'long' ? 1 : -1) * o.qty * o.mult * o.entry_price;
  const rows = os.map(o => `<tr><td><span class="tk">${esc(o.ticker)}</span></td><td>${o.side === 'long' ? 'Achat' : 'Vente'} ${o.opt_type === 'call' ? 'call' : 'put'} ${fmt(+o.strike, Number.isInteger(+o.strike) ? 0 : 2)}</td>
    <td class="n">${fmt(o.qty)}</td><td class="n">${eur(paid(o))}</td><td class="n">${eur(o.mv)}</td><td class="n ${tone(o.pnl)}">${sgnEur(o.pnl)}</td><td class="n neg">${eur(o.posTheta)}</td></tr>`).join('');
  const tot = k => os.reduce((t, o) => t + (k === 'paid' ? paid(o) : o[k]), 0);
  return `<div class="card" style="margin-bottom:16px"><header><h2>Options : ${days <= 0 ? 'échéance aujourd\'hui' : `échéance dans ${days} jour${days > 1 ? 's' : ''}`}</h2><p>le ${frDate(mat)}, toutes positions confondues</p></header>
    <div class="tbl"><table class="m-cd"><thead><tr><th>Sous-jacent</th><th>Position</th><th class="n">Contrats</th><th class="n">Prime payée</th><th class="n">Valeur actuelle</th><th class="n">Résultat</th><th class="n">Coût du temps / jour</th></tr></thead>
    <tbody>${rows}</tbody><tfoot><tr><td>Total</td><td></td><td></td><td class="n">${eur(tot('paid'))}</td><td class="n">${eur(tot('mv'))}</td><td class="n ${tone(tot('pnl'))}">${sgnEur(tot('pnl'))}</td><td class="n neg">${eur(tot('posTheta'))}</td></tr></tfoot></table></div></div>`;
}

// repères des grandes décisions sur un graphique daté (dates de l'historique)
const MILESTONES = [['2026-09-17', 'Défensif'], ['2026-10-06', 'Agressif'], ['2026-10-31', 'Barbell'], ['2026-12-01', 'Rebond']];
function milestones(hist) {
  const marks = MILESTONES.map(([d, l]) => [hist.findIndex(h => h.d >= d), tr(l)]).filter(([i]) => i >= 0);
  return { id: 'milestones', afterDatasetsDraw: c => {
    const ctx = c.ctx, a = c.chartArea; ctx.save(); ctx.font = '600 11px "Helvetica Neue", Helvetica, Arial, sans-serif'; ctx.textBaseline = 'top';
    for (const [i, l] of marks) {
      const x = c.scales.x.getPixelForValue(i);
      ctx.strokeStyle = css('--ink-3'); ctx.globalAlpha = .45; ctx.setLineDash([2, 3]); ctx.beginPath(); ctx.moveTo(x, a.top); ctx.lineTo(x, a.bottom); ctx.stroke();
      ctx.globalAlpha = 1; ctx.setLineDash([]); ctx.fillStyle = css('--ink-2'); ctx.fillText(l, Math.min(x + 4, a.right - ctx.measureText(l).width), a.top + 2);
    }
    ctx.restore(); } };
}

// attribution du résultat depuis l'origine : réalisé + latent, par poche
function attribution() {
  const { data, val, mkt } = S;
  const SLV = { INDICE: 'Indice', RISQUEE: 'Poche risquée', SEMI: 'Semi-conducteurs', ENERGIE: 'Énergie', MONETAIRE: 'Monétaire', PARAPETROLIER: 'Parapétrolier' };
  const g = new Map(); const add = (k, v) => g.set(k, (g.get(k) || 0) + v);
  const unreal = new Map([...val.stocks, ...val.options, ...val.futures].map(x => [x.id, x.pnl]));
  for (const p of data.positions) {
    const v = (+p.realised || 0) + (p.status === 'open' ? (unreal.get(p.id) || 0) : 0);
    if (p.kind === 'option') add('Options', v);
    else if (p.kind === 'future') add('Futures', v);
    else add(SLV[mkt.inst.get(p.ticker)?.sleeve] || 'Lignes vendues', v);
  }
  const total = val.total - val.set.initial_capital;
  const gap = total - [...g.values()].reduce((t, v) => t + v, 0);
  if (Math.abs(gap) > 1) add('Écart (frais, arrondis)', gap);
  return { rows: [...g.entries()].sort((a, b) => b[1] - a[1]), total };
}

// backtesting de la VaR 99 % : perte du lendemain contre VaR annoncée la veille
function backtest(hist) {
  const pts = [];
  for (let t = 0; t + 1 < hist.length; t++) { const v = +hist[t].var99; if (!(v > 0)) continue; const pnl = hist[t + 1].total - hist[t].total; pts.push({ d: hist[t + 1].d, pnl, var: v, exc: pnl < -v }); }
  const n = pts.length, x = pts.filter(p => p.exc).length;
  let cdf = 0, c = 1; for (let k = 0; k <= x; k++) { cdf += c * Math.pow(0.01, k) * Math.pow(0.99, n - k); c = c * (n - k) / (k + 1); }
  const zone = cdf < 0.95 ? 'ok' : cdf < 0.9999 ? 'warn' : 'bad';
  return { pts, n, x, expected: 0.01 * n, cdf, zone };
}

// ratios de gérant, calculés sur les photos quotidiennes (rendements jour à jour, sans flux externes)
function managerRatios(hist, rf = 0.025) {
  const h = hist.filter(x => x.total > 0); if (h.length < 10) return null;
  const rp = [], rb = [];
  for (let i = 1; i < h.length; i++) { rp.push(h[i].total / h[i - 1].total - 1); rb.push(h[i].sx5e && h[i - 1].sx5e ? h[i].sx5e / h[i - 1].sx5e - 1 : null); }
  const n = rp.length, mean = a => a.reduce((t, x) => t + x, 0) / a.length;
  const sd = a => { const m = mean(a); return Math.sqrt(a.reduce((t, x) => t + (x - m) ** 2, 0) / (a.length - 1)); };
  const rfd = rf / 252, ann = x => x * 252, annV = x => x * Math.sqrt(252);
  const mp = mean(rp), vol = annV(sd(rp));
  const down = Math.sqrt(rp.reduce((t, x) => t + Math.min(0, x - rfd) ** 2, 0) / n) * Math.sqrt(252);
  let peak = h[0].total, mdd = 0; for (const x of h) { peak = Math.max(peak, x.total); mdd = Math.min(mdd, x.total / peak - 1); }
  const cum = h[h.length - 1].total / h[0].total - 1, annRet = Math.pow(1 + cum, 252 / n) - 1;
  const pairs = rp.map((x, i) => [x, rb[i]]).filter(p => p[1] != null);
  const a = pairs.map(p => p[0]), b = pairs.map(p => p[1]), ma = mean(a), mb = mean(b);
  const cov = pairs.reduce((t, [x, y]) => t + (x - ma) * (y - mb), 0) / (pairs.length - 1), vb = sd(b) ** 2;
  const diff = pairs.map(([x, y]) => x - y), te = annV(sd(diff));
  const cumB = h[h.length - 1].sx5e / h[0].sx5e - 1;
  return { n, from: h[0].d, cum, cumB, annRet, vol, sharpe: (ann(mp) - rf) / vol, sortino: (ann(mp) - rf) / down, mdd, calmar: annRet / Math.abs(mdd),
    beta: cov / vb, corr: cov / (Math.sqrt(vb) * sd(a)), te, ir: ann(mean(diff)) / te,
    hit: rp.filter(x => x > 0).length / n, best: Math.max(...rp), worst: Math.min(...rp) };
}

// contribution de chaque poche à la VaR 99 % paramétrique (somme = 100 %)
function riskBySleeve() {
  const { risk, mkt } = S; const SLV = { INDICE: 'Indice', RISQUEE: 'Poche risquée', SEMI: 'Semi-conducteurs', ENERGIE: 'Énergie', MONETAIRE: 'Monétaire', PARAPETROLIER: 'Parapétrolier' };
  const g = new Map(); const tot = risk.total.var99 || 1;
  for (const c of risk.contrib) { const k = SLV[mkt.inst.get(c.ticker)?.sleeve || (c.ticker === 'SX5E' ? 'INDICE' : '')] || 'Autre'; g.set(k, (g.get(k) || 0) + c.contrib / tot); }
  return [...g.entries()].sort((a, b) => b[1] - a[1]);
}

function header(title, sub, tools = '') {
  const m = S.mkt;
  const age = m.lastUpdate ? (Date.now() - Date.parse(m.lastUpdate)) / 60000 : 1e9;
  const live = store.mode === 'live' && age < 30;
  return `${store.mode === 'demo' ? `<div class="banner">Mode démo : données figées de l'Excel${store.error ? ' (Supabase injoignable : ' + esc(store.error) + ')' : ''}. Les ordres passés ici sont simulés et disparaissent au rechargement.</div>` : ''}
  <div class="top"><div>${title ? `<h1>${title}</h1>` : ''}${sub ? `<div class="sub">${sub}</div>` : ''}</div>
  <div class="tools">${tools}<span class="pill ${live ? 'ok live' : ''}"><span class="dot"></span>Cours du ${frDateTime(m.lastUpdate)}</span></div></div>`;
}
const kpi = (l, v, s = '', cls = '') => `<div class="kpi"><div class="l">${l}</div><div class="v ${cls}">${v}</div><div class="s">${s}</div></div>`;

function lineChart(canvas, labels, sets, opts = {}) {
  const ink3 = css('--ink-3'), line = css('--line');
  { const t = canvas.closest('.card')?.querySelector('h2')?.textContent; canvas.setAttribute('role', 'img'); if (t) canvas.setAttribute('aria-label', t); }
  Chart.defaults.font.family = '"Helvetica Neue", Helvetica, Arial, sans-serif';
  const ends = (opts.type || 'line') === 'line' && sets.length > 1 && !opts.indexAxis;
  // style presse : nom de chaque courbe écrit au bout de la courbe, à la place de la légende
  const endLabels = { id: 'endLabels', afterDatasetsDraw: c => { const ctx = c.ctx; ctx.save(); ctx.font = '600 11px "Helvetica Neue", Helvetica, Arial, sans-serif'; ctx.textBaseline = 'middle';
    const ys = []; c.data.datasets.forEach((d, i) => { const m = c.getDatasetMeta(i); if (m.hidden) return; const pts = m.data.filter((p, k) => d.data[k] != null); const p = pts[pts.length - 1]; if (!p) return;
      let y = p.y; while (ys.some(v => Math.abs(v - y) < 13)) y += 13; ys.push(y); ctx.fillStyle = d.borderColor; ctx.fillText(d.label, c.chartArea.right + 8, y); });
    ctx.restore(); } };
  const ch = new Chart(canvas, {
    type: opts.type || 'line', plugins: [...(opts.plugins || []), ...(ends ? [endLabels] : [])],
    data: { labels: labels.map(l => typeof l === 'string' ? tr(l) : l), datasets: sets.map((s, i) => ({ borderWidth: 1.6, pointRadius: 0, pointHoverRadius: 3, tension: 0.1, borderColor: s.color || css('--c' + (i + 1)), backgroundColor: s.fill || s.color || css('--c' + (i + 1)), ...s, label: tr(s.label) })) },
    options: {
      responsive: true, maintainAspectRatio: false, animation: false, interaction: { mode: 'index', intersect: false }, layout: { padding: { right: ends ? Math.min(190, 18 + 6.4 * Math.max(...sets.map(s => String(tr(s.label || '')).length))) : 0 } },
      plugins: { legend: { display: sets.length > 1 && !ends, position: 'bottom', labels: { color: css('--ink-2'), boxWidth: 12, boxHeight: 2, font: { family: 'Helvetica Neue, Helvetica, Arial, sans-serif', size: 12 } } },
        tooltip: { filter: opts.tfilter, callbacks: { label: opts.label || (c => `${c.dataset.label} : ${opts.fmt ? opts.fmt(opts.indexAxis === 'y' ? c.parsed.x : c.parsed.y) : fmt(opts.indexAxis === 'y' ? c.parsed.x : c.parsed.y, 2)}`) } } },
      scales: {
        x: { grid: { display: false }, ticks: { color: ink3, maxTicksLimit: 8, font: { size: 11 } }, border: { color: line }, ...(opts.x || {}) },
        y: { grid: { color: line, lineWidth: 0.6 }, ticks: { color: ink3, font: { size: 11 }, callback: opts.yfmt || (v => fmt(v)) }, border: { display: false }, ...(opts.y || {}) },
      },
      indexAxis: opts.indexAxis || 'x',
    },
  });
  charts.push(ch); return ch;
}

// ================= Tableau de bord =================
function viewDashboard(el) {
  const { val, risk, mand, mkt, data } = S;
  const groups = C.groupStocks(val);
  const hist = data.history;
  const capPct = mand.exposureRatio / mand.cap;
  el.innerHTML = header('Tableau de bord', '') + `
  <div class="kpis">
    <div class="kpi hero"><div class="l">Valeur du portefeuille</div><div class="v">${eur(val.total)}</div><div class="s"><span class="${tone(val.ret)}"><b>${pct(val.ret, 2, true)}</b> depuis l'origine</span>&nbsp;&nbsp;·&nbsp;&nbsp;plus haut ${eur(mand.hwm)}</div></div>
    ${kpi('Résultat du jour (actions)', sgnEur(val.dayPnL), 'variation depuis la clôture de la veille', tone(val.dayPnL))}
    ${kpi('Trésorerie disponible', eur(val.freeCash), `marge futures ${eur(val.margin)}`, val.freeCash < 0 ? 'neg' : '')}
    ${kpi('Exposition / valeur', fmt(mand.exposureRatio, 2) + ' x', `plafond ${fmt(mand.cap, 1)} x`, capPct > 1 ? 'neg' : '')}
    ${kpi('VaR 99 % à 1 jour', eur(risk.total.var99), `${pct(risk.total.var99 / val.total)} de la valeur, dérivés inclus`)}
  </div>
  <div class="grid g21">
    <div class="card"><header><h2>Performance comparée</h2><p>Performance depuis le ${frDate(hist[0]?.d)}, début du suivi</p></header><div class="chart"><canvas id="perf"></canvas></div></div>
    <div class="card hl"><header><h2>Budget de risque</h2><span class="pill ${mand.level}" title="${esc(mand.status)}">${mand.level === 'ok' ? 'Mandat respecté' : esc(mand.status.split(' :')[0].toLowerCase().replace(/^./, c => c.toUpperCase()))}</span></header>
      <div class="kv">
        <div>Plus haut historique</div><div>${eur(mand.hwm)}</div>
        <div>Plancher actuel</div><div>${eur(mand.floor)}</div>
        <div>Seuil d'alerte</div><div>${eur(mand.alertLevel)}</div>
        <div>Repli depuis le plus haut</div><div class="${tone(mand.drawdown)}">${pct(mand.drawdown, 1)}</div>
        <div class="strong">Marge avant coupure</div><div class="strong">${eur(mand.distance)}</div>
      </div>
      <div style="margin-top:14px"><h3>Exposition nette ${fmt(mand.exposureRatio, 2)} x sur ${fmt(mand.cap, 1)} x autorisés</h3>
      <div class="bar ${capPct > 1 ? 'bad' : capPct > .9 ? 'warn' : ''}"><i style="width:${Math.min(100, capPct * 100)}%"></i></div></div>
      <div style="margin-top:14px"><h3>Valeur au-dessus du plancher</h3>
      <div class="bar"><i style="width:${Math.max(0, Math.min(100, (val.total - mand.floor) / (mand.hwm - mand.floor) * 100))}%"></i></div></div>
    </div>
  </div>
  ${optCountdown(val)}
  <div class="card" style="margin-bottom:16px"><header><h2>Actions en portefeuille</h2><p>${groups.length} lignes, ${eur(val.equity)}</p></header>
    <div class="tbl"><table class="m-hold"><thead><tr><th>Titre</th><th class="n">Quantité</th><th class="n">Prix moyen</th><th class="n">Cours</th><th class="n">Jour</th><th class="n">Valeur</th><th class="n">P&amp;L latent</th><th class="n">Rendement</th><th class="n">Poids</th></tr></thead>
    <tbody>${groups.map(g => `<tr><td>${tkCell(g.ticker, g.name, g.side === 'short' ? ' <span class="pill bad">vendeur</span>' : '')}</td>
      <td class="n">${fmt(g.qty)}</td><td class="n">${fmt(g.avg, 2)}</td><td class="n">${fmt(g.last, 2)}</td>
      <td class="n ${tone(g.dayChg)}">${pct(g.dayChg, 2, true)}</td><td class="n">${eur(g.mv)}</td>
      <td class="n ${tone(g.pnl)}">${sgnEur(g.pnl)}</td><td class="n ${tone(g.ret)}">${pct(g.ret, 1, true)}</td><td class="n">${pct(g.weight, 1)}</td></tr>`).join('')}</tbody>
    <tfoot><tr><td>Total</td><td></td><td></td><td></td><td></td><td class="n">${eur(val.equity)}</td><td class="n ${tone(val.unrealised.stock)}">${sgnEur(val.unrealised.stock)}</td><td></td><td class="n">100 %</td></tr></tfoot></table></div>
  </div>
  <div class="grid g3">
    <div class="card"><header><h2>Composition de la valeur</h2></header><div class="kv">
      <div>Trésorerie</div><div>${eur(val.cash)}</div>
      <div>Actions</div><div>${eur(val.equity)}</div>
      <div>Options (valeur de marché)</div><div>${eur(val.optMV)}</div>
      <div>Futures (P&amp;L latent)</div><div>${eur(val.futPnL)}</div>
      <div class="strong">Valeur totale</div><div class="strong">${eur(val.total)}</div></div></div>
    <div class="card"><header><h2>Décomposition du P&amp;L</h2></header><div class="kv">
      <div>Réalisé actions</div><div class="${tone(val.realised.stock)}">${sgnEur(val.realised.stock)}</div>
      <div>Réalisé options</div><div class="${tone(val.realised.option)}">${sgnEur(val.realised.option)}</div>
      <div>Réalisé futures</div><div class="${tone(val.realised.future)}">${sgnEur(val.realised.future)}</div>
      <div>Latent actions</div><div class="${tone(val.unrealised.stock)}">${sgnEur(val.unrealised.stock)}</div>
      <div>Latent options</div><div class="${tone(val.unrealised.option)}">${sgnEur(val.unrealised.option)}</div>
      <div>Latent futures</div><div class="${tone(val.unrealised.future)}">${sgnEur(val.unrealised.future)}</div>
      <div class="strong">P&amp;L total</div><div class="strong ${tone(val.total - val.set.initial_capital)}">${sgnEur(val.total - val.set.initial_capital)}</div></div></div>
    <div class="card"><header><h2>Répartition par poche</h2><p>actions et équivalent delta des options</p></header><div class="chart sm"><canvas id="sleeves"></canvas></div></div>
  </div>`;

  const base = hist[0];
  if (base) {
    lineChart($('#perf'), hist.map(h => frDate(h.d)), [
      { label: 'Portefeuille', data: hist.map(h => h.total / base.total - 1) },
      { label: 'EURO STOXX 50', data: hist.map(h => h.sx5e ? h.sx5e / base.sx5e - 1 : null), borderDash: [4, 3] },
      { label: 'STOXX Europe 600', data: hist.map(h => h.sxxp ? h.sxxp / base.sxxp - 1 : null), color: css('--c3'), borderDash: [2, 3] },
    ], { fmt: v => pct(v, 2, true), yfmt: v => pct(v, 0, true), plugins: [milestones(hist)] });
  }
  const sl = new Map();
  for (const s of val.stocks) { const k = mkt.inst.get(s.ticker)?.sleeve || 'AUTRE'; sl.set(k, (sl.get(k) || 0) + s.mv); }
  for (const o of val.options) { const k = mkt.inst.get(o.ticker)?.sleeve || 'AUTRE'; sl.set(k, (sl.get(k) || 0) + o.deltaExp); }
  const arr = [...sl.entries()].sort((a, b) => b[1] - a[1]);
  const SLV = { INDICE: 'Indice (calls)', RISQUEE: 'Risquée', SEMI: 'Semi-conducteurs', ENERGIE: 'Énergie', MONETAIRE: 'Monétaire', PARAPETROLIER: 'Parapétrolier', AUTRE: 'Autre' };
  lineChart($('#sleeves'), arr.map(a => SLV[a[0]] || a[0]), [{ label: 'Exposition', data: arr.map(a => a[1]), color: css('--c1'), borderRadius: 4, borderWidth: 0 }],
    { type: 'bar', indexAxis: 'y', fmt: v => eur(v), x: { grid: { color: css('--line') }, ticks: { color: css('--ink-3'), callback: v => Math.abs(v) >= 1e6 ? fmt(v / 1e6, 1) + ' M' : fmt(v / 1000) + ' k' } }, y: { grid: { display: false }, ticks: { color: css('--ink-2') } } });
}

// ================= Positions =================
let posTab = 'stock';
function viewPositions(el) {
  const { val, data } = S;
  const can = store.member;
  const closed = data.positions.filter(p => p.status === 'closed').sort((a, b) => (b.close_date || '').localeCompare(a.close_date || ''));
  const tabs = [['stock', `Actions (${val.stocks.length})`], ['option', `Options (${val.options.length})`], ['future', `Futures (${val.futures.length})`], ['closed', `Clôturées (${closed.length})`]];
  const btn = p => can ? `<button class="btn sm" data-close="${p.id}">Clôturer</button>` : '';
  let body = '';
  if (posTab === 'stock') body = `<table class="m-pos"><thead><tr><th>ID</th><th>Titre</th><th>Sens</th><th>Date</th><th class="n">Quantité</th><th class="n">Prix d'entrée</th><th class="n">Cours</th><th class="n">Valeur</th><th class="n">P&amp;L</th><th class="n">Rendement</th><th></th></tr></thead><tbody>
    ${val.stocks.map(s => `<tr><td class="muted">${s.id}</td><td>${tkCell(s.ticker, s.name)}</td><td>${s.side === 'long' ? 'Achat' : 'Vente à découvert'}</td><td>${frDate(s.open_date)}</td>
    <td class="n">${fmt(s.qty)}</td><td class="n">${fmt(s.entry_price, 2)}</td><td class="n">${fmt(s.last, 2)}</td><td class="n">${eur(s.mv)}</td><td class="n ${tone(s.pnl)}">${sgnEur(s.pnl)}</td><td class="n ${tone(s.ret)}">${pct(s.ret, 1, true)}</td><td>${btn(s)}</td></tr>`).join('')}</tbody></table>`;
  if (posTab === 'option') body = `<table><thead><tr><th>ID</th><th>Option</th><th>Sens</th><th class="n">Contrats</th><th class="n">Échéance</th><th class="n">Spot</th><th class="n">Prime payée</th><th class="n">Prix théorique</th><th class="n">Delta</th><th class="n">Valeur</th><th class="n">P&amp;L</th><th></th></tr></thead><tbody>
    ${val.options.map(o => `<tr><td class="muted">${o.id}</td><td><div class="tk">${esc(o.ticker)} ${o.opt_type === 'call' ? 'Call' : 'Put'} ${fmt(o.strike, 0)}</div><div class="nm">${esc(o.name)}, taille ${fmt(o.mult)}</div></td><td>${o.side === 'long' ? 'Achat' : 'Vente'}</td>
    <td class="n">${fmt(o.qty)}</td><td class="n">${frDate(o.maturity)}</td><td class="n">${fmt(o.spot, 2)}</td><td class="n">${fmt(o.entry_price, 2)}</td><td class="n">${fmt(o.theo, 2)}</td><td class="n">${fmt(o.delta, 3)}</td>
    <td class="n">${eur(o.mv)}</td><td class="n ${tone(o.pnl)}">${sgnEur(o.pnl)}</td><td>${btn(o)}</td></tr>`).join('')}</tbody></table>`;
  if (posTab === 'future') body = val.futures.length ? `<table><thead><tr><th>ID</th><th>Contrat</th><th>Sens</th><th class="n">Contrats</th><th class="n">Prix d'entrée</th><th class="n">Dernier</th><th class="n">Notionnel</th><th class="n">Marge</th><th class="n">P&amp;L</th><th></th></tr></thead><tbody>
    ${val.futures.map(f => `<tr><td class="muted">${f.id}</td><td><div class="tk">${esc(f.name)}</div><div class="nm">sous-jacent ${esc(f.ticker)}, x${fmt(f.mult)}</div></td><td>${f.side === 'long' ? 'Acheteur' : 'Vendeur'}</td><td class="n">${fmt(f.qty)}</td>
    <td class="n">${fmt(f.entry_price, 2)}</td><td class="n">${fmt(f.last, 2)}</td><td class="n">${eur(f.notional)}</td><td class="n">${eur(f.margin)}</td><td class="n ${tone(f.pnl)}">${sgnEur(f.pnl)}</td><td>${btn(f)}</td></tr>`).join('')}</tbody></table>` : '<div class="empty">Aucun future ouvert.</div>';
  if (posTab === 'closed') body = `<table><thead><tr><th>ID</th><th>Type</th><th>Titre</th><th>Sens</th><th class="n">Quantité</th><th class="n">Entrée</th><th class="n">Sortie</th><th class="n">Clôture</th><th class="n">P&amp;L réalisé</th></tr></thead><tbody>
    ${closed.map(p => `<tr><td class="muted">${p.id}</td><td>${{ stock: 'Action', option: 'Option', future: 'Future' }[p.kind]}</td><td><div class="tk">${esc(p.ticker)}${p.kind === 'option' ? ` ${p.opt_type === 'call' ? 'Call' : 'Put'} ${fmt(p.strike)}` : ''}</div><div class="nm">${esc(p.name)}</div></td><td>${p.side === 'long' ? 'Long' : 'Court'}</td>
    <td class="n">${fmt(p.qty)}</td><td class="n">${fmt(p.entry_price, 2)}</td><td class="n">${fmt(p.close_price, 2)}</td><td class="n">${frDate(p.close_date)}</td><td class="n ${tone(p.realised)}">${sgnEur(p.realised)}</td></tr>`).join('')}</tbody></table>`;

  el.innerHTML = header('Positions', 'Détail ligne à ligne, comme STOCKS_DB, OPTIONS_DB et FUTURES_DB', can ? '<a class="btn primary" href="#/ordre">Passer un ordre</a>' : '') + `
  <div style="margin-bottom:14px" class="seg" id="ptabs">${tabs.map(([k, l]) => `<button data-k="${k}" class="${k === posTab ? 'on' : ''}">${l}</button>`).join('')}</div>
  <div class="card"><div class="tbl">${body}</div></div>`;
  $$('#ptabs button').forEach(b => b.onclick = () => { posTab = b.dataset.k; render(); });
  $$('[data-close]').forEach(b => b.onclick = () => closeModal(+b.dataset.close));
}

function closeModal(id) {
  const { val, mkt } = S;
  const p = [...val.stocks, ...val.options, ...val.futures].find(x => x.id === id);
  const px = p.kind === 'option' ? p.theo : p.last;
  const unit = p.kind === 'stock' ? 'actions' : 'contrats';
  const m = document.createElement('div'); m.className = 'modal';
  m.innerHTML = `<div class="box"><h2>Clôturer ${esc(p.ticker)}${p.kind === 'option' ? ` ${p.opt_type === 'call' ? 'Call' : 'Put'} ${fmt(p.strike)}` : ''}</h2>
  <p class="muted" style="margin:0 0 14px">Position ${p.side === 'long' ? 'longue' : 'courte'} de ${fmt(p.qty)} ${unit}, entrée à ${fmt(p.entry_price, 2)}</p>
  <div class="form">
    <label class="f">Quantité à clôturer<input id="cq" type="number" min="1" max="${p.qty}" step="any" value="${p.qty}"></label>
    <label class="f">Prix de sortie<input id="cp" type="number" step="any" value="${+px.toFixed(4)}"></label>
    <label class="f">Date<input id="cd" type="date" value="${C.todayISO()}"></label>
    <label class="f">Résultat estimé<input id="cr" disabled></label>
    <label class="f full">Justification<textarea id="cj" placeholder="Pourquoi cette clôture ?"></textarea></label>
  </div>
  <div class="actions"><button class="btn" id="cx">Annuler</button><button class="btn primary" id="ok">Confirmer la clôture</button></div></div>`;
  document.body.appendChild(m);
  const s = p.side === 'short' ? -1 : 1; const mult = p.kind === 'stock' ? 1 / mkt.fx(p.currency) : p.mult;
  const upd = () => { const q = +$('#cq', m).value, c = +$('#cp', m).value; $('#cr', m).value = sgnEur(s * (c - p.entry_price) * q * mult, 2); };
  m.oninput = upd; upd();
  $('#cx', m).onclick = () => m.remove();
  $('#ok', m).onclick = async () => {
    const q = +$('#cq', m).value, c = +$('#cp', m).value;
    if (!(q > 0 && q <= p.qty + 1e-9) || !(c >= 0)) return toast('Quantité ou prix invalide');
    if (!$('#cj', m).value.trim()) return toast('Justification requise');
    try {
      const orig = store.data.positions.find(x => x.id === id);
      const r = await closePosition(orig, q, c, $('#cd', m).value, $('#cj', m).value.trim(), mkt.fx(p.currency));
      m.remove(); toast(`Position clôturée, résultat ${sgnEur(r, 2)}`);
    } catch (e) { toast('Erreur : ' + e.message); }
  };
}

// ================= Passer un ordre =================
let orderTab = 'stock';
function thirdFriday(y, m) { const d = new Date(Date.UTC(y, m, 1)); const off = (5 - d.getUTCDay() + 7) % 7; return new Date(Date.UTC(y, m, 1 + off + 14)).toISOString().slice(0, 10); }
function nextExpiry() { const n = new Date(); let tf = thirdFriday(n.getFullYear(), n.getMonth()); if (tf <= C.todayISO()) { const d = new Date(n.getFullYear(), n.getMonth() + 1, 1); tf = thirdFriday(d.getFullYear(), d.getMonth()); } return tf; }

function viewOrder(el) {
  const { mkt, data, risk } = S;
  const can = store.member;
  const tradable = data.instruments.filter(i => ['stock', 'etf'].includes(i.kind) && i.selected !== false).sort((a, b) => a.ticker.localeCompare(b.ticker));
  const underl = data.instruments.filter(i => ['stock', 'etf', 'index'].includes(i.kind) && i.selected !== false && mkt.spot(i.ticker)).sort((a, b) => (b.kind === 'index') - (a.kind === 'index') || a.ticker.localeCompare(b.ticker));
  const opt = (list, sel) => list.map(i => `<option value="${esc(i.ticker)}" ${i.ticker === sel ? 'selected' : ''}>${esc(i.ticker)}, ${esc(i.name)}${mkt.spot(i.ticker) ? ' (' + fmt(mkt.spot(i.ticker), 2) + ')' : ''}</option>`).join('');
  const today = C.todayISO();
  const pTk = params().get('tk'), pSide = params().get('side');
  if (pTk && orderTab !== 'stock') orderTab = 'stock';
  const forms = {
    stock: `<div class="form">
      <div class="sides full"><button type="button" class="side-btn buy ${pSide !== 'sell' ? 'on' : ''}" data-side="long">Acheter</button><button type="button" class="side-btn sell ${pSide === 'sell' ? 'on' : ''}" data-side="sell">Vendre</button><input type="hidden" name="side" value="${pSide === 'sell' ? 'sell' : 'long'}"></div>
      <label class="f full">Titre<select name="ticker">${opt(tradable, pTk && tradable.some(i => i.ticker === pTk) ? pTk : 'TTE')}</select></label>
      <label class="f">Date<input name="date" type="date" value="${today}"></label>
      <label class="f">Quantité<input name="qty" type="number" min="1" step="1" value="100"></label>
      <label class="f">ou montant visé <small>(en €, calcule la quantité)</small><input name="amount" type="number" step="1000" placeholder="ex : 50000"></label>
      <label class="f">Prix d'exécution <small>(dernier cours par défaut)</small><input name="price" type="number" step="any"></label>
      <label class="f full">Justification<textarea name="reason" placeholder="Pourquoi ce trade ?"></textarea></label></div>`,
    option: `<div class="form">
      <label class="f full">Sous-jacent<select name="ticker">${opt(underl, 'SX5E')}</select></label>
      <label class="f">Type<select name="opt_type"><option value="call">Call</option><option value="put">Put</option></select></label>
      <label class="f">Sens<select name="side"><option value="long">Achat</option><option value="short">Vente</option></select></label>
      <label class="f">Strike<input name="strike" type="number" step="any"></label>
      <label class="f">Échéance<input name="maturity" type="date" value="${nextExpiry()}"></label>
      <label class="f">Contrats<input name="qty" type="number" min="1" step="1" value="10"></label>
      <label class="f">Taille du contrat<input name="mult" type="number" step="1"></label>
      <label class="f">Volatilité <small>(historique annualisée par défaut)</small><input name="vol" type="number" step="0.001"></label>
      <label class="f">Taux sans risque<input name="rate" type="number" step="0.001" value="0.025"></label>
      <label class="f">Prime par titre <small>(Black-Scholes par défaut)</small><input name="price" type="number" step="any"></label>
      <label class="f">Date<input name="date" type="date" value="${today}"></label>
      <label class="f full">Justification<textarea name="reason" placeholder="Pourquoi ce trade ?"></textarea></label></div>`,
    future: `<div class="form">
      <label class="f full">Sous-jacent <small>(FESX sur EURO STOXX 50 par défaut)</small><select name="ticker">${opt(underl, 'SX5E')}</select></label>
      <label class="f">Nom du contrat<input name="name" value="EURO STOXX 50 Future (FESX)"></label>
      <label class="f">Sens<select name="side"><option value="long">Acheteur</option><option value="short">Vendeur</option></select></label>
      <label class="f">Contrats<input name="qty" type="number" min="1" step="1" value="5"></label>
      <label class="f">Multiplicateur<input name="mult" type="number" value="10"></label>
      <label class="f">Prix <small>(niveau du sous-jacent par défaut)</small><input name="price" type="number" step="any"></label>
      <label class="f">Taux de marge initiale<input name="margin_rate" type="number" step="0.01" value="0.09"></label>
      <label class="f">Échéance<input name="maturity" type="date" value="${nextExpiry()}"></label>
      <label class="f">Date<input name="date" type="date" value="${today}"></label>
      <label class="f full">Justification<textarea name="reason" placeholder="Pourquoi ce trade ?"></textarea></label></div>`,
    new: `<p class="prose">Ajoute un titre au vivier. Ses cours (un an d'historique) arrivent au prochain passage de la mise à jour automatique, en général sous 10 minutes en séance (du lundi au vendredi, 8h à 18h45). Le soir ou le week-end, lance-la à la main sur <a href="https://github.com/GianlucaReta/arm-portfolio/actions/workflows/prices.yml" target="_blank" rel="noopener">GitHub (Actions, Run workflow)</a>. Les titres déjà présents dans la liste n'ont besoin de rien. Le symbole se trouve sur Yahoo Finance : .PA pour Paris, .DE pour Xetra, .AS pour Amsterdam, .MI pour Milan.</p>
      <div class="form">
      <label class="f">Code interne<input name="ticker" placeholder="ex : AIR…" autocomplete="off" spellcheck="false" style="text-transform:uppercase"></label>
      <label class="f">Nom<input name="name" placeholder="ex : Airbus…" autocomplete="off"></label>
      <label class="f">Symbole Yahoo<input name="yahoo" placeholder="ex : AIR.PA…" autocomplete="off" spellcheck="false"></label>
      <label class="f">Devise<select name="currency"><option>EUR</option><option>USD</option></select></label>
      <label class="f">Poche (stress tests)<select name="sleeve"><option value="RISQUEE">RISQUEE</option><option>ENERGIE</option><option>PARAPETROLIER</option><option>SEMI</option><option>MONETAIRE</option><option value="">Aucune</option></select></label>
      <label class="f">Type<select name="kind"><option value="stock">Action</option><option value="etf">ETF</option></select></label>
      <label class="check full"><input type="checkbox" name="alert_rule" checked> Appliquer la règle stop-loss / objectif</label></div>`,
  };
  el.innerHTML = header('Passer un ordre', 'Chaque ordre crée la position et sa ligne dans le journal des transactions') + `
  ${!can ? `<div class="banner">${store.user ? 'Ce compte n\'est pas dans la liste des membres du groupe.' : 'Connecte-toi avec un compte du groupe pour passer des ordres. La simulation ci-dessous reste accessible.'}</div>` : ''}
  <div style="margin-bottom:14px" class="seg" id="otabs">${[['stock', 'Action'], ['option', 'Option'], ['future', 'Future'], ['new', 'Nouveau titre']].map(([k, l]) => `<button data-k="${k}" class="${k === orderTab ? 'on' : ''}">${l}</button>`).join('')}</div>
  <div class="grid g2">
    <div class="card"><form id="of" autocomplete="off">${forms[orderTab]}</form></div>
    <div class="card"><header><h2>${orderTab === 'new' ? 'Vérification' : 'Impact avant validation'}</h2><p>${orderTab === 'new' ? '' : 'simulation, rien n\'est enregistré'}</p></header><div id="prev"></div>
      <div class="notes" id="checks"></div>
      <label class="check" id="ackl" style="display:none"><input type="checkbox" id="ack"> Je confirme malgré l'avertissement du mandat</label>
      <div id="recap"></div><div style="margin-top:14px;display:flex;gap:8px"><button class="btn primary big" id="go" ${can ? '' : 'disabled'}>${orderTab === 'new' ? 'Ajouter le titre' : 'Vérifier l\'ordre'}</button></div></div>
  </div>`;
  $$('#otabs button').forEach(b => b.onclick = () => { orderTab = b.dataset.k; if (location.hash.includes('?')) location.hash = '#/ordre'; else render(); });
  const f = $('#of');
  const g = n => f.elements[n];
  let touched = {};
  $$('.side-btn', f).forEach(b => b.onclick = () => { $$('.side-btn', f).forEach(x => x.classList.toggle('on', x === b)); g('side').value = b.dataset.side; refresh(); });
  f.addEventListener('input', e => { touched[e.target.name] = true; if (e.target.name === 'ticker') { touched = { ticker: true }; prefill(); } if (e.target.name === 'amount') touched.qty = false; refresh(); });

  function prefill() {
    if (orderTab === 'new') return;
    const tk = g('ticker').value; const sp = mkt.spot(tk);
    if (orderTab === 'stock' && g('price')) g('price').value = sp ? +sp.toFixed(4) : '';
    if (orderTab === 'future') g('price').value = sp ? +sp.toFixed(2) : '';
    if (orderTab === 'option') {
      const idx = mkt.inst.get(tk)?.kind === 'index';
      g('strike').value = sp ? (idx ? Math.round(sp / 50) * 50 : +(Math.round(sp * (sp > 100 ? 1 : sp > 20 ? 2 : 10)) / (sp > 100 ? 1 : sp > 20 ? 2 : 10)).toFixed(2)) : '';
      g('mult').value = idx ? 10 : 100;
      const r = mkt.returns(tk); let v = 0.25;
      if (r) { const m = r.reduce((a, b) => a + b, 0) / r.length; v = Math.sqrt(r.reduce((a, b) => a + (b - m) ** 2, 0) / (r.length - 1) * C.DAYS); }
      g('vol').value = v.toFixed(4);
    }
  }

  function build() {
    const tk = g('ticker').value.trim();
    const ins = mkt.inst.get(tk) || {};
    if (orderTab === 'stock') {
      const price = +g('price').value;
      if (g('amount').value && !touched.qty) g('qty').value = Math.floor(+g('amount').value / price) || 0;
      const held = S.val.stocks.filter(x => x.ticker === tk && x.side === 'long').reduce((t, x) => t + x.qty, 0);
      const want = g('side').value; const side = want === 'sell' ? (held > 0 ? 'sell' : 'short') : 'long';
      return { kind: 'stock', ticker: tk, name: ins.name || tk, side, held, qty: +g('qty').value, entry_price: price, open_date: g('date').value, mult: 1, currency: ins.currency || 'EUR', reason: g('reason').value.trim() };
    }
    if (orderTab === 'option') {
      const p = { kind: 'option', ticker: tk, name: ins.name || tk, side: g('side').value, qty: +g('qty').value, mult: +g('mult').value, opt_type: g('opt_type').value, strike: +g('strike').value, maturity: g('maturity').value, vol: +g('vol').value, rate: +g('rate').value, open_date: g('date').value, currency: 'EUR', reason: g('reason').value.trim() };
      const th = C.valueOption(p, mkt.spot(tk), p.open_date);
      if (!touched.price) g('price').value = th.price.toFixed(4);
      p.entry_price = +g('price').value; p._greeks = th; return p;
    }
    if (orderTab === 'future') return { kind: 'future', ticker: tk, name: g('name').value.trim() || 'Future ' + tk, side: g('side').value, qty: +g('qty').value, mult: +g('mult').value, entry_price: +g('price').value, margin_rate: +g('margin_rate').value, maturity: g('maturity').value, open_date: g('date').value, currency: 'EUR', reason: g('reason').value.trim() };
  }

  let current = null;
  function refresh() {
    const checks = [];
    if (orderTab === 'new') {
      const tk = g('ticker').value.trim().toUpperCase();
      if (!tk || !g('name').value.trim() || !g('yahoo').value.trim()) checks.push(['warn', 'Renseigne le code, le nom et le symbole Yahoo.']);
      else if (mkt.inst.has(tk)) checks.push(['bad', 'Ce code existe déjà dans le vivier.']);
      else checks.push(['ok', `${tk} sera ajouté avec le symbole ${g('yahoo').value.trim()}.`]);
      $('#prev').innerHTML = ''; showChecks(checks); return;
    }
    const p = build(); current = p;
    if (!(p.qty > 0) || !(p.entry_price >= 0) || !p.ticker) { $('#prev').innerHTML = '<div class="empty">Complète le formulaire.</div>'; showChecks([]); return; }
    // simulation : on ajoute la position et son flux de trésorerie à une copie des données
    $('#recap').innerHTML = ''; $('#go').textContent = orderTab === 'new' ? 'Ajouter le titre' : 'Vérifier l\'ordre'; $('#go').dataset.step = '';
    const s = p.side === 'short' || p.side === 'sell' ? -1 : 1; const fx = mkt.fx(p.currency);
    const flow = p.kind === 'stock' ? -s * p.qty * p.entry_price / fx : p.kind === 'option' ? -s * p.qty * p.mult * p.entry_price : 0;
    const sim = { ...S.data, positions: [...S.data.positions, { ...p, side: s < 0 ? 'short' : 'long', id: -1, status: 'open' }], transactions: [...S.data.transactions, { amount: flow }] };
    const v1 = C.valuePortfolio(sim, mkt); const r1 = C.riskModel(sim, mkt, v1, { sims: 0 });
    const v0 = S.val, r0 = S.risk;
    const m1 = C.mandate(sim, v1); const crash0 = C.stress(S.data, mkt, v0, r0, S.mand)[0].pnl, crash1 = C.stress(sim, mkt, v1, r1, m1)[0].pnl;
    const row = (l, a, b, f2 = eur) => `<div>${l}</div><div>${f2(a)} <span class="muted">→</span> <b>${f2(b)}</b></div>`;
    let extra = '';
    if (p.kind === 'option') { const gk = p._greeks; extra = `<div>Prix théorique Black-Scholes</div><div>${fmt(gk.price, 4)}</div><div>Delta / Gamma / Vega</div><div>${fmt(gk.delta, 3)} / ${fmt(gk.gamma, 4)} / ${fmt(gk.vega, 3)}</div>`; }
    if (p.kind === 'future') extra = `<div>Notionnel</div><div>${eur(p.qty * p.mult * p.entry_price)}</div><div>Marge initiale bloquée</div><div>${eur(p.qty * p.mult * p.entry_price * p.margin_rate)}</div>`;
    $('#prev').innerHTML = `<div class="kv">
      <div class="strong">Flux de trésorerie</div><div class="strong ${tone(flow)}">${sgnEur(flow, 2)}</div>${extra}
      ${row('Trésorerie disponible', v0.freeCash, v1.freeCash)}
      ${row('Exposition / valeur', v0.exposureRatio, v1.exposureRatio, x => fmt(x, 2) + ' x')}
      ${row('Bêta total', r0.total.beta, r1.total.beta, x => fmt(x, 2))}
      ${row('VaR 99 % 1 jour (paramétrique)', r0.total.var99, r1.total.var99)}
      ${row('Volatilité annuelle totale', r0.total.annualVol, r1.total.annualVol, x => pct(x))}
      ${row('Perte en krach corrélé (stress)', crash0, crash1, x => sgnEur(x))}
      ${row('Marge avant coupure', v0.total - S.mand.floor, v1.total - m1.floor)}</div>`;
    // contrôles du mandat
    const set = v0.set;
    if (p.kind === 'stock' && p.side === 'short') checks.push(['bad', "Tu ne détiens pas ce titre : ce serait une vente à découvert, interdite par le mandat."]);
    if (p.kind === 'stock' && p.side === 'sell' && p.qty > p.held) checks.push(['bad', `Tu ne détiens que ${fmt(p.held)} titres ${p.ticker}.`]);
    if (p.kind === 'stock' && p.side === 'sell' && p.qty <= p.held) {
      let left = p.qty, res = 0;
      for (const lot of store.data.positions.filter(x => x.status === 'open' && x.kind === 'stock' && x.ticker === p.ticker && x.side === 'long').sort((a, b) => (a.open_date || '').localeCompare(b.open_date || '') || a.id - b.id)) { if (left <= 0) break; const q = Math.min(left, lot.qty); res += (p.entry_price - lot.entry_price) * q / fx; left -= q; }
      checks.push(['ok', `Vente de ${fmt(p.qty)} titres sur ${fmt(p.held)} détenus (lots les plus anciens d'abord), résultat estimé ${sgnEur(res)}.`]); }
    if (p.kind === 'stock' && p.side === 'long') {
      const g0 = C.groupStocks(v0).find(x => x.ticker === p.ticker && x.side === 'long');
      if (g0 && g0.last < g0.avg) checks.push(['bad', `Moyenne à la baisse : ${p.ticker} est en perte (${pct(g0.ret, 1)}), le mandat interdit de renforcer.`]);
    }
    if (p.kind === 'option' && p.side === 'short') {
      if (p.opt_type === 'call') { const held = v0.stocks.filter(x => x.ticker === p.ticker && x.side === 'long').reduce((t, x) => t + x.qty, 0);
        if (held < p.qty * p.mult) checks.push(['bad', `Vente de call non couverte : ${fmt(held)} titres détenus pour ${fmt(p.qty * p.mult)} vendus.`]); }
      else if (v1.freeCash < p.strike * p.qty * p.mult) checks.push(['bad', `Put vendu non couvert par la trésorerie (il faudrait ${eur(p.strike * p.qty * p.mult)}).`]);
    }
    if (v1.freeCash < 0) checks.push(['bad', 'Trésorerie insuffisante après l\'ordre.']);
    if (v1.exposureRatio > set.exposure_cap) checks.push(v1.exposureRatio < v0.exposureRatio - 1e-6 ? ['ok', `L'exposition reste au-dessus du plafond de ${fmt(set.exposure_cap, 1)} x, mais cet ordre la réduit.`] : ['warn', `L'exposition dépasserait le plafond de ${fmt(set.exposure_cap, 1)} x.`]);
    if (!p.reason) checks.push(['warn', 'Justification requise : elle est consignée au journal des transactions.']);
    if (!checks.some(c => c[0] !== 'ok') && !checks.length) checks.push(['ok', 'Ordre conforme au mandat.']);
    else if (!checks.some(c => c[0] !== 'ok')) checks.push(['ok', 'Ordre conforme au mandat.']);
    showChecks(checks);
  }
  function showChecks(cs) {
    $('#checks').innerHTML = cs.map(([l, m]) => `<div class="note ${l}">${esc(m)}</div>`).join('');
    const bad = cs.some(c => c[0] === 'bad') && orderTab !== 'new';
    $('#ackl').style.display = bad ? 'flex' : 'none';
    $('#go').dataset.blocked = (cs.some(c => c[0] === 'bad') && orderTab === 'new') ? '1' : '';
    $('#go').dataset.needAck = bad ? '1' : '';
  }
  $('#go').onclick = async () => {
    const btn = $('#go');
    if (btn.dataset.blocked) return toast('Corrige le formulaire');
    if (btn.dataset.needAck && !$('#ack').checked) return toast('Coche la confirmation pour passer outre le mandat');
    try {
      if (orderTab === 'new') {
        const tk = g('ticker').value.trim().toUpperCase();
        if (!tk || !g('yahoo').value.trim()) return toast('Code et symbole requis');
        await addInstrument({ ticker: tk, name: g('name').value.trim(), yahoo: g('yahoo').value.trim(), currency: g('currency').value, kind: g('kind').value, sleeve: g('sleeve').value || null, alert_rule: g('alert_rule').checked, selected: true });
        toast(`${tk} ajouté au vivier`); compute(); render(); return;
      }
      const p = current; if (!p || !(p.qty > 0)) return toast('Ordre incomplet');
      if (!p.reason) return toast('Justification requise');
      if (btn.dataset.step !== 'recap') {
        const verb = p.kind === 'stock' ? { long: 'Achat', sell: 'Vente', short: 'Vente à découvert' }[p.side] : (p.side === 'long' ? 'Achat' : 'Vente');
        const unit = p.kind === 'stock' ? 'titres' : 'contrats'; const amt = p.kind === 'future' ? p.qty * p.mult * p.entry_price : p.qty * (p.kind === 'option' ? p.mult : 1) * p.entry_price / mkt.fx(p.currency);
        const what = p.kind === 'option' ? `${p.opt_type === 'call' ? 'Call' : 'Put'} ${p.ticker} ${fmt(p.strike)}` : p.kind === 'future' ? p.name : p.name;
        $('#recap').innerHTML = `<div class="recap"><div class="eyebrow">Récapitulatif</div><div class="line">${verb} de ${fmt(p.qty)} ${unit} ${esc(what)} à ${fmt(p.entry_price, 2)}, soit ${eur(amt, 2)}</div><div class="sub">Exécution au cours affiché, le ${frDate(p.open_date)}. ${p.kind === 'future' ? 'Aucun flux de trésorerie à l\'ouverture, marge bloquée.' : ''}</div><button class="btn ghost" id="back">Modifier</button></div>`;
        $('#back').onclick = () => { $('#recap').innerHTML = ''; btn.dataset.step = ''; btn.textContent = 'Vérifier l\'ordre'; };
        btn.dataset.step = 'recap'; btn.textContent = 'Confirmer l\'ordre'; return;
      }
      const { _greeks, held, ...row } = p;
      btn.disabled = true;
      if (p.kind === 'stock' && p.side === 'sell') {
        let left = p.qty;
        const lots = store.data.positions.filter(x => x.status === 'open' && x.kind === 'stock' && x.ticker === p.ticker && x.side === 'long').sort((a, b) => (a.open_date || '').localeCompare(b.open_date || '') || a.id - b.id);
        const parts = [];
        for (const lot of lots) { if (left <= 1e-9) break; const q = Math.min(left, lot.qty); parts.push(await closePosition(lot, q, p.entry_price, p.open_date, p.reason, mkt.fx(p.currency), false)); left -= q; }
        const res = await logTrade(parts);
        toast(`Vente enregistrée, résultat ${sgnEur(res, 2)}`); location.hash = '#/positions'; posTab = 'closed'; return;
      }
      await openPosition(row, mkt.fx(p.currency));
      toast('Ordre enregistré'); location.hash = '#/positions'; posTab = p.kind;
    } catch (e) { toast('Erreur : ' + e.message); btn.disabled = false; }
  };
  prefill(); refresh();
}


// ================= Fiche titre =================
let titleRange = 252;
let titleMode = (() => { try { return localStorage.getItem('arm-chart') || 'line'; } catch (e) { return 'line'; } })();
function viewTitle(el) {
  const { mkt, val, risk } = S;
  const tk = params().get('tk') || 'TTE';
  const ins = mkt.inst.get(tk);
  if (!ins) { el.innerHTML = header('Titre introuvable', '') + '<div class="card"><div class="empty">Ce titre n\'est pas dans le vivier.</div></div>'; return; }
  const ser = mkt.series.get(tk) || []; const last = mkt.spot(tk), prev = mkt.prevClose(tk);
  const ch = prev ? last / prev - 1 : null;
  const closes = ser.map(x => x.close); const yr = closes.slice(-253);
  const hi = yr.length ? Math.max(...yr, last) : null, lo = yr.length ? Math.min(...yr, last) : null;
  const y1 = yr.length > 1 ? last / yr[0] - 1 : null, m1 = closes.length > 22 ? last / closes[closes.length - 22] - 1 : null;
  let info = risk.info[tk]; const r = mkt.returns(tk), rm = mkt.returns('SX5E');
  if (!info && r && rm) { const mean = a => a.reduce((x, y) => x + y, 0) / a.length; const ma = mean(r), mb = mean(rm); let cab = 0, cbb = 0, caa = 0;
    for (let i = 0; i < r.length; i++) { cab += (r[i] - ma) * (rm[i] - mb); cbb += (rm[i] - mb) ** 2; caa += (r[i] - ma) ** 2; }
    info = { vol: Math.sqrt(caa / (r.length - 1) * C.DAYS), beta: cab / cbb }; }
  const pos = C.groupStocks(val).find(x => x.ticker === tk && x.side === 'long');
  const opts = val.options.filter(o => o.ticker === tk), futs = val.futures.filter(f => f.ticker === tk);
  const al = C.alerts(S.data, mkt, val).find(a => a.ticker === tk);
  const isIdx = ins.kind === 'index' || ins.kind === 'fx';
  const kv = rows => `<div class="kv">${rows.map(([a, b, c = '']) => `<div>${a}</div><div class="${c}">${b}</div>`).join('')}</div>`;
  el.innerHTML = header('', '') + `
  <a href="#/positions" class="back">← Positions</a>
  <div class="title-head">
    <div style="flex:1;min-width:220px"><h1>${esc(ins.name)}</h1><div class="sub">${esc(tk)}${ins.yahoo ? ' · ' + esc(ins.yahoo) : ''}${ins.sleeve ? ' · poche ' + esc(ins.sleeve.toLowerCase()) : ''}</div></div>
    <div class="num" style="text-align:right"><div class="bigprice">${fmt(last, last < 10 ? 3 : 2)}${ins.currency === 'EUR' && !isIdx ? ' €' : ''}</div><div class="${tone(ch)}" style="font-size:13px;margin-top:6px">${ch == null ? '' : (ch > 0 ? '+' : '') + fmt(last - prev, 2) + ' (' + pct(ch, 2, true) + ') aujourd\'hui'}</div></div>
    ${isIdx ? '' : `<div style="display:flex;gap:10px"><a class="btn buy big" href="#/ordre?tk=${encodeURIComponent(tk)}&side=long">Acheter</a><a class="btn big" href="#/ordre?tk=${encodeURIComponent(tk)}&side=sell">Vendre</a></div>`}
  </div>
  <div class="card" style="margin-bottom:16px"><header><div class="num" style="display:flex;gap:22px;font-size:13px;color:var(--ink-3)"><span>Sur 1 an <b class="${tone(y1)}">${pct(y1, 1, true)}</b></span><span>Sur 1 mois <b class="${tone(m1)}">${pct(m1, 1, true)}</b></span></div>
    <div style="display:flex;gap:10px;flex-wrap:wrap"><div class="seg" id="tm">${[['line', 'Ligne'], ['candle', 'Bougies']].map(([k, l]) => `<button data-m="${k}" class="${k === titleMode ? 'on' : ''}">${l}</button>`).join('')}</div>
    <div class="seg" id="tr">${[[21, '1M'], [63, '3M'], [126, '6M'], [252, '1A']].map(([n, l]) => `<button data-n="${n}" class="${n === titleRange ? 'on' : ''}">${l}</button>`).join('')}</div></div></header>
    ${ser.length ? '<div class="chart" style="height:320px"><canvas id="tc"></canvas></div>' : '<div class="empty">Pas encore d\'historique : il arrive avec la prochaine mise à jour des cours.</div>'}</div>
  <div class="grid g3">
    <div class="card"><header><h2>Ma position</h2></header>${pos ? kv([['Quantité', fmt(pos.qty)], ['Prix moyen', fmt(pos.avg, 2)], ['Valeur', eur(pos.mv)], ['P&amp;L latent', sgnEur(pos.pnl) + ' (' + pct(pos.ret, 1, true) + ')', tone(pos.pnl)], ['Poids', pct(pos.weight, 1)]]) : '<div class="empty">Aucune action détenue sur ce titre.</div>'}</div>
    <div class="card"><header><h2>Profil de risque</h2></header>${kv([['Volatilité annuelle', info ? pct(info.vol) : 'n.d.'], ['Bêta / EURO STOXX 50', info ? fmt(info.beta, 2) : 'n.d.'], ['Plus haut sur 1 an', fmt(hi, 2)], ['Plus bas sur 1 an', fmt(lo, 2)], ['Repli depuis le plus haut', pct(hi ? last / hi - 1 : null, 1), 'neg']])}</div>
    <div class="card"><header><h2>Dérivés et règles</h2></header>
      ${opts.map(o => `<div class="note">${o.side === 'long' ? 'Achat' : 'Vente'} ${fmt(o.qty)} ${o.opt_type === 'call' ? 'Call' : 'Put'} ${fmt(o.strike)}, échéance ${frDate(o.maturity)}. Valeur ${eur(o.mv)}, P&amp;L <span class="${tone(o.pnl)}">${sgnEur(o.pnl)}</span>.</div>`).join('')}
      ${futs.map(f => `<div class="note">Future ${f.side === 'long' ? 'acheteur' : 'vendeur'} ${fmt(f.qty)} contrats, notionnel ${eur(f.notional)}.</div>`).join('')}
      ${!opts.length && !futs.length ? '<div class="note">Aucune option ni aucun future ouvert sur ce titre.</div>' : ''}
      ${al ? `<div class="kv" style="margin-top:10px"><div>Règle stop / objectif</div><div><span class="pill ${al.level}">${stl(al.status)}</span></div>${al.rule ? `<div>Stop</div><div>${fmt(al.stop, 2)}</div><div>Objectif</div><div>${fmt(al.target, 2)}</div>` : ''}</div>` : ''}
    </div>
  </div>`;
  $$('#tr button').forEach(b => b.onclick = () => { titleRange = +b.dataset.n; render(); });
  $$('#tm button').forEach(b => b.onclick = () => { titleMode = b.dataset.m; try { localStorage.setItem('arm-chart', titleMode); } catch (e) { } render(); });
  if (ser.length) {
    const pts = ser.slice(-titleRange);
    const dec = last < 10 ? 3 : 2;
    const refs = [];
    if (pos) refs.push({ label: 'Prix moyen', data: pts.map(() => pos.avg), borderDash: [5, 4], borderWidth: 1.5, color: css('--c2') });
    opts.forEach(o => refs.push({ label: `Strike ${o.opt_type === 'call' ? 'call' : 'put'} ${fmt(o.strike)}`, data: pts.map(() => o.strike), borderDash: [2, 4], borderWidth: 1.2, color: css('--neg') }));
    const yRight = { position: 'right', grid: { color: css('--line') }, ticks: { color: css('--ink-3'), font: { size: 11 }, callback: v => fmt(v, v < 10 ? 2 : 0) }, border: { display: false } };
    const ohlc = pts.filter(x => x.high != null && x.low != null && x.open != null).length;
    if (titleMode === 'candle' && ohlc >= pts.length * 0.5) {
      const up = css('--pos'), down = css('--neg');
      const col = pts.map(x => x.open == null ? css('--ink-3') : x.close >= x.open ? up : down);
      const sets = [
        { type: 'bar', label: 'Mèche', data: pts.map(x => x.low == null ? null : [x.low, x.high]), backgroundColor: col, borderColor: col, borderWidth: 0, barThickness: 1.5, grouped: false, order: 2 },
        { type: 'bar', label: ins.name, data: pts.map(x => x.open == null ? null : [Math.min(x.open, x.close), Math.max(x.open, x.close) + (x.open === x.close ? 1e-9 : 0)]), backgroundColor: col, borderColor: col, borderWidth: 0, barPercentage: 0.75, categoryPercentage: 0.9, grouped: false, minBarLength: 1, order: 1 },
        ...refs.map(r => ({ type: 'line', pointRadius: 0, order: 0, ...r }))];
      const cc = lineChart($('#tc'), pts.map(x => frDate(x.d)), sets, { type: 'bar', y: { ...yRight, beginAtZero: false },
        tfilter: c => c.dataset.label !== 'Mèche', label: c => { if (c.dataset.type === 'line') return `${c.dataset.label} : ${fmt(c.parsed.y, dec)}`; const x = pts[c.dataIndex]; return [`Ouverture ${fmt(x.open, dec)}`, `Plus haut ${fmt(x.high, dec)}`, `Plus bas ${fmt(x.low, dec)}`, `Clôture ${fmt(x.close, dec)}`]; } });
      cc.options.plugins.legend.labels.filter = l => l.text !== 'Mèche' && l.text !== ins.name; cc.options.plugins.legend.display = refs.length > 0; cc.update('none');
      $('#tc').closest('.chart').insertAdjacentHTML('afterend', '<p class="legend-note">Bougie verte : clôture au-dessus de l\'ouverture. Rouge : en dessous. Les mèches montrent le plus haut et le plus bas de la séance.</p>');
    } else {
      const sets = [{ label: ins.name, data: pts.map(x => x.close), fill: 'origin', backgroundColor: css('--accent-soft'), color: css('--c1') }, ...refs];
      lineChart($('#tc'), pts.map(x => frDate(x.d)), sets, { fmt: v => fmt(v, dec), y: yRight });
      if (titleMode === 'candle') $('#tc').closest('.chart').insertAdjacentHTML('afterend', '<p class="legend-note">Les bougies arrivent avec la prochaine mise à jour des cours (ouverture, plus haut et plus bas). En attendant, la courbe des clôtures est affichée.</p>');
    }
  }
}

// ================= Risque =================
function viewRisk(el) {
  const { risk, val, mkt } = S;
  const r = risk;
  const rows = [['VaR 95 % à 1 jour', 'var95'], ['VaR 99 % à 1 jour', 'var99'], ['VaR 99 % à 10 jours', 'var99_10'], ['Expected Shortfall 95 %', 'es95'], ['Expected Shortfall 99 %', 'es99']];
  const held = r.tickers.filter(t => r.contrib.find(c => c.ticker === t));
  const corrT = r.tickers.filter(t => t !== 'SX5E' || true);
  const heat = c => { const a = Math.min(1, Math.abs(c)); return c >= 0 ? `background:rgba(169,130,74,${a * 0.6});${a > .6 ? 'color:#fff' : ''}` : `background:rgba(176,48,42,${a * 0.5});${a > .6 ? 'color:#fff' : ''}`; };
  const stocksHeld = [...new Set(val.stocks.filter(s => s.ticker !== 'ERNX').map(s => s.ticker))];
  const mv = C.minVariance(mkt, stocksHeld);
  el.innerHTML = header('Risque et VaR', `${r.obs} rendements quotidiens, calendrier de l'EURO STOXX 50`) + `
  ${r.missing.length ? `<div class="banner">Historique insuffisant, exclus du calcul : ${esc(r.missing.join(', '))}</div>` : ''}
  <div class="kpis">
    ${kpi('Volatilité annuelle, actions seules', pct(r.stocksOnly.annualVol), `bêta ${fmt(r.stocksOnly.beta, 2)}`)}
    ${kpi('Volatilité annuelle totale', pct(r.total.annualVol), `bêta ${fmt(r.total.beta, 2)}, dérivés inclus`)}
    ${kpi('VaR 99 % 1 jour, actions', eur(r.stocksOnly.var99), 'paramétrique')}
    ${kpi('VaR 99 % 1 jour, total', eur(r.total.var99), 'paramétrique')}
    ${kpi('VaR 99 % historique', eur(r.hist.var99), 'réévaluation complète')}
    ${kpi('VaR 99 % Monte Carlo', eur(r.mc.var99), `${fmt(r.mc.sims)} tirages`)}
  </div>
  <div class="grid">
    <div class="card"><header><h2>Comparaison des méthodes</h2><p>portefeuille complet</p></header><div class="tbl"><table>
      <thead><tr><th></th><th class="n">Param. actions</th><th class="n">Param. total</th><th class="n">Historique</th><th class="n">Monte Carlo</th></tr></thead>
      <tbody>${rows.map(([l, k]) => `<tr><td style="white-space:nowrap">${l}</td><td class="n">${eur(r.stocksOnly[k])}</td><td class="n">${eur(r.total[k])}</td><td class="n">${eur(r.hist[k])}</td><td class="n">${eur(r.mc[k])}</td></tr>`).join('')}</tbody></table></div>
      <p class="prose" style="margin-top:12px">La méthode paramétrique suppose des rendements normaux et traite les options par leur delta. Les méthodes historique et Monte Carlo réévaluent chaque option en Black-Scholes, ce qui capte la convexité.</p></div>
    <div class="card"><header><h2>Distribution Monte Carlo du P&amp;L à 1 jour</h2><p>la ligne marque la VaR 99 %</p></header><div class="chart"><canvas id="mc"></canvas></div></div>
  </div>
  <div class="grid g21">
    <div class="card"><header><h2>Risque par sous-jacent</h2><p>actions, delta des options et notionnel des futures</p></header><div class="tbl"><table>
      <thead><tr><th>Sous-jacent</th><th class="n">Exposition</th><th class="n">Vol. annuelle</th><th class="n">Bêta</th><th class="n">Contribution VaR 99 %</th><th class="n">Part</th></tr></thead>
      <tbody>${r.contrib.map(c => `<tr><td><span class="tk">${esc(c.ticker)}</span></td><td class="n">${eur(c.exposure)}</td><td class="n">${pct(r.info[c.ticker]?.vol)}</td><td class="n">${fmt(r.info[c.ticker]?.beta, 2)}</td><td class="n">${eur(c.contrib)}</td><td class="n">${pct(c.contrib / r.total.var99)}</td></tr>`).join('')}</tbody>
      <tfoot><tr><td>Total</td><td class="n">${eur(r.contrib.reduce((t, c) => t + c.exposure, 0))}</td><td></td><td></td><td class="n">${eur(r.total.var99)}</td><td class="n">100 %</td></tr></tfoot></table></div></div>
    <div class="card"><header><h2>Couverture par futures</h2><p>FESX, 10 € par point</p></header>
      <label class="f">Bêta cible<input id="tb" type="number" step="0.1" value="0"></label><div id="hedge" style="margin-top:12px"></div></div>
  </div>
  <div class="grid g12">
    <div class="card"><header><h2>Variance minimale</h2><p>lignes actuelles hors ERNX, poids entre 5 % et 20 %</p></header>
      ${mv ? `<div class="kv">${mv.weights.map(w => `<div>${esc(w.ticker)}</div><div>${pct(w.w)}</div>`).join('')}<div class="strong">Volatilité annuelle</div><div class="strong">${pct(mv.vol)}</div></div>` : '<div class="empty">Pas assez de lignes pour respecter les bornes.</div>'}</div>
    <div class="card"><header><h2>Matrice de corrélation</h2><p>rendements quotidiens</p></header><div class="tbl"><table class="heat">
      <thead><tr><th></th>${corrT.map(t => `<th>${esc(t)}</th>`).join('')}</tr></thead>
      <tbody>${corrT.map((a, i) => `<tr><th>${esc(a)}</th>${corrT.map((b, j) => `<td style="${heat(r.corr[i][j])}">${fmt(r.corr[i][j], 2)}</td>`).join('')}</tr>`).join('')}</tbody></table></div></div>
  </div>`;
  // histogramme
  const p = r.mc.pnls; const lo = Math.min(...p), hi = Math.max(...p); const nb = 40; const w = (hi - lo) / nb;
  const bins = new Array(nb).fill(0); p.forEach(x => bins[Math.min(nb - 1, Math.floor((x - lo) / w))]++);
  const labels = bins.map((_, i) => lo + (i + .5) * w);
  lineChart($('#mc'), labels.map(x => fmt(x / 1000) + ' k'), [{ label: 'Tirages', data: bins, borderWidth: 0, borderRadius: 2,
    backgroundColor: labels.map(x => x <= -r.mc.var99 ? css('--neg') : css('--c1')) }], { type: 'bar', fmt: v => fmt(v) + ' tirages', x: { ticks: { color: css('--ink-3'), maxTicksLimit: 8 } },
      plugins: [{ id: 'varline', afterDatasetsDraw: c => { const xs = c.scales.x, i = (-r.mc.var99 - lo) / w - 0.5; const x = xs.getPixelForValue(Math.floor(i)) + (i - Math.floor(i)) * (xs.getPixelForValue(1) - xs.getPixelForValue(0));
        const ctx = c.ctx, a = c.chartArea; ctx.save(); ctx.strokeStyle = css('--neg'); ctx.lineWidth = 1.5; ctx.setLineDash([4, 3]); ctx.beginPath(); ctx.moveTo(x, a.top); ctx.lineTo(x, a.bottom); ctx.stroke();
        ctx.setLineDash([]); ctx.fillStyle = css('--neg'); ctx.font = '600 11px "Helvetica Neue", Helvetica, Arial, sans-serif'; ctx.textBaseline = 'top'; ctx.fillText(`${tr('VaR 99 %')} : −${fmt(r.mc.var99 / 1000)} k`, x + 6, a.top + 2); ctx.restore(); } }] });
  { const bt = backtest(S.data.history); if (bt.n) {
    const zl = { ok: 'Zone verte', warn: 'Zone orange', bad: 'Zone rouge' }[bt.zone];
    el.insertAdjacentHTML('beforeend', `<div class="card" style="margin-top:16px"><header><h2>Backtesting de la VaR 99 %</h2><span class="pill ${bt.zone}">${zl}</span></header>
      <div class="grid g21" style="margin:0"><div class="chart"><canvas id="bt"></canvas></div><div class="kv" style="align-self:start">
      <div>Jours testés</div><div>${fmt(bt.n)}</div><div>Dépassements observés</div><div>${fmt(bt.x)}</div><div>Dépassements attendus (1 %)</div><div>${fmt(bt.expected, 1)}</div>
      <div>Probabilité d'en voir ${fmt(bt.x)} ou moins</div><div>${pct(bt.cdf, 1)}</div></div></div>
      <p class="prose" style="margin-top:10px">Chaque barre est la variation de valeur d'un jour, comparée à la VaR 99 % calculée la veille (ligne). Zones de Bâle : verte tant que le nombre de dépassements reste plausible à 95 %, orange jusqu'à 99,99 %, rouge au-delà.</p></div>`);
    lineChart($('#bt'), bt.pts.map(p => frDate(p.d)), [
      { type: 'bar', label: 'Variation du jour', data: bt.pts.map(p => p.pnl), borderWidth: 0, borderRadius: 2, backgroundColor: bt.pts.map(p => p.exc ? css('--neg') : css('--c1')) },
      { type: 'line', label: 'VaR 99 % de la veille', data: bt.pts.map(p => -p.var), color: css('--ink'), borderWidth: 1.5, borderDash: [4, 3], stepped: true },
    ], { type: 'bar', fmt: v => sgnEur(v), yfmt: v => fmt(v / 1000) + ' k' });
  } }
  const hf = () => { const h = C.hedge(val, r, mkt, +$('#tb').value || 0);
    $('#hedge').innerHTML = `<div class="kv"><div>Bêta total actuel</div><div>${fmt(r.total.beta, 2)}</div><div>Niveau de l'indice</div><div>${fmt(h.S, 2)}</div>
    <div>Contrats exacts</div><div>${fmt(h.contracts, 2)}</div><div class="strong">Ordre à passer</div><div class="strong">${h.rounded === 0 ? 'aucun' : `${h.side === 'short' ? 'vendre' : 'acheter'} ${Math.abs(h.rounded)} FESX`}</div><div>Bêta résiduel</div><div>${fmt(h.residualBeta, 3)}</div></div>`; };
  $('#tb').oninput = hf; hf();
}

// ================= Stress tests =================
let stressP = { ...C.DEFAULT_STRESS };
function viewStress(el) {
  const { data, mkt, val, risk, mand } = S;
  const fields = [['market', 'Choc de marché (EURO STOXX 50)', 0.01], ['betaFloor', 'Bêta plancher en crise', 0.1], ['energy', 'Choc énergie (majors)', 0.01], ['oilServices', 'Choc parapétrolier', 0.01], ['semi', 'Choc semi-conducteurs', 0.01], ['slippage', 'Glissement sous le stop', 0.01], ['window', 'Fenêtre historique (jours)', 1]];
  el.innerHTML = header('Stress tests', 'Simulation seulement, aucun ordre passé. Les paramètres se modifient à gauche.') + `
  <div class="grid" style="grid-template-columns:minmax(220px,250px) minmax(0,1fr)" id="stg">
    <div class="card"><header><h2>Paramètres</h2><button class="btn sm" id="rst">Valeurs de l'Excel</button></header><div class="form">
      ${fields.map(([k, l, st]) => { const p = !['betaFloor', 'window'].includes(k); return `<label class="f full">${l}${p ? ' (%)' : ''}<input data-k="${k}" data-pct="${p ? 1 : ''}" type="number" step="${p ? 1 : st}" value="${p ? +(stressP[k] * 100).toFixed(2) : stressP[k]}"></label>`; }).join('')}</div></div>
    <div><div class="card" style="margin-bottom:16px"><header><h2>Résultats par scénario</h2><p>valeur actuelle ${eur(val.total)}</p></header><div class="tbl" id="st"></div></div>
    <div class="card"><header><h2>Perte par scénario</h2><p>pointillés : seuil d'alerte (or) et plancher (rouge)</p></header><div class="chart sm"><canvas id="stc"></canvas></div></div></div>
  </div>`;
  const run = () => {
    charts.forEach(c => c.destroy()); charts = [];
    const res = C.stress(data, mkt, val, risk, mand, stressP);
    const hasFut = res.some(s => Math.abs(s.fut) > 0.5);
    $('#st').innerHTML = `<table><thead><tr><th>Scénario</th><th class="n">Actions</th><th class="n">Options</th>${hasFut ? '<th class="n">Futures</th>' : ''}<th class="n">P&amp;L</th><th class="n">% valeur</th><th class="n">Valeur après</th><th class="n" style="white-space:normal">Distance au plancher</th></tr></thead>
    <tbody>${res.map(s => `<tr><td style="min-width:170px"><div class="tk">${esc(s.name)}</div><div class="nm">${esc(s.desc)}</div></td><td class="n ${tone(s.eq)}">${sgnEur(s.eq)}</td><td class="n ${tone(s.opt)}">${sgnEur(s.opt)}</td>${hasFut ? `<td class="n ${tone(s.fut)}">${sgnEur(s.fut)}</td>` : ''}
      <td class="n ${tone(s.pnl)}"><b>${sgnEur(s.pnl)}</b></td><td class="n ${tone(s.pctValue)}">${pct(s.pctValue, 1)}</td><td class="n">${eur(s.after)}</td><td class="n ${s.distFloor < 0 ? 'neg' : ''}">${eur(s.distFloor)}</td></tr>`).join('')}</tbody></table>
    <p class="prose" style="margin-top:10px">Les options sont repricées en Black-Scholes avec le sous-jacent choqué. Le scénario historique applique les expositions actuelles (delta des options) au pire enchaînement de séances de l'année écoulée.</p>`;
    const toAlert = val.total - mand.alertLevel, toFloor = val.total - mand.floor;
    const hline = (c, v, col) => { const y = c.scales.y.getPixelForValue(v); const ctx = c.ctx; ctx.save(); ctx.strokeStyle = col; ctx.lineWidth = 1.5; ctx.setLineDash([5, 4]); ctx.beginPath(); ctx.moveTo(c.chartArea.left, y); ctx.lineTo(c.chartArea.right, y); ctx.stroke(); ctx.restore(); };
    lineChart($('#stc'), res.map(s => s.name), [{ label: 'Perte', data: res.map(s => Math.max(0, -s.pnl)), borderWidth: 0, borderRadius: 4, backgroundColor: res.map(s => -s.pnl >= toFloor ? css('--neg') : -s.pnl >= toAlert ? css('--warn') : css('--c1')) }],
      { type: 'bar', fmt: v => eur(-v), yfmt: v => fmt(v / 1000) + ' k', y: { min: 0, suggestedMax: toFloor * 1.1 },
        plugins: [{ id: 'lines', afterDraw: c => { hline(c, toAlert, css('--gold')); hline(c, toFloor, css('--neg')); } }] });
  };
  $$('[data-k]', el).forEach(i => i.oninput = () => { stressP[i.dataset.k] = i.dataset.pct ? +i.value / 100 : +i.value; run(); });
  $('#rst').onclick = () => { stressP = { ...C.DEFAULT_STRESS }; render(); };
  run();
}

// ================= Options =================
let payoffUnd = null;
function viewOptions(el) {
  const { val, mkt } = S;
  const unds = [...new Set(val.options.map(o => o.ticker))];
  if (!unds.includes(payoffUnd)) payoffUnd = unds[0];
  const tot = k => val.options.reduce((t, o) => t + o[k], 0);
  el.innerHTML = header('Options', 'Black-Scholes européen, volatilité historique du sous-jacent, sans dividendes') + `
  <div class="card" style="margin-bottom:16px"><header><h2>Grecques du livre d'options</h2><p>par position, en unités de sous-jacent et en euros</p></header><div class="tbl"><table>
    <thead><tr><th>Option</th><th class="n">Contrats</th><th class="n">Jours</th><th class="n">Vol.</th><th class="n">d1</th><th class="n">Delta</th><th class="n">Delta position</th><th class="n">Équivalent €</th><th class="n">Gamma position</th><th class="n">Vega position</th><th class="n">Theta / jour</th></tr></thead>
    <tbody>${val.options.map(o => `<tr><td><div class="tk">${o.side === 'long' ? 'Achat' : 'Vente'} ${esc(o.ticker)} ${o.opt_type === 'call' ? 'Call' : 'Put'} ${fmt(o.strike)}</div><div class="nm">échéance ${frDate(o.maturity)}</div></td>
      <td class="n">${fmt(o.qty)}</td><td class="n">${fmt(o.T * 365)}</td><td class="n">${pct(o.vol)}</td><td class="n">${fmt(o.d1, 3)}</td><td class="n">${fmt(o.delta, 3)}</td><td class="n">${fmt(o.posDelta, 1)}</td><td class="n">${eur(o.deltaExp)}</td>
      <td class="n">${fmt(o.posGamma, 2)}</td><td class="n">${eur(o.posVega)}</td><td class="n neg">${eur(o.posTheta)}</td></tr>`).join('')}</tbody>
    <tfoot><tr><td>Total</td><td></td><td></td><td></td><td></td><td></td><td></td><td class="n">${eur(tot('deltaExp'))}</td><td></td><td class="n">${eur(tot('posVega'))}</td><td class="n neg">${eur(tot('posTheta'))}</td></tr></tfoot></table></div></div>
  <div class="grid g21"><div class="card"><header><h2>Profil de gain</h2><div class="seg" id="pu">${unds.map(u => `<button data-u="${esc(u)}" class="${u === payoffUnd ? 'on' : ''}">${esc(u)}</button>`).join('')}</div></header>
    ${unds.length ? '<div class="chart"><canvas id="pay"></canvas></div><p class="prose" style="margin-top:10px">P&amp;L des options sur ce sous-jacent, aujourd\'hui (Black-Scholes) et à l\'échéance, selon le niveau du sous-jacent. La ligne verticale marque le cours actuel.</p>' : '<div class="empty">Aucune option ouverte.</div>'}</div>
    <div class="card"><header><h2>Lecture</h2></header><div id="payread"></div></div></div>`;
  $$('#pu button').forEach(b => b.onclick = () => { payoffUnd = b.dataset.u; render(); });
  if (!unds.length) return;
  const os = val.options.filter(o => o.ticker === payoffUnd); const S0 = mkt.spot(payoffUnd);
  const xs = []; for (let k = -30; k <= 30; k++) xs.push(S0 * (1 + k / 100));
  const pnlAt = (x, atMat) => os.reduce((t, o) => { const s = o.side === 'short' ? -1 : 1; const n = o.qty * o.mult;
    const v = atMat ? Math.max(o.opt_type === 'call' ? x - o.strike : o.strike - x, 0) : C.valueOption(o, x, val.asOf).price; return t + s * n * (v - o.entry_price); }, 0);
  // lecture automatique du profil
  const kv = rows => `<div class="kv">${rows.map(([a, b, c = '']) => `<div>${a}</div><div class="${c}">${b}</div>`).join('')}</div>`;
  const prem = os.reduce((t, o) => t + (o.side === 'short' ? -1 : 1) * o.qty * o.mult * o.entry_price, 0);
  const allLong = os.every(o => o.side !== 'short');
  const nowPnl = pnlAt(S0, false), matPnl = pnlAt(S0, true);
  const be = []; let prev = null;
  for (let k = -600; k <= 600; k++) { const x = S0 * (1 + k / 1000); const v = pnlAt(x, true); if (prev && Math.sign(v) !== Math.sign(prev.v) && prev.v !== 0) be.push(prev.x + (x - prev.x) * prev.v / (prev.v - v)); prev = { x, v }; }
  const up = pnlAt(S0 * 1.1, false), dn = pnlAt(S0 * 0.9, false);
  const theta = os.reduce((t, o) => t + o.posTheta, 0);
  const days = Math.round(Math.min(...os.map(o => o.T)) * 365);
  $('#payread').innerHTML = kv([
    ['Cours actuel', fmt(S0, S0 > 1000 ? 0 : 2)],
    [allLong ? 'Primes payées (perte maximale)' : 'Primes nettes', eur(Math.abs(prem)), allLong ? 'neg' : ''],
    ['P&L latent aujourd\'hui', sgnEur(nowPnl), tone(nowPnl)],
    ['Si le cours ne bouge plus jusqu\'à l\'échéance', sgnEur(matPnl), tone(matPnl)],
    ['Point mort à l\'échéance', be.length ? be.map(x => fmt(x, x > 1000 ? 0 : 2)).join(' et ') : 'hors de la zone ±60 %'],
    ['Sous-jacent +10 % aujourd\'hui', sgnEur(up), tone(up)],
    ['Sous-jacent −10 % aujourd\'hui', sgnEur(dn), tone(dn)],
    ['Coût du temps (theta)', sgnEur(theta) + ' / jour', 'neg'],
  ]) + `<p class="prose" style="margin-top:12px">${allLong
    ? `Options achetées : la perte est limitée aux primes payées. Il reste ${days} jours avant l'échéance, et chaque jour sans mouvement coûte environ ${eur(Math.abs(theta))}.`
    : `Le livre contient des options vendues : la perte n'est pas limitée aux primes, voir la ligne −10 %.`}</p>`;
  lineChart($('#pay'), xs.map(x => fmt(x, x > 1000 ? 0 : 2)), [
    { label: "Aujourd'hui", data: xs.map(x => pnlAt(x, false)) },
    { label: "À l'échéance", data: xs.map(x => pnlAt(x, true)), borderDash: [5, 4] },
  ], { fmt: v => eur(v), yfmt: v => fmt(v / 1000) + ' k',
    plugins: [{ id: 'spot', afterDraw: c => { const x = c.scales.x.getPixelForValue(30); const ctx = c.ctx; ctx.save(); ctx.strokeStyle = css('--ink-3'); ctx.setLineDash([3, 3]); ctx.beginPath(); ctx.moveTo(x, c.chartArea.top); ctx.lineTo(x, c.chartArea.bottom); ctx.stroke(); ctx.restore(); } }] });
}

// ================= Historique =================
let txFilter = '';
function viewHistory(el) {
  const { data } = S;
  const h = data.history; const base = h[0];
  let peak = 0; const dd = h.map(x => { peak = Math.max(peak, x.total); return x.total / peak - 1; });
  const tx = [...data.transactions].sort((a, b) => (b.d || '').localeCompare(a.d || '') || (b.id - a.id));
  el.innerHTML = header('Historique', `${h.length} photos quotidiennes, ${tx.length} transactions`) + `
  ${(() => { const q = managerRatios(data.history); if (!q) return ''; const L = (l, v, c = '', help = '') => `<div>${l}${help ? `<small class="help">${help}</small>` : ''}</div><div class="${c}">${v}</div>`;
    return `<div class="card" style="margin-bottom:32px"><header><h2>Ratios de gérant</h2><p>${fmt(q.n)} séances depuis le ${frDate(q.from)}, taux sans risque 2,5 %</p></header>
    <div class="grid g3" style="margin:0">
      <div class="kv">${L('Performance', pct(q.cum, 2, true), tone(q.cum))}${L('EURO STOXX 50', pct(q.cumB, 2, true), tone(q.cumB))}${L('Performance annualisée', pct(q.annRet, 1, true), tone(q.annRet), 'sur une période courte, à lire avec prudence')}${L('Jours positifs', pct(q.hit, 0))}${L('Meilleur / pire jour', `${pct(q.best, 2, true)} / ${pct(q.worst, 2)}`)}</div>
      <div class="kv">${L('Volatilité réalisée', pct(q.vol, 1), '', 'annualisée, écart type des rendements quotidiens')}${L('Perte maximale', pct(q.mdd, 1), 'neg', 'du plus haut au plus bas')}${L('Ratio de Sharpe', fmt(q.sharpe, 2), tone(q.sharpe), 'rendement au-delà du sans risque, par unité de volatilité')}${L('Ratio de Sortino', fmt(q.sortino, 2), tone(q.sortino), 'même idée, seules les baisses comptent')}${L('Ratio de Calmar', fmt(q.calmar, 2), tone(q.calmar), 'performance annualisée / perte maximale')}</div>
      <div class="kv">${L('Bêta réalisé', fmt(q.beta, 2), '', 'sensibilité observée à l\'EURO STOXX 50')}${L('Corrélation', fmt(q.corr, 2))}${L('Tracking error', pct(q.te, 1), '', 'volatilité de l\'écart avec l\'indice')}${L('Ratio d\'information', fmt(q.ir, 2), tone(q.ir), 'surperformance annualisée / tracking error')}</div>
    </div></div>`; })()}
  <div class="grid g2">
    <div class="card"><header><h2>Valeur du portefeuille</h2><p>en euros</p></header><div class="chart"><canvas id="hv"></canvas></div></div>
    <div class="card"><header><h2>Repli depuis le plus haut</h2><p>drawdown</p></header><div class="chart"><canvas id="hd"></canvas></div><p class="prose" style="margin-top:10px">Écart entre la valeur du jour et le plus haut atteint. C'est la mesure qui pilote le mandat : sous la ligne d'alerte, la moitié de la poche risquée passe en ERNX ; sous le plancher, tout le levier est coupé.</p></div>
  </div>
  <div class="grid g2">
  <div class="card"><header><h2>D'où vient le résultat</h2><p>réalisé et latent depuis l'origine, par poche</p></header><div class="chart"><canvas id="att"></canvas></div><p class="prose" style="margin-top:10px">Chaque barre part de la fin de la précédente : la dernière donne le résultat total depuis le capital initial.</p></div>
  <div class="card"><header><h2>D'où vient le risque</h2><p>part de la VaR 99 % paramétrique, par poche</p></header><div class="chart"><canvas id="rsk"></canvas></div><p class="prose" style="margin-top:10px">Contribution de chaque poche à la VaR totale (méthode d'Euler, options en équivalent delta) : les parts s'additionnent à 100 %. Une part négative réduit le risque du portefeuille.</p></div>
  </div>
  <div class="card"><header><h2>Journal des transactions</h2><input id="tf" type="search" aria-label="Filtrer le journal" autocomplete="off" placeholder="Filtrer (titre, type, motif)…" style="max-width:260px" value="${esc(txFilter)}"></header>
    <div class="tbl" id="tt"></div></div>`;
  lineChart($('#hv'), h.map(x => frDate(x.d)), [{ label: 'Valeur', data: h.map(x => x.total) }], { fmt: v => eur(v), yfmt: v => fmt(v / 1000) + ' k' });
  { const a = attribution(); let run = 0; const steps = a.rows.map(([k, v]) => { const b = [run, run + v]; run += v; return [k, b, v]; });
    lineChart($('#att'), [...steps.map(s => s[0]), 'Total'], [{ label: 'Contribution', data: [...steps.map(s => s[1]), [0, a.total]], borderWidth: 0, borderRadius: 3,
      backgroundColor: [...steps.map(s => s[2] >= 0 ? css('--pos') : css('--neg')), css('--ink')] }],
      { type: 'bar', label: c => { const v = c.raw[1] - c.raw[0]; return `${c.label} : ${sgnEur(v)}`; }, yfmt: v => fmt(v / 1000) + ' k', x: { grid: { display: false }, ticks: { color: css('--ink-3'), autoSkip: false, maxRotation: 35, font: { size: 11 } } } }); }
  { const rs = riskBySleeve(); lineChart($('#rsk'), rs.map(r => r[0]), [{ label: 'Part de la VaR', data: rs.map(r => r[1]), borderWidth: 0, borderRadius: 3, backgroundColor: rs.map(r => r[1] >= 0 ? css('--c1') : css('--pos')) }],
      { type: 'bar', indexAxis: 'y', fmt: v => pct(v, 1), x: { grid: { color: css('--line') }, ticks: { color: css('--ink-3'), callback: v => pct(v, 0) } }, y: { grid: { display: false }, ticks: { color: css('--ink-2') } } }); }
  const st = S.val.set;
  lineChart($('#hd'), h.map(x => frDate(x.d)), [
    { label: 'Repli', data: dd, color: css('--neg'), fill: 'origin', backgroundColor: css('--neg-soft') },
    { label: 'Seuil d\'alerte du mandat', data: dd.map(() => st.trailing_alert - 1), color: css('--warn'), borderDash: [5, 4], borderWidth: 1.5, fill: false },
    { label: 'Plancher glissant', data: dd.map(() => st.trailing_floor - 1), color: css('--ink-3'), borderDash: [2, 3], borderWidth: 1.5, fill: false },
  ], { fmt: v => pct(v), yfmt: v => pct(v, 0) });
  const draw = () => {
    const q = txFilter.toLowerCase();
    const list = tx.filter(t => !q || [t.type, t.ticker, t.name, t.reason].join(' ').toLowerCase().includes(q));
    $('#tt').innerHTML = `<table><thead><tr><th>Date</th><th>Type</th><th>Titre</th><th class="n">Quantité</th><th class="n">Prix</th><th class="n">Montant</th><th class="n">P&amp;L réalisé</th><th>Motif</th></tr></thead>
    <tbody>${list.map(t => `<tr><td>${frDate(t.d)}</td><td><span class="pill">${esc(t.type)}</span></td><td><div class="tk">${esc(t.ticker)}</div><div class="nm">${esc(t.name)}</div></td><td class="n">${fmt(t.qty)}</td><td class="n">${fmt(t.price, 2)}</td>
      <td class="n ${tone(+t.amount)}">${sgnEur(+t.amount, 2)}</td><td class="n ${tone(+t.realised)}">${+t.realised ? sgnEur(+t.realised, 2) : ''}</td><td class="nm" style="max-width:380px">${esc(t.reason)}${t.created_by ? ` <span class="muted">(${esc(t.created_by)})</span>` : ''}</td></tr>`).join('')}</tbody></table>`;
  };
  $('#tf').oninput = e => { txFilter = e.target.value; draw(); };
  draw();
}

// ================= Mandat =================
function viewMandate(el) {
  const { data, mkt, val, mand } = S;
  const al = C.alerts(data, mkt, val);
  const can = store.member;
  const counts = { stop: al.filter(a => a.status === 'STOP ATTEINT').length, tgt: al.filter(a => a.status === 'OBJECTIF ATTEINT').length, watch: al.filter(a => a.level === 'warn').length };
  el.innerHTML = header('Mandat et alertes', 'Mandat du 06/10/2026, budget de risque élargi le 31/10, plafond d\'exposition porté à 3 le 01/12') + `
  <div class="kpis">
    ${kpi('Statut', `<span class="pill ${mand.level}">${esc(stl(mand.status.split(' :')[0]))}</span>`, esc(mand.status.split(' : ')[1] || ''))}
    ${kpi('Stops atteints', counts.stop, 'vente totale au stop', counts.stop ? 'neg' : '')}
    ${kpi('Objectifs atteints', counts.tgt, 'vente, produit placé en ERNX', counts.tgt ? 'pos' : '')}
    ${kpi('À surveiller', counts.watch, 'pré-alerte', counts.watch ? 'neg' : '')}
  </div>
  <div class="card" style="margin-bottom:16px"><header><h2>Règles de sortie par titre</h2><p>stop ${pct(val.set.stop_loss, 0)}, objectif ${pct(val.set.sell_target, 0, true)}, pré-alerte à ${pct(val.set.early_warning, 0)}</p></header><div class="tbl"><table class="m-alert">
    <thead><tr><th>Titre</th><th class="n">Quantité</th><th class="n">Prix moyen</th><th class="n">Cours</th><th class="n">Rendement</th><th class="n">Stop</th><th class="n">Objectif</th><th class="n">Distance stop</th><th class="n">Distance objectif</th><th>Statut</th>${can ? '<th>Stop relevé</th>' : ''}</tr></thead>
    <tbody>${al.map(a => `<tr><td><div class="tk">${esc(a.ticker)}</div><div class="nm">${esc(a.name)}</div></td><td class="n">${fmt(a.qty)}</td><td class="n">${fmt(a.avg, 2)}</td><td class="n">${fmt(a.last, 2)}</td><td class="n ${tone(a.ret)}">${pct(a.ret, 1, true)}</td>
      ${a.rule ? `<td class="n">${fmt(a.stop, 2)}</td><td class="n">${fmt(a.target, 2)}</td><td class="n">${pct(a.distStop)}</td><td class="n">${pct(a.distTarget)}</td>` : '<td></td><td></td><td></td><td></td>'}<td><span class="pill ${a.level}">${stl(a.status)}</span></td>
      ${can ? (a.rule ? `<td><input data-stop="${esc(a.ticker)}" aria-label="Stop relevé ${esc(a.ticker)}" type="number" step="any" value="${a.raised ?? ''}" placeholder="aucun" style="width:96px;padding:4px 8px"></td>` : '<td></td>') : ''}</tr>`).join('')}</tbody></table></div></div>
  <div class="grid g2">
    ${noteCard('mandat', 'Le mandat', can)}
    <div style="display:none"><p><b>Objectif.</b> +10 % à +15 % sur l'horizon du projet, volatilité annuelle visée de 28 % à 30 %. On passe d'un portefeuille de variance minimale (10,4 %) à une exposition directionnelle avec levier. Tripler la volatilité ne triple pas le gain attendu, cela triple la dispersion des résultats possibles.</p>
      <p><b>Autorisé.</b> Actions au comptant avec concentration acceptée, futures indiciels à l'achat, achats de calls (risque limité à la prime), puts vendus entièrement couverts par la trésorerie.</p>
      <p><b>Interdit.</b> Calls vendus à découvert, puts vendus non couverts, vente à découvert d'actions, renforcement d'une ligne en perte.</p>
      <p><b>Conservé.</b> Le put TotalEnergies, couverture de queue gardée malgré le risque plus élevé.</p>
      <p><b>Coupures.</b> Une décision par semaine, le même jour, sur les chiffres du tableau de bord. Au seuil d'alerte, la moitié de la poche risquée passe en ERNX. Sous le plancher glissant, tout le levier est fermé le jour même. En fin de projet, le portefeuille est figé.</p></div>
    <div class="card"><header><h2>Paramètres du budget de risque</h2><p>${can ? 'modifiables par le groupe' : 'lecture seule'}</p></header><div class="kv">
      ${[...data.settings].sort((a, b) => (SET_INFO[a.key]?.[3] ?? 99) - (SET_INFO[b.key]?.[3] ?? 99)).map(s => { const [lab, help, unit] = SET_INFO[s.key] || [s.label || s.key, '', ''];
        const shown = unit === '%' ? fmt(s.value * 100, 0) + ' %' : unit === 'x' ? fmt(+s.value, 1) + ' x' : eur(+s.value);
        return `<div>${esc(lab)}<small class="help">${esc(help)}</small></div><div>${can ? `<span class="setin"><input data-set="${esc(s.key)}" aria-label="${esc(lab)}" data-unit="${unit}" type="number" step="any" value="${unit === '%' ? +(s.value * 100).toFixed(4) : s.value}"><em>${unit === '%' ? '%' : unit === 'x' ? 'x' : '€'}</em></span>` : shown}</div>`; }).join('')}</div>
      ${can ? '<button class="btn primary sm" id="saveset" style="margin-top:12px">Enregistrer les paramètres</button>' : ''}</div>
  </div>`;
  $$('[data-stop]').forEach(i => i.onchange = async () => { try { await update('instruments', i.dataset.stop, { raised_stop: i.value === '' ? null : +i.value }); compute(); render(); toast('Stop mis à jour'); } catch (e) { toast('Erreur : ' + e.message); } });
  bindNote('mandat');
  $('#saveset')?.addEventListener('click', async () => {
    try { for (const i of $$('[data-set]')) await update('settings', i.dataset.set, { value: i.dataset.unit === '%' ? +i.value / 100 : +i.value }); compute(); render(); toast('Paramètres enregistrés'); } catch (e) { toast('Erreur : ' + e.message); }
  });
}

// ================= Hypothèses =================
function viewAssumptions(el) {
  const sec = (t, items) => `<div class="card"><header><h2>${t}</h2></header><div class="kv" style="grid-template-columns:minmax(110px,max-content) 1fr;column-gap:20px">${items.map(([a, b]) => `<div>${a}</div><div style="text-align:left;font-weight:400;color:var(--ink-2)">${b}</div>`).join('')}</div></div>`;
  const can = store.member, note = S.data.notes?.find(n => n.key === nk('hypotheses'));
  if (note && !editing.hypotheses) {
    el.innerHTML = header('Hypothèses de modélisation', 'Reprises de l\'onglet ASSUMPTIONS, adaptées à la version web', can ? '<button class="btn" data-edit="hypotheses">Modifier</button>' : '') + `<div class="grid g2">${parseHyp(note.body).map(([t, it]) => sec(t, it.map(([a, b]) => [esc(a), esc(b)]))).join('')}</div>${noteMeta(note)}`;
    bindNote('hypotheses'); return;
  }
  if (editing.hypotheses) { el.innerHTML = header('Hypothèses de modélisation', 'Modification en cours') + `<div class="card">${noteEditor('hypotheses', note ? note.body : hypText())}</div>`; bindNote('hypotheses'); return; }
  el.innerHTML = header('Hypothèses de modélisation', 'Reprises de l\'onglet ASSUMPTIONS, adaptées à la version web', can ? '<button class="btn" data-edit="hypotheses">Modifier</button>' : '') + `
  <div class="grid g2">
  ${sec('Données de marché', [['Source', "Yahoo Finance via une tâche GitHub planifiée (cours retardés d'environ 15 minutes), historique initial repris de l'Excel"], ['Fréquence', 'Toutes les 5 minutes en séance, du lundi au vendredi'], ['Profondeur', 'Un an glissant, environ 250 séances'], ['Nature des prix', 'Cours de clôture, hors dividendes'], ['Alignement', "Calendrier de l'EURO STOXX 50, dernier cours connu reporté si un titre n'a pas coté"], ['STOXX 600', "Suivi via l'ETF iShares EXSA (Xetra), comme dans l'Excel"]])}
  ${sec('Risque de marché', [['Jours par an', '252'], ['Volatilité', 'Écart-type des rendements quotidiens, annualisé par racine de 252'], ['Bêta', "Covariance du titre avec l'EURO STOXX 50 divisée par la variance de l'indice"], ['Exposition', 'Actions en valeur de marché, options en équivalent delta, futures en notionnel signé'], ['Exposition / valeur', "Hors ERNX, qui est la poche monétaire"]])}
  ${sec('VaR et Expected Shortfall', [['Paramétrique', 'Rendements normaux, coefficients du cours 1,645 et 2,326, options au delta'], ['Historique', '252 scénarios réels, options réévaluées en Black-Scholes'], ['Monte Carlo', '10 000 tirages normaux corrélés (Cholesky), options réévaluées'], ['10 jours', 'VaR 1 jour multipliée par racine de 10'], ['Expected Shortfall', "Formule exacte de la loi normale en paramétrique (l'Excel utilisait 1,15 fois la VaR), moyenne de la queue en historique et Monte Carlo"]])}
  ${sec('Dérivés', [['Options', 'Black-Scholes européen, sans dividendes, volatilité historique du sous-jacent, prime égale au prix théorique'], ['Maturité', 'Jours calendaires restants divisés par 365'], ['Futures', "Prix approximé par le niveau du sous-jacent, marge initiale de 9 % immobilisée, P&L latent suivi, flux de trésorerie à la clôture"], ['Couverture', '(bêta actuel moins bêta cible) fois valeur, divisé par indice fois multiplicateur, arrondi au contrat']])}
  ${sec('Trésorerie et journal', [['Trésorerie', 'Capital initial plus la somme des flux du journal des transactions'], ['Clôture partielle', "La partie vendue devient une ligne clôturée, le reste reste ouvert"], ['Devises', 'Titres en dollars convertis au dernier EUR/USD']])}
  ${sec('Droits', [['Lecture', 'Ouverte à tous, sans compte'], ['Écriture', 'Réservée aux comptes du groupe, contrôlée par la base (règles RLS de Supabase)'], ['Photo quotidienne', "Enregistrée par la tâche planifiée et à l'ouverture par un membre"]])}
  </div>`;
  bindNote('hypotheses');
}

// ---------- Textes modifiables (mandat, hypothèses) ----------
const SET_INFO = {
  initial_capital: ['Capital initial', 'Point de départ de la performance', '€', 0],
  exposure_cap: ['Plafond d\'exposition', 'Exposition nette maximale, en multiple de la valeur du portefeuille', 'x', 1],
  trailing_alert: ['Seuil d\'alerte', 'En dessous de ce % du plus haut, la moitié de la poche risquée passe en monétaire', '%', 2],
  trailing_floor: ['Plancher glissant', 'En dessous de ce % du plus haut, tout le levier est fermé', '%', 3],
  hard_floor: ['Plancher absolu', 'Valeur minimale du portefeuille, quel que soit le plus haut', '€', 4],
  stop_loss: ['Stop-loss par titre', 'Perte depuis le prix moyen qui déclenche la sortie d\'une ligne', '%', 5],
  early_warning: ['Pré-alerte par titre', 'Signale une ligne qui se rapproche du stop ou de l\'objectif', '%', 6],
  sell_target: ['Objectif de gain par titre', 'Gain depuis le prix moyen à partir duquel on prend ses bénéfices', '%', 7],
};
const editing = {};
const nk = key => LANG === 'en' ? key + '_en' : key; // le texte anglais est une note à part
const MANDAT_DEFAULT = () => [...document.querySelectorAll('#mandat-default p')].map(p => p.textContent).join('\n\n');
function hypText() { // texte par défaut des hypothèses, lu depuis la page affichée
  return [...document.querySelectorAll('#view .card')].map(c => '## ' + c.querySelector('h2').textContent + '\n' + [...c.querySelectorAll('.kv > div:nth-child(odd)')].map(a => a.textContent + ' : ' + a.nextElementSibling.textContent).join('\n')).join('\n\n');
}
function parseHyp(body) {
  const out = []; let cur = null;
  for (const line of body.split('\n')) { const l = line.trim(); if (!l) continue;
    if (l.startsWith('## ')) { cur = [l.slice(3), []]; out.push(cur); continue; }
    if (!cur) { cur = ['Hypothèses', []]; out.push(cur); }
    const i = l.indexOf(' : '); cur[1].push(i > 0 ? [l.slice(0, i), l.slice(i + 3)] : ['', l]); }
  return out;
}
const noteMeta = n => n?.updated_at ? `<p class="prose" style="color:var(--ink-3);font-size:12px;margin-top:4px">Modifié le ${frDateTime(n.updated_at)}${n.updated_by ? ' par ' + esc(n.updated_by.split('@')[0]) : ''}</p>` : '';
function noteEditor(key, text) {
  const hint = key === 'hypotheses' ? 'Une section commence par « ## Titre ». Une ligne par hypothèse, sous la forme « Libellé : texte ».' : 'Un paragraphe par bloc, séparés par une ligne vide. Le premier mot suivi d\'un point est mis en gras (ex. « Objectif. … »).';
  return `<p class="prose" style="color:var(--ink-3);font-size:12.5px;margin:0 0 10px">${hint}</p><textarea id="note-${key}" class="note-edit">${esc(text)}</textarea>
    <div style="display:flex;gap:8px;margin-top:12px"><button class="btn primary" data-save="${key}">Enregistrer</button><button class="btn" data-cancel="${key}">Annuler</button></div>`;
}
function noteCard(key, title, can) {
  const n = S.data.notes?.find(x => x.key === nk(key));
  const tools = can && !editing[key] ? `<button class="btn sm" data-edit="${key}">Modifier</button>` : '';
  let body;
  if (editing[key]) body = noteEditor(key, n ? n.body : '');
  else if (n) body = `<div class="prose" data-notr>${n.body.split(/\n\s*\n/).map(p => { const m = p.trim().match(/^([A-ZÀ-Ý][^\s.]{1,30}\.)\s(.*)$/s); return `<p>${m ? `<b>${esc(m[1])}</b> ${esc(m[2])}` : esc(p.trim())}</p>`; }).join('')}</div>${noteMeta(n)}`;
  else body = '<div class="prose" id="mandat-default-slot"></div>';
  return `<div class="card"><header><h2>${title}</h2>${tools}</header>${body}</div>`;
}
function bindNote(key) {
  const slot = $('#mandat-default-slot');
  if (key === 'mandat' && slot) { const hid = slot.closest('.card').nextElementSibling; hid.id = 'mandat-default'; slot.innerHTML = hid.innerHTML; }
  $$(`[data-edit="${key}"]`).forEach(b => b.onclick = () => {
    if (!S.data.notes?.find(n => n.key === nk(key))) editing['_' + key] = key === 'mandat' ? MANDAT_DEFAULT() : hypText();
    editing[key] = true; render();
    const t = $('#note-' + key); if (t && !t.value && editing['_' + key]) t.value = editing['_' + key];
  });
  $$(`[data-cancel="${key}"]`).forEach(b => b.onclick = () => { editing[key] = false; render(); });
  $$(`[data-save="${key}"]`).forEach(b => b.onclick = async () => {
    const body = $('#note-' + key).value.trim(); if (!body) return toast('Le texte est vide');
    try { b.disabled = true; await upsert('notes', { key: nk(key), body, updated_at: new Date().toISOString(), updated_by: store.user?.email || null });
      editing[key] = false; render(); toast('Texte enregistré'); }
    catch (e) { b.disabled = false; toast('Erreur : ' + e.message + (/notes/.test(e.message) ? ' (table notes à créer dans Supabase)' : '')); }
  });
}

// ---------- Connexion ----------
function loginModal() {
  const m = document.createElement('div'); m.className = 'modal';
  m.innerHTML = `<div class="box"><h2>Connexion du groupe</h2><p class="muted" style="margin:0 0 14px">Réservée aux membres. La consultation ne demande pas de compte.</p>
  <form id="lf" class="form"><label class="f full">E-mail<input name="e" type="email" required autocomplete="username"></label>
  <label class="f full">Mot de passe<input name="p" type="password" required autocomplete="current-password"></label></form>
  <div class="actions"><button class="btn" id="lx">Annuler</button><button class="btn primary" id="lo">Se connecter</button></div></div>`;
  document.body.appendChild(m);
  $('#lx', m).onclick = () => m.remove();
  const go = async () => { try { await signIn($('[name=e]', m).value.trim(), $('[name=p]', m).value); m.remove(); toast('Connecté'); } catch (e) { toast('Connexion refusée : ' + e.message); } };
  $('#lo', m).onclick = go; $('#lf', m).onsubmit = e => { e.preventDefault(); go(); };
}

// ---------- Démarrage ----------
(async function start() {
  try { const t = localStorage.getItem('arm-theme'); if (t) document.documentElement.dataset.theme = t; } catch (e) { }
  setLang(LANG); startObserver(); translatePage();
  try { await init(); } catch (e) { $('#view').innerHTML = `<div class="banner">Impossible de charger les données : ${esc(e.message)}</div>`; return; }
  compute();
  render();
  window.addEventListener('hashchange', render);
  document.addEventListener('input', e => { if (e.target.closest && e.target.closest('#view')) viewDirty = true; });
  store.onChange(what => {
    const typing = document.activeElement && ['INPUT', 'TEXTAREA', 'SELECT'].includes(document.activeElement.tagName);
    compute();
    // ne jamais effacer une saisie en cours : tant qu'un champ de la page a été modifié, seuls les bandeaux se mettent à jour
    if (typing || viewDirty || document.querySelector('.modal')) { renderNav(); return; }
    if (!document.querySelector('.modal')) render();
  });
  // photo quotidienne, comme Workbook_Open dans l'Excel
  if (store.mode === 'live' && store.member) {
    const day = new Date().getDay();
    const row = C.snapshotRow(S.data, S.mkt, S.val, S.risk);
    const done = (store.data.history || []).some(h => h.d === row.d);
    if (day > 0 && day < 6 && !done) upsert('history', row).catch(e => console.warn('Photo du jour non enregistrée', e));
  }
})();
