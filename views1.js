// ARM Portfolio Web : tableau de bord, rejouer, positions, fiche titre
import * as C from './calc.js?v=31';
import { LANG, tr } from './i18n.js?v=31';
import { store } from './data.js?v=31';
import { $, $$, S, esc, fmt, eur, keur, pct, sgnEur, tone, stl, frDate, longDate, dayMonth, tkCell, kv, kpi, card, seg, bindSeg, replay, phases, phaseAt, PHASES, marks, SLEEVES, sleeveOf } from './ui.js?v=31';
import { lineChart, treemap, spark, sparkBars, hbars, ladder, track } from './charts.js?v=31';
import { header, params, rerender } from './app.js?v=31';
import { closeModal } from './views3.js?v=31';

const optName = o => `${o.opt_type === 'call' ? 'Call' : 'Put'} ${fmt(+o.strike, Number.isInteger(+o.strike) ? 0 : 2)}`;
export const slColor = { ENERGIE: 'var(--s1)', RISQUEE: 'var(--s2)', SEMI: 'var(--s3)', PARAPETROLIER: 'var(--s4)', MONETAIRE: 'var(--s5)', CASH: 'var(--s6)', INDICE: 'var(--s7)', DEFENSIF: 'var(--s7)', AUTRE: 'var(--s7)', OPTIONS: 'var(--s7)' };

// attribution du résultat depuis l'origine : réalisé + latent, par poche
export function attribution() {
  const { data, val } = S; const g = new Map(); const add = (k, v) => g.set(k, (g.get(k) || 0) + v);
  const unreal = new Map([...val.stocks, ...val.options, ...val.futures].map(x => [x.id, x.pnl]));
  for (const p of data.positions) {
    const v = (+p.realised || 0) + (p.status === 'open' ? (unreal.get(p.id) || 0) : 0);
    if (p.kind === 'option') add('Options', v); else if (p.kind === 'future') add('Futures', v);
    else { const s = sleeveOf(p.ticker); add(s === 'AUTRE' ? 'Défensif' : SLEEVES[s], v); }
  }
  const total = val.total - val.set.initial_capital; const gap = total - [...g.values()].reduce((t, v) => t + v, 0);
  if (Math.abs(gap) > 1) add('Écart (frais, arrondis)', gap);
  return { rows: [...g.entries()].sort((a, b) => b[1] - a[1]), total };
}

// ---------- Graphique principal : performance, valeur ou repli, sur tout le projet ou une phase ----------
export function mainChart(host, metric, range, height = 330) {
  const H = S.hist; const P = phases(); const ph = P.find(p => p.k === range); const a = ph ? ph.a : 0, b = ph ? ph.b : H.length - 1; const h = H.slice(a, b + 1), dates = h.map(x => x.d);
  const base = { dates, height, title: 'Performance comparée' };
  if (metric === 'perf') return lineChart(host, { ...base, marks: marks(), zoomed: !!ph, measure: 'cum', fmt: v => pct(v, 2, true), yfmt: v => pct(v, 0, true), tagfmt: v => pct(v, 1, true), refs: [],
    series: [{ label: 'Portefeuille', values: h.map(x => x.total / (range > 0 && ph ? h[0].total : S.val.set.initial_capital) - 1), color: 'var(--c1)', ink: 'var(--on-gold)', width: 2.4, area: false },
      { label: 'EURO STOXX 50', values: h.map(x => x.sx5e ? x.sx5e / h[0].sx5e - 1 : null), color: 'var(--c2)', width: 1.6 },
      { label: 'STOXX Europe 600', values: h.map(x => x.sxxp ? x.sxxp / h[0].sxxp - 1 : null), color: 'var(--c3)', width: 1.6 }] });
  if (metric === 'val') return lineChart(host, { ...base, title: 'Valeur du portefeuille', marks: marks(), zoomed: !!ph, measure: 'level', fmt: v => eur(v), yfmt: v => fmt(v / 1000) + ' k€',
    refs: [{ v: S.val.set.initial_capital, label: 'Capital initial', color: 'var(--ink-3)' }],
    series: [{ label: 'Valeur du portefeuille', values: h.map(x => x.total), color: 'var(--c1)', ink: 'var(--on-gold)', width: 2.4, area: true }] });
  const dd = k => { let pk = 0; return H.map(x => { pk = Math.max(pk, x[k]); return x[k] / pk - 1; }).slice(a, b + 1); }; const st = S.val.set;
  return lineChart(host, { ...base, title: 'Repli depuis le plus haut', fmt: v => pct(v, 2), yfmt: v => pct(v, 0), tagfmt: v => pct(v, 1), marks: marks(), zoomed: !!ph,
    refs: [{ v: st.trailing_alert - 1, label: "Seuil d'alerte", color: 'var(--warn)' }, { v: st.trailing_floor - 1, label: 'Plancher : fermer tout le levier', color: 'var(--neg)', fit: !ph }],
    series: [{ label: 'Portefeuille', values: dd('total'), color: 'var(--neg)', width: 2, area: true, zero: true, ink: 'var(--panel)' }, { label: 'EURO STOXX 50', values: dd('sx5e'), color: 'var(--c2)', width: 1.4 }] });
}

// une vente partielle coupe une ligne d'options en deux : on les réunit pour l'affichage
const groupOptions = val => { const m = new Map(); for (const o of val.options) { const key = [o.ticker, o.opt_type, o.strike, o.maturity, o.side].join('|'); const g = m.get(key) || { ...o, key, mv: 0, pnl: 0, paid: 0 }; g.mv += o.mv; g.pnl += o.pnl; g.paid += o.qty * o.mult * o.entry_price; m.set(key, g); } return [...m.values()]; };
export function mapItems(val, mkt, by) {
  const groups = C.groupStocks(val); const items = groups.map(g => { const ser = mkt.series.get(g.ticker) || []; const m1 = ser.length > 22 ? g.last / ser[ser.length - 22].close - 1 : null;
    const c = by === 'day' ? g.dayChg : by === 'month' ? m1 : g.ret; return { id: g.ticker, label: g.ticker, name: g.name, v: g.mv, c, txt: pct(c, 1, true), href: '#/titre?tk=' + encodeURIComponent(g.ticker), tip: `${g.name} : ${eur(g.mv)}, ${pct(c, 2, true)}` }; });
  for (const o of groupOptions(val)) if (o.mv > 0) { const r = o.pnl / o.paid; items.push({ id: 'o' + o.key, label: `${o.ticker} ${optName(o)}`, name: '', v: o.mv, c: by === 'since' ? Math.max(-1, r) : null, txt: by === 'since' ? pct(r, 0, true) : keur(o.mv), tip: `${o.name} ${optName(o)} : ${eur(o.mv)}` }); }
  if (val.cash > 0) items.push({ id: 'cash', label: tr('Trésorerie'), name: '', v: val.cash, c: null, txt: keur(val.cash), tip: `${tr('Trésorerie')} : ${eur(val.cash)}` });
  return items;
}
const CAP = { since: .25, day: .04, month: .2 };

// ================= Tableau de bord =================
const D = { metric: 'perf', range: -1, by: 'since' };
export function viewDashboard(el) {
  const { val, risk, mand, mkt, hist } = S; const groups = C.groupStocks(val); const capPct = mand.exposureRatio / mand.cap; const P = phases();
  const rets = hist.slice(-21).map((h, i, a) => i ? h.total / a[i - 1].total - 1 : null).slice(1); const crash = C.stress(S.data, mkt, val, risk, mand)[0];
  const comp = new Map(); for (const s of val.stocks) { const k = sleeveOf(s.ticker); comp.set(k, (comp.get(k) || 0) + s.mv); } if (Math.abs(val.optMV) > 1) comp.set('OPTIONS', val.optMV); comp.set('CASH', val.cash + val.futPnL);
  const NAMES = { ...SLEEVES, OPTIONS: 'Options', CASH: 'Trésorerie' }; const parts = [...comp.entries()].filter(([, v]) => v > 0).sort((a, b) => b[1] - a[1]);
  const at = attribution(); let run = 0; const wf = at.rows.map(([k, v]) => { const r = { label: k, v, range: [run, run + v] }; run += v; return r; });
  el.innerHTML = header('Tableau de bord') + `
  ${S.live ? '<div class="banner">Suivi personnel, prolongé après le rendu du projet. Il contient des essais et ne correspond plus au fichier Excel remis : pour celui-ci, choisir « Projet rendu ».</div>' : ''}
  <div class="kpis five">
    ${kpi('Valeur du portefeuille', eur(val.total), `<b class="${tone(val.ret)}">${pct(val.ret, 2, true)}</b> depuis l'origine`, '', spark(hist.map(h => h.total), { w: 200, h: 34, color: 'var(--c1)', base: true }))}
    ${kpi('Résultat du jour', sgnEur(S.dayTotal), `<b class="${tone(S.dayRet)}">${pct(S.dayRet, 2, true)}</b> sur la séance`, tone(S.dayTotal), sparkBars(rets, { w: 200, h: 34 }))}
    ${kpi('Trésorerie disponible', eur(val.freeCash), `${pct(val.freeCash / val.total, 1)} de la valeur`, val.freeCash < 0 ? 'neg' : '', `<div class="bar"><i style="width:${Math.max(0, Math.min(100, val.freeCash / val.total * 100))}%"></i></div>`)}
    ${kpi('Exposition / valeur', fmt(mand.exposureRatio, 2) + ' x', `plafond ${fmt(mand.cap, 1)} x`, capPct > 1 ? 'neg' : '', `<div class="bar ${capPct > 1 ? 'bad' : capPct > .9 ? 'warn' : ''}"><i style="width:${Math.min(100, Math.max(0, capPct * 100))}%"></i></div>`)}
    ${kpi('VaR 99 % à 1 jour', eur(risk.total.var99), `${pct(risk.total.var99 / val.total)} de la valeur`, '', `<div class="bar"><i style="width:${Math.min(100, risk.total.var99 / val.total * 1000)}%"></i></div>`)}
  </div>
  <div class="grid g21">
    ${card('Performance comparée', '', `<div class="row"><div id="rg-w">${seg('rg', [[-1, 'Tout'], ...P.map(p => [p.k, p.name])], D.range)}</div>${seg('mt', [['perf', 'Performance'], ['val', 'Valeur'], ['dd', 'Repli']], D.metric)}</div><div id="perf"></div><p class="hint mouse">Glisser sur la courbe pour mesurer une variation entre deux dates. Cliquer sur un nom pour masquer sa courbe.</p>`)}
    ${card('Budget de risque', '', `${ladder(mand, val.total, keur)}${kv([
      ['Repli depuis le plus haut', pct(mand.drawdown, 1), tone(mand.drawdown)], ['Marge avant le plancher', eur(mand.distance), 'strong'],
      ['Exposition nette', eur(val.netExposure)], [`Exposition maximale, ${fmt(mand.cap, 1)} x la valeur`, eur(mand.cap * val.total)], ['Perte en krach corrélé', sgnEur(crash.pnl), 'neg', 'indice à −20 %, tout baisse ensemble'], ['Valeur après ce krach', eur(crash.after), crash.after <= mand.floor ? 'neg' : '']])}
      <p class="hint">Sous le seuil d'alerte, la moitié de la poche risquée passe en monétaire. Sous le plancher, tout le levier est fermé.</p>`, { tools: `<span class="pill ${mand.level}" title="${esc(mand.status)}">${mand.level === 'ok' ? 'Mandat respecté' : esc(stl(mand.status.split(' :')[0]))}</span>` })}
  </div>
  ${optCountdown(val)}
  ${card('Carte du portefeuille', 'surface : valeur en euros, couleur : performance', '<div id="map"></div>', { tools: seg('by', [['since', "Depuis l'achat"], ['month', '1 mois'], ['day', 'Jour']], D.by), cls: 'mb' })}
  ${card('Actions en portefeuille', `${groups.length} lignes, ${eur(val.equity)}`, `<div class="tbl"><table class="m-hold"><thead><tr><th>Titre</th><th class="n">3 mois</th><th class="n">Prix moyen</th><th class="n">Cours</th><th class="n">Jour</th><th class="n">Valeur</th><th class="n">P&amp;L latent</th><th class="n">Rendement</th><th>Poids</th></tr></thead>
    <tbody>${groups.map(g => { const sp = (mkt.series.get(g.ticker) || []).slice(-63).map(x => x.close); return `<tr><td>${tkCell(g.ticker, g.name, g.side === 'short' ? ' <span class="pill bad">vendeur</span>' : '')}</td>
      <td class="n">${spark(sp)}</td><td class="n">${fmt(g.avg, 2)}</td><td class="n" data-q="${esc(g.ticker)}">${fmt(g.last, 2)}</td>
      <td class="n ${tone(g.dayChg)}">${pct(g.dayChg, 2, true)}</td><td class="n">${eur(g.mv)}</td>
      <td class="n ${tone(g.pnl)}">${sgnEur(g.pnl)}</td><td class="n ${tone(g.ret)}">${pct(g.ret, 1, true)}</td><td><span class="wt"><i style="width:${(g.weight / (groups[0].weight || 1) * 100).toFixed(0)}%"></i><span class="num">${pct(g.weight, 1)}</span></span></td></tr>`; }).join('')}</tbody>
    <tfoot><tr><td>Total</td><td></td><td></td><td></td><td></td><td class="n">${eur(val.equity)}</td><td class="n ${tone(val.unrealised.stock)}">${sgnEur(val.unrealised.stock)}</td><td></td><td></td></tr></tfoot></table></div>`, { cls: 'mb' })}
  <div class="grid g2">
    ${card('Composition de la valeur', eur(val.total), `<div class="stack">${parts.map(([k, v]) => `<i style="flex:${v};background:${slColor[k]}" title="${esc(tr(NAMES[k]))} : ${eur(v)}"></i>`).join('')}</div>
      <div class="lgrid">${parts.map(([k, v]) => `<div><i style="background:${slColor[k]}"></i><span>${NAMES[k]}</span></div><div class="num">${eur(v)}</div><div class="num muted">${pct(v / val.total, 1)}</div>`).join('')}</div>`)}
    ${card("D'où vient le résultat", "réalisé et latent depuis l'origine, par poche", hbars([...wf, { label: 'Total', v: at.total, range: [0, at.total], total: true, color: 'var(--ink)' }], { f: v => sgnEur(v), cls: 'wf' }))}
  </div>`;
  let ch = mainChart($('#perf'), D.metric, D.range); const redo = () => { ch.destroy(); ch = mainChart($('#perf'), D.metric, D.range); };
  bindSeg('rg', k => { D.range = +k; redo(); }); bindSeg('mt', k => { D.metric = k; redo(); });
  const tm = treemap($('#map'), { items: mapItems(val, mkt, D.by), cap: CAP[D.by], height: 340 });
  bindSeg('by', k => { D.by = k; tm.update({ items: mapItems(val, mkt, k), cap: CAP[k] }); });
}

// compte à rebours des options ouvertes
function optCountdown(val) {
  const os = val.options; if (!os.length) return '';
  const days = Math.min(...os.map(o => Math.round(o.T * 365))); const mat = os.reduce((m, o) => (!m || o.maturity < m ? o.maturity : m), '');
  const paid = o => (o.side === 'long' ? 1 : -1) * o.qty * o.mult * o.entry_price; const tot = k => os.reduce((t, o) => t + (k === 'paid' ? paid(o) : o[k]), 0);
  return card(`Options : ${days <= 0 ? 'échéance aujourd\'hui' : `échéance dans ${days} jour${days > 1 ? 's' : ''}`}`, `le ${frDate(mat)}, toutes positions confondues`, `<div class="tbl"><table class="m-cd"><thead><tr><th>Sous-jacent</th><th>Position</th><th class="n">Contrats</th><th class="n">Prime payée</th><th class="n">Valeur actuelle</th><th class="n">Résultat</th><th class="n">Coût du temps / jour</th></tr></thead>
    <tbody>${os.map(o => `<tr><td><span class="tk">${esc(o.ticker)}</span></td><td>${o.side === 'long' ? 'Achat' : 'Vente'} ${optName(o).toLowerCase()}</td><td class="n">${fmt(o.qty)}</td><td class="n">${eur(paid(o))}</td><td class="n">${eur(o.mv)}</td><td class="n ${tone(o.pnl)}">${sgnEur(o.pnl)}</td><td class="n neg">${eur(o.posTheta)}</td></tr>`).join('')}</tbody>
    <tfoot><tr><td>Total</td><td></td><td></td><td class="n">${eur(tot('paid'))}</td><td class="n">${eur(tot('mv'))}</td><td class="n ${tone(tot('pnl'))}">${sgnEur(tot('pnl'))}</td><td class="n neg">${eur(tot('posTheta'))}</td></tr></tfoot></table></div>`, { cls: 'mb' });
}

// ================= Rejouer le projet =================
const VERB = t => /OPTION|FUTURE/.test(t) ? (/^BUY BACK/.test(t) ? 'Rachat' : /^BUY/.test(t) ? 'Achat' : 'Vente') : ({ BUY: 'Achat', SELL: 'Vente', 'SHORT SELL': 'Vente à découvert', 'BUY BACK': 'Rachat' }[t] || t);
export const what = t => /FUTURE/.test(t.type) ? 'futures EURO STOXX 50' : /OPTION/.test(t.type) ? 'options ' + t.ticker : t.name;
let R = { i: 0, live: null, play: null, speed: 1 };
export function stopReplay() { if (R.play) { clearTimeout(R.play); R.play = null; } }
export function viewReplay(el) {
  stopReplay(); const F = replay(), N = F.length, H = S.hist, P = phases(); if (R.i >= N || !R.seen || S.live !== R.live) R.i = N - 1; R.seen = true; R.live = S.live;
  const tradeDays = F.filter(f => f.trades.length).map(f => f.i);
  el.innerHTML = header('Rejouer le projet', `${N} séances, du ${frDate(H[0].d)} au ${frDate(H[N - 1].d)}`) + `
  <section class="stage">
    <div class="st-top"><div><div class="st-date" id="r-date"></div><div class="st-val num" id="r-val"></div><div class="st-sub" id="r-sub"></div></div>
      <div class="st-cells"><div><span>EURO STOXX 50</span><b class="num" id="r-idx"></b></div><div><span>Exposition</span><b class="num" id="r-exp"></b></div><div><span>Repli</span><b class="num" id="r-dd"></b></div><div><span>Lignes</span><b class="num" id="r-n"></b></div></div></div>
    <div id="r-ch"></div>
    <div class="st-ctl"><button class="btn gold" id="r-play" type="button">Lancer</button>
      <div class="sl"><input type="range" id="r-sl" min="0" max="${N - 1}" value="${R.i}" aria-label="Séance"><div class="ticks">${tradeDays.map(i => `<i style="left:${i / (N - 1) * 100}%" title="${frDate(H[i].d)}"></i>`).join('')}</div></div>
      <button class="btn line" id="r-prev" type="button">Ordre précédent</button><button class="btn line" id="r-next" type="button">Ordre suivant</button>${seg('r-sp', [[1, '1x'], [2, '2x'], [4, '4x']], R.speed)}</div>
  </section>
  <div class="grid g12 rp"><section class="card" id="r-side"></section>${card('Portefeuille ce jour-là', 'surface : valeur, couleur : performance depuis l\'achat', '<div id="r-map"></div>')}</div>
  ${card('Les quatre temps du projet', 'cliquer sur une ligne pour y aller', `<div class="tbl"><table class="click m-ph"><thead><tr><th>Phase</th><th>Période</th><th class="n">Séances</th><th class="n">Portefeuille</th><th class="n">EURO STOXX 50</th><th class="n">Écart</th></tr></thead><tbody>
    ${P.map(p => `<tr data-i="${p.i}" tabindex="0"><td><span class="tk">${p.name}</span><span class="nm">${p.title}</span></td><td>${dayMonth(H[p.i].d)} au ${dayMonth(H[p.b].d)}</td><td class="n">${p.days}</td><td class="n ${tone(p.perf)}">${pct(p.perf, 1, true)}</td><td class="n ${tone(p.idx)}">${pct(p.idx, 1, true)}</td><td class="n ${tone(p.perf - p.idx)}">${fmt((p.perf - p.idx) * 100, 1, { signDisplay: 'exceptZero' })} pts</td></tr>`).join('')}</tbody></table></div>`)}`;
  const v0 = S.val.set.initial_capital; let pk = 0; const dd = H.map(h => { pk = Math.max(pk, h.total); return h.total / pk - 1; });
  const ys = [...H.map(h => h.total / v0 - 1), ...H.map(h => h.sx5e / H[0].sx5e - 1)]; const inc = [Math.min(...ys), Math.max(...ys)];
  const cut = (k, i, b) => H.map((h, j) => j <= i ? h[k] / b - 1 : null);
  const ch = lineChart($('#r-ch'), { dates: H.map(h => h.d), height: 300, still: true, title: 'Performance comparée', marks: marks(), include: inc, fmt: v => pct(v, 2, true), yfmt: v => pct(v, 0, true), tagfmt: v => pct(v, 1, true),
    series: [{ label: 'Portefeuille', values: cut('total', R.i, v0), color: 'var(--c1)', ink: 'var(--on-gold)', width: 2.6 }, { label: 'EURO STOXX 50', values: cut('sx5e', R.i, H[0].sx5e), color: 'var(--c2)', width: 1.6 }] });
  const tm = treemap($('#r-map'), { items: [], cap: .25, height: 330 });
  function show(i) {
    R.i = i; const f = F[i], h = f.h, ph = phaseAt(h.d);
    $('#r-date').textContent = longDate(h.d); $('#r-val').textContent = eur(h.total); const r = h.total / v0 - 1; $('#r-sub').innerHTML = `<b class="${tone(r)}">${pct(r, 2, true)}</b> depuis le départ${i ? `, <b class="${tone(h.total - H[i - 1].total)}">${sgnEur(h.total - H[i - 1].total)}</b> sur la séance` : ''}`;
    $('#r-idx').textContent = pct(h.sx5e / H[0].sx5e - 1, 2, true); $('#r-exp').textContent = fmt(f.val.exposureRatio, 2) + ' x'; $('#r-exp').className = 'num ' + (f.val.exposureRatio > S.mand.cap ? 'neg' : ''); $('#r-dd').textContent = pct(dd[i], 1); $('#r-n').textContent = C.groupStocks(f.val).length + groupOptions(f.val).length + new Set(f.val.futures.map(x => x.side)).size;
    $('#r-sl').value = i; $('#r-sl').setAttribute('aria-valuetext', frDate(h.d));
    const n = f.trades.length; const rows = f.trades.map(t => ({ t, amt: Math.abs(+t.amount) })).sort((a, b) => b.amt - a.amt);
    $('#r-side').innerHTML = `<header><div><h2>${ph.name}</h2><p>${ph.title}</p></div><span class="pill">${n ? `${n} ordre${n > 1 ? 's' : ''}` : 'Aucun ordre'}</span></header><p class="prose">${ph.text}</p>
      ${n ? `<ul class="ords">${rows.slice(0, 7).map(({ t }) => `<li><em class="${/^BUY/.test(t.type) ? 'buy' : 'sell'}">${VERB(t.type)}</em><span>${fmt(t.qty)} ${esc(/OPTION|FUTURE/.test(t.type) ? what(t) : S.mkt.inst.get(t.ticker)?.name || t.name)}</span><b class="num">${+t.amount ? sgnEur(+t.amount) : ''}</b></li>`).join('')}${n > 7 ? `<li class="more">et ${n - 7} autre${n > 8 ? 's' : ''} ordre${n > 8 ? 's' : ''} ce jour-là</li>` : ''}</ul>` : `<p class="muted small">Dernier ordre le ${frDate(H[[...tradeDays].reverse().find(k => k <= i) ?? 0].d)}.</p>`}`;
    ch.update({ series: [{ ...{ label: 'Portefeuille', color: 'var(--c1)', ink: 'var(--on-gold)', width: 2.6, dot: true }, values: cut('total', i, v0) }, { label: 'EURO STOXX 50', color: 'var(--c2)', width: 1.6, values: cut('sx5e', i, H[0].sx5e) }] });
    tm.update({ items: mapItems(f.val, f.mkt, 'since') });
  }
  const btn = $('#r-play'); const label = () => { btn.textContent = R.play ? 'Pause' : R.i >= N - 1 ? 'Lancer' : 'Reprendre'; };
  const step = () => { if (!document.body.contains(btn)) { stopReplay(); return; } if (R.i >= N - 1) { stopReplay(); label(); return; } show(R.i + 1); R.play = setTimeout(step, (F[R.i].trades.length ? 1900 : 420) / R.speed); label(); };
  btn.onclick = () => { if (R.play) { stopReplay(); label(); return; } if (R.i >= N - 1) show(0); R.play = setTimeout(step, 300); label(); };
  $('#r-sl').oninput = e => { stopReplay(); show(+e.target.value); label(); };
  $('#r-prev').onclick = () => { stopReplay(); show([...tradeDays].reverse().find(k => k < R.i) ?? 0); label(); }; $('#r-next').onclick = () => { stopReplay(); show(tradeDays.find(k => k > R.i) ?? N - 1); label(); };
  bindSeg('r-sp', k => { R.speed = +k; });
  $$('tr[data-i]', el).forEach(t => { const go = () => { stopReplay(); show(+t.dataset.i); label(); window.scrollTo({ top: 0, behavior: 'smooth' }); }; t.onclick = go; t.onkeydown = e => { if (e.key === 'Enter') go(); }; });
  show(R.i); label();
}

// ================= Positions =================
let posTab = 'stock'; export const setPosTab = t => { posTab = t; };
export function viewPositions(el) {
  const { val, data, mkt } = S; const can = store.member;
  const closed = data.positions.filter(p => p.status === 'closed').sort((a, b) => (b.close_date || '').localeCompare(a.close_date || '') || b.id - a.id);
  const tabs = [['stock', `Actions (${val.stocks.length})`], ['option', `Options (${val.options.length})`], ['future', `Futures (${val.futures.length})`], ['closed', `Clôturées (${closed.length})`]];
  const btn = p => can ? `<td><button class="btn sm" data-close="${p.id}">Clôturer</button></td>` : ''; const th = can ? '<th></th>' : ''; const al = new Map(C.alerts(data, mkt, val).map(a => [a.ticker, a]));
  let body = '';
  if (posTab === 'stock') body = `<table class="m-pos"><thead><tr><th>Titre</th><th>Date</th><th class="n">Quantité</th><th class="n">Prix d'entrée</th><th class="n">Cours</th><th class="n">Valeur</th><th class="n">P&amp;L</th><th class="n">Rendement</th><th>Du stop à l'objectif</th>${th}</tr></thead><tbody>
    ${val.stocks.map(s => { const a = al.get(s.ticker); return `<tr><td>${tkCell(s.ticker, s.name, s.side === 'short' ? ' <span class="pill bad">vendeur</span>' : '')}</td><td>${frDate(s.open_date)}</td>
    <td class="n">${fmt(s.qty)}</td><td class="n">${fmt(s.entry_price, 2)}</td><td class="n">${fmt(s.last, 2)}</td><td class="n">${eur(s.mv)}</td><td class="n ${tone(s.pnl)}">${sgnEur(s.pnl)}</td><td class="n ${tone(s.ret)}">${pct(s.ret, 1, true)}</td><td>${a?.rule ? track(a.stop, a.avg, a.last, a.target, `${tr('Stop')} ${fmt(a.stop, 2)}, ${tr('Objectif')} ${fmt(a.target, 2)}`) : '<span class="muted small">sans règle</span>'}</td>${btn(s)}</tr>`; }).join('')}</tbody></table>`;
  if (posTab === 'option') body = val.options.length ? `<table><thead><tr><th>Option</th><th>Sens</th><th class="n">Contrats</th><th class="n">Échéance</th><th class="n">Spot</th><th class="n">Prime payée</th><th class="n">Prix théorique</th><th class="n">Delta</th><th class="n">Valeur</th><th class="n">P&amp;L</th>${th}</tr></thead><tbody>
    ${val.options.map(o => `<tr><td><div class="tk">${esc(o.ticker)} ${optName(o)}</div><div class="nm">${esc(o.name)}, taille ${fmt(o.mult)}</div></td><td>${o.side === 'long' ? 'Achat' : 'Vente'}</td>
    <td class="n">${fmt(o.qty)}</td><td class="n">${frDate(o.maturity)}</td><td class="n">${fmt(o.spot, 2)}</td><td class="n">${fmt(o.entry_price, 2)}</td><td class="n">${fmt(o.theo, 2)}</td><td class="n">${fmt(o.delta, 3)}</td><td class="n">${eur(o.mv)}</td><td class="n ${tone(o.pnl)}">${sgnEur(o.pnl)}</td>${btn(o)}</tr>`).join('')}</tbody></table>` : '<div class="empty">Aucune option ouverte. Toutes sont arrivées à échéance le 18/12, leur résultat est dans l\'onglet Clôturées.</div>';
  if (posTab === 'future') body = val.futures.length ? `<table><thead><tr><th>Contrat</th><th>Sens</th><th class="n">Contrats</th><th class="n">Prix d'entrée</th><th class="n">Dernier</th><th class="n">Notionnel</th><th class="n">Marge</th><th class="n">P&amp;L</th>${th}</tr></thead><tbody>
    ${val.futures.map(f => `<tr><td><div class="tk">${esc(f.name)}</div><div class="nm">sous-jacent ${esc(f.ticker)}, x${fmt(f.mult)}</div></td><td>${f.side === 'long' ? 'Acheteur' : 'Vendeur'}</td><td class="n">${fmt(f.qty)}</td><td class="n">${fmt(f.entry_price, 2)}</td><td class="n">${fmt(f.last, 2)}</td><td class="n">${eur(f.notional)}</td><td class="n">${eur(f.margin)}</td><td class="n ${tone(f.pnl)}">${sgnEur(f.pnl)}</td>${btn(f)}</tr>`).join('')}</tbody></table>` : '<div class="empty">Aucun future ouvert.</div>';
  if (posTab === 'closed') { const mx = Math.max(...closed.map(p => Math.abs(p.realised))) || 1; body = `<table class="m-clo"><thead><tr><th>Titre</th><th>Type</th><th>Sens</th><th class="n">Quantité</th><th class="n">Entrée</th><th class="n">Sortie</th><th class="n">Clôture</th><th class="n">P&amp;L réalisé</th><th></th></tr></thead><tbody>
    ${closed.map(p => `<tr><td><div class="tk">${esc(p.ticker)}${p.kind === 'option' ? ' ' + optName(p) : ''}</div><div class="nm">${esc(p.name)}</div></td><td>${{ stock: 'Action', option: 'Option', future: 'Future' }[p.kind]}</td><td>${p.side === 'long' ? 'Long' : 'Court'}</td>
    <td class="n">${fmt(p.qty)}</td><td class="n">${fmt(p.entry_price, 2)}</td><td class="n">${fmt(p.close_price, 2)}</td><td class="n">${frDate(p.close_date)}</td><td class="n ${tone(p.realised)}">${sgnEur(p.realised)}</td><td><span class="dv"><i style="${p.realised >= 0 ? 'left' : 'right'}:50%;width:${Math.abs(p.realised) / mx * 50}%;background:var(--${p.realised >= 0 ? 'pos' : 'neg'})"></i></span></td></tr>`).join('')}</tbody></table>`; }
  const Z = [['Actions', 'stock'], ['Options', 'option'], ['Futures', 'future']];
  el.innerHTML = header('Positions', 'Détail ligne à ligne, comme STOCKS_DB, OPTIONS_DB et FUTURES_DB', can ? '<a class="btn primary" href="#/ordre">Passer un ordre</a>' : '') + `
  <div class="kpis">${Z.map(([l, k]) => kpi(l, sgnEur(val.realised[k] + val.unrealised[k]), `réalisé ${sgnEur(val.realised[k])}, latent ${sgnEur(val.unrealised[k])}`, tone(val.realised[k] + val.unrealised[k]))).join('')}${kpi('P&amp;L total', sgnEur(val.total - val.set.initial_capital), "depuis l'origine", tone(val.total - val.set.initial_capital))}</div>
  <section class="card"><header>${seg('ptabs', tabs, posTab)}</header><div class="tbl">${body}</div></section>`;
  $$('#ptabs button').forEach(b => b.onclick = () => { posTab = b.dataset.k; rerender(); });
  $$('[data-close]').forEach(b => b.onclick = () => closeModal(+b.dataset.close));
}

// ================= Fiche titre =================
let TR = 126, TM = (() => { try { return localStorage.getItem('arm-chart') || 'line'; } catch (e) { return 'line'; } })();
export function viewTitle(el) {
  const { mkt, val, risk, data } = S; const tk = params().get('tk') || 'TTE'; const ins = mkt.inst.get(tk);
  if (!ins) { el.innerHTML = header('Titre introuvable') + '<div class="card"><div class="empty">Ce titre n\'est pas dans le vivier de cette vue.</div></div>'; return; }
  const ser = mkt.series.get(tk) || [], last = mkt.spot(tk), prev = mkt.prevClose(tk), ch = prev ? last / prev - 1 : null; const closes = ser.map(x => x.close), yr = closes.slice(-253);
  const hi = yr.length ? Math.max(...yr, last) : null, lo = yr.length ? Math.min(...yr, last) : null, y1 = yr.length > 1 ? last / yr[0] - 1 : null, m1 = closes.length > 22 ? last / closes[closes.length - 22] - 1 : null, m3 = closes.length > 64 ? last / closes[closes.length - 64] - 1 : null;
  let info = risk.info[tk]; const r = mkt.returns(tk), rm = mkt.returns('SX5E');
  if (!info && r && rm) { const mean = a => a.reduce((x, y) => x + y, 0) / a.length; const ma = mean(r), mb = mean(rm); let cab = 0, cbb = 0, caa = 0; for (let i = 0; i < r.length; i++) { cab += (r[i] - ma) * (rm[i] - mb); cbb += (rm[i] - mb) ** 2; caa += (r[i] - ma) ** 2; } info = { vol: Math.sqrt(caa / (r.length - 1) * C.DAYS), beta: cab / cbb }; }
  const pos = C.groupStocks(val).find(x => x.ticker === tk && x.side === 'long'); const opts = val.options.filter(o => o.ticker === tk), futs = val.futures.filter(f => f.ticker === tk); const al = C.alerts(data, mkt, val).find(a => a.ticker === tk); const isIdx = ins.kind === 'index' || ins.kind === 'fx'; const dec = last < 10 ? 3 : 2;
  const tx = data.transactions.filter(t => t.ticker === tk && !/OPTION|FUTURE/.test(t.type)); const past = data.positions.filter(p => p.ticker === tk && p.status === 'closed'); const pastSum = past.reduce((t, p) => t + (+p.realised || 0), 0);
  el.innerHTML = `<a href="#/positions" class="back">← Positions</a>
  <div class="title-head"><div class="grow"><h1>${esc(ins.name)}</h1><div class="sub">${esc(tk)}${ins.yahoo ? ' · ' + esc(ins.yahoo) : ''}${ins.sleeve && SLEEVES[ins.sleeve] ? ' · ' + SLEEVES[ins.sleeve] : ''}</div></div>
    <div class="num right"><div class="bigprice">${fmt(last, dec)}${ins.currency === 'EUR' && !isIdx ? ' €' : ins.currency === 'USD' && !isIdx ? ' $' : ''}</div><div class="${tone(ch)}">${ch == null ? '' : `${fmt(last - prev, 2, { signDisplay: 'exceptZero' })} (${pct(ch, 2, true)}) sur la séance`}</div></div>
    ${isIdx || !store.member ? '' : `<div class="btns"><a class="btn buy big" href="#/ordre?tk=${encodeURIComponent(tk)}&side=long">Acheter</a><a class="btn big" href="#/ordre?tk=${encodeURIComponent(tk)}&side=sell">Vendre</a></div>`}</div>
  <section class="card mb"><header><div class="chg num"><span>1 mois <b class="${tone(m1)}">${pct(m1, 1, true)}</b></span><span>3 mois <b class="${tone(m3)}">${pct(m3, 1, true)}</b></span><span>1 an <b class="${tone(y1)}">${pct(y1, 1, true)}</b></span></div>
    <div class="row end">${seg('tm', [['line', 'Ligne'], ['candle', 'Bougies'], ['cmp', 'Contre indices']], TM)}${seg('trg', [[21, '1M'], [63, '3M'], [126, '6M'], [252, '1A']], TR)}</div></header>
    ${ser.length ? '<div id="tc"></div><p class="hint">Triangles : ordres passés dans le projet. Les moyennes mobiles s\'affichent en cliquant sur leur nom.</p>' : '<div class="empty">Pas encore d\'historique : il arrive avec la prochaine mise à jour des cours.</div>'}</section>
  <div class="grid g3">
    ${card('Position', '', pos ? kv([['Quantité', fmt(pos.qty)], ['Prix moyen', fmt(pos.avg, 2)], ['Valeur', eur(pos.mv)], ['P&amp;L latent', `${sgnEur(pos.pnl)} (${pct(pos.ret, 1, true)})`, tone(pos.pnl)], ['Poids', pct(pos.weight, 1)]]) : `<div class="empty">Aucune action détenue sur ce titre.</div>`)}
    ${card('Profil de risque', '', kv([['Volatilité annuelle', info ? pct(info.vol) : 'n.d.'], ['Bêta / EURO STOXX 50', info ? fmt(info.beta, 2) : 'n.d.'], ['Plus haut sur 1 an', fmt(hi, 2)], ['Plus bas sur 1 an', fmt(lo, 2)], ['Repli depuis le plus haut', pct(hi ? last / hi - 1 : null, 1), 'neg']]))}
    ${card('Dérivés et règles', '', `${opts.map(o => `<div class="note">${o.side === 'long' ? 'Achat' : 'Vente'} ${fmt(o.qty)} ${optName(o)}, échéance ${frDate(o.maturity)}. Valeur ${eur(o.mv)}, P&amp;L <span class="${tone(o.pnl)}">${sgnEur(o.pnl)}</span>.</div>`).join('')}${futs.map(f => `<div class="note">Future ${f.side === 'long' ? 'acheteur' : 'vendeur'} ${fmt(f.qty)} contrats, notionnel ${eur(f.notional)}.</div>`).join('')}
      ${kv([al ? ['Règle stop / objectif', `<span class="pill ${al.level}">${stl(al.status)}</span>`] : null, al?.rule ? ['Stop', fmt(al.stop, 2)] : null, al?.rule ? ['Objectif', fmt(al.target, 2)] : null, ['Lignes déjà clôturées', fmt(past.length)], past.length ? ['Résultat réalisé', sgnEur(pastSum), tone(pastSum)] : null])}`)}
  </div>`;
  bindSeg('trg', k => { TR = +k; drawT(); }); bindSeg('tm', k => { TM = k; try { localStorage.setItem('arm-chart', k); } catch (e) { } drawT(); });
  let ch1; const drawT = () => { if (!ser.length) return; ch1?.destroy(); const pts = ser.slice(-TR), off = ser.length - pts.length, dates = pts.map(x => x.d); const ma = n => pts.map((_, i) => { const e = off + i + 1; return e < n ? null : closes.slice(e - n, e).reduce((a, b) => a + b, 0) / n; });
    if (TM === 'cmp') { const reb = t => { const m = new Map((mkt.series.get(t) || []).map(x => [x.d, x.close])); let l = null, b = null; return dates.map(d => { l = m.get(d) ?? l; if (l != null && b == null) b = l; return l == null ? null : l / b - 1; }); };
      ch1 = lineChart($('#tc'), { dates, height: 340, title: ins.name, measure: 'cum', fmt: v => pct(v, 2, true), yfmt: v => pct(v, 0, true), tagfmt: v => pct(v, 1, true), series: [{ label: ins.name, values: pts.map(x => x.close / pts[0].close - 1), color: 'var(--c1)', ink: 'var(--on-gold)', width: 2.2 }, ...['SX5E', 'SXXP'].filter(t => t !== tk).map((t, k) => ({ label: t === 'SX5E' ? 'EURO STOXX 50' : 'STOXX Europe 600', values: reb(t), color: `var(--c${k + 2})`, width: 1.5 }))] }); return; }
    const ev = tx.map(t => { const i = dates.findIndex(d => d >= t.d); return t.d < dates[0] || i < 0 ? null : { i, side: /^BUY/.test(t.type) ? 'buy' : 'sell', text: `${tr(VERB(t.type))} ${fmt(t.qty)} × ${fmt(t.price, 2)}` }; }).filter(Boolean);
    const cand = TM === 'candle' && pts.filter(x => x.high != null && x.low != null && x.open != null).length >= pts.length * .5;
    ch1 = lineChart($('#tc'), { dates, height: 340, title: ins.name, measure: 'level', events: ev, fmt: v => fmt(v, dec), yfmt: v => fmt(v, v < 10 ? 2 : 0), tagfmt: v => fmt(v, dec),
      refs: [...(pos ? [{ v: pos.avg, label: 'Prix moyen', color: 'var(--c2)' }] : []), ...(al?.rule ? [{ v: al.stop, label: 'Stop', color: 'var(--neg)', fit: false }, { v: al.target, label: 'Objectif', color: 'var(--pos)', fit: false }] : []), ...opts.map(o => ({ v: +o.strike, label: 'Strike ' + optName(o), color: 'var(--ink-3)', fit: false }))],
      series: [{ label: ins.name, values: pts.map(x => x.close), type: cand ? 'candle' : 'line', ohlc: pts, area: !cand, color: 'var(--c1)', ink: 'var(--on-gold)', width: 2 }, { label: 'Moyenne 20 j', values: ma(20), color: 'var(--c5)', width: 1.3, off: true, notag: true }, { label: 'Moyenne 50 j', values: ma(50), color: 'var(--c3)', width: 1.3, off: true, notag: true }] });
  }; drawT();
}
