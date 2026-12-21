// ARM Portfolio Web : graphiques (SVG, sans dépendance). Les couleurs viennent des variables CSS, donc le thème suit tout seul.
import { fmt, pct, esc, dayMonth, frDate, monthName, tone } from './ui.js?v=31';
import { tr } from './i18n.js?v=31';

const clamp = (x, a, b) => Math.min(b, Math.max(a, x));
const T = s => esc(tr(s));
let uid = 0;
const alive = new Set();
export const mode = { still: false }; // vrai pendant un rafraîchissement des cours : pas d'animation d'entrée
export function clearCharts() { for (const c of alive) c.destroy(); alive.clear(); }
const watch = (host, draw) => { let w = 0; const ro = new ResizeObserver(() => { const n = Math.round(host.clientWidth); if (n && n !== w) { w = n; draw(); } }); ro.observe(host); const h = { destroy() { ro.disconnect(); } }; alive.add(h); return h; };

export function niceTicks(a, b, n = 5) {
  if (!(b > a)) { b = a + 1; }
  const raw = (b - a) / n, p = Math.pow(10, Math.floor(Math.log10(raw))), m = raw / p; const st = (m < 1.5 ? 1 : m < 3 ? 2 : m < 7 ? 5 : 10) * p;
  const out = []; for (let v = Math.ceil(a / st - 1e-9) * st; v <= b + st * 1e-9; v += st) out.push(Math.abs(v) < st * 1e-9 ? 0 : v); return out;
}
// étiquettes de dates : débuts de mois si la période est longue, sinon jours régulièrement espacés
function dateTicks(dates, width) {
  const n = dates.length; const max = Math.max(2, Math.floor(width / 78));
  const months = dates.map((d, i) => i > 0 && d.slice(0, 7) !== dates[i - 1].slice(0, 7) ? i : -1).filter(i => i >= 0);
  if (months.length >= 4 || (months.length >= 3 && n < 90 && width < 420)) { const st = Math.ceil(months.length / max); return months.filter((_, k) => k % st === 0).map(i => [i, monthName(dates[i]) + (dates[i].slice(5, 7) === '01' ? ' ' + dates[i].slice(0, 4) : '')]); }
  const st = Math.max(1, Math.ceil(n / max)); const out = []; for (let i = Math.floor(st / 2); i < n; i += st) out.push([i, dayMonth(dates[i])]); return out;
}

/* Courbes, barres et bougies sur un axe commun. cfg :
   dates | xlab(i) + n, series [{label, values, color, dash, width, area, sign, type:'line'|'bar'|'candle', ohlc, step, quiet}],
   fmt, yfmt, height, marks [{d,label}], refs [{v,label,color}], events [{i,side,text}], include [v], vline {i,label}, measure 'level'|'cum'|null, foot(i) */
export function lineChart(host, cfg) {
  const id = 'c' + (++uid); let hidden = new Set(cfg.series.map((s, k) => s.off ? k : -1).filter(k => k >= 0)), hover = null, sel = null, geo = null, first = true;
  host.classList.add('plot');
  host.innerHTML = `<div class="lgd" data-notr></div><div class="cv" tabindex="0" role="img"></div>`;
  const cv = host.querySelector('.cv'), lg = host.querySelector('.lgd');
  const n = () => cfg.dates ? cfg.dates.length : cfg.n;
  const lab = i => cfg.dates ? frDate(cfg.dates[i]) : cfg.xlab(i);
  const F = cfg.fmt || (v => fmt(v, 2));
  const visible = () => cfg.series.filter((s, k) => !hidden.has(k));
  const lastIdx = s => { for (let i = s.values.length - 1; i >= 0; i--) if (s.values[i] != null) return i; return -1; };

  function legend() {
    const i = hover;
    const items = cfg.series.map((s, k) => { if (s.quiet) return ''; const j = i ?? cfg.rest ?? lastIdx(s); const v = s.values[j];
      let val = v == null ? '' : F(v);
      if (s.type === 'candle') { const o = s.ohlc[j]; val = o && o.open != null ? `${T('O')} ${F(o.open)} · ${T('H')} ${F(o.high)} · ${T('B')} ${F(o.low)} · ${T('C')} ${F(o.close)}` : val; }
      return `<button type="button" data-s="${k}" class="${hidden.has(k) ? 'off' : ''}" aria-pressed="${!hidden.has(k)}"><i style="background:${s.dash ? `repeating-linear-gradient(90deg, ${s.color} 0 4px, transparent 4px 7px)` : s.color}"></i>${T(s.label)}<b class="${s.colored ? tone(v) : ''}">${val}</b></button>`; }).join('');
    lg.innerHTML = items;
  }
  lg.addEventListener('click', e => { const b = e.target.closest('button'); if (!b) return; const k = +b.dataset.s; if (hidden.has(k)) hidden.delete(k); else if (visible().filter(s => !s.quiet).length > 1) hidden.add(k); draw(); });

  function draw() {
    const W = Math.round(host.clientWidth), H = cfg.height || 300; if (!W) return;
    const vs = visible(), N = n(); if (!N) return;
    let lo = Infinity, hi = -Infinity; const see = v => { if (v != null && isFinite(v)) { if (v < lo) lo = v; if (v > hi) hi = v; } };
    vs.forEach(s => { s.values.forEach(see); if (s.type === 'candle') s.ohlc.forEach(o => { see(o.low); see(o.high); }); if (s.type === 'bar' || s.sign) see(0); });
    (cfg.include || []).forEach(see); (cfg.refs || []).filter(r => r.fit !== false).forEach(r => see(r.v));
    if (!isFinite(lo)) { lo = 0; hi = 1; } const pad = (hi - lo || Math.abs(hi) || 1) * .06; lo -= pad; hi += pad;
    const yf = cfg.yfmt || F; const ticks = niceTicks(lo, hi, clamp(Math.round(H / 60), 3, 7));
    const tags = vs.filter(s => !s.quiet && !s.notag).map(s => { const j = lastIdx(s); return j < 0 ? null : { v: s.values[j], txt: (cfg.tagfmt || yf)(s.values[j]), color: s.color, ink: s.ink || 'var(--on-c)' }; }).filter(Boolean);
    const rm = Math.max(...[...ticks.map(yf), ...tags.map(t => t.txt)].map(t => String(t).length)) * 6.3 + 16;
    const top = cfg.marks ? 24 : 10, bot = 24, x0 = 2, x1 = W - rm, y0 = H - bot;
    const bars = vs.some(s => s.type === 'bar' || s.type === 'candle'); const stp = bars ? (x1 - x0) / N : (x1 - x0) / Math.max(1, N - 1);
    const X = i => bars ? x0 + stp * (i + .5) : x0 + stp * i, Y = v => top + (hi - v) / (hi - lo) * (y0 - top);
    geo = { X, Y, x0, x1, y0, top, stp, bars, N, W, H };
    const p = [];
    p.push(`<defs><clipPath id="${id}r"><rect class="${first && !cfg.still && !mode.still ? 'reveal' : ''}" x="0" y="0" width="${x1 + 3}" height="${H}"/></clipPath>`);
    if (vs.some(s => s.sign)) p.push(`<clipPath id="${id}u"><rect x="0" y="0" width="${W}" height="${clamp(Y(0), 0, H)}"/></clipPath><clipPath id="${id}d"><rect x="0" y="${clamp(Y(0), 0, H)}" width="${W}" height="${H}"/></clipPath>`);
    p.push(`<linearGradient id="${id}g" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${vs[0]?.color}" stop-opacity=".22"/><stop offset="1" stop-color="${vs[0]?.color}" stop-opacity="0"/></linearGradient></defs>`);
    for (const t of ticks) p.push(`<line class="gr${t === 0 && lo < 0 ? ' z' : ''}" x1="${x0}" x2="${x1}" y1="${Y(t)}" y2="${Y(t)}"/>`);
    const xt = cfg.dates ? dateTicks(cfg.dates, x1 - x0) : (cfg.xticks || []);
    for (const [i, l] of xt) { const x = X(i); p.push(`<text class="ax" x="${clamp(x, 16, x1 - 16)}" y="${H - 7}" text-anchor="middle">${esc(l)}</text>`); }
    if (cfg.marks) { let right = -99; for (const m of cfg.marks) { const i = cfg.dates.findIndex(d => d >= m.d); if (i < 0 || (i === 0 && cfg.dates[0] > m.d && cfg.zoomed)) continue; const x = X(i), w = m.label.length * 6.4 + 10; p.push(`<line class="mk" x1="${x}" x2="${x}" y1="${top - 12}" y2="${y0}"/>`); if (x + 5 > right && x + w < x1 + rm) { p.push(`<text class="mkt" x="${x + 5}" y="${top - 6}">${esc(m.label)}</text>`); right = x + w; } } }
    if (cfg.vline) { const x = X(cfg.vline.i); p.push(`<line class="mk strong" x1="${x}" x2="${x}" y1="${top}" y2="${y0}"/><text class="mkt" x="${x + 5}" y="${top + 10}">${T(cfg.vline.label)}</text>`); }
    p.push(`<g clip-path="url(#${id}r)">`);
    for (const s of vs) {
      if (s.type === 'bar') { const w = Math.max(1, stp * .72); s.values.forEach((v, i) => { if (v == null) return; const a = Y(Math.max(0, v)), b = Y(Math.min(0, v)); p.push(`<rect x="${X(i) - w / 2}" y="${a}" width="${w}" height="${Math.max(1, b - a)}" rx="${Math.min(2, w / 4)}" fill="${s.colors ? s.colors[i] : s.color}"/>`); }); continue; }
      if (s.type === 'candle') { const w = Math.max(1.5, stp * .66); s.ohlc.forEach((o, i) => { if (o.open == null) return; const up = o.close >= o.open, c = up ? 'var(--pos)' : 'var(--neg)'; const a = Y(Math.max(o.open, o.close)), b = Y(Math.min(o.open, o.close)); p.push(`<line x1="${X(i)}" x2="${X(i)}" y1="${Y(o.high)}" y2="${Y(o.low)}" stroke="${c}"/><rect x="${X(i) - w / 2}" y="${a}" width="${w}" height="${Math.max(1, b - a)}" fill="${c}"/>`); }); continue; }
      let d = '', pen = false, li = 0, fi = -1, py = 0;
      s.values.forEach((v, i) => { if (v == null) { pen = false; return; } const x = X(i).toFixed(1), y = Y(v).toFixed(1); d += pen ? (s.step ? `H${x}V${y}` : `L${x} ${y}`) : `M${x} ${y}`; pen = true; if (fi < 0) fi = i; li = i; py = y; });
      if (!d) continue;
      if (s.area) p.push(`<path d="${d}L${X(li)} ${s.zero ? Y(0) : y0}L${X(fi)} ${s.zero ? Y(0) : y0}Z" fill="${s.zero ? s.color : `url(#${id}g)`}" ${s.zero ? 'opacity=".14"' : ''}/>`);
      if (s.sign) { const z = Y(0); p.push(`<path d="${d}L${X(li)} ${z}L${X(fi)} ${z}Z" clip-path="url(#${id}u)" fill="var(--pos)" opacity=".13"/><path d="${d}L${X(li)} ${z}L${X(fi)} ${z}Z" clip-path="url(#${id}d)" fill="var(--neg)" opacity=".13"/>`); }
      p.push(`<path class="ln" d="${d}" stroke="${s.color}" stroke-width="${s.width || 1.8}" ${s.dash ? `stroke-dasharray="${s.dash}"` : ''}/>`);
      if (s.dot) p.push(`<circle cx="${X(li)}" cy="${py}" r="5" fill="${s.color}" stroke="var(--panel)" stroke-width="2"/>`);
    }
    p.push('</g>');
    for (const r of cfg.refs || []) { if (r.v < lo || r.v > hi) continue; const y = Y(r.v); const txt = T(r.label); p.push(`<line x1="${x0}" x2="${x1}" y1="${y}" y2="${y}" stroke="${r.color}" stroke-dasharray="5 4" stroke-width="1.3"/><text class="rf" x="${x0 + 6}" y="${y - 5}" fill="${r.color}" style="fill:${r.color}">${txt}</text>`); }
    for (const e of cfg.events || []) { const s = cfg.series[0], v = s.type === 'candle' ? (e.side === 'buy' ? s.ohlc[e.i].low ?? s.values[e.i] : s.ohlc[e.i].high ?? s.values[e.i]) : s.values[e.i]; if (v == null) continue; const x = X(e.i), y = Y(v) + (e.side === 'buy' ? 9 : -9), k = e.side === 'buy' ? 1 : -1;
      p.push(`<path class="ev ${e.side}" d="M${x} ${y}l5.5 ${9 * k}h-11z"><title>${esc(e.text)}</title></path>`); }
    for (const t of ticks) if (!tags.some(g => Math.abs(Y(g.v) - Y(t)) < 13)) p.push(`<text class="ax" x="${x1 + 8}" y="${Y(t) + 4}">${esc(yf(t))}</text>`);
    tags.sort((a, b) => b.v - a.v); let last = -99; const tagY = tags.map(t => { let y = Math.max(Y(t.v), last + 18); last = y; return y; }); const over = last - (y0 - 2); if (over > 0) for (let k = tagY.length - 1, lim = y0 - 2; k >= 0; k--) { tagY[k] = Math.min(tagY[k], lim); lim = tagY[k] - 18; }
    tags.forEach((t, k) => p.push(`<rect x="${x1 + 3}" y="${tagY[k] - 8.5}" width="${rm - 4}" height="17" rx="3" fill="${t.color}"/><text class="tag" x="${x1 + 8}" y="${tagY[k] + 4}" style="fill:${t.ink}">${esc(t.txt)}</text>`));
    p.push(`<g class="ov"></g>`);
    cv.innerHTML = `<svg width="${W}" height="${H}" viewBox="0 0 ${W} ${H}" data-notr aria-hidden="true">${p.join('')}</svg>`;
    cv.setAttribute('aria-label', aria()); first = false; legend(); over_();
  }
  function aria() { const s = visible()[0]; if (!s) return ''; const j = lastIdx(s); return `${tr(cfg.title || s.label)} : ${s.values[j] == null ? '' : F(s.values[j])}, ${lab(j)}`; }
  function over_() {
    const g = cv.querySelector('.ov'); if (!g || !geo) return; const q = []; const { X, Y, top, y0, x1, stp, bars } = geo;
    if (sel && sel.a !== sel.b) { const a = Math.min(sel.a, sel.b), b = Math.max(sel.a, sel.b); q.push(`<rect class="slc" x="${X(a)}" y="${top}" width="${X(b) - X(a)}" height="${y0 - top}"/>`);
      const lines = visible().filter(s => !s.quiet && s.type !== 'bar' && s.values[a] != null && s.values[b] != null).map(s => { const u = s.values[a], v = s.values[b]; const r = cfg.measure === 'cum' ? (1 + v) / (1 + u) - 1 : v / u - 1; return [tr(s.label), pct(r, 2, true), r, s.color]; }); const span = `${lab(a)} → ${lab(b)}`;
      const w = Math.max(span.length + 2, ...lines.map(l => l[0].length + l[1].length)) * 6.6 + 40, h = lines.length * 17 + 32; const bx = clamp((X(a) + X(b)) / 2 - w / 2, 2, x1 - w), by = top + 8;
      q.push(`<g class="mbox"><rect x="${bx}" y="${by}" width="${w}" height="${h}" rx="6"/><text class="sp" x="${bx + 10}" y="${by + 19}">${esc(span)}</text>${lines.map((l, k) => `<circle cx="${bx + 13}" cy="${by + 35 + k * 17}" r="3.5" fill="${l[3]}"/><text x="${bx + 23}" y="${by + 39 + k * 17}">${esc(l[0])}</text><text class="${tone(l[2])}" x="${bx + w - 10}" y="${by + 39 + k * 17}" text-anchor="end">${esc(l[1])}</text>`).join('')}</g>`); }
    if (hover != null && hover < geo.N) { const x = X(hover); q.push(bars ? `<rect class="hvb" x="${x - stp / 2}" y="${top}" width="${stp}" height="${y0 - top}"/>` : `<line class="cr" x1="${x}" x2="${x}" y1="${top}" y2="${y0}"/>`);
      for (const s of visible()) if (s.type !== 'bar' && s.type !== 'candle' && s.values[hover] != null) q.push(`<circle class="pt" cx="${x}" cy="${Y(s.values[hover])}" r="4" fill="${s.color}"/>`);
      const l = lab(hover), w = l.length * 6.2 + 12, tx = clamp(x - w / 2, 0, geo.W - w); q.push(`<rect class="dt" x="${tx}" y="${y0 + 3}" width="${w}" height="18" rx="3"/><text class="dtt" x="${tx + w / 2}" y="${y0 + 16}" text-anchor="middle">${esc(l)}</text>`);
      const ev = (cfg.events || []).filter(e => e.i === hover).slice(0, 4); if (ev.length) { const tw = Math.max(...ev.map(e => e.text.length)) * 6.5 + 20, th = ev.length * 16 + 10, ex = clamp(x - tw / 2, 0, x1 - tw), ey = y0 - th - 8; q.push(`<g class="mbox"><rect x="${ex}" y="${ey}" width="${tw}" height="${th}" rx="6"/>${ev.map((e, k) => `<text class="${e.side === 'buy' ? 'pos' : 'neg'}" x="${ex + 10}" y="${ey + 17 + k * 16}">${esc(e.text)}</text>`).join('')}</g>`); } }
    g.innerHTML = q.join('');
  }
  const at = e => { const r = cv.getBoundingClientRect(); const x = e.clientX - r.left; return clamp(Math.round(geo.bars ? (x - geo.x0) / geo.stp - .5 : (x - geo.x0) / geo.stp), 0, geo.N - 1); };
  const setHover = i => { if (i === hover) return; hover = i; legend(); over_(); cfg.onHover?.(i); };
  let down = false;
  cv.addEventListener('pointermove', e => { if (!geo) return; const i = at(e); if (down) { sel.b = i; legend(); } setHover(i); if (down) over_(); });
  cv.addEventListener('pointerleave', () => { down = false; setHover(null); });
  cv.addEventListener('pointerdown', e => { if (!cfg.measure || e.pointerType === 'touch' || !geo) return; down = true; const i = at(e); sel = { a: i, b: i }; over_(); });
  cv.addEventListener('pointerup', () => { down = false; if (sel && sel.a === sel.b) { sel = null; } over_(); legend(); });
  cv.addEventListener('blur', () => setTimeout(() => { if (hover != null && document.activeElement !== cv && !cv.matches(':hover')) setHover(null); }, 250)); // différé : un clic sur la légende doit d'abord aboutir
  cv.addEventListener('keydown', e => { const st = e.shiftKey ? 5 : 1; if (e.key === 'ArrowRight') setHover(clamp((hover ?? -1) + st, 0, n() - 1)); else if (e.key === 'ArrowLeft') setHover(clamp((hover ?? n()) - st, 0, n() - 1)); else if (e.key === 'Escape' && (sel || hover != null)) { sel = null; setHover(null); over_(); } else return; e.preventDefault(); e.stopPropagation(); });
  const w = watch(host, draw); draw();
  return { ...w, update(patch) { Object.assign(cfg, patch); hidden = new Set([...hidden].filter(k => k < cfg.series.length)); sel = null; hover = null; draw(); } };
}

/* Histogramme des P&L simulés : la queue au-delà de la VaR en rouge, la moyenne de la queue marquée, une loi normale en repère */
export function histogram(host, cfg) {
  host.classList.add('plot'); let st = cfg;
  function draw() {
    const W = Math.round(host.clientWidth), H = st.height || 280; if (!W) return; const v = st.values; const s = [...v].sort((a, b) => a - b); const N = s.length; if (!N) return;
    const lo = s[Math.floor(N * .0005)], hi = s[Math.ceil(N * .9995) - 1]; const nb = Math.min(60, Math.max(18, Math.round(Math.sqrt(N) * .7))), w = (hi - lo) / nb;
    const bins = new Array(nb).fill(0); for (const x of s) { const k = Math.floor((x - lo) / w); bins[clamp(k, 0, nb - 1)]++; }
    const m = s.reduce((a, b) => a + b, 0) / N, sd = Math.sqrt(s.reduce((a, b) => a + (b - m) ** 2, 0) / N); const gauss = x => N * w * Math.exp(-.5 * ((x - m) / sd) ** 2) / (sd * Math.sqrt(2 * Math.PI));
    const mx = Math.max(...bins, gauss(m)) * 1.08; const top = 30, y0 = H - 24, x0 = 2, x1 = W - 2; const X = x => x0 + (x - lo) / (hi - lo) * (x1 - x0), Y = y => y0 - y / mx * (y0 - top);
    const p = []; const bw = (x1 - x0) / nb;
    bins.forEach((b, k) => { const a = lo + k * w, c = -st.var; const part = clamp((c - a) / w, 0, 1); const y = Y(b), h = y0 - y; if (!b) return;
      if (part > 0) p.push(`<rect x="${X(a) + .5}" y="${y}" width="${Math.max(0, bw * part - (part === 1 ? 1 : 0))}" height="${h}" fill="var(--neg)"/>`); if (part < 1) p.push(`<rect x="${X(a) + bw * part + .5}" y="${y}" width="${Math.max(0, bw * (1 - part) - 1)}" height="${h}" fill="var(--c1)" opacity=".55"/>`); });
    let d = ''; for (let k = 0; k <= 80; k++) { const x = lo + (hi - lo) * k / 80; d += (k ? 'L' : 'M') + X(x).toFixed(1) + ' ' + Y(gauss(x)).toFixed(1); } p.push(`<path class="ln" d="${d}" stroke="var(--ink)" stroke-width="1.3" stroke-dasharray="4 3"/>`);
    for (const t of niceTicks(lo, hi, clamp(Math.round(W / 90), 3, 8))) p.push(`<text class="ax" x="${clamp(X(t), 18, W - 18)}" y="${H - 7}" text-anchor="middle">${esc(fmt(t / 1000))} k€</text>`);
    p.push(`<line class="bl" x1="${x0}" x2="${x1}" y1="${y0}" y2="${y0}"/>`);
    const flag = (x, txt, color, y) => { const px = X(x), tw = txt.length * 6.3 + 12; const right = px + tw + 4 < W; p.push(`<line x1="${px}" x2="${px}" y1="${y}" y2="${y0}" stroke="${color}" stroke-width="1.6"/><rect x="${right ? px : px - tw}" y="${y - 1}" width="${tw}" height="18" rx="3" fill="${color}"/><text class="tag" x="${(right ? px : px - tw) + 6}" y="${y + 12}" style="fill:var(--panel)">${esc(txt)}</text>`); };
    if (-st.var >= lo) flag(-st.var, `${tr('VaR')} ${fmt(-st.var / 1000, 1)} k€`, 'var(--neg)', 30); if (-st.es >= lo) flag(-st.es, `${tr('ES')} ${fmt(-st.es / 1000, 1)} k€`, 'var(--ink)', 6);
    host.innerHTML = `<svg width="${W}" height="${H}" viewBox="0 0 ${W} ${H}" role="img" aria-label="${T('Distribution des gains et pertes à un jour')}" data-notr>${p.join('')}</svg>`;
  }
  const w = watch(host, draw); draw(); return { ...w, update(patch) { st = { ...st, ...patch }; draw(); } };
}

/* Nuage de points : volatilité en abscisse, rendement en ordonnée, taille = poids */
export function scatter(host, cfg) {
  host.classList.add('plot');
  const draw = () => {
    const W = Math.round(host.clientWidth), H = cfg.height || 300; if (!W) return; const P = cfg.points; const xs = P.map(p => p.x), ys = P.map(p => p.y);
    const xhi = Math.max(...xs) * 1.12, ya = Math.min(0, ...ys), yb = Math.max(0, ...ys), pad = (yb - ya) * .12; const ylo = ya - pad, yhi = yb + pad;
    const l = 52, r = W - 10, top = 10, b = H - 36; const X = v => l + 22 + v / xhi * (r - l - 22), Y = v => top + (yhi - v) / (yhi - ylo) * (b - top); const q = [];
    for (const t of niceTicks(ylo, yhi, 5)) q.push(`<line class="gr${t === 0 ? ' z' : ''}" x1="${l}" x2="${r}" y1="${Y(t)}" y2="${Y(t)}"/><text class="ax" x="${l - 8}" y="${Y(t) + 4}" text-anchor="end">${esc(cfg.yfmt(t))}</text>`);
    for (const t of niceTicks(0, xhi, clamp(Math.round(W / 110), 3, 7))) q.push(`<text class="ax" x="${X(t)}" y="${b + 16}" text-anchor="middle">${esc(cfg.xfmt(t))}</text>`);
    q.push(`<text class="ax" x="${(l + r) / 2}" y="${H - 4}" text-anchor="middle">${T(cfg.xlabel)}</text>`);
    const mw = Math.max(...P.map(p => p.r || 0)) || 1; const placed = [];
    [...P].sort((a, c) => (c.r || 0) - (a.r || 0)).forEach(p => { const R = p.r ? 5 + Math.sqrt(p.r / mw) * 15 : 5; const x = X(p.x), y = Y(p.y); const box = (cx, cy) => ({ a: cx, b: cx + p.label.length * 7 + 4, c: cy - 10, d: cy + 3 }); const free = o => o.b < W && o.c > 0 && !placed.some(z => o.a < z.b && o.b > z.a && o.c < z.d && o.d > z.c);
      const opts = [[x + R + 4, y + 4], [x - R - 6 - p.label.length * 7, y + 4], [x - p.label.length * 3.5, y - R - 5], [x - p.label.length * 3.5, y + R + 13]]; const o = opts.find(([a, c]) => free(box(a, c))) || opts[0]; placed.push(box(...o));
      q.push(`<a href="${esc(p.href || '#')}"><circle class="bub" cx="${x}" cy="${y}" r="${R}" style="--c:${p.color}"><title>${esc(p.tip)}</title></circle><text class="pl" x="${o[0]}" y="${o[1]}">${esc(p.label)}</text></a>`); });
    host.innerHTML = `<svg width="${W}" height="${H}" viewBox="0 0 ${W} ${H}" role="img" aria-label="${T(cfg.title)}" data-notr>${q.join('')}</svg>`;
  };
  const w = watch(host, draw); draw(); return w;
}

/* Carte du portefeuille : surface = valeur, couleur = performance. Les tuiles se déplacent en douceur quand les données changent. */
function squarify(items, x, y, w, h, out = []) {
  const tot = items.reduce((t, i) => t + i.v, 0); if (!items.length || !(tot > 0) || w <= 0 || h <= 0) return out; const k = w * h / tot; const side = Math.min(w, h);
  let row = [], best = Infinity, sum = 0, n = 0;
  for (; n < items.length; n++) { const s2 = sum + items[n].v * k; const r2 = [...row, items[n].v * k]; const worst = Math.max(...r2.map(a => Math.max(side * side * a / (s2 * s2), s2 * s2 / (side * side * a)))); if (worst > best) break; best = worst; row = r2; sum = s2; }
  const th = sum / side; let o = 0; row.forEach((a, j) => { const len = a / th; out.push(w >= h ? { ...items[j], x, y: y + o, w: th, h: len } : { ...items[j], x: x + o, y, w: len, h: th }); o += len; });
  return w >= h ? squarify(items.slice(n), x + th, y, w - th, h, out) : squarify(items.slice(n), x, y + th, w, h - th, out);
}
export function treemap(host, cfg) {
  host.classList.add('tmap'); host.style.height = (cfg.height || 340) + 'px'; let st = cfg; const tiles = new Map();
  function draw() {
    const W = host.clientWidth, H = st.height || 340; if (!W) return; const seen = new Set(); const items = st.items.filter(i => i.v > 0).sort((a, b) => b.v - a.v);
    for (const t of squarify(items, 0, 0, W, H)) { seen.add(t.id); let el = tiles.get(t.id); const fresh = !el;
      if (fresh) { el = document.createElement(t.href ? 'a' : 'div'); if (t.href) el.href = t.href; el.className = 'tile'; el.setAttribute('data-notr', ''); tiles.set(t.id, el); host.appendChild(el); }
      const k = t.c == null ? 0 : clamp(Math.abs(t.c) / (st.cap || .2), .12, 1); const strong = k > .84;
      el.style.cssText = `left:${t.x}px;top:${t.y}px;width:${t.w}px;height:${t.h}px;--k:${Math.round(k * 82)}%;--h:${t.c == null ? 'var(--ink-3)' : t.c >= 0 ? 'var(--up)' : 'var(--down)'}`;
      el.classList.toggle('st', strong); el.classList.toggle('sm', t.w < 92 || t.h < 74); el.classList.toggle('xs', t.w < 46 || t.h < 42); el.title = t.tip || '';
      el.innerHTML = `<span><b>${esc(t.label)}</b>${t.name ? `<small>${esc(t.name)}</small>` : ''}</span><span class="num">${esc(t.txt)}</span>`; }
    for (const [id, el] of tiles) if (!seen.has(id)) { tiles.delete(id); el.classList.add('gone'); setTimeout(() => el.remove(), 350); }
  }
  const w = watch(host, draw); draw(); return { ...w, update(patch) { st = { ...st, ...patch }; draw(); } };
}

/* Mini courbe pour les cartes et les tableaux */
export function spark(values, { w = 96, h = 26, color, area = true, base = false } = {}) {
  const v = values.filter(x => x != null && isFinite(x)); if (v.length < 2) return ''; const lo = Math.min(...v), hi = Math.max(...v), r = hi - lo || 1; const c = color || (v[v.length - 1] >= v[0] ? 'var(--pos)' : 'var(--neg)');
  const X = i => (i / (v.length - 1) * (w - 4) + 1).toFixed(1), Y = x => (h - 3 - (x - lo) / r * (h - 6)).toFixed(1); const d = v.map((x, i) => (i ? 'L' : 'M') + X(i) + ' ' + Y(x)).join('');
  return `<svg class="spark" viewBox="0 0 ${w} ${h}" ${base ? 'preserveAspectRatio="none"' : `width="${w}" height="${h}"`} aria-hidden="true">${area ? `<path d="${d}L${X(v.length - 1)} ${h}L1 ${h}Z" fill="${c}" opacity=".12"/>` : ''}<path d="${d}" fill="none" stroke="${c}" stroke-width="1.5" stroke-linejoin="round" ${base ? 'vector-effect="non-scaling-stroke"' : ''}/>${base ? '' : `<circle cx="${X(v.length - 1)}" cy="${Y(v[v.length - 1])}" r="2" fill="${c}"/>`}</svg>`;
}
export function sparkBars(values, { w = 96, h = 26 } = {}) {
  const m = Math.max(...values.map(Math.abs)) || 1, bw = w / values.length; return `<svg class="spark" viewBox="0 0 ${w} ${h}" preserveAspectRatio="none" aria-hidden="true">${values.map((v, i) => { const a = Math.max(1, Math.abs(v) / m * (h / 2 - 1)); return `<rect x="${(i * bw + bw * .15).toFixed(1)}" y="${(v >= 0 ? h / 2 - a : h / 2).toFixed(1)}" width="${(bw * .7).toFixed(1)}" height="${a.toFixed(1)}" fill="${v >= 0 ? 'var(--pos)' : 'var(--neg)'}"/>`; }).join('')}</svg>`;
}

/* Barres horizontales, autour de zéro si des valeurs sont négatives ; en cascade si chaque ligne donne [début, fin] */
export function hbars(rows, { f, cls = '', refs = [] } = {}) {
  const a = rows.map(r => r.range || [0, r.v]).flat().concat(refs.map(r => r.v)); const lo = Math.min(0, ...a), hi = Math.max(0, ...a), sp = hi - lo || 1; const P = v => (v - lo) / sp * 100;
  return `<div class="hb ${cls}">${rows.map(r => { const [x, y] = r.range || [0, r.v]; const l = P(Math.min(x, y)), w = Math.max(.4, P(Math.max(x, y)) - l); const t = r.text ?? f(r.v);
    return `<div class="hl ${r.total ? 'tot' : ''}">${r.href ? `<a href="${esc(r.href)}">${r.label}</a>` : `<span>${r.label}</span>`}<div class="tr">${lo < 0 ? `<u style="left:${P(0)}%"></u>` : ''}${refs.map(q => `<u class="rf" style="left:${P(q.v)}%;--c:${q.color}"></u>`).join('')}<i style="left:${l}%;width:${w}%;background:${r.color || (r.v >= 0 ? 'var(--pos)' : 'var(--neg)')};transform-origin:${r.v >= 0 ? 'left' : 'right'}"></i></div><b class="num ${r.tone === false ? '' : tone(r.v)}">${t}</b></div>`; }).join('')}</div>`;
}

/* Calendrier des rendements : une colonne par semaine, une ligne par jour de bourse */
export function calendar(days, { cap = .03, f }) {
  const wk = d => { const t = new Date(d + 'T12:00:00Z'); return Math.floor((t.getTime() / 864e5 + 3) / 7); }; const w0 = wk(days[0].d); const cols = wk(days[days.length - 1].d) - w0 + 1; const cells = []; let pm = '';
  const heads = []; days.forEach(x => { const dow = (new Date(x.d + 'T12:00:00Z').getUTCDay() + 6) % 7; if (dow > 4) return; const c = wk(x.d) - w0; const m = x.d.slice(0, 7); if (m !== pm) { if (!heads.length || c - heads[heads.length - 1][0] > 1) heads.push([c, monthName(x.d)]); pm = m; }
    const k = clamp(Math.abs(x.r) / cap, .08, 1); cells.push(`<div class="dcell${k > .84 ? ' st' : ''}" style="grid-area:${dow + 2}/${c + 2};--k:${Math.round(k * 82)}%;--h:${x.r >= 0 ? 'var(--up)' : 'var(--down)'}" title="${esc(x.tip)}"><small>${+x.d.slice(8)}</small><b>${esc(f(x.r))}</b></div>`); });
  return `<div class="cal" style="--n:${cols}">${heads.map(([c, l]) => `<span class="mh" style="grid-area:1/${c + 2}">${esc(l)}</span>`).join('')}${['Lun', 'Mar', 'Mer', 'Jeu', 'Ven'].map((l, i) => `<span class="dh" style="grid-area:${i + 2}/1">${l}</span>`).join('')}${cells.join('')}</div>`;
}

/* Échelle du budget de risque : plancher, alerte, valeur, plus haut sur un même axe */
export function ladder(m, total, f) {
  const lo = m.floor - (m.hwm - m.floor) * .12, hi = m.hwm + (m.hwm - m.floor) * .06; const P = v => clamp((v - lo) / (hi - lo) * 100, 0, 100);
  return `<div class="ladder"><div class="lt"><i class="z bad" style="left:0;width:${P(m.floor)}%"></i><i class="z warn" style="left:${P(m.floor)}%;width:${P(m.alertLevel) - P(m.floor)}%"></i><i class="z ok" style="left:${P(m.alertLevel)}%;right:0"></i><em style="left:${P(total)}%"><b>${f(total)}</b></em></div>
    <div class="lb"><span style="left:${P(m.floor)}%"><u>Plancher</u>${f(m.floor)}</span><span style="left:${P(m.alertLevel)}%"><u>Alerte</u>${f(m.alertLevel)}</span><span class="end" style="left:${P(m.hwm)}%"><u>Plus haut</u>${f(m.hwm)}</span></div></div>`;
}
/* Position d'un cours entre son stop et son objectif */
export function track(stop, avg, last, target, labels) {
  const lo = Math.min(stop, last) , hi = Math.max(target, last), P = v => ((v - lo) / (hi - lo) * 100).toFixed(1); return `<div class="track" title="${esc(labels)}"><i style="left:${P(Math.min(avg, last))}%;width:${Math.abs(P(last) - P(avg))}%;background:${last >= avg ? 'var(--pos)' : 'var(--neg)'}"></i><u style="left:${P(avg)}%"></u><em style="left:${P(last)}%"></em></div>`;
}
