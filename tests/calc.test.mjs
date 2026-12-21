// Tests automatiques du moteur de calcul (node --test). Aucune dépendance : données synthétiques reproductibles.
import test from 'node:test';
import assert from 'node:assert/strict';
import * as C from '../calc.js';

const near = (a, b, tol, msg) => assert.ok(Math.abs(a - b) <= tol, `${msg} : ${a} au lieu de ${b} (tolérance ${tol})`);

test('Black-Scholes : exemple de référence de Hull (S=42, K=40, r=10 %, σ=20 %, T=0,5)', () => {
  near(C.bs(42, 40, 0.5, 0.1, 0.2, 'call').price, 4.76, 0.005, 'call');
  near(C.bs(42, 40, 0.5, 0.1, 0.2, 'put').price, 0.81, 0.005, 'put');
});

test('Black-Scholes : parité call-put', () => {
  for (const [S, K, T, r, v] of [[100, 90, 0.25, 0.025, 0.3], [6100, 6200, 0.02, 0.025, 0.16], [80, 76, 0.05, 0.025, 0.24]]) {
    const c = C.bs(S, K, T, r, v, 'call').price, p = C.bs(S, K, T, r, v, 'put').price;
    near(c - p, S - K * Math.exp(-r * T), 1e-5 * S, `parité S=${S} K=${K}`);
  }
});

test('Grecques : cohérentes avec des différences finies', () => {
  const [S, K, T, r, v] = [100, 105, 0.3, 0.025, 0.35];
  for (const type of ['call', 'put']) {
    const g = C.bs(S, K, T, r, v, type), f = (s, t = T, vol = v) => C.bs(s, K, t, r, vol, type).price, h = 0.01;
    near(g.delta, (f(S + h) - f(S - h)) / (2 * h), 1e-4, `delta ${type}`);
    near(g.gamma, (f(S + h) - 2 * f(S) + f(S - h)) / (h * h), 1e-3, `gamma ${type}`);
    near(g.vega, (f(S, T, v + 1e-4) - f(S, T, v - 1e-4)) / 2e-4 / 100, 1e-4, `vega ${type}`);
    near(g.theta, (f(S, T - 1e-4) - f(S, T + 1e-4)) / 2e-4 / 365, 1e-4, `theta ${type}`);
  }
});

// ---------- portefeuille synthétique ----------
function synth() {
  let seed = 7; const rnd = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
  const gauss = () => Math.sqrt(-2 * Math.log(rnd() || 1e-9)) * Math.cos(2 * Math.PI * rnd());
  const days = []; const d0 = Date.UTC(2025, 9, 1);
  for (let i = 0; i < 300; i++) days.push(new Date(d0 + i * 86400000).toISOString().slice(0, 10));
  const px = { SX5E: 5000, AAA: 50, BBB: 20 }; const prices = [];
  for (const d of days) { const m = gauss() * 0.01; px.SX5E *= 1 + m; px.AAA *= 1 + 1.2 * m + gauss() * 0.012; px.BBB *= 1 - 0.3 * m + gauss() * 0.015;
    for (const tk in px) prices.push({ ticker: tk, d, close: px[tk] }); }
  const asOf = days[days.length - 1];
  const positions = [
    { id: 1, kind: 'stock', ticker: 'AAA', side: 'long', qty: 1000, entry_price: 45, status: 'open', currency: 'EUR', mult: 1 },
    { id: 2, kind: 'stock', ticker: 'BBB', side: 'long', qty: 2000, entry_price: 22, status: 'open', currency: 'EUR', mult: 1 },
    { id: 3, kind: 'stock', ticker: 'BBB', side: 'long', qty: 500, entry_price: 18, status: 'closed', realised: 1000, currency: 'EUR', mult: 1 },
    { id: 4, kind: 'option', ticker: 'SX5E', side: 'long', opt_type: 'call', strike: Math.round(px.SX5E), qty: 5, mult: 10, entry_price: 80, maturity: days[days.length - 1].slice(0, 8) + '28', vol: 0.16, rate: 0.025, status: 'open' },
  ];
  const transactions = [{ amount: -45000 }, { amount: -44000 }, { amount: -9000 }, { amount: 10000 }, { amount: -4000 }];
  const data = { prices, quotes: [], instruments: [{ ticker: 'AAA', alert_rule: true }, { ticker: 'BBB', alert_rule: false }],
    positions, transactions, history: [{ d: days[0], total: 1.02e6 }], settings: [{ key: 'initial_capital', value: 1e6 }] };
  return { data, asOf };
}

test('Valorisation : valeur totale = capital + réalisé + latent', () => {
  const { data, asOf } = synth(); const mkt = C.buildMarket(data); const val = C.valuePortfolio(data, mkt, { asOf });
  const realised = data.positions.reduce((t, p) => t + (+p.realised || 0), 0);
  const unreal = val.unrealised.stock + val.unrealised.option + val.unrealised.future;
  near(val.total - 1e6, realised + unreal, 1e-6, 'identité comptable');
  near(val.total, val.cash + val.equity + val.optMV + val.futPnL, 1e-6, 'somme des composantes');
});

test('VaR : paramétrique, contributions, ES et historique', () => {
  const { data, asOf } = synth(); const mkt = C.buildMarket(data); const val = C.valuePortfolio(data, mkt, { asOf });
  const r = C.riskModel(data, mkt, val, { sims: 2000 });
  near(r.total.var99, C.Z99 * r.total.sigma, 1e-9, 'VaR 99 % = 2,326 σ');
  near(r.total.var99_10, r.total.var99 * Math.sqrt(10), 1e-9, 'règle de la racine du temps');
  near(r.contrib.reduce((t, c) => t + c.contrib, 0), r.total.var99, 1e-6, 'somme des contributions = VaR');
  near(r.total.es99, r.total.sigma * C.normPdf(C.Z99) / 0.01, 1e-9, 'ES normale');
  const s = [...r.hist.pnls].sort((a, b) => a - b), k = Math.ceil(s.length * 0.01);
  near(r.hist.var99, -s[k - 1], 1e-9, 'VaR historique = k-ième pire, k = 1 % arrondi au-dessus');
  assert.ok(r.hist.es99 >= r.hist.var99, 'ES historique ≥ VaR historique');
});

test('Mandat et couverture', () => {
  const { data, asOf } = synth(); const mkt = C.buildMarket(data); const val = C.valuePortfolio(data, mkt, { asOf });
  const m = C.mandate(data, val); const hwm = Math.max(val.total, 1.02e6);
  near(m.floor, Math.max(7e5, 0.7 * hwm), 1e-6, 'plancher'); near(m.alertLevel, Math.max(m.floor, 0.85 * hwm), 1e-6, 'seuil d\'alerte');
  const r = C.riskModel(data, mkt, val, { sims: 500 }); const h = C.hedge(val, r, mkt, 0);
  near(h.residualBeta, r.total.beta - h.rounded * h.S * 10 / val.total, 1e-9, 'bêta résiduel');
  const al = C.alerts(data, mkt, val).find(a => a.ticker === 'AAA');
  near(al.stop, 45 * 0.7, 1e-9, 'stop à −30 % du prix moyen');
});


// ---------- portefeuille rendu (final.json) : le site doit retrouver l'Excel ----------
import fs from 'node:fs';
function finalData() {
  const f = JSON.parse(fs.readFileSync(new URL('../final.json', import.meta.url))); const prices = [];
  for (const tk in f.px) { const s = f.px[tk]; let k = 0; s.i.forEach((g, j) => { k = j ? k + g : g; prices.push({ ticker: tk, d: f.days[k], close: s.c[j], open: s.o[j], high: s.h[j], low: s.l[j] }); }); }
  return { ...f, prices, quotes: [] };
}
test("Projet rendu : valeur, exposition, plancher et stress tests identiques à l'Excel", () => {
  const d = finalData(), mkt = C.buildMarket(d), val = C.valuePortfolio(d, mkt, { asOf: d.asOf }), risk = C.riskModel(d, mkt, val, { sims: 2000 }), m = C.mandate(d, val);
  near(val.total, d.excel.value, 0.05, 'valeur'); near(val.exposureRatio, d.excel.expo, 1e-4, 'exposition'); near(m.floor, d.excel.floor, 0.05, 'plancher');
  const st = Object.fromEntries(C.stress(d, mkt, val, risk, m).map(s => [s.key, s.pnl]));
  near(st.energy, d.excel.energy, 1, 'choc pétrolier'); near(st.semi, d.excel.semi, 1, 'choc semi-conducteurs'); near(st.stops, d.excel.stops, 1, 'stops');
  near(risk.total.var99 / d.excel.varParam, 1, 0.03, 'VaR paramétrique'); near(st.crash / d.excel.crash, 1, 0.04, 'krach corrélé');
  const realised = d.positions.reduce((t, p) => t + p.realised, 0); near(val.total - 1e6, realised + val.unrealised.stock, 1, 'identité comptable');
});
test("Rejouer : la reconstitution retrouve l'historique de septembre à novembre à 0,3 % près", () => {
  const d = finalData(), mkt = C.buildMarket(d);
  for (const h of d.history.filter(h => h.d < '2026-12-01')) near(C.portfolioAt(d, mkt, h.d).val.total / h.total, 1, 0.003, h.d);
});
test('Variation du jour : clôture précédente lue dans la série, pas dans la cotation', () => {
  const mkt = C.buildMarket({ prices: [['2026-12-17', 63.05], ['2026-12-18', 63.69], ['2026-12-21', 64.16]].map(([d, close]) => ({ ticker: 'SXXP', d, close })), quotes: [{ ticker: 'SXXP', price: 64.16, prev_close: 63.05, updated_at: '' }], instruments: [] });
  near(mkt.spot('SXXP') / mkt.prevClose('SXXP') - 1, 0.00738, 1e-4, 'STOXX 600');
});
test('Backtest et zones de Bâle', () => {
  assert.equal(C.baselZone(250, 4).zone, 'ok'); assert.equal(C.baselZone(250, 5).zone, 'warn'); assert.equal(C.baselZone(250, 10).zone, 'bad');
  const b = C.simBacktest(new Array(120).fill(0).map((_, i) => (i === 80 ? -1000 : i % 2 ? 100 : -100)), 500); assert.equal(b.n, 100); assert.equal(b.ewma, 1); assert.equal(b.stat, 1);
});
